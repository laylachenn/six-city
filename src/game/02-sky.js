// Six City — sky. One of the game's modules; they load in numbered order (src/game/index.js).
import './01-core.js';
import * as THREE from 'three';
import { __gs } from './shared.js';
import { ATM, C3, PI, QUAL, cos, max, min, renderer, rnd, rpick, rr, scene, sin, smooth, stage } from './01-core.js';
import * as WI from '../winter.js';

/* ============================== sky ============================== */
const skyU={uZen:{value:C3(.16,.34,.8)},uHor:{value:C3(.62,.76,.95)},uSun:{value:C3(1,.95,.85)},uCloud:{value:C3(1,1,1)},
  uSunDir:{value:new THREE.Vector3(0,1,0)},uStars:{value:0},uTime:{value:0},uCov:{value:.35},uOvc:{value:0},uCool:{value:0}};
const skyMat=new THREE.ShaderMaterial({uniforms:skyU,side:THREE.BackSide,depthWrite:false,fog:false,
  vertexShader:`varying vec3 vDir;void main(){vDir=position;vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position=p.xyww;}`,
  fragmentShader:`
  uniform vec3 uZen,uHor,uSun,uCloud,uSunDir;uniform float uStars,uTime,uCov,uOvc,uCool;varying vec3 vDir;
  float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
  const mat2 RM=mat2(1.6,1.2,-1.2,1.6);
  float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<6;i++){s+=a*noise(p);p=RM*p+7.1;a*=.5;}return s;}
  float cloudD(vec2 uv){vec2 w=vec2(fbm(uv*.6+uTime*.004),fbm(uv*.6+3.7-uTime*.003));float n=fbm(uv+w*.9);
    return smoothstep(1.-uCov-.05,1.-uCov+.32,n);}
  void main(){
    vec3 d=normalize(vDir);float h=max(d.y,0.);
    vec3 col=mix(uHor,uZen,1.-pow(1.-h,2.6));
    if(d.y<0.)col=mix(uHor,uHor*.45,smoothstep(0.,-.25,d.y));
    float sd=max(dot(d,uSunDir),0.);
    // Mie glow around the sun + a brighter, warmer horizon toward it
    col+=uSun*(pow(sd,8.)*.35+pow(sd,2.)*.08)*(1.-h*.6)*(1.-uOvc*.7);
    // by day the low sky away from the sun is a little cooler (the city's haze matches it: src/game/01-core.js)
    col*=mix(vec3(1.),vec3(.86,.94,1.08),uCool*(1.-sd)*(1.-sd)*(1.-h)*(1.-h));
    float c=0.;vec3 cc=vec3(0.);
    if(d.y>.005){
      vec2 uv=d.xz/(d.y+.12)*1.1+uTime*vec2(.006,.002);
      c=cloudD(uv);
      // self-shadowing: march a few steps toward the sun; denser there = darker underside
      vec2 ls=normalize(uSunDir.xz+1e-4)*.09;float occ=0.;for(int k=1;k<=4;k++)occ+=cloudD(uv+ls*float(k));
      float lit=exp(-occ*.75*(1.+uOvc));
      vec3 base=uCloud*mix(.42,.7,uOvc)*mix(vec3(.82,.86,.95),vec3(1.),1.-uOvc);
      cc=mix(base,uCloud*1.08,lit)+uSun*pow(sd,6.)*(1.-c)*1.6*(1.-uOvc);   // silver lining at thin edges facing the sun
      // thin high cirrus
      float ci=smoothstep(.55,.85,fbm(vec2(uv.x*.35,uv.y*1.6)*.7+11.))*.35*(1.-uOvc);
      col=mix(col,uCloud*1.05,ci*smoothstep(.02,.3,d.y));
      float fade=smoothstep(.005,.18,d.y);c*=fade;
      col=mix(col,cc,c);
      vec3 g=floor(d*240.);float st=step(.9987,hash(g.xy+g.z*17.3));col+=st*uStars*smoothstep(0.,.25,d.y)*(1.-c)*(1.-uOvc);}
    col+=uSun*pow(sd,1400.)*35.*(1.-c)*(1.-uOvc);
    // overcast: everything slides toward a flat, bright grey
    float l=dot(col,vec3(.3,.59,.11));col=mix(col,vec3(l)*vec3(.95,.97,1.),uOvc*.75);
    gl_FragColor=vec4(col,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`});
