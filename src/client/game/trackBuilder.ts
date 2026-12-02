import * as THREE from 'three';
import { NeonTrack } from '../../shared/track.js';
import { LightingMood, RacerState } from '../../shared/types.js';
import { buildUrbanBuildings } from './city/buildingGenerator.js';
import { buildStreetProps, StreetPropsHandle } from './city/streetProps.js';
import { UrbanMaterialLibrary } from './materials.js';
import { buildRealisticRoadway } from './road/asphaltGenerator.js';
import { RoadSlice } from './world/roadSlice.js';
import { LivedCity } from './city/livedCity.js';

interface DestructibleCone {
  mesh: THREE.Mesh;
  homeX: number;
  homeY: number;
  homeZ: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  rz: number;
  vrx: number;
  vrz: number;
  hit: boolean;
  resetTimer: number;
}

export class TrackBuilder {
  public readonly group = new THREE.Group();
  private mats = new UrbanMaterialLibrary();
  private highDetailGroup = new THREE.Group();
  private startLights: THREE.MeshStandardMaterial[] = [];
  private skyMat!: THREE.ShaderMaterial;
  private cones: DestructibleCone[] = [];
  private streetProps: StreetPropsHandle;
  private elapsedTime = 0;
  private roadSlice: RoadSlice | null = null;
  private roadWetness!: (value: number) => void;
  private cityWindows!: (dusk: boolean) => void;
  private livedCity: LivedCity | null = null;
  private cityMotion = true;
  private cityTime = 0;

  constructor(track: NeonTrack) {
    this.buildDaylightSkyAndGround();

    // 1. Photorealistic worn asphalt, markings, braking skids & weathered concrete curbs
    const road = buildRealisticRoadway(track, this.mats.curbWeathered);
    this.roadWetness=road.setWetness;
    this.group.add(road.roadMesh, road.markingsMesh, road.curbMesh, road.deckMesh);
    if (road.brakingSkidsMesh) this.group.add(road.brakingSkidsMesh);

    // 2. Starting grid markings, steel highway gantries & start lights
    this.buildGantriesAndStartGrid(track);

    // 3. Concrete highway underpass (replaces synthwave neon tunnel)
    this.buildConcreteUnderpass(track);

    // 4. Concrete overpass support piers
    this.buildOverpassPillars(track);

    // 5. Instanced street furniture (barriers, steel guardrails, lamps, signals, drains, signs, trees)
    this.streetProps = buildStreetProps(track, this.mats);
    this.group.add(this.streetProps.coreGroup);
    this.highDetailGroup.add(this.streetProps.detailGroup);

    // 6. Modular urban buildings (glass curtain, brutalist precast, industrial brick + rooftop clutter)
    const city = buildUrbanBuildings(track, this.mats);
    this.cityWindows = city.setDusk;
    this.group.add(city.coreGroup);
    this.highDetailGroup.add(city.detailGroup);
    if (track.id === 'harbor_expressway') {
      this.livedCity = new LivedCity(track);
      this.group.add(this.livedCity.coreGroup);
      this.highDetailGroup.add(this.livedCity.detailGroup);
    }

    // 7. Client-side destructible apex traffic cones (scatter physically on impact!)
    this.buildDestructibleCones(track);

    this.group.add(this.highDetailGroup);
    if(track.id==='harbor_expressway') {
      this.roadSlice=new RoadSlice(track);
      this.group.add(this.roadSlice.group);
    }
  }

  public setLightingMood(mood: LightingMood): void {
    this.cityWindows(mood === 'overcast_dusk');
    this.livedCity?.setDusk(mood === 'overcast_dusk');
    this.roadSlice?.setMood(mood==='overcast_dusk');
    if (!this.skyMat) return;
    if (mood === 'overcast_dusk') {
      this.skyMat.uniforms.uZenith.value.setHex(0x111d30);
      this.skyMat.uniforms.uHorizon.value.setHex(0x35485e);
      this.skyMat.uniforms.uSunGlow.value.setHex(0x9b705f);
    } else if (mood === 'clear_noon') {
      this.skyMat.uniforms.uZenith.value.setHex(0x2f68b2);
      this.skyMat.uniforms.uHorizon.value.setHex(0xb8cbe0);
      this.skyMat.uniforms.uSunGlow.value.setHex(0xffffff);
    } else {
      this.skyMat.uniforms.uZenith.value.setHex(0x527aa6);
      this.skyMat.uniforms.uHorizon.value.setHex(0xa8b6c1);
      this.skyMat.uniforms.uSunGlow.value.setHex(0xf6dec0);
    }
  }

