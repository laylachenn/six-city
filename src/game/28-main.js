// Six City — main. One of the game's modules; they load in numbered order (src/game/index.js).
import './27-gigs.js';
import * as THREE from 'three';
import { __gs, __late, later } from './shared.js';
import { $, MAP, PI, TEST, abs, camera, cos, hypot, max, menuShow, min, renderer, rnd, round, scene, sin, stage } from './01-core.js';
import { night, sinE, skyU, stepRain, stepWeather, sun, updateEnv, updateSky } from './02-sky.js';
import { CULL, archOf, facMats, facVar, hsh, landMat, lmMats, pickStyle, plainMat, polyArea, polyCen, solidAt, walkable, waterMat } from './04-world.js';
import { PROPS, composer, SIGCOL, STRM, cellDist, WIND, aoPass, bloom, shafts, bulbMat, clockMat, curbSpot, drawClock, hood, lightState, placeName, poolMat, renderFrame, renderPass, warmShaders, setPR, sigMats, streamTick, updateWorldLights } from './05-landmarks.js';
import { MAXC, TRAFFIC_N, TRAM_N, beamMat, carHitsPeds, carLit, carStatic, cars, collideCars, drive, spawnTraffic, spot, stepTraffic, tickSlots } from './06-cars.js';
import { emit, jobBeacon, peds, placePed, stepCrowd, stepParticles, stepPed, syncPeds } from './07-people.js';
import { G, K, autoLower, msgEl, player, startGame, stepPlayer, toggleCar } from './08-input.js';
import { charsReady } from './09-characters.js';
import * as AR from '../adaptres.js';
import { stepGarage, stepJob, stepPolice, stepWanted, syncCops } from './10-police.js';
import { MISSIONS, MS, SAVE, blistEl, closeBoard, drawTracker, nextStep, openBoard, startMission, stepMission } from './11-missions.js';
import { CUT, stepCut, stepCutPend, stepGivers } from './12-story.js';
import { restoreState, stepLife, stepProperty } from './13-homes.js';
import { DOOR, DOORS, enterInterior, exitInterior, inWalk, stepChop, stepGuards, stepInteriors } from './14-interiors.js';
import { doorHint, nearShop, shopDoor } from './15-casino.js';
import { stepGPS } from './16-map.js';
import { stepAudio, stepRadio } from './17-audio.js';
import { charPreview, openChar, safeSpot, teleportTo } from './18-menu.js';
import { boatStep, stepBoats, stepHarbour, stepRide, syncHarbour } from './19-harbour.js';
import { bikeAfter, stepBikes, syncBikes } from './20-bikes.js';
import { stepTurf, syncGangCaps } from './21-turf.js';
import { stepTTC } from './22-ttc.js';
import { drawHud, drawMinimap } from './23-hud.js';
import { camP, camT, stepCamera, syncCars } from './24-sync.js';
import { ARM, WH, fireWeapon, selectWeapon, stepCombat } from './25-weapons.js';
import { stepPhone, takePhoto } from './26-phone.js';
import { stepGigs } from './27-gigs.js';
later({update:()=>update}); // for earlier modules, read when called

