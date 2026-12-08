<?php
declare(strict_types=1);

/**
 * CLI Cron Job: 12-Hour Official Admission Announcements Synchronization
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
    Env::validateProduction();
    $result = AnnouncementsSyncService::syncAll('cpanel_cron_12h');
    Logger::log('info', '12h announcements sync completed', $result);
    echo json_encode(['success' => true, 'result' => $result]) . PHP_EOL;
} catch (Throwable $e) {
    Logger::log('error', '12h announcements sync failed', ['error' => $e->getMessage()]);
    fwrite(STDERR, 'Error: ' . $e->getMessage() . PHP_EOL);
    exit(1);
}
