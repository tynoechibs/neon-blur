import * as THREE from 'three';
import { stepCarPhysics } from '../../shared/physics.js';
import { getTrack, NeonTrack } from '../../shared/track.js';
import {
  GAME_CONSTANTS,
  GraphicsQuality,
  LightingMood,
  PlayerInput,
  POWERUP_META,
  RaceSnapshot,
  RacerState,
  TrackId,
} from '../../shared/types.js';
import { SoundEngine } from '../audio/soundEngine.js';
import { NetworkClient } from '../net/networkClient.js';
import { HudManager } from '../ui/hudManager.js';
import { CarVisual } from './carMesh.js';
import { EffectsManager } from './effectsManager.js';
import { SceneManager } from './sceneManager.js';
import { GameSettings, loadSettings, presetToGraphics } from './settings.js';
import { TrackBuilder } from './trackBuilder.js';

interface RecordedInput {
  seq: number;
  input: PlayerInput;
}

export class GameEngine {
  public readonly sceneMgr: SceneManager;
  private activeTrack: NeonTrack = getTrack('harbor_expressway');
  private activeMood: LightingMood = 'golden_hour';
  private trackBuilder: TrackBuilder;
  private effects: EffectsManager;
  private sound: SoundEngine;
  private hud: HudManager;
  private net: NetworkClient;

  private carVisuals = new Map<string, CarVisual>();
  private localPredicted: RacerState | null = null;
  private pendingInputs: RecordedInput[] = [];
  private renderOffsetX = 0;
  private renderOffsetZ = 0;
  private cameraSnapped = false;
  private activeRace = false;
  private paused = false;

  // Input & Gamepad state
  private keys = new Set<string>();
  private prevPadButtons: boolean[] = [];
  private inputSeq = 0;
  private unsentInputs: PlayerInput[] = [];
  private lastInputSendMs = 0;
  private physAccum = 0;
  private lookBackHeld = false;

  // Loop & auto-quality FPS monitor
  private rafId = 0;
  private lastFrameMs = 0;
  private smoothFps = 60;
  private lowFpsDuration = 0;
  private lastProcessedSnapTime = 0;
  private settings: GameSettings = loadSettings();
  private autoDroppedToLow = false;
  private projVec = new THREE.Vector3();

  private onPauseToggle?: (paused: boolean) => void;

  constructor(
    container: HTMLElement,
    sound: SoundEngine,
    hud: HudManager,
    net: NetworkClient,
    onPauseToggle?: (paused: boolean) => void
  ) {
    this.sound = sound;
    this.hud = hud;
    this.net = net;
    this.onPauseToggle = onPauseToggle;

    this.sceneMgr = new SceneManager(container, (effQuality) => {
      this.trackBuilder.setQuality(effQuality);
      this.effects.setQuality(effQuality);
      for (const car of this.carVisuals.values()) {
        car.setQuality(effQuality);
      }
    });

    this.trackBuilder = new TrackBuilder(this.activeTrack);
    this.sceneMgr.scene.add(this.trackBuilder.group);

    this.effects = new EffectsManager(this.activeTrack);
    this.sceneMgr.scene.add(this.effects.group);

    this.applySettings(this.settings);
    this.bindInputEvents();
    this.lastFrameMs = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  public setTrackAndMood(trackId: TrackId, mood: LightingMood): void {
    if (trackId !== this.activeTrack.id) {
      this.activeTrack = getTrack(trackId);
      this.sceneMgr.scene.remove(this.trackBuilder.group);
      this.sceneMgr.scene.remove(this.effects.group);

      this.trackBuilder = new TrackBuilder(this.activeTrack);
      this.trackBuilder.setQuality(this.settings.particles);
      this.sceneMgr.scene.add(this.trackBuilder.group);

      this.effects = new EffectsManager(this.activeTrack);
      this.effects.setQuality(this.settings.particles);
      this.sceneMgr.scene.add(this.effects.group);

      this.hud.setTrack(this.activeTrack);
    }

    this.activeMood = mood;
    this.sceneMgr.setLightingMood(this.activeMood);
    this.trackBuilder.setLightingMood(this.activeMood);
  }

  public applySettings(s: GameSettings): void {
    this.settings = { ...s };
    this.lowFpsDuration = 0;
    this.autoDroppedToLow = false;
    this.sceneMgr.applySettings(this.settings);
    this.effects.setQuality(this.settings.particles);
    this.trackBuilder.setQuality(this.settings.particles);
    for (const car of this.carVisuals.values()) {
      car.setQuality(this.settings.particles);
    }
    this.sound.setVolume(this.settings.masterVolume);
    this.sound.setMuted(this.settings.muted);
    this.sound.setAudioMix(
      this.settings.engineVolume,
      this.settings.sfxVolume,
      this.settings.ambienceVolume
    );
    this.hud.setHudPreferences(this.settings.showFps, this.settings.speedUnit);
  }

  public getSettings(): GameSettings {
    return { ...this.settings };
  }

  public setRaceActive(active: boolean): void {
    this.activeRace = active;
    this.physAccum = 0;
    this.unsentInputs = [];
    this.lastProcessedSnapTime = 0;
    this.keys.clear();
    if (!active) {
      this.paused = false;
      this.localPredicted = null;
      this.pendingInputs = [];
      this.renderOffsetX = 0;
      this.renderOffsetZ = 0;
      this.cameraSnapped = false;
      this.clearCarVisuals();
      this.effects.reset();
      this.hud.show(false);
      this.sound.updateContinuous(false, 'apex_gt', 0, 0.1, 0, false, 0, 0, 'none', null);
      this.sound.updateSpatialRivals(false, 0, 0, 0, 0, 0, []);
    } else {
      this.lowFpsDuration = 0;
      this.pendingInputs = [];
      this.cameraSnapped = false;
      this.hud.show(true);
    }
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) {
      this.keys.clear();
    }
  }

