import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  Download,
  Eye,
  EyeOff,
  Share2,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AppIcon } from '@/src/components/AppIcon';
import { RidePosterModal } from '@/src/components/RidePosterModal';
import type { Language, Translations } from '@/src/i18n/translations';
import type { GpsPoint, RideRecord } from '@/src/types/ride';
import { formatDistanceKm, formatRideDisplayTitle } from '@/src/utils/format';
import { savePosterImage, sharePosterImage } from '@/src/utils/posterExport';
import { STITCH_POSTER_METRIC_KEYS } from '@/src/utils/ridePosterRenderer';
import {
  analyzeStitchedSegments,
  formatGapDistance,
  MAX_STITCH_COUNT,
  mergeStitchedRides,
  type StitchGeometryResult,
  validateAndOrderStitchRides,
} from '@/src/utils/trackStitcher';

interface RideTrackGalleryProps {
  rides: RideRecord[];
  lang: Language;
  t: Translations;
  onInspectRide: (ride: RideRecord) => void;
}

interface ProjectedTrack {
  points: { x: number; y: number }[];
  pathD: string;
  start: { x: number; y: number };
  end: { x: number; y: number };
}

interface TrackEntry {
  ride: RideRecord;
  monthKey: string;
  track: ProjectedTrack;
  distanceMeters: number | null;
  ascentMeters: number;
  movingTimeSeconds: number;
}

type ColumnOption = 2 | 3 | 4 | 5;

const COLUMN_OPTIONS: ColumnOption[] = [2, 3, 4, 5];
const SVG_WIDTH = 140;
const SVG_HEIGHT = 104;
const SVG_PAD = 14;
const MAX_POINTS_PER_THUMB = 120;

