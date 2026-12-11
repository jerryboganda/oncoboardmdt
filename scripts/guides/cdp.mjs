// Tiny dependency-free Chrome DevTools Protocol client for the guide capture scripts (Node 22+: global WebSocket and fetch).
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const BROWSERS = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\EdgeCore\\160.0.4443.8\\msedge.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
];

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Kills a process and everything it started (Windows keeps orphaned children otherwise). */
export function killTree(pid) {
  if (!pid) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });
  else { try { process.kill(pid, 'SIGKILL'); } catch { /* already gone */ } }
}

/** Starts a headless browser with a fresh profile and returns a connected page. Always call page.close(). */
export async function launch({ width = 1440, height = 900, scale = 1.5, reducedMotion = true } = {}) {
  const exe = process.env.GUIDE_BROWSER || BROWSERS.find((candidate) => fs.existsSync(candidate));
  if (!exe) throw new Error('No Chrome or Edge found. Set GUIDE_BROWSER to the browser executable.');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'oncoboard-guides-'));
  const child = spawn(exe, [
    '--headless=new', '--hide-scrollbars', '--disable-gpu', '--remote-debugging-port=0', '--remote-allow-origins=*',
    `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--mute-audio',
    `--window-size=${width},${height}`, 'about:blank',
  ], { stdio: 'ignore', windowsHide: true });

  let closed = false;
  const cleanup = () => {
    if (closed) return;
    closed = true;
    killTree(child.pid);
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try { fs.rmSync(profile, { recursive: true, force: true }); return; } catch { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 300); }
    }
  };

  try {
    // Port 0 lets the browser pick a free port and report it here.
    let port = 0;
    for (let waited = 0; !port; waited += 200) {
      if (waited > 20000) throw new Error('The browser did not start a debugging port within 20 s.');
      try { port = Number(fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]); } catch { await sleep(200); }
    }
    let wsUrl = '';
    for (let waited = 0; !wsUrl; waited += 200) {
      if (waited > 20000) throw new Error('The browser did not open a page target within 20 s.');
      try {
        const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
        wsUrl = targets.find((target) => target.type === 'page')?.webSocketDebuggerUrl ?? '';
      } catch { /* not ready */ }
      if (!wsUrl) await sleep(200);
    }
    const page = await connect(wsUrl, cleanup);
    await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });
    if (reducedMotion) await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    return page;
  } catch (err) {
    cleanup();
    throw err;
  }
}

const connect = async (url, cleanup) => {
  const ws = new WebSocket(url);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', () => reject(new Error('Could not connect to the browser debugging socket.')), { once: true });
  });

  let nextId = 0;
  const pending = new Map();
  const handlers = new Map();
  ws.addEventListener('message', (event) => {
    const message = JSON.parse(String(event.data));
    if (message.id !== undefined) {
      const entry = pending.get(message.id);
      pending.delete(message.id);
      if (!entry) return;
      if (message.error) entry.reject(new Error(`${entry.method}: ${message.error.message}`));
      else entry.resolve(message.result);
    } else {
      for (const handler of handlers.get(message.method) ?? []) handler(message.params);
    }
  });
  ws.addEventListener('close', () => {
    for (const entry of pending.values()) entry.reject(new Error('The browser closed the connection.'));
    pending.clear();
  });

  const send = (method, params = {}) => new Promise((resolve, reject) => {
    nextId += 1;
    pending.set(nextId, { resolve, reject, method });
    ws.send(JSON.stringify({ id: nextId, method, params }));
  });
  const on = (method, handler) => {
    handlers.set(method, [...(handlers.get(method) ?? []), handler]);
  };

  // Console and page errors, tagged with whatever the caller says it was doing (page.context).
  const state = { context: '', errors: [], apiInflight: 0, lastApi: Date.now() };
  const note = (kind, text) => state.errors.push({ at: state.context, kind, text: String(text).slice(0, 300) });
  on('Runtime.exceptionThrown', (p) => note('exception', p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text));
  on('Runtime.consoleAPICalled', (p) => { if (p.type === 'error') note('console', p.args.map((arg) => arg.value ?? arg.description ?? '').join(' ')); });
  on('Log.entryAdded', (p) => { if (p.entry.level === 'error') note('log', `${p.entry.text}${p.entry.url ? ` (${p.entry.url.replace(/^https?:\/\/[^/]+/, '')})` : ''}`); });
  // In-flight /api calls, so a caller can wait for the app to finish loading its data.
  const apiIds = new Set();
  on('Network.requestWillBeSent', (p) => { if (p.request.url.includes('/api/')) { apiIds.add(p.requestId); state.apiInflight = apiIds.size; state.lastApi = Date.now(); } });
  const done = (p) => { if (apiIds.delete(p.requestId)) { state.apiInflight = apiIds.size; state.lastApi = Date.now(); } };
  on('Network.loadingFinished', done);
  on('Network.loadingFailed', done);
  await Promise.all(['Page', 'Runtime', 'Log', 'Network'].map((domain) => send(`${domain}.enable`)));

  const evaluate = async (fn, ...args) => {
    // A DOM node cannot be returned by value, so a callback that returns one (as a "found it" check) answers true instead.
    const expression = typeof fn === 'function'
      ? `Promise.resolve((${fn})(${args.map((arg) => JSON.stringify(arg ?? null)).join(',')})).then((v) => (v instanceof Node ? true : v))`
      : String(fn);
    const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  };

  const page = {
    send, on, evaluate,
    get errors() { return state.errors; },
    set context(value) { state.context = value; },

    async navigate(url) {
      const loaded = new Promise((resolve) => on('Page.loadEventFired', resolve));
      const { errorText } = await send('Page.navigate', { url });
      if (errorText) throw new Error(`Navigation to ${url} failed: ${errorText}`);
      await Promise.race([loaded, sleep(60000)]);
    },

    /** Polls until fn (a function or an expression string) returns something truthy, and returns it. */
    async waitFor(fn, { timeout = 15000, interval = 150, label = '', args = [] } = {}) {
      const started = Date.now();
      for (;;) {
        const value = await evaluate(fn, ...args).catch(() => null);
        if (value) return value;
        if (Date.now() - started > timeout) throw new Error(`Timed out after ${timeout} ms waiting for ${label || String(fn).slice(0, 80)}`);
        await sleep(interval);
      }
    },

    /** Waits for a visible element (optionally containing text) and clicks it. */
    async click(selector, { text = '', timeout = 15000 } = {}) {
      const find = (sel, needle) => {
        const el = [...document.querySelectorAll(sel)].find((item) => item.getClientRects().length && (!needle || (item.textContent ?? '').toLowerCase().includes(needle.toLowerCase())));
        if (el) el.click();
        return Boolean(el);
      };
      await page.waitFor(find, { timeout, label: `${selector}${text ? ` "${text}"` : ''} to click`, args: [selector, text] });
    },

    /** Focuses a field and types into it as a user would (works with React inputs). */
    async type(selector, text) {
      await page.waitFor((sel) => { const el = document.querySelector(sel); if (el) el.focus(); return Boolean(el); }, { label: selector, args: [selector] });
      await send('Input.insertText', { text });
    },

    async screenshot({ quality = 72 } = {}) {
      const { data } = await send('Page.captureScreenshot', { format: 'jpeg', quality, fromSurface: true });
      return Buffer.from(data, 'base64');
    },

    addScriptToEvaluateOnNewDocument: (source) => send('Page.addScriptToEvaluateOnNewDocument', { source }),

    /** Answers matching requests with a fixed JSON body (for example the sign-in options) without touching the server. */
    async mockJson(urlPattern, body) {
      on('Fetch.requestPaused', (p) => {
        void send('Fetch.fulfillRequest', {
          requestId: p.requestId, responseCode: 200,
          responseHeaders: [{ name: 'Content-Type', value: 'application/json' }, { name: 'Cache-Control', value: 'no-store' }],
          body: Buffer.from(JSON.stringify(body)).toString('base64'),
        });
      });
      await send('Fetch.enable', { patterns: [{ urlPattern, requestStage: 'Request' }] });
    },

    /** Rewrites the clinician id in demo sign-in requests, so the app boots straight into another clinician. */
    async rewriteDemoSession(clinicianId) {
      on('Fetch.requestPaused', (p) => {
        void send('Fetch.continueRequest', { requestId: p.requestId, postData: Buffer.from(JSON.stringify({ clinicianId })).toString('base64') });
      });
      await send('Fetch.enable', { patterns: [{ urlPattern: '*/api/auth/demo-session*', requestStage: 'Request' }] });
    },

    /** Waits until the app has made no /api request for quietMs. The client spaces its calls 1.5 s apart, so use more than that. */
    async waitApiQuiet({ quietMs = 3500, timeout = 90000 } = {}) {
      const started = Date.now();
      while (state.apiInflight > 0 || Date.now() - state.lastApi < quietMs) {
        if (Date.now() - started > timeout) throw new Error('The app kept calling the API; gave up waiting for it to settle.');
        await sleep(200);
      }
    },

    close() {
      try { ws.close(); } catch { /* already closed */ }
      cleanup();
    },
  };
  return page;
};
