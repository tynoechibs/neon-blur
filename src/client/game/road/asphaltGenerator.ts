import * as THREE from 'three';
import { NeonTrack } from '../../../shared/track.js';
import { configureWetRoad, loadScannedAsphalt } from '../world/wetRoad.js';

export interface RoadBuildResult {
  roadMesh: THREE.Mesh;
  markingsMesh: THREE.Mesh;
  brakingSkidsMesh: THREE.Mesh | null;
  curbMesh: THREE.Mesh;
  deckMesh: THREE.Mesh;
  setWetness: (value: number) => void;
}

/**
 * Generates grounded, photorealistic urban asphalt, weathered alpha-tested road markings,
 * braking-zone tire skids, and extruded concrete curbs.
 */
export function buildRealisticRoadway(
  track: NeonTrack,
  curbMaterial: THREE.MeshStandardMaterial
): RoadBuildResult {
  const samples = track.samples;
  const count = samples.length;
  const hw = track.halfWidth;
  const tileMeters = 18;

  const roadPos: number[] = [];
  const roadNorm: number[] = [];
  const roadUv: number[] = [];
  const roadIdx: number[] = [];
  const roadDistance: number[] = [];

  // Alpha-tested road markings decal ribbon slightly offset above road
  const markPos: number[] = [];
  const markNorm: number[] = [];
  const markUv: number[] = [];
  const markIdx: number[] = [];

  // Raised concrete curbs along both left and right road edges
  const curbPos: number[] = [];
  const curbNorm: number[] = [];
  const curbUv: number[] = [];
  const curbIdx: number[] = [];

  const curbW = 0.85;
  const curbH = 0.16;

  for (let i = 0; i <= count; i++) {
    const sm = samples[i % count];
    const s = i === count ? track.length : sm.s;
    const vCoord = s / tileMeters;
    const curbU = s / 4.0;

    const lx = sm.x - sm.rx * hw;
    const lz = sm.z - sm.rz * hw;
    const rx = sm.x + sm.rx * hw;
    const rz = sm.z + sm.rz * hw;

    roadPos.push(lx, sm.y, lz, rx, sm.y, rz);
    roadNorm.push(0, 1, 0, 0, 1, 0);
    roadUv.push(0, vCoord, 1, vCoord);
    roadDistance.push(s,s);

    markPos.push(lx, sm.y + 0.018, lz, rx, sm.y + 0.018, rz);
    markNorm.push(0, 1, 0, 0, 1, 0);
    markUv.push(0, vCoord, 1, vCoord);

    // Left curb (inner edge at -hw+curbW, outer edge at -hw-0.35) & Right curb
    const lInX = sm.x - sm.rx * (hw - curbW);
    const lInZ = sm.z - sm.rz * (hw - curbW);
    const lOutX = sm.x - sm.rx * (hw + 0.35);
    const lOutZ = sm.z - sm.rz * (hw + 0.35);

    const rInX = sm.x + sm.rx * (hw - curbW);
    const rInZ = sm.z + sm.rz * (hw - curbW);
    const rOutX = sm.x + sm.rx * (hw + 0.35);
    const rOutZ = sm.z + sm.rz * (hw + 0.35);

    // 4 vertices per side per ring (inner-bottom, inner-top, outer-top -> simplified to beveled 2-strip)
    curbPos.push(
      lInX, sm.y + 0.01, lInZ,
      lOutX, sm.y + curbH, lOutZ,
      rInX, sm.y + 0.01, rInZ,
      rOutX, sm.y + curbH, rOutZ
    );
    curbNorm.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
    curbUv.push(curbU, 0, curbU, 1, curbU, 0, curbU, 1);

    if (i < count) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      roadIdx.push(a, b, c, b, d, c);
      markIdx.push(a, b, c, b, d, c);

      const cb = i * 4;
      // Left curb top bevel
      curbIdx.push(cb + 1, cb + 0, cb + 5, cb + 0, cb + 4, cb + 5);
      // Right curb top bevel
      curbIdx.push(cb + 2, cb + 3, cb + 6, cb + 3, cb + 7, cb + 6);
    }
  }

  // 1. Procedural 1024x1024 worn urban asphalt PBR maps (color #262626, roughness 0.82, metalness 0.05)
  const asphaltMaps = createProceduralAsphaltMaps();
  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadPos, 3));
  roadGeo.setAttribute('normal', new THREE.Float32BufferAttribute(roadNorm, 3));
  roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUv, 2));
  roadGeo.setAttribute('roadDistance', new THREE.Float32BufferAttribute(roadDistance, 1));
  roadGeo.setIndex(roadIdx);
  roadGeo.computeVertexNormals();

  const roadMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: asphaltMaps.albedo,
    roughnessMap: asphaltMaps.roughness,
    bumpMap: asphaltMaps.bump,
    bumpScale: 0.045,
    roughness: 0.95,
    metalness: 0,
    envMapIntensity: 0.24,
    side: THREE.DoubleSide,
  });

  const wetness = configureWetRoad(roadMat);
  // Limit this first art pass to Harbor; the other tracks keep a dry surface.
  wetness.value = track.id === 'harbor_expressway' ? 1 : 0;
  loadScannedAsphalt(roadMat, hw*2);

  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;

  // Solid underside concrete bridge deck for elevated overpass sections
  const deckGeo = roadGeo.clone();
  deckGeo.translate(0, -0.65, 0);
  const deckMesh = new THREE.Mesh(
    deckGeo,
    new THREE.MeshStandardMaterial({ color: 0x565450, roughness: 0.92, side: THREE.DoubleSide })
  );
  deckMesh.receiveShadow = true;

  // 2. Alpha-tested distressed road markings decal ribbon
  const markGeo = new THREE.BufferGeometry();
  markGeo.setAttribute('position', new THREE.Float32BufferAttribute(markPos, 3));
  markGeo.setAttribute('normal', new THREE.Float32BufferAttribute(markNorm, 3));
  markGeo.setAttribute('uv', new THREE.Float32BufferAttribute(markUv, 2));
  markGeo.setIndex(markIdx);

  const markMat = new THREE.MeshStandardMaterial({
    map: createDistressedMarkingsTexture(),
    alphaTest: 0.45,
    transparent: false,
    roughness: 0.85,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const markingsMesh = new THREE.Mesh(markGeo, markMat);
  markingsMesh.receiveShadow = true;

  // 3. Weathered concrete curbs
  const curbGeo = new THREE.BufferGeometry();
  curbGeo.setAttribute('position', new THREE.Float32BufferAttribute(curbPos, 3));
  curbGeo.setAttribute('normal', new THREE.Float32BufferAttribute(curbNorm, 3));
  curbGeo.setAttribute('uv', new THREE.Float32BufferAttribute(curbUv, 2));
  curbGeo.setIndex(curbIdx);
  const curbMesh = new THREE.Mesh(curbGeo, curbMaterial);
  curbMesh.receiveShadow = true;
  curbMesh.castShadow = true;

  // 4. Braking-zone dark rubber skid decals at corner entries
  const brakingSkidsMesh = buildBrakingZoneSkids(track);

  return { roadMesh, markingsMesh, brakingSkidsMesh, curbMesh, deckMesh,
    setWetness: (value) => { wetness.value=Math.max(0,Math.min(1,value)); } };
}

function createProceduralAsphaltMaps(): {
  albedo: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
} {
  const size = 1024;
  const aCanvas = document.createElement('canvas');
  aCanvas.width = size;
  aCanvas.height = size;
  const actx = aCanvas.getContext('2d')!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rctx = rCanvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bctx = bCanvas.getContext('2d')!;

  // Grounded matte charcoal asphalt base (#262626)
  actx.fillStyle = '#262626';
  actx.fillRect(0, 0, size, size);

  // Base roughness ~0.82 (#d1d1d1)
  rctx.fillStyle = '#d1d1d1';
  rctx.fillRect(0, 0, size, size);

  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  // Coarse mineral pavement aggregate grain
  for (let i = 0; i < 42000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const g = 28 + Math.floor(Math.random() * 28);
    actx.fillStyle = `rgb(${g},${g},${g + 1})`;
    actx.fillRect(x, y, 2, 2);

    const bv = 82 + Math.floor(Math.random() * 92);
    bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bctx.fillRect(x, y, 2, 2);
  }

  // Subtle lighter polished tire tracks along lanes
  const lanes = [165, 390, 635, 860];
  for (const lx of lanes) {
    const wear = actx.createLinearGradient(lx - 75, 0, lx + 75, 0);
    wear.addColorStop(0, 'rgba(0,0,0,0)');
    wear.addColorStop(0.5, 'rgba(54,54,56,0.22)');
    wear.addColorStop(1, 'rgba(0,0,0,0)');
    actx.fillStyle = wear;
    actx.fillRect(lx - 75, 0, 150, size);
  }

  // Wandering black tar crack-repair seams (smoother roughness ~0.58)
  actx.strokeStyle = 'rgba(14,14,15,0.82)';
  rctx.strokeStyle = '#929292';
  bctx.strokeStyle = '#9e9e9e';
  for (let s = 0; s < 10; s++) {
    let sx = Math.random() * size;
    let sy = Math.random() * size;
    actx.lineWidth = 2.5 + Math.random() * 2;
    rctx.lineWidth = 4;
    bctx.lineWidth = 3;
    actx.beginPath();
    rctx.beginPath();
    bctx.beginPath();
    actx.moveTo(sx, sy);
    rctx.moveTo(sx, sy);
    bctx.moveTo(sx, sy);
    for (let step = 0; step < 8; step++) {
      sx += (Math.random() - 0.5) * 95;
      sy += 18 + Math.random() * 48;
      actx.lineTo(sx, sy);
      rctx.lineTo(sx, sy);
      bctx.lineTo(sx, sy);
    }
    actx.stroke();
    rctx.stroke();
    bctx.stroke();
  }

  // Soft dark engine oil stains near lane centers
  for (let i = 0; i < 16; i++) {
    const ox = lanes[i % lanes.length] + (Math.random() - 0.5) * 35;
    const oy = Math.random() * size;
    const rad = 18 + Math.random() * 34;
    const og = actx.createRadialGradient(ox, oy, 3, ox, oy, rad);
    og.addColorStop(0, 'rgba(12,12,13,0.48)');
    og.addColorStop(1, 'rgba(12,12,13,0)');
    actx.fillStyle = og;
    actx.beginPath();
    actx.ellipse(ox, oy, rad * 0.7, rad * 1.35, 0, 0, Math.PI * 2);
    actx.fill();

    const rg = rctx.createRadialGradient(ox, oy, 3, ox, oy, rad);
    rg.addColorStop(0, 'rgba(115,115,115,0.65)');
    rg.addColorStop(1, 'rgba(209,209,209,0)');
    rctx.fillStyle = rg;
    rctx.beginPath();
    rctx.ellipse(ox, oy, rad * 0.7, rad * 1.35, 0, 0, Math.PI * 2);
    rctx.fill();
  }

  const wrap = (c: HTMLCanvasElement, isColor: boolean) => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };

  return {
    albedo: wrap(aCanvas, true),
    roughness: wrap(rCanvas, false),
    bump: wrap(bCanvas, false),
  };
}

