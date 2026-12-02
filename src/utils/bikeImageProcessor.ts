import type { BikeHeroStyle, CustomBike3DSpec } from '@/src/types/ride';

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image'));
    img.src = src;
  });
}

function readBlobAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to read file'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

function encodeCanvasWithAlpha(canvas: HTMLCanvasElement): string {
  try {
    const webp = canvas.toDataURL('image/webp', 0.9);
    if (webp.startsWith('data:image/webp')) {
      return webp;
    }
  } catch {
    // Fallback to PNG below
  }
  return canvas.toDataURL('image/png');
}

function canvasHasTransparency(ctx: CanvasRenderingContext2D, w: number, h: number): boolean {
  const data = ctx.getImageData(0, 0, w, h).data;
  let borderCount = 0;
  let transparentCount = 0;
  const step = Math.max(1, Math.floor(Math.min(w, h) / 48));

  for (let x = 0; x < w; x += step) {
    for (const y of [0, 1, h - 2, h - 1]) {
      if (y < 0 || y >= h) continue;
      borderCount++;
      if (data[(y * w + x) * 4 + 3] < 210) transparentCount++;
    }
  }
  for (let y = 0; y < h; y += step) {
    for (const x of [0, 1, w - 2, w - 1]) {
      if (x < 0 || x >= w) continue;
      borderCount++;
      if (data[(y * w + x) * 4 + 3] < 210) transparentCount++;
    }
  }
  return borderCount > 0 && transparentCount / borderCount > 0.25;
}

