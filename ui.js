/* Kilnborn: drawing, controls, panels and sound. The rules live in sim.js, the models in art.js. */
{
'use strict';
const $ = i => document.getElementById(i), S = Sim, { U, B, T, RES, DT, AGES } = S, T3 = THREE, clamp = S.clamp;
const store = { get(k) { try { return localStorage.getItem('kilnborn.' + k); } catch { return null; } }, set(k, v) { try { v === null ? localStorage.removeItem('kilnborn.' + k) : localStorage.setItem('kilnborn.' + k, v); } catch { /* storage may be off */ } } };
const svg = n => `<svg class="i"><use href="#${n}"/></svg>`, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
let G = null, demo = true, paused = false, speed = +(store.get('speed') || 1), sound = store.get('sound') !== 'off', touch = matchMedia('(pointer: coarse)').matches;
let sel = [], mode = null, boxOn = false, groups = {}, goalI = 0, pings = [], bits = [], marks = [];
const opt = { rivals: +(store.get('rivals') || 1), level: +(store.get('level') ?? 3) };
const cam = { x: 36, z: 36, d: 24, tx: 36, tz: 36, td: 24 };

/* ---------- scene ---------- */
const gl = $('gl'), ov = $('ov'), cx = ov.getContext('2d');
const ren = new T3.WebGLRenderer({ canvas: gl, antialias: true, powerPreference: 'high-performance' }); ren.outputEncoding = T3.sRGBEncoding; ren.shadowMap.enabled = true; ren.shadowMap.type = T3.PCFSoftShadowMap; ren.toneMappingExposure = 1.05;
let dpr = Math.min(devicePixelRatio || 1, touch ? 1.75 : 2), gfx = store.get('gfx') || 'auto', post = false; const scene = new T3.Scene(), eye = new T3.PerspectiveCamera(34, 1, 1, 260); scene.background = new T3.Color().setRGB(.006, .034, .045); scene.environment = Gfx.sky(ren);
const sun = new T3.DirectionalLight(0xffffff, 3); sun.castShadow = true; sun.shadow.mapSize.setScalar(touch ? 1536 : 2560); sun.shadow.bias = -.0006; sun.shadow.normalBias = .035; sun.shadow.radius = 2.2; scene.add(sun, sun.target);
const lens = new Gfx.Lens(ren), GU = Gfx.U; let day = Gfx.daylight(.2);
function setPost(on) { on = on && lens.ok; ren.toneMapping = on ? T3.NoToneMapping : T3.ACESFilmicToneMapping; if (on !== post) { post = on; scene.traverse(o => { if (o.material) o.material.needsUpdate = true; }); } if (post) lens.size(Math.round(VW * dpr), Math.round(VH * dpr)); }
/* detail levels, richest first: [pixel density, lens effects, plain surfaces, shadows] */
const TIERS = [[touch ? 1.75 : 2, 1, 0, 1], [1.25, 1, 0, 1], [1.25, 0, 0, 1], [1.25, 0, 1, 1], [1, 0, 1, 1], [1, 0, 1, 0]], sky = scene.environment, fill = new T3.HemisphereLight(0xffffff, 0xb98a60, 0); scene.add(fill); let tier = 0;
function setTier(n) {
  tier = clamp(n, 0, TIERS.length - 1); const [d, p, plain, sh] = TIERS[tier]; slow = frames = 0; dpr = Math.min(devicePixelRatio || 1, d); lush = !plain; sun.castShadow = !!sh; const q = plain ? 1024 : touch ? 1536 : 2560; if (sun.shadow.mapSize.x !== q) { sun.shadow.mapSize.setScalar(q); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
  if (Gfx.isLite !== !!plain) { scene.environment = plain ? null : sky; Gfx.lite(!!plain, [gMat, ...(sea ? [sea.material] : [])]); } size(); setPost(!!p); turfKey = '';
}
function applyGfx() { setTier(gfx === 'high' ? 0 : gfx === 'light' ? 3 : +(store.get('tier') || 0)); }
let lush = true; const mat = Gfx.material(), white = new T3.Color('#ffffff'), team = Art.TEAMS.map(t => Art.lin(t.c)), tint = {}; const col = c => tint[c] || (tint[c] = Art.lin(c));
class Pool {
  constructor(geo, cap, shadow = true, m = mat, vary = false) { if (vary) { geo = geo.clone(); geo.setAttribute('vr', this.v = new T3.InstancedBufferAttribute(new Float32Array(cap), 1)); } this.m = new T3.InstancedMesh(geo, m, cap); this.m.instanceColor = new T3.InstancedBufferAttribute(new Float32Array(cap * 3), 3); this.m.frustumCulled = false; this.m.castShadow = shadow; this.m.receiveShadow = shadow; this.cap = cap; this.n = 0; scene.add(this.m); }
  add(mx, c, vr = 0) { if (this.n >= this.cap) return; if (this.v) this.v.setX(this.n, vr); this.m.setMatrixAt(this.n, mx); this.m.instanceColor.setXYZ(this.n, c.r, c.g, c.b); this.n++; }
  flush() { this.m.count = this.n; this.m.visible = this.n > 0; this.m.instanceMatrix.needsUpdate = true; this.m.instanceColor.needsUpdate = true; if (this.v) this.v.needsUpdate = true; this.n = 0; }
}
const pools = { u: {}, a: {}, b: {}, n: {} };
for (const set of [Art.unit, Art.unitFar]) for (const k in set) { const cap = 330, id = set[k].body.uuid; set[k].pool = pools.u[id] = new Pool(set[k].body, cap, true, mat, true); set[k].parts.forEach(p => { const id = p.g.uuid; p.pool = pools.a[id] || (pools.a[id] = new Pool(p.g, cap * 2, true, mat, true)); }); }
for (const k in Art.building) pools.b[k] = new Pool(Art.building[k], ({ field: 120, hut: 120, site: 120, wallpost: 500, walllink: 1600, gatearch: 120, gateleaf: 240 })[k] || 60);
for (const k in Art.node) pools.n[k] = new Pool(Art.node[k], 1300);
const land = {}; for (const k in Art.decor) land[k] = new Pool(Art.decor[k], { grass: 5200, dry: 1800, bloom: 900, pebble: 900, palm: 160, boulder: 160 }[k], k === 'palm' || k === 'boulder' || k === 'pebble'); for (const k of ['grass', 'dry', 'bloom']) land[k].m.receiveShadow = true;
const smoke = new Gfx.Sprites(scene, 420, false), fire = new Gfx.Sprites(scene, 420, true), shadeS = new Gfx.Sprites(scene, 700, false, true), glowS = new Gfx.Sprites(scene, 160, true, true), wing = new Pool(Art.small.wing, 40, false);
const ball = new Pool(Art.small.ball, 400, false), chunk = new Pool(Art.small.chunk, 500), flagP = new Pool(Art.small.flag, 8), ringP = new Pool(Art.small.ring, 400, false, new T3.MeshBasicMaterial({ transparent: true, opacity: .95, depthWrite: false })); ringP.m.renderOrder = 2; const ringB = new Pool(new T3.RingGeometry(.955, 1, 56).rotateX(-1.5708), 90, false, ringP.m.material); ringB.m.renderOrder = 2;
const gMat = Gfx.material({ transparent: true, opacity: .8 }), wallG = new Pool(Art.building.wallpost, 70, false, gMat), linkG = new Pool(Art.building.walllink, 140, false, gMat), ghost = new T3.Mesh(Art.building.hut, gMat), pad = new T3.Mesh(new T3.PlaneGeometry(1, 1).rotateX(-1.5708), new T3.MeshBasicMaterial({ transparent: true, opacity: .45, depthWrite: false })); ghost.visible = pad.visible = false; scene.add(ghost, pad);

/* ---------- ground and sea ---------- */
let ground = null, sea = null, fogTex = null, fogNow = null, miniBase = null, wear = null, wearTex = null, scenery = [], turf = [];
function build() {
  const N = G.N, L = G.R.land; for (const m of [ground, sea]) if (m) { scene.remove(m); m.geometry.dispose(); }
  const n1 = S.noise(G.seed + 9), pos = [], cl = [], ix = [], D = 2, M = N * D + 1, raw = (x, y) => x < 0 || y < 0 || x >= N || y >= N ? -.5 : L[y * N + x];
  const at = (x, y) => { x -= .5; y -= .5; const a = Math.floor(x), b = Math.floor(y), u = x - a, w = y - b; return (raw(a, b) * (1 - u) + raw(a + 1, b) * u) * (1 - w) + (raw(a, b + 1) * (1 - u) + raw(a + 1, b + 1) * u) * w; };
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    const x = i / D, y = j / D, l = at(x, y), h = l > .1 ? 0 : clamp((l - .1) * 7, -2.6, 0), v = n1(x / 9, y / 9), d = Math.min(...G.starts.map(s => Math.hypot(s[0] - x, s[1] - y))); pos.push(x, h, y);
    cl.push(clamp(clamp((v - .47) * 5, 0, 1) + clamp(.9 - d / 7, 0, .6), 0, 1), clamp((.215 - l) * 9, 0, 1), clamp((.085 - l) * 6, 0, 1));
  }
  for (let y = 0; y < M - 1; y++) for (let x = 0; x < M - 1; x++) { const a = y * M + x; ix.push(a, a + M, a + 1, a + 1, a + M, a + M + 1); }
  const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new T3.Float32BufferAttribute(cl, 3)); g.setAttribute('mt', new T3.Float32BufferAttribute(new Float32Array(M * M * 3).fill(1), 3)); g.setIndex(ix); g.computeVertexNormals();
  if (ground) { Gfx.mats.splice(Gfx.mats.indexOf(ground.material), 1); ground.material.dispose(); } ground = new T3.Mesh(g, Gfx.material({ ground: true })); ground.receiveShadow = true; scene.add(ground);
  // where grass, flowers, stones, palms and boulders stand: same island, same scenery
  scenery = []; turf = Array.from({ length: N * N }, () => null); let q = G.seed % 2147483646 + 1; const rnd = () => (q = q * 16807 % 2147483647) / 2147483647, n2 = S.noise(G.seed + 31), mk = (k, x, y, s, h = 0) => ({ k, x, y, m: put(new T3.Matrix4(), x, h, y, 0, rnd() * 6.28, 0, s) });
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const l = L[y * N + x], i = y * N + x, v = n1((x + .5) / 9, (y + .5) / 9), w = n2(x / 4, y / 4), t = [];
    if (l > .2) { const n = v > .6 ? 1 : w > .42 ? 5 : 3; for (let k = 0; k < n; k++) { const dry = v > .54 + rnd() * .12; if (rnd() < (dry ? .6 : .95)) t.push(mk(dry ? 'dry' : 'grass', x + rnd(), y + rnd(), .75 + rnd() * .75)); } if (w > .55 && rnd() < .5 && v < .55) t.push(mk('bloom', x + rnd(), y + rnd(), .9 + rnd() * .5)); if (rnd() < .07) t.push(mk('pebble', x + rnd(), y + rnd(), .8 + rnd())); }
    else if (l > .1 && l < .17) { if (rnd() < .09 && !G.R.occ[i]) scenery.push(mk('palm', x + .5, y + .5, .95 + rnd() * .45)); else if (rnd() < .12) t.push(mk('pebble', x + rnd(), y + rnd(), .9 + rnd())); }
    else if (l < .02 && l > -.12 && rnd() < .07) scenery.push(mk('boulder', x + .5, y + .5, .8 + rnd() * .9, -.45)); if (t.length) turf[i] = t;
  }
  if (wearTex) wearTex.dispose(); wear = new Uint8Array(N * N * 4); wearTex = new T3.DataTexture(wear, N, N, T3.RGBAFormat); wearTex.minFilter = wearTex.magFilter = T3.LinearFilter; GU.wearT.value = wearTex; tread(true); turfKey = '';
  const ht = new Uint8Array(N * N * 4); for (let i = 0; i < N * N; i++) { const e = Math.min(i % N, i / N | 0, N - 1 - i % N, N - 1 - (i / N | 0)); ht[i * 4] = clamp((L[i] + .3) * 400, 0, 255) * clamp(e / 7, 0, 1); ht[i * 4 + 3] = 255; } const hT = new T3.DataTexture(ht, N, N, T3.RGBAFormat); hT.minFilter = hT.magFilter = T3.LinearFilter; hT.needsUpdate = true;
  if (fogTex) fogTex.dispose(); fogNow = new Uint8Array(N * N * 4).fill(255); fogTex = new T3.DataTexture(fogNow, N, N, T3.RGBAFormat); fogTex.minFilter = fogTex.magFilter = T3.LinearFilter; GU.fogT.value = fogTex; GU.fogN.value = N; if (!demo) for (let i = 0; i < N * N; i++) fogNow[i * 4] = fogGoal(i); fogTex.needsUpdate = true;
  sea = new T3.Mesh(new T3.PlaneGeometry(N + 200, N + 200).rotateX(-1.5708), Gfx.sea(hT)); sea.position.set(N / 2, -.34, N / 2); sea.renderOrder = 0; scene.add(sea);
  miniBase = document.createElement('canvas'); miniBase.width = miniBase.height = N; const m = miniBase.getContext('2d'), im = m.createImageData(N, N); for (let i = 0; i < N * N; i++) { const a = L[i] < .06 ? [24, 140, 140] : L[i] < .16 ? [236, 208, 150] : [150, 168, 78]; im.data.set([...a, 255], i * 4); } m.putImageData(im, 0, 0);
}
/* feet and foundations wear the grass away */
function tread(first) {
  const N = G.N, add = (x, y, v, cap) => { if (x < 0 || y < 0 || x >= N || y >= N) return; const i = (y * N + x) * 4; if (wear[i] < cap) wear[i] = Math.min(cap, wear[i] + v); };
  for (const b of G.blds) if ((b.seen || demo) && b.type !== 'field') for (let y = b.y - 1; y <= b.y + b.s; y++) for (let x = b.x - 1; x <= b.x + b.s; x++) { const inn = x >= b.x && y >= b.y && x < b.x + b.s && y < b.y + b.s, line = B[b.type].line; if (!line || inn) add(x, y, first ? 255 : 20, inn ? (line ? 150 : 225) : 120); }
  for (const u of G.units) if ((!u.o || lit(u.x, u.y)) && Math.hypot(u.x - u.px, u.y - u.py) > .02) add(u.x | 0, u.y | 0, 3, 190); wearTex.needsUpdate = true;
}
let turfKey = ''; function drawTurf() { // refilled only when the view or the ground changes
  const key = [view.x0 / 1.5 | 0, view.x1 / 1.5 | 0, view.y0 / 1.5 | 0, view.y1 / 1.5 | 0, G.blds.length, G.nodes.length, clock / 2 | 0, lush].join(); if (key === turfKey) return; turfKey = key; const N = G.N, sparse = !lush || cam.d > 34;
  for (let y = Math.max(0, view.y0 | 0); y <= Math.min(N - 1, view.y1); y++) for (let x = Math.max(0, view.x0 | 0); x <= Math.min(N - 1, view.x1); x++) { const i = y * N + x, t = turf[i]; if (!t || G.R.occ[i] && ent(G.R.at[i])?.k !== 'n') continue; const w = wear[i * 4]; for (let k = 0; k < t.length; k++) if (w < 60 + (k * 53 % 90) && !(sparse && k % 2)) land[t[k].k].add(t[k].m, white); }
  for (const e of scenery) if (inView(e.x, e.y) && !(G.R.at[(e.y | 0) * N + (e.x | 0)] && e.k === 'palm')) land[e.k].add(e.m, white); for (const k in land) land[k].flush();
}
const fogGoal = i => demo ? 255 : G.R.vis[i] ? 255 : G.exp[i] ? 128 : 0;

