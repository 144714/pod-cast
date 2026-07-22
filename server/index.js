const express = require('express');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const { v4: uuidv4 } = require('uuid');
const { readJson, writeJson } = require('./storage');
const { bootstrap, hashPassword } = require('./bootstrap');
const {
  sanitizeUser, findUserById, createSession, deleteSession,
  optionalUser, requireUser, registerMember, loginMember, createGuest,
  updateUserHabits, recordListen
} = require('./users');

bootstrap();

const app = express();
app.set('trust proxy', 1);
const PORT = process.env.PORT || 3789;
const PUBLIC = path.join(__dirname, '..', 'public');
const UPLOADS = path.join(PUBLIC, 'uploads');

/** @type {Map<string, { createdAt: number }>} */
const adminSessions = new Map();
const SESSION_MS = 8 * 60 * 60 * 1000;

app.use(express.json({ limit: '2mb' }));

// APK (Capacitor) loads from localhost and calls Render – needs CORS
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-User-Token, X-Admin-Token');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

app.use(express.static(PUBLIC));

const audioStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, path.join(UPLOADS, 'audio')),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname) || '.mp3';
    cb(null, `${uuidv4()}${ext}`);
  }
});

const coverStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, path.join(UPLOADS, 'covers')),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname) || '.jpg';
    cb(null, `${uuidv4()}${ext}`);
  }
});

const uploadAudio = multer({
  storage: audioStorage,
  limits: { fileSize: 200 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok = /\.(mp3|m4a|wav|ogg|aac|flac)$/i.test(file.originalname);
    cb(ok ? null : new Error('סוג קובץ לא נתמך'), ok);
  }
});

const uploadCover = multer({
  storage: coverStorage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok = /\.(jpg|jpeg|png|webp|gif)$/i.test(file.originalname);
    cb(ok ? null : new Error('סוג תמונה לא נתמך'), ok);
  }
});

function cleanSessions() {
  const now = Date.now();
  for (const [tok, s] of adminSessions) {
    if (now - s.createdAt > SESSION_MS) adminSessions.delete(tok);
  }
}

function requireAuth(req, res, next) {
  cleanSessions();
  const token = req.headers['x-admin-token'];
  if (token && adminSessions.has(token)) return next();
  res.status(401).json({ error: 'לא מורשה' });
}

function getPublishedEpisodes() {
  return readJson('episodes.json', [])
    .filter(e => e.published)
    .sort((a, b) => (b.episodeNumber || 0) - (a.episodeNumber || 0));
}

function safeUnlink(relativePath) {
  if (!relativePath) return;
  const full = path.join(PUBLIC, relativePath.replace(/^\//, ''));
  if (full.startsWith(UPLOADS) && fs.existsSync(full)) {
    try { fs.unlinkSync(full); } catch { /* ignore */ }
  }
}

// ── Public API ──

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, app: 'pod-cast' });
});

app.get('/api/settings', (_req, res) => {
  const s = readJson('settings.json', {});
  res.json({
    appName: s.appName,
    tagline: s.tagline,
    accentColor: s.accentColor,
    secondaryColor: s.secondaryColor,
    socialLinks: s.socialLinks || {},
    featuredEpisodeId: s.featuredEpisodeId
  });
});

app.get('/api/episodes', (_req, res) => {
  res.json(getPublishedEpisodes());
});

app.get('/api/episodes/:id', (req, res) => {
  const ep = readJson('episodes.json', []).find(e => e.id === req.params.id && e.published);
  if (!ep) return res.status(404).json({ error: 'פרק לא נמצא' });
  res.json({ ...ep, rating: ratingSummary(ep.id, null) });
});

app.get('/api/ratings/summary', (_req, res) => {
  const ratings = readJson('ratings.json', []);
  const map = {};
  for (const r of ratings) {
    if (!map[r.episodeId]) map[r.episodeId] = { total: 0, count: 0 };
    map[r.episodeId].total += r.stars;
    map[r.episodeId].count += 1;
  }
  const result = {};
  for (const [id, v] of Object.entries(map)) {
    result[id] = { average: Math.round((v.total / v.count) * 10) / 10, count: v.count };
  }
  res.json(result);
});

// ── Admin Auth ──