export async function prepareUploadedBikeSource(file: File): Promise<string> {
  const rawUrl = await readBlobAsDataUrl(file);
  const img = await loadImageElement(rawUrl);

  const maxW = 1600;
  const maxH = 1200;
  const scale = Math.min(1, maxW / Math.max(1, img.naturalWidth), maxH / Math.max(1, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return rawUrl;

  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);

  if (canvasHasTransparency(ctx, w, h)) {
    return encodeCanvasWithAlpha(canvas);
  }
  return canvas.toDataURL('image/jpeg', 0.94);
}

interface BgSample {
  r: number;
  g: number;
  b: number;
}

function sampleBorderPalette(data: Uint8ClampedArray, w: number, h: number): BgSample[] {
  const rawSamples: BgSample[] = [];
  const stepX = Math.max(2, Math.floor(w / 28));
  const stepY = Math.max(2, Math.floor(h / 20));

  const pushPx = (x: number, y: number) => {
    const idx = (y * w + x) * 4;
    if (data[idx + 3] < 128) return;
    rawSamples.push({ r: data[idx], g: data[idx + 1], b: data[idx + 2] });
  };

  for (let x = 0; x < w; x += stepX) {
    pushPx(x, 0);
    pushPx(x, Math.min(h - 1, 2));
    pushPx(x, Math.max(0, h - 1));
    pushPx(x, Math.max(0, h - 3));
  }
  for (let y = 0; y < h; y += stepY) {
    pushPx(0, y);
    pushPx(Math.min(w - 1, 2), y);
    pushPx(Math.max(0, w - 1), y);
  }

  // Deduplicate into up to 16 representative clusters so flood-fill stays fast
  const clusters: BgSample[] = [];
  for (const s of rawSamples) {
    let merged = false;
    for (const c of clusters) {
      const dr = s.r - c.r;
      const dg = s.g - c.g;
      const db = s.b - c.b;
      if (dr * dr + dg * dg + db * db < 28 * 28) {
        merged = true;
        break;
      }
    }
    if (!merged) {
      clusters.push(s);
      if (clusters.length >= 16) break;
    }
  }
  return clusters;
}

function minPaletteDistanceSq(r: number, g: number, b: number, palette: BgSample[]): number {
  let best = Infinity;
  for (let i = 0; i < palette.length; i++) {
    const p = palette[i];
    const dr = r - p.r;
    const dg = g - p.g;
    const db = b - p.b;
    const d = dr * dr + dg * dg + db * db;
    if (d < best) best = d;
  }
  return best;
}

export function removeBackgroundSmart(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  sensitivity: number
): void {
  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;
  const total = w * h;
  const palette = sampleBorderPalette(data, w, h);
  if (palette.length === 0) return;

  // Compute luminance & structural edge gradient magnitude to protect crisp bike frames
  const lum = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    const o = i * 4;
    lum[i] = data[o] * 0.299 + data[o + 1] * 0.587 + data[o + 2] * 0.114;
  }

  const tol = Math.max(12, Math.min(82, sensitivity));
  const paletteTolSq = (tol * 1.45) * (tol * 1.45);
  const stepTolSq = (tol * 0.72) * (tol * 0.72);
  const edgeStopGrad = 28 + tol * 0.45;

  const isBg = new Uint8Array(total);
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const seed = (idx: number) => {
    if (visited[idx]) return;
    const o = idx * 4;
    if (data[o + 3] < 128) {
      visited[idx] = 1;
      isBg[idx] = 1;
      queue[tail++] = idx;
      return;
    }
    const distSq = minPaletteDistanceSq(data[o], data[o + 1], data[o + 2], palette);
    if (distSq <= paletteTolSq) {
      visited[idx] = 1;
      isBg[idx] = 1;
      queue[tail++] = idx;
    }
  };

  for (let x = 0; x < w; x++) {
    seed(x);
    seed((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    seed(y * w);
    seed(y * w + (w - 1));
  }

  const dx = [1, -1, 0, 0];
  const dy = [0, 0, 1, -1];

  while (head < tail) {
    const cur = queue[head++];
    const cx = cur % w;
    const cy = (cur - cx) / w;
    const co = cur * 4;
    const cr = data[co];
    const cg = data[co + 1];
    const cb = data[co + 2];

    for (let k = 0; k < 4; k++) {
      const nx = cx + dx[k];
      const ny = cy + dy[k];
      if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
      const nIdx = ny * w + nx;
      if (visited[nIdx]) continue;

      const no = nIdx * 4;
      const nr = data[no];
      const ng = data[no + 1];
      const nb = data[no + 2];

      // Local structural gradient check
      const grad = Math.abs(lum[nIdx] - lum[cur]);
      const pDistSq = minPaletteDistanceSq(nr, ng, nb, palette);
      const localDistSq = (nr - cr) * (nr - cr) + (ng - cg) * (ng - cg) + (nb - cb) * (nb - cb);

      if (pDistSq <= paletteTolSq && (localDistSq <= stepTolSq || grad < edgeStopGrad)) {
        visited[nIdx] = 1;
        isBg[nIdx] = 1;
        queue[tail++] = nIdx;
      }
    }
  }

  // Average the border-flooded background color for enclosed cutouts (wheel triangles / main triangle)
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let bgCount = 0;
  for (let i = 0; i < total; i += 4) {
    if (isBg[i]) {
      const o = i * 4;
      sumR += data[o];
      sumG += data[o + 1];
      sumB += data[o + 2];
      bgCount++;
    }
  }

  if (bgCount > total * 0.04) {
    const avgR = sumR / bgCount;
    const avgG = sumG / bgCount;
    const avgB = sumB / bgCount;

    // Measure background uniformity so busy outdoor photos don't punch false holes in the frame
    let varSum = 0;
    let varSamples = 0;
    for (let i = 0; i < total; i += 12) {
      if (isBg[i]) {
        const o = i * 4;
        const dr = data[o] - avgR;
        const dg = data[o + 1] - avgG;
        const db = data[o + 2] - avgB;
        varSum += Math.sqrt(dr * dr + dg * dg + db * db);
        varSamples++;
      }
    }
    const avgDeviation = varSamples > 0 ? varSum / varSamples : 999;

    if (avgDeviation < 26) {
      const innerTolSq = (tol * 0.85) * (tol * 0.85);
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const idx = y * w + x;
          if (isBg[idx]) continue;
          const o = idx * 4;
          const dr = data[o] - avgR;
          const dg = data[o + 1] - avgG;
          const db = data[o + 2] - avgB;
          if (dr * dr + dg * dg + db * db <= innerTolSq) {
            const gx = Math.abs(lum[idx + 1] - lum[idx - 1]);
            const gy = Math.abs(lum[idx + w] - lum[idx - w]);
            if (gx + gy < 24) {
              isBg[idx] = 1;
            }
          }
        }
      }
    }
  }

  // Compute average background color for halo de-fringing
  let avgBgR = 235;
  let avgBgG = 235;
  let avgBgB = 235;
  if (bgCount > 0) {
    avgBgR = sumR / bgCount;
    avgBgG = sumG / bgCount;
    avgBgB = sumB / bgCount;
  }

  // Remove isolated 1px background specks inside spokes/drivetrain before edge cleanup
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      if (isBg[idx]) continue;
      let bg8 = 0;
      for (let ky = -1; ky <= 1; ky++) {
        for (let kx = -1; kx <= 1; kx++) {
          if (kx === 0 && ky === 0) continue;
          if (isBg[(y + ky) * w + (x + kx)]) bg8++;
        }
      }
      if (bg8 >= 6) {
        const o = idx * 4;
        const pDistSq = minPaletteDistanceSq(data[o], data[o + 1], data[o + 2], palette);
        if (pDistSq <= paletteTolSq * 1.35) {
          isBg[idx] = 1;
        }
      }
    }
  }

  // Crisp edge alpha & color de-fringing so background bleed never creates a milky fog outline
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const o = idx * 4;
      if (isBg[idx]) {
        data[o + 3] = 0;
        continue;
      }

      let bgNeighbors = 0;
      if (x > 0 && isBg[idx - 1]) bgNeighbors++;
      if (x < w - 1 && isBg[idx + 1]) bgNeighbors++;
      if (y > 0 && isBg[idx - w]) bgNeighbors++;
      if (y < h - 1 && isBg[idx + w]) bgNeighbors++;

      if (bgNeighbors > 0) {
        const pDist = Math.sqrt(minPaletteDistanceSq(data[o], data[o + 1], data[o + 2], palette));
        const edgeThreshold = Math.max(20, tol * 1.15);
        if (pDist < edgeThreshold * 0.55) {
          // Strip background-tinted fringe pixel cleanly
          data[o + 3] = 0;
        } else {
          // De-contaminate boundary RGB away from background tint for razor-sharp dark tires & tubes
          const bleed = Math.max(0, 1 - pDist / (edgeThreshold * 1.6)) * 0.55;
          if (bleed > 0.05 && bleed < 0.85) {
            const inv = 1 / (1 - bleed);
            data[o] = Math.max(0, Math.min(255, Math.round((data[o] - avgBgR * bleed) * inv)));
            data[o + 1] = Math.max(0, Math.min(255, Math.round((data[o + 1] - avgBgG * bleed) * inv)));
            data[o + 2] = Math.max(0, Math.min(255, Math.round((data[o + 2] - avgBgB * bleed) * inv)));
          }
          const crispAlpha = Math.min(1, Math.max(0.45, pDist / edgeThreshold));
          data[o + 3] = Math.round(data[o + 3] * crispAlpha);
        }
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
}

