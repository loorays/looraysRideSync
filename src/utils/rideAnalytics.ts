import type { GpsPoint, RideRecord } from '@/src/types/ride';
import { computeMaxHeartRateFromAge, DEFAULT_USER_AGE } from '@/src/utils/format';

export interface AthleteThresholds {
  ftpWatts: number;
  ftpSource: 'custom' | 'auto';
  maxHeartRateBpm: number;
  maxHrSource: 'custom' | 'auto';
}

export type EffortCategory =
  | 'recovery'
  | 'endurance'
  | 'tempo'
  | 'threshold'
  | 'intervals';

export interface ZoneBucket {
  zone: string; // e.g. 'Z1'..'Z7'
  minVal: number;
  maxVal: number | null;
  seconds: number;
  pct: number; // 0..100
  color: string;
}

export interface RideZoneAnalysis {
  hasPower: boolean;
  hasHr: boolean;
  powerTotalSeconds: number;
  hrTotalSeconds: number;
  powerZones: ZoneBucket[];
  hrZones: ZoneBucket[];
  effortCategory: EffortCategory;
  effortSource: 'power' | 'hr';
  ftpWatts: number;
  maxHeartRateBpm: number;
}

const POWER_ZONE_COLORS = [
  '#94A3B8', // Z1 Active Recovery
  '#38BDF8', // Z2 Endurance
  '#10B981', // Z3 Tempo
  '#F59E0B', // Z4 Threshold
  '#F97316', // Z5 VO2 Max
  '#EF4444', // Z6 Anaerobic
  '#A855F7', // Z7 Neuromuscular
] as const;

const HR_ZONE_COLORS = [
  '#94A3B8', // Z1 Recovery
  '#38BDF8', // Z2 Aerobic
  '#10B981', // Z3 Tempo
  '#F59E0B', // Z4 Threshold
  '#EF4444', // Z5 Max / VO2
] as const;

interface NormalizedTrackData {
  timeSec: Float64Array;
  medianStepSec: number;
}

function normalizeTrackTimeline(ride: RideRecord): NormalizedTrackData | null {
  const pts = ride.parsedData?.gpsTrack;
  if (!pts || pts.length < 2) return null;

  const n = pts.length;
  const timeSec = new Float64Array(n);

  let validTsCount = 0;
  let firstValidTsMs: number | null = null;
  for (let i = 0; i < n; i++) {
    const ts = pts[i].timestamp;
    if (ts !== null && Number.isFinite(ts) && ts > 0) {
      validTsCount += 1;
      if (firstValidTsMs === null) firstValidTsMs = ts;
    }
  }

  const hasRealTimestamps = validTsCount >= Math.max(2, Math.floor(n * 0.5)) && firstValidTsMs !== null;
  const fallbackTotalSec = Math.max(
    n - 1,
    ride.movingTimeSeconds ?? ride.parsedData?.elapsedTimeSeconds ?? n - 1
  );
  const fallbackStep = fallbackTotalSec / Math.max(1, n - 1);

  let prevTimeSec = 0;
  const rawSteps: number[] = [];

  for (let i = 0; i < n; i++) {
    const pt = pts[i];
    if (hasRealTimestamps && firstValidTsMs !== null) {
      const ts = pt.timestamp;
      if (ts !== null && Number.isFinite(ts) && ts >= firstValidTsMs) {
        const sec = (ts - firstValidTsMs) / 1000;
        const clampedSec = Math.max(prevTimeSec, sec);
        if (i > 0) {
          const dt = clampedSec - prevTimeSec;
          if (dt > 0 && dt <= 30) rawSteps.push(dt);
        }
        timeSec[i] = clampedSec;
        prevTimeSec = clampedSec;
      } else {
        timeSec[i] = i === 0 ? 0 : prevTimeSec + fallbackStep;
        prevTimeSec = timeSec[i];
      }
    } else {
      timeSec[i] = i * fallbackStep;
      if (i > 0) rawSteps.push(fallbackStep);
    }
  }

  let medianStepSec = fallbackStep;
  if (rawSteps.length > 0) {
    rawSteps.sort((a, b) => a - b);
    medianStepSec = rawSteps[Math.floor(rawSteps.length / 2)];
  }
  medianStepSec = Math.max(1, Math.min(15, medianStepSec));

  return { timeSec, medianStepSec };
}

export interface RidePeakPowers {
  peak5s: number | null;
  peak1m: number | null;
  peak5m: number | null;
  peak20m: number | null;
}

