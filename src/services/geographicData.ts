import type { GeographicArea, IssueCategoryId, RoutingRule } from '../types';

/**
 * Authoritative seed catalog for Sohag Governorate `geographic_areas`
 * (all 12 districts with real WGS84 centroids and representative villages)
 * and default `routing_rules` mapping category + area -> department.
 *
 * Notice: `other` intentionally has NO default blanket auto-routing rule so
 * ambiguous / unmatched submissions route to the Super Admin Review Queue
 * with status `under_review`.
 */

export const SOHAG_GEOGRAPHIC_AREAS: GeographicArea[] = [
  {
    id: 'tima',
    type: 'district',
    nameEn: 'Tima',
    nameAr: 'طما',
    lat: 26.9126,
    lng: 31.4384,
    active: true,
    villages: [
      { id: 'tima_city', nameEn: 'Tima City', nameAr: 'مدينة طما' },
      { id: 'salman', nameEn: 'Salamoun', nameAr: 'سلامون' },
      { id: 'madmar', nameEn: 'El-Madmar', nameAr: 'المدمر' },
      { id: 'misha', nameEn: 'Misha', nameAr: 'مشطا' },
    ],
  },
  {
    id: 'tahta',
    type: 'district',
    nameEn: 'Tahta',
    nameAr: 'طهطا',
    lat: 26.7689,
    lng: 31.5034,
    active: true,
    villages: [
      { id: 'tahta_city', nameEn: 'Tahta City', nameAr: 'مدينة طهطا' },
      { id: 'shatura', nameEn: 'Shatura', nameAr: 'شطورة' },
      { id: 'bani_harb', nameEn: 'Bani Harb', nameAr: 'بني حرب' },
      { id: 'safiha', nameEn: 'El-Safiha', nameAr: 'الصفيحة' },
    ],
  },
  {
    id: 'juhayna',
    type: 'district',
    nameEn: 'Juhayna',
    nameAr: 'جهينة',
    lat: 26.7364,
    lng: 31.4981,
    active: true,
    villages: [
      { id: 'juhayna_city', nameEn: 'Juhayna West', nameAr: 'جهينة الغربية' },
      { id: 'juhayna_east', nameEn: 'Juhayna East', nameAr: 'جهينة الشرقية' },
      { id: 'nazah', nameEn: 'Nazza', nameAr: 'نزة' },
    ],
  },
  {
    id: 'maragha',
    type: 'district',
    nameEn: 'El-Maragha',
    nameAr: 'المراغة',
    lat: 26.6974,
    lng: 31.6022,
    active: true,
    villages: [
      { id: 'maragha_city', nameEn: 'El-Maragha City', nameAr: 'مدينة المراغة' },
      { id: 'shandawil', nameEn: 'Shandawil', nameAr: 'شندويل' },
      { id: 'banawit', nameEn: 'Banawit', nameAr: 'بناويط' },
    ],
  },
  {
    id: 'saqultah',
    type: 'district',
    nameEn: 'Saqultah',
    nameAr: 'ساقلتة',
    lat: 26.6669,
    lng: 31.6754,
    active: true,
    villages: [
      { id: 'saqultah_city', nameEn: 'Saqultah City', nameAr: 'مدينة ساقلتة' },
      { id: 'safina', nameEn: 'El-Safina', nameAr: 'السفينة' },
      { id: 'farasia', nameEn: 'El-Farasia', nameAr: 'الفراسية' },
    ],
  },
  {
    id: 'sohag',
    type: 'district',
    nameEn: 'Sohag',
    nameAr: 'سوهاج',
    lat: 26.5569,
    lng: 31.6948,
    active: true,
    villages: [
      { id: 'sohag_city', nameEn: 'Sohag City', nameAr: 'مدينة سوهاج' },
      { id: 'sohag_east', nameEn: 'Nasr City (East)', nameAr: 'حي شرق / مدينة نصر' },
      { id: 'sohag_west', nameEn: 'West District', nameAr: 'حي غرب' },
      { id: 'balasfura', nameEn: 'Balasfura', nameAr: 'بلصفورة' },
      { id: 'adfa', nameEn: 'Adfa', nameAr: 'إدفا' },
      { id: 'awlad_azzaz', nameEn: 'Awlad Azzaz', nameAr: 'أولاد عزاز' },
    ],
  },
  {
    id: 'akhmim',
    type: 'district',
    nameEn: 'Akhmim',
    nameAr: 'أخميم',
    lat: 26.5649,
    lng: 31.7465,
    active: true,
    villages: [
      { id: 'akhmim_city', nameEn: 'Akhmim City', nameAr: 'مدينة أخميم' },
      { id: 'new_sohag_east', nameEn: 'Al-Kawthar District', nameAr: 'حي الكوثر' },
      { id: 'nida', nameEn: 'Nida', nameAr: 'نيدة' },
      { id: 'hawawish', nameEn: 'El-Hawawish', nameAr: 'الحواويش' },
    ],
  },
  {
    id: 'minshah',
    type: 'district',
    nameEn: 'El-Minshah',
    nameAr: 'المنشأة',
    lat: 26.4737,
    lng: 31.8005,
    active: true,
    villages: [
      { id: 'minshah_city', nameEn: 'El-Minshah City', nameAr: 'مدينة المنشأة' },
      { id: 'awlad_salama', nameEn: 'Awlad Salama', nameAr: 'أولاد سلامة' },
      { id: 'zaouiet_el_mora', nameEn: 'Zouk El-Sharqiya', nameAr: 'الزوك الشرقية' },
    ],
  },
  {
    id: 'usayrat',
    type: 'district',
    nameEn: 'El-Usayrat',
    nameAr: 'العسيرات',
    lat: 26.4165,
    lng: 31.8321,
    active: true,
    villages: [
      { id: 'usayrat_city', nameEn: 'El-Usayrat City', nameAr: 'مدينة العسيرات' },
      { id: 'awlad_hamza', nameEn: 'Awlad Hamza', nameAr: 'أولاد حمزة' },
      { id: 'ragab', nameEn: 'El-Rashaida', nameAr: 'الرشايدة' },
    ],
  },
  {
    id: 'girga',
    type: 'district',
    nameEn: 'Girga',
    nameAr: 'جرجا',
    lat: 26.3383,
    lng: 31.8916,
    active: true,
    villages: [
      { id: 'girga_city', nameEn: 'Girga City', nameAr: 'مدينة جرجا' },
      { id: 'bardis', nameEn: 'Beit Dawoud', nameAr: 'بيت داود' },
      { id: 'kheiriya', nameEn: 'El-Kheran', nameAr: 'الخيران' },
    ],
  },
  {
    id: 'balyana',
    type: 'district',
    nameEn: 'El-Balyana',
    nameAr: 'البلينا',
    lat: 26.2356,
    lng: 32.0044,
    active: true,
    villages: [
      { id: 'balyana_city', nameEn: 'El-Balyana City', nameAr: 'مدينة البلينا' },
      { id: 'araba_el_madfuna', nameEn: 'Araba El-Madfuna (Abydos)', nameAr: 'عرابة أبيدوس' },
      { id: 'bardis_balyana', nameEn: 'Bardis', nameAr: 'برديس' },
    ],
  },
  {
    id: 'dar_el_salam',
    type: 'district',
    nameEn: 'Dar El-Salam',
    nameAr: 'دار السلام',
    lat: 26.2654,
    lng: 32.0468,
    active: true,
    villages: [
      { id: 'dar_el_salam_city', nameEn: 'Dar El-Salam City', nameAr: 'مدينة دار السلام' },
      { id: 'awlad_yahia', nameEn: 'Awlad Yahia', nameAr: 'أولاد يحيى' },
      { id: 'khayam', nameEn: 'El-Khayam', nameAr: 'الخيام' },
    ],
  },
];

