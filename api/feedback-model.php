<?php
const FEEDBACK_MODEL_VERSION = 'en-tl-lexicon-v2';

function feedbackNormalize(string $text): string
{
    $text = str_replace(['’','‘'], "'", $text);
    $text = preg_replace('/\s+/u', ' ', trim($text));
    return function_exists('mb_strtolower') ? mb_strtolower($text, 'UTF-8') : strtolower($text);
}

function feedbackDate($value, bool $excel, bool $date1904, string $today): string
{
    if (!is_string($value) || trim($value) === '') {
        throw new RuntimeException('DATE is required.');
    }
    $value = trim($value);
    if ($excel && preg_match('/^\d{1,6}(?:\.\d+)?$/D', $value)) {
        $serial = (float) $value;
        if ($serial !== floor($serial) || (!$date1904 && $serial === 60.0)) {
            throw new RuntimeException('Use an Excel date without a time component.');
        }
        $epoch = new DateTimeImmutable($date1904 ? '1904-01-01' : ($serial < 60 ? '1899-12-31' : '1899-12-30'));
        $value = $epoch->modify('+' . (int) $serial . ' days')->format('Y-m-d');
    }
    $date = DateTimeImmutable::createFromFormat('!Y-m-d', $value);
    if (!$date || $date->format('Y-m-d') !== $value || $value < '1900-01-01' || $value > $today) {
        throw new RuntimeException('DATE must be an actual Excel date or YYYY-MM-DD, from 1900 through today.');
    }
    return $value;
}

function feedbackProducts(string $text, ?string $explicit = null): array
{
    if ($explicit !== null && trim($explicit) !== '') {
        $selection = feedbackNormalize($explicit);
        $aliases = ['ribeye steak' => 'ribeye','wagyu cubes' => 'wagyu','wagyu cube steak' => 'wagyu'];
        if ($selection === 'general') return [];
        if ($selection === 'both') return ['ribeye','wagyu'];
        $parts = preg_split('/[,;|]+/', $selection);
        $products = [];
        foreach ($parts as $part) {
            $part = trim($part);
            $part = $aliases[$part] ?? $part;
            if (!in_array($part,['ribeye','wagyu'],true)) {
                throw new RuntimeException('PRODUCT must be ribeye, wagyu, both, general, or ribeye,wagyu.');
            }
            $products[] = $part;
        }
        $products = array_values(array_unique($products));
        sort($products);
        return $products;
    }
    $products = [];
    if (preg_match('/\brib\s*[- ]?eye\b/iu', $text)) $products[] = 'ribeye';
    if (preg_match('/\bwagyu\b/iu', $text)) $products[] = 'wagyu';
    return $products;
}

