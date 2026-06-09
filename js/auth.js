// ═══════════════════════════════════════
// NexusVault — Auth Page JavaScript
// Handles Login + Register with real API
// ═══════════════════════════════════════
(function () {
  'use strict';

  // ── Already logged in? Redirect ──
  (async () => {
    if (typeof WininvestAPI !== 'undefined') {
      const authed = await WininvestAPI.checkAuth();
      if (authed) {
        window.location.href = '/dashboard.html';
      }
    }
  })();

  // ── Anime.js Entrance Animation ──
  document.addEventListener('DOMContentLoaded', () => {
    if (typeof anime === 'undefined') return;

    anime.timeline({ easing: 'easeOutExpo' })
      .add({
        targets: '#auth-container',
        opacity: [0, 1],
        translateY: [30, 0],
        scale: [0.97, 1],
        duration: 700
      })
      .add({
        targets: '.form-group, .form-row, .terms-group',
        opacity: [0, 1],
        translateY: [20, 0],
        delay: anime.stagger(60),
        duration: 500
      }, '-=400')
      .add({
        targets: '.btn-auth',
        opacity: [0, 1],
        translateY: [15, 0],
        duration: 500
      }, '-=300')
      .add({
        targets: '.auth-divider, .social-buttons, .auth-footer',
        opacity: [0, 1],
        translateY: [10, 0],
        delay: anime.stagger(80),
        duration: 400
      }, '-=200');
  });

  // ── Password Visibility Toggle ──
  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('.password-toggle').forEach(btn => {
      btn.addEventListener('click', () => {
        const input = btn.closest('.input-wrapper').querySelector('input');
        const isPassword = input.type === 'password';
        input.type = isPassword ? 'text' : 'password';

        // Swap icon
        const eyeOpen = btn.querySelector('.eye-open');
        const eyeClosed = btn.querySelector('.eye-closed');
        if (eyeOpen && eyeClosed) {
          eyeOpen.style.display = isPassword ? 'none' : 'block';
          eyeClosed.style.display = isPassword ? 'block' : 'none';
        }
      });
    });
  });

  // ── Password Strength Checker ──
  function checkPasswordStrength(password) {
    let score = 0;
    if (password.length >= 8) score++;
    if (/[A-Z]/.test(password)) score++;
    if (/[a-z]/.test(password)) score++;
    if (/[0-9]/.test(password)) score++;
    if (/[^A-Za-z0-9]/.test(password)) score++;

    const levels = ['', 'weak', 'fair', 'good', 'good', 'strong'];
    const texts = ['', 'Weak', 'Fair', 'Good', 'Good', 'Strong'];

    return { score, level: levels[score], text: texts[score] };
  }

  document.addEventListener('DOMContentLoaded', () => {
    const passwordInput = document.getElementById('register-password');
    const strengthBar = document.querySelector('.strength-bar');
    const strengthText = document.querySelector('.strength-text');

    if (passwordInput && strengthBar && strengthText) {
      passwordInput.addEventListener('input', () => {
        const { level, text } = checkPasswordStrength(passwordInput.value);

        // Update bar class
        strengthBar.className = 'strength-bar';
        if (level) strengthBar.classList.add(level);

        // Update text
        strengthText.className = 'strength-text';
        if (level) strengthText.classList.add(level);
        strengthText.textContent = text;
      });
    }
  });

  // ── Show Message ──
  function showMessage(msg, type = 'error') {
    let el = document.getElementById('auth-message');
    if (!el) return;

    el.textContent = msg;
    el.className = type + ' visible';

    clearTimeout(el._timeout);
    el._timeout = setTimeout(() => {
      el.classList.remove('visible');
    }, 5000);
  }

  // ── Clear Field Error ──
  function clearFieldError(group) {
    group.classList.remove('error');
  }

  function setFieldError(group, msg) {
    group.classList.add('error');
    const errEl = group.querySelector('.form-error');
    if (errEl) errEl.textContent = msg;
  }

  // ── Login Form ──
  document.addEventListener('DOMContentLoaded', () => {
    const loginForm = document.getElementById('login-form');
    if (!loginForm) return;

    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();

      const emailInput = document.getElementById('login-email');
      const passwordInput = document.getElementById('login-password');
      const btn = document.getElementById('login-btn');

      const email = emailInput.value.trim();
      const password = passwordInput.value;

      // Validate
      let valid = true;

      const emailGroup = emailInput.closest('.form-group');
      const pwGroup = passwordInput.closest('.form-group');
      clearFieldError(emailGroup);
      clearFieldError(pwGroup);

      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        setFieldError(emailGroup, 'Please enter a valid email');
        valid = false;
      }
      if (!password) {
        setFieldError(pwGroup, 'Password is required');
        valid = false;
      }

      if (!valid) return;

      // Loading state
      btn.classList.add('loading');
      btn.disabled = true;

      try {
        const result = await WininvestAPI.login(email, password);

        if (result.data) {
          WininvestAPI.setToken(result.data.accessToken);
          sessionStorage.setItem('wi_user', JSON.stringify(result.data.user));
          showMessage('Login successful! Redirecting...', 'success');

          setTimeout(() => {
            window.location.href = '/dashboard.html';
          }, 800);
        }
      } catch (err) {
        showMessage(err.message || 'Login failed. Please try again.', 'error');
        btn.classList.remove('loading');
        btn.disabled = false;
      }
    });
  });

  // ── Register Form ──
  document.addEventListener('DOMContentLoaded', () => {
    const registerForm = document.getElementById('register-form');
    if (!registerForm) return;

    registerForm.addEventListener('submit', async (e) => {
      e.preventDefault();

      const nameInput = document.getElementById('register-name');
      const emailInput = document.getElementById('register-email');
      const passwordInput = document.getElementById('register-password');
      const confirmInput = document.getElementById('register-confirm');
      const termsCheckbox = document.getElementById('agree-terms');
      const btn = document.getElementById('register-btn');

      const name = nameInput.value.trim();
      const email = emailInput.value.trim();
      const password = passwordInput.value;
      const confirm = confirmInput.value;

      // Clear all errors
      registerForm.querySelectorAll('.form-group').forEach(clearFieldError);

      let valid = true;

      if (!name || name.length < 2) {
        setFieldError(nameInput.closest('.form-group'), 'Name is required');
        valid = false;
      }

      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        setFieldError(emailInput.closest('.form-group'), 'Valid email is required');
        valid = false;
      }

      const strength = checkPasswordStrength(password);
      if (strength.score < 3) {
        setFieldError(passwordInput.closest('.form-group'), 'Password is too weak');
        valid = false;
      }

      if (password !== confirm) {
        setFieldError(confirmInput.closest('.form-group'), 'Passwords do not match');
        valid = false;
      }

      if (!termsCheckbox.checked) {
        showMessage('Please agree to the Terms of Service', 'error');
        valid = false;
      }

      if (!valid) return;

      btn.classList.add('loading');
      btn.disabled = true;

      try {
        const result = await WininvestAPI.register(email, password, name);

        if (result.data) {
          if (result.data.requiresVerification) {
            showMessage('Account created! Please check your email to verify your account.', 'success');
            btn.classList.remove('loading');
            btn.disabled = false;
          } else {
            WininvestAPI.setToken(result.data.accessToken);
            sessionStorage.setItem('wi_user', JSON.stringify(result.data.user));
            showMessage('Account created! Redirecting...', 'success');

            setTimeout(() => {
              window.location.href = '/dashboard.html';
            }, 800);
          }
        }
      } catch (err) {
        showMessage(err.message || 'Registration failed. Please try again.', 'error');
        btn.classList.remove('loading');
        btn.disabled = false;
      }
    });
  });

  // ── Social Login Buttons ──
  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('.btn-social').forEach(btn => {
      btn.addEventListener('click', () => {
        const provider = btn.dataset.provider || 'Social';
        showMessage(`${provider} login coming soon!`, 'error');
      });
    });
  });

  // ── Password Recovery Modal ──
  document.addEventListener('DOMContentLoaded', () => {
    const forgotLink = document.querySelector('.forgot-link');
    const modal = document.getElementById('recovery-modal');
    const cancelBtn = document.getElementById('recovery-cancel-btn');
    const form = document.getElementById('recovery-form');

    if (forgotLink && modal && cancelBtn && form) {
      forgotLink.addEventListener('click', (e) => {
        e.preventDefault();
        modal.style.display = 'flex';
        setTimeout(() => {
          modal.style.opacity = '1';
        }, 10);
      });

      const closeModal = () => {
        modal.style.opacity = '0';
        setTimeout(() => {
          modal.style.display = 'none';
          document.getElementById('recovery-email').value = '';
          document.getElementById('recovery-email-error').style.display = 'none';
        }, 300);
      };

      cancelBtn.addEventListener('click', closeModal);
      modal.addEventListener('click', (e) => {
        if (e.target === modal) closeModal();
      });

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const emailInput = document.getElementById('recovery-email');
        const email = emailInput.value.trim();
        const errorSpan = document.getElementById('recovery-email-error');
        const submitBtn = document.getElementById('recovery-submit-btn');

        if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          errorSpan.style.display = 'block';
          return;
        } else {
          errorSpan.style.display = 'none';
        }

        submitBtn.disabled = true;
        const originalText = submitBtn.textContent;
        submitBtn.textContent = 'Sending...';

        try {
          const result = await WininvestAPI.resetPassword(email);
          if (result.success) {
            showMessage('Recovery email sent! Please check your inbox.', 'success');
            closeModal();
          }
        } catch (err) {
          showMessage(err.message || 'Failed to send recovery email. Please try again.', 'error');
        } finally {
          submitBtn.disabled = false;
          submitBtn.textContent = originalText;
        }
      });
    }
  });

})();
