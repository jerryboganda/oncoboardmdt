import type { Clinician, MdtMeeting, PatientCase } from '../src/types';
import { db, mapCaseRow, mapMeetingRow } from './db';

export { archivesBoard, canReadCase, isActingChair, isCoordinator, isRadiologist, isSpecialist, leadsCase, managesBoard, managesMeeting, readMeeting } from '../src/lib/access';
import { canReadCase, readMeeting } from '../src/lib/access';

export async function loadCase(id: string, lock = false): Promise<PatientCase | null> {
  const row = await db.queryOne('SELECT * FROM patient_cases WHERE id = ?' + (lock ? db.forUpdate() : ''), [id]);
  return row ? mapCaseRow(row) : null;
}

export async function loadMeeting(id: string, lock = false): Promise<MdtMeeting | null> {
  const row = await db.queryOne('SELECT * FROM mdt_meetings WHERE id = ?' + (lock ? db.forUpdate() : ''), [id]);
  return row ? mapMeetingRow(row) : null;
}

export async function visibleMeeting(actor: Clinician, meeting: MdtMeeting): Promise<MdtMeeting> {
  const agenda = [];
  for (const item of meeting.agenda) {
    const patientCase = await loadCase(item.caseId);
    if (patientCase && canReadCase(actor, patientCase)) agenda.push(item);
  }
  return {
    ...meeting,
    agenda,
    activeCaseId: agenda.some((item) => item.caseId === meeting.activeCaseId) ? meeting.activeCaseId : null,
  };
}

export async function canReadRoom(actor: Clinician, room: string): Promise<boolean> {
  if (room.startsWith('case:')) {
    const patientCase = await loadCase(room.slice(5));
    return Boolean(patientCase && canReadCase(actor, patientCase));
  }
  if (room.startsWith('meeting:')) {
    const meeting = await loadMeeting(room.slice(8));
    return Boolean(meeting && readMeeting(actor, meeting));
  }
  return false;
}

export async function canReadRoomCase(actor: Clinician, room: string, caseId: string | null): Promise<boolean> {
  if (room.startsWith('case:')) return room === `case:${caseId}` && canReadRoom(actor, room);
  if (!room.startsWith('meeting:')) return false;
  const meeting = await loadMeeting(room.slice(8));
  if (!meeting || !readMeeting(actor, meeting)) return false;
  if (!caseId) return meeting.participatingBoards.every((board) => actor.boards.includes(board))
    && (await visibleMeeting(actor, meeting)).agenda.length === meeting.agenda.length;
  const patientCase = await loadCase(caseId);
  return Boolean(patientCase && meeting.agenda.some((item) => item.caseId === caseId) && canReadCase(actor, patientCase));
}
