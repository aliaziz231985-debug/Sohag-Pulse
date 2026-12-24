import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type {
  CategoryRecord,
  CivicReport,
  DepartmentRecord,
  GeographicArea,
  IssueCategoryId,
} from '../types';
import { isWithinSohagBounds } from '../utilities/geo';
import { db, handleFirestoreError, OperationType } from './firebase';
import { SAMPLE_CATEGORIES } from './previewData';
import { toMillis } from './reportService';
import { invalidateRoutingCaches } from './routingService';

const CATALOG_CACHE_TTL_MS = 2 * 60 * 1000;
let deptCache: { data: DepartmentRecord[]; expiresAt: number } | null = null;
let catCache: { data: CategoryRecord[]; expiresAt: number } | null = null;

function makeDocId(prefix: string): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  const token = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}-${Date.now()}-${token}`;
}

export interface AdminActor {
  uid: string;
  email: string;
}

const DEFAULT_DEPARTMENTS: DepartmentRecord[] = SAMPLE_CATEGORIES.map((c) => ({
  id: c.id,
  nameEn: c.department.en,
  nameAr: c.department.ar,
  descriptionEn: c.description.en,
  descriptionAr: c.description.ar,
  slaHours: c.id === 'water' || c.id === 'lighting' ? 24 : c.id === 'waste' ? 18 : 48,
  active: true,
}));

const DEFAULT_CATEGORIES: CategoryRecord[] = SAMPLE_CATEGORIES.map((c) => ({
  id: c.id,
  nameEn: c.name.en,
  nameAr: c.name.ar,
  descriptionEn: c.description.en,
  descriptionAr: c.description.ar,
  departmentId: c.id,
  severityWeight:
    c.id === 'water' ? 5 : c.id === 'roads' || c.id === 'lighting' ? 4 : c.id === 'other' ? 1 : 3,
  active: true,
}));

export async function listDepartments(forceRefresh = false): Promise<DepartmentRecord[]> {
  if (!forceRefresh && deptCache && Date.now() < deptCache.expiresAt) {
    return deptCache.data;
  }
  try {
    const snap = await getDocs(query(collection(db, 'departments'), limit(100)));
    const data = snap.docs.map((d) => ({
      ...(d.data() as DepartmentRecord),
      id: d.id,
    }));
    deptCache = { data, expiresAt: Date.now() + CATALOG_CACHE_TTL_MS };
    return data;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'departments');
  }
}

export async function seedDefaultDepartments(actor: AdminActor): Promise<number> {
  const batch = writeBatch(db);
  for (const dept of DEFAULT_DEPARTMENTS) {
    batch.set(doc(db, 'departments', dept.id), {
      ...dept,
      updatedAt: serverTimestamp(),
    });
  }
  batch.set(doc(db, 'audit_logs', makeDocId('audit')), {
    action: 'department_updated',
    actorUid: actor.uid,
    actorEmail: actor.email,
    targetUid: 'departments',
    details: `Seeded ${DEFAULT_DEPARTMENTS.length} default Sohag departments.`,
    createdAt: serverTimestamp(),
  });
  await batch.commit();
  deptCache = null;
  return DEFAULT_DEPARTMENTS.length;
}

export async function saveDepartment(
  dept: Omit<DepartmentRecord, 'updatedAt'>,
  actor: AdminActor
): Promise<void> {
  const safeId = dept.id.replace(/[^a-zA-Z0-9_-]/g, '-').toLowerCase().slice(0, 40);
  if (!safeId) throw new Error('Department ID must contain letters or numbers.');
  const batch = writeBatch(db);
  batch.set(doc(db, 'departments', safeId), {
    id: safeId,
    nameEn: dept.nameEn.trim().slice(0, 120),
    nameAr: dept.nameAr.trim().slice(0, 120),
    ...(dept.descriptionEn?.trim() ? { descriptionEn: dept.descriptionEn.trim().slice(0, 300) } : {}),
    ...(dept.descriptionAr?.trim() ? { descriptionAr: dept.descriptionAr.trim().slice(0, 300) } : {}),
    slaHours: Math.min(720, Math.max(1, Number(dept.slaHours) || 48)),
    active: Boolean(dept.active),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'audit_logs', makeDocId('audit')), {
    action: 'department_updated',
    actorUid: actor.uid,
    actorEmail: actor.email,
    targetUid: safeId,
    details: `Saved department ${safeId} (${dept.nameEn}, SLA=${dept.slaHours}h, active=${dept.active}).`,
    createdAt: serverTimestamp(),
  });
  await batch.commit();
  deptCache = null;
}

export async function deleteDepartment(deptId: string, actor: AdminActor): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'departments', deptId));
  batch.set(doc(db, 'audit_logs', makeDocId('audit')), {
    action: 'department_updated',
    actorUid: actor.uid,
    actorEmail: actor.email,
    targetUid: deptId,
    details: `Deleted department ${deptId}.`,
    createdAt: serverTimestamp(),
  });
  await batch.commit();
  deptCache = null;
}

export async function listCategories(forceRefresh = false): Promise<CategoryRecord[]> {
  if (!forceRefresh && catCache && Date.now() < catCache.expiresAt) {
    return catCache.data;
  }
  try {
    const snap = await getDocs(query(collection(db, 'categories'), limit(100)));
    const data = snap.docs.map((d) => ({
      ...(d.data() as CategoryRecord),
      id: d.id,
    }));
    catCache = { data, expiresAt: Date.now() + CATALOG_CACHE_TTL_MS };
    return data;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'categories');
  }
}

export async function seedDefaultCategories(actor: AdminActor): Promise<number> {
  const batch = writeBatch(db);
  for (const cat of DEFAULT_CATEGORIES) {
    batch.set(doc(db, 'categories', cat.id), {
      ...cat,
      updatedAt: serverTimestamp(),
    });
  }
  batch.set(doc(db, 'audit_logs', makeDocId('audit')), {
    action: 'category_updated',
    actorUid: actor.uid,
    actorEmail: actor.email,
    targetUid: 'categories',
    details: `Seeded ${DEFAULT_CATEGORIES.length} default Sohag issue categories.`,
    createdAt: serverTimestamp(),
  });
  await batch.commit();
  catCache = null;
  return DEFAULT_CATEGORIES.length;
}

export async function saveCategory(
  cat: Omit<CategoryRecord, 'updatedAt'>,
  actor: AdminActor
): Promise<void> {
  const safeId = cat.id.replace(/[^a-zA-Z0-9_-]/g, '-').toLowerCase().slice(0, 40);
  if (!safeId) throw new Error('Category ID must contain letters or numbers.');
  const batch = writeBatch(db);
  batch.set(doc(db, 'categories', safeId), {
    id: safeId,
    nameEn: cat.nameEn.trim().slice(0, 120),
    nameAr: cat.nameAr.trim().slice(0, 120),
    ...(cat.descriptionEn?.trim() ? { descriptionEn: cat.descriptionEn.trim().slice(0, 300) } : {}),
    ...(cat.descriptionAr?.trim() ? { descriptionAr: cat.descriptionAr.trim().slice(0, 300) } : {}),
    departmentId: cat.departmentId as IssueCategoryId,
    severityWeight: Math.min(5, Math.max(1, Number(cat.severityWeight) || 3)),
    active: Boolean(cat.active),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'audit_logs', makeDocId('audit')), {
    action: 'category_updated',
    actorUid: actor.uid,
    actorEmail: actor.email,
    targetUid: safeId,
    details: `Saved category ${safeId} -> dept=${cat.departmentId} (severity=${cat.severityWeight}, active=${cat.active}).`,
    createdAt: serverTimestamp(),
  });
  await batch.commit();
  catCache = null;
}

export async function deleteCategory(catId: string, actor: AdminActor): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'categories', catId));
  batch.set(doc(db, 'audit_logs', makeDocId('audit')), {
    action: 'category_updated',
    actorUid: actor.uid,
    actorEmail: actor.email,
    targetUid: catId,
    details: `Deleted category ${catId}.`,
    createdAt: serverTimestamp(),
  });
  await batch.commit();
  catCache = null;
}

export async function saveGeographicArea(
  area: GeographicArea,
  actor: AdminActor
): Promise<void> {
  if (!isWithinSohagBounds(area.lat, area.lng)) {
    throw new Error('Coordinates must be within Sohag Governorate bounds.');
  }
  const safeId = area.id.replace(/[^a-zA-Z0-9_-]/g, '_').toLowerCase().slice(0, 40);
  if (!safeId) throw new Error('Geographic area ID must contain letters or numbers.');
  const batch = writeBatch(db);
  batch.set(doc(db, 'geographic_areas', safeId), {
    id: safeId,
    type: 'district',
    nameEn: area.nameEn.trim().slice(0, 100),
    nameAr: area.nameAr.trim().slice(0, 100),
    lat: Number(area.lat),
    lng: Number(area.lng),
    active: Boolean(area.active),
    villages: area.villages.slice(0, 100),
  });
  batch.set(doc(db, 'audit_logs', makeDocId('audit')), {
    action: 'geographic_area_updated',
    actorUid: actor.uid,
    actorEmail: actor.email,
    targetUid: safeId,
    details: `Saved geographic area ${safeId} (${area.nameEn}, villages=${area.villages.length}, active=${area.active}).`,
    createdAt: serverTimestamp(),
  });
  await batch.commit();
  invalidateRoutingCaches();
}

export async function deleteGeographicArea(areaId: string, actor: AdminActor): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'geographic_areas', areaId));
  batch.set(doc(db, 'audit_logs', makeDocId('audit')), {
    action: 'geographic_area_updated',
    actorUid: actor.uid,
    actorEmail: actor.email,
    targetUid: areaId,
    details: `Deleted geographic area ${areaId}.`,
    createdAt: serverTimestamp(),
  });
  await batch.commit();
  invalidateRoutingCaches();
}

export async function listAllReportsForAdmin(): Promise<CivicReport[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'reports'), orderBy('createdAt', 'desc'), limit(300))
    );
    return snap.docs
      .map((d) => ({
        id: d.id,
        ...(d.data() as Omit<CivicReport, 'id'>),
      }))
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'reports');
  }
}

/** Real-time Super Admin subscription to all citizen reports across every category */
export function subscribeAllReportsForAdmin(
  onData: (reports: CivicReport[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(collection(db, 'reports'), orderBy('createdAt', 'desc'), limit(300));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({
          id: d.id,
          ...(d.data() as Omit<CivicReport, 'id'>),
        }))
        .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
      onData(items);
    },
    (error) => {
      onError?.(error);
    }
  );
}
