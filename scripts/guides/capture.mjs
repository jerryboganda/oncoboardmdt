// Drives the real app and the real guided tours in a headless browser and saves a screenshot of every tour step.
//   node scripts/guides/capture.mjs <persona|personas|scenes|all> [--tour <id>] [--base http://localhost:3101] [--keep-server]
// Output (docs/guides/.work/shots): <persona>/<tourId>/<stepId>.jpg, <persona>/manifest.json, scenes/<scene>.jpg, scenes/manifest.json, and ../coverage.md.
import fs from 'node:fs';
import path from 'node:path';
import { launch, sleep } from './cdp.mjs';
import { CAST_FILE, runFixture } from './fixture.mjs';
import { DEFAULT_PORT, WORK, nodeUrl, startServer } from './serve.mjs';

const SHOTS = path.join(WORK, 'shots');
const VIEWPORT = { w: 1440, h: 900 };
const PERSONAS = ['med-onc', 'surg-onc', 'rad-onc', 'radiology', 'pathology', 'coordinator', 'chair', 'admin'];
const ROSTOVA = 'clin-med-01';
const rel = (...parts) => parts.join('/');
const read = (file, fallback) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; } };

// ---- small page-side helpers (serialised into the browser by page.evaluate / page.waitFor) ----

// Each of these is serialised into the page on its own, so none may use anything from this file.
const cardState = () => {
  const card = document.querySelector('[data-tour-card]');
  return card ? { tourId: card.dataset.tourId, stepId: card.dataset.stepId, status: card.dataset.status } : null;
};
const cardLoaded = () => {
  const card = document.querySelector('[data-tour-card]');
  return card && card.dataset.status !== 'loading' ? { tourId: card.dataset.tourId, stepId: card.dataset.stepId, status: card.dataset.status } : null;
};
const cardMoved = (was) => { const card = document.querySelector('[data-tour-card]'); return !card || card.dataset.stepId !== was; };
const accountHas = (name) => (document.querySelector('[data-tour="account"]')?.textContent ?? '').includes(name);
const rectOf = (selector, closest) => {
  let el = document.querySelector(selector);
  if (el && closest) el = el.closest(closest);
  const box = el?.getBoundingClientRect();
  return box ? { x: Math.round(box.x * 10) / 10, y: Math.round(box.y * 10) / 10, w: Math.round(box.width * 10) / 10, h: Math.round(box.height * 10) / 10 } : null;
};
const toastsGone = () => document.querySelectorAll('[data-testid="clinical-toast"]').length === 0;
const hubOpen = () => Boolean(document.querySelector('[role="dialog"][aria-labelledby="tour-hub-title"]'));

/** True once the frame, the card and the dialogs have stopped moving and no toast is on screen. */
const settled = async (frameSelector) => {
  const snapshot = () => {
    const frame = document.querySelector(frameSelector);
    const box = frame?.getBoundingClientRect();
    const card = document.querySelector('[data-tour-card]');
    return JSON.stringify([box && [box.x, box.y, box.width, box.height], card && getComputedStyle(card).opacity,
      document.querySelectorAll('[role="dialog"][aria-modal="true"]').length, document.querySelectorAll('[data-testid="clinical-toast"]').length,
      Math.round(window.scrollY)]);
  };
  let last = snapshot();
  for (let i = 0; i < 40; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 150));
    const now = snapshot();
    const parts = JSON.parse(now);
    if (now === last && parts[3] === 0 && (parts[1] === null || parts[1] === '1')) return true;
    last = now;
  }
  return false;
};

const frameRect = () => {
  const box = document.querySelector('[data-tour-frame]')?.getBoundingClientRect();
  return box ? { x: Math.round(box.x * 10) / 10, y: Math.round(box.y * 10) / 10, w: Math.round(box.width * 10) / 10, h: Math.round(box.height * 10) / 10 } : null;
};
const setLayer = (visible) => { const layer = document.querySelector('[data-tour-layer]'); if (layer) layer.style.visibility = visible ? '' : 'hidden'; };

// ---- shared browser steps ----

const seedScript = (ids) => `(() => { try { for (const id of ${JSON.stringify(ids)}) {
  const key = 'oncoboard-tour:v1:' + id; if (!localStorage.getItem(key)) localStorage.setItem(key, '{"offered":true,"done":[]}'); } } catch {} })();`;