/**
 * Compute O(N) sliding-window best average power over 1s time buckets (5s, 60s, 300s, 1200s).
 * Supports both dense 1Hz tracks and downsampled (~1000-pt) tracks via linear interpolation across <= 25s gaps.
 */
export function computeRidePeakPowers(ride: RideRecord): RidePeakPowers {
  const pts = ride.parsedData?.gpsTrack;
  if (!pts || pts.length < 5) {
    return { peak5s: null, peak1m: null, peak5m: null, peak20m: null };
  }

  const timeline = normalizeTrackTimeline(ride);
  if (!timeline) {
    return { peak5s: null, peak1m: null, peak5m: null, peak20m: null };
  }

  const { timeSec } = timeline;
  const samples: { t: number; p: number }[] = [];
  for (let i = 0; i < pts.length; i++) {
    const pwr = pts[i].power;
    if (pwr !== null && Number.isFinite(pwr) && pwr >= 0 && pwr <= 2500) {
      samples.push({ t: Math.round(timeSec[i]), p: pwr });
    }
  }

  if (samples.length < 4) {
    return { peak5s: null, peak1m: null, peak5m: null, peak20m: null };
  }

  const maxT = Math.min(samples[samples.length - 1].t, 86400);
  if (maxT < 5) {
    return { peak5s: null, peak1m: null, peak5m: null, peak20m: null };
  }

  const gridLen = maxT + 1;
  const gridPower = new Float32Array(gridLen);
  const gridValid = new Uint8Array(gridLen);

  for (let i = 0; i < samples.length; i++) {
    const cur = samples[i];
    if (cur.t >= 0 && cur.t < gridLen) {
      gridPower[cur.t] = cur.p;
      gridValid[cur.t] = 1;
    }
    if (i < samples.length - 1) {
      const next = samples[i + 1];
      const dt = next.t - cur.t;
      if (dt > 1 && dt <= 25) {
        for (let s = 1; s < dt; s++) {
          const idx = cur.t + s;
          if (idx >= 0 && idx < gridLen) {
            const frac = s / dt;
            gridPower[idx] = cur.p + (next.p - cur.p) * frac;
            gridValid[idx] = 1;
          }
        }
      }
    }
  }

  const prefixSum = new Float64Array(gridLen + 1);
  const prefixValid = new Int32Array(gridLen + 1);
  for (let i = 0; i < gridLen; i++) {
    prefixSum[i + 1] = prefixSum[i] + (gridValid[i] ? gridPower[i] : 0);
    prefixValid[i + 1] = prefixValid[i] + gridValid[i];
  }

  const bestWindow = (winSec: number): number | null => {
    if (gridLen < winSec) return null;
    const minValid = Math.ceil(winSec * 0.8);
    let bestAvg: number | null = null;
    for (let end = winSec; end <= gridLen; end++) {
      const start = end - winSec;
      const validCount = prefixValid[end] - prefixValid[start];
      if (validCount < minValid) continue;
      const avg = (prefixSum[end] - prefixSum[start]) / winSec;
      if (bestAvg === null || avg > bestAvg) {
        bestAvg = avg;
      }
    }
    return bestAvg !== null ? Math.round(bestAvg) : null;
  };

  let peak5s = bestWindow(5);
  const maxSessionPower = ride.parsedData?.maxPower ?? null;
  if (peak5s !== null && maxSessionPower !== null && maxSessionPower > 0) {
    peak5s = Math.min(peak5s, Math.round(maxSessionPower));
  }

  return {
    peak5s,
    peak1m: bestWindow(60),
    peak5m: bestWindow(300),
    peak20m: bestWindow(1200),
  };
}

/**
 * Resolve effective FTP and Max Heart Rate thresholds (using custom user values when configured,
 * or estimating cleanly from the rider's FIT history).
 */
