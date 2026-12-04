import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { AssetManager } from '../engine/AssetManager';
import type { PhysicsWorld } from '../engine/PhysicsWorld';

interface GlassPane {
  mesh: THREE.Mesh;
  collider: RAPIER.Collider;
  pos: THREE.Vector3;
  broken: boolean;
}

interface DynamicProp {
  mesh: THREE.Object3D;
  body: RAPIER.RigidBody;
}

interface ShardParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  age: number;
}

export class WorldBuilder {
  public readonly glassPanes: GlassPane[] = [];
  public readonly dynamicProps: DynamicProp[] = [];
  public readonly repairZone = new THREE.Vector3(-42, 0, 32);
  public readonly elevatorZone = new THREE.Vector3(0, 0, -24);

  private readonly MAX_SHARDS = 120;
  private shardPool: ShardParticle[] = [];
  private shardCursor = 0;
  private shardMesh: THREE.InstancedMesh;
  private readonly _dummy = new THREE.Object3D();

  private repairRing!: THREE.Mesh;
  private elevatorRing!: THREE.Mesh;
  private waterSurface!: THREE.Mesh;

  constructor(
    private scene: THREE.Scene,
    private physics: PhysicsWorld,
    private assets: AssetManager
  ) {
    // Pooled glass shatter shards (zero GC)
    const shardGeo = new THREE.TetrahedronGeometry(0.24, 0);
    const shardMat = new THREE.MeshStandardMaterial({
      color: 0x67e8f9,
      roughness: 0.1,
      metalness: 0.3,
      transparent: true,
      opacity: 0.85,
    });
    this.shardMesh = new THREE.InstancedMesh(shardGeo, shardMat, this.MAX_SHARDS);
    this.shardMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.shardMesh.frustumCulled = false;
    for (let i = 0; i < this.MAX_SHARDS; i++) {
      this.shardPool.push({
        active: false,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        age: 0,
      });
      this._dummy.position.set(0, -100, 0);
      this._dummy.scale.setScalar(0.0001);
      this._dummy.updateMatrix();
      this.shardMesh.setMatrixAt(i, this._dummy.matrix);
    }
    this.scene.add(this.shardMesh);

    this.buildGroundAndBoulevards();
    this.buildWaterCorpHQ();
    this.buildOutdoorYardAndRamps();
    this.buildRepairGarage();
    this.buildCitySkylineAndBoulevardProps();
    this.buildDynamicStreetProps();
  }

  private buildGroundAndBoulevards(): void {
    // Infinite-feel 260m x 260m flat ground collider
    this.physics.addStaticBox(0, -0.5, 0, 132, 0.5, 132, 1.0);

    // High-resolution procedural Taiwan Street & Water Corp Campus Canvas Texture
    const mapCanvas = document.createElement('canvas');
    mapCanvas.width = 2048;
    mapCanvas.height = 2048;
    const ctx = mapCanvas.getContext('2d')!;

    // Base warm concrete/sidewalk canvas
    ctx.fillStyle = '#c8c2b6';
    ctx.fillRect(0, 0, 2048, 2048);

    // Subtle concrete paver grid
    ctx.strokeStyle = 'rgba(0,0,0,0.06)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 2048; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 2048);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(2048, i);
      ctx.stroke();
    }

    // Helper: world (-130..130) -> canvas (0..2048)
    const toPx = (w: number) => ((w + 130) / 260) * 2048;
    const toLen = (len: number) => (len / 260) * 2048;

    // 1. Perimeter 4-lane Taiwanese Asphalt Boulevard Ring (x = ±68, z = ±68, width = 20m)
    const drawRoadRect = (x: number, z: number, w: number, h: number) => {
      ctx.fillStyle = '#2d333d';
      ctx.fillRect(toPx(x), toPx(z), toLen(w), toLen(h));
    };
    drawRoadRect(-78, -78, 156, 22); // North Avenue (z: -78..-56)
    drawRoadRect(-78, 56, 156, 22);  // South Main Blvd (z: 56..78)
    drawRoadRect(-78, -78, 22, 156); // West Avenue (x: -78..-56)
    drawRoadRect(56, -78, 22, 156);  // East Avenue (x: 56..78)

