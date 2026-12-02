// Laravel-only auth and account form enhancements (walkthrough fixes batch 4).
// Pinned native scripts (auth-ui.js, registration-ui.js, account-ui.js) stay byte-identical;
// this file layers Show/Hide password toggles, status notices, friendly validation wording, and unsaved-changes guards.
(() => {
  'use strict';
  const page = document.body?.dataset.page || '';

  // UX-02: Show / Hide toggles on Login and Account settings password fields (Register already wires them in pinned registration-ui.js).
  if (page === 'login' || page === 'settings') {
    const toggles = [...document.querySelectorAll('[data-password-toggle]')];
    const setVisible = (button, visible) => {
      const id = button.dataset.passwordToggle;
      const input = id ? document.getElementById(id) : null;
      if (!input) return;
      const label = button.dataset.passwordLabel || 'password';
      input.type = visible ? 'text' : 'password';
      button.setAttribute('aria-pressed', String(visible));
      button.setAttribute('aria-label', (visible ? 'Hide ' : 'Show ') + label);
      button.textContent = visible ? 'Hide' : 'Show';
    };
    toggles.forEach(button => {
      button.addEventListener('click', () => {
        const input = document.getElementById(button.dataset.passwordToggle || '');
        if (!input) return;
        setVisible(button, input.type === 'password');
      });
    });
    const feedback = document.getElementById(page === 'login' ? 'login-feedback' : 'password-feedback');
    if (feedback && toggles.length) {
      new MutationObserver(() => {
        if (feedback.hidden) return;
        toggles.forEach(button => {
          const input = document.getElementById(button.dataset.passwordToggle || '');
          if (input && !input.value) setVisible(button, false);
        });
      }).observe(feedback, { attributes: true, attributeFilter: ['hidden'], childList: true });
    }
  }

  // UX-04: quiet status notice on Login after explicit sign-out (session handoff from theme.js) or ?return= / ?logged_out=1.
  if (page === 'login') {
    const status = document.getElementById('login-status');
    if (status) {
      let loggedOut = false;
      try {
        loggedOut = sessionStorage.getItem('refind-logged-out') === '1';
        if (loggedOut) sessionStorage.removeItem('refind-logged-out');
      } catch (_) {}
      if (loggedOut) {
        status.textContent = 'You have been logged out.';
        status.hidden = false;
      }
      document.getElementById('login-form')?.addEventListener('submit', () => {
        status.hidden = true;
      });
    }
  }

  // UX-05: plain-English validation messages on Register (and confirm-password on Settings) without editing pinned native scripts.
  if (page === 'register') {
    const form = document.getElementById('register-form');
    const nameInput = document.getElementById('full-name');
    const emailInput = document.getElementById('email');
    const passwordInput = document.getElementById('password');
    const confirmInput = document.getElementById('confirm-password');
    const nameError = document.getElementById('name-error');
    const emailError = document.getElementById('email-error');
    const passwordError = document.getElementById('password-error');
    const confirmError = document.getElementById('confirm-password-error');
    let submittedPasswordBlank = false;
    let submittedConfirmBlank = false;
    form?.addEventListener('submit', () => {
      submittedPasswordBlank = !passwordInput?.value;
      submittedConfirmBlank = !confirmInput?.value;
    }, true);
    const rewrite = (el, next) => {
      if (el && !el.hidden && next && el.textContent !== next) el.textContent = next;
    };
    const syncRegisterErrors = () => {
      if (nameError && !nameError.hidden && /without control characters/i.test(nameError.textContent || '')) {
        const val = (nameInput?.value || '').trim();
        rewrite(nameError, !val ? 'Enter your full name.' : /[\u0000-\u001f\u007f]/u.test(val) ? 'Remove special formatting characters from your name.' : 'Use at most 120 characters for your full name.');
      }
      if (emailError && !emailError.hidden && emailError.textContent === 'Enter a valid email address of at most 150 characters.' && !(emailInput?.value || '').trim()) {
        rewrite(emailError, 'Enter your email address.');
      }
      if (passwordError && !passwordError.hidden && passwordError.textContent === 'Use at least 10 characters.' && (!passwordInput?.value && submittedPasswordBlank)) {
        rewrite(passwordError, 'Enter a password of at least 10 characters.');
      }
      if (confirmError && !confirmError.hidden && confirmError.textContent === 'The password confirmation does not match.') {
        rewrite(confirmError, (!confirmInput?.value && submittedConfirmBlank) ? 'Confirm your password.' : 'Passwords do not match.');
      }
    };
    [nameError, emailError, passwordError, confirmError].filter(Boolean).forEach(el => {
      new MutationObserver(syncRegisterErrors).observe(el, { attributes: true, attributeFilter: ['hidden'], childList: true, characterData: true, subtree: true });
    });
    // UX-10: warn before leaving a partially filled registration form (skip while pinned registration-ui.js is submitting/redirecting).
    window.addEventListener('beforeunload', event => {
      if (!form || form.getAttribute('aria-busy') === 'true') return;
      if ([nameInput, emailInput, passwordInput, confirmInput].some(el => el && el.value !== '')) {
        event.preventDefault();
        event.returnValue = '';
      }
    });
  }

  if (page === 'settings') {
    const confirmInput = document.getElementById('confirm-password');
    const confirmError = document.getElementById('confirm-password-error');
    let submittedConfirmBlank = false;
    document.getElementById('password-form')?.addEventListener('submit', () => {
      submittedConfirmBlank = !confirmInput?.value;
    }, true);
    if (confirmError) {
      new MutationObserver(() => {
        if (confirmError.hidden || confirmError.textContent !== 'The password confirmation does not match.') return;
        const next = (!confirmInput?.value && submittedConfirmBlank) ? 'Confirm your password.' : 'Passwords do not match.';
        if (confirmError.textContent !== next) confirmError.textContent = next;
      }).observe(confirmError, { attributes: true, attributeFilter: ['hidden'], childList: true, characterData: true, subtree: true });
    }
  }
  // Motion batch 3: mirror pinned auth/account submit-saving states onto aria-busy for the CSS spinner.
  function mirrorBusy(btnId, busyText, fieldsetId) {
    const btn = document.getElementById(btnId);
    if (!btn) return;
    const fs = fieldsetId ? document.getElementById(fieldsetId) : null;
    const sync = () => {
      const busy = (fs ? fs.disabled : btn.disabled) && btn.textContent.trim() === busyText;
      if (busy) btn.setAttribute('aria-busy', 'true');
      else btn.removeAttribute('aria-busy');
    };
    new MutationObserver(sync).observe(btn, { attributes: true, attributeFilter: ['disabled'], childList: true, characterData: true, subtree: true });
    if (fs) new MutationObserver(sync).observe(fs, { attributes: true, attributeFilter: ['disabled'] });
  }
  if (page === 'login') mirrorBusy('login-submit', 'Signing in…');
  if (page === 'register') mirrorBusy('register-submit', 'Creating account…');
  if (page === 'settings') mirrorBusy('password-save', 'Updating…', 'password-fields');
})();
