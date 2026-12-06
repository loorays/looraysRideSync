import type { Language } from '@/src/i18n/translations';
import type { GpsPoint, ParsedFitData, RideRecord } from '@/src/types/ride';

export const MAX_STITCH_COUNT = 3;
export const MAX_STITCH_GAP_METERS = 3000;

export interface StitchValidationResult {
  canStitch: boolean;
  orderedRides: RideRecord[];
  maxGapMeters: number | null;
  gapListMeters: number[];
  reason: 'too_few' | 'too_many' | 'missing_gps' | 'gap_too_large' | 'ok';
}

export function extractValidTrackPoints(raw: GpsPoint[] | undefined): GpsPoint[] {
  if (!raw || raw.length === 0) return [];
  return raw.filter(
    (pt) =>
      Number.isFinite(pt.lat) &&
      Number.isFinite(pt.lng) &&
      (Math.abs(pt.lat) > 0.0001 || Math.abs(pt.lng) > 0.0001)
  );
}

export function haversineDistanceMeters(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h =
    sinDLat * sinDLat +
    Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
}

export function formatGapDistance(meters: number, lang: Language): string {
  if (meters < 1000) {
    return `${Math.round(meters)} m`;
  }
  return lang === 'zh'
    ? `${(meters / 1000).toFixed(2)} km`
    : `${(meters / 1000).toFixed(2)} km`;
}

function getRideTimestampMs(ride: RideRecord): number {
  const iso = ride.rideTime ?? ride.importedAt;
  if (!iso) return 0;
  const ts = new Date(iso).getTime();
  return Number.isNaN(ts) ? 0 : ts;
}

function permute<T>(items: T[]): T[][] {
  if (items.length <= 1) return [items];
  const result: T[][] = [];
  for (let i = 0; i < items.length; i++) {
    const rest = [...items.slice(0, i), ...items.slice(i + 1)];
    for (const sub of permute(rest)) {
      result.push([items[i], ...sub]);
    }
  }
  return result;
}

function evaluateChainGaps(
  chain: { ride: RideRecord; start: GpsPoint; end: GpsPoint }[]
): { gaps: number[]; maxGap: number; totalGap: number } {
  const gaps: number[] = [];
  let maxGap = 0;
  let totalGap = 0;
  for (let i = 0; i < chain.length - 1; i++) {
    const gap = haversineDistanceMeters(chain[i].end, chain[i + 1].start);
    gaps.push(gap);
    if (gap > maxGap) maxGap = gap;
    totalGap += gap;
  }
  return { gaps, maxGap, totalGap };
}

export function validateAndOrderStitchRides(rides: RideRecord[]): StitchValidationResult {
  if (rides.length < 2) {
    return {
      canStitch: false,
      orderedRides: rides,
      maxGapMeters: null,
      gapListMeters: [],
      reason: 'too_few',
    };
  }
  if (rides.length > MAX_STITCH_COUNT) {
    return {
      canStitch: false,
      orderedRides: rides.slice(0, MAX_STITCH_COUNT),
      maxGapMeters: null,
      gapListMeters: [],
      reason: 'too_many',
    };
  }

  const prepared = rides.map((ride) => {
    const pts = extractValidTrackPoints(ride.parsedData?.gpsTrack);
    return {
      ride,
      pts,
      ts: getRideTimestampMs(ride),
    };
  });

  if (prepared.some((item) => item.pts.length < 2)) {
    return {
      canStitch: false,
      orderedRides: rides,
      maxGapMeters: null,
      gapListMeters: [],
      reason: 'missing_gps',
    };
  }

  // Chronological order (earliest first) is checked first so normal ride segments stitch in time sequence
  const chrono = [...prepared].sort((a, b) => a.ts - b.ts);
  const chronoNodes = chrono.map((item) => ({
    ride: item.ride,
    start: item.pts[0],
    end: item.pts[item.pts.length - 1],
  }));
  const chronoEval = evaluateChainGaps(chronoNodes);

  if (chronoEval.maxGap <= MAX_STITCH_GAP_METERS) {
    return {
      canStitch: true,
      orderedRides: chronoNodes.map((n) => n.ride),
      maxGapMeters: chronoEval.maxGap,
      gapListMeters: chronoEval.gaps,
      reason: 'ok',
    };
  }

  // Check alternate permutations (up to 6 for <=3 tracks) in case segments were recorded out of order
  const allPerms = permute(chronoNodes);
  let bestPerm = chronoNodes;
  let bestEval = chronoEval;

  for (const perm of allPerms) {
    const evaluated = evaluateChainGaps(perm);
    const currentIsOk = evaluated.maxGap <= MAX_STITCH_GAP_METERS;
    const bestIsOk = bestEval.maxGap <= MAX_STITCH_GAP_METERS;

    if (currentIsOk && !bestIsOk) {
      bestPerm = perm;
      bestEval = evaluated;
    } else if (currentIsOk === bestIsOk) {
      if (
        evaluated.maxGap < bestEval.maxGap - 1 ||
        (Math.abs(evaluated.maxGap - bestEval.maxGap) <= 1 &&
          evaluated.totalGap < bestEval.totalGap)
      ) {
        bestPerm = perm;
        bestEval = evaluated;
      }
    }
  }

  const canStitch = bestEval.maxGap <= MAX_STITCH_GAP_METERS;
  return {
    canStitch,
    orderedRides: bestPerm.map((n) => n.ride),
    maxGapMeters: bestEval.maxGap,
    gapListMeters: bestEval.gaps,
    reason: canStitch ? 'ok' : 'gap_too_large',
  };
}

