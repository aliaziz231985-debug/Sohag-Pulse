import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, FilePlus2, Home, ListChecks, LogOut, Menu, User, X } from 'lucide-react';
import { BrandMark } from '../components/ui';
import { LanguageThemeControls } from '../components/LanguageThemeControls';
import { NotificationCenter } from '../components/NotificationCenter';
import { SidebarMockAccounts } from '../components/SidebarMockAccounts';
import { useAuth } from '../hooks/useAuth';
import { getTranslations } from '../localization';
import type { CitizenTab } from '../pages/CitizenPortalPage';
import { isSuperAdminEmail } from '../services/authService';
import type { AppShellRoute, IssueCategoryId, Language, Theme } from '../types';
import { cn } from '../utilities/cn';

interface CitizenLayoutProps {
  language: Language;
  theme: Theme;
  onToggleLanguage: () => void;
  onToggleTheme: () => void;
  onNavigate: (route: AppShellRoute) => void;
  activeTab?: CitizenTab;
  onSelectTab?: (tab: CitizenTab) => void;
  onOpenDeptConsole?: (categoryId: IssueCategoryId) => void;
  onNotificationDeepLink?: (payload: {
    route?: AppShellRoute;
    tab?: string;
    reportId?: string;
    issueId?: string;
    modalTab?: 'details' | 'chat';
  }) => void;
  children: React.ReactNode;
}

