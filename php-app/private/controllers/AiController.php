<?php
declare(strict_types=1);

/**
 * MyCollegio AI Assistant Controller (Gemini + Local DB-Grounded Synthesizer).
 */
final class AiController
{
    public static function listConversations(array $authContext): mixed
    {
        $user = AuthMiddleware::requireAuth($authContext['user']);
        $rows = Database::all(
            'SELECT * FROM chat_conversations WHERE user_id = ? OR user_email = ? ORDER BY updated_at DESC LIMIT 30',
            [$user['id'], $user['email']]
        );
        return Response::json(['success' => true, 'conversations' => $rows]);
    }

    public static function createConversation(array $authContext, array $body): mixed
    {
        $user = AuthMiddleware::requireAuth($authContext['user']);
        $title = Security::sanitizeText($body['title'] ?? 'New Conversation', 120);
        $domain = Security::sanitizeText($body['domainHint'] ?? 'general', 40);
        $sessionKey = 'conv_' . bin2hex(random_bytes(8));

        Database::run(
            'INSERT INTO chat_conversations (session_key, user_id, user_email, title, domain) VALUES (?, ?, ?, ?, ?)',
            [$sessionKey, $user['id'], $user['email'], $title, $domain]
        );
        $conv = Database::get('SELECT * FROM chat_conversations WHERE session_key = ?', [$sessionKey]);
        return Response::json(['success' => true, 'conversation' => $conv], 201);
    }

    public static function getConversation(array $authContext, string $id): mixed
    {
        $user = AuthMiddleware::requireAuth($authContext['user']);
        $conv = Database::get(
            'SELECT * FROM chat_conversations WHERE (session_key = ? OR id = ?) AND (user_id = ? OR user_email = ?)',
            [$id, ctype_digit($id) ? (int)$id : -1, $user['id'], $user['email']]
        );
        if (!$conv) {
            return Response::error('Conversation not found.', 404);
        }
        $messages = Database::all('SELECT * FROM chat_messages WHERE conversation_id = ? ORDER BY id ASC', [$conv['id']]);
        return Response::json(['success' => true, 'conversation' => $conv, 'messages' => $messages]);
    }

    public static function deleteConversation(array $authContext, string $id): mixed
    {
        $user = AuthMiddleware::requireAuth($authContext['user']);
        $conv = Database::get(
            'SELECT id FROM chat_conversations WHERE (session_key = ? OR id = ?) AND (user_id = ? OR user_email = ?)',
            [$id, ctype_digit($id) ? (int)$id : -1, $user['id'], $user['email']]
        );
        if (!$conv) {
            return Response::error('Conversation not found.', 404);
        }
        Database::run('DELETE FROM chat_conversations WHERE id = ?', [$conv['id']]);
        return Response::json(['success' => true, 'deleted' => true]);
    }

    public static function chat(array $authContext, array $body, string $domainHintOverride = ''): mixed
    {
        $user = AuthMiddleware::requireAuth($authContext['user']);
        $prompt = Security::sanitizeText($body['prompt'] ?? $body['message'] ?? $body['query'] ?? '', 2000);
        if ($prompt === '') {
            return Response::error('Message prompt is required.', 400);
        }

        $geminiKey = (string)Env::get('GEMINI_API_KEY', '');
        $modelUsed = 'local-db-synthesizer';
        $answer = '';

        // Ground context from MariaDB/SQLite
        $authorities = Database::all('SELECT code, name, official_website FROM counselling_authorities LIMIT 8');
        $notices = Database::all('SELECT authority_code, title, official_source_url FROM official_announcements ORDER BY id DESC LIMIT 5');
        $contextSummary = json_encode(['authorities' => $authorities, 'recent_notices' => $notices], JSON_UNESCAPED_SLASHES);

        if ($geminiKey !== '') {
            $model = (string)Env::get('GEMINI_MODEL', 'gemini-2.5-flash');
            $url = 'https://generativelanguage.googleapis.com/v1beta/models/' . rawurlencode($model) . ':generateContent?key=' . rawurlencode($geminiKey);
            $payload = json_encode([
                'contents' => [[
                    'parts' => [[
                        'text' => "You are MyCollegio Admission & Opportunity Counsellor. Never fabricate cutoffs, dates, or fees. Grounded DB context: {$contextSummary}\n\nStudent Question: {$prompt}",
                    ]],
                ]],
            ], JSON_UNESCAPED_UNICODE);

            $resp = HttpClient::request('POST', $url, ['Content-Type' => 'application/json'], $payload ?: '{}', 20, ['generativelanguage.googleapis.com']);
            if ($resp['ok']) {
                $data = json_decode($resp['body'], true);
                $text = $data['candidates'][0]['content']['parts'][0]['text'] ?? '';
                if (is_string($text) && trim($text) !== '') {
                    $answer = trim($text);
                    $modelUsed = $model;
                }
            } else {
                Logger::log('warn', 'Gemini API fallback triggered', ['status' => $resp['status']]);
            }
        }

        if ($answer === '') {
            $authList = implode(', ', array_map(static fn(array $a): string => $a['code'], $authorities)) ?: 'JoSAA, CSAB, UPTAC, MCC';
            $answer = "Based on MyCollegio's verified database ({$authList}), please use the College Predictor (`/predictor.html`) with your exact rank/category and check Official Announcements (`/counselling.html`) for verified dates. (Local database synthesizer active.)";
        }

        $domain = (string)($domainHintOverride ?: ($body['domainHint'] ?? $body['domain'] ?? 'general'));
        $ins = Database::run(
            'INSERT INTO ai_interactions (user_email, detected_domain, prompt, response, sources_json) VALUES (?, ?, ?, ?, ?)',
            [$user['email'], $domain, $prompt, $answer, $contextSummary ?: '[]']
        );
        $interactionId = $ins['lastID'];

        return Response::json([
            'success' => true,
            'answer' => $answer,
            'modelUsed' => $modelUsed,
            'interactionId' => $interactionId,
            'disclaimer' => 'Historical cutoffs are indicative and do not guarantee admission.',
        ]);
    }

    public static function feedback(array $authContext, array $body): mixed
    {
        $user = AuthMiddleware::requireAuth($authContext['user']);
        $id = (int)($body['interactionId'] ?? $body['interaction_id'] ?? 0);
        $rating = Security::sanitizeText((string)($body['rating'] ?? $body['feedback_rating'] ?? ''), 30);
        $comment = Security::sanitizeText((string)($body['comment'] ?? $body['feedback_comment'] ?? ''), 1000);
        if ($id <= 0 || $rating === '') {
            return Response::error('interactionId and rating are required.', 400);
        }
        $row = Database::get('SELECT id, user_email FROM ai_interactions WHERE id = ?', [$id]);
        if (!$row) {
            return Response::error('AI interaction not found.', 404);
        }
        if ($row['user_email'] !== $user['email'] && !in_array($user['role'] ?? '', ['admin', 'super_admin'], true)) {
            return Response::error('Forbidden.', 403);
        }
        Database::run('UPDATE ai_interactions SET feedback_rating = ?, feedback_comment = ? WHERE id = ?', [$rating, $comment, $id]);
        return Response::json(['success' => true, 'message' => 'Feedback recorded.']);
    }
}
