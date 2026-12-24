import { collection, doc, getDocs, limit, query, writeBatch } from 'firebase/firestore';
import type { IssueCategoryId, PriorityLevel, PublicMapPoint, ReportStatus } from '../types';
import { encodeGeohash } from '../utilities/geo';
import { db } from './firebase';

/**
 * CLEARLY LABELED SEEDED DEMONSTRATION DATA for the public non-PII Sohag Map & Analytics view.
 * Zero personal information (no phone numbers, emails, citizen names, or chat transcripts).
 * Always visibly labeled in the UI as "Seeded Demonstration Data — Not Live Government Statistics".
 */
function daysAgoIso(daysAgo: number): string {
  const d = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
  return d.toISOString();
}

interface RawDemoPoint {
  id: string;
  titleEn: string;
  titleAr: string;
  category: IssueCategoryId;
  districtId: string;
  status: ReportStatus;
  priorityLevel: PriorityLevel;
  reportCount: number;
  lat: number;
  lng: number;
  resolutionHours?: number;
  daysAgo: number;
}

const RAW_DEMO_POINTS: RawDemoPoint[] = [
  { id: 'demo-01', titleEn: 'Asphalt collapse near Corniche East', titleAr: 'هبوط أسفلت قرب الكورنيش الشرقي', category: 'roads', districtId: 'sohag', status: 'in_progress', priorityLevel: 'critical', reportCount: 14, lat: 26.5588, lng: 31.6992, daysAgo: 3 },
  { id: 'demo-02', titleEn: 'Repeated water leak — Nasr City junction', titleAr: 'تسريب مياه متكرر — تقاطع مدينة نصر', category: 'water', districtId: 'sohag', status: 'assigned', priorityLevel: 'critical', reportCount: 19, lat: 26.5612, lng: 31.7031, daysAgo: 2 },
  { id: 'demo-03', titleEn: 'Dark lighting corridor along Station Rd', titleAr: 'انقطاع إنارة شارع المحطة الرئيسي', category: 'lighting', districtId: 'sohag', status: 'in_progress', priorityLevel: 'high', reportCount: 9, lat: 26.5542, lng: 31.6901, daysAgo: 6 },
  { id: 'demo-04', titleEn: 'Waste buildup near Al-Zahraa market', titleAr: 'تراكم مخلفات قرب سوق الزهراء', category: 'waste', districtId: 'sohag', status: 'resolved', priorityLevel: 'medium', reportCount: 6, lat: 26.5511, lng: 31.6975, resolutionHours: 22, daysAgo: 11 },
  { id: 'demo-05', titleEn: 'Bridge ramp pothole cluster', titleAr: 'حفر متكررة عند مطلع الكوبري', category: 'roads', districtId: 'sohag', status: 'reopened', priorityLevel: 'high', reportCount: 8, lat: 26.5645, lng: 31.6924, daysAgo: 14 },
  { id: 'demo-06', titleEn: 'Low water pressure — West District', titleAr: 'ضعف ضخ المياه بحي غرب', category: 'water', districtId: 'sohag', status: 'resolved', priorityLevel: 'high', reportCount: 11, lat: 26.5594, lng: 31.6852, resolutionHours: 31, daysAgo: 19 },
  { id: 'demo-07', titleEn: 'Sewer grate replacement — Akhmim entry', titleAr: 'استبدال غطاء صرف بمدخل أخميم', category: 'water', districtId: 'akhmim', status: 'in_progress', priorityLevel: 'high', reportCount: 7, lat: 26.5662, lng: 31.7445, daysAgo: 4 },
  { id: 'demo-08', titleEn: 'Traffic stand congestion — Eastern Bridge', titleAr: 'تكدس مروري عند مدخل الكوبري الشرقي', category: 'transport', districtId: 'akhmim', status: 'under_review', priorityLevel: 'medium', reportCount: 5, lat: 26.5618, lng: 31.7412, daysAgo: 5 },
  { id: 'demo-09', titleEn: 'Canal debris accumulation — Al-Kawthar', titleAr: 'تراكم مخلفات بالترعة قرب الكوثر', category: 'environment', districtId: 'akhmim', status: 'resolved', priorityLevel: 'medium', reportCount: 4, lat: 26.5715, lng: 31.7689, resolutionHours: 42, daysAgo: 24 },
  { id: 'demo-10', titleEn: 'Damaged pole wiring — Tahta center', titleAr: 'كابلات إنارة مكشوفة بوسط طهطا', category: 'lighting', districtId: 'tahta', status: 'assigned', priorityLevel: 'critical', reportCount: 12, lat: 26.7695, lng: 31.5042, daysAgo: 1 },
  { id: 'demo-11', titleEn: 'Main railway crossing asphalt repair', titleAr: 'إصلاح أسفلت مزلقان السكة الحديد', category: 'roads', districtId: 'tahta', status: 'resolved', priorityLevel: 'high', reportCount: 10, lat: 26.7662, lng: 31.5081, resolutionHours: 28, daysAgo: 16 },
  { id: 'demo-12', titleEn: 'Uncollected waste bins — Shatura', titleAr: 'تأخر رفع القمامة بقرية شطورة', category: 'waste', districtId: 'tahta', status: 'in_progress', priorityLevel: 'medium', reportCount: 5, lat: 26.7845, lng: 31.4912, daysAgo: 7 },
  { id: 'demo-13', titleEn: 'Rural access road grading — Tima', titleAr: 'تمهيد طريق مدخل طما الشمالي', category: 'roads', districtId: 'tima', status: 'resolved', priorityLevel: 'medium', reportCount: 6, lat: 26.9128, lng: 31.4388, resolutionHours: 36, daysAgo: 28 },
  { id: 'demo-14', titleEn: 'Water valve rupture — Tima market', titleAr: 'كسر محبس مياه بسوق طما', category: 'water', districtId: 'tima', status: 'in_progress', priorityLevel: 'high', reportCount: 9, lat: 26.9154, lng: 31.4419, daysAgo: 3 },
  { id: 'demo-15', titleEn: 'School perimeter sidewalk damage', titleAr: 'تلف رصيف أمام مدرسة ابتدائية', category: 'facilities', districtId: 'juhayna', status: 'assigned', priorityLevel: 'high', reportCount: 7, lat: 26.7372, lng: 31.4986, daysAgo: 8 },
  { id: 'demo-16', titleEn: 'Evening lighting outage — West connector', titleAr: 'عطل إنارة الطريق الغربي بجهينة', category: 'lighting', districtId: 'juhayna', status: 'resolved', priorityLevel: 'low', reportCount: 3, lat: 26.7324, lng: 31.4932, resolutionHours: 19, daysAgo: 21 },
  { id: 'demo-17', titleEn: 'Open burning smoke hotspot — Maragha', titleAr: 'نقطة حرق مخلفات مكشوفة بالمراغة', category: 'environment', districtId: 'maragha', status: 'under_review', priorityLevel: 'high', reportCount: 8, lat: 26.6989, lng: 31.6015, daysAgo: 5 },
  { id: 'demo-18', titleEn: 'Market waste skip overflow — Shandawil', titleAr: 'تراكم قمامة قرب سوق شندويل', category: 'waste', districtId: 'maragha', status: 'resolved', priorityLevel: 'medium', reportCount: 4, lat: 26.6784, lng: 31.6152, resolutionHours: 17, daysAgo: 12 },
  { id: 'demo-19', titleEn: 'Canal embankment erosion — Saqultah', titleAr: 'تآكل ضفة الترعة بساقلتة', category: 'environment', districtId: 'saqultah', status: 'assigned', priorityLevel: 'high', reportCount: 6, lat: 26.6675, lng: 31.6761, daysAgo: 9 },
  { id: 'demo-20', titleEn: 'Unmarked pedestrian crossing — Girga', titleAr: 'عبور مشاة غير مخطط بجرجا', category: 'transport', districtId: 'girga', status: 'in_progress', priorityLevel: 'medium', reportCount: 5, lat: 26.3391, lng: 31.8924, daysAgo: 10 },
  { id: 'demo-21', titleEn: 'Water main leakage — Old Girga market', titleAr: 'تسريب خط مياه بالسوق القديم بجرجا', category: 'water', districtId: 'girga', status: 'resolved', priorityLevel: 'critical', reportCount: 16, lat: 26.3358, lng: 31.8891, resolutionHours: 26, daysAgo: 15 },
  { id: 'demo-22', titleEn: 'Commercial waste buildup — Girga', titleAr: 'تراكم مخلفات تجارية بجرجا', category: 'waste', districtId: 'girga', status: 'reopened', priorityLevel: 'high', reportCount: 9, lat: 26.3412, lng: 31.8965, daysAgo: 4 },
  { id: 'demo-23', titleEn: 'Drainage cover missing — El-Minshah', titleAr: 'غياب غطاء بالوعة صرف بالمنشأة', category: 'roads', districtId: 'minshah', status: 'in_progress', priorityLevel: 'critical', reportCount: 11, lat: 26.4744, lng: 31.8012, daysAgo: 2 },
  { id: 'demo-24', titleEn: 'Public clinic access ramp repair', titleAr: 'صيانة منحدر دخول الوحدة الصحية', category: 'facilities', districtId: 'balyana', status: 'resolved', priorityLevel: 'medium', reportCount: 4, lat: 26.2361, lng: 32.0052, resolutionHours: 48, daysAgo: 35 },
  { id: 'demo-25', titleEn: 'Abydos tourist approach signage', titleAr: 'لافتات إرشادية بطريق عرابة أبيدوس', category: 'transport', districtId: 'balyana', status: 'assigned', priorityLevel: 'low', reportCount: 3, lat: 26.1852, lng: 31.9225, daysAgo: 18 },
  { id: 'demo-26', titleEn: 'Eastern village road grading — Dar El-Salam', titleAr: 'تمهيد طريق قرى دار السلام الشرقية', category: 'roads', districtId: 'dar_el_salam', status: 'under_review', priorityLevel: 'medium', reportCount: 5, lat: 26.2662, lng: 32.0475, daysAgo: 6 },
  { id: 'demo-27', titleEn: 'School safety lighting — El-Usayrat', titleAr: 'إنارة أمان محيط مدرسة بالعسيرات', category: 'lighting', districtId: 'usayrat', status: 'resolved', priorityLevel: 'medium', reportCount: 4, lat: 26.4172, lng: 31.8329, resolutionHours: 24, daysAgo: 22 },
  { id: 'demo-28', titleEn: 'General municipal request — Dar El-Salam', titleAr: 'طلب خدمة عامة بدار السلام', category: 'other', districtId: 'dar_el_salam', status: 'under_review', priorityLevel: 'low', reportCount: 2, lat: 26.2614, lng: 32.0522, daysAgo: 40 },
];

