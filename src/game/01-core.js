// Six City — core. One of the game's modules; they load in numbered order (src/game/index.js).
import * as THREE from 'three';
import { __gs, __late } from './shared.js';
import { startFacades } from '../facades.js';
import { unpack } from '../mapcodec.js';

const GFX=(()=>{const m=location.search.match(/gfx=(\w+)/);if(m)return m[1];try{return localStorage.getItem('sixcity-gfx')||'classic';}catch(e){return 'classic';}})();
// the building facade textures start drawing in background workers now, while everything else downloads and builds (src/facades.js)
const FACADES=startFacades(GFX==='real');

let N8AOPass=null;try{({N8AOPass}=await import('n8ao'));}catch(e){console.warn('ambient occlusion unavailable',e);} // optional: the game runs without it

/* ============================== utils ============================== */
const {sin,cos,abs,min,max,sqrt,floor,ceil,PI,atan2,exp,sign,hypot,round} = Math;
const clamp=(v,a,b)=>v<a?a:v>b?b:v, lerp=(a,b,t)=>a+(b-a)*t;
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)};
function cv(w,h){const c=document.createElement('canvas');c.width=w;c.height=h||w;return c;}
const wrap=a=>{a=(a+PI)%(2*PI);if(a<0)a+=2*PI;return a-PI};
function mkRng(seed){return()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
const R=mkRng(20261), rr=(a,b)=>a+R()*(b-a), ri=(a,b)=>floor(rr(a,b+1)), pick=a=>a[floor(R()*a.length)];
const rnd=Math.random, rpick=a=>a[floor(rnd()*a.length)];
const C3=(r,g,b)=>new THREE.Color(r,g,b);
const $=id=>document.getElementById(id);
const TEST=location.search.includes('test');
const menuShow=on=>document.body.classList.toggle('menu',on);
// loading progress: hand the main thread back to the browser between build stages so the menu keeps painting
const yieldNow=()=>new Promise(r=>{const c=new MessageChannel();c.port1.onmessage=()=>r();c.port2.postMessage(0);});
async function stage(p,label){window.__boot?.(p,label);if(!document.hidden)await new Promise(r=>{requestAnimationFrame(()=>r());setTimeout(r,100);});await yieldNow();}
await stage(.08,'Fetching the map');

/* ============================== map data (OpenStreetMap, ODbL) ============================== */
// assets/toronto.bin is the map JSON packed by src/mapcodec.js and gzipped (tools/build-map.mjs). A server that sent it with
// Content-Encoding: gzip has already unzipped it, so look at the first bytes before unzipping
const gunzip=async b=>b[0]===0x1f&&b[1]===0x8b?new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()):b;
let MAP;
// assets/bake.bin (tools/bake.mjs): the answers to slow tests in some build steps, worked out ahead of time. Optional: without it, or when it was
// baked for another map, every step tests here as usual. ?bake runs every test and keeps the answers in window.__bake
const QS=new URLSearchParams(location.search),BAKING=QS.has('bake'),BAKECHECK=QS.has('bakecheck'); // ?bakecheck: build every step here and compare it with the bake (tools/bake.mjs --check)
const bakeLoad=BAKING?Promise.resolve(null):fetch('assets/bake.bin').then(async r=>r.ok?unpack(await gunzip(new Uint8Array(await r.arrayBuffer()))):null).catch(()=>null);
try{const r=await fetch('assets/toronto.bin');if(!r.ok)throw new Error(r.status);MAP=unpack(await gunzip(new Uint8Array(await r.arrayBuffer())));}
catch(e){$('err').textContent='Could not load the Toronto map data. Start the local server in the game folder (python3 -m http.server 8765) and open http://127.0.0.1:8765';throw e;}
let BAKE=await bakeLoad;
if(BAKE&&BAKE.map!==MAP.id){console.warn('assets/bake.bin is for another map: building everything here (run node tools/bake.mjs)');BAKE=null;}
if(BAKING)window.__bake={map:MAP.id,steps:{}};
if(BAKECHECK)window.__bakeCheck={};
// A build step whose slow checks can come from the bake. run(T) is the step itself; every slow yes/no test in it goes through
// T(()=>test). Building here, T runs the test (and ?bake keeps the answers); from the bake, T hands back the baked answers in
// order, so the step makes the same things (same random draws, same collision circles) without testing. v: bump it whenever the
// tests a step makes change (which, how many or in what order), so an old bake is not used
const BAKE_MS=window.__bakeMs={}; // how long each step took at this load
function bakeStep(name,v,run){const t0=performance.now();try{bakeStep1(name,v,run);}finally{BAKE_MS[name]=performance.now()-t0;}}
function bakeStep1(name,v,run){
  const b=BAKE&&BAKE.steps[name];
  if(b&&b.v===v&&!BAKECHECK){ // the answers, 7 to a number (small numbers pack best)
    const W=b.bits;let i=0,used=0;run(()=>{const w=W[(i/7)|0],r=((w>>(i%7))&1)===1;i++;used++;return r;});
    if(used!==b.n)console.warn(`bake step '${name}' read ${used} answers, ${b.n} baked`);return;}
  if(BAKE&&!BAKECHECK)console.warn(`assets/bake.bin has no '${name}' v${v}: building it here (run node tools/bake.mjs)`);
  const W=[];let n=0;run(f=>{const r=!!f();if(n%7===0)W.push(0);if(r)W[W.length-1]|=1<<(n%7);n++;return r;});
  if(BAKING)window.__bake.steps[name]={v,n,bits:W};
  if(BAKECHECK)window.__bakeCheck[name]=!b?'not in the bake':b.v!==v?`baked as v${b.v}, the code is v${v}`:b.n!==n||JSON.stringify(b.bits)!==JSON.stringify(W)?'the answers differ from the bake':'ok';}
