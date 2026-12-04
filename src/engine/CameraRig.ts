import * as THREE from 'three';
import type { PhysicsWorld } from './PhysicsWorld';

export interface CameraPreset {
  label: string;
  walkDist: number;
  walkHeight: number;
  driveDist: number;
  driveHeight: number;
}

const CAMERA_PRESETS: CameraPreset[] = [
  { label: '近距', walkDist: 4.8, walkHeight: 2.05, driveDist: 7.4, driveHeight: 2.8 },
  { label: '標準', walkDist: 6.6, walkHeight: 2.55, driveDist: 9.6, driveHeight: 3.5 },
  { label: '遠距', walkDist: 9.2, walkHeight: 3.4, driveDist: 12.8, driveHeight: 4.6 },
];

export class CameraRig {
  public yaw = 0; // Start behind player facing North (-Z) toward Taiwan Water Corp HQ & vehicles
  public pitch = 0.22;  // Radians above horizontal
  public presetIndex = 1;

  private currentDist = 6.6;
  private currentFov = 58;
  private manualLookCooldown = 0;
  private shakeIntensity = 0;
  private smoothPivot = new THREE.Vector3();
  private initialized = false;

  // Reusable scratch vectors (zero per-frame allocations)
  private readonly _fwd = new THREE.Vector3();
  private readonly _right = new THREE.Vector3();
  private readonly _idealPos = new THREE.Vector3();
  private readonly _rayDir = new THREE.Vector3();
  private readonly _lookTarget = new THREE.Vector3();

  public getCurrentPresetLabel(): string {
    return CAMERA_PRESETS[this.presetIndex].label;
  }

  public cyclePreset(): string {
    this.presetIndex = (this.presetIndex + 1) % CAMERA_PRESETS.length;
    return this.getCurrentPresetLabel();
  }

  public addShake(amount: number): void {
    this.shakeIntensity = Math.min(1.0, this.shakeIntensity + amount);
  }