/* ---------- camera ---------- */
const v3 = new T3.Vector3(), ray = new T3.Raycaster(), nd = new T3.Vector2(); let VW = 1, VH = 1, view = { x0: 0, x1: 99, y0: 0, y1: 99, c: [] };
function size() { VW = document.body.clientWidth || innerWidth; VH = document.body.clientHeight || innerHeight; ren.setPixelRatio(dpr); ren.setSize(VW, VH, false); const o = Math.min(devicePixelRatio || 1, 2); ov.width = VW * o; ov.height = VH * o; cx.setTransform(o, 0, 0, o, 0, 0); eye.aspect = VW / VH; eye.fov = VW < VH ? 44 : 34; eye.updateProjectionMatrix(); if (post) lens.size(Math.round(VW * dpr), Math.round(VH * dpr)); layout(); }
function layout() { document.body.style.setProperty('--ph', $('panel').hidden ? '0px' : $('panel').offsetHeight + 'px'); }
function toGround(px, py, h = 0) { nd.set(px / VW * 2 - 1, 1 - py / VH * 2); ray.setFromCamera(nd, eye); const o = ray.ray.origin, d = ray.ray.direction, t = (h - o.y) / Math.min(d.y, -.02); return [o.x + d.x * t, o.z + d.z * t]; }
function toScreen(x, h, y) { v3.set(x, h, y).project(eye); return [(v3.x + 1) / 2 * VW, (1 - v3.y) / 2 * VH]; }
function setCam(dt) {
  const k = 1 - Math.exp(-dt * 14); cam.tx = clamp(cam.tx, 3, G.N - 3); cam.tz = clamp(cam.tz, 3, G.N - 1); cam.td = clamp(cam.td, 7.5, 46); cam.x += (cam.tx - cam.x) * k; cam.z += (cam.tz - cam.z) * k; cam.d += (cam.td - cam.d) * k;
  let ox = 0, oz = 0; if (demo) { if (VW > 760) ox = -cam.d * .2; else oz = cam.d * .1; }
  eye.position.set(cam.x + ox, cam.d * .8, cam.z + oz + cam.d * .62); eye.lookAt(cam.x + ox, 0, cam.z + oz); eye.updateMatrixWorld();
  const c = view.c = [toGround(0, 0), toGround(VW, 0), toGround(VW, VH), toGround(0, VH)]; view.x0 = Math.min(c[0][0], c[3][0]) - 2.5; view.x1 = Math.max(c[1][0], c[2][0]) + 2.5; view.y0 = c[0][1] - 2; view.y1 = c[2][1] + 4;
  const e = Math.min(34, Math.max(view.x1 - view.x0, view.y1 - view.y0) * .56), sc = sun.shadow.camera; const t = demo ? .6 + Math.sin(clock * .03) * .04 : .1 + (window.Kiln.sky ?? G.tick * DT / 660); day = Gfx.daylight(t); sun.color.setRGB(...day.sun); sun.intensity = day.pow; for (const m of Gfx.mats) m.envMapIntensity = day.amb; fill.intensity = Gfx.isLite ? day.amb * 1.5 : 0; fill.color.setRGB(...day.sky); gMat.envMapIntensity = .9; GU.night.value = day.night; GU.sunC.value.set(...day.sun); GU.skyC.value.set(...day.sky); GU.sunD.value.set(...day.dir).normalize(); GU.time.value = calm ? 0 : clock; GU.wind.value = calm ? 0 : 1;
  const px = e / 640, fx = Math.round((cam.x + ox) / px) * px, fz = Math.round((cam.z + oz - 1) / px) * px; sun.target.position.set(fx, 0, fz); sun.position.set(fx + day.dir[0], day.dir[1], fz + day.dir[2]); sc.left = sc.bottom = -e; sc.right = sc.top = e; sc.near = 2; sc.far = 90; sc.updateProjectionMatrix();
}
const look = (x, y) => { cam.tx = x; cam.tz = y; };

