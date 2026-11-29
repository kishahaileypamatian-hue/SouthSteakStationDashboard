<?php
function configuration(): array
{
    static $config;
    if ($config === null) {
        $config = require __DIR__ . '/config.php';
    }
    return $config;
}

function database(): PDO
{
    static $connection;

    if ($connection === null) {
        $config = configuration();

        $connection = new PDO(
            'mysql:host=' . $config['db_host']
            . ';port=' . $config['db_port']
            . ';dbname=' . $config['db_name']
            . ';charset=utf8mb4',
            $config['db_user'],
            $config['db_password'],
            [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES => false,
                PDO::MYSQL_ATTR_SSL_CA => $config['db_ssl_ca'],
                PDO::MYSQL_ATTR_SSL_VERIFY_SERVER_CERT => true,
            ]
        );
    }

    return $connection;
}

function respond(array $payload, int $status = 200): void
{
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
    exit;
}

function publicUser(array $user): array
{
    return ['id' => (int) $user['id'], 'name' => $user['name'], 'username' => $user['username'], 'email' => $user['email'], 'role' => $user['role']];
}

function passwordValid(string $password): bool
{
    return strlen($password) >= 8 && strlen($password) <= 72 && strpos($password, "\0") === false;
}

function stringInput(array $input, string $key): string
{
    if (!isset($input[$key]) || !is_string($input[$key])) {
        return '';
    }
    return $input[$key];
}