async function lightTheme(page) {
  await page.click('button[aria-label="Switch to Clinical Light Mode"]');
  await page.waitFor(() => !document.documentElement.classList.contains('dark'), { label: 'Clinical Light theme' });
  await page.waitFor(toastsGone, { timeout: 20000, label: 'theme toast to leave' });
}

async function demoSession(base, id) {
  const res = await fetch(`${nodeUrl(base)}/api/auth/demo-session`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clinicianId: id }) });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`Demo sign-in for ${id} answered ${res.status}: ${data?.error ?? 'no detail'}`);
  return data.clinician;
}

/** The demo server signs in as Dr. Rostova on load; switch to the persona through the account dialog, like a user would. */
async function becomePersona(page, base, clinician) {
  await page.navigate(`${base}/app/`);
  // The first load of a cold dev server compiles the app, so this wait is long.
  await page.waitFor(accountHas, { timeout: 240000, label: 'the demo sign-in', args: ['Rostova'] });
  await page.waitApiQuiet();
  try {
    await page.click('[data-tour="account"]');
    await page.click('[role="dialog"][aria-modal="true"] button', { text: clinician.fullName, timeout: 20000 });
    await page.waitFor(accountHas, { timeout: 30000, label: `the switch to ${clinician.fullName}`, args: [clinician.fullName] });
  } catch (err) {
    console.warn(`  switching through the dialog failed (${err.message}); signing in as the persona directly instead`);
    await page.rewriteDemoSession(clinician.id);
    await page.navigate(`${base}/app/`);
    await page.waitFor(accountHas, { timeout: 240000, label: `the direct sign-in as ${clinician.fullName}`, args: [clinician.fullName] });
  }
  await page.waitApiQuiet();
  // The first-sign-in offer is pre-answered through localStorage; close it anyway if it ever shows.
  await page.evaluate(() => { [...document.querySelectorAll('[role="dialog"][aria-labelledby="tour-offer-title"] button')].find((b) => /not now/i.test(b.textContent ?? ''))?.click(); });
  await lightTheme(page);
}

/** Signs in with a password while the client believes demo mode is off, so the account dialog shows its My Account tab like production. */
async function becomePersonaPassword(page, base, info) {
  const seeded = /SEED_DEMO_PASSWORD\s*=\s*'([^']+)'/.exec(fs.readFileSync(path.join(WORK, '..', '..', '..', 'server', 'db.ts'), 'utf8'))?.[1];
  await page.mockJson('*/api/auth/config*', { demoMode: false, registrationOpen: true });
  await page.navigate(`${base}/app/`);
  await page.waitFor(() => document.querySelector('#login-email'), { timeout: 240000, label: 'the sign-in form' });
  await page.type('#login-email', info.email);
  await page.type('#login-pass', info.password ?? seeded);
  await page.click('form button[type="submit"]', { text: 'Sign In' });
  await page.waitFor(accountHas, { timeout: 90000, label: 'the sign-in', args: [info.fullName] });
  await page.waitApiQuiet();
  await page.evaluate(() => { document.querySelector('button[aria-label="Close clinician access modal"]')?.click(); });
  await page.waitFor(() => !document.querySelector('[role="dialog"][aria-modal="true"]'), { label: 'the dialog to close' });
  await lightTheme(page);
}

// ---- tours ----

