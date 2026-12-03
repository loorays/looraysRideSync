import { useEffect, useState } from 'react';
import { AppIcon } from '@/src/components/AppIcon';
import type { Language, Translations } from '@/src/i18n/translations';
import type { AppSettings, ThemeMode } from '@/src/types/ride';
import { formatDateTime, formatFileSize } from '@/src/utils/format';

interface SettingsPageProps {
  settings: AppSettings;
  dbStats: { recordCount: number; dbBytes: number };
  isProcessing: boolean;
  lang: Language;
  t: Translations;
  onChangeTheme: (theme: ThemeMode) => void;
  onChangeLanguage: (language: Language) => void;
  onUpdateAppName: (prefix: string) => Promise<boolean>;
  onAuthorizeFolder: () => void;
  onScanNow: () => void;
  onToggleAutoScan: (enabled: boolean) => void;
  onClearAllIndex: () => void;
}

export function SettingsPage({
  settings,
  dbStats,
  isProcessing,
  lang,
  t,
  onChangeTheme,
  onChangeLanguage,
  onUpdateAppName,
  onAuthorizeFolder,
  onScanNow,
  onToggleAutoScan,
  onClearAllIndex,
}: SettingsPageProps) {
  const extractPrefix = (name: string) => name.replace(/RideSync$/i, '') || 'loorays';
  const [prefixInput, setPrefixInput] = useState(() => extractPrefix(settings.appName || 'looraysRideSync'));
  const [nameError, setNameError] = useState(false);

  useEffect(() => {
    setPrefixInput(extractPrefix(settings.appName || 'looraysRideSync'));
    setNameError(false);
  }, [settings.appName]);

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
          <span className="text-xs font-semibold text-[var(--accent)] tabular-nums">
            {isPrefixValid ? `${prefixInput.trim().replace(/RideSync$/i, '')}RideSync` : t.appName}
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

      <p className="pt-2 pb-2 text-center text-xs leading-relaxed text-slate-400 dark:text-slate-500">
        由loorays创作，开源项目，制作不易，
        <br />
        如对你有所帮助，请给一个免费的star⭐
      </p>
    </div>
  );
}
