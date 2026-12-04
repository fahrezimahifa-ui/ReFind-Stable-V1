<?php

use App\Support\Workspace;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;

require __DIR__.'/academic-bootstrap.php';
try {
    $p = Workspace::profile();
    $db = DB::connection();
    $grantee = "'".$p['username']."'@'127.0.0.1'";
    $test = $p['profile'] === 'academic-test';
    // phase6-dev is the disposable Phase 6 profile; its exact expected set adds the reviewed claim grants.
    $p6 = in_array($p['profile'], Workspace::DEV_PROFILES, true);
    $p7 = in_array($p['profile'], ['phase7-dev', 'phase8-dev', 'demo'], true); // adds the reviewed Phase 7 pickup grants
    $p8 = in_array($p['profile'], ['phase8-dev', 'demo'], true); // the demo's set equals phase8-dev's; adds the reviewed Phase 8 notification/account/registration/custody grants
    $active = $test || config('refind.report_effects');
    $schema = array_map(fn ($r) => (array) $r, $db->select('SELECT TABLE_SCHEMA,PRIVILEGE_TYPE,IS_GRANTABLE FROM information_schema.SCHEMA_PRIVILEGES WHERE GRANTEE=?', [$grantee]));
    if ($schema !== [['TABLE_SCHEMA' => $p['database'], 'PRIVILEGE_TYPE' => 'SELECT', 'IS_GRANTABLE' => 'NO']]) {
        throw new RuntimeException('SAFETY GATE FAILED: schema privilege');
    }
    $global = $db->select('SELECT PRIVILEGE_TYPE,IS_GRANTABLE FROM information_schema.USER_PRIVILEGES WHERE GRANTEE=?', [$grantee]);
    foreach ($global as $g) {
        if ($g->PRIVILEGE_TYPE !== 'USAGE' || $g->IS_GRANTABLE !== 'NO') {
            throw new RuntimeException('SAFETY GATE FAILED: global privilege');
        }
    }
    if ($db->selectOne('SELECT CURRENT_ROLE() AS r')->r !== null) {
        throw new RuntimeException('SAFETY GATE FAILED: role grants');
    }
    $allowed = [];
    $add = function ($table, $priv, $cols) use (&$allowed) {
        foreach (explode(',', $cols) as $column) {
            $allowed[$table.'|'.$column.'|'.$priv] = true;
        }
    };
    if ($active) {
        $add('items', 'INSERT', 'reporter_user_id,category_id,location_id,status_id,item_type,title,description,location_detail,event_date,event_time,verification_clue');
        $add('items', 'UPDATE', 'title,description,category_id,location_id,location_floor_id,location_detail,event_date,event_time,verification_clue');
        $add('item_photos', 'INSERT', 'item_id,photo_kind,file_path');
        $add('item_photos', 'UPDATE', 'is_primary');
    }
    if (config('refind.report_effects')) {
        $add('items', 'UPDATE', 'status_id,resolved_at');
        $add('item_matches', 'INSERT', 'lost_item_id,found_item_id,match_score');
        $add('item_status_history', 'INSERT', 'item_id,status_id,changed_by_user_id,note');
        $add('notifications', 'INSERT', 'user_id,notification_type,title,message,item_id,claim_id');
    }
    if ($p6) {
        $add('claims', 'INSERT', 'item_id,related_lost_item_id,claimant_user_id,ownership_answer');
        $add('claims', 'UPDATE', 'ownership_answer,related_lost_item_id,claim_status,reviewed_by_user_id,review_note,reviewed_at');
        $add('claim_photos', 'INSERT', 'claim_id,file_path');
        $add('item_matches', 'INSERT', 'match_status,confirmed_by_user_id,confirmed_at');
        $add('item_matches', 'UPDATE', 'match_score,match_status,confirmed_by_user_id,confirmed_at');
        $add('handovers', 'INSERT', 'claim_id,pickup_location_id,handled_by_user_id,notes');
    }
    if ($p7) {
        $add('handovers', 'UPDATE', 'handover_status,pickup_location_id,scheduled_at,completed_at,handled_by_user_id,notes');
    }
    if ($p8) {
        $add('notifications', 'UPDATE', 'is_read');
        $add('users', 'UPDATE', 'full_name,password_hash,avatar_path');
        $add('users', 'INSERT', 'full_name,email,password_hash,role,is_active,student_id,avatar_path');
        $add('items', 'INSERT', 'custody_status,custody_location');
        $add('items', 'UPDATE', 'custody_status,custody_location,custody_received_at,custody_received_by_user_id');
    }
    $columns = array_map(fn ($r) => (array) $r, $db->select('SELECT TABLE_SCHEMA,TABLE_NAME,COLUMN_NAME,PRIVILEGE_TYPE,IS_GRANTABLE FROM information_schema.COLUMN_PRIVILEGES WHERE GRANTEE=?', [$grantee]));
    $actual = [];
    foreach ($columns as $c) {
        if ($c['TABLE_SCHEMA'] !== $p['database'] || $c['IS_GRANTABLE'] !== 'NO') {
            throw new RuntimeException('SAFETY GATE FAILED: foreign column privilege');
        }$actual[$c['TABLE_NAME'].'|'.$c['COLUMN_NAME'].'|'.$c['PRIVILEGE_TYPE']] = true;
    }
    ksort($allowed);
    ksort($actual);
    if ($allowed !== $actual) {
        throw new RuntimeException('SAFETY GATE FAILED: column privileges differ');
    }
    $expected = [];
    if ($test) {
        foreach (['INSERT', 'UPDATE', 'DELETE'] as $priv) {
            $expected[] = '_foundation_probe|'.$priv;
        }
    }if ($active) {
        $expected[] = '_write_operations|INSERT';
        $expected[] = 'items|DELETE';
        $expected[] = 'item_photos|DELETE';
    }if (config('refind.report_effects')) {
        $expected[] = 'item_matches|DELETE';
    }if ($p6) {
        $expected[] = 'claim_photos|DELETE';
    }if ($p7) {
        $expected[] = 'handovers|DELETE';
    }sort($expected);
    $tables = array_map(fn ($r) => (array) $r, $db->select('SELECT TABLE_SCHEMA,TABLE_NAME,PRIVILEGE_TYPE,IS_GRANTABLE FROM information_schema.TABLE_PRIVILEGES WHERE GRANTEE=?', [$grantee]));
    $actual = [];
    foreach ($tables as $t) {
        if ($t['TABLE_SCHEMA'] !== $p['database'] || $t['IS_GRANTABLE'] !== 'NO') {
            throw new RuntimeException('SAFETY GATE FAILED: foreign table privilege');
        }$actual[] = $t['TABLE_NAME'].'|'.$t['PRIVILEGE_TYPE'];
    }sort($actual);
    if ($actual !== $expected) {
        throw new RuntimeException('SAFETY GATE FAILED: table privileges differ');
    }
    foreach (['refind_laravel_dev', 'refind_laravel_test', ...($p8 ? ['refind_laravel_b_dev', 'refind_laravel_b_test', 'refind_laravel_p6_dev', 'refind_laravel_p7_dev'] : ($p7 ? ['refind_laravel_b_dev', 'refind_laravel_b_test', 'refind_laravel_p6_dev'] : ($p6 ? ['refind_laravel_b_dev', 'refind_laravel_b_test'] : [$test ? 'refind_laravel_b_dev' : 'refind_laravel_b_test']))), 'refind_db_0_2_0', 'refind_db_0_2_0_test'] as $foreign) {
        foreach (['SELECT * FROM `'.$foreign.'`.users LIMIT 0', 'UPDATE `'.$foreign.'`.users SET full_name=full_name WHERE 1=0'] as $sql) {
            try {
                $db->statement($sql);
                throw new RuntimeException('SAFETY GATE FAILED: foreign access');
            } catch (QueryException$e) {
                if (! in_array((int) $e->errorInfo[1], [1044, 1142, 1143], true)) {
                    throw $e;
                }
            }
        }
    }
    $protected = $p6 ? [$p8 ? 'UPDATE users SET role=role WHERE 1=0' : 'UPDATE users SET full_name=full_name WHERE 1=0', 'UPDATE users SET email=email WHERE 1=0', 'UPDATE users SET is_active=is_active WHERE 1=0', 'DELETE FROM users WHERE 1=0', 'UPDATE items SET reporter_user_id=reporter_user_id WHERE 1=0', 'UPDATE items SET item_type=item_type WHERE 1=0', 'UPDATE item_matches SET lost_item_id=lost_item_id WHERE 1=0', 'UPDATE item_matches SET found_item_id=found_item_id WHERE 1=0', $p8 ? 'UPDATE notifications SET user_id=user_id WHERE 1=0' : 'UPDATE notifications SET is_read=is_read WHERE 1=0', 'DELETE FROM _write_operations WHERE 1=0', 'UPDATE claims SET claimant_user_id=claimant_user_id WHERE 1=0', 'UPDATE claims SET item_id=item_id WHERE 1=0', 'DELETE FROM claims WHERE 1=0', ...($p7 ? ['UPDATE handovers SET claim_id=claim_id WHERE 1=0', 'UPDATE handovers SET created_at=created_at WHERE 1=0'] : ['DELETE FROM handovers WHERE 1=0', 'UPDATE handovers SET handover_status=handover_status WHERE 1=0']), 'DELETE FROM notifications WHERE 1=0'] : ['UPDATE users SET full_name=full_name WHERE 1=0', 'UPDATE items SET reporter_user_id=reporter_user_id WHERE 1=0', 'UPDATE items SET item_type=item_type WHERE 1=0', 'UPDATE item_matches SET match_status=match_status WHERE 1=0', 'UPDATE item_matches SET match_score=match_score WHERE 1=0', 'UPDATE item_matches SET lost_item_id=lost_item_id WHERE 1=0', 'UPDATE item_matches SET found_item_id=found_item_id WHERE 1=0', 'UPDATE notifications SET is_read=is_read WHERE 1=0', 'DELETE FROM _write_operations WHERE 1=0'];
    foreach ($protected as $sql) {
        try {
            $db->statement($sql);
            throw new RuntimeException('SAFETY GATE FAILED: protected mutation');
        } catch (QueryException$e) {
            if (! in_array((int) $e->errorInfo[1], [1142, 1143], true)) {
                throw $e;
            }
        }
    }
    echo json_encode(['profile' => $p['profile'], 'passed' => true, 'schema_grants' => $schema, 'table_grants' => $tables, 'column_grants' => $columns, 'cross_schema_select_update_denials' => $p8 ? 16 : ($p7 ? 14 : ($p6 ? 12 : 10)), 'protected_mutation_denials' => count($protected), 'native_server_contacted' => false], JSON_PRETTY_PRINT);
} catch (Throwable$e) {
    fwrite(STDERR, $e->getMessage());
    exit(1);
}
VerificationReceipt::complete(24, ['profile' => $p['profile'], 'schema_grants' => $schema, 'table_grants' => $tables, 'column_grants' => $columns, 'cross_schema_denials' => 10, 'protected_mutation_denials' => 9, 'native_server_contacted' => false]);
