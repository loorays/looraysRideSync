import { HelpCircle } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Language, Translations } from '@/src/i18n/translations';
import type { RideRecord } from '@/src/types/ride';
import { formatDuration } from '@/src/utils/format';
import {
  type AthleteThresholds,
  computeRideZoneAnalysis,
  type ZoneBucket,
} from '@/src/utils/rideAnalytics';

interface RideZonesCardProps {
  ride: RideRecord;
  thresholds: AthleteThresholds;
  lang: Language;
  t: Translations;
}

const POWER_OPACITIES = [0.22, 0.34, 0.48, 0.62, 0.76, 0.88, 1] as const;
const HR_OPACITIES = [0.24, 0.4, 0.58, 0.78, 1] as const;

const ZH_POWER_SHORT = ['Z1 恢复', 'Z2 耐力', 'Z3 节奏', 'Z4 阈值', 'Z5 摄氧', 'Z6 无氧', 'Z7 冲刺'];
const EN_POWER_SHORT = ['Z1 Recovery', 'Z2 Endurance', 'Z3 Tempo', 'Z4 Threshold', 'Z5 VO2 Max', 'Z6 Anaerobic', 'Z7 Sprint'];
const ZH_HR_SHORT = ['Z1 恢复', 'Z2 有氧', 'Z3 节奏', 'Z4 阈值', 'Z5 极限'];
const EN_HR_SHORT = ['Z1 Recovery', 'Z2 Aerobic', 'Z3 Tempo', 'Z4 Threshold', 'Z5 Max'];

function formatHrRangeBpm(bucket: ZoneBucket, index: number): string {
  if (index === 0 && bucket.maxVal !== null) {
    return `< ${bucket.maxVal + 1} bpm`;
  }
  if (bucket.maxVal === null) {
    return `≥ ${bucket.minVal} bpm`;
  }
  return `${bucket.minVal}–${bucket.maxVal} bpm`;
}

