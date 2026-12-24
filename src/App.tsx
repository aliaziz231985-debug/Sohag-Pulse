import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GoogleGlyph } from './components/GoogleGlyph';
import { NotificationPermissionPrompt } from './components/NotificationPermissionPrompt';
import { RouteGuard } from './components/RouteGuard';
import { TestAccountBanner } from './components/TestAccountBanner';
import {
  Button,
  Modal,
  Select,
  SkeletonPageShell,
  Textarea,
  ToastViewport,
} from './components/ui';
import { AuthProvider, resolveAuthorizedRoute, useAuth } from './hooks/useAuth';
import { useLanguage } from './hooks/useLanguage';
import { NotificationProvider, useNotifications } from './hooks/useNotifications';
import { useTheme } from './hooks/useTheme';
import { ToastProvider, useToast } from './hooks/useToast';
import type { AdminSection } from './layouts/AdminLayout';
import type { DepartmentSection } from './layouts/DepartmentLayout';
import { PublicLayout } from './layouts/PublicLayout';
import { getTranslations } from './localization';
import type { CitizenTab } from './pages/CitizenPortalPage';
import { LandingPage } from './pages/LandingPage';
import { SAMPLE_CATEGORIES, SOHAG_CENTERS } from './services/previewData';
import type { AppShellRoute, IssueCategoryId, Language } from './types';

const AdminLayout = lazy(() =>
  import('./layouts/AdminLayout').then((m) => ({ default: m.AdminLayout }))
);
const CitizenLayout = lazy(() =>
  import('./layouts/CitizenLayout').then((m) => ({ default: m.CitizenLayout }))
);
const DepartmentLayout = lazy(() =>
  import('./layouts/DepartmentLayout').then((m) => ({ default: m.DepartmentLayout }))
);
const AccountStatusPage = lazy(() =>
  import('./pages/AccountStatusPage').then((m) => ({ default: m.AccountStatusPage }))
);
const AccountTypePage = lazy(() =>
  import('./pages/AccountTypePage').then((m) => ({ default: m.AccountTypePage }))
);
const CitizenPortalPage = lazy(() =>
  import('./pages/CitizenPortalPage').then((m) => ({ default: m.CitizenPortalPage }))
);
const DepartmentDashboardPage = lazy(() =>
  import('./pages/DepartmentDashboardPage').then((m) => ({ default: m.DepartmentDashboardPage }))
);
const OfficialRequestPage = lazy(() =>
  import('./pages/OfficialRequestPage').then((m) => ({ default: m.OfficialRequestPage }))
);
const PublicAnalyticsMapPage = lazy(() =>
  import('./pages/PublicAnalyticsMapPage').then((m) => ({ default: m.PublicAnalyticsMapPage }))
);
const SuperAdminQueuePage = lazy(() =>
  import('./pages/SuperAdminQueuePage').then((m) => ({ default: m.SuperAdminQueuePage }))
);
const UiKitPage = lazy(() =>
  import('./pages/UiKitPage').then((m) => ({ default: m.UiKitPage }))
);

function RouteLoadingFallback() {
  return <SkeletonPageShell />;
}

interface SohagPulseAppProps {
  language: Language;
  toggleLanguage: () => void;
}

