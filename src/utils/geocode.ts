import { useEffect, useState } from 'react';
import type { Language } from '@/src/i18n/translations';
import type { GpsPoint } from '@/src/types/ride';

export interface RideLocationInfo {
  placeName: string | null;
  endPlaceName: string | null;
  coordsText: string;
}

const STORAGE_CACHE_KEY = 'ridesync_geocode_cache_v1';
const geocodeCache = new Map<string, string>();
const inflightRequests = new Map<string, Promise<string | null>>();

// Hydrate positive reverse-geocode cache from localStorage so mobile reloads work instantly even offline
(() => {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(STORAGE_CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (parsed && typeof parsed === 'object') {
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === 'string' && v.trim()) {
          geocodeCache.set(k, v);
        }
      }
    }
  } catch {
    // Ignore storage read errors (e.g. private browsing restrictions)
  }
})();

function savePositiveCache(key: string, label: string) {
  geocodeCache.set(key, label);
  if (typeof window === 'undefined') return;
  try {
    // Keep cache bounded to most recent 200 places
    if (geocodeCache.size > 200) {
      const oldestKey = geocodeCache.keys().next().value;
      if (oldestKey) geocodeCache.delete(oldestKey);
    }
    const obj: Record<string, string> = {};
    for (const [k, v] of geocodeCache.entries()) {
      obj[k] = v;
    }
    window.localStorage.setItem(STORAGE_CACHE_KEY, JSON.stringify(obj));
  } catch {
    // Ignore storage quota/privacy errors
  }
}

function isValidGeoPoint(pt: GpsPoint | undefined | null): pt is GpsPoint {
  return Boolean(
    pt &&
      Number.isFinite(pt.lat) &&
      Number.isFinite(pt.lng) &&
      (pt.lat !== 0 || pt.lng !== 0) &&
      Math.abs(pt.lat) <= 90 &&
      Math.abs(pt.lng) <= 180
  );
}

function getStartAndEndGeoPoints(track: GpsPoint[]): {
  start: GpsPoint | null;
  end: GpsPoint | null;
} {
  if (!track || track.length === 0) return { start: null, end: null };
  let start: GpsPoint | null = null;
  let end: GpsPoint | null = null;
  for (let i = 0; i < track.length; i++) {
    if (isValidGeoPoint(track[i])) {
      start = track[i];
      break;
    }
  }
  for (let i = track.length - 1; i >= 0; i--) {
    if (isValidGeoPoint(track[i])) {
      end = track[i];
      break;
    }
  }
  return { start, end: end ?? start };
}

export function formatCoords(lat: number, lon: number): string {
  const latDir = lat >= 0 ? 'N' : 'S';
  const lonDir = lon >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(4)}°${latDir}, ${Math.abs(lon).toFixed(4)}°${lonDir}`;
}

function dedupeParts(parts: Array<string | undefined | null>): string[] {
  const result: string[] = [];
  for (const raw of parts) {
    const clean = raw?.trim();
    if (!clean) continue;
    if (result.some((existing) => existing === clean || existing.includes(clean))) continue;
    result.push(clean);
  }
  return result;
}

async function fetchWithTimeout(url: string, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

async function queryBigDataCloud(
  lat: number,
  lon: number,
  lang: Language,
  sep: string
): Promise<string | null> {
  const bdcUrl = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(
    lat.toFixed(5)
  )}&longitude=${encodeURIComponent(lon.toFixed(5))}&localityLanguage=${
    lang === 'zh' ? 'zh' : 'en'
  }`;
  const res = await fetchWithTimeout(bdcUrl, 6500);
  if (!res.ok) return null;
  const data = (await res.json()) as {
    countryName?: string;
    principalSubdivision?: string;
    city?: string;
    locality?: string;
  };
  const parts = dedupeParts([data.principalSubdivision, data.city, data.locality]);
  return parts.length > 0 ? parts.join(sep) : data.countryName?.trim() || null;
}

