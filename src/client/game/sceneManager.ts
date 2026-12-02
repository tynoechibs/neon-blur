import {
  BloomEffect,
  EffectComposer,
  EffectPass,
  NormalPass,
  RenderPass,
  SSAOEffect,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
} from 'postprocessing';
import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { GraphicsQuality, LightingMood } from '../../shared/types.js';
import { DEFAULT_SETTINGS, GameSettings, PostProcessMode, ShadowQuality } from './settings.js';

export class SceneManager {
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly renderer: THREE.WebGLRenderer;
  public readonly sunLight: THREE.DirectionalLight;

  private container: HTMLElement;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private composer: EffectComposer;
  private normalPass: NormalPass;
  private bloomOnlyPass: EffectPass;
  private ssaoBloomPass: EffectPass;
  private bloomEffect: BloomEffect;

  private qualitySetting: GraphicsQuality = 'auto';
  private effectiveQuality: 'high' | 'low' = 'high';
  private lightingMood: LightingMood = 'golden_hour';
  private duskEnv: THREE.WebGLRenderTarget | null = null;
  private duskEnvLoading = false;
  private postProcessMode: PostProcessMode = DEFAULT_SETTINGS.postProcess;
  private shadowMode: ShadowQuality = DEFAULT_SETTINGS.shadows;
  private resolutionScale = DEFAULT_SETTINGS.resolutionScale;
  private baseFov = DEFAULT_SETTINGS.baseFov;
  private cameraShakeScale = DEFAULT_SETTINGS.cameraShake;
  private hemiLight: THREE.HemisphereLight;
  private onQualityChanged?: (quality: 'high' | 'low') => void;

  // Critically-damped spring-arm chase camera state
  private camPos = new THREE.Vector3(0, 8, -160);
  private camVel = new THREE.Vector3();
  private camLookAt = new THREE.Vector3(0, 2, -100);
  private currentFov = 60;
  private currentRoll = 0;
  private shakeTrauma = 0;
  private menuOrbitAngle = 0;
  private smoothCamYaw = 0;

  // Golden-hour sun direction (normalized)
  private readonly sunDir = new THREE.Vector3(0.58, 0.46, 0.67).normalize();
  private readonly shadowBounds = 48;

  constructor(container: HTMLElement, onQualityChanged?: (quality: 'high' | 'low') => void) {
    this.container = container;
    this.onQualityChanged = onQualityChanged;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xa8b6c1);
    this.scene.fog = new THREE.FogExp2(0xa8b6c1, 0.0035);

    this.camera = new THREE.PerspectiveCamera(
      60,
      window.innerWidth / Math.max(1, window.innerHeight),
      0.35,
      900
    );

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
    this.renderer.toneMapping = THREE.NoToneMapping; // ToneMappingEffect handles ACES in HIGH mode
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    // Build daylight golden-hour sky fallback envMap, then upgrade to real Poly Haven urban HDRI
    this.buildDaylightFallbackEnvMap();
    this.loadUrbanDaylightHdri();

    // Primary golden-hour DirectionalLight with tight player-following 2048x2048 PCFSoft shadow map
    this.sunLight = new THREE.DirectionalLight(0xfff8ee, 3.2);
    this.sunLight.position.copy(this.sunDir).multiplyScalar(110);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 260;
    this.sunLight.shadow.camera.left = -this.shadowBounds;
    this.sunLight.shadow.camera.right = this.shadowBounds;
    this.sunLight.shadow.camera.top = this.shadowBounds;
    this.sunLight.shadow.camera.bottom = -this.shadowBounds;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Realistic sky/asphalt bounce HemisphereLight
    this.hemiLight = new THREE.HemisphereLight(0xddeeff, 0x3a3530, 0.6);
    this.scene.add(this.hemiLight);

    // Post-processing chain: RenderPass -> NormalPass -> SSAO + Restrained Bloom + Vignette + ACES
    this.composer = new EffectComposer(this.renderer, {
      frameBufferType: THREE.HalfFloatType,
      multisampling: 0,
    });
    this.composer.addPass(new RenderPass(this.scene, this.camera));

    this.normalPass = new NormalPass(this.scene, this.camera, {
      resolutionScale: 0.5,
    });
    this.normalPass.enabled = false;
    this.composer.addPass(this.normalPass);

