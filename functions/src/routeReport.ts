/**
 * Trusted Server-Side Report Routing Engine — Firebase Cloud Functions v2
 * (Deploy separately on an upgraded Blaze/IAM project)
 *
 * Trigger: executes when a new document is created in `reports/{reportId}`.
 * 1. Validates coordinates within Sohag Governorate bounds (26.08..26.98, 31.18..32.35).
 * 2. Matches active `routing_rules` by specificity:
 *      (category + districtId + villageId) -> (category + districtId) -> (category + all_governorate)
 * 3. If matched: assigns `departmentId`, sets `routingStatus: 'routed'`, `status: 'assigned'`.
 * 4. If unmatched: sets `departmentId: 'unassigned'`, `routingStatus: 'unmatched'`, `status: 'under_review'`
 *    so the report appears in the Super Admin Review Queue.
 * 5. Atomically appends an immutable entry to `status_history`.
 */

import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

const SOHAG_BOUNDS = {
  minLat: 26.08,
  maxLat: 26.98,
  minLng: 31.18,
  maxLng: 32.35,
};

interface RoutingRuleDoc {
  id: string;
  category: string;
  districtId: string;
  villageId?: string;
  departmentId: string;
  priority: number;
  active: boolean;
}

function isWithinSohag(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    lat >= SOHAG_BOUNDS.minLat &&
    lat <= SOHAG_BOUNDS.maxLat &&
    lng >= SOHAG_BOUNDS.minLng &&
    lng <= SOHAG_BOUNDS.maxLng
  );
}

function matchRule(
  rules: RoutingRuleDoc[],
  category: string,
  districtId: string,
  villageId?: string
): RoutingRuleDoc | null {
  const active = rules.filter((r) => r.active && r.category === category);
  if (active.length === 0) return null;

  if (villageId) {
    const exact = active
      .filter((r) => r.districtId === districtId && r.villageId === villageId)
      .sort((a, b) => b.priority - a.priority)[0];
    if (exact) return exact;
  }

  const districtLevel = active
    .filter((r) => r.districtId === districtId && !r.villageId)
    .sort((a, b) => b.priority - a.priority)[0];
  if (districtLevel) return districtLevel;

  return (
    active
      .filter((r) => r.districtId === 'all_governorate')
      .sort((a, b) => b.priority - a.priority)[0] ?? null
  );
}

export async function routeCreatedReport(reportId: string): Promise<{
  routed: boolean;
  departmentId: string;
  status: 'assigned' | 'under_review';
  routingRuleId?: string;
}> {
  const databaseId = (process.env.FIRESTORE_DB_ID ?? '').trim();
  const app = getApps().length > 0 ? getApp() : initializeApp();
  const db =
    databaseId && databaseId !== '(default)' ? getFirestore(app, databaseId) : getFirestore(app);

  const reportRef = db.collection('reports').doc(reportId);
  const reportSnap = await reportRef.get();
  if (!reportSnap.exists) {
    throw new Error(`Report ${reportId} not found.`);
  }

  const data = reportSnap.data() ?? {};
  const category = String(data.category ?? '');
  const districtId = String(data.districtId ?? data.centerId ?? '');
  const villageId = data.villageId ? String(data.villageId) : undefined;
  const ownerId = String(data.ownerId ?? '');
  const previousStatus = String(data.status ?? 'submitted');
  const validBounds =
    data.lat === undefined || data.lng === undefined || isWithinSohag(data.lat, data.lng);

  const rulesSnap = await db
    .collection('routing_rules')
    .where('category', '==', category)
    .where('active', '==', true)
    .get();
  const rules = rulesSnap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as Omit<RoutingRuleDoc, 'id'>),
  }));

  const matched = validBounds ? matchRule(rules, category, districtId, villageId) : null;
  const nextDept = matched ? matched.departmentId : 'unassigned';
  const nextStatus: 'assigned' | 'under_review' = matched ? 'assigned' : 'under_review';
  const nextRoutingStatus = matched ? 'routed' : 'unmatched';

  const historyRef = db.collection('status_history').doc(`hist-route-${reportId}-${Date.now()}`);
  const eventRef = reportRef.collection('events').doc(`ev-route-${Date.now()}`);

  await db.runTransaction(async (tx) => {
    const updatePayload: Record<string, unknown> = {
      departmentId: nextDept,
      routingStatus: nextRoutingStatus,
      status: nextStatus,
      updatedAt: FieldValue.serverTimestamp(),
    };
    if (matched) updatePayload.routingRuleId = matched.id;

    tx.update(reportRef, updatePayload);

    const note = matched
      ? `Automatically routed to ${nextDept} via rule ${matched.id}.`
      : validBounds
        ? 'No active routing rule matched. Placed in Super Admin Review Queue.'
        : 'Coordinates outside Sohag Governorate bounds. Placed in Super Admin Review Queue.';

    tx.set(historyRef, {
      entityType: 'report',
      entityId: reportId,
      reportId,
      reportOwnerId: ownerId,
      departmentId: nextDept,
      fromStatus: previousStatus,
      toStatus: nextStatus,
      ...(matched ? { routingRuleId: matched.id } : {}),
      note,
      actorUid: 'system-router',
      actorName: 'Automated Routing Engine',
      actorRole: 'system',
      createdAt: FieldValue.serverTimestamp(),
    });

    tx.set(eventRef, {
      status: nextStatus,
      actorUid: 'system-router',
      actorName: 'Automated Routing Engine',
      note,
      createdAt: FieldValue.serverTimestamp(),
    });
  });

  return {
    routed: Boolean(matched),
    departmentId: nextDept,
    status: nextStatus,
    routingRuleId: matched?.id,
  };
}