export function RideZonesCard({ ride, thresholds, lang, t }: RideZonesCardProps) {
  const analysis = useMemo(
    () => computeRideZoneAnalysis(ride, thresholds),
    [ride, thresholds]
  );

  const [mode, setMode] = useState<'power' | 'hr'>(() =>
    analysis.hasPower ? 'power' : 'hr'
  );
  const [showHrInfo, setShowHrInfo] = useState(false);
  const hrInfoRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setShowHrInfo(false);
    if (mode === 'power' && !analysis.hasPower && analysis.hasHr) {
      setMode('hr');
    } else if (mode === 'hr' && !analysis.hasHr && analysis.hasPower) {
      setMode('power');
    } else if (analysis.hasPower && !analysis.hasHr) {
      setMode('power');
    }
  }, [analysis.hasHr, analysis.hasPower, mode, ride.id]);

  useEffect(() => {
    if (!showHrInfo) return;
    const handlePointerDownOutside = (e: PointerEvent) => {
      if (hrInfoRef.current && !hrInfoRef.current.contains(e.target as Node)) {
        setShowHrInfo(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowHrInfo(false);
      }
    };
    window.addEventListener('pointerdown', handlePointerDownOutside);
    window.addEventListener('keydown', handleEscape);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDownOutside);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [showHrInfo]);

  if (!analysis.hasPower && !analysis.hasHr) {
    return null;
  }

  const activeMode: 'power' | 'hr' =
    mode === 'power' && analysis.hasPower
      ? 'power'
      : analysis.hasHr
      ? 'hr'
      : 'power';

  const buckets = activeMode === 'power' ? analysis.powerZones : analysis.hrZones;
  const opacities = activeMode === 'power' ? POWER_OPACITIES : HR_OPACITIES;
  const labels =
    activeMode === 'power'
      ? lang === 'zh'
        ? ZH_POWER_SHORT
        : EN_POWER_SHORT
      : lang === 'zh'
      ? ZH_HR_SHORT
      : EN_HR_SHORT;

  const effortLabel = t.activities.zonesEffortLabels[analysis.effortCategory];
  const maxPct = Math.max(1, ...buckets.map((b) => b.pct));

  return (
    <section className="p-5 sm:p-6 rounded-[24px] bg-white/95 dark:bg-[#14181F] border border-black/[0.05] dark:border-slate-800/90 shadow-[0_6px_22px_rgba(15,23,42,0.035)] dark:shadow-none space-y-5">
      {/* Minimal Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-baseline gap-2 min-w-0">
          <h3 className="text-sm sm:text-base font-bold text-[#111827] dark:text-white whitespace-nowrap">
            {t.activities.zonesTitle}
          </h3>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
            ·
          </span>
          <span className="text-xs sm:text-sm font-semibold text-[var(--accent)] truncate">
            {effortLabel}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {analysis.hasPower && analysis.hasHr ? (
            <div
              role="tablist"
              aria-label={t.activities.zonesTitle}
              className="inline-flex items-center p-0.5 rounded-xl bg-slate-100/90 dark:bg-slate-800/80 shrink-0"
            >
              {(
                [
                  { id: 'power', label: lang === 'zh' ? '功率' : 'Power' },
                  { id: 'hr', label: lang === 'zh' ? '心率' : 'HR' },
                ] as const
              ).map((tab) => {
                const active = activeMode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      if (tab.id !== 'hr') setShowHrInfo(false);
                      setMode(tab.id);
                    }}
                    className={`px-3 py-1 rounded-[10px] text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-white dark:bg-[#1E2430] text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          ) : (
            <span className="text-xs font-medium text-slate-400 dark:text-slate-500 shrink-0">
              {activeMode === 'power'
                ? lang === 'zh'
                  ? '功率'
                  : 'Power'
                : lang === 'zh'
                ? '心率'
                : 'HR'}
            </span>
          )}

          {activeMode === 'hr' && (
            <div ref={hrInfoRef} className="relative">
              <button
                type="button"
                onClick={() => setShowHrInfo((prev) => !prev)}
                aria-label={t.activities.zonesHrInfoAria}
                aria-haspopup="dialog"
                aria-expanded={showHrInfo}
                className={`w-8 h-8 -mr-1 rounded-full flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                  showHrInfo
                    ? 'bg-slate-100 dark:bg-slate-800 text-[var(--accent)]'
                    : 'text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/80'
                }`}
              >
                <HelpCircle className="w-[17px] h-[17px]" strokeWidth={2} />
              </button>

              <AnimatePresence>
                {showHrInfo && (
                  <motion.div
                    role="dialog"
                    aria-label={t.activities.zonesHrModalTitle}
                    initial={{ opacity: 0, y: -6, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -4, scale: 0.96 }}
                    transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                    className="absolute right-0 top-full mt-2 z-30 w-max min-w-[264px] sm:min-w-[284px] max-w-[calc(100vw-3rem)] p-3 rounded-2xl bg-white/96 dark:bg-[#161B23]/96 backdrop-blur-xl border border-black/[0.07] dark:border-slate-700/80 shadow-[0_14px_38px_rgba(15,23,42,0.14)] dark:shadow-[0_18px_44px_rgba(0,0,0,0.55)]"
                  >
                    <div className="px-2 pt-0.5 pb-2 mb-1 border-b border-black/[0.05] dark:border-slate-800/80 flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#111827] dark:text-white whitespace-nowrap">
                        {t.activities.zonesHrModalTitle}
                      </span>
                      <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500 tabular-nums whitespace-nowrap">
                        {t.activities.zonesHrModalRef(analysis.maxHeartRateBpm)}
                      </span>
                    </div>

                    <div className="space-y-0.5">
                      {analysis.hrZones.map((bucket, idx) => {
                        const zoneName = (lang === 'zh' ? ZH_HR_SHORT : EN_HR_SHORT)[idx] ?? bucket.zone;
                        const pctBand = t.activities.zonesHrPctRanges[idx] ?? '';
                        return (
                          <div
                            key={bucket.zone}
                            className="px-2 py-1.5 rounded-xl flex items-center justify-between gap-3"
                          >
                            <div className="flex items-baseline gap-1.5 min-w-0">
                              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                                {zoneName}
                              </span>
                              <span className="text-[10px] text-slate-400 dark:text-slate-500 tabular-nums whitespace-nowrap">
                                {pctBand}
                              </span>
                            </div>

                            <span className="text-xs font-semibold text-[var(--accent)] tabular-nums whitespace-nowrap shrink-0">
                              {formatHrRangeBpm(bucket, idx)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}
        </div>
      </div>

      {/* Minimalist Single-Line Zone Bars */}
      <div className="space-y-3">
        {buckets.map((bucket, idx) => {
          const label = labels[idx] ?? bucket.zone;
          const barWidth = bucket.pct > 0 ? Math.max(4, (bucket.pct / maxPct) * 100) : 0;
          const isEmpty = bucket.pct === 0;
          const opacity = opacities[idx] ?? 1;

          return (
            <div key={bucket.zone} className="flex items-center gap-2.5 sm:gap-3">
              <span
                className={`${
                  lang === 'zh' ? 'w-[68px]' : 'w-[80px]'
                } sm:w-24 shrink-0 text-xs font-medium whitespace-nowrap ${
                  isEmpty
                    ? 'text-slate-400 dark:text-slate-500'
                    : 'text-slate-700 dark:text-slate-200'
                }`}
              >
                {label}
              </span>

              <div className="flex-1 min-w-[40px] h-2 rounded-full bg-slate-100 dark:bg-slate-800/75 overflow-hidden">
                {barWidth > 0 && (
                  <motion.div
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{ duration: 0.34, delay: idx * 0.025, ease: [0.16, 1, 0.3, 1] }}
                    style={{
                      width: `${barWidth}%`,
                      backgroundColor: 'var(--accent)',
                      opacity,
                      transformOrigin: 'left center',
                    }}
                    className="h-full rounded-full"
                  />
                )}
              </div>

              {activeMode === 'hr' && (
                <span
                  className={`w-[54px] sm:w-[62px] shrink-0 text-right text-[11px] tabular-nums whitespace-nowrap ${
                    isEmpty || bucket.seconds <= 0
                      ? 'text-slate-300 dark:text-slate-600'
                      : 'text-slate-500 dark:text-slate-400 font-medium'
                  }`}
                >
                  {formatDuration(bucket.seconds)}
                </span>
              )}

              <span
                className={`w-9 shrink-0 text-right text-xs tabular-nums font-semibold whitespace-nowrap ${
                  isEmpty
                    ? 'text-slate-300 dark:text-slate-600'
                    : 'text-slate-900 dark:text-white'
                }`}
              >
                {bucket.pct}%
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
