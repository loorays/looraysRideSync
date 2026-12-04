import { ChevronRight } from 'lucide-react';
import { motion } from 'motion/react';
import { useMemo, useRef, useState } from 'react';
import { TelemetryLandscapeModal } from '@/src/components/TelemetryLandscapeModal';
import type { Language } from '@/src/i18n/translations';
import type { GpsPoint } from '@/src/types/ride';
import {
  buildSmoothPath,
  computePointGrades,
  TELEMETRY_SERIES_CONFIGS,
  type TelemetrySeriesId,
} from '@/src/utils/telemetrySeries';

interface RideTelemetryChartsProps {
  points: GpsPoint[];
  lang: Language;
  activeIndex?: number;
  onChangeActiveIndex?: (index: number) => void;
  chartKey?: string;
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
  const [landscapeSeriesId, setLandscapeSeriesId] = useState<TelemetrySeriesId | null>(null);
  const dragStateRef = useRef<{ startX: number; dragged: boolean } | null>(null);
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

    return TELEMETRY_SERIES_CONFIGS.map((cfg) => {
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
    <>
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
              className="group p-3.5 rounded-2xl bg-white/95 dark:bg-[#14181F] border border-black/[0.05] dark:border-slate-800/90 hover:border-[rgb(var(--accent-rgb)/0.35)] shadow-[0_2px_10px_rgba(15,23,42,0.03)] dark:shadow-none transition-colors flex flex-col gap-2"
            >
              {/* Clickable Header with live scrubbed value + Landscape Expand button */}
              <button
                type="button"
                onClick={() => setLandscapeSeriesId(cfg.id)}
                aria-label={
                  lang === 'zh' ? `横屏查看${cfg.titleZh}详情` : `Inspect ${cfg.titleEn} in landscape`
                }
                className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
              >
                <div className="flex items-center gap-1.5">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: cfg.color }}
                  />
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    {title}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <div className="tabular-nums text-sm font-bold text-slate-900 dark:text-white">
                    {fmt(model.displayVal)}
                    <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400 ml-1">
                      {cfg.unit}
                    </span>
                  </div>
                  <ChevronRight
                    className="w-3.5 h-3.5 ml-1 text-slate-400 group-hover:text-[var(--accent)] transition-colors shrink-0"
                    strokeWidth={2.2}
                  />
                </div>
              </button>

              {/* Interactive Animated SVG Curve: drag horizontally to scrub, tap to open landscape inspector */}
              <div
                className="relative h-[76px] w-full cursor-pointer select-none touch-none"
                onPointerDown={(e) => {
                  dragStateRef.current = { startX: e.clientX, dragged: false };
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {
                    // Ignore capture errors
                  }
                }}
                onPointerMove={(e) => {
                  if (e.buttons !== 1 && e.pointerType === 'mouse') return;
                  if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                  if (
                    dragStateRef.current &&
                    !dragStateRef.current.dragged &&
                    Math.abs(e.clientX - dragStateRef.current.startX) >= 6
                  ) {
                    dragStateRef.current.dragged = true;
                  }
                  if (dragStateRef.current?.dragged) {
                    handleScrub(e.clientX, e.currentTarget.getBoundingClientRect());
                  }
                }}
                onPointerUp={(e) => {
                  releaseCapture(e);
                  const state = dragStateRef.current;
                  dragStateRef.current = null;
                  if (!state?.dragged) {
                    setLandscapeSeriesId(cfg.id);
                  }
                }}
                onPointerCancel={(e) => {
                  dragStateRef.current = null;
                  releaseCapture(e);
                }}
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

              {/* Compact Summary Footer (also clickable to expand) */}
              <button
                type="button"
                onClick={() => setLandscapeSeriesId(cfg.id)}
                className="w-full flex items-center justify-between text-[11px] tabular-nums text-slate-500 dark:text-slate-400 cursor-pointer"
              >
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
              </button>
            </div>
          );
        })}
      </div>

      <TelemetryLandscapeModal
        seriesId={landscapeSeriesId}
        points={points}
        pointGrades={pointGrades}
        lang={lang}
        currentIndex={currentIndex}
        onChangeActiveIndex={setActiveIndex}
        onSelectSeries={setLandscapeSeriesId}
        onClose={() => setLandscapeSeriesId(null)}
      />
    </>
  );
}