    const ssaoEffect = new SSAOEffect(this.camera, this.normalPass.texture, {
      samples: 9,
      rings: 5,
      radius: 0.06,
      intensity: 1.35,
      luminanceInfluence: 0.6,
      resolutionScale: 0.5,
      color: new THREE.Color(0x000000),
    });

    this.bloomEffect = new BloomEffect({
      mipmapBlur: true,
      resolutionScale: 0.5,
      luminanceThreshold: 0.92,
      luminanceSmoothing: 0.2,
      intensity: 0.25,
      radius: 0.4,
    });

    const vignetteEffect = new VignetteEffect({
      offset: 0.36,
      darkness: 0.28,
    });

    const toneMappingEffect = new ToneMappingEffect({
      mode: ToneMappingMode.ACES_FILMIC,
    });

    this.bloomOnlyPass = new EffectPass(
      this.camera,
      this.bloomEffect,
      vignetteEffect,
      toneMappingEffect
    );
    this.ssaoBloomPass = new EffectPass(
      this.camera,
      ssaoEffect,
      this.bloomEffect,
      vignetteEffect,
      toneMappingEffect
    );
    this.ssaoBloomPass.enabled = false;

    this.composer.addPass(this.bloomOnlyPass);
    this.composer.addPass(this.ssaoBloomPass);

