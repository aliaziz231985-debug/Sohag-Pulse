import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  activateCitizenProfile,
  checkIsAdminRecord,
  ensureSuperAdminProfile,
  getOfficialRequest,
  getUserProfile,
  isSuperAdminEmail,
  signInWithGoogle,
  signOutUser,
  submitOfficialRequest,
  touchUserActivity,
} from '../services/authService';
import { auth } from '../services/firebase';
import type {
  AppShellRoute,
  IssueCategoryId,
  Language,
  OfficialRequest,
  OfficialRequestInput,
  UserProfile,
} from '../types';

export type TestAccountMode = 'none' | 'citizen' | 'official_applicant';

export const MOCK_TEST_ACCOUNTS = {
  citizen: {
    uid: 'mock-citizen-sohag-001',
    email: 'citizen.test@sohagpulse.local',
    displayName: 'Test Citizen (Demo)',
  },
  officialApplicant: {
    uid: 'mock-official-sohag-002',
    email: 'official.test@sohagpulse.local',
    displayName: 'Eng. Ahmed Hassan (Test)',
  },
} as const;

export interface MockCategoryOfficialAccount {
  categoryId: Exclude<IssueCategoryId, 'other'>;
  uid: string;
  email: string;
  displayName: string;
  jobTitleEn: string;
  jobTitleAr: string;
  workPhone: string;
  centerId: string;
}

export const MOCK_OFFICIAL_CATEGORY_ACCOUNTS: MockCategoryOfficialAccount[] = [
  {
    categoryId: 'roads',
    uid: 'mock-official-roads-001',
    email: 'roads.official.test@sohagpulse.local',
    displayName: 'Eng. Khaled Mansour (Test)',
    jobTitleEn: 'Roads & Asphalt Maintenance Engineer',
    jobTitleAr: 'مهندس صيانة الطرق والأسفلت',
    workPhone: '01011100001',
    centerId: 'sohag',
  },
  {
    categoryId: 'lighting',
    uid: 'mock-official-lighting-002',
    email: 'lighting.official.test@sohagpulse.local',
    displayName: 'Eng. Mona El-Sayed (Test)',
    jobTitleEn: 'Public Street Lighting Supervisor',
    jobTitleAr: 'مشرفة شبكات الإنارة العامة',
    workPhone: '01011100002',
    centerId: 'tahta',
  },
  {
    categoryId: 'water',
    uid: 'mock-official-water-003',
    email: 'water.official.test@sohagpulse.local',
    displayName: 'Eng. Tarek Fawzy (Test)',
    jobTitleEn: 'Water & Sanitation Operations Officer',
    jobTitleAr: 'مسؤول تشغيل المياه والصرف الصحي',
    workPhone: '01011100003',
    centerId: 'girga',
  },
  {
    categoryId: 'waste',
    uid: 'mock-official-waste-004',
    email: 'waste.official.test@sohagpulse.local',
    displayName: 'Eng. Hany Abdelrahman (Test)',
    jobTitleEn: 'Waste Collection & Sanitation Manager',
    jobTitleAr: 'مدير جمع المخلفات والنظافة',
    workPhone: '01011100004',
    centerId: 'akhmim',
  },
  {
    categoryId: 'facilities',
    uid: 'mock-official-facilities-005',
    email: 'facilities.official.test@sohagpulse.local',
    displayName: 'Eng. Salma Nabil (Test)',
    jobTitleEn: 'Public Facilities Inspector',
    jobTitleAr: 'مفتشة المرافق والمنشآت العامة',
    workPhone: '01011100005',
    centerId: 'balyana',
  },
  {
    categoryId: 'environment',
    uid: 'mock-official-environment-006',
    email: 'environment.official.test@sohagpulse.local',
    displayName: 'Eng. Youssef Adel (Test)',
    jobTitleEn: 'Environmental Affairs Specialist',
    jobTitleAr: 'أخصائي شؤون البيئة والري',
    workPhone: '01011100006',
    centerId: 'saqultah',
  },
  {
    categoryId: 'transport',
    uid: 'mock-official-transport-007',
    email: 'transport.official.test@sohagpulse.local',
    displayName: 'Eng. Karim Hassan (Test)',
    jobTitleEn: 'Traffic & Transit Operations Officer',
    jobTitleAr: 'مسؤول عمليات المرور والمواقف',
    workPhone: '01011100007',
    centerId: 'maragha',
  },
];