const PLAY=MAP.play, CURB=0, NODES=MAP.nodes, EDGES=MAP.edges;
__gs.IN=null; // the interior you're in (see interiors)
__gs.ISLE_ON=false; // set once the island grid exists (the islands' ground is 45 cm up, like their mesh)
const groundH=(x,z)=>__gs.IN&&(!__gs.IN.real||hypot(x-__gs.IN.ox,z-__gs.IN.oz)<22)?__gs.IN.floorY:(__gs.ISLE_ON&&z>1600&&__late.onIsland(x,z)?.45:0); // the CN Tower deck only lifts what's inside the pod

/* ============================== renderer ============================== */
const canvas=$('gl');
const renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
renderer.outputColorSpace=THREE.SRGBColorSpace;
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=THREE.PCFSoftShadowMap;
const QUAL=[{name:'Low',pr:1,shadow:0},{name:'Medium',pr:1.25,shadow:1024},{name:'High',pr:2,shadow:3072}];
// graphics quality: 'auto' (the default: starts High and steps down on its own when the game can't keep up, src/game/08-input.js)
// or a fixed Low/Medium/High picked on the menu. Kept in this browser; Auto remembers the level it settled on. Tests always run High.
__gs.qMode='auto';__gs.qual=2;
if(!TEST)try{const m=localStorage.getItem('sixcity-quality');if(['0','1','2'].includes(m)){__gs.qMode='fixed';__gs.qual=+m;}
  else{const a=localStorage.getItem('sixcity-quality-auto');if(['0','1','2'].includes(a))__gs.qual=+a;}}catch(e){}
