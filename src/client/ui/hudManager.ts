import { NeonTrack, SHARED_TRACK } from '../../shared/track.js';
import {
  GAME_CONSTANTS,
  POWERUP_META,
  PowerUpType,
  ProjectileState,
  RaceEvent,
  RacerState,
  RoomPhase,
} from '../../shared/types.js';
import { SpeedUnit } from '../game/settings.js';

export function formatTimeMs(ms: number): string {
  if (!ms || ms < 0) return '--:--.--';
  const totalSec = ms / 1000;
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  const hundredths = Math.floor((ms % 1000) / 10);
  return `${mins}:${secs.toString().padStart(2, '0')}.${hundredths.toString().padStart(2, '0')}`;
}

function getPowerUpSvg(type: PowerUpType): string {
  switch (type) {
    case 'shunt':
      return `<svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="9" fill="none" stroke="currentColor" stroke-width="2.5"/><circle cx="18" cy="18" r="3.5" fill="currentColor"/><path d="M18 4v6M18 26v6M4 18h6M26 18h6" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg>`;
    case 'nitro':
      return `<svg viewBox="0 0 36 36"><path d="M9 21l9-9 9 9M9 28l9-9 9 9" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    case 'shield':
      return `<svg viewBox="0 0 36 36"><path d="M18 5l11 5v9c0 6.5-4.8 10.8-11 13-6.2-2.2-11-6.5-11-13v-9l11-5z" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"/></svg>`;
    case 'mine':
      return `<svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="6" fill="currentColor"/><path d="M18 5v6M18 25v6M5 18h6M25 18h6M9 9l4 4M23 23l4 4M27 9l-4 4M13 23l-4 4" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>`;
    case 'barge':
      return `<svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="4" fill="currentColor"/><circle cx="18" cy="18" r="9" fill="none" stroke="currentColor" stroke-width="2.2"/><circle cx="18" cy="18" r="14" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="5 3"/></svg>`;
    case 'bolt':
      return `<svg viewBox="0 0 36 36"><path d="M21 4L10 19h8l-3 13 11-16h-8l3-12z" fill="currentColor"/></svg>`;
    case 'repair':
      return `<svg viewBox="0 0 36 36"><path d="M14 7h8v7h7v8h-7v7h-8v-7H7v-8h7V7z" fill="currentColor"/></svg>`;
    case 'shock':
      return `<svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-dasharray="4 2"/><path d="M14 9l-4 9h5l-2 9 7-11h-5l3-7zM25 10l-3 7h4l-2 8 6-9h-4l2-6z" fill="currentColor"/></svg>`;
  }
}

export class HudManager {
  private root: HTMLElement;
  private track: NeonTrack = SHARED_TRACK;
  private totalLaps: number = GAME_CONSTANTS.TOTAL_LAPS;

  // Cached DOM nodes
  private posNumEl!: HTMLElement;
  private posTotalEl!: HTMLElement;
  private lapTextEl!: HTMLElement;
  private curLapTimeEl!: HTMLElement;
  private bestLapTimeEl!: HTMLElement;
  private fansEl!: HTMLElement;
  private speedEl!: HTMLElement;
  private speedUnitEl!: HTMLElement;
  private gearEl!: HTMLElement;
  private speedBarEl!: HTMLElement;
  private driftBarEl!: HTMLElement;
  private hpTextEl!: HTMLElement;
  private hpFillEl!: HTMLElement;
  private shieldPillEl!: HTMLElement;
  private draftPillEl!: HTMLElement;
  private slotEls: HTMLElement[] = [];
  private activeDescEl!: HTMLElement;
  private warningEl!: HTMLElement;
  private warningDistEl!: HTMLElement;
  private warningFillEl!: HTMLElement;
  private countdownEl!: HTMLElement;
  private launchGaugeEl!: HTMLElement;
  private launchNeedleEl!: HTMLElement;
  private wrongWayEl!: HTMLElement;
  private wreckEl!: HTMLElement;
  private wreckTimerEl!: HTMLElement;
  private bannerEl!: HTMLElement;
  private feedEl!: HTMLElement;
  private statsEl!: HTMLElement;
  private targetReticleEl!: HTMLElement;
  private targetReticleLabelEl!: HTMLElement;
  private rearRadarDotsEl!: HTMLElement;

