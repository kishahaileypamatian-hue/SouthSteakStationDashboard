<?php
require __DIR__ . '/bootstrap.php';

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

try {
    $config = configuration();
    if (isset($_SESSION['last_activity']) && time() - $_SESSION['last_activity'] > $config['session_timeout_seconds']) {
        $_SESSION = [];
        session_regenerate_id(true);
    }
    if (empty($_SESSION['csrf_token'])) {
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    }
    $action = $_GET['action'] ?? 'session';
    $method = $_SERVER['REQUEST_METHOD'];
    if (!is_string($action)) {
        respond(['message' => 'Invalid action.'], 400);
    }
    if ($action === 'session' && $method === 'GET') {
        $user = null;
        if (!empty($_SESSION['user_id'])) {
            $statement = database()->prepare('SELECT id,name,username,email,role,status,password_hash FROM users WHERE id = ?');
            $statement->execute([$_SESSION['user_id']]);
            $record = $statement->fetch();
            if ($record && $record['status'] === 'active' && isset($_SESSION['credential_version']) && hash_equals($_SESSION['credential_version'], hash('sha256', $record['password_hash']))) {
                $user = publicUser($record);
                $_SESSION['last_activity'] = time();
            } else {
                unset($_SESSION['user_id'], $_SESSION['last_activity']);
            }
        }
        respond(['user' => $user, 'csrfToken' => $_SESSION['csrf_token']]);
    }
    if (!in_array($action, ['login','register','logout','reset-password'], true)) {
        respond(['message' => 'Endpoint not found.'], 404);
    }
    if ($method !== 'POST') {
        header('Allow: POST');
        respond(['message' => 'Use POST for this action.'], 405);
    }
    $csrf = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    if (!is_string($csrf) || !hash_equals($_SESSION['csrf_token'], $csrf)) {
        respond(['message' => 'Session verification failed. Refresh the page and try again.'], 403);
    }
    $raw = file_get_contents('php://input', false, null, 0, 16385);
    if ($raw === false || strlen($raw) > 16384) {
        respond(['message' => 'Request is too large.'], 413);
    }
    try {
        $input = json_decode($raw, true, 16, JSON_THROW_ON_ERROR);
    } catch (JsonException $failure) {
        respond(['message' => 'Invalid request data.'], 400);
    }
    if (!is_array($input)) {
        respond(['message' => 'Invalid request data.'], 400);
    }
    if ($action === 'logout') {
        $_SESSION = [];
        session_regenerate_id(true);
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
        respond(['message' => 'Signed out.', 'csrfToken' => $_SESSION['csrf_token']]);
    }
    $email = strtolower(trim(stringInput($input, 'email')));
    $password = stringInput($input, 'password');
    if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 254) {
        respond(['message' => 'Enter a valid email address.'], 422);
    }
    if ($action === 'login') {
        if ($password === '' || strlen($password) > 72) {
            respond(['message' => 'Email or password is incorrect, or the account is not active.'], 401);
        }
        if (isset($_SESSION['login_lock_until']) && $_SESSION['login_lock_until'] > time()) {
            respond(['message' => 'Too many attempts. Try again in 15 minutes.'], 429);
        }
        $statement = database()->prepare('SELECT id,name,username,email,role,status,password_hash FROM users WHERE email = ?');
        $statement->execute([$email]);
        $user = $statement->fetch();
        $hash = $user ? $user['password_hash'] : '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2uheWG/igi';
        $verified = password_verify($password, $hash);
        if (!$user || !$verified || $user['status'] !== 'active') {
            $_SESSION['failed_logins'] = ($_SESSION['failed_logins'] ?? 0) + 1;
            if ($_SESSION['failed_logins'] >= 5) {
                $_SESSION['login_lock_until'] = time() + 900;
                $_SESSION['failed_logins'] = 0;
            }
            respond(['message' => 'Email or password is incorrect, or the account is not active.'], 401);
        }
        if (password_needs_rehash($user['password_hash'], PASSWORD_DEFAULT)) {
            $user['password_hash'] = password_hash($password, PASSWORD_DEFAULT);
            database()->prepare('UPDATE users SET password_hash = ? WHERE id = ?')->execute([$user['password_hash'], $user['id']]);
        }
        $_SESSION = ['credential_version' => hash('sha256', $user['password_hash']), 'user_id' => (int) $user['id'], 'last_activity' => time(), 'csrf_token' => bin2hex(random_bytes(32))];
        session_regenerate_id(true);
        respond(['user' => publicUser($user), 'csrfToken' => $_SESSION['csrf_token']]);
    }
    if (!passwordValid($password)) {
        respond(['message' => 'Use a password between 8 and 72 bytes.'], 422);
    }
    if ($action === 'register') {
        $name = trim(stringInput($input, 'name'));
        $username = trim(stringInput($input, 'username'));
        if ($name === '' || strlen($name) > 150 || !preg_match('/^[a-zA-Z0-9_.-]{3,80}$/D', $username)) {
            respond(['message' => 'Enter a name up to 150 bytes and a username of 3–80 letters, numbers, dots, hyphens, or underscores.'], 422);
        }
        if ($password !== stringInput($input, 'confirmPassword')) {
            respond(['message' => 'Passwords do not match.'], 422);
        }
        try {
            database()->prepare("INSERT INTO users (name,username,email,password_hash,role,status) VALUES (?,?,?,?,'staff','pending')")
                ->execute([$name, $username, $email, password_hash($password, PASSWORD_DEFAULT)]);
        } catch (PDOException $failure) {
            if ((int) ($failure->errorInfo[1] ?? 0) === 1062) {
                respond(['message' => 'This email or username is already registered.'], 409);
            }
            throw $failure;
        }
        respond(['message' => 'Account created. The owner must activate it before you can sign in.'], 201);
    }
    if ($action === 'reset-password') {
        $token = stringInput($input, 'token');
        if (!preg_match('/^[a-f0-9]{64}$/D', $token) || $password !== stringInput($input, 'confirmPassword')) {
            respond(['message' => 'Check your reset link and matching passwords.'], 422);
        }
        $connection = database();
        $connection->beginTransaction();
        $statement = $connection->prepare("SELECT t.id,t.user_id FROM password_reset_tokens t JOIN users u ON u.id = t.user_id WHERE t.token_hash = ? AND u.email = ? AND u.status = 'active' AND t.used_at IS NULL AND t.expires_at > UTC_TIMESTAMP() FOR UPDATE");
        $statement->execute([hash('sha256', $token), $email]);
        $record = $statement->fetch();
        if (!$record) {
            $connection->rollBack();
            respond(['message' => 'The reset link is invalid or expired. Ask the owner for a new link.'], 422);
        }
        $connection->prepare('UPDATE users SET password_hash = ? WHERE id = ?')->execute([password_hash($password, PASSWORD_DEFAULT), $record['user_id']]);
        $connection->prepare('UPDATE password_reset_tokens SET used_at = UTC_TIMESTAMP() WHERE user_id = ? AND used_at IS NULL')->execute([$record['user_id']]);
        $connection->commit();
        $_SESSION = ['csrf_token' => bin2hex(random_bytes(32))];
        session_regenerate_id(true);
        respond(['message' => 'Password changed. Sign in with your new password.', 'csrfToken' => $_SESSION['csrf_token']]);
    }
} catch (Throwable $failure) {
    error_log('South Steak Station API: ' . $failure->getMessage());
    respond(['message' => 'The server could not complete this request. Check the database configuration and server logs.'], 500);
}
