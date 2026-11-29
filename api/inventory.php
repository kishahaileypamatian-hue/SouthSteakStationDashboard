<?php
require __DIR__ . '/session.php';
require __DIR__ . '/inventory-model.php';

try {
    $user = requireActiveUser();
    $method = $_SERVER['REQUEST_METHOD'];
    if (!in_array($method, ['GET','POST'], true)) {
        header('Allow: GET, POST');
        respond(['message' => 'Use GET or POST for inventory.'], 405);
    }
    $connection = database();
    $today = (new DateTimeImmutable('now', new DateTimeZone('Asia/Manila')))->format('Y-m-d');
    $hub = (int) $connection->query("SELECT id FROM hubs WHERE code = 'sucat' AND is_active = 1")->fetchColumn();
    if (!$hub) {
        throw new InvalidArgumentException('The Sucat hub is not configured.');
    }
    $products = $connection->query("SELECT id,code,name,quantity_unit FROM products WHERE code IN ('ribeye','wagyu') AND is_active = 1 ORDER BY id")->fetchAll();
    $ready = true;
    try {
        $connection->query('SELECT snapshot_id FROM inventory_count_details LIMIT 0');
    } catch (PDOException $failure) {
        if ($failure->getCode() !== '42S02') {
            throw $failure;
        }
        $ready = false;
    }
    if ($method === 'GET') {
        $start = $_GET['start'] ?? substr($today, 0, 7) . '-01';
        $end = $_GET['end'] ?? $today;
        if (!is_string($start) || !is_string($end)) {
            throw new InvalidArgumentException('Choose a valid date range.');
        }
        inventoryDate($start);
        inventoryDate($end);
        if ($start < '2021-01-01' || $start > $end || $end > $today) {
            throw new InvalidArgumentException('Choose a date range from 2021 through today.');
        }
        $output = [];
        $history = [];
        $countsHistory = [];
        $chart = [];
        if ($ready) {
            $connection->beginTransaction();
            foreach ($products as $product) {
                $statement = $connection->prepare("SELECT s.*,d.count_timing,d.notes FROM inventory_snapshots s INNER JOIN inventory_count_details d ON d.snapshot_id = s.id WHERE s.hub_id = ? AND s.product_id = ? AND s.source_type = 'physical_count' AND s.snapshot_date <= ? ORDER BY s.snapshot_date");
                $statement->execute([$hub,$product['id'],$end]);
                $counts = $statement->fetchAll();
                $earliest = $counts ? $counts[0]['snapshot_date'] : $end;
                $statement = $connection->prepare('SELECT id,movement_at,movement_type,quantity_change,notes FROM inventory_movements WHERE hub_id = ? AND product_id = ? AND movement_at >= ? AND movement_at < ? ORDER BY movement_at,id');
                $statement->execute([$hub,$product['id'],min($earliest,$start) . ' 00:00:00',inventoryDate($end)->modify('+1 day')->format('Y-m-d') . ' 00:00:00']);
                $movements = $statement->fetchAll();
                $statement = $connection->prepare('SELECT sale_date,quantity,data_status FROM daily_sales WHERE hub_id = ? AND product_id = ? AND sale_date >= ? AND sale_date <= ? ORDER BY sale_date');
                $statement->execute([$hub,$product['id'],$earliest,$end]);
                $sales = $statement->fetchAll();
                $balance = inventoryBalance($counts,$movements,$sales,$end);
                $output[] = array_merge(['id' => $product['code'],'label' => $product['name']], $balance);
                foreach ($movements as $movement) {
                    if (substr($movement['movement_at'],0,10) >= $start) {
                        $history[] = ['id' => (int) $movement['id'],'date' => substr($movement['movement_at'],0,10),'product' => $product['code'],'label' => $product['name'],'type' => $movement['movement_type'],'kg' => (float) $movement['quantity_change'],'notes' => $movement['notes']];
                    }
                }
                foreach ($counts as $count) {
                    if ($count['snapshot_date'] >= $start) {
                        $countsHistory[] = ['id' => (int) $count['id'],'date' => $count['snapshot_date'],'product' => $product['code'],'label' => $product['name'],'timing' => $count['count_timing'],'kg' => (float) $count['quantity_on_hand'],'notes' => $count['notes']];
                    }
                }
                $span = inventoryDate($start)->diff(inventoryDate($end))->days;
                for ($date = inventoryDate($start); $date->format('Y-m-d') <= $end; $date = $date->modify('+1 day')) {
                    $day = $date->format('Y-m-d');
                    if ($span <= 90 || $day === $end || $date->format('d') === $date->format('t')) {
                        $point = inventoryBalance($counts,$movements,$sales,$day);
                        $chart[] = ['date' => $day,'product' => $product['code'],'kg' => $point['kg']];
                    }
                }
            }
            $connection->commit();
        }
        usort($history,function ($a,$b) { return strcmp($b['date'],$a['date']) ?: $b['id'] <=> $a['id']; });
        usort($countsHistory,function ($a,$b) { return strcmp($b['date'],$a['date']) ?: $b['id'] <=> $a['id']; });
        respond(['schemaReady' => $ready,'canEdit' => $user['role'] === 'owner','today' => $today,'range' => ['start' => $start,'end' => $end],'products' => array_map(function ($p) { return ['id' => $p['code'],'label' => $p['name']]; }, $products),'balances' => $output,'movements' => $history,'counts' => $countsHistory,'inventory' => $chart]);
    }
    if ($user['role'] !== 'owner') {
        respond(['message' => 'Only the owner can record inventory.'], 403);
    }
    if (!hash_equals($_SESSION['csrf_token'], $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '')) {
        respond(['message' => 'Session verification failed. Refresh and try again.'], 403);
    }
    if (!$ready) {
        throw new InvalidArgumentException('Import database/inventory-count-update.sql first.');
    }
    $input = json_decode(file_get_contents('php://input'),true);
    if (!is_array($input)) {
        throw new InvalidArgumentException('Enter inventory details.');
    }
    $code = $input['product'] ?? '';
    $selected = array_values(array_filter($products,function ($p) use ($code) { return $p['code'] === $code; }));
    if (count($selected) !== 1 || $selected[0]['quantity_unit'] !== 'kg') {
        throw new InvalidArgumentException('Choose an active product measured in kg.');
    }
    $productId = (int) $selected[0]['id'];
    $date = $input['date'] ?? '';
    if (!is_string($date)) {
        throw new InvalidArgumentException('Choose a valid date.');
    }
    inventoryDate($date);
    if ($date < '2021-01-01' || $date > $today) {
        throw new InvalidArgumentException('Choose a date from 2021 through today.');
    }
    $action = $input['action'] ?? '';
    if (!in_array($action,['count','restock','spoilage','adjustment'],true)) {
        throw new InvalidArgumentException('Choose a supported inventory action.');
    }
    $grams = inventoryGrams($input['quantity'] ?? null,$action === 'count');
    $notes = $input['notes'] ?? '';
    if (!is_string($notes) || strlen($notes) > 2000) {
        throw new InvalidArgumentException('Notes must contain at most 2000 bytes.');
    }
    $notes = trim($notes);
    if (in_array($action,['spoilage','adjustment'],true) && $notes === '') {
        throw new InvalidArgumentException('Enter a reason for the loss or correction.');
    }
    $connection->beginTransaction();
    $lock = $connection->prepare('SELECT id FROM products WHERE id = ? FOR UPDATE');
    $lock->execute([$productId]);
    if ($action === 'count') {
        $timing = $input['timing'] ?? '';
        if (!in_array($timing,['before_opening','after_closing'],true) || ($input['verified'] ?? false) !== true) {
            throw new InvalidArgumentException('Select the count timing and confirm this is a physical count.');
        }
        $statement = $connection->prepare("SELECT s.id,s.quantity_on_hand,d.count_timing,d.notes FROM inventory_snapshots s LEFT JOIN inventory_count_details d ON d.snapshot_id = s.id WHERE s.hub_id = ? AND s.product_id = ? AND s.snapshot_date = ? AND s.source_type = 'physical_count'");
        $statement->execute([$hub,$productId,$date]);
        $existing = $statement->fetch();
        if ($existing) {
            if ((int) round((float) $existing['quantity_on_hand'] * 1000) !== $grams || $existing['count_timing'] !== $timing || ($existing['notes'] ?? '') !== $notes) {
                $connection->rollBack();
                respond(['message' => 'A different physical count already exists for this product and date. Existing records were preserved. Verify the entry or record a count on the next actual count date.'],409);
            }
        } else {
            $statement = $connection->prepare("INSERT INTO inventory_snapshots (hub_id,product_id,snapshot_date,quantity_on_hand,source_type,recorded_by) VALUES (?,?,?,?,'physical_count',?)");
            $statement->execute([$hub,$productId,$date,number_format($grams / 1000,3,'.',''),$user['id']]);
            $id = (int) $connection->lastInsertId();
            $statement = $connection->prepare('INSERT INTO inventory_count_details (snapshot_id,count_timing,notes) VALUES (?,?,?)');
            $statement->execute([$id,$timing,$notes]);
        }
    } else {
        $key = $input['requestId'] ?? '';
        if (!is_string($key) || !preg_match('/^[a-zA-Z0-9-]{16,80}$/D',$key)) {
            throw new InvalidArgumentException('Refresh the page to create a valid transaction identifier.');
        }
        $eventKey = 'manual-stock:' . $key;
        $direction = $input['direction'] ?? '';
        if ($action === 'adjustment' && !in_array($direction,['increase','decrease'],true)) {
            throw new InvalidArgumentException('Choose increase or decrease for the correction.');
        }
        $signed = ($action === 'spoilage' || ($action === 'adjustment' && $direction === 'decrease')) ? -$grams : $grams;
        $statement = $connection->prepare('SELECT hub_id,product_id,movement_at,movement_type,quantity_change,notes FROM inventory_movements WHERE event_key = ?');
        $statement->execute([$eventKey]);
        $existing = $statement->fetch();
        if ($existing) {
            if ((int) $existing['hub_id'] !== $hub || (int) $existing['product_id'] !== $productId || substr($existing['movement_at'],0,10) !== $date || $existing['movement_type'] !== $action || (int) round((float) $existing['quantity_change'] * 1000) !== $signed || ($existing['notes'] ?? '') !== $notes) {
                $connection->rollBack();
                respond(['message' => 'This request identifier was already used for another transaction. Reload the page before recording a new transaction.'],409);
            }
        } else {
            $statement = $connection->prepare('INSERT INTO inventory_movements (hub_id,product_id,movement_at,movement_type,quantity_change,event_key,notes,recorded_by) VALUES (?,?,?,?,?,?,?,?)');
            $statement->execute([$hub,$productId,$date . ' 12:00:00',$action,number_format($signed / 1000,3,'.',''),$eventKey,$notes,$user['id']]);
        }
    }
    $connection->commit();
    respond(['message' => isset($existing) && $existing ? 'This entry was already recorded. No duplicate was added.' : 'Inventory entry recorded.']);
} catch (InvalidArgumentException $failure) {
    if (isset($connection) && $connection->inTransaction()) {
        $connection->rollBack();
    }
    respond(['message' => $failure->getMessage()],422);
} catch (Throwable $failure) {
    if (isset($connection) && $connection->inTransaction()) {
        $connection->rollBack();
    }
    error_log('Inventory API: ' . $failure->getMessage());
    respond(['message' => 'Inventory could not be saved or loaded. Check the database migration and PHP server log.'],500);
}
