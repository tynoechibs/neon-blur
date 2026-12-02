import * as THREE from 'three';
import { CarSkinSpec, getCarSkin } from '../../shared/skins.js';
import { CarId, RacerState, SkinId } from '../../shared/types.js';
import { disposeModelGeometry, loadCustomCarModel } from './modelLoader.js';
import { createNitroFlameMaterial, createShieldRefractionMaterial } from './shaders.js';

let cachedShadowTex: THREE.CanvasTexture | null = null;
let cachedFlakeTex: THREE.CanvasTexture | null = null;
let cachedRotorTex: THREE.CanvasTexture | null = null;
let cachedConeTex: THREE.CanvasTexture | null = null;

function getContactShadowTexture(): THREE.CanvasTexture {
  if (cachedShadowTex) return cachedShadowTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 14, 64, 64, 62);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.92)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.58)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.save();
  ctx.scale(1, 2);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  ctx.restore();
  cachedShadowTex = new THREE.CanvasTexture(c);
  return cachedShadowTex;
}

function getMicroFlakeRoughnessMap(): THREE.CanvasTexture {
  if (cachedFlakeTex) return cachedFlakeTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#383838';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 6500; i++) {
    const v = 35 + Math.floor(Math.random() * 52);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 1, 1);
  }
  cachedFlakeTex = new THREE.CanvasTexture(c);
  cachedFlakeTex.wrapS = THREE.RepeatWrapping;
  cachedFlakeTex.wrapT = THREE.RepeatWrapping;
  cachedFlakeTex.repeat.set(4, 4);
  return cachedFlakeTex;
}

function getSlottedRotorTexture(): THREE.CanvasTexture {
  if (cachedRotorTex) return cachedRotorTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#6a6e75';
  ctx.fillRect(0, 0, 128, 128);
  // Radial brushed steel grooves & drilled/slotted brake channels
  ctx.strokeStyle = '#34383e';
  ctx.lineWidth = 3;
  for (let a = 0; a < 12; a++) {
    const ang = (a / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(64 + Math.cos(ang) * 26, 64 + Math.sin(ang) * 26);
    ctx.lineTo(64 + Math.cos(ang + 0.18) * 58, 64 + Math.sin(ang + 0.18) * 58);
    ctx.stroke();
  }
  cachedRotorTex = new THREE.CanvasTexture(c);
  cachedRotorTex.colorSpace = THREE.SRGBColorSpace;
  return cachedRotorTex;
}

function getHeadlightConeTexture(): THREE.CanvasTexture {
  if (cachedConeTex) return cachedConeTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 256, 0, 0);
  grad.addColorStop(0, 'rgba(255, 250, 236, 0.28)');
  grad.addColorStop(0.45, 'rgba(255, 248, 230, 0.08)');
  grad.addColorStop(1, 'rgba(255, 245, 225, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(46, 256);
  ctx.lineTo(82, 256);
  ctx.lineTo(126, 0);
  ctx.lineTo(2, 0);
  ctx.closePath();
  ctx.fill();
  cachedConeTex = new THREE.CanvasTexture(c);
  return cachedConeTex;
}

function buildProfileGeometry(
  points: Array<[number, number]>,
  width: number,
  bevelSize = 0.08,
  bevelThickness = 0.08
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i][0], points[i][1]);
  }
  shape.closePath();

  const innerWidth = Math.max(0.1, width - bevelThickness * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerWidth,
    bevelEnabled: true,
    bevelSegments: 3,
    steps: 1,
    bevelSize,
    bevelThickness,
  });
  geo.translate(0, 0, -innerWidth * 0.5);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/** Modeled tire with realistic sidewall bulge and shoulder chamfer */
