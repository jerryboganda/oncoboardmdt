import type { MdtMeeting, OrganBoard, PatientCase } from '../types';
import { allBoardNames } from './boardRegistry';

export type AnalyticsTimeframe = '30d' | '90d' | '6m';

// Default standard-turnaround target; the administrator can change it in Platform Settings.
export const SLA_TARGET_HOURS = 72;

export interface ThroughputPoint {
  period: string;
  monthKey: string;
  meetingsHeld: number;
  casesReviewed: number;
  consensusReached: number;
  avgCasesPerSession: number;
  /** True when the month adds institutional sample figures to the live records. */
  includesSampleBaseline: boolean;
}

export interface DiagnosisTrendPoint {
  period: string;
  monthKey: string;
  byBoard: Record<OrganBoard, number>;
  total: number;
  includesSampleBaseline: boolean;
}

export interface ProcessingTimeBoardMetric {
  board: OrganBoard;
  avgHours: number;
  urgentAvgHours: number;
  slaTargetHours: number;
  withinSlaPct: number;
  liveCaseCount: number;
  totalCohortCases: number;
  consensusCount: number;
}

export interface ClinicalAnalyticsKpis {
  totalMeetings: number;
  avgCasesPerMeeting: number;
  totalCasesEvaluated: number;
  consensusRatePct: number;
  avgProcessingHours: number;
  slaCompliancePct: number;
  livePendingCases: number;
  /** Null until at least one board has a measured turnaround. */
  fastestBoard: OrganBoard | null;
}

interface HistoricalMonthBaseline {
  monthKey: string;
  period: string;
  sampleBaseline: boolean;
  // Sample figures exist for the five original boards only; any other board name reads as "no sample".
  meetingsByBoard: Partial<Record<OrganBoard, number>>;
  multiOrganMeetings: number;
  diagnosesByBoard: Partial<Record<OrganBoard, number>>;
  consensusByBoard: Partial<Record<OrganBoard, number>>;
  avgHoursByBoard: Partial<Record<OrganBoard, number>>;
  urgentHoursByBoard: Partial<Record<OrganBoard, number>>;
  withinSlaPctByBoard: Partial<Record<OrganBoard, number>>;
}