function createDistressedMarkingsTexture(): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  // Distressed solid weathered white road borders (#E0E0E0)
  ctx.fillStyle = '#E0E0E0';
  ctx.fillRect(24, 0, 6, size);
  ctx.fillRect(size - 30, 0, 6, size);

  // Double faded yellow center divider (#D4AF37)
  ctx.fillStyle = '#D4AF37';
  for (let y = 14; y < size; y += 64) {
    ctx.fillRect(251, y, 4, 34);
    ctx.fillRect(258, y, 4, 34);
  }

  // Weathered white dashed lane dividers (#E0E0E0)
  ctx.fillStyle = '#E0E0E0';
  for (const lx of [140, 372]) {
    for (let y = 20; y < size; y += 64) {
      ctx.fillRect(lx - 2, y, 4, 28);
    }
  }

  // Punch realistic worn/chipped asphalt grit holes into painted lines (alpha-tested distress)
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 3200; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    ctx.fillStyle = 'rgba(0,0,0,0.85)';
    ctx.fillRect(x, y, 1 + Math.random() * 2.5, 1 + Math.random() * 2.5);
  }
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildBrakingZoneSkids(track: NeonTrack): THREE.Mesh | null {
  const samples = track.samples;
  const count = samples.length;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  let vBase = 0;

  for (let i = 0; i < count; i++) {
    const ahead = samples[(i + 6) % count];
    if (Math.abs(ahead.curvature) < 0.0048) continue;

    const a = samples[i];
    const b = samples[(i + 1) % count];
    // Rubber streaks along the outside-to-apex braking line
    const side = ahead.curvature > 0 ? 1 : -1;
    for (const latOff of [side * 5.2, side * 7.0]) {
      const ax = a.x + a.rx * latOff;
      const az = a.z + a.rz * latOff;
      const bx = b.x + b.rx * latOff;
      const bz = b.z + b.rz * latOff;
      const w = 0.28;

      pos.push(
        ax - a.rx * w, a.y + 0.022, az - a.rz * w,
        ax + a.rx * w, a.y + 0.022, az + a.rz * w,
        bx - b.rx * w, b.y + 0.022, bz - b.rz * w,
        bx + b.rx * w, b.y + 0.022, bz + b.rz * w
      );
      uv.push(0, 0, 1, 0, 0, 1, 1, 1);
      idx.push(vBase, vBase + 2, vBase + 1, vBase + 1, vBase + 2, vBase + 3);
      vBase += 4;
    }
  }

  if (idx.length === 0) return null;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);

  const mat = new THREE.MeshStandardMaterial({
    color: 0x111112,
    roughness: 0.94,
    metalness: 0.0,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}
