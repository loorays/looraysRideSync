import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { AppLogo } from '@/src/components/AppLogo';
import { BottomNav } from '@/src/components/BottomNav';
import { RideDetailSheet } from '@/src/components/RideDetailSheet';
import { useRideSync } from '@/src/hooks/useRideSync';
import { ActivitiesPage } from '@/src/pages/ActivitiesPage';
import { DashboardPage } from '@/src/pages/DashboardPage';
import { SettingsPage } from '@/src/pages/SettingsPage';
import { UploadPage } from '@/src/pages/UploadPage';
import type { AppTab, RideRecord } from '@/src/types/ride';
import { isUploadPending } from '@/src/utils/format';

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [inspectingRide, setInspectingRide] = useState<RideRecord | null>(null);

  const {
    rides,
    selectedRide,
    settings,
    lang,
    t,
    dbStats,
    isLoading,
    isProcessing,
    notice,
    dismissNotice,
    importLocalFiles,
    pickFileSmart,
    authorizeFolder,
    scanFolderNow,
    selectRideForUpload,
    setRideUploadStatus,
    launchNativeStravaWebView,
    deleteLocalIndexOnly,
    clearAllLocalIndex,
    updateTheme,
    updateLanguage,
    toggleAutoScan,
    updateAppName,
    randomizeAccentColor,
    resetAccentColor,
  } = useRideSync();

  const pendingCount = rides.filter((r) => isUploadPending(r.status)).length;
  const latestRide = rides[0] ?? null;

  const handleQuickUpload = (ride: RideRecord) => {
    setActiveTab('upload');
    void selectRideForUpload(ride.id);
  };

  const toggleLanguage = () => {
    void updateLanguage(lang === 'zh' ? 'en' : 'zh');
  };

  return (
    <div className="min-h-screen bg-[#FAF8F7] dark:bg-[#0B0D10] text-[#15181E] dark:text-slate-100 flex flex-col lg:flex-row relative">
      {/* Ambient layered gradient backdrop for iOS frosted-glass card refraction */}
      <div
        aria-hidden="true"
        style={{
          backgroundImage:
            'radial-gradient(ellipse 60% 50% at 22% 58%, rgb(var(--accent-rgb) / 0.13), transparent 70%), radial-gradient(ellipse 55% 45% at 82% 45%, rgba(56, 189, 248, 0.11), transparent 70%), radial-gradient(ellipse 50% 45% at 75% 10%, rgb(var(--accent-rgb) / 0.08), transparent 68%)',
        }}
        className="pointer-events-none fixed inset-x-0 top-0 z-0 h-[620px]"
      />

      {/* Mobile Compact Header with Logo & clean Language Switch */}
      <header className="lg:hidden sticky top-0 z-30 min-h-14 py-2 px-4 bg-[#FAF8F7]/90 dark:bg-[#11151B]/95 backdrop-blur-md flex items-center justify-between pt-safe">
        <div className="flex items-center gap-2.5 min-w-0">
          <AppLogo
            className="w-8 h-8 shrink-0 shadow-[0_4px_12px_rgb(var(--accent-rgb)/0.25)] rounded-[9px]"
            onRandomizeTheme={() => void randomizeAccentColor()}
            onResetTheme={() => void resetAccentColor()}
            title={
              lang === 'zh'
                ? '点击随机改变主题色 · 长按恢复默认'
                : 'Click: random theme color · Hold: reset'
            }
          />
          <span className="text-[18px] font-bold tracking-tight text-[#1A1D24] dark:text-white whitespace-nowrap shrink-0">
            {t.appName}
          </span>
        </div>

        <button
          type="button"
          onClick={toggleLanguage}
          aria-label="切换中英文"
          className="min-h-[36px] px-3.5 py-1.5 rounded-full bg-[#ECE9E8]/85 dark:bg-slate-800/80 border border-black/[0.04] dark:border-white/[0.06] text-xs font-medium text-[#2A2D34] dark:text-slate-200 hover:bg-[#E4E0DE] dark:hover:bg-slate-700 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
        >
          {lang === 'zh' ? '中文 / EN' : 'EN / 中文'}
        </button>
      </header>

      <BottomNav
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        pendingCount={pendingCount}
        lang={lang}
        onToggleLanguage={toggleLanguage}
        onRandomizeTheme={() => void randomizeAccentColor()}
        onResetTheme={() => void resetAccentColor()}
        t={t}
      />

      {/* Main Content Workspace */}
      <main className="relative z-10 flex-1 min-w-0 pb-24 lg:pb-12">
        <div className="w-full px-4 sm:px-6 lg:px-8 py-5 lg:py-7">
          <AnimatePresence>
            {notice && (
              <motion.div
                key={notice.id}
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.16 }}
                className={`mb-5 px-4 py-3 rounded-xl border text-xs sm:text-sm flex items-center justify-between gap-3 ${
                  notice.type === 'error'
                    ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                    : notice.type === 'warning'
                    ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200'
                    : notice.type === 'success'
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                    : 'bg-white dark:bg-[#14181F] border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200'
                }`}
              >
                <span>{notice.text}</span>
                <button
                  type="button"
                  onClick={dismissNotice}
                  className="text-xs font-medium opacity-75 hover:opacity-100 cursor-pointer shrink-0"
                >
                  {t.toast.close}
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          {isLoading ? (
            <div className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
              {t.toast.loadingDb}
            </div>
          ) : (
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.14 }}
            >
              {activeTab === 'dashboard' && (
                <DashboardPage
                  rides={rides}
                  latestRide={latestRide}
                  isProcessing={isProcessing}
                  paused={inspectingRide !== null}
                  lang={lang}
                  t={t}
                  onImportFiles={(files) => void importLocalFiles(files)}
                  onPickSmart={(el) => void pickFileSmart(el)}
                  onScanFolder={() => void scanFolderNow()}
                  onQuickUpload={(r) => handleQuickUpload(r)}
                  onInspectRide={setInspectingRide}
                  onDeleteRide={(id) => {
                    if (inspectingRide?.id === id) setInspectingRide(null);
                    void deleteLocalIndexOnly(id);
                  }}
                />
              )}

              {activeTab === 'activities' && (
                <ActivitiesPage
                  rides={rides}
                  selectedRideId={selectedRide?.id ?? null}
                  lang={lang}
                  t={t}
                  onImportFiles={(files) => void importLocalFiles(files)}
                  onPickSmart={(el) => void pickFileSmart(el)}
                  onInspectRide={setInspectingRide}
                />
              )}

              {activeTab === 'upload' && (
                <UploadPage
                  rides={rides}
                  selectedRide={selectedRide}
                  lang={lang}
                  t={t}
                  onSelectRide={(id) => void selectRideForUpload(id)}
                  onSetStatus={(id, status) => void setRideUploadStatus(id, status)}
                  onLaunchStrava={launchNativeStravaWebView}
                  onGoToActivities={() => setActiveTab('activities')}
                />
              )}

              {activeTab === 'settings' && (
                <SettingsPage
                  settings={settings}
                  dbStats={dbStats}
                  isProcessing={isProcessing}
                  lang={lang}
                  t={t}
                  onChangeTheme={(theme) => void updateTheme(theme)}
                  onChangeLanguage={(language) => void updateLanguage(language)}
                  onUpdateAppName={(prefix) => updateAppName(prefix)}
                  onAuthorizeFolder={() => void authorizeFolder()}
                  onScanNow={() => void scanFolderNow()}
                  onToggleAutoScan={(enabled) => void toggleAutoScan(enabled)}
                  onClearAllIndex={() => void clearAllLocalIndex()}
                />
              )}
            </motion.div>
          )}
        </div>
      </main>

      <RideDetailSheet
        ride={inspectingRide}
        lang={lang}
        t={t}
        onClose={() => setInspectingRide(null)}
        onSelectForUpload={(r) => {
          setInspectingRide(null);
          handleQuickUpload(r);
        }}
        onDeleteIndexOnly={(id) => void deleteLocalIndexOnly(id)}
      />
    </div>
  );
}
