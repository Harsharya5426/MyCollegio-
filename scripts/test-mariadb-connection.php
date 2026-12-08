<?php
declare(strict_types=1);

/**
 * Read-only MariaDB / MySQL connection verification script.
 *
 * Usage:
 *   php scripts/test-mariadb-connection.php
 *
 * Reads configuration from php-app/private/.env first, or falls back to
 * the repository root .env (plus any already-exported environment variables).
 * Executes ONLY read-only SELECT queries; never modifies schema or data.
 */

$rootDir = dirname(__DIR__);
require_once $rootDir . '/php-app/private/config/env.php';
require_once $rootDir . '/php-app/private/core/Database.php';

if (!extension_loaded('pdo_mysql')) {
    fwrite(STDERR, "[FAIL] PHP extension 'pdo_mysql' is not loaded.\n");
    exit(1);
}

$privateEnv = $rootDir . '/php-app/private/.env';
$rootEnv = $rootDir . '/.env';

if (is_file($privateEnv)) {
    Env::load($privateEnv);
} elseif (is_file($rootEnv)) {
    Env::load($rootEnv);
}

$host = (string)Env::get('DB_HOST', '127.0.0.1');
$port = (string)Env::get('DB_PORT', '3306');
$db   = (string)Env::get('DB_NAME', '');
$user = (string)Env::get('DB_USER', '');
$pass = (string)Env::get('DB_PASS', '');
$dsn  = (string)Env::get('DB_DSN', '');

if ($dsn !== '' && str_starts_with($dsn, 'sqlite:')) {
    fwrite(STDERR, "[FAIL] DB_DSN is set to SQLite ('{$dsn}'). Unset DB_DSN to test MariaDB.\n");
    exit(1);
}

if ($db === '' || $user === '') {
    fwrite(STDERR, "[FAIL] DB_NAME and DB_USER must be configured.\n");
    exit(1);
}

if ($pass === '' || $pass === 'your_mariadb_password_here') {
    fwrite(STDERR, "[FAIL] DB_PASS is missing or still set to the placeholder value.\n");
    exit(1);
}

echo "Testing read-only MariaDB connection to {$user}@{$host}:{$port}/{$db}...\n";

try {
    Database::connect();
    $info = Database::get(
        'SELECT VERSION() AS db_version, DATABASE() AS current_db, USER() AS current_user'
    );
    $tables = Database::get(
        'SELECT COUNT(*) AS table_count FROM information_schema.tables WHERE table_schema = DATABASE()'
    );

    echo "[OK] Connected successfully (driver: " . Database::driver() . ")\n";
    echo "     Server Version : " . ($info['db_version'] ?? 'unknown') . "\n";
    echo "     Active Database: " . ($info['current_db'] ?? 'unknown') . "\n";
    echo "     Connected User : " . ($info['current_user'] ?? 'unknown') . "\n";
    echo "     Tables Found   : " . ($tables['table_count'] ?? 0) . "\n";
    exit(0);
} catch (Throwable $e) {
    fwrite(STDERR, "[FAIL] Connection error: " . $e->getMessage() . "\n");
    exit(1);
}
