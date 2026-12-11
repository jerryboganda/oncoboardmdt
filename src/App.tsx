import { useCallback, useEffect, useRef, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { AlertTriangle, Info } from 'lucide-react';
import { AdminView } from './components/admin/AdminView';
import { AuditAndInfraView } from './components/AuditAndInfraView';
import { CaseDossierView } from './components/CaseDossierView';
import { ClinicalAnalyticsView } from './components/ClinicalAnalyticsView';
import { CliniciansView } from './components/CliniciansView';
import { ClinicianAuthModal } from './components/ClinicianAuthModal';
import { CommandPalette } from './components/CommandPalette';
import { DashboardView } from './components/DashboardView';
import { GuidedTour } from './components/GuidedTour';
import { LiveBoardRoom } from './components/LiveBoardRoom';
import { MeetingsView } from './components/MeetingsView';
import { PageTransition } from './components/MotionPrimitives';
import { NewCaseModal } from './components/NewCaseModal';
import { Sidebar, type ActiveNavSection } from './components/Sidebar';
import { ToastProvider, useToast } from './components/ToastProvider';
import { TopBar } from './components/TopBar';
import { TourHub } from './components/TourHub';
import { useGuidedTour } from './hooks/useGuidedTour';
import { useBoardRegistry, usePlatformSettings } from './hooks/usePlatform';
import { allBoardNames, isActiveBoard, setBoardRegistry } from './lib/boardRegistry';
import type { CommandActionPayload } from './lib/commandSearch';
import type { BoardColorKey } from './lib/organPalette';
import { setPlatformSettings } from './lib/platformSettings';
import { canAudit, canManageClinicians, isCoordinator, SECONDARY_BUTTON } from './lib/access';
import { GETTING_STARTED_HREF, GUIDES_PUBLISHED } from './lib/tours';
import { api, getAuthToken, setAuthToken, setSessionExpiredHandler } from './services/api';
import type { Clinician, MdtMeeting, OrganBoard, PatientCase } from './types';

// The live room to open by default: one that still has readable cases, then the newest, so stale legacy sessions never win.
const preferredLive = (list: MdtMeeting[]) => list.filter((m) => m.roomStatus === 'Live')
  .sort((a, b) => Number(b.agenda.length > 0) - Number(a.agenda.length > 0) || b.createdAt.localeCompare(a.createdAt))[0];

function OncoBoardShell() {
  const { pushToast } = useToast();
  useBoardRegistry();
  const platform = usePlatformSettings();
  // Boards and settings are re-sent every 30 s; they are applied only when they changed so nothing re-renders for no reason.
  const metaKeyRef = useRef('');
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');
  const [activeSection, setActiveSection] = useState<ActiveNavSection>('registry');
  const [selectedOrgan, setSelectedOrgan] = useState<OrganBoard | 'All'>('All');
  const [openCaseId, setOpenCaseId] = useState<string | null>(null);
  const [activeMeetingId, setActiveMeetingId] = useState<string | null>(null);

  const [cases, setCases] = useState<PatientCase[]>([]);
  const [archivedCases, setArchivedCases] = useState<PatientCase[]>([]);
  const [meetings, setMeetings] = useState<MdtMeeting[]>([]);
  const [archivedMeetings, setArchivedMeetings] = useState<MdtMeeting[]>([]);
  const [clinicians, setClinicians] = useState<Clinician[]>([]);
  const [activeClinician, setActiveClinician] = useState<Clinician | null>(null);
  const [tokenVersion, setTokenVersion] = useState<string | null>(null);
  const [authConfig, setAuthConfig] = useState({ demoMode: false, registrationOpen: false });

  const [loading, setLoading] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);
  const [newCaseOpen, setNewCaseOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const guided = useGuidedTour(activeClinician, !loading && !authModalOpen && !bootError);

  // Sync Tailwind v4 .dark class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  // Global Cmd/Ctrl + K Command Palette Shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Every read needs a session, so the workspace loads only after sign-in.
  const loadWorkspace = useCallback(async (actor: Clinician) => {
    const token = getAuthToken();
    // The master administrator oversees every board without clinical approval of their own.
    const reads = actor.accessApproved || actor.isAccessAdmin;
    if (!reads || actor.mustChangePassword) {
      setCases([]); setArchivedCases([]); setMeetings([]); setArchivedMeetings([]);
      setOpenCaseId(null); setActiveMeetingId(null);
      return;
    }
    const [cliniciansRes, casesRes, archivedRes, meetingsRes, archivedMeetingsRes, metaRes] = await Promise.all([
      api.getClinicians(),
      api.getCases(),
      api.getArchivedCases(),
      api.getMeetings(),
      api.getArchivedMeetings(),
      api.getMeta(),
    ]);
    if (getAuthToken() !== token) return;
    const metaKey = JSON.stringify(metaRes);
    if (metaKey !== metaKeyRef.current) {
      metaKeyRef.current = metaKey;
      setBoardRegistry(metaRes.boards);
      setPlatformSettings(metaRes.settings);
    }
    setClinicians(cliniciansRes.clinicians);
    setCases(casesRes.cases);
    setArchivedCases(archivedRes.cases);
    setMeetings(meetingsRes.meetings);
    setArchivedMeetings(archivedMeetingsRes.meetings);
    const live = preferredLive(meetingsRes.meetings) ?? meetingsRes.meetings[0];
    setActiveMeetingId((previous) => meetingsRes.meetings.some((item) => item.id === previous) ? previous : live?.id ?? null);
    setOpenCaseId((previous) => [...casesRes.cases, ...archivedRes.cases].some((item) => item.id === previous) ? previous : null);
  }, []);

  // Bootstrap: demo servers sign in automatically; production asks the clinician to sign in
  useEffect(() => {
    let mounted = true;
    const init = async () => {
      try {
        const config = await api.getAuthConfig();
        if (!mounted) return;
        setAuthConfig(config);
        if (!config.demoMode) {
          setAuthModalOpen(true);
          return;
        }
        const sessionRes = await api.startDemoSession('clin-med-01');
        if (!mounted) return;
        setAuthToken(sessionRes.token);
        setActiveClinician(sessionRes.clinician);
        setTokenVersion(sessionRes.token);
        await loadWorkspace(sessionRes.clinician);
      } catch (err) {
        if (mounted) {
          setBootError(err instanceof Error ? err.message : 'Unable to connect to OncoBoard server.');
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };
    void init();
    return () => {
      mounted = false;
    };
  }, [loadWorkspace]);

  // Drops every clinical record from memory and returns to the sign-in prompt.
  const handleSignedOut = useCallback(() => {
    setActiveClinician(null);
    setTokenVersion(null);
    setCases([]);
    setArchivedCases([]);
    setMeetings([]);
    setArchivedMeetings([]);
    setClinicians([]);
    setOpenCaseId(null);
    setActiveMeetingId(null);
    setActiveSection('registry');
    setAuthModalOpen(true);
  }, []);

  useEffect(() => {
    setSessionExpiredHandler(() => {
      handleSignedOut();
      pushToast({
        title: 'Session expired',
        description: 'Sign in again to continue. Saved work is unaffected.',
        variant: 'warning',
      });
    });
    return () => setSessionExpiredHandler(null);
  }, [handleSignedOut, pushToast]);

  useEffect(() => {
    if (!activeClinician) return;
    // Each refresh reloads the whole workspace, and Hostinger's edge rate-limits the Cloudflare proxy address,
    // so poll every 2 minutes, skip hidden tabs, and never overlap a refresh still in flight.
    let busy = false;
    const refreshAccess = () => {
      if (busy) return;
      busy = true;
      void api.getSession().then(({ clinician }) => loadWorkspace(clinician)).catch(() => undefined).finally(() => { busy = false; });
    };
    const poll = () => { if (!document.hidden) refreshAccess(); };
    window.addEventListener('oncoboard-access-changed', refreshAccess);
    const timer = window.setInterval(poll, 120000);
    return () => {
      window.removeEventListener('oncoboard-access-changed', refreshAccess);
      window.clearInterval(timer);
    };
  }, [activeClinician?.id, loadWorkspace]);

  const canCreate = Boolean(activeClinician && !activeClinician.mustChangePassword && isCoordinator(activeClinician));
  const cliniciansAllowed = Boolean(activeClinician && canManageClinicians(activeClinician));
  const auditAllowed = Boolean(activeClinician && canAudit(activeClinician));
  const adminAllowed = Boolean(activeClinician?.isAccessAdmin && !activeClinician.mustChangePassword);
  const pendingApprovals = adminAllowed ? clinicians.filter((item) => !item.accessApproved && !item.disabledAt && !item.isAccessAdmin).length : 0;
  const overseesBoards = adminAllowed ? allBoardNames() : (activeClinician?.boards ?? []);
  const tourAllowed = Boolean(activeClinician && !activeClinician.mustChangePassword && (activeClinician.accessApproved || activeClinician.isAccessAdmin));

  // A guided tour may open a dossier for the user: one they lead, else one still open to contributions, else any.
  const handleTourOpenCase = (kind: 'any' | 'editable' | 'led') => {
    const open = cases.filter((item) => item.status !== 'Consensus Reached');
    const pick = (kind === 'led' ? open.find((item) => item.leadClinicianId === activeClinician?.id) : undefined)
      ?? (kind === 'any' ? undefined : open[0]) ?? cases[0];
    if (!pick) return false;
    setOpenCaseId(pick.id);
    setActiveSection('registry');
    return true;
  };

  const handleTourEnd = (completed: boolean) => {
    if (completed && guided.tour) {
      pushToast({ title: 'Tour completed', description: `${guided.tour.title} is ticked in your Guided Tour list.`, variant: 'info' });
    }
    guided.end(completed);
  };

  const handleToggleTheme = useCallback(() => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    pushToast({
      title: next === 'dark' ? 'Dark Radiology Mode enabled' : 'Clinical Light Mode enabled',
      description:
        next === 'dark'
          ? 'Low-glare reading-room palette active.'
          : 'High-contrast daylight consultation palette active.',
      variant: 'info',
      durationMs: 2600,
    });
  }, [theme, pushToast]);

  const handleSelectSection = (section: ActiveNavSection) => {
    if ((section === 'audit' && !auditAllowed) || (section === 'clinicians' && !cliniciansAllowed) || (section === 'admin' && !adminAllowed)) return;
    setActiveSection(section);
    setOpenCaseId(null);
  };

  const handleOpenCase = (caseId: string) => {
    setOpenCaseId(caseId);
    setActiveSection('registry');
  };

  const handleEnterLiveMeeting = (meetingId: string) => {
    setActiveMeetingId(meetingId);
    setOpenCaseId(null);
    setActiveSection('live-board');
  };

  const handleCaseCreated = (created: PatientCase) => {
    setCases((prev) => [created, ...prev]);
    setOpenCaseId(created.id);
    setActiveSection('registry');
  };

  const handleCaseUpdated = (updated: PatientCase) => {
    setCases((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
  };

  const handleCaseArchived = (archived: PatientCase) => {
    setCases((prev) => prev.filter((c) => c.id !== archived.id));
    setArchivedCases((prev) => [archived, ...prev]);
    setOpenCaseId(null);
  };

  const handleCaseRestored = (restored: PatientCase) => {
    setArchivedCases((prev) => prev.filter((c) => c.id !== restored.id));
    setCases((prev) => [restored, ...prev]);
  };

  const handleMeetingArchived = (archived: MdtMeeting) => {
    setMeetings((prev) => prev.filter((m) => m.id !== archived.id));
    setArchivedMeetings((prev) => [archived, ...prev]);
    setActiveMeetingId((prev) => (prev === archived.id ? null : prev));
  };

  const handleMeetingRestored = (restored: MdtMeeting) => {
    setArchivedMeetings((prev) => prev.filter((m) => m.id !== restored.id));
    setMeetings((prev) =>
      [...prev, restored].sort((a, b) => a.scheduledStart.localeCompare(b.scheduledStart)),
    );
  };

  const handleMeetingCreated = (created: MdtMeeting) => {
    setMeetings((prev) =>
      [...prev, created].sort((a, b) => a.scheduledStart.localeCompare(b.scheduledStart)),
    );
  };

  const handleMeetingUpdated = (updated: MdtMeeting) => {
    // A slow response must not overwrite a newer meeting that a live update already delivered.
    setMeetings((prev) => prev.map((m) => (m.id === updated.id && updated.revision >= m.revision ? updated : m)));
  };

  const handleExecuteCommand = useCallback(
    (action: CommandActionPayload) => {
      switch (action.type) {
        case 'open-case':
          setOpenCaseId(action.caseId);
          setActiveSection('registry');
          break;
        case 'open-meeting':
          setActiveMeetingId(action.meetingId);
          setOpenCaseId(null);
          setActiveSection('live-board');
          break;
        case 'navigate-section':
          if ((action.section === 'audit' && !auditAllowed) || (action.section === 'clinicians' && !cliniciansAllowed) || (action.section === 'admin' && !adminAllowed)) break;
          setActiveSection(action.section);
          setOpenCaseId(null);
          break;
        case 'filter-board':
          setSelectedOrgan(action.board);
          setOpenCaseId(null);
          if (activeSection !== 'analytics') setActiveSection('registry');
          break;
        case 'new-case':
          if (canCreate) setNewCaseOpen(true);
          break;
        case 'toggle-theme':
          handleToggleTheme();
          break;
        case 'open-tour':
          guided.openHub();
          break;
        case 'open-auth':
          setAuthModalOpen(true);
          break;
      }
    },
    [activeSection, handleToggleTheme, canCreate, auditAllowed, cliniciansAllowed, adminAllowed, guided.openHub],
  );

  const activeMeeting =
    meetings.find((m) => m.id === activeMeetingId) ??
    preferredLive(meetings) ??
    meetings[0] ??
    null;

  const activeCaseForBreadcrumb = openCaseId ? cases.find((c) => c.id === openCaseId) : null;

  let breadcrumbParent = 'OncoBoard MDT';
  let breadcrumbCurrent = 'Case Registry';
  let activeBoardAccent: BoardColorKey | null = selectedOrgan !== 'All' ? selectedOrgan : null;

  if (openCaseId && activeCaseForBreadcrumb) {
    breadcrumbParent = `${activeCaseForBreadcrumb.organBoard} Board`;
    breadcrumbCurrent = `${activeCaseForBreadcrumb.mrn} — Patient Dossier`;
    activeBoardAccent = activeCaseForBreadcrumb.organBoard;
  } else if (activeSection === 'analytics') {
    breadcrumbParent = 'Clinical Intelligence';
    breadcrumbCurrent =
      selectedOrgan === 'All' ? 'Clinical Analytics' : `Clinical Analytics · ${selectedOrgan} Board`;
  } else if (activeSection === 'meetings') {
    breadcrumbParent = 'Coordination';
    breadcrumbCurrent = 'Board Schedule';
    activeBoardAccent = 'Multi-Organ';
  } else if (activeSection === 'live-board') {
    breadcrumbParent = 'Live Session';
    breadcrumbCurrent = activeMeeting?.title ?? 'Live Board Room';
    activeBoardAccent = activeMeeting?.organBoard ?? 'Multi-Organ';
  } else if (activeSection === 'clinicians') {
    breadcrumbParent = 'Administration';
    breadcrumbCurrent = 'Clinicians';
    activeBoardAccent = null;
  } else if (activeSection === 'admin') {
    breadcrumbParent = 'Administration';
    breadcrumbCurrent = 'Platform Control';
    activeBoardAccent = null;
  } else if (activeSection === 'audit') {
    breadcrumbParent = 'Governance';
    breadcrumbCurrent = 'Audit & Database';
    activeBoardAccent = null;
  } else if (selectedOrgan !== 'All') {
    breadcrumbParent = 'Case Registry';
    breadcrumbCurrent = `${selectedOrgan} Oncology Board`;
  }

  const pageViewKey = openCaseId ? `case-${openCaseId}` : `section-${activeSection}`;

  return (
    <div className="min-h-screen flex bg-canvas text-ink transition-colors duration-200">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={handleSelectSection}
        cases={cases}
        selectedOrganFilter={selectedOrgan}
        onSelectOrganFilter={(board) => {
          setSelectedOrgan(board);
          setOpenCaseId(null);
        }}
        clinician={activeClinician}
        onOpenAuthModal={() => setAuthModalOpen(true)}
        onOpenCommandPalette={() => setCommandPaletteOpen(true)}
        onOpenGuidedTour={tourAllowed ? guided.openHub : undefined}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        hasLiveMeeting={meetings.some((m) => m.roomStatus === 'Live')}
        pendingApprovals={pendingApprovals}
        institutionName={platform.institutionName}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <TopBar
          breadcrumbParent={breadcrumbParent}
          breadcrumbCurrent={breadcrumbCurrent}
          activeBoardAccent={activeBoardAccent}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          onOpenNewCase={canCreate ? () => setNewCaseOpen(true) : undefined}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
        />

        {activeClinician && platform.announcement.active && platform.announcement.text && (
          <div
            role="status"
            className={`no-print flex items-start gap-2 px-4 sm:px-6 py-2.5 border-b text-xs ${platform.announcement.level === 'warning'
              ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'
              : 'bg-sky-50 dark:bg-sky-950/30 border-sky-200 dark:border-sky-800 text-sky-800 dark:text-sky-300'}`}
          >
            {platform.announcement.level === 'warning'
              ? <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" aria-hidden="true" />
              : <Info className="h-3.5 w-3.5 mt-0.5 shrink-0" aria-hidden="true" />}
            <p className="leading-relaxed">{platform.announcement.text}</p>
          </div>
        )}

        <main className="flex-1 min-w-0">
          {bootError ? (
            <div className="p-6 max-w-xl mx-auto mt-10 rounded-lg bg-panel border border-rose-300 dark:border-rose-800 space-y-2">
              <h2 className="font-display text-base font-semibold text-rose-700 dark:text-rose-400">
                Clinical Server Connection Error
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300">{bootError}</p>
            </div>
          ) : !activeClinician && !loading ? (
            <div className="py-12 px-6 text-center">
              <p className="text-sm font-medium text-ink">Sign in to open the Case Registry</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Cases, meetings and votes are available to signed-in clinicians only.
              </p>
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-blue-700 hover:bg-blue-800 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-50"
              >
                Sign In
              </button>
            </div>
          ) : activeClinician?.mustChangePassword ? (
            <section aria-label="Account setup" className="mx-4 mt-6 rounded-lg bg-panel border border-hairline p-5 space-y-4">
              <h2 className="font-display text-sm font-semibold text-ink">Change Temporary Password</h2>
              <button type="button" className={SECONDARY_BUTTON} onClick={() => setAuthModalOpen(true)}>Open My Account</button>
              {GUIDES_PUBLISHED && (
                <p><a href={GETTING_STARTED_HREF} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300 hover:text-blue-700 dark:hover:text-sky-400 font-medium transition-colors">Read the Getting Started guide (PDF)</a></p>
              )}
            </section>
          ) : activeSection === 'admin' && adminAllowed && activeClinician ? (
            <AdminView
              key={activeClinician.id}
              actor={activeClinician}
              onChanged={() => void api.getSession().then(({ clinician }) => loadWorkspace(clinician)).catch(() => undefined)}
              onOpenSection={handleSelectSection}
            />
          ) : activeSection === 'clinicians' && cliniciansAllowed && activeClinician ? (
            <CliniciansView key={activeClinician.id} actor={activeClinician} onChanged={() => void loadWorkspace(activeClinician).catch(() => undefined)} />
          ) : activeClinician && !activeClinician.accessApproved && !activeClinician.isAccessAdmin && activeSection !== 'audit' ? (
            <section aria-label="Account access" className="mx-4 mt-6 rounded-lg bg-panel border border-hairline p-5 space-y-4">
              <h2 className="font-display text-sm font-semibold text-ink">Clinical access pending</h2>
              <p className="text-xs text-ink-muted">An access administrator must approve your specialty and assign a board.</p>
              <button type="button" className={SECONDARY_BUTTON} onClick={() => setAuthModalOpen(true)}>Open Account</button>
              {GUIDES_PUBLISHED && (
                <p><a href={GETTING_STARTED_HREF} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300 hover:text-blue-700 dark:hover:text-sky-400 font-medium transition-colors">Read the Getting Started guide (PDF)</a></p>
              )}
            </section>
          ) : (
            <PageTransition viewKey={pageViewKey}>
              {openCaseId && [...cases, ...archivedCases].some((item) => item.id === openCaseId) ? (
                <CaseDossierView
                  key={openCaseId + tokenVersion}
                  caseId={openCaseId}
                  clinician={activeClinician!}
                  clinicians={clinicians}
                  tokenVersion={tokenVersion}
                  onBack={() => setOpenCaseId(null)}
                  onCaseUpdated={handleCaseUpdated}
                  onCaseArchived={handleCaseArchived}
                />
              ) : activeSection === 'registry' ? (
                <DashboardView
                  clinician={activeClinician}
                  cases={cases}
                  archivedCases={archivedCases}
                  onCaseRestored={handleCaseRestored}
                  meetings={meetings}
                  selectedOrgan={selectedOrgan}
                  onSelectOrgan={setSelectedOrgan}
                  onOpenCase={handleOpenCase}
                  onEnterLiveMeeting={handleEnterLiveMeeting}
                  onOpenNewCase={canCreate ? () => setNewCaseOpen(true) : undefined}
                  onOpenSchedule={() => handleSelectSection('meetings')}
                  loading={loading}
                />
              ) : activeSection === 'analytics' ? (
                <ClinicalAnalyticsView
                  canExport={canCreate || adminAllowed}
                  permittedBoards={overseesBoards}
                  cases={cases}
                  meetings={meetings}
                  theme={theme}
                  selectedOrgan={selectedOrgan !== 'All' && overseesBoards.includes(selectedOrgan) ? selectedOrgan : 'All'}
                  onSelectOrgan={setSelectedOrgan}
                  onOpenBoardInRegistry={(board) => {
                    setSelectedOrgan(board);
                    setOpenCaseId(null);
                    setActiveSection('registry');
                  }}
                  loading={loading}
                />
              ) : activeSection === 'meetings' ? (
                <MeetingsView
                  clinician={activeClinician!}
                  clinicians={clinicians}
                  meetings={meetings}
                  cases={cases}
                  onMeetingCreated={handleMeetingCreated}
                  onMeetingUpdated={handleMeetingUpdated}
                  archivedMeetings={archivedMeetings}
                  onMeetingArchived={handleMeetingArchived}
                  onMeetingRestored={handleMeetingRestored}
                  onEnterLiveRoom={handleEnterLiveMeeting}
                  loading={loading}
                />
              ) : activeSection === 'live-board' && activeMeeting && activeClinician?.accessApproved ? (
                <LiveBoardRoom
                  key={activeMeeting.id + tokenVersion}
                  meeting={activeMeeting}
                  clinicians={clinicians}
                  cases={cases}
                  clinician={activeClinician}
                  tokenVersion={tokenVersion}
                  onCaseUpdated={handleCaseUpdated}
                  onMeetingUpdated={handleMeetingUpdated}
                  onOpenFullDossier={handleOpenCase}
                />
              ) : activeSection === 'live-board' ? (
                <section aria-label="Live Board Room" className="mx-4 mt-6 rounded-lg bg-panel border border-hairline py-12 px-6 text-center">
                  {loading ? (
                    <div className="animate-pulse space-y-3 flex flex-col items-center" aria-busy="true">
                      <div className="h-4 w-48 bg-slate-200 dark:bg-slate-800 rounded" />
                      <div className="h-4 w-72 max-w-full bg-slate-200 dark:bg-slate-800 rounded" />
                    </div>
                  ) : (
                    <>
                      <p className="text-sm font-medium text-ink">{activeClinician?.accessApproved ? 'No board meeting available' : 'The live room is for clinicians'}</p>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{activeClinician?.accessApproved ? 'Schedule a tumour board in Board Schedule to open its live room.' : 'Review sessions and agendas in Board Schedule. Voting and sign-off happen in the live room.'}</p>
                      <button type="button" className={`mt-4 ${SECONDARY_BUTTON}`} onClick={() => handleSelectSection('meetings')}>Open Board Schedule</button>
                    </>
                  )}
                </section>
              ) : (
                activeSection === 'audit' && auditAllowed ? <AuditAndInfraView showSystem={Boolean(activeClinician?.isAccessAdmin)} /> : null
              )}
            </PageTransition>
          )}
        </main>
      </div>

      <NewCaseModal
        key={activeClinician?.id}
        boards={(activeClinician?.boards ?? []).filter(isActiveBoard)}
        clinicians={clinicians}
        open={newCaseOpen && canCreate}
        onClose={() => setNewCaseOpen(false)}
        onCreated={handleCaseCreated}
      />

      <ClinicianAuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        clinicians={clinicians}
        activeClinician={activeClinician}
        demoMode={authConfig.demoMode}
        registrationOpen={authConfig.registrationOpen}
        onSignedOut={handleSignedOut}
        onAuthenticated={(clinician, token) => {
          setActiveClinician(clinician);
          setTokenVersion(token);
          setOpenCaseId(null);
          setSelectedOrgan('All');
          setCases([]); setArchivedCases([]); setMeetings([]); setArchivedMeetings([]); setClinicians([]);
          setActiveSection(clinician.isAccessAdmin && !clinician.mustChangePassword ? 'admin'
            : clinician.accessApproved && clinician.isChair && !clinician.mustChangePassword ? 'meetings' : 'registry');
          setBootError(null);
          // Without this the empty registry text shows for the several seconds the first load takes.
          setLoading(true);
          loadWorkspace(clinician)
            .catch((err) => setBootError(err instanceof Error ? err.message : 'Unable to load the clinical workspace.'))
            .finally(() => setLoading(false));
        }}
      />

      <CommandPalette
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        cases={cases}
        meetings={meetings}
        theme={theme}
        clinician={activeClinician}
        demoMode={authConfig.demoMode}
        onExecute={handleExecuteCommand}
      />

      {activeClinician && tourAllowed && (
        <TourHub
          mode={guided.mode}
          clinician={activeClinician}
          done={guided.done}
          onStart={guided.start}
          onClose={guided.closeHub}
          onAnswerOffer={guided.answerOffer}
          onReset={guided.reset}
        />
      )}
      {activeClinician && tourAllowed && guided.mode === 'running' && guided.tour && (
        <GuidedTour
          key={guided.tour.id}
          tour={guided.tour}
          clinician={activeClinician}
          onNavigate={handleSelectSection}
          onOpenCase={handleTourOpenCase}
          onMobileMenu={setMobileMenuOpen}
          onEnd={handleTourEnd}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ToastProvider>
        <OncoBoardShell />
      </ToastProvider>
    </MotionConfig>
  );
}
