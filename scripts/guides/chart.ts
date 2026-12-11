// The user-hierarchy chart (A3 landscape HTML) and the mini version reused by every guide.
//   npx tsx scripts/guides/build.ts chart   -> site/guides/user-hierarchy.pdf + .png
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import type { HierarchyNode } from '../../docs/guides/types';
import { DATE_LONG, FICTION_NOTE, FONT_LINK, VERSION, brandLockup, esc, icon } from '../../docs/guides/template/ui';

const TEMPLATE = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'docs', 'guides', 'template');
export const readTemplate = (name: string) => readFileSync(join(TEMPLATE, name), 'utf8');

// ---------------------------------------------------------------------------------------------------------------
// Mini hierarchy: a small SVG of the chart with the guide's `highlight` nodes marked "You are here".
// ---------------------------------------------------------------------------------------------------------------

interface Box { x: number; y: number; w: number; h: number }
const SPECIALTIES: { id: HierarchyNode; chip: string; lines: [string, string] }[] = [
  { id: 'med-onc', chip: 'MO', lines: ['Medical', 'Oncology'] },
  { id: 'surg-onc', chip: 'SO', lines: ['Surgical', 'Oncology'] },
  { id: 'rad-onc', chip: 'RO', lines: ['Radiation', 'Oncology'] },
  { id: 'radiology', chip: 'DR', lines: ['Diagnostic', 'Radiology'] },
  { id: 'pathology', chip: 'MP', lines: ['Molecular', 'Pathology'] },
];

