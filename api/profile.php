<?php
require __DIR__ . '/session.php';

try {
    $user = requireActiveUser();
    if ($_SERVER['REQUEST_METHOD'] === 'GET') {
        respond(['user' => $user]);
    }
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        header('Allow: GET, POST');
        respond(['message' => 'Use GET or POST for profile settings.'], 405);
    }
    $csrf = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    if (!is_string($csrf) || !hash_equals($_SESSION['csrf_token'], $csrf)) {
        respond(['message' => 'Session verification failed. Refresh the page and try again.'], 403);
    }
    $raw = file_get_contents('php://input', false, null, 0, 4097);
    if ($raw === false || strlen($raw) > 4096) {
        respond(['message' => 'Request is too large.'], 413);
    }
    try {
        $input = json_decode($raw, true, 8, JSON_THROW_ON_ERROR);
    } catch (JsonException $failure) {
        respond(['message' => 'Invalid request data.'], 400);
    }
    if (!is_array($input) || !isset($input['action']) || !is_string($input['action']) || !in_array($input['action'], ['name', 'password'], true)) {
        respond(['message' => 'Choose a name or password update.'], 422);
    }
    $action = $input['action'];
    $allowed = $action === 'name' ? ['action', 'name'] : ['action', 'currentPassword', 'password', 'confirmPassword'];
    if (array_diff(array_keys($input), $allowed)) {
        respond(['message' => 'Only your name and password can be changed here.'], 422);
    }
    $name = trim(stringInput($input, 'name'));
    $password = stringInput($input, 'password');
    $currentPassword = stringInput($input, 'currentPassword');
    if ($action === 'name' && ($name === '' || strlen($name) > 150 || preg_match('//u', $name) !== 1 || preg_match('/[\x00-\x1F\x7F]/', $name))) {
        respond(['message' => 'Enter a name up to 150 UTF-8 bytes, without control characters.'], 422);
    }
    if ($action === 'password') {
        if (!passwordValid($password) || $password !== stringInput($input, 'confirmPassword')) {
            respond(['message' => 'Use matching passwords between 8 and 72 bytes.'], 422);
        }
        if ($currentPassword === '' || strlen($currentPassword) > 72 || strpos($currentPassword, "\0") !== false) {
            respond(['message' => 'Enter your current password.'], 422);
        }
        if (($_SESSION['profile_password_lock_until'] ?? 0) > time()) {
            respond(['message' => 'Too many current-password attempts. Try again in 15 minutes.'], 429);
        }
    }
    $connection = database();
    $connection->beginTransaction();
    $statement = $connection->prepare('SELECT id,name,username,email,role,status,password_hash FROM users WHERE id = ? FOR UPDATE');
    $statement->execute([$user['id']]);
    $record = $statement->fetch();
    if (!$record || $record['status'] !== 'active' || !hash_equals($_SESSION['credential_version'], hash('sha256', $record['password_hash']))) {
        $connection->rollBack();
        respond(['message' => 'Your session has ended. Sign in again.'], 401);
    }
    if ($action === 'name') {
        $connection->prepare('UPDATE users SET name = ? WHERE id = ?')->execute([$name, $record['id']]);
        $record['name'] = $name;
    } else {
        if (!password_verify($currentPassword, $record['password_hash'])) {
            $connection->rollBack();
            $_SESSION['profile_password_failures'] = ($_SESSION['profile_password_failures'] ?? 0) + 1;
            if ($_SESSION['profile_password_failures'] >= 5) {
                $_SESSION['profile_password_lock_until'] = time() + 900;
                $_SESSION['profile_password_failures'] = 0;
            }
            respond(['message' => 'Current password is incorrect.'], 422);
        }
        if (password_verify($password, $record['password_hash'])) {
            $connection->rollBack();
            respond(['message' => 'Choose a new password different from your current password.'], 422);
        }
        $record['password_hash'] = password_hash($password, PASSWORD_DEFAULT);
        $connection->prepare('UPDATE users SET password_hash = ? WHERE id = ?')->execute([$record['password_hash'], $record['id']]);
        $connection->prepare('UPDATE password_reset_tokens SET used_at = UTC_TIMESTAMP() WHERE user_id = ? AND used_at IS NULL')->execute([$record['id']]);
    }
    $connection->commit();
    if ($action === 'password') {
        $_SESSION['credential_version'] = hash('sha256', $record['password_hash']);
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
        unset($_SESSION['profile_password_failures'], $_SESSION['profile_password_lock_until']);
        session_regenerate_id(true);
    }
    respond(['user' => publicUser($record), 'message' => $action === 'name' ? 'Name updated.' : 'Password updated. Your other sessions will need to sign in again.']);
} catch (Throwable $failure) {
    if (isset($connection) && $connection->inTransaction()) $connection->rollBack();
    error_log('South Steak Station profile: ' . $failure->getMessage());
    respond(['message' => 'Unable to update your profile. Check database settings and server logs.'], 500);
}