function feedbackSentiment(string $post, string $keywords = ''): array
{
    $positive = [
        'good','great','best','excellent','amazing',
        'outstanding','impressive','delicious','tasty',
        'tender','juicy','fresh','affordable','cheap',
        'sulit','masarap','sarap','malambot','lambot',
        'mabait','mabilis','accommodating','accomodating',
        'responsive','recommend','recommended','favorite',
        'favourite','love','loved','satisfied','satisfying',
        'smooth','perfect','legit','premium','sumptuous',
        'sumptous','panalo','nagustuhan','nagustohan',
        'worth','buttery',

        // Additional English vocabulary
        'yummy','superb','awesome','wonderful','fantastic',
        'happy','pleased','enjoyed','enjoyable','flavorful',
        'flavourful','friendly','kind','pleasant','trusted',
        'reliable','prompt','kudos','succulent','delightful',

        // Additional Filipino vocabulary
        'ganda','maganda','bait','bilis','mura',
        'ansarap','napakasarap','napakalambot',
        'napakabait','napakaganda','malasa',
        'suwabe','swabe','uulit'
    ];

    $negative = [
        'bad','awful','terrible','disappointing',
        'disappointed','disappoint','disappoints',
        'disappointment','tough','hard','dry','bland',
        'spoiled','rotten','stale','expensive','overpriced',
        'slow','late','rude','poor','worst','refund',
        'unhappy','matigas','mahal','mabagal','pangit',
        'panis','malansa','maalat','hilaw','sayang',
        'hassle','scam','inedible',

        // Additional negative vocabulary
        'horrible','disgusting','unacceptable',' tasteless',
        'chewy','burnt','rubbery','unsatisfied',
        'dissatisfied','unpleasant','inedible',
        'matabang','sunog','matamlay','nakakadismaya',
        'nakakainis','nakakahinayang','nakakadiri',
        'makunat','matigas'
    ];

    $negative = array_unique(array_map('trim', $negative));

    $phrases = [
        // Positive phrases
        'high quality' => 1,
        'top quality' => 1,
        'must try' => 1,
        'hard to beat' => 1,
        'worth it' => 1,
        'will order again' => 1,
        'will buy again' => 1,
        'order again' => 1,
        'buy again' => 1,
        'never fails' => 1,
        'spot on' => 1,
        'bang for the buck' => 1,
        'sa uulitin' => 1,
        'bibili ulit' => 1,
        'order ulit' => 1,
        'ang sarap' => 1,
        'ang lambot' => 1,
        'ang ganda' => 1,
        'ang bait' => 1,

        // Negative phrases
        'not worth it' => -1,
        'never again' => -1,
        'will not order again' => -1,
        'will not buy again' => -1,
        'poor quality' => -1,
        'low quality' => -1,
        'waste of money' => -1,
        'too expensive' => -1,
        'di sulit' => -1,
        'hindi sulit' => -1,
        'hindi masarap' => -1,
        'di masarap' => -1,
        'hindi malambot' => -1,
        'di malambot' => -1
    ];

    $negators = [
        'not','no','never',"don't","doesn't","didn't",
        "isn't","wasn't","aren't","won't","can't",
        "wouldn't","couldn't","haven't","hasn't",
        'hindi','di','d',"'di",'nde',
        'wag','wala','walang'
    ];

    $boundaries = [
        '.','!','?',';',',',
        'but','pero','however','kaso','although',
        'yet','though'
    ];

    // Match longer phrases before shorter phrases.
    uksort($phrases, function ($a, $b) {
        return strlen($b) <=> strlen($a);
    });

    $evidence = [];
    $weights = [];

    foreach ([
        ['post', $post, 1.0],
        ['keywords', $keywords, 0.5]
    ] as $source) {

        $normalized = feedbackNormalize($source[1]);

        // Normalize expressions such as "must-try".
        $normalized = preg_replace(
            '/(?<=\p{L})-(?=\p{L})/u',
            ' ',
            $normalized
        );

        // Recognize words, contractions and punctuation.
        preg_match_all(
            "/[\p{L}]+(?:'[\p{L}]+)?|[.!?;,]/u",
            $normalized,
            $matches
        );

        $tokens = $matches[0];

        // Normalize elongated words only when a known
        // sentiment term can be recovered.
        foreach ($tokens as $index => $token) {
            if (
                in_array($token, $positive, true) ||
                in_array($token, $negative, true)
            ) {
                continue;
            }

            $variants = [
                preg_replace('/(\p{L})\1{2,}/u', '$1$1', $token),
                preg_replace('/(\p{L})\1+/u', '$1', $token)
            ];

            foreach ($variants as $variant) {
                if (
                    in_array($variant, $positive, true) ||
                    in_array($variant, $negative, true)
                ) {
                    $tokens[$index] = $variant;
                    break;
                }
            }
        }

        $tokenCount = count($tokens);

        for ($index = 0; $index < $tokenCount;) {
            $term = $tokens[$index];
            $polarity = 0;
            $consumed = 1;

            // Check phrase-level sentiment first.
            foreach ($phrases as $phrase => $value) {
                $phraseTokens = explode(' ', $phrase);
                $length = count($phraseTokens);

                if (
                    array_slice($tokens, $index, $length)
                    === $phraseTokens
                ) {
                    $term = $phrase;
                    $polarity = $value;
                    $consumed = $length;
                    break;
                }
            }

            // Fall back to individual sentiment words.
            if ($polarity === 0) {
                $polarity = in_array($term, $positive, true)
                    ? 1
                    : (in_array($term, $negative, true) ? -1 : 0);
            }

            if ($polarity === 0) {
                $index++;
                continue;
            }

            $negated = false;

            for (
                $previous = $index - 1;
                $previous >= max(0, $index - 3);
                $previous--
            ) {
                if (
                    in_array(
                        $tokens[$previous],
                        $boundaries,
                        true
                    )
                ) {
                    break;
                }

                if (
                    in_array(
                        $tokens[$previous],
                        $negators,
                        true
                    )
                ) {
                    $negated = !$negated;
                }
            }

            if ($negated) {
                $polarity *= -1;
            }

            $weight = $polarity * $source[2];

            $weights[] = $weight;

            $evidence[] = [
                'term' => $term,
                'source' => $source[0],
                'negated' => $negated,
                'weight' => $weight
            ];

            $index += $consumed;
        }
    }

    $positiveWeight = array_sum(
        array_filter($weights, function ($weight) {
            return $weight > 0;
        })
    );

    $negativeWeight = -array_sum(
        array_filter($weights, function ($weight) {
            return $weight < 0;
        })
    );

    $total = $positiveWeight + $negativeWeight;

    $score = $total
        ? ($positiveWeight - $negativeWeight) / $total
        : 0;

    $label = $score > 0.2
        ? 'positive'
        : ($score < -0.2 ? 'negative' : 'neutral');

    if ($total === 0) {
        $reason = 'No recognized sentiment terms. Review required.';
    } elseif ($positiveWeight > 0 && $negativeWeight > 0) {
        $reason = 'Mixed positive and negative cues. Review required.';
    } elseif ($label === 'neutral') {
        $reason = 'Balanced cues. Review required.';
    } else {
        $reason = 'Rule-based suggestion. Verify context before using it as a confirmed label.';
    }

    return [
        'label' => $label,
        'score' => round($score, 5),
        'needsReview' => true,
        'reason' => $reason,
        'evidence' => array_slice($evidence, 0, 200),
        'positiveWeight' => $positiveWeight,
        'negativeWeight' => $negativeWeight
    ];
}

