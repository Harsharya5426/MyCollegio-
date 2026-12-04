const crypto = require('crypto');
const config = require('../config/env');
const { all, get, run } = require('../db/sqlite');

const DEFAULT_REFRESH_HOURS = 12;
const EXPIRY_GRACE_PERIOD_HOURS = 48;
const EXPIRY_GRACE_PERIOD_MS = EXPIRY_GRACE_PERIOD_HOURS * 60 * 60 * 1000;

function parseUtcMs(ts) {
    if (!ts) return null;
    if (ts instanceof Date) return Number.isNaN(ts.getTime()) ? null : ts.getTime();
    const raw = String(ts).trim();
    if (!raw) return null;
    // SQLite CURRENT_TIMESTAMP produces "YYYY-MM-DD HH:MM:SS" in UTC without Z suffix
    const iso = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(raw)
        ? raw.replace(' ', 'T') + 'Z'
        : raw;
    const ms = Date.parse(iso);
    return Number.isNaN(ms) ? null : ms;
}

function toIsoUtc(ms = Date.now()) {
    return new Date(ms).toISOString();
}

function getRefreshWindowMs() {
    const hours = Number(config.syncIntervalHours) || DEFAULT_REFRESH_HOURS;
    return Math.max(1, hours) * 60 * 60 * 1000;
}

class HackathonsCacheService {
    constructor() {
        this._discoveryService = null;
        this._bgSyncPromise = null;
    }

    _getDiscovery() {
        if (!this._discoveryService) {
            this._discoveryService = require('./opportunity_discovery_service');
        }
        return this._discoveryService;
    }

    async ensureProviderStateRows() {
        await run(
            `INSERT OR IGNORE INTO provider_sync_state (provider_key, display_name, last_result)
             VALUES ('brabble', 'Brabble.ai', 'never_run')`
        );
        await run(
            `INSERT OR IGNORE INTO provider_sync_state (provider_key, display_name, last_result)
             VALUES ('apish', 'API.sh', 'never_run')`
        );
        await run(
            `INSERT OR IGNORE INTO provider_sync_state (provider_key, display_name, last_result)
             VALUES ('global_6h_sync', 'Global 6-Hour Sync Lock', 'never_run')`
        );
    }

    async getProviderState(providerKey) {
        await this.ensureProviderStateRows();
        return await get('SELECT * FROM provider_sync_state WHERE provider_key = ?', [providerKey]);
    }

    isProviderDueForSync(stateRow, nowMs = Date.now()) {
        if (!stateRow || !stateRow.last_successful_sync_at) return true;
        const lastMs = parseUtcMs(stateRow.last_successful_sync_at);
        if (!lastMs) return true;

        if (stateRow.next_eligible_sync_at) {
            const nextMs = parseUtcMs(stateRow.next_eligible_sync_at);
            if (nextMs !== null) {
                return nowMs >= nextMs;
            }
        }
        return (nowMs - lastMs) >= getRefreshWindowMs();
    }

    isInFailureCooldown(stateRow, nowMs = Date.now()) {
        if (!stateRow || !stateRow.retry_after_at) return false;
        const retryMs = parseUtcMs(stateRow.retry_after_at);
        return retryMs !== null && nowMs < retryMs;
    }

    async acquireProviderLock(providerKey, lockOwner, ttlMs = 5 * 60 * 1000) {
        await this.ensureProviderStateRows();
        const nowIso = toIsoUtc();
        const expiresIso = toIsoUtc(Date.now() + ttlMs);
        const res = await run(
            `UPDATE provider_sync_state
             SET lock_owner = ?,
                 lock_acquired_at = ?,
                 lock_expires_at = ?,
                 last_attempt_at = ?,
                 updated_at = CURRENT_TIMESTAMP
             WHERE provider_key = ?
               AND (lock_owner IS NULL OR lock_expires_at IS NULL OR lock_expires_at <= ?)`,
            [lockOwner, nowIso, expiresIso, nowIso, providerKey, nowIso]
        );
        return Boolean(res && res.changes === 1);
    }

    async releaseProviderLock(providerKey, lockOwner) {
        await run(
            `UPDATE provider_sync_state
             SET lock_owner = NULL,
                 lock_acquired_at = NULL,
                 lock_expires_at = NULL,
                 updated_at = CURRENT_TIMESTAMP
             WHERE provider_key = ? AND lock_owner = ?`,
            [providerKey, lockOwner]
        );
    }

