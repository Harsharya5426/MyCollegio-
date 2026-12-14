const express = require('express');
const cors = require('cors');
const path = require('path');
const config = require('./src/config/env');
const { initDB } = require('./src/db/sqlite');
const { optionalAuth, csrfProtect, protectDashboardPage, getDashboardPathForRole } = require('./src/middleware/auth');
const { securityHeaders, rateLimit } = require('./src/middleware/security');

const authRoutes = require('./src/routes/auth');
const predictorRoutes = require('./src/routes/predictor');
const seniorsRoutes = require('./src/routes/seniors');
const counsellingRoutes = require('./src/routes/counselling');
const hackathonsRoutes = require('./src/routes/hackathons');
const aiRoutes = require('./src/routes/ai');
const documentsRoutes = require('./src/routes/documents');
const paymentsRoutes = require('./src/routes/payments');
const notificationsRoutes = require('./src/routes/notifications');
const searchRoutes = require('./src/routes/search');
const cmsRoutes = require('./src/routes/cms');
const adminRoutes = require('./src/routes/admin');
const seniorVideosRoutes = require('./src/routes/senior_videos');
const counsellingServicesRoutes = require('./src/routes/counselling_services');
const choiceFillingRoutes = require('./src/routes/choice_filling');
const mentorReviewsRoutes = require('./src/routes/mentor_reviews');
const dataIntegrationRoutes = require('./src/routes/data_integration');
const dataIntegrationService = require('./src/services/data_integration_service');
const admissionsRoutes = require('./src/routes/admissions');
const opportunitiesRoutes = require('./src/routes/opportunities');
const recommendationsRoutes = require('./src/routes/recommendations');
const announcementsRoutes = require('./src/routes/announcements');
const feedbackRoutes = require('./src/routes/feedback');
const announcementsService = require('./src/services/announcements_service');
const opportunityDiscoveryService = require('./src/services/opportunity_discovery_service');

