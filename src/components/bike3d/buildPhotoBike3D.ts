import * as THREE from 'three';
import type { BikeHeroStyle } from '@/src/types/ride';
import type { RoadBikeRig } from '@/src/components/bike3d/buildRoadBike';
import { removeBackgroundSmart } from '@/src/utils/bikeImageProcessor';

export interface PhotoBike3DOptions {
  style: BikeHeroStyle;
  sensitivity: number;
  flipped?: boolean;
}

interface Pt2 {
  x: number;
  y: number;
}

interface WheelCandidate {
  cx: number;
  cy: number;
  r: number;
  score: number;
}

interface DetectedAnatomy {
  width: number;
  height: number;
  facingRight: boolean;
  rearAxle: Pt2;
  frontAxle: Pt2;
  wheelRadius: number;
  bb: Pt2;
  forkCrown: Pt2;
  headTop: Pt2;
  seatCluster: Pt2;
  seatStayJoin: Pt2;
  saddleCenter: Pt2;
  barCenter: Pt2;
  isDropBar: boolean;
  rimDepthRatio: number;
  tireHex: string;
  tireWallHex: string | null;
  rimHex: string;
  crankHex: string;
  silverDrivetrain: boolean;
  barTapeHex: string;
  hoodHex: string;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function dist2(a: Pt2, b: Pt2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function pointToSegmentDist(p: Pt2, a: Pt2, b: Pt2): { dist: number; t: number } {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const lenSq = vx * vx + vy * vy;
  if (lenSq < 1e-6) return { dist: dist2(p, a), t: 0 };
  const t = clamp(((p.x - a.x) * vx + (p.y - a.y) * vy) / lenSq, 0, 1);
  const px = a.x + vx * t;
  const py = a.y + vy * t;
  return { dist: Math.hypot(p.x - px, p.y - py), t };
}

function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b]
      .map((n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0'))
      .join('')
  );
}

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load bike photo'));
    img.src = src;
  });
}

function hasAlphaBorder(ctx: CanvasRenderingContext2D, w: number, h: number): boolean {
  const data = ctx.getImageData(0, 0, w, h).data;
  let total = 0;
  let trans = 0;
  const step = Math.max(1, Math.floor(Math.min(w, h) / 40));
  for (let x = 0; x < w; x += step) {
    for (const y of [0, 1, h - 2, h - 1]) {
      if (y < 0 || y >= h) continue;
      total++;
      if (data[(y * w + x) * 4 + 3] < 210) trans++;
    }
  }
  for (let y = 0; y < h; y += step) {
    for (const x of [0, 1, w - 2, w - 1]) {
      if (x < 0 || x >= w) continue;
      total++;
      if (data[(y * w + x) * 4 + 3] < 210) trans++;
    }
  }
  return total > 0 && trans / total > 0.25;
}

function findOpaqueBounds(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  alphaThresh = 40
): { left: number; top: number; right: number; bottom: number } | null {
  let left = w;
  let top = h;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] >= alphaThresh) {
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

/** Dilates opaque RGB 2px into transparent border pixels so bilinear sampling never bleeds halo fringes */
function bleedRgbIntoTransparentBorder(canvas: HTMLCanvasElement, passes = 2): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  const hasRgb = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (data[i * 4 + 3] >= 90) hasRgb[i] = 1;
  }

  for (let pass = 0; pass < passes; pass++) {
    const nextHas = new Uint8Array(hasRgb);
    const updates: Array<[number, number, number, number]> = [];
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = y * w + x;
        if (hasRgb[idx]) continue;
        let sr = 0;
        let sg = 0;
        let sb = 0;
        let cnt = 0;
        for (let ky = -1; ky <= 1; ky++) {
          for (let kx = -1; kx <= 1; kx++) {
            if (kx === 0 && ky === 0) continue;
            const nIdx = (y + ky) * w + (x + kx);
            if (hasRgb[nIdx]) {
              const o = nIdx * 4;
              sr += data[o];
              sg += data[o + 1];
              sb += data[o + 2];
              cnt++;
            }
          }
        }
        if (cnt > 0) {
          updates.push([idx, Math.round(sr / cnt), Math.round(sg / cnt), Math.round(sb / cnt)]);
          nextHas[idx] = 1;
        }
      }
    }
    for (const [idx, r, g, b] of updates) {
      const o = idx * 4;
      data[o] = r;
      data[o + 1] = g;
      data[o + 2] = b;
    }
    hasRgb.set(nextHas);
  }
  ctx.putImageData(imgData, 0, 0);
}

/** Exact O(W*H) 2D Euclidean Distance Transform (squared distance to nearest 0-cell) */
function computeSquaredEDT(mask: Uint8Array, w: number, h: number): Float32Array {
  const INF = 1e9;
  const dt = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    dt[i] = mask[i] ? INF : 0;
  }

  const f = new Float32Array(Math.max(w, h));
  const v = new Int32Array(Math.max(w, h));
  const z = new Float32Array(Math.max(w, h) + 1);

  const edt1D = (len: number, out: Float32Array, stride: number, offset: number) => {
    let k = 0;
    v[0] = 0;
    z[0] = -INF;
    z[1] = INF;
    for (let q = 1; q < len; q++) {
      let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) {
        k--;
        s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      }
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < len; q++) {
      while (z[k + 1] < q) k++;
      const dx = q - v[k];
      out[offset + q * stride] = dx * dx + f[v[k]];
    }
  };

  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = dt[y * w + x];
    edt1D(h, dt, w, x);
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) f[x] = dt[y * w + x];
    edt1D(w, dt, 1, y * w);
  }
  return dt;
}

function detectWheelInHalf(
  mask: Uint8Array,
  dw: number,
  dh: number,
  xMin: number,
  xMax: number
): WheelCandidate {
  // Find ground row per column in this half
  const colGround = new Float32Array(dw);
  for (let x = 0; x < dw; x++) {
    let bottom = dh - 1;
    for (let y = dh - 1; y >= Math.floor(dh * 0.45); y--) {
      if (mask[y * dw + x]) {
        bottom = y;
        break;
      }
    }
    colGround[x] = bottom;
  }

  let best: WheelCandidate = {
    cx: (xMin + xMax) * 0.5,
    cy: dh - dh * 0.34,
    r: dh * 0.34,
    score: -1e9,
  };

  const rMin = Math.max(18, Math.round(dh * 0.25));
  const rMax = Math.max(rMin + 4, Math.round(dh * 0.44));
  const rStep = Math.max(2, Math.round(dh * 0.015));
  const xStep = Math.max(2, Math.round(dw * 0.015));

  const sampleMask = (x: number, y: number): number => {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= dw || iy < 0 || iy >= dh) return 0;
    return mask[iy * dw + ix];
  };

  const angles = 32;
  for (let r = rMin; r <= rMax; r += rStep) {
    const cxStart = Math.max(Math.round(r * 0.85), Math.round(xMin));
    const cxEnd = Math.min(dw - Math.round(r * 0.85), Math.round(xMax));
    for (let cx = cxStart; cx <= cxEnd; cx += xStep) {
      const localBottom = colGround[clamp(cx, 0, dw - 1)];
      for (let dy = -Math.round(dh * 0.06); dy <= Math.round(dh * 0.03); dy += 2) {
        const cy = localBottom - r + dy;
        if (cy < dh * 0.32 || cy + r > dh + 4) continue;

        let ringHits = 0;
        let outerAirHits = 0;
        let innerGapHits = 0;
        let outerAirSamples = 0;

        for (let a = 0; a < angles; a++) {
          const theta = (a / angles) * Math.PI * 2;
          const cos = Math.cos(theta);
          const sin = Math.sin(theta);

          // Tire / outer rim ring
          const m1 = sampleMask(cx + cos * r * 0.94, cy + sin * r * 0.94);
          const m2 = sampleMask(cx + cos * r * 0.87, cy + sin * r * 0.87);
          ringHits += m1 * 1.3 + m2 * 0.7;

          // Exclude top wedge (-125 deg .. -55 deg) where fork / seatstay enters wheel
          const isTop = sin < -0.58;
          if (!isTop) {
            outerAirSamples++;
            if (!sampleMask(cx + cos * r * 1.12, cy + sin * r * 1.12)) {
              outerAirHits += 1;
            }
            if (!sampleMask(cx + cos * r * 0.60, cy + sin * r * 0.60)) {
              innerGapHits += 0.55;
            }
          }
        }

        const ringRatio = ringHits / (angles * 2.0);
        const airRatio = outerAirSamples > 0 ? outerAirHits / outerAirSamples : 0;
        const hollowRatio = outerAirSamples > 0 ? innerGapHits / outerAirSamples : 0;
        const groundFit = 1 - Math.abs(cy + r - localBottom) / Math.max(8, dh * 0.1);
        const score = ringRatio * 3.0 + airRatio * 1.5 + hollowRatio * 0.7 + groundFit * 0.4;

        if (score > best.score) {
          best = { cx, cy, r, score };
        }
      }
    }
  }

  return best;
}

