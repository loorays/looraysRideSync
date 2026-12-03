import {
  Layers,
  LocateFixed,
  Map as MapIcon,
  MapPinOff,
  Minus,
  Mountain,
  Move,
  Navigation,
  Pause,
  Play,
  Plus,
  Route,
  Satellite,
} from 'lucide-react';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { AppIcon } from '@/src/components/AppIcon';
import type { GpsPoint } from '@/src/types/ride';
import {
  formatCadence,
  formatDistanceKm,
  formatDuration,
  formatElevation,
  formatHeartRate,
  formatPower,
  formatSpeedKmh,
} from '@/src/utils/format';

export interface RideMapSummary {
  distanceMeters?: number | null;
  movingTimeSeconds?: number | null;
  elapsedTimeSeconds?: number | null;
  avgSpeedMps?: number | null;
  maxSpeedMps?: number | null;
  totalAscentMeters?: number | null;
  totalDescentMeters?: number | null;
  totalCalories?: number | null;
  avgHeartRate?: number | null;
  maxHeartRate?: number | null;
  avgPower?: number | null;
  maxPower?: number | null;
  normalizedPower?: number | null;
  avgCadence?: number | null;
  avgTemperatureC?: number | null;
}

interface InteractiveGpsMapProps {
  points: GpsPoint[];
  heightClass?: string;
  emptyLabel?: string;
  lang?: 'zh' | 'en';
  interactive?: boolean;
  activeIndex?: number;
  onChangeActiveIndex?: (index: number) => void;
  rideSummary?: RideMapSummary;
  variant?: 'default' | 'showcase';
  showExtendedTelemetry?: boolean;
}

const TILE_SIZE = 256;

type MapLayerMode = 'standard' | 'satellite' | 'terrain';

type TileProvider =
  | 'autonavi'
  | 'autonavi_sat'
  | 'carto'
  | 'carto_nolabels'
  | 'osm'
  | 'arcgis_sat'
  | 'arcgis_topo'
  | 'arcgis_relief'
  | 'arcgis_gray_nolabels';

function isInChina(lat: number, lng: number): boolean {
  return lng >= 72.004 && lng <= 137.8347 && lat >= 0.8293 && lat <= 55.8271;
}

// Standard WGS-84 -> GCJ-02 projection so GPS tracks align accurately on AutoNavi tiles in China
function transformLat(x: number, y: number): number {
  let ret =
    -100.0 +
    2.0 * x +
    3.0 * y +
    0.2 * y * y +
    0.1 * x * y +
    0.2 * Math.sqrt(Math.abs(x));
  ret += ((20.0 * Math.sin(6.0 * x * Math.PI) + 20.0 * Math.sin(2.0 * x * Math.PI)) * 2.0) / 3.0;
  ret += ((20.0 * Math.sin(y * Math.PI) + 40.0 * Math.sin((y / 3.0) * Math.PI)) * 2.0) / 3.0;
  ret += ((160.0 * Math.sin((y / 12.0) * Math.PI) + 320 * Math.sin((y * Math.PI) / 30.0)) * 2.0) / 3.0;
  return ret;
}

function transformLng(x: number, y: number): number {
  let ret =
    300.0 +
    x +
    2.0 * y +
    0.1 * x * x +
    0.1 * x * y +
    0.1 * Math.sqrt(Math.abs(x));
  ret += ((20.0 * Math.sin(6.0 * x * Math.PI) + 20.0 * Math.sin(2.0 * x * Math.PI)) * 2.0) / 3.0;
  ret += ((20.0 * Math.sin(x * Math.PI) + 40.0 * Math.sin((x / 3.0) * Math.PI)) * 2.0) / 3.0;
  ret += ((150.0 * Math.sin((x / 12.0) * Math.PI) + 300.0 * Math.sin((x / 30.0) * Math.PI)) * 2.0) / 3.0;
  return ret;
}

function wgs84ToGcj02(lat: number, lng: number): { lat: number; lng: number } {
  if (!isInChina(lat, lng)) return { lat, lng };
  const a = 6378245.0;
  const ee = 0.00669342162296594323;
  let dLat = transformLat(lng - 105.0, lat - 35.0);
  let dLng = transformLng(lng - 105.0, lat - 35.0);
  const radLat = (lat / 180.0) * Math.PI;
  let magic = Math.sin(radLat);
  magic = 1 - ee * magic * magic;
  const sqrtMagic = Math.sqrt(magic);
  dLat = (dLat * 180.0) / (((a * (1 - ee)) / (magic * sqrtMagic)) * Math.PI);
  dLng = (dLng * 180.0) / ((a / sqrtMagic) * Math.cos(radLat) * Math.PI);
  return { lat: lat + dLat, lng: lng + dLng };
}

function lngToWorldX(lng: number, zoom: number): number {
  return ((lng + 180) / 360) * TILE_SIZE * Math.pow(2, zoom);
}

function latToWorldY(lat: number, zoom: number): number {
  const clampedLat = Math.max(-85.0511, Math.min(85.0511, lat));
  const rad = (clampedLat * Math.PI) / 180;
  const merc = Math.log(Math.tan(Math.PI / 4 + rad / 2));
  return ((1 - merc / Math.PI) / 2) * TILE_SIZE * Math.pow(2, zoom);
}

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const HEATMAP_STOPS: [number, number, number][] = [
  [59, 130, 246],  // 0.00 Blue (slow / climbing)
  [16, 185, 129],  // 0.33 Emerald (steady)
  [245, 158, 11],  // 0.66 Amber (brisk)
  [239, 68, 68],   // 1.00 Crimson Red (sprint / fast)
];

const HEATMAP_BUCKETS = 24;
const HEATMAP_PALETTE: string[] = Array.from({ length: HEATMAP_BUCKETS }, (_, i) => {
  const t = i / (HEATMAP_BUCKETS - 1);
  const scaled = t * (HEATMAP_STOPS.length - 1);
  const idx = Math.min(Math.floor(scaled), HEATMAP_STOPS.length - 2);
  const frac = scaled - idx;
  const [r1, g1, b1] = HEATMAP_STOPS[idx];
  const [r2, g2, b2] = HEATMAP_STOPS[idx + 1];
  const r = Math.round(r1 + (r2 - r1) * frac);
  const g = Math.round(g1 + (g2 - g1) * frac);
  const b = Math.round(b1 + (b2 - b1) * frac);
  return `rgb(${r},${g},${b})`;
});

function speedToBucket(speedMps: number, minMps: number, maxMps: number): number {
  const span = Math.max(maxMps - minMps, 1.5);
  const t = Math.max(0, Math.min(1, (speedMps - minMps) / span));
  return Math.min(HEATMAP_BUCKETS - 1, Math.max(0, Math.round(t * (HEATMAP_BUCKETS - 1))));
}

function getTileUrl(
  provider: TileProvider,
  z: number,
  x: number,
  y: number,
  isDark: boolean
): string {
  switch (provider) {
    case 'autonavi': {
      const sub = (Math.abs(x + y) % 4) + 1;
      return `https://webrd0${sub}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x=${x}&y=${y}&z=${z}`;
    }
    case 'autonavi_sat': {
      const sub = (Math.abs(x + y) % 4) + 1;
      return `https://webst0${sub}.is.autonavi.com/appmaptile?style=6&x=${x}&y=${y}&z=${z}`;
    }
    case 'arcgis_sat':
      return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
    case 'arcgis_topo':
      return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/${z}/${y}/${x}`;
    case 'arcgis_relief':
      return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Shaded_Relief/MapServer/tile/${z}/${y}/${x}`;
    case 'arcgis_gray_nolabels': {
      const layer = isDark ? 'Canvas/World_Dark_Gray_Base' : 'Canvas/World_Light_Gray_Base';
      return `https://server.arcgisonline.com/ArcGIS/rest/services/${layer}/MapServer/tile/${z}/${y}/${x}`;
    }
    case 'carto_nolabels': {
      const sub = ['a', 'b', 'c', 'd'][Math.abs(x + y) % 4];
      const style = isDark ? 'dark_nolabels' : 'light_nolabels';
      return `https://${sub}.basemaps.cartocdn.com/${style}/${z}/${x}/${y}.png`;
    }
    case 'osm':
      return `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
    case 'carto':
    default: {
      const sub = ['a', 'b', 'c', 'd'][Math.abs(x + y) % 4];
      const style = isDark ? 'dark_all' : 'rastertiles/voyager';
      return `https://${sub}.basemaps.cartocdn.com/${style}/${z}/${x}/${y}.png`;
    }
  }
}

