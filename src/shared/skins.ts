import { CarId, SkinId } from './types.js';

export interface CarSkinSpec {
  id: SkinId;
  name: string;
  bodyColor: string;
  stripeColor: string;
  caliperColor: string;
  carbonHood: boolean;
  metalness: number;
  roughness: number;
  clearcoat: number;
  liveryStyle: 'clean' | 'subtle_stripe' | 'carbon_hood';
}

export const CAR_SKINS: Record<SkinId, CarSkinSpec> = {
  midnight_sapphire: {
    id: 'midnight_sapphire',
    name: 'MIDNIGHT NAVY',
    bodyColor: '#101B2B',
    stripeColor: '#25354A',
    caliperColor: '#B81D18',
    carbonHood: false,
    metalness: 0.88,
    roughness: 0.22,
    clearcoat: 1.0,
    liveryStyle: 'clean',
  },
  inferno_crimson: {
    id: 'inferno_crimson',
    name: 'DARK CHERRY',
    bodyColor: '#381014',
    stripeColor: '#1D1D1F',
    caliperColor: '#D4A017',
    carbonHood: true,
    metalness: 0.88,
    roughness: 0.22,
    clearcoat: 1.0,
    liveryStyle: 'carbon_hood',
  },
  tokyo_emerald: {
    id: 'tokyo_emerald',
    name: 'BRITISH RACING GREEN',
    bodyColor: '#1B3022',
    stripeColor: '#C5B898',
    caliperColor: '#C49A1A',
    carbonHood: false,
    metalness: 0.88,
    roughness: 0.22,
    clearcoat: 1.0,
    liveryStyle: 'subtle_stripe',
  },
  cyber_violet: {
    id: 'cyber_violet',
    name: 'GUNMETAL TUNGSTEN',
    bodyColor: '#2B2C2D',
    stripeColor: '#191A1B',
    caliperColor: '#C82218',
    carbonHood: true,
    metalness: 0.9,
    roughness: 0.2,
    clearcoat: 1.0,
    liveryStyle: 'carbon_hood',
  },
  stealth_carbon: {
    id: 'stealth_carbon',
    name: 'SLATE GREY',
    bodyColor: '#3A3D40',
    stripeColor: '#222426',
    caliperColor: '#D03020',
    carbonHood: false,
    metalness: 0.86,
    roughness: 0.24,
    clearcoat: 1.0,
    liveryStyle: 'clean',
  },
  silver_gt: {
    id: 'silver_gt',
    name: 'PEARL WHITE',
    bodyColor: '#D8D8D8',
    stripeColor: '#2A2C30',
    caliperColor: '#B81D18',
    carbonHood: false,
    metalness: 0.82,
    roughness: 0.2,
    clearcoat: 1.0,
    liveryStyle: 'subtle_stripe',
  },
};

export const SKIN_LIST: CarSkinSpec[] = [
  CAR_SKINS.stealth_carbon,
  CAR_SKINS.midnight_sapphire,
  CAR_SKINS.tokyo_emerald,
  CAR_SKINS.cyber_violet,
  CAR_SKINS.silver_gt,
  CAR_SKINS.inferno_crimson,
];

export const DEFAULT_CAR_SKIN: Record<CarId, SkinId> = {
  apex_gt: 'midnight_sapphire',
  vulcan_v8: 'inferno_crimson',
  phantom_rx: 'tokyo_emerald',
  hyperion_x: 'stealth_carbon',
};

export function getCarSkin(skinId: SkinId | undefined, carId: CarId): CarSkinSpec {
  if (skinId && CAR_SKINS[skinId]) return CAR_SKINS[skinId];
  return CAR_SKINS[DEFAULT_CAR_SKIN[carId] ?? 'stealth_carbon'];
}
