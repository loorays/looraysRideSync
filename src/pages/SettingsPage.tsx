import { HelpCircle, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AppIcon } from '@/src/components/AppIcon';
import { DatePickerDropdown } from '@/src/components/DatePickerDropdown';
import type { Language, Translations } from '@/src/i18n/translations';
import type { AppSettings, ThemeMode } from '@/src/types/ride';
import type { AthleteThresholds } from '@/src/utils/rideAnalytics';
import {
  computeMaxHeartRateFromAge,
  computeRidingDaysSince,
  DEFAULT_CYCLING_START_DATE,
  DEFAULT_USER_AGE,
  formatDateTime,
  formatFileSize,
  normalizeCyclingStartDate,
  normalizeUserAge,
} from '@/src/utils/format';

const APP_VERSION = '1.2.4';
const APP_AUTHOR = 'loorays';

interface SettingsPageProps {
  settings: AppSettings;
  athleteThresholds?: AthleteThresholds;
  dbStats: { recordCount: number; dbBytes: number };
  isProcessing: boolean;
  lang: Language;
  t: Translations;
  onChangeTheme: (theme: ThemeMode) => void;
  onChangeLanguage: (language: Language) => void;
  onUpdateAppName: (prefix: string) => Promise<boolean>;
  onToggleShowChineseName: (enabled: boolean) => void;
  onUpdateCyclingStartDate: (dateStr: string) => void;
  onUpdateAge: (age: number | null) => Promise<boolean> | void;
  onAuthorizeFolder: () => void;
  onScanNow: () => void;
  onToggleAutoScan: (enabled: boolean) => void;
  onClearAllIndex: () => void;
}

