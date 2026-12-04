import { AnimatePresence, motion } from 'motion/react';
import { type CSSProperties, useEffect, useMemo, useRef, useState } from 'react';
import { AppIcon } from '@/src/components/AppIcon';
import type { Language, Translations } from '@/src/i18n/translations';
import type { RideRecord } from '@/src/types/ride';
import { formatDistanceKm, formatDuration, formatTimeOnly } from '@/src/utils/format';

const MONTH_TITLE_VARIANTS = {
  enter: (dir: number) => ({ x: dir >= 0 ? 24 : -24, opacity: 0 }),
  center: { x: 0, opacity: 1 },
  exit: (dir: number) => ({ x: dir >= 0 ? -24 : 24, opacity: 0 }),
};

const MONTH_BODY_VARIANTS = {
  enter: (dir: number) => ({ x: dir >= 0 ? 48 : -48, opacity: 0 }),
  center: { x: 0, opacity: 1 },
  exit: (dir: number) => ({ x: dir >= 0 ? -48 : 48, opacity: 0 }),
};

interface ActivitiesStatsCalendarProps {
  rides: RideRecord[];
  lang: Language;
  t: Translations;
  onInspectRide: (ride: RideRecord) => void;
}

const ZH_MONTHS = [
  '一月',
  '二月',
  '三月',
  '四月',
  '五月',
  '六月',
  '七月',
  '八月',
  '九月',
  '十月',
  '十一月',
  '十二月',
];

const EN_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function parseRideDate(ride: RideRecord): Date | null {
  const iso = ride.rideTime ?? ride.importedAt;
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

function getLatestRideMonth(rides: RideRecord[]): { year: number; month: number } {
  let latestTs = -Infinity;
  for (const ride of rides) {
    const d = parseRideDate(ride);
    if (d && d.getTime() > latestTs) {
      latestTs = d.getTime();
    }
  }
  if (Number.isFinite(latestTs)) {
    const d = new Date(latestTs);
    return { year: d.getFullYear(), month: d.getMonth() };
  }
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() };
}

function getDistanceToneStyle(dayDistanceMeters: number, maxMonthDistanceMeters: number): CSSProperties {
  const dayKm = Math.max(0, dayDistanceMeters / 1000);
  const refKm = Math.max(60, maxMonthDistanceMeters / 1000);
  const score = Math.min(1, dayKm / refKm);

  if (score < 0.25) {
    return {
      '--day-bg': 'color-mix(in srgb, var(--accent) 62%, #FFFFFF)',
      '--day-bg-dark': 'rgb(var(--accent-rgb) / 0.36)',
    } as CSSProperties;
  }
  if (score < 0.5) {
    return {
      '--day-bg': 'color-mix(in srgb, var(--accent) 82%, #FFFFFF)',
      '--day-bg-dark': 'rgb(var(--accent-rgb) / 0.58)',
    } as CSSProperties;
  }
  if (score < 0.78) {
    return {
      '--day-bg': 'var(--accent)',
      '--day-bg-dark': 'rgb(var(--accent-rgb) / 0.80)',
    } as CSSProperties;
  }
  return {
    '--day-bg': 'color-mix(in srgb, var(--accent) 72%, #000000)',
    '--day-bg-dark': 'var(--accent)',
  } as CSSProperties;
}

