import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { LocateFixed, MapPin, Search, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Button, Input, Select } from './ui';
import {
  findDistrict,
  inferNearestDistrict,
  SOHAG_GEOGRAPHIC_AREAS,
} from '../services/geographicData';
import type { Language } from '../types';
import {
  encodeGeohash,
  isWithinSohagBounds,
  SOHAG_BOUNDS,
  SOHAG_CENTER,
  SOHAG_MAX_BOUNDS_LEAFLET,
} from '../utilities/geo';

export interface SelectedLocationValue {
  lat: number;
  lng: number;
  geohash: string;
  districtId: string;
  villageId: string;
  neighborhood: string;
}

interface SohagLocationPickerProps {
  language: Language;
  value: SelectedLocationValue;
  onChange: (next: SelectedLocationValue) => void;
  error?: string;
}

const PIN_ICON = L.divIcon({
  className: 'sohag-pulse-pin',
  html: `<div style="width:28px;height:28px;border-radius:9999px 9999px 9999px 0;background:#D6C5AA;border:3px solid #4A2C1D;transform:rotate(-45deg);box-shadow:0 4px 12px rgba(43,25,16,0.35);display:flex;align-items:center;justify-content:center;"><div style="width:8px;height:8px;border-radius:9999px;background:#2B1910;transform:rotate(45deg);"></div></div>`,
  iconSize: [28, 28],
  iconAnchor: [14, 28],
});

interface NominatimItem {
  display_name: string;
  lat: string;
  lon: string;
}

