import { CarId, PowerUpType } from '../../shared/types.js';

interface EngineProfile {
  idleHz: number;
  redlineHz: number;
  harmMult: number;
  subGain: number;
  turboGain: number;
  exhaustResHz: number;
  raspHz: number;
}

const ENGINE_PROFILES: Record<CarId, EngineProfile> = {
  vulcan_v8: {
    idleHz: 42,
    redlineHz: 158,
    harmMult: 1.5, // V8 burble fifth
    subGain: 0.44,
    turboGain: 0.015,
    exhaustResHz: 185,
    raspHz: 1250,
  },
  apex_gt: {
    idleHz: 56,
    redlineHz: 225,
    harmMult: 2.0, // V10 exotic scream
    subGain: 0.3,
    turboGain: 0.024,
    exhaustResHz: 265,
    raspHz: 1750,
  },
  phantom_rx: {
    idleHz: 62,
    redlineHz: 255,
    harmMult: 2.0, // High-rev twin-turbo coupe
    subGain: 0.26,
    turboGain: 0.048,
    exhaustResHz: 310,
    raspHz: 1950,
  },
  hyperion_x: {
    idleHz: 68,
    redlineHz: 280,
    harmMult: 2.5, // V12 hybrid turbine howl
    subGain: 0.28,
    turboGain: 0.062,
    exhaustResHz: 340,
    raspHz: 2200,
  },
};

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private urbanEchoSend: GainNode | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;
  private whiteNoiseBuffer: AudioBuffer | null = null;

  // Multi-layered automotive engine synth (low-RPM drone <-> high-RPM intake rasp crossfade)
  private subOsc: OscillatorNode | null = null;
  private bodyOsc: OscillatorNode | null = null;
  private harmOsc: OscillatorNode | null = null;
  private raspOsc: OscillatorNode | null = null;
  private turboOsc: OscillatorNode | null = null;
  private subGainNode: GainNode | null = null;
  private lowDroneGain: GainNode | null = null;
  private highRaspGain: GainNode | null = null;
  private highRaspFilter: BiquadFilterNode | null = null;
  private turboGainNode: GainNode | null = null;
  private engineLowpass: BiquadFilterNode | null = null;
  private exhaustFormant: BiquadFilterNode | null = null;
  private engineMasterGain: GainNode | null = null;

  // Multi-modal realistic tire squeal + asphalt scrub
  private squealFilter1: BiquadFilterNode | null = null;
  private squealFilter2: BiquadFilterNode | null = null;
  private scrubFilter: BiquadFilterNode | null = null;
  private tireGain: GainNode | null = null;

  // Surface-dependent concrete curb rumble strip oscillator
  private curbOsc: OscillatorNode | null = null;
  private curbGain: GainNode | null = null;
  private curbLfo: OscillatorNode | null = null;
  private curbLfoGain: GainNode | null = null;

  // Aerodynamic wind rush & road rolling hum
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;

  // 3 Pooled 3D Spatial Rival Engine Voices (stereo panning + Doppler pitch shift!)
  private rivalVoices: Array<{
    osc: OscillatorNode;
    filter: BiquadFilterNode;
    gain: GainNode;
    panner: StereoPannerNode;
  }> = [];

  private volume = 0.6;
  private engineMix = 0.85;
  private sfxMix = 0.9;
  private ambienceMix = 0.75;
  private muted = false;
  private unlocked = false;
  private lastWarningBeep = 0;

  public unlock(): void {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();

    this.compressor = this.ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -14;
    this.compressor.knee.value = 14;
    this.compressor.ratio.value = 4.5;
    this.compressor.attack.value = 0.004;
    this.compressor.release.value = 0.14;

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : this.volume;

    this.compressor.connect(this.masterGain);
    this.masterGain.connect(this.ctx.destination);

    this.createNoiseBuffers();
    this.setupUrbanCanyonReverb();
    this.setupContinuousAutomotiveLoops();
    this.unlocked = true;
  }

  private createNoiseBuffers(): void {
    if (!this.ctx) return;
    const sr = this.ctx.sampleRate;
    const len = sr * 3;

    this.whiteNoiseBuffer = this.ctx.createBuffer(1, len, sr);
    const wData = this.whiteNoiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      wData[i] = Math.random() * 2 - 1;
    }

    // Paul Kellet 1/f pink noise for natural road, wind, and tire acoustics
    this.pinkNoiseBuffer = this.ctx.createBuffer(1, len, sr);
    const pData = this.pinkNoiseBuffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      pData[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    }
  }

  /**
   * Short synthetic urban-canyon impulse response (slapback reflections off concrete/glass facades)
   * used to give explosions and heavy ballistic impacts authentic city-street acoustics.
   */
  private setupUrbanCanyonReverb(): void {
    if (!this.ctx || !this.compressor) return;
    const sr = this.ctx.sampleRate;
    const length = Math.floor(sr * 0.68);
    const ir = this.ctx.createBuffer(2, length, sr);

    for (let ch = 0; ch < 2; ch++) {
      const data = ir.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const t = i / sr;
        const env = Math.exp(-t * 5.6);
        // Discrete building slapback echoes at 75ms, 160ms, 270ms + diffuse concrete decay
        const slap =
          (Math.abs(t - 0.075) < 0.004 ? 0.9 : 0) +
          (Math.abs(t - 0.16) < 0.005 ? 0.55 : 0) +
          (Math.abs(t - 0.27) < 0.006 ? 0.3 : 0);
        data[i] = ((Math.random() * 2 - 1) * 0.32 + slap) * env;
      }
    }

    const convolver = this.ctx.createConvolver();
    convolver.buffer = ir;

    const echoFilter = this.ctx.createBiquadFilter();
    echoFilter.type = 'lowpass';
    echoFilter.frequency.value = 1800;

    this.urbanEchoSend = this.ctx.createGain();
    this.urbanEchoSend.gain.value = 0.32;

    this.urbanEchoSend.connect(convolver);
    convolver.connect(echoFilter);
    echoFilter.connect(this.compressor);
  }

  private makeWarmOverdriveCurve(drive = 2.6): Float32Array<ArrayBuffer> {
    const samples = 512;
    const curve = new Float32Array(new ArrayBuffer(samples * 4));
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      curve[i] = Math.tanh(x * drive);
    }
    return curve;
  }

  private setupContinuousAutomotiveLoops(): void {
    if (!this.ctx || !this.compressor || !this.pinkNoiseBuffer) return;

    // 1. Two-layer internal combustion engine chain (Low-RPM Drone <-> High-RPM Intake Rasp)
    const shaper = this.ctx.createWaveShaper();
    shaper.curve = this.makeWarmOverdriveCurve(2.9);
    shaper.oversample = '2x';

    this.exhaustFormant = this.ctx.createBiquadFilter();
    this.exhaustFormant.type = 'peaking';
    this.exhaustFormant.frequency.value = 240;
    this.exhaustFormant.Q.value = 1.6;
    this.exhaustFormant.gain.value = 8;

    this.engineLowpass = this.ctx.createBiquadFilter();
    this.engineLowpass.type = 'lowpass';
    this.engineLowpass.frequency.value = 380;
    this.engineLowpass.Q.value = 1.1;

    this.engineMasterGain = this.ctx.createGain();
    this.engineMasterGain.gain.value = 0.0001;

    // Layer A: Low-RPM Cylinder Fundamental & Warm Exhaust Drone
    this.subOsc = this.ctx.createOscillator();
    this.subOsc.type = 'sine';
    this.subOsc.frequency.value = 50;
    this.subGainNode = this.ctx.createGain();
    this.subGainNode.gain.value = 0.32;

    this.bodyOsc = this.ctx.createOscillator();
    this.bodyOsc.type = 'sawtooth';
    this.bodyOsc.frequency.value = 100;
    this.lowDroneGain = this.ctx.createGain();
    this.lowDroneGain.gain.value = 0.24;

    this.harmOsc = this.ctx.createOscillator();
    this.harmOsc.type = 'triangle';
    this.harmOsc.frequency.value = 200;
    const harmGain = this.ctx.createGain();
    harmGain.gain.value = 0.16;

    // Layer B: High-RPM Mechanical Intake Rasp (crossfaded in at high RPM & throttle)
    this.raspOsc = this.ctx.createOscillator();
    this.raspOsc.type = 'sawtooth';
    this.raspOsc.frequency.value = 300;

    this.highRaspFilter = this.ctx.createBiquadFilter();
    this.highRaspFilter.type = 'bandpass';
    this.highRaspFilter.frequency.value = 1650;
    this.highRaspFilter.Q.value = 2.4;

    this.highRaspGain = this.ctx.createGain();
    this.highRaspGain.gain.value = 0.0001;

    // Twin-turbocharger spool whine
    this.turboOsc = this.ctx.createOscillator();
    this.turboOsc.type = 'sine';
    this.turboOsc.frequency.value = 2200;
    this.turboGainNode = this.ctx.createGain();
    this.turboGainNode.gain.value = 0.0001;

    this.bodyOsc.connect(this.lowDroneGain);
    this.harmOsc.connect(harmGain);
    this.lowDroneGain.connect(shaper);
    harmGain.connect(shaper);
    shaper.connect(this.exhaustFormant);
    this.exhaustFormant.connect(this.engineLowpass);

    this.subOsc.connect(this.subGainNode);
    this.subGainNode.connect(this.engineLowpass);

    this.raspOsc.connect(this.highRaspFilter);
    this.highRaspFilter.connect(this.highRaspGain);
    this.highRaspGain.connect(this.engineMasterGain);

    this.engineLowpass.connect(this.engineMasterGain);
    this.turboOsc.connect(this.turboGainNode);
    this.turboGainNode.connect(this.engineMasterGain);
    this.engineMasterGain.connect(this.compressor);

    this.subOsc.start();
    this.bodyOsc.start();
    this.harmOsc.start();
    this.raspOsc.start();
    this.turboOsc.start();

    // 2. Multi-modal realistic rubber tire squeal + asphalt scrub
    const tireSrc = this.ctx.createBufferSource();
    tireSrc.buffer = this.pinkNoiseBuffer;
    tireSrc.loop = true;

    this.squealFilter1 = this.ctx.createBiquadFilter();
    this.squealFilter1.type = 'bandpass';
    this.squealFilter1.frequency.value = 980;
    this.squealFilter1.Q.value = 14;

    this.squealFilter2 = this.ctx.createBiquadFilter();
    this.squealFilter2.type = 'bandpass';
    this.squealFilter2.frequency.value = 1690;
    this.squealFilter2.Q.value = 16;

    this.scrubFilter = this.ctx.createBiquadFilter();
    this.scrubFilter.type = 'bandpass';
    this.scrubFilter.frequency.value = 420;
    this.scrubFilter.Q.value = 2.0;

    const sq1G = this.ctx.createGain();
    sq1G.gain.value = 0.9;
    const sq2G = this.ctx.createGain();
    sq2G.gain.value = 0.55;
    const scrubG = this.ctx.createGain();
    scrubG.gain.value = 0.5;

    this.tireGain = this.ctx.createGain();
    this.tireGain.gain.value = 0.0001;

    tireSrc.connect(this.squealFilter1);
    tireSrc.connect(this.squealFilter2);
    tireSrc.connect(this.scrubFilter);
    this.squealFilter1.connect(sq1G);
    this.squealFilter2.connect(sq2G);
    this.scrubFilter.connect(scrubG);
    sq1G.connect(this.tireGain);
    sq2G.connect(this.tireGain);
    scrubG.connect(this.tireGain);
    this.tireGain.connect(this.compressor);
    tireSrc.start();

    // 3. Surface-dependent concrete curb rumble strip
    this.curbOsc = this.ctx.createOscillator();
    this.curbOsc.type = 'triangle';
    this.curbOsc.frequency.value = 62;

    this.curbGain = this.ctx.createGain();
    this.curbGain.gain.value = 0.0001;

    this.curbLfo = this.ctx.createOscillator();
    this.curbLfo.type = 'sine';
    this.curbLfo.frequency.value = 18;

    this.curbLfoGain = this.ctx.createGain();
    this.curbLfoGain.gain.value = 0.0;

    this.curbLfo.connect(this.curbLfoGain);
    this.curbLfoGain.connect(this.curbGain.gain);
    this.curbOsc.connect(this.curbGain);
    this.curbGain.connect(this.compressor);

    this.curbOsc.start();
    this.curbLfo.start();

    // 4. Aerodynamic high-speed wind & dry asphalt rolling hum
    const windSrc = this.ctx.createBufferSource();
    windSrc.buffer = this.pinkNoiseBuffer;
    windSrc.loop = true;

    this.windFilter = this.ctx.createBiquadFilter();
    this.windFilter.type = 'lowpass';
    this.windFilter.frequency.value = 460;
    this.windFilter.Q.value = 0.7;

    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0.0001;

    windSrc.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.compressor);
    windSrc.start();

    // 5. 3 Pooled Spatial Stereo Rival Engine Voices with Doppler Pitch Shift
    for (let i = 0; i < 3; i++) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 95;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 620;
      filter.Q.value = 1.2;

      const gain = this.ctx.createGain();
      gain.gain.value = 0.0001;

      const panner = this.ctx.createStereoPanner();
      panner.pan.value = 0;

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(panner);
      panner.connect(this.compressor);
      osc.start();

      this.rivalVoices.push({ osc, filter, gain, panner });
    }
  }

  public setAudioMix(engine: number, sfx: number, ambience: number): void {
    this.engineMix = Math.max(0, Math.min(1, engine));
    this.sfxMix = Math.max(0, Math.min(1, sfx));
    this.ambienceMix = Math.max(0, Math.min(1, ambience));
  }

  public setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.03);
    }
  }

  public getVolume(): number {
    return this.volume;
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.03);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public updateContinuous(
    active: boolean,
    carId: CarId,
    speed: number,
    rpm: number,
    throttle: number,
    drifting: boolean,
    driftCharge: number,
    slipRatio: number,
    boostType: 'none' | 'drift' | 'nitro' | 'launch',
    shuntDist: number | null,
    onCurb = false
  ): void {
    if (
      !this.ctx ||
      !this.subOsc ||
      !this.bodyOsc ||
      !this.harmOsc ||
      !this.raspOsc ||
      !this.turboOsc ||
      !this.subGainNode ||
      !this.lowDroneGain ||
      !this.highRaspGain ||
      !this.highRaspFilter ||
      !this.turboGainNode ||
      !this.engineLowpass ||
      !this.exhaustFormant ||
      !this.engineMasterGain ||
      !this.tireGain ||
      !this.squealFilter1 ||
      !this.squealFilter2 ||
      !this.curbOsc ||
      !this.curbGain ||
      !this.curbLfo ||
      !this.curbLfoGain ||
      !this.windGain ||
      !this.windFilter
    ) {
      return;
    }

    const now = this.ctx.currentTime;
    if (!active) {
      this.engineMasterGain.gain.setTargetAtTime(0.0001, now, 0.09);
      this.tireGain.gain.setTargetAtTime(0.0001, now, 0.06);
      this.curbGain.gain.setTargetAtTime(0.0001, now, 0.04);
      this.curbLfoGain.gain.setTargetAtTime(0.0, now, 0.04);
      this.windGain.gain.setTargetAtTime(0.0001, now, 0.08);
      for (const rv of this.rivalVoices) {
        rv.gain.gain.setTargetAtTime(0.0001, now, 0.06);
      }
      return;
    }

    const prof = ENGINE_PROFILES[carId] ?? ENGINE_PROFILES.apex_gt;
    const clampedRpm = Math.max(0.08, Math.min(1.12, rpm));
    const nitroLift = boostType === 'nitro' ? 1.14 : boostType === 'drift' ? 1.05 : 1.0;

    // Realistic firing frequency across 6-speed RPM band
    const freq = (prof.idleHz + (prof.redlineHz - prof.idleHz) * clampedRpm) * nitroLift;
    this.subOsc.frequency.setTargetAtTime(freq * 0.5, now, 0.03);
    this.bodyOsc.frequency.setTargetAtTime(freq, now, 0.03);
    this.harmOsc.frequency.setTargetAtTime(freq * prof.harmMult, now, 0.03);
    this.raspOsc.frequency.setTargetAtTime(freq * (prof.harmMult + 1.0), now, 0.03);

    // Equal-power crossfade between low-RPM drone & high-RPM intake rasp
    const load = Math.max(throttle, boostType !== 'none' ? 1 : 0);
    const blend = Math.max(0, Math.min(1, (clampedRpm - 0.25) / 0.72));
    const lowWeight = Math.cos(blend * Math.PI * 0.5);
    const highWeight = Math.sin(blend * Math.PI * 0.5);

    this.subGainNode.gain.setTargetAtTime(prof.subGain * (0.65 + lowWeight * 0.45), now, 0.06);
    this.lowDroneGain.gain.setTargetAtTime(0.14 + lowWeight * 0.16, now, 0.05);
    this.highRaspGain.gain.setTargetAtTime(
      Math.max(0.0001, highWeight * (0.04 + load * 0.14)),
      now,
      0.045
    );
    this.highRaspFilter.frequency.setTargetAtTime(prof.raspHz * (0.75 + clampedRpm * 0.55), now, 0.05);
    this.exhaustFormant.frequency.setTargetAtTime(prof.exhaustResHz + clampedRpm * 140, now, 0.06);

    const cutoff = 260 + clampedRpm * 980 + load * 820 + (boostType === 'nitro' ? 600 : 0);
    this.engineLowpass.frequency.setTargetAtTime(cutoff, now, 0.045);

    const engVol = (0.14 + clampedRpm * 0.09 + load * 0.09) * this.engineMix;
    this.engineMasterGain.gain.setTargetAtTime(Math.max(0.0001, engVol), now, 0.05);

    // Twin-turbocharger spool whine
    const turboFreq = 1650 + clampedRpm * 2400 + (boostType === 'nitro' ? 800 : 0);
    const turboVol =
      prof.turboGain * Math.max(0, clampedRpm - 0.35) * (0.35 + load * 0.65) * this.engineMix;
    this.turboOsc.frequency.setTargetAtTime(turboFreq, now, 0.06);
    this.turboGainNode.gain.setTargetAtTime(Math.max(0.0001, turboVol), now, 0.07);

    // Multi-modal dry asphalt tire squeal
    const absSpeed = Math.abs(speed);
    const squealIntensity =
      absSpeed > 18
        ? Math.min(1, (drifting ? 0.5 + driftCharge * 0.5 : 0) + Math.max(0, slipRatio - 0.14) * 1.6)
        : 0;
    const tireVol = squealIntensity > 0.08 ? squealIntensity * 0.22 * this.ambienceMix : 0.0001;
    this.tireGain.gain.setTargetAtTime(Math.max(0.0001, tireVol), now, 0.05);

    const wobble = Math.sin(now * 23) * 35;
    this.squealFilter1.frequency.setTargetAtTime(940 + squealIntensity * 210 + wobble, now, 0.04);
    this.squealFilter2.frequency.setTargetAtTime(1640 + squealIntensity * 290 - wobble, now, 0.04);

    // Surface-dependent concrete curb rumble strips
    if (onCurb && absSpeed > 10 && this.ambienceMix > 0.01) {
      const curbStrength = Math.min(1, absSpeed / 65);
      this.curbOsc.frequency.setTargetAtTime(52 + curbStrength * 34, now, 0.04);
      this.curbLfo.frequency.setTargetAtTime(10 + curbStrength * 22, now, 0.04);
      this.curbGain.gain.setTargetAtTime((0.08 + curbStrength * 0.08) * this.ambienceMix, now, 0.03);
      this.curbLfoGain.gain.setTargetAtTime(0.05 * curbStrength * this.ambienceMix, now, 0.03);
    } else {
      this.curbGain.gain.setTargetAtTime(0.0001, now, 0.04);
      this.curbLfoGain.gain.setTargetAtTime(0.0, now, 0.04);
    }

    // Aerodynamic wind & asphalt rolling hum
    const windNorm = Math.min(1.2, Math.max(0, (absSpeed - 14) / 78));
    this.windGain.gain.setTargetAtTime(
      Math.max(0.0001, (0.002 + windNorm * windNorm * 0.17) * this.ambienceMix),
      now,
      0.08
    );
    this.windFilter.frequency.setTargetAtTime(320 + windNorm * 950, now, 0.08);

    // Incoming Shunt lock-on proximity radar tone
    if (shuntDist !== null && shuntDist < 190) {
      const interval = Math.max(0.11, Math.min(0.45, shuntDist / 340));
      if (now - this.lastWarningBeep >= interval) {
        this.lastWarningBeep = now;
        const pitch = shuntDist < 55 ? 1120 : 840;
        this.playTone(pitch, pitch * 1.06, 0.065, 'triangle', 0.14);
      }
    }
  }

  /** Updates 3 pooled spatial stereo + Doppler engine voices for the 3 nearest rivals */
  public updateSpatialRivals(
    active: boolean,
    meX: number,
    meZ: number,
    meVx: number,
    meVz: number,
    meYaw: number,
    rivals: Array<{ x: number; z: number; vx: number; vz: number; rpm: number; carId: CarId }>
  ): void {
    if (!this.ctx || this.rivalVoices.length === 0) return;
    const now = this.ctx.currentTime;
    if (!active || this.muted) {
      for (const rv of this.rivalVoices) {
        rv.gain.gain.setTargetAtTime(0.0001, now, 0.06);
      }
      return;
    }

    const fx = Math.sin(meYaw);
    const fz = Math.cos(meYaw);
    const rx = -fz;
    const rz = fx;

    const sorted = rivals
      .map((r) => {
        const dx = r.x - meX;
        const dz = r.z - meZ;
        return { r, dx, dz, dist: Math.hypot(dx, dz) };
      })
      .filter((item) => item.dist > 1.5 && item.dist < 58)
      .sort((a, b) => a.dist - b.dist);

    for (let i = 0; i < this.rivalVoices.length; i++) {
      const rv = this.rivalVoices[i];
      const item = sorted[i];
      if (!item) {
        rv.gain.gain.setTargetAtTime(0.0001, now, 0.07);
        continue;
      }

      const { r, dx, dz, dist } = item;
      const prof = ENGINE_PROFILES[r.carId] ?? ENGINE_PROFILES.apex_gt;
      const baseFreq = prof.idleHz + (prof.redlineHz - prof.idleHz) * Math.max(0.15, Math.min(1, r.rpm));

      // Velocity-based Doppler shift (approaching = higher pitch, receding = lower pitch)
      const relVx = r.vx - meVx;
      const relVz = r.vz - meVz;
      const closingSpeed = -(relVx * (dx / dist) + relVz * (dz / dist));
      const doppler = Math.max(0.76, Math.min(1.28, 1 + closingSpeed / 195));

      const atten = Math.max(0, 1 - dist / 58);
      const vol = atten * atten * 0.14 * this.engineMix;

      // Stereo pan (-1 left, +1 right relative to player heading)
      const lat = (dx * rx + dz * rz) / dist;
      const pan = Math.max(-0.92, Math.min(0.92, lat));

      rv.osc.frequency.setTargetAtTime(baseFreq * doppler, now, 0.04);
      rv.filter.frequency.setTargetAtTime(320 + atten * 950, now, 0.05);
      rv.gain.gain.setTargetAtTime(Math.max(0.0001, vol), now, 0.05);
      rv.panner.pan.setTargetAtTime(pan, now, 0.04);
    }
  }

  public playGearShift(carId: CarId): void {
    if (!this.ctx || !this.compressor || this.muted) return;
    this.playNoise(0.08, 380, 'bandpass', 0.2, false);
    this.playTone(135, 58, 0.075, 'triangle', 0.16);

    if (carId === 'phantom_rx' || carId === 'hyperion_x') {
      this.playNoise(0.12, 3400, 'bandpass', 0.08, true);
    }
  }

  private playTone(
    startFreq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    gainVal: number,
    delay = 0,
    sendEcho = false
  ): void {
    if (!this.ctx || !this.compressor || this.muted) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, now);
    if (endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    const scaledGain = Math.max(0.0001, gainVal * this.sfxMix);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(scaledGain, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(g);
    g.connect(this.compressor);
    if (sendEcho && this.urbanEchoSend) {
      g.connect(this.urbanEchoSend);
    }
    osc.start(now);
    osc.stop(now + duration + 0.025);
  }

  private playNoise(
    duration: number,
    filterFreq: number,
    filterType: BiquadFilterType,
    gainVal: number,
    useWhite = false,
    sendEcho = false
  ): void {
    if (!this.ctx || !this.compressor || this.muted) return;
    const buf = useWhite ? this.whiteNoiseBuffer : this.pinkNoiseBuffer;
    if (!buf) return;

    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(80, filterFreq * 0.35), now + duration);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.0001, gainVal * this.sfxMix), now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.compressor);
    if (sendEcho && this.urbanEchoSend) {
      g.connect(this.urbanEchoSend);
    }
    src.start(now);
    src.stop(now + duration + 0.03);
  }

  /** Crisp mechanical ordnance latch/lock click instead of an arcade synth chime */
  public playPickup(): void {
    this.playNoise(0.055, 2200, 'bandpass', 0.22, true);
    this.playTone(320, 180, 0.05, 'triangle', 0.16, 0);
    this.playTone(620, 740, 0.07, 'sine', 0.12, 0.045);
  }

  public playPowerUp(type: PowerUpType): void {
    switch (type) {
      case 'shunt':
        // Pneumatic missile tube launch + rocket ignition roar
        this.playTone(170, 58, 0.18, 'sine', 0.28, 0, true);
        this.playNoise(0.32, 1750, 'bandpass', 0.28, false, true);
        break;
      case 'nitro':
        this.playTone(110, 48, 0.28, 'sine', 0.35);
        this.playNoise(0.65, 1900, 'bandpass', 0.34, false);
        this.playNoise(0.45, 3600, 'highpass', 0.1, true);
        break;
      case 'shield':
        this.playTone(260, 520, 0.22, 'sine', 0.18);
        this.playNoise(0.18, 2800, 'bandpass', 0.12, true);
        break;
      case 'mine':
        // Metallic clank drop + arming double-beep
        this.playNoise(0.08, 1100, 'bandpass', 0.2, false);
        this.playTone(480, 340, 0.06, 'triangle', 0.16, 0);
        this.playTone(760, 760, 0.06, 'sine', 0.14, 0.08);
        break;
      case 'barge':
        // Heavy concussive air-cannon shockwave with urban canyon echo
        this.playTone(130, 28, 0.44, 'sine', 0.48, 0, true);
        this.playNoise(0.38, 680, 'lowpass', 0.4, false, true);
        break;
      case 'bolt':
        // High-voltage electric arc crackle bursts
        for (const delay of [0, 0.11, 0.22]) {
          this.playTone(1450, 320, 0.075, 'sawtooth', 0.14, delay);
          this.playNoise(0.08, 3600, 'highpass', 0.18, true);
        }
        break;
      case 'repair':
        // Pneumatic wrench + pressurized steam hiss
        this.playNoise(0.24, 3100, 'bandpass', 0.18, true);
        this.playTone(360, 540, 0.16, 'triangle', 0.14, 0.04);
        break;
      case 'shock':
        // High-voltage EMP sky-strike crackle + bass drop + urban echo
        this.playTone(1800, 140, 0.35, 'sawtooth', 0.2, 0, true);
        this.playTone(120, 32, 0.45, 'sine', 0.42, 0.04, true);
        this.playNoise(0.32, 3400, 'highpass', 0.24, true, true);
        break;
    }
  }

  public playSkillBlock(): void {
    this.playTone(720, 1480, 0.14, 'triangle', 0.22);
    this.playNoise(0.1, 3200, 'bandpass', 0.18, true);
  }

  public playLaunchBoost(): void {
    this.playTone(130, 56, 0.22, 'sine', 0.34);
    this.playNoise(0.38, 2200, 'bandpass', 0.28, false);
  }

  public playHit(): void {
    // Heavy bodywork sheet-metal crunch + chassis impact thump + city echo
    this.playTone(125, 34, 0.24, 'sine', 0.44, 0, true);
    this.playNoise(0.24, 920, 'lowpass', 0.36, false, true);
    this.playNoise(0.14, 2400, 'bandpass', 0.24, true, true);
  }

  public playShieldBlock(): void {
    this.playTone(780, 1180, 0.16, 'sine', 0.22);
    this.playNoise(0.12, 3200, 'bandpass', 0.14, true);
  }

  public playWreck(): void {
    // Multi-layered ordnance detonation + metallic shatter + urban canyon reverb tail
    this.playTone(130, 22, 0.76, 'sine', 0.52, 0, true);
    this.playNoise(0.88, 1050, 'lowpass', 0.54, false, true);
    this.playNoise(0.36, 2600, 'bandpass', 0.26, true, true);
  }

  public playDriftBoost(): void {
    this.playTone(150, 68, 0.14, 'sine', 0.24);
    this.playNoise(0.3, 2100, 'bandpass', 0.22, false);
  }

  public playWallHit(intensity: number): void {
    const norm = Math.min(1, intensity / 38);
    // Steel guardrail impact + sheet metal scrape
    this.playTone(115, 42, 0.15, 'sine', 0.2 + norm * 0.22, 0, norm > 0.55);
    this.playNoise(0.18, 1450, 'bandpass', 0.16 + norm * 0.22, false, norm > 0.55);
    this.playNoise(0.14, 3400, 'highpass', 0.06 + norm * 0.12, true);
  }

  public playCountdown(go: boolean): void {
    if (go) {
      this.playTone(880, 1320, 0.34, 'triangle', 0.26);
      this.playTone(440, 660, 0.34, 'sine', 0.2);
    } else {
      this.playTone(440, 440, 0.15, 'triangle', 0.2);
    }
  }

  public playLap(finished: boolean): void {
    if (finished) {
      this.playTone(523, 523, 0.14, 'triangle', 0.2, 0);
      this.playTone(659, 659, 0.14, 'triangle', 0.2, 0.11);
      this.playTone(784, 784, 0.16, 'triangle', 0.22, 0.22);
      this.playTone(1046, 1046, 0.38, 'triangle', 0.24, 0.34);
    } else {
      this.playTone(660, 880, 0.14, 'triangle', 0.18, 0);
      this.playTone(880, 1100, 0.2, 'triangle', 0.18, 0.1);
    }
  }
}
