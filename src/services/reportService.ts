import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type {
  AppNotification,
  CivicReport,
  IssueCategoryId,
  ReportEvent,
  StatusHistoryEntry,
  UserMessage,
} from '../types';
import { encodeGeohash, isWithinSohagBounds } from '../utilities/geo';
import { db, handleFirestoreError, OperationType } from './firebase';
import { resolveRoutingRule } from './geographicData';
import { listRoutingRules } from './routingService';
import { uploadReportPhoto } from './storageService';

const REF_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateReferenceNumber(): string {
  const bytes = new Uint8Array(5);
  crypto.getRandomValues(bytes);
  let suffix = '';
  for (let i = 0; i < 5; i += 1) {
    suffix += REF_ALPHABET[bytes[i] % REF_ALPHABET.length];
  }
  return `SP-2026-${suffix}`;
}

export function generateReportId(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  const rand = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `rep-${Date.now()}-${rand}`;
}

export interface CreateReportInput {
  ownerId: string;
  ownerName: string;
  title: string;
  description: string;
  category: IssueCategoryId;
  districtId: string;
  villageId?: string;
  neighborhood?: string;
  locationText: string;
  lat: number;
  lng: number;
  photos: File[];
}

export interface CreatedReportResult {
  id: string;
  referenceNumber: string;
  routingStatus: 'routed' | 'unmatched';
  departmentId: IssueCategoryId | 'unassigned';
  status: 'assigned' | 'under_review';
  geohash: string;
}

/**
 * Creates a fresh civic report every time — repeated citizen reports are NEVER
 * silently discarded. Validates Sohag bounds, encodes geohash, checks active
 * Firestore routing_rules (enforced again by firestore.rules!), and records
 * an immutable entry in `status_history`.
 *
 * If no routing rule matches, the report is placed in the Super Admin Review
 * Queue with status `under_review` and departmentId `unassigned`.
 */
export async function createCivicReport(
  input: CreateReportInput,
  onPhotoProgress?: (fileIndex: number, percent: number) => void
): Promise<CreatedReportResult> {
  if (!isWithinSohagBounds(input.lat, input.lng)) {
    throw new Error('OUT_OF_SOHAG_BOUNDS');
  }

  const reportId = generateReportId();
  const referenceNumber = generateReferenceNumber();
  const lat = Number(input.lat.toFixed(6));
  const lng = Number(input.lng.toFixed(6));
  const geohash = encodeGeohash(lat, lng, 7);

  // Check active routing_rules (read-only verified lookup; firestore.rules re-validates match!)
  let matchedRule = null;
  try {
    const activeRules = await listRoutingRules();
    matchedRule = resolveRoutingRule(
      activeRules,
      input.category,
      input.districtId,
      input.villageId
    );
  } catch {
    matchedRule = null;
  }

  const isMatched = Boolean(matchedRule);
  const departmentId: IssueCategoryId | 'unassigned' = matchedRule
    ? matchedRule.departmentId
    : 'unassigned';
  const routingStatus: 'routed' | 'unmatched' = isMatched ? 'routed' : 'unmatched';
  const initialStatus: 'assigned' | 'under_review' = isMatched ? 'assigned' : 'under_review';

  // Upload all photos in parallel with per-file progress feedback before committing Firestore report.
  const photoUrls = await Promise.all(
    input.photos.map(async (file, i) => {
      const uploaded = await uploadReportPhoto(
        input.ownerId,
        reportId,
        file,
        (pct) => {
          onPhotoProgress?.(i, pct);
        },
        departmentId
      );
      return uploaded.url;
    })
  );

  const batch = writeBatch(db);
  const reportRef = doc(db, 'reports', reportId);
  const eventRef = doc(db, 'reports', reportId, 'events', `ev-init-${Date.now()}`);
  const historyRef = doc(db, 'status_history', `hist-init-${reportId}`);

  const safeActorName = input.ownerName.trim().slice(0, 120) || 'Citizen';

  const payload: Record<string, unknown> = {
    referenceNumber,
    ownerId: input.ownerId,
    ownerName: safeActorName,
    title: input.title.trim().slice(0, 140),
    description: input.description.trim().slice(0, 2000),
    category: input.category,
    departmentId,
    centerId: input.districtId,
    districtId: input.districtId,
    ...(input.villageId ? { villageId: input.villageId.slice(0, 60) } : {}),
    ...(input.neighborhood?.trim() ? { neighborhood: input.neighborhood.trim().slice(0, 120) } : {}),
    locationText: input.locationText.trim().slice(0, 240),
    lat,
    lng,
    geohash,
    latitude: lat,
    longitude: lng,
    routingStatus,
    ...(matchedRule ? { routingRuleId: matchedRule.id } : {}),
    status: initialStatus,
    photoUrls,
    photoCount: photoUrls.length,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const note = matchedRule
    ? `Submitted (${referenceNumber}) and auto-routed to ${departmentId} via rule ${matchedRule.id}.`
    : `Submitted (${referenceNumber}). No matching routing rule — queued for Super Admin Review (under_review).`;

  batch.set(reportRef, payload);
  batch.set(eventRef, {
    status: initialStatus,
    actorUid: input.ownerId,
    actorName: safeActorName,
    note,
    createdAt: serverTimestamp(),
  });
  batch.set(historyRef, {
    entityType: 'report',
    entityId: reportId,
    reportId,
    reportOwnerId: input.ownerId,
    departmentId,
    fromStatus: 'submitted',
    toStatus: initialStatus,
    ...(matchedRule ? { routingRuleId: matchedRule.id } : {}),
    note,
    actorUid: input.ownerId,
    actorName: safeActorName,
    actorRole: 'citizen',
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return {
      id: reportId,
      referenceNumber,
      routingStatus,
      departmentId,
      status: initialStatus,
      geohash,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `reports/${reportId}`);
  }
}

export function subscribeUserReports(
  uid: string,
  onData: (reports: CivicReport[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const path = 'reports';
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<CivicReport, 'id'>),
      }));
      onData(items);
    },
    (error) => {
      onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {
        // Error surfaced cleanly via onError callback
      }
    }
  );
}

