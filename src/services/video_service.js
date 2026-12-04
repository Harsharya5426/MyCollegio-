const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const config = require('../config/env');

const VIDEO_CATEGORIES = [
    'Campus Infrastructure & Facilities',
    'Hostel Facilities & Accommodation',
    'Library & Laboratories',
    'Classrooms & Academic Facilities',
    'Sports Facilities & Grounds',
    'Canteen & Food Facilities',
    'College Events & Festivals',
    'Campus Life & Student Culture',
    'Placement & Internship Experiences',
    'Transportation & Campus Transit',
    'Personal College Experiences & Reviews'
];

const CATEGORY_DEFAULT_THUMBNAILS = {
    'Campus Infrastructure & Facilities': '/images/insider_campus.jpg',
    'Hostel Facilities & Accommodation': '/images/insider_hostel.jpg',
    'Library & Laboratories': '/images/insider_labs.jpg',
    'Classrooms & Academic Facilities': '/images/insider_academics.jpg',
    'Sports Facilities & Grounds': '/images/insider_sports.jpg',
    'Canteen & Food Facilities': '/images/insider_mess.jpg',
    'College Events & Festivals': '/images/insider_clubs.jpg',
    'Campus Life & Student Culture': '/images/hero_campus.jpg',
    'Placement & Internship Experiences': '/images/insider_placements.jpg',
    'Transportation & Campus Transit': '/images/campus_path.jpg',
    'Personal College Experiences & Reviews': '/images/guided_boy.jpg'
};

const VIDEOS_DIR = path.join(config.storageDir, 'videos');
const THUMBNAILS_DIR = path.join(config.storageDir, 'thumbnails');

const ALLOWED_VIDEO_TYPES = new Set([
    'video/mp4',
    'video/webm',
    'video/ogg',
    'video/quicktime',
    'video/x-matroska',
    'video/mkv'
]);

const ALLOWED_THUMBNAIL_TYPES = new Set([
    'image/jpeg',
    'image/png',
    'image/webp'
]);

const MAX_VIDEO_SIZE = 100 * 1024 * 1024; // 100 MB
const MAX_THUMBNAIL_SIZE = 10 * 1024 * 1024; // 10 MB

function ensureStorageDirs() {
    if (!fs.existsSync(VIDEOS_DIR)) {
        fs.mkdirSync(VIDEOS_DIR, { recursive: true });
    }
    if (!fs.existsSync(THUMBNAILS_DIR)) {
        fs.mkdirSync(THUMBNAILS_DIR, { recursive: true });
    }
}

/**
 * Save uploaded video from base64 data
 */
