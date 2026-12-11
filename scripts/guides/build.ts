// Builds the PDF role guides and the user-hierarchy chart.
//   npx tsx scripts/guides/build.ts [guide-id|all|chart|sample] [--strict] [--shots <dir>] [--out <dir>] [--full-res]
// Output: site/guides/<id>.pdf, site/guides/user-hierarchy.pdf + .png. Intermediate HTML: docs/guides/.work/out/ (gitignored).
// Inputs: docs/guides/content/<id>.ts (text), docs/guides/.work/shots/** (capture.mjs output), src/lib/tours (fallback step text).
// --strict exits 1 when a guide, manifest, tour or screenshot is missing. Without it the build renders neat placeholders.
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { CapturedStep, Guide, GuideChapter, GuideId, PersonaKey, PersonaManifest, Rect, SceneShot } from '../../docs/guides/types';
import {
  DATE_LONG, FICTION_NOTE, FONT_LINK, GUIDE_CHIP, GUIDE_TITLES, SITE_HOST, VERSION, brandLockup, brandMark, chip, displayTitle, esc, icon, rich,
} from '../../docs/guides/template/ui';
import { chartHtml, miniHierarchySvg, readTemplate } from './chart';
// @ts-expect-error plain .mjs without types
import { launch } from './print.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const WORK = join(ROOT, 'docs', 'guides', '.work');
const OUT_HTML = join(WORK, 'out');
const CONTENT = join(ROOT, 'docs', 'guides', 'content');
const kb = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`);

const GUIDE_IDS: GuideId[] = [
  'getting-started', 'medical-oncologist', 'surgical-oncologist', 'radiation-oncologist', 'diagnostic-radiologist',
  'molecular-pathologist', 'mdt-coordinator', 'board-chair', 'master-administrator',
];

const args = process.argv.slice(2);
const strict = args.includes('--strict');
const shotsFlag = args.indexOf('--shots');
const target = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--shots' && args[i - 1] !== '--out') ?? 'all';
let shotsDir = shotsFlag >= 0 ? resolve(args[shotsFlag + 1]) : join(WORK, 'shots');
const outFlag = args.indexOf('--out');
const SITE_OUT = outFlag >= 0 ? resolve(args[outFlag + 1]) : join(ROOT, 'site', 'guides'); // --out redirects PDFs (checks) away from site/guides
const problems: string[] = [];
const problem = (msg: string) => { problems.push(msg); console.warn('  ! ' + msg); };

// ---------------------------------------------------------------------------------------------------------------
// Inputs
// ---------------------------------------------------------------------------------------------------------------

const manifestCache = new Map<PersonaKey, PersonaManifest | null>();
function loadManifest(persona: PersonaKey): PersonaManifest | null {
  if (!manifestCache.has(persona)) {
    const file = join(shotsDir, persona, 'manifest.json');
    manifestCache.set(persona, existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as PersonaManifest) : null);
  }
  return manifestCache.get(persona)!;
}
let sceneCache: SceneShot[] | null | undefined;
function loadScenes(): SceneShot[] | null {
  if (sceneCache === undefined) {
    const file = join(shotsDir, 'scenes', 'manifest.json');
    sceneCache = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as SceneShot[]) : null;
  }
  return sceneCache;
}
type TourData = { id: string; steps: { id: string; title: string; body: string; instruction?: string; tip?: string; warn?: string; fallback?: string }[] };
let tourCache: TourData[] | null | undefined;
async function loadTours(): Promise<TourData[] | null> {
  if (tourCache === undefined) {
    try { tourCache = ((await import(pathToFileURL(join(ROOT, 'src', 'lib', 'tours', 'index.ts')).href)) as { ALL_TOURS: TourData[] }).ALL_TOURS; }
    catch (e) { console.warn('  ! Could not load src/lib/tours (placeholder step text unavailable):', (e as Error).message); tourCache = null; }
  }
  return tourCache;
}

async function loadGuide(id: string): Promise<Guide | null> {
  const file = id === 'sample' ? join(ROOT, 'docs', 'guides', 'template', 'sample-guide.ts') : join(CONTENT, `${id}.ts`);
  if (!existsSync(file)) return null;
  const mod = await import(pathToFileURL(file).href);
  return (mod.default ?? mod.guide) as Guide;
}

// ---------------------------------------------------------------------------------------------------------------
// Steps and screenshots
// ---------------------------------------------------------------------------------------------------------------

interface Shown {
  title: string; body: string; instruction?: string; tip?: string; warn?: string;
  status: 'ok' | 'missing' | 'placeholder' | 'scene';
  file?: string; rect?: Rect; viewport: { w: number; h: number };
}
interface Stats { chapters: number; steps: number; withShot: number; highlighted: number; noTarget: number; noShot: number; placeholders: number; scenes: number; scenesShot: number }

const VIEWPORT = { w: 1440, h: 900 };
// Screenshots are re-encoded at 1440 px wide into docs/guides/.work/out/img (cached) so the PDFs stay small; --full-res keeps the originals.
const fullRes = args.includes('--full-res');
// Screenshots are re-encoded into docs/guides/.work/out/img-<rung> (cached) so the PDFs stay small. A guide over the size limit is
// rebuilt on the next rung down; --full-res keeps the originals.
const MAX_BYTES = 6 * 1048576;
const LADDER = [{ width: 1040, quality: 0.64 }, { width: 900, quality: 0.58 }, { width: 780, quality: 0.54 }];
let rung = LADDER[0];
const rungDir = () => `img-${rung.width}-${Math.round(rung.quality * 100)}`;
const toShrink = new Set<string>();
const imgUrl = (file: string) => {
  if (fullRes) return encodeURI(relative(OUT_HTML, join(shotsDir, file)).split(sep).join('/'));
  toShrink.add(file);
  return encodeURI(`${rungDir()}/` + file.replace(/\.\w+$/, '.jpg'));
};
async function shrinkAll(browser: any) {
  for (const file of toShrink) {
    const src = join(shotsDir, file), dest = join(OUT_HTML, rungDir(), file.replace(/\.\w+$/, '.jpg'));
    if (existsSync(dest) && statSync(dest).mtimeMs >= statSync(src).mtimeMs) continue;
    await browser.shrink(src, dest, rung);
  }
  toShrink.clear();
}
const hasFile = (file?: string) => !!file && existsSync(join(shotsDir, file));

async function chapterSteps(guide: Guide, ch: GuideChapter, stats: Stats): Promise<Shown[]> {
  const out: Shown[] = [];
  const persona = ch.persona ?? guide.persona;
  const where = `${guide.id} / ${ch.id}`;

  const scenes = loadScenes();
  for (const sc of ch.scenes ?? []) {
    const shot = scenes?.find((s) => s.scene === sc.scene);
    stats.scenes++;
    if (shot && hasFile(shot.file)) stats.scenesShot++;
    else problem(`${where}: no screenshot for scene "${sc.scene}"`);
    out.push({ title: sc.title, body: sc.text, status: 'scene', file: shot && hasFile(shot.file) ? shot.file : undefined, rect: shot?.rect, viewport: shot?.viewport ?? VIEWPORT });
  }

  const manifest = loadManifest(persona);
  if (!manifest && ch.tourIds.length) problem(`${where}: no manifest for persona "${persona}"`);
  for (const tourId of ch.tourIds) {
    let steps: CapturedStep[] = manifest?.steps.filter((s) => s.tourId === tourId) ?? [];
    if (ch.stepIds && steps.length) steps = steps.filter((s) => ch.stepIds!.includes(s.stepId));
    if (!steps.length && !(manifest && manifest.steps.some((s) => s.tourId === tourId))) {
      // not captured: fall back to the tour's own text so the guide still reads
      const tour = (await loadTours())?.find((t) => t.id === tourId);
      if (!tour) { problem(`${where}: unknown tour "${tourId}"`); continue; }
      problem(`${where}: tour "${tourId}" not captured for "${persona}" (text only)`);
      for (const st of tour.steps.filter((s) => !ch.stepIds || ch.stepIds.includes(s.id))) {
        out.push({ title: st.title, body: st.body, instruction: st.instruction, tip: st.tip, warn: st.warn, status: 'placeholder', viewport: VIEWPORT });
      }
      continue;
    }
    for (const st of steps) {
      const ok = hasFile(st.file);
      if (!ok) problem(`${where}: no screenshot for step ${tourId}/${st.stepId}${st.file ? ` (file missing: ${st.file})` : ''}`);
      out.push({ title: st.title, body: st.body, instruction: st.instruction, tip: st.tip, warn: st.warn, status: st.status, file: ok ? st.file : undefined, rect: st.rect, viewport: st.viewport ?? VIEWPORT });
    }
  }

  for (const s of out) {
    if (s.status === 'scene') continue;
    stats.steps++;
    if (s.status === 'placeholder') stats.placeholders++;
    if (s.file) stats.withShot++; else stats.noShot++;
    if (s.status === 'ok' && s.rect) stats.highlighted++;
    if (s.status === 'missing') stats.noTarget++;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------------------------------------------

const f1 = (n: number) => Math.round(n * 10) / 10;

/** Numbered callout: white halo + cobalt outline + numbered circle, in viewBox units where s = units per display pixel. */
function callout(r: Rect, n: number, s: number, region: Rect): string {
  const pad = 5 * s;
  const x = r.x - pad, y = r.y - pad, w = r.w + 2 * pad, h = r.h + 2 * pad;
  const rad = 13 * s;
  const cx = Math.min(Math.max(x, region.x + rad + 3 * s), region.x + region.w - rad - 3 * s);
  const cy = Math.min(Math.max(y, region.y + rad + 3 * s), region.y + region.h - rad - 3 * s);
  const box = `x="${f1(x)}" y="${f1(y)}" width="${f1(w)}" height="${f1(h)}" rx="${f1(5 * s)}" fill="none"`;
  return `<rect ${box} stroke="#fff" stroke-width="${f1(8 * s)}"/><rect ${box} stroke="#1D4ED8" stroke-width="${f1(3.5 * s)}"/>` +
    `<circle cx="${f1(cx)}" cy="${f1(cy)}" r="${f1(rad)}" fill="#1D4ED8" stroke="#fff" stroke-width="${f1(3 * s)}"/>` +
    `<text class="cl-n" x="${f1(cx)}" y="${f1(cy + 5.6 * s)}" font-size="${f1(16 * s)}" fill="#fff">${n}</text>`;
}

const SHOT_W = 98 * 3.7795; // mm -> css px, for scaling the callouts (keep in step with .media in guide.css)
const ZOOM_W = 52 * 3.7795;
const ZOOM_ASPECT = 1.55;

function figure(sh: Shown, n: number): string {
  if (!sh.file) {
    const why = sh.status === 'placeholder' ? 'This screen was not captured.' : 'Screenshot not available.';
    return `<figure class="shot none">${icon('image-off', 26)}<span><strong>${why}</strong> Follow the steps in words.</span></figure>`;
  }
  const { w, h } = sh.viewport;
  const s = w / SHOT_W;
  const overlay = sh.rect && sh.status !== 'missing'
    ? `<svg class="cl" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">${callout(sh.rect, n, s, { x: 0, y: 0, w, h })}</svg>` : '';
  const alt = sh.rect && sh.status !== 'missing' ? `Screenshot of ${sh.title}. The control to use is outlined and marked ${n}.` : `Screenshot of ${sh.title}.`;
  return `<figure class="shot"><img src="${imgUrl(sh.file)}" alt="${esc(alt)}">${overlay}</figure>`;
}

