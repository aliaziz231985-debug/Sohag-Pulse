import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import type {
  CivicReport,
  GeographicArea,
  IssueCategoryId,
  RoutingRule,
} from '../types';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  DEFAULT_ROUTING_RULES,
  SOHAG_GEOGRAPHIC_AREAS,
} from './geographicData';

function makeDocId(prefix: string): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  const rand = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}-${Date.now()}-${rand}`;
}

const GEO_CACHE_TTL_MS = 5 * 60 * 1000;
const RULES_CACHE_TTL_MS = 60 * 1000;

let geoCache: { data: GeographicArea[]; expiresAt: number } | null = null;
let rulesCache: { data: RoutingRule[]; expiresAt: number } | null = null;

export function invalidateRoutingCaches(): void {
  geoCache = null;
  rulesCache = null;
}

export async function listGeographicAreas(forceRefresh = false): Promise<GeographicArea[]> {
  if (!forceRefresh && geoCache && Date.now() < geoCache.expiresAt) {
    return geoCache.data;
  }
  try {
    const snap = await getDocs(query(collection(db, 'geographic_areas'), limit(50)));
    const data = snap.empty ? SOHAG_GEOGRAPHIC_AREAS : snap.docs.map((d) => d.data() as GeographicArea);
    geoCache = { data, expiresAt: Date.now() + GEO_CACHE_TTL_MS };
    return data;
  } catch {
    // Public catalog gracefully falls back to bundled Sohag areas
    return SOHAG_GEOGRAPHIC_AREAS;
  }
}

export async function seedGeographicAreas(): Promise<number> {
  const batch = writeBatch(db);
  for (const area of SOHAG_GEOGRAPHIC_AREAS) {
    batch.set(doc(db, 'geographic_areas', area.id), area);
  }
  try {
    await batch.commit();
    geoCache = null;
    return SOHAG_GEOGRAPHIC_AREAS.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'geographic_areas');
  }
}

export async function listRoutingRules(forceRefresh = false): Promise<RoutingRule[]> {
  if (!forceRefresh && rulesCache && Date.now() < rulesCache.expiresAt) {
    return rulesCache.data;
  }
  try {
    const snap = await getDocs(query(collection(db, 'routing_rules'), limit(100)));
    const data = snap.docs.map((d) => ({
      ...(d.data() as RoutingRule),
      id: d.id,
    }));
    rulesCache = { data, expiresAt: Date.now() + RULES_CACHE_TTL_MS };
    return data;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'routing_rules');
  }
}

export async function seedDefaultRoutingRules(actor: {
  uid: string;
  email: string;
}): Promise<number> {
  const batch = writeBatch(db);
  for (const rule of DEFAULT_ROUTING_RULES) {
    batch.set(doc(db, 'routing_rules', rule.id), {
      ...rule,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  batch.set(doc(db, 'audit_logs', makeDocId('audit')), {
    action: 'routing_rule_updated',
    actorUid: actor.uid,
    actorEmail: actor.email,
    targetUid: 'routing_rules',
    details: `Seeded ${DEFAULT_ROUTING_RULES.length} default Sohag routing rules.`,
    createdAt: serverTimestamp(),
  });
  try {
    await batch.commit();
    rulesCache = null;
    return DEFAULT_ROUTING_RULES.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'routing_rules');
  }
}

export async function saveRoutingRule(
  rule: Omit<RoutingRule, 'createdAt' | 'updatedAt'>,
  actor: { uid: string; email: string }
): Promise<void> {
  const safeId = rule.id.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 80);
  if (!safeId) throw new Error('Routing rule ID must contain letters or numbers.');
  const batch = writeBatch(db);
  batch.set(doc(db, 'routing_rules', safeId), {
    id: safeId,
    category: rule.category,
    districtId: rule.districtId,
    ...(rule.villageId ? { villageId: rule.villageId } : {}),
    departmentId: rule.departmentId,
    priority: Number(rule.priority) || 10,
    active: Boolean(rule.active),
    ...(rule.description ? { description: rule.description.slice(0, 300) } : {}),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'audit_logs', makeDocId('audit')), {
    action: 'routing_rule_updated',
    actorUid: actor.uid,
    actorEmail: actor.email,
    targetUid: safeId,
    details: `Saved rule ${safeId}: ${rule.category} + ${rule.districtId}${rule.villageId ? `/${rule.villageId}` : ''} -> ${rule.departmentId} (active=${rule.active}).`,
    createdAt: serverTimestamp(),
  });
  try {
    await batch.commit();
    rulesCache = null;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `routing_rules/${safeId}`);
  }
}

export async function deleteRoutingRule(
  ruleId: string,
  actor: { uid: string; email: string }
): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'routing_rules', ruleId));
  batch.set(doc(db, 'audit_logs', makeDocId('audit')), {
    action: 'routing_rule_updated',
    actorUid: actor.uid,
    actorEmail: actor.email,
    targetUid: ruleId,
    details: `Deleted routing rule ${ruleId}.`,
    createdAt: serverTimestamp(),
  });
  try {
    await batch.commit();
    rulesCache = null;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `routing_rules/${ruleId}`);
  }
}

export async function listUnmatchedReports(): Promise<CivicReport[]> {
  try {
    const q = query(
      collection(db, 'reports'),
      where('status', '==', 'under_review'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<CivicReport, 'id'>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'reports');
  }
}

export async function manualRouteReport(
  actor: { uid: string; email: string; name: string },
  report: CivicReport,
  departmentId: IssueCategoryId,
  note: string
): Promise<void> {
  const batch = writeBatch(db);
  const trimmedNote =
    note.trim().slice(0, 500) ||
    `Manually routed by Super Admin to ${departmentId} department.`;

  batch.update(doc(db, 'reports', report.id), {
    departmentId,
    routingStatus: 'manual',
    status: 'assigned',
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'status_history', makeDocId('hist')), {
    entityType: 'report',
    entityId: report.id,
    reportId: report.id,
    reportOwnerId: report.ownerId,
    departmentId,
    fromStatus: report.status,
    toStatus: 'assigned',
    note: trimmedNote,
    actorUid: actor.uid,
    actorName: actor.name.slice(0, 120) || 'Super Admin',
    actorRole: 'super_admin',
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'reports', report.id, 'events', makeDocId('ev')), {
    status: 'assigned',
    actorUid: actor.uid,
    actorName: actor.name.slice(0, 120) || 'Super Admin',
    note: trimmedNote,
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'audit_logs', makeDocId('audit')), {
    action: 'report_manual_routed',
    actorUid: actor.uid,
    actorEmail: actor.email,
    targetUid: report.id,
    details: `Manually routed report ${report.referenceNumber} (${report.category}) to department=${departmentId}.`,
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'notifications', makeDocId('notif')), {
    userId: report.ownerId,
    type: 'report_update',
    titleEn: `Report ${report.referenceNumber} assigned`,
    titleAr: `تم توجيه البلاغ ${report.referenceNumber}`,
    bodyEn: trimmedNote,
    bodyAr: trimmedNote,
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
