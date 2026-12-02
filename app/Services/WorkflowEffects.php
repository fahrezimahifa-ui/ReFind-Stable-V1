<?php

namespace App\Services;

use App\Database\PinnedMariaDbConnection;
use RuntimeException;

/**
 * Native v1.0 claim/review status, history and notification effects (native app/repository.php and
 * app/workflow.php helpers). Every write uses the coordinator-owned pinned connection inside its owned
 * transaction and relies on the caller's ordered parent locks. Report effects stay in ReportEffects.
 */
final class WorkflowEffects
{
    /** Phase 6-8 transitions: claims/pickups plus Phase 8 manual BM status (UNDER_REVIEW, UNCLAIMED_CLOSED). */
    private const ALLOWED = ['OPEN', 'UNDER_REVIEW', 'POTENTIAL_MATCH', 'VERIFICATION', 'HANDOVER', 'RESOLVED', 'UNCLAIMED_CLOSED'];

    public const NAMES = ['OPEN' => 'Reported', 'UNDER_REVIEW' => 'Under review', 'POTENTIAL_MATCH' => 'Possible match', 'VERIFICATION' => 'Claim review',
        'HANDOVER' => 'Ready for pickup', 'RESOLVED' => 'Returned', 'UNCLAIMED_CLOSED' => 'Never retrieved'];

    public function __construct(private PinnedMariaDbConnection $db, private RuleMatcher $matcher) {}

    public function confirmedMatch(int $id): ?object
    {
        return $this->db->selectOne("SELECT * FROM item_matches WHERE match_status='CONFIRMED' AND (lost_item_id=? OR found_item_id=?) LIMIT 1", [$id, $id]);
    }

    public function hasSuggestion(int $id): bool
    {
        return (bool) $this->db->selectOne("SELECT match_id FROM item_matches WHERE match_status='SUGGESTED' AND (lost_item_id=? OR found_item_id=?) LIMIT 1", [$id, $id]);
    }

    public function history(array $item, int $actor, string $note): void
    {
        $this->db->assertOwnedTransaction();
        $this->db->insert('INSERT INTO item_status_history(item_id,status_id,changed_by_user_id,note) VALUES (?,?,?,?)', [(int) $item['item_id'], (int) $item['status_id'], $actor, mb_substr($note, 0, 500)]);
    }

    public function notify(int $user, string $type, string $title, string $message, ?int $itemId = null, ?int $claimId = null): void
    {
        $this->db->assertOwnedTransaction();
        $this->db->insert('INSERT INTO notifications(user_id,notification_type,title,message,item_id,claim_id) VALUES (?,?,?,?,?,?)', [$user, $type, $title, mb_substr($message, 0, 500), $itemId, $claimId]);
    }

    public function statusChange(array &$item, string $code, int $actor, string $note, bool $notify = true): void
    {
        if ($item['status_code'] === $code) {
            return;
        }
        if (! in_array($code, self::ALLOWED, true)) {
            throw new RuntimeException('Unsupported report status.');
        }
        $this->db->assertOwnedTransaction();
        $status = $this->db->selectOne('SELECT status_id FROM item_statuses WHERE status_code=?', [$code]);
        if (! $status) {
            throw new RuntimeException('Unknown status.');
        }
        $resolved = in_array($code, ['RESOLVED', 'UNCLAIMED_CLOSED'], true) ? gmdate('Y-m-d H:i:s') : null;
        $this->db->update('UPDATE items SET status_id=?,resolved_at=? WHERE item_id=?', [(int) $status->status_id, $resolved, (int) $item['item_id']]);
        $item['status_id'] = $status->status_id;
        $item['status_code'] = $code;
        $this->history($item, $actor, $note);
        if (! $notify) {
            return;
        }
        $title = mb_substr(trim((string) $item['title']), 0, 120);
        $found = ($item['item_type'] ?? '') === 'FOUND';
        if ($code === 'POTENTIAL_MATCH') {
            $this->notify((int) $item['reporter_user_id'], 'STATUS_CHANGED', 'Possible match found', 'A report that may match "'.$title.'" was added. Open it to compare the details; ownership is not verified yet.', (int) $item['item_id']);
        } else {
            $message = match (true) {
                $found && $code === 'VERIFICATION' => 'Someone submitted a claim for your Found report "'.$title.'". Building Management is reviewing it — if you still have the item, please drop it off at the Building Management desk.',
                $found && $code === 'HANDOVER' => 'Owner verified by Building Management for "'.$title.'" — they will arrange pickup with the owner.',
                $found && $code === 'RESOLVED' => 'Your Found report "'.$title.'" has been returned to its verified owner.',
                $found && $code === 'OPEN' => 'Your Found report "'.$title.'" is now Reported and available again.',
                default => 'Your report "'.$title.'" is now: '.self::NAMES[$code].'.',
            };
            $this->notify((int) $item['reporter_user_id'], 'STATUS_CHANGED', self::NAMES[$code], $message, (int) $item['item_id']);
        }
    }

    /** Marks BM claim-review alerts read once Building Management decides or a claimant withdraws/resubmits. */
    public function markClaimQueuedRead(array $claimIds): void
    {
        if (! \App\Support\ClaimStages::has('notifications')) {
            return;
        }
        $ids = array_values(array_unique(array_filter(array_map('intval', $claimIds), fn ($id) => $id > 0)));
        if (! $ids) {
            return;
        }
        $this->db->assertOwnedTransaction();
        $marks = implode(',', array_fill(0, count($ids), '?'));
        $this->db->update("UPDATE notifications SET is_read=1 WHERE notification_type='CLAIM_QUEUED' AND is_read=0 AND claim_id IN ($marks)", $ids);
    }

    /** Moves an active report back to its idle state once no claim is reviewing it. */
    public function settleIdle(array &$item, int $actor, string $note, bool $notify = false): void
    {
        $this->statusChange($item, $this->hasSuggestion((int) $item['item_id']) ? 'POTENTIAL_MATCH' : 'OPEN', $actor, $note, $notify);
    }

    public function settlePotentialStates(array &$locked, int $actor): void
    {
        foreach ($locked as &$item) {
            if ($item['status_code'] !== 'POTENTIAL_MATCH' || $this->confirmedMatch((int) $item['item_id'])) {
                continue;
            }
            if (! $this->hasSuggestion((int) $item['item_id'])) {
                $this->statusChange($item, 'OPEN', $actor, 'No current matching suggestions.', false);
            }
        }
        unset($item);
    }

    /** One hop of SUGGESTED neighbours, so cleanup never touches an unlocked parent report. */
    public function matchingRelatedIds(array $ids): array
    {
        $ids = array_values(array_unique(array_map('intval', $ids)));
        if (! $ids) {
            return [];
        }
        $marks = implode(',', array_fill(0, count($ids), '?'));
        foreach ($this->db->select("SELECT lost_item_id,found_item_id FROM item_matches WHERE match_status='SUGGESTED' AND (lost_item_id IN ($marks) OR found_item_id IN ($marks))", [...$ids, ...$ids]) as $match) {
            $ids[] = (int) $match->lost_item_id;
            $ids[] = (int) $match->found_item_id;
        }

        return array_values(array_unique($ids));
    }

    public function activeBmIds(): array
    {
        return array_map(fn ($r) => (int) $r->user_id, $this->db->select("SELECT user_id FROM users WHERE role='BUILDING_MANAGEMENT' AND is_active=1"));
    }

    public function score(array $lost, array $found): int
    {
        return $this->matcher->score($lost, $found);
    }
}