function sumNullable(values: (number | null | undefined)[]): number | null {
  let hasAny = false;
  let total = 0;
  for (const v of values) {
    if (v !== null && v !== undefined && Number.isFinite(v)) {
      hasAny = true;
      total += v;
    }
  }
  return hasAny ? total : null;
}

function maxNullable(values: (number | null | undefined)[]): number | null {
  let hasAny = false;
  let maxVal = -Infinity;
  for (const v of values) {
    if (v !== null && v !== undefined && Number.isFinite(v) && v > maxVal) {
      hasAny = true;
      maxVal = v;
    }
  }
  return hasAny ? maxVal : null;
}

function minNullable(values: (number | null | undefined)[]): number | null {
  let hasAny = false;
  let minVal = Infinity;
  for (const v of values) {
    if (v !== null && v !== undefined && Number.isFinite(v) && v < minVal) {
      hasAny = true;
      minVal = v;
    }
  }
  return hasAny ? minVal : null;
}

function weightedAverageNullable(
  entries: { value: number | null | undefined; weight: number }[]
): number | null {
  let weightedSum = 0;
  let weightTotal = 0;
  for (const item of entries) {
    if (
      item.value !== null &&
      item.value !== undefined &&
      Number.isFinite(item.value)
    ) {
      const w = item.weight > 0 ? item.weight : 1;
      weightedSum += item.value * w;
      weightTotal += w;
    }
  }
  return weightTotal > 0 ? weightedSum / weightTotal : null;
}