export const DEFAULT_ROUTING_RULES: Omit<RoutingRule, 'createdAt' | 'updatedAt'>[] = [
  {
    id: 'rule-roads-all',
    category: 'roads',
    districtId: 'all_governorate',
    villageId: '',
    departmentId: 'roads',
    priority: 10,
    active: true,
    description: 'Default governorate-wide routing for Roads & Infrastructure reports.',
  },
  {
    id: 'rule-lighting-all',
    category: 'lighting',
    districtId: 'all_governorate',
    villageId: '',
    departmentId: 'lighting',
    priority: 10,
    active: true,
    description: 'Default governorate-wide routing for Street Lighting reports.',
  },
  {
    id: 'rule-water-all',
    category: 'water',
    districtId: 'all_governorate',
    villageId: '',
    departmentId: 'water',
    priority: 10,
    active: true,
    description: 'Default governorate-wide routing for Water & Sanitation reports.',
  },
  {
    id: 'rule-waste-all',
    category: 'waste',
    districtId: 'all_governorate',
    villageId: '',
    departmentId: 'waste',
    priority: 10,
    active: true,
    description: 'Default governorate-wide routing for Waste Management reports.',
  },
  {
    id: 'rule-facilities-all',
    category: 'facilities',
    districtId: 'all_governorate',
    villageId: '',
    departmentId: 'facilities',
    priority: 10,
    active: true,
    description: 'Default governorate-wide routing for Public Facilities reports.',
  },
  {
    id: 'rule-environment-all',
    category: 'environment',
    districtId: 'all_governorate',
    villageId: '',
    departmentId: 'environment',
    priority: 10,
    active: true,
    description: 'Default governorate-wide routing for Environmental Problems reports.',
  },
  {
    id: 'rule-transport-all',
    category: 'transport',
    districtId: 'all_governorate',
    villageId: '',
    departmentId: 'transport',
    priority: 10,
    active: true,
    description: 'Default governorate-wide routing for Transportation reports.',
  },
];

