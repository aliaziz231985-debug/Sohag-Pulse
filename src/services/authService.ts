import {
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import type {
  Language,
  OfficialRequest,
  OfficialRequestInput,
  Theme,
  UserProfile,
} from '../types';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from './firebase';
import { uploadOfficialDocument } from './storageService';

export const SUPER_ADMIN_EMAILS = [
  'alihossama2013@gmail.com',
  'aliaziz231985@gmail.com',
] as const;

export function isSuperAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return (SUPER_ADMIN_EMAILS as readonly string[]).includes(normalized);
}

/** Verbatim validation constraints mirrored from firebase-blueprint.json */
export const VALIDATION = {
  idPattern: /^[a-zA-Z0-9_-]+$/,
  egyptPhonePattern: /^01[0-9]{9}$/,
  maxDisplayName: 120,
  maxPhotoUrl: 500,
  maxJobTitle: 120,
  maxJustification: 1000,
  minJustification: 10,
} as const;

export function sanitizeString(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

export function isValidPhotoUrl(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > VALIDATION.maxPhotoUrl) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return trimmed;
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export async function signInWithGoogle(): Promise<User> {
  const credential = await signInWithPopup(auth, googleProvider);
  return credential.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

function getCurrentPrefs(): { preferredLanguage: Language; preferredTheme: Theme } {
  try {
    const lang = localStorage.getItem('sohag-pulse-lang') === 'ar' ? 'ar' : 'en';
    const rawTheme = localStorage.getItem('sohag-pulse-theme');
    const theme: Theme =
      rawTheme === 'dark' || rawTheme === 'light'
        ? rawTheme
        : window.matchMedia('(prefers-color-scheme: dark)').matches
          ? 'dark'
          : 'light';
    return { preferredLanguage: lang, preferredTheme: theme };
  } catch {
    return { preferredLanguage: 'en', preferredTheme: 'light' };
  }
}

export async function ensureSuperAdminProfile(
  user: User,
  existing: UserProfile | null
): Promise<UserProfile | null> {
  if (!user.emailVerified || !isSuperAdminEmail(user.email)) return existing;
  const { preferredLanguage, preferredTheme } = getCurrentPrefs();
  const uid = user.uid;
  const email = user.email ?? '';
  const displayName = sanitizeString(
    user.displayName || email.split('@')[0] || 'Super Admin',
    VALIDATION.maxDisplayName
  );
  const photoURL = isValidPhotoUrl(user.photoURL);

  try {
    if (!existing) {
      const payload: Record<string, unknown> = {
        uid,
        email,
        displayName,
        role: 'super_admin',
        status: 'active',
        preferredLanguage,
        preferredTheme,
        lastActiveAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (photoURL) payload.photoURL = photoURL;
      await setDoc(doc(db, 'users', uid), payload);
      return await getUserProfile(uid);
    }

    const patch: Record<string, unknown> = {
      preferredLanguage,
      preferredTheme,
      lastActiveAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (existing.role !== 'super_admin') patch.role = 'super_admin';
    if (existing.status !== 'active') patch.status = 'active';
    await updateDoc(doc(db, 'users', uid), patch);
    return {
      ...existing,
      role: 'super_admin',
      status: 'active',
      preferredLanguage,
      preferredTheme,
    };
  } catch (error) {
    console.warn('Unable to sync super admin profile:', error);
    return existing;
  }
}

export async function touchUserActivity(user: User, existing: UserProfile | null): Promise<void> {
  if (!existing || !user.emailVerified) return;
  const { preferredLanguage, preferredTheme } = getCurrentPrefs();
  try {
    await updateDoc(doc(db, 'users', user.uid), {
      preferredLanguage,
      preferredTheme,
      lastActiveAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking activity touch
  }
}

export async function checkIsAdminRecord(uid: string): Promise<boolean> {
  if (!VALIDATION.idPattern.test(uid)) return false;
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  if (!VALIDATION.idPattern.test(uid)) return null;
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    return snap.data() as UserProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function getOfficialRequest(uid: string): Promise<OfficialRequest | null> {
  if (!VALIDATION.idPattern.test(uid)) return null;
  const path = `official_requests/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'official_requests', uid));
    if (!snap.exists()) return null;
    return snap.data() as OfficialRequest;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

/**
 * Activates a new user immediately as a Citizen (`role: "citizen"`, `status: "active"`).
 * Higher roles cannot be assigned by the client and are blocked by Firestore rules.
 */
export async function activateCitizenProfile(
  user: User,
  preferredLanguage: Language,
  preferredCenterId?: string
): Promise<UserProfile> {
  const uid = user.uid;
  const email = user.email ?? '';
  const displayName = sanitizeString(
    user.displayName || email.split('@')[0] || 'Citizen',
    VALIDATION.maxDisplayName
  );
  const photoURL = isValidPhotoUrl(user.photoURL);

  const payload: Record<string, unknown> = {
    uid,
    email,
    displayName,
    role: 'citizen',
    status: 'active',
    preferredLanguage,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (photoURL) payload.photoURL = photoURL;
  if (preferredCenterId && VALIDATION.idPattern.test(preferredCenterId)) {
    payload.preferredCenterId = preferredCenterId;
  }

  const path = `users/${uid}`;
  try {
    await setDoc(doc(db, 'users', uid), payload);
    const created = await getUserProfile(uid);
    if (!created) throw new Error('Failed to load newly created citizen profile.');
    return created;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export interface OfficialRequestValidationError {
  fullName?: 'required' | 'length';
  jobTitle?: 'required' | 'length';
  workPhone?: 'invalid';
  justification?: 'minLength' | 'maxLength';
}

export function validateOfficialRequestInput(
  input: OfficialRequestInput
): OfficialRequestValidationError {
  const errors: OfficialRequestValidationError = {};
  const fullName = input.fullName.trim();
  const jobTitle = input.jobTitle.trim();
  const workPhone = input.workPhone.trim();
  const justification = input.justification.trim();

  if (fullName.length < 2) errors.fullName = 'required';
  else if (fullName.length > VALIDATION.maxDisplayName) errors.fullName = 'length';

  if (jobTitle.length < 2) errors.jobTitle = 'required';
  else if (jobTitle.length > VALIDATION.maxJobTitle) errors.jobTitle = 'length';

  if (!VALIDATION.egyptPhonePattern.test(workPhone)) errors.workPhone = 'invalid';

  if (justification.length < VALIDATION.minJustification) {
    errors.justification = 'minLength';
  } else if (justification.length > VALIDATION.maxJustification) {
    errors.justification = 'maxLength';
  }

  return errors;
}

/**
 * Atomically submits an Official Account Request (with optional Firebase Storage document)
 * WITHOUT granting official permissions. Keeps `users/{uid}.role` strictly `"citizen"`.
 */
export async function submitOfficialRequest(
  user: User,
  existingProfile: UserProfile | null,
  input: OfficialRequestInput,
  preferredLanguage: Language,
  onUploadProgress?: (percent: number) => void
): Promise<{ profile: UserProfile; request: OfficialRequest }> {
  const uid = user.uid;
  const email = user.email ?? '';
  const fullName = sanitizeString(input.fullName, VALIDATION.maxDisplayName);
  const jobTitle = sanitizeString(input.jobTitle, VALIDATION.maxJobTitle);
  const workPhone = input.workPhone.trim();
  const justification = sanitizeString(input.justification, VALIDATION.maxJustification);
  const photoURL = isValidPhotoUrl(user.photoURL);

  let uploadedDoc: { url: string; name: string; path: string } | null = null;
  if (input.documentFile) {
    uploadedDoc = await uploadOfficialDocument(uid, input.documentFile, onUploadProgress);
  }

  const batch = writeBatch(db);
  const userRef = doc(db, 'users', uid);
  const requestRef = doc(db, 'official_requests', uid);

  const requestPayload: Record<string, unknown> = {
    uid,
    email,
    fullName,
    departmentId: input.departmentId,
    centerId: input.centerId,
    jobTitle,
    workPhone,
    justification,
    status: 'pending',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (uploadedDoc) {
    requestPayload.documentUrl = uploadedDoc.url;
    requestPayload.documentName = sanitizeString(uploadedDoc.name, 200);
    requestPayload.documentPath = uploadedDoc.path;
  }

  batch.set(requestRef, requestPayload);

  if (existingProfile) {
    batch.update(userRef, {
      status: 'pending_approval',
      updatedAt: serverTimestamp(),
    });
  } else {
    const profilePayload: Record<string, unknown> = {
      uid,
      email,
      displayName: fullName,
      role: 'citizen',
      status: 'pending_approval',
      preferredLanguage,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (photoURL) profilePayload.photoURL = photoURL;
    batch.set(userRef, profilePayload);
  }

  try {
    await batch.commit();
    const [profile, request] = await Promise.all([
      getUserProfile(uid),
      getOfficialRequest(uid),
    ]);
    if (!profile || !request) {
      throw new Error('Failed to confirm official account request submission.');
    }
    return { profile, request };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `official_requests/${uid}`);
  }
}