  public getForwardXZ(out: THREE.Vector3): THREE.Vector3 {
    return out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)).normalize();
  }

  public getRightXZ(out: THREE.Vector3): THREE.Vector3 {
    return out.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)).normalize();
  }

  public update(
    dt: number,
    camera: THREE.PerspectiveCamera,
    physics: PhysicsWorld,
    targetPos: THREE.Vector3,
    options: {
      camDeltaX: number;
      camDeltaY: number;
      isDriving: boolean;
      isAiming: boolean;
      vehicleForward?: THREE.Vector3;
      vehicleSpeedKmh?: number;
    }
  ): void {
    const preset = CAMERA_PRESETS[this.presetIndex];

    // 1. Apply manual look deltas
    if (Math.abs(options.camDeltaX) > 0.0001 || Math.abs(options.camDeltaY) > 0.0001) {
      this.yaw -= options.camDeltaX;
      this.pitch += options.camDeltaY;
      this.manualLookCooldown = 1.45;
    } else if (this.manualLookCooldown > 0) {
      this.manualLookCooldown = Math.max(0, this.manualLookCooldown - dt);
    }

    // Clamp pitch cleanly so camera never flips over head or dives underground
    const minPitch = options.isDriving ? 0.06 : -0.18;
    const maxPitch = options.isDriving ? 0.72 : 0.92;
    this.pitch = THREE.MathUtils.clamp(this.pitch, minPitch, maxPitch);

    // 2. GTA Auto-Center behind vehicle heading when driving & not actively orbiting
    if (
      options.isDriving &&
      options.vehicleForward &&
      this.manualLookCooldown <= 0
    ) {
      const spd = options.vehicleSpeedKmh ?? 0;
      if (Math.abs(spd) > 4.5) {
        // If reversing quickly, gently swing to look behind; otherwise align behind tail
        const dirSign = spd >= -2 ? 1 : -1;
        const desiredYaw = Math.atan2(
          -options.vehicleForward.x * dirSign,
          -options.vehicleForward.z * dirSign
        );
        let diff = desiredYaw - this.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const alignSpeed = THREE.MathUtils.clamp(Math.abs(spd) / 22, 1.5, 5.2);
        this.yaw += diff * Math.min(1, dt * alignSpeed);

        // Gently settle pitch to heroic driving horizon
        this.pitch += (0.22 - this.pitch) * Math.min(1, dt * 2.5);
      }
    }

    // 3. Determine pivot height, shoulder offset (OTS aim), desired distance & dynamic FOV
    const pivotYOffset = options.isDriving
      ? 1.55
      : options.isAiming
        ? 1.55
        : 1.48;
    const targetPivotX = targetPos.x;
    const targetPivotY = targetPos.y + pivotYOffset;
    const targetPivotZ = targetPos.z;

    if (!this.initialized) {
      this.smoothPivot.set(targetPivotX, targetPivotY, targetPivotZ);
      this.initialized = true;
    } else {
      const followRate = options.isDriving ? 14 : 16;
      const alpha = 1 - Math.exp(-followRate * dt);
      this.smoothPivot.x += (targetPivotX - this.smoothPivot.x) * alpha;
      this.smoothPivot.y += (targetPivotY - this.smoothPivot.y) * alpha;
      this.smoothPivot.z += (targetPivotZ - this.smoothPivot.z) * alpha;
    }

    this.getForwardXZ(this._fwd);
    this.getRightXZ(this._right);

    // Right-shoulder offset during Over-The-Shoulder aiming
    const shoulderOffset = !options.isDriving && options.isAiming ? 0.82 : 0;
    const pivotX = this.smoothPivot.x + this._right.x * shoulderOffset;
    const pivotY = this.smoothPivot.y;
    const pivotZ = this.smoothPivot.z + this._right.z * shoulderOffset;

    const desiredDist = options.isDriving
      ? preset.driveDist + Math.min(2.2, Math.abs(options.vehicleSpeedKmh ?? 0) * 0.022)
      : options.isAiming
        ? 2.85
        : preset.walkDist;

    // 4. Spherical camera orbit position
    const horizDist = Math.cos(this.pitch) * desiredDist;
    const vertDist = Math.sin(this.pitch) * desiredDist;
    this._idealPos.set(
      pivotX - this._fwd.x * horizDist,
      pivotY + vertDist,
      pivotZ - this._fwd.z * horizDist
    );

    // 5. Rapier Spring-Arm Wall Collision (pulls in instantly, eases back smoothly)
    const origin = this._lookTarget.set(pivotX, pivotY, pivotZ);
    this._rayDir.subVectors(this._idealPos, origin);
    const fullDist = this._rayDir.length();
    let targetDist = fullDist;
    if (fullDist > 0.01) {
      this._rayDir.divideScalar(fullDist);
      const hitDist = physics.raycastWorld(origin, this._rayDir, fullDist);
      if (hitDist !== null) {
        targetDist = Math.max(0.85, hitDist - 0.35);
      }
    }

    if (targetDist < this.currentDist) {
      this.currentDist = targetDist; // Instant pull-in so walls never clip screen
    } else {
      this.currentDist += (targetDist - this.currentDist) * Math.min(1, dt * 8.5);
    }

    camera.position
      .copy(origin)
      .addScaledVector(this._rayDir, this.currentDist);

    // Prevent camera from ever dipping beneath street level
    if (camera.position.y < 0.45) {
      camera.position.y = 0.45;
    }

    // 6. Camera shake impulse decay
    if (this.shakeIntensity > 0.001) {
      const s = this.shakeIntensity * 0.28;
      camera.position.x += (Math.random() - 0.5) * s;
      camera.position.y += (Math.random() - 0.5) * s;
      camera.position.z += (Math.random() - 0.5) * s;
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 2.8);
    }

    // 7. Dynamic Speed / Aim FOV
    const speedRatio = options.isDriving
      ? THREE.MathUtils.clamp(Math.abs(options.vehicleSpeedKmh ?? 0) / 110, 0, 1)
      : 0;
    const targetFov = options.isDriving
      ? 58 + speedRatio * 14
      : options.isAiming
        ? 45
        : 58;
    if (Math.abs(targetFov - this.currentFov) > 0.05) {
      this.currentFov += (targetFov - this.currentFov) * Math.min(1, dt * 8);
      camera.fov = this.currentFov;
      camera.updateProjectionMatrix();
    }

    // Look slightly ahead of shoulder when aiming, else at pivot
    const lookAhead = !options.isDriving && options.isAiming ? 6.0 : 0.4;
    camera.lookAt(
      pivotX + this._fwd.x * lookAhead,
      pivotY + (options.isDriving ? 0.3 : 0.05),
      pivotZ + this._fwd.z * lookAhead
    );
  }
}