const domeGeo=new THREE.SphereGeometry(1,32,16);
const dome=new THREE.Mesh(domeGeo,skyMat);dome.scale.setScalar(900);dome.frustumCulled=false;scene.add(dome);
const envScene=new THREE.Scene();{const d2=new THREE.Mesh(domeGeo,skyMat);d2.scale.setScalar(900);envScene.add(d2);}
// fromScene also draws a background box with a material it makes and throws away each time; with nothing else using that shader
// program it was freed and compiled again on every refresh. This zero-size stand-in (same kind of material, never covers a pixel)
// keeps the program alive.
{const keep=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial({side:THREE.BackSide,depthWrite:false,depthTest:false}));keep.scale.setScalar(0);keep.position.set(0,0,-10);envScene.add(keep);}
// the sky is re-rendered into the reflection map every few seconds. Always into the same render target: a new environment texture
// makes three.js redo the program lookup for every material on the next frame (a stutter every 3 s). fromScene has no option for
// that in three r160 (pinned in index.html), so its target allocation hands back ours after the first time.
const pmrem=new THREE.PMREMGenerator(renderer);
let envRT=null;{const alloc=pmrem._allocateTargets.bind(pmrem);pmrem._allocateTargets=()=>envRT||(envRT=alloc());}
function updateEnv(){pmrem.fromScene(envScene,0,0.1,3000);scene.environment=envRT.texture;}

const sun=new THREE.DirectionalLight(0xffffff,3);
sun.castShadow=true;{const m=QUAL[__gs.qual].shadow||2048;sun.shadow.mapSize.set(m,m);} // the quality preset's size (src/game/08-input.js changes it later)
// The shadow camera sits 700 m toward the sun from the ground (fitSun) and looks 60 m past it. The bias is in units of that depth
// range: it was -0.0004 of 1600 m, 64 cm along the light, so nothing within 64 cm of the ground (feet, kerbs, low walls) shadowed
// it and people's shadows started a metre from their feet. Now ~4 cm; the normal bias keeps sloped surfaces from shadowing themselves
{const s=sun.shadow.camera;s.left=-130;s.right=130;s.top=130;s.bottom=-130;s.near=1;s.far=760;}
sun.shadow.bias=-0.00005;sun.shadow.normalBias=0.35;
// The shadow map covers a square on the ground, fitted to the view each frame (fitSun, from the main loop): it sits mostly ahead of
// the camera instead of centred on the player (half of it was behind the camera, where nothing is seen), it's small on foot and grows
// with the camera's height (SHFIT.levels: [height above the player, half the square's side in m], switched with a little hysteresis
// so the texel size doesn't flicker), and it moves in whole texels so shadow edges don't crawl as you walk. The normal bias scales
// with the texel (SHFIT.bias texels): a fixed 35 cm lifted small shadows off people's feet once texels got finer
const SHFIT={levels:[[0,90],[25,120],[70,170],[160,260]],ahead:.55,bias:2.75,lv:-1,half:0};
const _fc=new THREE.Vector3(),_fx=new THREE.Vector3(),_fy=new THREE.Vector3(),_up=new THREE.Vector3(0,1,0);
function fitSun(camT,cam){
  const L=SHFIT.levels,h=cam.position.y-camT.y;let lv=SHFIT.lv<0?0:SHFIT.lv;
  while(lv+1<L.length&&h>L[lv+1][0]+4)lv++;while(lv>0&&h<L[lv][0]-4)lv--;
  const half=L[lv][1],sc=sun.shadow.camera;
  if(lv!==SHFIT.lv||half!==SHFIT.half){SHFIT.lv=lv;SHFIT.half=half;sc.left=sc.bottom=-half;sc.right=sc.top=half;sc.updateProjectionMatrix();}
  const texel=2*half/sun.shadow.mapSize.x;sun.shadow.normalBias=SHFIT.bias*texel;
  let fx=camT.x-cam.position.x,fz=camT.z-cam.position.z;const fl=Math.hypot(fx,fz);if(fl>1e-3){fx/=fl;fz/=fl;}else{fx=fz=0;}
  _fc.set(camT.x+fx*half*SHFIT.ahead,0,camT.z+fz*half*SHFIT.ahead);
  // the shadow camera's own axes (it looks from the sun down at the target, up = +y): snap the centre to its texel grid
  const d=skyU.uSunDir.value;_fx.crossVectors(_up,d).normalize();_fy.crossVectors(d,_fx);
  const ox=_fc.dot(_fx),oy=_fc.dot(_fy);_fc.addScaledVector(_fx,Math.round(ox/texel)*texel-ox).addScaledVector(_fy,Math.round(oy/texel)*texel-oy);
  sun.target.position.copy(_fc);sun.position.copy(d).multiplyScalar(700).add(_fc);}
