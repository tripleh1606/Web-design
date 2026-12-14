const fs = require('node:fs');
const { randomBytes } = require('node:crypto');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { databaseProvider } = require('../api/src/database');
const root = path.resolve(__dirname, '..');
for (const folder of ['api', 'web']) {
  const target = path.join(root, folder, '.env');
  if (fs.existsSync(target)) continue;
  let content = fs.readFileSync(`${target}.example`, 'utf8');
  if (folder === 'api') {
    content = content.replace('JWT_ACCESS_SECRET=""', `JWT_ACCESS_SECRET="${randomBytes(32).toString('base64url')}"`);
  }
  fs.writeFileSync(target, content, { flag: 'wx', mode: 0o600 });
}
require('dotenv').config({ path: path.join(root, 'api', '.env') });
const postgres = databaseProvider(process.env.DATABASE_URL) === 'postgresql';
const initialize = !postgres || process.argv.includes('--init-postgres');
if (!initialize) console.log('PostgreSQL: chỉ tạo Prisma Client, giữ nguyên schema và dữ liệu hiện có.');
for (const action of initialize ? ['generate', 'push', 'seed'] : ['generate']) {
  const result = spawnSync(process.execPath, [path.join(__dirname, 'database.js'), action], {
    cwd: path.join(root, 'api'), stdio: 'inherit'
  });
  if (result.status !== 0) process.exit(result.status || 1);
}
