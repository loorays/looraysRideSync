import type { GpsPoint } from '@/src/types/ride';

export type TelemetrySeriesId =
  | 'speed'
  | 'heartRate'
  | 'temperature'
  | 'cadence'
  | 'altitude'
  | 'grade';

export interface TelemetrySeriesConfig {
  id: TelemetrySeriesId;
  titleZh: string;
  titleEn: string;
  unit: string;
  color: string;
  decimals: number;
  summaryMode: 'avgMax' | 'minMax';
  signed?: boolean;
  extract: (p: GpsPoint, origIndex: number, grades: (number | null)[]) => number | null;
}

export const TELEMETRY_SERIES_CONFIGS: TelemetrySeriesConfig[] = [
  {
    id: 'speed',
    titleZh: '速度',
    titleEn: 'Speed',
    unit: 'km/h',
    color: 'var(--accent)',
    decimals: 1,
    summaryMode: 'avgMax',
    extract: (p) => (p.speed !== null && p.speed >= 0 ? p.speed * 3.6 : null),
  },
  {
    id: 'heartRate',
    titleZh: '心率',
    titleEn: 'Heart Rate',
    unit: 'bpm',
    color: '#F43F5E',
    decimals: 0,
    summaryMode: 'avgMax',
    extract: (p) => (p.heartRate !== null && p.heartRate > 0 ? p.heartRate : null),
  },
  {
    id: 'temperature',
    titleZh: '温度',
    titleEn: 'Temperature',
    unit: '°C',
    color: '#F59E0B',
    decimals: 1,
    summaryMode: 'minMax',
    extract: (p) =>
      p.temperature !== null && Number.isFinite(p.temperature) ? p.temperature : null,
  },
  {
    id: 'cadence',
    titleZh: '踏频',
    titleEn: 'Cadence',
    unit: 'rpm',
    color: '#0EA5E9',
    decimals: 0,
    summaryMode: 'avgMax',
    extract: (p) => (p.cadence !== null && p.cadence >= 0 ? p.cadence : null),
  },
  {
    id: 'altitude',
    titleZh: '海拔',
    titleEn: 'Elevation',
    unit: 'm',
    color: '#10B981',
    decimals: 0,
    summaryMode: 'minMax',
    extract: (p) => p.altitude,
  },
  {
    id: 'grade',
    titleZh: '坡度',
    titleEn: 'Grade',
    unit: '%',
    color: '#8B5CF6',
    decimals: 1,
    summaryMode: 'minMax',
    signed: true,
    extract: (_p, origIndex, grades) => grades[origIndex] ?? null,
  },
];

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function computeCumulativeDistances(points: GpsPoint[]): number[] {
  const n = points.length;
  if (n === 0) return [];
  const cumDist: number[] = new Array(n).fill(0);
  for (let i = 1; i < n; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    if (
      curr.distance !== null &&
      Number.isFinite(curr.distance) &&
      curr.distance >= cumDist[i - 1]
    ) {
      cumDist[i] = curr.distance;
    } else if (
      Number.isFinite(prev.lat) &&
      Number.isFinite(prev.lng) &&
      Number.isFinite(curr.lat) &&
      Number.isFinite(curr.lng)
    ) {
      cumDist[i] = cumDist[i - 1] + haversineMeters(prev.lat, prev.lng, curr.lat, curr.lng);
    } else {
      cumDist[i] = cumDist[i - 1];
    }
  }
  return cumDist;
}

export function computePointGrades(points: GpsPoint[]): (number | null)[] {
  const n = points.length;
  if (n < 2) return new Array(n).fill(null);

  const cumDist = computeCumulativeDistances(points);

  const rawGrades: (number | null)[] = new Array(n).fill(null);
  for (let i = 0; i < n; i++) {
    const alt = points[i].altitude;
    if (alt === null || !Number.isFinite(alt)) continue;

    let leftIdx = i;
    for (let l = i - 1; l >= 0; l--) {
      if (points[l].altitude !== null && Number.isFinite(points[l].altitude)) {
        leftIdx = l;
        if (cumDist[i] - cumDist[l] >= 25) break;
      }
    }

    let rightIdx = i;
    for (let r = i + 1; r < n; r++) {
      if (points[r].altitude !== null && Number.isFinite(points[r].altitude)) {
        rightIdx = r;
        if (cumDist[r] - cumDist[i] >= 25) break;
      }
    }

    const dDist = cumDist[rightIdx] - cumDist[leftIdx];
    const leftAlt = points[leftIdx].altitude;
    const rightAlt = points[rightIdx].altitude;
    if (
      dDist >= 12 &&
      leftAlt !== null &&
      rightAlt !== null &&
      Number.isFinite(leftAlt) &&
      Number.isFinite(rightAlt)
    ) {
      const pct = ((rightAlt - leftAlt) / dDist) * 100;
      rawGrades[i] = Math.max(-25, Math.min(25, pct));
    }
  }

  return rawGrades.map((g, i) => {
    if (g === null) return null;
    let sum = g;
    let count = 1;
    if (i > 0 && rawGrades[i - 1] !== null) {
      sum += rawGrades[i - 1]!;
      count += 1;
    }
    if (i < n - 1 && rawGrades[i + 1] !== null) {
      sum += rawGrades[i + 1]!;
      count += 1;
    }
    return sum / count;
  });
}

export function buildSmoothPath(pts: { x: number; y: number }[]): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
  let d = `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const midX = ((prev.x + curr.x) / 2).toFixed(1);
    const midY = ((prev.y + curr.y) / 2).toFixed(1);
    d += ` Q${prev.x.toFixed(1)},${prev.y.toFixed(1)} ${midX},${midY}`;
  }
  const last = pts[pts.length - 1];
  d += ` L${last.x.toFixed(1)},${last.y.toFixed(1)}`;
  return d;
}
