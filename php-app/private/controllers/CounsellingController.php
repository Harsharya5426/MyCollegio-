<?php
declare(strict_types=1);

/**
 * Seniors, Zoom Bookings, Mentor Reviews, Choice-Filling, Reporting & Notifications Controller (PHP 8.2).
 */
final class CounsellingController
{
    public static function seniorDetail(int $id): mixed
    {
        $senior = Database::get('SELECT * FROM seniors WHERE id = ?', [$id]);
        if (!$senior) {
            return Response::error('Senior not found.', 404);
        }
        $slots = Database::all(
            'SELECT * FROM senior_availability WHERE senior_id = ? AND is_booked = 0 AND available_date >= CURDATE() ORDER BY available_date ASC, start_time ASC',
            [$id]
        );
        $reviews = Database::all(
            "SELECT student_name, rating, feedback_text, is_verified_session, created_at FROM session_feedback WHERE senior_id = ? AND moderation_status = 'published' ORDER BY id DESC LIMIT 10",
            [$id]
        );
        return Response::json(['success' => true, 'senior' => $senior, 'availableSlots' => $slots, 'reviews' => $reviews]);
    }

    public static function seniorAvailability(int $id, array $query): mixed
    {
        $sql = 'SELECT * FROM senior_availability WHERE senior_id = ? AND is_booked = 0';
        $params = [$id];
        if (!empty($query['date'])) {
            $sql .= ' AND available_date = ?';
            $params[] = (string)$query['date'];
        } else {
            $sql .= ' AND available_date >= CURDATE()';
        }
        $slots = Database::all($sql . ' ORDER BY available_date ASC, start_time ASC', $params);
        return Response::json(['success' => true, 'slots' => $slots]);
    }

    public static function registerSenior(array $body): mixed
    {
        $name = Security::sanitizeText($body['name'] ?? '', 120);
        $email = strtolower(trim((string)($body['email'] ?? '')));
        $college = Security::sanitizeText($body['college_name'] ?? '', 200);
        $branch = Security::sanitizeText($body['branch'] ?? '', 120);
        if ($name === '' || !filter_var($email, FILTER_VALIDATE_EMAIL) || $college === '' || $branch === '') {
            return Response::error('Please provide all required profile fields.', 400);
        }
        if (Database::get('SELECT id FROM seniors WHERE email = ?', [$email])) {
            return Response::error('A senior profile with this email already exists.', 409);
        }
        $res = Database::run(
            "INSERT INTO seniors (name, email, phone, college_name, university, branch, year_of_study, bio, expertise, achievements, languages, session_duration, session_price, is_verified, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'pending_approval')",
            [
                $name, $email, (string)($body['phone'] ?? ''), $college, (string)($body['university'] ?? ''), $branch,
                (string)($body['year_of_study'] ?? '3rd Year'), (string)($body['bio'] ?? ''), (string)($body['expertise'] ?? 'Campus Guidance, Placements'),
                (string)($body['achievements'] ?? ''), (string)($body['languages'] ?? 'Hindi, English'),
                (int)($body['session_duration'] ?? 30), (int)($body['session_price'] ?? 99),
            ]
        );
        return Response::json(['success' => true, 'message' => 'Senior profile submitted successfully! Your account will be verified by the admin shortly.', 'seniorId' => $res['lastID']], 201);
    }

    public static function updateSenior(array $authContext, int $id, array $body): mixed
    {
        $user = AuthMiddleware::requireAuth($authContext['user']);
        $senior = Database::get('SELECT * FROM seniors WHERE id = ?', [$id]);
        if (!$senior) {
            return Response::error('Senior not found.', 404);
        }
        $isAdmin = in_array($user['role'] ?? '', ['admin', 'super_admin', 'mentorship_admin'], true);
        if (!$isAdmin && $senior['email'] !== $user['email'] && (int)$senior['user_id'] !== (int)$user['id']) {
            return Response::error('Forbidden: cannot edit another mentor profile.', 403);
        }
        Database::run(
            'UPDATE seniors SET bio = COALESCE(?, bio), expertise = COALESCE(?, expertise), achievements = COALESCE(?, achievements), languages = COALESCE(?, languages), session_duration = COALESCE(?, session_duration), session_price = COALESCE(?, session_price), phone = COALESCE(?, phone), college_name = COALESCE(?, college_name), branch = COALESCE(?, branch), year_of_study = COALESCE(?, year_of_study) WHERE id = ?',
            [
                $body['bio'] ?? null, $body['expertise'] ?? null, $body['achievements'] ?? null,
                $body['languages'] ?? null, isset($body['session_duration']) ? (int)$body['session_duration'] : null,
                isset($body['session_price']) ? (int)$body['session_price'] : null, $body['phone'] ?? null,
                $body['college_name'] ?? null, $body['branch'] ?? null, $body['year_of_study'] ?? null, $id,
            ]
        );
        return Response::json(['success' => true, 'message' => 'Mentor profile updated.']);
    }