/** A magnified crop of the highlighted control, cut from the same image with CSS (no extra files). */
function closeUp(sh: Shown, n: number): string {
  const r = sh.rect;
  if (!sh.file || !r || sh.status === 'missing') return '';
  const { w: vw, h: vh } = sh.viewport;
  if (r.w * r.h > 14000) return '';
  const pad = 26;
  let cw = Math.max(r.w + 2 * pad, 360);
  let ch = Math.max(r.h + 2 * pad, cw / ZOOM_ASPECT);
  cw = Math.max(cw, ch * ZOOM_ASPECT); ch = cw / ZOOM_ASPECT;
  if (cw >= vw || ch >= vh) return '';
  const x0 = Math.min(Math.max(r.x + r.w / 2 - cw / 2, 0), vw - cw);
  const y0 = Math.min(Math.max(r.y + r.h / 2 - ch / 2, 0), vh - ch);
  const s = cw / ZOOM_W;
  const bg = `background-image:url('${imgUrl(sh.file)}');background-size:${f1((vw / cw) * 100)}% auto;background-position:${f1((x0 / (vw - cw)) * 100)}% ${f1((y0 / (vh - ch)) * 100)}%;aspect-ratio:${ZOOM_ASPECT}`;
  return `<div><div class="zlabel">Close-up</div><div class="zoom" style="${bg}" role="img" aria-label="Close-up of the control marked ${n}">` +
    `<svg class="cl" viewBox="${f1(x0)} ${f1(y0)} ${f1(cw)} ${f1(ch)}" preserveAspectRatio="none" aria-hidden="true">${callout(r, n, s, { x: x0, y: y0, w: cw, h: ch })}</svg></div></div>`;
}