  public isPaused(): boolean {
    return this.paused;
  }

  public isRaceActive(): boolean {
    return this.activeRace;
  }

  public getFps(): number {
    return this.smoothFps;
  }

  public setQualityMode(mode: GraphicsQuality): void {
    this.lowFpsDuration = 0;
    this.sceneMgr.setQualityMode(mode);
  }

  public getQualityMode(): GraphicsQuality {
    return this.sceneMgr.getQualityMode();
  }

  public getEffectiveQuality(): 'high' | 'low' {
    return this.sceneMgr.getEffectiveQuality();
  }

  private clearCarVisuals(): void {
    for (const cv of this.carVisuals.values()) {
      this.sceneMgr.scene.remove(cv.root);
      cv.dispose();
    }
    this.carVisuals.clear();
  }

  private rumbleGamepad(durationMs: number, strong: number, weak: number): void {
    try {
      const pads = navigator.getGamepads?.();
      if (!pads) return;
      for (const pad of pads) {
        if (!pad) continue;
        const act = (pad as unknown as {
          vibrationActuator?: {
            playEffect?: (type: string, opts: Record<string, number>) => Promise<void>;
          };
        }).vibrationActuator;
        if (act?.playEffect) {
          void act.playEffect('dual-rumble', {
            startDelay: 0,
            duration: durationMs,
            strongMagnitude: Math.min(1, strong),
            weakMagnitude: Math.min(1, weak),
          });
          break;
        }
      }
    } catch {
      // Ignore unsupported gamepad haptics
    }
  }

