const crypto = require('crypto');
const { run, get, all } = require('../db/sqlite');

const ANNOUNCEMENT_CATEGORIES = [
    'All Announcements',
    'Medical Counselling',
    'Engineering Counselling',
    'University Admissions',
    'Entrance Examinations',
    'Registration Open',
    'Important Deadlines',
    'Seat Allotment Results',
    'Government Scholarships'
];

const OFFICIAL_ANNOUNCEMENT_SOURCES = [
    {
        source_key: 'nta_official',
        source_name: 'National Testing Agency (NTA)',
        authority_code: 'NTA',
        exam_or_counselling: 'National Entrance Examinations (JEE, NEET, CUET)',
        default_category: 'Entrance Examinations',
        fetch_url: 'https://nta.ac.in/NoticeBoardArchive',
        base_url: 'https://nta.ac.in/',
        parser: 'nta_archive'
    },
    {
        source_key: 'josaa_official',
        source_name: 'Joint Seat Allocation Authority (JoSAA)',
        authority_code: 'JoSAA',
        exam_or_counselling: 'JoSAA IIT/NIT/IIIT/GFTI Counselling',
        default_category: 'Engineering Counselling',
        fetch_url: 'https://josaa.nic.in/',
        base_url: 'https://josaa.nic.in/',
        parser: 'generic_links'
    },
    {
        source_key: 'csab_official',
        source_name: 'Central Seat Allocation Board (CSAB)',
        authority_code: 'CSAB',
        exam_or_counselling: 'CSAB Special & NEUT Counselling',
        default_category: 'Engineering Counselling',
        fetch_url: 'https://csab.nic.in/',
        base_url: 'https://csab.nic.in/',
        parser: 'generic_links'
    },
    {
        source_key: 'cuet_official',
        source_name: 'CUET (UG) Portal – NTA',
        authority_code: 'CUET',
        exam_or_counselling: 'CUET Central & State University Admissions',
        default_category: 'University Admissions',
        fetch_url: 'https://cuet.nta.nic.in/',
        base_url: 'https://cuet.nta.nic.in/',
        parser: 'generic_links'
    },
    {
        source_key: 'jeemain_official',
        source_name: 'JEE (Main) Portal – NTA',
        authority_code: 'JEE_MAIN',
        exam_or_counselling: 'JEE Main B.E./B.Tech Entrance Exam',
        default_category: 'Entrance Examinations',
        fetch_url: 'https://jeemain.nta.nic.in/',
        base_url: 'https://jeemain.nta.nic.in/',
        parser: 'generic_links'
    },
    {
        source_key: 'neet_ug_official',
        source_name: 'NEET (UG) Portal – NTA',
        authority_code: 'NEET_UG',
        exam_or_counselling: 'NEET UG Medical Entrance Exam',
        default_category: 'Medical Counselling',
        fetch_url: 'https://neet.nta.nic.in/',
        base_url: 'https://neet.nta.nic.in/',
        parser: 'generic_links'
    },
    {
        source_key: 'mcc_official',
        source_name: 'Medical Counselling Committee (MCC)',
        authority_code: 'MCC',
        exam_or_counselling: 'MCC NEET UG/PG 15% AIQ & AIIMS Counselling',
        default_category: 'Medical Counselling',
        fetch_url: 'https://mcc.nic.in/',
        base_url: 'https://mcc.nic.in/',
        parser: 'generic_links'
    },
    {
        source_key: 'ugc_official',
        source_name: 'University Grants Commission (UGC)',
        authority_code: 'UGC',
        exam_or_counselling: 'UGC Higher Education & University Notices',
        default_category: 'University Admissions',
        fetch_url: 'https://www.ugc.gov.in/',
        base_url: 'https://www.ugc.gov.in/',
        parser: 'generic_links'
    },
    {
        source_key: 'aicte_official',
        source_name: 'All India Council for Technical Education (AICTE)',
        authority_code: 'AICTE',
        exam_or_counselling: 'AICTE Technical Institutions & Approval Circulars',
        default_category: 'Engineering Counselling',
        fetch_url: 'https://www.aicte-india.org/',
        base_url: 'https://www.aicte-india.org/',
        parser: 'generic_links'
    },
    {
        source_key: 'moe_official',
        source_name: 'Ministry of Education, Government of India',
        authority_code: 'MoE',
        exam_or_counselling: 'National Higher Education & Admission Advisories',
        default_category: 'University Admissions',
        fetch_url: 'https://www.education.gov.in/',
        base_url: 'https://www.education.gov.in/',
        parser: 'generic_links'
    },
    {
        source_key: 'nsp_official',
        source_name: 'National Scholarship Portal (NSP)',
        authority_code: 'NSP',
        exam_or_counselling: 'Central & State Merit Scholarships (OTR)',
        default_category: 'Government Scholarships',
        fetch_url: 'https://scholarships.gov.in/',
        base_url: 'https://scholarships.gov.in/',
        parser: 'generic_links'
    },
    {
        source_key: 'jac_delhi_official',
        source_name: 'Joint Admission Committee (JAC Delhi)',
        authority_code: 'JAC_DELHI',
        exam_or_counselling: 'JAC Delhi (DTU, NSUT, IIIT-D, IGDTUW)',
        default_category: 'Engineering Counselling',
        fetch_url: 'https://jacdelhi.admissions.nic.in/',
        base_url: 'https://jacdelhi.admissions.nic.in/',
        parser: 'generic_links'
    },
    {
        source_key: 'uptac_official',
        source_name: 'UPTAC / AKTU State Counselling',
        authority_code: 'UPTAC',
        exam_or_counselling: 'UP State Engineering & Technical Counselling',
        default_category: 'Engineering Counselling',
        fetch_url: 'https://uptac.admissions.nic.in/',
        base_url: 'https://uptac.admissions.nic.in/',
        parser: 'generic_links'
    }
];