export function CitizenLayout({
  language,
  theme,
  onToggleLanguage,
  onToggleTheme,
  onNavigate,
  activeTab: controlledTab,
  onSelectTab,
  onOpenDeptConsole,
  onNotificationDeepLink,
  children,
}: CitizenLayoutProps) {
  const t = getTranslations(language);
  const { firebaseUser, isAdminRecord, logout } = useAuth();
  const [internalTab, setInternalTab] = useState<CitizenTab>('home');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const activeTab = controlledTab ?? internalTab;

  const canAccessMocks =
    isAdminRecord ||
    Boolean(firebaseUser?.emailVerified && isSuperAdminEmail(firebaseUser?.email));

  const setTab = (next: CitizenTab) => {
    setInternalTab(next);
    onSelectTab?.(next);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  const BackIcon = language === 'ar' ? ArrowRight : ArrowLeft;

  const items: Array<{
    id: CitizenTab;
    label: string;
    Icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'home', label: t.shells.citizen.nav.home, Icon: Home },
    { id: 'my-reports', label: t.shells.citizen.nav.myReports, Icon: ListChecks },
    { id: 'report', label: t.shells.citizen.nav.report, Icon: FilePlus2 },
    { id: 'profile', label: t.shells.citizen.nav.profile, Icon: User },
  ];

  const handleSignOut = async () => {
    setMobileMenuOpen(false);
    await logout();
    onNavigate('landing');
  };

  const renderAdminSidebarContent = () => (
    <div className="flex h-full flex-col bg-[#4A2C1D] dark:bg-[#26160E] text-[#FFFFFF]">
      <div className="flex h-16 items-center justify-between border-b border-white/15 px-4 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <BrandMark className="h-6 w-6 shrink-0" />
          <span className="text-sm font-bold text-[#FFFFFF] truncate">
            {t.shells.citizen.title}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden inline-flex h-10 w-10 items-center justify-center rounded-md text-[#F5F0E6] hover:bg-white/15 cursor-pointer shrink-0"
          aria-label={t.nav.closeMenu}
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto space-y-4 p-3" aria-label="Citizen Sidebar Navigation">
        <div className="space-y-1">
          <p className="px-3 text-xs font-medium text-[#D6C5AA]/75">
            {t.shells.citizen.title}
          </p>
          {items.map(({ id, label, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={cn(
                  'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors cursor-pointer',
                  active
                    ? 'bg-[#D6C5AA] text-[#23150E] font-semibold'
                    : 'text-[#F5F0E6] hover:bg-white/10 hover:text-white'
                )}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </div>

        <SidebarMockAccounts
          language={language}
          onNavigate={onNavigate}
          onOpenDeptConsole={onOpenDeptConsole}
          onItemSelect={() => setMobileMenuOpen(false)}
          showAdminReturn
        />
      </nav>

      <div className="border-t border-white/15 p-3 space-y-1 shrink-0">
        <button
          type="button"
          onClick={() => {
            setMobileMenuOpen(false);
            onNavigate('landing');
          }}
          className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-xs font-medium text-[#F5F0E6] hover:bg-white/12 hover:text-white transition-colors cursor-pointer"
        >
          <BackIcon className="h-3.5 w-3.5 shrink-0" />
          <span>{t.shells.backHome}</span>
        </button>
        <button
          type="button"
          onClick={handleSignOut}
          className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-xs font-medium text-[#F5F0E6] hover:bg-white/12 hover:text-white transition-colors cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{t.auth.signOut}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#FFFFFF] text-[#2B1910] dark:bg-[#150D09] dark:text-[#FFFFFF] pb-20 md:pb-0">
      {/* Persistent Desktop Sidebar for Super Admin Testing All Mock Accounts */}
      {canAccessMocks && (
        <aside className="hidden lg:flex lg:sticky lg:top-0 lg:h-dvh w-64 shrink-0 flex-col border-e border-[#3A2115] dark:border-[#5E3A28]">
          {renderAdminSidebarContent()}
        </aside>
      )}

      {/* Slide-out Drawer on Tablet/Mobile when Admin */}
      {canAccessMocks && mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex bg-[#2B1910]/65 backdrop-blur-[2px] animate-fade-in"
          onClick={() => setMobileMenuOpen(false)}
        >
          <aside
            className="w-[272px] max-w-[85vw] h-full border-e border-[#3A2115] dark:border-[#5E3A28] shadow-xl animate-drawer-start"
            onClick={(e) => e.stopPropagation()}
          >
            {renderAdminSidebarContent()}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Desktop & Mobile Top Navigation */}
        <header className="sticky top-0 z-40 border-b border-[#D6C5AA]/35 bg-[#4A2C1D] dark:bg-[#2E1A10] text-[#FFFFFF]">
          <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 sm:gap-4 px-3 sm:px-6">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              {canAccessMocks ? (
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(true)}
                  aria-label={t.nav.openMenu}
                  aria-expanded={mobileMenuOpen}
                  className="lg:hidden inline-flex h-10 w-10 items-center justify-center rounded-md text-[#FFFFFF] hover:bg-white/15 cursor-pointer shrink-0"
                >
                  <Menu className="h-5 w-5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onNavigate('landing')}
                  className="inline-flex h-9 w-9 sm:h-8 sm:w-8 items-center justify-center rounded-md text-[#F5F0E6] hover:bg-white/15 hover:text-white transition-colors shrink-0 cursor-pointer"
                  aria-label={t.shells.backHome}
                  title={t.shells.backHome}
                >
                  <BackIcon className="h-4 w-4" />
                </button>
              )}
              <BrandMark className={cn('h-6 w-6 shrink-0', canAccessMocks && 'lg:hidden')} />
              <span className="text-sm font-bold text-[#FFFFFF] truncate">
                {t.shells.citizen.title}
              </span>
            </div>

            <nav
              className={cn(
                'hidden items-center gap-1',
                canAccessMocks ? 'md:flex lg:hidden' : 'md:flex'
              )}
              aria-label="Citizen Portal"
            >
              {items.map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer',
                    activeTab === id
                      ? 'bg-[#D6C5AA] text-[#2B1910] font-semibold'
                      : 'text-[#F5F0E6] hover:bg-white/15 hover:text-white'
                  )}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              ))}
            </nav>

            <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
              <NotificationCenter language={language} onDeepLink={onNotificationDeepLink} />
              <LanguageThemeControls
                language={language}
                theme={theme}
                onToggleLanguage={onToggleLanguage}
                onToggleTheme={onToggleTheme}
              />
              <button
                type="button"
                onClick={handleSignOut}
                aria-label={t.auth.signOut}
                title={t.auth.signOut}
                className="hidden sm:inline-flex h-9 w-9 items-center justify-center rounded-md text-[#F5F0E6] hover:bg-white/15 hover:text-white transition-colors shrink-0 cursor-pointer"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
              </button>
              {!canAccessMocks && (
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen((prev) => !prev)}
                  aria-label={mobileMenuOpen ? t.nav.closeMenu : t.nav.openMenu}
                  aria-expanded={mobileMenuOpen}
                  className="inline-flex md:hidden h-10 w-10 items-center justify-center rounded-md text-[#FFFFFF] hover:bg-white/15 transition-colors shrink-0 cursor-pointer"
                >
                  {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
                </button>
              )}
            </div>
          </div>

          {/* Standard Citizen Mobile Drawer */}
          {!canAccessMocks && mobileMenuOpen && (
            <>
              <div
                className="fixed inset-0 top-14 z-30 md:hidden bg-[#2B1910]/50 backdrop-blur-[1px] animate-fade-in"
                onClick={() => setMobileMenuOpen(false)}
                aria-hidden="true"
              />
              <div className="md:hidden relative z-40 border-t border-[#D6C5AA]/30 bg-[#3A2115] dark:bg-[#23130B] px-4 py-4 space-y-3 shadow-xl animate-drawer-down">
                <nav className="flex flex-col space-y-1" aria-label="Mobile Citizen Menu">
                  {items.map(({ id, label, Icon }) => {
                    const active = activeTab === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setTab(id)}
                        className={cn(
                          'flex w-full items-center gap-2.5 rounded-md px-3 py-2.5 text-sm font-medium transition-colors cursor-pointer',
                          active
                            ? 'bg-[#D6C5AA] text-[#2B1910] font-semibold'
                            : 'text-[#FFFFFF] hover:bg-white/10'
                        )}
                      >
                        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </nav>

                <div className="border-t border-white/15 pt-3 flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onNavigate('landing');
                    }}
                    className="flex w-full items-center gap-2 rounded-md px-3 py-2.5 text-sm font-medium text-[#F5F0E6] hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    <BackIcon className="h-4 w-4 shrink-0" />
                    <span>{t.shells.backHome}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="flex w-full items-center gap-2 rounded-md border border-[#F5F0E6]/35 px-3 py-2.5 text-sm font-medium text-[#FFFFFF] hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{t.auth.signOut}</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 sm:px-6 py-6 sm:py-8">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile Citizen Navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 h-16 border-t border-[#D6C5AA]/35 bg-[#4A2C1D] dark:bg-[#2E1A10]"
      >
        <div className="grid h-full grid-cols-4">
          {items.map(({ id, label, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={cn(
                  'flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors cursor-pointer',
                  active
                    ? 'text-[#D6C5AA] font-semibold'
                    : 'text-[#F5F0E6]/85'
                )}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span className="truncate max-w-[76px]">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