app.post('/api/admin/login', (req, res) => {
  const { password } = req.body || {};
  const settings = readJson('settings.json', {});
  if (hashPassword(password || '') !== settings.adminPasswordHash) {
    return res.status(401).json({ error: 'סיסמה שגויה' });
  }
  const token = uuidv4();
  adminSessions.set(token, { createdAt: Date.now() });
  res.json({ token });
});

app.post('/api/admin/logout', requireAuth, (req, res) => {
  const token = req.headers['x-admin-token'];
  if (token) adminSessions.delete(token);
  res.json({ ok: true });
});

app.get('/api/admin/me', requireAuth, (_req, res) => {
  res.json({ ok: true });
});

// ── Admin Data ──

app.get('/api/admin/episodes', requireAuth, (_req, res) => {
  const episodes = readJson('episodes.json', [])
    .sort((a, b) => (b.episodeNumber || 0) - (a.episodeNumber || 0));
  res.json(episodes);
});

app.get('/api/admin/settings', requireAuth, (_req, res) => {
  const s = readJson('settings.json', {});
  res.json({ ...s, adminPasswordHash: undefined });
});

app.put('/api/admin/settings', requireAuth, (req, res) => {
  const current = readJson('settings.json', {});
  const body = req.body || {};
  const next = {
    ...current,
    appName: body.appName ?? current.appName,
    tagline: body.tagline ?? current.tagline,
    accentColor: body.accentColor ?? current.accentColor,
    secondaryColor: body.secondaryColor ?? current.secondaryColor,
    socialLinks: body.socialLinks ?? current.socialLinks,
    featuredEpisodeId: body.featuredEpisodeId ?? current.featuredEpisodeId
  };
  if (body.newPassword && body.newPassword.length >= 4) {
    next.adminPasswordHash = hashPassword(body.newPassword);
  }
  writeJson('settings.json', next);
  res.json({ ok: true });
});

app.post('/api/admin/episodes', requireAuth, (req, res) => {
  const episodes = readJson('episodes.json', []);
  const body = req.body || {};
  const episode = {
    id: uuidv4(),
    title: body.title || 'פרק חדש',
    description: body.description || '',
    category: body.category || 'כללי',
    episodeNumber: Number(body.episodeNumber) || episodes.length + 1,
    duration: body.duration || null,
    audioUrl: body.audioUrl || null,
    coverUrl: body.coverUrl || null,
    published: !!body.published,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  episodes.push(episode);
  writeJson('episodes.json', episodes);
  res.status(201).json(episode);
});

app.put('/api/admin/episodes/:id', requireAuth, (req, res) => {
  const episodes = readJson('episodes.json', []);
  const idx = episodes.findIndex(e => e.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'פרק לא נמצא' });
  const body = req.body || {};
  episodes[idx] = {
    ...episodes[idx],
    title: body.title ?? episodes[idx].title,
    description: body.description ?? episodes[idx].description,
    category: body.category ?? episodes[idx].category,
    episodeNumber: body.episodeNumber != null ? Number(body.episodeNumber) : episodes[idx].episodeNumber,
    duration: body.duration ?? episodes[idx].duration,
    audioUrl: body.audioUrl ?? episodes[idx].audioUrl,
    coverUrl: body.coverUrl ?? episodes[idx].coverUrl,
    published: body.published != null ? !!body.published : episodes[idx].published,
    updatedAt: new Date().toISOString()
  };
  writeJson('episodes.json', episodes);
  res.json(episodes[idx]);
});

app.delete('/api/admin/episodes/:id', requireAuth, (req, res) => {
  let episodes = readJson('episodes.json', []);
  const ep = episodes.find(e => e.id === req.params.id);
  if (!ep) return res.status(404).json({ error: 'פרק לא נמצא' });
  safeUnlink(ep.audioUrl);
  safeUnlink(ep.coverUrl);
  episodes = episodes.filter(e => e.id !== req.params.id);
  writeJson('episodes.json', episodes);
  res.json({ ok: true });
});

app.post('/api/admin/upload/audio', requireAuth, (req, res) => {
  uploadAudio.single('audio')(req, res, err => {
    if (err) return res.status(400).json({ error: err.message || 'שגיאה בהעלאה' });
    if (!req.file) return res.status(400).json({ error: 'לא נבחר קובץ' });
    res.json({ url: `/uploads/audio/${req.file.filename}`, filename: req.file.filename });
  });
});

