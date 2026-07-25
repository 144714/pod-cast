(function () {
  'use strict';

  const STATUS_LABELS = {
    pending: 'ממתין לבדיקה',
    approved: 'אושר',
    in_progress: 'בהפקה',
    done: 'הושלם',
    rejected: 'נדחה'
  };

  const STATUS_CLASS = {
    pending: 'status-pending',
    approved: 'status-approved',
    in_progress: 'status-progress',
    done: 'status-done',
    rejected: 'status-rejected'
  };

  const form = document.getElementById('requestForm');
  const list = document.getElementById('requestsList');
  const msg = document.getElementById('requestMsg');
  const loginHint = document.getElementById('requestLoginHint');
  const submitBtn = document.getElementById('requestSubmitBtn');

  function escapeHtml(s) {
    const d = document.createElement('div');
    d.textContent = s;
    return d.innerHTML;
  }

  function formatDate(iso) {
    return new Date(iso).toLocaleDateString('he-IL', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  function showMsg(text, type) {
    msg.textContent = text;
    msg.className = 'form-msg ' + type;
    msg.classList.remove('hidden');
    setTimeout(() => msg.classList.add('hidden'), 4000);
  }

  function updateFormState() {
    const loggedIn = window.PodCastAuth?.isLoggedIn();
    if (loginHint) loginHint.classList.toggle('hidden', loggedIn);
    ['reqTopic', 'reqDesc', 'reqCategory'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.disabled = !loggedIn;
    });
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = loggedIn ? 'שלח בקשה לניהול' : 'התחבר כדי לשלוח בקשה';
    }
  }

  submitBtn?.addEventListener('click', e => {
    if (window.PodCastAuth?.isLoggedIn()) return;
    e.preventDefault();
    window.PodCastAuth.openModal();
  });

  function renderList(requests) {
    if (!requests.length) {
      list.innerHTML = '<p class="requests-empty">אין בקשות עדיין – היה הראשון להציע נושא!</p>';
      return;
    }
    list.innerHTML = requests.map(r => `
      <article class="request-card glass">
        <div class="request-card-head">
          <h4>${escapeHtml(r.topic)}</h4>
          <span class="request-status ${STATUS_CLASS[r.status] || ''}">${STATUS_LABELS[r.status] || r.status}</span>
        </div>
        <p class="request-desc">${escapeHtml(r.description)}</p>
        <div class="request-meta">
          <span>👤 ${escapeHtml(r.userName)}</span>
          <span>📁 ${escapeHtml(r.category || 'כללי')}</span>
          <span>📅 ${formatDate(r.createdAt)}</span>
        </div>
      </article>
    `).join('');
  }

  async function loadRequests() {
    try {
      const requests = await fetch(window.PodCastConfig.apiUrl('/api/requests')).then(r => r.json());
      renderList(requests);
    } catch {
      list.innerHTML = '<p class="requests-empty">שגיאה בטעינת בקשות</p>';
    }
  }

  async function loadCategories() {
    try {
      const episodes = await fetch(window.PodCastConfig.apiUrl('/api/episodes')).then(r => r.json());
      const cats = [...new Set(episodes.map(e => e.category).filter(Boolean))];
      document.getElementById('reqCategoryList').innerHTML =
        cats.map(c => `<option value="${escapeHtml(c)}">`).join('');
    } catch { /* ignore */ }
  }

  form?.addEventListener('submit', async e => {
    e.preventDefault();
    if (!window.PodCastAuth.requireAuth(() => form.requestSubmit(), { keepView: true })) return;

    const body = {
      topic: document.getElementById('reqTopic').value.trim(),
      description: document.getElementById('reqDesc').value.trim(),
      category: document.getElementById('reqCategory').value.trim()
    };

    try {
      await window.PodCastAuth.api('/api/requests', {
        method: 'POST',
        body: JSON.stringify(body)
      });
      form.reset();
      showMsg('הבקשה נשלחה לניהול! 🎉', 'success');
      loadRequests();
    } catch (err) {
      showMsg(err.message, 'error');
    }
  });

  window.PodCastRequests = { load: loadRequests, loadCategories, updateFormState };

  document.addEventListener('DOMContentLoaded', () => {
    window.PodCastAuth?.onChange(() => updateFormState());
    updateFormState();
    loadCategories();
  });
})();
