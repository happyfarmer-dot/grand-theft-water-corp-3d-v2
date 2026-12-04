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
import type { InputState } from '../types';
import type { AudioEngine } from '../audio/AudioEngine';

type AnimState = 'idle' | 'walk' | 'sprint' | 'jump' | 'fall' | 'attack';

export class PlayerController {
  public readonly root = new THREE.Group();
  public readonly position = new THREE.Vector3(0, 1.0, 20);
  public yaw = Math.PI;
  public health = 100;
  public isDriving = false;

  private model: THREE.Group;
  private mixer: THREE.AnimationMixer;
  private actions = new Map<string, THREE.AnimationAction>();
  private currentAnim: AnimState = 'idle';

  private body: RAPIER.RigidBody;
  private collider: RAPIER.Collider;
  private controller: RAPIER.KinematicCharacterController;

  private velocityY = 0;
  private grounded = false;
  private coyoteTimer = 0;
  private attackAnimTimer = 0;
  private attackCooldown = 0;

  private readonly walkSpeed = 6.2;
  private readonly sprintSpeed = 11.0;
  private readonly jumpSpeed = 9.4;
  private readonly gravity = 22.0;

  // Scratch vectors (zero GC)
  private readonly _moveDir = new THREE.Vector3();

  constructor(
    scene: THREE.Scene,
    private physics: PhysicsWorld,
    assets: AssetManager,
    private audio: AudioEngine
  ) {
    // 1. Clone rigged CC0 Kenney character with 32 skeletal animations
    const { scene: charScene, animations } = assets.cloneSkinned('char_player');
    this.model = charScene;
    // Scale 0.671m model -> 1.75m realistic GTA human height
    this.model.scale.setScalar(2.6);
    this.model.position.y = -0.88; // Align feet with capsule bottom
    this.root.add(this.model);

    // 2. Attach Taiwan Water Corp Engineer Gear directly onto skeleton bones
    this.attachWaterCorpGear(this.model);

    // 3. Setup AnimationMixer with smooth cross-fades
    this.mixer = new THREE.AnimationMixer(this.model);
    for (const clip of animations) {
      this.actions.set(clip.name, this.mixer.clipAction(clip));
    }
    this.playClip('idle', 0);

    this.root.position.copy(this.position);
    this.root.rotation.y = this.yaw;
    scene.add(this.root);

    // 4. Rapier3D Kinematic Character Controller (Capsule: halfHeight 0.52 + radius 0.36 = 1.76m)
    const rbDesc = RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(
      this.position.x,
      this.position.y,
      this.position.z
    );
    this.body = physics.world.createRigidBody(rbDesc);

    const colDesc = RAPIER.ColliderDesc.capsule(0.52, 0.36).setCollisionGroups(
      makeGroups(COL_PLAYER, COL_WORLD | COL_VEHICLE | COL_PROP)
    );
    this.collider = physics.world.createCollider(colDesc, this.body);

    this.controller = physics.world.createCharacterController(0.03);
    this.controller.setUp({ x: 0, y: 1, z: 0 });
    this.controller.setMaxSlopeClimbAngle((48 * Math.PI) / 180);
    this.controller.setMinSlopeSlideAngle((55 * Math.PI) / 180);
    this.controller.enableAutostep(0.45, 0.25, true);
    this.controller.enableSnapToGround(0.38);
    this.controller.setApplyImpulsesToDynamicBodies(true);
    this.controller.setCharacterMass(70);
  }

