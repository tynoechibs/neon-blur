import * as THREE from 'three';

/** World-space floors avoid stretching the same few windows over an entire tower. */
export function occupiedFacades(materials: THREE.MeshStandardMaterial[]): (dusk: boolean) => void {
  const dusk = { value: 0 };
  for (const material of materials) {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uCityDusk = dusk;
      shader.vertexShader = 'varying vec3 vFacadeWorld; varying vec3 vFacadeNormal;\n' + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vFacadeWorld=(modelMatrix*instanceMatrix*vec4(position,1.0)).xyz;
        vFacadeNormal=normalize(mat3(modelMatrix)*mat3(instanceMatrix)*normal);
      `);
      shader.fragmentShader = 'uniform float uCityDusk; varying vec3 vFacadeWorld; varying vec3 vFacadeNormal;\n' + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        float facadeSide=abs(vFacadeNormal.x)>abs(vFacadeNormal.z)?vFacadeWorld.z:vFacadeWorld.x;
        vec2 facadeGrid=vec2(facadeSide/2.7,(vFacadeWorld.y+2.2)/3.5);
        vec2 pane=fract(facadeGrid);
        float windowMask=step(0.17,pane.x)*(1.0-step(0.80,pane.x))*step(0.20,pane.y)*(1.0-step(0.78,pane.y));
        windowMask*=1.0-step(0.5,abs(vFacadeNormal.y));
        float occupancy=fract(sin(dot(floor(facadeGrid),vec2(127.1,311.7)))*43758.5453);
        float occupied=step(0.72,occupancy)*windowMask;
        vec3 windowColor=mix(vec3(1.0,0.62,0.29),vec3(0.64,0.78,0.88),step(0.97,occupancy));
        diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*0.28+vec3(0.025,0.04,0.055),windowMask*0.82);
        totalEmissiveRadiance+=windowColor*occupied*uCityDusk*0.35;
      `);
    };
    material.customProgramCacheKey = () => 'occupied-city-facades-v1';
  }
  return (value) => { dusk.value = value ? 1 : 0; };
}