__gs.prCap=min(devicePixelRatio,QUAL[__gs.qual].pr);__gs.pr=min(__gs.prCap,1.5);
renderer.setPixelRatio(__gs.pr);
renderer.setSize(innerWidth,innerHeight,false);
const scene=new THREE.Scene();
scene.fog=new THREE.FogExp2(0x9fb8d8,0.0005);
const camera=new THREE.PerspectiveCamera(60,innerWidth/innerHeight,0.4,9000);
addEventListener('resize',()=>{renderer.setSize(innerWidth,innerHeight,false);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix()});
const MAXANISO=renderer.capabilities.getMaxAnisotropy();
/* ============================== atmosphere: height fog with sun glow (aerial perspective) + rain-wet streets, in every built-in material ==============================
   Three float arrays are shared by reference by every material (UniformsUtils.clone keeps typed arrays as-is), so one write a frame reaches all of them.
   uAtA = sun direction xyz, haze scale height · uAtB = wetness, rain, daylight, overcast · uAtC = sun glow colour rgb, glow strength
   uAtD = the season (src/winter.js): snow on the ground, slush on the roads, leaves gone, leaves turned
   uAtE = skylight (diffuse) strength, cloud cover, cloud drift time (s), cloud shadow strength (src/game/02-sky.js) · uAtCloud: the cloud noise */
const ATM={A:new Float32Array([0,1,0,70]),B:new Float32Array(4),C:new Float32Array(4),D:new Float32Array(4),E:new Float32Array([1,.36,0,0])};
// cloud shadows: a tileable value-noise texture (3 octaves, its own hash so the seeded random stream is untouched), sampled where the
// sun's ray from each lit point meets a cloud layer 1.5 km up
const CLOUDTEX=(()=>{const S=128,d=new Uint8Array(S*S*4),h=(x,y,P)=>{x=((x%P)+P)%P;y=((y%P)+P)%P;let n=(x*374761393+y*668265263+P*1442695041)|0;n=Math.imul(n^(n>>>13),1274126177);return((n^(n>>>16))>>>0)/4294967296;};
  for(let y=0;y<S;y++)for(let x=0;x<S;x++){let v=0,a=.55;for(const P of[6,12,24]){const fx=x/S*P,fy=y/S*P,ix=Math.floor(fx),iy=Math.floor(fy),u=fx-ix,w=fy-iy,su=u*u*(3-2*u),sw=w*w*(3-2*w);
    v+=a*((h(ix,iy,P)*(1-su)+h(ix+1,iy,P)*su)*(1-sw)+(h(ix,iy+1,P)*(1-su)+h(ix+1,iy+1,P)*su)*sw);a*=.5;}const b=Math.round(Math.min(1,v/.9625)*255),i=(y*S+x)*4;d[i]=d[i+1]=d[i+2]=b;d[i+3]=255;}
  const t=new THREE.DataTexture(d,S,S);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;t.generateMipmaps=true;t.needsUpdate=true;return t;})();