export async function getReportEvents(reportId: string): Promise<ReportEvent[]> {
  const path = `reports/${reportId}/events`;
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'asc'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<ReportEvent, 'id'>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function getReportStatusHistory(
  ownerId: string,
  reportId: string
): Promise<StatusHistoryEntry[]> {
  try {
    const q = query(
      collection(db, 'status_history'),
      where('reportOwnerId', '==', ownerId),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<StatusHistoryEntry, 'id'>) }))
      .filter((item) => item.reportId === reportId || item.entityId === reportId)
      .sort((a, b) => toMillis(a.createdAt) - toMillis(b.createdAt));
  } catch {
    return [];
  }
}

export function subscribeUserNotifications(
  uid: string,
  onData: (items: AppNotification[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = 'notifications';
  const q = query(collection(db, path), where('userId', '==', uid), limit(60));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<AppNotification, 'id'>),
      }));
      items.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
      onData(items);
    },
    (error) => {
      onError?.(error);
    }
  );
}

export async function markNotificationRead(id: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', id), { read: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `notifications/${id}`);
  }
}

export function subscribeUserMessages(
  uid: string,
  onData: (items: UserMessage[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = 'messages';
  const q = query(collection(db, path), where('recipientId', '==', uid), limit(30));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<UserMessage, 'id'>),
      }));
      items.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
      onData(items);
    },
    (error) => {
      onError?.(error);
    }
  );
}

export async function markMessageRead(id: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'messages', id), { read: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `messages/${id}`);
  }
}

export function toMillis(value: unknown): number {
  if (!value) return 0;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (typeof value === 'object' && value !== null) {
    if ('toMillis' in value) {
      const fn = (value as { toMillis?: () => number }).toMillis;
      if (typeof fn === 'function') return fn.call(value);
    }
    if ('seconds' in value && typeof (value as { seconds?: unknown }).seconds === 'number') {
      const secs = (value as { seconds: number }).seconds;
      const nanos =
        'nanoseconds' in value && typeof (value as { nanoseconds?: unknown }).nanoseconds === 'number'
          ? (value as { nanoseconds: number }).nanoseconds
          : 0;
      return secs * 1000 + Math.floor(nanos / 1e6);
    }
  }
  return 0;
}
