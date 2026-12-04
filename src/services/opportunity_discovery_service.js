/**
 * MYCOLLEGIO Multi-Platform Opportunity Discovery & Deduplication Service
 * 
 * Integrates:
 * 1. Brabble (Primary Discovery Source: https://brabble.ai/api/listings)
 * 2. API.SH Unstop (Secondary Source: https://api.api.sh/unstop/v1)
 * 
 * Provides:
 * - Intelligent Cross-Source Deduplication (IDs, Canonical URLs, Normalized Titles + Organizers)
 * - Field-Level Data Reconciliation (Timestamp freshness & non-destructive merging)
 * - Lossless Source Metadata Preservation & Full Attribution
 * - Automated 12-Hour Scheduled Synchronization & Protected Manual Refresh
 */

const crypto = require('crypto');
const config = require('../config/env');
const { run, get, all } = require('../db/sqlite');

const EXPIRY_GRACE_PERIOD_HOURS = 48;
const EXPIRY_GRACE_PERIOD_MS = EXPIRY_GRACE_PERIOD_HOURS * 60 * 60 * 1000;

/**
 * Parse a registration deadline into UTC epoch milliseconds.
 * Supports ISO-8601 UTC ('Z'), explicit timezone offsets (e.g. IST '+05:30'),
 * SQLite 'YYYY-MM-DD HH:MM:SS' (treated as UTC), and 'YYYY-MM-DD' (UTC midnight).
 * Returns null for missing, placeholder, or malformed dates.
 */
function parseDeadlineUtcMs(rawDeadline) {
    if (rawDeadline === null || rawDeadline === undefined) return null;
    if (rawDeadline instanceof Date) {
        const ms = rawDeadline.getTime();
        if (Number.isNaN(ms)) return null;
        const yr = rawDeadline.getUTCFullYear();
        return yr >= 2000 && yr <= 2100 ? ms : null;
    }
    const raw = String(rawDeadline).trim();
    if (!raw) return null;

    if (/^(tbd|tba|n\/a|na|none|null|undefined|coming soon|rolling|ongoing)$/i.test(raw)) {
        return null;
    }

    let normalized = raw;
    if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(raw)) {
        normalized = raw.replace(' ', 'T') + 'Z';
    } else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(raw)) {
        normalized = raw + 'Z';
    } else if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
        normalized = raw + 'T00:00:00Z';
    }

    const ms = Date.parse(normalized);
    if (Number.isNaN(ms)) return null;
    const yr = new Date(ms).getUTCFullYear();
    return yr >= 2000 && yr <= 2100 ? ms : null;
}

/**
 * Exact 48-hour grace period expiry check:
 * Current UTC time > Registration Deadline UTC + 48 hours
 */
function isPastGracePeriod(rawDeadline, nowMs = Date.now(), graceHours = EXPIRY_GRACE_PERIOD_HOURS) {
    const deadlineMs = parseDeadlineUtcMs(rawDeadline);
    if (deadlineMs === null) return false;
    return nowMs > (deadlineMs + graceHours * 60 * 60 * 1000);
}

/**
 * Safely choose registration_deadline during reconciliation:
 * - Never overwrite a valid deadline with null/malformed values.
 * - Always accept a legitimate deadline extension (incomingMs > existingMs).
 * - Never let an older provider response overwrite a newer verified deadline.
 */
function pickDeadline(existingDeadline, incomingDeadline, isIncomingNewer) {
    const existingMs = parseDeadlineUtcMs(existingDeadline);
    const incomingMs = parseDeadlineUtcMs(incomingDeadline);
    if (incomingMs === null) return existingDeadline || null;
    const incomingIso = new Date(incomingMs).toISOString();
    if (existingMs === null) return incomingIso;
    if (incomingMs > existingMs) return incomingIso;
    if (incomingMs < existingMs && !isIncomingNewer) {
        return new Date(existingMs).toISOString();
    }
    return isIncomingNewer ? incomingIso : new Date(existingMs).toISOString();
}

class OpportunityDiscoveryService {
    constructor() {
        this.schedulerInterval = null;
        this.syncInProgress = false;
        this.lastSyncResult = null;
        this.lastSyncTime = null;
    }

