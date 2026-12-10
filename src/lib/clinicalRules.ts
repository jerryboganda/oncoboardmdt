import type {
  CaseStatus,
  CaseUrgency,
  ConsensusVote,
  ImagingAnnotation,
  OrganBoard,
  PatientCase,
} from '../types';
import { usesLungStaging } from './boardRegistry';

export interface RecistSummary {
  baselineSumMm: number;
  currentSumMm: number;
  deltaMm: number;
  percentChange: number;
  responseCode: 'CR' | 'PR' | 'SD' | 'PD' | 'NE';
  responseLabel: string;
}

/**
 * Evaluates RECIST 1.1 target lesion response against the baseline sum of diameters.
 * CR: 0 mm | PR: <= -30% | PD: >= +20% AND >= +5 mm absolute increase, or any new lesion | SD: otherwise.
 * Limitation: the comparison is against baseline only. The nadir is not tracked, so a lesion that shrank and
 * then regrew is judged against baseline, not against its smallest sum.
 */
export function evaluateRecistResponse(
  baselineSumMm: number,
  annotations: ImagingAnnotation[],
): RecistSummary {
  // A lesion measured twice is one lesion: keep its latest measurement, or the sum is inflated.
  const latestByLabel = new Map<string, ImagingAnnotation>();
  let unlabelled = 0;
  for (const item of annotations) {
    if (item.lesionType !== 'Target (RECIST)') continue;
    const key = item.label.trim().toLowerCase() || `unlabelled-${unlabelled++}`;
    const kept = latestByLabel.get(key);
    if (!kept || item.createdAt >= kept.createdAt) latestByLabel.set(key, item);
  }
  const targetLesions = [...latestByLabel.values()];
  const hasNewLesion = annotations.some((a) => a.lesionType === 'New Lesion');
  const sumOf = (items: ImagingAnnotation[]) => Number(items.reduce((sum, item) => sum + item.lengthMm, 0).toFixed(1));

  if (!Number.isFinite(baselineSumMm) || baselineSumMm <= 0) {
    return {
      baselineSumMm,
      currentSumMm: sumOf(targetLesions),
      deltaMm: 0,
      percentChange: 0,
      responseCode: 'NE',
      responseLabel: 'Not Evaluable (Baseline Missing)',
    };
  }
  if (targetLesions.length === 0) {
    return {
      baselineSumMm,
      currentSumMm: 0,
      deltaMm: 0,
      percentChange: 0,
      responseCode: hasNewLesion ? 'PD' : 'NE',
      responseLabel: hasNewLesion ? 'Progressive Disease (PD), new lesion' : 'Not Evaluable (Add Target Lesion)',
    };
  }

  const currentSumMm = sumOf(targetLesions);
  // Thresholds use 6-decimal values: rounding to 1 decimal first would call -29.96% a PR and +19.96% a PD,
  // while raw floats miss exact boundaries (6.6 vs 5.5 is 19.999999999999993%).
  const rawDeltaMm = Number((currentSumMm - baselineSumMm).toFixed(6));
  const rawPercent = Number(((rawDeltaMm / baselineSumMm) * 100).toFixed(6));
  const deltaMm = Number(rawDeltaMm.toFixed(1));
  const percentChange = Number(rawPercent.toFixed(1));

  // An unequivocal new lesion is progression whatever the target lesions measure.
  if (hasNewLesion) {
    return { baselineSumMm, currentSumMm, deltaMm, percentChange, responseCode: 'PD', responseLabel: 'Progressive Disease (PD), new lesion' };
  }

  if (currentSumMm === 0) {
    return {
      baselineSumMm,
      currentSumMm,
      deltaMm,
      percentChange: -100,
      responseCode: 'CR',
      responseLabel: 'Complete Response (CR)',
    };
  }

  if (rawPercent <= -30) {
    return {
      baselineSumMm,
      currentSumMm,
      deltaMm,
      percentChange,
      responseCode: 'PR',
      responseLabel: 'Partial Response (PR)',
    };
  }

  if (rawPercent >= 20 && rawDeltaMm >= 5) {
    return {
      baselineSumMm,
      currentSumMm,
      deltaMm,
      percentChange,
      responseCode: 'PD',
      responseLabel: 'Progressive Disease (PD)',
    };
  }

  return {
    baselineSumMm,
    currentSumMm,
    deltaMm,
    percentChange,
    responseCode: 'SD',
    responseLabel: 'Stable Disease (SD)',
  };
}

