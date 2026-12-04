import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import type { AssetManager } from '../engine/AssetManager';
import {
  COL_PLAYER,
  COL_PROP,
  COL_VEHICLE,
  COL_WORLD,
  makeGroups,
  type PhysicsWorld,
} from '../engine/PhysicsWorld';
import type { InputState, RadarVehicleBlip, VehicleSpec } from '../types';
import type { AudioEngine } from '../audio/AudioEngine';

export interface ActiveVehicle {
  spec: VehicleSpec;
  mesh: THREE.Group;
  body: RAPIER.RigidBody;
  controller: RAPIER.DynamicRayCastVehicleController;
  wheelMeshes: (THREE.Object3D | null)[];
  wheelBaseLocalY: number[];
  wheelSpinAngles: number[];
  hp: number;
  maxHp: number;
  destroyed: boolean;
  speedKmh: number;
  prevSpeedMs: number;
  currentSteer: number;
  sirenRedMesh?: THREE.Mesh;
  sirenBlueMesh?: THREE.Mesh;
  sirenOn: boolean;
}

const VEHICLE_SPECS: VehicleSpec[] = [
  {
    id: 'taxi_01',
    type: 'taxi',
    name: '台灣小黃計程車',
    modelKey: 'car_taxi',
    scale: 1.48,
    spawnPos: [6.8, 1.35, 13.5],
    spawnYaw: Math.PI * 0.85,
    chassisHalfExtents: [0.96, 0.52, 1.98],
    mass: 1180,
    engineForce: 16800,
    brakeForce: 260,
    maxSpeedKmh: 112,
    maxSteer: 0.56,
    suspensionRest: 0.44,
    suspensionStiffness: 38,
    wheelRadius: 0.42,
    frictionSlip: 2.6,
    driftFrictionSlip: 0.72,
    radarColor: '#facc15',
  },
  {
    id: 'water_tanker_01',
    type: 'water_tanker',
    name: '台水高壓清洗水車',
    modelKey: 'car_firetruck',
    scale: 1.65,
    spawnPos: [-7.5, 1.55, 13.5],
    spawnYaw: -Math.PI * 0.85,
    chassisHalfExtents: [1.14, 0.68, 2.58],
    mass: 2450,
    engineForce: 31000,
    brakeForce: 380,
    maxSpeedKmh: 92,
    maxSteer: 0.48,
    suspensionRest: 0.52,
    suspensionStiffness: 44,
    wheelRadius: 0.5,
    frictionSlip: 2.8,
    driftFrictionSlip: 0.95,
    tintColor: 0x0ea5e9, // Custom Taiwan Water Corp bright blue livery
    radarColor: '#00d4ff',
  },
  {
    id: 'pickup_01',
    type: 'pickup',
    name: '工務處工程小貨車',
    modelKey: 'car_pickup',
    scale: 1.52,
    spawnPos: [-22, 1.4, 15],
    spawnYaw: Math.PI * 0.25,
    chassisHalfExtents: [1.02, 0.58, 2.28],
    mass: 1620,
    engineForce: 22500,
    brakeForce: 300,
    maxSpeedKmh: 102,
    maxSteer: 0.52,
    suspensionRest: 0.48,
    suspensionStiffness: 40,
    wheelRadius: 0.45,
    frictionSlip: 2.65,
    driftFrictionSlip: 0.8,
    tintColor: 0x0ea5e9,
    radarColor: '#38bdf8',
  },
  {
    id: 'forklift_01',
    type: 'forklift',
    name: '工務鏟裝重機',
    modelKey: 'car_forklift',
    scale: 1.55,
    spawnPos: [20, 1.5, 32],
    spawnYaw: Math.PI,
    chassisHalfExtents: [1.05, 0.64, 1.72],
    mass: 2100,
    engineForce: 26500,
    brakeForce: 350,
    maxSpeedKmh: 76,
    maxSteer: 0.62,
    suspensionRest: 0.48,
    suspensionStiffness: 46,
    wheelRadius: 0.48,
    frictionSlip: 2.85,
    driftFrictionSlip: 1.05,
    radarColor: '#f59e0b',
  },
  {
    id: 'police_01',
    type: 'police',
    name: '政風警用巡邏車',
    modelKey: 'car_police',
    scale: 1.5,
    spawnPos: [26, 1.35, 62],
    spawnYaw: -Math.PI * 0.5,
    chassisHalfExtents: [0.98, 0.52, 2.08],
    mass: 1320,
    engineForce: 21500,
    brakeForce: 310,
    maxSpeedKmh: 128,
    maxSteer: 0.54,
    suspensionRest: 0.44,
    suspensionStiffness: 40,
    wheelRadius: 0.43,
    frictionSlip: 2.75,
    driftFrictionSlip: 0.78,
    hasSiren: true,
    radarColor: '#ef4444',
  },
  {
    id: 'sports_01',
    type: 'sports',
    name: '局長炫富雙門跑車',
    modelKey: 'car_sports',
    scale: 1.48,
    spawnPos: [-6, 1.3, 62],
    spawnYaw: Math.PI * 0.5,
    chassisHalfExtents: [0.96, 0.46, 1.88],
    mass: 1120,
    engineForce: 23500,
    brakeForce: 330,
    maxSpeedKmh: 145,
    maxSteer: 0.52,
    suspensionRest: 0.38,
    suspensionStiffness: 45,
    wheelRadius: 0.4,
    frictionSlip: 2.6,
    driftFrictionSlip: 0.64,
    radarColor: '#ec4899',
  },
];