function findOpaqueBounds(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  alphaThreshold = 24
): { left: number; top: number; right: number; bottom: number } | null {
  const data = ctx.getImageData(0, 0, w, h).data;
  let left = w;
  let top = h;
  let right = -1;
  let bottom = -1;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] >= alphaThreshold) {
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
    }
  }

  if (right <= left || bottom <= top) return null;
  return { left, top, right, bottom };
}

export async function generateBikeHeroImage(
  rawDataUrl: string,
  options: {
    style: BikeHeroStyle;
    sensitivity: number;
    flipped: boolean;
  }
): Promise<string> {
  const img = await loadImageElement(rawDataUrl);
  const workW = Math.max(1, img.naturalWidth);
  const workH = Math.max(1, img.naturalHeight);

  const workCanvas = document.createElement('canvas');
  workCanvas.width = workW;
  workCanvas.height = workH;
  const wCtx = workCanvas.getContext('2d');
  if (!wCtx) return rawDataUrl;

  wCtx.save();
  if (options.flipped) {
    wCtx.translate(workW, 0);
    wCtx.scale(-1, 1);
  }
  wCtx.drawImage(img, 0, 0, workW, workH);
  wCtx.restore();

  // Clean cutout for all finish styles
  const alreadyTransparent = canvasHasTransparency(wCtx, workW, workH);
  if (!alreadyTransparent) {
    removeBackgroundSmart(wCtx, workW, workH, options.sensitivity);
  }

  const bounds = findOpaqueBounds(wCtx, workW, workH) ?? {
    left: 0,
    top: 0,
    right: workW - 1,
    bottom: workH - 1,
  };

  const cropW = bounds.right - bounds.left + 1;
  const cropH = bounds.bottom - bounds.top + 1;
  const padX = Math.round(cropW * 0.025);
  const padY = Math.round(cropH * 0.025);

  const outW = cropW + padX * 2;
  const outH = cropH + padY * 2;
  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const oCtx = outCanvas.getContext('2d');
  if (!oCtx) return rawDataUrl;

  oCtx.save();
  if (options.style === 'studio') {
    oCtx.filter = 'contrast(1.05) saturate(1.06)';
  }
  oCtx.drawImage(
    workCanvas,
    bounds.left,
    bounds.top,
    cropW,
    cropH,
    padX,
    padY,
    cropW,
    cropH
  );
  oCtx.restore();

  return encodeCanvasWithAlpha(outCanvas);
}

