import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { MarkerClusterGroup } from 'leaflet.markercluster';
import { HeatLayer } from 'leaflet.heat';
import {
  AlertTriangle,
  BarChart3,
  Clock,
  Database,
  Flame,
  Layers,
  MapPin,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import {
  requestDistrictTrendNotes,
  type DistrictTrendsResult,
} from '../services/aiService';
import { Button, Card, EmptyState, ScrollReveal, Select, Skeleton } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/useToast';
import { listPublicMapPoints, seedPublicDemoMapPoints } from '../services/demoMapData';
import { SAMPLE_CATEGORIES, SOHAG_CENTERS } from '../services/previewData';
import type {
  AppShellRoute,
  IssueCategoryId,
  Language,
  PriorityLevel,
  PublicMapPoint,
  ReportStatus,
} from '../types';
import { cn } from '../utilities/cn';
import { SOHAG_BOUNDS, SOHAG_CENTER } from '../utilities/geo';

interface PublicAnalyticsMapPageProps {
  language: Language;
  onNavigate?: (route: AppShellRoute) => void;
}

type DateRangeKey = 'all' | '7d' | '30d' | '90d';

const PRIORITY_COLORS: Record<PriorityLevel, string> = {
  critical: '#B42318',
  high: '#9A5B04',
  medium: '#4A2C1D',
  low: '#7A4E2D',
};

const PRIORITY_LABELS: Record<PriorityLevel, { en: string; ar: string }> = {
  critical: { en: 'Critical', ar: 'حرجة' },
  high: { en: 'High', ar: 'مرتفعة' },
  medium: { en: 'Medium', ar: 'متوسطة' },
  low: { en: 'Low', ar: 'منخفضة' },
};

const STATUS_LABELS: Record<ReportStatus, { en: string; ar: string }> = {
  submitted: { en: 'Submitted', ar: 'مُرسل' },
  under_review: { en: 'Under Review', ar: 'قيد المراجعة' },
  assigned: { en: 'Assigned', ar: 'مُسند' },
  in_progress: { en: 'In Progress', ar: 'جارٍ التنفيذ' },
  resolved: { en: 'Resolved', ar: 'تم الحل' },
  reopened: { en: 'Reopened', ar: 'معاد فتحه' },
  rejected: { en: 'Rejected', ar: 'مرفوض' },
};

export function PublicAnalyticsMapPage({ language }: PublicAnalyticsMapPageProps) {
  const isAr = language === 'ar';
  const { isAdminRecord, profile } = useAuth();
  const { showToast } = useToast();
  const isAdmin = isAdminRecord || (profile?.role === 'super_admin' && profile.status === 'active');

  const [allPoints, setAllPoints] = useState<PublicMapPoint[]>([]);
  const [usingFallbackDemo, setUsingFallbackDemo] = useState(true);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [trendNotes, setTrendNotes] = useState<DistrictTrendsResult | null>(null);
  const [trendBusy, setTrendBusy] = useState(false);
  const [trendError, setTrendError] = useState<string | null>(null);

  // Filters
  const [categoryFilter, setCategoryFilter] = useState<'all' | IssueCategoryId>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ReportStatus>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | PriorityLevel>('all');
  const [districtFilter, setDistrictFilter] = useState<string>('all');
  const [dateRange, setDateRange] = useState<DateRangeKey>('all');

  // Map layer toggles
  const [showClusters, setShowClusters] = useState(true);
  const [showHeatmap, setShowHeatmap] = useState(false);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const overlayLayerRef = useRef<L.LayerGroup | null>(null);
  const heatLayerRef = useRef<L.Layer | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    listPublicMapPoints()
      .then((res) => {
        if (!active) return;
        setAllPoints(res.points);
        setUsingFallbackDemo(res.usingFallbackDemo);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredPoints = useMemo(() => {
    const now = Date.now();
    const rangeMs =
      dateRange === '7d'
        ? 7 * 86400000
        : dateRange === '30d'
          ? 30 * 86400000
          : dateRange === '90d'
            ? 90 * 86400000
            : null;

    return allPoints.filter((pt) => {
      if (categoryFilter !== 'all' && pt.category !== categoryFilter) return false;
      if (statusFilter !== 'all' && pt.status !== statusFilter) return false;
      if (priorityFilter !== 'all' && pt.priorityLevel !== priorityFilter) return false;
      if (districtFilter !== 'all' && pt.districtId !== districtFilter) return false;
      if (rangeMs !== null) {
        const ts = Date.parse(pt.createdAtIso);
        if (!Number.isNaN(ts) && now - ts > rangeMs) return false;
      }
      return true;
    });
  }, [allPoints, categoryFilter, statusFilter, priorityFilter, districtFilter, dateRange]);

  const resetFilters = () => {
    setCategoryFilter('all');
    setStatusFilter('all');
    setPriorityFilter('all');
    setDistrictFilter('all');
    setDateRange('all');
  };

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const bounds = L.latLngBounds(
      [SOHAG_BOUNDS.minLat - 0.12, SOHAG_BOUNDS.minLng - 0.12],
      [SOHAG_BOUNDS.maxLat + 0.12, SOHAG_BOUNDS.maxLng + 0.12]
    );

    const map = L.map(mapContainerRef.current, {
      center: SOHAG_CENTER,
      zoom: 10,
      minZoom: 8,
      maxZoom: 17,
      maxBounds: bounds,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
      updateWhenIdle: true,
      updateWhenZooming: false,
      keepBuffer: 2,
    }).addTo(map);

    mapInstanceRef.current = map;
    const resizeObserver = new ResizeObserver(() => map.invalidateSize({ animate: false }));
    resizeObserver.observe(mapContainerRef.current);
    const resizeTimer = window.setTimeout(() => map.invalidateSize({ animate: false }), 150);
    return () => {
      window.clearTimeout(resizeTimer);
      resizeObserver.disconnect();
      map.remove();
      mapInstanceRef.current = null;
      overlayLayerRef.current = null;
      heatLayerRef.current = null;
    };
  }, []);

  // Sync markers, clustering & heatmap layer
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (overlayLayerRef.current) {
      map.removeLayer(overlayLayerRef.current);
      overlayLayerRef.current = null;
    }
    if (heatLayerRef.current) {
      map.removeLayer(heatLayerRef.current);
      heatLayerRef.current = null;
    }

    const districtLookup = new Map(SOHAG_CENTERS.map((c) => [c.id, c.name[language]]));
    const categoryLookup = new Map(SAMPLE_CATEGORIES.map((c) => [c.id, c.name[language]]));

    if (showClusters) {
      // leaflet.markercluster v2 supports Leaflet 1.9 at runtime; its .d.ts targets Leaflet v2 types.
      const clusterGroup = new MarkerClusterGroup({
        maxClusterRadius: 48,
        showCoverageOnHover: false,
      }) as unknown as L.LayerGroup;

      for (const pt of filteredPoints) {
        const color = PRIORITY_COLORS[pt.priorityLevel];
        const marker = L.circleMarker([pt.lat, pt.lng], {
          radius: Math.min(13, 6 + Math.round(pt.reportCount / 3)),
          color: '#FFFFFF',
          weight: 2,
          fillColor: color,
          fillOpacity: 0.9,
        });

        // Build safe DOM popup (no HTML strings, zero PII)
        const wrap = document.createElement('div');
        wrap.style.minWidth = '195px';
        wrap.style.fontFamily = 'inherit';

        const title = document.createElement('div');
        title.textContent = isAr ? pt.titleAr : pt.titleEn;
        title.style.fontWeight = '700';
        title.style.fontSize = '13px';
        title.style.color = '#4A2C1D';
        title.style.marginBottom = '4px';
        wrap.appendChild(title);

        const meta = document.createElement('div');
        meta.style.fontSize = '11px';
        meta.style.color = '#4F3629';
        meta.style.lineHeight = '1.5';

        const line1 = document.createElement('div');
        line1.textContent = `${categoryLookup.get(pt.category) ?? pt.category} · ${districtLookup.get(pt.districtId) ?? pt.districtId}`;
        meta.appendChild(line1);

        const line2 = document.createElement('div');
        line2.textContent = isAr
          ? `الحالة: ${STATUS_LABELS[pt.status][language]} · الأولوية: ${PRIORITY_LABELS[pt.priorityLevel][language]}`
          : `Status: ${STATUS_LABELS[pt.status][language]} · Priority: ${PRIORITY_LABELS[pt.priorityLevel][language]}`;
        meta.appendChild(line2);

        const line3 = document.createElement('div');
        line3.textContent = isAr
          ? `عدد البلاغات المرتبطة: ${pt.reportCount}`
          : `Linked citizen reports: ${pt.reportCount}`;
        line3.style.fontWeight = '600';
        line3.style.color = '#7A4E2D';
        line3.style.marginTop = '3px';
        meta.appendChild(line3);

        if (pt.isSeededDemo) {
          const demoTag = document.createElement('div');
          demoTag.textContent = isAr ? 'بيانات تجريبية توضيحية' : 'Seeded demonstration record';
          demoTag.style.fontSize = '10px';
          demoTag.style.color = '#633D21';
          demoTag.style.marginTop = '4px';
          meta.appendChild(demoTag);
        }

        wrap.appendChild(meta);
        marker.bindPopup(wrap);
        clusterGroup.addLayer(marker);
      }

      clusterGroup.addTo(map);
      overlayLayerRef.current = clusterGroup;
    }

    if (showHeatmap && filteredPoints.length > 0) {
      const heatData: Array<[number, number, number]> = filteredPoints.map((pt) => [
        pt.lat,
        pt.lng,
        Math.min(1, pt.reportCount / 18),
      ]);
      // leaflet.heat v1.0 supports Leaflet 1.9 at runtime; its .d.ts targets Leaflet v2 types.
      const heat = new HeatLayer(heatData, {
        radius: 30,
        blur: 22,
        maxZoom: 14,
        gradient: { 0.25: '#4A2C1D', 0.55: '#D6C5AA', 0.85: '#B42318' },
      }) as unknown as L.Layer;
      heat.addTo(map);
      heatLayerRef.current = heat;
    }
  }, [filteredPoints, showClusters, showHeatmap, isAr, language]);

  const focusPointOnMap = (pt: PublicMapPoint) => {
    const map = mapInstanceRef.current;
    if (!map) return;
    setShowClusters(true);
    map.flyTo([pt.lat, pt.lng], 14, { duration: 0.7 });
    mapContainerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const handleSeedDemoToFirestore = async () => {
    setSeeding(true);
    try {
      const count = await seedPublicDemoMapPoints();
      showToast({
        variant: 'success',
        title: isAr
          ? `تم حفظ ${count} نقطة تجريبية توضيحية في قاعدة البيانات.`
          : `Saved ${count} clearly labeled demo map points to Firestore.`,
      });
      const res = await listPublicMapPoints();
      setAllPoints(res.points);
      setUsingFallbackDemo(res.usingFallbackDemo);
    } catch {
      showToast({
        variant: 'error',
        title: isAr ? 'تعذر حفظ البيانات التجريبية.' : 'Could not seed demonstration map data.',
      });
    } finally {
      setSeeding(false);
    }
  };

  // Analytics computations
  const analytics = useMemo(() => {
    const totalIssues = filteredPoints.length;
    const totalLinkedReports = filteredPoints.reduce((sum, p) => sum + p.reportCount, 0);
    const resolvedPoints = filteredPoints.filter((p) => p.status === 'resolved');
    const resolutionSamples = resolvedPoints
      .map((p) => p.resolutionHours)
      .filter((h): h is number => typeof h === 'number' && h > 0);
    const avgResolutionHours = resolutionSamples.length
      ? Math.round(resolutionSamples.reduce((a, b) => a + b, 0) / resolutionSamples.length)
      : 0;
    const resolvedRate = totalIssues ? Math.round((resolvedPoints.length / totalIssues) * 100) : 0;

    // By category
    const byCategory = SAMPLE_CATEGORIES.map((cat) => {
      const pts = filteredPoints.filter((p) => p.category === cat.id);
      const reports = pts.reduce((s, p) => s + p.reportCount, 0);
      const resHrs = pts
        .map((p) => p.resolutionHours)
        .filter((h): h is number => typeof h === 'number' && h > 0);
      return {
        id: cat.id,
        label: cat.name[language],
        issues: pts.length,
        reports,
        avgHours: resHrs.length ? Math.round(resHrs.reduce((a, b) => a + b, 0) / resHrs.length) : 0,
      };
    })
      .filter((c) => c.reports > 0)
      .sort((a, b) => b.reports - a.reports);

    // By district
    const byDistrict = SOHAG_CENTERS.map((dist) => {
      const pts = filteredPoints.filter((p) => p.districtId === dist.id);
      return {
        id: dist.id,
        label: dist.name[language],
        issues: pts.length,
        reports: pts.reduce((s, p) => s + p.reportCount, 0),
      };
    })
      .filter((d) => d.reports > 0)
      .sort((a, b) => b.reports - a.reports);

    // Status trend buckets (last 6 weekly intervals)
    const now = Date.now();
    const bucketDefs = [5, 4, 3, 2, 1, 0].map((weeksBack) => ({
      label: weeksBack === 0 ? (isAr ? 'هذا الأسبوع' : 'Now') : `-${weeksBack}w`,
      minAgeMs: weeksBack * 7 * 86400000,
      maxAgeMs: (weeksBack + 1) * 7 * 86400000,
    }));
    const trend = bucketDefs.map((b) => {
      const bucketPts = filteredPoints.filter((p) => {
        const age = now - Date.parse(p.createdAtIso);
        return age >= b.minAgeMs && age < b.maxAgeMs;
      });
      return {
        label: b.label,
        total: bucketPts.reduce((s, p) => s + p.reportCount, 0),
        resolved: bucketPts
          .filter((p) => p.status === 'resolved')
          .reduce((s, p) => s + p.reportCount, 0),
      };
    });

    // Top hotspots
    const hotspots = [...filteredPoints]
      .sort((a, b) => b.reportCount - a.reportCount)
      .slice(0, 6);

    return {
      totalIssues,
      totalLinkedReports,
      resolvedRate,
      avgResolutionHours,
      byCategory,
      byDistrict,
      trend,
      hotspots,
    };
  }, [filteredPoints, isAr, language]);

  const maxCatReports = Math.max(1, ...analytics.byCategory.map((c) => c.reports));
  const maxDistReports = Math.max(1, ...analytics.byDistrict.map((d) => d.reports));
  const maxCatHours = Math.max(1, ...analytics.byCategory.map((c) => c.avgHours));
  const maxTrendVal = Math.max(1, ...analytics.trend.map((t) => t.total));

  // Build SVG trend paths
  const svgW = 520;
  const svgH = 170;
  const padX = 28;
  const padY = 20;
  const stepX =
    analytics.trend.length > 1 ? (svgW - padX * 2) / (analytics.trend.length - 1) : 0;

  const totalPath = analytics.trend
    .map((pt, i) => {
      const x = padX + i * stepX;
      const y = svgH - padY - (pt.total / maxTrendVal) * (svgH - padY * 2);
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const resolvedPath = analytics.trend
    .map((pt, i) => {
      const x = padX + i * stepX;
      const y = svgH - padY - (pt.resolved / maxTrendVal) * (svgH - padY * 2);
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold text-[#4A2C1D] dark:text-[#FFFFFF] tracking-tight">
            {isAr ? 'خريطة سوهاج التفاعلية والتحليلات' : 'Interactive Sohag Map & Analytics'}
          </h1>
          <p className="text-sm text-[#4F3629] dark:text-[#EDE5D6] max-w-2xl">
            {isAr
              ? 'استكشف تجمعات البلاغات، النقاط الساخنة المتكررة، ومؤشرات الأداء عبر جميع مراكز محافظة سوهاج بدون عرض أي بيانات شخصية.'
              : 'Explore clustered reports, recurring hotspots, and performance analytics across all 12 Sohag centers with zero personal contact data exposed.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded border border-[#4A2C1D]/35 dark:border-[#D6C5AA]/40 bg-[#FAF7F2] dark:bg-[#2E1A10]/60 px-2.5 py-1 text-xs font-medium text-[#4A2C1D] dark:text-[#D6C5AA]">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>{isAr ? 'عرض عام بدون بيانات شخصية' : 'Public Non-PII View'}</span>
          </span>
          {isAdmin && (
            <Button
              variant="outline"
              size="sm"
              disabled={seeding}
              onClick={() => void handleSeedDemoToFirestore()}
            >
              <Database className="h-3.5 w-3.5" />
              <span>
                {seeding
                  ? isAr
                    ? 'جارٍ الحفظ...'
                    : 'Seeding...'
                  : isAr
                    ? 'حفظ نقاط العرض التجريبي'
                    : 'Seed Demo Points'}
              </span>
            </Button>
          )}
        </div>
      </div>

      {/* Prominent Seeded Demonstration Data Banner */}
      {usingFallbackDemo && (
        <ScrollReveal>
          <div
            role="status"
            className="flex items-start gap-3 rounded-lg border border-[#D6C5AA] dark:border-[#6B482F] bg-[#FAF7F2] dark:bg-[#2C1C14] px-4 py-3 text-xs sm:text-sm text-[#633D21] dark:text-[#E4D7C3]"
          >
            <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
            <div className="space-y-0.5">
              <p className="font-semibold">
                {isAr
                  ? 'بيانات تجريبية توضيحية — ليست إحصائيات حكومية حية'
                  : 'Seeded Demonstration Data — Not Live Government Statistics'}
              </p>
              <p className="text-xs opacity-90">
                {isAr
                  ? 'يُعرض هذا النموذج الجغرافي والتحليلي لأغراض الاستعراض فقط باستخدام مواقع مُجمعة خالية من أرقام الهواتف أو البريد الإلكتروني أو المحادثات الخاصة.'
                  : 'These illustrative aggregated hotspots are displayed strictly for demonstration and exclude phone numbers, emails, citizen names, and private chat transcripts.'}
              </p>
            </div>
          </div>
        </ScrollReveal>
      )}

      {/* Multi-Filter Bar */}
      <ScrollReveal delayMs={40}>
        <Card className="p-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
            <Select
              label={isAr ? 'الفئة' : 'Category'}
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'all' | IssueCategoryId)}
              options={[
                { value: 'all', label: isAr ? 'جميع الفئات' : 'All Categories' },
                ...SAMPLE_CATEGORIES.map((c) => ({ value: c.id, label: c.name[language] })),
              ]}
            />
            <Select
              label={isAr ? 'الحالة' : 'Status'}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | ReportStatus)}
              options={[
                { value: 'all', label: isAr ? 'جميع الحالات' : 'All Statuses' },
                ...(
                  ['under_review', 'assigned', 'in_progress', 'resolved', 'reopened'] as ReportStatus[]
                ).map((s) => ({
                  value: s,
                  label: STATUS_LABELS[s][language],
                })),
              ]}
            />
            <Select
              label={isAr ? 'الأولوية' : 'Priority'}
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value as 'all' | PriorityLevel)}
              options={[
                { value: 'all', label: isAr ? 'كل الأولويات' : 'All Priorities' },
                ...(['critical', 'high', 'medium', 'low'] as PriorityLevel[]).map((p) => ({
                  value: p,
                  label: PRIORITY_LABELS[p][language],
                })),
              ]}
            />
            <Select
              label={isAr ? 'المركز / الحي' : 'District / Center'}
              value={districtFilter}
              onChange={(e) => setDistrictFilter(e.target.value)}
              options={[
                { value: 'all', label: isAr ? 'جميع المراكز' : 'All Districts' },
                ...SOHAG_CENTERS.map((d) => ({ value: d.id, label: d.name[language] })),
              ]}
            />
            <Select
              label={isAr ? 'الفترة الزمنية' : 'Date Range'}
              value={dateRange}
              onChange={(e) => setDateRange(e.target.value as DateRangeKey)}
              options={[
                { value: 'all', label: isAr ? 'كل الأوقات' : 'All Time' },
                { value: '7d', label: isAr ? 'آخر 7 أيام' : 'Last 7 Days' },
                { value: '30d', label: isAr ? 'آخر 30 يوماً' : 'Last 30 Days' },
                { value: '90d', label: isAr ? 'آخر 90 يوماً' : 'Last 90 Days' },
              ]}
            />
            <Button variant="ghost" size="md" onClick={resetFilters} className="w-full">
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{isAr ? 'إعادة ضبط' : 'Reset'}</span>
            </Button>
          </div>
        </Card>
      </ScrollReveal>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {[
          {
            label: isAr ? 'إجمالي النقاط المرصودة' : 'Clustered Issue Points',
            value: analytics.totalIssues,
            suffix: '',
          },
          {
            label: isAr ? 'إجمالي البلاغات المجمعة' : 'Aggregated Linked Reports',
            value: analytics.totalLinkedReports,
            suffix: '',
          },
          {
            label: isAr ? 'نسبة الإنجاز' : 'Resolution Rate',
            value: analytics.resolvedRate,
            suffix: '%',
          },
          {
            label: isAr ? 'متوسط زمن الحل' : 'Avg Resolution Time',
            value: analytics.avgResolutionHours,
            suffix: isAr ? ' ساعة' : 'h',
          },
        ].map((kpi, idx) => (
          <ScrollReveal key={kpi.label} variant="scale" delayMs={idx * 55}>
            <Card className="p-4 h-full">
              <p className="text-xs text-[#4F3629] dark:text-[#D9CBB5]">{kpi.label}</p>
              <div className="mt-1 text-2xl sm:text-3xl font-bold text-[#4A2C1D] dark:text-[#D6C5AA] tabular-nums">
                {loading ? <Skeleton className="h-7 w-16 my-0.5" /> : `${kpi.value}${kpi.suffix}`}
              </div>
            </Card>
          </ScrollReveal>
        ))}
      </div>

      {/* Interactive Leaflet Map + Layer Toggles */}
      <ScrollReveal variant="tilt">
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E0D5C1] dark:border-[#3F2A1E] px-4 py-3">
            <div className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-[#4A2C1D] dark:text-[#D6C5AA]" />
              <h2 className="text-sm font-semibold text-[#4A2C1D] dark:text-[#FFFFFF]">
                {isAr
                  ? 'خريطة سوهاج التفاعلية (Leaflet + OpenStreetMap)'
                  : 'Sohag Governorate Map (Leaflet + OpenStreetMap)'}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowClusters((v) => !v)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                  showClusters
                    ? 'border-[#4A2C1D] bg-[#4A2C1D] text-[#FFFFFF] dark:border-[#D6C5AA] dark:bg-[#D6C5AA] dark:text-[#2B1910]'
                    : 'border-[#D3C4AC] dark:border-[#4D3426] text-[#4F3629] dark:text-[#EDE5D6]'
                )}
              >
                <Layers className="h-3.5 w-3.5" />
                <span>{isAr ? 'تجميع العلامات' : 'Marker Clusters'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowHeatmap((v) => !v)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                  showHeatmap
                    ? 'border-[#B42318] bg-[#B42318] text-white'
                    : 'border-[#D3C4AC] dark:border-[#4D3426] text-[#4F3629] dark:text-[#EDE5D6]'
                )}
              >
                <Flame className="h-3.5 w-3.5" />
                <span>{isAr ? 'خريطة حرارية' : 'Heatmap Overlay'}</span>
              </button>
            </div>
          </div>

          <div className="relative">
            <div ref={mapContainerRef} className="h-[320px] sm:h-[440px] lg:h-[500px] w-full z-0" />
            {/* Priority legend */}
            <div className="absolute bottom-3 start-3 z-[400] max-w-[calc(100%-1.5rem)] flex flex-wrap gap-2 rounded-md border border-[#E0D5C1] dark:border-[#4D3426] bg-[#FFFFFF]/95 dark:bg-[#21150F]/95 px-2.5 py-1.5 text-[11px] text-[#2B1910] dark:text-[#FFFFFF] shadow">
              {(['critical', 'high', 'medium', 'low'] as PriorityLevel[]).map((lvl) => (
                <span key={lvl} className="inline-flex items-center gap-1.5">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: PRIORITY_COLORS[lvl] }}
                  />
                  <span>{PRIORITY_LABELS[lvl][language]}</span>
                </span>
              ))}
            </div>
          </div>
        </Card>
      </ScrollReveal>

      {/* Advisory AI District Trend Notes */}
      {filteredPoints.length > 0 && (
        <ScrollReveal variant="scale" delayMs={40}>
          <Card className="p-4 sm:p-5 space-y-3 border-[#D6C5AA]/60 dark:border-[#6B482F] bg-[#FFFFFF] dark:bg-[#1A100B]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#7A4E2D] dark:text-[#D6C5AA]" />
                <div>
                  <h2 className="text-sm font-semibold text-[#4A2C1D] dark:text-[#FFFFFF]">
                    {isAr ? 'ملاحظات اتجاهات المراكز (ذكاء اصطناعي استشاري)' : 'District Trend Notes (AI Advisory)'}
                  </h2>
                  <p className="text-[11px] text-[#6E5242] dark:text-[#D9CBB5]">
                    {isAr
                      ? 'تُبنى على الإحصائيات المجمعة فقط بدون أي بيانات شخصية.'
                      : 'Generated from aggregated non-PII counts only.'}
                  </p>
                </div>
              </div>
              <Button
                variant="accent"
                size="sm"
                disabled={trendBusy}
                onClick={async () => {
                  setTrendBusy(true);
                  setTrendError(null);
                  try {
                    const res = await requestDistrictTrendNotes({
                      districtStats: analytics.byDistrict.map((d) => ({
                        district: d.label,
                        reports: d.reports,
                        issues: d.issues,
                      })),
                      topCategories: analytics.byCategory.slice(0, 6).map((c) => ({
                        category: c.label,
                        reports: c.reports,
                        avgHours: c.avgHours,
                      })),
                      isDemoData: usingFallbackDemo,
                    });
                    setTrendNotes(res);
                  } catch (err) {
                    setTrendError(
                      err instanceof Error
                        ? err.message
                        : isAr
                          ? 'تعذر توليد الملاحظات حالياً.'
                          : 'Could not generate trend notes right now.'
                    );
                  } finally {
                    setTrendBusy(false);
                  }
                }}
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>
                  {trendBusy
                    ? isAr
                      ? 'جارٍ التحليل...'
                      : 'Analyzing...'
                    : isAr
                      ? 'توليد ملاحظات الاتجاه'
                      : 'Generate Trend Notes'}
                </span>
              </Button>
            </div>
            {trendError && (
              <p className="text-xs text-[#9A251B] dark:text-[#F59C95]">{trendError}</p>
            )}
            {trendNotes && (
              <div className="rounded-md border border-[#D3C4AC] dark:border-[#4D3426] bg-[#FFFFFF] dark:bg-[#21150F] p-3.5 text-xs sm:text-sm text-[#2B1910] dark:text-[#FFFFFF] leading-relaxed">
                {isAr ? trendNotes.notesAr : trendNotes.notesEn}
              </div>
            )}
          </Card>
        </ScrollReveal>
      )}

      {/* Analytics Charts Grid */}
      {filteredPoints.length === 0 ? (
        <EmptyState
          title={isAr ? 'لا توجد نتائج مطابقة للفلاتر' : 'No data matches selected filters'}
          description={
            isAr
              ? 'جرّب توسيع النطاق الزمني أو إعادة ضبط الفلاتر.'
              : 'Try broadening the date range or resetting filters.'
          }
          action={
            <Button variant="accent" size="sm" onClick={resetFilters}>
              {isAr ? 'إعادة ضبط الفلاتر' : 'Reset Filters'}
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* 1. Issues by Category */}
          <ScrollReveal variant="scale">
            <Card className="p-5 space-y-4 h-full">
              <div className="flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-[#4A2C1D] dark:text-[#D6C5AA]" />
                <h3 className="text-sm font-semibold text-[#4A2C1D] dark:text-[#FFFFFF]">
                  {isAr ? 'البلاغات حسب الفئة' : 'Issues by Category'}
                </h3>
              </div>
              <div className="space-y-3">
                {analytics.byCategory.map((row) => (
                  <div key={row.id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#2B1910] dark:text-[#FFFFFF]">
                        {row.label}
                      </span>
                      <span className="text-[#4F3629] dark:text-[#D9CBB5] tabular-nums">
                        {row.reports} {isAr ? 'بلاغ' : 'reports'} ({row.issues})
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded bg-[#E8DFCF] dark:bg-[#2C1C14] overflow-hidden">
                      <div
                        className="h-full rounded bg-[#D6C5AA] transition-all"
                        style={{ width: `${(row.reports / maxCatReports) * 100}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </ScrollReveal>

          {/* 2. Issues by District */}
          <ScrollReveal variant="scale" delayMs={65}>
            <Card className="p-5 space-y-4 h-full">
              <div className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-[#4A2C1D] dark:text-[#D6C5AA]" />
                <h3 className="text-sm font-semibold text-[#4A2C1D] dark:text-[#FFFFFF]">
                  {isAr ? 'البلاغات حسب المركز' : 'Issues by District / Center'}
                </h3>
              </div>
              <div className="space-y-2.5 max-h-72 overflow-y-auto pe-1">
                {analytics.byDistrict.map((row) => (
                  <div key={row.id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#2B1910] dark:text-[#FFFFFF]">
                        {row.label}
                      </span>
                      <span className="text-[#4F3629] dark:text-[#D9CBB5] tabular-nums">
                        {row.reports}
                      </span>
                    </div>
                    <div className="h-2 w-full rounded bg-[#E8DFCF] dark:bg-[#2C1C14] overflow-hidden">
                      <div
                        className="h-full rounded bg-[#4A2C1D] dark:bg-[#D6C5AA] transition-all"
                        style={{ width: `${(row.reports / maxDistReports) * 100}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </ScrollReveal>

          {/* 3. Status Trends (SVG Line Chart) */}
          <ScrollReveal variant="scale">
            <Card className="p-5 space-y-4 h-full">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-[#4A2C1D] dark:text-[#D6C5AA]" />
                  <h3 className="text-sm font-semibold text-[#4A2C1D] dark:text-[#FFFFFF]">
                    {isAr ? 'اتجاه البلاغات والحلول (أسبوعي)' : 'Status Trends (Weekly Volume)'}
                  </h3>
                </div>
                <div className="flex items-center gap-3 text-[11px] text-[#4F3629] dark:text-[#D9CBB5]">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-[#4A2C1D] dark:bg-[#E4D7C3]" />
                    {isAr ? 'إجمالي' : 'Total'}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-[#D6C5AA]" />
                    {isAr ? 'تم حلها' : 'Resolved'}
                  </span>
                </div>
              </div>

              <div className="w-full">
                <svg viewBox={`0 0 ${svgW} ${svgH + 22}`} className="w-full h-auto">
                  {[0, 0.5, 1].map((f) => {
                    const y = svgH - padY - f * (svgH - padY * 2);
                    return (
                      <line
                        key={f}
                        x1={padX}
                        y1={y}
                        x2={svgW - padX}
                        y2={y}
                        stroke="currentColor"
                        className="text-[#E0D5C1] dark:text-[#3F2A1E]"
                        strokeDasharray="3 3"
                      />
                    );
                  })}
                  {totalPath && (
                    <path
                      d={totalPath}
                      fill="none"
                      stroke="#4A2C1D"
                      className="dark:stroke-[#E4D7C3]"
                      strokeWidth="2.5"
                    />
                  )}
                  {resolvedPath && (
                    <path d={resolvedPath} fill="none" stroke="#D6C5AA" strokeWidth="2.5" />
                  )}
                  {analytics.trend.map((pt, i) => {
                    const x = padX + i * stepX;
                    const yTot = svgH - padY - (pt.total / maxTrendVal) * (svgH - padY * 2);
                    const yRes = svgH - padY - (pt.resolved / maxTrendVal) * (svgH - padY * 2);
                    return (
                      <g key={pt.label}>
                        <circle cx={x} cy={yTot} r="3.5" fill="#4A2C1D" className="dark:fill-[#E4D7C3]" />
                        <circle cx={x} cy={yRes} r="3.5" fill="#D6C5AA" />
                        <text
                          x={x}
                          y={svgH + 10}
                          textAnchor="middle"
                          fontSize="10"
                          className="fill-[#6E5242] dark:fill-[#D9CBB5]"
                        >
                          {pt.label}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </Card>
          </ScrollReveal>

          {/* 4. Average Resolution Time by Category */}
          <ScrollReveal variant="scale" delayMs={65}>
            <Card className="p-5 space-y-4 h-full">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-[#4A2C1D] dark:text-[#D6C5AA]" />
                <h3 className="text-sm font-semibold text-[#4A2C1D] dark:text-[#FFFFFF]">
                  {isAr ? 'متوسط زمن الحل حسب الفئة (ساعة)' : 'Average Resolution Time by Category (hrs)'}
                </h3>
              </div>
              <div className="space-y-3">
                {analytics.byCategory.filter((c) => c.avgHours > 0).length === 0 ? (
                  <p className="text-xs text-[#6E5242] dark:text-[#D9CBB5]">
                    {isAr
                      ? 'لا توجد بلاغات محلولة ضمن الفلاتر الحالية.'
                      : 'No resolved samples within the current filter selection.'}
                  </p>
                ) : (
                  analytics.byCategory
                    .filter((c) => c.avgHours > 0)
                    .sort((a, b) => a.avgHours - b.avgHours)
                    .map((row) => (
                      <div key={row.id} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-[#2B1910] dark:text-[#FFFFFF]">
                            {row.label}
                          </span>
                          <span className="text-[#7A4E2D] dark:text-[#D6C5AA] font-semibold tabular-nums">
                            {row.avgHours} {isAr ? 'ساعة' : 'hrs'}
                          </span>
                        </div>
                        <div className="h-2.5 w-full rounded bg-[#E8DFCF] dark:bg-[#2C1C14] overflow-hidden">
                          <div
                            className="h-full rounded bg-[#7A4E2D] dark:bg-[#D6C5AA]"
                            style={{ width: `${(row.avgHours / maxCatHours) * 100}%` }}
                          />
                        </div>
                      </div>
                    ))
                )}
              </div>
            </Card>
          </ScrollReveal>

          {/* 5. Top Recurring Hotspots */}
          <ScrollReveal variant="tilt" className="lg:col-span-2">
            <Card className="p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Flame className="h-4 w-4 text-[#B42318]" />
                <h3 className="text-sm font-semibold text-[#4A2C1D] dark:text-[#FFFFFF]">
                  {isAr ? 'أعلى النقاط الساخنة المتكررة' : 'Top Recurring Hotspots'}
                </h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {analytics.hotspots.map((pt, idx) => {
                  const distLabel =
                    SOHAG_CENTERS.find((d) => d.id === pt.districtId)?.name[language] ?? pt.districtId;
                  return (
                    <button
                      key={pt.id}
                      type="button"
                      onClick={() => focusPointOnMap(pt)}
                      className="text-start rounded-lg border border-[#D3C4AC] dark:border-[#4D3426] bg-[#FFFFFF] dark:bg-[#1A100B] p-3.5 hover:border-[#4A2C1D] dark:hover:border-[#D6C5AA] transition-colors cursor-pointer space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-[#4A2C1D] dark:text-[#D6C5AA] tabular-nums">
                          #{idx + 1} · {distLabel}
                        </span>
                        <span
                          className="rounded px-1.5 py-0.5 text-[10px] font-semibold text-white"
                          style={{ backgroundColor: PRIORITY_COLORS[pt.priorityLevel] }}
                        >
                          {PRIORITY_LABELS[pt.priorityLevel][language]}
                        </span>
                      </div>
                      <p className="text-xs font-semibold text-[#2B1910] dark:text-[#FFFFFF] line-clamp-1">
                        {isAr ? pt.titleAr : pt.titleEn}
                      </p>
                      <p className="text-[11px] text-[#6E5242] dark:text-[#D9CBB5] tabular-nums">
                        {isAr
                          ? `${pt.reportCount} بلاغ مرتبط · اضغط للتكبير على الخريطة`
                          : `${pt.reportCount} linked reports · Click to zoom on map`}
                      </p>
                    </button>
                  );
                })}
              </div>
            </Card>
          </ScrollReveal>
        </div>
      )}
    </div>
  );
}
