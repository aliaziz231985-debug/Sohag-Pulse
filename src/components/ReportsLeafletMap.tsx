import { useEffect, useRef } from 'react';
import L from 'leaflet';
import type { CivicReport, Language, LinkedIssue } from '../types';
import { SOHAG_BOUNDS, SOHAG_CENTER, SOHAG_MAX_BOUNDS_LEAFLET } from '../utilities/geo';

interface ReportsLeafletMapProps {
  language: Language;
  reports: CivicReport[];
  issues: LinkedIssue[];
  onSelectReport?: (report: CivicReport) => void;
  onSelectIssue?: (issue: LinkedIssue) => void;
  heightClass?: string;
}

function colorForStatus(status: string): string {
  switch (status) {
    case 'resolved':
      return '#156B3E';
    case 'in_progress':
      return '#D6C5AA';
    case 'reopened':
      return '#B42318';
    case 'rejected':
      return '#6B6356';
    case 'under_review':
      return '#7C3AED';
    case 'assigned':
    default:
      return '#4A2C1D';
  }
}

export function ReportsLeafletMap({
  language,
  reports,
  issues,
  onSelectReport,
  onSelectIssue,
  heightClass = 'h-[320px] sm:h-[440px] lg:h-[480px]',
}: ReportsLeafletMapProps) {
  const isAr = language === 'ar';
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: SOHAG_CENTER,
      zoom: 11,
      minZoom: 9,
      maxZoom: 18,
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
      fillOpacity: 0.05,
      interactive: false,
    }).addTo(map);

    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    const resizeObserver = new ResizeObserver(() => map.invalidateSize({ animate: false }));
    resizeObserver.observe(containerRef.current);
    const timer = window.setTimeout(() => map.invalidateSize({ animate: false }), 150);

    return () => {
      window.clearTimeout(timer);
      resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const group = layerRef.current;
    if (!group) return;
    group.clearLayers();

    // Render shared linked issues as larger priority rings
    for (const issue of issues) {
      if (typeof issue.lat !== 'number' || typeof issue.lng !== 'number') continue;
      const fill =
        issue.priorityLevel === 'critical'
          ? '#B42318'
          : issue.priorityLevel === 'high'
            ? '#D97706'
            : '#D6C5AA';
      const circle = L.circleMarker([issue.lat, issue.lng], {
        radius: Math.min(24, 12 + issue.report_count * 2),
        color: '#4A2C1D',
        weight: 2,
        fillColor: fill,
        fillOpacity: 0.45,
      });

      const container = document.createElement('div');
      container.style.fontSize = '12px';
      container.style.lineHeight = '1.4';
      const titleEl = document.createElement('strong');
      titleEl.textContent = `${issue.code} — ${issue.title}`;
      const metaEl = document.createElement('div');
      metaEl.textContent = isAr
        ? `${issue.report_count} بلاغات · الأولوية: ${issue.priorityScore}`
        : `${issue.report_count} reports · Priority: ${issue.priorityScore}`;
      container.appendChild(titleEl);
      container.appendChild(metaEl);

      if (onSelectIssue) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = isAr ? 'فتح القضية' : 'Open issue';
        btn.style.marginTop = '6px';
        btn.style.color = '#4A2C1D';
        btn.style.fontWeight = '600';
        btn.style.cursor = 'pointer';
        btn.onclick = () => onSelectIssue(issue);
        container.appendChild(btn);
      }

      circle.bindPopup(container);
      circle.addTo(group);
    }

    // Render individual reports
    for (const rep of reports) {
      const lat = rep.lat ?? rep.latitude;
      const lng = rep.lng ?? rep.longitude;
      if (typeof lat !== 'number' || typeof lng !== 'number') continue;

      const marker = L.circleMarker([lat, lng], {
        radius: 7,
        color: '#FFFFFF',
        weight: 2,
        fillColor: colorForStatus(rep.status),
        fillOpacity: 0.92,
      });

      const container = document.createElement('div');
      container.style.fontSize = '12px';
      container.style.lineHeight = '1.4';
      const refEl = document.createElement('div');
      refEl.style.fontFamily = 'monospace';
      refEl.style.color = '#4A2C1D';
      refEl.textContent = rep.referenceNumber;
      const titleEl = document.createElement('strong');
      titleEl.textContent = rep.title;
      const statusEl = document.createElement('div');
      statusEl.textContent = `${rep.status} · #${rep.geohash || 'sohag'}`;
      container.appendChild(refEl);
      container.appendChild(titleEl);
      container.appendChild(statusEl);

      if (onSelectReport) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = isAr ? 'فحص البلاغ' : 'Inspect report';
        btn.style.marginTop = '6px';
        btn.style.color = '#4A2C1D';
        btn.style.fontWeight = '600';
        btn.style.cursor = 'pointer';
        btn.onclick = () => onSelectReport(rep);
        container.appendChild(btn);
      }

      marker.bindPopup(container);
      marker.addTo(group);
    }
  }, [reports, issues, isAr, onSelectReport, onSelectIssue]);

  return (
    <div className="overflow-hidden rounded-lg border border-[#E0D5C1] dark:border-[#3F2A1E] bg-[#F5F0E6] dark:bg-[#21150F]">
      <div ref={containerRef} className={`${heightClass} w-full z-0`} />
      <div className="flex flex-wrap items-center gap-4 border-t border-[#E0D5C1] dark:border-[#3F2A1E] px-4 py-2.5 text-[11px] text-[#4F3629] dark:text-[#EDE5D6]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#4A2C1D]" />
          {isAr ? 'مُسند' : 'Assigned'}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#D6C5AA]" />
          {isAr ? 'جارٍ التنفيذ' : 'In Progress'}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#156B3E]" />
          {isAr ? 'تم الحل' : 'Resolved'}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#B42318]" />
          {isAr ? 'معاد فتحه / قضية حرجة' : 'Reopened / Critical issue'}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full border border-[#4A2C1D] bg-[#D6C5AA]/55" />
          {isAr ? 'قضية مجمعة (بلاغات متكررة)' : 'Linked repeated-issue cluster'}
        </span>
      </div>
    </div>
  );
}