export async function processUploadedLogo(file: File, removeWhite: boolean): Promise<string> {
  const rawUrl = await readBlobAsDataUrl(file);
  const img = await loadImageElement(rawUrl);

  const maxW = 420;
  const maxH = 140;
  const scale = Math.min(1, maxW / Math.max(1, img.naturalWidth), maxH / Math.max(1, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));

  const workCanvas = document.createElement('canvas');
  workCanvas.width = w;
  workCanvas.height = h;
  const ctx = workCanvas.getContext('2d');
  if (!ctx) return rawUrl;

  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);

  if (removeWhite && !canvasHasTransparency(ctx, w, h)) {
    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const minC = Math.min(r, g, b);
      const maxC = Math.max(r, g, b);
      // Remove bright neutral white/off-white background smoothly
      if (minC > 224 && maxC - minC < 26) {
        const whiteness = (minC - 224) / 31;
        data[i + 3] = Math.round(data[i + 3] * Math.max(0, 1 - whiteness * 1.15));
      }
    }
    ctx.putImageData(imgData, 0, 0);
  }

  const bounds = findOpaqueBounds(ctx, w, h, 14);
  if (!bounds) {
    return encodeCanvasWithAlpha(workCanvas);
  }

  const cropW = bounds.right - bounds.left + 1;
  const cropH = bounds.bottom - bounds.top + 1;
  const outCanvas = document.createElement('canvas');
  outCanvas.width = cropW;
  outCanvas.height = cropH;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) return rawUrl;

  outCtx.drawImage(workCanvas, bounds.left, bounds.top, cropW, cropH, 0, 0, cropW, cropH);
  return encodeCanvasWithAlpha(outCanvas);
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [clampByte(r), clampByte(g), clampByte(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  );
}

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [245, 246, 248];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbColorDist(a: [number, number, number], b: [number, number, number]): number {
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

interface ColorBucket {
  weight: number;
  sumR: number;
  sumG: number;
  sumB: number;
  chromaticCount: number;
  count: number;
}

function extractDominantRgb(
  samples: Array<[number, number, number]>,
  options: { preferChromatic: boolean; fallback: [number, number, number] }
): { rgb: [number, number, number]; chromaticRatio: number; lumSpread: number } {
  if (samples.length < 8) {
    return { rgb: options.fallback, chromaticRatio: 0, lumSpread: 30 };
  }

  const buckets = new Map<number, ColorBucket>();
  const lums: number[] = [];
  let totalChromatic = 0;

  for (let i = 0; i < samples.length; i++) {
    const [r, g, b] = samples[i];
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const sat = maxC > 0 ? (maxC - minC) / maxC : 0;
    const lum = r * 0.299 + g * 0.587 + b * 0.114;
    lums.push(lum);

    const isChromatic = sat > 0.20 && maxC > 38;
    if (isChromatic) totalChromatic++;

    const qR = r >> 5;
    const qG = g >> 5;
    const qB = b >> 5;
    const key = (qR << 10) | (qG << 5) | qB;

    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { weight: 0, sumR: 0, sumG: 0, sumB: 0, chromaticCount: 0, count: 0 };
      buckets.set(key, bucket);
    }
    const w = options.preferChromatic && isChromatic ? 3.4 : 1.0;
    bucket.weight += w;
    bucket.sumR += r;
    bucket.sumG += g;
    bucket.sumB += b;
    bucket.count += 1;
    if (isChromatic) bucket.chromaticCount += 1;
  }

  lums.sort((a, b) => a - b);
  const p30 = lums[Math.floor(lums.length * 0.3)] ?? 40;
  const p90 = lums[Math.floor(lums.length * 0.9)] ?? 120;
  const lumSpread = p90 - p30;
  const chromaticRatio = totalChromatic / samples.length;

  let best: ColorBucket | null = null;
  for (const b of buckets.values()) {
    // If bike clearly has colorful paint, avoid selecting deep shadow black pockets
    if (
      options.preferChromatic &&
      chromaticRatio >= 0.14 &&
      b.chromaticCount < b.count * 0.25 &&
      b.sumR / b.count < 70 &&
      b.sumG / b.count < 70 &&
      b.sumB / b.count < 70
    ) {
      continue;
    }
    if (!best || b.weight > best.weight) {
      best = b;
    }
  }

  if (!best) {
    for (const b of buckets.values()) {
      if (!best || b.weight > best.weight) best = b;
    }
  }

  if (!best || best.count === 0) {
    return { rgb: options.fallback, chromaticRatio, lumSpread };
  }

  let r = best.sumR / best.count;
  let g = best.sumG / best.count;
  let b = best.sumB / best.count;

  // Lift ultra-crushed black slightly so 3D stealth carbon details remain readable under studio lights
  const avgLum = r * 0.299 + g * 0.587 + b * 0.114;
  if (avgLum < 22) {
    r = Math.max(24, r + 14);
    g = Math.max(27, g + 16);
    b = Math.max(33, b + 19);
  }

  return {
    rgb: [clampByte(r), clampByte(g), clampByte(b)],
    chromaticRatio,
    lumSpread,
  };
}

