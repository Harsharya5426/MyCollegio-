<?php
declare(strict_types=1);

/**
 * PDO Database Abstraction for MariaDB 11.4 (mysql) & local SQLite test mode.
 */
final class Database
{
    private static ?PDO $pdo = null;
    private static string $driver = 'mysql';

    public static function connect(?PDO $customPdo = null): PDO
    {
        if ($customPdo !== null) {
            self::$pdo = $customPdo;
            self::$driver = (string)$customPdo->getAttribute(PDO::ATTR_DRIVER_NAME);
            return self::$pdo;
        }
        if (self::$pdo !== null) {
            return self::$pdo;
        }

        $dsn = Env::get('DB_DSN');
        if ($dsn && str_starts_with($dsn, 'sqlite:')) {
            self::$driver = 'sqlite';
            self::$pdo = new PDO($dsn, null, null, [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            ]);
            self::$pdo->exec('PRAGMA foreign_keys = ON;');
            return self::$pdo;
        }

        $host = Env::get('DB_HOST', '127.0.0.1');
        $port = Env::get('DB_PORT', '3306');
        $db   = Env::get('DB_NAME', 'mycollegio_db');
        $user = Env::get('DB_USER', 'root');
        $pass = Env::get('DB_PASS', '');

        self::$driver = 'mysql';
        $mysqlDsn = $dsn ?: "mysql:host={$host};port={$port};dbname={$db};charset=utf8mb4";
        self::$pdo = new PDO($mysqlDsn, $user, $pass, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);
        self::$pdo->exec("SET time_zone = '+00:00'");
        return self::$pdo;
    }

    public static function driver(): string
    {
        return self::$driver;
    }

    public static function all(string $sql, array $params = []): array
    {
        $stmt = self::connect()->prepare($sql);
        $stmt->execute($params);
        return $stmt->fetchAll();
    }

    public static function get(string $sql, array $params = []): ?array
    {
        $stmt = self::connect()->prepare($sql);
        $stmt->execute($params);
        $row = $stmt->fetch();
        return $row === false ? null : $row;
    }

    public static function run(string $sql, array $params = []): array
    {
        $pdo = self::connect();
        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        return [
            'lastID' => $pdo->lastInsertId(),
            'changes' => $stmt->rowCount(),
        ];
    }

    public static function transaction(callable $fn): mixed
    {
        $pdo = self::connect();
        $pdo->beginTransaction();
        try {
            $result = $fn($pdo);
            $pdo->commit();
            return $result;
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }
    }

    public static function advisoryLock(string $name, int $timeoutSec = 1): bool
    {
        if (self::$driver !== 'mysql') {
            return true;
        }
        $row = self::get('SELECT GET_LOCK(?, ?) AS acquired', [$name, $timeoutSec]);
        return ((int)($row['acquired'] ?? 0)) === 1;
    }

    public static function advisoryUnlock(string $name): void
    {
        if (self::$driver !== 'mysql') {
            return;
        }
        self::get('SELECT RELEASE_LOCK(?) AS released', [$name]);
    }

    public static function resetForTests(): void
    {
        self::$pdo = null;
    }
}
