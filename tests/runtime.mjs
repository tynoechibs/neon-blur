import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { InputBuffer } from '../src/server/inputBuffer.js';
import { SnapshotClock } from '../src/client/net/snapshotClock.js';
import { normalizeCarModel } from '../src/client/game/modelNormalization.js';
import { stepCarPhysics, resolveCarCollision } from '../src/shared/physics.js';
import { RaceEngine } from '../src/server/raceEngine.js';
import { getTrack } from '../src/shared/track.js';
import { CarVisual } from '../src/client/game/carMesh.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { buildRealisticRoadway } from '../src/client/game/road/asphaltGenerator.js';
import { createJerseyBarrier, createWBeam } from '../src/client/game/world/barrierGeometry.js';
import { RoadSlice } from '../src/client/game/world/roadSlice.js';
import { treePlacements, pedestrianPose } from '../src/client/game/city/cityLayout.js';
import { LivedCity } from '../src/client/game/city/livedCity.js';
import { bindVehicleWheels, updateVehicleWheels, mapVehicleMaterials, addPerformanceBrakes } from '../src/client/game/vehicleRig.js';

const command = (seq, extra = {}) => ({ seq, throttle: 1, brake: 0, steer: 0, drift: false, ...extra });

test('vegetation stays clear of the circuit and pedestrian paths remain on the pavement', () => {
  const track = getTrack('harbor_expressway'), trees = treePlacements(track);
  assert.ok(trees.length > 10);
  assert.deepEqual(trees, treePlacements(track));
  for (const tree of trees) {
    assert.ok(Math.sqrt(track.projectPoint(tree.x, tree.z).distSq) >= track.halfWidth + 3.4);
    assert.ok(tree.y <= 2);
    assert.ok(tree.s <= track.tunnelStartS - 18 || tree.s >= track.tunnelEndS + 18);
  }
  for (let t = 0; t < 900; t += 3) for (let i = 0; i < 12; i++) {
    const pose = pedestrianPose(t, i), frame = track.sampleAtS(pose.s);
    assert.ok(pose.s >= 40 && pose.s <= 105);
    const lat = Math.sign(pose.lat) * (track.halfWidth + Math.abs(pose.lat));
    assert.ok(Math.sqrt(track.projectPoint(frame.x + frame.rx * lat, frame.z + frame.rz * lat).distSq) > track.halfWidth + 3);
  }
});

test('city motion freezes cleanly and ambient actors keep finite instance transforms', () => {
  const originalDocument = globalThis.document;
  const context = new Proxy({}, { get: (_target, key) => key === 'createRadialGradient' || key === 'createLinearGradient'
    ? () => ({ addColorStop() {} }) : () => {} });
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => context }) };
  try {
    const city = new LivedCity(getTrack('harbor_expressway'));
    const actors = city.detailGroup.children.filter(child => child.isInstancedMesh);
    const before = actors.map(actor => [...actor.instanceMatrix.array]);
    city.update(2);
    assert.ok(actors.some((actor, i) => [...actor.instanceMatrix.array].some((v, j) => v !== before[i][j])));
    for (const actor of actors) assert.ok([...actor.instanceMatrix.array].every(Number.isFinite));
    city.setMotion(false);
    const frozen = actors.map(actor => [...actor.instanceMatrix.array]);
    city.update(30);
    actors.forEach((actor, i) => assert.deepEqual([...actor.instanceMatrix.array], frozen[i]));
    const sign = city.coreGroup.children.find(child => child.material?.emissiveMap);
    city.setDusk(false); const day = sign.material.emissiveIntensity;
    city.setDusk(true); assert.ok(sign.material.emissiveIntensity > day);
    assert.ok(city.coreGroup.children.length < 30, 'static props should remain batched');
  } finally { globalThis.document = originalDocument; }
});
const player = (id) => ({ id, name: id, carId: 'apex_gt', skinId: 'midnight_sapphire', modId: 'overcharge', isHost: true, isBot: false, ready: true });
function engineWithPlayers() {
  return new RaceEngine([player('a'), player('b')], 'harbor_expressway', 3, 'pro', 'pure_race', () => {}, () => {});
}

