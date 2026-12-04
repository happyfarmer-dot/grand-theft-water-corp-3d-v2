import type {
  GameSettings,
  QualityTier,
  RadarVehicleBlip,
  SteerMode,
  TelemetryStats,
} from '../types';

export interface HudCallbacks {
  onSettingsChanged: (settings: GameSettings) => void;
  onCycleCamera: () => void;
  onRepairAndReset: () => void;
  onToggleAudio: () => void;
  onToggleFullscreen: () => void;
}

export class HudController {
  private radarCanvas: HTMLCanvasElement;
  private radarCtx: CanvasRenderingContext2D;
  private radarNorthEl: HTMLElement;

  private cashEl: HTMLElement;
  private zoneEl: HTMLElement;
  private promptEl: HTMLElement;
  private toastEl: HTMLElement;
  private toastTimeout: number | null = null;

  private driveHudEl: HTMLElement;
  private vehicleNameEl: HTMLElement;
  private speedValEl: HTMLElement;
  private vehHpFillEl: HTMLElement;
  private sirenBadgeEl: HTMLElement;

  private telemetryEl: HTMLElement;
  private camBtnEl: HTMLButtonElement;
  private audioBtnEl: HTMLButtonElement;
  private settingsModalEl: HTMLElement;

  private settings: GameSettings;

  constructor(initialSettings: GameSettings, private callbacks: HudCallbacks) {
    this.settings = { ...initialSettings };

    this.radarCanvas = document.getElementById('radar-canvas') as HTMLCanvasElement;
    this.radarCtx = this.radarCanvas.getContext('2d')!;
    this.radarNorthEl = document.getElementById('radar-north-tag')!;

    this.cashEl = document.getElementById('hud-cash-val')!;
    this.zoneEl = document.getElementById('hud-zone-label')!;
    this.promptEl = document.getElementById('interaction-prompt')!;
    this.toastEl = document.getElementById('gta-toast')!;

    this.driveHudEl = document.getElementById('drive-status-panel')!;
    this.vehicleNameEl = document.getElementById('drive-vehicle-name')!;
    this.speedValEl = document.getElementById('drive-speed-val')!;
    this.vehHpFillEl = document.getElementById('drive-hp-fill')!;
    this.sirenBadgeEl = document.getElementById('drive-siren-badge')!;

    this.telemetryEl = document.getElementById('telemetry-pill')!;
    this.camBtnEl = document.getElementById('btn-cam-cycle') as HTMLButtonElement;
    this.audioBtnEl = document.getElementById('btn-audio-toggle') as HTMLButtonElement;
    this.settingsModalEl = document.getElementById('settings-modal')!;

    this.bindControls();
    this.syncSettingsUI();
  }

