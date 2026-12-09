<?php

namespace App\Http\Controllers;

use App\Exceptions\ContractError;
use App\Services\AuthService;
use App\Services\RegistrationService;
use App\Services\SafeReturnUrl;
use App\Support\ClaimStages;
use App\Support\Contract;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

final class PageController
{
    public static function asset(string $path): string
    {
        $clean = ltrim($path, '/');
        $full = public_path($clean);
        $mtime = @filemtime($full);

        return $mtime ? $clean.'?v='.$mtime : $clean;
    }

    private function navData(Request $r, AuthService $auth, ?\App\Models\User $u, string $page): array
    {
        $bm = $u?->role === 'BUILDING_MANAGEMENT';
        $bmReports = $bm && ClaimStages::has('status');
        $bmPickups = $bm && ClaimStages::has('pickup');
        $bmTabRaw = $r->query('tab') === 'pickups' ? 'handover' : $r->query('tab');
        $bmTab = $page === 'bm'
            ? (($bmTabRaw === 'reports' && $bmReports) ? 'reports' : (($bmTabRaw === 'handover' && $bmPickups) ? 'handover' : 'claims'))
            : '';
        $bmClaimsCount = null;
        $bmPickupsCount = null;
        $bmPickupsOverdue = 0;
        if ($bm) {
            try {
                $bmClaimsCount = (int) DB::selectOne("SELECT COUNT(*) AS n FROM claims WHERE claim_status IN ('PENDING','NEED_MORE_INFO')")->n;
            } catch (\Throwable) {
                $bmClaimsCount = null;
            }
            if ($bmPickups) {
                try {
                    $bmPickupsCount = (int) DB::selectOne("SELECT COUNT(*) AS n FROM handovers WHERE handover_status IN ('PENDING','SCHEDULED')")->n;
                    $nowCampus = (new \DateTimeImmutable('now', new \DateTimeZone('Asia/Jakarta')))->format('Y-m-d H:i:s');
                    $bmPickupsOverdue = (int) DB::selectOne("SELECT COUNT(*) AS n FROM handovers WHERE handover_status = 'SCHEDULED' AND scheduled_at IS NOT NULL AND scheduled_at < ?", [$nowCampus])->n;
                } catch (\Throwable) {
                    $bmPickupsCount = null;
                    $bmPickupsOverdue = 0;
                }
            }
        }

        return [
            'NAV_USER' => $u ? $auth->identity($u) : null,
            'NAV_PAGE' => $page,
            'NAV_UNREAD' => $u ? (int) DB::selectOne('SELECT COUNT(*) AS n FROM notifications WHERE user_id=? AND is_read=0', [$u->user_id])->n : 0,
            'NAV_ORIGIN' => $r->query('origin') === 'notifications' ? 'notifications' : '',
            'NAV_BM_TAB' => $bmTab,
            'NAV_BM_REPORTS' => $bmReports,
            'NAV_BM_PICKUPS' => $bmPickups,
            'NAV_BM_CLAIMS_COUNT' => $bmClaimsCount,
            'NAV_BM_PICKUPS_COUNT' => $bmPickupsCount,
            'NAV_BM_PICKUPS_OVERDUE' => $bmPickupsOverdue,
        ];
    }

    public function speculationRules()
    {
        return response('{"prefetch":[{"where":{"href_matches":"/*.html"},"eagerness":"moderate"}]}', 200, ['Content-Type' => 'application/speculationrules+json'] + Contract::headers(false));
    }

    public function show(Request $r, AuthService $auth, SafeReturnUrl $urls)
    {
        $route = strtolower(trim($r->path(), '/'));
        if ($route === '') {
            $route = 'index.html';
        }$def = $urls->pageRoutes()[$route] ?? null;
        if (! $def) {
            throw new ContractError('Page not found.', 404, 'not_found');
        }$u = $auth->current();
        $user = $u ? ['role' => $u->role] : null;
        if ($route === 'register.html' && ($user || ! RegistrationService::available())) {
            return redirect($user ? $urls->landingUrl($user) : '/login.html');
        }
        if (! $user && $route === 'index.html') {
            return redirect('/login.html');
        }
        if ($def['roles'] && ! $user) {
            return redirect('/login.html?return='.rawurlencode($urls->safeReturn($r->getRequestUri())));
        }
        if ($def['roles'] && ! in_array($u->role, $def['roles'], true)) {
            return response()->view('message', ['TITLE' => 'Access not available', 'MESSAGE' => 'This page belongs to another role.', 'BACK_URL' => $urls->landingUrl($user), 'BASE_PATH' => '/'] + $this->navData($r, $auth, $u, 'message'), 403, Contract::headers(false));
        }
        if ($user && ($route === 'login.html' || ($u->role === 'BUILDING_MANAGEMENT' && ($route === 'index.html' || ($route === 'browse.html' && ClaimStages::has('status')))))) {
            return redirect($route === 'login.html' ? $urls->safeReturn($r->query('return', ''), $user) : ($route === 'browse.html' ? '/admin.html?tab=reports' : $urls->landingUrl($user)));
        }
        // BM Reports tab needs the Phase 8 status stage; Pickups needs the Phase 7 pickup stage.
        $unsupportedBmTab = $route === 'admin.html' && (($r->query('tab') === 'reports' && ! ClaimStages::has('status')) || ($r->query('tab') === 'handover' && ! ClaimStages::has('pickup')));
        // The claim form exists only where the Phase 6 Student stage is enabled (fail closed elsewhere).
        $served = array_merge(['home.html', 'login.html', 'browse.html', 'item.html', 'report.html', 'my-reports.html', 'bm.html'], ClaimStages::has('student') ? ['claim.html'] : [], ClaimStages::has('pickup') ? ['notifications.html'] : [], ClaimStages::has('history') ? ['history.html'] : [], ClaimStages::has('account') ? ['profile.html', 'settings.html'] : [], RegistrationService::available() ? ['register.html'] : []);
        if ($unsupportedBmTab || ! in_array($def['page'], $served, true)) {
            return response()->view('message', ['TITLE' => 'Not available in this proof of concept', 'MESSAGE' => 'This workflow is reserved for a later reviewed migration phase.', 'BACK_URL' => $u->role === 'BUILDING_MANAGEMENT' ? '/admin.html?tab=claims' : '/index.html', 'BASE_PATH' => '/'] + $this->navData($r, $auth, $u, 'message'), 501, Contract::headers(false));
        }
        $pageName = basename($def['page'], '.html');

        return response()->view($pageName, ['BASE_PATH' => '/', 'USER_ROLE' => $u ? $u->role : '', 'CLAIMS_READ_ONLY' => ClaimStages::has('student') ? 'false' : 'true', 'BM_DECISIONS' => implode(' ', ClaimStages::decisions()), 'HANDOVERS_UNAVAILABLE' => ClaimStages::has('pickup') ? 'false' : 'true', 'STAFF_REPORTS_UNAVAILABLE' => ClaimStages::has('status') ? 'false' : 'true', 'NOTIFICATIONS_READ_ONLY' => ClaimStages::has('notifications') ? 'false' : 'true', 'CUSTODY' => ClaimStages::has('custody') ? 'true' : 'false'] + $this->navData($r, $auth, $u, $pageName), 200, Contract::headers(false) + ['Speculation-Rules' => '"/speculation-rules.json"']);
    }
}
