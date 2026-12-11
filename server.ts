import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import dicomParser from 'dicom-parser';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import {
  burnPasswordCheck,
  clearFailures,
  createSession,
  hashPassword,
  isLocked,
  purgeExpiredSessions,
  recordFailure,
  requireAuth,
  revokeAllSessions,
  revokeOtherSessions,
  revokeSession,
  verifyPassword,
  type AuthenticatedRequest,
} from './server/auth';
import {
  db,
  mapAnnotationRow,
  mapAuditRow,
  mapCaseRow,
  mapClinicianRow,
  mapDicomRow,
  mapMeetingRow,
  mapMessageRow,
  mapVoteRow,
  SEED_DEMO_PASSWORD,
} from './server/db';
import {
  analyzeDicomSliceSnapshot,
  answerCaseQuestion,
  draftConsensusMinutes,
  synthesizeCaseClinicalSupport,
} from './server/ai';
import {
  archivesBoard, canReadCase, canReadRoom, canReadRoomCase, isActingChair, isCoordinator, isRadiologist,
  isSpecialist, leadsCase, loadCase, loadMeeting, managesBoard, managesMeeting, readMeeting, visibleMeeting,
} from './server/access';
import { registerAdminRoutes } from './server/admin';
import { getRegistrationState, getSettings, registrationCodeMatches, selfRegistrationAllowed } from './server/settings';
import { boardHub } from './server/ws';
import { allBoardNames, getBoardRecord, isActiveBoard, isKnownBoard, usesLungStaging } from './src/lib/boardRegistry';
import { buildDiagnosisTrendsByOrgan, buildMdtThroughputSeries, buildProcessingTimeMetrics, formatAnalyticsCsv } from './src/lib/clinicalAnalytics';
import { canManageClinicians } from './src/lib/access';
import { cleanSpecialtyFields } from './src/lib/specialtyFields';
import { calculateConsensusQuorum, deriveStageGroup, formatConsensusReportText } from './src/lib/clinicalRules';
import type {
  Clinician,
  ClinicianManagement,
  MdtMeeting,
  CaseUrgency,
  ConsensusPlan,
  DicomPresetKey,
  OrganBoard,
  PatientCase,
  SpecialtyRole,
} from './src/types';

// `node server.js` is the production entry. If the host forgot NODE_ENV, never fall into the dev/demo defaults.
if (path.basename(process.argv[1] ?? '') === 'server.js') process.env.NODE_ENV ||= 'production';

const VALID_URGENCIES = new Set<CaseUrgency>(['Routine', 'Priority', 'Urgent']);
const VALID_ROLES = new Set<SpecialtyRole>([
  'Medical Oncology',
  'Surgical Oncology',
  'Radiation Oncology',
  'Diagnostic Radiology',
  'Molecular Pathology',
  'MDT Coordinator',
]);

const VALID_SEX = new Set(['Female', 'Male', 'Other']);
const VALID_MESSAGE_TAGS = new Set([
  'General',
  'Radiology Finding',
  'Pathology Update',
  'Action Item',
  'Urgent Handoff',
]);

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function textFields(input: unknown, fields: string[]): input is Record<string, unknown> {
  return isPlainObject(input) && fields.every((name) => typeof input[name] === 'string' && (input[name] as string).length <= 2000);
}

function structuredCaseData(key: string, input: unknown): boolean {
  const validRows = (rows: unknown, check: (row: unknown) => boolean) =>
    Array.isArray(rows) && rows.length <= 200 && rows.every(check);
  if (key === 'treatmentHistory') return validRows(input, (row) => textFields(row, ['date', 'modality', 'regimen', 'outcome']));
  if (key === 'labs') {
    return validRows(input, (row) => textFields(row, ['name', 'value', 'unit', 'referenceRange', 'flag'])
      && ['Normal', 'Elevated', 'Critical', 'Low'].includes(String((row as Record<string, unknown>).flag)));
  }
  if (key === 'pathology') {
    return textFields(input, ['specimenId', 'biopsyDate', 'biopsySite', 'histology', 'grade', 'margins', 'pathologistNote'])
      && validRows(input.ihcMarkers, (row) => textFields(row, ['marker', 'result', 'interpretation']));
  }
  return textFields(input, ['assayName', 'msiStatus', 'pdL1Score']) && ['MSS', 'MSI-H', 'Indeterminate'].includes(String(input.msiStatus))
    && typeof input.tmbMutPerMb === 'number' && Number.isFinite(input.tmbMutPerMb) && input.tmbMutPerMb >= 0
    && validRows(input.mutations, (row) => textFields(row, ['gene', 'variant', 'tier', 'actionableTherapy'])
      && ['Tier I-A', 'Tier I-B', 'Tier II-C', 'Tier III'].includes(String(row.tier))
      && typeof row.vafPercent === 'number' && Number.isFinite(row.vafPercent) && row.vafPercent >= 0 && row.vafPercent <= 100)
    && validRows(input.trialMatches, (row) => textFields(row, ['nctId', 'title', 'phase', 'eligibilityStatus', 'biomarkerMatch'])
      && ['Eligible', 'Screen Required', 'Ineligible'].includes(String(row.eligibilityStatus)));
}

// Full error text (which can include SQL) goes to the server log; production clients get the generic line.
function fail(res: express.Response, err: unknown, fallback: string): void {
  console.error(`[api] ${fallback}`, err);
  const detail = err instanceof Error ? err.message : fallback;
  res.status(500).json({ error: process.env.NODE_ENV === 'production' ? fallback : detail });
}

function isDuplicateKey(err: unknown): boolean {
  const code = String((err as { code?: unknown })?.code ?? '');
  return code === 'ER_DUP_ENTRY' || code.startsWith('SQLITE_CONSTRAINT');
}

// Writes against a missing or archived case would otherwise create orphan rows.
async function caseExists(id: string, lock = false): Promise<boolean> {
  return Boolean(await db.queryOne('SELECT id FROM patient_cases WHERE id = ? AND archived_at IS NULL AND consensus_json IS NULL' + (lock ? db.forUpdate() : ''), [id]));
}

const VALID_LESION_TYPES = new Set(['Target (RECIST)', 'Non-Target', 'New Lesion', 'ROI Note']);

// Each board carries its imaging preset; the administrator picks it when creating the board.
function mapBoardToPreset(board: OrganBoard): DicomPresetKey {
  return getBoardRecord(board)?.dicomPreset ?? 'thoracic_ct';
}

// Demo mode (auto sign-in, clinician switching, seeded password) is on for local dev and
// off in production unless DEMO_MODE=true is set in the hosting panel.
const DEMO_MODE = process.env.DEMO_MODE === 'true' || process.env.NODE_ENV !== 'production';
const ACCESS_OWNER_EMAIL = process.env.ACCESS_OWNER_EMAIL?.trim().toLowerCase();
const ACCESS_OWNER_CODE = process.env.ACCESS_OWNER_CODE?.trim() ?? '';
const ACCESS_ADMIN_ID = process.env.ACCESS_ADMIN_ID?.trim();
const REGISTRATION_CODE = process.env.REGISTRATION_CODE?.trim() ?? '';

// A master administrator without a clinical role oversees every board read-only and runs the platform;
// anything that edits clinical content, votes or signs off stays with clinicians.
function adminMayCall(method: string, route: string): boolean {
  if (/^\/(admin|meta)(\/|$)/.test(route) || ['/audit', '/system/status'].includes(route)) return true;
  if (method === 'GET' || method === 'HEAD') return /^\/(cases|meetings|messages|dicom)(\/|$)/.test(route);
  return method === 'POST' && (/^\/(cases|meetings)\/[^/]+\/(archive|restore)$/.test(route) || /^\/cases\/[^/]+\/lead$/.test(route) || route === '/analytics/export');
}

async function ownerEnrolled(): Promise<boolean> {
  if (!ACCESS_OWNER_EMAIL) return false;
  const row = await db.queryOne('SELECT access_json FROM clinicians WHERE email = ?', [ACCESS_OWNER_EMAIL]);
  return JSON.parse(String(row?.access_json || '{}')).owner === true;
}

