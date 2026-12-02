import * as THREE from 'three';

/**
 * Shared PBR material library for grounded urban street racing.
 * Single cached instances minimize WebGL program swaps and memory footprint.
 */
export class UrbanMaterialLibrary {
  public readonly concrete: THREE.MeshStandardMaterial;
  public readonly brutalistConcrete: THREE.MeshStandardMaterial;
  public readonly redBrick: THREE.MeshStandardMaterial;
  public readonly curtainGlass: THREE.MeshPhysicalMaterial;
  public readonly curtainGlassOpaque: THREE.MeshStandardMaterial;
  public readonly mullionAluminium: THREE.MeshStandardMaterial;
  public readonly steelGuardrail: THREE.MeshStandardMaterial;
  public readonly galvanizedPole: THREE.MeshStandardMaterial;
  public readonly curbWeathered: THREE.MeshStandardMaterial;
  public readonly sidewalk: THREE.MeshStandardMaterial;
  public readonly darkSteel: THREE.MeshStandardMaterial;
  public readonly treeTrunk: THREE.MeshStandardMaterial;
  public readonly treeFoliage: THREE.MeshStandardMaterial;

  constructor() {
    const concreteTex = this.createConcreteTexture('#7d7974', 0.14);
    const brutalistTex = this.createBrutalistTexture();
    const brickMaps = this.createBrickTextures();
    const curbTex = this.createWeatheredCurbTexture();
    const sidewalkTex = this.createSidewalkTexture();

    this.concrete = new THREE.MeshStandardMaterial({
      map: concreteTex,
      roughness: 0.88,
      metalness: 0.04,
    });

    this.brutalistConcrete = new THREE.MeshStandardMaterial({
      map: brutalistTex,
      color: 0x8a8580,
      roughness: 0.9,
      metalness: 0.03,
    });

    this.redBrick = new THREE.MeshStandardMaterial({
      map: brickMaps.map,
      bumpMap: brickMaps.bumpMap,
      bumpScale: 0.06,
      roughness: 0.86,
      metalness: 0.04,
    });

    this.curtainGlass = new THREE.MeshPhysicalMaterial({
      color: 0x3b5064,
      metalness: 0.8,
      roughness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.35,
    });

    this.curtainGlassOpaque = new THREE.MeshStandardMaterial({
      color: 0x526a82,
      metalness: 0.72,
      roughness: 0.18,
      envMapIntensity: 1.3,
    });

    this.mullionAluminium = new THREE.MeshStandardMaterial({
      color: 0x454a50,
      metalness: 0.82,
      roughness: 0.36,
    });

    this.steelGuardrail = new THREE.MeshStandardMaterial({
      color: 0x9aa0a6,
      metalness: 0.85,
      roughness: 0.35,
    });

    this.galvanizedPole = new THREE.MeshStandardMaterial({
      color: 0x767c82,
      metalness: 0.78,
      roughness: 0.42,
    });

    this.curbWeathered = new THREE.MeshStandardMaterial({
      map: curbTex,
      roughness: 0.86,
      metalness: 0.04,
    });

    this.sidewalk = new THREE.MeshStandardMaterial({
      map: sidewalkTex,
      roughness: 0.9,
      metalness: 0.02,
    });

    this.darkSteel = new THREE.MeshStandardMaterial({
      color: 0x2c3035,
      metalness: 0.72,
      roughness: 0.48,
    });

    this.treeTrunk = new THREE.MeshStandardMaterial({
      color: 0x4a3b2f,
      roughness: 0.94,
      metalness: 0.0,
    });

    this.treeFoliage = new THREE.MeshStandardMaterial({
      color: 0x3b4f34,
      roughness: 0.88,
      metalness: 0.0,
    });
  }

