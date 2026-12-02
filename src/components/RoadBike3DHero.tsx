import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { buildGlbBike3D } from '@/src/components/bike3d/buildGlbBike3D';
import { buildPhotoBike3D } from '@/src/components/bike3d/buildPhotoBike3D';
import { buildRoadBike, type RoadBikeRig } from '@/src/components/bike3d/buildRoadBike';
import type { Language } from '@/src/i18n/translations';
import type { BikeHeroMode, BikeHeroStyle, CustomBike3DSpec } from '@/src/types/ride';

interface RoadBike3DHeroProps {
  speedKmh?: number | null;
  lang?: Language;
  paused?: boolean;
  bikeHeroMode?: BikeHeroMode;
  customGlbId?: string | null;
  customBikeYawDeg?: number;
  customBikeImageUrl?: string | null;
  customBikeRawUrl?: string | null;
  customBikeStyle?: BikeHeroStyle;
  customBikeSensitivity?: number;
  customBikeSpec?: CustomBike3DSpec | null;
  customBikeFlipped?: boolean;
  customLogoUrl?: string | null;
  customModelText?: string | null;
}

interface SpeedStreak {
  mesh: THREE.Mesh;
  speedScale: number;
  resetX: number;
  minX: number;
}

function isSoftwareWebGLContext(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 512, 256);

    const drawSpot = (cx: number, cy: number, rx: number, ry: number, alpha: number) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1, ry / rx);
      const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
      grad.addColorStop(0, `rgba(10, 12, 16, ${alpha})`);
      grad.addColorStop(0.55, `rgba(10, 12, 16, ${alpha * 0.45})`);
      grad.addColorStop(1, 'rgba(10, 12, 16, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    drawSpot(148, 128, 105, 42, 0.42);
    drawSpot(366, 128, 105, 42, 0.42);
    drawSpot(256, 128, 180, 32, 0.22);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Frameless, photo-accurate XDS AD300 SVG fallback with speed streaks */
export function RoadBikeFallbackSvg() {
  return (
    <svg
      viewBox="54 30 352 182"
      className="w-full h-full max-w-full max-h-full object-contain drop-shadow-[0_14px_18px_rgba(0,0,0,0.18)]"
      role="img"
      aria-label="XDS AD300 Road Bike"
    >
      {/* Dynamic horizontal speed streaks */}
      <g strokeLinecap="round" opacity="0.5">
        <line x1="12" y1="62" x2="72" y2="62" stroke="var(--accent)" strokeWidth="2">
          <animate attributeName="x1" values="95;10" dur="0.9s" repeatCount="indefinite" />
          <animate attributeName="x2" values="145;55" dur="0.9s" repeatCount="indefinite" />
        </line>
        <line x1="20" y1="102" x2="96" y2="102" stroke="#94A3B8" strokeWidth="1.5">
          <animate attributeName="x1" values="125;12" dur="0.72s" repeatCount="indefinite" />
          <animate attributeName="x2" values="195;70" dur="0.72s" repeatCount="indefinite" />
        </line>
        <line x1="30" y1="204" x2="118" y2="204" stroke="#64748B" strokeWidth="2">
          <animate attributeName="x1" values="280;24" dur="0.65s" repeatCount="indefinite" />
          <animate attributeName="x2" values="360;100" dur="0.65s" repeatCount="indefinite" />
        </line>
      </g>

      <ellipse cx="230" cy="204" rx="158" ry="8" fill="#0A0C10" opacity="0.2" />

      {/* Silver Perforated Disc Brake Rotors */}
      <g fill="none" stroke="#C5CBD4">
        <circle cx="114" cy="148" r="17" strokeWidth="4.5" strokeDasharray="3 2" />
        <circle cx="348" cy="148" r="17" strokeWidth="4.5" strokeDasharray="3 2" />
      </g>

      {/* Black Spokes & Hubs */}
      <g stroke="#262B35" strokeWidth="1.1" opacity="0.85">
        <line x1="114" y1="100" x2="114" y2="196" />
        <line x1="66" y1="148" x2="162" y2="148" />
        <line x1="80" y1="114" x2="148" y2="182" />
        <line x1="148" y1="114" x2="80" y2="182" />
        <line x1="92" y1="105" x2="136" y2="191" />
        <line x1="136" y1="105" x2="92" y2="191" />
        <line x1="348" y1="100" x2="348" y2="196" />
        <line x1="300" y1="148" x2="396" y2="148" />
        <line x1="314" y1="114" x2="382" y2="182" />
        <line x1="382" y1="114" x2="314" y2="182" />
        <line x1="326" y1="105" x2="370" y2="191" />
        <line x1="370" y1="105" x2="326" y2="191" />
      </g>

      {/* Tires & Semi-Deep Black Rims + Presta Valves */}
      <g stroke="#14171D" fill="none">
        <circle cx="114" cy="148" r="54" strokeWidth="9" />
        <circle cx="114" cy="148" r="46" stroke="#222732" strokeWidth="5.5" />
        <circle cx="348" cy="148" r="54" strokeWidth="9" />
        <circle cx="348" cy="148" r="46" stroke="#222732" strokeWidth="5.5" />
        <line x1="114" y1="191" x2="114" y2="183" stroke="#14171D" strokeWidth="1.6" />
        <line x1="348" y1="191" x2="348" y2="183" stroke="#14171D" strokeWidth="1.6" />
      </g>

      {/* Silver Rear Cassette */}
      <g fill="#CFD4DC" stroke="#8C929C" strokeWidth="0.8">
        <circle cx="114" cy="148" r="14" />
        <circle cx="114" cy="148" r="10" />
        <circle cx="114" cy="148" r="6" fill="#181C24" />
      </g>

      {/* Black Aero Seatpost, Saddle, Integrated Stem & Drop Bars */}
      <g stroke="#161920" strokeLinecap="round" strokeLinejoin="round" fill="none">
        <line x1="176" y1="74" x2="165" y2="42" strokeWidth="8.5" />
        <path d="M142 39 Q165 36 188 40" strokeWidth="7" />
        <path d="M294 52 L322 50 Q346 53 343 72 Q339 90 322 90" strokeWidth="6" />
        <path d="M332 45 Q341 42 344 52 L346 68" strokeWidth="4.5" />
      </g>

      {/* Gloss White XDS AD300 Aero Frame & Fork */}
      <g stroke="#F7F8FA" strokeLinecap="round" strokeLinejoin="round" fill="none">
        <line x1="114" y1="148" x2="208" y2="159" strokeWidth="6" />
        <line x1="114" y1="148" x2="184" y2="91" strokeWidth="4.5" />
        <line x1="208" y1="159" x2="176" y2="74" strokeWidth="11" />
        <line x1="208" y1="159" x2="298" y2="85" strokeWidth="14.5" />
        <line x1="176" y1="74" x2="292" y2="62" strokeWidth="8.5" />
        <line x1="290" y1="56" x2="302" y2="92" strokeWidth="12" />
        <line x1="302" y1="90" x2="348" y2="148" strokeWidth="8.5" />
      </g>

      {/* Subtle Seat Collar & Silver Pinstripes */}
      <line x1="172" y1="71" x2="182" y2="69" stroke="#161920" strokeWidth="4" />
      <g stroke="#9DA2AC" strokeWidth="0.9" opacity="0.75">
        <line x1="174" y1="78" x2="184" y2="76" />
        <line x1="176" y1="83" x2="186" y2="81" />
        <line x1="330" y1="130" x2="338" y2="127" />
        <line x1="333" y1="134" x2="341" y2="131" />
      </g>

      {/* Exact XDS Down-Tube Logo & AD300 Decals */}
      <image
        href="/assets/aistudio/image_59bba9c5.png"
        x="219"
        y="116.2"
        width="68"
        height="11.6"
        preserveAspectRatio="xMidYMid meet"
        transform="rotate(-39.4 253 122)"
      />
      <text x="155" y="156" textAnchor="middle" fill="#686C75" fontSize="6.5" fontWeight="800">
        AD300
      </text>

      {/* Silver Chain & L-TWOO Rear Derailleur */}
      <g stroke="#C5CBD4" strokeWidth="1.6" fill="none">
        <line x1="114" y1="136" x2="208" y2="141" />
        <line x1="116" y1="163" x2="208" y2="177" />
      </g>
      <path d="M114 152 L119 169 L115 174" stroke="#181C24" strokeWidth="3.5" fill="none" />
      <path d="M126 151 Q104 150 104 162 Q105 168 114 164" stroke="#181C24" strokeWidth="1.3" fill="none" />

      {/* Black Cutout Crankset & Flat Pedal */}
      <circle cx="208" cy="159" r="18" fill="none" stroke="#181C24" strokeWidth="5" />
      <circle cx="208" cy="159" r="6" fill="#181C24" />
      <line x1="208" y1="159" x2="242" y2="164" stroke="#1C2029" strokeWidth="6.5" strokeLinecap="round" />
      <rect x="236" y="161" width="16" height="5" rx="1.5" fill="#14171D" />
      <circle cx="114" cy="148" r="5" fill="#1A1E26" />
      <circle cx="348" cy="148" r="5" fill="#1A1E26" />
    </svg>
  );
}

/** Full-width bottom row: brand logo left-aligned, bike model right-aligned */
export function RoadBikeInfoLabel({
  logoSrc,
  modelText,
}: {
  speedKmh?: number | null;
  lang?: Language;
  logoSrc?: string | null;
  modelText?: string | null;
}) {
  const isCustomLogo = Boolean(logoSrc);
  const resolvedModel = modelText?.trim() || 'AD300';

  return (
    <div className="w-full flex flex-row items-center justify-between gap-2 whitespace-nowrap">
      <img
        src={logoSrc || '/assets/aistudio/image_59bba9c5.png'}
        alt="Brand Logo"
        className={
          isCustomLogo
            ? 'h-[15px] sm:h-[18px] max-w-[140px] w-auto object-contain select-none pointer-events-none shrink-0'
            : 'h-[12px] sm:h-[14px] w-auto object-contain opacity-80 mix-blend-multiply dark:invert dark:mix-blend-screen dark:opacity-90 select-none pointer-events-none shrink-0'
        }
      />
      <span className="font-[Verdana] italic font-black text-[15px] sm:text-[17px] tracking-[-0.04em] bg-gradient-to-br from-[#15181E] via-[#3A4150] to-[#7B8291] dark:from-white dark:via-slate-200 dark:to-slate-400 bg-clip-text text-transparent text-right leading-none select-none pr-1 truncate max-w-[55%]">
        {resolvedModel}
      </span>
    </div>
  );
}

export function RoadBike3DHero({
  speedKmh,
  lang = 'zh',
  paused = false,
  bikeHeroMode = '3d',
  customGlbId = null,
  customBikeYawDeg = 0,
  customBikeImageUrl = null,
  customBikeRawUrl = null,
  customBikeStyle = 'cutout',
  customBikeSensitivity = 34,
  customBikeFlipped = false,
  customLogoUrl = null,
  customModelText = null,
}: RoadBike3DHeroProps) {
  const sourcePhotoUrl = customBikeRawUrl || customBikeImageUrl;
  const effectiveFlipped = Boolean(
    customGlbId ? customBikeFlipped : customBikeRawUrl ? customBikeFlipped : false
  );
  const isGlbActive = bikeHeroMode === 'custom' && Boolean(customGlbId);
  const isCustomActive = bikeHeroMode === 'custom' && Boolean(customGlbId || sourcePhotoUrl);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const speedRef = useRef<number | null>(speedKmh ?? null);
  const pausedRef = useRef(paused);
  const flippedRef = useRef(Boolean(effectiveFlipped && isCustomActive));
  flippedRef.current = Boolean(effectiveFlipped && isCustomActive);
  const resumeLoopRef = useRef<(() => void) | null>(null);
  const [hasInteracted, setHasInteracted] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [glbStatus, setGlbStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');

  const activeRigRef = useRef<RoadBikeRig | null>(null);
  const syncRigRef = useRef<
    ((
      custom: boolean,
      glbId: string | null,
      yawDeg: number,
      photoUrl: string | null,
      style: BikeHeroStyle,
      sensitivity: number,
      flipped: boolean
    ) => void) | null
  >(null);

  const initialRigStateRef = useRef({
    custom: isCustomActive,
    glbId: isGlbActive ? customGlbId : null,
    yawDeg: customBikeYawDeg,
    photoUrl: sourcePhotoUrl,
    style: customBikeStyle,
    sensitivity: customBikeSensitivity,
    flipped: effectiveFlipped,
  });
  initialRigStateRef.current = {
    custom: isCustomActive,
    glbId: isGlbActive ? customGlbId : null,
    yawDeg: customBikeYawDeg,
    photoUrl: sourcePhotoUrl,
    style: customBikeStyle,
    sensitivity: customBikeSensitivity,
    flipped: effectiveFlipped,
  };

  useEffect(() => {
    speedRef.current = speedKmh ?? null;
  }, [speedKmh]);

  useEffect(() => {
    pausedRef.current = paused;
    if (!paused) {
      resumeLoopRef.current?.();
    }
  }, [paused]);

  useEffect(() => {
    syncRigRef.current?.(
      isCustomActive,
      isGlbActive ? customGlbId : null,
      customBikeYawDeg,
      sourcePhotoUrl,
      customBikeStyle,
      customBikeSensitivity,
      effectiveFlipped
    );
  }, [
    isCustomActive,
    isGlbActive,
    customGlbId,
    customBikeYawDeg,
    sourcePhotoUrl,
    customBikeStyle,
    customBikeSensitivity,
    effectiveFlipped,
  ]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    const gl = renderer.getContext();
    const isSoftwareGl = isSoftwareWebGLContext(gl);

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setClearColor(0x000000, 0);
    // Lock canvas strictly to parent dimensions with borderless transparent background
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.maxWidth = '100%';
    renderer.domElement.style.maxHeight = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.borderStyle = 'none';
    renderer.domElement.style.borderWidth = '0';
    renderer.domElement.style.outline = 'none';
    renderer.domElement.style.background = 'transparent';
    renderer.domElement.style.touchAction = 'none';

    container.appendChild(renderer.domElement);

    let isContextLost = false;
    const onContextLost = (e: Event) => {
      e.preventDefault();
      isContextLost = true;
      setContextLost(true);
    };
    const onContextRestored = () => {
      isContextLost = false;
      setContextLost(false);
      scheduleNext();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();

    const width = Math.max(container.clientWidth, 260);
    const height = Math.max(container.clientHeight, 180);
    const initialAspect = width / height;

    // Default to maximum zoom-in while keeping the entire 1.68m bike cleanly inside the stage
    const computeSafeDistances = (aspect: number) => {
      const halfTanV = Math.tan(THREE.MathUtils.degToRad(34 / 2));
      const halfTanH = halfTanV * Math.max(aspect, 0.85);
      const fitV = 0.495 / halfTanV;
      const fitH = 0.885 / halfTanH;
      const maxZoomFit = Math.max(fitV, fitH, 1.56);
      return {
        ideal: maxZoomFit,
        min: maxZoomFit,
        max: maxZoomFit * 1.5,
      };
    };

    const initialDist = computeSafeDistances(initialAspect);
    const camera = new THREE.PerspectiveCamera(34, initialAspect, 0.1, 30);
    // Clean drive-side profile matching the user's real XDS AD300 photo with slight 3D depth
    const camDir = new THREE.Vector3(0.06, 0.04, 0.995).normalize();
    const targetPos = new THREE.Vector3(0.008, 0.465, 0);
    camera.position.copy(targetPos).addScaledVector(camDir, initialDist.ideal);

    // Studio environment reflection (safe fallback on restricted GPUs)
    let envRT: THREE.WebGLRenderTarget | null = null;
    try {
      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      envRT = pmremGenerator.fromScene(roomEnv, 0.04);
      scene.environment = envRT.texture;
      roomEnv.dispose();
      pmremGenerator.dispose();
    } catch {
      envRT = null;
    }

    // 3-Point Studio Lighting + Overhead Softbox (calibrated per rig type)
    const hemi = new THREE.HemisphereLight(0xf8fafc, 0x334155, 0.92);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffffff, 2.05);
    keyLight.position.set(1.8, 3.4, 2.8);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.width = 1024;
      keyLight.shadow.mapSize.height = 1024;
      keyLight.shadow.camera.near = 0.5;
      keyLight.shadow.camera.far = 10;
      keyLight.shadow.camera.left = -1.4;
      keyLight.shadow.camera.right = 1.4;
      keyLight.shadow.camera.top = 1.4;
      keyLight.shadow.camera.bottom = -1.4;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xe2e8f0, 1.35);
    rimLight.position.set(-2.2, 2.0, -2.4);
    scene.add(rimLight);

    let softbox: THREE.RectAreaLight | null = null;
    let fallbackFill: THREE.DirectionalLight | null = null;
    if (!isSoftwareGl) {
      try {
        RectAreaLightUniformsLib.init();
        softbox = new THREE.RectAreaLight(0xffffff, 2.8, 2.4, 0.9);
        softbox.position.set(0, 2.1, 0.7);
        softbox.lookAt(0, 0.45, 0);
        scene.add(softbox);
      } catch {
        fallbackFill = new THREE.DirectionalLight(0xffffff, 0.75);
        fallbackFill.position.set(0, 2.2, 1.2);
        scene.add(fallbackFill);
      }
    }

    const applyStageLighting = (mode: 'default' | 'glb' | 'photo') => {
      if (mode === 'glb') {
        renderer.toneMapping = THREE.NeutralToneMapping;
        renderer.toneMappingExposure = 0.94;
        scene.environmentIntensity = 0.22;
        hemi.intensity = 0.28;
        hemi.groundColor.setHex(0x1e293b);
        keyLight.intensity = 1.35;
        rimLight.intensity = 0.6;
        if (softbox) softbox.intensity = 0.3;
        if (fallbackFill) fallbackFill.intensity = 0.25;
      } else if (mode === 'photo') {
        renderer.toneMapping = THREE.NeutralToneMapping;
        renderer.toneMappingExposure = 0.98;
        scene.environmentIntensity = 0.25;
        hemi.intensity = 0.42;
        hemi.groundColor.setHex(0x1e293b);
        keyLight.intensity = 1.45;
        rimLight.intensity = 0.7;
        if (softbox) softbox.intensity = 0.45;
        if (fallbackFill) fallbackFill.intensity = 0.3;
      } else {
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.12;
        scene.environmentIntensity = 1.0;
        hemi.intensity = 0.92;
        hemi.groundColor.setHex(0x334155);
        keyLight.intensity = 2.05;
        rimLight.intensity = 1.35;
        if (softbox) softbox.intensity = 2.8;
        if (fallbackFill) fallbackFill.intensity = 0.75;
      }
    };

    // Host group that dynamically holds either default AD300 or custom 3D road bike
    const bikeHost = new THREE.Group();
    scene.add(bikeHost);

    let rigToken = 0;
    const mountActiveRig = (
      custom: boolean,
      glbId: string | null,
      yawDeg: number,
      photoUrl: string | null,
      style: BikeHeroStyle,
      sensitivity: number,
      flipped: boolean
    ) => {
      const currentToken = ++rigToken;
      if (activeRigRef.current) {
        bikeHost.remove(activeRigRef.current.root);
        activeRigRef.current.dispose();
        activeRigRef.current = null;
      }
      if (custom && glbId) {
        applyStageLighting('glb');
        setGlbStatus('loading');
        const rig = buildGlbBike3D(glbId, {
          style,
          yawDeg,
          flipped,
          onStatus: (status) => {
            if (currentToken === rigToken) {
              setGlbStatus(status);
            }
          },
        });
        activeRigRef.current = rig;
        bikeHost.add(rig.root);
      } else if (custom && photoUrl) {
        applyStageLighting('photo');
        setGlbStatus('idle');
        const rig = buildPhotoBike3D(photoUrl, {
          style,
          sensitivity,
          flipped,
        });
        activeRigRef.current = rig;
        bikeHost.add(rig.root);
      } else {
        applyStageLighting('default');
        setGlbStatus('idle');
        const rig = buildRoadBike();
        activeRigRef.current = rig;
        bikeHost.add(rig.root);
      }
    };

    syncRigRef.current = mountActiveRig;
    mountActiveRig(
      initialRigStateRef.current.custom,
      initialRigStateRef.current.glbId,
      initialRigStateRef.current.yawDeg,
      initialRigStateRef.current.photoUrl,
      initialRigStateRef.current.style,
      initialRigStateRef.current.sensitivity,
      initialRigStateRef.current.flipped
    );

    // Tightly bounded Aerodynamic Wind-Flow Streaks + Road Speed Dashes
    const streaks: SpeedStreak[] = [];
    const streakGroup = new THREE.Group();
    const windGeo = new THREE.BoxGeometry(0.24, 0.004, 0.004);
    const roadDashGeo = new THREE.BoxGeometry(0.18, 0.003, 0.01);
    const windSlateMat = new THREE.MeshBasicMaterial({
      color: 0x94a3b8,
      transparent: true,
      opacity: 0.42,
    });
    const readCssAccent = () => {
      const hex = document.documentElement.style.getPropertyValue('--accent').trim();
      return /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : '#FC4C02';
    };
    let lastAccent = readCssAccent();
    const windAccentMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(lastAccent),
      transparent: true,
      opacity: 0.55,
    });
    const accentObserver = new MutationObserver(() => {
      try {
        const nextAccent = readCssAccent();
        if (nextAccent !== lastAccent) {
          lastAccent = nextAccent;
          windAccentMat.color.set(nextAccent);
        }
      } catch {
        // Ignore color parse issues
      }
    });
    accentObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['style'],
    });
    const roadDashMat = new THREE.MeshBasicMaterial({
      color: 0x64748b,
      transparent: true,
      opacity: 0.35,
    });

    const windSpecs = [
      { x: 0.45, y: 0.82, z: 0.14, s: 1.25, accent: true },
      { x: -0.15, y: 0.66, z: -0.16, s: 1.1, accent: false },
      { x: 0.65, y: 0.50, z: 0.18, s: 1.35, accent: false },
      { x: -0.45, y: 0.36, z: -0.12, s: 1.18, accent: true },
      { x: 0.20, y: 0.20, z: 0.16, s: 1.4, accent: false },
      { x: -0.65, y: 0.74, z: 0.08, s: 1.05, accent: false },
    ];
    for (const spec of windSpecs) {
      const m = new THREE.Mesh(windGeo, spec.accent ? windAccentMat : windSlateMat);
      m.position.set(spec.x, spec.y, spec.z);
      streakGroup.add(m);
      streaks.push({ mesh: m, speedScale: spec.s, resetX: 0.85, minX: -0.85 });
    }
    for (let i = 0; i < 4; i++) {
      const dash = new THREE.Mesh(roadDashGeo, roadDashMat);
      dash.position.set(-0.75 + i * 0.5, 0.004, i % 2 === 0 ? 0.12 : -0.12);
      streakGroup.add(dash);
      streaks.push({ mesh: dash, speedScale: 1.5, resetX: 0.85, minX: -0.85 });
    }
    scene.add(streakGroup);

    // Grounded soft contact shadow plane (zero outer border)
    const shadowTex = createContactShadowTexture();
    const shadowGeo = new THREE.PlaneGeometry(1.65, 0.82);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
    });
    const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    shadowPlane.position.set(0.01, 0.002, 0);
    scene.add(shadowPlane);

    // Interactive OrbitControls (360° drag rotation; zoom clamped inside container)
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(targetPos);
    controls.enablePan = false;
    controls.enableZoom = true;
    controls.minDistance = initialDist.min;
    controls.maxDistance = initialDist.max;
    controls.minPolarAngle = 0.25;
    controls.maxPolarAngle = Math.PI * 0.485;
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.rotateSpeed = 0.85;
    // Keep the exact real-photo drive-side framing on load; user can drag 360° freely
    controls.autoRotate = false;

    const handleControlStart = () => {
      setHasInteracted(true);
      controls.autoRotate = false;
    };
    controls.addEventListener('start', handleControlStart);

    // Pass updateStyle = false so inline px styles never override 100% CSS sizing
    renderer.setSize(width, height, false);
    if (!isSoftwareGl) {
      try {
        renderer.compile(scene, camera);
      } catch {
        // Continue safely to render loop
      }
    }

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(entry.contentRect.width, 200);
      const h = Math.max(entry.contentRect.height, 150);
      const asp = w / h;
      const dist = computeSafeDistances(asp);
      camera.aspect = asp;
      camera.updateProjectionMatrix();
      controls.minDistance = dist.min;
      controls.maxDistance = dist.max;
      // If container narrowed, ensure camera backs out to safeFit automatically
      const currentCamDist = camera.position.distanceTo(controls.target);
      if (currentCamDist < dist.min) {
        const dir = camera.position.clone().sub(controls.target).normalize();
        camera.position.copy(controls.target).addScaledVector(dir, dist.min);
      }
      renderer.setSize(w, h, false);
    });
    resizeObserver.observe(container);

    // Animation loop with visibility / modal pause & Software WebGL pacing
    let rafId = 0;
    let timeoutId = 0;
    let disposed = false;
    let isInViewport = true;
    let loopActive = false;
    let activeSync: WebGLSync | null = null;
    const clock = new THREE.Clock();

    const shouldPauseLoop = () =>
      disposed ||
      isContextLost ||
      pausedRef.current ||
      !isInViewport ||
      (typeof document !== 'undefined' && document.hidden);

    function afterDraw(cb: () => void) {
      const webgl = renderer.getContext() as WebGL2RenderingContext;
      if (!webgl || typeof webgl.fenceSync !== 'function') {
        timeoutId = window.setTimeout(cb, 80);
        return;
      }
      const sync = webgl.fenceSync(webgl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (!sync) {
        timeoutId = window.setTimeout(cb, 80);
        return;
      }
      activeSync = sync;
      webgl.flush();
      const poll = () => {
        if (disposed || isContextLost) {
          if (activeSync) {
            try {
              webgl.deleteSync(activeSync);
            } catch {
              // Ignore cleanup error
            }
            activeSync = null;
          }
          loopActive = false;
          return;
        }
        const state = webgl.getSyncParameter(sync, webgl.SYNC_STATUS);
        if (state === webgl.UNSIGNALED) {
          timeoutId = window.setTimeout(poll, 5);
        } else {
          try {
            webgl.deleteSync(sync);
          } catch {
            // Ignore cleanup error
          }
          activeSync = null;
          timeoutId = window.setTimeout(cb, 80);
        }
      };
      timeoutId = window.setTimeout(poll, 5);
    }

    function scheduleNext() {
      if (loopActive || shouldPauseLoop()) return;
      loopActive = true;
      clock.getDelta();
      if (isSoftwareGl) {
        timeoutId = window.setTimeout(tick, 16);
      } else {
        rafId = requestAnimationFrame(tick);
      }
    }

    resumeLoopRef.current = scheduleNext;

    const handleVisibilityChange = () => {
      if (!document.hidden) {
        scheduleNext();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    let intersectionObserver: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      intersectionObserver = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (!entry) return;
          isInViewport = entry.isIntersecting;
          if (isInViewport) {
            scheduleNext();
          }
        },
        { threshold: 0.01 }
      );
      intersectionObserver.observe(container);
    }

    function tick() {
      if (shouldPauseLoop()) {
        loopActive = false;
        return;
      }
      const delta = Math.min(clock.getDelta(), 0.05);

      if (!prefersReducedMotion) {
        const kmh = speedRef.current ?? 32;
        const wheelAngularSpeed = Math.min(Math.max(kmh / 6.2, 2.8), 7.8);
        const spinSign = activeRigRef.current?.spinDir ?? 1;
        if (activeRigRef.current) {
          const { frontWheel, rearWheel, crankset, mixer } = activeRigRef.current;
          frontWheel.rotation.z -= spinSign * delta * wheelAngularSpeed;
          rearWheel.rotation.z -= spinSign * delta * wheelAngularSpeed;
          crankset.rotation.z -= spinSign * delta * wheelAngularSpeed * 0.45;
          mixer?.update(delta);
        }

        const linearFlow = Math.min(Math.max(kmh / 15, 1.3), 3.4);
        const facingWorldRight = (spinSign === 1) !== flippedRef.current;
        const dirSign = facingWorldRight ? -1 : 1;
        for (const s of streaks) {
          s.mesh.position.x += dirSign * delta * linearFlow * s.speedScale;
          if (dirSign < 0 && s.mesh.position.x < s.minX) {
            s.mesh.position.x = s.resetX;
          } else if (dirSign > 0 && s.mesh.position.x > s.resetX) {
            s.mesh.position.x = s.minX;
          }
        }
      }

      controls.update();
      try {
        renderer.render(scene, camera);
      } catch {
        loopActive = false;
        setWebglUnavailable(true);
        return;
      }

      if (shouldPauseLoop()) {
        loopActive = false;
        return;
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        rafId = requestAnimationFrame(tick);
      }
    }

    scheduleNext();

    return () => {
      disposed = true;
      loopActive = false;
      resumeLoopRef.current = null;
      cancelAnimationFrame(rafId);
      clearTimeout(timeoutId);
      if (activeSync) {
        try {
          const webgl = renderer.getContext() as WebGL2RenderingContext;
          webgl?.deleteSync(activeSync);
        } catch {
          // Ignore sync cleanup error
        }
        activeSync = null;
      }
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      intersectionObserver?.disconnect();
      resizeObserver.disconnect();
      accentObserver.disconnect();
      controls.removeEventListener('start', handleControlStart);
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      syncRigRef.current = null;
      if (activeRigRef.current) {
        bikeHost.remove(activeRigRef.current.root);
        activeRigRef.current.dispose();
        activeRigRef.current = null;
      }
      scene.remove(bikeHost);
      windGeo.dispose();
      roadDashGeo.dispose();
      windSlateMat.dispose();
      windAccentMat.dispose();
      roadDashMat.dispose();
      shadowGeo.dispose();
      shadowMat.dispose();
      shadowTex.dispose();
      envRT?.dispose();
      renderer.dispose();

      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div className="relative w-full overflow-hidden select-none pb-0 border-0 bg-transparent">
      {/* Large Centered Frameless 3D Bike Stage */}
      {webglUnavailable ? (
        <div className="relative w-full max-w-[780px] mx-auto h-[230px] sm:h-[300px] lg:h-[330px] flex items-center justify-center overflow-hidden border-0 bg-transparent">
          {isCustomActive && customBikeImageUrl ? (
            <img
              src={customBikeImageUrl}
              alt={customModelText?.trim() || 'Custom Road Bike'}
              className="max-w-full max-h-full w-auto h-full object-contain drop-shadow-[0_12px_20px_rgba(15,23,42,0.14)]"
            />
          ) : (
            <RoadBikeFallbackSvg />
          )}
        </div>
      ) : (
        <div className="relative w-full max-w-[780px] mx-auto h-[230px] sm:h-[300px] lg:h-[330px] overflow-hidden border-0 bg-transparent">
          <div ref={mountRef} className="w-full h-full overflow-hidden border-0 bg-transparent" />

          {contextLost && (
            <div className="absolute inset-0 flex items-center justify-center text-[11px] text-slate-500 dark:text-slate-400 pointer-events-none">
              {lang === 'zh' ? '3D 视图恢复中...' : 'Restoring 3D...'}
            </div>
          )}

          {!contextLost && isGlbActive && glbStatus === 'loading' && (
            <div className="absolute inset-0 flex items-center justify-center text-xs font-medium text-slate-500 dark:text-slate-400 pointer-events-none">
              {lang === 'zh' ? '3D 模型加载中...' : 'Loading 3D model...'}
            </div>
          )}

          {!contextLost && isGlbActive && glbStatus === 'error' && (
            <div className="absolute inset-0 flex items-center justify-center text-xs font-medium text-rose-500 pointer-events-none">
              {lang === 'zh' ? '模型加载失败，请更换 .glb 文件' : 'Failed to load .glb model'}
            </div>
          )}
        </div>
      )}

      {/* Subtle Drag Hint at Top-Right */}
      {!hasInteracted && !contextLost && !webglUnavailable && (
        <div className="pointer-events-none absolute top-1 right-1 text-[10px] sm:text-[11px] text-slate-400 dark:text-slate-500 whitespace-nowrap">
          {lang === 'zh' ? '拖动旋转' : 'Drag to rotate'}
        </div>
      )}

      {/* Bottom Row: Brand logo left-aligned, bike model right-aligned */}
      <div className="relative z-10 max-w-full">
        <RoadBikeInfoLabel lang={lang} logoSrc={customLogoUrl} modelText={customModelText} />
      </div>
    </div>
  );
}