scene.add(sun,sun.target);
const hemi=new THREE.HemisphereLight(0xbfd4ff,0x3a332b,0.4);scene.add(hemi);
const LAMPLIT=C3(.34,.2,.08);

const SKY={
  day:{zen:C3(.16,.34,.8),hor:C3(.62,.76,.95),cloud:C3(1,1,1),sun:C3(1,.95,.85)},
  twi:{zen:C3(.2,.19,.36),hor:C3(.95,.5,.28),cloud:C3(.9,.52,.42),sun:C3(1,.5,.2)},
  night:{zen:C3(.008,.012,.03),hor:C3(.025,.035,.07),cloud:C3(.03,.04,.06),sun:C3(.5,.6,.8)}};
const mix3=(o,a,b,c,wa,wb,wc)=>o.setRGB(a.r*wa+b.r*wb+c.r*wc,a.g*wa+b.g*wb+c.g*wc,a.b*wa+b.b*wb+c.b*wc);
const sunDir=new THREE.Vector3();let night=0,sinE=1;
function updateSky(time){
  const ang=(time-6)/24*2*PI;sinE=sin(ang)*0.9;
  const el=Math.asin(sinE),az=ang*0.9+0.7;
  sunDir.set(cos(el)*cos(az),sinE,cos(el)*sin(az));
  const wd=smooth(0,.33,sinE),wn=smooth(0,-.22,sinE),wt=max(0,1-wd-wn);night=wn;
  mix3(skyU.uZen.value,SKY.day.zen,SKY.twi.zen,SKY.night.zen,wd,wt,wn);
  mix3(skyU.uHor.value,SKY.day.hor,SKY.twi.hor,SKY.night.hor,wd,wt,wn);
  mix3(skyU.uCloud.value,SKY.day.cloud,SKY.twi.cloud,SKY.night.cloud,wd,wt,wn);
  mix3(skyU.uSun.value,SKY.day.sun,SKY.twi.sun,SKY.night.sun,wd,wt,wn*.5);
  skyU.uStars.value=wn*1.2;
  const ld=skyU.uSunDir.value;
  if(sinE>=-0.04){ld.copy(sunDir);if(ld.y<.03){ld.y=.03;ld.normalize();}}
  else{ld.set(-sunDir.x,max(.25,-sunDir.y),-sunDir.z).normalize();}
  mix3(sun.color,SKY.day.sun,SKY.twi.sun,SKY.night.sun,wd,wt,wn);
  sun.intensity=wd*4.1+wt*1.4*smooth(-.04,.05,sinE)+wn*0.35;
  hemi.color.copy(skyU.uZen.value).lerp(C3(.3,.38,.62),.35+wn*.5);
  hemi.intensity=.12+wd*.08+wn*1.0;
  if(!__gs.IN)hemi.groundColor.setRGB(.045,.035,.025).lerp(LAMPLIT,wn); // at night the ground is lit by the street lamps: trees and walls catch it from below
  scene.fog.color.copy(skyU.uHor.value);
  renderer.toneMappingExposure=1-wd*.15*(1-WX.ovc)+wn*.25; // a camera exposes down a little for full sun
  // weather on top of the time of day: cloud cover dims and softens the sun, overcast fills in skylight, rain thickens the haze
  const o=WX.ovc,r=WX.rain;skyU.uCov.value=WX.cov;skyU.uOvc.value=o;
  // The reflection map is also the city's skylight (every standard material's ambient light). In full sun that diffuse part is about
  // half strength (ATM.E[0]; src/game/01-core.js): at full strength the shade under a building was nearly as bright as the sunlit
  // pavement and the city looked overcast. Low sun, cloud and night keep it all, and so do interiors. Reflections always keep it all.
  // Cloud shadows (E[1-3]): the sky's cover, drifting with its clock, strongest in clear weather (overcast already hides the sun)
  const IN=!!__gs.IN;ATM.E[0]=IN?1:1-.45*wd*(1-o);ATM.E[1]=WX.cov;ATM.E[2]=skyU.uTime.value;ATM.E[3]=IN?0:.6*(1-o);
  sun.intensity*=1-.82*o;hemi.intensity+=o*(.55*wd+.1);hemi.color.lerp(C3(.78,.8,.84).multiplyScalar(wd+.15),o*.6);
  skyU.uCloud.value.multiplyScalar(1-.35*o*wd);skyU.uZen.value.lerp(C3(.42,.46,.52).multiplyScalar(wd*.9+.08),o*.8);skyU.uHor.value.lerp(C3(.6,.63,.68).multiplyScalar(wd*.9+.06),o*.8);
  const sn=WX.snow;hemi.intensity+=sn*.25*wd;
  scene.fog.color.copy(skyU.uHor.value).lerp(C3(.8,.82,.86).multiplyScalar(wd*.85+.1),min(1,sn*.6));scene.fog.density=.00042*(1+o*.5+r*.8+sn*2.2);
  ATM.A[0]=skyU.uSunDir.value.x;ATM.A[1]=skyU.uSunDir.value.y;ATM.A[2]=skyU.uSunDir.value.z;ATM.A[3]=55+o*40;
  const glow=(wd*.32+wt*.9)*(1-o*.85)*(sinE>-.05?1:0);ATM.C[0]=skyU.uSun.value.r;ATM.C[1]=skyU.uSun.value.g*.92;ATM.C[2]=skyU.uSun.value.b*.8;ATM.C[3]=glow;
  ATM.B[1]=r;ATM.B[2]=wd;ATM.B[3]=o;skyU.uCool.value=wd*(1-o);
}
/* --- weather: clear → cloudy → rain and back, drifting on its own (Y cycles it by hand). Wetness lags the rain: streets soak in ~30 s and dry over minutes.
   In the cold (src/winter.js) rain comes down as snow, which piles up (WX.cover) and makes the roads slippery (WX.slick). SEASON is kept up to date by
   src/game/32-winter.js: the in-game day (with the time of day as a fraction) and the season setting from the start screen. --- */
