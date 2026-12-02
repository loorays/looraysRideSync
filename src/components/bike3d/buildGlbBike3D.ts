import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type { RoadBikeRig } from '@/src/components/bike3d/buildRoadBike';
import { loadGlbBuffer } from '@/src/database/glbStore';
import type { BikeHeroStyle } from '@/src/types/ride';

export interface GlbBike3DOptions {
  style: BikeHeroStyle;
  yawDeg?: number;
  flipped?: boolean;
  onStatus?: (state: 'ready' | 'error') => void;
}

const TEXTURE_KEYS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'aoMap',
  'emissiveMap',
  'alphaMap',
  'bumpMap',
  'specularMap',
  'clearcoatMap',
  'clearcoatNormalMap',
  'clearcoatRoughnessMap',
] as const;

function collectMaterialTextures(mat: THREE.Material, out: Set<THREE.Texture>): void {
  const rec = mat as unknown as Record<string, unknown>;
  for (const key of TEXTURE_KEYS) {
    const tex = rec[key];
    if (tex instanceof THREE.Texture) {
      out.add(tex);
    }
  }
}

export function buildGlbBike3D(
  glbId: string,
  options: GlbBike3DOptions
): RoadBikeRig {
  const root = new THREE.Group();
  const bikeStagePivot = new THREE.Group();
  bikeStagePivot.position.set(0.008, 0, 0);
  root.add(bikeStagePivot);

  const frontWheel = new THREE.Group();
  const rearWheel = new THREE.Group();
  const crankset = new THREE.Group();
  bikeStagePivot.add(frontWheel, rearWheel, crankset);

  let disposed = false;
  let dracoLoader: DRACOLoader | null = null;
  let mixer: THREE.AnimationMixer | undefined;

  const rig: RoadBikeRig = {
    root,
    frontWheel,
    rearWheel,
    crankset,
    spinDir: 1,
    dispose: () => {
      disposed = true;
    },
  };

  const cleanup = () => {
    disposed = true;
    if (mixer) {
      mixer.stopAllAction();
      mixer = undefined;
      rig.mixer = undefined;
    }
    if (dracoLoader) {
      dracoLoader.dispose();
      dracoLoader = null;
    }
    const geos = new Set<THREE.BufferGeometry>();
    const mats = new Set<THREE.Material>();
    const texs = new Set<THREE.Texture>();
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        if (m.geometry) geos.add(m.geometry);
        if (Array.isArray(m.material)) {
          m.material.forEach((mat) => {
            mats.add(mat);
            collectMaterialTextures(mat, texs);
          });
        } else if (m.material) {
          mats.add(m.material);
          collectMaterialTextures(m.material, texs);
        }
      }
    });
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
    texs.forEach((t) => t.dispose());
  };
  rig.dispose = cleanup;

  void (async () => {
    try {
      const buffer = await loadGlbBuffer(glbId);
      if (disposed) return;
      if (!buffer) {
        options.onStatus?.('error');
        return;
      }

      const loader = new GLTFLoader();
      dracoLoader = new DRACOLoader();
      dracoLoader.setDecoderPath('/draco/');
      loader.setDRACOLoader(dracoLoader);
      loader.setMeshoptDecoder(MeshoptDecoder);

      const gltf = await new Promise<import('three/addons/loaders/GLTFLoader.js').GLTF>(
        (resolve, reject) => {
          loader.parse(buffer, '', resolve, reject);
        }
      );
      if (disposed) {
        // Dispose freshly parsed resources if rig was unmounted before parse finished
        gltf.scene.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const m = obj as THREE.Mesh;
            m.geometry?.dispose();
            const mats = Array.isArray(m.material) ? m.material : [m.material];
            for (const mat of mats) {
              if (!mat) continue;
              const texs = new Set<THREE.Texture>();
              collectMaterialTextures(mat, texs);
              texs.forEach((t) => t.dispose());
              mat.dispose();
            }
          }
        });
        dracoLoader?.dispose();
        dracoLoader = null;
        return;
      }

      const model = gltf.scene;

      // Apply crisp PBR calibration & clean texture filtering without white IBL haze
      model.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const mesh = child as THREE.Mesh;
          mesh.castShadow = true;
          // Avoid blurry self-shadow smudging on dense AI/scanned GLB triangles
          mesh.receiveShadow = false;

          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const mat of mats) {
            if (!mat) continue;
            const texs = new Set<THREE.Texture>();
            collectMaterialTextures(mat, texs);
            texs.forEach((tex) => {
              tex.anisotropy = 16;
              tex.magFilter = THREE.LinearFilter;
              if (tex.generateMipmaps) {
                tex.minFilter = THREE.LinearMipmapLinearFilter;
              }
              tex.needsUpdate = true;
            });

            if (
              mat instanceof THREE.MeshStandardMaterial ||
              mat instanceof THREE.MeshPhysicalMaterial
            ) {
              const isMetallic = (mat.metalness ?? 0) >= 0.35;

              // Strip accidental grayscale ambient emissive washout baked by some 3D generators
              if (!mat.emissiveMap && mat.emissive) {
                const { r, g, b } = mat.emissive;
                const maxE = Math.max(r, g, b);
                const minE = Math.min(r, g, b);
                if (maxE > 0.01 && maxE - minE < 0.08) {
                  mat.emissive.setRGB(0, 0, 0);
                  mat.emissiveIntensity = 0;
                }
              }

              if (mat instanceof THREE.MeshPhysicalMaterial && !mat.sheenColorMap && mat.sheen > 0) {
                mat.sheen = Math.min(mat.sheen, 0.08);
              }

              // Keep non-metallic/baked surfaces free from white RoomEnvironment washout
              if (options.style === 'studio') {
                mat.envMapIntensity = isMetallic ? 0.75 : 0.24;
                mat.roughness = Math.max(0.14, mat.roughness - 0.1);
              } else if (options.style === 'original') {
                mat.envMapIntensity = isMetallic ? 0.45 : 0.14;
                mat.roughness = Math.max(0.68, mat.roughness);
              } else {
                mat.envMapIntensity = isMetallic ? 0.65 : 0.18;
              }
              mat.needsUpdate = true;
            }
          }
        }
      });

      // Measure raw bounds and auto-orient longest horizontal axis along +X (side profile)
      model.updateMatrixWorld(true);
      const rawBox = new THREE.Box3().setFromObject(model);
      const rawSize = new THREE.Vector3();
      rawBox.getSize(rawSize);

      const alignGroup = new THREE.Group();
      if (rawSize.z > rawSize.x * 1.15) {
        alignGroup.rotation.y = Math.PI / 2;
      }
      alignGroup.add(model);
      alignGroup.updateMatrixWorld(true);

      const alignedBox = new THREE.Box3().setFromObject(alignGroup);
      const alignedSize = new THREE.Vector3();
      const alignedCenter = new THREE.Vector3();
      alignedBox.getSize(alignedSize);
      alignedBox.getCenter(alignedCenter);

      // Fit uniformly within the 1.66m x 0.96m hero stage
      const fitScale = Math.min(
        1.66 / Math.max(alignedSize.x, 0.01),
        0.96 / Math.max(alignedSize.y, 0.01)
      );
      alignGroup.scale.setScalar(fitScale);
      alignGroup.position.set(
        -alignedCenter.x * fitScale,
        -alignedBox.min.y * fitScale,
        -alignedCenter.z * fitScale
      );

      // Apply user yaw (90° increments) + horizontal flip around bike center on ground
      const userYawRad = THREE.MathUtils.degToRad(
        (options.yawDeg ?? 0) + (options.flipped ? 180 : 0)
      );
      bikeStagePivot.rotation.y = userYawRad;
      bikeStagePivot.add(alignGroup);

      // Play embedded GLB animations if model ships with keyframed wheels/cranks
      if (gltf.animations && gltf.animations.length > 0) {
        mixer = new THREE.AnimationMixer(model);
        gltf.animations.forEach((clip) => {
          mixer?.clipAction(clip).play();
        });
        rig.mixer = mixer;
      }

      dracoLoader?.dispose();
      dracoLoader = null;
      options.onStatus?.('ready');
    } catch (err) {
      console.error('Failed to parse GLB 3D bike:', err);
      dracoLoader?.dispose();
      dracoLoader = null;
      if (!disposed) {
        options.onStatus?.('error');
      }
    }
  })();

  return rig;
}
