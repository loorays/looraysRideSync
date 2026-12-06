import { ChevronLeft, ChevronRight } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import type { Language, Translations } from '@/src/i18n/translations';
import { DEFAULT_CYCLING_START_DATE, normalizeCyclingStartDate } from '@/src/utils/format';

interface DatePickerDropdownProps {
  open: boolean;
  value: string;
  lang: Language;
  t: Translations;
  onClose: () => void;
  onSelect: (dateStr: string) => void;
}

const ZH_MONTHS = [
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

const EN_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function parseDateParts(dateStr: string): { year: number; month: number; day: number } {
  const normalized = normalizeCyclingStartDate(dateStr);
  const [y, m, d] = normalized.split('-').map(Number);
  return { year: y, month: m - 1, day: d };
}

function toIsoDate(year: number, monthIndex: number, day: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function DatePickerDropdown({
  open,
  value,
  lang,
  t,
  onClose,
  onSelect,
}: DatePickerDropdownProps) {
  const normalizedValue = normalizeCyclingStartDate(value);
  const [viewMonth, setViewMonth] = useState<{ year: number; month: number }>(() => {
    const { year, month } = parseDateParts(normalizedValue);
    return { year, month };
  });
  const [mode, setMode] = useState<'days' | 'years' | 'months'>('days');

  useEffect(() => {
    if (!open) return;
    const { year, month } = parseDateParts(normalizedValue);
    setViewMonth({ year, month });
    setMode('days');
  }, [open, normalizedValue]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const now = new Date();
  const todayIso = toIsoDate(now.getFullYear(), now.getMonth(), now.getDate());

  const calendarCells = useMemo(() => {
    const { year, month } = viewMonth;
    const firstDay = new Date(year, month, 1);
    const leadingCount = (firstDay.getDay() + 6) % 7;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const prevMonthLastDay = new Date(year, month, 0).getDate();
    const trailingCount = (7 - ((leadingCount + daysInMonth) % 7)) % 7;

    const cells: {
      key: string;
      iso: string;
      day: number;
      inMonth: boolean;
    }[] = [];

    for (let i = leadingCount - 1; i >= 0; i--) {
      const d = prevMonthLastDay - i;
      const py = month === 0 ? year - 1 : year;
      const pm = month === 0 ? 11 : month - 1;
      cells.push({ key: `p-${py}-${pm}-${d}`, iso: toIsoDate(py, pm, d), day: d, inMonth: false });
    }

    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        key: `c-${year}-${month}-${d}`,
        iso: toIsoDate(year, month, d),
        day: d,
        inMonth: true,
      });
    }

    for (let d = 1; d <= trailingCount; d++) {
      const ny = month === 11 ? year + 1 : year;
      const nm = month === 11 ? 0 : month + 1;
      cells.push({ key: `n-${ny}-${nm}-${d}`, iso: toIsoDate(ny, nm, d), day: d, inMonth: false });
    }

    return cells;
  }, [viewMonth]);

  const yearChoices = useMemo(() => {
    const baseYear = Math.max(now.getFullYear(), viewMonth.year);
    const startYear = Math.min(2016, viewMonth.year - 5);
    const endYear = baseYear + 2;
    const list: number[] = [];
    for (let y = endYear; y >= startYear; y--) {
      list.push(y);
    }
    return list;
  }, [now, viewMonth.year]);

  const handlePickDate = (iso: string) => {
    onSelect(iso);
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0, y: -6, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -6, scale: 0.97 }}
          transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
          className="absolute left-0 top-full mt-2.5 z-50 w-full sm:w-[336px] rounded-[28px] bg-white/95 dark:bg-[#14181F]/95 backdrop-blur-2xl border border-slate-200/80 dark:border-slate-700/80 shadow-[0_18px_48px_rgba(15,23,42,0.14)] dark:shadow-[0_18px_48px_rgba(0,0,0,0.48)] p-3.5 space-y-2.5"
        >
          {/* Header Bar: Month / Year Switcher */}
          <div className="flex items-center justify-between gap-2 px-0.5">
            <button
              type="button"
              onClick={() =>
                setViewMonth((prev) =>
                  prev.month === 0
                    ? { year: prev.year - 1, month: 11 }
                    : { year: prev.year, month: prev.month - 1 }
                )
              }
              aria-label={t.activities.statsPrevMonth}
              className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800/90 hover:bg-slate-200/80 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 inline-flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" strokeWidth={2.2} />
            </button>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setMode((m) => (m === 'years' ? 'days' : 'years'))}
                className={`px-3 py-1 rounded-full text-xs font-bold tabular-nums transition-colors cursor-pointer ${
                  mode === 'years'
                    ? 'bg-[var(--accent)] text-white shadow-xs'
                    : 'bg-slate-100 dark:bg-slate-800/90 text-slate-800 dark:text-slate-100 hover:bg-slate-200/80 dark:hover:bg-slate-700'
                }`}
              >
                {viewMonth.year}
                {lang === 'zh' ? '年' : ''}
              </button>
              <button
                type="button"
                onClick={() => setMode((m) => (m === 'months' ? 'days' : 'months'))}
                className={`px-3 py-1 rounded-full text-xs font-bold tabular-nums transition-colors cursor-pointer ${
                  mode === 'months'
                    ? 'bg-[var(--accent)] text-white shadow-xs'
                    : 'bg-slate-100 dark:bg-slate-800/90 text-slate-800 dark:text-slate-100 hover:bg-slate-200/80 dark:hover:bg-slate-700'
                }`}
              >
                {lang === 'zh' ? ZH_MONTHS[viewMonth.month] : EN_MONTHS[viewMonth.month]}
              </button>
            </div>

            <button
              type="button"
              onClick={() =>
                setViewMonth((prev) =>
                  prev.month === 11
                    ? { year: prev.year + 1, month: 0 }
                    : { year: prev.year, month: prev.month + 1 }
                )
              }
              aria-label={t.activities.statsNextMonth}
              className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800/90 hover:bg-slate-200/80 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 inline-flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" strokeWidth={2.2} />
            </button>
          </div>

          {/* Inner Soft Calendar Container */}
          <div className="rounded-[22px] bg-slate-50/90 dark:bg-[#0F1319] border border-slate-200/60 dark:border-slate-800/80 p-2.5">
            {mode === 'years' ? (
              <div className="grid grid-cols-3 gap-1.5 max-h-[212px] overflow-y-auto">
                {yearChoices.map((yr) => {
                  const active = yr === viewMonth.year;
                  return (
                    <button
                      key={yr}
                      type="button"
                      onClick={() => {
                        setViewMonth((prev) => ({ ...prev, year: yr }));
                        setMode('days');
                      }}
                      className={`h-9 rounded-2xl text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                        active
                          ? 'bg-[var(--accent)] text-white shadow-xs'
                          : 'bg-white dark:bg-[#171B23] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {yr}
                      {lang === 'zh' ? '年' : ''}
                    </button>
                  );
                })}
              </div>
            ) : mode === 'months' ? (
              <div className="grid grid-cols-3 gap-1.5">
                {(lang === 'zh' ? ZH_MONTHS : EN_MONTHS).map((label, idx) => {
                  const active = idx === viewMonth.month;
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() => {
                        setViewMonth((prev) => ({ ...prev, month: idx }));
                        setMode('days');
                      }}
                      className={`h-10 rounded-2xl text-xs font-semibold transition-colors cursor-pointer ${
                        active
                          ? 'bg-[var(--accent)] text-white shadow-xs'
                          : 'bg-white dark:bg-[#171B23] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            ) : (
              <>
                <div className="grid grid-cols-7 gap-1 text-center mb-1">
                  {t.activities.statsWeekdays.map((wd, idx) => (
                    <span
                      key={`${wd}-${idx}`}
                      className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 py-0.5"
                    >
                      {wd}
                    </span>
                  ))}
                </div>

                <div className="grid grid-cols-7 gap-1">
                  {calendarCells.map((cell) => {
                    const isSelected = cell.iso === normalizedValue;
                    const isToday = cell.iso === todayIso;
                    return (
                      <button
                        key={cell.key}
                        type="button"
                        onClick={() => handlePickDate(cell.iso)}
                        className={`aspect-square rounded-full text-xs font-semibold tabular-nums flex items-center justify-center transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-[var(--accent)] text-white shadow-[0_4px_12px_rgb(var(--accent-rgb)/0.34)]'
                            : cell.inMonth
                            ? isToday
                              ? 'bg-white dark:bg-[#171B23] text-[var(--accent)] ring-1 ring-[var(--accent)]/50 hover:bg-[rgb(var(--accent-rgb)/0.1)]'
                              : 'text-slate-800 dark:text-slate-200 hover:bg-white dark:hover:bg-[#1C222D]'
                            : 'text-slate-300 dark:text-slate-600 hover:bg-white/60 dark:hover:bg-[#171B23]/60'
                        }`}
                      >
                        {cell.day}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {/* Quick Pill Actions */}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => handlePickDate(todayIso)}
              className="flex-1 h-8 rounded-full bg-slate-100 dark:bg-slate-800/90 hover:bg-slate-200/80 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium transition-colors cursor-pointer"
            >
              {t.settings.cyclingStartToday}
            </button>
            <button
              type="button"
              onClick={() => handlePickDate(DEFAULT_CYCLING_START_DATE)}
              className="flex-1 h-8 rounded-full bg-slate-100 dark:bg-slate-800/90 hover:bg-slate-200/80 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium transition-colors cursor-pointer"
            >
              {t.settings.cyclingStartDefaultBtn}
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
