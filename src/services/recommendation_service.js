const { all, get } = require('../db/sqlite');

const STOP_WORDS = new Set([
    'of', 'and', 'the', 'for', 'in', 'at', 'to', 'college', 'university',
    'institute', 'technology', 'engineering', 'medical', 'sciences', 'india', 'indian', 'national'
]);

const COLLEGE_ALIASES = {
    'iit delhi': ['iit delhi', 'indian institute of technology delhi', 'iitd'],
    'iitd': ['iit delhi', 'indian institute of technology delhi', 'iitd'],
    'delhi university': ['delhi university', 'university of delhi', 'du'],
    'university of delhi': ['delhi university', 'university of delhi', 'du'],
    'du': ['delhi university', 'university of delhi', 'du'],
    'aiims delhi': ['aiims delhi', 'all india institute of medical sciences delhi', 'aiims'],
    'aiims': ['aiims', 'aiims delhi', 'all india institute of medical sciences'],
    'iet lucknow': ['iet lucknow', 'institute of engineering and technology lucknow', 'iet'],
    'nit trichy': ['nit trichy', 'national institute of technology tiruchirappalli', 'nitt'],
    'bits pilani': ['bits pilani', 'birla institute of technology and science pilani', 'bits'],
    'hbtu kanpur': ['hbtu kanpur', 'harcourt butler technical university', 'hbtu'],
    'knit sultanpur': ['knit sultanpur', 'kamla nehru institute of technology', 'knit'],
    'dtu': ['dtu', 'delhi technological university'],
    'nsut': ['nsut', 'netaji subhas university of technology']
};

/**
 * Extracts normalized search phrases and tokens for a user's Dream College.
 */
function buildCollegeContext(dreamCollege) {
    const raw = String(dreamCollege || '').trim();
    const normalized = raw.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!normalized) {
        return { raw: '', normalized: '', phrases: [], tokens: [] };
    }

    const phraseSet = new Set([normalized]);
    if (COLLEGE_ALIASES[normalized]) {
        COLLEGE_ALIASES[normalized].forEach((p) => phraseSet.add(p));
    }
    for (const [key, aliases] of Object.entries(COLLEGE_ALIASES)) {
        if (normalized.includes(key) || (key.length >= 3 && normalized === key)) {
            aliases.forEach((p) => phraseSet.add(p));
        }
    }

    const tokens = Array.from(new Set(
        normalized
            .split(' ')
            .filter((w) => w.length >= 2 && !STOP_WORDS.has(w))
    ));

    return {
        raw,
        normalized,
        phrases: Array.from(phraseSet),
        tokens
    };
}

/**
 * Scores a database record against the student's Dream College context.
 */
