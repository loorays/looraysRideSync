import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppLogo } from '@/src/components/AppLogo';
import { BottomNav } from '@/src/components/BottomNav';
import { LogoGuideBubble } from '@/src/components/LogoGuideBubble';
import { RideDetailSheet } from '@/src/components/RideDetailSheet';
import { useRideSync } from '@/src/hooks/useRideSync';
import { ActivitiesPage } from '@/src/pages/ActivitiesPage';
import { BikeStudioPage } from '@/src/pages/BikeStudioPage';
import { DashboardPage } from '@/src/pages/DashboardPage';
import { SettingsPage } from '@/src/pages/SettingsPage';
import { UploadPage } from '@/src/pages/UploadPage';
import type { AppTab, RideRecord } from '@/src/types/ride';
import { isUploadPending } from '@/src/utils/format';
import { resolveAthleteThresholds } from '@/src/utils/rideAnalytics';

const LOGO_GUIDE_SEEN_KEY = 'ridesync_logo_guide_seen_v1';

function hasSeenLogoGuide(): boolean {
  try {
    return window.localStorage.getItem(LOGO_GUIDE_SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

function markLogoGuideSeen(): void {
  try {
    window.localStorage.setItem(LOGO_GUIDE_SEEN_KEY, '1');
  } catch {
    // Ignore storage quota / private mode errors
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [inspectingRide, setInspectingRide] = useState<RideRecord | null>(null);
  const [showLogoGuide, setShowLogoGuide] = useState(false);
  const logoGuideTriggeredRef = useRef(false);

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
    toggleShowChineseName,
    updateAppName,
    updateCyclingStartDate,
    updateUserAge,
    randomizeAccentColor,
    resetAccentColor,
    setAccentColor,
    uploadAndGenerateCustomBike,
    updateCustomBikeOptions,
    setBikeHeroMode,
    resetCustomBike,
    uploadCustomLogo,
    toggleLogoRemoveWhite,
    resetCustomLogo,
    updateCustomBikeModel,
    saveBikeAsDefault,
  } = useRideSync();

  const pendingCount = rides.filter((r) => isUploadPending(r.status)).length;
  const latestRide = rides[0] ?? null;
  const athleteThresholds = useMemo(
    () =>
      resolveAthleteThresholds(
        rides,
        settings.ftpWatts,
        settings.maxHeartRateBpm,
        settings.age
      ),
    [rides, settings.ftpWatts, settings.maxHeartRateBpm, settings.age]
  );

  const dismissLogoGuide = useCallback(() => {
    markLogoGuideSeen();
    setShowLogoGuide(false);
  }, []);

  useEffect(() => {
    if (isLoading || activeTab !== 'dashboard') return;
    if (logoGuideTriggeredRef.current) return;
    if (hasSeenLogoGuide()) return;
    logoGuideTriggeredRef.current = true;
    markLogoGuideSeen();
    setShowLogoGuide(true);
  }, [isLoading, activeTab]);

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

      {isLoading ? (
        <div className="relative z-10 flex-1 min-h-screen flex flex-col items-center justify-center gap-3 px-6">
          <AppLogo className="w-12 h-12 rounded-[14px] shadow-[0_6px_18px_rgb(var(--accent-rgb)/0.25)]" />
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.toast.loadingDb}
          </div>
        </div>
      ) : (
        <>
          {/* Mobile Compact Header with Logo & clean Language Switch */}
          <header className="lg:hidden sticky top-0 z-30 min-h-14 py-2 px-4 bg-[#FAF8F7]/90 dark:bg-[#11151B]/95 backdrop-blur-md flex items-center justify-between pt-safe">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="relative shrink-0">
            <AppLogo
              className="w-8 h-8 shrink-0 shadow-[0_4px_12px_rgb(var(--accent-rgb)/0.25)] rounded-[9px]"
              onRandomizeTheme={() => {
                dismissLogoGuide();
                void randomizeAccentColor();
              }}
              onResetTheme={() => {
                dismissLogoGuide();
                void resetAccentColor();
              }}
              title={
                lang === 'zh'
                  ? '点击随机改变主题色 · 长按恢复默认'
                  : 'Click: random theme color · Hold: reset'
              }
            />
            <LogoGuideBubble
              open={showLogoGuide}
              t={t}
              onDismiss={dismissLogoGuide}
            />
          </div>
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[18px] font-bold tracking-tight text-[#1A1D24] dark:text-white leading-[1.35] whitespace-nowrap truncate">
              {t.appName}
            </span>
            {(settings.showChineseName ?? true) && (
              <>
                <span
                  aria-hidden="true"
                  className="h-4 w-[1px] bg-slate-300 dark:bg-slate-600 shrink-0"
                />
                <span className="text-[17px] font-bold tracking-tight text-[#1A1D24] dark:text-white leading-[1.35] whitespace-nowrap shrink-0">
                  骑步
                </span>
              </>
            )}
          </div>
        </div>

        <a
          href="https://github.com/loorays/looraysRideSync"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="GitHub"
          title="GitHub · loorays/looraysRideSync"
          className="p-1.5 text-[#2A2D34] dark:text-slate-200 hover:opacity-70 transition-opacity flex items-center justify-center shrink-0"
        >
          <svg
            viewBox="0 0 24 24"
            className="w-[22px] h-[22px] fill-current"
            aria-hidden="true"
          >
            <path d="M12 1.27a11 11 0 0 0-3.48 21.46c.55.1.73-.24.73-.53v-1.85c-3.03.66-3.67-1.45-3.67-1.45-.5-1.26-1.21-1.6-1.21-1.6-.99-.68.07-.67.07-.67 1.09.08 1.67 1.12 1.67 1.12.97 1.66 2.54 1.18 3.16.9.1-.7.38-1.18.69-1.45-2.42-.27-4.96-1.21-4.96-5.38 0-1.19.42-2.16 1.12-2.92-.11-.28-.49-1.39.11-2.89 0 0 .92-.29 3 1.12a10.4 10.4 0 0 1 5.5 0c2.08-1.41 3-1.12 3-1.12.6 1.5.22 2.61.11 2.89.7.76 1.12 1.73 1.12 2.92 0 4.18-2.55 5.1-4.98 5.37.39.34.74 1.01.74 2.04v3.02c0 .29.19.63.74.53A11 11 0 0 0 12 1.27Z" />
          </svg>
        </a>
      </header>

      <BottomNav
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        pendingCount={pendingCount}
        lang={lang}
        onToggleLanguage={toggleLanguage}
        onRandomizeTheme={() => {
          dismissLogoGuide();
          void randomizeAccentColor();
        }}
        onResetTheme={() => {
          dismissLogoGuide();
          void resetAccentColor();
        }}
        showChineseName={settings.showChineseName ?? true}
        showLogoGuide={showLogoGuide}
        onDismissLogoGuide={dismissLogoGuide}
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
                  bikeHeroMode={settings.bikeHeroMode}
                  customGlbId={settings.customGlbId}
                  customBikeYawDeg={settings.customBikeYawDeg}
                  customBikeImageUrl={settings.customBikeImageDataUrl}
                  customBikeRawUrl={settings.customBikeRawDataUrl}
                  customBikeStyle={settings.customBikeStyle}
                  customBikeSensitivity={settings.customBikeSensitivity}
                  customBikeSpec={settings.customBikeSpec}
                  customBikeFlipped={settings.customBikeFlipped}
                  customLogoUrl={settings.customLogoDataUrl}
                  customModelText={settings.customBikeModel}
                  cyclingStartDate={settings.cyclingStartDate}
                  athleteThresholds={athleteThresholds}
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

              {activeTab === 'bike' && (
                <BikeStudioPage
                  settings={settings}
                  isProcessing={isProcessing}
                  lang={lang}
                  t={t}
                  onUploadBikePhoto={uploadAndGenerateCustomBike}
                  onUpdateBikeOptions={updateCustomBikeOptions}
                  onChangeHeroMode={setBikeHeroMode}
                  onResetBike={resetCustomBike}
                  onUploadLogo={uploadCustomLogo}
                  onToggleLogoRemoveWhite={toggleLogoRemoveWhite}
                  onResetLogo={resetCustomLogo}
                  onUpdateModel={updateCustomBikeModel}
                  onSaveAsDefault={saveBikeAsDefault}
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
                  athleteThresholds={athleteThresholds}
                  dbStats={dbStats}
                  isProcessing={isProcessing}
                  lang={lang}
                  t={t}
                  onChangeTheme={(theme) => void updateTheme(theme)}
                  onChangeAccentColor={(hex) => void setAccentColor(hex)}
                  onChangeLanguage={(language) => void updateLanguage(language)}
                  onUpdateAppName={(prefix) => updateAppName(prefix)}
                  onToggleShowChineseName={(enabled) => void toggleShowChineseName(enabled)}
                  onUpdateCyclingStartDate={(dateStr) => void updateCyclingStartDate(dateStr)}
                  onUpdateAge={(age) => updateUserAge(age)}
                  onAuthorizeFolder={() => void authorizeFolder()}
                  onScanNow={() => void scanFolderNow()}
                  onToggleAutoScan={(enabled) => void toggleAutoScan(enabled)}
                  onClearAllIndex={() => void clearAllLocalIndex()}
                />
              )}
            </motion.div>
          </div>
        </main>
      </>
      )}

      <RideDetailSheet
        ride={inspectingRide}
        athleteThresholds={athleteThresholds}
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
