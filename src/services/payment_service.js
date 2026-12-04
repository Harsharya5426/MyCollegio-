const crypto = require('crypto');
const config = require('../config/env');
const { get, run } = require('../db/sqlite');

async function validateCoupon({ code, amount, itemType = 'all' }) {
    if (!code) return { valid: false, discountAmount: 0, message: 'No coupon code provided.' };
    const cleanCode = String(code).trim().toUpperCase();
    const coupon = await get(
        `SELECT * FROM coupons WHERE code = ? AND CAST(is_active AS INTEGER) = 1`,
        [cleanCode]
    );

    if (!coupon) {
        return { valid: false, discountAmount: 0, message: 'Invalid or inactive coupon code.' };
    }
    if (coupon.valid_until && new Date(coupon.valid_until) < new Date()) {
        return { valid: false, discountAmount: 0, message: 'This coupon has expired.' };
    }
    if (coupon.used_count >= coupon.usage_limit) {
        return { valid: false, discountAmount: 0, message: 'Coupon usage limit reached.' };
    }
    if (coupon.applicable_item_type !== 'all' && coupon.applicable_item_type !== itemType) {
        return { valid: false, discountAmount: 0, message: `Coupon is only valid for ${coupon.applicable_item_type}.` };
    }
    if (amount < coupon.min_order_amount) {
        return { valid: false, discountAmount: 0, message: `Minimum order amount is ₹${coupon.min_order_amount}.` };
    }

    let discount = coupon.discount_type === 'percent'
        ? Math.round((amount * coupon.discount_value) / 100)
        : coupon.discount_value;

    if (coupon.max_discount && discount > coupon.max_discount) {
        discount = coupon.max_discount;
    }
    discount = Math.min(discount, amount);

    return {
        valid: true,
        coupon,
        discountAmount: discount,
        finalAmount: Math.max(0, amount - discount),
        message: `Coupon ${cleanCode} applied! You save ₹${discount}.`
    };
}

async function createOrder({ studentEmail, itemType, itemRefId, amount, couponCode, idempotencyKey }) {
    if (idempotencyKey) {
        const existing = await get('SELECT * FROM payments WHERE idempotency_key = ?', [idempotencyKey]);
        if (existing) {
            return { order: existing, idempotent: true };
        }
    }

    const grossAmount = Math.max(0, parseInt(amount, 10) || 0);
    let discountAmount = 0;
    let appliedCoupon = null;

    if (couponCode) {
        const check = await validateCoupon({ code: couponCode, amount: grossAmount, itemType });
        if (!check.valid) {
            throw new Error(check.message);
        }
        discountAmount = check.discountAmount;
        appliedCoupon = check.coupon.code;
    }

    const netAmount = Math.max(0, grossAmount - discountAmount);
    const orderId = `ORD-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    await run(
        `INSERT INTO payments (order_id, idempotency_key, gateway, student_email, item_type, item_ref_id, gross_amount, discount_amount, net_amount, coupon_code, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'created')`,
        [orderId, idempotencyKey || null, config.payment.provider, studentEmail, itemType, itemRefId ? String(itemRefId) : null, grossAmount, discountAmount, netAmount, appliedCoupon]
    );

    const order = await get('SELECT * FROM payments WHERE order_id = ?', [orderId]);
    return { order, idempotent: false };
}

function verifyGatewaySignature({ orderId, gatewayPaymentId, signature }) {
    if (config.payment.provider === 'mock') {
        return true;
    }
    if (!config.payment.keySecret) {
        throw new Error('Payment gateway keySecret is not configured.');
    }
    if (!signature || !gatewayPaymentId) {
        return false;
    }
    const expected = crypto
        .createHmac('sha256', config.payment.keySecret)
        .update(`${orderId}|${gatewayPaymentId}`)
        .digest('hex');
    const sigBuf = Buffer.from(String(signature), 'utf8');
    const expBuf = Buffer.from(expected, 'utf8');
    if (sigBuf.length !== expBuf.length) return false;
    return crypto.timingSafeEqual(sigBuf, expBuf);
}

async function verifyAndCapturePayment({ orderId, gatewayPaymentId, signature }) {
    const payment = await get('SELECT * FROM payments WHERE order_id = ?', [orderId]);
    if (!payment) throw new Error('Payment order not found.');

    if (payment.status === 'paid') {
        return { payment, alreadyPaid: true };
    }

    // Verify signature when using real gateway
    if (!verifyGatewaySignature({ orderId, gatewayPaymentId, signature })) {
        await run(`UPDATE payments SET status = 'failed', updated_at = CURRENT_TIMESTAMP WHERE order_id = ?`, [orderId]);
        throw new Error('Payment signature verification failed.');
    }

    const receiptNumber = `RCPT-${new Date().getFullYear()}-${String(payment.id).padStart(5, '0')}`;
    const gpId = gatewayPaymentId || `PAY_${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    await run(
        `UPDATE payments SET status = 'paid', gateway_payment_id = ?, receipt_number = ?, updated_at = CURRENT_TIMESTAMP WHERE order_id = ?`,
        [gpId, receiptNumber, orderId]
    );

    if (payment.coupon_code) {
        await run('UPDATE coupons SET used_count = used_count + 1 WHERE code = ?', [payment.coupon_code]);
    }

    // Grant entitlement for premium videos
    if (payment.item_type === 'premium_videos') {
        await run(
            `INSERT OR REPLACE INTO subscriptions (student_email, plan_name, amount, status, payment_id, started_at, expires_at)
             VALUES (?, 'Senior Insider', ?, 'active', ?, CURRENT_TIMESTAMP, DATE('now', '+1 year'))`,
            [payment.student_email, payment.net_amount, payment.id]
        );
    }

    // Qualify referral if this student was referred
    const pendingRef = await get(`SELECT * FROM referrals WHERE referee_email = ? AND status = 'signed_up'`, [payment.student_email]);
    if (pendingRef) {
        await run(`UPDATE referrals SET status = 'rewarded', qualified_at = CURRENT_TIMESTAMP WHERE id = ?`, [pendingRef.id]);
        await run(`UPDATE users SET reward_points = reward_points + ? WHERE email = ?`, [pendingRef.reward_points, pendingRef.referrer_email]);
    }

    const updated = await get('SELECT * FROM payments WHERE order_id = ?', [orderId]);
    return { payment: updated, alreadyPaid: false };
}

async function processRefund({ paymentId, refundAmount, reason }) {
    const payment = await get('SELECT * FROM payments WHERE id = ?', [paymentId]);
    if (!payment) throw new Error('Payment record not found.');
    if (payment.status !== 'paid' && payment.status !== 'partially_refunded') {
        throw new Error('Only paid transactions can be refunded.');
    }

    const amountToRefund = refundAmount ? Math.min(parseInt(refundAmount, 10), payment.net_amount) : payment.net_amount;
    const newStatus = amountToRefund >= payment.net_amount ? 'refunded' : 'partially_refunded';

    await run(
        `UPDATE payments SET status = ?, refund_amount = ?, refund_reason = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
        [newStatus, amountToRefund, reason || 'Admin approved refund', paymentId]
    );

    if (payment.item_type === 'premium_videos' && newStatus === 'refunded') {
        await run(`UPDATE subscriptions SET status = 'revoked' WHERE student_email = ?`, [payment.student_email]);
    }

    return get('SELECT * FROM payments WHERE id = ?', [paymentId]);
}

module.exports = {
    validateCoupon,
    createOrder,
    verifyGatewaySignature,
    verifyAndCapturePayment,
    processRefund
};