async function runTour(page, tour, steps, persona, index) {
  const outDir = path.join(SHOTS, persona, tour.id);
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  const result = { tourId: tour.id, title: tour.title, expected: steps.length, ok: 0, missing: [], status: 'complete', note: '', captured: [] };
  page.context = `${persona}/${tour.id}`;
  if (steps.length === 0) return { ...result, status: 'zero-steps', note: 'No step applies to this role.' };

  // Every tour after the first starts from the Case Registry, so one tour's end screen never leaks into the next.
  if (index > 0) {
    await page.evaluate(() => { [...document.querySelectorAll('nav[aria-label="Primary Clinical Workspaces"] button')].find((b) => /case registry/i.test(b.textContent ?? ''))?.click(); window.scrollTo(0, 0); });
  }
  if (!await page.evaluate(hubOpen)) await page.click('button[aria-label="Open guided tour"]');
  await page.waitFor(hubOpen, { label: 'the guided tour list' });
  const offered = await page.waitFor((title) => {
    const button = [...document.querySelectorAll('button')].find((el) => [`Start tour: ${title}`, `Replay tour: ${title}`].includes(el.getAttribute('aria-label')));
    if (button) button.click();
    return Boolean(button);
  }, { timeout: 8000, label: `the start button of "${tour.title}"`, args: [tour.title] }).catch(() => false);
  if (!offered) return { ...result, status: 'not-offered', note: 'The hub has no start button for this tour.' };
  const started = await page.waitFor((id) => document.querySelector('[data-tour-card]')?.dataset.tourId === id, { timeout: 20000, label: 'the tour card', args: [tour.id] }).catch(() => false);
  if (!started) return { ...result, status: 'stalled', note: 'The tour card never appeared.' };

  const byId = new Map(steps.map((step) => [step.id, step]));
  const seen = new Set();
  for (let guard = 0; guard < steps.length + 5; guard += 1) {
    // Wait for the card to leave "loading" (the engine itself gives up after 12 s and reports "missing").
    let card = await page.waitFor(cardLoaded, { timeout: 25000, label: 'the tour step to load' }).catch(() => null);
    if (!card) card = await page.evaluate(cardState);
    if (!card) break; // the tour ended
    const step = byId.get(card.stepId);
    const stalledLoading = card.status === 'loading';
    await page.waitApiQuiet({ quietMs: 2200 }).catch(() => undefined);
    await page.evaluate(settled, '[data-tour-frame]');

    let id = card.stepId;
    if (seen.has(id)) id = `${id}-${seen.size}`;
    seen.add(id);
    const file = path.join(outDir, `${id}.jpg`);
    await page.evaluate(setLayer, false);
    const rect = await page.evaluate(frameRect);
    fs.writeFileSync(file, await page.screenshot());
    await page.evaluate(setLayer, true);

    const missing = card.status !== 'ready';
    if (missing) result.missing.push({ stepId: card.stepId, title: step?.title ?? card.stepId, note: stalledLoading ? 'still loading after 25 s' : '' });
    else result.ok += 1;
    result.captured.push({
      tourId: tour.id, stepId: id, title: step?.title ?? '', body: step?.body ?? '',
      ...(step?.instruction ? { instruction: step.instruction } : {}), ...(step?.tip ? { tip: step.tip } : {}), ...(step?.warn ? { warn: step.warn } : {}),
      status: missing ? 'missing' : 'ok', file: rel(persona, tour.id, `${id}.jpg`), ...(rect ? { rect } : {}), viewport: VIEWPORT,
    });

    // Press Next (Finish on the last step) and wait for the next step or for the tour to end.
    for (let attempt = 0; attempt < 2; attempt += 1) {
      await page.evaluate(() => document.querySelector('[data-tour-next]')?.click());
      const moved = await page.waitFor(cardMoved, { timeout: 15000, label: 'the next tour step', args: [card.stepId] }).catch(() => false);
      if (moved) break;
      if (attempt === 1) {
        await page.evaluate(() => document.querySelector('button[aria-label="End guided tour"]')?.click());
        return { ...result, status: 'stalled', note: `Next did not advance from step "${card.stepId}".` };
      }
    }
  }
  if (await page.evaluate(cardState)) {
    await page.evaluate(() => document.querySelector('button[aria-label="End guided tour"]')?.click());
    result.status = 'stalled';
    result.note = 'The tour kept going past its last expected step.';
  }
  await page.waitFor(toastsGone, { timeout: 20000, label: 'the toast to leave' }).catch(() => undefined);
  return result;
}

const personaManifest = (persona, tourIds, replaceAll, results) => {
  const file = path.join(SHOTS, persona, 'manifest.json');
  const kept = replaceAll ? [] : (read(file, { steps: [] }).steps).filter((step) => !tourIds.has(step.tourId));
  const manifest = { persona, generatedAt: new Date().toISOString(), steps: [...kept, ...results.flatMap((result) => result.captured)] };
  fs.writeFileSync(file, JSON.stringify(manifest, null, 2));
};

