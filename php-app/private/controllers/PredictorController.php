<?php
declare(strict_types=1);

/**
 * College Predictor, Historical Cutoffs, Comparison & Authenticated Shortlist Controller (PHP 8.2).
 */
final class PredictorController
{
    private static function resolveExamFilter(?string $examRaw, ?string $authorityCode): ?array
    {
        $raw = strtolower(trim((string)$examRaw));
        if ($raw === '' || $raw === 'all') {
            if ($authorityCode === 'MCC' || str_starts_with((string)$authorityCode, 'DGME')) {
                return ['NEET_UG', 'NEET_PG'];
            }
            if ($authorityCode === 'DU_CSAS' || $authorityCode === 'BHU_CAP') {
                return ['CUET_UG'];
            }
            return null;
        }
        if (str_contains($raw, 'neet-pg') || str_contains($raw, 'neet pg') || $raw === 'neet_pg') {
            return ['NEET_PG'];
        }
        if (str_contains($raw, 'neet')) {
            return ['NEET_UG'];
        }
        if (str_contains($raw, 'cuet')) {
            return ['CUET_UG'];
        }
        if (str_contains($raw, 'adv')) {
            return ['JEE_ADV'];
        }
        if (str_contains($raw, 'jee') || str_contains($raw, 'uptac') || str_contains($raw, 'jac')) {
            return ['JEE_MAIN'];
        }
        return null;
    }

