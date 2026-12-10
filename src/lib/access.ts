import type { Clinician, MdtMeeting, OrganBoard, PatientCase } from '../types';

export const isCoordinator = (actor: Clinician) => actor.accessApproved && actor.specialty === 'MDT Coordinator';
export const isSpecialist = (actor: Clinician) => actor.accessApproved && actor.specialty !== 'MDT Coordinator';
export const isRadiologist = (actor: Clinician) => isSpecialist(actor) && actor.specialty === 'Diagnostic Radiology';
// The master administrator oversees every board read-only; clinical writes still need a clinical role (see the /api gate in server.ts).
export const canReadCase = (actor: Clinician, patientCase: Pick<PatientCase, 'organBoard' | 'referredBoards'>) =>
  actor.isAccessAdmin || (actor.accessApproved && actor.boards.some((board) => board === patientCase.organBoard || patientCase.referredBoards.includes(board)));
export const managesBoard = (actor: Clinician, board: OrganBoard) => isCoordinator(actor) && actor.boards.includes(board);
// Archiving and restoring a case or meeting is a board-coordinator action that the master administrator may also take.
export const archivesBoard = (actor: Clinician, board: OrganBoard) => actor.isAccessAdmin || managesBoard(actor, board);
export const managesMeeting = (actor: Clinician, meeting: MdtMeeting) =>
  meeting.participatingBoards.length > 0 && meeting.participatingBoards.every((board) => managesBoard(actor, board));
export const readMeeting = (actor: Clinician, meeting: MdtMeeting) =>
  actor.isAccessAdmin || (actor.accessApproved && meeting.participatingBoards.some((board) => actor.boards.includes(board)));
export const isActingChair = (actor: Clinician, meeting: MdtMeeting) =>
  isSpecialist(actor) && actor.isChair && meeting.participatingBoards.every((board) => actor.boards.includes(board)) && (meeting.actingChairId || meeting.chairId) === actor.id;
export const leadsCase = (actor: Clinician, patientCase: PatientCase) => isSpecialist(actor) && patientCase.leadClinicianId === actor.id;

export const canManageClinicians = (actor: Clinician) => !actor.mustChangePassword && (actor.isAccessAdmin || (isCoordinator(actor) && actor.boards.length > 0));
export const canAudit = (actor: Clinician) => !actor.mustChangePassword && (canManageClinicians(actor) || (isSpecialist(actor) && actor.isChair));
export const FORM_CONTROL = 'w-full px-3 py-2 rounded-md text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-ink placeholder:text-slate-400 transition-colors';
export const FORM_LABEL = 'block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1';
export const PRIMARY_BUTTON = 'inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-blue-700 hover:bg-blue-800 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-50';
export const SECONDARY_BUTTON = 'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap';
