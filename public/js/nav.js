(function () {
  'use strict';

  const views = {
    home: document.getElementById('viewHome'),
    episodes: document.getElementById('viewEpisodes'),
    requests: document.getElementById('viewRequests'),
    profile: document.getElementById('viewProfile')
  };

  function switchView(name) {
    document.querySelectorAll('.app-view').forEach(v => v.classList.remove('active'));
    document.querySelectorAll('.bottom-nav-item').forEach(b => b.classList.remove('active'));
    const view = views[name];
    if (view) view.classList.add('active');
    const btn = document.querySelector(`.bottom-nav-item[data-view="${name}"]`);
    if (btn) btn.classList.add('active');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (name === 'requests') {
      window.PodCastRequests?.load();
      window.PodCastRequests?.updateFormState();
    }
  }

  document.querySelectorAll('.bottom-nav-item').forEach(btn => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  window.PodCastNav = { switchView };
})();
