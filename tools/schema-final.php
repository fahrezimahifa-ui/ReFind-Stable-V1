<?php

use App\Support\Workspace;

/*
 * Final schema migration (IS556 Assignment 4, 28 Nov 2026; docs/FINAL_SCHEMA.md).
 *   php tools/schema-final.php status                    which parts are applied
 *   php tools/schema-final.php digest                    SHA-256 per table over the pre-migration columns
 *   php tools/schema-final.php up                        apply (idempotent) + backfill claim_messages
 *   php tools/schema-final.php down [--discard-new-data] restore the exact pre-migration DDL
 *   php tools/schema-final.php selftest                  prove up/down on scratch schemas (owned 3307 only)
 * Profiles: phase8-dev and demo only; refuses while that profile's web workers listen.
 * Additions: items custody columns (SD-01), claim_messages (SD-03), wider storage paths, item_photo_embeddings,
 * sessions, cache, cache_locks (SD-02). database/core-schema.sql holds the same final schema for fresh provisioning.
 */
require __DIR__.'/academic-bootstrap.php';
require_once __DIR__.'/AcademicSnapshot.php';

const OLD_SCHEMA_COMMIT = '0c5194ec51029aec01b41cf7dd9ba73c23ccd88b';
const NEW_TABLES = ['claim_messages', 'item_photo_embeddings', 'sessions', 'cache', 'cache_locks'];
const CUSTODY_COLUMNS = ['custody_status', 'custody_location', 'custody_received_at', 'custody_received_by_user_id'];
const WIDENED = [['users', 'avatar_path', 80, 'DEFAULT NULL'], ['item_photos', 'file_path', 255, 'NOT NULL'], ['claim_photos', 'file_path', 255, 'NOT NULL']];
const WIDE = 512;
const ALTERED = ['users', 'items', 'item_photos', 'claim_photos'];
const DIGEST_TABLES = ['users', 'buildings', 'categories', 'item_statuses', 'campus_locations', 'location_floors', 'items', 'item_photos', 'item_matches', 'claims', 'claim_photos', 'handovers', 'notifications', 'item_status_history'];
const SCRATCH = ['refind_schema_selftest_old', 'refind_schema_selftest_new'];

function sf_columns(PDO $pdo, string $table): array
{
    $s = $pdo->prepare('SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? ORDER BY ORDINAL_POSITION');
    $s->execute([$table]);

    return $s->fetchAll(PDO::FETCH_COLUMN);
}

function sf_has_table(PDO $pdo, string $table): bool
{
    $s = $pdo->prepare('SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=?');
    $s->execute([$table]);

    return (int) $s->fetchColumn() === 1;
}

function sf_width(PDO $pdo, string $table, string $column): int
{
    $s = $pdo->prepare('SELECT CHARACTER_MAXIMUM_LENGTH FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND COLUMN_NAME=?');
    $s->execute([$table, $column]);

    return (int) $s->fetchColumn();
}

function sf_status(PDO $pdo): array
{
    $parts = [];
    foreach (WIDENED as [$table, $column, $old]) {
        $parts['widen:'.$table.'.'.$column] = sf_width($pdo, $table, $column) === WIDE;
    }
    $parts['items:custody'] = array_diff(CUSTODY_COLUMNS, sf_columns($pdo, 'items')) === [];
    foreach (NEW_TABLES as $table) {
        $parts['table:'.$table] = sf_has_table($pdo, $table);
    }
    $applied = count(array_filter($parts));

    return ['parts' => $parts, 'state' => $applied === 0 ? 'old' : ($applied === count($parts) ? 'final' : 'partial')];
}

function sf_ddl(PDO $pdo, array $tables): array
{
    $out = [];
    foreach ($tables as $table) {
        $out[$table] = preg_replace('/ AUTO_INCREMENT=\d+/', '', $pdo->query('SHOW CREATE TABLE `'.$table.'`')->fetch(PDO::FETCH_NUM)[1]);
    }

    return $out;
}