export const SEEDED_DEMO_MAP_POINTS: PublicMapPoint[] = RAW_DEMO_POINTS.map((p) => ({
  id: p.id,
  titleEn: p.titleEn,
  titleAr: p.titleAr,
  category: p.category,
  districtId: p.districtId,
  status: p.status,
  priorityLevel: p.priorityLevel,
  reportCount: p.reportCount,
  lat: p.lat,
  lng: p.lng,
  geohash: encodeGeohash(p.lat, p.lng, 7),
  ...(p.resolutionHours !== undefined ? { resolutionHours: p.resolutionHours } : {}),
  isSeededDemo: true,
  createdAtIso: daysAgoIso(p.daysAgo),
}));

export async function listPublicMapPoints(): Promise<{
  points: PublicMapPoint[];
  usingFallbackDemo: boolean;
}> {
  try {
    const snap = await getDocs(query(collection(db, 'public_map_points'), limit(200)));
    if (snap.empty) {
      return { points: SEEDED_DEMO_MAP_POINTS, usingFallbackDemo: true };
    }
    const items = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<PublicMapPoint, 'id'>),
    }));
    const anyDemo = items.some((i) => i.isSeededDemo);
    return { points: items, usingFallbackDemo: anyDemo };
  } catch {
    return { points: SEEDED_DEMO_MAP_POINTS, usingFallbackDemo: true };
  }
}

export async function seedPublicDemoMapPoints(): Promise<number> {
  const batch = writeBatch(db);
  for (const pt of SEEDED_DEMO_MAP_POINTS) {
    const { id, ...rest } = pt;
    batch.set(doc(db, 'public_map_points', id), rest);
  }
  await batch.commit();
  return SEEDED_DEMO_MAP_POINTS.length;
}
