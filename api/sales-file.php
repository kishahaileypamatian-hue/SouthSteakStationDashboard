<?php

function salesXml(ZipArchive $zip, string $name): SimpleXMLElement

{

    $stat = $zip->statName($name);

    if (!$stat || $stat['size'] > 12 * 1024 * 1024) {

        throw new RuntimeException('Missing or oversized Excel document: ' . $name);

    }

    $text = $zip->getFromName($name);

    if ($text === false || preg_match('/\<!DOCTYPE|\<!ENTITY/i', $text)) {

        throw new RuntimeException('Unsupported Excel XML content.');

    }

    $previous = libxml_use_internal_errors(true);

    $xml = simplexml_load_string($text, 'SimpleXMLElement', LIBXML_NONET);

    libxml_clear_errors();

    libxml_use_internal_errors($previous);

    if ($xml === false) {

        throw new RuntimeException('The Excel file contains invalid XML.');

    }

    return $xml;

}



function salesText(SimpleXMLElement $node): string

{

    $parts = $node->xpath('.//*[local-name()="t"]') ?: [];

    return implode('', array_map(function ($part) { return (string) $part; }, $parts));

}



function salesColumn(string $reference): int

{

    if (!preg_match('/^([A-Z]+)[1-9][0-9]*$/D', $reference, $match)) {

        throw new RuntimeException('Invalid Excel cell reference.');

    }

    $column = 0;

    foreach (str_split($match[1]) as $letter) {

        $column = $column * 26 + ord($letter) - 64;

    }

    return $column - 1;

}



function salesColumnName(int $column): string

{

    $name = '';

    for ($number = $column + 1; $number > 0; $number = intdiv($number - 1, 26)) {

        $name = chr(65 + ($number - 1) % 26) . $name;

    }

    return $name;

}



function readSalesFile(string $path, string $extension, string $product): array

