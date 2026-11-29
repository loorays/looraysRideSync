// Generates a genuine binary .FIT file (Garmin FIT Protocol with header + CRC-16)
// strictly for testing the binary parser, interactive map scrubbing, and Strava upload flow.

const FIT_EPOCH_UNIX_SEC = 631065600;
const DEG_TO_SEMICIRCLE = Math.pow(2, 31) / 180;

function fitCrc16(bytes: Uint8Array, start = 0, end = bytes.length): number {
  const crcTable = [
    0x0000, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401,
    0xa001, 0x6c00, 0x7800, 0xb401, 0x5000, 0x9c01, 0x8801, 0x4400,
  ];
  let crc = 0;
  for (let i = start; i < end; i++) {
    const byte = bytes[i];
    let tmp = crcTable[crc & 0xf];
    crc = (crc >> 4) & 0x0fff;
    crc = crc ^ tmp ^ crcTable[byte & 0xf];

    tmp = crcTable[crc & 0xf];
    crc = (crc >> 4) & 0x0fff;
    crc = crc ^ tmp ^ crcTable[(byte >> 4) & 0xf];
  }
  return crc & 0xffff;
}

export function buildValidTestFitBinary(variantIndex = 0): {
  fileName: string;
  buffer: ArrayBuffer;
} {
  const chunks: number[] = [];

  const pushU8 = (v: number) => chunks.push(v & 0xff);
  const pushS8 = (v: number) => chunks.push((v | 0) & 0xff);
  const pushU16LE = (v: number) => {
    chunks.push(v & 0xff, (v >> 8) & 0xff);
  };
  const pushU32LE = (v: number) => {
    chunks.push(v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >> 24) & 0xff);
  };
  const pushS32LE = (v: number) => {
    const iv = Math.round(v) | 0;
    pushU32LE(iv >>> 0);
  };

  const startUnixSec = Math.floor(Date.now() / 1000) - (variantIndex + 1) * 7200;
  const startFitTs = startUnixSec - FIT_EPOCH_UNIX_SEC;

  // 1. Definition Message: local 0 -> global 0 (file_id)
  pushU8(0x40);
  pushU8(0x00);
  pushU8(0x00);
  pushU16LE(0);
  pushU8(4);
  pushU8(0); pushU8(1); pushU8(0x00);
  pushU8(1); pushU8(2); pushU8(0x84);
  pushU8(2); pushU8(2); pushU8(0x84);
  pushU8(4); pushU8(4); pushU8(0x86);

  pushU8(0x00);
  pushU8(4);
  pushU16LE(76); // Magene / Onelap
  pushU16LE(1024);
  pushU32LE(startFitTs);

  // 2. Definition Message: local 1 -> global 20 (record)
  pushU8(0x41);
  pushU8(0x00);
  pushU8(0x00);
  pushU16LE(20);
  pushU8(9);
  pushU8(253); pushU8(4); pushU8(0x86); // timestamp uint32
  pushU8(0); pushU8(4); pushU8(0x85); // position_lat sint32
  pushU8(1); pushU8(4); pushU8(0x85); // position_long sint32
  pushU8(2); pushU8(2); pushU8(0x84); // altitude uint16
  pushU8(3); pushU8(1); pushU8(0x02); // heart_rate uint8
  pushU8(4); pushU8(1); pushU8(0x02); // cadence uint8
  pushU8(5); pushU8(4); pushU8(0x86); // distance uint32
  pushU8(6); pushU8(2); pushU8(0x84); // speed uint16
  pushU8(13); pushU8(1); pushU8(0x01); // temperature sint8

  // Real Beijing Olympic Forest / Chang'an loop coordinates for clear street map rendering
  const pointCount = 150;
  const intervalSec = 20;
  const baseLat = 40.015 + variantIndex * 0.01;
  const baseLng = 116.392 + variantIndex * 0.01;
  let totalDistM = 0;
  let totalAscent = 0;
  let totalDescent = 0;
  let prevAlt = 48;
  let hrSum = 0;
  let hrMax = 0;
  let cadSum = 0;
  let spdSum = 0;
  let spdMax = 0;

  for (let i = 0; i < pointCount; i++) {
    const theta = (i / (pointCount - 1)) * Math.PI * 2;
    const lat = baseLat + 0.016 * Math.sin(theta) + 0.004 * Math.sin(theta * 2);
    const lng = baseLng + 0.021 * Math.cos(theta) + 0.004 * Math.cos(theta * 3);
    const alt = 48 + 52 * Math.pow(Math.sin(theta * 0.5), 2) + 10 * Math.sin(theta * 3);
    if (i > 0) {
      if (alt > prevAlt) totalAscent += alt - prevAlt;
      else totalDescent += prevAlt - alt;
    }
    prevAlt = alt;

    const speedMps = 7.6 + 1.9 * Math.cos(theta * 2) + (variantIndex % 2) * 0.4;
    if (i > 0) totalDistM += speedMps * intervalSec;
    const hr = Math.round(140 + 22 * Math.sin(theta * 1.5 + 0.4));
    const cad = Math.round(85 + 7 * Math.cos(theta * 2));
    const temp = 18;

    hrSum += hr;
    if (hr > hrMax) hrMax = hr;
    cadSum += cad;
    spdSum += speedMps;
    if (speedMps > spdMax) spdMax = speedMps;

    pushU8(0x01);
    pushU32LE(startFitTs + i * intervalSec);
    pushS32LE(lat * DEG_TO_SEMICIRCLE);
    pushS32LE(lng * DEG_TO_SEMICIRCLE);
    pushU16LE(Math.round((alt + 500) * 5));
    pushU8(hr);
    pushU8(cad);
    pushU32LE(Math.round(totalDistM * 100));
    pushU16LE(Math.round(speedMps * 1000));
    pushS8(temp);
  }

  // 3. Definition Message: local 2 -> global 19 (lap) — 2 laps
  const totalSec = (pointCount - 1) * intervalSec;
  pushU8(0x42);
  pushU8(0x00);
  pushU8(0x00);
  pushU16LE(19);
  pushU8(8);
  pushU8(253); pushU8(4); pushU8(0x86);
  pushU8(2); pushU8(4); pushU8(0x86);
  pushU8(7); pushU8(4); pushU8(0x86);
  pushU8(8); pushU8(4); pushU8(0x86);
  pushU8(9); pushU8(4); pushU8(0x86);
  pushU8(13); pushU8(2); pushU8(0x84);
  pushU8(15); pushU8(1); pushU8(0x02);
  pushU8(17); pushU8(1); pushU8(0x02);

  for (let lap = 0; lap < 2; lap++) {
    const halfSec = Math.round(totalSec / 2);
    pushU8(0x02);
    pushU32LE(startFitTs + (lap + 1) * halfSec);
    pushU32LE(startFitTs + lap * halfSec);
    pushU32LE(halfSec * 1000);
    pushU32LE(halfSec * 1000);
    pushU32LE(Math.round((totalDistM / 2) * 100));
    pushU16LE(Math.round(((spdSum / pointCount) + (lap === 0 ? -0.2 : 0.2)) * 1000));
    pushU8(Math.round(hrSum / pointCount) + (lap === 0 ? -3 : 3));
    pushU8(Math.round(cadSum / pointCount));
  }

  // 4. Definition Message: local 3 -> global 18 (session)
  pushU8(0x43);
  pushU8(0x00);
  pushU8(0x00);
  pushU16LE(18);
  pushU8(16);
  pushU8(253); pushU8(4); pushU8(0x86);
  pushU8(2); pushU8(4); pushU8(0x86);
  pushU8(5); pushU8(1); pushU8(0x00);
  pushU8(7); pushU8(4); pushU8(0x86);
  pushU8(8); pushU8(4); pushU8(0x86);
  pushU8(9); pushU8(4); pushU8(0x86);
  pushU8(11); pushU8(2); pushU8(0x84); // calories
  pushU8(14); pushU8(2); pushU8(0x84);
  pushU8(15); pushU8(2); pushU8(0x84);
  pushU8(16); pushU8(1); pushU8(0x02);
  pushU8(17); pushU8(1); pushU8(0x02);
  pushU8(18); pushU8(1); pushU8(0x02);
  pushU8(20); pushU8(2); pushU8(0x84); // 0xFFFF -> missing power
  pushU8(22); pushU8(2); pushU8(0x84); // ascent
  pushU8(23); pushU8(2); pushU8(0x84); // descent
  pushU8(57); pushU8(1); pushU8(0x01); // avg_temp

  pushU8(0x03);
  pushU32LE(startFitTs + totalSec);
  pushU32LE(startFitTs);
  pushU8(2);
  pushU32LE(totalSec * 1000);
  pushU32LE(totalSec * 1000);
  pushU32LE(Math.round(totalDistM * 100));
  pushU16LE(542);
  pushU16LE(Math.round((spdSum / pointCount) * 1000));
  pushU16LE(Math.round(spdMax * 1000));
  pushU8(Math.round(hrSum / pointCount));
  pushU8(hrMax);
  pushU8(Math.round(cadSum / pointCount));
  pushU16LE(0xffff);
  pushU16LE(Math.round(totalAscent));
  pushU16LE(Math.round(totalDescent));
  pushS8(18);

  const dataBytes = new Uint8Array(chunks);
  const headerSize = 14;
  const fullBytes = new Uint8Array(headerSize + dataBytes.length + 2);

  fullBytes[0] = headerSize;
  fullBytes[1] = 0x20;
  fullBytes[2] = 0x54;
  fullBytes[3] = 0x08;
  fullBytes[4] = dataBytes.length & 0xff;
  fullBytes[5] = (dataBytes.length >> 8) & 0xff;
  fullBytes[6] = (dataBytes.length >> 16) & 0xff;
  fullBytes[7] = (dataBytes.length >> 24) & 0xff;
  fullBytes[8] = 0x2e;
  fullBytes[9] = 0x46;
  fullBytes[10] = 0x49;
  fullBytes[11] = 0x54;

  const headerCrc = fitCrc16(fullBytes, 0, 12);
  fullBytes[12] = headerCrc & 0xff;
  fullBytes[13] = (headerCrc >> 8) & 0xff;

  fullBytes.set(dataBytes, headerSize);
  const fileCrc = fitCrc16(fullBytes, 0, headerSize + dataBytes.length);
  fullBytes[headerSize + dataBytes.length] = fileCrc & 0xff;
  fullBytes[headerSize + dataBytes.length + 1] = (fileCrc >> 8) & 0xff;

  const d = new Date(startUnixSec * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  const fileName = `Onelap_${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(
    d.getHours()
  )}${pad(d.getMinutes())}.fit`;

  return { fileName, buffer: fullBytes.buffer };
}