// SAMPLE institutional baseline for Jun–Nov 2026, not measured data. Live cases and meetings are added to the month they
// belong to; months after Nov 2026 have no sample figures and show live records only.
const HISTORICAL_BASELINES: HistoricalMonthBaseline[] = [
  {
    monthKey: '2026-06',
    period: 'Jun 2026',
    sampleBaseline: true,
    meetingsByBoard: { Thoracic: 4, Neuro: 3, Breast: 4, GI: 3, Heme: 2 },
    multiOrganMeetings: 4,
    diagnosesByBoard: { Thoracic: 14, Neuro: 8, Breast: 13, GI: 10, Heme: 7 },
    consensusByBoard: { Thoracic: 13, Neuro: 7, Breast: 12, GI: 9, Heme: 6 },
    avgHoursByBoard: { Thoracic: 54, Neuro: 61, Breast: 46, GI: 66, Heme: 74 },
    urgentHoursByBoard: { Thoracic: 26, Neuro: 22, Breast: 24, GI: 31, Heme: 34 },
    withinSlaPctByBoard: { Thoracic: 88, Neuro: 84, Breast: 93, GI: 81, Heme: 76 },
  },
  {
    monthKey: '2026-07',
    period: 'Jul 2026',
    sampleBaseline: true,
    meetingsByBoard: { Thoracic: 4, Neuro: 3, Breast: 4, GI: 4, Heme: 2 },
    multiOrganMeetings: 4,
    diagnosesByBoard: { Thoracic: 16, Neuro: 9, Breast: 14, GI: 12, Heme: 8 },
    consensusByBoard: { Thoracic: 15, Neuro: 8, Breast: 13, GI: 11, Heme: 7 },
    avgHoursByBoard: { Thoracic: 51, Neuro: 58, Breast: 44, GI: 63, Heme: 70 },
    urgentHoursByBoard: { Thoracic: 24, Neuro: 21, Breast: 22, GI: 29, Heme: 32 },
    withinSlaPctByBoard: { Thoracic: 90, Neuro: 86, Breast: 94, GI: 84, Heme: 79 },
  },
  {
    monthKey: '2026-08',
    period: 'Aug 2026',
    sampleBaseline: true,
    meetingsByBoard: { Thoracic: 5, Neuro: 3, Breast: 4, GI: 4, Heme: 3 },
    multiOrganMeetings: 4,
    diagnosesByBoard: { Thoracic: 18, Neuro: 10, Breast: 15, GI: 13, Heme: 9 },
    consensusByBoard: { Thoracic: 17, Neuro: 9, Breast: 14, GI: 12, Heme: 8 },
    avgHoursByBoard: { Thoracic: 49, Neuro: 56, Breast: 43, GI: 60, Heme: 68 },
    urgentHoursByBoard: { Thoracic: 23, Neuro: 20, Breast: 21, GI: 28, Heme: 30 },
    withinSlaPctByBoard: { Thoracic: 91, Neuro: 87, Breast: 95, GI: 86, Heme: 81 },
  },
  {
    monthKey: '2026-09',
    period: 'Sep 2026',
    sampleBaseline: true,
    meetingsByBoard: { Thoracic: 5, Neuro: 4, Breast: 5, GI: 4, Heme: 3 },
    multiOrganMeetings: 4,
    diagnosesByBoard: { Thoracic: 20, Neuro: 11, Breast: 17, GI: 14, Heme: 10 },
    consensusByBoard: { Thoracic: 19, Neuro: 10, Breast: 16, GI: 13, Heme: 9 },
    avgHoursByBoard: { Thoracic: 46, Neuro: 53, Breast: 41, GI: 57, Heme: 64 },
    urgentHoursByBoard: { Thoracic: 21, Neuro: 19, Breast: 20, GI: 26, Heme: 28 },
    withinSlaPctByBoard: { Thoracic: 93, Neuro: 89, Breast: 96, GI: 88, Heme: 84 },
  },
  {
    monthKey: '2026-10',
    period: 'Oct 2026',
    sampleBaseline: true,
    meetingsByBoard: { Thoracic: 5, Neuro: 4, Breast: 5, GI: 5, Heme: 3 },
    multiOrganMeetings: 5,
    diagnosesByBoard: { Thoracic: 21, Neuro: 12, Breast: 18, GI: 15, Heme: 11 },
    consensusByBoard: { Thoracic: 20, Neuro: 11, Breast: 17, GI: 14, Heme: 10 },
    avgHoursByBoard: { Thoracic: 44, Neuro: 50, Breast: 39, GI: 54, Heme: 61 },
    urgentHoursByBoard: { Thoracic: 20, Neuro: 18, Breast: 19, GI: 25, Heme: 27 },
    withinSlaPctByBoard: { Thoracic: 94, Neuro: 90, Breast: 96, GI: 90, Heme: 86 },
  },
];

