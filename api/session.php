<?php
require_once __DIR__ . '/bootstrap.php';
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
ini_set('display_errors', '0');
ini_set('session.use_strict_mode', '1');
session_name('south_steak_session');
session_set_cookie_params([
    'lifetime' => 0,
    'path' => '/',
    'secure' => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off',
    'httponly' => true,
    'samesite' => 'Lax',
]);
session_start();
if (isset($_SESSION['last_activity']) && time() - $_SESSION['last_activity'] > configuration()['session_timeout_seconds']) {
    $_SESSION = [];
    session_regenerate_id(true);
}
if (empty($_SESSION['csrf_token'])) {
    $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
}

function requireActiveUser(): array
{
    if (empty($_SESSION['user_id']) || empty($_SESSION['credential_version'])) {
        respond(['message' => 'Your session has ended. Sign in again.'], 401);
    }
    $statement = database()->prepare('SELECT id,name,username,email,role,status,password_hash FROM users WHERE id = ?');
    $statement->execute([$_SESSION['user_id']]);
    $user = $statement->fetch();
    if (!$user || $user['status'] !== 'active' || !hash_equals($_SESSION['credential_version'], hash('sha256', $user['password_hash']))) {
        $_SESSION = ['csrf_token' => bin2hex(random_bytes(32))];
        session_regenerate_id(true);
        respond(['message' => 'Your session has ended. Sign in again.'], 401);
    }
    $_SESSION['last_activity'] = time();
    return publicUser($user);
}
