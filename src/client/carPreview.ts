import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CarVisual } from './game/carMesh.js';
import type { RacerState } from '../shared/types.js';

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5)); renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.getElementById('view')!.appendChild(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x0b1017); scene.fog = new THREE.Fog(0x0b1017, 16, 45);
const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.05, 150);
const controls = new OrbitControls(camera, renderer.domElement); controls.enableDamping = true;
controls.enablePan = false; controls.minDistance = 1.2; controls.maxDistance = 13; controls.maxPolarAngle = Math.PI * 0.49;
// A deterministic studio environment gives paint and glass readable reflection bands offline.
const studio = new THREE.Scene(); studio.background = new THREE.Color(0x18202b);
for (const [x, y, z, sx, sy, sz, tint] of [
  [-5, 4, 0, 0.1, 3, 9, 0xe2f3ff], [5, 3, -2, 0.1, 2, 7, 0xa0d4ef], [0, 7, 0, 5, 0.1, 9, 0xffffff],
  [0, 2, -6, 5, 1, 0.1, 0xf3d2b2],
]) {
  const light = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(3) }));
  light.position.set(x, y, z); studio.add(light);
}
const pmrem = new THREE.PMREMGenerator(renderer), environment = pmrem.fromScene(studio, 0.04);
scene.environment = environment.texture; pmrem.dispose();
studio.traverse(obj => { if (obj instanceof THREE.Mesh) { obj.geometry.dispose(); (obj.material as THREE.Material).dispose(); } });
const ambient = new THREE.HemisphereLight(0xb6d9f5, 0x30241a, 1.1); scene.add(ambient);
const key = new THREE.DirectionalLight(0xffefdc, 3.2); key.position.set(-4, 7, 6); key.castShadow = true;
key.shadow.mapSize.set(2048, 2048); key.shadow.camera.left = key.shadow.camera.bottom = -7;
key.shadow.camera.right = key.shadow.camera.top = 7; key.shadow.normalBias = 0.025; scene.add(key);
const rim = new THREE.DirectionalLight(0x7db7db, 2); rim.position.set(4, 2, -5); scene.add(rim);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(100, 100), new THREE.MeshStandardMaterial({ color: 0x232a31, roughness: 0.49, metalness: 0.18 }));
floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; floor.position.y = -0.008; scene.add(floor);
const car = new CarVisual('apex_gt', 'silver_gt', 'HERO 01', true); scene.add(car.root); car.setPaint('#315b78'); car.setGrime(0);
const state: RacerState = {
  id: 'hero', name: 'HERO 01', carId: 'apex_gt', skinId: 'silver_gt', modId: 'overcharge', isBot: false,
  x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, yawRate: 0, driftAngle: 0, steerAngle: 0,
  speed: 0, gear: 1, rpm: 0.14, bodyPitch: 0, bodyRoll: 0, airborne: false, drafting: 0, wrongWay: false,
  drifting: false, driftCharge: 0, braking: false, boostTimer: 0, boostType: 'none', shieldTimer: 0,
  invulnTimer: 0, wreckTimer: 0, hitFlash: 0, repairFlash: 0, hp: 100, maxHp: 100, slots: [null, null, null], activeSlot: 0,
  lap: 1, nextCheckpoint: 0, trackS: 0, totalProgress: 0, rank: 1, finished: false, finishTimeMs: 0,
  currentLapStartMs: 0, bestLapMs: 0, lastLapMs: 0, wrecksDealt: 0, wrecksTaken: 0, fansEarned: 0, lastProcessedSeq: 0,
};
let corner = false, braking = false, dusk = false, aero = true, view = 'front';
const views: Record<string, [number, number, number, number, number, number]> = {
  front: [5.2, 2.25, 6.2, 0, 0.6, 0], rear: [-5.3, 2.0, -6.2, 0, 0.65, 0],
  wheel: [2.9, 0.85, 2.9, 0.8, 0.39, 1.3], chase: [0, 1.75, -6.7, 0, 0.8, 1],
};
function setView(name: string): void {
  view = name; const v = views[name]; camera.position.set(v[0], v[1], v[2]); controls.target.set(v[3], v[4], v[5]); controls.update();
}
setView('front');
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-view]')) button.onclick = () => {
  setView(button.dataset.view!); document.querySelectorAll('[data-view]').forEach(other => other.setAttribute('aria-pressed', String(other === button)));
};
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-paint]')) button.onclick = () => {
  car.setPaint(button.dataset.paint!); document.querySelectorAll('[data-paint]').forEach(other => other.setAttribute('aria-pressed', String(other === button)));
};
function toggle(id: string, action: () => boolean, on: string, off: string): void {
  const button = document.getElementById(id)!; button.onclick = () => { const active = action(); button.setAttribute('aria-pressed', String(active)); button.textContent = active ? on : off; };
}
toggle('brake', () => braking = !braking, 'Brakes on', 'Brakes off');
toggle('corner', () => corner = !corner, 'Cornering on', 'Cornering off');
toggle('aero', () => { car.setAeroEnabled(aero = !aero); return aero; }, 'Track aero on', 'Track aero off');
toggle('orbit', () => controls.autoRotate = !controls.autoRotate, 'Stop turntable', 'Turntable');
toggle('lighting', () => { dusk = !dusk; key.intensity = dusk ? 0.7 : 3.2; rim.intensity = dusk ? 2.6 : 2; ambient.intensity = dusk ? 0.55 : 1.1; return dusk; }, 'Blue-hour light', 'Studio light');
(document.getElementById('livery') as HTMLSelectElement).onchange = event => car.setLivery((event.target as HTMLSelectElement).value as 'clean' | 'stripe' | 'carbon');
const speed = document.getElementById('speed') as HTMLInputElement, grime = document.getElementById('grime') as HTMLInputElement;
grime.oninput = () => car.setGrime(Number(grime.value) / 100);
let previous = performance.now(), frames = 0, sampleTime = previous;
function frame(now: number): void {
  const dt = Math.min(0.05, (now - previous) / 1000); previous = now;
  state.speed = Number(speed.value) / 3.6; state.braking = braking;
  state.steerAngle = corner ? Math.sin(now / 1600) * 0.9 : 0;
  state.bodyRoll = corner ? state.steerAngle * Math.min(0.1, state.speed / 400) : 0;
  state.bodyPitch = braking && state.speed > 0 ? 0.075 : 0;
  document.getElementById('speed-value')!.textContent = `${speed.value} KM/H`;
  car.updateFromState(state, 0, 0, 0, 0, 0, dt, now / 1000);
  if (view === 'chase') { camera.fov += ((42 + Math.min(13, state.speed * 0.17)) - camera.fov) * (1 - Math.exp(-dt * 5)); camera.updateProjectionMatrix(); }
  else if (camera.fov !== 38) { camera.fov = 38; camera.updateProjectionMatrix(); }
  controls.update();
  try { renderer.render(scene, camera); } catch (error) { document.getElementById('error')!.textContent = 'Rendering failed — inspect the browser console.'; console.error(error); return; }
  frames++;
  if (now - sampleTime > 1000) {
    const info = car.getModelInfo(); document.getElementById('status')!.textContent = info.status === 'ready'
      ? `3D model ready · ${info.wheels} wheel rigs · ${info.triangles.toLocaleString()} visible triangles`
      : info.status === 'fallback' ? 'Model unavailable — showing procedural fallback' : 'Loading the bundled 3D model…';
    document.getElementById('fps')!.textContent = `${Math.round(frames * 1000 / (now - sampleTime))} FPS`; frames = 0; sampleTime = now;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
window.addEventListener('pagehide', () => { car.dispose(); controls.dispose(); environment.dispose(); renderer.dispose(); }, { once: true });
