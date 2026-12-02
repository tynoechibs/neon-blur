import * as THREE from 'three';

/**
 * Grounded physical FX shaders:
 * 1. Shield active-refraction Fresnel shimmer (vertex wobble + chromatic edge dispersion)
 * 2. Nitro supersonic blue-orange exhaust flame jet shader
 * 3. Heat-haze distortion shimmer shader for Shunt & Nitro exhaust
 */

export function createShieldRefractionMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.65 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;

      void main() {
        // Subtle organic vertex wobble simulating active refraction field
        float wobble =
          sin(position.x * 4.5 + uTime * 5.2) *
          cos(position.y * 5.0 - uTime * 4.1) *
          sin(position.z * 3.8 + uTime * 3.7);
        vec3 displaced = position + normal * wobble * 0.055;
        vLocalPos = displaced;

        vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;

      void main() {
        vec3 N = normalize(vNormal);
        vec3 V = normalize(vViewDir);
        float ndotv = abs(dot(N, V));

        // Grazing-angle Fresnel shimmer: nearly transparent face-on
        float fresnelR = pow(1.0 - ndotv, 2.8);
        float fresnelG = pow(1.0 - clamp(ndotv + 0.03, 0.0, 1.0), 3.1);
        float fresnelB = pow(1.0 - clamp(ndotv + 0.06, 0.0, 1.0), 3.4);

        // Subtle heat-ripple interference bands
        float ripple = 0.5 + 0.5 * sin(vLocalPos.y * 14.0 - uTime * 9.0 + vLocalPos.x * 6.0);

        // Chromatic dispersion edge tint (subtle prismatic refraction, never opaque neon)
        vec3 chromatic = vec3(
          fresnelR * 0.92 + ripple * 0.06,
          fresnelG * 0.98 + ripple * 0.07,
          fresnelB * 1.15 + ripple * 0.09
        );

        float alpha = clamp((fresnelR * 0.78 + ripple * fresnelR * 0.18) * uOpacity, 0.0, 0.68);
        gl_FragColor = vec4(chromatic * 1.25, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
  });
}

export function createNitroFlameMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      varying vec2 vUv;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }

      void main() {
        // vUv.y: 1.0 at exhaust nozzle -> 0.0 at flame tip
        float along = vUv.y;
        float flick = 0.8 + 0.2 * sin(uTime * 68.0 + along * 18.0);
        float n = hash(floor(vec2(vUv.x * 10.0, along * 14.0 - uTime * 35.0)));

        // Hot blue Mach-diamond supersonic core grading to bright orange outer jet (HDR for restrained bloom)
        vec3 coreBlue = vec3(0.45, 1.65, 3.2);
        vec3 outerOrange = vec3(2.8, 1.15, 0.22);
        vec3 col = mix(outerOrange, coreBlue, smoothstep(0.35, 0.85, along));
        col *= (0.85 + 0.3 * n) * flick * uIntensity;

        float alpha = smoothstep(0.0, 0.45, along) * smoothstep(1.0, 0.88, along);
        gl_FragColor = vec4(col, alpha * 0.92);
      }
    `,
    transparent: true,
    toneMapped: false,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

export function createHeatHazeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.25 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      varying vec2 vUv;

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float wave = 0.5 + 0.5 * sin(p.y * 16.0 - uTime * 18.0 + sin(p.x * 10.0));
        float mask = smoothstep(1.0, 0.15, r);
        vec3 hazeCol = mix(vec3(0.75, 0.78, 0.82), vec3(1.0, 0.88, 0.72), wave * 0.45);
        gl_FragColor = vec4(hazeCol, mask * (0.35 + 0.65 * wave) * uOpacity);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}
