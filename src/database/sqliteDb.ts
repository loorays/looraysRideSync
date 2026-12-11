import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import type { AppSettings, ParsedFitData, RideRecord, UploadStatus } from '@/src/types/ride';
import { DEFAULT_USER_AGE, normalizeUserAge } from '@/src/utils/format';

const IDB_NAME = 'ridesync_sqlite_store';
const IDB_STORE = 'sqlite_blobs';
const IDB_KEY = 'main_db_v1';

let sqlPromise: Promise<SqlJsStatic> | null = null;
let dbInstance: Database | null = null;
let initPromise: Promise<Database> | null = null;
let idbPromise: Promise<IDBDatabase> | null = null;
let flushChain: Promise<void> = Promise.resolve();
let cachedDbBytes: number | null = null;

function openIdb(): Promise<IDBDatabase> {
  if (idbPromise) return idbPromise;
  idbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => {
      const idb = req.result;
      idb.onversionchange = () => {
        idb.close();
        idbPromise = null;
      };
      idb.onclose = () => {
        idbPromise = null;
      };
      resolve(idb);
    };
    req.onerror = () => {
      idbPromise = null;
      reject(req.error);
    };
    req.onblocked = () => {
      idbPromise = null;
    };
  });
  return idbPromise;
}

async function loadSavedDbBytes(): Promise<Uint8Array | null> {
  try {
    const idb = await openIdb();
    return await new Promise((resolve, reject) => {
      const tx = idb.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(IDB_KEY);
      req.onsuccess = () => {
        const res = req.result;
        resolve(res instanceof Uint8Array ? res : null);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function persistDbBytes(bytes: Uint8Array): Promise<void> {
  try {
    const idb = await openIdb();
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      const req = store.put(bytes, IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? req.error);
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB write aborted'));
    });
  } catch (err) {
    console.warn('Failed to persist SQLite snapshot to IndexedDB:', err);
  }
}

function createSchema(db: Database): void {
  db.run(`
    CREATE TABLE IF NOT EXISTS rides (
      id TEXT PRIMARY KEY,
      file_name TEXT NOT NULL,
      file_uri TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      sha256 TEXT NOT NULL UNIQUE,
      ride_time TEXT,
      distance_meters REAL,
      moving_time_seconds REAL,
      imported_at TEXT NOT NULL,
      status TEXT NOT NULL,
      parsed_data_json TEXT,
      source TEXT NOT NULL
    );
  `);

  db.run(`
    CREATE INDEX IF NOT EXISTS idx_rides_imported_at ON rides(imported_at DESC);
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);
}

function isValidWasmBytes(buf: ArrayBuffer): boolean {
  if (buf.byteLength < 8) return false;
  const header = new Uint8Array(buf, 0, 4);
  return header[0] === 0x00 && header[1] === 0x61 && header[2] === 0x73 && header[3] === 0x6d;
}

async function fetchValidWasmBinary(candidates: string[]): Promise<ArrayBuffer | null> {
  for (const url of candidates) {
    if (!url) continue;
    try {
      const res = await fetch(url, { credentials: 'same-origin' });
      if (!res.ok) continue;
      const buf = await res.arrayBuffer();
      if (isValidWasmBytes(buf)) {
        return buf;
      }
    } catch {
      // Try next candidate URL
    }
  }
  return null;
}

export async function getSqliteDb(): Promise<Database> {
  if (dbInstance) return dbInstance;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      if (!sqlPromise) {
        const wasmBinary = await fetchValidWasmBinary([
          '/sql-wasm.wasm',
          './sql-wasm.wasm',
          wasmUrl,
        ]);
        if (wasmBinary) {
          sqlPromise = initSqlJs({ wasmBinary });
        } else {
          const inlineMod = await import('sql.js/dist/sql-wasm-inline.js');
          const initInline = (inlineMod.default ?? inlineMod) as typeof initSqlJs;
          sqlPromise = initInline();
        }
      }
      const SQL = await sqlPromise;
      const saved = await loadSavedDbBytes();
      const db = saved ? new SQL.Database(saved) : new SQL.Database();
      createSchema(db);
      cachedDbBytes = saved ? saved.byteLength : db.export().byteLength;
      dbInstance = db;
      return db;
    } catch (err) {
      initPromise = null;
      sqlPromise = null;
      throw err;
    }
  })();

  return initPromise;
}

function flushDb(db: Database): Promise<void> {
  flushChain = flushChain
    .catch(() => undefined)
    .then(async () => {
      const bytes = db.export();
      cachedDbBytes = bytes.byteLength;
      await persistDbBytes(bytes);
    });
  return flushChain;
}

export async function findRideBySha256(sha256: string): Promise<RideRecord | null> {
  const db = await getSqliteDb();
  const stmt = db.prepare('SELECT * FROM rides WHERE sha256 = ? LIMIT 1');
  stmt.bind([sha256]);
  if (!stmt.step()) {
    stmt.free();
    return null;
  }
  const row = stmt.getAsObject();
  stmt.free();
  return mapRowToRide(row);
}

export async function listAllRides(): Promise<RideRecord[]> {
  const db = await getSqliteDb();
  const res = db.exec(
    'SELECT * FROM rides ORDER BY COALESCE(ride_time, imported_at) DESC, imported_at DESC'
  );
  if (res.length === 0) return [];
  const { columns, values } = res[0];
  return values.map((vals) => {
    const obj: Record<string, unknown> = {};
    columns.forEach((col, i) => {
      obj[col] = vals[i];
    });
    return mapRowToRide(obj);
  });
}

export async function insertRideRecord(ride: RideRecord): Promise<void> {
  const db = await getSqliteDb();
  db.run(
    `INSERT INTO rides (
      id, file_name, file_uri, file_size, sha256,
      ride_time, distance_meters, moving_time_seconds,
      imported_at, status, parsed_data_json, source
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      ride.id,
      ride.fileName,
      ride.fileUri,
      ride.fileSize,
      ride.sha256,
      ride.rideTime,
      ride.distanceMeters,
      ride.movingTimeSeconds,
      ride.importedAt,
      ride.status,
      ride.parsedData ? JSON.stringify(ride.parsedData) : null,
      ride.source,
    ]
  );
  await flushDb(db);
}

export async function updateRideStatus(id: string, status: UploadStatus): Promise<void> {
  const db = await getSqliteDb();
  db.run('UPDATE rides SET status = ? WHERE id = ?', [status, id]);
  await flushDb(db);
}

export async function updateRideParsedData(
  id: string,
  parsedData: ParsedFitData,
  status: UploadStatus
): Promise<void> {
  const db = await getSqliteDb();
  db.run(
    `UPDATE rides
     SET ride_time = ?, distance_meters = ?, moving_time_seconds = ?, status = ?, parsed_data_json = ?
     WHERE id = ?`,
    [
      parsedData.rideTime,
      parsedData.distanceMeters,
      parsedData.movingTimeSeconds,
      status,
      JSON.stringify(parsedData),
      id,
    ]
  );
  await flushDb(db);
}

// Deletes only the SQLite local index entry. Never deletes user's original external FIT files.
export async function deleteRideIndexRecord(id: string): Promise<void> {
  const db = await getSqliteDb();
  db.run('DELETE FROM rides WHERE id = ?', [id]);
  await flushDb(db);
}

export async function clearAllRideIndexRecords(): Promise<void> {
  const db = await getSqliteDb();
  db.run('DELETE FROM rides');
  await flushDb(db);
}

const DEFAULT_BIKE_SQLITE_KEY = 'default_bike_profile_v1';
const DEFAULT_BIKE_LS_KEY = 'ridesync_default_bike_v1';

interface DefaultBikeProfile {
  bikeHeroMode: AppSettings['bikeHeroMode'];
  customBikeRawDataUrl: string | null;
  customBikeImageDataUrl: string | null;
  customBikeSpec?: AppSettings['customBikeSpec'];
  customGlbId?: string | null;
  customGlbFileName?: string | null;
  customGlbSizeBytes?: number | null;
  customBikeYawDeg?: number;
  customBikeStyle: AppSettings['customBikeStyle'];
  customBikeSensitivity: number;
  customBikeFlipped: boolean;
  customLogoDataUrl: string | null;
  customLogoRemoveWhite: boolean;
  customBikeModel: string;
  savedAt: string;
}

function readLocalDefaultBikeProfile(): DefaultBikeProfile | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(DEFAULT_BIKE_LS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DefaultBikeProfile>;
    if (!parsed || typeof parsed !== 'object' || !parsed.savedAt) return null;
    return {
      bikeHeroMode: parsed.bikeHeroMode === 'custom' ? 'custom' : '3d',
      customBikeRawDataUrl: parsed.customBikeRawDataUrl ?? null,
      customBikeImageDataUrl: parsed.customBikeImageDataUrl ?? null,
      customBikeSpec: parsed.customBikeSpec ?? null,
      customGlbId: parsed.customGlbId ?? null,
      customGlbFileName: parsed.customGlbFileName ?? null,
      customGlbSizeBytes:
        typeof parsed.customGlbSizeBytes === 'number' ? parsed.customGlbSizeBytes : null,
      customBikeYawDeg:
        typeof parsed.customBikeYawDeg === 'number' ? parsed.customBikeYawDeg : 0,
      customBikeStyle: parsed.customBikeStyle ?? 'cutout',
      customBikeSensitivity:
        typeof parsed.customBikeSensitivity === 'number' ? parsed.customBikeSensitivity : 34,
      customBikeFlipped: Boolean(parsed.customBikeFlipped),
      customLogoDataUrl: parsed.customLogoDataUrl ?? null,
      customLogoRemoveWhite: parsed.customLogoRemoveWhite ?? true,
      customBikeModel: parsed.customBikeModel?.trim() || 'AD300',
      savedAt: parsed.savedAt,
    };
  } catch {
    return null;
  }
}

function writeLocalDefaultBikeProfile(profile: DefaultBikeProfile): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(DEFAULT_BIKE_LS_KEY, JSON.stringify(profile));
  } catch {
    // Ignore localStorage quota limits; SQLite + IndexedDB holds full snapshot
  }
}

