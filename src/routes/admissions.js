const express = require('express');
const router = express.Router();
const admissionCounsellingService = require('../services/admission_counselling_service');
const dataIntegrationService = require('../services/data_integration_service');

/**
 * GET /api/admissions/overview
 * Aggregated metrics across National & State Admissions
 */
router.get('/overview', async (req, res) => {
    try {
        const stats = await admissionCounsellingService.getOverviewStats();
        res.json({ success: true, stats });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

/**
 * GET /api/admissions/exams
 * List Entrance Examinations with category & level filters
 */
router.get('/exams', async (req, res) => {
    try {
        const { category, level, search } = req.query;
        const exams = await admissionCounsellingService.getExams({ category, level, search });
        res.json({ success: true, count: exams.length, exams });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

/**
 * GET /api/admissions/exams/:code
 * Single Exam details, linked counselling bodies, notifications, and schedules
 */
router.get('/exams/:code', async (req, res) => {
    try {
        const exam = await admissionCounsellingService.getExamDetails(req.params.code);
        if (!exam) {
            return res.status(404).json({ success: false, error: `Examination '${req.params.code}' not found.` });
        }
        res.json({ success: true, exam });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

/**
 * GET /api/admissions/authorities
 * List Counselling Authorities (National + 16 State Engineering + 14 State Medical)
 */
router.get('/authorities', async (req, res) => {
    try {
        const { stream, state, level, exam_code, search } = req.query;
        const authorities = await admissionCounsellingService.getAuthorities({ stream, state, level, exam_code, search });
        res.json({ success: true, count: authorities.length, authorities });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

/**
 * GET /api/admissions/authorities/:code
 * Single Counselling Authority details, participating colleges, seat matrices, notices
 */
router.get('/authorities/:code', async (req, res) => {
    try {
        const authority = await admissionCounsellingService.getAuthorityDetails(req.params.code);
        if (!authority) {
            return res.status(404).json({ success: false, error: `Counselling authority '${req.params.code}' not found.` });
        }
        res.json({ success: true, authority });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

/**
 * GET /api/admissions/processes
 * Active Counselling processes with round-by-round guidance
 */
router.get('/processes', async (req, res) => {
    try {
        const { stream, authority_code, quota_type } = req.query;
        const processes = await admissionCounsellingService.getCounsellingProcesses({ stream, authority_code, quota_type });
        res.json({ success: true, count: processes.length, processes });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

/**
 * GET /api/admissions/schedules
 * Live round-by-round schedules with revision detection
 */
router.get('/schedules', async (req, res) => {
    try {
        const { authority_code, stream, state, round_number, is_revised } = req.query;
        const schedules = await admissionCounsellingService.getSchedules({ authority_code, stream, state, round_number, is_revised });
        res.json({ success: true, count: schedules.length, schedules });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

/**
 * GET /api/admissions/notices
 * Official circulars, notifications, and rulebooks
 */
router.get('/notices', async (req, res) => {
    try {
        const { authority_code, stream, category, academic_year, limit } = req.query;
        const notices = await admissionCounsellingService.getNotices({ authority_code, stream, category, academic_year, limit });
        res.json({ success: true, count: notices.length, notices });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

/**
 * GET /api/admissions/cutoffs
 * Historical opening & closing ranks strictly isolating AIQ vs State Quota
 */
router.get('/cutoffs', async (req, res) => {
    try {
        const {
            authority_code,
            exam_code,
            academic_year,
            round_number,
            quota,
            category,
            institution_name,
            course_name,
            limit
        } = req.query;

        const cutoffs = await admissionCounsellingService.getCutoffs({
            authority_code,
            exam_code,
            academic_year,
            round_number,
            quota,
            category,
            institution_name,
            course_name,
            limit
        });

        res.json({
            success: true,
            count: cutoffs.length,
            dataIsolationNotice: 'All India Quota and State Quota datasets are strictly segregated. Never compare AIQ ranks directly with state domicile quota ranks.',
            cutoffs
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

/**
 * GET /api/admissions/universities
 * University Admissions registry (CUET & Independent Portals)
 */
router.get('/universities', async (req, res) => {
    try {
        const { state, university_type, cuet_mode, search } = req.query;
        const universities = await admissionCounsellingService.getUniversities({ state, university_type, cuet_mode, search });
        res.json({ success: true, count: universities.length, universities });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

/**
 * GET /api/admissions/universities/:code
 * Single University admission portal details & CUET domain requirements
 */
router.get('/universities/:code', async (req, res) => {
    try {
        const university = await admissionCounsellingService.getUniversityDetails(req.params.code);
        if (!university) {
            return res.status(404).json({ success: false, error: `University '${req.params.code}' not found.` });
        }
        res.json({ success: true, university });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

/**
 * GET /api/admissions/documents
 * Official downloadable information bulletins, brochures, and syllabus
 */
router.get('/documents', async (req, res) => {
    try {
        const { entity_code, entity_type, academic_year } = req.query;
        const documents = await admissionCounsellingService.getOfficialDocuments({ entity_code, entity_type, academic_year });
        res.json({ success: true, count: documents.length, documents });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

/**
 * GET /api/admissions/guidance
 * Pipeline Stages & Critical Distinctions (Exam vs Qualification vs Registration vs Allotment)
 */
router.get('/guidance', (req, res) => {
    const guidance = admissionCounsellingService.getStageGuidance();
    res.json({ success: true, guidance });
});

module.exports = router;