  private bindControls(): void {
    this.camBtnEl.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onCycleCamera();
    });

    this.audioBtnEl.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onToggleAudio();
    });

    document.getElementById('btn-fullscreen')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onToggleFullscreen();
    });

    document.getElementById('btn-open-settings')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleSettings(true);
    });

    document.getElementById('btn-close-settings')?.addEventListener('click', () => {
      this.toggleSettings(false);
    });

    this.settingsModalEl.addEventListener('click', (e) => {
      if (e.target === this.settingsModalEl) this.toggleSettings(false);
    });

    // Settings inputs
    const qualitySelect = document.getElementById('set-quality') as HTMLSelectElement;
    qualitySelect?.addEventListener('change', () => {
      this.settings.quality = qualitySelect.value as QualityTier;
      this.callbacks.onSettingsChanged({ ...this.settings });
    });

    const steerSelect = document.getElementById('set-steer-mode') as HTMLSelectElement;
    steerSelect?.addEventListener('change', () => {
      this.settings.steerMode = steerSelect.value as SteerMode;
      this.callbacks.onSettingsChanged({ ...this.settings });
    });

    const sensInput = document.getElementById('set-cam-sens') as HTMLInputElement;
    const sensVal = document.getElementById('set-cam-sens-val')!;
    sensInput?.addEventListener('input', () => {
      const v = parseFloat(sensInput.value);
      this.settings.cameraSensitivity = v;
      sensVal.textContent = `${v.toFixed(1)}x`;
      this.callbacks.onSettingsChanged({ ...this.settings });
    });

    const forceTouchCb = document.getElementById('set-force-touch') as HTMLInputElement;
    forceTouchCb?.addEventListener('change', () => {
      this.settings.forceTouchUI = forceTouchCb.checked;
      this.callbacks.onSettingsChanged({ ...this.settings });
    });

    const telemetryCb = document.getElementById('set-show-telemetry') as HTMLInputElement;
    telemetryCb?.addEventListener('change', () => {
      this.settings.showTelemetry = telemetryCb.checked;
      this.telemetryEl.style.display = this.settings.showTelemetry ? 'flex' : 'none';
      this.callbacks.onSettingsChanged({ ...this.settings });
    });

    document.getElementById('btn-reset-vehicles')?.addEventListener('click', () => {
      this.callbacks.onRepairAndReset();
      this.toggleSettings(false);
    });
  }

  private syncSettingsUI(): void {
    const qualitySelect = document.getElementById('set-quality') as HTMLSelectElement | null;
    if (qualitySelect) qualitySelect.value = this.settings.quality;

    const steerSelect = document.getElementById('set-steer-mode') as HTMLSelectElement | null;
    if (steerSelect) steerSelect.value = this.settings.steerMode;

    const sensInput = document.getElementById('set-cam-sens') as HTMLInputElement | null;
    const sensVal = document.getElementById('set-cam-sens-val');
    if (sensInput) sensInput.value = String(this.settings.cameraSensitivity);
    if (sensVal) sensVal.textContent = `${this.settings.cameraSensitivity.toFixed(1)}x`;

    const forceTouchCb = document.getElementById('set-force-touch') as HTMLInputElement | null;
    if (forceTouchCb) forceTouchCb.checked = this.settings.forceTouchUI;

    const telemetryCb = document.getElementById('set-show-telemetry') as HTMLInputElement | null;
    if (telemetryCb) telemetryCb.checked = this.settings.showTelemetry;
    this.telemetryEl.style.display = this.settings.showTelemetry ? 'flex' : 'none';
  }

  public toggleSettings(force?: boolean): void {
    const open =
      force !== undefined
        ? force
        : !this.settingsModalEl.classList.contains('open');
    this.settingsModalEl.classList.toggle('open', open);
    if (open && document.pointerLockElement) {
      document.exitPointerLock?.();
    }
  }

  public setMutedIcon(muted: boolean): void {
    this.audioBtnEl.textContent = muted ? '🔇' : '🔊';
  }

  public setCameraLabel(label: string): void {
    this.camBtnEl.textContent = `📷 ${label}`;
  }

  public setCash(amount: number): void {
    this.cashEl.textContent = `$${amount.toLocaleString('en-US')}`;
  }

  public setPrompt(text: string | null): void {
    if (text) {
      this.promptEl.textContent = text;
      this.promptEl.classList.add('show');
    } else {
      this.promptEl.classList.remove('show');
    }
  }

  public showToast(text: string, durationMs = 2600): void {
    this.toastEl.textContent = text;
    this.toastEl.classList.add('show');
    if (this.toastTimeout !== null) clearTimeout(this.toastTimeout);
    this.toastTimeout = window.setTimeout(() => {
      this.toastEl.classList.remove('show');
    }, durationMs);
  }

  public updateDrivingHud(
    driving: boolean,
    vehicleName = '',
    speedKmh = 0,
    hpPct = 100,
    sirenOn = false
  ): void {
    this.driveHudEl.classList.toggle('visible', driving);
    if (!driving) return;
    this.vehicleNameEl.textContent = vehicleName;
    this.speedValEl.textContent = `${Math.round(Math.abs(speedKmh))}`;
    this.vehHpFillEl.style.width = `${Math.max(0, Math.min(100, hpPct))}%`;
    this.vehHpFillEl.style.background =
      hpPct > 50 ? '#22c55e' : hpPct > 24 ? '#f59e0b' : '#ef4444';
    this.sirenBadgeEl.style.display = sirenOn ? 'inline-flex' : 'none';
  }

  public updateTelemetry(stats: TelemetryStats): void {
    if (!this.settings.showTelemetry) return;
    const fpsColor =
      stats.fps >= 52 ? '#4ade80' : stats.fps >= 38 ? '#facc15' : '#f87171';
    this.telemetryEl.innerHTML =
      `<span style="color:${fpsColor};font-weight:900">${stats.fps} FPS</span>` +
      `<span>DC ${stats.drawCalls}</span>` +
      `<span>${(stats.triangles / 1000).toFixed(1)}K△</span>` +
      `<span class="q-badge">${stats.effectiveQuality.toUpperCase()}</span>`;
  }

  /**
   * Draw authentic GTA Rotating Circular Radar (rotates with camera 360° yaw!).
   */
  public drawRadar(
    playerX: number,
    playerZ: number,
    playerYaw: number,
    cameraYaw: number,
    vehicles: RadarVehicleBlip[],
    repairX: number,
    repairZ: number,
    elevX: number,
    elevZ: number
  ): void {
    const ctx = this.radarCtx;
    const w = this.radarCanvas.width;
    const h = this.radarCanvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const scale = 1.05; // pixels per meter (covers ~70m radar radius)

    ctx.clearRect(0, 0, w, h);

    ctx.save();
    ctx.translate(cx, cy);
    // Rotate map by +cameraYaw so UP on radar always matches where the camera is looking!
    ctx.rotate(cameraYaw);

    const drawRectWorld = (
      x: number,
      z: number,
      rw: number,
      rd: number,
      fill: string,
      stroke?: string
    ) => {
      ctx.fillStyle = fill;
      ctx.fillRect((x - playerX) * scale, (z - playerZ) * scale, rw * scale, rd * scale);
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1.5;
        ctx.strokeRect((x - playerX) * scale, (z - playerZ) * scale, rw * scale, rd * scale);
      }
    };

    // 1. Perimeter 4-Lane Asphalt Roads
    drawRectWorld(-78, -78, 156, 22, '#334155');
    drawRectWorld(-78, 56, 156, 22, '#334155');
    drawRectWorld(-78, -78, 22, 156, '#334155');
    drawRectWorld(56, -78, 22, 156, '#334155');

    // 2. Water Corp Outdoor Yard
    drawRectWorld(-50, 2, 100, 52, 'rgba(71,85,105,0.75)');

    // 3. Water Corp 1F HQ Building
    drawRectWorld(-26, -38, 52, 40, 'rgba(14,165,233,0.45)', '#38bdf8');

    // 4. Water Pool
    ctx.beginPath();
    ctx.arc((32 - playerX) * scale, (38 - playerZ) * scale, 6.8 * scale, 0, Math.PI * 2);
    ctx.fillStyle = '#06b6d4';
    ctx.fill();

    // 5. Pay'n'Spray Repair Arch (Green Wrench Dot)
    ctx.beginPath();
    ctx.arc((repairX - playerX) * scale, (repairZ - playerZ) * scale, 5.2, 0, Math.PI * 2);
    ctx.fillStyle = '#22c55e';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // 6. Lobby Elevator Beacon (Cyan Dot)
    ctx.beginPath();
    ctx.arc((elevX - playerX) * scale, (elevZ - playerZ) * scale, 4.2, 0, Math.PI * 2);
    ctx.fillStyle = '#00e5ff';
    ctx.fill();

    // 7. Vehicles
    for (const v of vehicles) {
      if (v.isCurrent) continue;
      const vx = (v.x - playerX) * scale;
      const vz = (v.z - playerZ) * scale;
      ctx.fillStyle = v.color;
      ctx.fillRect(vx - 3.2, vz - 3.2, 6.4, 6.4);
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1;
      ctx.strokeRect(vx - 3.2, vz - 3.2, 6.4, 6.4);
    }

    ctx.restore();

    // Orbiting North "N" indicator around circular radar rim
    const northAngle = cameraYaw - Math.PI / 2;
    const rimR = 48; // % of radar container
    const nx = 50 + Math.cos(northAngle) * rimR;
    const ny = 50 + Math.sin(northAngle) * rimR;
    this.radarNorthEl.style.left = `${nx}%`;
    this.radarNorthEl.style.top = `${ny}%`;

    // Player heading triangle at center (relative to camera yaw!)
    ctx.save();
    ctx.translate(cx, cy);
    // Player forward in world is (sin(playerYaw), cos(playerYaw))
    const relHeading = cameraYaw - playerYaw + Math.PI;
    ctx.rotate(relHeading);
    ctx.beginPath();
    ctx.moveTo(0, -7.5);
    ctx.lineTo(5.8, 6.0);
    ctx.lineTo(0, 3.2);
    ctx.lineTo(-5.8, 6.0);
    ctx.closePath();
    ctx.fillStyle = '#facc15';
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();

    // Dynamic zone label
    if (playerX >= -26 && playerX <= 26 && playerZ >= -38 && playerZ <= 2) {
      this.zoneEl.textContent = '🏢 1F 罪惡營業處大廳';
    } else if (Math.abs(playerX) <= 55 && playerZ >= 2 && playerZ <= 55) {
      this.zoneEl.textContent = '🚜 工務材料場＆特技廣場';
    } else {
      this.zoneEl.textContent = '🛣️ 台灣市區環狀主幹道';
    }
  }
}
