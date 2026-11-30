import { useCallback, useEffect, useRef, useState } from 'react';
import {
  clearAllRideIndexRecords,
  deleteRideIndexRecord,
  findRideBySha256,
  getSqliteStats,
  insertRideRecord,
  listAllRides,
  loadAppSettings,
  saveAppSettings,
  updateRideStatus,
} from '@/src/database/sqliteDb';
import { translations, type Language } from '@/src/i18n/translations';
import { isValidFitHeader, parseFitBuffer } from '@/src/services/fit/fitParser';
import { buildValidTestFitBinary } from '@/src/services/fit/sampleFitGenerator';
import { saveRawFitToPrivateVault } from '@/src/services/storage/fitFileStore';
import {
  base64ToArrayBuffer,
  isNativeAndroid,
  RideSyncNative,
  type NativeFitPayload,
  type StravaWebUploadResult,
} from '@/src/services/sync/rideSyncBridge';
import type {
  AppSettings,
  ImportSource,
  ParsedFitData,
  RideRecord,
  ThemeMode,
  UploadStatus,
} from '@/src/types/ride';
import { computeSha256Hex } from '@/src/utils/hash';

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
    authorizedFolderLabel: null,
    authorizedFolderUri: null,
    autoScanOnLaunch: true,
    lastScanAt: null,
    selectedRideId: null,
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

  const lang: Language = settings.language ?? 'zh';
  const t = translations[lang];

  const showNotice = useCallback((type: ToastNotice['type'], text: string) => {
    setNotice({ id: Date.now(), type, text });
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  // Apply theme & document lang
  useEffect(() => {
    const root = document.documentElement;
    root.lang = lang === 'zh' ? 'zh-CN' : 'en';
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
  }, [settings.theme, lang]);

  const refreshData = useCallback(async () => {
    const [loadedRides, loadedSettings, stats] = await Promise.all([
      listAllRides(),
      loadAppSettings(),
      getSqliteStats(),
    ]);
    setRides(loadedRides);
    setSettings(loadedSettings);
    setDbStats(stats);
  }, []);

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
        throw new Error(t.toast.invalidFitFile(fileName));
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
    [t]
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
            const current = await loadAppSettings();
            const curT = translations[current.language ?? 'zh'];
            if (res.added) {
              const nextSettings = { ...current, selectedRideId: res.ride.id };
              await saveAppSettings(nextSettings);
              setSettings(nextSettings);
              showNotice('success', curT.toast.receivedShare(res.ride.fileName));
            } else if (res.duplicate) {
              showNotice('info', curT.toast.duplicateFound);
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
  }, [ingestNativePayload, refreshData, showNotice]);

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
          const next = { ...settings, selectedRideId: latestRideId };
          await saveAppSettings(next);
          setSettings(next);
        }
        await refreshData();

        if (addedCount === 1 && dupCount === 0) {
          showNotice('success', t.toast.importedOne(lastAddedName));
        } else if (addedCount > 1 && dupCount === 0) {
          showNotice('success', t.toast.importedMany(addedCount));
        } else if (addedCount > 0 && dupCount > 0) {
          showNotice('info', t.toast.importedMixed(addedCount, dupCount));
        } else {
          showNotice('warning', t.toast.allDuplicate);
        }
      } catch (err) {
        showNotice('error', err instanceof Error ? err.message : t.toast.importFailed);
      } finally {
        setIsProcessing(false);
      }
    },
    [ingestFitBuffer, refreshData, settings, showNotice, t]
  );

  const pickFileSmart = useCallback(
    async (fallbackInputEl: HTMLInputElement | null) => {
      if (isNativeAndroid()) {
        setIsProcessing(true);
        try {
          const res = await RideSyncNative.pickAndCopyFitFile();
          if (!res.cancelled && res.file) {
            const ingest = await ingestNativePayload(res.file);
            const next = { ...settings, selectedRideId: ingest.ride.id };
            await saveAppSettings(next);
            setSettings(next);
            await refreshData();
            showNotice(
              ingest.duplicate ? 'info' : 'success',
              ingest.duplicate
                ? t.toast.duplicateNamed(ingest.ride.fileName)
                : t.toast.importedOne(ingest.ride.fileName)
            );
          }
        } catch (err) {
          showNotice('error', err instanceof Error ? err.message : t.toast.nativePickFailed);
        } finally {
          setIsProcessing(false);
        }
      } else {
        fallbackInputEl?.click();
      }
    },
    [ingestNativePayload, refreshData, settings, showNotice, t]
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
      const next = { ...settings, selectedRideId: res.ride.id };
      await saveAppSettings(next);
      setSettings(next);
      await refreshData();
      showNotice('success', t.toast.generatedTest(fileName));
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : t.toast.generateFailed);
    } finally {
      setIsProcessing(false);
    }
  }, [ingestFitBuffer, refreshData, settings, showNotice, t]);

  const authorizeFolder = useCallback(async () => {
    setIsProcessing(true);
    try {
      if (isNativeAndroid()) {
        const res = await RideSyncNative.authorizeAndScanFolder();
        if (res.cancelled || !res.result) return;
        let added = 0;
        let newestId = settings.selectedRideId;
        for (const f of res.result.files) {
          const ing = await ingestNativePayload(f);
          if (ing.added) {
            added += 1;
            newestId = ing.ride.id;
          }
        }
        const next: AppSettings = {
          ...settings,
          authorizedFolderLabel: res.result.folderLabel,
          authorizedFolderUri: res.result.folderUri,
          lastScanAt: new Date().toISOString(),
          selectedRideId: newestId,
        };
        await saveAppSettings(next);
        setSettings(next);
        await refreshData();
        showNotice('success', t.toast.folderNativeScanned(res.result.folderLabel, added));
      } else {
        const picker = (
          window as unknown as { showDirectoryPicker?: () => Promise<DirectoryHandleLike> }
        ).showDirectoryPicker;
        if (!picker) {
          showNotice('warning', t.toast.folderUnsupported);
          return;
        }
        const dirHandle = await picker();
        webDirHandleRef.current = dirHandle;
        let added = 0;
        let newestId = settings.selectedRideId;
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
          ...settings,
          authorizedFolderLabel: dirHandle.name,
          authorizedFolderUri: `web-fs://${dirHandle.name}`,
          lastScanAt: new Date().toISOString(),
          selectedRideId: newestId,
        };
        await saveAppSettings(next);
        setSettings(next);
        await refreshData();
        showNotice('success', t.toast.folderScanned(dirHandle.name, fitFiles.length, added));
      }
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        showNotice('error', err instanceof Error ? err.message : t.toast.scanFailed);
      }
    } finally {
      setIsProcessing(false);
    }
  }, [ingestFitBuffer, ingestNativePayload, refreshData, settings, showNotice, t]);

  const scanFolderNow = useCallback(async () => {
    setIsProcessing(true);
    try {
      if (isNativeAndroid() && settings.authorizedFolderUri) {
        const res = await RideSyncNative.scanAuthorizedFolder({
          folderUri: settings.authorizedFolderUri,
        });
        let added = 0;
        let newestId = settings.selectedRideId;
        for (const f of res.files) {
          const ing = await ingestNativePayload(f);
          if (ing.added) {
            added += 1;
            newestId = ing.ride.id;
          }
        }
        const next: AppSettings = {
          ...settings,
          lastScanAt: new Date().toISOString(),
          selectedRideId: newestId,
        };
        await saveAppSettings(next);
        setSettings(next);
        await refreshData();
        showNotice('info', t.toast.scanAdded(added));
      } else if (webDirHandleRef.current) {
        let added = 0;
        let newestId = settings.selectedRideId;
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
          ...settings,
          lastScanAt: new Date().toISOString(),
          selectedRideId: newestId,
        };
        await saveAppSettings(next);
        setSettings(next);
        await refreshData();
        showNotice('info', t.toast.scanAdded(added));
      } else {
        await authorizeFolder();
      }
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : t.toast.scanFailed);
    } finally {
      setIsProcessing(false);
    }
  }, [authorizeFolder, ingestFitBuffer, ingestNativePayload, refreshData, settings, showNotice, t]);

  const selectRideForUpload = useCallback(
    async (rideId: string | null) => {
      const next = { ...settings, selectedRideId: rideId };
      await saveAppSettings(next);
      setSettings(next);
      if (rideId) {
        const target = rides.find((r) => r.id === rideId);
        if (target && (target.status === 'imported' || target.status === 'parsed')) {
          await updateRideStatus(rideId, 'waiting_web_upload');
          await refreshData();
        }
      }
    },
    [refreshData, rides, settings]
  );

  const setRideUploadStatus = useCallback(
    async (rideId: string, status: UploadStatus) => {
      await updateRideStatus(rideId, status);
      await refreshData();
    },
    [refreshData]
  );

  const launchNativeStravaWebView = useCallback(
    async (ride: RideRecord): Promise<StravaWebUploadResult> => {
      await updateRideStatus(ride.id, 'waiting_web_upload');
      await refreshData();

      if (!isNativeAndroid()) {
        return {
          outcome: 'incompatible',
          message: t.toast.webBrowserUploadNotice,
        };
      }

      const result = await RideSyncNative.openStravaUpload({
        fileUri: ride.fileUri,
        fileName: ride.fileName,
        mimeType: 'application/octet-stream',
      });

      if (result.outcome === 'user_confirmed_upload') {
        await updateRideStatus(ride.id, 'user_confirmed_upload');
        await refreshData();
        showNotice('success', t.toast.confirmedUpload);
      } else if (result.outcome === 'result_pending_confirmation') {
        await updateRideStatus(ride.id, 'result_pending_confirmation');
        await refreshData();
        showNotice('info', t.toast.markedPending);
      } else if (result.outcome === 'incompatible') {
        showNotice('warning', result.message ?? t.toast.webViewIncompatible);
      }
      return result;
    },
    [refreshData, showNotice, t]
  );

  const deleteLocalIndexOnly = useCallback(
    async (rideId: string) => {
      await deleteRideIndexRecord(rideId);
      if (settings.selectedRideId === rideId) {
        const next = { ...settings, selectedRideId: null };
        await saveAppSettings(next);
        setSettings(next);
      }
      await refreshData();
      showNotice('info', t.toast.deletedIndex);
    },
    [refreshData, settings, showNotice, t]
  );

  const clearAllLocalIndex = useCallback(async () => {
    await clearAllRideIndexRecords();
    const next = { ...settings, selectedRideId: null };
    await saveAppSettings(next);
    setSettings(next);
    await refreshData();
    showNotice('info', t.toast.clearedIndex);
  }, [refreshData, settings, showNotice, t]);

  const updateTheme = useCallback(
    async (theme: ThemeMode) => {
      const next = { ...settings, theme };
      await saveAppSettings(next);
      setSettings(next);
    },
    [settings]
  );

  const updateLanguage = useCallback(
    async (language: Language) => {
      const next = { ...settings, language };
      await saveAppSettings(next);
      setSettings(next);
    },
    [settings]
  );

  const toggleAutoScan = useCallback(
    async (autoScanOnLaunch: boolean) => {
      const next = { ...settings, autoScanOnLaunch };
      await saveAppSettings(next);
      setSettings(next);
    },
    [settings]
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
  };
}