async function capturePersona(persona, ctx) {
  const info = ctx.cast[persona];
  if (!info) throw new Error(`cast.json has no "${persona}". Run the fixture first.`);
  const clinician = await demoSession(ctx.base, info.id);
  const available = ctx.tours.toursFor(clinician);
  const wanted = ctx.tour ? available.filter((tour) => tour.id === ctx.tour) : available;
  console.log(`${persona}: ${clinician.fullName}, ${wanted.length} of ${available.length} tours`);
  const coverage = { persona, fullName: clinician.fullName, specialty: clinician.specialty, runAt: new Date().toISOString(), tours: [], errors: [], failure: '' };
  if (ctx.tour && wanted.length === 0) { coverage.failure = `No tour "${ctx.tour}" applies to this persona.`; return coverage; }
  if (!ctx.tour) fs.rmSync(path.join(SHOTS, persona), { recursive: true, force: true });
  fs.mkdirSync(path.join(SHOTS, persona), { recursive: true });

  const page = await launch({ width: VIEWPORT.w, height: VIEWPORT.h });
  ctx.open.add(page);
  try {
    await page.addScriptToEvaluateOnNewDocument(seedScript([ROSTOVA, ...Object.values(ctx.cast).map((entry) => entry.id)]));
    page.context = `${persona}: sign-in`;
    if (ctx.tour === 'account') await becomePersonaPassword(page, ctx.base, info); else await becomePersona(page, ctx.base, clinician);
    const results = [];
    for (const [index, tour] of wanted.entries()) {
      const steps = ctx.tours.stepsFor(tour, clinician);
      console.log(`  ${tour.id}: ${steps.length} steps`);
      try { results.push(await runTour(page, tour, steps, persona, index)); }
      catch (err) { results.push({ tourId: tour.id, title: tour.title, expected: steps.length, ok: 0, missing: [], status: 'failed', note: err.message, captured: [] }); }
      const last = results[results.length - 1];
      console.log(`    ${last.status}: ${last.ok} ok, ${last.missing.length} missing${last.note ? ` (${last.note})` : ''}`);
    }
    personaManifest(persona, new Set(wanted.map((tour) => tour.id)), !ctx.tour, results);
    coverage.tours = results.map(({ captured, ...rest }) => ({ ...rest, shots: captured.length }));
    coverage.errors = page.errors;
  } finally {
    ctx.open.delete(page);
    page.close();
  }
  return coverage;
}

// ---- scenes: screens that are not tour steps ----

