import * as THREE from 'three';
import { NeonTrack } from '../../shared/track.js';
import {
  GAME_CONSTANTS,
  MineState,
  POWERUP_META,
  PowerUpType,
  ProjectileState,
  RaceEvent,
  RacerState,
  ShockDomeState,
} from '../../shared/types.js';
import { createHeatHazeMaterial } from './shaders.js';

interface Particle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  r: number;
  g: number;
  b: number;
}

interface SmokePuff {
  sprite: THREE.Sprite;
  active: boolean;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  baseScale: number;
  maxOpacity: number;
  growth: number;
}

interface ShockWave {
  ring: THREE.Mesh;
  age: number;
  maxAge: number;
  maxRadius: number;
}

interface Fireball {
  sprite: THREE.Sprite;
  age: number;
  maxAge: number;
  maxScale: number;
}

interface ScorchDecal {
  mesh: THREE.Mesh;
  age: number;
  maxAge: number;
  active: boolean;
}

interface SkidSegment {
  age: number;
  maxAge: number;
}

interface PadVisual {
  root: THREE.Group;
  canister: THREE.Group;
  plateMat: THREE.MeshStandardMaterial;
  ledMat: THREE.MeshStandardMaterial;
  currentType: PowerUpType;
  baseY: number;
}

interface BoltArcVisual {
  group: THREE.Group;
  line: THREE.Line;
  posAttr: THREE.BufferAttribute;
}

export class EffectsManager {
  public readonly group = new THREE.Group();

  private padVisuals: PadVisual[] = [];
  private padPlateTexCache = new Map<PowerUpType, THREE.CanvasTexture>();
  private shuntMeshes = new Map<number, THREE.Group>();
  private boltVisuals = new Map<number, BoltArcVisual>();
  private mineMeshes = new Map<number, { group: THREE.Group; ledMat: THREE.MeshStandardMaterial }>();
  private shockDomeMeshes = new Map<number, THREE.Group>();
  private shockWaves: ShockWave[] = [];
  private fireballs: Fireball[] = [];

  // Pooled GPU Sparks, Shrapnel & Welding Debris
  private readonly maxParticles = 540;
  private particles: Particle[] = [];
  private particleCursor = 0;
  private particlePosArr: Float32Array;
  private particleColArr: Float32Array;
  private particleGeo: THREE.BufferGeometry;
  private particleDensity = 1.0;

  // Pooled Volumetric-look Tire Smoke, Exhaust & Dust Sprites
  private readonly maxSmoke = 90;
  private smokePool: SmokePuff[] = [];
  private smokeCursor = 0;

  // Pooled Tarmac Scorch Decals (explosions & electric arc grounds)
  private readonly maxScorches = 48;
  private scorchPool: ScorchDecal[] = [];
  private scorchCursor = 0;

  // Pooled Matte Dark Rubber Tire Skid Marks (NormalBlending, zero neon!)
  private readonly maxSkids = 720;
  private skids: SkidSegment[] = [];
  private skidCursor = 0;
  private skidPosArr: Float32Array;
  private skidGeo: THREE.BufferGeometry;
  private lastRearTirePos = new Map<
    string,
    { lx: number; ly: number; lz: number; rx: number; ry: number; rz: number }
  >();

  // Shared materials & textures
  private heatHazeMat: THREE.ShaderMaterial;
  private fireballTex: THREE.CanvasTexture;
  private dustRingTex: THREE.CanvasTexture;

  // Shared ordnance geometries
  private shuntBodyGeo = new THREE.CylinderGeometry(0.16, 0.24, 2.0, 8);
  private shuntNoseGeo = new THREE.ConeGeometry(0.16, 0.55, 8);
  private shuntFinGeo = new THREE.BoxGeometry(0.65, 0.05, 0.42);
  private shuntFlameGeo = new THREE.ConeGeometry(0.18, 0.75, 7);
  private mineBaseGeo = new THREE.CylinderGeometry(0.66, 0.78, 0.22, 12);
  private mineCapGeo = new THREE.CylinderGeometry(0.42, 0.55, 0.12, 10);
  private mineSpikeGeo = new THREE.ConeGeometry(0.08, 0.28, 6);
  private mineLedGeo = new THREE.SphereGeometry(0.09, 8, 8);

