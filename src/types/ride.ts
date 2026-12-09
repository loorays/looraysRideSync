export type UploadStatus =
  | 'imported'
  | 'parsed'
  | 'waiting_web_upload'
  | 'user_confirmed_upload'
  | 'result_pending_confirmation';

export type ImportSource =
  | 'share_intent'
  | 'local_picker'
  | 'folder_scan'
  | 'sample_fit';

export interface GpsPoint {
  lat: number;
  lng: number;
  altitude: number | null;
  heartRate: number | null;
  power: number | null;
  cadence: number | null;
  speed: number | null;
  temperature: number | null;
  timestamp: number | null;
  distance: number | null;
}

export interface FitLap {
  lapIndex: number;
  startTime: string | null;
  distanceMeters: number | null;
  movingTimeSeconds: number | null;
  avgSpeedMps: number | null;
  maxSpeedMps: number | null;
  avgHeartRate: number | null;
  maxHeartRate: number | null;
  avgPower: number | null;
  avgCadence: number | null;
  totalAscentMeters: number | null;
}

export interface ParsedFitData {
  rideTime: string | null;
  distanceMeters: number | null;
  movingTimeSeconds: number | null;
  elapsedTimeSeconds: number | null;
  avgSpeedMps: number | null;
  maxSpeedMps: number | null;
  avgHeartRate: number | null;
  maxHeartRate: number | null;
  avgPower: number | null;
  maxPower: number | null;
  normalizedPower: number | null;
  avgCadence: number | null;
  maxCadence: number | null;
  totalAscentMeters: number | null;
  totalDescentMeters: number | null;
  minAltitudeMeters: number | null;
  maxAltitudeMeters: number | null;
  totalCalories: number | null;
  avgTemperatureC: number | null;
  manufacturer: string | null;
  productName: string | null;
  sport: string | null;
  laps: FitLap[];
  gpsTrack: GpsPoint[];
  recordCount: number;
}

export interface RideRecord {
  id: string;
  fileName: string;
  fileUri: string;
  fileSize: number;
  sha256: string;
  rideTime: string | null;
  distanceMeters: number | null;
  movingTimeSeconds: number | null;
  importedAt: string;
  status: UploadStatus;
  parsedData: ParsedFitData | null;
  source: ImportSource;
}

export type ThemeMode = 'light' | 'dark' | 'system';

export type BikeHeroMode = '3d' | 'custom';
export type BikeHeroStyle = 'cutout' | 'studio' | 'original';

export interface CustomBike3DSpec {
  frameColor: string;
  forkColor: string;
  rimColor: string;
  tireWallColor: string | null;
  saddleColor: string;
  barTapeColor: string;
  rimDepth: 'shallow' | 'mid' | 'deep';
  tubeScale: number;
  glossFinish: boolean;
  silverDrivetrain: boolean;
  autoDetectedAt?: string;
}

export interface AppSettings {
  theme: ThemeMode;
  language: 'zh' | 'en';
  appName: string;
  showChineseName?: boolean;
  cyclingStartDate?: string | null;
  hasSeenLogoGuide?: boolean;
  age?: number | null;
  ftpWatts?: number | null;
  maxHeartRateBpm?: number | null;
  accentColor: string | null;
  authorizedFolderLabel: string | null;
  authorizedFolderUri: string | null;
  autoScanOnLaunch: boolean;
  lastScanAt: string | null;
  selectedRideId: string | null;
  bikeHeroMode: BikeHeroMode;
  customBikeRawDataUrl: string | null;
  customBikeImageDataUrl: string | null;
  customBikeSpec?: CustomBike3DSpec | null;
  customGlbId?: string | null;
  customGlbFileName?: string | null;
  customGlbSizeBytes?: number | null;
  customBikeYawDeg?: number;
  customBikeStyle: BikeHeroStyle;
  customBikeSensitivity: number;
  customBikeFlipped: boolean;
  customLogoDataUrl: string | null;
  customLogoRemoveWhite: boolean;
  customBikeModel: string;
  customBikeDefaultSavedAt?: string | null;
}

export type AppTab = 'dashboard' | 'activities' | 'bike' | 'upload' | 'settings';
