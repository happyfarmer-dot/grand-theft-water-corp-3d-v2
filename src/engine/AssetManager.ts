import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

export interface LoadedAsset {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
}

export const ASSET_MANIFEST: Record<string, string> = {
  // Rigged Animated Characters (CC0 Kenney Mini Characters - 32 skeletal clips)
  'char_player': './assets/models/characters/character-male-a.glb',
  'char_npc_1': './assets/models/characters/character-male-b.glb',
  'char_npc_2': './assets/models/characters/character-female-a.glb',

  // Drivable & Traffic Vehicles (CC0 Kenney Car Kit)
  'car_taxi': './assets/models/cars/taxi.glb',
  'car_police': './assets/models/cars/police.glb',
  'car_firetruck': './assets/models/cars/firetruck.glb',
  'car_pickup': './assets/models/cars/delivery-flat.glb',
  'car_forklift': './assets/models/cars/tractor-shovel.glb',
  'car_sports': './assets/models/cars/sedan-sports.glb',
  'car_sedan': './assets/models/cars/sedan.glb',
  'car_suv': './assets/models/cars/suv.glb',
  'prop_cone': './assets/models/cars/cone.glb',
  'prop_box': './assets/models/cars/box.glb',

  // Commercial City Buildings (CC0 Kenney City Kit Commercial)
  'bldg_sky_a': './assets/models/city-commercial/building-skyscraper-a.glb',
  'bldg_sky_b': './assets/models/city-commercial/building-skyscraper-b.glb',
  'bldg_sky_c': './assets/models/city-commercial/building-skyscraper-c.glb',
  'bldg_a': './assets/models/city-commercial/building-a.glb',
  'bldg_c': './assets/models/city-commercial/building-c.glb',
  'bldg_f': './assets/models/city-commercial/building-f.glb',
  'bldg_h': './assets/models/city-commercial/building-h.glb',
  'bldg_l': './assets/models/city-commercial/building-l.glb',

  // Industrial Yard & Water Corp Infrastructure
  'ind_tank_large': './assets/models/city-industrial/detail-tank-large.glb',
  'ind_tank': './assets/models/city-industrial/detail-tank.glb',
  'ind_container_a': './assets/models/city-industrial/shipping-container-a.glb',
  'ind_container_b': './assets/models/city-industrial/shipping-container-b.glb',
  'ind_bldg_a': './assets/models/city-industrial/building-a.glb',

  // Street Props & Foliage
  'street_lamp_double': './assets/models/city-roads/light-curved-double.glb',
  'street_lamp': './assets/models/city-roads/light-curved.glb',
  'street_barrier': './assets/models/city-roads/construction-barrier.glb',
  'street_dumpster': './assets/models/city-roads/dumpster.glb',
  'palm_straight': './assets/models/palms/palm-detailed-straight.glb',
  'palm_bend': './assets/models/palms/palm-detailed-bend.glb',

  // Indoor Office Furniture
  'furn_desk': './assets/models/furniture/desk.glb',
  'furn_chair': './assets/models/furniture/chairDesk.glb',
  'furn_screen': './assets/models/furniture/computerScreen.glb',
  'furn_box': './assets/models/furniture/cardboardBoxClosed.glb',

  // Weapons
  'weapon_smg': './assets/models/blasters/blaster-e.glb',
};

export class AssetManager {
  private gltfLoader: GLTFLoader;
  private dracoLoader: DRACOLoader;
  private cache = new Map<string, LoadedAsset>();

  constructor() {
    this.dracoLoader = new DRACOLoader();
    this.dracoLoader.setDecoderPath('./draco/');
    this.dracoLoader.preload();

    this.gltfLoader = new GLTFLoader();
    this.gltfLoader.setDRACOLoader(this.dracoLoader);
  }

  public async loadAll(
    onProgress?: (ratio: number, statusText: string) => void
  ): Promise<void> {
    const entries = Object.entries(ASSET_MANIFEST);
    let loaded = 0;
    const total = entries.length;

    // Load in concurrent chunks of 6 to avoid saturating mobile sockets
    const concurrency = 6;
    let index = 0;

    const worker = async (): Promise<void> => {
      while (index < entries.length) {
        const current = entries[index++];
        const [key, url] = current;
        try {
          const gltf = await this.loadSingle(url);
          this.prepareMaterials(gltf.scene);
          this.cache.set(key, {
            scene: gltf.scene,
            animations: gltf.animations ?? [],
          });
        } catch (err) {
          console.warn(`[AssetManager] Failed to load ${key} (${url}):`, err);
        }
        loaded++;
        onProgress?.(
          loaded / total,
          `正在載入 CC0 3D 模型 (${loaded}/${total})...`
        );
      }
    };

    const workers = Array.from({ length: concurrency }, () => worker());
    await Promise.all(workers);
  }

