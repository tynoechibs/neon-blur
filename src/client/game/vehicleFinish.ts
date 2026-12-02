import * as THREE from 'three';

/** A shared shader uniform per car, so dirt/livery stays attached through import transforms. */
export class VehicleFinish {
  public readonly grime = { value: 0 };
  public readonly carbonHood = { value: 0 };
  public readonly stripe = { value: 0 };
  public readonly stripeColor = { value: new THREE.Color(0xc4c5bc) };
  public readonly inverseChassis = { value: new THREE.Matrix4() };

  public configure(material: THREE.MeshPhysicalMaterial): void {
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, {
        uCarGrime: this.grime, uCarbonHood: this.carbonHood, uCarStripe: this.stripe,
        uStripeColor: this.stripeColor, uInverseChassis: this.inverseChassis,
      });
      shader.vertexShader = 'uniform mat4 uInverseChassis; varying vec3 vCarSurface;\n' + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `
        vCarSurface=(uInverseChassis*modelMatrix*vec4(transformed,1.0)).xyz;
        #include <project_vertex>
      `);
      shader.fragmentShader = 'uniform float uCarGrime,uCarbonHood,uCarStripe; uniform vec3 uStripeColor; varying vec3 vCarSurface;\n' + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        float hood=uCarbonHood*smoothstep(0.40,0.53,vCarSurface.y)*smoothstep(0.65,0.78,vCarSurface.z)*(1.0-smoothstep(0.58,0.72,abs(vCarSurface.x)));
        float weave=0.5+0.5*sin(vCarSurface.x*230.0)*sin(vCarSurface.z*230.0);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.018+weave*0.012),hood);
        float stripe=uCarStripe*(1.0-smoothstep(0.06,0.085,abs(abs(vCarSurface.x)-0.24)))*smoothstep(0.40,0.53,vCarSurface.y)*(1.0-hood);
        diffuseColor.rgb=mix(diffuseColor.rgb,uStripeColor,stripe*0.9);
        float grain=fract(sin(dot(floor(vCarSurface.xz*180.0),vec2(12.9898,78.233)))*43758.5453);
        float dirt=uCarGrime*(1.0-smoothstep(0.20,0.80,vCarSurface.y))*(0.5+0.5*grain);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.095,0.073,0.046),dirt*0.72);
        roughnessFactor=clamp(roughnessFactor+dirt*0.48+hood*0.09,0.10,0.95);
      `);
      shader.fragmentShader = shader.fragmentShader.replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor=mix(metalnessFactor,0.18,hood); metalnessFactor=mix(metalnessFactor,0.05,dirt*0.8);');
      shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_fragment>', `
        #include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
          material.clearcoat*=1.0-max(hood*0.65,dirt*0.85);
          material.clearcoatRoughness=mix(material.clearcoatRoughness,0.3,max(hood,dirt));
        #endif
      `);
    };
    material.customProgramCacheKey = () => 'vehicle-finish-v1';
  }
}

export function buildHeroAero(accent: string): THREE.Group {
  const group = new THREE.Group(); group.name = 'apex-track-package';
  const carbon = new THREE.MeshPhysicalMaterial({ color: 0x171b20, metalness: 0.25, roughness: 0.36, clearcoat: 0.6 });
  const trim = new THREE.MeshStandardMaterial({ color: 0x80acb1, emissive: new THREE.Color(accent), emissiveIntensity: 0.15, roughness: 0.35 });
  function box(size: [number, number, number], position: [number, number, number], material: THREE.Material = carbon): void {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material); mesh.position.set(...position);
    mesh.castShadow = true; mesh.receiveShadow = true; group.add(mesh);
  }
  box([1.86, 0.055, 0.45], [0, 1.19, -1.89]);
  for (const x of [-0.68, 0.68]) box([0.035, 0.37, 0.13], [x, 1, -1.89]);
  for (const side of [-1, 1]) {
    box([0.035, 0.17, 0.48], [side * 0.94, 1.23, -1.89]);
    box([0.12, 0.055, 1.9], [side * 0.94, 0.19, 0.08]);
    box([0.017, 0.016, 1.6], [side * 1.005, 0.23, 0.08], trim);
  }
  box([1.82, 0.045, 0.31], [0, 0.17, 2.13]);
  for (const x of [-0.6, -0.3, 0, 0.3, 0.6]) box([0.025, 0.15, 0.42], [x, 0.23, -2.13]);
  return group;
}
