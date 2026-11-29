<?php
if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}
require __DIR__ . '/bootstrap.php';

function prompt(string $label): string
{
    fwrite(STDOUT, $label . ': ');
    return trim((string) fgets(STDIN));
}

try {
    $action = $argv[1] ?? '';
    $email = strtolower(trim($argv[2] ?? ''));
    if (!in_array($action, ['create-owner','activate','reset-link'], true) || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
        fwrite(STDERR, "Usage: php api/manage-users.php create-owner|activate|reset-link email\n");
        exit(1);
    }
    $connection = database();
    if ($action === 'create-owner') {
        $name = prompt('Name');
        $username = prompt('Username');
        $password = prompt('Password (visible in this local terminal)');
        $confirm = prompt('Confirm password');
        if ($name === '' || strlen($name) > 150 || !preg_match('/^[a-zA-Z0-9_.-]{3,80}$/D', $username) || !passwordValid($password) || $password !== $confirm) {
            throw new RuntimeException('Check your name, username, and matching 8–72 byte password.');
        }
        $connection->prepare("INSERT INTO users (name,username,email,password_hash,role,status) VALUES (?,?,?,?,'owner','active')")
            ->execute([$name, $username, $email, password_hash($password, PASSWORD_DEFAULT)]);
        fwrite(STDOUT, "Owner created. Sign in using this email and password.\n");
        exit;
    }
    $statement = $connection->prepare('SELECT id,status FROM users WHERE email = ?');
    $statement->execute([$email]);
    $user = $statement->fetch();
    if (!$user) {
        throw new RuntimeException('Account not found.');
    }
    if ($action === 'activate') {
        if ($user['status'] !== 'pending') {
            throw new RuntimeException('Only pending registrations can be activated with this command.');
        }
        $connection->prepare("UPDATE users SET status = 'active' WHERE id = ?")->execute([$user['id']]);
        fwrite(STDOUT, "Account activated.\n");
        exit;
    }
    if ($user['status'] !== 'active') {
        throw new RuntimeException('The account must be active.');
    }
    $token = bin2hex(random_bytes(32));
    $connection->beginTransaction();
    $connection->prepare('SELECT id FROM users WHERE id = ? FOR UPDATE')->execute([$user['id']]);
    $connection->prepare('UPDATE password_reset_tokens SET used_at = UTC_TIMESTAMP() WHERE user_id = ? AND used_at IS NULL')->execute([$user['id']]);
    $connection->prepare('INSERT INTO password_reset_tokens (user_id,token_hash,expires_at) VALUES (?,?,DATE_ADD(UTC_TIMESTAMP(), INTERVAL 30 MINUTE))')->execute([$user['id'], hash('sha256', $token)]);
    $connection->commit();
    fwrite(STDOUT, rtrim(configuration()['app_url'], '/') . '/forgot-password?email=' . rawurlencode($email) . '&token=' . $token . "\nValid for 30 minutes. Give this link only to the verified account holder. No email was sent.\n");
} catch (Throwable $failure) {
    if (isset($connection) && $connection->inTransaction()) {
        $connection->rollBack();
    }
    fwrite(STDERR, $failure->getMessage() . "\n");
    exit(1);
}
