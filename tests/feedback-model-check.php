<?php
require __DIR__ . '/../api/feedback-file.php';
require __DIR__ . '/../api/feedback-model.php';

$checks = 0;
function verifyFeedback(bool $condition, string $message): void
{
    global $checks;
    if (!$condition) throw new RuntimeException('Failed: ' . $message);
    $checks++;
    echo 'PASS ' . $message . PHP_EOL;
}

verifyFeedback(feedbackDate('2020-05-10',false,false,'2026-10-04') === '2020-05-10','Feedback before 2021 is accepted');
verifyFeedback(feedbackDate('45823',true,false,'2026-10-04') === '2025-06-15','Excel serial date uses the correct epoch');
verifyFeedback(feedbackDate('1',true,true,'2026-10-04') === '1904-01-02','1904 Excel date system');
verifyFeedback(feedbackDate('59',true,false,'2026-10-04') === '1900-02-28','1900 leap-year correction');
foreach ([['60',true],['45823.5',true],['2026-02-30',false],['10/04/2026',false],['2026-10-05',false],['45823',false]] as $case) {
    $rejected = false;
    try { feedbackDate($case[0],$case[1],false,'2026-10-04'); } catch (RuntimeException $failure) { $rejected = true; }
    verifyFeedback($rejected,'Reject invalid/ambiguous date ' . $case[0]);
}
verifyFeedback(feedbackSentiment('Great tender and juicy steak')['label'] === 'positive','Positive English feedback');
verifyFeedback(feedbackSentiment('Masarap malambot at sulit')['label'] === 'positive','Positive Tagalog feedback');
verifyFeedback(feedbackSentiment('Poor quality')['label'] === 'negative','Poor quality is negative');
verifyFeedback(feedbackSentiment('Matigas mahal mabagal')['label'] === 'negative','Negative Tagalog feedback');
verifyFeedback(feedbackSentiment('Not good')['label'] === 'negative','Simple English negation');
verifyFeedback(feedbackSentiment('Hindi masarap')['label'] === 'negative','Simple Tagalog negation');
verifyFeedback(feedbackSentiment('Never disappoints')['label'] === 'positive','Negated negative cue');
verifyFeedback(feedbackSentiment('Good but slow')['label'] === 'neutral','Balanced mixed opinion is neutral');
verifyFeedback(feedbackSentiment('Placed my order yesterday')['needsReview'],'Unrecognized text needs review');
verifyFeedback(feedbackSentiment('Great steak')['needsReview'],'Automatic labels remain provisional');
verifyFeedback(feedbackProducts('Ribeye and Wagyu') === ['ribeye','wagyu'],'Both products without duplicated reviews');
verifyFeedback(feedbackProducts('Rib-eye steak') === ['ribeye'],'Hyphenated Ribeye');
verifyFeedback(feedbackProducts('Great steak') === [],'Generic steak remains unassigned');
verifyFeedback(feedbackProducts('Ribeye','general') === [],'Explicit General overrides text match');
verifyFeedback(feedbackProducts('Ribeye','wagyu') === ['wagyu'],'Explicit product overrides text match');
$invalid = false;
try { feedbackProducts('','chicken'); } catch (RuntimeException $failure) { $invalid = true; }
verifyFeedback($invalid,'Unsupported product rejected');
$sheet = ['name' => 'Feedback','excelDates' => false,'date1904' => false,'rows' => [
    ['number' => 1,'cells' => ['DATE','NAME ','KEYWORDS','POST ']],
    ['number' => 2,'cells' => ['2020-05-10','','','Great Ribeye']],
    ['number' => 3,'cells' => ['','','','']],
    ['number' => 4,'cells' => ['2026-02-30','Name','','Bad steak']],
    ['number' => 5,'cells' => ['2025-01-01','Name','','']],
    ['number' => 6,'cells' => ['2025-01-01','Name','',['formula' => '1+1','cached' => '2']]],
]];
$grid = parseFeedbackGrid([$sheet],'2026-10-04',1);
verifyFeedback(count($grid['rows']) === 4 && $grid['blankRowsSkipped'] === 1,'Blank rows skipped, nonblank invalid rows retained');
verifyFeedback($grid['rows'][0]['status'] === 'accepted','Blank customer and keywords accepted');
verifyFeedback($grid['rows'][1]['status'] === 'rejected','Invalid review date rejected');
verifyFeedback($grid['rows'][2]['status'] === 'rejected','Blank post rejected');
verifyFeedback($grid['rows'][3]['status'] === 'rejected','Formula cells rejected');
$duplicate = $sheet;
$duplicate['rows'] = [['number' => 1,'cells' => ['DATE','NAME','KEYWORDS','POST']],['number' => 2,'cells' => ['2020-05-10','','','  great   ribeye ']]];
$duplicateGrid = parseFeedbackGrid([$duplicate],'2026-10-04',1);
verifyFeedback($grid['rows'][0]['fingerprint'] === $duplicateGrid['rows'][0]['fingerprint'],'Duplicate fingerprint ignores case and extra whitespace');
$csv = tempnam(sys_get_temp_dir(),'feedback-check-');
file_put_contents($csv,"\xEF\xBB\xBFDATE,NAME,KEYWORDS,POST\n2025-01-01,Name,,\"Great steak,\nstill juicy\"\n");
try {
    $parsed = parseFeedbackGrid(readFeedbackFile($csv,'csv'),'2026-10-04',1);
    verifyFeedback(count($parsed['rows']) === 1 && strpos($parsed['rows'][0]['post'],"\n") !== false,'UTF-8 BOM and quoted multiline CSV');
} finally { unlink($csv); }
if (!empty($argv[1])) {
    $actual = parseFeedbackGrid(readFeedbackFile($argv[1],'xlsx'),'2026-10-04',1);
    $accepted = array_filter($actual['rows'],function ($row) { return $row['status'] === 'accepted'; });
    verifyFeedback(count($actual['rows']) === 65 && count($accepted) === 65,'Provided workbook: 65 valid feedback rows');
    verifyFeedback(min(array_column($accepted,'date')) === '2020-05-10' && max(array_column($accepted,'date')) === '2025-06-27','Provided workbook date range');
}
echo 'PASS ' . $checks . ' feedback model/file checks' . PHP_EOL;