    public static function addAvailability(array $authContext, int $id, array $body): mixed
    {
        AuthMiddleware::requireRole($authContext['user'], ['senior', 'admin', 'super_admin']);
        $date = trim((string)($body['available_date'] ?? ''));
        $start = trim((string)($body['start_time'] ?? ''));
        $end = trim((string)($body['end_time'] ?? ''));
        if ($date === '' || $start === '' || $end === '') {
            return Response::error('available_date, start_time, and end_time are required.', 400);
        }
        $res = Database::run(
            'INSERT INTO senior_availability (senior_id, available_date, start_time, end_time, slot_duration, is_booked) VALUES (?, ?, ?, ?, ?, 0)',
            [$id, $date, $start, $end, (int)($body['slot_duration'] ?? 30)]
        );
        return Response::json(['success' => true, 'id' => $res['lastID']], 201);
    }

    public static function createBooking(array $authContext, array $body): mixed
    {
        $seniorId = (int)($body['senior_id'] ?? 0);
        $studentName = Security::sanitizeText($body['student_name'] ?? ($authContext['user']['name'] ?? ''), 120);
        $studentEmail = strtolower(trim((string)($body['student_email'] ?? ($authContext['user']['email'] ?? ''))));
        $studentPhone = Security::sanitizeText($body['student_phone'] ?? ($authContext['user']['phone'] ?? '9999999999'), 20);
        $date = trim((string)($body['session_date'] ?? ''));
        $time = trim((string)($body['session_time'] ?? ''));

        if ($seniorId <= 0 || $studentName === '' || $studentEmail === '' || $date === '' || $time === '') {
            return Response::error('senior_id, student_name, student_email, session_date, and session_time are required.', 400);
        }
        $senior = Database::get('SELECT * FROM seniors WHERE id = ?', [$seniorId]);
        if (!$senior) {
            return Response::error('Senior mentor not found.', 404);
        }

        $bookingCode = 'BK-' . strtoupper(bin2hex(random_bytes(4)));
        $meeting = ZoomService::createMeeting([
            'sessionDate' => $date,
            'sessionTime' => $time,
            'duration' => (int)($senior['session_duration'] ?? 30),
            'studentName' => $studentName,
            'mentorName' => $senior['name'],
        ]);

        $bookingId = Database::transaction(static function () use ($seniorId, $studentName, $studentEmail, $studentPhone, $date, $time, $body, $bookingCode, $meeting): ?int {
            $conflict = Database::get(
                "SELECT id FROM senior_bookings WHERE senior_id = ? AND session_date = ? AND session_time = ? AND status NOT IN ('cancelled', 'rejected')",
                [$seniorId, $date, $time]
            );
            if ($conflict) {
                return null;
            }
            $res = Database::run(
                "INSERT INTO senior_bookings (booking_code, senior_id, student_name, student_email, student_phone, topics_to_discuss, session_date, session_time, status, zoom_meeting_id, zoom_join_url, zoom_passcode) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', ?, ?, ?)",
                [
                    $bookingCode, $seniorId, $studentName, $studentEmail, $studentPhone,
                    Security::sanitizeText($body['topics_to_discuss'] ?? 'Admissions & branch guidance', 500) ?: 'Admissions & branch guidance',
                    $date, $time,
                    $meeting['meetingId'], $meeting['joinUrl'], $meeting['passcode'],
                ]
            );
            if (!empty($body['availability_id'])) {
                Database::run('UPDATE senior_availability SET is_booked = 1 WHERE id = ? AND senior_id = ?', [(int)$body['availability_id'], $seniorId]);
            }
            return (int)$res['lastID'];
        });

        if ($bookingId === null) {
            return Response::error('This slot is already booked. Please choose another time.', 409);
        }
        $booking = Database::get('SELECT * FROM senior_bookings WHERE id = ?', [$bookingId]);
        return Response::json(['success' => true, 'booking' => $booking, 'meeting' => $meeting], 201);
    }