function stepHtml(sh: Shown, n: number): string {
  const zoom = closeUp(sh, n);
  const notes = [
    sh.tip ? `<div class="note tip"><div class="nh">${icon('lightbulb', 15)}Tip</div>${rich(sh.tip)}</div>` : '',
    sh.warn ? `<div class="note warn"><div class="nh">${icon('alert', 15)}Watch out</div>${rich(sh.warn)}</div>` : '',
  ].join('');
  const cap = sh.status === 'missing'
    ? `<div class="cap">${icon('eye', 14)}This control is not on screen for every account, so nothing is outlined.</div>` : '';
  return `<article class="step" aria-label="Step ${n}: ${esc(sh.title)}">
  <div class="step-grid"><div class="step-no" aria-hidden="true">${n}</div>
    <div class="step-txt"><h3>${esc(sh.title)}</h3><p class="body">${rich(sh.body)}</p>
      ${sh.instruction ? `<p class="do">${icon('pointer', 15)}<span>${rich(sh.instruction)}</span></p>` : ''}
      ${zoom}${notes}</div>
    <div class="step-fig">${figure(sh, n)}${cap}</div></div>
</article>`;
}

function chapterHtml(ch: GuideChapter, idx: number, steps: Shown[]): string {
  const head = `<header class="chap-head"><div class="chap-no" aria-hidden="true"><small>Chapter</small>${idx + 1}</div><div>
    <h2>${esc(ch.title)}</h2><p>${rich(ch.intro)}</p></div></header>`;
  const watch = ch.watchOut?.length
    ? `<div class="watch note warn"><div class="nh">${icon('alert', 15)}Watch out</div><ul>${ch.watchOut.map((w) => `<li>${rich(w)}</li>`).join('')}</ul></div>` : '';
  const items = steps.map((s, i) => stepHtml(s, i + 1));
  return `<section class="chapter" aria-label="Chapter ${idx + 1}: ${esc(ch.title)}"><div class="chap-start">${head}${watch}${items[0] ?? ''}</div>${items.slice(1).join('\n')}</section>`;
}

