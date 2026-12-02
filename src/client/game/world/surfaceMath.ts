// Shared by the PBR road and its reflection layer so puddles line up exactly.
export const WET_SURFACE_GLSL = `
float roadHash(vec2 p) { return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float roadNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(roadHash(i),roadHash(i+vec2(1,0)),f.x),
             mix(roadHash(i+vec2(0,1)),roadHash(i+vec2(1,1)),f.x),f.y);
}
float roadWater(vec2 p) {
  float patches = roadNoise(p*vec2(0.28,0.15))*0.65 + roadNoise(p*0.73)*0.35;
  return smoothstep(0.36,0.68,patches);
}
`;

export function roadSliceFade(s: number): number {
  const smooth = (a: number, b: number, x: number) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  return smooth(0, 14, s) * (1 - smooth(190, 220, s));
}
