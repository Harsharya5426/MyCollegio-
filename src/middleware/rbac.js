const { logAudit } = require('./audit');

const MODULES = {
    COUNSELLING: 'counselling',
    HACKATHONS: 'hackathons',
    MENTORSHIP: 'mentorship',
    STUDENT: 'student',
    ADMIN: 'admin'
};

const MODULE_PERMISSIONS = {
    super_admin: ['*'],
    admin: ['*'],
    counselling_admin: ['counselling:*', 'student:read_counselling'],
    hackathon_admin: ['hackathons:*', 'student:read_hackathons'],
    mentorship_admin: ['mentorship:*', 'student:read_mentorship'],
    counsellor: ['counselling:assigned', 'counselling:message', 'counselling:recommend'],
    senior: ['mentorship:self', 'mentorship:availability', 'mentorship:videos'],
    student: ['student:self', 'counselling:purchase', 'counselling:my_cases', 'mentorship:book', 'mentorship:rate', 'hackathons:register']
};

/**
 * Checks if a given role has permission for a specific module and action
 */
function hasPermission(role, module, action = 'read') {
    if (!role) return false;
    if (role === 'super_admin' || role === 'admin') return true;

    const perms = MODULE_PERMISSIONS[role] || [];
    if (perms.includes('*')) return true;
    if (perms.includes(`${module}:*`)) return true;
    if (perms.includes(`${module}:${action}`)) return true;

    return false;
}

/**
 * Middleware: Strictly requires permission for a module
 * E.g., requireModule('counselling', 'admin')
 */
function requireModule(module, requiredLevel = 'read') {
    return (req, res, next) => {
        if (!req.user) {
            return res.status(401).json({
                success: false,
                error: 'Authentication required. Please sign in.',
                code: 'AUTH_REQUIRED'
            });
        }

        const role = req.user.role;

        // Check if admin level is required
        if (requiredLevel === 'admin') {
            const isAdminForModule =
                role === 'super_admin' ||
                role === 'admin' ||
                role === `${module}_admin`;

            if (!isAdminForModule) {
                logAudit(req, {
                    action: 'UNAUTHORIZED_CROSS_MODULE_ATTEMPT',
                    targetType: module,
                    outcome: 'forbidden',
                    metadata: { userRole: role, attemptedModule: module, attemptedLevel: requiredLevel }
                });

                return res.status(403).json({
                    success: false,
                    error: `Access Denied: Your account role (${role}) does not have administrative permissions for the ${module.toUpperCase()} module.`,
                    code: 'CROSS_MODULE_FORBIDDEN',
                    module
                });
            }
            return next();
        }

        // Standard action permission check
        if (!hasPermission(role, module, requiredLevel)) {
            return res.status(403).json({
                success: false,
                error: `Access Denied: You do not have '${requiredLevel}' permission for the ${module} module.`,
                code: 'MODULE_PERMISSION_DENIED',
                module
            });
        }

        next();
    };
}

module.exports = {
    MODULES,
    MODULE_PERMISSIONS,
    hasPermission,
    requireModule
};
