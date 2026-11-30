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
  onAuthorizeFolder,
  onScanNow,
  onToggleAutoScan,
  onClearAllIndex,
}: SettingsPageProps) {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
        {t.settings.title}
      </h1>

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
                    ? 'border-[#FC4C02] bg-[#FC4C02]/10 text-[#FC4C02]'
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
                    ? 'border-[#FC4C02] bg-[#FC4C02]/10 text-[#FC4C02]'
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

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={isProcessing}
            onClick={onAuthorizeFolder}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#FC4C02] hover:bg-[#E34402] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
          >
            <AppIcon name="folder_open" className="text-[18px]" />
            <span>
              {settings.authorizedFolderLabel
                ? t.settings.changeFolder
                : t.settings.authorizeFolder}
            </span>
          </button>

          <button
            type="button"
            disabled={isProcessing}
            onClick={onScanNow}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-2 transition-colors cursor-pointer"
          >
            <AppIcon name="sync" className="text-[18px]" />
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
                ? 'bg-[#FC4C02]'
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
          className="min-h-[44px] px-4 py-2 rounded-xl border border-rose-200 dark:border-rose-900/60 hover:bg-rose-50 dark:hover:bg-rose-950/30 disabled:opacity-40 text-rose-600 dark:text-rose-400 text-xs font-medium inline-flex items-center gap-2 transition-colors cursor-pointer"
        >
          <AppIcon name="delete" className="text-[18px]" />
          <span>{t.settings.clearIndex}</span>
        </button>
      </section>
    </div>
  );
}