export function findDistrict(districtId: string): GeographicArea | undefined {
  return SOHAG_GEOGRAPHIC_AREAS.find((d) => d.id === districtId);
}

export function getDistrictName(districtId: string, lang: 'en' | 'ar'): string {
  const found = findDistrict(districtId);
  if (found) return lang === 'ar' ? found.nameAr : found.nameEn;
  if (districtId === 'all_governorate') return lang === 'ar' ? 'جميع المراكز' : 'All Governorate';
  return districtId;
}

export function getVillageName(districtId: string, villageId: string | undefined, lang: 'en' | 'ar'): string {
  if (!villageId) return '';
  const district = findDistrict(districtId);
  const v = district?.villages.find((item) => item.id === villageId);
  return v ? (lang === 'ar' ? v.nameAr : v.nameEn) : villageId;
}

/** Picks the nearest Sohag district centroid for a clicked map coordinate */
export function inferNearestDistrict(lat: number, lng: number): GeographicArea {
  let best = SOHAG_GEOGRAPHIC_AREAS[5]; // Sohag city default
  let bestDist = Infinity;
  for (const area of SOHAG_GEOGRAPHIC_AREAS) {
    const dLat = area.lat - lat;
    const dLng = area.lng - lng;
    const dist = dLat * dLat + dLng * dLng;
    if (dist < bestDist) {
      bestDist = dist;
      best = area;
    }
  }
  return best;
}

/**
 * Matches a report against active `routing_rules`:
 * Priority order:
 *   1. Exact `category + districtId + villageId`
 *   2. `category + districtId` (all villages)
 *   3. `category + all_governorate`
 * If no active rule matches, returns `null` (so report goes to Super Admin Review Queue as `under_review`).
 */
export function resolveRoutingRule(
  rules: RoutingRule[],
  category: IssueCategoryId,
  districtId: string,
  villageId?: string
): RoutingRule | null {
  const active = rules.filter((r) => r.active && r.category === category);
  if (active.length === 0) return null;

  if (villageId) {
    const villageMatch = active
      .filter((r) => r.districtId === districtId && r.villageId === villageId)
      .sort((a, b) => b.priority - a.priority)[0];
    if (villageMatch) return villageMatch;
  }

  const districtMatch = active
    .filter((r) => r.districtId === districtId && (!r.villageId || r.villageId === ''))
    .sort((a, b) => b.priority - a.priority)[0];
  if (districtMatch) return districtMatch;

  const fallbackMatch = active
    .filter((r) => r.districtId === 'all_governorate')
    .sort((a, b) => b.priority - a.priority)[0];
  return fallbackMatch ?? null;
}