    public static function studentBookings(array $authContext, array $query): mixed
    {
        $user = $authContext['user'] ?? null;
        $email = $user['email'] ?? strtolower(trim((string)($query['email'] ?? '')));
        if ($email === '') {
            return Response::error('Authentication or email required.', 401);
        }
        $rows = Database::all(
            'SELECT b.*, s.name AS senior_name, s.college_name, s.branch FROM senior_bookings b JOIN seniors s ON b.senior_id = s.id WHERE b.student_email = ? ORDER BY b.id DESC',
            [$email]
        );
        return Response::json(['success' => true, 'bookings' => $rows]);
    }

    public static function seniorBookings(array $authContext, int $seniorId): mixed
    {
        AuthMiddleware::requireRole($authContext['user'], ['senior', 'admin', 'super_admin']);
        $rows = Database::all('SELECT * FROM senior_bookings WHERE senior_id = ? ORDER BY id DESC', [$seniorId]);
        return Response::json(['success' => true, 'bookings' => $rows]);
    }

    public static function updateBookingStatus(array $authContext, int $id, array $body): mixed
    {
        AuthMiddleware::requireAuth($authContext['user']);
        $status = Security::sanitizeText($body['status'] ?? 'confirmed', 40);
        Database::run('UPDATE senior_bookings SET status = ?, notes = COALESCE(?, notes), updated_at = CURRENT_TIMESTAMP WHERE id = ?', [$status, $body['notes'] ?? null, $id]);
        return Response::json(['success' => true, 'status' => $status]);
    }

    public static function submitBookingFeedback(array $authContext, int $id, array $body): mixed
    {
        $booking = Database::get('SELECT * FROM senior_bookings WHERE id = ?', [$id]);
        if (!$booking) {
            return Response::error('Booking not found.', 404);
        }
        $rating = min(5, max(1, (int)($body['rating'] ?? 5)));
        Database::run(
            'INSERT INTO session_feedback (booking_id, senior_id, student_name, student_email, rating, feedback_text, is_verified_session) VALUES (?, ?, ?, ?, ?, ?, 1)',
            [$id, $booking['senior_id'], $booking['student_name'], $booking['student_email'], $rating, Security::sanitizeText($body['feedback_text'] ?? '', 1000)]
        );
        return Response::json(['success' => true, 'message' => 'Feedback recorded.']);
    }

    public static function zoomConfig(): mixed
    {
        return Response::json(['success' => true, 'configured' => ZoomService::isConfigured(), 'mode' => ZoomService::isConfigured() ? 'oauth_s2s' : 'fallback']);
    }

    public static function liveSessions(): mixed
    {
        return Response::json(['success' => true, 'sessions' => Database::all('SELECT * FROM live_sessions ORDER BY id DESC LIMIT 30')]);
    }

    public static function bookSlot(array $body): mixed
    {
        $sessionId = (int)($body['session_id'] ?? 0);
        $name = Security::sanitizeText($body['student_name'] ?? '', 120);
        $email = strtolower(trim((string)($body['student_email'] ?? '')));
        if ($sessionId <= 0 || $name === '' || $email === '') {
            return Response::error('session_id, student_name, and student_email are required.', 400);
        }
        $res = Database::run(
            'INSERT INTO slot_bookings (session_id, student_name, student_phone, student_email, student_rank, student_doubt) VALUES (?, ?, ?, ?, ?, ?)',
            [$sessionId, $name, (string)($body['student_phone'] ?? ''), $email, (string)($body['student_rank'] ?? ''), Security::sanitizeText($body['student_doubt'] ?? '', 500)]
        );
        Database::run('UPDATE live_sessions SET booked_slots = booked_slots + 1 WHERE id = ?', [$sessionId]);
        return Response::json(['success' => true, 'id' => $res['lastID']], 201);
    }