  private createConcreteTexture(baseHex: string, noiseStrength: number): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 256, 256);

    for (let i = 0; i < 6000; i++) {
      const v = Math.floor(110 + (Math.random() - 0.5) * 255 * noiseStrength);
      ctx.fillStyle = `rgb(${v},${v - 2},${v - 5})`;
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
    }

    // Formwork panel joints
    ctx.fillStyle = 'rgba(30,28,26,0.35)';
    for (let x = 0; x < 256; x += 64) ctx.fillRect(x, 0, 2, 256);
    for (let y = 0; y < 256; y += 128) ctx.fillRect(0, y, 256, 2);

    // Subtle bottom splash grime
    const grime = ctx.createLinearGradient(0, 190, 0, 256);
    grime.addColorStop(0, 'rgba(25,22,20,0)');
    grime.addColorStop(1, 'rgba(25,22,20,0.48)');
    ctx.fillStyle = grime;
    ctx.fillRect(0, 190, 256, 66);

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createBrutalistTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#9b9690';
    ctx.fillRect(0, 0, 512, 512);

    // Aggregate concrete grit
    for (let i = 0; i < 9000; i++) {
      const v = 132 + Math.floor((Math.random() - 0.5) * 34);
      ctx.fillStyle = `rgb(${v},${v - 2},${v - 5})`;
      ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
    }

    // Precast floor ribs & recessed dark non-glowing office windows
    const rows = 8;
    const cols = 6;
    const rh = 512 / rows;
    const cw = 512 / cols;

    for (let r = 0; r < rows; r++) {
      const y = r * rh;
      // Floor slab ledge
      ctx.fillStyle = '#7c7770';
      ctx.fillRect(0, y, 512, 8);
      for (let col = 0; col < cols; col++) {
        const x = col * cw;
        // Recessed window bay shadow
        ctx.fillStyle = '#3c4045';
        ctx.fillRect(x + 10, y + 14, cw - 20, rh - 24);
        // Dark reflective glass interior
        ctx.fillStyle = '#252e38';
        ctx.fillRect(x + 14, y + 18, cw - 28, rh - 30);
        // Subtle rain-streak weathering under window sill
        const stain = ctx.createLinearGradient(0, y + rh - 10, 0, y + rh + 12);
        stain.addColorStop(0, 'rgba(42,38,34,0.34)');
        stain.addColorStop(1, 'rgba(42,38,34,0)');
        ctx.fillStyle = stain;
        ctx.fillRect(x + 10, y + rh - 10, cw - 20, 16);
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createBrickTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d')!;

    const bc = document.createElement('canvas');
    bc.width = 512;
    bc.height = 512;
    const bctx = bc.getContext('2d')!;

    // Mortar base
    ctx.fillStyle = '#736c66';
    ctx.fillRect(0, 0, 512, 512);
    bctx.fillStyle = '#404040';
    bctx.fillRect(0, 0, 512, 512);

    const bh = 12;
    const bw = 28;
    for (let y = 0; y < 512; y += bh) {
      const offset = ((y / bh) % 2) * (bw * 0.5);
      for (let x = -bw; x < 512 + bw; x += bw) {
        const r = 98 + Math.floor(Math.random() * 34);
        const g = 42 + Math.floor(Math.random() * 16);
        const b = 34 + Math.floor(Math.random() * 14);
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.fillRect(x + offset + 1, y + 1, bw - 2, bh - 2);

        bctx.fillStyle = '#c8c8c8';
        bctx.fillRect(x + offset + 1, y + 1, bw - 2, bh - 2);
      }
    }

    // Industrial steel-lintel windows
    const rows = 6;
    const cols = 4;
    const rh = 512 / rows;
    const cw = 512 / cols;
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        const wx = col * cw + 22;
        const wy = r * rh + 18;
        const ww = cw - 44;
        const wh = rh - 30;
        // Steel lintel header
        ctx.fillStyle = '#383b40';
        ctx.fillRect(wx - 4, wy - 6, ww + 8, 7);
        // Dark industrial multi-pane window
        ctx.fillStyle = '#1e262e';
        ctx.fillRect(wx, wy, ww, wh);
        ctx.strokeStyle = '#3b4046';
        ctx.lineWidth = 3;
        ctx.strokeRect(wx, wy, ww, wh);
        ctx.beginPath();
        ctx.moveTo(wx + ww * 0.5, wy);
        ctx.lineTo(wx + ww * 0.5, wy + wh);
        ctx.moveTo(wx, wy + wh * 0.5);
        ctx.lineTo(wx + ww, wy + wh * 0.5);
        ctx.stroke();

        bctx.fillStyle = '#202020';
        bctx.fillRect(wx, wy, ww, wh);
      }
    }

    const map = new THREE.CanvasTexture(c);
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.colorSpace = THREE.SRGBColorSpace;

    const bumpMap = new THREE.CanvasTexture(bc);
    bumpMap.wrapS = THREE.RepeatWrapping;
    bumpMap.wrapT = THREE.RepeatWrapping;

    return { map, bumpMap };
  }

  private createWeatheredCurbTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const ctx = c.getContext('2d')!;

    // Concrete base
    ctx.fillStyle = '#8b8780';
    ctx.fillRect(0, 0, 256, 128);

    // Red-and-white painted motorsport curb blocks with chipped weathering
    for (let x = 0; x < 256; x += 64) {
      const isRed = (x / 64) % 2 === 0;
      ctx.fillStyle = isRed ? '#9e2626' : '#d2d0ca';
      ctx.fillRect(x, 0, 64, 128);
    }

    // Chipped paint & tire scuffs revealing raw grey concrete underneath
    for (let i = 0; i < 1600; i++) {
      const px = Math.random() * 256;
      const py = Math.random() * 128;
      ctx.fillStyle = Math.random() < 0.65 ? 'rgba(130,126,120,0.65)' : 'rgba(28,28,28,0.45)';
      ctx.fillRect(px, py, 2 + Math.random() * 4, 2 + Math.random() * 3);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createSidewalkTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#6c6a66';
    ctx.fillRect(0, 0, 256, 256);

    for (let i = 0; i < 4000; i++) {
      const v = 96 + Math.floor((Math.random() - 0.5) * 28);
      ctx.fillStyle = `rgb(${v},${v - 1},${v - 3})`;
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
    }

    ctx.strokeStyle = 'rgba(35,34,32,0.45)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 256; i += 64) {
      ctx.beginPath();
      ctx.moveTo(i, 0); ctx.lineTo(i, 256);
      ctx.moveTo(0, i); ctx.lineTo(256, i);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(60, 60);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }
}