{

    if ($extension === 'csv') {

        $handle = fopen($path, 'rb');

        if (!$handle) {

            throw new RuntimeException('Cannot read the uploaded CSV.');

        }

        $rows = [];

        try {

            while (($cells = fgetcsv($handle, 0, ',', '"', '')) !== false) {

                if (count($rows) >= 1000 || count($cells) > 100) {

                    throw new RuntimeException('The CSV exceeds the supported grid size.');

                }

                if (empty($rows) && isset($cells[0])) {

                    $cells[0] = preg_replace('/^\xEF\xBB\xBF/', '', $cells[0]);

                }

                foreach ($cells as $cell) {

                    if ($cell !== null && !preg_match('//u', $cell)) {

                        throw new RuntimeException('Save the CSV as UTF-8 with comma-separated columns.');

                    }

                }

                $rows[] = ['number' => count($rows) + 1, 'cells' => $cells];

            }

        } finally {

            fclose($handle);

        }

        return [['name' => 'CSV', 'rows' => $rows]];

    }

    if (!class_exists('ZipArchive') || !function_exists('simplexml_load_string')) {

        throw new RuntimeException('Excel uploads require the PHP ZIP and SimpleXML extensions. CSV uploads remain available.');

    }

    $zip = new ZipArchive();

    if ($zip->open($path) !== true) {

        throw new RuntimeException('Upload a valid .xlsx workbook or UTF-8 CSV file.');

    }

    try {

        if ($zip->numFiles > 1000) {

            throw new RuntimeException('The workbook contains too many internal files.');

        }

        $totalSize = 0;

        for ($i = 0; $i < $zip->numFiles; $i++) {

            $stat = $zip->statIndex($i);

            $totalSize += $stat['size'];

            if ($totalSize > 50 * 1024 * 1024) {

                throw new RuntimeException('The expanded workbook exceeds 50 MB.');

            }

        }

        $strings = [];

        if ($zip->locateName('xl/sharedStrings.xml') !== false) {

            foreach (salesXml($zip, 'xl/sharedStrings.xml')->xpath('//*[local-name()="si"]') ?: [] as $item) {

                $strings[] = salesText($item);

            }

        }

        $relationships = [];

        foreach (salesXml($zip, 'xl/_rels/workbook.xml.rels')->xpath('//*[local-name()="Relationship"]') ?: [] as $rel) {

            if ((string) $rel['TargetMode'] === 'External') {

                continue;

            }

            $target = str_replace('\\\\', '/', (string) $rel['Target']);

            if (strpos($target, '..') !== false) {

                throw new RuntimeException('Unsupported workbook relationship.');

            }

            $relationships[(string) $rel['Id']] = substr($target, 0, 1) === '/' ? ltrim($target, '/') : 'xl/' . $target;

        }

        $sheets = [];

        foreach (salesXml($zip, 'xl/workbook.xml')->xpath('//*[local-name()="sheet"]') ?: [] as $sheet) {

            $attrs = $sheet->attributes('http://schemas.openxmlformats.org/officeDocument/2006/relationships');
            $id = (string) $attrs['id'];

            if (isset($relationships[$id])) {

                $sheets[] = ['name' => (string) $sheet['name'], 'path' => $relationships[$id]];

            }

        }

        $recognized = array_filter($sheets, function ($sheet) {

            return preg_match('/ribeye|wagyu/i', $sheet['name']);

        });

        if (!empty($recognized)) {

            $sheets = array_values(array_filter($recognized, function ($sheet) use ($product) {

                return stripos($sheet['name'], $product) !== false && !preg_match('/ribeye.*wagyu|wagyu.*ribeye/i', $sheet['name']);

            }));

        } elseif (count($sheets) > 1) {

            throw new RuntimeException('For multiple worksheets, name the product sheets Ribeye or Wagyu. Otherwise upload one product worksheet per file.');

        }

        if (empty($sheets)) {

            throw new RuntimeException('No worksheet matches the selected product.');

        }

        $result = [];

        foreach ($sheets as $sheet) {

            $rows = [];

            foreach (salesXml($zip, $sheet['path'])->xpath('//*[local-name()="sheetData"]/*[local-name()="row"]') ?: [] as $row) {

                $rowNumber = (int) $row['r'];

                if ($rowNumber < 1 || $rowNumber > 1000 || count($rows) >= 1000) {

                    throw new RuntimeException('The worksheet exceeds 1,000 rows.');

                }

                $cells = [];

                foreach ($row->xpath('./*[local-name()="c"]') ?: [] as $cell) {

                    $column = salesColumn((string) $cell['r']);

                    if ($column > 99) {

                        throw new RuntimeException('The worksheet exceeds 100 columns.');

                    }

                    $values = $cell->xpath('./*[local-name()="v"]') ?: [];

                    $value = isset($values[0]) ? (string) $values[0] : '';

                    $type = (string) $cell['t'];

                    if ($type === 's') {

                        if (!ctype_digit($value) || !isset($strings[(int) $value])) {

                            throw new RuntimeException('Invalid shared string in workbook.');

                        }

                        $value = $strings[(int) $value];

                    } elseif ($type === 'inlineStr') {

                        $value = salesText($cell);

                    }

                    if (($type === '' || $type === 'n') && preg_match('/^([0-9]+)\\.0+$/D', $value, $integerMatch)) {

                        $value = $integerMatch[1];

                    }

                    $formula = $cell->xpath('./*[local-name()="f"]') ?: [];

                    $cells[$column] = !empty($formula) ? ['formula' => (string) $formula[0], 'cached' => $value] : $value;

                }

                $rows[] = ['number' => $rowNumber, 'cells' => $cells];

            }

            $result[] = ['name' => $sheet['name'], 'rows' => $rows];

        }

        return $result;

    } finally {

        $zip->close();

    }

}



function salesQuantity($value): ?float