// Clinicians type "pT2b", "cN1" or "T2b"; the c/p/yc/yp prefix does not change the category.
const normaliseTnm = (value: string): string => value.trim().toUpperCase().replace(/\s+/g, '').replace(/^[YRAPC]{1,3}(?=[TNM])/, '');

export const NOT_STAGED = 'Not staged';

/**
 * AJCC 8th edition stage group for lung cancer (boards whose staging profile is "ajcc8-lung", Thoracic by default).
 * Other boards have no table here and return "Not staged", so their stage group is typed in rather than guessed.
 */
export function deriveStageGroup(tnmT: string, tnmN: string, tnmM: string, organBoard: OrganBoard): string {
  if (!usesLungStaging(organBoard)) return NOT_STAGED;
  const t = normaliseTnm(tnmT);
  const n = normaliseTnm(tnmN);
  const m = normaliseTnm(tnmM);

  if (m === 'M1A' || m === 'M1B') return 'Stage IVA';
  if (m === 'M1C') return 'Stage IVB';
  if (m === 'M1') return 'Stage IV';
  if (m !== 'M0') return NOT_STAGED;

  if (t === 'TX') return n === 'N0' ? 'Occult carcinoma' : NOT_STAGED;
  if (t === 'TIS') return n === 'N0' ? 'Stage 0' : NOT_STAGED;
  const tMatch = /^T(1MI|1[ABC]?|2[AB]?|3|4)$/.exec(t);
  const nMatch = /^N([0-3])$/.exec(n);
  if (!tMatch || !nMatch) return NOT_STAGED;
  const category = Number(tMatch[1][0]);
  const node = Number(nMatch[1]);

  if (node === 0) {
    const byT: Record<string, string> = { T1MI: 'Stage IA1', T1A: 'Stage IA1', T1B: 'Stage IA2', T1C: 'Stage IA3', T2A: 'Stage IB', T2B: 'Stage IIA' };
    if (category === 1) return byT[t] ?? 'Stage IA';
    if (category === 2) return byT[t] ?? 'Stage IB-IIA';
    return category === 3 ? 'Stage IIB' : 'Stage IIIA';
  }
  if (node === 1) return category <= 2 ? 'Stage IIB' : 'Stage IIIA';
  if (node === 2) return category <= 2 ? 'Stage IIIA' : 'Stage IIIB';
  return category <= 2 ? 'Stage IIIB' : 'Stage IIIC';
}

export interface VoteTally {
  optionLabel: string;
  count: number;
  percentage: number;
  specialties: string[];
}

export interface QuorumStatus {
  totalVotes: number;
  uniqueSpecialties: number;
  quorumMet: boolean;
  leadingOption: string | null;
  leadingPercentage: number;
  tallies: VoteTally[];
}

/**
 * Aggregates multidisciplinary votes and checks MDT quorum (>= 3 distinct specialties).
 */
export function calculateConsensusQuorum(votes: ConsensusVote[]): QuorumStatus {
  const totalVotes = votes.length;
  const specialtySet = new Set(votes.map((v) => v.specialty));
  const map = new Map<string, { count: number; specialties: Set<string> }>();

  for (const vote of votes) {
    const existing = map.get(vote.optionLabel) ?? { count: 0, specialties: new Set<string>() };
    existing.count += 1;
    existing.specialties.add(vote.specialty);
    map.set(vote.optionLabel, existing);
  }

  const tallies: VoteTally[] = Array.from(map.entries())
    .map(([optionLabel, info]) => ({
      optionLabel,
      count: info.count,
      percentage: totalVotes > 0 ? Math.round((info.count / totalVotes) * 100) : 0,
      specialties: Array.from(info.specialties),
    }))
    .sort((a, b) => b.count - a.count);

  return {
    totalVotes,
    uniqueSpecialties: specialtySet.size,
    quorumMet: specialtySet.size >= 3,
    leadingOption: tallies[0]?.optionLabel ?? null,
    leadingPercentage: tallies[0]?.percentage ?? 0,
    tallies,
  };
}

export interface CaseFilterCriteria {
  search: string;
  organBoard: OrganBoard | 'All';
  urgency: CaseUrgency | 'All';
  status: CaseStatus | 'All';
}

