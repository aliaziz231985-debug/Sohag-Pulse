import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, FilePlus2, Home, ListChecks, LogOut, Menu, User, X } from 'lucide-react';
import { BrandMark } from '../components/ui';
import { EmergencyHotlinesMenu } from '../components/EmergencyHotlinesMenu';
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

  const activeIndex = Math.max(
    0,
    items.findIndex((item) => item.id === activeTab)
  );

  const desktopNavRef = useRef<HTMLElement | null>(null);
  const desktopPillRef = useRef<HTMLSpanElement | null>(null);
  const desktopTabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const mobileTrackRef = useRef<HTMLDivElement | null>(null);
  const mobilePillRef = useRef<HTMLSpanElement | null>(null);
  const [lensPulseKey, setLensPulseKey] = useState(0);
  const [isDraggingNav, setIsDraggingNav] = useState(false);
  const dragStartIndexRef = useRef<number>(activeIndex);
  const dragStartXRef = useRef<number>(0);
  const dragMovedRef = useRef(false);
  const dragPointerIdRef = useRef<number | null>(null);

  useEffect(() => {
    setLensPulseKey((k) => k + 1);
  }, [activeIndex]);

  useEffect(() => {
    const syncDesktopPill = () => {
      const navEl = desktopNavRef.current;
      const pillEl = desktopPillRef.current;
      const activeEl = desktopTabRefs.current[activeIndex];
      if (!navEl || !pillEl || !activeEl) return;

      const navRect = navEl.getBoundingClientRect();
      const tabRect = activeEl.getBoundingClientRect();
      if (tabRect.width === 0) return;

      const offsetX = tabRect.left - navRect.left;
      pillEl.style.width = `${tabRect.width + 6}px`;
      pillEl.style.transform = `translate3d(${offsetX - 3}px, 0, 0)`;
      pillEl.style.opacity = '1';
    };

    syncDesktopPill();
    const rafId = window.requestAnimationFrame(syncDesktopPill);
    window.addEventListener('resize', syncDesktopPill);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', syncDesktopPill);
    };
  }, [activeIndex, language, canAccessMocks]);

  const mobileSlideClasses = [
    'translate-x-0 rtl:translate-x-0',
    'translate-x-full rtl:-translate-x-full',
    'translate-x-[200%] rtl:-translate-x-[200%]',
    'translate-x-[300%] rtl:-translate-x-[300%]',
  ][activeIndex] ?? 'translate-x-0 rtl:translate-x-0';

  const getIndexFromPointerX = (clientX: number): number => {
    const track = mobileTrackRef.current;
    if (!track) return activeIndex;
    const rect = track.getBoundingClientRect();
    const relX = Math.max(0, Math.min(rect.width - 1, clientX - rect.left));
    const slot = Math.min(items.length - 1, Math.floor((relX / rect.width) * items.length));
    return language === 'ar' ? items.length - 1 - slot : slot;
  };

  const handleMobilePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    dragStartIndexRef.current = activeIndex;
    dragStartXRef.current = e.clientX;
    dragPointerIdRef.current = e.pointerId;
    dragMovedRef.current = false;
  };

  const handleMobilePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragPointerIdRef.current !== e.pointerId) return;
    const delta = Math.abs(e.clientX - dragStartXRef.current);
    if (!dragMovedRef.current && delta < 6) return;

    const track = mobileTrackRef.current;
    const pill = mobilePillRef.current;
    if (!track || !pill) return;

    if (!dragMovedRef.current) {
      dragMovedRef.current = true;
      setIsDraggingNav(true);
      e.currentTarget.setPointerCapture?.(e.pointerId);
    }

    const rect = track.getBoundingClientRect();
    const slotWidth = rect.width / items.length;
    const rawX = e.clientX - rect.left - slotWidth / 2;
    const clampedX = Math.max(0, Math.min(rect.width - slotWidth, rawX));
    const translateX =
      language === 'ar' ? -(rect.width - slotWidth - clampedX) : clampedX;
    pill.style.transition = 'none';
    pill.style.transform = `translate3d(${translateX}px, 0, 0)`;
  };

  const finishMobilePointerDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragPointerIdRef.current !== e.pointerId) return;
    const wasDragging = dragMovedRef.current;
    dragPointerIdRef.current = null;
    dragMovedRef.current = false;
    if (wasDragging) {
      setIsDraggingNav(false);
      const pill = mobilePillRef.current;
      if (pill) {
        pill.style.transition = '';
        pill.style.transform = '';
      }
      const targetIdx = getIndexFromPointerX(e.clientX);
      if (targetIdx !== activeIndex && items[targetIdx]) {
        setTab(items[targetIdx].id);
      }
    }
  };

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
          <span className="font-display text-sm font-bold text-[#FFFFFF] truncate">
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
          className="fixed inset-0 z-50 lg:hidden flex bg-[#140C08]/75 animate-fade-in"
          onClick={() => setMobileMenuOpen(false)}
        >
          <aside
            className="w-[272px] max-w-[85vw] h-full border-e border-[#23150E] dark:border-[#4D3426] animate-drawer-start"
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
              <span className="font-display text-sm font-bold text-[#FFFFFF] truncate">
                {t.shells.citizen.title}
              </span>
            </div>

            <nav
              ref={desktopNavRef}
              className={cn(
                'ios-liquid-rail hidden relative items-center rounded-full p-1',
                canAccessMocks ? 'md:flex lg:hidden' : 'md:flex'
              )}
              aria-label="Citizen Portal"
            >
              {/* Floating Liquid Glass Refractive Lens for Desktop Tabs */}
              <span
                ref={desktopPillRef}
                aria-hidden="true"
                className="pointer-events-none absolute -top-[2px] -bottom-[2px] left-0 rounded-full opacity-0 transition-[transform,width,opacity] duration-[380ms] ease-[cubic-bezier(0.28,1.26,0.4,1)] will-change-transform"
              >
                <span
                  key={lensPulseKey}
                  className="ios-liquid-lens animate-ios-lens relative block h-full w-full rounded-full overflow-hidden"
                />
              </span>
              {items.map(({ id, label, Icon }, idx) => (
                <button
                  key={id}
                  ref={(el) => {
                    desktopTabRefs.current[idx] = el;
                  }}
                  type="button"
                  onClick={() => setTab(id)}
                  className={cn(
                    'relative z-10 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer active:scale-95',
                    activeTab === id
                      ? 'text-[#38BDF8] dark:text-[#56CCF2] font-semibold drop-shadow-[0_0_8px_rgba(56,189,248,0.38)]'
                      : 'text-[#FAF7F2]/90 font-medium hover:text-white'
                  )}
                >
                  <Icon
                    className={cn(
                      'h-3.5 w-3.5 transition-transform duration-300 ease-[cubic-bezier(0.22,1.3,0.36,1)]',
                      activeTab === id && 'scale-110'
                    )}
                    aria-hidden="true"
                  />
                  <span>{label}</span>
                </button>
              ))}
            </nav>

            <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
              <EmergencyHotlinesMenu
                language={language}
                variant="header"
                className="hidden md:block"
              />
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
                className="fixed inset-0 top-14 z-30 md:hidden bg-[#140C08]/70 animate-fade-in"
                onClick={() => setMobileMenuOpen(false)}
                aria-hidden="true"
              />
              <div className="md:hidden relative z-40 border-t border-[#D6C5AA]/30 bg-[#3A2115] dark:bg-[#23130B] px-4 py-4 space-y-3 animate-drawer-down">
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

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 sm:px-6 pt-6 pb-28 md:py-8">
          {children}
        </main>
      </div>

      {/* Apple iOS 26 Liquid Glass Mobile Bottom Navigation + Emergency Hotlines Orb */}
      <div className="md:hidden fixed bottom-2.5 inset-x-3 z-40 mx-auto max-w-[404px] flex items-center gap-2">
        <nav
          aria-label="Mobile Citizen Navigation"
          className="ios-liquid-rail flex-1 min-w-0 rounded-full p-1 touch-none select-none"
        >
          <div
            ref={mobileTrackRef}
            onPointerDown={handleMobilePointerDown}
            onPointerMove={handleMobilePointerMove}
            onPointerUp={finishMobilePointerDrag}
            onPointerCancel={finishMobilePointerDrag}
            className="relative grid grid-cols-4 items-center"
          >
            {/* Floating Liquid-Glass Chromatic Refractive Lens */}
            <span
              ref={mobilePillRef}
              aria-hidden="true"
              className={cn(
                'pointer-events-none absolute -top-[4px] -bottom-[4px] start-0 w-1/4 transition-transform duration-[380ms] ease-[cubic-bezier(0.28,1.28,0.42,1)] will-change-transform',
                !isDraggingNav && mobileSlideClasses
              )}
            >
              <span
                key={lensPulseKey}
                className={cn(
                  'ios-liquid-lens relative block h-full w-full rounded-full overflow-hidden transition-transform duration-200',
                  isDraggingNav ? 'scale-105' : 'animate-ios-lens'
                )}
              />
            </span>

            {items.map(({ id, label, Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setTab(id)}
                  className={cn(
                    'relative z-10 flex min-h-[42px] flex-col items-center justify-center gap-0.5 rounded-full px-1 py-0.5 text-[10px] leading-tight transition-all duration-200 cursor-pointer active:scale-95',
                    active
                      ? 'text-[#38BDF8] dark:text-[#56CCF2] font-semibold drop-shadow-[0_0_8px_rgba(56,189,248,0.4)]'
                      : 'text-[#FAF7F2]/90 font-medium hover:text-white'
                  )}
                >
                  <Icon
                    className={cn(
                      'h-[16px] w-[16px] transition-transform duration-300 ease-[cubic-bezier(0.22,1.3,0.36,1)]',
                      active ? '-translate-y-px scale-110' : 'scale-100'
                    )}
                    aria-hidden="true"
                  />
                  <span className="truncate max-w-[70px]">{label}</span>
                </button>
              );
            })}
          </div>
        </nav>

        <EmergencyHotlinesMenu language={language} variant="liquid-orb" />
      </div>
    </div>
  );
}
