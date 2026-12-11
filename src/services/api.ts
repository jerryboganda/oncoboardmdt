import type {
  AdminOverview,
  AdminSecurity,
  AiDicomImpressionResult,
  AiMinutesResult,
  AiSynthesisResult,
  AuditLogEntry,
  AuditPage,
  BoardRecord,
  DeletedClinician,
  PlatformSettings,
  RegistrationState,
  CaseMessage,
  CaseStatus,
  CaseUrgency,
  Clinician,
  ManagedClinician,
  ConsensusActionItem,
  ConsensusVote,
  DbSystemInfo,
  DicomFileMeta,
  ImagingAnnotation,
  MdtMeeting,
  MessageTag,
  OrganBoard,
  PatientCase,
  SpecialtyRole,
} from '../types';

// Keep auth token strictly in JS memory (never persisted to localStorage/sessionStorage)
let authToken: string | null = null;

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

// Called once when the server stops recognising the session (expired or revoked).
let onSessionExpired: (() => void) | null = null;

export function setSessionExpiredHandler(handler: (() => void) | null): void {
  onSessionExpired = handler;
}

// Sign-in style calls answer 401 for bad credentials, which is not an expired session.
const CREDENTIAL_CALLS = /^\/api\/auth\/(login|register|demo-session|password)/;

// Hostinger's LiteSpeed edge rate-limits the proxy address Cloudflare presents, so a
// burst of parallel reads can come back as an empty 429. Space request starts and retry
// the edge response; a 429 is answered before the request reaches the application.
const REQUEST_GAP_MS = 1500;
const RETRY_DELAYS_MS = [4000, 10000, 25000];
let nextRequestAt = 0;

async function waitForTurn(): Promise<void> {
  const now = Date.now();
  const wait = Math.max(0, nextRequestAt - now);
  nextRequestAt = Math.max(now, nextRequestAt) + REQUEST_GAP_MS;
  if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
}

async function authFetch(url: string, options: RequestInit = {}): Promise<Response> {
  const requestToken = authToken;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (requestToken) {
    headers.Authorization = `Bearer ${requestToken}`;
  }

  let res: Response;
  for (let attempt = 0; ; attempt += 1) {
    await waitForTurn();
    res = await fetch(url, { ...options, headers });
    // The edge's 429 has no JSON body; the app's own lockout 429 does and must surface at once, not after 39 s of retries.
    const edgeLimit = res.status === 429 && !res.headers.get('content-type')?.includes('application/json');
    if (!edgeLimit || attempt >= RETRY_DELAYS_MS.length || options.signal?.aborted) break;
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAYS_MS[attempt]));
    if (options.signal?.aborted) break;
  }

  if (res.status === 401 && requestToken && requestToken === authToken && !CREDENTIAL_CALLS.test(url)) {
    authToken = null;
    onSessionExpired?.();
  }
  return res;
}

async function requestJson<T>(url: string, options: RequestInit = {}): Promise<T> {
  const res = await authFetch(url, options);
  const data = (await res.json().catch(() => null)) as ({ error?: string } & T) | null;
  if (!res.ok) {
    throw new Error(data?.error || `Request failed with status ${res.status}`);
  }
  // A 200 that is not JSON (an edge error page) would otherwise become {} and crash the screen that reads it.
  if (data === null) throw new Error('The server sent an unreadable response. Reload the page and try again.');
  return data;
}

