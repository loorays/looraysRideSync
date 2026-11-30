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
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#11151B]/95 backdrop-blur-md border-t border-black/[0.05] dark:border-slate-800/90 shadow-[0_-4px_20px_rgba(15,23,42,0.03)] pb-safe"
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
                    : 'text-[#373C47] dark:text-slate-400 hover:text-[#15181E] dark:hover:text-slate-200'
                }`}
              >
                <div className="relative flex items-center justify-center">
                  <AppIcon name={icon} filled={active} className="text-[23px]" />
                  {id === 'upload' && pendingCount > 0 && (
                    <span className="absolute -top-1 -right-2.5 text-[10px] tabular-nums font-bold text-[#FC4C02]">
                      {pendingCount}
                    </span>
                  )}
                </div>
                <span
                  className={`text-[11px] tracking-tight mt-0.5 leading-none ${
                    active ? 'font-semibold' : 'font-medium'
                  }`}
                >
                  {label}
                </span>
                <span
                  aria-hidden="true"
                  className={`mt-1 h-[3px] rounded-full transition-all ${
                    active ? 'w-6 bg-[#FC4C02]' : 'w-0 bg-transparent'
                  }`}
                />
              </button>
            );
          })}
        </div>
      </nav>

      {/* Desktop Left Navigation Rail */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen border-r border-black/[0.06] dark:border-slate-800/90 bg-white/85 dark:bg-[#11151B] backdrop-blur-md px-5 py-7 justify-between">
        <div>
          <div className="px-2 mb-8 flex items-center gap-2.5">
            <AppLogo className="w-8 h-8 shrink-0 shadow-[0_4px_12px_rgba(252,76,2,0.22)] rounded-[9px]" />
            <div className="text-xl font-bold tracking-tight text-[#1A1D24] dark:text-white whitespace-nowrap">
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
                  className={`w-full flex items-center justify-between px-3.5 py-3 rounded-2xl text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#FC4C02]/10 text-[#FC4C02] font-semibold'
                      : 'text-[#525866] dark:text-slate-400 hover:bg-[#F3EFEF] dark:hover:bg-slate-800/60 hover:text-[#15181E] dark:hover:text-slate-100'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <AppIcon name={icon} filled={active} className="text-[21px]" />
                    <span>{label}</span>
                  </span>
                  {id === 'upload' && pendingCount > 0 && (
                    <span className="tabular-nums text-xs font-bold text-[#FC4C02]">
                      {pendingCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="pt-4 border-t border-black/[0.06] dark:border-slate-800/80">
          <button
            type="button"
            onClick={onToggleLanguage}
            className="w-full min-h-[42px] px-3.5 py-2 rounded-2xl bg-[#F4F1F0] dark:bg-slate-800/70 hover:bg-[#EBE7E5] dark:hover:bg-slate-800 text-xs font-medium text-[#2A2D34] dark:text-slate-200 flex items-center justify-between transition-colors cursor-pointer"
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
