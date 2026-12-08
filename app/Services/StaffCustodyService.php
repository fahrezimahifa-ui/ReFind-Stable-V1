<?php

namespace App\Services;

use App\Exceptions\ContractError;
use App\Foundation\MediaJournal;
use App\Foundation\WriteContext;
use App\Foundation\WriteCoordinator;
use App\Repositories\StaffReportRepository;
use App\Support\ClaimStages;
use App\Support\Contract;
use App\Support\Custody;
use Illuminate\Http\Request;
use Throwable;

/**
 * SD-01 custody by Building Management (IS301 'Stored at', 4 Dec 2026): record where a Found item is now. Choosing the
 * BM desk records the intake once (received at in UTC, received by); the other choices clear it. Allowed on any Found
 * report that is not Returned, also while a claim or pickup is in progress. Status, claims and history are untouched.
 */
final class StaffCustodyService
{
    public function __construct(private MediaJournal $journal, private WriteCoordinator $writes) {}

    public function mutate(array $user, Request $request, ?callable $fault = null, ?callable $commitTransport = null): array
    {
        if (! ClaimStages::has('custody')) {
            throw new ContractError('This operation is not available in the proof of concept.', 501, 'feature_pending');
        }
        if (($user['role'] ?? null) !== 'BUILDING_MANAGEMENT') {
            throw new ContractError('This action is not available to your role.', 403, 'forbidden');
        }
        $data = $request->request->all();
        Contract::allowed($data, ['action', 'id', 'custody', 'custody_location', 'revision', '_csrf']);
        $id = Contract::id($data['id'] ?? null);
        [$status, $place] = Custody::parse($data);
        $actor = (int) $user['user_id'];
        $operation = $this->journal->create();
        try {
            return $this->writes->run($operation, function (WriteContext $context) use ($data, $id, $status, $place, $actor) {
                $db = $context->connection;
                $item = (array) $context->lockItems([$id])[$id];
                $history = (int) $db->selectOne('SELECT COALESCE(MAX(history_id),0) AS id FROM item_status_history WHERE item_id=?', [$id])->id;
                $expected = $data['revision'] ?? '';
                if (! is_string($expected) || ! preg_match('/^[a-f0-9]{64}$/D', $expected) || ! hash_equals(StaffReportRepository::revision($item, $history), $expected)) {
                    throw new ContractError('This record changed. Refresh the detail before deciding again.', 409, 'state_conflict');
                }
                if ($item['item_type'] !== 'FOUND' || $item['status_code'] === 'RESOLVED') {
                    throw new ContractError('Only Found reports that are not returned record where the item is now.', 409, 'state_conflict');
                }
                if ($status === 'AT_BM_DESK') {
                    // A first intake stamps who received it and when; moving it within the BM desk keeps that record.
                    $db->update('UPDATE items SET custody_status=?,custody_location=?,custody_received_at=COALESCE(custody_received_at,UTC_TIMESTAMP()),custody_received_by_user_id=COALESCE(custody_received_by_user_id,?) WHERE item_id=?', [$status, $place, $actor, $id]);
                } else {
                    $db->update('UPDATE items SET custody_status=?,custody_location=?,custody_received_at=NULL,custody_received_by_user_id=NULL WHERE item_id=?', [$status, $place, $id]);
                }

                return ['id' => (string) $id, 'custody' => $status];
            }, $fault, $commitTransport);
        } catch (Throwable $error) {
            throw ClaimService::nativeConflict($error, 'The workflow changed while saving. Refresh and retry.', 'Another workflow is saving. Please retry.');
        }
    }
}
