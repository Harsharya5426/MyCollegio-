const config = require('../config/env');

let testAdapters = null;

/**
 * Allows automated tests to inject controlled email delivery adapters
 * to verify OTP payloads and Brevo failure handling without live HTTP calls.
 */
function setDeliveryAdaptersForTest(adapters) {
    testAdapters = adapters || null;
}

function buildEmailHtml({ fullName, otp, expiresMinutes, purpose }) {
    const safeName = String(fullName || 'Aspirant').replace(/[<>&"]/g, '');
    return `
        <div style="font-family: 'Inter', Arial, sans-serif; max-width: 540px; margin: 0 auto; background: #FFFDF5; border: 1px solid #FCE6A4; border-radius: 16px; padding: 28px; color: #082447;">
            <div style="text-align: center; margin-bottom: 18px;">
                <h2 style="margin: 0; color: #082447; font-size: 22px;">My<span style="color: #F28C0F;">Collegio</span></h2>
                <p style="margin: 4px 0 0; font-size: 12px; color: #64748B;">Right College &bull; Real Guidance &bull; Brighter Future</p>
            </div>
            <h3 style="margin: 0 0 12px; color: #082447; font-size: 17px;">Email Verification</h3>
            <p style="font-size: 15px; line-height: 1.5;">Hi <strong>${safeName}</strong>,</p>
            <p style="font-size: 14px; line-height: 1.6; color: #334155;">
                You received this email because you registered an account on MyCollegio. Enter the following 6-digit verification code for <strong>${purpose}</strong>:
            </p>
            <div style="text-align: center; margin: 24px 0;">
                <span style="display: inline-block; background: #082447; color: #F7B519; font-family: monospace; font-size: 32px; font-weight: 800; letter-spacing: 8px; padding: 14px 26px; border-radius: 12px;">
                    ${otp}
                </span>
            </div>
            <p style="font-size: 13px; color: #64748B; text-align: center; margin-bottom: 8px;">
                This code expires in <strong>${expiresMinutes} minutes</strong>.
            </p>
            <p style="font-size: 12px; color: #991B1B; text-align: center; margin-bottom: 20px;">
                Security Warning: Never share this verification code with anyone.
            </p>
            <hr style="border: none; border-top: 1px solid #E2E8F0; margin: 16px 0;" />
            <p style="font-size: 11px; color: #94A3B8; text-align: center; margin: 0;">
                &copy; ${new Date().getFullYear()} MyCollegio &bull; Automated Verification Email
            </p>
        </div>
    `;
}

async function sendEmailOtp({ to, fullName, otp, expiresMinutes = 5, purpose = 'Email Verification' }) {
    if (testAdapters && typeof testAdapters.sendEmail === 'function') {
        return testAdapters.sendEmail({ to, fullName, otp, expiresMinutes, purpose });
    }

    const provider = String(config.notifications.emailProvider || 'mock').toLowerCase();
    const apiKey = config.notifications.brevoApiKey || config.notifications.emailApiKey;
    const fromEmail = String(config.notifications.emailFromAddress || '').trim();
    const fromName = String(config.notifications.emailFromName || 'MyCollegio').trim();
    const subject = 'Your MyCollegio Verification Code';
    const html = buildEmailHtml({ fullName, otp, expiresMinutes, purpose });

    if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
        return { channel: 'email', provider: 'brevo', status: 'failed', error: 'Invalid recipient email address.' };
    }

    if (provider === 'mock') {
        if (config.nodeEnv === 'production') {
            return { channel: 'email', provider: 'brevo', status: 'failed', error: 'Mock email delivery is disabled in production. Configure BREVO_API_KEY and EMAIL_FROM_ADDRESS.' };
        }
        return { channel: 'email', provider: 'mock', status: 'mocked', messageId: `mock_email_${Date.now()}` };
    }

    if (!apiKey) {
        return { channel: 'email', provider: 'brevo', status: 'failed', error: 'Missing BREVO_API_KEY in backend environment configuration.' };
    }

    if (!fromEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fromEmail)) {
        return { channel: 'email', provider: 'brevo', status: 'failed', error: 'Missing or invalid EMAIL_FROM_ADDRESS. Configure a verified Brevo sender email.' };
    }

    try {
        const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
            method: 'POST',
            signal: AbortSignal.timeout(10000),
            headers: {
                accept: 'application/json',
                'api-key': apiKey,
                'content-type': 'application/json'
            },
            body: JSON.stringify({
                sender: { name: fromName, email: fromEmail },
                to: [{ email: to, name: fullName || to }],
                subject,
                htmlContent: html
            })
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
            return {
                channel: 'email',
                provider: 'brevo',
                status: 'failed',
                errorCode: data.code || `HTTP_${resp.status}`,
                error: data.message || `Brevo API error (HTTP ${resp.status})`
            };
        }
        return {
            channel: 'email',
            provider: 'brevo',
            status: 'accepted',
            messageId: data.messageId || null
        };
    } catch (err) {
        return {
            channel: 'email',
            provider: 'brevo',
            status: 'failed',
            errorCode: err.name || 'NETWORK_ERROR',
            error: err.message || 'Brevo request failed.'
        };
    }
}

module.exports = {
    sendEmailOtp,
    setDeliveryAdaptersForTest
};
