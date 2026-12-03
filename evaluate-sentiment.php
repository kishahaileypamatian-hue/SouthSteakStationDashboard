<?php

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit('CLI only.');
}

require_once __DIR__ . '/api/feedback-model.php';

$config = require __DIR__ . '/api/config.php';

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

$sql = "
    SELECT
        r.id,
        r.review_date,
        r.review_text,
        r.keywords,
        s.sentiment AS v1_sentiment,
        s.score AS v1_score
    FROM customer_reviews r
    LEFT JOIN sentiment_results s
        ON s.id = (
            SELECT MIN(sr.id)
            FROM sentiment_results sr
            WHERE sr.review_id = r.id
              AND sr.model_version = 'en-tl-lexicon-v1'
        )
    WHERE r.hub_id = 1
    ORDER BY r.id ASC
";

$reviews = $pdo->query($sql)->fetchAll();

if (count($reviews) !== 65 ||
    array_map('intval', array_column($reviews, 'id')) !== range(1, 65)) {
    exit("Dataset mismatch. Expected original review IDs 1 through 65." . PHP_EOL);
}

$labels = ['positive', 'neutral', 'negative'];

$v1Counts = array_fill_keys($labels, 0);
$v2Counts = array_fill_keys($labels, 0);

$v1Correct = 0;
$v2Correct = 0;

$improved = 0;
$regressed = 0;
$unchanged = 0;

$total = count($reviews);

echo "SENTIMENT ALGORITHM EVALUATION" . PHP_EOL;
echo "Current model: " . FEEDBACK_MODEL_VERSION . PHP_EOL;
echo "Total reviews: " . $total . PHP_EOL;
echo str_repeat('=', 75) . PHP_EOL;

foreach ($reviews as $review) {

    // All 65 submitted human reference labels were positive.
// Sentiment Analysis Evaluation
// DEFENSE: SENTIMENT EVALUATION REFERENCE LABELS
// Compares automated sentiment predictions against
// submitted human reference classifications.
// All 65 reference labels in this evaluation are positive.
// The dataset is imbalanced and does not establish
// reliable negative or neutral classification performance.
    $expected = 'positive';

    $v1 = $review['v1_sentiment'];

    if (!in_array($v1, $labels, true)) {
        exit(
            "Missing or invalid V1 prediction for review ID "
            . $review['id'] . PHP_EOL
        );
    }
// Word Cloud
// DEFENSE: SENTIMENT CLASSIFICATION EVALUATION
// Executes the current bilingual sentiment algorithm.
// Retrieves its predicted label and mathematical score.
// Compares the result with the human reference label.
// Also compares the current and previous algorithm versions.
    $result = feedbackSentiment(
        $review['review_text'],
        $review['keywords'] ?? ''
    );

    $v2 = $result['label'];

    $v1Counts[$v1]++;
    $v2Counts[$v2]++;

// Word Cloud
// DEFENSE: SENTIMENT CORRECT CLASSIFICATION
// A prediction is correct when predicted label
// equals the human reference label.
// Counts correct predictions separately for V1 and V2.
    $v1Pass = $v1 === $expected;
    $v2Pass = $v2 === $expected;

    if ($v1Pass) {
        $v1Correct++;
    }

    if ($v2Pass) {
        $v2Correct++;
    }

    if (!$v1Pass && $v2Pass) {
        $status = 'IMPROVED';
        $improved++;
    } elseif ($v1Pass && !$v2Pass) {
        $status = 'REGRESSED';
        $regressed++;
    } else {
        $status = 'UNCHANGED';
        $unchanged++;
    }

    echo PHP_EOL;
    echo "Review ID: " . $review['id'] . PHP_EOL;
    echo "Feedback: " . $review['review_text'] . PHP_EOL;
    echo "Human label: " . $expected . PHP_EOL;
    echo "V1 prediction: " . $v1 . PHP_EOL;
    echo "V2 prediction: " . $v2 . PHP_EOL;
    echo "V2 score: " . $result['score'] . PHP_EOL;
    echo "Status: " . $status . PHP_EOL;

    if (!$v2Pass) {
        echo "V2 MISCLASSIFICATION" . PHP_EOL;
    }
}

// Sentiment Analysis
// DEFENSE: SENTIMENT ACCURACY MATHEMATICAL EQUATION
// Formula: Accuracy = correct predictions / total reviews * 100.
//
// Example:
// 64 correct predictions / 65 reviews * 100
// = 98.46% classification accuracy.
//
// The example assumes all 65 reference labels are positive.
// Accuracy is different from the normalized sentiment score.
// Because the reference dataset contains only positive labels,
// accuracy alone cannot establish multiclass effectiveness.
$v1Accuracy = ($v1Correct / $total) * 100;
$v2Accuracy = ($v2Correct / $total) * 100;

echo PHP_EOL . str_repeat('=', 75) . PHP_EOL;

echo "FINAL EVALUATION SUMMARY" . PHP_EOL;
echo "Total reviews: " . $total . PHP_EOL;

echo PHP_EOL;
echo "VERSION 1" . PHP_EOL;
echo "Positive: " . $v1Counts['positive'] . PHP_EOL;
echo "Neutral: " . $v1Counts['neutral'] . PHP_EOL;
echo "Negative: " . $v1Counts['negative'] . PHP_EOL;
echo "Correct: " . $v1Correct . PHP_EOL;
echo "Incorrect: " . ($total - $v1Correct) . PHP_EOL;
echo "Accuracy: " . round($v1Accuracy, 2) . "%" . PHP_EOL;

echo PHP_EOL;
echo "VERSION 2" . PHP_EOL;
echo "Positive: " . $v2Counts['positive'] . PHP_EOL;
echo "Neutral: " . $v2Counts['neutral'] . PHP_EOL;
echo "Negative: " . $v2Counts['negative'] . PHP_EOL;
echo "Correct: " . $v2Correct . PHP_EOL;
echo "Incorrect: " . ($total - $v2Correct) . PHP_EOL;
echo "Accuracy: " . round($v2Accuracy, 2) . "%" . PHP_EOL;

echo PHP_EOL;
echo "MODEL COMPARISON" . PHP_EOL;
echo "Improved classifications: " . $improved . PHP_EOL;
echo "Regressed classifications: " . $regressed . PHP_EOL;
echo "Unchanged classifications: " . $unchanged . PHP_EOL;

echo "Accuracy improvement: "
    . round($v2Accuracy - $v1Accuracy, 2)
    . " percentage points" . PHP_EOL;

echo PHP_EOL;
echo "Evaluation completed. No database records modified." . PHP_EOL;