    public static function createMentorReview(array $authContext, array $body): mixed
    {
        $o = (float)($body['rating_overall'] ?? $body['overall_rating'] ?? 5);
        $c = (float)($body['rating_communication'] ?? $body['communication_rating'] ?? $o);
        $k = (float)($body['rating_knowledge'] ?? $body['knowledge_rating'] ?? $o);
        $h = (float)($body['rating_helpfulness'] ?? $body['helpfulness_rating'] ?? $o);
        foreach ([$o, $c, $k, $h] as $r) {
            if ($r < 1 || $r > 5) {
                return Response::error('All ratings must be between 1 and 5 stars.', 400);
            }
        }
        $email = $authContext['user']['email'] ?? (string)($body['student_email'] ?? 'student@mycollegio.in');
        $name = $authContext['user']['name'] ?? (string)($body['student_name'] ?? 'Student');
        $seniorId = (int)($body['senior_id'] ?? 1);
        $sessionId = isset($body['session_id']) ? (int)$body['session_id'] : null;

        $res = Database::run(
            "INSERT INTO mentor_reviews (session_id, senior_id, student_name, student_email, overall_rating, communication_rating, knowledge_rating, helpfulness_rating, review_text, session_date, is_verified_session, moderation_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CURDATE(), 1, 'published')",
            [$sessionId, $seniorId, $name, $email, $o, $c, $k, $h, Security::sanitizeText($body['review_text'] ?? '', 1000)]
        );
        return Response::json(['success' => true, 'id' => $res['lastID']], 201);
    }

    public static function mentorReviewsBySenior(int $seniorId): mixed
    {
        $rows = Database::all("SELECT * FROM mentor_reviews WHERE senior_id = ? AND moderation_status = 'published' ORDER BY id DESC", [$seniorId]);
        return Response::json(['success' => true, 'reviews' => $rows]);
    }

    public static function checkReviewEligibility(string $bookingCode): mixed
    {
        $booking = Database::get('SELECT id, senior_id, status FROM senior_bookings WHERE booking_code = ?', [$bookingCode]);
        $existing = $booking ? Database::get('SELECT id FROM mentor_reviews WHERE session_id = ?', [$booking['id']]) : null;
        return Response::json(['success' => true, 'eligible' => $booking !== null && $existing === null, 'booking' => $booking]);
    }

    public static function mentorReviewDiscovery(): mixed
    {
        $rows = Database::all("SELECT * FROM mentor_reviews WHERE moderation_status = 'published' ORDER BY overall_rating DESC, id DESC LIMIT 20");
        return Response::json(['success' => true, 'reviews' => $rows]);
    }

    public static function moderateMentorReview(array $authContext, int $id, array $body): mixed
    {
        AuthMiddleware::requireRole($authContext['user'], ['admin', 'super_admin', 'mentorship_admin']);
        $status = Security::sanitizeText($body['moderation_status'] ?? 'published', 40);
        Database::run('UPDATE mentor_reviews SET moderation_status = ? WHERE id = ?', [$status, $id]);
        return Response::json(['success' => true]);
    }

    public static function createChoiceFillingCase(array $authContext, array $body): mixed
    {
        $rank = (int)($body['rank'] ?? 0);
        $homeState = Security::sanitizeText($body['home_state'] ?? '', 80);
        if ($rank <= 0 || $homeState === '') {
            return Response::error('Valid rank and home_state are required.', 400);
        }
        $email = $authContext['user']['email'] ?? (string)($body['student_email'] ?? 'student@mycollegio.in');
        $name = $authContext['user']['name'] ?? (string)($body['student_name'] ?? 'Student');
        $phone = $authContext['user']['phone'] ?? (string)($body['student_phone'] ?? '9999999999');

        $res = Database::run(
            "INSERT INTO choice_filling_cases (purchase_id, student_name, student_email, student_phone, exam, rank, category, home_state, gender, counselling_authority, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'reviewing')",
            [
                $body['purchase_id'] ?? null, $name, $email, $phone,
                (string)($body['exam'] ?? 'JEE Main'), $rank, (string)($body['category'] ?? 'OPEN'),
                $homeState, (string)($body['gender'] ?? 'Gender-Neutral'), (string)($body['counselling_authority'] ?? 'UPTAC'),
            ]
        );
        $case = Database::get('SELECT * FROM choice_filling_cases WHERE id = ?', [$res['lastID']]);
        return Response::json(['success' => true, 'case' => $case], 201);
    }

    public static function getChoiceFillingCase(array $authContext, int $id): mixed
    {
        $case = Database::get('SELECT * FROM choice_filling_cases WHERE id = ?', [$id]);
        if (!$case) {
            return Response::error('Choice-filling case not found.', 404);
        }
        $recs = Database::all('SELECT * FROM choice_filling_recommendations WHERE case_id = ? ORDER BY id DESC', [$id]);
        $msgs = Database::all('SELECT * FROM counselling_messages WHERE request_id = ? ORDER BY id ASC', [$id]);
        return Response::json(['success' => true, 'case' => $case, 'recommendations' => $recs, 'messages' => $msgs]);
    }

