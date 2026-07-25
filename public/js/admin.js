(function () {
  'use strict';

  const TOKEN_KEY = 'podcast_admin_token';
  let token = localStorage.getItem(TOKEN_KEY);
  let episodes = [];
  let settings = {};
  let pendingAudioUrl = null;
  let pendingCoverUrl = null;
  let deleteTargetId = null;

  const loginScreen = document.getElementById('loginScreen');
  const adminApp = document.getElementById('adminApp');
  const loginForm = document.getElementById('loginForm');
  const loginError = document.getElementById('loginError');

  function headers(json = true) {
    const h = { 'X-Admin-Token': token };
    if (json) h['Content-Type'] = 'application/json';
    return h;
  }

  async function api(url, opts = {}) {
    const fullUrl = window.PodCastConfig?.apiUrl(url) || url;
    const res = await fetch(fullUrl, { ...opts, headers: { ...headers(!opts.body || typeof opts.body === 'string'), ...opts.headers } });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'שגיאה');
    return data;
  }

  async function uploadFile(endpoint, field, file, onProgress) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const form = new FormData();
      form.append(field, file);
      xhr.open('POST', window.PodCastConfig?.apiUrl(endpoint) || endpoint);
      xhr.setRequestHeader('X-Admin-Token', token);
      xhr.upload.onprogress = e => {
        if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100));
      };
      xhr.onload = () => {
        try {
          const data = JSON.parse(xhr.responseText);
          if (xhr.status >= 200 && xhr.status < 300) resolve(data);
          else reject(new Error(data.error || 'שגיאה בהעלאה'));
        } catch { reject(new Error('שגיאה בהעלאה')); }
      };
      xhr.onerror = () => reject(new Error('שגיאת רשת'));
      xhr.send(form);
    });
  }

  function showLogin() {
    loginScreen.classList.remove('hidden');
    adminApp.classList.add('hidden');
  }

  function showAdmin() {
    loginScreen.classList.add('hidden');
    adminApp.classList.remove('hidden');
  }

  function switchTab(tab) {
    document.querySelectorAll('.sidebar-link[data-tab]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.tab === tab);
    });
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
    document.getElementById('tab-' + tab).classList.add('active');
    const titles = {
      dashboard: 'לוח בקרה', episodes: 'ניהול פרקים', upload: 'העלאת פרק',
      users: 'מנויים ומשתמשים', reviews: 'ביקורות', comments: 'תגובות',
      requests: 'בקשות פודקאסט', settings: 'הגדרות'
    };
    document.getElementById('pageTitle').textContent = titles[tab] || tab;
    if (tab === 'users') loadUsers();
    if (tab === 'reviews') loadReviews();
    if (tab === 'comments') loadComments();
    if (tab === 'requests') loadRequests();
  }

  const REQUEST_STATUS_LABELS = {
    pending: 'ממתין',
    approved: 'אושר',
    in_progress: 'בהפקה',
    done: 'הושלם',
    rejected: 'נדחה'
  };

  function episodeTitle(id) {
    const ep = episodes.find(e => e.id === id);
    return ep ? ep.title : id.slice(0, 8) + '…';
  }

  function escapeHtml(s) {
    const d = document.createElement('div');
    d.textContent = s;
    return d.innerHTML;
  }

  function showMsg(el, text, type) {
    el.textContent = text;
    el.className = 'form-msg ' + type;
    el.classList.remove('hidden');
    setTimeout(() => el.classList.add('hidden'), 4000);
  }

  // ── Login ──
  loginForm.addEventListener('submit', async e => {
    e.preventDefault();
    loginError.classList.add('hidden');
    try {
      const data = await api('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify({ password: document.getElementById('password').value })
      });
      token = data.token;
      localStorage.setItem(TOKEN_KEY, token);
      showAdmin();
      await loadAll();
    } catch (err) {
      loginError.textContent = err.message;
      loginError.classList.remove('hidden');
    }
  });

  document.getElementById('logoutBtn').addEventListener('click', async () => {
    try { await api('/api/admin/logout', { method: 'POST' }); } catch { /* ignore */ }
    localStorage.removeItem(TOKEN_KEY);
    token = null;
    showLogin();
  });

  // ── Tabs ──
  document.querySelectorAll('.sidebar-link[data-tab]').forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  document.getElementById('newEpisodeBtn').addEventListener('click', () => {
    resetForm();
    switchTab('upload');
  });

  // ── Dashboard ──
  async function loadStats() {
    const stats = await api('/api/admin/stats');
    document.getElementById('statTotal').textContent = stats.total;
    document.getElementById('statPublished').textContent = stats.published;
    document.getElementById('statDraft').textContent = stats.draft;
    document.getElementById('statCategories').textContent = stats.categories.length;
    document.getElementById('statMembers').textContent = (stats.members || 0) + (stats.guests ? ' +' + stats.guests + ' אורח' : '');
    document.getElementById('statReviews').textContent = stats.reviews || 0;
    document.getElementById('statComments').textContent = stats.comments || 0;
    document.getElementById('statRequests').textContent = stats.requests || 0;

    const recent = episodes.slice(0, 5);
    document.getElementById('recentEpisodes').innerHTML = recent.length
      ? recent.map(ep => `
          <div class="recent-item">
            <div>
              <div class="recent-item-title">${escapeHtml(ep.title)}</div>
              <div class="recent-item-meta">${ep.episodeNumber ? 'פרק ' + ep.episodeNumber + ' · ' : ''}${escapeHtml(ep.category || '')}${ep.createdAt ? ' · ' + new Date(ep.createdAt).toLocaleDateString('he-IL') : ''}</div>
            </div>
            <span class="badge ${ep.published ? 'badge-published' : 'badge-draft'}">${ep.published ? 'מפורסם' : 'טיוטה'}</span>
          </div>
        `).join('')
      : '<p style="color:var(--text-muted)">אין פרקים עדיין</p>';
  }

  // ── Episodes table ──
  function renderTable() {
    const tbody = document.getElementById('episodesTableBody');
    if (!episodes.length) {
      tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:32px">אין פרקים – העלה את הראשון!</td></tr>';
      return;
    }
    tbody.innerHTML = episodes.map(ep => `
      <tr data-id="${ep.id}">
        <td>${ep.episodeNumber || '–'}</td>
        <td>${escapeHtml(ep.title)}</td>
        <td>${escapeHtml(ep.category || '')}</td>
        <td><span class="badge ${ep.published ? 'badge-published' : 'badge-draft'}">${ep.published ? 'מפורסם' : 'טיוטה'}</span></td>
        <td>${ep.createdAt ? new Date(ep.createdAt).toLocaleDateString('he-IL', { day: 'numeric', month: 'short', year: 'numeric' }) : '–'}</td>
        <td>
          <div class="table-actions">
            <button class="btn-icon" data-edit="${ep.id}">עריכה</button>
            <button class="btn-icon" data-toggle="${ep.id}">${ep.published ? 'הסתר' : 'פרסם'}</button>
            <button class="btn-icon danger" data-delete="${ep.id}">מחק</button>
          </div>
        </td>
      </tr>
    `).join('');

    tbody.querySelectorAll('[data-edit]').forEach(btn => {
      btn.addEventListener('click', () => editEpisode(btn.dataset.edit));
    });
    tbody.querySelectorAll('[data-toggle]').forEach(btn => {
      btn.addEventListener('click', () => togglePublish(btn.dataset.toggle));
    });
    tbody.querySelectorAll('[data-delete]').forEach(btn => {
      btn.addEventListener('click', () => confirmDelete(btn.dataset.delete));
    });
  }

  async function togglePublish(id) {
    const ep = episodes.find(e => e.id === id);
    if (!ep) return;
    await api('/api/admin/episodes/' + id, {
      method: 'PUT',
      body: JSON.stringify({ published: !ep.published })
    });
    await refreshEpisodes();
  }

  function confirmDelete(id) {
    deleteTargetId = id;
    document.getElementById('deleteModal').classList.remove('hidden');
  }

  document.getElementById('confirmDelete').addEventListener('click', async () => {
    if (!deleteTargetId) return;
    await api('/api/admin/episodes/' + deleteTargetId, { method: 'DELETE' });
    deleteTargetId = null;
    document.getElementById('deleteModal').classList.add('hidden');
    await refreshEpisodes();
  });

  document.getElementById('cancelDelete').addEventListener('click', () => {
    deleteTargetId = null;
    document.getElementById('deleteModal').classList.add('hidden');
  });

  document.querySelector('.confirm-backdrop').addEventListener('click', () => {
    deleteTargetId = null;
    document.getElementById('deleteModal').classList.add('hidden');
  });

  // ── Form ──
  function resetForm() {
    document.getElementById('editId').value = '';
    document.getElementById('formTitle').textContent = 'העלאת פרק חדש';
    document.getElementById('epTitle').value = '';
    document.getElementById('epNumber').value = episodes.length + 1;
    document.getElementById('epDesc').value = '';
    document.getElementById('epCategory').value = '';
    document.getElementById('epPublished').checked = true;
    document.getElementById('audioFile').value = '';
    document.getElementById('coverFile').value = '';
    pendingAudioUrl = null;
    pendingCoverUrl = null;
    document.getElementById('audioPreview').classList.add('hidden');
    document.getElementById('coverPreview').classList.add('hidden');
    document.getElementById('audioProgress').classList.add('hidden');
    document.getElementById('cancelEditBtn').classList.add('hidden');
    document.getElementById('uploadDateInfo').classList.add('hidden');
  }

  function editEpisode(id) {
    const ep = episodes.find(e => e.id === id);
    if (!ep) return;
    document.getElementById('editId').value = ep.id;
    document.getElementById('formTitle').textContent = 'עריכת פרק';
    document.getElementById('epTitle').value = ep.title;
    document.getElementById('epNumber').value = ep.episodeNumber || '';
    document.getElementById('epDesc').value = ep.description || '';
    document.getElementById('epCategory').value = ep.category || '';
    document.getElementById('epPublished').checked = ep.published;
    pendingAudioUrl = ep.audioUrl;
    pendingCoverUrl = ep.coverUrl;
    if (ep.audioUrl) {
      const prev = document.getElementById('audioPreview');
      prev.textContent = '✓ קובץ אודיו קיים';
      prev.classList.remove('hidden');
    }
    if (ep.coverUrl) {
      document.getElementById('coverPreviewImg').src = ep.coverUrl;
      document.getElementById('coverPreview').classList.remove('hidden');
    }
    document.getElementById('cancelEditBtn').classList.remove('hidden');
    const dateInfo = document.getElementById('uploadDateInfo');
    if (ep.createdAt) {
      dateInfo.textContent = '📅 תאריך העלאה: ' + new Date(ep.createdAt).toLocaleDateString('he-IL', {
        day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit'
      });
      dateInfo.classList.remove('hidden');
    } else {
      dateInfo.classList.add('hidden');
    }
    switchTab('upload');
  }

  document.getElementById('cancelEditBtn').addEventListener('click', resetForm);

  // Upload handlers
  document.getElementById('pickAudio').addEventListener('click', () => document.getElementById('audioFile').click());
  document.getElementById('pickCover').addEventListener('click', () => document.getElementById('coverFile').click());

  document.getElementById('audioFile').addEventListener('change', e => handleAudioFile(e.target.files[0]));
  document.getElementById('coverFile').addEventListener('change', e => handleCoverFile(e.target.files[0]));

  setupDropZone('audioZone', 'audioFile', handleAudioFile);
  setupDropZone('coverZone', 'coverFile', handleCoverFile);

  function setupDropZone(zoneId, inputId, handler) {
    const zone = document.getElementById(zoneId);
    zone.addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('dragover'); });
    zone.addEventListener('dragleave', () => zone.classList.remove('dragover'));
    zone.addEventListener('drop', e => {
      e.preventDefault();
      zone.classList.remove('dragover');
      const file = e.dataTransfer.files[0];
      if (file) handler(file);
    });
  }

  async function handleAudioFile(file) {
    if (!file) return;
    const progress = document.getElementById('audioProgress');
    const fill = document.getElementById('audioProgressFill');
    const text = document.getElementById('audioProgressText');
    progress.classList.remove('hidden');
    try {
      const data = await uploadFile('/api/admin/upload/audio', 'audio', file, pct => {
        fill.style.width = pct + '%';
        text.textContent = pct + '%';
      });
      pendingAudioUrl = data.url;
      const prev = document.getElementById('audioPreview');
      prev.textContent = '✓ ' + file.name;
      prev.classList.remove('hidden');
    } catch (err) {
      showMsg(document.getElementById('formMsg'), err.message, 'error');
    } finally {
      progress.classList.add('hidden');
    }
  }

  async function handleCoverFile(file) {
    if (!file) return;
    try {
      const data = await uploadFile('/api/admin/upload/cover', 'cover', file);
      pendingCoverUrl = data.url;
      document.getElementById('coverPreviewImg').src = data.url;
      document.getElementById('coverPreview').classList.remove('hidden');
    } catch (err) {
      showMsg(document.getElementById('formMsg'), err.message, 'error');
    }
  }

  document.getElementById('episodeForm').addEventListener('submit', async e => {
    e.preventDefault();
    const msg = document.getElementById('formMsg');
    const editId = document.getElementById('editId').value;
    const body = {
      title: document.getElementById('epTitle').value.trim(),
      description: document.getElementById('epDesc').value.trim(),
      category: document.getElementById('epCategory').value.trim() || 'כללי',
      episodeNumber: Number(document.getElementById('epNumber').value) || undefined,
      published: document.getElementById('epPublished').checked,
      audioUrl: pendingAudioUrl,
      coverUrl: pendingCoverUrl
    };

    if (!editId && !body.audioUrl) {
      showMsg(msg, 'יש להעלות קובץ אודיו', 'error');
      return;
    }

    const btn = document.getElementById('saveEpisodeBtn');
    btn.disabled = true;
    try {
      if (editId) {
        await api('/api/admin/episodes/' + editId, { method: 'PUT', body: JSON.stringify(body) });
        showMsg(msg, 'הפרק עודכן בהצלחה!', 'success');
      } else {
        await api('/api/admin/episodes', { method: 'POST', body: JSON.stringify(body) });
        showMsg(msg, 'הפרק נוצר בהצלחה!', 'success');
      }
      resetForm();
      await refreshEpisodes();
      switchTab('episodes');
    } catch (err) {
      showMsg(msg, err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  });

  // ── Users ──
  async function loadUsers() {
    const users = await api('/api/admin/users');
    const tbody = document.getElementById('usersTableBody');
    if (!users.length) {
      tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:32px;color:var(--text-muted)">אין משתמשים עדיין</td></tr>';
      return;
    }
    tbody.innerHTML = users.map(u => {
      const h = u.habits || {};
      const listenMin = h.totalListenMinutes || 0;
      const historyCount = (h.listeningHistory || []).length;
      return `<tr>
        <td>${escapeHtml(u.displayName)}</td>
        <td><span class="badge ${u.isGuest ? 'badge-draft' : 'badge-published'}">${u.isGuest ? 'אורח' : 'מנוי'}</span></td>
        <td>${escapeHtml(u.email || '–')}</td>
        <td>${listenMin}</td>
        <td>${historyCount} פרקים · ${h.weeklyGoalMinutes || 60} דק'/שבוע</td>
        <td>${u.banned ? '<span class="badge" style="color:var(--danger)">חסום</span>' : 'פעיל'}</td>
        <td><div class="table-actions">
          <button class="btn-icon" data-habits="${u.id}">הרגלים</button>
          <button class="btn-icon" data-ban="${u.id}">${u.banned ? 'בטל חסימה' : 'חסום'}</button>
          <button class="btn-icon danger" data-deluser="${u.id}">מחק</button>
        </div></td>
      </tr>`;
    }).join('');

    tbody.querySelectorAll('[data-habits]').forEach(btn => {
      btn.addEventListener('click', () => {
        const user = users.find(u => u.id === btn.dataset.habits);
        if (!user) return;
        document.getElementById('userHabitsPanel').classList.remove('hidden');
        document.getElementById('userHabitsTitle').textContent = 'הרגלים – ' + user.displayName;
        document.getElementById('userHabitsContent').textContent = JSON.stringify(user.habits, null, 2);
      });
    });
    tbody.querySelectorAll('[data-ban]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const user = users.find(u => u.id === btn.dataset.ban);
        await api('/api/admin/users/' + user.id, {
          method: 'PUT', body: JSON.stringify({ banned: !user.banned })
        });
        loadUsers();
      });
    });
    tbody.querySelectorAll('[data-deluser]').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (!confirm('למחוק משתמש וכל הנתונים שלו?')) return;
        await api('/api/admin/users/' + btn.dataset.deluser, { method: 'DELETE' });
        loadUsers();
        loadStats();
      });
    });
  }

  // ── Reviews ──
  async function loadReviews() {
    const reviews = await api('/api/admin/reviews');
    const tbody = document.getElementById('reviewsTableBody');
    if (!reviews.length) {
      tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:32px;color:var(--text-muted)">אין ביקורות</td></tr>';
      return;
    }
    tbody.innerHTML = reviews.map(r => `<tr>
      <td>${escapeHtml(r.userName)}</td>
      <td>${escapeHtml(episodeTitle(r.episodeId))}</td>
      <td>${r.stars ? '★'.repeat(r.stars) : '–'}</td>
      <td class="cell-truncate">${escapeHtml(r.text.slice(0, 80))}${r.text.length > 80 ? '…' : ''}</td>
      <td>${new Date(r.createdAt).toLocaleDateString('he-IL')}</td>
      <td><div class="table-actions">
        <button class="btn-icon" data-togrev="${r.id}">${r.approved === false ? 'הצג' : 'הסתר'}</button>
        <button class="btn-icon danger" data-delrev="${r.id}">מחק</button>
      </div></td>
    </tr>`).join('');

    tbody.querySelectorAll('[data-togrev]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const rev = reviews.find(r => r.id === btn.dataset.togrev);
        await api('/api/admin/reviews/' + rev.id, {
          method: 'PUT', body: JSON.stringify({ approved: rev.approved === false })
        });
        loadReviews();
      });
    });
    tbody.querySelectorAll('[data-delrev]').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (!confirm('למחוק ביקורת?')) return;
        await api('/api/admin/reviews/' + btn.dataset.delrev, { method: 'DELETE' });
        loadReviews();
        loadStats();
      });
    });
  }

  // ── Comments ──
  async function loadComments() {
    const comments = await api('/api/admin/comments');
    const tbody = document.getElementById('commentsTableBody');
    if (!comments.length) {
      tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;padding:32px;color:var(--text-muted)">אין תגובות</td></tr>';
      return;
    }
    tbody.innerHTML = comments.map(c => `<tr>
      <td>${escapeHtml(c.userName)}</td>
      <td>${escapeHtml(episodeTitle(c.episodeId))}</td>
      <td class="cell-truncate">${escapeHtml(c.text)}</td>
      <td>${new Date(c.createdAt).toLocaleDateString('he-IL')}</td>
      <td><div class="table-actions">
        <button class="btn-icon" data-togcom="${c.id}">${c.approved === false ? 'הצג' : 'הסתר'}</button>
        <button class="btn-icon danger" data-delcom="${c.id}">מחק</button>
      </div></td>
    </tr>`).join('');

    tbody.querySelectorAll('[data-togcom]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const com = comments.find(c => c.id === btn.dataset.togcom);
        await api('/api/admin/comments/' + com.id, {
          method: 'PUT', body: JSON.stringify({ approved: com.approved === false })
        });
        loadComments();
      });
    });
    tbody.querySelectorAll('[data-delcom]').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (!confirm('למחוק תגובה?')) return;
        await api('/api/admin/comments/' + btn.dataset.delcom, { method: 'DELETE' });
        loadComments();
        loadStats();
      });
    });
  }

  // ── Podcast requests ──
  async function loadRequests() {
    const requests = await api('/api/admin/requests');
    const pending = requests.filter(r => r.status === 'pending').length;
    const hint = document.getElementById('requestsPendingHint');
    if (hint) hint.textContent = pending ? `${pending} בקשות ממתינות לטיפול` : 'אין בקשות ממתינות';

    const tbody = document.getElementById('requestsTableBody');
    if (!requests.length) {
      tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:32px;color:var(--text-muted)">אין בקשות עדיין</td></tr>';
      return;
    }

    tbody.innerHTML = requests.map(r => `
      <tr data-id="${r.id}">
        <td><strong>${escapeHtml(r.topic)}</strong></td>
        <td>${escapeHtml(r.userName)}</td>
        <td>${escapeHtml(r.category || '')}</td>
        <td class="cell-truncate" title="${escapeAttr(r.description)}">${escapeHtml(r.description.slice(0, 60))}${r.description.length > 60 ? '…' : ''}</td>
        <td>
          <select class="status-select" data-req-status="${r.id}">
            ${Object.entries(REQUEST_STATUS_LABELS).map(([k, v]) =>
              `<option value="${k}" ${r.status === k ? 'selected' : ''}>${v}</option>`
            ).join('')}
          </select>
        </td>
        <td>${new Date(r.createdAt).toLocaleDateString('he-IL')}</td>
        <td><div class="table-actions">
          <button class="btn-icon" data-req-note="${r.id}">הערה</button>
          <button class="btn-icon danger" data-delreq="${r.id}">מחק</button>
        </div></td>
      </tr>
    `).join('');

    tbody.querySelectorAll('[data-req-status]').forEach(sel => {
      sel.addEventListener('change', async () => {
        await api('/api/admin/requests/' + sel.dataset.reqStatus, {
          method: 'PUT', body: JSON.stringify({ status: sel.value })
        });
        loadStats();
      });
    });

    tbody.querySelectorAll('[data-req-note]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const req = requests.find(r => r.id === btn.dataset.reqNote);
        const note = prompt('הערת ניהול (פנימית):', req.adminNote || '');
        if (note === null) return;
        await api('/api/admin/requests/' + req.id, {
          method: 'PUT', body: JSON.stringify({ adminNote: note })
        });
        alert('ההערה נשמרה');
      });
    });

    tbody.querySelectorAll('[data-delreq]').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (!confirm('למחוק בקשה?')) return;
        await api('/api/admin/requests/' + btn.dataset.delreq, { method: 'DELETE' });
        loadRequests();
        loadStats();
      });
    });
  }

  function escapeAttr(s) {
    return String(s).replace(/"/g, '&quot;');
  }

  // ── Settings ──
  function populateSettings() {
    document.getElementById('setAppName').value = settings.appName || '';
    document.getElementById('setTagline').value = settings.tagline || '';
    document.getElementById('setAccent').value = settings.accentColor || '#00f0ff';
    document.getElementById('setSecondary').value = settings.secondaryColor || '#a855f7';

    const featured = document.getElementById('setFeatured');
    featured.innerHTML = '<option value="">אוטומטי (הפרק האחרון)</option>' +
      episodes.map(ep => `<option value="${ep.id}" ${settings.featuredEpisodeId === ep.id ? 'selected' : ''}>${escapeHtml(ep.title)}</option>`).join('');

    const cats = [...new Set(episodes.map(e => e.category).filter(Boolean))];
    document.getElementById('categoryList').innerHTML = cats.map(c => `<option value="${escapeHtml(c)}">`).join('');
  }

  document.getElementById('settingsForm').addEventListener('submit', async e => {
    e.preventDefault();
    const msg = document.getElementById('settingsMsg');
    const body = {
      appName: document.getElementById('setAppName').value.trim(),
      tagline: document.getElementById('setTagline').value.trim(),
      accentColor: document.getElementById('setAccent').value,
      secondaryColor: document.getElementById('setSecondary').value,
      featuredEpisodeId: document.getElementById('setFeatured').value || null
    };
    const newPass = document.getElementById('setNewPassword').value;
    if (newPass) body.newPassword = newPass;

    try {
      await api('/api/admin/settings', { method: 'PUT', body: JSON.stringify(body) });
      settings = await api('/api/admin/settings');
      document.getElementById('setNewPassword').value = '';
      showMsg(msg, 'ההגדרות נשמרו!', 'success');
    } catch (err) {
      showMsg(msg, err.message, 'error');
    }
  });

  async function refreshEpisodes() {
    episodes = await api('/api/admin/episodes');
    renderTable();
    loadStats();
    populateSettings();
  }

  async function loadAll() {
    settings = await api('/api/admin/settings');
    await refreshEpisodes();
    populateSettings();
  }

  async function init() {
    if (token) {
      try {
        await api('/api/admin/me');
        showAdmin();
        await loadAll();
        return;
      } catch {
        localStorage.removeItem(TOKEN_KEY);
        token = null;
      }
    }
    showLogin();
  }

  init();
})();
