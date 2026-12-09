<?php

namespace App\Http\Controllers;

use App\Exceptions\ContractError;
use App\Repositories\ClaimReadRepository;
use App\Repositories\HandoverReadRepository;
use App\Repositories\ItemReadRepository;
use App\Repositories\StaffReportRepository;
use App\Services\AuthService;
use App\Support\ClaimStages;
use App\Support\Contract;
use App\Visual\VisualSearch;
use Illuminate\Http\Request;

/**
 * Photo search endpoints (Laravel divergence from native, owner decision 25 Nov 2026):
 *   POST /api/visual-search.php         Signed-in users (Students & BM), Explore: 1–3 photo[] + Explore's structured filters
 *   POST /api/staff-visual-search.php   Building Management, Reports (default), Claims & Pickups: 1–3 photo[] + resource/type/status
 * Both answer with similarity labels only; Building Management still decides ownership.
 */
final class VisualSearchController
{
    public function explore(Request $r, AuthService $auth, VisualSearch $search, ItemReadRepository $items)
    {
        $u = $auth->require();
        Contract::allowed($r->query(), []);
        $user = ['user_id' => (string) $u->user_id, 'role' => $u->role];
        $result = $search->run($r, $user, 'explore');
        $cards = $result['state'] === 'matches' ? $items->rankedCards($result['matches'], $user) : [];

        return Contract::json(['state' => $result['state'] === 'matches' && ! $cards ? 'no_match' : $result['state'], 'items' => $cards]);
    }

    public function staffReports(Request $r, AuthService $auth, VisualSearch $search, StaffReportRepository $reports, ClaimReadRepository $claims, HandoverReadRepository $handovers)
    {
        $u = $auth->require('BUILDING_MANAGEMENT');
        Contract::allowed($r->query(), []);
        $resource = Contract::text($r->request->all(), 'resource', 20, false) ?: 'reports';
        if (! in_array($resource, ['reports', 'claims', 'handover'], true)) {
            throw new ContractError('Invalid staff resource.', 400);
        }
        if ($resource === 'reports' && ! ClaimStages::has('status')) {
            throw new ContractError('This operation is not available in the proof of concept.', 501, 'feature_pending');
        }
        if ($resource === 'handover' && ! ClaimStages::has('pickup')) {
            throw new ContractError('This operation is not available in the proof of concept.', 501, 'feature_pending');
        }
        $identity = $auth->identity($u);
        $status = Contract::text($r->request->all(), 'status', 40, false);
        $result = $search->run($r, ['user_id' => (string) $u->user_id, 'role' => $u->role], 'staff');
        if ($resource === 'claims') {
            $list = $result['state'] === 'matches' ? $claims->projectRanked($result['matches'], $status) : [];

            return Contract::json(['state' => $result['state'] === 'matches' && ! $list ? 'no_match' : $result['state'], 'claims' => $list, 'total' => count($list), 'page' => 1, 'pages' => 1]);
        }
        if ($resource === 'handover') {
            $list = $result['state'] === 'matches' ? $handovers->projectRanked($result['matches'], $status, $identity) : [];

            return Contract::json(['state' => $result['state'] === 'matches' && ! $list ? 'no_match' : $result['state'], 'handovers' => $list, 'total' => count($list), 'page' => 1, 'pages' => 1]);
        }
        $list = $result['state'] === 'matches' ? $reports->projectRanked($result['matches'], $identity) : [];

        return Contract::json(['state' => $result['state'] === 'matches' && ! $list ? 'no_match' : $result['state'], 'reports' => $list, 'total' => count($list), 'page' => 1, 'pages' => 1]);
    }
}
