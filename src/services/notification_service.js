const { get, run } = require('../db/sqlite');

async function getPreferences(userEmail) {
    let prefs = await get('SELECT * FROM notification_preferences WHERE user_email = ?', [userEmail]);
    if (!prefs) {
        await run('INSERT OR IGNORE INTO notification_preferences (user_email) VALUES (?)', [userEmail]);
        prefs = await get('SELECT * FROM notification_preferences WHERE user_email = ?', [userEmail]);
    }
    return prefs;
}

async function sendNotification({ userEmail, category, title, message, actionUrl = null, transactional = false }) {
    if (!userEmail) return null;
    const prefs = await getPreferences(userEmail);

    // Honor opt-outs for non-transactional alerts
    if (!transactional) {
        if (category === 'counselling' && !prefs.counselling_alerts) return { skipped: true, reason: 'opted_out' };
        if (category === 'hackathon' && !prefs.hackathon_alerts) return { skipped: true, reason: 'opted_out' };
        if (category === 'promotion' && !prefs.promotional_alerts) return { skipped: true, reason: 'opted_out' };
    }

    const deliveries = [];
    if (prefs.in_app_enabled || transactional) {
        const res = await run(
            `INSERT INTO notifications (user_email, category, channel, title, message, action_url, delivery_status)
             VALUES (?, ?, 'in_app', ?, ?, ?, 'delivered')`,
            [userEmail, category, title, message, actionUrl]
        );
        deliveries.push({ channel: 'in_app', id: res.lastID });
    }

    // Channel adapter hooks for Email / SMS / WhatsApp when enabled
    if (prefs.email_enabled) deliveries.push({ channel: 'email', status: 'queued_adapter' });
    if (prefs.sms_enabled) deliveries.push({ channel: 'sms', status: 'queued_adapter' });
    if (prefs.whatsapp_enabled) deliveries.push({ channel: 'whatsapp', status: 'queued_adapter' });

    return { deliveries };
}

module.exports = { getPreferences, sendNotification };
