import { AppIcon } from '@/src/components/AppIcon';
import { AppLogo } from '@/src/components/AppLogo';
import type { Language, Translations } from '@/src/i18n/translations';
import type { AppTab } from '@/src/types/ride';

interface BottomNavProps {
  activeTab: AppTab;
  onChangeTab: (tab: AppTab) => void;
  pendingCount: number;
  lang: Language;
  onToggleLanguage: () => void;
  t: Translations;
}

export function BottomNav({
  activeTab,
  onChangeTab,
  pendingCount,
  lang,
  onToggleLanguage,
  t,
}: BottomNavProps) {
  const navItems: { id: AppTab; label: string; icon: string }[] = [
    { id: 'dashboard', label: t.nav.dashboard, icon: 'home' },
    { id: 'activities', label: t.nav.activities, icon: 'directions_bike' },
    { id: 'upload', label: t.nav.upload, icon: 'cloud_upload' },
    { id: 'settings', label: t.nav.settings, icon: 'settings' },
  ];

  return (
    <>
      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Main Navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#11151B]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800/90 pb-safe"
      >
        <div className="grid grid-cols-4 h-16 max-w-xl mx-auto">
          {navItems.map(({ id, label, icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onChangeTab(id)}
                className={`relative flex flex-col items-center justify-center min-h-[44px] transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'text-[#FC4C02]'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <div className="relative flex items-center justify-center">
                  <AppIcon name={icon} filled={active} className="text-[23px]" />
                  {id === 'upload' && pendingCount > 0 && (
                    <span className="absolute -top-1 -right-2.5 text-[10px] tabular-nums font-semibold text-[#FC4C02]">
                      {pendingCount}
                    </span>
                  )}
                </div>
                <span className="text-[11px] font-medium tracking-tight mt-1 leading-none">
                  {label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Desktop Left Navigation Rail */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen border-r border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#11151B] px-5 py-7 justify-between">
        <div>
          <div className="px-2 mb-8 flex items-center gap-2.5">
            <AppLogo className="w-8 h-8 shrink-0" />
            <div className="text-xl font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
              {t.appName}
            </div>
          </div>

          <nav aria-label="Desktop Navigation" className="space-y-1.5">
            {navItems.map(({ id, label, icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onChangeTab(id)}
                  className={`w-full flex items-center justify-between px-3.5 py-3 rounded-xl text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#FC4C02]/10 text-[#FC4C02]'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <AppIcon name={icon} filled={active} className="text-[21px]" />
                    <span>{label}</span>
                  </span>
                  {id === 'upload' && pendingCount > 0 && (
                    <span className="tabular-nums text-xs font-semibold text-[#FC4C02]">
                      {pendingCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="pt-4 border-t border-slate-200 dark:border-slate-800/80">
          <button
            type="button"
            onClick={onToggleLanguage}
            className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800/70 hover:bg-slate-200 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center justify-between transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <AppIcon name="translate" className="text-[17px] text-slate-500 dark:text-slate-400" />
              <span>{lang === 'zh' ? '语言' : 'Language'}</span>
            </span>
            <span className="font-semibold text-[#FC4C02]">
              {lang === 'zh' ? '中文 / EN' : 'EN / 中文'}
            </span>
          </button>
        </div>
      </aside>
    </>
  );
}