function sampleRegionMedianColor(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  predicate?: (r: number, g: number, b: number) => boolean
): { hex: string; avgLum: number; avgSat: number; count: number } | null {
  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];
  let lumSum = 0;
  let satSum = 0;

  const x0 = Math.max(0, Math.floor(cx - rx));
  const x1 = Math.min(w - 1, Math.ceil(cx + rx));
  const y0 = Math.max(0, Math.floor(cy - ry));
  const y1 = Math.min(h - 1, Math.ceil(cy + ry));

  for (let y = y0; y <= y1; y += 2) {
    for (let x = x0; x <= x1; x += 2) {
      const o = (y * w + x) * 4;
      if (data[o + 3] < 160) continue;
      const r = data[o];
      const g = data[o + 1];
      const b = data[o + 2];
      if (predicate && !predicate(r, g, b)) continue;
      rs.push(r);
      gs.push(g);
      bs.push(b);
      const lum = r * 0.299 + g * 0.587 + b * 0.114;
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      lumSum += lum;
      satSum += maxC > 0 ? (maxC - minC) / maxC : 0;
    }
  }

  if (rs.length < 4) return null;
  rs.sort((a, b) => a - b);
  gs.sort((a, b) => a - b);
  bs.sort((a, b) => a - b);
  const mid = Math.floor(rs.length / 2);
  return {
    hex: rgbToHex(rs[mid], gs[mid], bs[mid]),
    avgLum: lumSum / rs.length,
    avgSat: satSum / rs.length,
    count: rs.length,
  };
}

