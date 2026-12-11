/* LEMONS. — the 3D lemon. Procedural: no model file. Real silhouette (blossom + stem nubs),
   oil-gland pores, waxy clearcoat, juicy cut face with translucent vesicles, plus weather:
   water beads, frost, a snow cap, fog, rain/snow particles, lightning and wind sway.
   Loaded lazily (dynamic import) so it never blocks the first paint. */
import * as T from '../../vendor/three-0.187.0.min.js';

/* ---------------- geometry ---------------- */
const R = 1.0, LB = 1.12;
function hash(x, y, z){ let h = x * 374761393 + y * 668265263 + z * 2147483647; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; }
function vnoise(x, y, z){
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
  const s = t => t * t * (3 - 2 * t), u = s(xf), v = s(yf), w = s(zf), L = (a, b, t) => a + (b - a) * t, c = (i, j, k) => hash(xi + i, yi + j, zi + k);
  return L(L(L(c(0,0,0), c(1,0,0), u), L(c(0,1,0), c(1,1,0), u), v), L(L(c(0,0,1), c(1,0,1), u), L(c(0,1,1), c(1,1,1), u), v), w) * 2 - 1;
}
const sdEllipse = (r, y, cy, a, b) => (Math.hypot(r / a, (y - cy) / b) - 1) * Math.min(a, b);
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
function sdLemon(r, y){
  let d = sdEllipse(r, y, 0, R, LB);
  d = smin(d, sdEllipse(r, y, LB - .05, .16, .30), .22);     // blossom nub (pointier)
  d = smin(d, sdEllipse(r, y, -(LB - .04), .21, .18), .16);  // stem end (blunter)
  return d;
}
function profile(y){
  if(sdLemon(0, y) > 0) return 0;
  let lo = 0, hi = 1.4;
  for(let i = 0; i < 36; i++){ const m = (lo + hi) / 2; if(sdLemon(m, y) < 0) lo = m; else hi = m; }
  return lo;
}
function tipY(sign){ let lo = 0, hi = 2; for(let i = 0; i < 44; i++){ const m = (lo + hi) / 2; if(sdLemon(0, sign * m) < 0) lo = m; else hi = m; } return sign * lo; }
const Y_TOP = tipY(1), Y_BOT = tipY(-1);
const lump = (x, y, z) => .022 * vnoise(x * 1.3 + 3, y * 1.3, z * 1.3) + .008 * vnoise(x * 3.6, y * 3.6 + 9, z * 3.6);

