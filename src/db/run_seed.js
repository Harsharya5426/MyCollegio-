#!/usr/bin/env node
'use strict';

require('../config/env');
process.env.RUN_STARTUP_SEED = 'true';

const { initDB, getDb } = require('./sqlite');

(async () => {
    try {
        console.log('[Seed CLI] Starting explicit database seed...');
        await initDB();
        console.log('[Seed CLI] Database seeding completed successfully.');
        const db = getDb();
        if (db && typeof db.end === 'function') {
            await db.end();
        } else if (db && typeof db.close === 'function') {
            await new Promise((resolve) => db.close(() => resolve()));
        }
        process.exit(0);
    } catch (err) {
        console.error('[Seed CLI] Failed:', err.message);
        process.exit(1);
    }
})();