const WX={mode:0,cov:.38,ovc:0,rain:0,snow:0,wet:0,cover:0,slick:0,t:0,next:200,manual:0};
const WXM=[{n:'Clear',cov:.36,ovc:0,rain:0},{n:'Cloudy',cov:.62,ovc:.45,rain:0},{n:'Overcast',cov:.85,ovc:.85,rain:0},{n:'Rain',cov:.95,ovc:1,rain:1},{n:'Storm',cov:1,ovc:1,rain:1.6},
  {n:'Snow',cov:.92,ovc:.95,rain:0,snow:1},{n:'Blizzard',cov:1,ovc:1,rain:0,snow:1.6}];
const SEASON={day:0,mode:'auto',cold:0,name:'Spring',bare:0,autumn:0,fixed:0};
{const m=location.search.match(/season=(\w+)/);if(m&&WI.MODES.includes(m[1])){SEASON.mode=m[1];SEASON.fixed=1;}}
{const m=location.search.match(/weather=(\w+)/);if(m){const k=WXM.findIndex(q=>q.n.toLowerCase()===m[1]);if(k>=0){WX.mode=k;const q=WXM[k];Object.assign(WX,{cov:q.cov,ovc:q.ovc,rain:q.rain,snow:q.snow||0,wet:q.rain?1:0,cover:q.snow?1:0,manual:1});if(q.snow&&!SEASON.fixed)SEASON.mode='winter';}}}
function setWeather(k){WX.mode=k;WX.t=0;WX.next=rr(150,320);}
function stepWeather(dt){
  const sd=SEASON.day,f=WI.foliage(sd,SEASON.mode);SEASON.cold=WI.coldness(sd,SEASON.mode);SEASON.name=WI.seasonOf(sd,SEASON.mode);SEASON.bare=f.bare;SEASON.autumn=f.autumn;
  WX.t+=dt;
  if(!WX.manual&&WX.t>WX.next)setWeather(WI.nextWeather(WX.mode,SEASON.cold));
  if(!WX.manual){const k=WI.settle(WX.mode,SEASON.cold);if(k!==WX.mode)WX.mode=k;} // the season turned under the weather
  const T=WXM[WX.mode],ap=(v,t,rate)=>v+(t-v)*min(1,dt*rate);WX.cov=ap(WX.cov,T.cov,.05);WX.ovc=ap(WX.ovc,T.ovc,.05);WX.rain=ap(WX.rain,T.rain,.12);WX.snow=ap(WX.snow,T.snow||0,.12);
  WX.wet=WX.rain>.15?min(1,WX.wet+dt/30*WX.rain):max(0,WX.wet-dt/150);
  WX.cover=WI.stepCover(WX.cover,WX.snow,T.snow?max(SEASON.cold,.5):SEASON.cold,ATM.B[2]||0,dt);WX.slick=WI.slickness(WX.cover,WX.snow);
  const out=__gs.IN?0:1;
  ATM.B[0]=out*WX.wet;ATM.D[0]=out*WX.cover;ATM.D[1]=out*min(1,WX.cover*1.4);ATM.D[2]=SEASON.bare;ATM.D[3]=SEASON.autumn;}