function peelGeometry(y0, y1, seg, rows){
  const pts = [];
  for(let i = 0; i <= rows; i++){ const e = .5 - .5 * Math.cos(Math.PI * i / rows), y = y0 + (y1 - y0) * e; pts.push(new T.Vector2(profile(y), y)); }
  let g = new T.LatheGeometry(pts, seg);
  g.deleteAttribute('uv'); g.deleteAttribute('normal');
  g = T.mergeVertices(g, 1e-5);
  const p = g.attributes.position;
  for(let i = 0; i < p.count; i++){
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), rr = Math.hypot(x, z);
    if(rr < 1e-6) continue;
    const k = 1 + lump(x, y, z) / Math.max(rr, .25);
    p.setXYZ(i, x * k, y, z * k);
  }
  g.computeVertexNormals();
  return g;
}
/* cut face: a fan that follows the displaced rim exactly, so the seam never shows */
function capGeometry(seg, flip){
  const pos = [0, 0, 0], rho = [0], idx = [], rings = 22, r0 = profile(0);
  for(let ring = 1; ring <= rings; ring++){
    const t = ring / rings;
    for(let i = 0; i < seg; i++){
      const a = i / seg * Math.PI * 2, x0 = Math.sin(a) * r0, z0 = Math.cos(a) * r0, k = 1 + lump(x0, 0, z0) / r0;
      pos.push(x0 * k * t, 0, z0 * k * t); rho.push(t);
    }
  }
  const tri = (a, b, c) => flip ? idx.push(a, c, b) : idx.push(a, b, c);
  for(let i = 0; i < seg; i++) tri(0, 1 + i, 1 + (i + 1) % seg);
  for(let ring = 1; ring < rings; ring++){
    const a0 = 1 + (ring - 1) * seg, b0 = 1 + ring * seg;
    for(let i = 0; i < seg; i++){ const i1 = (i + 1) % seg; tri(a0 + i, b0 + i, b0 + i1); tri(a0 + i, b0 + i1, a0 + i1); }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('aRho', new T.Float32BufferAttribute(rho, 1));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/* ---------------- shaders ---------------- */
const NOISE = /* glsl */`
vec3 s2l(vec3 c){ return pow(c, vec3(2.2)); }
vec3 lhash3(vec3 p){ p=vec3(dot(p,vec3(127.1,311.7,74.7)),dot(p,vec3(269.5,183.3,246.1)),dot(p,vec3(113.5,271.9,124.6))); return fract(sin(p)*43758.5453123); }
float lhash1(vec3 p){ return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453); }
float vnoise3(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(lhash1(i),lhash1(i+vec3(1,0,0)),f.x),mix(lhash1(i+vec3(0,1,0)),lhash1(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(lhash1(i+vec3(0,0,1)),lhash1(i+vec3(1,0,1)),f.x),mix(lhash1(i+vec3(0,1,1)),lhash1(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm3(vec3 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*vnoise3(p); p*=2.03; a*=.5; } return s; }
vec4 worley(vec3 p){ vec3 c=floor(p); float best=1e9; vec3 bp=vec3(0);
  for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++) for(int z=-1;z<=1;z++){
    vec3 o=vec3(x,y,z); vec3 fp=c+o+.15+.7*lhash3(c+o); vec3 d=p-fp; float dd=dot(d,d);
    if(dd<best){ best=dd; bp=fp; } }
  return vec4(bp, sqrt(best)); }
`;
/* normal matrix travels as three constant varyings: a per-object uniform wouldn't
   re-upload when two meshes share a material within one frame */
const VS_HEAD = `varying vec3 vObj; varying vec3 vObjN; varying vec3 vWN; varying vec3 vNMx; varying vec3 vNMy; varying vec3 vNMz;`;
const VS_BODY = `vObj=position; vObjN=normal; vWN=normalize(mat3(modelMatrix)*normal); vNMx=normalMatrix[0]; vNMy=normalMatrix[1]; vNMz=normalMatrix[2];`;

function peelMaterial(U){
  const m = new T.MeshPhysicalMaterial({ color: 0xffffff, roughness: .5, clearcoat: .7, clearcoatRoughness: .2, sheen: .25, sheenRoughness: .6, sheenColor: new T.Color('#fff3b0') });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${VS_HEAD}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VS_BODY}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        ${VS_HEAD}
        uniform float uWet, uFrost, uSnow, uFog, uTime; uniform vec3 uFogColor;
        ${NOISE}
        float gPit, gBead, gFrost, gSnow; vec3 gBeadDir; float gBeadSlope;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec3 p=vObj; float along=p.y;
          vec3 zest=s2l(vec3(.98,.83,.16)), deep=s2l(vec3(.95,.72,.06)), green=s2l(vec3(.72,.74,.20));
          float mott=fbm3(p*2.2+7.);
          vec3 col=mix(zest, deep, smoothstep(.4,.8,mott)*.35);
          col=mix(col, green, smoothstep(-.75,-1.28,along)*.65);
          col=mix(col, deep*.92, smoothstep(1.05,1.35,along)*.35);
          col=mix(col, s2l(vec3(.42,.40,.16)), smoothstep(-1.25,-1.31,along));          // stem scar
          vec4 w=worley(p*24.); gPit=exp(-pow(w.w/.33,2.));
          vec4 w2=worley(p*41.+11.); gPit=max(gPit,.55*exp(-pow(w2.w/.3,2.)));
          col*=1.-.10*gPit;
          /* water beads: two sizes, only some cells get one */
          gBead=0.; gBeadSlope=0.; gBeadDir=vec3(0.);
          if(uWet>0.){
            vec3 q1=p*6.5+3.; vec4 b1=worley(q1); float r1=.20+.20*lhash1(b1.xyz);
            float m1=step(.38,lhash1(b1.xyz+7.))*(1.-smoothstep(r1*.86,r1,b1.w));
            vec3 q2=p*15.+9.; vec4 b2=worley(q2); float r2=.15+.15*lhash1(b2.xyz);
            float m2=step(.62,lhash1(b2.xyz+3.))*(1.-smoothstep(r2*.8,r2,b2.w));
            gBead=uWet*max(m1,m2*.9);
            gBeadDir = m1>0. ? (q1-b1.xyz) : (q2-b2.xyz);
            float rr = m1>0. ? r1 : r2; float t=clamp(length(gBeadDir)/rr,0.,.97);
            gBeadSlope = t/sqrt(1.-t*t);
            col*=1.-.06*uWet;
            col=mix(col, col*1.06, gBead*(1.-t));        // light gathers in the middle of a drop
          }
          /* frost (more on top) and a snow cap */
          gFrost=0.; gSnow=0.;
          if(uFrost+uSnow>0.){
            float fn=fbm3(p*5.+21.), rime=vnoise3(p*48.)*.6+vnoise3(p*110.)*.4;
            gFrost=uFrost*smoothstep(-.35,.85,vWN.y+(fn-.5)*.5)*(.35+.65*rime);
            col=mix(col, s2l(vec3(.94,.96,.99)), gFrost*.5);
            gSnow=uSnow*smoothstep(.5,.78,vWN.y+(fn-.5)*.4);
            col=mix(col, s2l(vec3(.97,.98,1.)), gSnow);
          }
          diffuseColor.rgb=col;
        }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          mat3 NM=mat3(vNMx,vNMy,vNMz);
          vec3 p=vObj; vec3 n=normalize(vObjN);
          vec4 w=worley(p*24.); vec3 d=p*24.-w.xyz; float e=exp(-dot(d,d)/(.33*.33));
          vec3 g=(2./(.33*.33))*e*d;
          vec4 w2=worley(p*41.+11.); vec3 d2=p*41.+11.-w2.xyz; float e2=exp(-dot(d2,d2)/(.3*.3));
          g+=.55*(2./(.3*.3))*e2*d2;
          g+=(vec3(vnoise3(p*7.+1.),vnoise3(p*7.+5.),vnoise3(p*7.+9.))-.5)*2.2;
          g*=1.-.7*max(gFrost,gSnow);
          vec3 gt=g-dot(g,n)*n;
          vec3 np=normalize(n+.05*gt);
          if(gBead>0.){ vec3 bd=gBeadDir-dot(gBeadDir,n)*n; np=normalize(np+normalize(bd+1e-5)*min(gBeadSlope,1.7)*.55*gBead); }
          if(gFrost>0.){ vec3 fz=vec3(vnoise3(p*60.),vnoise3(p*60.+4.),vnoise3(p*60.+8.))-.5; np=normalize(np+(fz-dot(fz,n)*n)*.6*gFrost); }
          normal=normalize(NM*np);
        }`)
      .replace('#include <clearcoat_normal_fragment_begin>', `#include <clearcoat_normal_fragment_begin>
        clearcoatNormal=normalize(mix(clearcoatNormal, normal, .7+.3*gBead));`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        material.roughness=clamp(material.roughness+.12*gPit-.2*uWet, .04, 1.);
        material.roughness=mix(material.roughness, .03, gBead);
        material.roughness=mix(material.roughness, .78, max(gFrost,gSnow));
        material.clearcoat=mix(material.clearcoat, 1., max(gBead,uWet*.6))*(1.-max(gFrost,gSnow));`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if(gFrost+gSnow>0.){
          vec3 cell=floor(vObj*95.); float h=lhash1(cell);
          float tw=step(.982,h)*(.5+.5*sin(uTime*(2.+h*3.)+h*40.));
          totalEmissiveRadiance+=vec3(1.)*tw*max(gFrost,gSnow)*.9;
        }`)
      .replace('#include <colorspace_fragment>', `#include <colorspace_fragment>
        gl_FragColor.rgb=mix(gl_FragColor.rgb, uFogColor, uFog);`);
  };
  m.customProgramCacheKey = () => 'lemon-peel-v1';
  return m;
}

function fleshMaterial(U){
  const m = new T.MeshPhysicalMaterial({ color: 0xffffff, roughness: .2, clearcoat: 1, clearcoatRoughness: .06, side: T.DoubleSide });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nattribute float aRho; varying float vRho;\n${VS_HEAD}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvRho=aRho;\n${VS_BODY}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vRho; ${VS_HEAD}
        uniform float uFog; uniform vec3 uFogColor;
        ${NOISE}
        float gWet, gRough, gGlow; vec2 gSlope;
        vec3 vesicle(vec2 q){ vec2 c=floor(q); float b=9.; vec2 bp=vec2(0);
          for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++){ vec2 o=vec2(x,y); vec2 h=fract(sin(vec2(dot(c+o,vec2(127.1,311.7)),dot(c+o,vec2(269.5,183.3))))*43758.5453);
            vec2 fp=c+o+.15+.7*h; vec2 d=q-fp; float dd=dot(d,d); if(dd<b){ b=dd; bp=fp; } }
          return vec3(q-bp, sqrt(b)); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float rho=vRho; float th=atan(vObj.x, vObj.z);
          const float N=10.;
          float wob=(vnoise3(vec3(th*3.,rho*4.,1.))-.5)*.05;
          float seg=th/(6.2831853/N)+wob; float fi=floor(seg); float jit=(fract(sin(fi*91.7)*437.5)-.5)*.10;
          float fs=fract(seg+jit);
          float segW=(6.2831853/N)*max(rho,.05);
          float arc=min(fs,1.-fs)*segW;
          float memW=.006+.016*(1.-rho)*(1.-rho)+.004*vnoise3(vec3(rho*30.,fi,2.));
          float membrane=1.-smoothstep(memW*.5, memW, arc);
          vec3 peel=s2l(vec3(.98,.80,.12)), pith=s2l(vec3(.99,.97,.89)), core=s2l(vec3(.98,.96,.86));
          vec3 lite=s2l(vec3(.99,.90,.44)), deep=s2l(vec3(.96,.73,.07));
          vec2 q=vec2(rho*10.5, (fs-.5)*segW*34.+fi*7.13);
          vec3 v=vesicle(q);
          float cell=1.-smoothstep(.18,.46,v.z), edge=smoothstep(.30,.52,v.z);
          float tone=fract(sin(dot(floor(q-v.xy+.5),vec2(12.9,78.2)))*437.5);
          vec3 flesh=mix(deep, lite, .12+.5*tone*cell+.2*smoothstep(.25,.85,rho));
          flesh=mix(flesh, s2l(vec3(1.,.94,.70)), edge*.38);
          float zFlesh=smoothstep(.10,.13,rho+wob*.3)*(1.-smoothstep(.875,.89,rho));
          float zPith=smoothstep(.875,.89,rho)*(1.-smoothstep(.958,.966,rho));
          float zPeel=smoothstep(.958,.966,rho);
          float fib=vnoise3(vec3(th*60.,rho*8.,3.));
          vec3 col=mix(core, pith*.97, .3*fib);
          col=mix(col, flesh, zFlesh*(1.-membrane));
          col=mix(col, mix(pith, lite, .25), zFlesh*membrane);
          col=mix(col, mix(pith, s2l(vec3(.97,.93,.72)), .5*fib+.4*smoothstep(.89,.96,rho)), zPith);
          col=mix(col, peel, zPeel);
          float hasSeed=step(.55, fract(sin(fi*17.3)*91.1));
          vec2 sp=vec2((rho-.27)/.085, (fs-.5)*segW/.03);
          float seed=hasSeed*(1.-smoothstep(.8,1.,length(sp)))*zFlesh;
          col=mix(col, s2l(vec3(.96,.92,.78)), seed);
          diffuseColor.rgb=col;
          gWet=zFlesh*(1.-membrane)*(1.-seed);
          gRough=mix(.55,.045,gWet); gRough=mix(gRough,.40,zPeel); gRough=mix(gRough,.62,zPith);
          gGlow=gWet*(.55+.45*cell);
          gSlope=-v.xy*cell*4.6*gWet;
          gSlope.y+=(fs-.5)*2.4*zFlesh;
          gSlope.x+=(vnoise3(vec3(th*9.,rho*12.,5.))-.5)*.8*zFlesh;
        }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          mat3 NM=mat3(vNMx,vNMy,vNMz);
          vec2 r2=normalize(vObj.xz+1e-5); vec3 tR=vec3(r2.x,0.,r2.y); vec3 tA=vec3(r2.y,0.,-r2.x);
          vec3 n=normalize(vObjN);
          vec3 np=normalize(n+.5*(gSlope.x*tR*.6+gSlope.y*tA));
          normal=normalize(NM*np);
        }`)
      .replace('#include <clearcoat_normal_fragment_begin>', '#include <clearcoat_normal_fragment_begin>\nclearcoatNormal=normalize(mix(clearcoatNormal, normal, .85));')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.roughness=gRough; material.clearcoat*=gWet;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance=s2l(vec3(.99,.78,.22))*.07*gGlow;')
      .replace('#include <colorspace_fragment>', '#include <colorspace_fragment>\ngl_FragColor.rgb=mix(gl_FragColor.rgb, uFogColor, uFog);');
  };
  m.customProgramCacheKey = () => 'lemon-flesh-v1';
  return m;
}

