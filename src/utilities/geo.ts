/**
 * Sohag Governorate geographic bounds, pure-TS geohash encoder,
 * distance calculations, and coordinate validation.
 */

export const SOHAG_CENTER: [number, number] = [26.5569, 31.6948];

/** Conservative bounding box covering all 12 districts & villages of Sohag Governorate */
export const SOHAG_BOUNDS = {
  minLat: 26.08,
  maxLat: 26.98,
  minLng: 31.18,
  maxLng: 32.35,
} as const;

export const SOHAG_MAX_BOUNDS_LEAFLET: [[number, number], [number, number]] = [
  [SOHAG_BOUNDS.minLat, SOHAG_BOUNDS.minLng],
  [SOHAG_BOUNDS.maxLat, SOHAG_BOUNDS.maxLng],
];

export function isWithinSohagBounds(lat: number, lng: number): boolean {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  return (
    lat >= SOHAG_BOUNDS.minLat &&
    lat <= SOHAG_BOUNDS.maxLat &&
    lng >= SOHAG_BOUNDS.minLng &&
    lng <= SOHAG_BOUNDS.maxLng
  );
}

const BASE32 = '0123456789bcdefghjkmnpqrstuvwxyz';

/**
 * Pure TypeScript geohash encoder (no external runtime dependencies).
 * Precision 7 ≈ 153m × 153m cell; precision 6 ≈ 1.2km × 610m cell.
 */
export function encodeGeohash(lat: number, lng: number, precision = 7): string {
  let idx = 0;
  let bit = 0;
  let evenBit = true;
  let geohash = '';

  let latMin = -90.0;
  let latMax = 90.0;
  let lngMin = -180.0;
  let lngMax = 180.0;

  while (geohash.length < precision) {
    if (evenBit) {
      const lngMid = (lngMin + lngMax) / 2;
      if (lng >= lngMid) {
        idx = idx * 2 + 1;
        lngMin = lngMid;
      } else {
        idx = idx * 2;
        lngMax = lngMid;
      }
    } else {
      const latMid = (latMin + latMax) / 2;
      if (lat >= latMid) {
        idx = idx * 2 + 1;
        latMin = latMid;
      } else {
        idx = idx * 2;
        latMax = latMid;
      }
    }
    evenBit = !evenBit;

    if (++bit === 5) {
      geohash += BASE32[idx];
      bit = 0;
      idx = 0;
    }
  }

  return geohash;
}

/** Haversine distance in meters between two WGS84 coordinates */
export function distanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

/**
 * Checks whether two points are proximate candidates for repeated-issue linking:
 * same 6-character geohash prefix OR within threshold meters (default 350m).
 */
export function areLocationsProximate(
  a: { lat?: number; lng?: number; geohash?: string },
  b: { lat?: number; lng?: number; geohash?: string },
  maxMeters = 350
): boolean {
  if (a.geohash && b.geohash && a.geohash.length >= 6 && b.geohash.length >= 6) {
    if (a.geohash.slice(0, 6) === b.geohash.slice(0, 6)) return true;
  }
  if (
    typeof a.lat === 'number' &&
    typeof a.lng === 'number' &&
    typeof b.lat === 'number' &&
    typeof b.lng === 'number'
  ) {
    return distanceMeters(a.lat, a.lng, b.lat, b.lng) <= maxMeters;
  }
  return false;
}