export function ActivitiesStatsCalendar({
  rides,
  lang,
  t,
  onInspectRide,
}: ActivitiesStatsCalendarProps) {
  const [displayMonth, setDisplayMonth] = useState<{ year: number; month: number }>(() =>
    getLatestRideMonth(rides)
  );
  const [slideDirection, setSlideDirection] = useState(1);
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const userNavigatedRef = useRef(false);

  // Sync to latest ride month when rides populate asynchronously before user switches months
  useEffect(() => {
    if (!userNavigatedRef.current && rides.length > 0) {
      setDisplayMonth(getLatestRideMonth(rides));
    }
  }, [rides]);

  const handlePrevMonth = () => {
    userNavigatedRef.current = true;
    setSelectedDay(null);
    setSlideDirection(-1);
    setDisplayMonth((prev) =>
      prev.month === 0 ? { year: prev.year - 1, month: 11 } : { year: prev.year, month: prev.month - 1 }
    );
  };

  const handleNextMonth = () => {
    userNavigatedRef.current = true;
    setSelectedDay(null);
    setSlideDirection(1);
    setDisplayMonth((prev) =>
      prev.month === 11 ? { year: prev.year + 1, month: 0 } : { year: prev.year, month: prev.month + 1 }
    );
  };

  const { monthlyStats, dayRideMap, dayDistanceMap, maxDayDistanceMeters, calendarCells } =
    useMemo(() => {
      const { year, month } = displayMonth;
      let totalDistanceMeters = 0;
      let totalMovingSeconds = 0;
      let totalAscentMeters = 0;
      let totalCalories = 0;
      const byDay = new Map<number, RideRecord[]>();
      const distByDay = new Map<number, number>();
      let maxDayDist = 0;

      for (const ride of rides) {
        const d = parseRideDate(ride);
        if (!d) continue;
        if (d.getFullYear() !== year || d.getMonth() !== month) continue;

        const dist = ride.parsedData?.distanceMeters ?? ride.distanceMeters ?? 0;
        totalDistanceMeters += dist;
        totalMovingSeconds += ride.parsedData?.movingTimeSeconds ?? ride.movingTimeSeconds ?? 0;
        totalAscentMeters += ride.parsedData?.totalAscentMeters ?? 0;
        totalCalories += ride.parsedData?.totalCalories ?? 0;

        const dayNum = d.getDate();
        const list = byDay.get(dayNum);
        if (list) {
          list.push(ride);
        } else {
          byDay.set(dayNum, [ride]);
        }

        const nextDayDist = (distByDay.get(dayNum) ?? 0) + dist;
        distByDay.set(dayNum, nextDayDist);
        if (nextDayDist > maxDayDist) {
          maxDayDist = nextDayDist;
        }
      }

      // Build Monday-first calendar cells
      const firstDay = new Date(year, month, 1);
      const leadingCount = (firstDay.getDay() + 6) % 7;
      const daysInMonth = new Date(year, month + 1, 0).getDate();
      const prevMonthLastDay = new Date(year, month, 0).getDate();
      const trailingCount = (7 - ((leadingCount + daysInMonth) % 7)) % 7;

      const cells: {
        key: string;
        dayNumber: number;
        inCurrentMonth: boolean;
      }[] = [];

      for (let i = leadingCount - 1; i >= 0; i--) {
        const dayNumber = prevMonthLastDay - i;
        cells.push({
          key: `prev-${dayNumber}`,
          dayNumber,
          inCurrentMonth: false,
        });
      }

      for (let d = 1; d <= daysInMonth; d++) {
        cells.push({
          key: `cur-${d}`,
          dayNumber: d,
          inCurrentMonth: true,
        });
      }

      for (let d = 1; d <= trailingCount; d++) {
        cells.push({
          key: `next-${d}`,
          dayNumber: d,
          inCurrentMonth: false,
        });
      }

      return {
        monthlyStats: {
          totalDistanceMeters,
          totalMovingSeconds,
          totalAscentMeters,
          totalCalories,
          ridingDays: byDay.size,
        },
        dayRideMap: byDay,
        dayDistanceMap: distByDay,
        maxDayDistanceMeters: maxDayDist,
        calendarCells: cells,
      };
    }, [displayMonth, rides]);

  const today = new Date();
  const isCurrentYearMonth =
    today.getFullYear() === displayMonth.year && today.getMonth() === displayMonth.month;
  const todayDate = today.getDate();

  const totalSec = Math.max(0, Math.round(monthlyStats.totalMovingSeconds));
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);

  const distanceKmText = (monthlyStats.totalDistanceMeters / 1000).toFixed(1);
  const ascentText = Math.round(monthlyStats.totalAscentMeters).toLocaleString('en-US');
  const caloriesText = Math.round(monthlyStats.totalCalories).toLocaleString('en-US');

  const monthHeading =
    lang === 'zh'
      ? `${ZH_MONTHS[displayMonth.month]} ${displayMonth.year}`
      : `${EN_MONTHS[displayMonth.month]} ${displayMonth.year}`;

  const selectedDayRides = selectedDay !== null ? (dayRideMap.get(selectedDay) ?? []) : [];

  const monthKey = `${displayMonth.year}-${displayMonth.month}`;

  return (
    <div className="space-y-4">
      <section className="rounded-[28px] bg-white/95 dark:bg-[#14181F] border border-white/90 dark:border-slate-800/90 shadow-[0_6px_22px_rgba(15,23,42,0.04)] dark:shadow-none px-4 py-5 sm:px-7 sm:py-7 overflow-hidden">
        {/* Top Row: Left Switch-Month Arrow + Sliding Month Title + Right Switch-Month Arrow */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-1 sm:gap-1.5 min-w-0">
            <button
              type="button"
              onClick={handlePrevMonth}
              aria-label={t.activities.statsPrevMonth}
              title={t.activities.statsPrevMonth}
              className="w-9 h-9 -ml-1.5 rounded-full flex items-center justify-center text-[#111827] dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all cursor-pointer shrink-0"
            >
              <AppIcon name="chevron_left" className="text-[24px]" />
            </button>

            <div className="min-w-0 overflow-hidden">
              <AnimatePresence mode="popLayout" initial={false} custom={slideDirection}>
                <motion.h2
                  key={monthKey}
                  custom={slideDirection}
                  variants={MONTH_TITLE_VARIANTS}
                  initial="enter"
                  animate="center"
                  exit="exit"
                  transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                  className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#111827] dark:text-white truncate whitespace-nowrap"
                >
                  {monthHeading}
                </motion.h2>
              </AnimatePresence>
            </div>

            <button
              type="button"
              onClick={handleNextMonth}
              aria-label={t.activities.statsNextMonth}
              title={t.activities.statsNextMonth}
              className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 dark:text-slate-500 hover:text-[#111827] dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all cursor-pointer shrink-0"
            >
              <AppIcon name="chevron_right" className="text-[20px]" />
            </button>
          </div>
        </div>

        <div className="overflow-hidden">
          <AnimatePresence mode="popLayout" initial={false} custom={slideDirection}>
            <motion.div
              key={monthKey}
              custom={slideDirection}
              variants={MONTH_BODY_VARIANTS}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
              className="w-full"
            >
        {/* 4-Column KPI Strip */}
        <div className="mt-5 mb-6 grid grid-cols-4 divide-x divide-slate-200/80 dark:divide-slate-800">
          {/* Distance */}
          <div className="flex flex-col items-center text-center px-1 sm:px-2">
            <div className="flex items-baseline justify-center gap-0.5 tabular-nums whitespace-nowrap">
              <span className="text-[15px] sm:text-xl font-extrabold tracking-tight text-[#111827] dark:text-white">
                {distanceKmText}
              </span>
              <span className="text-[10px] sm:text-xs font-semibold text-[#111827] dark:text-slate-200">
                km
              </span>
            </div>
            <span className="mt-1 text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
              {t.activities.statsTotalDistance}
            </span>
          </div>

          {/* Riding Time */}
          <div className="flex flex-col items-center text-center px-1 sm:px-2">
            <div className="flex items-baseline justify-center gap-0.5 tabular-nums whitespace-nowrap">
              <span className="text-[15px] sm:text-xl font-extrabold tracking-tight text-[#111827] dark:text-white">
                {hours}
              </span>
              <span className="text-[10px] sm:text-xs font-semibold text-[#111827] dark:text-slate-200 mr-0.5">
                h
              </span>
              <span className="text-[15px] sm:text-xl font-extrabold tracking-tight text-[#111827] dark:text-white">
                {mins}
              </span>
              <span className="text-[10px] sm:text-xs font-semibold text-[#111827] dark:text-slate-200">
                m
              </span>
            </div>
            <span className="mt-1 text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
              {t.activities.statsRidingTime}
            </span>
          </div>

          {/* Total Ascent */}
          <div className="flex flex-col items-center text-center px-1 sm:px-2">
            <div className="flex items-baseline justify-center gap-0.5 tabular-nums whitespace-nowrap">
              <span className="text-[15px] sm:text-xl font-extrabold tracking-tight text-[#111827] dark:text-white">
                {ascentText}
              </span>
              <span className="text-[10px] sm:text-xs font-semibold text-[#111827] dark:text-slate-200">
                m
              </span>
            </div>
            <span className="mt-1 text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
              {t.activities.statsTotalAscent}
            </span>
          </div>

          {/* Calories */}
          <div className="flex flex-col items-center text-center px-1 sm:px-2">
            <div className="flex items-baseline justify-center gap-0.5 tabular-nums whitespace-nowrap">
              <span className="text-[15px] sm:text-xl font-extrabold tracking-tight text-[#111827] dark:text-white">
                {caloriesText}
              </span>
              <span className="text-[10px] sm:text-xs font-semibold text-[#111827] dark:text-slate-200">
                kcal
              </span>
            </div>
            <span className="mt-1 text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
              {t.activities.statsCalories}
            </span>
          </div>
        </div>

        {/* Calendar Grid + Vertical Flame Streak Pill */}
        <div className="flex items-start gap-3 sm:gap-5">
          {/* 7-Column Monday-First Grid with Airy Circle Spacing */}
          <div className="flex-1 min-w-0">
            <div className="grid grid-cols-7 gap-y-2.5 sm:gap-y-3 gap-x-1.5 sm:gap-x-2.5 place-items-center">
              {t.activities.statsWeekdays.map((weekday, idx) => (
                <div
                  key={`${weekday}-${idx}`}
                  className="h-6 flex items-center justify-center text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 select-none"
                >
                  {weekday}
                </div>
              ))}

              {calendarCells.map((cell) => {
                if (!cell.inCurrentMonth) {
                  return (
                    <div
                      key={cell.key}
                      className="w-7 h-7 sm:w-8 sm:h-8 flex items-center justify-center text-[11px] sm:text-xs font-medium tabular-nums text-slate-300 dark:text-slate-600 select-none"
                    >
                      {cell.dayNumber}
                    </div>
                  );
                }

                const dayRides = dayRideMap.get(cell.dayNumber) ?? [];
                const hasRides = dayRides.length > 0;
                const isTodayCell = isCurrentYearMonth && cell.dayNumber === todayDate;
                const isSelected = selectedDay === cell.dayNumber;

                if (hasRides) {
                  const dayDistanceMeters = dayDistanceMap.get(cell.dayNumber) ?? 0;
                  const buttonStyle = getDistanceToneStyle(
                    dayDistanceMeters,
                    maxDayDistanceMeters
                  );
                  const distLabel = formatDistanceKm(dayDistanceMeters);

                  return (
                    <button
                      key={cell.key}
                      type="button"
                      style={buttonStyle}
                      onClick={() => {
                        if (dayRides.length === 1) {
                          onInspectRide(dayRides[0]);
                        } else {
                          setSelectedDay((prev) =>
                            prev === cell.dayNumber ? null : cell.dayNumber
                          );
                        }
                      }}
                      title={`${displayMonth.month + 1}/${cell.dayNumber} · ${distLabel}`}
                      aria-label={`${displayMonth.month + 1}/${cell.dayNumber} · ${distLabel}`}
                      className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full border-0 bg-[var(--day-bg)] dark:bg-[var(--day-bg-dark)] text-white flex items-center justify-center hover:scale-105 active:scale-95 transition-transform cursor-pointer ${
                        isSelected ? 'scale-110' : ''
                      }`}
                    >
                      <svg
                        className="w-[15px] h-[15px] sm:w-[17px] sm:h-[17px]"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <circle cx="5.5" cy="16" r="3.3" />
                        <circle cx="18.5" cy="16" r="3.3" />
                        <path d="M5.5 16L9.8 10H15.2L18.5 16" />
                        <path d="M9.8 10L12 16H5.5" />
                        <path d="M14.2 7.5H16.5L15.2 10" />
                        <path d="M8.5 7.5H11" />
                      </svg>
                    </button>
                  );
                }

                if (isTodayCell) {
                  return (
                    <div
                      key={cell.key}
                      className="w-7 h-7 sm:w-8 sm:h-8 rounded-full border-[1.5px] border-[#111827] dark:border-white text-[#111827] dark:text-white flex items-center justify-center text-[11px] sm:text-xs font-semibold tabular-nums select-none"
                    >
                      {cell.dayNumber}
                    </div>
                  );
                }

                return (
                  <div
                    key={cell.key}
                    className="w-7 h-7 sm:w-8 sm:h-8 rounded-full border border-slate-200 dark:border-slate-700/80 text-[#111827] dark:text-slate-200 flex items-center justify-center text-[11px] sm:text-xs font-medium tabular-nums select-none"
                  >
                    {cell.dayNumber}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Vertical Theme-Tinted Capsule with Flame Streak Count */}
          <div className="shrink-0 pt-8 sm:pt-9">
            <div
              style={{
                backgroundColor: 'rgb(var(--accent-rgb) / 0.18)',
              }}
              className="w-10 sm:w-11 h-22 sm:h-26 rounded-full flex flex-col items-center justify-end p-0.5 relative overflow-hidden"
              title={`${monthlyStats.ridingDays} ${t.activities.statsStreakUnit}`}
            >
              <div className="relative w-9 h-10 sm:w-10 sm:h-11 flex items-center justify-center text-[var(--accent)]">
                <svg
                  viewBox="0 0 44 48"
                  className="w-full h-full drop-shadow-[0_2px_6px_rgb(var(--accent-rgb)/0.3)]"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M23.2 2.5C23.8 8.8 29.8 11.4 33.4 17.5C36.6 22.8 38 27.6 38 30.8C38 39.6 30.9 46.2 22 46.2C13.1 46.2 6 39.6 6 30.8C6 24.4 9.5 18.8 13.7 15.1C13.8 18.7 15.9 20.6 17.8 20.6C20.2 20.6 21.8 16.9 23.2 2.5Z"
                    fill="currentColor"
                  />
                </svg>
                <span className="absolute inset-x-0 bottom-1.5 sm:bottom-2 text-center text-xs sm:text-sm font-extrabold text-white tabular-nums leading-none">
                  {monthlyStats.ridingDays}
                </span>
              </div>
            </div>
          </div>
        </div>
            </motion.div>
          </AnimatePresence>
        </div>
      </section>

      {/* Multi-ride day picker when clicking a day with multiple rides */}
      {selectedDayRides.length > 1 && (
        <div className="rounded-[20px] bg-white/95 dark:bg-[#14181F] border border-white/90 dark:border-slate-800/90 shadow-[0_6px_22px_rgba(15,23,42,0.04)] dark:shadow-none divide-y divide-slate-100 dark:divide-slate-800/80 overflow-hidden">
          {selectedDayRides.map((ride) => (
            <button
              key={ride.id}
              type="button"
              onClick={() => onInspectRide(ride)}
              className="w-full px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors flex items-center justify-between gap-3 cursor-pointer"
            >
              <div className="min-w-0 flex items-center gap-2.5 text-xs sm:text-sm tabular-nums">
                <span className="font-semibold text-slate-900 dark:text-white">
                  {formatTimeOnly(ride.rideTime ?? ride.importedAt)}
                </span>
                <span className="text-slate-400">·</span>
                <span className="text-slate-700 dark:text-slate-300">
                  {formatDistanceKm(ride.distanceMeters)}
                </span>
                <span className="text-slate-400">·</span>
                <span className="text-slate-500 dark:text-slate-400">
                  {formatDuration(ride.movingTimeSeconds)}
                </span>
              </div>
              <AppIcon name="chevron_right" className="text-[18px] text-slate-400 shrink-0" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
