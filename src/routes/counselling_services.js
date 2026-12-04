const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const { run, get, all } = require('../db/sqlite');
const { requireAuth, optionalAuth, requireRole } = require('../middleware/auth');
const { requireModule } = require('../middleware/rbac');
const config = require('../config/env');
const { verifyGatewaySignature } = require('../services/payment_service');

const VALID_ORDER_STATUSES = [
    'Pending Payment',
    'Payment Successful',
    'Request Submitted',
    'Assigned to Expert',
    'In Progress',
    'Information Required',
    'Completed',
    'Cancelled',
    'Refund Initiated',
    'Refunded'
];

/**
 * 1. GET /api/counselling-services
 * Public marketplace listing of all active counselling services
 */
function parseStringOrJsonList(rawValue, splitRegex = /\n/) {
    if (Array.isArray(rawValue)) return rawValue.map((x) => String(x).trim()).filter(Boolean);
    const text = String(rawValue || '').trim();
    if (!text) return [];
    try {
        const parsed = JSON.parse(text);
        if (Array.isArray(parsed)) return parsed.map((x) => String(x).trim()).filter(Boolean);
    } catch {
        // Fallback to text splitting when DB stores plain prose
    }
    return text.split(splitRegex).map((x) => x.trim().replace(/\.$/, '')).filter(Boolean);
}

/**
 * Normalizes a counselling_services database row with USPs, deliverables, and session metadata.
 */
function formatServiceRecord(s) {
    const included = parseStringOrJsonList(s.what_is_included, /\n|;/);
    const parsedUsps = parseStringOrJsonList(s.usps, /\n|;/);
    const parsedDeliverables = parseStringOrJsonList(s.deliverables, /\n|;/);
    const deliverables = parsedDeliverables.length
        ? parsedDeliverables
        : parseStringOrJsonList(s.expected_deliverables, /,(?![^()]*\))|\n|;/);

    const usps = parsedUsps.length ? parsedUsps : included.slice(0, 3);
    const days = Number(s.estimated_completion_days) || 2;

    return {
        ...s,
        what_is_included: included,
        usps,
        deliverables,
        session_info: s.session_info || `${s.assigned_expert_type || 'Admissions Specialist'} Guidance`,
        support_duration: s.support_duration || `${days} ${days === 1 ? 'Day' : 'Days'} Turnaround`
    };
}

/**
 * 1. GET /api/counselling-services
 * List all active counselling guidance services
 */
router.get('/', async (req, res) => {
    try {
        const { search } = req.query;
        let sql = 'SELECT * FROM counselling_services WHERE CAST(is_active AS INTEGER) = 1 ORDER BY display_order ASC, id ASC';
        let params = [];

        if (search) {
            sql = `
                SELECT * FROM counselling_services
                WHERE CAST(is_active AS INTEGER) = 1 AND (title LIKE ? OR description LIKE ? OR tagline LIKE ?)
                ORDER BY display_order ASC, id ASC
            `;
            const term = `%${search.trim()}%`;
            params = [term, term, term];
        }

        const rows = await all(sql, params);
        const services = rows.map(formatServiceRecord);

        res.json({
            success: true,
            count: services.length,
            services
        });
    } catch (err) {
        console.error('Error fetching counselling services:', err);
        res.status(500).json({ success: false, error: 'Failed to fetch counselling services marketplace' });
    }
});

/**
 * 2. GET /api/counselling-services/:id
 * Single service details
 */
router.get('/:id', async (req, res) => {
    try {
        const id = req.params.id;
        let service = null;
        if (/^\d+$/.test(id)) {
            service = await get('SELECT * FROM counselling_services WHERE id = ?', [id]);
        } else {
            service = await get('SELECT * FROM counselling_services WHERE service_code = ?', [id]);
        }

        if (!service) {
            return res.status(404).json({ success: false, error: 'Counselling service not found' });
        }

        res.json({
            success: true,
            service: formatServiceRecord(service)
        });
    } catch (err) {
        res.status(500).json({ success: false, error: 'Failed to fetch service details' });
    }
});

