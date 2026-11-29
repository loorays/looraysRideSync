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
  } = useRideSync();

  const pendingCount = rides.filter((r) => isUploadPending(r.status)).length;
  const latestRide = rides[0] ?? null;

  const handleQuickUpload = async (ride: RideRecord) => {
    await selectRideForUpload(ride.id);
    setActiveTab('upload');
  };

  const toggleLanguage = () => {
    void updateLanguage(lang === 'zh' ? 'en' : 'zh');
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0B0D10] text-slate-900 dark:text-slate-100 flex flex-col lg:flex-row">
      {/* Mobile Compact Header with Logo & clean Language Switch */}
      <header className="lg:hidden sticky top-0 z-30 h-14 px-4 bg-white/95 dark:bg-[#11151B]/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800/90 flex items-center justify-between pt-safe">
        <div className="flex items-center gap-2.5 min-w-0">
          <AppLogo className="w-7 h-7 shrink-0" />
          <span className="text-[17px] sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0">
            {t.appName}
          </span>
        </div>

        <button
          type="button"
          onClick={toggleLanguage}
          aria-label="切换中英文"
          className="min-h-[36px] px-3 py-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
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
        t={t}
      />

      {/* Main Content Workspace */}
      <main className="flex-1 min-w-0 pb-24 lg:pb-12">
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
            <AnimatePresence mode="wait">
              <motion.div
                key={activeTab}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16 }}
              >
                {activeTab === 'dashboard' && (
                  <DashboardPage
                    rides={rides}
                    latestRide={latestRide}
                    isProcessing={isProcessing}
                    lang={lang}
                    t={t}
                    onImportFiles={(files) => void importLocalFiles(files)}
                    onPickSmart={(el) => void pickFileSmart(el)}
                    onScanFolder={() => void scanFolderNow()}
                    onQuickUpload={(r) => void handleQuickUpload(r)}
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
                    onAuthorizeFolder={() => void authorizeFolder()}
                    onScanNow={() => void scanFolderNow()}
                    onToggleAutoScan={(enabled) => void toggleAutoScan(enabled)}
                    onClearAllIndex={() => void clearAllLocalIndex()}
                  />
                )}
              </motion.div>
            </AnimatePresence>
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
          void handleQuickUpload(r);
        }}
        onDeleteIndexOnly={(id) => void deleteLocalIndexOnly(id)}
      />
    </div>
  );
}
