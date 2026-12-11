// Small Chrome DevTools Protocol printer for the PDF guides: HTML file -> PDF (and PNG for the chart).
// No dependencies: Node 24 global WebSocket + fetch, and the Chrome or Edge already on the machine.
//   node scripts/guides/print.mjs <in.html> <out.pdf|out.png> [--w 1587 --h 1123 --scale 2]
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, statSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const BROWSERS = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\EdgeCore\\160.0.4443.8\\msedge.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
];
const FONT_FAMILIES = ['Bricolage Grotesque', 'Public Sans', 'JetBrains Mono'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function findBrowser() {
  const found = BROWSERS.find((p) => existsSync(p));
  if (!found) throw new Error('No Chrome or Edge found. Looked in: ' + BROWSERS.join(', '));
  return found;
}

/** Start a headless browser once and reuse it for several files. Always call close(). */
export async function launch() {
  const exe = findBrowser();
  const dir = mkdtempSync(join(tmpdir(), 'ob-guides-'));
  // Port 0 = the browser picks a free port and writes it to DevToolsActivePort (never 3000/3100/3101).
  const child = spawn(exe, [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--no-first-run',
    '--no-default-browser-check', '--disable-gpu', '--hide-scrollbars', '--force-color-profile=srgb',
    '--font-render-hinting=none', 'about:blank',
  ], { stdio: 'ignore', windowsHide: true });

  const portFile = join(dir, 'DevToolsActivePort');
  for (let i = 0; i < 150 && !existsSync(portFile); i++) await sleep(100);
  if (!existsSync(portFile)) { child.kill(); throw new Error('Browser did not start (no DevToolsActivePort).'); }
  const [port, path] = readFileSync(portFile, 'utf8').trim().split(/\r?\n/);

  const ws = new WebSocket(`ws://127.0.0.1:${port}${path}`);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('DevTools socket failed')); });
  let id = 0;
  let shrinkPage;
  const pending = new Map();
  const listeners = new Set();
  ws.onmessage = (ev) => {
    const msg = JSON.parse(typeof ev.data === 'string' ? ev.data : Buffer.from(ev.data).toString());
    if (msg.id && pending.has(msg.id)) {
      const { res, rej } = pending.get(msg.id); pending.delete(msg.id);
      msg.error ? rej(new Error(`${msg.error.message} (${msg.error.code})`)) : res(msg.result);
    } else if (msg.method) listeners.forEach((fn) => fn(msg));
  };
  const send = (method, params = {}, sessionId) => new Promise((res, rej) => {
    const n = ++id; pending.set(n, { res, rej });
    ws.send(JSON.stringify({ id: n, method, params, ...(sessionId ? { sessionId } : {}) }));
  });

  async function openPage(htmlPath, { width = 1280, height = 900, scale = 1, fonts = 'require' } = {}) {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const cmd = (m, p) => send(m, p, sessionId);
    await cmd('Page.enable');
    await cmd('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });
    const loaded = new Promise((res) => {
      const fn = (m) => { if (m.sessionId === sessionId && m.method === 'Page.loadEventFired') { listeners.delete(fn); res(); } };
      listeners.add(fn);
    });
    await cmd('Page.navigate', { url: pathToFileURL(resolve(htmlPath)).href });
    let timer;
    await Promise.race([loaded, new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('Page load timed out: ' + htmlPath)), 60000); })]);
    clearTimeout(timer);
    const { result, exceptionDetails } = await cmd('Runtime.evaluate', {
      awaitPromise: true, returnByValue: true,
      expression: `(async () => {
        const faces = [...document.fonts];
        await Promise.all(faces.map((f) => f.load().catch(() => null)));
        await document.fonts.ready;
        await Promise.all([...document.images].map((i) => i.decode().catch(() => null)));
        const loadedFamilies = new Set(faces.filter((f) => f.status === 'loaded').map((f) => f.family.replace(/["']/g, '')));
        return { loaded: [...loadedFamilies], broken: faces.filter((f) => f.status === 'error').map((f) => f.family),
                 images: [...document.images].filter((i) => !i.naturalWidth).map((i) => i.getAttribute('src')) };
      })()`,
    });
    if (exceptionDetails) throw new Error('Page script failed: ' + (exceptionDetails.exception?.description ?? exceptionDetails.text));
    const info = result.value;
    const missing = FONT_FAMILIES.filter((f) => !info.loaded.includes(f));
    if (missing.length && fonts === 'require') {
      throw new Error(`Fonts did not load (${missing.join(', ')}). Check the network; a fallback face would be used. Loaded: ${info.loaded.join(', ') || 'none'}`);
    }
    return { cmd, targetId, info, async close() { await send('Target.closeTarget', { targetId }).catch(() => {}); } };
  }

  return {
    exe,
    /** Print a file to PDF. Returns { bytes, pages, images }. */
    async pdf(htmlPath, pdfPath, { tagged = true, outline = true, ...opts } = {}) {
      const page = await openPage(htmlPath, { width: 794, height: 1123, ...opts });
      try {
        const out = await page.cmd('Page.printToPDF', {
          printBackground: true, preferCSSPageSize: true, displayHeaderFooter: false,
          generateDocumentOutline: outline, generateTaggedPDF: tagged, transferMode: 'ReturnAsStream',
        });
        const chunks = [];
        for (;;) {
          const r = await page.cmd('IO.read', { handle: out.stream, size: 1 << 20 });
          chunks.push(Buffer.from(r.data, r.base64Encoded ? 'base64' : 'utf8'));
          if (r.eof) break;
        }
        await page.cmd('IO.close', { handle: out.stream });
        const buf = Buffer.concat(chunks);
        mkdirSync(dirname(resolve(pdfPath)), { recursive: true });
        writeFileSync(pdfPath, buf);
        const pages = (buf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length;
        return { bytes: buf.length, pages, brokenImages: page.info.images };
      } finally { await page.close(); }
    },
    /** Screenshot the element matching `selector` (default the whole page), or just the viewport with viewportOnly. */
    async png(htmlPath, pngPath, { width = 1587, height = 1123, scale = 2, selector = 'body', viewportOnly = false, format = 'png', quality = 80, ...opts } = {}) {
      const page = await openPage(htmlPath, { width, height, scale, ...opts });
      try {
        let params = { format, ...(format === 'jpeg' ? { quality } : {}) };
        if (!viewportOnly) {
          const { result } = await page.cmd('Runtime.evaluate', {
            returnByValue: true,
            expression: `(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.x + scrollX, y: r.y + scrollY, width: r.width, height: r.height }; })()`,
          });
          params = { ...params, clip: { ...result.value, scale: 1 }, captureBeyondViewport: true };
        }
        const shot = await page.cmd('Page.captureScreenshot', params);
        const buf = Buffer.from(shot.data, 'base64');
        mkdirSync(dirname(resolve(pngPath)), { recursive: true });
        writeFileSync(pngPath, buf);
        return { bytes: buf.length, brokenImages: page.info.images };
      } finally { await page.close(); }
    },
    /** Re-encode an image at a smaller width as JPEG (keeps the guide PDFs small). Skips files that are already small enough. */
    async shrink(inFile, outFile, { width = 1440, quality = 0.76 } = {}) {
      if (!shrinkPage) {
        const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
        const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
        shrinkPage = (m, p) => send(m, p, sessionId);
      }
      const mime = /\.png$/i.test(inFile) ? 'image/png' : 'image/jpeg';
      const b64 = readFileSync(inFile).toString('base64');
      const { result, exceptionDetails } = await shrinkPage('Runtime.evaluate', {
        awaitPromise: true, returnByValue: true,
        expression: `(async () => { const img = new Image(); img.src = 'data:${mime};base64,${b64}'; await img.decode();
          const w = Math.min(${width}, img.naturalWidth), h = Math.round(img.naturalHeight * w / img.naturalWidth);
          const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d');
          x.imageSmoothingQuality = 'high'; x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(img, 0, 0, w, h);
          return c.toDataURL('image/jpeg', ${quality}).split(',')[1]; })()`,
      });
      if (exceptionDetails) throw new Error(`Could not shrink ${inFile}: ${exceptionDetails.exception?.description ?? exceptionDetails.text}`);
      mkdirSync(dirname(resolve(outFile)), { recursive: true });
      writeFileSync(outFile, Buffer.from(result.value, 'base64'));
    },
    /** Evaluate an expression in a loaded page (used by layout checks). */
    async inspect(htmlPath, expression, opts = {}) {
      const page = await openPage(htmlPath, opts);
      try {
        const { result } = await page.cmd('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
        return result.value;
      } finally { await page.close(); }
    },
    async close() {
      try { ws.close(); } catch { /* already closed */ }
      child.kill();
      await sleep(300);
      try { rmSync(dir, { recursive: true, force: true }); } catch { /* temp profile still locked; the OS cleans it */ }
    },
  };
}

// CLI: node scripts/guides/print.mjs in.html out.pdf|out.png [--w N --h N --scale N]
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [input, output, ...rest] = process.argv.slice(2);
  if (!input || !output) { console.error('usage: node scripts/guides/print.mjs <in.html> <out.pdf|out.png> [--w N --h N --scale N]'); process.exit(2); }
  const flag = (name, d) => { const i = rest.indexOf(name); return i >= 0 ? Number(rest[i + 1]) : d; };
  const browser = await launch();
  try {
    const r = output.toLowerCase().endsWith('.png')
      ? await browser.png(input, output, { width: flag('--w', 1587), height: flag('--h', 1123), scale: flag('--scale', 2) })
      : await browser.pdf(input, output);
    console.log(`${output}: ${(statSync(output).size / 1024).toFixed(0)} KB`, r.pages ? `${r.pages} pages` : '');
  } finally { await browser.close(); }
}