    // Boulevard Yellow Double Center Lines
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 5;
    const drawDoubleYellowH = (zCenter: number) => {
      const y = toPx(zCenter);
      ctx.beginPath();
      ctx.moveTo(toPx(-56), y - 4);
      ctx.lineTo(toPx(56), y - 4);
      ctx.moveTo(toPx(-56), y + 4);
      ctx.lineTo(toPx(56), y + 4);
      ctx.stroke();
    };
    const drawDoubleYellowV = (xCenter: number) => {
      const x = toPx(xCenter);
      ctx.beginPath();
      ctx.moveTo(x - 4, toPx(-56));
      ctx.lineTo(x - 4, toPx(56));
      ctx.moveTo(x + 4, toPx(-56));
      ctx.lineTo(x + 4, toPx(56));
      ctx.stroke();
    };
    drawDoubleYellowH(-67);
    drawDoubleYellowH(67);
    drawDoubleYellowV(-67);
    drawDoubleYellowV(67);

    // White Dashed Lane Lines
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 3;
    ctx.setLineDash([18, 18]);
    [-72.5, -61.5, 61.5, 72.5].forEach((z) => {
      ctx.beginPath();
      ctx.moveTo(toPx(-56), toPx(z));
      ctx.lineTo(toPx(56), toPx(z));
      ctx.stroke();
    });
    [-72.5, -61.5, 61.5, 72.5].forEach((x) => {
      ctx.beginPath();
      ctx.moveTo(toPx(x), toPx(-56));
      ctx.lineTo(toPx(x), toPx(56));
      ctx.stroke();
    });
    ctx.setLineDash([]);

    // Taiwanese Crosswalks at all 4 intersections & front gate
    ctx.fillStyle = 'rgba(248,250,252,0.9)';
    for (let s = -9; s <= 9; s += 2.2) {
      ctx.fillRect(toPx(s - 0.5), toPx(57), toLen(1.1), toLen(20)); // Front crosswalk
      ctx.fillRect(toPx(-55), toPx(67 + s - 0.5), toLen(4), toLen(1.1));
      ctx.fillRect(toPx(51), toPx(67 + s - 0.5), toLen(4), toLen(1.1));
    }

    // Yellow Grid Box (台灣黃網線) at Water Corp Main Driveway Exit
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 4;
    ctx.strokeRect(toPx(-11), toPx(57), toLen(22), toLen(10));
    for (let d = -10; d <= 20; d += 3.5) {
      ctx.beginPath();
      ctx.moveTo(toPx(Math.max(-11, -11 + d)), toPx(57));
      ctx.lineTo(toPx(Math.min(11, -11 + d + 10)), toPx(67));
      ctx.stroke();
    }

    // 2. Water Corp Outdoor Utility Asphalt Plaza (x: -50..50, z: 2..54)
    ctx.fillStyle = '#475569';
    ctx.fillRect(toPx(-50), toPx(2), toLen(100), toLen(52));
    // Parking bay markings
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 3;
    for (let px = -30; px <= 30; px += 8) {
      ctx.strokeRect(toPx(px), toPx(12), toLen(6), toLen(10));
    }

    // 3. 1F Water Corp Indoor Polished Tile Lobby (x: -26..26, z: -38..2)
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(toPx(-26), toPx(-38), toLen(52), toLen(40));
    for (let gx = -26; gx < 26; gx += 4) {
      for (let gz = -38; gz < 2; gz += 4) {
        if ((Math.floor(gx / 4) + Math.floor(gz / 4)) % 2 === 0) {
          ctx.fillStyle = '#cbd5e1';
          ctx.fillRect(toPx(gx), toPx(gz), toLen(4), toLen(4));
        }
      }
    }
    // Blue welcome carpet strip from glass entrance to elevator
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(toPx(-4.5), toPx(-28), toLen(9), toLen(30));

