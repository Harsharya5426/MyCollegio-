const fs = require('fs');
const path = require('path');
const { Pool, types } = require('pg');

// Ensure PostgreSQL COUNT(*) / BIGINT (OID 20) parses as JS integer rather than string '0'
types.setTypeParser(20, (val) => (val === null ? null : parseInt(val, 10)));

let pool = null;
let initialized = false;

function getPool() {
    if (pool) return pool;
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) return null;
    pool = new Pool({
        connectionString,
        ssl: connectionString.includes('localhost') || connectionString.includes('127.0.0.1')
            ? false
            : { rejectUnauthorized: false },
        max: 15,
        idleTimeoutMillis: 30000
    });
    return pool;
}

/**
 * Translates SQLite-style '?' placeholders and common SQLite idioms into PostgreSQL syntax.
 */
function translateSqlToPostgres(sql) {
    let idx = 0;
    let inSingleQuote = false;
    let out = '';

    for (let i = 0; i < sql.length; i++) {
        const ch = sql[i];
        if (ch === "'" && sql[i - 1] !== '\\') {
            inSingleQuote = !inSingleQuote;
            out += ch;
            continue;
        }
        if (ch === '?' && !inSingleQuote) {
            idx += 1;
            out += `$${idx}`;
            continue;
        }
        out += ch;
    }

    // Translate SQLite idioms cleanly
    const hasConflictDirective = /\bINSERT\s+OR\s+(?:IGNORE|REPLACE)\s+INTO\b/i.test(sql);
    out = out
        .replace(/INSERT\s+OR\s+(?:IGNORE|REPLACE)\s+INTO\s+/gi, 'INSERT INTO ')
        .replace(/BEGIN\s+IMMEDIATE/gi, 'BEGIN')
        .replace(/DATE\(\s*'now'\s*\)/gi, 'CURRENT_DATE')
        .replace(/DATETIME\(\s*'now'\s*\)/gi, 'CURRENT_TIMESTAMP');

    if (hasConflictDirective && !/ON\s+CONFLICT/i.test(out)) {
        out = out.trim().replace(/;$/, '') + ' ON CONFLICT DO NOTHING';
    }

    return out;
}

async function run(sql, params = []) {
    const p = getPool();
    if (!p) throw new Error('DATABASE_URL is not configured for PostgreSQL.');
    let pgSql = translateSqlToPostgres(sql);
    const isInsert = /^\s*INSERT\s+INTO\s+/i.test(pgSql);
    const hasReturning = /\bRETURNING\b/i.test(pgSql);

    if (isInsert && !hasReturning) {
        const candidateSql = pgSql.trim().replace(/;$/, '') + ' RETURNING id';
        try {
            const res = await p.query(candidateSql, params);
            return { lastID: res.rows[0]?.id || 0, changes: res.rowCount || 0 };
        } catch (err) {
            // Table without an 'id' column (e.g. provider_sync_state with VARCHAR PK)
            if (err.code === '42703') {
                const res = await p.query(pgSql, params);
                return { lastID: 0, changes: res.rowCount || 0 };
            }
            throw err;
        }
    }

    const res = await p.query(pgSql, params);
    return { lastID: res.rows?.[0]?.id || 0, changes: res.rowCount || 0 };
}

async function get(sql, params = []) {
    const p = getPool();
    if (!p) throw new Error('DATABASE_URL is not configured for PostgreSQL.');
    const pgSql = translateSqlToPostgres(sql);
    const res = await p.query(pgSql, params);
    return res.rows[0] || undefined;
}

async function all(sql, params = []) {
    const p = getPool();
    if (!p) throw new Error('DATABASE_URL is not configured for PostgreSQL.');
    const pgSql = translateSqlToPostgres(sql);
    const res = await p.query(pgSql, params);
    return res.rows || [];
}

async function initPostgresDB() {
    if (initialized) return;
    const p = getPool();
    if (!p) throw new Error('DATABASE_URL is not configured for PostgreSQL.');

    const schemaPath = path.join(__dirname, '..', '..', 'database', 'supabase_schema.sql');
    const schemaSql = fs.readFileSync(schemaPath, 'utf8');
    await p.query(schemaSql);
    await p.query(`
        ALTER TABLE external_sources ADD COLUMN IF NOT EXISTS module TEXT;
        ALTER TABLE external_sources ADD COLUMN IF NOT EXISTS integration_type TEXT;
        ALTER TABLE external_sources ADD COLUMN IF NOT EXISTS sync_frequency_minutes INTEGER DEFAULT 360;
        ALTER TABLE external_sources ADD COLUMN IF NOT EXISTS last_sync_status TEXT;
        ALTER TABLE hackathons ADD COLUMN IF NOT EXISTS domain TEXT;
        ALTER TABLE hackathons ADD COLUMN IF NOT EXISTS participation_type TEXT;
        ALTER TABLE hackathons ADD COLUMN IF NOT EXISTS event_start_date TEXT;
        ALTER TABLE hackathons ADD COLUMN IF NOT EXISTS event_end_date TEXT;
        ALTER TABLE hackathons ADD COLUMN IF NOT EXISTS prize_pool TEXT;
        ALTER TABLE hackathons ADD COLUMN IF NOT EXISTS rewards TEXT;
        ALTER TABLE hackathons ADD COLUMN IF NOT EXISTS team_size TEXT;
        ALTER TABLE hackathons ADD COLUMN IF NOT EXISTS registration_fee TEXT;
        ALTER TABLE hackathons ADD COLUMN IF NOT EXISTS skills_categories TEXT;
        ALTER TABLE hackathons ADD COLUMN IF NOT EXISTS official_website TEXT;
        ALTER TABLE hackathons ADD COLUMN IF NOT EXISTS source_type TEXT;
        ALTER TABLE hackathons ADD COLUMN IF NOT EXISTS source_key TEXT;
        ALTER TABLE hackathons ADD COLUMN IF NOT EXISTS external_id TEXT;
        ALTER TABLE hackathons ADD COLUMN IF NOT EXISTS source_url TEXT;
        ALTER TABLE hackathons ADD COLUMN IF NOT EXISTS last_verified_at TIMESTAMP WITH TIME ZONE;
        ALTER TABLE hackathons ADD COLUMN IF NOT EXISTS last_updated_date TIMESTAMP WITH TIME ZONE;
    `);
    initialized = true;
    console.log('[DB] Connected to Supabase PostgreSQL & verified schema.');
}

module.exports = {
    getDb: getPool,
    run,
    get,
    all,
    initDB: initPostgresDB,
    translateSqlToPostgres
};
