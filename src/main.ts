import * as THREE from 'three';
import './styles/main.css';
import { AssetManager } from './engine/AssetManager';
import { PhysicsWorld } from './engine/PhysicsWorld';
import { Renderer } from './engine/Renderer';
import { CameraRig } from './engine/CameraRig';
import { InputManager } from './input/InputManager';
import { AudioEngine } from './audio/AudioEngine';
import { WorldBuilder } from './world/WorldBuilder';
import { PlayerController } from './entities/PlayerController';
import { VehicleSystem } from './entities/VehicleSystem';
import { LoadingScreen } from './ui/LoadingScreen';
import { HudController } from './ui/HudController';
import type { GameSettings, TelemetryStats } from './types';

class GrandTheftWaterCorpV2 {
  private loadingScreen = new LoadingScreen();
  private renderer!: Renderer;
  private physics!: PhysicsWorld;
  private assets!: AssetManager;
  private world!: WorldBuilder;
  private player!: PlayerController;
  private vehicles!: VehicleSystem;
  private cameraRig = new CameraRig();
  private input!: InputManager;
  private audio = new AudioEngine();
  private hud!: HudController;

  private settings: GameSettings = {
    quality: 'auto',
    steerMode: 'buttons',
    cameraSensitivity: 1.0,
    forceTouchUI: navigator.maxTouchPoints > 0 || window.innerWidth <= 1024,
    muted: false,
    showTelemetry: true,
  };

  private cash = 0;
  private lastTime = 0;
  private elapsed = 0;
  private airtimeSec = 0;
  private repairCooldown = 0;
  private lastStats: TelemetryStats = {
    fps: 60,
    drawCalls: 0,
    triangles: 0,
    effectiveQuality: 'high',
  };

  private readonly _camFwd = new THREE.Vector3();
  private readonly _camRight = new THREE.Vector3();
  private readonly _vehFwd = new THREE.Vector3();
  private readonly _focusPos = new THREE.Vector3();

  public async boot(): Promise<void> {
    const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;

    this.loadingScreen.setProgress(0.06, '正在初始化黃金午後 PBR 渲染引擎');
    this.renderer = new Renderer(canvas);

    this.loadingScreen.setProgress(0.14, '正在載入 Rapier3D WASM 物理引擎');
    this.physics = new PhysicsWorld();
    await this.physics.init();

    this.assets = new AssetManager();
    await this.assets.loadAll((ratio, msg) => {
      this.loadingScreen.setProgress(0.18 + ratio * 0.72, msg);
    });

    this.loadingScreen.setProgress(0.92, '正在建置 260m 罪惡營業處與市區街道');
    this.world = new WorldBuilder(this.renderer.scene, this.physics, this.assets);

    this.player = new PlayerController(
      this.renderer.scene,
      this.physics,
      this.assets,
      this.audio
    );

    this.vehicles = new VehicleSystem(
      this.renderer.scene,
      this.physics,
      this.assets,
      this.audio,
      {
        onCrash: (intensity) => {
          this.cameraRig.addShake(intensity * 0.7);
          if (navigator.vibrate) navigator.vibrate(Math.round(intensity * 65));
        },
        onVehicleExploded: () => {
          this.cameraRig.addShake(1.0);
          if (navigator.vibrate) navigator.vibrate([80, 40, 140]);
        },
        onToast: (text) => this.hud?.showToast(text),
      }
    );

    this.input = new InputManager(canvas, {
      onCycleCamera: () => this.cycleCamera(),
      onToggleSettings: () => this.hud.toggleSettings(),
      onFirstGesture: () => this.audio.unlock(),
    });

    this.hud = new HudController(this.settings, {
      onSettingsChanged: (next) => this.applySettings(next),
      onCycleCamera: () => this.cycleCamera(),
      onRepairAndReset: () => {
        this.vehicles.resetAllVehicles();
        this.world.resetGlassDoors();
        if (this.player.isDriving) {
          this.exitCurrentVehicle();
        }
        this.player.teleport(0, 1.1, 20);
        this.hud.showToast('🔧 所有載具與營業處玻璃門已全數重置翻新！');
      },
      onToggleAudio: () => {
        this.audio.unlock();
        this.settings.muted = !this.settings.muted;
        this.audio.setMuted(this.settings.muted);
        this.hud.setMutedIcon(this.settings.muted);
      },
      onToggleFullscreen: () => {
        if (!document.fullscreenElement) {
          document.documentElement.requestFullscreen?.().catch(() => {});
        } else {
          document.exitFullscreen?.().catch(() => {});
        }
      },
    });

    this.applySettings(this.settings);
    this.hud.setCameraLabel(this.cameraRig.getCurrentPresetLabel());
    this.hud.setCash(this.cash);

    // Expose safe read-only telemetry & QA helpers on window
    (window as unknown as Record<string, unknown>).__GTWC_V2__ = {
      getStats: () => this.lastStats,
      getState: () => {
        const v = this.vehicles.currentVehicle;
        const vt = v ? v.body.translation() : null;
        return {
          isDriving: Boolean(v),
          vehicleName: v?.spec.name ?? null,
          speedKmh: v?.speedKmh ?? 0,
          vehiclePos: vt ? [vt.x, vt.y, vt.z] : null,
          playerPos: this.player.position.toArray(),
          cash: this.cash,
          cameraYaw: this.cameraRig.yaw,
          glassRemaining: this.world.glassPanes.filter((g) => !g.broken).length,
        };
      },
      enterVehicleByIndex: (idx = 0) => {
        const v = this.vehicles.vehicles[idx];
        if (!v) return false;
        this.vehicles.currentVehicle = v;
        this.player.enterVehicle();
        this.input.setDrivingMode(true);
        return true;
      },
      setQuality: (q: GameSettings['quality']) => {
        this.applySettings({ ...this.settings, quality: q });
      },
      setForceTouch: (v: boolean) => {
        this.applySettings({ ...this.settings, forceTouchUI: v });
      },
    };

    // Start rendering the live 3D world behind the Loading Screen right away!
    this.lastTime = performance.now();
    requestAnimationFrame((t) => this.loop(t));

    // Wait for player tap/Enter to dismiss GTA Loading Screen & unlock audio
    await this.loadingScreen.waitForUserStart();
    this.audio.unlock();
    this.hud.showToast('💧 歡迎來到罪惡營業處 v2.0！靠近載具按 F／🚗 即可搶車飆車');
  }

