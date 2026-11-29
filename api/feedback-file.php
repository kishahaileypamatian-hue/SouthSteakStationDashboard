<?php
function feedbackXml(ZipArchive $zip, string $name): SimpleXMLElement
{
    $stat = $zip->statName($name);
    if (!$stat || $stat['size'] > 12 * 1024 * 1024) {
        throw new RuntimeException('Missing or oversized Excel document: ' . $name);
    }
    $text = $zip->getFromName($name);
    if ($text === false || preg_match('/<!DOCTYPE|<!ENTITY/i', $text)) {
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

function feedbackText(SimpleXMLElement $node): string
{
    $parts = $node->xpath('.//*[local-name()="t"]') ?: [];
    return implode('', array_map(function ($part) { return (string) $part; }, $parts));
}

function feedbackColumn(string $reference): int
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

function feedbackColumnName(int $column): string
{
    $name = '';
    for ($number = $column + 1; $number > 0; $number = intdiv($number - 1, 26)) {
        $name = chr(65 + ($number - 1) % 26) . $name;
    }
    return $name;
}

function readFeedbackFile(string $path, string $extension): array
{
    if ($extension === 'csv') {
        $handle = fopen($path, 'rb');
        if (!$handle) {
            throw new RuntimeException('Cannot read the uploaded CSV.');
        }
        $rows = [];
        try {
            while (($cells = fgetcsv($handle, 0, ',', '"', '')) !== false) {
                if (count($rows) >= 5001 || count($cells) > 100) {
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
        return [['name' => 'CSV', 'rows' => $rows, 'excelDates' => false, 'date1904' => false]];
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
            foreach (feedbackXml($zip, 'xl/sharedStrings.xml')->xpath('//*[local-name()="si"]') ?: [] as $item) {
                $strings[] = feedbackText($item);
            }
        }
        $relationships = [];
        foreach (feedbackXml($zip, 'xl/_rels/workbook.xml.rels')->xpath('//*[local-name()="Relationship"]') ?: [] as $rel) {
            if ((string) $rel['TargetMode'] === 'External') {
                continue;
            }
            $target = str_replace('\\', '/', (string) $rel['Target']);
            if (strpos($target, '..') !== false) {
                throw new RuntimeException('Unsupported workbook relationship.');
            }
            $relationships[(string) $rel['Id']] = substr($target, 0, 1) === '/' ? ltrim($target, '/') : 'xl/' . $target;
        }
        $sheets = [];
        foreach (feedbackXml($zip, 'xl/workbook.xml')->xpath('//*[local-name()="sheet"]') ?: [] as $sheet) {
            $attrs = $sheet->attributes('http://schemas.openxmlformats.org/officeDocument/2006/relationships');
            $id = (string) $attrs['id'];
            if (isset($relationships[$id])) {
                $sheets[] = ['name' => (string) $sheet['name'], 'path' => $relationships[$id]];
            }
        }
        if (empty($sheets) || count($sheets) > 20) {
            throw new RuntimeException('Use a workbook with 1–20 feedback worksheets.');
        }
        $date1904 = false;
        foreach (feedbackXml($zip, 'xl/workbook.xml')->xpath('//*[local-name()="workbookPr"]') ?: [] as $settings) {
            $date1904 = in_array((string) $settings['date1904'], ['1','true'], true);
        }
        $result = [];
        foreach ($sheets as $sheet) {
            $rows = [];
            foreach (feedbackXml($zip, $sheet['path'])->xpath('//*[local-name()="sheetData"]/*[local-name()="row"]') ?: [] as $row) {
                $rowNumber = (int) $row['r'];
                if ($rowNumber < 1 || $rowNumber > 5001 || count($rows) >= 5001) {
                    throw new RuntimeException('The worksheet exceeds 5,001 rows.');
                }
                $cells = [];
                foreach ($row->xpath('./*[local-name()="c"]') ?: [] as $cell) {
                    $column = feedbackColumn((string) $cell['r']);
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
                        $value = feedbackText($cell);
                    }
                    if (($type === '' || $type === 'n') && preg_match('/^([0-9]+)\.0+$/D', $value, $integerMatch)) {
                        $value = $integerMatch[1];
                    }
                    $formula = $cell->xpath('./*[local-name()="f"]') ?: [];
                    $cells[$column] = !empty($formula) ? ['formula' => (string) $formula[0], 'cached' => $value] : $value;
                }
                $rows[] = ['number' => $rowNumber, 'cells' => $cells];
            }
            $result[] = ['name' => $sheet['name'], 'rows' => $rows, 'excelDates' => true, 'date1904' => $date1904];
        }
        return $result;
    } finally {
        $zip->close();
    }
}

