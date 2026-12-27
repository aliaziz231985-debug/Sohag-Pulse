import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { MapPin, RotateCcw } from 'lucide-react';
import { getTranslations } from '../localization';
import { findDistrict } from '../services/geographicData';
import { SAMPLE_CATEGORIES, SOHAG_CENTERS } from '../services/previewData';
import type { IssueCategoryId, Language } from '../types';
import { cn } from '../utilities/cn';
import { formatNumber } from '../utilities/format';
import { SOHAG_BOUNDS, SOHAG_CENTER, SOHAG_MAX_BOUNDS_LEAFLET } from '../utilities/geo';
import { Button, Card } from './ui';

interface SohagMapPreviewProps {
  language: Language;
  selectedCenterId: string | null;
  onSelectCenter: (id: string | null) => void;
  activeCategory: IssueCategoryId | 'all';
  onSelectCategory: (cat: IssueCategoryId | 'all') => void;
  onReportClick: (centerId?: string, category?: IssueCategoryId) => void;
}

const SOHAG_CORRIDOR_BOUNDS: [[number, number], [number, number]] = [
  [26.18, 31.38],
  [26.95, 32.10],
];

function createDistrictPinIcon(options: {
  isHighVolume: boolean;
  isSelected: boolean;
  isDimmed: boolean;
}): L.DivIcon {
  const { isHighVolume, isSelected, isDimmed } = options;
  const width = isSelected ? 34 : 26;
  const height = isSelected ? 44 : 34;

  const fill = isDimmed
    ? '#A3937D'
    : isHighVolume
      ? '#4A2C1D'
      : '#D6C5AA';
  const stroke = isSelected
    ? isHighVolume
      ? '#D6C5AA'
      : '#4A2C1D'
    : isDimmed
      ? '#FFFFFF'
      : isHighVolume
        ? '#FFFFFF'
        : '#2B1910';
  const innerDot = isDimmed
    ? '#FFFFFF'
    : isHighVolume
      ? isSelected
        ? '#D6C5AA'
        : '#FFFFFF'
      : '#2B1910';
  const opacity = isDimmed ? '0.48' : '1';

  return L.divIcon({
    className: 'sohag-abydos-pin',
    html: `<svg width="${width}" height="${height}" viewBox="0 0 28 36" fill="none" xmlns="http://www.w3.org/2000/svg" style="display:block;opacity:${opacity};"><path d="M14 1.5C7.1 1.5 1.5 7.1 1.5 14C1.5 23.2 14 34.5 14 34.5C14 34.5 26.5 23.2 26.5 14C26.5 7.1 20.9 1.5 14 1.5Z" fill="${fill}" stroke="${stroke}" stroke-width="${isSelected ? 2.6 : 2}"/><circle cx="14" cy="13.5" r="4.5" fill="${innerDot}"/></svg>`,
    iconSize: [width, height],
    iconAnchor: [width / 2, height],
    tooltipAnchor: [0, -height + 4],
  });
}

