import { Check, ChevronDown, ChevronRight, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { AppIcon } from '@/src/components/AppIcon';
import { ErrorBoundary } from '@/src/components/ErrorBoundary';
import { InteractiveGpsMap } from '@/src/components/InteractiveGpsMap';
import {
  RoadBike3DHero,
  RoadBikeFallbackSvg,
  RoadBikeInfoLabel,
} from '@/src/components/RoadBike3DHero';
import { RideTelemetryCharts } from '@/src/components/RideTelemetryCharts';
import type { Language, Translations } from '@/src/i18n/translations';
import type { RideRecord } from '@/src/types/ride';
import {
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
  isUploadPending,
} from '@/src/utils/format';
import { useRideLocation } from '@/src/utils/geocode';

interface DashboardPageProps {
  rides: RideRecord[];
  latestRide: RideRecord | null;
  isProcessing: boolean;
  lang: Language;
  t: Translations;
  onImportFiles: (files: FileList | File[]) => void;
  onPickSmart: (inputEl: HTMLInputElement | null) => void;
  onScanFolder: () => void;
  onQuickUpload: (ride: RideRecord) => void;
  onInspectRide: (ride: RideRecord) => void;
  onDeleteRide: (rideId: string) => void;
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
    }
  );

  return (
    <div
      className={`flex items-center gap-1 pr-2 transition-colors ${
        selected
          ? 'bg-[#FC4C02]/10 text-[#FC4C02]'
          : 'hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-800 dark:text-slate-200'
      }`}
    >
      <button
        type="button"
        onClick={onSelect}
        className="min-w-0 flex-1 pl-3.5 pr-1 py-2.5 text-left cursor-pointer"
      >
        <div className="text-xs font-semibold truncate leading-snug">
          {formatRideDisplayTitle(ride, lang)}
        </div>
        <div className="text-[11px] tabular-nums text-slate-500 dark:text-slate-400 mt-0.5 truncate">
          {formatTimeOnly(ride.rideTime ?? ride.importedAt)} ·{' '}
          {formatDistanceKm(ride.distanceMeters)} · {locationText}
        </div>
      </button>

      {selected && <Check className="w-3.5 h-3.5 shrink-0 text-[#FC4C02]" />}

      <button
        type="button"
        aria-label={lang === 'zh' ? '删除 FIT 文件' : 'Delete FIT file'}
        title={lang === 'zh' ? '删除 FIT 文件' : 'Delete FIT file'}
        onClick={(e) => {
          e.stopPropagation();
          onDelete();
        }}
        className="w-8 h-8 rounded-lg inline-flex items-center justify-center shrink-0 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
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
  lang,
  t,
  onImportFiles,
  onPickSmart,
  onScanFolder,
  onQuickUpload,
  onInspectRide,
  onDeleteRide,
}: DashboardPageProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const switcherRef = useRef<HTMLDivElement | null>(null);
  const [displayedRideId, setDisplayedRideId] = useState<string | null>(latestRide?.id ?? null);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [activeTrackIndex, setActiveTrackIndex] = useState(0);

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

  useEffect(() => {
    setActiveTrackIndex(0);
  }, [activeRide?.id]);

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

  const totalDistanceMeters = rides.reduce((sum, r) => sum + (r.distanceMeters ?? 0), 0);
  const totalMovingSeconds = rides.reduce((sum, r) => sum + (r.movingTimeSeconds ?? 0), 0);
  const totalAscentMeters = rides.reduce(
    (sum, r) => sum + (r.parsedData?.totalAscentMeters ?? 0),
    0
  );
  const hasAnyAscent = rides.some(
    (r) =>
      r.parsedData?.totalAscentMeters !== null &&
      r.parsedData?.totalAscentMeters !== undefined
  );
  const pendingCount = rides.filter((r) => isUploadPending(r.status)).length;
  const totalCalories = rides.reduce(
    (sum, r) => sum + (r.parsedData?.totalCalories ?? 0),
    0
  );
  const hasAnyCalories = rides.some(
    (r) =>
      r.parsedData?.totalCalories !== null &&
      r.parsedData?.totalCalories !== undefined
  );

  const ridesWithSpeed = rides.filter(
    (r) =>
      r.parsedData?.avgSpeedMps !== null && r.parsedData?.avgSpeedMps !== undefined
  );
  const overallAvgSpeedMps =
    totalMovingSeconds > 0 && totalDistanceMeters > 0
      ? totalDistanceMeters / totalMovingSeconds
      : ridesWithSpeed.length > 0
      ? ridesWithSpeed.reduce((sum, r) => sum + (r.parsedData?.avgSpeedMps ?? 0), 0) /
        ridesWithSpeed.length
      : null;

  const maxSpeedValues = rides
    .map((r) => r.parsedData?.maxSpeedMps)
    .filter((v): v is number => v !== null && v !== undefined);
  const topSpeedMps = maxSpeedValues.length > 0 ? Math.max(...maxSpeedValues) : null;

  const ridesWithHr = rides.filter(
    (r) =>
      r.parsedData?.avgHeartRate !== null && r.parsedData?.avgHeartRate !== undefined
  );
  const hrWeightTotal = ridesWithHr.reduce(
    (sum, r) => sum + Math.max(1, r.movingTimeSeconds ?? 0),
    0
  );
  const overallAvgHr =
    ridesWithHr.length > 0
      ? ridesWithHr.reduce(
          (sum, r) =>
            sum + (r.parsedData?.avgHeartRate ?? 0) * Math.max(1, r.movingTimeSeconds ?? 0),
          0
        ) / hrWeightTotal
      : null;

  const p = activeRide?.parsedData;
  const avgSpeedKmh =
    p?.avgSpeedMps !== null && p?.avgSpeedMps !== undefined ? p.avgSpeedMps * 3.6 : null;
  const deviceLabel = formatDeviceName(p?.manufacturer);
  const { displayText: rideLocationText, hasGps } = useRideLocation(
    activeRide?.id,
    p?.gpsTrack ?? [],
    lang,
    {
      noLocation: t.detail.noLocation,
      resolvingLocation: t.detail.resolvingLocation,
    }
  );

  const kpiCards = [
    {
      label: t.dashboard.totalDistance,
      value: rides.length > 0 ? (totalDistanceMeters / 1000).toFixed(2) : '—',
      unit: rides.length > 0 ? 'km' : '',
      highlightPending: false,
    },
    {
      label: t.dashboard.totalTime,
      value: rides.length > 0 ? formatDuration(totalMovingSeconds) : '—',
      unit: '',
      highlightPending: false,
    },
    {
      label: t.dashboard.totalAscent,
      value: hasAnyAscent ? String(Math.round(totalAscentMeters)) : '—',
      unit: hasAnyAscent ? 'm' : '',
      highlightPending: false,
    },
    {
      label: t.dashboard.totalCalories,
      value: hasAnyCalories ? String(Math.round(totalCalories)) : '—',
      unit: hasAnyCalories ? 'kcal' : '',
      highlightPending: false,
    },
    {
      label: t.dashboard.overallAvgSpeed,
      value: overallAvgSpeedMps !== null ? (overallAvgSpeedMps * 3.6).toFixed(1) : '—',
      unit: overallAvgSpeedMps !== null ? 'km/h' : '',
      highlightPending: false,
    },
    {
      label: t.dashboard.overallMaxSpeed,
      value: topSpeedMps !== null ? (topSpeedMps * 3.6).toFixed(1) : '—',
      unit: topSpeedMps !== null ? 'km/h' : '',
      highlightPending: false,
    },
    {
      label: t.dashboard.overallAvgHr,
      value: overallAvgHr !== null ? String(Math.round(overallAvgHr)) : '—',
      unit: overallAvgHr !== null ? 'bpm' : '',
      highlightPending: false,
    },
    {
      label: t.dashboard.totalFiles,
      value: String(rides.length),
      unit: '',
      highlightPending: false,
    },
    {
      label: t.dashboard.pendingQueue,
      value: String(pendingCount),
      unit: '',
      highlightPending: pendingCount > 0,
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

      {/* Interactive 3D Road Bike Stage (frameless, white frame + black components) */}
      <ErrorBoundary
        fallback={
          <div className="relative w-full overflow-hidden select-none pb-7 sm:pb-6">
            <div className="w-full max-w-[780px] mx-auto h-[250px] sm:h-[310px] lg:h-[340px] flex items-center justify-center overflow-hidden">
              <RoadBikeFallbackSvg />
            </div>
            <div className="absolute bottom-0 inset-x-0 max-w-full">
              <RoadBikeInfoLabel lang={lang} />
            </div>
          </div>
        }
      >
        <RoadBike3DHero speedKmh={avgSpeedKmh} lang={lang} />
      </ErrorBoundary>

      {/* Desktop Page Title */}
      <h1 className="hidden lg:block text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
        {t.dashboard.title}
      </h1>

      {/* Pure Typographic Minimalist 9-Card Telemetry Grid */}
      <section className="grid grid-cols-3 xl:grid-cols-9 gap-2 sm:gap-2.5">
        {kpiCards.map(({ label, value, unit, highlightPending }) => {
          const isEmpty = value === '—';
          return (
            <div
              key={label}
              className="rounded-[18px] sm:rounded-[20px] px-3 py-2.5 sm:px-3.5 sm:py-3.5 xl:px-3 bg-white dark:bg-[#151921] border border-slate-200/80 dark:border-white/[0.08] shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none transition-colors hover:border-slate-300/90 dark:hover:border-white/[0.15] text-left"
            >
              <div className="text-[10px] sm:text-xs xl:text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap tracking-tight">
                {label}
              </div>

              <div className="mt-1.5 sm:mt-2 flex items-baseline gap-0.5 whitespace-nowrap">
                <span
                  className={`tabular-nums text-[15px] sm:text-lg xl:text-[17px] 2xl:text-[19px] font-bold tracking-tight leading-none ${
                    isEmpty
                      ? 'text-slate-300 dark:text-slate-600'
                      : highlightPending
                      ? 'text-[#FC4C02]'
                      : 'text-slate-900 dark:text-white'
                  }`}
                >
                  {value}
                </span>
                {unit && (
                  <span className="text-[10px] sm:text-[11px] font-medium text-slate-400 dark:text-slate-500 leading-none">
                    {unit}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </section>

      {/* Action Row (Import FIT, Scan Folder, Switch FIT Dropdown) placed below KPI cards */}
      <section className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-2 relative">
        <button
          type="button"
          disabled={isProcessing}
          onClick={() => onPickSmart(fileInputRef.current)}
          className="min-h-[44px] px-2 sm:px-5 py-2 rounded-xl bg-[#FC4C02] hover:bg-[#E34402] disabled:opacity-60 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center transition-colors cursor-pointer whitespace-nowrap"
        >
          <span>{t.dashboard.pickFit}</span>
        </button>

        <button
          type="button"
          disabled={isProcessing}
          onClick={onScanFolder}
          className="min-h-[44px] px-2 sm:px-5 py-2 rounded-xl bg-white dark:bg-[#14181F] border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800/80 text-slate-800 dark:text-slate-200 text-xs sm:text-sm font-medium inline-flex items-center justify-center transition-colors cursor-pointer whitespace-nowrap"
        >
          <span>{t.dashboard.scanFolder}</span>
        </button>

        <div ref={switcherRef} className="relative min-w-0">
          <button
            type="button"
            disabled={rides.length === 0}
            onClick={() => setSwitcherOpen((o) => !o)}
            className="w-full min-h-[44px] px-2 sm:px-4 py-2 rounded-xl bg-white dark:bg-[#14181F] border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800/80 disabled:opacity-50 text-slate-800 dark:text-slate-200 text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-1 sm:gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>{t.dashboard.switchFit}</span>
            <ChevronDown
              className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform ${
                switcherOpen ? 'rotate-180' : ''
              }`}
              strokeWidth={2}
            />
          </button>

          {switcherOpen && (
            <div className="absolute right-0 sm:left-0 sm:right-auto mt-2 w-80 max-w-[calc(100vw-2rem)] z-30 rounded-2xl bg-white dark:bg-[#14181F] border border-slate-200 dark:border-slate-800 shadow-xl py-1.5 max-h-80 overflow-y-auto divide-y divide-slate-100/80 dark:divide-slate-800/60">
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
            </div>
          )}
        </div>
      </section>

      {/* Active FIT Ride Card (Full Width) */}
      {activeRide ? (
        <section className="p-3.5 sm:p-5 rounded-2xl bg-white dark:bg-[#14181F] border border-slate-200 dark:border-slate-800/90 flex flex-col gap-4 sm:gap-5">
          {/* Clean Date-based Title + Details Button (no left icon) */}
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h2 className="text-base sm:text-xl font-bold text-slate-900 dark:text-white leading-snug">
                {formatRideDisplayTitle(activeRide, lang)}
              </h2>
              <div className="flex flex-wrap items-center gap-x-1 gap-y-0.5 text-[11px] sm:text-xs tabular-nums text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                <span className="whitespace-nowrap">
                  {formatTimeOnly(activeRide.rideTime ?? activeRide.importedAt)}
                </span>
                <span className="whitespace-nowrap">
                  {formatDistanceKm(activeRide.distanceMeters)}
                </span>
                <span className="whitespace-nowrap">{deviceLabel}</span>
                <span className={hasGps ? 'text-slate-600 dark:text-slate-300' : ''}>
                  {rideLocationText}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onInspectRide(activeRide)}
              className="min-h-[38px] sm:min-h-[42px] px-3 sm:px-3.5 py-1.5 rounded-xl bg-slate-100/90 dark:bg-slate-800/90 hover:bg-[#FC4C02]/12 border border-slate-200/80 dark:border-slate-700/80 hover:border-[#FC4C02]/35 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-[#FC4C02] dark:hover:text-[#FC4C02] inline-flex items-center justify-center gap-1 transition-all cursor-pointer shrink-0 whitespace-nowrap shadow-xs"
            >
              <span>{t.dashboard.fullData}</span>
              <ChevronRight className="w-3.5 h-3.5 opacity-65" strokeWidth={2} />
            </button>
          </div>

          <InteractiveGpsMap
            points={p?.gpsTrack ?? []}
            heightClass="h-72 sm:h-96"
            emptyLabel={t.detail.noGps}
            lang={lang}
            interactive
            activeIndex={activeTrackIndex}
            onChangeActiveIndex={setActiveTrackIndex}
            rideSummary={{
              distanceMeters: activeRide.distanceMeters,
              movingTimeSeconds: activeRide.movingTimeSeconds,
              avgSpeedMps: p?.avgSpeedMps,
              totalAscentMeters: p?.totalAscentMeters,
              avgHeartRate: p?.avgHeartRate,
              avgPower: p?.avgPower,
              avgCadence: p?.avgCadence,
            }}
          />

          <RideTelemetryCharts
            points={p?.gpsTrack ?? []}
            lang={lang}
            activeIndex={activeTrackIndex}
            onChangeActiveIndex={setActiveTrackIndex}
            chartKey={`dash-${activeRide.id}`}
          />

          {/* Expanded 12-Type Cycling Metrics Grid — populated first, missing ('—') last */}
          <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-2 sm:gap-3 pt-0.5">
            {activeMetrics.map((m) => {
              const isEmpty = m.value === '—';
              return (
                <div
                  key={m.label}
                  className="px-2 py-2 sm:px-3 sm:py-2.5 rounded-xl bg-slate-50 dark:bg-[#0F1319] border border-slate-200/70 dark:border-slate-800/80"
                >
                  <div className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {m.label}
                  </div>
                  <div
                    className={`tabular-nums text-[12px] sm:text-sm font-semibold mt-0.5 whitespace-nowrap ${
                      isEmpty
                        ? 'text-slate-300 dark:text-slate-600'
                        : 'text-slate-900 dark:text-white'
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
            className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#FC4C02] hover:bg-[#E34402] text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <AppIcon name="cloud_upload" filled className="text-[19px]" />
            <span>{t.dashboard.uploadToStrava}</span>
          </button>
        </section>
      ) : (
        <section
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (e.dataTransfer.files.length > 0) {
              onImportFiles(e.dataTransfer.files);
            }
          }}
          className="p-7 sm:p-12 rounded-2xl bg-white dark:bg-[#14181F] border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-4"
        >
          <div className="w-12 h-12 rounded-2xl bg-[#FC4C02]/10 text-[#FC4C02] flex items-center justify-center mx-auto">
            <AppIcon name="cloud_upload" filled className="text-[26px]" />
          </div>
          <div className="max-w-md mx-auto space-y-1">
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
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
              className="min-h-[48px] px-6 py-2.5 rounded-xl bg-[#FC4C02] hover:bg-[#E34402] text-white font-semibold text-sm inline-flex items-center justify-center transition-colors cursor-pointer"
            >
              <span>{t.dashboard.importLocalBtn}</span>
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