function detectBikeAnatomy(canvas: HTMLCanvasElement): DetectedAnatomy {
  const cw = canvas.width;
  const ch = canvas.height;
  const ctx = canvas.getContext('2d')!;
  const fullData = ctx.getImageData(0, 0, cw, ch).data;

  // Downsample mask to ~260px wide for fast circular wheel & frame anchor detection
  const dw = Math.min(260, cw);
  const dh = Math.max(60, Math.round((dw * ch) / cw));
  const dCanvas = document.createElement('canvas');
  dCanvas.width = dw;
  dCanvas.height = dh;
  const dCtx = dCanvas.getContext('2d')!;
  dCtx.drawImage(canvas, 0, 0, dw, dh);
  const dData = dCtx.getImageData(0, 0, dw, dh).data;
  const mask = new Uint8Array(dw * dh);
  for (let i = 0; i < dw * dh; i++) {
    mask[i] = dData[i * 4 + 3] >= 120 ? 1 : 0;
  }

  const leftWheel = detectWheelInHalf(mask, dw, dh, dw * 0.08, dw * 0.42);
  const rightWheel = detectWheelInHalf(mask, dw, dh, dw * 0.58, dw * 0.92);

  let rScale = (leftWheel.r + rightWheel.r) * 0.5;
  rScale = clamp(rScale, dh * 0.25, dh * 0.42);

  const scaleToFull = cw / dw;
  let L: Pt2 = { x: leftWheel.cx * scaleToFull, y: leftWheel.cy * scaleToFull };
  let R: Pt2 = { x: rightWheel.cx * scaleToFull, y: rightWheel.cy * scaleToFull };
  let wheelRadius = rScale * scaleToFull;

  // Sanity guard for unusual crops
  const wbDist = dist2(L, R);
  if (wbDist < wheelRadius * 1.95 || wbDist > wheelRadius * 4.2) {
    wheelRadius = ch * 0.34;
    L = { x: cw * 0.205, y: ch - wheelRadius };
    R = { x: cw * 0.795, y: ch - wheelRadius };
  }

  // Determine facing direction (which wheel has tall handlebar/cockpit stack above & ahead of it)
  const countOpaqueBox = (x0: number, y0: number, x1: number, y1: number) => {
    let hits = 0;
    const ix0 = clamp(Math.floor(x0 / scaleToFull), 0, dw - 1);
    const ix1 = clamp(Math.ceil(x1 / scaleToFull), 0, dw - 1);
    const iy0 = clamp(Math.floor(y0 / scaleToFull), 0, dh - 1);
    const iy1 = clamp(Math.ceil(y1 / scaleToFull), 0, dh - 1);
    for (let y = iy0; y <= iy1; y++) {
      for (let x = ix0; x <= ix1; x++) {
        if (mask[y * dw + x]) hits++;
      }
    }
    return hits;
  };

  // Directly above wheel axle (drop bars / stem extend above front axle's inner quadrant)
  const rightBarMass = countOpaqueBox(
    R.x - wheelRadius * 0.45,
    0,
    R.x + wheelRadius * 0.25,
    R.y - wheelRadius * 1.1
  );
  const leftBarMass = countOpaqueBox(
    L.x - wheelRadius * 0.25,
    0,
    L.x + wheelRadius * 0.45,
    L.y - wheelRadius * 1.1
  );

  // Also check outer cockpit protrusion near upper front corner
  const rightFrontTip = countOpaqueBox(R.x - wheelRadius * 0.28, ch * 0.05, R.x + wheelRadius * 0.22, ch * 0.36);
  const leftFrontTip = countOpaqueBox(L.x - wheelRadius * 0.22, ch * 0.05, L.x + wheelRadius * 0.28, ch * 0.36);

  const facingRight =
    rightBarMass + rightFrontTip * 1.2 >= leftBarMass + leftFrontTip * 1.2;

  const rearAxle = facingRight ? L : R;
  const frontAxle = facingRight ? R : L;
  const dir = facingRight ? 1 : -1;
  const wb = Math.max(wheelRadius * 2.1, Math.abs(frontAxle.x - rearAxle.x));
  const avgAxleY = (rearAxle.y + frontAxle.y) * 0.5;

  // Locate actual dense Bottom Bracket / chainring center between wheels
  const bbNomX = rearAxle.x + dir * wb * 0.41;
  const bbNomY = avgAxleY + wheelRadius * 0.19;
  let bb: Pt2 = { x: bbNomX, y: bbNomY };
  let bestBbScore = -1;
  const bbSearchX = Math.round(wb * 0.08);
  const bbSearchY = Math.round(wheelRadius * 0.14);
  const bbStep = Math.max(3, Math.round(scaleToFull * 2));
  const bbRad = Math.round(wheelRadius * 0.22);

  for (let cy = bbNomY - bbSearchY; cy <= bbNomY + bbSearchY; cy += bbStep) {
    for (let cx = bbNomX - bbSearchX; cx <= bbNomX + bbSearchX; cx += bbStep) {
      let mass = 0;
      for (let sy = -bbRad; sy <= bbRad; sy += bbStep * 2) {
        for (let sx = -bbRad; sx <= bbRad; sx += bbStep * 2) {
          if (sx * sx + sy * sy > bbRad * bbRad) continue;
          const px = clamp(Math.round(cx + sx), 0, cw - 1);
          const py = clamp(Math.round(cy + sy), 0, ch - 1);
          if (fullData[(py * cw + px) * 4 + 3] > 160) mass++;
        }
      }
      if (mass > bestBbScore) {
        bestBbScore = mass;
        bb = { x: cx, y: cy };
      }
    }
  }

  // Estimate key structural frame nodes from wheelbase & wheel radius
  const forkCrown: Pt2 = {
    x: frontAxle.x - dir * wheelRadius * 0.44,
    y: frontAxle.y - wheelRadius * 0.79,
  };
  const headTop: Pt2 = {
    x: frontAxle.x - dir * wheelRadius * 0.60,
    y: frontAxle.y - wheelRadius * 1.32,
  };
  const seatCluster: Pt2 = {
    x: bb.x - dir * wb * 0.14,
    y: avgAxleY - wheelRadius * 1.13,
  };
  const seatStayJoin: Pt2 = {
    x: bb.x - dir * wb * 0.11,
    y: avgAxleY - wheelRadius * 0.80,
  };

  // Detect actual saddle bounding center (top rear third)
  let saddleSumX = 0;
  let saddleSumY = 0;
  let saddleCount = 0;
  const sX0 = Math.round(Math.min(rearAxle.x, seatCluster.x - dir * wheelRadius * 0.25));
  const sX1 = Math.round(Math.max(rearAxle.x + dir * wb * 0.36, seatCluster.x + dir * wheelRadius * 0.28));
  const sMinX = clamp(Math.min(sX0, sX1), 0, cw - 1);
  const sMaxX = clamp(Math.max(sX0, sX1), 0, cw - 1);
  const sMaxY = clamp(Math.round(ch * 0.24), 1, ch - 1);
  for (let y = 0; y <= sMaxY; y += 2) {
    for (let x = sMinX; x <= sMaxX; x += 2) {
      if (fullData[(y * cw + x) * 4 + 3] > 160) {
        saddleSumX += x;
        saddleSumY += y;
        saddleCount++;
      }
    }
  }
  const saddleCenter: Pt2 =
    saddleCount > 15
      ? { x: saddleSumX / saddleCount, y: saddleSumY / saddleCount }
      : { x: seatCluster.x - dir * wheelRadius * 0.13, y: ch * 0.08 };

  // Detect actual handlebar / cockpit centroid & whether it's drop bars or flat bars
  let barSumX = 0;
  let barSumY = 0;
  let barCount = 0;
  let barDropExtent = 0;
  const bMinX = clamp(Math.round(Math.min(headTop.x - dir * wheelRadius * 0.1, frontAxle.x + dir * wheelRadius * 0.35)), 0, cw - 1);
  const bMaxX = clamp(Math.round(Math.max(headTop.x - dir * wheelRadius * 0.1, frontAxle.x + dir * wheelRadius * 0.35)), 0, cw - 1);
  const bMaxY = clamp(Math.round(headTop.y + wheelRadius * 0.32), 1, ch - 1);
  for (let y = 0; y <= bMaxY; y += 2) {
    for (let x = bMinX; x <= bMaxX; x += 2) {
      if (fullData[(y * cw + x) * 4 + 3] > 160) {
        barSumX += x;
        barSumY += y;
        barCount++;
        if (y > headTop.y - wheelRadius * 0.08) {
          barDropExtent++;
        }
      }
    }
  }
  const barCenter: Pt2 =
    barCount > 15
      ? { x: barSumX / barCount, y: barSumY / barCount }
      : { x: headTop.x + dir * wheelRadius * 0.28, y: headTop.y - wheelRadius * 0.08 };
  const isDropBar = barCount > 0 ? barDropExtent / barCount > 0.16 : true;

  // Measure rim depth ratio & sample tire, tan-wall, rim, crank, bar tape, hood colors
  let rimOpaqueSamples = 0;
  let rimTotalSamples = 0;
  const tireSamples: Array<[number, number, number]> = [];
  const tanWallSamples: Array<[number, number, number]> = [];
  const rimSamples: Array<[number, number, number]> = [];

  for (const axle of [rearAxle, frontAxle]) {
    for (let a = 0; a < 24; a++) {
      const theta = Math.PI * 0.15 + (a / 24) * Math.PI * 1.15; // lower/side arcs away from fork/stays
      const cos = Math.cos(theta);
      const sin = Math.sin(theta);

      // Tire tread ring (~0.95 R)
      const tx = clamp(Math.round(axle.x + cos * wheelRadius * 0.95), 0, cw - 1);
      const ty = clamp(Math.round(axle.y + sin * wheelRadius * 0.95), 0, ch - 1);
      const to = (ty * cw + tx) * 4;
      if (fullData[to + 3] > 150) {
        tireSamples.push([fullData[to], fullData[to + 1], fullData[to + 2]]);
      }

      // Tan-wall / inner tire ring (~0.89 R)
      const wx = clamp(Math.round(axle.x + cos * wheelRadius * 0.89), 0, cw - 1);
      const wy = clamp(Math.round(axle.y + sin * wheelRadius * 0.89), 0, ch - 1);
      const wo = (wy * cw + wx) * 4;
      if (fullData[wo + 3] > 150) {
        const r = fullData[wo];
        const g = fullData[wo + 1];
        const b = fullData[wo + 2];
        const lum = r * 0.299 + g * 0.587 + b * 0.114;
        if (r > g + 8 && g > b + 8 && lum > 68 && lum < 195) {
          tanWallSamples.push([r, g, b]);
        }
      }

      // Rim band depth check (0.72 R .. 0.86 R)
      for (const frac of [0.85, 0.81, 0.77, 0.73]) {
        const rx = clamp(Math.round(axle.x + cos * wheelRadius * frac), 0, cw - 1);
        const ry = clamp(Math.round(axle.y + sin * wheelRadius * frac), 0, ch - 1);
        const ro = (ry * cw + rx) * 4;
        rimTotalSamples++;
        if (fullData[ro + 3] > 140) {
          rimOpaqueSamples++;
          if (frac >= 0.77) {
            rimSamples.push([fullData[ro], fullData[ro + 1], fullData[ro + 2]]);
          }
        }
      }
    }
  }

  const avgTuple = (arr: Array<[number, number, number]>, fallback: string): string => {
    if (arr.length < 4) return fallback;
    let sr = 0;
    let sg = 0;
    let sb = 0;
    for (const [r, g, b] of arr) {
      sr += r;
      sg += g;
      sb += b;
    }
    return rgbToHex(sr / arr.length, sg / arr.length, sb / arr.length);
  };

  const tireHex = avgTuple(tireSamples, '#16181e');
  const tireWallHex =
    tanWallSamples.length >= 6 ? avgTuple(tanWallSamples, '#b78954') : null;
  const rimHex = avgTuple(rimSamples, '#1c2028');
  const rimFill = rimTotalSamples > 0 ? rimOpaqueSamples / rimTotalSamples : 0.45;
  const rimDepthRatio = clamp(0.065 + rimFill * 0.11, 0.075, 0.175);

  const crankSample = sampleRegionMedianColor(
    fullData,
    cw,
    ch,
    bb.x,
    bb.y,
    wheelRadius * 0.22,
    wheelRadius * 0.22
  );
  const silverDrivetrain =
    Boolean(crankSample && crankSample.avgLum > 125 && crankSample.avgSat < 0.22);
  const crankHex = crankSample ? crankSample.hex : '#1d2129';

  const barSample = sampleRegionMedianColor(
    fullData,
    cw,
    ch,
    barCenter.x,
    barCenter.y,
    wheelRadius * 0.18,
    wheelRadius * 0.18
  );
  const barTapeHex = barSample ? barSample.hex : '#181b22';

  return {
    width: cw,
    height: ch,
    facingRight,
    rearAxle,
    frontAxle,
    wheelRadius,
    bb,
    forkCrown,
    headTop,
    seatCluster,
    seatStayJoin,
    saddleCenter,
    barCenter,
    isDropBar,
    rimDepthRatio,
    tireHex,
    tireWallHex,
    rimHex,
    crankHex,
    silverDrivetrain,
    barTapeHex,
    hoodHex: '#181a20',
  };
}

/**
 * Extracts a crisp 512x512 circular wheel texture directly from the user's photo,
 * cleanly repairing the small upper fork/stay overlap wedge from the opposite clear arc
 * so ZERO frame/fork remnants ever spin with the wheel.
 */
