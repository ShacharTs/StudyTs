// Turns DATABASE_URL into an absolute `file:` URL. Prisma 6 resolved a relative path against the schema folder;
// the Prisma 7 driver adapter and CLI resolve it against the working folder, so it is made absolute here.
const path = require('path');

function resolveDatabaseUrl(url, baseDir = __dirname) {
  const value = url || 'file:./studyts.db';
  if (!value.startsWith('file:') || value.startsWith('file://')) return value;
  const file = value.slice('file:'.length);
  if (path.isAbsolute(file) || /^[A-Za-z]:[\\/]/.test(file)) return value;
  return `file:${path.resolve(baseDir, file).split(path.sep).join('/')}`;
}

module.exports = { resolveDatabaseUrl };
