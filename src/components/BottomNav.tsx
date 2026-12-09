import { AppIcon } from '@/src/components/AppIcon';
import { House, Route, Bike, CloudUpload, Settings, type LucideIcon } from 'lucide-react';
import { AppLogo } from '@/src/components/AppLogo';
import { LogoGuideBubble } from '@/src/components/LogoGuideBubble';
import type { Language, Translations } from '@/src/i18n/translations';
import type { AppTab } from '@/src/types/ride';

interface BottomNavProps {
  activeTab: AppTab;
  onChangeTab: (tab: AppTab) => void;
  pendingCount: number;
  lang: Language;
  onToggleLanguage: () => void;
  onRandomizeTheme?: () => void;
  onResetTheme?: () => void;
  showChineseName?: boolean;
  showLogoGuide?: boolean;
  onDismissLogoGuide?: () => void;
  t: Translations;
}

export function BottomNav({
  activeTab,
  onChangeTab,
  pendingCount,
  lang,
  onToggleLanguage,
  onRandomizeTheme,
  onResetTheme,
  showChineseName = true,
  showLogoGuide = false,
  onDismissLogoGuide,
  t,
}: BottomNavProps) {
  const navItems: { id: AppTab; label: string; Icon: LucideIcon }[] = [
    { id: 'dashboard', label: t.nav.dashboard, Icon: House },
    { id: 'activities', label: t.nav.activities, Icon: Route },
    { id: 'bike', label: t.nav.bike, Icon: Bike },
    { id: 'upload', label: t.nav.upload, Icon: CloudUpload },
    { id: 'settings', label: t.nav.settings, Icon: Settings },
  ];

  return (
    <>
      {/* Mobile Bottom Tab Bar (Icon-only) */}
      <nav
        aria-label="Main Navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#11151B]/95 backdrop-blur-md border-t border-black/[0.05] dark:border-slate-800/90 shadow-[0_-4px_20px_rgba(15,23,42,0.03)] pb-safe"
      >
        <div className="grid grid-cols-5 h-14 max-w-xl mx-auto">
          {navItems.map(({ id, label, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                aria-label={label}
                title={label}
                onClick={() => onChangeTab(id)}
                className={`relative flex flex-col items-center justify-center min-h-[44px] border-0 outline-none focus:outline-none focus-visible:outline-none focus:ring-0 select-none transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'text-[var(--accent)]'
                    : 'text-[#373C47] dark:text-slate-400 hover:text-[#15181E] dark:hover:text-slate-200'
                }`}
              >
                <div className="relative flex items-center justify-center">
                  <Icon aria-hidden="true" size={25} strokeWidth={active ? 2.5 : 2} />
                  {id === 'upload' && pendingCount > 0 && (
                    <span className="absolute -top-1 -right-2.5 text-[10px] tabular-nums font-bold text-[var(--accent)]">
                      {pendingCount}
                    </span>
                  )}
                </div>
                <span
                  aria-hidden="true"
                  className={`mt-1 h-[3px] rounded-full transition-all ${
                    active ? 'w-5 bg-[var(--accent)]' : 'w-0 bg-transparent'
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
            <div className="relative shrink-0">
              <AppLogo
                className="w-8 h-8 shrink-0 shadow-[0_4px_12px_rgb(var(--accent-rgb)/0.25)] rounded-[9px]"
                onRandomizeTheme={onRandomizeTheme}
                onResetTheme={onResetTheme}
                title={
                  lang === 'zh'
                    ? '点击随机改变主题色 · 长按恢复默认'
                    : 'Click: random theme color · Hold: reset'
                }
              />
              <LogoGuideBubble
                open={showLogoGuide}
                t={t}
                onDismiss={() => onDismissLogoGuide?.()}
              />
            </div>
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[17px] font-bold tracking-tight text-[#1A1D24] dark:text-white leading-[1.35] whitespace-nowrap truncate">
                {t.appName}
              </span>
              {showChineseName && (
                <>
                  <span
                    aria-hidden="true"
                    className="h-4 w-[1px] bg-slate-300 dark:bg-slate-600 shrink-0"
                  />
                  <span className="text-[16px] font-bold tracking-tight text-[#1A1D24] dark:text-white leading-[1.35] whitespace-nowrap shrink-0">
                    骑步
                  </span>
                </>
              )}
            </div>
          </div>

          <nav aria-label="Desktop Navigation" className="space-y-1.5">
            {navItems.map(({ id, label, Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onChangeTab(id)}
                  className={`w-full flex items-center justify-between px-3.5 py-3 rounded-2xl border-0 outline-none focus:outline-none focus-visible:outline-none focus:ring-0 select-none text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[rgb(var(--accent-rgb)/0.1)] text-[var(--accent)] font-semibold'
                      : 'text-[#525866] dark:text-slate-400 hover:bg-[#F3EFEF] dark:hover:bg-slate-800/60 hover:text-[#15181E] dark:hover:text-slate-100'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon aria-hidden="true" size={21} strokeWidth={active ? 2.5 : 2} />
                    <span>{label}</span>
                  </span>
                  {id === 'upload' && pendingCount > 0 && (
                    <span className="tabular-nums text-xs font-bold text-[var(--accent)]">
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
            <span className="font-semibold text-[var(--accent)]">
              {lang === 'zh' ? '中文 / EN' : 'EN / 中文'}
            </span>
          </button>
        </div>
      </aside>
    </>
  );
}