/* ---------- drawing one frame ---------- */
const M1 = new T3.Matrix4(), M2 = new T3.Matrix4(), Q = new T3.Quaternion(), E = new T3.Euler(0, 0, 0, 'YXZ'), P3 = new T3.Vector3(), S3 = new T3.Vector3(), mem = new WeakMap(), still = new WeakMap(); let clock = 0;
const put = (m, x, y, z, rx, ry, rz, s, sy) => m.compose(P3.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), S3.set(s, sy ?? s, s));
const inView = (x, y) => x > view.x0 && x < view.x1 && y > view.y0 && y < view.y1, lit = (x, y) => demo || G.R.vis[(y | 0) * G.N + (x | 0)];
const cargo = { food: '#a8428a', reed: '#a9bb4e', clay: '#e07a4a', copper: '#ffab5c' };
const rnd1 = () => Math.random() - .5;
/* lumps of clay */
const puff = (x, y, z, c, n, sp = 1, s = .12, up = 1.5) => { if (bits.length > 520 || !inView(x, z)) return; for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, v = Math.random() * sp; bits.push({ k: 0, x, y, z, vx: Math.cos(a) * v, vy: up * (.4 + Math.random() * .8), vz: Math.sin(a) * v, l: 0, m: .7 + Math.random() * .7, s: s * (.6 + Math.random() * .8), c: col(c), g: 6, r: Math.random() * 6 }); } };
/* k 1 smoke, dust and steam; k 2 fire and sparks */
const haze = (x, y, z, n, c, s, life, up = .5, sp = .5, al = .5) => { if (bits.length > 520 || !inView(x, z)) return; for (let i = 0; i < n; i++) bits.push({ k: 1, x: x + rnd1() * s, y: y + rnd1() * s * .4, z: z + rnd1() * s, vx: rnd1() * sp + .22, vy: up * (.6 + Math.random() * .7), vz: rnd1() * sp, l: 0, m: life * (.7 + Math.random() * .6), s, c: col(c), g: 0, al }); };
const flame = (x, y, z, n, s, life, up = 1.2, sp = .5, g = 0) => { if (bits.length > 520 || !inView(x, z)) return; for (let i = 0; i < n; i++) bits.push({ k: 2, x: x + rnd1() * s, y, z: z + rnd1() * s, vx: rnd1() * sp, vy: up * (.5 + Math.random() * .8), vz: rnd1() * sp, l: 0, m: life * (.6 + Math.random() * .7), s, g }); };
const joins = (x, y, o) => { const e = ent(G.R.at[y * G.N + x]); return e && e.o === o && (B[e.type]?.line || e.type === 'tower') && (e.seen || demo) ? e : null; }, DIR = [[0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1]];
function drawWall(b, x, y, near) {
  const c = team[b.o], up = b.prog < 1 ? .15 + b.prog * .85 : 1, sh = b.hit && G.tick - b.hit < 4 ? Math.sin(clock * 90) * .03 : 0, on = DIR.map(([i, j]) => joins(b.x + i, b.y + j, b.o));
  if (b.type === 'gate') { const ns = !!(on[0] || on[4]), ew = !!(on[2] || on[6]), dg = !ns && !ew ? (on[1] || on[5] ? -.785 : on[3] || on[7] ? .785 : 0) : ns && !ew ? 1.5708 : 0; let m = mem.get(b); if (!m) mem.set(b, m = { o: 0 }); m.o += ((near ? 1 : 0) - m.o) * .12; put(M1, x + sh, 0, y, 0, dg, 0, 1, up); pools.b.gatearch.add(M1, c); for (const s of [-1, 1]) { put(M2, s * .36, 0, 0, 0, (s > 0 ? 3.1416 : 0) + s * m.o * 1.45, 0, 1); M2.premultiply(M1); pools.b.gateleaf.add(M2, c); } return; }
  let n = 0; on.forEach((e, k) => { if (!e || (k & 1 && (on[(k + 1) % 8] || on[k - 1]))) return; n++; put(M1, x + sh, 0, y, 0, k * .7854, 0, 1, up); if (k & 1) M1.multiply(M2.makeScale(1, 1, 1.414)); pools.b.walllink.add(M1, c); });
  const straight = n === 2 && [0, 1, 2, 3].some(k => on[k] && on[k + 4]); if (!straight || (b.x + b.y) % 5 === 0) { put(M1, x + sh, 0, y, 0, 0, 0, 1, up); pools.b.wallpost.add(M1, c); }
}
function draw(a, dt) {
  const picked = new Set(sel); let near = 0; for (const u of G.units) if (inView(u.x, u.y)) near++; const crowd = Gfx.isLite || cam.d > 21 || near > (touch ? 26 : 60) ? Art.unitFar : Art.unit;
  for (const u of G.units) {
    const x = u.px + (u.x - u.px) * a, y = u.py + (u.y - u.py) * a; if (!inView(x, y) || (u.o && !lit(u.x, u.y))) continue;
    let m = mem.get(u); if (!m) mem.set(u, m = { f: u.face, p: Math.random() * 6 }); let df = (u.face - m.f) % 6.2832; if (df > 3.1416) df -= 6.2832; if (df < -3.1416) df += 6.2832; m.f += df * Math.min(1, dt * 12);
    const mv = Math.hypot(u.x - u.px, u.y - u.py) > .02, big = u.type === 'colossus', d = U[u.type]; if (mv) m.p += dt * (big ? 5.5 : u.type === 'rider' ? 13 : 2 + d.spd * 4.6);
    const rig = crowd[u.type], wheel = u.type === 'cart', ride = u.type === 'rider', st = Math.sin(m.p), w = u.wk >= G.tick - 2, s = big ? 1.12 : ride ? 1.2 : 1.32, vr = (u.id * 733 % 101) / 101, f = clamp((G.tick + a - u.at) * DT / (big ? .8 : .5), 0, 1);
    const hit = f >= 1 ? 0 : f < .3 ? -1.05 * f / .3 : f < .5 ? -1.05 + 2.1 * (f - .3) / .2 : 1.05 * (1 - (f - .5) / .5), chop = Math.sin(clock * 8 + u.id), breath = mv ? 0 : Math.sin(clock * 1.8 + u.id) * .006; // wind up, strike, settle
    m.w = (m.w || 0) + ((mv ? 1 : 0) - (m.w || 0)) * Math.min(1, dt * 10); const gait = m.w;
    put(M1, x, wheel ? 0 : Math.abs(st) * (ride ? .1 : big ? .05 : .035) * gait, y, wheel ? 0 : w ? .16 + chop * .08 : ride ? st * .05 * gait : .07 * gait + hit * .12, m.f, wheel || ride ? 0 : st * .035 * gait, s, s * (1 + breath)); rig.pool.add(M1, team[u.o], vr);
    for (const p of rig.parts) {
      if (p.v !== undefined && p.v !== u.id % 4) continue; let rx = 0, ry = 0, rz = 0;
      if (p.m === 'leg') rx = Math.sin(m.p + p.ph) * (big ? .42 : ride ? .55 : .72) * gait; else if (p.m === 'wheel') rx = m.p * .55;
      else if (p.m === 'head') { ry = mv || w || f < 1 ? 0 : Math.sin(clock * .5 + u.id * 1.7) * .55; rx = w ? .2 : 0; }
      else if (p.m === 'throw') rx = f < 1 ? -.95 + Math.sin(3.1416 * f) * 1.5 : -.95;
      else if (p.m === 'arm') rx = w ? -.35 + chop * .75 : f < 1 ? (u.type === 'pike' ? Math.max(hit, -.25) * 1.25 : u.type === 'slinger' ? hit * 1.7 : hit * 1.15) : st * (u.type === 'pike' ? .1 : .3) * gait;
      else { rx = w ? -.5 : (u.type === 'pike' || ride ? -st * .1 : -st * .6) * gait; rz = big || ride || u.type === 'pike' ? 0 : -.1; }
      put(M2, p.at[0], p.at[1], p.at[2], rx, ry, rz, 1); M2.premultiply(M1); p.pool.add(M2, team[u.o], vr);
    }
    if (u.cn > 2 && u.cr) { put(M2, 0, .6, -.225, 0, 0, 0, .15 + u.cn * .005); M2.premultiply(M1); ball.add(M2, col(cargo[u.cr])); }
    shadeS.add(x, .025, y, d.r * 3.1, .03, .02, .02, .5); if (mv && d.spd > 1 && Math.random() < dt * (big || u.type === 'rider' ? 5 : 1.6)) haze(x, .1, y, 1, '#d8b48a', big ? .5 : .28, .8, .25, .3, .3); if (wheel) { glowS.add(x, .06, y, 2.4, 1, .36, .07, .2 + day.night * .4); if (Math.random() < dt * 7) flame(x, 1.35, y, 1, .2, .5, .9, .2); }
    if (picked.has(u.id)) { put(M2, x, .04, y, 0, 0, 0, d.r + .22); ringP.add(M2, u.o ? col('#ff5a3c') : white); }
  }
  for (const b of G.blds) {
    const [x, y] = S.mid(b); if (!inView(x, y) || (!b.seen && !demo)) continue; if (B[b.type].line) { drawWall(b, x, y, b.type === 'gate' && b.prog >= 1 && G.units.some(u => u.o === b.o && Math.abs(u.x - x) < 1.5 && Math.abs(u.y - y) < 1.5)); shadeS.add(x, .03, y, 1.5, .03, .02, .02, .45); if (picked.has(b.id)) { put(M2, x, .05, y, 0, 0, 0, .72); ringB.add(M2, b.o ? col('#ff5a3c') : white); } continue; }
    if (b.type !== 'field') shadeS.add(x, .03, y, b.s * 1.75, .04, .025, .02, .55); const k = b.type === 'hearth' ? 'hearth' + G.P[b.o].age : b.type, pr = b.prog;
    const shake = b.hit && G.tick - b.hit < 4 ? Math.sin(clock * 90) * .03 : 0; put(M1, x + shake, 0, y, 0, 0, 0, 1, pr < 1 ? .12 + pr * .88 : 1); pools.b[k].add(M1, team[b.o]); if (pr < 1) { put(M1, x, 0, y, 0, 0, 0, b.s, 1.1 + b.s * .35); pools.b.site.add(M1, team[b.o]); }
    if (picked.has(b.id)) { put(M2, x, .05, y, 0, 0, 0, b.s * .72); ringB.add(M2, b.o ? col('#ff5a3c') : white); if (b.rally && !b.o) { put(M2, b.rally.x, 0, b.rally.y, 0, 0, 0, 1); flagP.add(M2, team[0]); } }
    if (pr >= 1 && lit(x, y)) {
      const top = { hearth: [3.15, 0, 0, 1], glazery: [1.7, -.12, -.15, .6], great: [4.85, 0, 0, 1.6], tower: [2.75, 0, 0, .8], works: [1.1, -.45, .5, .5] }[b.type];
      if (top) { const [h, i, j, w] = top; if (Math.random() < dt * 5 * w) bits.length < 420 && bits.push({ k: 1, x: x + i, y: h, z: y + j, vx: .3 + Math.random() * .2, vy: .75, vz: -.08, l: 0, m: 3.4, s: .34 * Math.sqrt(w), c: col(day.night > .5 ? '#9aa0b8' : '#f2ebe2'), g: 0, al: .34 }); if (Math.random() < dt * 9 * w) flame(x + i, h - .08, y + j, 1, .26 * w, .55, .9, .15); if (Math.random() < dt * 1.5 * w) flame(x + i, h, y + j, 1, .05, 1.6, 1.5, .8); glowS.add(x + i, .07, y + j + (b.type === 'hearth' ? 1 : .3), b.s * (1.5 + day.night * 1.3), 1, .42, .1, (.06 + day.night * .36) * (.92 + Math.sin(clock * 8 + b.id) * .08)); }
      if (b.type === 'hut' || b.type === 'yard' || b.type === 'hearth') day.night > .05 && glowS.add(x, .065, y + b.s * .5, b.s * 1.1, 1, .5, .14, day.night * .4);
      const f = b.hp / S.maxHp(b); if (f < .5) { const q = 1 - f * 2; if (Math.random() < dt * 14) flame(x + rnd1() * b.s * .7, .5 + Math.random() * .8, y + rnd1() * b.s * .7, 1, .34 + q * .3, .7, 1.3, .3); if (Math.random() < dt * 7) haze(x + rnd1() * b.s * .5, 1.3, y + rnd1() * b.s * .5, 1, '#2d2524', .6, 2.4, 1.1, .4, .5); glowS.add(x, .08, y, b.s * 2, 1, .36, .06, .35 * q); }
    } else if (pr < 1 && b.wkAt !== pr && Math.random() < dt * 4) haze(x + rnd1() * b.s, .2, y + rnd1() * b.s, 1, '#e0c09a', .5, 1, .4, .4, .3);
  }
  for (const n of G.nodes) { if (!inView(n.x, n.y)) continue; if (!demo && !G.exp[n.y * G.N + n.x]) continue; let m = still.get(n); if (!m) { const h = (n.id * 7919 % 97) / 97, s = (n.type === 'reeds' ? 1.12 : 1.25) + h * .3; still.set(n, m = put(new T3.Matrix4(), n.x + .5 + (h - .5) * .2, 0, n.y + .5 + (h * 7 % 1 - .5) * .2, 0, h * 6.28, 0, s)); } pools.n[n.type].add(m, white); shadeS.add(n.x + .5, .022, n.y + .5, 1.45, .02, .03, .01, .42); if (picked.has(n.id)) { put(M2, n.x + .5, .05, n.y + .5, 0, 0, 0, .7); ringP.add(M2, white); } }
  for (const s of G.shots) { const k = clamp((s.t + a * DT) / s.d, 0, 1), x = s.x + (s.tx - s.x) * k, y = s.y + (s.ty - s.y) * k; if (!lit(x, y)) continue; put(M2, x, s.z * (1 - k) + .5 * k + Math.sin(k * 3.1416) * (s.sp ? 3 : .8), y, 0, 0, 0, s.sp ? .34 : s.hot ? .2 : .14); const h = P3.set(0, 0, 0).setFromMatrixPosition(M2).y; if (s.hot) { for (let i = 0; i < 2; i++) fire.add(x + rnd1() * .1, h + rnd1() * .1, y + rnd1() * .1, s.sp ? 1.1 : .55, 5, 1.7, .3, .8); if (Math.random() < dt * 40) flame(x, h, y, 1, s.sp ? .4 : .2, .4, .2, .2); if (s.sp && Math.random() < dt * 26) haze(x, h, y, 1, '#4a4040', .4, 1.1, .2, .2, .4); glowS.add(x, .08, y, s.sp ? 3 : 1.4, 1, .4, .08, .3); } else ball.add(M2, col('#6b5d55')); }
  for (const b of bits) { b.l += dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.vy -= b.g * dt; const k = b.l / b.m; if (k >= 1) continue;
    if (b.k === 1) { const a = b.al * Math.min(1, k * 6) * (1 - k) * 1.1, q = .35 + day.pow * .24; smoke.add(b.x, b.y, b.z, b.s * (1 + k * 2.6), b.c.r * q * (.4 + day.sun[0] * .6), b.c.g * q * (.4 + day.sun[1] * .6), b.c.b * q * (.45 + day.sun[2] * .55), a); }
    else if (b.k === 2) { const h = 1 - k; fire.add(b.x, b.y, b.z, b.s * (.5 + h * .9), 5.5 * h + .8, 2.6 * h * h + .08, .7 * h * h * h, h * .75); }
    else { if (b.y < .05) { b.y = .05; b.vy *= -.35; b.vx *= .6; b.vz *= .6; } b.r += dt * 7 * (1 - k); put(M2, b.x, b.y, b.z, b.r, b.r * .7, 0, b.s * Math.min(1, (1 - k) * 3)); chunk.add(M2, b.c); } } bits = bits.filter(b => b.l < b.m);
  for (const m of marks) { m.l += dt * 2.4; put(M2, m.x, .06, m.y, 0, 0, 0, Math.max(.01, .8 * (1 - m.l))); ringP.add(M2, col(m.c)); } marks = marks.filter(m => m.l < 1);
  if (!calm) for (let i = 0; i < 9; i++) { const f = i % 3, a = clock * (.1 + (i / 3 | 0) * .02) + (i / 3 | 0) * 2.1 - f * .09, q = G.N * (.2 + (i / 3 | 0) * .09) + f * .7, x = G.N / 2 + Math.cos(a) * q, y = G.N / 2 + Math.sin(a) * q; if (!inView(x, y) || cam.d < 17) continue; const w = Math.sin(clock * 6 + i * 2) * .45; for (const s of [0, 1]) { put(M1, x, 5.5, y, 0, -a, 0, 1); put(M2, 0, 0, 0, 0, s * 3.1416, w, .8); M2.premultiply(M1); wing.add(M2, white); } }
  drawTurf(); for (const g of Object.values(pools)) for (const p of Object.values(g)) p.flush(); for (const p of [chunk, wing, smoke, fire, shadeS, glowS]) p.flush(); ball.flush(); flagP.flush(); ringP.flush(); ringB.flush();
  if (mode && mode.line) {
    const l = mode.line, P = G.P[0], blank = !l.length, c = B[mode.type].cost; let n = 0, most = 99; for (const q in c) most = Math.min(most, Math.floor(P.res[q] / c[q])); const good = l.map(([x, y]) => S.canPlace(G, mode.type, x, y, 0) && n < most && !!++n); mode.ok = n > 0; mode.n = n; gMat.color.set('#ffffff'); ghost.visible = pad.visible = false;
    l.forEach(([x, y], i) => { const t = good[i] ? team[0] : col('#ff3b1f'); put(M1, x + .5, .02, y + .5, 0, 0, 0, good[i] ? 1.04 : .7); if (!good[i] || mode.type === 'gate' || !i || i === l.length - 1 || i % 4 === 0) wallG.add(M1, t); for (const [q, k] of [[l[i + 1], 1], [l[i - 1], 0]]) if (q && good[i] && mode.type === 'wall') { const dx = q[0] - x, dy = q[1] - y; put(M1, x + .5, .02, y + .5, 0, Math.atan2(dx, dy), 0, 1.03); if (dx && dy) M1.multiply(M2.makeScale(1, 1, 1.4)); linkG.add(M1, t); } });
    const txt = !n && l.length === 1 && P.res.clay >= c.clay ? (mode.type === 'wall' ? 'Drag along the ground to draw a wall' : touch ? 'Tap a wall to set the gate' : 'Click a wall to set the gate') : n ? `${B[mode.type].name} × ${n}: ${S.RES.filter(q => c[q]).map(q => c[q] * n + ' ' + q).join(', ')}` : G.P[0].res.clay < c.clay ? 'Not enough clay' : 'No room there'; if (!blank && mode.txt !== txt) { mode.txt = txt; $('hintT').textContent = txt; } $('hintOk').disabled = !n;
  } else if (mode && mode.k === 'place') { const d = B[mode.type], ok = mode.ok = S.canPlace(G, mode.type, mode.x, mode.y, 0); ghost.visible = pad.visible = true; ghost.geometry = Art.building[{ hearth: 'hearth1', wall: 'wallpost', gate: 'gatearch' }[mode.type] || mode.type]; ghost.position.set(mode.x + d.s / 2, .02, mode.y + d.s / 2); gMat.color.set(ok ? '#ffffff' : '#ff6a50'); pad.position.set(mode.x + d.s / 2, .06, mode.y + d.s / 2); pad.scale.set(d.s, 1, d.s); pad.material.color.set(ok ? '#fff0d4' : '#ff3b1f'); $('hintOk').disabled = !ok; } else ghost.visible = pad.visible = false;
  wallG.flush(); linkG.flush(); if (post) { lens.mix.uniforms.tilt.value = demo ? .8 : .34; lens.mix.uniforms.expo.value = 1; lens.render(scene, eye); } else { ren.setRenderTarget(null); ren.render(scene, eye); } overlay(a, picked);
}
let drag = null;
function overlay(a, picked) {
  cx.clearRect(0, 0, VW, VH); if (floats.length) { cx.save(); cx.font = "700 17px 'Baloo 2', sans-serif"; cx.textAlign = 'center'; cx.lineJoin = 'round'; cx.lineWidth = 4; cx.strokeStyle = '#2a120b'; cx.fillStyle = '#ffcf45'; for (const f of floats) { const [x, y] = toScreen(f.x, 1.6 + f.l * 1.2, f.y); cx.globalAlpha = Math.min(1, (1 - f.l) * 2.5); if (f.l < 1) { cx.strokeText(f.t, x, y); cx.fillText(f.t, x, y); } } cx.restore(); } if (demo) return; const bar = (x, y, w, f, o) => { cx.fillStyle = '#2a120b'; cx.fillRect(x - w / 2 - 1, y - 1, w + 2, 6); cx.fillStyle = o ? Art.TEAMS[o].c : f > .5 ? '#7fd64a' : f > .25 ? '#ffcf45' : '#ff5a3c'; cx.fillRect(x - w / 2, y, w * f, 4); };
  const z = clamp(24 / cam.d, .6, 1.6);
  for (const u of G.units) if ((picked.has(u.id) || u.hit > G.tick - 60) && inView(u.x, u.y) && (!u.o || lit(u.x, u.y))) { const [x, y] = toScreen(u.px + (u.x - u.px) * a, u.type === 'colossus' ? 2.7 : u.type === 'rider' ? 1.9 : 1.35, u.py + (u.y - u.py) * a); bar(x, y, 26 * z, u.hp / U[u.type].hp, u.o); }
  for (const b of G.blds) if ((picked.has(b.id) || b.hit > G.tick - 80 || b.prog < 1 && (!B[b.type].line || b.prog > 0)) && b.seen) { const [mx, my] = S.mid(b); if (!inView(mx, my)) continue; const [x, y] = toScreen(mx, { hearth: 3.6, great: 5.2, tower: 3.1, field: .7, wall: 1.5, gate: 2.2 }[b.type] || 2, my); bar(x, y, 30 * z * Math.sqrt(b.s), b.prog < 1 ? b.prog : b.hp / S.maxHp(b), b.o); if (b.hold > 0 && b.prog >= 1) { cx.font = "700 18px 'Baloo 2',sans-serif"; cx.textAlign = 'center'; cx.fillStyle = '#ffcf45'; cx.fillText(time(b.hold), x, y - 8); } }
  if (drag && drag.box) { cx.fillStyle = '#17b3a944'; cx.strokeStyle = '#fff0d4'; cx.lineWidth = 2; const x = Math.min(drag.x0, drag.x), y = Math.min(drag.y0, drag.y), w = Math.abs(drag.x - drag.x0), h = Math.abs(drag.y - drag.y0); cx.fillRect(x, y, w, h); cx.strokeRect(x, y, w, h); }
}
const time = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/* ---------- small map ---------- */
const mini = $('mini'), mc = mini.getContext('2d'), fogC = document.createElement('canvas');
function drawMini() {
  const N = G.N, k = 192 / N; mc.imageSmoothingEnabled = false; mc.drawImage(miniBase, 0, 0, 192, 192);
  for (const n of G.nodes) if (G.exp[n.y * N + n.x]) { mc.fillStyle = { fig: '#a8428a', reeds: '#547d2f', pit: '#c8562c', ore: '#ffb566' }[n.type]; mc.fillRect(n.x * k, n.y * k, k, k); }
  if (fogC.width !== N) fogC.width = fogC.height = N; const f = fogC.getContext('2d'), im = f.createImageData(N, N); for (let i = 0; i < N * N; i++) { im.data[i * 4] = 10; im.data[i * 4 + 1] = 44; im.data[i * 4 + 2] = 51; im.data[i * 4 + 3] = 255 - Math.max(fogNow[i * 4], G.exp[i] ? 150 : 0); } f.putImageData(im, 0, 0); mc.drawImage(fogC, 0, 0, 192, 192);
  for (const b of G.blds) if (b.seen) { mc.fillStyle = Art.TEAMS[b.o].c; const s = B[b.type].line ? k * 1.1 : Math.max(b.s * k, 5); mc.fillRect(b.x * k, b.y * k, s, s); }
  for (const u of G.units) if (!u.o || lit(u.x, u.y)) { mc.fillStyle = u.o ? Art.TEAMS[u.o].c : '#ffffff'; mc.fillRect(u.x * k - 1.5, u.y * k - 1.5, 3.4, 3.4); }
  mc.strokeStyle = '#fff0d4'; mc.lineWidth = 2; mc.beginPath(); view.c.forEach((p, i) => mc[i ? 'lineTo' : 'moveTo'](p[0] * k, p[1] * k)); mc.closePath(); mc.stroke();
  for (const p of pings) { p.l += .05; mc.strokeStyle = '#ff5a3c'; mc.lineWidth = 3; mc.beginPath(); mc.arc(p.x * k, p.y * k, 4 + (p.l * 26) % 16, 0, 7); mc.stroke(); } pings = pings.filter(p => p.l < 2);
}
const miniGo = e => { const r = mini.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * G.N, y = (e.clientY - r.top) / r.height * G.N; if (e.button === 2) { order(x, y, null); return; } look(x, y); };
mini.addEventListener('pointerdown', e => { mini.setPointerCapture(e.pointerId); miniGo(e); }); mini.addEventListener('pointermove', e => { if (e.buttons & 1) miniGo(e); }); mini.addEventListener('contextmenu', e => e.preventDefault());