export function SohagLocationPicker({
  language,
  value,
  onChange,
  error,
}: SohagLocationPickerProps) {
  const isAr = language === 'ar';
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const onChangeRef = useRef(onChange);
  const valueRef = useRef(value);
  const isArRef = useRef(isAr);
  onChangeRef.current = onChange;
  valueRef.current = value;
  isArRef.current = isAr;

  const [boundsError, setBoundsError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<
    Array<{ label: string; lat: number; lng: number; districtId?: string; villageId?: string }>
  >([]);
  const [locating, setLocating] = useState(false);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);
  const accuracyCircleRef = useRef<L.Circle | null>(null);
  const autoRequestedRef = useRef(false);
  const mountedRef = useRef(true);
  const searchAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      searchAbortRef.current?.abort();
    };
  }, []);

  const activeDistrict = useMemo(
    () => findDistrict(value.districtId) ?? SOHAG_GEOGRAPHIC_AREAS[5],
    [value.districtId]
  );

  // Initialize Leaflet map centered on Sohag Governorate
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initialLat = isWithinSohagBounds(valueRef.current.lat, valueRef.current.lng)
      ? valueRef.current.lat
      : SOHAG_CENTER[0];
    const initialLng = isWithinSohagBounds(valueRef.current.lat, valueRef.current.lng)
      ? valueRef.current.lng
      : SOHAG_CENTER[1];

    const map = L.map(containerRef.current, {
      center: [initialLat, initialLng],
      zoom: 12,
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

    // Visualize Sohag Governorate valid service boundary
    L.rectangle(SOHAG_MAX_BOUNDS_LEAFLET, {
      color: '#4A2C1D',
      weight: 1.5,
      dashArray: '6 5',
      fillColor: '#D6C5AA',
      fillOpacity: 0.05,
      interactive: false,
    }).addTo(map);

    const marker = L.marker([initialLat, initialLng], {
      draggable: true,
      icon: PIN_ICON,
    }).addTo(map);

    const applyCoords = (lat: number, lng: number) => {
      if (!isWithinSohagBounds(lat, lng)) {
        setBoundsError(
          isArRef.current
            ? 'الموقع المحدد خارج حدود محافظة سوهاج. يرجى وضع الدبوس داخل نطاق سوهاج.'
            : 'Selected coordinates are outside Sohag Governorate bounds. Place the pin inside Sohag.'
        );
        marker.setLatLng([valueRef.current.lat, valueRef.current.lng]);
        return;
      }
      setBoundsError(null);
      const roundedLat = Number(lat.toFixed(6));
      const roundedLng = Number(lng.toFixed(6));
      const nearest = inferNearestDistrict(roundedLat, roundedLng);
      const districtChanged = nearest.id !== valueRef.current.districtId;
      onChangeRef.current({
        ...valueRef.current,
        lat: roundedLat,
        lng: roundedLng,
        geohash: encodeGeohash(roundedLat, roundedLng, 7),
        districtId: nearest.id,
        villageId: districtChanged ? (nearest.villages[0]?.id ?? '') : valueRef.current.villageId,
      });
    };

    marker.on('dragend', () => {
      const pos = marker.getLatLng();
      applyCoords(pos.lat, pos.lng);
    });

    map.on('click', (e: L.LeafletMouseEvent) => {
      marker.setLatLng(e.latlng);
      applyCoords(e.latlng.lat, e.latlng.lng);
    });

    mapRef.current = map;
    markerRef.current = marker;

    // Ensure crisp tile rendering inside tabs/modals
    const resizeObserver = new ResizeObserver(() => map.invalidateSize({ animate: false }));
    resizeObserver.observe(containerRef.current);
    const timer = window.setTimeout(() => map.invalidateSize({ animate: false }), 150);

    return () => {
      window.clearTimeout(timer);
      resizeObserver.disconnect();
      accuracyCircleRef.current = null;
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync external coordinate changes onto map marker
  useEffect(() => {
    if (!mapRef.current || !markerRef.current) return;
    if (!isWithinSohagBounds(value.lat, value.lng)) return;
    const current = markerRef.current.getLatLng();
    if (
      Math.abs(current.lat - value.lat) > 0.00001 ||
      Math.abs(current.lng - value.lng) > 0.00001
    ) {
      markerRef.current.setLatLng([value.lat, value.lng]);
      mapRef.current.panTo([value.lat, value.lng], { animate: true });
    }
  }, [value.lat, value.lng]);

  const handleDistrictChange = (districtId: string) => {
    const area = findDistrict(districtId);
    if (!area) return;
    const firstVillage = area.villages[0]?.id ?? '';
    setBoundsError(null);
    onChange({
      ...value,
      districtId: area.id,
      villageId: firstVillage,
      lat: area.lat,
      lng: area.lng,
      geohash: encodeGeohash(area.lat, area.lng, 7),
    });
    mapRef.current?.setView([area.lat, area.lng], 13, { animate: true });
  };

  const handleSearch = async () => {
    const q = searchTerm.trim();
    if (!q) return;
    const qLower = q.toLowerCase();

    // 1. Instant local match across Sohag districts & villages
    const localMatches: Array<{
      label: string;
      lat: number;
      lng: number;
      districtId?: string;
      villageId?: string;
    }> = [];
    for (const d of SOHAG_GEOGRAPHIC_AREAS) {
      if (d.nameEn.toLowerCase().includes(qLower) || d.nameAr.includes(q)) {
        localMatches.push({
          label: `${isAr ? d.nameAr : d.nameEn} (${isAr ? 'مركز' : 'District'})`,
          lat: d.lat,
          lng: d.lng,
          districtId: d.id,
          villageId: d.villages[0]?.id ?? '',
        });
      }
      for (const v of d.villages) {
        if (v.nameEn.toLowerCase().includes(qLower) || v.nameAr.includes(q)) {
          localMatches.push({
            label: `${isAr ? v.nameAr : v.nameEn} — ${isAr ? d.nameAr : d.nameEn}`,
            lat: d.lat,
            lng: d.lng,
            districtId: d.id,
            villageId: v.id,
          });
        }
      }
    }

    setSearchResults(localMatches.slice(0, 6));

    // 2. Also query OpenStreetMap Nominatim bounded to Sohag Governorate
    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;
    setSearching(true);
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&limit=4&bounded=1&viewbox=${SOHAG_BOUNDS.minLng},${SOHAG_BOUNDS.maxLat},${SOHAG_BOUNDS.maxLng},${SOHAG_BOUNDS.minLat}&q=${encodeURIComponent(q + ' Sohag Egypt')}`;
      const res = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      if (res.ok && mountedRef.current && !controller.signal.aborted) {
        const items = (await res.json()) as NominatimItem[];
        const remote = items
          .map((item) => ({
            label: item.display_name.split(',').slice(0, 3).join(', '),
            lat: Number(item.lat),
            lng: Number(item.lon),
          }))
          .filter((item) => isWithinSohagBounds(item.lat, item.lng));
        if (remote.length > 0 && mountedRef.current && !controller.signal.aborted) {
          setSearchResults([...localMatches.slice(0, 3), ...remote].slice(0, 6));
        }
      }
    } catch {
      // Gracefully keep local Sohag results when aborted/offline/rate-limited
    } finally {
      if (mountedRef.current && searchAbortRef.current === controller) {
        setSearching(false);
      }
    }
  };

  const handleSelectSearchResult = (item: {
    label: string;
    lat: number;
    lng: number;
    districtId?: string;
    villageId?: string;
  }) => {
    const nearest = inferNearestDistrict(item.lat, item.lng);
    const lat = Number(item.lat.toFixed(6));
    const lng = Number(item.lng.toFixed(6));
    setBoundsError(null);
    onChange({
      ...value,
      lat,
      lng,
      geohash: encodeGeohash(lat, lng, 7),
      districtId: item.districtId ?? nearest.id,
      villageId: item.villageId ?? value.villageId,
    });
    mapRef.current?.setView([lat, lng], 15, { animate: true });
    setSearchResults([]);
  };

  const handleRequestGeolocation = (isAuto = false) => {
    if (!navigator.geolocation) {
      if (!isAuto) {
        setBoundsError(
          isArRef.current
            ? 'تحديد الموقع غير مدعوم في هذا المتصفح. يمكنك تحريك الدبوس يدوياً.'
            : 'Geolocation is not supported in this browser. Drag or click the pin manually.'
        );
      }
      return;
    }

    setLocating(true);
    setLocationNotice(null);
    if (!isAuto) setBoundsError(null);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (!mountedRef.current) return;
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        const accuracy = Math.round(pos.coords.accuracy || 0);
        setLocating(false);

        if (!isWithinSohagBounds(lat, lng)) {
          setBoundsError(
            isArRef.current
              ? 'موقعك الحالي خارج حدود محافظة سوهاج. اختر الموقع يدوياً على الخريطة أو ابحث عن المركز والقرية.'
              : 'Your device location is outside Sohag Governorate bounds. Place the pin manually or search for your district.'
          );
          return;
        }

        const nearest = inferNearestDistrict(lat, lng);
        setBoundsError(null);
        setLocationNotice(
          isArRef.current
            ? `تم تحديد موقعك بدقة عالية${accuracy ? ` (±${accuracy}م)` : ''} — اسحب الدبوس إذا أردت التعديل.`
            : `Location detected${accuracy ? ` (±${accuracy}m)` : ''} — drag the pin if you need to fine-tune it.`
        );

        onChangeRef.current({
          ...valueRef.current,
          lat,
          lng,
          geohash: encodeGeohash(lat, lng, 7),
          districtId: nearest.id,
          villageId: nearest.villages[0]?.id ?? valueRef.current.villageId,
        });

        if (mapRef.current) {
          if (accuracyCircleRef.current) {
            accuracyCircleRef.current.setLatLng([lat, lng]);
            accuracyCircleRef.current.setRadius(Math.max(accuracy, 20));
          } else if (accuracy > 0) {
            accuracyCircleRef.current = L.circle([lat, lng], {
              radius: Math.max(accuracy, 20),
              color: '#4A2C1D',
              weight: 1.5,
              fillColor: '#D6C5AA',
              fillOpacity: 0.18,
              interactive: false,
            }).addTo(mapRef.current);
          }
          mapRef.current.setView([lat, lng], 16, { animate: true });
        }
      },
      (geoErr) => {
        if (!mountedRef.current) return;
        setLocating(false);
        if (geoErr.code === geoErr.PERMISSION_DENIED) {
          setBoundsError(
            isArRef.current
              ? 'تم رفض صلاحية الموقع. فعّل إذن الموقع من المتصفح ثم اضغط "موقعي الحالي"، أو اختر الموقع على الخريطة.'
              : 'Location access was denied. Allow location permission in your browser and click "Use My Location", or pick manually on the map.'
          );
          return;
        }
        if (geoErr.code === geoErr.TIMEOUT) {
          setBoundsError(
            isArRef.current
              ? 'انتهت مهلة تحديد الموقع. حاول مجدداً أو انقر على الخريطة.'
              : 'Location request timed out. Try again or click the map directly.'
          );
          return;
        }
        if (!isAuto) {
          setBoundsError(
            isArRef.current
              ? 'تعذر قراءة الموقع الحالي. يمكنك النقر على الخريطة أو البحث.'
              : 'Could not read device location. Click the map or search instead.'
          );
        }
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  };

  // Automatically prompt once for location access when the picker opens
  useEffect(() => {
    if (autoRequestedRef.current) return;
    autoRequestedRef.current = true;
    const timer = window.setTimeout(() => handleRequestGeolocation(true), 250);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="space-y-4">
      {/* Administrative Area Dropdowns */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Select
          label={isAr ? 'المركز / المنطقة' : 'District / Center'}
          value={value.districtId}
          onChange={(e) => handleDistrictChange(e.target.value)}
          options={SOHAG_GEOGRAPHIC_AREAS.map((area) => ({
            value: area.id,
            label: isAr ? area.nameAr : area.nameEn,
          }))}
        />
        <Select
          label={isAr ? 'القرية / المدينة' : 'Village / Town'}
          value={value.villageId}
          onChange={(e) => onChange({ ...value, villageId: e.target.value })}
          options={activeDistrict.villages.map((v) => ({
            value: v.id,
            label: isAr ? v.nameAr : v.nameEn,
          }))}
        />
        <Input
          label={isAr ? 'الحي / الشياخة (اختياري)' : 'Neighborhood (optional)'}
          placeholder={isAr ? 'مثال: شرق النيل / الزهراء' : 'e.g., Al-Zahraa / Station East'}
          value={value.neighborhood}
          onChange={(e) => onChange({ ...value, neighborhood: e.target.value })}
          maxLength={120}
        />
      </div>

      {/* Search + Optional Device Geolocation */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1 min-w-0">
          <Search className="h-4 w-4 text-[#856856] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleSearch();
              }
            }}
            placeholder={
              isAr
                ? 'ابحث عن مركز أو قرية أو شارع داخل سوهاج...'
                : 'Search Sohag district, village, or street...'
            }
            className="h-10 w-full rounded-md border border-[#D3C4AC] dark:border-[#4D3426] bg-[#FFFFFF] dark:bg-[#1A100B] ps-9 pe-3 text-sm text-[#2B1910] dark:text-[#FFFFFF] placeholder:text-[#856856] focus:outline-none focus:ring-2 focus:ring-[#D6C5AA]/50"
          />
        </div>
        <Button
          variant="outline"
          size="md"
          onClick={() => void handleSearch()}
          disabled={searching}
        >
          <span>{searching ? (isAr ? 'بحث...' : 'Searching...') : isAr ? 'بحث' : 'Search'}</span>
        </Button>
        <Button
          variant="accent"
          size="md"
          onClick={() => handleRequestGeolocation(false)}
          disabled={locating}
        >
          <LocateFixed className="h-4 w-4" />
          <span>
            {locating
              ? isAr
                ? 'جارٍ تحديد الموقع...'
                : 'Locating...'
              : isAr
                ? 'تحديد موقعي الحالي'
                : 'Use My Location'}
          </span>
        </Button>
      </div>

      {searchResults.length > 0 && (
        <ul className="divide-y divide-[#E6DCCB] dark:divide-[#3F2A1E] rounded-md border border-[#E0D5C1] dark:border-[#3F2A1E] bg-[#FFFFFF] dark:bg-[#1A100B] text-xs overflow-hidden">
          {searchResults.map((item, idx) => (
            <li key={`${item.lat}-${item.lng}-${idx}`}>
              <button
                type="button"
                onClick={() => handleSelectSearchResult(item)}
                className="flex w-full items-center gap-2 px-3 py-2 text-start text-[#2B1910] dark:text-[#FFFFFF] hover:bg-[#F5F0E6] dark:hover:bg-[#2C1C14] cursor-pointer"
              >
                <MapPin className="h-3.5 w-3.5 text-[#4A2C1D] dark:text-[#D6C5AA] shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {/* Interactive Leaflet + OpenStreetMap Container */}
      <div className="overflow-hidden rounded-lg border border-[#E0D5C1] dark:border-[#3F2A1E] bg-[#F5F0E6] dark:bg-[#21150F]">
        <div ref={containerRef} className="h-[280px] sm:h-[340px] w-full z-0" />
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E0D5C1] dark:border-[#3F2A1E] bg-[#F5F0E6] dark:bg-[#1A100B] px-3 py-2 text-[11px] text-[#4F3629] dark:text-[#EDE5D6]">
          <span>
            {isAr
              ? 'انقر على الخريطة أو اسحب الدبوس لتحديد الموقع الدقيق داخل سوهاج'
              : 'Click map or drag pin to place exact report location inside Sohag'}
          </span>
          <span className="font-mono font-semibold text-[#4A2C1D] dark:text-[#D6C5AA]">
            {value.lat.toFixed(5)}, {value.lng.toFixed(5)} · #{value.geohash}
          </span>
        </div>
      </div>

      {locationNotice && !boundsError && !error && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-md border border-[#D6C5AA] dark:border-[#5C3D2A] bg-[#FAF7F2] dark:bg-[#2C1C14] px-3 py-2 text-xs text-[#2B1910] dark:text-[#E4D7C3]"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-[#7A4E2D] dark:text-[#D6C5AA]" />
          <span>{locationNotice}</span>
        </div>
      )}

      {(boundsError || error) && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-[#EABAB5] dark:border-[#5A2420] bg-[#FDEEEC] dark:bg-[#2A1514] px-3 py-2 text-xs text-[#9A251B] dark:text-[#F59C95]"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{boundsError || error}</span>
        </div>
      )}
    </div>
  );
}
