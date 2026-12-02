import * as THREE from 'three';
import type { CustomBike3DSpec } from '@/src/types/ride';

export interface RoadBikeCustomConfig {
  spec: CustomBike3DSpec;
  flipped?: boolean;
  logoUrl?: string | null;
  modelText?: string | null;
}

export interface RoadBikeRig {
  root: THREE.Group;
  frontWheel: THREE.Group;
  rearWheel: THREE.Group;
  crankset: THREE.Group;
  spinDir?: 1 | -1;
  mixer?: THREE.AnimationMixer;
  dispose: () => void;
}

function createDecalTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, width, height);
    draw(ctx, width, height);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function createDownTubeImageTexture(
  src: string,
  isDisposed: () => boolean
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;

  const img = new Image();
  img.onload = () => {
    if (isDisposed() || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const maxW = 944;
    const maxH = 196;
    const imgAspect =
      img.naturalWidth > 0 && img.naturalHeight > 0
        ? img.naturalWidth / img.naturalHeight
        : 399 / 68;
    let drawW = maxW;
    let drawH = drawW / imgAspect;
    if (drawH > maxH) {
      drawH = maxH;
      drawW = drawH * imgAspect;
    }
    const dx = (canvas.width - drawW) / 2;
    const dy = (canvas.height - drawH) / 2;
    ctx.drawImage(img, dx, dy, drawW, drawH);
    tex.needsUpdate = true;
  };
  img.src = src;

  return tex;
}

function createModelWordmarkTexture(
  text: string,
  color: string,
  fontSpec: string
): THREE.CanvasTexture {
  return createDecalTexture(512, 128, (ctx, w, h) => {
    ctx.fillStyle = color;
    ctx.font = fontSpec;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, w / 2, h / 2);
  });
}

function analyzeHexTone(hex: string): { isDark: boolean; isMetallicSilver: boolean } {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return { isDark: false, isMetallicSilver: false };
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const lum = r * 0.299 + g * 0.587 + b * 0.114;
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  const sat = maxC > 0 ? (maxC - minC) / maxC : 0;
  return {
    isDark: lum < 132,
    isMetallicSilver: sat < 0.16 && lum >= 95 && lum <= 205,
  };
}

function createBrantaTextTexture(color = '#71757d'): THREE.CanvasTexture {
  return createDecalTexture(256, 64, (ctx, w, h) => {
    ctx.fillStyle = color;
    ctx.font = '700 34px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Branta', w / 2, h / 2);
  });
}

function createPinstripeTexture(lineCount = 5): THREE.CanvasTexture {
  return createDecalTexture(128, 128, (ctx, w, h) => {
    ctx.strokeStyle = 'rgba(104, 110, 120, 0.85)';
    ctx.lineWidth = 3.5;
    const step = h / (lineCount + 1);
    for (let i = 1; i <= lineCount; i++) {
      const y = i * step;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
  });
}

function createDiscRotorTexture(): THREE.CanvasTexture {
  return createDecalTexture(512, 512, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;

    // Outer stainless steel braking track with ventilation perforations
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, 246, 0, Math.PI * 2);
    ctx.arc(cx, cy, 178, 0, Math.PI * 2, true);
    const trackGrad = ctx.createRadialGradient(cx, cy, 175, cx, cy, 246);
    trackGrad.addColorStop(0, '#b5bac2');
    trackGrad.addColorStop(0.5, '#e2e6ec');
    trackGrad.addColorStop(1, '#c6cbd3');
    ctx.fillStyle = trackGrad;
    ctx.fill('evenodd');

    // Punch realistic cooling holes in the rotor braking track
    ctx.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 36; i++) {
      const angle = (i / 36) * Math.PI * 2;
      const r1 = 200 + (i % 2) * 14;
      const r2 = 228 - (i % 3) * 7;
      for (const r of [r1, r2]) {
        ctx.beginPath();
        ctx.arc(cx + Math.cos(angle) * r, cy + Math.sin(angle) * r, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // 6-arm silver rotor carrier spider spokes
    ctx.save();
    ctx.strokeStyle = '#c4c9d1';
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 68, cy + Math.sin(a) * 68);
      ctx.lineTo(cx + Math.cos(a + 0.32) * 184, cy + Math.sin(a + 0.32) * 184);
      ctx.stroke();
    }
    ctx.restore();
  });
}