/* ---------- choosing and ordering ---------- */
const ent = i => G.R.id.get(i), chosen = () => sel.map(ent).filter(Boolean), mineU = () => chosen().filter(e => e.k === 'u' && !e.o);
const TALL = { hearth: 4, great: 6, yard: 1.7, pen: 1.7, works: 2.6, glazery: 2.3, hut: 1.7, store: 1.8, field: .3, tower: 3.2, wall: 1, gate: 1.8 };
function pick(px, py) {
  const [g0, g1] = toGround(px, py), tile = toScreen(g0, 0, g1), t2 = toScreen(g0 + 1, 0, g1), r = clamp((t2[0] - tile[0]) * .62, touch ? 24 : 15, 60); let best = null, bd = r;
  for (const u of G.units) { if (!inView(u.x, u.y) || (u.o && !lit(u.x, u.y))) continue; const [x, y] = toScreen(u.x, .55, u.y), d = Math.hypot(x - px, y - py); if (d < bd) { bd = d; best = u; } } 
  let hit = null; for (let h = 6; h > -.1 && !hit; h -= .25) { // follow the line of sight down: the first thing it meets is what you see
    const [x, y] = toGround(px, py, h), e = ent(G.R.at[(y | 0) * G.N + (x | 0)]); if (!e) continue; if (e.k === 'n') { if (h < 1 && G.exp[e.y * G.N + e.x]) hit = e; continue; } if (e.k !== 'b' || !e.seen) continue;
    const H = TALL[e.type], [mx, my] = S.mid(e); if (h < .3 || h <= H && Math.hypot(x - mx, y - my) < e.s * .56 * (1 - .55 * h / H)) hit = e; }
  if (best && hit && (bd > r * .5 || hit.k === 'b' && !B[hit.type].flat && best.y < S.mid(hit)[1] || !best.o && sel.includes(best.id) && (hit.k === 'n' ? best.type === 'maker' : !hit.o))) best = null; if (best) return best; if (hit) return hit; // someone near it, hidden behind it or already chosen does not steal the press
  bd = r * 1.25; for (const n of G.nodes) if (inView(n.x, n.y) && G.exp[n.y * G.N + n.x]) for (const h of [.3, 1]) { const [x, y] = toScreen(n.x + .5, h, n.y + .5), d = Math.hypot(x - px, y - py); if (d < bd) { bd = d; best = n; } } // a near miss still counts
  return best;
}
function choose(ids, add) { sel = add ? [...new Set([...sel, ...ids])] : ids; panelKey = ''; if (ids.length) sfx('pick'); }
function alike(e) { choose((e.k === 'u' ? G.units : G.blds).filter(o => o.type === e.type && o.o === 0 && inView(o.k === 'u' ? o.x : o.x + 1, o.k === 'u' ? o.y : o.y + 1)).map(o => o.id)); }
function order(x, y, e, am) {
  const us = mineU(); if (us.length) { const ids = us.map(u => u.id); ids.owner = 0; const k = S.command(G, ids, x, y, e && e.id, am); if (e) [x, y] = S.mid(e); marks.push({ x, y, l: 0, c: k === 'atk' || k === 'amove' ? '#ff5a3c' : k === 'move' ? '#ffffff' : '#ffcf45' }); sfx(k === 'atk' || k === 'amove' ? 'charge' : 'go'); return true; }
  const bs = chosen().filter(b => b.k === 'b' && !b.o && B[b.type].train); if (bs.length) { for (const b of bs) b.rally = { x, y, id: e && e.id, r: e ? (e.k === 'n' ? S.NODES[e.type].res : e.type === 'field' ? 'food' : null) : null }; marks.push({ x, y, l: 0, c: '#17b3a9' }); sfx('go'); return true; } return false;
}
function tap(px, py, add, now) {
  const [x, y] = toGround(px, py), e = pick(px, py);
  if (mode && mode.k === 'place') { moveGhost(px, py); return; }
  if (mode && mode.k !== 'place') { const m = mode; setMode(null); order(x, y, e, m.k === 'amove'); return; }
  const was = tap.id && now - tap.t < 380 && Math.hypot(px - tap.x, py - tap.y) < 26 && ent(tap.id); if (was && !was.o && was.k !== 'n') { alike(was); tap.id = 0; return; } tap.id = e && e.id; tap.t = now; tap.x = px; tap.y = py;
  if (!add && (touch || e)) { // with units chosen, pressing on a thing means "go and use it", with a finger or a mouse
    const us = mineU(); if (us.length) { const mk = us.some(u => u.type === 'maker'); if (!e || e.k === 'n' || e.o) { order(x, y, e); return; } if (mk && e.k === 'b' && (e.prog < 1 || e.hp < S.maxHp(e) * .9 || e.type === 'field')) { order(x, y, e); return; } }
  }
  if (e) choose([e.id], add && !e.o && e.k === 'u'); else if (!add) choose([]);
}
function boxPick(d, add) { const x0 = Math.min(d.x0, d.x), x1 = Math.max(d.x0, d.x), y0 = Math.min(d.y0, d.y), y1 = Math.max(d.y0, d.y); let l = G.units.filter(u => { if (u.o) return false; const [x, y] = toScreen(u.x, .5, u.y); return x > x0 && x < x1 && y > y0 && y < y1; }); if (l.some(u => u.type !== 'maker')) l = l.filter(u => u.type !== 'maker'); choose(l.map(u => u.id), add); }
const tileAt = (px, py) => toGround(px, py).map(v => clamp(Math.floor(v), 1, G.N - 2));
function drawLine(d, px, py) { const a = d.from || (d.from = tileAt(d.x0, d.y0)), b = tileAt(px, py); mode.line = S.lineOf(a[0], a[1], b[0], b[1]); }
function moveGhost(px, py) { if (B[mode.type].line) { mode.line = [tileAt(px, py)]; return; } const d = B[mode.type], [x, y] = toGround(px, py); mode.x = Math.round(x - d.s / 2); mode.y = Math.round(y - d.s / 2); }
function setMode(m) { mode = m; boxOn = false; $('qBox').classList.remove('on'); $('hint').hidden = !m; if (!m) { panelKey = ''; return; } $('hintOk').hidden = m.k !== 'place' || !touch; $('hintT').textContent = m.k === 'place' ? (B[m.type].line ? (m.type === 'wall' ? 'Drag along the ground to draw a wall' : touch ? 'Tap a wall to set the gate' : 'Click a wall to set the gate') : touch ? B[m.type].name : B[m.type].name + ': click to build') : m.k === 'amove' ? (touch ? 'Tap where to attack' : 'Click where to attack') : (touch ? 'Tap where new people should go' : 'Click where new people should go'); if (touch && m.k === 'place') sel.length && ($('panel').hidden = true, layout()); }
function startPlace(type) { const d = B[type]; setMode({ k: 'place', type, x: Math.round(cam.x - d.s / 2), y: Math.round(cam.z - d.s / 2) }); if (d.line) { $('hintOk').disabled = true; mode.line = touch ? [] : [tileAt(mouse.x, mouse.y)]; mode.txt = mode.line.length ? '' : null; return; } if (touch) { const c = [cam.x, cam.z]; let best = null, bd = 1e9; for (let j = -7; j <= 7; j++) for (let i = -5; i <= 5; i++) { const x = mode.x + i, y = mode.y + j, q = Math.hypot(i, j); if (q < bd && S.canPlace(G, type, x, y, 0)) { bd = q; best = [x, y]; } } if (best) [mode.x, mode.y] = best; } else moveGhost(mouse.x, mouse.y); }
function confirmPlace(keep) { if (!mode || mode.k !== 'place') return;
  if (mode.line) { const type = mode.type, ids = mineU().filter(u => u.type === 'maker').map(u => u.id), made = S.placeLine(G, 0, type, mode.line, ids); if (!made.length) { toast(G.P[0].res.clay < B[type].cost.clay ? 'Not enough clay' : 'No room there'); sfx('no'); return; } for (const b of made) b.seen = true; sfx('place'); if (touch || type === 'gate' && !keep) setMode(null); else { mode.line = [tileAt(mouse.x, mouse.y)]; mode.txt = ''; } return; }
  const { type } = mode; if (!S.canPlace(G, type, mode.x, mode.y, 0)) { toast('No room there. Try a clear patch of ground.'); sfx('no'); return; } const ids = mineU().filter(u => u.type === 'maker').map(u => u.id); const b = S.place(G, 0, type, mode.x, mode.y, ids); if (!b) { toast('Not enough goods'); sfx('no'); return; } b.seen = true; sfx('place'); if (!keep || !S.can(G.P[0], B[type].cost)) setMode(null); }
$('hintOk').onclick = () => confirmPlace(false); $('hintNo').onclick = () => setMode(null);

