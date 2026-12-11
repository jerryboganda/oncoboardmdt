// Small inline guide used only to check the template: `npx tsx scripts/guides/build.ts sample` (output stays in docs/guides/.work/out).
import type { Guide } from '../types';

export default {
  id: 'medical-oncologist',
  title: 'Medical Oncologist',
  subtitle: 'Prepare cases, add the treatment view and vote in the live board meeting.',
  persona: 'med-onc',
  highlight: ['med-onc', 'case-lead'],
  audience: 'Approved medical oncology specialists on one or more organ boards.',
  landing: 'Case Registry.',
  can: ['Open cases on your own boards.', 'Fill the **Medical Oncology** contribution: Treatment Intent, Line of Therapy and Proposed Regimen.', 'Vote on the active case in a live meeting.'],
  cannot: ['Create cases, schedule meetings or manage clinicians.', 'See cases of boards you do not belong to.'],
  before: [
    { title: 'Your sign-in details', text: 'Use your institutional email and your own password.' },
    { title: 'Your board', text: 'Know which organ board you were approved for.' },
    { title: 'Patient privacy', text: 'Only MRN and initials. Never a full patient name.' },
  ],
  chapters: [
    { id: 'sample-ch', title: 'Review a case before the meeting', intro: 'Open the registry, read the case and add your view. You will finish with your contribution saved.', tourIds: ['sample'],
      scenes: [{ scene: 'sign-in', title: 'Sign in first', text: 'Open the account dialog, type your institutional email and password, then click `Sign In`.' }],
      watchOut: ['The registry only shows cases on your own boards.', 'A case on another board stays hidden until you are added to that board.'] },
    { id: 'tour-missing', title: 'A chapter whose tour is not captured', intro: 'Falls back to the tour text.', tourIds: ['welcome'], stepIds: ['intro', 'workspaces'] },
  ],
  week: [{ when: 'Monday', what: 'Read the new cases on your board.' }, { when: 'Wednesday', what: 'Add your contribution to each case.' }, { when: 'Thursday', what: 'Join the live meeting and vote.' }],
  cheat: [{ label: 'Ctrl+K', text: 'Opens the command palette. Press Cmd+K on a Mac.' }, { label: 'Consensus Reached', text: 'The board has agreed and the chair has signed off.' }],
  trouble: [{ problem: 'A case is missing from the registry.', fix: 'Ask your coordinator to add you to that board.' }, { problem: 'The Vote button is greyed out.', fix: 'The case is not the active case, or the meeting is not live.' }],
  alsoRead: ['getting-started', 'board-chair'],
} satisfies Guide;
