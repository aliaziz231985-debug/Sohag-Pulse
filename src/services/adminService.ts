import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import type {
  AuditLog,
  CivicReport,
  IssueCategoryId,
  OfficialRequest,
  ReportStatus,
  UserProfile,
} from '../types';
import { db, handleFirestoreError, OperationType } from './firebase';
import { toMillis } from './reportService';

function makeDocId(prefix: string): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  const token = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}-${Date.now()}-${token}`;
}

export async function listOfficialRequests(): Promise<OfficialRequest[]> {
  const path = 'official_requests';
  try {
    const q = query(
      collection(db, path),
      orderBy('createdAt', 'desc'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as OfficialRequest);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listAllUsersForAdmin(): Promise<UserProfile[]> {
  const path = 'users';
  try {
    const q = query(collection(db, path), limit(250));
    const snap = await getDocs(q);
    const byUid = new Map<string, UserProfile>();
    for (const d of snap.docs) {
      const data = d.data() as Partial<UserProfile>;
      const uid = typeof data.uid === 'string' && data.uid.trim() ? data.uid.trim() : d.id;
      if (!byUid.has(uid)) {
        byUid.set(uid, {
          ...(data as UserProfile),
          uid,
        });
      }
    }
    return Array.from(byUid.values()).sort((a, b) => {
      const ta = Math.max(toMillis(a.lastActiveAt), toMillis(a.updatedAt), toMillis(a.createdAt));
      const tb = Math.max(toMillis(b.lastActiveAt), toMillis(b.updatedAt), toMillis(b.createdAt));
      return tb - ta;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listAuditLogs(): Promise<AuditLog[]> {
  const path = 'audit_logs';
  try {
    const q = query(
      collection(db, path),
      orderBy('createdAt', 'desc'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLog, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

interface ReviewActor {
  uid: string;
  email: string;
}

export async function approveOfficialRequest(
  actor: ReviewActor,
  request: OfficialRequest,
  assignedDepartmentId: IssueCategoryId,
  assignedCenterId: string,
  assignedRole: 'department_officer' | 'super_admin',
  reviewNote: string
): Promise<void> {
  const batch = writeBatch(db);
  const trimmedNote = reviewNote.trim().slice(0, 500);

  batch.update(doc(db, 'official_requests', request.uid), {
    status: 'approved',
    assignedDepartmentId,
    assignedCenterId,
    assignedRole,
    reviewNote: trimmedNote || 'Approved by Super Admin.',
    reviewedBy: actor.uid,
    reviewedByEmail: actor.email,
    reviewedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'users', request.uid), {
    role: assignedRole,
    status: 'active',
    departmentId: assignedDepartmentId,
    assignedCenterId,
    updatedAt: serverTimestamp(),
  });

  const auditId = makeDocId('audit');
  batch.set(doc(db, 'audit_logs', auditId), {
    action: 'official_request_approved',
    actorUid: actor.uid,
    actorEmail: actor.email,
    targetUid: request.uid,
    targetEmail: request.email,
    details: `Approved as ${assignedRole} for dept=${assignedDepartmentId}, center=${assignedCenterId}.`,
    createdAt: serverTimestamp(),
  });

  const notifId = makeDocId('notif');
  batch.set(doc(db, 'notifications', notifId), {
    userId: request.uid,
    type: 'official_approved',
    titleEn: 'Official account approved',
    titleAr: 'تم اعتماد حسابك الحكومي',
    bodyEn: trimmedNote || 'Your Government Official request has been approved. Sign in again to access your dashboard.',
    bodyAr: trimmedNote || 'تمت الموافقة على طلب حسابك الحكومي. يمكنك الآن دخول لوحة الجهة الحكومية.',
    targetRoute: assignedRole === 'super_admin' ? 'admin' : 'department',
    read: false,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `official_requests/${request.uid}`);
  }
}

export async function rejectOfficialRequest(
  actor: ReviewActor,
  request: OfficialRequest,
  reason: string
): Promise<void> {
  const trimmedReason = reason.trim().slice(0, 500);
  const batch = writeBatch(db);

  batch.update(doc(db, 'official_requests', request.uid), {
    status: 'rejected',
    reviewNote: trimmedReason,
    reviewedBy: actor.uid,
    reviewedByEmail: actor.email,
    reviewedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'users', request.uid), {
    role: 'citizen',
    status: 'rejected',
    updatedAt: serverTimestamp(),
  });

  const auditId = makeDocId('audit');
  batch.set(doc(db, 'audit_logs', auditId), {
    action: 'official_request_rejected',
    actorUid: actor.uid,
    actorEmail: actor.email,
    targetUid: request.uid,
    targetEmail: request.email,
    details: `Rejected official request. Reason: ${trimmedReason}`,
    createdAt: serverTimestamp(),
  });

  const notifId = makeDocId('notif');
  batch.set(doc(db, 'notifications', notifId), {
    userId: request.uid,
    type: 'official_rejected',
    titleEn: 'Official account request rejected',
    titleAr: 'تم رفض طلب الحساب الحكومي',
    bodyEn: `Reason: ${trimmedReason}`,
    bodyAr: `السبب: ${trimmedReason}`,
    targetRoute: 'suspended',
    read: false,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `official_requests/${request.uid}`);
  }
}

export async function suspendOfficialAccount(
  actor: ReviewActor,
  request: OfficialRequest,
  reason: string
): Promise<void> {
  const trimmedReason = reason.trim().slice(0, 500);
  const batch = writeBatch(db);

  batch.update(doc(db, 'official_requests', request.uid), {
    status: 'suspended',
    reviewNote: trimmedReason,
    reviewedBy: actor.uid,
    reviewedByEmail: actor.email,
    reviewedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'users', request.uid), {
    status: 'suspended',
    updatedAt: serverTimestamp(),
  });

  const auditId = makeDocId('audit');
  batch.set(doc(db, 'audit_logs', auditId), {
    action: 'official_request_suspended',
    actorUid: actor.uid,
    actorEmail: actor.email,
    targetUid: request.uid,
    targetEmail: request.email,
    details: `Suspended official account. Reason: ${trimmedReason}`,
    createdAt: serverTimestamp(),
  });

  const notifId = makeDocId('notif');
  batch.set(doc(db, 'notifications', notifId), {
    userId: request.uid,
    type: 'official_suspended',
    titleEn: 'Official account suspended',
    titleAr: 'تم تعليق صلاحيات الحساب الحكومي',
    bodyEn: `Reason: ${trimmedReason}`,
    bodyAr: `السبب: ${trimmedReason}`,
    targetRoute: 'suspended',
    read: false,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `official_requests/${request.uid}`);
  }
}

export interface AdminReportUpdateInput {
  actor: { uid: string; email: string; name: string };
  report: CivicReport;
  departmentId: IssueCategoryId | 'unassigned';
  nextStatus: ReportStatus;
  note?: string;
  resolutionNote?: string;
  rejectionReason?: string;
}

/**
 * Atomic Super Admin update allowing instant Mark as Solved, status updates,
 * or department reassignment across all citizen reports (including unassigned).
 */
export async function adminUpdateOrRouteReport(
  input: AdminReportUpdateInput
): Promise<void> {
  const { actor, report, departmentId, nextStatus } = input;
  const batch = writeBatch(db);
  const deptChanged = departmentId !== report.departmentId;

  const updatePayload: Record<string, unknown> = {
    status: nextStatus,
    departmentId,
    updatedAt: serverTimestamp(),
  };

  if (deptChanged) {
    updatePayload.routingStatus = departmentId === 'unassigned' ? 'unmatched' : 'manual';
  }
  if (input.resolutionNote?.trim()) {
    updatePayload.resolutionNote = input.resolutionNote.trim().slice(0, 1000);
  }
  if (nextStatus === 'rejected' && input.rejectionReason?.trim()) {
    updatePayload.rejectionReason = input.rejectionReason.trim().slice(0, 500);
  }

  batch.update(doc(db, 'reports', report.id), updatePayload);

  const trimmedNote =
    input.note?.trim().slice(0, 600) ||
    (nextStatus === 'resolved'
      ? `Marked as resolved by Super Admin (${actor.email}).`
      : deptChanged
        ? `Reassigned to ${departmentId} and set status to ${nextStatus} by Super Admin.`
        : `Status updated from ${report.status} to ${nextStatus} by Super Admin.`);

  batch.set(doc(db, 'status_history', makeDocId('hist')), {
    entityType: 'report',
    entityId: report.id,
    reportId: report.id,
    reportOwnerId: report.ownerId,
    departmentId,
    fromStatus: report.status,
    toStatus: nextStatus,
    note: trimmedNote,
    ...(nextStatus === 'rejected' && input.rejectionReason?.trim()
      ? { reason: input.rejectionReason.trim().slice(0, 500) }
      : {}),
    actorUid: actor.uid,
    actorName: actor.name.slice(0, 120) || 'Super Admin',
    actorRole: 'super_admin',
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'reports', report.id, 'events', makeDocId('ev')), {
    status: nextStatus,
    actorUid: actor.uid,
    actorName: actor.name.slice(0, 120) || 'Super Admin',
    note: trimmedNote.slice(0, 500),
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'audit_logs', makeDocId('audit')), {
    action: 'report_manual_routed',
    actorUid: actor.uid,
    actorEmail: actor.email,
    targetUid: report.id,
    details: `Admin updated ${report.referenceNumber}: dept=${departmentId}, status=${nextStatus}.`,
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