  public handleSnapshot(snapshot: RaceSnapshot): void {
    if (!this.activeRace) return;

    if (snapshot.trackId && snapshot.trackId !== this.activeTrack.id) {
      this.setTrackAndMood(snapshot.trackId, this.activeMood);
    }

    // 1. True Input-Ring-Buffer Reconciliation for local car (eliminates high-ping pull-back!)
    const serverMe = snapshot.racers.find((r) => r.id === this.net.playerId);
    if (serverMe) {
      if (!this.localPredicted) {
        this.localPredicted = { ...serverMe, slots: [...serverMe.slots] };
        this.pendingInputs = [];
      } else {
        const prevRenderX = this.localPredicted.x + this.renderOffsetX;
        const prevRenderZ = this.localPredicted.z + this.renderOffsetZ;

        // Drop inputs already acknowledged by authoritative server
        this.pendingInputs = this.pendingInputs.filter((rec) => rec.seq > serverMe.lastProcessedSeq);

        const justRespawnedOrWrecked =
          (this.localPredicted.wreckTimer > 0) !== (serverMe.wreckTimer > 0) ||
          (this.localPredicted.invulnTimer <= 0 && serverMe.invulnTimer > 2.0);

        if (serverMe.nextCheckpoint !== this.localPredicted.nextCheckpoint) {
          this.trackBuilder.pulseCheckpoint(this.localPredicted.nextCheckpoint);
        }

        // Start from authoritative server state, then replay all unacknowledged local inputs!
        const replayed: RacerState = { ...serverMe, slots: [...serverMe.slots] };
        const canReplay = snapshot.phase === 'racing' && !replayed.finished && replayed.wreckTimer <= 0;

        if (canReplay && !justRespawnedOrWrecked) {
          for (const rec of this.pendingInputs) {
            stepCarPhysics(replayed, rec.input, this.activeTrack, GAME_CONSTANTS.PHYSICS_DT, true);
          }
          // Compute residual visual error and smoothly decay it over ~80ms instead of snapping!
          const dx = prevRenderX - replayed.x;
          const dz = prevRenderZ - replayed.z;
          const errSq = dx * dx + dz * dz;
          if (errSq < 36) {
            this.renderOffsetX = dx;
            this.renderOffsetZ = dz;
          } else {
            this.renderOffsetX = 0;
            this.renderOffsetZ = 0;
          }
        } else {
          this.pendingInputs = [];
          this.renderOffsetX = 0;
          this.renderOffsetZ = 0;
        }

        this.localPredicted = replayed;
      }
    }

    // 2. Process discrete combat/race events once per snapshot
    if (snapshot.serverTime !== this.lastProcessedSnapTime) {
      this.lastProcessedSnapTime = snapshot.serverTime;
      for (const ev of snapshot.events) {
        this.effects.handleRaceEvent(ev);
        this.hud.pushEventFeed(ev, this.net.playerId);

        const involvesMe = ev.actorId === this.net.playerId || ev.targetId === this.net.playerId;
        const isMeActor = ev.actorId === this.net.playerId;
        const isMeTarget = ev.targetId === this.net.playerId;

        if (ev.type === 'pickup' && isMeActor) {
          this.sound.playPickup();
        } else if (ev.type === 'fire' && isMeActor && ev.powerUp) {
          this.sound.playPowerUp(ev.powerUp);
          if (ev.powerUp === 'barge') {
            this.sceneMgr.addCameraShake(0.45);
            this.rumbleGamepad(160, 0.7, 0.5);
          }
        } else if (ev.type === 'shock_deploy') {
          this.sound.playPowerUp('shock');
        } else if (ev.type === 'shock_hit' && isMeTarget) {
          this.sound.playHit();
          this.sceneMgr.addCameraShake(0.5);
          this.rumbleGamepad(200, 0.8, 0.6);
        } else if (ev.type === 'skill_block' && isMeActor) {
          this.sound.playSkillBlock();
        } else if (ev.type === 'launch_boost' && isMeActor) {
          this.sound.playLaunchBoost();
          this.rumbleGamepad(140, 0.5, 0.35);
        } else if (ev.type === 'barge') {
          if (this.localPredicted) {
            const dist = Math.hypot(ev.x - this.localPredicted.x, ev.z - this.localPredicted.z);
            if (dist < 28) {
              this.sceneMgr.addCameraShake(0.55 * (1 - dist / 28));
              if (!isMeActor) this.sound.playPowerUp('barge');
            }
          }
        } else if (ev.type === 'hit') {
          if (ev.targetId) {
            this.carVisuals.get(ev.targetId)?.applyImpactDeformation(ev.x, ev.z, 0.085);
          }
          if (isMeTarget) {
            this.sound.playHit();
            this.sceneMgr.addCameraShake(0.58);
            this.rumbleGamepad(180, 0.85, 0.6);
          }
        } else if (ev.type === 'shield_block' && involvesMe) {
          this.sound.playShieldBlock();
          if (isMeTarget) this.sceneMgr.addCameraShake(0.28);
        } else if (ev.type === 'wreck') {
          if (ev.targetId) {
            this.carVisuals.get(ev.targetId)?.applyImpactDeformation(ev.x, ev.z, 0.14);
          }
          if (isMeTarget) {
            this.sound.playWreck();
            this.sceneMgr.addCameraShake(1.0);
            this.rumbleGamepad(420, 1.0, 0.9);
          } else if (isMeActor) {
            this.sound.playWreck();
            this.sceneMgr.addCameraShake(0.4);
          }
        } else if (ev.type === 'mine_explode') {
          if (ev.targetId) {
            this.carVisuals.get(ev.targetId)?.applyImpactDeformation(ev.x, ev.z, 0.1);
          }
          if (this.localPredicted) {
            const dist = Math.hypot(ev.x - this.localPredicted.x, ev.z - this.localPredicted.z);
            if (dist < 38) {
              this.sceneMgr.addCameraShake(0.55 * (1 - dist / 38));
              if (!isMeTarget) this.sound.playHit();
            }
          }
        } else if (ev.type === 'respawn' || ev.type === 'repair') {
          if (ev.actorId) {
            this.carVisuals.get(ev.actorId)?.resetDeformation();
          }
        } else if (ev.type === 'drift_boost' && isMeActor) {
          this.sound.playDriftBoost();
        } else if (ev.type === 'wall_hit') {
          if (ev.actorId && (ev.value ?? 0) > 18) {
            this.carVisuals.get(ev.actorId)?.applyImpactDeformation(ev.x, ev.z, 0.055);
          }
          if (isMeActor) {
            this.sound.playWallHit(ev.value ?? 20);
            this.sceneMgr.addCameraShake(Math.min(0.45, (ev.value ?? 20) * 0.012));
            this.rumbleGamepad(110, 0.55, 0.4);
          }
        } else if (ev.type === 'lap' && isMeActor) {
          this.sound.playLap(false);
          this.trackBuilder.pulseCheckpoint(0);
        } else if (ev.type === 'finish' && isMeActor) {
          this.sound.playLap(true);
        }
      }
    }
  }

