// Adds the states the first fixture lacked, on the scratch database only: an archived session, a stored CT series,
// a pending and a locked account, a multi-board clinician, a second administrator and a stored registration code.
// `node scripts/guides/topup.mjs [--base http://localhost:3101]`. Safe to re-run: it skips what exists.
import crypto from 'node:crypto';
import fs from 'node:fs';
import { CAST_FILE, FIXTURE_FILE } from './fixture.mjs';
import { DEFAULT_PORT, nodeUrl } from './serve.mjs';

const base = nodeUrl(process.argv.includes('--base') ? process.argv[process.argv.indexOf('--base') + 1] : `http://localhost:${DEFAULT_PORT}`);
const call = async (token, method, route, body, raw) => {
  const res = await fetch(base + route, { method, headers: { ...(raw ? {} : { 'Content-Type': 'application/json' }), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${method} ${route} answered ${res.status}: ${data?.error ?? ''}`);
  return data;
};
const session = async (id) => (await call(null, 'POST', '/api/auth/demo-session', { clinicianId: id })).token;
const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : '';
const step = async (label, fn) => { if (only && !label.includes(only)) return; try { await fn(); console.log(`ok: ${label}`); } catch (err) { console.warn(`skipped: ${label} (${err.message})`); } };

// ---- a small synthetic chest CT (fictional): body, lungs, spine and a left lower lobe nodule ----
const el = (group, elem, vr, value) => {
  const v = Buffer.isBuffer(value) ? value : Buffer.from(value, 'latin1');
  const padded = v.length % 2 ? Buffer.concat([v, Buffer.from(vr === 'UI' ? '\0' : ' ')]) : v;
  const head = Buffer.alloc(['OB', 'OW'].includes(vr) ? 12 : 8);
  head.writeUInt16LE(group, 0); head.writeUInt16LE(elem, 2); head.write(vr, 4, 'latin1');
  if (['OB', 'OW'].includes(vr)) head.writeUInt32LE(padded.length, 8); else head.writeUInt16LE(padded.length, 6);
  return Buffer.concat([head, padded]);
};
const us = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
function slice(index, total, seriesUid, studyUid) {
  const N = 256; const px = Buffer.alloc(N * N * 2); let seed = 7 + index * 131;
  const noise = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed % 41) - 20; };
  const inside = (x, y, cx, cy, rx, ry) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
  const nodule = [0, 5, 9, 12, 9, 5][index] ?? 0;
  for (let y = 0; y < N; y += 1) for (let x = 0; x < N; x += 1) {
    let hu = -1000;
    if (inside(x, y, 128, 128, 108, 82)) hu = -90;               // subcutaneous fat
    if (inside(x, y, 128, 128, 98, 72)) hu = 45;                 // chest wall and mediastinum
    if (inside(x, y, 82, 126, 40, 54) || inside(x, y, 174, 126, 40, 54)) hu = -820; // lungs
    if (inside(x, y, 128, 118, 24, 28)) hu = 60;                 // heart and great vessels
    if (inside(x, y, 128, 186, 15, 15)) hu = 320;                // vertebral body
    if (nodule && inside(x, y, 96, 146, nodule, nodule)) hu = 28; // left lower lobe nodule
    hu += hu > -900 ? noise() : noise() / 4;
    px.writeUInt16LE(Math.max(0, Math.min(65535, Math.round(hu + 1024))), (y * N + x) * 2);
  }
  const sopUid = `1.2.826.0.1.3680043.8.498.${crypto.randomInt(1e9, 9e9)}.${index + 1}`;
  const ds = [
    el(0x0008, 0x0016, 'UI', '1.2.840.10008.5.1.4.1.1.2'), el(0x0008, 0x0018, 'UI', sopUid), el(0x0008, 0x0060, 'CS', 'CT'),
    el(0x0008, 0x103e, 'LO', 'Chest CT with contrast'), el(0x0010, 0x0010, 'PN', 'K^J'), el(0x0010, 0x0020, 'LO', 'ONC-2026-4201'),
    el(0x0020, 0x000d, 'UI', studyUid), el(0x0020, 0x000e, 'UI', seriesUid), el(0x0020, 0x0013, 'IS', String(index + 1)),
    el(0x0020, 0x1041, 'DS', String(-60 + index * 5)),
    el(0x0028, 0x0002, 'US', us(1)), el(0x0028, 0x0004, 'CS', 'MONOCHROME2'), el(0x0028, 0x0010, 'US', us(N)), el(0x0028, 0x0011, 'US', us(N)),
    el(0x0028, 0x0030, 'DS', '0.8\\0.8'), el(0x0028, 0x0100, 'US', us(16)), el(0x0028, 0x0101, 'US', us(16)), el(0x0028, 0x0102, 'US', us(15)), el(0x0028, 0x0103, 'US', us(0)),
    el(0x0028, 0x1050, 'DS', '40'), el(0x0028, 0x1051, 'DS', '400'), el(0x0028, 0x1052, 'DS', '-1024'), el(0x0028, 0x1053, 'DS', '1'),
    el(0x7fe0, 0x0010, 'OW', px),
  ];
  const meta = [el(0x0002, 0x0001, 'OB', Buffer.from([0, 1])), el(0x0002, 0x0002, 'UI', '1.2.840.10008.5.1.4.1.1.2'), el(0x0002, 0x0003, 'UI', sopUid), el(0x0002, 0x0010, 'UI', '1.2.840.10008.1.2.1'), el(0x0002, 0x0012, 'UI', '1.2.826.0.1.3680043.8.498.1')];
  const metaBody = Buffer.concat(meta);
  const len = Buffer.alloc(12); len.writeUInt16LE(2, 0); len.writeUInt16LE(0, 2); len.write('UL', 4, 'latin1'); len.writeUInt16LE(4, 6); len.writeUInt32LE(metaBody.length, 8);
  return Buffer.concat([Buffer.alloc(128), Buffer.from('DICM'), len, metaBody, ...ds]);
}

const cast = JSON.parse(fs.readFileSync(CAST_FILE, 'utf8'));
const fixture = JSON.parse(fs.readFileSync(FIXTURE_FILE, 'utf8'));
const admin = await session('clin-med-01');
const coordinator = await session(cast.coordinator.id);
const pw = () => `${crypto.randomBytes(15).toString('base64url')}!9a`;
cast.extra ??= {};
const roster = async () => (await call(admin, 'GET', '/api/auth/clinicians')).clinicians;
const coordBoards = (await roster()).find((c) => c.id === cast.coordinator.id)?.boards ?? [];
console.log(`coordinator boards: ${coordBoards.join(', ')}`);

await step('archived session', async () => {
  const meeting = (await call(coordinator, 'POST', '/api/meetings', {
    title: 'Thoracic Follow-up Board (cancelled)', organBoard: 'Thoracic', scheduledStart: new Date(Date.now() + 21 * 864e5).toISOString(), durationMinutes: 60,
    chairId: cast.chair.id, deputyId: 'clin-med-01', agenda: [{ caseId: fixture.cases.T4, presenterId: 'clin-rad-02', allocatedMinutes: 20 }],
  })).meeting;
  await call(coordinator, 'POST', `/api/meetings/${meeting.id}/archive`);
});

await step('stored CT series', async () => {
  const radiology = await session('clin-rad-02');
  const series = `1.2.826.0.1.3680043.8.498.${crypto.randomInt(1e9, 9e9)}`; const study = `1.2.826.0.1.3680043.8.498.${crypto.randomInt(1e9, 9e9)}`;
  // T1 is the active board case; T4 is the first case in the registry, which the radiology tours open.
  for (const key of ['T1', 'T4']) for (let i = 0; i < 6; i += 1) await call(radiology, 'POST', `/api/cases/${fixture.cases[key]}/dicom?name=chest-ct-${i + 1}.dcm&i=${i + 1}&n=6`, undefined, slice(i, 6, series, study));
});

const make = async (key, person, extra) => {
  if (cast.extra[key]) return cast.extra[key];
  const made = (await call(admin, 'POST', '/api/auth/clinicians', person)).clinician;
  cast.extra[key] = { id: made.id, email: person.email, fullName: person.fullName };
  return cast.extra[key];
};
await step('pending account on Thoracic', async () => {
  const p = await make('pending', { fullName: 'Dr. Inès Alvarez, MD', email: 'i.alvarez@hospital.example', title: 'Attending Medical Oncologist', specialty: 'Medical Oncology', boards: ['Thoracic'], chair: false });
  await call(admin, 'PATCH', `/api/auth/clinicians/${p.id}/access`, { specialty: 'Medical Oncology', approved: false, chair: false, boards: ['Thoracic'] });
});
await step('multi-board clinician', async () => {
  const other = (await roster()).find((c) => c.id !== cast.coordinator.id && !coordBoards.includes('Breast')) ? 'Breast' : 'Heme';
  await make('multi', { fullName: 'Dr. Samuel Osei, MD', email: 's.osei@hospital.example', title: 'Attending Surgical Oncologist', specialty: 'Surgical Oncology', boards: ['Thoracic', other], chair: false });
});
await step('locked account', async () => {
  const p = await make('locked', { fullName: 'Dr. Mei Tanaka, MD', email: 'm.tanaka@hospital.example', title: 'Attending Radiation Oncologist', specialty: 'Radiation Oncology', boards: ['Thoracic'], chair: false });
  for (let i = 0; i < 9; i += 1) await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: p.email, password: pw() }) });
});
await step('second administrator', async () => {
  const p = await make('admin2', { fullName: 'Dr. Kwame Boateng, MD', email: 'k.boateng@hospital.example', title: 'Deputy Platform Administrator', specialty: 'Medical Oncology', boards: ['Thoracic'], chair: false });
  await call(admin, 'POST', `/api/admin/admins/${p.id}`, { admin: true });
});
await step('stored registration code', () => call(admin, 'POST', '/api/admin/registration/rotate', {}));

fs.writeFileSync(CAST_FILE, JSON.stringify(cast, null, 2));
console.log('Top-up finished.');