  private applySettings(next: GameSettings): void {
    this.settings = { ...next };
    this.renderer.setQuality(this.settings.quality);
    this.input.setSteerMode(this.settings.steerMode);
    this.input.setSensitivity(this.settings.cameraSensitivity);
    this.input.setTouchVisible(this.settings.forceTouchUI);
    this.audio.setMuted(this.settings.muted);
  }

  private cycleCamera(): void {
    const label = this.cameraRig.cyclePreset();
    this.hud.setCameraLabel(label);
    this.hud.showToast(`📷 視角切換：${label}`);
  }

  private addCash(amount: number, reason: string): void {
    this.cash += amount;
    this.hud.setCash(this.cash);
    this.hud.showToast(`${reason}  +$${amount.toLocaleString('en-US')}`);
  }

  private tryEnterOrExitVehicle(): void {
    if (this.vehicles.currentVehicle) {
      this.exitCurrentVehicle();
      return;
    }

    const nearest = this.vehicles.findNearestVehicle(this.player.position, 4.8);
    if (!nearest) return;

    this.vehicles.currentVehicle = nearest;
    this.player.enterVehicle();
    this.input.setDrivingMode(true);
    this.audio.playCarDoor(true);
    this.audio.sirenActive = nearest.sirenOn;
    this.hud.showToast(`🚗 搶奪駕駛：${nearest.spec.name}`);
  }

  private exitCurrentVehicle(): void {
    const v = this.vehicles.currentVehicle;
    if (!v) return;
    const exitPos = this.vehicles.getExitPosition(v);
    this.vehicles.getVehicleForward(v, this._vehFwd);
    const yaw = Math.atan2(this._vehFwd.x, this._vehFwd.z);

    this.vehicles.currentVehicle = null;
    this.audio.sirenActive = false;
    this.player.exitVehicle(exitPos, yaw);
    this.input.setDrivingMode(false);
    this.audio.playCarDoor(false);
    this.hud.showToast(`🚪 已下車：${v.spec.name}`);
  }