  public updateCones(racers: RacerState[], dt: number): void {
    for (const c of this.cones) {
      if (!c.hit) {
        for (const r of racers) {
          if (r.wreckTimer > 0) continue;
          const dx = c.x - r.x;
          const dz = c.z - r.z;
          if (dx * dx + dz * dz < 6.8) {
            c.hit = true;
            c.resetTimer = 8.0;
            c.vx = r.vx * 1.15 + (Math.random() - 0.5) * 14;
            c.vy = 8.5 + Math.random() * 6.0;
            c.vz = r.vz * 1.15 + (Math.random() - 0.5) * 14;
            c.vrx = (Math.random() - 0.5) * 16;
            c.vrz = (Math.random() - 0.5) * 16;
            break;
          }
        }
      } else {
        c.resetTimer -= dt;
        if (c.resetTimer <= 0) {
          c.hit = false;
          c.x = c.homeX;
          c.y = c.homeY;
          c.z = c.homeZ;
          c.rx = 0;
          c.rz = 0;
          c.mesh.position.set(c.x, c.y, c.z);
          c.mesh.rotation.set(0, 0, 0);
          continue;
        }
        c.vy -= 26 * dt;
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.z += c.vz * dt;
        c.rx += c.vrx * dt;
        c.rz += c.vrz * dt;
        if (c.y < c.homeY) {
          c.y = c.homeY;
          c.vy = Math.abs(c.vy) * 0.35;
          c.vx *= 0.72;
          c.vz *= 0.72;
          c.vrx *= 0.7;
          c.vrz *= 0.7;
        }
        c.mesh.position.set(c.x, c.y, c.z);
        c.mesh.rotation.set(c.rx, 0, c.rz);
      }
    }
  }

  private buildDestructibleCones(track: NeonTrack): void {
    const coneGeo = new THREE.ConeGeometry(0.28, 0.85, 8);
    const coneMat = new THREE.MeshStandardMaterial({
      color: 0xe85a1c,
      roughness: 0.45,
      metalness: 0.05,
    });
    const edgeLat = track.halfWidth - 1.5;

    for (let s = 40; s < track.length - 40; s += 44) {
      const f = track.sampleAtS(s);
      if (Math.abs(f.curvature) < 0.0038) continue;
      // Place 2 cones hugging the inside apex curb of corners
      const side = -Math.sign(f.curvature);
      for (const offset of [0, 7]) {
        const sf = track.sampleAtS(s + offset);
        const cx = sf.x + sf.rx * side * edgeLat;
        const cy = sf.y + 0.42;
        const cz = sf.z + sf.rz * side * edgeLat;
        const mesh = new THREE.Mesh(coneGeo, coneMat);
        mesh.position.set(cx, cy, cz);
        this.group.add(mesh);
        this.cones.push({
          mesh,
          homeX: cx,
          homeY: cy,
          homeZ: cz,
          x: cx,
          y: cy,
          z: cz,
          vx: 0,
          vy: 0,
          vz: 0,
          rx: 0,
          rz: 0,
          vrx: 0,
          vrz: 0,
          hit: false,
          resetTimer: 0,
        });
      }
    }
  }

  public setQuality(quality: 'high' | 'low'): void {
    this.roadSlice?.setQuality(quality==='high');
    this.highDetailGroup.visible = quality === 'high';
  }

  public update(dt: number, countdown: number, racing: boolean, _camPos?: THREE.Vector3): void {
    this.roadSlice?.update(_camPos);
    this.elapsedTime += dt;
    if (this.cityMotion) this.cityTime += dt;
    this.streetProps.update(this.cityTime);
    this.livedCity?.update(dt);

    // Functional motorsport gantry start lights (red -> green)
    for (let i = 0; i < this.startLights.length; i++) {
      const mat = this.startLights[i];
      if (racing) {
        mat.emissive.setHex(0x18aa3c);
        mat.emissiveIntensity = 1.6;
      } else if (countdown > 0) {
        const lit = 3 - countdown >= i;
        mat.emissive.setHex(0xcc1100);
        mat.emissiveIntensity = lit ? 2.2 : 0.05;
      } else {
        mat.emissive.setHex(0x444444);
        mat.emissiveIntensity = 0.0;
      }
    }
  }

  public setRoadWetness(value: number): void {
    this.roadWetness(value);
    this.roadSlice?.setWetness(value);
  }

  public setRoadReflections(enabled: boolean): void { this.roadSlice?.setQuality(enabled); }

  public setCityMotion(enabled: boolean): void {
    this.cityMotion = enabled;
    this.streetProps.setMotion(enabled);
    this.livedCity?.setMotion(enabled);
  }

  public pulseCheckpoint(_index: number): void {
    // Grounded urban gantries have no glowing neon pulse
  }

