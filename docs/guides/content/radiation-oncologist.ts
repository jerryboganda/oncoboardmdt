import type { Guide } from '../types';

export default {
  id: 'radiation-oncologist',
  title: 'Radiation Oncologist',
  subtitle: 'Record radiotherapy intent, technique and dose, check the evidence and vote at the tumour board.',
  persona: 'rad-onc',
  highlight: ['rad-onc', 'case-lead'],
  audience:
    'Radiation oncologists who assess cases and vote at a tumour board. Read the chapters in order before your first board. After that, keep the cheat sheet close.',
  landing:
    'Case Registry. If your account is marked "Eligible to chair a meeting", you land on Board Schedule instead.',
  can: [
    'Open the cases of your own organ boards and of boards a case is referred to.',
    'Save your Radiation Oncology contribution: Radiotherapy Intent, Technique, Dose and Fractionation, your suitability assessment and your planning considerations.',
    'Read the pathology, NGS results and trial matches. View the DICOM images, scroll the slices and read the saved measurements.',
    'Read ECOG, treatment history and laboratory results in Clinical Overview.',
    'Post notes to the team in MDT Discussion.',
    'Click "Run Guideline Synthesis" and ask the case Q&A copilot in AI Diagnostic Assist. Both are decision support only.',
    'Cast your specialty vote on the active case when a session is Live.',
    'If you are the case lead: edit Tumour Stage, Nodal Stage, Metastasis Stage and Clinical Summary, save the Consensus Draft, draft AI minutes and export the report.',
    'Read Clinical Analytics for your boards.',
  ],
  cannot: [
    'Register cases, schedule board sessions or press "Go Live". Your MDT Coordinator does this.',
    'Approve accounts, change boards or give anyone access. Ask your coordinator.',
    'Edit ECOG, treatment history or labs. Medical Oncology does this.',
    'Edit pathology or genomics results. Molecular Pathology does this.',
    'Upload DICOM files, use the RECIST Ruler or run AI Slice Assist. Diagnostic Radiology does this.',
    'Sign off consensus, unless you are the Acting Chair of that meeting.',
    'Edit a case that is archived or has a signed consensus. Both are read-only.',
  ],
  before: [
    {
      title: 'An approved account',
      text: 'You need approved access and at least one organ board. If you see "Clinical access pending", ask your MDT Coordinator.',
    },
    {
      title: 'A password you chose',
      text: 'If you received a temporary password, sign in and open My Account. Change the password. Then sign in again with the new one.',
    },
    {
      title: 'De-identified data only',
      text: 'Cases show an MRN and initials only. Never type a full patient name into any field.',
    },
    {
      title: 'AI is support, not a decision',
      text: 'Every AI result is labelled and ends with a disclaimer. Check it against the record. You make the decision.',
    },
    {
      title: 'Your session',
      text: 'A session lasts 12 hours. Reloading the browser page also signs you out, so save your work first.',
    },
  ],
  chapters: [
    {
      id: 'welcome',
      title: 'Find your way around',
      intro:
        'See where the workspaces, organ boards, Quick Jump, themes and your account are. The tour takes about two minutes.',
      tourIds: ['welcome'],
      watchOut: [
        'A missing row in the sidebar is normal. You only see the rows your role can use.',
      ],
    },
    {
      id: 'find-case',
      title: 'Find and open a case',
      intro:
        'Start in the Case Registry, find the cases that need you and open the dossier. The dossier holds everything about one case.',
      tourIds: ['registry', 'dossier'],
      watchOut: [
        'The registry lists only cases from your own boards and boards a case is referred to. A case from another board does not appear. Ask your coordinator.',
      ],
    },
    {
      id: 'your-input',
      title: 'Record radiotherapy intent, technique and dose',
      intro:
        'Save your plan in the Radiation Oncology form. Everyone on the case can read it under Specialty Contributions.',
      tourIds: ['contribution-rad-onc'],
      watchOut: [
        'A field left at "Not recorded" stays empty. Choose a value for every field you can judge. If radiotherapy does not apply, choose "Not indicated" under Radiotherapy Intent.',
        '"Dose and Fractionation" is free text with a limit of 160 characters. Keep it short. Put longer notes in "Sequencing and Planning Considerations".',
        'Each form saves on its own. Click "Save Changes" in the form you edited. The toast "Case work saved" confirms it.',
      ],
    },
    {
      id: 'case-lead',
      title: 'When you are the case lead',
      intro:
        'Your coordinator names one specialist as case lead for each case. Any approved specialist on the board can be named. The lead checks the stage and summary and writes the Consensus Draft. The Acting Chair then signs it off. Skip this chapter if you do not lead a case.',
      tourIds: ['case-lead'],
      watchOut: [
        'Your task label does not say "Case Lead". Only Medical Oncology rows show that text. You lead a case if the forms "Case Lead Review" and "Consensus Draft" appear in Clinical Overview.',
        '"Case Lead Review" has no stage group field. You edit the three stage fields and the Clinical Summary. On lung boards the app works out the stage group from T, N and M.',
        '"Draft Consensus Minutes" in AI Diagnostic Assist only shows text. Copy what you want into "Consensus Draft" and click "Save Changes". A saved draft is not a sign-off. Only the Acting Chair signs off.',
      ],
    },
    {
      id: 'evidence',
      title: 'Read the pathology and imaging',
      intro:
        'Check the biomarker and imaging evidence before you plan treatment fields. You can read both. Molecular Pathology edits the first and Diagnostic Radiology owns the second.',
      tourIds: ['pathology-read', 'dicom-viewer'],
      watchOut: [
        'An amber note "Synthetic demonstration series" means no real study is stored yet. Do not use that series for a clinical decision.',
        'You can scroll, window and probe the images, but you cannot measure or upload. Ask Diagnostic Radiology for a measurement.',
      ],
    },
    {
      id: 'discuss',
      title: 'Discuss with the team and use AI support',
      intro:
        'Use MDT Discussion for notes and handoffs on one case. Use AI Diagnostic Assist for a second look. The AI never decides.',
      tourIds: ['discussion', 'ai-assist'],
      watchOut: [
        'Every AI result ends with an amber line: "AI-generated. For decision support only. Review against the clinical record before use."',
        'The copilot forgets the conversation when you leave the tab. Copy anything you need first.',
      ],
    },
    {
      id: 'live-board',
      title: 'Join the live board and vote',
      intro:
        'Check when your board meets in Board Schedule. In the Live Board Room you follow the active case and cast your vote. After sign-off the case is locked.',
      tourIds: ['schedule-read', 'live-room'],
      watchOut: [
        'You can vote only when the session is Live and your case is the active case. The text under the form says why it is locked. A second vote updates your first one.',
        'Quorum needs three different specialties, not three votes. The header shows "N/3 Specialties".',
        'If a coordinator names you Board Chair or Deputy Chair for a meeting, read the Board Chair guide. Only the Acting Chair signs off.',
      ],
    },
    {
      id: 'analytics',
      title: 'Check board activity',
      intro:
        'Clinical Analytics shows sessions, cases and turnaround for your boards. Use it to see workload. You can read it but not export it.',
      tourIds: ['analytics'],
      watchOut: [
        '"Export CSV" is not shown to specialists. Ask your coordinator for an export.',
        'The caption "within 72h clinical SLA" is fixed text. It does not change if your administrator set another target.',
        'An amber note appears when some months mix sample figures with live records. Read it before you quote a number.',
      ],
    },
    {
      id: 'account',
      title: 'Look after your account',
      intro:
        'Check who is signed in, change your password and sign out. Always sign out on a shared computer.',
      tourIds: ['account'],
      watchOut: [
        'Eight wrong passwords lock your account for 15 minutes.',
        'Changing your password ends your other sessions. After you change a temporary password, the app signs you out. Sign in again with the new password.',
      ],
    },
  ],
  week: [
    {
      when: 'Early in the week',
      what: 'Open Case Registry and click "My Action Queue (N)". The label "RT Planning Pending" means you have not saved your contribution yet. Click "Assess RT Intent" to open the case.',
    },
    {
      when: 'Before the meeting',
      what: 'Read Pathology & Genomics and scroll the DICOM Imaging Studio. Read ECOG, treatment history and labs in Clinical Overview.',
    },
    {
      when: 'Before the meeting',
      what: 'Fill the Radiation Oncology form in Clinical Overview and click "Save Changes". The label changes to "RT Plan Submitted". Ask questions in MDT Discussion.',
    },
    {
      when: 'Before the meeting, if you lead a case',
      what: 'Check "Case Lead Review". Write the "Consensus Draft" and save it.',
    },
    {
      when: 'Meeting time',
      what: 'Open the Live Board Room when the sidebar shows "Live". Follow the active case. Choose your Treatment Pathway Vote, write a short Specialty Rationale and click "Cast Specialty Vote".',
    },
    {
      when: 'Meeting time',
      what: 'Watch the header "N/3 Specialties". When it shows "Quorum Met", the Acting Chair can sign off. Sign-off is not your step unless you hold that role.',
    },
    {
      when: 'After the meeting',
      what: 'Open the case. The status "Consensus Reached" means the plan is signed and the case is read-only. Read the follow-up actions in Clinical Overview. The case lead can click "Export EHR Report".',
    },
  ],
  cheat: [
    { label: 'Quick Jump', text: 'Press Ctrl+K (Windows) or Cmd+K (Mac). Type an MRN, diagnosis or gene. Press Enter to open the result.' },
    { label: 'Guided Tour', text: 'Sidebar button. Replays the welcome tour or starts a tour for your role.' },
    { label: 'My Action Queue (N)', text: 'Case Registry tab that shows only the cases that need you. "All Cases (N)" shows every case.' },
    { label: 'Case status words', text: 'Intake: registered. Scheduled: on a board agenda. In Review: being discussed live. Consensus Reached: signed off.' },
    { label: 'Urgency words', text: 'Urgent, Priority, Routine. The coordinator sets them.' },
    { label: 'Radiotherapy Intent', text: 'Radical, Adjuvant, Neoadjuvant, Palliative, Not indicated.' },
    { label: 'Technique', text: '3D conformal, IMRT / VMAT, SBRT, SRS, Brachytherapy, Proton.' },
    { label: 'Dose and Fractionation', text: 'Free text, up to 160 characters. Two longer text boxes follow: "Radiotherapy Suitability and Intent" and "Sequencing and Planning Considerations".' },
    { label: 'AI Diagnostic Assist', text: 'Dossier tab. "Run Guideline Synthesis" or ask the copilot. Decision support only.' },
    { label: 'Draft Consensus Minutes', text: 'Shown to every specialist. Only the case lead, or the Acting Chair in the live room, can use it.' },
    { label: 'Cast Specialty Vote', text: 'Live Board Room. Pick a Treatment Pathway Vote, add a Specialty Rationale, then click.' },
    { label: 'N/3 Specialties', text: 'Quorum is votes from three different specialties.' },
    { label: 'Export EHR Report', text: 'Dossier banner, after consensus is signed. Shown to the case lead, the board coordinator and the signer.' },
    { label: 'Sign Out', text: 'Click your name at the bottom of the sidebar, then "Sign Out".' },
  ],
  trouble: [
    {
      problem: 'I see "Clinical access pending".',
      fix: 'Your account is not approved yet, or it has no board. Click "Open Account" to check. Ask your MDT Coordinator or administrator. No email is sent when you are approved, so ask them directly. After approval, sign in again.',
    },
    {
      problem: 'I cannot sign in. The app says too many failed attempts.',
      fix: 'Eight wrong passwords lock the account for 15 minutes. Wait, or ask your coordinator or administrator to unlock it.',
    },
    {
      problem: 'The case has no forms and I cannot save.',
      fix: 'The case is archived or the consensus is signed. It is read-only. Read the ratified plan in Clinical Overview. Ask your coordinator if something must change.',
    },
    {
      problem: 'A button or form is missing.',
      fix: 'Buttons follow your role. "Case Lead Review" shows only if you lead the case. The RECIST Ruler and "Upload .DCM Files" are for Diagnostic Radiology only. This is normal, not a fault.',
    },
    {
      problem: 'I see "This section changed. Reload the case and apply your edits again."',
      fix: 'Someone saved the same section before you. Reload the case. Check what changed. Enter your edits again.',
    },
    {
      problem: 'The vote form is locked in the Live Board Room.',
      fix: 'You can vote only when the session is Live and your case is the active case. Ask the coordinator or the Acting Chair to open your case. Voting closes after sign-off.',
    },
    {
      problem: 'I see "Session expired".',
      fix: 'Sessions last 12 hours and a page reload also ends one. Sign in again. Saved work is unaffected.',
    },
    {
      problem: 'AI does not answer and a red message appears.',
      fix: 'The AI service may be off or busy. Carry on without it. Your clinical work does not depend on it. Tell your administrator.',
    },
  ],
  alsoRead: ['getting-started', 'board-chair'],
} satisfies Guide;