async function logAudit(
  actor: { id: string; fullName: string; specialty: SpecialtyRole },
  action: string,
  resourceType: string,
  resourceId: string,
  detail: string,
  clinicianBoards?: OrganBoard[],
): Promise<void> {
  await db.execute(
    `INSERT INTO audit_logs (
      id, actor_id, actor_name, actor_specialty, action, resource_type, resource_id, detail, created_at, clinician_boards_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      `aud-${crypto.randomUUID().slice(0, 16)}`,
      actor.id,
      actor.fullName,
      actor.specialty,
      action,
      resourceType,
      resourceId,
      detail,
      new Date().toISOString(),
      clinicianBoards ? JSON.stringify(clinicianBoards) : null,
    ],
  );
}

function deny(res: express.Response, status = 403): false {
  res.status(status).json({ error: status === 404 ? 'Record not found.' : 'You do not have permission for this action.' });
  return false;
}

// Any board that exists, archived or not: memberships and referrals to an archived board stay valid.
function boardList(input: unknown): OrganBoard[] | null {
  if (!Array.isArray(input) || !input.every((board) => isKnownBoard(board))) return null;
  return [...new Set(input)] as OrganBoard[];
}

async function clinicianById(id: unknown, lock = false): Promise<Clinician | null> {
  if (typeof id !== 'string' || id.length > 64) return null;
  const row = await db.queryOne('SELECT * FROM clinicians WHERE id = ? AND disabled_at IS NULL' + (lock ? db.forUpdate() : ''), [id]);
  return row ? mapClinicianRow(row) : null;
}

async function loadAccessRoster(): Promise<void> {
  const raw = process.env.ACCESS_ROSTER_JSON;
  if (!raw) return;
  let roster: unknown;
  try { roster = JSON.parse(raw); }
  catch { throw new Error('Invalid access roster configuration'); }
  if (!Array.isArray(roster) || (!ACCESS_ADMIN_ID && !ACCESS_OWNER_EMAIL)) throw new Error('Invalid access roster configuration');
  const admin = ACCESS_ADMIN_ID ? await clinicianById(ACCESS_ADMIN_ID) : null;
  if (ACCESS_ADMIN_ID && !admin) throw new Error('Access administrator could not be found');
  const actor = admin ?? { id: 'access-bootstrap', fullName: 'Access roster', specialty: 'MDT Coordinator' as const };
  await db.transaction(async () => {
    const seen = new Set<string>();
    for (const entry of roster) {
      const boards = boardList(entry?.boards);
      const id = entry?.id;
      if (typeof id !== 'string' || id.length > 64 || seen.has(id) || !boards?.length || !VALID_ROLES.has(entry.specialty)
        || typeof entry.chair !== 'boolean' || (entry.chair && entry.specialty === 'MDT Coordinator')) {
        throw new Error('Invalid access roster entry');
      }
      seen.add(id);
      const row = await db.queryOne('SELECT access_json, disabled_at FROM clinicians WHERE id = ?' + db.forUpdate(), [id]);
      if (!row) throw new Error('Invalid access roster entry');
      // A disabled or deleted clinician must not stop the whole app from booting.
      if (row.disabled_at != null) {
        console.warn(`[access] Roster entry ${id} is disabled and was skipped.`);
        continue;
      }
      if (row.access_json != null) continue;
      await db.execute('UPDATE clinicians SET specialty = ?, access_json = ? WHERE id = ?', [
        entry.specialty, JSON.stringify({ approved: true, boards, chair: entry.chair }), id,
      ]);
      await revokeAllSessions(id);
      await logAudit(actor, 'ACCESS_ROSTER_IMPORTED', 'clinician', id, 'Applied approved role and board memberships.');
    }
  });
}

async function bootstrap(): Promise<void> {
  await db.init();
  await loadAccessRoster();

  const app = express();
  app.disable('x-powered-by');
  app.enable('case sensitive routing');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    if (process.env.NODE_ENV === 'production') {
      res.setHeader('Strict-Transport-Security', 'max-age=15552000');
    }
    next();
  });
  // Clinical data must never be cached by a browser or intermediary.
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  // Only the DICOM snapshot route needs a large body; everything else is capped at 1 MB.
  // Sign-in is checked first so an anonymous caller cannot make the server buffer 10 MB.
  app.use('/api/ai/dicom-assist', requireAuth, express.json({ limit: '10mb' }));
  app.use(express.json({ limit: '1mb' }));

  app.use('/api', async (req: AuthenticatedRequest, res, next) => {
    if (req.path === '/health' || req.path.startsWith('/auth/')) return next();
    await requireAuth(req, res, () => {
      void (async () => {
        const actor = req.clinician!;
        if (!actor.accessApproved && !(actor.isAccessAdmin && adminMayCall(req.method, req.path))) return deny(res);
        const caseMatch = req.path.match(/^\/cases\/([^/]+)/);
        const aiCase = req.path.startsWith('/ai/') ? String(req.body?.caseId ?? '') : null;
        if (caseMatch || aiCase !== null) {
          const patientCase = await loadCase(caseMatch ? decodeURIComponent(caseMatch[1]) : aiCase!);
          if (!patientCase || !canReadCase(actor, patientCase)) return deny(res, 404);
        }
        const meetingMatch = req.path.match(/^\/meetings\/([^/]+)/);
        if (meetingMatch) {
          const meeting = await loadMeeting(decodeURIComponent(meetingMatch[1]));
          if (!meeting || !await canSeeMeeting(actor, meeting)) return deny(res, 404);
        }
        next();
      })().catch((err) => err instanceof URIError ? deny(res, 404) : fail(res, err, 'Access check failed'));
    });
  });

  // Public liveness probe for the host / uptime monitors. It reveals nothing beyond up or down.
  app.get('/api/health', async (_req, res) => {
    try {
      await db.queryOne('SELECT 1 AS ok');
      res.json({ ok: true });
    } catch (err) {
      console.error('[api] Health check failed', err);
      res.status(503).json({ ok: false });
    }
  });

  // --- Health & Hostinger MySQL / SQLite System Status ---
  app.get('/api/system/status', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.clinician!.isAccessAdmin) return deny(res);
      const info = await db.getSystemInfo();
      res.json({
        ...info,
        aiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      });
    } catch (err) {
      fail(res, err, 'Status check failed');
    }
  });

  // --- Clinician Auth Routes ---
  // Public: tells the sign-in screen which options this server allows.
  app.get('/api/auth/config', async (_req, res) => {
    try {
      // The owner tab stays until the owner account exists; after that only the in-app registration switch decides.
      const ownerPending = Boolean(ACCESS_OWNER_EMAIL && ACCESS_OWNER_CODE.length >= 32) && !await ownerEnrolled();
      res.json({ demoMode: DEMO_MODE, registrationOpen: ownerPending || await selfRegistrationAllowed(REGISTRATION_CODE, DEMO_MODE) });
    } catch (err) {
      fail(res, err, 'Failed to load sign-in options');
    }
  });

  app.get('/api/auth/clinicians', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const rows = await db.query('SELECT * FROM clinicians WHERE deleted_at IS NULL ORDER BY is_chair DESC, full_name ASC');
      const actor = req.clinician!;
      if (req.query.manage === '1') {
        if (!canManageClinicians(actor)) return deny(res);
        const clinicians = rows.map(mapClinicianRow).flatMap((candidate) => {
          const management = clinicianManagement(actor, candidate);
          const locked = isLocked(`login-id:${candidate.id}`) || isLocked(`login:${candidate.email.toLowerCase()}`);
          if (actor.isAccessAdmin) return [{ ...candidate, management, locked }];
          if (candidate.isAccessAdmin || !candidate.boards.some((board) => actor.boards.includes(board))) return [];
          return [{ ...candidate, management, locked, boards: candidate.boards.filter((board) => actor.boards.includes(board)) }];
        });
        return res.json({ clinicians });
      }
      const clinicians = rows.map(mapClinicianRow).flatMap((candidate) => {
        if (actor.isAccessAdmin || actor.id === candidate.id) return [candidate];
        if (!actor.accessApproved || candidate.disabledAt || !candidate.accessApproved) return [];
        const boards = candidate.boards.filter((board) => actor.boards.includes(board));
        return boards.length ? [{ ...candidate, boards, email: '', isAccessAdmin: false, mustChangePassword: undefined }] : [];
      });
      res.json({ clinicians });
    } catch (err) {
      fail(res, err, 'Failed to load clinicians');
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    try {
      const email = String(req.body?.email ?? '').trim().toLowerCase();
      const password = String(req.body?.password ?? '');
      if (!email || !password) {
        res.status(400).json({ error: 'Email and password are required.' });
        return;
      }
      // Registration caps these, so a longer value cannot be a real account; it must not become a lockout key.
      if (email.length > 190 || password.length > 200) {
        res.status(401).json({ error: 'Invalid clinician email or password.' });
        return;
      }
      if (!DEMO_MODE && password === SEED_DEMO_PASSWORD) {
        res.status(401).json({ error: 'The shared demo password is disabled on this server. Ask your administrator to reset your account.' });
        return;
      }

      const lockKey = `login:${email}`;
      if (isLocked(lockKey)) {
        res.status(429).json({ error: 'Too many failed sign-in attempts. Try again in 15 minutes.' });
        return;
      }

      const row = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM clinicians WHERE LOWER(email) = ?',
        [email],
      );
      // MySQL collations can match one account from differently spelled emails, so the account id is locked too.
      const idLockKey = row ? `login-id:${String(row.id)}` : null;
      if (idLockKey && isLocked(idLockKey)) {
        res.status(429).json({ error: 'Too many failed sign-in attempts. Try again in 15 minutes.' });
        return;
      }
      const passwordOk = row ? verifyPassword(password, String(row.password_hash)) : (burnPasswordCheck(password), false);
      if (!row || !passwordOk) {
        recordFailure(lockKey);
        if (idLockKey) recordFailure(idLockKey);
        res.status(401).json({ error: 'Invalid clinician email or password.' });
        return;
      }

      // Checked after the password so a stranger cannot probe which accounts exist or are disabled.
      if (row.disabled_at) {
        res.status(403).json({ error: 'This account has been deactivated. Contact your MDT administrator.' });
        return;
      }

      const signedIn = await db.transaction(async () => {
        const current = await db.queryOne('SELECT * FROM clinicians WHERE id = ?' + db.forUpdate(), [String(row.id)]);
        if (!current || current.disabled_at || current.password_hash !== row.password_hash) return null;
        const clinician = mapClinicianRow(current);
        return { ...(await createSession(clinician)), clinician };
      });
      if (!signedIn) return res.status(401).json({ error: 'Account credentials changed. Sign in again.' });
      clearFailures(lockKey);
      if (idLockKey) clearFailures(idLockKey);
      res.json(signedIn);
    } catch (err) {
      fail(res, err, 'Login failed');
    }
  });

  app.post('/api/auth/register', async (req, res) => {
    try {
      const fullName = String(req.body?.fullName ?? '').trim();
      const email = String(req.body?.email ?? '').trim().toLowerCase();
      const password = String(req.body?.password ?? '');
      const specialty = String(req.body?.specialty ?? '') as SpecialtyRole;
      const title = String(req.body?.title ?? 'Attending Specialist').trim();
      const ownerRegistration = Boolean(ACCESS_OWNER_EMAIL && email === ACCESS_OWNER_EMAIL);
      if (ownerRegistration) {
        const lock = 'owner-enrolment';
        if (isLocked(lock)) return res.status(429).json({ error: 'Try again in 15 minutes.' });
        const supplied = Buffer.from(String(req.body?.registrationCode ?? ''));
        const ownerCode = Buffer.from(ACCESS_OWNER_CODE);
        if (ownerCode.length < 32 || supplied.length !== ownerCode.length || !crypto.timingSafeEqual(supplied, ownerCode)) {
          recordFailure(lock);
          return deny(res);
        }
      } else {
        if (!await selfRegistrationAllowed(REGISTRATION_CODE, DEMO_MODE)) {
          res.status(403).json({ error: 'Registration is closed on this server. Ask your administrator for an account.' });
          return;
        }
        if (!DEMO_MODE) {
          // One shared bucket: stops anyone guessing the registration code, whatever IP they claim.
          if (isLocked('register-code')) {
            res.status(429).json({ error: 'Too many invalid registration codes. Try again in 15 minutes.' });
            return;
          }
          if (!await registrationCodeMatches(String(req.body?.registrationCode ?? ''), REGISTRATION_CODE)) {
            recordFailure('register-code');
            res.status(403).json({ error: 'That registration code is not valid.' });
            return;
          }
        }
      }

      if (
        !fullName ||
        !email ||
        !email.includes('@') ||
        password.length < 8 ||
        fullName.length > 160 ||
        email.length > 190 ||
        title.length > 160 ||
        password.length > 200 ||
        !VALID_ROLES.has(specialty)
      ) {
        res.status(400).json({
          error: 'Full name, valid email, specialty role, and password (8 to 200 chars) are required.',
        });
        return;
      }

      const existing = await db.queryOne('SELECT id FROM clinicians WHERE LOWER(email) = ?', [email]);
      const institution = (await getSettings()).institutionName;
      if (ownerRegistration) {
        const id = await db.transaction(async () => {
          const account = await db.queryOne('SELECT * FROM clinicians WHERE email = ?' + db.forUpdate(), [email]);
          if (JSON.parse(String(account?.access_json || '{}')).owner === true) return null;
          const ownerId = account ? String(account.id) : `clin-${crypto.randomUUID()}`;
          const accessJson = JSON.stringify({ owner: true, approved: false, boards: [], chair: false });
          if (account) {
            await db.execute('UPDATE clinicians SET full_name = ?, password_hash = ?, must_change_password = 0, disabled_at = NULL, access_json = ? WHERE id = ?',
              [fullName, hashPassword(password), accessJson, ownerId]);
            await revokeAllSessions(ownerId);
          } else {
            await db.execute(`INSERT INTO clinicians (id, full_name, email, password_hash, specialty, title, institution, is_chair, created_at, access_json)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [ownerId, fullName, email, hashPassword(password), specialty, title,
              institution, 0, new Date().toISOString(), accessJson]);
          }
          await logAudit((await clinicianById(ownerId))!, 'ACCESS_OWNER_ENROLLED', 'clinician', ownerId, 'Enrolled the configured access administrator.');
          return ownerId;
        });
        if (!id) return res.status(409).json({ error: 'This administrator account is already enrolled. Sign in to continue.' });
        boardHub.disconnectClinician(id);
        const clinician = (await clinicianById(id))!;
        const session = await createSession(clinician);
        return res.status(201).json({ token: session.token, clinician });
      }
      if (existing) {
        res.status(409).json({ error: 'A clinician account with that email already exists.' });
        return;
      }

      const id = `clin-${crypto.randomUUID().slice(0, 16)}`;
      const now = new Date().toISOString();
      const { clinician, session } = await db.transaction(async () => {
        await db.execute(
          `INSERT INTO clinicians (id, full_name, email, password_hash, specialty, title, institution, is_chair, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            id,
            fullName,
            email,
            hashPassword(password),
            specialty,
            title,
            institution,
            0,
            now,
          ],
        );
        const createdRow = await db.queryOne<Record<string, unknown>>(
          'SELECT * FROM clinicians WHERE id = ?',
          [id],
        );
        const created = mapClinicianRow(createdRow!);
        const issued = await createSession(created);
        await logAudit(created, 'CLINICIAN_REGISTERED', 'clinician', created.id, `Registered ${created.specialty} account.`);
        return { clinician: created, session: issued };
      });
      res.status(201).json({ token: session.token, clinician });
    } catch (err) {
      if (isDuplicateKey(err)) return res.status(409).json({ error: 'A clinician account with that email already exists.' });
      fail(res, err, 'Registration failed');
    }
  });

  // Break-glass for the enrolled owner: the hosting-panel ACCESS_OWNER_CODE sets a new password. Whoever can read
  // that variable already controls the server, so it adds no new trust; it shares the enrolment lockout.
  app.post('/api/auth/password-recovery', async (req, res) => {
    try {
      const email = String(req.body?.email ?? '').trim().toLowerCase();
      const password = String(req.body?.password ?? '');
      const lock = 'owner-enrolment';
      if (isLocked(lock)) return res.status(429).json({ error: 'Try again in 15 minutes.' });
      const supplied = Buffer.from(String(req.body?.ownerCode ?? ''));
      const ownerCode = Buffer.from(ACCESS_OWNER_CODE);
      if (!ACCESS_OWNER_EMAIL || email !== ACCESS_OWNER_EMAIL || ownerCode.length < 32
        || supplied.length !== ownerCode.length || !crypto.timingSafeEqual(supplied, ownerCode)) {
        recordFailure(lock);
        return deny(res);
      }
      if (password.length < 8 || password.length > 200) {
        return res.status(400).json({ error: 'Password must be 8 to 200 characters.' });
      }
      const id = await db.transaction(async () => {
        const account = await db.queryOne('SELECT * FROM clinicians WHERE email = ?' + db.forUpdate(), [email]);
        if (!account || JSON.parse(String(account.access_json || '{}')).owner !== true) return null;
        const ownerId = String(account.id);
        await db.execute('UPDATE clinicians SET password_hash = ?, must_change_password = 0, disabled_at = NULL WHERE id = ?',
          [hashPassword(password), ownerId]);
        await revokeAllSessions(ownerId);
        await logAudit((await clinicianById(ownerId))!, 'ACCESS_OWNER_RECOVERED', 'clinician', ownerId, 'Reset the access administrator password with the hosting recovery code.');
        return ownerId;
      });
      if (!id) return res.status(409).json({ error: 'The administrator account is not enrolled yet. Register it first.' });
      clearFailures('login:' + email);
      clearFailures('login-id:' + id);
      boardHub.disconnectClinician(id);
      const clinician = (await clinicianById(id))!;
      const session = await createSession(clinician);
      res.json({ token: session.token, clinician });
    } catch (err) {
      fail(res, err, 'Recovery failed');
    }
  });

  app.post('/api/auth/demo-session', async (req, res) => {
    if (!DEMO_MODE) {
      res.status(403).json({ error: 'Demo sessions are disabled on this server. Sign in with your clinician account.' });
      return;
    }
    try {
      const clinicianId = String(req.body?.clinicianId ?? 'clin-med-01').trim();
      const row = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM clinicians WHERE id = ?',
        [clinicianId],
      );
      if (!row || row.disabled_at || row.must_change_password) {
        res.status(404).json({ error: 'Requested clinician profile not found.' });
        return;
      }
      const clinician = mapClinicianRow(row);
      const session = await createSession(clinician);
      res.json({ token: session.token, clinician });
    } catch (err) {
      fail(res, err, 'Session creation failed');
    }
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ clinician: req.clinician });
  });

  app.post('/api/auth/logout', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      await revokeSession(req.sessionToken);
      boardHub.recheckAccess();
      res.json({ ok: true });
    } catch (err) {
      fail(res, err, 'Sign-out failed');
    }
  });

  // Changing a password signs the account out everywhere else; the current session stays.
  app.post('/api/auth/password', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const currentPassword = String(req.body?.currentPassword ?? '');
      const newPassword = String(req.body?.newPassword ?? '');
      if (!currentPassword || newPassword.length < 8 || newPassword.length > 200) {
        res.status(400).json({ error: 'Enter your current password and a new password of 8 to 200 characters.' });
        return;
      }
      if (newPassword === currentPassword) {
        res.status(400).json({ error: 'The new password must differ from the current one.' });
        return;
      }

      const clinician = req.clinician!;
      const lockKey = `login:${clinician.email.toLowerCase()}`;
      if (isLocked(lockKey)) {
        res.status(429).json({ error: 'Too many failed attempts. Try again in 15 minutes.' });
        return;
      }
      const row = await db.queryOne<Record<string, unknown>>(
        'SELECT password_hash FROM clinicians WHERE id = ?',
        [clinician.id],
      );
      if (!row || !verifyPassword(currentPassword, String(row.password_hash))) {
        recordFailure(lockKey);
        // 400, not 401: the client treats a 401 on a signed-in request as an expired session.
        res.status(400).json({ error: 'Your current password is not correct.' });
        return;
      }

      if (newPassword === SEED_DEMO_PASSWORD) return res.status(400).json({ error: 'Choose a different password.' });
      const passwordHash = hashPassword(newPassword);
      const changed = await db.transaction(async () => {
        const current = await db.queryOne('SELECT password_hash, disabled_at, must_change_password FROM clinicians WHERE id = ?' + db.forUpdate(), [clinician.id]);
        if (!current || current.disabled_at || current.password_hash !== row.password_hash) return false;
        await db.execute('UPDATE clinicians SET password_hash = ?, must_change_password = 0 WHERE id = ?', [passwordHash, clinician.id]);
        if (current.must_change_password) await revokeAllSessions(clinician.id);
        else await revokeOtherSessions(clinician.id, req.sessionToken!);
        await logAudit(clinician, 'PASSWORD_CHANGED', 'clinician', clinician.id, 'Changed account password.', clinician.boards);
        return true;
      });
      if (!changed) return res.status(409).json({ error: 'Account credentials changed. Sign in again.' });
      clearFailures(lockKey);
      boardHub.recheckAccess();
      res.json({ ok: true });
    } catch (err) {
      fail(res, err, 'Password change failed');
    }
  });

  // --- Clinician administration ---
  function clinicianManagement(actor: Clinician, target: Clinician): ClinicianManagement {
    if (!canManageClinicians(actor)) return 'none';
    if (actor.isAccessAdmin) return target.isAccessAdmin && actor.id !== target.id ? 'none' : 'full';
    if (actor.id === target.id || target.isAccessAdmin || target.specialty === 'MDT Coordinator') return 'none';
    if (target.boards.length && target.boards.every((board) => actor.boards.includes(board))) return 'full';
    return target.boards.some((board) => actor.boards.includes(board)) ? 'membership' : 'none';
  }

  async function loadManagedClinician(req: AuthenticatedRequest, res: express.Response, membershipBoard?: OrganBoard) {
    const actor = await clinicianById(req.clinician!.id, true);
    if (!actor || !canManageClinicians(actor)) { deny(res); return null; }
    const row = await db.queryOne('SELECT * FROM clinicians WHERE id = ? AND deleted_at IS NULL' + db.forUpdate(), [req.params.id]);
    if (!row) { deny(res, 404); return null; }
    const target = mapClinicianRow(row);
    const management = clinicianManagement(actor, target);
    if (!actor.isAccessAdmin && !target.boards.some((board) => actor.boards.includes(board))) {
      deny(res, 404); return null;
    }
    if (membershipBoard ? management === 'none' || !target.boards.includes(membershipBoard)
      || (!actor.isAccessAdmin && !actor.boards.includes(membershipBoard)) : management !== 'full') {
      deny(res); return null;
    }
    return { actor, target, row };
  }

  app.post('/api/auth/clinicians', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      if (!canManageClinicians(req.clinician!)) return deny(res);
      const fullName = String(req.body?.fullName ?? '').trim();
      const email = String(req.body?.email ?? '').trim().toLowerCase();
      const title = String(req.body?.title ?? '').trim();
      const { specialty, chair = false } = req.body ?? {};
      const boards = boardList(req.body?.boards);
      if (!fullName || fullName.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 190
        || title.length > 160 || !VALID_ROLES.has(specialty) || typeof chair !== 'boolean' || !boards?.length
        || boards.some((board) => !isActiveBoard(board)) || (chair && specialty === 'MDT Coordinator')) {
        return res.status(400).json({ error: 'Enter a name, email, specialty and at least one valid board.' });
      }
      if (email === ACCESS_OWNER_EMAIL) return res.status(409).json({ error: 'This email is reserved for owner enrolment.' });

      const id = `clin-${crypto.randomUUID()}`;
      const temporaryPassword = crypto.randomBytes(18).toString('base64url');
      const passwordHash = hashPassword(temporaryPassword);
      const clinician = await db.transaction(async () => {
        const actor = await clinicianById(req.clinician!.id, true);
        if (!actor || !canManageClinicians(actor) || (!actor.isAccessAdmin
          && (specialty === 'MDT Coordinator' || boards.length !== 1 || !actor.boards.includes(boards[0])))) {
          deny(res);
          return;
        }
        if (await db.queryOne('SELECT id FROM clinicians WHERE email = ?', [email])) {
          res.status(409).json({ error: 'An account already uses this email. Ask the access administrator to add board access.' });
          return;
        }
        await db.execute(`INSERT INTO clinicians (id, full_name, email, password_hash, specialty, title, institution,
          is_chair, created_at, access_json, must_change_password) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [id, fullName, email, passwordHash, specialty, title, actor.institution, 0, new Date().toISOString(),
            JSON.stringify({ approved: true, boards, chair }), 1]);
        await logAudit(actor, 'CLINICIAN_CREATED', 'clinician', id, 'Created a clinician account and issued a temporary password.', boards);
        return clinicianById(id);
      });
      if (!res.headersSent) res.status(201).json({ clinician, temporaryPassword });
    } catch (err) {
      if (['ER_DUP_ENTRY', 'SQLITE_CONSTRAINT_UNIQUE'].includes((err as { code?: string }).code ?? '')) {
        return res.status(409).json({ error: 'An account already uses this email.' });
      }
      fail(res, err, 'Failed to create clinician');
    }
  });

  app.post('/api/auth/clinicians/:id/reset-password', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      if (!canManageClinicians(req.clinician!) || req.clinician!.id === req.params.id) return deny(res);
      const temporaryPassword = crypto.randomBytes(18).toString('base64url');
      const hash = hashPassword(temporaryPassword);
      const target = await db.transaction(async () => {
        const account = await loadManagedClinician(req, res);
        if (!account) return;
        const { actor, target } = account;
        await db.execute('UPDATE clinicians SET password_hash = ?, must_change_password = 1 WHERE id = ?', [hash, target.id]);
        await revokeAllSessions(target.id);
        await logAudit(actor, 'PASSWORD_RESET', 'clinician', target.id, 'Issued a new temporary password.', target.boards);
        return target;
      });
      if (!target) return;
      boardHub.disconnectClinician(target.id);
      clearFailures(`login:${target.email.toLowerCase()}`);
      res.json({ temporaryPassword });
    } catch (err) {
      fail(res, err, 'Password reset failed');
    }
  });

  // Eight failed sign-ins lock an account for 15 minutes; this lets an administrator lift that at once.
  app.post('/api/auth/clinicians/:id/unlock', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      if (!canManageClinicians(req.clinician!)) return deny(res);
      const target = await db.transaction(async () => {
        const account = await loadManagedClinician(req, res);
        if (!account) return null;
        await logAudit(account.actor, 'ACCOUNT_UNLOCKED', 'clinician', account.target.id, 'Cleared the sign-in lockout.', account.target.boards);
        return account.target;
      });
      if (!target) return;
      clearFailures(`login:${target.email.toLowerCase()}`);
      clearFailures(`login-id:${target.id}`);
      res.json({ ok: true });
    } catch (err) {
      fail(res, err, 'Failed to unlock the account');
    }
  });

  app.patch('/api/auth/clinicians/:id/profile', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.clinician!.isAccessAdmin) return deny(res);
      const fullName = String(req.body?.fullName ?? '').trim();
      const title = String(req.body?.title ?? '').trim();
      const email = String(req.body?.email ?? '').trim().toLowerCase();
      if (!fullName || fullName.length > 160 || title.length > 160 || email.length > 190 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ error: 'Enter a name, a valid email and a title of up to 160 characters.' });
      }
      const updated = await db.transaction(async () => {
        const account = await loadManagedClinician(req, res);
        if (!account) return null;
        const { actor, target, row } = account;
        const emailChanged = email !== target.email.toLowerCase();
        if (emailChanged) {
          if (email === ACCESS_OWNER_EMAIL || target.email.toLowerCase() === ACCESS_OWNER_EMAIL) {
            res.status(409).json({ error: 'This email belongs to the hosting-environment administrator and cannot change here.' });
            return null;
          }
          if (await db.queryOne('SELECT id FROM clinicians WHERE LOWER(email) = ? AND id <> ?', [email, target.id])) {
            res.status(409).json({ error: 'An account already uses this email.' });
            return null;
          }
        }
        await db.execute('UPDATE clinicians SET full_name = ?, title = ?, email = ? WHERE id = ?', [fullName, title, email, target.id]);
        if (emailChanged) await revokeAllSessions(target.id);
        await logAudit(actor, 'CLINICIAN_PROFILE_UPDATED', 'clinician', target.id, 'Updated the name, title or email.', target.boards);
        return { clinician: mapClinicianRow({ ...row, full_name: fullName, title, email }), emailChanged };
      });
      if (!updated) return;
      if (updated.emailChanged) boardHub.disconnectClinician(updated.clinician.id);
      res.json({ clinician: updated.clinician });
    } catch (err) {
      if (isDuplicateKey(err)) return res.status(409).json({ error: 'An account already uses this email.' });
      fail(res, err, 'Failed to update the profile');
    }
  });

  for (const [verb, deactivate] of [['deactivate', true], ['reactivate', false]] as const) {
    app.post(`/api/auth/clinicians/:id/${verb}`, requireAuth, async (req: AuthenticatedRequest, res) => {
      try {
        if (!canManageClinicians(req.clinician!) || req.clinician!.id === req.params.id) return deny(res);
        const clinician = await db.transaction(async () => {
          const account = await loadManagedClinician(req, res);
          if (!account) return;
          const { actor, target, row } = account;
          const disabledAt = deactivate ? new Date().toISOString() : null;
          await db.execute('UPDATE clinicians SET disabled_at = ? WHERE id = ?', [disabledAt, target.id]);
          if (deactivate) await revokeAllSessions(target.id);
          await logAudit(actor, deactivate ? 'CLINICIAN_DEACTIVATED' : 'CLINICIAN_REACTIVATED',
            'clinician', target.id, deactivate ? 'Deactivated the account.' : 'Reactivated the account.', target.boards);
          return mapClinicianRow({ ...row, disabled_at: disabledAt });
        });
        if (!clinician) return;
        if (deactivate) boardHub.disconnectClinician(clinician.id);
        res.json({ clinician });
      } catch (err) {
        fail(res, err, `Failed to ${verb} clinician`);
      }
    });
  }

  app.delete('/api/auth/clinicians/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.clinician!.isAccessAdmin || req.clinician!.id === req.params.id) return deny(res);
      const deleted = await db.transaction(async () => {
        const account = await loadManagedClinician(req, res);
        if (!account) return null;
        const { actor, target } = account;
        if (!actor.isAccessAdmin || target.isAccessAdmin || target.email === ACCESS_OWNER_EMAIL) {
          deny(res);
          return null;
        }
        const now = new Date().toISOString();
        // Keep historical attribution and free the email for a new account.
        await db.execute(`UPDATE clinicians SET deleted_at = ?, disabled_at = ?, email = ?, password_hash = ''
          WHERE id = ?`, [now, now, `deleted:${target.id}`, target.id]);
        await revokeAllSessions(target.id);
        await logAudit(actor, 'CLINICIAN_DELETED', 'clinician', target.id, 'Deleted the clinician account.', target.boards);
        return target;
      });
      if (!deleted) return;
      boardHub.disconnectClinician(deleted.id);
      clearFailures(`login:${deleted.email.toLowerCase()}`);
      res.json({ ok: true });
    } catch (err) {
      fail(res, err, 'Failed to delete clinician');
    }
  });

  app.patch('/api/auth/clinicians/:id/access', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      if (!canManageClinicians(req.clinician!)) return deny(res);
      const boards = boardList(req.body?.boards);
      const { specialty, approved, chair } = req.body ?? {};
      if (!boards || !VALID_ROLES.has(specialty) || typeof approved !== 'boolean' || typeof chair !== 'boolean'
        || (approved && !boards.length) || (chair && (!approved || specialty === 'MDT Coordinator'))) {
        return res.status(400).json({ error: 'Choose a verified specialty and valid board access.' });
      }
      const clinician = await db.transaction(async () => {
        const account = await loadManagedClinician(req, res);
        if (!account) return;
        const { actor, target, row } = account;
        if (!actor.isAccessAdmin && (specialty === 'MDT Coordinator' || boards.some((board) => !actor.boards.includes(board)))) {
          deny(res); return;
        }
        if (boards.some((board) => !isActiveBoard(board) && !target.boards.includes(board))) {
          res.status(400).json({ error: 'Archived boards cannot receive new members.' }); return;
        }
        const currentAccess = JSON.parse(String(row.access_json || '{}'));
        const access = {
          owner: currentAccess.owner === true,
          ...(currentAccess.admin === true ? { admin: true } : {}),
          approved, boards, chair: approved && chair,
        };
        const accessJson = JSON.stringify(access);
        await db.execute('UPDATE clinicians SET specialty = ?, access_json = ? WHERE id = ?', [specialty, accessJson, target.id]);
        await revokeAllSessions(target.id);
        await logAudit(actor, 'CLINICIAN_ACCESS_UPDATED', 'clinician', target.id,
          `Changed clinician access to ${specialty} (${approved ? 'approved' : 'pending'}).`, [...new Set([...target.boards, ...boards])]);
        return mapClinicianRow({ ...row, specialty, access_json: accessJson });
      });
      if (!clinician) return;
      boardHub.disconnectClinician(clinician.id);
      res.json({ clinician });
    } catch (err) {
      fail(res, err, 'Failed to update account access');
    }
  });

  app.delete('/api/auth/clinicians/:id/boards/:board', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const board = req.params.board as OrganBoard;
      if (!canManageClinicians(req.clinician!) || !isKnownBoard(board)) return deny(res);
      const changed = await db.transaction(async () => {
        const account = await loadManagedClinician(req, res, board);
        if (!account) return false;
        const { actor, target, row } = account;
        const boards = target.boards.filter((item) => item !== board);
        const approved = target.accessApproved && boards.length > 0;
        const access = { ...JSON.parse(String(row.access_json || '{}')), approved, chair: approved && target.isChair, boards };
        await db.execute('UPDATE clinicians SET access_json = ? WHERE id = ?', [JSON.stringify(access), target.id]);
        await revokeAllSessions(target.id);
        await logAudit(actor, 'CLINICIAN_BOARD_REMOVED', 'clinician', target.id, `Removed ${board} board access.`, [board]);
        return true;
      });
      if (!changed) return;
      boardHub.disconnectClinician(req.params.id);
      res.json({ ok: true });
    } catch (err) {
      fail(res, err, 'Failed to remove board membership');
    }
  });

  // --- Patient Cases CRUD ---
  app.get('/api/cases', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const archivedClause = req.query.archived === '1' ? 'NOT NULL' : 'NULL';
      const rows = await db.query(
        `SELECT * FROM patient_cases WHERE archived_at IS ${archivedClause} ORDER BY updated_at DESC`,
      );
      res.json({ cases: rows.map(mapCaseRow).filter((patientCase) => canReadCase(req.clinician!, patientCase)) });
    } catch (err) {
      fail(res, err, 'Failed to load cases');
    }
  });

  app.get('/api/cases/:id', requireAuth, async (req, res) => {
    try {
      const row = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM patient_cases WHERE id = ?',
        [req.params.id],
      );
      if (!row) {
        res.status(404).json({ error: 'Patient case not found.' });
        return;
      }
      const annotations = await db.query(
        'SELECT * FROM imaging_annotations WHERE case_id = ? ORDER BY created_at DESC',
        [req.params.id],
      );
      const votes = await allCaseVotes(req.params.id);
      res.json({
        patientCase: mapCaseRow(row),
        annotations: annotations.map(mapAnnotationRow),
        votes,
      });
    } catch (err) {
      fail(res, err, 'Failed to load case');
    }
  });

  app.post('/api/cases', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const mrn = String(req.body?.mrn ?? '').trim().toUpperCase();
      const patientInitials = String(req.body?.patientInitials ?? '').trim().toUpperCase();
      const age = Number(req.body?.age);
      const sex = String(req.body?.sex ?? '');
      const organBoard = String(req.body?.organBoard ?? '') as OrganBoard;
      const primaryDiagnosis = String(req.body?.primaryDiagnosis ?? '').trim();
      const histology = String(req.body?.histology ?? 'Pending final pathology review').trim();
      // No clinical defaults: a missing value must be rejected, never filled in with a plausible one.
      const tnmT = String(req.body?.tnmT ?? '').trim();
      const tnmN = String(req.body?.tnmN ?? '').trim();
      const tnmM = String(req.body?.tnmM ?? '').trim();
      const ecogRaw = req.body?.ecog;
      const ecog = ecogRaw === undefined || ecogRaw === null || ecogRaw === '' ? NaN : Number(ecogRaw);
      const urgency = String(req.body?.urgency ?? 'Priority') as CaseUrgency;
      const clinicalSummary = String(req.body?.clinicalSummary ?? '').trim();
      const baselineRaw = req.body?.baselineSumMm;
      const baselineSumMm = baselineRaw === undefined || baselineRaw === null || baselineRaw === '' ? NaN : Number(baselineRaw);
      const stageInput = String(req.body?.stageGroup ?? '').trim();

      if (!mrn || !patientInitials || !primaryDiagnosis || !clinicalSummary) {
        res.status(400).json({
          error: 'MRN, patient initials, primary diagnosis, and clinical summary are required.',
        });
        return;
      }
      if (!tnmT || !tnmN || !tnmM) {
        res.status(400).json({ error: 'T, N and M categories are required.' });
        return;
      }
      if (!Number.isInteger(age) || age < 1 || age > 120) {
        res.status(400).json({ error: 'Age must be a whole number between 1 and 120.' });
        return;
      }
      if (!Number.isInteger(ecog) || ecog < 0 || ecog > 4) {
        res.status(400).json({ error: 'ECOG performance status must be a whole number from 0 to 4.' });
        return;
      }
      if (!Number.isFinite(baselineSumMm) || baselineSumMm <= 0 || baselineSumMm > 2000) {
        res.status(400).json({ error: 'Baseline target-lesion sum must be a number above 0 and up to 2000 mm.' });
        return;
      }
      if (stageInput.length > 32) {
        res.status(400).json({ error: 'Stage group must be 32 characters or fewer.' });
        return;
      }
      if (!isActiveBoard(organBoard) || !VALID_URGENCIES.has(urgency) || !VALID_SEX.has(sex)) {
        res.status(400).json({ error: 'Invalid organ board, urgency or sex classification.' });
        return;
      }
      // Stay inside the column widths so MySQL never rejects the row with an opaque error.
      if (
        mrn.length > 64 ||
        patientInitials.length > 16 ||
        primaryDiagnosis.length > 255 ||
        histology.length > 255 ||
        tnmT.length > 16 ||
        tnmN.length > 16 ||
        tnmM.length > 16 ||
        clinicalSummary.length > 20000
      ) {
        res.status(400).json({ error: 'One or more fields exceed their maximum length.' });
        return;
      }

      if (!managesBoard(req.clinician!, organBoard)) return deny(res);
      const lead = await clinicianById(req.body?.leadClinicianId);
      if (!lead || !isSpecialist(lead) || !lead.boards.includes(organBoard)) {
        return res.status(400).json({ error: 'Choose a case lead from this board.' });
      }
      const dup = await db.queryOne('SELECT id FROM patient_cases WHERE mrn = ?', [mrn]);
      if (dup) {
        res.status(409).json({ error: `A patient case with MRN "${mrn}" already exists.` });
        return;
      }

      const id = `case-${organBoard.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${crypto.randomUUID().slice(0, 12)}`;
      const stageGroup = stageInput || deriveStageGroup(tnmT, tnmN, tnmM, organBoard);
      const now = new Date().toISOString();

      const pathology = {
        specimenId: `SP-26-${Math.floor(10000 + Math.random() * 89999)}`,
        biopsyDate: now.slice(0, 10),
        biopsySite: `${organBoard} Primary Site`,
        histology,
        grade: 'Pending formal grading',
        margins: 'Biopsy specimen',
        ihcMarkers: [],
        pathologistNote: 'Intake specimen registered for multidisciplinary pathology review.',
      };

      const genomics = {
        assayName: 'Comprehensive Solid/Heme NGS Panel',
        tmbMutPerMb: 5.0,
        msiStatus: 'MSS',
        pdL1Score: 'Pending',
        mutations: [],
        trialMatches: [],
      };

      // The case and its audit row commit together or not at all.
      await db.transaction(async () => {
      await db.execute(
        `INSERT INTO patient_cases (
          id, mrn, patient_initials, age, sex, organ_board, primary_diagnosis, histology,
          tnm_t, tnm_n, tnm_m, stage_group, ecog, urgency, status, lead_clinician_id,
          clinical_summary, treatment_history_json, labs_json, pathology_json, genomics_json,
          dicom_preset, baseline_sum_mm, consensus_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          mrn,
          patientInitials,
          age,
          sex,
          organBoard,
          primaryDiagnosis,
          histology,
          tnmT,
          tnmN,
          tnmM,
          stageGroup,
          ecog,
          urgency,
          'Intake',
          lead.id,
          clinicalSummary,
          JSON.stringify([]),
          JSON.stringify([]),
          JSON.stringify(pathology),
          JSON.stringify(genomics),
          mapBoardToPreset(organBoard),
          baselineSumMm,
          null,
          now,
          now,
        ],
      );

      await logAudit(
        req.clinician!,
        'CASE_CREATED',
        'patient_case',
        id,
        `Registered ${organBoard} case ${mrn}: ${primaryDiagnosis} (${stageGroup}).`,
      );
      });

      const created = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM patient_cases WHERE id = ?',
        [id],
      );
      res.status(201).json({ patientCase: mapCaseRow(created!) });
    } catch (err) {
      // Two simultaneous registrations of one MRN pass the duplicate check; the unique index catches the second.
      if (isDuplicateKey(err)) return res.status(409).json({ error: 'A patient case with that MRN already exists.' });
      fail(res, err, 'Failed to create case');
    }
  });

  app.patch('/api/cases/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const actor = req.clinician!;
      const changes = req.body;
      if (!isPlainObject(changes)) return res.status(400).json({ error: 'Provide case updates.' });
      await db.transaction(async () => {
        const current = await loadCase(req.params.id, true);
        if (!current || !canReadCase(actor, current)) return deny(res, 404);
        if (current.archivedAt || current.consensus) return res.status(409).json({ error: 'This case is read-only.' });
        const coordinator = managesBoard(actor, current.organBoard);
        const lead = leadsCase(actor, current);
        const specialist = isSpecialist(actor);
        const ownContribution = current.contributions[actor.specialty];
        const revisions = current.sectionRevisions;
        const sections = [
          { enabled: coordinator, fields: ['urgency', 'leadClinicianId', 'referredBoards'], revision: revisions.intake },
          { enabled: lead, fields: ['tnmT', 'tnmN', 'tnmM', 'stageGroup', 'clinicalSummary'], revision: revisions.lead },
          { enabled: specialist, fields: ['contribution'], revision: ownContribution?.revision ?? ownContribution?.updatedAt ?? null },
          { enabled: actor.specialty === 'Medical Oncology', fields: ['ecog', 'treatmentHistory', 'labs'], revision: revisions.treatment },
          { enabled: actor.specialty === 'Molecular Pathology', fields: ['pathology', 'genomics'], revision: revisions.lab },
        ];
        const keys = Object.keys(changes).filter((key) => key !== 'revision');
        const section = sections.find((entry) => entry.enabled && keys.every((key) => entry.fields.includes(key)));
        if (!keys.length || !section) return deny(res);
        if (section.revision !== changes.revision) {
          return res.status(409).json({ error: 'This section changed. Reload the case and apply your edits again.' });
        }
        const fields: string[] = [];
        const values: (string | number)[] = [];
        const set = (column: string, value: string | number) => { fields.push(column + ' = ?'); values.push(value); };
        const now = new Date().toISOString();
        if ('contribution' in changes) {
          const input = changes.contribution;
          if (!isPlainObject(input) || typeof input.findings !== 'string' || typeof input.recommendation !== 'string'
            || input.findings.length > 4000 || input.recommendation.length > 4000) {
            return res.status(400).json({ error: 'Enter findings and a recommendation of up to 4,000 characters each.' });
          }
          const structured = cleanSpecialtyFields(actor.specialty, input.fields);
          if (!structured) return res.status(400).json({ error: 'Choose valid values for the structured fields.' });
          set('contributions_json', JSON.stringify({ ...current.contributions, [actor.specialty]: {
            findings: input.findings.trim(), recommendation: input.recommendation.trim(), fields: structured, authorId: actor.id, updatedAt: now, revision: crypto.randomUUID(),
          } }));
        }
        if ('leadClinicianId' in changes) {
          const nextLead = await clinicianById(changes.leadClinicianId);
          if (!nextLead || !isSpecialist(nextLead) || !nextLead.boards.includes(current.organBoard)) {
            return res.status(400).json({ error: 'Choose an eligible case lead from the owning board.' });
          }
          set('lead_clinician_id', nextLead.id);
        }
        if ('referredBoards' in changes) {
          const boards = boardList(changes.referredBoards);
          const unmanaged = current.referredBoards.filter((board) => !actor.boards.includes(board));
          if (!boards || boards.some((board) => board === current.organBoard || (!actor.boards.includes(board) && !unmanaged.includes(board)))
            || unmanaged.some((board) => !boards.includes(board))) return deny(res);
          set('referrals_json', JSON.stringify(boards));
        }
        if ('urgency' in changes) {
          if (!VALID_URGENCIES.has(changes.urgency as CaseUrgency)) return res.status(400).json({ error: 'Choose a valid urgency.' });
          set('urgency', String(changes.urgency));
        }
        if ('ecog' in changes) {
          if (!Number.isInteger(changes.ecog) || Number(changes.ecog) < 0 || Number(changes.ecog) > 4) {
            return res.status(400).json({ error: 'ECOG must be a whole number from 0 to 4.' });
          }
          set('ecog', Number(changes.ecog));
        }
        for (const [key, column, limit] of [
          ['tnmT', 'tnm_t', 16], ['tnmN', 'tnm_n', 16], ['tnmM', 'tnm_m', 16],
          ['stageGroup', 'stage_group', 32], ['clinicalSummary', 'clinical_summary', 20000],
        ] as const) {
          if (!(key in changes)) continue;
          const value = changes[key];
          if (typeof value !== 'string' || value.length > limit) return res.status(400).json({ error: 'One or more clinical fields exceed their limits.' });
          set(column, value.trim());
        }
        // Only the lung table is implemented; boards without the lung staging profile keep the stage group the clinician typed.
        if (usesLungStaging(current.organBoard) && !('stageGroup' in changes) && ['tnmT', 'tnmN', 'tnmM'].some((key) => key in changes)) {
          set('stage_group', deriveStageGroup(String(changes.tnmT ?? current.tnmT), String(changes.tnmN ?? current.tnmN), String(changes.tnmM ?? current.tnmM), current.organBoard));
        }
        for (const [key, column] of [['pathology', 'pathology_json'], ['genomics', 'genomics_json'], ['treatmentHistory', 'treatment_history_json'], ['labs', 'labs_json']] as const) {
          if (!(key in changes)) continue;
          const input = changes[key];
          if (!structuredCaseData(key, input) || Buffer.byteLength(JSON.stringify(input), 'utf8') > 60000) {
            return res.status(400).json({ error: 'Enter valid structured clinical data.' });
          }
          set(column, JSON.stringify(input));
          if (key === 'pathology' && isPlainObject(input) && typeof input.histology === 'string') set('histology', input.histology.slice(0, 255));
        }
        await db.execute(`UPDATE patient_cases SET ${fields.join(', ')}, updated_at = ? WHERE id = ?`, [...values, now, current.id]);
        await logAudit(actor, 'CASE_UPDATED', 'patient_case', current.id, `Updated ${keys.join(', ')}.`);
      });
      if (!res.headersSent) {
        if ('referredBoards' in changes) boardHub.recheckAccess(true);
        res.json({ patientCase: await loadCase(req.params.id) });
      }
    } catch (err) {
      fail(res, err, 'Failed to update case');
    }
  });

  // Archiving is a reversible soft delete: nothing is removed, so the clinical record and its audit trail survive.
  for (const [verb, archive] of [['archive', true], ['restore', false]] as const) {
    app.post(`/api/cases/:id/${verb}`, requireAuth, async (req: AuthenticatedRequest, res) => {
      try {
        const row = await db.queryOne<Record<string, unknown>>(
          'SELECT * FROM patient_cases WHERE id = ?',
          [req.params.id],
        );
        if (!row) {
          res.status(404).json({ error: 'Patient case not found.' });
          return;
        }
        const current = mapCaseRow(row);
        if (!archivesBoard(req.clinician!, current.organBoard)) return deny(res);
        // Repeating the request must not stack audit rows or move updated_at.
        if (Boolean(current.archivedAt) === archive) return res.json({ patientCase: current });
        const now = new Date().toISOString();
        await db.transaction(async () => {
          await db.execute('UPDATE patient_cases SET archived_at = ?, updated_at = ? WHERE id = ?', [
            archive ? now : null,
            now,
            current.id,
          ]);
          await logAudit(
            req.clinician!,
            archive ? 'CASE_ARCHIVED' : 'CASE_RESTORED',
            'patient_case',
            current.id,
            `${archive ? 'Archived' : 'Restored'} case ${current.mrn}.`,
          );
        });
        const updated = await db.queryOne<Record<string, unknown>>(
          'SELECT * FROM patient_cases WHERE id = ?',
          [current.id],
        );
        res.json({ patientCase: mapCaseRow(updated!) });
      } catch (err) {
        fail(res, err, `Failed to ${verb} case`);
      }
    });
  }

  // --- Imaging RECIST Annotations ---
  app.get('/api/cases/:id/annotations', requireAuth, async (req, res) => {
    try {
      const rows = await db.query(
        'SELECT * FROM imaging_annotations WHERE case_id = ? ORDER BY created_at DESC',
        [req.params.id],
      );
      res.json({ annotations: rows.map(mapAnnotationRow) });
    } catch (err) {
      fail(res, err, 'Failed to load annotations');
    }
  });

  app.post('/api/cases/:id/annotations', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const caseId = req.params.id;
      if (!isRadiologist(req.clinician!)) return deny(res);
      const label = String(req.body?.label ?? '').trim();
      const seriesId = String(req.body?.seriesId ?? 'SER-01').trim();
      const sliceIndex = Number(req.body?.sliceIndex ?? 0);
      const lesionType = String(req.body?.lesionType ?? 'Target (RECIST)');
      const x1 = Number(req.body?.x1);
      const y1 = Number(req.body?.y1);
      const x2 = Number(req.body?.x2);
      const y2 = Number(req.body?.y2);
      const lengthMm = Number(req.body?.lengthMm);
      const meanHu = req.body?.meanHu !== null && req.body?.meanHu !== undefined ? Number(req.body.meanHu) : null;

      if (
        !label ||
        !Number.isFinite(lengthMm) ||
        lengthMm < 0 ||
        lengthMm > 500 ||
        ![x1, y1, x2, y2].every(Number.isFinite) ||
        !Number.isInteger(sliceIndex) ||
        sliceIndex < 0 ||
        sliceIndex > 5000 ||
        (meanHu !== null && !Number.isFinite(meanHu)) ||
        label.length > 160 ||
        seriesId.length > 64 ||
        !VALID_LESION_TYPES.has(lesionType)
      ) {
        res.status(400).json({ error: 'Valid lesion label, lesion type, slice, coordinates and a calibrated length of up to 500 mm are required.' });
        return;
      }

      const id = `annot-${crypto.randomUUID().slice(0, 16)}`;
      const now = new Date().toISOString();
      // The case is checked and written in one transaction, so a sign-off cannot slip in between.
      const annotation = await db.transaction(async () => {
        if (!(await caseExists(caseId, true))) return null;
        await db.execute(
          `INSERT INTO imaging_annotations (
            id, case_id, series_id, slice_index, label, lesion_type,
            x1, y1, x2, y2, length_mm, mean_hu, author_name, author_specialty, created_at, author_id
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            id,
            caseId,
            seriesId,
            sliceIndex,
            label,
            lesionType,
            x1,
            y1,
            x2,
            y2,
            lengthMm,
            meanHu,
            req.clinician!.fullName,
            req.clinician!.specialty,
            now,
            req.clinician!.id,
          ],
        );
        const createdRow = await db.queryOne<Record<string, unknown>>(
          'SELECT * FROM imaging_annotations WHERE id = ?',
          [id],
        );
        await logAudit(
          req.clinician!,
          'ANNOTATION_SAVED',
          'imaging_annotation',
          id,
          `Saved ${lesionType} "${label}" (${lengthMm} mm, Slice ${sliceIndex + 1}) on case ${caseId}.`,
        );
        return mapAnnotationRow(createdRow!);
      });
      if (!annotation) {
        res.status(404).json({ error: 'Patient case not found or archived.' });
        return;
      }

      boardHub.broadcast(`case:${caseId}`, { type: 'annotation:saved', payload: annotation });
      res.status(201).json({ annotation });
    } catch (err) {
      fail(res, err, 'Failed to save annotation');
    }
  });

  app.delete('/api/annotations/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      // Idempotent: deleting an already-removed measurement succeeds, but only a real removal is audited.
      const found = await db.queryOne('SELECT case_id, author_id FROM imaging_annotations WHERE id = ?', [req.params.id]);
      if (found) {
        const patientCase = await loadCase(String(found.case_id));
        if (!patientCase || !canReadCase(req.clinician!, patientCase)) return deny(res, 404);
        if (!isRadiologist(req.clinician!) || found.author_id !== req.clinician!.id) return deny(res);
        if (patientCase.archivedAt || patientCase.consensus) return res.status(409).json({ error: 'This case is read-only.' });
        await db.transaction(async () => {
          await db.execute('DELETE FROM imaging_annotations WHERE id = ?', [req.params.id]);
          await logAudit(
            req.clinician!,
            'ANNOTATION_DELETED',
            'imaging_annotation',
            req.params.id,
            `Removed imaging measurement ${req.params.id}.`,
          );
        });
      }
      res.json({ ok: true });
    } catch (err) {
      fail(res, err, 'Failed to delete annotation');
    }
  });

  // --- DICOM file storage ---
  // Files are stored byte-for-byte, headers included (owner decision: no tag stripping), so every
  // route here needs a session and responses are never cached or sniffed.
  const DICOM_MAX_FILE_BYTES = 10 * 1024 * 1024; // stays under common MySQL max_allowed_packet limits
  const DICOM_MAX_CASE_BYTES = 256 * 1024 * 1024;
  const DICOM_META_COLUMNS = 'id, case_id, filename, size_bytes, series_uid, series_label, uploaded_by_name, created_at';

  // Series UID and a readable label come from the DICOM header, so the viewer can keep studies apart.
  // Parsing stops at Rows (0028,0010); a file that will not parse is not DICOM and is rejected.
  function readSeriesInfo(body: Buffer): { uid: string | null; label: string } | null {
    try {
      const ds = dicomParser.parseDicom(new Uint8Array(body.buffer, body.byteOffset, body.length), {
        untilTag: 'x00280010',
      });
      const uid = ds.string('x0020000e')?.trim().slice(0, 128) || null;
      const parts = [ds.string('x00080060')?.trim(), ds.string('x0008103e')?.trim()].filter(Boolean);
      return { uid, label: (parts.join(' · ') || 'Unlabelled series').slice(0, 160) };
    } catch {
      return null;
    }
  }

  // One audit line per clinician, case and 10 minutes, however many slices they open.
  async function auditDicomView(clinician: NonNullable<AuthenticatedRequest['clinician']>, caseId: string): Promise<void> {
    const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const seen = await db.queryOne(
      'SELECT id FROM audit_logs WHERE actor_id = ? AND action = ? AND resource_id = ? AND created_at > ?',
      [clinician.id, 'DICOM_VIEWED', caseId, since],
    );
    if (!seen) await logAudit(clinician, 'DICOM_VIEWED', 'patient_case', caseId, `Opened stored imaging for case ${caseId}.`);
  }

  app.get('/api/cases/:id/dicom', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const rows = await db.query(
        `SELECT ${DICOM_META_COLUMNS} FROM dicom_files WHERE case_id = ? ORDER BY created_at ASC, id ASC`,
        [req.params.id],
      );
      if (rows.length > 0) await auditDicomView(req.clinician!, req.params.id);
      res.json({ files: rows.map(mapDicomRow) });
    } catch (err) {
      fail(res, err, 'Failed to list DICOM files');
    }
  });

  // One file per request (the client sends a series sequentially); auth runs before the body is buffered.
  app.post(
    '/api/cases/:id/dicom',
    requireAuth,
    // Role is checked before the body is buffered, so a non-radiologist cannot make the server hold 10 MB.
    (req: AuthenticatedRequest, res, next) => { if (isRadiologist(req.clinician!)) next(); else deny(res); },
    express.raw({ type: () => true, limit: DICOM_MAX_FILE_BYTES }),
    async (req: AuthenticatedRequest, res) => {
      try {
        const caseId = req.params.id;
        if (!isRadiologist(req.clinician!)) return deny(res);
        const body: unknown = req.body;
        if (!Buffer.isBuffer(body) || body.length < 132 || body.toString('latin1', 128, 132) !== 'DICM') {
          res.status(400).json({ error: 'The file is not a DICOM Part 10 (.dcm) file.' });
          return;
        }
        const series = readSeriesInfo(body);
        if (!series) {
          res.status(400).json({ error: 'The file could not be read as DICOM.' });
          return;
        }
        const filename =
          String(req.query.name ?? '').replace(/[^\w.\- ()]/g, '_').slice(0, 160) || 'slice.dcm';
        const sha256 = crypto.createHash('sha256').update(body).digest('hex');

        const result = await db.transaction(async () => {
          const current = await loadCase(caseId, true);
          if (!current || !canReadCase(req.clinician!, current)) return { status: 404 as const };
          if (current.archivedAt || current.consensus) return { status: 409 as const };

          // The case lock serializes quota checks, duplicate detection, and storage.
          const duplicate = await db.queryOne<Record<string, unknown>>(
            `SELECT ${DICOM_META_COLUMNS} FROM dicom_files WHERE case_id = ? AND sha256 = ?`,
            [caseId, sha256],
          );
          if (duplicate) {
            return { status: 200 as const, file: mapDicomRow(duplicate), duplicate: true };
          }

          const used = await db.queryOne<{ total: number }>(
            'SELECT COALESCE(SUM(size_bytes), 0) AS total FROM dicom_files WHERE case_id = ?',
            [caseId],
          );
          if (Number(used?.total ?? 0) + body.length > DICOM_MAX_CASE_BYTES) {
            return { status: 413 as const };
          }

          const id = `dcm-${crypto.randomUUID().slice(0, 12)}`;
          const now = new Date().toISOString();
          await db.execute(
            `INSERT INTO dicom_files (
              id, case_id, filename, size_bytes, sha256, uploaded_by_id, uploaded_by_name, created_at, data,
              series_uid, series_label
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              id, caseId, filename, body.length, sha256, req.clinician!.id, req.clinician!.fullName, now, body,
              series.uid, series.label,
            ],
          );

          // One audit line per upload batch (the client numbers its files), not one per slice.
          if (!req.query.i || req.query.i === '1') {
            const batch = Number(req.query.n) > 1 ? `${Number(req.query.n)} DICOM files` : 'a DICOM file';
            await logAudit(req.clinician!, 'DICOM_UPLOADED', 'patient_case', caseId, `Began storing ${batch} for case ${caseId}.`);
          }

          const created = await db.queryOne<Record<string, unknown>>(
            `SELECT ${DICOM_META_COLUMNS} FROM dicom_files WHERE id = ?`,
            [id],
          );
          return { status: 201 as const, file: mapDicomRow(created!) };
        });
        if (result.status === 404) return deny(res, 404);
        if (result.status === 409) return res.status(409).json({ error: 'This case is read-only.' });
        if (result.status === 413) return res.status(413).json({ error: 'This case has reached its 256 MB imaging storage limit.' });
        return res.status(result.status).json({ file: result.file, ...(result.duplicate && { duplicate: true }) });
      } catch (err) {
        fail(res, err, 'Failed to store DICOM file');
      }
    },
  );

  app.get('/api/dicom/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const row = await db.queryOne<Record<string, unknown>>(
        'SELECT case_id, filename FROM dicom_files WHERE id = ?',
        [req.params.id],
      );
      if (!row) {
        res.status(404).json({ error: 'DICOM file not found.' });
        return;
      }
      const patientCase = await loadCase(String(row.case_id));
      if (!patientCase || !canReadCase(req.clinician!, patientCase)) return deny(res, 404);
      const contents = await db.queryOne<{ data: Buffer }>('SELECT data FROM dicom_files WHERE id = ?', [req.params.id]);
      if (!contents) return deny(res, 404);
      await auditDicomView(req.clinician!, String(row.case_id));
      res.setHeader('Content-Type', 'application/dicom');
      res.setHeader('Content-Disposition', `attachment; filename="${String(row.filename).replace(/"/g, '')}"`);
      res.send(contents.data);
    } catch (err) {
      fail(res, err, 'Failed to read DICOM file');
    }
  });

  // Removes every stored file for the case. Archiving a case never touches its images.
  app.delete('/api/cases/:id/dicom', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const result = await db.transaction(async () => {
        const current = await loadCase(req.params.id, true);
        if (!current) return { status: 404 as const };
        if (!isRadiologist(req.clinician!) || !req.clinician!.boards.includes(current.organBoard)) return { status: 403 as const };
        if (current.archivedAt || current.consensus) return { status: 409 as const };

        const count = await db.queryOne<{ total: number }>(
          'SELECT COUNT(*) AS total FROM dicom_files WHERE case_id = ?',
          [current.id],
        );
        const deleted = Number(count?.total ?? 0);
        if (deleted) {
          await db.execute('DELETE FROM dicom_files WHERE case_id = ?', [current.id]);
          await logAudit(req.clinician!, 'DICOM_DELETED', 'patient_case', current.id,
            `Deleted ${deleted} stored DICOM file(s) from case ${current.mrn}.`);
        }
        return { status: 200 as const, deleted };
      });
      if (result.status === 409) return res.status(409).json({ error: 'This case is read-only.' });
      if (result.status !== 200) return deny(res, result.status);
      res.json({ ok: true, deleted: result.deleted });
    } catch (err) {
      fail(res, err, 'Failed to delete DICOM files');
    }
  });

  // --- Tumour Board Meetings & Scheduler ---
  async function canSeeMeeting(actor: Clinician, meeting: MdtMeeting): Promise<boolean> {
    if (readMeeting(actor, meeting)) return true;
    if (!isCoordinator(actor) || meeting.organBoard !== 'Multi-Organ' || meeting.participatingBoards.length || !meeting.agenda.length) return false;
    for (const item of meeting.agenda) {
      const patientCase = await loadCase(item.caseId);
      if (!patientCase || !managesBoard(actor, patientCase.organBoard)) return false;
    }
    return true;
  }

  async function prepareMeeting(actor: Clinician, board: MdtMeeting['organBoard'], input: Record<string, unknown>, requireActive = false) {
    const boards = board === 'Multi-Organ' ? boardList(input.participatingBoards) : boardList([board]);
    if (requireActive && boards?.some((item) => !isActiveBoard(item))) return null;
    if (!boards?.length || (board === 'Multi-Organ' && boards.length < 2) || !boards.every((item) => managesBoard(actor, item))) return null;
    const chair = await clinicianById(input.chairId);
    const deputy = input.deputyId ? await clinicianById(input.deputyId) : null;
    const eligible = (candidate: Clinician | null) => candidate && isSpecialist(candidate) && candidate.isChair
      && boards.every((item) => candidate.boards.includes(item));
    if (!eligible(chair) || (input.deputyId && (!eligible(deputy) || deputy!.id === chair!.id))) return null;
    if (!Array.isArray(input.agenda) || !input.agenda.length || input.agenda.length > 200) return null;
    const caseIds = new Set<string>();
    const agenda: MdtMeeting['agenda'] = [];
    for (const item of input.agenda) {
      if (!isPlainObject(item) || typeof item.caseId !== 'string' || caseIds.has(item.caseId)) return null;
      const patientCase = await loadCase(item.caseId, true);
      const presenter = await clinicianById(item.presenterId);
      const minutes = Number(item.allocatedMinutes ?? 15);
      if (!patientCase || patientCase.archivedAt || patientCase.consensus || !canReadCase(actor, patientCase)
        || !boards.some((board) => board === patientCase.organBoard || patientCase.referredBoards.includes(board))
        || !canReadCase(chair!, patientCase) || (deputy && !canReadCase(deputy, patientCase))
        || !presenter || !isRadiologist(presenter) || !canReadCase(presenter, patientCase)
        || !presenter.boards.some((board) => boards.includes(board))
        || !Number.isInteger(minutes) || minutes < 1 || minutes > 240) return null;
      caseIds.add(patientCase.id);
      agenda.push({ caseId: patientCase.id, presenterId: presenter.id, presenterName: presenter.fullName,
        presenterSpecialty: presenter.specialty, allocatedMinutes: minutes, completed: false });
    }
    return { chairName: chair!.fullName, agenda, assignments: {
      chairId: chair!.id, deputyId: deputy?.id, actingChairId: chair!.id, participatingBoards: boards,
    } };
  }

  app.get('/api/meetings', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const archivedClause = req.query.archived === '1' ? 'NOT NULL' : 'NULL';
      const rows = await db.query(
        `SELECT * FROM mdt_meetings WHERE archived_at IS ${archivedClause} ORDER BY scheduled_start ASC`,
      );
      const meetings = [];
      for (const meeting of rows.map(mapMeetingRow)) {
        if (await canSeeMeeting(req.clinician!, meeting)) meetings.push(await visibleMeeting(req.clinician!, meeting));
      }
      res.json({ meetings });
    } catch (err) {
      fail(res, err, 'Failed to load meetings');
    }
  });

  app.post('/api/meetings', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const actor = req.clinician!;
      if (!isCoordinator(actor)) return deny(res);
      const title = String(req.body?.title ?? '').trim();
      const organBoard = req.body?.organBoard as MdtMeeting['organBoard'];
      const scheduledStart = String(req.body?.scheduledStart ?? '').trim();
      const durationMinutes = Number(req.body?.durationMinutes ?? (await getSettings()).defaultMeetingMinutes);
      if (!title || title.length > 200 || scheduledStart.length > 40 || Number.isNaN(Date.parse(scheduledStart))
        || !Number.isInteger(durationMinutes) || durationMinutes < 15 || durationMinutes > 240) {
        return res.status(400).json({ error: 'Enter a valid meeting title, start time and duration.' });
      }
      const id = `mtg-${crypto.randomUUID().slice(0, 16)}`;
      const prepared = await db.transaction(async () => {
        const prepared = await prepareMeeting(actor, organBoard, req.body, true);
        if (!prepared) return false;
        const now = new Date().toISOString();
        await db.execute(`INSERT INTO mdt_meetings (id, title, organ_board, scheduled_start, duration_minutes,
          chair_name, room_status, agenda_json, active_case_id, created_at, assignments_json)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
          id, title, organBoard, scheduledStart, durationMinutes, prepared.chairName, 'Scheduled',
          JSON.stringify(prepared.agenda), null, now, JSON.stringify(prepared.assignments),
        ]);
        for (const item of prepared.agenda) {
          await db.execute("UPDATE patient_cases SET status = 'Scheduled', updated_at = ? WHERE id = ? AND status = 'Intake'", [now, item.caseId]);
        }
        await logAudit(actor, 'MEETING_SCHEDULED', 'mdt_meeting', id, 'Scheduled board meeting.');
        return true;
      });
      if (!prepared) return res.status(400).json({ error: 'Choose eligible boards, a chair and a radiology presenter for each agenda case.' });
      res.status(201).json({ meeting: await loadMeeting(id) });
    } catch (err) {
      fail(res, err, 'Failed to schedule meeting');
    }
  });

  app.patch('/api/meetings/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const actor = req.clinician!;
      await db.transaction(async () => {
        const current = await loadMeeting(req.params.id, true);
        if (!current || !await canSeeMeeting(actor, current)) return deny(res, 404);
        const legacy = !current.chairId && current.roomStatus !== 'Completed';
        const coordinator = managesMeeting(actor, current) || (legacy && current.organBoard === 'Multi-Organ' && !current.participatingBoards.length);

        const chair = isActingChair(actor, current);
        if (!coordinator && !chair) return deny(res);
        if (current.archivedAt || current.revision !== req.body?.revision) {
          return res.status(409).json({ error: 'The meeting changed or is archived. Reload the schedule.' });
        }
        let status = req.body.roomStatus ?? current.roomStatus;
        let agenda = current.agenda;
        let activeCaseId = current.activeCaseId;
        let chairName = current.chairName;
        let assignments = { chairId: current.chairId, deputyId: current.deputyId, actingChairId: current.actingChairId, participatingBoards: current.participatingBoards };
        if ('chairId' in req.body || 'deputyId' in req.body || 'participatingBoards' in req.body) {
          if (!coordinator || (!legacy && (current.roomStatus !== 'Scheduled' || status !== 'Scheduled'))) return deny(res);
          status = 'Scheduled';
          activeCaseId = null;
          const prepared = await prepareMeeting(actor, current.organBoard, req.body);
          if (!prepared) return res.status(400).json({ error: 'Review the assignments and agenda.' });
          ({ agenda, chairName, assignments } = prepared);
        } else if (current.roomStatus === 'Scheduled' && status === 'Live') {
          if (!coordinator) return deny(res);
          const prepared = await prepareMeeting(actor, current.organBoard, { ...assignments, agenda });
          if (!prepared) return res.status(409).json({ error: 'Confirm an eligible chair and presenter for every case before launching.' });
          activeCaseId = agenda[0].caseId;
        } else if (current.roomStatus === 'Live' && (status === 'Live' || status === 'Completed')) {
          if (!coordinator && !chair) return deny(res);
          if ('presenterId' in req.body) {
            if (!coordinator || status !== 'Live' || !current.activeCaseId || req.body.handover || 'activeCaseId' in req.body) return deny(res);
            const patientCase = await loadCase(current.activeCaseId, true);
            const presenter = await clinicianById(req.body.presenterId);
            if (!patientCase || !presenter || !isRadiologist(presenter) || !canReadCase(presenter, patientCase)
              || !presenter.boards.some((board) => current.participatingBoards.includes(board))) {
              return res.status(400).json({ error: 'Choose an eligible radiologist for the active case.' });
            }
            agenda = agenda.map((item) => item.caseId === current.activeCaseId
              ? { ...item, presenterId: presenter.id, presenterName: presenter.fullName, presenterSpecialty: presenter.specialty }
              : item);
          }
          if (req.body.handover) {
            if (!chair || actor.id !== current.chairId || !current.deputyId || status !== 'Live') return deny(res);
            const deputy = await clinicianById(current.deputyId);
            if (!deputy || !isSpecialist(deputy) || !deputy.isChair || !current.participatingBoards.every((board) => deputy.boards.includes(board))) return deny(res);
            assignments.actingChairId = deputy.id;
          }
          activeCaseId = status === 'Completed' ? null : req.body.activeCaseId ?? current.activeCaseId;
          if (activeCaseId && !agenda.some((item) => item.caseId === activeCaseId)) {
            return res.status(400).json({ error: 'Choose a case on the agenda.' });
          }
          if (current.activeCaseId && current.activeCaseId !== activeCaseId) {
            agenda = agenda.map((item) => item.caseId === current.activeCaseId ? { ...item, completed: true } : item);
          }
        } else {
          return res.status(409).json({ error: 'This meeting transition is unavailable.' });
        }
        const now = new Date().toISOString();
        for (const item of agenda) {
          const patientCase = await loadCase(item.caseId, true);
          if (!patientCase || !canReadCase(actor, patientCase)) return deny(res);
          if (item.caseId === activeCaseId && patientCase.archivedAt) {
            return res.status(409).json({ error: 'The active case is archived. Restore it or choose another case.' });
          }
        }
        await db.execute(`UPDATE mdt_meetings SET room_status = ?, active_case_id = ?, agenda_json = ?,
          assignments_json = ?, chair_name = ?, revision = revision + 1 WHERE id = ?`,
          [status, activeCaseId, JSON.stringify(agenda), JSON.stringify(assignments), chairName, current.id]);
        for (const item of agenda) {
          await db.execute("UPDATE patient_cases SET status = 'Scheduled', updated_at = ? WHERE id = ? AND status = 'Intake'", [now, item.caseId]);
        }
        if (activeCaseId) await db.execute("UPDATE patient_cases SET status = 'In Review', updated_at = ? WHERE id = ? AND status IN ('Intake', 'Scheduled')", [now, activeCaseId]);
        await logAudit(actor, 'MEETING_UPDATED', 'mdt_meeting', current.id, `Updated board meeting (${status}).`);
      });
      if (res.headersSent) return;
      const meeting = (await loadMeeting(req.params.id))!;
      boardHub.clearPresenter(`meeting:${meeting.id}`);
      void boardHub.broadcast(`meeting:${meeting.id}`, { type: 'meeting:updated', payload: meeting });
      res.json({ meeting: await visibleMeeting(actor, meeting) });
    } catch (err) {
      fail(res, err, 'Failed to update meeting');
    }
  });

  for (const [verb, archive] of [['archive', true], ['restore', false]] as const) {
    app.post(`/api/meetings/:id/${verb}`, requireAuth, async (req: AuthenticatedRequest, res) => {
      try {
        const row = await db.queryOne<Record<string, unknown>>(
          'SELECT * FROM mdt_meetings WHERE id = ?',
          [req.params.id],
        );
        if (!row) {
          res.status(404).json({ error: 'Meeting not found.' });
          return;
        }
        const current = mapMeetingRow(row);
        const admin = req.clinician!.isAccessAdmin;
        if (!admin && !managesMeeting(req.clinician!, current)) return deny(res);
        // Only the master administrator may close a live session that was left running.
        const forceClose = archive && current.roomStatus === 'Live';
        if (forceClose && !admin) {
          res.status(409).json({ error: 'A live meeting cannot be archived. End the session first.' });
          return;
        }
        await db.transaction(async () => {
          if (forceClose) {
            await db.execute("UPDATE mdt_meetings SET room_status = 'Completed', active_case_id = NULL, revision = revision + 1, archived_at = ? WHERE id = ?",
              [new Date().toISOString(), current.id]);
          } else {
            await db.execute('UPDATE mdt_meetings SET archived_at = ? WHERE id = ?', [archive ? new Date().toISOString() : null, current.id]);
          }
          await logAudit(
            req.clinician!,
            forceClose ? 'MEETING_FORCE_CLOSED' : archive ? 'MEETING_ARCHIVED' : 'MEETING_RESTORED',
            'mdt_meeting',
            current.id,
            forceClose ? `Closed and archived live meeting "${current.title}".` : `${archive ? 'Archived' : 'Restored'} meeting "${current.title}".`,
          );
        });
        if (forceClose) {
          boardHub.clearPresenter(`meeting:${current.id}`);
          void boardHub.broadcast(`meeting:${current.id}`, { type: 'meeting:updated', payload: await loadMeeting(current.id) });
        }
        const updated = await db.queryOne<Record<string, unknown>>(
          'SELECT * FROM mdt_meetings WHERE id = ?',
          [current.id],
        );
        res.json({ meeting: mapMeetingRow(updated!) });
      } catch (err) {
        fail(res, err, `Failed to ${verb} meeting`);
      }
    });
  }

  // --- Consensus Votes & Sign-Off ---
  app.get('/api/cases/:id/votes', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      if (typeof req.query.meetingId === 'string') {
        const actor = req.clinician!;
        const patientCase = await loadCase(req.params.id);
        const meeting = await loadMeeting(req.query.meetingId);
        if (!patientCase || !meeting || !readMeeting(actor, meeting) || !meeting.agenda.some((item) => item.caseId === patientCase.id)) return deny(res, 404);
        const votes = patientCase.consensus?.meetingId === meeting.id && patientCase.consensus.quorumVotes
          ? patientCase.consensus.quorumVotes : await eligibleMeetingVotes(patientCase, meeting);
        return res.json({ votes });
      }
      res.json({ votes: await allCaseVotes(req.params.id) });
    } catch (err) {
      fail(res, err, 'Failed to load votes');
    }
  });

  async function activeMeetingFor(actor: Clinician, id: string, caseId: string, res: express.Response) {
    const meeting = await loadMeeting(id, true);
    if (!meeting || !readMeeting(actor, meeting)) { deny(res, 404); return null; }
    if (meeting.archivedAt || meeting.roomStatus !== 'Live' || meeting.activeCaseId !== caseId
      || !meeting.agenda.some((item) => item.caseId === caseId)) {
      res.status(409).json({ error: 'Open the active case in a live meeting.' });
      return null;
    }
    return meeting;
  }

  app.post('/api/cases/:id/votes', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const actor = req.clinician!;
      if (!isSpecialist(actor)) return deny(res);
      const caseId = req.params.id;
      const meetingId = String(req.body?.meetingId ?? '');
      const optionLabel = String(req.body?.optionLabel ?? '').trim();
      const rationale = String(req.body?.rationale ?? '').trim();
      if (!meetingId || !optionLabel || optionLabel.length > 160 || !rationale || rationale.length > 5000) {
        return res.status(400).json({ error: 'Choose a treatment option and enter a rationale.' });
      }
      const votes = await db.transaction(async () => {
        const meeting = await activeMeetingFor(actor, meetingId, caseId, res);
        if (!meeting) return;
        const patientCase = await loadCase(caseId, true);
        if (!patientCase || !canReadCase(actor, patientCase)) return deny(res, 404);
        if (patientCase.archivedAt || patientCase.consensus) return res.status(409).json({ error: 'Voting is closed for this case.' });
        const existing = await db.queryOne('SELECT id FROM meeting_case_votes WHERE case_id = ? AND meeting_id = ? AND clinician_id = ?',
          [caseId, meetingId, actor.id]);
        const now = new Date().toISOString();
        if (existing) {
          await db.execute('UPDATE meeting_case_votes SET option_label = ?, rationale = ?, specialty = ?, created_at = ? WHERE id = ?',
            [optionLabel, rationale, actor.specialty, now, String(existing.id)]);
        } else {
          await db.execute(`INSERT INTO meeting_case_votes
            (id, case_id, meeting_id, clinician_id, clinician_name, specialty, option_label, rationale, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
            `vote-${crypto.randomUUID().slice(0, 16)}`, caseId, meetingId, actor.id, actor.fullName, actor.specialty, optionLabel, rationale, now,
          ]);
        }
        await logAudit(actor, 'VOTE_CAST', 'patient_case', caseId, 'Recorded a clinical vote.');
        return eligibleMeetingVotes(patientCase, meeting);
      });
      if (res.headersSent) return;
      void boardHub.broadcast(`meeting:${meetingId}`, { type: 'vote:updated', payload: { caseId, votes } });
      res.json({ votes });
    } catch (err) {
      fail(res, err, 'Failed to record vote');
    }
  });

  async function allCaseVotes(caseId: string) {
    const rows = await db.query(`SELECT * FROM consensus_votes WHERE case_id = ?
      UNION ALL SELECT * FROM meeting_case_votes WHERE case_id = ? ORDER BY created_at DESC`, [caseId, caseId]);
    return rows.map(mapVoteRow);
  }

  async function meetingVotes(caseId: string, meetingId: string) {
    return (await db.query('SELECT * FROM meeting_case_votes WHERE case_id = ? AND meeting_id = ? ORDER BY created_at DESC', [caseId, meetingId])).map(mapVoteRow);
  }

  async function eligibleMeetingVotes(patientCase: PatientCase, meeting: MdtMeeting, lock = false) {
    const votes = [];
    for (const vote of await meetingVotes(patientCase.id, meeting.id)) {
      const voter = await clinicianById(vote.clinicianId, lock);
      if (voter && isSpecialist(voter) && voter.specialty === vote.specialty
        && readMeeting(voter, meeting) && canReadCase(voter, patientCase)) votes.push(vote);
    }
    return votes;
  }

  app.put('/api/cases/:id/consensus-draft', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const actor = req.clinician!;
      const caseId = req.params.id;
      const meetingId = String(req.body?.meetingId ?? '');
      const fields = ['primaryRecommendation', 'stagingConfirmed', 'clinicalRationale', 'clinicalTrialRecommended'] as const;
      const input = req.body ?? {};
      if (!fields.every((key) => typeof input[key] === 'string' && input[key].length <= 6000)
        || !Array.isArray(input.followUpActions) || input.followUpActions.length > 30
        || !input.followUpActions.every((item: unknown) => isPlainObject(item)
          && VALID_ROLES.has(item.specialty as SpecialtyRole)
          && typeof item.task === 'string' && item.task.length <= 1000
          && typeof item.dueWindow === 'string' && item.dueWindow.length <= 160)) {
        return res.status(400).json({ error: 'Enter a valid consensus draft.' });
      }
      await db.transaction(async () => {
        const meeting = meetingId ? await loadMeeting(meetingId, true) : null;
        const patientCase = await loadCase(caseId, true);
        if (!patientCase || !canReadCase(actor, patientCase)) return deny(res, 404);
        const chair = meeting && readMeeting(actor, meeting) && isActingChair(actor, meeting)
          && meeting.roomStatus === 'Live' && meeting.activeCaseId === caseId;
        if (!leadsCase(actor, patientCase) && !chair) return deny(res);
        if (patientCase.archivedAt || patientCase.consensus || (patientCase.consensusDraft?.revision ?? null) !== input.revision) {
          return res.status(409).json({ error: 'This draft changed or is read-only. Reload the case.' });
        }
        const draft = { ...Object.fromEntries(fields.map((key) => [key, input[key].trim()])),
          followUpActions: input.followUpActions.map(({ specialty, task, dueWindow }: ConsensusPlan['followUpActions'][number]) => ({ specialty, task: task.trim(), dueWindow: dueWindow.trim() })),
          revision: crypto.randomUUID(),
        };
        // Sign-off enforces the same cap, so an over-size draft must fail here rather than at the table.
        if (Buffer.byteLength(JSON.stringify(draft), 'utf8') > 60000) {
          return res.status(400).json({ error: 'The consensus draft is too long. Shorten it and save again.' });
        }
        await db.execute('UPDATE patient_cases SET draft_json = ? WHERE id = ?', [JSON.stringify(draft), caseId]);
        await logAudit(actor, 'CONSENSUS_DRAFT_UPDATED', 'patient_case', caseId, 'Saved consensus draft.');
      });
      if (res.headersSent) return;
      const patientCase = await loadCase(caseId);
      if (meetingId && await canReadRoomCase(actor, `meeting:${meetingId}`, caseId)) {
        void boardHub.broadcast(`meeting:${meetingId}`, { type: 'case:updated', payload: { caseId, patientCase } });
      }
      res.json({ patientCase });
    } catch (err) {
      fail(res, err, 'Failed to save consensus draft');
    }
  });

  app.post('/api/cases/:id/consensus', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const actor = req.clinician!;
      const caseId = req.params.id;
      const meetingId = String(req.body?.meetingId ?? '');
      await db.transaction(async () => {
        const meeting = await activeMeetingFor(actor, meetingId, caseId, res);
        if (!meeting) return;
        if (!isActingChair(actor, meeting)) return deny(res);
        const patientCase = await loadCase(caseId, true);
        if (!patientCase || !canReadCase(actor, patientCase)) return deny(res, 404);
        const draft = patientCase.consensusDraft;
        if (patientCase.archivedAt || patientCase.consensus || !draft || draft.revision !== req.body?.revision
          || !draft.primaryRecommendation || !draft.clinicalRationale || !draft.stagingConfirmed) {
          return res.status(409).json({ error: 'Save a current draft with the staging, treatment recommendation and rationale before signing.' });
        }
        const votes = await eligibleMeetingVotes(patientCase, meeting, true);
        if (!calculateConsensusQuorum(votes).quorumMet) {
          return res.status(409).json({ error: 'Three eligible voting specialties are required before sign-off.' });
        }
        const now = new Date().toISOString();
        const { revision, ...plan } = draft;
        const annotations = (await db.query('SELECT * FROM imaging_annotations WHERE case_id = ?', [caseId])).map(mapAnnotationRow);
        const consensus: ConsensusPlan = { ...plan, signedOffBy: actor.fullName, signedOffSpecialty: actor.specialty, signedOffAt: now };
        const signedPlan = JSON.stringify(consensus);
        if (Buffer.byteLength(signedPlan, 'utf8') > 60000) return res.status(400).json({ error: 'Shorten the consensus plan before ratifying.' });
        const signoff = { signedOffById: actor.id, meetingId, quorumVotes: votes,
          reportText: formatConsensusReportText({ ...patientCase, consensus }, votes, annotations) };
        await db.execute("UPDATE patient_cases SET consensus_json = ?, signoff_json = ?, status = 'Consensus Reached', updated_at = ? WHERE id = ?",
          [signedPlan, JSON.stringify(signoff), now, caseId]);
        await logAudit(actor, 'CONSENSUS_SIGNED', 'patient_case', caseId, `Ratified consensus in meeting ${meetingId}.`);
      });
      if (res.headersSent) return;
      const patientCase = await loadCase(caseId);
      const event = { type: 'consensus:signed', payload: { caseId, patientCase } };
      void boardHub.broadcast(`meeting:${meetingId}`, event);
      void boardHub.broadcast(`case:${caseId}`, event);
      res.json({ patientCase });
    } catch (err) {
      fail(res, err, 'Failed to sign consensus');
    }
  });

  app.post('/api/cases/:id/export', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const actor = req.clinician!;
      const patientCase = (await loadCase(req.params.id))!;
      const signed = patientCase.consensus;
      const meeting = signed?.meetingId ? await loadMeeting(signed.meetingId) : null;
      if (!leadsCase(actor, patientCase) && !managesBoard(actor, patientCase.organBoard)
        && !(meeting && readMeeting(actor, meeting) && isActingChair(actor, meeting))
        && signed?.signedOffById !== actor.id) return deny(res);
      if (!signed) return res.status(409).json({ error: 'Ratify consensus before exporting.' });
      const stored = await db.queryOne('SELECT signoff_json, consensus_json FROM patient_cases WHERE id = ?', [patientCase.id]);
      const reportText = JSON.parse(String(stored?.signoff_json ?? stored?.consensus_json ?? '{}')).reportText;
      const text = reportText ?? formatConsensusReportText(patientCase,
        (await db.query('SELECT * FROM consensus_votes WHERE case_id = ?', [patientCase.id])).map(mapVoteRow),
        (await db.query('SELECT * FROM imaging_annotations WHERE case_id = ?', [patientCase.id])).map(mapAnnotationRow));
      await logAudit(actor, 'REPORT_EXPORTED', 'patient_case', patientCase.id, 'Exported signed consensus report.');
      res.json({ text });
    } catch (err) {
      fail(res, err, 'Failed to export the signed report');
    }
  });

  app.get('/api/messages', requireAuth, async (req, res) => {
    try {
      const roomId = String(req.query.roomId ?? '').trim();
      if (!roomId) {
        res.status(400).json({ error: 'roomId query parameter is required.' });
        return;
      }
      const actor = (req as AuthenticatedRequest).clinician!;
      if (!await canReadRoom(actor, roomId)) return deny(res, 404);
      const rows = await db.query(
        'SELECT * FROM case_messages WHERE room_id = ? ORDER BY created_at ASC',
        [roomId],
      );
      const messages = [];
      for (const message of rows.map(mapMessageRow)) {
        if (await canReadRoomCase(actor, roomId, message.caseId)) messages.push(message);
      }
      res.json({ messages });
    } catch (err) {
      fail(res, err, 'Failed to load messages');
    }
  });

  app.post('/api/messages', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const roomId = String(req.body?.roomId ?? '').trim();
      const caseId = req.body?.caseId ? String(req.body.caseId) : null;
      const tag = String(req.body?.tag ?? 'General').trim();
      const body = String(req.body?.body ?? '').trim();

      if (!roomId || !body || roomId.length > 96 || body.length > 4000 || !VALID_MESSAGE_TAGS.has(tag)) {
        res.status(400).json({ error: 'Message room and content (up to 4,000 characters) are required, with a valid tag.' });
        return;
      }

      const actor = req.clinician!;
      if (!await canReadRoom(actor, roomId) || !await canReadRoomCase(actor, roomId, caseId)) return deny(res, 404);
      const patientCase = caseId ? await loadCase(caseId) : null;
      const meeting = roomId.startsWith('meeting:') ? await loadMeeting(roomId.slice(8)) : null;
      if (patientCase?.archivedAt || meeting?.archivedAt || meeting?.roomStatus === 'Completed') {
        return res.status(409).json({ error: 'This discussion is read-only.' });
      }
      const id = `msg-${crypto.randomUUID().slice(0, 16)}`;
      const now = new Date().toISOString();
      await db.execute(
        `INSERT INTO case_messages (
          id, room_id, case_id, sender_id, sender_name, sender_specialty, tag, body, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          roomId,
          caseId,
          req.clinician!.id,
          req.clinician!.fullName,
          req.clinician!.specialty,
          tag,
          body,
          now,
        ],
      );

      const createdRow = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM case_messages WHERE id = ?',
        [id],
      );
      const message = mapMessageRow(createdRow!);
      boardHub.broadcast(roomId, { type: 'chat:new', payload: message });
      res.status(201).json({ message });
    } catch (err) {
      fail(res, err, 'Failed to send message');
    }
  });

  app.post('/api/analytics/export', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const actor = req.clinician!;
      if (!isCoordinator(actor) && !actor.isAccessAdmin) return deny(res);
      const { board, timeframe } = req.body ?? {};
      const scope = actor.isAccessAdmin ? allBoardNames() : actor.boards;
      if (!['30d', '90d', '6m'].includes(timeframe) || (board !== 'All' && !scope.includes(board))) {
        return res.status(400).json({ error: 'Choose a valid board and reporting window.' });
      }
      const cases = (await db.query('SELECT * FROM patient_cases WHERE archived_at IS NULL')).map(mapCaseRow)
        .filter((item) => scope.includes(item.organBoard) && (board === 'All' || item.organBoard === board));
      const meetings = await Promise.all((await db.query('SELECT * FROM mdt_meetings WHERE archived_at IS NULL'))
        .map(mapMeetingRow).filter((item) => readMeeting(actor, item)).map((item) => visibleMeeting(actor, item)));
      const permittedBoards = board === 'All' ? scope : scope.filter((item) => item === board);
      const text = formatAnalyticsCsv(buildMdtThroughputSeries(cases, meetings, board, timeframe, permittedBoards),
        buildDiagnosisTrendsByOrgan(cases, meetings, timeframe, permittedBoards),
        buildProcessingTimeMetrics(cases, meetings, timeframe, undefined, permittedBoards, (await getSettings()).slaTargetHours));
      await logAudit(actor, 'ANALYTICS_EXPORTED', 'board', board, `Exported analytics for ${timeframe}.`);
      res.json({ text });
    } catch (err) {
      fail(res, err, 'Failed to export clinical analytics');
    }
  });

  // --- Audit Trail ---
  app.get('/api/audit', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const actor = req.clinician!;
      if (!actor.isAccessAdmin && !isCoordinator(actor) && !actor.isChair) return deny(res);
      // Each source keeps its own 80-entry budget so a busy one cannot hide the others.
      const PER_SOURCE = 80;
      const logs: ReturnType<typeof mapAuditRow>[] = [];
      if (actor.isAccessAdmin) {
        logs.push(...(await db.query(`SELECT * FROM audit_logs WHERE resource_type = 'clinician' ORDER BY created_at DESC LIMIT ${PER_SOURCE}`)).map(mapAuditRow));
      }
      if (isCoordinator(actor) && !actor.isAccessAdmin) {
        const rows = await db.query("SELECT * FROM audit_logs WHERE resource_type = 'clinician' AND clinician_boards_json IS NOT NULL ORDER BY created_at DESC LIMIT 1000");
        let kept = 0;
        for (const row of rows) {
          const boards = boardList(JSON.parse(String(row.clinician_boards_json)));
          if (boards?.length && boards.every((board) => actor.boards.includes(board))) { logs.push(mapAuditRow(row)); kept += 1; }
          if (kept >= PER_SOURCE) break;
        }
      }
      if (isCoordinator(actor) || (isSpecialist(actor) && actor.isChair)) {
        const rows = await db.query("SELECT * FROM audit_logs WHERE resource_type IN ('patient_case', 'mdt_meeting', 'board') ORDER BY created_at DESC LIMIT 1000");
        const cases = new Map<string, Awaited<ReturnType<typeof loadCase>>>();
        const meetings = new Map<string, Awaited<ReturnType<typeof loadMeeting>>>();
        let kept = 0;
        for (const log of rows.map(mapAuditRow)) {
          if (kept >= PER_SOURCE) break;
          let visible = false;
          if (log.resourceType === 'patient_case') {
            if (!cases.has(log.resourceId)) cases.set(log.resourceId, await loadCase(log.resourceId));
            const patientCase = cases.get(log.resourceId);
            visible = Boolean(patientCase && actor.boards.includes(patientCase.organBoard));
          } else if (log.resourceType === 'board') {
            visible = log.resourceId === 'All' || actor.boards.includes(log.resourceId as OrganBoard);
          } else {
            if (!meetings.has(log.resourceId)) meetings.set(log.resourceId, await loadMeeting(log.resourceId));
            const meeting = meetings.get(log.resourceId);
            visible = Boolean(meeting?.participatingBoards.length && meeting.participatingBoards.every((board) => actor.boards.includes(board)));
          }
          if (visible) { logs.push(log); kept += 1; }
        }
      }
      res.json({ logs: logs.sort((a, b) => b.createdAt.localeCompare(a.createdAt)) });
    } catch (err) {
      fail(res, err, 'Failed to load audit log');
    }
  });

  // --- Server-Side Gemini AI Diagnostic Decision Support Routes ---
  app.post('/api/ai/synthesize', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const caseId = String(req.body?.caseId ?? '').trim();
      const caseRow = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM patient_cases WHERE id = ?',
        [caseId],
      );
      if (!caseRow) {
        res.status(404).json({ error: 'Patient case not found.' });
        return;
      }
      const annotations = (
        await db.query('SELECT * FROM imaging_annotations WHERE case_id = ?', [caseId])
      ).map(mapAnnotationRow);

      const patientCase = mapCaseRow(caseRow);
      if (!isSpecialist(req.clinician!)) return deny(res);
      const result = await synthesizeCaseClinicalSupport(patientCase, annotations);

      await logAudit(
        req.clinician!,
        'AI_GUIDELINE_SYNTHESIS',
        'patient_case',
        caseId,
        `Generated AI guideline concordance review for ${patientCase.mrn}.`,
      );
      res.json({ synthesis: result });
    } catch (err) {
      // 503, not 502: Cloudflare (in front of production) swaps origin 502/504 bodies for its own HTML page.
      res.status(503).json({
        error: err instanceof Error ? err.message : 'AI clinical synthesis request failed.',
      });
    }
  });

  app.post('/api/ai/dicom-assist', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const caseId = String(req.body?.caseId ?? '').trim();
      const snapshotBase64 = String(req.body?.snapshotBase64 ?? '').trim();
      const rawMeta = req.body?.sliceMeta;

      if (!caseId || !snapshotBase64 || !isPlainObject(rawMeta)) {
        res.status(400).json({ error: 'Case ID, DICOM canvas snapshot, and slice metadata are required.' });
        return;
      }
      // These values go into the model prompt, so they are rebuilt from typed fields rather than passed through.
      const sliceMeta = {
        modality: String(rawMeta.modality ?? '').slice(0, 16),
        sliceIndex: Number(rawMeta.sliceIndex),
        totalSlices: Number(rawMeta.totalSlices),
        windowCenter: Number(rawMeta.windowCenter),
        windowWidth: Number(rawMeta.windowWidth),
        seriesDescription: String(rawMeta.seriesDescription ?? '').slice(0, 200),
      };
      if (![sliceMeta.sliceIndex, sliceMeta.totalSlices, sliceMeta.windowCenter, sliceMeta.windowWidth].every(Number.isFinite)) {
        res.status(400).json({ error: 'Slice metadata is not valid.' });
        return;
      }

      const caseRow = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM patient_cases WHERE id = ?',
        [caseId],
      );
      if (!caseRow) {
        res.status(404).json({ error: 'Patient case not found.' });
        return;
      }

      const patientCase = mapCaseRow(caseRow);
      if (!isRadiologist(req.clinician!)) return deny(res);
      const impression = await analyzeDicomSliceSnapshot(patientCase, snapshotBase64, sliceMeta);

      await logAudit(
        req.clinician!,
        'AI_DICOM_IMPRESSION',
        'patient_case',
        caseId,
        `Ran multimodal AI radiology assist on Slice ${Number(sliceMeta.sliceIndex) + 1} for ${patientCase.mrn}.`,
      );
      res.json({ impression });
    } catch (err) {
      res.status(503).json({
        error: err instanceof Error ? err.message : 'AI DICOM impression request failed.',
      });
    }
  });

  app.post('/api/ai/minutes', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const caseId = String(req.body?.caseId ?? '').trim();
      const roomId = String(req.body?.roomId ?? `case:${caseId}`).trim();
      const caseRow = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM patient_cases WHERE id = ?',
        [caseId],
      );
      if (!caseRow) {
        res.status(404).json({ error: 'Patient case not found.' });
        return;
      }

      const actor = req.clinician!;
      const patientCase = mapCaseRow(caseRow);
      if (!await canReadRoomCase(actor, roomId, caseId)) return deny(res, 404);
      const meeting = roomId.startsWith('meeting:') ? await loadMeeting(roomId.slice(8)) : null;
      if (!leadsCase(actor, patientCase) && !(meeting && isActingChair(actor, meeting) && meeting.activeCaseId === caseId && meeting.roomStatus === 'Live')) return deny(res);
      const messages = [];
      const rows = await db.query('SELECT * FROM case_messages WHERE case_id = ? AND room_id IN (?, ?) ORDER BY created_at ASC',
        [caseId, roomId, `case:${caseId}`]);
      for (const message of rows.map(mapMessageRow)) {
        if (await canReadRoomCase(actor, message.roomId, caseId)) messages.push(message);
      }
      const votes = meeting ? await eligibleMeetingVotes(patientCase, meeting) : await allCaseVotes(caseId);
      const minutes = await draftConsensusMinutes(patientCase, votes, messages);

      await logAudit(
        req.clinician!,
        'AI_MINUTES_DRAFTED',
        'patient_case',
        caseId,
        `Drafted MDT consensus minutes for ${patientCase.mrn}.`,
      );
      res.json({ minutes });
    } catch (err) {
      res.status(503).json({
        error: err instanceof Error ? err.message : 'AI consensus minutes drafting failed.',
      });
    }
  });

  app.post('/api/ai/chat', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const caseId = String(req.body?.caseId ?? '').trim();
      const question = String(req.body?.question ?? '').trim();
      // History is client-supplied: keep only well-formed turns so it cannot inject structure or crash the prompt builder.
      const history = (Array.isArray(req.body?.history) ? req.body.history : [])
        .filter((turn: unknown): turn is { role: 'user' | 'assistant'; text: string } => isPlainObject(turn)
          && (turn.role === 'user' || turn.role === 'assistant') && typeof turn.text === 'string')
        .slice(-8)
        .map((turn: { role: 'user' | 'assistant'; text: string }) => ({ role: turn.role, text: turn.text.slice(0, 4000) }));

      if (!caseId || !question) {
        res.status(400).json({ error: 'Case ID and clinician question are required.' });
        return;
      }
      if (question.length > 2000) {
        res.status(400).json({ error: 'Keep the question under 2,000 characters.' });
        return;
      }

      const caseRow = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM patient_cases WHERE id = ?',
        [caseId],
      );
      if (!caseRow) {
        res.status(404).json({ error: 'Patient case not found.' });
        return;
      }

      const annotations = (
        await db.query('SELECT * FROM imaging_annotations WHERE case_id = ?', [caseId])
      ).map(mapAnnotationRow);
      if (!isSpecialist(req.clinician!)) return deny(res);
      const answer = await answerCaseQuestion(mapCaseRow(caseRow), annotations, question, history);
      res.json({ answer });
    } catch (err) {
      res.status(503).json({
        error: err instanceof Error ? err.message : 'AI copilot response failed.',
      });
    }
  });

  // Browsers ask for /favicon.ico on every visit and no page declares an icon; answer quietly instead of a 404 in the console.
  app.get('/favicon.ico', (_req, res) => res.status(204).end());

  registerAdminRoutes(app, {
    logAudit, deny, fail, clinicianById, envAdminId: ACCESS_ADMIN_ID, envOwnerEmail: ACCESS_OWNER_EMAIL,
    envRegistrationCode: REGISTRATION_CODE, demoMode: DEMO_MODE,
  });

  // Unknown API paths must answer in JSON, not fall through to the site/SPA HTML.
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  // --- Mount Vite Dev Middleware or Production Static Bundle ---
  const server = http.createServer(app);
  boardHub.attach(server);

  // Marketing site at /, clinical app at /app (API and WebSocket stay at /api and /ws).
  const sitePath = path.resolve(process.cwd(), 'site');
  app.get(/^\/app$/, (req, res) => res.redirect(301, `/app/${req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : ''}`));
  // /guides is both the guides page (guides.html) and the folder of PDFs (site/guides/); serve the page here so the folder redirect and the clean-URL redirect below cannot loop.
  app.get(/^\/guides\/?$/, (req, res) => {
    if (req.path.endsWith('/')) return res.redirect(301, '/guides');
    res.sendFile(path.join(sitePath, 'guides.html'));
  });
  // /security/ is a typo for /security: send it to the real page instead of the 404 fallback.
  app.get(/^\/([a-z0-9-]+)\/$/, (req, res, next) => {
    const page = req.params[0];
    if (page !== 'app' && fs.existsSync(path.join(sitePath, `${page}.html`))) res.redirect(301, `/${page}`);
    else next();
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      // fs.deny replaces Vite's defaults, so they are repeated; data/ holds the local SQLite file.
      server: {
        middlewareMode: true,
        ws: process.env.DISABLE_HMR === 'true' ? false : { server },
        fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/data/**', 'server.js'] },
      },
      appType: 'spa',
    });
    app.use(express.static(sitePath, { extensions: ['html'] }));
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    // Browser caching keeps repeat visits off the Worker -> Hostinger path, whose CDN rate-limits bursts.
    // Vite assets are content-hashed, so they can be cached for a year; site.css/site.js are not, so 5 minutes.
    app.use(
      '/app',
      express.static(distPath, {
        setHeaders: (res, filePath) => {
          if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      }),
    );
    // A missing asset (anything with a file extension) must 404, not come back as the HTML shell.
    app.get('/app/*', (req, res, next) => {
      if (path.extname(req.path)) return next();
      res.sendFile(path.join(distPath, 'index.html'));
    });
    app.use(
      express.static(sitePath, {
        extensions: ['html'],
        setHeaders: (res, filePath) => {
          if (/\.(css|js)$/.test(filePath)) res.setHeader('Cache-Control', 'public, max-age=300');
        },
      }),
    );
    app.use((req, res) => {
      if (path.extname(req.path) && path.extname(req.path) !== '.html') return res.status(404).type('text/plain').send('Not found');
      res.status(404).sendFile(path.join(sitePath, 'index.html'));
    });
  }

  // Last-resort handler so a bad request body returns JSON instead of an HTML stack trace.
  app.use((err: { status?: number; type?: string }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (err.type === 'entity.too.large') {
      res.status(413).json({ error: 'The request is too large.' });
    } else if (err.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'The request body is not valid JSON.' });
    } else {
      console.error('[api] Unhandled error', err);
      res.status(err.status && err.status >= 400 && err.status < 500 ? err.status : 500).json({ error: 'Request failed.' });
    }
  });

  await purgeExpiredSessions();
  const sessionSweep = setInterval(() => {
    purgeExpiredSessions().catch((err) => console.error('[auth] Session cleanup failed:', err));
  }, 60 * 60 * 1000);
  sessionSweep.unref();

  // Proxies in front (Cloudflare, Hostinger) reuse connections for about a minute; Node's 5 s default races them into 502s.
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;

  const port = Number(process.env.PORT || 3000);
  server.listen(port, '0.0.0.0', () => {
    console.log(`[OncoBoard MDT] Server listening on http://0.0.0.0:${port} (SQL Engine: ${db.engine.toUpperCase()})`);
  });

  // Hosts send SIGTERM on redeploy: stop taking requests, then release the database cleanly.
  const shutdown = (signal: string) => {
    console.log(`[OncoBoard MDT] ${signal} received, shutting down.`);
    server.close(() => {
      db.close().finally(() => process.exit(0));
    });
    // Open sockets and idle keep-alive connections would otherwise hold close() until the forced exit.
    boardHub.closeAll();
    server.closeIdleConnections();
    setTimeout(() => {
      console.warn('[OncoBoard MDT] Forced exit after 10 s; some connections did not close.');
      process.exit(0);
    }, 10_000).unref();
  };
  // A rejected promise nobody awaited would kill the process; log it and keep serving.
  process.on('unhandledRejection', (reason) => console.error('[OncoBoard MDT] Unhandled rejection:', reason));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

bootstrap().catch((err) => {
  console.error('[OncoBoard MDT] Fatal startup error:', err);
  process.exit(1);
});
