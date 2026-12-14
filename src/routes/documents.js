const express = require('express');
const fs = require('fs');
const router = express.Router();
const { all, get, run } = require('../db/sqlite');
const { requireAuth } = require('../middleware/auth');
const { logAudit } = require('../middleware/audit');
const { saveBase64Document, readDocumentBuffer, deleteDocumentFile } = require('../services/document_service');

// POST /api/documents/upload
router.post('/upload', requireAuth, async (req, res) => {
    try {
        const { docType, originalName, mimeType, base64Data, shareWithCounsellor } = req.body;
        const studentEmail = req.user.email || req.user.phone;

        if (!originalName || !mimeType || !base64Data) {
            return res.status(400).json({ success: false, error: 'File name, MIME type, and file data are required.' });
        }

        const { storedFilename, sizeBytes } = await saveBase64Document({ originalName, mimeType, base64Data });
        const result = await run(
            `INSERT INTO documents (student_email, doc_type, original_name, stored_filename, mime_type, size_bytes, share_with_counsellor)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [studentEmail, docType || 'other', originalName, storedFilename, mimeType, sizeBytes, shareWithCounsellor === false ? 0 : 1]
        );

        await logAudit({
            actorId: req.user.id,
            actorEmail: studentEmail,
            actorRole: req.user.role,
            action: 'document.uploaded',
            targetType: 'document',
            targetId: result.lastID
        });

        res.json({ success: true, id: result.lastID, message: 'Document uploaded securely.' });
    } catch (err) {
        res.status(400).json({ success: false, error: err.message });
    }
});

// GET /api/documents (Student sees own; counsellor/admin can view shared docs for assigned student)
router.get('/', requireAuth, async (req, res) => {
    try {
        const { student_email } = req.query;
        if (req.user.role === 'admin' && student_email) {
            const docs = await all(`SELECT id, student_email, doc_type, original_name, mime_type, size_bytes, share_with_counsellor, created_at FROM documents WHERE student_email = ? AND status = 'active' ORDER BY id DESC`, [student_email]);
            return res.json({ success: true, documents: docs });
        }
        if (req.user.role === 'counsellor' && student_email) {
            const assigned = await get(
                `SELECT id FROM choice_filling_requests WHERE student_email = ? AND (assigned_counsellor_email = ? OR assigned_counsellor LIKE ?)`,
                [student_email, req.user.email, `%${req.user.name}%`]
            );
            if (!assigned) {
                return res.status(403).json({ success: false, error: 'You are not assigned to this student.' });
            }
            const docs = await all(`SELECT id, student_email, doc_type, original_name, mime_type, size_bytes, created_at FROM documents WHERE student_email = ? AND share_with_counsellor = 1 AND status = 'active' ORDER BY id DESC`, [student_email]);
            return res.json({ success: true, documents: docs });
        }

        const ownerEmail = req.user.email || req.user.phone;
        const docs = await all(`SELECT id, student_email, doc_type, original_name, mime_type, size_bytes, share_with_counsellor, created_at FROM documents WHERE student_email = ? AND status = 'active' ORDER BY id DESC`, [ownerEmail]);
        res.json({ success: true, documents: docs });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// GET /api/documents/:id/download (Authorized private download)
router.get('/:id/download', requireAuth, async (req, res) => {
    try {
        const doc = await get(`SELECT * FROM documents WHERE id = ? AND status = 'active'`, [req.params.id]);
        if (!doc) return res.status(404).json({ success: false, error: 'Document not found.' });

        const requester = req.user.email || req.user.phone;
        let authorized = doc.student_email === requester || req.user.role === 'admin';

        if (!authorized && req.user.role === 'counsellor' && doc.share_with_counsellor) {
            const assigned = await get(
                `SELECT id FROM choice_filling_requests WHERE student_email = ? AND (assigned_counsellor_email = ? OR assigned_counsellor LIKE ?)`,
                [doc.student_email, req.user.email, `%${req.user.name}%`]
            );
            authorized = !!assigned;
        }

        if (!authorized) {
            return res.status(403).json({ success: false, error: 'Unauthorized document access.' });
        }

        let fileBuffer = null;
        try {
            fileBuffer = await readDocumentBuffer(doc.stored_filename);
        } catch (_) {
            fileBuffer = null;
        }
        if (!fileBuffer) {
            return res.status(404).json({ success: false, error: 'Stored file missing.' });
        }

        await logAudit({
            actorId: req.user.id,
            actorEmail: requester,
            actorRole: req.user.role,
            action: 'document.downloaded',
            targetType: 'document',
            targetId: doc.id
        });

        res.setHeader('Content-Type', doc.mime_type);
        res.setHeader('Content-Disposition', `attachment; filename="${doc.original_name.replace(/"/g, '')}"`);
        res.send(fileBuffer);
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// DELETE /api/documents/:id
router.delete('/:id', requireAuth, async (req, res) => {
    try {
        const doc = await get(`SELECT * FROM documents WHERE id = ? AND status = 'active'`, [req.params.id]);
        if (!doc) return res.status(404).json({ success: false, error: 'Document not found.' });

        const requester = req.user.email || req.user.phone;
        if (doc.student_email !== requester && req.user.role !== 'admin') {
            return res.status(403).json({ success: false, error: 'You can only delete your own documents.' });
        }

        await deleteDocumentFile(doc.stored_filename);
        await run(`UPDATE documents SET status = 'deleted' WHERE id = ?`, [doc.id]);

        await logAudit({
            actorId: req.user.id,
            actorEmail: requester,
            actorRole: req.user.role,
            action: 'document.deleted',
            targetType: 'document',
            targetId: doc.id
        });

        res.json({ success: true, message: 'Document deleted permanently.' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

module.exports = router;