test('batched commands preserve every fixed step and steering change', () => {
  const buffer = new InputBuffer();
  buffer.push([command(1, { steer: 1 }), command(2, { steer: -1 })], 0);
  assert.equal(buffer.consume(10).steer, 1);
  assert.equal(buffer.consume(20).steer, -1);
});
test('duplicates, reordered commands and invalid payloads cannot poison input', () => {
  const buffer = new InputBuffer();
  for (const payload of [null, undefined, {}, 'bad', command(NaN), command(1, { throttle: Infinity })]) buffer.push(payload, 0);
  buffer.push(command(2), 0);
  buffer.push([command(2), command(1), command(3, { drift: 'yes' })], 10);
  assert.equal(buffer.consume(20).seq, 2);
  assert.equal(buffer.consume(30).seq, 2);
});
test('analog controls clamp to physical limits', () => {
  const buffer = new InputBuffer();
  buffer.push(command(1, { throttle: 9, brake: -1, steer: -5 }), 0);
  assert.deepEqual(buffer.consume(0), command(1, { throttle: 1, brake: 0, steer: -1 }));
});
test('stale inputs release throttle and discard old backlog', () => {
  const buffer = new InputBuffer();
  buffer.push([command(1), command(2)], 0);
  assert.equal(buffer.consume(251).throttle, 0);
  buffer.push(command(3, { steer: 1 }), 260);
  assert.equal(buffer.consume(260).seq, 3);
});
test('input flooding remains bounded and costs one command per physics step', () => {
  const buffer = new InputBuffer();
  for (let seq = 1; seq <= 10000; seq++) buffer.push(command(seq), 0);
  assert.equal(buffer.consume(1).seq, 10000 - InputBuffer.MAX_QUEUE + 1);
  buffer.push(Array.from({ length: 100 }, (_, n) => command(20000 + n)), 0);
  assert.equal(buffer.consume(2).seq, 10000 - InputBuffer.MAX_QUEUE + 2);
});
test('snapshot clock handles arbitrary clock skew and ignores old packets', () => {
  const clock = new SnapshotClock();
  assert.equal(clock.record(1700000000000, 100), true);
  assert.equal(clock.record(1700000000000, 110), false);
  assert.equal(clock.record(1699999999999, 120), false);
  assert.equal(clock.renderTime(200), 1700000000018);
});
test('jitter compensation never reverses render time; rematch resets clock', () => {
  const clock = new SnapshotClock();
  clock.record(1000, 100);
  const before = clock.renderTime(200);
  clock.record(1033, 250);
  assert.ok(clock.renderTime(201) >= before);
  clock.reset();
  assert.equal(clock.record(1, 300), true);
});
test('off-center X-forward models normalize after rotation and scaling', () => {
  const raw = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(10, 2, 4));
  mesh.position.set(20, 7, -10);
  raw.add(mesh);
  const result = normalizeCarModel(raw);
  const bounds = new THREE.Box3().setFromObject(result);
  const center = bounds.getCenter(new THREE.Vector3());
  assert.ok(Math.abs(center.x) < 1e-6 && Math.abs(center.z) < 1e-6);
  assert.ok(Math.abs(bounds.min.y) < 1e-6);
  assert.ok(Math.abs(bounds.max.z - bounds.min.z - 4.65) < 1e-6);
});
test('empty model geometry fails safely', () => {
  assert.throws(() => normalizeCarModel(new THREE.Group()), /invalid dimensions/);
});
test('separated overpass decks cannot collide', () => {
  const engine = engineWithPlayers();
  const a = engine.racers.get('a');
  const b = engine.racers.get('b');
  Object.assign(b, { x: a.x, z: a.z, y: a.y + 5 });
  const original = a.x;
  assert.equal(resolveCarCollision(a, b).impactSpeed, 0);
  assert.equal(a.x, original);
});
test('same-level overlapping cars still separate', () => {
  const engine = engineWithPlayers();
  const a = engine.racers.get('a');
  const b = engine.racers.get('b');
  Object.assign(b, { x: a.x + 0.1, z: a.z, y: a.y });
  resolveCarCollision(a, b);
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 1);
});
test('holding drift in a straight line cannot generate an exit boost', () => {
  const engine = engineWithPlayers();
  const racer = engine.racers.get('a');
  racer.speed = 40;
  racer.vx = Math.sin(racer.yaw) * 40;
  racer.vz = Math.cos(racer.yaw) * 40;
  stepCarPhysics(racer, command(1, { drift: true }), getTrack('harbor_expressway'), 1 / 60, true);
  assert.equal(racer.drifting, false);
  assert.equal(racer.driftCharge, 0);
});
test('steered high-speed drift still enters drift mode and charges', () => {
  const engine = engineWithPlayers();
  const racer = engine.racers.get('a');
  Object.assign(racer, { speed: 40, vx: Math.sin(racer.yaw) * 40, vz: Math.cos(racer.yaw) * 40, steerAngle: 0.7 });
  stepCarPhysics(racer, command(1, { steer: 1, drift: true }), getTrack('harbor_expressway'), 1 / 60, true);
  assert.equal(racer.drifting, true);
  assert.ok(racer.driftCharge > 0);
});
test('server consumes distinct commands within fixed substeps', () => {
  const engine = engineWithPlayers();
  engine.setInput('a', [command(1), command(2), command(3), command(4)]);
  engine.lastTickTime = Date.now() - 34;
  engine.tick();
  assert.equal(engine.racers.get('a').lastProcessedSeq, 2);
  assert.equal(engine.inputBuffers.get('a').consume(performance.now()).seq, 3);
});
test('disconnect takes over with AI; hot join starts a fresh command sequence', () => {
  const engine = engineWithPlayers();
  engine.setInput('a', command(100));
  engine.removePlayer('a');
  assert.equal(engine.racers.get('a').isBot, true);
  assert.equal(engine.inputBuffers.has('a'), false);
  assert.equal(engine.hotJoinPlayer(player('new')), true);
  engine.setInput('new', command(1));
  assert.equal(engine.inputBuffers.get('new').consume(performance.now()).seq, 1);
});