function renderGuide(guide: Guide, chapters: string[]): string {
  const title = displayTitle(guide.id, guide.title);
  const chipText = GUIDE_CHIP[guide.id];
  const footer = `OncoBoard MDT · ${title} · ${VERSION} · page `;
  const css = (readTemplate('tokens.css') + '\n' + readTemplate('guide.css'))
    .replace('__FOOTER__', `"${footer.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`);

  const cover = `<section class="cover" aria-label="Cover">
  <div class="lock">${brandLockup()}</div><div class="band" aria-hidden="true"></div>
  <div class="role">${chipText ? `<b>${esc(chipText)}</b>` : icon('compass', 64, '')}</div>
  <div class="guide-label">Role guide</div>
  <h1>${esc(title)}</h1><p class="subtitle">${rich(guide.subtitle)}</p>
  <div class="ver">${esc(VERSION)} · ${esc(DATE_LONG)}</div>
  <div class="fiction">${icon('shield', 16)}${esc(FICTION_NOTE)}</div>
  <div class="bars" aria-hidden="true">${brandMark('big')}</div></section>`;

  // The heading always travels with the first block that follows it, so no heading is left alone at the foot of a page.
  const sec = (label: string, heading: string, first: string, rest = '') =>
    `<section class="sec" aria-label="${esc(label)}"><div class="keep"><h2>${esc(heading)}</h2>${first}</div>${rest}</section>`;

  const li = (items: string[], ic: string) => items.map((t) => `<li>${icon(ic, 15)}<span>${rich(t)}</span></li>`).join('');
  const glance = sec('Your role at a glance', 'Your role at a glance',
    `<div class="facts"><div class="fact"><div class="k">${icon('users', 15)}Who this is for</div><p>${rich(guide.audience)}</p></div>
  <div class="fact"><div class="k">${icon('arrow-right', 15)}After you sign in, you land on</div><p>${rich(guide.landing)}</p></div></div>`,
    `<div class="cc"><div class="cc-col can"><h3><span class="dot">${icon('check', 15)}</span>You can</h3><ul>${li(guide.can, 'check')}</ul></div>
  <div class="cc-col cannot"><h3><span class="dot">${icon('x', 15)}</span>You cannot</h3><ul>${li(guide.cannot, 'x')}</ul></div></div>
  <div class="where"><h3>Where you sit in OncoBoard MDT</h3>${miniHierarchySvg(guide.highlight)}</div>`);

  const n = guide.before.length;
  const before = n ? sec('Before you start', 'Before you start',
    `<div class="strip ${n === 2 ? 'c2' : n === 4 ? 'c4' : ''}">${guide.before.map((b, i) => `<div class="pre"><div class="n">${i + 1}</div><h3>${esc(b.title)}</h3><p>${rich(b.text)}</p></div>`).join('')}</div>`) : '';

  // each row carries the arrow that leads into it, so an arrow never dangles at the foot of a page
  const wk = guide.week.map((w, i) => `<div class="wki">${i ? `<div class="wk-arrow">${icon('arrow-down', 22)}</div>` : ''}<div class="wk"><div class="when">${esc(w.when)}</div><div class="what">${rich(w.what)}</div></div></div>`);
  const week = wk.length ? sec('A typical week', 'A typical week', `<div class="week">${wk.slice(0, 3).join('')}</div>`, wk.length > 3 ? `<div class="week more">${wk.slice(3).join('')}</div>` : '') : '';

  const COLS = '<colgroup><col style="width:56mm"><col></colgroup>';
  const crow = (c: { label: string; text: string }) => `<tr><td class="l">${esc(c.label)}</td><td>${rich(c.text)}</td></tr>`;
  const cheat = guide.cheat.length ? sec('Cheat sheet', 'Cheat sheet',
    `<table class="cheat">${COLS}<thead><tr><th scope="col">Item</th><th scope="col">What it means</th></tr></thead><tbody>${guide.cheat.slice(0, 2).map(crow).join('')}</tbody></table>`,
    guide.cheat.length > 2 ? `<table class="cheat more" aria-label="Cheat sheet, continued">${COLS}<tbody>${guide.cheat.slice(2).map(crow).join('')}</tbody></table>` : '') : '';

  const tb = (t: { problem: string; fix: string }) => `<div class="tb"><div class="p"><div class="k">${icon('alert', 14)}Problem</div>${rich(t.problem)}</div><div class="ar">${icon('arrow-right', 20)}</div><div class="f"><div class="k">${icon('check', 14)}Fix</div>${rich(t.fix)}</div></div>`;
  const trouble = guide.trouble.length ? sec('If something goes wrong', 'If something goes wrong',
    `<div class="trouble">${guide.trouble.slice(0, 2).map(tb).join('')}</div>`, guide.trouble.length > 2 ? `<div class="trouble more">${guide.trouble.slice(2).map(tb).join('')}</div>` : '') : '';

  const safety = sec('Safety and privacy', 'Safety and privacy', `<div class="safe">
  <div class="sf">${icon('shield', 24)}<h3>Patients appear only as MRN and initials</h3><p>Every case uses a de-identified MRN and initials. Never type a full patient name. The patients in this guide are fictional.</p></div>
  <div class="sf">${icon('sparkles', 24)}<h3>AI output is decision support</h3><p>AI text is labelled and ends with a disclaimer. A person reads it, decides and commits every decision.</p></div>
  <div class="sf">${icon('clipboard', 24)}<h3>Your actions are recorded</h3><p>Sign-ins, votes, sign-offs and changes are written to the audit trail. Work as if a colleague will read it.</p></div>
  <div class="sf">${icon('key', 24)}<h3>Never share passwords</h3><p>Keep your password, and any temporary password you are given, to yourself. Every person signs in with their own account.</p></div></div>`);

  const rm = (inner: string, id: string, name: string) => `<div class="rm">${inner}<div><b><a href="https://${SITE_HOST}/guides/${id}.pdf">${esc(name)}</a></b><span class="u">${SITE_HOST}/guides/${id}.pdf</span></div></div>`;
  const more = guide.alsoRead.map((id) => rm(GUIDE_CHIP[id] ? chip(GUIDE_CHIP[id]!) : `<span class="chip">${icon('compass', 18)}</span>`, id, GUIDE_TITLES[id])).join('')
    + rm(`<span class="chip">${icon('users', 18)}</span>`, 'user-hierarchy', 'User hierarchy chart');
  const learn = sec('Keep learning', 'Keep learning', `<div class="learn">
  <div class="tourbox">${icon('compass', 40)}<div><h3>Take the Guided Tour in the app</h3><p>It points at the real controls on your own screen. Open the sidebar and choose <code>Guided Tour</code>, or press <code>Ctrl+K</code> (<code>Cmd+K</code> on a Mac) and choose <code>Start Guided Tour</code>. Sign in at <code>${SITE_HOST}/app/</code>.</p></div></div>
  <div class="readmore">${more}</div></div>`);

  return `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><title>${esc(title)} · OncoBoard MDT</title>
<meta name="author" content="OncoBoard MDT"><meta name="description" content="${esc(guide.subtitle)}">${FONT_LINK}<style>${css}</style></head>
<body>${cover}${glance}${before}${chapters.join('\n')}${week}${cheat}${trouble}${safety}${learn}</body></html>`;
}

