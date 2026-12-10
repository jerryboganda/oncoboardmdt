import type express from 'express';
import { loadCase } from './access';
import { isLocked, requireAuth, revokeAllSessions, revokeOtherSessions, type AuthenticatedRequest } from './auth';
import { db, mapAuditRow, mapClinicianRow, mapMeetingRow } from './db';
import {
  getRegistrationState, getSettings, rotateRegistrationCode, clearRegistrationCode, saveSettings, setRegistrationOpen,
  validateSettings,
} from './settings';
import { boardHub } from './ws';
import {
  activeBoardNames, BOARD_NAME_PATTERN, getBoardRecord, getBoardRegistry, RESERVED_BOARD_NAMES,
} from '../src/lib/boardRegistry';
import { isSpecialist } from '../src/lib/access';
import type {
  AdminAccount, AdminOverview, AdminSecurity, AuditPage, BoardRecord, BoardUsage, Clinician, DeletedClinician,
  SpecialtyRole,
} from '../src/types';

export interface AdminDeps {
  logAudit: (
    actor: { id: string; fullName: string; specialty: SpecialtyRole },
    action: string, resourceType: string, resourceId: string, detail: string, clinicianBoards?: string[],
  ) => Promise<void>;
  deny: (res: express.Response, status?: number) => false;
  fail: (res: express.Response, err: unknown, fallback: string) => void;
  clinicianById: (id: unknown, lock?: boolean) => Promise<Clinician | null>;
  envAdminId?: string;
  envOwnerEmail?: string;
  envRegistrationCode: string;
  demoMode: boolean;
}

const HUES = new Set(['sky', 'violet', 'pink', 'amber', 'emerald']);
const PRESETS = new Set(['thoracic_ct', 'neuro_mri', 'breast_mri', 'gi_liver_ct', 'heme_pet_ct']);
const STAGING = new Set(['generic', 'ajcc8-lung']);

const csvCell = (value: string): string => `"${(/^[=+\-@\t\r]/.test(value) ? `'${value}` : value).replace(/"/g, '""')}"`;

