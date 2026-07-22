(function () {
  'use strict';

  document.addEventListener('DOMContentLoaded', () => {
    if (!window.PodCastConfig?.needsServerSetup()) return;

    const overlay = document.getElementById('serverSetup');
    const input = document.getElementById('serverUrlInput');
    const btn = document.getElementById('serverUrlSave');
    if (!overlay) return;

    overlay.classList.remove('hidden');

    btn?.addEventListener('click', () => {
      const url = (input?.value || '').trim();
      if (!url.startsWith('https://')) {
        alert('הזן כתובת שמתחילה ב-https://');
        return;
      }
      window.PodCastConfig.setApiBase(url);
      overlay.classList.add('hidden');
      location.reload();
    });
  });
})();