// ---------------------------------------------------------------------------------------------------------------
// Build
// ---------------------------------------------------------------------------------------------------------------

interface Report { id: string; stats: Stats; pdf?: { bytes: number; pages: number } }

async function buildGuide(browser: any, id: string): Promise<Report | null> {
  const guide = await loadGuide(id);
  if (!guide) { problem(`${id}: docs/guides/content/${id}.ts not found`); return null; }
  console.log(`${id}`);
  const stats: Stats = { chapters: guide.chapters.length, steps: 0, withShot: 0, highlighted: 0, noTarget: 0, noShot: 0, placeholders: 0, scenes: 0, scenesShot: 0 };
  const resolved: Shown[][] = [];
  for (const ch of guide.chapters) resolved.push(await chapterSteps(guide, ch, stats));
  mkdirSync(OUT_HTML, { recursive: true });
  const html = join(OUT_HTML, `${id}.html`);
  const dest = id === 'sample' ? join(OUT_HTML, 'sample.pdf') : join(SITE_OUT, `${id}.pdf`);
  mkdirSync(dirname(dest), { recursive: true });
  let pdf: { bytes: number; pages: number; brokenImages?: string[] } | undefined;
  for (const [i, r] of (fullRes ? [LADDER[0]] : LADDER).entries()) {
    rung = r;
    writeFileSync(html, renderGuide(guide, guide.chapters.map((ch, c) => chapterHtml(ch, c, resolved[c]))));
    await shrinkAll(browser);
    pdf = await browser.pdf(html, dest);
    if (pdf!.bytes <= MAX_BYTES || stats.withShot === 0) break;
    if (i < LADDER.length - 1) console.log(`  ${kb(pdf!.bytes)} is over ${kb(MAX_BYTES)}, retrying at ${LADDER[i + 1].width}px`);
  }
  if (pdf!.brokenImages?.length) problem(`${id}: ${pdf!.brokenImages.length} images failed to load (${pdf!.brokenImages.slice(0, 2).join(', ')})`);
  if (pdf!.bytes > MAX_BYTES) problem(`${id}: PDF is ${kb(pdf!.bytes)}, over the 6 MB target even at the lowest image setting`);
  return { id, stats, pdf: { bytes: pdf!.bytes, pages: pdf!.pages } };
}

