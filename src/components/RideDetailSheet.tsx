import { Check, ChevronDown, ChevronUp, Download, Share2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { AppIcon } from '@/src/components/AppIcon';
import { InteractiveGpsMap } from '@/src/components/InteractiveGpsMap';
import { RideTelemetryCharts } from '@/src/components/RideTelemetryCharts';
import type { Language, Translations } from '@/src/i18n/translations';
import { triggerRawFitDownload } from '@/src/services/storage/fitFileStore';
import type { GpsPoint, RideRecord } from '@/src/types/ride';
import {
  formatCadence,
  formatDeviceName,
  formatDistanceKm,
  formatDuration,
  formatElevation,
  formatHeartRate,
  formatPower,
  formatRideDisplayTitle,
  formatSpeedKmh,
  formatTimeOnly,
} from '@/src/utils/format';
import { useRideLocation } from '@/src/utils/geocode';
import { savePosterImage, sharePosterImage } from '@/src/utils/posterExport';

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function extractPosterGpsPoints(raw: GpsPoint[]): GpsPoint[] {
  return raw.filter(
    (pt) =>
      Number.isFinite(pt.lat) &&
      Number.isFinite(pt.lng) &&
      (Math.abs(pt.lat) > 0.0001 || Math.abs(pt.lng) > 0.0001)
  );
}

type PosterStyle = 'editorial_ios' | 'stats_top';

const POSTER_STYLE_STORAGE_KEY = 'ridesync_poster_style_v2';

type PosterMetricKey =
  | 'dist'
  | 'time'
  | 'speed'
  | 'ascent'
  | 'cal'
  | 'hr'
  | 'maxspd'
  | 'cadence'
  | 'temp'
  | 'descent'
  | 'elapsed'
  | 'maxhr'
  | 'power'
  | 'maxpwr'
  | 'np';

const DEFAULT_POSTER_METRIC_KEYS: PosterMetricKey[] = ['dist', 'time', 'speed'];

const POSTER_METRICS_STORAGE_KEY = 'ridesync_poster_metrics_v2';

interface TelemetryCell {
  key: PosterMetricKey;
  label: string;
  valueText: string;
  isEmpty: boolean;
}

function formatPosterAthleticDuration(secVal: number | null | undefined): {
  valueText: string;
  isEmpty: boolean;
} {
  if (secVal === null || secVal === undefined || Number.isNaN(secVal)) {
    return { valueText: '—', isEmpty: true };
  }
  const totalSec = Math.max(0, Math.round(secVal));
  if (totalSec >= 3600) {
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    return { valueText: `${h}h ${m}m`, isEmpty: false };
  }
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return { valueText: `${m}m ${s}s`, isEmpty: false };
}

function formatPosterMetricValue(formatted: string): {
  valueText: string;
  isEmpty: boolean;
} {
  if (!formatted || formatted === '—') return { valueText: '—', isEmpty: true };
  return { valueText: formatted, isEmpty: false };
}

function buildPosterMetricCatalog(ride: RideRecord, lang: Language): TelemetryCell[] {
  const p = ride.parsedData;
  const calText =
    p?.totalCalories !== null && p?.totalCalories !== undefined
      ? `${Math.round(p.totalCalories)} kcal`
      : '—';
  const tempText =
    p?.avgTemperatureC !== null && p?.avgTemperatureC !== undefined && Number.isFinite(p.avgTemperatureC)
      ? `${p.avgTemperatureC.toFixed(1)} °C`
      : '—';

  return [
    {
      key: 'dist',
      label: lang === 'zh' ? '距离' : 'Distance',
      ...formatPosterMetricValue(formatDistanceKm(ride.distanceMeters)),
    },
    {
      key: 'time',
      label: lang === 'zh' ? '时间' : 'Time',
      ...formatPosterAthleticDuration(ride.movingTimeSeconds),
    },
    {
      key: 'speed',
      label: lang === 'zh' ? '均速' : 'Avg Speed',
      ...formatPosterMetricValue(formatSpeedKmh(p?.avgSpeedMps)),
    },
    {
      key: 'ascent',
      label: lang === 'zh' ? '爬升' : 'Elev Gain',
      ...formatPosterMetricValue(formatElevation(p?.totalAscentMeters)),
    },
    {
      key: 'cal',
      label: lang === 'zh' ? '热量' : 'Calories',
      ...formatPosterMetricValue(calText),
    },
    {
      key: 'hr',
      label: lang === 'zh' ? '平均心率' : 'Avg HR',
      ...formatPosterMetricValue(formatHeartRate(p?.avgHeartRate)),
    },
    {
      key: 'maxspd',
      label: lang === 'zh' ? '极速' : 'Max Speed',
      ...formatPosterMetricValue(formatSpeedKmh(p?.maxSpeedMps)),
    },
    {
      key: 'cadence',
      label: lang === 'zh' ? '平均踏频' : 'Avg Cadence',
      ...formatPosterMetricValue(formatCadence(p?.avgCadence)),
    },
    {
      key: 'temp',
      label: lang === 'zh' ? '气温' : 'Avg Temp',
      ...formatPosterMetricValue(tempText),
    },
    {
      key: 'descent',
      label: lang === 'zh' ? '下降' : 'Descent',
      ...formatPosterMetricValue(formatElevation(p?.totalDescentMeters)),
    },
    {
      key: 'elapsed',
      label: lang === 'zh' ? '总耗时' : 'Elapsed',
      ...formatPosterAthleticDuration(p?.elapsedTimeSeconds),
    },
    {
      key: 'maxhr',
      label: lang === 'zh' ? '峰值心率' : 'Max HR',
      ...formatPosterMetricValue(formatHeartRate(p?.maxHeartRate)),
    },
    {
      key: 'power',
      label: lang === 'zh' ? '平均功率' : 'Avg Power',
      ...formatPosterMetricValue(formatPower(p?.avgPower)),
    },
    {
      key: 'maxpwr',
      label: lang === 'zh' ? '峰值功率' : 'Max Power',
      ...formatPosterMetricValue(formatPower(p?.maxPower)),
    },
    {
      key: 'np',
      label: lang === 'zh' ? '标准化功率' : 'NP',
      ...formatPosterMetricValue(formatPower(p?.normalizedPower)),
    },
  ];
}

function loadSavedPosterStyle(): PosterStyle {
  if (typeof window === 'undefined') return 'editorial_ios';
  try {
    const raw = window.localStorage.getItem(POSTER_STYLE_STORAGE_KEY);
    if (raw === 'editorial_ios' || raw === 'stats_top') return raw;
  } catch {
    // Ignore storage read errors
  }
  return 'editorial_ios';
}

function loadSavedPosterMetricKeys(): PosterMetricKey[] {
  if (typeof window === 'undefined') return DEFAULT_POSTER_METRIC_KEYS;
  try {
    const raw = window.localStorage.getItem(POSTER_METRICS_STORAGE_KEY);
    if (!raw) return DEFAULT_POSTER_METRIC_KEYS;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const validSet = new Set<PosterMetricKey>([
        'dist',
        'time',
        'speed',
        'ascent',
        'cal',
        'hr',
        'maxspd',
        'cadence',
        'temp',
        'descent',
        'elapsed',
        'maxhr',
        'power',
        'maxpwr',
        'np',
      ]);
      const filtered = parsed.filter(
        (k): k is PosterMetricKey => typeof k === 'string' && validSet.has(k as PosterMetricKey)
      );
      return filtered.length > 0 ? filtered : DEFAULT_POSTER_METRIC_KEYS;
    }
  } catch {
    // Ignore storage read errors
  }
  return DEFAULT_POSTER_METRIC_KEYS;
}