/* ---------- pointer and keys ---------- */
const pts = new Map(), mouse = { x: 0, y: 0 }, keys = new Set(); let pinch = null, hold = 0;
const setTouch = t => { if (t !== touch) { touch = t; document.body.classList.toggle('touch', t); panelKey = ''; } }; document.body.classList.toggle('touch', touch);
gl.addEventListener('pointerdown', e => {
  if (demo || paused) return; setTouch(e.pointerType !== 'mouse'); gl.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); wake();
  if (pts.size === 2) { clearTimeout(hold); drag = null; const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: cam.td, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; return; } if (pts.size > 2) return;
  if (e.button === 2) { if (mode) { setMode(null); drag = null; return; } const [x, y] = toGround(e.clientX, e.clientY); order(x, y, pick(e.clientX, e.clientY)); return; }
  drag = { x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, pan: e.button === 1 || keys.has(' '), moved: false, box: false, mouse: !touch, add: e.shiftKey };
  if (mode && mode.k === 'place') { if (!touch && !drag.pan && B[mode.type].line) drag.wall = true; if (touch) { const d = B[mode.type], g = toScreen(mode.x + d.s / 2, 0, mode.y + d.s / 2); drag.wall = !!B[mode.type].line; if (!drag.wall) drag.ghost = Math.hypot(g[0] - e.clientX, g[1] - e.clientY) < 70; } return; }
  if (touch && !boxOn && !mode) hold = setTimeout(() => { if (drag && !drag.moved) { drag.box = true; navigator.vibrate?.(12); sfx('pick'); } }, 360);
});
gl.addEventListener('pointermove', e => {
  mouse.x = e.clientX; mouse.y = e.clientY; if (demo || paused) return; if (mode && mode.k === 'place' && e.pointerType === 'mouse' && !(drag && drag.wall)) moveGhost(e.clientX, e.clientY); const p = pts.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
  if (pts.size === 2 && pinch) { const [a, b] = [...pts.values()], mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2; cam.td = clamp(pinch.z * pinch.d / Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), 7.5, 46); pan(mx - pinch.x, my - pinch.y); pinch.x = mx; pinch.y = my; return; }
  if (!drag) return; drag.x = e.clientX; drag.y = e.clientY; if (!drag.moved && Math.hypot(drag.x - drag.x0, drag.y - drag.y0) > (drag.mouse ? 5 : 10)) { drag.moved = true; clearTimeout(hold); if (!drag.pan && !mode && (drag.mouse || boxOn)) drag.box = true; }
  if (!drag.moved) return; if (drag.wall && mode) drawLine(drag, e.clientX, e.clientY); else if (drag.ghost) moveGhost(e.clientX, e.clientY - 30); else if (!drag.box && (!drag.mouse || drag.pan)) pan(dx, dy, true);
});
function up(e) {
  if (!pts.delete(e.pointerId)) return; clearTimeout(hold); if (pinch) { if (!pts.size) pinch = null; return; } const d = drag; drag = null; if (!d || e.type === 'pointercancel' || demo || paused) return;
  if (d.wall && mode) { if (d.moved) drawLine(d, e.clientX, e.clientY); else moveGhost(e.clientX, e.clientY); if (!touch) confirmPlace(e.shiftKey); return; }
  if (d.box && d.moved) { boxPick(d, d.add); boxOn = false; $('qBox').classList.remove('on'); } else if (!d.moved && !d.pan) { if (mode && mode.k === 'place' && !touch) { moveGhost(e.clientX, e.clientY); confirmPlace(e.shiftKey); } else tap(e.clientX, e.clientY, d.add, e.timeStamp); }
}
gl.addEventListener('pointerup', up); gl.addEventListener('pointercancel', up); addEventListener('contextmenu', e => e.preventDefault());
function pan(dx, dy, now) { const a = toGround(VW / 2, VH / 2), b = toGround(VW / 2 - dx, VH / 2 - dy); cam.tx += b[0] - a[0]; cam.tz += b[1] - a[1]; if (now) { cam.x += b[0] - a[0]; cam.z += b[1] - a[1]; } }
gl.addEventListener('wheel', e => { e.preventDefault(); if (demo || paused) return; const a = toGround(e.clientX, e.clientY), k = Math.exp(clamp(e.deltaY, -120, 120) * (e.ctrlKey ? .012 : .0022)), n = clamp(cam.td * k, 7.5, 46), f = 1 - n / cam.td; cam.tx += (a[0] - cam.tx) * f; cam.tz += (a[1] - cam.tz) * f; cam.td = n; }, { passive: false });
const HOT = 'qertzxcvfgbm';
addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey || !G || demo) return; const k = e.key.toLowerCase(); if (paused) { if (k === 'p' || k === 'escape') { if (!$('how').hidden) shutHow(); else if (!$('pause').hidden) resume(); } return; }
  const dg = /^Digit([1-9])$/.exec(e.code); if (dg) { e.preventDefault(); if (e.shiftKey) { groups[dg[1]] = mineU().map(u => u.id); toast('Group ' + dg[1] + ' saved'); } else { const l = (groups[dg[1]] || []).filter(ent); if (l.length) { if (l.join() === sel.join()) look(ent(l[0]).x, ent(l[0]).y); choose(l); } } return; }
  if (e.repeat && !/^(w|a|s|d|arrow)/.test(k)) return; keys.add(k); if (k.startsWith('arrow') || k === ' ' && document.activeElement === document.body) e.preventDefault();
  if (k === 'escape') { if (mode) setMode(null); else if (sel.length) choose([]); else pauseGame(); } else if (k === 'p') pauseGame(); else if (k === '.') nextIdle(); else if (k === 'n') allArmy(); else if (k === 'h') { const h = G.blds.find(b => !b.o && b.type === 'hearth'); if (h) { choose([h.id]); look(h.x + 2, h.y + 2); } } else { const i = HOT.indexOf(k); if (i >= 0 && acts[i]) runAct(i); }
});
addEventListener('keyup', e => keys.delete(e.key.toLowerCase())); addEventListener('blur', () => keys.clear());
function keyPan(dt) { const s = cam.d * .95 * dt; if (keys.has('w') || keys.has('arrowup')) cam.tz -= s; if (keys.has('s') || keys.has('arrowdown')) cam.tz += s; if (keys.has('a') || keys.has('arrowleft')) cam.tx -= s; if (keys.has('d') || keys.has('arrowright')) cam.tx += s; }

/* ---------- panel ---------- */
let acts = [], panelKey = '', pics = {}; const idle = () => G.units.filter(u => !u.o && u.type === 'maker' && !u.ord);
let idleAt = 0; function nextIdle() { const l = idle(); if (!l.length) { toast('Every Maker is busy'); return; } const u = l[idleAt++ % l.length]; choose([u.id]); look(u.x, u.y); }
function allArmy() { const l = G.units.filter(u => !u.o && u.type !== 'maker'); if (!l.length) { toast('No army yet. Train one at a Drill yard.'); return; } choose(l.map(u => u.id)); }
$('qIdle').onclick = nextIdle; $('qArmy').onclick = allArmy; $('qBox').onclick = () => { boxOn = !boxOn; $('qBox').classList.toggle('on', boxOn); if (boxOn) toast('Drag a box round your units'); };
const costs = c => c ? RES.filter(r => c[r]).map(r => `<span class="${G.P[0].res[r] < c[r] ? 'short' : ''}">${svg(r)}${c[r]}</span>`).join('') : '';
const lack = c => { for (const r in c) if (G.P[0].res[r] < c[r]) return `Need ${Math.ceil(c[r] - G.P[0].res[r])} more ${r}`; return null; };
function listActs(es) {
  const P = G.P[0], us = es.filter(e => e.k === 'u'), b = es[0];
  if (us.length) {
    const out = []; if (us.some(u => u.type === 'maker') && us.every(u => u.type === 'maker')) for (const k of ['hut', 'store', 'field', 'yard', 'wall', 'gate', 'tower', 'pen', 'glazery', 'works', 'hearth', 'great']) { const d = B[k]; if (d.age > P.age + 1) continue; out.push({ pic: pics[k], label: d.name, cost: d.cost, tip: d.desc, why: d.age > P.age ? 'Needs the ' + AGES[d.age].name : lack(d.cost), run: () => startPlace(k) }); }
    else out.push({ ic: 'march', label: 'Attack-march', tip: 'Walk there and fight anything on the way.', run: () => setMode({ k: 'amove' }) });
    out.push({ ic: 'stop', label: 'Stop', tip: 'Drop the current order.', run: () => { for (const u of mineU()) S.order(G, u, null); } }); return out;
  }
  if (b && b.k === 'n') return [1, 2, 4].map(n => ({ pic: pics.maker, label: 'Send ' + n, tip: 'Makers gather here and carry it home by themselves.', why: G.units.some(u => !u.o && u.type === 'maker') ? null : 'You have no Makers. Make one at your Hearth.', run: () => send(b, n) }));
  if (!b || b.k !== 'b' || b.o) return []; if (b.prog < 1) return [{ ic: 'x', label: 'Cancel site', tip: 'Get your goods back.', run: () => { S.cancelSite(G, b); choose([]); } }];
  if (B[b.type].line) { const all = () => chosen().filter(o => !o.o && o.k === 'b' && B[o.type].line), out = []; if (b.type === 'wall') out.push({ pic: pics.gate, label: 'Make a gate', cost: B.gate.cost, tip: B.gate.desc, why: lack(B.gate.cost), run: () => { const m = G.units.filter(u => !u.o && u.type === 'maker').sort((p, q) => (p.ord ? 8 : 0) + Math.hypot(p.x - b.x, p.y - b.y) - (q.ord ? 8 : 0) - Math.hypot(q.x - b.x, q.y - b.y))[0], g = S.place(G, 0, 'gate', b.x, b.y, m ? [m.id] : []); if (g) { g.seen = true; choose([g.id]); sfx('place'); } } }); out.push({ ic: 'x', label: 'Knock down', tip: 'Clears it away. Nothing is refunded.', run: () => { for (const w of all()) S.raze(G, w); choose([]); } }); return out; }
  const d = B[b.type], out = [], q = (kind, id) => { const t = chosen().filter(o => o.type === b.type && !o.o).sort((x, y) => x.q.length - y.q.length)[0], why = S.enqueue(G, t, kind, id); if (why) { toast(why); sfx('no'); } else { sfx('pick'); const [n, c] = S.pops(G, 0); if (kind === 'u' && n >= c) toast(c >= S.POP_MAX ? 'You are at the 80 person limit' : 'No room left. Build a Hut.'); } };
  for (const k of d.train || []) out.push({ pic: pics[k], label: U[k].name, cost: U[k].cost, tip: U[k].desc, why: S.blocked(G, b, 'u', k), run: () => q('u', k) });
  if (b.type === 'hearth' && P.age < 2) { const a = AGES[P.age + 1]; out.push({ ic: 'ageup', label: a.name, cost: a.cost, tip: 'Unlocks new buildings and soldiers.', why: S.blocked(G, b, 'a'), run: () => q('a') }); }
  for (const k of d.tech || []) if (!P.tech[k] && !(T[k].need && !P.tech[T[k].need])) out.push({ ic: 'tech', label: T[k].name, cost: T[k].cost, tip: T[k].desc, why: S.blocked(G, b, 't', k), run: () => q('t', k) });
  if (d.train) out.push({ ic: 'flag', label: 'Meeting point', tip: 'Where new people go.', run: () => setMode({ k: 'rally' }) }); return out;
}
function runAct(i) { const a = acts[i]; if (!a) return; if (a.why) { toast(a.why); sfx('no'); return; } a.run(); panelKey = ''; }
let panelAt = 0; $('panel').addEventListener('pointerdown', () => { const t = tap.id && performance.now() - panelAt < 330 && ent(tap.id); if (t && !t.o && t.k !== 'n') { tap.id = 0; alike(t); } }, true); // the second half of a double click may land on the panel it opened
$('acts').addEventListener('click', e => { const b = e.target.closest('button'); if (b && performance.now() - panelAt > 330) runAct(+b.dataset.i); });
$('queue').addEventListener('click', e => { const b = e.target.closest('button'), t = chosen()[0]; if (b && t) { S.dequeue(G, t, +b.dataset.i); panelKey = ''; } });
$('who').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.t) choose(chosen().filter(u => u.type === b.dataset.t).map(u => u.id)); else choose([]); });
const doing = u => !u.ord ? 'Waiting for orders' : { move: 'Walking', amove: 'Marching to attack', atk: 'Attacking', build: 'Building', gather: u.ord.back ? 'Carrying ' + u.cr + ' home' : 'Gathering ' + u.ord.r }[u.ord.t];
function panel() {
  sel = sel.filter(ent); const es = chosen(), hide = !es.length || !!(mode && mode.k === 'place'); // clear the ground while placing
  if ($('panel').hidden !== hide) { $('panel').hidden = hide; if (!hide) panelAt = performance.now(); layout(); } if (hide) { acts = []; panelKey = ''; return; }
  const e = es[0], d = S.defOf(e), one = es.length === 1, own = !e.o && e.k !== 'n'; acts = own || e.k === 'n' ? listActs(es) : [];
  const q = own && e.k === 'b' ? e.q : [], sub = e.k === 'n' ? (n => Math.ceil(e.n) + ' ' + d.res + ' left. ' + (n ? n + (n > 1 ? ' Makers' : ' Maker') + ' working here.' : 'Nobody is working here. Send Makers:'))(hands(e)) : e.o ? Art.TEAMS[e.o].name + ' rival' : e.k === 'u' ? (!one ? '' : doing(e) + (e.type === 'maker' ? '' : `. Attack ${d.atk}, armour ${d.ar}`)) : e.prog < 1 ? 'Under construction' : e.full ? 'Waiting for room. Build a Hut.' : e.hold ? 'Hold it for ' + time(e.hold) : d.desc;
  const key = [sel.join(), sub, q.map(x => x.k + x.id).join(), acts.map(a => a.label + (a.why || '') + costs(a.cost).length).join(), touch].join('|');
  if (key !== panelKey) {
    panelKey = key; const kinds = {}; for (const u of es) kinds[u.type] = (kinds[u.type] || 0) + 1; const x = `<button class="x" aria-label="Clear the choice">${svg('x')}</button>`;
    $('who').innerHTML = one || Object.keys(kinds).length === 1 ? `<img alt="" src="${pics[e.type]}"><div class="t"><b>${d.name}${one ? '' : ' × ' + es.length}</b><small>${sub || d.desc}</small>${e.k === 'n' ? '' : '<div class="bar"><i></i></div>'}</div>${x}` : `<div class="kinds" style="flex:1">${Object.keys(kinds).map(k => `<button data-t="${k}" aria-label="Only ${U[k].name}"><img alt="" src="${pics[k]}">${kinds[k]}</button>`).join('')}</div>${x}`;
    $('queue').innerHTML = q.map((x, i) => `<button data-i="${i}" title="Cancel" aria-label="Cancel">${x.k === 'u' ? `<img alt="" src="${pics[x.id]}">` : svg(x.k === 'a' ? 'ageup' : 'tech')}${i ? '' : '<i></i>'}</button>`).join('');
    const sc = $('acts').scrollLeft; $('acts').innerHTML = acts.map((a, i) => `<button data-i="${i}" data-l="${a.label}" class="${a.why ? 'no' : ''}" title="${a.tip}">${HOT[i] ? `<kbd>${HOT[i].toUpperCase()}</kbd>` : ''}${a.pic ? `<img alt="" src="${a.pic}">` : `<span class="g">${svg(a.ic)}</span>`}<span>${a.label}</span><span class="c">${costs(a.cost)}</span></button>`).join(''); $('acts').scrollLeft = sc; layout();
  }
  const bar = $('who').querySelector('.bar i'); if (bar) bar.style.width = es.reduce((s, u) => s + (u.prog < 1 ? u.prog : u.hp / S.maxHp(u)), 0) / es.length * 100 + '%'; const qi = $('queue').querySelector('i'); if (qi && q[0]) qi.style.width = Math.min(100, q[0].t / q[0].d * 100) + '%';
}
const last = {}; const text = (i, t) => { if (last[i] !== t) { last[i] = t; $(i).textContent = t; } };
/* ---------- workers: sending them, and letting idle ones find a job ---------- */
let floats = [], auto = store.get('auto') !== 'off', tips = store.get('tips') !== 'off', idleFor = new Map(), autoT = 0;
const makers = () => G.units.filter(u => !u.o && u.type === 'maker'), hands = n => makers().filter(u => u.ord && u.ord.t === 'gather' && (u.ord.id === n.id || Math.hypot((u.ord.lx ?? 1e9) - n.x, (u.ord.ly ?? 1e9) - n.y) < 3 && u.ord.r === S.NODES[n.type].res)).length, on = r => makers().filter(u => u.ord && u.ord.r === r).length;
const known = (r, x, y, max = 1e9) => { let b = null, bd = max; for (const n of G.nodes) if (S.NODES[n.type].res === r && G.exp[n.y * G.N + n.x]) { const d = Math.hypot(n.x - x, n.y - y) + (G.R.work.get(n.id) || 0) * .8; if (d < bd) { bd = d; b = n; } } return b; };
const home = () => G.blds.find(b => !b.o && b.type === 'hearth') || G.blds.find(b => !b.o) || { x: cam.tx, y: cam.tz };
const building = b => G.units.some(u => !u.o && u.ord && u.ord.t === 'build' && u.ord.id === b.id);
function send(n, k) { const r = S.NODES[n.type].res, l = makers().filter(u => !(u.ord && u.ord.id === n.id)).sort((a, b) => (a.ord ? 9 : 0) + (a.ord && a.ord.t === 'build' ? 30 : 0) + Math.hypot(a.x - n.x, a.y - n.y) - (b.ord ? 9 : 0) - (b.ord && b.ord.t === 'build' ? 30 : 0) - Math.hypot(b.x - n.x, b.y - n.y)).slice(0, k); if (!l.length) { toast('Every Maker is already here'); return; } for (const u of l) S.order(G, u, { t: 'gather', id: n.id, r }); marks.push({ x: n.x + .5, y: n.y + .5, l: 0, c: '#ffcf45' }); sfx('go'); toast(l.length + (l.length > 1 ? ' Makers are' : ' Maker is') + ' on the way'); }
function findWork(dt) { // an idle Maker takes the job you are shortest of
  if (!auto) return; const P = G.P[0], seen = new Set(); let n = 0, what = '';
  for (const b of G.blds) if (!b.o && b.prog < 1) { seen.add(b.id); const t = building(b) ? 0 : (idleFor.get(b.id) || 0) + dt; idleFor.set(b.id, t); if (t < 5) continue; const u = makers().filter(u => !(u.ord && u.ord.t === 'build')).sort((p, q) => (p.ord ? 6 : 0) + Math.hypot(p.x - b.x, p.y - b.y) - (q.ord ? 6 : 0) - Math.hypot(q.x - b.x, q.y - b.y))[0]; if (u) { S.order(G, u, { t: 'build', id: b.id }); idleFor.set(b.id, 0); toast('A Maker went to finish the ' + B[b.type].name); } }
  for (const u of idle()) { seen.add(u.id); const t = (idleFor.get(u.id) || 0) + dt; idleFor.set(u.id, t); if (t < (goalI < 2 && tips ? 40 : sel.includes(u.id) ? 14 : 4) || mode && sel.includes(u.id)) continue;
    const field = G.blds.find(b => !b.o && b.type === 'field' && b.prog >= 1 && !G.R.work.get(b.id) && Math.hypot(b.x - u.x, b.y - u.y) < 18), jobs = [['food', 1.3], ['reed', 1], ['clay', .55], ['copper', P.age ? .7 : .12]].map(([r, w]) => ({ r, s: (P.res[r] + on(r) * 45) / w, n: r === 'food' && field || known(r, u.x, u.y, 20) })).filter(j => j.n).sort((a, b) => a.s - b.s);
    if (jobs[0]) { S.order(G, u, { t: 'gather', id: jobs[0].n.id, r: jobs[0].r }); idleFor.delete(u.id); n++; what = jobs[0].r; } }
  for (const i of idleFor.keys()) if (!seen.has(i)) idleFor.delete(i); if (n) toast(n > 1 ? n + ' idle Makers found work' : 'An idle Maker went to gather ' + what);
}
function find(r) { // a press on a counter at the top
  if (r === 'pop') { const [n, c] = S.pops(G, 0); toast(n + ' people, room for ' + c + '. Each Hut adds room for 6.'); return; }
  const h = home(), n = known(r, h.x + 2, h.y + 2); if (!n) { toast('No ' + r + ' found yet. Send someone to explore the dark parts.'); return; } setMode(null); choose([n.id]); look(n.x, n.y + 1);
}
document.querySelectorAll('#top .res').forEach(b => { b.onclick = () => find(b.dataset.r); });

