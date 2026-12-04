/**
 * Development-Only Administrator Provisioning Script
 * Usage (non-production):
 *   node scripts/create-dev-admin.js --email=admin@domain.com --username=sysadmin --password=YourStrongPassword1
 * Or via env vars: DEV_ADMIN_EMAIL, DEV_ADMIN_USERNAME, DEV_ADMIN_PASSWORD
 */
const config = require('../src/config/env');
const { initDB, getDb } = require('../src/db/sqlite');
const { provisionAdminAccount } = require('../src/services/auth_service');

function parseArgs(argv) {
    const out = {};
    for (const arg of argv.slice(2)) {
        const m = arg.match(/^--([^=]+)=(.+)$/);
        if (m) out[m[1]] = m[2];
    }
    return out;
}

(async () => {
    if (config.nodeEnv === 'production' && process.env.ALLOW_ADMIN_BOOTSTRAP !== 'true') {
        console.error('Refused: CLI dev admin bootstrap is restricted to non-production environments unless ALLOW_ADMIN_BOOTSTRAP=true.');
        process.exit(1);
    }

    const args = parseArgs(process.argv);
    const email = args.email || process.env.DEV_ADMIN_EMAIL;
    const username = args.username || process.env.DEV_ADMIN_USERNAME;
    const password = args.password || process.env.DEV_ADMIN_PASSWORD;
    const fullName = args.name || process.env.DEV_ADMIN_NAME || 'Platform Administrator';
    const superAdmin = args.super === 'true';

    if (!email || !username || !password) {
        console.error('Missing required inputs. Provide --email, --username, and --password (or DEV_ADMIN_* env vars).');
        process.exit(1);
    }

    await initDB();
    const admin = await provisionAdminAccount({ email, username, fullName, password, superAdmin });
    console.log(`Administrator account provisioned: ${admin.email} (username: ${admin.username}, role: ${admin.role}, 2FA enabled: ${admin.two_factor_enabled})`);
    await new Promise(resolve => getDb().close(() => resolve()));
})();
