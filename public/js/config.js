(function () {
  'use strict';

  /**
   * לפני בניית APK – שים כאן את כתובת השרת ב-Render:
   * לדוגמה: 'https://pod-cast.onrender.com'
   */
  const PRODUCTION_API = 'https://pod-cast.onrender.com';

  function isNativeApp() {
    return !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  }

  function isLocalShell() {
    const host = window.location.hostname;
    return host === 'localhost' || host === '127.0.0.1';
  }

  function isOnProductionHost() {
    if (!PRODUCTION_API) return false;
    try {
      return window.location.hostname === new URL(PRODUCTION_API).hostname;
    } catch {
      return false;
    }
  }

  function getApiBase() {
    const saved = localStorage.getItem('podcast_api_base');
    if (saved) return saved.replace(/\/$/, '');
    if (!PRODUCTION_API) return '';
    if (isOnProductionHost()) return '';
    const production = PRODUCTION_API.replace(/\/$/, '');
    if (isNativeApp() || isLocalShell()) return production;
    return '';
  }

  window.PodCastConfig = {
    isNativeApp,
    get apiBase() { return getApiBase(); },

    apiUrl(path) {
      const p = path.startsWith('/') ? path : '/' + path;
      const base = getApiBase();
      return base ? base + p : p;
    },

    mediaUrl(path) {
      if (!path) return path;
      if (path.startsWith('http')) return path;
      return this.apiUrl(path);
    },

    setApiBase(url) {
      const clean = (url || '').trim().replace(/\/$/, '');
      localStorage.setItem('podcast_api_base', clean);
    },

    needsServerSetup() {
      return (isNativeApp() || isLocalShell()) && !isOnProductionHost() && !getApiBase();
    }
  };

  if (isNativeApp() || isLocalShell() || window.matchMedia('(max-width: 520px)').matches) {
    document.documentElement.classList.add('lite-ui');
  }
})();