function extractCleanWheelTexture(
  sourceCanvas: HTMLCanvasElement,
  axle: Pt2,
  wheelRadius: number,
  isFront: boolean,
  anatomy: DetectedAnatomy
): THREE.CanvasTexture {
  const size = 512;
  const out = document.createElement('canvas');
  out.width = size;
  out.height = size;
  const ctx = out.getContext('2d')!;

  const s = wheelRadius * 2.04;
  ctx.clearRect(0, 0, size, size);
  ctx.drawImage(
    sourceCanvas,
    axle.x - s / 2,
    axle.y - s / 2,
    s,
    s,
    0,
    0,
    size,
    size
  );

  // Determine the occlusion direction angles (where fork / stays cross over the wheel in the photo)
  const blockAngles: Array<{ angle: number; halfWidth: number }> = [];
  if (isFront) {
    const forkAngle = Math.atan2(
      anatomy.forkCrown.y - axle.y,
      anatomy.forkCrown.x - axle.x
    );
    blockAngles.push({ angle: forkAngle, halfWidth: 0.34 });
  } else {
    const seatStayAngle = Math.atan2(
      anatomy.seatStayJoin.y - axle.y,
      anatomy.seatStayJoin.x - axle.x
    );
    const chainStayAngle = Math.atan2(
      anatomy.bb.y - axle.y,
      anatomy.bb.x - axle.x
    );
    blockAngles.push({ angle: seatStayAngle, halfWidth: 0.30 });
    blockAngles.push({ angle: chainStayAngle, halfWidth: 0.28 });
  }

  const imgData = ctx.getImageData(0, 0, size, size);
  const d = imgData.data;
  const copy = new Uint8ClampedArray(d);
  const half = size * 0.5;
  const wheelR = half * (1 / 1.02);

  const angleDiff = (a: number, b: number) => {
    let diff = a - b;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return Math.abs(diff);
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - half;
      const dy = y - half;
      const r = Math.hypot(dx, dy);
      const o = (y * size + x) * 4;

      if (r > wheelR * 1.015) {
        d[o + 3] = 0;
        continue;
      }

      const theta = Math.atan2(dy, dx);
      let occluded = false;
      for (const blk of blockAngles) {
        if (angleDiff(theta, blk.angle) <= blk.halfWidth) {
          occluded = true;
          break;
        }
      }

      if (occluded && r > wheelR * 0.14) {
        // Mirror from clean opposite angle (+PI) on the same wheel
        const srcX = clamp(Math.round(half - dx), 0, size - 1);
        const srcY = clamp(Math.round(half - dy), 0, size - 1);
        const so = (srcY * size + srcX) * 4;
        d[o] = copy[so];
        d[o + 1] = copy[so + 1];
        d[o + 2] = copy[so + 2];
        d[o + 3] = copy[so + 3];
      } else if (d[o + 3] < 95) {
        d[o + 3] = 0;
      } else {
        d[o + 3] = 255;
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  bleedRgbIntoTransparentBorder(out, 2);

  const tex = new THREE.CanvasTexture(out);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Cleans wheels and static crank/pedals out of the frame texture (preserving fork legs & stays),
 * then returns a crisp frame Canvas + RGB-bled texture for 1:1 photo projection.
 */
function buildCleanFrameCanvas(
  sourceCanvas: HTMLCanvasElement,
  anatomy: DetectedAnatomy,
  style: BikeHeroStyle
): HTMLCanvasElement {
  const cw = anatomy.width;
  const ch = anatomy.height;
  const out = document.createElement('canvas');
  out.width = cw;
  out.height = ch;
  const ctx = out.getContext('2d')!;
  ctx.drawImage(sourceCanvas, 0, 0);

  const imgData = ctx.getImageData(0, 0, cw, ch);
  const d = imgData.data;
  const R = anatomy.wheelRadius;
  const { rearAxle, frontAxle, bb, forkCrown, headTop, seatCluster, seatStayJoin } = anatomy;

  // Compute angles of the 3 structural tubes entering BB so we never erase them when removing the crank arm
  const tubeAngles = [
    Math.atan2(seatCluster.y - bb.y, seatCluster.x - bb.x),
    Math.atan2(headTop.y - bb.y, headTop.x - bb.x),
    Math.atan2(rearAxle.y - bb.y, rearAxle.x - bb.x),
  ];
  const angleDist = (a: number, b: number) => {
    let diff = a - b;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return Math.abs(diff);
  };

  const forkCorridor = R * 0.145;
  const stayCorridor = R * 0.125;

  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      const o = (y * cw + x) * 4;
      if (d[o + 3] < 80) {
        d[o + 3] = 0;
        continue;
      }

      const pt = { x, y };

      // 1. Erase front wheel except fork leg corridor & caliper area
      const dFront = dist2(pt, frontAxle);
      if (dFront < R * 1.04) {
        const segFork = pointToSegmentDist(pt, forkCrown, frontAxle);
        const maxKeepW = dFront > R * 0.78 ? forkCorridor * 0.72 : forkCorridor;
        if (segFork.dist > maxKeepW) {
          d[o + 3] = 0;
          continue;
        }
      }

      // 2. Erase rear wheel except seatstay, chainstay, and rear derailleur below axle
      const dRear = dist2(pt, rearAxle);
      if (dRear < R * 1.04) {
        const segSeat = pointToSegmentDist(pt, seatStayJoin, rearAxle);
        const segChain = pointToSegmentDist(pt, bb, rearAxle);
        const stayMaxW = dRear > R * 0.78 ? stayCorridor * 0.75 : stayCorridor;
        const nearDerailleur =
          dRear < R * 0.34 && y > rearAxle.y - R * 0.08 && Math.abs(x - rearAxle.x) < R * 0.18;
        if (segSeat.dist > stayMaxW && segChain.dist > stayMaxW && !nearDerailleur) {
          d[o + 3] = 0;
          continue;
        }
      }

      // 3. Erase static crank arm, pedals & outer chainring ring outside frame tube corridors
      const dBb = dist2(pt, bb);
      if (dBb > R * 0.14 && dBb < R * 0.58) {
        const a = Math.atan2(y - bb.y, x - bb.x);
        const nearTube = tubeAngles.some((ta) => angleDist(a, ta) < 0.25);
        if (!nearTube) {
          d[o + 3] = 0;
          continue;
        }
      }

      // Harden alpha for crisp cutout (zero edge fog)
      d[o + 3] = d[o + 3] >= 115 ? 255 : 0;
    }
  }

  // Optional subtle studio polish contrast without fog
  if (style === 'studio') {
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] === 0) continue;
      for (let c = 0; c < 3; c++) {
        const norm = d[i + c] / 255;
        // Mild S-curve keeping deep blacks crisp and highlights vibrant
        const s = norm < 0.5 ? 0.5 * Math.pow(norm * 2, 1.08) : 1 - 0.5 * Math.pow((1 - norm) * 2, 1.08);
        d[i + c] = clamp(Math.round(s * 255), 0, 255);
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  bleedRgbIntoTransparentBorder(out, 2);
  return out;
}

/**
 * Generates a watertight, closed, smooth-normal 3D tubular BufferGeometry
 * for any 2D silhouette zone mask with 1:1 photo UVs.
 */
function buildInflatedZoneGeometry(
  zoneMask: Uint8Array,
  gw: number,
  gh: number,
  worldScale: number,
  originX: number,
  originY: number,
  maxHalfThick: number,
  referenceRadiusCells: number,
  zCenterAtCell: (gx: number, gy: number) => number,
  zSideSign: 1 | -1 | 0 // 0 = centered symmetric body; +1 or -1 = lateral leg on one side
): THREE.BufferGeometry | null {
  let opaqueCount = 0;
  for (let i = 0; i < zoneMask.length; i++) {
    if (zoneMask[i]) opaqueCount++;
  }
  if (opaqueCount < 8) return null;

  const edtSq = computeSquaredEDT(zoneMask, gw, gh);
  const zRaw = new Float32Array(gw * gh);

  for (let i = 0; i < gw * gh; i++) {
    if (!zoneMask[i]) continue;
    const dist = Math.sqrt(edtSq[i]);
    const t = clamp(dist / referenceRadiusCells, 0, 1);
    // Circular / elliptical tube profile: perpendicular edge normal, plump rounded body
    zRaw[i] = maxHalfThick * Math.sqrt(Math.max(0, 1 - (1 - t) * (1 - t)));
  }

  // 2 gentle smoothing passes on interior cells to remove staircase tube ridges
  const zSmooth = new Float32Array(zRaw);
  const tmp = new Float32Array(gw * gh);
  for (let pass = 0; pass < 2; pass++) {
    tmp.set(zSmooth);
    for (let y = 1; y < gh - 1; y++) {
      for (let x = 1; x < gw - 1; x++) {
        const idx = y * gw + x;
        if (!zoneMask[idx]) continue;
        let sum = tmp[idx] * 2;
        let w = 2;
        for (const n of [idx - 1, idx + 1, idx - gw, idx + gw]) {
          if (zoneMask[n]) {
            sum += tmp[n];
            w += 1;
          }
        }
        zSmooth[idx] = sum / w;
      }
    }
  }

  const vCols = gw + 1;
  const vRows = gh + 1;
  const vertexCount = vCols * vRows;

  // Track which grid corners are actually referenced
  const cornerUsed = new Uint8Array(vertexCount);
  const frontIdx = new Int32Array(vertexCount).fill(-1);
  const backIdx = new Int32Array(vertexCount).fill(-1);
  const cornerZHalf = new Float32Array(vertexCount);
  const cornerZOff = new Float32Array(vertexCount);

  for (let cy = 0; cy < gh; cy++) {
    for (let cx = 0; cx < gw; cx++) {
      if (!zoneMask[cy * gw + cx]) continue;
      cornerUsed[cy * vCols + cx] = 1;
      cornerUsed[cy * vCols + cx + 1] = 1;
      cornerUsed[(cy + 1) * vCols + cx] = 1;
      cornerUsed[(cy + 1) * vCols + cx + 1] = 1;
    }
  }

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let vy = 0; vy < vRows; vy++) {
    for (let vx = 0; vx < vCols; vx++) {
      const vIdx = vy * vCols + vx;
      if (!cornerUsed[vIdx]) continue;

      let zSum = 0;
      let zOffSum = 0;
      let solidNeighbors = 0;
      for (const [cx, cy] of [
        [vx - 1, vy - 1],
        [vx, vy - 1],
        [vx - 1, vy],
        [vx, vy],
      ]) {
        if (cx >= 0 && cx < gw && cy >= 0 && cy < gh && zoneMask[cy * gw + cx]) {
          solidNeighbors++;
          zSum += zSmooth[cy * gw + cx];
          zOffSum += zCenterAtCell(cx, cy);
        }
      }

      // Pin perimeter corners cleanly to 0 thickness so front and back pinch shut with ZERO edge holes
      const zHalf = solidNeighbors === 4 ? zSum * 0.25 : 0;
      const zOff = solidNeighbors > 0 ? (zOffSum / solidNeighbors) * (zSideSign || 1) : 0;
      cornerZHalf[vIdx] = zHalf;
      cornerZOff[vIdx] = zSideSign === 0 ? 0 : zOff;

      const wx = ((vx / gw) * 1.0) * (gw * worldScale) - originX;
      const wy = originY - vy * worldScale;
      const u = vx / gw;
      const v = 1 - vy / gh;

      // Front vertex
      frontIdx[vIdx] = positions.length / 3;
      positions.push(wx, wy, cornerZOff[vIdx] + zHalf);
      uvs.push(u, v);

      // Back vertex (share perimeter vertex when zHalf === 0 for smooth silhouette normals)
      if (zHalf === 0) {
        backIdx[vIdx] = frontIdx[vIdx];
      } else {
        backIdx[vIdx] = positions.length / 3;
        positions.push(wx, wy, cornerZOff[vIdx] - zHalf);
        uvs.push(u, v);
      }
    }
  }

  for (let cy = 0; cy < gh; cy++) {
    for (let cx = 0; cx < gw; cx++) {
      if (!zoneMask[cy * gw + cx]) continue;
      const v00 = cy * vCols + cx;
      const v10 = cy * vCols + cx + 1;
      const v01 = (cy + 1) * vCols + cx;
      const v11 = (cy + 1) * vCols + cx + 1;

      // Front face (+Z, CCW when viewed from +Z)
      const f00 = frontIdx[v00];
      const f10 = frontIdx[v10];
      const f01 = frontIdx[v01];
      const f11 = frontIdx[v11];
      indices.push(f00, f01, f11, f00, f11, f10);

      // Back face (-Z, CCW when viewed from -Z)
      const b00 = backIdx[v00];
      const b10 = backIdx[v10];
      const b01 = backIdx[v01];
      const b11 = backIdx[v11];
      indices.push(b00, b11, b01, b00, b10, b11);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a true 3D spinning wheel textured with the user's actual wheel photo
 * plus real 3D Torus tire, Lathe aero rim, spokes, hub, rotor, and cassette.
 */
function buildPhotoWheel(
  wheelTex: THREE.Texture,
  tireHex: string,
  tireWallHex: string | null,
  rimHex: string,
  rimDepthRatio: number,
  wheelRadiusWorld: number,
  includeCassette: boolean,
  driveSideZ: 1 | -1,
  rotorTex: THREE.Texture
): THREE.Group {
  const wheel = new THREE.Group();
  const outerR = wheelRadiusWorld;
  const tireTubeR = outerR * 0.048;
  const rimOuter = outerR - tireTubeR * 0.72;
  const rimSectionDepth = outerR * clamp(rimDepthRatio, 0.075, 0.175);
  const rimInner = rimOuter - rimSectionDepth;

  // 1. Real 3D rubber tire
  const tireMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(tireHex),
    roughness: 0.88,
    metalness: 0.02,
  });
  const tireGeo = new THREE.TorusGeometry(outerR - tireTubeR, tireTubeR, 20, 72);
  const tireMesh = new THREE.Mesh(tireGeo, tireMat);
  tireMesh.castShadow = true;
  tireMesh.receiveShadow = true;
  wheel.add(tireMesh);

  if (tireWallHex) {
    const wallMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(tireWallHex),
      roughness: 0.75,
      metalness: 0.02,
    });
    const wallGeo = new THREE.TorusGeometry(outerR - tireTubeR - 0.004, tireTubeR * 0.80, 14, 64);
    wallGeo.scale(1, 1, 0.96);
    wheel.add(new THREE.Mesh(wallGeo, wallMat));
  }

  // 2. Real 3D Lathe rim barrel so oblique angles show true rim depth
  const rimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(rimHex),
    roughness: 0.36,
    metalness: 0.16,
    envMapIntensity: 0.35,
  });
  const rimProfile = [
    new THREE.Vector2(rimInner, 0),
    new THREE.Vector2(rimInner + 0.005, 0.010),
    new THREE.Vector2(rimOuter - 0.004, 0.013),
    new THREE.Vector2(rimOuter, 0.0105),
    new THREE.Vector2(rimOuter, -0.0105),
    new THREE.Vector2(rimOuter - 0.004, -0.013),
    new THREE.Vector2(rimInner + 0.005, -0.010),
    new THREE.Vector2(rimInner, 0),
  ];
  const rimGeo = new THREE.LatheGeometry(rimProfile, 64);
  rimGeo.rotateX(Math.PI / 2);
  const rimMesh = new THREE.Mesh(rimGeo, rimMat);
  rimMesh.castShadow = true;
  wheel.add(rimMesh);

  // 3. Exact photo-mapped wheel face discs nested flush inside the 3D rim/tire bead
  const faceRadius = rimOuter * 0.99;
  const faceGeo = new THREE.CircleGeometry(faceRadius, 64);
  const uvAttr = faceGeo.getAttribute('uv');
  const uvScale = faceRadius / (outerR * 1.02);
  for (let i = 0; i < uvAttr.count; i++) {
    const u = uvAttr.getX(i);
    const v = uvAttr.getY(i);
    uvAttr.setXY(i, 0.5 + (u - 0.5) * uvScale, 0.5 + (v - 0.5) * uvScale);
  }
  uvAttr.needsUpdate = true;
  const faceMat = new THREE.MeshStandardMaterial({
    map: wheelTex,
    color: 0xd8dce4,
    alphaTest: 0.45,
    transparent: false,
    roughness: 0.56,
    metalness: 0.05,
    envMapIntensity: 0.14,
  });

  for (const zSide of [-1, 1]) {
    const face = new THREE.Mesh(faceGeo, faceMat);
    face.position.z = zSide * 0.0124;
    if (zSide < 0) {
      face.rotation.y = Math.PI;
    }
    wheel.add(face);
  }

  // 4. 3D Central Hub + Flanges + Physical Spokes inside cavity
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0x20242c,
    roughness: 0.32,
    metalness: 0.78,
  });
  const hubGeo = new THREE.CylinderGeometry(0.020, 0.020, 0.088, 22);
  hubGeo.rotateX(Math.PI / 2);
  wheel.add(new THREE.Mesh(hubGeo, metalMat));

  for (const zOff of [-0.026, 0.026]) {
    const fGeo = new THREE.CylinderGeometry(0.028, 0.028, 0.005, 22);
    fGeo.rotateX(Math.PI / 2);
    const flange = new THREE.Mesh(fGeo, metalMat);
    flange.position.z = zOff;
    wheel.add(flange);
  }

  const spokeCount = 20;
  const spokeLen = Math.max(0.08, rimInner - 0.024);
  const spokeGeo = new THREE.CylinderGeometry(0.0011, 0.0011, spokeLen, 5);
  const spokes = new THREE.InstancedMesh(spokeGeo, metalMat, spokeCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < spokeCount; i++) {
    const a = (i / spokeCount) * Math.PI * 2;
    const flangeSide = i % 2 === 0 ? 1 : -1;
    const midR = 0.024 + spokeLen / 2;
    dummy.position.set(Math.cos(a) * midR, Math.sin(a) * midR, flangeSide * 0.010);
    dummy.rotation.set(0, 0, a - Math.PI / 2);
    dummy.rotateX(flangeSide * 0.085);
    dummy.updateMatrix();
    spokes.setMatrixAt(i, dummy.matrix);
  }
  spokes.instanceMatrix.needsUpdate = true;
  spokes.computeBoundingSphere();
  wheel.add(spokes);

  // 5. Perforated silver disc rotor on non-drive side
  const rotorSide = -driveSideZ;
  const rotorMat = new THREE.MeshStandardMaterial({
    map: rotorTex,
    alphaTest: 0.35,
    roughness: 0.24,
    metalness: 0.88,
    side: THREE.DoubleSide,
  });
  const rotorMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.155, 0.155), rotorMat);
  rotorMesh.position.z = rotorSide * 0.042;
  wheel.add(rotorMesh);

  // 6. Silver 10-speed cassette on drive side (rear wheel)
  if (includeCassette) {
    const cassetteMat = new THREE.MeshStandardMaterial({
      color: 0xcfd5dd,
      roughness: 0.25,
      metalness: 0.9,
    });
    const cassette = new THREE.Group();
    cassette.position.z = driveSideZ * 0.036;
    for (let c = 0; c < 10; c++) {
      const r = 0.058 - c * 0.0036;
      const cogGeo = new THREE.CylinderGeometry(r, r, 0.0022, 28);
      cogGeo.rotateX(Math.PI / 2);
      const cog = new THREE.Mesh(cogGeo, cassetteMat);
      cog.position.z = driveSideZ * (-0.013 + c * 0.0032);
      cassette.add(cog);
    }
    wheel.add(cassette);
  }

  return wheel;
}

function createRotorTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const cx = 128;
  const cy = 128;
  ctx.beginPath();
  ctx.arc(cx, cy, 122, 0, Math.PI * 2);
  ctx.arc(cx, cy, 88, 0, Math.PI * 2, true);
  ctx.fillStyle = '#cdd3db';
  ctx.fill('evenodd');

  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * 105, cy + Math.sin(a) * 105, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.strokeStyle = '#bcc2cb';
  ctx.lineWidth = 7;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 30, cy + Math.sin(a) * 30);
    ctx.lineTo(cx + Math.cos(a + 0.3) * 90, cy + Math.sin(a + 0.3) * 90);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds the true 3D spinning crankset, chainring, dual crank arms, and dual pedals
 * at the exact Bottom Bracket detected from the uploaded photo.
 */
function buildPhotoCrankset(
  crankHex: string,
  silverDrivetrain: boolean,
  driveSideZ: 1 | -1
): THREE.Group {
  const crankset = new THREE.Group();

  const crankMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(crankHex),
    roughness: silverDrivetrain ? 0.24 : 0.32,
    metalness: silverDrivetrain ? 0.88 : 0.65,
  });
  const ringMat = new THREE.MeshStandardMaterial({
    color: silverDrivetrain ? 0xbec5cf : 0x1b1f27,
    roughness: 0.3,
    metalness: 0.8,
  });
  const pedalMat = new THREE.MeshStandardMaterial({
    color: 0x16181e,
    roughness: 0.6,
    metalness: 0.18,
  });
  const spindleMat = new THREE.MeshStandardMaterial({
    color: 0xcbd2db,
    roughness: 0.22,
    metalness: 0.9,
  });

  // Outer 50T cutout chainring
  const outerShape = new THREE.Shape();
  const rOut = 0.098;
  const rIn = 0.045;
  const teeth = 48;
  for (let i = 0; i <= teeth * 2; i++) {
    const a = (i / (teeth * 2)) * Math.PI * 2;
    const r = i % 2 === 0 ? rOut : rOut - 0.0028;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) outerShape.moveTo(x, y);
    else outerShape.lineTo(x, y);
  }
  outerShape.closePath();
  const centerHole = new THREE.Path();
  centerHole.absarc(0, 0, 0.015, 0, Math.PI * 2, true);
  outerShape.holes.push(centerHole);

  for (let i = 0; i < 5; i++) {
    const a0 = (i / 5) * Math.PI * 2 + 0.16;
    const a1 = ((i + 1) / 5) * Math.PI * 2 - 0.16;
    const hole = new THREE.Path();
    hole.moveTo(Math.cos(a0) * rIn, Math.sin(a0) * rIn);
    hole.lineTo(Math.cos(a0 + 0.05) * (rOut - 0.015), Math.sin(a0 + 0.05) * (rOut - 0.015));
    hole.absarc(0, 0, rOut - 0.015, a0 + 0.05, a1 - 0.05, false);
    hole.lineTo(Math.cos(a1) * rIn, Math.sin(a1) * rIn);
    hole.absarc(0, 0, rIn, a1, a0, true);
    outerShape.holes.push(hole);
  }

  const ringGeo = new THREE.ExtrudeGeometry(outerShape, {
    depth: 0.004,
    bevelEnabled: true,
    bevelThickness: 0.0008,
    bevelSize: 0.0008,
    bevelSegments: 2,
  });
  ringGeo.translate(0, 0, -0.002);
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.position.z = driveSideZ * 0.047;
  ringMesh.castShadow = true;
  crankset.add(ringMesh);

  // Inner 34T ring
  const innerRingGeo = new THREE.TorusGeometry(0.064, 0.004, 10, 40);
  const innerRing = new THREE.Mesh(innerRingGeo, ringMat);
  innerRing.position.z = driveSideZ * 0.039;
  crankset.add(innerRing);

  // 5 chainring bolts
  const boltGeo = new THREE.CylinderGeometry(0.004, 0.004, 0.006, 10);
  boltGeo.rotateX(Math.PI / 2);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const bolt = new THREE.Mesh(boltGeo, spindleMat);
    bolt.position.set(Math.cos(a) * 0.052, Math.sin(a) * 0.052, driveSideZ * 0.048);
    crankset.add(bolt);
  }

  // Dual 180-deg crank arms & platform pedals
  const armLen = 0.166;
  const armGeo = new THREE.BoxGeometry(armLen, 0.026, 0.012);
  const pedalGeo = new THREE.BoxGeometry(0.072, 0.014, 0.062);
  const spindleGeo = new THREE.CylinderGeometry(0.0042, 0.0042, 0.034, 10);
  spindleGeo.rotateX(Math.PI / 2);

  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(armGeo, crankMat);
    arm.position.set(side * (armLen * 0.44), 0, side * 0.061);
    arm.castShadow = true;
    crankset.add(arm);

    const spindle = new THREE.Mesh(spindleGeo, spindleMat);
    spindle.position.set(side * (armLen - 0.014), 0, side * 0.078);
    crankset.add(spindle);

    const pedal = new THREE.Mesh(pedalGeo, pedalMat);
    pedal.position.set(side * (armLen - 0.014), 0, side * 0.102);
    pedal.castShadow = true;
    crankset.add(pedal);
  }

  return crankset;
}