    public static function advancedPredict(array $body, array $authContext): mixed
    {
        $exam = Security::sanitizeText($body['exam'] ?? 'JEE Main', 40) ?: 'JEE Main';
        $authority = Security::sanitizeText($body['authority'] ?? '', 40);
        $category = Security::sanitizeText($body['category'] ?? 'OPEN', 30) ?: 'OPEN';
        $gender = Security::sanitizeText($body['gender'] ?? 'Gender-Neutral', 40) ?: 'Gender-Neutral';
        $homeState = Security::sanitizeText($body['home_state'] ?? 'Uttar Pradesh', 60) ?: 'Uttar Pradesh';
        $prefState = Security::sanitizeText($body['preferred_state'] ?? '', 60);
        $prefCollegeType = Security::sanitizeText($body['college_type'] ?? '', 60);
        $quota = Security::sanitizeText($body['quota'] ?? '', 40);
        $prefCollege = Security::sanitizeText($body['preferred_college'] ?? '', 120);
        $rank = isset($body['rank']) && $body['rank'] !== '' ? (int)$body['rank'] : 0;
        $score = isset($body['score']) && $body['score'] !== '' ? (float)$body['score'] : null;
        $percentile = isset($body['percentile']) && $body['percentile'] !== '' ? (float)$body['percentile'] : null;
        $round = isset($body['round']) && $body['round'] !== '' && $body['round'] !== 'all' ? (int)$body['round'] : null;
        $yearRaw = $body['academic_year'] ?? null;
        $year = ($yearRaw === 'all') ? null : ($yearRaw !== null && $yearRaw !== '' ? (int)$yearRaw : null);

        $isScoreMode = $rank <= 0 && $score !== null;
        if (!$isScoreMode && $percentile === null && ($rank <= 0 || $rank > 2500000)) {
            return Response::error('Please enter a valid positive rank between 1 and 2,500,000.', 400);
        }
        if ($percentile !== null && ($percentile < 0 || $percentile > 100)) {
            return Response::error('Percentile must be a numeric value between 0 and 100.', 400);
        }

        $effectiveRank = $rank > 0 ? $rank : ($percentile !== null ? max(1, (int)round((100.0 - $percentile) * 12000)) : 0);

        $branchesArr = is_array($body['branches'] ?? null) ? $body['branches'] : [];
        try {
            Database::run(
                'INSERT INTO student_predictions (student_email, exam, rank, category, gender, home_state, quota, preferred_branch) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
                [
                    $authContext['user']['email'] ?? null,
                    $exam,
                    $effectiveRank > 0 ? $effectiveRank : (int)round($score ?? 0),
                    $category,
                    $gender,
                    $homeState,
                    $quota !== '' ? $quota : 'all',
                    count($branchesArr) > 0 ? implode(',', $branchesArr) : 'all',
                ]
            );
        } catch (Throwable) {
            // student_predictions table may be absent in minimal test fixtures
        }

        $where = ["(c.status IS NULL OR c.status = 'published')"];
        $params = [];
        if (strtoupper($category) !== 'ALL') {
            $where[] = "(c.category = ? OR c.category = 'OPEN')";
            $params[] = $category;
        }
        $examCodes = self::resolveExamFilter($exam, $authority);
        if ($examCodes !== null && count($examCodes) > 0) {
            $ph = implode(',', array_fill(0, count($examCodes), '?'));
            $where[] = "c.exam_code IN ({$ph})";
            foreach ($examCodes as $ec) {
                $params[] = $ec;
            }
        }
        if ($authority !== '' && strtolower($authority) !== 'all') {
            $where[] = 'c.authority_code = ?';
            $params[] = $authority;
        }
        if ($round !== null) {
            $where[] = 'c.round_number = ?';
            $params[] = $round;
        }
        if ($year !== null) {
            $where[] = 'c.academic_year = ?';
            $params[] = $year;
        }
        if ($quota !== '' && strtolower($quota) !== 'all') {
            $where[] = 'c.quota = ?';
            $params[] = $quota;
        }
        if ($prefState !== '' && strtolower($prefState) !== 'all') {
            $where[] = 'LOWER(c.state) = LOWER(?)';
            $params[] = $prefState;
        }
        if ($prefCollegeType !== '' && strtolower($prefCollegeType) !== 'all') {
            $where[] = 'LOWER(c.college_type) = LOWER(?)';
            $params[] = $prefCollegeType;
        }
        if ($prefCollege !== '') {
            $where[] = 'LOWER(c.college_name) LIKE LOWER(?)';
            $params[] = "%{$prefCollege}%";
        }

        $sql = 'SELECT c.* FROM cutoff_records c WHERE ' . implode(' AND ', $where) . ' ORDER BY c.closing_rank ASC LIMIT 250';
        $rows = Database::all($sql, $params);

        $safe = [];
        $target = [];
        $low = [];
        $reach = [];
        $flat = [];

        foreach ($rows as $r) {
            $closing = (int)($r['closing_rank'] ?? 0);
            if ($closing <= 0 || $effectiveRank <= 0) {
                continue;
            }
            $ratio = $effectiveRank / $closing;
            if ($ratio <= 0.85) {
                $r['chance'] = 'high';
                $r['chance_tier'] = 'Safe';
                $r['tier'] = 'Safe Options';
                $safe[] = $r;
            } elseif ($ratio <= 1.10) {
                $r['chance'] = 'moderate';
                $r['chance_tier'] = 'Moderate';
                $r['tier'] = 'Target Options';
                $target[] = $r;
            } elseif ($ratio <= 1.25) {
                $r['chance'] = 'low';
                $r['chance_tier'] = 'Ambitious';
                $r['tier'] = 'Reach Options';
                $low[] = $r;
            } elseif ($ratio <= 1.35) {
                $r['chance'] = 'reach';
                $r['chance_tier'] = 'Reach';
                $r['tier'] = 'Reach Options';
                $reach[] = $r;
            } else {
                continue;
            }
            $r['rank_delta'] = $closing - $effectiveRank;
            $flat[] = $r;
        }

        $reachCombined = array_merge($low, $reach);
        return Response::json([
            'success' => true,
            'exam' => $exam,
            'effectiveRank' => $effectiveRank,
            'homeState' => $homeState,
            'count' => count($flat),
            'predictions' => array_slice($flat, 0, 80),
            'disclaimer' => 'Historical cutoffs are statistical reference indicators from past counselling rounds and do not guarantee future admission.',
            'missingDataNotice' => count($flat) === 0 ? 'Insufficient historical data for a reliable prediction. Try widening branch, quota, or year filters.' : null,
            'summary' => [
                'exam' => $exam,
                'studentRank' => $effectiveRank,
                'studentScore' => $score,
                'category' => $category,
                'homeState' => $homeState,
                'totalMatches' => count($flat),
                'safeCount' => count($safe),
                'targetCount' => count($target),
                'ambitiousCount' => count($reachCombined),
            ],
            'results' => [
                'safe' => array_slice($safe, 0, 30),
                'target' => array_slice($target, 0, 30),
                'reach' => array_slice($reachCombined, 0, 40),
                'moderate' => array_slice($target, 0, 30),
                'ambitious' => array_slice($reachCombined, 0, 40),
                'highChances' => array_slice($safe, 0, 30),
                'moderateChances' => array_slice($target, 0, 30),
                'lowChances' => array_slice($low, 0, 30),
                'reachOptions' => array_slice($reach, 0, 20),
            ],
        ]);
    }