{

    if (is_array($value)) {

        $formula = trim($value['formula']);

        if (!preg_match('/^\d+(?:\.\d+)?(?:\s*\+\s*\d+(?:\.\d+)?)*$/D', $formula)) {

            throw new RuntimeException('Enter a number or a simple addition formula for daily quantities.');

        }

        $number = array_sum(array_map('floatval', preg_split('/\s*\+\s*/', $formula)));

    } else {

        $text = trim((string) $value);

        if ($text === '') {

            return null;

        }

        if (substr($text, 0, 1) === '=') {

            return salesQuantity(['formula' => substr($text, 1), 'cached' => '']);

        }

        if (!preg_match('/^\d+(?:\.\d{1,3})?$/D', $text)) {

            throw new RuntimeException('Enter a non-negative kg quantity with at most 3 decimal places.');

        }

        $number = (float) $text;

    }

    if (!is_finite($number) || $number > 999999999 || abs($number - round($number, 3)) > 0.0000001) {

        throw new RuntimeException('Quantity is too large or has more than 3 decimal places.');

    }

    return $number;

}





function salesOptionalTotal($value, int $decimals): ?float

{

    if (is_array($value)) {

        $text = trim((string) ($value['cached'] ?? ''));

    } else {

        $text = trim((string) $value);

    }



    if ($text === '') {

        return null;

    }



        if (!preg_match('/^\d+(?:\.\d{1,3})?$/D', $text)) {

        throw new RuntimeException('Monthly totals must be non-negative numbers.');

    }



    $number = (float) $text;



    if (!is_finite($number) || $number > 999999999) {

        throw new RuntimeException('Monthly total is too large.');

    }



    return $number;

}





function salesPriceForDate(array $priceHistory, string $saleDate): ?float
{
    $applicablePrice = null;
    foreach ($priceHistory as $priceRecord) {
        if (($priceRecord['effective_from'] ?? '') > $saleDate) {
            break;
        }
        if (($priceRecord['effective_from'] ?? '') <= $saleDate) {
            $price = (float) ($priceRecord['price_per_kg'] ?? 0);
            if ($price > 0) {
                $applicablePrice = $price;
            }
        }
    }
    return $applicablePrice;
}

function parseSalesGrid(array $sheets, string $yearSelection, int $currentYear, string $today, array $priceHistory = []): array

