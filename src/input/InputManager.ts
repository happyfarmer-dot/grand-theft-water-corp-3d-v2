import type { InputState, SteerMode } from '../types';
import { MobileTouchController } from './MobileTouchController';

export class InputManager {
  public readonly touch: MobileTouchController;
  private keys = new Set<string>();

  private mouseDeltaX = 0;
  private mouseDeltaY = 0;
  private isRightMouseDrag = false;
  private lastMouseX = 0;
  private lastMouseY = 0;

  private jumpQueued = false;
  private attackQueued = false;
  private interactQueued = false;
  private hornQueued = false;
  private mouseLeftHeld = false;
  private mouseRightHeld = false;

  private sensitivity = 1.0;
  private pointerLockEnabled = false;
  private canvas: HTMLCanvasElement;

  private onCycleCamera?: () => void;
  private onToggleSettings?: () => void;
  private onFirstGesture?: () => void;

  constructor(
    canvas: HTMLCanvasElement,
    callbacks: {
      onCycleCamera?: () => void;
      onToggleSettings?: () => void;
      onFirstGesture?: () => void;
    }
  ) {
    this.canvas = canvas;
    this.onCycleCamera = callbacks.onCycleCamera;
    this.onToggleSettings = callbacks.onToggleSettings;
    this.onFirstGesture = callbacks.onFirstGesture;

    this.touch = new MobileTouchController(this.onFirstGesture);
    const autoTouch = navigator.maxTouchPoints > 0 || window.innerWidth <= 1024;
    this.touch.setVisible(autoTouch);

    this.bindDesktopEvents();
  }

  public setDrivingMode(driving: boolean): void {
    this.touch.setDrivingMode(driving);
  }

  public setSteerMode(mode: SteerMode): void {
    this.touch.setSteerMode(mode);
  }

  public setSensitivity(val: number): void {
    this.sensitivity = val;
    this.touch.setSensitivity(val);
  }

  public setTouchVisible(visible: boolean): void {
    this.touch.setVisible(visible);
  }

  public setNearVehicle(near: boolean, name?: string): void {
    this.touch.setNearVehicle(near, name);
  }

  public isPointerLocked(): boolean {
    return this.pointerLockEnabled;
  }

  private bindDesktopEvents(): void {
    window.addEventListener('keydown', (e) => {
      this.onFirstGesture?.();
      if (!this.keys.has(e.code)) {
        if (e.code === 'Space') this.jumpQueued = true;
        if (e.code === 'KeyF' || e.code === 'Enter') this.interactQueued = true;
        if (e.code === 'KeyH') this.hornQueued = true;
        if (e.code === 'KeyV' || e.code === 'KeyC') this.onCycleCamera?.();
        if (e.code === 'Escape') this.onToggleSettings?.();
      }
      this.keys.add(e.code);
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouseLeftHeld = false;
      this.mouseRightHeld = false;
      this.isRightMouseDrag = false;
    });

    document.addEventListener('pointerlockchange', () => {
      this.pointerLockEnabled = document.pointerLockElement === this.canvas;
      document.body.classList.toggle('pointer-locked', this.pointerLockEnabled);
    });

    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    this.canvas.addEventListener('mousedown', (e) => {
      this.onFirstGesture?.();
      if (e.button === 0) {
        this.mouseLeftHeld = true;
        this.attackQueued = true;
        // Request desktop pointer lock for true 360° GTA camera when clicking canvas
        if (
          navigator.maxTouchPoints === 0 &&
          !this.pointerLockEnabled &&
          document.getElementById('settings-modal')?.classList.contains('open') !== true
        ) {
          this.canvas.requestPointerLock?.();
        }
      } else if (e.button === 2) {
        this.mouseRightHeld = true;
        this.isRightMouseDrag = true;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouseLeftHeld = false;
      if (e.button === 2) {
        this.mouseRightHeld = false;
        this.isRightMouseDrag = false;
      }
    });

    window.addEventListener('mousemove', (e) => {
      const scale = 0.0028 * this.sensitivity;
      if (this.pointerLockEnabled) {
        this.mouseDeltaX += e.movementX * scale;
        this.mouseDeltaY += e.movementY * scale;
      } else if (this.isRightMouseDrag) {
        const dx = e.clientX - this.lastMouseX;
        const dy = e.clientY - this.lastMouseY;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
        this.mouseDeltaX += dx * scale * 1.4;
        this.mouseDeltaY += dy * scale * 1.4;
      }
    });
  }

  public poll(): InputState {
    const t = this.touch.consumeSnapshot();

    const kbX =
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    const kbY =
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);

    let moveX = Math.abs(t.moveX) > 0.05 ? t.moveX : kbX;
    let moveY = Math.abs(t.moveY) > 0.05 ? t.moveY : kbY;
    const len = Math.hypot(moveX, moveY);
    if (len > 1) {
      moveX /= len;
      moveY /= len;
    }

    const kbGas = this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0;
    const kbBrake = this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0;
    const kbSteer =
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0) -
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0);

    const state: InputState = {
      moveX,
      moveY,
      camDeltaX: this.mouseDeltaX + t.camDeltaX,
      camDeltaY: this.mouseDeltaY + t.camDeltaY,
      sprint:
        this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || t.sprint,
      jumpPressed: this.jumpQueued || t.jumpPressed,
      attackHeld: this.mouseLeftHeld || t.attackHeld,
      attackPressed: this.attackQueued || t.attackPressed,
      aimHeld: this.mouseRightHeld || t.aimHeld,
      interactPressed: this.interactQueued || t.interactPressed,
      gas: Math.max(kbGas, t.gas),
      brake: Math.max(kbBrake, t.brake),
      steer: Math.abs(t.steer) > 0.05 ? t.steer : kbSteer,
      handbrake: this.keys.has('Space') || t.handbrake,
      hornPressed: this.hornQueued || t.hornPressed,
      hornHeld: this.keys.has('KeyH') || t.hornHeld,
    };

    // Clear accumulated frame deltas and one-shots
    this.mouseDeltaX = 0;
    this.mouseDeltaY = 0;
    this.jumpQueued = false;
    this.attackQueued = false;
    this.interactQueued = false;
    this.hornQueued = false;

    return state;
  }
}
