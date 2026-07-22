const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { readJson, writeJson } = require('./storage');

const PUBLIC = path.join(__dirname, '..', 'public');
const UPLOADS = path.join(PUBLIC, 'uploads');

function hashPassword(password) {
  return crypto.createHash('sha256').update(password).digest('hex');
}

function bootstrap() {
  for (const sub of ['audio', 'covers']) {
    const dir = path.join(UPLOADS, sub);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  }

  const adminHash = hashPassword(process.env.ADMIN_PASSWORD || 'admin123');
  const settings = readJson('settings.json', null);
  if (!settings) {
    writeJson('settings.json', {
      appName: 'פוד קאס',
      tagline: 'הפודקאסטים שלך – בטכנולוגיה של מחר',
      adminPasswordHash: adminHash,
      accentColor: '#00f0ff',
      secondaryColor: '#a855f7',
      socialLinks: { website: '', spotify: '', youtube: '' },
      featuredEpisodeId: null
    });
  } else if (process.env.ADMIN_PASSWORD) {
    settings.adminPasswordHash = adminHash;
    writeJson('settings.json', settings);
  }

  const episodes = readJson('episodes.json', null);
  if (!episodes) {
    writeJson('episodes.json', []);
  }

  for (const file of ['users.json', 'ratings.json', 'reviews.json', 'comments.json', 'requests.json']) {
    if (!readJson(file, null)) writeJson(file, []);
  }
}

module.exports = { bootstrap, hashPassword };
