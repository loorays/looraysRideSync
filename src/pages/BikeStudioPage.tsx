import { useEffect, useRef, useState } from 'react';
import { AppIcon } from '@/src/components/AppIcon';
import { RoadBike3DHero } from '@/src/components/RoadBike3DHero';
import type { Language, Translations } from '@/src/i18n/translations';
import type { AppSettings, BikeHeroMode, BikeHeroStyle } from '@/src/types/ride';

interface BikeStudioPageProps {
  settings: AppSettings;
  isProcessing: boolean;
  lang: Language;
  t: Translations;
  onUploadBikePhoto: (file: File) => Promise<void>;
  onUpdateBikeOptions: (patch: {
    style?: BikeHeroStyle;
    sensitivity?: number;
    flipped?: boolean;
    yawDeg?: number;
  }) => Promise<void>;
  onChangeHeroMode: (mode: BikeHeroMode) => Promise<void>;
  onResetBike: () => Promise<void>;
  onUploadLogo: (file: File) => Promise<void>;
  onToggleLogoRemoveWhite: (enabled: boolean) => Promise<void>;
  onResetLogo: () => Promise<void>;
  onUpdateModel: (model: string) => Promise<void>;
  onSaveAsDefault: (currentModelInput: string) => Promise<void>;
}

export function BikeStudioPage({
  settings,
  isProcessing,
  lang,
  t,
  onUploadBikePhoto,
  onChangeHeroMode,
  onResetBike,
  onUploadLogo,
  onResetLogo,
  onUpdateModel,
  onSaveAsDefault,
}: BikeStudioPageProps) {
  const bikeInputRef = useRef<HTMLInputElement | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const [modelInput, setModelInput] = useState(settings.customBikeModel || 'AD300');

  useEffect(() => {
    setModelInput(settings.customBikeModel || 'AD300');
  }, [settings.customBikeModel]);

  const hasCustomGlb = Boolean(settings.customGlbId);
  const hasCustomBike = hasCustomGlb || Boolean(settings.customBikeImageDataUrl);
  const isCustomActive = settings.bikeHeroMode === 'custom' && hasCustomBike;

  return (
    <div className="space-y-4">
      <input
        ref={bikeInputRef}
        type="file"
        accept=".glb,.gltf,model/gltf-binary,model/gltf+json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void onUploadBikePhoto(f);
          e.target.value = '';
        }}
      />
      <input
        ref={logoInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void onUploadLogo(f);
          e.target.value = '';
        }}
      />

      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          {t.bikeStudio.title}
        </h1>
        {hasCustomBike && (
          <button
            type="button"
            onClick={() => void onChangeHeroMode(isCustomActive ? '3d' : 'custom')}
            className="text-xs font-medium text-[var(--accent)] hover:opacity-80 cursor-pointer whitespace-nowrap"
          >
            {isCustomActive ? t.bikeStudio.mode3d : t.bikeStudio.modeCustom}
          </button>
        )}
      </div>

      {/* Frameless Live 3D Preview matching Homepage */}
      <div className="py-1">
        <RoadBike3DHero
          lang={lang}
          bikeHeroMode={isCustomActive ? 'custom' : '3d'}
          customGlbId={settings.customGlbId}
          customBikeYawDeg={settings.customBikeYawDeg}
          customBikeImageUrl={settings.customBikeImageDataUrl}
          customBikeRawUrl={settings.customBikeRawDataUrl}
          customBikeStyle={settings.customBikeStyle}
          customBikeSensitivity={settings.customBikeSensitivity}
          customBikeSpec={settings.customBikeSpec}
          customBikeFlipped={settings.customBikeFlipped}
          customLogoUrl={settings.customLogoDataUrl}
          customModelText={modelInput}
        />
      </div>

      {/* Single Clean Control Card */}
      <section className="rounded-[24px] bg-white/95 dark:bg-[#14181F] border border-white/90 dark:border-slate-800/90 shadow-[0_6px_22px_rgba(15,23,42,0.04)] dark:shadow-none divide-y divide-slate-200/70 dark:divide-slate-800/80">
        {/* 1. Custom 3D GLB Bike Model */}
        <div className="p-4 sm:p-5">
          <div className="flex items-center gap-2">
            {hasCustomBike && (
              <button
                type="button"
                onClick={() => void onResetBike()}
                className="min-h-[42px] px-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
              >
                {lang === 'zh' ? '恢复 3D' : 'Reset'}
              </button>
            )}
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => bikeInputRef.current?.click()}
              className="flex-1 min-h-[42px] px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-55 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <AppIcon name="deployed_code" className="text-[17px]" />
              <span>
                {isProcessing
                  ? lang === 'zh'
                    ? '加载中...'
                    : 'Loading...'
                  : hasCustomGlb
                  ? t.bikeStudio.reuploadBikeBtn
                  : t.bikeStudio.uploadBikeBtn}
              </span>
            </button>
          </div>
        </div>

        {/* 2. Bottom-Left Brand Logo */}
        <div className="p-4 sm:p-5 flex items-center justify-between gap-3">
          <span className="text-sm font-semibold text-slate-900 dark:text-white whitespace-nowrap">
            {t.bikeStudio.logoTitle}
          </span>

          <div className="flex items-center gap-2 shrink-0">
            {settings.customLogoDataUrl && (
              <button
                type="button"
                onClick={() => void onResetLogo()}
                className="min-h-[38px] px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 text-xs font-medium cursor-pointer whitespace-nowrap"
              >
                {lang === 'zh' ? '恢复' : 'Reset'}
              </button>
            )}
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => logoInputRef.current?.click()}
              className="min-h-[38px] px-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-55 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <AppIcon name="upload" className="text-[16px]" />
              <span>{t.bikeStudio.uploadLogoBtn}</span>
            </button>
          </div>
        </div>

        {/* 3. Bottom-Right Bike Model */}
        <div className="p-4 sm:p-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-slate-900 dark:text-white">
              {t.bikeStudio.modelTitle}
            </span>
            {settings.customBikeModel !== 'AD300' && (
              <button
                type="button"
                onClick={() => {
                  setModelInput('AD300');
                  void onUpdateModel('AD300');
                }}
                className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer whitespace-nowrap"
              >
                {t.bikeStudio.resetModelBtn}
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <input
              type="text"
              value={modelInput}
              maxLength={28}
              placeholder={t.bikeStudio.modelPlaceholder}
              onChange={(e) => setModelInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void onUpdateModel(modelInput);
              }}
              className="flex-1 min-w-0 min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0F1319] text-sm font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[rgb(var(--accent-rgb)/0.35)]"
            />
            <button
              type="button"
              onClick={() => void onUpdateModel(modelInput)}
              className="min-h-[40px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              {t.bikeStudio.saveModelBtn}
            </button>
          </div>
        </div>

        {/* 4. Save as Startup Default */}
        <div className="p-4 sm:p-5">
          <button
            type="button"
            disabled={isProcessing}
            onClick={() => void onSaveAsDefault(modelInput)}
            className="w-full min-h-[44px] px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-55 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer shadow-[0_6px_16px_rgb(var(--accent-rgb)/0.22)] transition-opacity"
          >
            <AppIcon name="bookmark_added" className="text-[18px]" />
            <span>{t.bikeStudio.saveDefaultBtn}</span>
          </button>
        </div>
      </section>
    </div>
  );
}