/* ---------- the guide: one step at a time, pointing at the thing to press ---------- */
const tapW = () => touch ? 'Tap' : 'Click', dbl = () => touch ? 'Double tap' : 'Double click', chose = f => chosen().some(e => !e.o && f(e)), mk = () => chose(e => e.type === 'maker'), bld = k => G.blds.find(b => !b.o && b.type === k), hits = (e, p) => pick(...toScreen(...p)) === e;
const spot = (e, h = 1.3) => { // where the arrow points: a place that really does choose this thing when pressed
  const [x, y] = S.mid(e); if (!inView(x, y) || e.o && !e.seen && e.k === 'b') return [x, Math.min(h, .5), y]; for (const k of e.k === 'u' ? [.9, .55] : [h * .75, h * .5, h * .25, .1]) if (hits(e, [x, k, y])) return [x, k, y]; if (e.s) for (const [i, j] of [[.25, .25], [-.25, .25], [0, .4], [.3, 0], [-.3, 0]]) if (hits(e, [x + i * e.s, .2, y + j * e.s])) return [x + i * e.s, .2, y + j * e.s]; return [x, .5, y]; };
const aMaker = () => { const l = makers(), clear = l.filter(u => inView(u.x, u.y) && hits(u, [u.x, .9, u.y])); return (clear.length ? clear : l).sort((a, b) => (a.ord ? 50 : 0) + Math.hypot(a.x - cam.x, a.y - cam.z) - (b.ord ? 50 : 0) - Math.hypot(b.x - cam.x, b.y - cam.z))[0]; };
const short = c => { for (const r in c) if (G.P[0].res[r] < c[r]) return r; return null; };
const fetch_ = (r, k, name, why) => () => { const h = home(), t = chosen()[0], n = t && t.k === 'n' && S.NODES[t.type].res === r ? t : known(r, h.x + 2, h.y + 2); if (!n) return { say: `You need ${r}. Explore the dark parts to find some.` }; if (t === n) return { say: `Now press “Send ${k}”. They gather it and carry it home by themselves.`, btn: 'Send ' + k }; return { say: `${tapW()} the ${name}. ${why}`, at: spot(n) }; };
const WHERE = { food: 'fig bushes', reed: 'tall reeds', clay: 'clay mounds', copper: 'copper rocks' };
const lacking = (r, c, say) => { // short of something: wait if it is on its way, otherwise send someone
  if (on(r)) return { say: `${say} It costs ${costTxt(c)}. Your Makers are bringing more ${r}.`, wait: r }; const h = home(), f = r === 'food' && !known('food', h.x + 2, h.y + 2, 22), fr = f && G.blds.find(b => !b.o && b.type === 'field' && b.prog >= 1); if (fr && !G.R.work.get(fr.id)) return mk() ? { say: `You need more food. ${tapW()} your Field to work on it.`, at: spot(fr, .4) } : { say: `You need more food. ${tapW()} a Maker first.`, at: spot(aMaker(), 1.5) };
  if (f && G.P[0].res.reed >= B.field.cost.reed) return raise('field', 'The figs are gone. A Field gives food forever.')(); const x = fetch_(r, 2, WHERE[r], `You need more ${r}.`)(); return x;
};
let spotKey = '', spotAt = null; function freeSpot(k) { // a clear patch to point at: a Storehouse beside goods, the rest near home
  const key = k + G.blds.length + G.nodes.length; if (key === spotKey) return spotAt; spotKey = key; spotAt = null; const h = home(), d = B[k], n = k === 'store' && known('reed', h.x + 2, h.y + 2, 24), c = n ? [n.x, n.y] : [h.x + 2, h.y + 5]; let bd = 1e9;
  for (let y = -14; y <= 14; y++) for (let x = -14; x <= 14; x++) { const X = Math.round(c[0] - d.s / 2) + x, Y = Math.round(c[1] - d.s / 2) + y, q = Math.hypot(x, y) + (n ? Math.hypot(X - h.x - 2, Y - h.y - 2) * .25 : 0); if (q < bd && S.canPlace(G, k, X, Y, 0) && (n || !G.blds.some(b => S.dBox(X + d.s / 2, Y + d.s / 2, S.boxOf(b)) < d.s / 2 + .8))) { bd = q; spotAt = [X + d.s / 2, .1, Y + d.s / 2]; } } return spotAt; }