app.post('/api/admin/upload/cover', requireAuth, (req, res) => {
  uploadCover.single('cover')(req, res, err => {
    if (err) return res.status(400).json({ error: err.message || 'שגיאה בהעלאה' });
    if (!req.file) return res.status(400).json({ error: 'לא נבחר קובץ' });
    res.json({ url: `/uploads/covers/${req.file.filename}`, filename: req.file.filename });
  });
});

function episodeExists(id) {
  return readJson('episodes.json', []).some(e => e.id === id && e.published);
}

function ratingSummary(episodeId, userId) {
  const ratings = readJson('ratings.json', []).filter(r => r.episodeId === episodeId);
  const avg = ratings.length
    ? Math.round((ratings.reduce((s, r) => s + r.stars, 0) / ratings.length) * 10) / 10
    : 0;
  const userRating = userId ? ratings.find(r => r.userId === userId) : null;
  return { average: avg, count: ratings.length, userStars: userRating?.stars || null };
}

// ── User Auth ──

app.post('/api/auth/register', (req, res) => {
  try {
    const user = registerMember(req.body || {});
    const token = createSession(user.id);
    res.status(201).json({ token, user: sanitizeUser(user) });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/auth/login', (req, res) => {
  try {
    const { email, password } = req.body || {};
    const user = loginMember(email, password);
    const token = createSession(user.id);
    res.json({ token, user: sanitizeUser(user) });
  } catch (err) {
    res.status(401).json({ error: err.message });
  }
});

app.post('/api/auth/guest', (req, res) => {
  try {
    const user = createGuest((req.body || {}).displayName);
    const token = createSession(user.id);
    res.status(201).json({ token, user: sanitizeUser(user) });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/auth/logout', optionalUser, (req, res) => {
  deleteSession(req.headers['x-user-token']);
  res.json({ ok: true });
});

app.get('/api/auth/me', optionalUser, (req, res) => {
  if (!req.user) return res.json({ user: null });
  res.json({ user: sanitizeUser(req.user) });
});

// ── User Habits ──

app.get('/api/users/habits', requireUser, (req, res) => {
  res.json(req.user.habits || {});
});

app.put('/api/users/habits', requireUser, (req, res) => {
  try {
    const body = req.body || {};
    const allowed = {};
    if (body.preferredSpeed != null) allowed.preferredSpeed = Number(body.preferredSpeed);
    if (body.weeklyGoalMinutes != null) allowed.weeklyGoalMinutes = Number(body.weeklyGoalMinutes);
    if (Array.isArray(body.favoriteCategories)) allowed.favoriteCategories = body.favoriteCategories.slice(0, 20);
    if (Array.isArray(body.favoriteEpisodeIds)) allowed.favoriteEpisodeIds = body.favoriteEpisodeIds.slice(0, 50);
    const user = updateUserHabits(req.userId, allowed);
    res.json(sanitizeUser(user).habits);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/users/habits/listen', requireUser, (req, res) => {
  const body = req.body || {};
  if (!body.episodeId) return res.status(400).json({ error: 'חסר מזהה פרק' });
  const habits = recordListen(req.userId, body);
  res.json(habits);
});

// ── Episode Social ──

app.get('/api/episodes/:id/social', optionalUser, (req, res) => {
  if (!episodeExists(req.params.id)) return res.status(404).json({ error: 'פרק לא נמצא' });
  const episodeId = req.params.id;
  const reviews = readJson('reviews.json', [])
    .filter(r => r.episodeId === episodeId && r.approved !== false)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const comments = readJson('comments.json', [])
    .filter(c => c.episodeId === episodeId && c.approved !== false)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  res.json({
    rating: ratingSummary(episodeId, req.userId),
    reviews,
    comments
  });
});

app.post('/api/episodes/:id/rating', requireUser, (req, res) => {
  const episodeId = req.params.id;
  if (!episodeExists(episodeId)) return res.status(404).json({ error: 'פרק לא נמצא' });
  const stars = Number((req.body || {}).stars);
  if (!stars || stars < 1 || stars > 5) return res.status(400).json({ error: 'דירוג 1–5 בלבד' });

  let ratings = readJson('ratings.json', []);
  const idx = ratings.findIndex(r => r.episodeId === episodeId && r.userId === req.userId);
  const entry = {
    id: idx >= 0 ? ratings[idx].id : uuidv4(),
    episodeId,
    userId: req.userId,
    userName: req.user.displayName,
    stars,
    createdAt: idx >= 0 ? ratings[idx].createdAt : new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  if (idx >= 0) ratings[idx] = entry;
  else ratings.push(entry);
  writeJson('ratings.json', ratings);
  res.json({ ok: true, rating: ratingSummary(episodeId, req.userId) });
});

app.post('/api/episodes/:id/reviews', requireUser, (req, res) => {
  const episodeId = req.params.id;
  if (!episodeExists(episodeId)) return res.status(404).json({ error: 'פרק לא נמצא' });
  const body = req.body || {};
  const text = (body.text || '').trim();
  if (text.length < 10) return res.status(400).json({ error: 'ביקורת – לפחות 10 תווים' });
  const stars = body.stars != null ? Number(body.stars) : null;
  if (stars != null && (stars < 1 || stars > 5)) return res.status(400).json({ error: 'דירוג 1–5' });

  const reviews = readJson('reviews.json', []);
  const review = {
    id: uuidv4(),
    episodeId,
    userId: req.userId,
    userName: req.user.displayName,
    stars: stars || null,
    text,
    approved: true,
    createdAt: new Date().toISOString()
  };
  reviews.push(review);
  writeJson('reviews.json', reviews);

  if (stars) {
    let ratings = readJson('ratings.json', []);
    const ridx = ratings.findIndex(r => r.episodeId === episodeId && r.userId === req.userId);
    const rentry = {
      id: ridx >= 0 ? ratings[ridx].id : uuidv4(),
      episodeId, userId: req.userId, userName: req.user.displayName,
      stars, createdAt: ridx >= 0 ? ratings[ridx].createdAt : new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    if (ridx >= 0) ratings[ridx] = rentry;
    else ratings.push(rentry);
    writeJson('ratings.json', ratings);
  }

  res.status(201).json(review);
});

app.post('/api/episodes/:id/comments', requireUser, (req, res) => {
  const episodeId = req.params.id;
  if (!episodeExists(episodeId)) return res.status(404).json({ error: 'פרק לא נמצא' });
  const text = ((req.body || {}).text || '').trim();
  if (text.length < 2) return res.status(400).json({ error: 'תגובה – לפחות 2 תווים' });

  const comments = readJson('comments.json', []);
  const comment = {
    id: uuidv4(),
    episodeId,
    userId: req.userId,
    userName: req.user.displayName,
    text,
    approved: true,
    createdAt: new Date().toISOString()
  };
  comments.push(comment);
  writeJson('comments.json', comments);
  res.status(201).json(comment);
});

// ── Admin Users & Social ──

app.get('/api/admin/users', requireAuth, (_req, res) => {
  const users = readJson('users.json', []).map(u => ({
    ...sanitizeUser(u),
    banned: !!u.banned,
    email: u.email
  }));
  res.json(users);
});

app.put('/api/admin/users/:id', requireAuth, (req, res) => {
  const users = readJson('users.json', []);
  const idx = users.findIndex(u => u.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'משתמש לא נמצא' });
  const body = req.body || {};
  if (body.displayName != null) users[idx].displayName = String(body.displayName).trim();
  if (body.banned != null) users[idx].banned = !!body.banned;
  if (body.habits != null) users[idx].habits = { ...users[idx].habits, ...body.habits };
  writeJson('users.json', users);
  res.json(sanitizeUser(users[idx]));
});

app.delete('/api/admin/users/:id', requireAuth, (req, res) => {
  let users = readJson('users.json', []);
  if (!users.some(u => u.id === req.params.id)) return res.status(404).json({ error: 'משתמש לא נמצא' });
  users = users.filter(u => u.id !== req.params.id);
  writeJson('users.json', users);
  for (const file of ['ratings.json', 'reviews.json', 'comments.json']) {
    const items = readJson(file, []).filter(i => i.userId !== req.params.id);
    writeJson(file, items);
  }
  res.json({ ok: true });
});

app.get('/api/admin/reviews', requireAuth, (_req, res) => {
  res.json(readJson('reviews.json', []).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)));
});

app.put('/api/admin/reviews/:id', requireAuth, (req, res) => {
  const reviews = readJson('reviews.json', []);
  const idx = reviews.findIndex(r => r.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'ביקורת לא נמצאה' });
  if (req.body.approved != null) reviews[idx].approved = !!req.body.approved;
  writeJson('reviews.json', reviews);
  res.json(reviews[idx]);
});

app.delete('/api/admin/reviews/:id', requireAuth, (req, res) => {
  let reviews = readJson('reviews.json', []);
  reviews = reviews.filter(r => r.id !== req.params.id);
  writeJson('reviews.json', reviews);
  res.json({ ok: true });
});

app.get('/api/admin/comments', requireAuth, (_req, res) => {
  res.json(readJson('comments.json', []).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)));
});

