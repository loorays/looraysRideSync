import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { pruneOrphanGlbBuffers, saveGlbBuffer } from '@/src/database/glbStore';
import {
  clearAllRideIndexRecords,
  deleteRideIndexRecord,
  findRideBySha256,
  getSavedDefaultGlbId,
  getSqliteStats,
  insertRideRecord,
  listAllRides,
  loadAppSettings,
  saveAppSettings,
  saveDefaultBikeProfile,
  updateRideParsedData,
  updateRideStatus,
} from '@/src/database/sqliteDb';
import { translations, type Language } from '@/src/i18n/translations';
import { isValidFitHeader, parseFitBuffer } from '@/src/services/fit/fitParser';
import { buildValidTestFitBinary } from '@/src/services/fit/sampleFitGenerator';
import { loadRawFitFromPrivateVault, saveRawFitToPrivateVault } from '@/src/services/storage/fitFileStore';
import {
  arrayBufferToBase64,
  base64ToArrayBuffer,
  isNativeAndroid,
  RideSyncNative,
  type NativeFitPayload,
  type StravaWebUploadResult,
} from '@/src/services/sync/rideSyncBridge';
import type {
  AppSettings,
  BikeHeroMode,
  BikeHeroStyle,
  ImportSource,
  ParsedFitData,
  RideRecord,
  ThemeMode,
  UploadStatus,
} from '@/src/types/ride';
import {
  analyzeBikePhotoFor3D,
  generateBikeHeroImage,
  processUploadedLogo,
} from '@/src/utils/bikeImageProcessor';
import { computeSha256Hex } from '@/src/utils/hash';
import {
  computeMaxHeartRateFromAge,
  DEFAULT_CYCLING_START_DATE,
  DEFAULT_USER_AGE,
  normalizeCyclingStartDate,
} from '@/src/utils/format';
import {
  applyAccentTokensToRoot,
  DEFAULT_ACCENT_HEX,
  pickRandomAccentHex,
} from '@/src/utils/themeColor';

export interface ToastNotice {
  id: number;
  type: 'info' | 'success' | 'warning' | 'error';
  text: string;
}

interface DirectoryHandleLike {
  name: string;
  values: () => AsyncIterable<FileSystemHandleLike>;
}

interface FileSystemHandleLike {
  kind: 'file' | 'directory';
  name: string;
  getFile?: () => Promise<File>;
}

