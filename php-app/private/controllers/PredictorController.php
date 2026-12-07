<?php
declare(strict_types=1);

/**
 * College Predictor & Authenticated Shortlist Controller (PHP 8.2).
 */
final class PredictorController
{
    public static function advancedPredict(array $body, array $authContext): mixed
    {
        $exam = Security::sanitizeText($body['exam'] ?? 'JEE Main', 40);
        $authority = Security::sanitizeText($body['authority'] ?? '', 40);
        $category = Security::sanitizeText($body['category'] ?? 'OPEN', 30);
        $homeState = Security::sanitizeText($body['home_state'] ?? '', 60);
        $rank = isset($body['rank']) && $body['rank'] !== '' ? (int)$body['rank'] : null;
        $percentile = isset($body['percentile']) && $body['percentile'] !== '' ? (float)$body['percentile'] : null;

        if ($rank !== null && ($rank < 1 || $rank > 2500000)) {
            return Response::error('Rank must be between 1 and 2,500,000.', 400);
        }
        if ($percentile !== null && ($percentile < 0 || $percentile > 100)) {
            return Response::error('Percentile must be between 0 and 100.', 400);
        }
        if ($rank === null && $percentile === null) {
            return Response::error('Please provide a valid rank or percentile.', 400);
        }

        $effectiveRank = $rank ?? max(1, (int)round((100.0 - $percentile) * 12000));

        $where = ["(status IS NULL OR status = 'published')"];
        $params = [];
        if ($authority !== '' && strtoupper($authority) !== 'ALL') {
            $where[] = 'authority_code = ?';
            $params[] = $authority;
        }
        if ($category !== '' && strtoupper($category) !== 'ALL') {
            $where[] = 'category = ?';
            $params[] = $category;
        }

        $sql = 'SELECT * FROM cutoff_records WHERE ' . implode(' AND ', $where) . ' ORDER BY closing_rank ASC LIMIT 250';
        $rows = Database::all($sql, $params);

        $predictions = [];
        foreach ($rows as $r) {
            $closing = (int)($r['closing_rank'] ?? 0);
            if ($closing <= 0) {
                continue;
            }
            $ratio = $effectiveRank / $closing;
            if ($ratio <= 0.85) {
                $tier = 'Safe';
            } elseif ($ratio <= 1.10) {
                $tier = 'Moderate';
            } elseif ($ratio <= 1.35) {
                $tier = 'Ambitious';
            } else {
                continue;
            }
            $r['chance_tier'] = $tier;
            $r['rank_delta'] = $closing - $effectiveRank;
            $predictions[] = $r;
        }

        return Response::json([
            'success' => true,
            'exam' => $exam,
            'effectiveRank' => $effectiveRank,
            'homeState' => $homeState,
            'count' => count($predictions),
            'predictions' => array_slice($predictions, 0, 80),
            'disclaimer' => 'Historical cutoffs are indicative and do not guarantee admission.',
        ]);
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
            [$owner, $collegeName, $branchName, $chanceLevel, $notes]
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