const CURRENT_MONTH_PRIOR_BASELINE: HistoricalMonthBaseline = {
  monthKey: '2026-11',
  period: 'Nov 2026',
  sampleBaseline: true,
  meetingsByBoard: { Thoracic: 3, Neuro: 3, Breast: 3, GI: 3, Heme: 2 },
  multiOrganMeetings: 3,
  diagnosesByBoard: { Thoracic: 15, Neuro: 9, Breast: 14, GI: 12, Heme: 8 },
  consensusByBoard: { Thoracic: 14, Neuro: 8, Breast: 13, GI: 11, Heme: 7 },
  avgHoursByBoard: { Thoracic: 42, Neuro: 49, Breast: 38, GI: 52, Heme: 59 },
  urgentHoursByBoard: { Thoracic: 19, Neuro: 18, Breast: 18, GI: 24, Heme: 26 },
  withinSlaPctByBoard: { Thoracic: 95, Neuro: 91, Breast: 97, GI: 91, Heme: 87 },
};

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function monthKeyOf(iso: string | null | undefined): string | null {
  const ms = Date.parse(iso ?? '');
  if (Number.isNaN(ms)) return null;
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

const zeroByBoard = (): Partial<Record<OrganBoard, number>> => ({});

function emptyMonth(monthKey: string): HistoricalMonthBaseline {
  const [year, month] = monthKey.split('-').map(Number);
  return {
    monthKey,
    period: `${MONTH_NAMES[month - 1]} ${year}`,
    sampleBaseline: false,
    meetingsByBoard: zeroByBoard(),
    multiOrganMeetings: 0,
    diagnosesByBoard: zeroByBoard(),
    consensusByBoard: zeroByBoard(),
    avgHoursByBoard: zeroByBoard(),
    urgentHoursByBoard: zeroByBoard(),
    withinSlaPctByBoard: zeroByBoard(),
  };
}

const SAMPLE_MONTHS = new Map([...HISTORICAL_BASELINES, CURRENT_MONTH_PRIOR_BASELINE].map((month) => [month.monthKey, month]));

/**
 * Intake-to-resolution hours for a patient case: to the consensus sign-off when ratified, otherwise elapsed
 * time to now (an open case is still waiting). Returns NaN when the creation time is unreadable.
 */
export function computeCaseProcessingHours(
  patientCase: PatientCase,
  referenceNowIso = new Date().toISOString(),
): number {
  const startMs = Date.parse(patientCase.createdAt);
  if (Number.isNaN(startMs)) return Number.NaN;
  const signedMs = Date.parse(patientCase.consensus?.signedOffAt ?? '');
  const endMs = Number.isNaN(signedMs) ? Date.parse(referenceNowIso) : signedMs;
  return round1(Math.max(0, (endMs - startMs) / (1000 * 60 * 60)));
}

function getTimeframeMonthCount(timeframe: AnalyticsTimeframe): number {
  switch (timeframe) {
    case '30d':
      return 2; // current and previous month, so the trend line has two points
    case '90d':
      return 3;
    case '6m':
    default:
      return 6;
  }
}

function buildCombinedMonthlySeries(
  cases: PatientCase[],
  meetings: MdtMeeting[],
  timeframe: AnalyticsTimeframe,
  nowIso = new Date().toISOString(),
): HistoricalMonthBaseline[] {
  const nowKey = monthKeyOf(nowIso) ?? '2026-11';
  const [nowYear, nowMonth] = nowKey.split('-').map(Number);
  const count = getTimeframeMonthCount(timeframe);

  // Oldest first, ending at the current month; each month starts from its sample figures (if any) or from zero.
  const months = Array.from({ length: count }, (_, index) => {
    const offset = count - 1 - index;
    const d = new Date(Date.UTC(nowYear, nowMonth - 1 - offset, 1));
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    const sample = SAMPLE_MONTHS.get(key);
    return sample
      ? {
          ...sample,
          meetingsByBoard: { ...sample.meetingsByBoard },
          diagnosesByBoard: { ...sample.diagnosesByBoard },
          consensusByBoard: { ...sample.consensusByBoard },
        }
      : emptyMonth(key);
  });
  const byKey = new Map(months.map((month) => [month.monthKey, month]));

  for (const c of cases) {
    const month = byKey.get(monthKeyOf(c.createdAt) ?? '');
    if (!month) continue;
    month.diagnosesByBoard[c.organBoard] = (month.diagnosesByBoard[c.organBoard] ?? 0) + 1;
    if (c.status === 'Consensus Reached') month.consensusByBoard[c.organBoard] = (month.consensusByBoard[c.organBoard] ?? 0) + 1;
  }

  // A scheduled meeting has not been held yet.
  for (const m of meetings) {
    if (m.roomStatus !== 'Live' && m.roomStatus !== 'Completed') continue;
    const month = byKey.get(monthKeyOf(m.scheduledStart) ?? '');
    if (!month) continue;
    if (m.organBoard === 'Multi-Organ') month.multiOrganMeetings += 1;
    else month.meetingsByBoard[m.organBoard] = (month.meetingsByBoard[m.organBoard] ?? 0) + 1;
  }

  return months;
}

export function buildMdtThroughputSeries(
  cases: PatientCase[],
  meetings: MdtMeeting[],
  organFilter: OrganBoard | 'All',
  timeframe: AnalyticsTimeframe,
  permittedBoards: readonly OrganBoard[] = allBoardNames(),
): ThroughputPoint[] {
  const months = buildCombinedMonthlySeries(cases, meetings, timeframe);

  return months.map((m) => {
    const boards = organFilter === 'All' ? permittedBoards : permittedBoards.filter((board) => board === organFilter);
    const casesReviewed = boards.reduce((sum, b) => sum + (m.diagnosesByBoard[b] ?? 0), 0);
    const consensusReached = boards.reduce((sum, b) => sum + (m.consensusByBoard[b] ?? 0), 0);
    const boardMeetings = boards.reduce((sum, b) => sum + (m.meetingsByBoard[b] ?? 0), 0);
    // Multi-organ meetings contribute proportionally when viewing All boards or +1 shared forum per board
    const meetingsHeld =
      organFilter === 'All' ? boardMeetings + m.multiOrganMeetings : boardMeetings + Math.ceil(m.multiOrganMeetings / 2);

    return {
      period: m.period,
      monthKey: m.monthKey,
      meetingsHeld,
      casesReviewed,
      consensusReached,
      avgCasesPerSession: meetingsHeld > 0 ? round1(casesReviewed / meetingsHeld) : 0,
      includesSampleBaseline: m.sampleBaseline,
    };
  });
}

export function buildDiagnosisTrendsByOrgan(
  cases: PatientCase[],
  meetings: MdtMeeting[],
  timeframe: AnalyticsTimeframe,
  permittedBoards: readonly OrganBoard[] = allBoardNames(),
): DiagnosisTrendPoint[] {
  const months = buildCombinedMonthlySeries(cases, meetings, timeframe);

  return months.map((m) => {
    const byBoard: Record<OrganBoard, number> = {};
    for (const board of permittedBoards) byBoard[board] = m.diagnosesByBoard[board] ?? 0;
    return {
      period: m.period,
      monthKey: m.monthKey,
      byBoard,
      total: Object.values(byBoard).reduce((sum, value) => sum + value, 0),
      includesSampleBaseline: m.sampleBaseline,
    };
  });
}

export function buildProcessingTimeMetrics(
  cases: PatientCase[],
  meetings: MdtMeeting[],
  timeframe: AnalyticsTimeframe,
  referenceNowIso = new Date().toISOString(),
  permittedBoards: readonly OrganBoard[] = allBoardNames(),
  slaTargetHours = SLA_TARGET_HOURS,
): ProcessingTimeBoardMetric[] {
  const months = buildCombinedMonthlySeries(cases, meetings, timeframe, referenceNowIso);
  const windowKeys = new Set(months.map((m) => m.monthKey));
  const sampleMonths = months.filter((m) => m.sampleBaseline);
  const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;

  return permittedBoards.map((board) => {
    const liveBoardCases = cases.filter((c) => c.organBoard === board);
    const totalCohortCases = months.reduce((sum, m) => sum + (m.diagnosesByBoard[board] ?? 0), 0);
    const consensusCount = months.reduce((sum, m) => sum + (m.consensusByBoard[board] ?? 0), 0);

    // Only cases created inside the window are measured, and only months with sample figures contribute a baseline.
    const windowCases = liveBoardCases.filter((c) => windowKeys.has(monthKeyOf(c.createdAt) ?? ''));
    const liveHours = windowCases.map((c) => computeCaseProcessingHours(c, referenceNowIso)).filter(Number.isFinite);
    const urgentHours = windowCases
      .filter((c) => c.urgency === 'Urgent')
      .map((c) => computeCaseProcessingHours(c, referenceNowIso))
      .filter(Number.isFinite);

    // Only boards with sample figures get a baseline; a new board is measured from live cases alone.
    const sampled = sampleMonths.filter((m) => m.avgHoursByBoard[board] !== undefined);
    const baselineAvg = sampled.length ? mean(sampled.map((m) => m.avgHoursByBoard[board] ?? 0)) : null;
    const baselineUrgent = sampled.length ? mean(sampled.map((m) => m.urgentHoursByBoard[board] ?? 0)) : null;
    const baselineSla = sampled.length ? mean(sampled.map((m) => m.withinSlaPctByBoard[board] ?? 0)) : null;

    const liveMean = liveHours.length ? mean(liveHours) : null;
    const liveSla = liveHours.length ? (liveHours.filter((h) => h <= slaTargetHours).length / liveHours.length) * 100 : null;
    // Blend live case times with the sample baseline, weighted by case volume; with no baseline the live figures stand alone.
    const liveWeight = Math.min(0.35, (liveHours.length / Math.max(1, totalCohortCases)) * 2.5);
    const blend = (baseline: number | null, live: number | null) =>
      baseline === null ? live ?? 0 : live === null ? baseline : baseline * (1 - liveWeight) + live * liveWeight;

    return {
      board,
      avgHours: round1(blend(baselineAvg, liveMean)),
      urgentAvgHours: round1(baselineUrgent ?? (urgentHours.length ? mean(urgentHours) : 0)),
      slaTargetHours,
      withinSlaPct: Math.round(blend(baselineSla, liveSla)),
      liveCaseCount: liveBoardCases.length,
      totalCohortCases,
      consensusCount,
    };
  });
}

export function computeAnalyticsKpis(
  cases: PatientCase[],
  meetings: MdtMeeting[],
  organFilter: OrganBoard | 'All',
  timeframe: AnalyticsTimeframe,
  referenceNowIso = new Date().toISOString(),
  permittedBoards: readonly OrganBoard[] = allBoardNames(),
  slaTargetHours = SLA_TARGET_HOURS,
): ClinicalAnalyticsKpis {
  const throughput = buildMdtThroughputSeries(cases, meetings, organFilter, timeframe, permittedBoards);
  const processingAll = buildProcessingTimeMetrics(cases, meetings, timeframe, referenceNowIso, permittedBoards, slaTargetHours);
  const scopedProcessing =
    organFilter === 'All'
      ? processingAll
      : processingAll.filter((p) => p.board === organFilter);

  const totalMeetings = throughput.reduce((s, t) => s + t.meetingsHeld, 0);
  const totalCasesEvaluated = throughput.reduce((s, t) => s + t.casesReviewed, 0);
  const totalConsensus = throughput.reduce((s, t) => s + t.consensusReached, 0);

  const weightedHoursSum = scopedProcessing.reduce((s, p) => s + p.avgHours * p.totalCohortCases, 0);
  const weightedCases = scopedProcessing.reduce((s, p) => s + p.totalCohortCases, 0);
  const avgProcessingHours = weightedCases > 0 ? round1(weightedHoursSum / weightedCases) : 0;

  const weightedSlaSum = scopedProcessing.reduce((s, p) => s + p.withinSlaPct * p.totalCohortCases, 0);
  const slaCompliancePct = weightedCases > 0 ? Math.round(weightedSlaSum / weightedCases) : 0;

  const livePendingCases = cases.filter(
    (c) => (organFilter === 'All' || c.organBoard === organFilter) && c.status !== 'Consensus Reached',
  ).length;

  // A board with no measured turnaround (0 h) is not the fastest.
  const fastest = [...processingAll].filter((p) => p.avgHours > 0).sort((a, b) => a.avgHours - b.avgHours)[0]?.board ?? null;

  return {
    totalMeetings,
    avgCasesPerMeeting: totalMeetings > 0 ? round1(totalCasesEvaluated / totalMeetings) : 0,
    totalCasesEvaluated,
    consensusRatePct: totalCasesEvaluated > 0 ? Math.round((totalConsensus / totalCasesEvaluated) * 100) : 0,
    avgProcessingHours,
    slaCompliancePct,
    livePendingCases,
    fastestBoard: fastest,
  };
}

// Board names are administrator-entered; quote them so a comma or leading "=" cannot break or inject into the sheet.
const csvCell = (value: string): string => `"${(/^[=+\-@]/.test(value) ? `'${value}` : value).replace(/"/g, '""')}"`;

export function formatAnalyticsCsv(
  throughput: ThroughputPoint[],
  diagnosisTrends: DiagnosisTrendPoint[],
  processingMetrics: ProcessingTimeBoardMetric[],
): string {
  const lines: string[] = [];
  const source = (row: { includesSampleBaseline: boolean }) => (row.includesSampleBaseline ? 'Sample baseline + live' : 'Live records');
  if (throughput.some((row) => row.includesSampleBaseline)) {
    lines.push('NOTE: Rows marked "Sample baseline + live" add institutional sample figures to live records; the processing-time section blends the same sample baseline with live cases.');
    lines.push('');
  }
  lines.push('SECTION: MDT MEETING THROUGHPUT');
  lines.push('Period,MDT Meetings Held,Cases Reviewed,Consensus Reached,Avg Cases Per Session,Source');
  for (const row of throughput) {
    lines.push(
      `${row.period},${row.meetingsHeld},${row.casesReviewed},${row.consensusReached},${row.avgCasesPerSession},${source(row)}`,
    );
  }

  lines.push('');
  lines.push('SECTION: DIAGNOSIS TRENDS BY ORGAN BOARD');
  const trendBoards = Object.keys(diagnosisTrends[0]?.byBoard ?? {});
  lines.push(['Period', ...trendBoards.map((board) => csvCell(board)), 'Total', 'Source'].join(','));
  for (const row of diagnosisTrends) {
    lines.push([row.period, ...trendBoards.map((board) => row.byBoard[board] ?? 0), row.total, source(row)].join(','));
  }

  lines.push('');
  lines.push('SECTION: AVERAGE CASE PROCESSING TIME BY ORGAN BOARD');
  lines.push('Organ Board,Avg Processing Hours,Urgent Avg Hours,SLA Target Hours,Within SLA %,Live Active Cases,Cohort Cases');
  for (const row of processingMetrics) {
    lines.push(
      `${csvCell(row.board)},${row.avgHours},${row.urgentAvgHours},${row.slaTargetHours},${row.withinSlaPct}%,${row.liveCaseCount},${row.totalCohortCases}`,
    );
  }

  return lines.join('\n');
}
