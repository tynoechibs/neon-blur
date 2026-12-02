import { getTrack } from '../shared/track.js';
import { SceneManager } from './game/sceneManager.js';
import { TrackBuilder } from './game/trackBuilder.js';
import { DEFAULT_SETTINGS } from './game/settings.js';

const track=getTrack('harbor_expressway');
const container=document.getElementById('view')!;
const scene=new SceneManager(container);
const world=new TrackBuilder(track);
scene.scene.add(world.group);
scene.applySettings({...DEFAULT_SETTINGS,resolutionScale:1,shadows:'high',postProcess:'bloom'});
scene.setLightingMood('overcast_dusk');world.setLightingMood('overcast_dusk');
const slider=document.getElementById('distance') as HTMLInputElement;
let view='drive',wet=true,dusk=true,moving=false,reflection=true;
let cityMotion=true;
for(const button of document.querySelectorAll<HTMLButtonElement>('[data-view]'))button.onclick=()=>{
  view=button.dataset.view!;
  for(const other of document.querySelectorAll('[data-view]'))other.setAttribute('aria-pressed',String(other===button));
};
function toggle(id:string,action:()=>boolean,on:string,off:string):void {
  const button=document.getElementById(id) as HTMLButtonElement;
  button.onclick=()=>{const active=action();button.setAttribute('aria-pressed',String(active));button.textContent=active?on:off;};
}
toggle('weather',()=>{wet=!wet;world.setRoadWetness(wet?1:0);return wet;},'Wet road','Dry road');
toggle('time',()=>{dusk=!dusk;const mood=dusk?'overcast_dusk':'golden_hour';scene.setLightingMood(mood);world.setLightingMood(mood);return dusk;},'Dusk','Golden hour');
toggle('motion',()=>moving=!moving,'Stop driving','Auto drive');
toggle('reflections',()=>{reflection=!reflection;world.setRoadReflections(reflection);return reflection;},'Reflections on','Reflections off');
toggle('life',()=>{cityMotion=!cityMotion;world.setCityMotion(cityMotion);return cityMotion;},'City motion on','City motion off');
let previous=performance.now(),frames=0,sampleTime=previous;
function frame(now:number):void {
  const dt=Math.min(0.05,(now-previous)/1000);previous=now;
  if(moving)slider.value=String(18+(Number(slider.value)-18+dt*18)%172);
  const s=Number(slider.value),f=track.sampleAtS(s),ahead=track.sampleAtS(s+55);
  if(view==='surface'){
    scene.camera.position.set(f.x+4,f.y+0.55,f.z);
    scene.camera.lookAt(f.x+2,f.y,f.z+8);
  }else if(view==='city'){
    scene.camera.position.set(f.x+track.halfWidth-1,f.y+2.1,f.z);
    scene.camera.lookAt(f.x+track.halfWidth+10,f.y+3.2,f.z+19);
  }else if(view==='barrier'){
    scene.camera.position.set(f.x+track.halfWidth-3,f.y+1.1,f.z);
    scene.camera.lookAt(f.x+track.halfWidth+0.5,f.y+0.65,f.z+13);
  }else{
    scene.camera.position.set(f.x,f.y+1.65,f.z);
    scene.camera.lookAt(ahead.x,ahead.y+1.25,ahead.z);
  }
  scene.updateSunTarget(f.x,f.y,f.z);
  world.update(dt,0,false,scene.camera.position);
  try{scene.render();}catch(error){const note=document.getElementById('error')!;note.style.display='block';note.textContent='Preview rendering failed. See the browser console for details.';console.error(error);return;}
  frames++;
  if(now-sampleTime>1000){document.getElementById('fps')!.textContent=`${Math.round(frames*1000/(now-sampleTime))} FPS`;frames=0;sampleTime=now;}
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.addEventListener('pagehide',()=>scene.dispose(),{once:true});
