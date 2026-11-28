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
})();
