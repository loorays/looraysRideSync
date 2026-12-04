import { Check, ChevronDown, Download, Share2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AppIcon } from '@/src/components/AppIcon';
import type { Language, Translations } from '@/src/i18n/translations';
import type { GpsPoint, RideRecord } from '@/src/types/ride';
import { formatDistanceKm, formatRideDisplayTitle } from '@/src/utils/format';
import { savePosterImage, sharePosterImage } from '@/src/utils/posterExport';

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

function formatPosterDuration(seconds: number): string {
  const totalSec = Math.max(0, Math.round(seconds));
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  if (hours > 0) {
    return `${hours}h ${String(mins).padStart(2, '0')}m`;
  }
  return `${mins}m`;
}

function renderTracksPosterDataUrl(params: {
  entries: TrackEntry[];
  columns: ColumnOption;
  titleText: string;
  summaryText: string;
  distanceNumText: string;
  brandText: string;
  dateRangeText: string;
}): string | null {
  const {
    entries,
    columns,
    titleText,
    summaryText,
    distanceNumText,
    brandText,
    dateRangeText,
  } = params;
  if (entries.length === 0) return null;

  const rootStyle = getComputedStyle(document.documentElement);
  const accentHex = rootStyle.getPropertyValue('--accent').trim() || '#FC4C02';
  const accentLight = rootStyle.getPropertyValue('--accent-light').trim() || accentHex;
  const accentDark = rootStyle.getPropertyValue('--accent-dark').trim() || accentHex;
  const accentRgb = rootStyle.getPropertyValue('--accent-rgb').trim() || '252 76 2';
  const rgbParts = accentRgb.split(/\s+/).join(', ');
  const isDark = document.documentElement.classList.contains('dark');

  const cols = Math.max(2, Math.min(columns, entries.length <= 2 ? entries.length : columns));
  const rows = Math.ceil(entries.length / cols);

  const padX = 36;
  const padTop = 34;
  const padBottom = 28;
  const headerHeight = 74;
  const footerHeight = 56;
  const gridGap = cols >= 4 ? 14 : 18;

  const posterWidth = 960;
  const gridWidth = posterWidth - padX * 2;
  const cellWidth = (gridWidth - gridGap * (cols - 1)) / cols;
  const thumbAspect = SVG_HEIGHT / SVG_WIDTH;
  const thumbHeight = cellWidth * thumbAspect;
  const labelAreaHeight = cols >= 5 ? 30 : 34;
  const cellHeight = thumbHeight + labelAreaHeight + 16;

  const gridHeight = rows * cellHeight + Math.max(0, rows - 1) * gridGap;
  const posterHeight = padTop + headerHeight + gridHeight + footerHeight + padBottom;

  // Keep canvas safely within browser max pixel dimensions
  const dpr = posterHeight > 4000 ? 1 : 2;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(posterWidth * dpr);
  canvas.height = Math.round(posterHeight * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.scale(dpr, dpr);

  // Clean borderless poster background
  ctx.fillStyle = isDark ? '#14181F' : '#FFFFFF';
  ctx.fillRect(0, 0, posterWidth, posterHeight);

  const contentX = padX;
  const headerY = padTop;

  // Top-left Title
  ctx.fillStyle = isDark ? '#F8FAFC' : '#111827';
  ctx.font = '800 28px "Plus Jakarta Sans", "Noto Sans SC", system-ui, sans-serif';
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillText(titleText, contentX, headerY);

  // Top-left Summary subtitle (track count · total ascent · total duration)
  ctx.fillStyle = isDark ? '#94A3B8' : '#64748B';
  ctx.font = '600 15px "Plus Jakarta Sans", "Noto Sans SC", system-ui, sans-serif';
  ctx.fillText(summaryText, contentX, headerY + 38);

  // Top-right Large Total Distance (number + km unit only)
  const rightX = contentX + gridWidth;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'right';
  const unitFont = '700 20px "Plus Jakarta Sans", "Noto Sans SC", system-ui, sans-serif';
  const numFont = '800 40px "Plus Jakarta Sans", "Noto Sans SC", system-ui, sans-serif';
  const distanceBaselineY = headerY + 42;

  ctx.font = unitFont;
  ctx.fillStyle = isDark ? '#CBD5E1' : '#334155';
  const unitText = 'km';
  const unitWidth = ctx.measureText(unitText).width;
  ctx.fillText(unitText, rightX, distanceBaselineY);

  ctx.font = numFont;
  ctx.fillStyle = isDark ? '#F8FAFC' : '#111827';
  ctx.fillText(distanceNumText, rightX - unitWidth - 6, distanceBaselineY);

  // Grid cells
  const gridStartY = headerY + headerHeight;

  entries.forEach((entry, index) => {
    const col = index % cols;
    const row = Math.floor(index / cols);
    const cellX = contentX + col * (cellWidth + gridGap);
    const cellY = gridStartY + row * (cellHeight + gridGap);

    // Cell container
    ctx.save();
    drawRoundedRect(ctx, cellX, cellY, cellWidth, cellHeight, 20);
    ctx.fillStyle = isDark ? '#0F1319' : '#F8FAFC';
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = isDark ? 'rgba(30, 41, 59, 0.9)' : 'rgba(226, 232, 240, 0.85)';
    ctx.stroke();
    ctx.restore();

    // Map SVG track coordinates into cell thumbnail box
    const innerPad = 8;
    const drawAreaX = cellX + innerPad;
    const drawAreaY = cellY + innerPad;
    const scaleX = (cellWidth - innerPad * 2) / SVG_WIDTH;
    const scaleY = (thumbHeight - innerPad) / SVG_HEIGHT;
    const scale = Math.min(scaleX, scaleY);
    const txOffsetX = drawAreaX + ((cellWidth - innerPad * 2) - SVG_WIDTH * scale) / 2;
    const txOffsetY = drawAreaY + ((thumbHeight - innerPad) - SVG_HEIGHT * scale) / 2;

    const pts = entry.track.points;
    if (pts.length >= 2) {
      // Halo
      ctx.save();
      ctx.beginPath();
      pts.forEach((pt, idx) => {
        const px = txOffsetX + pt.x * scale;
        const py = txOffsetY + pt.y * scale;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.strokeStyle = `rgba(${rgbParts}, 0.22)`;
      ctx.lineWidth = Math.max(4, 6 * scale * 0.85);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();

      // Main route stroke
      ctx.strokeStyle = accentHex;
      ctx.lineWidth = Math.max(2, 2.7 * scale * 0.85);
      ctx.stroke();

      // Start & End dots
      const startX = txOffsetX + entry.track.start.x * scale;
      const startY = txOffsetY + entry.track.start.y * scale;
      const endX = txOffsetX + entry.track.end.x * scale;
      const endY = txOffsetY + entry.track.end.y * scale;
      const dotR = Math.max(2.2, 3 * scale * 0.8);

      ctx.beginPath();
      ctx.arc(startX, startY, dotR, 0, Math.PI * 2);
      ctx.fillStyle = '#10B981';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(endX, endY, dotR, 0, Math.PI * 2);
      ctx.fillStyle = accentHex;
      ctx.fill();
      ctx.restore();
    }

    // Distance label at bottom center of cell
    const fontSize = cols >= 5 ? 12 : cols === 4 ? 13.5 : 15;
    ctx.fillStyle = isDark ? '#F1F5F9' : '#111827';
    ctx.font = `800 ${fontSize}px "Plus Jakarta Sans", "Noto Sans SC", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      formatDistanceKm(entry.distanceMeters),
      cellX + cellWidth / 2,
      cellY + cellHeight - labelAreaHeight / 2 - 2
    );
  });

  // Footer: Bottom-left App Logo + App Name | Bottom-right Ride Date Range
  const footerTopY = gridStartY + gridHeight + 24;
  const logoSize = 28;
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
  ctx.fillText(dateRangeText, contentX + gridWidth, logoCenterY);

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

  const handleSavePoster = () => {
    if (visibleEntries.length === 0) return;
    let totalMeters = 0;
    let totalAscent = 0;
    let totalSeconds = 0;
    for (const entry of visibleEntries) {
      totalMeters += entry.distanceMeters ?? 0;
      totalAscent += entry.ascentMeters;
      totalSeconds += entry.movingTimeSeconds;
    }

    const titleText = t.activities.tracksPosterTitle;
    const distanceNumText = (totalMeters / 1000).toFixed(1);
    const summaryText = t.activities.tracksPosterSummary(
      visibleEntries.length,
      Math.round(totalAscent).toLocaleString('en-US'),
      formatPosterDuration(totalSeconds)
    );
    const dateRangeText = getPosterDateRangeText(visibleEntries);

    const dataUrl = renderTracksPosterDataUrl({
      entries: visibleEntries,
      columns,
      titleText,
      summaryText,
      distanceNumText,
      brandText: t.appName,
      dateRangeText,
    });
    if (!dataUrl) return;

    const fileName = `ridesync-tracks-${monthScope}-${visibleEntries.length}.png`;
    setSaveFeedback(null);
    setPosterPreview({ dataUrl, fileName });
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

  const cardChromeClass =
    columns === 2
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
        {/* Row 1: Title + Total | Month Filter + Save Screenshot */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-baseline gap-2">
            <h3 className="text-base sm:text-lg font-bold tracking-tight text-[#111827] dark:text-white">
              {t.activities.tracksTitle}
            </h3>
            <span className="tabular-nums text-xs sm:text-sm font-medium text-slate-500 dark:text-slate-400">
              {totalCount}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {availableMonths.length > 0 && (
              <div ref={monthMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setIsMonthMenuOpen((prev) => !prev)}
                  aria-haspopup="listbox"
                  aria-expanded={isMonthMenuOpen}
                  className={`min-h-[36px] pl-3.5 pr-3 py-1 rounded-full bg-white/95 dark:bg-[#14181F] border text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shadow-[0_2px_8px_rgba(15,23,42,0.04)] dark:shadow-none ${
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

            {totalCount > 0 && (
              <button
                type="button"
                onClick={handleSavePoster}
                className="min-h-[36px] px-3.5 py-1 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold inline-flex items-center justify-center transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-xs"
              >
                <span>{t.activities.tracksSavePoster}</span>
              </button>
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
              return (
                <button
                  key={ride.id}
                  type="button"
                  onClick={() => onInspectRide(ride)}
                  title={title}
                  className={`group bg-white/95 dark:bg-[#14181F] border border-white/90 dark:border-slate-800/90 shadow-[0_6px_20px_rgba(15,23,42,0.04)] dark:shadow-none hover:border-[rgb(var(--accent-rgb)/0.45)] dark:hover:border-[rgb(var(--accent-rgb)/0.45)] flex flex-col items-center text-center transition-all active:scale-[0.98] cursor-pointer ${cardChromeClass}`}
                >
                  <div
                    className={`w-full aspect-[5/4] bg-slate-50/90 dark:bg-[#0F1319] flex items-center justify-center overflow-hidden ${thumbRadiusClass}`}
                  >
                    <svg
                      viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
                      className="w-full h-full"
                      fill="none"
                      aria-hidden="true"
                    >
                      <path
                        d={track.pathD}
                        stroke="rgb(var(--accent-rgb) / 0.2)"
                        strokeWidth={columns >= 4 ? '7' : '6'}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <path
                        d={track.pathD}
                        stroke="var(--accent)"
                        strokeWidth={columns >= 4 ? '3.1' : '2.6'}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <circle
                        cx={track.start.x}
                        cy={track.start.y}
                        r={columns >= 4 ? '3.1' : '2.8'}
                        fill="#10B981"
                      />
                      <circle
                        cx={track.end.x}
                        cy={track.end.y}
                        r={columns >= 4 ? '3.1' : '2.8'}
                        fill="var(--accent)"
                      />
                    </svg>
                  </div>

                  <div
                    className={`max-w-full truncate font-extrabold tabular-nums tracking-tight text-[#111827] dark:text-white whitespace-nowrap ${distanceTextClass}`}
                  >
                    {columns === 5 && distanceMeters !== null && distanceMeters !== undefined
                      ? `${(distanceMeters / 1000).toFixed(1)} km`
                      : formatDistanceKm(distanceMeters)}
                  </div>
                </button>
              );
            })}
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
              <h4 className="text-sm sm:text-base font-bold text-[#111827] dark:text-white">
                {t.activities.tracksPosterTitle}
              </h4>
              <button
                type="button"
                onClick={() => setPosterPreview(null)}
                aria-label={t.activities.tracksPosterClose}
                className="w-8 h-8 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <AppIcon name="close" className="text-[20px]" />
              </button>
            </div>

            <div className="max-h-[65vh] overflow-y-auto rounded-2xl bg-slate-100/70 dark:bg-[#0B0D10] p-2 flex items-center justify-center">
              <img
                src={posterPreview.dataUrl}
                alt={t.activities.tracksPosterTitle}
                className="w-full h-auto rounded-xl object-contain"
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
    </>
  );
}
