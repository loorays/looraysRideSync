import { motion } from 'motion/react';
import { useMemo, useState } from 'react';
import type { Language } from '@/src/i18n/translations';
import type { GpsPoint } from '@/src/types/ride';

interface RideTelemetryChartsProps {
  points: GpsPoint[];
  lang: Language;
  activeIndex?: number;
  onChangeActiveIndex?: (index: number) => void;
  chartKey?: string;
}

interface SeriesConfig {
  id: 'speed' | 'heartRate' | 'temperature' | 'cadence' | 'altitude' | 'grade';
  titleZh: string;
  titleEn: string;
  unit: string;
  color: string;
  decimals: number;
  summaryMode: 'avgMax' | 'minMax';
  signed?: boolean;
  extract: (p: GpsPoint, origIndex: number, grades: (number | null)[]) => number | null;
}

const SERIES_CONFIGS: SeriesConfig[] = [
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

function computePointGrades(points: GpsPoint[]): (number | null)[] {
  const n = points.length;
  if (n < 2) return new Array(n).fill(null);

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

function buildSmoothPath(pts: { x: number; y: number }[]): string {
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

export function RideTelemetryCharts({
  points,
  lang,
  activeIndex: controlledIndex,
  onChangeActiveIndex,
  chartKey = 'ride',
}: RideTelemetryChartsProps) {
  const [internalIndex, setInternalIndex] = useState(() =>
    Math.max(0, points.length - 1)
  );
  const currentIndex = controlledIndex ?? internalIndex;

  const setActiveIndex = (idx: number) => {
    const clamped = Math.max(0, Math.min(points.length - 1, idx));
    if (onChangeActiveIndex) {
      onChangeActiveIndex(clamped);
    } else {
      setInternalIndex(clamped);
    }
  };

  // Downsample chart rendering to max 140 points for crisp, smooth SVG curve animation
  const sampled = useMemo(() => {
    if (points.length === 0) return [];
    const maxPts = 140;
    if (points.length <= maxPts) {
      return points.map((p, origIndex) => ({ point: p, origIndex }));
    }
    const step = (points.length - 1) / (maxPts - 1);
    const arr: { point: GpsPoint; origIndex: number }[] = [];
    for (let i = 0; i < maxPts; i++) {
      const idx = Math.round(i * step);
      arr.push({ point: points[idx], origIndex: idx });
    }
    return arr;
  }, [points]);

  const pointGrades = useMemo(() => computePointGrades(points), [points]);

  const baseSeriesModels = useMemo(() => {
    const w = 360;
    const h = 76;
    const padY = 8;

    return SERIES_CONFIGS.map((cfg) => {
      const rawValues = sampled.map((item) =>
        cfg.extract(item.point, item.origIndex, pointGrades)
      );
      const valid = rawValues.filter((v): v is number => v !== null && Number.isFinite(v));

      if (valid.length < 2) {
        return { cfg, hasData: false as const };
      }

      let minVal = valid[0];
      let maxVal = valid[0];
      let sumVal = 0;
      for (let i = 0; i < valid.length; i++) {
        const v = valid[i];
        if (v < minVal) minVal = v;
        if (v > maxVal) maxVal = v;
        sumVal += v;
      }
      const avgVal = sumVal / valid.length;
      const span = Math.max(maxVal - minVal, cfg.id === 'altitude' ? 5 : 2);

      const coords: { x: number; y: number; value: number; origIndex: number }[] = [];
      let lastKnown = valid[0];
      for (let i = 0; i < sampled.length; i++) {
        const v = rawValues[i];
        if (v !== null && Number.isFinite(v)) {
          lastKnown = v;
        }
        const x = sampled.length > 1 ? (i / (sampled.length - 1)) * w : w / 2;
        const norm = maxVal === minVal ? 0.5 : (lastKnown - minVal) / span;
        const y = h - padY - norm * (h - padY * 2);
        coords.push({ x, y, value: lastKnown, origIndex: sampled[i].origIndex });
      }

      const linePath = buildSmoothPath(coords);
      const areaPath = `${linePath} L${w},${h} L0,${h} Z`;

      return {
        cfg,
        hasData: true as const,
        w,
        h,
        minVal,
        maxVal,
        avgVal,
        coords,
        linePath,
        areaPath,
      };
    });
  }, [pointGrades, sampled]);

  const seriesModels = useMemo(() => {
    const clampedIdx = Math.max(0, Math.min(currentIndex, points.length - 1));
    const exactPoint = points[clampedIdx];

    return baseSeriesModels.map((model) => {
      if (!model.hasData) return model;

      let activeSampleIdx = 0;
      let minDiff = Infinity;
      for (let i = 0; i < model.coords.length; i++) {
        const diff = Math.abs(model.coords[i].origIndex - currentIndex);
        if (diff < minDiff) {
          minDiff = diff;
          activeSampleIdx = i;
        }
      }

      const activeCoord = model.coords[activeSampleIdx];
      const exactVal = exactPoint
        ? model.cfg.extract(exactPoint, clampedIdx, pointGrades)
        : null;

      return {
        ...model,
        activeCoord,
        displayVal: exactVal ?? activeCoord?.value ?? null,
      };
    });
  }, [baseSeriesModels, currentIndex, pointGrades, points]);

  if (points.length < 2) {
    return null;
  }

  const handleScrub = (clientX: number, rect: DOMRect) => {
    if (points.length < 2 || rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    setActiveIndex(Math.round(ratio * (points.length - 1)));
  };

  const releaseCapture = (e: React.PointerEvent<HTMLDivElement>) => {
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore pointer capture release errors
    }
  };

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
      {seriesModels.map((model, idx) => {
        const { cfg } = model;
        const title = lang === 'zh' ? cfg.titleZh : cfg.titleEn;

        if (!model.hasData) {
          return (
            <div
              key={cfg.id}
              className="p-3.5 rounded-2xl bg-white/95 dark:bg-[#14181F] border border-black/[0.05] dark:border-slate-800/90 shadow-[0_2px_10px_rgba(15,23,42,0.03)] dark:shadow-none flex flex-col justify-between min-h-[124px]"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  {title}
                </span>
                <span className="text-xs text-slate-400 dark:text-slate-500">—</span>
              </div>
              <div className="text-[11px] text-slate-400 dark:text-slate-500 py-5 text-center">
                {lang === 'zh' ? `暂无${cfg.titleZh}数据` : `No ${cfg.titleEn.toLowerCase()} data`}
              </div>
            </div>
          );
        }

        const gradId = `telemetry-grad-${cfg.id}-${chartKey}`;
        const fmt = (val: number | null) => {
          if (val === null) return '—';
          const fixed = val.toFixed(cfg.decimals);
          if (cfg.signed && Number(fixed) > 0) return `+${fixed}`;
          return fixed;
        };

        return (
          <div
            key={cfg.id}
            className="p-3.5 rounded-2xl bg-white/95 dark:bg-[#14181F] border border-black/[0.05] dark:border-slate-800/90 shadow-[0_2px_10px_rgba(15,23,42,0.03)] dark:shadow-none flex flex-col gap-2"
          >
            {/* Header with live scrubbed value */}
            <div className="flex items-baseline justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: cfg.color }}
                />
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  {title}
                </span>
              </div>
              <div className="tabular-nums text-sm font-bold text-slate-900 dark:text-white">
                {fmt(model.displayVal)}
                <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400 ml-1">
                  {cfg.unit}
                </span>
              </div>
            </div>

            {/* Interactive Animated SVG Curve */}
            <div
              className="relative h-[76px] w-full cursor-ew-resize select-none touch-none"
              onPointerDown={(e) => {
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // Ignore capture errors
                }
                handleScrub(e.clientX, e.currentTarget.getBoundingClientRect());
              }}
              onPointerMove={(e) => {
                if (e.buttons !== 1 && e.pointerType === 'mouse') return;
                if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                handleScrub(e.clientX, e.currentTarget.getBoundingClientRect());
              }}
              onPointerUp={releaseCapture}
              onPointerCancel={releaseCapture}
            >
              <svg
                viewBox={`0 0 ${model.w} ${model.h}`}
                preserveAspectRatio="none"
                className="w-full h-full overflow-visible"
              >
                <defs>
                  <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" style={{ stopColor: cfg.color, stopOpacity: 0.28 }} />
                    <stop offset="100%" style={{ stopColor: cfg.color, stopOpacity: 0.01 }} />
                  </linearGradient>
                </defs>

                {/* Subtle horizontal baseline guides */}
                <line
                  x1="0"
                  y1={model.h - 8}
                  x2={model.w}
                  y2={model.h - 8}
                  stroke="currentColor"
                  className="text-slate-200 dark:text-slate-800"
                  strokeWidth="0.75"
                  strokeDasharray="3 3"
                />

                {/* Animated Area Fill */}
                <motion.path
                  key={`area-${chartKey}-${points.length}`}
                  d={model.areaPath}
                  fill={`url(#${gradId})`}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.5, delay: idx * 0.08 }}
                />

                {/* Animated Dynamic Line */}
                <motion.path
                  key={`line-${chartKey}-${points.length}`}
                  d={model.linePath}
                  fill="none"
                  stroke={cfg.color}
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  initial={{ pathLength: 0, opacity: 0.4 }}
                  animate={{ pathLength: 1, opacity: 1 }}
                  transition={{ duration: 0.75, delay: idx * 0.08, ease: 'easeOut' }}
                />

                {/* Active Scrubbing Indicator */}
                {model.activeCoord && (
                  <>
                    <line
                      x1={model.activeCoord.x}
                      y1="0"
                      x2={model.activeCoord.x}
                      y2={model.h}
                      stroke={cfg.color}
                      strokeOpacity="0.55"
                      strokeWidth="1.2"
                      strokeDasharray="2.5 2.5"
                    />
                    <circle
                      cx={model.activeCoord.x}
                      cy={model.activeCoord.y}
                      r="6"
                      fill={cfg.color}
                      fillOpacity="0.2"
                    />
                    <circle
                      cx={model.activeCoord.x}
                      cy={model.activeCoord.y}
                      r="3.2"
                      fill={cfg.color}
                      stroke="#FFFFFF"
                      strokeWidth="1.5"
                    />
                  </>
                )}
              </svg>
            </div>

            {/* Compact Summary Footer */}
            <div className="flex items-center justify-between text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
              {cfg.summaryMode === 'avgMax' ? (
                <>
                  <span>
                    {lang === 'zh' ? '均' : 'Avg'} {fmt(model.avgVal)}
                  </span>
                  <span>
                    {lang === 'zh' ? '极' : 'Max'} {fmt(model.maxVal)}
                  </span>
                </>
              ) : (
                <>
                  <span>
                    {lang === 'zh' ? '低' : 'Min'} {fmt(model.minVal)}
                  </span>
                  <span>
                    {lang === 'zh' ? '高' : 'Max'} {fmt(model.maxVal)}
                  </span>
                </>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
