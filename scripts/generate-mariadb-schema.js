const fs = require('fs');

const src = fs.readFileSync('src/db/sqlite.js', 'utf8');
const tableMatches = [...src.matchAll(/CREATE TABLE IF NOT EXISTS\s+([a-zA-Z0-9_]+)\s*\(([\s\S]*?)\)\s*`/g)];
const idxMatches = [...src.matchAll(/CREATE INDEX IF NOT EXISTS\s+([a-zA-Z0-9_]+)\s+ON\s+([a-zA-Z0-9_]+)\s*\(([^)]+)\)/g)];

// Extract ensureColumns(tableName, [ ['col', 'def'], ... ]) migrations from src/db/sqlite.js
const ensuredColsByTable = new Map();
for (const em of src.matchAll(/await\s+ensureColumns\(\s*['"]([a-zA-Z0-9_]+)['"]\s*,\s*\[([\s\S]*?)\]\s*\)/g)) {
    const tbl = em[1];
    const arrBody = em[2];
    if (!ensuredColsByTable.has(tbl)) ensuredColsByTable.set(tbl, []);
    for (const pair of arrBody.matchAll(/\[\s*['"]([a-zA-Z0-9_]+)['"]\s*,\s*(['"`])([\s\S]*?)\2\s*\]/g)) {
        ensuredColsByTable.get(tbl).push(`${pair[1]} ${pair[3]}`);
    }
}

const indexedColsByTable = new Map();
const compositeIdxColsByTable = new Map();
for (const m of idxMatches) {
    const tbl = m[2];
    const cols = m[3].split(',').map(c => c.trim().split(/\s+/)[0].replace(/[`'"]/g, ''));
    if (!indexedColsByTable.has(tbl)) indexedColsByTable.set(tbl, new Set());
    cols.forEach(c => indexedColsByTable.get(tbl).add(c));
    if (cols.length > 1) {
        if (!compositeIdxColsByTable.has(tbl)) compositeIdxColsByTable.set(tbl, new Set());
        cols.forEach(c => compositeIdxColsByTable.get(tbl).add(c));
    }
}

for (const m of tableMatches) {
    const tbl = m[1];
    const body = m[2];
    for (const um of body.matchAll(/(?:PRIMARY\s+KEY|UNIQUE|FOREIGN\s+KEY|KEY|INDEX)\s*\(([^)]+)\)/gi)) {
        um[1].split(',').map(c => c.trim().replace(/[`'"]/g, '')).forEach(c => {
            if (!indexedColsByTable.has(tbl)) indexedColsByTable.set(tbl, new Set());
            indexedColsByTable.get(tbl).add(c);
        });
    }
}

function splitTopLevelCommas(body) {
    const items = [];
    let current = '';
    let depth = 0;
    let inQuote = false;
    let quoteChar = '';
    for (let i = 0; i < body.length; i++) {
        const ch = body[i];
        if (inQuote) {
            current += ch;
            if (ch === quoteChar && body[i - 1] !== '\\') inQuote = false;
        } else if (ch === "'" || ch === '"') {
            inQuote = true;
            quoteChar = ch;
            current += ch;
        } else if (ch === '(') {
            depth++;
            current += ch;
        } else if (ch === ')') {
            depth = Math.max(0, depth - 1);
            current += ch;
        } else if (ch === ',' && depth === 0) {
            if (current.trim()) items.push(current.trim());
            current = '';
        } else {
            current += ch;
        }
    }
    if (current.trim()) items.push(current.trim());
    return items;
}

// Collect table-level FOREIGN KEY (col) -> parent(refCol) mappings so child columns match parent types
const tableFkCols = new Map();
for (const m of tableMatches) {
    const tbl = m[1];
    const cleanedBody = m[2].replace(/--[^\r\n]*/g, '');
    const defs = splitTopLevelCommas(cleanedBody);
    const fkSet = new Set();
    for (const def of defs) {
        const fkM = def.replace(/\s+/g, ' ').trim().match(/^FOREIGN\s+KEY\s*\(([^)]+)\)\s*REFERENCES\s+([a-zA-Z0-9_]+)\s*\(\s*id\s*\)/i);
        if (fkM) {
            fkSet.add(fkM[1].trim());
        }
    }
    if (fkSet.size > 0) tableFkCols.set(tbl, fkSet);
}

