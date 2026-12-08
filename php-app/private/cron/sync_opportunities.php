<?php
declare(strict_types=1);

/**
 * CLI Cron Job: 6-Hour Competition & Hackathon Sync + Strict 48h Expiry Cleanup
 * Schedule: every 6 hours (cron expression: 0 [star]/6 * * *)
 * Never expose this file inside public_html or the public document root.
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
    $result = OpportunitySyncService::syncAll('cpanel_cron_6h');
    Logger::log('info', '6h opportunity sync completed', $result);
    echo json_encode(['success' => true, 'result' => $result]) . PHP_EOL;
} catch (Throwable $e) {
    Logger::log('error', '6h opportunity sync failed', ['error' => $e->getMessage()]);
    fwrite(STDERR, 'Error: ' . $e->getMessage() . PHP_EOL);
    exit(1);
}
