// Contracts shared by scripts/guides/* (capture, build) and docs/guides/content/* (guide text).
// Plain TypeScript with no imports so tsx and Node can load it anywhere.

export type GuideId =
  | 'getting-started' | 'medical-oncologist' | 'surgical-oncologist' | 'radiation-oncologist' | 'diagnostic-radiologist'
  | 'molecular-pathologist' | 'mdt-coordinator' | 'board-chair' | 'master-administrator';

/** Fixture account a guide is captured as. 'new-user' = pre-sign-in and pending-access scenes. */
export type PersonaKey = 'med-onc' | 'surg-onc' | 'rad-onc' | 'radiology' | 'pathology' | 'coordinator' | 'chair' | 'admin' | 'new-user';

/** Node of the user hierarchy chart to mark "you are here". */
export type HierarchyNode =
  | 'host' | 'admin' | 'coordinator' | 'med-onc' | 'surg-onc' | 'rad-onc' | 'radiology' | 'pathology'
  | 'chair' | 'case-lead' | 'presenter';

export interface Rect { x: number; y: number; w: number; h: number }

/** A screen that is not a tour step (sign-in, registration, pending access...). Captured by name. */
export type SceneId = 'sign-in' | 'register' | 'recover-admin' | 'pending-access' | 'temp-password' | 'account-dialog';

export interface GuideChapter {
  id: string;
  /** The job, in plain words: "Review a case before the meeting". */
  title: string;
  /** One or two plain sentences: why you do this and what you will have at the end. */
  intro: string;
  /** Tours whose captured steps become numbered, annotated screenshots, in this order. */
  tourIds: string[];
  /** Capture these tours as another persona than the guide's own (for example Getting Started shows the welcome tour as 'med-onc'). */
  persona?: PersonaKey;
  /** Optional filter: only these step ids (across the tours). Omit to use every captured step. */
  stepIds?: string[];
  /** Pre-sign-in or account screens captured by name instead of by tour. */
  scenes?: { scene: SceneId; title: string; text: string }[];
  /** Short "Watch out" notes shown beside the steps. */
  watchOut?: string[];
}

export interface Guide {
  id: GuideId;
  /** "Medical Oncologist" */
  title: string;
  /** Cover line, one sentence. */
  subtitle: string;
  /** Fixture account the screenshots are taken as. */
  persona: PersonaKey;
  highlight: HierarchyNode[];
  /** Who should read it. */
  audience: string;
  /** Where the person lands after signing in. */
  landing: string;
  can: string[];
  cannot: string[];
  /** 3 to 5 short items for the "before you start" strip. */
  before: { title: string; text: string }[];
  chapters: GuideChapter[];
  /** A typical meeting week, in order. */
  week: { when: string; what: string }[];
  /** Quick reference: names of buttons, shortcuts, status words. */
  cheat: { label: string; text: string }[];
  /** If something goes wrong. */
  trouble: { problem: string; fix: string }[];
  /** Other guides to read next, by id. */
  alsoRead: GuideId[];
}

// ---- capture output (scripts/guides/capture.mjs -> docs/guides/.work/shots/<persona>/manifest.json) ----

export interface CapturedStep {
  tourId: string;
  stepId: string;
  title: string;
  body: string;
  instruction?: string;
  tip?: string;
  warn?: string;
  /** ok: the control was on screen and highlighted. missing: not found (the in-app fallback text was shown). */
  status: 'ok' | 'missing';
  /** Path relative to docs/guides/.work/shots, e.g. "med-onc/registry/kpis.jpg". Present when a screenshot was taken. */
  file?: string;
  /** Highlighted control in screenshot CSS pixels (viewport coordinates). Absent for steps without a target. */
  rect?: Rect;
  viewport: { w: number; h: number };
}
export interface PersonaManifest {
  persona: PersonaKey;
  generatedAt: string;
  steps: CapturedStep[];
}
export interface SceneShot {
  scene: SceneId;
  file: string;
  rect?: Rect;
  viewport: { w: number; h: number };
}
