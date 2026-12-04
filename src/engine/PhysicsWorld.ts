import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';

// 16-bit collision bitmasks for Rapier InteractionGroups (upper 16 bits = membership, lower 16 bits = filter)
export const COL_WORLD = 0x0001;
export const COL_PLAYER = 0x0002;
export const COL_VEHICLE = 0x0004;
export const COL_PROP = 0x0008;
export const COL_SENSOR = 0x0010;

export function makeGroups(membership: number, filter: number): number {
  return ((membership & 0xffff) << 16) | (filter & 0xffff);
}

export class PhysicsWorld {
  public world!: RAPIER.World;
  public rapier = RAPIER;
  private accumulator = 0;
  public readonly fixedDt = 1 / 60;

  public async init(): Promise<void> {
    await RAPIER.init();
    // GTA-tuned snappy gravity (-22 m/s^2) avoids floaty arcade arcs
    this.world = new RAPIER.World({ x: 0, y: -22, z: 0 });
    this.world.integrationParameters.dt = this.fixedDt;
  }

  /**
   * Step Rapier physics using fixed 60Hz substeps.
   * Calls `beforeSubstep` right before each world.step() so vehicles and controllers stay locked to fixedDt.
   */
  public step(dt: number, beforeSubstep?: (fixedDt: number) => void): void {
    this.accumulator += Math.min(dt, 0.05);
    let substeps = 0;
    const maxSubsteps = 3;
    while (this.accumulator >= this.fixedDt && substeps < maxSubsteps) {
      beforeSubstep?.(this.fixedDt);
      this.world.step();
      this.accumulator -= this.fixedDt;
      substeps++;
    }
    if (substeps >= maxSubsteps) {
      this.accumulator = 0;
    }
  }

  public addStaticBox(
    x: number,
    y: number,
    z: number,
    hx: number,
    hy: number,
    hz: number,
    friction = 0.85,
    quat?: THREE.Quaternion
  ): RAPIER.Collider {
    const rbDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(x, y, z);
    if (quat) {
      rbDesc.setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w });
    }
    const rb = this.world.createRigidBody(rbDesc);
    const colDesc = RAPIER.ColliderDesc.cuboid(hx, hy, hz)
      .setFriction(friction)
      .setRestitution(0.08)
      .setCollisionGroups(
        makeGroups(COL_WORLD, COL_PLAYER | COL_VEHICLE | COL_PROP)
      );
    return this.world.createCollider(colDesc, rb);
  }

  public addDynamicBox(
    x: number,
    y: number,
    z: number,
    hx: number,
    hy: number,
    hz: number,
    mass = 12
  ): { body: RAPIER.RigidBody; collider: RAPIER.Collider } {
    const rbDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(x, y, z)
      .setLinearDamping(0.35)
      .setAngularDamping(0.5);
    const body = this.world.createRigidBody(rbDesc);
    const colDesc = RAPIER.ColliderDesc.cuboid(hx, hy, hz)
      .setMass(mass)
      .setFriction(0.6)
      .setRestitution(0.2)
      .setCollisionGroups(
        makeGroups(COL_PROP, COL_WORLD | COL_PLAYER | COL_VEHICLE | COL_PROP)
      );
    const collider = this.world.createCollider(colDesc, body);
    return { body, collider };
  }

  /**
   * Raycast strictly against static world geometry for spring-arm camera collision.
   */
  public raycastWorld(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist: number
  ): number | null {
    const ray = new RAPIER.Ray(
      { x: origin.x, y: origin.y, z: origin.z },
      { x: dir.x, y: dir.y, z: dir.z }
    );
    const hit = this.world.castRay(
      ray,
      maxDist,
      true,
      undefined,
      makeGroups(0xffff, COL_WORLD)
    );
    return hit ? hit.timeOfImpact : null;
  }
}