function parseFeedbackGrid(array $sheets, string $today, int $hub): array
{
    $rows = [];
    $blanks = 0;
    foreach ($sheets as $sheet) {
        $header = null;
        $columns = [];
        foreach ($sheet['rows'] as $row) {
            $cells = $row['cells'];
            $nonempty = array_filter($cells,function ($value) { return is_array($value) || trim((string) $value) !== ''; });
            if (empty($nonempty)) { $blanks++; continue; }
            if ($header === null) {
                foreach ($cells as $index => $value) {
                    if (is_array($value)) throw new RuntimeException('Header cells cannot contain formulas.');
                    $name = strtoupper(trim((string) $value));
                    if ($name === '') continue;
                    if (!in_array($name,['DATE','NAME','KEYWORDS','POST','PRODUCT'],true) || isset($columns[$name])) {
                        throw new RuntimeException($sheet['name'] . ': use unique DATE, NAME, KEYWORDS, POST headers and optional PRODUCT.');
                    }
                    $columns[$name] = $index;
                }
                foreach (['DATE','NAME','KEYWORDS','POST'] as $name) {
                    if (!isset($columns[$name])) throw new RuntimeException($sheet['name'] . ': missing ' . $name . ' column.');
                }
                $header = $row['number'];
                continue;
            }
            $entry = ['sheet' => $sheet['name'],'row' => $row['number'],'raw' => $cells,'status' => 'accepted','issue' => null];
            try {
                foreach ($cells as $value) {
                    if (is_array($value)) throw new RuntimeException('Formula cells are not accepted. Paste values first.');
                    if (!preg_match('//u',(string) $value)) throw new RuntimeException('Use UTF-8 text.');
                }
                foreach ($cells as $index => $value) {
                    if (!in_array($index,array_values($columns),true) && trim((string) $value) !== '') throw new RuntimeException('Unexpected data outside the named columns.');
                }
                $entry['date'] = feedbackDate($cells[$columns['DATE']] ?? '',$sheet['excelDates'],$sheet['date1904'],$today);
                $entry['name'] = trim((string) ($cells[$columns['NAME']] ?? ''));
                $entry['keywords'] = trim((string) ($cells[$columns['KEYWORDS']] ?? ''));
                $entry['post'] = trim((string) ($cells[$columns['POST']] ?? ''));
                if ($entry['post'] === '') throw new RuntimeException('POST is required.');
                if (strlen($entry['post']) > 50000 || strlen($entry['keywords']) > 20000 || preg_match_all('/./us',$entry['name']) > 200) throw new RuntimeException('POST, KEYWORDS or NAME exceeds its supported length.');
                $explicit = isset($columns['PRODUCT']) ? trim((string) ($cells[$columns['PRODUCT']] ?? '')) : '';
                $entry['products'] = feedbackProducts($entry['post'] . ' ' . $entry['keywords'], $explicit);
                $entry['assignment'] = $explicit !== '' ? 'manual' : 'text_match';
                $entry['fingerprint'] = hash('sha256',json_encode([$hub,$entry['date'],feedbackNormalize($entry['name']),feedbackNormalize($entry['post'])],JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR));
                $entry['analysis'] = feedbackSentiment($entry['post'],$entry['keywords']);
            } catch (RuntimeException $failure) {
                $entry['status'] = 'rejected';
                $entry['issue'] = $failure->getMessage();
            }
            $rows[] = $entry;
            if (count($rows) > 5000) throw new RuntimeException('Use up to 5,000 nonblank feedback rows per import.');
        }
    }
    if (!$rows) throw new RuntimeException('No feedback entries were found.');
    return ['rows' => $rows,'blankRowsSkipped' => $blanks];
}