/* ============================== main update ============================== */
__gs.envTimer=99;
function update(dt){
  __gs.dt_=dt;G.frame++;
  G.time=(G.time+dt/30*(sinE<-.1?2.2:1))%24;G.sigT+=dt;skyU.uTime.value+=dt;
  sigMats[0].color.copy(SIGCOL[lightState(0)]);sigMats[1].color.copy(SIGCOL[lightState(1)]);
  // player
  const pc=G.car;
  if(pc){
    let thr=(K.KeyW||K.ArrowUp?1:0)-(K.KeyS||K.ArrowDown?1:0);const st=(K.KeyA||K.ArrowLeft?1:0)-(K.KeyD||K.ArrowRight?1:0);
    if(pc.hp<=0||G.busy)thr=0;pc.thr=thr;
    if(pc.heli)__late.flyHeli(pc,dt);
    else if(pc.boat){drive(pc,thr,st,!!K.Space,dt);boatStep(pc,dt);}
    else if(pc.flat){const T=pc.T,a=T.accel,m=T.maxSpeed,g=T.grip;T.accel*=.6;T.maxSpeed*=.45;T.grip*=.55;drive(pc,thr,st+(rnd()-.5)*.3,!!K.Space,dt);T.accel=a;T.maxSpeed=m;T.grip=g; // shredded tyres
      if(G.focusSpeed>4&&G.frame%3===0)emit(pc.x+(rnd()-.5)*1.6,.15,pc.z+(rnd()-.5)*2.4,(rnd()-.5)*2,1+rnd(),(rnd()-.5)*2,.06,.3,2.6,.9);}
    else drive(pc,thr,st,!!K.Space,dt);if(!pc.boat&&!pc.heli){carStatic(pc);collideCars(pc);carHitsPeds(pc);}if(pc.bike)bikeAfter(pc,dt);
    __gs.FX=pc.x;__gs.FZ=pc.z;G.focusSpeed=hypot(pc.vx,pc.vz);player.x=pc.x;player.z=pc.z;
    if(!pc.boat&&!pc.heli&&pc.slip>4.5&&G.focusSpeed>7&&G.frame%2===0){const fx=sin(pc.th),fz=cos(pc.th);emit(pc.x-fx*1.4+(rnd()-.5)*1.6,.25,pc.z-fz*1.4+(rnd()-.5)*1.6,pc.vx*.2,.6,pc.vz*.2,.5,.9,.95,.3);}
    if(pc.hp<40&&G.frame%(pc.hp<=0?2:5)===0){const fx=sin(pc.th),fz=cos(pc.th);emit(pc.x+fx*1.7,(pc.y||0)+1,pc.z+fz*1.7,pc.vx*.5+(rnd()-.5),1.6+rnd(),pc.vz*.5+(rnd()-.5),.5,1.6,pc.hp<=0?.08:.45,.55);}
  }else if(G.ride)stepRide(dt);
  else if(!G.busy&&!G.menuCam){stepPlayer(dt);__gs.FX=player.x;__gs.FZ=player.z;}
  // other cars
  const outside=!__gs.IN||__gs.IN.real;let nTraffic=0,nTram=0;
  if(outside){
  for(let k=cars.length-1;k>=0;k--){
    const c=cars[k];if(c===pc)continue;
    const d=hypot(c.x-__gs.FX,c.z-__gs.FZ);
    if(c.mode==='traffic'){if((d>340&&!c.keep)||c.ai.dead){cars.splice(k,1);continue;}if(c.T.tram)nTram++;else nTraffic++;stepTraffic(c,dt);if(c.ai.dead){cars.splice(k,1);continue;}}
    else if(c.mode==='police'){if(stepPolice(c,dt)){cars.splice(k,1);continue;}}
    else if(c.mode==='free'){drive(c,0,0,true,dt);carStatic(c);collideCars(c);if(hypot(c.vx,c.vz)<.15&&abs(c.w)<.05){c.vx=c.vz=c.w=0;c.mode='parked';}}
    else if(c.spawned&&d>240&&c!==G.car){cars.splice(k,1);continue;}
    else{c.roll*=.9;c.pitch*=.9;}
  }
  if(nTraffic<TRAFFIC_N&&cars.length<MAXC-8)spawnTraffic(G.frame<5?40:150,300);
  if(nTram<TRAM_N&&G.frame%20===0&&cars.length<MAXC-8)spawnTraffic(G.frame<5?40:160,320,true);
  if(G.frame%20===0)tickSlots();
  stepBoats(dt);stepBikes(dt);__late.stepHelis?.(dt);
  }
  // pedestrians
  for(let k=1;k<peds.length;k++){const p=peds[k];stepPed(p,dt);
    if(outside&&!p.ins&&!p.actor&&!p.gang&&(k+G.frame)%60===0&&hypot(p.x-__gs.FX,p.z-__gs.FZ)>200)placePed(p,70,170);}
  if(CUT)stepCut(dt);
  else if(!G.menuCam){stepWanted(dt);stepJob(dt);stepMission(dt);stepLife(dt);stepGPS(dt);stepGarage(dt);stepChop(dt);stepPhone(dt);stepGivers();stepHarbour(dt);stepProperty(dt);stepTurf(dt);stepTTC(dt);stepGigs(dt);stepCutPend(dt);__late.stepAfter?.(dt);__late.stepRaces?.(dt);__late.stepComp?.(dt);}
  if(G.msgT>0){G.msgT-=dt;if(G.msgT<=0)msgEl.style.opacity=0;}
  if(!CUT)stepCamera(dt);
  // lighting
  __late.stepWinter?.(dt);__late.stepCustody?.(dt);stepWeather(dt);updateSky(G.time);stepRain(dt);
  __gs.envTimer+=dt;if(__gs.envTimer>3){__gs.envTimer=0;updateEnv();}
  sun.target.position.set(camT.x,0,camT.z);sun.position.copy(skyU.uSunDir.value).multiplyScalar(700).add(sun.target.position);
  updateWorldLights(dt);stepInteriors(dt);doorHint();stepGuards(dt);stepCrowd(dt);
  bulbMat.emissiveIntensity=night*4;poolMat.opacity=night*.5;poolMat.visible=night>.03;
  carLit.value.set(.7+night*6,.5+night*3.5);beamMat.opacity=night*.6;
  if(pc&&night>.05){const fx=sin(pc.th),fz=cos(pc.th);spot.intensity=night*140;spot.position.set(pc.x+fx*1.8,pc.y+.9,pc.z+fz*1.8);spot.target.position.set(pc.x+fx*24,0,pc.z+fz*24);}
  else spot.intensity=0;
  WIND.value+=dt;  waterMat.normalMap.offset.x+=dt*.012;waterMat.normalMap.offset.y+=dt*.008;
  jobBeacon.scale.x=jobBeacon.scale.z=1+sin(G.sigT*4)*.08;
  syncCars();syncHarbour();__late.syncHelis?.(dt);__late.syncChute?.(dt);syncBikes();syncPeds();syncCops();syncGangCaps();stepParticles(dt);stepAudio();stepRadio(dt);stepCombat(dt);if(player.punchT>0)player.punchT-=dt;
}