function readSqliteDefaultBikeProfile(db: Database): DefaultBikeProfile | null {
  try {
    const res = db.exec(
      `SELECT value FROM app_settings WHERE key = '${DEFAULT_BIKE_SQLITE_KEY}' LIMIT 1`
    );
    if (res.length === 0 || res[0].values.length === 0) return null;
    const parsed = JSON.parse(String(res[0].values[0][0])) as Partial<DefaultBikeProfile>;
    if (!parsed || typeof parsed !== 'object' || !parsed.savedAt) return null;
    return {
      bikeHeroMode: parsed.bikeHeroMode === 'custom' ? 'custom' : '3d',
      customBikeRawDataUrl: parsed.customBikeRawDataUrl ?? null,
      customBikeImageDataUrl: parsed.customBikeImageDataUrl ?? null,
      customBikeSpec: parsed.customBikeSpec ?? null,
      customGlbId: parsed.customGlbId ?? null,
      customGlbFileName: parsed.customGlbFileName ?? null,
      customGlbSizeBytes:
        typeof parsed.customGlbSizeBytes === 'number' ? parsed.customGlbSizeBytes : null,
      customBikeYawDeg:
        typeof parsed.customBikeYawDeg === 'number' ? parsed.customBikeYawDeg : 0,
      customBikeStyle: parsed.customBikeStyle ?? 'cutout',
      customBikeSensitivity:
        typeof parsed.customBikeSensitivity === 'number' ? parsed.customBikeSensitivity : 34,
      customBikeFlipped: Boolean(parsed.customBikeFlipped),
      customLogoDataUrl: parsed.customLogoDataUrl ?? null,
      customLogoRemoveWhite: parsed.customLogoRemoveWhite ?? true,
      customBikeModel: parsed.customBikeModel?.trim() || 'AD300',
      savedAt: parsed.savedAt,
    };
  } catch {
    return null;
  }
}

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'light',
  language: 'zh',
  appName: 'looraysRideSync',
  showChineseName: true,
  cyclingStartDate: '2026-10-11',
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
  customGlbId: null,
  customGlbFileName: null,
  customGlbSizeBytes: null,
  customBikeYawDeg: 0,
  customBikeStyle: 'cutout',
  customBikeSensitivity: 34,
  customBikeFlipped: false,
  customLogoDataUrl: null,
  customLogoRemoveWhite: true,
  customBikeModel: 'AD300',
  customBikeDefaultSavedAt: null,
};

