// Guided-tour content is pure data: the in-app tour, the screenshot capture script and the PDF role guides all read it.
// A step only ever points at a control and explains it; `click` steps may press navigation controls and nothing else
// (see DESIGN_SYSTEM.md section 8.16). Never put a save, submit, vote, sign-off, go-live, archive or delete control behind `click`.

/** A CSS selector, or a selector plus a text the element must contain (case-insensitive). Only visible elements match. */
export type Locator = string | { sel: string; text: string };

export type TourRole = 'all' | 'specialist' | 'coordinator' | 'chair' | 'admin' | 'med-onc' | 'surg-onc' | 'rad-onc' | 'radiology' | 'pathology';
export type TourSection = 'registry' | 'analytics' | 'meetings' | 'live-board' | 'audit' | 'clinicians' | 'admin';
export type TourGroup = 'start' | 'work' | 'board' | 'admin';

export interface TourStep {
  id: string;
  /** Six words or fewer. */
  title: string;
  /** What the control does and why it matters. */
  body: string;
  /** Control to highlight. Omitted: a centred card over a full scrim. */
  target?: Locator;
  /** The highlighted control is a navigation control the user presses to continue. Next presses it for them. */
  click?: boolean;
  /** Plain instruction shown with a pointer icon, for example "Click Case Registry." */
  instruction?: string;
  /** Below the lg breakpoint the target sits in the navigation drawer, so open the drawer first. */
  menu?: boolean;
  /** Shown instead of the body when the control is missing or hidden for this user. */
  fallback?: string;
  /** Only users matching one of these roles see the step. */
  roles?: TourRole[];
  /** PDF guide extras. */
  tip?: string;
  warn?: string;
}

export interface Tour {
  id: string;
  title: string;
  summary: string;
  group: TourGroup;
  roles: TourRole[];
  /** Screen the tour starts on. `openCase` also opens a dossier (any case, an editable one, or one the user leads). */
  entry?: { section?: TourSection; openCase?: 'any' | 'editable' | 'led' };
  steps: TourStep[];
}

const SIDEBAR_NAV = 'nav[aria-label="Primary Clinical Workspaces"]';

export const CORE_TOURS: Tour[] = [
  {
    id: 'welcome',
    title: 'Welcome to OncoBoard MDT',
    summary: 'Where everything is: workspaces, organ boards, Quick Jump, themes and your account.',
    group: 'start',
    roles: ['all'],
    steps: [
      {
        id: 'intro',
        title: 'Welcome to OncoBoard MDT',
        body: 'OncoBoard MDT brings case preparation, tumour board discussion and consensus sign-off into one place. This short tour shows where things are. It takes about two minutes and you can stop at any time.',
      },
      {
        id: 'workspaces',
        title: 'Your workspaces',
        target: SIDEBAR_NAV,
        menu: true,
        body: 'Each row opens one workspace. You only see the rows your role can use, so a missing row is normal and not a fault.',
      },
      {
        id: 'workspaces-specialist',
        title: 'What you will use most',
        target: SIDEBAR_NAV,
        menu: true,
        roles: ['specialist'],
        body: 'Case Registry lists the cases of your boards. Board Schedule shows the upcoming tumour boards. Live Board Room is where you discuss and vote during a session.',
      },
      {
        id: 'workspaces-coordinator',
        title: 'What you will use most',
        target: SIDEBAR_NAV,
        menu: true,
        roles: ['coordinator'],
        body: 'Case Registry is where you register and prepare cases. Board Schedule is where you plan sessions and start them. Clinicians lets you manage accounts on your own boards.',
      },
      {
        id: 'workspaces-admin',
        title: 'Administration and oversight',
        target: SIDEBAR_NAV,
        menu: true,
        roles: ['admin'],
        body: 'Administration holds boards, registration, settings and security. Clinicians covers every account. Audit & Database shows the activity history. You can read every board, but you never vote or sign off.',
      },
      {
        id: 'organ-boards',
        title: 'Organ tumour boards',
        target: '[data-tour="organ-boards"]',
        menu: true,
        body: 'Pick a board to limit the registry and the analytics to its cases. The coloured square always appears together with the board name.',
        fallback: 'No organ boards are assigned to your account yet. An administrator or coordinator adds you to a board.',
      },
      {
        id: 'quick-jump',
        title: 'Quick Jump',
        target: 'button[aria-label="Open clinical quick jump command palette"]',
        menu: true,
        body: 'Press Ctrl+K (Cmd+K on a Mac) anywhere to jump to a case, a meeting or a workspace without using the mouse.',
      },
      {
        id: 'guided-tour',
        title: 'Guided Tour',
        target: 'button[aria-label="Open guided tour"]',
        menu: true,
        body: 'Come back here at any time to replay this tour or to start a feature tour for your role. Finished tours are ticked.',
      },
      {
        id: 'theme',
        title: 'Light and dark themes',
        target: 'button[aria-label^="Switch to"]',
        body: 'Clinical Light suits daytime consultation. Dark Radiology suits a reading room. The choice lasts until you reload the page.',
      },
      {
        id: 'new-case',
        title: 'New Patient Case',
        target: 'button[aria-label="New Patient Case"]',
        roles: ['coordinator'],
        body: 'Coordinators register new cases from here on any screen. A case uses an MRN and initials only, never a full name.',
      },
      {
        id: 'account',
        title: 'Your account',
        target: '[data-tour="account"]',
        menu: true,
        body: 'Your name and role are shown here so you can check who is signed in. Open it to change your password or to sign out.',
      },
      {
        id: 'done',
        title: 'You are ready',
        body: 'Open Guided Tour in the sidebar for feature tours for your role. Each one points at real controls on your own screen, and nothing is saved or sent while you follow a tour.',
      },
    ],
  },
];
