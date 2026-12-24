import {
  arrayUnion,
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type {
  IssueCategoryId,
  PublicIssueUpdate,
  ReportChatMessage,
  ReportStatus,
  UserRole,
} from '../types';
import { db, handleFirestoreError, OperationType } from './firebase';
import { inferMimeType, uploadChatAttachment, uploadResolutionProof } from './storageService';

function makeDocId(prefix: string): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  const rand = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}-${Date.now()}-${rand}`;
}

/**
 * STRICTLY PRIVATE ONE-THREAD-PER-REPORT CHAT
 * Accessible only to the reporting citizen, matching active department staff, or Super Admin.
 */
export function subscribeReportChat(
  reportId: string,
  onData: (messages: ReportChatMessage[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(
    collection(db, 'reports', reportId, 'chat_messages'),
    orderBy('createdAt', 'asc'),
    limit(150)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ReportChatMessage, 'id'>),
        }))
      );
    },
    (error) => onError?.(error)
  );
}

export interface SendChatMessageInput {
  reportId: string;
  reportReference: string;
  reportOwnerId: string;
  reportDepartmentId?: IssueCategoryId | 'unassigned';
  senderId: string;
  senderName: string;
  senderRole: UserRole;
  text: string;
  attachmentFile?: File | null;
}

export async function sendPrivateChatMessage(
  input: SendChatMessageInput,
  onUploadProgress?: (pct: number) => void
): Promise<void> {
  const trimmed = input.text.trim().slice(0, 1500);
  if (!trimmed && !input.attachmentFile) return;

  let attachmentMeta: {
    attachmentUrl?: string;
    attachmentName?: string;
    attachmentType?: string;
  } = {};

  if (input.attachmentFile) {
    const uploaded = await uploadChatAttachment(
      input.reportId,
      input.attachmentFile,
      onUploadProgress,
      {
        reportOwnerId: input.reportOwnerId,
        departmentId: input.reportDepartmentId,
      }
    );
    attachmentMeta = {
      attachmentUrl: uploaded.url,
      attachmentName: uploaded.name.slice(0, 200),
      attachmentType: inferMimeType(input.attachmentFile).slice(0, 100),
    };
  }

  const msgId = makeDocId('msg');
  const safeSenderName = input.senderName.trim().slice(0, 120) || 'User';
  const bodyText =
    trimmed ||
    (attachmentMeta.attachmentName ? `[Attachment: ${attachmentMeta.attachmentName}]` : '');
  const previewText = bodyText.slice(0, 180) || 'New message';

  const batch = writeBatch(db);
  batch.set(doc(db, 'reports', input.reportId, 'chat_messages', msgId), {
    reportId: input.reportId,
    senderId: input.senderId,
    senderName: safeSenderName,
    senderRole: input.senderRole,
    text: bodyText,
    ...attachmentMeta,
    readBy: [input.senderId],
    createdAt: serverTimestamp(),
  });

  // Update parent report chat metadata atomically so matching officers & Super Admins get live chat alerts
  batch.update(doc(db, 'reports', input.reportId), {
    lastChatAt: serverTimestamp(),
    lastChatSenderId: input.senderId,
    lastChatSenderName: safeSenderName,
    lastChatSenderRole: input.senderRole,
    lastChatPreview: previewText,
    updatedAt: serverTimestamp(),
  });

  // Notify citizen persistently when department staff or admin posts a reply
  if (input.senderRole !== 'citizen' && input.reportOwnerId && input.reportOwnerId !== input.senderId) {
    batch.set(doc(db, 'notifications', makeDocId('notif')), {
      userId: input.reportOwnerId,
      type: 'new_message',
      titleEn: `New message on ${input.reportReference}`,
      titleAr: `رسالة جديدة بشأن البلاغ ${input.reportReference}`,
      bodyEn: trimmed.slice(0, 160) || 'An attachment was sent by the department team.',
      bodyAr: trimmed.slice(0, 160) || 'تم إرسال مرفق جديد من فريق الجهة المختصة.',
      targetRoute: 'citizen',
      targetTab: 'my-reports',
      targetReportId: input.reportId,
      read: false,
      createdAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `reports/${input.reportId}/chat_messages/${msgId}`);
  }
}

export async function markChatMessageRead(
  reportId: string,
  messageId: string,
  uid: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'reports', reportId, 'chat_messages', messageId), {
      readBy: arrayUnion(uid),
    });
  } catch {
    // Non-blocking read receipt sync
  }
}

/**
 * PUBLIC ISSUE UPDATES (Official progress posts on linked `issues` — ZERO personal contact info)
 */
export function subscribePublicIssueUpdates(
  issueId: string,
  onData: (updates: PublicIssueUpdate[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(
    collection(db, 'issues', issueId, 'public_updates'),
    orderBy('createdAt', 'desc'),
    limit(60)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<PublicIssueUpdate, 'id'>),
        }))
      );
    },
    (error) => onError?.(error)
  );
}

export interface PostPublicUpdateInput {
  issueId: string;
  issueCode: string;
  departmentId: IssueCategoryId;
  authorUid: string;
  authorRoleLabel: string;
  status: ReportStatus;
  message: string;
  proofFiles?: File[];
  linkedReporterUids: string[];
}

export async function postPublicIssueUpdate(
  input: PostPublicUpdateInput
): Promise<void> {
  const files = input.proofFiles ?? [];
  const proofUrls = await Promise.all(
    files.map(async (file) => {
      const res = await uploadResolutionProof(input.departmentId, input.issueId, file);
      return res.url;
    })
  );

  const updateId = makeDocId('pub');
  const trimmedMsg = input.message.trim().slice(0, 1000);
  const batch = writeBatch(db);

  batch.set(doc(db, 'issues', input.issueId, 'public_updates', updateId), {
    issueId: input.issueId,
    departmentId: input.departmentId,
    authorUid: input.authorUid,
    authorRoleLabel: input.authorRoleLabel.slice(0, 80),
    status: input.status,
    message: trimmedMsg,
    ...(proofUrls.length > 0 ? { proofPhotoUrls: proofUrls.slice(0, 5) } : {}),
    createdAt: serverTimestamp(),
  });

  // Notify every unique linked reporter (no contact info exposed in public_updates!)
  const uniqueOwners = Array.from(new Set(input.linkedReporterUids)).filter(
    (uid) => uid && uid !== input.authorUid
  );
  for (const ownerUid of uniqueOwners.slice(0, 25)) {
    batch.set(doc(db, 'notifications', makeDocId('notif')), {
      userId: ownerUid,
      type: input.status === 'resolved' ? 'report_resolved' : 'department_update',
      titleEn: `Official update on issue ${input.issueCode}`,
      titleAr: `تحديث رسمي على القضية ${input.issueCode}`,
      bodyEn: trimmedMsg.slice(0, 200),
      bodyAr: trimmedMsg.slice(0, 200),
      targetRoute: 'citizen',
      targetTab: 'my-reports',
      targetIssueId: input.issueId,
      read: false,
      createdAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `issues/${input.issueId}/public_updates/${updateId}`);
  }
}

export async function markAllNotificationsRead(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const batch = writeBatch(db);
  for (const id of ids.slice(0, 30)) {
    batch.update(doc(db, 'notifications', id), { read: true });
  }
  try {
    await batch.commit();
  } catch {
    // Non-blocking batch update
  }
}
