import React from 'react';
import { Lock, ShieldAlert } from 'lucide-react';
import { GoogleGlyph } from './GoogleGlyph';
import { Button, Card, Skeleton } from './ui';
import { isRouteAllowed, resolveAuthorizedRoute, useAuth } from '../hooks/useAuth';
import { getTranslations } from '../localization';
import type { AppShellRoute, Language } from '../types';

interface RouteGuardProps {
  route: AppShellRoute;
  language: Language;
  onNavigate: (route: AppShellRoute) => void;
  onSignIn: () => void;
  children: React.ReactNode;
}

export function RouteGuard({
  route,
  language,
  onNavigate,
  onSignIn,
  children,
}: RouteGuardProps) {
  const { authReady, firebaseUser, profile, isAdminRecord, testAccountMode, isBusy, logout } =
    useAuth();
  const t = getTranslations(language);

  if (!authReady) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-20 space-y-4">
        <Skeleton className="h-7 w-56" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-40 w-full rounded-lg" />
      </div>
    );
  }

  if (isRouteAllowed(route, firebaseUser, profile, isAdminRecord, testAccountMode)) {
    return <>{children}</>;
  }

  // Unauthenticated visitor trying to access a protected route
  if (!firebaseUser) {
    return (
      <div className="mx-auto max-w-lg px-4 py-20">
        <Card padding="lg" className="text-center space-y-5">
          <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-md bg-[#4A2C1D] dark:bg-[#2E1A10] text-[#D6C5AA]">
            <Lock className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold text-[#4A2C1D] dark:text-[#FFFFFF]">
              {t.auth.guardSignInTitle}
            </h1>
            <p className="text-sm text-[#4F3629] dark:text-[#D9CBB5] leading-relaxed">
              {t.auth.guardSignInDesc}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
            <Button variant="primary" onClick={onSignIn} disabled={isBusy}>
              <GoogleGlyph />
              <span>{t.nav.signIn}</span>
            </Button>
            <Button variant="outline" onClick={() => onNavigate('landing')}>
              {t.shells.backHome}
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  // Signed in, but role/status does not allow this destination
  return (
    <div className="mx-auto max-w-lg px-4 py-20">
      <Card padding="lg" className="text-center space-y-5">
        <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-md bg-[#FDEEEC] dark:bg-[#2A1514] text-[#B42318] dark:text-[#F59C95]">
          <ShieldAlert className="h-6 w-6" aria-hidden="true" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-xl font-bold text-[#4A2C1D] dark:text-[#FFFFFF]">
            {t.auth.guardDeniedTitle}
          </h1>
          <p className="text-sm text-[#4F3629] dark:text-[#D9CBB5] leading-relaxed">
            {t.auth.guardDeniedDesc}
          </p>
          {profile && (
            <p className="pt-1 text-xs text-[#6E5242] dark:text-[#C0B099]">
              {t.auth.currentRoleLabel}:{' '}
              <span className="font-semibold text-[#2B1910] dark:text-[#FFFFFF]">
                {t.auth.roles[profile.role]}
              </span>{' '}
              · {t.auth.statuses[profile.status]}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
          <Button
            variant="accent"
            onClick={() =>
              onNavigate(resolveAuthorizedRoute(firebaseUser, profile, isAdminRecord))
            }
          >
            {t.auth.goToApprovedArea}
          </Button>
          <Button variant="outline" onClick={() => void logout()}>
            {t.auth.signOut}
          </Button>
        </div>
      </Card>
    </div>
  );
}