  private ordnanceMetalMat = new THREE.MeshStandardMaterial({
    color: 0x2e3236,
    roughness: 0.38,
    metalness: 0.85,
  });
  private mineOliveMat = new THREE.MeshStandardMaterial({
    color: 0x3b4032,
    roughness: 0.58,
    metalness: 0.55,
  });
  private thrusterHotMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0xff9933).multiplyScalar(2.4),
    toneMapped: false,
  });

  constructor(track: NeonTrack) {
    this.shuntBodyGeo.rotateX(Math.PI / 2);
    this.shuntNoseGeo.rotateX(Math.PI / 2);
    this.shuntFlameGeo.rotateX(-Math.PI / 2);

    this.heatHazeMat = createHeatHazeMaterial();
    this.fireballTex = this.createFireballTexture();
    this.dustRingTex = this.createDustRingTexture();

    this.buildGroundedWeaponPads(track);

    // 1. Metallic sparks & debris GPU pool
    this.particlePosArr = new Float32Array(this.maxParticles * 3);
    this.particleColArr = new Float32Array(this.maxParticles * 3);
    for (let i = 0; i < this.maxParticles; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        life: 1,
        r: 1,
        g: 1,
        b: 1,
      });
      this.particlePosArr[i * 3 + 1] = -999;
    }

    this.particleGeo = new THREE.BufferGeometry();
    this.particleGeo.setAttribute('position', new THREE.BufferAttribute(this.particlePosArr, 3));
    this.particleGeo.setAttribute('color', new THREE.BufferAttribute(this.particleColArr, 3));
    const sparkTex = this.createSparkTexture();
    const points = new THREE.Points(
      this.particleGeo,
      new THREE.PointsMaterial({
        size: 0.44,
        map: sparkTex,
        alphaTest: 0.02,
        vertexColors: true,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    points.frustumCulled = false;
    this.group.add(points);

    // 2. Soft Billowy Tire Smoke / Dust / Dark Explosion Smoke Pool
    const smokeTex = this.createSmokeTexture();
    for (let i = 0; i < this.maxSmoke; i++) {
      const mat = new THREE.SpriteMaterial({
        map: smokeTex,
        color: 0xcfd4dc,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      this.group.add(sprite);
      this.smokePool.push({
        sprite,
        active: false,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        life: 0.75,
        baseScale: 1.4,
        maxOpacity: 0.44,
        growth: 2.0,
      });
    }

    // 3. Matte Dark Rubber Drift Skid Mark Quads (NO additive neon!)
    this.skidPosArr = new Float32Array(this.maxSkids * 6 * 3);
    for (let i = 0; i < this.maxSkids; i++) {
      this.skids.push({ age: 99, maxAge: 7.0 });
    }
    this.skidGeo = new THREE.BufferGeometry();
    this.skidGeo.setAttribute('position', new THREE.BufferAttribute(this.skidPosArr, 3));
    const skidMat = new THREE.MeshBasicMaterial({
      color: 0x121212,
      transparent: true,
      opacity: 0.58,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const skidMesh = new THREE.Mesh(this.skidGeo, skidMat);
    skidMesh.frustumCulled = false;
    this.group.add(skidMesh);

    // 4. Pooled Tarmac Scorch Decals
    const scorchTex = this.createScorchTexture();
    const scorchGeo = new THREE.PlaneGeometry(4.2, 4.2);
    scorchGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < this.maxScorches; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: scorchTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      });
      const mesh = new THREE.Mesh(scorchGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.scorchPool.push({ mesh, age: 99, maxAge: 14, active: false });
    }
  }

  private createSparkTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 28);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.35, 'rgba(255, 235, 195, 0.85)');
    grad.addColorStop(1, 'rgba(255, 160, 60, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  }

  private createSmokeTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
    grad.addColorStop(0, 'rgba(230, 232, 236, 0.72)');
    grad.addColorStop(0.45, 'rgba(185, 188, 194, 0.36)');
    grad.addColorStop(1, 'rgba(140, 142, 148, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }

  private createFireballTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
    grad.addColorStop(0, 'rgba(255, 250, 220, 1.0)');
    grad.addColorStop(0.32, 'rgba(255, 145, 35, 0.88)');
    grad.addColorStop(0.68, 'rgba(180, 48, 12, 0.42)');
    grad.addColorStop(1, 'rgba(40, 20, 10, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createDustRingTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    const grad = ctx.createRadialGradient(64, 64, 34, 64, 64, 62);
    grad.addColorStop(0, 'rgba(175, 168, 156, 0)');
    grad.addColorStop(0.45, 'rgba(185, 178, 166, 0.55)');
    grad.addColorStop(0.75, 'rgba(155, 150, 142, 0.32)');
    grad.addColorStop(1, 'rgba(130, 126, 120, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }

  private createScorchTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 58);
    grad.addColorStop(0, 'rgba(12, 12, 14, 0.88)');
    grad.addColorStop(0.45, 'rgba(24, 22, 20, 0.55)');
    grad.addColorStop(0.8, 'rgba(38, 36, 34, 0.18)');
    grad.addColorStop(1, 'rgba(38, 36, 34, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }

  private createPadPlateTexture(type: PowerUpType): THREE.CanvasTexture {
    const meta = POWERUP_META[type];
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d')!;

    // Brushed dark gunmetal steel pad plate
    ctx.fillStyle = '#24272b';
    ctx.fillRect(0, 0, 256, 256);

    // Subtle weathered treadplate dots
    ctx.fillStyle = 'rgba(255,255,255,0.04)';
    for (let y = 16; y < 240; y += 20) {
      for (let x = 16; x < 240; x += 20) {
        ctx.fillRect(x, y, 6, 3);
      }
    }

    // Muted industrial hazard border frame
    ctx.strokeStyle = '#c8a632';
    ctx.lineWidth = 10;
    ctx.strokeRect(10, 10, 236, 236);

    // Accent strip matching weapon category (solid painted steel, not neon)
    ctx.fillStyle = meta.color;
    ctx.globalAlpha = 0.85;
    ctx.fillRect(22, 22, 212, 14);
    ctx.fillRect(22, 220, 212, 14);
    ctx.globalAlpha = 1.0;

    // Stenciled white tactical emblem in center
    ctx.strokeStyle = '#e4e6ea';
    ctx.fillStyle = '#e4e6ea';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    switch (type) {
      case 'shunt':
        ctx.beginPath();
        ctx.arc(128, 128, 38, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(128, 128, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(128, 68); ctx.lineTo(128, 92);
        ctx.moveTo(128, 164); ctx.lineTo(128, 188);
        ctx.moveTo(68, 128); ctx.lineTo(92, 128);
        ctx.moveTo(164, 128); ctx.lineTo(188, 128);
        ctx.stroke();
        break;
      case 'nitro':
        for (const dy of [-20, 20]) {
          ctx.beginPath();
          ctx.moveTo(86, 134 + dy);
          ctx.lineTo(128, 94 + dy);
          ctx.lineTo(170, 134 + dy);
          ctx.stroke();
        }
        break;
      case 'shield':
        ctx.beginPath();
        ctx.moveTo(128, 66);
        ctx.lineTo(176, 88);
        ctx.lineTo(166, 148);
        ctx.lineTo(128, 186);
        ctx.lineTo(90, 148);
        ctx.lineTo(80, 88);
        ctx.closePath();
        ctx.stroke();
        break;
      case 'mine':
        ctx.beginPath();
        ctx.arc(128, 128, 28, 0, Math.PI * 2);
        ctx.fill();
        for (let a = 0; a < 8; a++) {
          const ang = (a / 8) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(128 + Math.cos(ang) * 32, 128 + Math.sin(ang) * 32);
          ctx.lineTo(128 + Math.cos(ang) * 58, 128 + Math.sin(ang) * 58);
          ctx.stroke();
        }
        break;
      case 'barge':
        ctx.beginPath();
        ctx.arc(128, 128, 22, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(128, 128, 48, 0, Math.PI * 2);
        ctx.stroke();
        break;
      case 'bolt':
        ctx.beginPath();
        ctx.moveTo(142, 62);
        ctx.lineTo(94, 132);
        ctx.lineTo(128, 132);
        ctx.lineTo(114, 194);
        ctx.lineTo(164, 118);
        ctx.lineTo(130, 118);
        ctx.closePath();
        ctx.fill();
        break;
      case 'repair':
        ctx.fillRect(112, 74, 32, 108);
        ctx.fillRect(74, 112, 108, 32);
        break;
      case 'shock':
        ctx.beginPath();
        ctx.arc(128, 128, 52, 0, Math.PI * 2);
        ctx.stroke();
        for (const dx of [-24, 0, 24]) {
          ctx.beginPath();
          ctx.moveTo(128 + dx + 6, 86);
          ctx.lineTo(128 + dx - 8, 128);
          ctx.lineTo(128 + dx + 6, 128);
          ctx.lineTo(128 + dx - 6, 170);
          ctx.stroke();
        }
        break;
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  private getPadPlateTexture(type: PowerUpType): THREE.CanvasTexture {
    let tex = this.padPlateTexCache.get(type);
    if (!tex) {
      tex = this.createPadPlateTexture(type);
      this.padPlateTexCache.set(type, tex);
    }
    return tex;
  }

  private buildGroundedWeaponPads(track: NeonTrack): void {
    const plateGeo = new THREE.BoxGeometry(2.6, 0.06, 2.6);
    const canisterGeo = new THREE.CylinderGeometry(0.36, 0.4, 0.62, 10);
    const capGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.1, 10);
    const ledBandGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.14, 10);

    const canisterBodyMat = new THREE.MeshStandardMaterial({
      color: 0x26292e,
      roughness: 0.42,
      metalness: 0.85,
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: 0x52565c,
      roughness: 0.35,
      metalness: 0.9,
    });

    for (const pad of track.powerUpPads) {
      const plateTex = this.getPadPlateTexture(pad.type);

      const meta = POWERUP_META[pad.type];
      const root = new THREE.Group();
      root.position.set(pad.x, pad.y, pad.z);
      root.rotation.y = pad.yaw;

      const plateMat = new THREE.MeshStandardMaterial({
        map: plateTex,
        roughness: 0.58,
        metalness: 0.65,
      });
      const plate = new THREE.Mesh(plateGeo, plateMat);
      plate.position.y = -1.46;
      plate.receiveShadow = true;
      root.add(plate);

      const canister = new THREE.Group();
      canister.position.y = -0.82;

      const body = new THREE.Mesh(canisterGeo, canisterBodyMat);
      body.castShadow = true;
      canister.add(body);

      const topCap = new THREE.Mesh(capGeo, capMat);
      topCap.position.y = 0.32;
      const botCap = new THREE.Mesh(capGeo, capMat);
      botCap.position.y = -0.32;
      canister.add(topCap, botCap);

      const ledMat = new THREE.MeshStandardMaterial({
        color: meta.color,
        emissive: meta.color,
        emissiveIntensity: 1.15,
        roughness: 0.25,
        metalness: 0.2,
      });
      const ledBand = new THREE.Mesh(ledBandGeo, ledMat);
      canister.add(ledBand);

      root.add(canister);
      this.group.add(root);
      this.padVisuals.push({
        root,
        canister,
        plateMat,
        ledMat,
        currentType: pad.type,
        baseY: pad.y,
      });
    }
  }

  public setQuality(quality: 'high' | 'low'): void {
    this.particleDensity = quality === 'high' ? 1.0 : 0.45;
  }

  public spawnSmoke(
    x: number,
    y: number,
    z: number,
    vx: number,
    vz: number,
    style: 'tire' | 'dark' | 'dust' | 'steam' = 'tire'
  ): void {
    const s = this.smokePool[this.smokeCursor];
    this.smokeCursor = (this.smokeCursor + 1) % this.maxSmoke;

    s.active = true;
    s.age = 0;

    const mat = s.sprite.material as THREE.SpriteMaterial;
    if (style === 'dark') {
      s.life = 1.1 + Math.random() * 0.55;
      s.baseScale = 1.9 + Math.random() * 1.1;
      s.maxOpacity = 0.72;
      s.growth = 2.6;
      s.vx = vx * 0.14 + (Math.random() - 0.5) * 4.5;
      s.vy = 2.8 + Math.random() * 2.4;
      s.vz = vz * 0.14 + (Math.random() - 0.5) * 4.5;
      mat.color.setHex(0x282624);
    } else if (style === 'dust') {
      s.life = 0.85 + Math.random() * 0.4;
      s.baseScale = 1.6 + Math.random() * 0.9;
      s.maxOpacity = 0.52;
      s.growth = 2.4;
      s.vx = vx * 0.22 + (Math.random() - 0.5) * 6.0;
      s.vy = 1.4 + Math.random() * 1.4;
      s.vz = vz * 0.22 + (Math.random() - 0.5) * 6.0;
      mat.color.setHex(0x9a9285);
    } else if (style === 'steam') {
      s.life = 0.55 + Math.random() * 0.25;
      s.baseScale = 0.95 + Math.random() * 0.45;
      s.maxOpacity = 0.45;
      s.growth = 1.8;
      s.vx = vx * 0.12 + (Math.random() - 0.5) * 2.0;
      s.vy = 2.6 + Math.random() * 1.2;
      s.vz = vz * 0.12 + (Math.random() - 0.5) * 2.0;
      mat.color.setHex(0xdce2e8);
    } else {
      // Realistic light-grey rubber tire smoke
      s.life = 0.7 + Math.random() * 0.35;
      s.baseScale = 1.15 + Math.random() * 0.6;
      s.maxOpacity = 0.44;
      s.growth = 2.1;
      s.vx = vx * 0.15 + (Math.random() - 0.5) * 2.4;
      s.vy = 1.6 + Math.random() * 1.2;
      s.vz = vz * 0.15 + (Math.random() - 0.5) * 2.4;
      mat.color.setHex(0xcfd4dc);
    }

    s.sprite.position.set(x, y, z);
    s.sprite.scale.set(s.baseScale, s.baseScale, 1);
    s.sprite.visible = true;
    mat.opacity = s.maxOpacity;
  }

  public spawnFireball(x: number, y: number, z: number, maxScale = 7.5, maxAge = 0.34): void {
    const mat = new THREE.SpriteMaterial({
      map: this.fireballTex,
      color: new THREE.Color(0xffbb66).multiplyScalar(1.8),
      toneMapped: false,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(x, y, z);
    sprite.scale.set(1.2, 1.2, 1);
    this.group.add(sprite);
    this.fireballs.push({ sprite, age: 0, maxAge, maxScale });
  }

  public spawnScorchDecal(x: number, y: number, z: number, scale = 1.0): void {
    const sc = this.scorchPool[this.scorchCursor];
    this.scorchCursor = (this.scorchCursor + 1) % this.maxScorches;
    sc.active = true;
    sc.age = 0;
    sc.maxAge = 14.0;
    sc.mesh.position.set(x, y + 0.03, z);
    sc.mesh.rotation.y = Math.random() * Math.PI * 2;
    sc.mesh.scale.setScalar(scale);
    sc.mesh.visible = true;
    (sc.mesh.material as THREE.MeshBasicMaterial).opacity = 0.78;
  }

  public spawnBurst(
    x: number,
    y: number,
    z: number,
    hexColor: number,
    count: number,
    speed: number,
    life: number
  ): void {
    const actualCount = Math.max(2, Math.round(count * this.particleDensity));
    const col = new THREE.Color(hexColor);

    for (let i = 0; i < actualCount; i++) {
      const p = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % this.maxParticles;

      const theta = Math.random() * Math.PI * 2;
      const up = Math.random() * 0.85 + 0.15;
      const spd = speed * (0.4 + Math.random() * 0.85);

      p.active = true;
      p.x = x + (Math.random() - 0.5) * 0.7;
      p.y = y + Math.random() * 0.5;
      p.z = z + (Math.random() - 0.5) * 0.7;
      p.vx = Math.cos(theta) * spd;
      p.vy = up * spd * 0.72;
      p.vz = Math.sin(theta) * spd;
      p.age = 0;
      p.life = life * (0.65 + Math.random() * 0.55);
      p.r = col.r;
      p.g = col.g;
      p.b = col.b;
    }
  }

  public spawnShockWave(x: number, y: number, z: number, maxRadius: number): void {
    const ring = new THREE.Mesh(
      new THREE.PlaneGeometry(2.0, 2.0),
      new THREE.MeshBasicMaterial({
        map: this.dustRingTex,
        transparent: true,
        opacity: 0.78,
        blending: THREE.NormalBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, y + 0.12, z);
    this.group.add(ring);
    this.shockWaves.push({ ring, age: 0, maxAge: 0.48, maxRadius });
  }

  public spawnBargeWave(x: number, y: number, z: number): void {
    this.spawnShockWave(x, y, z, GAME_CONSTANTS.BARGE_RADIUS);
    // Ground-hugging radial road dust & metallic debris burst
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      this.spawnSmoke(x + Math.cos(a) * 1.4, y + 0.35, z + Math.sin(a) * 1.4, Math.cos(a) * 26, Math.sin(a) * 26, 'dust');
    }
    this.spawnBurst(x, y + 0.5, z, 0xffd28a, 18, 24, 0.38);
  }

  public handleRaceEvent(ev: RaceEvent): void {
    switch (ev.type) {
      case 'pickup':
        // Subtle metallic latch sparks
        this.spawnBurst(ev.x, ev.y - 0.6, ev.z, 0xd8dce4, 6, 8, 0.25);
        break;
      case 'barge':
        this.spawnBargeWave(ev.x, ev.y, ev.z);
        break;
      case 'wreck':
        this.spawnFireball(ev.x, ev.y + 1.1, ev.z, 9.0, 0.38);
        this.spawnShockWave(ev.x, ev.y, ev.z, 9.5);
        this.spawnScorchDecal(ev.x, ev.y, ev.z, 1.35);
        this.spawnBurst(ev.x, ev.y + 0.4, ev.z, 0xff8833, 44, 30, 0.85);
        this.spawnBurst(ev.x, ev.y + 0.5, ev.z, 0xffe099, 24, 22, 0.65);
        for (let s = 0; s < 6; s++) {
          this.spawnSmoke(
            ev.x + (Math.random() - 0.5) * 1.5,
            ev.y + 0.8,
            ev.z + (Math.random() - 0.5) * 1.5,
            (Math.random() - 0.5) * 14,
            (Math.random() - 0.5) * 14,
            'dark'
          );
        }
        break;
      case 'mine_explode':
        this.spawnFireball(ev.x, ev.y + 0.9, ev.z, 7.2, 0.32);
        this.spawnShockWave(ev.x, ev.y, ev.z, 8.0);
        this.spawnScorchDecal(ev.x, ev.y, ev.z, 1.15);
        this.spawnBurst(ev.x, ev.y + 0.2, ev.z, 0xff9933, 34, 28, 0.68);
        this.spawnBurst(ev.x, ev.y + 0.2, ev.z, 0xd0d4dc, 16, 24, 0.55); // metallic shrapnel
        for (let s = 0; s < 4; s++) {
          this.spawnSmoke(ev.x, ev.y + 0.7, ev.z, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12, 'dark');
        }
        break;
      case 'hit':
        // Kinetic impact: concussive dust + metallic sparks + small tarmac scorch
        this.spawnShockWave(ev.x, ev.y, ev.z, 4.8);
        this.spawnScorchDecal(ev.x, ev.y, ev.z, 0.65);
        this.spawnBurst(ev.x, ev.y + 0.4, ev.z, 0xffcc66, 22, 20, 0.42);
        this.spawnSmoke(ev.x, ev.y + 0.5, ev.z, 0, 0, 'dust');
        this.spawnSmoke(ev.x, ev.y + 0.7, ev.z, 0, 0, 'dark');
        break;
      case 'shield_block':
      case 'skill_block':
        this.spawnBurst(ev.x, ev.y + 0.4, ev.z, 0x99ddff, 22, 18, 0.4);
        break;
      case 'shock_deploy':
      case 'shock_hit':
        this.spawnShockWave(ev.x, ev.y, ev.z, 6.8);
        this.spawnScorchDecal(ev.x, ev.y, ev.z, 0.9);
        this.spawnBurst(ev.x, ev.y + 0.8, ev.z, 0x66e0ff, 26, 22, 0.45);
        break;
      case 'launch_boost':
        this.spawnBurst(ev.x, ev.y + 0.25, ev.z, 0xffcc44, 16, 15, 0.32);
        this.spawnSmoke(ev.x, ev.y + 0.2, ev.z, 0, 0, 'tire');
        break;
      case 'repair':
        // White-blue welding sparks + engine bay steam
        this.spawnBurst(ev.x, ev.y + 0.6, ev.z, 0xddeeff, 18, 12, 0.35);
        for (let s = 0; s < 3; s++) {
          this.spawnSmoke(ev.x, ev.y + 0.9, ev.z, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4, 'steam');
        }
        break;
      case 'nitro':
        this.spawnBurst(ev.x, ev.y + 0.3, ev.z, 0x99ccff, 12, 16, 0.28);
        break;
      case 'drift_boost':
        this.spawnBurst(ev.x, ev.y + 0.25, ev.z, 0xffaa44, 12, 14, 0.28);
        break;
      case 'wall_hit':
        this.spawnBurst(ev.x, ev.y + 0.35, ev.z, 0xffcc55, 18, 18, 0.36);
        this.spawnSmoke(ev.x, ev.y + 0.3, ev.z, 0, 0, 'dust');
        break;
      case 'respawn':
        this.spawnSmoke(ev.x, ev.y + 0.4, ev.z, 0, 0, 'steam');
        break;
    }
  }

  public emitDriftSkids(racer: RacerState, x: number, y: number, z: number, yaw: number): void {
    const absSpeed = Math.abs(racer.speed);
    if (racer.wreckTimer > 0 || !racer.drifting || absSpeed < 20) {
      this.lastRearTirePos.delete(racer.id);
      return;
    }

    const bodyYaw = yaw + racer.driftAngle;
    const fx = Math.sin(bodyYaw);
    const fz = Math.cos(bodyYaw);
    const rx = -fz;
    const rz = fx;

    const rearCenterX = x - fx * 1.42;
    const rearCenterZ = z - fz * 1.42;
    const lx = rearCenterX - rx * 1.02;
    const lz = rearCenterZ - rz * 1.02;
    const rtx = rearCenterX + rx * 1.02;
    const rtz = rearCenterZ + rz * 1.02;
    const ty = y + 0.04;

    const prev = this.lastRearTirePos.get(racer.id);
    if (prev) {
      const distSq = (lx - prev.lx) ** 2 + (lz - prev.lz) ** 2;
      if (distSq > 0.35 && distSq < 64) {
        this.pushSkidQuad(prev.lx, prev.ly, prev.lz, lx, ty, lz, rx, rz);
        this.pushSkidQuad(prev.rx, prev.ry, prev.rz, rtx, ty, rtz, rx, rz);

        // Realistic billowy grey rubber tire smoke
        if (Math.random() < 0.58 * this.particleDensity) {
          const leftSide = Math.random() < 0.5;
          this.spawnSmoke(
            leftSide ? lx : rtx,
            ty + 0.3,
            leftSide ? lz : rtz,
            racer.vx,
            racer.vz,
            'tire'
          );
        }

        // Subtle hot orange-gold sparks when drift boost is fully charged
        if (
          racer.driftCharge > GAME_CONSTANTS.DRIFT_CHARGE_THRESHOLD &&
          Math.random() < 0.35 * this.particleDensity
        ) {
          this.spawnBurst(rearCenterX, ty + 0.14, rearCenterZ, 0xffaa44, 2, 9, 0.22);
        }

        this.lastRearTirePos.set(racer.id, { lx, ly: ty, lz, rx: rtx, ry: ty, rz: rtz });
      }
    } else {
      this.lastRearTirePos.set(racer.id, { lx, ly: ty, lz, rx: rtx, ry: ty, rz: rtz });
    }
  }

  private pushSkidQuad(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    rx: number,
    rz: number
  ): void {
    const idx = this.skidCursor;
    this.skidCursor = (this.skidCursor + 1) % this.maxSkids;

    const seg = this.skids[idx];
    seg.age = 0;
    seg.maxAge = 7.0;

    const hw = 0.21;
    const base = idx * 18;
    const p = this.skidPosArr;

    const ax = x0 - rx * hw;
    const az = z0 - rz * hw;
    const bx = x0 + rx * hw;
    const bz = z0 + rz * hw;
    const cx = x1 - rx * hw;
    const cz = z1 - rz * hw;
    const dx = x1 + rx * hw;
    const dz = z1 + rz * hw;

    p[base + 0] = ax; p[base + 1] = y0; p[base + 2] = az;
    p[base + 3] = cx; p[base + 4] = y1; p[base + 5] = cz;
    p[base + 6] = bx; p[base + 7] = y0; p[base + 8] = bz;
    p[base + 9] = bx; p[base + 10] = y0; p[base + 11] = bz;
    p[base + 12] = cx; p[base + 13] = y1; p[base + 14] = cz;
    p[base + 15] = dx; p[base + 16] = y1; p[base + 17] = dz;
  }

  private createShuntMesh(): THREE.Group {
    const g = new THREE.Group();
    const body = new THREE.Mesh(this.shuntBodyGeo, this.ordnanceMetalMat);
    const nose = new THREE.Mesh(this.shuntNoseGeo, this.ordnanceMetalMat);
    nose.position.z = 1.25;

    const finH = new THREE.Mesh(this.shuntFinGeo, this.ordnanceMetalMat);
    finH.position.z = -0.78;
    const finV = new THREE.Mesh(this.shuntFinGeo, this.ordnanceMetalMat);
    finV.rotation.z = Math.PI / 2;
    finV.position.z = -0.78;

    // Hot rocket thruster flame (caught by restrained bloom)
    const flame = new THREE.Mesh(this.shuntFlameGeo, this.thrusterHotMat);
    flame.position.z = -1.35;

    // Heat haze distortion shimmer card behind thruster
    const haze = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.8), this.heatHazeMat);
    haze.rotation.x = -Math.PI / 2;
    haze.position.z = -2.1;

    g.add(body, nose, finH, finV, flame, haze);
    return g;
  }

  private createBoltArcVisual(): BoltArcVisual {
    const group = new THREE.Group();
    const segments = 9;
    const positions = new Float32Array((segments + 1) * 3);
    const geo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(positions, 3);
    geo.setAttribute('position', posAttr);

    const mat = new THREE.LineBasicMaterial({
      color: new THREE.Color(0x99ddff).multiplyScalar(2.2),
      toneMapped: false,
      transparent: true,
      opacity: 0.95,
    });
    const line = new THREE.Line(geo, mat);
    group.add(line);

    // Hot white-blue electric arc core spark at tip
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.2, 6, 6),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(0xeef8ff).multiplyScalar(2.4),
        toneMapped: false,
      })
    );
    core.position.z = 1.6;
    group.add(core);

    return { group, line, posAttr };
  }

  private createMineMesh(): { group: THREE.Group; ledMat: THREE.MeshStandardMaterial } {
    const group = new THREE.Group();

    const base = new THREE.Mesh(this.mineBaseGeo, this.mineOliveMat);
    base.castShadow = true;
    base.receiveShadow = true;
    group.add(base);

    const cap = new THREE.Mesh(this.mineCapGeo, this.ordnanceMetalMat);
    cap.position.y = 0.16;
    group.add(cap);

    // 6 radial metallic pressure spikes
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const spike = new THREE.Mesh(this.mineSpikeGeo, this.ordnanceMetalMat);
      spike.position.set(Math.cos(ang) * 0.56, 0.22, Math.sin(ang) * 0.56);
      spike.rotation.z = -Math.cos(ang) * 0.45;
      spike.rotation.x = Math.sin(ang) * 0.45;
      group.add(spike);
    }

    // Small pulsing red arming LED on top
    const ledMat = new THREE.MeshStandardMaterial({
      color: 0xcc1111,
      emissive: 0xff1818,
      emissiveIntensity: 2.0,
      roughness: 0.2,
      metalness: 0.1,
    });
    const led = new THREE.Mesh(this.mineLedGeo, ledMat);
    led.position.y = 0.28;
    group.add(led);

    return { group, ledMat };
  }

  private createShockDomeMesh(radius: number): THREE.Group {
    const g = new THREE.Group();
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(radius, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.52),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.26,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(radius - 0.35, radius, 28),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(0x67e8f9).multiplyScalar(1.8),
        toneMapped: false,
        transparent: true,
        opacity: 0.82,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.08;

    // Central high-voltage vertical arc column
    const bolt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.35, radius * 1.15, 6),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(0xdcf8ff).multiplyScalar(2.2),
        toneMapped: false,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
      })
    );
    bolt.position.y = radius * 0.56;

    g.add(dome, ring, bolt);
    return g;
  }

  public update(
    dt: number,
    nowSec: number,
    padsActive: boolean[],
    projectiles: ProjectileState[],
    mines: MineState[],
    cameraPos?: THREE.Vector3,
    shockDomes: ShockDomeState[] = [],
    padTypes?: PowerUpType[]
  ): void {
    this.heatHazeMat.uniforms.uTime.value = nowSec;

    // 1. Grounded weapon pads (plate stays flush; canister spins & dynamically updates type!)
    for (let i = 0; i < this.padVisuals.length; i++) {
      const pv = this.padVisuals[i];
      const active = padsActive[i] ?? true;
      pv.canister.visible = active;
      const nextType = padTypes?.[i];
      if (nextType && nextType !== pv.currentType) {
        pv.currentType = nextType;
        const meta = POWERUP_META[nextType];
        pv.plateMat.map = this.getPadPlateTexture(nextType);
        pv.plateMat.needsUpdate = true;
        pv.ledMat.color.set(meta.color);
        pv.ledMat.emissive.set(meta.color);
      }
      if (active) {
        pv.canister.rotation.y = nowSec * 1.6 + i * 0.5;
        pv.canister.position.y = -0.82 + Math.sin(nowSec * 2.4 + i) * 0.06;
        pv.ledMat.emissiveIntensity = 0.9 + Math.sin(nowSec * 4.5 + i) * 0.35;
      }
    }

    // 2. Physical Ballistic Projectiles (Shunt kinetic slugs & Bolt electric arcs)
    const activeShuntIds = new Set<number>();
    const activeBoltIds = new Set<number>();

    for (const p of projectiles) {
      const nearCam =
        !cameraPos ||
        (p.x - cameraPos.x) ** 2 + (p.z - cameraPos.z) ** 2 < 140 * 140;

      if (p.type === 'shunt') {
        activeShuntIds.add(p.id);
        let g = this.shuntMeshes.get(p.id);
        if (!g) {
          g = this.createShuntMesh();
          this.group.add(g);
          this.shuntMeshes.set(p.id, g);
        }
        g.position.set(p.x, p.y, p.z);
        g.rotation.y = p.yaw;
        g.children[0].rotation.z = nowSec * 8;
        g.children[4].scale.set(1, 0.85 + Math.sin(nowSec * 45 + p.id) * 0.25, 1);

        if (nearCam && Math.random() < 0.72 * this.particleDensity) {
          const fx = Math.sin(p.yaw);
          const fz = Math.cos(p.yaw);
          this.spawnSmoke(p.x - fx * 1.4, p.y, p.z - fz * 1.4, 0, 0, 'tire');
        }
        if (nearCam && Math.random() < 0.45 * this.particleDensity) {
          this.spawnBurst(p.x, p.y, p.z, 0xffaa44, 1, 4, 0.16);
        }
      } else {
        // High-voltage jagged electric arc bolt
        activeBoltIds.add(p.id);
        let bv = this.boltVisuals.get(p.id);
        if (!bv) {
          bv = this.createBoltArcVisual();
          this.group.add(bv.group);
          this.boltVisuals.set(p.id, bv);
        }
        bv.group.position.set(p.x, p.y, p.z);
        bv.group.rotation.y = p.yaw;

        // Midpoint jitter every frame for authentic crackling electric discharge
        const arr = bv.posAttr.array as Float32Array;
        const segs = arr.length / 3 - 1;
        for (let s = 0; s <= segs; s++) {
          const t = s / segs;
          const zOff = -2.2 + t * 4.0;
          const amp = s === 0 || s === segs ? 0 : 0.34;
          arr[s * 3 + 0] = (Math.random() - 0.5) * amp;
          arr[s * 3 + 1] = (Math.random() - 0.5) * amp;
          arr[s * 3 + 2] = zOff;
        }
        bv.posAttr.needsUpdate = true;

        if (nearCam && Math.random() < 0.35 * this.particleDensity) {
          this.spawnBurst(p.x, p.y, p.z, 0xaaddff, 1, 6, 0.14);
        }
      }
    }

    for (const [id, mesh] of this.shuntMeshes) {
      if (!activeShuntIds.has(id)) {
        this.group.remove(mesh);
        this.shuntMeshes.delete(id);
      }
    }
    for (const [id, bv] of this.boltVisuals) {
      if (!activeBoltIds.has(id)) {
        this.group.remove(bv.group);
        bv.line.geometry.dispose();
        this.boltVisuals.delete(id);
      }
    }

    // 3. Grounded Spiked HE Mines
    const activeMineIds = new Set<number>();
    for (const m of mines) {
      activeMineIds.add(m.id);
      let mv = this.mineMeshes.get(m.id);
      if (!mv) {
        mv = this.createMineMesh();
        this.group.add(mv.group);
        this.mineMeshes.set(m.id, mv);
      }
      // Flush on tarmac (no floating!)
      mv.group.position.set(m.x, m.y - 0.42, m.z);
      // Pulsing red arming LED
      const blink = Math.sin(nowSec * 12 + m.id) > 0.15 ? 2.6 : 0.25;
      mv.ledMat.emissiveIntensity = blink;
    }
    for (const [id, mv] of this.mineMeshes) {
      if (!activeMineIds.has(id)) {
        this.group.remove(mv.group);
        this.mineMeshes.delete(id);
      }
    }

    // 3b. Shock EMP Leader-Strike Lightning Domes
    const activeShockIds = new Set<number>();
    for (const sd of shockDomes) {
      activeShockIds.add(sd.id);
      let g = this.shockDomeMeshes.get(sd.id);
      if (!g) {
        g = this.createShockDomeMesh(sd.radius);
        this.group.add(g);
        this.shockDomeMeshes.set(sd.id, g);
      }
      g.position.set(sd.x, sd.y, sd.z);
      const armScale = Math.min(1, sd.age / 0.35);
      const fadeOut = sd.age > sd.maxAge - 0.6 ? Math.max(0.05, (sd.maxAge - sd.age) / 0.6) : 1;
      g.scale.setScalar(armScale * fadeOut);
      // Crackling jitter on central lightning arc
      g.children[2].rotation.y = nowSec * 18 + sd.id;
      g.children[2].scale.x = 0.7 + Math.random() * 0.8;
      g.children[2].scale.z = 0.7 + Math.random() * 0.8;
    }
    for (const [id, mesh] of this.shockDomeMeshes) {
      if (!activeShockIds.has(id)) {
        this.group.remove(mesh);
        this.shockDomeMeshes.delete(id);
      }
    }

    // 4. Concussive Dust Shockwaves
    for (let i = this.shockWaves.length - 1; i >= 0; i--) {
      const w = this.shockWaves[i];
      w.age += dt;
      const t = w.age / w.maxAge;
      if (t >= 1) {
        this.group.remove(w.ring);
        (w.ring.material as THREE.Material).dispose();
        w.ring.geometry.dispose();
        this.shockWaves.splice(i, 1);
        continue;
      }
      const radius = 1.2 + (1 - (1 - t) * (1 - t)) * (w.maxRadius - 1.2);
      w.ring.scale.set(radius, radius, 1);
      (w.ring.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.72;
    }

    // 5. Brief HDR Fireballs
    for (let i = this.fireballs.length - 1; i >= 0; i--) {
      const fb = this.fireballs[i];
      fb.age += dt;
      const t = fb.age / fb.maxAge;
      if (t >= 1) {
        this.group.remove(fb.sprite);
        (fb.sprite.material as THREE.Material).dispose();
        this.fireballs.splice(i, 1);
        continue;
      }
      const sc = 1.2 + Math.sin(t * Math.PI * 0.7) * fb.maxScale;
      fb.sprite.scale.set(sc, sc, 1);
      fb.sprite.position.y += dt * 2.4;
      (fb.sprite.material as THREE.SpriteMaterial).opacity = (1 - t) * (1 - t);
    }

    // 6. GPU sparks & shrapnel particles
    let particleDirty = false;
    for (let i = 0; i < this.maxParticles; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      particleDirty = true;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        this.particlePosArr[i * 3 + 1] = -999;
        continue;
      }
      p.vy -= 24 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.05) {
        p.y = 0.05;
        p.vy *= -0.35;
        p.vx *= 0.7;
        p.vz *= 0.7;
      }
      const fade = 1 - p.age / p.life;

      this.particlePosArr[i * 3] = p.x;
      this.particlePosArr[i * 3 + 1] = p.y;
      this.particlePosArr[i * 3 + 2] = p.z;
      this.particleColArr[i * 3] = p.r * fade;
      this.particleColArr[i * 3 + 1] = p.g * fade;
      this.particleColArr[i * 3 + 2] = p.b * fade;
    }
    if (particleDirty) {
      this.particleGeo.attributes.position.needsUpdate = true;
      this.particleGeo.attributes.color.needsUpdate = true;
    }

    // 7. Expanding tire smoke / dust / dark explosion smoke
    for (const s of this.smokePool) {
      if (!s.active) continue;
      s.age += dt;
      const t = s.age / s.life;
      if (t >= 1) {
        s.active = false;
        s.sprite.visible = false;
        continue;
      }
      s.sprite.position.x += s.vx * dt;
      s.sprite.position.y += s.vy * dt;
      s.sprite.position.z += s.vz * dt;
      const sc = s.baseScale * (1 + t * s.growth);
      s.sprite.scale.set(sc, sc, 1);
      (s.sprite.material as THREE.SpriteMaterial).opacity = (1 - t) * (1 - t) * s.maxOpacity;
    }

    // 8. Dark rubber skid mark lifetime cleanup
    let skidsDirty = false;
    for (let i = 0; i < this.maxSkids; i++) {
      const s = this.skids[i];
      if (s.age >= s.maxAge) continue;
      s.age += dt;
      if (s.age >= s.maxAge) {
        const base = i * 18;
        for (let k = 0; k < 18; k++) this.skidPosArr[base + k] = 0;
        skidsDirty = true;
      }
    }
    if (skidsDirty || this.lastRearTirePos.size > 0) {
      this.skidGeo.attributes.position.needsUpdate = true;
    }

    // 9. Tarmac scorch decal slow fade
    for (const sc of this.scorchPool) {
      if (!sc.active) continue;
      sc.age += dt;
      if (sc.age >= sc.maxAge) {
        sc.active = false;
        sc.mesh.visible = false;
        continue;
      }
      const fade = sc.age > sc.maxAge * 0.65 ? 1 - (sc.age - sc.maxAge * 0.65) / (sc.maxAge * 0.35) : 1;
      (sc.mesh.material as THREE.MeshBasicMaterial).opacity = 0.78 * fade;
    }
  }

  public reset(): void {
    for (const m of this.shuntMeshes.values()) this.group.remove(m);
    this.shuntMeshes.clear();
    for (const bv of this.boltVisuals.values()) {
      this.group.remove(bv.group);
      bv.line.geometry.dispose();
    }
    this.boltVisuals.clear();
    for (const mv of this.mineMeshes.values()) this.group.remove(mv.group);
    this.mineMeshes.clear();
    for (const sd of this.shockDomeMeshes.values()) this.group.remove(sd);
    this.shockDomeMeshes.clear();
    for (const w of this.shockWaves) {
      this.group.remove(w.ring);
      (w.ring.material as THREE.Material).dispose();
      w.ring.geometry.dispose();
    }
    this.shockWaves = [];
    for (const fb of this.fireballs) {
      this.group.remove(fb.sprite);
      (fb.sprite.material as THREE.Material).dispose();
    }
    this.fireballs = [];
    this.lastRearTirePos.clear();
    for (const s of this.smokePool) {
      s.active = false;
      s.sprite.visible = false;
    }
    for (const sc of this.scorchPool) {
      sc.active = false;
      sc.mesh.visible = false;
    }
    for (let i = 0; i < this.maxSkids; i++) {
      this.skids[i].age = 99;
      for (let k = 0; k < 18; k++) this.skidPosArr[i * 18 + k] = 0;
    }
    this.skidGeo.attributes.position.needsUpdate = true;
  }
}