const waitFor = (b, then) => building(b) ? { say: `Your new ${B[b.type].name} is being built. ${then}`, at: spot(b) } : mk() ? { say: `Nobody is building your ${B[b.type].name}. ${tapW()} it to send your Maker.`, at: spot(b) } : { say: `Nobody is building your ${B[b.type].name}. ${tapW()} a Maker first.`, at: spot(aMaker(), 1.5) };
const raise = (k, why) => () => { const d = B[k], r = short(d.cost); if (mode && mode.k === 'place' && mode.type === k) return touch ? { say: 'Drag it to a free spot, then press “Build here”.', el: 'hintOk', m: 1 } : { say: 'Here is a free spot. Click there to build, or choose another.', at: freeSpot(k), m: 1 }; if (r) return lacking(r, d.cost, why); if (!mk()) { const m = aMaker(); return { say: `${why} ${tapW()} a Maker first.`, at: m && spot(m, 1.5) }; } return { say: `Now press “${d.name}”.`, btn: d.name }; };
const from = (k, label, c, say, more) => () => { const b = bld(k); if (!b) return raise(k, `You need a ${B[k].name}.`)(); const r = short(c); if (b.prog < 1) return waitFor(b, 'It takes a moment.'); if (r) return lacking(r, c, say); if (k !== 'hearth' || label === 'Maker') { const [n, room] = S.pops(G, 0); const site = G.blds.find(b => !b.o && b.type === 'hut' && b.prog < 1); if (n >= room && site) return waitFor(site, 'Then there is room for more people.'); if (n >= room) return raise('hut', 'You are out of room for more people.')(); } if (!chose(e => e === b)) return { say: `${say} ${tapW()} your ${B[k].name}${k === 'hearth' ? ', the big dome' : ''}.`, at: spot(b, B[k].s) }; return { say: more, btn: label }; };
const costTxt = c => Object.keys(c).map(r => c[r] + ' ' + r).join(' and '), queued = (k, id) => G.blds.reduce((n, b) => n + (b.o ? 0 : b.q.filter(q => q.k === k && (!id || q.id === id)).length), 0), army = () => G.units.filter(u => !u.o && u.type !== 'maker').length;
const need = () => S.LEVELS[G.level].calm ? 10 : 20;
const GOALS = [
  [() => { const m = aMaker(); return { say: `These little people are your workers, called Makers. ${dbl()} one to choose them all.`, at: m && spot(m, 1.5) }; }, () => mk() || on('food') || G.P[0].got > 5],
  [() => { const m = aMaker(), h = home(), n = known('food', h.x + 2, h.y + 2); return mk() ? { say: `Good. Now ${tapW().toLowerCase()} the fig bushes to send them for food.`, at: n && spot(n) } : { say: `${dbl()} a Maker to choose them all.`, at: m && spot(m, 1.5) }; }, () => on('food') || G.P[0].got > 5],
  [() => ({ say: 'They pick figs and carry them to your Hearth, the big dome. Nothing to do: watch the Food number at the top go up.', at: spot(home(), 4) }), () => G.P[0].got > 5],
  [from('hearth', 'Maker', { food: 50 }, 'More workers means more of everything.', 'Press “Maker” 3 times. Each one costs 50 food.'), () => makers().length + queued('u', 'maker') >= 7],
  [fetch_('reed', 2, 'tall reeds', 'Reed is for building.'), () => on('reed') > 0 || G.blds.some(b => !b.o && b.type !== 'hearth')],
  [raise('hut', 'A Hut makes room for 6 more people.'), () => !!bld('hut')],
  [fetch_('clay', 2, 'clay mounds', 'Clay is for walls and stronger buildings.'), () => on('clay') > 0 || G.P[0].res.clay > 150 || G.P[0].age > 0],
  [raise('store', 'A Storehouse beside the reeds or clay saves your Makers the long walk home.'), () => !!bld('store')],
  [raise('field', 'Figs run out. A Field gives food forever, with one Maker on each.'), () => !!bld('field')],
  [raise('yard', 'Time for soldiers. They come from a Drill yard.'), () => !!bld('yard')],
  [from('yard', 'Pike', { food: 50, reed: 25 }, 'Train soldiers to guard your home.', 'Press “Pike” until you have 5 soldiers.'), () => army() + queued('u', 'pike') + queued('u', 'slinger') >= 5],
  [from('hearth', 'Brick Age', S.AGES[1].cost, 'The Brick Age unlocks better buildings and soldiers.', 'Press “Brick Age”.'), () => G.P[0].age > 0 || queued('a') > 0],
  [() => from('yard', 'Pike', { food: 50, reed: 25 }, `Build your army up to ${need()} soldiers. You have ${army()}.`, `You have ${army()} of ${need()} soldiers. Keep pressing “Pike”.`)(), () => army() >= need()],
  [() => { const l = G.units.filter(u => !u.o && u.type !== 'maker'), b = G.blds.filter(b => b.o && b.type === 'hearth').sort((p, q) => Math.hypot(p.x - cam.x, p.y - cam.z) - Math.hypot(q.x - cam.x, q.y - cam.z))[0], busy = l.filter(u => u.ord && (u.ord.t === 'amove' || u.ord.t === 'atk')); if (!l.length) return from('yard', 'Pike', { food: 50, reed: 25 }, 'You need more soldiers.', 'Press “Pike” to train more soldiers.')();
    if (mode && mode.k === 'amove') return { say: `Now ${tapW().toLowerCase()} your rival’s home, where the arrow points.`, at: b && spot(b, 3), m: 1 }; if (busy.length * 2 > l.length) return { say: 'Your soldiers are on their way. They fight whatever they meet. Break the big dome to win.', at: spot(busy[0], 1.6) };
    return chosen().filter(e => !e.o && e.k === 'u' && e.type !== 'maker').length * 2 > l.length ? { say: 'Now press “Attack-march”.', btn: 'Attack-march' } : { say: 'You win by breaking the rival’s Hearth. Press the soldier button to choose your army.', el: 'qArmy' }; }, () => G.P.some(p => p.dead)],
];
let step = null, lit_ = null, shown = ''; const pt = $('point');
function guide() {
  while (goalI < GOALS.length && GOALS[goalI][1]()) { goalI++; if (goalI > 1) sfx('goal'); } const show = tips && goalI < GOALS.length; if ($('goal').hidden === show) $('goal').hidden = !show;
  step = show ? GOALS[goalI][0]() : null; if (step && mode && !step.m) step = { say: 'You are placing something. Finish it, or press “Cancel” to go on.', el: 'hintNo' }; if (step) { text('goalN', `Step ${goalI + 1} of ${GOALS.length}`); text('goalT', step.say); }
}
function light() { // ring the button to press; it may have been redrawn
  const el = !step ? null : step.el ? $(step.el) : step.btn ? [...$('acts').children].find(b => b.dataset.l === step.btn) : step.wait ? document.querySelector(`#top [data-r=${step.wait}]`) : null; if (el === lit_) return; if (lit_) lit_.classList.remove('tip'); lit_ = el; if (!el) return; el.classList.add('tip'); if (step.btn) { const a = $('acts'); if (el.offsetLeft < a.scrollLeft || el.offsetLeft + el.offsetWidth > a.scrollLeft + a.clientWidth) a.scrollLeft = el.offsetLeft - 20; }
}
function aim() { // the bouncing arrow; at the edge it turns to show the way
  const a = step && step.at; if (!a || demo || paused) { pt.hidden = true; return; } let [x, y] = toScreen(...a); const lo = $('goal').offsetTop + $('goal').offsetHeight + 56, hi = VH - ($('panel').hidden ? 0 : $('panel').offsetHeight) - ($('hint').hidden ? 0 : $('hint').offsetHeight + 30) - 18, off = x < 30 || x > VW - 30 || y < lo - 40 || y > hi || document.elementFromPoint(x, y) !== gl, X = clamp(x, 44, VW - 80), Y = clamp(y, Math.min(lo, hi), hi);
  const id = goalI + step.say.replace(/\d+/g, '') + $('panel').hidden + $('hint').hidden; if (shown !== id && !drag && !pinch) { shown = id; if (off || y < lo) { const c = toGround(VW / 2, VH / 2), d = toGround(VW / 2, (lo + hi) / 2); look(a[0], a[2] + c[1] - d[1]); } } // bring each new target into view, once
  pt.hidden = false; pt.style.transform = `translate(${off ? X : x}px,${off ? Y : y}px) rotate(${off ? Math.atan2(y - Y, x - X) * 57.3 - 90 : 0}deg)`;
}
function hud() {
  const P = G.P[0]; for (const r of RES) text('r-' + r, String(Math.floor(P.res[r]))); const [n, c] = S.pops(G, 0); text('r-pop', n + '/' + c); $('r-pop').classList.toggle('short', n >= c); text('age', AGES[P.age].name);
  const k = idle().length; if (last.idle !== k) { last.idle = k; $('qIdle').innerHTML = `<img alt="" src="${pics.maker}">${k ? `<b>${k}</b>` : ''}`; }
  guide();
}
const setTips = v => { tips = v; store.set('tips', v ? 'on' : 'off'); if (!v) { step = null; light(); } };
$('goalX').onclick = () => { setTips(false); toast('Guide hidden. Turn it back on in the menu.'); seg('oTip', ...TIPSEG); }; $('goalGo').onclick = () => { shown = ''; };
function toast(t, bad, at) { const box = $('toast'); for (const c of box.children) if (c.textContent === t) c.remove(); const e = document.createElement(at ? 'button' : 'div'); e.textContent = t; if (bad) e.className = 'bad'; if (at) e.onclick = () => look(at.x, at.y); box.append(e); while (box.children.length > 3) box.firstChild.remove(); setTimeout(() => e.remove(), bad ? 5000 : 2600); }

/* ---------- what the rules report back ---------- */
let alarmAt = -999;
function events() {
  const l = G.R.ev; G.R.ev = []; for (const e of l) {
    const near = e.x !== undefined && inView(e.x, e.y) && lit(e.x, e.y);
    if (e.t === 'hit') { if (near) { puff(e.x, .7, e.y, '#c8683c', 2, 1.4, .1); haze(e.x, .6, e.y, 1, '#e3b08a', .3, .5, .3, .5, .4); } if (!e.o && !demo && G.tick - alarmAt > 400) { alarmAt = G.tick; pings.push({ x: e.x, y: e.y, l: 0 }); if (!near) { toast('You are under attack. Show me', true, { x: e.x, y: e.y }); } sfx('alarm'); } }
    else if (e.t === 'die') { if (near) { const b = e.e.k === 'b'; if (e.e.k !== 'n') { puff(e.x, .5, e.y, '#c8683c', b ? 34 : 12, b ? 3.4 : 2, b ? .3 : .16, b ? 3.4 : 2.4); haze(e.x, .4, e.y, b ? 9 : 3, '#c99872', b ? 1.3 : .5, b ? 1.9 : .9, .5, b ? 2 : .8, .5); if (b) flame(e.x, .5, e.y, 10, .8, .8, 1.8, 2); puff(e.x, .6, e.y, Art.TEAMS[e.e.o].c, b ? 12 : 5, 2.4, b ? .24 : .13, 2.6); sfx(b ? 'crash' : 'shatter'); } } }
    else if (e.t === 'work') { if (near) { puff(e.x, .5, e.y, cargo[e.r], 2, .8, .09); if (Math.random() < .35) sfx('chip'); } } else if (e.t === 'boom') { if (near) { flame(e.x, .3, e.y, 16, .9, .7, 1.6, 3.4); flame(e.x, .3, e.y, 12, .1, 1.1, 3.2, 5, 6); haze(e.x, .4, e.y, 8, '#3a302e', 1, 1.9, .9, 1.6, .55); puff(e.x, .4, e.y, '#5a4038', 8, 2.6, .16, 2.8); sfx('crash'); } }
    else if (e.t === 'blow') { if (near) sfx('hit'); } else if (e.t === 'shoot') { if (near) sfx('throw'); }
    else if (e.t === 'built') { if (near && !B[e.e.type].line) { flame(e.x, .5, e.y, 14, .09, 1.1, 3, 3.4, 4); haze(e.x, .2, e.y, 6, '#e6c79c', .9, 1.2, .3, 2, .4); } if (!e.o && !demo) { sfx(B[e.e.type].line ? 'chip' : 'built'); if (e.e.type === 'great') toast('The Great Kiln is lit. Guard it for 4 minutes.'); } if (e.o && e.e.type === 'great') toast('A rival has lit a Great Kiln', true, e); }
    else if (demo) continue; else if (e.t === 'stored') { if (!e.o) { if (near) { const f = floats.find(f => f.r === e.r && f.l < .5 && Math.hypot(f.x - e.x, f.y - e.y) < 3); if (f) { f.n += e.n; f.l = 0; f.t = '+' + f.n + ' ' + e.r; } else floats.push({ x: e.x, y: e.y, l: 0, n: e.n, r: e.r, t: '+' + e.n + ' ' + e.r }); } const c = $('r-' + e.r).closest('.res'); c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump'); } } else if (e.t === 'trained') { if (!e.o) sfx('trained'); } else if (e.t === 'tech') { if (!e.o) { toast(T[e.id].name + ' is ready'); sfx('built'); } }
    else if (e.t === 'age') { toast(e.o ? Art.TEAMS[e.o].name + ' has reached the ' + AGES[e.age].name : 'Your people have reached the ' + AGES[e.age].name); if (!e.o) { sfx('age'); panelKey = ''; } } else if (e.t === 'out') { if (e.o) toast(Art.TEAMS[e.o].name + ' has fallen'); }
  }
}

/* ---------- sound: everything is synthesised ---------- */
let ac = null, out = null, tune = 0; const lastS = {};
function wake() { if (!sound) return; if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); out = ac.createGain(); out.gain.value = .5; out.connect(ac.destination); } catch { sound = false; return; } } if (ac.state === 'suspended') ac.resume().catch(() => {}); }
function tone(f, t, d, v, type = 'triangle', f2) { const o = ac.createOscillator(), g = ac.createGain(), n = ac.currentTime + t; o.type = type; o.frequency.setValueAtTime(f, n); if (f2) o.frequency.exponentialRampToValueAtTime(f2, n + d); g.gain.setValueAtTime(.0001, n); g.gain.exponentialRampToValueAtTime(v, n + .008); g.gain.exponentialRampToValueAtTime(.0001, n + d); o.connect(g).connect(out); o.start(n); o.stop(n + d + .02); }
let nb = null; function hiss(t, d, v, f) { if (!nb) { nb = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const a = nb.getChannelData(0); for (let i = 0; i < a.length; i++) a[i] = Math.random() * 2 - 1; } const s = ac.createBufferSource(), g = ac.createGain(), q = ac.createBiquadFilter(), n = ac.currentTime + t; s.buffer = nb; q.type = 'bandpass'; q.frequency.value = f; g.gain.setValueAtTime(v, n); g.gain.exponentialRampToValueAtTime(.0001, n + d); s.connect(q).connect(g).connect(out); s.start(n, Math.random() * .5, d); }
const SFX = { pick: () => tone(620, 0, .09, .13), go: () => { tone(420, 0, .08, .12); tone(560, .06, .1, .12); }, charge: () => { tone(300, 0, .12, .16, 'sawtooth', 360); tone(400, .1, .16, .13, 'sawtooth'); }, no: () => tone(180, 0, .16, .16, 'square', 130), place: () => { hiss(0, .12, .4, 300); tone(140, 0, .14, .3, 'sine', 80); }, chip: () => { tone(900 + Math.random() * 500, 0, .05, .05); hiss(0, .04, .09, 2400); }, hit: () => { hiss(0, .07, .22, 1500); tone(240, 0, .06, .1, 'square', 150); }, throw: () => hiss(0, .1, .1, 900), shatter: () => { for (let i = 0; i < 4; i++) tone(1400 + Math.random() * 1500, i * .03, .09, .06); hiss(0, .16, .25, 3000); }, crash: () => { hiss(0, .5, .7, 220); tone(90, 0, .5, .4, 'sine', 40); }, built: () => [392, 523, 659].forEach((f, i) => tone(f, i * .08, .25, .14)), trained: () => { tone(523, 0, .1, .1); tone(784, .07, .14, .1); }, goal: () => [659, 784, 1047].forEach((f, i) => tone(f, i * .09, .3, .13)), alarm: () => [0, .22, .44].forEach(t => tone(330, t, .18, .2, 'sawtooth', 300)), age: () => [262, 330, 392, 523, 659, 784].forEach((f, i) => tone(f, i * .12, .7, .16)), win: () => [392, 494, 587, 784, 988].forEach((f, i) => tone(f, i * .16, .9, .18)), lose: () => [330, 294, 247, 196].forEach((f, i) => tone(f, i * .25, .8, .18, 'sine')) };
function sfx(k) { if (!sound || !ac || ac.state !== 'running') return; const n = ac.currentTime; if (n - (lastS[k] || -1) < .07) return; lastS[k] = n; SFX[k](); }
function music(dt) { if (!sound || !ac || ac.state !== 'running' || paused) return; tune -= dt; if (tune > 0) return; const sc = [220, 261.6, 293.7, 329.6, 392, 440, 523.3], i = Math.random() * 7 | 0; tone(sc[i], 0, 1.6, .035, 'triangle'); if (Math.random() < .3) tone(sc[(i + 2) % 7] / 2, .02, 2.2, .035, 'sine'); tune = [.35, .35, .7, .7, 1.4, 2.4][Math.random() * 6 | 0]; }