function SohagPulseApp({ language, toggleLanguage }: SohagPulseAppProps) {
  const { theme, toggleTheme } = useTheme();
  const { showToast } = useToast();
  const { registerDeepLinkHandler } = useNotifications();
  const {
    firebaseUser,
    profile,
    isAdminRecord,
    testAccountMode,
    activeMockOfficialCategory,
    enterTestAccount,
    isBusy,
    authError,
    clearError,
    signIn,
  } = useAuth();
  const t = getTranslations(language);

  const [route, setRoute] = useState<AppShellRoute>('landing');
  const [citizenTab, setCitizenTab] = useState<CitizenTab>('home');
  const [departmentSection, setDepartmentSection] = useState<DepartmentSection>('overview');
  const [adminSection, setAdminSection] = useState<AdminSection>('queue');
  const [adminInitialDept, setAdminInitialDept] = useState<IssueCategoryId | undefined>(undefined);
  const [deepLinkReportId, setDeepLinkReportId] = useState<string | null>(null);
  const [deepLinkReportTab, setDeepLinkReportTab] = useState<'details' | 'chat'>('details');
  const [signInModalOpen, setSignInModalOpen] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportCenterId, setReportCenterId] = useState('sohag');
  const [reportCategory, setReportCategory] = useState<IssueCategoryId>('roads');
  const [reportSummary, setReportSummary] = useState('');

  const handleNavigate = useCallback((nextRoute: AppShellRoute) => {
    setRoute(nextRoute);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleNotificationDeepLink = useCallback((payload: {
    route?: AppShellRoute;
    tab?: string;
    reportId?: string;
    issueId?: string;
    modalTab?: 'details' | 'chat';
  }) => {
    const nextModalTab: 'details' | 'chat' = payload.modalTab === 'chat' ? 'chat' : 'details';
    if (payload.route === 'citizen') {
      if (payload.tab === 'my-reports' || payload.tab === 'report' || payload.tab === 'profile' || payload.tab === 'home') {
        setCitizenTab(payload.tab);
      } else if (payload.reportId) {
        setCitizenTab('my-reports');
      }
      if (payload.reportId) {
        setDeepLinkReportId(payload.reportId);
        setDeepLinkReportTab(nextModalTab);
      }
      handleNavigate('citizen');
      return;
    }
    if (payload.route === 'department') {
      if (
        payload.tab === 'overview' ||
        payload.tab === 'incoming' ||
        payload.tab === 'priority' ||
        payload.tab === 'map' ||
        payload.tab === 'in_progress' ||
        payload.tab === 'resolved' ||
        payload.tab === 'analytics'
      ) {
        setDepartmentSection(payload.tab);
      } else if (payload.reportId) {
        setDepartmentSection('incoming');
      }
      if (payload.reportId) {
        setDeepLinkReportId(payload.reportId);
        setDeepLinkReportTab(nextModalTab);
      }
      handleNavigate('department');
      return;
    }
    if (payload.route === 'admin') {
      if (payload.tab) {
        setAdminSection(payload.tab as AdminSection);
      } else if (payload.reportId) {
        setAdminSection('reports');
      }
      if (payload.reportId) {
        setDeepLinkReportId(payload.reportId);
        setDeepLinkReportTab(nextModalTab);
      }
      handleNavigate('admin');
      return;
    }
    if (payload.route) {
      handleNavigate(payload.route);
    }
  }, [handleNavigate]);

  useEffect(() => {
    registerDeepLinkHandler(handleNotificationDeepLink);
  }, [registerDeepLinkHandler, handleNotificationDeepLink]);

  const handleGoogleSignIn = async () => {
    clearError();
    const nextRoute = await signIn();
    if (nextRoute) {
      setSignInModalOpen(false);
      handleNavigate(nextRoute);
    }
  };

  const handleOpenSignInModal = () => {
    clearError();
    if (firebaseUser) {
      handleNavigate(resolveAuthorizedRoute(firebaseUser, profile, isAdminRecord));
      return;
    }
    setSignInModalOpen(true);
  };

  const handleOpenReport = (centerId?: string, category?: IssueCategoryId) => {
    if (centerId) setReportCenterId(centerId);
    if (category) setReportCategory(category);

    if (firebaseUser) {
      if (isAdminRecord) {
        handleNavigate('admin');
        return;
      }
      if (!profile) {
        handleNavigate('onboarding');
        return;
      }
      if (profile.status === 'active') {
        if (profile.role === 'department_officer') {
          handleNavigate('department');
          return;
        }
        setCitizenTab('report');
        handleNavigate('citizen');
        return;
      }
      handleNavigate(resolveAuthorizedRoute(firebaseUser, profile, isAdminRecord));
      return;
    }
    clearError();
    setSignInModalOpen(true);
  };

  const handlePreviewSubmit = () => {
    setReportModalOpen(false);
    setReportSummary('');
    showToast({
      variant: 'info',
      title: t.modals.toastPreviewTitle,
      description: t.modals.toastPreviewBody,
    });
  };

  const renderPublicWrapped = (content: React.ReactNode) => (
    <PublicLayout
      language={language}
      theme={theme}
      onToggleLanguage={toggleLanguage}
      onToggleTheme={toggleTheme}
      onNavigate={handleNavigate}
      onSignInClick={handleOpenSignInModal}
    >
      {content}
    </PublicLayout>
  );

  const renderView = () => {
    if (route === 'onboarding') {
      return renderPublicWrapped(
        <RouteGuard
          route="onboarding"
          language={language}
          onNavigate={handleNavigate}
          onSignIn={() => setSignInModalOpen(true)}
        >
          <AccountTypePage language={language} onNavigate={handleNavigate} />
        </RouteGuard>
      );
    }

    if (route === 'official-request') {
      return renderPublicWrapped(
        <RouteGuard
          route="official-request"
          language={language}
          onNavigate={handleNavigate}
          onSignIn={() => setSignInModalOpen(true)}
        >
          <OfficialRequestPage language={language} onNavigate={handleNavigate} />
        </RouteGuard>
      );
    }

    if (route === 'pending-approval') {
      return renderPublicWrapped(
        <RouteGuard
          route="pending-approval"
          language={language}
          onNavigate={handleNavigate}
          onSignIn={() => setSignInModalOpen(true)}
        >
          <AccountStatusPage mode="pending" language={language} onNavigate={handleNavigate} />
        </RouteGuard>
      );
    }

    if (route === 'suspended') {
      return renderPublicWrapped(
        <RouteGuard
          route="suspended"
          language={language}
          onNavigate={handleNavigate}
          onSignIn={() => setSignInModalOpen(true)}
        >
          <AccountStatusPage
            mode="suspended"
            language={language}
            onNavigate={handleNavigate}
          />
        </RouteGuard>
      );
    }

    if (route === 'citizen') {
      return (
        <RouteGuard
          route="citizen"
          language={language}
          onNavigate={handleNavigate}
          onSignIn={() => setSignInModalOpen(true)}
        >
          <CitizenLayout
            language={language}
            theme={theme}
            onToggleLanguage={toggleLanguage}
            onToggleTheme={toggleTheme}
            onNavigate={handleNavigate}
            activeTab={citizenTab}
            onSelectTab={setCitizenTab}
            onOpenDeptConsole={(deptId) => {
              setAdminInitialDept(deptId);
              setDepartmentSection('incoming');
              handleNavigate('department');
            }}
            onNotificationDeepLink={handleNotificationDeepLink}
          >
            <CitizenPortalPage
              language={language}
              activeTab={citizenTab}
              onSelectTab={setCitizenTab}
              onNavigate={handleNavigate}
              initialReportId={deepLinkReportId}
              initialReportTab={deepLinkReportTab}
              onClearInitialReportId={() => setDeepLinkReportId(null)}
            />
          </CitizenLayout>
        </RouteGuard>
      );
    }

    if (route === 'department') {
      const effectiveDeptId =
        (testAccountMode === 'official_applicant' && activeMockOfficialCategory) ||
        adminInitialDept ||
        profile?.departmentId;
      const deptMeta = SAMPLE_CATEGORIES.find((c) => c.id === effectiveDeptId);
      return (
        <RouteGuard
          route="department"
          language={language}
          onNavigate={handleNavigate}
          onSignIn={() => setSignInModalOpen(true)}
        >
          <DepartmentLayout
            language={language}
            theme={theme}
            onToggleLanguage={toggleLanguage}
            onToggleTheme={toggleTheme}
            onNavigate={handleNavigate}
            activeSection={departmentSection}
            onSelectSection={setDepartmentSection}
            onOpenDeptConsole={(deptId) => {
              setAdminInitialDept(deptId);
              setDepartmentSection('incoming');
              handleNavigate('department');
            }}
            departmentName={deptMeta?.department[language]}
            onNotificationDeepLink={handleNotificationDeepLink}
          >
            <DepartmentDashboardPage
              language={language}
              activeSection={departmentSection}
              onSelectSection={setDepartmentSection}
              initialDepartmentId={adminInitialDept}
              initialReportId={deepLinkReportId}
              initialReportTab={deepLinkReportTab}
              onClearInitialReportId={() => setDeepLinkReportId(null)}
            />
          </DepartmentLayout>
        </RouteGuard>
      );
    }

    if (route === 'admin') {
      return (
        <RouteGuard
          route="admin"
          language={language}
          onNavigate={handleNavigate}
          onSignIn={() => setSignInModalOpen(true)}
        >
          <AdminLayout
            language={language}
            theme={theme}
            onToggleLanguage={toggleLanguage}
            onToggleTheme={toggleTheme}
            onNavigate={handleNavigate}
            activeSection={adminSection}
            onSelectSection={setAdminSection}
            onOpenDeptConsole={(deptId) => {
              setAdminInitialDept(deptId);
              setDepartmentSection('incoming');
              handleNavigate('department');
            }}
            onNotificationDeepLink={handleNotificationDeepLink}
          >
            <SuperAdminQueuePage
              language={language}
              activeSection={adminSection}
              onSelectSection={setAdminSection}
              onNavigate={handleNavigate}
              initialReportId={deepLinkReportId}
              initialReportTab={deepLinkReportTab}
              onClearInitialReportId={() => setDeepLinkReportId(null)}
              onOpenDeptConsole={(deptId) => {
                setAdminInitialDept(deptId);
                setDepartmentSection('incoming');
                handleNavigate('department');
              }}
            />
          </AdminLayout>
        </RouteGuard>
      );
    }

    return renderPublicWrapped(
      route === 'ui-kit' ? (
        <UiKitPage language={language} onNavigate={handleNavigate} />
      ) : route === 'analytics-map' ? (
        <PublicAnalyticsMapPage language={language} onNavigate={handleNavigate} />
      ) : (
        <LandingPage
          language={language}
          onReportClick={handleOpenReport}
          onNavigate={handleNavigate}
        />
      )
    );
  };

  const formattedAuthError =
    authError === 'auth/unauthorized-domain'
      ? t.auth.signInErrorDomain
      : authError === 'auth/popup-blocked'
        ? t.auth.errorPopupBlocked
        : authError
          ? t.auth.signInErrorGeneric
          : null;

  return (
    <>
      <TestAccountBanner
        language={language}
        mode={testAccountMode}
        activeCategory={activeMockOfficialCategory}
        activeRoute={route}
        onSwitchMode={(nextMode, targetRoute) => {
          enterTestAccount(nextMode);
          handleNavigate(targetRoute);
        }}
        onNavigate={handleNavigate}
        onExit={() => {
          enterTestAccount('none');
          setAdminInitialDept(undefined);
          setAdminSection('mock-officials');
          handleNavigate('admin');
        }}
      />
      <div key={route} className="animate-page-enter">
        <Suspense fallback={<RouteLoadingFallback />}>{renderView()}</Suspense>
      </div>

      {/* Google-Only Sign-In Modal */}
      <Modal
        open={signInModalOpen}
        onClose={() => {
          clearError();
          setSignInModalOpen(false);
        }}
        title={t.nav.signIn}
        description={t.auth.googleOnlyNotice}
        maxWidth="sm"
        footer={
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              clearError();
              setSignInModalOpen(false);
            }}
            disabled={isBusy}
          >
            {t.modals.reportCancel}
          </Button>
        }
      >
        <div className="space-y-4">
          {formattedAuthError && (
            <div
              role="alert"
              className="rounded-md border border-[#EABAB5] dark:border-[#5A2420] bg-[#FDEEEC] dark:bg-[#2A1514] px-3.5 py-2.5 text-xs text-[#9A251B] dark:text-[#F59C95]"
            >
              {formattedAuthError}
            </div>
          )}
          <Button
            variant="outline"
            size="lg"
            fullWidth
            disabled={isBusy}
            onClick={() => void handleGoogleSignIn()}
            className="bg-[#FFFFFF] dark:bg-[#1A100B]"
          >
            <GoogleGlyph className="h-5 w-5 shrink-0" />
            <span>{isBusy ? t.auth.signingIn : t.auth.continueWithGoogle}</span>
          </Button>
        </div>
      </Modal>

      {/* Report a Problem Preview Modal (kept for UI consistency) */}
      <Modal
        open={reportModalOpen}
        onClose={() => setReportModalOpen(false)}
        title={t.modals.reportTitle}
        description={t.modals.reportDescription}
        footer={
          <>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setReportModalOpen(false)}
            >
              {t.modals.reportCancel}
            </Button>
            <Button variant="accent" size="sm" onClick={handlePreviewSubmit}>
              {t.modals.reportSubmitPreview}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Select
            label={t.modals.reportCenterLabel}
            value={reportCenterId}
            onChange={(e) => setReportCenterId(e.target.value)}
            options={SOHAG_CENTERS.map((center) => ({
              value: center.id,
              label: center.name[language],
            }))}
          />
          <Select
            label={t.modals.reportCategoryLabel}
            value={reportCategory}
            onChange={(e) => setReportCategory(e.target.value as IssueCategoryId)}
            options={SAMPLE_CATEGORIES.map((category) => ({
              value: category.id,
              label: category.name[language],
            }))}
          />
          <Textarea
            label={t.modals.reportSummaryLabel}
            value={reportSummary}
            onChange={(e) => setReportSummary(e.target.value)}
            placeholder={t.modals.reportSummaryPlaceholder}
          />
        </div>
      </Modal>

      <NotificationPermissionPrompt language={language} route={route} />
      <ToastViewport />
    </>
  );
}

function AppWithNotifications() {
  const { language, toggleLanguage } = useLanguage();
  return (
    <NotificationProvider language={language}>
      <SohagPulseApp language={language} toggleLanguage={toggleLanguage} />
    </NotificationProvider>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <AppWithNotifications />
        </AuthProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