/** Digest over the columns that existed before the migration, ordered by primary key. */
function sf_digest(PDO $pdo): array
{
    $out = [];
    foreach (DIGEST_TABLES as $table) {
        $columns = array_values(array_diff(sf_columns($pdo, $table), CUSTODY_COLUMNS));
        $s = $pdo->prepare("SELECT COLUMN_NAME FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND CONSTRAINT_NAME='PRIMARY' ORDER BY ORDINAL_POSITION");
        $s->execute([$table]);
        $order = $s->fetchAll(PDO::FETCH_COLUMN) ?: $columns;
        $rows = $pdo->query('SELECT `'.implode('`,`', $columns).'` FROM `'.$table.'` ORDER BY `'.implode('`,`', $order).'`')->fetchAll(PDO::FETCH_NUM);
        $out[$table] = ['rows' => count($rows), 'sha256' => hash('sha256', json_encode([$columns, $rows], JSON_THROW_ON_ERROR | JSON_INVALID_UTF8_SUBSTITUTE))];
    }

    return $out;
}

/** CREATE TABLE statements for the new tables, taken from database/core-schema.sql (single source of truth). */
function sf_new_table_sql(): array
{
    $sql = preg_replace('/^--.*$/m', '', file_get_contents(__DIR__.'/../database/core-schema.sql'));
    $out = [];
    foreach (explode(';', $sql) as $stmt) {
        if (preg_match('/CREATE TABLE IF NOT EXISTS `([a-z_]+)`/', $stmt, $m) && in_array($m[1], NEW_TABLES, true)) {
            $out[$m[1]] = trim($stmt);
        }
    }
    if (count($out) !== count(NEW_TABLES)) {
        throw new RuntimeException('core-schema.sql lacks a final-schema table.');
    }

    return $out;
}