function createApp() {
    const app = express();
    app.set('trust proxy', 1);

    app.use(securityHeaders);

    // Explicit CORS origin allowlist (never wildcard with credentials)
    const allowedOrigins = new Set(
        [
            ...(config.corsOrigins || []),
            config.frontendUrl,
            config.backendUrl,
            config.appUrl
        ]
            .map(o => String(o || '').trim().replace(/\/+$/, ''))
            .filter(Boolean)
    );
    const devLocalhostOriginRe = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i;

    const isOriginAllowed = (origin) => {
        if (!origin) return true; // Same-origin navigation, curl, server-to-server
        const normalized = String(origin).trim().replace(/\/+$/, '');
        if (allowedOrigins.has(normalized)) return true;
        if (config.nodeEnv !== 'production' && devLocalhostOriginRe.test(normalized)) {
            return true;
        }
        return false;
    };

    const corsOptions = {
        origin: (origin, cb) => {
            if (isOriginAllowed(origin)) {
                return cb(null, true);
            }
            const err = new Error('Origin not allowed by CORS policy');
            err.status = 403;
            err.code = 'CORS_ORIGIN_DENIED';
            return cb(err);
        },
        credentials: true,
        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token', 'X-Requested-With', 'X-Cron-Secret', 'Accept'],
        exposedHeaders: ['X-RateLimit-Limit', 'X-RateLimit-Remaining', 'Retry-After'],
        maxAge: 600,
        optionsSuccessStatus: 204
    };

    app.use((req, res, next) => {
        res.setHeader('Vary', 'Origin');
        next();
    });
    app.use(cors(corsOptions));
    app.options(/.*/, cors(corsOptions));
    app.use(express.json({ limit: '50mb' }));
    app.use(express.urlencoded({ extended: true, limit: '50mb' }));
    app.use('/api', rateLimit({ windowMs: 60_000, max: 300, keyPrefix: 'api' }));
    app.use(optionalAuth);
    app.use('/api', csrfProtect);

    // Protected Role-Based Dashboard HTML Routes (Enforced server-side before static serving)
    const sendDashboardHtml = (req, res) => res.sendFile(path.join(__dirname, 'public', 'dashboard.html'));
    const sendMentorDashboardHtml = (req, res) => res.sendFile(path.join(__dirname, 'public', 'mentor-dashboard.html'));
    const sendAdminHtml = (req, res) => res.sendFile(path.join(__dirname, 'public', 'admin.html'));
    const adminRoles = ['admin', 'super_admin', 'counselling_admin', 'hackathon_admin', 'mentorship_admin'];

    app.get(['/student-dashboard', '/student-dashboard.html'], protectDashboardPage(['student']), sendDashboardHtml);
    app.get(['/mentor-dashboard', '/mentor-dashboard.html'], protectDashboardPage(['senior']), sendMentorDashboardHtml);
    app.get(['/admin-dashboard', '/admin-dashboard.html', '/admin.html'], protectDashboardPage(adminRoles), sendAdminHtml);
    app.get(['/dashboard', '/dashboard.html'], protectDashboardPage(['student', 'senior', ...adminRoles]), (req, res) => {
        return res.redirect(302, getDashboardPathForRole(req.user.role));
    });

    // Dedicated MyCollegio AI Webpage
    app.get(['/mycollegio-ai', '/mycollegio-ai.html'], (req, res) => {
        res.sendFile(path.join(__dirname, 'public', 'mycollegio-ai.html'));
    });

    // Dedicated Platform Feedback Webpage
    app.get(['/feedback', '/feedback.html'], (req, res) => {
        res.sendFile(path.join(__dirname, 'public', 'feedback.html'));
    });

    // Public static frontend (never exposes storage/documents)
    app.use(express.static(path.join(__dirname, 'public')));

    // Health check
    app.get('/api/health', (req, res) => {
        res.json({ success: true, status: 'ok', timestamp: new Date().toISOString() });
    });

    // Live platform metrics (grounded directly in SQLite database)
    app.get('/api/public/stats', async (req, res) => {
        try {
            const { get } = require('./src/db/sqlite');
            const [colleges, cutoffs, competitions, authorities, seniors] = await Promise.all([
                get('SELECT COUNT(*) as count FROM colleges'),
                get("SELECT COUNT(*) as count FROM cutoff_records WHERE status IS NULL OR status = 'published'"),
                get("SELECT COUNT(*) as count FROM opportunities WHERE (is_active IS NULL OR is_active = 1) AND (registration_deadline IS NULL OR datetime(registration_deadline) > datetime('now'))"),
                get('SELECT COUNT(*) as count FROM counselling_authorities'),
                get("SELECT COUNT(*) as count FROM seniors WHERE (status IN ('active', 'approved', 'verified') OR status IS NULL)")
            ]);
            res.json({
                success: true,
                stats: {
                    colleges: colleges?.count || 0,
                    cutoffs: cutoffs?.count || 0,
                    activeCompetitions: competitions?.count || 0,
                    authorities: authorities?.count || 0,
                    seniors: seniors?.count || 0
                }
            });
        } catch (err) {
            res.status(500).json({ success: false, error: err.message });
        }
    });

    // Modular PRD API Routes
    app.use('/api/auth', authRoutes);
    app.use('/api/ai', aiRoutes);
    const { requireAuth } = require('./src/middleware/auth');
    app.post('/api/chat', requireAuth, aiRoutes.aiRateLimit, aiRoutes.handleChatPost);
    app.use('/api/documents', documentsRoutes);
    app.use('/api', paymentsRoutes);
    app.use('/api/notifications', notificationsRoutes);
    app.use('/api/search', searchRoutes);
    app.use('/api/cms', cmsRoutes);
    app.use('/api/admin', adminRoutes);
    app.use('/api/senior-videos', seniorVideosRoutes);
    app.use('/api/counselling-services', counsellingServicesRoutes);
    app.use('/api/choice-filling', choiceFillingRoutes);
    app.use('/api/mentor-reviews', mentorReviewsRoutes);
    app.use('/api/integration', dataIntegrationRoutes);
    app.use('/api/admissions', admissionsRoutes);
    app.use('/api/recommendations', recommendationsRoutes);
    app.use('/api/announcements', announcementsRoutes);
    app.use('/api/feedback', feedbackRoutes);
    app.use('/api/opportunities', opportunitiesRoutes);
    app.use('/api/competitions', (req, res, next) => {
        if (!req.query.opportunity_type) req.query.opportunity_type = 'Competition';
        next();
    }, opportunitiesRoutes);

    // Production / Serverless 12-Hour Scheduled Cron Endpoint (Vercel Cron, GitHub Actions, Cloud Scheduler)
    const handleCronSync = async (req, res) => {
        const providedSecret = req.headers['x-cron-secret']
            || (String(req.headers.authorization || '').startsWith('Bearer ') ? String(req.headers.authorization).slice(7).trim() : '');
        const isAdmin = req.user && ['admin', 'super_admin', 'hackathon_admin'].includes(req.user.role);
        const secretValid = Boolean(config.cronSecret && providedSecret === config.cronSecret);
        if (!isAdmin && !secretValid) {
            return res.status(401).json({ success: false, error: 'Unauthorized: Valid CRON_SECRET or admin session required.' });
        }
        try {
            const hackathonsCacheService = require('./src/services/hackathons_cache_service');
            const intervalHours = config.syncIntervalHours || 12;
            const [oppRes, annRes, dataRes] = await Promise.allSettled([
                hackathonsCacheService.triggerScheduledSyncIfDue('production_cron'),
                announcementsService.triggerScheduledSyncIfDue('production_cron', intervalHours),
                dataIntegrationService.triggerScheduledSyncIfDue('production_cron', intervalHours * 60)
            ]);
            const result = oppRes.status === 'fulfilled' ? oppRes.value : { status: 'failed', error: oppRes.reason?.message };
            res.json({
                success: true,
                result,
                announcements: annRes.status === 'fulfilled' ? annRes.value : { success: false, error: annRes.reason?.message },
                dataIntegration: dataRes.status === 'fulfilled' ? dataRes.value : { success: false, error: dataRes.reason?.message }
            });
        } catch (err) {
            res.status(500).json({ success: false, error: err.message });
        }
    };
    app.get('/api/cron/sync-opportunities', handleCronSync);
    app.post('/api/cron/sync-opportunities', handleCronSync);
    app.use('/api', predictorRoutes);
    app.use('/api', seniorsRoutes);
    app.use('/api', counsellingRoutes);
    app.use('/api', hackathonsRoutes);

    // Global error handler (preserves CORS headers on 4xx/5xx responses)
    app.use((err, req, res, next) => {
        if (err && err.code === 'CORS_ORIGIN_DENIED') {
            console.warn('[CORS Rejection]', JSON.stringify({
                origin: req.headers.origin || null,
                method: req.method,
                path: req.originalUrl,
                ip: req.ip
            }));
            return res.status(403).json({
                success: false,
                error: 'Origin not allowed by CORS policy.'
            });
        }

        const origin = req.headers.origin;
        if (origin && isOriginAllowed(origin)) {
            res.setHeader('Access-Control-Allow-Origin', origin);
            res.setHeader('Access-Control-Allow-Credentials', 'true');
            res.setHeader('Vary', 'Origin');
        }

        const status = err.status || 500;
        console.error('[Server Error]', JSON.stringify({
            status,
            method: req.method,
            path: req.originalUrl,
            message: err.message
        }));
        res.status(status).json({
            success: false,
            error: (config.nodeEnv === 'production' && status >= 500)
                ? 'An unexpected error occurred.'
                : (err.message || 'Request failed.')
        });
    });

    return app;
}

