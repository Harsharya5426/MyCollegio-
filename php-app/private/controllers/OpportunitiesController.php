<?php
declare(strict_types=1);

/**
 * Opportunities / Hackathons / Competitions Controller (DB-cached reads only).
 */
final class OpportunitiesController
{
    public static function list(array $query, string $defaultType = ''): mixed
    {
        $search = trim((string)($query['search'] ?? $query['q'] ?? ''));
        $type = trim((string)($query['opportunity_type'] ?? $defaultType));
        $limit = min(100, max(1, (int)($query['limit'] ?? 30)));
        $page = max(1, (int)($query['page'] ?? 1));
        $offset = ($page - 1) * $limit;

        $where = ['(is_active IS NULL OR is_active = 1)'];
        $params = [];
        if ($type !== '' && strtoupper($type) !== 'ALL') {
            $where[] = 'opportunity_type = ?';
            $params[] = $type;
        }
        if ($search !== '') {
            $where[] = '(title LIKE ? OR organizer LIKE ?)';
            $params[] = "%{$search}%";
            $params[] = "%{$search}%";
        }

        $sql = 'SELECT * FROM opportunities WHERE ' . implode(' AND ', $where) . " ORDER BY id DESC LIMIT {$limit} OFFSET {$offset}";
        $rows = Database::all($sql, $params);
        return Response::json(['success' => true, 'opportunities' => $rows, 'hackathons' => $rows, 'page' => $page]);
    }
}