app.put('/api/admin/comments/:id', requireAuth, (req, res) => {
  const comments = readJson('comments.json', []);
  const idx = comments.findIndex(c => c.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'תגובה לא נמצאה' });
  if (req.body.approved != null) comments[idx].approved = !!req.body.approved;
  writeJson('comments.json', comments);
  res.json(comments[idx]);
});

app.delete('/api/admin/comments/:id', requireAuth, (req, res) => {
  let comments = readJson('comments.json', []);
  comments = comments.filter(c => c.id !== req.params.id);
  writeJson('comments.json', comments);
  res.json({ ok: true });
});

app.get('/api/admin/ratings', requireAuth, (_req, res) => {
  res.json(readJson('ratings.json', []).sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt)));
});

// ── Podcast topic requests ──

const REQUEST_STATUSES = ['pending', 'approved', 'in_progress', 'done', 'rejected'];

app.get('/api/requests', (_req, res) => {
  const requests = readJson('requests.json', [])
    .filter(r => r.status !== 'rejected')
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  res.json(requests.map(r => ({
    id: r.id,
    topic: r.topic,
    description: r.description,
    category: r.category,
    userName: r.userName,
    status: r.status,
    createdAt: r.createdAt
  })));
});

app.get('/api/requests/mine', requireUser, (req, res) => {
  const requests = readJson('requests.json', [])
    .filter(r => r.userId === req.userId)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  res.json(requests);
});

