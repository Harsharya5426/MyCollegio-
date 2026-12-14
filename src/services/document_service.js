const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const config = require('../config/env');
const {
    isSupabaseConfigured,
    uploadToSupabaseStorage,
    downloadFromSupabaseStorage,
    deleteFromSupabaseStorage
} = require('../db/supabase');

const PRIVATE_DOCS_BUCKET = 'documents';

const ALLOWED_MIME_TYPES = new Set([
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/webp'
]);

const MAX_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

function ensureStorageDir() {
    if (!fs.existsSync(config.storageDir)) {
        fs.mkdirSync(config.storageDir, { recursive: true });
    }
}

async function saveBase64Document({ originalName, mimeType, base64Data }) {
    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
        throw new Error('Unsupported file type. Allowed: PDF, JPG, PNG, WEBP.');
    }

    const cleanBase64 = String(base64Data || '').replace(/^data:[^;]+;base64,/, '');
    const buffer = Buffer.from(cleanBase64, 'base64');

    if (buffer.length === 0) {
        throw new Error('Uploaded file is empty.');
    }
    if (buffer.length > MAX_SIZE_BYTES) {
        throw new Error('File size exceeds the 5 MB limit.');
    }

    const ext = path.extname(originalName || '').replace(/[^a-zA-Z0-9.]/g, '') || '.bin';
    const key = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`;

    if (isSupabaseConfigured()) {
        await uploadToSupabaseStorage(PRIVATE_DOCS_BUCKET, key, buffer, mimeType, false);
        return { storedFilename: `sb:${PRIVATE_DOCS_BUCKET}/${key}`, sizeBytes: buffer.length };
    }

    ensureStorageDir();
    const fullPath = path.join(config.storageDir, key);
    fs.writeFileSync(fullPath, buffer);
    return { storedFilename: key, sizeBytes: buffer.length };
}

function parseSupabaseRef(storedFilename) {
    const s = String(storedFilename || '');
    if (!s.startsWith('sb:')) return null;
    const rest = s.slice(3);
    const slash = rest.indexOf('/');
    if (slash === -1) return null;
    return { bucket: rest.slice(0, slash), key: rest.slice(slash + 1) };
}

function getDocumentPath(storedFilename) {
    const safeName = path.basename(storedFilename);
    return path.join(config.storageDir, safeName);
}

async function readDocumentBuffer(storedFilename) {
    const sbRef = parseSupabaseRef(storedFilename);
    if (sbRef) {
        return await downloadFromSupabaseStorage(sbRef.bucket, sbRef.key);
    }
    const fullPath = getDocumentPath(storedFilename);
    if (!fs.existsSync(fullPath)) return null;
    return fs.readFileSync(fullPath);
}

async function deleteDocumentFile(storedFilename) {
    const sbRef = parseSupabaseRef(storedFilename);
    if (sbRef) {
        await deleteFromSupabaseStorage(sbRef.bucket, sbRef.key);
        return;
    }
    const fullPath = getDocumentPath(storedFilename);
    if (fs.existsSync(fullPath)) {
        fs.unlinkSync(fullPath);
    }
}

module.exports = {
    ALLOWED_MIME_TYPES,
    MAX_SIZE_BYTES,
    saveBase64Document,
    getDocumentPath,
    readDocumentBuffer,
    deleteDocumentFile
};