async function buildChart(browser: any) {
  mkdirSync(OUT_HTML, { recursive: true }); mkdirSync(SITE_OUT, { recursive: true });
  const html = join(OUT_HTML, 'user-hierarchy.html');
  writeFileSync(html, chartHtml());
  const pdf = await browser.pdf(html, join(SITE_OUT, 'user-hierarchy.pdf'));
  const png = await browser.png(html, join(SITE_OUT, 'user-hierarchy.png'), { width: 1587, height: 1123, scale: 2, selector: '.sheet' });
  console.log(`user-hierarchy: pdf ${kb(pdf.bytes)} (${pdf.pages} page), png ${kb(png.bytes)}`);
}

/** Dev-only: screenshots of the marketing site and a dark mock screen, so the template can be checked without the capture run. */
async function makeSampleShots(browser: any) {
  const dir = join(WORK, 'sample-shots', 'med-onc');
  mkdirSync(dir, { recursive: true });
  const shots = [
    ['a.jpg', join(ROOT, 'site', 'index.html')], ['b.jpg', join(ROOT, 'site', 'product.html')],
    ['c.jpg', join(ROOT, 'docs', 'guides', 'template', 'sample-screen.html')],
  ];
  for (const [name, file] of shots) await browser.png(file, join(dir, name), { width: 1440, height: 900, scale: 1.5, viewportOnly: true, format: 'jpeg', quality: 82, fonts: 'warn' });
  const rects: Record<string, Rect | undefined> = { 'a.jpg': { x: 60, y: 22, w: 520, h: 56 }, 'b.jpg': { x: 700, y: 300, w: 340, h: 120 }, 'c.jpg': { x: 16, y: 120, w: 232, h: 44 } };
  const steps = shots.map(([name], i) => ({
    tourId: 'sample', stepId: `s${i}`, title: ['Open the registry', 'Read the case header', 'Pick a workspace'][i], body: 'This is sample body text that explains what the control does and why it matters to the reader.',
    instruction: i === 2 ? 'Click `Case Registry`.' : undefined, tip: i !== 1 ? 'A short tip that helps you work faster.' : undefined, warn: i === 0 ? 'A short warning about something that is easy to get wrong.' : undefined,
    status: 'ok', file: `med-onc/${name}`, rect: rects[name], viewport: { w: 1440, h: 900 },
  }));
  steps.push({ tourId: 'sample', stepId: 'gone', title: 'A control this account does not have', body: 'Shown without an outline.', status: 'missing', file: 'med-onc/a.jpg', viewport: { w: 1440, h: 900 } } as never);
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify({ persona: 'med-onc', generatedAt: new Date().toISOString(), steps }, null, 1));
  mkdirSync(join(WORK, 'sample-shots', 'scenes'), { recursive: true });
  writeFileSync(join(WORK, 'sample-shots', 'scenes', 'manifest.json'), JSON.stringify([{ scene: 'sign-in', file: 'med-onc/b.jpg', rect: { x: 300, y: 200, w: 500, h: 300 }, viewport: { w: 1440, h: 900 } }]));
}