function createAeroTubeBetween(
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  depthX: number,
  widthZ: number,
  material: THREE.Material,
  bevel = 0.004
): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(p2, p1);
  const len = dir.length();
  const shape = new THREE.Shape();
  const rx = Math.max(depthX / 2 - bevel, 0.002);
  const ry = Math.max(len / 2, 0.01);

  shape.moveTo(-rx, -ry);
  shape.lineTo(rx, -ry);
  shape.lineTo(rx, ry);
  shape.lineTo(-rx, ry);
  shape.closePath();

  const extrudeDepth = Math.max(widthZ - bevel * 2, 0.004);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: extrudeDepth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 4,
  });
  geo.translate(0, 0, -extrudeDepth / 2);

  const mesh = new THREE.Mesh(geo, material);
  const mid = new THREE.Vector3().addVectors(p1, p2).multiplyScalar(0.5);
  mesh.position.copy(mid);
  const up = new THREE.Vector3(0, 1, 0);
  const quat = new THREE.Quaternion().setFromUnitVectors(up, dir.clone().normalize());
  mesh.quaternion.copy(quat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function createTubeSegment(
  points: THREE.Vector3[],
  radius: number,
  tubularSegments: number,
  radialSegments: number,
  material: THREE.Material
): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(points);
  const geo = new THREE.TubeGeometry(curve, tubularSegments, radius, radialSegments, false);
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function createChainringMesh(
  outerRadius: number,
  innerRadius: number,
  thickness: number,
  cutoutCount: number,
  material: THREE.Material
): THREE.Mesh {
  const shape = new THREE.Shape();
  const teeth = 50;
  for (let i = 0; i <= teeth * 2; i++) {
    const a = (i / (teeth * 2)) * Math.PI * 2;
    const r = i % 2 === 0 ? outerRadius : outerRadius - 0.0028;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();

  // Center crank axle hole
  const centerHole = new THREE.Path();
  centerHole.absarc(0, 0, 0.014, 0, Math.PI * 2, true);
  shape.holes.push(centerHole);

  // Machined spider window cutouts matching the photo's open Branta crankset
  for (let i = 0; i < cutoutCount; i++) {
    const a0 = (i / cutoutCount) * Math.PI * 2 + 0.14;
    const a1 = ((i + 1) / cutoutCount) * Math.PI * 2 - 0.14;
    const rIn = innerRadius;
    const rOut = outerRadius - 0.015;
    const hole = new THREE.Path();
    hole.moveTo(Math.cos(a0) * rIn, Math.sin(a0) * rIn);
    hole.lineTo(Math.cos(a0 + 0.05) * rOut, Math.sin(a0 + 0.05) * rOut);
    hole.absarc(0, 0, rOut, a0 + 0.05, a1 - 0.05, false);
    hole.lineTo(Math.cos(a1) * rIn, Math.sin(a1) * rIn);
    hole.absarc(0, 0, rIn, a1, a0, true);
    shape.holes.push(hole);
  }

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: 0.0008,
    bevelSize: 0.0008,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -thickness / 2);
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function createAeroWheel(
  tireMat: THREE.Material,
  tireWallMat: THREE.Material | null,
  rimMat: THREE.Material,
  metalBlackMat: THREE.Material,
  rotorMat: THREE.Material,
  cassetteSilverMat: THREE.Material,
  brantaDecalMat: THREE.Material,
  includeCassette: boolean,
  rimSectionDepth = 0.039
): THREE.Group {
  const wheel = new THREE.Group();
  const outerRadius = 0.34;
  const tireTubeRadius = 0.0165;
  const rimOuter = outerRadius - tireTubeRadius * 0.72;
  const rimInner = rimOuter - rimSectionDepth;

  // 1. Slick road tire (+ optional tan/gumwall sidewall strip)
  const tireGeo = new THREE.TorusGeometry(outerRadius - tireTubeRadius, tireTubeRadius, 22, 80);
  const tireMesh = new THREE.Mesh(tireGeo, tireMat);
  tireMesh.castShadow = true;
  tireMesh.receiveShadow = true;
  wheel.add(tireMesh);

  if (tireWallMat) {
    const wallGeo = new THREE.TorusGeometry(
      outerRadius - tireTubeRadius - 0.0042,
      tireTubeRadius * 0.82,
      16,
      72
    );
    wallGeo.scale(1, 1, 0.96);
    const wallMesh = new THREE.Mesh(wallGeo, tireWallMat);
    wheel.add(wallMesh);
  }

  // 2. Semi-deep satin black aero rim via LatheGeometry
  const rimProfile = [
    new THREE.Vector2(rimInner, 0),
    new THREE.Vector2(rimInner + 0.006, 0.0105),
    new THREE.Vector2(rimOuter - 0.004, 0.0138),
    new THREE.Vector2(rimOuter, 0.0115),
    new THREE.Vector2(rimOuter, -0.0115),
    new THREE.Vector2(rimOuter - 0.004, -0.0138),
    new THREE.Vector2(rimInner + 0.006, -0.0105),
    new THREE.Vector2(rimInner, 0),
  ];
  const rimGeo = new THREE.LatheGeometry(rimProfile, 72);
  rimGeo.rotateX(Math.PI / 2);
  const rimMesh = new THREE.Mesh(rimGeo, rimMat);
  rimMesh.castShadow = true;
  rimMesh.receiveShadow = true;
  wheel.add(rimMesh);

  // Subtle dark-silver Branta / A35 rim logo decal at bottom near valve (matching photo)
  const rimLogoGeo = new THREE.PlaneGeometry(0.068, 0.017);
  for (const zSide of [-0.0125, 0.0125]) {
    const logo = new THREE.Mesh(rimLogoGeo, brantaDecalMat);
    logo.position.set(0, -(rimInner + 0.018), zSide);
    if (zSide < 0) logo.rotation.y = Math.PI;
    wheel.add(logo);
  }

  // Black Presta valve stem protruding inward from bottom of rim (exact photo detail)
  const valveGeo = new THREE.CylinderGeometry(0.0022, 0.0026, 0.028, 10);
  const valve = new THREE.Mesh(valveGeo, metalBlackMat);
  valve.position.set(0, -(rimInner - 0.012), 0);
  wheel.add(valve);

  // 3. Center hub shell + flanges
  const hubGeo = new THREE.CylinderGeometry(0.020, 0.020, 0.088, 24);
  hubGeo.rotateX(Math.PI / 2);
  const hubMesh = new THREE.Mesh(hubGeo, metalBlackMat);
  hubMesh.castShadow = true;
  wheel.add(hubMesh);

  for (const zOff of [-0.027, 0.027]) {
    const flangeGeo = new THREE.CylinderGeometry(0.029, 0.029, 0.005, 24);
    flangeGeo.rotateX(Math.PI / 2);
    const flange = new THREE.Mesh(flangeGeo, metalBlackMat);
    flange.position.z = zOff;
    wheel.add(flange);
  }

  // 4. 24 Black stainless spokes
  const spokeCount = 24;
  const spokeLen = rimInner - 0.024;
  const spokeGeo = new THREE.CylinderGeometry(0.0012, 0.0012, spokeLen, 6);
  const spokes = new THREE.InstancedMesh(spokeGeo, metalBlackMat, spokeCount);
  const dummy = new THREE.Object3D();

  for (let i = 0; i < spokeCount; i++) {
    const angle = (i / spokeCount) * Math.PI * 2;
    const flangeSide = i % 2 === 0 ? 1 : -1;
    const tiltAngle = flangeSide * 0.095;
    const midR = 0.024 + spokeLen / 2;

    dummy.position.set(
      Math.cos(angle) * midR,
      Math.sin(angle) * midR,
      flangeSide * 0.013
    );
    dummy.rotation.set(0, 0, angle - Math.PI / 2);
    dummy.rotateX(tiltAngle);
    dummy.updateMatrix();
    spokes.setMatrixAt(i, dummy.matrix);
  }
  spokes.instanceMatrix.needsUpdate = true;
  spokes.computeBoundingSphere();
  wheel.add(spokes);

  // 5. Perforated metallic silver 160mm disc rotor on non-drive side (z = -0.043)
  const rotorGroup = new THREE.Group();
  rotorGroup.position.z = -0.043;
  const rotorPlaneGeo = new THREE.PlaneGeometry(0.16, 0.16);
  const rotorMesh = new THREE.Mesh(rotorPlaneGeo, rotorMat);
  rotorGroup.add(rotorMesh);

  const centerlockGeo = new THREE.CylinderGeometry(0.024, 0.024, 0.006, 20);
  centerlockGeo.rotateX(Math.PI / 2);
  const centerlock = new THREE.Mesh(centerlockGeo, metalBlackMat);
  rotorGroup.add(centerlock);
  wheel.add(rotorGroup);

  // 6. Silver 10-speed rear cassette on drive side (z = +0.036, matching metallic silver cassette in photo)
  if (includeCassette) {
    const cassetteGroup = new THREE.Group();
    cassetteGroup.position.z = 0.036;
    const cogCount = 10;
    for (let c = 0; c < cogCount; c++) {
      const r = 0.059 - c * 0.0038;
      const cogGeo = new THREE.CylinderGeometry(r, r, 0.0022, 32);
      cogGeo.rotateX(Math.PI / 2);
      const cog = new THREE.Mesh(cogGeo, cassetteSilverMat);
      cog.position.z = -0.013 + c * 0.0034;
      cog.castShadow = true;
      cassetteGroup.add(cog);
    }
    const lockringGeo = new THREE.CylinderGeometry(0.019, 0.019, 0.004, 20);
    lockringGeo.rotateX(Math.PI / 2);
    const lockring = new THREE.Mesh(lockringGeo, metalBlackMat);
    lockring.position.z = 0.021;
    cassetteGroup.add(lockring);
    wheel.add(cassetteGroup);
  }

  return wheel;
}

export function buildRoadBike(customConfig?: RoadBikeCustomConfig): RoadBikeRig {
  const root = new THREE.Group();
  const bikeBody = new THREE.Group();
  if (customConfig?.flipped) {
    bikeBody.rotation.y = Math.PI;
  }
  root.add(bikeBody);

  const textures: THREE.Texture[] = [];
  let disposed = false;

  const spec = customConfig?.spec ?? null;
  const frameHex = spec?.frameColor ?? '#f7f8fa';
  const forkHex = spec?.forkColor ?? frameHex;
  const frameTone = analyzeHexTone(frameHex);
  const forkTone = analyzeHexTone(forkHex);
  const modelLabel = customConfig?.modelText?.trim() || 'AD300';

  const downTubeTex = customConfig
    ? customConfig.logoUrl
      ? createDownTubeImageTexture(customConfig.logoUrl, () => disposed)
      : createModelWordmarkTexture(
          modelLabel.toUpperCase(),
          frameTone.isDark ? '#eef2f7' : '#262b35',
          'italic 900 84px Verdana, "Plus Jakarta Sans", sans-serif'
        )
    : createDownTubeImageTexture('/assets/aistudio/image_59bba9c5.png', () => disposed);

  const chainstayTextTex = createModelWordmarkTexture(
    modelLabel,
    customConfig ? (frameTone.isDark ? '#d8dee9' : '#4b5563') : '#5c616a',
    '800 58px "Plus Jakarta Sans", sans-serif'
  );
  const brantaSubtleTex = createBrantaTextTexture('#5e636b');
  const brantaSilverTex = createBrantaTextTexture('#d8dce2');
  const pinstripeTex = createPinstripeTexture(5);
  const rotorTex = createDiscRotorTexture();
  textures.push(downTubeTex, chainstayTextTex, brantaSubtleTex, brantaSilverTex, pinstripeTex, rotorTex);

  // --- PBR Materials (Default AD300 or Extracted Custom Bike Finish) ---
  const whiteFrameMat = spec
    ? new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(frameHex),
        roughness: frameTone.isMetallicSilver
          ? spec.glossFinish
            ? 0.22
            : 0.36
          : spec.glossFinish
          ? 0.14
          : 0.46,
        metalness: frameTone.isMetallicSilver ? 0.72 : 0.06,
        clearcoat: spec.glossFinish ? 1.0 : 0.16,
        clearcoatRoughness: spec.glossFinish ? 0.06 : 0.42,
        reflectivity: spec.glossFinish ? 0.92 : 0.45,
        ior: 1.52,
      })
    : new THREE.MeshPhysicalMaterial({
        color: 0xf7f8fa,
        roughness: 0.14,
        metalness: 0.04,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
        reflectivity: 0.92,
        ior: 1.52,
      });

  const forkFrameMat =
    spec && forkHex.toLowerCase() !== frameHex.toLowerCase()
      ? new THREE.MeshPhysicalMaterial({
          color: new THREE.Color(forkHex),
          roughness: forkTone.isMetallicSilver
            ? spec.glossFinish
              ? 0.22
              : 0.36
            : spec.glossFinish
            ? 0.14
            : 0.46,
          metalness: forkTone.isMetallicSilver ? 0.72 : 0.06,
          clearcoat: spec.glossFinish ? 1.0 : 0.16,
          clearcoatRoughness: spec.glossFinish ? 0.06 : 0.42,
          reflectivity: spec.glossFinish ? 0.92 : 0.45,
          ior: 1.52,
        })
      : whiteFrameMat;

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x13151a,
    roughness: 0.88,
    metalness: 0.02,
  });

  const tireWallMat = spec?.tireWallColor
    ? new THREE.MeshStandardMaterial({
        color: new THREE.Color(spec.tireWallColor),
        roughness: 0.76,
        metalness: 0.02,
      })
    : null;

  const rimTone = spec ? analyzeHexTone(spec.rimColor) : { isDark: true, isMetallicSilver: false };
  const rimMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(spec?.rimColor ?? '#181b22'),
    roughness: rimTone.isMetallicSilver ? 0.22 : 0.34,
    metalness: rimTone.isMetallicSilver ? 0.86 : 0.14,
    clearcoat: rimTone.isMetallicSilver ? 0.25 : 0.45,
    clearcoatRoughness: 0.25,
  });

  const matteBlackMat = new THREE.MeshStandardMaterial({
    color: 0x16181e,
    roughness: 0.62,
    metalness: 0.1,
  });

  const saddleMat = spec
    ? new THREE.MeshStandardMaterial({
        color: new THREE.Color(spec.saddleColor),
        roughness: 0.56,
        metalness: 0.08,
      })
    : matteBlackMat;

  const barTapeMat = spec
    ? new THREE.MeshStandardMaterial({
        color: new THREE.Color(spec.barTapeColor),
        roughness: 0.68,
        metalness: 0.05,
      })
    : matteBlackMat;

  const anodizedBlackMat = new THREE.MeshPhysicalMaterial({
    color: 0x1d2129,
    roughness: 0.28,
    metalness: 0.82,
    anisotropy: 0.6,
    clearcoat: 0.22,
  });

  const silverMetalMat = new THREE.MeshPhysicalMaterial({
    color: 0xd0d5dd,
    roughness: 0.22,
    metalness: 0.92,
    anisotropy: 0.75,
  });

  const crankMat = spec?.silverDrivetrain ? silverMetalMat : anodizedBlackMat;

  const rotorMat = new THREE.MeshPhysicalMaterial({
    map: rotorTex,
    transparent: true,
    alphaTest: 0.35,
    roughness: 0.2,
    metalness: 0.92,
    side: THREE.DoubleSide,
  });

  const makeDecalMat = (map: THREE.Texture) =>
    new THREE.MeshStandardMaterial({
      map,
      transparent: true,
      roughness: 0.48,
      metalness: 0.22,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

  const xdsDecalMat = makeDecalMat(downTubeTex);
  const ad300DecalMat = makeDecalMat(chainstayTextTex);
  const brantaSubtleMat = makeDecalMat(brantaSubtleTex);
  const brantaSilverMat = makeDecalMat(brantaSilverTex);
  const pinstripeMat = makeDecalMat(pinstripeTex);

  // --- Exact Road Bike Frame Coordinates (meters, front = +X, rear = -X, drive = +Z) ---
  const tScale = spec?.tubeScale ?? 1.0;
  const rimDepthMeters =
    spec?.rimDepth === 'deep' ? 0.056 : spec?.rimDepth === 'shallow' ? 0.025 : 0.039;

  const axleY = 0.34;
  const rearAxle = new THREE.Vector3(-0.49, axleY, 0);
  const frontAxle = new THREE.Vector3(0.505, axleY, 0);
  const bb = new THREE.Vector3(-0.085, 0.272, 0);
  const seatCluster = new THREE.Vector3(-0.225, 0.725, 0);
  const seatStayJoin = new THREE.Vector3(-0.195, 0.612, 0); // Dropped seatstays
  const headBottom = new THREE.Vector3(0.338, 0.652, 0);
  const headTop = new THREE.Vector3(0.300, 0.785, 0);
  const forkCrown = new THREE.Vector3(0.354, 0.608, 0);

  // --- 1. Wheels ---
  const rearWheel = createAeroWheel(
    tireMat,
    tireWallMat,
    rimMat,
    anodizedBlackMat,
    rotorMat,
    silverMetalMat,
    brantaSubtleMat,
    true,
    rimDepthMeters
  );
  rearWheel.position.copy(rearAxle);
  bikeBody.add(rearWheel);

  const frontWheel = createAeroWheel(
    tireMat,
    tireWallMat,
    rimMat,
    anodizedBlackMat,
    rotorMat,
    silverMetalMat,
    brantaSubtleMat,
    false,
    rimDepthMeters
  );
  frontWheel.position.copy(frontAxle);
  bikeBody.add(frontWheel);

  // --- 2. Aero Alloy/Carbon Frame ---
  const frameGroup = new THREE.Group();

  // Bottom bracket shell
  const bbShellGeo = new THREE.CylinderGeometry(0.029, 0.029, 0.084, 24);
  bbShellGeo.rotateX(Math.PI / 2);
  const bbShell = new THREE.Mesh(bbShellGeo, whiteFrameMat);
  bbShell.position.copy(bb);
  bbShell.castShadow = true;
  frameGroup.add(bbShell);

  // Flat-sided aero seat tube
  frameGroup.add(
    createAeroTubeBetween(bb, seatCluster, 0.046 * tScale, 0.028 * tScale, whiteFrameMat, 0.005)
  );

  // Seat-tube upper silver pinstripes (between dropped seatstays and seat collar)
  const seatPinCenter = new THREE.Vector3().lerpVectors(seatStayJoin, seatCluster, 0.56);
  const seatAngle = Math.atan2(seatCluster.y - bb.y, seatCluster.x - bb.x) - Math.PI / 2;
  for (const zSide of [-0.0155 * tScale, 0.0155 * tScale]) {
    const pin = new THREE.Mesh(new THREE.PlaneGeometry(0.042 * tScale, 0.056), pinstripeMat);
    pin.position.set(seatPinCenter.x, seatPinCenter.y, zSide);
    pin.rotation.z = seatAngle;
    pin.renderOrder = 2;
    if (zSide < 0) pin.rotation.y = Math.PI;
    frameGroup.add(pin);
  }

  // Broad flat-sided aero down tube (with bold logo decal on both flanks)
  const dtWidthZ = 0.036 * tScale;
  frameGroup.add(
    createAeroTubeBetween(bb, headBottom, 0.064 * tScale, dtWidthZ, whiteFrameMat, 0.007)
  );

  const dtMid = new THREE.Vector3().lerpVectors(bb, headBottom, 0.52);
  const dtAngle = Math.atan2(headBottom.y - bb.y, headBottom.x - bb.x);
  const dtLogoZ = dtWidthZ / 2 + 0.0008;
  for (const zSide of [-dtLogoZ, dtLogoZ]) {
    const logo = new THREE.Mesh(new THREE.PlaneGeometry(0.285, 0.07125), xdsDecalMat);
    logo.position.set(dtMid.x, dtMid.y, zSide);
    logo.rotation.z = dtAngle;
    logo.renderOrder = 2;
    if (zSide < 0) {
      logo.rotation.y = Math.PI;
      logo.rotation.z = -dtAngle;
    }
    frameGroup.add(logo);
  }

  // Two subtle silver bottle cage mounting bolts on down tube & seat tube
  for (const t of [0.38, 0.52]) {
    const pt = new THREE.Vector3().lerpVectors(bb, headBottom, t);
    const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.006, 8), silverMetalMat);
    bolt.position.set(pt.x - 0.02, pt.y + 0.022, 0);
    bolt.rotation.z = dtAngle;
    frameGroup.add(bolt);
  }

  // Sloping flat-sided aero top tube
  frameGroup.add(
    createAeroTubeBetween(
      new THREE.Vector3(seatCluster.x, seatCluster.y - 0.01, 0),
      new THREE.Vector3(headTop.x, headTop.y - 0.012, 0),
      0.036 * tScale,
      0.034 * tScale,
      whiteFrameMat,
      0.005
    )
  );

  // Tapered aero head tube
  frameGroup.add(
    createAeroTubeBetween(forkCrown, headTop, 0.052 * tScale, 0.044 * tScale, whiteFrameMat, 0.006)
  );

  // Dual chainstays + drive-side model decal + dropped seatstays + aero fork blades
  for (const side of [-1, 1]) {
    const csStart = new THREE.Vector3(bb.x, bb.y, side * 0.022);
    const csEnd = new THREE.Vector3(rearAxle.x, rearAxle.y, side * 0.064);
    frameGroup.add(
      createTubeSegment(
        [csStart, new THREE.Vector3(-0.29, 0.296, side * 0.048), csEnd],
        0.014 * Math.sqrt(tScale),
        16,
        14,
        whiteFrameMat
      )
    );

    // Model chainstay decal on drive side
    if (side === 1) {
      const adPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.092, 0.024), ad300DecalMat);
      adPlane.position.set(-0.31, 0.300, 0.066);
      adPlane.rotation.z = -0.14;
      adPlane.renderOrder = 2;
      frameGroup.add(adPlane);
    }

    // Dropped seatstays
    frameGroup.add(
      createTubeSegment(
        [
          new THREE.Vector3(seatStayJoin.x, seatStayJoin.y, side * 0.012),
          new THREE.Vector3(-0.34, 0.48, side * 0.045),
          csEnd,
        ],
        0.0095 * Math.sqrt(tScale),
        14,
        12,
        whiteFrameMat
      )
    );

    // Sleek straight aero fork blades + lower blade pinstripes
    const fkStart = new THREE.Vector3(forkCrown.x, forkCrown.y, side * 0.018);
    const fkEnd = new THREE.Vector3(frontAxle.x, frontAxle.y, side * 0.052);
    frameGroup.add(
      createTubeSegment(
        [fkStart, new THREE.Vector3(0.432, 0.47, side * 0.042), fkEnd],
        0.0155 * Math.sqrt(tScale),
        14,
        12,
        forkFrameMat
      )
    );

    const fkLower = new THREE.Vector3().lerpVectors(fkStart, fkEnd, 0.72);
    const fkAngle = Math.atan2(fkEnd.y - fkStart.y, fkEnd.x - fkStart.x) - Math.PI / 2;
    const fkPin = new THREE.Mesh(new THREE.PlaneGeometry(0.028, 0.042), pinstripeMat);
    fkPin.position.set(fkLower.x, fkLower.y, side * 0.061);
    fkPin.rotation.z = fkAngle;
    if (side < 0) fkPin.rotation.y = Math.PI;
    frameGroup.add(fkPin);
  }

  bikeBody.add(frameGroup);

  // --- 3. Black Seatpost, Saddle, Cockpit & Brakes ---
  const componentsGroup = new THREE.Group();

  // Black aero seatpost collar clamp
  const collar = createAeroTubeBetween(
    new THREE.Vector3(seatCluster.x - 0.002, seatCluster.y + 0.004, 0),
    new THREE.Vector3(seatCluster.x - 0.006, seatCluster.y + 0.020, 0),
    0.048,
    0.031,
    anodizedBlackMat,
    0.002
  );
  componentsGroup.add(collar);

  // Wide black bladed aero seatpost + subtle Branta vertical graphic
  const seatpostTop = new THREE.Vector3(-0.268, 0.875, 0);
  componentsGroup.add(
    createAeroTubeBetween(
      new THREE.Vector3(seatCluster.x - 0.004, seatCluster.y + 0.014, 0),
      seatpostTop,
      0.042,
      0.022,
      matteBlackMat,
      0.004
    )
  );
  const spMid = new THREE.Vector3().lerpVectors(seatCluster, seatpostTop, 0.72);
  for (const zSide of [-0.012, 0.012]) {
    const spLogo = new THREE.Mesh(new THREE.PlaneGeometry(0.056, 0.018), brantaSubtleMat);
    spLogo.position.set(spMid.x, spMid.y, zSide);
    spLogo.rotation.z = Math.PI / 2 + seatAngle;
    if (zSide < 0) spLogo.rotation.y = Math.PI;
    componentsGroup.add(spLogo);
  }

  // Black saddle clamp + flat matte-black Branta saddle
  const clampGeo = new THREE.BoxGeometry(0.042, 0.018, 0.026);
  const clamp = new THREE.Mesh(clampGeo, anodizedBlackMat);
  clamp.position.set(seatpostTop.x - 0.004, seatpostTop.y + 0.01, 0);
  componentsGroup.add(clamp);

  const saddleShape = new THREE.Shape();
  saddleShape.moveTo(-0.14, 0.004);
  saddleShape.quadraticCurveTo(-0.07, 0.013, 0.03, 0.006);
  saddleShape.quadraticCurveTo(0.12, 0.002, 0.145, -0.006);
  saddleShape.quadraticCurveTo(0.09, -0.014, -0.125, -0.012);
  saddleShape.closePath();

  const saddleGeo = new THREE.ExtrudeGeometry(saddleShape, {
    depth: 0.068,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.010,
    bevelSegments: 4,
  });
  saddleGeo.translate(0, 0, -0.034);
  const saddleMesh = new THREE.Mesh(saddleGeo, saddleMat);
  saddleMesh.position.set(seatpostTop.x - 0.008, seatpostTop.y + 0.026, 0);
  saddleMesh.castShadow = true;
  componentsGroup.add(saddleMesh);

  // Integrated aero headset spacers + black aero stem + wrapped drop bars
  const spacerTop = new THREE.Vector3(headTop.x - 0.008, headTop.y + 0.032, 0);
  componentsGroup.add(
    createAeroTubeBetween(headTop, spacerTop, 0.048, 0.040, matteBlackMat, 0.003)
  );
  const stemTip = new THREE.Vector3(spacerTop.x + 0.102, spacerTop.y + 0.018, 0);
  componentsGroup.add(
    createAeroTubeBetween(spacerTop, stemTip, 0.032, 0.034, matteBlackMat, 0.004)
  );

  // Top flat aero bar
  componentsGroup.add(
    createTubeSegment(
      [
        new THREE.Vector3(stemTip.x, stemTip.y, -0.195),
        stemTip,
        new THREE.Vector3(stemTip.x, stemTip.y, 0.195),
      ],
      0.0135,
      14,
      12,
      barTapeMat
    )
  );

  // Compact drop bar bends + L-TWOO ergonomic STI hoods + dual lever blades
  for (const side of [-1, 1]) {
    const z = side * 0.195;
    componentsGroup.add(
      createTubeSegment(
        [
          new THREE.Vector3(stemTip.x, stemTip.y, z),
          new THREE.Vector3(stemTip.x + 0.072, stemTip.y - 0.006, z),
          new THREE.Vector3(stemTip.x + 0.088, stemTip.y - 0.064, z),
          new THREE.Vector3(stemTip.x + 0.048, stemTip.y - 0.118, z),
          new THREE.Vector3(stemTip.x - 0.022, stemTip.y - 0.116, z),
        ],
        0.0125,
        20,
        12,
        barTapeMat
      )
    );

    // Ergonomic raised brake hood
    const hoodGeo = new THREE.BoxGeometry(0.048, 0.044, 0.026);
    const hood = new THREE.Mesh(hoodGeo, matteBlackMat);
    hood.position.set(stemTip.x + 0.074, stemTip.y + 0.022, z);
    hood.rotation.z = -0.25;
    hood.castShadow = true;
    componentsGroup.add(hood);

    // Curved brake lever blade
    componentsGroup.add(
      createTubeSegment(
        [
          new THREE.Vector3(stemTip.x + 0.088, stemTip.y + 0.006, z),
          new THREE.Vector3(stemTip.x + 0.095, stemTip.y - 0.042, z),
          new THREE.Vector3(stemTip.x + 0.082, stemTip.y - 0.086, z),
        ],
        0.005,
        8,
        8,
        anodizedBlackMat
      )
    );
  }

  // Flat-mount disc brake calipers (non-drive side z = -0.043)
  const frontCaliper = new THREE.Mesh(
    new THREE.BoxGeometry(0.038, 0.030, 0.022),
    anodizedBlackMat
  );
  frontCaliper.position.set(frontAxle.x - 0.062, frontAxle.y + 0.048, -0.043);
  componentsGroup.add(frontCaliper);

  const rearCaliper = new THREE.Mesh(
    new THREE.BoxGeometry(0.038, 0.030, 0.022),
    anodizedBlackMat
  );
  rearCaliper.position.set(rearAxle.x + 0.058, rearAxle.y + 0.046, -0.043);
  componentsGroup.add(rearCaliper);

  // --- 4. Cutout Crankset, Chainrings & Flat Pedals ---
  const crankset = new THREE.Group();
  crankset.position.set(bb.x, bb.y, 0);

  // 50T Cutout Outer Chainring (drive side z = +0.048)
  const outerRing = createChainringMesh(0.099, 0.045, 0.004, 5, crankMat);
  outerRing.position.z = 0.048;
  crankset.add(outerRing);

  // 34T Cutout Inner Chainring
  const innerRing = createChainringMesh(0.068, 0.032, 0.0035, 5, matteBlackMat);
  innerRing.position.z = 0.040;
  crankset.add(innerRing);

  // 5 Silver chainring bolts
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const boltGeo = new THREE.CylinderGeometry(0.0042, 0.0042, 0.006, 12);
    boltGeo.rotateX(Math.PI / 2);
    const bolt = new THREE.Mesh(boltGeo, silverMetalMat);
    bolt.position.set(Math.cos(a) * 0.052, Math.sin(a) * 0.052, 0.049);
    crankset.add(bolt);
  }

  // Sculpted crank arms + Branta wordmark + flat platform pedals
  const armLen = 0.168;
  for (const side of [-1, 1]) {
    const arm = createAeroTubeBetween(
      new THREE.Vector3(0, 0, side * 0.062),
      new THREE.Vector3(side * (armLen - 0.012), 0, side * 0.062),
      0.028,
      0.013,
      crankMat,
      0.003
    );
    crankset.add(arm);

    if (side === 1) {
      const crankLogo = new THREE.Mesh(new THREE.PlaneGeometry(0.064, 0.016), brantaSilverMat);
      crankLogo.position.set(0.075, 0, 0.070);
      crankset.add(crankLogo);
    }

    // Spindle + Black flat platform pedal
    const spindleGeo = new THREE.CylinderGeometry(0.004, 0.004, 0.036, 10);
    spindleGeo.rotateX(Math.PI / 2);
    const spindle = new THREE.Mesh(spindleGeo, silverMetalMat);
    spindle.position.set(side * (armLen - 0.016), 0, side * 0.080);
    crankset.add(spindle);

    const pedalGeo = new THREE.BoxGeometry(0.074, 0.014, 0.064);
    const pedal = new THREE.Mesh(pedalGeo, matteBlackMat);
    pedal.position.set(side * (armLen - 0.016), 0, side * 0.104);
    pedal.castShadow = true;
    crankset.add(pedal);
  }

  componentsGroup.add(crankset);

  // --- 5. Front & Rear Derailleurs + Curved Cable Loop + Silver Chain ---
  // Front derailleur (braze-on above chainring)
  const fdBody = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.032, 0.024), anodizedBlackMat);
  fdBody.position.set(bb.x - 0.032, bb.y + 0.115, 0.036);
  componentsGroup.add(fdBody);
  const fdCage = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.022, 0.014), silverMetalMat);
  fdCage.position.set(bb.x - 0.022, bb.y + 0.102, 0.048);
  fdCage.rotation.z = -0.22;
  componentsGroup.add(fdCage);

  // Rear derailleur (black body + cage + 2 jockey wheels + curved shift cable housing loop)
  const rdBody = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.038, 0.022), anodizedBlackMat);
  rdBody.position.set(rearAxle.x + 0.005, rearAxle.y - 0.042, 0.048);
  rdBody.rotation.z = 0.25;
  componentsGroup.add(rdBody);

  const rdCage = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.068, 0.014), anodizedBlackMat);
  rdCage.position.set(rearAxle.x + 0.020, rearAxle.y - 0.090, 0.048);
  rdCage.rotation.z = -0.28;
  componentsGroup.add(rdCage);

  for (const [dx, dy] of [
    [0.010, -0.064],
    [0.028, -0.114],
  ]) {
    const jockeyGeo = new THREE.CylinderGeometry(0.016, 0.016, 0.005, 16);
    jockeyGeo.rotateX(Math.PI / 2);
    const jockey = new THREE.Mesh(jockeyGeo, matteBlackMat);
    jockey.position.set(rearAxle.x + dx, rearAxle.y + dy, 0.048);
    componentsGroup.add(jockey);
  }

  // Curved black shift cable housing loop entering rear derailleur
  componentsGroup.add(
    createTubeSegment(
      [
        new THREE.Vector3(rearAxle.x + 0.08, rearAxle.y - 0.026, 0.054),
        new THREE.Vector3(rearAxle.x - 0.045, rearAxle.y - 0.012, 0.056),
        new THREE.Vector3(rearAxle.x - 0.055, rearAxle.y - 0.068, 0.052),
        new THREE.Vector3(rearAxle.x - 0.002, rearAxle.y - 0.052, 0.048),
      ],
      0.0025,
      14,
      8,
      matteBlackMat
    )
  );

  // Silver steel chain spans (upper + lower through jockey cage)
  componentsGroup.add(
    createTubeSegment(
      [
        new THREE.Vector3(bb.x, bb.y + 0.098, 0.048),
        new THREE.Vector3(rearAxle.x, rearAxle.y + 0.045, 0.036),
      ],
      0.0032,
      6,
      8,
      silverMetalMat
    )
  );
  componentsGroup.add(
    createTubeSegment(
      [
        new THREE.Vector3(bb.x, bb.y - 0.098, 0.048),
        new THREE.Vector3(rearAxle.x + 0.028, rearAxle.y - 0.128, 0.048),
        new THREE.Vector3(rearAxle.x + 0.010, rearAxle.y - 0.064, 0.045),
        new THREE.Vector3(rearAxle.x, rearAxle.y - 0.038, 0.036),
      ],
      0.0032,
      16,
      8,
      silverMetalMat
    )
  );

  bikeBody.add(componentsGroup);

  const dispose = () => {
    disposed = true;
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        geometries.add(m.geometry);
        if (Array.isArray(m.material)) {
          m.material.forEach((mat) => materials.add(mat));
        } else {
          materials.add(m.material);
        }
      }
    });
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
    textures.forEach((t) => t.dispose());
  };

  return { root, frontWheel, rearWheel, crankset, dispose };
}