    async _upsertCacheRecord(providerKey, rawItem, normalized, expiryIso) {
        const origId = String(
            rawItem?.id ??
            normalized?.source_ids?.[providerKey] ??
            normalized?.source_ids?.unstop ??
            normalized?.id ??
            crypto.createHash('md5').update(String(normalized?.title || '') + '|' + String(normalized?.original_registration_url || '')).digest('hex')
        );
        const cacheId = `hcc_${providerKey}_${origId.slice(0, 80)}`;
        const rawJson = JSON.stringify(rawItem || normalized);

        await run(
            `INSERT INTO hackathons_competitions_cache
             (id, source_api_name, original_api_record_id, name, description, registration_link, event_website,
              registration_start_date, registration_deadline, event_start_date, event_end_date,
              organization_name, eligibility_criteria, prize_information, category, mode, location,
              raw_response_json, first_fetched_at, last_updated_at, data_expiry_time, is_active)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(source_api_name, original_api_record_id) DO UPDATE SET
              name = excluded.name,
              description = COALESCE(NULLIF(excluded.description, ''), hackathons_competitions_cache.description),
              registration_link = COALESCE(NULLIF(excluded.registration_link, ''), hackathons_competitions_cache.registration_link),
              event_website = COALESCE(NULLIF(excluded.event_website, ''), hackathons_competitions_cache.event_website),
              registration_start_date = COALESCE(excluded.registration_start_date, hackathons_competitions_cache.registration_start_date),
              registration_deadline = COALESCE(excluded.registration_deadline, hackathons_competitions_cache.registration_deadline),
              event_start_date = COALESCE(excluded.event_start_date, hackathons_competitions_cache.event_start_date),
              event_end_date = COALESCE(excluded.event_end_date, hackathons_competitions_cache.event_end_date),
              organization_name = COALESCE(NULLIF(excluded.organization_name, ''), hackathons_competitions_cache.organization_name),
              eligibility_criteria = COALESCE(NULLIF(excluded.eligibility_criteria, ''), hackathons_competitions_cache.eligibility_criteria),
              prize_information = COALESCE(NULLIF(excluded.prize_information, ''), hackathons_competitions_cache.prize_information),
              category = COALESCE(NULLIF(excluded.category, ''), hackathons_competitions_cache.category),
              mode = COALESCE(NULLIF(excluded.mode, ''), hackathons_competitions_cache.mode),
              location = COALESCE(NULLIF(excluded.location, ''), hackathons_competitions_cache.location),
              raw_response_json = excluded.raw_response_json,
              last_updated_at = excluded.last_updated_at,
              data_expiry_time = excluded.data_expiry_time,
              is_active = excluded.is_active`,
            [
                cacheId,
                providerKey,
                origId,
                normalized.title,
                normalized.description || '',
                normalized.original_registration_url || '',
                normalized.official_website || normalized.original_registration_url || '',
                normalized.registration_start || null,
                normalized.registration_deadline || null,
                normalized.event_start_date || null,
                normalized.event_end_date || null,
                normalized.organiser || 'Official Host',
                normalized.eligibility || null,
                normalized.prize_details || null,
                normalized.category || normalized.opportunity_type || 'Hackathon',
                normalized.mode || 'Online',
                normalized.city || 'Online',
                rawJson,
                toIsoUtc(),
                toIsoUtc(),
                expiryIso,
                Boolean(normalized.is_active !== undefined ? normalized.is_active : 1)
            ]
        );
    }