if (require.main === module) {
    process.on('uncaughtException', (err) => {
        console.error('[UncaughtException]', err);
    });
    process.on('unhandledRejection', (reason) => {
        console.error('[UnhandledRejection]', reason);
    });

    initDB()
        .then(async () => {
            config.validateEnv();
            await opportunityDiscoveryService.refreshDeadlineStatuses().catch(() => {});
            dataIntegrationService.startScheduler(config.syncIntervalHours * 60);
            opportunityDiscoveryService.startScheduler(config.syncIntervalHours);
            announcementsService.startScheduler(config.syncIntervalHours || 12);
            setTimeout(() => {
                announcementsService.triggerScheduledSyncIfDue('startup_sync', config.syncIntervalHours || 12).catch(() => {});
            }, 2500).unref();
            const app = createApp();
            const server = app.listen(config.port, () => {
                console.log(`MYCOLLEGIO Modular Server running on http://localhost:${config.port}`);
            });
            server.on('error', (err) => {
                console.error('[Server listen error]', err);
            });

            const shutdown = (sig) => {
                console.log(`[Shutdown] Received ${sig}, closing HTTP server...`);
                server.close(() => {
                    process.exit(0);
                });
                setTimeout(() => process.exit(0), 8000).unref();
            };
            process.on('SIGTERM', () => shutdown('SIGTERM'));
            process.on('SIGINT', () => shutdown('SIGINT'));
        })
        .catch((err) => {
            console.error('Failed to initialize database:', err);
            process.exit(1);
        });
}

module.exports = { createApp, initDB };
