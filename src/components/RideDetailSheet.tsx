import { useEffect, useState } from 'react';
import { AppIcon } from '@/src/components/AppIcon';
import { InteractiveGpsMap } from '@/src/components/InteractiveGpsMap';
import { RidePosterModal } from '@/src/components/RidePosterModal';
import { RideTelemetryCharts } from '@/src/components/RideTelemetryCharts';
import { RideZonesCard } from '@/src/components/RideZonesCard';
import type { Language, Translations } from '@/src/i18n/translations';
import { triggerRawFitDownload } from '@/src/services/storage/fitFileStore';
import type { RideRecord } from '@/src/types/ride';
import type { AthleteThresholds } from '@/src/utils/rideAnalytics';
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
} from '@/src/utils/format';
import { useRideLocation } from '@/src/utils/geocode';



interface RideDetailSheetProps {
  ride: RideRecord | null;
  athleteThresholds?: AthleteThresholds;
  lang: Language;
  t: Translations;
  onClose: () => void;
  onSelectForUpload: (ride: RideRecord) => void;
  onDeleteIndexOnly: (rideId: string) => void;
}

export function RideDetailSheet({
  ride,
  athleteThresholds = {
    ftpWatts: 220,
    ftpSource: 'auto',
    maxHeartRateBpm: 197,
    maxHrSource: 'auto',
  },
  lang,
  t,
  onClose,
  onSelectForUpload,
  onDeleteIndexOnly,
}: RideDetailSheetProps) {
  const gpsTrack = ride?.parsedData?.gpsTrack ?? [];
  const [activeTrackIndex, setActiveTrackIndex] = useState(() =>
    Math.max(0, gpsTrack.length - 1)
  );
  const [isPosterOpen, setIsPosterOpen] = useState(false);

  useEffect(() => {
    setActiveTrackIndex(Math.max(0, (ride?.parsedData?.gpsTrack?.length ?? 1) - 1));
    setIsPosterOpen(false);
  }, [ride?.id, ride?.parsedData?.gpsTrack?.length]);

  const {
    locationInfo,
    displayText: locationDisplayText,
  } = useRideLocation(ride?.id, gpsTrack, lang, {
    noLocation: t.detail.noLocation,
    resolvingLocation: t.detail.resolvingLocation,
  });

  if (!ride) return null;
  const p = ride.parsedData;
  const deviceLabel = formatDeviceName(p?.manufacturer, p?.productName, lang);

  const rawMetricCells = [
    { label: t.detail.distance, value: formatDistanceKm(ride.distanceMeters) },
    { label: t.detail.movingTime, value: formatDuration(ride.movingTimeSeconds) },
    { label: t.detail.elapsedTime, value: formatDuration(p?.elapsedTimeSeconds) },
    { label: t.detail.avgSpeed, value: formatSpeedKmh(p?.avgSpeedMps) },
    { label: t.detail.maxSpeed, value: formatSpeedKmh(p?.maxSpeedMps) },
    { label: t.detail.avgHr, value: formatHeartRate(p?.avgHeartRate) },
    { label: t.detail.maxHr, value: formatHeartRate(p?.maxHeartRate) },
    { label: t.detail.avgCadence, value: formatCadence(p?.avgCadence) },
    {
      label: lang === 'zh' ? '最大踏频' : 'Max Cadence',
      value: formatCadence(p?.maxCadence),
    },
    { label: t.detail.ascent, value: formatElevation(p?.totalAscentMeters) },
    { label: t.detail.descent, value: formatElevation(p?.totalDescentMeters) },
    {
      label: lang === 'zh' ? '最高海拔' : 'Max Altitude',
      value: formatElevation(p?.maxAltitudeMeters),
    },
    {
      label: lang === 'zh' ? '最低海拔' : 'Min Altitude',
      value: formatElevation(p?.minAltitudeMeters),
    },
    {
      label: t.detail.calories,
      value: p?.totalCalories !== null && p?.totalCalories !== undefined ? `${p.totalCalories} kcal` : '—',
    },
    {
      label: t.detail.temperature,
      value:
        p?.avgTemperatureC !== null && p?.avgTemperatureC !== undefined
          ? `${p.avgTemperatureC.toFixed(1)} °C`
          : '—',
    },
    {
      label: lang === 'zh' ? 'GPS 采样点' : 'Track Points',
      value: p?.recordCount ? `${p.recordCount}` : '—',
    },
    { label: t.detail.avgPower, value: formatPower(p?.avgPower) },
    { label: t.detail.maxPower, value: formatPower(p?.maxPower) },
    { label: t.detail.normalizedPower, value: formatPower(p?.normalizedPower) },
  ];

  const metricCells = [
    ...rawMetricCells.filter((c) => c.value !== '—'),
    ...rawMetricCells.filter((c) => c.value === '—'),
  ];

  const handleSaveRidePoster = () => {
    setIsPosterOpen(true);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end lg:items-center justify-center bg-black/55 backdrop-blur-sm p-0 lg:p-3"
      role="dialog"
      aria-modal="true"
      aria-label={t.detail.dialogLabel}
      onClick={onClose}
    >
      <div
        className="w-full lg:max-w-4xl max-h-[92vh] overflow-y-auto no-scrollbar rounded-t-[28px] lg:rounded-[28px] bg-[#FAF8F7] dark:bg-[#0B0D10] border border-black/[0.06] dark:border-slate-800 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-30 bg-white/95 dark:bg-[#14181F]/95 backdrop-blur-md border-b border-black/[0.05] dark:border-slate-800/80">
          <div className="lg:hidden flex justify-center pt-2.5 pb-0.5">
            <div className="w-9 h-1 rounded-full bg-slate-200 dark:bg-slate-700" />
          </div>

          <div className="flex items-start justify-between gap-3 px-3 sm:px-4 pt-2.5 pb-2.5">
            <div className="min-w-0 flex-1">
              <h2 className="text-lg font-bold text-[#111827] dark:text-white truncate">
                {formatRideDisplayTitle(ride, lang)}
              </h2>
              <div className="flex flex-nowrap items-center gap-x-1.5 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums min-w-0 overflow-hidden">
                <span className="shrink-0 whitespace-nowrap">
                  {formatTimeOnly(ride.rideTime ?? ride.importedAt)}
                </span>
                <span className="shrink-0 whitespace-nowrap">
                  {formatDistanceKm(ride.distanceMeters)}
                </span>
                <span className="shrink-0 whitespace-nowrap">{deviceLabel}</span>
                <span className="min-w-0 flex-1 truncate">{locationDisplayText}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label={t.detail.close}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
            >
              <AppIcon name="close" className="text-[22px]" />
            </button>
          </div>
        </div>

        <div className="px-3 py-3 sm:py-4 space-y-4">
          {/* Unified Showcase Map + Extended 4x4 Telemetry Card */}
          <section className="rounded-[26px] overflow-hidden bg-white dark:bg-[#14181F] opacity-100 border border-black/[0.06] dark:border-slate-800/90 shadow-[0_8px_28px_rgba(15,23,42,0.07)] dark:shadow-none flex flex-col">
            <div className="px-4 sm:px-5 pt-4 pb-3 bg-white dark:bg-[#14181F] opacity-100 flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-bold text-[#111827] dark:text-white leading-snug">
                  {t.detail.gpsTitle}
                </h3>
              </div>
              <button
                type="button"
                onClick={handleSaveRidePoster}
                className="px-3.5 py-1.5 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[11px] font-semibold inline-flex items-center justify-center shadow-xs transition-colors cursor-pointer shrink-0 whitespace-nowrap"
              >
                <span>{t.activities.tracksSavePoster}</span>
              </button>
            </div>

            <InteractiveGpsMap
              points={p?.gpsTrack ?? []}
              heightClass="h-[240px] sm:h-[310px]"
              emptyLabel={t.detail.noGps}
              lang={lang}
              interactive
              variant="showcase"
              showExtendedTelemetry
              activeIndex={activeTrackIndex}
              onChangeActiveIndex={setActiveTrackIndex}
              rideSummary={{
                distanceMeters: ride.distanceMeters,
                movingTimeSeconds: ride.movingTimeSeconds,
                elapsedTimeSeconds: p?.elapsedTimeSeconds,
                avgSpeedMps: p?.avgSpeedMps,
                maxSpeedMps: p?.maxSpeedMps,
                totalAscentMeters: p?.totalAscentMeters,
                totalDescentMeters: p?.totalDescentMeters,
                totalCalories: p?.totalCalories,
                avgHeartRate: p?.avgHeartRate,
                maxHeartRate: p?.maxHeartRate,
                avgPower: p?.avgPower,
                maxPower: p?.maxPower,
                normalizedPower: p?.normalizedPower,
                avgCadence: p?.avgCadence,
                avgTemperatureC: p?.avgTemperatureC,
              }}
            />
          </section>

          {/* Dynamic Speed, Heart Rate, Temperature, Cadence & Elevation Charts */}
          {p?.gpsTrack && p.gpsTrack.length > 1 && (
            <RideTelemetryCharts
              points={p.gpsTrack}
              lang={lang}
              activeIndex={activeTrackIndex}
              onChangeActiveIndex={setActiveTrackIndex}
              chartKey={`sheet-${ride.id}`}
            />
          )}

          {/* Power & Heart Rate Zone Distribution */}
          <RideZonesCard
            ride={ride}
            thresholds={athleteThresholds}
            lang={lang}
            t={t}
          />

          {/* Comprehensive Telemetry Grid */}
          <div>
            <h3 className="text-sm font-semibold text-[#15181E] dark:text-slate-100 mb-3 px-1">
              {t.detail.telemetryTitle}
            </h3>
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5">
              {metricCells.map((cell) => {
                const isEmpty = cell.value === '—';
                return (
                  <div
                    key={cell.label}
                    className="p-3 rounded-2xl bg-white/95 dark:bg-[#14181F] border border-black/[0.05] dark:border-slate-800/80 shadow-[0_2px_10px_rgba(15,23,42,0.03)] dark:shadow-none"
                  >
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {cell.label}
                    </div>
                    <div
                      className={`tabular-nums text-sm font-semibold mt-1 ${
                        isEmpty
                          ? 'text-slate-300 dark:text-slate-600'
                          : 'text-[#111827] dark:text-white'
                      }`}
                    >
                      {cell.value}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Laps Table (when FIT contains lap messages) */}
          {p?.laps && p.laps.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold text-[#15181E] dark:text-slate-100 mb-2.5 px-1">
                {t.detail.lapsTitle}
              </h3>
              <div className="rounded-[24px] bg-white dark:bg-[#14181F] border border-black/[0.05] dark:border-slate-800 shadow-[0_4px_18px_rgba(15,23,42,0.04)] dark:shadow-none overflow-x-auto no-scrollbar">
                <table className="w-full text-[11px] sm:text-xs text-left">
                  <thead className="bg-[#FAF8F7] dark:bg-[#0F1319] text-slate-500 dark:text-slate-400 border-b border-black/[0.05] dark:border-slate-800">
                    <tr>
                      <th className="py-2.5 pl-3 pr-1.5 sm:px-3.5 font-medium whitespace-nowrap">{t.detail.lapCol}</th>
                      <th className="py-2.5 px-1.5 sm:px-3.5 font-medium whitespace-nowrap">{t.detail.distCol}</th>
                      <th className="py-2.5 px-1.5 sm:px-3.5 font-medium whitespace-nowrap">{t.detail.timeCol}</th>
                      <th className="py-2.5 px-1.5 sm:px-3.5 font-medium whitespace-nowrap">{t.detail.speedCol}</th>
                      <th className="py-2.5 pl-1.5 pr-3 sm:px-3.5 font-medium whitespace-nowrap">{t.detail.hrCol}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 tabular-nums">
                    {p.laps.map((lap) => (
                      <tr key={lap.lapIndex} className="text-slate-800 dark:text-slate-200">
                        <td className="py-2.5 pl-3 pr-1.5 sm:px-3.5 font-medium whitespace-nowrap">#{lap.lapIndex}</td>
                        <td className="py-2.5 px-1.5 sm:px-3.5 whitespace-nowrap">{formatDistanceKm(lap.distanceMeters)}</td>
                        <td className="py-2.5 px-1.5 sm:px-3.5 whitespace-nowrap">{formatDuration(lap.movingTimeSeconds)}</td>
                        <td className="py-2.5 px-1.5 sm:px-3.5 whitespace-nowrap">{formatSpeedKmh(lap.avgSpeedMps)}</td>
                        <td className="py-2.5 pl-1.5 pr-3 sm:px-3.5 whitespace-nowrap">{formatHeartRate(lap.avgHeartRate)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* File & Location Metadata */}
          <div className="p-4 sm:p-5 rounded-[24px] bg-white dark:bg-[#14181F] border border-black/[0.05] dark:border-slate-800/80 shadow-[0_4px_18px_rgba(15,23,42,0.04)] dark:shadow-none space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-4">
              <span className="text-slate-500 dark:text-slate-400 shrink-0">
                {t.detail.device}
              </span>
              <span className="text-slate-800 dark:text-slate-200 font-medium text-right truncate">
                {deviceLabel}
              </span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-slate-500 dark:text-slate-400 shrink-0">
                {t.detail.location}
              </span>
              <span className="text-slate-800 dark:text-slate-200 font-medium text-right truncate">
                {locationDisplayText}
                {locationInfo?.placeName && (
                  <span className="text-slate-400 dark:text-slate-500 font-normal ml-1.5 tabular-nums">
                    ({locationInfo.coordsText})
                  </span>
                )}
              </span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-slate-500 dark:text-slate-400 shrink-0">
                {t.detail.sha256}
              </span>
              <span className="tabular-nums text-slate-700 dark:text-slate-300 truncate">
                {ride.sha256}
              </span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-slate-500 dark:text-slate-400 shrink-0">
                {t.detail.uri}
              </span>
              <span className="tabular-nums text-slate-700 dark:text-slate-300 truncate">
                {ride.fileUri}
              </span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 pt-1">
            <button
              type="button"
              onClick={() => onSelectForUpload(ride)}
              className="flex-1 min-h-[48px] px-4 py-2.5 rounded-2xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-[0_4px_14px_rgb(var(--accent-rgb)/0.22)] transition-colors cursor-pointer whitespace-nowrap"
            >
              <AppIcon name="cloud_upload" filled className="text-[19px]" />
              <span>{t.detail.setUpload}</span>
            </button>

            <button
              type="button"
              onClick={() => void triggerRawFitDownload(ride.sha256, ride.fileName)}
              className="min-h-[48px] px-4 py-2.5 rounded-2xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-black/[0.06] dark:border-slate-700 text-slate-800 dark:text-slate-200 font-medium text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              <AppIcon name="download" className="text-[19px]" />
              <span>{t.detail.exportFit}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onDeleteIndexOnly(ride.id);
                onClose();
              }}
              className="min-h-[48px] px-4 py-2.5 rounded-2xl bg-white dark:bg-[#14181F] border border-black/[0.06] dark:border-slate-700 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-rose-600 dark:text-rose-400 font-medium text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              <AppIcon name="delete" className="text-[19px]" />
              <span>{t.detail.deleteIndex}</span>
            </button>
          </div>
        </div>
      </div>

      {isPosterOpen && (
        <RidePosterModal
          ride={ride}
          lang={lang}
          t={t}
          onClose={() => setIsPosterOpen(false)}
        />
      )}
    </div>
  );
}
