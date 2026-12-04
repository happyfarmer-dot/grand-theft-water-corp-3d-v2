export type QualityTier = 'auto' | 'high' | 'medium' | 'low';
export type EffectiveQuality = 'high' | 'medium' | 'low';
export type SteerMode = 'buttons' | 'joystick';

export interface GameSettings {
  quality: QualityTier;
  steerMode: SteerMode;
  cameraSensitivity: number;
  forceTouchUI: boolean;
  muted: boolean;
  showTelemetry: boolean;
}

export interface InputState {
  // Normalized movement [-1..1], +Y is forward, +X is right
  moveX: number;
  moveY: number;
  // Camera look deltas accumulated per frame (radians)
  camDeltaX: number;
  camDeltaY: number;
  // On-foot actions
  sprint: boolean;
  jumpPressed: boolean;
  attackHeld: boolean;
  attackPressed: boolean;
  aimHeld: boolean;
  interactPressed: boolean;
  // Driving actions
  gas: number;        // 0..1
  brake: number;      // 0..1
  steer: number;      // -1 (right) .. +1 (left) for Rapier steering
  handbrake: boolean;
  hornPressed: boolean;
  hornHeld: boolean;
}

export type VehicleType =
  | 'taxi'
  | 'water_tanker'
  | 'pickup'
  | 'forklift'
  | 'police'
  | 'sports';

export interface VehicleSpec {
  id: string;
  type: VehicleType;
  name: string;
  modelKey: string;
  scale: number;
  spawnPos: [number, number, number];
  spawnYaw: number;
  chassisHalfExtents: [number, number, number];
  mass: number;
  engineForce: number;
  brakeForce: number;
  maxSpeedKmh: number;
  maxSteer: number;
  suspensionRest: number;
  suspensionStiffness: number;
  wheelRadius: number;
  frictionSlip: number;
  driftFrictionSlip: number;
  tintColor?: number;
  hasSiren?: boolean;
  radarColor: string;
}

export interface RadarVehicleBlip {
  x: number;
  z: number;
  color: string;
  isCurrent: boolean;
}

export interface TelemetryStats {
  fps: number;
  drawCalls: number;
  triangles: number;
  effectiveQuality: EffectiveQuality;
}
