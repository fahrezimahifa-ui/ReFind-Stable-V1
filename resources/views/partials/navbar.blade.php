@php
  $navUser = $NAV_USER ?? null;
  $navSignedIn = is_array($navUser);
  $navBm = $navSignedIn && (($navUser['role'] ?? '') === 'BUILDING_MANAGEMENT');
  $navPage = (string) ($NAV_PAGE ?? '');
  $navOrigin = (string) ($NAV_ORIGIN ?? '');
  $navName = $navSignedIn ? (string) ($navUser['name'] ?? '') : '';
  $navAvatar = $navSignedIn ? ($navUser['avatar_url'] ?? null) : null;
  $navParts = preg_split('/\s+/u', trim($navName), -1, PREG_SPLIT_NO_EMPTY) ?: [];
  $navInitials = '';
  foreach (array_slice($navParts, 0, 2) as $part) {
      $navInitials .= mb_strtoupper(mb_substr($part, 0, 1, 'UTF-8'), 'UTF-8');
  }
  $navHomeHref = $BASE_PATH.(! $navSignedIn ? 'login.html' : ($navBm ? 'admin.html?tab=claims' : 'index.html'));
  $navUnread = $navSignedIn ? max(0, (int) ($NAV_UNREAD ?? 0)) : 0;
  $navUnreadText = $navUnread > 99 ? '99+' : (string) $navUnread;
  $navToggleLabel = 'Open navigation'.($navUnread > 0 ? ', '.$navUnread.' unread notifications' : '');
  $navHomeCurrent = $navSignedIn && ! $navBm && $navPage === 'home';
  $navBmTab = (string) ($NAV_BM_TAB ?? '');
  $navBmReports = $navBm && ! empty($NAV_BM_REPORTS);
  $navBmPickups = $navBm && ! empty($NAV_BM_PICKUPS);
  $navBmClaimsCount = $navBm && isset($NAV_BM_CLAIMS_COUNT) ? (int) $NAV_BM_CLAIMS_COUNT : null;
  $navBmPickupsCount = $navBmPickups && isset($NAV_BM_PICKUPS_COUNT) ? (int) $NAV_BM_PICKUPS_COUNT : null;
  $navBmPickupsOverdue = $navBmPickups ? (int) ($NAV_BM_PICKUPS_OVERDUE ?? 0) : 0;
  $navItemTarget = ($navPage === 'item' && $navOrigin === 'notifications') ? 'notifications' : ($navBm ? '' : 'browse');
  $navMainCurrent = static fn (string $key): bool => $navSignedIn && ($key === $navPage || (($navPage === 'item' || $navPage === 'claim') && $key === $navItemTarget));
  $navAccountCurrent = static fn (string $key): bool => $navSignedIn && $key === $navPage;