let last=performance.now(),fAcc=0,fN=0,fps=60;__gs.holdRender=false;const ADR=AR.create();
function frame(now){
  requestAnimationFrame(frame);
  const raw=(now-last)/1000;last=now;const dt=min(.05,max(.001,raw));
  fAcc+=raw;fN++;if(fAcc>=.75){fps=round(fN/fAcc);fAcc=0;fN=0;}
  // adaptive resolution (src/adaptres.js): lower when frames are being missed, back up when there's room. Changed rarely:
  // each change rebuilds the post-processing buffers
  if(G.running&&!__gs.prLock){const pr=AR.step(ADR,raw,__gs.pr,__gs.prCap);if(pr!==__gs.pr){__gs.pr=pr;setPR(pr);}
    // and when resolution can't fix it, Auto quality drops a preset (08-input.js)
    if(AR.stuck(ADR)&&autoLower())AR.relieve(ADR);}
  if(G.running&&!G.mapOpen&&!G.boardOpen){update(WH.open?dt*.25:__gs.slow?dt*.4:dt);if(G.frame%8===0)drawTracker();if(G.frame%3===0)drawMinimap();if(G.frame%4===0)drawHud(fps);}
  else if(G.charOpen)charPreview();
  else if(G.menuCam)update(dt);
  if(!__gs.IN||__gs.IN.real)streamTick(camera.position.x,camera.position.z);if(G.frame%30===0&&clockMat)drawClock();
  if(!__gs.holdRender)renderFrame();
  if(G.snap){G.snap=0;takePhoto();}
}
// initial state
restoreState();__gs.FX=player.x;__gs.FZ=player.z;camT.set(player.x,1.6,player.z);
streamTick(__gs.FX,__gs.FZ,true);
updateSky(G.time);updateEnv();
for(let k=0;k<TRAFFIC_N;k++)spawnTraffic(35,260);for(let k=0;k<TRAM_N;k++)spawnTraffic(40,300,true);tickSlots();
syncCars();syncPeds();stepCamera(.016);camera.position.copy(camP);drawHud(60);drawMinimap();
if(TEST){G.running=true;menuShow(false);const m=location.search.match(/time=([\d.]+)/);if(m)G.time=+m[1];if(location.search.includes('drive')){toggleCar();K.KeyW=true;}
  const zm=location.search.match(/zoom=([\d.]+)/);if(zm){__gs.zoomOv=__gs.camDist=+zm[1];__gs.camPitch=.08;player.th=-PI/2;for(let k=1;k<6;k++){const q=peds[k];q.x=player.x-.4+(k%2)*1.1;q.z=player.z+(k-3)*1.05+(k>2?.6:-.6);q.tx=q.x-30;q.tz=q.z;q.th=-PI/2;q.hair=k%5;}}
  if(location.search.includes('run')){K.KeyA=true;K.ShiftLeft=true;}
  const sm=location.search.match(/sim=(\d+)/);if(sm){for(let k=0;k<+sm[1];k++){if(k===+sm[1]-90)K.KeyA=true;update(1/60);}K.KeyA=false;const c=G.car;console.log('SIM',JSON.stringify({car:c&&[c.x|0,c.z|0,c.speed.toFixed(1),c.hp|0],cars:cars.length,traffic:cars.filter(c=>c.mode==='traffic').length,heat:G.heat,job:G.job,player:[player.x|0,player.z|0]}));}}
