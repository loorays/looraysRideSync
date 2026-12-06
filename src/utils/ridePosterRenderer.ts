import type { Language } from '@/src/i18n/translations';
import type { GpsPoint, RideRecord } from '@/src/types/ride';
import {
  formatCadence,
  formatDistanceKm,
  formatElevation,
  formatHeartRate,
  formatPower,
  formatSpeedKmh,
} from '@/src/utils/format';
import type { StitchGeometryResult } from '@/src/utils/trackStitcher';

export type PosterStyle = 'editorial_ios' | 'stats_top';

export const POSTER_STYLE_STORAGE_KEY = 'ridesync_poster_style_v2';

export type PosterMetricKey =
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

export const DEFAULT_POSTER_METRIC_KEYS: PosterMetricKey[] = ['dist', 'time', 'speed'];
export const STITCH_POSTER_METRIC_KEYS: PosterMetricKey[] = ['dist', 'time', 'cal', 'speed'];

export const POSTER_METRICS_STORAGE_KEY = 'ridesync_poster_metrics_v2';

export interface PosterTelemetryCell {
  key: PosterMetricKey;
  label: string;
  valueText: string;
  isEmpty: boolean;
}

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

export function extractPosterGpsPoints(raw: GpsPoint[]): GpsPoint[] {
  return raw.filter(
    (pt) =>
      Number.isFinite(pt.lat) &&
      Number.isFinite(pt.lng) &&
      (Math.abs(pt.lat) > 0.0001 || Math.abs(pt.lng) > 0.0001)
  );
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

export function buildPosterMetricCatalog(
  ride: RideRecord,
  lang: Language
): PosterTelemetryCell[] {
  const p = ride.parsedData;
  const calText =
    p?.totalCalories !== null && p?.totalCalories !== undefined
      ? `${Math.round(p.totalCalories)} kcal`
      : '—';
  const tempText =
    p?.avgTemperatureC !== null &&
    p?.avgTemperatureC !== undefined &&
    Number.isFinite(p.avgTemperatureC)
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

export function loadSavedPosterStyle(): PosterStyle {
  if (typeof window === 'undefined') return 'editorial_ios';
  try {
    const raw = window.localStorage.getItem(POSTER_STYLE_STORAGE_KEY);
    if (raw === 'editorial_ios' || raw === 'stats_top') return raw;
  } catch {
    // Ignore storage read errors
  }
  return 'editorial_ios';
}

export function loadSavedPosterMetricKeys(): PosterMetricKey[] {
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

function simplifyCanvasPolyline(
  pts: { x: number; y: number }[],
  minDistPx = 3.5
): { x: number; y: number }[] {
  if (pts.length <= 2) return pts;
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = out[out.length - 1];
    if (Math.hypot(pts[i].x - prev.x, pts[i].y - prev.y) >= minDistPx) {
      out.push(pts[i]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

function offsetPolylinePerpendicular(
  rawPts: { x: number; y: number }[],
  signedOffsetPx: number
): { x: number; y: number }[] {
  if (signedOffsetPx === 0 || rawPts.length < 2) return rawPts;
  const pts = simplifyCanvasPolyline(rawPts, 3.5);
  if (pts.length < 2) return rawPts;

  const rawNormals: { nx: number; ny: number }[] = [];
  for (let i = 0; i < pts.length; i++) {
    const i0 = Math.max(0, i - 2);
    const i1 = Math.min(pts.length - 1, i + 2);
    let dx = pts[i1].x - pts[i0].x;
    let dy = pts[i1].y - pts[i0].y;
    let len = Math.hypot(dx, dy);
    if (len < 1e-3 && i > 0) {
      dx = pts[i].x - pts[i - 1].x;
      dy = pts[i].y - pts[i - 1].y;
      len = Math.hypot(dx, dy);
    }
    if (len < 1e-3 && i < pts.length - 1) {
      dx = pts[i + 1].x - pts[i].x;
      dy = pts[i + 1].y - pts[i].y;
      len = Math.hypot(dx, dy);
    }
    if (len < 1e-3) {
      rawNormals.push(rawNormals[rawNormals.length - 1] ?? { nx: 1, ny: 0 });
    } else {
      rawNormals.push({ nx: -dy / len, ny: dx / len });
    }
  }

  return pts.map((pt, i) => {
    let sx = 0;
    let sy = 0;
    for (let k = Math.max(0, i - 2); k <= Math.min(pts.length - 1, i + 2); k++) {
      const w = k === i ? 2 : 1;
      sx += rawNormals[k].nx * w;
      sy += rawNormals[k].ny * w;
    }
    const slen = Math.hypot(sx, sy);
    const nx = slen > 1e-3 ? sx / slen : rawNormals[i].nx;
    const ny = slen > 1e-3 ? sy / slen : rawNormals[i].ny;
    return {
      x: pt.x + nx * signedOffsetPx,
      y: pt.y + ny * signedOffsetPx,
    };
  });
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
    showStartEndRings?: boolean;
    stitchGeometry?: StitchGeometryResult;
  }
) {
  const stitchGeom = options?.stitchGeometry;
  const hasStitchSegs = Boolean(stitchGeom && stitchGeom.segments.length > 0);
  const allPtsForBounds = hasStitchSegs
    ? [
        ...stitchGeom!.segments.flatMap((s) => s.points),
        ...(stitchGeom!.anchorA ? [stitchGeom!.anchorA] : []),
        ...(stitchGeom!.anchorB ? [stitchGeom!.anchorB] : []),
      ]
    : gpsPts;

  if (allPtsForBounds.length < 2) {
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
  for (const pt of allPtsForBounds) {
    if (pt.lat < minLat) minLat = pt.lat;
    if (pt.lat > maxLat) maxLat = pt.lat;
    if (pt.lng < minLng) minLng = pt.lng;
    if (pt.lng > maxLng) maxLng = pt.lng;
  }

  const midLatRad = (((minLat + maxLat) / 2) * Math.PI) / 180;
  const cosLat = Math.max(0.15, Math.cos(midLatRad));
  const spanX = Math.max(1e-6, (maxLng - minLng) * cosLat);
  const spanY = Math.max(1e-6, maxLat - minLat);

  const innerPad = hasStitchSegs ? 14 : 0;
  const availW = Math.max(40, boxW - innerPad * 2);
  const availH = Math.max(40, boxH - innerPad * 2);
  const scale = Math.min(availW / spanX, availH / spanY);
  const drawnW = spanX * scale;
  const drawnH = spanY * scale;
  const offsetX = boxX + (boxW - drawnW) / 2;
  const offsetY = boxY + (boxH - drawnH) / 2;

  const projectPt = (pt: { lat: number; lng: number }) => ({
    x: offsetX + (pt.lng - minLng) * cosLat * scale,
    y: offsetY + (maxLat - pt.lat) * scale,
  });

  let drawnPathPts: { x: number; y: number }[];
  let ringAnchors: { x: number; y: number }[] = [];
  let effectiveLineWidth = lineWidth;

  if (hasStitchSegs && stitchGeom) {
    const hasSeparated = stitchGeom.segments.some((s) => s.offsetSign !== 0);
    if (hasSeparated) {
      effectiveLineWidth = Math.min(lineWidth, 8.2);
    }
    const offsetMagPx = 8.4;

    const offsetSegs = stitchGeom.segments.map((seg) => {
      const projected = seg.points.map(projectPt);
      return seg.offsetSign !== 0
        ? offsetPolylinePerpendicular(projected, seg.offsetSign * offsetMagPx)
        : projected;
    });

    if (
      stitchGeom.isClosedRoundTrip &&
      stitchGeom.anchorA &&
      stitchGeom.anchorB &&
      offsetSegs.length === 2
    ) {
      const aPt = projectPt(stitchGeom.anchorA);
      const bPt = projectPt(stitchGeom.anchorB);
      drawnPathPts = [
        aPt,
        ...offsetSegs[0],
        bPt,
        ...offsetSegs[1],
        aPt,
      ];
      ringAnchors = [aPt, bPt];
    } else {
      drawnPathPts = offsetSegs.flat();
      if (drawnPathPts.length >= 2) {
        ringAnchors = [drawnPathPts[0], drawnPathPts[drawnPathPts.length - 1]];
      }
    }
  } else {
    drawnPathPts = gpsPts.map(projectPt);
    if (drawnPathPts.length >= 2) {
      ringAnchors = [drawnPathPts[0], drawnPathPts[drawnPathPts.length - 1]];
    }
  }

  ctx.save();
  if (options?.glowColor) {
    ctx.beginPath();
    drawnPathPts.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.strokeStyle = options.glowColor;
    ctx.lineWidth = options.glowWidth ?? effectiveLineWidth + 12;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
  }

  ctx.beginPath();
  drawnPathPts.forEach((pt, idx) => {
    if (idx === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  });
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = effectiveLineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();

  if (options?.showStartEndRings && ringAnchors.length >= 2) {
    for (const pt of ringAnchors) {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 11.5, 0, Math.PI * 2);
      ctx.fillStyle = '#000000';
      ctx.fill();
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();
    }
  } else if (options?.showEndDot && drawnPathPts.length >= 2) {
    const endPt = ringAnchors[ringAnchors.length - 1] ?? drawnPathPts[drawnPathPts.length - 1];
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

export function renderSingleRidePosterDataUrl(params: {
  ride: RideRecord;
  lang: Language;
  style: PosterStyle;
  selectedKeys: PosterMetricKey[];
  brandText: string;
  noGpsLabel: string;
  showStartEndRings?: boolean;
  stitchGeometry?: StitchGeometryResult;
}): string | null {
  const {
    ride,
    lang,
    style,
    selectedKeys,
    brandText,
    noGpsLabel,
    showStartEndRings = true,
    stitchGeometry,
  } = params;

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
    .filter((c): c is PosterTelemetryCell => Boolean(c));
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
    const spotlight = ctx.createRadialGradient(450, 550, 20, 450, 550, 460);
    spotlight.addColorStop(0, `rgba(${rgbParts}, 0.16)`);
    spotlight.addColorStop(0.55, `rgba(${rgbParts}, 0.05)`);
    spotlight.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = spotlight;
    ctx.fillRect(0, 0, posterWidth, posterHeight);

    const padX = 72;
    const rows: PosterTelemetryCell[][] = [];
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
        showEndDot: !stitchGeometry,
        showStartEndRings: Boolean(stitchGeometry),
        stitchGeometry,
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
          ctx.fillText(
            unit,
            startX + Math.min(mainW, maxLineW - unitW - space) + space,
            baselineY
          );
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
    // Style 2: Centered vertical metrics on top, centered track with clean endpoint rings, centered brand lockup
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
        const isOrphanLast =
          idx === chosenCells.length - 1 && chosenCells.length % cols === 1;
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
      160,
      820,
      posterWidth - 320,
      430,
      accentHex,
      10.5,
      noGpsLabel,
      {
        showStartEndRings,
        stitchGeometry,
      }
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
