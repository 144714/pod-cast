(function () {
  'use strict';

  let allEpisodes = [];
  let settings = {};
  let ratingSummary = {};
  let activeFilter = 'all';
  let searchQuery = '';
  let currentModalId = null;

  const grid = document.getElementById('episodesGrid');
  const emptyState = document.getElementById('emptyState');
  const episodeCount = document.getElementById('episodeCount');
  const categoryNav = document.getElementById('categoryNav');
  const modal = document.getElementById('episodeModal');
  const modalBody = document.getElementById('modalBody');

  async function fetchJson(url, retries = 3) {
    const fullUrl = window.PodCastConfig?.apiUrl(url) || url;
    let lastErr;
    for (let attempt = 0; attempt < retries; attempt++) {
      try {
        const res = await fetch(fullUrl);
        if (!res.ok) throw new Error('Network error');
        return res.json();
      } catch (err) {
        lastErr = err;
        if (attempt < retries - 1) {
          await new Promise(r => setTimeout(r, 12000));
        }
      }
    }
    throw lastErr;
  }

  function applyTheme(s) {
    document.documentElement.style.setProperty('--accent', s.accentColor || '#00f0ff');
    document.documentElement.style.setProperty('--accent-2', s.secondaryColor || '#a855f7');
    document.documentElement.style.setProperty('--accent-glow', (s.accentColor || '#00f0ff') + '59');
    document.title = s.appName || 'פוד קאס';
    document.getElementById('appName').textContent = s.appName || 'פוד קאס';
    document.getElementById('appTagline').textContent = s.tagline || '';
    document.getElementById('heroTitle').textContent = s.appName || 'פוד קאס';
    document.getElementById('heroSub').textContent = s.tagline || '';
  }

  function getFiltered() {
    return allEpisodes.filter(ep => {
      const matchCat = activeFilter === 'all' || ep.category === activeFilter;
      const q = searchQuery.toLowerCase();
      const matchSearch = !q ||
        ep.title.toLowerCase().includes(q) ||
        (ep.description || '').toLowerCase().includes(q) ||
        (ep.category || '').toLowerCase().includes(q);
      return matchCat && matchSearch;
    });
  }

  function renderCategories() {
    const cats = [...new Set(allEpisodes.map(e => e.category).filter(Boolean))];
    categoryNav.innerHTML = cats.map(c =>
      `<button class="nav-btn" data-filter="${escapeAttr(c)}">${escapeHtml(c)}</button>`
    ).join('');
    categoryNav.querySelectorAll('.nav-btn').forEach(btn => {
      btn.addEventListener('click', () => setFilter(btn.dataset.filter));
    });
  }

  function setFilter(filter) {
    activeFilter = filter;
    document.querySelectorAll('.nav-btn[data-filter]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.filter === filter);
    });
    renderGrid();
  }

  function escapeHtml(s) {
    const d = document.createElement('div');
    d.textContent = s;
    return d.innerHTML;
  }

  function escapeAttr(s) {
    return String(s).replace(/"/g, '&quot;');
  }

  function formatUploadDate(iso) {
    if (!iso) return '';
    return new Date(iso).toLocaleDateString('he-IL', {
      day: 'numeric', month: 'long', year: 'numeric'
    });
  }

  function starsHtml(rating, interactive, episodeId, userStars) {
    const avg = rating?.average || 0;
    const count = rating?.count || 0;
    const selected = userStars || 0;
    let html = '<div class="stars-row">';
    for (let i = 1; i <= 5; i++) {
      const filled = interactive ? i <= selected : i <= Math.round(avg);
      html += `<button type="button" class="star-btn ${filled ? 'filled' : ''}" data-star="${i}" ${interactive ? '' : 'disabled'} aria-label="${i} כוכבים">★</button>`;
    }
    html += `<span class="stars-label">${avg > 0 ? avg + ' (' + count + ' דירוגים)' : 'אין דירוגים עדיין'}</span>`;
    html += '</div>';
    return html;
  }

  function mediaUrl(path) {
    return window.PodCastConfig?.mediaUrl(path) || path;
  }

  function renderGrid() {
    const filtered = getFiltered();
    episodeCount.textContent = `${filtered.length} פרקים`;

    if (filtered.length === 0) {
      grid.innerHTML = '';
      emptyState.classList.remove('hidden');
      return;
    }
    emptyState.classList.add('hidden');

    grid.innerHTML = filtered.map((ep, i) => {
      const r = ratingSummary[ep.id];
      const ratingLine = r && r.count > 0
        ? `<span class="ep-rating">★ ${r.average} (${r.count})</span>` : '';
      return `
      <article class="episode-card glass" data-id="${ep.id}" style="animation-delay:${i * 0.05}s">
        <div class="episode-card-inner">
          ${ep.coverUrl
            ? `<img class="episode-thumb" src="${mediaUrl(ep.coverUrl)}" alt="">`
            : `<div class="episode-thumb-placeholder">${ep.episodeNumber || '♪'}</div>`}
          <div class="episode-meta">
            <span class="ep-num">${ep.episodeNumber ? 'פרק ' + ep.episodeNumber : ''}</span>
            <h3>${escapeHtml(ep.title)}</h3>
            <span class="ep-cat">${escapeHtml(ep.category || '')}</span>
            ${ratingLine}
            ${ep.createdAt ? `<span class="ep-date">📅 ${formatUploadDate(ep.createdAt)}</span>` : ''}
          </div>
          <button class="episode-play-btn" data-play="${ep.id}" aria-label="השמע">
            <svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z" fill="currentColor"/></svg>
          </button>
        </div>
      </article>`;
    }).join('');

    grid.querySelectorAll('.episode-card').forEach(card => {
      card.addEventListener('click', e => {
        if (e.target.closest('.episode-play-btn')) return;
        openModal(card.dataset.id);
      });
    });
    grid.querySelectorAll('.episode-play-btn').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        window.PodCastPlayer.playById(btn.dataset.play);
      });
    });
  }

  function renderFeatured() {
    const featuredId = settings.featuredEpisodeId;
    const ep = featuredId ? allEpisodes.find(e => e.id === featuredId) : allEpisodes[0];
    const cover = document.getElementById('featuredCover');
    const placeholder = document.getElementById('featuredPlaceholder');
    const title = document.getElementById('featuredTitle');
    const desc = document.getElementById('featuredDesc');
    const playBtn = document.getElementById('featuredPlay');

    if (!ep) {
      title.textContent = 'אין פרקים עדיין';
      desc.textContent = 'העלה את הפרק הראשון שלך דרך ממשק הניהול';
      playBtn.style.display = 'none';
      return;
    }

    title.textContent = ep.title;
    const r = ratingSummary[ep.id];
    const ratingStr = r && r.count > 0 ? `★ ${r.average}` : '';
    const dateStr = ep.createdAt ? formatUploadDate(ep.createdAt) : '';
    desc.textContent = [ratingStr, dateStr, ep.description || ''].filter(Boolean).join(' · ');
    playBtn.style.display = '';
    if (ep.coverUrl) {
      cover.src = mediaUrl(ep.coverUrl);
      cover.classList.remove('hidden');
      placeholder.classList.add('hidden');
    } else {
      cover.classList.add('hidden');
      placeholder.classList.remove('hidden');
    }
    playBtn.onclick = () => window.PodCastPlayer.playById(ep.id);
  }

  async function loadSocial(episodeId) {
    return window.PodCastAuth.api('/api/episodes/' + episodeId + '/social');
  }

  function renderSocialSection(ep, social) {
    const { rating, reviews, comments } = social;
    const reviewItems = reviews.length
      ? reviews.map(r => `
          <div class="social-item">
            <div class="social-head">
              <strong>${escapeHtml(r.userName)}</strong>
              ${r.stars ? `<span class="mini-stars">${'★'.repeat(r.stars)}</span>` : ''}
              <span class="social-date">${formatUploadDate(r.createdAt)}</span>
            </div>
            <p>${escapeHtml(r.text)}</p>
          </div>`).join('')
      : '<p class="social-empty">אין ביקורות עדיין – היה הראשון!</p>';

    const commentItems = comments.length
      ? comments.map(c => `
          <div class="social-item comment-item">
            <div class="social-head">
              <strong>${escapeHtml(c.userName)}</strong>
              <span class="social-date">${formatUploadDate(c.createdAt)}</span>
            </div>
            <p>${escapeHtml(c.text)}</p>
          </div>`).join('')
      : '<p class="social-empty">אין תגובות עדיין</p>';

    return `
      <section class="social-section">
        <h3 class="social-title">דירוג</h3>
        <div id="ratingStars">${starsHtml(rating, true, ep.id, rating.userStars)}</div>
        <p class="social-hint">${window.PodCastAuth.isLoggedIn() ? 'לחץ על כוכב לדירוג' : 'התחבר כדי לדרג'}</p>

        <h3 class="social-title">כתוב ביקורת</h3>
        <form id="reviewForm" class="social-form">
          <div class="review-stars-input" id="reviewStarsInput">
            ${[1,2,3,4,5].map(i => `<button type="button" class="star-btn review-star" data-star="${i}">★</button>`).join('')}
          </div>
          <textarea id="reviewText" rows="3" placeholder="שתף את חוויית ההאזנה שלך..." minlength="10"></textarea>
          <button type="submit" class="btn-secondary">פרסם ביקורת</button>
        </form>

        <h3 class="social-title">ביקורות (${reviews.length})</h3>
        <div class="social-list">${reviewItems}</div>

        <h3 class="social-title">תגובות (${comments.length})</h3>
        <form id="commentForm" class="social-form inline">
          <input type="text" id="commentText" placeholder="הוסף תגובה..." minlength="2">
          <button type="submit" class="btn-secondary">שלח</button>
        </form>
        <div class="social-list">${commentItems}</div>
      </section>`;
  }

  function bindSocialEvents(episodeId) {
    let reviewStars = 0;

    document.querySelectorAll('#ratingStars .star-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (!window.PodCastAuth.requireAuth()) return;
        const stars = Number(btn.dataset.star);
        try {
          const data = await window.PodCastAuth.api('/api/episodes/' + episodeId + '/rating', {
            method: 'POST', body: JSON.stringify({ stars })
          });
          ratingSummary[episodeId] = { average: data.rating.average, count: data.rating.count };
          document.getElementById('ratingStars').innerHTML =
            starsHtml(data.rating, true, episodeId, data.rating.userStars);
          bindSocialEvents(episodeId);
          renderGrid();
        } catch (err) { alert(err.message); }
      });
    });

    document.querySelectorAll('.review-star').forEach(btn => {
      btn.addEventListener('click', () => {
        reviewStars = Number(btn.dataset.star);
        document.querySelectorAll('.review-star').forEach((b, idx) => {
          b.classList.toggle('filled', idx < reviewStars);
        });
      });
    });

    document.getElementById('reviewForm')?.addEventListener('submit', async e => {
      e.preventDefault();
      if (!window.PodCastAuth.requireAuth(() => document.getElementById('reviewForm').requestSubmit())) return;
      const text = document.getElementById('reviewText').value.trim();
      try {
        await window.PodCastAuth.api('/api/episodes/' + episodeId + '/reviews', {
          method: 'POST', body: JSON.stringify({ text, stars: reviewStars || undefined })
        });
        await refreshModal(episodeId);
      } catch (err) { alert(err.message); }
    });

    document.getElementById('commentForm')?.addEventListener('submit', async e => {
      e.preventDefault();
      if (!window.PodCastAuth.requireAuth(() => document.getElementById('commentForm').requestSubmit())) return;
      const text = document.getElementById('commentText').value.trim();
      try {
        await window.PodCastAuth.api('/api/episodes/' + episodeId + '/comments', {
          method: 'POST', body: JSON.stringify({ text })
        });
        await refreshModal(episodeId);
      } catch (err) { alert(err.message); }
    });
  }

  async function refreshModal(id) {
    currentModalId = id;
    const ep = allEpisodes.find(e => e.id === id);
    if (!ep) return;
    const social = await loadSocial(id);
    if (social.rating) ratingSummary[id] = { average: social.rating.average, count: social.rating.count };
    renderModalContent(ep, social);
  }

  function renderModalContent(ep, social) {
    modalBody.innerHTML = `
      <h2>${escapeHtml(ep.title)}</h2>
      <div class="modal-meta">
        ${ep.episodeNumber ? `<span>פרק ${ep.episodeNumber}</span>` : ''}
        <span>${escapeHtml(ep.category || '')}</span>
        ${ep.createdAt ? `<span class="modal-date">📅 ${formatUploadDate(ep.createdAt)}</span>` : ''}
      </div>
      <p class="modal-desc">${escapeHtml(ep.description || 'אין תיאור')}</p>
      <button class="btn-play-hero" id="modalPlayBtn">
        <svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
        <span>השמע פרק</span>
      </button>
      ${renderSocialSection(ep, social)}
    `;
    document.getElementById('modalPlayBtn').onclick = () => {
      window.PodCastPlayer.playById(ep.id);
    };
    bindSocialEvents(ep.id);
  }

  async function openModal(id) {
    currentModalId = id;
    const ep = allEpisodes.find(e => e.id === id);
    if (!ep) return;
    modal.classList.remove('hidden');
    document.body.classList.add('modal-open');
    modalBody.innerHTML = '<p class="loading-social">טוען...</p>';
    try {
      const social = await loadSocial(id);
      if (social.rating) ratingSummary[id] = { average: social.rating.average, count: social.rating.count };
      renderModalContent(ep, social);
    } catch {
      modalBody.innerHTML = '<p>שגיאה בטעינת נתונים</p>';
    }
  }

  function closeModal() {
    modal.classList.add('hidden');
    document.body.classList.remove('modal-open');
    currentModalId = null;
  }

  document.getElementById('modalClose').addEventListener('click', closeModal);
  document.getElementById('modalBackdrop').addEventListener('click', closeModal);
  document.querySelectorAll('.nav-btn[data-filter="all"]').forEach(btn => {
    btn.addEventListener('click', () => setFilter('all'));
  });
  searchInput.addEventListener('input', () => {
    searchQuery = searchInput.value.trim();
    renderGrid();
  });

  window.PodCastAuth?.onChange(user => {
    if (currentModalId && user) refreshModal(currentModalId);
  });

  async function init() {
    try {
      [settings, allEpisodes, ratingSummary] = await Promise.all([
        fetchJson('/api/settings'),
        fetchJson('/api/episodes'),
        fetchJson('/api/ratings/summary')
      ]);
      applyTheme(settings);
      window.PodCastPlayer.setEpisodes(allEpisodes);
      renderCategories();
      renderFeatured();
      renderGrid();
    } catch (err) {
      console.error(err);
      document.getElementById('heroSub').textContent =
        'שגיאה בטעינה – המתן דקה ורענן (Render מתעורר) או ודא שיש אינטרנט';
    }
  }

  init();
})();
