/**
 * Server-Side Super Admin Bootstrap — Firebase Cloud Functions v2 (Deploy separately on upgraded Blaze/IAM project)
 *
 * NOTE: On Google-hosted (Starter Tier) AI Studio preview projects, server-side
 * firebase-admin IAM access is unavailable. To deploy this Cloud Function, upgrade
 * the Firebase project to a user-owned project with billing/IAM enabled and set:
 *   - SUPER_ADMIN_EMAIL (e.g. alihossama2013@gmail.com)
 *   - SUPER_ADMIN_UID   (exact verified Firebase Auth UID)
 *   - FIRESTORE_DB_ID   (e.g. ai-studio-remixsohagpulse-95bcaaeb-e993-4cc9-a682-7a32ec693fb0)
 *
 * Never import firebase-admin into client-side src/ code or commit service-account keys.
 */

import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

export interface BootstrapResult {
  bootstrapped: boolean;
  uid?: string;
  reason?: string;
}

export async function bootstrapPrimarySuperAdmin(): Promise<BootstrapResult> {
  const expectedEmail = (process.env.SUPER_ADMIN_EMAIL ?? '').trim().toLowerCase();
  const expectedUid = (process.env.SUPER_ADMIN_UID ?? '').trim();
  const databaseId = (process.env.FIRESTORE_DB_ID ?? '').trim();

  if (!expectedEmail || !expectedUid) {
    return {
      bootstrapped: false,
      reason: 'SUPER_ADMIN_EMAIL and SUPER_ADMIN_UID environment variables are required.',
    };
  }

  const app = getApps().length > 0 ? getApp() : initializeApp();
  const adminAuth = getAuth(app);
  const db = databaseId && databaseId !== '(default)' ? getFirestore(app, databaseId) : getFirestore(app);

  // Verify the exact Google identity (UID + verified email match).
  const userRecord = await adminAuth.getUser(expectedUid);
  const actualEmail = (userRecord.email ?? '').trim().toLowerCase();

  if (!userRecord.emailVerified || actualEmail !== expectedEmail) {
    return {
      bootstrapped: false,
      reason: 'Verified Google identity check failed: UID and verified email do not match.',
    };
  }

  const adminRef = db.collection('admins').doc(expectedUid);
  const userRef = db.collection('users').doc(expectedUid);
  const auditRef = db.collection('audit_logs').doc(`bootstrap-${expectedUid}`);

  await db.runTransaction(async (tx) => {
    const existingAdmin = await tx.get(adminRef);
    if (existingAdmin.exists) return;

    tx.set(adminRef, {
      uid: expectedUid,
      email: actualEmail,
      note: 'Primary Super Admin bootstrapped via verified server environment configuration.',
    });

    tx.set(
      userRef,
      {
        uid: expectedUid,
        email: actualEmail,
        displayName: userRecord.displayName || 'Primary Super Admin',
        role: 'super_admin',
        status: 'active',
        preferredLanguage: 'en',
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    tx.set(auditRef, {
      action: 'super_admin_bootstrap',
      actorUid: expectedUid,
      actorEmail: actualEmail,
      targetUid: expectedUid,
      targetEmail: actualEmail,
      details: 'Verified primary Super Admin account initialized via server bootstrap.',
      createdAt: FieldValue.serverTimestamp(),
    });
  });

  return { bootstrapped: true, uid: expectedUid };
}