async function queryArcGis(
  lat: number,
  lon: number,
  lang: Language,
  sep: string
): Promise<string | null> {
  // ArcGIS World GeocodeServer supports CORS & langCode=ZH without API key, accessible on mobile networks in China
  const arcUrl = `https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/reverseGeocode?f=json&location=${encodeURIComponent(
    `${lon.toFixed(5)},${lat.toFixed(5)}`
  )}&langCode=${lang === 'zh' ? 'ZH' : 'EN'}`;
  const res = await fetchWithTimeout(arcUrl, 6500);
  if (!res.ok) return null;
  const data = (await res.json()) as {
    address?: {
      Region?: string;
      City?: string;
      District?: string;
      Subregion?: string;
      Neighborhood?: string;
      CntryName?: string;
    };
  };
  const addr = data.address;
  if (!addr) return null;
  const parts = dedupeParts([
    addr.Region,
    addr.City,
    addr.District || addr.Subregion || addr.Neighborhood,
  ]);
  return parts.length > 0 ? parts.join(sep) : addr.CntryName?.trim() || null;
}

async function queryNominatim(
  lat: number,
  lon: number,
  lang: Language,
  sep: string
): Promise<string | null> {
  const nomUrl = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
    lat.toFixed(5)
  )}&lon=${encodeURIComponent(lon.toFixed(5))}&zoom=14&accept-language=${
    lang === 'zh' ? 'zh-CN' : 'en'
  }`;
  const res = await fetchWithTimeout(nomUrl, 6500);
  if (!res.ok) return null;
  const data = (await res.json()) as {
    address?: {
      state?: string;
      province?: string;
      city?: string;
      town?: string;
      county?: string;
      city_district?: string;
      district?: string;
      suburb?: string;
      country?: string;
    };
  };
  const addr = data.address;
  if (!addr) return null;
  const parts = dedupeParts([
    addr.state ?? addr.province,
    addr.city ?? addr.town,
    addr.city_district ?? addr.district ?? addr.county ?? addr.suburb,
  ]);
  return parts.length > 0 ? parts.join(sep) : addr.country?.trim() || null;
}

async function firstNonNull(promises: Array<Promise<string | null>>): Promise<string | null> {
  return new Promise((resolve) => {
    let settled = false;
    let remaining = promises.length;
    if (remaining === 0) {
      resolve(null);
      return;
    }
    for (const p of promises) {
      p.then((val) => {
        if (!settled && val) {
          settled = true;
          resolve(val);
        }
      })
        .catch(() => undefined)
        .finally(() => {
          remaining -= 1;
          if (!settled && remaining <= 0) {
            settled = true;
            resolve(null);
          }
        });
    }
  });
}

async function reverseGeocodeSingle(
  lat: number,
  lon: number,
  lang: Language
): Promise<string | null> {
  const cacheKey = `${lang}:${lat.toFixed(3)},${lon.toFixed(3)}`;
  const cached = geocodeCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const existing = inflightRequests.get(cacheKey);
  if (existing) {
    return existing;
  }

  const sep = lang === 'zh' ? ' ' : ', ';

  const task = (async (): Promise<string | null> => {
    // Race BigDataCloud + ArcGIS concurrently so mobile networks in China resolve fast via ArcGIS without waiting for overseas timeout
    const primaryLabel = await firstNonNull([
      queryArcGis(lat, lon, lang, sep),
      queryBigDataCloud(lat, lon, lang, sep),
    ]);
    if (primaryLabel) {
      savePositiveCache(cacheKey, primaryLabel);
      return primaryLabel;
    }

    // Fallback: OpenStreetMap Nominatim
    try {
      const nomLabel = await queryNominatim(lat, lon, lang, sep);
      if (nomLabel) {
        savePositiveCache(cacheKey, nomLabel);
        return nomLabel;
      }
    } catch {
      // Ignore network/offline failure gracefully (do NOT cache null so future retries can succeed)
    }

    return null;
  })();

  inflightRequests.set(cacheKey, task);
  try {
    return await task;
  } finally {
    inflightRequests.delete(cacheKey);
  }
}

function getCachedLocationInfo(track: GpsPoint[], lang: Language): RideLocationInfo | null {
  const { start, end } = getStartAndEndGeoPoints(track);
  if (!start) return null;

  const startKey = `${lang}:${start.lat.toFixed(3)},${start.lng.toFixed(3)}`;
  const startPlace = geocodeCache.get(startKey);
  if (!startPlace) return null;

  let endPlace: string | null = null;
  if (end) {
    const distSq = Math.pow(end.lat - start.lat, 2) + Math.pow(end.lng - start.lng, 2);
    if (distSq > 0.0004) {
      const endKey = `${lang}:${end.lat.toFixed(3)},${end.lng.toFixed(3)}`;
      const cachedEnd = geocodeCache.get(endKey);
      if (!cachedEnd) return null;
      endPlace = cachedEnd;
    }
  }

  return {
    placeName: startPlace,
    endPlaceName: endPlace && endPlace !== startPlace ? endPlace : null,
    coordsText: formatCoords(start.lat, start.lng),
  };
}

export async function resolveRideLocation(
  track: GpsPoint[],
  lang: Language,
  signal?: AbortSignal
): Promise<RideLocationInfo | null> {
  const { start, end } = getStartAndEndGeoPoints(track);
  if (!start) return null;
  const coordsText = formatCoords(start.lat, start.lng);

  const startPlace = await reverseGeocodeSingle(start.lat, start.lng, lang);
  if (signal?.aborted) return null;

  let endPlace: string | null = null;
  if (end) {
    const distSq = Math.pow(end.lat - start.lat, 2) + Math.pow(end.lng - start.lng, 2);
    // Query end place only if end point is meaningfully separated (~>2 km) from start point
    if (distSq > 0.0004) {
      endPlace = await reverseGeocodeSingle(end.lat, end.lng, lang);
      if (signal?.aborted) return null;
    }
  }

  return {
    placeName: startPlace,
    endPlaceName: endPlace && endPlace !== startPlace ? endPlace : null,
    coordsText,
  };
}

export function useRideLocation(
  rideId: string | null | undefined,
  gpsTrack: GpsPoint[],
  lang: Language,
  labels: { noLocation: string; resolvingLocation: string }
): { locationInfo: RideLocationInfo | null; displayText: string; hasGps: boolean } {
  const [locationInfo, setLocationInfo] = useState<RideLocationInfo | null>(() =>
    getCachedLocationInfo(gpsTrack, lang)
  );
  const [isResolving, setIsResolving] = useState(false);

  const { start: firstPoint, end: lastPoint } = getStartAndEndGeoPoints(gpsTrack);
  const trackKey = firstPoint
    ? `${rideId ?? ''}:${gpsTrack.length}:${firstPoint.lat.toFixed(4)},${firstPoint.lng.toFixed(4)}`
    : '';

  useEffect(() => {
    if (!firstPoint) {
      setLocationInfo(null);
      setIsResolving(false);
      return;
    }

    const cached = getCachedLocationInfo(gpsTrack, lang);
    if (cached) {
      setLocationInfo(cached);
      setIsResolving(false);
      return;
    }

    const controller = new AbortController();
    setLocationInfo({
      placeName: null,
      endPlaceName: null,
      coordsText: formatCoords(firstPoint.lat, firstPoint.lng),
    });
    setIsResolving(true);

    void resolveRideLocation(gpsTrack, lang, controller.signal).then((res) => {
      if (!controller.signal.aborted) {
        if (res) setLocationInfo(res);
        setIsResolving(false);
      }
    });

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackKey, lang, firstPoint?.lat, firstPoint?.lng, lastPoint?.lat, lastPoint?.lng]);

  if (!firstPoint) {
    return { locationInfo: null, displayText: labels.noLocation, hasGps: false };
  }
  if (locationInfo?.placeName) {
    return {
      locationInfo,
      displayText: locationInfo.endPlaceName
        ? `${locationInfo.placeName} → ${locationInfo.endPlaceName}`
        : locationInfo.placeName,
      hasGps: true,
    };
  }
  if (isResolving) {
    return { locationInfo, displayText: labels.resolvingLocation, hasGps: true };
  }
  return {
    locationInfo,
    displayText: locationInfo?.coordsText ?? formatCoords(firstPoint.lat, firstPoint.lng),
    hasGps: true,
  };
}
