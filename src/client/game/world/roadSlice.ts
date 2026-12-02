import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import type { NeonTrack } from '../../../shared/track.js';
import { WET_SURFACE_GLSL } from './surfaceMath.js';

export class RoadSlice {
  public readonly group = new THREE.Group();
  private readonly reflector: Reflector;
  private readonly reflectionMaterial: THREE.ShaderMaterial;
  private highQuality = true;
  private dusk = false;
  private wetness = 1;
  private readonly lamps: THREE.PointLight[] = [];

  constructor(track: NeonTrack) {
    // Harbor's first 170m are flat. Limit the planar reflection to that flat deck.
    const reflectionShader = {
      uniforms: { color: { value: new THREE.Color(0xffffff) }, tDiffuse: { value: null },
        textureMatrix: { value: new THREE.Matrix4() }, uWetness: { value: 1 } },
      vertexShader: `uniform mat4 textureMatrix; varying vec4 vProjected; varying vec3 vWorld;
        void main(){vProjected=textureMatrix*vec4(position,1.0);vWorld=(modelMatrix*vec4(position,1.0)).xyz;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
      fragmentShader: `uniform sampler2D tDiffuse; uniform float uWetness; varying vec4 vProjected; varying vec3 vWorld;
        ${WET_SURFACE_GLSL}
        void main(){
          vec2 uv=vProjected.xy/vProjected.w;
          float grain=roadNoise(vWorld.xz*18.0)-0.5;
          uv += vec2(grain,grain*0.3)*0.0016;
          vec3 reflected=(texture2D(tDiffuse,uv+vec2(0.0012,0)).rgb+texture2D(tDiffuse,uv-vec2(0.0012,0)).rgb
            +texture2D(tDiffuse,uv+vec2(0,0.0012)).rgb+texture2D(tDiffuse,uv-vec2(0,0.0012)).rgb)*0.25;
          float edge=smoothstep(-140.0,-125.0,vWorld.z)*(1.0-smoothstep(5.0,20.0,vWorld.z));
          float facing=1.0-max(0.0,normalize(cameraPosition-vWorld).y);
          float alpha=roadWater(vWorld.xz)*edge*uWetness*(0.04+0.28*pow(facing,3.0));
          gl_FragColor=vec4(reflected,alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    };
    this.reflector = new Reflector(new THREE.PlaneGeometry(track.halfWidth*2-2,160), {
      textureWidth: 512, textureHeight: 512, multisample: 0, clipBias: 0.003, shader: reflectionShader,
    });
    this.reflector.rotation.x = -Math.PI / 2;
    this.reflector.position.set(0.5,0.006,-60);
    this.reflectionMaterial=this.reflector.material as THREE.ShaderMaterial;
    this.reflectionMaterial.transparent = true;
    this.reflectionMaterial.depthWrite = false;
    this.reflector.renderOrder = 1;
    this.group.add(this.reflector);

    for (const [index,s] of [65,112,162].entries()) {
      const frame = track.sampleAtS(s);
      const gate = new THREE.Group();
      gate.position.set(frame.x,frame.y,frame.z);
      gate.rotation.y = frame.yaw;
      const color = index === 1 ? 0xff30be : 0x28dbff;
      const glow = new THREE.MeshStandardMaterial({ color: 0x11151b, emissive: color, emissiveIntensity: 5.5 });
      const steel = new THREE.MeshStandardMaterial({ color:0x252a30,metalness:0.75,roughness:0.4 });
      for (const side of [-1,1]) {
        const foot = new THREE.Mesh(new THREE.BoxGeometry(1.1,0.65,1.8),steel);
        foot.position.set(side*(track.halfWidth+1),0.325,0); gate.add(foot);
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.2,8.3,0.2),glow);
        post.position.set(side*(track.halfWidth+1),4.5,0); gate.add(post);
      }
      const top = new THREE.Mesh(new THREE.BoxGeometry(track.halfWidth*2+2,0.16,0.18),glow);
      top.position.y=8.65; gate.add(top);
      const light = new THREE.PointLight(color,12,34,2);
      light.position.set(0,6,0); gate.add(light); this.lamps.push(light);
      this.group.add(gate);
    }
    for (let s=20; s<205; s+=32) {
      const frame=track.sampleAtS(s);
      for(const side of [-1,1]) {
        const pole = new THREE.Group();
        pole.position.set(frame.x+frame.rx*side*(track.halfWidth+1.7),frame.y,frame.z+frame.rz*side*(track.halfWidth+1.7));
        pole.rotation.y=frame.yaw;
        const metal=new THREE.MeshStandardMaterial({color:0x454c53,metalness:0.7,roughness:0.45});
        const stem=new THREE.Mesh(new THREE.CylinderGeometry(0.075,0.12,7,8),metal);stem.position.y=3.5;pole.add(stem);
        const arm=new THREE.Mesh(new THREE.BoxGeometry(2.4,0.1,0.12),metal);arm.position.set(side*1.1,6.9,0);pole.add(arm);
        const bulb=new THREE.Mesh(new THREE.BoxGeometry(0.7,0.07,0.3),new THREE.MeshStandardMaterial({color:0xffce86,emissive:0xffb955,emissiveIntensity:4}));
        bulb.position.set(side*2.1,6.82,0);pole.add(bulb);
        // Pool lights only at alternating fixtures; no shadow maps per lamp.
        if(side===1){const light=new THREE.PointLight(0xffbc77,28,27,2);light.position.copy(bulb.position);pole.add(light);this.lamps.push(light);}
        this.group.add(pole);
      }
    }
  }

  public setMood(dusk: boolean): void { this.dusk=dusk; for(const lamp of this.lamps)lamp.visible=dusk; }
  public setWetness(value: number): void { this.wetness=value;this.reflectionMaterial.uniforms.uWetness.value=value; }
  public setQuality(high: boolean): void { this.highQuality=high; }
  public update(camera?: THREE.Vector3): void {
    this.reflector.visible=this.highQuality&&this.dusk&&this.wetness>0&&(!camera||Math.hypot(camera.x,camera.z+60)<220);
  }
}