{

    $months = array_flip(['january','february','march','april','may','june','july','august','september','october','november','december']);

    $years = [];

    $seenMonths = [];

    $allRows = [];

    $monthlyChecks = [];

    $blocking = [];

    foreach ($sheets as $sheet) {

        $year = null;

        foreach ($sheet['rows'] as $sourceRow) {

            $cells = $sourceRow['cells'];

            $first = $cells[0] ?? '';

            if (is_array($first)) {

                $blocking[] = $sheet['name'] . '!A' . $sourceRow['number'] . ': year and month labels must be plain values.';

                continue;

            }

            $label = strtolower(trim((string) $first));

            if ($label === '' || in_array($label, ['total','totals'], true)) {

                continue;

            }

            if (preg_match('/^\d{4}$/D', $label)) {

                $year = (int) $label;

                if ($year < 2021 || $year > $currentYear) {

                    $blocking[] = 'Years must be between 2021 and ' . $currentYear . '.';

                }

                $years[$year] = true;

                for ($day = 1; $day <= 31; $day++) {

                    $header = $cells[$day] ?? '';

                    if (is_array($header) || trim((string) $header) !== (string) $day) {

                        $blocking[] = $sheet['name'] . ': a year header must have days 1–31 in columns B–AF.';

                        break;

                    }

                }

                continue;

            }

            if (!isset($months[$label]) || $year === null) {

                $blocking[] = $sheet['name'] . '!A' . $sourceRow['number'] . ': use a year/day header followed by English month names.';

                continue;

            }

            $month = $months[$label] + 1;

            $monthlyQuantity = 0.0;
            $monthlyValue = 0.0;

            $monthKey = $year . '-' . $month;

            if (isset($seenMonths[$monthKey])) {

                $blocking[] = 'Duplicate month block: ' . $monthKey . '. Keep each month once per product.';

            }

            $seenMonths[$monthKey] = true;

            if ($yearSelection !== 'all' && (int) $yearSelection !== $year) {

                continue;

            }

            for ($day = 1; $day <= 31; $day++) {

                $raw = $cells[$day] ?? '';

                $reference = salesColumnName($day) . $sourceRow['number'];

                try {

                    $value = salesQuantity($raw);

                } catch (RuntimeException $failure) {

                    $blocking[] = $sheet['name'] . '!' . $reference . ': ' . $failure->getMessage();

                    continue;

                }

                $quantity = $value ?? 0;



                if (checkdate($month, $day, $year)) {
                    $dailyDate = sprintf('%04d-%02d-%02d', $year, $month, $day);
                    if ($dailyDate <= $today) {
                        $monthlyQuantity += $quantity;
                        $unitPrice = salesPriceForDate($priceHistory, $dailyDate);
                        if ($unitPrice === null) {
                            $blocking[] = $sheet['name'] . '!' . $reference . ': no product price is effective on ' . $dailyDate . '. Add a price effective on or before this date.';
                        } else {
                            $monthlyValue += round($quantity * $unitPrice, 2);
                        }
                    }
                }

                $date = sprintf('%04d-%02d-%02d', $year, $month, $day);

                $realDate = checkdate($month, $day, $year);

                $future = $realDate && $date > $today;

                $issue = null;

                if (!$realDate && $quantity > 0) {

                    $issue = 'INVALID_SALE_DATE';

                } elseif ($future && $quantity > 0) {

                    $issue = 'FUTURE_SALE_DATE';

                }

                $allRows[] = ['sheet_name' => $sheet['name'], 'source_reference' => $reference, 'sale_date' => $date, 'raw_quantity' => $raw, 'quantity_kg' => $quantity, 'was_blank' => $value === null, 'eligible' => $realDate && !$future, 'issue_code' => $issue];

            }



            $monthlyValue = round($monthlyValue, 2);



                try {

                    $reportedVolume = salesOptionalTotal($cells[32] ?? '', 3);

                    $reportedValue = salesOptionalTotal($cells[33] ?? '', 2);



                    if ($reportedVolume !== null || $reportedValue !== null) {

                        $monthlyChecks[] = [

                            'sheet_name' => $sheet['name'],

                            'year' => $year,

                            'month' => $month,

                            'source_reference' => 'AG' . $sourceRow['number'] . ':AH' . $sourceRow['number'],

                            'calculated_volume_kg' => round($monthlyQuantity, 3),

                            'reported_volume_kg' => $reportedVolume,

                            'volume_matches' => $reportedVolume === null

                                ? null

                                : abs($reportedVolume - $monthlyQuantity) < 0.0005,

                            'calculated_value_php' => $monthlyValue,

                            'reported_value_php' => $reportedValue,

                            'value_matches' => $reportedValue === null

                                ? null

                                : abs($reportedValue - $monthlyValue) < 0.005,

                        ];

                    }

                } catch (RuntimeException $failure) {

                    $blocking[] = $sheet['name'] . '!AG' . $sourceRow['number'] . ':AH' . $sourceRow['number'] . ': ' . $failure->getMessage();

                }



        }

    }

    foreach (array_keys($years) as $detectedYear) {

        for ($month = 1; $month <= 12; $month++) {

            if (!isset($seenMonths[$detectedYear . '-' . $month])) {

                $blocking[] = 'Year ' . $detectedYear . ': include all 12 month rows, leaving unsold days blank.';

                break;

            }

        }

    }

    ksort($years);

    if (empty($years)) {

        $blocking[] = 'No year/day header was found. Download the template and follow its layout.';

    }

    if ($yearSelection !== 'all' && !isset($years[(int) $yearSelection])) {

        $blocking[] = 'The selected year was not found in the file.';

    }

    if (empty($allRows) && empty($blocking)) {

        $blocking[] = 'No month rows were found for this selection.';

    }

    if (count($allRows) > 31 * 12 * ($currentYear - 2020)) {

        $blocking[] = 'Too many daily cells for the allowed years.';

    }

    return ['rows' => $allRows, 'detected_years' => array_keys($years), 'monthly_checks' => $monthlyChecks, 'errors' => array_values(array_unique($blocking)) ];

}