if(TEST){window.__arm=ARM;window.__sel=selectWeapon;window.__fireW=()=>{ARM.cd=0;fireWeapon();};window.__char=openChar;window.__peds=peds;window.__tele=teleportTo;window.__step=n=>{for(let k=0;k<n;k++)update(1/60);};}
window.__G=G;window.__cars=cars;window.__peds=peds;window.__K=K;
if(TEST){window.__R=renderer;window.__S=scene;window.__cam=camera;window.__info=()=>{renderer.info.autoReset=false;renderer.info.reset();renderFrame();renderer.info.autoReset=true;return JSON.stringify({calls:renderer.info.render.calls,tris:renderer.info.render.triangles,geos:renderer.info.memory.geometries,tex:renderer.info.memory.textures});};}
if(TEST)window.__audit=async()=>{const out=[],wait=ms=>new Promise(r=>setTimeout(r,ms));
  for(const d of DOORS){const r={id:d.id,name:d.name,outWalk:walkable(d.at[0],d.at[1])&&!solidAt(d.at[0],1,d.at[1])};if(__gs.IN)exitInterior(true);G.busy=false;enterInterior(d);await wait(800);
    if(!__gs.IN){r.err='did not enter';out.push(r);continue;}r.spawnWalk=inWalk(__gs.IN.spawn[0],__gs.IN.spawn[1])&&!solidAt(__gs.IN.spawn[0],__gs.IN.floorY+1,__gs.IN.spawn[1]);const ex=__gs.IN.spots.exit;r.exitNear=hypot(__gs.IN.spawn[0]-ex[0],__gs.IN.spawn[1]-ex[1]).toFixed(1);
    r.exitWalk=inWalk(ex[0],ex[1]);r.peds=peds.filter(p=>p.ins).length;r.spots=Object.keys(__gs.IN.spots).join(',');for(const k in __gs.IN.spots){if(k==='exit')continue;const s=__gs.IN.spots[k];if(!inWalk(s[0],s[1]))r.err=(r.err||'')+' spot '+k+' not walkable';}
    for(const l of __gs.IN.loot)if(!inWalk(l.x,l.z+(-1.2))&&!inWalk(l.x,l.z))r.err=(r.err||'')+' loot unreachable';
    exitInterior(true);r.backWalk=walkable(player.x,player.z)&&!solidAt(player.x,1,player.z);out.push(r);}
  const pl=MAP.places.map(p=>{const d=DOORS.find(q=>q.name===p.n||q.name.startsWith(p.n.split(' (')[0]));let x=d?d.at[0]+d.n[0]*2.5:p.c[0],z=d?d.at[1]+d.n[1]*2.5:p.c[1];let s=walkable(x,z)&&!solidAt(x,1,z)?null:curbSpot(x,z,'walk');if(s){x=s.x;z=s.z;}s=safeSpot(x,z);x=s.x;z=s.z;return{n:p.n,ok:walkable(x,z)&&!solidAt(x,1,z),d:s?hypot(s.x-p.c[0],s.z-p.c[1])|0:-1};}).filter(p=>!p.ok);
  return{doors:out,badPlaces:pl};};