export function filterPatientCases(
  cases: PatientCase[],
  criteria: CaseFilterCriteria,
): PatientCase[] {
  const q = criteria.search.trim().toLowerCase();
  return cases.filter((c) => {
    if (criteria.organBoard !== 'All' && c.organBoard !== criteria.organBoard) {
      return false;
    }
    if (criteria.urgency !== 'All' && c.urgency !== criteria.urgency) {
      return false;
    }
    if (criteria.status !== 'All' && c.status !== criteria.status) {
      return false;
    }
    if (q) {
      const haystack = [
        c.mrn,
        c.patientInitials,
        c.primaryDiagnosis,
        c.histology,
        c.organBoard,
        c.stageGroup,
        ...c.genomics.mutations.map((m) => m.gene),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    }
    return true;
  });
}

/**
 * Formats a structured, plain-text / Markdown MDT Consensus Report suitable for EHR copy/export.
 */
export function formatConsensusReportText(
  patientCase: PatientCase,
  votes: ConsensusVote[],
  annotations: ImagingAnnotation[],
): string {
  const quorum = calculateConsensusQuorum(votes);
  const recist = evaluateRecistResponse(patientCase.baselineSumMm, annotations);
  const lines: string[] = [
    '========================================================================',
    'ONCOBOARD MDT — MULTIDISCIPLINARY TUMOUR BOARD CONSENSUS REPORT',
    '========================================================================',
    `Patient MRN: ${patientCase.mrn} | Initials: ${patientCase.patientInitials} | Age/Sex: ${patientCase.age}y ${patientCase.sex}`,
    `Organ Board: ${patientCase.organBoard} Oncology | Urgency: ${patientCase.urgency}`,
    `Primary Diagnosis: ${patientCase.primaryDiagnosis}`,
    `Histology: ${patientCase.histology}`,
    `AJCC Staging: ${patientCase.tnmT} ${patientCase.tnmN} ${patientCase.tnmM} (${patientCase.stageGroup}) | ECOG: ${patientCase.ecog}`,
    `Molecular Biomarkers: PD-L1 ${patientCase.genomics.pdL1Score} | TMB ${patientCase.genomics.tmbMutPerMb} mut/Mb | ${patientCase.genomics.msiStatus}`,
    `Actionable Variants: ${
      patientCase.genomics.mutations.length > 0
        ? patientCase.genomics.mutations.map((m) => `${m.gene} ${m.variant} (${m.tier})`).join('; ')
        : 'None documented'
    }`,
    `RECIST 1.1 Imaging Summary: Baseline ${recist.baselineSumMm} mm -> Current ${recist.currentSumMm} mm (${recist.responseLabel})`,
    '',
    '--- MDT CONSENSUS VOTING TALLY ---',
    `Participating Specialties: ${quorum.uniqueSpecialties} (${quorum.quorumMet ? 'Quorum Met' : 'Quorum Pending'})`,
    ...quorum.tallies.map(
      (t) => `• ${t.optionLabel}: ${t.count} vote(s) (${t.percentage}%) — ${t.specialties.join(', ')}`,
    ),
    '',
    '--- FINAL MULTIDISCIPLINARY RECOMMENDATION ---',
  ];

  if (patientCase.consensus) {
    lines.push(`Primary Plan: ${patientCase.consensus.primaryRecommendation}`);
    lines.push(`Confirmed Stage: ${patientCase.consensus.stagingConfirmed}`);
    lines.push(`Clinical Rationale: ${patientCase.consensus.clinicalRationale}`);
    lines.push(`Clinical Trial Referral: ${patientCase.consensus.clinicalTrialRecommended}`);
    lines.push('Follow-Up Specialty Action Items:');
    for (const action of patientCase.consensus.followUpActions) {
      lines.push(`  - [${action.specialty}] ${action.task} (Target: ${action.dueWindow})`);
    }
    lines.push('');
    lines.push(
      `Electronically Signed By: ${patientCase.consensus.signedOffBy} (${patientCase.consensus.signedOffSpecialty}) on ${patientCase.consensus.signedOffAt}`,
    );
  } else {
    lines.push('Consensus sign-off pending formal tumour board ratification.');
  }

  return lines.join('\n');
}