function scoreRecordByDreamCollege(record, fields, ctx) {
    if (!ctx || !ctx.normalized) {
        return { score: 0, exactMatch: false, relatedMatch: false, matchReason: null };
    }

    const primaryText = String(fields.primary ? fields.primary(record) : '').toLowerCase();
    const secondaryText = String(fields.secondary ? fields.secondary(record) : '').toLowerCase();
    const combined = `${primaryText} ${secondaryText}`;

    // Exact phrase match in college name or title
    for (const phrase of ctx.phrases) {
        if (phrase.length >= 2 && (primaryText.includes(phrase) || secondaryText.includes(phrase))) {
            return {
                score: primaryText.includes(phrase) ? 120 : 95,
                exactMatch: true,
                relatedMatch: false,
                matchReason: `Matches your Dream College: ${ctx.raw}`
            };
        }
    }

    // Multi-token partial institutional match (e.g. "IIT" or city/stream)
    let matchedTokens = 0;
    for (const tok of ctx.tokens) {
        const re = new RegExp(`\\b${tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
        if (re.test(combined)) {
            matchedTokens += 1;
        }
    }

    if (matchedTokens > 0) {
        const score = matchedTokens * 25;
        return {
            score,
            exactMatch: ctx.tokens.length === 1 && primaryText.includes(ctx.tokens[0]),
            relatedMatch: true,
            matchReason: `Related to ${ctx.raw}`
        };
    }

    return { score: 0, exactMatch: false, relatedMatch: false, matchReason: null };
}

/**
 * Prioritizes an arbitrary array of DB records by Dream College relevance while retaining fallback items.
 */
function prioritizeItemsForDreamCollege(items, dreamCollege, fields) {
    const ctx = buildCollegeContext(dreamCollege);
    if (!ctx.normalized) {
        return items.map((item) => ({
            ...item,
            dream_match_score: 0,
            exact_dream_match: false,
            related_dream_match: false,
            match_reason: null
        }));
    }

    return [...items]
        .map((item, idx) => {
            const match = scoreRecordByDreamCollege(item, fields, ctx);
            return {
                ...item,
                _origIndex: idx,
                dream_match_score: match.score,
                exact_dream_match: match.exactMatch,
                related_dream_match: match.relatedMatch,
                match_reason: match.matchReason
            };
        })
        .sort((a, b) => {
            if (b.dream_match_score !== a.dream_match_score) {
                return b.dream_match_score - a.dream_match_score;
            }
            return a._origIndex - b._origIndex;
        })
        .map(({ _origIndex, ...rest }) => rest);
}

/**
 * Generates personalized Dream College recommendations from verified DB content (videos, reviews, guidance & fallback alternatives).
 */
async function getDreamCollegeRecommendations(dreamCollegeInput, options = {}) {
    const limitVideos = Math.min(20, Math.max(1, parseInt(options.limitVideos, 10) || 6));
    const limitReviews = Math.min(20, Math.max(1, parseInt(options.limitReviews, 10) || 6));
    const limitResources = Math.min(12, Math.max(1, parseInt(options.limitResources, 10) || 4));

    const ctx = buildCollegeContext(dreamCollegeInput);

    const [videosRaw, reviewsRaw, collegesRaw, authoritiesRaw, univRaw] = await Promise.all([
        all(`SELECT id, title, college_name, senior_name, senior_branch, senior_year, senior_avatar,
                    category, description, video_url, thumbnail_url, duration, views, created_at
             FROM senior_experience_videos
             WHERE status = 'approved'
             ORDER BY views DESC, created_at DESC
             LIMIT 100`),
        all(`SELECT id, college_name, category_tag, title, description, video_url, poster_url,
                    duration_mins, is_premium, uploaded_by_senior, rating, created_at
             FROM college_reviews
             ORDER BY rating DESC, id ASC
             LIMIT 100`),
        all(`SELECT id, name, short_name, code, university, city, state, college_type, nirf_rank, website, rating
             FROM colleges
             ORDER BY COALESCE(nirf_rank, 9999) ASC, rating DESC
             LIMIT 100`),
        all(`SELECT id, code, name, description, official_website, state, stream, level, quota_scope, exam_codes
             FROM counselling_authorities
             WHERE CAST(is_active AS INTEGER) = 1
             ORDER BY id ASC
             LIMIT 30`),
        all(`SELECT id, university_name, exam_name, qualification_level, official_website, counselling_body, summary
             FROM university_admissions
             ORDER BY id ASC
             LIMIT 40`).catch(() => [])
    ]);

    const prioritizedVideos = prioritizeItemsForDreamCollege(videosRaw, ctx.raw, {
        primary: (v) => `${v.college_name || ''} ${v.title || ''}`,
        secondary: (v) => `${v.description || ''} ${v.category || ''}`
    });
    const prioritizedReviews = prioritizeItemsForDreamCollege(reviewsRaw, ctx.raw, {
        primary: (r) => `${r.college_name || ''} ${r.title || ''}`,
        secondary: (r) => `${r.description || ''} ${r.category_tag || ''}`
    });
    const prioritizedColleges = prioritizeItemsForDreamCollege(collegesRaw, ctx.raw, {
        primary: (c) => `${c.name || ''} ${c.short_name || ''} ${c.university || ''}`,
        secondary: (c) => `${c.city || ''} ${c.state || ''} ${c.college_type || ''}`
    });
    const prioritizedAuthorities = prioritizeItemsForDreamCollege(authoritiesRaw, ctx.raw, {
        primary: (a) => `${a.name || ''} ${a.code || ''} ${a.exam_codes || ''}`,
        secondary: (a) => `${a.description || ''} ${a.stream || ''} ${a.state || ''}`
    });
    const prioritizedUniv = prioritizeItemsForDreamCollege(univRaw, ctx.raw, {
        primary: (u) => `${u.university_name || ''} ${u.exam_name || ''}`,
        secondary: (u) => `${u.counselling_body || ''} ${u.summary || ''}`
    });

    const exactVideoCount = prioritizedVideos.filter((v) => v.exact_dream_match).length;
    const exactReviewCount = prioritizedReviews.filter((r) => r.exact_dream_match).length;
    const matchedColleges = prioritizedColleges.filter((c) => c.dream_match_score > 0);
    const matchedUniv = prioritizedUniv.filter((u) => u.dream_match_score > 0);

    const hasExactMatches = exactVideoCount > 0 || exactReviewCount > 0 || matchedColleges.some((c) => c.exact_dream_match) || matchedUniv.some((u) => u.exact_dream_match);
    const fallbackUsed = Boolean(ctx.raw) && (!exactVideoCount || !exactReviewCount);

    // Combine real campus tours / reviews / admission bodies cleanly into guidance links
    const admissionGuidance = [];
    matchedUniv.slice(0, 3).forEach((u) => {
        admissionGuidance.push({
            type: 'University Admission',
            title: u.university_name,
            subtitle: `${u.exam_name || 'National Admission'} • ${u.counselling_body || 'Official Portal'}`,
            description: u.summary || 'Verified admission pathway and eligibility details.',
            url: u.official_website || '/counselling.html',
            external: Boolean(u.official_website),
            exact_dream_match: u.exact_dream_match,
            match_reason: u.match_reason
        });
    });
    matchedColleges.slice(0, 3).forEach((c) => {
        admissionGuidance.push({
            type: 'Institute Profile',
            title: c.name,
            subtitle: `${c.city ? c.city + ', ' : ''}${c.state} • ${c.college_type}${c.nirf_rank ? ` • NIRF #${c.nirf_rank}` : ''}`,
            description: `Check cutoffs, category trends, and verified mentorship options for ${c.name}.`,
            url: `/counselling.html?tab=explorer`,
            external: false,
            exact_dream_match: c.exact_dream_match,
            match_reason: c.match_reason
        });
    });
    prioritizedAuthorities.slice(0, limitResources).forEach((a) => {
        if (admissionGuidance.length < limitResources + 2) {
            admissionGuidance.push({
                type: 'Counselling Body',
                title: `${a.name} (${a.code})`,
                subtitle: `${a.level || 'National'} • ${a.stream || 'Admissions'}`,
                description: a.description || 'Official counselling portal and round schedule reference.',
                url: a.official_website || '/counselling.html',
                external: Boolean(a.official_website),
                exact_dream_match: a.exact_dream_match,
                match_reason: a.match_reason || 'Official National Counselling Portal'
            });
        }
    });

    return {
        dreamCollege: ctx.raw,
        hasExactMatches,
        fallbackUsed,
        summary: !ctx.raw
            ? 'Set your Dream College to unlock personalized admission guidance, senior videos, and college reviews.'
            : hasExactMatches
                ? `Showing personalized videos, reviews, and admission guidance tailored for ${ctx.raw}.`
                : `Showing top verified campus videos, peer reviews, and admission portals related to ${ctx.raw} (with curated national alternatives).`,
        recommendedVideos: prioritizedVideos.slice(0, limitVideos),
        recommendedReviews: prioritizedReviews.slice(0, limitReviews),
        admissionGuidance: admissionGuidance.slice(0, limitResources + 2)
    };
}

module.exports = {
    buildCollegeContext,
    prioritizeItemsForDreamCollege,
    getDreamCollegeRecommendations
};