export function miniHierarchySvg(highlight: HierarchyNode[]): string {
  const hot = new Set(highlight);
  const on = (id: HierarchyNode) => hot.has(id);
  const INK = '#0D1117', ACC = '#1D4ED8', LINE = 'rgba(13,17,23,.30)';
  const out: string[] = [];
  const tag = (b: Box) => {
    const w = 78, x = b.x + b.w / 2 - w / 2, y = b.y - 10;
    out.push(`<rect x="${x}" y="${y}" width="${w}" height="17" rx="8.5" fill="#fff" stroke="${ACC}" stroke-width="1.5"/>`,
      `<text x="${x + w / 2}" y="${y + 12}" text-anchor="middle" class="mh-tag">You are here</text>`);
  };
  const box = (id: HierarchyNode, b: Box, fill = '#fff') => {
    const h = on(id);
    out.push(`<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="10" fill="${h ? ACC : fill}" stroke="${h ? ACC : LINE}" stroke-width="${h ? 2 : 1.5}"/>`);
    return h;
  };
  const chipSvg = (x: number, y: number, label: string, h: boolean) => {
    out.push(`<rect x="${x}" y="${y}" width="28" height="19" rx="5" fill="${h ? '#fff' : INK}"/>`,
      `<text x="${x + 14}" y="${y + 13.5}" text-anchor="middle" class="mh-chip" fill="${h ? ACC : '#fff'}">${label}</text>`);
  };
  const txt = (x: number, y: number, s: string, cls: string, h: boolean, anchor = 'start') =>
    out.push(`<text x="${x}" y="${y}" text-anchor="${anchor}" class="${cls}" fill="${h ? '#fff' : INK}">${esc(s)}</text>`);
  const arrow = (d: string, dashed = false) =>
    out.push(`<path d="${d}" fill="none" stroke="${dashed ? ACC : INK}" stroke-width="1.8" ${dashed ? 'stroke-dasharray="5 4"' : ''} marker-end="url(#mh-ah${dashed ? 'd' : ''})"/>`);

  const host: Box = { x: 135, y: 2, w: 200, h: 30 };
  const admin: Box = { x: 85, y: 54, w: 300, h: 40 };
  const coord: Box = { x: 35, y: 116, w: 400, h: 40 };
  const spec = (i: number): Box => ({ x: i * 95.5, y: 184, w: 88, h: 72 });
  const lane: Box = { x: 494, y: -4, w: 146, h: 262 };
  const chair: Box = { x: 506, y: 30, w: 122, h: 56 };
  const lead: Box = { x: 506, y: 100, w: 122, h: 50 };
  const pres: Box = { x: 506, y: 164, w: 122, h: 50 };

  // lane container first so nodes sit on top
  out.push(`<rect x="${lane.x}" y="${lane.y}" width="${lane.w}" height="${lane.h}" rx="14" fill="#EFEDE6" stroke="${LINE}" stroke-width="1.5" stroke-dasharray="6 5"/>`,
    `<text x="${lane.x + lane.w / 2}" y="${lane.y + 20}" text-anchor="middle" class="mh-sub" fill="#4A5260">Also held</text>`);

  // edges
  arrow(`M235 32 V54`); arrow(`M235 94 V116`);
  out.push(`<path d="M235 156 V170 M44 170 H426 M44 170 V184 M139.5 170 V184 M235 170 V184 M330.5 170 V184 M426 170 V184" fill="none" stroke="${INK}" stroke-width="1.8"/>`);
  for (let i = 0; i < 5; i++) arrow(`M${i * 95.5 + 44} 180 V184`);
  arrow(`M435 136 H494`, true);

  // nodes
  let h = box('host', host, '#EFEDE6'); txt(host.x + 100, host.y + 19.5, 'Hosting environment', 'mh-t', h, 'middle'); if (h) tag(host);
  h = box('admin', admin); chipSvg(admin.x + 12, admin.y + 10.5, 'AD', h); txt(admin.x + 50, admin.y + 25, 'Master Administrator', 'mh-t', h); if (h) tag(admin);
  h = box('coordinator', coord); chipSvg(coord.x + 12, coord.y + 10.5, 'CO', h); txt(coord.x + 50, coord.y + 25, 'MDT Coordinator, per board', 'mh-t', h); if (h) tag(coord);
  SPECIALTIES.forEach((s, i) => {
    const b = spec(i); h = box(s.id, b);
    chipSvg(b.x + b.w / 2 - 14, b.y + 9, s.chip, h);
    txt(b.x + b.w / 2, b.y + 46, s.lines[0], 'mh-s', h, 'middle'); txt(b.x + b.w / 2, b.y + 60, s.lines[1], 'mh-s', h, 'middle');
    if (h) tag(b);
  });
  h = box('chair', chair); chipSvg(chair.x + 8, chair.y + 8, 'CH', h); txt(chair.x + 42, chair.y + 21, 'Board Chair', 'mh-s', h);
  txt(chair.x + 8, chair.y + 42, 'named per meeting', 'mh-sub', h); if (h) tag(chair);
  h = box('case-lead', lead); txt(lead.x + 61, lead.y + 22, 'Case Lead', 'mh-s', h, 'middle'); txt(lead.x + 61, lead.y + 38, 'per case', 'mh-sub', h, 'middle'); if (h) tag(lead);
  h = box('presenter', pres); txt(pres.x + 61, pres.y + 22, 'Radiology Presenter', 'mh-s', h, 'middle'); txt(pres.x + 61, pres.y + 38, 'per agenda case', 'mh-sub', h, 'middle'); if (h) tag(pres);

  const style = `<style>.mh-t{font:600 13px "Public Sans",sans-serif}.mh-s{font:600 11.5px "Public Sans",sans-serif}.mh-sub{font:500 10px "Public Sans",sans-serif}
.mh-chip{font:600 10.5px "JetBrains Mono",monospace}.mh-tag{font:600 9.5px "JetBrains Mono",monospace;fill:${ACC}}</style>`;
  const defs = `<defs><marker id="mh-ah" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 10 5 0 10z" fill="${INK}"/></marker>
<marker id="mh-ahd" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 10 5 0 10z" fill="${ACC}"/></marker></defs>`;
  const marked = highlight.length ? ` Marked "You are here": ${highlight.join(', ')}.` : '';
  return `<svg class="mini-h" viewBox="0 -14 640 276" role="img" aria-label="Mini user hierarchy: hosting environment, Master Administrator, MDT Coordinator, five voting specialties, and the extra roles Board Chair, Case Lead and Radiology Presenter.${marked}" xmlns="http://www.w3.org/2000/svg">${style}${defs}${out.join('')}</svg>`;
}

// ---------------------------------------------------------------------------------------------------------------
// Full chart: A3 landscape. Cards are absolutely positioned HTML; arrows are one SVG layer under them.
// ---------------------------------------------------------------------------------------------------------------

