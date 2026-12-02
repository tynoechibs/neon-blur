import { CarId, CarSpec } from './types.js';

export const CAR_SPECS: Record<CarId, CarSpec> = {
  apex_gt: {
    id: 'apex_gt',
    name: 'APEX GT',
    archetype: 'V10 Exotic Supercar',
    bodyColor: '#101B2B',
    accentColor: '#9AA8B8',
    underglowColor: '#3A3D40',
    stats: {
      topSpeed: 88,
      acceleration: 85,
      handling: 89,
      armor: 78,
    },
    physics: {
      maxSpeed: 84.0,
      accel: 42,
      brakeForce: 64,
      turnRate: 2.35,
      driftTurnRate: 2.85,
      grip: 9.2,
      driftGrip: 3.1,
      damageMult: 0.95,
      mass: 1.0,
    },
  },
  vulcan_v8: {
    id: 'vulcan_v8',
    name: 'VULCAN V8',
    archetype: 'Supercharged Muscle V8',
    bodyColor: '#381014',
    accentColor: '#B83226',
    underglowColor: '#381014',
    stats: {
      topSpeed: 84,
      acceleration: 91,
      handling: 76,
      armor: 96,
    },
    physics: {
      maxSpeed: 81.5,
      accel: 46,
      brakeForce: 60,
      turnRate: 2.1,
      driftTurnRate: 2.7,
      grip: 8.2,
      driftGrip: 2.65,
      damageMult: 0.78,
      mass: 1.32,
    },
  },
  phantom_rx: {
    id: 'phantom_rx',
    name: 'PHANTOM RX',
    archetype: 'Twin-Turbo Street Coupe',
    bodyColor: '#1B3022',
    accentColor: '#6C8A74',
    underglowColor: '#1B3022',
    stats: {
      topSpeed: 81,
      acceleration: 88,
      handling: 96,
      armor: 72,
    },
    physics: {
      maxSpeed: 80.0,
      accel: 44,
      brakeForce: 70,
      turnRate: 2.6,
      driftTurnRate: 3.15,
      grip: 10.2,
      driftGrip: 3.35,
      damageMult: 1.04,
      mass: 0.88,
    },
  },
  hyperion_x: {
    id: 'hyperion_x',
    name: 'HYPERION X',
    archetype: 'Hybrid V12 Hypercar',
    bodyColor: '#2B2C2D',
    accentColor: '#C59A38',
    underglowColor: '#2B2C2D',
    stats: {
      topSpeed: 96,
      acceleration: 79,
      handling: 84,
      armor: 80,
    },
    physics: {
      maxSpeed: 88.5,
      accel: 40,
      brakeForce: 65,
      turnRate: 2.25,
      driftTurnRate: 2.75,
      grip: 9.0,
      driftGrip: 2.95,
      damageMult: 0.94,
      mass: 1.04,
    },
  },
};

export const CAR_LIST: CarSpec[] = [
  CAR_SPECS.apex_gt,
  CAR_SPECS.vulcan_v8,
  CAR_SPECS.phantom_rx,
  CAR_SPECS.hyperion_x,
];

export function getCarSpec(carId: CarId): CarSpec {
  return CAR_SPECS[carId] ?? CAR_SPECS.apex_gt;
}