    /**
     * Normalize URL for canonical comparison (removes tracking params, trailing slashes, protocol)
     */
    normalizeUrl(url) {
        if (!url) return '';
        try {
            const parsed = new URL(url);
            // Ignore common query params and hashes
            return (parsed.hostname.replace(/^www\./, '') + parsed.pathname).toLowerCase().replace(/\/+$/, '');
        } catch (_) {
            return url.toLowerCase().trim().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/+$/, '');
        }
    }

    /**
     * Normalize string for fuzzy title/organizer comparison
     */
    normalizeString(str) {
        return (str || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    }

    /**
     * Compute clean internal opportunity ID
     */
    generateInternalId(prefix = 'opp') {
        const rand = crypto.randomBytes(4).toString('hex');
        return `${prefix}_${Date.now()}_${rand}`;
    }

    /**
     * Safe HTTP Fetch with timeout and AbortController
     */
    async safeFetch(url, options = {}, timeoutMs = 12000) {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), timeoutMs);

        try {
            const res = await fetch(url, { ...options, signal: controller.signal });
            clearTimeout(timeout);
            return res;
        } catch (err) {
            clearTimeout(timeout);
            if (err.name === 'AbortError') {
                throw new Error(`Request to ${url} timed out after ${timeoutMs}ms`);
            }
            throw err;
        }
    }

    /**
     * 1. FETCH FROM BRABBLE (Primary Source)
     * Handles pagination safely using offset & limit
     */
    async fetchBrabbleOpportunities(maxItems = 150) {
        const apiKey = config.brabble.apiKey;
        const baseUrl = config.brabble.baseUrl;

        if (!apiKey) {
            console.warn('[Brabble] API key not configured in environment. Skipping Brabble fetch.');
            return { items: [], total: 0, refreshedAt: null, attribution: null, skipped: true, error: 'BRABBLE_API_KEY not configured' };
        }

        const items = [];
        let offset = 0;
        const limit = 50;
        let total = 0;
        let refreshedAt = null;
        let attribution = null;
        let requestCount = 0;

        try {
            while (items.length < maxItems) {
                const url = `${baseUrl}?limit=${limit}&offset=${offset}`;
                requestCount++;
                const res = await this.safeFetch(url, {
                    headers: {
                        'Authorization': `Bearer ${apiKey}`,
                        'Accept': 'application/json'
                    }
                });

                if (!res.ok) {
                    const text = await res.text().catch(() => '');
                    throw new Error(`Brabble API returned HTTP ${res.status}: ${text.slice(0, 200)}`);
                }

                const data = await res.json();
                total = data.total || 0;
                refreshedAt = data.refreshedAt || new Date().toISOString();
                attribution = data.attribution || 'Brabble.ai';

                const listings = data.listings || [];
                if (!Array.isArray(listings) || listings.length === 0) {
                    break;
                }

                items.push(...listings);
                offset += listings.length;

                // Stop if we reached end of pages or maxItems
                if (offset >= total || listings.length < limit) {
                    break;
                }
            }

            return {
                items,
                total,
                refreshedAt,
                attribution,
                requestCount,
                success: true
            };
        } catch (err) {
            console.error('[Brabble Fetch Error]', err.message);
            return {
                items,
                total: items.length,
                refreshedAt,
                attribution,
                requestCount,
                success: false,
                error: err.message
            };
        }
    }

    /**
     * 2. FETCH FROM API.SH UNSTOP (Secondary Source)
     * Queries both hackathons and competitions
     */
    async fetchApishOpportunities(maxPagesPerType = 2) {
        const apiKey = config.apish.apiKey;
        const baseUrl = config.apish.baseUrl;

        if (!apiKey) {
            console.warn('[API.SH] API key not configured in environment. Skipping API.SH fetch.');
            return { items: [], total: 0, skipped: true, error: 'APISH_API_KEY not configured' };
        }

        const items = [];
        const types = ['hackathons', 'competitions'];
        const errors = [];
        let requestCount = 0;

        for (const type of types) {
            let page = 1;
            try {
                while (page <= maxPagesPerType) {
                    const url = `${baseUrl}/search?type=${type}&page=${page}`;
                    requestCount++;
                    const res = await this.safeFetch(url, {
                        headers: {
                            'x-api-key': apiKey,
                            'Accept': 'application/json'
                        }
                    });

                    if (!res.ok) {
                        const text = await res.text().catch(() => '');
                        throw new Error(`API.SH returned HTTP ${res.status} for type ${type}: ${text.slice(0, 200)}`);
                    }

                    const data = await res.json();
                    const pageItems = data.items || [];
                    if (!Array.isArray(pageItems) || pageItems.length === 0) {
                        break;
                    }

                    items.push(...pageItems);

                    // Check if next page exists
                    if (!data.next_page || page >= (data.page_count || 1)) {
                        break;
                    }
                    page++;
                }
            } catch (err) {
                console.error(`[API.SH Fetch Error for ${type}]`, err.message);
                errors.push(`${type}: ${err.message}`);
            }
        }

        return {
            items,
            total: items.length,
            requestCount,
            success: items.length > 0,
            errors
        };
    }

    /**
     * Strip HTML tags safely for plain-text opportunity summaries
     */
    _stripHtml(html) {
        return String(html || '')
            .replace(/<[^>]+>/g, ' ')
            .replace(/&nbsp;/gi, ' ')
            .replace(/&middot;/gi, '·')
            .replace(/&amp;/gi, '&')
            .replace(/\s+/g, ' ')
            .trim();
    }

    /**
     * Classify registration deadline lifecycle status accurately
     */
    classifyDeadlineStatus(rawDeadline, closedHint = false, nowMs = Date.now()) {
        if (rawDeadline) {
            const deadlineMs = parseDeadlineUtcMs(rawDeadline);
            if (deadlineMs !== null) {
                if (deadlineMs <= nowMs) {
                    return { status: 'Expired', isActive: 0, deadlineValid: true, dataQualityFlag: null };
                }
                const diffDays = Math.ceil((deadlineMs - nowMs) / (1000 * 60 * 60 * 24));
                if (diffDays <= 7) {
                    return { status: 'Closing Soon', isActive: 1, deadlineValid: true, dataQualityFlag: null };
                }
                return { status: 'Open', isActive: 1, deadlineValid: true, dataQualityFlag: null };
            }
            if (closedHint) {
                return { status: 'Expired', isActive: 0, deadlineValid: false, dataQualityFlag: 'invalid_deadline' };
            }
            return { status: 'Unverified Deadline', isActive: 1, deadlineValid: false, dataQualityFlag: 'invalid_deadline' };
        }
        if (closedHint) {
            return { status: 'Expired', isActive: 0, deadlineValid: false, dataQualityFlag: 'missing_deadline' };
        }
        return { status: 'Unverified Deadline', isActive: 1, deadlineValid: false, dataQualityFlag: 'missing_deadline' };
    }

    /**
     * 2B. FETCH DIRECTLY FROM UNSTOP PUBLIC DISCOVERY API (Live Third Source)
     */
    async fetchUnstopPublicOpportunities(perPage = 15) {
        const items = [];
        const errors = [];
        const types = ['hackathons', 'competitions'];
        let requestCount = 0;

        for (const oppType of types) {
            try {
                const url = `https://unstop.com/api/public/opportunity/search-result?opportunity=${oppType}&oppstatus=open&per_page=${perPage}`;
                requestCount++;
                const res = await this.safeFetch(url, {
                    headers: {
                        'Accept': 'application/json',
                        'User-Agent': 'MyCollegio-Sync/2.0'
                    }
                });
                if (!res.ok) {
                    throw new Error(`Unstop public API returned HTTP ${res.status} for ${oppType}`);
                }
                const json = await res.json();
                const list = json?.data?.data || [];
                if (Array.isArray(list)) {
                    items.push(...list.map(entry => ({ ...entry, _queryType: oppType })));
                }
            } catch (err) {
                console.error(`[Unstop Public Fetch Error for ${oppType}]`, err.message);
                errors.push(`unstop_${oppType}: ${err.message}`);
            }
        }

        return {
            items,
            total: items.length,
            requestCount,
            success: items.length > 0,
            errors
        };
    }

    /**
     * Normalize Unstop Public API item into canonical opportunity model
     */
    normalizeUnstopPublicItem(item) {
        const regReq = item.regnRequirements || {};
        const rawDeadlineSource = regReq.end_regn_dt || item.end_date || null;
        const rawDeadline = rawDeadlineSource && !Number.isNaN(new Date(rawDeadlineSource).getTime())
            ? new Date(rawDeadlineSource).toISOString()
            : null;
        const closedHint = item.regn_open === 0 || String(item.status || '').toUpperCase() === 'EXPIRED';
        const deadlineMeta = this.classifyDeadlineStatus(rawDeadline, closedHint);

        const oppType = item.type === 'hackathons' || item._queryType === 'hackathons' ? 'Hackathon' : 'Competition';
        const organiserName = item.organisation?.name || 'Verified Unstop Organizer';
        const canonicalUrl = item.seo_url || (item.public_url ? `https://unstop.com/${item.public_url.replace(/^\/+/, '')}` : `https://unstop.com/o/${item.id}`);

        const prizes = Array.isArray(item.prizes) ? item.prizes : [];
        const totalCash = prizes.reduce((sum, p) => sum + (Number(p.cash) || 0), 0);
        const prizeDetails = totalCash > 0
            ? `₹${totalCash.toLocaleString('en-IN')} Total Prize Pool`
            : (prizes.map(p => p.rank || p.others).filter(Boolean).join(', ') || 'Certificates & Recognition');

        const skills = Array.isArray(item.required_skills)
            ? item.required_skills.map(s => s.skill_name || s.skill).filter(Boolean)
            : [];
        if (!skills.length) skills.push('Problem Solving', 'Innovation');

        const eligibilityList = Array.isArray(item.filters)
            ? item.filters.filter(f => f.type === 'eligible').map(f => f.name).filter(Boolean)
            : [];
        const teamMin = regReq.min_team_size || 1;
        const teamMax = regReq.max_team_size || teamMin;
        const teamSize = teamMin === teamMax ? `${teamMin} Member${teamMin > 1 ? 's' : ''}` : `${teamMin} - ${teamMax} Members`;

        const isFree = !item.isPaid;
        const regionLower = String(item.region || '').toLowerCase();
        const mode = regionLower === 'offline' ? 'Offline' : (regionLower === 'hybrid' ? 'Hybrid' : 'Online');
        const city = Array.isArray(item.locations) && item.locations[0]
            ? (typeof item.locations[0] === 'string' ? item.locations[0] : (item.locations[0].city || 'Pan India'))
            : (mode === 'Online' ? 'Remote' : 'India');

        const descText = this._stripHtml(item.details).slice(0, 600) || item.title;
        const nowIso = new Date().toISOString();

        return {
            id: 'unstop_' + item.id,
            title: (item.title || '').trim(),
            description: descText,
            organiser: organiserName.trim(),
            source_platform: 'Unstop',
            source_name: 'Unstop',
            source_url: canonicalUrl,
            official_website: canonicalUrl,
            banner_image: item.logoUrl2 || item.thumb || '/images/hero_campus.jpg',
            source_ids: { unstop: String(item.id) },
            source_urls: {
                canonical: canonicalUrl,
                unstop: canonicalUrl,
                short_url: item.short_url || canonicalUrl,
                registration: canonicalUrl
            },
            original_registration_url: canonicalUrl,
            opportunity_type: oppType,
            competition_type: item.subtype || oppType,
            registration_status: deadlineMeta.status,
            is_active: deadlineMeta.isActive,
            registration_start: regReq.start_regn_dt ? new Date(regReq.start_regn_dt).toISOString() : null,
            registration_deadline: rawDeadline,
            event_date: item.end_date || rawDeadline,
            event_start_date: regReq.start_regn_dt || rawDeadline,
            event_end_date: item.end_date || rawDeadline,
            prize_details: prizeDetails,
            prize_pool: prizeDetails,
            prize_amount: totalCash,
            eligibility: eligibilityList.length ? eligibilityList.join(', ') : 'Open to College Students',
            team_size: teamSize,
            participation_fee: isFree ? 'Free' : 'Paid Entry',
            is_free: isFree ? 1 : 0,
            mode,
            city,
            category: oppType,
            skills: JSON.stringify(skills),
            views_count: Number(item.registerCount || item.viewsCount || 0),
            is_featured: (Number(item.registerCount || 0) >= 250 || totalCash >= 100000) ? 1 : 0,
            last_updated_at: item.updated_at || nowIso,
            last_verified_at: nowIso,
            source_metadata: { unstop_public: { id: item.id, public_url: item.public_url, subtype: item.subtype } }
        };
    }

    /**
     * 3. NORMALIZE BRABBLE LISTING INTO CANONICAL OPPORTUNITY MODEL
     */
    normalizeBrabbleListing(item, refreshedAt) {
        const rawDeadline = item.deadline && !Number.isNaN(new Date(item.deadline).getTime())
            ? new Date(item.deadline).toISOString()
            : null;
        const deadlineMeta = this.classifyDeadlineStatus(rawDeadline, false);

        const typeMap = {
            'HACKATHON': 'Hackathon',
            'COMPETITION': 'Coding Competition',
            'CASE_COMPETITION': 'Case Competition',
            'CHALLENGE': 'Student Challenge',
            'HIRING_CHALLENGE': 'Innovation Challenge'
        };
        const oppType = typeMap[item.type] || (item.kind === 'competition' ? 'Competition' : 'Hackathon');

        const prizeVal = item.prize?.inr || (typeof item.prize?.label === 'string' && item.prize.label.match(/\d+/) ? parseInt(item.prize.label.replace(/\D/g, ''), 10) : 0);
        const prizeDetails = item.prize?.label && item.prize.label !== 'See listing' ? item.prize.label : (prizeVal > 0 ? `₹${prizeVal.toLocaleString()}` : 'Exciting Prizes & Certificates');

        const organiser = item.organiser && item.organiser !== 'See listing' ? item.organiser : (item.platform ? `Organized via ${item.platform}` : 'Student Tech Organizer');

        const fee = item.fee && item.fee !== 'See listing' ? item.fee : 'Free';
        const isFree = !fee.toLowerCase().includes('paid');

        const eligibilityList = Array.isArray(item.eligibility) ? item.eligibility : [];
        const eligibilityStr = eligibilityList.length > 0 ? eligibilityList.join(', ') : 'Open to All College & Engineering Students';

        const platform = item.platform || item.source || 'Brabble';
        const itemId = item.id || item._id;

        const skillsArr = Array.isArray(item.tags) && item.tags.length > 0
            ? item.tags
            : (Array.isArray(item.skills) && item.skills.length > 0 ? item.skills : ['Problem Solving', 'Innovation', oppType]);

        return {
            id: 'brabble_' + itemId,
            title: (item.title || '').trim(),
            description: (item.description || item.title || '').trim(),
            organiser: organiser.trim(),
            source_platform: platform,
            source_name: platform,
            source_url: item.url,
            official_website: item.url,
            banner_image: '/images/hero_campus.jpg',
            source_ids: { brabble: item.id },
            source_urls: {
                canonical: item.url,
                brabble_share: item.shareUrl || `https://brabble.ai/s/${item.id}`,
                registration: item.url
            },
            original_registration_url: item.url,
            opportunity_type: oppType,
            competition_type: item.type || oppType,
            registration_status: deadlineMeta.status,
            is_active: deadlineMeta.isActive,
            registration_start: null,
            registration_deadline: rawDeadline,
            event_date: rawDeadline,
            event_start_date: rawDeadline,
            event_end_date: null,
            prize_details: prizeDetails,
            prize_pool: prizeDetails,
            prize_amount: prizeVal,
            eligibility: eligibilityStr,
            team_size: item.team && item.team !== 'See listing' ? item.team : '1 - 4 Members',
            participation_fee: fee,
            is_free: isFree ? 1 : 0,
            mode: item.mode ? item.mode.charAt(0).toUpperCase() + item.mode.slice(1).toLowerCase() : 'Online',
            city: item.city && item.city !== 'See listing' ? item.city : (item.mode === 'ONLINE' ? 'Remote' : 'India'),
            category: oppType,
            skills: JSON.stringify(skillsArr),
            views_count: item.registered || 0,
            is_featured: (item.registered || 0) > 300 ? 1 : 0,
            last_updated_at: refreshedAt || new Date().toISOString(),
            last_verified_at: new Date().toISOString(),
            source_metadata: { brabble: item }
        };
    }

    /**
     * 4. NORMALIZE API.SH UNSTOP ITEM INTO CANONICAL OPPORTUNITY MODEL
     */
    normalizeApishItem(item) {
        const rawDeadlineSource = item.registration_end || item.end_date || null;
        const rawDeadline = rawDeadlineSource && !Number.isNaN(new Date(rawDeadlineSource).getTime())
            ? new Date(rawDeadlineSource).toISOString()
            : null;
        const closedHint = item.registrations_open === false || item.status === 'EXPIRED';
        const deadlineMeta = this.classifyDeadlineStatus(rawDeadline, closedHint);

        const oppType = item.type === 'hackathons' ? 'Hackathon' : 'Competition';
        const organiserName = item.organisation?.name || (typeof item.organisation === 'string' ? item.organisation : 'Unstop Host');

        const skills = Array.isArray(item.skills) ? item.skills.map(s => typeof s === 'string' ? s : s.name).filter(Boolean) : [];
        if (!skills.length) skills.push('Problem Solving', 'Tech Innovation');

        const prizeDetails = item.prizes || 'Cash Awards, Certificates & PPI Opportunities';
        const eligibilityArr = Array.isArray(item.eligibility) ? item.eligibility.map(e => typeof e === 'string' ? e : e.name).filter(Boolean) : [];

        const isFree = item.paid === false || item.paid === 0 || !item.paid;
        const fee = isFree ? 'Free' : 'Paid Entry';

        return {
            id: 'apish_' + item.id,
            title: (item.title || '').trim(),
            description: (item.snippet || item.title || '').trim(),
            organiser: organiserName.trim(),
            source_platform: 'Unstop',
            source_name: 'Unstop (API.SH)',
            source_url: item.url,
            official_website: item.url,
            banner_image: item.banner || item.logo || '/images/hero_campus.jpg',
            source_ids: { unstop: String(item.id) },
            source_urls: {
                canonical: item.url,
                unstop: item.url,
                short_url: item.short_url,
                registration: item.url
            },
            original_registration_url: item.url,
            opportunity_type: oppType,
            competition_type: item.type || oppType,
            registration_status: deadlineMeta.status,
            is_active: deadlineMeta.isActive,
            registration_start: item.registration_start ? new Date(item.registration_start).toISOString() : null,
            registration_deadline: rawDeadline,
            event_date: item.end_date || rawDeadline,
            event_start_date: item.registration_start || rawDeadline,
            event_end_date: item.end_date || rawDeadline,
            prize_details: prizeDetails,
            prize_pool: prizeDetails,
            prize_amount: 0,
            eligibility: eligibilityArr.length > 0 ? eligibilityArr.join(', ') : 'Open to All Enrolled College Students',
            team_size: item.team_size || '1 - 4 Members',
            participation_fee: fee,
            is_free: isFree ? 1 : 0,
            mode: item.region === 'online' ? 'Online' : 'Offline',
            city: Array.isArray(item.locations) && item.locations[0] ? item.locations[0] : (item.region === 'online' ? 'Remote' : 'Pan India'),
            category: oppType,
            skills: JSON.stringify(skills),
            views_count: item.views || item.registrations || 0,
            is_featured: (item.views || 0) > 500 ? 1 : 0,
            last_updated_at: item.updated_at || new Date().toISOString(),
            last_verified_at: new Date().toISOString(),
            source_metadata: { unstop: item }
        };
    }

    /**
     * 5. CROSS-SOURCE INTELLIGENT MATCHING & DEDUPLICATION
     * 
     * Priority:
     * 1. Source-specific IDs
     * 2. Canonical Opportunity URLs
     * 3. Normalized Title + Organiser
     * 4. High-Confidence Similarity
     */
    findExistingMatch(incoming, existingList) {
        const incomingUrlRaw = incoming.original_registration_url || incoming.originalRegistrationUrl || incoming.registration_url || incoming.url;
        const incomingUrlNorm = this.normalizeUrl(incomingUrlRaw);
        const incomingTitleNorm = this.normalizeString(incoming.title);
        const incomingOrgNorm = this.normalizeString(incoming.organiser || incoming.organizer);
        const incomingSourceIds = incoming.source_ids || incoming.sourceIds || {};

        for (const existing of existingList) {
            let existingSourceIds = typeof existing.source_ids === 'object' && existing.source_ids ? existing.source_ids : (typeof existing.sourceIds === 'object' ? existing.sourceIds : {});
            let existingSourceUrls = typeof existing.source_urls === 'object' && existing.source_urls ? existing.source_urls : (typeof existing.sourceUrls === 'object' ? existing.sourceUrls : {});
            if (typeof existing.source_ids === 'string') {
                try { existingSourceIds = JSON.parse(existing.source_ids); } catch (_) { }
            }
            if (typeof existing.source_urls === 'string') {
                try { existingSourceUrls = JSON.parse(existing.source_urls); } catch (_) { }
            }

            // 1. Source-specific ID match
            if (incomingSourceIds.brabble && existingSourceIds.brabble && String(incomingSourceIds.brabble) === String(existingSourceIds.brabble)) {
                return { match: existing, reason: 'source_id_brabble' };
            }
            if (incomingSourceIds.unstop && existingSourceIds.unstop && String(incomingSourceIds.unstop) === String(existingSourceIds.unstop)) {
                return { match: existing, reason: 'source_id_unstop' };
            }

            // 2. Canonical URL match
            const existingUrlRaw = existing.original_registration_url || existing.originalRegistrationUrl || existing.registration_url || existing.url;
            const existingUrlNorm = this.normalizeUrl(existingUrlRaw);
            if (incomingUrlNorm && existingUrlNorm && incomingUrlNorm === existingUrlNorm) {
                return { match: existing, reason: 'canonical_url' };
            }

            // Check secondary stored URLs
            const urlMatches = Object.values(existingSourceUrls).some(u => this.normalizeUrl(u) === incomingUrlNorm);
            if (urlMatches) {
                return { match: existing, reason: 'source_urls_match' };
            }

            // 3. Normalized Title + Organiser match
            const existingTitleNorm = this.normalizeString(existing.title);
            const existingOrgNorm = this.normalizeString(existing.organiser || existing.organizer);

            if (incomingTitleNorm === existingTitleNorm && (incomingOrgNorm.length > 3 || existingOrgNorm.length > 3)) {
                if (incomingOrgNorm === existingOrgNorm || incomingOrgNorm.includes(existingOrgNorm) || existingOrgNorm.includes(incomingOrgNorm)) {
                    return { match: existing, reason: 'title_and_organiser' };
                }
            }

            // Exact title match if organizer is generic ("See listing" or "Listed on Internshala")
            if (incomingTitleNorm.length > 15 && incomingTitleNorm === existingTitleNorm) {
                const incomingDeadline = incoming.registration_deadline || incoming.registrationDeadline;
                const existingDeadline = existing.registration_deadline || existing.registrationDeadline;
                if (incomingDeadline && existingDeadline) {
                    const diffHours = Math.abs(new Date(incomingDeadline) - new Date(existingDeadline)) / (1000 * 60 * 60);
                    if (diffHours <= 48) {
                        return { match: existing, reason: 'title_and_deadline_window' };
                    }
                } else {
                    return { match: existing, reason: 'title_similarity' };
                }
            }
        }

        return null;
    }

    isMatch(incoming, existing) {
        const res = this.findExistingMatch(incoming, [existing]);
        return Boolean(res);
    }

    /**
     * 6. FIELD-LEVEL DATA RECONCILIATION
     * Merges incoming provider record with existing record intelligently:
     * - Preserves valid existing information when incoming has "See listing" or null
     * - Merges source_ids, source_urls, source_metadata
     * - Attributes multi-platform sources
     */
    reconcileOpportunity(existing, incoming) {
        let existingSourceIds = typeof existing.source_ids === 'object' && existing.source_ids ? existing.source_ids : (typeof existing.sourceIds === 'object' ? existing.sourceIds : {});
        let existingSourceUrls = typeof existing.source_urls === 'object' && existing.source_urls ? existing.source_urls : (typeof existing.sourceUrls === 'object' ? existing.sourceUrls : {});
        let existingMetadata = typeof existing.source_metadata === 'object' && existing.source_metadata ? existing.source_metadata : (typeof existing.sourceMetadata === 'object' ? existing.sourceMetadata : {});
        let existingSkills = Array.isArray(existing.skills) ? existing.skills : [];

        if (typeof existing.source_ids === 'string') {
            try { existingSourceIds = JSON.parse(existing.source_ids); } catch (_) { }
        }
        if (typeof existing.source_urls === 'string') {
            try { existingSourceUrls = JSON.parse(existing.source_urls); } catch (_) { }
        }
        if (typeof existing.source_metadata === 'string') {
            try { existingMetadata = JSON.parse(existing.source_metadata); } catch (_) { }
        }
        if (typeof existing.skills === 'string') {
            try { existingSkills = JSON.parse(existing.skills); } catch (_) { }
        }

        const incomingSourceIds = typeof incoming.source_ids === 'object' && incoming.source_ids ? incoming.source_ids : (typeof incoming.sourceIds === 'object' ? incoming.sourceIds : {});
        const incomingSourceUrls = typeof incoming.source_urls === 'object' && incoming.source_urls ? incoming.source_urls : (typeof incoming.sourceUrls === 'object' ? incoming.sourceUrls : {});
        const incomingMetadata = typeof incoming.source_metadata === 'object' && incoming.source_metadata ? incoming.source_metadata : (typeof incoming.sourceMetadata === 'object' ? incoming.sourceMetadata : {});

        let incomingSkills = Array.isArray(incoming.skills) ? incoming.skills : [];
        if (typeof incoming.skills === 'string') {
            try { incomingSkills = JSON.parse(incoming.skills); } catch (_) { }
        }

        const mergedSourceIds = { ...existingSourceIds, ...incomingSourceIds };
        const mergedSourceUrls = { ...existingSourceUrls, ...incomingSourceUrls };
        const mergedMetadata = { ...existingMetadata, ...incomingMetadata };
        const mergedSkills = Array.from(new Set([...existingSkills, ...incomingSkills]));

        // Determine multi-platform source attribution
        const platforms = new Set();
        const existingPlat = existing.source_platform || existing.sourcePlatform;
        const incomingPlat = incoming.source_platform || incoming.sourcePlatform;

        if (existingPlat) {
            existingPlat.split(',').forEach(p => platforms.add(p.trim()));
        }
        if (incomingPlat) {
            incomingPlat.split(',').forEach(p => platforms.add(p.trim()));
        }

        let combinedPlatform = Array.from(platforms).join(', ');
        if (platforms.has('Brabble') && platforms.has('Unstop')) {
            combinedPlatform = 'Multi-Platform (Brabble + Unstop)';
        }

        // Compare update timestamps
        const existingTime = new Date(existing.last_updated_at || existing.lastUpdatedAt || existing.first_discovered_at || 0).getTime();
        const incomingTime = new Date(incoming.last_updated_at || incoming.lastUpdatedAt || 0).getTime();
        const isIncomingNewer = incomingTime >= existingTime;

        // Choose richer/cleaner field values
        const pickBetter = (existingVal, incomingVal, placeholder = 'See listing') => {
            if (!incomingVal || incomingVal === placeholder) return existingVal;
            if (!existingVal || existingVal === placeholder) return incomingVal;
            if (typeof incomingVal === 'string' && typeof existingVal === 'string') {
                if (incomingVal.length > existingVal.length * 1.5 && incomingVal.length > 40) return incomingVal;
                if (existingVal.length > incomingVal.length * 1.5 && existingVal.length > 40) return existingVal;
            }
            return isIncomingNewer ? incomingVal : existingVal;
        };

        const existingDesc = existing.description;
        const incomingDesc = incoming.description;
        const existingOrg = existing.organiser || existing.organizer;
        const incomingOrg = incoming.organiser || incoming.organizer;
        const existingRegUrl = existing.original_registration_url || existing.originalRegistrationUrl;
        const incomingRegUrl = incoming.original_registration_url || incoming.originalRegistrationUrl;
        const existingOppType = existing.opportunity_type || existing.opportunityType;
        const incomingOppType = incoming.opportunity_type || incoming.opportunityType;
        const existingRegStatus = existing.registration_status || existing.registrationStatus;
        const incomingRegStatus = incoming.registration_status || incoming.registrationStatus;
        const existingPrize = existing.prize_details || existing.prizeDetails;
        const incomingPrize = incoming.prize_details || incoming.prizeDetails;
        const existingTeam = existing.team_size || existing.teamSize;
        const incomingTeam = incoming.team_size || incoming.teamSize;
        const existingFee = existing.participation_fee || existing.participationFee;
        const incomingFee = incoming.participation_fee || incoming.participationFee;
        const existingMode = existing.mode;
        const incomingMode = incoming.mode;
        const existingCity = existing.city;
        const incomingCity = incoming.city;
        const existingElig = existing.eligibility;
        const incomingElig = incoming.eligibility;

        const reconciled = {
            id: existing.id,
            title: pickBetter(existing.title, incoming.title),
            description: pickBetter(existingDesc, incomingDesc),
            organiser: pickBetter(existingOrg, incomingOrg),
            source_platform: combinedPlatform,
            sourcePlatform: combinedPlatform,
            source_ids: JSON.stringify(mergedSourceIds),
            sourceIds: mergedSourceIds,
            source_urls: JSON.stringify(mergedSourceUrls),
            sourceUrls: mergedSourceUrls,
            original_registration_url: existingRegUrl || incomingRegUrl,
            originalRegistrationUrl: existingRegUrl || incomingRegUrl,
            opportunity_type: pickBetter(existingOppType, incomingOppType),
            opportunityType: pickBetter(existingOppType, incomingOppType),
            registration_status: pickBetter(existingRegStatus, incomingRegStatus),
            registrationStatus: pickBetter(existingRegStatus, incomingRegStatus),
            registration_start: pickBetter(existing.registration_start || existing.registrationStart, incoming.registration_start || incoming.registrationStart),
            registration_deadline: pickDeadline(existing.registration_deadline || existing.registrationDeadline, incoming.registration_deadline || incoming.registrationDeadline, isIncomingNewer),
            event_start_date: pickBetter(existing.event_start_date || existing.eventStartDate, incoming.event_start_date || incoming.eventStartDate),
            event_end_date: pickBetter(existing.event_end_date || existing.eventEndDate, incoming.event_end_date || incoming.eventEndDate),
            prize_details: pickBetter(existingPrize, incomingPrize),
            prizeDetails: pickBetter(existingPrize, incomingPrize),
            prize_amount: (incoming.prize_amount || incoming.prizeAmount || 0) > 0 ? (incoming.prize_amount || incoming.prizeAmount) : (existing.prize_amount || existing.prizeAmount || 0),
            eligibility: pickBetter(existingElig, incomingElig),
            team_size: pickBetter(existingTeam, incomingTeam),
            teamSize: pickBetter(existingTeam, incomingTeam),
            participation_fee: pickBetter(existingFee, incomingFee),
            participationFee: pickBetter(existingFee, incomingFee),
            is_free: incoming.is_free !== undefined ? incoming.is_free : (incoming.isFree !== undefined ? (incoming.isFree ? 1 : 0) : existing.is_free),
            isFree: Boolean(incoming.is_free !== undefined ? incoming.is_free : (incoming.isFree !== undefined ? incoming.isFree : existing.is_free)),
            mode: pickBetter(existingMode, incomingMode),
            city: pickBetter(existingCity, incomingCity),
            skills: mergedSkills,
            views_count: Math.max(existing.views_count || existing.viewsCount || 0, incoming.views_count || incoming.viewsCount || 0),
            is_featured: (existing.is_featured || existing.isFeatured) ? 1 : ((incoming.is_featured || incoming.isFeatured) ? 1 : 0),
            competition_type: pickBetter(existing.competition_type, incoming.competition_type || incomingOppType),
            official_website: existing.official_website || incoming.official_website || existingRegUrl || incomingRegUrl,
            banner_image: existing.banner_image || incoming.banner_image || '/images/hero_campus.jpg',
            event_date: pickBetter(existing.event_date, incoming.event_date || incoming.registration_deadline),
            prize_pool: pickBetter(existing.prize_pool || existingPrize, incoming.prize_pool || incomingPrize),
            source_name: existing.source_name || incoming.source_name || combinedPlatform,
            source_url: existing.source_url || incoming.source_url || existingRegUrl || incomingRegUrl,
            last_verified_at: new Date().toISOString(),
            last_updated_at: isIncomingNewer ? (incoming.last_updated_at || incoming.lastUpdatedAt || new Date().toISOString()) : (existing.last_updated_at || existing.lastUpdatedAt || new Date().toISOString()),
            source_metadata: JSON.stringify(mergedMetadata),
            sourceMetadata: mergedMetadata
        };

        if (reconciled.registration_deadline) {
            const deadlineMeta = this.classifyDeadlineStatus(
                reconciled.registration_deadline,
                reconciled.registration_status === 'Expired' || reconciled.registration_status === 'Closed'
            );
            reconciled.registration_status = deadlineMeta.status;
            reconciled.registrationStatus = deadlineMeta.status;
            reconciled.is_active = deadlineMeta.isActive;
        } else {
            const isClosed = reconciled.registration_status === 'Expired' || reconciled.registration_status === 'Closed';
            reconciled.is_active = isClosed ? 0 : 1;
        }

        return reconciled;
    }

    /**
     * 7. FULL SYNCHRONIZATION PIPELINE
     * Synchronizes Brabble (Primary) + API.SH Unstop (Secondary) + Unstop Public Search API
     */
    async syncOpportunities(triggeredBy = 'scheduled_cron', options = {}) {
        const hackathonsCacheService = require('./hackathons_cache_service');
        const force = options.force !== undefined
            ? Boolean(options.force)
            : !['scheduled_cron', 'boot_due_check', 'production_cron', 'stale_background_revalidate'].includes(triggeredBy);

        if (!force) {
            return await hackathonsCacheService.triggerScheduledSyncIfDue(triggeredBy);
        }
        return await hackathonsCacheService.syncAllProviders({ triggeredBy, force: true });
    }

    async _legacySyncOpportunities(triggeredBy = 'scheduled_cron') {
        if (this.syncInProgress) {
            return {
                status: 'in_progress',
                message: 'Opportunity synchronization is currently in progress. Please wait.'
            };
        }

        this.syncInProgress = true;
        const startTime = Date.now();
        const summary = {
            brabble_discovered: 0,
            apish_discovered: 0,
            unstop_public_discovered: 0,
            total_saved_new: 0,
            total_reconciled_updated: 0,
            expired_marked: 0,
            skipped_duplicates: 0,
            errors: []
        };

        try {
            console.log(`[Opportunity Sync] Started synchronization (Triggered by: ${triggeredBy})...`);

            // Step 1: Fetch from Brabble (Primary)
            const brabbleRes = await this.fetchBrabbleOpportunities(150);
            if (brabbleRes.error) summary.errors.push(`Brabble: ${brabbleRes.error}`);
            const brabbleNormalized = (brabbleRes.items || []).map(item =>
                this.normalizeBrabbleListing(item, brabbleRes.refreshedAt)
            );
            summary.brabble_discovered = brabbleNormalized.length;

            // Step 2: Fetch from API.SH Unstop (Secondary)
            const apishRes = await this.fetchApishOpportunities(2);
            if (apishRes.errors && apishRes.errors.length) summary.errors.push(...apishRes.errors);
            const apishNormalized = (apishRes.items || []).map(item =>
                this.normalizeApishItem(item)
            );
            summary.apish_discovered = apishNormalized.length;

            // Step 2B: Fetch from Live Unstop Public Discovery API
            const unstopPubRes = await this.fetchUnstopPublicOpportunities(15);
            if (unstopPubRes.errors && unstopPubRes.errors.length) summary.errors.push(...unstopPubRes.errors);
            const unstopPubNormalized = (unstopPubRes.items || []).map(item =>
                this.normalizeUnstopPublicItem(item)
            );
            summary.unstop_public_discovered = unstopPubNormalized.length;

            // Step 3: Load existing opportunities from database for deduplication
            const existingRows = await all('SELECT * FROM opportunities');

            // Working in-memory set to prevent duplicate inserts across this single run
            const activePool = [...existingRows];

            const processItem = async (incoming) => {
                if (!incoming.title) return;
                const matchResult = this.findExistingMatch(incoming, activePool);

                if (matchResult) {
                    // Reconcile and update
                    const reconciled = this.reconcileOpportunity(matchResult.match, incoming);

                    await run(`
                        UPDATE opportunities
                        SET title = ?, description = ?, organiser = ?, source_platform = ?,
                            source_ids = ?, source_urls = ?, original_registration_url = ?,
                            opportunity_type = ?, competition_type = ?, registration_status = ?, is_active = ?,
                            registration_start = ?, registration_deadline = ?, event_date = ?,
                            event_start_date = ?, event_end_date = ?,
                            prize_details = ?, prize_pool = ?, prize_amount = ?, eligibility = ?, team_size = ?,
                            participation_fee = ?, is_free = ?, mode = ?, city = ?, category = ?,
                            skills = ?, official_website = ?, banner_image = ?, source_name = ?, source_url = ?,
                            views_count = ?, is_featured = ?, last_verified_at = ?, last_updated_at = ?,
                            updated_at = CURRENT_TIMESTAMP, last_synced_at = CURRENT_TIMESTAMP, source_metadata = ?
                        WHERE id = ?
                    `, [
                        reconciled.title, reconciled.description, reconciled.organiser, reconciled.source_platform,
                        reconciled.source_ids, reconciled.source_urls, reconciled.original_registration_url,
                        reconciled.opportunity_type, reconciled.competition_type, reconciled.registration_status, reconciled.is_active,
                        reconciled.registration_start, reconciled.registration_deadline, reconciled.event_date,
                        reconciled.event_start_date, reconciled.event_end_date,
                        reconciled.prize_details, reconciled.prize_pool, reconciled.prize_amount, reconciled.eligibility, reconciled.team_size,
                        reconciled.participation_fee, reconciled.is_free, reconciled.mode, reconciled.city, reconciled.category,
                        reconciled.skills, reconciled.official_website, reconciled.banner_image, reconciled.source_name, reconciled.source_url,
                        reconciled.views_count, reconciled.is_featured, reconciled.last_verified_at, reconciled.last_updated_at,
                        reconciled.source_metadata, reconciled.id
                    ]);

                    // Update memory pool
                    const poolIdx = activePool.findIndex(p => p.id === reconciled.id);
                    if (poolIdx !== -1) activePool[poolIdx] = reconciled;

                    summary.total_reconciled_updated++;
                } else {
                    // Insert brand new opportunity
                    const newId = this.generateInternalId(incoming.source_platform.toLowerCase().includes('brabble') ? 'brbl' : 'unstp');
                    const newOpp = {
                        ...incoming,
                        id: newId,
                        source_ids: JSON.stringify(incoming.source_ids || {}),
                        source_urls: JSON.stringify(incoming.source_urls || {}),
                        source_metadata: JSON.stringify(incoming.source_metadata || {})
                    };

                    await run(`
                        INSERT INTO opportunities
                        (id, title, description, organiser, source_platform, source_ids, source_urls,
                         original_registration_url, opportunity_type, competition_type, registration_status, is_active,
                         registration_start, registration_deadline, event_date, event_start_date, event_end_date,
                         prize_details, prize_pool, prize_amount, eligibility, team_size, participation_fee, is_free,
                         mode, city, category, skills, official_website, banner_image, source_name, source_url,
                         views_count, is_featured, created_at, updated_at, first_discovered_at, last_verified_at,
                         last_updated_at, last_synced_at, source_metadata)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, ?, ?, CURRENT_TIMESTAMP, ?)
                    `, [
                        newOpp.id, newOpp.title, newOpp.description, newOpp.organiser, newOpp.source_platform,
                        newOpp.source_ids, newOpp.source_urls, newOpp.original_registration_url,
                        newOpp.opportunity_type, newOpp.competition_type || newOpp.opportunity_type,
                        newOpp.registration_status, newOpp.is_active !== undefined ? newOpp.is_active : 1,
                        newOpp.registration_start, newOpp.registration_deadline, newOpp.event_date || newOpp.registration_deadline,
                        newOpp.event_start_date, newOpp.event_end_date,
                        newOpp.prize_details, newOpp.prize_pool || newOpp.prize_details, newOpp.prize_amount,
                        newOpp.eligibility, newOpp.team_size, newOpp.participation_fee, newOpp.is_free,
                        newOpp.mode, newOpp.city, newOpp.category, newOpp.skills,
                        newOpp.official_website || newOpp.original_registration_url,
                        newOpp.banner_image || '/images/hero_campus.jpg',
                        newOpp.source_name || newOpp.source_platform,
                        newOpp.source_url || newOpp.original_registration_url,
                        newOpp.views_count, newOpp.is_featured,
                        newOpp.last_verified_at || new Date().toISOString(),
                        newOpp.last_updated_at, newOpp.source_metadata
                    ]);

                    activePool.push(newOpp);
                    summary.total_saved_new++;

                    // Dual-write into hackathons table for legacy compatibility
                    await this._syncToLegacyHackathonsTable(newOpp).catch(() => { });
                }
            };

            // Process Brabble items first (Primary)
            for (const item of brabbleNormalized) {
                await processItem(item);
            }

            // Process API.SH items (Secondary, will merge with Brabble or add novel items)
            for (const item of apishNormalized) {
                await processItem(item);
            }

            // Process Live Unstop Public items (Third source with clean metadata & live 2026-2027 dates)
            for (const item of unstopPubNormalized) {
                await processItem(item);
            }

            // Refresh all expired deadlines automatically across opportunities & hackathons
            const deadlineRefresh = await this.refreshDeadlineStatuses();
            summary.expired_marked = deadlineRefresh.expiredCount;

            const durationMs = Date.now() - startTime;
            this.lastSyncTime = new Date().toISOString();
            this.lastSyncResult = {
                status: summary.errors.length > 0 && summary.total_saved_new === 0 ? 'partial_error' : 'success',
                duration_ms: durationMs,
                last_synced_at: this.lastSyncTime,
                summary
            };

            // Record in audit sync logs
            await run(`
                INSERT INTO source_sync_logs
                (source_key, sync_type, status, items_discovered, items_updated, duration_ms, triggered_by, log_details)
                VALUES ('multi_platform_discovery', 'opportunity_sync', ?, ?, ?, ?, ?, ?)
            `, [
                this.lastSyncResult.status,
                summary.total_saved_new,
                summary.total_reconciled_updated,
                durationMs,
                triggeredBy,
                JSON.stringify(summary)
            ]).catch(() => { });

            console.log(`[Opportunity Sync] Completed in ${durationMs}ms: +${summary.total_saved_new} new, ${summary.total_reconciled_updated} updated.`);
            return this.lastSyncResult;
        } catch (err) {
            console.error('[Opportunity Sync Failure]', err);
            const durationMs = Date.now() - startTime;
            this.lastSyncResult = {
                status: 'failed',
                error: err.message,
                duration_ms: durationMs,
                summary
            };
            return this.lastSyncResult;
        } finally {
            this.syncInProgress = false;
        }
    }

    /**
     * Backward-compatible dual-write into existing hackathons table
     */
    async _syncToLegacyHackathonsTable(opp) {
        // Only sync if deadline is present
        if (!opp.registration_deadline) return;

        const existing = await get('SELECT id FROM hackathons WHERE registration_url = ? OR title = ?', [opp.original_registration_url, opp.title]);
        if (existing) return;

        await run(`
            INSERT INTO hackathons
            (title, organizer, category, domain, description, eligibility, participation_type,
             mode, location, registration_deadline, event_start_date, event_end_date, prize_money,
             prize_pool, team_size, registration_fee, skills_categories, official_website,
             registration_url, status, is_featured, source_type, source_key, external_id,
             source_url, verification_status, last_verified_at, last_updated_date)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'verified', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
        `, [
            opp.title, opp.organiser || 'Opportunity Host', opp.category || 'Tech Competition',
            opp.opportunity_type || 'Open Innovation', opp.description || opp.title,
            opp.eligibility || 'Open to All Students', opp.team_size || '1 - 4 Members',
            opp.mode || 'Online', opp.city || 'Pan India', opp.registration_deadline,
            opp.event_start_date || opp.registration_deadline, opp.event_end_date,
            opp.prize_details || 'Exciting Prizes', opp.prize_details || 'Cash & Swag',
            opp.team_size || '1 - 4 Members', opp.participation_fee || 'Free',
            opp.skills ? JSON.parse(opp.skills || '[]').join(', ') : 'Tech',
            opp.original_registration_url, opp.original_registration_url,
            opp.registration_status || 'Open', opp.is_featured ? 1 : 0,
            opp.source_platform.toLowerCase().includes('brabble') ? 'brabble' : 'unstop',
            'multi_platform_discovery', opp.id, opp.original_registration_url
        ]);
    }

    /**
     * Automatically mark expired competitions across opportunities & hackathons tables
     */
    async refreshDeadlineStatuses() {
        let expiredCount = 0;
        let updatedCount = 0;
        try {
            const oppRows = await all('SELECT id, registration_deadline, registration_status, is_active FROM opportunities');
            for (const row of oppRows) {
                const meta = this.classifyDeadlineStatus(
                    row.registration_deadline,
                    row.registration_status === 'Closed' || row.registration_status === 'Expired'
                );
                if (meta.status === 'Expired') expiredCount++;
                if (row.registration_status !== meta.status || Number(row.is_active) !== meta.isActive) {
                    await run(
                        'UPDATE opportunities SET registration_status = ?, is_active = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
                        [meta.status, meta.isActive, row.id]
                    );
                    updatedCount++;
                }
            }

            const hackRows = await all('SELECT id, registration_deadline, status FROM hackathons');
            for (const h of hackRows) {
                if (!h.registration_deadline) continue;
                const meta = this.classifyDeadlineStatus(h.registration_deadline, h.status === 'Closed' || h.status === 'Expired');
                if (h.status !== meta.status && ['Open', 'Closing Soon', 'Upcoming', 'Closed', 'Expired'].includes(h.status)) {
                    await run('UPDATE hackathons SET status = ?, last_updated_date = CURRENT_TIMESTAMP WHERE id = ?', [meta.status, h.id]);
                }
            }
        } catch (err) {
            console.error('[refreshDeadlineStatuses Error]', err.message);
        }
        return { expiredCount, updatedCount };
    }

    /**
     * Automated recurring scheduler (Default: every 12 hours, backed by persistent UTC timestamps)
     */
    startScheduler(hours = config.syncIntervalHours || 12) {
        if (this.schedulerInterval) return;

        console.log(`[OpportunityDiscoveryService] Starting persistent 12-hour cache scheduler (Every ${hours} hours)...`);

        // Refresh deadlines locally without making any external API requests
        this.refreshDeadlineStatuses().catch(() => { });
        this._checkInitialSync(hours);

        this.schedulerInterval = setInterval(async () => {
            try {
                const hackathonsCacheService = require('./hackathons_cache_service');
                await hackathonsCacheService.triggerScheduledSyncIfDue('scheduled_cron');
            } catch (e) {
                console.error('[OpportunityDiscoveryService Scheduler Error]', e);
            }
        }, hours * 60 * 60 * 1000);
    }

    async _checkInitialSync() {
        try {
            const hackathonsCacheService = require('./hackathons_cache_service');
            await hackathonsCacheService.triggerScheduledSyncIfDue('boot_due_check');
        } catch (e) {
            console.error('[OpportunityDiscoveryService Initial Sync Error]', e);
        }
    }

    stopScheduler() {
        if (this.schedulerInterval) {
            clearInterval(this.schedulerInterval);
            this.schedulerInterval = null;
        }
    }
}

const opportunityDiscoveryService = new OpportunityDiscoveryService();
module.exports = opportunityDiscoveryService;
module.exports.parseDeadlineUtcMs = parseDeadlineUtcMs;
module.exports.isPastGracePeriod = isPastGracePeriod;
module.exports.pickDeadline = pickDeadline;
module.exports.EXPIRY_GRACE_PERIOD_HOURS = EXPIRY_GRACE_PERIOD_HOURS;
module.exports.EXPIRY_GRACE_PERIOD_MS = EXPIRY_GRACE_PERIOD_MS;
