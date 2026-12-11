// Builds the fictional cast and data for the guide screenshots through the real REST API of the scratch server.
// `node scripts/guides/fixture.mjs [--base http://localhost:3101]` -> docs/guides/.work/cast.json (accounts) and fixture.json (record ids).
// Everything is fictional and de-identified (MRN and initials only). Passwords are generated and only ever written to cast.json.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { DEFAULT_PORT, WORK, nodeUrl } from './serve.mjs';

export const CAST_FILE = path.join(WORK, 'cast.json');
export const FIXTURE_FILE = path.join(WORK, 'fixture.json');

// Seeded accounts that already fit a role: plain specialists (not chair, not administrator) and the board coordinator.
const SEEDED = { 'surg-onc': 'clin-surg-03', 'rad-onc': 'clin-radonc-04', radiology: 'clin-rad-02', pathology: 'clin-path-05', coordinator: 'clin-coord-06' };
const ROSTOVA = 'clin-med-01';

// Accounts created for the guides. The first four become approved specialists on Thoracic and Neuro.
const PEOPLE = {
  'med-onc': { fullName: 'Dr. Amara Okafor, MD', email: 'a.okafor@hospital.example', specialty: 'Medical Oncology', title: 'Attending Medical Oncologist', boards: ['Thoracic', 'Neuro'], chair: false },
  chair: { fullName: 'Dr. Tomas Reyes, MD, FACS', email: 't.reyes@hospital.example', specialty: 'Surgical Oncology', title: 'Chair, Thoracic and Neuro Tumour Boards', boards: ['Thoracic', 'Neuro'], chair: true },
  // The platform owner has no clinical role: registered, then made master administrator. Never approved as a specialist.
  admin: { fullName: 'Rohan Mehta, MSc', email: 'r.mehta@hospital.example', specialty: 'MDT Coordinator', title: 'Platform Administrator' },
  // Self-registered and waiting for approval (the "Clinical access pending" screen).
  'new-user': { fullName: 'Dr. Lena Moreau, MD', email: 'l.moreau@hospital.example', specialty: 'Radiation Oncology', title: 'Attending Radiation Oncologist' },
  // Created by an administrator with a temporary password (the "Change Temporary Password" screen).
  'new-user-temp': { fullName: 'Dr. Nikhil Rao, MD', email: 'n.rao@hospital.example', specialty: 'Diagnostic Radiology', title: 'Attending Radiologist', boards: ['Thoracic'], chair: false },
};

const password = () => `${crypto.randomBytes(15).toString('base64url')}!9a`;