export function SettingsPage({
  settings,
  athleteThresholds,
  dbStats,
  isProcessing,
  lang,
  t,
  onChangeTheme,
  onChangeLanguage,
  onUpdateAppName,
  onToggleShowChineseName,
  onUpdateCyclingStartDate,
  onUpdateAge,
  onAuthorizeFolder,
  onScanNow,
  onToggleAutoScan,
  onClearAllIndex,
}: SettingsPageProps) {
  const extractPrefix = (name: string) => name.replace(/RideSync$/i, '') || 'loorays';
  const [prefixInput, setPrefixInput] = useState(() => extractPrefix(settings.appName || 'looraysRideSync'));
  const [nameError, setNameError] = useState(false);
  const [showDisclaimer, setShowDisclaimer] = useState(false);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showCyclingStartHint, setShowCyclingStartHint] = useState(false);
  const resolvedAge = normalizeUserAge(settings.age);
  const [ageInput, setAgeInput] = useState(() => String(resolvedAge));
  const [ageError, setAgeError] = useState(false);
  const datePickerRef = useRef<HTMLDivElement | null>(null);
  const cyclingStartHintRef = useRef<HTMLDivElement | null>(null);
  const resolvedStartDate = normalizeCyclingStartDate(settings.cyclingStartDate);
  const ridingDaysPreview = computeRidingDaysSince(resolvedStartDate);
  const formattedStartDateLabel = (() => {
    const [y, m, d] = resolvedStartDate.split('-').map(Number);
    return lang === 'zh' ? `${y}/${String(m).padStart(2, '0')}/${String(d).padStart(2, '0')}` : resolvedStartDate;
  })();

  useEffect(() => {
    setAgeInput(String(normalizeUserAge(settings.age)));
    setAgeError(false);
  }, [settings.age]);

  useEffect(() => {
    if (!showDatePicker) return;
    const handleOutside = (e: MouseEvent) => {
      if (datePickerRef.current && !datePickerRef.current.contains(e.target as Node)) {
        setShowDatePicker(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [showDatePicker]);

  useEffect(() => {
    if (!showCyclingStartHint) return;
    const handlePointerDownOutside = (e: PointerEvent) => {
      if (
        cyclingStartHintRef.current &&
        !cyclingStartHintRef.current.contains(e.target as Node)
      ) {
        setShowCyclingStartHint(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowCyclingStartHint(false);
    };
    window.addEventListener('pointerdown', handlePointerDownOutside);
    window.addEventListener('keydown', handleEscape);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDownOutside);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [showCyclingStartHint]);

  useEffect(() => {
    setPrefixInput(extractPrefix(settings.appName || 'looraysRideSync'));
    setNameError(false);
  }, [settings.appName]);

  useEffect(() => {
    if (!showDisclaimer) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowDisclaimer(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [showDisclaimer]);

  const parsedAge = ageInput.trim() ? Number(ageInput.trim()) : null;
  const isAgeValid =
    parsedAge !== null &&
    Number.isInteger(parsedAge) &&
    parsedAge >= 10 &&
    parsedAge <= 100;
  const previewMaxHr = computeMaxHeartRateFromAge(isAgeValid ? parsedAge : resolvedAge);

  const handleSaveAge = async () => {
    if (!ageInput.trim()) {
      setAgeInput(String(DEFAULT_USER_AGE));
      setAgeError(false);
      await onUpdateAge(null);
      return;
    }
    if (!isAgeValid) {
      setAgeError(true);
      return;
    }
    setAgeError(false);
    await onUpdateAge(parsedAge);
  };

  const isPrefixValid = /^[A-Za-z0-9]+$/.test(prefixInput.trim());

  const handleSaveName = async () => {
    const clean = prefixInput.trim().replace(/RideSync$/i, '');
    if (!/^[A-Za-z0-9]+$/.test(clean)) {
      setNameError(true);
      return;
    }
    setNameError(false);
    await onUpdateAppName(clean);
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
        {t.settings.title}
      </h1>

      {/* Custom English App Name (xxxRideSync) */}
      <section className="p-5 rounded-[24px] bg-white/95 dark:bg-[#14181F] border border-white/90 dark:border-slate-800/90 shadow-[0_6px_22px_rgba(15,23,42,0.04)] dark:shadow-none space-y-3.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <AppIcon name="badge" className="text-[20px] text-slate-500 dark:text-slate-400" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              {t.settings.appNameTitle}
            </h2>
          </div>
          <span className="text-xs font-semibold text-[var(--accent)] tabular-nums truncate">
            {isPrefixValid ? `${prefixInput.trim().replace(/RideSync$/i, '')}RideSync` : t.appName}
            {(settings.showChineseName ?? true) ? ' | 骑步' : ''}
          </span>
        </div>

        <div className="flex flex-col gap-2.5">
          <div
            className={`w-full flex items-center rounded-xl border bg-slate-50 dark:bg-[#0F1319] overflow-hidden transition-colors ${
              nameError || (prefixInput.length > 0 && !isPrefixValid)
                ? 'border-rose-400 focus-within:ring-2 focus-within:ring-rose-400/30'
                : 'border-slate-200 dark:border-slate-800 focus-within:ring-2 focus-within:ring-[rgb(var(--accent-rgb)/0.35)]'
            }`}
          >
            <input
              type="text"
              value={prefixInput}
              maxLength={24}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder={t.settings.appNamePlaceholder}
              onChange={(e) => {
                setPrefixInput(e.target.value);
                if (nameError) setNameError(false);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleSaveName();
              }}
              className="flex-1 min-w-0 min-h-[44px] px-3.5 bg-transparent text-sm font-medium text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
            />
            <span className="px-3.5 py-2 text-xs font-bold text-slate-500 dark:text-slate-400 bg-slate-100/90 dark:bg-slate-800/80 border-l border-slate-200/80 dark:border-slate-800 select-none">
              RideSync
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5 w-full">
            <button
              type="button"
              disabled={!isPrefixValid}
              onClick={() => void handleSaveName()}
              className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center justify-center transition-colors cursor-pointer whitespace-nowrap"
            >
              {t.settings.appNameSave}
            </button>
            <button
              type="button"
              onClick={() => {
                setPrefixInput('loorays');
                setNameError(false);
                void onUpdateAppName('loorays');
              }}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center justify-center transition-colors cursor-pointer whitespace-nowrap"
            >
              {t.settings.appNameReset}
            </button>
          </div>
        </div>

        {(nameError || (prefixInput.length > 0 && !isPrefixValid)) && (
          <p className="text-xs text-rose-500 dark:text-rose-400">{t.settings.appNameInvalid}</p>
        )}

        <div className="pt-3 border-t border-slate-200 dark:border-slate-800/80 flex items-center justify-between gap-4">
          <span className="text-sm font-medium text-slate-900 dark:text-white">
            {t.settings.showChineseNameLabel}
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={settings.showChineseName ?? true}
            onClick={() => onToggleShowChineseName(!(settings.showChineseName ?? true))}
            className={`w-12 h-7 rounded-full p-1 transition-colors cursor-pointer shrink-0 ${
              settings.showChineseName ?? true
                ? 'bg-[var(--accent)]'
                : 'bg-slate-300 dark:bg-slate-700'
            }`}
          >
            <span
              className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                settings.showChineseName ?? true ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </section>

      {/* Cycling Start Date (for Dashboard Riding Days) */}
      <section className="p-5 rounded-[24px] bg-white/95 dark:bg-[#14181F] border border-white/90 dark:border-slate-800/90 shadow-[0_6px_22px_rgba(15,23,42,0.04)] dark:shadow-none space-y-3.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <AppIcon name="calendar_month" className="text-[20px] text-slate-500 dark:text-slate-400 shrink-0" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white truncate">
              {t.settings.cyclingStartTitle}
            </h2>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-xs font-semibold text-[var(--accent)] tabular-nums shrink-0">
              {t.settings.cyclingStartDaysPreview(ridingDaysPreview)}
            </span>

            <div ref={cyclingStartHintRef} className="relative">
              <button
                type="button"
                onClick={() => setShowCyclingStartHint((prev) => !prev)}
                aria-label={t.settings.cyclingStartTitle}
                aria-haspopup="dialog"
                aria-expanded={showCyclingStartHint}
                className={`w-8 h-8 -mr-1 rounded-full flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                  showCyclingStartHint
                    ? 'bg-slate-100 dark:bg-slate-800 text-[var(--accent)]'
                    : 'text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/80'
                }`}
              >
                <HelpCircle className="w-[17px] h-[17px]" strokeWidth={2} />
              </button>

              <AnimatePresence>
                {showCyclingStartHint && (
                  <motion.div
                    role="dialog"
                    aria-label={t.settings.cyclingStartTitle}
                    initial={{ opacity: 0, y: -6, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -4, scale: 0.96 }}
                    transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                    className="absolute right-0 top-full mt-2 z-30 w-max max-w-[calc(100vw-3rem)] px-3.5 py-2.5 rounded-2xl bg-white/96 dark:bg-[#161B23]/96 backdrop-blur-xl border border-black/[0.07] dark:border-slate-700/80 shadow-[0_14px_38px_rgba(15,23,42,0.14)] dark:shadow-[0_18px_44px_rgba(0,0,0,0.55)]"
                  >
                    <p
                      className={`text-xs leading-relaxed text-slate-600 dark:text-slate-300 ${
                        lang === 'zh' ? 'whitespace-nowrap' : 'sm:whitespace-nowrap'
                      }`}
                    >
                      {t.settings.cyclingStartHint}
                    </p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>

        <div ref={datePickerRef} className="relative flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowDatePicker((prev) => !prev)}
            aria-expanded={showDatePicker}
            aria-label={t.settings.cyclingStartTitle}
            className="flex-1 min-w-0 min-h-[44px] px-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0F1319] hover:border-[var(--accent)]/50 text-sm font-medium tabular-nums text-slate-900 dark:text-white flex items-center justify-between gap-2 transition-colors cursor-pointer"
          >
            <span className="truncate">{formattedStartDateLabel}</span>
            <AppIcon
              name="calendar_month"
              className="text-[19px] text-slate-500 dark:text-slate-400 shrink-0"
            />
          </button>

          <button
            type="button"
            disabled={resolvedStartDate === DEFAULT_CYCLING_START_DATE}
            onClick={() => {
              setShowDatePicker(false);
              onUpdateCyclingStartDate(DEFAULT_CYCLING_START_DATE);
            }}
            className="min-h-[44px] px-4 py-2 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-45 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center justify-center transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {t.settings.cyclingStartReset}
          </button>

          <DatePickerDropdown
            open={showDatePicker}
            value={resolvedStartDate}
            lang={lang}
            t={t}
            onClose={() => setShowDatePicker(false)}
            onSelect={(nextDate) => onUpdateCyclingStartDate(nextDate)}
          />
        </div>
      </section>

      {/* Age (used to calculate Max Heart Rate = 220 - age) */}
      <section className="p-5 rounded-[24px] bg-white/95 dark:bg-[#14181F] border border-white/90 dark:border-slate-800/90 shadow-[0_6px_22px_rgba(15,23,42,0.04)] dark:shadow-none space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-bold text-slate-900 dark:text-white truncate">
            {t.settings.ageTitle}
          </h2>
          <span className="text-xs font-semibold text-[var(--accent)] tabular-nums shrink-0">
            {t.settings.ageMaxHrPreview(previewMaxHr)}
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          <div
            className={`flex-1 min-w-0 flex items-center rounded-2xl border bg-slate-50 dark:bg-[#0F1319] overflow-hidden transition-colors ${
              ageError || (ageInput.trim().length > 0 && !isAgeValid)
                ? 'border-rose-400 focus-within:ring-2 focus-within:ring-rose-400/25'
                : 'border-slate-200 dark:border-slate-800 focus-within:ring-2 focus-within:ring-[rgb(var(--accent-rgb)/0.35)]'
            }`}
          >
            <input
              type="number"
              inputMode="numeric"
              min={10}
              max={100}
              value={ageInput}
              placeholder={t.settings.agePlaceholder}
              onChange={(e) => {
                setAgeInput(e.target.value);
                if (ageError) setAgeError(false);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleSaveAge();
              }}
              className="flex-1 min-w-0 min-h-[44px] px-3.5 bg-transparent text-sm font-medium tabular-nums text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
            />
            <span className="pr-3.5 text-xs font-medium text-slate-400 dark:text-slate-500 select-none shrink-0">
              {t.settings.ageUnit}
            </span>
          </div>

          <button
            type="button"
            disabled={ageInput.trim().length > 0 && !isAgeValid}
            onClick={() => void handleSaveAge()}
            className="min-h-[44px] px-5 py-2 rounded-2xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center justify-center transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {lang === 'zh' ? '保存' : 'Save'}
          </button>

          {resolvedAge !== DEFAULT_USER_AGE && (
            <button
              type="button"
              onClick={() => {
                setAgeInput(String(DEFAULT_USER_AGE));
                setAgeError(false);
                void onUpdateAge(null);
              }}
              className="min-h-[44px] px-3.5 py-2 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 text-xs font-medium inline-flex items-center justify-center transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {t.settings.ageReset}
            </button>
          )}
        </div>

        {(ageError || (ageInput.trim().length > 0 && !isAgeValid)) && (
          <p className="text-xs text-rose-500 dark:text-rose-400">{t.settings.ageInvalid}</p>
        )}
      </section>

      {/* Language Switcher */}
      <section className="p-5 rounded-[24px] bg-white/95 dark:bg-[#14181F] border border-white/90 dark:border-slate-800/90 shadow-[0_6px_22px_rgba(15,23,42,0.04)] dark:shadow-none space-y-4">
        <div className="flex items-center gap-2.5">
          <AppIcon name="translate" className="text-[20px] text-slate-500 dark:text-slate-400" />
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            {t.settings.languageTitle}
          </h2>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {(
            [
              { id: 'zh', label: t.settings.langZh },
              { id: 'en', label: t.settings.langEn },
            ] as { id: Language; label: string }[]
          ).map(({ id, label }) => {
            const active = lang === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onChangeLanguage(id)}
                className={`min-h-[48px] px-3 py-2.5 rounded-xl border text-xs font-medium flex items-center justify-center transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'border-[var(--accent)] bg-[rgb(var(--accent-rgb)/0.1)] text-[var(--accent)]'
                    : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Theme Switcher */}
      <section className="p-5 rounded-[24px] bg-white/95 dark:bg-[#14181F] border border-white/90 dark:border-slate-800/90 shadow-[0_6px_22px_rgba(15,23,42,0.04)] dark:shadow-none space-y-4">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          {t.settings.themeTitle}
        </h2>

        <div className="grid grid-cols-3 gap-2.5">
          {(
            [
              { id: 'light', label: t.settings.themeLight, icon: 'light_mode' },
              { id: 'dark', label: t.settings.themeDark, icon: 'dark_mode' },
              { id: 'system', label: t.settings.themeSystem, icon: 'contrast' },
            ] as { id: ThemeMode; label: string; icon: string }[]
          ).map(({ id, label, icon }) => {
            const active = settings.theme === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onChangeTheme(id)}
                className={`min-h-[48px] px-3 py-2.5 rounded-xl border text-xs font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'border-[var(--accent)] bg-[rgb(var(--accent-rgb)/0.1)] text-[var(--accent)]'
                    : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                }`}
              >
                <AppIcon name={icon} filled={active} className="text-[19px]" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Authorized Folder & Auto Scan */}
      <section className="p-5 rounded-[24px] bg-white/95 dark:bg-[#14181F] border border-white/90 dark:border-slate-800/90 shadow-[0_6px_22px_rgba(15,23,42,0.04)] dark:shadow-none space-y-4">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          {t.settings.folderTitle}
        </h2>

        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0F1319] border border-slate-200/80 dark:border-slate-800/80 space-y-1.5 text-xs">
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-500 dark:text-slate-400">
              {t.settings.currentFolder}
            </span>
            <span className="tabular-nums text-slate-800 dark:text-slate-200 truncate">
              {settings.authorizedFolderLabel ?? t.settings.notAuthorized}
            </span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-500 dark:text-slate-400">{t.settings.lastScan}</span>
            <span className="tabular-nums text-slate-800 dark:text-slate-200">
              {formatDateTime(settings.lastScanAt, lang)}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 w-full">
          <button
            type="button"
            disabled={isProcessing}
            onClick={onAuthorizeFolder}
            className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <AppIcon name="folder_open" className="text-[18px] shrink-0" />
            <span className="truncate">
              {settings.authorizedFolderLabel
                ? t.settings.changeFolder
                : t.settings.authorizeFolder}
            </span>
          </button>

          <button
            type="button"
            disabled={isProcessing}
            onClick={onScanNow}
            className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <AppIcon name="sync" className="text-[18px] shrink-0" />
            <span>{t.settings.scanNow}</span>
          </button>
        </div>

        <div className="pt-3 border-t border-slate-200 dark:border-slate-800/80 flex items-center justify-between gap-4">
          <span className="text-sm font-medium text-slate-900 dark:text-white">
            {t.settings.autoScan}
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={settings.autoScanOnLaunch}
            onClick={() => onToggleAutoScan(!settings.autoScanOnLaunch)}
            className={`w-12 h-7 rounded-full p-1 transition-colors cursor-pointer shrink-0 ${
              settings.autoScanOnLaunch
                ? 'bg-[var(--accent)]'
                : 'bg-slate-300 dark:bg-slate-700'
            }`}
          >
            <span
              className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                settings.autoScanOnLaunch ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </section>

      {/* Local SQLite Data Management */}
      <section className="p-5 rounded-[24px] bg-white/95 dark:bg-[#14181F] border border-white/90 dark:border-slate-800/90 shadow-[0_6px_22px_rgba(15,23,42,0.04)] dark:shadow-none space-y-4">
        <div className="flex items-center gap-2.5">
          <AppIcon name="database" className="text-[20px] text-slate-500 dark:text-slate-400 shrink-0" />
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            {t.settings.dbTitle}
          </h2>
        </div>

        <div className="grid grid-cols-2 gap-3 text-xs">
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0F1319] border border-slate-200/80 dark:border-slate-800/80">
            <div className="text-slate-500 dark:text-slate-400">{t.settings.dbRecords}</div>
            <div className="tabular-nums text-base font-bold text-slate-900 dark:text-white mt-1">
              {dbStats.recordCount} {t.settings.dbCountUnit}
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0F1319] border border-slate-200/80 dark:border-slate-800/80">
            <div className="text-slate-500 dark:text-slate-400">{t.settings.dbSize}</div>
            <div className="tabular-nums text-base font-bold text-slate-900 dark:text-white mt-1">
              {formatFileSize(dbStats.dbBytes)}
            </div>
          </div>
        </div>

        <button
          type="button"
          disabled={dbStats.recordCount === 0}
          onClick={onClearAllIndex}
          className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-rose-200 dark:border-rose-900/60 hover:bg-rose-50 dark:hover:bg-rose-950/30 disabled:opacity-40 text-rose-600 dark:text-rose-400 text-xs font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <AppIcon name="delete" className="text-[18px]" />
          <span>{t.settings.clearIndex}</span>
        </button>
      </section>

      <footer className="pt-2 pb-3 flex flex-col items-center gap-2 text-center">
        <div className="inline-flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
          <span>
            {t.settings.versionLabel} v{APP_VERSION}
          </span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
            ·
          </span>
          <span>
            {t.settings.authorLabel} {APP_AUTHOR}
          </span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
            ·
          </span>
          <span>Apache 2.0</span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
            ·
          </span>
          <button
            type="button"
            onClick={() => setShowDisclaimer(true)}
            className="text-[var(--accent)] hover:underline underline-offset-2 font-semibold cursor-pointer"
          >
            {t.settings.disclaimerBtn}
          </button>
        </div>

        <p className="mt-3.5 text-xs leading-relaxed text-slate-400 dark:text-slate-500">
          {t.settings.openSourceLine1}
          <br />
          {t.settings.openSourceLine2}
        </p>

        <a
          href="https://github.com/loorays/looraysRideSync"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="GitHub"
          title="GitHub · loorays/looraysRideSync"
          className="mt-1 p-2 rounded-full text-slate-500 dark:text-slate-400 hover:text-[#111827] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors inline-flex items-center justify-center"
        >
          <svg
            viewBox="0 0 24 24"
            className="w-5 h-5 fill-current"
            aria-hidden="true"
          >
            <path d="M12 1.27a11 11 0 0 0-3.48 21.46c.55.1.73-.24.73-.53v-1.85c-3.03.66-3.67-1.45-3.67-1.45-.5-1.26-1.21-1.6-1.21-1.6-.99-.68.07-.67.07-.67 1.09.08 1.67 1.12 1.67 1.12.97 1.66 2.54 1.18 3.16.9.1-.7.38-1.18.69-1.45-2.42-.27-4.96-1.21-4.96-5.38 0-1.19.42-2.16 1.12-2.92-.11-.28-.49-1.39.11-2.89 0 0 .92-.29 3 1.12a10.4 10.4 0 0 1 5.5 0c2.08-1.41 3-1.12 3-1.12.6 1.5.22 2.61.11 2.89.7.76 1.12 1.73 1.12 2.92 0 4.18-2.55 5.1-4.98 5.37.39.34.74 1.01.74 2.04v3.02c0 .29.19.63.74.53A11 11 0 0 0 12 1.27Z" />
          </svg>
        </a>
      </footer>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {showDisclaimer && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
                onClick={() => setShowDisclaimer(false)}
                role="dialog"
                aria-modal="true"
                aria-label={t.settings.disclaimerTitle}
                className="fixed inset-0 z-[120] bg-slate-950/35 dark:bg-black/60 backdrop-blur-xl flex items-center justify-center p-4 sm:p-6"
              >
                <motion.div
                  initial={{ opacity: 0, scale: 0.95, y: 8 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96, y: 6 }}
                  transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                  onClick={(e) => e.stopPropagation()}
                  className="w-full max-w-md max-h-[82vh] flex flex-col rounded-[26px] bg-white/95 dark:bg-[#14181F]/95 backdrop-blur-2xl border border-black/[0.07] dark:border-slate-700/80 shadow-2xl overflow-hidden"
                >
                  <div className="px-5 pt-5 pb-3.5 border-b border-black/[0.06] dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
                    <div className="flex items-baseline gap-2.5 min-w-0">
                      <h3 className="text-base font-bold text-[#111827] dark:text-white leading-tight shrink-0">
                        {t.settings.disclaimerTitle}
                      </h3>
                      <span className="text-xs font-semibold text-[var(--accent)] truncate">
                        {t.appName}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowDisclaimer(false)}
                      aria-label={t.toast.close}
                      className="w-8 h-8 rounded-full flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer shrink-0"
                    >
                      <X className="w-[18px] h-[18px]" strokeWidth={2} />
                    </button>
                  </div>

                  <div className="px-5 py-4 overflow-y-auto space-y-3.5">
                    {t.settings.disclaimerItems.map((item, idx) => (
                      <div
                        key={item.title}
                        className="p-3.5 rounded-2xl bg-slate-50/90 dark:bg-[#0F1319] border border-slate-200/75 dark:border-slate-800/80 space-y-1"
                      >
                        <div className="text-xs font-bold text-[#111827] dark:text-white">
                          {idx + 1}. {item.title}
                        </div>
                        <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                          {item.body}
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="px-5 pt-2 pb-5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowDisclaimer(false)}
                      className="w-full min-h-[42px] rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold transition-colors cursor-pointer"
                    >
                      {t.settings.disclaimerClose}
                    </button>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </div>
  );
}