for(const k of['standard','physical','basic','lambert','phong','toon','matcap','points','sprite'])if(THREE.ShaderLib[k])Object.assign(THREE.ShaderLib[k].uniforms,{uAtA:{value:ATM.A},uAtB:{value:ATM.B},uAtC:{value:ATM.C},uAtD:{value:ATM.D},uAtE:{value:ATM.E},uAtCloud:{value:CLOUDTEX}});
{const SC=THREE.ShaderChunk;
SC.fog_pars_vertex='#ifdef USE_FOG\nvarying float vFogDepth;varying vec3 vFogW;\n#endif';
SC.fog_vertex='#ifdef USE_FOG\nvFogDepth=-mvPosition.z;vFogW=transpose(mat3(viewMatrix))*(mvPosition.xyz-viewMatrix[3].xyz);\n#endif';
SC.fog_pars_fragment=`#ifdef USE_FOG
uniform vec3 fogColor;varying float vFogDepth;varying vec3 vFogW;uniform vec4 uAtA,uAtB,uAtC,uAtD,uAtE;uniform sampler2D uAtCloud;
#ifdef FOG_EXP2
uniform float fogDensity;
#else
uniform float fogNear;uniform float fogFar;
#endif
float atmH(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float atmN(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(atmH(i),atmH(i+vec2(1,0)),f.x),mix(atmH(i+vec2(0,1)),atmH(i+vec2(1,1)),f.x),f.y);}
// sunlight let through the clouds at world point p: follow the sun up to the cloud layer, read the drifting noise there
float cloudSh(vec3 p){if(uAtE.w<.001)return 1.;vec3 L=uAtA.xyz;vec2 q=(p.xz+L.xz*(1500.-p.y)/max(L.y,.1))/2400.+uAtE.z*vec2(.0034,.0012);
 float n=(texture2D(uAtCloud,q).r*.7+texture2D(uAtCloud,q*2.3+.37).r*.3-.55)*2.4+.5,t=.5+(.5-uAtE.y)*.9; // stretched: the octaves average toward the middle
 return 1.-uAtE.w*smoothstep(t-.07,t+.07,n);} // about the cloud cover's share of the ground is in shade
#endif`;
// the sky's reflection map lights everything twice: as diffuse skylight (scaled by uAtE.x: about half in full sun, src/game/02-sky.js)
// and as reflections, which stay at full strength (a mirror image of the sky is as bright as the sky); clouds pass over the sun
SC.lights_fragment_maps=SC.lights_fragment_maps.replace('iblIrradiance += getIBLIrradiance( geometryNormal );',`#ifdef USE_FOG
		iblIrradiance += getIBLIrradiance( geometryNormal )*uAtE.x;
		#else
		iblIrradiance += getIBLIrradiance( geometryNormal );
		#endif`);
SC.lights_fragment_begin=SC.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );',`getDirectionalLightInfo( directionalLight, directLight );
		#ifdef USE_FOG
		directLight.color*=cloudSh(vFogW);
		#endif`);
