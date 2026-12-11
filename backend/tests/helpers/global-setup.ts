import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { loadTestEnv } from './test-env';

/**
 * Windows cannot spawn executables whose full path exceeds 260 characters.
 * When the project sits in a very deep folder, point Prisma at the 8.3 short
 * path of its schema engine instead. No-op everywhere else.
 */
function ensureSchemaEngineReachable(cwd: string, env: NodeJS.ProcessEnv) {
  if (process.platform !== 'win32' || env.PRISMA_SCHEMA_ENGINE_BINARY) return;
  const engine = path.join(cwd, 'node_modules', '@prisma', 'engines', 'schema-engine-windows.exe');
  if (engine.length < 250 || !fs.existsSync(engine)) return;
  const short = execSync(`cmd /c for %A in ("${engine}") do @echo %~sA`, { encoding: 'utf8' }).trim();
  if (short) env.PRISMA_SCHEMA_ENGINE_BINARY = short;
}

/** Apply migrations and load the demo seed into the TEST database once per run. */
export default function globalSetup() {
  const env = loadTestEnv();
  const cwd = path.resolve(__dirname, '../..');
  ensureSchemaEngineReachable(cwd, env);
  execSync('npx prisma migrate deploy', { cwd, env, stdio: 'pipe' });
  execSync('npx prisma db seed', { cwd, env, stdio: 'pipe' });
}