  private buildDaylightSkyAndGround(): void {
    // Golden-hour / daylight urban atmospheric sky dome matching FogExp2(#A8B6C1, 0.0035)
    this.skyMat = new THREE.ShaderMaterial({
      uniforms: {
        uZenith: { value: new THREE.Color(0x527aa6) },
        uHorizon: { value: new THREE.Color(0xa8b6c1) },
        uSunGlow: { value: new THREE.Color(0xf6dec0) },
        uSunDir: { value: new THREE.Vector3(0.58, 0.46, 0.67).normalize() },
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uZenith;
        uniform vec3 uHorizon;
        uniform vec3 uSunGlow;
        uniform vec3 uSunDir;
        varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          float h = clamp(d.y, 0.0, 1.0);
          vec3 col = mix(uHorizon, uZenith, smoothstep(0.0, 0.55, h));
          float sunDot = max(dot(d, normalize(uSunDir)), 0.0);
          col = mix(col, uSunGlow, pow(sunDot, 10.0) * 0.42);
          col += uSunGlow * pow(sunDot, 180.0) * 1.4;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(850, 24, 16), this.skyMat);
    skyDome.position.set(170, 0, 0);
    this.group.add(skyDome);

    // Grounded daylight urban sidewalk/concrete base plane
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400), this.mats.sidewalk);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(170, -2.2, 0);
    ground.receiveShadow = true;
    this.group.add(ground);
  }

