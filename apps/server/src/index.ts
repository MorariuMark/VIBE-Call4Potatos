import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { buildServer } from './app.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../..');
dotenv.config({ path: path.resolve(repoRoot, '.env.local') });

const port = Number(process.env.SERVER_PORT ?? 3001);
const host = '127.0.0.1';
const dbPathRaw = process.env.DB_PATH ?? './data/valleyyield.db';
const dbPath = path.isAbsolute(dbPathRaw) ? dbPathRaw : path.resolve(repoRoot, dbPathRaw);
const devToolsEnabled =
  process.env.NODE_ENV === 'development' && process.env.DEV_TOOLS === 'true';

const app = await buildServer({ dbPath, devToolsEnabled, logger: true });

try {
  await app.listen({ port, host });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