export async function loadAppSettings(): Promise<AppSettings> {
  const db = await getSqliteDb();
  const res = db.exec("SELECT value FROM app_settings WHERE key = 'settings' LIMIT 1");
  const savedDefaultProfile =
    readSqliteDefaultBikeProfile(db) ?? readLocalDefaultBikeProfile();

  if (res.length === 0 || res[0].values.length === 0) {
    if (!savedDefaultProfile) return DEFAULT_SETTINGS;
    const restored: AppSettings = {
      ...DEFAULT_SETTINGS,
      ...savedDefaultProfile,
      customBikeDefaultSavedAt: savedDefaultProfile.savedAt,
    };
    db.run(
      `INSERT INTO app_settings (key, value) VALUES ('settings', ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      [JSON.stringify(restored)]
    );
    await flushDb(db);
    return restored;
  }

  try {
    const parsed = JSON.parse(String(res[0].values[0][0])) as Partial<AppSettings>;
    let merged: AppSettings = {
      ...DEFAULT_SETTINGS,
      ...parsed,
      age: normalizeUserAge(parsed.age),
    };

    // Restore saved startup default profile automatically if current settings lost it
    if (
      savedDefaultProfile &&
      !parsed.customBikeDefaultSavedAt &&
      !parsed.customGlbId &&
      !parsed.customBikeImageDataUrl &&
      !parsed.customLogoDataUrl
    ) {
      merged = {
        ...merged,
        ...savedDefaultProfile,
        customBikeDefaultSavedAt: savedDefaultProfile.savedAt,
      };
    }

    // Ensure one-time migration to the new Light-first UI default while preserving subsequent user choices
    const migRes = db.exec(
      "SELECT value FROM app_settings WHERE key = 'theme_light_default_v1' LIMIT 1"
    );
    const alreadyMigrated = migRes.length > 0 && migRes[0].values.length > 0;
    if (!alreadyMigrated) {
      merged.theme = 'light';
      db.run(
        "INSERT OR REPLACE INTO app_settings (key, value) VALUES ('theme_light_default_v1', '1')"
      );
      db.run(
        `INSERT INTO app_settings (key, value) VALUES ('settings', ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
        [JSON.stringify(merged)]
      );
      await flushDb(db);
    }

    return merged;
  } catch {
    if (savedDefaultProfile) {
      return {
        ...DEFAULT_SETTINGS,
        ...savedDefaultProfile,
        customBikeDefaultSavedAt: savedDefaultProfile.savedAt,
      };
    }
    return DEFAULT_SETTINGS;
  }
}