async function captureScenes(ctx) {
  const { base, cast } = ctx;
  const coverage = { runAt: new Date().toISOString(), scenes: [], errors: [] };
  fs.rmSync(path.join(SHOTS, 'scenes'), { recursive: true, force: true });
  fs.mkdirSync(path.join(SHOTS, 'scenes'), { recursive: true });
  const page = await launch({ width: VIEWPORT.w, height: VIEWPORT.h });
  ctx.open.add(page);
  const shots = [];
  try {
    await page.addScriptToEvaluateOnNewDocument(seedScript([ROSTOVA, ...Object.values(cast).map((entry) => entry.id)]));
    // The scratch server runs in demo mode; the sign-in screens must look like production, so the client is told demo mode is off.
    await page.mockJson('*/api/auth/config*', { demoMode: false, registrationOpen: true });

    const loadSignIn = async () => {
      await page.navigate(`${base}/app/`);
      await page.waitFor(() => document.querySelector('#login-email'), { timeout: 240000, label: 'the sign-in form' });
      await lightTheme(page);
    };
    const signIn = async (who) => {
      await page.type('#login-email', cast[who].email);
      await page.type('#login-pass', cast[who].password);
      await page.click('form button[type="submit"]', { text: 'Sign In' });
    };
    // The rect is the key form or panel: selector, then optionally its closest ancestor matching `closest`.
    const snap = async (scene, selector, closest = '') => {
      page.context = `scene ${scene}`;
      await page.waitFor((sel) => document.querySelector(sel), { timeout: 60000, label: `the ${scene} screen`, args: [selector] });
      await page.waitApiQuiet({ quietMs: 2200 }).catch(() => undefined);
      await page.evaluate(settled, '#nothing');
      const rect = await page.evaluate(rectOf, selector, closest);
      const file = rel('scenes', `${scene}.jpg`);
      fs.writeFileSync(path.join(SHOTS, file), await page.screenshot());
      shots.push({ scene, file, ...(rect ? { rect } : {}), viewport: VIEWPORT });
      coverage.scenes.push({ scene, status: rect ? 'ok' : 'no-rect' });
      console.log(`  scene ${scene}: ${rect ? 'ok' : 'screenshot without a rect'}`);
    };
    const attempt = async (scene, run) => {
      try { await run(); } catch (err) { coverage.scenes.push({ scene, status: 'failed', note: err.message }); console.log(`  scene ${scene}: FAILED ${err.message}`); }
    };
    await attempt('sign-in', async () => {
      await loadSignIn();
      await snap('sign-in', '#login-email', 'form');
    });
    await attempt('register', async () => {
      await page.click('[role="tab"]', { text: 'Register Clinician' });
      await snap('register', '#reg-name', 'form');
    });
    await attempt('recover-admin', async () => {
      await page.click('[role="tab"]', { text: 'Password Sign-In' });
      await page.click('button', { text: 'Recover Administrator Access' });
      await snap('recover-admin', '#rec-email', 'form');
    });
    await attempt('pending-access', async () => {
      await loadSignIn();
      await signIn('new-user');
      await page.waitFor(() => document.querySelector('section[aria-label="Account access"]'), { timeout: 60000, label: 'the pending access panel' });
      await page.waitFor(toastsGone, { timeout: 20000, label: 'the sign-in toast to leave' });
      await snap('pending-access', 'section[aria-label="Account access"]');
    });
    await attempt('temp-password', async () => {
      await loadSignIn();
      await signIn('new-user-temp');
      // The account dialog stays open after this sign-in; close it to show the panel behind it.
      await page.click('button[aria-label="Close clinician access modal"]', { timeout: 60000 });
      await page.waitFor(() => !document.querySelector('[role="dialog"][aria-modal="true"]'), { label: 'the dialog to close' });
      await snap('temp-password', 'section[aria-label="Account setup"]');
    });
    await attempt('account-dialog', async () => {
      await loadSignIn();
      await signIn('med-onc');
      await page.waitFor(accountHas, { timeout: 90000, label: 'the sign-in', args: [cast['med-onc'].fullName] });
      await page.waitFor(toastsGone, { timeout: 20000, label: 'the sign-in toast to leave' });
      await page.waitApiQuiet();
      await page.click('[data-tour="account"]');
      await page.waitFor(() => document.querySelector('#acct-current-pass'), { label: 'the account dialog' });
      await snap('account-dialog', '[role="dialog"][aria-modal="true"] > div');
    });
    fs.writeFileSync(path.join(SHOTS, 'scenes', 'manifest.json'), JSON.stringify(shots, null, 2));
    coverage.errors = page.errors;
  } finally {
    ctx.open.delete(page);
    page.close();
  }
  return coverage;
}

// ---- coverage report ----

function writeCoverage() {
  const lines = ['# Guide capture coverage', '', `Generated ${new Date().toISOString()}. Screenshots: docs/guides/.work/shots.`, ''];
  // HMR is off on the scratch server, so the Vite client's socket always fails; that is expected and hidden.
  const hmrNoise = /24678|WebSocket closed without opened|failed to connect to websocket|Failed to send error to Vite server/;
  const errorLines = (all) => {
    const errors = all.filter((error) => !hmrNoise.test(error.text));
    if (!errors.length) return ['Console errors: none (Vite HMR socket noise ignored).', ''];
    const unique = new Map();
    for (const error of errors) { const key = `${error.kind}: ${error.text}`; unique.set(key, [...(unique.get(key) ?? []), error.at]); }
    return [`Console errors: ${errors.length} (${unique.size} distinct)`, ...[...unique].slice(0, 15).map(([key, where]) => `- ${key}  [${[...new Set(where)].slice(0, 3).join(', ')}]`), ''];
  };
  for (const persona of PERSONAS) {
    const coverage = read(path.join(SHOTS, persona, 'coverage.json'), null);
    if (!coverage) { lines.push(`## ${persona}`, '', 'Not captured yet.', ''); continue; }
    const tours = coverage.tours;
    lines.push(`## ${persona}: ${coverage.fullName} (${coverage.specialty})`, '', `Captured ${coverage.runAt}. Tours run: ${tours.length}. Steps ok: ${tours.reduce((sum, t) => sum + t.ok, 0)}, missing: ${tours.reduce((sum, t) => sum + t.missing.length, 0)}.`, '');
    if (coverage.failure) lines.push(`FAILED: ${coverage.failure}`, '');
    if (tours.length) {
      lines.push('| Tour | Result | Steps | Ok | Missing |', '| --- | --- | --- | --- | --- |', ...tours.map((t) => `| ${t.tourId} | ${t.status}${t.note ? ` (${t.note})` : ''} | ${t.expected} | ${t.ok} | ${t.missing.length} |`), '');
      for (const t of tours) for (const m of t.missing) lines.push(`- missing: ${t.tourId}/${m.stepId}: ${m.title}${m.note ? ` (${m.note})` : ''}`);
      const empty = tours.filter((t) => t.status === 'zero-steps');
      if (empty.length) lines.push(`- tours with 0 steps: ${empty.map((t) => t.tourId).join(', ')}`);
      lines.push('');
    }
    lines.push(...errorLines(coverage.errors ?? []));
  }
  const scenes = read(path.join(SHOTS, 'scenes', 'coverage.json'), null);
  lines.push('## scenes', '');
  if (!scenes) lines.push('Not captured yet.', '');
  else lines.push(`Captured ${scenes.runAt}.`, '', ...scenes.scenes.map((s) => `- ${s.scene}: ${s.status}${s.note ? ` (${s.note})` : ''}`), '', ...errorLines(scenes.errors ?? []));
  fs.writeFileSync(path.join(WORK, 'coverage.md'), lines.join('\n'));
}