  private loadSingle(url: string): Promise<GLTF> {
    return new Promise((resolve, reject) => {
      this.gltfLoader.load(url, resolve, undefined, reject);
    });
  }

  private prepareMaterials(root: THREE.Object3D): void {
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const mats = Array.isArray(mesh.material)
          ? mesh.material
          : [mesh.material];
        for (const mat of mats) {
          if (mat instanceof THREE.MeshStandardMaterial) {
            if (mat.map) {
              mat.map.colorSpace = THREE.SRGBColorSpace;
              mat.map.anisotropy = 4;
            }
            mat.roughness = Math.min(0.85, Math.max(0.28, mat.roughness || 0.55));
            mat.envMapIntensity = 0.9;
          }
        }
      }
    });
  }

  public has(key: string): boolean {
    return this.cache.has(key);
  }

  /**
   * Clone a static (non-skinned) GLB scene cleanly.
   */
  public cloneStatic(key: string): THREE.Group {
    const entry = this.cache.get(key);
    if (!entry) {
      const fallback = new THREE.Group();
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(1, 1, 1),
        new THREE.MeshStandardMaterial({ color: 0xff00ff })
      );
      fallback.add(box);
      return fallback;
    }
    return entry.scene.clone(true);
  }

  /**
   * Clone a skinned skeletal character with independent bone hierarchy and animation clips.
   */
  public cloneSkinned(key: string): LoadedAsset {
    const entry = this.cache.get(key);
    if (!entry) {
      return { scene: new THREE.Group(), animations: [] };
    }
    const cloned = SkeletonUtils.clone(entry.scene) as THREE.Group;
    return {
      scene: cloned,
      animations: entry.animations,
    };
  }

  private liveryTextureCache = new Map<number, THREE.CanvasTexture>();

  /**
   * Clone a static vehicle and optionally remap red livery pixels in its colormap texture
   * into crisp Taiwan Water Corp blue/cyan without darkening whites, chrome, or tires.
   */
  public cloneVehicle(key: string, tintHex?: number): THREE.Group {
    const group = this.cloneStatic(key);
    if (tintHex !== undefined) {
      group.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          if (mesh.material instanceof THREE.MeshStandardMaterial) {
            const clonedMat = mesh.material.clone();
            if (clonedMat.map && clonedMat.map.image) {
              let remapped = this.liveryTextureCache.get(tintHex);
              if (!remapped) {
                remapped = this.createRemappedLiveryTexture(clonedMat.map, tintHex);
                this.liveryTextureCache.set(tintHex, remapped);
              }
              clonedMat.map = remapped;
              clonedMat.color.setHex(0xffffff);
            } else {
              clonedMat.color.lerp(new THREE.Color(tintHex), 0.7);
            }
            clonedMat.roughness = 0.32;
            clonedMat.metalness = 0.22;
            mesh.material = clonedMat;
          }
        }
      });
    }
    return group;
  }

  private createRemappedLiveryTexture(
    baseTex: THREE.Texture,
    targetHex: number
  ): THREE.CanvasTexture {
    const img = baseTex.image as HTMLImageElement | HTMLCanvasElement;
    const w = img.width || 256;
    const h = img.height || 256;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, 0, 0, w, h);

    const target = new THREE.Color(targetHex);
    const tr = target.r;
    const tg = target.g;
    const tb = target.b;

    const imgData = ctx.getImageData(0, 0, w, h);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      // Remap vivid red/orange/green body paint swatches to Taiwan Water Corp bright blue/cyan
      const isRedBody = r > 115 && r > g * 1.38 && r > b * 1.38;
      const isOrangeBody = r > 140 && g > 70 && b < 70 && r > b * 2.0;
      if (isRedBody || isOrangeBody) {
        const lum = (0.3 * r + 0.59 * g + 0.11 * b) / 255;
        const boost = Math.min(1.35, 0.55 + lum * 1.15);
        d[i] = Math.min(255, Math.round(tr * 255 * boost));
        d[i + 1] = Math.min(255, Math.round(tg * 255 * boost));
        d[i + 2] = Math.min(255, Math.round(tb * 255 * boost));
      }
    }
    ctx.putImageData(imgData, 0, 0);

    const out = new THREE.CanvasTexture(canvas);
    out.colorSpace = THREE.SRGBColorSpace;
    out.flipY = baseTex.flipY;
    out.anisotropy = 4;
    out.needsUpdate = true;
    return out;
  }

  public dispose(): void {
    this.dracoLoader.dispose();
  }
}