function parseRideMonthKey(ride: RideRecord): string | null {
  const iso = ride.rideTime ?? ride.importedAt;
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function extractValidGpsPoints(raw: GpsPoint[] | undefined): GpsPoint[] {
  if (!raw || raw.length === 0) return [];
  const valid: GpsPoint[] = [];
  for (const pt of raw) {
    if (
      Number.isFinite(pt.lat) &&
      Number.isFinite(pt.lng) &&
      (Math.abs(pt.lat) > 0.0001 || Math.abs(pt.lng) > 0.0001)
    ) {
      valid.push(pt);
    }
  }
  return valid;
}

function projectTrackToSvg(rawPoints: GpsPoint[]): ProjectedTrack | null {
  if (rawPoints.length < 2) return null;

  let sampled = rawPoints;
  if (rawPoints.length > MAX_POINTS_PER_THUMB) {
    const out: GpsPoint[] = [];
    const lastIdx = rawPoints.length - 1;
    for (let i = 0; i < MAX_POINTS_PER_THUMB - 1; i++) {
      const idx = Math.floor((i * lastIdx) / (MAX_POINTS_PER_THUMB - 1));
      out.push(rawPoints[idx]);
    }
    out.push(rawPoints[lastIdx]);
    sampled = out;
  }

  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  for (const pt of sampled) {
    if (pt.lat < minLat) minLat = pt.lat;
    if (pt.lat > maxLat) maxLat = pt.lat;
    if (pt.lng < minLng) minLng = pt.lng;
    if (pt.lng > maxLng) maxLng = pt.lng;
  }

  const midLatRad = (((minLat + maxLat) / 2) * Math.PI) / 180;
  const cosLat = Math.max(0.15, Math.cos(midLatRad));

  const spanX = Math.max(1e-6, (maxLng - minLng) * cosLat);
  const spanY = Math.max(1e-6, maxLat - minLat);

  const innerW = SVG_WIDTH - SVG_PAD * 2;
  const innerH = SVG_HEIGHT - SVG_PAD * 2;
  const scale = Math.min(innerW / spanX, innerH / spanY);

  const drawnW = spanX * scale;
  const drawnH = spanY * scale;
  const offsetX = (SVG_WIDTH - drawnW) / 2;
  const offsetY = (SVG_HEIGHT - drawnH) / 2;

  const coords = sampled.map((pt) => {
    const x = offsetX + (pt.lng - minLng) * cosLat * scale;
    const y = offsetY + (maxLat - pt.lat) * scale;
    return {
      x: Number(x.toFixed(1)),
      y: Number(y.toFixed(1)),
    };
  });

  const pathD = coords
    .map((c, idx) => `${idx === 0 ? 'M' : 'L'}${c.x} ${c.y}`)
    .join(' ');

  return {
    points: coords,
    pathD,
    start: coords[0],
    end: coords[coords.length - 1],
  };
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

function formatPosterDate(d: Date): string {
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function formatPosterCellDate(ride: RideRecord): string {
  const iso = ride.rideTime ?? ride.importedAt;
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

function getPosterDateRangeText(entries: TrackEntry[]): string {
  let minTs = Infinity;
  let maxTs = -Infinity;
  for (const entry of entries) {
    const iso = entry.ride.rideTime ?? entry.ride.importedAt;
    if (!iso) continue;
    const ts = new Date(iso).getTime();
    if (Number.isNaN(ts)) continue;
    if (ts < minTs) minTs = ts;
    if (ts > maxTs) maxTs = ts;
  }
  if (!Number.isFinite(minTs) || !Number.isFinite(maxTs)) {
    return formatPosterDate(new Date());
  }
  const startStr = formatPosterDate(new Date(minTs));
  const endStr = formatPosterDate(new Date(maxTs));
  return startStr === endStr ? startStr : `${startStr} - ${endStr}`;
}

function renderTracksPosterDataUrl(params: {
  entries: TrackEntry[];
  columns: ColumnOption;
  titleText: string;
  distanceNumText: string;
  brandText: string;
  dateRangeText: string;
  isDark?: boolean;
}): string | null {
  const {
    entries,
    columns,
    titleText,
    distanceNumText,
    brandText,
    dateRangeText,
    isDark: isDarkParam,
  } = params;
  if (entries.length === 0) return null;

  const rootStyle = getComputedStyle(document.documentElement);
  const accentHex = rootStyle.getPropertyValue('--accent').trim() || '#FC4C02';
  const accentLight = rootStyle.getPropertyValue('--accent-light').trim() || accentHex;
  const accentDark = rootStyle.getPropertyValue('--accent-dark').trim() || accentHex;
  const isDark = isDarkParam ?? document.documentElement.classList.contains('dark');

  const cols = Math.max(1, Math.min(columns, entries.length));
  const rows = Math.ceil(entries.length / cols);

  const outerPad = 56;
  const headerGapBottom = 38;
  const footerGapTop = 38;
  const colGap = cols === 1 ? 0 : cols >= 5 ? 30 : cols === 4 ? 34 : cols === 3 ? 38 : 44;
  const rowGap = cols >= 5 ? 36 : cols === 4 ? 38 : cols === 3 ? 42 : 46;

  const posterWidth = cols === 1 ? 640 : 960;
  const gridWidth = posterWidth - outerPad * 2;
  const cellWidth = (gridWidth - colGap * (cols - 1)) / cols;
  const boxW = cellWidth;
  const boxH = Math.round(boxW * (cols === 1 ? 0.68 : cols === 2 ? 0.76 : 0.8));
  const thumbHeight = boxH;
  const tileRadius = cols === 1 ? 22 : cols >= 5 ? 14 : cols === 4 ? 16 : 18;
  const tilePadX = cols === 1 ? 32 : cols >= 5 ? 15 : cols === 4 ? 18 : 22;
  const tilePadY = cols === 1 ? 26 : cols >= 5 ? 13 : cols === 4 ? 16 : 19;
  const distFontSize = cols >= 5 ? 14 : cols === 4 ? 16 : cols === 3 ? 18 : 20;
  const dateFontSize = cols >= 5 ? 11.5 : cols === 4 ? 13 : cols === 3 ? 14 : 15;
  const textAreaGap = cols >= 5 ? 12 : 15;
  const lineSpacing = cols >= 5 ? 19 : 23;
  const cellHeight = thumbHeight + textAreaGap + distFontSize + lineSpacing + 4;

  // Measure header ascent so visual top margin strictly equals outerPad
  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) return null;
  const titleFont = '800 40px "Plus Jakarta Sans", "Noto Sans SC", system-ui, sans-serif';
  mCtx.font = titleFont;
  const titleMetrics = mCtx.measureText(titleText);
  const titleAscent = titleMetrics.actualBoundingBoxAscent > 0 ? titleMetrics.actualBoundingBoxAscent : 32;
  const titleDescent = titleMetrics.actualBoundingBoxDescent > 0 ? titleMetrics.actualBoundingBoxDescent : 6;

  const contentX = outerPad;
  const rightX = contentX + gridWidth;
  const headerBaselineY = outerPad + titleAscent;
  const gridStartY = headerBaselineY + titleDescent + headerGapBottom;
  const gridHeight = rows * cellHeight + Math.max(0, rows - 1) * rowGap;
  const footerTopY = gridStartY + gridHeight + footerGapTop;
  const logoSize = 28;
  const posterHeight = Math.ceil(footerTopY + logoSize + outerPad);

  const distFont = `700 ${distFontSize}px "Plus Jakarta Sans", "Noto Sans SC", system-ui, sans-serif`;
  const dateFont = `500 ${dateFontSize}px "Plus Jakarta Sans", "Noto Sans SC", system-ui, sans-serif`;

  // Keep canvas safely within browser max pixel dimensions
  const dpr = posterHeight > 4000 ? 1 : 2;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(posterWidth * dpr);
  canvas.height = Math.round(posterHeight * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.scale(dpr, dpr);

  // Clean poster canvas matching chosen style
  if (isDark) {
    const bgGrad = ctx.createLinearGradient(0, 0, posterWidth, posterHeight);
    bgGrad.addColorStop(0, '#0F151E');
    bgGrad.addColorStop(0.5, '#121923');
    bgGrad.addColorStop(1, '#0E131B');
    ctx.fillStyle = bgGrad;
  } else {
    ctx.fillStyle = '#FFFFFF';
  }
  ctx.fillRect(0, 0, posterWidth, posterHeight);

  // Header baseline: Large bold "骑行日记" at contentX | Total distance at rightX
  ctx.fillStyle = isDark ? '#F8FAFC' : '#111827';
  ctx.font = titleFont;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillText(titleText, contentX, headerBaselineY);

  ctx.textAlign = 'right';
  const unitFont = '700 19px "Plus Jakarta Sans", "Noto Sans SC", system-ui, sans-serif';
  const numFont = '800 38px "Plus Jakarta Sans", "Noto Sans SC", system-ui, sans-serif';

  ctx.font = unitFont;
  ctx.fillStyle = isDark ? '#CBD5E1' : '#334155';
  const unitText = 'km';
  const unitWidth = ctx.measureText(unitText).width;
  ctx.fillText(unitText, rightX, headerBaselineY);

  ctx.font = numFont;
  ctx.fillStyle = isDark ? '#F8FAFC' : '#111827';
  ctx.fillText(distanceNumText, rightX - unitWidth - 6, headerBaselineY);

  // Uniform subtle rounded track tiles with 100% proportional isotropic (等比缩放) track drawing
  const innerBoxW = Math.max(20, boxW - tilePadX * 2);
  const innerBoxH = Math.max(20, boxH - tilePadY * 2);

  entries.forEach((entry, index) => {
    const col = index % cols;
    const row = Math.floor(index / cols);
    const cellX = contentX + col * (cellWidth + colGap);
    const cellY = gridStartY + row * (cellHeight + rowGap);
    const pts = entry.track.points;

    drawRoundedRect(ctx, cellX, cellY, boxW, boxH, tileRadius);
    ctx.fillStyle = isDark ? 'rgba(255, 255, 255, 0.045)' : '#F5F7FA';
    ctx.fill();

    if (pts.length >= 2) {
      let minPtX = Infinity;
      let maxPtX = -Infinity;
      let minPtY = Infinity;
      let maxPtY = -Infinity;
      for (const pt of pts) {
        if (pt.x < minPtX) minPtX = pt.x;
        if (pt.x > maxPtX) maxPtX = pt.x;
        if (pt.y < minPtY) minPtY = pt.y;
        if (pt.y > maxPtY) maxPtY = pt.y;
      }
      const routeW = Math.max(1e-3, maxPtX - minPtX);
      const routeH = Math.max(1e-3, maxPtY - minPtY);
      const scale = Math.min(innerBoxW / routeW, innerBoxH / routeH);
      const drawnW = routeW * scale;
      const drawnH = routeH * scale;
      const offsetX = cellX + (boxW - drawnW) / 2;
      const offsetY = cellY + (boxH - drawnH) / 2;

      ctx.save();
      ctx.beginPath();
      pts.forEach((pt, idx) => {
        const px = offsetX + (pt.x - minPtX) * scale;
        const py = offsetY + (pt.y - minPtY) * scale;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.strokeStyle = accentHex;
      ctx.lineWidth = cols === 1 ? 3.4 : cols >= 5 ? 2.2 : cols === 4 ? 2.5 : 2.8;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();
    }

    const distLabel = formatDistanceKm(entry.distanceMeters);
    const shortDate = formatPosterCellDate(entry.ride);
    const distY = cellY + thumbHeight + textAreaGap;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillStyle = isDark ? '#F1F5F9' : '#111827';
    ctx.font = distFont;
    ctx.fillText(distLabel, cellX, distY);

    if (shortDate) {
      ctx.fillStyle = isDark ? '#8B9BB0' : '#64748B';
      ctx.font = dateFont;
      ctx.fillText(shortDate, cellX, distY + distFontSize + 5);
    }
  });

  // Footer: Bottom-left App Logo + App Name aligned to contentX | Bottom-right Ride Date Range aligned to rightX
  const logoCenterY = footerTopY + logoSize / 2;

  ctx.save();
  ctx.translate(contentX, footerTopY);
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

  ctx.fillStyle = isDark ? '#F1F5F9' : '#111827';
  ctx.font = '700 15px "Plus Jakarta Sans", "Noto Sans SC", system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(brandText, contentX + logoSize + 10, logoCenterY);

  ctx.fillStyle = isDark ? '#94A3B8' : '#64748B';
  ctx.font = '600 13.5px "Plus Jakarta Sans", "Noto Sans SC", system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(dateRangeText, rightX, logoCenterY);

  return canvas.toDataURL('image/png');
}

export function RideTrackGallery({
  rides,
  lang,
  t,
  onInspectRide,
}: RideTrackGalleryProps) {
  const [columns, setColumns] = useState<ColumnOption>(3);
  const [monthScope, setMonthScope] = useState<string>('all');
  const [countMode, setCountMode] = useState<number | 'all'>(6);
  const [isSavingPoster, setIsSavingPoster] = useState(false);
  const [isSharingPoster, setIsSharingPoster] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<'saved' | 'error' | null>(null);
  const [isMonthMenuOpen, setIsMonthMenuOpen] = useState(false);
  const monthMenuRef = useRef<HTMLDivElement | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const [posterPreview, setPosterPreview] = useState<{
    dataUrl: string;
    fileName: string;
  } | null>(null);
  const [posterDarkMode, setPosterDarkMode] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : false
  );
  const [excludedPosterIds, setExcludedPosterIds] = useState<Set<string>>(() => new Set());
  const [showEyeIcons, setShowEyeIcons] = useState(false);
  const [isStitchMode, setIsStitchMode] = useState(false);
  const [selectedStitchIds, setSelectedStitchIds] = useState<string[]>([]);
  const [stitchedRidePreview, setStitchedRidePreview] = useState<{
    ride: RideRecord;
    geometry: StitchGeometryResult;
  } | null>(null);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isMonthMenuOpen) return;
    const handlePointerDownOutside = (e: PointerEvent) => {
      if (monthMenuRef.current && !monthMenuRef.current.contains(e.target as Node)) {
        setIsMonthMenuOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsMonthMenuOpen(false);
    };
    window.addEventListener('pointerdown', handlePointerDownOutside);
    window.addEventListener('keydown', handleEscape);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDownOutside);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [isMonthMenuOpen]);

  const allTrackEntries = useMemo(() => {
    const entries: TrackEntry[] = [];
    for (const ride of rides) {
      const validPoints = extractValidGpsPoints(ride.parsedData?.gpsTrack);
      const track = projectTrackToSvg(validPoints);
      if (!track) continue;

      entries.push({
        ride,
        monthKey: parseRideMonthKey(ride) ?? 'unknown',
        track,
        distanceMeters: ride.parsedData?.distanceMeters ?? ride.distanceMeters ?? null,
        ascentMeters: ride.parsedData?.totalAscentMeters ?? 0,
        movingTimeSeconds: ride.parsedData?.movingTimeSeconds ?? ride.movingTimeSeconds ?? 0,
      });
    }
    return entries;
  }, [rides]);

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    for (const item of allTrackEntries) {
      if (item.monthKey !== 'unknown') set.add(item.monthKey);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [allTrackEntries]);

  const scopedEntries = useMemo(() => {
    if (monthScope === 'all') return allTrackEntries;
    return allTrackEntries.filter((entry) => entry.monthKey === monthScope);
  }, [allTrackEntries, monthScope]);

  const totalCount = scopedEntries.length;
  const effectiveCount =
    totalCount === 0
      ? 0
      : countMode === 'all'
      ? totalCount
      : Math.min(Math.max(1, countMode), totalCount);

  const visibleEntries = useMemo(
    () => scopedEntries.slice(0, effectiveCount),
    [effectiveCount, scopedEntries]
  );

  const posterEntries = useMemo(
    () => visibleEntries.filter((entry) => !excludedPosterIds.has(entry.ride.id)),
    [visibleEntries, excludedPosterIds]
  );

  const toggleExcludedFromPoster = (rideId: string) => {
    setExcludedPosterIds((prev) => {
      const next = new Set(prev);
      if (next.has(rideId)) {
        next.delete(rideId);
      } else {
        next.add(rideId);
      }
      return next;
    });
  };

  const trackRideById = useMemo(() => {
    const map = new Map<string, RideRecord>();
    for (const entry of allTrackEntries) {
      map.set(entry.ride.id, entry.ride);
    }
    return map;
  }, [allTrackEntries]);

  const selectedStitchRides = useMemo(
    () =>
      selectedStitchIds
        .map((id) => trackRideById.get(id))
        .filter((r): r is RideRecord => Boolean(r)),
    [selectedStitchIds, trackRideById]
  );

  const stitchValidation = useMemo(
    () => validateAndOrderStitchRides(selectedStitchRides),
    [selectedStitchRides]
  );

  const handleToggleStitchSelection = (rideId: string) => {
    setSelectedStitchIds((prev) => {
      if (prev.includes(rideId)) {
        return prev.filter((id) => id !== rideId);
      }
      if (prev.length >= MAX_STITCH_COUNT) {
        return prev;
      }
      return [...prev, rideId];
    });
  };

  const handleEnterStitchMode = () => {
    setIsStitchMode(true);
    setSelectedStitchIds([]);
  };

  const handleExitStitchMode = () => {
    setIsStitchMode(false);
    setSelectedStitchIds([]);
  };

  const handleConfirmStitch = () => {
    if (!stitchValidation.canStitch || stitchValidation.orderedRides.length < 2) return;
    const merged = mergeStitchedRides(stitchValidation.orderedRides, lang);
    const geometry = analyzeStitchedSegments(stitchValidation.orderedRides);
    setStitchedRidePreview({ ride: merged, geometry });
  };

  const isShowingAll = totalCount > 0 && (countMode === 'all' || effectiveCount >= totalCount);

  const handleDecrease = () => {
    if (totalCount === 0) return;
    const base = countMode === 'all' ? totalCount : Math.min(countMode, totalCount);
    setCountMode(Math.max(1, base - 1));
  };

  const handleIncrease = () => {
    if (totalCount === 0) return;
    const base = countMode === 'all' ? totalCount : Math.min(countMode, totalCount);
    const next = Math.min(totalCount, base + 1);
    setCountMode(next >= totalCount ? 'all' : next);
  };

  const formatMonthLabel = (key: string) => {
    const [yStr, mStr] = key.split('-');
    const y = Number(yStr);
    const m = Number(mStr);
    if (!Number.isFinite(y) || !Number.isFinite(m)) return key;
    return t.activities.tracksMonthOption(y, m);
  };

  const buildPosterDataUrl = (isDarkOverride: boolean): string | null => {
    if (posterEntries.length === 0) return null;
    let totalMeters = 0;
    for (const entry of posterEntries) {
      totalMeters += entry.distanceMeters ?? 0;
    }

    const titleText = t.activities.tracksPosterHeading;
    const distanceNumText = (totalMeters / 1000).toFixed(1);
    const dateRangeText = getPosterDateRangeText(posterEntries);

    return renderTracksPosterDataUrl({
      entries: posterEntries,
      columns,
      titleText,
      distanceNumText,
      brandText: t.appName,
      dateRangeText,
      isDark: isDarkOverride,
    });
  };

  const handleSavePoster = () => {
    const dataUrl = buildPosterDataUrl(posterDarkMode);
    if (!dataUrl) return;

    const fileName = `ridesync-tracks-${monthScope}-${posterEntries.length}.png`;
    setSaveFeedback(null);
    setPosterPreview({ dataUrl, fileName });
  };

  const handleTogglePosterDarkMode = () => {
    const nextDark = !posterDarkMode;
    setPosterDarkMode(nextDark);
    const nextUrl = buildPosterDataUrl(nextDark);
    if (nextUrl && posterPreview) {
      setPosterPreview({ ...posterPreview, dataUrl: nextUrl });
    }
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
        t.activities.tracksPosterTitle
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

  const gridColsClass =
    columns === 2
      ? 'grid-cols-2 gap-3'
      : columns === 3
      ? 'grid-cols-3 gap-2.5'
      : columns === 4
      ? 'grid-cols-4 gap-2'
      : 'grid-cols-5 gap-1.5';

  const cardChromeClass = isStitchMode
    ? columns === 2
      ? 'rounded-[22px] px-3 pt-[30px] pb-3'
      : columns === 3
      ? 'rounded-[18px] px-2.5 pt-[26px] pb-2.5'
      : columns === 4
      ? 'rounded-[16px] px-2 pt-[22px] pb-2'
      : 'rounded-[14px] px-1.5 pt-[20px] pb-1.5'
    : showEyeIcons
    ? columns === 2
      ? 'rounded-[22px] px-3 pt-5 pb-3'
      : columns === 3
      ? 'rounded-[18px] px-2.5 pt-4.5 pb-2.5'
      : columns === 4
      ? 'rounded-[16px] px-2 pt-4 pb-2'
      : 'rounded-[14px] px-1.5 pt-3.5 pb-1.5'
    : columns === 2
    ? 'rounded-[22px] p-3'
    : columns === 3
    ? 'rounded-[18px] p-2.5'
    : columns === 4
    ? 'rounded-[16px] p-2'
    : 'rounded-[14px] p-1.5';

  const thumbRadiusClass =
    columns >= 4 ? 'rounded-xl' : 'rounded-2xl';

  const distanceTextClass =
    columns === 2
      ? 'mt-2.5 text-sm sm:text-[15px]'
      : columns === 3
      ? 'mt-2 text-xs sm:text-sm'
      : columns === 4
      ? 'mt-1.5 text-[11px] sm:text-xs'
      : 'mt-1 text-[10px] sm:text-[11px]';

  return (
    <>
      <section className="space-y-3.5">
        {/* Row 1: Title + Total | Month Filter */}
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-baseline gap-2">
            <h3 className="text-base sm:text-lg font-bold tracking-tight text-[#111827] dark:text-white">
              {t.activities.tracksTitle}
            </h3>
            <span className="tabular-nums text-xs sm:text-sm font-medium text-slate-500 dark:text-slate-400">
              {totalCount}
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {totalCount > 0 && !isStitchMode && (
              <div className="inline-flex items-center gap-1.5">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap">
                  {t.activities.tracksEyeToggle}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={showEyeIcons}
                  aria-label={t.activities.tracksEyeToggle}
                  onClick={() => setShowEyeIcons((prev) => !prev)}
                  className={`w-9 h-5 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${
                    showEyeIcons
                      ? 'bg-[var(--accent)]'
                      : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`block w-4 h-4 rounded-full bg-white shadow-xs transition-transform ${
                      showEyeIcons ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            )}

            {availableMonths.length > 0 && (
              <div ref={monthMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setIsMonthMenuOpen((prev) => !prev)}
                  aria-haspopup="listbox"
                  aria-expanded={isMonthMenuOpen}
                  className={`min-h-[34px] pl-3.5 pr-3 py-1 rounded-full bg-white/95 dark:bg-[#14181F] border text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shadow-[0_2px_8px_rgba(15,23,42,0.04)] dark:shadow-none ${
                    isMonthMenuOpen
                      ? 'border-[rgb(var(--accent-rgb)/0.55)] ring-2 ring-[rgb(var(--accent-rgb)/0.2)]'
                      : 'border-slate-200/90 dark:border-slate-800 hover:border-[rgb(var(--accent-rgb)/0.4)]'
                  }`}
                >
                  <span>
                    {monthScope === 'all'
                      ? t.activities.tracksAllMonths
                      : formatMonthLabel(monthScope)}
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-slate-500 dark:text-slate-400 transition-transform duration-200 ${
                      isMonthMenuOpen ? 'rotate-180' : ''
                    }`}
                    strokeWidth={2.2}
                  />
                </button>

                <AnimatePresence>
                  {isMonthMenuOpen && (
                    <motion.div
                      role="listbox"
                      initial={{ opacity: 0, y: -6, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -4, scale: 0.96 }}
                      transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                      className="absolute right-0 top-full mt-2 z-30 min-w-[144px] max-h-[260px] overflow-y-auto p-1.5 rounded-2xl bg-white/96 dark:bg-[#161B23]/96 backdrop-blur-xl border border-black/[0.07] dark:border-slate-700/80 shadow-[0_14px_38px_rgba(15,23,42,0.14)] dark:shadow-[0_18px_44px_rgba(0,0,0,0.55)] space-y-0.5"
                    >
                      <button
                        type="button"
                        role="option"
                        aria-selected={monthScope === 'all'}
                        onClick={() => {
                          setMonthScope('all');
                          setIsMonthMenuOpen(false);
                        }}
                        className={`w-full px-3 py-2 rounded-xl text-left text-xs flex items-center justify-between gap-3 transition-colors cursor-pointer whitespace-nowrap ${
                          monthScope === 'all'
                            ? 'bg-[rgb(var(--accent-rgb)/0.12)] text-[var(--accent)] font-semibold'
                            : 'font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100/90 dark:hover:bg-slate-800/80'
                        }`}
                      >
                        <span>{t.activities.tracksAllMonths}</span>
                        {monthScope === 'all' && <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={2.4} />}
                      </button>

                      {availableMonths.map((key) => {
                        const selected = monthScope === key;
                        return (
                          <button
                            key={key}
                            type="button"
                            role="option"
                            aria-selected={selected}
                            onClick={() => {
                              setMonthScope(key);
                              setIsMonthMenuOpen(false);
                            }}
                            className={`w-full px-3 py-2 rounded-xl text-left text-xs flex items-center justify-between gap-3 transition-colors cursor-pointer whitespace-nowrap ${
                              selected
                                ? 'bg-[rgb(var(--accent-rgb)/0.12)] text-[var(--accent)] font-semibold'
                                : 'font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100/90 dark:hover:bg-slate-800/80'
                            }`}
                          >
                            <span>{formatMonthLabel(key)}</span>
                            {selected && <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={2.4} />}
                          </button>
                        );
                      })}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}
          </div>
        </div>

        {/* Row 2: Columns Per Row Selector (Left) | Track Display Count Controls (Right) */}
        {totalCount > 0 && (
          <div className="flex items-center justify-between gap-2 overflow-x-auto no-scrollbar">
            {/* Columns-per-row selector: 2列 / 3列 / 4列 / 5列 */}
            <div
              className="inline-flex items-center p-0.5 rounded-xl bg-slate-200/70 dark:bg-slate-800/80 shrink-0"
              role="group"
              aria-label={t.activities.tracksColsLabel}
            >
              {COLUMN_OPTIONS.map((col) => (
                <button
                  key={col}
                  type="button"
                  onClick={() => setColumns(col)}
                  className={`min-h-[30px] px-2 sm:px-2.5 py-1 rounded-lg text-[11px] sm:text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    columns === col
                      ? 'bg-white dark:bg-[#14181F] text-[#111827] dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {col}
                  {t.activities.tracksColsUnit}
                </button>
              ))}
            </div>

            {/* Track Count Stepper + All */}
            <div className="flex items-center gap-1.5 shrink-0">
              <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-200/70 dark:bg-slate-800/80">
                <button
                  type="button"
                  onClick={handleDecrease}
                  disabled={effectiveCount <= 1}
                  aria-label={t.activities.tracksDecrease}
                  className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-white/80 dark:hover:bg-[#14181F] disabled:opacity-35 transition-colors cursor-pointer disabled:cursor-not-allowed"
                >
                  <AppIcon name="remove" className="text-[16px]" />
                </button>

                <input
                  type="number"
                  min={1}
                  max={totalCount}
                  value={effectiveCount}
                  aria-label={t.activities.tracksCountLabel}
                  onChange={(e) => {
                    const raw = Number.parseInt(e.target.value, 10);
                    if (!Number.isNaN(raw)) {
                      const clamped = Math.min(totalCount, Math.max(1, raw));
                      setCountMode(clamped >= totalCount ? 'all' : clamped);
                    }
                  }}
                  className="w-8 h-7 sm:h-8 bg-transparent text-center text-xs font-bold tabular-nums text-[#111827] dark:text-white focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />

                <button
                  type="button"
                  onClick={handleIncrease}
                  disabled={effectiveCount >= totalCount}
                  aria-label={t.activities.tracksIncrease}
                  className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-white/80 dark:hover:bg-[#14181F] disabled:opacity-35 transition-colors cursor-pointer disabled:cursor-not-allowed"
                >
                  <AppIcon name="add" className="text-[16px]" />
                </button>
              </div>

              <button
                type="button"
                onClick={() =>
                  setCountMode((prev) => (prev === 'all' ? Math.min(6, totalCount) : 'all'))
                }
                className={`min-h-[32px] sm:min-h-[34px] px-2.5 sm:px-3 py-1 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  isShowingAll
                    ? 'bg-[var(--accent)] text-white shadow-sm'
                    : 'bg-slate-200/70 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {t.activities.tracksAll}
              </button>
            </div>
          </div>
        )}

        {/* Stitch Selection Live Status Banner (above grid when active) */}
        {isStitchMode && totalCount > 0 && (
          <div className="px-3.5 py-2.5 rounded-2xl bg-white/95 dark:bg-[#14181F] border border-slate-200/80 dark:border-slate-800/90 flex items-center justify-between gap-2.5">
            <div className="min-w-0 flex items-center gap-2 text-xs">
              <span className="font-bold tabular-nums text-[var(--accent)] shrink-0">
                {t.activities.tracksStitchSelectedCount(selectedStitchRides.length)}
              </span>
              <span className="text-slate-300 dark:text-slate-600 shrink-0" aria-hidden="true">
                ·
              </span>
              <span
                className={`truncate font-medium ${
                  selectedStitchRides.length >= 2 && !stitchValidation.canStitch
                    ? 'text-rose-600 dark:text-rose-400'
                    : selectedStitchRides.length >= 2 && stitchValidation.canStitch
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {selectedStitchRides.length === 0
                  ? t.activities.tracksStitchSelectTip
                  : selectedStitchRides.length === 1
                  ? t.activities.tracksStitchNeedMore
                  : stitchValidation.canStitch && stitchValidation.maxGapMeters !== null
                  ? t.activities.tracksStitchGapOk(
                      formatGapDistance(stitchValidation.maxGapMeters, lang)
                    )
                  : stitchValidation.reason === 'missing_gps'
                  ? t.activities.tracksStitchNoGps
                  : stitchValidation.maxGapMeters !== null
                  ? t.activities.tracksStitchGapTooFar(
                      formatGapDistance(stitchValidation.maxGapMeters, lang)
                    )
                  : t.activities.tracksStitchSelectTip}
              </span>
            </div>

            <button
              type="button"
              onClick={handleExitStitchMode}
              className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t.activities.tracksStitchCancel}
            </button>
          </div>
        )}

        {/* Track Cards Grid */}
        {totalCount === 0 ? (
          <div className="p-8 rounded-[24px] bg-white/95 dark:bg-[#14181F] border border-white/90 dark:border-slate-800/90 shadow-[0_6px_22px_rgba(15,23,42,0.04)] dark:shadow-none text-center">
            <p className="text-xs sm:text-sm font-medium text-slate-500 dark:text-slate-400">
              {t.activities.tracksEmpty}
            </p>
          </div>
        ) : (
          <div className={`grid ${gridColsClass}`}>
            {visibleEntries.map(({ ride, track, distanceMeters }) => {
              const title = formatRideDisplayTitle(ride, lang);
              const isExcluded = !isStitchMode && excludedPosterIds.has(ride.id);
              const isStitchSelected = isStitchMode && selectedStitchIds.includes(ride.id);
              const isStitchCapReached =
                isStitchMode &&
                !isStitchSelected &&
                selectedStitchIds.length >= MAX_STITCH_COUNT;

              const eyeBtnClass =
                columns === 5
                  ? 'top-0.5 right-1 p-0.5'
                  : columns === 4
                  ? 'top-0.5 right-1.5 p-0.5'
                  : columns === 3
                  ? 'top-1 right-2 p-0.5'
                  : 'top-1 right-2.5 p-0.5';
              const eyeIconClass =
                columns === 5
                  ? 'w-2.5 h-2.5'
                  : columns === 4
                  ? 'w-[11px] h-[11px]'
                  : columns === 3
                  ? 'w-3 h-3'
                  : 'w-3.5 h-3.5';

              const checkboxPosClass =
                columns === 5
                  ? 'top-1.5 right-2'
                  : columns === 4
                  ? 'top-2 right-2.5'
                  : columns === 3
                  ? 'top-2 right-3'
                  : 'top-2.5 right-3.5';
              const checkboxBoxClass =
                columns === 5
                  ? 'w-3 h-3 rounded-[4px]'
                  : columns === 4
                  ? 'w-3.5 h-3.5 rounded-[4px]'
                  : columns === 3
                  ? 'w-[15px] h-[15px] rounded-[5px]'
                  : 'w-[17px] h-[17px] rounded-[5px]';
              const checkboxCheckClass =
                columns === 5 ? 'w-2 h-2' : columns === 4 ? 'w-2.5 h-2.5' : 'w-3 h-3';

              return (
                <div key={ride.id} className="relative group">
                  <button
                    type="button"
                    role={isStitchMode ? 'checkbox' : undefined}
                    aria-checked={isStitchMode ? isStitchSelected : undefined}
                    aria-disabled={isStitchCapReached ? true : undefined}
                    disabled={isStitchCapReached}
                    onClick={() =>
                      isStitchMode
                        ? handleToggleStitchSelection(ride.id)
                        : onInspectRide(ride)
                    }
                    title={isStitchCapReached ? t.activities.tracksStitchMaxTip : title}
                    className={`w-full bg-white/95 dark:bg-[#14181F] border shadow-[0_6px_20px_rgba(15,23,42,0.04)] dark:shadow-none flex flex-col items-center text-center transition-all active:scale-[0.98] ${
                      isStitchSelected
                        ? 'border-[var(--accent)] ring-2 ring-[rgb(var(--accent-rgb)/0.35)] cursor-pointer'
                        : isStitchCapReached
                        ? 'border-white/90 dark:border-slate-800/90 opacity-50 cursor-not-allowed'
                        : 'border-white/90 dark:border-slate-800/90 hover:border-[rgb(var(--accent-rgb)/0.45)] dark:hover:border-[rgb(var(--accent-rgb)/0.45)] cursor-pointer'
                    } ${cardChromeClass}`}
                  >
                    <div
                      className={`w-full aspect-[5/4] bg-slate-50/90 dark:bg-[#0F1319] flex items-center justify-center overflow-hidden transition-opacity ${thumbRadiusClass} ${
                        isExcluded ? 'opacity-70' : ''
                      }`}
                    >
                      <svg
                        viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
                        className={`w-full h-full ${
                          isExcluded ? 'text-slate-400 dark:text-slate-600' : ''
                        }`}
                        fill="none"
                        aria-hidden="true"
                      >
                        <path
                          d={track.pathD}
                          stroke={
                            isExcluded ? 'rgba(148, 163, 184, 0.24)' : 'rgb(var(--accent-rgb) / 0.2)'
                          }
                          strokeWidth={columns >= 4 ? '7' : '6'}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                        <path
                          d={track.pathD}
                          stroke={isExcluded ? 'currentColor' : 'var(--accent)'}
                          strokeWidth={columns >= 4 ? '3.1' : '2.6'}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                        <circle
                          cx={track.start.x}
                          cy={track.start.y}
                          r={columns >= 4 ? '3.1' : '2.8'}
                          fill={isExcluded ? 'currentColor' : '#10B981'}
                        />
                        <circle
                          cx={track.end.x}
                          cy={track.end.y}
                          r={columns >= 4 ? '3.1' : '2.8'}
                          fill={isExcluded ? 'currentColor' : 'var(--accent)'}
                        />
                      </svg>
                    </div>

                    <div
                      className={`max-w-full truncate font-extrabold tabular-nums tracking-tight whitespace-nowrap transition-colors ${distanceTextClass} ${
                        isExcluded
                          ? 'text-slate-400 dark:text-slate-500'
                          : 'text-[#111827] dark:text-white'
                      }`}
                    >
                      {columns === 5 && distanceMeters !== null && distanceMeters !== undefined
                        ? `${(distanceMeters / 1000).toFixed(1)} km`
                        : formatDistanceKm(distanceMeters)}
                    </div>

                    {isStitchMode && (
                      <span
                        aria-hidden="true"
                        className={`pointer-events-none absolute z-10 flex items-center justify-center border transition-colors ${checkboxPosClass} ${checkboxBoxClass} ${
                          isStitchSelected
                            ? 'bg-[var(--accent)] border-[var(--accent)] text-white shadow-xs'
                            : 'bg-white/95 dark:bg-[#14181F]/95 border-slate-300 dark:border-slate-600 text-transparent'
                        }`}
                      >
                        <Check className={checkboxCheckClass} strokeWidth={3} />
                      </span>
                    )}
                  </button>

                  {showEyeIcons && !isStitchMode && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleExcludedFromPoster(ride.id);
                      }}
                      aria-pressed={isExcluded}
                      aria-label={
                        lang === 'zh'
                          ? isExcluded
                            ? '恢复在截图中显示该轨迹'
                            : '不在截图中显示该轨迹'
                          : isExcluded
                          ? 'Include track in screenshot'
                          : 'Hide track from screenshot'
                      }
                      title={
                        lang === 'zh'
                          ? isExcluded
                            ? '点击恢复在截图中显示'
                            : '点击隐藏（不保存进截图）'
                          : isExcluded
                          ? 'Click to include in screenshot'
                          : 'Click to exclude from screenshot'
                      }
                      className={`absolute z-10 flex items-center justify-center bg-transparent border-0 transition-colors cursor-pointer ${eyeBtnClass} ${
                        isExcluded
                          ? 'text-slate-300 dark:text-slate-600 hover:text-slate-500 dark:hover:text-slate-400'
                          : 'text-slate-400 dark:text-slate-500 hover:text-[var(--accent)]'
                      }`}
                    >
                      {isExcluded ? (
                        <EyeOff className={eyeIconClass} strokeWidth={2} />
                      ) : (
                        <Eye className={eyeIconClass} strokeWidth={2} />
                      )}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Bottom Primary Actions: Save Screenshot + Track Stitch below it */}
        {totalCount > 0 && !isStitchMode && (
          <div className="space-y-2.5">
            <button
              type="button"
              disabled={posterEntries.length === 0}
              onClick={handleSavePoster}
              className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] active:scale-[0.99] disabled:opacity-45 disabled:cursor-not-allowed text-white text-sm font-semibold flex items-center justify-center shadow-[0_6px_18px_rgb(var(--accent-rgb)/0.22)] transition-all cursor-pointer"
            >
              <span>{t.activities.tracksSavePoster}</span>
            </button>

            <button
              type="button"
              disabled={totalCount < 2}
              onClick={handleEnterStitchMode}
              className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-white/95 dark:bg-[#14181F] hover:border-[rgb(var(--accent-rgb)/0.45)] active:scale-[0.99] disabled:opacity-45 disabled:cursor-not-allowed border border-slate-200/90 dark:border-slate-800 text-[#111827] dark:text-white text-sm font-semibold flex items-center justify-center shadow-[0_2px_10px_rgba(15,23,42,0.04)] dark:shadow-none transition-all cursor-pointer"
            >
              <span>{t.activities.tracksStitch}</span>
            </button>
          </div>
        )}

        {/* Stitch Mode Bottom Action & Real-Time Endpoint Validation Bar */}
        {totalCount > 0 && isStitchMode && (
          <div className="space-y-2.5">
            {selectedStitchRides.length >= 2 && (
              <div
                className={`px-4 py-3 rounded-2xl border text-xs font-medium flex items-center gap-2 ${
                  stitchValidation.canStitch
                    ? 'bg-emerald-50/90 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300'
                    : 'bg-rose-50/90 dark:bg-rose-950/25 border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300'
                }`}
              >
                {stitchValidation.canStitch ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={2.2} />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={2.2} />
                )}
                <span>
                  {stitchValidation.canStitch && stitchValidation.maxGapMeters !== null
                    ? t.activities.tracksStitchGapOk(
                        formatGapDistance(stitchValidation.maxGapMeters, lang)
                      )
                    : stitchValidation.reason === 'missing_gps'
                    ? t.activities.tracksStitchNoGps
                    : stitchValidation.maxGapMeters !== null
                    ? t.activities.tracksStitchGapTooFar(
                        formatGapDistance(stitchValidation.maxGapMeters, lang)
                      )
                    : t.activities.tracksStitchSelectTip}
                </span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleExitStitchMode}
                className="min-h-[48px] px-4 py-3 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-sm font-semibold flex items-center justify-center transition-colors cursor-pointer"
              >
                <span>{t.activities.tracksStitchCancel}</span>
              </button>

              <button
                type="button"
                disabled={!stitchValidation.canStitch || selectedStitchRides.length < 2}
                onClick={handleConfirmStitch}
                className="min-h-[48px] px-4 py-3 rounded-2xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] active:scale-[0.99] disabled:opacity-45 disabled:cursor-not-allowed text-white text-sm font-semibold flex items-center justify-center shadow-[0_6px_18px_rgb(var(--accent-rgb)/0.22)] transition-all cursor-pointer"
              >
                <span>{t.activities.tracksStitchConfirm}</span>
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Generated Poster Screenshot Preview Modal */}
      {posterPreview && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPosterPreview(null)}
        >
          <div
            className="w-full max-w-lg rounded-[28px] bg-white dark:bg-[#14181F] border border-white/20 dark:border-slate-800 shadow-2xl p-4 sm:p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <h4 className="text-sm sm:text-base font-bold text-[#111827] dark:text-white truncate">
                {t.activities.tracksPosterTitle}
              </h4>
              <div className="flex items-center gap-3 shrink-0">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    {t.activities.tracksPosterDarkMode}
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={posterDarkMode}
                    aria-label={t.activities.tracksPosterDarkMode}
                    onClick={handleTogglePosterDarkMode}
                    className={`w-10 h-6 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${
                      posterDarkMode
                        ? 'bg-[var(--accent)]'
                        : 'bg-slate-300 dark:bg-slate-700'
                    }`}
                  >
                    <span
                      className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                        posterDarkMode ? 'translate-x-4' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setPosterPreview(null)}
                  aria-label={t.activities.tracksPosterClose}
                  className="w-8 h-8 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <AppIcon name="close" className="text-[20px]" />
                </button>
              </div>
            </div>

            <div
              className={`max-h-[65vh] overflow-y-auto rounded-2xl p-2 transition-colors ${
                posterDarkMode ? 'bg-[#0B0D10]' : 'bg-slate-100/80'
              }`}
            >
              <img
                src={posterPreview.dataUrl}
                alt={t.activities.tracksPosterTitle}
                className="w-full h-auto rounded-xl object-contain block mx-auto"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={isSavingPoster}
                onClick={() => void handleDownloadPoster()}
                className="min-h-[42px] px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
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
                className="min-h-[42px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-60 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Share2 className="w-4 h-4 shrink-0" strokeWidth={2.2} />
                <span>{t.activities.tracksPosterShare}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Stitched Ride Poster Modal (reuses detail page poster screenshot flow) */}
      {stitchedRidePreview && (
        <RidePosterModal
          ride={stitchedRidePreview.ride}
          lang={lang}
          t={t}
          initialStyle="stats_top"
          initialMetricKeys={STITCH_POSTER_METRIC_KEYS}
          resetMetricKeys={STITCH_POSTER_METRIC_KEYS}
          persistPreferences={false}
          filePrefix="stitched"
          showStartEndRings
          stitchGeometry={stitchedRidePreview.geometry}
          onClose={() => setStitchedRidePreview(null)}
        />
      )}
    </>
  );
}
