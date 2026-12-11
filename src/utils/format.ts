import type { UploadStatus } from '@/src/types/ride';

export function formatDistanceKm(meters: number | null | undefined): string {
  if (meters === null || meters === undefined || Number.isNaN(meters)) return '—';
  return `${(meters / 1000).toFixed(2)} km`;
}

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || Number.isNaN(seconds)) return '—';
  const totalSec = Math.round(seconds);
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hours > 0) {
    return `${hours}h ${String(mins).padStart(2, '0')}m`;
  }
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}

export function formatSpeedKmh(mps: number | null | undefined): string {
  if (mps === null || mps === undefined || Number.isNaN(mps)) return '—';
  return `${(mps * 3.6).toFixed(1)} km/h`;
}

export function formatHeartRate(bpm: number | null | undefined): string {
  if (bpm === null || bpm === undefined || Number.isNaN(bpm)) return '—';
  return `${Math.round(bpm)} bpm`;
}

export function formatPower(watts: number | null | undefined): string {
  if (watts === null || watts === undefined || Number.isNaN(watts)) return '—';
  return `${Math.round(watts)} W`;
}

export function formatCadence(rpm: number | null | undefined): string {
  if (rpm === null || rpm === undefined || Number.isNaN(rpm)) return '—';
  return `${Math.round(rpm)} rpm`;
}

export function formatElevation(meters: number | null | undefined): string {
  if (meters === null || meters === undefined || Number.isNaN(meters)) return '—';
  return `${Math.round(meters)} m`;
}

export function formatDateTime(
  iso: string | null | undefined,
  lang: 'zh' | 'en' = 'zh'
): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(lang === 'zh' ? 'zh-CN' : 'en-US', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function formatTimeOnly(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function formatRideDisplayTitle(
  ride: { rideTime?: string | null; importedAt?: string | null; fileName: string },
  lang: 'zh' | 'en' = 'zh'
): string {
  const iso = ride.rideTime ?? ride.importedAt;
  if (!iso) return ride.fileName;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return ride.fileName;
  if (lang === 'zh') {
    return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 户外骑行`;
  }
  const datePart = d.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
  return `${datePart} Outdoor Ride`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function getStatusLabel(
  status: UploadStatus,
  lang: 'zh' | 'en' = 'zh'
): string {
  if (lang === 'en') {
    switch (status) {
      case 'imported':
        return 'Imported';
      case 'parsed':
        return 'Parsed';
      case 'waiting_web_upload':
        return 'Ready';
      case 'user_confirmed_upload':
        return 'Uploaded';
      case 'result_pending_confirmation':
        return 'Pending';
    }
  }
  switch (status) {
    case 'imported':
      return '已导入';
    case 'parsed':
      return '已解析';
    case 'waiting_web_upload':
      return '等待上传';
    case 'user_confirmed_upload':
      return '已确认';
    case 'result_pending_confirmation':
      return '待确认';
  }
}

export function getStatusTone(status: UploadStatus): string {
  switch (status) {
    case 'imported':
      return 'text-slate-600 dark:text-slate-400';
    case 'parsed':
      return 'text-sky-600 dark:text-sky-400';
    case 'waiting_web_upload':
      return 'text-[var(--accent)]';
    case 'user_confirmed_upload':
      return 'text-emerald-600 dark:text-emerald-400';
    case 'result_pending_confirmation':
      return 'text-amber-600 dark:text-amber-400';
  }
}

export function isUploadPending(status: UploadStatus): boolean {
  return status !== 'user_confirmed_upload';
}

export function formatDeviceName(
  _manufacturer?: string | null,
  _productNameOrLang?: string | null,
  _langArg?: 'zh' | 'en'
): string {
  return 'Magene C506SE';
}

export function formatSportName(
  sport: string | null | undefined,
  lang: 'zh' | 'en' = 'zh'
): string {
  if (!sport) return '';
  if (lang === 'en') return sport;
  const lower = sport.trim().toLowerCase();
  switch (lower) {
    case 'cycling':
      return '骑行';
    case 'running':
      return '跑步';
    case 'swimming':
      return '游泳';
    case 'walking':
      return '步行';
    case 'hiking':
      return '徒步';
    case 'generic':
      return '运动';
    default:
      if (/^sport\s+(\d+)$/i.test(lower)) {
        return sport.replace(/^sport\s+/i, '运动 #');
      }
      return sport;
  }
}

export const DEFAULT_CYCLING_START_DATE = '2026-10-11';

export function normalizeCyclingStartDate(value: string | null | undefined): string {
  if (!value) return DEFAULT_CYCLING_START_DATE;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return DEFAULT_CYCLING_START_DATE;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(year, month - 1, day);
  if (
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day
  ) {
    return DEFAULT_CYCLING_START_DATE;
  }
  return `${match[1]}-${match[2]}-${match[3]}`;
}

export function computeRidingDaysSince(startDateStr: string | null | undefined): number {
  const normalized = normalizeCyclingStartDate(startDateStr);
  const [y, m, d] = normalized.split('-').map(Number);
  const start = new Date(y, m - 1, d);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(0, Math.round((today.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)));
}

export const DEFAULT_USER_AGE = 23;

export function normalizeUserAge(value: number | null | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_USER_AGE;
  const rounded = Math.round(value);
  if (rounded < 10 || rounded > 100) return DEFAULT_USER_AGE;
  return rounded;
}

export function computeMaxHeartRateFromAge(age: number | null | undefined): number {
  const normalized = normalizeUserAge(age);
  return Math.max(120, Math.min(210, 220 - normalized));
}


