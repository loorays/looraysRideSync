import { useEffect, useState } from 'react';
import type { Language } from '@/src/i18n/translations';
import type { GpsPoint } from '@/src/types/ride';

export interface RideLocationInfo {
  placeName: string | null;
  endPlaceName: string | null;
  coordsText: string;
}

const geocodeCache = new Map<string, string | null>();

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

async function fetchWithTimeout(url: string, timeoutMs: number, signal?: AbortSignal): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  const onOuterAbort = () => controller.abort();
  signal?.addEventListener('abort', onOuterAbort, { once: true });
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
    signal?.removeEventListener('abort', onOuterAbort);
  }
}

async function reverseGeocodeSingle(
  lat: number,
  lon: number,
  lang: Language,
  signal?: AbortSignal
): Promise<string | null> {
  const cacheKey = `${lang}:${lat.toFixed(3)},${lon.toFixed(3)}`;
  if (geocodeCache.has(cacheKey)) {
    return geocodeCache.get(cacheKey) ?? null;
  }

  const sep = lang === 'zh' ? ' ' : ', ';

  // 1. Primary: BigDataCloud free client reverse-geocode (CORS-friendly, bilingual)
  try {
    const bdcUrl = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(
      lat.toFixed(5)
    )}&longitude=${encodeURIComponent(lon.toFixed(5))}&localityLanguage=${
      lang === 'zh' ? 'zh' : 'en'
    }`;
    const res = await fetchWithTimeout(bdcUrl, 3500, signal);
    if (res.ok) {
      const data = (await res.json()) as {
        countryName?: string;
        principalSubdivision?: string;
        city?: string;
        locality?: string;
      };
      const parts = dedupeParts([
        data.principalSubdivision,
        data.city,
        data.locality,
      ]);
      const label =
        parts.length > 0
          ? parts.join(sep)
          : data.countryName?.trim() || null;
      if (label) {
        geocodeCache.set(cacheKey, label);
        return label;
      }
    }
  } catch {
    if (signal?.aborted) return null;
  }

  // 2. Fallback: OpenStreetMap Nominatim reverse geocode
  try {
    const nomUrl = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
      lat.toFixed(5)
    )}&lon=${encodeURIComponent(lon.toFixed(5))}&zoom=14&accept-language=${
      lang === 'zh' ? 'zh-CN' : 'en'
    }`;
    const res = await fetchWithTimeout(nomUrl, 3500, signal);
    if (res.ok) {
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
      if (addr) {
        const parts = dedupeParts([
          addr.state ?? addr.province,
          addr.city ?? addr.town,
          addr.city_district ?? addr.district ?? addr.county ?? addr.suburb,
        ]);
        const label =
          parts.length > 0 ? parts.join(sep) : addr.country?.trim() || null;
        if (label) {
          geocodeCache.set(cacheKey, label);
          return label;
        }
      }
    }
  } catch {
    // Ignore network/offline failure gracefully
  }

  geocodeCache.set(cacheKey, null);
  return null;
}

export async function resolveRideLocation(
  track: GpsPoint[],
  lang: Language,
  signal?: AbortSignal
): Promise<RideLocationInfo | null> {
  if (!track || track.length === 0) return null;
  const start = track[0];
  const end = track[track.length - 1];
  const coordsText = formatCoords(start.lat, start.lng);

  const startPlace = await reverseGeocodeSingle(start.lat, start.lng, lang, signal);
  if (signal?.aborted) return null;

  let endPlace: string | null = null;
  const distSq = Math.pow(end.lat - start.lat, 2) + Math.pow(end.lng - start.lng, 2);
  // Query end place only if end point is meaningfully separated (~>2 km) from start point
  if (distSq > 0.0004) {
    endPlace = await reverseGeocodeSingle(end.lat, end.lng, lang, signal);
    if (signal?.aborted) return null;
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
  const [locationInfo, setLocationInfo] = useState<RideLocationInfo | null>(null);
  const [isResolving, setIsResolving] = useState(false);

  const firstPoint = gpsTrack[0];
  const lastPoint = gpsTrack[gpsTrack.length - 1];
  const trackKey = firstPoint
    ? `${rideId ?? ''}:${gpsTrack.length}:${firstPoint.lat.toFixed(4)},${firstPoint.lng.toFixed(4)}`
    : '';

  useEffect(() => {
    if (!firstPoint) {
      setLocationInfo(null);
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