    public static function myChoiceFillingCases(array $authContext): mixed
    {
        $user = AuthMiddleware::requireAuth($authContext['user']);
        $rows = Database::all('SELECT * FROM choice_filling_cases WHERE student_email = ? ORDER BY id DESC', [$user['email']]);
        return Response::json(['success' => true, 'cases' => $rows]);
    }

    public static function assignedChoiceFillingCases(array $authContext): mixed
    {
        AuthMiddleware::requireRole($authContext['user'], ['admin', 'super_admin', 'counselling_admin', 'counsellor', 'senior']);
        $rows = Database::all('SELECT * FROM choice_filling_cases ORDER BY id DESC LIMIT 60');
        return Response::json(['success' => true, 'cases' => $rows]);
    }

    public static function addChoiceFillingRecommendation(array $authContext, int $id, array $body): mixed
    {
        AuthMiddleware::requireRole($authContext['user'], ['admin', 'super_admin', 'counselling_admin', 'counsellor', 'senior']);
        $res = Database::run(
            'INSERT INTO choice_filling_recommendations (case_id, counsellor_summary, total_choices, is_finalized) VALUES (?, ?, ?, ?)',
            [$id, Security::sanitizeText($body['counsellor_summary'] ?? '', 1000), (int)($body['total_choices'] ?? 0), (int)!empty($body['is_finalized'])]
        );
        return Response::json(['success' => true, 'id' => $res['lastID']], 201);
    }

    public static function exportChoiceFillingCase(array $authContext, int $id): mixed
    {
        return self::getChoiceFillingCase($authContext, $id);
    }

    public static function addChoiceFillingMessage(array $authContext, int $id, array $body): mixed
    {
        $user = AuthMiddleware::requireAuth($authContext['user']);
        $msg = Security::sanitizeText($body['message'] ?? '', 1000);
        if ($msg === '') {
            return Response::error('message is required.', 400);
        }
        $reqRow = Database::get('SELECT id FROM choice_filling_requests WHERE id = ?', [$id]);
        if (!$reqRow) {
            $caseRow = Database::get('SELECT * FROM choice_filling_cases WHERE id = ?', [$id]);
            if (!$caseRow) {
                return Response::error('Choice-filling case or request not found.', 404);
            }
            // Bridge case messages to notifications when no legacy choice_filling_requests row shares the ID
            $targetEmail = (string)($caseRow['assigned_counsellor_email'] ?: $caseRow['student_email']);
            Database::run(
                "INSERT INTO notifications (user_email, category, title, message) VALUES (?, 'counselling', ?, ?)",
                [$targetEmail, 'Choice-Filling Case #' . $id . ' Message', $msg]
            );
            return Response::json(['success' => true, 'channel' => 'notification'], 201);
        }
        $res = Database::run(
            'INSERT INTO counselling_messages (request_id, sender_role, sender_name, message) VALUES (?, ?, ?, ?)',
            [$id, $user['role'] ?? 'student', $user['name'] ?? 'User', $msg]
        );
        return Response::json(['success' => true, 'id' => $res['lastID']], 201);
    }

    public static function createChoiceFillingRequest(array $authContext, array $body): mixed
    {
        $email = $authContext['user']['email'] ?? (string)($body['student_email'] ?? '');
        $name = $authContext['user']['name'] ?? (string)($body['student_name'] ?? 'Student');
        if ($name === '' || empty($body['rank'])) {
            return Response::error('student_name and rank are required.', 400);
        }
        $res = Database::run(
            'INSERT INTO choice_filling_requests (student_name, student_email, student_phone, exam, rank, category, home_state, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            [$name, $email, (string)($body['student_phone'] ?? ''), (string)($body['exam'] ?? 'JEE Main'), (int)$body['rank'], (string)($body['category'] ?? 'OPEN'), (string)($body['home_state'] ?? 'Uttar Pradesh'), 'pending']
        );
        return Response::json(['success' => true, 'id' => $res['lastID']], 201);
    }

