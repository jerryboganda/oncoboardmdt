import type { Locator, Tour, TourRole, TourStep } from './core';

// Case-side tours: registry, dossier, discussion, specialty work, case lead, DICOM, pathology, intake.
// Every tour only explains controls. The one kind of step that presses anything is a `click` step on a navigation
// control (a tab, Open Dossier, opening or closing a dialog). Save, send, register, archive, upload and delete
// controls are explained and left for the user to press.

const tab = (label: string): Locator => ({ sel: '[role="tab"]', text: label });
const card = (title: string) => `section[aria-label="${title}"]`;
const cardSave = (title: string) => `section[aria-label="${title}"] button[type="submit"]`;

const CLOSED_CASE = 'This form is not shown on this case. It appears only on open cases, not on archived cases or cases with a signed consensus.';
const NOT_LEAD = 'You are not the lead on an open case yet. A coordinator assigns the lead.';

/** The click step that makes sure the Clinical Overview tab is showing. */
const overviewTab = (body: string): TourStep => ({
  id: 'overview-tab',
  title: 'Open Clinical Overview',
  target: tab('Clinical Overview'),
  click: true,
  instruction: 'Click Clinical Overview.',
  body,
});

interface Contribution {
  id: string;
  role: TourRole;
  /** Exact specialty name: it is the title and the aria-label of the form card. */
  specialty: string;
  summary: string;
  lands: string;
  fields: string;
  findingsLabel: string;
  findings: string;
  recommendationLabel: string;
  recommendation: string;
  taskChange: string;
  tip?: string;
}

const contributionTour = (c: Contribution): Tour => ({
  id: c.id,
  title: `${c.specialty} Contribution`,
  summary: c.summary,
  group: 'work',
  roles: [c.role],
  entry: { section: 'registry', openCase: 'editable' },
  steps: [
    overviewTab(c.lands),
    {
      id: 'form',
      title: 'Your contribution form',
      target: card(c.specialty),
      body: `This card is your ${c.specialty} contribution. Only ${c.specialty} specialists see it, and only while the case is open. The board reads what you save here when it discusses the case.`,
      fallback: CLOSED_CASE,
    },
    {
      id: 'fields',
      title: 'The three structured fields',
      target: '[data-tour="work-fields"]',
      body: c.fields,
      tip: 'Each list also offers Not recorded, so you can leave a field empty. Free-text fields hold up to 160 characters.',
      fallback: CLOSED_CASE,
    },
    {
      id: 'findings',
      title: c.findingsLabel,
      target: '#role-work-findings',
      body: c.findings,
      fallback: CLOSED_CASE,
    },
    {
      id: 'recommendation',
      title: c.recommendationLabel,
      target: '#role-work-recommendation',
      body: c.recommendation,
      fallback: CLOSED_CASE,
    },
    {
      id: 'save',
      title: 'Save Changes',
      target: cardSave(c.specialty),
      body: `Save Changes stores your section for the whole board. ${c.taskChange} Press it yourself when you have finished.`,
      warn: 'If a colleague saved the same section first you see: This section changed. Reload the case and apply your edits again.',
      tip: c.tip,
      fallback: CLOSED_CASE,
    },
    {
      id: 'others',
      title: 'What colleagues have saved',
      target: card('Specialty contributions'),
      body: 'Specialty Contributions lists the section each specialty has saved, with the author and the time. Read it before you vote so you know what the board already has.',
      fallback: 'No specialty has saved a contribution on this case yet. Saved sections appear here for everyone on the board.',
    },
  ],
});

