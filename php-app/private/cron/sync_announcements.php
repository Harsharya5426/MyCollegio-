<?php
declare(strict_types=1);

/**
 * CLI Cron Job: 12-Hour Official Admission Announcements Check
 * Schedule: every 12 hours (cron expression: 0 [star]/12 * * *)
 */
if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit("CLI execution only.\n");
}

$privateRoot = dirname(__DIR__);
require_once $privateRoot . '/core/Router.php';
Router::loadCore();
Env::load($privateRoot . '/.env');

try {
    $lock = 'mycollegio_sync_announcements';
    if (!Database::advisoryLock($lock, 1)) {
        echo json_encode(['success' => true, 'skipped' => true]) . PHP_EOL;
        exit(0);
    }
    $count = Database::get('SELECT COUNT(*) AS cnt FROM official_announcements');
    Logger::log('info', '12h announcements sync check completed', ['cached_count' => $count['cnt'] ?? 0]);
    Database::advisoryUnlock($lock);
    echo json_encode(['success' => true, 'cached_count' => (int)($count['cnt'] ?? 0)]) . PHP_EOL;
} catch (Throwable $e) {
    Logger::log('error', '12h announcements sync failed', ['error' => $e->getMessage()]);
    fwrite(STDERR, 'Error: ' . $e->getMessage() . PHP_EOL);
    exit(1);
}