  private attachWaterCorpGear(root: THREE.Object3D): void {
    // Yellow Taiwan Water Corp Safety Hard Hat sitting properly on top of hair (head bone Y=0..0.33)
    const headBone = root.getObjectByName('head');
    if (headBone) {
      const helmetGroup = new THREE.Group();
      const domeMat = new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        roughness: 0.26,
        metalness: 0.14,
      });
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(0.215, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.52),
        domeMat
      );
      dome.scale.set(1.06, 0.82, 0.96);
      dome.position.set(0, 0.255, -0.01);
      dome.castShadow = true;
      helmetGroup.add(dome);

      const brim = new THREE.Mesh(
        new THREE.CylinderGeometry(0.23, 0.245, 0.024, 18),
        domeMat
      );
      brim.scale.set(1.04, 1, 1.06);
      brim.position.set(0, 0.265, 0.02);
      helmetGroup.add(brim);

      const crest = new THREE.Mesh(
        new THREE.BoxGeometry(0.05, 0.045, 0.24),
        domeMat
      );
      crest.position.set(0, 0.415, 0.0);
      helmetGroup.add(crest);

      const badge = new THREE.Mesh(
        new THREE.BoxGeometry(0.075, 0.06, 0.025),
        new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.25 })
      );
      badge.position.set(0, 0.335, 0.205);
      helmetGroup.add(badge);
      headBone.add(helmetGroup);
    }

    // Blue reflective Taiwan Water Corp safety vest hugging upper torso
    const torsoBone = root.getObjectByName('torso');
    if (torsoBone) {
      const vestMat = new THREE.MeshStandardMaterial({
        color: 0x0284c7,
        roughness: 0.42,
      });
      const vest = new THREE.Mesh(
        new THREE.BoxGeometry(0.29, 0.175, 0.215),
        vestMat
      );
      vest.position.set(0, 0.095, 0.005);
      vest.castShadow = true;
      torsoBone.add(vest);

      const stripeMat = new THREE.MeshStandardMaterial({
        color: 0xeaff00,
        emissive: 0xa3e635,
        emissiveIntensity: 0.45,
        roughness: 0.25,
      });
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(0.302, 0.036, 0.226),
        stripeMat
      );
      stripe.position.set(0, 0.085, 0.005);
      torsoBone.add(stripe);
    }

    // Iconic Red Steel Pipe Wrench held cleanly in right hand
    const rightArm = root.getObjectByName('arm-right');
    if (rightArm) {
      const wrenchGroup = new THREE.Group();
      const redMat = new THREE.MeshStandardMaterial({
        color: 0xdc2626,
        roughness: 0.3,
        metalness: 0.55,
      });
      const steelMat = new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        roughness: 0.22,
        metalness: 0.85,
      });
      const handle = new THREE.Mesh(
        new THREE.BoxGeometry(0.036, 0.042, 0.34),
        redMat
      );
      handle.position.set(0, 0, 0.14);
      handle.castShadow = true;
      wrenchGroup.add(handle);

      const jaw = new THREE.Mesh(
        new THREE.BoxGeometry(0.044, 0.115, 0.095),
        steelMat
      );
      jaw.position.set(0, 0.028, 0.31);
      jaw.castShadow = true;
      wrenchGroup.add(jaw);

      wrenchGroup.position.set(-0.15, -0.06, 0.06);
      wrenchGroup.rotation.set(-0.15, -0.15, 0);
      rightArm.add(wrenchGroup);
    }
  }

  private playClip(name: string, fadeSec = 0.16, loopOnce = false): void {
    const next = this.actions.get(name);
    if (!next) return;
    next.reset();
    if (loopOnce) {
      next.setLoop(THREE.LoopOnce, 1);
      next.clampWhenFinished = true;
    } else {
      next.setLoop(THREE.LoopRepeat, Infinity);
    }
    next.fadeIn(fadeSec).play();

    for (const [k, act] of this.actions) {
      if (k !== name && act.isRunning()) {
        act.fadeOut(fadeSec);
      }
    }
  }

  public enterVehicle(): void {
    this.isDriving = true;
    this.root.visible = false;
    this.collider.setEnabled(false);
    this.velocityY = 0;
  }

  public exitVehicle(exitPos: THREE.Vector3, facingYaw: number): void {
    this.isDriving = false;
    this.root.visible = true;
    this.position.copy(exitPos);
    this.yaw = facingYaw;
    this.body.setTranslation(
      { x: exitPos.x, y: exitPos.y, z: exitPos.z },
      true
    );
    this.collider.setEnabled(true);
    this.velocityY = 2.0;
    this.root.position.copy(this.position);
    this.root.rotation.y = this.yaw;
    this.currentAnim = 'idle';
    this.playClip('idle', 0.1);
  }

  public teleport(x: number, y: number, z: number): void {
    this.position.set(x, y, z);
    this.body.setTranslation({ x, y, z }, true);
    this.velocityY = 0;
    this.root.position.copy(this.position);
  }

  public update(
    dt: number,
    input: InputState,
    camFwd: THREE.Vector3,
    camRight: THREE.Vector3,
    onMeleeStrike?: (origin: THREE.Vector3, forward: THREE.Vector3) => void
  ): void {
    if (this.isDriving) return;

    this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    if (this.attackAnimTimer > 0) {
      this.attackAnimTimer = Math.max(0, this.attackAnimTimer - dt);
    }

    // 1. Camera-relative 360° GTA walking vector
    this._moveDir
      .set(0, 0, 0)
      .addScaledVector(camFwd, input.moveY)
      .addScaledVector(camRight, input.moveX);
    const inputMag = Math.min(1, this._moveDir.length());
    if (inputMag > 0.01) {
      this._moveDir.normalize();
    }

    const isSprinting = input.sprint && inputMag > 0.25 && !input.aimHeld;
    const speed = input.aimHeld
      ? this.walkSpeed * 0.65
      : isSprinting
        ? this.sprintSpeed
        : this.walkSpeed * inputMag;

    // 2. Coyote-time responsive jump
    if (this.grounded) {
      this.coyoteTimer = 0.12;
      if (this.velocityY < 0) this.velocityY = -1.5;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    if (input.jumpPressed && this.coyoteTimer > 0) {
      this.velocityY = this.jumpSpeed;
      this.coyoteTimer = 0;
      this.grounded = false;
      this.audio.playJump();
    }

    this.velocityY = Math.max(-32, this.velocityY - this.gravity * dt);

    const desiredDx = this._moveDir.x * speed * dt;
    const desiredDy = this.velocityY * dt;
    const desiredDz = this._moveDir.z * speed * dt;

    // 3. Rapier3D Kinematic Character Controller slide & auto-step
    this.controller.computeColliderMovement(
      this.collider,
      { x: desiredDx, y: desiredDy, z: desiredDz },
      undefined,
      makeGroups(COL_PLAYER, COL_WORLD | COL_VEHICLE | COL_PROP)
    );
    const corrected = this.controller.computedMovement();
    this.grounded = this.controller.computedGrounded();

    const cur = this.body.translation();
    const nx = cur.x + corrected.x;
    const ny = Math.max(0.88, cur.y + corrected.y);
    const nz = cur.z + corrected.z;
    this.body.setNextKinematicTranslation({ x: nx, y: ny, z: nz });
    this.position.set(nx, ny, nz);

    // 4. Smooth GTA character rotation
    if (input.aimHeld) {
      const targetYaw = Math.atan2(camFwd.x, camFwd.z);
      this.rotateToward(targetYaw, dt * 16);
    } else if (inputMag > 0.08) {
      const targetYaw = Math.atan2(this._moveDir.x, this._moveDir.z);
      this.rotateToward(targetYaw, dt * 13);
    }

    // 5. Melee Wrench Strike
    if ((input.attackPressed || input.attackHeld) && this.attackCooldown <= 0) {
      this.attackCooldown = 0.42;
      this.attackAnimTimer = 0.36;
      this.audio.playSwing();
      const strikeDir = new THREE.Vector3(
        Math.sin(this.yaw),
        0,
        Math.cos(this.yaw)
      );
      onMeleeStrike?.(this.position, strikeDir);
    }

    // 6. Skeletal Animation State Machine
    let nextAnim: AnimState = 'idle';
    if (this.attackAnimTimer > 0) {
      nextAnim = 'attack';
    } else if (!this.grounded && this.velocityY > 1.2) {
      nextAnim = 'jump';
    } else if (!this.grounded && this.velocityY < -2.5) {
      nextAnim = 'fall';
    } else if (isSprinting) {
      nextAnim = 'sprint';
    } else if (inputMag > 0.12) {
      nextAnim = 'walk';
    }

    if (nextAnim !== this.currentAnim) {
      this.currentAnim = nextAnim;
      if (nextAnim === 'attack') {
        this.playClip('attack-melee-right', 0.06, true);
      } else {
        this.playClip(nextAnim, 0.15, false);
      }
    }

    this.mixer.update(dt);
    this.root.position.copy(this.position);
    this.root.rotation.y = this.yaw;
  }

  private rotateToward(targetYaw: number, step: number): void {
    let diff = targetYaw - this.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.yaw += diff * Math.min(1, step);
  }
}
