<?php
declare(strict_types=1);

/**
 * National & State Admissions, CMS Public, and Dream College Recommendations Controller (PHP 8.2).
 */
final class AdmissionsController
{
    public static function overview(): mixed
    {
        $exams = Database::get('SELECT COUNT(*) AS cnt FROM entrance_exams WHERE is_active = 1');
        $auths = Database::get('SELECT COUNT(*) AS cnt FROM counselling_authorities WHERE is_active = 1');
        $eng = Database::get("SELECT COUNT(*) AS cnt FROM counselling_authorities WHERE stream = 'Engineering' AND is_active = 1");
        $med = Database::get("SELECT COUNT(*) AS cnt FROM counselling_authorities WHERE stream = 'Medical' AND is_active = 1");
        $univ = Database::get('SELECT COUNT(*) AS cnt FROM university_admissions');
        $notices = Database::get('SELECT COUNT(*) AS cnt FROM counselling_notifications');
        $sched = Database::get('SELECT COUNT(*) AS cnt FROM counselling_schedules');
        $cutoffs = Database::get('SELECT COUNT(*) AS cnt FROM counselling_cutoffs');

        return Response::json([
            'success' => true,
            'stats' => [
                'totalExams' => (int)($exams['cnt'] ?? 0),
                'totalAuthorities' => (int)($auths['cnt'] ?? 0),
                'engineeringAuthorities' => (int)($eng['cnt'] ?? 0),
                'medicalAuthorities' => (int)($med['cnt'] ?? 0),
                'participatingUniversities' => (int)($univ['cnt'] ?? 0),
                'activeNotices' => (int)($notices['cnt'] ?? 0),
                'liveSchedules' => (int)($sched['cnt'] ?? 0),
                'verifiedCutoffs' => (int)($cutoffs['cnt'] ?? 0),
            ],
        ]);
    }

    public static function exams(array $query): mixed
    {
        $sql = 'SELECT * FROM entrance_exams WHERE is_active = 1';
        $params = [];
        if (!empty($query['category']) && $query['category'] !== 'all') {
            $sql .= ' AND LOWER(category) = LOWER(?)';
            $params[] = (string)$query['category'];
        }
        if (!empty($query['level']) && $query['level'] !== 'all') {
            $sql .= ' AND LOWER(level) = LOWER(?)';
            $params[] = (string)$query['level'];
        }
        if (!empty($query['search'])) {
            $term = '%' . trim((string)$query['search']) . '%';
            $sql .= ' AND (name LIKE ? OR exam_code LIKE ? OR conducting_body LIKE ?)';
            array_push($params, $term, $term, $term);
        }
        $sql .= ' ORDER BY id ASC';
        $rows = Database::all($sql, $params);
        return Response::json(['success' => true, 'count' => count($rows), 'exams' => $rows]);
    }

    public static function examDetails(string $code): mixed
    {
        $upper = strtoupper(trim($code));
        $exam = Database::get('SELECT * FROM entrance_exams WHERE exam_code = ?', [$upper]);
        if (!$exam) {
            return Response::error("Examination '{$code}' not found.", 404);
        }
        $exam['notifications'] = Database::all('SELECT * FROM exam_notifications WHERE exam_code = ? ORDER BY notice_date DESC LIMIT 10', [$exam['exam_code']]);
        $exam['schedules'] = Database::all('SELECT * FROM exam_schedules WHERE exam_code = ? ORDER BY start_date ASC', [$exam['exam_code']]);
        $exam['resultsInfo'] = Database::all('SELECT * FROM exam_results_information WHERE exam_code = ? ORDER BY academic_year DESC', [$exam['exam_code']]);
        $exam['linkedProcesses'] = Database::all(
            'SELECT cp.*, ca.name AS authority_name, ca.official_website AS authority_website FROM counselling_processes cp JOIN counselling_authorities ca ON cp.authority_code = ca.code WHERE cp.exam_codes LIKE ?',
            ['%' . $exam['exam_code'] . '%']
        );
        $exam['documents'] = Database::all('SELECT * FROM official_documents WHERE entity_code = ? ORDER BY academic_year DESC', [$exam['exam_code']]);
        return Response::json(['success' => true, 'exam' => $exam]);
    }

    public static function authorities(array $query): mixed
    {
        $sql = 'SELECT * FROM counselling_authorities WHERE is_active = 1';
        $params = [];
        if (!empty($query['stream']) && $query['stream'] !== 'all') {
            $sql .= ' AND LOWER(stream) = LOWER(?)';
            $params[] = (string)$query['stream'];
        }
        if (!empty($query['state']) && $query['state'] !== 'all') {
            $sql .= " AND (LOWER(state) = LOWER(?) OR LOWER(state) = 'central')";
            $params[] = (string)$query['state'];
        }
        if (!empty($query['level']) && $query['level'] !== 'all') {
            $sql .= ' AND LOWER(level) = LOWER(?)';
            $params[] = (string)$query['level'];
        }
        if (!empty($query['exam_code'])) {
            $sql .= ' AND exam_codes LIKE ?';
            $params[] = '%' . strtoupper((string)$query['exam_code']) . '%';
        }
        if (!empty($query['search'])) {
            $term = '%' . trim((string)$query['search']) . '%';
            $sql .= ' AND (name LIKE ? OR code LIKE ? OR state LIKE ?)';
            array_push($params, $term, $term, $term);
        }
        $sql .= ' ORDER BY level ASC, state ASC, name ASC';
        $rows = Database::all($sql, $params);
        return Response::json(['success' => true, 'count' => count($rows), 'authorities' => $rows]);
    }