  private loop(now: number): void {
    requestAnimationFrame((t) => this.loop(t));

    const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.elapsed += rawDt;
    if (this.repairCooldown > 0) this.repairCooldown -= rawDt;

    const input = this.input.poll();

    // 1. Enter / Exit Vehicle interaction
    if (input.interactPressed) {
      this.tryEnterOrExitVehicle();
    }

    // 2. Fixed-60Hz Rapier3D Physics Step
    this.cameraRig.getForwardXZ(this._camFwd);
    this.cameraRig.getRightXZ(this._camRight);

    this.physics.step(rawDt, (fixedDt) => {
      this.vehicles.stepPhysics(fixedDt, input);
      if (!this.vehicles.currentVehicle) {
        this.player.update(
          fixedDt,
          input,
          this._camFwd,
          this._camRight,
          (origin, dir) => {
            // Melee wrench can smash glass doors!
            const strikePos = origin.clone().addScaledVector(dir, 1.8);
            const broken = this.world.checkGlassImpact(strikePos, 2.3, dir);
            if (broken > 0) {
              this.audio.playGlassShatter();
              this.cameraRig.addShake(0.35);
              this.addCash(broken * 8500, '🔧 管鉗砸碎營業處落地玻璃門！');
            }
          }
        );
      }
    });

    // 3. Sync Visuals & World Interactions
    this.vehicles.syncVisuals(rawDt, input);
    this.world.update(rawDt, this.elapsed);

    const activeVeh = this.vehicles.currentVehicle;
    let activeYaw = this.player.yaw;

    if (activeVeh) {
      const vt = activeVeh.body.translation();
      this._focusPos.set(vt.x, vt.y, vt.z);
      this.vehicles.getVehicleForward(activeVeh, this._vehFwd);
      activeYaw = Math.atan2(this._vehFwd.x, this._vehFwd.z);

      // Smash glass doors when ramming through at speed!
      if (Math.abs(activeVeh.speedKmh) > 12) {
        const broken = this.world.checkGlassImpact(this._focusPos, 3.3, this._vehFwd);
        if (broken > 0) {
          this.audio.playGlassShatter();
          this.cameraRig.addShake(0.55);
          this.addCash(broken * 8500, '💥 飛車撞爆一樓落地玻璃門！');
        }
      }

      // Pay'n'Spray Drive-Through Instant Repair!
      const distRepair = Math.hypot(
        vt.x - this.world.repairZone.x,
        vt.z - this.world.repairZone.z
      );
      if (distRepair < 4.5 && this.repairCooldown <= 0 && activeVeh.hp < 100) {
        this.repairCooldown = 4.0;
        this.vehicles.repairVehicle(activeVeh);
        this.audio.playCarDoor(true);
        this.hud.showToast(`🔧 阿明噴漆廠：${activeVeh.spec.name} 已滿血翻新！`);
      }

      // GTA Stunt Ramp Airtime Detector!
      let wheelsGrounded = 0;
      for (let i = 0; i < 4; i++) {
        if (activeVeh.controller.wheelIsInContact(i)) wheelsGrounded++;
      }
      if (wheelsGrounded === 0 && vt.y > 2.1) {
        this.airtimeSec += rawDt;
      } else {
        if (this.airtimeSec >= 0.72) {
          const bonus = Math.round(this.airtimeSec * 8000);
          this.addCash(
            bonus,
            `🚀 特技飛車落地！滯空 ${this.airtimeSec.toFixed(1)} 秒`
          );
          this.cameraRig.addShake(0.4);
        }
        this.airtimeSec = 0;
      }

      // Auto-eject if destroyed
      if (activeVeh.destroyed) {
        this.exitCurrentVehicle();
      }
    } else {
      this._focusPos.copy(this.player.position);
      this.airtimeSec = 0;
    }

    // 4. Context Prompts (Nearby Vehicle / Elevator Preview)
    if (!activeVeh) {
      const nearCar = this.vehicles.findNearestVehicle(this.player.position, 4.8);
      this.input.setNearVehicle(Boolean(nearCar), nearCar?.spec.name);
      if (nearCar) {
        this.hud.setPrompt(`按 [F] 或點擊 🚗 搶奪駕駛：${nearCar.spec.name}`);
      } else if (
        Math.hypot(
          this.player.position.x - this.world.elevatorZone.x,
          this.player.position.z - this.world.elevatorZone.z
        ) < 3.0
      ) {
        this.hud.setPrompt('🛗 營業處電梯（2F 科長室＆頂樓停機坪將於 M2 開放）');
      } else {
        this.hud.setPrompt(null);
      }
    } else {
      this.input.setNearVehicle(false);
      this.hud.setPrompt(null);
    }

    // 5. Update 360° GTA Spring-Arm Camera & Shadow Anchor
    this.cameraRig.update(rawDt, this.renderer.camera, this.physics, this._focusPos, {
      camDeltaX: input.camDeltaX,
      camDeltaY: input.camDeltaY,
      isDriving: Boolean(activeVeh),
      isAiming: input.aimHeld,
      vehicleForward: activeVeh ? this._vehFwd : undefined,
      vehicleSpeedKmh: activeVeh?.speedKmh ?? 0,
    });
    this.renderer.updateSunAnchor(this._focusPos);

    // 6. Continuous Web Audio Engine RPM & Drift Screech
    this.audio.updateContinuous(
      rawDt,
      Boolean(activeVeh),
      activeVeh?.speedKmh ?? 0,
      input.gas,
      this.vehicles.currentDriftIntensity
    );

    // 7. Render & Update HUD / Rotating Radar / Telemetry
    this.lastStats = this.renderer.render(rawDt);

    this.hud.updateDrivingHud(
      Boolean(activeVeh),
      activeVeh?.spec.name,
      activeVeh?.speedKmh ?? 0,
      activeVeh ? (activeVeh.hp / activeVeh.maxHp) * 100 : 100,
      Boolean(activeVeh?.sirenOn)
    );
    this.hud.updateTelemetry(this.lastStats);
    this.hud.drawRadar(
      this._focusPos.x,
      this._focusPos.z,
      activeYaw,
      this.cameraRig.yaw,
      this.vehicles.getRadarBlips(),
      this.world.repairZone.x,
      this.world.repairZone.z,
      this.world.elevatorZone.x,
      this.world.elevatorZone.z
    );
  }
}

window.addEventListener('DOMContentLoaded', () => {
  const app = new GrandTheftWaterCorpV2();
  app.boot().catch((err) => {
    console.error('[GTWC v2.0 Boot Error]', err);
    const status = document.getElementById('loading-status');
    if (status) status.textContent = `載入失敗：${String(err)}`;
  });
});