export function useRideSync() {
  const [rides, setRides] = useState<RideRecord[]>([]);
  const [settings, setSettings] = useState<AppSettings>({
    theme: 'light',
    language: 'zh',
    appName: 'looraysRideSync',
    showChineseName: true,
    cyclingStartDate: DEFAULT_CYCLING_START_DATE,
    hasSeenLogoGuide: false,
    age: DEFAULT_USER_AGE,
    ftpWatts: null,
    maxHeartRateBpm: null,
    accentColor: null,
    authorizedFolderLabel: null,
    authorizedFolderUri: null,
    autoScanOnLaunch: true,
    lastScanAt: null,
    selectedRideId: null,
    bikeHeroMode: '3d',
    customBikeRawDataUrl: null,
    customBikeImageDataUrl: null,
    customBikeSpec: null,
    customBikeStyle: 'cutout',
    customBikeSensitivity: 34,
    customBikeFlipped: false,
    customLogoDataUrl: null,
    customLogoRemoveWhite: true,
    customBikeModel: 'AD300',
    customBikeDefaultSavedAt: null,
  });
  const [dbStats, setDbStats] = useState<{ recordCount: number; dbBytes: number }>({
    recordCount: 0,
    dbBytes: 0,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const [notice, setNotice] = useState<ToastNotice | null>(null);
  const webDirHandleRef = useRef<DirectoryHandleLike | null>(null);
  const testVariantRef = useRef(0);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const accentSaveTimerRef = useRef<number | null>(null);
  const didInitRef = useRef(false);

  const lang: Language = settings.language ?? 'zh';
  const baseT = translations[lang];
  const resolvedAppName = settings.appName?.trim() || baseT.appName;
  const t = useMemo(
    () => ({ ...baseT, appName: resolvedAppName }),
    [baseT, resolvedAppName]
  );
  const tRef = useRef(t);
  tRef.current = t;

  const commitSettingsState = useCallback((next: AppSettings) => {
    settingsRef.current = next;
    setSettings(next);
  }, []);

  const persistSettingsSafely = useCallback(async (next: AppSettings) => {
    if (accentSaveTimerRef.current !== null) {
      window.clearTimeout(accentSaveTimerRef.current);
      accentSaveTimerRef.current = null;
    }
    await saveAppSettings(next);
  }, []);

  const showNotice = useCallback((type: ToastNotice['type'], text: string) => {
    setNotice({ id: Date.now(), type, text });
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  // Apply theme, accent color & document title/lang
  useEffect(() => {
    const root = document.documentElement;
    root.lang = lang === 'zh' ? 'zh-CN' : 'en';
    document.title = resolvedAppName;
    applyAccentTokensToRoot(settings.accentColor);

    const apply = (mode: ThemeMode) => {
      if (mode === 'dark') {
        root.classList.add('dark');
      } else if (mode === 'light') {
        root.classList.remove('dark');
      } else {
        const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
        root.classList.toggle('dark', prefersDark);
      }
    };
    apply(settings.theme);

    if (settings.theme === 'system') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      const handler = () => apply('system');
      mq.addEventListener('change', handler);
      return () => mq.removeEventListener('change', handler);
    }
  }, [settings.theme, settings.accentColor, lang, resolvedAppName]);

  const backfillLegacyDeviceNames = useCallback(async (loadedRides: RideRecord[]): Promise<boolean> => {
    if (loadedRides.length === 0) return false;
    const BACKFILL_KEY = 'ridesync_device_backfill_v2';
    try {
      if (typeof window !== 'undefined' && window.localStorage.getItem(BACKFILL_KEY) === 'done') {
        return false;
      }
    } catch {
      // Ignore storage access errors
    }

    let updatedAny = false;
    for (const ride of loadedRides) {
      if (!ride.parsedData) continue;
      const rawBuffer = await loadRawFitFromPrivateVault(ride.sha256);
      if (!rawBuffer) continue;
      try {
        const reparsed = parseFitBuffer(rawBuffer);
        const changed =
          reparsed.manufacturer !== ride.parsedData.manufacturer ||
          reparsed.productName !== ride.parsedData.productName ||
          (reparsed.sport && reparsed.sport !== ride.parsedData.sport);
        if (changed) {
          const nextParsed: ParsedFitData = {
            ...ride.parsedData,
            manufacturer: reparsed.manufacturer,
            productName: reparsed.productName,
            sport: reparsed.sport ?? ride.parsedData.sport,
          };
          await updateRideParsedData(ride.id, nextParsed, ride.status);
          updatedAny = true;
        }
      } catch {
        // Keep existing parsed data if raw file cannot be re-parsed
      }
    }

    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(BACKFILL_KEY, 'done');
      }
    } catch {
      // Ignore storage access errors
    }
    return updatedAny;
  }, []);

  const refreshData = useCallback(async () => {
    let [loadedRides, loadedSettings, stats] = await Promise.all([
      listAllRides(),
      loadAppSettings(),
      getSqliteStats(),
    ]);
    const didBackfill = await backfillLegacyDeviceNames(loadedRides);
    if (didBackfill) {
      [loadedRides, stats] = await Promise.all([listAllRides(), getSqliteStats()]);
    }
    let seenLocal = false;
    try {
      seenLocal = window.localStorage.getItem('ridesync_logo_guide_seen_v1') === '1';
    } catch {
      // Ignore storage access errors
    }
    const mergedSettings =
      seenLocal && !loadedSettings.hasSeenLogoGuide
        ? { ...loadedSettings, hasSeenLogoGuide: true }
        : loadedSettings;
    setRides(loadedRides);
    commitSettingsState(mergedSettings);
    setDbStats(stats);
  }, [backfillLegacyDeviceNames, commitSettingsState]);

  const ingestFitBuffer = useCallback(
    async (params: {
      fileName: string;
      buffer: ArrayBuffer;
      fileUri?: string;
      sha256Override?: string;
      source: ImportSource;
    }): Promise<{ added: boolean; duplicate: boolean; ride: RideRecord }> => {
      const { fileName, buffer, source } = params;

      if (!fileName.toLowerCase().endsWith('.fit') && !isValidFitHeader(buffer)) {
        throw new Error(tRef.current.toast.invalidFitFile(fileName));
      }

      const sha256 = params.sha256Override ?? (await computeSha256Hex(buffer));
      const existing = await findRideBySha256(sha256);
      if (existing) {
        return { added: false, duplicate: true, ride: existing };
      }

      await saveRawFitToPrivateVault(sha256, buffer);

      const fileUri =
        params.fileUri ??
        `content://com.ridesync.app.fileprovider/fit_vault/${sha256.slice(0, 12)}_${fileName}`;

      let parsedData: ParsedFitData | null = null;
      let status: UploadStatus = 'imported';
      try {
        parsedData = parseFitBuffer(buffer);
        status = 'parsed';
      } catch (err) {
        console.warn('FIT parse warning, keeping raw imported record:', err);
        status = 'imported';
      }

      const newRide: RideRecord = {
        id: crypto.randomUUID(),
        fileName,
        fileUri,
        fileSize: buffer.byteLength,
        sha256,
        rideTime: parsedData?.rideTime ?? null,
        distanceMeters: parsedData?.distanceMeters ?? null,
        movingTimeSeconds: parsedData?.movingTimeSeconds ?? null,
        importedAt: new Date().toISOString(),
        status,
        parsedData,
        source,
      };

      await insertRideRecord(newRide);
      return { added: true, duplicate: false, ride: newRide };
    },
    []
  );

  const ingestNativePayload = useCallback(
    async (payload: NativeFitPayload) => {
      const buffer = base64ToArrayBuffer(payload.base64Data);
      return ingestFitBuffer({
        fileName: payload.fileName,
        buffer,
        fileUri: payload.fileUri,
        sha256Override: payload.sha256,
        source: payload.source,
      });
    },
    [ingestFitBuffer]
  );

  useEffect(() => {
    if (didInitRef.current) return;
    didInitRef.current = true;

    let active = true;
    (async () => {
      try {
        await refreshData();
        if (isNativeAndroid()) {
          const pending = await RideSyncNative.checkPendingShareIntent();
          if (pending.hasFile && pending.file) {
            const res = await ingestNativePayload(pending.file);
            if (!active) return;
            await refreshData();
            const current = settingsRef.current;
            const curT = translations[current.language ?? 'zh'];
            if (res.added) {
              const nextSettings = { ...current, selectedRideId: res.ride.id };
              commitSettingsState(nextSettings);
              await persistSettingsSafely(nextSettings);
              showNotice('success', curT.toast.receivedShare(res.ride.fileName));
            } else if (res.duplicate) {
              showNotice('info', curT.toast.duplicateFound);
            }
          }

          const postShareSettings = settingsRef.current;
          if (postShareSettings.autoScanOnLaunch && postShareSettings.authorizedFolderUri) {
            try {
              const scan = await RideSyncNative.scanAuthorizedFolder({
                folderUri: postShareSettings.authorizedFolderUri,
              });
              if (!active) return;
              let added = 0;
              let newestId = postShareSettings.selectedRideId;
              for (const f of scan.files) {
                const ing = await ingestNativePayload(f);
                if (ing.added) {
                  added += 1;
                  newestId = ing.ride.id;
                }
              }
              if (added > 0) {
                const nextSettings: AppSettings = {
                  ...settingsRef.current,
                  lastScanAt: new Date().toISOString(),
                  selectedRideId: newestId,
                };
                commitSettingsState(nextSettings);
                await persistSettingsSafely(nextSettings);
                await refreshData();
                const curT = translations[nextSettings.language ?? 'zh'];
                showNotice('info', curT.toast.scanAdded(added));
              }
            } catch (scanErr) {
              console.warn('Auto-scan on launch skipped:', scanErr);
            }
          }
        }
      } catch (err) {
        console.error('Init failed:', err);
      } finally {
        if (active) setIsLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [commitSettingsState, ingestNativePayload, persistSettingsSafely, refreshData, showNotice]);

  // Handle share/open-with intents arriving while Android MainActivity is already running
  useEffect(() => {
    if (!isNativeAndroid()) return;
    const handleWarmShare = () => {
      void (async () => {
        try {
          const pending = await RideSyncNative.checkPendingShareIntent();
          if (pending.hasFile && pending.file) {
            const res = await ingestNativePayload(pending.file);
            await refreshData();
            const current = settingsRef.current;
            const curT = translations[current.language ?? 'zh'];
            if (res.added) {
              const nextSettings = { ...current, selectedRideId: res.ride.id };
              commitSettingsState(nextSettings);
              await persistSettingsSafely(nextSettings);
              showNotice('success', curT.toast.receivedShare(res.ride.fileName));
            } else if (res.duplicate) {
              showNotice('info', curT.toast.duplicateFound);
            }
          }
        } catch (err) {
          console.error('Warm share intent handling failed:', err);
        }
      })();
    };
    window.addEventListener('ridesyncShareIntent', handleWarmShare);
    return () => window.removeEventListener('ridesyncShareIntent', handleWarmShare);
  }, [commitSettingsState, ingestNativePayload, persistSettingsSafely, refreshData, showNotice]);

  const importLocalFiles = useCallback(
    async (files: FileList | File[]) => {
      const list = Array.from(files);
      if (list.length === 0) return;

      setIsProcessing(true);
      try {
        let addedCount = 0;
        let dupCount = 0;
        let latestRideId: string | null = null;
        let lastAddedName = '';

        for (const file of list) {
          const buffer = await file.arrayBuffer();
          const res = await ingestFitBuffer({
            fileName: file.name,
            buffer,
            source: 'local_picker',
          });
          if (res.added) {
            addedCount += 1;
            latestRideId = res.ride.id;
            lastAddedName = res.ride.fileName;
          } else if (res.duplicate) {
            dupCount += 1;
            if (!latestRideId) latestRideId = res.ride.id;
          }
        }

        if (latestRideId) {
          const next = { ...settingsRef.current, selectedRideId: latestRideId };
          commitSettingsState(next);
          await persistSettingsSafely(next);
        }
        await refreshData();

        const curT = tRef.current;
        if (addedCount === 1 && dupCount === 0) {
          showNotice('success', curT.toast.importedOne(lastAddedName));
        } else if (addedCount > 1 && dupCount === 0) {
          showNotice('success', curT.toast.importedMany(addedCount));
        } else if (addedCount > 0 && dupCount > 0) {
          showNotice('info', curT.toast.importedMixed(addedCount, dupCount));
        } else {
          showNotice('warning', curT.toast.allDuplicate);
        }
      } catch (err) {
        showNotice('error', err instanceof Error ? err.message : tRef.current.toast.importFailed);
      } finally {
        setIsProcessing(false);
      }
    },
    [commitSettingsState, ingestFitBuffer, persistSettingsSafely, refreshData, showNotice]
  );

  const pickFileSmart = useCallback(
    async (fallbackInputEl: HTMLInputElement | null) => {
      if (isNativeAndroid()) {
        setIsProcessing(true);
        try {
          const res = await RideSyncNative.pickAndCopyFitFile();
          if (!res.cancelled && res.file) {
            const ingest = await ingestNativePayload(res.file);
            const next = { ...settingsRef.current, selectedRideId: ingest.ride.id };
            commitSettingsState(next);
            await persistSettingsSafely(next);
            await refreshData();
            const curT = tRef.current;
            showNotice(
              ingest.duplicate ? 'info' : 'success',
              ingest.duplicate
                ? curT.toast.duplicateNamed(ingest.ride.fileName)
                : curT.toast.importedOne(ingest.ride.fileName)
            );
          }
        } catch (err) {
          showNotice(
            'error',
            err instanceof Error ? err.message : tRef.current.toast.nativePickFailed
          );
        } finally {
          setIsProcessing(false);
        }
      } else {
        fallbackInputEl?.click();
      }
    },
    [commitSettingsState, ingestNativePayload, persistSettingsSafely, refreshData, showNotice]
  );

  const generateAndImportTestFit = useCallback(async () => {
    setIsProcessing(true);
    try {
      const { fileName, buffer } = buildValidTestFitBinary(testVariantRef.current);
      testVariantRef.current += 1;
      const res = await ingestFitBuffer({
        fileName,
        buffer,
        source: 'sample_fit',
      });
      const next = { ...settingsRef.current, selectedRideId: res.ride.id };
      commitSettingsState(next);
      await persistSettingsSafely(next);
      await refreshData();
      showNotice('success', tRef.current.toast.generatedTest(fileName));
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : tRef.current.toast.generateFailed);
    } finally {
      setIsProcessing(false);
    }
  }, [commitSettingsState, ingestFitBuffer, persistSettingsSafely, refreshData, showNotice]);

  const authorizeFolder = useCallback(async () => {
    setIsProcessing(true);
    try {
      if (isNativeAndroid()) {
        const res = await RideSyncNative.authorizeAndScanFolder();
        if (res.cancelled || !res.result) return;
        let added = 0;
        let newestId = settingsRef.current.selectedRideId;
        for (const f of res.result.files) {
          const ing = await ingestNativePayload(f);
          if (ing.added) {
            added += 1;
            newestId = ing.ride.id;
          }
        }
        const next: AppSettings = {
          ...settingsRef.current,
          authorizedFolderLabel: res.result.folderLabel,
          authorizedFolderUri: res.result.folderUri,
          lastScanAt: new Date().toISOString(),
          selectedRideId: newestId,
        };
        commitSettingsState(next);
        await persistSettingsSafely(next);
        await refreshData();
        showNotice('success', tRef.current.toast.folderNativeScanned(res.result.folderLabel, added));
      } else {
        const picker = (
          window as unknown as { showDirectoryPicker?: () => Promise<DirectoryHandleLike> }
        ).showDirectoryPicker;
        if (!picker) {
          showNotice('warning', tRef.current.toast.folderUnsupported);
          return;
        }
        const dirHandle = await picker();
        webDirHandleRef.current = dirHandle;
        let added = 0;
        let newestId = settingsRef.current.selectedRideId;
        const fitFiles: File[] = [];
        for await (const entry of dirHandle.values()) {
          if (entry.kind === 'file' && entry.name.toLowerCase().endsWith('.fit') && entry.getFile) {
            fitFiles.push(await entry.getFile());
          }
        }
        fitFiles.sort((a, b) => b.lastModified - a.lastModified);
        for (const f of fitFiles) {
          const buf = await f.arrayBuffer();
          const ing = await ingestFitBuffer({
            fileName: f.name,
            buffer: buf,
            source: 'folder_scan',
          });
          if (ing.added) {
            added += 1;
            if (!newestId) newestId = ing.ride.id;
          }
        }
        const next: AppSettings = {
          ...settingsRef.current,
          authorizedFolderLabel: dirHandle.name,
          authorizedFolderUri: `web-fs://${dirHandle.name}`,
          lastScanAt: new Date().toISOString(),
          selectedRideId: newestId,
        };
        commitSettingsState(next);
        await persistSettingsSafely(next);
        await refreshData();
        showNotice(
          'success',
          tRef.current.toast.folderScanned(dirHandle.name, fitFiles.length, added)
        );
      }
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        showNotice('error', err instanceof Error ? err.message : tRef.current.toast.scanFailed);
      }
    } finally {
      setIsProcessing(false);
    }
  }, [
    commitSettingsState,
    ingestFitBuffer,
    ingestNativePayload,
    persistSettingsSafely,
    refreshData,
    showNotice,
  ]);

  const scanFolderNow = useCallback(async () => {
    setIsProcessing(true);
    try {
      const currentSettings = settingsRef.current;
      if (isNativeAndroid() && currentSettings.authorizedFolderUri) {
        const res = await RideSyncNative.scanAuthorizedFolder({
          folderUri: currentSettings.authorizedFolderUri,
        });
        let added = 0;
        let newestId = settingsRef.current.selectedRideId;
        for (const f of res.files) {
          const ing = await ingestNativePayload(f);
          if (ing.added) {
            added += 1;
            newestId = ing.ride.id;
          }
        }
        const next: AppSettings = {
          ...settingsRef.current,
          lastScanAt: new Date().toISOString(),
          selectedRideId: newestId,
        };
        commitSettingsState(next);
        await persistSettingsSafely(next);
        await refreshData();
        showNotice('info', tRef.current.toast.scanAdded(added));
      } else if (webDirHandleRef.current) {
        let added = 0;
        let newestId = settingsRef.current.selectedRideId;
        const fitFiles: File[] = [];
        for await (const entry of webDirHandleRef.current.values()) {
          if (entry.kind === 'file' && entry.name.toLowerCase().endsWith('.fit') && entry.getFile) {
            fitFiles.push(await entry.getFile());
          }
        }
        fitFiles.sort((a, b) => b.lastModified - a.lastModified);
        for (const f of fitFiles) {
          const buf = await f.arrayBuffer();
          const ing = await ingestFitBuffer({
            fileName: f.name,
            buffer: buf,
            source: 'folder_scan',
          });
          if (ing.added) {
            added += 1;
            if (!newestId) newestId = ing.ride.id;
          }
        }
        const next: AppSettings = {
          ...settingsRef.current,
          lastScanAt: new Date().toISOString(),
          selectedRideId: newestId,
        };
        commitSettingsState(next);
        await persistSettingsSafely(next);
        await refreshData();
        showNotice('info', tRef.current.toast.scanAdded(added));
      } else {
        await authorizeFolder();
      }
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : tRef.current.toast.scanFailed);
    } finally {
      setIsProcessing(false);
    }
  }, [
    authorizeFolder,
    commitSettingsState,
    ingestFitBuffer,
    ingestNativePayload,
    persistSettingsSafely,
    refreshData,
    showNotice,
  ]);

  const selectRideForUpload = useCallback(
    async (rideId: string | null) => {
      const next = { ...settingsRef.current, selectedRideId: rideId };
      commitSettingsState(next);
      if (rideId) {
        setRides((prev) =>
          prev.map((r) =>
            r.id === rideId && (r.status === 'imported' || r.status === 'parsed')
              ? { ...r, status: 'waiting_web_upload' }
              : r
          )
        );
      }
      await persistSettingsSafely(next);
      if (rideId) {
        const target = rides.find((r) => r.id === rideId);
        if (target && (target.status === 'imported' || target.status === 'parsed')) {
          await updateRideStatus(rideId, 'waiting_web_upload');
        }
      }
    },
    [commitSettingsState, persistSettingsSafely, rides]
  );

  const setRideUploadStatus = useCallback(
    async (rideId: string, status: UploadStatus) => {
      setRides((prev) => prev.map((r) => (r.id === rideId ? { ...r, status } : r)));
      await updateRideStatus(rideId, status);
    },
    []
  );

  const launchNativeStravaWebView = useCallback(
    async (ride: RideRecord): Promise<StravaWebUploadResult> => {
      setRides((prev) =>
        prev.map((r) => (r.id === ride.id ? { ...r, status: 'waiting_web_upload' } : r))
      );
      await updateRideStatus(ride.id, 'waiting_web_upload');

      if (!isNativeAndroid()) {
        return {
          outcome: 'incompatible',
          message: tRef.current.toast.webBrowserUploadNotice,
        };
      }

      const rawBuffer = await loadRawFitFromPrivateVault(ride.sha256);
      const result = await RideSyncNative.openStravaUpload({
        fileUri: ride.fileUri,
        fileName: ride.fileName,
        mimeType: 'application/octet-stream',
        base64Data: rawBuffer ? arrayBufferToBase64(rawBuffer) : undefined,
      });

      if (result.outcome === 'user_confirmed_upload') {
        setRides((prev) =>
          prev.map((r) => (r.id === ride.id ? { ...r, status: 'user_confirmed_upload' } : r))
        );
        await updateRideStatus(ride.id, 'user_confirmed_upload');
        showNotice('success', tRef.current.toast.confirmedUpload);
      } else if (result.outcome === 'result_pending_confirmation') {
        setRides((prev) =>
          prev.map((r) =>
            r.id === ride.id ? { ...r, status: 'result_pending_confirmation' } : r
          )
        );
        await updateRideStatus(ride.id, 'result_pending_confirmation');
        showNotice('info', tRef.current.toast.markedPending);
      } else if (result.outcome === 'incompatible') {
        showNotice('warning', result.message ?? tRef.current.toast.webViewIncompatible);
      }
      return result;
    },
    [showNotice]
  );

  const deleteLocalIndexOnly = useCallback(
    async (rideId: string) => {
      await deleteRideIndexRecord(rideId);
      if (settingsRef.current.selectedRideId === rideId) {
        const next = { ...settingsRef.current, selectedRideId: null };
        commitSettingsState(next);
        await persistSettingsSafely(next);
      }
      await refreshData();
      showNotice('info', tRef.current.toast.deletedIndex);
    },
    [commitSettingsState, persistSettingsSafely, refreshData, showNotice]
  );

  const clearAllLocalIndex = useCallback(async () => {
    await clearAllRideIndexRecords();
    const next = { ...settingsRef.current, selectedRideId: null };
    commitSettingsState(next);
    await persistSettingsSafely(next);
    await refreshData();
    showNotice('info', tRef.current.toast.clearedIndex);
  }, [commitSettingsState, persistSettingsSafely, refreshData, showNotice]);

  const updateTheme = useCallback(
    async (theme: ThemeMode) => {
      const next = { ...settingsRef.current, theme };
      commitSettingsState(next);
      await persistSettingsSafely(next);
    },
    [commitSettingsState, persistSettingsSafely]
  );

  const updateLanguage = useCallback(
    async (language: Language) => {
      const next = { ...settingsRef.current, language };
      commitSettingsState(next);
      await persistSettingsSafely(next);
    },
    [commitSettingsState, persistSettingsSafely]
  );

  const toggleAutoScan = useCallback(
    async (autoScanOnLaunch: boolean) => {
      const next = { ...settingsRef.current, autoScanOnLaunch };
      commitSettingsState(next);
      await persistSettingsSafely(next);
    },
    [commitSettingsState, persistSettingsSafely]
  );

  const toggleShowChineseName = useCallback(
    async (showChineseName: boolean) => {
      const next = { ...settingsRef.current, showChineseName };
      commitSettingsState(next);
      await persistSettingsSafely(next);
    },
    [commitSettingsState, persistSettingsSafely]
  );

  const updateAppName = useCallback(
    async (rawPrefix: string) => {
      const trimmed = rawPrefix.trim().replace(/RideSync$/i, '');
      if (!/^[A-Za-z0-9]+$/.test(trimmed)) {
        return false;
      }
      const nextName = `${trimmed}RideSync`;
      const curLang = settingsRef.current.language ?? 'zh';
      const next = { ...settingsRef.current, appName: nextName };
      commitSettingsState(next);
      await persistSettingsSafely(next);
      showNotice('success', translations[curLang].settings.appNameSaved(nextName));
      return true;
    },
    [commitSettingsState, persistSettingsSafely, showNotice]
  );

  const updateCyclingStartDate = useCallback(
    async (rawDate: string) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDate.trim())) {
        return false;
      }
      const normalized = normalizeCyclingStartDate(rawDate);
      const curLang = settingsRef.current.language ?? 'zh';
      const next: AppSettings = {
        ...settingsRef.current,
        cyclingStartDate: normalized,
      };
      commitSettingsState(next);
      await persistSettingsSafely(next);
      showNotice('success', translations[curLang].settings.cyclingStartSaved(normalized));
      return true;
    },
    [commitSettingsState, persistSettingsSafely, showNotice]
  );

  const updateUserAge = useCallback(
    async (age: number | null) => {
      const curLang = settingsRef.current.language ?? 'zh';
      if (age === null) {
        const next: AppSettings = {
          ...settingsRef.current,
          age: DEFAULT_USER_AGE,
          maxHeartRateBpm: null,
        };
        commitSettingsState(next);
        await persistSettingsSafely(next);
        showNotice('info', translations[curLang].settings.ageResetToast);
        return true;
      }
      if (!Number.isFinite(age) || age < 10 || age > 100) {
        return false;
      }
      const cleanAge = Math.round(age);
      const maxHr = computeMaxHeartRateFromAge(cleanAge);
      const next: AppSettings = {
        ...settingsRef.current,
        age: cleanAge,
        maxHeartRateBpm: null,
      };
      commitSettingsState(next);
      await persistSettingsSafely(next);
      showNotice('success', translations[curLang].settings.ageSaved(cleanAge, maxHr));
      return true;
    },
    [commitSettingsState, persistSettingsSafely, showNotice]
  );

  const markLogoGuideSeen = useCallback(async () => {
    try {
      window.localStorage.setItem('ridesync_logo_guide_seen_v1', '1');
    } catch {
      // Ignore storage access errors
    }
    if (settingsRef.current.hasSeenLogoGuide) return;
    const next: AppSettings = {
      ...settingsRef.current,
      hasSeenLogoGuide: true,
    };
    commitSettingsState(next);
    await persistSettingsSafely(next);
  }, [commitSettingsState, persistSettingsSafely]);

  useEffect(() => {
    return () => {
      if (accentSaveTimerRef.current !== null) {
        window.clearTimeout(accentSaveTimerRef.current);
      }
    };
  }, []);

  const scheduleAccentPersist = useCallback((next: AppSettings) => {
    if (accentSaveTimerRef.current !== null) {
      window.clearTimeout(accentSaveTimerRef.current);
    }
    accentSaveTimerRef.current = window.setTimeout(() => {
      accentSaveTimerRef.current = null;
      void saveAppSettings(next).catch((err) => {
        console.warn('Failed to persist accent color:', err);
      });
    }, 250);
  }, []);

  const randomizeAccentColor = useCallback(async () => {
    const current = settingsRef.current;
    const nextColor = pickRandomAccentHex(current.accentColor);
    applyAccentTokensToRoot(nextColor);
    const next = { ...current, accentColor: nextColor };
    commitSettingsState(next);
    scheduleAccentPersist(next);
  }, [commitSettingsState, scheduleAccentPersist]);

  const resetAccentColor = useCallback(async () => {
    applyAccentTokensToRoot(null);
    const next = { ...settingsRef.current, accentColor: null };
    commitSettingsState(next);
    scheduleAccentPersist(next);
  }, [commitSettingsState, scheduleAccentPersist]);

  const setAccentColor = useCallback(
    async (hex: string | null) => {
      const clean = hex?.trim().toUpperCase() ?? null;
      const valid = clean && /^#[0-9A-F]{6}$/.test(clean) ? clean : null;
      const resolved = valid === DEFAULT_ACCENT_HEX ? null : valid;
      applyAccentTokensToRoot(resolved);
      const next = { ...settingsRef.current, accentColor: resolved };
      commitSettingsState(next);
      scheduleAccentPersist(next);
    },
    [commitSettingsState, scheduleAccentPersist]
  );

  const uploadAndGenerateCustomBike = useCallback(
    async (file: File) => {
      const lower = file.name.toLowerCase();
      if (!lower.endsWith('.glb') && !lower.endsWith('.gltf')) {
        showNotice('error', tRef.current.toast.invalidGlbFile);
        return;
      }

      setIsProcessing(true);
      try {
        const buffer = await file.arrayBuffer();
        if (buffer.byteLength < 12) {
          throw new Error('Empty model file');
        }
        // Validate GLB binary magic ("glTF") when uploading .glb
        if (lower.endsWith('.glb')) {
          const view = new DataView(buffer);
          const magic = view.getUint32(0, true);
          if (magic !== 0x46546c67) {
            throw new Error('Invalid GLB header');
          }
        }

        const current = settingsRef.current;
        const glbId = `glb_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        await saveGlbBuffer(glbId, buffer);

        const defaultGlbId = await getSavedDefaultGlbId();
        await pruneOrphanGlbBuffers([glbId, defaultGlbId]);

        const next: AppSettings = {
          ...current,
          bikeHeroMode: 'custom',
          customGlbId: glbId,
          customGlbFileName: file.name,
          customGlbSizeBytes: buffer.byteLength,
          customBikeYawDeg: 0,
          customBikeFlipped: false,
          customBikeRawDataUrl: null,
          customBikeImageDataUrl: null,
          customBikeSpec: null,
        };
        commitSettingsState(next);
        await persistSettingsSafely(next);
        showNotice('success', tRef.current.toast.glbLoaded(file.name));
      } catch (err) {
        console.error('GLB upload failed:', err);
        showNotice('error', tRef.current.toast.glbLoadFailed);
      } finally {
        setIsProcessing(false);
      }
    },
    [commitSettingsState, persistSettingsSafely, showNotice]
  );

  const updateCustomBikeOptions = useCallback(
    async (patch: {
      style?: BikeHeroStyle;
      sensitivity?: number;
      flipped?: boolean;
      yawDeg?: number;
    }) => {
      const current = settingsRef.current;
      const nextStyle = patch.style ?? current.customBikeStyle;
      const nextSens = patch.sensitivity ?? current.customBikeSensitivity;
      const nextFlipped = patch.flipped ?? current.customBikeFlipped;
      const nextYawDeg = patch.yawDeg ?? current.customBikeYawDeg ?? 0;

      // When a GLB model or no legacy raw image is active, update 3D display options directly
      if (current.customGlbId || !current.customBikeRawDataUrl) {
        const next: AppSettings = {
          ...current,
          bikeHeroMode: current.customGlbId ? 'custom' : current.bikeHeroMode,
          customBikeStyle: nextStyle,
          customBikeSensitivity: nextSens,
          customBikeFlipped: nextFlipped,
          customBikeYawDeg: nextYawDeg,
        };
        commitSettingsState(next);
        await persistSettingsSafely(next);
        return;
      }

      const needSpecRefresh =
        patch.style !== undefined ||
        patch.sensitivity !== undefined ||
        !current.customBikeSpec;

      const [regenerated, spec] = await Promise.all([
        generateBikeHeroImage(current.customBikeRawDataUrl, {
          style: nextStyle,
          sensitivity: nextSens,
          flipped: nextFlipped,
        }),
        needSpecRefresh
          ? analyzeBikePhotoFor3D(current.customBikeRawDataUrl, {
              style: nextStyle,
              sensitivity: nextSens,
            })
          : Promise.resolve(current.customBikeSpec ?? null),
      ]);
      const next: AppSettings = {
        ...current,
        bikeHeroMode: 'custom',
        customBikeStyle: nextStyle,
        customBikeSensitivity: nextSens,
        customBikeFlipped: nextFlipped,
        customBikeYawDeg: nextYawDeg,
        customBikeImageDataUrl: regenerated,
        customBikeSpec: spec,
      };
      commitSettingsState(next);
      await persistSettingsSafely(next);
    },
    [commitSettingsState, persistSettingsSafely]
  );

  const setBikeHeroMode = useCallback(
    async (mode: BikeHeroMode) => {
      const next: AppSettings = { ...settingsRef.current, bikeHeroMode: mode };
      commitSettingsState(next);
      await persistSettingsSafely(next);
    },
    [commitSettingsState, persistSettingsSafely]
  );

  const resetCustomBike = useCallback(async () => {
    const next: AppSettings = {
      ...settingsRef.current,
      bikeHeroMode: '3d',
      customGlbId: null,
      customGlbFileName: null,
      customGlbSizeBytes: null,
      customBikeYawDeg: 0,
      customBikeFlipped: false,
      customBikeRawDataUrl: null,
      customBikeImageDataUrl: null,
      customBikeSpec: null,
    };
    commitSettingsState(next);
    await persistSettingsSafely(next);
    const defaultGlbId = await getSavedDefaultGlbId();
    await pruneOrphanGlbBuffers([defaultGlbId]);
    showNotice('info', tRef.current.toast.bikeReset);
  }, [commitSettingsState, persistSettingsSafely, showNotice]);

  const uploadCustomLogo = useCallback(
    async (file: File, removeWhiteOverride?: boolean) => {
      setIsProcessing(true);
      try {
        const current = settingsRef.current;
        const removeWhite = removeWhiteOverride ?? current.customLogoRemoveWhite;
        const logoDataUrl = await processUploadedLogo(file, removeWhite);
        const next: AppSettings = {
          ...current,
          customLogoDataUrl: logoDataUrl,
          customLogoRemoveWhite: removeWhite,
        };
        commitSettingsState(next);
        await persistSettingsSafely(next);
        showNotice('success', tRef.current.toast.logoUpdated);
      } catch (err) {
        console.error('Custom logo upload failed:', err);
        showNotice('error', tRef.current.toast.bikeGenerateFailed);
      } finally {
        setIsProcessing(false);
      }
    },
    [commitSettingsState, persistSettingsSafely, showNotice]
  );

  const toggleLogoRemoveWhite = useCallback(
    async (removeWhite: boolean) => {
      const next: AppSettings = {
        ...settingsRef.current,
        customLogoRemoveWhite: removeWhite,
      };
      commitSettingsState(next);
      await persistSettingsSafely(next);
    },
    [commitSettingsState, persistSettingsSafely]
  );

  const resetCustomLogo = useCallback(async () => {
    const next: AppSettings = {
      ...settingsRef.current,
      customLogoDataUrl: null,
    };
    commitSettingsState(next);
    await persistSettingsSafely(next);
    showNotice('info', tRef.current.toast.logoReset);
  }, [commitSettingsState, persistSettingsSafely, showNotice]);

  const updateCustomBikeModel = useCallback(
    async (rawModel: string) => {
      const trimmed = rawModel.trim() || 'AD300';
      const next: AppSettings = {
        ...settingsRef.current,
        customBikeModel: trimmed,
      };
      commitSettingsState(next);
      await persistSettingsSafely(next);
      showNotice('success', tRef.current.toast.modelUpdated(trimmed));
    },
    [commitSettingsState, persistSettingsSafely, showNotice]
  );

  const saveBikeAsDefault = useCallback(
    async (modelOverride?: string) => {
      if (accentSaveTimerRef.current !== null) {
        window.clearTimeout(accentSaveTimerRef.current);
        accentSaveTimerRef.current = null;
      }
      const current = settingsRef.current;
      const trimmedModel = (modelOverride ?? current.customBikeModel).trim() || 'AD300';
      const next: AppSettings = {
        ...current,
        customBikeModel: trimmedModel,
        customBikeDefaultSavedAt: new Date().toISOString(),
      };
      commitSettingsState(next);
      await saveDefaultBikeProfile(next);
      await pruneOrphanGlbBuffers([next.customGlbId]);
      showNotice('success', tRef.current.toast.bikeDefaultSaved);
    },
    [commitSettingsState, showNotice]
  );

  const selectedRide =
    rides.find((r) => r.id === settings.selectedRideId) ?? rides[0] ?? null;

  return {
    rides,
    selectedRide,
    settings,
    lang,
    t,
    dbStats,
    isLoading,
    isProcessing,
    notice,
    dismissNotice: () => setNotice(null),
    importLocalFiles,
    pickFileSmart,
    generateAndImportTestFit,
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
    markLogoGuideSeen,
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
  };
}