export async function analyzeBikePhotoFor3D(
  imageDataUrl: string,
  options?: { style?: BikeHeroStyle; sensitivity?: number }
): Promise<CustomBike3DSpec> {
  const img = await loadImageElement(imageDataUrl);
  const maxDim = 440;
  const scale = Math.min(
    1,
    maxDim / Math.max(1, img.naturalWidth || 440),
    maxDim / Math.max(1, img.naturalHeight || 300)
  );
  const w = Math.max(32, Math.round((img.naturalWidth || 440) * scale));
  const h = Math.max(32, Math.round((img.naturalHeight || 300) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return {
      frameColor: '#f4f6f9',
      forkColor: '#f4f6f9',
      rimColor: '#181b22',
      tireWallColor: null,
      saddleColor: '#16181e',
      barTapeColor: '#16181e',
      rimDepth: 'mid',
      tubeScale: 1,
      glossFinish: true,
      silverDrivetrain: true,
      autoDetectedAt: new Date().toISOString(),
    };
  }

  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  if (!canvasHasTransparency(ctx, w, h)) {
    removeBackgroundSmart(ctx, w, h, options?.sensitivity ?? 34);
  }

  const bounds = findOpaqueBounds(ctx, w, h, 80) ?? {
    left: 0,
    top: 0,
    right: w - 1,
    bottom: h - 1,
  };
  const cw = Math.max(1, bounds.right - bounds.left + 1);
  const ch = Math.max(1, bounds.bottom - bounds.top + 1);
  const data = ctx.getImageData(bounds.left, bounds.top, cw, ch).data;

  const frameSamples: Array<[number, number, number]> = [];
  const forkSamples: Array<[number, number, number]> = [];
  const saddleSamples: Array<[number, number, number]> = [];
  const barSamples: Array<[number, number, number]> = [];
  const rimSamples: Array<[number, number, number]> = [];
  let tanWallHits = 0;
  let tireWallTotal = 0;
  let silverCrankHits = 0;
  let crankTotal = 0;
  let wheelRingOpaque = 0;
  let wheelRingTotal = 0;

  for (let y = 0; y < ch; y++) {
    const v = y / ch;
    for (let x = 0; x < cw; x++) {
      const o = (y * cw + x) * 4;
      if (data[o + 3] < 120) continue;
      const u = x / cw;
      const r = data[o];
      const g = data[o + 1];
      const b = data[o + 2];
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const sat = maxC > 0 ? (maxC - minC) / maxC : 0;
      const lum = r * 0.299 + g * 0.587 + b * 0.114;

      // Main frame triangle / down-tube / top-tube corridor
      if (u >= 0.27 && u <= 0.72 && v >= 0.18 && v <= 0.68) {
        frameSamples.push([r, g, b]);
      }
      // Front fork corridor
      if (u >= 0.63 && u <= 0.84 && v >= 0.30 && v <= 0.64) {
        forkSamples.push([r, g, b]);
      }
      // Saddle top region
      if (u >= 0.16 && u <= 0.42 && v >= 0.02 && v <= 0.22) {
        saddleSamples.push([r, g, b]);
      }
      // Handlebar & hood tape region
      if (u >= 0.62 && u <= 0.88 && v >= 0.08 && v <= 0.34) {
        barSamples.push([r, g, b]);
      }
      // Wheel rim & sidewall inspection bands
      if ((u >= 0.05 && u <= 0.24) || (u >= 0.76 && u <= 0.95)) {
        if (v >= 0.44 && v <= 0.96) {
          wheelRingTotal++;
          if (v >= 0.48 && v <= 0.57) wheelRingOpaque++;
          if (v >= 0.83 && v <= 0.95) {
            tireWallTotal++;
            if (r > g + 8 && g > b + 10 && lum >= 70 && lum <= 185) {
              tanWallHits++;
            }
          }
          if (v >= 0.76 && v <= 0.89) {
            rimSamples.push([r, g, b]);
          }
        }
      }
      // Crankset / chainring metallic vs black check
      if (u >= 0.34 && u <= 0.50 && v >= 0.56 && v <= 0.78) {
        crankTotal++;
        if (lum > 145 && sat < 0.20) silverCrankHits++;
      }
    }
  }

  const frameRes = extractDominantRgb(frameSamples, {
    preferChromatic: true,
    fallback: [244, 246, 249],
  });
  const forkRes = extractDominantRgb(forkSamples, {
    preferChromatic: true,
    fallback: frameRes.rgb,
  });
  const saddleRes = extractDominantRgb(saddleSamples, {
    preferChromatic: true,
    fallback: [22, 24, 30],
  });
  const barRes = extractDominantRgb(barSamples, {
    preferChromatic: true,
    fallback: [22, 24, 30],
  });

  const frameHex = rgbToHex(...frameRes.rgb);
  const forkDistinct = rgbColorDist(forkRes.rgb, frameRes.rgb) > 54;
  const forkHex = forkDistinct ? rgbToHex(...forkRes.rgb) : frameHex;

  // Rim depth & color heuristic
  const rimSolidRatio = wheelRingTotal > 0 ? wheelRingOpaque / wheelRingTotal : 0.22;
  let rimDepth: CustomBike3DSpec['rimDepth'] =
    rimSolidRatio > 0.27 ? 'deep' : rimSolidRatio < 0.14 ? 'shallow' : 'mid';

  let silverRimCount = 0;
  for (const [r, g, b] of rimSamples) {
    const lum = r * 0.299 + g * 0.587 + b * 0.114;
    const sat = Math.max(r, g, b) > 0 ? (Math.max(r, g, b) - Math.min(r, g, b)) / Math.max(r, g, b) : 0;
    if (lum > 148 && sat < 0.18) silverRimCount++;
  }
  const isSilverRim = rimSamples.length > 0 && silverRimCount / rimSamples.length > 0.32;
  const rimColor = isSilverRim ? '#cbd2dc' : '#181b22';

  const tanWallTires = tireWallTotal > 0 && tanWallHits / tireWallTotal >= 0.14;
  const tireWallColor = tanWallTires ? '#b78954' : null;

  const frameRegionArea = cw * 0.45 * ch * 0.5;
  const frameFill = frameSamples.length / Math.max(1, frameRegionArea);
  let tubeScale = Math.max(0.84, Math.min(1.14, 0.78 + frameFill * 1.15));

  let glossFinish = frameRes.lumSpread >= 48;
  const silverDrivetrain = crankTotal > 0 && silverCrankHits / crankTotal > 0.22;

  const saddleHex = rgbToHex(...saddleRes.rgb);
  const barHex = rgbToHex(...barRes.rgb);

  // Style preset refinements from BikeStudioPage toggles
  if (options?.style === 'studio') {
    glossFinish = true;
    rimDepth = 'deep';
    tubeScale = Math.max(tubeScale, 1.04);
  } else if (options?.style === 'original') {
    glossFinish = false;
  }

  // Keep slight neutral tint for white/silver saddles cleanly
  const [sr, sg, sb] = hexToRgbTuple(saddleHex);
  const resolvedSaddle =
    sr < 45 && sg < 45 && sb < 45 ? '#16181e' : saddleHex;
  const [br, bg, bb] = hexToRgbTuple(barHex);
  const resolvedBar =
    br < 45 && bg < 45 && bb < 45 ? '#16181e' : barHex;

  return {
    frameColor: frameHex,
    forkColor: forkHex,
    rimColor,
    tireWallColor,
    saddleColor: resolvedSaddle,
    barTapeColor: resolvedBar,
    rimDepth,
    tubeScale: Number(tubeScale.toFixed(2)),
    glossFinish,
    silverDrivetrain,
    autoDetectedAt: new Date().toISOString(),
  };
}