function convertBody(tbl, body) {
    const idxCols = indexedColsByTable.get(tbl) || new Set();
    const compCols = compositeIdxColsByTable.get(tbl) || new Set();
    const fkToIdCols = tableFkCols.get(tbl) || new Set();
    const cleanedBody = body.replace(/--[^\r\n]*/g, '');
    const defs = splitTopLevelCommas(cleanedBody);

    // Track existing column names so ensureColumns merges without duplicating
    const existingColNames = new Set();
    for (const d of defs) {
        const cm = d.replace(/\s+/g, ' ').trim().match(/^([a-zA-Z0-9_]+)\s+/);
        if (cm && !/^(PRIMARY|UNIQUE|KEY|INDEX|FOREIGN|CONSTRAINT|CHECK)$/i.test(cm[1])) {
            existingColNames.add(cm[1].toLowerCase());
        }
    }
    const extraCols = ensuredColsByTable.get(tbl) || [];
    const insertAt = defs.findIndex(d => /^(PRIMARY\s+KEY|UNIQUE|FOREIGN\s+KEY|CONSTRAINT)\b/i.test(d.trim()));
    const toAppend = [];
    for (const ec of extraCols) {
        const colName = ec.split(/\s+/)[0].toLowerCase();
        if (!existingColNames.has(colName)) {
            existingColNames.add(colName);
            toAppend.push(ec);
        }
    }
    if (toAppend.length > 0) {
        if (insertAt === -1) defs.push(...toAppend);
        else defs.splice(insertAt, 0, ...toAppend);
    }

    const out = [];
    for (let i = 0; i < defs.length; i++) {
        let line = defs[i].replace(/\s+/g, ' ').trim();

        line = line.replace(/\bINTEGER\s+PRIMARY\s+KEY\s+AUTOINCREMENT\b/gi, 'BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY');
        line = line.replace(/\bINTEGER\s+PRIMARY\s+KEY\b/gi, 'BIGINT UNSIGNED NOT NULL PRIMARY KEY');
        line = line.replace(/\bDATETIME\s+DEFAULT\s+CURRENT_TIMESTAMP\b/gi, 'DATETIME DEFAULT CURRENT_TIMESTAMP');
        line = line.replace(/\bREAL\b/gi, 'DOUBLE');
        line = line.replace(/\bBOOLEAN\b/gi, 'TINYINT(1)');
        line = line.replace(/\bINTEGER\b/gi, 'INT');

        // Convert TEXT to VARCHAR if UNIQUE, PRIMARY KEY, indexed, or has DEFAULT
        const colMatch = line.match(/^([a-zA-Z0-9_]+)\s+TEXT\b(.*)$/i);
        if (colMatch) {
            const colName = colMatch[1];
            const rest = colMatch[2];
            if (tbl === 'role_permissions' && colName === 'role_code') {
                line = `${colName} VARCHAR(100)${rest}`;
            } else if (tbl === 'role_permissions' && colName === 'permission_code') {
                line = `${colName} VARCHAR(150)${rest}`;
            } else if (colName === 'exam_code' && ['entrance_exams', 'exam_notifications', 'exam_schedules', 'exam_results_information'].includes(tbl)) {
                line = `${colName} VARCHAR(120)${rest}`;
            } else if (compCols.has(colName)) {
                line = `${colName} VARCHAR(120)${rest}`;
            } else if (/\bUNIQUE\b|\bPRIMARY\s+KEY\b/i.test(rest) || idxCols.has(colName)) {
                line = `${colName} VARCHAR(255)${rest}`;
            } else if (/\bDEFAULT\s+/i.test(rest)) {
                line = `${colName} VARCHAR(500)${rest}`;
            }
        }

        // Match child FK column type to parent BIGINT UNSIGNED id (both inline REFERENCES and table-level FOREIGN KEY)
        const colNameMatch = line.match(/^([a-zA-Z0-9_]+)\s+INT\b/i);
        if (colNameMatch && (/\bREFERENCES\s+[a-zA-Z0-9_]+\s*\(\s*id\s*\)/i.test(line) || fkToIdCols.has(colNameMatch[1]))) {
            line = line.replace(/^([a-zA-Z0-9_]+)\s+INT\b/i, '$1 BIGINT UNSIGNED');
        }

        out.push('    ' + line + (i < defs.length - 1 ? ',' : ''));
    }
    return out.join('\n');
}

let sql = '-- MyCollegio MariaDB 11.4.14 Schema\n';
sql += `-- Extracted from src/db/sqlite.js (${tableMatches.length} tables, ${idxMatches.length} indexes)\n`;
sql += '-- Target Engine: InnoDB | Charset: utf8mb4 | Collation: utf8mb4_unicode_ci\n\n';
sql += 'SET NAMES utf8mb4;\nSET FOREIGN_KEY_CHECKS = 0;\n\n';

for (const m of tableMatches) {
    const tbl = m[1];
    const body = convertBody(tbl, m[2]);
    sql += `CREATE TABLE IF NOT EXISTS \`${tbl}\` (\n${body}\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n\n`;
}

for (const m of idxMatches) {
    const idxName = m[1];
    const tbl = m[2];
    const cols = m[3].trim();
    sql += `CREATE INDEX IF NOT EXISTS \`${idxName}\` ON \`${tbl}\` (${cols});\n`;
}

sql += '\nSET FOREIGN_KEY_CHECKS = 1;\n';

fs.mkdirSync('database/migrations', { recursive: true });
fs.mkdirSync('database/seed', { recursive: true });
fs.writeFileSync('database/schema.sql', sql, 'utf8');
fs.writeFileSync('database/migrations/001_initial_schema.sql', sql, 'utf8');
console.log(`Generated database/schema.sql: ${tableMatches.length} tables, ${idxMatches.length} indexes (${sql.length} bytes)`);