export function SohagMapPreview({
  language,
  selectedCenterId,
  onSelectCenter,
  activeCategory,
  onSelectCategory,
  onReportClick,
}: SohagMapPreviewProps) {
  const t = getTranslations(language);
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const onSelectCenterRef = useRef(onSelectCenter);
  onSelectCenterRef.current = onSelectCenter;

  const selectedCenter =
    SOHAG_CENTERS.find((c) => c.id === selectedCenterId) ?? SOHAG_CENTERS[5]; // Default to Sohag city center
  const isOverview = selectedCenterId === null;

  const totalVillages = SOHAG_CENTERS.reduce((sum, c) => sum + c.villagesCount, 0);
  const totalOpen = SOHAG_CENTERS.reduce((sum, c) => sum + c.sampleOpen, 0);
  const totalResolved = SOHAG_CENTERS.reduce((sum, c) => sum + c.sampleResolved, 0);

  const primaryCatObj = SAMPLE_CATEGORIES.find((c) => c.id === selectedCenter.primaryCategory);

  // Initialize OpenStreetMap + Leaflet instance
  useEffect(() => {
    const el = mapContainerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: SOHAG_CENTER,
      zoom: 10,
      minZoom: 8,
      maxZoom: 17,
      scrollWheelZoom: false,
      maxBounds: [
        [SOHAG_BOUNDS.minLat - 0.15, SOHAG_BOUNDS.minLng - 0.15],
        [SOHAG_BOUNDS.maxLat + 0.15, SOHAG_BOUNDS.maxLng + 0.15],
      ],
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
      updateWhenIdle: true,
      updateWhenZooming: false,
      keepBuffer: 2,
    }).addTo(map);

    L.rectangle(SOHAG_MAX_BOUNDS_LEAFLET, {
      color: '#4A2C1D',
      weight: 1.5,
      dashArray: '6 5',
      fillColor: '#D6C5AA',
      fillOpacity: 0.04,
      interactive: false,
    }).addTo(map);

    map.fitBounds(SOHAG_CORRIDOR_BOUNDS, { padding: [24, 24] });

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
    });
    resizeObserver.observe(el);
    const timer = window.setTimeout(() => map.invalidateSize({ animate: false }), 150);

    return () => {
      window.clearTimeout(timer);
      resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  // Sync Sohag center markers, category highlighting, and selected focus
  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    for (const center of SOHAG_CENTERS) {
      const geo = findDistrict(center.id);
      if (!geo) continue;

      const isSelected = selectedCenterId === center.id;
      const isDimmed =
        activeCategory !== 'all' && center.primaryCategory !== activeCategory && !isSelected;
      const isHighVolume = center.sampleOpen >= 60;

      const pinIcon = createDistrictPinIcon({
        isHighVolume,
        isSelected,
        isDimmed,
      });

      const marker = L.marker([geo.lat, geo.lng], {
        icon: pinIcon,
        zIndexOffset: isSelected ? 600 : isHighVolume ? 200 : 100,
        alt: center.name[language],
      });

      const tooltipText = `${center.name[language]} · ${formatNumber(center.sampleOpen, language)} ${t.map.openLabel}`;
      marker.bindTooltip(tooltipText, {
        permanent: isSelected,
        direction: 'top',
        className: isSelected ? 'sohag-abydos-tooltip sohag-abydos-tooltip-active' : 'sohag-abydos-tooltip',
      });

      marker.on('click', () => {
        onSelectCenterRef.current(center.id);
      });

      marker.addTo(group);
    }
  }, [selectedCenterId, activeCategory, language, t.map.openLabel]);

  // Smoothly frame selected center or overview bounds
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!selectedCenterId) {
      map.fitBounds(SOHAG_CORRIDOR_BOUNDS, { padding: [24, 24], animate: true });
      return;
    }

    const geo = findDistrict(selectedCenterId);
    if (geo) {
      map.panTo([geo.lat, geo.lng], { animate: true });
    }
  }, [selectedCenterId]);

  return (
    <div className="space-y-6">
      {/* Interactive Category Filter Controls */}
      <div className="flex flex-nowrap sm:flex-wrap items-center gap-2 overflow-x-auto pb-1 sm:pb-0 -mx-1 px-1 sm:mx-0 sm:px-0">
        <button
          type="button"
          onClick={() => onSelectCategory('all')}
          className={cn(
            'rounded-sm border px-3 py-2 sm:py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D6C5AA]',
            activeCategory === 'all'
              ? 'border-[#4A2C1D] bg-[#4A2C1D] text-[#FFFFFF] dark:border-[#D6C5AA] dark:bg-[#D6C5AA] dark:text-[#2B1910]'
              : 'border-[#E0D5C1] dark:border-[#3F2A1E] bg-[#F5F0E6] dark:bg-[#21150F] text-[#2B1910] dark:text-[#F5F0E6] hover:border-[#D6C5AA]'
          )}
        >
          {t.map.allCategories}
        </button>
        {SAMPLE_CATEGORIES.slice(0, 6).map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => onSelectCategory(cat.id)}
            className={cn(
              'rounded-sm border px-3 py-2 sm:py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D6C5AA]',
              activeCategory === cat.id
                ? 'border-[#4A2C1D] bg-[#4A2C1D] text-[#FFFFFF] dark:border-[#D6C5AA] dark:bg-[#D6C5AA] dark:text-[#2B1910]'
                : 'border-[#E0D5C1] dark:border-[#3F2A1E] bg-[#F5F0E6] dark:bg-[#21150F] text-[#2B1910] dark:text-[#F5F0E6] hover:border-[#D6C5AA]'
            )}
          >
            {cat.name[language]}
          </button>
        ))}
      </div>

      {/* Main Split: OpenStreetMap Sohag Map + Center Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <Card padding="none" className="lg:col-span-8 overflow-hidden flex flex-col">
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2 border-b border-[#E0D5C1] dark:border-[#3F2A1E] bg-[#4A2C1D] dark:bg-[#2E1A10] px-3.5 sm:px-4 py-3 text-xs text-[#F5F0E6]">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
              <MapPin className="h-3.5 w-3.5 text-[#D6C5AA] shrink-0" aria-hidden="true" />
              <span className="font-medium text-[#FFFFFF]">
                {t.brand.governorate}
              </span>
              <span aria-hidden="true" className="hidden sm:inline">·</span>
              <span className="text-[#EDE5D6]">{t.map.sampleNotice}</span>
            </div>
            <div className="flex flex-wrap items-center gap-3 sm:gap-4 shrink-0">
              <span className="inline-flex items-center gap-1.5">
                <svg className="h-4 w-3.5 shrink-0" viewBox="0 0 28 36" fill="none" aria-hidden="true">
                  <path
                    d="M14 1.5C7.1 1.5 1.5 7.1 1.5 14C1.5 23.2 14 34.5 14 34.5C14 34.5 26.5 23.2 26.5 14C26.5 7.1 20.9 1.5 14 1.5Z"
                    fill="#4A2C1D"
                    stroke="#FFFFFF"
                    strokeWidth="2.4"
                  />
                  <circle cx="14" cy="13.5" r="4.5" fill="#FFFFFF" />
                </svg>
                {t.map.legendOpen}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <svg className="h-4 w-3.5 shrink-0" viewBox="0 0 28 36" fill="none" aria-hidden="true">
                  <path
                    d="M14 1.5C7.1 1.5 1.5 7.1 1.5 14C1.5 23.2 14 34.5 14 34.5C14 34.5 26.5 23.2 26.5 14C26.5 7.1 20.9 1.5 14 1.5Z"
                    fill="#D6C5AA"
                    stroke="#2B1910"
                    strokeWidth="2.2"
                  />
                  <circle cx="14" cy="13.5" r="4.5" fill="#2B1910" />
                </svg>
                {t.map.legendBalanced}
              </span>
            </div>
          </div>

          <div className="relative flex-1 bg-[#FFFFFF] dark:bg-[#150D09] min-h-[280px] sm:min-h-[380px] lg:min-h-[480px]">
            <div
              ref={mapContainerRef}
              className="h-[280px] sm:h-[380px] lg:h-full lg:min-h-[480px] w-full z-0"
              aria-label={t.map.title}
            />
          </div>
        </Card>

        {/* Inspector Panel */}
        <Card padding="lg" className="lg:col-span-4 flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[#4A2C1D] dark:text-[#D6C5AA]">
                  {isOverview ? t.map.kicker : t.map.selectedCenter}
                </p>
                <h3 className="mt-1 text-xl sm:text-2xl font-bold leading-snug text-[#4A2C1D] dark:text-[#FFFFFF]">
                  {isOverview ? t.brand.governorate : selectedCenter.name[language]}
                </h3>
              </div>
              {!isOverview && (
                <button
                  type="button"
                  onClick={() => onSelectCenter(null)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#E0D5C1] dark:border-[#4D3426] text-[#4F3629] dark:text-[#F5F0E6] hover:bg-[#EDE5D6] dark:hover:bg-[#2C1C14] transition-colors shrink-0 cursor-pointer"
                  title={t.map.resetSelection}
                  aria-label={t.map.resetSelection}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Key Sample Numbers */}
            <div className="mt-6 grid grid-cols-2 gap-x-4 gap-y-5 border-y border-[#E0D5C1] dark:border-[#3F2A1E] py-5">
              <div>
                <p className="text-xs text-[#6E5242] dark:text-[#D9CBB5]">{t.map.villagesLabel}</p>
                <p className="mt-1 text-xl font-bold tabular-nums text-[#2B1910] dark:text-[#FFFFFF]">
                  {formatNumber(
                    isOverview ? totalVillages : selectedCenter.villagesCount,
                    language
                  )}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#6E5242] dark:text-[#D9CBB5]">{t.map.openLabel}</p>
                <p className="mt-1 text-xl font-bold tabular-nums text-[#4A2C1D] dark:text-[#D6C5AA]">
                  {formatNumber(isOverview ? totalOpen : selectedCenter.sampleOpen, language)}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#6E5242] dark:text-[#D9CBB5]">{t.map.resolvedLabel}</p>
                <p className="mt-1 text-xl font-bold tabular-nums text-[#2B1910] dark:text-[#FFFFFF]">
                  {formatNumber(
                    isOverview ? totalResolved : selectedCenter.sampleResolved,
                    language
                  )}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#6E5242] dark:text-[#D9CBB5]">
                  {t.map.avgResponseLabel}
                </p>
                <p className="mt-1 text-xl font-bold tabular-nums text-[#2B1910] dark:text-[#FFFFFF]">
                  {formatNumber(isOverview ? 29 : selectedCenter.sampleAvgHours, language)}{' '}
                  <span className="text-xs font-medium text-[#6E5242] dark:text-[#D9CBB5]">
                    {t.map.hoursUnit}
                  </span>
                </p>
              </div>
            </div>

            {/* Detail Copy */}
            <div className="mt-5 space-y-3 text-sm">
              <div>
                <span className="text-xs font-medium text-[#6E5242] dark:text-[#D9CBB5]">
                  {t.map.primaryIssueLabel}
                </span>
                <p className="mt-0.5 font-semibold text-[#2B1910] dark:text-[#FFFFFF]">
                  {primaryCatObj ? primaryCatObj.name[language] : '—'}
                </p>
              </div>
              <div>
                <span className="text-xs font-medium text-[#6E5242] dark:text-[#D9CBB5]">
                  {t.map.recentNoteLabel}
                </span>
                <p className="mt-0.5 text-[#4F3629] dark:text-[#EDE5D6] leading-relaxed">
                  {selectedCenter.recentNote[language]}
                </p>
              </div>
            </div>

            {/* Quick Center Selector Pills for Keyboard/Mobile Convenience */}
            <div className="mt-5 pt-4 border-t border-[#E0D5C1] dark:border-[#3F2A1E]">
              <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-1.5">
                {SOHAG_CENTERS.map((center) => (
                  <button
                    key={center.id}
                    type="button"
                    onClick={() => onSelectCenter(center.id)}
                    className={cn(
                      'rounded-sm px-2.5 py-2 sm:py-1 text-xs font-medium transition-colors text-start sm:text-center whitespace-nowrap truncate cursor-pointer',
                      selectedCenterId === center.id
                        ? 'bg-[#4A2C1D] text-[#FFFFFF] dark:bg-[#D6C5AA] dark:text-[#2B1910]'
                        : 'text-[#4F3629] dark:text-[#EDE5D6] hover:bg-[#EDE5D6] dark:hover:bg-[#2C1C14]'
                    )}
                  >
                    {center.name[language]}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="mt-6">
            <Button
              variant="accent"
              fullWidth
              onClick={() =>
                onReportClick(selectedCenter.id, selectedCenter.primaryCategory)
              }
            >
              {t.map.viewCitizenNote}
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}