function getLabelOverlayUrl(
  provider: TileProvider,
  z: number,
  x: number,
  y: number
): string | null {
  if (provider === 'autonavi_sat') {
    const sub = (Math.abs(x + y) % 4) + 1;
    return `https://webst0${sub}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x=${x}&y=${y}&z=${z}`;
  }
  if (provider === 'arcgis_sat') {
    const sub = ['a', 'b', 'c', 'd'][Math.abs(x + y) % 4];
    return `https://${sub}.basemaps.cartocdn.com/dark_only_labels/${z}/${x}/${y}.png`;
  }
  return null;
}

function useIsDarkMode(): boolean {
  const [isDark, setIsDark] = useState(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : false
  );

  useEffect(() => {
    const observer = new MutationObserver(() => {
      setIsDark(document.documentElement.classList.contains('dark'));
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });
    return () => observer.disconnect();
  }, []);

  return isDark;
}

function computeScaleBar(lat: number, zoom: number): { widthPx: number; label: string } {
  const metersPerPx = (156543.03392 * Math.cos((lat * Math.PI) / 180)) / Math.pow(2, zoom);
  const candidates = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000];
  let chosen = 500;
  for (const m of candidates) {
    const px = m / Math.max(0.01, metersPerPx);
    if (px >= 38 && px <= 92) {
      chosen = m;
      break;
    }
    if (px < 38) chosen = m;
  }
  const widthPx = Math.max(32, Math.min(96, Math.round(chosen / Math.max(0.01, metersPerPx))));
  const label = chosen >= 1000 ? `${chosen / 1000} km` : `${chosen} m`;
  return { widthPx, label };
}

