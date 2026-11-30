import { MapPin } from 'lucide-react';
import { useEffect, useState } from 'react';
import { AppIcon } from '@/src/components/AppIcon';
import { InteractiveGpsMap } from '@/src/components/InteractiveGpsMap';
import { RideTelemetryCharts } from '@/src/components/RideTelemetryCharts';
import type { Language, Translations } from '@/src/i18n/translations';
import { triggerRawFitDownload } from '@/src/services/storage/fitFileStore';
import type { RideRecord } from '@/src/types/ride';
import {
  formatCadence,
  formatDeviceName,
  formatDistanceKm,
  formatDuration,
  formatElevation,
  formatFileSize,
  formatHeartRate,
  formatPower,
  formatRideDisplayTitle,
  formatSpeedKmh,
  formatTimeOnly,
  getStatusLabel,
  getStatusTone,
} from '@/src/utils/format';
import { useRideLocation } from '@/src/utils/geocode';

interface RideDetailSheetProps {
  ride: RideRecord | null;
  lang: Language;
  t: Translations;
  onClose: () => void;
  onSelectForUpload: (ride: RideRecord) => void;
  onDeleteIndexOnly: (rideId: string) => void;
}

export function RideDetailSheet({
  ride,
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

  useEffect(() => {
    setActiveTrackIndex(Math.max(0, (ride?.parsedData?.gpsTrack?.length ?? 1) - 1));
  }, [ride?.id, ride?.parsedData?.gpsTrack?.length]);

  const {
    locationInfo,
    displayText: locationDisplayText,
    hasGps,
  } = useRideLocation(ride?.id, gpsTrack, lang, {
    noLocation: t.detail.noLocation,
    resolvingLocation: t.detail.resolvingLocation,
  });

  if (!ride) return null;
  const p = ride.parsedData;
  const deviceLabel = formatDeviceName(p?.manufacturer);

  const rawMetricCells = [
    { label: t.detail.distance, value: formatDistanceKm(ride.distanceMeters) },
    { label: t.detail.movingTime, value: formatDuration(ride.movingTimeSeconds) },
    { label: t.detail.elapsedTime, value: formatDuration(p?.elapsedTimeSeconds) },
    { label: t.detail.avgSpeed, value: formatSpeedKmh(p?.avgSpeedMps) },
    { label: t.detail.maxSpeed, value: formatSpeedKmh(p?.maxSpeedMps) },
    { label: t.detail.avgHr, value: formatHeartRate(p?.avgHeartRate) },
    { label: t.detail.maxHr, value: formatHeartRate(p?.maxHeartRate) },
    { label: t.detail.avgPower, value: formatPower(p?.avgPower) },
    { label: t.detail.maxPower, value: formatPower(p?.maxPower) },
    { label: t.detail.normalizedPower, value: formatPower(p?.normalizedPower) },
    { label: t.detail.avgCadence, value: formatCadence(p?.avgCadence) },
    { label: t.detail.ascent, value: formatElevation(p?.totalAscentMeters) },
    { label: t.detail.descent, value: formatElevation(p?.totalDescentMeters) },
    {
      label: t.detail.calories,
      value: p?.totalCalories !== null && p?.totalCalories !== undefined ? `${p.totalCalories} kcal` : '—',
    },
    {
      label: t.detail.temperature,
      value:
        p?.avgTemperatureC !== null && p?.avgTemperatureC !== undefined
          ? `${Math.round(p.avgTemperatureC)} °C`
          : '—',
    },
  ];

  const metricCells = [
    ...rawMetricCells.filter((c) => c.value !== '—'),
    ...rawMetricCells.filter((c) => c.value === '—'),
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end lg:items-center justify-center bg-black/55 backdrop-blur-sm p-0 lg:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={t.detail.dialogLabel}
      onClick={onClose}
    >
      <div
        className="w-full lg:max-w-3xl max-h-[92vh] overflow-y-auto rounded-t-3xl lg:rounded-2xl bg-white dark:bg-[#14181F] border border-slate-200 dark:border-slate-800 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="lg:hidden flex justify-center pt-3 pb-1">
          <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        <div className="flex items-start justify-between gap-4 px-5 pt-4 pb-3 border-b border-slate-200 dark:border-slate-800/80">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white truncate">
              {formatRideDisplayTitle(ride, lang)}
            </h2>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400 mt-1">
              <span>{formatTimeOnly(ride.rideTime ?? ride.importedAt)}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{formatFileSize(ride.fileSize)}</span>
              <span aria-hidden="true">·</span>
              <span className={`font-medium ${getStatusTone(ride.status)}`}>
                {getStatusLabel(ride.status, lang)}
              </span>
            </div>
            {hasGps && (
              <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 mt-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#FC4C02] shrink-0" strokeWidth={2} />
                <span className="font-medium truncate">{locationDisplayText}</span>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t.detail.close}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <AppIcon name="close" className="text-[22px]" />
          </button>
        </div>

        <div className="p-5 space-y-6">
          {/* Interactive Map + Draggable Track */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t.detail.gpsTitle}
              </h3>
              <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                {deviceLabel}
              </span>
            </div>
            <InteractiveGpsMap
              points={p?.gpsTrack ?? []}
              heightClass="h-72 sm:h-80"
              emptyLabel={t.detail.noGps}
              lang={lang}
              interactive
              activeIndex={activeTrackIndex}
              onChangeActiveIndex={setActiveTrackIndex}
              rideSummary={{
                distanceMeters: ride.distanceMeters,
                movingTimeSeconds: ride.movingTimeSeconds,
                avgSpeedMps: p?.avgSpeedMps,
                totalAscentMeters: p?.totalAscentMeters,
                avgHeartRate: p?.avgHeartRate,
                avgPower: p?.avgPower,
                avgCadence: p?.avgCadence,
              }}
            />
          </div>

          {/* Dynamic Speed, Cadence & Elevation Charts */}
          {p?.gpsTrack && p.gpsTrack.length > 1 && (
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                {lang === 'zh' ? '速度 · 踏频 · 海拔动态曲线' : 'Speed · Cadence · Elevation'}
              </h3>
              <RideTelemetryCharts
                points={p.gpsTrack}
                lang={lang}
                activeIndex={activeTrackIndex}
                onChangeActiveIndex={setActiveTrackIndex}
                chartKey={`sheet-${ride.id}`}
              />
            </div>
          )}

          {/* Comprehensive Telemetry Grid */}
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
              {t.detail.telemetryTitle}
            </h3>
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5">
              {metricCells.map((cell) => {
                const isEmpty = cell.value === '—';
                return (
                  <div
                    key={cell.label}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-[#0F1319] border border-slate-200/80 dark:border-slate-800/80"
                  >
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {cell.label}
                    </div>
                    <div
                      className={`tabular-nums text-sm font-semibold mt-1 ${
                        isEmpty
                          ? 'text-slate-300 dark:text-slate-600'
                          : 'text-slate-900 dark:text-white'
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
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-2.5">
                {t.detail.lapsTitle}
              </h3>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 dark:bg-[#0F1319] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="py-2.5 px-3 font-medium">{t.detail.lapCol}</th>
                      <th className="py-2.5 px-3 font-medium">{t.detail.distCol}</th>
                      <th className="py-2.5 px-3 font-medium">{t.detail.timeCol}</th>
                      <th className="py-2.5 px-3 font-medium">{t.detail.speedCol}</th>
                      <th className="py-2.5 px-3 font-medium">{t.detail.hrCol}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 tabular-nums">
                    {p.laps.map((lap) => (
                      <tr key={lap.lapIndex} className="text-slate-800 dark:text-slate-200">
                        <td className="py-2.5 px-3 font-medium">#{lap.lapIndex}</td>
                        <td className="py-2.5 px-3">{formatDistanceKm(lap.distanceMeters)}</td>
                        <td className="py-2.5 px-3">{formatDuration(lap.movingTimeSeconds)}</td>
                        <td className="py-2.5 px-3">{formatSpeedKmh(lap.avgSpeedMps)}</td>
                        <td className="py-2.5 px-3">{formatHeartRate(lap.avgHeartRate)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* File & Location Metadata */}
          <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800/80 text-xs">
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

          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <button
              type="button"
              onClick={() => onSelectForUpload(ride)}
              className="flex-1 min-h-[48px] px-4 py-2.5 rounded-xl bg-[#FC4C02] hover:bg-[#E34402] text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              <AppIcon name="cloud_upload" filled className="text-[19px]" />
              <span>{t.detail.setUpload}</span>
            </button>

            <button
              type="button"
              onClick={() => void triggerRawFitDownload(ride.sha256, ride.fileName)}
              className="min-h-[48px] px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-medium text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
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
              className="min-h-[48px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-rose-600 dark:text-rose-400 font-medium text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              <AppIcon name="delete" className="text-[19px]" />
              <span>{t.detail.deleteIndex}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