    async _reconcileNormalizedItems(normalizedItems, { nowMs = Date.now() } = {}) {
        const oppSvc = this._getDiscovery();
        const { isPastGracePeriod } = require('./opportunity_discovery_service');
        const existingRows = await all('SELECT * FROM opportunities');
        const activePool = [...existingRows];
        let savedNew = 0;
        let updatedCount = 0;
        let expiredSkippedCount = 0;
        let duplicatesSkipped = 0;

        for (const incoming of normalizedItems) {
            if (!incoming || !incoming.title) continue;

            // Anti-reinsertion rule: never insert or reinsert records past the 48h grace period
            if (incoming.registration_deadline && isPastGracePeriod(incoming.registration_deadline, nowMs)) {
                expiredSkippedCount++;
                continue;
            }

            const deadlineMeta = oppSvc.classifyDeadlineStatus(
                incoming.registration_deadline,
                incoming.registration_status === 'Expired' || incoming.registration_status === 'Closed',
                nowMs
            );
            const dataQualityFlag = deadlineMeta.dataQualityFlag || null;

            const matchResult = oppSvc.findExistingMatch(incoming, activePool);

            if (matchResult) {
                const reconciled = oppSvc.reconcileOpportunity(matchResult.match, incoming);
                const recMeta = oppSvc.classifyDeadlineStatus(
                    reconciled.registration_deadline,
                    reconciled.registration_status === 'Expired' || reconciled.registration_status === 'Closed',
                    nowMs
                );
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
                        data_quality_flag = ?, updated_at = CURRENT_TIMESTAMP, last_synced_at = CURRENT_TIMESTAMP, source_metadata = ?
                    WHERE id = ?
                `, [
                    reconciled.title, reconciled.description, reconciled.organiser, reconciled.source_platform,
                    reconciled.source_ids, reconciled.source_urls, reconciled.original_registration_url,
                    reconciled.opportunity_type, reconciled.competition_type, reconciled.registration_status, reconciled.is_active,
                    reconciled.registration_start, reconciled.registration_deadline, reconciled.event_date,
                    reconciled.event_start_date, reconciled.event_end_date,
                    reconciled.prize_details, reconciled.prize_pool, reconciled.prize_amount, reconciled.eligibility, reconciled.team_size,
                    reconciled.participation_fee, Boolean(reconciled.is_free), reconciled.mode, reconciled.city, reconciled.category,
                    reconciled.skills, reconciled.official_website, reconciled.banner_image, reconciled.source_name, reconciled.source_url,
                    reconciled.views_count, Boolean(reconciled.is_featured), reconciled.last_verified_at, reconciled.last_updated_at,
                    recMeta.dataQualityFlag || null, reconciled.source_metadata, reconciled.id
                ]);
                const idx = activePool.findIndex((p) => p.id === reconciled.id);
                if (idx !== -1) activePool[idx] = reconciled;
                updatedCount++;
                if (matchResult.reason) duplicatesSkipped++;
            } else {
                const prefix = String(incoming.source_platform || '').toLowerCase().includes('brabble') ? 'brbl' : 'unstp';
                const newId = oppSvc.generateInternalId(prefix);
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
                     views_count, is_featured, data_quality_flag, created_at, updated_at, first_discovered_at, last_verified_at,
                     last_updated_at, last_synced_at, source_metadata)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, ?, ?, CURRENT_TIMESTAMP, ?)
                `, [
                    newOpp.id, newOpp.title, newOpp.description, newOpp.organiser, newOpp.source_platform,
                    newOpp.source_ids, newOpp.source_urls, newOpp.original_registration_url,
                    newOpp.opportunity_type, newOpp.competition_type || newOpp.opportunity_type,
                    newOpp.registration_status, newOpp.is_active !== undefined ? newOpp.is_active : 1,
                    newOpp.registration_start, newOpp.registration_deadline, newOpp.event_date || newOpp.registration_deadline,
                    newOpp.event_start_date, newOpp.event_end_date,
                    newOpp.prize_details, newOpp.prize_pool || newOpp.prize_details, newOpp.prize_amount,
                    newOpp.eligibility, newOpp.team_size, newOpp.participation_fee, Boolean(newOpp.is_free),
                    newOpp.mode, newOpp.city, newOpp.category, newOpp.skills,
                    newOpp.official_website || newOpp.original_registration_url,
                    newOpp.banner_image || '/images/hero_campus.jpg',
                    newOpp.source_name || newOpp.source_platform,
                    newOpp.source_url || newOpp.original_registration_url,
                    newOpp.views_count, Boolean(newOpp.is_featured), dataQualityFlag,
                    newOpp.last_verified_at || toIsoUtc(),
                    newOpp.last_updated_at || toIsoUtc(),
                    newOpp.source_metadata
                ]);

                activePool.push(newOpp);
                savedNew++;
                await oppSvc._syncToLegacyHackathonsTable(newOpp).catch(() => { });
            }
        }

