import type { FitLap, GpsPoint, ParsedFitData } from '@/src/types/ride';

const FIT_EPOCH_UNIX_SEC = 631065600; // 1989-12-31T00:00:00Z
const SEMICIRCLE_TO_DEG = 180 / Math.pow(2, 31);

interface FieldDef {
  num: number;
  size: number;
  baseType: number;
}

interface LocalMsgDef {
  globalMsgNum: number;
  littleEndian: boolean;
  fields: FieldDef[];
  devFieldsSize: number;
}

const BASE_TYPE_INVALID: Record<number, number> = {
  0x00: 0xff, // enum
  0x01: 0x7f, // sint8
  0x02: 0xff, // uint8
  0x03: 0x7fff, // sint16
  0x04: 0xffff, // uint16
  0x05: 0x7fffffff, // sint32
  0x06: 0xffffffff, // uint32
  0x0a: 0x00, // uint8z
  0x0b: 0x0000, // uint16z
  0x0c: 0x00000000, // uint32z
  0x0d: 0xff, // byte
};

function readScalarValue(
  view: DataView,
  offset: number,
  size: number,
  baseType: number,
  le: boolean
): number | null {
  if (offset < 0 || size <= 0 || offset + size > view.byteLength) return null;
  const typeId = baseType & 0x1f;
  switch (typeId) {
    case 0x00:
    case 0x02:
    case 0x0a: {
      if (size !== 1) return null;
      const v = view.getUint8(offset);
      return v === BASE_TYPE_INVALID[typeId] ? null : v;
    }
    case 0x01: {
      if (size !== 1) return null;
      const v = view.getInt8(offset);
      return v === 0x7f ? null : v;
    }
    case 0x03: {
      if (size !== 2) return null;
      const v = view.getInt16(offset, le);
      return v === 0x7fff ? null : v;
    }
    case 0x04:
    case 0x0b: {
      if (size !== 2) return null;
      const v = view.getUint16(offset, le);
      return v === BASE_TYPE_INVALID[typeId] ? null : v;
    }
    case 0x05: {
      if (size !== 4) return null;
      const v = view.getInt32(offset, le);
      return v === 0x7fffffff ? null : v;
    }
    case 0x06:
    case 0x0c: {
      if (size !== 4) return null;
      const v = view.getUint32(offset, le);
      return v === BASE_TYPE_INVALID[typeId] ? null : v;
    }
    case 0x08: {
      if (size !== 4) return null;
      const v = view.getFloat32(offset, le);
      return Number.isNaN(v) ? null : v;
    }
    case 0x09: {
      if (size !== 8) return null;
      const v = view.getFloat64(offset, le);
      return Number.isNaN(v) ? null : v;
    }
    default:
      return null;
  }
}

function fitTimestampToIso(fitTs: number | null): string | null {
  if (fitTs === null || fitTs < 0x10000000) return null;
  const unixMs = (FIT_EPOCH_UNIX_SEC + fitTs) * 1000;
  return new Date(unixMs).toISOString();
}

function mapManufacturer(id: number | null): string | null {
  if (id === null) return null;
  const map: Record<number, string> = {
    1: 'Garmin',
    15: 'Dynastream',
    32: 'Wahoo Fitness',
    76: 'Magene C506 SE',
    89: 'Bryton',
    95: 'Strava',
    107: 'Magene C506 SE',
    255: 'Magene C506 SE',
    267: 'Bryton',
    281: 'Magene C506 SE',
    290: 'iGPSPORT',
    295: 'XOSS',
  };
  return map[id] ?? `Device #${id}`;
}

function mapSport(sportId: number | null): string | null {
  if (sportId === null) return null;
  const map: Record<number, string> = {
    0: 'Generic',
    1: 'Running',
    2: 'Cycling',
    5: 'Swimming',
    11: 'Walking',
    17: 'Hiking',
  };
  return map[sportId] ?? `Sport ${sportId}`;
}

export function isValidFitHeader(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 14) return false;
  const bytes = new Uint8Array(buffer);
  const headerSize = bytes[0];
  if (headerSize !== 12 && headerSize !== 14) return false;
  const magic = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
  return magic === '.FIT';
}