SC.fog_fragment=`#ifdef USE_FOG
{vec3 fd=vFogW-cameraPosition;float fl=max(length(fd),1e-3);vec3 fv=fd/fl;
#ifdef FOG_EXP2
 float hk=1./max(uAtA.w,1.),y0=max(cameraPosition.y,0.),dy=fd.y;
 float hAvg=abs(dy)>.05?(exp(-y0*hk)-exp(-(y0+dy)*hk))/(dy*hk):exp(-y0*hk); // mean haze density along the ray (thick near the ground, thin above)
 float od=pow(fogDensity*fl,2.)*.8+fogDensity*fl*hAvg*(1.2+1.3*uAtB.w);
 float fogFactor=1.-exp(-od);
#else
 float fogFactor=smoothstep(fogNear,fogFar,vFogDepth);
#endif
 // the haze takes the sky's own horizon colour in that direction (src/game/02-sky.js: brighter and warmer toward the sun, a little
 // cooler and bluer away from it by day), so distant towers fade into the sky behind them, plus the in-scattered glow toward the sun
 float sd=max(dot(fv,uAtA.xyz),0.),sh=uAtB.z*(1.-uAtB.w);
 vec3 hz=fogColor*mix(vec3(1.),vec3(.86,.94,1.08),sh*(1.-sd)*(1.-sd))+uAtC.rgb*((pow(sd,8.)*.35+pow(sd,2.)*.08)*(1.-uAtB.w*.7)+pow(sd,5.)*uAtC.w*.6);
 gl_FragColor.rgb=mix(gl_FragColor.rgb,hz,fogFactor);}
#endif`;
// wet streets: flat ground goes darker and glossy, with puddles that turn into mirrors of the sky
// snow: anything facing up turns white in drifts (roads, marked SNOW_ROAD, get grey slush with dark wet wheel paths instead); NO_SNOW opts out
SC.lights_physical_fragment+=`
#ifdef USE_FOG

#ifndef USE_ALPHATEST
if(uAtB.x>.001||uAtD.x>.001){vec3 upV=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz);
#ifdef FLAT_SHADED
 float ny=dot(normal,upV);
#else
 float ny=dot(normalize(vNormal),upV);
#endif

 float flatG=smoothstep(.8,.97,ny);
 if(uAtB.x>.001){float pud=smoothstep(.55,.75,atmN(vFogW.xz*.09)*.75+atmN(vFogW.xz*.45)*.35)*smoothstep(.3,1.,uAtB.x);
 float w=uAtB.x*(flatG*.9+.25);
 material.diffuseColor*=1.-.5*w-.25*pud*flatG;
 material.roughness=mix(material.roughness,mix(.38,.05,pud),uAtB.x*flatG);material.roughness=max(material.roughness,.045);}
#ifndef NO_SNOW
 if(uAtD.x>.001){float sn=atmN(vFogW.xz*.31)*.6+atmN(vFogW.xz*2.3)*.28+atmN(vFogW.xz*9.)*.12,up=smoothstep(.45,.9,ny);
#ifdef SNOW_ROAD
  float s=up*uAtD.x*smoothstep(.42,.72,sn+uAtD.y*.18-.1)*.85;
  material.diffuseColor*=1.-.35*uAtD.y*(1.-s);material.roughness=mix(material.roughness,.22,uAtD.y*(1.-s));
  material.diffuseColor=mix(material.diffuseColor,vec3(.5,.52,.55),s);material.roughness=mix(material.roughness,.6,s);
#else
  float s=up*smoothstep(.0,.35,uAtD.x*1.25-(1.-sn)*.55)*(.55+.45*flatG);
  material.diffuseColor=mix(material.diffuseColor,vec3(.86,.89,.94),s);material.roughness=mix(material.roughness,.72,s);material.specularColor=mix(material.specularColor,vec3(.04),s);
#endif
 }
#endif
}
#endif
#endif`;
// trees through the year: leaves turn (each tree its own way, yellow to red) and then drop, leaving the odd clump with snow on it
SC.alphatest_fragment=`#if defined(LEAFY)&&defined(USE_FOG)
{float tr=atmH(floor(vFogW.xz/7.)),lh=atmH(floor(vFogW.xz*1.6)+floor(vFogW.y*1.6)*7.1);
 if(lh<uAtD.z*(tr<.12?0.:.92))discard;
 vec3 fc=mix(vec3(.95,.62,.12),vec3(.78,.16,.06),tr)*(.6+.8*dot(diffuseColor.rgb,vec3(.33)));
 diffuseColor.rgb=mix(diffuseColor.rgb,fc,uAtD.w*(tr<.12?0.:1.)*smoothstep(.0,.6,uAtD.w+lh*.4-.2));
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.86,.89,.94),uAtD.x*smoothstep(.5,.9,lh)*.8);}
#endif
`+SC.alphatest_fragment;}
/* ============================== graphics mode: Classic (painted textures) or Realistic (photo-scanned CC0 materials + models from Poly Haven) ============================== */
const RT={}; // real textures, keyed by Poly Haven id
const REAL_SIZE={red_brick_03:1,white_sandstone_blocks_02:2,large_sandstone_blocks:3,concrete_wall_008:2.71,asphalt_02:3,concrete_pavement:1.8,leafy_grass:2,gravel_concrete:2.12,bark_brown_02:1}; // metres per tile
let REAL=GFX==='real';
if(REAL){try{const L=new THREE.TextureLoader(),load=(id,k,srgb)=>L.loadAsync(`assets/real/tex/${id}_${k}.jpg`).then(t=>{t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=MAXANISO;if(srgb)t.colorSpace=THREE.SRGBColorSpace;(RT[id]||(RT[id]={}))[k]=t;});
  const NOR=new Set(['asphalt_02','concrete_pavement','leafy_grass','gravel_concrete','bark_brown_02']);
  await Promise.all(Object.keys(REAL_SIZE).flatMap(id=>[load(id,'diff',true),...(NOR.has(id)?[load(id,'nor',false)]:[])]));
  for(const id in RT){const im=RT[id].diff.image,c=cv(16,16),g=c.getContext('2d');g.drawImage(im,0,0,16,16);const d=g.getImageData(0,0,16,16).data;let r=0,gg=0,b=0;for(let i=0;i<d.length;i+=4){r+=d[i];gg+=d[i+1];b+=d[i+2];}const n=d.length/4,s2l=v=>Math.pow(v/n/255,2.2);RT[id].avg=new THREE.Vector3(s2l(r),s2l(gg),s2l(b));}
}catch(e){console.warn('realistic textures failed to load, using classic',e);REAL=false;}}
// photo detail on walls: the facade atlas says where the wall is (roughness map red channel = 1) and the photo, at real-world scale, is multiplied in there
function realWall(mat,id,tile,str){if(!REAL||!RT[id])return mat;const T=RT[id],sz=REAL_SIZE[id];
  mat.onBeforeCompile=sh=>{sh.uniforms.dMap={value:T.diff};sh.uniforms.dAvg={value:T.avg};sh.uniforms.dRep={value:new THREE.Vector2(tile[0]/sz,tile[1]/sz)};sh.uniforms.dStr={value:str};
    sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nuniform sampler2D dMap;uniform vec3 dAvg;uniform vec2 dRep;uniform float dStr;')
      .replace('#include <map_fragment>','#include <map_fragment>\n{float wm=texture2D(roughnessMap,vRoughnessMapUv).r;vec3 dt=texture2D(dMap,vMapUv*dRep).rgb/max(dAvg,vec3(.02));diffuseColor.rgb*=mix(vec3(1.),clamp(dt,0.,3.),wm*dStr);}');};
  mat.customProgramCacheKey=()=>'rw'+id;return mat;}
