import type { Guide } from "../types";

export default {
  id: "master-administrator",
  title: "Master Administrator",
  subtitle: "Run the platform: boards, registration, settings, security and every clinician account. Oversee all cases read only.",
  persona: "admin",
  highlight: ["admin"],
  audience:
    "Master administrators. They are set in the hosting settings, enrolled as the platform owner, or granted access by another administrator.",
  landing: "Administration (Platform Control). You land here after you sign in, unless you must first change a temporary password.",
  can: [
    "Open Administration: Overview, Boards, Registration, Settings and Security.",
    "Create, rename, reorder, archive and restore organ boards.",
    "Open or close self-registration and create the registration access code.",
    "In Clinicians, approve pending people. Create, edit, reset, unlock, deactivate, reactivate and delete accounts of non-administrators.",
    "Grant the MDT Coordinator specialty, boards and 'Eligible to chair a meeting'. Only a master administrator can grant the coordinator specialty.",
    "Set the institution name, turnaround targets, default session length and the announcement banner.",
    "In Security, grant or remove administrator access, unlock accounts and sign people out.",
    "Read every case, meeting, message and chart. Archive and restore cases, and use 'Reassign Lead' from the dossier.",
    "Search and export the platform audit log in Audit & Database.",
  ],
  cannot: [
    "Vote, annotate, edit clinical content, post messages or sign off consensus.",
    "Register cases. 'New Patient Case' is for coordinators.",
    "Archive or restore a meeting in Board Schedule. The button is not shown to administrators.",
    "Open the Live Board Room without clinical approval. It shows 'The live room is for clinicians'.",
    "Click 'Reset Password' on your own account, or change your own administrator access. Change your password in My Account.",
    "Manage, reset or delete other master administrators, or remove an administrator that is set in hosting.",
    "Send email. The app sends none. You share temporary passwords and codes yourself.",
  ],
  before: [
    {
      title: "Boards first",
      text: "Create your organ boards before you approve people. Approval needs at least one board for each person.",
    },
    {
      title: "Two administrators",
      text: "Keep at least two master administrators. One lost password then never locks you out.",
    },
    {
      title: "No email",
      text: "Temporary passwords and registration codes appear once. Copy them, then share them securely. No message is sent for you.",
    },
    {
      title: "A coordinator for each board",
      text: "Only you can grant the MDT Coordinator specialty. The Overview warns you about a board without a coordinator.",
    },
    {
      title: "Hosting settings",
      text: "An administrator marked 'Set in hosting' can be changed only in the hosting settings, not in the app.",
    },
  ],
  chapters: [
    {
      id: "welcome",
      title: "Find your way around",
      intro:
        "See your menu. Administration shows the number of people waiting for approval. The tour takes about two minutes.",
      tourIds: ["welcome"],
      watchOut: [
        "You can read every board, but you never vote or sign off.",
      ],
    },
    {
      id: "admin-overview",
      title: "Check the platform at a glance",
      intro:
        "Read the counts for people and cases. 'Needs Attention' tells you what to fix next.",
      tourIds: ["admin-overview"],
      watchOut: [
        "'Recent Activity' shows only the latest events. Click 'Open Audit Log' for the full record.",
      ],
    },
    {
      id: "admin-boards",
      title: "Manage organ boards",
      intro:
        "Add boards, edit them, put them in order and archive boards you no longer use. The registry, the schedule and the analytics all follow this list.",
      tourIds: ["admin-boards"],
      watchOut: [
        "Renaming a board updates every case, session and person that uses it. Read the warning before you save.",
        "An archived board stays readable but takes no new cases, sessions or members. At least one board must stay active.",
        "Board colours repeat after five boards. Tell boards apart by the name and the square together.",
      ],
    },
    {
      id: "admin-registration",
      title: "Control who can register",
      intro:
        "Open or close self-registration and give out the registration code. New people stay pending until you approve them.",
      tourIds: ["admin-registration"],
      watchOut: [
        "The registration code is shown once. Click 'Copy Code' before you click 'Done'. A new code stops the old code at once.",
        "In production, registration stays closed until a code exists.",
        "'Remove Stored Code' removes only the code stored in the app. A code set in hosting applies again.",
      ],
    },
    {
      id: "admin-settings",
      title: "Set institution settings and the banner",
      intro:
        "Set the institution name, the turnaround targets and the default session length. Write an announcement for every signed-in user if you need one.",
      tourIds: ["admin-settings"],
      watchOut: [
        "Standard turnaround runs from 1 to 720 hours. Urgent hours cannot be more than standard hours. Session length runs from 15 to 240 minutes. The defaults are 72 hours, 36 hours and 60 minutes.",
        "The banner reaches every signed-in user as soon as you click 'Save Settings'. Check the text and the Information or Warning level first.",
      ],
    },
    {
      id: "admin-security",
      title: "Manage administrators, locks and sign-ins",
      intro:
        "Add or remove administrators, unlock people and end sessions.",
      tourIds: ["admin-security"],
      watchOut: [
        "You cannot remove yourself. An administrator marked 'Set in hosting' can be changed only in the hosting settings.",
        "'Sign Everyone Else Out' ends every other session at once. Use it only when you must.",
        "The page says a lock clears after a few minutes. A lock lasts 15 minutes.",
      ],
    },
    {
      id: "clinicians-admin",
      title: "Manage every clinician account",
      intro:
        "Approve new people, create accounts, set specialty, boards and chair eligibility, and handle passwords and locks.",
      tourIds: ["clinicians-admin"],
      watchOut: [
        "A temporary password is shown once. Click 'Copy Password' before you click 'Done'. Share it securely.",
        "Approval needs at least one board. It also ends the person's sessions, so tell them directly to sign in again. Check 'Verified Specialty' first: bulk approval keeps the specialty the person chose.",
        "Use 'Deactivate' when someone may return, because you can 'Reactivate' later. 'Delete Clinician' removes the account from the directory. Cases and audit records stay.",
      ],
    },
    {
      id: "platform-audit",
      title: "Search the platform audit log",
      intro:
        "Find who did what and when. The log is append-only. Audit & Database also shows the database status.",
      tourIds: ["platform-audit"],
      watchOut: [
        "The platform audit search is under Audit & Database. It is not one of the five Administration tabs.",
        "'Export CSV' saves up to 5,000 rows. Narrow the search first.",
      ],
    },
    {
      id: "admin-oversight",
      title: "Oversee cases and meetings",
      intro:
        "You can read every case, meeting and chart. On a case you can only archive it, restore it or reassign its lead.",
      tourIds: ["admin-oversight"],
      watchOut: [
        "Use 'Reassign Lead' when a case has no working lead. If the list is empty, approve another specialist for that board in Clinicians.",
        "You can archive and restore cases in the dossier. You cannot archive meetings in Board Schedule.",
      ],
    },
    {
      id: "analytics",
      title: "Check performance across boards",
      intro:
        "Read throughput, turnaround and diagnosis trends for all boards. Export any board as CSV.",
      tourIds: ["analytics"],
      watchOut: [
        "An amber note means some months use institutional sample figures together with live records. Do not report them as live data.",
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
      when: "Start of the week",
      what: "Sign in. On Overview, read 'Needs Attention'. Note the number of people waiting for approval.",
    },
    {
      when: "Early in the week",
      what: "In Clinicians, approve new people and give each at least one board. Tell them directly. No email is sent.",
    },
    {
      when: "Before the boards",
      what: "Check that every board has an MDT Coordinator and at least one specialist with 'Eligible to chair a meeting'.",
    },
    {
      when: "During the week",
      what: "Help with locks and passwords. Use Security, or the Clinicians row actions 'Unlock Sign-in' and 'Reset Password'.",
    },
    {
      when: "When rules change",
      what: "Update Settings and the announcement banner. Open or close registration. Create a new code if you need one.",
    },
    {
      when: "At any time",
      what: "Read any case, meeting or chart for oversight. Use 'Reassign Lead' if a case has no working lead.",
    },
    {
      when: "End of the week",
      what: "Search the platform audit log for anything unusual. Click 'Export CSV' if you need a record.",
    },
  ],
  cheat: [
    { label: "Administration tabs", text: "Overview, Boards, Registration, Settings, Security. Registration shows the pending count." },
    { label: "Approve Pending (N)", text: "Clinicians. Approves self-registered people for one board." },
    { label: "Create Clinician", text: "Clinicians. Makes an approved account with a temporary password shown once." },
    { label: "Edit Access / Save Access", text: "Set specialty, boards, 'Approve clinical access' and 'Eligible to chair a meeting'." },
    { label: "Reset Password", text: "Gives a new temporary password. Copy it before you click 'Done'." },
    { label: "Unlock Sign-in", text: "Clears a lock. A lock lasts 15 minutes. Security also lists locked accounts." },
    { label: "Deactivate / Reactivate", text: "Disables or restores an account. Deactivating ends every session." },
    { label: "Create Access Code / Generate New Code", text: "Registration tab. The code is shown once. Use 'Copy Code'." },
    { label: "Close Registration / Open Registration", text: "Registration tab. Controls whether new people can register." },
    { label: "Grant Access", text: "Security tab. Gives another active account administrator access." },
    { label: "Sign Everyone Else Out", text: "Security tab. Ends every other session. People sign in again." },
    { label: "Reassign Lead", text: "Dossier banner. Replaces the case lead of a case." },
    { label: "Platform Audit Log (Append-Only)", text: "Audit & Database. Search by person, MRN, action or detail. 'Export CSV' saves up to 5,000 rows." },
    { label: "Ctrl+K or Cmd+K", text: "Quick Jump. Search a case, a session or a workspace." },
  ],
  trouble: [
    {
      problem: "Someone cannot sign in.",
      fix: "Open Security and check 'Locked Accounts'. Click 'Unlock'. Or click 'Unlock Sign-in' on the person's row in Clinicians. If the account is deactivated, click 'Reactivate'. If they forgot the password, click 'Reset Password'.",
    },
    {
      problem: "A new person sees 'Clinical access pending'.",
      fix: "Approve them in Clinicians. Choose a 'Verified Specialty' and at least one board. Tell them directly, then ask them to sign in again.",
    },
    {
      problem: "The Register Clinician tab is missing for new people.",
      fix: "Registration is closed, or no code exists. In Administration, open Registration. Click 'Open Registration' and create a code.",
    },
    {
      problem: "I forgot my own administrator password.",
      fix: "Administrators cannot reset each other. Only the enrolled platform owner can recover. On the sign-in tab, click 'Recover Administrator Access'. Enter the 'Administrator Email' (the owner email), a new password and the 'Owner Recovery Code' from the hosting settings. Click 'Reset Password'.",
    },
    {
      problem: "The platform owner has not enrolled yet.",
      fix: "Open the 'Register Clinician' tab. It can show even when registration is closed. Type the owner email from the hosting settings, your name and a password. In 'Registration Code', type the owner code from the hosting settings. This makes the administrator account. It has administrator rights but no clinical approval.",
    },
    {
      problem: "A case has no working lead.",
      fix: "Open the case dossier and click 'Reassign Lead'. If the list is empty, approve another specialist for that board in Clinicians first.",
    },
    {
      problem: "A person says they were signed out.",
      fix: "Approval, a password reset, deactivation, an access change, deletion and an administrator grant all end a person's sessions. Sessions also end after 12 hours. The person signs in again.",
    },
    {
      problem: "I cannot remove an administrator.",
      fix: "You cannot remove yourself. An administrator marked 'Set in hosting' can be changed only in the hosting settings.",
    },
  ],
  alsoRead: ["getting-started", "mdt-coordinator", "board-chair"],
} satisfies Guide;