  private sampleLocalInput(): PlayerInput {
    if (this.paused) {
      this.lookBackHeld = false;
      return { seq: this.inputSeq, throttle: 0, brake: 0, steer: 0, drift: false };
    }

    let throttle = this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0;
    let brake = this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0;
    const left = this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0;
    const right = this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0;
    let steer = left - right;
    let drift =
      this.keys.has('Space') || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    let lookBack = this.keys.has('KeyC');

    // Poll standard HTML5 Gamepad API (Xbox / PlayStation / Switch Pro)
    const pads = navigator.getGamepads?.();
    if (pads) {
      for (const pad of pads) {
        if (!pad) continue;
        const rt = pad.buttons[7]?.value ?? 0;
        const lt = pad.buttons[6]?.value ?? 0;
        if (rt > throttle) throttle = rt;
        if (lt > brake) brake = lt;

        const stickX = pad.axes[0] ?? 0;
        if (Math.abs(stickX) > 0.12) {
          steer = Math.max(-1, Math.min(1, -stickX)); // +1 left, -1 right
        }

        if (pad.buttons[0]?.pressed || pad.buttons[5]?.pressed) drift = true;
        if (pad.buttons[11]?.pressed) lookBack = true;

        // Rising-edge button actions for weapon fire & slot cycle
        const fireFwd = Boolean(pad.buttons[2]?.pressed);
        const fireBack = Boolean(pad.buttons[1]?.pressed);
        const cycleBtn = Boolean(pad.buttons[3]?.pressed || pad.buttons[4]?.pressed);

        if (fireFwd && !this.prevPadButtons[2]) this.net.firePowerUp(false);
        if (fireBack && !this.prevPadButtons[1]) this.net.firePowerUp(true);
        if (cycleBtn && !this.prevPadButtons[3]) this.net.cycleSlot(1);

        this.prevPadButtons[2] = fireFwd;
        this.prevPadButtons[1] = fireBack;
        this.prevPadButtons[3] = cycleBtn;
        break;
      }
    }

    this.lookBackHeld = lookBack;

    return {
      seq: this.inputSeq,
      throttle,
      brake,
      steer,
      drift,
    };
  }