async function call(base, token, method, route, body) {
  const res = await fetch(base + route, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${method} ${route} answered ${res.status}: ${data?.error ?? 'no detail'}`);
  return data;
}
const session = async (base, id) => (await call(base, null, 'POST', '/api/auth/demo-session', { clinicianId: id })).token;

const CASES = [
  { key: 'T1', mrn: 'ONC-2026-4201', initials: 'J.K.', age: 58, sex: 'Male', board: 'Thoracic', lead: 'med-onc', urgency: 'Urgent', ecog: 1, baseline: 42, t: 'T2a', n: 'N1', m: 'M0',
    dx: 'Left Lower Lobe Non-Small Cell Lung Adenocarcinoma', hist: 'Invasive Adenocarcinoma, Acinar-Predominant (TTF-1 positive)',
    summary: '58-year-old male ex-smoker with a 38 mm spiculated left lower lobe mass and a single ipsilateral hilar node on CT. EBUS confirms adenocarcinoma. Brain MRI is clear. Lung function is adequate for lobectomy. Referred for a decision on perioperative treatment.' },
  { key: 'T2', mrn: 'ONC-2026-4207', initials: 'R.T.', age: 71, sex: 'Female', board: 'Thoracic', lead: 'surg-onc', urgency: 'Priority', ecog: 2, baseline: 55, t: 'T3', n: 'N0', m: 'M0',
    dx: 'Right Upper Lobe Squamous Cell Carcinoma', hist: 'Squamous Cell Carcinoma, Moderately Differentiated',
    summary: '71-year-old female with a 55 mm right upper lobe mass abutting the chest wall and no nodal disease on PET-CT. Marginal lung function. Referred to decide between surgery and definitive radiotherapy.' },
  { key: 'T3', mrn: 'ONC-2026-4212', initials: 'A.M.', age: 66, sex: 'Male', board: 'Thoracic', lead: 'rostova', urgency: 'Routine', ecog: 1, baseline: 31, t: 'T1c', n: 'N2', m: 'M0',
    dx: 'Limited-Stage Small Cell Lung Carcinoma', hist: 'Small Cell Carcinoma (synaptophysin and CD56 positive)',
    summary: '66-year-old male with a 28 mm right hilar mass and ipsilateral mediastinal nodes. Brain MRI is clear. Referred to plan concurrent chemoradiation.' },
  { key: 'T4', mrn: 'ONC-2026-4216', initials: 'S.L.', age: 49, sex: 'Female', board: 'Thoracic', lead: 'med-onc', urgency: 'Routine', ecog: 0, baseline: 14, t: 'T1b', n: 'N0', m: 'M0',
    dx: 'Right Middle Lobe Typical Carcinoid Tumour', hist: 'Typical Carcinoid, Ki-67 below 2 percent',
    summary: '49-year-old female with a 14 mm endobronchial lesion found during investigation of recurrent chest infections. Registered and waiting for a board slot.' },
  { key: 'N1', mrn: 'ONC-2026-4221', initials: 'D.P.', age: 44, sex: 'Male', board: 'Neuro', lead: 'rad-onc', urgency: 'Priority', ecog: 1, baseline: 33, t: 'T3', n: 'N0', m: 'M0', stage: 'WHO Grade 3',
    dx: 'Left Temporal Anaplastic Astrocytoma, IDH-Mutant', hist: 'Anaplastic Astrocytoma, IDH-mutant, ATRX loss',
    summary: '44-year-old male with new seizures and a 33 mm non-enhancing left temporal lesion on MRI. Subtotal resection performed. Referred for adjuvant radiotherapy and chemotherapy planning.' },
  { key: 'N2', mrn: 'ONC-2026-4226', initials: 'E.V.', age: 37, sex: 'Female', board: 'Neuro', lead: 'rad-onc', urgency: 'Priority', ecog: 1, baseline: 22, t: 'T1', n: 'N0', m: 'M1', stage: 'Stage IV',
    dx: 'Solitary Brain Metastasis, Right Parietal Lobe', hist: 'Metastatic Carcinoma, breast origin',
    summary: '37-year-old female with a 22 mm solitary right parietal metastasis and controlled extracranial disease. Referred to decide between resection and stereotactic radiosurgery.' },
  { key: 'A1', mrn: 'ONC-2026-4230', initials: 'H.W.', age: 62, sex: 'Male', board: 'Neuro', lead: 'rad-onc', urgency: 'Routine', ecog: 0, baseline: 18, t: 'T1', n: 'N0', m: 'M0', stage: 'WHO Grade 1', archive: true,
    dx: 'Convexity Meningioma, WHO Grade 1', hist: 'Meningothelial Meningioma, WHO Grade 1',
    summary: '62-year-old male with a stable 18 mm convexity meningioma on two annual scans. Agreed surveillance only, so the case is archived.' },
];

/** Builds the cast and data once. Returns the cast; reuses an existing one when the database already holds it. */
export async function runFixture(rawBase = `http://localhost:${DEFAULT_PORT}`) {
  const base = nodeUrl(rawBase);
  fs.mkdirSync(WORK, { recursive: true });
  const admin = await session(base, ROSTOVA);
  const roster = (await call(base, admin, 'GET', '/api/auth/clinicians')).clinicians;

  if (roster.some((person) => person.email === PEOPLE['med-onc'].email)) {
    if (fs.existsSync(CAST_FILE)) { console.log('Fixture already present; kept it.'); return JSON.parse(fs.readFileSync(CAST_FILE, 'utf8')); }
    throw new Error('The database already holds the fixture accounts but cast.json is missing. Delete docs/guides/.work/guides.sqlite and run again.');
  }

  const cast = {};
  const entry = (id, person, pass) => ({ id, email: person.email, fullName: person.fullName, ...(pass ? { password: pass } : {}) });

  // Accounts. Self-registration is open in demo mode; the administrator then approves the roles.
  const register = async (person) => {
    const pass = password();
    const { clinician } = await call(base, null, 'POST', '/api/auth/register', { fullName: person.fullName, email: person.email, password: pass, specialty: person.specialty, title: person.title });
    return { id: clinician.id, pass };
  };
  for (const key of ['med-onc', 'chair']) {
    const person = PEOPLE[key];
    const made = await register(person);
    await call(base, admin, 'PATCH', `/api/auth/clinicians/${made.id}/access`, { specialty: person.specialty, approved: true, chair: person.chair, boards: person.boards });
    cast[key] = entry(made.id, person, made.pass);
  }
  const owner = await register(PEOPLE.admin);
  await call(base, admin, 'POST', `/api/admin/admins/${owner.id}`, { admin: true });
  cast.admin = entry(owner.id, PEOPLE.admin, owner.pass);
  const pending = await register(PEOPLE['new-user']);
  cast['new-user'] = entry(pending.id, PEOPLE['new-user'], pending.pass);
  const temp = PEOPLE['new-user-temp'];
  const created = await call(base, admin, 'POST', '/api/auth/clinicians', { fullName: temp.fullName, email: temp.email, title: temp.title, specialty: temp.specialty, boards: temp.boards, chair: temp.chair });
  cast['new-user-temp'] = entry(created.clinician.id, temp, created.temporaryPassword);
  for (const [persona, id] of Object.entries(SEEDED)) {
    const person = roster.find((candidate) => candidate.id === id);
    cast[persona] = { id, email: person.email, fullName: person.fullName };
  }

  const who = { rostova: ROSTOVA, ...Object.fromEntries(Object.entries(cast).map(([persona, value]) => [persona, value.id])) };
  const as = (persona) => session(base, who[persona]);
  const coordinator = await as('coordinator');

  // Cases, registered by the coordinator, each with a lead from the owning board.
  const ids = {};
  for (const item of CASES) {
    const { patientCase } = await call(base, coordinator, 'POST', '/api/cases', {
      leadClinicianId: who[item.lead], mrn: item.mrn, patientInitials: item.initials, age: item.age, sex: item.sex, organBoard: item.board,
      primaryDiagnosis: item.dx, histology: item.hist, tnmT: item.t, tnmN: item.n, tnmM: item.m, ...(item.stage ? { stageGroup: item.stage } : {}),
      ecog: item.ecog, urgency: item.urgency, clinicalSummary: item.summary, baselineSumMm: item.baseline,
    });
    ids[item.key] = patientCase.id;
    if (item.archive) await call(base, coordinator, 'POST', `/api/cases/${patientCase.id}/archive`);
  }

  // The seeded "live" meeting has no chair, so it is closed and a properly chaired one replaces it.
  try {
    const seeded = (await call(base, coordinator, 'GET', '/api/meetings')).meetings.find((meeting) => meeting.id === 'mtg-live-01');
    if (seeded?.roomStatus === 'Live') await call(base, coordinator, 'PATCH', `/api/meetings/${seeded.id}`, { roomStatus: 'Completed', revision: seeded.revision });
  } catch (err) { console.warn(`Could not close the seeded live meeting: ${err.message}`); }

  const day = 24 * 60 * 60 * 1000;
  const nextWeek = new Date(Date.now() + 7 * day);
  nextWeek.setUTCHours(9, 0, 0, 0);
  const agenda = (keys, minutes) => keys.map((key) => ({ caseId: ids[key], presenterId: SEEDED.radiology, allocatedMinutes: minutes }));
  const live = (await call(base, coordinator, 'POST', '/api/meetings', {
    title: 'Thoracic Oncology Tumour Board', organBoard: 'Thoracic', scheduledStart: new Date().toISOString(), durationMinutes: 90,
    chairId: who.chair, deputyId: ROSTOVA, agenda: agenda(['T1', 'T2', 'T3'], 20),
  })).meeting;
  const scheduled = (await call(base, coordinator, 'POST', '/api/meetings', {
    title: 'Neuro-Oncology Tumour Board', organBoard: 'Neuro', scheduledStart: nextWeek.toISOString(), durationMinutes: 60,
    chairId: who.chair, deputyId: ROSTOVA, agenda: agenda(['N1', 'N2'], 20),
  })).meeting;
  await call(base, coordinator, 'PATCH', `/api/meetings/${live.id}`, { roomStatus: 'Live', revision: live.revision });

  // Specialty contributions, then votes from four specialties and a saved consensus draft on the active case.
  const contribute = (persona, findings, recommendation) => as(persona).then((token) => call(base, token, 'PATCH', `/api/cases/${ids.T1}`, { revision: null, contribution: { findings, recommendation } }));
  await contribute('med-onc', 'ECOG 1. Marrow, kidney and liver function are adequate. No contraindication to immunotherapy.', 'Three cycles of neoadjuvant chemo-immunotherapy, then restage.');
  await contribute('radiology', '38 mm spiculated left lower lobe mass with a 14 mm ipsilateral hilar node. No distant disease on CT chest, abdomen and pelvis.', 'Resectable on imaging. Repeat the brain MRI before surgery.');
  await contribute('pathology', 'Adenocarcinoma, acinar-predominant. EGFR, ALK and ROS1 negative on the NGS panel. PD-L1 55 percent TPS.', 'No actionable driver. Immunotherapy is appropriate.');
  const surgery = 'Neoadjuvant Chemo-Immunotherapy + Surgical Resection';
  for (const [persona, option, rationale] of [
    ['med-onc', surgery, 'Resectable stage IIB disease with high PD-L1 and no driver mutation.'],
    ['surg-onc', surgery, 'Lobectomy is feasible after restaging and lung function is adequate.'],
    ['pathology', surgery, 'Biomarkers support immunotherapy and no targeted option applies.'],
    ['radiology', 'Clinical Trial Enrollment / Molecularly Guided Protocol', 'Offer trial screening if the hilar node is confirmed on restaging.'],
  ]) await call(base, await as(persona), 'POST', `/api/cases/${ids.T1}/votes`, { meetingId: live.id, optionLabel: option, rationale });
  await call(base, await as('chair'), 'PUT', `/api/cases/${ids.T1}/consensus-draft`, {
    meetingId: live.id, revision: null, primaryRecommendation: surgery, stagingConfirmed: 'AJCC 8 T2a N1 M0 (Stage IIB)',
    clinicalRationale: 'Resectable stage IIB disease with PD-L1 55 percent and no actionable driver. Three cycles of chemo-immunotherapy, restage, then lobectomy with nodal dissection.',
    clinicalTrialRecommended: 'Screen for a perioperative immunotherapy trial.',
    followUpActions: [
      { specialty: 'Medical Oncology', task: 'Start cycle 1 and book the restaging CT.', dueWindow: 'Within 2 weeks' },
      { specialty: 'Surgical Oncology', task: 'Pre-operative assessment and lung function tests.', dueWindow: 'Within 4 weeks' },
    ],
  });

  await call(base, admin, 'PATCH', '/api/admin/settings', { announcement: { text: 'The Thursday tumour board moves to 08:00 next week because of the public holiday.', level: 'info', active: true } });

  fs.writeFileSync(CAST_FILE, JSON.stringify(cast, null, 2));
  fs.writeFileSync(FIXTURE_FILE, JSON.stringify({ cases: ids, meetings: { live: live.id, scheduled: scheduled.id } }, null, 2));
  console.log(`Fixture ready: ${Object.keys(cast).length} accounts, ${Object.keys(ids).length} cases (1 archived), live meeting ${live.id}, scheduled meeting ${scheduled.id}.`);
  return cast;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const args = process.argv.slice(2);
  await runFixture(args.includes('--base') ? args[args.indexOf('--base') + 1] : undefined);
}