function saveBase64Video({ originalName, mimeType, base64Data }) {
    ensureStorageDirs();
    const cleanBase64 = String(base64Data || '').replace(/^data:[^;]+;base64,/, '');
    const buffer = Buffer.from(cleanBase64, 'base64');

    if (buffer.length === 0) {
        throw new Error('Uploaded video file is empty.');
    }
    if (buffer.length > MAX_VIDEO_SIZE) {
        throw new Error('Video file size exceeds maximum limit of 100 MB.');
    }

    let ext = path.extname(originalName || '').toLowerCase().replace(/[^a-z0-9.]/g, '');
    if (!ext) {
        if (mimeType === 'video/webm') ext = '.webm';
        else if (mimeType === 'video/ogg') ext = '.ogv';
        else if (mimeType === 'video/quicktime') ext = '.mov';
        else ext = '.mp4';
    }

    const filename = `video-${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
    const fullPath = path.join(VIDEOS_DIR, filename);
    fs.writeFileSync(fullPath, buffer);

    return {
        filename,
        sizeBytes: buffer.length,
        url: `/api/senior-videos/stream/${filename}`
    };
}

/**
 * Save uploaded thumbnail from base64 data
 */
function saveBase64Thumbnail({ originalName, mimeType, base64Data }) {
    ensureStorageDirs();
    const cleanBase64 = String(base64Data || '').replace(/^data:[^;]+;base64,/, '');
    const buffer = Buffer.from(cleanBase64, 'base64');

    if (buffer.length === 0) {
        throw new Error('Uploaded thumbnail image is empty.');
    }
    if (buffer.length > MAX_THUMBNAIL_SIZE) {
        throw new Error('Thumbnail image size exceeds 10 MB limit.');
    }

    let ext = path.extname(originalName || '').toLowerCase().replace(/[^a-z0-9.]/g, '');
    if (!ext) {
        if (mimeType === 'image/png') ext = '.png';
        else if (mimeType === 'image/webp') ext = '.webp';
        else ext = '.jpg';
    }

    const filename = `thumb-${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
    const fullPath = path.join(THUMBNAILS_DIR, filename);
    fs.writeFileSync(fullPath, buffer);

    return {
        filename,
        sizeBytes: buffer.length,
        url: `/api/senior-videos/thumbnail/${filename}`
    };
}

/**
 * HTTP 206 Partial Content Video Streaming Handler
 */
function streamVideoFile(req, res, filename) {
    const safeName = path.basename(filename);
    const filePath = path.join(VIDEOS_DIR, safeName);

    if (!fs.existsSync(filePath)) {
        return res.status(404).json({ success: false, error: 'Video file not found' });
    }

    const stat = fs.statSync(filePath);
    const fileSize = stat.size;
    const range = req.headers.range;

    const ext = path.extname(filePath).toLowerCase();
    const mimeTypes = {
        '.mp4': 'video/mp4',
        '.webm': 'video/webm',
        '.ogg': 'video/ogg',
        '.mov': 'video/quicktime',
        '.mkv': 'video/x-matroska'
    };
    const contentType = mimeTypes[ext] || 'video/mp4';

    if (range) {
        const parts = range.replace(/bytes=/, '').split('-');
        const start = parseInt(parts[0], 10);
        const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;

        if (start >= fileSize || end >= fileSize) {
            res.status(416).setHeader('Content-Range', `bytes */${fileSize}`);
            return res.end();
        }

        const chunksize = end - start + 1;
        const file = fs.createReadStream(filePath, { start, end });
        const head = {
            'Content-Range': `bytes ${start}-${end}/${fileSize}`,
            'Accept-Ranges': 'bytes',
            'Content-Length': chunksize,
            'Content-Type': contentType,
            'Cache-Control': 'public, max-age=86400'
        };

        res.writeHead(206, head);
        file.pipe(res);
    } else {
        const head = {
            'Content-Length': fileSize,
            'Content-Type': contentType,
            'Accept-Ranges': 'bytes',
            'Cache-Control': 'public, max-age=86400'
        };
        res.writeHead(200, head);
        fs.createReadStream(filePath).pipe(res);
    }
}

function serveThumbnailFile(req, res, filename) {
    const safeName = path.basename(filename);
    const filePath = path.join(THUMBNAILS_DIR, safeName);

    if (!fs.existsSync(filePath)) {
        return res.status(404).json({ success: false, error: 'Thumbnail not found' });
    }

    const ext = path.extname(filePath).toLowerCase();
    const mimeTypes = {
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.png': 'image/png',
        '.webp': 'image/webp'
    };
    res.setHeader('Content-Type', mimeTypes[ext] || 'image/jpeg');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    fs.createReadStream(filePath).pipe(res);
}

function getDefaultThumbnail(category) {
    return CATEGORY_DEFAULT_THUMBNAILS[category] || '/images/insider_campus.jpg';
}

module.exports = {
    VIDEO_CATEGORIES,
    CATEGORY_DEFAULT_THUMBNAILS,
    ALLOWED_VIDEO_TYPES,
    ALLOWED_THUMBNAIL_TYPES,
    MAX_VIDEO_SIZE,
    MAX_THUMBNAIL_SIZE,
    saveBase64Video,
    saveBase64Thumbnail,
    streamVideoFile,
    serveThumbnailFile,
    getDefaultThumbnail
};