// rain: 14k streaks in a box that travels with the camera; each falls, wraps, and is stretched along its velocity so it reads as motion blur
const rainMesh=(()=>{const N=14000,seed=new Float32Array(N*4*3),cor=new Float32Array(N*4*2),idx=new Uint32Array(N*6);
  for(let i=0;i<N;i++){const a=rnd(),b=rnd(),c=rnd();for(let k=0;k<4;k++){seed.set([a,b,c],(i*4+k)*3);cor.set([k&1?1:-1,k>>1],(i*4+k)*2);}idx.set([i*4,i*4+1,i*4+3,i*4,i*4+3,i*4+2],i*6);}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(seed,3));g.setAttribute('aC',new THREE.BufferAttribute(cor,2));g.setIndex(new THREE.BufferAttribute(idx,1));
  const m=new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
    uniforms:{uT:{value:0},uBox:{value:new THREE.Vector3(32,22,32)},uWind:{value:new THREE.Vector2(1.6,.8)},uAmt:{value:0},uCol:{value:new THREE.Color(.5,.53,.58)}},
    vertexShader:`attribute vec2 aC;uniform float uT,uAmt;uniform vec3 uBox;uniform vec2 uWind;varying float vA;varying float vY;
      void main(){vec3 sd=position;float spd=9.+sd.z*3.;vec3 vel=vec3(uWind.x,-spd,uWind.y);
        vec3 p=fract(sd+(vel*uT-cameraPosition)/uBox)*uBox-uBox*.5+cameraPosition;
        vec3 vd=normalize(p-cameraPosition),side=normalize(cross(normalize(vel),vd))*.02;
        p+=side*aC.x+normalize(vel)*aC.y*(.55+sd.x*.3);
        float d=length(p-cameraPosition);vA=step(fract(sd.y*7.31),uAmt*.9)*smoothstep(1.2,3.,d)*(1.-smoothstep(10.,16.,d));vY=aC.y;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragmentShader:`uniform vec3 uCol;varying float vA;varying float vY;void main(){if(vA<.01)discard;gl_FragColor=vec4(uCol*vA*(.3+.7*vY),1.);}`});
  const o=new THREE.Mesh(g,m);o.frustumCulled=false;o.renderOrder=90;o.visible=false;scene.add(o);return o;})();
// snow: soft round flakes drifting down slowly in a box around the camera, each swaying on its own; a blizzard blows them sideways
const snowMesh=(()=>{const N=12000,seed=new Float32Array(N*4*3),cor=new Float32Array(N*4*2),idx=new Uint32Array(N*6);
  for(let i=0;i<N;i++){const a=rnd(),b=rnd(),c=rnd();for(let k=0;k<4;k++){seed.set([a,b,c],(i*4+k)*3);cor.set([k&1?1:-1,k>>1?1:-1],(i*4+k)*2);}idx.set([i*4,i*4+1,i*4+3,i*4,i*4+3,i*4+2],i*6);}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(seed,3));g.setAttribute('aC',new THREE.BufferAttribute(cor,2));g.setIndex(new THREE.BufferAttribute(idx,1));
  const m=new THREE.ShaderMaterial({transparent:true,depthWrite:false,
    uniforms:{uT:{value:0},uBox:{value:new THREE.Vector3(36,24,36)},uWind:{value:new THREE.Vector2(.6,.3)},uAmt:{value:0},uCol:{value:new THREE.Color(1,1,1)}},
    vertexShader:`attribute vec2 aC;uniform float uT,uAmt;uniform vec3 uBox;uniform vec2 uWind;varying float vA;varying vec2 vC;
      void main(){vec3 sd=position;float spd=.9+sd.z*.8,ph=sd.x*40.;
        vec3 drift=vec3(uWind.x*uT+sin(uT*.9+ph)*.6,-spd*uT,uWind.y*uT+cos(uT*.7+ph*1.3)*.6);
        vec3 p=fract(sd+(drift-cameraPosition)/uBox)*uBox-uBox*.5+cameraPosition;
        vec3 vd=normalize(p-cameraPosition),rt=normalize(cross(vd,vec3(0.,1.,0.)+vec3(1e-4))),up=cross(rt,vd);
        float sz=.028+sd.y*.03;p+=(rt*aC.x+up*aC.y)*sz;
        float d=length(p-cameraPosition);vA=step(fract(sd.y*7.31),uAmt*.62)*smoothstep(.8,2.,d)*(1.-smoothstep(12.,18.,d));vC=aC;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragmentShader:`uniform vec3 uCol;varying float vA;varying vec2 vC;void main(){float r=1.-smoothstep(.35,1.,length(vC));if(vA<.01||r<.01)discard;gl_FragColor=vec4(uCol,vA*r*.9);}`});
  const o=new THREE.Mesh(g,m);o.frustumCulled=false;o.renderOrder=90;o.visible=false;scene.add(o);return o;})();
function stepRain(dt){const u=rainMesh.material.uniforms;u.uT.value+=dt;u.uAmt.value=WX.rain;rainMesh.visible=WX.rain>.03&&!__gs.IN;
  const day=ATM.B[2];u.uCol.value.setRGB(.5,.53,.58).multiplyScalar(.4+day*1.1);
  const v=snowMesh.material.uniforms;v.uT.value+=dt;v.uAmt.value=WX.snow;snowMesh.visible=WX.snow>.03&&!__gs.IN;
  const bl=max(0,WX.snow-1)/.6;v.uWind.value.set(.6+bl*7,.3+bl*3);v.uCol.value.setRGB(.95,.96,1).multiplyScalar(.35+day*.75);}

await stage(.2,'Painting textures');
export { SEASON, SHFIT, WX, WXM, dome, fitSun, hemi, night, setWeather, sinE, skyU, stepRain, stepWeather, sun, updateEnv, updateSky };
