import type { SteerMode } from '../types';

export interface TouchInputSnapshot {
  moveX: number;
  moveY: number;
  sprint: boolean;
  camDeltaX: number;
  camDeltaY: number;
  jumpPressed: boolean;
  attackHeld: boolean;
  attackPressed: boolean;
  aimHeld: boolean;
  interactPressed: boolean;
  gas: number;
  brake: number;
  steer: number;
  handbrake: boolean;
  hornPressed: boolean;
  hornHeld: boolean;
}

export class MobileTouchController {
  private rootEl: HTMLElement;
  private walkControlsEl: HTMLElement;
  private driveControlsEl: HTMLElement;
  private driveSteerBtnsEl: HTMLElement;
  private joyZoneEl: HTMLElement;
  private joyRingEl: HTMLElement;
  private joyKnobEl: HTMLElement;
  private lookZoneEl: HTMLElement;
  private hijackBtnEl: HTMLButtonElement;
  private sprintBtnEl: HTMLButtonElement;
  private aimBtnEl: HTMLButtonElement;

  private joyPointerId: number | null = null;
  private joyOriginX = 0;
  private joyOriginY = 0;
  private readonly joyMaxRadius = 54;

  private lookPointerId: number | null = null;
  private lookLastX = 0;
  private lookLastY = 0;

  private isDriving = false;
  private steerMode: SteerMode = 'buttons';
  private sensitivity = 1.0;

  private state: TouchInputSnapshot = {
    moveX: 0,
    moveY: 0,
    sprint: false,
    camDeltaX: 0,
    camDeltaY: 0,
    jumpPressed: false,
    attackHeld: false,
    attackPressed: false,
    aimHeld: false,
    interactPressed: false,
    gas: 0,
    brake: 0,
    steer: 0,
    handbrake: false,
    hornPressed: false,
    hornHeld: false,
  };

  private btnSteerLeft = false;
  private btnSteerRight = false;
  private sprintToggled = false;
  private aimToggled = false;
  private onFirstGesture?: () => void;

  constructor(onFirstGesture?: () => void) {
    this.onFirstGesture = onFirstGesture;
    this.rootEl = document.getElementById('touch-layer')!;
    this.walkControlsEl = document.getElementById('touch-walk-actions')!;
    this.driveControlsEl = document.getElementById('touch-drive-actions')!;
    this.driveSteerBtnsEl = document.getElementById('touch-drive-steer-btns')!;
    this.joyZoneEl = document.getElementById('touch-left-zone')!;
    this.joyRingEl = document.getElementById('floating-joy-ring')!;
    this.joyKnobEl = document.getElementById('floating-joy-knob')!;
    this.lookZoneEl = document.getElementById('touch-right-look-zone')!;
    this.hijackBtnEl = document.getElementById('tbtn-hijack') as HTMLButtonElement;
    this.sprintBtnEl = document.getElementById('tbtn-sprint') as HTMLButtonElement;
    this.aimBtnEl = document.getElementById('tbtn-aim') as HTMLButtonElement;

    this.bindFloatingJoystick();
    this.bindRightLookZone();
    this.bindActionButtons();
    this.syncLayout();
  }

  public setVisible(visible: boolean): void {
    this.rootEl.classList.toggle('active', visible);
  }

  public setDrivingMode(driving: boolean): void {
    if (this.isDriving === driving) return;
    this.isDriving = driving;
    this.resetAnalog();
    this.btnSteerLeft = false;
    this.btnSteerRight = false;
    this.state.gas = 0;
    this.state.brake = 0;
    this.state.handbrake = false;
    this.state.steer = 0;
    this.state.attackHeld = false;
    this.aimToggled = false;
    this.state.aimHeld = false;
    this.aimBtnEl.classList.remove('toggled');
    this.syncLayout();
  }

  public setSteerMode(mode: SteerMode): void {
    this.steerMode = mode;
    this.syncLayout();
  }

  public setSensitivity(val: number): void {
    this.sensitivity = val;
  }