// tools/perf.mjs: pin the resolution so numbers compare, then time the update and the render (readPixels waits for the GPU)
if(TEST)window.__perf={lockPR(v){__gs.prLock=true;__gs.pr=v;setPR(v);},
  update(n){const t=performance.now();for(let k=0;k<n;k++)update(1/60);return(performance.now()-t)/n;},
  render(n){const gl=renderer.getContext(),px=new Uint8Array(4);let s=0;for(let k=0;k<n;k++){const t=performance.now();renderFrame();gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px);s+=performance.now()-t;}return s/n;},
  counts(){renderer.info.autoReset=false;renderer.info.reset();renderFrame();renderer.info.autoReset=true;const m=renderer.info.memory;
    let objs=0;scene.traverse(()=>objs++);return{calls:renderer.info.render.calls,tris:renderer.info.render.triangles,geos:m.geometries,tex:m.textures,progs:renderer.info.programs.length,objs,cars:cars.length,peds:peds.length};},
  // GPU time per frame from timer queries (Chrome needs --enable-privileged-webgl-extensions): the game's own rendering is held
  // while n frames are drawn here, one query each; median and 90th percentile in ms, or null without the extension
  gpu(n){return new Promise(res=>{const gl=renderer.getContext(),ext=gl.getExtension('EXT_disjoint_timer_query_webgl2');if(!ext){res(null);return;}
    __gs.holdRender=true;const q=[],out=[];let k=0;
    const f=()=>{for(let i=q.length-1;i>=0;i--){const Q=q[i];if(gl.getQueryParameter(Q,gl.QUERY_RESULT_AVAILABLE)){if(!gl.getParameter(ext.GPU_DISJOINT_EXT))out.push(gl.getQueryParameter(Q,gl.QUERY_RESULT)/1e6);gl.deleteQuery(Q);q.splice(i,1);}}
      if(k<n){const Q=gl.createQuery();gl.beginQuery(ext.TIME_ELAPSED_EXT,Q);renderFrame();gl.endQuery(ext.TIME_ELAPSED_EXT);q.push(Q);k++;requestAnimationFrame(f);}
      else if(q.length)requestAnimationFrame(f);
      else{__gs.holdRender=false;out.sort((a,b)=>a-b);res(out.length?{p50:out[out.length>>1],p90:out[Math.floor(out.length*.9)]}:null);}};
    requestAnimationFrame(f);});},
  // GPU time per pass (npm run perf -- --passes): the whole frame is timed, then timed again with one pass left out, and the
  // difference is that pass's cost. Timing each pass with its own query reads wrong on tile-based GPUs (Apple), which defer work
  // across the frame. Shadows: the shadow map isn't redrawn; ambient occlusion: the plain scene pass draws in place of N8AO.
  // Medians in ms, each mode n frames.
  gpuPasses(n){return new Promise(res=>{const gl=renderer.getContext(),ext=gl.getExtension('EXT_disjoint_timer_query_webgl2');if(!ext){res(null);return;}
    const outP=composer.passes.find(p=>p.constructor.name==='OutputPass'),gradeP=composer.passes.find(p=>p!==shafts&&p.uniforms&&p.uniforms.uT);
    const ao=aoPass&&aoPass.enabled,on=p=>p&&p.enabled;
    const M=[['all',()=>{}],['shadow map',()=>{renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=false;}]];
    if(ao)M.push(['ambient occlusion (N8AO)',()=>{aoPass.enabled=false;renderPass.enabled=true;}]);
    if(on(bloom))M.push(['bloom',()=>{bloom.enabled=false;}]);
    if(on(shafts))M.push(['light shafts',()=>{shafts.enabled=false;}]);
    if(on(gradeP))M.push(['colour grade',()=>{gradeP.enabled=false;}]);
    if(on(outP))M.push(['output (tone map)',()=>{outP.enabled=false;}]);
    // renderFrame re-enables bloom by time of day, so modes are applied around composer.render rather than through it
    const restore=()=>{renderer.shadowMap.autoUpdate=true;if(ao){aoPass.enabled=true;renderPass.enabled=false;}if(outP)outP.enabled=true;if(gradeP)gradeP.enabled=true;shafts.enabled=true;};
    const cr=composer.render.bind(composer),times={},pend=[];let k=0,cur=null;
    composer.render=(...a)=>{const bl=bloom.enabled;M[cur][1]();const Q=gl.createQuery();gl.beginQuery(ext.TIME_ELAPSED_EXT,Q);cr(...a);gl.endQuery(ext.TIME_ELAPSED_EXT);pend.push([M[cur][0],Q]);restore();bloom.enabled=bl;};
    __gs.holdRender=true;
    const f=()=>{for(let i=pend.length-1;i>=0;i--){const[l,Q]=pend[i];if(gl.getQueryParameter(Q,gl.QUERY_RESULT_AVAILABLE)){if(!gl.getParameter(ext.GPU_DISJOINT_EXT))(times[l]=times[l]||[]).push(gl.getQueryParameter(Q,gl.QUERY_RESULT)/1e6);gl.deleteQuery(Q);pend.splice(i,1);}}
      // modes take turns frame by frame, so a drifting clock or a busy moment hits them all alike
      if(k<n*M.length){cur=k%M.length;renderFrame();k++;requestAnimationFrame(f);}
      else if(pend.length)requestAnimationFrame(f);
      else{composer.render=cr;__gs.holdRender=false;const med={};for(const l in times){const a=times[l].sort((x,y)=>x-y);med[l]=a[a.length>>1];}
        const out={total:med.all,passes:{}};for(const[l]of M)if(l!=='all')out.passes[l]=med.all-med[l];res(out);}};
    requestAnimationFrame(f);});},
  stream(x,z){streamTick(x,z,true);},
  get pr(){return __gs.pr;},get car(){return!!G.car;},get IN(){return __gs.IN&&__gs.IN.name;},
  // where this frame's triangles go: by pass (switching each off in turn), then the main view by material
  tris(){const R=renderer.info.render,P=this,frame=()=>P.counts(),A=frame(),all=A.tris;
    renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=false;const NS=frame(),noShadow=NS.tris;renderer.shadowMap.autoUpdate=true;
    let NA=A;if(aoPass&&aoPass.enabled){aoPass.enabled=false;renderPass.enabled=true;NA=frame();aoPass.enabled=true;renderPass.enabled=false;}const noAO=NA.tris;
    camera.updateMatrixWorld();const fr=new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    const by=new Map(),c=new THREE.Vector3(),sp=new THREE.Sphere();let main=0;
    scene.traverseVisible(o=>{if(!(o.isMesh||o.isLine||o.isPoints)||!o.geometry)return;const g=o.geometry,inst=o.isInstancedMesh?o.count:1;if(!inst)return;
      if(o.frustumCulled){if(o.isInstancedMesh&&!o.boundingSphere)o.computeBoundingSphere();const b=o.boundingSphere||(g.boundingSphere||g.computeBoundingSphere(),g.boundingSphere);sp.copy(b).applyMatrix4(o.matrixWorld);if(!fr.intersectsSphere(sp))return;}
      const nc=Array.isArray(o.material)&&g.groups.length?g.groups.length:1,per=Math.round(Math.min(g.index?g.index.count:g.attributes.position.count,g.drawRange.count)/(o.isMesh?3:2)),t=per*inst;
      const ms=Array.isArray(o.material)?o.material:[o.material],m=ms[0];if(m.colorWrite===false)return; // shadow-only stand-ins
      main+=t;      const k=m.uuid+(o.isInstancedMesh?'|'+per:'');let e=by.get(k);
      const what=facMats.includes(m)||Object.values(facVar).includes(m)?'facade':Object.values(lmMats).includes(m)?'landmark':m===plainMat?'plain walls':m===landMat?'ground':m===waterMat?'water':m.type.replace('Material','');
      if(!e)by.set(k,e={mat:what+(m.name?' '+m.name:''),obj:o.isSkinnedMesh?'skinned':o.isInstancedMesh?'instanced':o.type,per,layer:o.renderOrder,col:m.color?'#'+m.color.getHexString():'',map:m.map&&m.map.image?m.map.image.width+'px':'',shadow:o.castShadow,objs:0,inst:0,tris:0,calls:0,d:0});
      e.objs++;e.calls+=nc;e.inst+=inst;e.tris+=t;if(!o.frustumCulled){const b=o.boundingSphere||(g.boundingSphere||g.computeBoundingSphere(),g.boundingSphere);sp.copy(b).applyMatrix4(o.matrixWorld);}
      e.d+=hypot(sp.center.x-camera.position.x,sp.center.z-camera.position.z)*t;e.r=Math.max(e.r||0,sp.radius|0);if(!e.at)e.at=[sp.center.x|0,sp.center.z|0];});
    // what the shadow map draws: casters inside the sun's shadow camera, by material
    const sc=sun.shadow.camera;sc.updateMatrixWorld();const sf=new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(sc.projectionMatrix,sc.matrixWorldInverse));
    const sby=new Map();scene.traverseVisible(o=>{if(!o.isMesh||!o.castShadow||!o.geometry)return;const g=o.geometry,inst=o.isInstancedMesh?o.count:1;if(!inst)return;
      if(o.frustumCulled){if(o.isInstancedMesh&&!o.boundingSphere)o.computeBoundingSphere();const b=o.boundingSphere||(g.boundingSphere||g.computeBoundingSphere(),g.boundingSphere);sp.copy(b).applyMatrix4(o.matrixWorld);if(!sf.intersectsSphere(sp))return;}else{const b=g.boundingSphere||(g.computeBoundingSphere(),g.boundingSphere);sp.copy(b).applyMatrix4(o.matrixWorld);}
      const m=Array.isArray(o.material)?o.material[0]:o.material,per=Math.round(Math.min(g.index?g.index.count:g.attributes.position.count,g.drawRange.count)/3),k=m.uuid+'|'+per;let e=sby.get(k);
      const what=facMats.includes(m)||Object.values(facVar).includes(m)?'facade':Object.values(lmMats).includes(m)?'landmark':m===plainMat?'plain walls':m.type.replace('Material','')+(m.name?' '+m.name:'');
      if(!e)sby.set(k,e={mat:what,obj:o.isSkinnedMesh?'skinned':o.isInstancedMesh?'instanced':o.type,per,objs:0,inst:0,tris:0,col:m.color?'#'+m.color.getHexString():'',r:0,at:[sp.center.x|0,sp.center.z|0],cull:o.frustumCulled});
      e.objs++;e.inst+=inst;e.tris+=per*inst;e.r=Math.max(e.r,sp.radius|0);});
    const shadowTop=[...sby.values()].sort((a,b)=>b.tris-a.tris).slice(0,20);
    const top=[...by.values()].sort((a,b)=>b.tris-a.tris).slice(0,25).map(e=>({...e,d:Math.round(e.d/e.tris)}));
    const topCalls=[...by.values()].sort((a,b)=>b.calls-a.calls).slice(0,25).map(e=>({...e,d:Math.round(e.d/Math.max(e.tris,1))}));
    // building tiles on screen: tower (1 km) or normal (400 m) tiles, detail level, distance band, and how much of it casts shadows
    const tiles={};for(const cl of STRM.list){if(cl.lod<0)continue;const d=cellDist(cl,camera.position.x,camera.position.z),band=d<600?'<600m':d<1450?'600m-1.45km':d<3000?'1.45-3km':'3km+';
      for(const o of cl.meshes){if(!o.visible||!o.geometry)continue;const b=o.geometry.boundingSphere||(o.geometry.computeBoundingSphere(),o.geometry.boundingSphere);sp.copy(b).applyMatrix4(o.matrixWorld);if(!fr.intersectsSphere(sp))continue;
        const g=o.geometry,t=Math.round((g.index?g.index.count:g.attributes.position.count)/3),key=(cl.tall?'tower':'normal')+' lod'+cl.lod+' '+band,e=tiles[key]||(tiles[key]={tris:0,shadow:0,plain:0});
        e.tris+=t;if(o.castShadow)e.shadow+=t;if(o.material===plainMat)e.plain+=t;}}
    const cats={},ccats={};let mainCalls=0;for(const e of by.values()){const c=e.mat+(e.obj==='instanced'?' (instanced)':'');cats[c]=(cats[c]||0)+e.tris;ccats[c]=(ccats[c]||0)+e.calls;mainCalls+=e.calls;}
    return{all,shadow:all-noShadow,ao:all-noAO,main,top,cats,tiles,shadowTop,calls:{all:A.calls,shadow:A.calls-NS.calls,ao:A.calls-NA.calls,main:mainCalls,cats:ccats,top:topCalls}};}};
