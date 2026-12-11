import type { Clinician, SpecialtyRole } from '../../types';
import { isCoordinator, isSpecialist } from '../access';
import { ADMIN_TOURS } from './admin';
import { BOARD_TOURS } from './board';
import { CASE_TOURS } from './case';
import { CORE_TOURS, type Tour, type TourRole, type TourStep } from './core';

export type { Locator, Tour, TourGroup, TourRole, TourSection, TourStep } from './core';

export const ALL_TOURS: Tour[] = [...CORE_TOURS, ...CASE_TOURS, ...BOARD_TOURS, ...ADMIN_TOURS];

export const tourById = (id: string | null) => ALL_TOURS.find((tour) => tour.id === id) ?? null;

/** Whether a signed-in clinician holds a tour role. Mirrors the checks in lib/access.ts. */
export function roleMatches(clinician: Clinician, role: TourRole): boolean {
  switch (role) {
    case 'all': return true;
    case 'specialist': return isSpecialist(clinician);
    case 'coordinator': return isCoordinator(clinician);
    case 'chair': return isSpecialist(clinician) && clinician.isChair;
    case 'admin': return clinician.isAccessAdmin;
    case 'med-onc': return isSpecialist(clinician) && clinician.specialty === 'Medical Oncology';
    case 'surg-onc': return isSpecialist(clinician) && clinician.specialty === 'Surgical Oncology';
    case 'rad-onc': return isSpecialist(clinician) && clinician.specialty === 'Radiation Oncology';
    case 'radiology': return isSpecialist(clinician) && clinician.specialty === 'Diagnostic Radiology';
    case 'pathology': return isSpecialist(clinician) && clinician.specialty === 'Molecular Pathology';
  }
}

export const toursFor = (clinician: Clinician) => ALL_TOURS.filter((tour) => tour.roles.some((role) => roleMatches(clinician, role)));
export const stepsFor = (tour: Tour, clinician: Clinician): TourStep[] =>
  tour.steps.filter((step) => !step.roles || step.roles.some((role) => roleMatches(clinician, role)));

const SPECIALTY_LABEL: Record<SpecialtyRole, string> = {
  'Medical Oncology': 'Medical Oncologist',
  'Surgical Oncology': 'Surgical Oncologist',
  'Radiation Oncology': 'Radiation Oncologist',
  'Diagnostic Radiology': 'Diagnostic Radiologist',
  'Molecular Pathology': 'Molecular Pathologist',
  'MDT Coordinator': 'MDT Coordinator',
};

/** The roles this clinician holds, for headings: specialty, Board Chair, Master Administrator. */
export function roleLabels(clinician: Clinician): string[] {
  const labels: string[] = [];
  if (clinician.accessApproved) labels.push(SPECIALTY_LABEL[clinician.specialty]);
  if (isSpecialist(clinician) && clinician.isChair) labels.push('Board Chair');
  if (clinician.isAccessAdmin) labels.push('Master Administrator');
  return labels;
}

// PDF role guides. The links stay hidden until the files are published under /guides/ (site/guides/).
export const GUIDES_PUBLISHED = false;

const GUIDE_TITLES: Record<string, string> = {
  'getting-started': 'Getting Started',
  'medical-oncologist': 'Medical Oncologist guide',
  'surgical-oncologist': 'Surgical Oncologist guide',
  'radiation-oncologist': 'Radiation Oncologist guide',
  'diagnostic-radiologist': 'Diagnostic Radiologist guide',
  'molecular-pathologist': 'Molecular Pathologist guide',
  'mdt-coordinator': 'MDT Coordinator guide',
  'board-chair': 'Board Chair guide',
  'master-administrator': 'Master Administrator guide',
  'user-hierarchy': 'User hierarchy chart',
};

const SPECIALTY_GUIDE: Record<SpecialtyRole, string> = {
  'Medical Oncology': 'medical-oncologist',
  'Surgical Oncology': 'surgical-oncologist',
  'Radiation Oncology': 'radiation-oncologist',
  'Diagnostic Radiology': 'diagnostic-radiologist',
  'Molecular Pathology': 'molecular-pathologist',
  'MDT Coordinator': 'mdt-coordinator',
};

export interface GuideLink { id: string; title: string; href: string }

export function guidesFor(clinician: Clinician): GuideLink[] {
  if (!GUIDES_PUBLISHED) return [];
  const ids = new Set<string>();
  if (clinician.isAccessAdmin) ids.add('master-administrator');
  if (clinician.accessApproved) ids.add(SPECIALTY_GUIDE[clinician.specialty]);
  if (isSpecialist(clinician) && clinician.isChair) ids.add('board-chair');
  ids.add('getting-started');
  ids.add('user-hierarchy');
  return [...ids].map((id) => ({ id, title: GUIDE_TITLES[id], href: `/guides/${id}.pdf` }));
}

export const GETTING_STARTED_HREF = '/guides/getting-started.pdf';
