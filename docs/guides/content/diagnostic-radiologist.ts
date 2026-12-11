import type { Guide } from '../types';

export default {
  id: 'diagnostic-radiologist',
  title: 'Diagnostic Radiologist',
  subtitle: 'Upload and measure imaging, present it to the board and vote at the tumour board.',
  persona: 'radiology',
  highlight: ['radiology', 'presenter', 'case-lead'],
  audience:
    'Diagnostic radiologists who prepare imaging for a tumour board. Read the chapters in order before your first board. Read "Present imaging in the live room" before your first time as presenter.',
  landing:
    'Case Registry. If your account is marked "Eligible to chair a meeting", you land on Board Schedule instead. When you open a case, you start on the DICOM Imaging Studio tab.',
  can: [
    'Open the cases of your own organ boards and of boards a case is referred to.',
    'Upload .dcm files with "Upload .DCM Files". This includes cases that are referred to your board.',
    'Measure lesions with the RECIST Ruler, keep them with "Save to Chart" and delete your own measurements.',
    'Click "AI Slice Assist" on the slice you are viewing. It is decision support only.',
    'Use "Delete Stored Series" on cases of your own board. It removes every stored file for the case.',
    'Save your Diagnostic Radiology contribution: Primary Imaging Modality, RECIST Response, Radiologic Stage, your findings and your staging recommendation.',
    'Be named Radiology Presenter for an agenda case and click "Sync Slice to Board" in a Live session.',
    'Read the pathology and NGS results, post in MDT Discussion, use AI Diagnostic Assist and cast your specialty vote on the active case.',
    'If you are the case lead: edit Tumour Stage, Nodal Stage, Metastasis Stage and Clinical Summary, save the Consensus Draft, draft AI minutes and export the report.',
  ],
  cannot: [
    'Register cases, schedule sessions, press "Go Live", approve accounts or give access. Ask your MDT Coordinator.',
    'Name or change the Radiology Presenter. The coordinator does this with "Update Presenter".',
    'Edit ECOG, treatment history, labs, pathology or genomics. Other specialties do this.',
    'Delete a measurement drawn by another radiologist. You can delete only your own.',
    'Use "Delete Stored Series" from a referred board. Only a radiologist on the board that owns the case can. You can still upload.',
    'Sign off consensus, unless you are the Acting Chair of that meeting.',
    'Upload, measure or delete on a case that is archived or has a signed consensus. Both are read-only.',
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
      title: 'Files the viewer can read',
      text: 'Use DICOM Part 10 files that are uncompressed, single-frame and greyscale. Each file can be up to 10 MB. Each case can hold up to 256 MB.',
    },
    {
      title: 'De-identified data only',
      text: 'Cases show an MRN and initials only. The viewer shows uploaded patient names as initials. Never type a full patient name into any field.',
    },
    {
      title: 'AI is support, not a decision',
      text: 'Every AI result is labelled and ends with a disclaimer. Check it against the images. You make the decision.',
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
        'A case opens on the DICOM Imaging Studio tab. Your contribution form is under "Clinical Overview". Click that tab yourself.',
        'The registry lists only cases from your own boards and boards a case is referred to. A case from another board does not appear. Ask your coordinator.',
      ],
    },
    {
      id: 'imaging',
      title: 'Load and measure the study',
      intro:
        'Look at the study and measure the target lesions. Only radiologists can upload and measure. At the end, your measurements are saved on the case.',
      tourIds: ['dicom-viewer', 'radiology-measure'],
      watchOut: [
        'An amber note "Synthetic demonstration series" means no real study is stored. You cannot save a measurement on it. Upload the patient study first.',
        'If a warning says the series PatientID does not match the case MRN, stop. Confirm you are in the right case before you continue.',
        '"Delete Stored Series" removes every stored file for everyone and cannot be undone. The confirm button does not look like a warning. Saved measurements stay.',
      ],
    },
    {
      id: 'your-input',
      title: 'Save your imaging contribution',
      intro:
        'Summarise your imaging view in the Diagnostic Radiology form. It is separate from the measurements. Saving it clears your task in the Case Registry.',
      tourIds: ['contribution-radiology'],
      watchOut: [
        'The form is in Clinical Overview, not on the DICOM tab. The task "Imaging Review Pending" stays until you save it.',
        '"RECIST Response" is chosen by hand. The app does not fill it in from your measurements. Check it against the RECIST 1.1 Target Response panel.',
        'Each form saves on its own. Click "Save Changes". The toast "Case work saved" confirms it.',
      ],
    },
    {
      id: 'presenter',
      title: 'Present imaging in the live room',
      intro:
        'Your coordinator can name you Radiology Presenter for a case on the agenda. In the Live Board Room you then show the slice and window to everyone else.',
      tourIds: ['presenter'],
      watchOut: [
        'You can sync only when the session is Live, the case is the active case and you are the named presenter for it. The server ignores anyone else.',
        '"Sync Slice to Board" does not appear in the Patient Dossier. Use the DICOM view inside the Live Board Room.',
        'Attendees follow you only while "Follow Presenter Slice Sync" is ticked on their screen.',
      ],
    },
    {
      id: 'case-lead',
      title: 'When you are the case lead',
      intro:
        'Your coordinator names one specialist as case lead for each case. Any approved specialist on the board can be named. The lead checks the stage and summary and writes the Consensus Draft. The Acting Chair then signs it off. Skip this chapter if you do not lead a case.',
      tourIds: ['case-lead'],
      watchOut: [
        'Your task label does not say "Case Lead". You lead a case if the forms "Case Lead Review" and "Consensus Draft" appear in Clinical Overview. You open on the DICOM tab, so look there.',
        '"Case Lead Review" has no stage group field. You edit the three stage fields and the Clinical Summary. On lung boards the app works out the stage group from T, N and M.',
        '"Draft Consensus Minutes" in AI Diagnostic Assist only shows text. Copy what you want into "Consensus Draft" and click "Save Changes". A saved draft is not a sign-off. Only the Acting Chair signs off.',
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
      what: 'Open Case Registry and click "My Action Queue (N)". Rows read "Imaging Review Pending" or "Presenter · Imaging Pending". Click "Review DICOM" to open the case.',
    },
    {
      when: 'Before the meeting',
      what: 'If no real study is stored, click "Upload .DCM Files" and choose the series. Wait for the toasts "Loaded N DICOM slice(s)" and "Stored N DICOM file(s)".',
    },
    {
      when: 'Before the meeting',
      what: 'Choose the "RECIST Ruler", measure each target lesion and click "Save to Chart". Read the "RECIST 1.1 Target Response" panel.',
    },
    {
      when: 'Before the meeting',
      what: 'Open Clinical Overview. Fill the Diagnostic Radiology form and click "Save Changes". The row changes to "Imaging Submitted", or to "Presenter · Ready" if you present.',
    },
    {
      when: 'Meeting time, if you present',
      what: 'Open the Live Board Room when the sidebar shows "Live". When your case is active, scroll to the slice, set the window and click "Sync Slice to Board". The toast says "Broadcasted Slice N to Board".',
    },
    {
      when: 'Meeting time',
      what: 'Choose your Treatment Pathway Vote, write a short Specialty Rationale and click "Cast Specialty Vote". Watch "N/3 Specialties". The Acting Chair signs off.',
    },
    {
      when: 'After the meeting',
      what: 'The status "Consensus Reached" locks the case. You can still view the images and measurements, but not change them. The row reads "Consensus Locked" with "View Imaging".',
    },
  ],
  cheat: [
    { label: 'Quick Jump', text: 'Press Ctrl+K (Windows) or Cmd+K (Mac). Type an MRN, diagnosis or gene. Press Enter to open the result.' },
    { label: 'My Action Queue (N)', text: 'Case Registry tab that shows only the cases that need you. "All Cases (N)" shows every case.' },
    { label: 'Status and urgency words', text: 'Intake: registered. Scheduled: on a board agenda. In Review: being discussed live. Consensus Reached: signed off. Urgency is Urgent, Priority or Routine.' },
    { label: 'Upload .DCM Files', text: 'DICOM tab. Pick one or many slices of one series. Duplicate files are ignored.' },
    { label: 'RECIST Ruler', text: 'Press on one edge of the lesion, drag to the other edge, release. Length in mm and mean value appear as a draft. Changing slice discards the draft.' },
    { label: 'Save to Chart', text: 'Add a Lesion Label and a Classification: Target (RECIST), Non-Target, New Lesion or ROI Note. Or click "Discard".' },
    { label: 'RECIST 1.1 Target Response', text: 'Compared with the baseline set at registration. Nadir is not tracked. Any New Lesion counts as progressive disease.' },
    { label: 'Window presets', text: 'Lung, Soft Tissue, Bone, Brain, Liver, Mediastinum. The "Window/Level" tool changes them by dragging.' },
    { label: 'AI Slice Assist', text: 'Analyses the slice on screen. Stay on that slice until the result appears. Decision support only.' },
    { label: 'Delete Stored Series', text: 'Removes every stored file for the case, for everyone. Cannot be undone. Saved measurements stay.' },
    { label: 'Sync Slice to Board', text: 'Live Board Room only, for the named presenter of the active case. Others tick "Follow Presenter Slice Sync".' },
    { label: 'Diagnostic Radiology form', text: 'Clinical Overview. Primary Imaging Modality, RECIST Response, Radiologic Stage, then your findings. Click "Save Changes".' },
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
      problem: '"Upload .DCM Files", the RECIST Ruler, "Save to Chart" or "AI Slice Assist" is missing.',
      fix: 'The case is archived or has a signed consensus, so imaging is read-only. Your account must also be Diagnostic Radiology. Read the ratified plan in Clinical Overview. Ask your coordinator if something must change.',
    },
    {
      problem: 'Save is blocked with the title "Measurement (Not Saveable)".',
      fix: 'You are on the synthetic demonstration series, or the series has no PixelSpacing. Upload the real patient study. Without PixelSpacing, lengths show in px and are not calibrated.',
    },
    {
      problem: 'A file is rejected, or a large series is slow.',
      fix: 'The viewer reads uncompressed, single-frame, greyscale Part 10 files. Compressed, multi-frame and colour files fail, and so does a file over 10 MB. Convert the study and upload again. Files are sent one at a time, so wait for the toasts.',
    },
    {
      problem: '"Sync Slice to Board" is missing.',
      fix: 'It shows only in the Live Board Room, for the named presenter of the active case, while the session is Live. Ask your coordinator to name you presenter. Only the coordinator can change it.',
    },
    {
      problem: 'I see "Session expired".',
      fix: 'Sessions last 12 hours and a page reload also ends one. Sign in again. Saved work is unaffected.',
    },
    {
      problem: 'AI Slice Assist or the copilot shows an error.',
      fix: 'The AI service may be off or busy. Carry on without it. If you change slice while the AI works, the result is discarded. Tell your administrator if the error stays.',
    },
  ],
  alsoRead: ['getting-started', 'board-chair'],
} satisfies Guide;
