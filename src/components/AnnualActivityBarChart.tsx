import { ChevronRight } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import type { Language, Translations } from '@/src/i18n/translations';
import type { RideRecord } from '@/src/types/ride';
import { formatDistanceKm, formatDuration } from '@/src/utils/format';

interface AnnualActivityBarChartProps {
  rides: RideRecord[];
  lang: Language;
  t: Translations;
}

type AnnualMetric = 'days' | 'distance' | 'rides' | 'ascent';

const METRIC_ORDER: AnnualMetric[] = ['days', 'distance', 'rides', 'ascent'];

interface MonthBucket {
  monthIndex: number;
  daysInMonth: number;
  activeDays: number;
  rideCount: number;
  distanceMeters: number;
  movingTimeSeconds: number;
  ascentMeters: number;
}

const EN_MONTH_SHORT = [
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OCT',
  'NOV',
  'DEC',
];

const ZH_MONTH_SHORT = [
  '1月',
  '2月',
  '3月',
  '4月',
  '5月',
  '6月',
  '7月',
  '8月',
  '9月',
  '10月',
  '11月',
  '12月',
];

function parseRideDate(ride: RideRecord): Date | null {
  const iso = ride.rideTime ?? ride.importedAt;
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function AnnualActivityBarChart({ rides, lang, t }: AnnualActivityBarChartProps) {
  const availableYears = useMemo(() => {
    const years = new Set<number>();
    for (const ride of rides) {
      const d = parseRideDate(ride);
      if (d) years.add(d.getFullYear());
    }
    if (years.size === 0) {
      years.add(new Date().getFullYear());
    }
    return Array.from(years).sort((a, b) => b - a);
  }, [rides]);

  const [selectedYear, setSelectedYear] = useState<number>(() => availableYears[0]);
  const [metric, setMetric] = useState<AnnualMetric>('days');
  const [expandedMonth, setExpandedMonth] = useState<number | null>(null);

  useEffect(() => {
    if (!availableYears.includes(selectedYear)) {
      setSelectedYear(availableYears[0]);
    }
  }, [availableYears, selectedYear]);

  useEffect(() => {
    setExpandedMonth(null);
  }, [selectedYear, metric]);

  const handleCycleMetric = () => {
    setExpandedMonth(null);
    setMetric((prev) => {
      const idx = METRIC_ORDER.indexOf(prev);
      return METRIC_ORDER[(idx + 1) % METRIC_ORDER.length];
    });
  };

  const { buckets, totalLabel, headingLabel, nextHeadingLabel, maxValue } = useMemo(() => {
    const daySets: Set<number>[] = Array.from({ length: 12 }, () => new Set<number>());
    const counts = new Array<number>(12).fill(0);
    const dists = new Array<number>(12).fill(0);
    const times = new Array<number>(12).fill(0);
    const ascents = new Array<number>(12).fill(0);

    for (const ride of rides) {
      const d = parseRideDate(ride);
      if (!d || d.getFullYear() !== selectedYear) continue;
      const m = d.getMonth();
      daySets[m].add(d.getDate());
      counts[m] += 1;
      dists[m] += ride.parsedData?.distanceMeters ?? ride.distanceMeters ?? 0;
      times[m] += ride.parsedData?.movingTimeSeconds ?? ride.movingTimeSeconds ?? 0;
      ascents[m] += ride.parsedData?.totalAscentMeters ?? 0;
    }

    const built: MonthBucket[] = Array.from({ length: 12 }, (_, m) => ({
      monthIndex: m,
      daysInMonth: new Date(selectedYear, m + 1, 0).getDate(),
      activeDays: daySets[m].size,
      rideCount: counts[m],
      distanceMeters: dists[m],
      movingTimeSeconds: times[m],
      ascentMeters: ascents[m],
    }));

    const getVal = (b: MonthBucket): number => {
      if (metric === 'days') return b.activeDays;
      if (metric === 'distance') return Math.round((b.distanceMeters / 1000) * 10) / 10;
      if (metric === 'rides') return b.rideCount;
      return Math.round(b.ascentMeters);
    };

    let maxVal = 0;
    let sumVal = 0;
    for (const b of built) {
      const v = getVal(b);
      sumVal += v;
      if (v > maxVal) maxVal = v;
    }

    const labelByMetric: Record<AnnualMetric, string> = {
      days: t.activities.annualDaysActive,
      distance: t.activities.annualDistance,
      rides: t.activities.annualRides,
      ascent: t.activities.annualAscent,
    };

    let formattedTotal = '0';
    if (metric === 'days') {
      formattedTotal = `${Math.round(sumVal)}`;
    } else if (metric === 'distance') {
      const totalKm = built.reduce((acc, b) => acc + b.distanceMeters, 0) / 1000;
      formattedTotal =
        totalKm >= 100 ? `${Math.round(totalKm).toLocaleString('en-US')}` : totalKm.toFixed(1);
    } else if (metric === 'rides') {
      formattedTotal = `${Math.round(sumVal)}`;
    } else {
      formattedTotal = Math.round(sumVal).toLocaleString('en-US');
    }

    const nextMetric = METRIC_ORDER[(METRIC_ORDER.indexOf(metric) + 1) % METRIC_ORDER.length];

    return {
      buckets: built,
      totalLabel: formattedTotal,
      headingLabel: labelByMetric[metric],
      nextHeadingLabel: labelByMetric[nextMetric],
      maxValue: maxVal,
    };
  }, [metric, rides, selectedYear, t.activities]);

  const monthNames = lang === 'zh' ? ZH_MONTH_SHORT : EN_MONTH_SHORT;

  const getNumericValue = (b: MonthBucket): number => {
    if (metric === 'days') return b.activeDays;
    if (metric === 'distance') return Math.round((b.distanceMeters / 1000) * 10) / 10;
    if (metric === 'rides') return b.rideCount;
    return Math.round(b.ascentMeters);
  };

  const formatBarValue = (val: number): string => {
    if (metric === 'distance') {
      return val >= 100 ? `${Math.round(val)}` : val.toFixed(1);
    }
    if (metric === 'ascent' && val >= 10000) {
      return `${(val / 1000).toFixed(1)}k`;
    }
    return `${Math.round(val)}`;
  };

  return (
    <section
      style={{
        backgroundImage:
          'radial-gradient(ellipse 68% 52% at 96% 8%, rgb(var(--accent-rgb) / 0.09), transparent 68%)',
      }}
      className="rounded-[28px] bg-white/95 dark:bg-[#14181F] border border-white/90 dark:border-slate-800/90 shadow-[0_6px_22px_rgba(15,23,42,0.04)] dark:shadow-none px-5 py-5 sm:px-7 sm:py-7 text-[#111827] dark:text-white relative overflow-hidden"
    >
      {/* Top Row: Animated Metric Title (Left) + Year Switcher (Right) */}
      <div className="flex items-center justify-between gap-2.5 min-h-[24px]">
        <div className="min-w-0 flex-1 overflow-hidden">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span
              key={metric}
              initial={{ x: 24, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: -24, opacity: 0 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="inline-block text-xs sm:text-[13px] font-bold tracking-[0.08em] uppercase text-slate-500 dark:text-slate-400 whitespace-nowrap"
            >
              {headingLabel}
            </motion.span>
          </AnimatePresence>
        </div>

        {availableYears.length > 1 ? (
          <div className="inline-flex items-center rounded-lg bg-slate-100 dark:bg-slate-800/80 p-0.5 shrink-0">
            {availableYears.map((yr) => {
              const activeYr = yr === selectedYear;
              return (
                <button
                  key={yr}
                  type="button"
                  onClick={() => setSelectedYear(yr)}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-bold tabular-nums transition-colors cursor-pointer whitespace-nowrap ${
                    activeYr
                      ? 'bg-white dark:bg-[#1E242E] text-[#111827] dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-[#111827] dark:hover:text-white'
                  }`}
                >
                  {yr}
                </button>
              );
            })}
          </div>
        ) : (
          <span className="text-xs font-semibold tabular-nums text-slate-400 dark:text-slate-500 whitespace-nowrap shrink-0">
            {selectedYear}
          </span>
        )}
      </div>

      {/* Hero Total Number Row + Far-Right Slide Switch Arrow */}
      <div className="mt-2 mb-5 sm:mb-6 flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1 overflow-hidden">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div
              key={`${selectedYear}-${metric}`}
              initial={{ x: 36, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: -36, opacity: 0 }}
              transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
              className="w-full flex items-baseline gap-3"
            >
              <div className="text-[46px] sm:text-[56px] font-black tracking-tight tabular-nums leading-none text-[#111827] dark:text-white">
                {totalLabel}
              </div>
              {rides.length === 0 && (
                <p className="text-xs text-slate-400 dark:text-slate-500 truncate">
                  {t.activities.annualEmptyHint}
                </p>
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        <button
          type="button"
          onClick={handleCycleMetric}
          aria-label={
            lang === 'zh' ? `切换到 ${nextHeadingLabel}` : `Switch to ${nextHeadingLabel}`
          }
          title={
            lang === 'zh' ? `切换到 ${nextHeadingLabel}` : `Switch to ${nextHeadingLabel}`
          }
          className="min-h-[44px] min-w-[44px] -mr-1 rounded-full bg-slate-100/80 dark:bg-white/[0.08] hover:bg-[rgb(var(--accent-rgb)/0.14)] dark:hover:bg-[rgb(var(--accent-rgb)/0.22)] text-slate-600 dark:text-slate-300 hover:text-[var(--accent)] flex items-center justify-center active:scale-95 transition-all cursor-pointer shrink-0 group"
        >
          <ChevronRight
            className="w-6 h-6 transition-transform duration-200 group-hover:translate-x-0.5"
            strokeWidth={2.3}
          />
        </button>
      </div>

      {/* Sliding 12-Month Segmented Capsule Bar Rows */}
      <div className="overflow-hidden">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            key={`${selectedYear}-${metric}`}
            initial={{ x: 48, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: -48, opacity: 0 }}
            transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
            className="w-full space-y-2 sm:space-y-2.5"
          >
            {buckets.map((bucket) => {
              const val = getNumericValue(bucket);
              const isPeak = maxValue > 0 && val === maxValue;
              const isZero = val <= 0;

              const capacity =
                metric === 'days'
                  ? bucket.daysInMonth
                  : maxValue > 0
                  ? maxValue * 1.08
                  : 1;
              const rawRatio = capacity > 0 ? Math.min(1, Math.max(0, val / capacity)) : 0;
              const showRemainder = rawRatio < 0.955;
              const isExpanded = expandedMonth === bucket.monthIndex;

              return (
                <div key={bucket.monthIndex}>
                  <button
                    type="button"
                    onClick={() => {
                      if (bucket.rideCount > 0) {
                        setExpandedMonth((prev) =>
                          prev === bucket.monthIndex ? null : bucket.monthIndex
                        );
                      }
                    }}
                    disabled={bucket.rideCount === 0}
                    aria-expanded={bucket.rideCount > 0 ? isExpanded : undefined}
                    className={`w-full flex items-center gap-3 text-left group ${
                      bucket.rideCount > 0 ? 'cursor-pointer' : 'cursor-default'
                    }`}
                  >
                    {/* Left Month Label */}
                    <span
                      className={`w-9 sm:w-10 shrink-0 text-xs sm:text-[13px] font-bold tracking-wide tabular-nums whitespace-nowrap transition-colors ${
                        isZero
                          ? 'text-slate-300 dark:text-slate-600'
                          : isPeak
                          ? 'text-[#111827] dark:text-white'
                          : 'text-[var(--accent)]'
                      }`}
                    >
                      {monthNames[bucket.monthIndex]}
                    </span>

                    {/* Segmented Pill Bar: Left Filled Capsule + Small Gap + Right Remainder Capsule */}
                    <div className="flex-1 min-w-0 h-7 sm:h-8 flex items-center gap-1.5">
                      {isZero ? (
                        <div className="w-full h-full rounded-full bg-slate-100 dark:bg-slate-800/60 flex items-center px-3">
                          <span className="text-[11px] font-bold tabular-nums text-slate-400 dark:text-slate-500">
                            0
                          </span>
                        </div>
                      ) : (
                        <>
                          <div
                            style={{
                              width: showRemainder ? `${rawRatio * 100}%` : '100%',
                              minWidth: '38px',
                            }}
                            className={`h-full rounded-full flex items-center justify-end px-3 transition-all duration-200 group-hover:brightness-105 ${
                              isPeak
                                ? 'bg-[#111827] dark:bg-white'
                                : 'bg-[var(--accent)]'
                            }`}
                          >
                            <span
                              className={`text-xs sm:text-[13px] font-extrabold tabular-nums leading-none whitespace-nowrap ${
                                isPeak
                                  ? 'text-white dark:text-[#111827]'
                                  : 'text-white'
                              }`}
                            >
                              {formatBarValue(val)}
                            </span>
                          </div>

                          {showRemainder && (
                            <div
                              aria-hidden="true"
                              className={`flex-1 min-w-[8px] h-full rounded-full transition-colors ${
                                isPeak
                                  ? 'bg-slate-200/85 dark:bg-white/[0.16]'
                                  : 'bg-[rgb(var(--accent-rgb)/0.14)] dark:bg-[rgb(var(--accent-rgb)/0.18)]'
                              }`}
                            />
                          )}
                        </>
                      )}
                    </div>
                  </button>

                  {/* Expandable Single-Line Month Breakdown on Tap */}
                  {isExpanded && bucket.rideCount > 0 && (
                    <div className="pl-12 sm:pl-13 pt-1.5 pb-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      <span>
                        {lang === 'zh' ? `${bucket.activeDays} 天活跃` : `${bucket.activeDays} days`}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {lang === 'zh' ? `${bucket.rideCount} 次骑行` : `${bucket.rideCount} rides`}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{formatDistanceKm(bucket.distanceMeters)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatDuration(bucket.movingTimeSeconds)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{Math.round(bucket.ascentMeters).toLocaleString('en-US')} m</span>
                    </div>
                  )}
                </div>
              );
            })}
          </motion.div>
        </AnimatePresence>
      </div>
    </section>
  );
}