if(TEST)window.__prof={get sinE(){return sinE;},get night(){return night;},scene,get landMat(){return landMat;},CULL,aoPass,renderPass,bloom,shafts,facMats,facVar,lmMats,plainMat,setPR,renderOnce:renderFrame};
if(TEST)window.__front=()=>{let n=0,ok=0;for(const c of STRM.list){if(c.lod!==1||!c.shops)continue;for(const s of c.shops){for(const t of[.1,.5,.9]){n++;player.x=s.ax+(s.bx-s.ax)*t+s.nx*1.4;player.z=s.az+(s.bz-s.az)*t+s.nz*1.4;const q=nearShop();if(q&&q.n===s.n)ok++;}}}return ok+'/'+n;};
if(TEST)window.__props=()=>{const out=[];scene.traverse(o=>{if(o.isInstancedMesh&&PROPS&&Object.values(PROPS).some(p=>p.geo===o.geometry)&&o.count){const m=new THREE.Matrix4();o.getMatrixAt(0,m);const v=new THREE.Vector3().setFromMatrixPosition(m);out.push([Object.keys(PROPS).find(k=>PROPS[k].geo===o.geometry),v.x|0,v.z|0]);}});return out.slice(0,40);};
if(TEST)window.__dbg={STRM,enterInterior,shopDoor,get ARM(){return ARM;},get MS(){return MS;},get IN(){return __gs.IN;},player,DOOR,nextStep,startMission,MISSIONS,SAVE,G,peds,interact:()=>__gs.interact(),stepFrames:n=>{for(let k=0;k<n;k++)update(1/60);}};
if(TEST){window.__enter=id=>{if(__gs.IN)exitInterior(true);G.busy=false;enterInterior(DOOR[id]);};window.__exit=()=>exitInterior(true);window.__IN=()=>__gs.IN&&{name:__gs.IN.name,ox:__gs.IN.ox,oz:__gs.IN.oz,spots:__gs.IN.spots,alarm:__gs.IN.alarm};window.__doors=()=>DOORS.map(d=>[d.id,d.at.map(Math.round)]);
  window.__cam=(yaw,pitch,dist,lx,lz)=>{if(lx!==undefined&&__gs.IN){player.x=__gs.IN.ox+lx;player.z=__gs.IN.oz+lz;__gs.FX=player.x;__gs.FZ=player.z;camT.set(__gs.FX,__gs.IN.floorY+1.6,__gs.FZ);}__gs.camYaw=yaw;__gs.camPitch=pitch;__gs.zoomOv=__gs.camDist=dist;G.noOcc=dist>12;__gs.lastMouse=performance.now()+1e9;};window.__board=()=>{openBoard();return blistEl.innerText.slice(0,400);};window.__closeBoard=()=>closeBoard(true);window.__MS=()=>MS&&{id:MS.def.id,i:MS.i,text:MS.def.steps[MS.i].text(MS)};}
