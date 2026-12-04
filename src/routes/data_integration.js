const express = require('express');
const router = express.Router();
const config = require('../config/env');
const dataIntegrationService = require('../services/data_integration_service');
const { all, get, run } = require('../db/sqlite');

function adminGuard(req, res, next) {
    if (!req.user && config.nodeEnv === 'production') {
        return res.status(401).json({ success: false, error: 'Authentication required for administrative operations.' });
    }
    if (req.user && !['admin', 'super_admin', 'counselling_admin', 'hackathon_admin'].includes(req.user.role)) {
        return res.status(403).json({ success: false, error: 'Administrative role required.' });
    }
    next();
}

/**
 * ----------------------------------------------------
 * PUBLIC STUDENT-FACING INTEGRATION ENDPOINTS
 * ----------------------------------------------------
 */

// 1. Get Official Counselling Notices (JoSAA, CSAB, UPTAC)
router.get('/counselling/notices', async (req, res) => {
    try {
        const { authority_code, category, academic_year, is_revised_schedule, limit = 50 } = req.query;
        let sql = "SELECT * FROM counselling_notifications WHERE verification_status = 'verified'";
        const params = [];

        if (authority_code) {
            sql += ' AND UPPER(authority_code) = UPPER(?)';
            params.push(authority_code);
        }
        if (category) {
            sql += ' AND category = ?';
            params.push(category);
        }
        if (academic_year) {
            sql += ' AND academic_year = ?';
            params.push(Number(academic_year));
        }
        if (is_revised_schedule !== undefined) {
            sql += ' AND is_revised_schedule = ?';
            params.push(Number(is_revised_schedule));
        }

        sql += ' ORDER BY is_revised_schedule DESC, notice_date DESC LIMIT ?';
        params.push(Number(limit));

        const notices = await all(sql, params);
        res.json({ success: true, count: notices.length, notices });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// 2. Get Official Counselling Schedules (With Revision Status)
router.get('/counselling/schedules', async (req, res) => {
    try {
        const { authority_code, academic_year = 2026, round_number } = req.query;
        let sql = "SELECT * FROM counselling_schedules WHERE verification_status = 'verified'";
        const params = [];

        if (authority_code) {
            sql += ' AND UPPER(authority_code) = UPPER(?)';
            params.push(authority_code);
        }
        if (academic_year) {
            sql += ' AND academic_year = ?';
            params.push(Number(academic_year));
        }
        if (round_number) {
            sql += ' AND round_number = ?';
            params.push(Number(round_number));
        }

        sql += ' ORDER BY round_number ASC, start_time ASC';
        const schedules = await all(sql, params);
        res.json({ success: true, count: schedules.length, schedules });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// 3. Get Official Seat Matrices & Vacancy Positions
router.get('/counselling/seat-matrices', async (req, res) => {
    try {
        const { authority_code, college_name, academic_year = 2026, round_number } = req.query;
        let sql = "SELECT * FROM counselling_seat_matrices WHERE verification_status = 'verified'";
        const params = [];

        if (authority_code) {
            sql += ' AND UPPER(authority_code) = UPPER(?)';
            params.push(authority_code);
        }
        if (college_name) {
            sql += ' AND college_name LIKE ?';
            params.push(`%${college_name}%`);
        }
        if (academic_year) {
            sql += ' AND academic_year = ?';
            params.push(Number(academic_year));
        }
        if (round_number) {
            sql += ' AND round_number = ?';
            params.push(Number(round_number));
        }

        sql += ' ORDER BY college_name ASC, branch_name ASC LIMIT 100';
        const seatMatrices = await all(sql, params);
        res.json({ success: true, count: seatMatrices.length, seat_matrices: seatMatrices });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// 4. Query Historical Cutoffs (Strictly isolated by authority_code & academic_year)
router.get('/counselling/historical-cutoffs', async (req, res) => {
    try {
        const { authority_code, academic_year, college_name, category, quota, limit = 50 } = req.query;

        if (!authority_code) {
            return res.status(400).json({ success: false, error: 'authority_code (e.g., JoSAA, CSAB, UPTAC) is required.' });
        }

        let sql = "SELECT * FROM cutoff_records WHERE UPPER(authority_code) = UPPER(?) AND status = 'published'";
        const params = [authority_code];

        if (academic_year) {
            sql += ' AND academic_year = ?';
            params.push(Number(academic_year));
        }
        if (college_name) {
            sql += ' AND college_name LIKE ?';
            params.push(`%${college_name}%`);
        }
        if (category) {
            sql += ' AND category = ?';
            params.push(category);
        }
        if (quota) {
            sql += ' AND quota = ?';
            params.push(quota);
        }

        sql += ' ORDER BY academic_year DESC, round_number ASC, closing_rank ASC LIMIT ?';
        params.push(Number(limit));

        const records = await all(sql, params);

        // Also query distinct available academic years for this authority
        const availableYears = await all(
            'SELECT DISTINCT academic_year FROM cutoff_records WHERE UPPER(authority_code) = UPPER(?) ORDER BY academic_year DESC',
            [authority_code]
        );

        res.json({
            success: true,
            authority_code,
            available_years: availableYears.map(y => y.academic_year),
            count: records.length,
            records
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

/**
 * ----------------------------------------------------
 * ADMINISTRATIVE DATA INTEGRATION ENDPOINTS
 * ----------------------------------------------------
 */

// List connected data sources
router.get('/sources', adminGuard, async (req, res) => {
    try {
        const sources = await dataIntegrationService.getSources();
        res.json({ success: true, sources });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// Register new extensible external source
router.post('/sources', adminGuard, async (req, res) => {
    try {
        const newSource = await dataIntegrationService.registerSource(req.body);
        res.status(201).json({ success: true, source: newSource });
    } catch (err) {
        res.status(400).json({ success: false, error: err.message });
    }
});

// Update source configuration
router.put('/sources/:id', adminGuard, async (req, res) => {
    try {
        const updated = await dataIntegrationService.updateSource(req.params.id, req.body);
        res.json({ success: true, source: updated });
    } catch (err) {
        res.status(400).json({ success: false, error: err.message });
    }
});

// Delete source
router.delete('/sources/:id', adminGuard, async (req, res) => {
    try {
        const result = await dataIntegrationService.deleteSource(req.params.id);
        res.json(result);
    } catch (err) {
        res.status(400).json({ success: false, error: err.message });
    }
});

// Trigger manual / on-demand sync for a source
router.post('/sync/:source_key', adminGuard, async (req, res) => {
    try {
        const triggeredBy = req.user ? req.user.email : 'admin_dashboard';
        const result = await dataIntegrationService.syncSource(req.params.source_key, triggeredBy);
        res.json({ success: true, result });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// Get recent sync execution logs
router.get('/sync-logs', adminGuard, async (req, res) => {
    try {
        const logs = await dataIntegrationService.getSyncLogs(Number(req.query.limit || 50));
        res.json({ success: true, logs });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// Get items in Verification Queue
router.get('/verification-queue', adminGuard, async (req, res) => {
    try {
        const items = await dataIntegrationService.getVerificationQueue(req.query);
        res.json({ success: true, count: items.length, items });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// Approve verification item
router.post('/verification-queue/:id/approve', adminGuard, async (req, res) => {
    try {
        const adminEmail = req.user ? req.user.email : 'admin@mycollegio.in';
        const { notes } = req.body || {};
        const result = await dataIntegrationService.approveVerificationItem(req.params.id, adminEmail, notes);
        res.json(result);
    } catch (err) {
        res.status(400).json({ success: false, error: err.message });
    }
});

// Reject verification item
router.post('/verification-queue/:id/reject', adminGuard, async (req, res) => {
    try {
        const adminEmail = req.user ? req.user.email : 'admin@mycollegio.in';
        const { reason } = req.body || {};
        const result = await dataIntegrationService.rejectVerificationItem(req.params.id, adminEmail, reason);
        res.json(result);
    } catch (err) {
        res.status(400).json({ success: false, error: err.message });
    }
});

// Edit payload & approve verification item
router.put('/verification-queue/:id', adminGuard, async (req, res) => {
    try {
        const adminEmail = req.user ? req.user.email : 'admin@mycollegio.in';
        const { updated_data, notes } = req.body;
        if (!updated_data) {
            return res.status(400).json({ success: false, error: 'updated_data payload is required.' });
        }
        const result = await dataIntegrationService.editAndApproveVerificationItem(req.params.id, updated_data, adminEmail, notes);
        res.json(result);
    } catch (err) {
        res.status(400).json({ success: false, error: err.message });
    }
});

module.exports = router;