export const CASE_TOURS: Tour[] = [
  // 1. Case Registry
  {
    id: 'registry',
    title: 'Case Registry',
    summary: 'Read the Case Registry: key figures, filters, the case table and the next board sessions.',
    group: 'work',
    roles: ['all'],
    entry: { section: 'registry' },
    steps: [
      {
        id: 'kpi',
        title: 'Key figures',
        target: 'section[aria-label="Clinical Tumour Board Summary Metrics"]',
        body: 'Four counts for the board you have selected. Active Board Queue is every case without a signed consensus. Urgent Review Cases are urgent cases still waiting. Tier I Biomarker Matches are cases with a Tier I-A or Tier I-B variant. Consensus Signed Off counts the locked plans.',
        tip: 'The counts follow the organ board tab you pick further down.',
      },
      {
        id: 'live-strip',
        title: 'Live or next session',
        target: 'section[aria-label="Active Tumour Board Session"]',
        body: 'This strip shows the tumour board that is live now, or the next one scheduled. It names the board, the chair and how many cases are queued. Enter Live Board Room takes you into the session.',
        tip: 'A master administrator without a clinical role reads this strip but does not join the room, so the button is hidden for that role.',
        fallback: 'No session is live or scheduled right now, so this strip is hidden. It appears when a coordinator schedules a board.',
      },
      {
        id: 'role-queue',
        title: 'Your role and your queue',
        target: 'section[aria-label="Role Workflow Queue"]',
        body: 'This line shows your role and how many cases are waiting for your action. The sentence under it says what your role does on this screen. The master administrator sees a read-only oversight line instead of a count.',
        fallback: 'This strip appears once you are signed in with a clinical or administrator role.',
      },
      {
        id: 'my-queue',
        title: 'My Action Queue',
        target: tab('My Action Queue'),
        roles: ['specialist', 'coordinator'],
        body: 'All Cases lists every case you can read. My Action Queue keeps only the cases where something is waiting for you, such as a form you have not saved. Switch between them at any time.',
        fallback: 'My Action Queue is for clinical roles. The master administrator reads every case and has no queue.',
      },
      {
        id: 'boards',
        title: 'Organ board tabs',
        target: '[role="tablist"][aria-label="Filter by Organ Tumour Board"]',
        body: 'Each tab limits the table and the key figures to one organ board. All Boards shows everything you can read. The coloured square always sits next to the board name.',
      },
      {
        id: 'filters',
        title: 'Search and filters',
        target: '[data-tour="registry-filters"]',
        body: 'Search finds a case by MRN, diagnosis or gene. Urgency filters by Urgent, Priority or Routine. Status filters by Intake, Scheduled, In Review or Consensus Reached.',
        tip: 'When nothing matches, the empty table offers Reset Filters.',
      },
      {
        id: 'columns',
        title: 'Reading the table',
        target: '[data-tour="registry-columns"]',
        body: 'Patient / MRN shows the de-identified MRN with initials, age and sex. Diagnosis & Board names the board. AJCC Stage shows the stage group, then T, N and M with ECOG. Key Biomarkers shows the first variant, PD-L1 and MSI. Urgency and Status & Role Task come last.',
        tip: 'On a narrow screen the urgency, status and task words sit under the diagnosis.',
      },
      {
        id: 'words',
        title: 'Urgency and status words',
        body: 'Urgency reads Urgent (rose), Priority (amber) or Routine. Status reads Intake, Scheduled, In Review or Consensus Reached. The line under it is your own task on that case, for example Systemic Review Pending. A word is always shown, so colour is never the only signal.',
      },
      {
        id: 'open',
        title: 'Open Dossier',
        target: '[data-tour="registry-row-action"]',
        body: 'The button at the end of a row opens the patient dossier. Its label depends on your role and the case, for example Open Dossier, Review DICOM, Enter Results, Assess Systemic, Lead Review or Manage Intake. Clicking the diagnosis opens the same dossier.',
        fallback: 'No case matches the current filters, so there is no row to open. Press Reset Filters in the table.',
      },
      {
        id: 'sessions',
        title: 'Upcoming board sessions',
        target: '[data-tour="registry-sessions"]',
        body: 'The next three live or scheduled sessions, with board, time and status. Join Live Session or Open Session Room takes you to the Live Board Room. When more sessions exist, a link under the cards opens Board Schedule.',
      },
      {
        id: 'archived',
        title: 'Archived cases',
        target: '#status-filter',
        body: 'Choose Archived in the Status filter to list archived cases. They are hidden from the normal list and can no longer receive votes or edits. Coordinators of that board, and the master administrator, can press Restore Case on a row to bring one back.',
      },
    ],
  },

  // 2. Patient dossier
  {
    id: 'dossier',
    title: 'Patient Dossier',
    summary: 'Find your way around one case: header, tabs, overview cards and who can use the header buttons.',
    group: 'work',
    roles: ['all'],
    entry: { section: 'registry', openCase: 'any' },
    steps: [
      {
        id: 'heading',
        title: 'Case header',
        target: '[data-tour="dossier-heading"]',
        body: 'Registry goes back to the list. Next to it are the de-identified MRN, the initials with age and sex, and the organ board. Only initials are ever shown, never a full name. The diagnosis is below.',
      },
      {
        id: 'staging',
        title: 'Staging line',
        target: '[data-tour="dossier-staging"]',
        body: 'AJCC T, N and M with the stage group, then ECOG performance status and urgency. This is the staging the board discusses. The case lead can correct T, N and M.',
        tip: 'On lung boards the stage group is worked out from T, N and M. On other boards it is typed at registration or confirmed in the consensus draft.',
      },
      {
        id: 'actions',
        title: 'Status and header buttons',
        target: '[data-tour="dossier-actions"]',
        body: 'The word on the left is the case status: Intake, Scheduled, In Review, Consensus Reached or Archived. Export EHR Report appears once consensus is signed off, for the case lead, the clinician who signed off and the board coordinator. Reassign Lead is for the master administrator. Archive Case is for the board coordinator and the master administrator. A button you cannot use is hidden.',
        warn: 'Archive Case and Reassign Lead change the case for everyone on the board. A tour never presses them.',
      },
      {
        id: 'tabs',
        title: 'Dossier tabs',
        target: '[role="tablist"][aria-label="Patient Dossier Sections"]',
        body: 'Clinical Overview holds the summary, history, labs and your own forms. DICOM Imaging Studio shows the scans. Pathology & Genomics shows histology, IHC, variants and trial matches. MDT Discussion is the case channel. AI Diagnostic Assist is for specialists and is decision support only.',
      },
      overviewTab('The summary, history and laboratory cards are on this tab. If it is already selected, press Next.'),
      {
        id: 'summary',
        title: 'Presentation and question',
        target: { sel: 'section', text: 'Clinical Presentation' },
        body: 'The clinical presentation and the question the board is asked. The case lead can edit it. When the board signs off, a green card called Ratified MDT Consensus Recommendation appears under it with the plan, the rationale and the follow-up for each specialty. A signed case is locked.',
      },
      {
        id: 'history',
        title: 'Treatment history',
        target: { sel: 'section', text: 'Longitudinal Treatment' },
        body: 'Earlier surgery, drug treatment and radiotherapy, each with a date, regimen and outcome. Medical oncologists keep it up to date.',
      },
      {
        id: 'labs',
        title: 'Baseline laboratory panel',
        target: { sel: 'section', text: 'Baseline Laboratory' },
        body: 'Baseline results with their reference range. Each result carries a flag in words and colour: Normal, Low, Elevated or Critical.',
      },
      {
        id: 'quick-actions',
        title: 'Quick actions',
        target: { sel: 'section', text: 'Quick Actions' },
        body: 'Shortcuts to the DICOM viewer, the pathology tab and, for specialists, AI Diagnostic Assist. The counts show how many measurements and variants are saved. The coloured shortcut belongs to your own specialty.',
        tip: 'Run AI Guideline Concordance only opens the AI tab. It does not run anything by itself.',
      },
      {
        id: 'your-work',
        title: 'Your own work cards',
        body: 'Below the overview cards sit the forms for your role: Intake and Readiness for coordinators, your specialty form for specialists, and Case Lead Review if you lead the case. The role tours explain each one.',
      },
    ],
  },

  // 3. MDT Discussion
  {
    id: 'discussion',
    title: 'Case Discussion',
    summary: 'Read and post notes in the private case channel, with a category on every message.',
    group: 'work',
    roles: ['all'],
    entry: { section: 'registry', openCase: 'any' },
    steps: [
      {
        id: 'tab',
        title: 'Open MDT Discussion',
        target: tab('MDT Discussion'),
        click: true,
        instruction: 'Click MDT Discussion.',
        body: 'This tab is the private channel for this one case. Only people who can read the case can see it.',
      },
      {
        id: 'channel',
        title: 'The case channel',
        target: '[data-tour="discussion-panel"]',
        body: 'Notes stay with the case, so the board keeps its reasoning in one place. The header shows whether the live connection is up and how many people are active. New messages arrive without a refresh.',
      },
      {
        id: 'messages',
        title: 'Reading messages',
        target: '[role="log"]',
        body: 'Each message shows who sent it, their specialty, a category and the time. Urgent Handoff is rose, Radiology Finding is blue, Pathology Update is green and Action Item is amber. The category word is always shown too.',
        tip: 'The list follows new messages only while you are at the bottom, so scrolling up to read older notes is never interrupted.',
      },
      {
        roles: ['specialist', 'coordinator'],
        id: 'category',
        title: 'Message category',
        target: 'select[id^="msg-tag-"]',
        body: 'Pick a category before you write: General, Radiology Finding, Pathology Update, Action Item or Urgent Handoff. Use Urgent Handoff only for something the next clinician must see first.',
        fallback: 'The composer is hidden because this channel is read-only for you. Archived cases are read-only, and so are accounts without clinical access, such as the master administrator.',
      },
      {
        roles: ['specialist', 'coordinator'],
        id: 'compose',
        title: 'Write a message',
        target: 'input[id^="msg-input-"]',
        body: 'Type a short clinical update. Refer to the patient by MRN and initials only, never by full name.',
        fallback: 'The composer is hidden because this channel is read-only for you.',
      },
      {
        roles: ['specialist', 'coordinator'],
        id: 'send',
        title: 'Send',
        target: { sel: 'button[type="submit"]', text: 'Send' },
        body: 'Send posts the message to everyone who can read this case. It stays greyed out until you type something. You cannot edit a message after sending, so read it first, then press Send yourself.',
        fallback: 'Send is hidden because this channel is read-only for you.',
      },
    ],
  },

  // 4. Pathology and genomics (read)
  {
    id: 'pathology-read',
    title: 'Pathology and Genomics',
    summary: 'Read the histology, IHC results, NGS variants and trial matches for a case.',
    group: 'work',
    roles: ['all'],
    entry: { section: 'registry', openCase: 'any' },
    steps: [
      {
        id: 'tab',
        title: 'Open Pathology & Genomics',
        target: tab('Pathology & Genomics'),
        click: true,
        instruction: 'Click Pathology & Genomics.',
        body: 'This tab holds the specimen, the IHC results and the molecular report for the case.',
      },
      {
        id: 'histology',
        title: 'Specimen and histology',
        target: { sel: 'section', text: 'Surgical & Molecular Histopathology' },
        body: 'The specimen ID, biopsy date and site, the grade, the histologic classification and the surgical margin status. The pathologist interpretation sits underneath.',
      },
      {
        id: 'ihc',
        title: 'IHC staining matrix',
        target: '[data-tour="pathology-ihc"]',
        body: 'Each immunohistochemistry marker with its result or score and what it means clinically. If it says no IHC markers are recorded, the pathologist has not entered them yet.',
      },
      {
        id: 'ngs',
        title: 'NGS variants',
        target: { sel: 'section', text: 'Molecular Genomics & Actionable Alterations' },
        body: 'The assay, tumour mutational burden, MSI status and PD-L1 score are at the top. The table lists each variant with its VAF %, its AMP/ASCO tier and the targeted therapy. Tier I-A is green and Tier I-B is blue. Both count as Tier I Biomarker Matches in the Case Registry.',
      },
      {
        id: 'trials',
        title: 'Matched clinical trials',
        target: '[data-tour="pathology-trials"]',
        body: 'Trials matched to the biomarker profile, each with its NCT ID, phase, title and match criteria. Eligible shows in green. Screen Required and Ineligible show in amber. A match is a prompt to screen the patient, not an enrolment.',
      },
      {
        id: 'who-edits',
        title: 'Who can change this tab',
        body: 'Only Molecular Pathology specialists edit this tab, and only while the case is open. Everyone else reads it. Molecular pathologists can follow the Pathology editing tour.',
      },
    ],
  },

  // 5. DICOM viewer (read)
  {
    id: 'dicom-viewer',
    title: 'DICOM Imaging Viewer',
    summary: 'Look around the DICOM viewer: tools, window presets, slices, readouts and saved measurements.',
    group: 'work',
    roles: ['all'],
    entry: { section: 'registry', openCase: 'any' },
    steps: [
      {
        id: 'tab',
        title: 'Open DICOM Imaging Studio',
        target: tab('DICOM Imaging Studio'),
        click: true,
        instruction: 'Click DICOM Imaging Studio.',
        body: 'This tab holds the imaging viewer. If a radiologist has uploaded the patient study you see it. Otherwise you see a synthetic demonstration series, and the screen says so.',
      },
      {
        id: 'toolbar',
        title: 'Tools and view buttons',
        target: '[data-tour="dicom-toolbar"]',
        body: 'Probe reads the value under the pointer (HU on CT). Window/Level changes brightness and contrast when you drag. RECIST Ruler measures a lesion and is shown to radiologists only. Zoom, Invert, Cine Loop, Compare Prior and Reset change only how you see the image.',
        tip: 'Compare Prior works on the demonstration series only. Cine Loop cannot start while a measurement is waiting to be saved or discarded.',
      },
      {
        id: 'presets',
        title: 'Window presets',
        target: '[data-tour="dicom-presets"]',
        body: 'One click sets a window and level: Lung, Soft Tissue, Bone, Brain, Liver or Mediastinum. The readout on the right shows the current window width (WW), level (WL) and zoom.',
      },
      {
        id: 'viewport',
        title: 'The image and its readouts',
        target: '[data-tour="dicom-viewport"]',
        body: 'The corners show the patient ID, the study and series, the modality and the image number. The bottom line shows the slice position, the pixel spacing and the value under the pointer. A notice appears if the series is synthetic or has no pixel spacing, because lengths then show in pixels. The mouse wheel moves between slices.',
      },
      {
        id: 'slider',
        title: 'Slice slider',
        target: '#dicom-slice-slider',
        body: 'Drag to move through the slices. The label beside it shows the slice number out of the total.',
      },
      {
        id: 'tags',
        title: 'DICOM Tags',
        target: { sel: 'button', text: 'DICOM Tags' },
        body: 'DICOM Tags opens the header of the current slice beside the image: tag number, name and value. It is read-only and helps you check the series.',
      },
      {
        id: 'recist',
        title: 'RECIST 1.1 target response',
        target: '[data-tour="dicom-recist"]',
        body: 'Compares the current sum of the target lesions with the baseline sum set at registration, and shows the change as a percentage with a response code. It summarises saved measurements. Nadir is not tracked.',
      },
      {
        id: 'saved',
        title: 'Saved lesion measurements',
        target: '[data-tour="dicom-saved"]',
        body: 'Every saved measurement with its label, length in mm, slice, type and author. Click one to jump to its slice. Only a radiologist can add or delete measurements, and only on open cases.',
      },
    ],
  },

  // 6. AI Diagnostic Assist
  {
    id: 'ai-assist',
    title: 'AI Decision Support',
    summary: 'Use AI Diagnostic Assist: guideline synthesis, draft minutes and the case copilot, always as decision support.',
    group: 'work',
    roles: ['specialist'],
    entry: { section: 'registry', openCase: 'any' },
    steps: [
      {
        id: 'tab',
        title: 'Open AI Diagnostic Assist',
        target: tab('AI Diagnostic Assist'),
        click: true,
        instruction: 'Click AI Diagnostic Assist.',
        body: 'This tab holds AI decision support for the case. Everything on it is a draft for you to check.',
        fallback: 'AI Diagnostic Assist is shown to approved specialists only. Coordinators and the master administrator do not see it.',
      },
      {
        id: 'header',
        title: 'What this tab does',
        target: '[data-tour="ai-header"]',
        body: 'It reads the staging, biomarkers, RECIST measurements and case discussion, and sets out guideline-aligned options. The page states that clinician verification is required. AI never commits a decision.',
      },
      {
        id: 'synthesis',
        title: 'Run Guideline Synthesis',
        target: { sel: 'button', text: 'Run Guideline Synthesis' },
        body: 'Asks the AI for a structured summary: a staging check, how the case sits against guidelines, ranked treatment pathways with an evidence level, biomarker insights, gaps to verify and trial considerations. It takes a few seconds. Press it yourself when you want one.',
        warn: 'The summary is a draft. Check every line against the clinical record before you use it.',
      },
      {
        id: 'minutes',
        title: 'Draft Consensus Minutes',
        target: { sel: 'button', text: 'Draft Consensus Minutes' },
        body: 'Asks the AI to draft the board minutes from the votes and the case channel. Every specialist sees the button, but only the case lead can use it here. The acting chair can use it in the Live Board Room. Anyone else gets a permission message.',
      },
      {
        id: 'presets',
        title: 'Preset questions',
        target: '[data-tour="ai-presets"]',
        body: 'Three ready-made questions. Pressing one only fills the question box. Nothing is sent until you press Ask.',
      },
      {
        id: 'ask-box',
        title: 'Ask a case question',
        target: '#ai-copilot-input',
        body: 'Type a question about this case, for example staging nuance, drug interactions, trial criteria or radiation fields. The copilot is limited to this case.',
      },
      {
        id: 'ask',
        title: 'Ask',
        target: { sel: 'button[type="submit"]', text: 'Ask' },
        body: 'Ask sends the question to the AI. The answer appears above the box, labelled AI Decision Support, with an amber disclaimer under it. While it works the button reads Thinking...',
      },
      {
        id: 'human',
        title: 'A person decides',
        body: 'AI never saves a plan or casts a vote for you. Every AI answer ends with: AI-generated. For decision support only. Review against the clinical record before use. The case lead and the board still write and sign off the consensus.',
      },
    ],
  },

  // 7. Case lead
  {
    id: 'case-lead',
    title: 'Leading a Case',
    summary: 'Do the case lead work: correct the stage and summary, save the consensus draft and draft AI minutes.',
    group: 'work',
    roles: ['specialist'],
    entry: { section: 'registry', openCase: 'led' },
    steps: [
      overviewTab('The case lead cards are on this tab. If it is already selected, press Next.'),
      {
        id: 'lead-card',
        title: 'Case Lead Review',
        target: card('Case Lead Review'),
        body: 'You see this card because you lead this case. It lets you correct the staging and the summary the board will read.',
        fallback: NOT_LEAD,
      },
      {
        id: 'stage',
        title: 'Tumour, nodal and metastasis stage',
        target: '[data-tour="lead-stage-fields"]',
        body: 'Tumour Stage, Nodal Stage and Metastasis Stage hold the T, N and M categories. Correct them here if the workup changes them. There is no stage-group field here. Lung boards work the stage group out from T, N and M, and on other boards you confirm it in the consensus draft.',
        fallback: NOT_LEAD,
      },
      {
        id: 'summary',
        title: 'Clinical Summary',
        target: '#role-work-summary',
        body: 'The Clinical Summary is the text the board reads first on the overview. Keep it short and use the MRN and initials only.',
        fallback: NOT_LEAD,
      },
      {
        id: 'lead-save',
        title: 'Save the stage and summary',
        target: cardSave('Case Lead Review'),
        body: 'Save Changes stores the stage and the summary for the whole board. Press it yourself when you are ready.',
        warn: 'If a colleague changed the same section first you see: This section changed. Reload the case and apply your edits again.',
        fallback: NOT_LEAD,
      },
      {
        id: 'draft',
        title: 'Consensus Draft',
        target: card('Consensus Draft'),
        body: 'This is the plan the chair will sign off. Primary Recommendation is the plan. Confirmed Stage starts from the current stage group. Clinical Rationale says why. Trial Recommendation names any trial to consider.',
        fallback: NOT_LEAD,
      },
      {
        id: 'draft-save',
        title: 'Save the consensus draft',
        target: cardSave('Consensus Draft'),
        body: 'Save Changes here saves the draft only. It does not sign anything off. Sign-off needs a saved draft with a stage, a plan and a rationale, plus votes from at least three different voting specialties. The acting chair signs off in the Live Board Room.',
        fallback: NOT_LEAD,
      },
      {
        id: 'ai-tab',
        title: 'Open AI Diagnostic Assist',
        target: tab('AI Diagnostic Assist'),
        click: true,
        instruction: 'Click AI Diagnostic Assist.',
        body: 'Draft Consensus Minutes is on the AI tab.',
      },
      {
        id: 'minutes',
        title: 'Draft Consensus Minutes',
        target: { sel: 'button', text: 'Draft Consensus Minutes' },
        body: 'As case lead you can use this button. It asks the AI to draft minutes from the votes and the case channel. The draft is labelled as AI-drafted and carries a disclaimer. Read it, then type what you accept into the consensus draft yourself.',
        warn: 'The AI draft is decision support. You decide what goes into the consensus draft.',
      },
      {
        id: 'export',
        title: 'Export EHR Report',
        body: 'After the board signs off, Export EHR Report appears in the dossier header. It is shown to the case lead, to the clinician who signed off and to the board coordinator, and it downloads a text summary. An acting chair who did not sign off exports from the Live Board Room instead.',
      },
      {
        id: 'who',
        title: 'Who can do what',
        body: 'The case lead corrects T, N and M and the summary, saves the consensus draft, drafts AI minutes and exports the report. The whole board votes in the Live Board Room, and consensus needs at least three different voting specialties. MDT Coordinators do not vote and make no clinical edits.',
      },
    ],
  },

  // 8. Specialty contributions
  contributionTour({
    id: 'contribution-med-onc',
    role: 'med-onc',
    specialty: 'Medical Oncology',
    summary: 'Fill in your Medical Oncology form: treatment intent, line of therapy, regimen and your assessment.',
    lands: 'Your form is on this tab. If it is already selected, press Next.',
    fields: 'Treatment Intent: Curative, Adjuvant, Neoadjuvant or Palliative. Line of Therapy: First line, Second line, Third line or later, Maintenance or Not applicable. Proposed Regimen is free text.',
    findingsLabel: 'Systemic Treatment Assessment',
    findings: 'Systemic Treatment Assessment is your assessment of the systemic options: what has been given, how it went and what limits further treatment. Write it in your own words.',
    recommendationLabel: 'Proposed Systemic Treatment',
    recommendation: 'Proposed Systemic Treatment is the proposal the board will weigh and vote on. Name the regimen and the intent.',
    taskChange: 'Your task on the Case Registry changes from Systemic Review Pending to Systemic Submitted.',
  }),
  contributionTour({
    id: 'contribution-surg-onc',
    role: 'surg-onc',
    specialty: 'Surgical Oncology',
    summary: 'Fill in your Surgical Oncology form: resectability, operative fitness and the proposed procedure.',
    lands: 'Your form is on this tab. If it is already selected, press Next.',
    fields: 'Resectability: Resectable, Borderline resectable, Unresectable or Not assessable. Operative Fitness: Fit for surgery, Fit after optimisation or Unfit for surgery. Proposed Procedure is free text.',
    findingsLabel: 'Resectability and Constraints',
    findings: 'Resectability and Operative Constraints says why the tumour is or is not resectable and what limits an operation, such as anatomy, fitness or earlier surgery.',
    recommendationLabel: 'Proposed Operative Approach',
    recommendation: 'Proposed Operative Approach is the operation you would propose and when, or why you would not operate.',
    taskChange: 'Your task on the Case Registry changes from Resectability Pending to Surgical Note Submitted.',
  }),
  contributionTour({
    id: 'contribution-rad-onc',
    role: 'rad-onc',
    specialty: 'Radiation Oncology',
    summary: 'Fill in your Radiation Oncology form: intent, technique, dose and planning notes.',
    lands: 'Your form is on this tab. If it is already selected, press Next.',
    fields: 'Radiotherapy Intent: Radical, Adjuvant, Neoadjuvant, Palliative or Not indicated. Technique: 3D conformal, IMRT / VMAT, SBRT, SRS, Brachytherapy or Proton. Dose and Fractionation is free text.',
    findingsLabel: 'Radiotherapy Suitability and Intent',
    findings: 'Radiotherapy Suitability and Intent says whether radiotherapy suits this patient and what it would aim to do.',
    recommendationLabel: 'Sequencing and Planning',
    recommendation: 'Sequencing and Planning Considerations says how radiotherapy fits with surgery or drug treatment and what planning limits apply, such as dose to nearby organs.',
    taskChange: 'Your task on the Case Registry changes from RT Planning Pending to RT Plan Submitted.',
  }),
  contributionTour({
    id: 'contribution-radiology',
    role: 'radiology',
    specialty: 'Diagnostic Radiology',
    summary: 'Fill in your Diagnostic Radiology form: modality, RECIST response, radiologic stage and findings.',
    lands: 'You open on the DICOM tab, but your form is on Clinical Overview. Click it to continue.',
    fields: 'Primary Imaging Modality: CT, MRI, PET-CT, Ultrasound or Mammography. RECIST Response: Baseline, Complete response, Partial response, Stable disease or Progressive disease. Radiologic Stage is free text.',
    findingsLabel: 'Imaging Findings',
    findings: 'Imaging Findings says what the imaging shows: lesion sites and sizes, nodes, and anything new since the baseline.',
    recommendationLabel: 'Radiologic Staging Advice',
    recommendation: 'Radiologic Staging Recommendation is the stage the imaging supports and any further imaging you advise.',
    taskChange: 'Your task on the Case Registry changes from Imaging Review Pending to Imaging Submitted.',
    tip: 'Measure the lesions in the DICOM viewer first, so your RECIST Response matches your saved measurements.',
  }),
  contributionTour({
    id: 'contribution-pathology',
    role: 'pathology',
    specialty: 'Molecular Pathology',
    summary: 'Fill in your Molecular Pathology form: biomarker status, trial eligibility and specimen adequacy.',
    lands: 'You open on Pathology & Genomics, but your form is on Clinical Overview. Click it to continue.',
    fields: 'Actionable Biomarker: Detected, Not detected, Pending or Insufficient tissue. Trial Eligibility: Eligible, Screen required or Not eligible. Specimen Adequacy: Adequate, Limited or Inadequate.',
    findingsLabel: 'Pathology and Molecular Findings',
    findings: 'Pathology and Molecular Findings is your reading of the specimen and the molecular result, in your own words.',
    recommendationLabel: 'Trial and Biomarker Advice',
    recommendation: 'Trial Matching and Biomarker Recommendations says which biomarkers matter for treatment and which trials to screen for.',
    taskChange: 'Your task stays at Pathology / NGS Pending until the IHC markers and NGS variants are also saved. Then it reads Biomarkers Submitted.',
    tip: 'Enter the IHC, variant and trial results themselves on the Pathology & Genomics tab. The Pathology editing tour shows how.',
  }),

  // 9. Medical oncology record
  {
    id: 'medonc-record',
    title: 'ECOG, History and Labs',
    summary: 'Update the ECOG score, treatment history and laboratory panel that every specialist reads.',
    group: 'work',
    roles: ['med-onc'],
    entry: { section: 'registry', openCase: 'editable' },
    steps: [
      overviewTab('The record card is on this tab. If it is already selected, press Next.'),
      {
        id: 'card',
        title: 'Performance and Treatment History',
        target: card('Performance and Treatment History'),
        body: 'This card is for medical oncologists. It updates the ECOG score, the treatment history and the laboratory panel that every specialist reads on the overview.',
        fallback: CLOSED_CASE,
      },
      {
        id: 'ecog',
        title: 'ECOG Performance Status',
        target: '#role-work-ecog',
        body: 'ECOG must be a whole number from 0 to 4. Anything else shows an error and nothing is saved.',
        fallback: CLOSED_CASE,
      },
      {
        id: 'treatments',
        title: 'Treatment History',
        target: '#role-work-treatments',
        body: 'Write one treatment per line as Date | Modality | Regimen | Outcome, with a vertical bar between the parts. Every line needs all four parts. These lines become the Longitudinal Treatment and Diagnostic Timeline.',
        tip: 'Example line: 2026-03-12 | Systemic | Carboplatin and pemetrexed | Partial response',
        fallback: CLOSED_CASE,
      },
      {
        id: 'labs',
        title: 'Laboratory Panel',
        target: '#role-work-labs',
        body: 'Write one result per line as Name | Value | Unit | Reference Range | Flag. The flag must be Normal, Elevated, Critical or Low. These lines become the Baseline Laboratory and Organ Function card, where each flag shows in words and colour.',
        fallback: CLOSED_CASE,
      },
      {
        id: 'save',
        title: 'Save Changes',
        target: cardSave('Performance and Treatment History'),
        body: 'Save Changes stores ECOG, the treatment history and the laboratory panel for the whole board. Press it yourself when you are ready.',
        warn: 'Saving replaces the whole treatment history and the whole laboratory panel with the lines in the two boxes. Keep every line you still want.',
        fallback: CLOSED_CASE,
      },
      {
        id: 'result',
        title: 'Where it appears',
        target: { sel: 'section', text: 'Longitudinal Treatment' },
        body: 'After you save, the timeline card shows your treatment lines. The laboratory card is in the column beside it.',
      },
    ],
  },

  // 10. Radiology measurement
  {
    id: 'radiology-measure',
    title: 'Measuring and Uploading Imaging',
    summary: 'Upload a study, measure a lesion with the RECIST ruler and save or remove measurements.',
    group: 'work',
    roles: ['radiology'],
    entry: { section: 'registry', openCase: 'editable' },
    steps: [
      {
        id: 'tab',
        title: 'Open DICOM Imaging Studio',
        target: tab('DICOM Imaging Studio'),
        click: true,
        instruction: 'Click DICOM Imaging Studio.',
        body: 'The viewer and the measurement tools are on this tab. If it is already selected, press Next.',
      },
      {
        id: 'upload',
        title: 'Upload .DCM Files',
        target: { sel: 'button', text: 'Upload .DCM Files' },
        body: 'Adds the patient study. Choose one or more DICOM files and wait while the slices load, because large studies take a while. A notice appears if the series PatientID does not match this MRN. If the case holds more than one series, a Stored series list appears beside the button. Any radiologist who can read the case can upload, including one on a referred board.',
        warn: 'A tour never uploads anything. Upload only studies that belong to this case.',
        fallback: 'Upload .DCM Files is shown to radiologists on open cases. This case is archived or has a signed consensus, so imaging is read-only.',
      },
      {
        id: 'ai-slice',
        title: 'AI Slice Assist',
        target: { sel: 'button', text: 'AI Slice Assist' },
        body: 'Sends the slice on screen to the AI, which returns an observation labelled AI Radiological Decision-Support Observation, with a disclaimer. It is a second look only. It does not measure anything and nothing is saved.',
        fallback: 'AI Slice Assist is shown to radiologists only.',
      },
      {
        id: 'ruler',
        title: 'RECIST Ruler',
        target: { sel: 'button', text: 'RECIST Ruler' },
        body: 'Select RECIST Ruler, then drag across the lesion on the image along its longest diameter. Other roles can probe and set the window, but cannot measure.',
        fallback: 'RECIST Ruler is shown to radiologists on open cases. This case is archived or has a signed consensus.',
      },
      {
        id: 'draw',
        title: 'Drawing a measurement',
        target: '[data-tour="dicom-viewport"]',
        body: 'Find the right slice first, because the mouse wheel moves between slices. Only a real uploaded study with pixel spacing can be saved. The demonstration series cannot be saved, and a series with no pixel spacing shows lengths in pixels.',
      },
      {
        id: 'save-form',
        title: 'Save Calibrated Measurement',
        body: 'After you drag, a card called Save Calibrated Measurement appears beside the image. Give the lesion a Lesion Label, then choose a Classification: Target (RECIST), Non-Target, New Lesion or ROI Note. Discard throws the line away. Save to Chart stores it in the patient chart. Press Save to Chart yourself when you are sure.',
        warn: 'Save to Chart writes to the patient chart for the whole board. It stays disabled while the series is synthetic or uncalibrated.',
      },
      {
        id: 'saved',
        title: 'Saved Lesion Measurements',
        target: '[data-tour="dicom-saved"]',
        body: 'Lists every measurement with its length, slice, type and author. Click one to jump to its slice. The bin icon on a line removes your own measurement from the chart. It shows only on measurements you made, and there is no undo. The RECIST 1.1 Target Response card updates from this list.',
      },
      {
        id: 'delete-series',
        title: 'Delete Stored Series',
        target: { sel: 'button', text: 'Delete Stored Series' },
        body: 'Permanently removes every stored DICOM file for this case, for every clinician. Saved measurements stay. A confirmation dialog opens first. Only a radiologist on the case owning board can use it, so a radiologist from a referred board can upload but not delete.',
        warn: 'Deleted imaging cannot be recovered. A tour never presses this button.',
        fallback: 'Delete Stored Series appears only when this case has stored imaging and you are a radiologist on the owning board. A referred-board radiologist can upload but cannot delete.',
      },
    ],
  },

  // 11. Pathology editing
  {
    id: 'pathology-edit',
    title: 'Entering Pathology Results',
    summary: 'Enter the specimen details, IHC markers, NGS variants and trial matches for a case.',
    group: 'work',
    roles: ['pathology'],
    entry: { section: 'registry', openCase: 'editable' },
    steps: [
      {
        id: 'tab',
        title: 'Open Pathology & Genomics',
        target: tab('Pathology & Genomics'),
        click: true,
        instruction: 'Click Pathology & Genomics.',
        body: 'The results form is under the pathology panels on this tab. If it is already selected, press Next.',
      },
      {
        id: 'card',
        title: 'Pathology and Molecular Results',
        target: card('Pathology and Molecular Results'),
        body: 'This card is for molecular pathologists. It holds the specimen details, the assay, the IHC markers, the NGS variants and the trial matches that everyone reads in the panels above.',
        fallback: CLOSED_CASE,
      },
      {
        id: 'specimen',
        title: 'Specimen and assay fields',
        target: '[data-tour="work-pathology-fields"]',
        body: 'Specimen ID, Biopsy Date, Biopsy Site, Histology, Grade, Margins and Pathologist Note describe the specimen. Assay Name, Tumour Mutational Burden, Microsatellite Status and PD-L1 Score describe the molecular result. Tumour Mutational Burden must be a number of zero or more, in mutations per Mb.',
        fallback: CLOSED_CASE,
      },
      {
        id: 'ihc',
        title: 'IHC Markers',
        target: { sel: 'fieldset', text: 'IHC Markers' },
        body: 'Each row has a Marker, a Result and an optional Interpretation. Add Row adds a line and Remove Row takes one out. Nothing changes on the case until you save.',
        fallback: CLOSED_CASE,
      },
      {
        id: 'variants',
        title: 'NGS Variants',
        target: { sel: 'fieldset', text: 'NGS Variants' },
        body: 'Each variant has a Gene, a Variant, the VAF (%), a Tier and an optional Actionable Therapy. Tier is Tier I-A, Tier I-B, Tier II-C or Tier III. Tier I-A and Tier I-B variants are counted as Tier I Biomarker Matches in the Case Registry.',
        fallback: CLOSED_CASE,
      },
      {
        id: 'trials',
        title: 'Trial Matches',
        target: { sel: 'fieldset', text: 'Trial Matches' },
        body: 'Each trial has an NCT ID, a Trial Title, a Phase, an Eligibility (Eligible, Screen Required or Ineligible) and the Biomarker Match that explains the match.',
        fallback: CLOSED_CASE,
      },
      {
        id: 'save',
        title: 'Save Changes',
        target: cardSave('Pathology and Molecular Results'),
        body: 'Save Changes stores the whole card at once and replaces the IHC, variant and trial lists with the rows shown. A removed row is only gone after you save. Press it yourself when the results are complete.',
        tip: 'Your task changes from Pathology / NGS Pending to Biomarkers Submitted once the IHC markers, the variants and your specialty form are all saved.',
        fallback: CLOSED_CASE,
      },
      {
        id: 'check',
        title: 'Check the read-only view',
        target: { sel: 'section', text: 'Molecular Genomics & Actionable Alterations' },
        body: 'After you save, the panels above show your results the way colleagues read them. Check the tiers and the trial eligibility there.',
      },
    ],
  },

  // 12. New case (coordinator)
  {
    id: 'new-case',
    title: 'Registering a New Case',
    summary: 'Walk through the New Patient Case form without saving: identity, board, lead, staging and summary.',
    group: 'work',
    roles: ['coordinator'],
    entry: { section: 'registry' },
    steps: [
      {
        id: 'open',
        title: 'New Patient Case',
        target: 'button[aria-label="New Patient Case"]',
        click: true,
        instruction: 'Click New Patient Case.',
        body: 'This button opens the registration dialog. It is on the top bar of every screen for MDT Coordinators.',
        fallback: 'New Patient Case is shown to MDT Coordinators whose account is ready for clinical use.',
      },
      {
        id: 'dialog',
        title: 'The registration dialog',
        target: '#new-case-title',
        body: 'Fields marked with an asterisk are required. Nothing is saved until you press Register Patient Case. Everything you type is cleared when you close the dialog.',
      },
      {
        id: 'identity',
        title: 'MRN, initials and age',
        target: '[data-tour="newcase-identity"]',
        body: 'De-Identified MRN is the record number the board uses, for example ONC-2026-4290. Initials are letters only, for example J.M. Age is a whole number from 1 to 120.',
        warn: 'Use the MRN and initials only. A full name is rejected and must never be typed anywhere on a case.',
      },
      {
        id: 'board-row',
        title: 'Sex, board and urgency',
        target: '[data-tour="newcase-board-row"]',
        body: 'Organ Tumour Board decides which board owns the case and who can read it. Only boards you belong to are listed. Urgency is Urgent, Priority or Routine. Choose the board before the case lead, because changing the board clears the lead.',
      },
      {
        id: 'lead',
        title: 'Case Lead',
        target: '#case-lead',
        body: 'Case Lead lists the approved specialists on the board you chose. The lead drafts the consensus. You can change the lead later in Intake and Readiness.',
      },
      {
        id: 'diagnosis',
        title: 'Diagnosis and histology',
        target: '#intake-diagnosis',
        body: 'Primary Oncology Diagnosis is a short diagnosis line and is required. Histology and Pathologic Subtype below it is optional. If you leave it empty the case reads: Histology pending final pathology report.',
      },
      {
        id: 'staging',
        title: 'Staging, ECOG and baseline',
        target: '[data-tour="newcase-staging"]',
        body: 'T Stage, N Stage and M Stage are required, for example T2b, N1, M0. ECOG is a score from 0 to 4. Baseline (mm) is the sum of the target lesions, above 0 and up to 2000, and later RECIST measurements are compared with it. On lung boards the AJCC group is worked out for you as an estimate. On other boards you can type it or leave it empty.',
        warn: 'No screen edits the baseline sum after registration, so check it before you register.',
      },
      {
        id: 'summary',
        title: 'Presentation and board question',
        target: '#intake-summary',
        body: 'Clinical Presentation and Tumour Board Question is what the board reads first. Give the presentation, the workup so far and the question you want answered. Use the MRN and initials only.',
      },
      {
        id: 'register',
        title: 'Register Patient Case',
        target: { sel: 'button[type="submit"]', text: 'Register Patient Case' },
        body: 'Creates the case at status Intake, adds it to the registry for everyone on the board and shows a confirmation. If something is missing, a red message names it and nothing is saved. Press it yourself when the details are right.',
        warn: 'Registering creates a real record. Never type a real patient name.',
      },
      {
        id: 'close',
        title: 'Close the dialog',
        target: 'button[aria-label="Close new case modal"]',
        click: true,
        instruction: 'Click the X to close the dialog without registering.',
        body: 'You have seen every part of the form. Close the dialog to finish. Nothing was saved and the form is cleared.',
      },
    ],
  },

  // 13. Intake readiness (coordinator)
  {
    id: 'intake-readiness',
    title: 'Getting a Case Ready',
    summary: 'Prepare a case for the board: status words, lead, urgency, referrals, archive and restore.',
    group: 'work',
    roles: ['coordinator'],
    entry: { section: 'registry' },
    steps: [
      {
        id: 'status',
        title: 'Status words and Archived',
        target: '#status-filter',
        body: 'Intake: registered and still being prepared. Scheduled: on a tumour board agenda. In Review: being discussed in a live session. Consensus Reached: signed off. Choose Archived to list archived cases. Each row then has a Restore Case button for coordinators of that board and the master administrator.',
      },
      {
        id: 'task',
        title: 'Your task words',
        target: '[data-tour="registry-row-action"]',
        body: 'Under Status & Role Task you see your own task. Intake & Lead Needed means the case has no lead yet. Intake Review Needed means it has a lead and still needs your check. Ready for Board means preparation is done. This button reads Manage Intake while the case is at Intake, and Manage Case after that.',
        fallback: 'No case matches the current filters, so there is no row to show. Press Reset Filters in the table.',
      },
      {
        id: 'open',
        title: 'Open a case',
        target: 'button[aria-label^="Open Dossier"]',
        click: true,
        instruction: 'Click a case to open its dossier.',
        body: 'Open a case that is still at Intake to see the Intake and Readiness card.',
        fallback: 'No case is listed. Register one with New Patient Case, or clear the filters.',
      },
      {
        id: 'card',
        title: 'Intake and Readiness',
        target: card('Intake and Readiness'),
        body: 'This is where you get a case ready. The first line shows the status and whether IHC and variants are in. Below are the lead, the urgency and the referral boards. Saving changes the case for the whole board.',
        fallback: 'Intake and Readiness is shown to the coordinator of the case board, on open cases. This case is archived, signed off, or on a board you do not manage.',
      },
      {
        id: 'lead',
        title: 'Case Lead',
        target: '#role-work-lead',
        body: 'Case Lead is the specialist who will draft the consensus. Pick one of the approved specialists on this board. A case with no lead shows Intake & Lead Needed in the registry. You change a lead later with this same field.',
        fallback: 'Intake and Readiness is shown to the coordinator of the case board, on open cases.',
      },
      {
        id: 'urgency',
        title: 'Urgency',
        target: '#role-work-urgency',
        body: 'Urgency is Routine, Priority or Urgent. Urgent cases without a signed consensus are counted under Urgent Review Cases in the registry.',
        fallback: 'Intake and Readiness is shown to the coordinator of the case board, on open cases.',
      },
      {
        id: 'referral',
        title: 'Refer to Organ Boards',
        target: { sel: 'fieldset', text: 'Refer to Organ Boards' },
        body: 'Tick another board to refer the case to it. Clinicians on a referred board can then read the case and add their specialty contribution. Only boards you belong to are listed, so a coordinator on a single board sees an empty list.',
        fallback: 'Intake and Readiness is shown to the coordinator of the case board, on open cases.',
      },
      {
        id: 'save',
        title: 'Save Changes',
        target: cardSave('Intake and Readiness'),
        body: 'Save Changes stores the lead, the urgency and the referrals. Press it yourself when you are ready.',
        fallback: 'Intake and Readiness is shown to the coordinator of the case board, on open cases.',
      },
      {
        id: 'archive',
        title: 'Archive Case',
        target: { sel: 'button', text: 'Archive Case' },
        body: 'Archive Case takes the case out of the Case Registry. It can then no longer receive votes, annotations or edits. Nothing is deleted, and you can restore it from the Archived status filter. A confirmation dialog opens first.',
        warn: 'Archiving changes the case for everyone on the board. A tour never presses it.',
        fallback: 'Archive Case is shown to the board coordinator and the master administrator, on cases that are not archived.',
      },
      {
        id: 'reassign',
        title: 'Reassign Lead',
        body: 'Reassign Lead is a button for the master administrator only, on cases without a signed consensus. As a coordinator you change the lead with the Case Lead field in Intake and Readiness. The new lead drafts the consensus, and the change is audited.',
      },
    ],
  },
];
