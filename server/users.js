const { v4: uuidv4 } = require('uuid');
const { readJson, writeJson } = require('./storage');
const { hashPassword } = require('./bootstrap');

/** @type {Map<string, { userId: string, createdAt: number }>} */
const userSessions = new Map();
const SESSION_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

function defaultHabits() {
  return {
    favoriteEpisodeIds: [],
    listeningHistory: [],
    preferredSpeed: 1,
    weeklyGoalMinutes: 60,
    favoriteCategories: [],
    totalListenMinutes: 0
  };
}

function sanitizeUser(user) {
  return {
    id: user.id,
    email: user.email || null,
    displayName: user.displayName,
    isGuest: !!user.isGuest,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
    habits: user.habits || defaultHabits()
  };
}

function findUserById(id) {
  return readJson('users.json', []).find(u => u.id === id) || null;
}

function findUserByEmail(email) {
  const norm = (email || '').trim().toLowerCase();
  return readJson('users.json', []).find(u => !u.isGuest && u.email === norm) || null;
}

function saveUsers(users) {
  writeJson('users.json', users);
}

function cleanUserSessions() {
  const now = Date.now();
  for (const [tok, s] of userSessions) {
    if (now - s.createdAt > SESSION_MS) userSessions.delete(tok);
  }
}

function createSession(userId) {
  cleanUserSessions();
  const token = uuidv4();
  userSessions.set(token, { userId, createdAt: Date.now() });
  return token;
}

function getUserSession(token) {
  if (!token) return null;
  cleanUserSessions();
  return userSessions.get(token) || null;
}

function deleteSession(token) {
  if (token) userSessions.delete(token);
}

function optionalUser(req, _res, next) {
  const token = req.headers['x-user-token'];
  const session = getUserSession(token);
  req.userId = session?.userId || null;
  req.user = session ? findUserById(session.userId) : null;
  next();
}

function requireUser(req, res, next) {
  const token = req.headers['x-user-token'];
  const session = getUserSession(token);
  if (!session) return res.status(401).json({ error: 'נדרשת התחברות – הירשם, התחבר או היכנס כאורח' });
  const user = findUserById(session.userId);
  if (!user || user.banned) return res.status(401).json({ error: 'חשבון לא פעיל' });
  req.userId = user.id;
  req.user = user;
  next();
}

function registerMember({ email, password, displayName }) {
  const normEmail = (email || '').trim().toLowerCase();
  const name = (displayName || '').trim();
  if (!normEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normEmail)) {
    throw new Error('כתובת אימייל לא תקינה');
  }
  if (!password || password.length < 6) throw new Error('סיסמה – לפחות 6 תווים');
  if (!name || name.length < 2) throw new Error('שם תצוגה – לפחות 2 תווים');
  if (findUserByEmail(normEmail)) throw new Error('אימייל כבר רשום');

  const users = readJson('users.json', []);
  const user = {
    id: uuidv4(),
    email: normEmail,
    passwordHash: hashPassword(password),
    displayName: name,
    isGuest: false,
    banned: false,
    createdAt: new Date().toISOString(),
    lastLoginAt: new Date().toISOString(),
    habits: defaultHabits()
  };
  users.push(user);
  saveUsers(users);
  return user;
}

function loginMember(email, password) {
  const user = findUserByEmail(email);
  if (!user || user.passwordHash !== hashPassword(password || '')) {
    throw new Error('אימייל או סיסמה שגויים');
  }
  if (user.banned) throw new Error('חשבון חסום');
  const users = readJson('users.json', []);
  const idx = users.findIndex(u => u.id === user.id);
  users[idx].lastLoginAt = new Date().toISOString();
  saveUsers(users);
  return users[idx];
}

function createGuest(displayName) {
  const name = (displayName || '').trim() || `אורח_${Math.floor(1000 + Math.random() * 9000)}`;
  if (name.length < 2) throw new Error('שם – לפחות 2 תווים');

  const users = readJson('users.json', []);
  const user = {
    id: uuidv4(),
    email: null,
    passwordHash: null,
    displayName: name,
    isGuest: true,
    banned: false,
    createdAt: new Date().toISOString(),
    lastLoginAt: new Date().toISOString(),
    habits: defaultHabits()
  };
  users.push(user);
  saveUsers(users);
  return user;
}

function updateUserHabits(userId, patch) {
  const users = readJson('users.json', []);
  const idx = users.findIndex(u => u.id === userId);
  if (idx === -1) throw new Error('משתמש לא נמצא');
  const habits = { ...defaultHabits(), ...users[idx].habits, ...patch };
  if (habits.listeningHistory.length > 100) {
    habits.listeningHistory = habits.listeningHistory.slice(-100);
  }
  users[idx].habits = habits;
  users[idx].updatedAt = new Date().toISOString();
  saveUsers(users);
  return users[idx];
}

function recordListen(userId, { episodeId, episodeTitle, progressSeconds, durationSeconds }) {
  const users = readJson('users.json', []);
  const idx = users.findIndex(u => u.id === userId);
  if (idx === -1) return null;
  const habits = { ...defaultHabits(), ...users[idx].habits };
  const entry = {
    episodeId,
    episodeTitle: episodeTitle || '',
    listenedAt: new Date().toISOString(),
    progressSeconds: Math.round(progressSeconds || 0),
    completed: durationSeconds > 0 && progressSeconds >= durationSeconds * 0.9
  };
  habits.listeningHistory = [entry, ...habits.listeningHistory.filter(h => h.episodeId !== episodeId)].slice(0, 100);
  if (progressSeconds > 0) {
    habits.totalListenMinutes = (habits.totalListenMinutes || 0) + Math.round(progressSeconds / 60);
  }
  users[idx].habits = habits;
  saveUsers(users);
  return habits;
}

module.exports = {
  userSessions,
  defaultHabits,
  sanitizeUser,
  findUserById,
  createSession,
  deleteSession,
  optionalUser,
  requireUser,
  registerMember,
  loginMember,
  createGuest,
  updateUserHabits,
  recordListen
};