function saveCoverage(persona, coverage, partial) {
  const file = path.join(SHOTS, persona, 'coverage.json');
  const before = partial ? read(file, null) : null;
  if (before) {
    const ran = new Set(coverage.tours.map((t) => t.tourId));
    coverage = { ...coverage, tours: [...before.tours.filter((t) => !ran.has(t.tourId)), ...coverage.tours] };
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(coverage, null, 2));
}

// ---- main ----

function parse(argv) {
  const opts = { target: '', tour: '', base: `http://localhost:${DEFAULT_PORT}`, keep: false };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--tour') opts.tour = argv[++i] ?? '';
    else if (argv[i] === '--base') opts.base = argv[++i] ?? opts.base;
    else if (argv[i] === '--keep-server') opts.keep = true;
    else if (!opts.target) opts.target = argv[i];
  }
  return opts;
}

const opts = parse(process.argv.slice(2));
const targets = opts.target === 'all' ? [...PERSONAS, 'scenes'] : opts.target === 'personas' ? PERSONAS : opts.target === 'scenes' ? ['scenes'] : PERSONAS.includes(opts.target) ? [opts.target] : [];
if (!targets.length) {
  console.error(`Usage: node scripts/guides/capture.mjs <${[...PERSONAS, 'personas', 'scenes', 'all'].join('|')}> [--tour <id>] [--base ${`http://localhost:${DEFAULT_PORT}`}] [--keep-server]`);
  process.exit(2);
}

const open = new Set();
let server = null;
const shutdown = async () => {
  for (const page of open) page.close();
  if (server && !opts.keep) await server.stop();
};
process.on('SIGINT', () => { void shutdown().then(() => process.exit(130)); });

try {
  server = await startServer({ port: Number(new URL(opts.base).port) || DEFAULT_PORT });
  // A server started now has an empty database, so a cast.json left from an earlier run no longer matches it.
  if (server.started) fs.rmSync(CAST_FILE, { force: true });
  const cast = await runFixture(opts.base);
  const { tsImport } = await import('tsx/esm/api');
  const tours = await tsImport('../../src/lib/tours/index.ts', import.meta.url);
  const ctx = { base: opts.base, cast, tours, tour: opts.tour, open };
  for (const target of targets) {
    if (target === 'scenes') {
      const coverage = await captureScenes(ctx);
      fs.writeFileSync(path.join(SHOTS, 'scenes', 'coverage.json'), JSON.stringify(coverage, null, 2));
    } else {
      let coverage;
      try { coverage = await capturePersona(target, ctx); }
      catch (err) {
        console.warn(`  ${target} failed (${err.message}); trying once more`);
        try { coverage = await capturePersona(target, ctx); }
        catch (again) { coverage = { persona: target, fullName: cast[target]?.fullName ?? '', specialty: '', runAt: new Date().toISOString(), tours: [], errors: [], failure: again.message }; }
      }
      saveCoverage(target, coverage, Boolean(opts.tour));
    }
    writeCoverage();
  }
  console.log(`Done. See ${path.relative(process.cwd(), path.join(WORK, 'coverage.md'))}`);
} catch (err) {
  console.error(`Capture failed: ${err.message}`);
  process.exitCode = 1;
} finally {
  await shutdown();
}
