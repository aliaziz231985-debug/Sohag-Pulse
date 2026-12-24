import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type {
  CivicReport,
  IssueCategoryId,
  LinkedIssue,
  ReportStatus,
  StatusHistoryEntry,
  UserRole,
} from '../types';
import { calculateIssuePriority } from '../utilities/priority';
import { db, handleFirestoreError, OperationType } from './firebase';
import { toMillis } from './reportService';
import { uploadResolutionProof } from './storageService';

function makeDocId(prefix: string): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  const rand = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}-${Date.now()}-${rand}`;
}

export function generateIssueCode(): string {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  const alpha = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 4; i += 1) suffix += alpha[bytes[i] % alpha.length];
  return `ISS-2026-${suffix}`;
}

export interface DeptActor {
  uid: string;
  name: string;
  role: UserRole;
}

/** Strict department-isolated real-time subscription to department reports */
export function subscribeDepartmentReports(
  departmentId: IssueCategoryId,
  onData: (reports: CivicReport[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const q = query(
    collection(db, 'reports'),
    where('departmentId', '==', departmentId),
    limit(150)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<CivicReport, 'id'>) }))
        .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
      onData(items);
    },
    (error) => {
      onError(error);
    }
  );
}

/** Strict department-isolated real-time subscription to shared linked issues */
export function subscribeDepartmentIssues(
  departmentId: IssueCategoryId,
  onData: (issues: LinkedIssue[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const q = query(
    collection(db, 'issues'),
    where('departmentId', '==', departmentId),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<LinkedIssue, 'id'>) }))
        .sort((a, b) => b.priorityScore - a.priorityScore);
      onData(items);
    },
    (error) => {
      onError(error);
    }
  );
}

/** Strict department-isolated real-time subscription to immutable status_history */
export function subscribeDepartmentStatusHistory(
  departmentId: IssueCategoryId,
  onData: (entries: StatusHistoryEntry[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(
    collection(db, 'status_history'),
    where('departmentId', '==', departmentId),
    limit(120)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<StatusHistoryEntry, 'id'>) }))
        .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
      onData(items);
    },
    (error) => onError?.(error)
  );
}

export interface ReportTransitionInput {
  report: CivicReport;
  actor: DeptActor;
  nextStatus: ReportStatus;
  note: string;
  rejectionReason?: string;
  resolutionNote?: string;
  impactScore?: number;
  proofFiles?: File[];
}

/** Updates a single report status, uploads proof photos, writes immutable status_history & notifies citizen */
export async function transitionReportStatus(
  input: ReportTransitionInput,
  onProgress?: (index: number, pct: number) => void
): Promise<void> {
  const { report, actor, nextStatus } = input;
  const deptId = report.departmentId;
  if (deptId === 'unassigned') {
    throw new Error('Report must be routed to a department before status updates.');
  }

  const files = input.proofFiles ?? [];
  const uploadedUrls = await Promise.all(
    files.map(async (file, i) => {
      const res = await uploadResolutionProof(
        deptId,
        report.id,
        file,
        (pct) => {
          onProgress?.(i, pct);
        },
        report.ownerId
      );
      return res.url;
    })
  );

  const existingProofs = Array.isArray(report.proofPhotoUrls) ? report.proofPhotoUrls : [];
  const mergedProofs = [...existingProofs, ...uploadedUrls].slice(0, 5);

  const batch = writeBatch(db);
  const updatePayload: Record<string, unknown> = {
    status: nextStatus,
    updatedAt: serverTimestamp(),
  };

  if (nextStatus === 'rejected' && input.rejectionReason?.trim()) {
    updatePayload.rejectionReason = input.rejectionReason.trim().slice(0, 500);
  }
  if (input.resolutionNote?.trim()) {
    updatePayload.resolutionNote = input.resolutionNote.trim().slice(0, 1000);
  }
  if (typeof input.impactScore === 'number') {
    updatePayload.impactScore = Math.min(5, Math.max(1, Math.round(input.impactScore)));
  }
  if (mergedProofs.length > 0) {
    updatePayload.proofPhotoUrls = mergedProofs;
  }

  batch.update(doc(db, 'reports', report.id), updatePayload);

  const trimmedNote =
    input.note.trim().slice(0, 600) ||
    `Status updated from ${report.status} to ${nextStatus}.`;

  batch.set(doc(db, 'status_history', makeDocId('hist')), {
    entityType: 'report',
    entityId: report.id,
    reportId: report.id,
    reportOwnerId: report.ownerId,
    departmentId: deptId,
    fromStatus: report.status,
    toStatus: nextStatus,
    note: trimmedNote,
    ...(nextStatus === 'rejected' && input.rejectionReason?.trim()
      ? { reason: input.rejectionReason.trim().slice(0, 500) }
      : {}),
    actorUid: actor.uid,
    actorName: actor.name.slice(0, 120) || 'Department Official',
    actorRole: actor.role,
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'reports', report.id, 'events', makeDocId('ev')), {
    status: nextStatus,
    actorUid: actor.uid,
    actorName: actor.name.slice(0, 120) || 'Department Official',
    note: trimmedNote.slice(0, 500),
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'notifications', makeDocId('notif')), {
    userId: report.ownerId,
    type: nextStatus === 'resolved' ? 'report_resolved' : 'status_change',
    titleEn:
      nextStatus === 'resolved'
        ? `Report ${report.referenceNumber} resolved`
        : `Update on ${report.referenceNumber}: ${nextStatus.replace('_', ' ')}`,
    titleAr:
      nextStatus === 'resolved'
        ? `تم حل البلاغ ${report.referenceNumber}`
        : `تحديث على البلاغ ${report.referenceNumber}`,
    bodyEn: input.resolutionNote?.trim() || input.rejectionReason?.trim() || trimmedNote,
    bodyAr: input.resolutionNote?.trim() || input.rejectionReason?.trim() || trimmedNote,
    targetRoute: 'citizen',
    targetTab: 'my-reports',
    targetReportId: report.id,
    read: false,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `reports/${report.id}`);
  }
}

/**
 * Official confirms creating a new shared `issues` document from a report.
 * Individual report stays untouched in `reports`.
 */
export async function createIssueFromReport(
  report: CivicReport,
  actor: DeptActor,
  impactScore = 3
): Promise<string> {
  if (report.departmentId === 'unassigned') {
    throw new Error('Cannot create issue from unassigned report.');
  }

  const issueId = makeDocId('issue');
  const code = generateIssueCode();
  const lat = report.lat ?? report.latitude ?? 26.5569;
  const lng = report.lng ?? report.longitude ?? 31.6948;
  const geohash = report.geohash || 'st4v000';
  const createdMs = toMillis(report.createdAt) || Date.now();
  const priority = calculateIssuePriority({
    reportCount: 1,
    category: report.category,
    createdAtMs: createdMs,
    impactScore,
    status: report.status,
  });

  const batch = writeBatch(db);
  batch.set(doc(db, 'issues', issueId), {
    code,
    title: report.title.slice(0, 140),
    category: report.category,
    departmentId: report.departmentId,
    districtId: report.districtId || report.centerId,
    ...(report.villageId ? { villageId: report.villageId } : {}),
    ...(report.neighborhood ? { neighborhood: report.neighborhood } : {}),
    lat,
    lng,
    geohash,
    status: report.status,
    report_count: 1,
    reportIds: [report.id],
    impactScore: Math.min(5, Math.max(1, Math.round(impactScore))),
    priorityScore: priority.score,
    priorityLevel: priority.level,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'reports', report.id), {
    linkedIssueId: issueId,
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'status_history', makeDocId('hist')), {
    entityType: 'issue',
    entityId: issueId,
    issueId,
    reportId: report.id,
    reportOwnerId: report.ownerId,
    departmentId: report.departmentId,
    fromStatus: report.status,
    toStatus: report.status,
    note: `Created shared issue ${code} linked to report ${report.referenceNumber}.`,
    actorUid: actor.uid,
    actorName: actor.name.slice(0, 120) || 'Department Official',
    actorRole: actor.role,
    createdAt: serverTimestamp(),
  });

  if (report.ownerId && report.ownerId !== actor.uid) {
    batch.set(doc(db, 'notifications', makeDocId('notif')), {
      userId: report.ownerId,
      type: 'department_update',
      titleEn: `Report ${report.referenceNumber} escalated to issue ${code}`,
      titleAr: `تم تصعيد البلاغ ${report.referenceNumber} إلى قضية ${code}`,
      bodyEn: `Your report is now tracked under shared issue ${code} for coordinated action.`,
      bodyAr: `تتم الآن متابعة بلاغك ضمن القضية المشتركة ${code} للتنسيق والحل.`,
      targetRoute: 'citizen',
      targetTab: 'my-reports',
      targetReportId: report.id,
      targetIssueId: issueId,
      read: false,
      createdAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return issueId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `issues/${issueId}`);
  }
}

/**
 * Official confirms linking a repeated report to an existing shared `issues` document.
 * Increments `report_count`, recomputes priority, and NEVER deletes or hides the individual report.
 */
export async function linkReportToExistingIssue(
  report: CivicReport,
  issue: LinkedIssue,
  actor: DeptActor
): Promise<void> {
  if (report.departmentId !== issue.departmentId) {
    throw new Error('Cross-department linking is forbidden.');
  }
  if (issue.reportIds.includes(report.id)) {
    return;
  }
  if (issue.reportIds.length >= 200) {
    throw new Error('This shared issue has reached the maximum of 200 linked reports. Create a new shared issue instead.');
  }

  const nextReportIds = [...issue.reportIds, report.id];
  const nextCount = nextReportIds.length;
  const priority = calculateIssuePriority({
    reportCount: nextCount,
    category: issue.category,
    createdAtMs: toMillis(issue.createdAt) || Date.now(),
    impactScore: issue.impactScore,
    status: issue.status,
  });

  const batch = writeBatch(db);
  batch.update(doc(db, 'issues', issue.id), {
    reportIds: nextReportIds,
    report_count: nextCount,
    priorityScore: priority.score,
    priorityLevel: priority.level,
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'reports', report.id), {
    linkedIssueId: issue.id,
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'status_history', makeDocId('hist')), {
    entityType: 'issue',
    entityId: issue.id,
    issueId: issue.id,
    reportId: report.id,
    reportOwnerId: report.ownerId,
    departmentId: issue.departmentId,
    fromStatus: issue.status,
    toStatus: issue.status,
    note: `Linked repeated report ${report.referenceNumber} into ${issue.code} (report_count=${nextCount}, priority=${priority.score}).`,
    actorUid: actor.uid,
    actorName: actor.name.slice(0, 120) || 'Department Official',
    actorRole: actor.role,
    createdAt: serverTimestamp(),
  });

  if (report.ownerId && report.ownerId !== actor.uid) {
    batch.set(doc(db, 'notifications', makeDocId('notif')), {
      userId: report.ownerId,
      type: 'department_update',
      titleEn: `Report ${report.referenceNumber} linked to ${issue.code}`,
      titleAr: `تم ربط البلاغ ${report.referenceNumber} بالقضية ${issue.code}`,
      bodyEn: `Your report was grouped with ${nextCount - 1} related report(s) to raise priority.`,
      bodyAr: `تم تجميع بلاغك مع بلاغات مشابهة (${nextCount} بلاغات) لرفع أولوية التنفيذ.`,
      targetRoute: 'citizen',
      targetTab: 'my-reports',
      targetReportId: report.id,
      targetIssueId: issue.id,
      read: false,
      createdAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `issues/${issue.id}`);
  }
}

export interface IssueTransitionInput {
  issue: LinkedIssue;
  actor: DeptActor;
  nextStatus: ReportStatus;
  impactScore: number;
  note: string;
  resolutionNote?: string;
  rejectionReason?: string;
  proofFiles?: File[];
  linkedReporterUids?: string[];
}

export async function transitionIssueStatus(
  input: IssueTransitionInput,
  onProgress?: (index: number, pct: number) => void
): Promise<void> {
  const { issue, actor, nextStatus, impactScore } = input;
  const files = input.proofFiles ?? [];
  const uploadedUrls = await Promise.all(
    files.map(async (file, i) => {
      const res = await uploadResolutionProof(issue.departmentId, issue.id, file, (pct) => {
        onProgress?.(i, pct);
      });
      return res.url;
    })
  );
  const existingProofs = Array.isArray(issue.proofPhotoUrls) ? issue.proofPhotoUrls : [];
  const mergedProofs = [...existingProofs, ...uploadedUrls].slice(0, 5);

  const safeImpact = Math.min(5, Math.max(1, Math.round(impactScore)));
  const priority = calculateIssuePriority({
    reportCount: issue.report_count,
    category: issue.category,
    createdAtMs: toMillis(issue.createdAt) || Date.now(),
    impactScore: safeImpact,
    status: nextStatus,
  });

  const batch = writeBatch(db);
  const updatePayload: Record<string, unknown> = {
    status: nextStatus,
    impactScore: safeImpact,
    priorityScore: priority.score,
    priorityLevel: priority.level,
    updatedAt: serverTimestamp(),
  };
  if (input.resolutionNote?.trim()) {
    updatePayload.resolutionNote = input.resolutionNote.trim().slice(0, 1000);
  }
  if (nextStatus === 'rejected' && input.rejectionReason?.trim()) {
    updatePayload.rejectionReason = input.rejectionReason.trim().slice(0, 500);
  }
  if (mergedProofs.length > 0) {
    updatePayload.proofPhotoUrls = mergedProofs;
  }

  batch.update(doc(db, 'issues', issue.id), updatePayload);

  const trimmedNote =
    input.note.trim().slice(0, 600) ||
    `Issue ${issue.code} transitioned from ${issue.status} to ${nextStatus}.`;

  batch.set(doc(db, 'status_history', makeDocId('hist')), {
    entityType: 'issue',
    entityId: issue.id,
    issueId: issue.id,
    departmentId: issue.departmentId,
    fromStatus: issue.status,
    toStatus: nextStatus,
    note: trimmedNote,
    ...(nextStatus === 'rejected' && input.rejectionReason?.trim()
      ? { reason: input.rejectionReason.trim().slice(0, 500) }
      : {}),
    actorUid: actor.uid,
    actorName: actor.name.slice(0, 120) || 'Department Official',
    actorRole: actor.role,
    createdAt: serverTimestamp(),
  });

  const uniqueOwners = Array.from(new Set(input.linkedReporterUids ?? [])).filter(
    (ownerUid) => ownerUid && ownerUid !== actor.uid
  );
  for (const ownerUid of uniqueOwners.slice(0, 25)) {
    batch.set(doc(db, 'notifications', makeDocId('notif')), {
      userId: ownerUid,
      type: nextStatus === 'resolved' ? 'report_resolved' : 'status_change',
      titleEn:
        nextStatus === 'resolved'
          ? `Shared issue ${issue.code} resolved`
          : `Update on issue ${issue.code}: ${nextStatus.replace('_', ' ')}`,
      titleAr:
        nextStatus === 'resolved'
          ? `تم حل القضية المشتركة ${issue.code}`
          : `تحديث على القضية ${issue.code}`,
      bodyEn: (input.resolutionNote?.trim() || input.rejectionReason?.trim() || trimmedNote).slice(0, 400),
      bodyAr: (input.resolutionNote?.trim() || input.rejectionReason?.trim() || trimmedNote).slice(0, 400),
      targetRoute: 'citizen',
      targetTab: 'my-reports',
      targetIssueId: issue.id,
      read: false,
      createdAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `issues/${issue.id}`);
  }
}
