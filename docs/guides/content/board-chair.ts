import type { Guide } from "../types";

export default {
  id: "board-chair",
  title: "Board Chair",
  subtitle: "Chair a tumour board: read the schedule, lead the live session, sign off consensus and hand over when needed.",
  persona: "chair",
  highlight: ["chair"],
  audience:
    "Specialists who are eligible to chair and are named Board Chair or Deputy Chair on a session. Your case work as a specialist is in the guide for your own specialty.",
  landing: "Board Schedule. Approved specialists who are eligible to chair land here after sign-in.",
  can: [
    "See the sessions of your boards in Board Schedule and read each Agenda Queue.",
    "Chair a session when the coordinator names you Board Chair, or stand in as Deputy Chair.",
    "While you are Acting Chair, select the active case in 'Board Agenda Queue'. The whole room follows.",
    "Vote on the active case like any other specialist, for your own specialty.",
    "Save the consensus draft and use 'AI Draft Minutes' while you are Acting Chair.",
    "Press 'Sign Off & Ratify MDT Consensus' when you are Acting Chair, quorum is met and the draft is saved.",
    "Press 'Hand Over to Deputy' if you are the original chair and a deputy is set.",
    "Press 'End Session' while the session is Live. Export the signed report with 'Export Report' in the live room.",
    "Read the clinical audit trail for your boards.",
  ],
  cannot: [
    "Schedule a session, press 'Go Live' or change the Radiology Presenter. These belong to the coordinator.",
    "Name yourself or anyone else as chair or deputy. The coordinator does this when scheduling.",
    "Chair a session on a board where you are not an approved member. You must belong to every board of the session.",
    "Sign off unless you are the Acting Chair of that session.",
    "Sign off without a saved draft and votes from three distinct specialties.",
    "Start a handover as deputy. Only the original chair can press 'Hand Over to Deputy'.",
    "Manage clinicians or open Administration.",
  ],
  before: [
    {
      title: "Layer 1: the flag",
      text: "'Eligible to chair a meeting' is a tick box on your account. An administrator or a coordinator sets it. It lets the coordinator name you. It does not make you chair of any session.",
    },
    {
      title: "Layer 2: named for a meeting",
      text: "The coordinator names a Board Chair and, if wanted, a Deputy Chair when scheduling. Both must be eligible and approved on every board of that session.",
    },
    {
      title: "Layer 3: Acting Chair",
      text: "The Acting Chair holds control now. It is the chair at first. After 'Hand Over to Deputy' it is the deputy. Only the Acting Chair signs off.",
    },
    {
      title: "Quorum",
      text: "Quorum means three different specialties have voted. Three votes from one specialty do not count. The room header reads 'N/3 Specialties'.",
    },
    {
      title: "Your specialty guide",
      text: "You also vote and write as a specialist. Read the guide for your own specialty for case work.",
    },
  ],
  chapters: [
    {
      id: "welcome",
      title: "Find your way around",
      intro:
        "See where the schedule, the live room and the audit trail are. The tour takes about two minutes.",
      tourIds: ["welcome"],
      watchOut: [
        "The 'Board Chair' tag on Case Registry means you are eligible. It does not mean you chair every meeting.",
      ],
    },
    {
      id: "schedule-read",
      title: "Read the board schedule",
      intro:
        "Find the sessions where the coordinator named you Board Chair or Deputy Chair. Read each Agenda Queue before the meeting.",
      tourIds: ["schedule-read"],
      watchOut: [
        "You chair a session only when the coordinator names you on it. Look for your name after 'Chair:'.",
        "You cannot schedule or start a session. If the chair, the deputy or the agenda is wrong, ask the coordinator.",
      ],
    },
    {
      id: "join-room",
      title: "Enter the Live Board Room",
      intro:
        "Enter the room after the coordinator presses 'Go Live'. Check that the status bar says 'Live Room Connected'.",
      tourIds: ["live-room"],
      watchOut: [
        "The coordinator presses 'Go Live'. The chair does not.",
        "Selecting a case in 'Board Agenda Queue' moves the whole room only for the Acting Chair or the coordinator. For everyone else it changes only their own view.",
      ],
    },
    {
      id: "chair-session",
      title: "Lead the session and sign off",
      intro:
        "Move through the agenda, check quorum, save the draft and sign off each case. Hand over to the deputy only when you must.",
      tourIds: ["chair-live"],
      watchOut: [
        "Only the Acting Chair can press 'Sign Off & Ratify MDT Consensus'. The deputy cannot do it before a handover.",
        "Sign-off needs a saved draft with no unsaved edits, and votes from three distinct specialties. The header reads 'Quorum Met' or 'Pending'.",
        "Only the original chair can press 'Hand Over to Deputy', and only while the session is Live and a deputy is set. This guide found no button to take control back.",
      ],
    },
    {
      id: "analytics",
      title: "Check board performance",
      intro:
        "Read throughput, turnaround and diagnosis trends for your boards.",
      tourIds: ["analytics"],
      watchOut: [
        "'Export CSV' is for coordinators and master administrators. Chairs read the charts only.",
        "An amber note means some months use institutional sample figures together with live records.",
      ],
    },
    {
      id: "audit-trail",
      title: "Read the audit trail",
      intro:
        "See recent case, meeting and board events for your boards.",
      tourIds: ["audit-clinical"],
      watchOut: [
        "You see case, meeting and board events for your own boards. Clinician account events are for coordinators.",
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
      when: "Days before the board",
      what: "Open Board Schedule. Check that your name follows 'Chair:' on your session. If it is wrong, tell the coordinator now.",
    },
    {
      when: "Days before the board",
      what: "Read the agenda cases in their dossiers. Ask each case lead to save the Consensus Draft before the board. Sign-off needs a saved draft.",
    },
    {
      when: "The day before",
      what: "Agree with the deputy who takes over if you must leave. Only you can press 'Hand Over to Deputy'.",
    },
    {
      when: "Board day, at the start",
      what: "The coordinator presses 'Go Live'. Click 'Enter Room'. Check 'Live Room Connected'.",
    },
    {
      when: "For each case",
      what: "Select the case in 'Board Agenda Queue'. The presenter shows the imaging. Specialists vote. Wait for 'Quorum Met'. Save the draft. Press 'Sign Off & Ratify MDT Consensus'.",
    },
    {
      when: "At the end of the board",
      what: "Press 'End Session', or ask the coordinator to do it. Export the signed report with 'Export Report' if it is needed.",
    },
    {
      when: "After the board",
      what: "Open Audit & Database if you need a record of who did what on your boards.",
    },
  ],
  cheat: [
    { label: "Eligible to chair a meeting", text: "Flag on your account. It lets a coordinator name you. It is not a role for any session." },
    { label: "Board Chair / Deputy Chair", text: "Named per session by the coordinator. The chair becomes the first Acting Chair." },
    { label: "Acting Chair", text: "Whoever holds chair control now. Only the Acting Chair signs off." },
    { label: "Go Live", text: "Coordinator only. It starts a Scheduled session." },
    { label: "Enter Room", text: "Board Schedule button. Opens the Live Board Room." },
    { label: "Board Agenda Queue", text: "Left column of the live room. Select a case to move the room to it." },
    { label: "Cast Specialty Vote", text: "Saves your vote and rationale. Voting again updates your vote." },
    { label: "N/3 Specialties · Quorum Met", text: "Voting header. Quorum needs three distinct specialties. 'Pending' means not yet." },
    { label: "Save Draft", text: "Saves the consensus draft. Sign-off needs a saved draft with no unsaved edits." },
    { label: "AI Draft Minutes", text: "Drafts minutes for you to edit. AI output is decision support. You commit the decision." },
    { label: "Sign Off & Ratify MDT Consensus", text: "Acting Chair only. It locks voting and signs the case." },
    { label: "Hand Over to Deputy", text: "Original chair only, while Live and a deputy is set." },
    { label: "Export Report", text: "Live room status bar. Use it instead of 'Export EHR Report' in the dossier." },
    { label: "Ctrl+K or Cmd+K", text: "Quick Jump. Search a case, a session or a workspace." },
  ],
  trouble: [
    {
      problem: "'Sign Off & Ratify MDT Consensus' is missing or disabled.",
      fix: "Check four things. You must be the Acting Chair of this session. Three distinct specialties must have voted. The draft must be saved. There must be no unsaved edits. The room says 'The acting chair signs the saved draft after quorum is met.' when it is not your turn.",
    },
    {
      problem: "The coordinator cannot choose me as Board Chair.",
      fix: "'Eligible to chair a meeting' must be ticked on your account. You must be approved on every board of the session. Ask your coordinator or administrator to check in Clinicians.",
    },
    {
      problem: "I cannot press 'Hand Over to Deputy'.",
      fix: "Only the original chair can. The session must be Live and a deputy must be named. If you are the deputy, you act only after the chair hands over.",
    },
    {
      problem: "'Export EHR Report' is missing in the dossier.",
      fix: "The dossier button can be hidden for an Acting Chair who did not sign. Open the Live Board Room and click 'Export Report' instead.",
    },
    {
      problem: "'Draft Consensus Minutes' does not work in the dossier.",
      fix: "The button can show for every specialist. It works only for the case lead, or for the Acting Chair while the case is active in a Live session. Use 'AI Draft Minutes' in the Live Board Room.",
    },
    {
      problem: "Quorum stays at 'Pending'.",
      fix: "Ask the missing specialties to vote. Coordinators cannot vote. Three votes from one specialty do not count.",
    },
    {
      problem: "My session has no chair.",
      fix: "An older session may have no chair. Ask the coordinator to click 'Edit Agenda' and choose 'Board Chair'. Saving puts the session back to Scheduled. The coordinator then presses 'Go Live'.",
    },
  ],
  alsoRead: [
    "getting-started",
    "mdt-coordinator",
    "medical-oncologist",
    "surgical-oncologist",
    "radiation-oncologist",
    "diagnostic-radiologist",
    "molecular-pathologist",
  ],
} satisfies Guide;