    public static function listChoiceFillingRequests(array $authContext): mixed
    {
        $user = AuthMiddleware::requireAuth($authContext['user']);
        $isAdmin = in_array($user['role'] ?? '', ['admin', 'super_admin', 'counselling_admin'], true);
        $rows = $isAdmin
            ? Database::all('SELECT * FROM choice_filling_requests ORDER BY id DESC LIMIT 50')
            : Database::all('SELECT * FROM choice_filling_requests WHERE student_email = ? ORDER BY id DESC', [$user['email']]);
        return Response::json(['success' => true, 'requests' => $rows]);
    }

    public static function choiceFillingRequestDetail(array $authContext, int $id): mixed
    {
        $user = AuthMiddleware::requireAuth($authContext['user']);
        $row = Database::get('SELECT * FROM choice_filling_requests WHERE id = ?', [$id]);
        if (!$row) {
            return Response::error('Request not found.', 404);
        }
        $isAdmin = in_array($user['role'] ?? '', ['admin', 'super_admin', 'counselling_admin'], true);
        if (!$isAdmin && ($row['student_email'] ?? '') !== $user['email']) {
            return Response::error('Forbidden.', 403);
        }
        return Response::json(['success' => true, 'request' => $row]);
    }

    public static function updateChoiceFillingStatus(array $authContext, int $id, array $body): mixed
    {
        AuthMiddleware::requireRole($authContext['user'], ['admin', 'super_admin', 'counselling_admin']);
        Database::run('UPDATE choice_filling_requests SET status = ? WHERE id = ?', [(string)($body['status'] ?? 'reviewed'), $id]);
        return Response::json(['success' => true]);
    }

    public static function counsellingFeedback(array $body): mixed
    {
        $res = Database::run(
            'INSERT INTO counsellor_feedback (request_id, counsellor_email, student_name, student_email, rating, feedback_text) VALUES (?, ?, ?, ?, ?, ?)',
            [
                isset($body['request_id']) ? (int)$body['request_id'] : null,
                (string)($body['counsellor_email'] ?? 'counsellor@mycollegio.in'),
                Security::sanitizeText((string)($body['student_name'] ?? 'Student'), 120),
                (string)($body['student_email'] ?? ''),
                min(5, max(1, (int)($body['rating'] ?? 5))),
                Security::sanitizeText($body['feedback_text'] ?? $body['comments'] ?? '', 1000),
            ]
        );
        return Response::json(['success' => true, 'id' => $res['lastID']], 201);
    }

    public static function createReportingAssistance(array $authContext, array $body): mixed
    {
        $user = AuthMiddleware::requireAuth($authContext['user']);
        $repDate = trim((string)($body['expected_reporting_date'] ?? $body['reporting_date'] ?? ''));
        if ($repDate === '') {
            $repDate = gmdate('Y-m-d', time() + 14 * 86400);
        }
        $res = Database::run(
            "INSERT INTO reporting_assistance_requests (student_name, student_email, student_phone, allotted_college, allotted_branch, expected_reporting_date, status) VALUES (?, ?, ?, ?, ?, ?, 'pending')",
            [
                $user['name'] ?? 'Student',
                $user['email'],
                $user['phone'] ?? '9999999999',
                Security::sanitizeText($body['allotted_college'] ?? $body['college_name'] ?? '', 200),
                Security::sanitizeText($body['allotted_branch'] ?? 'General', 120),
                $repDate,
            ]
        );
        return Response::json(['success' => true, 'id' => $res['lastID']], 201);
    }

    public static function listReportingAssistance(array $authContext): mixed
    {
        $user = AuthMiddleware::requireAuth($authContext['user']);
        $isAdmin = in_array($user['role'] ?? '', ['admin', 'super_admin', 'counselling_admin'], true);
        $rows = $isAdmin
            ? Database::all('SELECT * FROM reporting_assistance_requests ORDER BY id DESC LIMIT 50')
            : Database::all('SELECT * FROM reporting_assistance_requests WHERE student_email = ? ORDER BY id DESC', [$user['email']]);
        return Response::json(['success' => true, 'requests' => $rows]);
    }

    public static function assignReportingAssistance(array $authContext, int $id, array $body): mixed
    {
        AuthMiddleware::requireRole($authContext['user'], ['admin', 'super_admin', 'counselling_admin']);
        Database::run(
            'UPDATE reporting_assistance_requests SET assigned_senior_id = ?, assigned_senior_name = ?, status = ? WHERE id = ?',
            [
                isset($body['assigned_senior_id']) ? (int)$body['assigned_senior_id'] : null,
                (string)($body['assigned_senior_name'] ?? $body['assigned_mentor'] ?? $body['counsellor_email'] ?? 'Assigned Counsellor'),
                'assigned',
                $id,
            ]
        );
        return Response::json(['success' => true]);
    }

