import type { IssueCategoryId, PriorityLevel, ReportStatus } from '../types';

/** Base severity weight (0-30) reflecting public safety & service disruption */
export const CATEGORY_SEVERITY_WEIGHT: Record<IssueCategoryId, number> = {
  water: 28,
  roads: 26,
  lighting: 22,
  transport: 20,
  environment: 20,
  facilities: 18,
  waste: 16,
  other: 12,
};

export interface PriorityInput {
  reportCount: number;
  category: IssueCategoryId;
  createdAtMs: number;
  impactScore?: number; // 1 to 5 citizen impact rating
  status?: ReportStatus;
  nowMs?: number;
}

export interface PriorityResult {
  score: number; // 0 to 100
  level: PriorityLevel;
  breakdown: {
    volumePoints: number;
    severityPoints: number;
    durationPoints: number;
    impactPoints: number;
  };
}

/**
 * Computes deterministic issue priority from:
 * - report count (repeated reports linked to the issue)
 * - category severity
 * - unresolved duration
 * - citizen impact (1-5)
 */
export function calculateIssuePriority(input: PriorityInput): PriorityResult {
  const now = input.nowMs ?? Date.now();
  const safeCount = Math.max(1, Math.floor(input.reportCount || 1));
  const safeImpact = Math.min(5, Math.max(1, Math.round(input.impactScore ?? 3)));

  // 1. Repeated reports (up to 30 pts)
  const volumePoints = Math.min(30, Math.round(Math.log2(safeCount + 1) * 11));

  // 2. Category severity (12-28 pts)
  const severityPoints = CATEGORY_SEVERITY_WEIGHT[input.category] ?? 15;

  // 3. Unresolved duration (up to 22 pts; resolved/rejected issues freeze age score)
  const isClosed = input.status === 'resolved' || input.status === 'rejected';
  const elapsedHours = input.createdAtMs > 0 && !isClosed
    ? Math.max(0, (now - input.createdAtMs) / (1000 * 60 * 60))
    : 0;
  const elapsedDays = elapsedHours / 24;
  const durationPoints = Math.min(22, Math.round(elapsedDays * 3.2));

  // 4. Citizen impact rating 1..5 (4-20 pts)
  const impactPoints = safeImpact * 4;

  const score = Math.min(100, Math.max(0, volumePoints + severityPoints + durationPoints + impactPoints));

  let level: PriorityLevel = 'low';
  if (score >= 78) level = 'critical';
  else if (score >= 58) level = 'high';
  else if (score >= 38) level = 'medium';

  return {
    score,
    level,
    breakdown: {
      volumePoints,
      severityPoints,
      durationPoints,
      impactPoints,
    },
  };
}

export function getPriorityLabel(level: PriorityLevel, isAr: boolean): string {
  if (isAr) {
    return {
      low: 'منخفضة',
      medium: 'متوسطة',
      high: 'عالية',
      critical: 'حرجة',
    }[level];
  }
  return {
    low: 'Low',
    medium: 'Medium',
    high: 'High',
    critical: 'Critical',
  }[level];
}

export function getPriorityBadgeClasses(level: PriorityLevel): string {
  switch (level) {
    case 'critical':
      return 'bg-[#FDEEEC] text-[#9A251B] border-[#EABAB5] dark:bg-[#3A1715] dark:text-[#FCA5A5] dark:border-[#6B2A26]';
    case 'high':
      return 'bg-[#FEF3E6] text-[#9A4B08] border-[#F2CFA3] dark:bg-[#332210] dark:text-[#FDBA74] dark:border-[#664119]';
    case 'medium':
      return 'bg-[#EFE7DA] text-[#4A2C1D] border-[#D8CAB4] dark:bg-[#2C1C14] dark:text-[#E4D7C3] dark:border-[#5C3D2A]';
    case 'low':
    default:
      return 'bg-[#FAF7F2] text-[#7A4E2D] border-[#D3C4AC] dark:bg-[#2C1C14] dark:text-[#E4D7C3] dark:border-[#5C3D2A]';
  }
}