  // 2D Minimap canvas
  private mapCanvas!: HTMLCanvasElement;
  private mapCtx!: CanvasRenderingContext2D;
  private mapTrackLayer!: HTMLCanvasElement;
  private mapScale = 1;
  private mapOffsetX = 0;
  private mapOffsetZ = 0;

  private bannerTimeout: number | null = null;
  private lastSlotsKey = '';
  private lastCountdown = -1;
  private speedUnit: SpeedUnit = 'kmh';
  private showFps = true;
  private onOpenSettings?: () => void;

  constructor(root: HTMLElement, onOpenSettings?: () => void) {
    this.root = root;
    this.onOpenSettings = onOpenSettings;
    this.buildDom();
    this.initMinimap();
  }

  public setTrack(track: NeonTrack): void {
    if (this.track.id === track.id) return;
    this.track = track;
    this.initMinimap();
  }

  public setHudPreferences(showFps: boolean, speedUnit: SpeedUnit): void {
    this.showFps = showFps;
    this.speedUnit = speedUnit;
    this.statsEl.classList.toggle('hidden', !showFps);
    this.speedUnitEl.textContent = speedUnit === 'mph' ? 'MPH' : 'KM/H';
  }

  private buildDom(): void {
    this.root.innerHTML = `
      <div class="hud-target-reticle hidden" id="hud-target-reticle">
        <div class="reticle-box"></div>
        <div class="reticle-label" id="hud-reticle-label">LOCK</div>
      </div>

      <div class="hud-top-left">
        <div class="hud-pos-box">
          <span class="hud-pos-num" id="hud-pos-num">1</span>
          <span class="hud-pos-total" id="hud-pos-total">/ 8</span>
        </div>
        <div class="hud-lap-box">
          <div class="hud-lap-main" id="hud-lap-text">LAP 1 / 3</div>
          <div class="hud-timers">
            <span>TIME <strong id="hud-cur-time">0:00.00</strong></span>
            <span>BEST <strong id="hud-best-time">--:--.--</strong></span>
            <span>FANS <strong id="hud-fans">0</strong></span>
          </div>
        </div>
      </div>

      <div class="hud-top-center">
        <div class="hud-rear-radar" title="Rear proximity radar (hold C to look back)">
          <span class="radar-tag">REAR [C]</span>
          <div class="radar-track" id="hud-rear-radar-dots"></div>
        </div>
        <div class="hud-feed" id="hud-feed"></div>
      </div>

      <div class="hud-top-right">
        <div class="hud-minimap-wrap">
          <canvas id="hud-minimap" width="176" height="176"></canvas>
        </div>
        <div class="hud-right-tools">
          <div class="hud-perf" id="hud-perf">60 FPS · MED</div>
          <button type="button" class="hud-settings-btn" id="hud-settings-btn" title="Settings & Pause (ESC)">⚙ SETTINGS</button>
        </div>
      </div>

      <div class="hud-center-overlay">
        <div class="hud-countdown hidden" id="hud-countdown">3</div>
        <div class="hud-launch-gauge hidden" id="hud-launch-gauge">
          <div class="launch-label">FEATHER THROTTLE IN GREEN ZONE FOR LAUNCH BOOST</div>
          <div class="launch-bar">
            <div class="launch-sweet"></div>
            <div class="launch-needle" id="hud-launch-needle"></div>
          </div>
        </div>
        <div class="hud-wrong-way hidden" id="hud-wrong-way">▲ WRONG WAY — TURN AROUND ▲</div>
        <div class="hud-banner hidden" id="hud-banner"></div>
        <div class="hud-wreck hidden" id="hud-wreck">
          <div class="hud-wreck-title">VEHICLE WRECKED</div>
          <div class="hud-wreck-sub" id="hud-wreck-timer">RESPAWNING IN 2.0s</div>
        </div>
      </div>

      <div class="hud-bottom-center">
        <div class="hud-shunt-warning hidden" id="hud-shunt-warning">
          <div class="shunt-warn-header">
            <span>▲▲ INCOMING SHUNT</span>
            <span id="hud-warn-dist">85M</span>
            <span>▲▲</span>
          </div>
          <div class="shunt-warn-bar"><div class="shunt-warn-fill" id="hud-warn-fill"></div></div>
          <div class="shunt-warn-hint">USE SHIELD, DROP MINE, OR FIRE BOLT BACK [RMB / R]</div>
        </div>

        <div class="hud-powerups">
          <div class="powerup-slots">
            <div class="pu-slot" data-slot="0"></div>
            <div class="pu-slot" data-slot="1"></div>
            <div class="pu-slot" data-slot="2"></div>
          </div>
          <div class="pu-caption" id="hud-pu-desc">Drive through road weapon pads to arm slots</div>
          <div class="pu-keys">
            <span><kbd>Q</kbd>/<kbd>E</kbd> CYCLE</span>
            <span><kbd>LMB</kbd>/<kbd>F</kbd> FIRE FWD</span>
            <span><kbd>RMB</kbd>/<kbd>R</kbd> FIRE BACK</span>
            <span><kbd>X</kbd> DROP</span>
            <span><kbd>C</kbd> REAR VIEW</span>
          </div>
        </div>
      </div>

      <div class="hud-bottom-right">
        <div class="hud-shield-pill hidden" id="hud-shield-pill">SHIELD ACTIVE</div>
        <div class="hud-draft-pill hidden" id="hud-draft-pill">SLIPSTREAM DRAFT</div>
        <div class="hud-hp-wrap">
          <div class="hud-bar-label">
            <span>ARMOR</span>
            <strong id="hud-hp-text">100 HP</strong>
          </div>
          <div class="hud-bar-track">
            <div class="hud-hp-fill" id="hud-hp-fill"></div>
          </div>
        </div>
        <div class="hud-drift-wrap">
          <div class="hud-bar-track thin">
            <div class="hud-drift-fill" id="hud-drift-fill"></div>
          </div>
        </div>
        <div class="hud-speed-wrap">
          <span class="hud-gear-badge" id="hud-gear">1</span>
          <span class="hud-speed-num" id="hud-speed-num">0</span>
          <span class="hud-speed-unit" id="hud-speed-unit">KM/H</span>
        </div>
        <div class="hud-bar-track thin">
          <div class="hud-speed-fill" id="hud-speed-fill"></div>
        </div>
      </div>
    `;

    this.posNumEl = this.root.querySelector('#hud-pos-num')!;
    this.posTotalEl = this.root.querySelector('#hud-pos-total')!;
    this.lapTextEl = this.root.querySelector('#hud-lap-text')!;
    this.curLapTimeEl = this.root.querySelector('#hud-cur-time')!;
    this.bestLapTimeEl = this.root.querySelector('#hud-best-time')!;
    this.fansEl = this.root.querySelector('#hud-fans')!;
    this.speedEl = this.root.querySelector('#hud-speed-num')!;
    this.speedUnitEl = this.root.querySelector('#hud-speed-unit')!;
    this.gearEl = this.root.querySelector('#hud-gear')!;
    this.speedBarEl = this.root.querySelector('#hud-speed-fill')!;
    this.driftBarEl = this.root.querySelector('#hud-drift-fill')!;
    this.hpTextEl = this.root.querySelector('#hud-hp-text')!;
    this.hpFillEl = this.root.querySelector('#hud-hp-fill')!;
    this.shieldPillEl = this.root.querySelector('#hud-shield-pill')!;
    this.draftPillEl = this.root.querySelector('#hud-draft-pill')!;
    this.slotEls = Array.from(this.root.querySelectorAll('.pu-slot'));
    this.activeDescEl = this.root.querySelector('#hud-pu-desc')!;
    this.warningEl = this.root.querySelector('#hud-shunt-warning')!;
    this.warningDistEl = this.root.querySelector('#hud-warn-dist')!;
    this.warningFillEl = this.root.querySelector('#hud-warn-fill')!;
    this.countdownEl = this.root.querySelector('#hud-countdown')!;
    this.launchGaugeEl = this.root.querySelector('#hud-launch-gauge')!;
    this.launchNeedleEl = this.root.querySelector('#hud-launch-needle')!;
    this.wrongWayEl = this.root.querySelector('#hud-wrong-way')!;
    this.wreckEl = this.root.querySelector('#hud-wreck')!;
    this.wreckTimerEl = this.root.querySelector('#hud-wreck-timer')!;
    this.bannerEl = this.root.querySelector('#hud-banner')!;
    this.feedEl = this.root.querySelector('#hud-feed')!;
    this.statsEl = this.root.querySelector('#hud-perf')!;
    this.targetReticleEl = this.root.querySelector('#hud-target-reticle')!;
    this.targetReticleLabelEl = this.root.querySelector('#hud-reticle-label')!;
    this.rearRadarDotsEl = this.root.querySelector('#hud-rear-radar-dots')!;

    this.root.querySelector('#hud-settings-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.onOpenSettings?.();
    });