    public static function legacyPredict(array $body): mixed
    {
        $exam = Security::sanitizeText($body['exam'] ?? '', 60);
        $rank = isset($body['rank']) ? (int)$body['rank'] : 0;
        $category = Security::sanitizeText($body['category'] ?? '', 40);
        $state = Security::sanitizeText($body['state'] ?? '', 80);
        $branch = Security::sanitizeText($body['branch'] ?? '', 120);

        Database::run(
            'INSERT INTO predictions (exam, rank, category, state, branch) VALUES (?, ?, ?, ?, ?)',
            [$exam, $rank, $category, $state, $branch]
        );
        $rows = Database::all("SELECT * FROM colleges WHERE state = ? OR state = 'Uttar Pradesh'", [$state]);
        return Response::json(['colleges' => $rows]);
    }

    public static function history(array $query): mixed
    {
        $collegeName = trim((string)($query['college_name'] ?? ''));
        if ($collegeName === '') {
            return Response::error('college_name query parameter is required.', 400);
        }
        $sql = "SELECT academic_year, authority_code, exam_code, exam_type, branch_code, branch_name, category, gender_pool, quota, round_number, round_name, opening_rank, closing_rank, opening_score, closing_score, closing_percentile, data_source, source_attribution, source_url FROM cutoff_records WHERE LOWER(college_name) LIKE LOWER(?) AND (status IS NULL OR status = 'published')";
        $params = ["%{$collegeName}%"];

        foreach (['branch_code', 'category', 'quota', 'exam_code'] as $f) {
            if (!empty($query[$f]) && $query[$f] !== 'all') {
                $sql .= " AND {$f} = ?";
                $params[] = (string)$query[$f];
            }
        }
        $sql .= ' ORDER BY academic_year DESC, round_number ASC, closing_rank ASC LIMIT 60';

        $history = Database::all($sql, $params);
        $fees = null;
        $rankings = null;
        try {
            $fees = Database::get('SELECT * FROM college_fees WHERE LOWER(college_name) LIKE LOWER(?) LIMIT 1', ["%{$collegeName}%"]);
            $rankings = Database::get('SELECT * FROM college_rankings WHERE LOWER(college_name) LIKE LOWER(?) ORDER BY academic_year DESC LIMIT 1', ["%{$collegeName}%"]);
        } catch (Throwable) {
            // optional tables in minimal fixtures
        }

        return Response::json([
            'success' => true,
            'college_name' => $collegeName,
            'count' => count($history),
            'history' => $history,
            'fees' => $fees,
            'rankings' => $rankings,
            'disclaimer' => 'Historical cutoffs are reference indicators published from past counselling rounds and do not guarantee future allotment.',
        ]);
    }

