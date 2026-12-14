const path = require('path');

// Lightweight .env loader (no external dependency required)
const fs = require('fs');
const envPath = path.resolve(process.cwd(), '.env');
if (fs.existsSync(envPath)) {
    const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
    for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const eqIdx = trimmed.indexOf('=');
        if (eqIdx === -1) continue;
        const key = trimmed.slice(0, eqIdx).trim();
        const val = trimmed.slice(eqIdx + 1).trim();
        if (!(key in process.env)) {
            process.env[key] = val;
        }
    }
}

module.exports = {
    port: parseInt(process.env.PORT, 10) || 3000,
    nodeEnv: process.env.NODE_ENV || 'development',
    appSecret: process.env.SESSION_SECRET || process.env.APP_SECRET || 'mycollegio-dev-secret-do-not-use-in-prod',
    frontendUrl: process.env.FRONTEND_URL || process.env.APP_URL || 'http://localhost:3000',
    backendUrl: process.env.BACKEND_URL || process.env.APP_URL || 'http://localhost:3000',
    appUrl: process.env.APP_URL || process.env.FRONTEND_URL || 'http://localhost:3000',
    apiBaseUrl: process.env.API_BASE_URL || '/api',
    emailRedirectUrl: process.env.EMAIL_REDIRECT_URL || `${(process.env.FRONTEND_URL || process.env.APP_URL || 'http://localhost:3000').replace(/\/+$/, '')}/index.html`,
    authCallbackUrl: process.env.AUTH_CALLBACK_URL || `${(process.env.BACKEND_URL || process.env.APP_URL || 'http://localhost:3000').replace(/\/+$/, '')}/api/auth/google`,
    sqlitePath: process.env.SQLITE_PATH || process.env.DB_PATH || path.join(process.cwd(), 'mycollegio.db'),
    storageDir: path.join(process.cwd(), 'storage', 'documents'),
    supabase: {
        url: String(process.env.SUPABASE_URL || '').trim().replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, ''),
        anonKey: String(process.env.SUPABASE_ANON_KEY || '').trim(),
        serviceRoleKey: String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim()
    },
    google: {
        clientId: process.env.GOOGLE_CLIENT_ID || '',
        clientSecret: process.env.GOOGLE_CLIENT_SECRET || ''
    },
    payment: {
        provider: process.env.PAYMENT_PROVIDER || 'mock',
        keyId: process.env.PAYMENT_KEY_ID || '',
        keySecret: process.env.PAYMENT_KEY_SECRET || '',
        webhookSecret: process.env.PAYMENT_WEBHOOK_SECRET || 'dev-webhook-secret'
    },
    ai: {
        provider: process.env.AI_PROVIDER || 'gemini',
        geminiApiKey: process.env.GEMINI_API_KEY || '',
        geminiModel: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
        geminiFallbackModel: process.env.GEMINI_FALLBACK_MODEL || 'gemini-3.5-flash'
    },
    notifications: {
        emailProvider: process.env.EMAIL_PROVIDER || (process.env.BREVO_API_KEY ? 'brevo' : 'mock'),
        brevoApiKey: process.env.BREVO_API_KEY || '',
        emailApiKey: process.env.BREVO_API_KEY || process.env.EMAIL_API_KEY || '',
        emailFromName: process.env.EMAIL_FROM_NAME || 'MyCollegio',
        emailFromAddress: process.env.EMAIL_FROM_ADDRESS || '',
        whatsappApiKey: process.env.WHATSAPP_API_KEY || ''
    },
    brabble: {
        apiKey: process.env.BRABBLE_API_KEY || '',
        baseUrl: process.env.BRABBLE_BASE_URL || 'https://brabble.ai/api/listings'
    },
    apish: {
        apiKey: process.env.APISH_API_KEY || '',
        baseUrl: process.env.APISH_BASE_URL || 'https://api.api.sh/unstop/v1'
    },
    syncIntervalHours: parseInt(process.env.SYNC_INTERVAL_HOURS, 10) || 12,
    corsOrigins: (process.env.CORS_ALLOWED_ORIGINS || process.env.ALLOWED_ORIGINS || process.env.CORS_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean),
    cronSecret: process.env.CRON_SECRET || ''
};

module.exports.validateEnv = function validateEnv() {
    const warnings = [];
    const nodeEnv = module.exports.nodeEnv;
    const isProd = nodeEnv === 'production';

    if (module.exports.appSecret === 'mycollegio-dev-secret-do-not-use-in-prod' || String(module.exports.appSecret).length < 32) {
        if (isProd) {
            throw new Error('FATAL: APP_SECRET/SESSION_SECRET must be set to a cryptographically strong secret (>= 32 chars) in production.');
        }
        warnings.push('APP_SECRET is using the fallback dev secret or is shorter than 32 chars.');
    }

    if (isProd && module.exports.corsOrigins.length === 0) {
        throw new Error('FATAL: ALLOWED_ORIGINS or CORS_ORIGINS must be configured in production.');
    }

    if (isProd) {
        if (module.exports.payment.provider === 'mock' && process.env.ALLOW_MOCK_PAYMENT_IN_PROD !== 'true') {
            throw new Error('FATAL: PAYMENT_PROVIDER=mock is not allowed in production without ALLOW_MOCK_PAYMENT_IN_PROD=true.');
        }
        if (module.exports.payment.provider !== 'mock') {
            if (!module.exports.payment.keyId || !module.exports.payment.keySecret) {
                throw new Error('FATAL: PAYMENT_KEY_ID and PAYMENT_KEY_SECRET must be configured for live payments in production.');
            }
            if (module.exports.payment.webhookSecret === 'dev-webhook-secret') {
                throw new Error('FATAL: PAYMENT_WEBHOOK_SECRET must not use the dev fallback in production.');
            }
        }
    }

    if (!module.exports.ai.geminiApiKey) {
        warnings.push('GEMINI_API_KEY not configured; AI Assistant uses local database-grounded synthesizer.');
    }
    if (warnings.length && nodeEnv !== 'test') {
        warnings.forEach(w => console.warn(`[Config Warning] ${w}`));
    }
    return { valid: true, warnings };
};