export const api = {
  getSystemStatus: () => requestJson<DbSystemInfo & { aiConfigured: boolean }>('/api/system/status'),

  getAuthConfig: () => requestJson<{ demoMode: boolean; registrationOpen: boolean }>('/api/auth/config'),

  getManagedClinicians: () => requestJson<{ clinicians: ManagedClinician[] }>('/api/auth/clinicians?manage=1'),

  createClinician: (payload: { fullName: string; email: string; title: string; specialty: SpecialtyRole; boards: OrganBoard[]; chair: boolean }) =>
    requestJson<{ clinician: Clinician; temporaryPassword: string }>('/api/auth/clinicians', {
      method: 'POST', body: JSON.stringify(payload),
    }),

  removeClinicianBoard: (id: string, board: OrganBoard) =>
    requestJson<{ ok: true }>(`/api/auth/clinicians/${encodeURIComponent(id)}/boards/${encodeURIComponent(board)}`, { method: 'DELETE' }),

  getClinicians: () => requestJson<{ clinicians: Clinician[] }>('/api/auth/clinicians'),

  startDemoSession: (clinicianId: string) =>
    requestJson<{ token: string; clinician: Clinician }>('/api/auth/demo-session', {
      method: 'POST',
      body: JSON.stringify({ clinicianId }),
    }),

  login: (email: string, password: string) =>
    requestJson<{ token: string; clinician: Clinician }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  register: (payload: {
    fullName: string;
    email: string;
    password: string;
    specialty: SpecialtyRole;
    title: string;
    registrationCode?: string;
  }) =>
    requestJson<{ token: string; clinician: Clinician }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  recoverOwner: (email: string, password: string, ownerCode: string) =>
    requestJson<{ token: string; clinician: Clinician }>('/api/auth/password-recovery', {
      method: 'POST',
      body: JSON.stringify({ email, password, ownerCode }),
    }),

  logout: () => requestJson<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  getSession: () => requestJson<{ clinician: Clinician }>('/api/auth/me'),

  updateAccess: (id: string, payload: { specialty: SpecialtyRole; approved: boolean; chair: boolean; boards: OrganBoard[] }) =>
    requestJson<{ clinician: Clinician }>(`/api/auth/clinicians/${encodeURIComponent(id)}/access`, {
      method: 'PATCH', body: JSON.stringify(payload),
    }),

  unlockClinician: (id: string) =>
    requestJson<{ ok: true }>(`/api/auth/clinicians/${encodeURIComponent(id)}/unlock`, { method: 'POST' }),

  updateClinicianProfile: (id: string, payload: { fullName: string; title: string; email: string }) =>
    requestJson<{ clinician: Clinician }>(`/api/auth/clinicians/${encodeURIComponent(id)}/profile`, {
      method: 'PATCH', body: JSON.stringify(payload),
    }),

  // Boards and settings every signed-in clinician reads; the administration calls below need a master administrator.
  getMeta: () => requestJson<{ boards: BoardRecord[]; settings: PlatformSettings }>('/api/meta'),

  getAdminOverview: () => requestJson<AdminOverview>('/api/admin/overview'),

  createBoard: (payload: Pick<BoardRecord, 'name' | 'description' | 'hue' | 'dicomPreset' | 'staging'>) =>
    requestJson<{ boards: BoardRecord[] }>('/api/admin/boards', { method: 'POST', body: JSON.stringify(payload) }),

  updateBoard: (name: string, payload: Partial<Pick<BoardRecord, 'name' | 'description' | 'hue' | 'dicomPreset' | 'staging'>>) =>
    requestJson<{ boards: BoardRecord[] }>(`/api/admin/boards/${encodeURIComponent(name)}`, { method: 'PATCH', body: JSON.stringify(payload) }),

  archiveBoard: (name: string) =>
    requestJson<{ boards: BoardRecord[] }>(`/api/admin/boards/${encodeURIComponent(name)}/archive`, { method: 'POST' }),

  restoreBoard: (name: string) =>
    requestJson<{ boards: BoardRecord[] }>(`/api/admin/boards/${encodeURIComponent(name)}/restore`, { method: 'POST' }),

  reorderBoards: (names: string[]) =>
    requestJson<{ boards: BoardRecord[] }>('/api/admin/boards-order', { method: 'POST', body: JSON.stringify({ names }) }),

  getAdminSettings: () => requestJson<{ settings: PlatformSettings; registration: RegistrationState }>('/api/admin/settings'),

  updateSettings: (payload: Partial<Omit<PlatformSettings, 'announcement'>> & { announcement?: PlatformSettings['announcement'] }) =>
    requestJson<{ settings: PlatformSettings }>('/api/admin/settings', { method: 'PATCH', body: JSON.stringify(payload) }),

  setRegistrationOpen: (open: boolean) =>
    requestJson<{ registration: RegistrationState }>('/api/admin/registration', { method: 'POST', body: JSON.stringify({ open }) }),

  rotateRegistrationCode: () =>
    requestJson<{ code: string; registration: RegistrationState }>('/api/admin/registration/rotate', { method: 'POST' }),

  removeRegistrationCode: () =>
    requestJson<{ registration: RegistrationState }>('/api/admin/registration/code', { method: 'DELETE' }),

  getAdminSecurity: () => requestJson<AdminSecurity>('/api/admin/security'),

  revokeSessions: (target: { clinicianId: string } | { all: true }) =>
    requestJson<{ ok: true; count: number }>('/api/admin/sessions/revoke', { method: 'POST', body: JSON.stringify(target) }),

  setClinicianAdmin: (id: string, admin: boolean) =>
    requestJson<{ ok: true }>(`/api/admin/admins/${encodeURIComponent(id)}`, { method: 'POST', body: JSON.stringify({ admin }) }),

  getDeletedClinicians: () => requestJson<{ clinicians: DeletedClinician[] }>('/api/admin/deleted-clinicians'),

  searchAudit: (filters: { q?: string; resourceType?: string; action?: string; from?: string; to?: string; limit?: number; offset?: number; facets?: boolean }) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) if (value !== undefined && value !== '' && value !== false) query.set(key, value === true ? '1' : String(value));
    return requestJson<AuditPage>(`/api/admin/audit?${query}`);
  },

  exportAudit: (filters: { q?: string; resourceType?: string; action?: string; from?: string; to?: string }) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) if (value) query.set(key, value);
    return requestJson<{ text: string; rows: number }>(`/api/admin/audit/export?${query}`);
  },

  reassignCaseLead: (id: string, leadClinicianId: string) =>
    requestJson<{ patientCase: PatientCase }>(`/api/cases/${encodeURIComponent(id)}/lead`, {
      method: 'POST', body: JSON.stringify({ leadClinicianId }),
    }),

  exportAnalytics: (board: OrganBoard | 'All', timeframe: import('../lib/clinicalAnalytics').AnalyticsTimeframe) =>
    requestJson<{ text: string }>('/api/analytics/export', { method: 'POST', body: JSON.stringify({ board, timeframe }) }),

  exportCaseReport: (id: string) =>
    requestJson<{ text: string }>(`/api/cases/${encodeURIComponent(id)}/export`, { method: 'POST' }),

  resetClinicianPassword: (id: string) =>
    requestJson<{ temporaryPassword: string }>(
      `/api/auth/clinicians/${encodeURIComponent(id)}/reset-password`,
      { method: 'POST' },
    ),

  deactivateClinician: (id: string) =>
    requestJson<{ clinician: Clinician }>(`/api/auth/clinicians/${encodeURIComponent(id)}/deactivate`, {
      method: 'POST',
    }),

  reactivateClinician: (id: string) =>
    requestJson<{ clinician: Clinician }>(`/api/auth/clinicians/${encodeURIComponent(id)}/reactivate`, {
      method: 'POST',
    }),

  deleteClinician: (id: string) =>
    requestJson<{ ok: true }>(`/api/auth/clinicians/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  changePassword: (currentPassword: string, newPassword: string) =>
    requestJson<{ ok: boolean }>('/api/auth/password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),

  getCases: () => requestJson<{ cases: PatientCase[] }>('/api/cases'),

  getArchivedCases: () => requestJson<{ cases: PatientCase[] }>('/api/cases?archived=1'),

  archiveCase: (id: string) =>
    requestJson<{ patientCase: PatientCase }>(`/api/cases/${encodeURIComponent(id)}/archive`, {
      method: 'POST',
    }),

  restoreCase: (id: string) =>
    requestJson<{ patientCase: PatientCase }>(`/api/cases/${encodeURIComponent(id)}/restore`, {
      method: 'POST',
    }),

  getCaseDetail: (id: string) =>
    requestJson<{
      patientCase: PatientCase;
      annotations: ImagingAnnotation[];
      votes: ConsensusVote[];
    }>(`/api/cases/${encodeURIComponent(id)}`),

  createCase: (payload: {
    leadClinicianId: string;
    mrn: string;
    patientInitials: string;
    age: number;
    sex: 'Female' | 'Male' | 'Other';
    organBoard: OrganBoard;
    primaryDiagnosis: string;
    histology: string;
    tnmT: string;
    tnmN: string;
    tnmM: string;
    stageGroup: string;
    ecog: number;
    urgency: CaseUrgency;
    clinicalSummary: string;
    baselineSumMm: number;
  }) =>
    requestJson<{ patientCase: PatientCase }>('/api/cases', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateCase: (
    id: string,
    payload: Partial<{
      revision: string | null;
      leadClinicianId: string;
      referredBoards: OrganBoard[];
      contribution: { findings: string; recommendation: string; fields?: Record<string, string> };
      treatmentHistory: PatientCase['treatmentHistory'];
      labs: PatientCase['labs'];
      tnmT: string;
      tnmN: string;
      tnmM: string;
      stageGroup: string;
      status: CaseStatus;
      urgency: CaseUrgency;
      ecog: number;
      clinicalSummary: string;
      pathology: PatientCase['pathology'];
      genomics: PatientCase['genomics'];
    }>,
  ) =>
    requestJson<{ patientCase: PatientCase }>(`/api/cases/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getDicomFiles: (caseId: string) =>
    requestJson<{ files: DicomFileMeta[] }>(`/api/cases/${encodeURIComponent(caseId)}/dicom`),

  // One file per call; index/total only let the server write a single audit line per batch.
  uploadDicomFile: async (caseId: string, file: File, index: number, total: number) => {
    const res = await authFetch(
      `/api/cases/${encodeURIComponent(caseId)}/dicom?name=${encodeURIComponent(file.name)}&i=${index}&n=${total}`,
      { method: 'POST', headers: { 'Content-Type': 'application/dicom' }, body: file },
    );
    const data = (await res.json().catch(() => ({}))) as { error?: string; file?: DicomFileMeta };
    if (!res.ok) throw new Error(data.error || `Upload failed with status ${res.status}`);
    return data.file as DicomFileMeta;
  },

  downloadDicomFile: async (fileId: string) => {
    const res = await authFetch(`/api/dicom/${encodeURIComponent(fileId)}`);
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(data.error || `Download failed with status ${res.status}`);
    }
    return res.arrayBuffer();
  },

  deleteDicomFiles: (caseId: string) =>
    requestJson<{ ok: boolean; deleted: number }>(`/api/cases/${encodeURIComponent(caseId)}/dicom`, {
      method: 'DELETE',
    }),

  saveAnnotation: (
    caseId: string,
    payload: {
      seriesId: string;
      sliceIndex: number;
      label: string;
      lesionType: ImagingAnnotation['lesionType'];
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      lengthMm: number;
      meanHu: number | null;
    },
  ) =>
    requestJson<{ annotation: ImagingAnnotation }>(
      `/api/cases/${encodeURIComponent(caseId)}/annotations`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    ),

  deleteAnnotation: (annotationId: string) =>
    requestJson<{ ok: boolean }>(`/api/annotations/${encodeURIComponent(annotationId)}`, {
      method: 'DELETE',
    }),

  getMeetings: () => requestJson<{ meetings: MdtMeeting[] }>('/api/meetings'),

  getArchivedMeetings: () => requestJson<{ meetings: MdtMeeting[] }>('/api/meetings?archived=1'),

  archiveMeeting: (id: string) =>
    requestJson<{ meeting: MdtMeeting }>(`/api/meetings/${encodeURIComponent(id)}/archive`, {
      method: 'POST',
    }),

  restoreMeeting: (id: string) =>
    requestJson<{ meeting: MdtMeeting }>(`/api/meetings/${encodeURIComponent(id)}/restore`, {
      method: 'POST',
    }),

  createMeeting: (payload: {
    title: string;
    organBoard: OrganBoard | 'Multi-Organ';
    scheduledStart: string;
    durationMinutes: number;
    participatingBoards: OrganBoard[];
    chairId: string;
    deputyId?: string;
    agenda: { caseId: string; presenterId: string; allocatedMinutes: number }[];
  }) =>
    requestJson<{ meeting: MdtMeeting }>('/api/meetings', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateMeeting: (
    meetingId: string,
    payload: Partial<{
      revision: number;
      presenterId: string;
      chairId: string;
      deputyId: string;
      participatingBoards: OrganBoard[];
      handover: boolean;
      roomStatus: MdtMeeting['roomStatus'];
      activeCaseId: string | null;
      agenda: Pick<MdtMeeting['agenda'][number], 'caseId' | 'presenterId' | 'allocatedMinutes'>[];
    }>,
  ) =>
    requestJson<{ meeting: MdtMeeting }>(`/api/meetings/${encodeURIComponent(meetingId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getMeetingVotes: (caseId: string, meetingId: string) =>
    requestJson<{ votes: ConsensusVote[] }>(`/api/cases/${encodeURIComponent(caseId)}/votes?meetingId=${encodeURIComponent(meetingId)}`),

  castVote: (
    caseId: string,
    payload: { optionLabel: string; rationale: string; meetingId?: string | null },
  ) =>
    requestJson<{ votes: ConsensusVote[] }>(`/api/cases/${encodeURIComponent(caseId)}/votes`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  saveConsensusDraft: (
    caseId: string,
    payload: {
      revision: string | null;
      primaryRecommendation: string;
      stagingConfirmed: string;
      clinicalRationale: string;
      clinicalTrialRecommended: string;
      followUpActions: ConsensusActionItem[];
      meetingId?: string | null;
    },
  ) =>
    requestJson<{ patientCase: PatientCase }>(
      `/api/cases/${encodeURIComponent(caseId)}/consensus-draft`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
    ),

  signConsensus: (caseId: string, meetingId: string, revision: string) =>
    requestJson<{ patientCase: PatientCase }>(`/api/cases/${encodeURIComponent(caseId)}/consensus`, {
      method: 'POST', body: JSON.stringify({ meetingId, revision }),
    }),

  getMessages: (roomId: string) =>
    requestJson<{ messages: CaseMessage[] }>(`/api/messages?roomId=${encodeURIComponent(roomId)}`),

  sendMessage: (payload: {
    roomId: string;
    caseId?: string | null;
    tag: MessageTag;
    body: string;
  }) =>
    requestJson<{ message: CaseMessage }>('/api/messages', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getAuditLogs: () => requestJson<{ logs: AuditLogEntry[] }>('/api/audit'),

  aiSynthesize: (caseId: string) =>
    requestJson<{ synthesis: AiSynthesisResult }>('/api/ai/synthesize', {
      method: 'POST',
      body: JSON.stringify({ caseId }),
    }),

  aiDicomAssist: (payload: {
    caseId: string;
    snapshotBase64: string;
    sliceMeta: {
      modality: string;
      sliceIndex: number;
      totalSlices: number;
      windowCenter: number;
      windowWidth: number;
      seriesDescription: string;
    };
  }) =>
    requestJson<{ impression: AiDicomImpressionResult }>('/api/ai/dicom-assist', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  aiDraftMinutes: (caseId: string, roomId?: string) =>
    requestJson<{ minutes: AiMinutesResult }>('/api/ai/minutes', {
      method: 'POST',
      body: JSON.stringify({ caseId, roomId }),
    }),

  aiChat: (
    caseId: string,
    question: string,
    history: { role: 'user' | 'assistant'; text: string }[],
  ) =>
    requestJson<{ answer: string }>('/api/ai/chat', {
      method: 'POST',
      body: JSON.stringify({ caseId, question, history }),
    }),
};