    this.mapCanvas = this.root.querySelector('#hud-minimap')!;
    this.mapCtx = this.mapCanvas.getContext('2d')!;
  }

  private initMinimap(): void {
    const w = this.mapCanvas.width;
    const h = this.mapCanvas.height;
    const b = this.track.bounds;
    const spanX = b.maxX - b.minX;
    const spanZ = b.maxZ - b.minZ;
    const pad = 16;
    this.mapScale = Math.min((w - pad * 2) / spanX, (h - pad * 2) / spanZ);
    this.mapOffsetX = (w - spanX * this.mapScale) * 0.5 - b.minX * this.mapScale;
    this.mapOffsetZ = (h - spanZ * this.mapScale) * 0.5 - b.minZ * this.mapScale;

    this.mapTrackLayer = document.createElement('canvas');
    this.mapTrackLayer.width = w;
    this.mapTrackLayer.height = h;
    const ctx = this.mapTrackLayer.getContext('2d')!;

    ctx.clearRect(0, 0, w, h);
    ctx.beginPath();
    this.track.samples.forEach((s, i) => {
      const mx = this.worldToMapX(s.x);
      const my = this.worldToMapY(s.z);
      if (i === 0) ctx.moveTo(mx, my);
      else ctx.lineTo(mx, my);
    });
    ctx.closePath();
    ctx.strokeStyle = 'rgba(232, 155, 45, 0.25)';
    ctx.lineWidth = 10;
    ctx.stroke();

    ctx.strokeStyle = '#252a33';
    ctx.lineWidth = 6;
    ctx.stroke();

    ctx.strokeStyle = 'rgba(220, 226, 236, 0.85)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    const startCp = this.track.checkpoints[0];
    ctx.fillStyle = '#e89b2d';
    ctx.fillRect(this.worldToMapX(startCp.x) - 4, this.worldToMapY(startCp.z) - 2, 8, 4);
  }

  private worldToMapX(wx: number): number {
    const w = this.mapCanvas.width;
    return w - (wx * this.mapScale + this.mapOffsetX);
  }

  private worldToMapY(wz: number): number {
    const h = this.mapCanvas.height;
    return h - (wz * this.mapScale + this.mapOffsetZ);
  }

  public show(visible: boolean): void {
    this.root.classList.toggle('hidden', !visible);
    if (!visible) {
      this.warningEl.classList.add('hidden');
      this.countdownEl.classList.add('hidden');
      this.launchGaugeEl.classList.add('hidden');
      this.wrongWayEl.classList.add('hidden');
      this.wreckEl.classList.add('hidden');
      this.targetReticleEl.classList.add('hidden');
    }
  }

  public showBanner(text: string, color = '#e89b2d', durationMs = 1700): void {
    this.bannerEl.textContent = text;
    this.bannerEl.style.color = color;
    this.bannerEl.classList.remove('hidden');
    if (this.bannerTimeout !== null) window.clearTimeout(this.bannerTimeout);
    this.bannerTimeout = window.setTimeout(() => {
      this.bannerEl.classList.add('hidden');
    }, durationMs);
  }

  public updateTargetReticle(
    screenX: number,
    screenY: number,
    label: string,
    color: string,
    visible: boolean
  ): void {
    if (!visible) {
      this.targetReticleEl.classList.add('hidden');
      return;
    }
    this.targetReticleEl.classList.remove('hidden');
    this.targetReticleEl.style.left = `${screenX}px`;
    this.targetReticleEl.style.top = `${screenY}px`;
    this.targetReticleEl.style.color = color;
    this.targetReticleLabelEl.textContent = label;
  }

  public pushEventFeed(ev: RaceEvent, myId: string): void {
    let text = '';
    let cls = 'feed-item';

    if (ev.type === 'wreck') {
      if (ev.actorId === myId && ev.targetId !== myId) {
        text = `WRECKED ${ev.targetName ?? 'RIVAL'}${ev.powerUp ? ` [${ev.powerUp.toUpperCase()}]` : ''} +180 FANS`;
        cls += ' feed-kill';
      } else if (ev.targetId === myId) {
        text = ev.actorName ? `WRECKED BY ${ev.actorName}` : 'VEHICLE WRECKED';
        cls += ' feed-danger';
      } else {
        text = `${ev.actorName ?? 'CRASH'} WRECKED ${ev.targetName ?? 'RACER'}`;
      }
    } else if (ev.type === 'skill_block' && ev.actorId === myId) {
      text = `SKILL INTERCEPT [${(ev.powerUp ?? 'DEFENSE').toUpperCase()}] +100 FANS`;
      cls += ' feed-kill';
    } else if (ev.type === 'launch_boost' && ev.actorId === myId) {
      this.showBanner('PERFECT LAUNCH!', '#4ade80', 1300);
      return;
    } else if (ev.type === 'shock_deploy') {
      text = `${ev.actorName ?? 'RIVAL'} DEPLOYED SHOCK AHEAD OF ${ev.targetName ?? 'LEADER'}!`;
      cls += ' feed-shield';
    } else if (ev.type === 'shield_block' && (ev.targetId === myId || ev.actorId === myId)) {
      text =
        ev.targetId === myId
          ? `SHIELD BLOCKED ${(ev.powerUp ?? 'ATTACK').toUpperCase()}`
          : `${ev.targetName ?? 'RIVAL'} SHIELDED YOUR ${(ev.powerUp ?? 'HIT').toUpperCase()}`;
      cls += ' feed-shield';
    } else if (ev.type === 'lap' && ev.actorId === myId && ev.value) {
      if (ev.value === this.totalLaps) {
        this.showBanner('FINAL LAP!', '#e89b2d', 1800);
      } else {
        this.showBanner(`LAP ${ev.value} / ${this.totalLaps}`, '#f0f4f8', 1400);
      }
      return;
    } else if (ev.type === 'finish' && ev.actorId === myId) {
      this.showBanner('FINISH!', '#4ade80', 2600);
      return;
    } else {
      return;
    }

    const el = document.createElement('div');
    el.className = cls;
    el.textContent = text;
    this.feedEl.prepend(el);

    while (this.feedEl.children.length > 3) {
      this.feedEl.lastElementChild?.remove();
    }

    window.setTimeout(() => {
      el.remove();
    }, 3600);
  }

  public update(
    me: RacerState,
    allRacers: RacerState[],
    projectiles: ProjectileState[],
    raceTimeMs: number,
    totalLaps: number,
    phase: RoomPhase,
    countdown: number,
    shuntWarningDist: number | null,
    fps: number,
    effectiveQuality: 'high' | 'low',
    onCountdownChanged?: (val: number, go: boolean) => void
  ): void {
    this.totalLaps = totalLaps;

    // 1. Position, Lap & Fans
    this.posNumEl.textContent = String(me.rank);
    this.posTotalEl.textContent = `/ ${allRacers.length}`;
    const shownLap = Math.min(me.lap, totalLaps);
    this.lapTextEl.textContent = `LAP ${shownLap} / ${totalLaps}`;

    const curLapElapsed = Math.max(0, raceTimeMs - me.currentLapStartMs);
    this.curLapTimeEl.textContent = phase === 'countdown' ? '0:00.00' : formatTimeMs(curLapElapsed);
    this.bestLapTimeEl.textContent = formatTimeMs(me.bestLapMs);
    this.fansEl.textContent = String(me.fansEarned);

    // 2. Speedometer, Live 6-Speed Gear, RPM Tachometer & Drift Charge
    const rawKmh = Math.abs(me.speed) * 3.6;
    const shownSpeed = Math.round(this.speedUnit === 'mph' ? rawKmh * 0.621371 : rawKmh);
    this.speedEl.textContent = String(shownSpeed);
    this.gearEl.textContent = me.gear === 0 ? 'R' : String(me.gear);
    const rpmPct = Math.min(100, Math.max(8, me.rpm * 100));
    this.speedBarEl.style.width = `${rpmPct.toFixed(1)}%`;
    this.speedBarEl.style.background =
      me.boostType === 'nitro'
        ? '#38bdf8'
        : me.rpm > 0.88
          ? '#ef4444'
          : me.rpm > 0.72
            ? '#f59e0b'
            : '#e2e8f0';

    const driftPct = Math.min(100, me.driftCharge * 100);
    this.driftBarEl.style.width = `${driftPct.toFixed(1)}%`;
    this.driftBarEl.style.background =
      me.driftCharge >= GAME_CONSTANTS.DRIFT_CHARGE_THRESHOLD ? '#f59e0b' : '#94a3b8';

    // 3. Health, Shield & Drafting pills
    const hp = Math.max(0, Math.round(me.hp));
    this.hpTextEl.textContent = `${hp} HP`;
    this.hpFillEl.style.width = `${hp}%`;
    this.hpFillEl.style.background = hp > 55 ? '#22c55e' : hp > 28 ? '#f59e0b' : '#ef4444';

    if (me.shieldTimer > 0) {
      this.shieldPillEl.classList.remove('hidden');
      this.shieldPillEl.textContent = `SHIELD ${me.shieldTimer.toFixed(1)}s`;
    } else {
      this.shieldPillEl.classList.add('hidden');
    }

    if (me.drafting > 0.25 && me.wreckTimer <= 0) {
      this.draftPillEl.classList.remove('hidden');
      this.draftPillEl.textContent = `SLIPSTREAM +${Math.round(me.drafting * 12)}%`;
    } else {
      this.draftPillEl.classList.add('hidden');
    }

    // 4. 3-Slot Power-Up Inventory
    const slotsKey = `${me.activeSlot}:${me.slots.join(',')}`;
    if (slotsKey !== this.lastSlotsKey) {
      this.lastSlotsKey = slotsKey;
      for (let i = 0; i < 3; i++) {
        const el = this.slotEls[i];
        const pu = me.slots[i];
        const isActive = i === me.activeSlot;
        el.className = `pu-slot ${isActive ? 'active' : ''} ${pu ? 'filled' : ''}`;
        if (pu) {
          const meta = POWERUP_META[pu];
          el.style.setProperty('--pu-color', meta.color);
          el.innerHTML = `
            <span class="pu-idx">${i + 1}</span>
            <div class="pu-icon">${getPowerUpSvg(pu)}</div>
            <div class="pu-label">${meta.shortName}</div>
          `;
        } else {
          el.style.removeProperty('--pu-color');
          el.innerHTML = `<span class="pu-idx">${i + 1}</span><div class="pu-empty">—</div>`;
        }
      }

      const activePu = me.slots[me.activeSlot];
      if (activePu) {
        const meta = POWERUP_META[activePu];
        this.activeDescEl.textContent = `${meta.name}: ${meta.forwardDesc}`;
        this.activeDescEl.style.color = meta.glow;
      } else {
        this.activeDescEl.textContent = 'Drive through road weapon pads to arm slots';
        this.activeDescEl.style.color = '#9ca3af';
      }
    }

    // 5. Incoming Shunt Warning
    if (shuntWarningDist !== null && me.wreckTimer <= 0) {
      this.warningEl.classList.remove('hidden');
      const meters = Math.max(1, Math.round(shuntWarningDist));
      this.warningDistEl.textContent = `${meters}M`;
      const urgency = Math.max(0, Math.min(1, 1 - shuntWarningDist / 160));
      this.warningFillEl.style.width = `${(urgency * 100).toFixed(0)}%`;
      this.warningEl.classList.toggle('critical', shuntWarningDist < 55);
    } else {
      this.warningEl.classList.add('hidden');
    }

    // 6. Countdown + Grid Launch Sweet-Spot Gauge + Wrong Way + Wreck
    if (phase === 'countdown' && countdown > 0) {
      this.countdownEl.classList.remove('hidden');
      this.countdownEl.textContent = String(countdown);
      this.countdownEl.style.color = countdown === 1 ? '#f59e0b' : '#ffffff';
      this.launchGaugeEl.classList.remove('hidden');
      this.launchNeedleEl.style.left = `${Math.min(100, Math.max(0, me.rpm * 100)).toFixed(1)}%`;
      if (this.lastCountdown !== countdown) {
        this.lastCountdown = countdown;
        onCountdownChanged?.(countdown, false);
      }
    } else {
      this.launchGaugeEl.classList.add('hidden');
      if (this.lastCountdown > 0 && phase === 'racing') {
        this.lastCountdown = 0;
        this.countdownEl.classList.add('hidden');
        this.showBanner('GO!', '#4ade80', 1000);
        onCountdownChanged?.(0, true);
      } else {
        this.countdownEl.classList.add('hidden');
      }
    }

    this.wrongWayEl.classList.toggle('hidden', !me.wrongWay || me.wreckTimer > 0 || phase !== 'racing');

    if (me.wreckTimer > 0) {
      this.wreckEl.classList.remove('hidden');
      this.wreckTimerEl.textContent = `RESPAWNING IN ${me.wreckTimer.toFixed(1)}s`;
    } else {
      this.wreckEl.classList.add('hidden');
    }

    // 7. Rear-Proximity Radar Bar (shows pursuers & rear projectiles within 65m behind!)
    this.updateRearRadar(me, allRacers, projectiles);

    // 8. Perf stats
    if (this.showFps) {
      this.statsEl.textContent = `${Math.round(fps)} FPS · ${effectiveQuality.toUpperCase()}`;
    }

    // 9. 2D Minimap redraw
    this.drawMinimap(me, allRacers);
  }

  private updateRearRadar(
    me: RacerState,
    allRacers: RacerState[],
    projectiles: ProjectileState[]
  ): void {
    const fx = Math.sin(me.yaw);
    const fz = Math.cos(me.yaw);
    const rx = -fz;
    const rz = fx;

    const blips: string[] = [];

    for (const r of allRacers) {
      if (r.id === me.id || r.wreckTimer > 0) continue;
      const dx = r.x - me.x;
      const dz = r.z - me.z;
      const fwd = dx * fx + dz * fz;
      if (fwd >= -1 || fwd < -65) continue;
      const lat = dx * rx + dz * rz;
      const pct = Math.max(6, Math.min(94, 50 + (lat / 16) * 44));
      const prox = Math.max(0.45, 1 + fwd / 65);
      blips.push(
        `<span class="radar-blip blip-car" style="left:${pct.toFixed(1)}%; opacity:${prox.toFixed(2)}"></span>`
      );
    }

    for (const p of projectiles) {
      if (p.ownerId === me.id) continue;
      const dx = p.x - me.x;
      const dz = p.z - me.z;
      const fwd = dx * fx + dz * fz;
      if (fwd >= 0 || fwd < -90) continue;
      const lat = dx * rx + dz * rz;
      const pct = Math.max(6, Math.min(94, 50 + (lat / 16) * 44));
      blips.push(`<span class="radar-blip blip-proj" style="left:${pct.toFixed(1)}%"></span>`);
    }

    this.rearRadarDotsEl.innerHTML = blips.join('');
  }

  private drawMinimap(me: RacerState, allRacers: RacerState[]): void {
    const ctx = this.mapCtx;
    ctx.clearRect(0, 0, this.mapCanvas.width, this.mapCanvas.height);
    ctx.drawImage(this.mapTrackLayer, 0, 0);

    for (const r of allRacers) {
      if (r.id === me.id) continue;
      const mx = this.worldToMapX(r.x);
      const my = this.worldToMapY(r.z);
      ctx.fillStyle = r.wreckTimer > 0 ? '#555e75' : r.isBot ? '#ef4444' : '#facc15';
      ctx.beginPath();
      ctx.arc(mx, my, 3.6, 0, Math.PI * 2);
      ctx.fill();
    }

    const px = this.worldToMapX(me.x);
    const py = this.worldToMapY(me.z);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-me.yaw);
    ctx.fillStyle = '#e89b2d';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, -6.5);
    ctx.lineTo(4.6, 5.2);
    ctx.lineTo(0, 2.8);
    ctx.lineTo(-4.6, 5.2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}
