import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Building2,
  ClipboardList,
  Database,
  FlaskConical,
  GitBranch,
  Inbox,
  LogOut,
  MapPinned,
  Menu,
  ShieldCheck,
  Tags,
  X,
} from 'lucide-react';
import { BrandMark } from '../components/ui';
import { LanguageThemeControls } from '../components/LanguageThemeControls';
import { NotificationCenter } from '../components/NotificationCenter';
import { SidebarMockAccounts } from '../components/SidebarMockAccounts';
import { useAuth } from '../hooks/useAuth';
import { getTranslations } from '../localization';
import type { AppShellRoute, IssueCategoryId, Language, Theme } from '../types';
import { cn } from '../utilities/cn';

export type AdminSection =
  | 'queue'
  | 'reports'
  | 'mock-officials'
  | 'database'
  | 'unmatched'
  | 'departments'
  | 'categories'
  | 'geography'
  | 'routing'
  | 'analytics'
  | 'audit';

interface AdminLayoutProps {
  language: Language;
  theme: Theme;
  onToggleLanguage: () => void;
  onToggleTheme: () => void;
  onNavigate: (route: AppShellRoute) => void;
  activeSection?: AdminSection;
  onSelectSection?: (section: AdminSection) => void;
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

export function AdminLayout({
  language,
  theme,
  onToggleLanguage,
  onToggleTheme,
  onNavigate,
  activeSection: controlledSection,
  onSelectSection,
  onOpenDeptConsole,
  onNotificationDeepLink,
  children,
}: AdminLayoutProps) {
  const isAr = language === 'ar';
  const t = getTranslations(language);
  const { logout } = useAuth();
  const [internalNav, setInternalNav] = useState<AdminSection>('queue');
  const activeNav = controlledSection ?? internalNav;
  const selectNav = (next: AdminSection) => {
    setInternalNav(next);
    onSelectSection?.(next);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };
  const [drawerOpen, setDrawerOpen] = useState(false);
  const BackIcon = isAr ? ArrowRight : ArrowLeft;

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  const navGroups: Array<{
    groupLabel: string;
    items: Array<{
      id: AdminSection;
      label: string;
      Icon: React.ComponentType<{ className?: string }>;
    }>;
  }> = [
    {
      groupLabel: isAr ? 'العمليات' : 'Operations',
      items: [
        { id: 'queue', label: isAr ? 'اعتماد المسؤولين' : 'Officials & RBAC', Icon: ShieldCheck },
        { id: 'reports', label: isAr ? 'كل بلاغات المواطنين' : 'All Reports', Icon: Inbox },
        { id: 'mock-officials', label: isAr ? 'حسابات المسؤولين التجريبية' : 'Mock Officials', Icon: FlaskConical },
        { id: 'unmatched', label: isAr ? 'البلاغات غير الموجهة' : 'Review Queue', Icon: MapPinned },
      ],
    },
    {
      groupLabel: isAr ? 'الإعدادات' : 'Configuration',
      items: [
        { id: 'departments', label: isAr ? 'الجهات والإدارات' : 'Departments', Icon: Building2 },
        { id: 'categories', label: isAr ? 'فئات المشكلات' : 'Categories', Icon: Tags },
        { id: 'geography', label: isAr ? 'المراكز والقرى' : 'Geographic Areas', Icon: MapPinned },
        { id: 'routing', label: isAr ? 'قواعد التوجيه' : 'Routing Rules', Icon: GitBranch },
      ],
    },
    {
      groupLabel: isAr ? 'التحليلات والسجلات' : 'Insights',
      items: [
        { id: 'database', label: isAr ? 'قاعدة البيانات السرية' : 'Owner Workbook', Icon: Database },
        { id: 'analytics', label: isAr ? 'التحليلات العامة' : 'Analytics', Icon: BarChart3 },
        { id: 'audit', label: isAr ? 'سجل التدقيق' : 'Audit Logs', Icon: ClipboardList },
      ],
    },
  ];

  const renderSidebar = () => (
    <div className="flex h-full flex-col bg-[#4A2C1D] dark:bg-[#26160E] text-[#FFFFFF]">
      <div className="flex h-16 items-center justify-between border-b border-white/15 px-4 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <BrandMark className="h-6 w-6 shrink-0" />
          <span className="text-sm font-bold truncate">{t.shells.admin.title}</span>
        </div>
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          className="lg:hidden inline-flex h-10 w-10 items-center justify-center rounded-md text-[#F5F0E6] hover:bg-white/15 cursor-pointer shrink-0"
          aria-label={t.nav.closeMenu}
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto space-y-5 p-3" aria-label="Super Admin Navigation">
        {navGroups.map((group) => (
          <div key={group.groupLabel} className="space-y-1">
            <p className="px-3 text-xs font-medium text-[#D6C5AA]/75">
              {group.groupLabel}
            </p>
            {group.items.map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  selectNav(id);
                  setDrawerOpen(false);
                }}
                className={cn(
                  'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors cursor-pointer',
                  activeNav === id
                    ? 'bg-[#D6C5AA] text-[#23150E] font-semibold'
                    : 'text-[#F5F0E6] hover:bg-white/10 hover:text-white'
                )}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{label}</span>
              </button>
            ))}
          </div>
        ))}

        <SidebarMockAccounts
          language={language}
          onNavigate={onNavigate}
          onOpenDeptConsole={onOpenDeptConsole}
          onItemSelect={() => setDrawerOpen(false)}
        />
      </nav>

      <div className="border-t border-white/15 p-3 space-y-1 shrink-0">
        <button
          type="button"
          onClick={() => {
            setDrawerOpen(false);
            onNavigate('landing');
          }}
          className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-xs font-medium text-[#F5F0E6] hover:bg-white/12 hover:text-white transition-colors cursor-pointer"
        >
          <BackIcon className="h-3.5 w-3.5 shrink-0" />
          <span>{t.shells.backHome}</span>
        </button>
        <button
          type="button"
          onClick={async () => {
            setDrawerOpen(false);
            await logout();
            onNavigate('landing');
          }}
          className="sm:hidden flex w-full items-center gap-2 rounded-md px-3 py-2 text-xs font-medium text-[#F5F0E6] hover:bg-white/12 hover:text-white transition-colors cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{t.auth.signOut}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#FFFFFF] text-[#2B1910] dark:bg-[#150D09] dark:text-[#FFFFFF]">
      <aside className="hidden lg:flex lg:sticky lg:top-0 lg:h-dvh w-64 shrink-0 flex-col border-e border-[#3A2115] dark:border-[#5E3A28]">
        {renderSidebar()}
      </aside>

      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex bg-[#2B1910]/65 backdrop-blur-[2px] animate-fade-in"
          onClick={() => setDrawerOpen(false)}
        >
          <aside
            className="w-[272px] max-w-[85vw] h-full border-e border-[#3A2115] dark:border-[#5E3A28] shadow-xl animate-drawer-start"
            onClick={(e) => e.stopPropagation()}
          >
            {renderSidebar()}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-2 sm:gap-4 border-b border-[#D6C5AA]/35 bg-[#4A2C1D] dark:bg-[#2E1A10] text-[#FFFFFF] px-3 sm:px-6">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label={t.nav.openMenu}
              aria-expanded={drawerOpen}
              className="lg:hidden inline-flex h-10 w-10 items-center justify-center rounded-md text-[#FFFFFF] hover:bg-white/15 cursor-pointer shrink-0"
            >
              <Menu className="h-5 w-5" />
            </button>
            <p className="text-xs sm:text-sm font-medium text-[#F5F0E6] truncate">
              {t.shells.admin.breadcrumbs}
            </p>
          </div>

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
              onClick={async () => {
                await logout();
                onNavigate('landing');
              }}
              aria-label={t.auth.signOut}
              title={t.auth.signOut}
              className="hidden sm:inline-flex h-9 w-9 items-center justify-center rounded-md text-[#F5F0E6] hover:bg-white/15 hover:text-white transition-colors shrink-0 cursor-pointer"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </header>

        <main
          className={cn(
            'flex-1 p-4 sm:p-6 lg:p-8 w-full',
            activeNav === 'database' || activeNav === 'reports' || activeNav === 'mock-officials'
              ? 'max-w-none'
              : 'max-w-6xl'
          )}
        >
          {children}
        </main>
      </div>
    </div>
  );
}
