// Starts and stops the scratch OncoBoard server used to capture the guides: its own SQLite file, its own port, demo mode on.
// `node scripts/guides/serve.mjs [--fresh] [--port 3101]` keeps it running in the foreground until Ctrl+C; `--stop` stops one left running by `capture.mjs --keep-server`.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { killTree, sleep } from './cdp.mjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const WORK = path.join(ROOT, 'docs', 'guides', '.work');
export const DB_FILE = path.join(WORK, 'guides.sqlite');
const PID_FILE = path.join(WORK, 'server.pid');
export const DEFAULT_PORT = 3101;

// Node-side calls use 127.0.0.1: the server listens on IPv4 only and `localhost` may resolve to ::1 first.
export const nodeUrl = (base) => base.replace('://localhost', '://127.0.0.1');

export async function isUp(base) {
  try {
    const res = await fetch(`${nodeUrl(base)}/api/health`, { signal: AbortSignal.timeout(2500) });
    return res.ok;
  } catch { return false; }
}

/** Starts the scratch server. Resolves { started: false } when one already answers on that port. */
export async function startServer({ port = DEFAULT_PORT, fresh = true, registrationCode = '' } = {}) {
  const base = `http://localhost:${port}`;
  if (await isUp(base)) return { base, started: false, stop: async () => {} };

  fs.mkdirSync(WORK, { recursive: true });
  if (fresh) for (const suffix of ['', '-wal', '-shm']) fs.rmSync(`${DB_FILE}${suffix}`, { force: true });

  // Production and hosting settings are blanked on purpose: this server must only ever see the scratch database.
  const env = {
    ...process.env,
    NODE_ENV: 'development', PORT: String(port), DISABLE_HMR: 'true', LOCAL_SQLITE_PATH: DB_FILE,
    SQLITE_PATH: '', DB_HOST: '', DB_PORT: '', DB_USER: '', DB_PASSWORD: '', DB_NAME: '',
    ACCESS_OWNER_EMAIL: '', ACCESS_OWNER_CODE: '', ACCESS_ADMIN_ID: '', ACCESS_ROSTER_JSON: '',
    GEMINI_API_KEY: '', DEMO_MODE: '', REGISTRATION_CODE: registrationCode,
  };
  const logPath = path.join(WORK, 'server.log');
  const log = fs.openSync(logPath, 'w');
  // Same as `npm run dev` (tsx server.ts), without npm in between so the whole process can be stopped cleanly.
  const child = spawn(process.execPath, [path.join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'server.ts'], {
    cwd: ROOT, env, stdio: ['ignore', log, log], windowsHide: true,
  });
  let exited = false;
  child.on('exit', () => { exited = true; fs.rmSync(PID_FILE, { force: true }); });
  child.unref();
  fs.writeFileSync(PID_FILE, String(child.pid));
  const stop = async () => {
    killTree(child.pid);
    for (let waited = 0; !exited && waited < 5000; waited += 100) await sleep(100);
    try { fs.closeSync(log); } catch { /* closed */ }
  };

  for (let waited = 0; ; waited += 500) {
    if (exited) throw new Error(`The scratch server exited early. See ${logPath}`);
    if (await isUp(base)) break;
    if (waited > 180000) { await stop(); throw new Error(`The scratch server did not answer within 3 minutes. See ${logPath}`); }
    await sleep(500);
  }
  return { base, started: true, stop };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const args = process.argv.slice(2);
  if (args.includes('--stop')) {
    if (fs.existsSync(PID_FILE)) { killTree(Number(fs.readFileSync(PID_FILE, 'utf8'))); fs.rmSync(PID_FILE, { force: true }); console.log('Stopped the scratch server.'); }
    else console.log('No scratch server was left running.');
    process.exit(0);
  }
  const port = Number(args[args.indexOf('--port') + 1]) || DEFAULT_PORT;
  const server = await startServer({ port, fresh: args.includes('--fresh') });
  console.log(server.started ? `Scratch server on ${server.base} (database ${path.relative(ROOT, DB_FILE)}). Ctrl+C stops it.` : `A server already answers on ${server.base}.`);
  if (server.started) {
    const quit = async () => { await server.stop(); process.exit(0); };
    process.on('SIGINT', quit);
    process.on('SIGTERM', quit);
    setInterval(() => {}, 1 << 30); // the server child is unref'd, so keep this process alive until Ctrl+C
  }
}