export function mergeStitchedRides(orderedRides: RideRecord[], lang: Language): RideRecord {
  const weights = orderedRides.map((r) => {
    const sec = r.parsedData?.movingTimeSeconds ?? r.movingTimeSeconds ?? 0;
    return sec > 0 ? sec : 1;
  });

  const mergedPoints: GpsPoint[] = [];
  let cumulativeDistanceOffset = 0;
  let previousTailPt: GpsPoint | null = null;

  orderedRides.forEach((ride) => {
    const pts = extractValidTrackPoints(ride.parsedData?.gpsTrack);
    if (pts.length === 0) return;

    if (previousTailPt) {
      cumulativeDistanceOffset += haversineDistanceMeters(previousTailPt, pts[0]);
    }

    const firstDist = pts[0].distance ?? 0;
    let lastLocalDist = 0;

    for (let i = 0; i < pts.length; i++) {
      const pt = pts[i];
      const localDist =
        pt.distance !== null && pt.distance !== undefined && Number.isFinite(pt.distance)
          ? Math.max(0, pt.distance - firstDist)
          : i === 0
          ? 0
          : lastLocalDist + haversineDistanceMeters(pts[i - 1], pt);
      lastLocalDist = localDist;

      mergedPoints.push({
        ...pt,
        distance: cumulativeDistanceOffset + localDist,
      });
    }

    const rideDeclaredDist = ride.parsedData?.distanceMeters ?? ride.distanceMeters;
    cumulativeDistanceOffset +=
      rideDeclaredDist && rideDeclaredDist > lastLocalDist ? rideDeclaredDist : lastLocalDist;
    previousTailPt = pts[pts.length - 1];
  });

  const totalDistanceMeters =
    sumNullable(orderedRides.map((r) => r.parsedData?.distanceMeters ?? r.distanceMeters)) ??
    (mergedPoints.length > 0 ? mergedPoints[mergedPoints.length - 1].distance ?? 0 : 0);

  const totalMovingTimeSeconds = sumNullable(
    orderedRides.map((r) => r.parsedData?.movingTimeSeconds ?? r.movingTimeSeconds)
  );
  const totalElapsedTimeSeconds = sumNullable(
    orderedRides.map(
      (r) =>
        r.parsedData?.elapsedTimeSeconds ??
        r.parsedData?.movingTimeSeconds ??
        r.movingTimeSeconds
    )
  );

  const avgSpeedMps =
    totalDistanceMeters !== null &&
    totalMovingTimeSeconds !== null &&
    totalMovingTimeSeconds > 0
      ? totalDistanceMeters / totalMovingTimeSeconds
      : weightedAverageNullable(
          orderedRides.map((r, i) => ({
            value: r.parsedData?.avgSpeedMps,
            weight: weights[i],
          }))
        );

  const totalAscentMeters = sumNullable(
    orderedRides.map((r) => r.parsedData?.totalAscentMeters)
  );
  const totalDescentMeters = sumNullable(
    orderedRides.map((r) => r.parsedData?.totalDescentMeters)
  );
  const totalCalories = sumNullable(
    orderedRides.map((r) => r.parsedData?.totalCalories)
  );

  const avgHeartRate = weightedAverageNullable(
    orderedRides.map((r, i) => ({
      value: r.parsedData?.avgHeartRate,
      weight: weights[i],
    }))
  );
  const avgPower = weightedAverageNullable(
    orderedRides.map((r, i) => ({
      value: r.parsedData?.avgPower,
      weight: weights[i],
    }))
  );
  const normalizedPower = weightedAverageNullable(
    orderedRides.map((r, i) => ({
      value: r.parsedData?.normalizedPower,
      weight: weights[i],
    }))
  );
  const avgCadence = weightedAverageNullable(
    orderedRides.map((r, i) => ({
      value: r.parsedData?.avgCadence,
      weight: weights[i],
    }))
  );
  const avgTemperatureC = weightedAverageNullable(
    orderedRides.map((r, i) => ({
      value: r.parsedData?.avgTemperatureC,
      weight: weights[i],
    }))
  );

  const firstRide = orderedRides[0];
  const mergedParsed: ParsedFitData = {
    rideTime: firstRide?.rideTime ?? firstRide?.importedAt ?? null,
    distanceMeters: totalDistanceMeters,
    movingTimeSeconds: totalMovingTimeSeconds,
    elapsedTimeSeconds: totalElapsedTimeSeconds,
    avgSpeedMps,
    maxSpeedMps: maxNullable(orderedRides.map((r) => r.parsedData?.maxSpeedMps)),
    avgHeartRate,
    maxHeartRate: maxNullable(orderedRides.map((r) => r.parsedData?.maxHeartRate)),
    avgPower,
    maxPower: maxNullable(orderedRides.map((r) => r.parsedData?.maxPower)),
    normalizedPower,
    avgCadence,
    maxCadence: maxNullable(orderedRides.map((r) => r.parsedData?.maxCadence)),
    totalAscentMeters,
    totalDescentMeters,
    minAltitudeMeters: minNullable(
      orderedRides.map((r) => r.parsedData?.minAltitudeMeters)
    ),
    maxAltitudeMeters: maxNullable(
      orderedRides.map((r) => r.parsedData?.maxAltitudeMeters)
    ),
    totalCalories,
    avgTemperatureC,
    manufacturer: firstRide?.parsedData?.manufacturer ?? null,
    productName: firstRide?.parsedData?.productName ?? null,
    sport: firstRide?.parsedData?.sport ?? 'cycling',
    laps: [],
    gpsTrack: mergedPoints,
    recordCount: mergedPoints.length,
  };

  return {
    id: `stitched-${orderedRides.map((r) => r.id).join('-')}`,
    fileName:
      lang === 'zh'
        ? `拼接轨迹-${orderedRides.length}段.fit`
        : `stitched-${orderedRides.length}-rides.fit`,
    fileUri: '',
    fileSize: orderedRides.reduce((acc, r) => acc + r.fileSize, 0),
    sha256: '',
    rideTime: firstRide?.rideTime ?? firstRide?.importedAt ?? null,
    distanceMeters: totalDistanceMeters,
    movingTimeSeconds: totalMovingTimeSeconds,
    importedAt: firstRide?.importedAt ?? new Date().toISOString(),
    status: 'parsed',
    parsedData: mergedParsed,
    source: firstRide?.source ?? 'local_picker',
  };
}