export function buildPhotoBike3D(
  imageDataUrl: string,
  options: PhotoBike3DOptions
): RoadBikeRig {
  const root = new THREE.Group();
  const bikeBody = new THREE.Group();
  if (options.flipped) {
    bikeBody.rotation.y = Math.PI;
  }
  root.add(bikeBody);

  const frontWheel = new THREE.Group();
  const rearWheel = new THREE.Group();
  const crankset = new THREE.Group();
  bikeBody.add(frontWheel, rearWheel, crankset);

  const rig: RoadBikeRig = {
    root,
    frontWheel,
    rearWheel,
    crankset,
    spinDir: 1,
    dispose: () => {
      // Updated once async build finishes
    },
  };

  let disposed = false;
  const textures: THREE.Texture[] = [];

  const cleanup = () => {
    disposed = true;
    const geos = new Set<THREE.BufferGeometry>();
    const mats = new Set<THREE.Material>();
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        geos.add(m.geometry);
        if (Array.isArray(m.material)) {
          m.material.forEach((mat) => mats.add(mat));
        } else {
          mats.add(m.material);
        }
      }
    });
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
    textures.forEach((t) => t.dispose());
  };
  rig.dispose = cleanup;

  void (async () => {
    try {
      const img = await loadImg(imageDataUrl);
      if (disposed) return;

      // Work at crisp resolution up to 1100px wide
      const maxW = 1100;
      const maxH = 820;
      const scale0 = Math.min(
        1,
        maxW / Math.max(1, img.naturalWidth),
        maxH / Math.max(1, img.naturalHeight)
      );
      const rawW = Math.max(64, Math.round(img.naturalWidth * scale0));
      const rawH = Math.max(64, Math.round(img.naturalHeight * scale0));

      const rawCanvas = document.createElement('canvas');
      rawCanvas.width = rawW;
      rawCanvas.height = rawH;
      const rawCtx = rawCanvas.getContext('2d')!;
      rawCtx.clearRect(0, 0, rawW, rawH);
      rawCtx.drawImage(img, 0, 0, rawW, rawH);

      if (!hasAlphaBorder(rawCtx, rawW, rawH)) {
        removeBackgroundSmart(rawCtx, rawW, rawH, options.sensitivity);
      }

      const rawImgData = rawCtx.getImageData(0, 0, rawW, rawH).data;
      const bounds = findOpaqueBounds(rawImgData, rawW, rawH, 48) ?? {
        left: 0,
        top: 0,
        right: rawW - 1,
        bottom: rawH - 1,
      };
      const cw = Math.max(32, bounds.right - bounds.left + 1);
      const ch = Math.max(32, bounds.bottom - bounds.top + 1);

      const cropCanvas = document.createElement('canvas');
      cropCanvas.width = cw;
      cropCanvas.height = ch;
      cropCanvas
        .getContext('2d')!
        .drawImage(rawCanvas, bounds.left, bounds.top, cw, ch, 0, 0, cw, ch);

      const anatomy = detectBikeAnatomy(cropCanvas);
      const driveSideZ: 1 | -1 = anatomy.facingRight ? 1 : -1;
      rig.spinDir = anatomy.facingRight ? 1 : -1;

      // World normalization: wheel radius ~0.34m, fitted neatly inside 1.72m x 0.99m stage
      let worldScale = 0.34 / anatomy.wheelRadius;
      if (cw * worldScale > 1.72) {
        worldScale = 1.72 / cw;
      }
      if (ch * worldScale > 0.99) {
        worldScale = Math.min(worldScale, 0.99 / ch);
      }
      const wheelRadiusWorld = anatomy.wheelRadius * worldScale;
      const originX = (cw * worldScale) * 0.5 - 0.008;
      const originY = ch * worldScale; // Ground flush at y = 0

      const toWorld = (p: Pt2): THREE.Vector3 =>
        new THREE.Vector3(p.x * worldScale - originX, originY - p.y * worldScale, 0);

      // 1. Clean 360-deg wheel textures & 3D spinning wheels
      const frontWheelTex = extractCleanWheelTexture(
        cropCanvas,
        anatomy.frontAxle,
        anatomy.wheelRadius,
        true,
        anatomy
      );
      const rearWheelTex = extractCleanWheelTexture(
        cropCanvas,
        anatomy.rearAxle,
        anatomy.wheelRadius,
        false,
        anatomy
      );
      const rotorTex = createRotorTexture();
      textures.push(frontWheelTex, rearWheelTex, rotorTex);

      const fAxleW = toWorld(anatomy.frontAxle);
      const rAxleW = toWorld(anatomy.rearAxle);

      frontWheel.position.copy(fAxleW);
      const fWheelContent = buildPhotoWheel(
        frontWheelTex,
        anatomy.tireHex,
        anatomy.tireWallHex,
        anatomy.rimHex,
        anatomy.rimDepthRatio,
        wheelRadiusWorld,
        false,
        driveSideZ,
        rotorTex
      );
      frontWheel.add(fWheelContent);

      rearWheel.position.copy(rAxleW);
      const rWheelContent = buildPhotoWheel(
        rearWheelTex,
        anatomy.tireHex,
        anatomy.tireWallHex,
        anatomy.rimHex,
        anatomy.rimDepthRatio,
        wheelRadiusWorld,
        true,
        driveSideZ,
        rotorTex
      );
      rearWheel.add(rWheelContent);

      // 2. Build cleaned 1:1 photo frame canvas & partition into true 3D zones
      const frameCanvas = buildCleanFrameCanvas(cropCanvas, anatomy, options.style);
      const frameTex = new THREE.CanvasTexture(frameCanvas);
      frameTex.colorSpace = THREE.SRGBColorSpace;
      frameTex.anisotropy = 8;
      frameTex.needsUpdate = true;
      textures.push(frameTex);

      // High-detail mesh grid (~240 px across) for smooth rounded 3D tubes
      const gw = Math.min(240, cw);
      const gh = Math.max(48, Math.round((gw * ch) / cw));
      const gCanvas = document.createElement('canvas');
      gCanvas.width = gw;
      gCanvas.height = gh;
      const gCtx = gCanvas.getContext('2d')!;
      gCtx.drawImage(frameCanvas, 0, 0, gw, gh);
      const gData = gCtx.getImageData(0, 0, gw, gh).data;

      const mainMask = new Uint8Array(gw * gh);
      const saddleMask = new Uint8Array(gw * gh);
      const forkMask = new Uint8Array(gw * gh);
      const stayMask = new Uint8Array(gw * gh);

      const scaleG = cw / gw;
      const R_g = anatomy.wheelRadius / scaleG;
      const fCrownG = { x: anatomy.forkCrown.x / scaleG, y: anatomy.forkCrown.y / scaleG };
      const fAxleG = { x: anatomy.frontAxle.x / scaleG, y: anatomy.frontAxle.y / scaleG };
      const rAxleG = { x: anatomy.rearAxle.x / scaleG, y: anatomy.rearAxle.y / scaleG };
      const seatJoinG = { x: anatomy.seatStayJoin.x / scaleG, y: anatomy.seatStayJoin.y / scaleG };
      const bbG = { x: anatomy.bb.x / scaleG, y: anatomy.bb.y / scaleG };
      const saddleG = { x: anatomy.saddleCenter.x / scaleG, y: anatomy.saddleCenter.y / scaleG };

      for (let gy = 0; gy < gh; gy++) {
        for (let gx = 0; gx < gw; gx++) {
          const idx = gy * gw + gx;
          if (gData[idx * 4 + 3] < 110) continue;

          const p = { x: gx, y: gy };

          // Saddle zone (wide 3D saddle shell)
          if (
            Math.abs(gx - saddleG.x) < R_g * 0.45 &&
            gy <= saddleG.y + R_g * 0.13 &&
            gy >= saddleG.y - R_g * 0.16
          ) {
            saddleMask[idx] = 1;
            continue;
          }

          // Fork blades zone (split into left & right 3D legs straddling front wheel)
          const segFork = pointToSegmentDist(p, fCrownG, fAxleG);
          if (segFork.t > 0.06 && segFork.dist < R_g * 0.18 && gy > fCrownG.y) {
            forkMask[idx] = 1;
            continue;
          }

          // Rear seatstays & chainstays zone (split into left & right 3D stays straddling rear wheel)
          const segSeat = pointToSegmentDist(p, seatJoinG, rAxleG);
          const segChain = pointToSegmentDist(p, bbG, rAxleG);
          if (
            (segSeat.t > 0.12 && segSeat.dist < R_g * 0.16) ||
            (segChain.t > 0.18 && segChain.dist < R_g * 0.16)
          ) {
            stayMask[idx] = 1;
            continue;
          }

          mainMask[idx] = 1;
        }
      }

      // Crisp PBR photo material: low envMapIntensity + neutral color multiplier prevents washed-out fog
      const frameMat = new THREE.MeshStandardMaterial({
        map: frameTex,
        color: options.style === 'studio' ? 0xd2d7df : 0xd9dde5,
        roughness: options.style === 'studio' ? 0.34 : options.style === 'original' ? 0.84 : 0.62,
        metalness: options.style === 'studio' ? 0.06 : 0.02,
        envMapIntensity: options.style === 'studio' ? 0.22 : 0.12,
        alphaTest: 0.45,
        transparent: false,
      });

      const gridCellScale = worldScale * scaleG;

      // Build Main Frame 3D tubular body
      const mainGeo = buildInflatedZoneGeometry(
        mainMask,
        gw,
        gh,
        gridCellScale,
        originX,
        originY,
        0.024,
        Math.max(2.2, R_g * 0.08),
        () => 0,
        0
      );
      if (mainGeo) {
        const mainMesh = new THREE.Mesh(mainGeo, frameMat);
        mainMesh.castShadow = true;
        mainMesh.receiveShadow = true;
        bikeBody.add(mainMesh);
      }

      // Build 3D Wide Saddle (~0.136m total width)
      const saddleGeo = buildInflatedZoneGeometry(
        saddleMask,
        gw,
        gh,
        gridCellScale,
        originX,
        originY,
        0.064,
        Math.max(2.0, R_g * 0.07),
        () => 0,
        0
      );
      if (saddleGeo) {
        const saddleMesh = new THREE.Mesh(saddleGeo, frameMat);
        saddleMesh.castShadow = true;
        saddleMesh.receiveShadow = true;
        bikeBody.add(saddleMesh);
      }

      // Build Left & Right 3D Fork Blades straddling the front wheel
      const forkZAt = (gx: number, gy: number) => {
        const seg = pointToSegmentDist({ x: gx, y: gy }, fCrownG, fAxleG);
        return 0.017 + seg.t * 0.032; // widens from 17mm at crown to 49mm at front axle
      };
      for (const side of [-1, 1] as const) {
        const fGeo = buildInflatedZoneGeometry(
          forkMask,
          gw,
          gh,
          gridCellScale,
          originX,
          originY,
          0.012,
          Math.max(1.8, R_g * 0.055),
          forkZAt,
          side
        );
        if (fGeo) {
          const fMesh = new THREE.Mesh(fGeo, frameMat);
          fMesh.castShadow = true;
          bikeBody.add(fMesh);
        }
      }

      // Build Left & Right 3D Rear Stays straddling the rear wheel + cassette
      const stayZAt = (gx: number, gy: number) => {
        const s1 = pointToSegmentDist({ x: gx, y: gy }, seatJoinG, rAxleG);
        const s2 = pointToSegmentDist({ x: gx, y: gy }, bbG, rAxleG);
        const t = s1.dist < s2.dist ? s1.t : s2.t;
        return 0.018 + t * 0.041; // widens from 18mm at BB/seat-cluster to 59mm at rear dropouts
      };
      for (const side of [-1, 1] as const) {
        const sGeo = buildInflatedZoneGeometry(
          stayMask,
          gw,
          gh,
          gridCellScale,
          originX,
          originY,
          0.011,
          Math.max(1.6, R_g * 0.05),
          stayZAt,
          side
        );
        if (sGeo) {
          const sMesh = new THREE.Mesh(sGeo, frameMat);
          sMesh.castShadow = true;
          bikeBody.add(sMesh);
        }
      }

      // 3. True 3D Wide Handlebars & Hoods matching photo cockpit colors + bar style
      const barCenterW = toWorld(anatomy.barCenter);
      const headTopW = toWorld(anatomy.headTop);
      const barMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(anatomy.barTapeHex),
        roughness: 0.68,
        metalness: 0.05,
      });
      const hoodMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(anatomy.hoodHex),
        roughness: 0.56,
        metalness: 0.08,
      });

      const barStemX = anatomy.isDropBar
        ? barCenterW.x - (anatomy.facingRight ? 0.04 : -0.04)
        : barCenterW.x;
      const barTopY = anatomy.isDropBar
        ? Math.max(headTopW.y + 0.03, barCenterW.y + 0.035)
        : barCenterW.y;
      const barHalfWidth = 0.195;

      // Horizontal aero crossbar spanning Z = -0.195 .. +0.195
      const topBarCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(barStemX, barTopY, -barHalfWidth),
        new THREE.Vector3(barStemX, barTopY, 0),
        new THREE.Vector3(barStemX, barTopY, barHalfWidth),
      ]);
      const topBarMesh = new THREE.Mesh(
        new THREE.TubeGeometry(topBarCurve, 12, 0.0125, 10, false),
        barMat
      );
      topBarMesh.castShadow = true;
      bikeBody.add(topBarMesh);

      if (anatomy.isDropBar) {
        const dir = anatomy.facingRight ? 1 : -1;
        for (const side of [-1, 1]) {
          const z = side * barHalfWidth;
          const dropCurve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(barStemX, barTopY, z),
            new THREE.Vector3(barStemX + dir * 0.068, barTopY - 0.006, z),
            new THREE.Vector3(barStemX + dir * 0.084, barTopY - 0.062, z),
            new THREE.Vector3(barStemX + dir * 0.046, barTopY - 0.114, z),
            new THREE.Vector3(barStemX - dir * 0.020, barTopY - 0.112, z),
          ]);
          const dropMesh = new THREE.Mesh(
            new THREE.TubeGeometry(dropCurve, 18, 0.0115, 10, false),
            barMat
          );
          dropMesh.castShadow = true;
          bikeBody.add(dropMesh);

          const hood = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.042, 0.025), hoodMat);
          hood.position.set(barStemX + dir * 0.070, barTopY + 0.020, z);
          hood.rotation.z = dir * -0.24;
          hood.castShadow = true;
          bikeBody.add(hood);
        }
      } else {
        // Swept flat bar grips
        for (const side of [-1, 1]) {
          const grip = new THREE.Mesh(
            new THREE.CylinderGeometry(0.014, 0.014, 0.11, 12),
            barMat
          );
          grip.rotation.x = Math.PI / 2;
          grip.position.set(barStemX, barTopY, side * (barHalfWidth - 0.03));
          grip.castShadow = true;
          bikeBody.add(grip);
        }
      }

      // 4. True 3D Spinning Crankset & Pedals at detected Bottom Bracket
      const bbW = toWorld(anatomy.bb);
      crankset.position.copy(bbW);
      crankset.add(
        buildPhotoCrankset(anatomy.crankHex, anatomy.silverDrivetrain, driveSideZ)
      );
    } catch (err) {
      console.error('Failed to reconstruct 3D photo bike:', err);
    }
  })();

  return rig;
}
