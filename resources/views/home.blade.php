<!doctype html>
<html lang="en">
<head>
  <script src="{{ $asset('js/theme.js') }}"></script>
  <link rel="preload" href="assets/fonts/Manrope-variable.woff2" as="font" type="font/woff2" crossorigin="anonymous">
  <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="app-base" content="{{ $BASE_PATH }}">
  <title>ReFind · UMN Lost &amp; Found</title><link rel="icon" type="image/svg+xml" href="assets/refind-logo-mark.svg"><link rel="icon" type="image/png" sizes="32x32" href="assets/refind-favicon-32.png"><link rel="apple-touch-icon" sizes="180x180" href="assets/refind-shortcut-180.png"><link rel="stylesheet" href="{{ $asset('vendor/bootstrap.min.css') }}"><link rel="stylesheet" href="{{ $asset('css/theme.css') }}"><link rel="stylesheet" href="{{ $asset('css/auth.css') }}"><link rel="stylesheet" href="{{ $asset('css/styles.css') }}"><link rel="stylesheet" href="{{ $asset('css/student.css') }}">
<link rel="stylesheet" href="{{ $BASE_PATH }}{{ $asset('css/polish.css') }}"></head>
<body data-page="home" data-requires-auth="true">
  @include('partials.navbar')
  @php($homeSignedIn = is_array($NAV_USER ?? null))
  <main id="main-content" tabindex="-1" class="home-main">
    <div id="page-feedback" class="feedback" role="alert" hidden></div>
    <section id="member-home" class="landing-card"@if (! $homeSignedIn) hidden @endif><h1>Hello, <span data-user-name>{{ $homeSignedIn ? (string) ($NAV_USER['name'] ?? '') : '' }}</span>.</h1><p>Someone may have found what you are looking for.</p><form action="browse.html" method="get" class="search-row"><input type="hidden" name="type" value="found"><label class="search-field"><span class="visually-hidden">Search found items</span><input class="form-control" type="search" name="q" maxlength="200" placeholder="Search found items..."></label><button class="btn btn-primary" type="submit">Search</button></form><div class="account-actions home-actions"><a class="btn btn-primary" href="report.html?type=lost">I lost something</a><a class="btn btn-outline" href="report.html?type=found">I found something</a></div><div class="home-follow-row"><a class="text-link navigation-action home-follow" id="home-follow" href="my-reports.html"><span>Follow my reports and claims</span><svg class="ui-icon home-follow-arrow" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/></svg></a><span class="home-urgent-cue" id="home-urgent-cue" hidden></span></div></section>
    <section id="home-discovery" class="home-discovery"@if (! ($homeSignedIn && ($USER_ROLE ?? '') === 'STUDENT')) hidden @endif><div class="section-heading"><h2>Recently reported</h2><a class="btn btn-outline navigation-action" href="browse.html">Explore all <svg class="ui-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/></svg></a></div><div id="home-reports" class="discovery-grid"></div></section>
  </main>
  <script src="{{ $asset('vendor/jquery.min.js') }}"></script><script src="{{ $asset('js/api.js') }}"></script><script src="{{ $asset('js/shell.js') }}"></script><script src="{{ $asset('js/auth-ui.js') }}"></script><script src="{{ $asset('js/student-common.js') }}"></script><script src="{{ $asset('js/photo-search.js') }}"></script><script src="{{ $asset('js/student.js') }}"></script>
</body>
</html>
