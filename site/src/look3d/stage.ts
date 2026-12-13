// @ts-nocheck
// One object for the whole page: the BandWith mark as physical pads.
// mark -> a year of dates -> one date -> the floor under the phone -> the mark again, as the app's tools -> a map of players -> the mark again
import * as THREE from 'three';
import { softGL } from './soft';
import { pause } from '../core/pause';

const COLS = 26, ROWS = 14, N = COLS * ROWS, LIME_I = 7;
const LIME = new THREE.Color('#d5fb46'), DARK = new THREE.Color('#242424');
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = t => t * t * t * (t * (6 * t - 15) + 10);
const rnd = i => { const s = Math.sin(i * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };

// rounded pad, nine-sliced in the vertex shader so corners never stretch
function padGeometry(seg, bev) {
  const pos = [], dir = [], bv = [], nor = [], idx = [];
  const ring = [];
  for (let q = 0; q < 4; q++) for (let s = 0; s <= seg; s++) {
    const a = (q + s / seg) * Math.PI / 2;
    const sx = q === 0 || q === 3 ? 1 : -1, sy = q < 2 ? 1 : -1;
    ring.push([sx, sy, Math.cos(a), Math.sin(a)]);
  }
  const L = ring.length, rows = [];
  for (const sz of [1, -1]) for (let k = 0; k <= bev; k++) {
    const f = (sz > 0 ? 1 - k / bev : k / bev) * Math.PI / 2, c = Math.cos(f), s = Math.sin(f);
    rows.push(pos.length / 3);
    for (const [sx, sy, dx, dy] of ring) { pos.push(sx, sy, sz); dir.push(dx, dy); bv.push(c, s); const t = s > .999 ? .07 : 0; const n = new THREE.Vector3(dx * (c + t), dy * (c + t), sz * s).normalize(); nor.push(n.x, n.y, n.z); }
  }
  for (let r = 0; r < rows.length - 1; r++) for (let i = 0; i < L; i++) { const a = rows[r] + i, b = rows[r] + (i + 1) % L, c = rows[r + 1] + i, d = rows[r + 1] + (i + 1) % L; idx.push(a, c, b, b, c, d); }
  for (const [sz, row] of [[1, rows[0]], [-1, rows[rows.length - 1]]]) {
    let prev = row; for (const q of [.8, .58, .34]) { const at = pos.length / 3; for (const [sx, sy, dx, dy] of ring) { pos.push(sx * q, sy * q, sz); dir.push(dx * q, dy * q); bv.push(0, 1); const n = new THREE.Vector3(dx * .07 * q, dy * .07 * q, sz).normalize(); nor.push(n.x, n.y, n.z); } for (let i = 0; i < L; i++) { const a = prev + i, b = prev + (i + 1) % L, c = at + i, d = at + (i + 1) % L; sz > 0 ? idx.push(a, b, c, b, d, c) : idx.push(a, c, b, b, c, d); } prev = at; }
    const c = pos.length / 3; pos.push(0, 0, sz); dir.push(0, 0); bv.push(0, 1); nor.push(0, 0, sz);
    for (let i = 0; i < L; i++) { const a = prev + i, b = prev + (i + 1) % L; sz > 0 ? idx.push(c, a, b) : idx.push(c, b, a); }
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aDir', new THREE.Float32BufferAttribute(dir, 2));
  g.setAttribute('aBev', new THREE.Float32BufferAttribute(bv, 2));
  g.setIndex(idx);
  return g;
}

function studio(renderer) {
  const s = new THREE.Scene(), add = (w, h, x, y, z, c, i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: 2 })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  s.background = new THREE.Color(0x050505);
  add(9, 3, -3, 8, 5, '#ffffff', 5.5); add(1.2, 9, -9, 1, 3, '#ffffff', 4); add(1, 8, 9, 2, 1, '#e8f5c0', 3); add(10, 1, 0, -8, 4, '#d5fb46', 1.6); add(3, 3, 5, 5, 8, '#ffffff', 1.6);
  const p = new THREE.PMREMGenerator(renderer), t = p.fromScene(s, .035).texture; p.dispose(); return t;
}

export async function createStage(canvas, { faces, reduced, tr = (d) => d }) {
  const soft = softGL(); /* no graphics acceleration: a sixth of the pixels, no smoothing, a few frames a second (soft.ts) */
  await pause(); /* built in short pieces (core/pause.ts): the page answers in between */
  /* three.js draws on a canvas of its own, out of the page, until its first frame is ready (warmUp below) */
  const work = document.createElement('canvas'); work.setAttribute('aria-hidden', 'true'); let shown = canvas;
  const renderer = new THREE.WebGLRenderer({ canvas: work, antialias: !soft, alpha: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0, 0); renderer.toneMapping = THREE.NoToneMapping; await pause();
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(28, 1, .1, 120), D = 20; cam.position.z = D;
  scene.environment = studio(renderer); scene.environmentIntensity = .62; await pause();
  const key = new THREE.DirectionalLight('#fff', 1.5); key.position.set(-5, 9, 10); scene.add(key);
  const glowL = new THREE.PointLight('#d5fb46', 0, 14, 1.6), ptrL = new THREE.PointLight('#fff', 0, 9, 1.8);
  const G = new THREE.Group(); scene.add(G); G.add(glowL, ptrL);

  // the label of a pad is ink inside its own surface: same light, same perspective, no second layer
  const LAB = 8, P = 1.125, MARK = [[-P, P], [-P, 0], [-P, -P], [0, -P / 2], [P, P], [P, 0], [P, -P], [0, P]];
  const labels = MARK.map((m, i) => { const c = document.createElement('canvas'); c.width = 512; c.height = i === 3 ? 1250 : 512; const t = new THREE.CanvasTexture(c); t.anisotropy = 16; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return { c, t }; });
  const atlas = document.createElement('canvas'); atlas.width = 2048; atlas.height = 1024;
  const atlasT = new THREE.CanvasTexture(atlas); atlasT.anisotropy = 16; atlasT.generateMipmaps = true; atlasT.minFilter = THREE.LinearMipmapLinearFilter;
  const U = { uNum: { value: 0 }, uAtlas: { value: atlasT }, uVis: { value: new Float32Array(LAB) } }; labels.forEach((l, i) => { U['uL' + i] = { value: l.t }; });
  const mat = new THREE.MeshStandardMaterial({ color: '#fff', roughness: .36, metalness: .03 });
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = 'attribute vec2 aDir,aBev,aRG;attribute vec3 aHalf;attribute vec3 aId;varying float vG,vTop;varying vec2 vF;flat varying vec3 vI;\n' + s.vertexShader.replace('#include <begin_vertex>', `float R=min(aRG.x,min(aHalf.x,aHalf.y));float B=min(.1*aRG.x/.34,min(R*.9,aHalf.z));vG=aRG.y;vI=aId;vTop=position.z;
      vec3 transformed=vec3(position.xy*(aHalf.xy-R)+aDir*(R-B+B*aBev.x),position.z*(aHalf.z-B+B*aBev.y));vF=transformed.xy/max(aHalf.xy-B,.001);`);
    s.fragmentShader = `varying float vG,vTop;varying vec2 vF;flat varying vec3 vI;uniform sampler2D uAtlas,${labels.map((_, i) => 'uL' + i).join(',')};uniform float uNum;uniform float uVis[${LAB}];
      vec4 lab(int i,vec2 u,vec2 a,vec2 b){${labels.map((_, i) => `if(i==${i})return textureGrad(uL${i},u,a,b)*uVis[${i}];`).join('')}return vec4(0.);}\n` + s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 gx=dFdx(vF),gy=dFdy(vF);float ink=0.;vec3 inkC=vec3(.93);bool cap=vTop>.5&&max(abs(vF.x),abs(vF.y))<1.;
        if(cap&&vI.y>.5){vec4 t=lab(int(vI.y-.5),vF*.5+.5,gx*.36,gy*.36);ink=min(1.,t.r+t.g);inkC=vI.z>.5?vec3(.0):mix(vec3(.93),vec3(.33),t.g/max(ink,.001));}
        else if(cap&&vI.x>.5&&uNum>.01){float n=floor(vI.x+.5),br=step(32.5,n);n-=br*32.;vec2 c=(vec2(mod(n,8.),floor(n/8.))+clamp(vF*vec2(.5,-.5)+.5,.01,.99))/vec2(8.,4.);ink=textureGrad(uAtlas,vec2(c.x,1.-c.y),gx*.045,gy*vec2(.09)).r*uNum;inkC=mix(vec3(.2),vec3(.93),br);}
        diffuseColor.rgb=mix(diffuseColor.rgb,inkC,ink);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.62,ink);')
      .replace('#include <emissivemap_fragment>', `float wall=clamp(.5-.5*vTop,0.,1.);
        totalEmissiveRadiance+=vI.z>.5?diffuseColor.rgb*vG:(vec3(.665,.965,.062)*wall*wall*2.2+diffuseColor.rgb*.5)*vG;totalEmissiveRadiance+=inkC*ink*step(vI.z,.5)*.22;`)
      .replace('#include <dithering_fragment>', `if(vI.z>.01){vec3 L=vec3(.8353,.9843,.2745),c=gl_FragColor.rgb*mix(1.,.28,ink);float m=max(c.r/L.r,c.g/L.g);vec3 q=L*min(m,1.)+(vec3(1.)-L)*smoothstep(1.06,1.7,m)*.42;gl_FragColor.rgb=mix(c,mix(q,L,clamp(vG-1.,0.,1.)),min(1.,vI.z)*(1.-ink));}`);
  };
  const block = (n, seg, bev) => { const geo = padGeometry(seg, bev), at = (name, k) => { const q = new THREE.InstancedBufferAttribute(new Float32Array(n * k), k); q.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(name, q); return q; };
    const half = at('aHalf', 3), rg = at('aRG', 2), id = at('aId', 3), mesh = new THREE.InstancedMesh(geo, mat, n); mesh.frustumCulled = false; mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); G.add(mesh); return { half, rg, id, mesh }; };
  const near = block(8, 16, 7), field = block(N - 8, 6, 3);

  // centred by what is inked, not by the box of the glyph
  const numbers = () => { const x = atlas.getContext('2d'); x.globalAlpha = 1; x.fillStyle = '#000'; x.fillRect(0, 0, 2048, 1024); x.fillStyle = '#f00'; x.font = '700 138px neue-haas-grotesk-display'; x.letterSpacing = '-6px'; x.textAlign = 'left'; x.textBaseline = 'alphabetic'; const H = x.measureText('0'), up = H.actualBoundingBoxAscent, dn = H.actualBoundingBoxDescent; for (let n = 1; n < 32; n++) { const m = x.measureText(n), w = m.actualBoundingBoxRight + m.actualBoundingBoxLeft; x.fillText(n, (n % 8 + .5) * 256 - w / 2 + m.actualBoundingBoxLeft, ((n >> 3) + .5) * 256 + (up - dn) / 2); } atlasT.needsUpdate = true; };
  const print = (i, data0) => { const data = tr(data0), l = labels[i], x = l.c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, l.c.width, l.c.height); faces(x, data, l.c.width, l.c.height, i === LIME_I && !data.plain); l.t.needsUpdate = true; };

  let W = 1, H = 1, portrait = false, vw = 1, vh = 1, cells = [], rect = null, box = null, T = 0, goal = 0, live = true;
  const pads = Array.from({ length: N }, (_, i) => ({ i, r: rnd(i), r2: rnd(i + 900), hit: 0, press: 0, flip: 0, flipGoal: 0 }));

  function layoutCells() {
    const cols = portrait ? ROWS : COLS, rows = portrait ? COLS : ROWS, all = [];
    const dc = portrait ? 8 : 17, dr = portrait ? 10 : 6;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) all.push({ x: c - (cols - 1) / 2, y: (rows - 1) / 2 - r, c, r, d: Math.hypot(c - dc, r - dr) });
    const date = all.splice(all.findIndex(a => a.c === dc && a.r === dr), 1)[0];
    all.sort((a, b) => a.d - b.d); all.splice(LIME_I, 0, date); cells = all; const y0 = Date.UTC(2027, 4, 15); cells.forEach((a, i) => { const dd = new Date(y0 + ((a.r - dr) * cols + a.c - dc) * 864e5); const A = i < 8 ? near : field; a.n = i === LIME_I ? 0 : dd.getUTCDate() + (dd.getUTCMonth() === 4 ? 32 : 0); });
    const far = Math.max(...all.map(a => a.d)); pads.forEach((p, i) => { p.cell = cells[i]; p.delay = cells[i].d / far; });
  }

  // each layout writes one pad into o, and the group into g
  const o = {}, a = {}, b = {}, ga = {}, gb = {};
  // the mark is fitted to a real box on the page: project its corners, compare, correct
  const fits = [0, 1, 2].map(() => ({ s: 1, x: 0, y: 0, rx: 0, ry: 0, rz: 0 })), fm = new THREE.Matrix4(), fq = new THREE.Quaternion(), fe = new THREE.Euler(), fv = new THREE.Vector3(), fs = new THREE.Vector3();
  function fit(g, b, rx, ry, rz) { g.rx = rx; g.ry = ry; g.rz = rz; g.x = g.y = 0; g.s = 1; if (!b) return; const bw = b[2] - b[0], bh = b[3] - b[1];
    for (let n = 0; n < 7; n++) { fm.compose(fv.set(g.x, g.y, 0), fq.setFromEuler(fe.set(rx, ry, rz)), fs.setScalar(g.s)); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      MARK.forEach((m, i) => { const hy = i === 3 ? 1.0625 : .5; for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const z of [-.27, .27]) for (const [kx, ky] of [[0, .34], [.34, 0], [.1, .1]]) { fv.set(m[0] + sx * (.5 - kx), m[1] + sy * (hy - ky), z).applyMatrix4(fm).project(cam); const px = (fv.x + 1) / 2 * vw, py = (1 - fv.y) / 2 * vh; x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py); } });
      g.s *= Math.min(bw / (x1 - x0), bh / (y1 - y0)); g.x += ((b[0] + b[2]) / 2 - (x0 + x1) / 2) / vw * W; g.y -= ((b[1] + b[3]) / 2 - (y0 + y1) / 2) / vh * H; } }
  const heroG = g => Object.assign(g, fits[0]);
  const yearFit = () => portrait ? W * 1.5 / ROWS : Math.max(W * 1.16 / COLS, H * 1.3 / ROWS);
  const LAY = [
    (p, i, o) => { if (i < 8) { o.x = MARK[i][0]; o.y = MARK[i][1]; o.z = 0; o.hx = .5; o.hy = i === 3 ? 1.0625 : .5; o.hz = .27; } else { o.x = p.cell.x * .16; o.y = p.cell.y * .16; o.z = -1.6; o.hx = o.hy = 0; o.hz = 0; } o.R = .34; o.lime = i === LIME_I ? 1 : 0; o.k = 1; o.rx = 0; o.ry = 0; },
    (p, i, o, t) => { o.x = p.cell.x; o.y = p.cell.y; o.z = Math.sin(p.cell.x * .45 + t * 1.1) * Math.cos(p.cell.y * .5 + t * .8) * .22; o.hx = o.hy = .435; o.hz = .2; o.R = .296; o.lime = i === LIME_I ? 1 : 0; o.k = .55 + .45 * p.r; o.rx = o.ry = 0; if (i === LIME_I) o.z = .7; },
    (p, i, o) => { if (i === LIME_I && rect) { o.x = (rect.x + rect.w / 2) / vw * W - W / 2; o.y = H / 2 - (rect.y + rect.h / 2) / vh * H; o.hx = rect.w / vw * W / 2; o.hy = rect.h / vh * H / 2; o.hz = .1; o.z = -.1; o.R = rect.r / vh * H; o.lime = 1; o.k = 1; o.rx = o.ry = 0; } else { const v = (p.cell.y - 1) * 1.1; o.x = p.cell.x * 1.1; o.y = -H * .4 + v * .34; o.z = -v * .94 - 5; o.hx = o.hy = .47; o.hz = .2; o.R = .32; o.lime = 0; o.k = .0; o.rx = -1.22; o.ry = 0; } },
    (p, i, o, t) => { LAY[2](p, i, o); if (i === LIME_I) { o.hx = o.hy = o.hz = 0; return; } const w = Math.sin(p.cell.x * .55 - t * 1.4) + Math.sin(p.cell.y * .9 + t * 1.1 + p.cell.x * .2); o.y += w * .16; o.z += w * .06; o.k = (.5 + .28 * w) * clamp(1.15 - (p.cell.y + 7) / 14); },
    (p, i, o) => { LAY[0](p, i, o); o.lime = i < 8 ? p.sl || 0 : 0; },
    (p, i, o, t) => { const d = Math.hypot(p.cell.x - map.x, p.cell.y - map.y), w = Math.sin(d * 1.15 - t * 2.1); o.x = p.cell.x; o.y = p.cell.y; o.z = w * .3 * Math.exp(-d * .09); o.hx = o.hy = .435; o.hz = .2; o.R = .296; const m = p.m || 0; o.z += m * 1.5; o.lime = m; o.k = (.6 + .6 * Math.max(0, w) * Math.exp(-d * .1)) * clamp(1.12 - (p.cell.y + 4) / 9) * (1 - m) + m; o.rx = o.ry = 0; },
    (p, i, o) => { LAY[0](p, i, o); if (i < 8) { const q = (i / 8) * Math.PI * 2; o.x = Math.cos(q) * 3.4; o.y = Math.sin(q) * 2.4 - 1; o.z = -3 + p.r * 7; o.rx = (p.r - .5) * 5; o.ry = (p.r2 - .5) * 5; } },
    (p, i, o) => LAY[0](p, i, o)
  ];
  const GRP = [heroG,
    g => { g.s = yearFit(); g.x = portrait ? -W * .05 : 0; g.y = -H * .03; g.rx = -.74; g.ry = 0; g.rz = portrait ? -.12 : -.2; },
    g => { g.s = 1; g.x = g.y = g.rx = g.ry = g.rz = 0; }, g => { g.s = 1; g.x = g.y = g.rx = g.ry = g.rz = 0; },
    g => Object.assign(g, fits[2]),
    g => { g.s = yearFit() * (portrait ? 1 : .96); g.x = 0; g.y = portrait ? -H * .1 : -H * .25; g.rx = -.95; g.ry = 0; g.rz = .14; },
    g => { GRP[7](g); g.rx -= .5; g.ry += 1; },
    g => Object.assign(g, fits[1])];
  const map = { x: 0, y: 0 };
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), col = new THREE.Color();
  const ptr = { x: 0, y: 0, on: 0, goal: 0, lx: 99, ly: 99, px: 0, py: 0 }, ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(), hitP = new THREE.Vector3(), nrm = new THREE.Vector3();
  let sel = -1, groove = null, onStep = null, lastStep = -1, t0 = performance.now(), intro = reduced ? 9 : 0, last = 0, dpr = soft ? .4 : Math.min(devicePixelRatio || 1, 2), slow = .016, due = true;

  function locate() { ndc.set(ptr.px / vw * 2 - 1, 1 - ptr.py / vh * 2); ray.setFromCamera(ndc, cam); nrm.set(0, 0, 1).applyQuaternion(G.quaternion); plane.setFromNormalAndCoplanarPoint(nrm, G.position); if (ray.ray.intersectPlane(plane, hitP)) { G.worldToLocal(hitP); ptr.lx = hitP.x; ptr.ly = hitP.y; } }

  /* The light, the shaders and the first frame are built on a canvas out of the page; it takes the page's canvas
     place once the graphics process says it has finished them (a fence). That takes a moment, seconds on a processor
     with no graphics card, and a canvas on the page is read back as soon as it is drawn on: the page would wait for
     all of it in one long task. Out of the page, nothing waits (Lighthouse 12-12). Until then the page's canvas stays
     as it always was before the first frame: empty.
     There is no deadline: the canvas used to be shown anyway after six seconds, and on a machine that needed longer
     (no graphics card and a busy processor) that was the very wait this avoids, 1.3 to 4.6 seconds in one task
     (12-13). A lost context has no fence left to answer: then the canvas takes its place at once, ready for the
     context to come back. */
  const gl = renderer.getContext(); let warm = gl.fenceSync ? 0 : 2, fence = null;
  const show = () => { work.id = canvas.id; work.className = canvas.className; work.style.cssText = canvas.style.cssText; canvas.replaceWith(work); shown = work; };
  if (warm) show();
  function warmUp(now) {
    if (warm === 0) { renderer.render(scene, cam); fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); warm = 1; return false; }
    if (!gl.isContextLost() && gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED) return false; /* not done yet: the page's canvas stays empty, and the page free */
    gl.deleteSync(fence); fence = null; warm = 2; show(); t0 = now; last = 0; due = true; return true; /* the intro starts now, on screen */
  }

  function frame(now) {
    let first = false; if (warm < 2) { if (!warmUp(now)) return; first = true; } /* the frame that swaps the canvas in is always drawn, paused or not */
    if (soft && !due && now - last < (intro < 4 || Math.abs(goal - T) > .002 || ptr.goal > 0 || ptr.on > .02 || pads.some(p => p.next || p.flipGoal - p.flip > .01 || p.press > .05) ? 150 : 600)) return; /* still scene: under two frames a second */
    due = false;
    const dt = Math.min(soft ? .16 : .05, (now - last) / 1000 || .016); last = now; if (!live && !first) return;
    const t = (now - t0) / 1000; intro += dt;
    T += (goal - T) * (reduced || Math.abs(goal - T) > 1.5 ? 1 : 1 - Math.exp(-dt * 9)); if (Math.abs(goal - T) < .0004) T = goal;
    const k = Math.min(LAY.length - 2, Math.floor(T)), f = clamp(T - k), st = k === 0 ? .9 : k === 1 ? .35 : .25, gf = smooth(f);
    GRP[k](ga); GRP[k + 1](gb);
    const inHero = (T < 1 ? 1 - T : T > 6 ? T - 6 : 0), inKit = clamp(1 - Math.abs(T - 4) * 2.5), inMark = Math.max(inHero, inKit);
    ptr.on += (ptr.goal - ptr.on) * (1 - Math.exp(-dt * 6)); ptr.x += ((ptr.px / vw - .5) - ptr.x) * (1 - Math.exp(-dt * 4)); ptr.y += ((ptr.py / vh - .5) - ptr.y) * (1 - Math.exp(-dt * 4));
    G.position.set(lerp(ga.x, gb.x, gf), lerp(ga.y, gb.y, gf), 0); G.scale.setScalar(lerp(ga.s, gb.s, gf));
    const sway = reduced ? 0 : inMark; G.rotation.set(lerp(ga.rx, gb.rx, gf) + sway * (ptr.y * .22 + Math.sin(t * .5) * .03), lerp(ga.ry, gb.ry, gf) + sway * (ptr.x * .34 + Math.sin(t * .37) * .05), lerp(ga.rz, gb.rz, gf)); G.updateMatrixWorld();
    if (ptr.on > .01) locate();
    if (groove && !reduced && inHero > .6) { const s = Math.floor(t / (60 / 104 / 4)) % 16; if (s !== lastStep) { lastStep = s; groove.forEach((g, i) => { if (g[s]) pads[i].hit = Math.max(pads[i].hit, g[s] * .7); }); } }
    U.uNum.value = T < 2 ? clamp((T - .45) * 2.4) * clamp((1.7 - T) * 2) : 0;
    field.mesh.visible = T > .001 && T < 6.999 && Math.abs(T - 4) > .001;
    for (let i = 0; i < (field.mesh.visible ? N : 8); i++) {
      const p = pads[i], S = i < 8 ? near : field, j = i < 8 ? i : i - 8; LAY[k](p, i, a, t); let q = 0;
      if (f > 0) { LAY[k + 1](p, i, b, t); const dl = k === 6 ? i / 10 : p.delay; q = smooth(clamp(f * (1 + st) - dl * st)); if (k === 0 && i === LIME_I) q = smooth(f); for (const h in a) o[h] = lerp(a[h], b[h], q); } else for (const h in a) o[h] = a[h];
      p.hit *= Math.exp(-dt * 7); if (i < 8) { p.sl = p.sl || 0; p.sl += ((sel === i ? 1 : 0) - p.sl) * (1 - Math.exp(-dt * 10)); } let z = o.z, gl = 0, ry = o.ry, rx = o.rx;
      if (i < 8 && inMark > 0) {
        if (!reduced && T < 1 && intro < 2.4) { const s = clamp((intro - .12 - i * .115) / .5), e = s < 1 ? (1 - s) * (1 - s) * 7 : 0; z += e; rx += e * .1; if (s >= 1 && !p.landed) { p.landed = 1; p.hit = 1.1; pads.forEach((n, j) => { if (j < i) n.hit = Math.max(n.hit, .35); }); } if (s <= 0) o.hx = o.hy = 0; }
        z += p.hit * .2 * inMark; gl = p.hit * .34 * inMark;
        p.flip += (p.flipGoal - p.flip) * (1 - Math.exp(-dt * 8)); if (p.flipGoal - p.flip < .01) p.flip = p.flipGoal; const fr = p.flip - Math.floor(p.flip); if (p.next && p.flip > p.flipGoal - .5) { print(i, p.next); p.next = null; }
        ry += (fr < .5 ? fr : fr - 1) * Math.PI; z += Math.sin(fr * Math.PI) * .55;
      }
      if (ptr.on > .01 && (T < 1.9 || inKit > .5)) { const d2 = (o.x - ptr.lx) ** 2 + (o.y - ptr.ly) ** 2, e = Math.exp(-d2 * (T < .5 || inKit > .5 ? 2.6 : .55)) * ptr.on; z -= e * (T < .5 || inKit > .5 ? .2 : -.55); gl += e * (T < .5 || inKit > .5 ? .05 : .1); }
      p.press *= Math.exp(-dt * 9); z -= p.press * .3;
      E.set(rx, ry, 0); Q.setFromEuler(E); M.compose(V.set(o.x, o.y, z), Q, one); S.mesh.setMatrixAt(j, M);
      S.half.setXYZ(j, o.hx, o.hy, Math.max(.0001, o.hz)); S.rg.setXY(j, Math.max(.0001, o.R), i === LIME_I && T > 1.3 && T < 3 ? .3 + clamp((T - 1.3) * 2.6) * 1.7 : Math.min(1, gl + o.lime * (.3 + p.hit * .2)));
      const vis = i < 8 ? Math.max(inKit > 0 ? clamp((T - 3.6) * 4) * clamp((4.4 - T) * 4) : 0, i === LIME_I ? (T < 1.02 ? 1 : T < 6 ? clamp(1 - (T - 1.02) * 3.2) : 1) : clamp(1 - T * 4) + clamp((T - 6.6) * 3)) : 0; if (i < 8) U.uVis.value[i] = vis;
      S.id.setXYZ(j, p.cell.n || 0, vis > .01 ? i + 1 : 0, o.lime);
      col.copy(DARK).multiplyScalar(clamp(o.k, 0, 1.4)).lerp(LIME, o.lime); S.mesh.setColorAt(j, col);
      if (i === (inKit > .5 ? sel : LIME_I)) { glowL.position.set(o.x, o.y, z + 1.3); glowL.intensity = (T < 1.6 || T > 5.9 || inKit > .5 ? 1 : 0) * (o.hx > .1 ? 1 : 0); } else if (inKit > .5 && sel < 0 && i === LIME_I) glowL.intensity = 0;
    }
    ptrL.position.set(ptr.lx, ptr.ly, 1.1); ptrL.intensity = ptr.on * (T < 1.9 || T > 3.6 ? 5 : 0);
    for (const S of [near, field]) if (S.mesh.visible) S.mesh.instanceMatrix.needsUpdate = S.mesh.instanceColor.needsUpdate = S.half.needsUpdate = S.rg.needsUpdate = S.id.needsUpdate = true;
    if (dpr > 1 && t > 3) { slow = slow * .95 + dt * .05; if (slow > .0225) { dpr = Math.max(1, dpr - .4); slow = .016; renderer.setPixelRatio(dpr); renderer.setSize(vw, vh, false); } }
    renderer.render(scene, cam); onStep && onStep(T);
  }

  return {
    /** The canvas on the page: the page's own until the first frame is ready, then the one three.js draws on. */
    get canvas() { return shown; },
    /** The pads are on the page (their first frame is drawn). */
    get ready() { return warm === 2; },
    frame, set live(v) { live = v; due = true; }, get T() { return T; }, N,
    set T(v) { goal = v; }, jump(v) { goal = T = v; }, set rect(r) { rect = r; }, set box(b) { fit(fits[0], b, -.2, portrait ? -.3 : -.5, .06); }, set endBox(b) { fit(fits[1], b, -.2, portrait ? .3 : .34, -.05); }, set kitBox(b) { fit(fits[2], b, portrait ? -.32 : -.22, portrait ? .22 : .46, -.04); }, set sel(i) { sel = i; }, set groove(g) { groove = g; }, set onStep(fn) { onStep = fn; },
    resize(w, h) { vw = w; vh = h; if (soft) dpr = Math.min(1, Math.max(.4, Math.sqrt(2e5 / (w * h)))); /* about 0.2 megapixels on any screen */ due = true; renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true); H = 2 * D * Math.tan(cam.fov * Math.PI / 360); W = H * cam.aspect; portrait = w / h < .95; layoutCells(); },
    words(list, instant) { list.forEach((d, i) => { if (instant) print(i, d); else { pads[i].next = d; setTimeout(() => { pads[i].flipGoal = Math.floor(pads[i].flipGoal) + 1; }, i * 38); } }); },
    print, numbers, pointer(x, y, on) { ptr.px = x; ptr.py = y; ptr.goal = on ? 1 : 0; },
    tap(x, y) { ptr.px = x; ptr.py = y; locate(); let best = -1; MARK.forEach((m, i) => { if (Math.abs(ptr.lx - m[0]) < .56 && Math.abs(ptr.ly - m[1]) < (i === 3 ? 1.12 : .56)) best = i; }); if (best >= 0 && (T < .4 || T > 6.6 || Math.abs(T - 4) < .3)) { this.hit(best); return best; } return -1; },
    pick(x, y) { ptr.px = x; ptr.py = y; locate(); let best = -1; MARK.forEach((m, i) => { if (Math.abs(ptr.lx - m[0]) < .56 && Math.abs(ptr.ly - m[1]) < (i === 3 ? 1.12 : .56)) best = i; }); return best; },
    hit(i) { const p = pads[i]; if (!p) return; p.press = 1; p.hit = 1.3; },
    match(list) { pads.forEach(p => { p.mGoal = 0; }); const ids = list.map(([x, y]) => { let best = 0, bd = 1e9; cells.forEach((c, i) => { const d = Math.hypot(c.x - x, c.y - y); if (d < bd) { bd = d; best = i; } }); pads[best].mGoal = 1; return best; }); clearInterval(this.mt); this.mt = setInterval(() => { let mv = false; pads.forEach(p => { const g = p.mGoal || 0, m = p.m || 0; if (Math.abs(g - m) > .002) { p.m = m + (g - m) * .13; mv = true; } else p.m = g; }); if (!mv) clearInterval(this.mt); }, 16); return ids; },
    project(i) { const p = pads[i]; V.set(p.cell.x, p.cell.y, 1.9).applyMatrix4(G.matrixWorld).project(cam); return [(V.x + 1) / 2 * vw, (1 - V.y) / 2 * vh]; },
    get portrait() { return portrait; }
  };
}