function computeChecksum(obj) {
    return crypto.createHash('sha256').update(JSON.stringify(obj)).digest('hex');
}

function decodeHtmlEntities(str) {
    return String(str || '')
        .replace(/&#8211;|&#8212;|&ndash;|&mdash;/g, '-')
        .replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"')
        .replace(/&#039;|&apos;/g, "'")
        .replace(/&nbsp;/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function resolveUrl(href, baseUrl) {
    if (!href) return baseUrl;
    try {
        return new URL(href, baseUrl).href;
    } catch {
        return baseUrl;
    }
}

function extractIsoDate(text, href) {
    // 1. Check Notice_YYYYMMDD... or /YYYY/MM/YYYYMMDD... in official NIC PDF URLs
    const urlDateMatch = String(href || '').match(/(?:Notice_|\/)(202\d)(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])(?:\d*\.pdf|\b)/i);
    if (urlDateMatch) {
        return `${urlDateMatch[1]}-${urlDateMatch[2]}-${urlDateMatch[3]}`;
    }
    // 2. Check DD-MM-YYYY or DD.MM.YYYY or DD/MM/YYYY in text
    const dmy = String(text || '').match(/\b(0?[1-9]|[12]\d|3[01])[./-](0?[1-9]|1[0-2])[./-](202\d)\b/);
    if (dmy) {
        return `${dmy[3]}-${String(dmy[2]).padStart(2, '0')}-${String(dmy[1]).padStart(2, '0')}`;
    }
    return null;
}

function classifyAnnouncementCategory(title, sourceDefaultCat) {
    const t = String(title || '').toLowerCase();
    if (/scholarship|otr|fellowship/.test(t)) return 'Government Scholarships';
    if (/seat allocation|allotment|spot round|opening and closing|or-cr|result|score card/.test(t)) return 'Seat Allotment Results';
    if (/last date|extension|deadline|closing/.test(t)) return 'Important Deadlines';
    if (/registration|apply for|inviting online application|correction/.test(t)) return 'Registration Open';
    if (/neet|mbbs|mcc|medical/.test(t)) return 'Medical Counselling';
    if (/cuet|university|ugc/.test(t)) return 'University Admissions';
    if (/josaa|csab|jee|dtu|nsut|igdtuw|aicte|b\.tech|b tech/.test(t)) return 'Engineering Counselling';
    return sourceDefaultCat || 'Entrance Examinations';
}

function parseNtaArchive(html, src) {
    const items = [];
    const rows = html.match(/<tr[^>]*>[\s\S]*?<\/tr>/gi) || [];
    for (const tr of rows.slice(1, 14)) {
        const hrefMatch = tr.match(/href=["']([^"']+\.pdf[^"']*|[^"']+)["']/i);
        const rawText = decodeHtmlEntities(tr.replace(/<[^>]+>/g, ' ').replace(/Read More/gi, ''));
        const cleanTitle = rawText.replace(/^\d+\s+/, '').trim();
        if (!cleanTitle || cleanTitle.length < 18) continue;
        const url = resolveUrl(hrefMatch ? hrefMatch[1] : src.base_url, src.base_url);
        const pubDate = extractIsoDate(cleanTitle, url) || new Date().toISOString().slice(0, 10);
        const cat = classifyAnnouncementCategory(cleanTitle, src.default_category);
        items.push({
            title: cleanTitle.slice(0, 220),
            description: `Official public notice published by ${src.source_name}. Click "View Official Notification" to verify the official document.`,
            announcement_category: cat,
            is_important: /extension|last date|admit card|result|correction|neet|jee|cuet/i.test(cleanTitle) ? 1 : 0,
            is_urgent_deadline: /extension|last date|deadline|final opportunity/i.test(cleanTitle) ? 1 : 0,
            published_date: pubDate,
            deadline_date: null,
            official_source_url: url,
            verification_status: 'verified'
        });
        if (items.length >= 6) break;
    }
    return items;
}

function parseGenericOfficialLinks(html, src) {
    const items = [];
    const seen = new Set();
    const anchorRe = /<a[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
    let m;
    while ((m = anchorRe.exec(html)) !== null && items.length < 6) {
        const rawHref = m[1].trim();
        const text = decodeHtmlEntities(m[2].replace(/<[^>]+>/g, ' '));
        if (!text || text.length < 16 || rawHref.startsWith('#') || rawHref.startsWith('javascript')) continue;
        if (/twitter|facebook|instagram|linkedin|youtube|whatsapp|screen reader|skip to|contact us|sitemap|feedback|copyright/i.test(text + rawHref)) {
            continue;
        }
        const relevant =
            rawHref.toLowerCase().includes('.pdf') ||
            /notice|schedule|result|allotment|round|bullet|registration|scholarship|otr|or-cr|score|admit|cuet|neet|jee|refund|vacancy|guidelines|answer key/i.test(text + ' ' + rawHref);
        if (!relevant) continue;

        const cleanTitle = text.replace(/^\/\s*-->\s*/, '').slice(0, 220);
        const url = resolveUrl(rawHref, src.base_url);
        const dedupeKey = `${cleanTitle.toLowerCase()}|${url}`;
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);

        const pubDate = extractIsoDate(cleanTitle, url);
        const cat = classifyAnnouncementCategory(cleanTitle, src.default_category);
        items.push({
            title: cleanTitle,
            description: `Official announcement sourced from ${src.source_name} (${src.exam_or_counselling}).`,
            announcement_category: cat,
            is_important: 1,
            is_urgent_deadline: /spot round|last date|refund|deadline|final|revised/i.test(cleanTitle) ? 1 : 0,
            published_date: pubDate || null,
            deadline_date: null,
            official_source_url: url,
            verification_status: 'verified'
        });
    }
    return items;
}

class AnnouncementsService {
    constructor() {
        this.schedulerHandle = null;
        this.syncRunning = false;
    }

    async seedBaselineAnnouncements() {
        const countRow = await get('SELECT COUNT(*) as count FROM official_announcements');
        if (countRow && countRow.count > 0) {
            await this.markExpiredAnnouncements();
            return;
        }

        const baseline = [
            {
                source_key: 'mcc_official',
                source_name: 'Medical Counselling Committee (MCC)',
                authority_code: 'MCC',
                exam_or_counselling: 'NEET UG Medical Counselling (15% AIQ / AIIMS / JIPMER)',
                title: 'NEET UG Counselling – Registration & 15% AIQ Notification Portal',
                description: 'Official MCC counselling portal for 15% All India Quota (AIQ), AIIMS, JIPMER, Central Universities, and Deemed Medical MBBS/BDS seat allotment rounds.',
                announcement_category: 'Medical Counselling',
                is_important: 1,
                is_urgent_deadline: 0,
                published_date: '2026-07-15',
                deadline_date: null,
                official_source_url: 'https://mcc.nic.in/',
                verification_status: 'unverified_fallback',
                source_health: 'protected_portal'
            },
            {
                source_key: 'josaa_official',
                source_name: 'Joint Seat Allocation Authority (JoSAA)',
                authority_code: 'JoSAA',
                exam_or_counselling: 'JoSAA Engineering Counselling (IITs, NITs, IIITs, GFTIs)',
                title: 'JoSAA Official Business Rules, Counselling Schedule & OR-CR Archives',
                description: 'Official JoSAA notification and Opening/Closing Rank (OR-CR) portal covering 23 IITs, 32 NITs, 26 IIITs, and 40 GFTIs.',
                announcement_category: 'Engineering Counselling',
                is_important: 1,
                is_urgent_deadline: 0,
                published_date: '2026-06-01',
                deadline_date: null,
                official_source_url: 'https://josaa.nic.in/',
                verification_status: 'verified',
                source_health: 'online'
            },
            {
                source_key: 'csab_official',
                source_name: 'Central Seat Allocation Board (CSAB)',
                authority_code: 'CSAB',
                exam_or_counselling: 'CSAB Special & Supernumerary Counselling',
                title: 'CSAB Special Round Notification & NIT+ Vacancy Allotment Portal',
                description: 'Official CSAB portal for Special Vacant Seat Filling Rounds (NITs, IIITs, GFTIs), CSAB NEUT, and DASA counselling notices.',
                announcement_category: 'Engineering Counselling',
                is_important: 1,
                is_urgent_deadline: 0,
                published_date: '2026-07-20',
                deadline_date: null,
                official_source_url: 'https://csab.nic.in/',
                verification_status: 'verified',
                source_health: 'online'
            },
            {
                source_key: 'nta_official',
                source_name: 'National Testing Agency (NTA)',
                authority_code: 'NTA',
                exam_or_counselling: 'JEE Main, NEET UG & CUET Public Notices',
                title: 'NTA Public Notice Board & Examination Schedule Releases',
                description: 'Central official NTA public notices for registration windows, admit cards, answer keys, and scorecards across JEE Main, NEET UG, and CUET.',
                announcement_category: 'Entrance Examinations',
                is_important: 1,
                is_urgent_deadline: 0,
                published_date: '2026-12-01',
                deadline_date: null,
                official_source_url: 'https://nta.ac.in/NoticeBoardArchive',
                verification_status: 'verified',
                source_health: 'online'
            },
            {
                source_key: 'cuet_official',
                source_name: 'CUET (UG) Portal – NTA',
                authority_code: 'CUET',
                exam_or_counselling: 'CUET Central & State University Admissions',
                title: 'CUET (UG) Official Information Bulletin, Scorecards & Toppers Releases',
                description: 'Official NTA CUET (UG) portal publishing university participating lists, subject domain bulletins, and normalized scorecards.',
                announcement_category: 'University Admissions',
                is_important: 1,
                is_urgent_deadline: 0,
                published_date: '2026-06-23',
                deadline_date: null,
                official_source_url: 'https://cuet.nta.nic.in/',
                verification_status: 'verified',
                source_health: 'online'
            },
            {
                source_key: 'ugc_official',
                source_name: 'University Grants Commission (UGC)',
                authority_code: 'UGC',
                exam_or_counselling: 'UGC Institutional & Academic Admission Circulars',
                title: 'UGC Recognized Universities, Institutions of National Importance & Fee Guidelines',
                description: 'Official UGC circulars governing higher education academic calendars, fee refund policies, and university recognition verification.',
                announcement_category: 'University Admissions',
                is_important: 1,
                is_urgent_deadline: 0,
                published_date: '2026-05-15',
                deadline_date: null,
                official_source_url: 'https://www.ugc.gov.in/',
                verification_status: 'verified',
                source_health: 'online'
            },
            {
                source_key: 'aicte_official',
                source_name: 'All India Council for Technical Education (AICTE)',
                authority_code: 'AICTE',
                exam_or_counselling: 'AICTE Approved Technical Institutions & Academic Calendar',
                title: 'AICTE Approval Process Handbook & Technical Admissions Calendar',
                description: 'Official AICTE circulars detailing approved engineering/management institutions, intake capacities, and admission cut-off timelines.',
                announcement_category: 'Engineering Counselling',
                is_important: 1,
                is_urgent_deadline: 0,
                published_date: '2026-05-01',
                deadline_date: null,
                official_source_url: 'https://www.aicte-india.org/',
                verification_status: 'unverified_fallback',
                source_health: 'temporarily_unavailable'
            },
            {
                source_key: 'moe_official',
                source_name: 'Ministry of Education, Government of India',
                authority_code: 'MoE',
                exam_or_counselling: 'Ministry of Education – Department of Higher Education',
                title: 'Ministry of Education National Higher Education & NIRF Admission Notices',
                description: 'Official Ministry of Education portal covering central university initiatives, NIRF institutional frameworks, and national admission policies.',
                announcement_category: 'University Admissions',
                is_important: 1,
                is_urgent_deadline: 0,
                published_date: '2026-06-10',
                deadline_date: null,
                official_source_url: 'https://www.education.gov.in/',
                verification_status: 'unverified_fallback',
                source_health: 'protected_portal'
            },
            {
                source_key: 'nsp_official',
                source_name: 'National Scholarship Portal (NSP)',
                authority_code: 'NSP',
                exam_or_counselling: 'National Scholarship Portal – OTR & Scheme Applications',
                title: 'National Scholarship Portal One-Time Registration (OTR) & Student Schemes',
                description: 'Official NSP portal for Central Sector, Merit-cum-Means, and State post-matric scholarships and DBT disbursement tracking.',
                announcement_category: 'Government Scholarships',
                is_important: 1,
                is_urgent_deadline: 1,
                published_date: '2026-08-01',
                deadline_date: null,
                official_source_url: 'https://scholarships.gov.in/',
                verification_status: 'verified',
                source_health: 'online'
            },
            {
                source_key: 'jac_delhi_official',
                source_name: 'Joint Admission Committee (JAC Delhi)',
                authority_code: 'JAC_DELHI',
                exam_or_counselling: 'JAC Delhi (DTU, NSUT, IIIT-D, IGDTUW)',
                title: 'JAC Delhi Seat Allotment Results & Special Spot Round Notifications',
                description: 'Official JAC Delhi portal managing B.Tech admissions for DTU, NSUT, IIIT-Delhi, and IGDTUW based on JEE Main CRL ranks.',
                announcement_category: 'Seat Allotment Results',
                is_important: 1,
                is_urgent_deadline: 0,
                published_date: '2026-08-25',
                deadline_date: null,
                official_source_url: 'https://jacdelhi.admissions.nic.in/',
                verification_status: 'verified',
                source_health: 'online'
            },
            {
                source_key: 'uptac_official',
                source_name: 'UPTAC / AKTU State Counselling',
                authority_code: 'UPTAC',
                exam_or_counselling: 'UP State Engineering & Technical Counselling',
                title: 'UPTAC / AKTU Choice Filling, Round Schedules & Allotment Portal',
                description: 'Official Uttar Pradesh Technical Admission Counselling portal for IET Lucknow, KNIT Sultanpur, BIET Jhansi, and AKTU colleges.',
                announcement_category: 'Engineering Counselling',
                is_important: 1,
                is_urgent_deadline: 0,
                published_date: '2026-07-05',
                deadline_date: null,
                official_source_url: 'https://uptac.admissions.nic.in/',
                verification_status: 'unverified_fallback',
                source_health: 'temporarily_unavailable'
            }
        ];

        for (const a of baseline) {
            const checksum = computeChecksum({ title: a.title, url: a.official_source_url });
            await run(
                `INSERT OR IGNORE INTO official_announcements
                 (source_key, source_name, authority_code, exam_or_counselling, title, description,
                  announcement_category, is_important, is_urgent_deadline, published_date, deadline_date,
                  official_source_url, checksum, verification_status, source_health, last_verified_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
                [
                    a.source_key, a.source_name, a.authority_code, a.exam_or_counselling, a.title, a.description,
                    a.announcement_category, a.is_important, a.is_urgent_deadline, a.published_date, a.deadline_date,
                    a.official_source_url, checksum, a.verification_status, a.source_health
                ]
            );
        }
    }

    async markExpiredAnnouncements() {
        await run(
            `UPDATE official_announcements
             SET is_expired = true, updated_at = CURRENT_TIMESTAMP
             WHERE deadline_date IS NOT NULL AND DATE(deadline_date) < CURRENT_DATE AND is_expired = false`
        );
    }

    async upsertAnnouncementsForSource(src, items) {
        let discovered = 0;
        let updated = 0;
        let duplicatesSkipped = 0;

        for (const item of items) {
            const checksum = computeChecksum({
                title: item.title,
                description: item.description,
                url: item.official_source_url
            });

            const existing = await get(
                'SELECT id, checksum, published_date FROM official_announcements WHERE authority_code = ? AND official_source_url = ? AND title = ?',
                [src.authority_code, item.official_source_url, item.title]
            );

            if (existing) {
                if (existing.checksum !== checksum) {
                    await run(
                        `UPDATE official_announcements
                         SET description = ?,
                             announcement_category = ?,
                             is_important = ?,
                             is_urgent_deadline = ?,
                             published_date = COALESCE(published_date, ?),
                             deadline_date = COALESCE(?, deadline_date),
                             checksum = ?,
                             verification_status = 'verified',
                             source_health = 'online',
                             last_verified_at = CURRENT_TIMESTAMP,
                             updated_at = CURRENT_TIMESTAMP
                         WHERE id = ?`,
                        [
                            item.description, item.announcement_category, item.is_important, item.is_urgent_deadline,
                            item.published_date, item.deadline_date, checksum, existing.id
                        ]
                    );
                    updated++;
                } else {
                    await run(
                        "UPDATE official_announcements SET source_health = 'online', last_verified_at = CURRENT_TIMESTAMP WHERE id = ?",
                        [existing.id]
                    );
                    duplicatesSkipped++;
                }
            } else {
                await run(
                    `INSERT INTO official_announcements
                     (source_key, source_name, authority_code, exam_or_counselling, title, description,
                      announcement_category, is_important, is_urgent_deadline, published_date, deadline_date,
                      official_source_url, checksum, verification_status, source_health, last_verified_at)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'online', CURRENT_TIMESTAMP)`,
                    [
                        src.source_key, src.source_name, src.authority_code, src.exam_or_counselling,
                        item.title, item.description, item.announcement_category, item.is_important,
                        item.is_urgent_deadline, item.published_date, item.deadline_date,
                        item.official_source_url, checksum, item.verification_status || 'verified'
                    ]
                );
                discovered++;
            }
        }

        return { discovered, updated, duplicatesSkipped };
    }

    async fetchSingleSource(src) {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 8000);
        try {
            const resp = await fetch(src.fetch_url, {
                signal: ctrl.signal,
                headers: {
                    'User-Agent': 'MyCollegioOfficialFeedBot/1.0 (+https://mycollegio.in)',
                    'Accept': 'text/html,application/xhtml+xml'
                }
            });
            clearTimeout(timer);
            if (!resp.ok) {
                throw new Error(`HTTP ${resp.status} from ${src.fetch_url}`);
            }
            const html = await resp.text();
            const parsed = src.parser === 'nta_archive'
                ? parseNtaArchive(html, src)
                : parseGenericOfficialLinks(html, src);
            return { ok: true, items: parsed };
        } catch (err) {
            clearTimeout(timer);
            return { ok: false, error: err.message, items: [] };
        }
    }

    /**
     * Synchronizes all official government counselling & examination announcement portals.
     * Preserves prior verified notices if an external site is temporarily unavailable.
     */
    async syncAllOfficialAnnouncements(triggeredBy = 'scheduled_cron') {
        if (this.syncRunning) {
            return { success: false, message: 'Announcement sync already in progress.' };
        }
        this.syncRunning = true;
        const startMs = Date.now();
        let totalDiscovered = 0;
        let totalUpdated = 0;
        let totalDuplicates = 0;
        let onlineSources = 0;
        let unavailableSources = 0;
        const sourceReports = [];

        try {
            await this.seedBaselineAnnouncements();

            for (const src of OFFICIAL_ANNOUNCEMENT_SOURCES) {
                const res = await this.fetchSingleSource(src);
                if (res.ok && res.items.length > 0) {
                    const stats = await this.upsertAnnouncementsForSource(src, res.items);
                    totalDiscovered += stats.discovered;
                    totalUpdated += stats.updated;
                    totalDuplicates += stats.duplicatesSkipped;
                    onlineSources++;
                    sourceReports.push({ source_key: src.source_key, authority: src.authority_code, status: 'online', ...stats });
                } else if (res.ok) {
                    onlineSources++;
                    sourceReports.push({
                        source_key: src.source_key,
                        authority: src.authority_code,
                        status: 'no_new_items',
                        error: null
                    });
                } else {
                    unavailableSources++;
                    await run(
                        "UPDATE official_announcements SET source_health = 'temporarily_unavailable' WHERE source_key = ?",
                        [src.source_key]
                    ).catch(() => {});
                    sourceReports.push({
                        source_key: src.source_key,
                        authority: src.authority_code,
                        status: 'temporarily_unavailable',
                        error: res.error || null
                    });
                }
            }

            await this.markExpiredAnnouncements();

            const durationMs = Date.now() - startMs;
            const overallStatus = unavailableSources === 0 ? 'success' : (onlineSources > 0 ? 'partial' : 'failed');
            await run(
                `INSERT INTO source_sync_logs
                 (source_key, sync_type, status, items_discovered, items_updated, duplicates_skipped, errors_count, log_details, duration_ms, triggered_by)
                 VALUES ('official_announcements_all', 'announcements_sync', ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    overallStatus,
                    totalDiscovered,
                    totalUpdated,
                    totalDuplicates,
                    unavailableSources,
                    JSON.stringify({ onlineSources, unavailableSources, sourceReports }),
                    durationMs,
                    triggeredBy
                ]
            );

            return {
                success: true,
                status: overallStatus,
                discovered: totalDiscovered,
                updated: totalUpdated,
                duplicatesSkipped: totalDuplicates,
                onlineSources,
                unavailableSources,
                durationMs,
                lastUpdated: new Date().toISOString()
            };
        } finally {
            this.syncRunning = false;
        }
    }

    async listAnnouncements({ category, search, authority, includeExpired = false, limit = 60 } = {}) {
        await this.markExpiredAnnouncements();
        const conditions = [];
        const params = [];

        if (!includeExpired) {
            conditions.push('(is_expired IS NULL OR CAST(is_expired AS INTEGER) = 0)');
        }
        if (category && category !== 'All Announcements' && category !== 'all') {
            if (category === 'Registration Open') {
                conditions.push("(announcement_category = 'Registration Open' OR LOWER(title) LIKE '%registration%')");
            } else if (category === 'Important Deadlines') {
                conditions.push("(announcement_category = 'Important Deadlines' OR is_urgent_deadline = 1 OR LOWER(title) LIKE '%last date%' OR LOWER(title) LIKE '%extension%')");
            } else {
                conditions.push('announcement_category = ?');
                params.push(category);
            }
        }
        if (authority && authority !== 'all') {
            conditions.push('UPPER(authority_code) = UPPER(?)');
            params.push(authority);
        }
        if (search && String(search).trim()) {
            const term = `%${String(search).trim()}%`;
            conditions.push('(title LIKE ? OR description LIKE ? OR authority_code LIKE ? OR source_name LIKE ? OR exam_or_counselling LIKE ?)');
            params.push(term, term, term, term, term);
        }

        const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
        const rows = await all(
            `SELECT * FROM official_announcements
             ${whereClause}
             ORDER BY is_urgent_deadline DESC, is_important DESC, COALESCE(published_date, created_at) DESC, id DESC
             LIMIT ?`,
            [...params, Math.min(200, Math.max(1, parseInt(limit, 10) || 60))]
        );

        const lastSync = await get(
            "SELECT created_at, status, items_discovered, items_updated FROM source_sync_logs WHERE source_key = 'official_announcements_all' ORDER BY id DESC LIMIT 1"
        );
        const latestVerified = await get('SELECT MAX(last_verified_at) as last_verified_at FROM official_announcements');

        return {
            announcements: rows,
            categories: ANNOUNCEMENT_CATEGORIES,
            lastUpdated: lastSync?.created_at || latestVerified?.last_verified_at || new Date().toISOString(),
            lastSyncStatus: lastSync?.status || 'seeded'
        };
    }

    /**
     * Checks persistent source_sync_logs to determine whether >= intervalHours have elapsed
     * since the last successful or partial announcement sync (recovering missed runs on wake).
     */
    async isDueForSync(intervalHours = 12) {
        const lastRun = await get(
            "SELECT created_at, status FROM source_sync_logs WHERE source_key = 'official_announcements_all' AND status IN ('success', 'partial') ORDER BY created_at DESC LIMIT 1"
        ).catch(() => null);
        if (!lastRun || !lastRun.created_at) return true;
        const lastMs = Date.parse(String(lastRun.created_at).replace(' ', 'T') + (String(lastRun.created_at).includes('Z') || String(lastRun.created_at).includes('+') ? '' : 'Z'));
        if (!Number.isFinite(lastMs)) return true;
        return (Date.now() - lastMs) >= (intervalHours || 12) * 60 * 60 * 1000;
    }

    async triggerScheduledSyncIfDue(triggeredBy = 'scheduled_cron', intervalHours = 12) {
        if (this.syncRunning) {
            return { success: true, skipped: true, reason: 'already_running' };
        }
        const due = await this.isDueForSync(intervalHours);
        if (!due) {
            return { success: true, skipped: true, reason: 'fresh_within_window' };
        }
        return await this.syncAllOfficialAnnouncements(triggeredBy);
    }

    /**
     * Background scheduler running every 12 hours (720 minutes).
     */
    startScheduler(intervalHours = 12) {
        if (this.schedulerHandle) return;
        const hrs = intervalHours || 12;
        const intervalMs = hrs * 60 * 60 * 1000;
        this.schedulerHandle = setInterval(() => {
            this.triggerScheduledSyncIfDue('scheduled_12h_cron', hrs).catch(() => {});
        }, intervalMs);
    }

    stopScheduler() {
        if (this.schedulerHandle) {
            clearInterval(this.schedulerHandle);
            this.schedulerHandle = null;
        }
    }
}

module.exports = new AnnouncementsService();
module.exports.ANNOUNCEMENT_CATEGORIES = ANNOUNCEMENT_CATEGORIES;
module.exports.OFFICIAL_ANNOUNCEMENT_SOURCES = OFFICIAL_ANNOUNCEMENT_SOURCES;
module.exports.parseNtaArchive = parseNtaArchive;
module.exports.parseGenericOfficialLinks = parseGenericOfficialLinks;
module.exports.classifyAnnouncementCategory = classifyAnnouncementCategory;
