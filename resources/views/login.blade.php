<!doctype html>
<html lang="en">
<head>
  <script src="{{ $asset('js/theme.js') }}"></script>
  <link rel="preload" href="assets/fonts/Manrope-variable.woff2" as="font" type="font/woff2" crossorigin="anonymous">
  <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="app-base" content="{{ $BASE_PATH }}">
  <title>Log in · ReFind</title><link rel="icon" type="image/svg+xml" href="assets/refind-logo-mark.svg"><link rel="icon" type="image/png" sizes="32x32" href="assets/refind-favicon-32.png"><link rel="apple-touch-icon" sizes="180x180" href="assets/refind-shortcut-180.png">
  <link rel="stylesheet" href="{{ $asset('vendor/bootstrap.min.css') }}"><link rel="stylesheet" href="{{ $asset('css/theme.css') }}"><link rel="stylesheet" href="{{ $asset('css/auth.css') }}"><link rel="stylesheet" href="{{ $asset('css/styles.css') }}">
<link rel="stylesheet" href="{{ $BASE_PATH }}{{ $asset('css/polish.css') }}"></head>
<body data-page="login">
  @include('partials.navbar', ['hideNav' => true])
  <main id="main-content" tabindex="-1" class="auth-main">
    <section class="intro"><span class="eyebrow">UMN Lost &amp; Found</span><h1>Let's get you back to it.</h1><p>Sign in to report, claim or review items. Your account determines your role.</p><ol class="journey" aria-label="How ReFind works"><li>Report</li><li>Discover</li><li>Verify</li><li>Return</li></ol></section>
    <section class="auth-card" aria-labelledby="login-title"><h2 id="login-title">Welcome back</h2><p class="muted">Enter your account email and password.</p>
      @php($loginStatus = request()->query('logged_out') === '1' ? 'You have been logged out.' : (request()->filled('return') ? 'Sign in to continue to your page.' : ''))
      <p id="login-status" class="login-status" role="status"@if($loginStatus === '') hidden @endif>{{ $loginStatus }}</p>
      <form id="login-form" novalidate>
        <div class="field"><label for="email">Email</label><input class="form-control" id="email" name="email" type="email" autocomplete="username" maxlength="150" required><span id="email-error" class="field-error" hidden></span></div>
        <div class="field"><label for="password">Password</label><div class="password-control"><input class="form-control" id="password" name="password" type="password" autocomplete="current-password" required><button class="password-toggle" type="button" aria-controls="password" aria-pressed="false" aria-label="Show password" data-password-toggle="password" data-password-label="password">Show</button></div></div>
        <div id="login-feedback" class="feedback" role="alert" tabindex="-1" hidden></div>
        <button class="btn btn-primary" id="login-submit" type="submit" disabled>Preparing sign-in…</button>
      </form>
      <a id="registration-link" class="btn btn-outline" href="{{ $BASE_PATH }}register.html" hidden>Create account</a>
    </section>
  </main>
  <script src="{{ $asset('vendor/jquery.min.js') }}"></script><script src="{{ $asset('js/api.js') }}"></script><script src="{{ $asset('js/shell.js') }}"></script><script src="{{ $asset('js/auth-ui.js') }}"></script><script src="{{ $asset('js/auth-forms.js') }}"></script>
</body>
</html>