test('custom models retain effects, hide duplicate wheels and isolate rival paint', async () => {
  const originalFetch = globalThis.fetch;
  const originalDocument = globalThis.document;
  const originalLoad = GLTFLoader.prototype.loadAsync;
  const context = new Proxy({}, { get: (_target, key) =>
    key === 'createRadialGradient' || key === 'createLinearGradient'
      ? () => ({ addColorStop() {} }) : () => {} });
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => context }) };
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ models: [
    { id: 'apex_gt', url: 'test.glb', includesWheels: true, paintMeshes: ['body'], wheels: [{ name: 'wheel_fl', front: true }] },
    { id: 'hyperion_x', url: 'delayed.glb' },
  ] }) });
  let release;
  GLTFLoader.prototype.loadAsync = async function(url) {
    if (url === 'delayed.glb') await new Promise((resolve) => { release = resolve; });
    const scene = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(2, 1, 4));
    body.name = 'body';
    const wheel = new THREE.Group();
    wheel.name = 'wheel_fl';
    wheel.add(new THREE.Mesh(new THREE.SphereGeometry(0.34, 8, 6)));
    scene.add(body, wheel);
    return { scene };
  };
  let a, b, removed;
  try {
    a = new CarVisual('apex_gt', 'midnight_sapphire', 'A', true);
    b = new CarVisual('apex_gt', 'inferno_crimson', 'B', true);
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(a.customHasWheels, true);
    assert.ok(a.proceduralWheelRoots.every((root) => !root.visible));
    assert.ok(a.proceduralBody.every((body) => !body.visible));
    assert.ok(a.flameMeshes.every((flame) => flame.parent === a.chassisGroup));
    assert.ok(a.chassisGroup.children.some((mesh) => mesh.material === a.brakeLightMat));
    assert.equal(a.customWheels.length, 1);
    const racer = engineWithPlayers().racers.get('a');
    racer.bodyPitch = 0.12; racer.bodyRoll = 0.12; racer.speed = 30;
    const hubY = a.customWheels[0].pivot.position.y;
    a.updateFromState(racer, 0, 0, 0, 0, 0, 0.1, 1);
    assert.equal(a.customWheels[0].pivot.position.y, hubY, 'body lean must not lift the wheel hub');
    assert.ok(a.proceduralWheelRoots.every(root => !root.visible));
    a.setQuality('low'); a.updateFromState(racer, 0, 0, 0, 0, 0, 0.1, 1.1);
    assert.ok(a.headSpotLights.every(light => !light.visible));
    racer.wreckTimer = 2; a.updateFromState(racer, 0, 0, 0, 0, 0, 0.1, 1.2);
    assert.equal(a.runningGear.visible, false);
    const paintA = a.chassisGroup.getObjectByName('body').material;
    const paintB = b.chassisGroup.getObjectByName('body').material;
    assert.notEqual(paintA, paintB);
    assert.notEqual(paintA.color.getHex(), paintB.color.getHex());
    removed = new CarVisual('hyperion_x', 'midnight_sapphire', 'REMOVED', true);
    await new Promise((resolve) => setImmediate(resolve));
    const childrenBefore = removed.chassisGroup.children.length;
    removed.dispose();
    release();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(removed.chassisGroup.children.length, childrenBefore);
  } finally {
    a?.dispose(); b?.dispose();
    GLTFLoader.prototype.loadAsync = originalLoad;
    globalThis.fetch = originalFetch;
    globalThis.document = originalDocument;
  }
});