  public setNearVehicle(near: boolean, label?: string): void {
    this.hijackBtnEl.classList.toggle('context-ready', near);
    const span = this.hijackBtnEl.querySelector('span');
    if (span) {
      span.textContent = near ? (label ? '上車' : '上車') : '搶車';
    }
  }

  private syncLayout(): void {
    this.walkControlsEl.style.display = this.isDriving ? 'none' : 'block';
    this.driveControlsEl.style.display = this.isDriving ? 'block' : 'none';

    const showSteerButtons = this.isDriving && this.steerMode === 'buttons';
    this.driveSteerBtnsEl.style.display = showSteerButtons ? 'flex' : 'none';
    this.joyZoneEl.style.display = showSteerButtons ? 'none' : 'block';
  }

  private resetAnalog(): void {
    this.joyPointerId = null;
    this.state.moveX = 0;
    this.state.moveY = 0;
    this.joyRingEl.classList.remove('visible');
    this.joyKnobEl.style.transform = 'translate(-50%, -50%)';
  }

  private bindFloatingJoystick(): void {
    const updateStick = (clientX: number, clientY: number) => {
      const dx = clientX - this.joyOriginX;
      const dy = clientY - this.joyOriginY;
      const dist = Math.hypot(dx, dy);
      const clamped = Math.min(dist, this.joyMaxRadius);
      const angle = Math.atan2(dy, dx);
      const kx = Math.cos(angle) * clamped;
      const ky = Math.sin(angle) * clamped;

      this.joyKnobEl.style.transform = `translate(calc(-50% + ${kx}px), calc(-50% + ${ky}px))`;

      const normX = kx / this.joyMaxRadius;
      const normY = -ky / this.joyMaxRadius; // +Y is forward (up on screen)
      const deadzone = 0.1;
      const mag = Math.hypot(normX, normY);
      if (mag < deadzone) {
        this.state.moveX = 0;
        this.state.moveY = 0;
      } else {
        this.state.moveX = normX;
        this.state.moveY = normY;
      }
      // Auto-sprint when pushed firmly toward outer rim (> 86%)
      this.state.sprint = this.sprintToggled || mag > 0.86;
    };

    this.joyZoneEl.addEventListener('pointerdown', (e) => {
      if (this.joyPointerId !== null) return;
      e.preventDefault();
      this.onFirstGesture?.();
      this.joyPointerId = e.pointerId;
      try {
        this.joyZoneEl.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture edge cases
      }
      this.joyOriginX = e.clientX;
      this.joyOriginY = e.clientY;
      this.joyRingEl.style.left = `${e.clientX}px`;
      this.joyRingEl.style.top = `${e.clientY}px`;
      this.joyRingEl.classList.add('visible');
      updateStick(e.clientX, e.clientY);
    });

    this.joyZoneEl.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.joyPointerId) return;
      e.preventDefault();
      updateStick(e.clientX, e.clientY);
    });

    const release = (e: PointerEvent) => {
      if (e.pointerId !== this.joyPointerId) return;
      this.resetAnalog();
      this.state.sprint = this.sprintToggled;
    };
    this.joyZoneEl.addEventListener('pointerup', release);
    this.joyZoneEl.addEventListener('pointercancel', release);
  }

  private bindRightLookZone(): void {
    this.lookZoneEl.addEventListener('pointerdown', (e) => {
      if (this.lookPointerId !== null) return;
      e.preventDefault();
      this.onFirstGesture?.();
      this.lookPointerId = e.pointerId;
      this.lookLastX = e.clientX;
      this.lookLastY = e.clientY;
      try {
        this.lookZoneEl.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture edge cases
      }
    });

    this.lookZoneEl.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.lookPointerId) return;
      e.preventDefault();
      const dx = e.clientX - this.lookLastX;
      const dy = e.clientY - this.lookLastY;
      this.lookLastX = e.clientX;
      this.lookLastY = e.clientY;
      const scale = 0.0058 * this.sensitivity;
      this.state.camDeltaX += dx * scale;
      this.state.camDeltaY += dy * scale;
    });

    const release = (e: PointerEvent) => {
      if (e.pointerId !== this.lookPointerId) return;
      this.lookPointerId = null;
    };
    this.lookZoneEl.addEventListener('pointerup', release);
    this.lookZoneEl.addEventListener('pointercancel', release);
  }

  private bindHoldButton(
    id: string,
    onDown: () => void,
    onUp?: () => void
  ): void {
    const el = document.getElementById(id);
    if (!el) return;
    let activeId: number | null = null;
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.onFirstGesture?.();
      activeId = e.pointerId;
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
      el.classList.add('pressed');
      onDown();
    });
    const up = (e: PointerEvent) => {
      if (activeId !== null && e.pointerId !== activeId) return;
      activeId = null;
      el.classList.remove('pressed');
      onUp?.();
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }

  private bindActionButtons(): void {
    // Walking actions
    this.bindHoldButton(
      'tbtn-attack',
      () => {
        this.state.attackHeld = true;
        this.state.attackPressed = true;
      },
      () => {
        this.state.attackHeld = false;
      }
    );
    this.bindHoldButton('tbtn-jump', () => {
      this.state.jumpPressed = true;
    });
    this.bindHoldButton('tbtn-hijack', () => {
      this.state.interactPressed = true;
    });
    this.bindHoldButton('tbtn-sprint', () => {
      this.sprintToggled = !this.sprintToggled;
      this.state.sprint = this.sprintToggled;
      this.sprintBtnEl.classList.toggle('toggled', this.sprintToggled);
    });
    this.bindHoldButton('tbtn-aim', () => {
      this.aimToggled = !this.aimToggled;
      this.state.aimHeld = this.aimToggled;
      this.aimBtnEl.classList.toggle('toggled', this.aimToggled);
    });

    // Driving steer buttons (GTA Mobile default)
    this.bindHoldButton(
      'tbtn-steer-left',
      () => {
        this.btnSteerLeft = true;
      },
      () => {
        this.btnSteerLeft = false;
      }
    );
    this.bindHoldButton(
      'tbtn-steer-right',
      () => {
        this.btnSteerRight = true;
      },
      () => {
        this.btnSteerRight = false;
      }
    );

    // Driving right-side pedals & actions
    this.bindHoldButton(
      'tbtn-gas',
      () => {
        this.state.gas = 1;
      },
      () => {
        this.state.gas = 0;
      }
    );
    this.bindHoldButton(
      'tbtn-brake',
      () => {
        this.state.brake = 1;
      },
      () => {
        this.state.brake = 0;
      }
    );
    this.bindHoldButton(
      'tbtn-drift',
      () => {
        this.state.handbrake = true;
      },
      () => {
        this.state.handbrake = false;
      }
    );
    this.bindHoldButton(
      'tbtn-horn',
      () => {
        this.state.hornPressed = true;
        this.state.hornHeld = true;
      },
      () => {
        this.state.hornHeld = false;
      }
    );
    this.bindHoldButton('tbtn-exit-car', () => {
      this.state.interactPressed = true;
    });
  }

  public consumeSnapshot(): TouchInputSnapshot {
    // Compute steering based on mode (+1 = turn left, -1 = turn right)
    if (this.isDriving) {
      if (this.steerMode === 'buttons') {
        this.state.steer = (this.btnSteerLeft ? 1 : 0) - (this.btnSteerRight ? 1 : 0);
      } else {
        this.state.steer = -this.state.moveX;
      }
    } else {
      this.state.steer = 0;
    }

    const snap: TouchInputSnapshot = { ...this.state };

    // Reset single-frame edge triggers and deltas
    this.state.camDeltaX = 0;
    this.state.camDeltaY = 0;
    this.state.jumpPressed = false;
    this.state.attackPressed = false;
    this.state.interactPressed = false;
    this.state.hornPressed = false;

    return snap;
  }
}