function sf_up(PDO $pdo): array
{
    foreach (WIDENED as [$table, $column, $old, $null]) {
        if (sf_width($pdo, $table, $column) !== WIDE) {
            $pdo->exec('ALTER TABLE `'.$table.'` MODIFY `'.$column.'` varchar('.WIDE.') '.$null);
        }
    }
    if (array_diff(CUSTODY_COLUMNS, sf_columns($pdo, 'items')) !== []) {
        $pdo->exec("ALTER TABLE `items`
            ADD COLUMN `custody_status` enum('WITH_FINDER','AT_OTHER_DESK','AT_BM_DESK') DEFAULT NULL AFTER `resolved_at`,
            ADD COLUMN `custody_location` varchar(120) DEFAULT NULL AFTER `custody_status`,
            ADD COLUMN `custody_received_at` datetime DEFAULT NULL AFTER `custody_location`,
            ADD COLUMN `custody_received_by_user_id` int(10) unsigned DEFAULT NULL AFTER `custody_received_at`,
            ADD KEY `idx_items_custody_receiver` (`custody_received_by_user_id`),
            ADD CONSTRAINT `fk_items_custody_receiver` FOREIGN KEY (`custody_received_by_user_id`) REFERENCES `users` (`user_id`) ON DELETE SET NULL ON UPDATE CASCADE,
            ADD CONSTRAINT `chk_item_custody_found` CHECK (`item_type` = 'FOUND' or `custody_status` is null and `custody_location` is null and `custody_received_at` is null)");
    }
    foreach (sf_new_table_sql() as $table => $create) {
        if (! sf_has_table($pdo, $table)) {
            $pdo->exec($create);
        }
    }
    $backfill = ['submitted' => 0, 'review_notes' => 0];
    if ((int) $pdo->query('SELECT COUNT(*) FROM claim_messages')->fetchColumn() === 0) {
        $pdo->beginTransaction();
        try {
            $backfill['submitted'] = $pdo->exec("INSERT INTO claim_messages (claim_id,sender_user_id,sender_role,event_type,body,backfilled,created_at)
                SELECT claim_id,claimant_user_id,'STUDENT','SUBMITTED',ownership_answer,1,created_at FROM claims ORDER BY claim_id");
            $backfill['review_notes'] = $pdo->exec("INSERT INTO claim_messages (claim_id,sender_user_id,sender_role,event_type,body,backfilled,created_at)
                SELECT claim_id,reviewed_by_user_id,'BUILDING_MANAGEMENT',
                    CASE WHEN claim_status='APPROVED' THEN 'APPROVED'
                         WHEN claim_status='REJECTED' AND review_note LIKE 'Pickup released:%' THEN 'PICKUP_RELEASED'
                         WHEN claim_status='REJECTED' THEN 'REJECTED'
                         ELSE 'MORE_INFO_REQUESTED' END,
                    review_note,1,COALESCE(reviewed_at,updated_at)
                FROM claims WHERE review_note IS NOT NULL AND TRIM(review_note)<>'' ORDER BY claim_id");
            $pdo->commit();
        } catch (Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
    }

    return $backfill;
}

function sf_down(PDO $pdo, bool $discard): void
{
    $problems = [];
    foreach (WIDENED as [$table, $column, $old]) {
        if (sf_width($pdo, $table, $column) === WIDE && (int) $pdo->query('SELECT COALESCE(MAX(CHAR_LENGTH(`'.$column.'`)),0) FROM `'.$table.'`')->fetchColumn() > $old) {
            $problems[] = $table.'.'.$column.' holds values longer than '.$old;
        }
    }
    if (! $discard) {
        if (array_diff(CUSTODY_COLUMNS, sf_columns($pdo, 'items')) === [] && (int) $pdo->query('SELECT COUNT(*) FROM items WHERE '.implode(' IS NOT NULL OR ', CUSTODY_COLUMNS).' IS NOT NULL')->fetchColumn() > 0) {
            $problems[] = 'items has custody data';
        }
        if (sf_has_table($pdo, 'claim_messages') && (int) $pdo->query('SELECT COUNT(*) FROM claim_messages WHERE backfilled=0')->fetchColumn() > 0) {
            $problems[] = 'claim_messages has live (non-backfilled) rows';
        }
        foreach (['item_photo_embeddings', 'sessions', 'cache', 'cache_locks'] as $table) {
            if (sf_has_table($pdo, $table) && (int) $pdo->query('SELECT COUNT(*) FROM `'.$table.'`')->fetchColumn() > 0) {
                $problems[] = $table.' has rows';
            }
        }
    }
    if ($problems) {
        throw new RuntimeException('down refused: '.implode('; ', $problems).($discard ? '' : ' (use --discard-new-data to drop new data)'));
    }
    foreach (array_reverse(NEW_TABLES) as $table) {
        if (sf_has_table($pdo, $table)) {
            $pdo->exec('DROP TABLE `'.$table.'`');
        }
    }
    if (array_diff(CUSTODY_COLUMNS, sf_columns($pdo, 'items')) === []) {
        $pdo->exec('ALTER TABLE `items` DROP CONSTRAINT `chk_item_custody_found`, DROP FOREIGN KEY `fk_items_custody_receiver`');
        $pdo->exec('ALTER TABLE `items` DROP KEY `idx_items_custody_receiver`, DROP COLUMN `custody_received_by_user_id`, DROP COLUMN `custody_received_at`, DROP COLUMN `custody_location`, DROP COLUMN `custody_status`');
    }
    foreach (WIDENED as [$table, $column, $old, $null]) {
        if (sf_width($pdo, $table, $column) === WIDE) {
            $pdo->exec('ALTER TABLE `'.$table.'` MODIFY `'.$column.'` varchar('.$old.') '.$null);
        }
    }
}

function sf_run_file(PDO $pdo, string $sql): void
{
    foreach (explode(';', preg_replace('/^--.*$/m', '', $sql)) as $stmt) {
        if (trim($stmt) !== '') {
            try {
                $pdo->exec($stmt);
            } catch (PDOException $e) {
                throw new RuntimeException('Statement failed ('.$e->getMessage().'): '.substr(trim($stmt), 0, 160));
            }
        }
    }
}

function sf_selftest(PDO $pdo, string $home): array
{
    $git = static function (string $path): string {
        $r = shell_exec('git -C '.escapeshellarg(dirname(__DIR__)).' show '.OLD_SCHEMA_COMMIT.':'.$path);
        if (! is_string($r) || $r === '') {
            throw new RuntimeException('Cannot read '.$path.' at '.OLD_SCHEMA_COMMIT);
        }

        return $r;
    };
    $result = [];
    try {
        foreach (SCRATCH as $db) {
            $pdo->exec('DROP DATABASE IF EXISTS `'.$db.'`');
            $pdo->exec('CREATE DATABASE `'.$db.'` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
        }
        // New: fresh provision of the final schema.
        $pdo->exec('USE `'.SCRATCH[1].'`');
        sf_run_file($pdo, file_get_contents(__DIR__.'/../database/core-schema.sql'));
        $fresh = sf_ddl($pdo, $pdo->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN));
        // Old: the pre-migration schema plus reference data and a few synthetic rows.
        $pdo->exec('USE `'.SCRATCH[0].'`');
        sf_run_file($pdo, $git('database/core-schema.sql'));
        sf_run_file($pdo, $git('database/seed-reference.sql'));
        $oldDdl = sf_ddl($pdo, $pdo->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN));
        $pdo->exec("INSERT INTO users (user_id,full_name,email,password_hash,role,avatar_path) VALUES (1,'Selftest Student','s@selftest.invalid','x','STUDENT','avatars/0123456789abcdef0123456789abcdef.jpg'),(2,'Selftest BM','bm@selftest.invalid','x','BUILDING_MANAGEMENT',NULL)");
        $category = (int) $pdo->query('SELECT MIN(category_id) FROM categories')->fetchColumn();
        $pdo->exec("INSERT INTO items (item_id,reporter_user_id,category_id,item_type,title,description,event_date) VALUES (1,1,$category,'FOUND','Selftest umbrella','Blue umbrella','2026-11-20'),(2,1,$category,'LOST','Selftest lost wallet','Brown wallet','2026-11-21')");
        $pdo->exec("INSERT INTO item_photos (photo_id,item_id,file_path,is_primary) VALUES (1,1,'items/0123456789abcdef0123456789abcdef.jpg',1)");
        $pdo->exec("INSERT INTO claims (claim_id,item_id,claimant_user_id,ownership_answer,claim_status,reviewed_by_user_id,review_note,reviewed_at) VALUES (1,1,1,'It has a white handle.','NEED_MORE_INFO',2,'What is written on the strap?','2026-11-22 03:00:00')");
        $before = sf_digest($pdo);
        $backfill = sf_up($pdo);
        $again = sf_up($pdo); // idempotent
        $migrated = sf_ddl($pdo, $pdo->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN));
        $result['up_equals_fresh_provision'] = $migrated == $fresh;
        if ($migrated != $fresh) {
            foreach ($fresh as $t => $d) {
                if (($migrated[$t] ?? null) !== $d) {
                    $result['ddl_mismatch'][$t] = ['migrated' => $migrated[$t] ?? null, 'fresh' => $d];
                }
            }
        }
        $result['digest_unchanged_by_up'] = sf_digest($pdo) == $before;
        $result['backfill'] = $backfill;
        $result['backfill_expected'] = $backfill === ['submitted' => 1, 'review_notes' => 1];
        $result['second_up_noop'] = $again === ['submitted' => 0, 'review_notes' => 0] && sf_status($pdo)['state'] === 'final';
        $pdo->exec("UPDATE items SET custody_status='AT_BM_DESK',custody_location='Shelf B2' WHERE item_id=1");
        try {
            $pdo->exec("UPDATE items SET custody_status='AT_BM_DESK' WHERE item_id=2");
            $result['check_blocks_custody_on_lost'] = false;
        } catch (PDOException) {
            $result['check_blocks_custody_on_lost'] = true;
        }
        try {
            sf_down($pdo, false);
            $result['down_refuses_new_data'] = false;
        } catch (RuntimeException) {
            $result['down_refuses_new_data'] = true;
        }
        sf_down($pdo, true);
        $result['down_restores_old_ddl'] = sf_ddl($pdo, $pdo->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN)) == $oldDdl;
        $result['digest_unchanged_by_down'] = sf_digest($pdo) == $before;
        $result['state_after_down'] = sf_status($pdo)['state'];
    } finally {
        foreach (SCRATCH as $db) {
            $pdo->exec('DROP DATABASE IF EXISTS `'.$db.'`');
        }
        $pdo->exec('USE `'.$home.'`');
    }
    $result['passed'] = ($result['up_equals_fresh_provision'] ?? false) && $result['digest_unchanged_by_up'] && $result['backfill_expected'] && $result['second_up_noop']
        && $result['check_blocks_custody_on_lost'] && $result['down_refuses_new_data'] && $result['down_restores_old_ddl'] && $result['digest_unchanged_by_down'] && $result['state_after_down'] === 'old';

    return $result;
}

function sf_assert_quiet(): void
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
    throw new RuntimeException('schema-final.php runs only on phase8-dev and demo.');
}
set_exception_handler(static function (Throwable $e): never {
    fwrite(STDERR, 'schema-final failed: '.get_class($e).': '.$e->getMessage().' at '.basename($e->getFile()).':'.$e->getLine().PHP_EOL);
    exit(1);
});
$action = $argv[1] ?? '';
$pdo = AcademicSnapshot::admin();
$home = Workspace::profile()['database'];
$receiptFile = Workspace::storage().'/schema-final-before.json';
$out = ['action' => $action, 'profile' => $profile];
if ($action === 'status') {
    $out += sf_status($pdo);
} elseif ($action === 'digest') {
    $out['digest'] = sf_digest($pdo);
} elseif ($action === 'up') {
    sf_assert_quiet();
    $status = sf_status($pdo);
    if ($status['state'] === 'old') {
        $receipt = ['saved_at_utc' => gmdate('c'), 'ddl' => sf_ddl($pdo, ALTERED), 'digest' => sf_digest($pdo)];
        Workspace::assertPath($receiptFile);
        file_put_contents($receiptFile, json_encode($receipt, JSON_PRETTY_PRINT | JSON_THROW_ON_ERROR));
    } elseif (! is_file($receiptFile)) {
        throw new RuntimeException('Partial or final schema without a pre-migration receipt; refusing.');
    }
    $receipt = json_decode(file_get_contents($receiptFile), true, 64, JSON_THROW_ON_ERROR);
    $out['backfill'] = sf_up($pdo);
    $out += sf_status($pdo);
    $out['digest_unchanged'] = sf_digest($pdo) == $receipt['digest'];
    $out['claim_messages'] = (int) $pdo->query('SELECT COUNT(*) FROM claim_messages')->fetchColumn();
    if ($out['state'] !== 'final' || ! $out['digest_unchanged']) {
        throw new RuntimeException('up did not reach the final schema with unchanged data: '.json_encode($out));
    }
} elseif ($action === 'down') {
    sf_assert_quiet();
    if (! is_file($receiptFile)) {
        throw new RuntimeException('No pre-migration receipt; refusing.');
    }
    $receipt = json_decode(file_get_contents($receiptFile), true, 64, JSON_THROW_ON_ERROR);
    sf_down($pdo, in_array('--discard-new-data', $argv, true));
    $out += sf_status($pdo);
    $out['ddl_restored'] = sf_ddl($pdo, ALTERED) == $receipt['ddl'];
    $out['digest_unchanged'] = sf_digest($pdo) == $receipt['digest'];
    if ($out['state'] !== 'old' || ! $out['ddl_restored'] || ! $out['digest_unchanged']) {
        throw new RuntimeException('down did not restore the receipt state: '.json_encode($out));
    }
} elseif ($action === 'selftest') {
    $out['selftest'] = sf_selftest($pdo, $home);
} else {
    throw new RuntimeException('Usage: schema-final.php status|digest|up|down [--discard-new-data]|selftest');
}
echo json_encode($out, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES).PHP_EOL;
if ($action === 'selftest' && ! $out['selftest']['passed']) {
    exit(1);
}