// photo detail on the ground decals, in world space (roads keep their markings: the detail fades on bright paint)
function realGround(mat,id,str,paintAware,lum){if(!REAL||!RT[id])return mat;const T=RT[id],sz=REAL_SIZE[id],prev=mat.onBeforeCompile;
  mat.onBeforeCompile=sh=>{prev.call(mat,sh);sh.uniforms.dMap={value:T.diff};sh.uniforms.dAvg={value:T.avg};sh.uniforms.dSz={value:sz};sh.uniforms.dStr={value:str};
    sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 vGw;').replace('#include <worldpos_vertex>','#include <worldpos_vertex>\nvGw=(modelMatrix*vec4(transformed,1.)).xz;');
    sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nvarying vec2 vGw;uniform sampler2D dMap;uniform vec3 dAvg;uniform float dSz;uniform float dStr;')
      .replace('#include <color_fragment>',`{vec3 dt=texture2D(dMap,vGw/dSz).rgb/max(dAvg,vec3(.02));${lum?'dt=vec3(dot(dt,vec3(.3,.59,.11)));':''}float k=dStr${paintAware?'*(1.-smoothstep(.25,.55,dot(diffuseColor.rgb,vec3(.3,.59,.11))))':''};diffuseColor.rgb*=mix(vec3(1.),clamp(dt,0.,3.),k);}\n#include <color_fragment>`);};
  mat.customProgramCacheKey=()=>'rg'+id+(paintAware?1:0)+(lum?1:0)+(prev.toString().length);return mat;}
const realTex=(id,repeat,k='diff')=>{const t=RT[id][k].clone();t.needsUpdate=true;t.repeat.set(repeat,repeat);return t;};

export { $, ATM, BAKING, C3, bakeStep, CURB, EDGES, FACADES, GFX, MAP, MAXANISO, N8AOPass, NODES, PI, PLAY, QUAL, R, REAL, REAL_SIZE, RT, TEST, abs, atan2, camera, canvas, ceil, clamp, cos, cv, exp, floor, groundH, hypot, lerp, max, menuShow, min, mkRng, pick, realGround, realTex, realWall, renderer, ri, rnd, round, rpick, rr, scene, sign, sin, smooth, sqrt, stage, wrap };