export function parseFitBuffer(buffer: ArrayBuffer): ParsedFitData {
  if (!isValidFitHeader(buffer)) {
    throw new Error('无效的 FIT 文件头：未检测到标准 .FIT 协议标识');
  }

  const view = new DataView(buffer);
  const totalBytes = buffer.byteLength;
  let fileOffset = 0;

  let manufacturer: string | null = null;
  let productName: string | null = null;
  let timeCreatedIso: string | null = null;
  let sport: string | null = null;

  let sessionStartIso: string | null = null;
  let sessionDistance: number | null = null;
  let sessionMovingTime: number | null = null;
  let sessionElapsedTime: number | null = null;
  let sessionAvgSpeed: number | null = null;
  let sessionMaxSpeed: number | null = null;
  let sessionAvgHr: number | null = null;
  let sessionMaxHr: number | null = null;
  let sessionAvgPower: number | null = null;
  let sessionMaxPower: number | null = null;
  let sessionNormalizedPower: number | null = null;
  let sessionAvgCadence: number | null = null;
  let sessionMaxCadence: number | null = null;
  let sessionTotalAscent: number | null = null;
  let sessionTotalDescent: number | null = null;
  let sessionTotalCalories: number | null = null;
  let sessionAvgTemp: number | null = null;

  const laps: FitLap[] = [];
  const records: GpsPoint[] = [];
  let totalRecordMessages = 0;

  while (fileOffset + 12 <= totalBytes) {
    const headerSize = view.getUint8(fileOffset);
    if (headerSize !== 12 && headerSize !== 14) break;
    const magic = String.fromCharCode(
      view.getUint8(fileOffset + 8),
      view.getUint8(fileOffset + 9),
      view.getUint8(fileOffset + 10),
      view.getUint8(fileOffset + 11)
    );
    if (magic !== '.FIT') break;

    const rawDataSize = view.getUint32(fileOffset + 4, true);
    const dataStart = fileOffset + headerSize;
    const dataEnd =
      rawDataSize > 0
        ? Math.min(dataStart + rawDataSize, totalBytes)
        : Math.max(dataStart, totalBytes - 2);

    let cursor = dataStart;
    const localDefs = new Map<number, LocalMsgDef>();
    let lastTimestamp = 0;

    while (cursor < dataEnd) {
      const prevCursor = cursor;
      const recordHeader = view.getUint8(cursor);
      cursor += 1;

      const isCompressedTs = (recordHeader & 0x80) !== 0;

      if (isCompressedTs) {
        const localMsgType = (recordHeader >> 5) & 0x03;
        const timeOffset = recordHeader & 0x1f;
        const def = localDefs.get(localMsgType);
        if (!def) break;

        lastTimestamp += (timeOffset - (lastTimestamp & 0x1f)) & 0x1f;
        const result = decodeDataMessage(view, cursor, dataEnd, def, lastTimestamp);
        if (!result) break;
        cursor = result.nextOffset;
        consumeMessage(def.globalMsgNum, result.fields);
      } else {
        const isDefinition = (recordHeader & 0x40) !== 0;
        const hasDevData = (recordHeader & 0x20) !== 0;
        const localMsgType = recordHeader & 0x0f;

        if (isDefinition) {
          if (cursor + 5 > dataEnd) break;
          const arch = view.getUint8(cursor + 1);
          const littleEndian = arch === 0;
          const globalMsgNum = view.getUint16(cursor + 2, littleEndian);
          const numFields = view.getUint8(cursor + 4);
          cursor += 5;

          const fields: FieldDef[] = [];
          let truncatedDef = false;
          for (let i = 0; i < numFields; i++) {
            if (cursor + 3 > dataEnd) {
              truncatedDef = true;
              break;
            }
            fields.push({
              num: view.getUint8(cursor),
              size: view.getUint8(cursor + 1),
              baseType: view.getUint8(cursor + 2),
            });
            cursor += 3;
          }
          if (truncatedDef) break;

          let devFieldsSize = 0;
          if (hasDevData) {
            if (cursor >= dataEnd) break;
            const numDevFields = view.getUint8(cursor);
            cursor += 1;
            for (let i = 0; i < numDevFields; i++) {
              if (cursor + 3 > dataEnd) {
                truncatedDef = true;
                break;
              }
              devFieldsSize += view.getUint8(cursor + 1);
              cursor += 3;
            }
            if (truncatedDef) break;
          }

          localDefs.set(localMsgType, {
            globalMsgNum,
            littleEndian,
            fields,
            devFieldsSize,
          });
        } else {
          const def = localDefs.get(localMsgType);
          if (!def) break;
          const result = decodeDataMessage(view, cursor, dataEnd, def, null);
          if (!result) break;
          cursor = result.nextOffset;
          const ts = result.fields.get(253);
          if (typeof ts === 'number') {
            lastTimestamp = ts;
          }
          consumeMessage(def.globalMsgNum, result.fields);
        }
      }

      if (cursor <= prevCursor) break;
    }

    const nextFileOffset = dataEnd + 2;
    if (nextFileOffset <= fileOffset) break;
    fileOffset = nextFileOffset;
  }

  function decodeDataMessage(
    dv: DataView,
    startOffset: number,
    limit: number,
    def: LocalMsgDef,
    compressedTs: number | null
  ): { nextOffset: number; fields: Map<number, number> } | null {
    let offset = startOffset;
    const fields = new Map<number, number>();
    if (compressedTs !== null) {
      fields.set(253, compressedTs);
    }

    for (const f of def.fields) {
      if (offset + f.size > limit) return null;
      const val = readScalarValue(dv, offset, f.size, f.baseType, def.littleEndian);
      if (val !== null) {
        fields.set(f.num, val);
      }
      offset += f.size;
    }

    offset += def.devFieldsSize;
    if (offset > limit) return null;
    return { nextOffset: offset, fields };
  }

  function consumeMessage(globalMsgNum: number, fields: Map<number, number>): void {
    // 0: file_id
    if (globalMsgNum === 0) {
      const mfg = fields.get(1) ?? null;
      const prod = fields.get(2) ?? null;
      const tc = fields.get(4) ?? null;
      if (mfg !== null) manufacturer = mapManufacturer(mfg);
      if (prod !== null) productName = `#${prod}`;
      if (tc !== null && !timeCreatedIso) timeCreatedIso = fitTimestampToIso(tc);
      return;
    }

    // 19: lap
    if (globalMsgNum === 19) {
      const startTime = fitTimestampToIso(fields.get(2) ?? null);
      const elapsed = fields.get(7);
      const timer = fields.get(8);
      const dist = fields.get(9);
      const avgSpd = fields.get(110) ?? fields.get(13);
      const maxSpd = fields.get(111) ?? fields.get(14);
      const avgHr = fields.get(15) ?? null;
      const maxHr = fields.get(16) ?? null;
      const avgCad = fields.get(17) ?? null;
      const avgPwr = fields.get(19) ?? null;
      const ascent = fields.get(21) ?? null;

      laps.push({
        lapIndex: laps.length + 1,
        startTime,
        distanceMeters: dist !== undefined ? dist / 100 : null,
        movingTimeSeconds:
          timer !== undefined ? timer / 1000 : elapsed !== undefined ? elapsed / 1000 : null,
        avgSpeedMps: avgSpd !== undefined ? avgSpd / 1000 : null,
        maxSpeedMps: maxSpd !== undefined ? maxSpd / 1000 : null,
        avgHeartRate: avgHr,
        maxHeartRate: maxHr,
        avgPower: avgPwr,
        avgCadence: avgCad,
        totalAscentMeters: ascent,
      });

      // Also use lap as fallback for session if session is absent
      if (startTime && !sessionStartIso) sessionStartIso = startTime;
      return;
    }

    // 18: session
    if (globalMsgNum === 18) {
      const startTime = fields.get(2) ?? null;
      const tsIso = fitTimestampToIso(startTime);
      if (tsIso) sessionStartIso = tsIso;

      const sp = fields.get(5) ?? null;
      if (sp !== null) sport = mapSport(sp);

      const elapsed = fields.get(7);
      if (elapsed !== undefined) sessionElapsedTime = elapsed / 1000;

      const timer = fields.get(8);
      if (timer !== undefined) sessionMovingTime = timer / 1000;

      const dist = fields.get(9);
      if (dist !== undefined) sessionDistance = dist / 100;

      const calories = fields.get(11);
      if (calories !== undefined) sessionTotalCalories = calories;

      const avgSpd = fields.get(124) ?? fields.get(14);
      if (avgSpd !== undefined) sessionAvgSpeed = avgSpd / 1000;

      const maxSpd = fields.get(125) ?? fields.get(15);
      if (maxSpd !== undefined) sessionMaxSpeed = maxSpd / 1000;

      const avgHr = fields.get(16);
      if (avgHr !== undefined) sessionAvgHr = avgHr;

      const maxHr = fields.get(17);
      if (maxHr !== undefined) sessionMaxHr = maxHr;

      const avgCad = fields.get(18);
      if (avgCad !== undefined) sessionAvgCadence = avgCad;

      const maxCad = fields.get(19);
      if (maxCad !== undefined) sessionMaxCadence = maxCad;

      const avgPwr = fields.get(20);
      if (avgPwr !== undefined) sessionAvgPower = avgPwr;

      const maxPwr = fields.get(21);
      if (maxPwr !== undefined) sessionMaxPower = maxPwr;

      const ascent = fields.get(22);
      if (ascent !== undefined) sessionTotalAscent = ascent;

      const descent = fields.get(23);
      if (descent !== undefined) sessionTotalDescent = descent;

      const normPwr = fields.get(34);
      if (normPwr !== undefined) sessionNormalizedPower = normPwr;

      const avgTemp = fields.get(57);
      if (avgTemp !== undefined) sessionAvgTemp = avgTemp;
      return;
    }

    // 20: record
    if (globalMsgNum === 20) {
      totalRecordMessages += 1;
      const latSemi = fields.get(0);
      const lngSemi = fields.get(1);
      const hasGps = latSemi !== undefined && lngSemi !== undefined;

      const lat = hasGps ? latSemi * SEMICIRCLE_TO_DEG : NaN;
      const lng = hasGps ? lngSemi * SEMICIRCLE_TO_DEG : NaN;

      const rawAlt = fields.get(78) ?? fields.get(2);
      const altitude = rawAlt !== undefined ? rawAlt / 5 - 500 : null;

      const heartRate = fields.get(3) ?? null;
      const cadence = fields.get(4) ?? null;
      const rawDist = fields.get(5);
      const distance = rawDist !== undefined ? rawDist / 100 : null;
      const rawSpeed = fields.get(73) ?? fields.get(6);
      const speed = rawSpeed !== undefined ? rawSpeed / 1000 : null;
      const power = fields.get(7) ?? null;
      const temperature = fields.get(13) ?? null;
      const rawTs = fields.get(253);
      const timestamp =
        rawTs !== undefined && rawTs >= 0x10000000
          ? (FIT_EPOCH_UNIX_SEC + rawTs) * 1000
          : null;

      const validCoords =
        hasGps &&
        (latSemi !== 0 || lngSemi !== 0) &&
        Math.abs(lat) <= 90 &&
        Math.abs(lng) <= 180;

      if (validCoords) {
        records.push({
          lat,
          lng,
          altitude,
          heartRate,
          power,
          cadence,
          speed,
          temperature,
          timestamp,
          distance,
        });
      } else if (
        altitude !== null ||
        heartRate !== null ||
        power !== null ||
        cadence !== null ||
        speed !== null ||
        distance !== null
      ) {
        if (records.length < 2500) {
          records.push({
            lat: NaN,
            lng: NaN,
            altitude,
            heartRate,
            power,
            cadence,
            speed,
            temperature,
            timestamp,
            distance,
          });
        }
      }
    }
  }

  // Derive strictly from real parsed records if session summary lacked a field (never fabricate!)
  const validHrs = records.map((r) => r.heartRate).filter((v): v is number => v !== null && v > 0);
  const validPwrs = records.map((r) => r.power).filter((v): v is number => v !== null && v >= 0);
  const validCads = records.map((r) => r.cadence).filter((v): v is number => v !== null && v >= 0);
  const validSpds = records.map((r) => r.speed).filter((v): v is number => v !== null && v >= 0);
  const validDists = records.map((r) => r.distance).filter((v): v is number => v !== null);
  const validAlts = records.map((r) => r.altitude).filter((v): v is number => v !== null);
  const validTemps = records.map((r) => r.temperature).filter((v): v is number => v !== null);
  const validTs = records.map((r) => r.timestamp).filter((v): v is number => v !== null);

  let derivedAscent: number | null = null;
  let derivedDescent: number | null = null;
  if ((sessionTotalAscent === null || sessionTotalDescent === null) && validAlts.length > 1) {
    let gain = 0;
    let loss = 0;
    for (let i = 1; i < validAlts.length; i++) {
      const diff = validAlts[i] - validAlts[i - 1];
      if (diff > 0) gain += diff;
      else if (diff < 0) loss += -diff;
    }
    derivedAscent = Math.round(gain);
    derivedDescent = Math.round(loss);
  }

  const firstRecordIso = validTs.length > 0 ? new Date(validTs[0]).toISOString() : null;
  const derivedDuration =
    validTs.length > 1 ? Math.round((validTs[validTs.length - 1] - validTs[0]) / 1000) : null;

  const avgOf = (arr: number[]): number | null => {
    if (arr.length === 0) return null;
    let sum = 0;
    for (let i = 0; i < arr.length; i++) sum += arr[i];
    return sum / arr.length;
  };
  const maxOf = (arr: number[]): number | null => {
    if (arr.length === 0) return null;
    let max = arr[0];
    for (let i = 1; i < arr.length; i++) {
      if (arr[i] > max) max = arr[i];
    }
    return max;
  };
  const minOf = (arr: number[]): number | null => {
    if (arr.length === 0) return null;
    let min = arr[0];
    for (let i = 1; i < arr.length; i++) {
      if (arr[i] < min) min = arr[i];
    }
    return min;
  };

  // Keep up to 1,000 points for smooth interactive map scrubbing
  const gpsOnly = records.filter((r) => !Number.isNaN(r.lat) && !Number.isNaN(r.lng));
  const trackSource = gpsOnly.length > 0 ? gpsOnly : records;
  const maxTrackPts = 1000;
  let gpsTrack: GpsPoint[] = trackSource;
  if (trackSource.length > maxTrackPts) {
    const step = trackSource.length / maxTrackPts;
    gpsTrack = [];
    for (let i = 0; i < maxTrackPts; i++) {
      gpsTrack.push(trackSource[Math.floor(i * step)]);
    }
    gpsTrack.push(trackSource[trackSource.length - 1]);
  }

  // Fallback distance/time from laps if session was missing
  const lapTotalDist =
    laps.length > 0 && laps.every((l) => l.distanceMeters !== null)
      ? laps.reduce((acc, l) => acc + (l.distanceMeters ?? 0), 0)
      : null;
  const lapTotalTime =
    laps.length > 0 && laps.every((l) => l.movingTimeSeconds !== null)
      ? laps.reduce((acc, l) => acc + (l.movingTimeSeconds ?? 0), 0)
      : null;

  const distanceMeters =
    sessionDistance ??
    lapTotalDist ??
    (validDists.length > 0 ? validDists[validDists.length - 1] : null);
  const movingTimeSeconds =
    sessionMovingTime ?? sessionElapsedTime ?? lapTotalTime ?? derivedDuration;

  const avgSpeedMps =
    sessionAvgSpeed ??
    avgOf(validSpds) ??
    (distanceMeters !== null && movingTimeSeconds && movingTimeSeconds > 0
      ? distanceMeters / movingTimeSeconds
      : null);

  return {
    rideTime: sessionStartIso ?? firstRecordIso ?? timeCreatedIso,
    distanceMeters,
    movingTimeSeconds,
    elapsedTimeSeconds: sessionElapsedTime ?? movingTimeSeconds,
    avgSpeedMps,
    maxSpeedMps: sessionMaxSpeed ?? maxOf(validSpds),
    avgHeartRate: sessionAvgHr ?? avgOf(validHrs),
    maxHeartRate: sessionMaxHr ?? maxOf(validHrs),
    avgPower: sessionAvgPower ?? avgOf(validPwrs),
    maxPower: sessionMaxPower ?? maxOf(validPwrs),
    normalizedPower: sessionNormalizedPower,
    avgCadence: sessionAvgCadence ?? avgOf(validCads),
    maxCadence: sessionMaxCadence ?? maxOf(validCads),
    totalAscentMeters: sessionTotalAscent ?? derivedAscent,
    totalDescentMeters: sessionTotalDescent ?? derivedDescent,
    minAltitudeMeters: minOf(validAlts),
    maxAltitudeMeters: maxOf(validAlts),
    totalCalories: sessionTotalCalories,
    avgTemperatureC: sessionAvgTemp ?? avgOf(validTemps),
    manufacturer,
    productName,
    sport,
    laps,
    gpsTrack,
    recordCount: totalRecordMessages,
  };
}