    window.addEventListener('resize', this.handleResize);
  }

  private buildDaylightFallbackEnvMap(): void {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();

    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x9cb4c8);

    // Sky dome gradient for balanced PBR metallic reflections while HDRI loads
    const skyGeo = new THREE.SphereGeometry(40, 24, 16);
    const skyMat = new THREE.ShaderMaterial({
      uniforms: {
        uZenith: { value: new THREE.Color(0x567ba6) },
        uHorizon: { value: new THREE.Color(0xcfd8df) },
        uGround: { value: new THREE.Color(0x3a3632) },
        uSunDir: { value: this.sunDir.clone() },
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uZenith;
        uniform vec3 uHorizon;
        uniform vec3 uGround;
        uniform vec3 uSunDir;
        varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          vec3 col = d.y >= 0.0
            ? mix(uHorizon, uZenith, smoothstep(0.0, 0.55, d.y))
            : mix(uHorizon, uGround, smoothstep(0.0, 0.35, -d.y));
          float sunDot = max(dot(d, normalize(uSunDir)), 0.0);
          col += vec3(1.0, 0.92, 0.78) * pow(sunDot, 32.0) * 1.8;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
      side: THREE.BackSide,
    });
    envScene.add(new THREE.Mesh(skyGeo, skyMat));

    this.envRT = pmrem.fromScene(envScene, 0.04);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 1.0;
    pmrem.dispose();
  }

  private loadUrbanDaylightHdri(): void {
    const loader = new RGBELoader();
    loader.load(
      '/assets/hdri/urban_daylight_1k.hdr',
      (hdrTex) => {
        hdrTex.mapping = THREE.EquirectangularReflectionMapping;
        const pmrem = new THREE.PMREMGenerator(this.renderer);
        pmrem.compileEquirectangularShader();
        const nextRT = pmrem.fromEquirectangular(hdrTex);
        const prevRT = this.envRT;
        this.envRT = nextRT;
        this.scene.environment = nextRT.texture;
        this.setLightingMood(this.lightingMood);
        hdrTex.dispose();
        pmrem.dispose();
        prevRT?.dispose();
      },
      undefined,
      () => {
        // Keep golden-hour procedural envMap fallback cleanly
      }
    );
  }

  /** Tightly bounds the directional shadow frustum around the player with texel snapping to prevent shimmer */
  public updateSunTarget(x: number, y: number, z: number): void {
    if (this.shadowMode === 'off') return;
    const mapSize = this.shadowMode === 'high' ? 2048 : 1024;
    const texelWorld = (this.shadowBounds * 2) / mapSize;
    const sx = Math.round(x / texelWorld) * texelWorld;
    const sy = Math.round(y / texelWorld) * texelWorld;
    const sz = Math.round(z / texelWorld) * texelWorld;

    this.sunLight.target.position.set(sx, sy, sz);
    this.sunLight.position.set(
      sx + this.sunDir.x * 110,
      sy + this.sunDir.y * 110,
      sz + this.sunDir.z * 110
    );
    this.sunLight.target.updateMatrixWorld();
  }

  public setLightingMood(mood: LightingMood): void {
    this.lightingMood = mood;
    if (mood === 'overcast_dusk') {
      this.sunLight.color.setHex(0xefc49e);
      this.sunDir.set(0.58,0.12,0.67).normalize();
      this.sunLight.intensity = 0.65;
      this.hemiLight.color.setHex(0x8ea4be);
      this.hemiLight.groundColor.setHex(0x282628);
      this.hemiLight.intensity = 0.65;
      this.scene.background = new THREE.Color(0x35485e);
      this.scene.fog = new THREE.FogExp2(0x35485e, 0.0037);
      this.scene.environmentIntensity = 0.38;
      if(this.duskEnv) this.scene.environment=this.duskEnv.texture;
      else if(!this.duskEnvLoading) {
        this.duskEnvLoading=true;
        new RGBELoader().load('https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/shanghai_bund_1k.hdr', (texture) => {
          const generator=new THREE.PMREMGenerator(this.renderer);
          this.duskEnv=generator.fromEquirectangular(texture);
          texture.dispose();generator.dispose();
          if(this.lightingMood==='overcast_dusk')this.scene.environment=this.duskEnv.texture;
        },undefined,()=>{ /* Procedural environment remains usable offline. */ });
      }
    } else if (mood === 'clear_noon') {
      this.sunDir.set(0.58,0.7,0.67).normalize();
      if(this.envRT)this.scene.environment=this.envRT.texture;
      this.sunLight.color.setHex(0xffffff);
      this.sunLight.intensity = 3.5;
      this.hemiLight.color.setHex(0xe8f3ff);
      this.hemiLight.groundColor.setHex(0x46423c);
      this.hemiLight.intensity = 0.72;
      this.scene.background = new THREE.Color(0xb8cbe0);
      this.scene.fog = new THREE.FogExp2(0xb8cbe0, 0.0026);
      this.scene.environmentIntensity = 1.15;
    } else {
      this.sunDir.set(0.58,0.46,0.67).normalize();
      if(this.envRT)this.scene.environment=this.envRT.texture;
      this.sunLight.color.setHex(0xfff8ee);
      this.sunLight.intensity = 3.2;
      this.hemiLight.color.setHex(0xddeeff);
      this.hemiLight.groundColor.setHex(0x3a3530);
      this.hemiLight.intensity = 0.6;
      this.scene.background = new THREE.Color(0xa8b6c1);
      this.scene.fog = new THREE.FogExp2(0xa8b6c1, 0.0035);
      this.scene.environmentIntensity = 1.0;
    }
  }

  public applySettings(s: GameSettings): void {
    this.resolutionScale = Math.max(0.5, Math.min(1.25, s.resolutionScale));
    this.shadowMode = s.shadows;
    this.postProcessMode = s.postProcess;
    this.baseFov = Math.max(55, Math.min(75, s.baseFov));
    this.cameraShakeScale = Math.max(0, Math.min(1, s.cameraShake));

    const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
    this.renderer.setPixelRatio(Math.max(0.5, dpr * this.resolutionScale));
    this.handleResize();

    // Dynamic shadows tier
    if (s.shadows === 'off') {
      this.sunLight.castShadow = false;
      this.renderer.shadowMap.enabled = false;
    } else {
      const sz = s.shadows === 'high' ? 2048 : 1024;
      this.renderer.shadowMap.enabled = true;
      this.sunLight.castShadow = true;
      if (this.sunLight.shadow.mapSize.x !== sz) {
        this.sunLight.shadow.mapSize.set(sz, sz);
        this.sunLight.shadow.map?.dispose();
        this.sunLight.shadow.map = null;
      }
    }

    // Post-processing pass switching (avoids NormalPass + SSAO unless explicitly enabled!)
    const useSsao = s.postProcess === 'ssao';
    const useBloomOnly = s.postProcess === 'bloom';
    this.normalPass.enabled = useSsao;
    this.ssaoBloomPass.enabled = useSsao;
    this.ssaoBloomPass.renderToScreen = useSsao;
    this.bloomOnlyPass.enabled = useBloomOnly;
    this.bloomOnlyPass.renderToScreen = useBloomOnly;

    this.camera.far = s.postProcess === 'off' ? 780 : 900;
    this.camera.updateProjectionMatrix();

    const eff: 'high' | 'low' = s.particles === 'low' && s.postProcess === 'off' ? 'low' : 'high';
    this.effectiveQuality = eff;
    this.onQualityChanged?.(eff);
  }

  public setQualityMode(mode: GraphicsQuality): void {
    this.qualitySetting = mode;
    if (mode === 'high') {
      this.applyEffectiveQuality('high');
    } else if (mode === 'low') {
      this.applyEffectiveQuality('low');
    } else {
      this.applyEffectiveQuality('high');
    }
  }

  public getQualityMode(): GraphicsQuality {
    return this.qualitySetting;
  }

  public getEffectiveQuality(): 'high' | 'low' {
    return this.effectiveQuality;
  }

  public applyEffectiveQuality(q: 'high' | 'low'): void {
    if (this.effectiveQuality === q) return;
    this.effectiveQuality = q;
    if (q === 'low') {
      this.renderer.setPixelRatio(1);
      this.camera.far = 780;
      this.scene.fog = new THREE.FogExp2(0xa8b6c1, 0.004);
      this.sunLight.shadow.mapSize.set(1024, 1024);
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
    } else {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
      this.camera.far = 900;
      this.scene.fog = new THREE.FogExp2(0xa8b6c1, 0.0035);
      this.sunLight.shadow.mapSize.set(2048, 2048);
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
    }
    this.camera.updateProjectionMatrix();
    this.onQualityChanged?.(q);
  }

  public addCameraShake(amount: number): void {
    this.shakeTrauma = Math.min(1.0, this.shakeTrauma + amount);
  }

  public snapChaseCamera(x: number, y: number, z: number, yaw: number): void {
    this.smoothCamYaw = yaw;
    this.camVel.set(0, 0, 0);
    this.currentRoll = 0;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    this.camPos.set(x - fx * 7.2, y + 2.55, z - fz * 7.2);
    this.camLookAt.set(x + fx * 24, y + 1.35, z + fz * 24);
    this.camera.position.copy(this.camPos);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.camLookAt);
  }

  public updateMenuCamera(dt: number): void {
    this.menuOrbitAngle += dt * 0.085;
    const radius = 195;
    const cx = 140;
    const cz = 15;
    this.camera.up.set(0, 1, 0);
    this.camera.position.set(
      cx + Math.cos(this.menuOrbitAngle) * radius,
      72 + Math.sin(this.menuOrbitAngle * 1.3) * 12,
      cz + Math.sin(this.menuOrbitAngle) * radius
    );
    this.camera.lookAt(cx, 10, cz);
    this.updateSunTarget(cx, 6, cz);

    if (Math.abs(this.currentFov - 60) > 0.1) {
      this.currentFov += (60 - this.currentFov) * Math.min(1, dt * 4);
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }
    this.bloomEffect.intensity = 0.25;
  }

  public updateChaseCamera(
    x: number,
    y: number,
    z: number,
    yaw: number,
    vx: number,
    vz: number,
    driftAngle: number,
    speed: number,
    bodyPitch: number,
    bodyRoll: number,
    boostType: 'none' | 'drift' | 'nitro' | 'launch',
    dt: number,
    lookBack = false
  ): void {
    const horizSpeed = Math.hypot(vx, vz);
    let targetYaw = yaw;
    if (horizSpeed > 14) {
      const velYaw = Math.atan2(vx, vz);
      let diff = velYaw - yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      targetYaw = yaw + diff * 0.38;
    }

    let yawDiff = targetYaw - this.smoothCamYaw;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    this.smoothCamYaw += yawDiff * (1 - Math.exp(-8.5 * dt));

    const fx = Math.sin(this.smoothCamYaw);
    const fz = Math.cos(this.smoothCamYaw);
    const rx = -fz;
    const rz = fx;

    const isNitro = boostType === 'nitro';
    const isDriftBoost = boostType === 'drift' || boostType === 'launch';

    // Spring-arm distance reacts to longitudinal acceleration/braking pitch
    const pitchPull = Math.max(-0.55, Math.min(0.65, -bodyPitch * 11));
    const dist = 7.05 + pitchPull + (isNitro ? 0.55 : isDriftBoost ? 0.25 : 0);
    const height = 2.48 + bodyPitch * 1.4;
    const lateralSwing = -driftAngle * 1.85;

    const targetPos = new THREE.Vector3(
      x - fx * dist + rx * lateralSwing,
      y + height,
      z - fz * dist + rz * lateralSwing
    );
    const targetLook = new THREE.Vector3(
      x + fx * 26 + rx * (driftAngle * 3.0),
      y + 1.32 - bodyPitch * 2.2,
      z + fz * 26 + rz * (driftAngle * 3.0)
    );

    // Critically damped spring integration on chase camera arm
    const stiffness = 135;
    const damping = 2 * Math.sqrt(stiffness);
    const dispX = targetPos.x - this.camPos.x;
    const dispY = targetPos.y - this.camPos.y;
    const dispZ = targetPos.z - this.camPos.z;
    this.camVel.x += (dispX * stiffness - this.camVel.x * damping) * dt;
    this.camVel.y += (dispY * stiffness - this.camVel.y * damping) * dt;
    this.camVel.z += (dispZ * stiffness - this.camVel.z * damping) * dt;
    this.camPos.addScaledVector(this.camVel, dt);

    const lookLerp = 1 - Math.exp(-16 * dt);
    this.camLookAt.lerp(targetLook, lookLerp);

    // Dynamic FOV: baseFov -> smoothly up to baseFov + 12 based on vehicle velocity
    const velNorm = Math.max(0, Math.min(1, (Math.abs(speed) - 18) / 72));
    const targetFov = Math.min(
      this.baseFov + 12,
      this.baseFov + velNorm * 10 + (isNitro ? 3.5 : isDriftBoost ? 1.5 : 0)
    );
    this.currentFov += (targetFov - this.currentFov) * Math.min(1, dt * 6.5);
    if (Math.abs(this.camera.fov - this.currentFov) > 0.04) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    // Subtle cornering G-force camera roll
    const targetRoll = -bodyRoll * 0.35;
    this.currentRoll += (targetRoll - this.currentRoll) * Math.min(1, dt * 8);

    // Subtle tarmac micro-vibration + Nitro rumble + impact trauma shake
    let shakeX = 0;
    let shakeY = 0;
    const roadBuzz =
      (Math.max(0, (Math.abs(speed) - 48) / 55) * 0.025 + (isNitro ? 0.045 : 0)) *
      this.cameraShakeScale;
    if (roadBuzz > 0.001) {
      shakeX += (Math.random() * 2 - 1) * roadBuzz;
      shakeY += (Math.random() * 2 - 1) * roadBuzz * 1.2;
    }
    if (this.shakeTrauma > 0.001) {
      const mag = this.shakeTrauma * this.shakeTrauma * 0.78 * this.cameraShakeScale;
      shakeX += (Math.random() * 2 - 1) * mag;
      shakeY += (Math.random() * 2 - 1) * mag;
      this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.3);
    }

    if (lookBack) {
      // Crisp arcade Look-Back camera positioned ahead of hood looking backward!
      const bfx = Math.sin(yaw);
      const bfz = Math.cos(yaw);
      this.camera.position.set(x + bfx * 6.5, y + 2.35, z + bfz * 6.5);
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(x - bfx * 28, y + 1.2, z - bfz * 28);
    } else {
      this.camera.position.set(this.camPos.x + shakeX, this.camPos.y + shakeY, this.camPos.z);
      // Apply subtle horizon roll via camera.up vector
      const sinR = Math.sin(this.currentRoll);
      const cosR = Math.cos(this.currentRoll);
      this.camera.up.set(rx * sinR, cosR, rz * sinR).normalize();
      this.camera.lookAt(this.camLookAt);
    }

    // Keep restrained bloom strictly on sun glints & supersonic exhaust jets
    this.bloomEffect.intensity = isNitro ? 0.34 : 0.25;
  }

  public render(): void {
    if (this.postProcessMode !== 'off') {
      this.renderer.toneMapping = THREE.NoToneMapping;
      this.composer.render();
    } else {
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.render(this.scene, this.camera);
    }
  }

  private handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
  };

  public dispose(): void {
    window.removeEventListener('resize', this.handleResize);
    this.composer.dispose();
    this.envRT?.dispose();
    this.duskEnv?.dispose();
    this.renderer.dispose();
  }
}
