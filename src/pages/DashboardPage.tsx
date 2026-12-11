import {
  CalendarDays,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  FileText,
  Flame,
  Gauge,
  Heart,
  Mountain,
  Trash2,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { AppIcon } from '@/src/components/AppIcon';
import { ErrorBoundary } from '@/src/components/ErrorBoundary';
import { InteractiveGpsMap } from '@/src/components/InteractiveGpsMap';
import {
  RoadBike3DHero,
  RoadBikeFallbackSvg,
  RoadBikeInfoLabel,
} from '@/src/components/RoadBike3DHero';
import { RideTelemetryCharts } from '@/src/components/RideTelemetryCharts';
import { RideZonesCard } from '@/src/components/RideZonesCard';
import type { Language, Translations } from '@/src/i18n/translations';
import type { AthleteThresholds } from '@/src/utils/rideAnalytics';
import type { BikeHeroMode, BikeHeroStyle, CustomBike3DSpec, RideRecord } from '@/src/types/ride';
import {
  computeRidingDaysSince,
  formatCadence,
  formatDeviceName,
  formatDistanceKm,
  formatDuration,
  formatElevation,
  formatHeartRate,
  formatPower,
  formatRideDisplayTitle,
  formatSpeedKmh,
  formatTimeOnly,
} from '@/src/utils/format';
import { useRideLocation } from '@/src/utils/geocode';

interface DashboardPageProps {
  rides: RideRecord[];
  latestRide: RideRecord | null;
  isProcessing: boolean;
  paused?: boolean;
  lang: Language;
  t: Translations;
  onImportFiles: (files: FileList | File[]) => void;
  onPickSmart: (inputEl: HTMLInputElement | null) => void;
  onScanFolder: () => void;
  onQuickUpload: (ride: RideRecord) => void;
  onInspectRide: (ride: RideRecord) => void;
  onDeleteRide: (rideId: string) => void;
  bikeHeroMode?: BikeHeroMode;
  customGlbId?: string | null;
  customBikeYawDeg?: number;
  customBikeImageUrl?: string | null;
  customBikeRawUrl?: string | null;
  customBikeStyle?: BikeHeroStyle;
  customBikeSensitivity?: number;
  customBikeSpec?: CustomBike3DSpec | null;
  customBikeFlipped?: boolean;
  customLogoUrl?: string | null;
  customModelText?: string | null;
  cyclingStartDate?: string | null;
  athleteThresholds?: AthleteThresholds;
}

function buildSmoothSvgCurve(
  points: { x: number; y: number }[],
  minY = 6,
  maxY = 52
): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M${points[0].x.toFixed(1)},${points[0].y.toFixed(1)}`;
  if (points.length === 2) {
    const [p0, p1] = points;
    const midX = (p0.x + p1.x) / 2;
    return `M${p0.x.toFixed(1)},${p0.y.toFixed(1)} C${midX.toFixed(1)},${p0.y.toFixed(1)} ${midX.toFixed(1)},${p1.y.toFixed(1)} ${p1.x.toFixed(1)},${p1.y.toFixed(1)}`;
  }

  const clampY = (y: number) => Math.max(minY, Math.min(maxY, y));
  let d = `M${points[0].x.toFixed(1)},${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = clampY(p1.y + (p2.y - p0.y) / 6);
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = clampY(p2.y - (p3.y - p1.y) / 6);

    d += ` C${cp1x.toFixed(1)},${cp1y.toFixed(1)} ${cp2x.toFixed(1)},${cp2y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
  }
  return d;
}

function splitDurationParts(totalSeconds: number | null | undefined): {
  hours: number | null;
  minutes: number;
} {
  if (!totalSeconds || totalSeconds <= 0) return { hours: null, minutes: 0 };
  const totalMins = Math.floor(totalSeconds / 60);
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  return { hours: h > 0 ? h : null, minutes: m };
}

function SwitcherRideRow({
  ride,
  selected,
  lang,
  t,
  onSelect,
  onDelete,
}: {
  ride: RideRecord;
  selected: boolean;
  lang: Language;
  t: Translations;
  onSelect: () => void;
  onDelete: () => void;
}) {
  const { displayText: locationText } = useRideLocation(
    ride.id,
    ride.parsedData?.gpsTrack ?? [],
    lang,
    {
      noLocation: t.detail.noLocation,
      resolvingLocation: t.detail.resolvingLocation,
    },
    true
  );

  return (
    <div
      className={`flex items-center gap-1 pr-1.5 rounded-xl transition-colors ${
        selected
          ? 'bg-[rgb(var(--accent-rgb)/0.12)] text-[var(--accent)]'
          : 'hover:bg-slate-100/90 dark:hover:bg-slate-800/80 text-[#1E222B] dark:text-slate-200'
      }`}
    >
      <button
        type="button"
        onClick={onSelect}
        className="min-w-0 flex-1 pl-3 pr-1 py-2.5 text-left cursor-pointer"
      >
        <div className="text-xs font-semibold truncate leading-snug">
          {formatRideDisplayTitle(ride, lang)}
        </div>
        <div className="text-[11px] tabular-nums text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-1 min-w-0 overflow-hidden whitespace-nowrap">
          <span className="shrink-0">
            {formatTimeOnly(ride.rideTime ?? ride.importedAt)} ·{' '}
            {formatDistanceKm(ride.distanceMeters)} ·
          </span>
          <span className="min-w-0 flex-1 truncate">{locationText}</span>
        </div>
      </button>

      {selected && <Check className="w-3.5 h-3.5 shrink-0 text-[var(--accent)]" strokeWidth={2.4} />}

      <button
        type="button"
        aria-label={lang === 'zh' ? '删除 FIT 文件' : 'Delete FIT file'}
        title={lang === 'zh' ? '删除 FIT 文件' : 'Delete FIT file'}
        onClick={(e) => {
          e.stopPropagation();
          onDelete();
        }}
        className="w-8 h-8 rounded-xl inline-flex items-center justify-center shrink-0 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
      >
        <Trash2 className="w-3.5 h-3.5" strokeWidth={2} />
      </button>
    </div>
  );
}

export function DashboardPage({
  rides,
  latestRide,
  isProcessing,
  paused = false,
  lang,
  t,
  onImportFiles,
  onPickSmart,
  onScanFolder,
  onQuickUpload,
  onInspectRide,
  onDeleteRide,
  bikeHeroMode = '3d',
  customGlbId = null,
  customBikeYawDeg = 0,
  customBikeImageUrl = null,
  customBikeRawUrl = null,
  customBikeStyle = 'cutout',
  customBikeSensitivity = 34,
  customBikeSpec = null,
  customBikeFlipped = false,
  customLogoUrl = null,
  customModelText = null,
  cyclingStartDate = null,
  athleteThresholds = {
    ftpWatts: 220,
    ftpSource: 'auto',
    maxHeartRateBpm: 197,
    maxHrSource: 'auto',
  },
}: DashboardPageProps) {
  const distSparkGradId = useId();
  const calSparkGradId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const switcherRef = useRef<HTMLDivElement | null>(null);
  const [displayedRideId, setDisplayedRideId] = useState<string | null>(latestRide?.id ?? null);
  const [switcherOpen, setSwitcherOpen] = useState(false);

  const prevLatestIdRef = useRef<string | null>(latestRide?.id ?? null);
  useEffect(() => {
    const nextLatestId = latestRide?.id ?? null;
    if (nextLatestId !== prevLatestIdRef.current) {
      prevLatestIdRef.current = nextLatestId;
      setDisplayedRideId(nextLatestId);
    } else if (!displayedRideId && nextLatestId) {
      setDisplayedRideId(nextLatestId);
    }
  }, [displayedRideId, latestRide?.id]);

  const activeRide =
    rides.find((r) => r.id === displayedRideId) ?? latestRide ?? null;

  // Default progress bar to the end ("拉满") so cumulative ride metrics display immediately
  const [activeTrackIndex, setActiveTrackIndex] = useState(() =>
    Math.max(0, (activeRide?.parsedData?.gpsTrack?.length ?? 1) - 1)
  );

  useEffect(() => {
    setActiveTrackIndex(
      Math.max(0, (activeRide?.parsedData?.gpsTrack?.length ?? 1) - 1)
    );
  }, [activeRide?.id, activeRide?.parsedData?.gpsTrack?.length]);

  useEffect(() => {
    if (!switcherOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (switcherRef.current && !switcherRef.current.contains(e.target as Node)) {
        setSwitcherOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [switcherOpen]);

  const ridingDays = useMemo(
    () => computeRidingDaysSince(cyclingStartDate),
    [cyclingStartDate]
  );

  const {
    totalDistanceMeters,
    totalMovingSeconds,
    totalAscentMeters,
    hasAnyAscent,
    totalCalories,
    hasAnyCalories,
    overallAvgSpeedMps,
    topSpeedMps,
    overallAvgHr,
  } = useMemo(() => {
    let dist = 0;
    let moving = 0;
    let ascent = 0;
    let anyAscent = false;
    let calories = 0;
    let anyCalories = false;
    let spdSum = 0;
    let spdCount = 0;
    let topSpd: number | null = null;
    let hrWeightedSum = 0;
    let hrWeightTotal = 0;

    for (const r of rides) {
      dist += r.distanceMeters ?? 0;
      moving += r.movingTimeSeconds ?? 0;
      const pd = r.parsedData;
      if (pd?.totalAscentMeters !== null && pd?.totalAscentMeters !== undefined) {
        ascent += pd.totalAscentMeters;
        anyAscent = true;
      }
      if (pd?.totalCalories !== null && pd?.totalCalories !== undefined) {
        calories += pd.totalCalories;
        anyCalories = true;
      }
      if (pd?.avgSpeedMps !== null && pd?.avgSpeedMps !== undefined) {
        spdSum += pd.avgSpeedMps;
        spdCount += 1;
      }
      if (pd?.maxSpeedMps !== null && pd?.maxSpeedMps !== undefined) {
        if (topSpd === null || pd.maxSpeedMps > topSpd) {
          topSpd = pd.maxSpeedMps;
        }
      }
      if (pd?.avgHeartRate !== null && pd?.avgHeartRate !== undefined) {
        const w = Math.max(1, r.movingTimeSeconds ?? 0);
        hrWeightedSum += pd.avgHeartRate * w;
        hrWeightTotal += w;
      }
    }

    const avgSpd =
      moving > 0 && dist > 0
        ? dist / moving
        : spdCount > 0
        ? spdSum / spdCount
        : null;

    return {
      totalDistanceMeters: dist,
      totalMovingSeconds: moving,
      totalAscentMeters: ascent,
      hasAnyAscent: anyAscent,
      totalCalories: calories,
      hasAnyCalories: anyCalories,
      overallAvgSpeedMps: avgSpd,
      topSpeedMps: topSpd,
      overallAvgHr: hrWeightTotal > 0 ? hrWeightedSum / hrWeightTotal : null,
    };
  }, [rides]);

  const p = activeRide?.parsedData;
  const avgSpeedKmh =
    p?.avgSpeedMps !== null && p?.avgSpeedMps !== undefined ? p.avgSpeedMps * 3.6 : null;
  const deviceLabel = formatDeviceName(p?.manufacturer, p?.productName, lang);
  const { displayText: rideLocationText, hasGps } = useRideLocation(
    activeRide?.id,
    p?.gpsTrack ?? [],
    lang,
    {
      noLocation: t.detail.noLocation,
      resolvingLocation: t.detail.resolvingLocation,
    }
  );

  // Real ride-over-ride distance delta when >= 2 rides exist
  const distanceDeltaPct = useMemo(() => {
    if (rides.length < 2) return null;
    const latestD = rides[0].distanceMeters;
    const prevD = rides[1].distanceMeters;
    if (!latestD || !prevD || prevD <= 0) return null;
    return ((latestD - prevD) / prevD) * 100;
  }, [rides]);

  // Real distance sparkline curve derived from recent 3 rides comparison (or active GPS speed for single ride)
  const distanceSpark = useMemo(() => {
    const w = 180;
    const h = 58;
    if (rides.length === 0) return null;

    let series: number[] = [];
    const isMultiRide = rides.length >= 2;
    if (isMultiRide) {
      series = rides
        .slice(0, 3)
        .reverse()
        .map((r) => Math.max(0, (r.distanceMeters ?? 0) / 1000));
    } else {
      const track = rides[0].parsedData?.gpsTrack ?? [];
      const speeds = track
        .map((pt) => pt.speed)
        .filter((v): v is number => v !== null && Number.isFinite(v) && v >= 0);
      if (speeds.length >= 4) {
        const samples = 10;
        for (let i = 0; i < samples; i++) {
          const idx = Math.min(
            speeds.length - 1,
            Math.round((i / (samples - 1)) * (speeds.length - 1))
          );
          series.push(speeds[idx] * 3.6);
        }
      } else {
        const d = Math.max(1, (rides[0].distanceMeters ?? 1000) / 1000);
        series = [d * 0.25, d * 0.5, d * 0.78, d];
      }
    }

    const min = Math.min(...series);
    const max = Math.max(...series);
    const span = max - min;
    const pts = series.map((val, idx) => {
      const x = series.length > 1 ? (idx / (series.length - 1)) * w : w;
      const norm = span > 0.001 ? (val - min) / span : 0.5;
      const y = h - 10 - norm * (h - 20);
      return { x, y };
    });

    const linePath = buildSmoothSvgCurve(pts);
    const last = pts[pts.length - 1];
    const areaPath = `${linePath} L${w},${h} L0,${h} Z`;
    return { linePath, areaPath, last, pts, isMultiRide };
  }, [rides]);

  // Proportional thermal burn gauge ratio for Total Calories card (0..1)
  const calorieBurnRatio = useMemo(() => {
    if (!hasAnyCalories || totalCalories <= 0) return 0;
    const benchmark = Math.max(1500, rides.length * 600);
    return Math.min(1, Math.max(0.16, totalCalories / benchmark));
  }, [hasAnyCalories, rides.length, totalCalories]);

  // Duration ascending bars (7 pill bars transitioning peach -> vivid orange)
  const durationBarHeights = useMemo(() => {
    if (rides.length === 0) return [18, 22, 26, 30, 34, 38, 42];
    if (rides.length >= 4) {
      const recent = rides
        .slice(0, 7)
        .reverse()
        .map((r) => Math.max(60, r.movingTimeSeconds ?? 60));
      const maxS = Math.max(...recent);
      const padded =
        recent.length < 7
          ? [...Array(7 - recent.length).fill(recent[0] * 0.45), ...recent]
          : recent;
      return padded.map((s) => Math.round(18 + (s / maxS) * 76));
    }
    return [18, 26, 36, 48, 62, 78, 96];
  }, [rides]);

  const durationParts = splitDurationParts(rides.length > 0 ? totalMovingSeconds : null);

  const bottomKpiCards = [
    {
      label: t.dashboard.totalAscent,
      value: hasAnyAscent ? String(Math.round(totalAscentMeters)) : '— —',
      unit: 'm',
      isEmpty: !hasAnyAscent,
      highlightOrange: false,
      Icon: Mountain,
      iconClass: 'text-[#FF5722]',
    },
    {
      label: t.dashboard.overallAvgSpeed,
      value: overallAvgSpeedMps !== null ? (overallAvgSpeedMps * 3.6).toFixed(1) : '— —',
      unit: 'km/h',
      isEmpty: overallAvgSpeedMps === null,
      highlightOrange: false,
      Icon: Gauge,
      iconClass: 'text-[#2563EB]',
    },
    {
      label: t.dashboard.overallMaxSpeed,
      value: topSpeedMps !== null ? (topSpeedMps * 3.6).toFixed(1) : '— —',
      unit: 'km/h',
      isEmpty: topSpeedMps === null,
      highlightOrange: false,
      Icon: Gauge,
      iconClass: 'text-[#16A34A]',
    },
    {
      label: t.dashboard.overallAvgHr,
      value: overallAvgHr !== null ? String(Math.round(overallAvgHr)) : '— —',
      unit: 'bpm',
      isEmpty: overallAvgHr === null,
      highlightOrange: false,
      Icon: Heart,
      iconClass: 'text-[#9333EA]',
    },
    {
      label: t.dashboard.totalFiles,
      value: String(rides.length),
      unit: '',
      isEmpty: false,
      highlightOrange: false,
      Icon: FileText,
      iconClass: 'text-[#0D9488]',
    },
    {
      label: t.dashboard.pendingQueue,
      value: String(ridingDays),
      unit: lang === 'zh' ? '天' : 'd',
      isEmpty: false,
      highlightOrange: false,
      Icon: CalendarDays,
      iconClass: 'text-[var(--accent)]',
    },
  ];

  const rawActiveMetrics = activeRide
    ? [
        { label: t.dashboard.distance, value: formatDistanceKm(activeRide.distanceMeters) },
        { label: t.dashboard.duration, value: formatDuration(activeRide.movingTimeSeconds) },
        { label: t.dashboard.avgSpeed, value: formatSpeedKmh(p?.avgSpeedMps) },
        { label: t.dashboard.maxSpeed, value: formatSpeedKmh(p?.maxSpeedMps) },
        { label: t.dashboard.avgHr, value: formatHeartRate(p?.avgHeartRate) },
        { label: t.dashboard.maxHr, value: formatHeartRate(p?.maxHeartRate) },
        { label: t.dashboard.avgCadence, value: formatCadence(p?.avgCadence) },
        { label: t.dashboard.avgPower, value: formatPower(p?.avgPower) },
        { label: t.dashboard.maxPower, value: formatPower(p?.maxPower) },
        { label: t.dashboard.ascent, value: formatElevation(p?.totalAscentMeters) },
        {
          label: t.dashboard.calories,
          value:
            p?.totalCalories !== null && p?.totalCalories !== undefined
              ? `${p.totalCalories} kcal`
              : '—',
        },
        {
          label: t.dashboard.temperature,
          value:
            p?.avgTemperatureC !== null && p?.avgTemperatureC !== undefined
              ? `${Math.round(p.avgTemperatureC)} °C`
              : '—',
        },
      ]
    : [];

  const activeMetrics = [
    ...rawActiveMetrics.filter((m) => m.value !== '—'),
    ...rawActiveMetrics.filter((m) => m.value === '—'),
  ];

  return (
    <div className="space-y-4 sm:space-y-5">
      <input
        ref={fileInputRef}
        type="file"
        accept=".fit,.FIT,application/octet-stream"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files) {
            onImportFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {/* Interactive 3D Road Bike Stage */}
      <ErrorBoundary
        fallback={
          <div className="relative w-full overflow-hidden select-none pb-0">
            <div className="w-full max-w-[780px] mx-auto h-[230px] sm:h-[300px] lg:h-[330px] flex items-center justify-center overflow-hidden">
              <RoadBikeFallbackSvg />
            </div>
            <div className="relative z-10 max-w-full">
              <RoadBikeInfoLabel lang={lang} logoSrc={customLogoUrl} modelText={customModelText} />
            </div>
          </div>
        }
      >
        <RoadBike3DHero
          speedKmh={avgSpeedKmh}
          lang={lang}
          paused={paused}
          bikeHeroMode={bikeHeroMode}
          customGlbId={customGlbId}
          customBikeYawDeg={customBikeYawDeg}
          customBikeImageUrl={customBikeImageUrl}
          customBikeRawUrl={customBikeRawUrl}
          customBikeStyle={customBikeStyle}
          customBikeSensitivity={customBikeSensitivity}
          customBikeSpec={customBikeSpec}
          customBikeFlipped={customBikeFlipped}
          customLogoUrl={customLogoUrl}
          customModelText={customModelText}
        />
      </ErrorBoundary>

      {/* Bento Top 3 Telemetry Cards (matching UI design reference) */}
      <section className="grid grid-cols-[1.12fr_1fr] lg:grid-cols-[1.15fr_1fr] gap-2 sm:gap-3 items-stretch">
        {/* Left Tall Featured Card: Total Distance */}
        <div
          style={{
            backgroundImage:
              'linear-gradient(to bottom right, rgba(255,255,255,0.78), rgba(255,255,255,0.58), rgb(var(--accent-rgb) / 0.14))',
          }}
          className="row-span-2 rounded-[22px] px-3.5 py-2.5 sm:px-4 sm:py-3 dark:!bg-none dark:bg-gradient-to-br dark:from-[#1B2029]/75 dark:via-[#161A22]/65 dark:to-[#241915]/70 backdrop-blur-2xl backdrop-saturate-150 border border-white/85 dark:border-white/[0.14] ring-1 ring-inset ring-white/60 dark:ring-white/[0.06] shadow-[0_10px_28px_rgba(15,23,42,0.06),inset_0_1px_1px_rgba(255,255,255,0.9)] dark:shadow-[0_10px_28px_rgba(0,0,0,0.32),inset_0_1px_0_rgba(255,255,255,0.08)] flex flex-col justify-between min-h-[144px] sm:min-h-[162px] overflow-hidden relative"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-3 top-0 h-px bg-gradient-to-r from-transparent via-white to-transparent opacity-90 dark:opacity-25"
          />
          <div>
            <div className="flex items-center gap-1.5 text-[#525866] dark:text-slate-400">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 text-[var(--accent)]"
                aria-hidden="true"
              >
                <circle cx="5.5" cy="17.5" r="2.5" stroke="currentColor" strokeWidth="2" />
                <circle cx="18.5" cy="6.5" r="2.5" stroke="currentColor" strokeWidth="2" />
                <path
                  d="M7.5 15.8C9.5 11.5 14.5 13 16.8 8.3"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
              <span className="text-xs sm:text-sm font-medium whitespace-nowrap">
                {t.dashboard.totalDistance}
              </span>
            </div>

            <div className="mt-1.5 sm:mt-2 flex items-baseline gap-1 whitespace-nowrap">
              <span
                className={`tabular-nums text-[26px] sm:text-[34px] font-extrabold tracking-tight leading-none ${
                  rides.length > 0
                    ? 'text-[#15181E] dark:text-white'
                    : 'text-slate-300 dark:text-slate-600'
                }`}
              >
                {rides.length > 0 ? (totalDistanceMeters / 1000).toFixed(2) : '— —'}
              </span>
              {rides.length > 0 && (
                <span className="text-xs sm:text-sm font-medium text-[#5E6472] dark:text-slate-400 leading-none">
                  km
                </span>
              )}
            </div>

            <div className="mt-1 sm:mt-1.5 flex items-center gap-1.5 text-[11px] sm:text-xs font-medium whitespace-nowrap">
              {distanceDeltaPct !== null ? (
                <>
                  {distanceDeltaPct >= 0 ? (
                    <TrendingUp className="w-3.5 h-3.5 text-[#16A34A] shrink-0" strokeWidth={2.2} />
                  ) : (
                    <TrendingDown className="w-3.5 h-3.5 text-amber-500 shrink-0" strokeWidth={2.2} />
                  )}
                  <span
                    className={`tabular-nums font-semibold ${
                      distanceDeltaPct >= 0 ? 'text-[#16A34A]' : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {distanceDeltaPct >= 0 ? '+' : ''}
                    {distanceDeltaPct.toFixed(1)}%
                  </span>
                  <span className="text-[#7B818E] dark:text-slate-400">
                    {lang === 'zh' ? '较上次' : 'vs last'}
                  </span>
                </>
              ) : (
                <span className="text-[#7B818E] dark:text-slate-400">
                  {rides.length === 1
                    ? lang === 'zh'
                      ? '已记录 1 次骑行'
                      : '1 ride logged'
                    : lang === 'zh'
                    ? '导入 FIT 后统计'
                    : 'Import FIT to track'}
                </span>
              )}
            </div>
          </div>

          {/* Glowing Theme-Tinted Area Sparkline (Recent 3 Rides Comparison) */}
          <div className="mt-2 px-1.5">
            {distanceSpark ? (
              <div className="relative w-full">
                <svg
                  viewBox="0 0 180 58"
                  preserveAspectRatio="none"
                  className="w-full h-10 sm:h-12 block overflow-visible"
                  aria-hidden="true"
                >
                  <defs>
                    <linearGradient id={distSparkGradId} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" style={{ stopColor: 'var(--accent)' }} stopOpacity="0.28" />
                      <stop offset="100%" style={{ stopColor: 'var(--accent)' }} stopOpacity="0.02" />
                    </linearGradient>
                  </defs>
                  <path d={distanceSpark.areaPath} fill={`url(#${distSparkGradId})`} />
                  <path
                    d={distanceSpark.linePath}
                    fill="none"
                    stroke="var(--accent)"
                    strokeWidth="2.4"
                    vectorEffect="non-scaling-stroke"
                    strokeLinecap="round"
                  />
                </svg>
                {distanceSpark.isMultiRide &&
                  distanceSpark.pts.slice(0, -1).map((pt, idx) => (
                    <span
                      key={idx}
                      aria-hidden="true"
                      className="pointer-events-none absolute w-2 h-2 rounded-full bg-white dark:bg-[#161A22] border-2 border-[var(--accent)] -translate-x-1/2 -translate-y-1/2"
                      style={{
                        left: `${(pt.x / 180) * 100}%`,
                        top: `${(pt.y / 58) * 100}%`,
                      }}
                    />
                  ))}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute w-2.5 h-2.5 rounded-full bg-[var(--accent)] ring-4 ring-[rgb(var(--accent-rgb)/0.2)] border-[1.5px] border-white -translate-x-1/2 -translate-y-1/2"
                  style={{
                    left: `${(distanceSpark.last.x / 180) * 100}%`,
                    top: `${(distanceSpark.last.y / 58) * 100}%`,
                  }}
                />
              </div>
            ) : (
              <svg
                viewBox="0 0 180 58"
                preserveAspectRatio="none"
                className="w-full h-10 sm:h-12 block"
                aria-hidden="true"
              >
                <line
                  x1="0"
                  y1="44"
                  x2="180"
                  y2="44"
                  stroke="#E5DFDC"
                  strokeWidth="1.5"
                  vectorEffect="non-scaling-stroke"
                  strokeDasharray="4 4"
                />
              </svg>
            )}
          </div>
        </div>

        {/* Top-Right Card 1: Total Time */}
        <div className="relative overflow-hidden rounded-[20px] px-3 py-2 sm:px-3.5 sm:py-2.5 bg-white/60 dark:bg-[#171B23]/65 backdrop-blur-2xl backdrop-saturate-150 border border-white/85 dark:border-white/[0.12] ring-1 ring-inset ring-white/55 dark:ring-white/[0.05] shadow-[0_8px_22px_rgba(15,23,42,0.05),inset_0_1px_1px_rgba(255,255,255,0.85)] dark:shadow-[0_8px_22px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.07)] flex flex-col justify-between min-h-[68px] sm:min-h-[75px]">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-3 top-0 h-px bg-gradient-to-r from-transparent via-white to-transparent opacity-90 dark:opacity-25"
          />
          <div>
            <div className="flex items-center gap-1.5 text-[#525866] dark:text-slate-400">
              <Clock className="w-3.5 h-3.5 shrink-0 text-[var(--accent)]" strokeWidth={2.1} />
              <span className="text-xs sm:text-sm font-medium whitespace-nowrap">
                {t.dashboard.totalTime}
              </span>
            </div>

            <div className="mt-1 flex items-baseline gap-0.5 whitespace-nowrap tabular-nums">
              {rides.length > 0 ? (
                <>
                  {durationParts.hours !== null && (
                    <>
                      <span className="text-[19px] sm:text-[24px] font-extrabold tracking-tight text-[#15181E] dark:text-white leading-none">
                        {durationParts.hours}
                      </span>
                      <span className="text-[11px] sm:text-xs font-semibold text-[#3B404B] dark:text-slate-300 mr-1">
                        h
                      </span>
                    </>
                  )}
                  <span className="text-[19px] sm:text-[24px] font-extrabold tracking-tight text-[#15181E] dark:text-white leading-none">
                    {durationParts.minutes}
                  </span>
                  <span className="text-[11px] sm:text-xs font-semibold text-[#3B404B] dark:text-slate-300">
                    m
                  </span>
                </>
              ) : (
                <span className="text-[19px] sm:text-[24px] font-extrabold tracking-tight text-slate-300 dark:text-slate-600 leading-none">
                  — —
                </span>
              )}
            </div>
          </div>

          {/* 7 Ascending Theme-Tinted Pill Bars */}
          <div className="mt-1.5 px-1 flex items-end justify-between gap-2 h-5 sm:h-6" aria-hidden="true">
            {durationBarHeights.map((pct, i) => {
              const opacities = [0.18, 0.3, 0.42, 0.56, 0.7, 0.84, 1];
              return (
                <span
                  key={i}
                  className="flex-1 rounded-t-[5px] rounded-b-[2px] bg-[var(--accent)]"
                  style={{
                    height: `${Math.max(18, Math.min(100, pct))}%`,
                    opacity: opacities[i],
                  }}
                />
              );
            })}
          </div>
        </div>

        {/* Top-Right Card 2: Total Calories */}
        <div className="relative overflow-hidden rounded-[20px] px-3 py-2 sm:px-3.5 sm:py-2.5 bg-white/60 dark:bg-[#171B23]/65 backdrop-blur-2xl backdrop-saturate-150 border border-white/85 dark:border-white/[0.12] ring-1 ring-inset ring-white/55 dark:ring-white/[0.05] shadow-[0_8px_22px_rgba(15,23,42,0.05),inset_0_1px_1px_rgba(255,255,255,0.85)] dark:shadow-[0_8px_22px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.07)] flex flex-col justify-between min-h-[68px] sm:min-h-[75px]">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-3 top-0 h-px bg-gradient-to-r from-transparent via-white to-transparent opacity-90 dark:opacity-25"
          />
          <div>
            <div className="flex items-center gap-1.5 text-[#525866] dark:text-slate-400">
              <Flame className="w-3.5 h-3.5 shrink-0 text-[var(--accent)]" strokeWidth={2.1} />
              <span className="text-xs sm:text-sm font-medium whitespace-nowrap">
                {t.dashboard.totalCalories}
              </span>
            </div>

            <div className="mt-1 flex items-baseline gap-1 whitespace-nowrap tabular-nums">
              <span
                className={`text-[19px] sm:text-[24px] font-extrabold tracking-tight leading-none ${
                  hasAnyCalories
                    ? 'text-[#15181E] dark:text-white'
                    : 'text-slate-300 dark:text-slate-600'
                }`}
              >
                {hasAnyCalories ? Math.round(totalCalories) : '— —'}
              </span>
              {hasAnyCalories && (
                <span className="text-[11px] sm:text-xs font-medium text-[#5E6472] dark:text-slate-400">
                  kcal
                </span>
              )}
            </div>
          </div>

          <div className="mt-2 px-0.5">
            <svg
              viewBox="0 0 180 20"
              preserveAspectRatio="none"
              className="w-full h-5 sm:h-6 block"
              aria-hidden="true"
            >
              <defs>
                <linearGradient
                  id={calSparkGradId}
                  gradientUnits="userSpaceOnUse"
                  x1="5"
                  y1="0"
                  x2="175"
                  y2="0"
                >
                  <stop offset="0%" style={{ stopColor: 'var(--accent-light)' }} />
                  <stop offset="100%" style={{ stopColor: 'var(--accent)' }} />
                </linearGradient>
              </defs>
              <line
                x1="5"
                y1="10"
                x2="175"
                y2="10"
                stroke="var(--accent)"
                strokeOpacity="0.14"
                strokeWidth="8"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
              {calorieBurnRatio > 0 && (
                <line
                  x1="5"
                  y1="10"
                  x2={5 + 170 * calorieBurnRatio}
                  y2="10"
                  stroke={`url(#${calSparkGradId})`}
                  strokeWidth="8"
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
              )}
            </svg>
          </div>
        </div>
      </section>

      {/* Bottom 6 Compact Bento KPI Cards (2x3 on mobile, 6-up on desktop) */}
      <section className="grid grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3">
        {bottomKpiCards.map(({ label, value, unit, isEmpty, highlightOrange, Icon, iconClass }) => (
          <div
            key={label}
            className="relative overflow-hidden rounded-[20px] px-3 py-3 sm:px-4 sm:py-3.5 bg-white/60 dark:bg-[#171B23]/65 backdrop-blur-2xl backdrop-saturate-150 border border-white/85 dark:border-white/[0.12] ring-1 ring-inset ring-white/55 dark:ring-white/[0.05] shadow-[0_8px_20px_rgba(15,23,42,0.045),inset_0_1px_1px_rgba(255,255,255,0.85)] dark:shadow-[0_8px_20px_rgba(0,0,0,0.26),inset_0_1px_0_rgba(255,255,255,0.07)] transition-all hover:bg-white/75 dark:hover:bg-[#1B202A]/75 text-left"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-3 top-0 h-px bg-gradient-to-r from-transparent via-white to-transparent opacity-90 dark:opacity-25"
            />
            <div className="flex items-center gap-1.5 text-[#525866] dark:text-slate-400">
              <Icon className={`w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 ${iconClass}`} strokeWidth={2.1} />
              <span className="text-[11px] sm:text-xs font-medium whitespace-nowrap truncate">
                {label}
              </span>
            </div>

            <div className="mt-2 sm:mt-2.5 flex items-baseline gap-1 whitespace-nowrap">
              <span
                className={`tabular-nums text-[19px] sm:text-[23px] font-bold tracking-tight leading-none ${
                  isEmpty
                    ? 'text-[#7A808D] dark:text-slate-500'
                    : highlightOrange
                    ? 'text-[var(--accent)]'
                    : 'text-[#15181E] dark:text-white'
                }`}
              >
                {value}
              </span>
              {unit && (
                <span className="text-[10px] sm:text-xs font-medium text-[#7B818E] dark:text-slate-400 leading-none">
                  {unit}
                </span>
              )}
            </div>
          </div>
        ))}
      </section>

      {/* Action Row (Import FIT, Scan Folder, Switch FIT Dropdown) */}
      <section className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-2.5 relative">
        <button
          type="button"
          disabled={isProcessing}
          onClick={() => onPickSmart(fileInputRef.current)}
          className="min-h-[44px] px-2 sm:px-5 py-2 rounded-2xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-60 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center shadow-[0_4px_14px_rgb(var(--accent-rgb)/0.22)] transition-colors cursor-pointer whitespace-nowrap"
        >
          <span>{t.dashboard.pickFit}</span>
        </button>

        <button
          type="button"
          disabled={isProcessing}
          onClick={onScanFolder}
          className="min-h-[44px] px-2 sm:px-5 py-2 rounded-2xl bg-white/95 dark:bg-[#14181F] border border-white/90 dark:border-slate-800 shadow-[0_4px_14px_rgba(15,23,42,0.035)] dark:shadow-none hover:bg-white dark:hover:bg-slate-800/80 text-[#2A2D34] dark:text-slate-200 text-xs sm:text-sm font-medium inline-flex items-center justify-center transition-colors cursor-pointer whitespace-nowrap"
        >
          <span>{t.dashboard.scanFolder}</span>
        </button>

        <div ref={switcherRef} className="relative min-w-0">
          <button
            type="button"
            disabled={rides.length === 0}
            onClick={() => setSwitcherOpen((o) => !o)}
            aria-haspopup="listbox"
            aria-expanded={switcherOpen}
            className={`w-full min-h-[44px] px-2 sm:px-4 py-2 rounded-2xl bg-white/95 dark:bg-[#14181F] border shadow-[0_4px_14px_rgba(15,23,42,0.035)] dark:shadow-none hover:bg-white dark:hover:bg-slate-800/80 disabled:opacity-50 text-[#2A2D34] dark:text-slate-200 text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-1 sm:gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
              switcherOpen
                ? 'border-[rgb(var(--accent-rgb)/0.55)] ring-2 ring-[rgb(var(--accent-rgb)/0.2)]'
                : 'border-white/90 dark:border-slate-800'
            }`}
          >
            <span>{t.dashboard.switchFit}</span>
            <ChevronDown
              className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform duration-200 ${
                switcherOpen ? 'rotate-180' : ''
              }`}
              strokeWidth={2}
            />
          </button>

          <AnimatePresence>
            {switcherOpen && (
              <motion.div
                role="listbox"
                initial={{ opacity: 0, y: -6, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -4, scale: 0.96 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                className="absolute right-0 sm:left-0 sm:right-auto mt-2 w-[340px] sm:w-[390px] max-w-[calc(100vw-2rem)] z-30 rounded-2xl bg-white/96 dark:bg-[#161B23]/96 backdrop-blur-xl border border-black/[0.07] dark:border-slate-700/80 shadow-[0_14px_38px_rgba(15,23,42,0.14)] dark:shadow-[0_18px_44px_rgba(0,0,0,0.55)] p-1.5 max-h-80 overflow-y-auto space-y-0.5"
              >
                {rides.length === 0 ? (
                  <div className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400 text-center">
                    {t.dashboard.noSwitchFit}
                  </div>
                ) : (
                  rides.map((r) => (
                    <SwitcherRideRow
                      key={r.id}
                      ride={r}
                      selected={r.id === activeRide?.id}
                      lang={lang}
                      t={t}
                      onSelect={() => {
                        setDisplayedRideId(r.id);
                        setSwitcherOpen(false);
                      }}
                      onDelete={() => {
                        if (displayedRideId === r.id) {
                          setDisplayedRideId(null);
                        }
                        onDeleteRide(r.id);
                        if (rides.length <= 1) {
                          setSwitcherOpen(false);
                        }
                      }}
                    />
                  ))
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </section>

      {/* Active FIT Ride Showcase Module (Standalone White Rounded Card) */}
      {activeRide ? (
        <>
          <section className="relative z-10 rounded-[26px] overflow-hidden bg-white dark:bg-[#14181F] opacity-100 border border-black/[0.06] dark:border-slate-800/90 shadow-[0_8px_28px_rgba(15,23,42,0.07)] dark:shadow-none flex flex-col">
            {/* Clean Date-based Title + Pill Details Button */}
            <div className="relative z-10 px-4 sm:px-5 pt-4 pb-3 bg-white dark:bg-[#14181F] opacity-100 flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h2 className="text-[17px] sm:text-xl font-bold text-[#111827] dark:text-white leading-snug tracking-tight">
                  {formatRideDisplayTitle(activeRide, lang)}
                </h2>
                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] sm:text-xs tabular-nums text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  <span className="whitespace-nowrap">{deviceLabel}</span>
                  {hasGps && (
                    <span className="text-[#3B404B] dark:text-slate-300">
                      {rideLocationText}
                    </span>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => onInspectRide(activeRide)}
                aria-label={t.dashboard.fullData}
                title={t.dashboard.fullData}
                className="w-9 h-9 -mr-1 rounded-full text-[var(--accent)] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] inline-flex items-center justify-center transition-colors active:scale-95 cursor-pointer shrink-0"
              >
                <motion.span
                  aria-hidden="true"
                  animate={{ x: [0, 3.5, 0, 2.5, 0] }}
                  transition={{
                    duration: 1.5,
                    repeat: Infinity,
                    repeatDelay: 1.4,
                    ease: 'easeInOut',
                  }}
                  className="inline-flex items-center justify-center"
                >
                  <ChevronRight className="w-5 h-5" strokeWidth={2.4} />
                </motion.span>
              </button>
            </div>

            <InteractiveGpsMap
              points={p?.gpsTrack ?? []}
              heightClass="h-[235px] sm:h-[310px]"
              emptyLabel={t.detail.noGps}
              lang={lang}
              interactive
              variant="showcase"
              activeIndex={activeTrackIndex}
              onChangeActiveIndex={setActiveTrackIndex}
              rideSummary={{
                distanceMeters: activeRide.distanceMeters,
                movingTimeSeconds: activeRide.movingTimeSeconds,
                avgSpeedMps: p?.avgSpeedMps,
                maxSpeedMps: p?.maxSpeedMps,
                totalAscentMeters: p?.totalAscentMeters,
                totalCalories: p?.totalCalories,
                avgHeartRate: p?.avgHeartRate,
                avgPower: p?.avgPower,
                avgCadence: p?.avgCadence,
              }}
            />
          </section>

          {/* Ride Telemetry Charts, Power/HR Zones, Extended Metrics & Strava Upload CTA */}
          <section className="p-0 bg-transparent border-0 shadow-none flex flex-col gap-4">
            <RideTelemetryCharts
              points={p?.gpsTrack ?? []}
              lang={lang}
              activeIndex={activeTrackIndex}
              onChangeActiveIndex={setActiveTrackIndex}
              chartKey={`dash-${activeRide.id}`}
            />

            <RideZonesCard
              ride={activeRide}
              thresholds={athleteThresholds}
              lang={lang}
              t={t}
            />

            {/* Expanded 12-Type Cycling Metrics Grid — populated first, missing ('—') last */}
            <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-2 sm:gap-3 pt-0.5">
              {activeMetrics.map((m) => {
                const isEmpty = m.value === '—';
                return (
                  <div
                    key={m.label}
                    className="px-2.5 py-2.5 sm:px-3 sm:py-2.5 rounded-2xl bg-white/95 dark:bg-[#14181F] border border-black/[0.05] dark:border-slate-800/80 shadow-[0_2px_10px_rgba(15,23,42,0.03)] dark:shadow-none"
                  >
                    <div className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {m.label}
                    </div>
                    <div
                      className={`tabular-nums text-[12px] sm:text-sm font-semibold mt-0.5 whitespace-nowrap ${
                        isEmpty
                          ? 'text-slate-300 dark:text-slate-600'
                          : 'text-[#15181E] dark:text-white'
                      }`}
                    >
                      {m.value}
                    </div>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => onQuickUpload(activeRide)}
              className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-[0_4px_14px_rgb(var(--accent-rgb)/0.22)] transition-colors cursor-pointer"
            >
              <AppIcon name="cloud_upload" filled className="text-[19px]" />
              <span>{t.dashboard.uploadToStrava}</span>
            </button>
          </section>
        </>
      ) : (
        <section
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (e.dataTransfer.files.length > 0) {
              onImportFiles(e.dataTransfer.files);
            }
          }}
          className="p-7 sm:p-12 rounded-[24px] bg-white/95 dark:bg-[#14181F] border border-dashed border-slate-300 dark:border-slate-700 shadow-[0_6px_22px_rgba(15,23,42,0.03)] dark:shadow-none text-center space-y-4"
        >
          <div className="w-12 h-12 rounded-2xl bg-[rgb(var(--accent-rgb)/0.1)] text-[var(--accent)] flex items-center justify-center mx-auto">
            <AppIcon name="cloud_upload" filled className="text-[26px]" />
          </div>
          <div className="max-w-md mx-auto space-y-1">
            <h2 className="text-lg sm:text-xl font-bold text-[#15181E] dark:text-white">
              {t.dashboard.emptyTitle}
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              {t.dashboard.emptyDesc}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => onPickSmart(fileInputRef.current)}
              className="min-h-[48px] px-6 py-2.5 rounded-2xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white font-semibold text-sm inline-flex items-center justify-center shadow-[0_4px_14px_rgb(var(--accent-rgb)/0.22)] transition-colors cursor-pointer"
            >
              <span>{t.dashboard.importLocalBtn}</span>
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
