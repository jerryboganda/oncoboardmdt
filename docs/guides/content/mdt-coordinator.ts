import type { Guide } from "../types";

export default {
  id: "mdt-coordinator",
  title: "MDT Coordinator",
  subtitle: "Register cases, run the schedule, start the live board and look after the clinicians on your boards.",
  persona: "coordinator",
  highlight: ["coordinator"],
  audience:
    "MDT coordinators who prepare cases and run tumour board sessions. It also helps specialists and chairs who work with a coordinator.",
  landing: "Case Registry. Coordinators have no special landing page.",
  can: [
    "Register a new case with 'New Patient Case' on any board you coordinate. Use an MRN and initials only.",
    "Set the Case Lead, the Urgency and 'Refer to Organ Boards' in 'Intake and Readiness'.",
    "Schedule tumour board sessions and choose the cases for the agenda.",
    "Name the Board Chair, the Deputy Chair and a Radiology Presenter for every agenda case.",
    "Press 'Go Live' and 'End Session'. Change the Radiology Presenter during a live session.",
    "Archive and restore cases and sessions on your boards.",
    "In Clinicians, create accounts, approve access, reset passwords, unlock and deactivate clinicians on your boards.",
    "Tick 'Eligible to chair a meeting' for specialists on your boards.",
    "Export analytics as CSV and read the audit trail for your boards.",
  ],
  cannot: [
    "Vote, add a specialty contribution or sign off consensus. Coordinators do not vote.",
    "Use the AI tabs. 'AI Diagnostic Assist' is not shown to coordinators.",
    "Edit clinical content such as stage, pathology, labs, imaging or treatment fields.",
    "Create another MDT Coordinator. Only a master administrator can grant the coordinator specialty.",
    "Manage yourself, other coordinators or master administrators. Their rows read 'View only'.",
    "Edit a clinician's name or email, or delete an account.",
    "Open Administration, or see boards and people outside your own boards.",
  ],
  before: [
    {
      title: "Your boards",
      text: "You must be approved and belong to at least one organ board. Without a board you cannot register cases or open Clinicians.",
    },
    {
      title: "Your chairs",
      text: "A session needs a Board Chair who is eligible on every board of that session. Check that each board has a specialist with 'Eligible to chair a meeting' ticked.",
    },
    {
      title: "Your radiologists",
      text: "Every agenda case needs a Radiology Presenter. The app offers only Diagnostic Radiology specialists who belong to the case's boards.",
    },
    {
      title: "Case details",
      text: "Have the de-identified MRN, initials, age, diagnosis, T N M stage, ECOG, baseline in mm and the clinical question ready.",
    },
    {
      title: "Patient privacy",
      text: "Never type a full patient name. The form accepts an MRN and initials only.",
    },
  ],
  chapters: [
    {
      id: "welcome",
      title: "Find your way around",
      intro:
        "See the menu rows your role can use and the New Patient Case button. The tour takes about two minutes.",
      tourIds: ["welcome"],
      watchOut: [
        "You see Clinicians and Audit & Database for your own boards only. You never see Administration.",
      ],
    },
    {
      id: "prepare-cases",
      title: "Register and prepare cases",
      intro:
        "Register each patient with an MRN and initials. Then set the case lead, the urgency and any referrals so the case is ready for the board.",
      tourIds: ["registry", "new-case", "intake-readiness"],
      watchOut: [
        "Never type a full patient name. Use initials such as M.R. and a de-identified MRN. Every MRN must be new.",
        "Choose the board first, then the 'Case Lead'. Changing the board clears the lead.",
        "Check 'Baseline (mm)' before you register. The app has no screen to change it afterwards.",
      ],
    },
    {
      id: "run-the-board",
      title: "Schedule a tumour board and go live",
      intro:
        "Pick the cases for the agenda. Name the chair, the deputy and a radiology presenter for each case. Press 'Go Live' when the meeting starts.",
      tourIds: ["schedule-meeting", "go-live"],
      watchOut: [
        "'Go Live' needs a Board Chair. If the chair list is empty, tick 'Eligible to chair a meeting' for a specialist who belongs to every board of the session.",
        "You cannot change the chair or the deputy after the session starts. Use 'Edit Agenda' before 'Go Live'.",
        "The agenda list shows only cases on the chosen boards that have no signed consensus. Every ticked case needs a Radiology Presenter.",
      ],
    },
    {
      id: "live-session",
      title: "Support the live session",
      intro:
        "In the Live Board Room you choose the active case and can change the presenter. You do not vote.",
      tourIds: ["live-room-coordinator"],
      watchOut: [
        "You cannot vote or sign off. Only the Acting Chair presses 'Sign Off & Ratify MDT Consensus'.",
        "'Update Presenter' works only while the session is Live, for the active case.",
        "Press 'End Session' only when the chair has finished. Voting and discussion close when the session is Completed.",
      ],
    },
    {
      id: "manage-clinicians",
      title: "Manage clinicians on your boards",
      intro:
        "Create accounts, approve access and help people who are locked out. You work only with people who share one of your boards.",
      tourIds: ["clinicians-coordinator"],
      watchOut: [
        "A temporary password is shown once. Click 'Copy Password' before you click 'Done'. The app sends no email, so share it securely yourself.",
        "You create an account for exactly one of your boards, and never for another coordinator.",
        "A person who has just registered has no board, so you may not see them. Ask the master administrator to approve that account.",
      ],
    },
    {
      id: "analytics",
      title: "Check board performance",
      intro:
        "See throughput, turnaround and diagnosis trends for your boards. Export the figures as CSV.",
      tourIds: ["analytics"],
      watchOut: [
        "An amber note means some months use institutional sample figures together with live records. Do not report them as live data.",
        "Choose the timeframe and the board first. 'Export CSV' saves exactly what you selected.",
      ],
    },
    {
      id: "audit-trail",
      title: "Read the audit trail",
      intro:
        "See who did what on your boards. The record is append-only, so nobody can edit it.",
      tourIds: ["audit-clinical"],
      watchOut: [
        "You see events for your own boards only. If the page says 'Audit log unavailable', click 'Retry Audit Log'.",
      ],
    },
    {
      id: "account",
      title: "Look after your account",
      intro: "Change your password and sign out here.",
      tourIds: ["account"],
    },
  ],
  week: [
    {
      when: "Early in the week",
      what: "Register new cases with 'New Patient Case'. Open each case and set the Case Lead, the Urgency and referrals in 'Intake and Readiness'.",
    },
    {
      when: "Mid-week",
      what: "Open Case Registry. Cases marked 'Intake & Lead Needed' or 'Intake Review Needed' need you. Use 'Manage Intake'. 'Ready for Board' means the case is prepared.",
    },
    {
      when: "Days before the board",
      what: "Open Board Schedule. Schedule the session: title, board, time, chair, deputy, cases and a presenter for every case.",
    },
    {
      when: "The day before",
      what: "Click 'Edit Agenda' if anything changed. Check that the chair and the deputy are named and that every case has a presenter.",
    },
    {
      when: "Board day, at the start",
      what: "Press 'Go Live'. The Live Board Room opens.",
    },
    {
      when: "During the board",
      what: "Select the active case in 'Board Agenda Queue'. Change the presenter with 'Update Presenter' if needed. Do not vote.",
    },
    {
      when: "After the board",
      what: "Press 'End Session'. Signed cases show 'Consensus Reached'. Export the report from the dossier when a case needs it.",
    },
  ],
  cheat: [
    { label: "Ctrl+K or Cmd+K", text: "Quick Jump. Search a case, a session or a workspace." },
    { label: "New Patient Case", text: "Top bar button. Opens 'Register New Tumour Board Case'. Coordinators only." },
    { label: "Register Patient Case", text: "Saves the new case with status Intake and opens its dossier." },
    { label: "Intake and Readiness", text: "Dossier form. Case Lead, Urgency and 'Refer to Organ Boards'." },
    { label: "Manage Intake / Manage Case", text: "Row buttons in Case Registry for cases that need you or are ready." },
    { label: "Schedule Tumour Board", text: "Board Schedule. Creates a session. 'Edit Agenda' and 'Save Agenda' change it before it starts." },
    { label: "Go Live / End Session", text: "Start a Scheduled session. End a Live one. Go Live needs a Board Chair." },
    { label: "Enter Room", text: "Opens the Live Board Room for that session." },
    { label: "Update Presenter", text: "Live Board Room, Session Controls. Changes the Radiology Presenter for the active case." },
    { label: "Archive Case / Restore Case", text: "Archive is in the dossier banner. Restore is in Case Registry with the status filter on Archived." },
    { label: "Create Clinician / Approve Pending (N)", text: "Clinicians. Create an account, or approve pending people on your boards." },
    { label: "Reset Password / Unlock Sign-in", text: "Clinicians row actions. A new temporary password is shown once. A lock lasts 15 minutes." },
    { label: "Export EHR Report", text: "Dossier banner, after sign-off. Downloads the signed consensus as a text file." },
    { label: "Status words", text: "Intake, Scheduled, In Review, Consensus Reached. Urgency: Urgent, Priority, Routine." },
  ],
  trouble: [
    {
      problem: "The Board Chair list is empty.",
      fix: "No specialist is eligible on every board of the session. In Clinicians, click 'Edit Access' on a specialist who belongs to all those boards and tick 'Eligible to chair a meeting'.",
    },
    {
      problem: "'Go Live' is not available.",
      fix: "The session must be Scheduled and must have a Board Chair. Click 'Edit Agenda', choose 'Board Chair' and click 'Save Agenda'. An older session that is Live without a chair goes back to Scheduled when you save a chair. Then press 'Go Live'. If the app says the meeting changed, reload the schedule.",
    },
    {
      problem: "The Case Lead list is empty.",
      fix: "The list shows approved specialists on the chosen board. Coordinators are not listed. Approve a specialist for that board in Clinicians, then try again.",
    },
    {
      problem: "The form says the MRN already exists.",
      fix: "Every case needs its own de-identified MRN. Search the registry for the MRN. Use a new one if it is a different patient.",
    },
    {
      problem: "No cases appear when I build the agenda.",
      fix: "Only cases on the chosen boards that have no signed consensus are listed. Check the board in 'Specialty Focus' and the case status.",
    },
    {
      problem: "'Refer to Organ Boards' shows no boards.",
      fix: "The list shows only your own other boards. A coordinator with one board sees an empty list.",
    },
    {
      problem: "A clinician cannot sign in.",
      fix: "If the account is locked, click 'Unlock Sign-in' on their row. If they forgot the password, click 'Reset Password', copy the temporary password and share it securely.",
    },
    {
      problem: "A case says 'This case is read-only'.",
      fix: "The case is archived or already signed off. Archived cases can be restored with 'Restore Case'. Signed cases stay locked.",
    },
  ],
  alsoRead: ["getting-started", "board-chair", "diagnostic-radiologist"],
} satisfies Guide;