  private bindInputEvents(): void {
    window.addEventListener('keydown', (e) => {
      this.sound.unlock();

      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.code === 'Escape' && this.activeRace) {
        e.preventDefault();
        this.paused = !this.paused;
        if (this.paused) this.keys.clear();
        this.onPauseToggle?.(this.paused);
        return;
      }

      if (!this.activeRace || this.paused) return;

      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        e.preventDefault();
      }

      if (!e.repeat) {
        if (e.code === 'KeyQ') this.net.cycleSlot(-1);
        else if (e.code === 'KeyE') this.net.cycleSlot(1);
        else if (e.code === 'Digit1') this.net.cycleSlot(0);
        else if (e.code === 'Digit2') this.net.cycleSlot(2);
        else if (e.code === 'Digit3') this.net.cycleSlot(3);
        else if (e.code === 'KeyX') this.net.discardSlot();
        else if (e.code === 'KeyF') this.net.firePowerUp(false);
        else if (e.code === 'KeyR') this.net.firePowerUp(true);
      }

      this.keys.add(e.code);
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
    });

    window.addEventListener('mousedown', (e) => {
      this.sound.unlock();
      if (!this.activeRace || this.paused) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.closest('#ui-overlay') || target.closest('.hud-settings-btn'))) return;

      if (e.button === 0) {
        this.net.firePowerUp(false);
      } else if (e.button === 2) {
        this.net.firePowerUp(true);
      }
    });

    window.addEventListener('contextmenu', (e) => {
      if (this.activeRace && !this.paused) {
        e.preventDefault();
      }
    });

    window.addEventListener(
      'wheel',
      (e) => {
        if (!this.activeRace || this.paused) return;
        if (Math.abs(e.deltaY) > 4) {
          this.net.cycleSlot(e.deltaY > 0 ? 1 : -1);
        }
      },
      { passive: true }
    );
  }

  private updateTargetReticle(me: RacerState, allRacers: RacerState[]): void {
    const activePu = me.slots[me.activeSlot];
    if (
      !activePu ||
      (activePu !== 'shunt' && activePu !== 'bolt') ||
      me.wreckTimer > 0 ||
      this.lookBackHeld
    ) {
      this.hud.updateTargetReticle(0, 0, '', '', false);
      return;
    }

    const maxRange = activePu === 'shunt' ? 240 : 120;
    let best: RacerState | null = null;
    let bestDist = maxRange;

    for (const r of allRacers) {
      if (r.id === me.id || r.wreckTimer > 0 || r.finished) continue;
      const ds = this.activeTrack.forwardDistS(me.trackS, r.trackS);
      if (ds > 5 && ds < bestDist) {
        bestDist = ds;
        best = r;
      }
    }

    if (!best) {
      this.hud.updateTargetReticle(0, 0, '', '', false);
      return;
    }

    this.projVec.set(best.x, best.y + 1.15, best.z).project(this.sceneMgr.camera);
    if (this.projVec.z > 1 || this.projVec.z < -1) {
      this.hud.updateTargetReticle(0, 0, '', '', false);
      return;
    }

    const sx = (this.projVec.x * 0.5 + 0.5) * window.innerWidth;
    const sy = (-this.projVec.y * 0.5 + 0.5) * window.innerHeight;
    if (sx < 24 || sx > window.innerWidth - 24 || sy < 24 || sy > window.innerHeight - 24) {
      this.hud.updateTargetReticle(0, 0, '', '', false);
      return;
    }

    const meta = POWERUP_META[activePu];
    this.hud.updateTargetReticle(sx, sy, `${meta.shortName} ${Math.round(bestDist)}M`, meta.color, true);
  }

  private loop = (nowMs: number): void => {
    this.rafId = requestAnimationFrame(this.loop);

    const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;
    const nowSec = nowMs / 1000;

    // Smooth FPS & automatic Low-quality fallback on slower laptops
    const instFps = 1 / dt;
    this.smoothFps += (instFps - this.smoothFps) * 0.08;
    if (this.activeRace && this.settings.preset === 'auto' && !this.autoDroppedToLow) {
      if (this.smoothFps < 42) {
        this.lowFpsDuration += dt;
        if (this.lowFpsDuration > 3.0) {
          this.autoDroppedToLow = true;
          const lowGfx = presetToGraphics('low');
          this.sceneMgr.applySettings({ ...this.settings, ...lowGfx });
          this.effects.setQuality('low');
          this.trackBuilder.setQuality('low');
          for (const car of this.carVisuals.values()) car.setQuality('low');
          this.hud.showBanner('AUTO QUALITY: LOW (MAX FPS)', '#e89b2d', 2200);
        }
      } else {
        this.lowFpsDuration = Math.max(0, this.lowFpsDuration - dt * 1.5);
      }
    }

    const latestSnap = this.net.getLatestSnapshot();

    if (!this.activeRace || !latestSnap) {
      this.sceneMgr.updateMenuCamera(dt);
      this.trackBuilder.update(dt, 0, false, this.sceneMgr.camera.position);
      this.effects.update(dt, nowSec, [], [], [], this.sceneMgr.camera.position);
      this.sceneMgr.render();
      return;
    }

    // One sequence per fixed physics step. Batch the exact predicted commands at 30 Hz.
    const canMove = latestSnap.phase === 'racing' && !(this.localPredicted?.finished ?? false);
    const input = this.sampleLocalInput();

    // Smoothly decay visual reconciliation error offset
    const offsetDecay = Math.exp(-14 * dt);
    this.renderOffsetX *= offsetDecay;
    this.renderOffsetZ *= offsetDecay;

    if (this.localPredicted && !this.localPredicted.finished) {
      this.physAccum = Math.min(0.08, this.physAccum + dt);
      const stepDt = GAME_CONSTANTS.PHYSICS_DT;
      while (this.physAccum >= stepDt) {
        const command = { ...input, seq: ++this.inputSeq };
        this.unsentInputs.push(command);
        const res = stepCarPhysics(this.localPredicted, command, this.activeTrack, stepDt, canMove);
        if (canMove) {
          this.pendingInputs.push({ seq: command.seq, input: command });
          if (this.pendingInputs.length > 120) this.pendingInputs.shift();
        }
        if (res.gearShiftedUp) {
          this.sound.playGearShift(this.localPredicted.carId);
          this.carVisuals.get(this.localPredicted.id)?.triggerBackfire();
        }
        this.physAccum -= stepDt;
      }
    }

    if (nowMs - this.lastInputSendMs >= 1000 / GAME_CONSTANTS.SERVER_TICK_HZ) {
      this.lastInputSendMs = nowMs;
      if (this.unsentInputs.length) this.net.sendInput(this.unsentInputs.splice(0));
    }

    // 2. Sync & update all 3D CarVisuals
    const activeIds = new Set<string>();
    const renderRacersForHud: RacerState[] = [];

    for (const srvRacer of latestSnap.racers) {
      activeIds.add(srvRacer.id);
      const isMe = srvRacer.id === this.net.playerId;

      let visual = this.carVisuals.get(srvRacer.id);
      if (visual && (visual.carId !== srvRacer.carId || visual.skinId !== srvRacer.skinId)) {
        this.sceneMgr.scene.remove(visual.root);
        visual.dispose();
        this.carVisuals.delete(srvRacer.id);
        visual = undefined;
      }
      if (!visual) {
        visual = new CarVisual(srvRacer.carId, srvRacer.skinId, srvRacer.name, isMe);
        visual.setQuality(this.settings.particles);
        this.sceneMgr.scene.add(visual.root);
        this.carVisuals.set(srvRacer.id, visual);
      }

      if (isMe && this.localPredicted && !this.localPredicted.finished) {
        const me = this.localPredicted;
        const rx = me.x + this.renderOffsetX;
        const rz = me.z + this.renderOffsetZ;
        const slope = Math.asin(
          Math.max(-0.5, Math.min(0.5, this.activeTrack.sampleAtS(me.trackS).ty))
        );
        visual.updateFromState(me, rx, me.y, rz, me.yaw, slope, dt, nowSec);
        this.effects.emitDriftSkids(me, rx, me.y, rz, me.yaw);
        renderRacersForHud.push({ ...me, x: rx, z: rz });
      } else {
        const interp = this.net.getInterpolatedRacer(srvRacer.id, nowMs);
        if (interp) {
          const slope = Math.asin(
            Math.max(-0.5, Math.min(0.5, this.activeTrack.sampleAtS(interp.state.trackS).ty))
          );
          visual.updateFromState(
            interp.state,
            interp.x,
            interp.y,
            interp.z,
            interp.yaw,
            slope,
            dt,
            nowSec
          );
          this.effects.emitDriftSkids(interp.state, interp.x, interp.y, interp.z, interp.yaw);
          renderRacersForHud.push({
            ...interp.state,
            x: interp.x,
            y: interp.y,
            z: interp.z,
            yaw: interp.yaw,
          });
        } else {
          renderRacersForHud.push(srvRacer);
        }
      }
    }

    for (const [id, visual] of this.carVisuals) {
      if (!activeIds.has(id)) {
        this.sceneMgr.scene.remove(visual.root);
        visual.dispose();
        this.carVisuals.delete(id);
      }
    }

    // 3. Smooth projectiles, mines, shock domes, destructible cones & track animation
    const smoothProjectiles = this.net.getSmoothProjectiles(nowMs);
    this.trackBuilder.update(
      dt,
      latestSnap.countdown,
      latestSnap.phase === 'racing',
      this.sceneMgr.camera.position
    );
    this.trackBuilder.updateCones(renderRacersForHud, dt);
    this.effects.update(
      dt,
      nowSec,
      latestSnap.padsActive,
      smoothProjectiles,
      latestSnap.mines,
      this.sceneMgr.camera.position,
      latestSnap.shockDomes ?? [],
      latestSnap.padTypes
    );

    // 4. Camera, Sun Shadow Frustum, Incoming Shunt, Spatial Audio, Reticle & HUD
    const meState =
      renderRacersForHud.find((r) => r.id === this.net.playerId) ?? renderRacersForHud[0];

    if (meState) {
      this.sceneMgr.updateSunTarget(meState.x, meState.y, meState.z);

      if (!this.cameraSnapped) {
        this.sceneMgr.snapChaseCamera(meState.x, meState.y, meState.z, meState.yaw);
        this.cameraSnapped = true;
      } else {
        this.sceneMgr.updateChaseCamera(
          meState.x,
          meState.y,
          meState.z,
          meState.yaw,
          meState.vx,
          meState.vz,
          meState.driftAngle,
          meState.speed,
          meState.bodyPitch,
          meState.bodyRoll,
          meState.boostType,
          dt,
          this.lookBackHeld
        );
      }

      // Compute closest incoming locked-on Shunt distance
      let shuntDist: number | null = null;
      for (const p of smoothProjectiles) {
        if (p.type === 'shunt' && p.targetId === meState.id) {
          const d = Math.hypot(p.x - meState.x, p.z - meState.z);
          if (shuntDist === null || d < shuntDist) {
            shuntDist = d;
          }
        }
      }

      const fx = Math.sin(meState.yaw);
      const fz = Math.cos(meState.yaw);
      const vLat = Math.abs(meState.vx * -fz + meState.vz * fx);
      const slipRatio = Math.min(1, vLat / Math.max(14, Math.abs(meState.speed)));
      const latOffset = Math.abs(
        this.activeTrack.projectPoint(meState.x, meState.z, meState.trackS).lat
      );
      const onCurb = !meState.airborne && latOffset > this.activeTrack.halfWidth - 1.35;
      const engineActive =
        (latestSnap.phase === 'racing' || latestSnap.phase === 'countdown') &&
        meState.wreckTimer <= 0 &&
        !this.paused;

      this.sound.updateContinuous(
        engineActive,
        meState.carId,
        meState.speed,
        meState.rpm,
        input.throttle,
        meState.drifting,
        meState.driftCharge,
        slipRatio,
        meState.boostType,
        shuntDist,
        onCurb
      );

      // 3D Spatial Doppler Rival Audio
      this.sound.updateSpatialRivals(
        engineActive,
        meState.x,
        meState.z,
        meState.vx,
        meState.vz,
        meState.yaw,
        renderRacersForHud.filter((r) => r.id !== meState.id && r.wreckTimer <= 0)
      );

      this.updateTargetReticle(meState, renderRacersForHud);

      this.hud.update(
        meState,
        renderRacersForHud,
        smoothProjectiles,
        latestSnap.raceTimeMs,
        latestSnap.totalLaps,
        latestSnap.phase,
        latestSnap.countdown,
        shuntDist,
        this.smoothFps,
        this.sceneMgr.getEffectiveQuality(),
        (_val, go) => {
          this.sound.playCountdown(go);
        }
      );
    }

    this.sceneMgr.render();
  };

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    this.sceneMgr.dispose();
  }
}