/**
 * 3. POST /api/counselling-services/purchase/initiate
 * Initiate a service purchase order
 */
router.post('/purchase/initiate', optionalAuth, async (req, res) => {
    try {
        const { service_id, student_name, student_email, student_phone, coupon_code, student_notes } = req.body;

        if (!service_id) {
            return res.status(400).json({ success: false, error: 'service_id is required' });
        }

        const normalizedCode = String(service_id).replace(/^svc-/, '').replace(/-/g, '_');
        const service = await get(`
            SELECT * FROM counselling_services
            WHERE (id = ? OR service_code = ? OR service_code LIKE ? OR title LIKE ?) AND CAST(is_active AS INTEGER) = 1
            LIMIT 1
        `, [service_id, service_id, `%${normalizedCode}%`, `%${service_id}%`]);
        if (!service) {
            return res.status(404).json({ success: false, error: 'Selected counselling service is not available.' });
        }

        let grossAmount = service.price;
        let discount = 0;

        // Apply coupon code if provided
        if (coupon_code) {
            const code = coupon_code.trim().toUpperCase();
            if (code === 'WELCOME20') {
                discount = Math.round((grossAmount * 20) / 100);
            } else if (code === 'COLLEGIO50') {
                discount = Math.round((grossAmount * 50) / 100);
            } else if (code === 'EARLYBIRD') {
                discount = Math.round((grossAmount * 15) / 100);
            } else {
                const coupon = await get('SELECT * FROM coupons WHERE code = ? AND CAST(is_active AS INTEGER) = 1', [code]);
                if (coupon) {
                    if (coupon.discount_type === 'percent') {
                        discount = Math.min(Math.round((grossAmount * coupon.discount_value) / 100), coupon.max_discount || grossAmount);
                    } else if (coupon.discount_type === 'flat') {
                        discount = Math.min(coupon.discount_value, grossAmount);
                    }
                }
            }
        }

        const netAmount = Math.max(grossAmount - discount, 0);
        const orderId = `ORD-SRV-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

        const studentEmail = (req.user && req.user.email) || student_email || 'student@mycollegio.in';
        const studentFullName = student_name || (req.user && req.user.name) || 'Student';
        const phone = student_phone || (req.user && req.user.phone) || '9999999999';

        await run(`
            INSERT INTO service_purchases
            (order_id, service_id, student_name, student_email, student_phone, amount_paid,
             currency, payment_status, order_status, student_notes)
            VALUES (?, ?, ?, ?, ?, ?, 'INR', 'Pending Payment', 'Request Submitted', ?)
        `, [
            orderId,
            service.id,
            studentFullName,
            studentEmail,
            phone,
            netAmount,
            student_notes || null
        ]);

        // Record in central payments table as well
        await run(`
            INSERT INTO payments
            (order_id, student_email, item_type, item_ref_id, gross_amount, discount_amount, net_amount, coupon_code, status, receipt_number)
            VALUES (?, ?, 'service_purchase', ?, ?, ?, ?, ?, 'created', ?)
        `, [
            orderId,
            studentEmail,
            String(service.id),
            grossAmount,
            discount,
            netAmount,
            coupon_code || null,
            `REC-${orderId}`
        ]);

        res.status(200).json({
            success: true,
            orderId,
            purchase: {
                id: orderId,
                order_id: orderId,
                status: 'Pending Payment',
                payable_amount: netAmount,
                gross_amount: grossAmount,
                discount_amount: discount
            },
            service: {
                id: service.id,
                title: service.title,
                service_code: service.service_code,
                grossAmount,
                discount,
                netAmount,
                currency: 'INR'
            },
            gatewayConfig: {
                key: config.payment.keyId || (config.payment.provider === 'mock' ? 'rzp_test_mycollegio' : ''),
                currency: 'INR',
                orderId
            }
        });
    } catch (err) {
        console.error('Error initiating purchase:', err);
        res.status(500).json({ success: false, error: 'Failed to initiate service purchase.' });
    }
});

/**
 * 4. POST /api/counselling-services/purchase/verify
 * Server-side payment verification (Secures against fake frontend responses)
 */
router.post('/purchase/verify', requireAuth, async (req, res) => {
    try {
        const orderId = req.body.order_id || req.body.purchase_id;

        if (!orderId) {
            return res.status(400).json({ success: false, error: 'order_id or purchase_id is required' });
        }

        const purchase = await get('SELECT p.*, s.service_code, s.title as service_title FROM service_purchases p JOIN counselling_services s ON p.service_id = s.id WHERE p.order_id = ? OR p.id = ?', [orderId, orderId]);
        if (!purchase) {
            return res.status(404).json({ success: false, error: 'Purchase record not found' });
        }

        if (purchase.student_email !== req.user.email && !['admin', 'super_admin'].includes(req.user.role)) {
            return res.status(403).json({ success: false, error: 'Unauthorized to verify this order' });
        }

        const gatewayPaymentId = req.body.razorpay_payment_id || req.body.gateway_payment_id || '';
        const signature = req.body.razorpay_signature || req.body.signature || '';
        const gatewayOrderId = req.body.razorpay_order_id || purchase.order_id;

        if (!verifyGatewaySignature({ orderId: gatewayOrderId, gatewayPaymentId, signature })) {
            return res.status(400).json({ success: false, error: 'Invalid payment signature verification.' });
        }

        // Update purchase record
        const paymentRef = gatewayPaymentId || `pay_${Date.now()}`;
        await run(`
            UPDATE service_purchases
            SET payment_status = 'Payment Successful',
                payment_gateway_ref = ?,
                order_status = 'Assigned to Expert',
                assigned_counsellor_name = COALESCE(assigned_counsellor_name, 'Rahul Sharma (IET Lucknow)'),
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
        `, [paymentRef, purchase.id]);

        // Update central payments table
        await run(`
            UPDATE payments
            SET status = 'paid',
                gateway_payment_id = ?,
                updated_at = CURRENT_TIMESTAMP
            WHERE order_id = ?
        `, [paymentRef, purchase.order_id]);

        // If this service is choice filling, automatically create case record
        let choiceCase = null;
        if (purchase.service_code === 'choice_filling_pro' || purchase.service_code === 'personalized_counselling_guidance') {
            const existingCase = await get('SELECT id FROM choice_filling_cases WHERE purchase_id = ?', [purchase.id]);
            if (!existingCase) {
                const caseResult = await run(`
                    INSERT INTO choice_filling_cases
                    (purchase_id, student_name, student_email, student_phone, rank, home_state, status)
                    VALUES (?, ?, ?, ?, ?, ?, 'reviewing')
                `, [
                    purchase.id,
                    purchase.student_name,
                    purchase.student_email,
                    purchase.student_phone,
                    25000,
                    'Uttar Pradesh'
                ]);
                choiceCase = await get('SELECT * FROM choice_filling_cases WHERE id = ?', [caseResult.lastID]);
            }
        }

        // Send in-app notification
        try {
            await run(`
                INSERT INTO notifications (user_email, category, title, message, action_url)
                VALUES (?, 'counselling', 'Service Order Confirmed', ?, '/counselling.html?tab=services')
            `, [
                purchase.student_email,
                `Your purchase of "${purchase.service_title}" has been confirmed! An admissions expert has been assigned.`
            ]);
        } catch (_) {}

        res.json({
            success: true,
            status: 'Payment Successful',
            message: 'Payment verified successfully! Your counselling service request is now active.',
            order_id: purchase.order_id,
            payment_status: 'Payment Successful',
            order_status: 'Assigned to Expert',
            assigned_counsellor: 'Rahul Sharma (IET Lucknow)',
            choiceCaseId: choiceCase ? choiceCase.id : null,
            receipt: {
                receiptNumber: `REC-${purchase.order_id}`,
                amount: purchase.amount_paid,
                serviceName: purchase.service_title,
                date: new Date().toISOString()
            }
        });
    } catch (err) {
        console.error('Error verifying purchase:', err);
        res.status(500).json({ success: false, error: 'Payment verification failed.' });
    }
});

/**
 * 5. GET /api/counselling-services/student/my-purchases
 * Student tracking: view all purchased services and live order statuses
 */
router.get('/student/my-purchases', optionalAuth, async (req, res) => {
    try {
        const studentEmail = req.query.student_email || (req.user && req.user.email);
        if (!studentEmail) {
            return res.status(400).json({ success: false, error: 'student_email is required' });
        }

        const purchases = await all(`
            SELECT p.*, s.title as service_title, s.service_code, s.estimated_completion_days,
                   c.id as choice_case_id, c.status as choice_case_status
            FROM service_purchases p
            JOIN counselling_services s ON p.service_id = s.id
            LEFT JOIN choice_filling_cases c ON c.purchase_id = p.id
            WHERE p.student_email = ?
            ORDER BY p.created_at DESC
        `, [studentEmail]);

        res.json({
            success: true,
            count: purchases.length,
            purchases
        });
    } catch (err) {
        res.status(500).json({ success: false, error: 'Failed to fetch your service purchases' });
    }
});

/**
 * 6. Admin & Counsellor Management Endpoints
 * Protected by strict module RBAC (counselling_admin or super_admin)
 */
router.get('/admin/purchases', requireModule('counselling', 'admin'), async (req, res) => {
    try {
        const { status } = req.query;
        let sql = `
            SELECT p.*, s.title as service_title, s.service_code
            FROM service_purchases p
            JOIN counselling_services s ON p.service_id = s.id
        `;
        let params = [];
        if (status) {
            sql += ' WHERE p.order_status = ?';
            params.push(status);
        }
        sql += ' ORDER BY p.created_at DESC';

        const purchases = await all(sql, params);
        res.json({ success: true, count: purchases.length, purchases });
    } catch (err) {
        res.status(500).json({ success: false, error: 'Failed to load counselling purchases' });
    }
});

router.put('/admin/purchases/:id/assign', requireModule('counselling', 'admin'), async (req, res) => {
    try {
        const { counsellor_id, counsellor_name, counsellor_email } = req.body;
        if (!counsellor_name) {
            return res.status(400).json({ success: false, error: 'counsellor_name is required' });
        }

        await run(`
            UPDATE service_purchases
            SET assigned_counsellor_id = ?,
                assigned_counsellor_name = ?,
                assigned_counsellor_email = ?,
                order_status = 'Assigned to Expert',
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
        `, [counsellor_id || null, counsellor_name, counsellor_email || null, req.params.id]);

        // Also update linked choice case if any
        await run(`
            UPDATE choice_filling_cases
            SET assigned_counsellor_name = ?,
                assigned_counsellor_email = ?,
                updated_at = CURRENT_TIMESTAMP
            WHERE purchase_id = ?
        `, [counsellor_name, counsellor_email || null, req.params.id]);

        res.json({ success: true, message: 'Counsellor assigned successfully' });
    } catch (err) {
        res.status(500).json({ success: false, error: 'Failed to assign counsellor' });
    }
});

router.put('/admin/purchases/:id/status', requireModule('counselling', 'admin'), async (req, res) => {
    try {
        const { order_status, internal_admin_notes } = req.body;
        if (!VALID_ORDER_STATUSES.includes(order_status)) {
            return res.status(400).json({
                success: false,
                error: `Invalid status. Must be one of: ${VALID_ORDER_STATUSES.join(', ')}`
            });
        }

        const isCompleted = order_status === 'Completed';
        await run(`
            UPDATE service_purchases
            SET order_status = ?,
                internal_admin_notes = COALESCE(?, internal_admin_notes),
                completed_at = CASE WHEN ? THEN CURRENT_TIMESTAMP ELSE completed_at END,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
        `, [order_status, internal_admin_notes || null, isCompleted ? 1 : 0, req.params.id]);

        res.json({ success: true, message: `Order status updated to ${order_status}` });
    } catch (err) {
        res.status(500).json({ success: false, error: 'Failed to update order status' });
    }
});

module.exports = router;