  private buildGantriesAndStartGrid(track: NeonTrack): void {
    const span = track.halfWidth * 2 + 2.6;

    // Muted weathered checkered start/finish tarmac paint
    const startCp = track.checkpoints[0];
    const checkerCanvas = document.createElement('canvas');
    checkerCanvas.width = 256;
    checkerCanvas.height = 64;
    const cctx = checkerCanvas.getContext('2d')!;
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 16; x++) {
        cctx.fillStyle = (x + y) % 2 === 0 ? '#d8d8d4' : '#242424';
        cctx.fillRect(x * 16, y * 16, 16, 16);
      }
    }
    const checkerTex = new THREE.CanvasTexture(checkerCanvas);
    checkerTex.colorSpace = THREE.SRGBColorSpace;
    const finishLine = new THREE.Mesh(
      new THREE.PlaneGeometry(track.halfWidth * 1.9, 3.2),
      new THREE.MeshStandardMaterial({
        map: checkerTex,
        roughness: 0.88,
        metalness: 0.02,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      })
    );
    finishLine.position.set(startCp.x, startCp.y + 0.028, startCp.z);
    finishLine.rotation.order = 'YXZ';
    finishLine.rotation.y = startCp.yaw;
    finishLine.rotation.x = -Math.PI / 2;
    finishLine.receiveShadow = true;
    this.group.add(finishLine);

    // Painted starting grid boxes
    const gridMat = new THREE.MeshStandardMaterial({
      color: 0xd8d8d2,
      roughness: 0.88,
      metalness: 0.0,
    });
    for (const slot of track.gridSlots) {
      const box = new THREE.Group();
      box.position.set(slot.x, slot.y + 0.025, slot.z);
      box.rotation.y = slot.yaw;

      const frontLine = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 0.22), gridMat);
      frontLine.rotation.x = -Math.PI / 2;
      frontLine.position.set(0, 0, 2.7);
      frontLine.receiveShadow = true;
      box.add(frontLine);

      for (const sx of [-1.4, 1.4]) {
        const sideLine = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 2.2), gridMat);
        sideLine.rotation.x = -Math.PI / 2;
        sideLine.position.set(sx, 0, 1.7);
        sideLine.receiveShadow = true;
        box.add(sideLine);
      }
      this.group.add(box);
    }

    // Steel overhead highway gantries at key checkpoints (Start + 3 highway sign bridges)
    const pillarGeo = new THREE.BoxGeometry(1.1, 11.2, 1.2);
    const routeNames = [
      { title: 'HARBOR EXPWY', sub: 'EXIT 04 · DOWNTOWN', bg: '#165238' },
      { title: 'SKYLINE OVERPASS', sub: 'I-95 NORTH · EXPRESS', bg: '#183f66' },
      { title: 'MIDTOWN LOOP', sub: 'CAUTION · S-CURVE', bg: '#165238' },
      { title: 'DOWNTOWN TUNNEL', sub: 'FINISH STRAIGHT 500M', bg: '#183f66' },
    ];

    for (const cp of track.checkpoints) {
      const isStart = cp.index === 0;
      if (!isStart && cp.index % 2 === 0) continue;

      const archGroup = new THREE.Group();
      archGroup.position.set(cp.x, cp.y, cp.z);
      archGroup.rotation.y = cp.yaw;

      const archH = isStart ? 10.6 : 9.2;

      for (const sx of [-span * 0.5, span * 0.5]) {
        const pillar = new THREE.Mesh(pillarGeo, this.mats.galvanizedPole);
        pillar.position.set(sx, archH * 0.5, 0);
        pillar.scale.y = archH / 11.2;
        pillar.castShadow = true;
        pillar.receiveShadow = true;
        archGroup.add(pillar);
      }

      const beam = new THREE.Mesh(
        new THREE.BoxGeometry(span + 1.4, isStart ? 1.5 : 0.85, isStart ? 1.8 : 1.0),
        this.mats.galvanizedPole
      );
      beam.position.set(0, archH, 0);
      beam.castShadow = true;
      archGroup.add(beam);

      if (isStart) {
        // Dark housing + 3 functional motorsport start lamps
        const housing = new THREE.Mesh(new THREE.BoxGeometry(12.5, 1.6, 0.5), this.mats.darkSteel);
        housing.position.set(0, archH, -1.0);
        archGroup.add(housing);

        for (let l = 0; l < 3; l++) {
          const lMat = new THREE.MeshStandardMaterial({
            color: 0x220808,
            emissive: 0xcc1100,
            emissiveIntensity: 0,
            roughness: 0.25,
          });
          this.startLights.push(lMat);
          const orb = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.16, 14), lMat);
          orb.rotation.x = Math.PI / 2;
          orb.position.set((l - 1) * 3.4, archH, -1.28);
          archGroup.add(orb);
        }
      } else {
        const info = routeNames[Math.floor(cp.index / 2) % routeNames.length];
        const signTex = this.createHighwaySignTexture(info.title, info.sub, info.bg);
        const signBoard = new THREE.Mesh(
          new THREE.BoxGeometry(11.6, 2.9, 0.16),
          [
            this.mats.darkSteel,
            this.mats.darkSteel,
            this.mats.darkSteel,
            this.mats.darkSteel,
            this.mats.darkSteel,
            new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.45, metalness: 0.08 }),
          ]
        );
        signBoard.position.set(0, archH + 1.4, -0.65);
        signBoard.castShadow = true;
        archGroup.add(signBoard);
      }

      this.group.add(archGroup);
    }
  }

  private createHighwaySignTexture(title: string, sub: string, bg: string): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = '#d8dcd8';
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, 496, 112);

    ctx.fillStyle = '#efefef';
    ctx.font = 'bold 40px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, 256, 62);

    ctx.fillStyle = '#e5c85c';
    ctx.font = 'bold 21px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(sub, 256, 98);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private buildConcreteUnderpass(track: NeonTrack): void {
    const startS = track.tunnelStartS;
    const endS = track.tunnelEndS;
    const ribCount = 12;
    const span = track.halfWidth * 2 + 2.0;

    for (let i = 0; i <= ribCount; i++) {
      const s = startS + (i / ribCount) * (endS - startS);
      const f = track.sampleAtS(s);
      const portal = new THREE.Group();
      portal.position.set(f.x, f.y, f.z);
      portal.rotation.y = f.yaw;

      const beam = new THREE.Mesh(new THREE.BoxGeometry(span, 1.2, 2.2), this.mats.concrete);
      beam.position.y = 7.4;
      beam.castShadow = true;
      beam.receiveShadow = true;
      portal.add(beam);

      for (const sx of [-span * 0.5 + 0.6, span * 0.5 - 0.6]) {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(1.2, 7.6, 2.2), this.mats.concrete);
        wall.position.set(sx, 3.8, 0);
        wall.castShadow = true;
        wall.receiveShadow = true;
        portal.add(wall);
      }

      this.group.add(portal);
    }
  }

  private buildOverpassPillars(track: NeonTrack): void {
    const pillarGeo = new THREE.BoxGeometry(3.2, 1, 3.2);
    const matrices: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();

    for (let s = 0; s < track.length; s += 36) {
      const f = track.sampleAtS(s);
      if (f.y < 2.0) continue;
      const h = f.y + 2.8;
      for (const side of [-1, 1]) {
        dummy.position.set(f.x + f.rx * side * 9.8, f.y - h * 0.5 - 0.5, f.z + f.rz * side * 9.8);
        dummy.rotation.set(0, f.yaw, 0);
        dummy.scale.set(1, h, 1);
        dummy.updateMatrix();
        matrices.push(dummy.matrix.clone());
      }
    }

    if (matrices.length > 0) {
      const inst = new THREE.InstancedMesh(pillarGeo, this.mats.concrete, matrices.length);
      matrices.forEach((m, i) => inst.setMatrixAt(i, m));
      inst.instanceMatrix.needsUpdate = true;
      inst.castShadow = true;
      inst.receiveShadow = true;
      this.group.add(inst);
    }
  }
}
