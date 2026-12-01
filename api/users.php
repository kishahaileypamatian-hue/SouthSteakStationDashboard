<?php

require __DIR__ . '/session.php';

try {
    $user = requireActiveUser();

    if ($user['role'] !== 'owner') {
        respond([
            'message' => 'Only owners can manage users.'
        ], 403);
    }

    $connection = database();
    $method = $_SERVER['REQUEST_METHOD'];

    // Retrieve all registered accounts.
    if ($method === 'GET') {
        $statement = $connection->query(
            "SELECT id, name, username, email,
                    role, status, created_at
             FROM users
             ORDER BY
                CASE WHEN status = 'pending'
                     THEN 0 ELSE 1 END,
                created_at DESC"
        );

        respond([
            'users' => $statement->fetchAll()
        ]);
    }

    if ($method !== 'POST') {
        header('Allow: GET, POST');

        respond([
            'message' => 'Method not allowed.'
        ], 405);
    }

    // Verify CSRF token.
    $csrf = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';

    if (!is_string($csrf) ||
        !hash_equals($_SESSION['csrf_token'], $csrf)) {
        respond([
            'message' => 'Session verification failed.'
        ], 403);
    }

    $raw = file_get_contents(
        'php://input', false, null, 0, 4097
    );

    if ($raw === false || strlen($raw) > 4096) {
        respond([
            'message' => 'Invalid request size.'
        ], 413);
    }

    try {
        $input = json_decode(
            $raw, true, 8, JSON_THROW_ON_ERROR
        );
    } catch (JsonException $failure) {
        respond([
            'message' => 'Invalid request data.'
        ], 400);
    }

    if (!is_array($input)) {
        respond([
            'message' => 'Invalid request data.'
        ], 400);
    }

    $action = $input['action'] ?? '';
    $targetId = $input['userId'] ?? '';

    if ((!is_string($targetId) &&
         !is_int($targetId)) ||
        !ctype_digit((string) $targetId) ||
        (int) $targetId < 1) {
        respond([
            'message' => 'Invalid user ID.'
        ], 422);
    }
    
    $allowedActions = [
        'approve',
        'reject',
        'deactivate',
        'reactivate',
        'promote',
        'demote',
        'reset-link',
        'delete'
    ];

    if (!in_array($action, $allowedActions, true)) {
        respond([
            'message' => 'Invalid account action.'
        ], 422);
    }

    $connection->beginTransaction();

    // Recheck the owner's authorization.
    $statement = $connection->prepare(
        'SELECT id, role, status, password_hash
         FROM users
         WHERE id = ?
         FOR UPDATE'
    );

    $statement->execute([$user['id']]);
    $owner = $statement->fetch();

    if (!$owner ||
        $owner['role'] !== 'owner' ||
        $owner['status'] !== 'active' ||
        !hash_equals(
            $_SESSION['credential_version'],
            hash('sha256', $owner['password_hash'])
        )) {
        $connection->rollBack();

        respond([
            'message' => 'Your authorization has changed. Sign in again.'
        ], 403);
    }

    // Retrieve and lock the selected account.
    $statement = $connection->prepare(
        'SELECT id, email, role, status
         FROM users
         WHERE id = ?
         FOR UPDATE'
    );

    $statement->execute([$targetId]);
    $target = $statement->fetch();

    if (!$target) {
        $connection->rollBack();

        respond([
            'message' => 'User not found.'
        ], 404);
    }

    // Protect existing owner accounts.
// Prevent owners from modifying their own account.
if ((string) $target['id'] === (string) $owner['id']) {
    $connection->rollBack();

    respond([
        'message' => 'You cannot manage your own account here.'
    ], 403);
}

// Restrict actions available for existing owners.
if ($target['role'] === 'owner' &&
    !in_array($action, [
        'demote',
        'deactivate',
        'reactivate',
        'reset-link'
    ], true)) {

    $connection->rollBack();

    respond([
        'message' => 'This action is not available for owner accounts.'
    ], 422);
}

// Only owner accounts can be downgraded.
if ($action === 'demote' && $target['role'] !== 'owner') {
    $connection->rollBack();

    respond([
        'message' => 'This account is already a staff account.'
    ], 422);
}

// Require password confirmation for sensitive actions.
$requiresPassword =
    $action === 'promote' ||
    $action === 'demote' ||
    $action === 'delete' ||
    $target['role'] === 'owner';

if ($requiresPassword) {

    if (($_SESSION['promotion_lock_until'] ?? 0) > time()) {
        $connection->rollBack();

        respond([
            'message' => 'Too many password attempts. Try again in 15 minutes.'
        ], 429);
    }

    $password = $input['currentPassword'] ?? '';

    if (!is_string($password) ||
        $password === '' ||
        strlen($password) > 72 ||
        strpos($password, "\0") !== false ||
        !password_verify($password, $owner['password_hash'])) {

        $connection->rollBack();

        $_SESSION['promotion_failures'] =
            ($_SESSION['promotion_failures'] ?? 0) + 1;

        if ($_SESSION['promotion_failures'] >= 5) {
            $_SESSION['promotion_lock_until'] = time() + 900;
            $_SESSION['promotion_failures'] = 0;
        }

        respond([
            'message' => 'Your current password is incorrect.'
        ], 422);
    }

    unset(
        $_SESSION['promotion_failures'],
        $_SESSION['promotion_lock_until']
    );
}


/* =========================================
   PERMANENT ACCOUNT DELETION
   ========================================= */

if ($action === 'delete') {

    // Only disabled staff accounts may be deleted.
    if (
        $target['role'] !== 'staff' ||
        $target['status'] !== 'disabled'
    ) {
        $connection->rollBack();

        respond([
            'message' =>
                'Only disabled staff accounts can be permanently deleted.'
        ], 422);
    }

    // Check all business records associated with the user.
    $dependencies = [
        'import_batches' =>
            'imported_by',

        'import_issues' =>
            'resolved_by',

        'inventory_movements' =>
            'recorded_by',

        'inventory_snapshots' =>
            'recorded_by',

        'replenishment_recommendations' =>
            'reviewed_by',

        'sentiment_details' =>
            'reviewed_by'
    ];

    $linkedRecords = [];

    foreach ($dependencies as $table => $column) {

        $statement = $connection->prepare(
            "SELECT COUNT(*)
             FROM `{$table}`
             WHERE `{$column}` = ?"
        );

        $statement->execute([$targetId]);

        $count = (int) $statement->fetchColumn();

        if ($count > 0) {
            $linkedRecords[$table] = $count;
        }
    }

    // Preserve historical business records and audit history.
    if (!empty($linkedRecords)) {

        $connection->rollBack();

        respond([
            'message' =>
                'This account cannot be permanently deleted because it is associated with business records. Keep the account disabled to preserve its audit history.',

            'linkedRecords' => $linkedRecords

        ], 409);
    }

    try {

        // Remove password reset tokens belonging to the account.
        $statement = $connection->prepare(
            'DELETE FROM password_reset_tokens
             WHERE user_id = ?'
        );

        $statement->execute([$targetId]);

        // Permanently delete the disabled staff account.
        $statement = $connection->prepare(
            "DELETE FROM users
             WHERE id = ?
             AND role = 'staff'
             AND status = 'disabled'"
        );

        $statement->execute([$targetId]);

        if ($statement->rowCount() !== 1) {

            $connection->rollBack();

            respond([
                'message' =>
                    'The account status has changed. Refresh and try again.'
            ], 409);
        }

        $connection->commit();

    } catch (PDOException $failure) {

        if ($connection->inTransaction()) {
            $connection->rollBack();
        }

        if ((string) $failure->getCode() === '23000') {

            respond([
                'message' =>
                    'The account has related database records and cannot be permanently deleted.'
            ], 409);
        }

        throw $failure;
    }

    respond([
        'message' =>
            'Account permanently deleted successfully.'
    ]);
}


// Change account role.
if (in_array($action, ['promote', 'demote'], true)) {

    if ($action === 'promote' &&
        $target['status'] !== 'active') {

        $connection->rollBack();

        respond([
            'message' => 'Approve the account before upgrading its role.'
        ], 422);
    }

    $newRole = $action === 'promote'
        ? 'owner'
        : 'staff';

    $connection->prepare(
        'UPDATE users
         SET role = ?
         WHERE id = ?'
    )->execute([$newRole, $targetId]);

    // Revoke outstanding password reset links.
    $connection->prepare(
        'UPDATE password_reset_tokens
         SET used_at = UTC_TIMESTAMP()
         WHERE user_id = ?
         AND used_at IS NULL'
    )->execute([$targetId]);

    $connection->commit();

    respond([
        'message' => $action === 'promote'
            ? 'Account successfully upgraded to Owner.'
            : 'Account successfully downgraded to Staff.'
    ]);
}

    // Generate password reset link.
    if ($action === 'reset-link') {

        if ($target['status'] !== 'active') {
            $connection->rollBack();

            respond([
                'message' => 'The account must be active.'
            ], 422);
        }

        $token = bin2hex(random_bytes(32));

        $connection->prepare(
            'UPDATE password_reset_tokens
             SET used_at = UTC_TIMESTAMP()
             WHERE user_id = ?
             AND used_at IS NULL'
        )->execute([$targetId]);

        $connection->prepare(
            'INSERT INTO password_reset_tokens
             (user_id, token_hash, expires_at)
             VALUES (?, ?, DATE_ADD(
                 UTC_TIMESTAMP(), INTERVAL 30 MINUTE
             ))'
        )->execute([
            $targetId,
            hash('sha256', $token)
        ]);

        $connection->commit();

        $link = rtrim(
            configuration()['app_url'], '/'
        ) . '/forgot-password?email='
          . rawurlencode($target['email'])
          . '&token=' . $token;

        respond([
            'message' => 'Password reset link generated.',
            'resetLink' => $link,
            'expiresInMinutes' => 30
        ]);
    }
    // The acting owner remains active and cannot
// modify their own administrative access.
    // Allowed account status changes.
    $transitions = [
        'approve' => ['pending', 'active'],
        'reject' => ['pending', 'disabled'],
        'deactivate' => ['active', 'disabled'],
        'reactivate' => ['disabled', 'active']
    ];

    [$requiredStatus, $newStatus] =
        $transitions[$action];

    if ($target['status'] !== $requiredStatus) {
        $connection->rollBack();

        respond([
            'message' => 'Account status has changed. Refresh and try again.'
        ], 409);
    }

    $connection->prepare(
        'UPDATE users
         SET status = ?
         WHERE id = ?'
    )->execute([$newStatus, $targetId]);

    // Revoke reset links for disabled accounts.
    if ($newStatus === 'disabled') {
        $connection->prepare(
            'UPDATE password_reset_tokens
             SET used_at = UTC_TIMESTAMP()
             WHERE user_id = ?
             AND used_at IS NULL'
        )->execute([$targetId]);
    }

    $connection->commit();

    $messages = [
        'approve' => 'Account approved successfully.',
        'reject' => 'Registration rejected.',
        'deactivate' => 'Account deactivated.',
        'reactivate' => 'Account reactivated.'
    ];

    respond([
        'message' => $messages[$action]
    ]);

} catch (Throwable $failure) {

    if (isset($connection) &&
        $connection->inTransaction()) {
        $connection->rollBack();
    }

    error_log(
        'User management: ' . $failure->getMessage()
    );

    respond([
        'message' => 'Unable to manage users. Check the server log.'
    ], 500);
}