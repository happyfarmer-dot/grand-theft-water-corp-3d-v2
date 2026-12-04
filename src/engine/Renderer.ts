import * as THREE from 'three';
import type { EffectiveQuality, QualityTier, TelemetryStats } from '../types';

export class Renderer {
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly webgl: THREE.WebGLRenderer;
  public readonly sunLight: THREE.DirectionalLight;

  private qualitySetting: QualityTier = 'auto';
  private effectiveQuality: EffectiveQuality = 'high';
  private isMobileDevice: boolean;

  // Rolling FPS tracker for Auto-60fps adaptive quality
  private fpsSamples: number[] = [];
  private fpsSampleTimer = 0;
  private currentFps = 60;
  private lowFpsStreak = 0;

  private shadowTarget = new THREE.Object3D();

  constructor(canvas: HTMLCanvasElement) {
    this.isMobileDevice =
      navigator.maxTouchPoints > 0 || window.innerWidth <= 1024;
    this.effectiveQuality = this.isMobileDevice ? 'medium' : 'high';

    this.scene = new THREE.Scene();
    // Classic GTA Vice City / San Andreas Golden Afternoon atmospheric haze
    this.scene.fog = new THREE.FogExp2(0xe6c79c, 0.0036);

    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(58, w / h, 0.15, 340);

    this.webgl = new THREE.WebGLRenderer({
      canvas,
      antialias: !this.isMobileDevice,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.webgl.setSize(w, h, false);
    this.webgl.outputColorSpace = THREE.SRGBColorSpace;
    this.webgl.toneMapping = THREE.ACESFilmicToneMapping;
    this.webgl.toneMappingExposure = 1.08;
    this.webgl.shadowMap.enabled = true;
    this.webgl.shadowMap.type = THREE.PCFSoftShadowMap;

    // 1. Procedural Golden Afternoon Sky Dome + PMREM Environment Map for PBR reflections
    const skyDome = this.createGoldenSkyDome();
    this.scene.add(skyDome);
    this.bakeSkyEnvironment(skyDome);

    // 2. Warm Sky-to-Asphalt Hemisphere Light
    const hemiLight = new THREE.HemisphereLight(0x88d4ff, 0xc79259, 1.15);
    this.scene.add(hemiLight);

    // 3. Single High-Precision Golden Afternoon Sun (player-following shadow frustum)
    this.sunLight = new THREE.DirectionalLight(0xffedd2, 2.4);
    this.sunLight.position.set(55, 72, 42);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.035;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 190;
    const shadowHalf = 46;
    this.sunLight.shadow.camera.left = -shadowHalf;
    this.sunLight.shadow.camera.right = shadowHalf;
    this.sunLight.shadow.camera.top = shadowHalf;
    this.sunLight.shadow.camera.bottom = -shadowHalf;
    this.scene.add(this.sunLight);
    this.scene.add(this.shadowTarget);
    this.sunLight.target = this.shadowTarget;

    this.applyEffectiveQuality(this.effectiveQuality);

    window.addEventListener('resize', () => this.handleResize());
    window.addEventListener('orientationchange', () => {
      setTimeout(() => this.handleResize(), 120);
    });
  }

  private createGoldenSkyDome(): THREE.Mesh {
    const skyGeo = new THREE.SphereGeometry(280, 24, 16);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x1e78c8) },
        midColor: { value: new THREE.Color(0x6ec3e8) },
        horizonColor: { value: new THREE.Color(0xf7c57c) },
        sunDir: { value: new THREE.Vector3(55, 72, 42).normalize() },
        sunColor: { value: new THREE.Color(0xfff5d6) },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 topColor;
        uniform vec3 midColor;
        uniform vec3 horizonColor;
        uniform vec3 sunDir;
        uniform vec3 sunColor;
        varying vec3 vWorldDir;

        void main() {
          vec3 d = normalize(vWorldDir);
          float h = clamp(d.y, 0.0, 1.0);
          vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.24, h));
          col = mix(col, topColor, smoothstep(0.22, 0.82, h));

          // Golden sun disc & soft atmospheric scatter
          float sunDot = max(dot(d, sunDir), 0.0);
          col += sunColor * pow(sunDot, 12.0) * 0.28;
          col += sunColor * smoothstep(0.9965, 0.9992, sunDot) * 1.4;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const mesh = new THREE.Mesh(skyGeo, skyMat);
    mesh.renderOrder = -1;
    mesh.frustumCulled = false;
    return mesh;
  }

  private bakeSkyEnvironment(skyDome: THREE.Mesh): void {
    const pmrem = new THREE.PMREMGenerator(this.webgl);
    const envScene = new THREE.Scene();
    envScene.add(skyDome.clone());
    const envRT = pmrem.fromScene(envScene, 0.04);
    this.scene.environment = envRT.texture;
    pmrem.dispose();
  }

  public setQuality(tier: QualityTier): void {
    this.qualitySetting = tier;
    if (tier === 'auto') {
      this.applyEffectiveQuality(this.isMobileDevice ? 'medium' : 'high');
    } else {
      this.applyEffectiveQuality(tier);
    }
  }

  private applyEffectiveQuality(q: EffectiveQuality): void {
    this.effectiveQuality = q;
    const rawDpr = window.devicePixelRatio || 1;
    if (q === 'high') {
      this.webgl.setPixelRatio(Math.min(rawDpr, 2));
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(1024, 1024);
    } else if (q === 'medium') {
      this.webgl.setPixelRatio(Math.min(rawDpr, 1.5));
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(512, 512);
    } else {
      this.webgl.setPixelRatio(Math.min(rawDpr, 1.0));
      this.sunLight.castShadow = false;
    }
    if (this.sunLight.shadow.map) {
      this.sunLight.shadow.map.dispose();
      this.sunLight.shadow.map = null;
    }
    this.handleResize();
  }

  public handleResize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.webgl.setSize(w, h, false);
  }

  /**
   * Keep the directional shadow box centered around the player/vehicle (texel-snapped to eliminate shimmer).
   */
  public updateSunAnchor(focusPos: THREE.Vector3): void {
    const snap = 2.0;
    const sx = Math.round(focusPos.x / snap) * snap;
    const sz = Math.round(focusPos.z / snap) * snap;
    this.shadowTarget.position.set(sx, 0, sz);
    this.sunLight.position.set(sx + 55, 72, sz + 42);
  }

  public render(rawDt: number): TelemetryStats {
    this.webgl.render(this.scene, this.camera);

    // Track rolling FPS & apply Auto-60fps safety stepdown
    if (rawDt > 0.0001) {
      this.fpsSamples.push(1 / rawDt);
      this.fpsSampleTimer += rawDt;
      if (this.fpsSampleTimer >= 1.0) {
        const avg =
          this.fpsSamples.reduce((a, b) => a + b, 0) / this.fpsSamples.length;
        this.currentFps = Math.round(avg);
        this.fpsSamples.length = 0;
        this.fpsSampleTimer = 0;

        if (this.qualitySetting === 'auto') {
          if (avg < 44) {
            this.lowFpsStreak++;
            if (this.lowFpsStreak >= 3) {
              this.lowFpsStreak = 0;
              if (this.effectiveQuality === 'high') {
                this.applyEffectiveQuality('medium');
              } else if (this.effectiveQuality === 'medium') {
                this.applyEffectiveQuality('low');
              }
            }
          } else {
            this.lowFpsStreak = 0;
          }
        }
      }
    }

    return {
      fps: this.currentFps,
      drawCalls: this.webgl.info.render.calls,
      triangles: this.webgl.info.render.triangles,
      effectiveQuality: this.effectiveQuality,
    };
  }
}