export async function saveAppSettings(settings: AppSettings): Promise<void> {
  const db = await getSqliteDb();
  db.run(
    `INSERT INTO app_settings (key, value) VALUES ('settings', ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    [JSON.stringify(settings)]
  );
  await flushDb(db);
}

export async function getSavedDefaultGlbId(): Promise<string | null> {
  try {
    const db = await getSqliteDb();
    const prof = readSqliteDefaultBikeProfile(db) ?? readLocalDefaultBikeProfile();
    return prof?.customGlbId ?? null;
  } catch {
    return null;
  }
}

export async function saveDefaultBikeProfile(settings: AppSettings): Promise<void> {
  const db = await getSqliteDb();
  const savedAt = settings.customBikeDefaultSavedAt || new Date().toISOString();
  const profile: DefaultBikeProfile = {
    bikeHeroMode: settings.bikeHeroMode,
    customBikeRawDataUrl: settings.customBikeRawDataUrl,
    customBikeImageDataUrl: settings.customBikeImageDataUrl,
    customBikeSpec: settings.customBikeSpec ?? null,
    customGlbId: settings.customGlbId ?? null,
    customGlbFileName: settings.customGlbFileName ?? null,
    customGlbSizeBytes: settings.customGlbSizeBytes ?? null,
    customBikeYawDeg: settings.customBikeYawDeg ?? 0,
    customBikeStyle: settings.customBikeStyle,
    customBikeSensitivity: settings.customBikeSensitivity,
    customBikeFlipped: settings.customBikeFlipped,
    customLogoDataUrl: settings.customLogoDataUrl,
    customLogoRemoveWhite: settings.customLogoRemoveWhite,
    customBikeModel: settings.customBikeModel.trim() || 'AD300',
    savedAt,
  };
  const nextSettings: AppSettings = {
    ...settings,
    customBikeDefaultSavedAt: savedAt,
  };

  db.run(
    `INSERT INTO app_settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    [DEFAULT_BIKE_SQLITE_KEY, JSON.stringify(profile)]
  );
  db.run(
    `INSERT INTO app_settings (key, value) VALUES ('settings', ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    [JSON.stringify(nextSettings)]
  );
  await flushDb(db);
  writeLocalDefaultBikeProfile(profile);
}

export async function getSqliteStats(): Promise<{ recordCount: number; dbBytes: number }> {
  const db = await getSqliteDb();
  const res = db.exec('SELECT COUNT(*) FROM rides');
  const count = res.length > 0 ? Number(res[0].values[0][0]) : 0;
  const bytes = cachedDbBytes ?? db.export().byteLength;
  cachedDbBytes = bytes;
  return { recordCount: count, dbBytes: bytes };
}

function mapRowToRide(row: Record<string, unknown>): RideRecord {
  let parsedData: ParsedFitData | null = null;
  if (typeof row.parsed_data_json === 'string' && row.parsed_data_json.length > 0) {
    try {
      parsedData = JSON.parse(row.parsed_data_json) as ParsedFitData;
    } catch {
      parsedData = null;
    }
  }

  return {
    id: String(row.id),
    fileName: String(row.file_name),
    fileUri: String(row.file_uri),
    fileSize: Number(row.file_size),
    sha256: String(row.sha256),
    rideTime: row.ride_time ? String(row.ride_time) : null,
    distanceMeters:
      row.distance_meters !== null && row.distance_meters !== undefined
        ? Number(row.distance_meters)
        : null,
    movingTimeSeconds:
      row.moving_time_seconds !== null && row.moving_time_seconds !== undefined
        ? Number(row.moving_time_seconds)
        : null,
    importedAt: String(row.imported_at),
    status: String(row.status) as UploadStatus,
    parsedData,
    source: String(row.source) as RideRecord['source'],
  };
}
