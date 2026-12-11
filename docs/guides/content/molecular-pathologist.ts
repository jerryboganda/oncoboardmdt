import type { Guide } from '../types';

export default {
  id: 'molecular-pathologist',
  title: 'Molecular Pathologist',
  subtitle: 'Enter pathology and molecular results, record biomarkers and vote at the tumour board.',
  persona: 'pathology',
  highlight: ['pathology', 'case-lead'],
  audience:
    'Molecular pathologists who enter pathology, IHC, NGS and trial results and vote at a tumour board. Read the chapters in order before your first board. After that, keep the cheat sheet close.',
  landing:
    'Case Registry. If your account is marked "Eligible to chair a meeting", you land on Board Schedule instead. When you open a case, you start on the Pathology & Genomics tab.',
  can: [
    'Open the cases of your own organ boards and of boards a case is referred to.',
    'Edit "Pathology and Molecular Results": specimen, histology, grade, margins, assay, Tumour Mutational Burden, Microsatellite Status and PD-L1 Score. Only Molecular Pathology can do this.',
    'Add IHC markers, NGS variants and trial matches with "Add Row".',
    'Save your Molecular Pathology contribution: Actionable Biomarker, Trial Eligibility, Specimen Adequacy, your findings and your recommendations.',
    'View the DICOM images and the saved measurements.',
    'Post notes in MDT Discussion. Click "Run Guideline Synthesis" and ask the case Q&A copilot in AI Diagnostic Assist. Both are decision support only.',
    'Cast your specialty vote on the active case when a session is Live.',
    'If you are the case lead: edit Tumour Stage, Nodal Stage, Metastasis Stage and Clinical Summary, save the Consensus Draft, draft AI minutes and export the report.',
    'Read Clinical Analytics for your boards.',
  ],
  cannot: [
    'Register cases, schedule board sessions, press "Go Live", approve accounts or give access. Ask your MDT Coordinator.',
    'Edit ECOG, treatment history or labs. Medical Oncology does this.',
    'Upload DICOM files, use the RECIST Ruler or run AI Slice Assist. Diagnostic Radiology does this.',
    'Sign off consensus, unless you are the Acting Chair of that meeting.',
    'Change the case lead, the urgency or the referred boards. Your coordinator does this.',
    'Edit a case that is archived or has a signed consensus. Both are read-only.',
    'See cases from a board you do not belong to, unless the case is referred to your board.',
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
      title: 'Your results to hand',
      text: 'Have the specimen ID, biopsy date, histology, assay name and variants ready. Tumour Mutational Burden must be a number of 0 or more (mutations per Mb).',
    },
    {
      title: 'De-identified data only',
      text: 'Cases show an MRN and initials only. Never type a full patient name into any field, including the Pathologist Note.',
    },
    {
      title: 'AI is support, not a decision',
      text: 'Every AI result is labelled and ends with a disclaimer. Check it against the record. You make the decision.',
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
        'A case opens on the Pathology & Genomics tab. Your Molecular Pathology form is under "Clinical Overview". Click that tab yourself.',
        'The registry lists only cases from your own boards and boards a case is referred to. A case from another board does not appear. Ask your coordinator.',
      ],
    },
    {
      id: 'pathology',
      title: 'Read and enter pathology results',
      intro:
        'Read what is on file, then enter the specimen, IHC, NGS and trial results. Only Molecular Pathology can edit this tab. At the end the whole board can read your results.',
      tourIds: ['pathology-read', 'pathology-edit'],
      watchOut: [
        'The form "Pathology and Molecular Results" rewrites the pathology and genomics of the case. Check every field and row before you click "Save Changes".',
        'The histology you enter here also changes the histology shown in the Case Registry.',
        'Most row cells are required. Only Interpretation and Actionable Therapy are optional. The browser will not save an empty required cell. Fill it or click "Remove Row".',
      ],
    },
    {
      id: 'your-input',
      title: 'Save your biomarker contribution',
      intro:
        'Summarise your biomarker, trial and specimen view in the Molecular Pathology form. It is separate from the detailed results form. Everyone on the case can read it under Specialty Contributions.',
      tourIds: ['contribution-pathology'],
      watchOut: [
        'The form is in Clinical Overview, not on the Pathology tab.',
        'The task "Pathology / NGS Pending" clears only when IHC rows, NGS variants and this form all exist. Saving one of them is not enough.',
        'Each form saves on its own. Click "Save Changes". The toast "Case work saved" confirms it.',
      ],
    },
    {
      id: 'imaging',
      title: 'Look at the images',
      intro:
        'Compare your result with the imaging. You can view, scroll and compare. Only Diagnostic Radiology uploads and measures.',
      tourIds: ['dicom-viewer'],
      watchOut: [
        'An amber note "Synthetic demonstration series" means no real study is stored yet. Do not use that series for a clinical decision.',
      ],
    },
    {
      id: 'case-lead',
      title: 'When you are the case lead',
      intro:
        'Your coordinator names one specialist as case lead for each case. Any approved specialist on the board can be named. The lead checks the stage and summary and writes the Consensus Draft. The Acting Chair then signs it off. Skip this chapter if you do not lead a case.',
      tourIds: ['case-lead'],
      watchOut: [
        'Your task label does not say "Case Lead". You lead a case if the forms "Case Lead Review" and "Consensus Draft" appear in Clinical Overview. You open on the Pathology tab, so look there.',
        '"Case Lead Review" has no stage group field. You edit the three stage fields and the Clinical Summary. On lung boards the app works out the stage group from T, N and M.',
        '"Draft Consensus Minutes" in AI Diagnostic Assist only shows text. Copy what you want into "Consensus Draft" and click "Save Changes". A saved draft is not a sign-off. Only the Acting Chair signs off.',
      ],
    },
    {
      id: 'discuss',
      title: 'Discuss with the team and use AI support',
      intro:
        'Use MDT Discussion for notes and handoffs on one case. Use AI Diagnostic Assist for a second look, including "Biomarker Insights". The AI never decides.',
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
      what: 'Open Case Registry and click "My Action Queue (N)". The label "Pathology / NGS Pending" means results are missing. Click "Enter Results" to open the case.',
    },
    {
      when: 'Before the meeting',
      what: 'On Pathology & Genomics, fill "Pathology and Molecular Results". Add the IHC, NGS and trial rows with "Add Row". Click "Save Changes".',
    },
    {
      when: 'Before the meeting',
      what: 'Open Clinical Overview. Fill the Molecular Pathology form and click "Save Changes". The row changes to "Biomarkers Submitted" once IHC rows, variants and this form all exist.',
    },
    {
      when: 'Before the meeting, if you lead a case',
      what: 'Check "Case Lead Review". Write the "Consensus Draft" and save it. Look at the images in the DICOM Imaging Studio if you need them. Ask questions in MDT Discussion.',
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
      what: 'The status "Consensus Reached" locks the case. The row reads "Consensus Locked" with "View Biomarkers". The case lead can click "Export EHR Report".',
    },
  ],
  cheat: [
    { label: 'Quick Jump', text: 'Press Ctrl+K (Windows) or Cmd+K (Mac). Type an MRN, diagnosis or gene such as EGFR. Press Enter to open the result.' },
    { label: 'My Action Queue (N)', text: 'Case Registry tab that shows only the cases that need you. "All Cases (N)" shows every case.' },
    { label: 'Status and urgency words', text: 'Intake: registered. Scheduled: on a board agenda. In Review: being discussed live. Consensus Reached: signed off. Urgency is Urgent, Priority or Routine.' },
    { label: 'Pathology and Molecular Results', text: 'Pathology & Genomics tab. Specimen ID, Biopsy Date, Biopsy Site, Histology, Grade, Margins, Pathologist Note, Assay Name, then the molecular fields. Click "Save Changes".' },
    { label: 'Add Row / Remove Row', text: 'Repeating rows for IHC Markers, NGS Variants and Trial Matches.' },
    { label: 'NGS Variants', text: 'Gene, Variant, VAF (%), Tier, optional Actionable Therapy. Tiers are Tier I-A, Tier I-B, Tier II-C and Tier III.' },
    { label: 'MSI and TMB', text: 'Microsatellite Status: MSS, MSI-H or Indeterminate. Tumour Mutational Burden: a number of 0 or more.' },
    { label: 'Trial Matches', text: 'NCT ID, Trial Title, Phase, Eligibility, Biomarker Match. Eligibility here is Eligible, Screen Required or Ineligible.' },
    { label: 'Molecular Pathology form', text: 'Clinical Overview. Actionable Biomarker: Detected, Not detected, Pending, Insufficient tissue. Trial Eligibility: Eligible, Screen required, Not eligible. Specimen Adequacy: Adequate, Limited, Inadequate.' },
    { label: 'AI Diagnostic Assist', text: 'Dossier tab. "Run Guideline Synthesis" or ask the copilot. Decision support only.' },
    { label: 'Draft Consensus Minutes', text: 'Shown to every specialist. Only the case lead, or the Acting Chair in the live room, can use it.' },
    { label: 'Cast Specialty Vote', text: 'Live Board Room. Pick a Treatment Pathway Vote, add a Specialty Rationale, then click.' },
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
      problem: 'Save Changes will not work, or I see "Tumour mutational burden must be a number of zero or more (mutations per Mb)."',
      fix: 'If the browser asks you to fill in a field, a required cell in an IHC, NGS or trial row is empty. Fill it, or click "Remove Row". For the error message, type a plain number of 0 or more in Tumour Mutational Burden, with no text or units.',
    },
    {
      problem: 'I see "This section changed. Reload the case and apply your edits again."',
      fix: 'Someone saved the same section before you. Reload the case. Check what changed. Enter your edits again.',
    },
    {
      problem: 'My task still reads "Pathology / NGS Pending".',
      fix: 'The task clears only when IHC rows, NGS variants and the Molecular Pathology form are all saved. Check each one. The form is under Clinical Overview.',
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