/* =========================================
   WORD CLOUD - TEXT FREQUENCY ANALYSIS
   ========================================= */

function feedbackWordCloud(iterable $reviews, int $limit = 50): array
{
    // English and Filipino stop words.
    $stopWords = array_fill_keys([
        'a', 'an', 'the', 'and', 'or', 'but',
        'is', 'are', 'was', 'were', 'be', 'been',
        'it', 'its', 'this', 'that', 'these', 'those',
        'to', 'of', 'in', 'on', 'at', 'for', 'from',
        'with', 'as', 'by', 'about', 'into',
        'i', 'me', 'my', 'we', 'our', 'you', 'your',
        'he', 'she', 'they', 'their', 'them',
        'have', 'has', 'had', 'do', 'does', 'did',
        'will', 'would', 'can', 'could', 'should',
        'very', 'really', 'just', 'actually',
        'so', 'too', 'also', 'much', 'more',
        'some', 'all', 'there', 'here',
        'ang', 'ng', 'mga', 'sa', 'na', 'ay',
        'at', 'po', 'opo', 'ko', 'ako', 'mo',
        'ka', 'kami', 'tayo', 'sila', 'siya',
        'niya', 'nila', 'namin', 'natin',
        'inyong', 'yung', 'ito', 'iyan',
        'din', 'rin', 'daw', 'raw', 'naman',
        'lang', 'talaga', 'kasi', 'pero',
        'http', 'https', 'www', 'com',

// Additional English stop words
'how', 'since', 'first', 'found',
'when', 'where', 'what', 'which',
'who', 'whom', 'whose', 'then',
'than', 'because', 'while', 'until',
'after', 'before', 'being', 'having',
'other', 'another', 'such', 'each',
'every', 'any', 'both', 'same',
'through', 'during', 'between',
'only', 'even',

// Additional Filipino stop words
'para', 'nag', 'dito', 'doon',
'dito', 'diyan', 'kung', 'kapag',
'pag', 'nang', 'noong', 'nung',
'yon', 'yun', 'yan', 'ganito',
'ganyan', 'ganun', 'ganon',
'bakit', 'paano', 'ano', 'saan',
'sino', 'alin', 'kaya', 'dahil',
'meron', 'mayroon',

// Business and product name exclusions
'south', 'steak', 'steaks', 'station',
'ribeye', 'ribeyes', 'wagyu', 'wagyus',
'southsteak', 'southsteakstation', 'sss'
    ], true);
    // Normalize selected word variations.
    $lemma = [
        'steaks' => 'steak',
        'orders' => 'order',
        'ordered' => 'order',
        'ordering' => 'order',
        'customers' => 'customer',
        'deliveries' => 'delivery',
        'delivered' => 'delivery',
        'prices' => 'price',
        'products' => 'product',
        'packs' => 'pack',
        'cubes' => 'cube',
        'recommended' => 'recommend',
        'recommending' => 'recommend',
        'tasted' => 'taste',
        'tastes' => 'taste',
        'accomodating' => 'accommodating',
        'rib-eye' => 'ribeye',
        'nagustohan' => 'nagustuhan',

// Filipino word variations
'lambot' => 'malambot',
'sarap' => 'masarap',

// English word variations
'thank' => 'thanks',
'thanked' => 'thanks',
'recommends' => 'recommend',
'recommendations' => 'recommendation',
'services' => 'service',
'transactions' => 'transaction',
'sellers' => 'seller'
    ];

    $frequency = [];
    $reviewCount = 0;
    $tokenCount = 0;

    foreach ($reviews as $review) {

        $reviewCount++;

        // Step 1: Normalize the review text.
        $text = feedbackNormalize((string) $review);

        // Remove URLs.
        $text = preg_replace(
            '~(?:https?://|www\.)\S+~iu',
            ' ',
            $text
        );

        // Normalize product name variations.
        $text = preg_replace(
            '/\brib[\s-]+eye\b/iu',
            'ribeye',
            $text
        );

// Remove business name phrases.
$text = preg_replace(
    '/\bsouth[\s-]+steak(?:[\s-]+station)?\b/iu',
    ' ',
    $text
);

        // Step 2: Tokenization.
        preg_match_all(
            "/[\p{L}]+(?:'[\p{L}]+)?/u",
            $text,
            $matches
        );

        foreach ($matches[0] as $word) {

            // Step 3: Remove stop words.
            if (isset($stopWords[$word])) {
                continue;
            }

            // Ignore very short words.
            if (mb_strlen($word, 'UTF-8') < 3) {
                continue;
            }

            // Step 4: Normalize word variations.
            $word = $lemma[$word] ?? $word;

            // Recheck stop words after normalization.
            if (isset($stopWords[$word])) {
                continue;
            }

            // Step 5: Count word occurrences.
            $frequency[$word] =
                ($frequency[$word] ?? 0) + 1;

            $tokenCount++;
        }
    }

    // Rank words from most to least frequent.
    arsort($frequency, SORT_NUMERIC);

    $uniqueWordCount = count($frequency);

    $frequency = array_slice(
        $frequency,
        0,
        max(1, min(100, $limit)),
        true
    );

    $maximumFrequency = empty($frequency)
        ? 0
        : max($frequency);

    $words = [];

    foreach ($frequency as $word => $count) {

        // Step 6: Compute font size from word frequency.
        // Formula adapted from the teacher's example:
        // S(w) = 9 + 46 * f(w) / f_max

        $fontSize = $maximumFrequency > 0
            ? 9 + 46 * ($count / $maximumFrequency)
            : 9;

        $words[] = [
            'word' => $word,
            'count' => $count,
            'fontSize' => round($fontSize, 2)
        ];
    }

    return [
        'reviewCount' => $reviewCount,
        'tokenCount' => $tokenCount,
        'uniqueWordCount' => $uniqueWordCount,
        'maximumFrequency' => $maximumFrequency,
        'words' => $words
    ];
}

