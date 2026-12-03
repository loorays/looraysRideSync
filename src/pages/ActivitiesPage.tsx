import { useMemo, useRef, useState } from 'react';
import { ActivitiesStatsCalendar } from '@/src/components/ActivitiesStatsCalendar';
import { AppIcon } from '@/src/components/AppIcon';
import { RideTrackGallery } from '@/src/components/RideTrackGallery';
import type { Language, Translations } from '@/src/i18n/translations';
import type { RideRecord } from '@/src/types/ride';
import {
  formatDeviceName,
  formatDistanceKm,
  formatDuration,
  formatElevation,
  formatHeartRate,
  formatRideDisplayTitle,
  formatTimeOnly,
  getStatusLabel,
  getStatusTone,
  isUploadPending,
} from '@/src/utils/format';

interface ActivitiesPageProps {
  rides: RideRecord[];
  selectedRideId: string | null;
  lang: Language;
  t: Translations;
  onImportFiles: (files: FileList | File[]) => void;
  onPickSmart: (inputEl: HTMLInputElement | null) => void;
  onInspectRide: (ride: RideRecord) => void;
}

type FilterMode = 'all' | 'pending' | 'confirmed' | 'calendar';

export function ActivitiesPage({
  rides,
  selectedRideId,
  lang,
  t,
  onImportFiles,
  onPickSmart,
  onInspectRide,
}: ActivitiesPageProps) {
  const [filter, setFilter] = useState<FilterMode>('calendar');
  const [query, setQuery] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const filteredRides = useMemo(() => {
    return rides.filter((ride) => {
      if (filter === 'pending' && !isUploadPending(ride.status)) return false;
      if (filter === 'confirmed' && ride.status !== 'user_confirmed_upload') return false;
      if (query.trim().length > 0) {
        const q = query.trim().toLowerCase();
        const matchDateTitle = formatRideDisplayTitle(ride, lang).toLowerCase().includes(q);
        const matchDevice = formatDeviceName(
          ride.parsedData?.manufacturer,
          ride.parsedData?.productName,
          lang
        )
          .toLowerCase()
          .includes(q);
        const matchName = ride.fileName.toLowerCase().includes(q);
        const matchSha = ride.sha256.toLowerCase().includes(q);
        if (!matchDateTitle && !matchDevice && !matchName && !matchSha) return false;
      }
      return true;
    });
  }, [filter, lang, query, rides]);

  return (
    <div className="space-y-5">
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

      <div className="flex items-baseline gap-2.5">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          {t.activities.title}
        </h1>
        <span className="tabular-nums text-sm text-slate-500 dark:text-slate-400">
          {rides.length}
        </span>
      </div>

      {/* Single-Row Toolbar: [日历] (Left) — [全部 | 待上传 | 已确认] (Center) — [导入 FIT] (Right) */}
      <div className="flex items-center justify-between gap-1.5 sm:gap-3 overflow-x-auto no-scrollbar">
        <button
          type="button"
          onClick={() => setFilter('calendar')}
          className={`min-h-[40px] sm:min-h-[44px] px-3 sm:px-4 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            filter === 'calendar'
              ? 'bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white shadow-sm'
              : 'bg-slate-200/70 dark:bg-slate-800/80 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <span>{t.activities.filterCalendar}</span>
        </button>

        <div className="inline-flex items-center p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80 shrink-0">
          {(
            [
              { id: 'all', label: t.activities.filterAll },
              { id: 'pending', label: t.activities.filterPending },
              { id: 'confirmed', label: t.activities.filterConfirmed },
            ] as { id: FilterMode; label: string }[]
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              className={`min-h-[32px] sm:min-h-[36px] px-2.5 sm:px-3.5 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                filter === item.id
                  ? 'bg-white dark:bg-[#14181F] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => onPickSmart(fileInputRef.current)}
          className="min-h-[40px] sm:min-h-[44px] px-3 sm:px-4 py-1.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold inline-flex items-center justify-center transition-colors cursor-pointer shrink-0 whitespace-nowrap"
        >
          <span>{t.activities.importBtn}</span>
        </button>
      </div>

      {filter !== 'calendar' && (
        <div className="relative w-full sm:w-72">
          <AppIcon
            name="search"
            className="text-[18px] text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.activities.searchPlaceholder}
            className="w-full min-h-[44px] pl-9 pr-3 rounded-xl bg-white dark:bg-[#14181F] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[rgb(var(--accent-rgb)/0.4)]"
          />
        </div>
      )}

      {/* Monthly Stats Calendar + Riding Tracks or Ride List */}
      {filter === 'calendar' ? (
        <div className="space-y-6">
          <ActivitiesStatsCalendar
            rides={rides}
            lang={lang}
            t={t}
            onInspectRide={onInspectRide}
          />
          <RideTrackGallery
            rides={rides}
            lang={lang}
            t={t}
            onInspectRide={onInspectRide}
          />
        </div>
      ) : filteredRides.length === 0 ? (
        <div className="p-10 rounded-[24px] bg-white/95 dark:bg-[#14181F] border border-white/90 dark:border-slate-800/90 shadow-[0_6px_22px_rgba(15,23,42,0.04)] dark:shadow-none text-center">
          <p className="text-sm font-medium text-slate-600 dark:text-slate-400">
            {t.activities.emptyTitle}
          </p>
        </div>
      ) : (
        <div className="rounded-[24px] bg-white/95 dark:bg-[#14181F] border border-white/90 dark:border-slate-800/90 shadow-[0_6px_22px_rgba(15,23,42,0.04)] dark:shadow-none divide-y divide-slate-100 dark:divide-slate-800/80 overflow-hidden">
          {filteredRides.map((ride) => {
            const isSelected = ride.id === selectedRideId;
            return (
              <button
                key={ride.id}
                type="button"
                onClick={() => onInspectRide(ride)}
                className="w-full px-4 sm:px-5 py-4 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors flex items-center justify-between gap-4 cursor-pointer"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white truncate">
                      {formatRideDisplayTitle(ride, lang)}
                    </span>
                    {isSelected && (
                      <span className="text-[11px] font-medium text-[var(--accent)] shrink-0">
                        {t.activities.selectedTag}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs tabular-nums text-slate-500 dark:text-slate-400">
                    <span>{formatTimeOnly(ride.rideTime ?? ride.importedAt)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatDistanceKm(ride.distanceMeters)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatDuration(ride.movingTimeSeconds)}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {formatDeviceName(
                        ride.parsedData?.manufacturer,
                        ride.parsedData?.productName,
                        lang
                      )}
                    </span>
                    {ride.parsedData?.totalAscentMeters !== null &&
                      ride.parsedData?.totalAscentMeters !== undefined && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{formatElevation(ride.parsedData.totalAscentMeters)}</span>
                        </>
                      )}
                    {ride.parsedData?.avgHeartRate !== null &&
                      ride.parsedData?.avgHeartRate !== undefined && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{formatHeartRate(ride.parsedData.avgHeartRate)}</span>
                        </>
                      )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className={`text-xs font-medium ${getStatusTone(ride.status)}`}>
                    {getStatusLabel(ride.status, lang)}
                  </span>
                  <AppIcon name="chevron_right" className="text-[20px] text-slate-400" />
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