const browser = await launch();
const reports: Report[] = [];
try {
  if (target === 'chart' || target === 'all') await buildChart(browser);
  if (target === 'sample') {
    shotsDir = join(WORK, 'sample-shots');
    await makeSampleShots(browser);
    const r = await buildGuide(browser, 'sample'); if (r) reports.push(r);
  } else if (target !== 'chart') {
    const ids = target === 'all' ? GUIDE_IDS : [target];
    for (const id of ids) {
      if (!(GUIDE_IDS as string[]).includes(id)) { console.error(`Unknown target "${id}". Use a guide id, all, chart or sample.`); process.exitCode = 2; break; }
      const r = await buildGuide(browser, id); if (r) reports.push(r);
    }
  }
} finally { await browser.close(); }

if (reports.length) {
  console.log('\nCoverage');
  console.log('guide'.padEnd(24) + 'chapters  steps  shot  outlined  no-target  no-shot  text-only  scenes  size      pages');
  for (const { id, stats: s, pdf } of reports) {
    console.log(id.padEnd(24) + [s.chapters, s.steps, s.withShot, s.highlighted, s.noTarget, s.noShot, s.placeholders, `${s.scenesShot}/${s.scenes}`].map((v, i) => String(v).padEnd([10, 7, 6, 10, 11, 9, 11, 8][i])).join('') + kb(pdf!.bytes).padEnd(10) + pdf!.pages);
  }
  const t = reports.reduce((a, r) => ({ steps: a.steps + r.stats.steps, shot: a.shot + r.stats.withShot }), { steps: 0, shot: 0 });
  console.log(`Total: ${reports.length} guides, ${t.steps} steps, ${t.shot} with a screenshot, ${t.steps - t.shot} without.`);
}
if (problems.length) console.log(`\n${problems.length} problem(s)${strict ? ' (--strict: failing)' : ' (placeholders rendered; --strict would fail)'}.`);
if (strict && problems.length) process.exitCode = 1;
