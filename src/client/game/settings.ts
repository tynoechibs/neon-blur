export type QualityPreset = 'auto' | 'low' | 'medium' | 'high';
export type ShadowQuality = 'off' | 'medium' | 'high';
export type PostProcessMode = 'off' | 'bloom' | 'ssao';
export type SpeedUnit = 'kmh' | 'mph';

export interface GameSettings {
  // Graphics & Performance
  preset: QualityPreset;
  resolutionScale: number; // 0.65 | 0.8 | 1.0
  shadows: ShadowQuality;
  postProcess: PostProcessMode;
  particles: 'low' | 'high';
  showFps: boolean;

  // Audio Mix
  masterVolume: number; // 0..1
  muted: boolean;
  engineVolume: number; // 0..1
  sfxVolume: number; // 0..1
  ambienceVolume: number; // 0..1 (tires, wind, curb rumble)

  // Camera & HUD
  baseFov: number; // 55..75
  cameraShake: number; // 0 | 0.5 | 1.0
  speedUnit: SpeedUnit;
}

const STORAGE_KEY = 'neonblur_settings_v2';

export const DEFAULT_SETTINGS: GameSettings = {
  preset: 'auto',
  resolutionScale: 0.85,
  shadows: 'medium',
  postProcess: 'bloom',
  particles: 'high',
  showFps: true,

  masterVolume: 0.6,
  muted: false,
  engineVolume: 0.85,
  sfxVolume: 0.9,
  ambienceVolume: 0.75,

  baseFov: 60,
  cameraShake: 1.0,
  speedUnit: 'kmh',
};

export function presetToGraphics(preset: 'low' | 'medium' | 'high'): Pick<
  GameSettings,
  'resolutionScale' | 'shadows' | 'postProcess' | 'particles'
> {
  if (preset === 'low') {
    return {
      resolutionScale: 0.7,
      shadows: 'off',
      postProcess: 'off',
      particles: 'low',
    };
  }
  if (preset === 'high') {
    return {
      resolutionScale: 1.0,
      shadows: 'high',
      postProcess: 'ssao',
      particles: 'high',
    };
  }
  // Balanced 60 FPS Medium (default for AUTO)
  return {
    resolutionScale: 0.85,
    shadows: 'medium',
    postProcess: 'bloom',
    particles: 'high',
  };
}

export function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(s: GameSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    // Ignore storage quota errors
  }
}
