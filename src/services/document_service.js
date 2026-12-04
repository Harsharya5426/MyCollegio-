const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const config = require('../config/env');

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

function saveBase64Document({ originalName, mimeType, base64Data }) {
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

    ensureStorageDir();
    const ext = path.extname(originalName || '').replace(/[^a-zA-Z0-9.]/g, '') || '.bin';
    const storedFilename = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`;
    const fullPath = path.join(config.storageDir, storedFilename);

    fs.writeFileSync(fullPath, buffer);
    return { storedFilename, sizeBytes: buffer.length };
}

function getDocumentPath(storedFilename) {
    const safeName = path.basename(storedFilename);
    return path.join(config.storageDir, safeName);
}

function deleteDocumentFile(storedFilename) {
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
    deleteDocumentFile
};