const W = 1587, H = 1122;

export function chartHtml(): string {
  const cards: string[] = [];
  const lines: string[] = [];
  const pills: string[] = [];
  const style = (b: Box) => `left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px`;
  const card = (b: Box, cls: string, html: string) => cards.push(`<div class="card ${cls}" style="${style(b)}">${html}</div>`);
  const pill = (x: number, y: number, label: string, cls = '') => pills.push(`<span class="pill ${cls}" style="left:${x}px;top:${y}px">${esc(label)}</span>`);
  const line = (d: string, dashed = false, head = true) =>
    lines.push(`<path d="${d}" class="${dashed ? 'ln dash' : 'ln'}" ${head ? `marker-end="url(#${dashed ? 'ahd' : 'ah'})"` : ''}/>`);
  const tag = (votes: boolean) => votes
    ? `<span class="vtag yes">${icon('check', 13)}Votes in live meetings</span>`
    : `<span class="vtag no">${icon('minus', 13)}Does not vote</span>`;
  const bullets = (items: string[]) => `<ul class="bl">${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`;
  const chip = (s: string, cls = '') => `<span class="chip ${cls}">${s}</span>`;

  // ---- tiers (left column, centred on x=596)
  const CX = 596;
  const t0: Box = { x: CX - 280, y: 164, w: 560, h: 72 };
  const t1: Box = { x: CX - 390, y: 282, w: 780, h: 104 };
  const t2: Box = { x: CX - 350, y: 432, w: 700, h: 118 };
  card(t0, 't0', `<div class="hd">${icon('server', 26)}<div><div class="tier">Tier 0</div><h3>Hosting environment</h3></div></div><p>Appoints the first administrator. Opens the registration code.</p>`);
  card(t1, 't1', `<div class="hd">${chip('AD')}<div><div class="tier">Tier 1</div><h3>Master Administrator</h3>${tag(false)}</div></div>
    ${bullets(['Appoints coordinators', 'Approves anyone', 'Manages boards, registration, settings and security', 'Read-only oversight of every board. Never votes or signs off.'])}`);
  card(t2, 't2', `<div class="hd">${chip('CO', 'light')}<div><div class="tier">Tier 2</div><h3>MDT Coordinator, per board</h3>${tag(false)}</div></div>
    ${bullets(['Creates and approves specialists on own boards', 'Schedules meetings', 'Names chair, deputy and presenters', 'Assigns case leads'])}`);
  line(`M${CX} ${t0.y + t0.h} V${t1.y}`); pill(CX, (t0.y + t0.h + t1.y) / 2, 'appoints');
  line(`M${CX} ${t1.y + t1.h} V${t2.y}`); pill(CX, (t1.y + t1.h + t2.y) / 2, 'appoints');

  // ---- tier 3: five voting specialties
  const specs = [
    ['MO', 'Medical Oncology', 'ECOG, treatment, labs'],
    ['SO', 'Surgical Oncology', 'Resectability, fitness, procedure'],
    ['RO', 'Radiation Oncology', 'Intent, technique, dose'],
    ['DR', 'Diagnostic Radiology', 'DICOM, RECIST, presents imaging'],
    ['MP', 'Molecular Pathology', 'Pathology, NGS, trials'],
  ];
  const T3Y = 628, T3H = 180, CW = 204, GAP = 17, X0 = 52;
  const busY = 604;
  const centres: number[] = [];
  specs.forEach(([c, name, does], i) => {
    const b: Box = { x: X0 + i * (CW + GAP), y: T3Y, w: CW, h: T3H };
    centres.push(b.x + CW / 2);
    card(b, 't3', `<div class="tier">Tier 3</div><div class="hd">${chip(c)}<h3>${esc(name)}</h3></div><p class="does">${esc(does)}</p>${tag(true)}`);
  });
  lines.push(`<path d="M${CX} ${t2.y + t2.h} V${busY} M${centres[0]} ${busY} H${centres[4]}" class="ln"/>`);
  centres.forEach((c) => line(`M${c} ${busY} V${T3Y}`));
  pill(CX, 578, 'approves');
  pills.push(`<span class="band-label" style="left:${X0}px;top:${T3Y - 52}px">Five voting specialties</span>`);

  // ---- overlay lane: roles held in addition
  const LX = 1176, LW = 359, IX = LX + 20, IW = LW - 40;
  const lane: Box = { x: LX, y: 164, w: LW, h: 644 };
  cards.push(`<div class="lane" style="${style(lane)}"><h3>Roles you hold in addition</h3><p>Held by specialists, on top of their specialty.</p></div>`);
  const A: Box = { x: IX, y: 236, w: IW, h: 66 };
  const B: Box = { x: IX, y: 350, w: IW, h: 78 };
  const C: Box = { x: IX, y: 476, w: IW, h: 96 };
  const D: Box = { x: IX, y: 620, w: IW, h: 36 };
  const E: Box = { x: IX, y: 692, w: 155, h: 108 };
  const F: Box = { x: IX + IW - 155, y: 692, w: 155, h: 108 };
  card(A, 'ln-card', `<div class="hd">${icon('flag', 20)}<h4>Chair-eligible flag</h4></div><p>Set on a specialist who may chair a meeting.</p>`);
  card(B, 'ln-card', `<div class="hd">${chip('CH')}<h4>Board Chair / Deputy Chair</h4></div><p>Named per meeting by the coordinator.</p>`);
  card(C, 'ln-card key', `<div class="hd">${icon('vote', 20)}<h4>Acting Chair</h4></div><p>The only person who can Sign Off &amp; Ratify. Only the original chair hands over.</p>`);
  card(D, 'ln-card end', `<div class="hd">${icon('check', 18)}<h4>Consensus Reached</h4></div>`);
  card(E, 'ln-card sm', `<div class="hd">${icon('user-check', 18)}<h4>Case Lead</h4></div><p>Per case. Any approved non-coordinator on the owning board.</p>`);
  card(F, 'ln-card sm', `<div class="hd">${icon('image', 18)}<h4>Radiology Presenter</h4></div><p>Per agenda case. Presents the imaging.</p>`);
  line(`M${IX + IW / 2} ${A.y + A.h} V${B.y}`, true); pill(IX + IW / 2, (A.y + A.h + B.y) / 2, 'named per meeting', 'on-lane');
  line(`M${IX + IW / 2} ${B.y + B.h} V${C.y}`, true); pill(IX + IW / 2, (B.y + B.h + C.y) / 2, 'hands over', 'on-lane');
  line(`M${IX + IW / 2} ${C.y + C.h} V${D.y}`, true); pill(IX + IW / 2, (C.y + C.h + D.y) / 2, 'signs off', 'on-lane');
  pills.push(`<span class="band-label" style="left:${IX}px;top:${E.y - 24}px">Per case and per agenda case</span>`);
  // coordinator -> lane, specialties -> lane
  const midY = t2.y + t2.h / 2;
  line(`M${t2.x + t2.w} ${midY} H${LX}`, true); pill((t2.x + t2.w + LX) / 2, midY - 24, 'schedules · names · assigns', 'on-line');
  line(`M${X0 + 5 * CW + 4 * GAP} ${T3Y + T3H / 2} H${LX}`, true);

  // ---- journey strip
  const JY = 874, JH = 132;
  lines.push(`<rect x="52" y="820" width="1483" height="4" rx="2" fill="url(#spec)"/>`);
  pills.push(`<h2 class="jt" style="left:52px;top:832px">How a person joins and moves through OncoBoard</h2>`);
  const widths = [150, 260, 210, 210, 160, 300];
  const GAPJ = 38;
  let jx = 52;
  const stage: Box[] = widths.map((w) => { const b = { x: jx, y: JY, w, h: JH }; jx += w + GAPJ; return b; });
  card(stage[0], 'st', `<div class="top"><span class="n">1</span><h4>Visitor</h4></div><p>No access yet. Opens the sign-in page.</p>`);
  card(stage[1], 'st', `<div class="top"><span class="n">2</span><h4>Gets an account</h4></div><p class="route">Registers with the board's code</p><p class="or">or</p><p class="route">Is created by a manager</p>`);
  card(stage[2], 'st', `<div class="top"><span class="n">3</span><h4>Pending approval</h4></div><p>Waits for an administrator, or the coordinator of that board, to approve.</p>`);
  card(stage[3], 'st', `<div class="top"><span class="n">4</span><h4>Temporary password</h4></div><p>Signs in with the temporary password they were given.</p>`);
  card(stage[4], 'st active', `<div class="top"><span class="n">5</span><h4>Active</h4></div><p>Full access for the role.</p>`);
  card(stage[5], 'st land', `<div class="top"><span class="n">6</span><h4>Lands by role</h4></div><ul class="lands"><li><b>Administrator</b>${icon('arrow-right', 13)}Administration</li><li><b>Chair</b>${icon('arrow-right', 13)}Board Schedule</li><li><b>Everyone else</b>${icon('arrow-right', 13)}Case Registry</li></ul>`);
  for (let i = 0; i < 5; i++) line(`M${stage[i].x + stage[i].w + 4} ${JY + JH / 2} H${stage[i + 1].x - 4}`);
  const act = stage[4];
  const BY = 1038, BH = 62, BW = 236;
  const lockB: Box = { x: act.x + act.w / 2 - 10 - BW, y: BY, w: BW, h: BH };
  const delB: Box = { x: act.x + act.w / 2 + 10, y: BY, w: BW, h: BH };
  card(lockB, 'br', `<div class="hd">${icon('lock', 17)}<h4>Locked</h4></div><p>8 failed sign-ins, for 15 minutes.</p>`);
  card(delB, 'br', `<div class="hd">${icon('ban', 17)}<h4>Deactivated or deleted</h4></div><p>Access ends.</p>`);
  const ax = act.x + act.w / 2;
  line(`M${ax} ${JY + JH} V${BY - 14} H${lockB.x + BW / 2} V${BY}`, true);
  line(`M${ax} ${JY + JH} V${BY - 14} H${delB.x + BW / 2} V${BY}`, true);

  // ---- legend (bottom left)
  const legend = `<div class="legend" style="left:52px;top:1034px">
    <div class="row"><span class="lg"><svg width="46" height="12" viewBox="0 0 46 12"><path d="M2 6h38" class="ln"/><path d="M38 1.5 45 6l-7 4.5z" fill="#0D1117"/></svg>Appoints or approves, one level down</span>
    <span class="lg"><svg width="46" height="12" viewBox="0 0 46 12"><path d="M2 6h38" class="ln dash"/><path d="M38 1.5 45 6l-7 4.5z" fill="#1D4ED8"/></svg>Extra role, named per meeting or per case</span></div>
    <div class="row"><span class="lg">${tag(true)}</span><span class="lg">${tag(false)}</span></div></div>`;

  const css = readTemplate('tokens.css') + '\n' + readTemplate('chart.css');
  return `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><title>OncoBoard MDT user hierarchy</title>
<meta name="viewport" content="width=device-width,initial-scale=1">${FONT_LINK}<style>${css}</style></head>
<body><main class="sheet" aria-label="OncoBoard MDT user hierarchy">
<div class="top-spectrum" aria-hidden="true"></div>
<header class="hdr">${brandLockup()}<h1>OncoBoard MDT user hierarchy</h1>
<p class="sub">Who appoints whom, who can do what, and how a person moves from visitor to active user.</p>
<div class="ver"><span class="mono">${esc(VERSION)} · ${esc(DATE_LONG)}</span><span>${esc(FICTION_NOTE)}</span></div></header>
<svg class="edges" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true"><defs>
<linearGradient id="spec" x1="0" x2="1"><stop offset="0" stop-color="#0284C7"/><stop offset=".25" stop-color="#7C3AED"/><stop offset=".5" stop-color="#DB2777"/><stop offset=".75" stop-color="#D97706"/><stop offset="1" stop-color="#059669"/></linearGradient>
<marker id="ah" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="8" markerHeight="8" orient="auto"><path d="M0 0 10 5 0 10z" fill="#0D1117"/></marker>
<marker id="ahd" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="8" markerHeight="8" orient="auto"><path d="M0 0 10 5 0 10z" fill="#1D4ED8"/></marker></defs>${lines.join('')}</svg>
${cards.join('\n')}${pills.join('')}${legend}
</main></body></html>`;
}
