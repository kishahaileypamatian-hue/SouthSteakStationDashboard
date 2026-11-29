<?php

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit('CLI only.');
}

require_once __DIR__ . '/api/feedback-model.php';

$config = require __DIR__ . '/api/config.php';

if (FEEDBACK_MODEL_VERSION !== 'en-tl-lexicon-v2') {
    exit("Unexpected model version. Reclassification cancelled.\n");
}

$commit = in_array('--commit', $argv, true);

$dsn = sprintf(
    'mysql:host=%s;port=%s;dbname=%s;charset=utf8mb4',
    $config['db_host'],
    $config['db_port'],
    $config['db_name']
);

$pdo = new PDO(
    $dsn,
    $config['db_user'],
    $config['db_password'],
    [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC
    ]
);

try {
    $pdo->beginTransaction();

    // Use the same import lock as the existing feedback importer.
    $lock = $pdo->query(
        'SELECT id FROM feedback_import_lock
         WHERE id = 1 FOR UPDATE'
    )->fetchColumn();

    if (!$lock) {
        throw new RuntimeException('Feedback import lock is missing.');
    }

    $hub = (int) $pdo->query(
        "SELECT id FROM hubs
         WHERE code = 'sucat' AND is_active = 1"
    )->fetchColumn();

    if (!$hub) {
        throw new RuntimeException('Sucat hub was not found.');
    }

    $statement = $pdo->prepare(
        'SELECT id, review_text, keywords
         FROM customer_reviews
         WHERE hub_id = ?
         ORDER BY id ASC
         FOR UPDATE'
    );

    $statement->execute([$hub]);
    $reviews = $statement->fetchAll();

    $findLatest = $pdo->prepare(
        'SELECT id, sentiment, model_name, model_version
         FROM sentiment_results
         WHERE review_id = ?
         ORDER BY id DESC
         LIMIT 1
         FOR UPDATE'
    );

    $findExistingV2 = $pdo->prepare(
        'SELECT id FROM sentiment_results
         WHERE review_id = ?
           AND model_version = ?
         LIMIT 1'
    );

    $insertSentiment = $pdo->prepare(
        'INSERT INTO sentiment_results
         (review_id, sentiment, score, model_name,
          model_version, analyzed_at)
         VALUES (?, ?, ?, ?, ?, UTC_TIMESTAMP())'
    );

    $insertDetails = $pdo->prepare(
        'INSERT INTO sentiment_details
         (result_id, needs_review, evidence_json)
         VALUES (?, 1, ?)'
    );

    $counts = [
        'positive' => 0,
        'neutral' => 0,
        'negative' => 0
    ];

    $processed = 0;
    $changed = 0;
    $unchanged = 0;
    $skippedManual = 0;
    $skippedExisting = 0;
    $skippedOther = 0;

    echo "SENTIMENT RECLASSIFICATION" . PHP_EOL;
    echo "Model: " . FEEDBACK_MODEL_VERSION . PHP_EOL;
    echo "Mode: " . ($commit ? 'COMMIT' : 'PREVIEW') . PHP_EOL;
    echo str_repeat('=', 75) . PHP_EOL;

    foreach ($reviews as $review) {

        $reviewId = (int) $review['id'];

        $findLatest->execute([$reviewId]);
        $latest = $findLatest->fetch();

        // Preserve owner-confirmed or corrected classifications.
        if ($latest && (int) $latest['id'] !== 66 && (
            $latest['model_version'] === 'manual-v1' ||
            $latest['model_name'] === 'Owner review'
        )) {
            $skippedManual++;

            echo "Review {$reviewId}: "
                . "SKIPPED - Owner verified" . PHP_EOL;

            continue;
        }

        // Prevent duplicate V2 classifications.
        $findExistingV2->execute([
            $reviewId,
            FEEDBACK_MODEL_VERSION
        ]);

        if ($findExistingV2->fetchColumn()) {
            $skippedExisting++;

            echo "Review {$reviewId}: "
                . "SKIPPED - V2 already exists" . PHP_EOL;

            continue;
        }

        // Only migrate reviews whose latest result is V1.
            if (!$latest || (
                $latest['model_version'] !== 'en-tl-lexicon-v1' &&
                (int) $latest['id'] !== 66
            )) {

            $skippedOther++;

            echo "Review {$reviewId}: "
                . "SKIPPED - Unexpected previous model" . PHP_EOL;

            continue;
        }

        $analysis = feedbackSentiment(
            $review['review_text'],
            $review['keywords'] ?? ''
        );

        $newLabel = $analysis['label'];
        $oldLabel = $latest['sentiment'];

        $analysis['previousResultId'] = (int) $latest['id'];
        $analysis['previousModelVersion'] = $latest['model_version'];

        $counts[$newLabel]++;
        $processed++;

        if ($oldLabel !== $newLabel) {
            $changed++;
            $status = 'CHANGED';
        } else {
            $unchanged++;
            $status = 'UNCHANGED';
        }

        if ($commit) {
            $insertSentiment->execute([
                $reviewId,
                $newLabel,
                $analysis['score'],
                'English-Taglish lexicon',
                FEEDBACK_MODEL_VERSION
            ]);

            $resultId = (int) $pdo->lastInsertId();

            $insertDetails->execute([
                $resultId,
                json_encode(
                    $analysis,
                    JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR
                )
            ]);
        }

        echo "Review {$reviewId}: "
            . "{$oldLabel} -> {$newLabel}"
            . " | {$status}" . PHP_EOL;
    }

    if ($commit) {
        $pdo->commit();
    } else {
        $pdo->rollBack();
    }

    echo PHP_EOL . str_repeat('=', 75) . PHP_EOL;
    echo "RECLASSIFICATION SUMMARY" . PHP_EOL;

    echo "Total reviews: " . count($reviews) . PHP_EOL;
    echo "Processed: " . $processed . PHP_EOL;
    echo "Positive: " . $counts['positive'] . PHP_EOL;
    echo "Neutral: " . $counts['neutral'] . PHP_EOL;
    echo "Negative: " . $counts['negative'] . PHP_EOL;

    echo "Changed labels: " . $changed . PHP_EOL;
    echo "Unchanged labels: " . $unchanged . PHP_EOL;

    echo "Skipped owner-verified: "
        . $skippedManual . PHP_EOL;

    echo "Skipped existing V2: "
        . $skippedExisting . PHP_EOL;

    echo "Skipped unexpected model: "
        . $skippedOther . PHP_EOL;

    echo PHP_EOL;

    if ($commit) {
        echo "SUCCESS: V2 classifications saved." . PHP_EOL;
        echo "Original V1 results preserved." . PHP_EOL;
    } else {
        echo "PREVIEW ONLY: No database records modified." . PHP_EOL;
        echo "Use --commit to save the results." . PHP_EOL;
    }

} catch (Throwable $error) {

    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }

    fwrite(
        STDERR,
        "ERROR: " . $error->getMessage() . PHP_EOL
    );

    exit(1);
}