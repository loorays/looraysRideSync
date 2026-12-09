import { motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import type { Language, Translations } from '@/src/i18n/translations';
import type { RideRecord } from '@/src/types/ride';
import {
  type AthleteThresholds,
  computeRideZoneAnalysis,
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

export function RideZonesCard({ ride, thresholds, lang, t }: RideZonesCardProps) {
  const analysis = useMemo(
    () => computeRideZoneAnalysis(ride, thresholds),
    [ride, thresholds]
  );

  const [mode, setMode] = useState<'power' | 'hr'>(() =>
    analysis.hasPower ? 'power' : 'hr'
  );

  useEffect(() => {
    if (mode === 'power' && !analysis.hasPower && analysis.hasHr) {
      setMode('hr');
    } else if (mode === 'hr' && !analysis.hasHr && analysis.hasPower) {
      setMode('power');
    } else if (analysis.hasPower && !analysis.hasHr) {
      setMode('power');
    }
  }, [analysis.hasHr, analysis.hasPower, mode, ride.id]);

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
                  onClick={() => setMode(tab.id)}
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
      </div>

      {/* Minimalist Single-Line Zone Bars */}
      <div className="space-y-3">
        {buckets.map((bucket, idx) => {
          const label = labels[idx] ?? bucket.zone;
          const barWidth = bucket.pct > 0 ? Math.max(4, (bucket.pct / maxPct) * 100) : 0;
          const isEmpty = bucket.pct === 0;
          const opacity = opacities[idx] ?? 1;

          return (
            <div key={bucket.zone} className="flex items-center gap-3">
              <span
                className={`w-20 sm:w-24 shrink-0 text-xs font-medium whitespace-nowrap ${
                  isEmpty
                    ? 'text-slate-400 dark:text-slate-500'
                    : 'text-slate-700 dark:text-slate-200'
                }`}
              >
                {label}
              </span>

              <div className="flex-1 h-2 rounded-full bg-slate-100 dark:bg-slate-800/75 overflow-hidden">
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

              <span
                className={`w-10 shrink-0 text-right text-xs tabular-nums font-semibold ${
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