export function createMockRequestForCategory(
  categoryId: Exclude<IssueCategoryId, 'other'>
): OfficialRequest {
  const acct =
    MOCK_OFFICIAL_CATEGORY_ACCOUNTS.find((a) => a.categoryId === categoryId) ??
    MOCK_OFFICIAL_CATEGORY_ACCOUNTS[0];
  return {
    uid: acct.uid,
    email: acct.email,
    fullName: acct.displayName,
    departmentId: acct.categoryId,
    centerId: acct.centerId,
    jobTitle: acct.jobTitleEn,
    workPhone: acct.workPhone,
    justification: `Sandbox verification request for ${acct.jobTitleEn} (${acct.categoryId}) to test category-scoped official handling and chat.`,
    status: 'pending',
    assignedDepartmentId: acct.categoryId,
    assignedCenterId: acct.centerId,
    assignedRole: 'department_officer',
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

export function createDefaultMockOfficialRequest(): OfficialRequest {
  return createMockRequestForCategory('roads');
}

export function resolveAuthorizedRoute(
  firebaseUser: User | null,
  profile: UserProfile | null,
  isAdminRecord = false
): AppShellRoute {
  if (!firebaseUser) return 'landing';
  if (isAdminRecord || (firebaseUser.emailVerified && isSuperAdminEmail(firebaseUser.email))) {
    return 'admin';
  }
  if (!profile) return 'onboarding';

  if (profile.status === 'suspended' || profile.status === 'rejected') {
    return 'suspended';
  }
  if (profile.status === 'pending_approval') {
    return 'pending-approval';
  }
  if (profile.role === 'super_admin') return 'admin';
  if (profile.role === 'department_officer') return 'department';
  return 'citizen';
}

export function isRouteAllowed(
  route: AppShellRoute,
  firebaseUser: User | null,
  profile: UserProfile | null,
  isAdminRecord = false,
  testAccountMode: TestAccountMode = 'none'
): boolean {
  if (route === 'landing' || route === 'ui-kit' || route === 'analytics-map') return true;
  if (!firebaseUser) return false;

  const isPrivilegedAdmin =
    isAdminRecord || (firebaseUser.emailVerified && isSuperAdminEmail(firebaseUser.email));

  // Verified Super Admins can safely preview Citizen / Official Applicant flows in sandbox mode
  if (
    isPrivilegedAdmin &&
    testAccountMode !== 'none' &&
    ['onboarding', 'official-request', 'pending-approval', 'citizen', 'department'].includes(route)
  ) {
    return true;
  }

  if (route === 'admin') {
    return isPrivilegedAdmin || (profile?.role === 'super_admin' && profile.status === 'active');
  }
  if (route === 'onboarding') return profile === null && !isPrivilegedAdmin;
  if (route === 'official-request') {
    return profile === null || (profile.role === 'citizen' && profile.status === 'active');
  }
  if (route === 'pending-approval') {
    return profile !== null && profile.status === 'pending_approval';
  }
  if (route === 'suspended') {
    return profile !== null && (profile.status === 'suspended' || profile.status === 'rejected');
  }
  if (route === 'access-denied') return true;

  if (!profile || profile.status !== 'active') return isPrivilegedAdmin;

  if (route === 'citizen') {
    return profile.role === 'citizen' || profile.role === 'super_admin' || isPrivilegedAdmin;
  }
  if (route === 'department') {
    return profile.role === 'department_officer' || profile.role === 'super_admin' || isPrivilegedAdmin;
  }
  return false;
}

interface AuthContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  profile: UserProfile | null;
  officialRequest: OfficialRequest | null;
  isAdminRecord: boolean;
  testAccountMode: TestAccountMode;
  activeMockOfficialCategory: Exclude<IssueCategoryId, 'other'> | null;
  mockOfficialRequest: OfficialRequest | null;
  enterTestAccount: (mode: TestAccountMode) => void;
  enterMockCategoryOfficial: (
    categoryId: Exclude<IssueCategoryId, 'other'>,
    status?: 'pending' | 'approved'
  ) => void;
  setMockOfficialRequest: (req: OfficialRequest | null) => void;
  isBusy: boolean;
  authError: string | null;
  clearError: () => void;
  signIn: () => Promise<AppShellRoute | null>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<AppShellRoute>;
  chooseCitizenAccount: (language: Language, preferredCenterId?: string) => Promise<AppShellRoute>;
  requestOfficialAccount: (
    input: OfficialRequestInput,
    language: Language,
    onUploadProgress?: (percent: number) => void
  ) => Promise<AppShellRoute>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [officialRequest, setOfficialRequest] = useState<OfficialRequest | null>(null);
  const [isAdminRecord, setIsAdminRecord] = useState(false);
  const [testAccountMode, setTestAccountMode] = useState<TestAccountMode>('none');
  const [activeMockOfficialCategory, setActiveMockOfficialCategory] = useState<
    Exclude<IssueCategoryId, 'other'> | null
  >(null);
  const [mockOfficialRequest, setMockOfficialRequest] = useState<OfficialRequest | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const touchedUidRef = useRef<string | null>(null);

  const enterTestAccount = useCallback((mode: TestAccountMode) => {
    setTestAccountMode(mode);
    if (mode !== 'official_applicant') {
      setActiveMockOfficialCategory(null);
    }
    if (mode === 'official_applicant') {
      setMockOfficialRequest((prev) => prev ?? createDefaultMockOfficialRequest());
    }
  }, []);

  const enterMockCategoryOfficial = useCallback(
    (categoryId: Exclude<IssueCategoryId, 'other'>, status: 'pending' | 'approved' = 'approved') => {
      setTestAccountMode('official_applicant');
      setActiveMockOfficialCategory(categoryId);
      const req = createMockRequestForCategory(categoryId);
      req.status = status;
      setMockOfficialRequest(req);
    },
    []
  );

  const loadUserRecords = useCallback(async (user: User | null) => {
    if (!user) {
      setProfile(null);
      setOfficialRequest(null);
      setIsAdminRecord(false);
      touchedUidRef.current = null;
      return { loadedProfile: null, adminExists: false };
    }

    const emailIsSuperAdmin = user.emailVerified && isSuperAdminEmail(user.email);

    const [initialProfile, adminDocExists] = await Promise.all([
      getUserProfile(user.uid),
      checkIsAdminRecord(user.uid),
    ]);

    const adminExists = adminDocExists || emailIsSuperAdmin;
    let loadedProfile = initialProfile;

    if (emailIsSuperAdmin && touchedUidRef.current !== user.uid) {
      touchedUidRef.current = user.uid;
      loadedProfile = await ensureSuperAdminProfile(user, initialProfile);
    } else if (initialProfile && touchedUidRef.current !== user.uid) {
      touchedUidRef.current = user.uid;
      void touchUserActivity(user, initialProfile);
    }

    setProfile(loadedProfile);
    setIsAdminRecord(adminExists);

    if (loadedProfile?.status === 'pending_approval' || loadedProfile?.status === 'rejected') {
      try {
        const req = await getOfficialRequest(user.uid);
        setOfficialRequest(req);
      } catch {
        setOfficialRequest(null);
      }
    } else {
      setOfficialRequest(null);
    }

    return { loadedProfile, adminExists };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (cancelled) return;
      setFirebaseUser(user);
      try {
        await loadUserRecords(user);
      } catch (error) {
        if (cancelled) return;
        console.error('Failed to load user profile:', error);
        setAuthError(error instanceof Error ? error.message : 'auth-load-failed');
      } finally {
        if (!cancelled) {
          setAuthReady(true);
        }
      }
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [loadUserRecords]);

  const clearError = useCallback(() => setAuthError(null), []);

  const signIn = useCallback(async (): Promise<AppShellRoute | null> => {
    setAuthError(null);
    setIsBusy(true);
    try {
      const user = await signInWithGoogle();
      setFirebaseUser(user);
      touchedUidRef.current = null;
      const { loadedProfile, adminExists } = await loadUserRecords(user);
      return resolveAuthorizedRoute(user, loadedProfile, adminExists);
    } catch (error: unknown) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: unknown }).code)
          : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return null;
      }
      setAuthError(code || 'sign-in-failed');
      return null;
    } finally {
      setIsBusy(false);
    }
  }, [loadUserRecords]);

  const logout = useCallback(async () => {
    setIsBusy(true);
    setAuthError(null);
    try {
      await signOutUser();
      setFirebaseUser(null);
      setProfile(null);
      setOfficialRequest(null);
      setIsAdminRecord(false);
      setTestAccountMode('none');
      setActiveMockOfficialCategory(null);
      setMockOfficialRequest(null);
      touchedUidRef.current = null;
    } finally {
      setIsBusy(false);
    }
  }, []);

  const refreshProfile = useCallback(async (): Promise<AppShellRoute> => {
    if (!auth.currentUser) return 'landing';
    setIsBusy(true);
    setAuthError(null);
    try {
      const { loadedProfile, adminExists } = await loadUserRecords(auth.currentUser);
      return resolveAuthorizedRoute(auth.currentUser, loadedProfile, adminExists);
    } finally {
      setIsBusy(false);
    }
  }, [loadUserRecords]);

  const chooseCitizenAccount = useCallback(
    async (language: Language, preferredCenterId?: string): Promise<AppShellRoute> => {
      if (!auth.currentUser) throw new Error('No authenticated user.');
      setIsBusy(true);
      setAuthError(null);
      try {
        const created = await activateCitizenProfile(
          auth.currentUser,
          language,
          preferredCenterId
        );
        setProfile(created);
        return 'citizen';
      } catch (error) {
        setAuthError(error instanceof Error ? error.message : 'activation-failed');
        throw error;
      } finally {
        setIsBusy(false);
      }
    },
    []
  );

  const requestOfficialAccount = useCallback(
    async (
      input: OfficialRequestInput,
      language: Language,
      onUploadProgress?: (percent: number) => void
    ): Promise<AppShellRoute> => {
      if (!auth.currentUser) throw new Error('No authenticated user.');
      setIsBusy(true);
      setAuthError(null);
      try {
        const result = await submitOfficialRequest(
          auth.currentUser,
          profile,
          input,
          language,
          onUploadProgress
        );
        setProfile(result.profile);
        setOfficialRequest(result.request);
        return 'pending-approval';
      } catch (error) {
        setAuthError(error instanceof Error ? error.message : 'request-failed');
        throw error;
      } finally {
        setIsBusy(false);
      }
    },
    [profile]
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      authReady,
      firebaseUser,
      profile,
      officialRequest,
      isAdminRecord,
      testAccountMode,
      activeMockOfficialCategory,
      mockOfficialRequest,
      enterTestAccount,
      enterMockCategoryOfficial,
      setMockOfficialRequest,
      isBusy,
      authError,
      clearError,
      signIn,
      logout,
      refreshProfile,
      chooseCitizenAccount,
      requestOfficialAccount,
    }),
    [
      authReady,
      firebaseUser,
      profile,
      officialRequest,
      isAdminRecord,
      testAccountMode,
      activeMockOfficialCategory,
      mockOfficialRequest,
      enterTestAccount,
      enterMockCategoryOfficial,
      isBusy,
      authError,
      clearError,
      signIn,
      logout,
      refreshProfile,
      chooseCitizenAccount,
      requestOfficialAccount,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
