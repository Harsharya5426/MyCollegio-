const express = require('express');
const router = express.Router();
const {
    askUnifiedAssistant,
    submitAiFeedback,
    createOrGetConversation,
    getUserConversations,
    getConversationWithMessages,
    deleteConversation
} = require('../services/ai_service');
const { rateLimit } = require('../middleware/security');
const { requireAuth } = require('../middleware/auth');

const aiRateLimit = rateLimit({ windowMs: 60_000, max: 30, keyPrefix: 'ai' });

// GET /api/ai/conversations (List persistent conversations for user)
router.get('/conversations', requireAuth, async (req, res) => {
    try {
        const userId = req.user.id || null;
        const userEmail = req.user.email || null;
        const conversations = await getUserConversations({ userId, userEmail });
        res.json({ success: true, conversations });
    } catch (err) {
        res.status(err.status || 500).json({ success: false, error: err.message });
    }
});

// POST /api/ai/conversations (Create new chat session)
router.post('/conversations', requireAuth, async (req, res) => {
    try {
        const conv = await createOrGetConversation({
            userId: req.user.id || null,
            userEmail: req.user.email || null,
            title: req.body?.title || 'New Conversation',
            domainHint: req.body?.domainHint || 'general'
        });
        res.status(201).json({ success: true, conversation: conv });
    } catch (err) {
        res.status(err.status || 400).json({ success: false, error: err.message });
    }
});

// GET /api/ai/conversations/:id (Fetch conversation thread messages)
router.get('/conversations/:id', requireAuth, async (req, res) => {
    try {
        const data = await getConversationWithMessages({
            conversationId: req.params.id,
            userId: req.user.id || null,
            userEmail: req.user.email || null
        });
        if (!data) {
            return res.status(404).json({ success: false, error: 'Conversation not found.' });
        }
        res.json({ success: true, ...data });
    } catch (err) {
        res.status(err.status || 500).json({ success: false, error: err.message });
    }
});

// DELETE /api/ai/conversations/:id
router.delete('/conversations/:id', requireAuth, async (req, res) => {
    try {
        const result = await deleteConversation({
            conversationId: req.params.id,
            userId: req.user?.id || null,
            userEmail: req.user?.email || null
        });
        if (!result.deleted) {
            return res.status(404).json({ success: false, error: 'Conversation not found.' });
        }
        res.json({ success: true, deleted: true });
    } catch (err) {
        res.status(err.status || 500).json({ success: false, error: err.message });
    }
});

// POST /api/ai/chat and POST /api/chat (AI Admission Counsellor)
async function handleChatPost(req, res) {
    try {
        const prompt = req.body.prompt || req.body.message || req.body.query || req.body.question;
        if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
            return res.status(400).json({ success: false, error: 'Message prompt is required.' });
        }

        const {
            domainHint,
            studentRank,
            category,
            homeState,
            conversationId,
            createConversation,
            predictorInputs,
            contextId
        } = req.body;

        // Strictly read identity ONLY from verified req.user (prevent spoofing another student's profile)
        const userId = req.user?.id || null;
        const userEmail = req.user?.email || null;

        const safePredictorInputs = predictorInputs && typeof predictorInputs === 'object'
            ? {
                exam: predictorInputs.exam ? String(predictorInputs.exam).slice(0, 40) : undefined,
                authority: predictorInputs.authority ? String(predictorInputs.authority).slice(0, 40) : undefined,
                rank: predictorInputs.rank ? parseInt(predictorInputs.rank, 10) : undefined,
                score: predictorInputs.score !== undefined && predictorInputs.score !== null ? Number(predictorInputs.score) : undefined,
                category: predictorInputs.category ? String(predictorInputs.category).slice(0, 20) : undefined,
                home_state: predictorInputs.home_state ? String(predictorInputs.home_state).slice(0, 60) : undefined
            }
            : undefined;

        const result = await askUnifiedAssistant({
            prompt,
            domainHint,
            userId,
            userEmail,
            conversationId,
            createConversation: Boolean(createConversation),
            context: {
                studentRank,
                category,
                homeState,
                contextId,
                predictorInputs: safePredictorInputs
            }
        });
        res.json({ success: true, ...result });
    } catch (err) {
        res.status(err.status || 400).json({ success: false, error: err.message });
    }
}

router.post('/chat', requireAuth, aiRateLimit, handleChatPost);

// POST /api/ai/feedback (PRD §11 Quality/safety feedback & reporting)
router.post('/feedback', requireAuth, async (req, res) => {
    try {
        const { interactionId, rating, comment } = req.body;
        if (!interactionId) {
            return res.status(400).json({ success: false, error: 'interactionId is required.' });
        }
        await submitAiFeedback({ interactionId, rating, comment });
        res.json({ success: true, message: 'Thank you for your feedback. Our team reviews reported AI responses.' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// Legacy wrappers preserved for backwards compatibility
router.post('/counselling', requireAuth, aiRateLimit, async (req, res) => {
    try {
        const { prompt, studentRank, category, homeState } = req.body;
        const result = await askUnifiedAssistant({
            prompt,
            domainHint: 'counselling',
            userEmail: req.user?.email || null,
            context: { studentRank, category, homeState }
        });
        res.json({ success: true, ...result });
    } catch (err) {
        res.status(400).json({ success: false, error: err.message });
    }
});

router.post('/hackathon', requireAuth, aiRateLimit, async (req, res) => {
    try {
        const { prompt } = req.body;
        const result = await askUnifiedAssistant({
            prompt,
            domainHint: 'hackathon',
            userEmail: req.user?.email || null
        });
        res.json({ success: true, ...result });
    } catch (err) {
        res.status(400).json({ success: false, error: err.message });
    }
});

module.exports = router;
module.exports.handleChatPost = handleChatPost;
module.exports.aiRateLimit = aiRateLimit;