test('road paint is front-facing and can be hit from the driving side of the road', () => {
  const originalDocument=globalThis.document,originalLoad=THREE.TextureLoader.prototype.load;
  const context=new Proxy({},{get:(_target,key)=>key==='createRadialGradient'||key==='createLinearGradient'
    ?()=>({addColorStop(){}}):()=>{}});
  globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>context})};
  THREE.TextureLoader.prototype.load=function(){return new THREE.Texture();};
  try {
    const track=getTrack('harbor_expressway');
    const road=buildRealisticRoadway(track,new THREE.MeshStandardMaterial());
    const sample=track.sampleAtS(50);
    const ray=new THREE.Raycaster(new THREE.Vector3(sample.x,sample.y+4,sample.z),new THREE.Vector3(0,-1,0));
    road.markingsMesh.updateMatrixWorld(true);
    assert.ok(ray.intersectObject(road.markingsMesh).length>0,'lane-paint geometry must face upward');
    assert.ok(road.roadMesh.geometry.getAttribute('normal').getY(10)>0.9);
  } finally {globalThis.document=originalDocument;THREE.TextureLoader.prototype.load=originalLoad;}
});

test('jersey barriers have a wide foot and guardrails have a corrugated steel profile',()=>{
  const jersey=createJerseyBarrier(4.5),rail=createWBeam(4.5);
  jersey.computeBoundingBox();rail.computeBoundingBox();
  assert.ok(Math.abs(jersey.boundingBox.max.x-0.46)<0.001);
  const positions=jersey.getAttribute('position');
  for(let i=0;i<positions.count;i++)if(positions.getY(i)>0.5)assert.ok(Math.abs(positions.getX(i))<0.15);
  assert.ok(rail.boundingBox.max.x-rail.boundingBox.min.x>0.09);
  assert.ok(rail.boundingBox.max.x-rail.boundingBox.min.x<0.1);
  jersey.dispose();rail.dispose();
});

test('road reflections turn off for dry weather, daylight and low quality',()=>{
  const slice=new RoadSlice(getTrack('harbor_expressway'));
  slice.setMood(true);slice.update();assert.equal(slice.reflector.visible,true);
  slice.setQuality(false);slice.update();assert.equal(slice.reflector.visible,false);
  slice.setQuality(true);slice.setWetness(0);slice.update();assert.equal(slice.reflector.visible,false);
  slice.setWetness(1);slice.setMood(false);slice.update();assert.equal(slice.reflector.visible,false);
});

test('imported wheel pivots retain bind geometry across nested DCC rotations and game transforms', () => {
  const root = new THREE.Group(); root.position.set(24, 3, -70); root.rotation.y = 1.2;
  const source = new THREE.Group(), dcc = new THREE.Group(); source.scale.setScalar(1.3);
  source.rotation.y = Math.PI; dcc.rotation.x = -Math.PI / 2; source.add(dcc); root.add(source);
  const wheel = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.7, 0.7));
  wheel.name = 'front'; wheel.position.set(0.9, 1.3, 0.35); dcc.add(wheel);
  root.updateMatrixWorld(true);
  const before = wheel.matrixWorld.clone(), center = new THREE.Box3().setFromObject(wheel).getCenter(new THREE.Vector3());
  const rigs = bindVehicleWheels(source, root, [{ name: 'front', front: true }]);
  root.updateMatrixWorld(true);
  before.elements.forEach((value, i) => assert.ok(Math.abs(value - wheel.matrixWorld.elements[i]) < 1e-7));
  assert.ok(new THREE.Box3().setFromObject(wheel).getCenter(new THREE.Vector3()).distanceTo(center) < 1e-7);
  const rotor = addPerformanceBrakes(rigs, '#b81d18');
  const caliper = rigs[0].pivot.children.find(obj => obj.isMesh);
  const caliperRotation = caliper.quaternion.clone();
  updateVehicleWheels(rigs, 20, 0.3, 0.01);
  assert.equal(rigs[0].pivot.rotation.y, 0.3);
  assert.ok(Math.abs(rigs[0].spin.rotation.x - 20 * 0.01 / rigs[0].radius) < 1e-8);
  assert.ok(caliper.quaternion.equals(caliperRotation), 'calipers must steer with hubs but never spin with tyres');
  assert.ok(rotor.isMeshStandardMaterial);
});

test('vehicle material mapping preserves unrelated slots and shared rival materials', () => {
  const paint = new THREE.MeshStandardMaterial({ name: 'paint' }), glass = new THREE.MeshStandardMaterial({ name: 'glass' });
  const replacement = new THREE.MeshPhysicalMaterial();
  const a = new THREE.Mesh(new THREE.BoxGeometry(), [paint, glass]), b = new THREE.Mesh(a.geometry, [paint, glass]);
  assert.equal(mapVehicleMaterials(a, [], ['paint'], replacement), true);
  assert.equal(a.material[0], replacement); assert.equal(a.material[1], glass);
  assert.equal(b.material[0], paint); assert.equal(b.material[1], glass);
  assert.equal(mapVehicleMaterials(a, [], ['absent'], replacement), false);
});
