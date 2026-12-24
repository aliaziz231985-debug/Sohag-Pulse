import React, { useEffect, useState } from 'react';
import { FlaskConical, LogOut, Menu, X } from 'lucide-react';
import { BrandMark, Button } from '../components/ui';
import { GoogleGlyph } from '../components/GoogleGlyph';
import { LanguageThemeControls } from '../components/LanguageThemeControls';
import { SidebarMockAccounts } from '../components/SidebarMockAccounts';
import { resolveAuthorizedRoute, useAuth } from '../hooks/useAuth';
import { getTranslations } from '../localization';
import { isSuperAdminEmail } from '../services/authService';
import type { AppShellRoute, Language, Theme } from '../types';

interface PublicLayoutProps {
  language: Language;
  theme: Theme;
  onToggleLanguage: () => void;
  onToggleTheme: () => void;
  onNavigate: (route: AppShellRoute) => void;
  onSignInClick: () => void;
  children: React.ReactNode;
}

export function PublicLayout({
  language,
  theme,
  onToggleLanguage,
  onToggleTheme,
  onNavigate,
  onSignInClick,
  children,
}: PublicLayoutProps) {
  const t = getTranslations(language);
  const { firebaseUser, profile, isAdminRecord, isBusy, logout } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mockSidebarOpen, setMockSidebarOpen] = useState(false);

  const canAccessMocks =
    isAdminRecord ||
    Boolean(firebaseUser?.emailVerified && isSuperAdminEmail(firebaseUser?.email));

  useEffect(() => {
    if (!mobileMenuOpen && !mockSidebarOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
        setMockSidebarOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen, mockSidebarOpen]);

  const navLinks = [
    { href: '#map', label: t.nav.map },
    { href: '#how-it-works', label: t.nav.howItWorks },
    { href: '#categories', label: t.nav.categories },
    { href: '#statistics', label: t.nav.statistics },
  ];

  const handleAnchorClick = (
    event: React.MouseEvent<HTMLAnchorElement>,
    href: string
  ) => {
    event.preventDefault();
    setMobileMenuOpen(false);
    const id = href.replace(/^#/, '');
    const scrollToTarget = () => {
      const target = document.getElementById(id);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    };
    if (document.getElementById(id)) {
      scrollToTarget();
      return;
    }
    onNavigate('landing');
    window.setTimeout(scrollToTarget, 80);
  };

  const handleAuthorizedRedirect = () => {
    setMobileMenuOpen(false);
    const target = resolveAuthorizedRoute(firebaseUser, profile, isAdminRecord);
    onNavigate(target);
  };

  const authenticatedLabel =
    profile || isAdminRecord ? t.auth.openDashboard : t.auth.continueOnboarding;

  return (
    <div className="min-h-screen flex flex-col bg-[#FFFFFF] text-[#23150E] dark:bg-[#140C08] dark:text-[#FAF7F2]">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 border-b border-[#D6C5AA]/30 bg-[#3A2115] dark:bg-[#24150E] text-[#FFFFFF]">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 sm:gap-4 px-3 sm:px-6 lg:px-8">
          {/* Brand */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('landing');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="inline-flex items-center gap-2 sm:gap-2.5 whitespace-nowrap min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D6C5AA] rounded-md"
          >
            <BrandMark />
            <span className="text-base sm:text-lg font-bold tracking-tight text-[#FFFFFF] truncate">
              {t.brand.name}
            </span>
          </a>

          {/* Primary Nav Links */}
          <nav
            aria-label="Primary"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#F5F0E6]"
          >
            {navLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={(e) => handleAnchorClick(e, link.href)}
                className="relative py-1 whitespace-nowrap shrink-0 transition-colors hover:text-white hover:underline underline-offset-4 decoration-[#D6C5AA]"
              >
                {link.label}
              </a>
            ))}
            <button
              type="button"
              onClick={() => onNavigate('analytics-map')}
              className="relative py-1 whitespace-nowrap shrink-0 font-semibold text-[#D6C5AA] transition-colors hover:text-[#FAF7F2] hover:underline underline-offset-4 cursor-pointer"
            >
              {language === 'ar' ? 'الخريطة والتحليلات' : 'Map & Analytics'}
            </button>
          </nav>

          {/* Controls + Google Sign-In CTA */}
          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            {canAccessMocks && (
              <button
                type="button"
                onClick={() => setMockSidebarOpen(true)}
                aria-label={language === 'ar' ? 'فتح قائمة الحسابات التجريبية' : 'Open Mock Accounts Sidebar'}
                className="hidden md:inline-flex items-center gap-1.5 rounded-md border border-[#E8C77B]/45 bg-[#2B1910]/45 px-2.5 py-1.5 text-xs font-semibold text-[#F5F0E6] hover:bg-white/15 transition-colors cursor-pointer"
              >
                <FlaskConical className="h-3.5 w-3.5 text-[#E8C77B]" aria-hidden="true" />
                <span>{language === 'ar' ? 'التجريبية (9)' : 'Mocks (9)'}</span>
              </button>
            )}
            <LanguageThemeControls
              language={language}
              theme={theme}
              onToggleLanguage={onToggleLanguage}
              onToggleTheme={onToggleTheme}
            />

            {firebaseUser ? (
              <Button
                variant="accent"
                size="sm"
                onClick={handleAuthorizedRedirect}
                className="hidden sm:inline-flex"
              >
                <span>{authenticatedLabel}</span>
              </Button>
            ) : (
              <Button
                variant="outline"
                size="sm"
                disabled={isBusy}
                onClick={onSignInClick}
                className="hidden sm:inline-flex border-[#D6C5AA] bg-[#FFFFFF] text-[#2B1910] hover:bg-white dark:bg-[#21150F] dark:text-[#FFFFFF] dark:hover:bg-[#2C1C14]"
              >
                <GoogleGlyph />
                <span>{isBusy ? t.auth.signingIn : t.nav.signIn}</span>
              </Button>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? t.nav.closeMenu : t.nav.openMenu}
              aria-expanded={mobileMenuOpen}
              className="inline-flex md:hidden h-10 w-10 items-center justify-center rounded-md text-[#FFFFFF] hover:bg-white/15 transition-colors cursor-pointer"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <>
            <div
              className="fixed inset-0 top-16 z-30 md:hidden bg-[#2B1910]/50 backdrop-blur-[1px] animate-fade-in"
              onClick={() => setMobileMenuOpen(false)}
              aria-hidden="true"
            />
            <div className="md:hidden relative z-40 border-t border-[#D6C5AA]/30 bg-[#3A2115] dark:bg-[#23130B] px-4 py-4 space-y-3 shadow-xl animate-drawer-down">
            <nav className="flex flex-col space-y-1">
              {navLinks.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={(e) => handleAnchorClick(e, link.href)}
                  className="rounded-md px-3 py-2.5 text-sm font-medium text-[#FFFFFF] hover:bg-white/10"
                >
                  {link.label}
                </a>
              ))}
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onNavigate('analytics-map');
                }}
                className="text-start rounded-md px-3 py-2.5 text-sm font-semibold text-[#D6C5AA] hover:bg-white/10 cursor-pointer"
              >
                {language === 'ar' ? 'الخريطة والتحليلات' : 'Map & Analytics'}
              </button>
            </nav>
            {firebaseUser ? (
              <div className="space-y-2">
                <Button variant="accent" fullWidth onClick={handleAuthorizedRedirect}>
                  <span>{authenticatedLabel}</span>
                </Button>
                <Button
                  variant="outline"
                  fullWidth
                  className="border-[#F5F0E6]/50 text-[#FFFFFF] hover:bg-white/10"
                  onClick={async () => {
                    setMobileMenuOpen(false);
                    await logout();
                    onNavigate('landing');
                  }}
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  <span>{t.auth.signOut}</span>
                </Button>
              </div>
            ) : (
              <Button
                variant="outline"
                fullWidth
                disabled={isBusy}
                onClick={() => {
                  setMobileMenuOpen(false);
                  onSignInClick();
                }}
                className="border-[#D6C5AA] bg-[#FFFFFF] text-[#2B1910] hover:bg-white dark:bg-[#21150F] dark:text-[#FFFFFF]"
              >
                <GoogleGlyph />
                <span>{isBusy ? t.auth.signingIn : t.nav.signIn}</span>
              </Button>
            )}

            {canAccessMocks && (
              <div className="max-h-64 overflow-y-auto pt-1">
                <SidebarMockAccounts
                  language={language}
                  onNavigate={onNavigate}
                  onItemSelect={() => setMobileMenuOpen(false)}
                  showAdminReturn
                />
              </div>
            )}
            </div>
          </>
        )}
      </header>

      {/* Slide-out Mock Accounts Sidebar for Super Admins on Public / Onboarding Routes */}
      {canAccessMocks && mockSidebarOpen && (
        <div
          className="fixed inset-0 z-50 flex bg-[#2B1910]/65 backdrop-blur-[2px] animate-fade-in"
          onClick={() => setMockSidebarOpen(false)}
        >
          <aside
            className="w-[280px] max-w-[85vw] h-full bg-[#4A2C1D] dark:bg-[#26160E] text-[#FFFFFF] border-e border-[#3A2115] dark:border-[#5E3A28] shadow-xl flex flex-col animate-drawer-start"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex h-16 items-center justify-between border-b border-white/15 px-4 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <BrandMark className="h-6 w-6 shrink-0" />
                <span className="text-sm font-bold truncate">
                  {language === 'ar' ? 'الحسابات التجريبية (9)' : 'Mock Accounts (9)'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMockSidebarOpen(false)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-md text-[#F5F0E6] hover:bg-white/15 cursor-pointer shrink-0"
                aria-label={t.nav.closeMenu}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3">
              <SidebarMockAccounts
                language={language}
                onNavigate={onNavigate}
                onItemSelect={() => setMockSidebarOpen(false)}
                showAdminReturn
              />
            </div>
          </aside>
        </div>
      )}

      <main className="flex-1">{children}</main>

      {/* Quiet Footer */}
      <footer className="border-t border-[#E5DAC8] dark:border-[#3A271C] bg-[#F7F2EA] dark:bg-[#1E130D]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-10">
            <div className="md:col-span-5 space-y-3">
              <div className="inline-flex items-center gap-2.5">
                <BrandMark />
                <span className="text-lg font-bold text-[#4A2C1D] dark:text-[#FFFFFF]">
                  {t.brand.name}
                </span>
              </div>
              <p className="max-w-sm text-sm text-[#4F3629] dark:text-[#D9CBB5] leading-relaxed">
                {t.footer.about}
              </p>
              <p className="text-xs text-[#6E5242] dark:text-[#C0B099]">{t.footer.stageNotice}</p>
            </div>

            <div className="md:col-span-3 space-y-3">
              <h4 className="text-xs font-semibold text-[#4A2C1D] dark:text-[#D6C5AA]">
                {t.footer.sectionsTitle}
              </h4>
              <ul className="space-y-2 text-sm text-[#4F3629] dark:text-[#D9CBB5]">
                {navLinks.map((link) => (
                  <li key={link.href}>
                    <a
                      href={link.href}
                      onClick={(e) => handleAnchorClick(e, link.href)}
                      className="hover:text-[#4A2C1D] dark:hover:text-[#D6C5AA] transition-colors"
                    >
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>

            <div className="md:col-span-4 space-y-3">
              <h4 className="text-xs font-semibold text-[#4A2C1D] dark:text-[#D6C5AA]">
                {t.footer.shellsTitle}
              </h4>
              <ul className="space-y-2 text-sm text-[#4F3629] dark:text-[#D9CBB5]">
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigate('analytics-map')}
                    className="hover:text-[#4A2C1D] dark:hover:text-[#D6C5AA] transition-colors cursor-pointer font-medium"
                  >
                    {language === 'ar' ? 'الخريطة التفاعلية والتحليلات' : 'Interactive Map & Analytics'}
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigate('citizen')}
                    className="hover:text-[#4A2C1D] dark:hover:text-[#D6C5AA] transition-colors cursor-pointer"
                  >
                    {t.footer.citizenPortal}
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigate('department')}
                    className="hover:text-[#4A2C1D] dark:hover:text-[#D6C5AA] transition-colors cursor-pointer"
                  >
                    {t.footer.departmentDashboard}
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigate('admin')}
                    className="hover:text-[#4A2C1D] dark:hover:text-[#D6C5AA] transition-colors cursor-pointer"
                  >
                    {t.footer.adminConsole}
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigate('ui-kit')}
                    className="hover:text-[#4A2C1D] dark:hover:text-[#D6C5AA] transition-colors cursor-pointer"
                  >
                    {t.footer.uiKit}
                  </button>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-t border-[#E0D5C1] dark:border-[#3F2A1E] pt-6 text-xs text-[#6E5242] dark:text-[#C0B099]">
            <p>{t.footer.copyright}</p>
            <p>{t.brand.governorate}</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