        const deadlineRefresh = await oppSvc.refreshDeadlineStatuses();
        return {
            savedNew,
            updatedCount,
            expiredSkippedCount,
            duplicatesSkipped,
            expiredCount: deadlineRefresh.expiredCount || 0
        };
    }

    async _fetchWithBackoff(fn, { maxRetries = 2 } = {}) {
        let lastErr = null;
        let attempts = 0;

        for (let i = 0; i <= maxRetries; i++) {
            attempts++;
            try {
                const res = await fn();
                // Do not retry skipped/missing-key responses or client 4xx auth failures
                if (res && res.skipped) {
                    return { res, attempts };
                }
                const errStr = String(res?.error || (res?.errors || []).join('; ') || '');
                const isClientAuthError = /\b(401|403|404)\b/.test(errStr);
                const failedAll = res && res.success === false && (!res.items || res.items.length === 0);

                if (!failedAll || isClientAuthError || i === maxRetries) {
                    return { res, attempts };
                }
                lastErr = errStr || 'Transient upstream error';
            } catch (err) {
                lastErr = err.message;
                if (i === maxRetries) {
                    return { res: { success: false, items: [], error: lastErr }, attempts };
                }
            }
            const delayMs = 250 * Math.pow(3, i);
            await new Promise((r) => setTimeout(r, delayMs));
        }

        return { res: { success: false, items: [], error: lastErr }, attempts };
    }

    /**
     * Synchronize one provider independently ('brabble' | 'apish') under atomic DB lock.
     * Respects 12-hour interval unless force=true.
     */
    async syncProvider(providerKey, { triggeredBy = 'scheduled_cron', force = false, customFetcher = null } = {}) {
        if (!['brabble', 'apish'].includes(providerKey)) {
            throw new Error(`Unsupported provider: ${providerKey}`);
        }

        const state = await this.getProviderState(providerKey);
        const nowMs = Date.now();

        if (!force && !this.isProviderDueForSync(state, nowMs)) {
            return {
                provider: providerKey,
                status: 'skipped_fresh',
                message: `${state.display_name} cache is still fresh until ${state.next_eligible_sync_at}.`,
                lastSuccessfulSyncAt: state.last_successful_sync_at,
                nextEligibleSyncAt: state.next_eligible_sync_at,
                apiCallsMade: 0
            };
        }

        if (!force && this.isInFailureCooldown(state, nowMs)) {
            return {
                provider: providerKey,
                status: 'skipped_cooldown',
                message: `${state.display_name} is in failure retry cooldown until ${state.retry_after_at}.`,
                lastSuccessfulSyncAt: state.last_successful_sync_at,
                nextEligibleSyncAt: state.next_eligible_sync_at,
                apiCallsMade: 0
            };
        }

        const lockOwner = `${triggeredBy}_${crypto.randomBytes(4).toString('hex')}`;
        const locked = await this.acquireProviderLock(providerKey, lockOwner);
        if (!locked) {
            return {
                provider: providerKey,
                status: 'in_progress',
                message: `${state.display_name} synchronization is already running.`,
                apiCallsMade: 0
            };
        }

        const startTime = Date.now();
        const oppSvc = this._getDiscovery();
        let apiCallsMade = 0;

        try {
            const fetchFn = customFetcher || (providerKey === 'brabble'
                ? () => oppSvc.fetchBrabbleOpportunities(150)
                : () => oppSvc.fetchApishOpportunities(2));

            const { res, attempts } = await this._fetchWithBackoff(fetchFn, { maxRetries: 1 });
            apiCallsMade = res?.skipped ? 0 : (res?.requestCount || attempts);

            if (res?.skipped) {
                await run(
                    `UPDATE provider_sync_state
                     SET last_result = 'unconfigured',
                         last_error = ?,
                         updated_at = CURRENT_TIMESTAMP
                     WHERE provider_key = ?`,
                    [res.error || 'API key not configured', providerKey]
                );
                return {
                    provider: providerKey,
                    status: 'unconfigured',
                    message: res.error,
                    apiCallsMade: 0
                };
            }

            const errMsg = res?.error || (res?.errors && res.errors.length ? res.errors.join('; ') : null);
            const rawItems = Array.isArray(res?.items) ? res.items : [];
            const succeeded = res?.success !== false && (rawItems.length > 0 || !errMsg);

            if (!succeeded) {
                const retryAfter = toIsoUtc(Date.now() + 15 * 60 * 1000);
                await run(
                    `UPDATE provider_sync_state
                     SET last_result = 'failed',
                         last_error = ?,
                         total_api_requests = COALESCE(total_api_requests, 0) + ?,
                         failed_attempts = COALESCE(failed_attempts, 0) + 1,
                         consecutive_failures = COALESCE(consecutive_failures, 0) + 1,
                         retry_after_at = ?,
                         updated_at = CURRENT_TIMESTAMP
                     WHERE provider_key = ?`,
                    [errMsg || 'Upstream provider fetch failed', apiCallsMade, retryAfter, providerKey]
                );

                await run(
                    `INSERT INTO source_sync_logs
                     (source_key, sync_type, status, items_discovered, items_updated, duration_ms, triggered_by, error_message, log_details)
                     VALUES (?, 'provider_cache_sync', 'failed', 0, 0, ?, ?, ?, ?)`,
                    [providerKey, Date.now() - startTime, triggeredBy, errMsg || 'Fetch failed', JSON.stringify({ providerKey, apiCallsMade, cachePreserved: true })]
                ).catch(() => { });

                // Preserve existing cached rows and DO NOT update last_successful_sync_at
                return {
                    provider: providerKey,
                    status: 'failed',
                    error: errMsg || 'Upstream provider fetch failed',
                    cachePreserved: true,
                    apiCallsMade
                };
            }

            const normalizedPairs = rawItems.map((raw) => ({
                raw,
                norm: providerKey === 'brabble'
                    ? oppSvc.normalizeBrabbleListing(raw, res.refreshedAt)
                    : oppSvc.normalizeApishItem(raw)
            }));

            const { isPastGracePeriod } = require('./opportunity_discovery_service');
            const nowIso = toIsoUtc(nowMs);
            const nextEligibleIso = toIsoUtc(nowMs + getRefreshWindowMs());

            for (const pair of normalizedPairs) {
                if (!pair.norm || !pair.norm.title) continue;
                if (pair.norm.registration_deadline && isPastGracePeriod(pair.norm.registration_deadline, nowMs)) {
                    continue;
                }
                await this._upsertCacheRecord(providerKey, pair.raw, pair.norm, nextEligibleIso);
            }

            // Mark recently expired cache items (within 48h grace period) as inactive while retaining them until cleanup
            await run(
                `UPDATE hackathons_competitions_cache
                 SET is_active = (1 = 0)
                 WHERE source_api_name = ? AND registration_deadline IS NOT NULL AND registration_deadline <= ?`,
                [providerKey, nowIso]
            );

            const recCounts = await this._reconcileNormalizedItems(normalizedPairs.map((p) => p.norm), { nowMs });
            const totalCachedRow = await get(
                'SELECT COUNT(*) as c FROM hackathons_competitions_cache WHERE source_api_name = ? AND CAST(is_active AS INTEGER) = 1',
                [providerKey]
            );
            const expiredCachedRow = await get(
                'SELECT COUNT(*) as c FROM hackathons_competitions_cache WHERE source_api_name = ? AND CAST(is_active AS INTEGER) = 0',
                [providerKey]
            );

            await run(
                `UPDATE provider_sync_state
                 SET last_successful_sync_at = ?,
                     next_eligible_sync_at = ?,
                     last_result = 'success',
                     last_error = NULL,
                     total_api_requests = COALESCE(total_api_requests, 0) + ?,
                     consecutive_failures = 0,
                     retry_after_at = NULL,
                     total_cached_records = ?,
                     last_new_count = ?,
                     last_updated_count = ?,
                     last_expired_count = ?,
                     updated_at = CURRENT_TIMESTAMP
                 WHERE provider_key = ?`,
                [
                    nowIso,
                    nextEligibleIso,
                    apiCallsMade,
                    totalCachedRow?.c || 0,
                    recCounts.savedNew,
                    recCounts.updatedCount,
                    expiredCachedRow?.c || 0,
                    providerKey
                ]
            );

            const durationMs = Date.now() - startTime;
            await run(
                `INSERT INTO source_sync_logs
                 (source_key, sync_type, status, items_discovered, items_updated, duration_ms, triggered_by, log_details)
                 VALUES (?, 'provider_cache_sync', 'success', ?, ?, ?, ?, ?)`,
                [
                    providerKey,
                    recCounts.savedNew,
                    recCounts.updatedCount,
                    durationMs,
                    triggeredBy,
                    JSON.stringify({
                        providerKey,
                        fetched: rawItems.length,
                        savedNew: recCounts.savedNew,
                        updatedCount: recCounts.updatedCount,
                        apiCallsMade,
                        nextEligibleSyncAt: nextEligibleIso
                    })
                ]
            ).catch(() => { });

            return {
                provider: providerKey,
                status: 'success',
                fetched: rawItems.length,
                savedNew: recCounts.savedNew,
                updatedCount: recCounts.updatedCount,
                lastSuccessfulSyncAt: nowIso,
                nextEligibleSyncAt: nextEligibleIso,
                apiCallsMade
            };
        } finally {
            await this.releaseProviderLock(providerKey, lockOwner);
        }
    }

    /**
     * Permanently delete competition/hackathon records whose registration deadline
     * has passed by strictly more than 48 hours:
     *   Current UTC time > Registration Deadline UTC + 48 hours
     * Preserves records with missing or malformed deadlines (flags them for admin review).
     */
    async cleanupExpiredOpportunities({ nowMs = Date.now(), syncRunId = null } = {}) {
        const { parseDeadlineUtcMs, isPastGracePeriod } = require('./opportunity_discovery_service');
        const stats = {
            deletedCount: 0,
            deletedFromOpportunities: 0,
            deletedFromCache: 0,
            deletedFromHackathons: 0,
            missingDeadlineCount: 0,
            invalidDeadlineCount: 0,
            cleanupErrors: []
        };

        try {
            // 1. Inspect opportunities table
            const oppRows = await all('SELECT id, title, source_platform, registration_deadline, data_quality_flag FROM opportunities');
            const expiredOppIds = [];

            for (const row of oppRows) {
                if (!row.registration_deadline || !String(row.registration_deadline).trim()) {
                    stats.missingDeadlineCount++;
                    if (row.data_quality_flag !== 'missing_deadline') {
                        await run("UPDATE opportunities SET data_quality_flag = 'missing_deadline' WHERE id = ?", [row.id]);
                    }
                    continue;
                }

                const deadlineMs = parseDeadlineUtcMs(row.registration_deadline);
                if (deadlineMs === null) {
                    stats.invalidDeadlineCount++;
                    if (row.data_quality_flag !== 'invalid_deadline') {
                        await run("UPDATE opportunities SET data_quality_flag = 'invalid_deadline' WHERE id = ?", [row.id]);
                    }
                    continue;
                }

                if (isPastGracePeriod(row.registration_deadline, nowMs, EXPIRY_GRACE_PERIOD_HOURS)) {
                    const graceExpiredIso = toIsoUtc(deadlineMs + EXPIRY_GRACE_PERIOD_MS);
                    await run(
                        `INSERT INTO opportunity_expiry_audit_logs
                         (record_id, source_table, title, provider, registration_deadline, grace_period_expired_at, sync_run_id, reason)
                         VALUES (?, 'opportunities', ?, ?, ?, ?, ?, 'deadline_passed_48h')`,
                        [String(row.id), row.title || 'Untitled', row.source_platform || 'unknown', String(row.registration_deadline), graceExpiredIso, syncRunId]
                    );
                    expiredOppIds.push(row.id);
                }
            }

            if (expiredOppIds.length > 0) {
                const placeholders = expiredOppIds.map(() => '?').join(', ');
                await run(`DELETE FROM saved_opportunities WHERE opportunity_id IN (${placeholders})`, expiredOppIds).catch(() => { });
                const delRes = await run(`DELETE FROM opportunities WHERE id IN (${placeholders})`, expiredOppIds);
                stats.deletedFromOpportunities = delRes?.changes || expiredOppIds.length;
            }

            // 2. Inspect hackathons_competitions_cache table
            const cacheRows = await all('SELECT id, name, source_api_name, registration_deadline FROM hackathons_competitions_cache');
            const expiredCacheIds = [];

            for (const row of cacheRows) {
                const deadlineMs = parseDeadlineUtcMs(row.registration_deadline);
                if (deadlineMs === null) continue;
                if (isPastGracePeriod(row.registration_deadline, nowMs, EXPIRY_GRACE_PERIOD_HOURS)) {
                    const graceExpiredIso = toIsoUtc(deadlineMs + EXPIRY_GRACE_PERIOD_MS);
                    await run(
                        `INSERT INTO opportunity_expiry_audit_logs
                         (record_id, source_table, title, provider, registration_deadline, grace_period_expired_at, sync_run_id, reason)
                         VALUES (?, 'hackathons_competitions_cache', ?, ?, ?, ?, ?, 'deadline_passed_48h')`,
                        [String(row.id), row.name || 'Untitled', row.source_api_name || 'unknown', String(row.registration_deadline), graceExpiredIso, syncRunId]
                    );
                    expiredCacheIds.push(row.id);
                }
            }

            if (expiredCacheIds.length > 0) {
                const placeholders = expiredCacheIds.map(() => '?').join(', ');
                const delRes = await run(`DELETE FROM hackathons_competitions_cache WHERE id IN (${placeholders})`, expiredCacheIds);
                stats.deletedFromCache = delRes?.changes || expiredCacheIds.length;
            }

            // 3. Inspect legacy hackathons table
            const hackRows = await all('SELECT id, title, registration_deadline FROM hackathons');
            const expiredHackIds = [];

            for (const row of hackRows) {
                const deadlineMs = parseDeadlineUtcMs(row.registration_deadline);
                if (deadlineMs === null) continue;
                if (isPastGracePeriod(row.registration_deadline, nowMs, EXPIRY_GRACE_PERIOD_HOURS)) {
                    const graceExpiredIso = toIsoUtc(deadlineMs + EXPIRY_GRACE_PERIOD_MS);
                    await run(
                        `INSERT INTO opportunity_expiry_audit_logs
                         (record_id, source_table, title, provider, registration_deadline, grace_period_expired_at, sync_run_id, reason)
                         VALUES (?, 'hackathons', ?, 'hackathons', ?, ?, ?, 'deadline_passed_48h')`,
                        [String(row.id), row.title || 'Untitled', String(row.registration_deadline), graceExpiredIso, syncRunId]
                    );
                    expiredHackIds.push(row.id);
                }
            }

            if (expiredHackIds.length > 0) {
                const placeholders = expiredHackIds.map(() => '?').join(', ');
                const delRes = await run(`DELETE FROM hackathons WHERE id IN (${placeholders})`, expiredHackIds);
                stats.deletedFromHackathons = delRes?.changes || expiredHackIds.length;
            }

            stats.deletedCount = stats.deletedFromOpportunities + stats.deletedFromCache + stats.deletedFromHackathons;
        } catch (err) {
            stats.cleanupErrors.push(err.message);
            console.error('[cleanupExpiredOpportunities Error]', err.message);
        }

        return stats;
    }

    /**
     * Sync all configured providers (Brabble.ai + API.sh) independently,
     * then run the 48-hour expiry cleanup cycle under a distributed DB lock.
     */
    async syncAllProviders({ triggeredBy = 'scheduled_cron', force = false, nowMs = Date.now() } = {}) {
        const start = Date.now();
        const startedAt = toIsoUtc(start);
        const syncRunId = `sync_${start}_${crypto.randomBytes(4).toString('hex')}`;
        const locked = await this.acquireProviderLock('global_6h_sync', syncRunId, 10 * 60 * 1000);
        if (!locked) {
            return {
                status: 'already_running',
                skipped: true,
                message: 'A 6-hour synchronization cycle is already in progress.'
            };
        }

        try {
            const [brabbleRes, apishRes] = await Promise.all([
                this.syncProvider('brabble', { triggeredBy, force }),
                this.syncProvider('apish', { triggeredBy, force })
            ]);

            // Optionally refresh unstop_public fallback only when both paid providers had zero fresh items or when forced
            let unstopPubResult = null;
            if (force || (brabbleRes.status === 'unconfigured' && apishRes.status === 'unconfigured')) {
                try {
                    const oppSvc = this._getDiscovery();
                    const { isPastGracePeriod } = require('./opportunity_discovery_service');
                    const pub = await oppSvc.fetchUnstopPublicOpportunities(15);
                    const norms = (pub.items || [])
                        .map((i) => oppSvc.normalizeUnstopPublicItem(i))
                        .filter((n) => n && n.title && !(n.registration_deadline && isPastGracePeriod(n.registration_deadline, nowMs)));
                    if (norms.length) {
                        const nextExp = toIsoUtc(nowMs + getRefreshWindowMs());
                        for (let idx = 0; idx < norms.length; idx++) {
                            await this._upsertCacheRecord('unstop_public', pub.items[idx] || norms[idx], norms[idx], nextExp);
                        }
                        unstopPubResult = await this._reconcileNormalizedItems(norms, { nowMs });
                    }
                } catch (_) { }
            }

            // Run 48-hour permanent expiry cleanup during every 6-hour sync cycle
            const cleanupStats = await this.cleanupExpiredOpportunities({ nowMs, syncRunId });

            const totalFetched = (brabbleRes.fetched || 0) + (apishRes.fetched || 0);
            const totalNew = (brabbleRes.savedNew || 0) + (apishRes.savedNew || 0) + (unstopPubResult?.savedNew || 0);
            const totalUpdated = (brabbleRes.updatedCount || 0) + (apishRes.updatedCount || 0) + (unstopPubResult?.updatedCount || 0);
            const apiCallsMade = (brabbleRes.apiCallsMade || 0) + (apishRes.apiCallsMade || 0);
            const completedAt = toIsoUtc();

            const summary = {
                syncRunId,
                startedAt,
                completedAt,
                brabble: brabbleRes,
                apish: apishRes,
                brabble_discovered: brabbleRes.fetched || 0,
                apish_discovered: apishRes.fetched || 0,
                total_fetched: totalFetched,
                total_saved_new: totalNew,
                total_reconciled_updated: totalUpdated,
                duplicates_skipped: unstopPubResult?.duplicatesSkipped || 0,
                expired_skipped_reinsert: unstopPubResult?.expiredSkippedCount || 0,
                deleted_expired_count: cleanupStats.deletedCount,
                deleted_breakdown: {
                    opportunities: cleanupStats.deletedFromOpportunities,
                    cache: cleanupStats.deletedFromCache,
                    hackathons: cleanupStats.deletedFromHackathons
                },
                missing_deadline_flagged: cleanupStats.missingDeadlineCount,
                invalid_deadline_flagged: cleanupStats.invalidDeadlineCount,
                cleanup_errors: cleanupStats.cleanupErrors,
                api_calls_made: apiCallsMade,
                errors: [brabbleRes.error, apishRes.error, ...cleanupStats.cleanupErrors].filter(Boolean)
            };

            const overallStatus = summary.errors.length > 0 && totalNew === 0 && totalUpdated === 0
                ? 'partial_error'
                : 'success';

            await run(
                `UPDATE provider_sync_state
                 SET last_successful_sync_at = ?,
                     next_eligible_sync_at = ?,
                     last_result = ?,
                     last_new_count = ?,
                     last_updated_count = ?,
                     last_expired_count = ?,
                     updated_at = CURRENT_TIMESTAMP
                 WHERE provider_key = 'global_6h_sync'`,
                [
                    completedAt,
                    toIsoUtc(Date.now() + getRefreshWindowMs()),
                    overallStatus,
                    totalNew,
                    totalUpdated,
                    cleanupStats.deletedCount
                ]
            ).catch(() => { });

            await run(
                `INSERT INTO source_sync_logs
                 (source_key, sync_type, status, items_discovered, items_updated, duration_ms, triggered_by, log_details)
                 VALUES ('multi_platform_discovery', 'opportunity_sync', ?, ?, ?, ?, ?, ?)`,
                [
                    overallStatus,
                    totalNew,
                    totalUpdated,
                    Date.now() - start,
                    triggeredBy,
                    JSON.stringify(summary)
                ]
            ).catch(() => { });

            return {
                status: 'completed',
                syncRunId,
                started_at: startedAt,
                completed_at: completedAt,
                duration_ms: Date.now() - start,
                last_synced_at: completedAt,
                summary
            };
        } finally {
            await this.releaseProviderLock('global_6h_sync', syncRunId).catch(() => { });
        }
    }

    async triggerScheduledSyncIfDue(triggeredBy = 'scheduled_cron') {
        await this.ensureProviderStateRows();
        const states = await all("SELECT * FROM provider_sync_state WHERE provider_key IN ('brabble', 'apish')");
        const nowMs = Date.now();
        const dueProviders = states.filter(
            (s) => this.isProviderDueForSync(s, nowMs) && !this.isInFailureCooldown(s, nowMs)
        );
        if (dueProviders.length === 0) {
            return { status: 'all_fresh', triggered: false, apiCallsMade: 0 };
        }
        return await this.syncAllProviders({ triggeredBy, force: false });
    }

    /**
     * Read directly from persistent DB cache — zero external API calls on page reloads!
     * Synchronization is strictly owned by the 6-hour backend scheduler / cron job.
     */
    async checkAndServeCacheMetadata() {
        const [countRow, existingStates] = await Promise.all([
            get('SELECT COUNT(*) as count FROM opportunities'),
            all("SELECT * FROM provider_sync_state WHERE provider_key IN ('brabble', 'apish')")
        ]);

        const states = existingStates || [];
        const nowMs = Date.now();
        const staleProviders = states.filter(
            (s) => this.isProviderDueForSync(s, nowMs) && !this.isInFailureCooldown(s, nowMs) && !s.lock_owner
        );

        return {
            cachedCount: Number(countRow?.count || 0),
            staleProviders: staleProviders.map((s) => s.provider_key),
            providerStates: states
        };
    }

    async getCachedProviderRecords(providerKey, limit = 40) {
        const rows = await all(
            `SELECT * FROM hackathons_competitions_cache
             WHERE source_api_name = ? AND (is_active IS NULL OR CAST(is_active AS INTEGER) = 1)
             ORDER BY last_updated_at DESC LIMIT ?`,
            [providerKey, Math.min(200, Math.max(1, parseInt(limit, 10) || 40))]
        );
        return rows.map((r) => {
            try { return JSON.parse(r.raw_response_json); } catch (_) { return r; }
        });
    }

    async getProvidersStatus() {
        await this.ensureProviderStateRows();
        const [states, globalState, cacheBreakdown, logs, expiryDeletions, flaggedRow] = await Promise.all([
            all("SELECT * FROM provider_sync_state WHERE provider_key IN ('brabble', 'apish') ORDER BY provider_key ASC"),
            get("SELECT * FROM provider_sync_state WHERE provider_key = 'global_6h_sync'"),
            all('SELECT source_api_name, COUNT(*) as total, SUM(CASE WHEN CAST(is_active AS INTEGER) = 1 THEN 1 ELSE 0 END) as active_count FROM hackathons_competitions_cache GROUP BY source_api_name'),
            all("SELECT * FROM source_sync_logs WHERE source_key IN ('brabble', 'apish', 'multi_platform_discovery') ORDER BY id DESC LIMIT 15"),
            all('SELECT * FROM opportunity_expiry_audit_logs ORDER BY id DESC LIMIT 25'),
            get('SELECT COUNT(*) as c FROM opportunities WHERE data_quality_flag IS NOT NULL')
        ]);

        const nowMs = Date.now();
        const cacheMap = {};
        cacheBreakdown.forEach((b) => {
            cacheMap[b.source_api_name] = { total: b.total || 0, active: b.active_count || 0 };
        });

        const providers = states.map((s) => {
            const configured = s.provider_key === 'brabble'
                ? Boolean(config.brabble.apiKey)
                : Boolean(config.apish.apiKey);
            const isDue = this.isProviderDueForSync(s, nowMs);
            const isLocked = Boolean(s.lock_owner && s.lock_expires_at && parseUtcMs(s.lock_expires_at) > nowMs);

            return {
                providerKey: s.provider_key,
                displayName: s.display_name,
                configured,
                connectionStatus: !configured
                    ? 'not_configured'
                    : (s.last_result === 'failed' ? 'degraded' : 'connected'),
                lastSuccessfulSyncAt: s.last_successful_sync_at || null,
                nextEligibleSyncAt: s.next_eligible_sync_at || null,
                lastAttemptAt: s.last_attempt_at || null,
                lastResult: s.last_result || 'never_run',
                lastError: s.last_error || null,
                totalApiRequests: s.total_api_requests || 0,
                failedAttempts: s.failed_attempts || 0,
                consecutiveFailures: s.consecutive_failures || 0,
                totalCachedRecords: cacheMap[s.provider_key]?.total || s.total_cached_records || 0,
                activeCachedRecords: cacheMap[s.provider_key]?.active || 0,
                lastNewCount: s.last_new_count || 0,
                lastUpdatedCount: s.last_updated_count || 0,
                lastExpiredCount: s.last_expired_count || 0,
                isDueForSync: isDue,
                isLocked
            };
        });

        return {
            refreshIntervalHours: Number(config.syncIntervalHours) || DEFAULT_REFRESH_HOURS,
            gracePeriodHours: EXPIRY_GRACE_PERIOD_HOURS,
            lastGlobalSyncAt: globalState?.last_successful_sync_at || null,
            nextScheduledSyncAt: globalState?.next_eligible_sync_at || null,
            flaggedDeadlinesCount: Number(flaggedRow?.c || 0),
            providers,
            recentLogs: logs || [],
            recentExpiryDeletions: expiryDeletions || []
        };
    }
}

module.exports = new HackathonsCacheService();
module.exports.parseUtcMs = parseUtcMs;
module.exports.toIsoUtc = toIsoUtc;
module.exports.getRefreshWindowMs = getRefreshWindowMs;
module.exports.EXPIRY_GRACE_PERIOD_HOURS = EXPIRY_GRACE_PERIOD_HOURS;
module.exports.EXPIRY_GRACE_PERIOD_MS = EXPIRY_GRACE_PERIOD_MS;