function createModeledTireGeometry(): THREE.LatheGeometry {
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(0.27, -0.17),
    new THREE.Vector2(0.36, -0.185),
    new THREE.Vector2(0.405, -0.155),
    new THREE.Vector2(0.415, -0.11),
    new THREE.Vector2(0.415, 0.11),
    new THREE.Vector2(0.405, 0.155),
    new THREE.Vector2(0.36, 0.185),
    new THREE.Vector2(0.27, 0.17),
  ];
  const geo = new THREE.LatheGeometry(profile, 22);
  geo.rotateZ(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

export class CarVisual {
  public readonly root = new THREE.Group();
  public readonly chassisGroup = new THREE.Group();
  public readonly carId: CarId;
  public readonly skinId: SkinId;

  private isLocalPlayer: boolean;
  private frontWheelPivots: THREE.Group[] = [];
  private wheelMeshes: THREE.Object3D[] = [];
  private rotorMats: THREE.MeshStandardMaterial[] = [];
  private brakeLightMat: THREE.MeshStandardMaterial;
  private brakePointLight: THREE.PointLight | null = null;
  private headSpotLights: THREE.SpotLight[] = [];
  private headlightCones: THREE.Mesh[] = [];
  private flameMeshes: THREE.Mesh[] = [];
  private flameShaderMat: THREE.ShaderMaterial;
  private shieldMesh: THREE.Mesh;
  private shieldShaderMat: THREE.ShaderMaterial;
  private bodyMat: THREE.MeshPhysicalMaterial;
  private skin: CarSkinSpec;

  // Damage deformation buffers for main body mesh
  private mainBodyGeo: THREE.BufferGeometry | null = null;
  private restPositions: Float32Array | null = null;

  private labelSprite: THREE.Sprite | null = null;
  private labelCanvas: HTMLCanvasElement | null = null;
  private labelCtx: CanvasRenderingContext2D | null = null;
  private labelTex: THREE.CanvasTexture | null = null;
  private lastLabelHp = -1;
  private racerName: string;

  private wheelSpin = 0;
  private backfireTimer = 0;
  private disposed = false;
  private proceduralBody: THREE.Object3D[] = [];
  private proceduralHeadlights: THREE.Object3D[] = [];
  private proceduralBrakeBar: THREE.Object3D | null = null;
  private proceduralWheelRoots: THREE.Object3D[] = [];
  private customHasWheels = false;
  private customWheels: {
    wheel: THREE.Object3D;
    pivot: THREE.Group;
    front: boolean;
    radius: number;
    steerAxis: 'y' | 'z';
    spinDir: number;
  }[] = [];

  constructor(carId: CarId, skinId: SkinId, racerName: string, isLocalPlayer: boolean) {
    this.carId = carId;
    this.skinId = skinId;
    this.racerName = racerName;
    this.isLocalPlayer = isLocalPlayer;

    this.skin = getCarSkin(skinId, carId);

    // Production automotive clearcoat metallic paint
    this.bodyMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(this.skin.bodyColor),
      metalness: 0.88,
      roughness: 0.22,
      roughnessMap: getMicroFlakeRoughnessMap(),
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.3,
    });

    // Molded red taillight lens with subtle emissive glow (#CC1100) that triples on braking
    this.brakeLightMat = new THREE.MeshStandardMaterial({
      color: 0x6b0b08,
      emissive: new THREE.Color(0xcc1100),
      emissiveIntensity: 0.85,
      roughness: 0.18,
      metalness: 0.1,
    });

    this.flameShaderMat = createNitroFlameMaterial();

    this.root.add(this.chassisGroup);

    this.buildSculptedChassis(carId);
    this.proceduralBody = [...this.chassisGroup.children];
    this.buildRealisticWheels();
    this.buildFunctionalLightsAndContactShadow();
    this.buildExhaustFlames();
    this.tryAttachCustomGlb(carId);

    // Active-refraction Fresnel shimmer shield (replaces opaque glowing dome & wireframe)
    this.shieldShaderMat = createShieldRefractionMaterial();
    this.shieldMesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(3.15, 3),
      this.shieldShaderMat
    );
    this.shieldMesh.position.y = 1.02;
    this.shieldMesh.visible = false;
    this.root.add(this.shieldMesh);

    if (!isLocalPlayer) {
      this.buildLabelSprite();
    }
  }

  public triggerBackfire(): void {
    this.backfireTimer = 0.11;
  }

  /** Pushes body mesh vertices inward around a world-space impact point (Shunt/heavy collision) */
  public applyImpactDeformation(worldHitX: number, worldHitZ: number, strength = 0.07): void {
    if (!this.mainBodyGeo || !this.restPositions) return;
    const localHit = this.chassisGroup.worldToLocal(
      new THREE.Vector3(worldHitX, this.root.position.y + 0.65, worldHitZ)
    );
    const pos = this.mainBodyGeo.attributes.position as THREE.BufferAttribute;
    const radius = 0.95;
    const rSq = radius * radius;

    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const dx = vx - localHit.x;
      const dy = vy - localHit.y;
      const dz = vz - localHit.z;
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq < rSq) {
        const falloff = 1 - Math.sqrt(dSq) / radius;
        const dent = falloff * falloff * strength;
        // Push inward toward chassis center (0, 0.55, 0)
        const toCx = -vx;
        const toCz = -vz;
        const len = Math.hypot(toCx, toCz) || 1;
        pos.setXYZ(i, vx + (toCx / len) * dent, vy, vz + (toCz / len) * dent);
      }
    }
    pos.needsUpdate = true;
    this.mainBodyGeo.computeVertexNormals();
  }

  public resetDeformation(): void {
    if (!this.mainBodyGeo || !this.restPositions) return;
    const pos = this.mainBodyGeo.attributes.position as THREE.BufferAttribute;
    (pos.array as Float32Array).set(this.restPositions);
    pos.needsUpdate = true;
    this.mainBodyGeo.computeVertexNormals();
  }

  private buildSculptedChassis(carId: CarId): void {
    const carbonMat = new THREE.MeshStandardMaterial({
      color: 0x16181c,
      metalness: 0.42,
      roughness: 0.44,
    });
    const chromeMat = new THREE.MeshStandardMaterial({
      color: 0xd8dce0,
      metalness: 0.96,
      roughness: 0.1,
      envMapIntensity: 1.4,
    });

    // Automotive tinted reflective glass (glossy clearcoat, no expensive extra transmission render pass)
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x1a2228,
      roughness: 0.05,
      metalness: 0.22,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      transparent: true,
      opacity: this.isLocalPlayer ? 0.68 : 0.78,
      envMapIntensity: 1.45,
    });

    let lowerProfile: Array<[number, number]>;
    let cabinProfile: Array<[number, number]>;
    let bodyWidth = 2.04;
    let cabinWidth = 1.46;

    if (carId === 'apex_gt') {
      bodyWidth = 2.08;
      cabinWidth = 1.44;
      lowerProfile = [
        [-2.32, 0.30], [-2.28, 0.88], [-1.55, 0.94], [-0.95, 0.88],
        [0.90, 0.82], [1.75, 0.68], [2.36, 0.46], [2.38, 0.28], [1.95, 0.24], [-2.05, 0.24],
      ];
      cabinProfile = [
        [-1.32, 0.88], [-0.55, 1.24], [0.22, 1.25], [1.12, 0.82],
      ];
    } else if (carId === 'vulcan_v8') {
      bodyWidth = 2.16;
      cabinWidth = 1.58;
      lowerProfile = [
        [-2.38, 0.32], [-2.34, 0.96], [-1.35, 0.98], [0.40, 0.94],
        [1.92, 0.86], [2.38, 0.64], [2.36, 0.30], [1.95, 0.26], [-2.08, 0.26],
      ];
      cabinProfile = [
        [-1.65, 0.95], [-0.82, 1.35], [0.12, 1.35], [0.85, 0.92],
      ];
    } else if (carId === 'phantom_rx') {
      bodyWidth = 2.04;
      cabinWidth = 1.48;
      lowerProfile = [
        [-2.22, 0.28], [-2.18, 0.84], [-1.45, 0.88], [0.60, 0.84],
        [1.75, 0.72], [2.26, 0.50], [2.28, 0.27], [1.85, 0.23], [-1.95, 0.23],
      ];
      cabinProfile = [
        [-1.55, 0.84], [-0.62, 1.24], [0.20, 1.24], [0.98, 0.82],
      ];
    } else {
      bodyWidth = 2.12;
      cabinWidth = 1.32;
      lowerProfile = [
        [-2.48, 0.28], [-2.42, 0.82], [-1.45, 0.86], [0.75, 0.78],
        [1.82, 0.64], [2.48, 0.40], [2.46, 0.24], [1.95, 0.22], [-2.15, 0.22],
      ];
      cabinProfile = [
        [-1.15, 0.84], [-0.35, 1.18], [0.42, 1.19], [1.28, 0.76],
      ];
    }

    const bodyGeo = buildProfileGeometry(lowerProfile, bodyWidth, 0.09, 0.11);
    this.mainBodyGeo = bodyGeo;
    this.restPositions = new Float32Array((bodyGeo.attributes.position.array as Float32Array).length);
    this.restPositions.set(bodyGeo.attributes.position.array as Float32Array);

    const bodyMesh = new THREE.Mesh(bodyGeo, this.bodyMat);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    this.chassisGroup.add(bodyMesh);

    const cabinGeo = buildProfileGeometry(cabinProfile, cabinWidth, 0.06, 0.08);
    const cabinMesh = new THREE.Mesh(cabinGeo, glassMat);
    cabinMesh.castShadow = true;
    this.chassisGroup.add(cabinMesh);

    // Dark interior cabin core so transmissive glass shows realistic dark cockpit depth
    const cockpit = new THREE.Mesh(
      new THREE.BoxGeometry(cabinWidth * 0.72, 0.36, 1.35),
      new THREE.MeshStandardMaterial({ color: 0x121316, roughness: 0.92 })
    );
    cockpit.position.set(0, 0.95, -0.15);
    this.chassisGroup.add(cockpit);

    const roofY = carId === 'vulcan_v8' ? 1.38 : carId === 'hyperion_x' ? 1.22 : 1.27;
    const roofCap = new THREE.Mesh(new THREE.BoxGeometry(cabinWidth * 0.76, 0.05, 0.92), this.bodyMat);
    roofCap.position.set(0, roofY, -0.22);
    roofCap.castShadow = true;
    this.chassisGroup.add(roofCap);

    // Optional carbon hood or subtle factory racing stripe (no neon colors)
    if (this.skin.carbonHood) {
      const hoodPanel = new THREE.Mesh(new THREE.BoxGeometry(bodyWidth * 0.64, 0.03, 1.32), carbonMat);
      hoodPanel.position.set(0, carId === 'vulcan_v8' ? 0.96 : 0.80, 1.36);
      hoodPanel.rotation.x = carId === 'vulcan_v8' ? 0.06 : 0.14;
      this.chassisGroup.add(hoodPanel);
    }

    if (this.skin.liveryStyle === 'subtle_stripe') {
      const stripeMat = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(this.skin.stripeColor),
        metalness: 0.5,
        roughness: 0.25,
        clearcoat: 1.0,
      });
      for (const sx of [-0.2, 0.2]) {
        const rs = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.02, 0.9), stripeMat);
        rs.position.set(sx, roofY + 0.03, -0.22);
        this.chassisGroup.add(rs);

        const hs = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.02, 1.15), stripeMat);
        hs.position.set(sx, carId === 'vulcan_v8' ? 0.98 : 0.82, 1.44);
        hs.rotation.x = carId === 'vulcan_v8' ? 0.06 : 0.14;
        this.chassisGroup.add(hs);
      }
    }

    // Widebody fender flares
    const flareGeo = new THREE.BoxGeometry(0.24, 0.42, 1.16);
    for (const fx of [-bodyWidth * 0.49, bodyWidth * 0.49]) {
      for (const fz of [1.44, -1.42]) {
        const flare = new THREE.Mesh(flareGeo, this.bodyMat);
        flare.position.set(fx, 0.58, fz);
        flare.castShadow = true;
        this.chassisGroup.add(flare);
      }
    }

    // Front aero splitter, intake grille, side skirts & wing mirrors
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(bodyWidth + 0.06, 0.06, 0.46), carbonMat);
    splitter.position.set(0, 0.23, 2.22);
    this.chassisGroup.add(splitter);

    const grille = new THREE.Mesh(new THREE.BoxGeometry(bodyWidth * 0.64, 0.22, 0.08), carbonMat);
    grille.position.set(0, 0.39, 2.34);
    this.chassisGroup.add(grille);

    for (const side of [-1, 1]) {
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 2.2), carbonMat);
      skirt.position.set(side * (bodyWidth * 0.51), 0.24, 0);
      this.chassisGroup.add(skirt);

      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.1, 0.18), this.bodyMat);
      mirror.position.set(side * (cabinWidth * 0.56 + 0.12), 0.98, 0.52);
      this.chassisGroup.add(mirror);
    }

    // Rear diffuser + metallic quad exhaust tips
    const diffuser = new THREE.Mesh(new THREE.BoxGeometry(bodyWidth * 0.86, 0.24, 0.26), carbonMat);
    diffuser.position.set(0, 0.33, -2.32);
    this.chassisGroup.add(diffuser);

    for (const ex of [-0.56, -0.38, 0.38, 0.56]) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.24, 10), chromeMat);
      pipe.rotation.x = Math.PI / 2;
      pipe.position.set(ex, 0.34, -2.42);
      this.chassisGroup.add(pipe);
    }

    // Chassis-specific aero spoilers (muted carbon / paint, zero neon strips)
    if (carId === 'apex_gt' || carId === 'phantom_rx') {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(2.06, 0.06, 0.36), carbonMat);
      wing.position.set(0, carId === 'phantom_rx' ? 1.3 : 1.24, -2.08);
      wing.rotation.x = 0.08;
      wing.castShadow = true;
      this.chassisGroup.add(wing);
      for (const sx of [-0.72, 0.72]) {
        const strut = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.42, 0.2), carbonMat);
        strut.position.set(sx, 1.04, -2.06);
        this.chassisGroup.add(strut);
      }
    } else if (carId === 'vulcan_v8') {
      const blower = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.22, 1.1), carbonMat);
      blower.position.set(0, 1.02, 1.12);
      this.chassisGroup.add(blower);
      const ducktail = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.18, 0.26), carbonMat);
      ducktail.position.set(0, 1.04, -2.32);
      ducktail.rotation.x = -0.35;
      this.chassisGroup.add(ducktail);
    } else {
      const sharkFin = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.34, 1.3), carbonMat);
      sharkFin.position.set(0, 1.04, -1.55);
      this.chassisGroup.add(sharkFin);
    }
  }

  private buildRealisticWheels(): void {
    // Dark matte rubber (roughness 0.92, metalness 0.02, color #171717) with modeled sidewall depth
    const tireMat = new THREE.MeshStandardMaterial({
      color: 0x171717,
      roughness: 0.92,
      metalness: 0.02,
    });
    // Machined multi-spoke alloy (metalness 0.95, roughness 0.15)
    const alloyMat = new THREE.MeshStandardMaterial({
      color: 0xcfd4da,
      metalness: 0.95,
      roughness: 0.15,
      envMapIntensity: 1.4,
    });
    const caliperMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(this.skin.caliperColor),
      metalness: 0.4,
      roughness: 0.35,
    });

    const tireGeo = createModeledTireGeometry();
    const rimBarrelGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.32, 16);
    rimBarrelGeo.rotateZ(Math.PI / 2);

    const spokeGeo = new THREE.BoxGeometry(0.34, 0.036, 0.52);
    const rotorGeo = new THREE.CylinderGeometry(0.225, 0.225, 0.08, 16);
    rotorGeo.rotateZ(Math.PI / 2);
    const rotorTex = getSlottedRotorTexture();

    const wheelCoords: Array<{ x: number; y: number; z: number; front: boolean }> = [
      { x: 1.04, y: 0.41, z: 1.44, front: true },
      { x: -1.04, y: 0.41, z: 1.44, front: true },
      { x: 1.07, y: 0.42, z: -1.42, front: false },
      { x: -1.07, y: 0.42, z: -1.42, front: false },
    ];

    for (const wc of wheelCoords) {
      const wheelSpinGroup = new THREE.Group();
      const tireMesh = new THREE.Mesh(tireGeo, tireMat);
      tireMesh.castShadow = true;
      wheelSpinGroup.add(tireMesh);
      wheelSpinGroup.add(new THREE.Mesh(rimBarrelGeo, alloyMat));

      // 10-spoke machined alloy wheel (5 crossed pairs)
      for (let sp = 0; sp < 5; sp++) {
        const spoke = new THREE.Mesh(spokeGeo, alloyMat);
        spoke.rotation.x = (sp / 5) * Math.PI;
        wheelSpinGroup.add(spoke);
      }

      // Slotted steel brake rotor
      const rotorMat = new THREE.MeshStandardMaterial({
        map: rotorTex,
        metalness: 0.85,
        roughness: 0.35,
        emissive: new THREE.Color(0xff4400),
        emissiveIntensity: 0.0,
      });
      this.rotorMats.push(rotorMat);
      const rotor = new THREE.Mesh(rotorGeo, rotorMat);

      // Painted brake caliper
      const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.12), caliperMat);
      caliper.position.set(0, 0.1, -0.14);

      if (wc.front) {
        const pivot = new THREE.Group();
        pivot.position.set(wc.x, wc.y, wc.z);
        pivot.add(wheelSpinGroup, rotor, caliper);
        this.root.add(pivot);
        this.proceduralWheelRoots.push(pivot);
        this.frontWheelPivots.push(pivot);
      } else {
        const rearHub = new THREE.Group();
        rearHub.position.set(wc.x, wc.y, wc.z);
        rearHub.add(wheelSpinGroup, rotor, caliper);
        this.root.add(rearHub);
        this.proceduralWheelRoots.push(rearHub);
      }
      this.wheelMeshes.push(wheelSpinGroup);
    }
  }

  private buildFunctionalLightsAndContactShadow(): void {
    // Clear poly-carbonate headlight lenses over chrome parabolic reflectors
    const reflectorMat = new THREE.MeshStandardMaterial({
      color: 0xe6e8ec,
      metalness: 0.98,
      roughness: 0.06,
      emissive: new THREE.Color(0xfff6e0),
      emissiveIntensity: 0.85,
    });
    const lensMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.05,
      metalness: 0.0,
      transparent: true,
      opacity: 0.42,
      clearcoat: 1.0,
    });
    const coneMat = new THREE.MeshBasicMaterial({
      map: getHeadlightConeTexture(),
      transparent: true,
      opacity: 0.32,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    for (const sx of [-0.68, 0.68]) {
      const reflector = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.09, 0.08), reflectorMat);
      reflector.position.set(sx, 0.6, 2.25);
      this.chassisGroup.add(reflector);
      this.proceduralHeadlights.push(reflector);

      const lens = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.12, 0.05), lensMat);
      lens.position.set(sx, 0.6, 2.31);
      this.chassisGroup.add(lens);
      this.proceduralHeadlights.push(lens);

      const cone = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 13), coneMat);
      cone.rotation.x = -Math.PI / 2;
      cone.position.set(sx * 1.1, 0.08, 8.8);
      this.root.add(cone);
      this.headlightCones.push(cone);
    }

    // Molded red taillight lenses (-Z rear)
    const brakeBar = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.12, 0.1), this.brakeLightMat);
    brakeBar.position.set(0, 0.74, -2.35);
    this.chassisGroup.add(brakeBar);
    this.proceduralBrakeBar = brakeBar;

    // Ambient Occlusion contact grounding shadow decal at y = 0.02 above road
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(2.85, 5.45),
      new THREE.MeshBasicMaterial({
        map: getContactShadowTexture(),
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
      })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(0, 0.02, 0);
    this.root.add(shadow);
  }

  private buildExhaustFlames(): void {
    const flameGeo = new THREE.ConeGeometry(0.17, 1.85, 10, 1, true);
    flameGeo.rotateX(-Math.PI / 2);

    for (const sx of [-0.47, 0.47]) {
      const flame = new THREE.Mesh(flameGeo, this.flameShaderMat);
      flame.position.set(sx, 0.35, -3.22);
      flame.visible = false;
      this.chassisGroup.add(flame);
      this.flameMeshes.push(flame);
    }
  }

  private buildLabelSprite(): void {
    this.labelCanvas = document.createElement('canvas');
    this.labelCanvas.width = 256;
    this.labelCanvas.height = 64;
    this.labelCtx = this.labelCanvas.getContext('2d');
    this.labelTex = new THREE.CanvasTexture(this.labelCanvas);
    this.labelTex.colorSpace = THREE.SRGBColorSpace;

    const mat = new THREE.SpriteMaterial({
      map: this.labelTex,
      transparent: true,
      depthTest: false,
    });
    this.labelSprite = new THREE.Sprite(mat);
    this.labelSprite.position.set(0, 2.35, 0);
    this.labelSprite.scale.set(4.0, 1.0, 1);
    this.root.add(this.labelSprite);
    this.redrawLabel(100);
  }

  private redrawLabel(hp: number): void {
    if (!this.labelCtx || !this.labelTex) return;
    const rounded = Math.round(hp);
    if (rounded === this.lastLabelHp) return;
    this.lastLabelHp = rounded;

    const ctx = this.labelCtx;
    ctx.clearRect(0, 0, 256, 64);

    ctx.fillStyle = 'rgba(20, 22, 26, 0.78)';
    ctx.fillRect(18, 6, 220, 46);
    ctx.strokeStyle = 'rgba(210, 214, 220, 0.45)';
    ctx.lineWidth = 2;
    ctx.strokeRect(18, 6, 220, 46);

    ctx.font = 'bold 19px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f0f2f4';
    ctx.fillText(this.racerName, 128, 28);

    const barW = 188;
    const frac = Math.max(0, Math.min(1, rounded / 100));
    ctx.fillStyle = '#2c2f36';
    ctx.fillRect(34, 36, barW, 8);
    ctx.fillStyle = frac > 0.5 ? '#52b86a' : frac > 0.25 ? '#d89b24' : '#cc2622';
    ctx.fillRect(34, 36, barW * frac, 8);

    this.labelTex.needsUpdate = true;
  }

  public setQuality(quality: 'high' | 'low'): void {
    for (const cone of this.headlightCones) {
      cone.visible = quality === 'high';
    }
    for (const spot of this.headSpotLights) {
      spot.visible = quality === 'high';
    }
  }

  private tryAttachCustomGlb(carId: CarId): void {
    void loadCustomCarModel(carId).then((model) => {
      if (!model) return;
      const { group: glbGroup, spec } = model;
      if (this.disposed) {
        disposeModelGeometry(glbGroup);
        return;
      }

      let matchedNativeBrake = false;
      const paintMatSet = new Set(spec.paintMaterials ?? []);
      const brakeMatSet = new Set(spec.brakeMaterials ?? []);

      glbGroup.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.castShadow = true;
          mesh.receiveShadow = true;

          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          const matMatchesPaint = mats.some((m) => paintMatSet.has(m.name));
          const matMatchesBrake = mats.some((m) => brakeMatSet.has(m.name));

          if (spec.paintMeshes?.includes(mesh.name) || matMatchesPaint) {
            for (const mat of mats) mat.dispose();
            mesh.material = this.bodyMat;
          } else if (spec.brakeMeshes?.includes(mesh.name) || matMatchesBrake) {
            for (const mat of mats) mat.dispose();
            mesh.material = this.brakeLightMat;
            matchedNativeBrake = true;
          } else {
            // Strip expensive KHR_materials_transmission render passes on imported glass to keep 60 FPS!
            for (const mat of mats) {
              const phys = mat as THREE.MeshPhysicalMaterial;
              if (typeof phys.transmission === 'number' && phys.transmission > 0) {
                phys.transmission = 0;
                phys.transparent = true;
                phys.opacity = Math.min(phys.opacity ?? 1, 0.58);
                phys.roughness = Math.min(phys.roughness ?? 0.1, 0.08);
                phys.needsUpdate = true;
              }
            }
          }
        }
      });

      // Keep functional cones, exhaust & shield; hide procedural body/headlights (and brake bar if native taillights bound)
      for (const child of this.proceduralBody) child.visible = false;
      for (const hl of this.proceduralHeadlights) hl.visible = false;
      if (this.proceduralBrakeBar && matchedNativeBrake) {
        this.proceduralBrakeBar.visible = false;
      }

      this.customHasWheels = spec.includesWheels ?? false;
      for (const root of this.proceduralWheelRoots) root.visible = !this.customHasWheels;

      const spinDir = Math.cos(THREE.MathUtils.degToRad(spec.yawDegrees ?? 0)) >= 0 ? 1 : -1;
      for (const definition of spec.wheels ?? []) {
        const wheel = glbGroup.getObjectByName(definition.name);
        if (!wheel?.parent) continue;
        const parent = wheel.parent;
        if (definition.resetRotation) {
          wheel.rotation.set(0, 0, 0);
        }
        const pivot = new THREE.Group();
        pivot.position.copy(wheel.position);
        wheel.position.set(0, 0, 0);
        parent.add(pivot);
        pivot.add(wheel);
        this.customWheels.push({
          wheel,
          pivot,
          front: definition.front,
          radius: definition.radius ?? 0.34,
          steerAxis: definition.steerAxis ?? 'y',
          spinDir,
        });
      }
      this.chassisGroup.add(glbGroup);
    });
  }

  public updateFromState(
    state: RacerState,
    renderX: number,
    renderY: number,
    renderZ: number,
    renderYaw: number,
    roadPitch: number,
    dt: number,
    nowSec: number
  ): void {
    this.root.position.set(renderX, renderY, renderZ);
    this.root.rotation.order = 'YXZ';
    this.root.rotation.y = renderYaw;
    this.root.rotation.x += (-roadPitch - this.root.rotation.x) * Math.min(1, dt * 12);

    const wrecked = state.wreckTimer > 0;
    this.chassisGroup.visible = !wrecked;
    for (const w of this.wheelMeshes) w.visible = !wrecked;
    for (const root of this.proceduralWheelRoots) root.visible = !wrecked && !this.customHasWheels;
    if (this.labelSprite) this.labelSprite.visible = !wrecked;

    if (!wrecked && state.invulnTimer > 0) {
      const blink = Math.floor(nowSec * 14) % 2 === 0;
      this.chassisGroup.visible = blink;
    }

    this.chassisGroup.rotation.order = 'YXZ';
    this.chassisGroup.rotation.y = state.driftAngle;
    this.chassisGroup.rotation.x = state.bodyPitch;
    this.chassisGroup.rotation.z = -state.bodyRoll;

    const wheelSteer = state.steerAngle * 0.44;
    for (const p of this.frontWheelPivots) {
      p.rotation.y = wheelSteer;
    }
    this.wheelSpin += (state.speed / 0.41) * dt;
    for (const w of this.wheelMeshes) {
      w.rotation.x = this.wheelSpin;
    }
    for (const { wheel, pivot, front, radius, steerAxis, spinDir } of this.customWheels) {
      if (steerAxis === 'z') {
        pivot.rotation.z = front ? wheelSteer : 0;
      } else {
        pivot.rotation.y = front ? wheelSteer : 0;
      }
      wheel.rotateX((spinDir * state.speed * dt) / Math.max(0.1, radius));
    }

    // Functional brake lights: subtle #CC1100 idle glow -> triples on braking + dynamic PointLight
    const brakingHard = state.braking || state.drifting;
    this.brakeLightMat.emissiveIntensity = brakingHard ? 2.85 : 0.85;
    if (this.brakePointLight) {
      this.brakePointLight.intensity = !wrecked && brakingHard ? 5.5 : 0.0;
    }

    const hotBrakes = state.braking && Math.abs(state.speed) > 18;
    for (const rm of this.rotorMats) {
      rm.emissiveIntensity = hotBrakes ? 1.1 : 0.0;
    }

    // Supersonic blue-orange Nitro / exhaust backfire flame jets
    if (this.backfireTimer > 0) {
      this.backfireTimer = Math.max(0, this.backfireTimer - dt);
    }
    const boosting = !wrecked && (state.boostTimer > 0 || this.backfireTimer > 0);
    this.flameShaderMat.uniforms.uTime.value = nowSec;
    for (const f of this.flameMeshes) {
      f.visible = boosting;
      if (boosting) {
        const pulse = 0.86 + Math.sin(nowSec * 55) * 0.18;
        const isNitro = state.boostType === 'nitro' && state.boostTimer > 0;
        const isBackfire = state.boostTimer <= 0 && this.backfireTimer > 0;
        const scaleZ = isNitro ? 1.35 * pulse : isBackfire ? 0.52 * pulse : 0.8 * pulse;
        f.scale.set(pulse * 0.9, pulse * 0.9, scaleZ);
        this.flameShaderMat.uniforms.uIntensity.value = isNitro ? 1.25 : 0.85;
      }
    }

    // Active-refraction Fresnel shimmer shield
    const shielded = !wrecked && state.shieldTimer > 0;
    this.shieldMesh.visible = shielded;
    if (shielded) {
      this.shieldShaderMat.uniforms.uTime.value = nowSec;
      this.shieldShaderMat.uniforms.uOpacity.value =
        state.shieldTimer < 1.2 ? (Math.sin(nowSec * 22) > 0 ? 0.72 : 0.2) : 0.62;
    }

    if (this.labelSprite && !wrecked) {
      this.redrawLabel(state.hp);
    }
  }

  public dispose(): void {
    this.disposed = true;
    disposeModelGeometry(this.root);
    this.labelTex?.dispose();
  }
}
