<!doctype html>
<html lang="en">
<head>
  <script src="{{ $asset('js/theme.js') }}"></script>
  <link rel="preload" href="assets/fonts/Manrope-variable.woff2" as="font" type="font/woff2" crossorigin="anonymous">
  <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="app-base" content="{{ $BASE_PATH }}">
  <title>Create account · ReFind</title><link rel="icon" type="image/svg+xml" href="assets/refind-logo-mark.svg"><link rel="icon" type="image/png" sizes="32x32" href="assets/refind-favicon-32.png"><link rel="apple-touch-icon" sizes="180x180" href="assets/refind-shortcut-180.png">
  <link rel="stylesheet" href="{{ $asset('vendor/bootstrap.min.css') }}"><link rel="stylesheet" href="{{ $asset('css/theme.css') }}"><link rel="stylesheet" href="{{ $asset('css/auth.css') }}"><link rel="stylesheet" href="{{ $asset('css/styles.css') }}">
<link rel="stylesheet" href="{{ $BASE_PATH }}{{ $asset('css/polish.css') }}"></head>
<body data-page="register">
  @include('partials.navbar')
  <main id="main-content" tabindex="-1" class="auth-main">
    <section class="intro"><span class="eyebrow">UMN Lost &amp; Found</span><h1>Your next step to finding it.</h1><p>Create a Student account to report lost or found items, discover possible matches and follow your claims.</p><ol class="journey" aria-label="How ReFind works"><li>Report</li><li>Discover</li><li>Verify</li><li>Return</li></ol></section>
    <section class="auth-card" aria-labelledby="register-title"><h2 id="register-title">Create account</h2><p class="muted">Join ReFind with your name and email.</p>
      <form id="register-form" action="{{ $BASE_PATH }}api/register.php" method="post" novalidate aria-describedby="registration-note">
        <div class="field"><label for="full-name">Full name</label><input class="form-control" id="full-name" name="name" type="text" autocomplete="name" maxlength="120" required aria-describedby="name-hint name-error"><span id="name-hint" class="hint">Up to 120 characters.</span><span id="name-error" class="field-error" hidden></span></div>
        <div class="field"><label for="email">Email</label><input class="form-control" id="email" name="email" type="email" autocomplete="username" maxlength="150" required aria-describedby="email-error"><span id="email-error" class="field-error" hidden></span></div>
        <div class="field"><label for="password">Password</label><div class="password-control"><input class="form-control" id="password" name="password" type="password" autocomplete="new-password" required aria-describedby="password-hint password-error"><button class="password-toggle" type="button" aria-controls="password" aria-pressed="false" aria-label="Show password" data-password-toggle="password">Show</button></div><span class="hint" id="password-hint">Use at least 10 characters (up to 72).</span><span id="password-error" class="field-error" hidden></span></div>
        <div class="field"><label for="confirm-password">Confirm password</label><div class="password-control"><input class="form-control" id="confirm-password" name="confirm_password" type="password" autocomplete="new-password" required aria-describedby="confirm-password-error"><button class="password-toggle" type="button" aria-controls="confirm-password" aria-pressed="false" aria-label="Show confirm password" data-password-toggle="confirm-password">Show</button></div><span id="confirm-password-error" class="field-error" hidden></span></div>
        <p class="hint" id="registration-note">ReFind is for UMN students. Creating an account doesn't verify your email address or your enrollment.</p>
        <div id="register-feedback" class="feedback" role="alert" tabindex="-1" hidden></div>
        <span id="register-status" class="visually-hidden" role="status"></span>
        <button class="btn btn-primary" id="register-submit" type="submit" disabled>Preparing account creation…</button>
      </form>
      <p class="setup-note">Already have an account? <a href="{{ $BASE_PATH }}login.html">Log in</a></p>
    </section>
  </main>
  <script src="{{ $asset('vendor/jquery.min.js') }}"></script><script src="{{ $asset('js/api.js') }}"></script><script src="{{ $asset('js/shell.js') }}"></script><script src="{{ $asset('js/registration-ui.js') }}"></script><script src="{{ $asset('js/auth-forms.js') }}"></script>
</body>
</html>
