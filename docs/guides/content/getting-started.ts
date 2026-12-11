import type { Guide } from "../types";

export default {
  id: "getting-started",
  title: "Getting Started",
  subtitle: "Get an account, sign in for the first time and find your way around OncoBoard MDT.",
  persona: "new-user",
  highlight: [],
  audience:
    "Every new user of OncoBoard MDT: specialists, MDT coordinators, board chairs and administrators. Read this guide first. Then read the guide for your own role.",
  landing:
    "It depends on your role. Master administrators open Administration. Approved specialists who are eligible to chair open Board Schedule. Everyone else opens Case Registry.",
  can: [
    "Register for an account while registration is open, using the registration code from your administrator.",
    "Sign in with your institutional email and your password.",
    "Change your password and sign out in My Account.",
    "Take the Welcome tour. Open Guided Tour in the left menu at any time to replay it.",
    "Press Ctrl+K (Cmd+K on a Mac) to jump to a case, a meeting or a workspace.",
    "Switch between Clinical Light and Dark Radiology. The choice lasts until you reload the page.",
    "Filter the registry and the analytics by organ board once you are approved.",
    "Ask a manager to reset your password if you forget it.",
  ],
  cannot: [
    "Open any case or meeting until an administrator approves your account and gives you at least one organ board.",
    "Choose your own role. A manager confirms your specialty. Only a master administrator can grant the MDT Coordinator specialty.",
    "Reset a forgotten password yourself. The app sends no email and has no forgot-password link.",
    "See cases of organ boards you do not belong to.",
    "Stay signed in for more than 12 hours, or through a page refresh.",
    "Use any workspace while you still have a temporary password. Only My Account opens until you set a new one.",
  ],
  before: [
    {
      title: "Your sign-in details",
      text: "Use your institutional email. If a manager creates your account, ask for the temporary password. The manager sees it only once.",
    },
    {
      title: "A registration code",
      text: "To register yourself you need the registration code from your administrator. The Register Clinician tab shows only while registration is open.",
    },
    {
      title: "Your specialty and board",
      text: "Know your MDT Specialty and the organ board you will join. A manager checks both before approval.",
    },
    {
      title: "Patient privacy",
      text: "OncoBoard MDT uses a de-identified MRN and initials only. Never type a full patient name.",
    },
  ],
  chapters: [
    {
      id: "get-an-account",
      title: "Get an account",
      intro:
        "There are two ways to get an account. You register yourself and wait for approval. Or a manager creates the account and gives you a temporary password.",
      tourIds: [],
      scenes: [
        {
          scene: "register",
          title: "Register Clinician",
          text:
            "Open the account dialog and choose the 'Register Clinician' tab. Fill in 'Full Name & Credentials', 'MDT Specialty', 'Clinical Title', 'Institutional Email' and a password of at least 8 characters. Type the 'Registration Code' from your administrator. Then click 'Create Clinician Account'.",
        },
      ],
      watchOut: [
        "The 'Register Clinician' tab is missing when registration is closed. Ask your administrator to open it, or to create your account.",
        "A message after you register may say your account is active. You still cannot open cases until an administrator approves it.",
        "If you choose 'MDT Coordinator', your account stays pending until a master administrator confirms it.",
      ],
    },
    {
      id: "first-sign-in",
      title: "Sign in for the first time",
      intro:
        "Sign in with your institutional email and password. If a manager created your account, you must first replace the temporary password.",
      tourIds: [],
      scenes: [
        {
          scene: "sign-in",
          title: "Password Sign-In",
          text:
            "Type your 'Institutional Email' and your password. Click 'Sign In'. After eight failed attempts the account locks for 15 minutes.",
        },
        {
          scene: "temp-password",
          title: "Change Temporary Password",
          text:
            "A manager who creates your account sees your temporary password once. No email is sent, so the manager gives it to you securely. Sign in with it. The app shows 'Change Temporary Password'. Click 'Open My Account'. Type the current password and a new password, then click 'Change Password'. The app signs you out. Sign in again with the new password.",
        },
        {
          scene: "recover-admin",
          title: "Recover Administrator Access",
          text:
            "Only the platform owner needs this screen. If the owner loses the password, click 'Recover Administrator Access' on the sign-in tab. Enter the administrator email, a new password and the owner recovery code. Click 'Reset Password'. Everyone else asks a manager to reset the password.",
        },
      ],
      watchOut: [
        "Do not refresh the browser page. Your sign-in is kept only in the open page, so a refresh signs you out.",
        "A session lasts 12 hours. After that, sign in again. The app tells you that saved work is unaffected.",
      ],
    },
    {
      id: "wait-for-approval",
      title: "Wait for approval",
      intro:
        "After you register, you are signed in but you cannot see any case. The page says 'Clinical access pending'. An administrator must approve you and give you at least one organ board.",
      tourIds: [],
      scenes: [
        {
          scene: "pending-access",
          title: "Clinical access pending",
          text:
            "This page is normal for a new account. Click 'Open Account' to check your details or to change your password. Nothing else opens yet. The app sends no email when you are approved, so ask your administrator.",
        },
      ],
      watchOut: [
        "No email or message tells you that you are approved. Ask your administrator.",
        "Approval ends your current session. Sign in again to see your workspaces. If you see 'Session expired', sign in again.",
      ],
    },
    {
      id: "after-sign-in",
      title: "See what your role can open",
      intro:
        "Each person sees only the workspaces their role can use. Master administrators open Administration. Approved specialists who are eligible to chair open Board Schedule. Everyone else opens Case Registry.",
      tourIds: ["welcome"],
      persona: "med-onc",
      stepIds: ["workspaces", "workspaces-specialist"],
      watchOut: [
        "A missing row in the menu is normal. You see only the rows your role can use.",
        "If the menu is empty, your account is still pending or you still have a temporary password.",
        "MDT coordinators also have Clinicians and Audit & Database. Master administrators also have Administration. Chairs also have Audit & Database.",
      ],
    },
    {
      id: "find-your-way",
      title: "Find your way around",
      intro:
        "Use the left menu to open workspaces and organ boards. Use Quick Jump to move fast. Use Guided Tour to learn the screens for your role.",
      tourIds: ["welcome"],
      persona: "med-onc",
      stepIds: ["organ-boards", "quick-jump", "guided-tour", "theme", "account"],
      watchOut: [
        "A tour points at real controls on your own screen. Nothing is saved or sent while you follow a tour.",
        "The theme you choose lasts only until you reload the page.",
      ],
    },
    {
      id: "account-basics",
      title: "Manage your account",
      intro:
        "Open your account from the button at the bottom of the left menu. There you change your password or sign out.",
      tourIds: [],
      scenes: [
        {
          scene: "account-dialog",
          title: "My Account",
          text:
            "Your name and role show at the bottom of the left menu. Click it to open the dialog. Under 'My Account', type your 'Current Password' and a new password of at least 8 characters. Click 'Change Password'. This ends your other sessions. Click 'Sign Out' when you finish.",
        },
      ],
      watchOut: [
        "The new password must be different from the current one.",
        "On a shared computer, always click 'Sign Out'.",
      ],
    },
  ],
  week: [
    {
      when: "Early in the week",
      what: "The MDT coordinator registers new cases and sets the case lead, urgency and referrals.",
    },
    {
      when: "Days before the board",
      what: "The coordinator schedules the session, picks the cases and names the chair, the deputy and the radiology presenters.",
    },
    {
      when: "Before the board",
      what: "Specialists read their cases and save their own contribution. The case lead prepares the Consensus Draft.",
    },
    {
      when: "Board day",
      what: "The coordinator presses 'Go Live'. Everyone enters the Live Board Room. Specialists vote. The acting chair signs off each case.",
    },
    {
      when: "After the board",
      what: "The coordinator ends the session. Signed cases show 'Consensus Reached'. Chairs and case leads export the report.",
    },
    {
      when: "At any time",
      what: "Administrators approve new accounts, manage boards and help people who are locked out.",
    },
  ],
  cheat: [
    { label: "Ctrl+K or Cmd+K", text: "Quick Jump. Search a case, a session or a workspace." },
    { label: "Register Clinician", text: "Account dialog tab for new users. Needs the registration code. Then click 'Create Clinician Account'." },
    { label: "Password Sign-In", text: "Account dialog tab. Type your institutional email and password. Click 'Sign In'." },
    { label: "Clinical access pending", text: "Your account is not approved yet. Click 'Open Account'. Ask your administrator." },
    { label: "Change Temporary Password", text: "Click 'Open My Account'. Then 'Change Password'. Then sign in again." },
    { label: "My Account", text: "Change your password or click 'Sign Out'. Open it from the bottom of the left menu." },
    { label: "Guided Tour", text: "Left menu button. Replay the Welcome tour or start a tour for your role." },
    { label: "Organ Tumour Boards", text: "Left menu list. Click a board to limit the registry and analytics to it." },
    { label: "Clinical Workspaces", text: "Case Registry, Clinical Analytics, Board Schedule, Live Board Room, Clinicians, Administration, Audit & Database. You see only your rows." },
    { label: "Clinical Light and Dark Radiology", text: "The two themes. Use the theme button in the top bar." },
    { label: "Session expired", text: "Sign in again. Saved work is unaffected. Sessions last 12 hours." },
    { label: "Roles you may see", text: "Specialist, MDT Coordinator, Board Chair and Master Administrator. Your name and role show at the bottom of the left menu." },
  ],
  trouble: [
    {
      problem: "I forgot my password.",
      fix: "There is no forgot-password link and the app sends no email. Ask your coordinator or administrator to click 'Reset Password' on your row in Clinicians. They give you a new temporary password once. Sign in and change it. The platform owner uses 'Recover Administrator Access' instead.",
    },
    {
      problem: "My account is locked.",
      fix: "Eight failed sign-ins lock the account for 15 minutes. Wait, or ask your coordinator or administrator to click 'Unlock Sign-in'.",
    },
    {
      problem: "I registered but I am still pending.",
      fix: "Ask your administrator. No email is sent. The administrator approves you in Clinicians and gives you at least one board. Then sign in again.",
    },
    {
      problem: "The app says 'Session expired'.",
      fix: "A session lasts 12 hours. A page refresh also signs you out. Sign in again. Saved work is unaffected.",
    },
    {
      problem: "A button or a menu row is missing.",
      fix: "Your role decides what you see. 'New Patient Case' and Clinicians are for MDT coordinators. Administration is for master administrators. A missing row is normal and not a fault.",
    },
    {
      problem: "The Register Clinician tab is missing.",
      fix: "Registration is closed, or no registration code exists. Ask your administrator to open registration or to create your account.",
    },
    {
      problem: "Only 'Change Temporary Password' opens.",
      fix: "Click 'Open My Account'. Type the current password and a new password. Click 'Change Password'. Then sign in again.",
    },
    {
      problem: "My specialty or board is wrong.",
      fix: "Ask your administrator or coordinator to correct it with 'Edit Access' in Clinicians.",
    },
  ],
  alsoRead: [
    "medical-oncologist",
    "surgical-oncologist",
    "radiation-oncologist",
    "diagnostic-radiologist",
    "molecular-pathologist",
    "mdt-coordinator",
    "board-chair",
    "master-administrator",
  ],
} satisfies Guide;