export function registerAdminRoutes(app: express.Express, deps: AdminDeps): void {
  const { logAudit, deny, fail, clinicianById } = deps;

  const adminOnly: express.RequestHandler = (req, res, next) => {
    if (!(req as AuthenticatedRequest).clinician?.isAccessAdmin) { deny(res); return; }
    next();
  };
  const guard = [requireAuth, adminOnly];
  const now = () => new Date().toISOString();

  // Same list the sign-in and client use, so a name is never valid on one side only.
  const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

  // --- Shared context for every signed-in clinician ---
  app.get('/api/meta', requireAuth, async (_req, res) => {
    try {
      res.json({ boards: getBoardRegistry(), settings: await getSettings() });
    } catch (err) {
      fail(res, err, 'Failed to load platform settings');
    }
  });

  // --- Overview ---
  app.get('/api/admin/overview', ...guard, async (_req, res) => {
    try {
      const people = (await db.query('SELECT * FROM clinicians')).map((row) => ({ row, c: mapClinicianRow(row) }));
      const present = people.filter(({ row }) => !row.deleted_at);
      const working = present.filter(({ row }) => !row.disabled_at);
      const caseRows = await db.query(
        'SELECT organ_board, urgency, lead_clinician_id, archived_at, CASE WHEN consensus_json IS NULL THEN 0 ELSE 1 END AS has_consensus FROM patient_cases',
      );
      const meetings = (await db.query('SELECT * FROM mdt_meetings')).map(mapMeetingRow).filter((m) => !m.archivedAt);
      const sessionRow = await db.queryOne<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM sessions WHERE expires_at > ?', [now()]);

      const open = caseRows.filter((row) => !row.archived_at && !Number(row.has_consensus));
      const workingLead = new Map(working.map(({ c }) => [c.id, c]));
      const casesWithoutLead = open.filter((row) => {
        const lead = workingLead.get(String(row.lead_clinician_id));
        return !lead || !isSpecialist(lead) || !lead.boards.includes(String(row.organ_board));
      }).length;

      const boards: BoardUsage[] = getBoardRegistry().map((board) => ({
        name: board.name,
        clinicians: working.filter(({ c }) => c.accessApproved && c.boards.includes(board.name)).length,
        openCases: open.filter((row) => row.organ_board === board.name).length,
        archivedCases: caseRows.filter((row) => row.organ_board === board.name && row.archived_at).length,
        meetings: meetings.filter((m) => m.participatingBoards.includes(board.name)).length,
      }));
      const boardsWithoutCoordinator = getBoardRegistry().filter((board) => !board.archivedAt
        && !working.some(({ c }) => c.accessApproved && c.specialty === 'MDT Coordinator' && c.boards.includes(board.name))).map((board) => board.name);

      const overview: AdminOverview = {
        clinicians: {
          active: working.filter(({ c }) => c.accessApproved).length,
          pending: working.filter(({ c }) => !c.accessApproved && !c.isAccessAdmin).length,
          deactivated: present.length - working.length,
          deleted: people.length - present.length,
        },
        boards,
        meetings: {
          scheduled: meetings.filter((m) => m.roomStatus === 'Scheduled').length,
          live: meetings.filter((m) => m.roomStatus === 'Live').length,
        },
        cases: {
          open: open.length,
          urgent: open.filter((row) => row.urgency === 'Urgent').length,
          consensus: caseRows.filter((row) => !row.archived_at && Number(row.has_consensus)).length,
          archived: caseRows.filter((row) => row.archived_at).length,
        },
        sessions: Number(sessionRow?.cnt ?? 0),
        attention: { casesWithoutLead, boardsWithoutCoordinator },
        recent: (await db.query('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 8')).map(mapAuditRow),
      };
      res.json(overview);
    } catch (err) {
      fail(res, err, 'Failed to load the administration overview');
    }
  });

  // --- Boards ---
  function readBoardInput(body: unknown, current?: BoardRecord): { error: string } | { values: Pick<BoardRecord, 'name' | 'description' | 'hue' | 'dicomPreset' | 'staging'> } {
    const input = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
    const name = 'name' in input || !current ? String(input.name ?? '').trim().replace(/\s+/g, ' ') : current.name;
    const description = 'description' in input || !current ? String(input.description ?? '').trim() : current.description;
    const hue = String(input.hue ?? current?.hue ?? '');
    const dicomPreset = String(input.dicomPreset ?? current?.dicomPreset ?? '');
    const staging = String(input.staging ?? current?.staging ?? 'generic');
    if (!BOARD_NAME_PATTERN.test(name)) {
      return { error: 'Enter a board name of 2 to 32 characters using letters, numbers, spaces, & or -.' };
    }
    if (RESERVED_BOARD_NAMES.includes(name.toLowerCase())) return { error: 'That name is reserved. Choose another board name.' };
    if (getBoardRegistry().some((board) => board.name !== current?.name && sameName(board.name, name))) {
      return { error: 'A board with that name already exists.' };
    }
    if (description.length > 255) return { error: 'The description must be 255 characters or fewer.' };
    if (!HUES.has(hue)) return { error: 'Choose a board colour.' };
    if (!PRESETS.has(dicomPreset)) return { error: 'Choose an imaging preset.' };
    if (!STAGING.has(staging)) return { error: 'Choose a staging profile.' };
    return { values: { name, description, hue: hue as BoardRecord['hue'], dicomPreset: dicomPreset as BoardRecord['dicomPreset'], staging: staging as BoardRecord['staging'] } };
  }

  app.post('/api/admin/boards', ...guard, async (req: AuthenticatedRequest, res) => {
    try {
      const parsed = readBoardInput(req.body);
      if ('error' in parsed) return res.status(400).json({ error: parsed.error });
      const { values } = parsed;
      const sortOrder = Math.max(0, ...getBoardRegistry().map((board) => board.sortOrder)) + 10;
      await db.transaction(async () => {
        await db.execute(`INSERT INTO boards (name, description, hue, dicom_preset, staging, sort_order, archived_at, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, [values.name, values.description, values.hue, values.dicomPreset, values.staging, sortOrder, null, now()]);
        await logAudit(req.clinician!, 'BOARD_CREATED', 'board', values.name, `Created the ${values.name} board.`);
      });
      await db.refreshBoards();
      boardHub.recheckAccess(true);
      res.status(201).json({ boards: getBoardRegistry() });
    } catch (err) {
      if (['ER_DUP_ENTRY', 'SQLITE_CONSTRAINT_PRIMARYKEY', 'SQLITE_CONSTRAINT_UNIQUE'].includes((err as { code?: string }).code ?? '')) {
        return res.status(409).json({ error: 'A board with that name already exists.' });
      }
      fail(res, err, 'Failed to create the board');
    }
  });

  // A rename rewrites every stored reference in one transaction. Audit rows keep their text; only their board scope follows.
  async function renameBoardEverywhere(from: string, to: string): Promise<void> {
    const swap = (list: unknown[]) => list.map((item) => (item === from ? to : item));
    const needle = `%"${from}"%`;
    await db.execute('UPDATE boards SET name = ? WHERE name = ?', [to, from]);
    for (const row of await db.query('SELECT id, access_json FROM clinicians WHERE access_json LIKE ?', [needle])) {
      const access = JSON.parse(String(row.access_json));
      if (Array.isArray(access.boards)) await db.execute('UPDATE clinicians SET access_json = ? WHERE id = ?', [JSON.stringify({ ...access, boards: swap(access.boards) }), String(row.id)]);
    }
    await db.execute('UPDATE patient_cases SET organ_board = ? WHERE organ_board = ?', [to, from]);
    for (const row of await db.query('SELECT id, referrals_json FROM patient_cases WHERE referrals_json LIKE ?', [needle])) {
      await db.execute('UPDATE patient_cases SET referrals_json = ? WHERE id = ?', [JSON.stringify(swap(JSON.parse(String(row.referrals_json)))), String(row.id)]);
    }
    await db.execute('UPDATE mdt_meetings SET organ_board = ? WHERE organ_board = ?', [to, from]);
    for (const row of await db.query('SELECT id, assignments_json FROM mdt_meetings WHERE assignments_json LIKE ?', [needle])) {
      const assignments = JSON.parse(String(row.assignments_json));
      if (Array.isArray(assignments.participatingBoards)) {
        await db.execute('UPDATE mdt_meetings SET assignments_json = ? WHERE id = ?', [JSON.stringify({ ...assignments, participatingBoards: swap(assignments.participatingBoards) }), String(row.id)]);
      }
    }
    await db.execute("UPDATE audit_logs SET resource_id = ? WHERE resource_type = 'board' AND resource_id = ?", [to, from]);
    for (const row of await db.query('SELECT id, clinician_boards_json FROM audit_logs WHERE clinician_boards_json LIKE ?', [needle])) {
      await db.execute('UPDATE audit_logs SET clinician_boards_json = ? WHERE id = ?', [JSON.stringify(swap(JSON.parse(String(row.clinician_boards_json)))), String(row.id)]);
    }
  }

  app.patch('/api/admin/boards/:name', ...guard, async (req: AuthenticatedRequest, res) => {
    try {
      const current = getBoardRecord(req.params.name);
      if (!current) return deny(res, 404);
      const parsed = readBoardInput(req.body, current);
      if ('error' in parsed) return res.status(400).json({ error: parsed.error });
      const { values } = parsed;
      const changed = (Object.keys(values) as (keyof typeof values)[]).filter((key) => values[key] !== current[key]);
      if (!changed.length) return res.json({ boards: getBoardRegistry() });
      await db.transaction(async () => {
        if (values.name !== current.name) await renameBoardEverywhere(current.name, values.name);
        await db.execute('UPDATE boards SET description = ?, hue = ?, dicom_preset = ?, staging = ? WHERE name = ?',
          [values.description, values.hue, values.dicomPreset, values.staging, values.name]);
        const detail = values.name !== current.name
          ? `Renamed board ${current.name} to ${values.name}${changed.length > 1 ? ` and changed ${changed.filter((key) => key !== 'name').join(', ')}` : ''}.`
          : `Updated board ${current.name}: ${changed.join(', ')}.`;
        await logAudit(req.clinician!, values.name !== current.name ? 'BOARD_RENAMED' : 'BOARD_UPDATED', 'board', values.name, detail);
      });
      await db.refreshBoards();
      boardHub.recheckAccess(true);
      res.json({ boards: getBoardRegistry() });
    } catch (err) {
      fail(res, err, 'Failed to update the board');
    }
  });

  for (const [verb, archive] of [['archive', true], ['restore', false]] as const) {
    app.post(`/api/admin/boards/:name/${verb}`, ...guard, async (req: AuthenticatedRequest, res) => {
      try {
        const current = getBoardRecord(req.params.name);
        if (!current) return deny(res, 404);
        if (Boolean(current.archivedAt) === archive) return res.json({ boards: getBoardRegistry() });
        if (archive && activeBoardNames().filter((name) => name !== current.name).length === 0) {
          return res.status(409).json({ error: 'Keep at least one active board. Create another board before archiving this one.' });
        }
        await db.transaction(async () => {
          await db.execute('UPDATE boards SET archived_at = ? WHERE name = ?', [archive ? now() : null, current.name]);
          await logAudit(req.clinician!, archive ? 'BOARD_ARCHIVED' : 'BOARD_RESTORED', 'board', current.name,
            archive ? `Archived the ${current.name} board. Existing cases and members stay readable.` : `Restored the ${current.name} board.`);
        });
        await db.refreshBoards();
        boardHub.recheckAccess(true);
        res.json({ boards: getBoardRegistry() });
      } catch (err) {
        fail(res, err, `Failed to ${verb} the board`);
      }
    });
  }

  app.post('/api/admin/boards-order', ...guard, async (req: AuthenticatedRequest, res) => {
    try {
      const names = req.body?.names;
      const known = getBoardRegistry().map((board) => board.name);
      if (!Array.isArray(names) || names.length !== known.length || new Set(names).size !== known.length || !names.every((name) => known.includes(name))) {
        return res.status(400).json({ error: 'Send every board exactly once to set the order.' });
      }
      await db.transaction(async () => {
        for (const [index, name] of names.entries()) await db.execute('UPDATE boards SET sort_order = ? WHERE name = ?', [(index + 1) * 10, name]);
        await logAudit(req.clinician!, 'BOARDS_REORDERED', 'board', 'All', 'Changed the order of the boards.');
      });
      await db.refreshBoards();
      res.json({ boards: getBoardRegistry() });
    } catch (err) {
      fail(res, err, 'Failed to reorder the boards');
    }
  });

  // --- Settings & registration ---
  const registrationPayload = () => getRegistrationState(deps.envRegistrationCode, deps.demoMode);

  app.get('/api/admin/settings', ...guard, async (_req, res) => {
    try {
      res.json({ settings: await getSettings(), registration: await registrationPayload() });
    } catch (err) {
      fail(res, err, 'Failed to load settings');
    }
  });

  app.patch('/api/admin/settings', ...guard, async (req: AuthenticatedRequest, res) => {
    try {
      const current = await getSettings();
      const next = validateSettings(typeof req.body === 'object' && req.body ? req.body : {}, current);
      if (typeof next === 'string') return res.status(400).json({ error: next });
      const labels: string[] = [];
      if (next.institutionName !== current.institutionName) labels.push('institution name');
      if (next.slaTargetHours !== current.slaTargetHours || next.urgentSlaHours !== current.urgentSlaHours) labels.push('turnaround targets');
      if (next.defaultMeetingMinutes !== current.defaultMeetingMinutes) labels.push('default meeting length');
      if (JSON.stringify(next.announcement) !== JSON.stringify(current.announcement)) labels.push('announcement');
      if (!labels.length) return res.json({ settings: current });
      await db.transaction(async () => {
        await saveSettings(next, current);
        await logAudit(req.clinician!, 'SETTINGS_UPDATED', 'platform', 'settings', `Updated ${labels.join(', ')}.`);
      });
      res.json({ settings: next });
    } catch (err) {
      fail(res, err, 'Failed to save settings');
    }
  });

  app.post('/api/admin/registration', ...guard, async (req: AuthenticatedRequest, res) => {
    try {
      if (typeof req.body?.open !== 'boolean') return res.status(400).json({ error: 'Choose whether registration is open.' });
      await db.transaction(async () => {
        await setRegistrationOpen(req.body.open);
        await logAudit(req.clinician!, req.body.open ? 'REGISTRATION_OPENED' : 'REGISTRATION_CLOSED', 'platform', 'registration',
          req.body.open ? 'Opened self-registration.' : 'Closed self-registration.');
      });
      res.json({ registration: await registrationPayload() });
    } catch (err) {
      fail(res, err, 'Failed to change registration');
    }
  });

  // The new code is returned once here and stored only as a hash, so it cannot be read back later.
  app.post('/api/admin/registration/rotate', ...guard, async (req: AuthenticatedRequest, res) => {
    try {
      const code = await db.transaction(async () => {
        const issued = await rotateRegistrationCode();
        await logAudit(req.clinician!, 'REGISTRATION_CODE_ROTATED', 'platform', 'registration', 'Issued a new registration code.');
        return issued;
      });
      res.json({ code, registration: await registrationPayload() });
    } catch (err) {
      fail(res, err, 'Failed to issue a registration code');
    }
  });

  app.delete('/api/admin/registration/code', ...guard, async (req: AuthenticatedRequest, res) => {
    try {
      await db.transaction(async () => {
        await clearRegistrationCode();
        await logAudit(req.clinician!, 'REGISTRATION_CODE_REMOVED', 'platform', 'registration', 'Removed the registration code set in the app.');
      });
      res.json({ registration: await registrationPayload() });
    } catch (err) {
      fail(res, err, 'Failed to remove the registration code');
    }
  });

  // --- Security: sessions, locked accounts, master administrators ---
  const adminSource = (c: Clinician): AdminAccount['source'] =>
    c.id === deps.envAdminId || (deps.envOwnerEmail && c.email.toLowerCase() === deps.envOwnerEmail) || (process.env.NODE_ENV !== 'production' && c.id === 'clin-med-01')
      ? 'environment' : 'app';

  app.get('/api/admin/security', ...guard, async (_req, res) => {
    try {
      const rows = await db.query('SELECT * FROM clinicians WHERE deleted_at IS NULL');
      const people = rows.map(mapClinicianRow);
      const sessionRows = await db.query(
        `SELECT c.id AS clinician_id, COUNT(*) AS cnt, MAX(s.created_at) AS last_in, MAX(s.expires_at) AS expires
         FROM sessions s JOIN clinicians c ON c.id = s.clinician_id
         WHERE s.expires_at > ? GROUP BY c.id ORDER BY last_in DESC`, [now()]);
      const byId = new Map(people.map((c) => [c.id, c]));
      const security: AdminSecurity = {
        sessions: sessionRows.flatMap((row) => {
          const c = byId.get(String(row.clinician_id));
          return c ? [{ clinicianId: c.id, fullName: c.fullName, email: c.email, specialty: c.specialty, sessions: Number(row.cnt), lastSignIn: String(row.last_in), expiresAt: String(row.expires) }] : [];
        }),
        admins: people.filter((c) => c.isAccessAdmin && !c.disabledAt).map((c) => ({ id: c.id, fullName: c.fullName, email: c.email, source: adminSource(c) })),
        locked: people.filter((c) => isLocked(`login-id:${c.id}`) || isLocked(`login:${c.email.toLowerCase()}`))
          .map((c) => ({ id: c.id, fullName: c.fullName, email: c.email })),
      };
      res.json(security);
    } catch (err) {
      fail(res, err, 'Failed to load security details');
    }
  });

  app.post('/api/admin/sessions/revoke', ...guard, async (req: AuthenticatedRequest, res) => {
    try {
      const me = req.clinician!;
      const everyone = req.body?.all === true;
      const targetId = String(req.body?.clinicianId ?? '');
      if (!everyone && !targetId) return res.status(400).json({ error: 'Choose a clinician or sign everyone out.' });
      const ids = everyone
        ? (await db.query('SELECT DISTINCT clinician_id FROM sessions')).map((row) => String(row.clinician_id))
        : [targetId];
      if (!everyone && !await db.queryOne('SELECT id FROM clinicians WHERE id = ? AND deleted_at IS NULL', [targetId])) return deny(res, 404);
      await db.transaction(async () => {
        for (const id of ids) {
          if (id === me.id) await revokeOtherSessions(id, req.sessionToken!);
          else await revokeAllSessions(id);
        }
        await logAudit(me, 'SESSIONS_REVOKED', 'platform', everyone ? 'all' : targetId,
          everyone ? 'Signed every other user out.' : 'Signed a user out of every device.');
      });
      for (const id of ids) if (id !== me.id) boardHub.disconnectClinician(id);
      res.json({ ok: true, count: ids.filter((id) => id !== me.id).length });
    } catch (err) {
      fail(res, err, 'Failed to sign users out');
    }
  });

  app.post('/api/admin/admins/:id', ...guard, async (req: AuthenticatedRequest, res) => {
    try {
      const me = req.clinician!;
      const grant = req.body?.admin;
      if (typeof grant !== 'boolean') return res.status(400).json({ error: 'Choose whether to grant or remove administrator access.' });
      if (req.params.id === me.id) return res.status(409).json({ error: 'You cannot change your own administrator access.' });
      const result = await db.transaction(async () => {
        const row = await db.queryOne('SELECT * FROM clinicians WHERE id = ? AND deleted_at IS NULL' + db.forUpdate(), [req.params.id]);
        if (!row) return { status: 404 as const };
        const target = mapClinicianRow(row);
        if (grant && (target.disabledAt || !row.password_hash)) return { status: 409 as const, error: 'Reactivate this account before making it an administrator.' };
        if (!grant && adminSource(target) === 'environment') return { status: 409 as const, error: 'This administrator is set in the hosting environment. Remove it there.' };
        if (grant === target.isAccessAdmin) return { status: 200 as const, target };
        const access = JSON.parse(String(row.access_json || '{}'));
        await db.execute('UPDATE clinicians SET access_json = ? WHERE id = ?', [JSON.stringify({ ...access, admin: grant }), target.id]);
        await revokeAllSessions(target.id);
        await logAudit(me, grant ? 'ADMIN_GRANTED' : 'ADMIN_REVOKED', 'clinician', target.id,
          grant ? 'Granted master administrator access.' : 'Removed master administrator access.', target.boards);
        return { status: 200 as const, target, changed: true };
      });
      if (result.status === 404) return deny(res, 404);
      if (result.status === 409) return res.status(409).json({ error: result.error });
      if (result.changed) boardHub.disconnectClinician(result.target.id);
      res.json({ ok: true });
    } catch (err) {
      fail(res, err, 'Failed to change administrator access');
    }
  });

  app.get('/api/admin/deleted-clinicians', ...guard, async (_req, res) => {
    try {
      const rows = await db.query('SELECT * FROM clinicians WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC');
      const deleted: DeletedClinician[] = rows.map((row) => ({
        id: String(row.id), fullName: String(row.full_name), specialty: String(row.specialty) as SpecialtyRole,
        boards: mapClinicianRow({ ...row, deleted_at: null }).boards, deletedAt: String(row.deleted_at),
      }));
      res.json({ clinicians: deleted });
    } catch (err) {
      fail(res, err, 'Failed to load deleted accounts');
    }
  });

  // --- Audit search and export ---
  function auditFilter(query: express.Request['query']) {
    const where: string[] = [];
    const params: string[] = [];
    const q = String(query.q ?? '').trim().slice(0, 100);
    if (q) {
      const like = `%${q.replace(/[!%_]/g, '!$&')}%`;
      where.push("(detail LIKE ? ESCAPE '!' OR actor_name LIKE ? ESCAPE '!' OR resource_id LIKE ? ESCAPE '!' OR action LIKE ? ESCAPE '!')");
      params.push(like, like, like, like);
    }
    for (const [key, column, limit] of [['resourceType', 'resource_type', 48], ['action', 'action', 80]] as const) {
      const value = String(query[key] ?? '').trim();
      if (value && value.length <= limit) { where.push(`${column} = ?`); params.push(value); }
    }
    const from = String(query.from ?? '');
    const to = String(query.to ?? '');
    if (/^\d{4}-\d{2}-\d{2}$/.test(from)) { where.push('created_at >= ?'); params.push(`${from}T00:00:00.000Z`); }
    if (/^\d{4}-\d{2}-\d{2}$/.test(to)) { where.push('created_at <= ?'); params.push(`${to}T23:59:59.999Z`); }
    return { clause: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
  }

  app.get('/api/admin/audit', ...guard, async (req, res) => {
    try {
      const { clause, params } = auditFilter(req.query);
      const limit = Math.min(200, Math.max(1, Math.trunc(Number(req.query.limit) || 50)));
      const offset = Math.max(0, Math.trunc(Number(req.query.offset) || 0));
      const total = await db.queryOne<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM audit_logs ${clause}`, params);
      const rows = await db.query(`SELECT * FROM audit_logs ${clause} ORDER BY created_at DESC LIMIT ${limit} OFFSET ${offset}`, params);
      const page: AuditPage = { logs: rows.map(mapAuditRow), total: Number(total?.cnt ?? 0) };
      if (req.query.facets === '1') {
        page.facets = {
          resourceTypes: (await db.query('SELECT DISTINCT resource_type FROM audit_logs ORDER BY resource_type')).map((row) => String(row.resource_type)),
          actions: (await db.query('SELECT DISTINCT action FROM audit_logs ORDER BY action')).map((row) => String(row.action)),
        };
      }
      res.json(page);
    } catch (err) {
      fail(res, err, 'Failed to search the audit log');
    }
  });

  app.get('/api/admin/audit/export', ...guard, async (req: AuthenticatedRequest, res) => {
    try {
      const { clause, params } = auditFilter(req.query);
      const rows = (await db.query(`SELECT * FROM audit_logs ${clause} ORDER BY created_at DESC LIMIT 5000`, params)).map(mapAuditRow);
      const lines = [['Time (UTC)', 'Actor', 'Role', 'Action', 'Resource', 'Resource ID', 'Detail'].map(csvCell).join(',')];
      for (const row of rows) {
        lines.push([row.createdAt, row.actorName, row.actorSpecialty, row.action, row.resourceType, row.resourceId, row.detail].map((cell) => csvCell(String(cell))).join(','));
      }
      await logAudit(req.clinician!, 'AUDIT_EXPORTED', 'platform', 'audit', `Exported ${rows.length} audit log rows.`);
      res.json({ text: lines.join('\n'), rows: rows.length });
    } catch (err) {
      fail(res, err, 'Failed to export the audit log');
    }
  });

  // --- Case lead reassignment: stops a case from being orphaned when its lead leaves ---
  app.post('/api/cases/:id/lead', ...guard, async (req: AuthenticatedRequest, res) => {
    try {
      await db.transaction(async () => {
        const current = await loadCase(req.params.id, true);
        if (!current) return deny(res, 404);
        if (current.archivedAt || current.consensus) return res.status(409).json({ error: 'This case is read-only.' });
        const next = await clinicianById(req.body?.leadClinicianId);
        if (!next || !isSpecialist(next) || !next.boards.includes(current.organBoard)) {
          return res.status(400).json({ error: 'Choose an approved specialist who belongs to this board.' });
        }
        if (next.id === current.leadClinicianId) return;
        await db.execute('UPDATE patient_cases SET lead_clinician_id = ?, updated_at = ? WHERE id = ?', [next.id, now(), current.id]);
        await logAudit(req.clinician!, 'CASE_LEAD_REASSIGNED', 'patient_case', current.id, `Reassigned the lead of case ${current.mrn} to ${next.fullName}.`);
      });
      if (!res.headersSent) res.json({ patientCase: await loadCase(req.params.id) });
    } catch (err) {
      fail(res, err, 'Failed to reassign the case lead');
    }
  });

}
