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
  formatFileSize,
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

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
        {t.upload.title}
      </h1>

      {selectedRide ? (
        <section className="p-5 rounded-[24px] bg-white/95 dark:bg-[#14181F] border border-white/90 dark:border-slate-800/90 shadow-[0_6px_22px_rgba(15,23,42,0.04)] dark:shadow-none space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-xl bg-[#FC4C02]/10 text-[#FC4C02] flex items-center justify-center shrink-0">
                <AppIcon name="task" filled className="text-[22px]" />
              </div>
              <div className="min-w-0">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {t.upload.currentFile} ·{' '}
                  <span className={`font-medium ${getStatusTone(selectedRide.status)}`}>
                    {getStatusLabel(selectedRide.status, lang)}
                  </span>
                </div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white mt-0.5 truncate">
                  {formatRideDisplayTitle(selectedRide, lang)}
                </h2>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs tabular-nums text-slate-500 dark:text-slate-400 mt-1">
                  <span>{formatTimeOnly(selectedRide.rideTime ?? selectedRide.importedAt)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatDistanceKm(selectedRide.distanceMeters)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatDuration(selectedRide.movingTimeSeconds)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatFileSize(selectedRide.fileSize)}</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {rides.length > 1 && (
                <button
                  type="button"
                  onClick={() => setShowPickerDrawer((v) => !v)}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <AppIcon name="swap_horiz" className="text-[18px]" />
                  <span>{t.upload.reselect}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onSelectRide(null);
                  setCompatibilityNotice(null);
                }}
                className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-600 dark:text-slate-400 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <AppIcon name="cancel" className="text-[17px]" />
                <span>{t.upload.cancelSelect}</span>
              </button>
            </div>
          </div>

          {showPickerDrawer && (
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0F1319] border border-slate-200 dark:border-slate-800 space-y-1.5 max-h-60 overflow-y-auto">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400 px-2 pb-1">
                {t.upload.switchTitle}
              </div>
              {rides.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    onSelectRide(r.id);
                    setShowPickerDrawer(false);
                  }}
                  className={`w-full min-h-[44px] px-3 py-2 rounded-lg text-left flex items-center justify-between gap-3 text-xs transition-colors cursor-pointer ${
                    r.id === selectedRide.id
                      ? 'bg-[#FC4C02]/10 text-[#FC4C02] font-semibold'
                      : 'hover:bg-white dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <span className="truncate">
                    {formatRideDisplayTitle(r, lang)} · {formatTimeOnly(r.rideTime ?? r.importedAt)}
                  </span>
                  <span className="tabular-nums shrink-0">{formatDistanceKm(r.distanceMeters)}</span>
                </button>
              ))}
            </div>
          )}

          {/* Status Stepper */}
          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-3">
              {t.upload.statusTitle}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {statusSteps.map((step, index) => {
                const order = ['imported', 'parsed', 'waiting_web_upload', 'user_confirmed_upload'];
                const currentIdx =
                  selectedRide.status === 'result_pending_confirmation'
                    ? 2
                    : order.indexOf(selectedRide.status);
                const reached = index <= currentIdx;
                return (
                  <div
                    key={step.key}
                    className={`p-3 rounded-xl border text-xs ${
                      reached
                        ? 'border-[#FC4C02]/40 bg-[#FC4C02]/5 text-slate-900 dark:text-white'
                        : 'border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    <div className="tabular-nums text-[11px] font-semibold text-[#FC4C02]">
                      0{index + 1}
                    </div>
                    <div className="font-medium mt-0.5">{step.label}</div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-3 pt-1">
            <button
              type="button"
              disabled={isLaunching}
              onClick={() => void handleOpenStrava()}
              className="w-full min-h-[50px] px-5 py-3 rounded-xl bg-[#FC4C02] hover:bg-[#E34402] disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <AppIcon name="cloud_upload" filled className="text-[20px]" />
              <span>
                {nativeAndroid ? t.upload.openStravaWebView : t.upload.startSmartUpload}
              </span>
            </button>

            {compatibilityNotice && (
              <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 space-y-3">
                <div className="flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                  <AppIcon
                    name="warning"
                    filled
                    className="text-[18px] text-amber-600 dark:text-amber-400 shrink-0 mt-0.5"
                  />
                  <span>{compatibilityNotice}</span>
                </div>
                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={() =>
                      void triggerRawFitDownload(selectedRide.sha256, selectedRide.fileName)
                    }
                    className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-xs font-medium text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <AppIcon name="download" className="text-[17px]" />
                    <span>{t.upload.downloadFit}</span>
                  </button>
                  <a
                    href={STRAVA_UPLOAD_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#FC4C02] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <span>{t.upload.openStravaSite}</span>
                    <AppIcon name="open_in_new" className="text-[16px]" />
                  </a>
                </div>
              </div>
            )}

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {t.upload.confirmHint}
              </span>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onSetStatus(selectedRide.id, 'result_pending_confirmation')}
                  className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    selectedRide.status === 'result_pending_confirmation'
                      ? 'border-amber-500 bg-amber-500/10 text-amber-600 dark:text-amber-400'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <AppIcon name="schedule" className="text-[17px]" />
                  <span>{t.upload.markPending}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSetStatus(selectedRide.id, 'user_confirmed_upload')}
                  className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    selectedRide.status === 'user_confirmed_upload'
                      ? 'border-emerald-500 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <AppIcon
                    name="check_circle"
                    filled={selectedRide.status === 'user_confirmed_upload'}
                    className="text-[17px]"
                  />
                  <span>{t.upload.markConfirmed}</span>
                </button>
              </div>
            </div>
          </div>
        </section>
      ) : (
        <section className="p-8 rounded-[24px] bg-white/95 dark:bg-[#14181F] border border-white/90 dark:border-slate-800/90 shadow-[0_6px_22px_rgba(15,23,42,0.04)] dark:shadow-none text-center space-y-4">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            {t.upload.noFileSelected}
          </p>
          <button
            type="button"
            onClick={onGoToActivities}
            className="min-h-[44px] px-5 py-2 rounded-xl bg-[#FC4C02] hover:bg-[#E34402] text-white text-sm font-semibold cursor-pointer"
          >
            {t.upload.goActivities}
          </button>
        </section>
      )}
    </div>
  );
}
