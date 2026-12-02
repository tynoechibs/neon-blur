import * as THREE from 'three';
import { WET_SURFACE_GLSL } from './surfaceMath.js';

export function configureWetRoad(material: THREE.MeshPhysicalMaterial): { value: number } {
  const wetness = { value: 1 };
  material.clearcoat = 0.2;
  material.specularIntensity = 0.45;
  material.clearcoatRoughness = 0.13;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uRoadWetness = wetness;
    shader.vertexShader = 'attribute float roadDistance; varying float vRoadDistance; varying vec3 vRoadWorld;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n vRoadDistance = roadDistance; vRoadWorld = (modelMatrix * vec4(position,1.0)).xyz;');
    shader.fragmentShader = 'uniform float uRoadWetness; varying float vRoadDistance; varying vec3 vRoadWorld;\n' + WET_SURFACE_GLSL + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      float roadSection = smoothstep(0.0,14.0,vRoadDistance)*(1.0-smoothstep(190.0,220.0,vRoadDistance));
      float wetAmount = uRoadWetness * roadSection * roadWater(vRoadWorld.xz);
      roughnessFactor = mix(roughnessFactor,0.26,wetAmount);
      diffuseColor.rgb *= mix(1.0,0.55,wetAmount);
    `);
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_fragment>', `
      #include <lights_physical_fragment>
      material.clearcoat *= wetAmount;
    `);
  };
  material.customProgramCacheKey = () => 'wet-road-slice-v1';
  return wetness;
}

/** CC0 scanned maps; original procedural maps stay active if any download fails. */
export function loadScannedAsphalt(material: THREE.MeshPhysicalMaterial, width: number): void {
  const loader = new THREE.TextureLoader();
  const base = 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/asphalt_01/';
  const load = (suffix: string, apply: (texture: THREE.Texture) => void) => {
    loader.load(base + `asphalt_01_${suffix}_1k.jpg`, (texture) => {
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
      // Asset covers ~2.1 metres. Match horizontal and longitudinal texel density.
      texture.repeat.set(width / 2.1, 18 / 2.1);
      texture.anisotropy = 8;
      apply(texture);
      material.needsUpdate = true;
    }, undefined, () => { /* Retain the corresponding procedural fallback. */ });
  };
  load('diff', (texture) => { texture.colorSpace = THREE.SRGBColorSpace; material.map = texture; });
  load('rough', (texture) => { material.roughnessMap = texture; });
  load('nor_gl', (texture) => {
    material.normalMap = texture;
    material.normalScale.set(0.32, 0.32);
    material.bumpMap = null;
  });
}