export function InteractiveGpsMap({
  points,
  heightClass = 'h-60',
  emptyLabel = '无 GPS 轨迹',
  lang = 'zh',
  interactive = true,
  activeIndex: controlledIndex,
  onChangeActiveIndex,
  rideSummary,
  variant = 'default',
  showExtendedTelemetry = false,
}: InteractiveGpsMapProps) {
  // Keep original index in `points` so scrubbed index aligns cleanly with TelemetryCharts
  const geoEntries = useMemo(() => {
    const res: { point: GpsPoint; origIndex: number }[] = [];
    points.forEach((p, origIndex) => {
      if (
        !Number.isNaN(p.lat) &&
        !Number.isNaN(p.lng) &&
        (p.lat !== 0 || p.lng !== 0) &&
        Math.abs(p.lat) <= 90 &&
        Math.abs(p.lng) <= 180
      ) {
        res.push({ point: p, origIndex });
      }
    });
    return res;
  }, [points]);

  const gridPatternId = useId();
  const hasGeoRoute = geoEntries.length >= 2;
  const isDark = useIsDarkMode();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const layersMenuRef = useRef<HTMLDivElement | null>(null);
  const [layersExpanded, setLayersExpanded] = useState(false);
  const [size, setSize] = useState({ width: 520, height: 240 });

  useEffect(() => {
    if (!layersExpanded) return;
    const handleOutside = (e: PointerEvent) => {
      if (layersMenuRef.current && !layersMenuRef.current.contains(e.target as Node)) {
        setLayersExpanded(false);
      }
    };
    document.addEventListener('pointerdown', handleOutside, true);
    return () => document.removeEventListener('pointerdown', handleOutside, true);
  }, [layersExpanded]);
  const [zoom, setZoom] = useState(13);
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const [interactionMode, setInteractionMode] = useState<'scrub' | 'pan'>('scrub');
  const [layerMode, setLayerMode] = useState<MapLayerMode>(() => {
    try {
      const saved = localStorage.getItem('ridesync_map_layer_v2');
      if (saved === 'standard' || saved === 'satellite' || saved === 'terrain') return saved;
    } catch {
      // Ignore storage access errors
    }
    return 'terrain';
  });
  const [hidePlaces, setHidePlaces] = useState<boolean>(() => {
    try {
      return localStorage.getItem('ridesync_map_hide_places') === '1';
    } catch {
      return false;
    }
  });
  const [internalIndex, setInternalIndex] = useState<number>(() =>
    Math.max(0, points.length - 1)
  );
  useEffect(() => {
    setInternalIndex(Math.max(0, points.length - 1));
  }, [points.length]);
  const [providerStep, setProviderStep] = useState(0);
  const [failedTiles, setFailedTiles] = useState<Record<string, boolean>>({});
  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origPanX: number;
    origPanY: number;
  }>({ active: false, startX: 0, startY: 0, origPanX: 0, origPanY: 0 });

  const activeOrigIndex = controlledIndex ?? internalIndex;
  const setActiveOrigIndex = useCallback(
    (origIdx: number) => {
      if (onChangeActiveIndex) {
        onChangeActiveIndex(origIdx);
      } else {
        setInternalIndex(origIdx);
      }
    },
    [onChangeActiveIndex]
  );

  const [isPlaying, setIsPlaying] = useState(false);
  const playIdxRef = useRef(0);

  useEffect(() => {
    setIsPlaying(false);
  }, [geoEntries.length]);

  useEffect(() => {
    if (!isPlaying || geoEntries.length < 2) return;
    const total = geoEntries.length;
    const step = Math.max(1, Math.ceil(total / 160));
    const timer = window.setInterval(() => {
      const next = playIdxRef.current + step;
      if (next >= total - 1) {
        playIdxRef.current = total - 1;
        setActiveOrigIndex(geoEntries[total - 1].origIndex);
        setIsPlaying(false);
      } else {
        playIdxRef.current = next;
        setActiveOrigIndex(geoEntries[next].origIndex);
      }
    }, 45);
    return () => window.clearInterval(timer);
  }, [geoEntries, isPlaying, setActiveOrigIndex]);

  // Measure map viewport container whenever map canvas mounts
  useEffect(() => {
    if (!hasGeoRoute) return;
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      const w = Math.round(rect.width);
      const h = Math.round(rect.height);
      if (w > 0 && h > 0) {
        setSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [hasGeoRoute]);

  const routeInChina = useMemo(() => {
    if (geoEntries.length === 0) return true;
    const first = geoEntries[0].point;
    return isInChina(first.lat, first.lng);
  }, [geoEntries]);

  const providerChain: TileProvider[] = useMemo(() => {
    if (layerMode === 'satellite') {
      return routeInChina ? ['autonavi_sat', 'arcgis_sat'] : ['arcgis_sat', 'autonavi_sat'];
    }
    if (layerMode === 'terrain') {
      return hidePlaces
        ? ['arcgis_relief', 'carto_nolabels', 'arcgis_gray_nolabels']
        : ['arcgis_topo', 'osm', 'carto'];
    }
    if (hidePlaces) {
      return ['carto_nolabels', 'arcgis_gray_nolabels'];
    }
    return routeInChina
      ? ['autonavi', 'carto', 'osm']
      : ['carto', 'osm', 'autonavi'];
  }, [hidePlaces, layerMode, routeInChina]);

  const activeProvider =
    providerChain[Math.min(providerStep, providerChain.length - 1)];

  useEffect(() => {
    setProviderStep(0);
    setFailedTiles({});
  }, [hidePlaces, layerMode]);

  // Project geo points (converting WGS-84 -> GCJ-02 only when displaying AutoNavi tiles)
  const displayCoords = useMemo(() => {
    const useGcj = activeProvider === 'autonavi' || activeProvider === 'autonavi_sat';
    return geoEntries.map(({ point, origIndex }) => {
      const coord = useGcj
        ? wgs84ToGcj02(point.lat, point.lng)
        : { lat: point.lat, lng: point.lng };
      return { ...coord, point, origIndex };
    });
  }, [activeProvider, geoEntries]);

  // Bounding box & initial fit zoom
  const bounds = useMemo(() => {
    if (displayCoords.length === 0) return null;
    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLng = Infinity;
    let maxLng = -Infinity;
    for (const p of displayCoords) {
      if (p.lat < minLat) minLat = p.lat;
      if (p.lat > maxLat) maxLat = p.lat;
      if (p.lng < minLng) minLng = p.lng;
      if (p.lng > maxLng) maxLng = p.lng;
    }
    return {
      minLat,
      maxLat,
      minLng,
      maxLng,
      centerLat: (minLat + maxLat) / 2,
      centerLng: (minLng + maxLng) / 2,
    };
  }, [displayCoords]);

  const fitRouteToView = useCallback(() => {
    if (!bounds) return;
    const pad = 44;
    const availW = Math.max(size.width - pad * 2, 100);
    const availH = Math.max(size.height - pad * 2, 80);

    let bestZoom = 14;
    for (let z = 16; z >= 4; z--) {
      const x1 = lngToWorldX(bounds.minLng, z);
      const x2 = lngToWorldX(bounds.maxLng, z);
      const y1 = latToWorldY(bounds.maxLat, z);
      const y2 = latToWorldY(bounds.minLat, z);
      if (Math.abs(x2 - x1) <= availW && Math.abs(y2 - y1) <= availH) {
        bestZoom = z;
        break;
      }
    }
    setZoom(bestZoom);
    setPanOffset({ x: 0, y: 0 });
  }, [bounds, size.height, size.width]);

  const routeFitSignature = useMemo(() => {
    if (geoEntries.length === 0) return '';
    const first = geoEntries[0].point;
    const last = geoEntries[geoEntries.length - 1].point;
    return `${geoEntries.length}:${first.lat.toFixed(4)},${first.lng.toFixed(4)}:${last.lat.toFixed(4)},${last.lng.toFixed(4)}:${Math.round(size.width)}x${Math.round(size.height)}`;
  }, [geoEntries, size.height, size.width]);

  useEffect(() => {
    setFailedTiles({});
    fitRouteToView();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeFitSignature]);

  const centerWorld = useMemo(() => {
    if (!bounds) return { x: 0, y: 0 };
    return {
      x: lngToWorldX(bounds.centerLng, zoom) - panOffset.x,
      y: latToWorldY(bounds.centerLat, zoom) - panOffset.y,
    };
  }, [bounds, panOffset.x, panOffset.y, zoom]);

  const projectedPoints = useMemo(() => {
    const halfW = size.width / 2;
    const halfH = size.height / 2;
    return displayCoords.map((p) => {
      const wx = lngToWorldX(p.lng, zoom);
      const wy = latToWorldY(p.lat, zoom);
      return {
        x: wx - centerWorld.x + halfW,
        y: wy - centerWorld.y + halfH,
        origIndex: p.origIndex,
      };
    });
  }, [centerWorld.x, centerWorld.y, displayCoords, size.height, size.width, zoom]);

  const speedHeatmap = useMemo(() => {
    const n = geoEntries.length;
    if (n < 2) return null;

    const rawSpeeds: number[] = new Array(n).fill(0);
    let hasValidSpeed = false;

    for (let i = 0; i < n; i++) {
      const pt = geoEntries[i].point;
      if (pt.speed !== null && pt.speed !== undefined && !Number.isNaN(pt.speed) && pt.speed >= 0 && pt.speed < 45) {
        rawSpeeds[i] = pt.speed;
        if (pt.speed > 0.2) hasValidSpeed = true;
      } else if (i > 0) {
        const prev = geoEntries[i - 1].point;
        const dt = pt.timestamp && prev.timestamp ? (pt.timestamp - prev.timestamp) / 1000 : 0;
        if (dt > 0.2 && dt < 120) {
          const dist = haversineMeters(prev.lat, prev.lng, pt.lat, pt.lng);
          const derived = Math.min(35, Math.max(0, dist / dt));
          rawSpeeds[i] = derived;
          if (derived > 0.2) hasValidSpeed = true;
        } else {
          rawSpeeds[i] = rawSpeeds[i - 1];
        }
      }
    }

    if (!hasValidSpeed) return null;

    // 3-point moving average so heatmap colors flow smoothly without single-sample jitter
    const smoothed = rawSpeeds.map((v, i) => {
      const prev = rawSpeeds[Math.max(0, i - 1)];
      const next = rawSpeeds[Math.min(n - 1, i + 1)];
      return (prev + v + next) / 3;
    });

    const moving = smoothed.filter((s) => s > 0.3).sort((a, b) => a - b);
    const minMps =
      moving.length > 0 ? moving[Math.floor(moving.length * 0.05)] : 0;
    const rawMax =
      moving.length > 0 ? moving[Math.floor(moving.length * 0.95)] : 10;
    const maxMps = Math.max(rawMax, minMps + 1.5);

    return {
      smoothed,
      minMps,
      maxMps,
      minKmh: Math.round(minMps * 3.6),
      maxKmh: Math.round(maxMps * 3.6),
    };
  }, [geoEntries]);

  // Compute visible map tiles
  const visibleTiles = useMemo(() => {
    if (!bounds) return [];
    const maxTileIdx = Math.pow(2, zoom) - 1;
    const leftWorld = centerWorld.x - size.width / 2;
    const topWorld = centerWorld.y - size.height / 2;
    const rightWorld = leftWorld + size.width;
    const bottomWorld = topWorld + size.height;

    const minTx = Math.floor(leftWorld / TILE_SIZE);
    const maxTx = Math.floor(rightWorld / TILE_SIZE);
    const minTy = Math.max(0, Math.floor(topWorld / TILE_SIZE));
    const maxTy = Math.min(maxTileIdx, Math.floor(bottomWorld / TILE_SIZE));

    const tiles: {
      key: string;
      url: string;
      overlayUrl: string | null;
      left: number;
      top: number;
    }[] = [];

    const tileCount = Math.pow(2, zoom);

    for (let ty = minTy; ty <= maxTy; ty++) {
      for (let tx = minTx; tx <= maxTx; tx++) {
        const wrappedTx = ((tx % tileCount) + tileCount) % tileCount;
        const key = `${activeProvider}-${isDark ? 'd' : 'l'}-${zoom}-${wrappedTx}-${ty}`;
        tiles.push({
          key,
          url: getTileUrl(activeProvider, zoom, wrappedTx, ty, isDark),
          overlayUrl: hidePlaces ? null : getLabelOverlayUrl(activeProvider, zoom, wrappedTx, ty),
          left: tx * TILE_SIZE - leftWorld,
          top: ty * TILE_SIZE - topWorld,
        });
      }
    }
    return tiles;
  }, [activeProvider, bounds, centerWorld.x, centerWorld.y, hidePlaces, isDark, size.height, size.width, zoom]);

  // Auto-fallback to next tile provider if visible tiles fail on current provider
  useEffect(() => {
    if (visibleTiles.length === 0) return;
    const failedOnCurrent = visibleTiles.filter((t) => failedTiles[t.key]).length;
    if (
      failedOnCurrent >= Math.max(2, Math.ceil(visibleTiles.length * 0.6)) &&
      providerStep < providerChain.length - 1
    ) {
      setProviderStep((s) => s + 1);
    }
  }, [failedTiles, providerChain.length, providerStep, visibleTiles]);

  const scrubToScreenPoint = useCallback(
    (clientX: number, clientY: number) => {
      const el = containerRef.current;
      if (!el || projectedPoints.length === 0) return;
      const rect = el.getBoundingClientRect();
      const px = clientX - rect.left;
      const py = clientY - rect.top;

      let bestOrigIdx = projectedPoints[0].origIndex;
      let bestDist = Infinity;
      for (let i = 0; i < projectedPoints.length; i++) {
        const dx = projectedPoints[i].x - px;
        const dy = projectedPoints[i].y - py;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestDist) {
          bestDist = d2;
          bestOrigIdx = projectedPoints[i].origIndex;
        }
      }
      setActiveOrigIndex(bestOrigIdx);
    },
    [projectedPoints, setActiveOrigIndex]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!interactive) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture errors
    }
    if (interactionMode === 'scrub') {
      dragRef.current.active = true;
      scrubToScreenPoint(e.clientX, e.clientY);
    } else {
      dragRef.current = {
        active: true,
        startX: e.clientX,
        startY: e.clientY,
        origPanX: panOffset.x,
        origPanY: panOffset.y,
      };
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!interactive || !dragRef.current.active) return;
    if (interactionMode === 'scrub') {
      scrubToScreenPoint(e.clientX, e.clientY);
    } else {
      const dx = e.clientX - dragRef.current.startX;
      const dy = e.clientY - dragRef.current.startY;
      setPanOffset({
        x: dragRef.current.origPanX + dx,
        y: dragRef.current.origPanY + dy,
      });
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    dragRef.current.active = false;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore pointer capture release errors
    }
  };

  const pathData = useMemo(
    () =>
      projectedPoints
        .map((c, idx) => `${idx === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
        .join(' '),
    [projectedPoints]
  );

  // Build bucketed speed heatmap SVG segments (memoized so scrubbing stays 60fps)
  const heatmapSegments = useMemo(() => {
    const segments: { d: string; color: string }[] = [];
    if (!speedHeatmap || projectedPoints.length < 2) return segments;

    const total = projectedPoints.length;
    const step = total > 900 ? Math.ceil(total / 900) : 1;
    let currentBucket = -1;
    let currentPathParts: string[] = [];

    const flushSegment = () => {
      if (currentBucket >= 0 && currentPathParts.length > 1) {
        segments.push({
          d: currentPathParts.join(' '),
          color: HEATMAP_PALETTE[currentBucket],
        });
      }
      currentPathParts = [];
    };

    let prevIdx = 0;
    for (let i = step; i < total; i += step) {
      const currIdx = i;
      const segSpeed = (speedHeatmap.smoothed[prevIdx] + speedHeatmap.smoothed[currIdx]) / 2;
      const bucket = speedToBucket(segSpeed, speedHeatmap.minMps, speedHeatmap.maxMps);

      if (bucket !== currentBucket) {
        flushSegment();
        currentBucket = bucket;
        currentPathParts = [
          `M${projectedPoints[prevIdx].x.toFixed(1)},${projectedPoints[prevIdx].y.toFixed(1)}`,
          `L${projectedPoints[currIdx].x.toFixed(1)},${projectedPoints[currIdx].y.toFixed(1)}`,
        ];
      } else {
        currentPathParts.push(
          `L${projectedPoints[currIdx].x.toFixed(1)},${projectedPoints[currIdx].y.toFixed(1)}`
        );
      }
      prevIdx = currIdx;
    }

    if (prevIdx < total - 1) {
      const lastIdx = total - 1;
      const segSpeed = (speedHeatmap.smoothed[prevIdx] + speedHeatmap.smoothed[lastIdx]) / 2;
      const bucket = speedToBucket(segSpeed, speedHeatmap.minMps, speedHeatmap.maxMps);
      if (bucket !== currentBucket) {
        flushSegment();
        currentBucket = bucket;
        currentPathParts = [
          `M${projectedPoints[prevIdx].x.toFixed(1)},${projectedPoints[prevIdx].y.toFixed(1)}`,
          `L${projectedPoints[lastIdx].x.toFixed(1)},${projectedPoints[lastIdx].y.toFixed(1)}`,
        ];
      } else {
        currentPathParts.push(
          `L${projectedPoints[lastIdx].x.toFixed(1)},${projectedPoints[lastIdx].y.toFixed(1)}`
        );
      }
    }
    flushSegment();
    return segments;
  }, [projectedPoints, speedHeatmap]);

  if (!hasGeoRoute) {
    return (
      <div
        className={`${heightClass} w-full ${
          variant === 'showcase'
            ? 'border-t border-slate-100 dark:border-slate-800/80'
            : 'rounded-2xl border border-slate-200 dark:border-slate-800'
        } bg-slate-100/70 dark:bg-slate-900/60 flex flex-col items-center justify-center px-4 text-center gap-1.5`}
      >
        <AppIcon name="map" className="text-[24px] text-slate-400 dark:text-slate-500" />
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
          {emptyLabel}
        </p>
      </div>
    );
  }

  // Find closest geo entry matching activeOrigIndex
  let activeGeoIdx = 0;
  let minIdxDiff = Infinity;
  for (let i = 0; i < geoEntries.length; i++) {
    const d = Math.abs(geoEntries[i].origIndex - activeOrigIndex);
    if (d < minIdxDiff) {
      minIdxDiff = d;
      activeGeoIdx = i;
    }
  }

  const activeGeo = geoEntries[activeGeoIdx].point;
  const activeProj = projectedPoints[activeGeoIdx];
  const firstTs = geoEntries[0].point.timestamp;
  const elapsedSec =
    firstTs && activeGeo.timestamp ? Math.max(0, (activeGeo.timestamp - firstTs) / 1000) : null;

  const activeCursorColor = speedHeatmap
    ? HEATMAP_PALETTE[
        speedToBucket(
          speedHeatmap.smoothed[activeGeoIdx] ?? 0,
          speedHeatmap.minMps,
          speedHeatmap.maxMps
        )
      ]
    : 'var(--accent)';

  const startProj = projectedPoints[0];
  const endProj = projectedPoints[projectedPoints.length - 1];
  const isShowcase = variant === 'showcase';
  const scaleBar = computeScaleBar(bounds?.centerLat ?? 30, zoom);
  const progressPct =
    geoEntries.length > 1
      ? Math.round((activeGeoIdx / (geoEntries.length - 1)) * 100)
      : 100;

  const handleTogglePlay = () => {
    if (geoEntries.length < 2) return;
    if (isPlaying) {
      setIsPlaying(false);
      return;
    }
    const startIdx = activeGeoIdx >= geoEntries.length - 1 ? 0 : activeGeoIdx;
    playIdxRef.current = startIdx;
    setActiveOrigIndex(geoEntries[startIdx].origIndex);
    setIsPlaying(true);
  };

  return (
    <div className={isShowcase ? '' : 'space-y-3'}>
      {/* Interactive Map Canvas */}
      <div
        ref={containerRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`${heightClass} w-full ${
          isShowcase
            ? 'rounded-none border-y border-slate-100 dark:border-slate-800/80'
            : 'rounded-2xl border border-slate-200 dark:border-slate-800'
        } bg-slate-100 dark:bg-[#0D1117] overflow-hidden relative select-none touch-none ${
          interactive
            ? interactionMode === 'pan'
              ? 'cursor-grab active:cursor-grabbing'
              : 'cursor-crosshair'
            : ''
        }`}
      >
        {/* Subtle Cartographic Grid Backdrop (visible if offline or while tiles load) */}
        <svg
          width="100%"
          height="100%"
          className="absolute inset-0 pointer-events-none opacity-45 dark:opacity-25"
        >
          <defs>
            <pattern id={gridPatternId} width="32" height="32" patternUnits="userSpaceOnUse">
              <path
                d="M 32 0 L 0 0 0 32"
                fill="none"
                stroke={isDark ? '#334155' : '#CBD5E1'}
                strokeWidth="0.7"
              />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill={`url(#${gridPatternId})`} />
        </svg>

        {/* Map Tiles Layer */}
        <div
          className={`absolute inset-0 pointer-events-none ${
            activeProvider === 'autonavi' && isDark
              ? 'invert hue-rotate-180 brightness-[0.86] contrast-[0.95]'
              : (activeProvider === 'arcgis_topo' || activeProvider === 'arcgis_relief') && isDark
              ? 'brightness-[0.82] contrast-[1.06]'
              : ''
          }`}
        >
          {visibleTiles.map((tile) =>
            failedTiles[tile.key] ? null : (
              <img
                key={tile.key}
                src={tile.url}
                alt=""
                referrerPolicy="no-referrer"
                onError={() =>
                  setFailedTiles((prev) => ({ ...prev, [tile.key]: true }))
                }
                style={{
                  position: 'absolute',
                  left: `${tile.left}px`,
                  top: `${tile.top}px`,
                  width: `${TILE_SIZE}px`,
                  height: `${TILE_SIZE}px`,
                }}
                className="max-w-none opacity-95"
              />
            )
          )}
          {!hidePlaces &&
            visibleTiles.map((tile) =>
              !tile.overlayUrl || failedTiles[`ov-${tile.key}`] ? null : (
                <img
                  key={`ov-${tile.key}`}
                  src={tile.overlayUrl}
                  alt=""
                  referrerPolicy="no-referrer"
                  onError={() =>
                    setFailedTiles((prev) => ({ ...prev, [`ov-${tile.key}`]: true }))
                  }
                  style={{
                    position: 'absolute',
                    left: `${tile.left}px`,
                    top: `${tile.top}px`,
                    width: `${TILE_SIZE}px`,
                    height: `${TILE_SIZE}px`,
                  }}
                  className="max-w-none opacity-95"
                />
              )
            )}
        </div>

        {/* SVG Route Speed Heatmap & Rider Cursor Overlay */}
        <svg
          width={size.width}
          height={size.height}
          viewBox={`0 0 ${size.width} ${size.height}`}
          className="absolute inset-0 pointer-events-none"
          role="img"
          aria-label="GPS Map"
        >
          <path
            d={pathData}
            fill="none"
            stroke={isDark ? '#0B0D10' : '#FFFFFF'}
            strokeOpacity="0.9"
            strokeWidth="6.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {heatmapSegments.length > 0 ? (
            heatmapSegments.map((seg, idx) => (
              <path
                key={idx}
                d={seg.d}
                fill="none"
                stroke={seg.color}
                strokeWidth="3.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))
          ) : (
            <path
              d={pathData}
              fill="none"
              stroke="var(--accent)"
              strokeWidth="3.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          <circle
            cx={startProj.x}
            cy={startProj.y}
            r="4.5"
            className="fill-emerald-500 stroke-white dark:stroke-[#0D1117]"
            strokeWidth="1.5"
          />
          <circle
            cx={endProj.x}
            cy={endProj.y}
            r="4.5"
            className="fill-slate-900 dark:fill-white stroke-[var(--accent)]"
            strokeWidth="2"
          />

          {interactive && activeProj && (
            <g>
              <circle
                cx={activeProj.x}
                cy={activeProj.y}
                r={isShowcase ? '14' : '11'}
                fill={isShowcase ? '#2563EB' : activeCursorColor}
                fillOpacity="0.2"
              />
              <circle
                cx={activeProj.x}
                cy={activeProj.y}
                r={isShowcase ? '6' : '5.5'}
                fill={isShowcase ? '#2563EB' : activeCursorColor}
                stroke="#FFFFFF"
                strokeWidth="2.2"
              />
            </g>
          )}
        </svg>

        {/* Map Controls */}
        {interactive && isShowcase && (
          <>
            {/* Top-Left Collapsible Layers Button */}
            <div
              ref={layersMenuRef}
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute top-3 left-3 flex items-center gap-0.5 p-1 rounded-2xl bg-white/95 dark:bg-[#14181F]/92 backdrop-blur-md border border-black/[0.05] dark:border-slate-700/80 shadow-[0_4px_14px_rgba(15,23,42,0.1)]"
            >
              {!layersExpanded ? (
                <button
                  type="button"
                  aria-label={lang === 'zh' ? '地图图层与地点选项' : 'Map layers and places'}
                  title={lang === 'zh' ? '地图图层与地点选项' : 'Map layers and places'}
                  aria-expanded={false}
                  onClick={() => setLayersExpanded(true)}
                  className="relative w-8 h-8 rounded-xl inline-flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <Layers className="w-[17px] h-[17px]" strokeWidth={2} />
                  {hidePlaces && (
                    <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-[var(--accent)]" />
                  )}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    aria-label={lang === 'zh' ? '地形地图' : 'Terrain map'}
                    title={lang === 'zh' ? '地形地图' : 'Terrain map'}
                    aria-pressed={layerMode === 'terrain'}
                    onClick={() => {
                      setLayerMode('terrain');
                      try {
                        localStorage.setItem('ridesync_map_layer_v2', 'terrain');
                      } catch {
                        // Ignore storage error
                      }
                    }}
                    className={`w-8 h-8 rounded-xl inline-flex items-center justify-center transition-colors cursor-pointer ${
                      layerMode === 'terrain'
                        ? 'bg-[var(--accent)] text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Mountain className="w-[16px] h-[16px]" strokeWidth={2} />
                  </button>
                  <button
                    type="button"
                    aria-label={lang === 'zh' ? '标准地图' : 'Standard map'}
                    title={lang === 'zh' ? '标准地图' : 'Standard map'}
                    aria-pressed={layerMode === 'standard'}
                    onClick={() => {
                      setLayerMode('standard');
                      try {
                        localStorage.setItem('ridesync_map_layer_v2', 'standard');
                      } catch {
                        // Ignore storage error
                      }
                    }}
                    className={`w-8 h-8 rounded-xl inline-flex items-center justify-center transition-colors cursor-pointer ${
                      layerMode === 'standard'
                        ? 'bg-[var(--accent)] text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <MapIcon className="w-[16px] h-[16px]" strokeWidth={2} />
                  </button>
                  <button
                    type="button"
                    aria-label={lang === 'zh' ? '卫星地图' : 'Satellite map'}
                    title={lang === 'zh' ? '卫星地图' : 'Satellite map'}
                    aria-pressed={layerMode === 'satellite'}
                    onClick={() => {
                      setLayerMode('satellite');
                      try {
                        localStorage.setItem('ridesync_map_layer_v2', 'satellite');
                      } catch {
                        // Ignore storage error
                      }
                    }}
                    className={`w-8 h-8 rounded-xl inline-flex items-center justify-center transition-colors cursor-pointer ${
                      layerMode === 'satellite'
                        ? 'bg-[var(--accent)] text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Satellite className="w-[16px] h-[16px]" strokeWidth={2} />
                  </button>

                  <span
                    className="w-px h-4 bg-slate-200 dark:bg-slate-700/80 mx-0.5"
                    aria-hidden="true"
                  />

                  <button
                    type="button"
                    aria-label={
                      lang === 'zh'
                        ? hidePlaces
                          ? '显示地图地点'
                          : '隐藏地图地点'
                        : hidePlaces
                        ? 'Show map places'
                        : 'Hide map places'
                    }
                    title={
                      lang === 'zh'
                        ? hidePlaces
                          ? '显示地图地点'
                          : '隐藏地图地点'
                        : hidePlaces
                        ? 'Show map places'
                        : 'Hide map places'
                    }
                    aria-pressed={hidePlaces}
                    onClick={() => {
                      const next = !hidePlaces;
                      setHidePlaces(next);
                      try {
                        localStorage.setItem('ridesync_map_hide_places', next ? '1' : '0');
                      } catch {
                        // Ignore storage error
                      }
                    }}
                    className={`w-8 h-8 rounded-xl inline-flex items-center justify-center transition-colors cursor-pointer ${
                      hidePlaces
                        ? 'bg-[var(--accent)] text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <MapPinOff className="w-[16px] h-[16px]" strokeWidth={2} />
                  </button>
                </>
              )}
            </div>

            {/* Top-Right Scrub/Pan Toggle + Grouped +/- Zoom Capsule */}
            <div className="absolute top-3 right-3 flex flex-col gap-2">
              <button
                type="button"
                aria-label={
                  interactionMode === 'scrub'
                    ? lang === 'zh'
                      ? '切换为平移地图'
                      : 'Switch to pan map'
                    : lang === 'zh'
                    ? '切换为拖动看轨迹'
                    : 'Switch to scrub route'
                }
                title={
                  interactionMode === 'scrub'
                    ? lang === 'zh'
                      ? '当前：拖动看轨迹（点击切换平移地图）'
                      : 'Scrubbing route (click to pan map)'
                    : lang === 'zh'
                    ? '当前：平移地图（点击切换看轨迹）'
                    : 'Panning map (click to scrub route)'
                }
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() =>
                  setInteractionMode((m) => (m === 'scrub' ? 'pan' : 'scrub'))
                }
                className={`w-10 h-10 rounded-2xl backdrop-blur-md border border-black/[0.05] dark:border-slate-700/80 shadow-[0_4px_14px_rgba(15,23,42,0.1)] flex items-center justify-center transition-colors cursor-pointer ${
                  interactionMode === 'pan'
                    ? 'bg-[var(--accent)] text-white'
                    : 'bg-white/95 dark:bg-[#14181F]/92 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800'
                }`}
              >
                {interactionMode === 'pan' ? (
                  <Move className="w-[17px] h-[17px]" strokeWidth={2} />
                ) : (
                  <Navigation className="w-[17px] h-[17px]" strokeWidth={2} />
                )}
              </button>

              <div className="rounded-2xl bg-white/95 dark:bg-[#14181F]/92 backdrop-blur-md border border-black/[0.05] dark:border-slate-700/80 shadow-[0_4px_14px_rgba(15,23,42,0.1)] divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden flex flex-col">
                <button
                  type="button"
                  aria-label="Zoom in"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => setZoom((z) => Math.min(18, z + 1))}
                  className="w-10 h-9 text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  <Plus className="w-4 h-4" strokeWidth={2} />
                </button>
                <button
                  type="button"
                  aria-label="Zoom out"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => setZoom((z) => Math.max(4, z - 1))}
                  className="w-10 h-9 text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  <Minus className="w-4 h-4" strokeWidth={2} />
                </button>
              </div>
            </div>

            {/* Middle-Left Vertical Speed Heatmap Legend */}
            {speedHeatmap && (
              <div className="pointer-events-none absolute top-1/2 -translate-y-1/2 left-3 px-1.5 py-1.5 rounded-xl bg-white/88 dark:bg-[#0D1117]/88 backdrop-blur-md border border-black/[0.05] dark:border-slate-700/70 flex flex-col items-center gap-1 text-[10px] leading-none tabular-nums text-slate-600 dark:text-slate-300 shadow-xs">
                <span className="font-medium">{speedHeatmap.maxKmh}</span>
                <span className="w-1.5 h-11 rounded-full bg-[linear-gradient(180deg,#EF4444_0%,#F59E0B_33%,#10B981_66%,#3B82F6_100%)]" />
                <span className="font-medium">{speedHeatmap.minKmh}</span>
                <span className="text-[8.5px] text-slate-400 dark:text-slate-500">km/h</span>
              </div>
            )}

            {/* Bottom-Left Dynamic Cartographic Scale Bar */}
            <div className="pointer-events-none absolute bottom-7 left-3 flex flex-col items-start gap-0.5">
              <span className="text-[11px] font-semibold tabular-nums text-slate-800 dark:text-slate-200 drop-shadow-[0_1px_2px_rgba(255,255,255,0.9)] dark:drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
                {scaleBar.label}
              </span>
              <span
                className="block h-1.5 border-l-2 border-b-2 border-r-2 border-slate-800 dark:border-slate-200"
                style={{ width: `${scaleBar.widthPx}px` }}
              />
            </div>

            {/* Bottom-Right Recenter / Fit Route Button */}
            <button
              type="button"
              aria-label="Fit route"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={fitRouteToView}
              className="absolute bottom-7 right-3 w-10 h-10 rounded-2xl bg-white/95 dark:bg-[#14181F]/92 backdrop-blur-md border border-black/[0.05] dark:border-slate-700/80 text-slate-700 dark:text-slate-200 flex items-center justify-center shadow-[0_4px_14px_rgba(15,23,42,0.1)] cursor-pointer hover:bg-white dark:hover:bg-slate-800 transition-colors"
            >
              <LocateFixed className="w-[18px] h-[18px]" strokeWidth={2} />
            </button>
          </>
        )}

        {interactive && !isShowcase && (
          <>
            <div className="absolute top-2.5 left-2.5 flex items-center gap-0.5 p-1 rounded-xl bg-white/92 dark:bg-[#14181F]/92 backdrop-blur-md border border-slate-200 dark:border-slate-700/80 shadow-sm">
              <button
                type="button"
                aria-label={lang === 'zh' ? '拖动查看轨迹' : 'Scrub route'}
                title={lang === 'zh' ? '拖动查看轨迹' : 'Scrub route'}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => setInteractionMode('scrub')}
                className={`w-8 h-8 rounded-lg inline-flex items-center justify-center transition-colors cursor-pointer ${
                  interactionMode === 'scrub'
                    ? 'bg-[var(--accent)] text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Route className="w-[17px] h-[17px]" strokeWidth={2} />
              </button>
              <button
                type="button"
                aria-label={lang === 'zh' ? '平移地图' : 'Pan map'}
                title={lang === 'zh' ? '平移地图' : 'Pan map'}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => setInteractionMode('pan')}
                className={`w-8 h-8 rounded-lg inline-flex items-center justify-center transition-colors cursor-pointer ${
                  interactionMode === 'pan'
                    ? 'bg-[var(--accent)] text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Move className="w-[17px] h-[17px]" strokeWidth={2} />
              </button>
            </div>

            <div className="absolute top-2.5 right-2.5 flex flex-col gap-1">
              <button
                type="button"
                aria-label="Zoom in"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => setZoom((z) => Math.min(18, z + 1))}
                className="w-8 h-8 rounded-lg bg-white/92 dark:bg-[#14181F]/92 backdrop-blur-md border border-slate-200 dark:border-slate-700/80 text-slate-700 dark:text-slate-200 flex items-center justify-center shadow-sm cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Plus className="w-4 h-4" strokeWidth={2} />
              </button>
              <button
                type="button"
                aria-label="Zoom out"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => setZoom((z) => Math.max(4, z - 1))}
                className="w-8 h-8 rounded-lg bg-white/92 dark:bg-[#14181F]/92 backdrop-blur-md border border-slate-200 dark:border-slate-700/80 text-slate-700 dark:text-slate-200 flex items-center justify-center shadow-sm cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Minus className="w-4 h-4" strokeWidth={2} />
              </button>
              <button
                type="button"
                aria-label="Fit route"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={fitRouteToView}
                className="w-8 h-8 rounded-lg bg-white/92 dark:bg-[#14181F]/92 backdrop-blur-md border border-slate-200 dark:border-slate-700/80 text-slate-700 dark:text-slate-200 flex items-center justify-center shadow-sm cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <LocateFixed className="w-4 h-4" strokeWidth={2} />
              </button>
            </div>

            {/* Middle-Left Vertical Speed Heatmap Legend */}
            {speedHeatmap && (
              <div className="pointer-events-none absolute top-1/2 -translate-y-1/2 left-2.5 px-1.5 py-1.5 rounded-lg bg-white/88 dark:bg-[#0D1117]/88 backdrop-blur-md border border-slate-200/70 dark:border-slate-700/70 flex flex-col items-center gap-1 text-[10px] leading-none tabular-nums text-slate-600 dark:text-slate-300 shadow-xs">
                <span className="font-medium">{speedHeatmap.maxKmh}</span>
                <span className="w-1.5 h-12 rounded-full bg-[linear-gradient(180deg,#EF4444_0%,#F59E0B_33%,#10B981_66%,#3B82F6_100%)]" />
                <span className="font-medium">{speedHeatmap.minKmh}</span>
                <span className="text-[8.5px] text-slate-400 dark:text-slate-500">km/h</span>
              </div>
            )}

            {/* Bottom-Left Subtle Coordinate Watermark (hidden when hidePlaces is enabled) */}
            {!hidePlaces && (
              <div className="pointer-events-none absolute bottom-2 left-2.5 px-2 py-0.5 rounded-md bg-white/80 dark:bg-[#0D1117]/80 text-[10px] tabular-nums text-slate-500 dark:text-slate-400">
                {activeGeo.lat.toFixed(4)}, {activeGeo.lng.toFixed(4)}
              </div>
            )}

            {/* Bottom-Right Collapsible Map Layer Switcher & Hide Places Toggle */}
            <div
              ref={layersMenuRef}
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute bottom-2.5 right-2.5 flex items-center gap-0.5 p-1 rounded-xl bg-white/92 dark:bg-[#14181F]/92 backdrop-blur-md border border-slate-200 dark:border-slate-700/80 shadow-sm"
            >
              {!layersExpanded ? (
                <button
                  type="button"
                  aria-label={lang === 'zh' ? '地图图层与地点选项' : 'Map layers and places'}
                  title={lang === 'zh' ? '地图图层与地点选项' : 'Map layers and places'}
                  aria-expanded={false}
                  onClick={() => setLayersExpanded(true)}
                  className="relative w-8 h-8 rounded-lg inline-flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <Layers className="w-[16px] h-[16px]" strokeWidth={2} />
                  {hidePlaces && (
                    <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-[var(--accent)]" />
                  )}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    aria-label={lang === 'zh' ? '地形地图' : 'Terrain map'}
                    title={lang === 'zh' ? '地形地图' : 'Terrain map'}
                    aria-pressed={layerMode === 'terrain'}
                    onClick={() => {
                      setLayerMode('terrain');
                      try {
                        localStorage.setItem('ridesync_map_layer_v2', 'terrain');
                      } catch {
                        // Ignore storage error
                      }
                    }}
                    className={`w-8 h-8 rounded-lg inline-flex items-center justify-center transition-colors cursor-pointer ${
                      layerMode === 'terrain'
                        ? 'bg-[var(--accent)] text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Mountain className="w-[16px] h-[16px]" strokeWidth={2} />
                  </button>
                  <button
                    type="button"
                    aria-label={lang === 'zh' ? '标准地图' : 'Standard map'}
                    title={lang === 'zh' ? '标准地图' : 'Standard map'}
                    aria-pressed={layerMode === 'standard'}
                    onClick={() => {
                      setLayerMode('standard');
                      try {
                        localStorage.setItem('ridesync_map_layer_v2', 'standard');
                      } catch {
                        // Ignore storage error
                      }
                    }}
                    className={`w-8 h-8 rounded-lg inline-flex items-center justify-center transition-colors cursor-pointer ${
                      layerMode === 'standard'
                        ? 'bg-[var(--accent)] text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <MapIcon className="w-[16px] h-[16px]" strokeWidth={2} />
                  </button>
                  <button
                    type="button"
                    aria-label={lang === 'zh' ? '卫星地图' : 'Satellite map'}
                    title={lang === 'zh' ? '卫星地图' : 'Satellite map'}
                    aria-pressed={layerMode === 'satellite'}
                    onClick={() => {
                      setLayerMode('satellite');
                      try {
                        localStorage.setItem('ridesync_map_layer_v2', 'satellite');
                      } catch {
                        // Ignore storage error
                      }
                    }}
                    className={`w-8 h-8 rounded-lg inline-flex items-center justify-center transition-colors cursor-pointer ${
                      layerMode === 'satellite'
                        ? 'bg-[var(--accent)] text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Satellite className="w-[16px] h-[16px]" strokeWidth={2} />
                  </button>

                  <span
                    className="w-px h-4 bg-slate-200 dark:bg-slate-700/80 mx-0.5"
                    aria-hidden="true"
                  />

                  <button
                    type="button"
                    aria-label={
                      lang === 'zh'
                        ? hidePlaces
                          ? '显示地图地点'
                          : '隐藏地图地点'
                        : hidePlaces
                        ? 'Show map places'
                        : 'Hide map places'
                    }
                    title={
                      lang === 'zh'
                        ? hidePlaces
                          ? '显示地图地点'
                          : '隐藏地图地点'
                        : hidePlaces
                        ? 'Show map places'
                        : 'Hide map places'
                    }
                    aria-pressed={hidePlaces}
                    onClick={() => {
                      const next = !hidePlaces;
                      setHidePlaces(next);
                      try {
                        localStorage.setItem('ridesync_map_hide_places', next ? '1' : '0');
                      } catch {
                        // Ignore storage error
                      }
                    }}
                    className={`w-8 h-8 rounded-lg inline-flex items-center justify-center transition-colors cursor-pointer ${
                      hidePlaces
                        ? 'bg-[var(--accent)] text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <MapPinOff className="w-[16px] h-[16px]" strokeWidth={2} />
                  </button>
                </>
              )}
            </div>
          </>
        )}
      </div>

      {/* Synchronized Scrubber & Telemetry Drawer */}
      {interactive && isShowcase && (
        <div className="-mt-4 relative z-20 rounded-t-[24px] rounded-b-[26px] bg-[#FFFFFF] dark:bg-[#14181F] pt-2.5 pb-5 px-4 sm:px-5 shadow-[0_-8px_24px_rgba(15,23,42,0.06)] dark:shadow-[0_-8px_24px_rgba(0,0,0,0.35)]">
          {/* Top Centered Sheet Grab Handle */}
          <div className="w-9 h-1 rounded-full bg-slate-200 dark:bg-slate-700 mx-auto mb-3.5" />

          {/* Playback + Progress Slider + Percentage */}
          <div className="flex items-center gap-3 pb-4 border-b border-slate-100 dark:border-slate-800/80">
            <button
              type="button"
              onClick={handleTogglePlay}
              aria-label={isPlaying ? (lang === 'zh' ? '暂停回放' : 'Pause') : (lang === 'zh' ? '回放轨迹' : 'Play route')}
              className="w-9 h-9 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white shadow-[0_4px_12px_rgb(var(--accent-rgb)/0.3)] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            >
              {isPlaying ? (
                <Pause className="w-4 h-4 fill-current" />
              ) : (
                <Play className="w-4 h-4 fill-current ml-0.5" />
              )}
            </button>

            <div className="relative flex-1 h-7 flex items-center">
              <div className="w-full h-2 rounded-full bg-slate-200/85 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-[var(--accent)] rounded-full"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-4 h-4 rounded-full bg-white dark:bg-[#14181F] border-[2.5px] border-[var(--accent)] shadow-sm"
                style={{ left: `${progressPct}%` }}
              />
              <input
                type="range"
                min={0}
                max={geoEntries.length - 1}
                value={activeGeoIdx}
                onChange={(e) => {
                  setIsPlaying(false);
                  const idx = Number(e.target.value);
                  playIdxRef.current = idx;
                  const target = geoEntries[idx];
                  if (target) setActiveOrigIndex(target.origIndex);
                }}
                aria-label={lang === 'zh' ? '拖动查看轨迹详情' : 'Scrub route telemetry'}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              />
            </div>

            <span className="text-sm font-bold text-[var(--accent)] tabular-nums w-11 text-right shrink-0">
              {progressPct}%
            </span>
          </div>

          {/* 4x2 Centered Telemetry Grid with Hairline Dividers */}
          {(() => {
            const isAtEnd =
              geoEntries.length > 1 &&
              activeGeoIdx === geoEntries.length - 1 &&
              Boolean(rideSummary);

            const splitNumUnit = (formatted: string, isTime = false) => {
              if (formatted === '—') return { num: '—', unit: '', isEmpty: true };
              if (isTime) return { num: formatted, unit: '', isEmpty: false };
              const idx = formatted.lastIndexOf(' ');
              if (idx > 0) {
                return {
                  num: formatted.slice(0, idx),
                  unit: formatted.slice(idx + 1),
                  isEmpty: false,
                };
              }
              return { num: formatted, unit: '', isEmpty: false };
            };

            const speedCell = splitNumUnit(
              formatSpeedKmh(isAtEnd ? rideSummary?.avgSpeedMps ?? activeGeo.speed : activeGeo.speed)
            );
            const distCell = splitNumUnit(
              formatDistanceKm(isAtEnd ? rideSummary?.distanceMeters ?? activeGeo.distance : activeGeo.distance)
            );
            const formatClockDurationCell = (secVal: number | null | undefined) => {
              if (secVal === null || secVal === undefined || Number.isNaN(secVal)) {
                return { num: '—', unit: '', isEmpty: true };
              }
              const totalSec = Math.max(0, Math.round(secVal));
              if (totalSec >= 3600) {
                const h = Math.floor(totalSec / 3600);
                const m = Math.floor((totalSec % 3600) / 60);
                return { num: `${h}:${String(m).padStart(2, '0')}`, unit: 'h:m', isEmpty: false };
              }
              const m = Math.floor(totalSec / 60);
              const s = totalSec % 60;
              return { num: `${m}:${String(s).padStart(2, '0')}`, unit: 'm:s', isEmpty: false };
            };

            const timeSec = isAtEnd ? rideSummary?.movingTimeSeconds ?? elapsedSec : elapsedSec;
            const timeCell = formatClockDurationCell(timeSec);

            const ascentCell = splitNumUnit(
              formatElevation(
                isAtEnd &&
                  rideSummary?.totalAscentMeters !== null &&
                  rideSummary?.totalAscentMeters !== undefined
                  ? rideSummary.totalAscentMeters
                  : activeGeo.altitude
              )
            );
            const caloriesVal =
              rideSummary?.totalCalories !== null && rideSummary?.totalCalories !== undefined
                ? String(Math.round(rideSummary.totalCalories))
                : '—';
            const hrCell = splitNumUnit(
              formatHeartRate(isAtEnd ? rideSummary?.avgHeartRate ?? activeGeo.heartRate : activeGeo.heartRate)
            );
            const avgSpdCell = splitNumUnit(formatSpeedKmh(rideSummary?.avgSpeedMps));
            const maxSpdCell = splitNumUnit(formatSpeedKmh(rideSummary?.maxSpeedMps));

            const powerCell = splitNumUnit(
              formatPower(isAtEnd ? rideSummary?.avgPower ?? activeGeo.power : activeGeo.power)
            );
            const cadenceCell = splitNumUnit(
              formatCadence(isAtEnd ? rideSummary?.avgCadence ?? activeGeo.cadence : activeGeo.cadence)
            );
            const tempVal = isAtEnd
              ? rideSummary?.avgTemperatureC ?? activeGeo.temperature
              : activeGeo.temperature;
            const tempCell =
              tempVal !== null && tempVal !== undefined && Number.isFinite(tempVal)
                ? { num: tempVal.toFixed(1), unit: '°C', isEmpty: false }
                : { num: '—', unit: '', isEmpty: true };
            const descentCell = splitNumUnit(formatElevation(rideSummary?.totalDescentMeters));
            const elapsedTimeCell = formatClockDurationCell(rideSummary?.elapsedTimeSeconds);
            const maxHrCell = splitNumUnit(formatHeartRate(rideSummary?.maxHeartRate));
            const maxPowerCell = splitNumUnit(formatPower(rideSummary?.maxPower));
            const npCell = splitNumUnit(formatPower(rideSummary?.normalizedPower));

            const row1 = [
              {
                key: 'time',
                label: isAtEnd
                  ? lang === 'zh'
                    ? '累计时长'
                    : 'Total Time'
                  : lang === 'zh'
                  ? '骑行时长'
                  : 'Time',
                ...timeCell,
              },
              {
                key: 'dist',
                label: isAtEnd
                  ? lang === 'zh'
                    ? '累计距离'
                    : 'Total Dist'
                  : lang === 'zh'
                  ? '骑行距离'
                  : 'Dist',
                ...distCell,
              },
              {
                key: 'speed',
                label: isAtEnd
                  ? lang === 'zh'
                    ? '平均速度'
                    : 'Avg Spd'
                  : lang === 'zh'
                  ? '实时速度'
                  : 'Speed',
                ...speedCell,
              },
              {
                key: 'ascent',
                label:
                  isAtEnd &&
                  rideSummary?.totalAscentMeters !== null &&
                  rideSummary?.totalAscentMeters !== undefined
                    ? lang === 'zh'
                      ? '爬升高度'
                      : 'Ascent'
                    : lang === 'zh'
                    ? '当前海拔'
                    : 'Altitude',
                ...ascentCell,
              },
            ];

            const row2 = [
              {
                key: 'cal',
                label: lang === 'zh' ? '消耗热量' : 'Calories',
                num: caloriesVal,
                unit: caloriesVal !== '—' ? 'kcal' : '',
                isEmpty: caloriesVal === '—',
              },
              {
                key: 'hr',
                label: isAtEnd
                  ? lang === 'zh'
                    ? '平均心率'
                    : 'Avg HR'
                  : lang === 'zh'
                  ? '实时心率'
                  : 'HR',
                ...hrCell,
              },
              {
                key: 'avgspd',
                label: lang === 'zh' ? '综合均速' : 'Avg Speed',
                ...avgSpdCell,
              },
              {
                key: 'maxspd',
                label: lang === 'zh' ? '历史极速' : 'Max Speed',
                ...maxSpdCell,
              },
            ];

            const row3 = [
              {
                key: 'cadence',
                label: isAtEnd
                  ? lang === 'zh'
                    ? '平均踏频'
                    : 'Avg Cad'
                  : lang === 'zh'
                  ? '实时踏频'
                  : 'Cadence',
                ...cadenceCell,
              },
              {
                key: 'temp',
                label: isAtEnd
                  ? lang === 'zh'
                    ? '平均气温'
                    : 'Avg Temp'
                  : lang === 'zh'
                  ? '实时温度'
                  : 'Temp',
                ...tempCell,
              },
              {
                key: 'descent',
                label: lang === 'zh' ? '累计下降' : 'Descent',
                ...descentCell,
              },
              {
                key: 'elapsed',
                label: lang === 'zh' ? '总耗时' : 'Elapsed',
                ...elapsedTimeCell,
              },
            ];

            const row4 = [
              {
                key: 'maxhr',
                label: lang === 'zh' ? '峰值心率' : 'Max HR',
                ...maxHrCell,
              },
              {
                key: 'power',
                label: isAtEnd
                  ? lang === 'zh'
                    ? '平均功率'
                    : 'Avg Pwr'
                  : lang === 'zh'
                  ? '实时功率'
                  : 'Power',
                ...powerCell,
              },
              {
                key: 'maxpwr',
                label: lang === 'zh' ? '峰值功率' : 'Max Pwr',
                ...maxPowerCell,
              },
              {
                key: 'np',
                label: lang === 'zh' ? '标准化功率' : 'NP',
                ...npCell,
              },
            ];

            const renderRow = (cells: typeof row1, rowClass: string) => (
              <div className={`grid grid-cols-4 ${rowClass}`}>
                {cells.map(({ key, label, num, unit, isEmpty }) => (
                  <div
                    key={key}
                    className="min-w-0 px-1 flex flex-col items-center justify-start text-center"
                  >
                    <div className="text-[11px] sm:text-xs font-medium text-[#374151] dark:text-slate-400 whitespace-nowrap truncate max-w-full">
                      {label}
                    </div>

                    <div className="mt-1.5 tabular-nums leading-none whitespace-nowrap">
                      {isEmpty ? (
                        <span className="text-[20px] sm:text-[26px] font-extrabold text-slate-300 dark:text-slate-600">
                          —
                        </span>
                      ) : (
                        <span className="text-[20px] sm:text-[26px] font-extrabold tracking-tight text-[#111827] dark:text-white">
                          {num}
                        </span>
                      )}
                    </div>

                    {unit && (
                      <div className="mt-1 text-[10px] sm:text-[11px] font-medium text-[#6B7280] dark:text-slate-400 leading-none">
                        {unit}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            );

            return (
              <div className="pt-3.5">
                {renderRow(row1, 'pb-3.5')}
                {renderRow(row2, showExtendedTelemetry ? 'py-3.5' : 'pt-3.5')}
                {showExtendedTelemetry && (
                  <>
                    {renderRow(row3, 'py-3.5')}
                    {renderRow(row4, 'pt-3.5')}
                  </>
                )}
              </div>
            );
          })()}
        </div>
      )}

      {/* Default Scrubber Slider + Live Point Telemetry (for Detail Sheet) */}
      {interactive && !isShowcase && (
        <div className="p-3.5 sm:p-4 rounded-2xl bg-[#FAF8F7] dark:bg-[#0F1319] border border-black/[0.04] dark:border-slate-800/90 space-y-3">
          <input
            type="range"
            min={0}
            max={geoEntries.length - 1}
            value={activeGeoIdx}
            onChange={(e) => {
              const idx = Number(e.target.value);
              const target = geoEntries[idx];
              if (target) setActiveOrigIndex(target.origIndex);
            }}
            aria-label={lang === 'zh' ? '拖动查看轨迹详情' : 'Scrub route telemetry'}
            className="w-full accent-[var(--accent)] cursor-pointer h-1.5 bg-slate-200 dark:bg-slate-800 rounded-lg"
          />

          <div className="grid grid-cols-3 sm:grid-cols-6 gap-x-2 gap-y-3 pt-0.5 text-center">
            {(() => {
              const isAtEnd =
                geoEntries.length > 1 &&
                activeGeoIdx === geoEntries.length - 1 &&
                Boolean(rideSummary);

              type TelemetryCell = {
                label: string;
                formatted: string;
                isTime?: boolean;
              };

              const powerOrCadenceItem: TelemetryCell = isAtEnd
                ? rideSummary?.avgPower !== null && rideSummary?.avgPower !== undefined
                  ? {
                      label: lang === 'zh' ? '均功率' : 'Avg Pwr',
                      formatted: formatPower(rideSummary.avgPower),
                    }
                  : rideSummary?.avgCadence !== null && rideSummary?.avgCadence !== undefined
                  ? {
                      label: lang === 'zh' ? '均踏频' : 'Avg Cad',
                      formatted: formatCadence(rideSummary.avgCadence),
                    }
                  : {
                      label: lang === 'zh' ? '均功率' : 'Avg Pwr',
                      formatted: '—',
                    }
                : {
                    label:
                      activeGeo.power !== null
                        ? lang === 'zh'
                          ? '功率'
                          : 'Power'
                        : lang === 'zh'
                        ? '踏频'
                        : 'Cadence',
                    formatted:
                      activeGeo.power !== null
                        ? formatPower(activeGeo.power)
                        : formatCadence(activeGeo.cadence),
                  };

              const items: TelemetryCell[] = [
                {
                  label: isAtEnd
                    ? lang === 'zh'
                      ? '累计里程'
                      : 'Total Dist'
                    : lang === 'zh'
                    ? '里程'
                    : 'Dist',
                  formatted: formatDistanceKm(
                    isAtEnd
                      ? rideSummary?.distanceMeters ?? activeGeo.distance
                      : activeGeo.distance
                  ),
                },
                {
                  label: isAtEnd
                    ? lang === 'zh'
                      ? '累计用时'
                      : 'Total Time'
                    : lang === 'zh'
                    ? '用时'
                    : 'Time',
                  formatted: formatDuration(
                    isAtEnd ? rideSummary?.movingTimeSeconds ?? elapsedSec : elapsedSec
                  ),
                  isTime: true,
                },
                {
                  label: isAtEnd
                    ? lang === 'zh'
                      ? '均速'
                      : 'Avg Spd'
                    : lang === 'zh'
                    ? '速度'
                    : 'Speed',
                  formatted: formatSpeedKmh(
                    isAtEnd ? rideSummary?.avgSpeedMps ?? activeGeo.speed : activeGeo.speed
                  ),
                },
                {
                  label:
                    isAtEnd &&
                    rideSummary?.totalAscentMeters !== null &&
                    rideSummary?.totalAscentMeters !== undefined
                      ? lang === 'zh'
                        ? '累计爬升'
                        : 'Ascent'
                      : lang === 'zh'
                      ? '海拔'
                      : 'Alt',
                  formatted: formatElevation(
                    isAtEnd &&
                      rideSummary?.totalAscentMeters !== null &&
                      rideSummary?.totalAscentMeters !== undefined
                      ? rideSummary.totalAscentMeters
                      : activeGeo.altitude
                  ),
                },
                {
                  label: isAtEnd
                    ? lang === 'zh'
                      ? '均心率'
                      : 'Avg HR'
                    : lang === 'zh'
                    ? '心率'
                    : 'HR',
                  formatted: formatHeartRate(
                    isAtEnd ? rideSummary?.avgHeartRate ?? activeGeo.heartRate : activeGeo.heartRate
                  ),
                },
                powerOrCadenceItem,
              ];

              return items.map((item) => {
                const isEmpty = item.formatted === '—';
                const spaceIdx = !isEmpty && !item.isTime ? item.formatted.lastIndexOf(' ') : -1;
                const numPart = spaceIdx > 0 ? item.formatted.slice(0, spaceIdx) : item.formatted;
                const unitPart = spaceIdx > 0 ? item.formatted.slice(spaceIdx + 1) : '';

                return (
                  <div
                    key={item.label}
                    className="min-w-0 flex flex-col items-center justify-center text-center"
                  >
                    <div className="text-[11px] sm:text-xs font-black italic tracking-wider text-slate-600 dark:text-slate-300">
                      {item.label}
                    </div>
                    <div className="mt-1 tabular-nums leading-none whitespace-nowrap">
                      {isEmpty ? (
                        <span className="text-[19px] sm:text-2xl font-black italic tracking-tighter text-slate-300 dark:text-slate-600">
                          —
                        </span>
                      ) : (
                        <>
                          <span className="text-[19px] sm:text-2xl font-black italic tracking-tighter text-slate-900 dark:text-white">
                            {numPart}
                          </span>
                          {unitPart && (
                            <span className="text-[10px] sm:text-[11px] font-bold italic text-slate-500 dark:text-slate-400 ml-0.5">
                              {unitPart}
                            </span>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              });
            })()}
          </div>
        </div>
      )}
    </div>
  );
}