app.post('/api/requests', requireUser, (req, res) => {
  const body = req.body || {};
  const topic = (body.topic || '').trim();
  const description = (body.description || '').trim();
  if (topic.length < 3) return res.status(400).json({ error: 'נושא – לפחות 3 תווים' });
  if (description.length < 10) return res.status(400).json({ error: 'תיאור – לפחות 10 תווים' });

  const requests = readJson('requests.json', []);
  const request = {
    id: uuidv4(),
    userId: req.userId,
    userName: req.user.displayName,
    topic,
    description,
    category: (body.category || '').trim() || 'כללי',
    status: 'pending',
    adminNote: '',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  requests.push(request);
  writeJson('requests.json', requests);
  res.status(201).json(request);
});

app.get('/api/admin/requests', requireAuth, (_req, res) => {
  res.json(readJson('requests.json', []).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)));
});

app.put('/api/admin/requests/:id', requireAuth, (req, res) => {
  const requests = readJson('requests.json', []);
  const idx = requests.findIndex(r => r.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'בקשה לא נמצאה' });
  const body = req.body || {};
  if (body.status != null) {
    if (!REQUEST_STATUSES.includes(body.status)) {
      return res.status(400).json({ error: 'סטטוס לא תקין' });
    }
    requests[idx].status = body.status;
  }
  if (body.adminNote != null) requests[idx].adminNote = String(body.adminNote).trim();
  requests[idx].updatedAt = new Date().toISOString();
  writeJson('requests.json', requests);
  res.json(requests[idx]);
});

app.delete('/api/admin/requests/:id', requireAuth, (req, res) => {
  let requests = readJson('requests.json', []);
  requests = requests.filter(r => r.id !== req.params.id);
  writeJson('requests.json', requests);
  res.json({ ok: true });
});

app.get('/api/admin/stats', requireAuth, (_req, res) => {
  const episodes = readJson('episodes.json', []);
  const users = readJson('users.json', []);
  const requests = readJson('requests.json', []);
  res.json({
    total: episodes.length,
    published: episodes.filter(e => e.published).length,
    draft: episodes.filter(e => !e.published).length,
    categories: [...new Set(episodes.map(e => e.category).filter(Boolean))],
    members: users.filter(u => !u.isGuest).length,
    guests: users.filter(u => u.isGuest).length,
    reviews: readJson('reviews.json', []).length,
    comments: readJson('comments.json', []).length,
    ratings: readJson('ratings.json', []).length,
    requests: requests.length,
    requestsPending: requests.filter(r => r.status === 'pending').length
  });
});

app.listen(PORT, () => {
  console.log(`פוד קאס פועל על http://localhost:${PORT}`);
  console.log(`ניהול: http://localhost:${PORT}/admin.html`);
});