    public static function authorityDetails(string $code): mixed
    {
        $upper = strtoupper(trim($code));
        $auth = Database::get('SELECT * FROM counselling_authorities WHERE code = ?', [$upper]);
        if (!$auth) {
            return Response::error("Counselling authority '{$code}' not found.", 404);
        }
        $auth['processes'] = Database::all('SELECT * FROM counselling_processes WHERE authority_code = ?', [$auth['code']]);
        $auth['institutions'] = Database::all('SELECT * FROM participating_institutions WHERE authority_code = ? ORDER BY nirf_rank ASC, institution_name ASC', [$auth['code']]);
        $auth['notices'] = Database::all('SELECT * FROM counselling_notifications WHERE authority_code = ? ORDER BY notice_date DESC LIMIT 10', [$auth['code']]);
        $auth['schedules'] = Database::all('SELECT * FROM counselling_schedules WHERE authority_code = ? ORDER BY round_number ASC, start_time ASC', [$auth['code']]);
        $auth['cutoffs'] = Database::all('SELECT * FROM counselling_cutoffs WHERE authority_code = ? ORDER BY academic_year DESC, closing_rank ASC LIMIT 25', [$auth['code']]);
        $auth['documents'] = Database::all('SELECT * FROM official_documents WHERE entity_code = ? ORDER BY academic_year DESC', [$auth['code']]);
        return Response::json(['success' => true, 'authority' => $auth]);
    }

    public static function processes(array $query): mixed
    {
        $sql = 'SELECT * FROM counselling_processes WHERE 1=1';
        $params = [];
        foreach (['stream', 'authority_code', 'quota_type'] as $k) {
            if (!empty($query[$k]) && $query[$k] !== 'all') {
                $sql .= " AND LOWER({$k}) = LOWER(?)";
                $params[] = (string)$query[$k];
            }
        }
        $rows = Database::all($sql . ' ORDER BY id ASC', $params);
        return Response::json(['success' => true, 'count' => count($rows), 'processes' => $rows]);
    }

    public static function schedules(array $query): mixed
    {
        $sql = 'SELECT * FROM counselling_schedules WHERE 1=1';
        $params = [];
        if (!empty($query['authority_code']) && $query['authority_code'] !== 'all') {
            $sql .= ' AND authority_code = ?';
            $params[] = (string)$query['authority_code'];
        }
        if (!empty($query['round_number'])) {
            $sql .= ' AND round_number = ?';
            $params[] = (int)$query['round_number'];
        }
        if (isset($query['is_revised']) && $query['is_revised'] !== '') {
            $sql .= ' AND is_revised = ?';
            $params[] = (int)!empty($query['is_revised']);
        }
        $rows = Database::all($sql . ' ORDER BY round_number ASC, start_time ASC', $params);
        return Response::json(['success' => true, 'count' => count($rows), 'schedules' => $rows]);
    }

    public static function notices(array $query): mixed
    {
        $limit = min(100, max(1, (int)($query['limit'] ?? 30)));
        $sql = 'SELECT * FROM counselling_notifications WHERE 1=1';
        $params = [];
        foreach (['authority_code', 'category', 'academic_year'] as $k) {
            if (!empty($query[$k]) && $query[$k] !== 'all') {
                $sql .= " AND {$k} = ?";
                $params[] = (string)$query[$k];
            }
        }
        $rows = Database::all($sql . " ORDER BY notice_date DESC LIMIT {$limit}", $params);
        return Response::json(['success' => true, 'count' => count($rows), 'notices' => $rows]);
    }

    public static function cutoffs(array $query): mixed
    {
        $limit = min(200, max(1, (int)($query['limit'] ?? 50)));
        $sql = 'SELECT * FROM counselling_cutoffs WHERE 1=1';
        $params = [];
        foreach (['authority_code', 'exam_code', 'academic_year', 'round_number', 'quota', 'category'] as $k) {
            if (!empty($query[$k]) && $query[$k] !== 'all') {
                $sql .= " AND {$k} = ?";
                $params[] = (string)$query[$k];
            }
        }
        if (!empty($query['institution_name'])) {
            $sql .= ' AND LOWER(institution_name) LIKE LOWER(?)';
            $params[] = '%' . trim((string)$query['institution_name']) . '%';
        }
        if (!empty($query['course_name'])) {
            $sql .= ' AND LOWER(course_name) LIKE LOWER(?)';
            $params[] = '%' . trim((string)$query['course_name']) . '%';
        }
        $rows = Database::all($sql . " ORDER BY academic_year DESC, closing_rank ASC LIMIT {$limit}", $params);
        return Response::json([
            'success' => true,
            'count' => count($rows),
            'dataIsolationNotice' => 'All India Quota and State Quota datasets are strictly segregated. Never compare AIQ ranks directly with state domicile quota ranks.',
            'cutoffs' => $rows,
        ]);
    }