function drawCleanThemeTrack(
  ctx: CanvasRenderingContext2D,
  gpsPts: GpsPoint[],
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number,
  strokeColor: string,
  lineWidth: number,
  noGpsLabel: string,
  options?: {
    glowColor?: string;
    glowWidth?: number;
    showEndDot?: boolean;
  }
) {
  if (gpsPts.length < 2) {
    ctx.save();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '600 22px "Plus Jakarta Sans", "Noto Sans SC", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(noGpsLabel, boxX + boxW / 2, boxY + boxH / 2);
    ctx.restore();
    return;
  }

  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  for (const pt of gpsPts) {
    if (pt.lat < minLat) minLat = pt.lat;
    if (pt.lat > maxLat) maxLat = pt.lat;
    if (pt.lng < minLng) minLng = pt.lng;
    if (pt.lng > maxLng) maxLng = pt.lng;
  }

  const midLatRad = (((minLat + maxLat) / 2) * Math.PI) / 180;
  const cosLat = Math.max(0.15, Math.cos(midLatRad));
  const spanX = Math.max(1e-6, (maxLng - minLng) * cosLat);
  const spanY = Math.max(1e-6, maxLat - minLat);

  const scale = Math.min(boxW / spanX, boxH / spanY);
  const drawnW = spanX * scale;
  const drawnH = spanY * scale;
  const offsetX = boxX + (boxW - drawnW) / 2;
  const offsetY = boxY + (boxH - drawnH) / 2;

  const proj = gpsPts.map((pt) => ({
    x: offsetX + (pt.lng - minLng) * cosLat * scale,
    y: offsetY + (maxLat - pt.lat) * scale,
  }));

  ctx.save();
  if (options?.glowColor) {
    ctx.beginPath();
    proj.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.strokeStyle = options.glowColor;
    ctx.lineWidth = options.glowWidth ?? lineWidth + 12;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
  }

  ctx.beginPath();
  proj.forEach((pt, idx) => {
    if (idx === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  });
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();

  if (options?.showEndDot) {
    const endPt = proj[proj.length - 1];
    ctx.beginPath();
    ctx.arc(endPt.x, endPt.y, 8, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = strokeColor;
    ctx.stroke();
  }
  ctx.restore();
}

function splitPosterNumUnit(valueText: string): { main: string; unit: string } {
  if (!valueText || valueText === '—') return { main: '—', unit: '' };
  const suffixes = [' km/h', ' km', ' kcal', ' bpm', ' rpm', ' °C', ' m', ' W'];
  for (const suffix of suffixes) {
    if (valueText.endsWith(suffix)) {
      return {
        main: valueText.slice(0, -suffix.length),
        unit: suffix.trim(),
      };
    }
  }
  return { main: valueText, unit: '' };
}

function drawBrandLockup(
  ctx: CanvasRenderingContext2D,
  brandText: string,
  centerX: number,
  centerY: number,
  logoSize: number,
  fontSize: number,
  maxTotalWidth: number,
  accentLight: string,
  accentHex: string,
  accentDark: string
) {
  ctx.save();
  ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", "Noto Sans SC", system-ui, sans-serif`;
  const gap = Math.round(logoSize * 0.34);
  const maxTextW = Math.max(120, maxTotalWidth - logoSize - gap);
  const rawTextW = ctx.measureText(brandText).width;
  const textW = Math.min(rawTextW, maxTextW);
  const totalW = logoSize + gap + textW;
  const startX = centerX - totalW / 2;
  const logoTopY = centerY - logoSize / 2;

  ctx.save();
  ctx.translate(startX, logoTopY);
  ctx.scale(logoSize / 32, logoSize / 32);
  const logoGrad = ctx.createLinearGradient(0, 0, 32, 32);
  logoGrad.addColorStop(0, accentLight);
  logoGrad.addColorStop(0.5, accentHex);
  logoGrad.addColorStop(1, accentDark);
  drawRoundedRect(ctx, 0, 0, 32, 32, 8.5);
  ctx.fillStyle = logoGrad;
  ctx.fill();

  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke(new Path2D('M23.2 14.4A7.6 7.6 0 1 0 21.4 21.4'));
  ctx.stroke(new Path2D('M12.6 18.2L16 12.2L19.4 18.2'));
  ctx.restore();

  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(brandText, startX + logoSize + gap, centerY + 1, maxTextW);
  ctx.restore();
}

function renderSingleRidePosterDataUrl(params: {
  ride: RideRecord;
  lang: Language;
  style: PosterStyle;
  selectedKeys: PosterMetricKey[];
  brandText: string;
  noGpsLabel: string;
}): string | null {
  const { ride, lang, style, selectedKeys, brandText, noGpsLabel } = params;

  const rootStyle = getComputedStyle(document.documentElement);
  const accentHex = rootStyle.getPropertyValue('--accent').trim() || '#FC4C02';
  const accentLight = rootStyle.getPropertyValue('--accent-light').trim() || accentHex;
  const accentDark = rootStyle.getPropertyValue('--accent-dark').trim() || accentHex;
  const accentRgb = rootStyle.getPropertyValue('--accent-rgb').trim() || '252 76 2';
  const rgbParts = accentRgb.split(/\s+/).join(', ');
  const p = ride.parsedData;
  const gpsPts = extractPosterGpsPoints(p?.gpsTrack ?? []);

  const catalog = buildPosterMetricCatalog(ride, lang);
  const catalogMap = new Map(catalog.map((c) => [c.key, c]));
  const orderedSelected = selectedKeys
    .map((k) => catalogMap.get(k))
    .filter((c): c is TelemetryCell => Boolean(c));
  const chosenCells =
    orderedSelected.length > 0 ? orderedSelected : catalog.slice(0, 3);

  // Exact 9:16 mobile portrait aspect ratio (900 x 1600 logical, 1800 x 3200 output)
  const posterWidth = 900;
  const posterHeight = 1600;
  const dpr = 2;
  const canvas = document.createElement('canvas');
  canvas.width = posterWidth * dpr;
  canvas.height = posterHeight * dpr;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.scale(dpr, dpr);

  // Pure black background for both styles
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, posterWidth, posterHeight);

  if (style === 'editorial_ios') {
    // Style 1: Minimal dark spotlight — no top text, centered sculptural theme track, centered uniform white metrics, centered bottom logo lockup
    const spotlight = ctx.createRadialGradient(450, 550, 20, 450, 550, 460);
    spotlight.addColorStop(0, `rgba(${rgbParts}, 0.16)`);
    spotlight.addColorStop(0.55, `rgba(${rgbParts}, 0.05)`);
    spotlight.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = spotlight;
    ctx.fillRect(0, 0, posterWidth, posterHeight);

    const padX = 72;
    const rows: TelemetryCell[][] = [];
    for (let i = 0; i < chosenCells.length; i += 3) {
      rows.push(chosenCells.slice(i, i + 3));
    }
    const extraRows = Math.max(0, rows.length - 1);
    const rowPitch = 122;
    const trackBoxH = Math.max(540, 840 - extraRows * rowPitch);

    drawCleanThemeTrack(
      ctx,
      gpsPts,
      88,
      140,
      posterWidth - 176,
      trackBoxH,
      accentHex,
      11.5,
      noGpsLabel,
      {
        glowColor: `rgba(${rgbParts}, 0.24)`,
        glowWidth: 24,
        showEndDot: true,
      }
    );

    const dividerY = 1040 - extraRows * 80;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(padX, dividerY);
    ctx.lineTo(posterWidth - padX, dividerY);
    ctx.stroke();

    const metricsStartY = dividerY + 54;
    rows.forEach((rowCells, rIdx) => {
      const ry = metricsStartY + rIdx * rowPitch;
      const colW = (posterWidth - padX * 2) / rowCells.length;
      rowCells.forEach((cell, cIdx) => {
        const cx = padX + cIdx * colW + colW / 2;
        const { main, unit } = splitPosterNumUnit(cell.valueText);

        ctx.save();
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.font = '500 20px "Plus Jakarta Sans", "Noto Sans SC", system-ui, sans-serif';
        ctx.fillText(cell.label, cx, ry, colW - 18);

        const baselineY = ry + 84;
        if (unit && !cell.isEmpty) {
          ctx.font = '800 50px "Plus Jakarta Sans", "Noto Sans SC", system-ui, sans-serif';
          const mainW = ctx.measureText(main).width;
          ctx.font = '600 23px "Plus Jakarta Sans", "Noto Sans SC", system-ui, sans-serif';
          const unitW = ctx.measureText(unit).width;
          const space = 7;
          const maxLineW = colW - 16;
          const totalW = Math.min(maxLineW, mainW + space + unitW);
          const startX = cx - totalW / 2;

          ctx.textBaseline = 'alphabetic';
          ctx.textAlign = 'left';
          ctx.font = '800 50px "Plus Jakarta Sans", "Noto Sans SC", system-ui, sans-serif';
          ctx.fillText(main, startX, baselineY, Math.max(60, maxLineW - unitW - space));

          ctx.font = '600 23px "Plus Jakarta Sans", "Noto Sans SC", system-ui, sans-serif';
          ctx.fillText(unit, startX + Math.min(mainW, maxLineW - unitW - space) + space, baselineY);
        } else {
          ctx.textBaseline = 'alphabetic';
          ctx.textAlign = 'center';
          ctx.font = '800 50px "Plus Jakarta Sans", "Noto Sans SC", system-ui, sans-serif';
          ctx.fillText(cell.valueText, cx, baselineY, colW - 16);
        }
        ctx.restore();
      });
    });

    drawBrandLockup(
      ctx,
      brandText,
      posterWidth / 2,
      1460,
      38,
      32,
      posterWidth - 140,
      accentLight,
      accentHex,
      accentDark
    );
  } else {
    // Style 2: Strava Vertical Minimal — centered vertical metrics (uniform #FFFFFF), centered track, centered bottom logo lockup
    const useTwoCols = chosenCells.length > 4;
    const topZoneTop = 165;
    const topZoneBottom = 790;
    const topZoneH = topZoneBottom - topZoneTop;

    if (!useTwoCols) {
      const count = chosenCells.length;
      const pitch = count <= 3 ? 190 : Math.floor(topZoneH / count);
      const totalH = (count - 1) * pitch + 104;
      const startY = topZoneTop + Math.max(0, (topZoneH - totalH) / 2);

      chosenCells.forEach((cell, idx) => {
        const cy = startY + idx * pitch;
        ctx.save();
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';

        ctx.font = '500 24px "Plus Jakarta Sans", "Noto Sans SC", system-ui, sans-serif';
        ctx.fillText(cell.label, posterWidth / 2, cy, posterWidth - 120);

        ctx.font = '800 64px "Plus Jakarta Sans", "Noto Sans SC", system-ui, sans-serif';
        ctx.fillText(cell.valueText, posterWidth / 2, cy + 40, posterWidth - 120);
        ctx.restore();
      });
    } else {
      const cols = 2;
      const numRows = Math.ceil(chosenCells.length / cols);
      const pitch = Math.min(148, Math.floor(topZoneH / numRows));
      const totalH = (numRows - 1) * pitch + 92;
      const startY = topZoneTop + Math.max(0, (topZoneH - totalH) / 2);
      const padX = 72;
      const colW = (posterWidth - padX * 2) / cols;

      chosenCells.forEach((cell, idx) => {
        const r = Math.floor(idx / cols);
        const c = idx % cols;
        const isOrphanLast = idx === chosenCells.length - 1 && chosenCells.length % cols === 1;
        const cx = isOrphanLast ? posterWidth / 2 : padX + c * colW + colW / 2;
        const cy = startY + r * pitch;
        ctx.save();
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';

        ctx.font = '500 22px "Plus Jakarta Sans", "Noto Sans SC", system-ui, sans-serif';
        ctx.fillText(cell.label, cx, cy, colW - 24);

        ctx.font = '800 46px "Plus Jakarta Sans", "Noto Sans SC", system-ui, sans-serif';
        ctx.fillText(cell.valueText, cx, cy + 34, colW - 24);
        ctx.restore();
      });
    }

    drawCleanThemeTrack(
      ctx,
      gpsPts,
      180,
      830,
      posterWidth - 360,
      410,
      accentHex,
      10.5,
      noGpsLabel
    );

    drawBrandLockup(
      ctx,
      brandText,
      posterWidth / 2,
      1395,
      40,
      34,
      posterWidth - 140,
      accentLight,
      accentHex,
      accentDark
    );
  }

  return canvas.toDataURL('image/png');
}

interface RideDetailSheetProps {
  ride: RideRecord | null;
  lang: Language;
  t: Translations;
  onClose: () => void;
  onSelectForUpload: (ride: RideRecord) => void;
  onDeleteIndexOnly: (rideId: string) => void;
}

export function RideDetailSheet({
  ride,
  lang,
  t,
  onClose,
  onSelectForUpload,
  onDeleteIndexOnly,
}: RideDetailSheetProps) {
  const gpsTrack = ride?.parsedData?.gpsTrack ?? [];
  const [activeTrackIndex, setActiveTrackIndex] = useState(() =>
    Math.max(0, gpsTrack.length - 1)
  );
  const [posterStyle, setPosterStyle] = useState<PosterStyle>(() => loadSavedPosterStyle());
  const [selectedMetricKeys, setSelectedMetricKeys] = useState<PosterMetricKey[]>(() =>
    loadSavedPosterMetricKeys()
  );
  const [showMetricPicker, setShowMetricPicker] = useState(false);
  const [isSavingPoster, setIsSavingPoster] = useState(false);
  const [isSharingPoster, setIsSharingPoster] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<'saved' | 'error' | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const [posterPreview, setPosterPreview] = useState<{
    dataUrl: string;
    fileName: string;
  } | null>(null);

  useEffect(() => {
    setActiveTrackIndex(Math.max(0, (ride?.parsedData?.gpsTrack?.length ?? 1) - 1));
    setPosterPreview(null);
    setShowMetricPicker(false);
    setSaveFeedback(null);
  }, [ride?.id, ride?.parsedData?.gpsTrack?.length]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  const {
    locationInfo,
    displayText: locationDisplayText,
  } = useRideLocation(ride?.id, gpsTrack, lang, {
    noLocation: t.detail.noLocation,
    resolvingLocation: t.detail.resolvingLocation,
  });

  if (!ride) return null;
  const p = ride.parsedData;
  const deviceLabel = formatDeviceName(p?.manufacturer, p?.productName, lang);

  const rawMetricCells = [
    { label: t.detail.distance, value: formatDistanceKm(ride.distanceMeters) },
    { label: t.detail.movingTime, value: formatDuration(ride.movingTimeSeconds) },
    { label: t.detail.elapsedTime, value: formatDuration(p?.elapsedTimeSeconds) },
    { label: t.detail.avgSpeed, value: formatSpeedKmh(p?.avgSpeedMps) },
    { label: t.detail.maxSpeed, value: formatSpeedKmh(p?.maxSpeedMps) },
    { label: t.detail.avgHr, value: formatHeartRate(p?.avgHeartRate) },
    { label: t.detail.maxHr, value: formatHeartRate(p?.maxHeartRate) },
    { label: t.detail.avgCadence, value: formatCadence(p?.avgCadence) },
    {
      label: lang === 'zh' ? '最大踏频' : 'Max Cadence',
      value: formatCadence(p?.maxCadence),
    },
    { label: t.detail.ascent, value: formatElevation(p?.totalAscentMeters) },
    { label: t.detail.descent, value: formatElevation(p?.totalDescentMeters) },
    {
      label: lang === 'zh' ? '最高海拔' : 'Max Altitude',
      value: formatElevation(p?.maxAltitudeMeters),
    },
    {
      label: lang === 'zh' ? '最低海拔' : 'Min Altitude',
      value: formatElevation(p?.minAltitudeMeters),
    },
    {
      label: t.detail.calories,
      value: p?.totalCalories !== null && p?.totalCalories !== undefined ? `${p.totalCalories} kcal` : '—',
    },
    {
      label: t.detail.temperature,
      value:
        p?.avgTemperatureC !== null && p?.avgTemperatureC !== undefined
          ? `${p.avgTemperatureC.toFixed(1)} °C`
          : '—',
    },
    {
      label: lang === 'zh' ? 'GPS 采样点' : 'Track Points',
      value: p?.recordCount ? `${p.recordCount}` : '—',
    },
    { label: t.detail.avgPower, value: formatPower(p?.avgPower) },
    { label: t.detail.maxPower, value: formatPower(p?.maxPower) },
    { label: t.detail.normalizedPower, value: formatPower(p?.normalizedPower) },
  ];

  const metricCells = [
    ...rawMetricCells.filter((c) => c.value !== '—'),
    ...rawMetricCells.filter((c) => c.value === '—'),
  ];

  const metricCatalog = buildPosterMetricCatalog(ride, lang);

  const generateRidePoster = (keys: PosterMetricKey[], style: PosterStyle) => {
    const dataUrl = renderSingleRidePosterDataUrl({
      ride,
      lang,
      style,
      selectedKeys: keys,
      brandText: t.appName,
      noGpsLabel: t.detail.noGps,
    });
    if (!dataUrl) return;
    const safeName = ride.fileName.replace(/\.fit$/i, '');
    setPosterPreview({
      dataUrl,
      fileName: `ridesync-${safeName}-${style}.png`,
    });
  };

  const applyPosterStyle = (nextStyle: PosterStyle) => {
    setPosterStyle(nextStyle);
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(POSTER_STYLE_STORAGE_KEY, nextStyle);
      }
    } catch {
      // Ignore storage errors
    }
    if (posterPreview) {
      generateRidePoster(selectedMetricKeys, nextStyle);
    }
  };

  const applyMetricKeys = (nextKeys: PosterMetricKey[]) => {
    setSelectedMetricKeys(nextKeys);
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(POSTER_METRICS_STORAGE_KEY, JSON.stringify(nextKeys));
      }
    } catch {
      // Ignore storage errors
    }
    if (posterPreview) {
      generateRidePoster(nextKeys, posterStyle);
    }
  };

  const toggleMetricKey = (key: PosterMetricKey) => {
    const exists = selectedMetricKeys.includes(key);
    const next = exists
      ? selectedMetricKeys.filter((k) => k !== key)
      : [...selectedMetricKeys, key];
    applyMetricKeys(next);
  };

  const handleSaveRidePoster = () => {
    generateRidePoster(selectedMetricKeys, posterStyle);
  };

  const flashSaveStatus = (status: 'saved' | 'error') => {
    setSaveFeedback(status);
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      setSaveFeedback(null);
      saveTimerRef.current = null;
    }, 2400);
  };

  const handleDownloadPoster = async () => {
    if (!posterPreview || isSavingPoster) return;
    setIsSavingPoster(true);
    try {
      const outcome = await savePosterImage(posterPreview.dataUrl, posterPreview.fileName);
      if (outcome === 'saved_gallery' || outcome === 'downloaded') {
        flashSaveStatus('saved');
      } else if (outcome === 'failed') {
        flashSaveStatus('error');
      }
    } finally {
      setIsSavingPoster(false);
    }
  };

  const handleSharePoster = async () => {
    if (!posterPreview || isSharingPoster) return;
    setIsSharingPoster(true);
    try {
      const outcome = await sharePosterImage(
        posterPreview.dataUrl,
        posterPreview.fileName,
        formatRideDisplayTitle(ride, lang)
      );
      if (outcome === 'downloaded') {
        flashSaveStatus('saved');
      } else if (outcome === 'failed') {
        flashSaveStatus('error');
      }
    } finally {
      setIsSharingPoster(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end lg:items-center justify-center bg-black/55 backdrop-blur-sm p-0 lg:p-3"
      role="dialog"
      aria-modal="true"
      aria-label={t.detail.dialogLabel}
      onClick={onClose}
    >
      <div
        className="w-full lg:max-w-4xl max-h-[92vh] overflow-y-auto no-scrollbar rounded-t-[28px] lg:rounded-[28px] bg-[#FAF8F7] dark:bg-[#0B0D10] border border-black/[0.06] dark:border-slate-800 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-30 bg-white/95 dark:bg-[#14181F]/95 backdrop-blur-md border-b border-black/[0.05] dark:border-slate-800/80">
          <div className="lg:hidden flex justify-center pt-2.5 pb-0.5">
            <div className="w-9 h-1 rounded-full bg-slate-200 dark:bg-slate-700" />
          </div>

          <div className="flex items-start justify-between gap-3 px-3 sm:px-4 pt-2.5 pb-2.5">
            <div className="min-w-0 flex-1">
              <h2 className="text-lg font-bold text-[#111827] dark:text-white truncate">
                {formatRideDisplayTitle(ride, lang)}
              </h2>
              <div className="flex flex-nowrap items-center gap-x-1.5 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums min-w-0 overflow-hidden">
                <span className="shrink-0 whitespace-nowrap">
                  {formatTimeOnly(ride.rideTime ?? ride.importedAt)}
                </span>
                <span className="shrink-0 whitespace-nowrap">
                  {formatDistanceKm(ride.distanceMeters)}
                </span>
                <span className="shrink-0 whitespace-nowrap">{deviceLabel}</span>
                <span className="min-w-0 flex-1 truncate">{locationDisplayText}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label={t.detail.close}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
            >
              <AppIcon name="close" className="text-[22px]" />
            </button>
          </div>
        </div>

        <div className="px-3 py-3 sm:py-4 space-y-4">
          {/* Unified Showcase Map + Extended 4x4 Telemetry Card */}
          <section className="rounded-[26px] overflow-hidden bg-white dark:bg-[#14181F] opacity-100 border border-black/[0.06] dark:border-slate-800/90 shadow-[0_8px_28px_rgba(15,23,42,0.07)] dark:shadow-none flex flex-col">
            <div className="px-4 sm:px-5 pt-4 pb-3 bg-white dark:bg-[#14181F] opacity-100 flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-bold text-[#111827] dark:text-white leading-snug">
                  {t.detail.gpsTitle}
                </h3>
              </div>
              <button
                type="button"
                onClick={handleSaveRidePoster}
                className="px-3.5 py-1.5 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[11px] font-semibold inline-flex items-center justify-center shadow-xs transition-colors cursor-pointer shrink-0 whitespace-nowrap"
              >
                <span>{t.activities.tracksSavePoster}</span>
              </button>
            </div>

            <InteractiveGpsMap
              points={p?.gpsTrack ?? []}
              heightClass="h-[240px] sm:h-[310px]"
              emptyLabel={t.detail.noGps}
              lang={lang}
              interactive
              variant="showcase"
              showExtendedTelemetry
              activeIndex={activeTrackIndex}
              onChangeActiveIndex={setActiveTrackIndex}
              rideSummary={{
                distanceMeters: ride.distanceMeters,
                movingTimeSeconds: ride.movingTimeSeconds,
                elapsedTimeSeconds: p?.elapsedTimeSeconds,
                avgSpeedMps: p?.avgSpeedMps,
                maxSpeedMps: p?.maxSpeedMps,
                totalAscentMeters: p?.totalAscentMeters,
                totalDescentMeters: p?.totalDescentMeters,
                totalCalories: p?.totalCalories,
                avgHeartRate: p?.avgHeartRate,
                maxHeartRate: p?.maxHeartRate,
                avgPower: p?.avgPower,
                maxPower: p?.maxPower,
                normalizedPower: p?.normalizedPower,
                avgCadence: p?.avgCadence,
                avgTemperatureC: p?.avgTemperatureC,
              }}
            />
          </section>

          {/* Dynamic Speed, Heart Rate, Temperature, Cadence & Elevation Charts */}
          {p?.gpsTrack && p.gpsTrack.length > 1 && (
            <RideTelemetryCharts
              points={p.gpsTrack}
              lang={lang}
              activeIndex={activeTrackIndex}
              onChangeActiveIndex={setActiveTrackIndex}
              chartKey={`sheet-${ride.id}`}
            />
          )}

          {/* Comprehensive Telemetry Grid */}
          <div>
            <h3 className="text-sm font-semibold text-[#15181E] dark:text-slate-100 mb-3 px-1">
              {t.detail.telemetryTitle}
            </h3>
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5">
              {metricCells.map((cell) => {
                const isEmpty = cell.value === '—';
                return (
                  <div
                    key={cell.label}
                    className="p-3 rounded-2xl bg-white/95 dark:bg-[#14181F] border border-black/[0.05] dark:border-slate-800/80 shadow-[0_2px_10px_rgba(15,23,42,0.03)] dark:shadow-none"
                  >
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {cell.label}
                    </div>
                    <div
                      className={`tabular-nums text-sm font-semibold mt-1 ${
                        isEmpty
                          ? 'text-slate-300 dark:text-slate-600'
                          : 'text-[#111827] dark:text-white'
                      }`}
                    >
                      {cell.value}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Laps Table (when FIT contains lap messages) */}
          {p?.laps && p.laps.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold text-[#15181E] dark:text-slate-100 mb-2.5 px-1">
                {t.detail.lapsTitle}
              </h3>
              <div className="rounded-[24px] bg-white dark:bg-[#14181F] border border-black/[0.05] dark:border-slate-800 shadow-[0_4px_18px_rgba(15,23,42,0.04)] dark:shadow-none overflow-x-auto no-scrollbar">
                <table className="w-full text-[11px] sm:text-xs text-left">
                  <thead className="bg-[#FAF8F7] dark:bg-[#0F1319] text-slate-500 dark:text-slate-400 border-b border-black/[0.05] dark:border-slate-800">
                    <tr>
                      <th className="py-2.5 pl-3 pr-1.5 sm:px-3.5 font-medium whitespace-nowrap">{t.detail.lapCol}</th>
                      <th className="py-2.5 px-1.5 sm:px-3.5 font-medium whitespace-nowrap">{t.detail.distCol}</th>
                      <th className="py-2.5 px-1.5 sm:px-3.5 font-medium whitespace-nowrap">{t.detail.timeCol}</th>
                      <th className="py-2.5 px-1.5 sm:px-3.5 font-medium whitespace-nowrap">{t.detail.speedCol}</th>
                      <th className="py-2.5 pl-1.5 pr-3 sm:px-3.5 font-medium whitespace-nowrap">{t.detail.hrCol}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 tabular-nums">
                    {p.laps.map((lap) => (
                      <tr key={lap.lapIndex} className="text-slate-800 dark:text-slate-200">
                        <td className="py-2.5 pl-3 pr-1.5 sm:px-3.5 font-medium whitespace-nowrap">#{lap.lapIndex}</td>
                        <td className="py-2.5 px-1.5 sm:px-3.5 whitespace-nowrap">{formatDistanceKm(lap.distanceMeters)}</td>
                        <td className="py-2.5 px-1.5 sm:px-3.5 whitespace-nowrap">{formatDuration(lap.movingTimeSeconds)}</td>
                        <td className="py-2.5 px-1.5 sm:px-3.5 whitespace-nowrap">{formatSpeedKmh(lap.avgSpeedMps)}</td>
                        <td className="py-2.5 pl-1.5 pr-3 sm:px-3.5 whitespace-nowrap">{formatHeartRate(lap.avgHeartRate)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* File & Location Metadata */}
          <div className="p-4 sm:p-5 rounded-[24px] bg-white dark:bg-[#14181F] border border-black/[0.05] dark:border-slate-800/80 shadow-[0_4px_18px_rgba(15,23,42,0.04)] dark:shadow-none space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-4">
              <span className="text-slate-500 dark:text-slate-400 shrink-0">
                {t.detail.device}
              </span>
              <span className="text-slate-800 dark:text-slate-200 font-medium text-right truncate">
                {deviceLabel}
              </span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-slate-500 dark:text-slate-400 shrink-0">
                {t.detail.location}
              </span>
              <span className="text-slate-800 dark:text-slate-200 font-medium text-right truncate">
                {locationDisplayText}
                {locationInfo?.placeName && (
                  <span className="text-slate-400 dark:text-slate-500 font-normal ml-1.5 tabular-nums">
                    ({locationInfo.coordsText})
                  </span>
                )}
              </span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-slate-500 dark:text-slate-400 shrink-0">
                {t.detail.sha256}
              </span>
              <span className="tabular-nums text-slate-700 dark:text-slate-300 truncate">
                {ride.sha256}
              </span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-slate-500 dark:text-slate-400 shrink-0">
                {t.detail.uri}
              </span>
              <span className="tabular-nums text-slate-700 dark:text-slate-300 truncate">
                {ride.fileUri}
              </span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 pt-1">
            <button
              type="button"
              onClick={() => onSelectForUpload(ride)}
              className="flex-1 min-h-[48px] px-4 py-2.5 rounded-2xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-[0_4px_14px_rgb(var(--accent-rgb)/0.22)] transition-colors cursor-pointer whitespace-nowrap"
            >
              <AppIcon name="cloud_upload" filled className="text-[19px]" />
              <span>{t.detail.setUpload}</span>
            </button>

            <button
              type="button"
              onClick={() => void triggerRawFitDownload(ride.sha256, ride.fileName)}
              className="min-h-[48px] px-4 py-2.5 rounded-2xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-black/[0.06] dark:border-slate-700 text-slate-800 dark:text-slate-200 font-medium text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              <AppIcon name="download" className="text-[19px]" />
              <span>{t.detail.exportFit}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onDeleteIndexOnly(ride.id);
                onClose();
              }}
              className="min-h-[48px] px-4 py-2.5 rounded-2xl bg-white dark:bg-[#14181F] border border-black/[0.06] dark:border-slate-700 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-rose-600 dark:text-rose-400 font-medium text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              <AppIcon name="delete" className="text-[19px]" />
              <span>{t.detail.deleteIndex}</span>
            </button>
          </div>
        </div>
      </div>

      {posterPreview && (
        <div
          className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={(e) => {
            e.stopPropagation();
            setPosterPreview(null);
          }}
        >
          <div
            className="w-full max-w-[360px] sm:max-w-[390px] max-h-[92vh] flex flex-col rounded-[28px] bg-white dark:bg-[#14181F] shadow-2xl p-4 sm:p-5 gap-3.5 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Centered 1 / 2 numeric style switcher + right close */}
            <div className="relative flex items-center justify-center min-h-[38px] shrink-0">
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 w-[112px]">
                {(
                  [
                    { id: 'editorial_ios', num: '1' },
                    { id: 'stats_top', num: '2' },
                  ] as const
                ).map((item) => {
                  const active = posterStyle === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => applyPosterStyle(item.id)}
                      aria-pressed={active}
                      className={`min-h-[32px] rounded-lg text-xs font-bold tabular-nums transition-all cursor-pointer ${
                        active
                          ? 'bg-white dark:bg-[#14181F] text-[#111827] dark:text-white shadow-xs'
                          : 'text-slate-500 dark:text-slate-400 hover:text-[#111827] dark:hover:text-white'
                      }`}
                    >
                      {item.num}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setPosterPreview(null)}
                aria-label={t.activities.tracksPosterClose}
                className="absolute right-0 w-9 h-9 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-[18px] h-[18px]" strokeWidth={2.2} />
              </button>
            </div>

            {/* Clean floating 9:16 poster preview */}
            <div className="flex items-center justify-center shrink-0">
              <img
                src={posterPreview.dataUrl}
                alt={formatRideDisplayTitle(ride, lang)}
                className={`${
                  showMetricPicker ? 'max-h-[42vh]' : 'max-h-[56vh]'
                } w-auto mx-auto rounded-2xl object-contain shadow-[0_12px_32px_rgba(0,0,0,0.22)] transition-all`}
              />
            </div>

            {/* Clean metric summary toggle with Lucide chevron */}
            <div className="shrink-0">
              <div className="flex items-center justify-center">
                <button
                  type="button"
                  onClick={() => setShowMetricPicker((v) => !v)}
                  className="px-3 py-1 rounded-lg text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-[#111827] dark:hover:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800/60 inline-flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <span className="truncate max-w-[240px]">
                    {metricCatalog
                      .filter((c) => selectedMetricKeys.includes(c.key))
                      .map((c) => c.label)
                      .join(' · ') || (lang === 'zh' ? '距离 · 时间 · 均速' : 'Distance · Time · Speed')}
                  </span>
                  {showMetricPicker ? (
                    <ChevronUp className="w-3.5 h-3.5 shrink-0 opacity-75" strokeWidth={2.2} />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-75" strokeWidth={2.2} />
                  )}
                </button>
              </div>

              {showMetricPicker && (
                <div className="mt-2 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 max-h-[120px] overflow-y-auto no-scrollbar space-y-2">
                  <div className="flex items-center justify-between px-0.5">
                    <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                      {lang === 'zh' ? '选择显示数据' : 'Metrics'}
                    </span>
                    <button
                      type="button"
                      onClick={() => applyMetricKeys(DEFAULT_POSTER_METRIC_KEYS)}
                      className="text-[11px] font-medium text-[var(--accent)] hover:opacity-80 cursor-pointer"
                    >
                      {lang === 'zh' ? '恢复默认' : 'Reset'}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {metricCatalog.map((cell) => {
                      const isActive = selectedMetricKeys.includes(cell.key);
                      return (
                        <button
                          key={cell.key}
                          type="button"
                          onClick={() => toggleMetricKey(cell.key)}
                          aria-pressed={isActive}
                          className={`px-2 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                            isActive
                              ? 'bg-[var(--accent)] text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                          }`}
                        >
                          {cell.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Clean minimalist action buttons */}
            <div className="grid grid-cols-2 gap-2.5 shrink-0">
              <button
                type="button"
                disabled={isSavingPoster}
                onClick={() => void handleDownloadPoster()}
                className="min-h-[44px] px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                {saveFeedback === 'saved' ? (
                  <>
                    <Check className="w-4 h-4 shrink-0" strokeWidth={2.4} />
                    <span>{lang === 'zh' ? '已保存' : 'Saved'}</span>
                  </>
                ) : saveFeedback === 'error' ? (
                  <span>{lang === 'zh' ? '保存失败' : 'Failed'}</span>
                ) : (
                  <>
                    <Download className="w-4 h-4 shrink-0" strokeWidth={2.2} />
                    <span>{t.activities.tracksPosterDownload}</span>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={isSharingPoster}
                onClick={() => void handleSharePoster()}
                className="min-h-[44px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-60 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <Share2 className="w-4 h-4 shrink-0" strokeWidth={2.2} />
                <span>{t.activities.tracksPosterShare}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