export interface StitchSegment {
  points: GpsPoint[];
  offsetSign: -1 | 0 | 1;
}

export interface StitchGeometryResult {
  segments: StitchSegment[];
  isClosedRoundTrip: boolean;
  anchorA: GpsPoint | null;
  anchorB: GpsPoint | null;
}

function midpointGps(a: GpsPoint, b: GpsPoint): GpsPoint {
  return {
    ...a,
    lat: (a.lat + b.lat) / 2,
    lng: (a.lng + b.lng) / 2,
  };
}

export function analyzeStitchedSegments(orderedRides: RideRecord[]): StitchGeometryResult {
  const segPointsList = orderedRides
    .map((r) => extractValidTrackPoints(r.parsedData?.gpsTrack))
    .filter((pts) => pts.length >= 2);

  if (segPointsList.length === 0) {
    return { segments: [], isClosedRoundTrip: false, anchorA: null, anchorB: null };
  }

  const offsetSigns: (-1 | 0 | 1)[] = segPointsList.map(() => 0);
  let isClosedRoundTrip = false;
  let anchorA: GpsPoint | null = null;
  let anchorB: GpsPoint | null = null;

  // Check consecutive or pairwise segments for overlapping round-trip / shared road
  for (let i = 0; i < segPointsList.length; i++) {
    for (let j = i + 1; j < segPointsList.length; j++) {
      const pA = segPointsList[i];
      const pB = segPointsList[j];
      const aStart = pA[0];
      const aEnd = pA[pA.length - 1];
      const bStart = pB[0];
      const bEnd = pB[pB.length - 1];

      const dAStartBEnd = haversineDistanceMeters(aStart, bEnd);
      const dAEndBStart = haversineDistanceMeters(aEnd, bStart);
      const dAStartBStart = haversineDistanceMeters(aStart, bStart);
      const dAEndBEnd = haversineDistanceMeters(aEnd, bEnd);

      const isReversePair =
        dAStartBEnd <= MAX_STITCH_GAP_METERS && dAEndBStart <= MAX_STITCH_GAP_METERS;
      const isSameDirPair =
        dAStartBStart <= MAX_STITCH_GAP_METERS && dAEndBEnd <= MAX_STITCH_GAP_METERS;

      if (!isReversePair && !isSameDirPair) continue;

      const a25 = pA[Math.floor(pA.length * 0.25)];
      const a75 = pA[Math.floor(pA.length * 0.75)];
      const b25 = pB[Math.floor(pB.length * 0.25)];
      const b75 = pB[Math.floor(pB.length * 0.75)];

      const sameDirScore =
        haversineDistanceMeters(a25, b25) + haversineDistanceMeters(a75, b75);
      const revDirScore =
        haversineDistanceMeters(a25, b75) + haversineDistanceMeters(a75, b25);

      if (revDirScore <= sameDirScore) {
        // Opposite travel directions: right-hand normal on each segment points to opposite sides of the road
        if (offsetSigns[i] === 0) offsetSigns[i] = 1;
        if (offsetSigns[j] === 0) offsetSigns[j] = offsetSigns[i];
      } else {
        // Same travel direction: force opposite perpendicular offsets so tracks stay separated
        if (offsetSigns[i] === 0) offsetSigns[i] = 1;
        if (offsetSigns[j] === 0) offsetSigns[j] = offsetSigns[i] === 1 ? -1 : 1;
      }

      if (
        segPointsList.length === 2 &&
        isReversePair &&
        haversineDistanceMeters(aStart, aEnd) > 300
      ) {
        isClosedRoundTrip = true;
        anchorA = midpointGps(aStart, bEnd);
        anchorB = midpointGps(aEnd, bStart);
      }
    }
  }

  return {
    segments: segPointsList.map((points, idx) => ({
      points,
      offsetSign: offsetSigns[idx],
    })),
    isClosedRoundTrip,
    anchorA,
    anchorB,
  };
}