export function resolveAthleteThresholds(
  rides: RideRecord[],
  customFtpWatts?: number | null,
  customMaxHrBpm?: number | null,
  userAge?: number | null
): AthleteThresholds {
  let ftpWatts = 220;
  let ftpSource: 'custom' | 'auto' = 'auto';

  if (
    typeof customFtpWatts === 'number' &&
    Number.isFinite(customFtpWatts) &&
    customFtpWatts >= 60 &&
    customFtpWatts <= 650
  ) {
    ftpWatts = Math.round(customFtpWatts);
    ftpSource = 'custom';
  } else {
    let best20m = 0;
    let bestFallbackFtp = 0;
    for (const r of rides) {
      const peaks = computeRidePeakPowers(r);
      if (peaks.peak20m && peaks.peak20m > best20m) {
        best20m = peaks.peak20m;
      }
      const np = r.parsedData?.normalizedPower;
      const avgP = r.parsedData?.avgPower;
      if (np && np > bestFallbackFtp) bestFallbackFtp = np;
      else if (avgP && avgP * 1.05 > bestFallbackFtp) bestFallbackFtp = avgP * 1.05;
    }
    if (best20m > 0) {
      ftpWatts = Math.max(80, Math.min(500, Math.round(best20m * 0.95)));
    } else if (bestFallbackFtp > 0) {
      ftpWatts = Math.max(80, Math.min(500, Math.round(bestFallbackFtp)));
    }
  }

  let maxHeartRateBpm = computeMaxHeartRateFromAge(DEFAULT_USER_AGE);
  let maxHrSource: 'custom' | 'auto' = 'auto';

  if (
    typeof userAge === 'number' &&
    Number.isFinite(userAge) &&
    userAge >= 10 &&
    userAge <= 100
  ) {
    maxHeartRateBpm = computeMaxHeartRateFromAge(userAge);
    maxHrSource = 'custom';
  } else if (
    typeof customMaxHrBpm === 'number' &&
    Number.isFinite(customMaxHrBpm) &&
    customMaxHrBpm >= 120 &&
    customMaxHrBpm <= 230
  ) {
    maxHeartRateBpm = Math.round(customMaxHrBpm);
    maxHrSource = 'custom';
  } else {
    let observedMaxHr = 0;
    for (const r of rides) {
      const sessMax = r.parsedData?.maxHeartRate;
      if (sessMax && sessMax > observedMaxHr && sessMax <= 225) {
        observedMaxHr = sessMax;
      }
      const pts = r.parsedData?.gpsTrack ?? [];
      for (let i = 0; i < pts.length; i++) {
        const hr = pts[i].heartRate;
        if (hr && hr > observedMaxHr && hr <= 225) {
          observedMaxHr = hr;
        }
      }
    }
    if (observedMaxHr >= 160) {
      maxHeartRateBpm = Math.round(observedMaxHr);
    }
  }

  return {
    ftpWatts,
    ftpSource,
    maxHeartRateBpm,
    maxHrSource,
  };
}

/**
 * Compute time-weighted Z1–Z7 power zones, Z1–Z5 heart-rate zones, and dominant ride effort type.
 */
