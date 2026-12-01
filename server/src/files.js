const { randomUUID } = require('node:crypto');
const db = require('./db');

const platformLimit = (process.env.VERCEL ? 4 : 10) * 1024 ** 2;
const configuredLimit = Number(process.env.MAX_FILE_SIZE);
const MAX_FILE_SIZE = configuredLimit > 0 ? Math.min(configuredLimit, platformLimit) : platformLimit;

function fileKey(category, extension = '') {
  return category + '/' + randomUUID() + extension;
}

function saveFile(key, content, type, name) {
  return db.prepare(`
    INSERT INTO stored_files (key, content, content_type, filename)
    VALUES (?, ?, ?, ?)
    ON CONFLICT (key) DO UPDATE SET content = EXCLUDED.content,
      content_type = EXCLUDED.content_type, filename = EXCLUDED.filename
  `).run(key, content, type, name);
}

function loadFile(key) {
  return db.prepare('SELECT content, content_type, filename FROM stored_files WHERE key = ?').get(key);
}

function sendFile(res, file) {
  return res.attachment(file.filename)
    .type(file.content_type).set('Cache-Control', 'private, no-store')
    .set('X-Content-Type-Options', 'nosniff').send(Buffer.from(file.content));
}

module.exports = { MAX_FILE_SIZE, fileKey, saveFile, loadFile, sendFile };