    const groundTex = new THREE.CanvasTexture(mapCanvas);
    groundTex.colorSpace = THREE.SRGBColorSpace;
    groundTex.anisotropy = 8;

    const groundMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(260, 260),
      new THREE.MeshStandardMaterial({
        map: groundTex,
        roughness: 0.78,
        metalness: 0.04,
      })
    );
    groundMesh.rotation.x = -Math.PI / 2;
    groundMesh.receiveShadow = true;
    this.scene.add(groundMesh);

    // Perimeter city boundary guardrails at ±124m
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.75,
    });
    const addBoundary = (
      x: number,
      z: number,
      w: number,
      d: number
    ) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 2.2, d), wallMat);
      m.position.set(x, 1.1, z);
      m.receiveShadow = true;
      this.scene.add(m);
      this.physics.addStaticBox(x, 2.0, z, w / 2, 2.0, d / 2);
    };
    addBoundary(0, -124, 248, 1.5);
    addBoundary(0, 124, 248, 1.5);
    addBoundary(-124, 0, 1.5, 248);
    addBoundary(124, 0, 1.5, 248);
  }

  private buildWaterCorpHQ(): void {
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.65,
    });
    const blueAccentMat = new THREE.MeshStandardMaterial({
      color: 0x0284c7,
      roughness: 0.35,
      metalness: 0.25,
    });
    const roofMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.8,
    });

    const addWall = (
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
      mat: THREE.Material = wallMat
    ) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      m.receiveShadow = true;
      this.scene.add(m);
      this.physics.addStaticBox(x, y, z, w / 2, h / 2, d / 2);
    };

    // 1F Lobby Outer Shell (x: -26..26, z: -38..2, ceiling height 8m)
    addWall(0, 4, -38, 52, 8, 1.4);          // Back North wall
    addWall(-26, 4, -18, 1.4, 8, 40);        // West wall
    addWall(26, 4, -18, 1.4, 8, 40);         // East wall
    addWall(-18.5, 4, 2, 15, 8, 1.4, blueAccentMat); // Front-left pillar wall
    addWall(18.5, 4, 2, 15, 8, 1.4, blueAccentMat);  // Front-right pillar wall
    addWall(0, 6.9, 2, 22, 2.2, 1.6, blueAccentMat); // Front lintel above glass doors

    // Upper 2F + RF Architectural Facade Block (visually grand HQ building, 18m tall!)
    const upperBlock = new THREE.Mesh(
      new THREE.BoxGeometry(53.2, 10.5, 41.2),
      new THREE.MeshStandardMaterial({
        color: 0xdbeafe,
        roughness: 0.45,
        metalness: 0.2,
      })
    );
    upperBlock.position.set(0, 13.25, -18);
    upperBlock.castShadow = true;
    upperBlock.receiveShadow = true;
    this.scene.add(upperBlock);

    // Decorative 2F reflective blue ribbon windows along front facade
    const windowStrip = new THREE.Mesh(
      new THREE.BoxGeometry(53.5, 3.6, 41.5),
      new THREE.MeshStandardMaterial({
        color: 0x0ea5e9,
        roughness: 0.12,
        metalness: 0.78,
      })
    );
    windowStrip.position.set(0, 13.4, -18);
    this.scene.add(windowStrip);

    // Rooftop helipad accent ring (visual preview of RF zone!)
    const roofSlab = new THREE.Mesh(new THREE.BoxGeometry(54, 0.8, 42), roofMat);
    roofSlab.position.set(0, 18.8, -18);
    this.scene.add(roofSlab);

    // Giant Iconic Blue Water Tower on the West Roof Corner
    const waterTank = this.assets.cloneStatic('ind_tank_large');
    waterTank.scale.setScalar(5.5);
    waterTank.position.set(-16, 19.2, -26);
    this.scene.add(waterTank);

    // 6 Smashable Floor-to-Ceiling Glass Doors at z = 2 (x = -9.5..+9.5)
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x67e8f9,
      roughness: 0.08,
      metalness: 0.35,
      transparent: true,
      opacity: 0.46,
    });
    for (let i = 0; i < 6; i++) {
      const gx = -9.25 + i * 3.7;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(3.55, 5.7, 0.22), glassMat);
      mesh.position.set(gx, 2.85, 2.0);
      mesh.castShadow = false;
      this.scene.add(mesh);
      const collider = this.physics.addStaticBox(gx, 2.85, 2.0, 1.77, 2.85, 0.14);
      this.glassPanes.push({
        mesh,
        collider,
        pos: new THREE.Vector3(gx, 2.85, 2.0),
        broken: false,
      });
    }

    // High-Res Custom Taiwan Water Corp Exterior Marquee Sign
    this.addBillboardSign(
      24,
      4.4,
      [0, 9.2, 2.8],
      0,
      (ctx) => {
        ctx.fillStyle = '#0369a1';
        ctx.fillRect(0, 0, 1024, 256);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 14;
        ctx.strokeRect(10, 10, 1004, 236);
        ctx.fillStyle = '#ffffff';
        ctx.font = '900 56px "Noto Sans TC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('💧 台灣自來水公司・罪惡營業處', 512, 118);
        ctx.fillStyle = '#facc15';
        ctx.font = '700 36px "Chakra Petch", monospace';
        ctx.fillText('GRAND THEFT WATER CORP. v2.0 HQ', 512, 198);
      }
    );

    // Interior Lobby Parody Slogan Poster
    this.addBillboardSign(
      14,
      4.2,
      [0, 4.8, -37.1],
      0,
      (ctx) => {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, 1024, 320);
        ctx.strokeStyle = '#00e5ff';
        ctx.lineWidth = 10;
        ctx.strokeRect(12, 12, 1000, 296);
        ctx.fillStyle = '#38bdf8';
        ctx.font = '900 54px "Noto Sans TC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('【營業處嚴正公告】', 512, 85);
        ctx.fillStyle = '#ffffff';
        ctx.font = '900 44px "Noto Sans TC", sans-serif';
        ctx.fillText('嚴禁開小黃或高壓水車直接撞破一樓玻璃門！', 512, 175);
        ctx.fillStyle = '#facc15';
        ctx.font = '700 34px "Noto Sans TC", sans-serif';
        ctx.fillText('🛗 電梯直達 2F 科長室＆頂樓停機坪（M2 開放）', 512, 255);
      }
    );

    // 1F Lobby Service Counter & CC0 Office Furniture
    addWall(-14, 0.75, -8, 12, 1.5, 1.3, blueAccentMat);

    const deskCoords: [number, number, number][] = [
      [-16, -20, 0],
      [-16, -28, 0],
      [14, -12, Math.PI],
      [14, -20, Math.PI],
      [14, -28, Math.PI],
    ];
    for (const [dx, dz, rotY] of deskCoords) {
      const desk = this.assets.cloneStatic('furn_desk');
      desk.scale.setScalar(2.6);
      desk.position.set(dx, 0, dz);
      desk.rotation.y = rotY;
      this.scene.add(desk);
      this.physics.addStaticBox(dx, 0.55, dz, 1.1, 0.55, 0.8);

      const monitor = this.assets.cloneStatic('furn_screen');
      monitor.scale.setScalar(2.6);
      monitor.position.set(dx, 1.0, dz);
      monitor.rotation.y = rotY;
      this.scene.add(monitor);

      const chair = this.assets.cloneStatic('furn_chair');
      chair.scale.setScalar(2.5);
      chair.position.set(dx, 0, dz + (rotY === 0 ? -1.4 : 1.4));
      chair.rotation.y = rotY;
      this.scene.add(chair);
    }

    // Glowing Elevator Corona Beacon inside Lobby (M2 Vertical Teleport Anchor)
    this.elevatorRing = new THREE.Mesh(
      new THREE.RingGeometry(1.5, 2.05, 32),
      new THREE.MeshBasicMaterial({
        color: 0x00e5ff,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
      })
    );
    this.elevatorRing.rotation.x = -Math.PI / 2;
    this.elevatorRing.position.set(this.elevatorZone.x, 0.08, this.elevatorZone.z);
    this.scene.add(this.elevatorRing);
  }

  private buildOutdoorYardAndRamps(): void {
    // 1. Two GTA Golden-Black Hazard-Striped Stunt Jump Ramps (flush entry lip!)
    const rc = document.createElement('canvas');
    rc.width = 256;
    rc.height = 512;
    const rctx = rc.getContext('2d')!;
    rctx.fillStyle = '#f59e0b';
    rctx.fillRect(0, 0, 256, 512);
    rctx.fillStyle = '#0f172a';
    for (let y = 0; y < 512; y += 64) {
      rctx.fillRect(0, y, 28, 32);
      rctx.fillRect(228, y, 28, 32);
    }
    // Center boost chevrons
    rctx.strokeStyle = '#fef08a';
    rctx.lineWidth = 14;
    for (let y = 90; y <= 430; y += 110) {
      rctx.beginPath();
      rctx.moveTo(64, y + 36);
      rctx.lineTo(128, y - 16);
      rctx.lineTo(192, y + 36);
      rctx.stroke();
    }
    const rampTex = new THREE.CanvasTexture(rc);
    rampTex.colorSpace = THREE.SRGBColorSpace;
    const rampMat = new THREE.MeshStandardMaterial({
      map: rampTex,
      roughness: 0.5,
      metalness: 0.15,
    });
    const addStuntRamp = (x: number, z: number, yaw: number) => {
      const rampW = 7.6;
      const rampH = 0.42;
      const rampLen = 12.6;
      const pitchAngle = -0.22; // ~12.6° smooth GTA stunt launch
      const q = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(pitchAngle, yaw, 0, 'YXZ')
      );
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(rampW, rampH, rampLen),
        rampMat
      );
      mesh.position.set(x, 1.02, z);
      mesh.quaternion.copy(q);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.scene.add(mesh);

      this.physics.addStaticBox(
        x,
        1.02,
        z,
        rampW / 2,
        rampH / 2,
        rampLen / 2,
        0.95,
        q
      );
    };
    addStuntRamp(0, 38, 0);          // Central stunt ramp launching South over plaza!
    addStuntRamp(36, 22, Math.PI * 0.5); // Side stunt ramp toward East Blvd!

    // 2. Decorative Sunlit Water Reservoir Pool (East Yard)
    const poolRimMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.7,
    });
    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(7.2, 7.6, 0.7, 24),
      poolRimMat
    );
    rim.position.set(32, 0.35, 38);
    rim.receiveShadow = true;
    this.scene.add(rim);

    this.waterSurface = new THREE.Mesh(
      new THREE.CircleGeometry(6.6, 24),
      new THREE.MeshStandardMaterial({
        color: 0x06b6d4,
        roughness: 0.12,
        metalness: 0.35,
      })
    );
    this.waterSurface.rotation.x = -Math.PI / 2;
    this.waterSurface.position.set(32, 0.72, 38);
    this.scene.add(this.waterSurface);

    // 3. Industrial Shipping Containers & Water Storage Tanks (West Yard)
    const containerA = this.assets.cloneStatic('ind_container_a');
    containerA.scale.setScalar(2.6);
    containerA.position.set(-34, 0, 12);
    this.scene.add(containerA);
    this.physics.addStaticBox(-34, 2.2, 12, 2.6, 2.2, 4.0);

    const containerB = this.assets.cloneStatic('ind_container_b');
    containerB.scale.setScalar(2.6);
    containerB.position.set(-34, 0, -4);
    containerB.rotation.y = Math.PI * 0.5;
    this.scene.add(containerB);
    this.physics.addStaticBox(-34, 2.2, -4, 4.0, 2.2, 2.6);

    const yardTank = this.assets.cloneStatic('ind_tank_large');
    yardTank.scale.setScalar(4.8);
    yardTank.position.set(38, 0, -14);
    this.scene.add(yardTank);
    this.physics.addStaticBox(38, 3.8, -14, 4.6, 3.8, 4.6);
  }

  private buildRepairGarage(): void {
    // 【阿明水電行・噴漆改裝廠 (Pay'n'Spray)】 Drive-Through Instant Repair Arch!
    const gx = this.repairZone.x;
    const gz = this.repairZone.z;
    const pillarMat = new THREE.MeshStandardMaterial({
      color: 0xea580c,
      roughness: 0.45,
      metalness: 0.25,
    });
    const addArchPart = (
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number
    ) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), pillarMat);
      m.position.set(x, y, z);
      m.castShadow = true;
      m.receiveShadow = true;
      this.scene.add(m);
      this.physics.addStaticBox(x, y, z, w / 2, h / 2, d / 2);
    };
    addArchPart(gx - 5.2, 3.2, gz, 1.2, 6.4, 9.0);
    addArchPart(gx + 5.2, 3.2, gz, 1.2, 6.4, 9.0);
    addArchPart(gx, 6.2, gz, 11.6, 1.2, 9.4);

    this.addBillboardSign(
      11.2,
      2.4,
      [gx, 7.6, gz + 4.8],
      0,
      (ctx) => {
        ctx.fillStyle = '#c2410c';
        ctx.fillRect(0, 0, 1024, 256);
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 12;
        ctx.strokeRect(10, 10, 1004, 236);
        ctx.fillStyle = '#fef08a';
        ctx.font = '900 70px "Noto Sans TC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('🔧 阿明水電・噴漆改裝廠', 512, 118);
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 40px "Noto Sans TC", sans-serif';
        ctx.fillText('開車駛入即刻免費修車翻新（PAY N SPRAY）', 512, 198);
      }
    );

    this.repairRing = new THREE.Mesh(
      new THREE.RingGeometry(2.6, 3.4, 32),
      new THREE.MeshBasicMaterial({
        color: 0x22c55e,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
      })
    );
    this.repairRing.rotation.x = -Math.PI / 2;
    this.repairRing.position.set(gx, 0.08, gz);
    this.scene.add(this.repairRing);
  }

  private buildCitySkylineAndBoulevardProps(): void {
    // Ring the outer blocks (beyond the ±78m boulevards) with CC0 Commercial Skyscrapers & Shops!
    const commercialKeys = [
      'bldg_sky_a',
      'bldg_sky_b',
      'bldg_sky_c',
      'bldg_a',
      'bldg_c',
      'bldg_f',
      'bldg_h',
      'bldg_l',
    ];

    const placements: [number, number, number, number][] = [];
    // South skyline row (z = 96)
    for (let x = -96; x <= 96; x += 24) {
      placements.push([x, 96, Math.PI, 8.8]);
    }
    // North skyline row (z = -96)
    for (let x = -96; x <= 96; x += 24) {
      placements.push([x, -96, 0, 9.2]);
    }
    // East & West skyline columns (x = ±96)
    for (let z = -72; z <= 72; z += 24) {
      placements.push([-96, z, Math.PI * 0.5, 8.8]);
      placements.push([96, z, -Math.PI * 0.5, 8.8]);
    }

    placements.forEach(([x, z, rotY, scale], idx) => {
      const key = commercialKeys[idx % commercialKeys.length];
      const bldg = this.assets.cloneStatic(key);
      bldg.scale.setScalar(scale);
      bldg.position.set(x, 0, z);
      bldg.rotation.y = rotY;
      this.scene.add(bldg);
      this.physics.addStaticBox(x, 12, z, 7.2, 12, 7.2);
    });

    // Iconic Golden Afternoon Palm Trees along the Boulevards
    const palmCoords: [number, number][] = [];
    for (let x = -52; x <= 52; x += 18) {
      if (Math.abs(x) < 12) continue; // Keep main Water Corp driveway wide open
      palmCoords.push([x, 53.5]);
      palmCoords.push([x, 81.5]);
      palmCoords.push([x, -53.5]);
      palmCoords.push([x, -81.5]);
    }
    for (let z = -44; z <= 44; z += 22) {
      palmCoords.push([-53.5, z]);
      palmCoords.push([53.5, z]);
    }
    palmCoords.forEach(([px, pz], i) => {
      const palm = this.assets.cloneStatic(
        i % 2 === 0 ? 'palm_straight' : 'palm_bend'
      );
      palm.scale.setScalar(1.65 + (i % 3) * 0.22);
      palm.position.set(px, 0, pz);
      palm.rotation.y = i * 1.1;
      this.scene.add(palm);
      this.physics.addStaticBox(px, 2.5, pz, 0.45, 2.5, 0.45);
    });

    // Curved Boulevard Street Lamps
    const lampCoords: [number, number, number][] = [
      [-32, 55, 0],
      [32, 55, 0],
      [-32, -55, Math.PI],
      [32, -55, Math.PI],
      [-55, 24, Math.PI * 0.5],
      [55, 24, -Math.PI * 0.5],
      [-55, -24, Math.PI * 0.5],
      [55, -24, -Math.PI * 0.5],
    ];
    for (const [lx, lz, rotY] of lampCoords) {
      const lamp = this.assets.cloneStatic('street_lamp');
      lamp.scale.setScalar(4.2);
      lamp.position.set(lx, 0, lz);
      lamp.rotation.y = rotY;
      this.scene.add(lamp);
    }
  }

  private buildDynamicStreetProps(): void {
    // Scatter smashable physics traffic cones & cardboard crates to test Rapier collisions!
    const propCoords: { key: string; x: number; z: number; scale: number; half: [number, number, number]; mass: number }[] = [];
    for (let i = 0; i < 8; i++) {
      propCoords.push({
        key: 'prop_cone',
        x: -12 + i * 3.4,
        z: 10.5,
        scale: 1.0,
        half: [0.35, 0.45, 0.35],
        mass: 5,
      });
    }
    for (let i = 0; i < 6; i++) {
      propCoords.push({
        key: 'prop_box',
        x: -18 + i * 2.2,
        z: 28,
        scale: 1.1,
        half: [0.55, 0.55, 0.55],
        mass: 12,
      });
    }
    for (const p of propCoords) {
      const wrapper = new THREE.Group();
      const child = this.assets.cloneStatic(p.key);
      child.scale.setScalar(p.scale);
      child.position.y = -p.half[1];
      wrapper.add(child);
      wrapper.position.set(p.x, p.half[1] + 0.02, p.z);
      this.scene.add(wrapper);
      const { body } = this.physics.addDynamicBox(
        p.x,
        p.half[1] + 0.02,
        p.z,
        p.half[0],
        p.half[1],
        p.half[2],
        p.mass
      );
      this.dynamicProps.push({ mesh: wrapper, body });
    }
  }

  private addBillboardSign(
    w: number,
    h: number,
    pos: [number, number, number],
    rotY: number,
    drawFn: (ctx: CanvasRenderingContext2D) => void
  ): void {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 256;
    drawFn(c.getContext('2d')!);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })
    );
    mesh.position.set(...pos);
    mesh.rotation.y = rotY;
    this.scene.add(mesh);
  }

  /**
   * Check if a fast-moving vehicle or player melee strike shatters any floor-to-ceiling glass door!
   */
  public checkGlassImpact(
    pos: THREE.Vector3,
    radius: number,
    impulseDir?: THREE.Vector3
  ): number {
    let brokenCount = 0;
    for (const pane of this.glassPanes) {
      if (pane.broken) continue;
      if (
        Math.hypot(pos.x - pane.pos.x, pos.z - pane.pos.z) <= radius &&
        Math.abs(pos.y - pane.pos.y) <= 3.5
      ) {
        pane.broken = true;
        pane.mesh.visible = false;
        pane.collider.setEnabled(false);
        brokenCount++;
        this.spawnGlassBurst(pane.pos, impulseDir);
      }
    }
    return brokenCount;
  }

  public resetGlassDoors(): void {
    for (const pane of this.glassPanes) {
      pane.broken = false;
      pane.mesh.visible = true;
      pane.collider.setEnabled(true);
    }
  }

  private spawnGlassBurst(origin: THREE.Vector3, dir?: THREE.Vector3): void {
    const dx = dir ? dir.x * 7 : 0;
    const dz = dir ? dir.z * 7 : 0;
    for (let i = 0; i < 24; i++) {
      const s = this.shardPool[this.shardCursor];
      this.shardCursor = (this.shardCursor + 1) % this.MAX_SHARDS;
      s.active = true;
      s.x = origin.x + (Math.random() - 0.5) * 3.0;
      s.y = 0.8 + Math.random() * 4.2;
      s.z = origin.z + (Math.random() - 0.5) * 0.6;
      s.vx = dx + (Math.random() - 0.5) * 9;
      s.vy = 2 + Math.random() * 6;
      s.vz = dz + (Math.random() - 0.5) * 9;
      s.rx = Math.random() * 6;
      s.ry = Math.random() * 6;
      s.age = 0;
    }
  }

  public update(dt: number, elapsed: number): void {
    // Sync dynamic physics props (cones, boxes)
    for (const prop of this.dynamicProps) {
      const t = prop.body.translation();
      const r = prop.body.rotation();
      prop.mesh.position.set(t.x, t.y, t.z);
      prop.mesh.quaternion.set(r.x, r.y, r.z, r.w);
    }

    // Pulse interactive beacons
    const pulse = 1 + Math.sin(elapsed * 4.2) * 0.08;
    this.repairRing.scale.setScalar(pulse);
    this.elevatorRing.scale.setScalar(pulse);

    // Subtle shimmer on water reservoir
    if (this.waterSurface) {
      this.waterSurface.position.y = 0.71 + Math.sin(elapsed * 2.5) * 0.03;
    }

    // Update glass shatter shards
    let dirty = false;
    for (let i = 0; i < this.MAX_SHARDS; i++) {
      const s = this.shardPool[i];
      if (!s.active) continue;
      dirty = true;
      s.age += dt;
      if (s.age > 2.2) {
        s.active = false;
        this._dummy.position.set(0, -100, 0);
        this._dummy.scale.setScalar(0.0001);
        this._dummy.updateMatrix();
        this.shardMesh.setMatrixAt(i, this._dummy.matrix);
        continue;
      }
      s.vy -= 22 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      if (s.y < 0.12) {
        s.y = 0.12;
        s.vy *= -0.35;
        s.vx *= 0.72;
        s.vz *= 0.72;
      }
      s.rx += dt * 7;
      s.ry += dt * 5;
      const scale = Math.max(0.01, 1 - s.age / 2.2);
      this._dummy.position.set(s.x, s.y, s.z);
      this._dummy.rotation.set(s.rx, s.ry, 0);
      this._dummy.scale.setScalar(scale);
      this._dummy.updateMatrix();
      this.shardMesh.setMatrixAt(i, this._dummy.matrix);
    }
    if (dirty) {
      this.shardMesh.instanceMatrix.needsUpdate = true;
    }
  }
}