@endphp
<a class="skip-link visually-hidden-focusable" href="#main-content">Skip to main content</a>
<header class="topbar app-header">
  <nav class="app-nav" aria-label="Main navigation">
    <a class="brand" id="nav-brand" href="{{ $navHomeHref }}" aria-label="ReFind home"><picture class="brand-light"><source srcset="{{ $BASE_PATH }}assets/refind-logo-horizontal.svg" type="image/svg+xml"><img src="{{ $BASE_PATH }}assets/refind-logo-horizontal.png" width="344" height="108" alt="ReFind"></picture><picture class="brand-dark"><source srcset="{{ $BASE_PATH }}assets/refind-logo-horizontal-dark.svg" type="image/svg+xml"><img src="{{ $BASE_PATH }}assets/refind-logo-horizontal-dark.png" width="344" height="108" alt="ReFind"></picture></a>
    @if (empty($hideNav))
    <button class="menu-toggle" id="nav-toggle" type="button" aria-controls="nav-content" aria-expanded="false" aria-label="{{ $navToggleLabel }}"><span>Menu</span><span class="unread-badge menu-unread" id="menu-unread" aria-hidden="true" data-count="{{ $navUnread }}"@if ($navUnread === 0) hidden @endif>{{ $navUnreadText }}</span><svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/></svg></button>
    <div class="nav-content" id="nav-content" hidden>
      <div class="primary-links"><span class="nav-pill" aria-hidden="true"></span><a class="nav-link" id="nav-home" href="{{ $navHomeHref }}" data-student-nav @if ($navHomeCurrent) aria-current="page" @endif @if (! $navSignedIn || $navBm) hidden @endif>Home</a>@if ($navBm)<a class="nav-link nav-link-bm" id="nav-bm-claims" data-bm-tab="claims" href="{{ $BASE_PATH }}admin.html?tab=claims"@if ($navPage === 'bm' && $navBmTab === 'claims') aria-current="page"@endif @if ($navPage === 'bm') aria-pressed="{{ $navBmTab === 'claims' ? 'true' : 'false' }}"@endif><span>Claims</span><span class="bm-tab-badge" id="bm-count-claims"@if ($navBmClaimsCount === null) hidden @endif>{{ $navBmClaimsCount !== null ? $navBmClaimsCount : '' }}</span></a>@if ($navBmReports)<a class="nav-link nav-link-bm" id="nav-bm-reports" data-bm-tab="reports" href="{{ $BASE_PATH }}admin.html?tab=reports"@if ($navPage === 'bm' && $navBmTab === 'reports') aria-current="page"@endif @if ($navPage === 'bm') aria-pressed="{{ $navBmTab === 'reports' ? 'true' : 'false' }}"@endif>Reports</a>@endif @if ($navBmPickups)<a class="nav-link nav-link-bm" id="nav-bm-handover" data-bm-tab="handover" href="{{ $BASE_PATH }}admin.html?tab=handover"@if ($navPage === 'bm' && $navBmTab === 'handover') aria-current="page"@endif @if ($navPage === 'bm') aria-pressed="{{ $navBmTab === 'handover' ? 'true' : 'false' }}"@endif><span>Pickups</span><span class="bm-tab-badge{{ $navBmPickupsOverdue > 0 ? ' is-overdue' : '' }}" id="bm-count-handover"@if ($navBmPickupsCount === null) hidden @endif>{{ $navBmPickupsCount !== null ? $navBmPickupsCount : '' }}@if ($navBmPickupsOverdue > 0)<span class="visually-hidden">, {{ $navBmPickupsOverdue }} overdue</span>@endif</span></a>@endif @endif<a class="nav-link" data-main-nav="browse" href="{{ $BASE_PATH }}browse.html" data-student-nav @if ($navMainCurrent('browse')) aria-current="page" @endif @if (! $navSignedIn || $navBm) hidden @endif>Explore</a><a class="nav-link" data-main-nav="report" href="{{ $BASE_PATH }}report.html" data-student-nav @if ($navMainCurrent('report')) aria-current="page" @endif @if (! $navSignedIn || $navBm) hidden @endif>Report</a><a class="nav-link" data-main-nav="my-reports" href="{{ $BASE_PATH }}my-reports.html" data-student-nav @if ($navMainCurrent('my-reports')) aria-current="page" @endif @if (! $navSignedIn || $navBm) hidden @endif>My Activity</a><a class="nav-link" data-main-nav="history" href="{{ $BASE_PATH }}history.html" data-auth-nav @if ($navMainCurrent('history')) aria-current="page" @endif @if (! $navSignedIn) hidden @endif>History</a><a class="nav-link nav-link-notifications" data-main-nav="notifications" href="{{ $BASE_PATH }}notifications.html" data-auth-nav @if ($navMainCurrent('notifications')) aria-current="page" @endif @if (! $navSignedIn) hidden @endif>Notifications<span class="unread-badge" id="nav-unread" aria-label="{{ $navUnread }} unread" data-count="{{ $navUnread }}"@if ($navUnread === 0) hidden @endif>{{ $navUnreadText }}</span></a></div>
      <div class="nav-account">
        <a class="nav-link" id="nav-login" href="{{ $BASE_PATH }}login.html"@if ($navSignedIn || $navPage === 'login') hidden @endif>Log in</a>
        <div class="account-disclosure" id="account-disclosure"@if (! $navSignedIn) hidden @endif>
          <button class="account-toggle" id="account-toggle" type="button" aria-controls="account-menu" aria-expanded="false"@if (! $navSignedIn) disabled @endif><span class="account-initials user-avatar" data-account-initials aria-hidden="true"><span>{{ $navInitials }}</span>@if ($navAvatar)<img src="{{ $navAvatar }}" alt="" width="70" height="70" decoding="sync">@endif</span><span>Account</span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m6 9 6 6 6-6" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/></svg></button>
          <div class="account-menu" id="account-menu" hidden>
            <div class="account-menu-identity"><strong data-shell-user-name>{{ $navName }}</strong><span data-shell-role>{{ $navBm ? 'Building Management' : 'Student' }}</span></div>
            <a class="account-link" data-account-nav="profile" href="{{ $BASE_PATH }}profile.html"@if ($navAccountCurrent('profile')) aria-current="page"@endif>My profile</a>
            <a class="account-link" data-account-nav="settings" href="{{ $BASE_PATH }}settings.html"@if ($navAccountCurrent('settings')) aria-current="page"@endif>Account settings</a>
            <button class="account-link logout-link" id="logout" type="button" data-logout>Log out</button>
          </div>
        </div>
      </div>
    </div>
    @else
    <div id="account-menu" hidden></div>
    @endif
    <button class="appearance-toggle" id="appearance-toggle" type="button" aria-label="Switch to dark mode" title="Switch to dark mode"><svg class="theme-icon theme-icon-sun" width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="4" stroke="currentColor" stroke-width="1.75"/><path d="M12 2.5v2.25M12 19.25v2.25M4.93 4.93l1.59 1.59M17.48 17.48l1.59 1.59M2.5 12h2.25M19.25 12h2.25M4.93 19.07l1.59-1.59M17.48 6.52l1.59-1.59" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/></svg><svg class="theme-icon theme-icon-moon" width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M20.5 13A8.5 8.5 0 1 1 11 3.5a6.8 6.8 0 0 0 9.5 9.5Z" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/></svg></button><span class="visually-hidden" id="theme-status" role="status"></span>
  </nav>
</header>
<div class="shell-feedback-wrap"><div class="feedback" id="shell-feedback" role="alert" tabindex="-1" hidden></div></div>
