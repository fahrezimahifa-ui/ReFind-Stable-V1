<?php

use App\Support\Workspace;

/*
 * Perpustakaan campus area (usability test 8 Dec 2026; database/updates/20261208-perpustakaan-area.sql).
 *   php tools/area-perpustakaan.php status   is the area present, and the AREA order
 *   php tools/area-perpustakaan.php up       add it right after Gedung B (idempotent)
 *   php tools/area-perpustakaan.php down     remove it again, only while no report or pickup uses it
 * Profiles: phase8-dev and demo only; refuses while that profile's web workers listen.
 * Reference data only: no schema change, and no other row besides the AREA display order is touched.
 */
require __DIR__.'/academic-bootstrap.php';
require_once __DIR__.'/AcademicSnapshot.php';

const UPDATE_FILE = __DIR__.'/../database/updates/20261208-perpustakaan-area.sql';
const ORDER_BEFORE = ['gedung-a', 'gedung-b', 'gedung-c', 'gedung-d', 'parkiran', 'lapangan'];
const ORDER_AFTER = ['gedung-a', 'gedung-b', 'perpustakaan', 'gedung-c', 'gedung-d', 'parkiran', 'lapangan'];

function ap_status(PDO $pdo): array
{
    $areas = $pdo->query("SELECT location_id,location_code,location_name,display_order,is_active FROM campus_locations WHERE location_kind='AREA' ORDER BY display_order,location_id")->fetchAll(PDO::FETCH_ASSOC);
    $order = array_column($areas, 'location_code');
    $id = $pdo->query("SELECT location_id FROM campus_locations WHERE location_code='perpustakaan'")->fetchColumn();
    $uses = 0;
    if ($id !== false) {
        $s = $pdo->prepare('SELECT (SELECT COUNT(*) FROM items WHERE location_id=?)+(SELECT COUNT(*) FROM handovers WHERE pickup_location_id=?)');
        $s->execute([$id, $id]);
        $uses = (int) $s->fetchColumn();
    }

    return ['state' => $order === ORDER_AFTER ? 'applied' : ($order === ORDER_BEFORE ? 'not-applied' : 'unexpected'), 'areas' => $order, 'perpustakaan_id' => $id === false ? null : (int) $id, 'uses' => $uses];
}

function ap_assert_quiet(): void
{
    foreach (Workspace::definition()['ports'] as $port) {
        $c = @fsockopen('127.0.0.1', (int) $port, $errno, $errstr, 0.5);
        if ($c) {
            fclose($c);
            throw new RuntimeException('Port '.$port.' is listening: stop this profile\'s web workers first.');
        }
    }
}

$profile = Workspace::profile()['profile'];
if (! in_array($profile, ['phase8-dev', 'demo'], true)) {
    throw new RuntimeException('area-perpustakaan.php runs only on phase8-dev and demo.');
}
set_exception_handler(static function (Throwable $e): never {
    fwrite(STDERR, 'area-perpustakaan failed: '.get_class($e).': '.$e->getMessage().PHP_EOL);
    exit(1);
});
$action = $argv[1] ?? '';
$pdo = AcademicSnapshot::admin();
$out = ['action' => $action, 'profile' => $profile];
if ($action === 'status') {
    $out += ap_status($pdo);
} elseif ($action === 'up') {
    ap_assert_quiet();
    $before = ap_status($pdo);
    if ($before['state'] === 'unexpected') {
        throw new RuntimeException('Campus areas differ from the expected list; refusing: '.implode(',', $before['areas']));
    }
    $pdo->beginTransaction();
    foreach (explode(';', preg_replace('/^--.*$/m', '', file_get_contents(UPDATE_FILE))) as $stmt) {
        if (trim($stmt) !== '') {
            $pdo->exec($stmt);
        }
    }
    $pdo->commit();
    $out += ap_status($pdo);
    if ($out['state'] !== 'applied') {
        throw new RuntimeException('up did not reach the expected area list: '.json_encode($out));
    }
} elseif ($action === 'down') {
    ap_assert_quiet();
    $status = ap_status($pdo);
    if ($status['uses'] > 0) {
        throw new RuntimeException('Perpustakaan is used by '.$status['uses'].' report(s) or pickup(s); refusing to remove it.');
    }
    $pdo->beginTransaction();
    $pdo->exec("DELETE FROM campus_locations WHERE location_code='perpustakaan' AND location_kind='AREA'");
    $pdo->exec("UPDATE campus_locations SET display_order=CASE location_code WHEN 'gedung-c' THEN 3 WHEN 'gedung-d' THEN 4 WHEN 'parkiran' THEN 5 WHEN 'lapangan' THEN 6 END WHERE location_code IN ('gedung-c','gedung-d','parkiran','lapangan')");
    $pdo->commit();
    $out += ap_status($pdo);
    if ($out['state'] !== 'not-applied') {
        throw new RuntimeException('down did not restore the original area list: '.json_encode($out));
    }
} else {
    throw new RuntimeException('Usage: php tools/area-perpustakaan.php status|up|down');
}
echo json_encode($out, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES).PHP_EOL;