    public static function compare(array $query): mixed
    {
        $names = array_values(array_filter(array_map('trim', explode(',', (string)($query['names'] ?? '')))));
        if (count($names) === 0) {
            return Response::json(['success' => true, 'colleges' => [], 'cutoffs' => []]);
        }
        $ph = implode(',', array_fill(0, count($names), '?'));
        $colleges = Database::all("SELECT * FROM colleges WHERE name IN ({$ph}) OR short_name IN ({$ph})", array_merge($names, $names));
        $cutoffs = Database::all(
            "SELECT college_name, branch_name, category, quota, academic_year, round_name, opening_rank, closing_rank FROM cutoff_records WHERE college_name IN ({$ph}) ORDER BY academic_year DESC, closing_rank ASC LIMIT 50",
            $names
        );
        return Response::json(['success' => true, 'colleges' => $colleges, 'cutoffs' => $cutoffs]);
    }

    public static function allColleges(): mixed
    {
        $rows = Database::all('SELECT * FROM colleges ORDER BY nirf_rank ASC, name ASC');
        return Response::json(['success' => true, 'colleges' => $rows]);
    }

    public static function authorities(): mixed
    {
        $rows = Database::all('SELECT * FROM counselling_authorities WHERE is_active = 1');
        return Response::json(['success' => true, 'authorities' => $rows]);
    }

    public static function branches(): mixed
    {
        $rows = Database::all('SELECT * FROM branches ORDER BY name ASC');
        return Response::json(['success' => true, 'branches' => $rows]);
    }

    public static function getSaved(array $authContext, array $query): mixed
    {
        $user = AuthMiddleware::requireAuth($authContext['user']);
        $isAdmin = in_array($user['role'] ?? '', ['admin', 'super_admin'], true);
        $targetEmail = (!$isAdmin || empty($query['email'])) ? $user['email'] : (string)$query['email'];
        $rows = Database::all('SELECT * FROM saved_colleges WHERE student_email = ? ORDER BY id DESC', [$targetEmail]);
        return Response::json(['success' => true, 'saved' => $rows]);
    }

    public static function saveCollege(array $authContext, array $body): mixed
    {
        $user = AuthMiddleware::requireAuth($authContext['user']);
        $collegeName = Security::sanitizeText($body['college_name'] ?? '', 200);
        $branchName = Security::sanitizeText($body['branch_name'] ?? '', 200);
        $chanceLevel = Security::sanitizeText($body['chance_level'] ?? 'high', 30);
        $notes = Security::sanitizeText($body['notes'] ?? '', 500);
        $requestedEmail = isset($body['student_email']) ? strtolower(trim((string)$body['student_email'])) : '';

        if ($collegeName === '' || $branchName === '') {
            return Response::error('College and Branch are required.', 400);
        }
        $isAdmin = in_array($user['role'] ?? '', ['admin', 'super_admin'], true);
        if ($requestedEmail !== '' && $requestedEmail !== $user['email'] && !$isAdmin) {
            return Response::error('Forbidden: Cannot modify another user shortlist.', 403);
        }
        $owner = ($isAdmin && $requestedEmail !== '') ? $requestedEmail : $user['email'];
        $res = Database::run(
            'INSERT INTO saved_colleges (student_email, college_name, branch_name, chance_level, notes) VALUES (?, ?, ?, ?, ?)',
            [$owner, $collegeName, $branchName, $chanceLevel ?: 'high', $notes]
        );
        return Response::json(['success' => true, 'id' => $res['lastID'], 'message' => 'Saved to shortlist!']);
    }

    public static function deleteSaved(array $authContext, int $id): mixed
    {
        $user = AuthMiddleware::requireAuth($authContext['user']);
        $existing = Database::get('SELECT student_email FROM saved_colleges WHERE id = ?', [$id]);
        if (!$existing) {
            return Response::error('Saved college entry not found.', 404);
        }
        $isAdmin = in_array($user['role'] ?? '', ['admin', 'super_admin'], true);
        if (!$isAdmin && $existing['student_email'] !== $user['email']) {
            return Response::error('Forbidden: Cannot delete another user shortlist item.', 403);
        }
        Database::run('DELETE FROM saved_colleges WHERE id = ?', [$id]);
        return Response::json(['success' => true, 'message' => 'Removed from shortlist.']);
    }
}
