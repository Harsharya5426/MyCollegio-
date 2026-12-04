const { run } = require('../db/sqlite');

/**
 * Record an audit log entry without storing secrets, OTPs, or raw document contents (PRD §17).
 */
async function logAudit({
    actorId = null,
    actorEmail = 'anonymous',
    actorRole = 'guest',
    action,
    targetType = null,
    targetId = null,
    outcome = 'success',
    metadata = null,
    ipAddress = null
}) {
    try {
        const safeMeta = metadata ? JSON.stringify(metadata).slice(0, 1000) : null;
        await run(
            `INSERT INTO audit_logs (actor_id, actor_email, actor_role, action, target_type, target_id, outcome, metadata, ip_address)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [actorId, actorEmail, actorRole, action, targetType, targetId ? String(targetId) : null, outcome, safeMeta, ipAddress]
        );
    } catch (err) {
        console.error('[AuditLog] Failed to write audit log:', err.message);
    }
}

module.exports = { logAudit };
