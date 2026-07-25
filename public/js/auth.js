(function () {
  'use strict';

  const TOKEN_KEY = 'podcast_user_token';
  let token = localStorage.getItem(TOKEN_KEY);
  let currentUser = null;
  const listeners = [];

  function headers(json = true) {
    const h = {};
    if (token) h['X-User-Token'] = token;
    if (json) h['Content-Type'] = 'application/json';
    return h;
  }

  async function api(url, opts = {}) {
    const fullUrl = window.PodCastConfig?.apiUrl(url) || url;
    let lastErr;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch(fullUrl, {
          ...opts,
          headers: { ...headers(!opts.body || typeof opts.body === 'string'), ...opts.headers }
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'שגיאה');
        return data;
      } catch (err) {
        lastErr = err;
        if (attempt < 2) await new Promise(r => setTimeout(r, 8000));
      }
    }
    throw lastErr;
  }

  function notify() {
    listeners.forEach(fn => fn(currentUser));
  }

  function setUser(user, newToken) {
    currentUser = user;
    if (newToken) {
      token = newToken;
      localStorage.setItem(TOKEN_KEY, token);
    }
    notify();
  }

  async function init() {
    if (!token) { notify(); return; }
    try {
      const data = await api('/api/auth/me');
      currentUser = data.user;
      if (!currentUser) {
        token = null;
        localStorage.removeItem(TOKEN_KEY);
      }
    } catch {
      token = null;
      localStorage.removeItem(TOKEN_KEY);
      currentUser = null;
    }
    notify();
  }

  async function register(email, password, displayName) {
    const data = await api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, password, displayName })
    });
    setUser(data.user, data.token);
    return data.user;
  }

  async function login(email, password) {
    const data = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password })
    });
    setUser(data.user, data.token);
    return data.user;
  }

  async function guest(displayName) {
    const data = await api('/api/auth/guest', {
      method: 'POST',
      body: JSON.stringify({ displayName })
    });
    setUser(data.user, data.token);
    return data.user;
  }

  async function logout() {
    try { await api('/api/auth/logout', { method: 'POST' }); } catch { /* ignore */ }
    token = null;
    currentUser = null;
    localStorage.removeItem(TOKEN_KEY);
    notify();
  }

  function requireAuth(action, options = {}) {
    if (currentUser) return true;
    if (!options.keepView) window.PodCastNav?.switchView('profile');
    openModal(action);
    return false;
  }

  function onChange(fn) {
    listeners.push(fn);
    return () => listeners.splice(listeners.indexOf(fn), 1);
  }

  window.PodCastAuth = {
    init,
    register,
    login,
    guest,
    logout,
    requireAuth,
    onChange,
    api,
    refreshProfile,
    getUser: () => currentUser,
    getToken: () => token,
    isLoggedIn: () => !!currentUser,
    openModal,
    closeModal
  };

  // ── Auth UI ──
  let pendingAction = null;
  const authModal = document.getElementById('authModal');
  const authError = document.getElementById('authError');
  const profileAuthHost = document.getElementById('profileAuthHost');
  const profileLoggedOut = document.getElementById('profileLoggedOut');
  const useInlineAuth = document.documentElement.classList.contains('lite-ui');

  function setupInlineAuth() {
    if (!useInlineAuth || !profileAuthHost || !authModal) return;
    authModal.classList.add('auth-inline');
    authModal.querySelector('.modal-backdrop')?.remove();
    profileAuthHost.appendChild(authModal);
  }

  function openModal(afterAction) {
    pendingAction = afterAction || null;
    authError.classList.add('hidden');

    if (useInlineAuth) {
      window.PodCastNav?.switchView('profile');
      profileLoggedOut?.classList.add('hidden');
      profileAuthHost?.classList.remove('hidden');
      authModal.classList.remove('hidden');
      authModal.classList.add('auth-open');
      return;
    }

    authModal.classList.remove('hidden');
    document.body.classList.add('modal-open');
  }

  function closeModal() {
    pendingAction = null;

    if (useInlineAuth) {
      authModal.classList.remove('auth-open');
      profileAuthHost?.classList.add('hidden');
      if (!currentUser) profileLoggedOut?.classList.remove('hidden');
      return;
    }

    authModal.classList.add('hidden');
    document.body.classList.remove('modal-open');
  }

  function showAuthError(msg) {
    authError.textContent = msg;
    authError.classList.remove('hidden');
  }

  function switchAuthTab(tab) {
    document.querySelectorAll('.auth-tab').forEach(t => t.classList.toggle('active', t.dataset.authTab === tab));
    document.getElementById('authLoginForm').classList.toggle('hidden', tab !== 'login');
    document.getElementById('authRegisterForm').classList.toggle('hidden', tab !== 'register');
    document.getElementById('authGuestForm').classList.toggle('hidden', tab !== 'guest');
    authError.classList.add('hidden');
  }

  function updateUserBtn(user) {
    const btn = document.getElementById('userBtn');
    const label = document.getElementById('userBtnLabel');
    const sub = document.getElementById('userBtnSub');
    const avatar = document.getElementById('userAvatar');
    const profileName = document.getElementById('profileName');
    const profileStatus = document.getElementById('profileStatus');
    const profileAvatar = document.getElementById('profileAvatar');
    const loggedOut = document.getElementById('profileLoggedOut');
    const loggedIn = document.getElementById('profileLoggedIn');
    const profileType = document.getElementById('profileType');
    const profileListenMin = document.getElementById('profileListenMin');
    const profileEpisodes = document.getElementById('profileEpisodes');

    if (user) {
      const initial = user.displayName.charAt(0).toUpperCase();
      if (label) label.textContent = user.displayName;
      if (sub) sub.textContent = user.isGuest ? 'אורח' : 'מנוי';
      if (btn) btn.classList.add('logged-in');
      if (avatar) avatar.textContent = initial;
      if (profileName) profileName.textContent = user.displayName;
      if (profileStatus) profileStatus.textContent = user.isGuest ? 'מחובר כאורח' : user.email || 'מנוי רשום';
      if (profileAvatar) profileAvatar.textContent = initial;
      if (loggedOut) loggedOut.classList.add('hidden');
      if (loggedIn) loggedIn.classList.remove('hidden');
      profileAuthHost?.classList.add('hidden');
      authModal?.classList.remove('auth-open');
      if (profileType) profileType.textContent = user.isGuest ? 'אורח' : 'מנוי';
      const habits = user.habits || {};
      if (profileListenMin) profileListenMin.textContent = habits.totalListenMinutes || 0;
      if (profileEpisodes) profileEpisodes.textContent = (habits.listeningHistory || []).length;
    } else {
      if (label) label.textContent = 'התחברות';
      if (sub) sub.textContent = 'מנוי / אורח';
      if (btn) btn.classList.remove('logged-in');
      if (avatar) avatar.innerHTML = '<svg viewBox="0 0 24 24" fill="none"><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="7" r="4" stroke="currentColor" stroke-width="2"/></svg>';
      if (profileName) profileName.textContent = 'ברוכים הבאים';
      if (profileStatus) profileStatus.textContent = 'התחבר כדי לדרג, לבקר ולהגיב';
      if (profileAvatar) profileAvatar.textContent = '👤';
      if (loggedOut) loggedOut.classList.remove('hidden');
      if (loggedIn) loggedIn.classList.add('hidden');
    }
  }

  async function refreshProfile() {
    if (!currentUser) return;
    try {
      const data = await api('/api/auth/me');
      if (data.user) {
        currentUser = data.user;
        updateUserBtn(currentUser);
      }
    } catch { /* ignore */ }
  }

  function onAuthSuccess() {
    closeModal();
    updateUserBtn(currentUser);
    window.PodCastNav?.switchView('profile');
    if (typeof pendingAction === 'function') pendingAction();
    pendingAction = null;
  }

  document.addEventListener('DOMContentLoaded', () => {
    setupInlineAuth();

    document.querySelectorAll('.auth-tab').forEach(tab => {
      tab.addEventListener('click', () => switchAuthTab(tab.dataset.authTab));
    });

    const adminLink = document.querySelector('.admin-link-profile');
    if (adminLink) {
      const base = window.PodCastConfig?.apiBase;
      adminLink.href = base ? base + '/admin.html' : 'admin.html';
      if (base) adminLink.target = '_blank';
    }
    document.getElementById('authClose')?.addEventListener('click', closeModal);
    document.getElementById('authBackdrop')?.addEventListener('click', closeModal);

    document.getElementById('userBtn')?.addEventListener('click', () => {
      window.PodCastNav?.switchView('profile');
    });

    document.getElementById('openLogin')?.addEventListener('click', () => {
      switchAuthTab('login');
      openModal();
    });
    document.getElementById('openRegister')?.addEventListener('click', () => {
      switchAuthTab('register');
      openModal();
    });
    document.getElementById('openGuest')?.addEventListener('click', () => {
      switchAuthTab('guest');
      openModal();
    });

    document.getElementById('profileLogout')?.addEventListener('click', async () => {
      if (confirm('להתנתק?')) await logout();
    });

    document.getElementById('authLoginForm')?.addEventListener('submit', async e => {
      e.preventDefault();
      try {
        await login(
          document.getElementById('loginEmail').value,
          document.getElementById('loginPassword').value
        );
        onAuthSuccess();
      } catch (err) { showAuthError(err.message); }
    });

    document.getElementById('authRegisterForm')?.addEventListener('submit', async e => {
      e.preventDefault();
      try {
        await register(
          document.getElementById('regEmail').value,
          document.getElementById('regPassword').value,
          document.getElementById('regName').value
        );
        onAuthSuccess();
      } catch (err) { showAuthError(err.message); }
    });

    document.getElementById('authGuestForm')?.addEventListener('submit', async e => {
      e.preventDefault();
      try {
        await guest(document.getElementById('guestName').value);
        onAuthSuccess();
      } catch (err) { showAuthError(err.message); }
    });

    authModal?.addEventListener('focusin', e => {
      if (!document.documentElement.classList.contains('lite-ui')) return;
      const t = e.target;
      if (t.tagName !== 'INPUT' && t.tagName !== 'TEXTAREA') return;
      setTimeout(() => t.scrollIntoView({ block: 'center', behavior: 'smooth' }), 350);
    });

    onChange(updateUserBtn);
    updateUserBtn(currentUser);
  });

  init();
})();
