const express = require('express');
const router = express.Router();
const { all, get } = require('../db/sqlite');
const { requireAuth, requireRole } = require('../middleware/auth');
const { logAudit } = require('../middleware/audit');
const { validateCoupon, createOrder, verifyAndCapturePayment, processRefund } = require('../services/payment_service');
const { sendNotification } = require('../services/notification_service');

// POST /api/coupons/validate
router.post('/coupons/validate', async (req, res) => {
    try {
        const { code, amount, itemType } = req.body;
        const result = await validateCoupon({ code, amount: parseInt(amount, 10) || 0, itemType });
        res.json({ success: result.valid, ...result });
    } catch (err) {
        res.status(400).json({ success: false, error: err.message });
    }
});

// POST /api/payments/create-order
router.post('/payments/create-order', async (req, res) => {
    try {
        const studentEmail = req.user?.email || req.body.student_email;
        const { item_type, item_ref_id, amount, coupon_code, idempotency_key } = req.body;
        if (!studentEmail || !item_type || amount === undefined) {
            return res.status(400).json({ success: false, error: 'student_email, item_type, and amount are required.' });
        }
        const result = await createOrder({
            studentEmail,
            itemType: item_type,
            itemRefId: item_ref_id,
            amount,
            couponCode: coupon_code,
            idempotencyKey: idempotency_key
        });
        res.json({ success: true, ...result });
    } catch (err) {
        res.status(400).json({ success: false, error: err.message });
    }
});

// POST /api/payments/verify
router.post('/payments/verify', async (req, res) => {
    try {
        const { order_id, gateway_payment_id, signature } = req.body;
        if (!order_id) return res.status(400).json({ success: false, error: 'order_id is required.' });

        const { payment, alreadyPaid } = await verifyAndCapturePayment({
            orderId: order_id,
            gatewayPaymentId: gateway_payment_id,
            signature
        });

        if (!alreadyPaid) {
            await sendNotification({
                userEmail: payment.student_email,
                category: 'payment',
                title: 'Payment Receipt Confirmed',
                message: `Payment of ₹${payment.net_amount} (${payment.receipt_number}) is confirmed.`,
                actionUrl: '/dashboard.html',
                transactional: true
            });
            await logAudit({
                actorEmail: payment.student_email,
                action: 'payment.captured',
                targetType: 'payment',
                targetId: payment.id,
                metadata: { orderId: payment.order_id, amount: payment.net_amount }
            });
        }

        res.json({ success: true, payment, alreadyPaid });
    } catch (err) {
        res.status(400).json({ success: false, error: err.message });
    }
});

// GET /api/payments/history
router.get('/payments/history', async (req, res) => {
    try {
        const email = req.user?.email || req.query.email;
        if (!email) return res.status(400).json({ success: false, error: 'Email is required.' });
        const payments = await all('SELECT * FROM payments WHERE student_email = ? ORDER BY id DESC', [email]);
        res.json({ success: true, payments });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// POST /api/payments/:id/refund (Admin only)
router.post('/payments/:id/refund', requireAuth, requireRole('admin'), async (req, res) => {
    try {
        const updated = await processRefund({
            paymentId: req.params.id,
            refundAmount: req.body.refund_amount,
            reason: req.body.reason
        });
        await logAudit({
            actorId: req.user.id,
            actorEmail: req.user.email,
            actorRole: req.user.role,
            action: 'payment.refunded',
            targetType: 'payment',
            targetId: updated.id,
            metadata: { refundAmount: updated.refund_amount }
        });
        res.json({ success: true, payment: updated });
    } catch (err) {
        res.status(400).json({ success: false, error: err.message });
    }
});

// GET /api/referrals/me
router.get('/referrals/me', async (req, res) => {
    try {
        const email = req.user?.email || req.query.email;
        if (!email) return res.status(400).json({ success: false, error: 'Email is required.' });
        const user = await get('SELECT referral_code, reward_points FROM users WHERE email = ?', [email]);
        const referrals = await all('SELECT * FROM referrals WHERE referrer_email = ? ORDER BY id DESC', [email]);
        res.json({
            success: true,
            referralCode: user?.referral_code || null,
            rewardPoints: user?.reward_points || 0,
            referrals
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

module.exports = router;
