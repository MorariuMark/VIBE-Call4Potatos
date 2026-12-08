import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const dataDir = path.join(root, 'data');

for (const file of ['e2e-test.db', 'e2e-test.db-wal', 'e2e-test.db-shm']) {
  const full = path.join(dataDir, file);
  if (fs.existsSync(full)) {
    fs.rmSync(full, { force: true });
  }
}

const env = {
  ...process.env,
  PLAYWRIGHT_BROWSERS_PATH: '0',
};

const sharedBuild = spawnSync('npm run build:shared', {
  cwd: root,
  env,
  stdio: 'inherit',
  shell: true,
});
if (sharedBuild.status !== 0) {
  process.exit(sharedBuild.status ?? 1);
}

const extraArgs = process.argv.slice(2).join(' ');
const cmd = extraArgs ? `npx playwright test ${extraArgs}` : 'npx playwright test';
const result = spawnSync(cmd, {
  cwd: root,
  env,
  stdio: 'inherit',
  shell: true,
});
process.exit(result.status ?? 1);