/* soft contact shadow — a blurred ellipse, steered by the light */
function shadowTexture(){
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(.45, 'rgba(0,0,0,.55)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  const t = new T.CanvasTexture(c); return t;
}

/* ---------------- stage ---------------- */
export function createStage(){
  const canvas = document.createElement('canvas');
  canvas.className = 'lemoncanvas';
  canvas.setAttribute('aria-hidden', 'true');
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.NeutralToneMapping;
  renderer.setClearColor(0x000000, 0);

  const scene = new T.Scene();
  const pm = new T.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new T.RoomEnvironment(), .04).texture;
  pm.dispose();
  scene.environmentIntensity = .6;

  const camera = new T.PerspectiveCamera(22, 1, .1, 80);
  const key = new T.DirectionalLight(0xfff4e0, 2.9); key.position.set(-3.5, 6, 4.5);
  const rim = new T.DirectionalLight(0xffe7a8, 1.1); rim.position.set(4, 2.5, -5);
  const hemi = new T.HemisphereLight(0xfff7e0, 0xd8cfa8, .35);
  const flash = new T.DirectionalLight(0xdfe8ff, 0); flash.position.set(1, 8, 3);
  scene.add(key, rim, hemi, flash);

  const U = {
    uWet: { value: 0 }, uFrost: { value: 0 }, uSnow: { value: 0 }, uFog: { value: 0 },
    uTime: { value: 0 }, uFogColor: { value: new T.Color('#FFFDF4') }
  };
  const peelM = peelMaterial(U), fleshM = fleshMaterial(U);
  const SEG = 150, ROWS = 140;
  const geo = {
    whole: peelGeometry(Y_BOT, Y_TOP, SEG, ROWS),
    top: peelGeometry(0, Y_TOP, SEG, Math.round(ROWS * .55)),
    bot: peelGeometry(Y_BOT, 0, SEG, Math.round(ROWS * .5)),
    capTop: capGeometry(SEG, true), capBot: capGeometry(SEG, false)
  };

  /* hierarchy: root(position, bob) → spin(yaw) → tilt → body(long axis to +X) */
  const root = new T.Group(), spin = new T.Group(), tilt = new T.Group(), body = new T.Group();
  body.rotation.z = -Math.PI / 2;
  root.add(spin); spin.add(tilt); tilt.add(body); scene.add(root);
  const whole = new T.Mesh(geo.whole, peelM);
  body.add(whole);

  /* halves for the intro cut: pivots sit on the cut plane */
  const halfR = new T.Group(), halfL = new T.Group();
  const hbR = new T.Group(), hbL = new T.Group(); hbR.rotation.z = hbL.rotation.z = -Math.PI / 2;
  hbR.add(new T.Mesh(geo.top, peelM), new T.Mesh(geo.capTop, fleshM));
  hbL.add(new T.Mesh(geo.bot, peelM), new T.Mesh(geo.capBot, fleshM));
  halfR.add(hbR); halfL.add(hbL);
  halfR.visible = halfL.visible = false;
  tilt.add(halfR, halfL);

  const shadowMat = new T.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false, opacity: .22, color: 0x2a2410 });
  const shadow = new T.Mesh(new T.PlaneGeometry(1, 1), shadowMat);
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = -1.02; shadow.renderOrder = -1;
  scene.add(shadow);

  /* precipitation particles (instanced thin streaks / soft flakes) */
  const PN = 90;
  const rainGeo = new T.PlaneGeometry(.012, .34), snowGeo = new T.CircleGeometry(.035, 10);
  const precipMat = new T.MeshBasicMaterial({ color: 0x7d8fa3, transparent: true, opacity: .35, depthWrite: false });
  const rain = new T.InstancedMesh(rainGeo, precipMat, PN), snow = new T.InstancedMesh(snowGeo, precipMat, PN);
  rain.frustumCulled = snow.frustumCulled = false;
  rain.visible = snow.visible = false;
  scene.add(rain, snow);
  const drops = Array.from({ length: PN }, () => ({ x: (Math.random() - .5) * 9, y: Math.random() * 6 - 2, z: Math.random() * 3 - 1.2, s: .7 + Math.random() * .6, ph: Math.random() * 6.28 }));
  const tmp = new T.Object3D();

  return {
    T, canvas, renderer, scene, camera, U, root, spin, tilt, body, whole, halfR, halfL, shadow, shadowMat, key, rim, hemi, flash,
    rain, snow, drops, tmp, precipMat, PN,
    async warm(){
      const prev = [halfR.visible, halfL.visible];
      halfR.visible = halfL.visible = true;
      try{ await renderer.compileAsync(scene, camera); }catch(e){ renderer.compile(scene, camera); }
      [halfR.visible, halfL.visible] = prev;
    },
    dispose(){
      Object.values(geo).forEach(g => g.dispose()); peelM.dispose(); fleshM.dispose(); shadowMat.map.dispose(); shadowMat.dispose();
      rainGeo.dispose(); snowGeo.dispose(); precipMat.dispose(); scene.environment?.dispose(); renderer.dispose();
    }
  };
}
