import { X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Language } from '@/src/i18n/translations';
import { isNativeAndroid, RideSyncNative } from '@/src/services/sync/rideSyncBridge';
import type { GpsPoint } from '@/src/types/ride';
import {
  buildSmoothPath,
  computeCumulativeDistances,
  TELEMETRY_SERIES_CONFIGS,
  type TelemetrySeriesConfig,
  type TelemetrySeriesId,
} from '@/src/utils/telemetrySeries';

interface TelemetryLandscapeModalProps {
  seriesId: TelemetrySeriesId | null;
  points: GpsPoint[];
  pointGrades: (number | null)[];
  lang: Language;
  currentIndex: number;
  onChangeActiveIndex: (index: number) => void;
  onSelectSeries: (id: TelemetrySeriesId) => void;
  onClose: () => void;
}

function formatSeriesValue(cfg: TelemetrySeriesConfig, val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '—';
  const fixed = val.toFixed(cfg.decimals);
  if (cfg.signed && Number(fixed) > 0) return `+${fixed}`;
  return fixed;
}

function formatElapsedTime(secTotal: number | null): string {
  if (secTotal === null || !Number.isFinite(secTotal) || secTotal < 0) return '—';
  const s = Math.round(secTotal);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

function clampRange(start: number, end: number, minSpan: number): [number, number] {
  const span = Math.min(1, Math.max(minSpan, end - start));
  let s = start;
  let e = s + span;
  if (s < 0) {
    s = 0;
    e = span;
  }
  if (e > 1) {
    e = 1;
    s = Math.max(0, 1 - span);
  }
  return [s, e];
}

export function TelemetryLandscapeModal({
  seriesId,
  points,
  pointGrades,
  lang,
  currentIndex,
  onChangeActiveIndex,
  onSelectSeries,
  onClose,
}: TelemetryLandscapeModalProps) {
  const modalRootRef = useRef<HTMLDivElement | null>(null);
  const tabsNavRef = useRef<HTMLElement | null>(null);
  const chartAreaRef = useRef<HTMLDivElement | null>(null);
  const [viewport, setViewport] = useState(() => ({
    vw: typeof window !== 'undefined' ? window.innerWidth : 1024,
    vh: typeof window !== 'undefined' ? window.innerHeight : 768,
  }));

  const [viewRange, setViewRange] = useState<[number, number]>([0, 1]);
  const viewRangeRef = useRef<[number, number]>([0, 1]);
  viewRangeRef.current = viewRange;

  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const gestureRef = useRef<{
    mode: 'idle' | 'pan' | 'scrub' | 'pinch';
    lastX: number;
    lastY: number;
    lastPinchDist: number;
    lastTapTime: number;
  }>({
    mode: 'idle',
    lastX: 0,
    lastY: 0,
    lastPinchDist: 0,
    lastTapTime: 0,
  });

  const minSpan = useMemo(
    () => Math.min(1, Math.max(12 / Math.max(points.length, 12), 0.025)),
    [points.length]
  );

  const isOpen = seriesId !== null;

  useEffect(() => {
    setViewRange([0, 1]);
    activePointersRef.current.clear();
  }, [points, isOpen]);

  useEffect(() => {
    if (!seriesId) return;

    const handleResize = () => {
      setViewport({ vw: window.innerWidth, vh: window.innerHeight });
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };

    handleResize();
    const html = document.documentElement;
    const prevHtmlOverflow = html.style.overflow;
    const prevHtmlOverscroll = html.style.overscrollBehavior;
    const prevBodyOverflow = document.body.style.overflow;
    const prevBodyOverscroll = document.body.style.overscrollBehavior;
    const prevBodyTouchAction = document.body.style.touchAction;

    html.style.overflow = 'hidden';
    html.style.overscrollBehavior = 'none';
    document.body.style.overflow = 'hidden';
    document.body.style.overscrollBehavior = 'none';
    document.body.style.touchAction = 'none';

    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);
    window.addEventListener('keydown', handleKeyDown);

    if (isNativeAndroid()) {
      void RideSyncNative.setStatusBarHidden({ hidden: true }).catch(() => undefined);
    }

    return () => {
      if (isNativeAndroid()) {
        void RideSyncNative.setStatusBarHidden({ hidden: false }).catch(() => undefined);
      }
      html.style.overflow = prevHtmlOverflow;
      html.style.overscrollBehavior = prevHtmlOverscroll;
      document.body.style.overflow = prevBodyOverflow;
      document.body.style.overscrollBehavior = prevBodyOverscroll;
      document.body.style.touchAction = prevBodyTouchAction;
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose, seriesId]);

  useEffect(() => {
    const modalEl = modalRootRef.current;
    const chartEl = chartAreaRef.current;
    if (!seriesId) return;

    const handleModalTouchMove = (e: TouchEvent) => {
      const navEl = tabsNavRef.current;
      if (
        navEl &&
        e.target instanceof Node &&
        navEl.contains(e.target) &&
        navEl.scrollWidth > navEl.clientWidth
      ) {
        return;
      }
      if (e.cancelable) {
        e.preventDefault();
      }
    };

    const handleChartTouchMove = (e: TouchEvent) => {
      if (e.cancelable) {
        e.preventDefault();
      }
    };

    modalEl?.addEventListener('touchmove', handleModalTouchMove, { passive: false });
    chartEl?.addEventListener('touchmove', handleChartTouchMove, { passive: false });

    return () => {
      modalEl?.removeEventListener('touchmove', handleModalTouchMove);
      chartEl?.removeEventListener('touchmove', handleChartTouchMove);
    };
  }, [seriesId]);

  const isPortrait = viewport.vh > viewport.vw;
  const cumDistances = useMemo(() => computeCumulativeDistances(points), [points]);

  const getChartAxisRatio = useCallback(
    (clientX: number, clientY: number) => {
      const el = chartAreaRef.current;
      if (!el) return 0.5;
      const rect = el.getBoundingClientRect();
      const raw = isPortrait
        ? (clientY - rect.top) / Math.max(1, rect.height)
        : (clientX - rect.left) / Math.max(1, rect.width);
      return Math.min(1, Math.max(0, raw));
    },
    [isPortrait]
  );

  const zoomAtRatio = useCallback(
    (factor: number, anchorRatioInView: number) => {
      const [s, e] = viewRangeRef.current;
      const curSpan = e - s;
      const nextSpan = Math.min(1, Math.max(minSpan, curSpan * factor));
      const anchorData = s + anchorRatioInView * curSpan;
      const nextStart = anchorData - anchorRatioInView * nextSpan;
      const clamped = clampRange(nextStart, nextStart + nextSpan, minSpan);
      setViewRange(clamped);
      return clamped;
    },
    [minSpan]
  );

  useEffect(() => {
    const el = chartAreaRef.current;
    if (!el || !seriesId || points.length < 2) return;

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();

      const maxIdx = Math.max(1, points.length - 1);
      const [curS, curE] = viewRangeRef.current;
      const curSpan = curE - curS;

      if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && !e.ctrlKey && curSpan < 0.995) {
        const rect = el.getBoundingClientRect();
        const axisPx = Math.max(1, isPortrait ? rect.height : rect.width);
        const shift = (e.deltaX / axisPx) * curSpan * 1.25;
        const [ns, ne] = clampRange(curS + shift, curE + shift, minSpan);
        setViewRange([ns, ne]);
        const ratio = getChartAxisRatio(e.clientX, e.clientY);
        onChangeActiveIndex(Math.round((ns + ratio * (ne - ns)) * maxIdx));
        return;
      }

      const delta = e.deltaY !== 0 ? e.deltaY : e.deltaX;
      if (delta === 0) return;

      const anchorRatio = getChartAxisRatio(e.clientX, e.clientY);
      const zoomFactor = Math.exp(delta * (e.ctrlKey ? 0.0085 : 0.0018));
      const [ns, ne] = zoomAtRatio(zoomFactor, anchorRatio);
      onChangeActiveIndex(Math.round((ns + anchorRatio * (ne - ns)) * maxIdx));
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', handleWheel);
    };
  }, [getChartAxisRatio, isPortrait, minSpan, onChangeActiveIndex, points.length, seriesId, zoomAtRatio]);

  const visibleSlice = useMemo(() => {
    if (points.length === 0) {
      return { startIdx: 0, endIdx: 0, sampled: [] as { point: GpsPoint; origIndex: number }[] };
    }
    const maxIdx = points.length - 1;
    const [vs, ve] = viewRange;
    const startIdx = Math.max(0, Math.floor(vs * maxIdx));
    const endIdx = Math.min(maxIdx, Math.max(startIdx + 1, Math.ceil(ve * maxIdx)));
    const sliceLen = endIdx - startIdx + 1;
    const maxPts = 480;

    if (sliceLen <= maxPts) {
      const sampled: { point: GpsPoint; origIndex: number }[] = [];
      for (let idx = startIdx; idx <= endIdx; idx++) {
        sampled.push({ point: points[idx], origIndex: idx });
      }
      return { startIdx, endIdx, sampled };
    }

    const step = (sliceLen - 1) / (maxPts - 1);
    const sampled: { point: GpsPoint; origIndex: number }[] = [];
    for (let i = 0; i < maxPts; i++) {
      const idx = startIdx + Math.round(i * step);
      sampled.push({ point: points[idx], origIndex: idx });
    }
    return { startIdx, endIdx, sampled };
  }, [points, viewRange]);

  const availableSeries = useMemo(() => {
    return TELEMETRY_SERIES_CONFIGS.filter((cfg) => {
      let validCount = 0;
      const step = Math.max(1, Math.floor(points.length / 240));
      for (let i = 0; i < points.length; i += step) {
        const v = cfg.extract(points[i], i, pointGrades);
        if (v !== null && Number.isFinite(v)) {
          validCount++;
          if (validCount >= 2) return true;
        }
      }
      return false;
    });
  }, [pointGrades, points]);

  const activeConfig = useMemo(() => {
    return (
      availableSeries.find((c) => c.id === seriesId) ??
      TELEMETRY_SERIES_CONFIGS.find((c) => c.id === seriesId) ??
      availableSeries[0] ??
      TELEMETRY_SERIES_CONFIGS[0]
    );
  }, [availableSeries, seriesId]);

  const chartModel = useMemo(() => {
    const { sampled } = visibleSlice;
    if (sampled.length < 2) return null;

    const w = 960;
    const h = 320;
    const padY = 14;

    const rawValues = sampled.map((item) =>
      activeConfig.extract(item.point, item.origIndex, pointGrades)
    );
    const valid = rawValues.filter((v): v is number => v !== null && Number.isFinite(v));

    if (valid.length < 2) {
      return null;
    }

    let minVal = valid[0];
    let maxVal = valid[0];
    for (let i = 0; i < valid.length; i++) {
      const v = valid[i];
      if (v < minVal) minVal = v;
      if (v > maxVal) maxVal = v;
    }
    const span = Math.max(maxVal - minVal, activeConfig.id === 'altitude' ? 2 : 1);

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
      w,
      h,
      padY,
      minVal,
      maxVal,
      midVal: minVal + (maxVal - minVal) / 2,
      coords,
      linePath,
      areaPath,
    };
  }, [activeConfig, pointGrades, visibleSlice]);

  if (!seriesId || points.length < 2 || typeof document === 'undefined') return null;

  const clampedIdx = Math.max(0, Math.min(currentIndex, points.length - 1));
  const activePoint = points[clampedIdx];
  const startTimestamp = points[0]?.timestamp ? new Date(points[0].timestamp).getTime() : null;
  const activeTimestamp = activePoint?.timestamp ? new Date(activePoint.timestamp).getTime() : null;
  const elapsedSec =
    startTimestamp !== null &&
    activeTimestamp !== null &&
    Number.isFinite(startTimestamp) &&
    Number.isFinite(activeTimestamp)
      ? Math.max(0, (activeTimestamp - startTimestamp) / 1000)
      : null;

  const activeDistKm = (cumDistances[clampedIdx] ?? 0) / 1000;
  const viewStartDistKm = (cumDistances[visibleSlice.startIdx] ?? 0) / 1000;
  const viewEndDistKm = (cumDistances[visibleSlice.endIdx] ?? 0) / 1000;
  const viewMidDistKm = (viewStartDistKm + viewEndDistKm) / 2;

  const zoomFactor = 1 / Math.max(0.01, viewRange[1] - viewRange[0]);
  const isZoomed = zoomFactor > 1.03;

  const sliceSpanIdx = Math.max(1, visibleSlice.endIdx - visibleSlice.startIdx);
  const inSliceFrac = (clampedIdx - visibleSlice.startIdx) / sliceSpanIdx;
  const isActiveInView = inSliceFrac >= -0.005 && inSliceFrac <= 1.005;

  let activeCoord = chartModel?.coords[0] ?? null;
  if (chartModel && isActiveInView) {
    let bestDiff = Infinity;
    for (let i = 0; i < chartModel.coords.length; i++) {
      const diff = Math.abs(chartModel.coords[i].origIndex - clampedIdx);
      if (diff < bestDiff) {
        bestDiff = diff;
        activeCoord = chartModel.coords[i];
      }
    }
  } else {
    activeCoord = null;
  }

  const exactActiveVal = activePoint
    ? activeConfig.extract(activePoint, clampedIdx, pointGrades)
    : null;
  const displayVal = exactActiveVal ?? activeCoord?.value ?? null;

  const scrubInView = (clientX: number, clientY: number) => {
    const ratio = getChartAxisRatio(clientX, clientY);
    const [vs, ve] = viewRangeRef.current;
    const globalRatio = vs + ratio * (ve - vs);
    onChangeActiveIndex(Math.round(globalRatio * (points.length - 1)));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture errors
    }

    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      gestureRef.current.mode = 'pinch';
      gestureRef.current.lastPinchDist = Math.max(1, dist);
      return;
    }

    const now = Date.now();
    if (now - gestureRef.current.lastTapTime < 280) {
      gestureRef.current.lastTapTime = 0;
      const ratio = getChartAxisRatio(e.clientX, e.clientY);
      if (isZoomed) {
        setViewRange([0, 1]);
      } else {
        const [ns, ne] = zoomAtRatio(1 / 3, ratio);
        onChangeActiveIndex(Math.round((ns + ratio * (ne - ns)) * (points.length - 1)));
      }
      return;
    }
    gestureRef.current.lastTapTime = now;

    gestureRef.current.lastX = e.clientX;
    gestureRef.current.lastY = e.clientY;
    gestureRef.current.mode = isZoomed ? 'pan' : 'scrub';
    scrubInView(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.buttons === 0) {
      scrubInView(e.clientX, e.clientY);
      return;
    }

    if (!activePointersRef.current.has(e.pointerId)) return;
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.max(1, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      const factor = gestureRef.current.lastPinchDist / dist;
      gestureRef.current.lastPinchDist = dist;

      const anchorRatio = getChartAxisRatio(midX, midY);
      const [ns, ne] = zoomAtRatio(factor, anchorRatio);
      onChangeActiveIndex(Math.round((ns + anchorRatio * (ne - ns)) * (points.length - 1)));
      return;
    }

    const el = chartAreaRef.current;
    if (!el) return;

    if (gestureRef.current.mode === 'pan' && isZoomed) {
      const rect = el.getBoundingClientRect();
      const axisPx = Math.max(1, isPortrait ? rect.height : rect.width);
      const deltaPx = isPortrait
        ? e.clientY - gestureRef.current.lastY
        : e.clientX - gestureRef.current.lastX;
      gestureRef.current.lastX = e.clientX;
      gestureRef.current.lastY = e.clientY;

      const [curS, curE] = viewRangeRef.current;
      const span = curE - curS;
      const shift = -(deltaPx / axisPx) * span;
      const [ns, ne] = clampRange(curS + shift, curE + shift, minSpan);
      setViewRange([ns, ne]);

      const ratio = getChartAxisRatio(e.clientX, e.clientY);
      onChangeActiveIndex(Math.round((ns + ratio * (ne - ns)) * (points.length - 1)));
      return;
    }

    scrubInView(e.clientX, e.clientY);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2 && gestureRef.current.mode === 'pinch') {
      gestureRef.current.mode = 'idle';
    }
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore pointer capture release errors
    }
  };

  const gradId = `landscape-telemetry-grad-${activeConfig.id}`;

  const outerPadX = isPortrait
    ? Math.min(92, Math.max(68, Math.round(viewport.vw * 0.18)))
    : Math.min(80, Math.max(52, Math.round(Math.min(viewport.vw, viewport.vh) * 0.09)));

  const outerPadY = isPortrait
    ? Math.min(36, Math.max(24, Math.round(viewport.vw * 0.065)))
    : Math.min(60, Math.max(34, Math.round(viewport.vh * 0.075)));

  const containerStyle = isPortrait
    ? {
        width: `${Math.max(260, viewport.vh - outerPadX * 2)}px`,
        height: `${Math.max(220, viewport.vw - outerPadY * 2)}px`,
        transform: 'rotate(90deg)',
      }
    : {
        width: `${Math.max(320, viewport.vw - outerPadX * 2)}px`,
        height: `${Math.max(260, viewport.vh - outerPadY * 2)}px`,
      };

  return createPortal(
    <div
      ref={modalRootRef}
      onClick={onClose}
      className="fixed inset-0 z-[120] bg-slate-950/32 dark:bg-black/55 backdrop-blur-xl flex items-center justify-center overflow-hidden p-0 touch-none overscroll-none"
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'zh' ? '横屏波形详情' : 'Landscape Telemetry Inspector'}
    >
      <div
        style={containerStyle}
        onClick={(e) => e.stopPropagation()}
        className={`flex flex-col shrink-0 bg-white/90 dark:bg-[#10151D]/88 backdrop-blur-2xl text-[#111827] dark:text-white border border-black/[0.08] dark:border-white/[0.1] shadow-[0_24px_70px_rgba(15,23,42,0.2)] dark:shadow-[0_28px_80px_rgba(0,0,0,0.6)] overflow-hidden touch-none overscroll-none ${
          isPortrait ? 'rounded-[28px] px-6 py-5' : 'rounded-[32px] px-10 py-6'
        }`}
      >
        {/* Minimal Single Header Strip: Quiet Metric Tabs + Single Live Readout + Ghost Zoom/Close */}
        <header className="flex items-center justify-between gap-4 shrink-0 pb-2.5 border-b border-black/[0.06] dark:border-white/[0.07]">
          <nav ref={tabsNavRef} className="flex items-center gap-5 overflow-x-auto no-scrollbar touch-pan-x">
            {availableSeries.map((cfg) => {
              const active = cfg.id === activeConfig.id;
              const label = lang === 'zh' ? cfg.titleZh : cfg.titleEn;
              return (
                <button
                  key={cfg.id}
                  type="button"
                  onClick={() => onSelectSeries(cfg.id)}
                  className={`relative py-1 text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    active
                      ? 'font-bold text-[#111827] dark:text-white'
                      : 'font-semibold text-[#334155] dark:text-[#CBD5E1] opacity-75 hover:opacity-100'
                  }`}
                >
                  {label}
                  {active && (
                    <span
                      aria-hidden="true"
                      style={{ backgroundColor: activeConfig.color }}
                      className="absolute left-0 right-0 -bottom-0.5 h-[2px] rounded-full"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-4 shrink-0">
            {/* Single Non-Duplicated Live Telemetry Readout */}
            <div className="flex items-baseline gap-2.5 tabular-nums whitespace-nowrap">
              <div className="flex items-baseline gap-1">
                <span className="text-xl sm:text-2xl font-bold tracking-tight text-[#111827] dark:text-white leading-none">
                  {formatSeriesValue(activeConfig, displayVal)}
                </span>
                <span className="text-[11px] font-semibold text-[#334155] dark:text-[#CBD5E1]">
                  {activeConfig.unit}
                </span>
              </div>
              <span className="text-xs font-medium text-[#334155] dark:text-[#CBD5E1]">
                {activeDistKm.toFixed(2)} km
                {elapsedSec !== null ? ` · ${formatElapsedTime(elapsedSec)}` : ''}
              </span>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label={lang === 'zh' ? '关闭横屏波形' : 'Close landscape chart'}
              className="w-8 h-8 rounded-full flex items-center justify-center text-[#334155] dark:text-[#CBD5E1] hover:text-[#111827] dark:hover:text-white transition-colors cursor-pointer"
            >
              <X className="w-[18px] h-[18px]" strokeWidth={2.1} />
            </button>
          </div>
        </header>

        {/* Pure Full-Canvas Waveform Area */}
        <div className="mt-2.5 flex-1 min-h-0 flex flex-col">
          {chartModel ? (
            <div className="flex-1 min-h-0 flex flex-col">
              <div className="flex-1 min-h-0 flex">
                {/* Dedicated Left Y-Axis Gutter (Never overlaps the curve) */}
                <div className="w-11 pr-3 py-2 flex flex-col justify-between text-right text-[10px] font-semibold tabular-nums text-[#334155] dark:text-[#CBD5E1] select-none shrink-0">
                  <span>{formatSeriesValue(activeConfig, chartModel.maxVal)}</span>
                  <span>{formatSeriesValue(activeConfig, chartModel.midVal)}</span>
                  <span>{formatSeriesValue(activeConfig, chartModel.minVal)}</span>
                </div>

                {/* Interactive SVG Plot */}
                <div
                  ref={chartAreaRef}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  className={`relative flex-1 min-w-0 h-full select-none touch-none overflow-hidden ${
                    isZoomed ? 'cursor-grab active:cursor-grabbing' : 'cursor-ew-resize'
                  }`}
                >
                  <svg
                    viewBox={`0 0 ${chartModel.w} ${chartModel.h}`}
                    preserveAspectRatio="none"
                    className="w-full h-full overflow-visible touch-none"
                  >
                    <defs>
                      <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                        <stop
                          offset="0%"
                          style={{ stopColor: activeConfig.color, stopOpacity: 0.28 }}
                        />
                        <stop
                          offset="100%"
                          style={{ stopColor: activeConfig.color, stopOpacity: 0 }}
                        />
                      </linearGradient>
                    </defs>

                    {[0.08, 0.5, 0.92].map((frac) => {
                      const gy =
                        chartModel.padY + frac * (chartModel.h - chartModel.padY * 2);
                      return (
                        <line
                          key={frac}
                          x1="0"
                          y1={gy}
                          x2={chartModel.w}
                          y2={gy}
                          stroke="currentColor"
                          className="text-[#111827]/[0.07] dark:text-white/[0.08]"
                          strokeWidth="1"
                          vectorEffect="non-scaling-stroke"
                        />
                      );
                    })}

                    <path d={chartModel.areaPath} fill={`url(#${gradId})`} />
                    <path
                      d={chartModel.linePath}
                      fill="none"
                      stroke={activeConfig.color}
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      vectorEffect="non-scaling-stroke"
                    />

                    {activeCoord && (
                      <line
                        x1={activeCoord.x}
                        y1="0"
                        x2={activeCoord.x}
                        y2={chartModel.h}
                        stroke={activeConfig.color}
                        strokeOpacity="0.45"
                        strokeWidth="1.2"
                        vectorEffect="non-scaling-stroke"
                      />
                    )}
                  </svg>

                  {activeCoord && (
                    <span
                      aria-hidden="true"
                      style={{
                        left: `${(activeCoord.x / chartModel.w) * 100}%`,
                        top: `${(activeCoord.y / chartModel.h) * 100}%`,
                        backgroundColor: activeConfig.color,
                        boxShadow: `0 0 0 5px color-mix(in srgb, ${activeConfig.color} 22%, transparent)`,
                      }}
                      className="pointer-events-none absolute w-2.5 h-2.5 rounded-full border-[1.5px] border-white -translate-x-1/2 -translate-y-1/2"
                    />
                  )}
                </div>
              </div>

              {/* Minimal Bottom X-Axis: 3 Clean Distance Anchors */}
              <div className="pl-11 pt-1.5 flex items-center justify-between text-[10px] font-semibold tabular-nums text-[#334155] dark:text-[#CBD5E1] select-none shrink-0">
                <span>{viewStartDistKm.toFixed(isZoomed ? 2 : 1)} km</span>
                <span>{viewMidDistKm.toFixed(isZoomed ? 2 : 1)} km</span>
                <span>{viewEndDistKm.toFixed(isZoomed ? 2 : 1)} km</span>
              </div>
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center text-xs text-slate-400">
              {lang === 'zh' ? '暂无详细波形数据' : 'No detailed telemetry data'}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