export function computeRideZoneAnalysis(
  ride: RideRecord,
  thresholds: AthleteThresholds
): RideZoneAnalysis {
  const pts: GpsPoint[] = ride.parsedData?.gpsTrack ?? [];
  const timeline = normalizeTrackTimeline(ride);

  const powerSeconds = new Float64Array(7);
  const hrSeconds = new Float64Array(5);
  let validPowerPoints = 0;
  let validHrPoints = 0;

  const ftp = thresholds.ftpWatts;
  const maxHr = thresholds.maxHeartRateBpm;

  if (pts.length >= 2 && timeline) {
    const { timeSec, medianStepSec } = timeline;
    for (let i = 0; i < pts.length; i++) {
      let dt = medianStepSec;
      if (i < pts.length - 1) {
        const rawDt = timeSec[i + 1] - timeSec[i];
        if (rawDt > 0 && rawDt <= 30) {
          dt = Math.max(1, rawDt);
        }
      }

      const pt = pts[i];
      if (pt.power !== null && Number.isFinite(pt.power) && pt.power >= 0 && pt.power <= 2500) {
        validPowerPoints += 1;
        const ratio = pt.power / ftp;
        let idx = 0;
        if (ratio < 0.55) idx = 0;
        else if (ratio < 0.75) idx = 1;
        else if (ratio < 0.90) idx = 2;
        else if (ratio < 1.05) idx = 3;
        else if (ratio < 1.20) idx = 4;
        else if (ratio < 1.50) idx = 5;
        else idx = 6;
        powerSeconds[idx] += dt;
      }

      if (
        pt.heartRate !== null &&
        Number.isFinite(pt.heartRate) &&
        pt.heartRate >= 40 &&
        pt.heartRate <= 235
      ) {
        validHrPoints += 1;
        const ratio = pt.heartRate / maxHr;
        let idx = 0;
        if (ratio < 0.60) idx = 0;
        else if (ratio < 0.70) idx = 1;
        else if (ratio < 0.80) idx = 2;
        else if (ratio < 0.90) idx = 3;
        else idx = 4;
        hrSeconds[idx] += dt;
      }
    }
  }

  const hasPower = validPowerPoints >= 5;
  const hasHr = validHrPoints >= 5;

  let powerTotal = 0;
  for (let i = 0; i < 7; i++) powerTotal += powerSeconds[i];
  let hrTotal = 0;
  for (let i = 0; i < 5; i++) hrTotal += hrSeconds[i];

  const powerCutoffs = [
    [0, Math.round(ftp * 0.55) - 1],
    [Math.round(ftp * 0.55), Math.round(ftp * 0.75) - 1],
    [Math.round(ftp * 0.75), Math.round(ftp * 0.9) - 1],
    [Math.round(ftp * 0.9), Math.round(ftp * 1.05) - 1],
    [Math.round(ftp * 1.05), Math.round(ftp * 1.2) - 1],
    [Math.round(ftp * 1.2), Math.round(ftp * 1.5) - 1],
    [Math.round(ftp * 1.5), null],
  ] as const;

  const powerZones: ZoneBucket[] = powerCutoffs.map(([minVal, maxVal], i) => ({
    zone: `Z${i + 1}`,
    minVal,
    maxVal,
    seconds: Math.round(powerSeconds[i]),
    pct: powerTotal > 0 ? Math.round((powerSeconds[i] / powerTotal) * 100) : 0,
    color: POWER_ZONE_COLORS[i],
  }));

  const hrCutoffs = [
    [0, Math.round(maxHr * 0.6) - 1],
    [Math.round(maxHr * 0.6), Math.round(maxHr * 0.7) - 1],
    [Math.round(maxHr * 0.7), Math.round(maxHr * 0.8) - 1],
    [Math.round(maxHr * 0.8), Math.round(maxHr * 0.9) - 1],
    [Math.round(maxHr * 0.9), null],
  ] as const;

  const hrZones: ZoneBucket[] = hrCutoffs.map(([minVal, maxVal], i) => ({
    zone: `Z${i + 1}`,
    minVal,
    maxVal,
    seconds: Math.round(hrSeconds[i]),
    pct: hrTotal > 0 ? Math.round((hrSeconds[i] / hrTotal) * 100) : 0,
    color: HR_ZONE_COLORS[i],
  }));

  let effortCategory: EffortCategory = 'endurance';
  let effortSource: 'power' | 'hr' = hasPower ? 'power' : 'hr';

  if (hasPower && powerTotal > 0) {
    const r = Array.from(powerSeconds, (s) => s / powerTotal);
    const highRatio = r[4] + r[5] + r[6];
    const sprintRatio = r[5] + r[6];
    if (highRatio >= 0.14 || sprintRatio >= 0.06) {
      effortCategory = 'intervals';
    } else if (r[3] >= 0.20 || r[3] + highRatio >= 0.28) {
      effortCategory = 'threshold';
    } else if (r[2] >= 0.28 || r[2] + r[3] >= 0.42) {
      effortCategory = 'tempo';
    } else if (r[1] + r[2] >= 0.45 || r[1] >= 0.34) {
      effortCategory = 'endurance';
    } else if (r[0] >= 0.58) {
      effortCategory = 'recovery';
    } else {
      effortCategory = 'endurance';
    }
  } else if (hasHr && hrTotal > 0) {
    effortSource = 'hr';
    const r = Array.from(hrSeconds, (s) => s / hrTotal);
    if (r[4] >= 0.14) {
      effortCategory = 'intervals';
    } else if (r[3] + r[4] >= 0.30 || r[3] >= 0.24) {
      effortCategory = 'threshold';
    } else if (r[2] >= 0.30 || r[2] + r[3] >= 0.45) {
      effortCategory = 'tempo';
    } else if (r[1] + r[2] >= 0.45 || r[1] >= 0.32) {
      effortCategory = 'endurance';
    } else if (r[0] >= 0.58) {
      effortCategory = 'recovery';
    } else {
      effortCategory = 'endurance';
    }
  }

  return {
    hasPower,
    hasHr,
    powerTotalSeconds: Math.round(powerTotal),
    hrTotalSeconds: Math.round(hrTotal),
    powerZones,
    hrZones,
    effortCategory,
    effortSource,
    ftpWatts: ftp,
    maxHeartRateBpm: maxHr,
  };
}