    public static function universities(array $query): mixed
    {
        $sql = 'SELECT * FROM university_admissions WHERE 1=1';
        $params = [];
        foreach (['state', 'university_type', 'cuet_mode'] as $k) {
            if (!empty($query[$k]) && $query[$k] !== 'all') {
                $sql .= " AND LOWER({$k}) = LOWER(?)";
                $params[] = (string)$query[$k];
            }
        }
        if (!empty($query['search'])) {
            $term = '%' . trim((string)$query['search']) . '%';
            $sql .= ' AND (name LIKE ? OR university_code LIKE ? OR state LIKE ?)';
            array_push($params, $term, $term, $term);
        }
        $rows = Database::all($sql . ' ORDER BY university_name ASC', $params);
        return Response::json(['success' => true, 'count' => count($rows), 'universities' => $rows]);
    }

    public static function universityDetails(string $code): mixed
    {
        $upper = strtoupper(trim($code));
        $univ = Database::get('SELECT * FROM university_admissions WHERE university_code = ?', [$upper]);
        if (!$univ) {
            return Response::error("University '{$code}' not found.", 404);
        }
        $univ['documents'] = Database::all('SELECT * FROM official_documents WHERE entity_code = ? ORDER BY academic_year DESC', [$univ['university_code']]);
        return Response::json(['success' => true, 'university' => $univ]);
    }

    public static function documents(array $query): mixed
    {
        $sql = 'SELECT * FROM official_documents WHERE 1=1';
        $params = [];
        foreach (['entity_code', 'entity_type', 'academic_year'] as $k) {
            if (!empty($query[$k]) && $query[$k] !== 'all') {
                $sql .= " AND {$k} = ?";
                $params[] = (string)$query[$k];
            }
        }
        $rows = Database::all($sql . ' ORDER BY academic_year DESC, id DESC', $params);
        return Response::json(['success' => true, 'count' => count($rows), 'documents' => $rows]);
    }

    public static function guidance(): mixed
    {
        return Response::json([
            'success' => true,
            'guidance' => [
                ['stage' => 1, 'title' => 'Entrance Exam Registration & Appearance', 'description' => 'Appear for JEE Main, JEE Advanced, NEET UG, or CUET UG.'],
                ['stage' => 2, 'title' => 'Rank / Scorecard Declaration', 'description' => 'Obtain AIR/Category Rank and check official qualifying cutoff.'],
                ['stage' => 3, 'title' => 'Counselling Registration & Choice Filling', 'description' => 'Register separately on JoSAA, CSAB, MCC, State, or University portals.'],
                ['stage' => 4, 'title' => 'Seat Allotment, Document Verification & Reporting', 'description' => 'Freeze/Float/Slide options, upload documents, and pay seat acceptance fee.'],
            ],
        ]);
    }

    public static function cmsPublic(array $query): mixed
    {
        $type = trim((string)($query['type'] ?? ''));
        $sql = "SELECT id, slug, content_type, title, body, version, updated_at FROM cms_items WHERE status = 'published'";
        $params = [];
        if ($type !== '' && $type !== 'all') {
            $sql .= ' AND content_type = ?';
            $params[] = $type;
        }
        $items = Database::all($sql . ' ORDER BY id DESC', $params);
        return Response::json(['success' => true, 'items' => $items]);
    }

    public static function dreamCollegeRecommendations(array $authContext, array $query): mixed
    {
        $dreamCollege = trim((string)($query['college'] ?? $query['dream_college'] ?? ''));
        if ($dreamCollege === '' && !empty($authContext['user']['id'])) {
            $u = Database::get('SELECT target_college FROM users WHERE id = ?', [$authContext['user']['id']]);
            $dreamCollege = (string)($u['target_college'] ?? '');
        }
        $like = '%' . ($dreamCollege !== '' ? $dreamCollege : 'IIT') . '%';
        $videos = Database::all("SELECT * FROM senior_experience_videos WHERE (status = 'approved' OR status IS NULL) AND college_name LIKE ? ORDER BY id DESC LIMIT 6", [$like]);
        $reviews = Database::all('SELECT * FROM college_reviews WHERE college_name LIKE ? ORDER BY id DESC LIMIT 6', [$like]);
        $seniors = Database::all('SELECT id, name, college_name, branch, year_of_study, rating FROM seniors WHERE is_verified = 1 AND college_name LIKE ? LIMIT 6', [$like]);

        return Response::json([
            'success' => true,
            'dreamCollege' => $dreamCollege,
            'videos' => $videos,
            'reviews' => $reviews,
            'seniors' => $seniors,
        ]);
    }
}
