import { Check, ChevronDown, ChevronUp, Download, Share2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Language, Translations } from '@/src/i18n/translations';
import type { RideRecord } from '@/src/types/ride';
import { formatRideDisplayTitle } from '@/src/utils/format';
import { savePosterImage, sharePosterImage } from '@/src/utils/posterExport';
import {
  buildPosterMetricCatalog,
  DEFAULT_POSTER_METRIC_KEYS,
  loadSavedPosterMetricKeys,
  loadSavedPosterStyle,
  POSTER_METRICS_STORAGE_KEY,
  POSTER_STYLE_STORAGE_KEY,
  type PosterMetricKey,
  type PosterStyle,
  renderSingleRidePosterDataUrl,
} from '@/src/utils/ridePosterRenderer';
import type { StitchGeometryResult } from '@/src/utils/trackStitcher';

interface RidePosterModalProps {
  ride: RideRecord | null;
  lang: Language;
  t: Translations;
  onClose: () => void;
  initialStyle?: PosterStyle;
  initialMetricKeys?: PosterMetricKey[];
  resetMetricKeys?: PosterMetricKey[];
  persistPreferences?: boolean;
  filePrefix?: string;
  showStartEndRings?: boolean;
  stitchGeometry?: StitchGeometryResult;
}

export function RidePosterModal({
  ride,
  lang,
  t,
  onClose,
  initialStyle,
  initialMetricKeys,
  resetMetricKeys,
  persistPreferences = true,
  filePrefix,
  showStartEndRings = true,
  stitchGeometry,
}: RidePosterModalProps) {
  const [posterStyle, setPosterStyle] = useState<PosterStyle>(
    () => initialStyle ?? loadSavedPosterStyle()
  );
  const [selectedMetricKeys, setSelectedMetricKeys] = useState<PosterMetricKey[]>(
    () => initialMetricKeys ?? loadSavedPosterMetricKeys()
  );
  const [showMetricPicker, setShowMetricPicker] = useState(false);
  const [isSavingPoster, setIsSavingPoster] = useState(false);
  const [isSharingPoster, setIsSharingPoster] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<'saved' | 'error' | null>(null);
  const saveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!ride) return;
    setPosterStyle(initialStyle ?? loadSavedPosterStyle());
    setSelectedMetricKeys(initialMetricKeys ?? loadSavedPosterMetricKeys());
    setShowMetricPicker(false);
    setSaveFeedback(null);
  }, [ride, initialStyle, initialMetricKeys]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  const metricCatalog = useMemo(
    () => (ride ? buildPosterMetricCatalog(ride, lang) : []),
    [ride, lang]
  );

  const posterDataUrl = useMemo(() => {
    if (!ride) return null;
    return renderSingleRidePosterDataUrl({
      ride,
      lang,
      style: posterStyle,
      selectedKeys: selectedMetricKeys,
      brandText: t.appName,
      noGpsLabel: t.detail.noGps,
      showStartEndRings,
      stitchGeometry,
    });
  }, [
    ride,
    lang,
    posterStyle,
    selectedMetricKeys,
    t.appName,
    t.detail.noGps,
    showStartEndRings,
    stitchGeometry,
  ]);

  if (!ride || !posterDataUrl) return null;

  const safeName = (filePrefix ?? ride.fileName.replace(/\.fit$/i, '')) || 'ride';
  const fileName = `ridesync-${safeName}-${posterStyle}.png`;
  const defaultResetKeys = resetMetricKeys ?? DEFAULT_POSTER_METRIC_KEYS;

  const applyPosterStyle = (nextStyle: PosterStyle) => {
    setPosterStyle(nextStyle);
    if (persistPreferences) {
      try {
        if (typeof window !== 'undefined') {
          window.localStorage.setItem(POSTER_STYLE_STORAGE_KEY, nextStyle);
        }
      } catch {
        // Ignore storage errors
      }
    }
  };

  const applyMetricKeys = (nextKeys: PosterMetricKey[]) => {
    setSelectedMetricKeys(nextKeys);
    if (persistPreferences) {
      try {
        if (typeof window !== 'undefined') {
          window.localStorage.setItem(POSTER_METRICS_STORAGE_KEY, JSON.stringify(nextKeys));
        }
      } catch {
        // Ignore storage errors
      }
    }
  };

  const toggleMetricKey = (key: PosterMetricKey) => {
    const exists = selectedMetricKeys.includes(key);
    const next = exists
      ? selectedMetricKeys.filter((k) => k !== key)
      : [...selectedMetricKeys, key];
    applyMetricKeys(next);
  };

  const flashSaveStatus = (status: 'saved' | 'error') => {
    setSaveFeedback(status);
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      setSaveFeedback(null);
      saveTimerRef.current = null;
    }, 2400);
  };

  const handleDownloadPoster = async () => {
    if (isSavingPoster) return;
    setIsSavingPoster(true);
    try {
      const outcome = await savePosterImage(posterDataUrl, fileName);
      if (outcome === 'saved_gallery' || outcome === 'downloaded') {
        flashSaveStatus('saved');
      } else if (outcome === 'failed') {
        flashSaveStatus('error');
      }
    } finally {
      setIsSavingPoster(false);
    }
  };

  const handleSharePoster = async () => {
    if (isSharingPoster) return;
    setIsSharingPoster(true);
    try {
      const outcome = await sharePosterImage(
        posterDataUrl,
        fileName,
        formatRideDisplayTitle(ride, lang)
      );
      if (outcome === 'downloaded') {
        flashSaveStatus('saved');
      } else if (outcome === 'failed') {
        flashSaveStatus('error');
      }
    } finally {
      setIsSharingPoster(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
    >
      <div
        className="w-full max-w-[360px] sm:max-w-[390px] max-h-[92vh] flex flex-col rounded-[28px] bg-white dark:bg-[#14181F] shadow-2xl p-4 sm:p-5 gap-3.5 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Centered 1 / 2 numeric style switcher + right close */}
        <div className="relative flex items-center justify-center min-h-[38px] shrink-0">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 w-[112px]">
            {(
              [
                { id: 'editorial_ios', num: '1' },
                { id: 'stats_top', num: '2' },
              ] as const
            ).map((item) => {
              const active = posterStyle === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => applyPosterStyle(item.id)}
                  aria-pressed={active}
                  className={`min-h-[32px] rounded-lg text-xs font-bold tabular-nums transition-all cursor-pointer ${
                    active
                      ? 'bg-white dark:bg-[#14181F] text-[#111827] dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-[#111827] dark:hover:text-white'
                  }`}
                >
                  {item.num}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t.activities.tracksPosterClose}
            className="absolute right-0 w-9 h-9 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-[18px] h-[18px]" strokeWidth={2.2} />
          </button>
        </div>

        {/* Clean floating 9:16 poster preview */}
        <div className="flex items-center justify-center shrink-0">
          <img
            src={posterDataUrl}
            alt={formatRideDisplayTitle(ride, lang)}
            className={`${
              showMetricPicker ? 'max-h-[42vh]' : 'max-h-[56vh]'
            } w-auto mx-auto rounded-2xl object-contain shadow-[0_12px_32px_rgba(0,0,0,0.22)] transition-all`}
          />
        </div>

        {/* Clean metric summary toggle with Lucide chevron */}
        <div className="shrink-0">
          <div className="flex items-center justify-center">
            <button
              type="button"
              onClick={() => setShowMetricPicker((v) => !v)}
              className="px-3 py-1 rounded-lg text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-[#111827] dark:hover:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800/60 inline-flex items-center gap-1 transition-colors cursor-pointer"
            >
              <span className="truncate max-w-[240px]">
                {metricCatalog
                  .filter((c) => selectedMetricKeys.includes(c.key))
                  .map((c) => c.label)
                  .join(' · ') ||
                  (lang === 'zh' ? '距离 · 时间 · 均速' : 'Distance · Time · Speed')}
              </span>
              {showMetricPicker ? (
                <ChevronUp className="w-3.5 h-3.5 shrink-0 opacity-75" strokeWidth={2.2} />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-75" strokeWidth={2.2} />
              )}
            </button>
          </div>

          {showMetricPicker && (
            <div className="mt-2 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 max-h-[120px] overflow-y-auto no-scrollbar space-y-2">
              <div className="flex items-center justify-between px-0.5">
                <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                  {lang === 'zh' ? '选择显示数据' : 'Metrics'}
                </span>
                <button
                  type="button"
                  onClick={() => applyMetricKeys(defaultResetKeys)}
                  className="text-[11px] font-medium text-[var(--accent)] hover:opacity-80 cursor-pointer"
                >
                  {lang === 'zh' ? '恢复默认' : 'Reset'}
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {metricCatalog.map((cell) => {
                  const isActive = selectedMetricKeys.includes(cell.key);
                  return (
                    <button
                      key={cell.key}
                      type="button"
                      onClick={() => toggleMetricKey(cell.key)}
                      aria-pressed={isActive}
                      className={`px-2 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        isActive
                          ? 'bg-[var(--accent)] text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      {cell.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Clean minimalist action buttons */}
        <div className="grid grid-cols-2 gap-2.5 shrink-0">
          <button
            type="button"
            disabled={isSavingPoster}
            onClick={() => void handleDownloadPoster()}
            className="min-h-[44px] px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            {saveFeedback === 'saved' ? (
              <>
                <Check className="w-4 h-4 shrink-0" strokeWidth={2.4} />
                <span>{lang === 'zh' ? '已保存' : 'Saved'}</span>
              </>
            ) : saveFeedback === 'error' ? (
              <span>{lang === 'zh' ? '保存失败' : 'Failed'}</span>
            ) : (
              <>
                <Download className="w-4 h-4 shrink-0" strokeWidth={2.2} />
                <span>{t.activities.tracksPosterDownload}</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={isSharingPoster}
            onClick={() => void handleSharePoster()}
            className="min-h-[44px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-60 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <Share2 className="w-4 h-4 shrink-0" strokeWidth={2.2} />
            <span>{t.activities.tracksPosterShare}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
