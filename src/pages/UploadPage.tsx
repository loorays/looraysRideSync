import { useState } from 'react';
import { AppIcon } from '@/src/components/AppIcon';
import type { Language, Translations } from '@/src/i18n/translations';
import { triggerRawFitDownload } from '@/src/services/storage/fitFileStore';
import {
  isNativeAndroid,
  STRAVA_UPLOAD_URL,
  type StravaWebUploadResult,
} from '@/src/services/sync/rideSyncBridge';
import type { RideRecord, UploadStatus } from '@/src/types/ride';
import {
  formatDistanceKm,
  formatDuration,
  formatElevation,
  formatRideDisplayTitle,
  formatTimeOnly,
  getStatusLabel,
  getStatusTone,
} from '@/src/utils/format';

interface UploadPageProps {
  rides: RideRecord[];
  selectedRide: RideRecord | null;
  lang: Language;
  t: Translations;
  onSelectRide: (rideId: string | null) => void;
  onSetStatus: (rideId: string, status: UploadStatus) => void;
  onLaunchStrava: (ride: RideRecord) => Promise<StravaWebUploadResult>;
  onGoToActivities: () => void;
}

export function UploadPage({
  rides,
  selectedRide,
  lang,
  t,
  onSelectRide,
  onSetStatus,
  onLaunchStrava,
  onGoToActivities,
}: UploadPageProps) {
  const [compatibilityNotice, setCompatibilityNotice] = useState<string | null>(null);
  const [isLaunching, setIsLaunching] = useState(false);
  const [showPickerDrawer, setShowPickerDrawer] = useState(false);

  const nativeAndroid = isNativeAndroid();

  const statusSteps: { key: UploadStatus; label: string }[] = [
    { key: 'imported', label: t.upload.stepImported },
    { key: 'parsed', label: t.upload.stepParsed },
    { key: 'waiting_web_upload', label: t.upload.stepWaiting },
    { key: 'user_confirmed_upload', label: t.upload.stepConfirmed },
  ];

  const handleOpenStrava = async () => {
    if (!selectedRide) return;
    setIsLaunching(true);
    setCompatibilityNotice(null);
    try {
      const res = await onLaunchStrava(selectedRide);
      if (res.outcome === 'incompatible' && res.message) {
        setCompatibilityNotice(res.message);
      }
    } finally {
      setIsLaunching(false);
    }
  };

  const splitValUnit = (formatted: string) => {
    if (formatted === '—') return { val: '—', unit: '' };
    const idx = formatted.lastIndexOf(' ');
    if (idx <= 0) return { val: formatted, unit: '' };
    return { val: formatted.slice(0, idx), unit: formatted.slice(idx + 1) };
  };

  const currentIdx = selectedRide
    ? selectedRide.status === 'result_pending_confirmation'
      ? 2
      : ['imported', 'parsed', 'waiting_web_upload', 'user_confirmed_upload'].indexOf(
          selectedRide.status
        )
    : -1;

  return (
    <div className="max-w-xl mx-auto space-y-5 pt-1">
      {/* Minimal Header */}
      <div className="flex items-center justify-between gap-3 px-0.5">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#111827] dark:text-white">
          {t.upload.title}
        </h1>

        {selectedRide && (
          <div className="flex items-center gap-2 shrink-0">
            {rides.length > 1 && (
              <button
                type="button"
                onClick={() => setShowPickerDrawer((v) => !v)}
                style={{
                  backgroundImage:
                    'linear-gradient(to bottom, rgba(255,255,255,0.85), var(--accent-tint))',
                }}
                className="min-h-[34px] px-3.5 py-1.5 rounded-full dark:!bg-none dark:bg-slate-800/90 backdrop-blur-xl border border-black/[0.06] dark:border-white/[0.08] ring-1 ring-inset ring-white/85 dark:ring-white/[0.05] shadow-[0_3px_12px_rgba(15,23,42,0.05)] text-xs font-semibold text-[var(--accent)] inline-flex items-center gap-1 transition-all active:scale-[0.97] cursor-pointer whitespace-nowrap"
              >
                <AppIcon name="swap_horiz" className="text-[16px]" />
                <span>{t.upload.reselect}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onSelectRide(null);
                setCompatibilityNotice(null);
                setShowPickerDrawer(false);
              }}
              aria-label={t.upload.cancelSelect}
              className="min-h-[34px] px-3 py-1.5 rounded-full text-xs font-medium text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors cursor-pointer whitespace-nowrap"
            >
              {t.upload.cancelSelect}
            </button>
          </div>
        )}
      </div>

      {/* Inline Minimal Ride Switcher */}
      {selectedRide && showPickerDrawer && (
        <div className="p-2 rounded-[22px] bg-white/95 dark:bg-[#14181F] border border-black/[0.06] dark:border-slate-800/80 shadow-[0_8px_24px_rgba(15,23,42,0.06)] space-y-1 max-h-60 overflow-y-auto no-scrollbar">
          {rides.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => {
                onSelectRide(r.id);
                setShowPickerDrawer(false);
              }}
              className={`w-full min-h-[42px] px-3.5 py-2 rounded-2xl text-left flex items-center justify-between gap-3 text-xs transition-colors cursor-pointer ${
                r.id === selectedRide.id
                  ? 'bg-[var(--accent-tint)] dark:bg-[rgb(var(--accent-rgb)/0.16)] text-[var(--accent)] font-semibold'
                  : 'hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-700 dark:text-slate-300'
              }`}
            >
              <span className="truncate">
                {formatRideDisplayTitle(r, lang)} {formatTimeOnly(r.rideTime ?? r.importedAt)}
              </span>
              <span className="tabular-nums shrink-0 opacity-80">
                {formatDistanceKm(r.distanceMeters)}
              </span>
            </button>
          ))}
        </div>
      )}

      {selectedRide ? (
        <section className="p-5 sm:p-6 rounded-[26px] bg-white/95 dark:bg-[#14181F] border border-black/[0.05] dark:border-slate-800/80 shadow-[0_8px_28px_rgba(15,23,42,0.06)] dark:shadow-none space-y-6">
          {/* Clean Title + Subtle Status */}
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-lg sm:text-xl font-bold text-[#111827] dark:text-white tracking-tight truncate">
                {formatRideDisplayTitle(selectedRide, lang)}
              </h2>
              <p className="text-xs text-slate-400 dark:text-slate-500 mt-1 tabular-nums">
                {formatTimeOnly(selectedRide.rideTime ?? selectedRide.importedAt)}
              </p>
            </div>
            <span
              className={`text-xs font-semibold shrink-0 pt-0.5 ${getStatusTone(selectedRide.status)}`}
            >
              {getStatusLabel(selectedRide.status, lang)}
            </span>
          </div>

          {/* Minimal 3-Metric Summary (no dividers, no icons) */}
          {(() => {
            const dist = splitValUnit(formatDistanceKm(selectedRide.distanceMeters));
            const elev = splitValUnit(
              formatElevation(selectedRide.parsedData?.totalAscentMeters)
            );
            const dur = formatDuration(selectedRide.movingTimeSeconds);

            return (
              <div className="grid grid-cols-3 gap-2 py-1 text-center">
                <div>
                  <div className="text-[11px] text-slate-400 dark:text-slate-500">
                    {t.dashboard.distance}
                  </div>
                  <div className="mt-1 tabular-nums text-xl sm:text-2xl font-extrabold tracking-tight text-[#111827] dark:text-white leading-none">
                    {dist.val}
                  </div>
                  {dist.unit && (
                    <div className="mt-1 text-[10px] text-slate-400 dark:text-slate-500">
                      {dist.unit}
                    </div>
                  )}
                </div>

                <div>
                  <div className="text-[11px] text-slate-400 dark:text-slate-500">
                    {t.dashboard.duration}
                  </div>
                  <div className="mt-1 tabular-nums text-xl sm:text-2xl font-extrabold tracking-tight text-[#111827] dark:text-white leading-none">
                    {dur}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] text-slate-400 dark:text-slate-500">
                    {t.dashboard.ascent}
                  </div>
                  <div className="mt-1 tabular-nums text-xl sm:text-2xl font-extrabold tracking-tight text-[#111827] dark:text-white leading-none">
                    {elev.val}
                  </div>
                  {elev.unit && (
                    <div className="mt-1 text-[10px] text-slate-400 dark:text-slate-500">
                      {elev.unit}
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          {/* Slim 4-Dot Progress Line */}
          <div className="px-1">
            <div className="relative flex items-center justify-between">
              <div
                aria-hidden="true"
                className="absolute inset-x-3 top-1.5 h-[2px] bg-slate-100 dark:bg-slate-800 rounded-full"
              />
              <div
                aria-hidden="true"
                className="absolute left-3 top-1.5 h-[2px] bg-[var(--accent)] rounded-full transition-all duration-300"
                style={{
                  width:
                    currentIdx <= 0
                      ? '0%'
                      : `calc(${(currentIdx / (statusSteps.length - 1)) * 100}% - 16px)`,
                }}
              />
              {statusSteps.map((step, idx) => {
                const reached = idx <= currentIdx;
                return (
                  <div key={step.key} className="relative z-10 flex flex-col items-center gap-1.5">
                    <span
                      className={`w-3 h-3 rounded-full border-2 transition-colors ${
                        reached
                          ? 'bg-[var(--accent)] border-[var(--accent)]'
                          : 'bg-white dark:bg-[#14181F] border-slate-200 dark:border-slate-700'
                      }`}
                    />
                    <span
                      className={`text-[11px] whitespace-nowrap ${
                        reached
                          ? 'text-slate-700 dark:text-slate-200 font-medium'
                          : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {step.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Primary Upload CTA */}
          <div className="space-y-3">
            <button
              type="button"
              disabled={isLaunching}
              onClick={() => void handleOpenStrava()}
              className="w-full min-h-[50px] px-5 py-3 rounded-2xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] active:scale-[0.99] disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-[0_6px_18px_rgb(var(--accent-rgb)/0.22)] transition-all cursor-pointer"
            >
              <AppIcon name="cloud_upload" filled className="text-[20px]" />
              <span>
                {nativeAndroid ? t.upload.openStravaWebView : t.upload.startSmartUpload}
              </span>
            </button>

            {compatibilityNotice && (
              <div className="p-3.5 rounded-2xl bg-[var(--accent-tint)] dark:bg-[rgb(var(--accent-rgb)/0.12)] border border-[rgb(var(--accent-rgb)/0.2)] dark:border-[rgb(var(--accent-rgb)/0.3)] space-y-3">
                <p className="text-xs text-slate-600 dark:text-slate-200 leading-relaxed">
                  {compatibilityNotice}
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void triggerRawFitDownload(selectedRide.sha256, selectedRide.fileName)
                    }
                    className="flex-1 min-h-[40px] px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-black/[0.06] dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <AppIcon name="download" className="text-[16px]" />
                    <span>{t.upload.downloadFit}</span>
                  </button>
                  <a
                    href={STRAVA_UPLOAD_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 min-h-[40px] px-3 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
                  >
                    <span>{t.upload.openStravaSite}</span>
                    <AppIcon name="open_in_new" className="text-[15px]" />
                  </a>
                </div>
              </div>
            )}
          </div>

          {/* Quiet Segmented Confirmation Switch */}
          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="min-w-0 whitespace-nowrap truncate text-[11px] text-slate-400 dark:text-slate-500">
              {t.upload.confirmHint}
            </span>
            <div className="inline-flex items-center p-1 rounded-full bg-[#F4F2F0] dark:bg-slate-800/80 shrink-0">
              <button
                type="button"
                onClick={() => onSetStatus(selectedRide.id, 'result_pending_confirmation')}
                className={`min-h-[32px] px-3 py-1 rounded-full text-xs font-medium transition-all cursor-pointer whitespace-nowrap ${
                  selectedRide.status === 'result_pending_confirmation'
                    ? 'bg-white dark:bg-slate-700 text-amber-600 dark:text-amber-400 shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {t.upload.markPending}
              </button>
              <button
                type="button"
                onClick={() => onSetStatus(selectedRide.id, 'user_confirmed_upload')}
                className={`min-h-[32px] px-3 py-1 rounded-full text-xs font-medium transition-all cursor-pointer whitespace-nowrap ${
                  selectedRide.status === 'user_confirmed_upload'
                    ? 'bg-white dark:bg-slate-700 text-emerald-600 dark:text-emerald-400 shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {t.upload.markConfirmed}
              </button>
            </div>
          </div>
        </section>
      ) : (
        <section className="py-12 px-6 rounded-[26px] bg-white/95 dark:bg-[#14181F] border border-black/[0.05] dark:border-slate-800/80 shadow-[0_8px_28px_rgba(15,23,42,0.06)] dark:shadow-none text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-[var(--accent-tint)] dark:bg-[rgb(var(--accent-rgb)/0.16)] text-[var(--accent)] flex items-center justify-center mx-auto">
            <AppIcon name="cloud_upload" className="text-[24px]" />
          </div>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t.upload.noFileSelected}
          </p>
          <button
            type="button"
            onClick={onGoToActivities}
            className="min-h-[44px] px-6 py-2 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold shadow-[0_4px_14px_rgb(var(--accent-rgb)/0.22)] transition-colors cursor-pointer"
          >
            {t.upload.goActivities}
          </button>
        </section>
      )}
    </div>
  );
}