interface SmokeParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  scale: number;
  isFire: boolean;
}

export class VehicleSystem {
  public readonly vehicles: ActiveVehicle[] = [];
  public currentVehicle: ActiveVehicle | null = null;
  public currentDriftIntensity = 0;

  // Zero-GC Pooled VFX (Tire Smoke / Damage Smoke / Fire / Asphalt Skid Marks)
  private readonly MAX_SMOKE = 140;
  private smokePool: SmokeParticle[] = [];
  private smokeCursor = 0;
  private smokeMesh: THREE.InstancedMesh;

  private readonly MAX_SKIDS = 240;
  private skidCursor = 0;
  private skidMesh: THREE.InstancedMesh;

  private readonly _dummy = new THREE.Object3D();
  private readonly _color = new THREE.Color();
  private readonly _fwd = new THREE.Vector3();
  private readonly _right = new THREE.Vector3();
  private readonly _quat = new THREE.Quaternion();
  private sirenFlashTimer = 0;
  private smokeSpawnAccum = 0;

  constructor(
    private scene: THREE.Scene,
    private physics: PhysicsWorld,
    private assets: AssetManager,
    private audio: AudioEngine,
    private callbacks: {
      onCrash?: (intensity: number, pos: THREE.Vector3) => void;
      onVehicleExploded?: (vehicle: ActiveVehicle, pos: THREE.Vector3) => void;
      onToast?: (text: string) => void;
    } = {}
  ) {
    // Initialize InstancedMesh Tire/Engine Smoke & Fire Pool
    const smokeGeo = new THREE.IcosahedronGeometry(0.42, 1);
    const smokeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.95,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
    });
    this.smokeMesh = new THREE.InstancedMesh(smokeGeo, smokeMat, this.MAX_SMOKE);
    this.smokeMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.smokeMesh.frustumCulled = false;
    for (let i = 0; i < this.MAX_SMOKE; i++) {
      this.smokePool.push({
        active: false,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        life: 1,
        scale: 0.001,
        isFire: false,
      });
      this._dummy.position.set(0, -100, 0);
      this._dummy.scale.setScalar(0.0001);
      this._dummy.updateMatrix();
      this.smokeMesh.setMatrixAt(i, this._dummy.matrix);
      this.smokeMesh.setColorAt(i, this._color.setHex(0xe2e8f0));
    }
    this.scene.add(this.smokeMesh);

    // Initialize InstancedMesh Asphalt Skid Mark Pool
    const skidGeo = new THREE.PlaneGeometry(0.34, 0.95);
    skidGeo.rotateX(-Math.PI / 2);
    const skidMat = new THREE.MeshBasicMaterial({
      color: 0x0f172a,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.skidMesh = new THREE.InstancedMesh(skidGeo, skidMat, this.MAX_SKIDS);
    this.skidMesh.frustumCulled = false;
    for (let i = 0; i < this.MAX_SKIDS; i++) {
      this._dummy.position.set(0, -100, 0);
      this._dummy.scale.setScalar(0.0001);
      this._dummy.updateMatrix();
      this.skidMesh.setMatrixAt(i, this._dummy.matrix);
    }
    this.scene.add(this.skidMesh);

    // Spawn all 6 CC0 GLB vehicles
    for (const spec of VEHICLE_SPECS) {
      this.spawnVehicle(spec);
    }
  }

  private spawnVehicle(spec: VehicleSpec): ActiveVehicle {
    const model = this.assets.cloneVehicle(spec.modelKey, spec.tintColor);
    model.scale.setScalar(spec.scale);

    // Wrapper group aligns visual chassis cleanly to Rapier rigid body center
    const root = new THREE.Group();
    model.position.y = -spec.chassisHalfExtents[1] - 0.14;
    root.add(model);

    // Add glowing police roof siren beacons if police car
    let sirenRedMesh: THREE.Mesh | undefined;
    let sirenBlueMesh: THREE.Mesh | undefined;
    if (spec.hasSiren) {
      const barY = spec.chassisHalfExtents[1] + 0.96;
      sirenRedMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, 0.16, 0.24),
        new THREE.MeshBasicMaterial({ color: 0xef4444 })
      );
      sirenRedMesh.position.set(0.26, barY, 0.08);
      root.add(sirenRedMesh);

      sirenBlueMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, 0.16, 0.24),
        new THREE.MeshBasicMaterial({ color: 0x3b82f6 })
      );
      sirenBlueMesh.position.set(-0.26, barY, 0.08);
      root.add(sirenBlueMesh);
    }

    root.position.set(...spec.spawnPos);
    this.scene.add(root);

    // Create Rapier Dynamic Chassis RigidBody
    const q = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      spec.spawnYaw
    );
    const rbDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(spec.spawnPos[0], spec.spawnPos[1], spec.spawnPos[2])
      .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
      .setLinearDamping(0.22)
      .setAngularDamping(1.35)
      .setCanSleep(false);
    const body = this.physics.world.createRigidBody(rbDesc);

    const [hx, hy, hz] = spec.chassisHalfExtents;
    const colDesc = RAPIER.ColliderDesc.cuboid(hx, hy, hz)
      .setMass(spec.mass)
      .setFriction(0.35)
      .setRestitution(0.1)
      .setCollisionGroups(
        makeGroups(COL_VEHICLE, COL_WORLD | COL_VEHICLE | COL_PROP | COL_PLAYER)
      );
    this.physics.world.createCollider(colDesc, body);

    // Create Rapier DynamicRayCastVehicleController (+Y up, +Z forward)
    const controller = this.physics.world.createVehicleController(body);
    controller.indexUpAxis = 1;
    controller.setIndexForwardAxis = 2;

    // Locate 4 Kenney wheel child nodes (FL, FR, BL, BR)
    const wheelNames = [
      'wheel-front-left',
      'wheel-front-right',
      'wheel-back-left',
      'wheel-back-right',
    ];
    const wheelMeshes: (THREE.Object3D | null)[] = [];
    const wheelBaseLocalY: number[] = [];

    const trackX = hx * 0.88;
    const frontZ = hz * 0.64;
    const backZ = -hz * 0.62;
    const attachY = -hy * 0.35;

    const wheelConfigs = [
      { x: trackX, z: frontZ },
      { x: -trackX, z: frontZ },
      { x: trackX, z: backZ },
      { x: -trackX, z: backZ },
    ];

    wheelConfigs.forEach((wc, idx) => {
      const found = model.getObjectByName(wheelNames[idx]) ?? null;
      wheelMeshes.push(found);
      wheelBaseLocalY.push(found ? found.position.y : 0.3);

      controller.addWheel(
        { x: wc.x, y: attachY, z: wc.z },
        { x: 0, y: -1, z: 0 },
        { x: -1, y: 0, z: 0 },
        spec.suspensionRest,
        spec.wheelRadius
      );
      controller.setWheelSuspensionStiffness(idx, spec.suspensionStiffness);
      controller.setWheelSuspensionCompression(idx, 4.4);
      controller.setWheelSuspensionRelaxation(idx, 5.2);
      controller.setWheelMaxSuspensionTravel(idx, 0.35);
      controller.setWheelMaxSuspensionForce(idx, spec.mass * 28);
      controller.setWheelFrictionSlip(idx, spec.frictionSlip);
      controller.setWheelSideFrictionStiffness(idx, 1.35);
    });

    const vehicle: ActiveVehicle = {
      spec,
      mesh: root,
      body,
      controller,
      wheelMeshes,
      wheelBaseLocalY,
      wheelSpinAngles: [0, 0, 0, 0],
      hp: 100,
      maxHp: 100,
      destroyed: false,
      speedKmh: 0,
      prevSpeedMs: 0,
      currentSteer: 0,
      sirenRedMesh,
      sirenBlueMesh,
      sirenOn: false,
    };
    this.vehicles.push(vehicle);
    return vehicle;
  }

  public findNearestVehicle(pos: THREE.Vector3, maxDist = 4.6): ActiveVehicle | null {
    let best: ActiveVehicle | null = null;
    let bestDist = maxDist;
    for (const v of this.vehicles) {
      if (v.destroyed) continue;
      const t = v.body.translation();
      const d = Math.hypot(t.x - pos.x, t.z - pos.z);
      if (d < bestDist) {
        bestDist = d;
        best = v;
      }
    }
    return best;
  }

  public repairVehicle(v: ActiveVehicle): void {
    v.hp = v.maxHp;
    v.destroyed = false;
    // Upright vehicle cleanly if rolled over
    const t = v.body.translation();
    this.getVehicleForward(v, this._fwd);
    const yaw = Math.atan2(this._fwd.x, this._fwd.z);
    const uprightQ = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      yaw
    );
    v.body.setTranslation({ x: t.x, y: Math.max(t.y, 1.4), z: t.z }, true);
    v.body.setRotation(
      { x: uprightQ.x, y: uprightQ.y, z: uprightQ.z, w: uprightQ.w },
      true
    );
    v.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    v.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }

  public resetAllVehicles(): void {
    for (const v of this.vehicles) {
      v.hp = v.maxHp;
      v.destroyed = false;
      v.sirenOn = false;
      const q = new THREE.Quaternion().setFromAxisAngle(
        new THREE.Vector3(0, 1, 0),
        v.spec.spawnYaw
      );
      v.body.setTranslation(
        {
          x: v.spec.spawnPos[0],
          y: v.spec.spawnPos[1],
          z: v.spec.spawnPos[2],
        },
        true
      );
      v.body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
      v.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      v.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }
    this.audio.sirenActive = false;
  }

  public getVehicleForward(v: ActiveVehicle, out: THREE.Vector3): THREE.Vector3 {
    const r = v.body.rotation();
    this._quat.set(r.x, r.y, r.z, r.w);
    return out.set(0, 0, 1).applyQuaternion(this._quat).normalize();
  }

  public getExitPosition(v: ActiveVehicle): THREE.Vector3 {
    const t = v.body.translation();
    const r = v.body.rotation();
    this._quat.set(r.x, r.y, r.z, r.w);
    const leftDir = new THREE.Vector3(1, 0, 0).applyQuaternion(this._quat);
    leftDir.y = 0;
    leftDir.normalize();
    return new THREE.Vector3(
      t.x + leftDir.x * (v.spec.chassisHalfExtents[0] + 1.35),
      Math.max(1.25, t.y + 0.6),
      t.z + leftDir.z * (v.spec.chassisHalfExtents[0] + 1.35)
    );
  }

  /**
   * Called strictly inside PhysicsWorld fixed 60Hz substep right before world.step().
   */
  public stepPhysics(fixedDt: number, input: InputState): void {
    this.currentDriftIntensity = 0;

    for (const v of this.vehicles) {
      const isPlayerDriving = v === this.currentVehicle && !v.destroyed;
      const ctrl = v.controller;

      // Current forward velocity along chassis +Z
      const lv = v.body.linvel();
      this.getVehicleForward(v, this._fwd);
      const fwdSpeedMs = lv.x * this._fwd.x + lv.z * this._fwd.z;
      const totalSpeedMs = Math.hypot(lv.x, lv.y, lv.z);
      v.speedKmh = fwdSpeedMs * 3.6;

      // Detect hard collision impulses via sudden velocity drop
      const deltaSpd = Math.abs(v.prevSpeedMs - totalSpeedMs);
      v.prevSpeedMs = totalSpeedMs;
      if (deltaSpd > 6.5 && !v.destroyed) {
        const impact = Math.min(1.0, (deltaSpd - 6.0) / 14);
        const dmg = Math.round(impact * 26);
        v.hp = Math.max(0, v.hp - dmg);
        const t = v.body.translation();
        const hitPos = new THREE.Vector3(t.x, t.y, t.z);
        if (isPlayerDriving) {
          this.audio.playCrash(impact);
          this.callbacks.onCrash?.(impact, hitPos);
        }
        if (v.hp <= 0 && !v.destroyed) {
          this.triggerExplosion(v);
        }
      }

      if (isPlayerDriving) {
        // Speed-sensitive steering (full lock at low speed, smooth stability at high speed)
        const speedRatio = THREE.MathUtils.clamp(
          Math.abs(v.speedKmh) / v.spec.maxSpeedKmh,
          0,
          1
        );
        const steerLimit = v.spec.maxSteer * (1 - speedRatio * 0.48);
        const targetSteer = input.steer * steerLimit;
        v.currentSteer += (targetSteer - v.currentSteer) * Math.min(1, fixedDt * 11);

        // Front wheels steer (0 = FL, 1 = FR)
        ctrl.setWheelSteering(0, v.currentSteer);
        ctrl.setWheelSteering(1, v.currentSteer);

        // Engine & Brake logic (smooth GTA forward/reverse switching)
        let engine = 0;
        let frontBrake = 0;
        let rearBrake = 0;

        if (input.gas > 0.05) {
          if (fwdSpeedMs < -1.5) {
            frontBrake = v.spec.brakeForce;
            rearBrake = v.spec.brakeForce;
          } else if (v.speedKmh < v.spec.maxSpeedKmh) {
            // Boost launch torque for snappy GTA street feel
            const torqueCurve = 1.25 - speedRatio * 0.45;
            engine = v.spec.engineForce * input.gas * torqueCurve;
          }
        } else if (input.brake > 0.05) {
          if (fwdSpeedMs > 1.8) {
            frontBrake = v.spec.brakeForce * 1.1;
            rearBrake = v.spec.brakeForce * 0.9;
          } else if (v.speedKmh > -32) {
            engine = -v.spec.engineForce * 0.65 * input.brake;
          }
        } else {
          // Gentle coasting drag
          frontBrake = 4.0;
          rearBrake = 4.0;
        }

        // GTA Handbrake Drift physics: drop rear tire friction + lock rear wheels
        const isDrifting = input.handbrake && Math.abs(v.speedKmh) > 14;
        const rearFriction = input.handbrake
          ? v.spec.driftFrictionSlip
          : v.spec.frictionSlip;
        ctrl.setWheelFrictionSlip(0, v.spec.frictionSlip * 1.05);
        ctrl.setWheelFrictionSlip(1, v.spec.frictionSlip * 1.05);
        ctrl.setWheelFrictionSlip(2, rearFriction);
        ctrl.setWheelFrictionSlip(3, rearFriction);

        if (input.handbrake) {
          rearBrake = v.spec.brakeForce * 1.5;
          engine *= 0.35;
        }

        // AWD / Rear-biased propulsion for fun oversteer + climbing stunt ramps
        ctrl.setWheelEngineForce(0, engine * 0.35);
        ctrl.setWheelEngineForce(1, engine * 0.35);
        ctrl.setWheelEngineForce(2, engine * 0.65);
        ctrl.setWheelEngineForce(3, engine * 0.65);

        ctrl.setWheelBrake(0, frontBrake);
        ctrl.setWheelBrake(1, frontBrake);
        ctrl.setWheelBrake(2, rearBrake);
        ctrl.setWheelBrake(3, rearBrake);

        // Compute lateral slip intensity for drift smoke, skid marks & tire screech
        const r = v.body.rotation();
        this._quat.set(r.x, r.y, r.z, r.w);
        this._right.set(1, 0, 0).applyQuaternion(this._quat);
        const lateralSpeed = Math.abs(lv.x * this._right.x + lv.z * this._right.z);
        if ((isDrifting || lateralSpeed > 4.2) && totalSpeedMs > 4.5) {
          this.currentDriftIntensity = THREE.MathUtils.clamp(
            (lateralSpeed + (isDrifting ? 4.5 : 0)) / 10,
            0,
            1
          );
        }

        // Gentle anti-roll stabilization torque so high-speed GTA cornering feels thrilling, not frustrating
        const upVec = new THREE.Vector3(0, 1, 0).applyQuaternion(this._quat);
        if (upVec.y < 0.72 && upVec.y > 0.15) {
          const av = v.body.angvel();
          v.body.setAngvel({ x: av.x * 0.85, y: av.y, z: av.z * 0.85 }, true);
        }
      } else {
        // Parked vehicle: hold parking brakes cleanly
        v.currentSteer *= 0.85;
        ctrl.setWheelSteering(0, v.currentSteer);
        ctrl.setWheelSteering(1, v.currentSteer);
        for (let i = 0; i < 4; i++) {
          ctrl.setWheelEngineForce(i, 0);
          ctrl.setWheelBrake(i, 28);
        }
      }

      ctrl.updateVehicle(
        fixedDt,
        undefined,
        makeGroups(COL_VEHICLE, COL_WORLD | COL_PROP)
      );
    }
  }

  private triggerExplosion(v: ActiveVehicle): void {
    v.destroyed = true;
    v.sirenOn = false;
    if (v === this.currentVehicle) {
      this.audio.sirenActive = false;
    }
    this.audio.playExplosion();

    const t = v.body.translation();
    const pos = new THREE.Vector3(t.x, t.y, t.z);
    // Dramatic upward GTA blast impulse
    v.body.applyImpulse({ x: 0, y: v.spec.mass * 8.5, z: 0 }, true);
    v.body.applyTorqueImpulse(
      {
        x: (Math.random() - 0.5) * v.spec.mass * 4,
        y: (Math.random() - 0.5) * v.spec.mass * 3,
        z: (Math.random() - 0.5) * v.spec.mass * 4,
      },
      true
    );

    // Fireball burst particles
    for (let i = 0; i < 28; i++) {
      this.spawnSmokeParticle(
        t.x + (Math.random() - 0.5) * 2.2,
        t.y + 0.6 + Math.random() * 1.2,
        t.z + (Math.random() - 0.5) * 2.2,
        (Math.random() - 0.5) * 9,
        3 + Math.random() * 8,
        (Math.random() - 0.5) * 9,
        1.1 + Math.random() * 0.9,
        i % 2 === 0
      );
    }

    this.callbacks.onVehicleExploded?.(v, pos);
    this.callbacks.onToast?.(`💥 ${v.spec.name} 起火爆炸了！可至設定或噴漆廠重置載具`);
  }

  /**
   * Sync visual GLB chassis + 4 independent suspension/steering wheels + pooled smoke/skids.
   */
  public syncVisuals(dt: number, input: InputState): void {
    this.sirenFlashTimer += dt;
    this.smokeSpawnAccum += dt;

    // Handle horn / police siren toggle
    if (this.currentVehicle && input.hornPressed) {
      if (this.currentVehicle.spec.hasSiren) {
        this.currentVehicle.sirenOn = !this.currentVehicle.sirenOn;
        this.audio.sirenActive = this.currentVehicle.sirenOn;
        this.callbacks.onToast?.(
          this.currentVehicle.sirenOn
            ? '🚨 警笛與爆閃警示燈已開啟！'
            : '🔇 警笛已關閉'
        );
      } else {
        this.audio.playHorn();
      }
    }

    for (const v of this.vehicles) {
      const t = v.body.translation();
      const r = v.body.rotation();
      v.mesh.position.set(t.x, t.y, t.z);
      v.mesh.quaternion.set(r.x, r.y, r.z, r.w);

      // Sync each of the 4 wheel meshes (suspension travel, steering yaw, rolling spin)
      const ctrl = v.controller;
      const forwardSpeedMs = v.speedKmh / 3.6;
      for (let i = 0; i < 4; i++) {
        const wMesh = v.wheelMeshes[i];
        if (!wMesh) continue;
        const rest = v.spec.suspensionRest;
        const suspLen = ctrl.wheelSuspensionLength(i) ?? rest;
        const deltaY = (rest - suspLen) / v.spec.scale;
        wMesh.position.y = v.wheelBaseLocalY[i] + THREE.MathUtils.clamp(deltaY, -0.22, 0.25);

        const steer = ctrl.wheelSteering(i) ?? 0;
        v.wheelSpinAngles[i] += (forwardSpeedMs / v.spec.wheelRadius) * dt;
        wMesh.rotation.order = 'YXZ';
        wMesh.rotation.y = steer;
        wMesh.rotation.x = v.wheelSpinAngles[i];
      }

      // Flash police emergency roof lights
      if (v.sirenRedMesh && v.sirenBlueMesh) {
        const redOn = v.sirenOn && Math.floor(this.sirenFlashTimer * 8) % 2 === 0;
        const blueOn = v.sirenOn && !redOn;
        (v.sirenRedMesh.material as THREE.MeshBasicMaterial).color.setHex(
          redOn ? 0xff2222 : 0x551111
        );
        (v.sirenBlueMesh.material as THREE.MeshBasicMaterial).color.setHex(
          blueOn ? 0x2288ff : 0x112255
        );
      }

      // Spawn drift tire smoke & skid marks from rear wheels
      if (
        v === this.currentVehicle &&
        this.currentDriftIntensity > 0.15 &&
        this.smokeSpawnAccum > 0.035
      ) {
        for (const rearIdx of [2, 3]) {
          if (!ctrl.wheelIsInContact(rearIdx)) continue;
          const cp = ctrl.wheelContactPoint(rearIdx);
          if (!cp) continue;
          this.spawnSmokeParticle(
            cp.x,
            cp.y + 0.18,
            cp.z,
            (Math.random() - 0.5) * 1.4,
            0.9 + Math.random() * 0.9,
            (Math.random() - 0.5) * 1.4,
            0.65 + this.currentDriftIntensity * 0.6,
            false
          );
          this.stampSkidMark(cp.x, cp.y + 0.04, cp.z, v.mesh.rotation.y);
        }
      }

      // Spawn engine damage smoke (<50% HP) or hood fire (<22% HP)
      if ((v.hp < 50 || v.destroyed) && this.smokeSpawnAccum > 0.06) {
        this.getVehicleForward(v, this._fwd);
        const hoodX = t.x + this._fwd.x * (v.spec.chassisHalfExtents[2] * 0.65);
        const hoodY = t.y + v.spec.chassisHalfExtents[1] + 0.3;
        const hoodZ = t.z + this._fwd.z * (v.spec.chassisHalfExtents[2] * 0.65);
        const isFire = v.hp < 22 || v.destroyed;
        this.spawnSmokeParticle(
          hoodX + (Math.random() - 0.5) * 0.4,
          hoodY,
          hoodZ + (Math.random() - 0.5) * 0.4,
          (Math.random() - 0.5) * 0.8,
          2.2 + Math.random() * 1.4,
          (Math.random() - 0.5) * 0.8,
          isFire ? 0.9 : 0.75,
          isFire
        );
      }
    }

    if (this.smokeSpawnAccum > 0.06) {
      this.smokeSpawnAccum = 0;
    }

    this.updateSmokePool(dt);
  }

  private spawnSmokeParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    scale: number,
    isFire: boolean
  ): void {
    const p = this.smokePool[this.smokeCursor];
    this.smokeCursor = (this.smokeCursor + 1) % this.MAX_SMOKE;
    p.active = true;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.age = 0;
    p.life = isFire ? 0.55 : 0.95;
    p.scale = scale;
    p.isFire = isFire;
  }

  private stampSkidMark(x: number, y: number, z: number, yaw: number): void {
    this._dummy.position.set(x, y, z);
    this._dummy.rotation.set(0, yaw, 0);
    this._dummy.scale.set(1, 1, 1);
    this._dummy.updateMatrix();
    this.skidMesh.setMatrixAt(this.skidCursor, this._dummy.matrix);
    this.skidMesh.instanceMatrix.needsUpdate = true;
    this.skidCursor = (this.skidCursor + 1) % this.MAX_SKIDS;
  }

  private updateSmokePool(dt: number): void {
    let dirty = false;
    for (let i = 0; i < this.MAX_SMOKE; i++) {
      const p = this.smokePool[i];
      if (!p.active) continue;
      dirty = true;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        this._dummy.position.set(0, -100, 0);
        this._dummy.scale.setScalar(0.0001);
        this._dummy.updateMatrix();
        this.smokeMesh.setMatrixAt(i, this._dummy.matrix);
        continue;
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vx *= 0.95;
      p.vz *= 0.95;

      const ratio = p.age / p.life;
      const curScale = p.scale * (0.45 + ratio * 1.45) * (1 - ratio * 0.45);
      this._dummy.position.set(p.x, p.y, p.z);
      this._dummy.rotation.set(p.age * 1.5, p.age * 1.1, 0);
      this._dummy.scale.setScalar(Math.max(0.01, curScale));
      this._dummy.updateMatrix();
      this.smokeMesh.setMatrixAt(i, this._dummy.matrix);

      if (p.isFire) {
        this._color.setHex(ratio < 0.4 ? 0xf97316 : 0x334155);
      } else {
        this._color.setHex(ratio < 0.5 ? 0xf1f5f9 : 0x94a3b8);
      }
      this.smokeMesh.setColorAt(i, this._color);
    }
    if (dirty) {
      this.smokeMesh.instanceMatrix.needsUpdate = true;
      if (this.smokeMesh.instanceColor) {
        this.smokeMesh.instanceColor.needsUpdate = true;
      }
    }
  }

  public getRadarBlips(): RadarVehicleBlip[] {
    return this.vehicles.map((v) => {
      const t = v.body.translation();
      return {
        x: t.x,
        z: t.z,
        color: v.destroyed ? '#64748b' : v.spec.radarColor,
        isCurrent: v === this.currentVehicle,
      };
    });
  }
}