if(TEST)window.__style=(x,z,rad=45)=>MAP.vols.filter(v=>{const c=polyCen(v.p);return hypot(c[0]-x,c[1]-z)<rad;}).map(v=>{const ar=abs(polyArea(v.p)),[cx,cz]=polyCen(v.p),arch=archOf(v,v.p,ar,cx,cz);return{c:[cx|0,cz|0],k:v.k,h:v.h,b:v.b,m:v.m,col:v.col,lv:v.lv,arch,st:pickStyle(v,ar,hsh(cx,cz),arch).slice(0,3).map(q=>q&&q.isColor?'tint':q)};});
if(TEST)window.__mv=(x,z)=>{player.x=x;player.z=z;__gs.FX=x;__gs.FZ=z;camT.set(x,1.6,z);__gs.lastMouse=performance.now()+1e9;};
if(TEST)window.__tp=(x,z,yaw,pitch,dist,th)=>{if(th!==undefined)player.th=th;if(G.car){G.car.x=x;G.car.z=z;}player.x=x;player.z=z;__gs.FX=x;__gs.FZ=z;__gs.camYaw=yaw;__gs.camPitch=pitch;__gs.zoomOv=__gs.camDist=dist;G.noOcc=dist>40;camT.set(x,1.6,z);streamTick(x,z,true);for(const p of peds)if(p!==player)placePed(p,8,120);__gs.lastMouse=performance.now()+1e9;return placeName(x,z)+' / '+hood(x,z);};
if(!TEST){await stage(.96,'Warming up');try{await warmShaders();}catch(e){console.warn('shader warm-up failed',e);}
  G.menuCam=!G.started;G.ready=true;window.__bootDone=true;window.__boot(1,'');$('start').classList.add('ready');
  for(const id of['mChar','mJobs','mMap','mSaves'])$(id).disabled=false;$('go').classList.remove('wait');$('goL').textContent=SAVE.state?'Continue':'Play';
  requestAnimationFrame(()=>requestAnimationFrame(()=>$('start').classList.add('live')));
  if(window.__wantPlay)startGame();}
requestAnimationFrame(frame);
if(TEST){await charsReady;__gs.holdRender=false;renderFrame();}