    public static function reportingChecklist(string $college): mixed
    {
        return Response::json([
            'success' => true,
            'college' => $college,
            'checklist' => [
                'Allotment Letter & Fee Receipt',
                '10th & 12th Marksheets + Passing Certificates',
                'JEE/NEET/CUET Admit Card & Scorecard',
                'Category / EWS / Income Certificate (if applicable)',
                'Transfer, Migration & Medical Fitness Certificates',
                'Aadhaar Card & Passport Photographs',
            ],
        ]);
    }

    public static function collegeReviews(array $query): mixed
    {
        $sql = 'SELECT * FROM college_reviews WHERE 1=1';
        $params = [];
        if (!empty($query['college'])) {
            $sql .= ' AND college_name LIKE ?';
            $params[] = '%' . trim((string)$query['college']) . '%';
        }
        return Response::json(['success' => true, 'reviews' => Database::all($sql . ' ORDER BY id DESC LIMIT 40', $params)]);
    }

    public static function subscriptionStatus(array $authContext): mixed
    {
        $user = AuthMiddleware::requireAuth($authContext['user']);
        $sub = Database::get("SELECT * FROM subscriptions WHERE student_email = ? AND status = 'active' ORDER BY id DESC LIMIT 1", [$user['email']]);
        return Response::json(['success' => true, 'active' => $sub !== null, 'subscription' => $sub]);
    }

    public static function unlockSubscription(array $authContext, array $body): mixed
    {
        $user = AuthMiddleware::requireAuth($authContext['user']);
        $plan = Security::sanitizeText($body['plan_name'] ?? 'Pro Counselling', 80);
        Database::run("INSERT INTO subscriptions (student_email, plan_name, status) VALUES (?, ?, 'active')", [$user['email'], $plan]);
        return Response::json(['success' => true, 'plan' => $plan]);
    }

    public static function markNotificationRead(int $id): mixed
    {
        Database::run('UPDATE notifications SET is_read = 1 WHERE id = ?', [$id]);
        return Response::json(['success' => true]);
    }

    public static function getNotificationPreferences(array $authContext, array $query): mixed
    {
        $email = $authContext['user']['email'] ?? (string)($query['email'] ?? '');
        if ($email === '') {
            return Response::error('Email is required.', 400);
        }
        $pref = Database::get('SELECT * FROM notification_preferences WHERE user_email = ?', [$email]);
        if (!$pref) {
            Database::run('INSERT INTO notification_preferences (user_email) VALUES (?)', [$email]);
            $pref = Database::get('SELECT * FROM notification_preferences WHERE user_email = ?', [$email]);
        }
        return Response::json(['success' => true, 'preferences' => $pref]);
    }

    public static function updateNotificationPreferences(array $authContext, array $body): mixed
    {
        $email = $authContext['user']['email'] ?? (string)($body['email'] ?? '');
        if ($email === '') {
            return Response::error('Email is required.', 400);
        }
        self::getNotificationPreferences($authContext, ['email' => $email]);
        Database::run(
            'UPDATE notification_preferences SET in_app_enabled = COALESCE(?, in_app_enabled), email_enabled = COALESCE(?, email_enabled), sms_enabled = COALESCE(?, sms_enabled), whatsapp_enabled = COALESCE(?, whatsapp_enabled), counselling_alerts = COALESCE(?, counselling_alerts), hackathon_alerts = COALESCE(?, hackathon_alerts), promotional_alerts = COALESCE(?, promotional_alerts), updated_at = CURRENT_TIMESTAMP WHERE user_email = ?',
            [
                $body['in_app_enabled'] ?? null, $body['email_enabled'] ?? null, $body['sms_enabled'] ?? null,
                $body['whatsapp_enabled'] ?? null, $body['counselling_alerts'] ?? null,
                $body['hackathon_alerts'] ?? null, $body['promotional_alerts'] ?? null, $email,
            ]
        );
        $pref = Database::get('SELECT * FROM notification_preferences WHERE user_email = ?', [$email]);
        return Response::json(['success' => true, 'preferences' => $pref]);
    }
}