/* ---------- screens ---------- */
const seg = (id, names, get, set) => { const paint = () => { $(id).innerHTML = names.map((n, i) => `<button aria-pressed="${get() === i}" data-i="${i}">${n}</button>`).join(''); }; $(id).onclick = e => { const b = e.target.closest('button'); if (b) { wake(); set(+b.dataset.i); paint(); sfx('pick'); } }; paint(); };
const note = () => { $('oNote').textContent = S.LEVELS[opt.level].desc; };
seg('oRiv', ['One', 'Two', 'Three'], () => opt.rivals - 1, i => { opt.rivals = i + 1; store.set('rivals', opt.rivals); }); const LV = [3, 0, 1, 2]; seg('oLev', LV.map(i => S.LEVELS[i].name), () => LV.indexOf(opt.level), i => { opt.level = LV[i]; store.set('level', opt.level); note(); }); note();
const SP = [1, 1.5, 2]; seg('oSpd', ['Normal', 'Fast', 'Double'], () => SP.indexOf(speed), i => { speed = SP[i]; store.set('speed', speed); }); seg('oSnd', ['On', 'Off'], () => sound ? 0 : 1, i => { sound = !i; store.set('sound', sound ? 'on' : 'off'); if (sound) wake(); else if (ac) ac.suspend(); });
const GF = ['auto', 'high', 'light']; const TIPSEG = [['On', 'Off'], () => tips ? 0 : 1, i => setTips(!i)]; seg('oTip', ...TIPSEG); seg('oAuto', ['Find work', 'Wait for me'], () => auto ? 0 : 1, i => { auto = !i; store.set('auto', auto ? 'on' : 'off'); }); seg('oGfx', ['Auto', 'Best', 'Light'], () => GF.indexOf(gfx), i => { gfx = GF[i]; store.set('gfx', gfx); applyGfx(); });
const stats = () => { const P = G.P[0]; return [[time(G.tick * DT), 'time played'], [Math.floor(P.got), 'goods gathered'], [P.broke, 'rival people broken'], [P.lost, 'people lost']].map(([b, t]) => `<div><b>${b}</b>${t}</div>`).join(''); };
function begin(g, d) { G = g; demo = d; sel = []; mode = null; drag = null; bits = []; marks = []; pings = []; groups = {}; goalI = 0; floats = []; idleFor.clear(); step = null; shown = ''; alarmAt = -999; acc = 0; ended = false; panelKey = ''; for (const k in last) delete last[k]; $('hint').hidden = true; $('toast').textContent = ''; build(); const h = G.blds.find(b => !b.o && b.type === 'hearth') || G.blds[0]; look(h.x + 2, h.y + (d ? 2 : 3)); cam.td = d ? (VW > 760 ? 21 : 24) : VW < 760 ? 24 : 25; Object.assign(cam, { x: cam.tx, z: cam.tz, d: cam.td }); for (const i of ['title', 'pause', 'end', 'how']) $(i).hidden = true; $('hud').hidden = d; $('title').hidden = !d; paused = false; if (d) { let s = null; try { s = JSON.parse(store.get('save')); } catch { /* unreadable */ } $('cont').hidden = !s; } size(); }
function showcase() { // the village behind the title
  const g = S.newGame({ rivals: 1, level: 1, seed: 41 }), P = g.P[0]; P.ai = true; P.age = 2; P.res = { food: 9e4, reed: 9e4, clay: 9e4, copper: 9e4 }; const [sx, sy] = g.starts[0]; let r = 7; const rnd = () => (r = r * 16807 % 2147483647) / 2147483647;
  for (const k of ['yard', 'works', 'glazery', 'pen', 'hut', 'hut', 'hut', 'tower', 'field', 'field', 'field', 'hut', 'store']) for (let t = 0; t < 300; t++) { const a = rnd() * 6.283, q = 4.3 + rnd() * (3 + t / 40), x = Math.round(sx + Math.cos(a) * q - 1), y = Math.round(sy + Math.sin(a) * q - 1); if (S.canPlace(g, k, x, y, 1)) { const b = S.addB(g, k, 0, x, y, true); b.seen = true; break; } }
  for (let i = -8; i <= 8; i++) { const x = sx + i, y = sy + 8; if (S.canPlace(g, 'wall', x, y, 1)) S.addB(g, i === 0 ? 'gate' : 'wall', 0, x, y, true).seen = true; }
  for (const [k, n] of [['maker', 8], ['pike', 6], ['slinger', 5], ['rider', 3], ['colossus', 1], ['cart', 1]]) for (let i = 0; i < n; i++) { const a = rnd() * 6.283, q = 3.5 + rnd() * 3, f = S.free(g, sx + Math.cos(a) * q, sy + Math.sin(a) * q); S.addU(g, k, 0, f[0], f[1]); } P.res = { food: 300, reed: 300, clay: 300, copper: 300 }; return g;
}
function persist() { if (G && !demo && !G.over) store.set('save', JSON.stringify(S.save(G))); }
function pauseGame() { if (demo || G.over) return; paused = true; $('pStats').innerHTML = stats(); $('pause').hidden = false; persist(); } function resume() { paused = false; $('pause').hidden = true; keys.clear(); }
function finish() { store.set('save', null); paused = true; $('eT').textContent = G.over.win ? 'Your fire burns on' : 'Your fire has gone out'; $('eW').textContent = G.over.why; $('eStats').innerHTML = stats(); $('end').hidden = false; sfx(G.over.win ? 'win' : 'lose'); }
const fresh = () => { wake(); begin(S.newGame({ ...opt }), false); persist(); };
$('start').onclick = $('again').onclick = fresh; $('cont').onclick = () => { wake(); try { begin(S.load(JSON.parse(store.get('save'))), false); } catch { store.set('save', null); $('cont').hidden = true; } };
$('menuB').onclick = pauseGame; $('resume').onclick = resume; $('quit').onclick = () => { persist(); begin(showcase(), true); }; $('home').onclick = () => begin(showcase(), true); let held = false; const openHow = () => { how(0); $('how').hidden = false; $('how').scrollTop = 0; }, shutHow = () => { $('how').hidden = true; if (held) { held = false; paused = false; } };
$('howB').onclick = $('howP').onclick = openHow; $('helpB').onclick = () => { if (demo || G.over || paused) return; paused = held = true; persist(); openHow(); }; $('howX').onclick = $('howC').onclick = shutHow;
addEventListener('visibilitychange', () => { if (document.hidden) { persist(); if (!demo && G && !G.over && !paused) pauseGame(); } }); addEventListener('pagehide', persist); addEventListener('resize', size);

/* ---------- how to play ---------- */
const HOW = ['Start', 'Goods', 'Buildings', 'People', 'Controls'], card = (pic, name, body, cost) => `<div>${pic}<div><b>${name}</b>${body}${cost ? `<span class="c">${RES.filter(r => cost[r]).map(r => `<span>${svg(r)}${cost[r]} ${r}</span>`).join('')}</span>` : ''}</div></div>`, im = k => `<img alt="" src="${pics[k]}">`;
const HOWTO = [
  () => `<p><b>The idea:</b> your workers gather goods. Goods pay for buildings and soldiers. Soldiers break the rival’s Hearth, and you win.</p><ol>
<li><span><b>Choose your Makers.</b> ${dbl()} one of the little workers to choose them all.</span></li><li><span><b>${tapW()} what you want them to gather:</b> fig bushes, reeds, clay or copper. They work and carry it home by themselves, again and again.</span></li>
<li><span><b>Make more Makers.</b> ${tapW()} your Hearth, the big dome, then “Maker”.</span></li><li><span><b>Build.</b> ${tapW()} a Maker, choose a building, then choose a free spot. Start with a Hut for more room.</span></li>
<li><span><b>Train soldiers</b> at a Drill yard, choose them, then ${tapW().toLowerCase()} a rival to attack.</span></li></ol>
<h3>If something seems stuck</h3><p><b>How do I store goods?</b> You don’t have to. Makers carry them to the Hearth or a Storehouse, and the numbers at the top go up.</p><p><b>My Makers stand still.</b> They have no job. ${tapW()} some reeds or figs, then “Send 2”. Left alone, they find work after a few seconds.</p><p><b>A button is dim.</b> You are short of goods, room or an age. Press it to see which.</p><p><b>I can’t make more people.</b> You are out of room. Build a Hut.</p><p>You can also win by finishing a Great Kiln and guarding it for 4 minutes.</p>`,
  () => `<p>${tapW()} a number at the top of the screen to be shown where to get more.</p><div class="list">${[['food', 'Food', 'From fig bushes, then from Fields when the figs run out. Pays for people and new ages.'], ['reed', 'Reed', 'From the tall reeds. Pays for most buildings, Pikes and Slingers.'], ['clay', 'Clay', 'From the orange mounds. Pays for walls, towers and later buildings.'], ['copper', 'Copper', 'From grey rocks with orange lumps. Pays for riders, better weapons and the last age.'], ['pop', 'People', 'How many you have, and how many you have room for. Each Hut adds 6, up to 80.']].map(([k, n, t]) => card(svg(k), n, t)).join('')}</div><p><b>Work goes faster</b> when the walk is short, so build a Storehouse right beside the reeds, clay or copper.</p>`,
  () => `<p>${tapW()} a Maker to see what you can build. Later ages unlock more.</p>` + AGES.map((a, i) => `<h3>${a.name}</h3><div class="list">${Object.keys(B).filter(k => B[k].age === i).map(k => card(im(k), B[k].name, B[k].desc, B[k].cost)).join('')}</div>`).join('') + `<p><b>Walls:</b> choose a Maker, press Wall, then drag along the ground. ${tapW()} a wall and choose “Make a gate” so your own people can pass.</p>`,
  () => `<div class="list">${Object.keys(U).map(k => card(im(k), U[k].name, U[k].desc + ' From the ' + B[Object.keys(B).find(b => (B[b].train || []).includes(k))].name + '.', U[k].cost)).join('')}</div><h3>Who beats whom</h3><div class="beats">${[['pike', 'rider'], ['rider', 'slinger'], ['slinger', 'pike'], ['cart', 'yard']].map(([a, b]) => `<div>${im(a)}beats${im(b)}${b === 'yard' ? 'Buildings' : U[b].name + 's'}</div>`).join('')}</div>`,
  () => { const ph = [['Tap', 'Choose someone, then tap where to go, gather or attack'], ['Double tap', 'Choose everyone of that kind in view'], ['Drag', 'Move the view'], ['Pinch', 'Zoom'], ['Hold, then drag', 'Draw a box round people'], ['Soldier button', 'Choose your whole army'], ['Worker button', 'Find a Maker with nothing to do']], lap = [['Click', 'Choose someone, then click what to gather, build or attack'], ['Right-click', 'Walk there. On a trackpad, click with two fingers'], ['Double click', 'Choose everyone of that kind in view'], ['Drag', 'Draw a box round people'], ['W A S D or arrows', 'Move the view'], ['Scroll', 'Zoom'], ['H', 'Go to your Hearth'], ['.', 'Next Maker with nothing to do'], ['N', 'Choose your whole army'], ['P', 'Pause'], ['Shift + 1 to 9', 'Save a group. The number alone calls it back']]; const dl = (t, l) => `<h3>${t}</h3><dl class="keys">${l.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl>`; return touch ? dl('On a phone', ph) + dl('On a laptop', lap) : dl('On a laptop', lap) + dl('On a phone', ph); },
];
let howI = 0; function how(i) { howI = i; $('howBody').innerHTML = HOWTO[i](); seg('howTabs', HOW, () => howI, how); }

/* ---------- the loop ---------- */
let ended = false, acc = 0, then = 0, slow = 0, frames = 0, t1 = 0, t2 = 0, t3 = 0, t4 = 0;
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min(.1, (now - then) / 1000 || 0); then = now; if (!paused) clock += dt;
  if (!paused && !G.over) { acc += dt * (demo ? 1 : speed); let n = 0; while (acc >= DT && n++ < 6) { S.tick(G); acc -= DT; } if (n > 6) acc = 0; events(); }
  if (G.over && !ended) { ended = true; if (demo) begin(showcase(), true); else finish(); }
  if (demo) { if (!calm) cam.tx = G.starts[0][0] + Math.sin(clock * .12) * 1.6; } else if (!paused) keyPan(dt); setCam(dt); music(dt); if (floats.length) { for (const f of floats) f.l += dt * .6; floats = floats.filter(f => f.l < 1); }
  if ((t1 += dt) > .08) { t1 = 0; let ch = false; for (let i = 0; i < G.N * G.N; i++) { const g = fogGoal(i), c = fogNow[i * 4]; if (c !== g) { fogNow[i * 4] = Math.abs(g - c) < 34 ? g : c + Math.sign(g - c) * 34; ch = true; } } if (ch) fogTex.needsUpdate = true; if (!demo) { hud(); panel(); light(); } if (!demo && !paused && (autoT += .08) > 1) { findWork(autoT); autoT = 0; } }
  if ((t4 += dt) > .3 && !paused) { t4 = 0; tread(); } if ((t2 += dt) > .16 && !demo) { t2 = 0; drawMini(); } if ((t3 += dt) > 15) { t3 = 0; if (!paused) persist(); }
  draw(clamp(acc / DT, 0, 1), dt); aim();
  if (!document.hidden && dt > 0 && gfx === 'auto' && clock > 2) { slow += dt; if (++frames >= 45 || slow > 2) { const f = slow / frames; slow = frames = 0; if (f > .032 && tier < TIERS.length - 1) { setTier(tier + (f > .06 ? 2 : 1)); store.set('tier', tier); } } } // drop detail on slow devices
}
function boot(d) {
  pics = Art.icons(); $('qArmy').innerHTML = `<img alt="" src="${pics.pike}">`;
  let g = null; if (d && d.save) try { g = S.load(d.save); } catch { /* an older save */ } if (g) begin(g, false); else begin(showcase(), true); applyGfx(); $('wait').remove(); requestAnimationFrame(frame);
}
const hot = window.claude && window.claude.hot; if (hot && hot.snapshot) hot.snapshot(() => G && !demo && !G.over ? { save: S.save(G) } : {});
window.Kiln = { pick, ren, Art, get step() { return step; }, get goal() { return goalI; }, get tier() { return tier; }, setTier, setPost, get G() { return G; }, get sel() { return sel; }, choose, look, cam, toScreen, begin, S, startPlace, get mode() { return mode; } };
if (hot && hot.ready) hot.ready(boot); else boot((hot && hot.data) || {});
}
