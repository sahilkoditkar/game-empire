/* Kilnborn: the rules of the game. No drawing here, so it can also run without a browser.
   Everything that must survive a save is plain JSON; G.R holds what can be rebuilt. */
(function (root) {
'use strict';
const DT = 1 / 20;
const RES = ['food', 'reed', 'clay', 'copper'];
const AGES = [
  { name: 'Mud Age' },
  { name: 'Brick Age', cost: { food: 400, reed: 150 }, time: 35 },
  { name: 'Glaze Age', cost: { food: 700, clay: 200, copper: 350 }, time: 50 },
];
const POP_MAX = 80;
/* vsB: damage multiplier against buildings. bonus: extra damage against a unit type. */
const U = {
  maker:    { name: 'Maker', hp: 34, atk: 3, ar: 0, spd: 2.5, r: .28, cd: 1.3, vsB: .5, cost: { food: 50 }, time: 10, age: 0, sight: 7, desc: 'Gathers, builds and repairs.' },
  pike:     { name: 'Pike', hp: 62, atk: 6, ar: 1, spd: 2.3, r: .3, cd: 1.2, vsB: 1, bonus: { rider: 10 }, cost: { food: 50, reed: 25 }, time: 12, age: 0, sight: 7, desc: 'Sturdy foot soldier. Strong against Ibex riders.' },
  slinger:  { name: 'Slinger', hp: 38, atk: 5, ar: 0, spd: 2.4, r: .28, cd: 1.5, range: 5.5, vsB: .3, bonus: { pike: 3 }, cost: { food: 30, reed: 40 }, time: 13, age: 0, sight: 8, desc: 'Throws from a distance. Strong against Pikes.' },
  rider:    { name: 'Ibex rider', hp: 98, atk: 9, ar: 1, spd: 4.2, r: .42, cd: 1.2, vsB: .8, bonus: { slinger: 5, cart: 12 }, cost: { food: 70, copper: 45 }, time: 16, age: 1, sight: 9, desc: 'Fast. Runs down Slingers and Fire carts.' },
  cart:     { name: 'Fire cart', hp: 80, atk: 14, ar: 1, spd: 1.5, r: .5, cd: 3.4, range: 8, vsB: 3.2, splash: 1.3, cost: { reed: 140, copper: 110 }, time: 26, age: 2, sight: 9, desc: 'Lobs hot coals. Breaks buildings from afar.' },
  colossus: { name: 'Colossus', hp: 340, atk: 22, ar: 4, spd: 1.6, r: .62, cd: 1.7, vsB: 1.7, cost: { food: 160, clay: 120, copper: 140 }, time: 34, age: 2, sight: 8, desc: 'A walking giant of fired clay.' },
};
const B = {
  hearth:   { name: 'Hearth', s: 4, hp: 1500, cost: { reed: 300, clay: 300 }, time: 70, age: 1, pop: 10, drop: 1, atk: 6, range: 7, cd: 1.6, sight: 11, train: ['maker'], desc: 'The heart of your people. Lose the last one and you lose the game.' },
  hut:      { name: 'Hut', s: 2, hp: 320, cost: { reed: 40 }, time: 13, age: 0, pop: 6, sight: 5, desc: 'Room for 6 more people.' },
  store:    { name: 'Storehouse', s: 2, hp: 380, cost: { reed: 70 }, time: 14, age: 0, drop: 1, sight: 6, tech: ['baskets', 'picks', 'canals'], desc: 'Makers drop goods here. Build it beside what you gather.' },
  field:    { name: 'Field', s: 2, hp: 120, cost: { reed: 50 }, time: 8, age: 0, flat: 1, sight: 3, desc: 'Endless food for one Maker.' },
  yard:     { name: 'Drill yard', s: 3, hp: 850, cost: { reed: 140 }, time: 28, age: 0, sight: 7, train: ['pike', 'slinger'], desc: 'Trains Pikes and Slingers.' },
  tower:    { name: 'Watch kiln', s: 1, hp: 620, cost: { reed: 30, clay: 110 }, time: 26, age: 1, atk: 10, range: 8, cd: 1.4, sight: 11, desc: 'Fires on rivals who come near.' },
  pen:      { name: 'Ibex pen', s: 3, hp: 850, cost: { reed: 120, clay: 60 }, time: 30, age: 1, sight: 7, train: ['rider'], desc: 'Trains Ibex riders.' },
  glazery:  { name: 'Glazery', s: 2, hp: 650, cost: { reed: 60, clay: 120 }, time: 28, age: 1, sight: 6, tech: ['tips', 'slip', 'tips2', 'slip2'], desc: 'Makes your army hit harder and last longer.' },
  works:    { name: 'Workshop', s: 3, hp: 950, cost: { reed: 180, clay: 140 }, time: 38, age: 2, sight: 7, train: ['cart', 'colossus'], desc: 'Builds Fire carts and Colossi.' },
  wall:     { name: 'Wall', s: 1, hp: 420, cost: { clay: 5 }, time: 4, age: 0, line: 1, sight: 3, desc: 'Nobody walks through it. Draw it in lines and add gates.' },
  gate:     { name: 'Gate', s: 1, hp: 520, cost: { reed: 15, clay: 15 }, time: 8, age: 0, line: 1, sight: 4, desc: 'Opens for your own people only. Set it in a wall.' },
  great:    { name: 'Great Kiln', s: 4, hp: 2600, cost: { reed: 700, clay: 800, copper: 600 }, time: 150, age: 2, sight: 12, desc: 'Finish it and keep it standing for 4 minutes to win.' },
};
const T = {
  baskets: { name: 'Woven baskets', cost: { food: 60, reed: 80 }, time: 20, age: 0, desc: 'Makers carry 6 more.' },
  picks:   { name: 'Copper picks', cost: { food: 120, copper: 80 }, time: 28, age: 1, desc: 'Reed, clay and copper come in 25% faster.' },
  canals:  { name: 'Canals', cost: { reed: 120, clay: 80 }, time: 28, age: 1, desc: 'Fields and figs give food 25% faster.' },
  tips:    { name: 'Hard tips', cost: { food: 120, copper: 80 }, time: 28, age: 1, desc: 'Army attack +2.' },
  slip:    { name: 'Thick slip', cost: { food: 100, clay: 120 }, time: 28, age: 1, desc: 'Army armour +1.' },
  tips2:   { name: 'Cobalt tips', cost: { food: 220, copper: 200 }, time: 40, age: 2, need: 'tips', desc: 'Army attack +3 more.' },
  slip2:   { name: 'High firing', cost: { food: 200, clay: 240 }, time: 40, age: 2, need: 'slip', desc: 'Army armour +2 more.' },
};
const N_ = {
  fig:    { name: 'Fig bush', res: 'food', n: 160, rate: .95 },
  reeds:  { name: 'Reeds', res: 'reed', n: 90, rate: .85 },
  pit:    { name: 'Clay bank', res: 'clay', n: 400, rate: .75 },
  ore:    { name: 'Copper rock', res: 'copper', n: 400, rate: .72 },
};
const LEVELS = [
  { name: 'Gentle', makers: 15, first: 600, wave: 5, grow: 2, rate: .8, think: 40, cap: 22, desc: 'Slow rivals that attack late.' },
  { name: 'Steady', makers: 24, first: 400, wave: 8, grow: 4, rate: 1, think: 20, cap: 42, desc: 'Rivals play by the same rules as you.' },
  { name: 'Fierce', makers: 32, first: 270, wave: 10, grow: 6, rate: 1.25, think: 12, cap: 60, desc: 'Early attacks, and rivals gather 25% faster.' },
  { name: 'Practice', calm: 1, makers: 10, first: Infinity, wave: 5, grow: 0, rate: .6, think: 60, cap: 3, desc: 'Rivals never attack you. Best for learning.' }, // last, so that saved games keep their level
];
const HOLD = 240;

/* ---------- small helpers ---------- */
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
function rng(seed) { let s = seed >>> 0; return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function noise(seed) {
  const h = (x, y) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1274126177) | 0; n = Math.imul(n ^ n >>> 13, 1274126177); return ((n ^ n >>> 16) >>> 0) / 4294967296; };
  const v = (x, y) => { const a = Math.floor(x), b = Math.floor(y); let u = x - a, w = y - b; u = u * u * (3 - 2 * u); w = w * w * (3 - 2 * w); return (h(a, b) * (1 - u) + h(a + 1, b) * u) * (1 - w) + (h(a, b + 1) * (1 - u) + h(a + 1, b + 1) * u) * w; };
  return (x, y) => v(x, y) * .55 + v(x * 2.1 + 9, y * 2.1 + 4) * .3 + v(x * 4.3 + 2, y * 4.3 + 7) * .15;
}
const boxOf = e => e.k === 'u' ? { x0: e.x, x1: e.x, y0: e.y, y1: e.y }
  : e.type === 'field' ? { x0: e.x + .7, x1: e.x + 1.3, y0: e.y + .7, y1: e.y + 1.3 }
  : { x0: e.x, x1: e.x + (e.s || 1), y0: e.y, y1: e.y + (e.s || 1) };
const dBox = (x, y, b) => Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.y0 - y, 0, y - b.y1));
const mid = e => e.k === 'u' ? [e.x, e.y] : [e.x + (e.s || 1) / 2, e.y + (e.s || 1) / 2];
const defOf = e => e.k === 'u' ? U[e.type] : e.k === 'b' ? B[e.type] : N_[e.type];
const maxHp = e => defOf(e).hp;
const can = (P, c) => { for (const r in c) if (P.res[r] < c[r]) return false; return true; };
const pay = (P, c, s = -1) => { for (const r in c) P.res[r] += s * c[r]; };

/* ---------- map ---------- */
function terrain(G) {
  const N = G.N, R = G.R, n1 = noise(G.seed), n2 = noise(G.seed + 77);
  const land = R.land = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const r = Math.hypot(x + .5 - N / 2, y + .5 - N / 2) / (N / 2);
    let l = .98 - r + (n1(x / 11, y / 11) - .5) * .75;
    const k = n2(x / 8, y / 8); if (k > .66) l -= (k - .66) * 7;
    for (const s of G.starts) { const d = Math.hypot(x + .5 - s[0], y + .5 - s[1]); if (d < 15) l = Math.max(l, .5 - Math.max(0, d - 11) * .1); }
    if (x < 2 || y < 2 || x > N - 3 || y > N - 3) l = Math.min(l, -.2);
    land[y * N + x] = l;
  }
  R.blk = new Uint8Array(N * N); R.occ = new Uint8Array(N * N); R.at = new Int32Array(N * N);
  for (let i = 0; i < N * N; i++) if (land[i] < .06) R.blk[i] = R.occ[i] = 1;
  R.g = new Float32Array(N * N); R.from = new Int32Array(N * N); R.seen = new Uint32Array(N * N); R.done = new Uint32Array(N * N); R.stamp = 0;
  R.vis = new Uint8Array(N * N); R.hash = new Map(); R.id = new Map(); R.ev = []; R.work = new Map(); R.pb = 0;
}
function connected(G) {
  const N = G.N, blk = G.R.blk, s = G.starts, q = [(s[0][1] | 0) * N + (s[0][0] | 0)], m = new Uint8Array(N * N); m[q[0]] = 1;
  while (q.length) { const i = q.pop(); for (const d of [1, -1, N, -N]) { const j = i + d; if (j >= 0 && j < N * N && !m[j] && !blk[j]) { m[j] = 1; q.push(j); } } }
  G.R.reach = m;
  return s.every(p => m[(p[1] | 0) * N + (p[0] | 0)]);
}
function newGame(o) {
  let seed = o.seed || (Math.random() * 1e9 | 0); const rivals = o.rivals || 1, N = rivals > 1 ? 96 : 72;
  let G;
  for (let k = 0; k < 40; k++) {
    G = { v: 1, seed, N, tick: 0, level: o.level ?? 1, P: [], units: [], blds: [], nodes: [], shots: [], next: 1, over: null, starts: [], stat: {} };
    G.R = {}; const a0 = rng(seed)() * 6.283;
    for (let i = 0; i <= rivals; i++) { const a = a0 + i * 6.283 / (rivals + 1); G.starts.push([Math.round(N / 2 + Math.cos(a) * N * .3), Math.round(N / 2 + Math.sin(a) * N * .3)]); }
    terrain(G); if (connected(G)) break; seed++;
  }
  G.exp = new Uint8Array(N * N);
  const R = rng(seed + 5);
  for (let i = 0; i <= rivals; i++) {
    G.P.push({ i, ai: i > 0, res: { food: 200, reed: 200, clay: 100, copper: 50 }, age: 0, tech: {}, dead: false, made: 0, lost: 0, broke: 0, got: 0, wave: LEVELS[G.level].wave, att: null, alarm: null });
    const [sx, sy] = G.starts[i]; addB(G, 'hearth', i, sx - 2, sy - 2, true);
  }
  const put = (type, x, y) => { x |= 0; y |= 0; if (x < 1 || y < 1 || x >= N - 1 || y >= N - 1) return false; const j = y * N + x; if (G.R.occ[j] || !G.R.reach[j]) return false; addN(G, type, x, y); return true; };
  const clump = (type, cx, cy, n) => { let c = 0; for (let t = 0; t < n * 12 && c < n; t++) { const a = R() * 6.283, d = Math.sqrt(R()) * Math.sqrt(n / 2.1); if (put(type, cx + Math.cos(a) * d, cy + Math.sin(a) * d)) c++; } };
  G.starts.forEach(([sx, sy], i) => {
    const out = Math.atan2(sy - N / 2, sx - N / 2), base = out + (R() < .5 ? .5 : -.5);
    const at = (k, d, type, n) => clump(type, sx + Math.cos(base + k) * d, sy + Math.sin(base + k) * d, n);
    at(0, 6.5, 'fig', 9); at(1.5, 8, 'reeds', 26); at(3.1, 9.5, 'reeds', 20); at(4.2, 7.5, 'pit', 5); at(5.2, 8.5, 'ore', 5);
  });
  const near = (x, y) => Math.min(...G.starts.map(s => Math.hypot(s[0] - x, s[1] - y)));
  const far = N * N / 190;
  for (let k = 0, made = 0; k < 900 && made < far; k++) {
    const x = 4 + R() * (N - 8), y = 4 + R() * (N - 8); if (near(x, y) < 14 || G.R.occ[(y | 0) * N + (x | 0)]) continue;
    const t = made % 6; clump(t < 3 ? 'reeds' : t === 3 ? 'ore' : t === 4 ? 'pit' : 'fig', x, y, t < 3 ? 14 + R() * 20 | 0 : 6); made++;
  }
  for (let i = 0; i <= rivals; i++) {
    const [sx, sy] = G.starts[i], a = Math.atan2(N / 2 - sy, N / 2 - sx);
    for (let k = 0; k < 4; k++) { const f = free(G, sx + Math.cos(a + (k - 1.5) * .35) * 3.6, sy + Math.sin(a + (k - 1.5) * .35) * 3.6); addU(G, 'maker', i, f[0], f[1]); }
    const f = free(G, sx + Math.cos(a) * 5, sy + Math.sin(a) * 5); addU(G, 'pike', i, f[0], f[1]);
  }
  see(G); return G;
}

/* ---------- entities ---------- */
function addU(G, type, o, x, y) { const u = { id: G.next++, k: 'u', type, o, x, y, px: x, py: y, hp: U[type].hp, face: Math.random() * 6, ord: null, path: null, pi: 0, cd: 0, at: -9, fail: 0, cr: null, cn: 0, gx: x, gy: y }; G.units.push(u); G.R.id.set(u.id, u); return u; }
function mark(G, e, on) { const N = G.N, R = G.R, s = e.s || 1; for (let y = e.y; y < e.y + s; y++) for (let x = e.x; x < e.x + s; x++) { const i = y * N + x; R.occ[i] = on ? 1 : 0; R.at[i] = on ? e.id : 0; if (e.type !== 'field') R.blk[i] = !on ? 0 : e.type === 'wall' ? 10 + e.o : e.type === 'gate' ? 2 + e.o : 1; } }
function addB(G, type, o, x, y, done) {
  const d = B[type], b = { id: G.next++, k: 'b', type, o, x, y, s: d.s, hp: done ? d.hp : d.hp * .1, prog: done ? 1 : 0, q: [], cd: 0, rally: null, seen: o === 0 };
  G.blds.push(b); G.R.id.set(b.id, b); mark(G, b, true);
  if (!d.flat) for (const u of G.units) if (u.x >= x && u.x < x + d.s && u.y >= y && u.y < y + d.s) { const f = free(G, u.x, u.y); u.x = f[0]; u.y = f[1]; u.path = null; }
  return b;
}
function addN(G, type, x, y) { const r = { id: G.next++, k: 'n', type, x, y, n: N_[type].n }; G.nodes.push(r); G.R.id.set(r.id, r); mark(G, r, true); return r; }
function free(G, x, y) {
  const N = G.N, blk = G.R.blk; x = clamp(x, 1, N - 1.01); y = clamp(y, 1, N - 1.01);
  if (!blk[(y | 0) * N + (x | 0)]) return [x, y];
  let best = null, bd = 1e9;
  for (let r = 1; r < 24 && !best; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
    if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue; const a = (x | 0) + i, b = (y | 0) + j;
    if (a < 0 || b < 0 || a >= N || b >= N || blk[b * N + a]) continue; const d = Math.hypot(a + .5 - x, b + .5 - y); if (d < bd) { bd = d; best = [a + .5, b + .5]; }
  }
  return best || [x, y];
}
const ownWall = (G, x, y, o) => { const e = G.R.id.get(G.R.at[y * G.N + x]); return e && e.type === 'wall' && e.o === o ? e : null; };
function canPlace(G, type, x, y, o) {
  const N = G.N, s = B[type].s; if (x < 1 || y < 1 || x + s > N - 1 || y + s > N - 1) return false;
  for (let j = y; j < y + s; j++) for (let i = x; i < x + s; i++) { if (G.R.occ[j * N + i] && !(type === 'gate' && ownWall(G, i, j, o))) return false; if (o === 0 && !G.exp[j * N + i]) return false; }
  return true;
}

/* ---------- path finding: A* on the tile grid, then straightened ---------- */
const hf = [], hi = [];
function push(f, i) { let c = hf.length; hf.push(f); hi.push(i); while (c) { const p = c - 1 >> 1; if (hf[p] <= f) break; hf[c] = hf[p]; hi[c] = hi[p]; c = p; } hf[c] = f; hi[c] = i; }
function pop() { const top = hi[0], f = hf.pop(), i = hi.pop(), n = hf.length; if (n) { let c = 0; for (;;) { let k = 2 * c + 1; if (k >= n) break; if (k + 1 < n && hf[k + 1] < hf[k]) k++; if (hf[k] >= f) break; hf[c] = hf[k]; hi[c] = hi[k]; c = k; } hf[c] = f; hi[c] = i; } return top; }
const shut = (v, o) => v !== 0 && v !== 2 + o, foeWall = (v, o) => v >= 10 ? v - 10 !== o : v >= 2 && v - 2 !== o;
function clear(G, ax, ay, bx, by, o) {
  const N = G.N, blk = G.R.blk, d = Math.hypot(bx - ax, by - ay), n = Math.ceil(d / .22) || 1, r = .27;
  for (let k = 0; k <= n; k++) { const x = ax + (bx - ax) * k / n, y = ay + (by - ay) * k / n; if (shut(blk[(y - r | 0) * N + (x - r | 0)], o) || shut(blk[(y - r | 0) * N + (x + r | 0)], o) || shut(blk[(y + r | 0) * N + (x - r | 0)], o) || shut(blk[(y + r | 0) * N + (x + r | 0)], o)) return false; }
  return true;
}
/* breach: soldiers on the attack may plan a way through a rival's wall, at the price of a 16 tile detour */
function findPath(G, sx, sy, b, reach, o, breach) {
  const N = G.N, R = G.R, blk = R.blk, st = ++R.stamp, s = (sy | 0) * N + (sx | 0);
  const H = i => { const x = i % N + .5, y = (i / N | 0) + .5, dx = Math.max(b.x0 - x, 0, x - b.x1), dy = Math.max(b.y0 - y, 0, y - b.y1); return Math.max(dx, dy) + .414 * Math.min(dx, dy); };
  hf.length = hi.length = 0; R.g[s] = 0; R.from[s] = -1; R.seen[s] = st; push(H(s), s);
  let best = s, bh = H(s), end = -1;
  while (hf.length) {
    const i = pop(); if (R.done[i] === st) continue; R.done[i] = st;
    const x = i % N, y = i / N | 0, h = H(i); if (h < bh) { bh = h; best = i; }
    if (dBox(x + .5, y + .5, b) <= reach) { end = i; break; }
    for (let k = 0; k < 8; k++) {
      const dx = k < 4 ? [1, -1, 0, 0][k] : k & 1 ? 1 : -1, dy = k < 4 ? [0, 0, 1, -1][k] : k < 6 ? 1 : -1, a = x + dx, c = y + dy;
      if (a < 0 || c < 0 || a >= N || c >= N) continue; const j = c * N + a, v = blk[j]; if (R.done[j] === st) continue; let toll = 0; if (shut(v, o)) { if (!breach || k > 3 || !foeWall(v, o)) continue; toll = 16; }
      if (k > 3 && (shut(blk[y * N + a], o) || shut(blk[c * N + x], o))) continue;
      const g = R.g[i] + (k > 3 ? 1.414 : 1) + toll; if (R.seen[j] === st && R.g[j] <= g) continue;
      R.seen[j] = st; R.g[j] = g; R.from[j] = i; push(g + H(j) * 1.01, j);
    }
  }
  const pts = []; for (let i = end < 0 ? best : end; i !== s && i >= 0; i = R.from[i]) pts.push([i % N + .5, (i / N | 0) + .5]); pts.reverse();
  if (end === s && dBox(sx, sy, b) > reach) return [[(sx | 0) + .5, (sy | 0) + .5]]; // already in the right square, but in a far corner of it: step to its middle
  const out = []; let cx = sx, cy = sy;
  for (let i = 0; i < pts.length;) { let j = i; while (j + 1 < pts.length && j - i < 24 && clear(G, cx, cy, pts[j + 1][0], pts[j + 1][1], o)) j++; out.push(pts[j]); [cx, cy] = pts[j]; i = j + 1; }
  return out;
}
function step(G, u, dx, dy) {
  const N = G.N, blk = G.R.blk, free1 = (x, y) => x > 0 && y > 0 && x < N && y < N && !shut(blk[(y | 0) * N + (x | 0)], u.o), inside = !free1(u.x, u.y);
  if (inside || free1(u.x + dx, u.y + dy) && (free1(u.x + dx, u.y) || free1(u.x, u.y + dy))) { u.x += dx; u.y += dy; return true; }
  if (free1(u.x + dx, u.y)) { u.x += dx; return true; } if (free1(u.x, u.y + dy)) { u.y += dy; return true; } return false;
}
function go(G, u, b, reach) {   // walk toward a box; true once within reach
  if (dBox(u.x, u.y, b) <= reach) { u.path = null; return true; }
  const key = Math.floor(b.x0) * 1000 + Math.floor(b.y0); if (u.path && u.pk !== key && G.tick - u.pt > 8) u.path = null;
  if (!u.path) {
    if (G.tick < (u.wait || 0) || G.R.pb <= 0) return false; G.R.pb--;
    u.path = findPath(G, u.x, u.y, b, reach, u.o, u.type !== 'maker' && u.ord && (u.ord.t === 'amove' || u.ord.t === 'atk')); u.pi = 0; u.pk = key; u.pt = G.tick; u.sx = u.x; u.sy = u.y;
    if (!u.path.length) { u.path = null; u.fail++; u.wait = G.tick + 10; return false; }
  }
  const w = u.path[u.pi]; let dx = w[0] - u.x, dy = w[1] - u.y; const d = Math.hypot(dx, dy), s = U[u.type].spd * DT, last = u.pi === u.path.length - 1;
  if (d < (last ? .08 : .3)) { if (last) { u.path = null; u.fail++; } else u.pi++; return false; }
  if (d < 1.6) { const j = (w[1] | 0) * G.N + (w[0] | 0), v = G.R.blk[j]; if (v > 1 && foeWall(v, u.o) && u.ord && (u.ord.t === 'amove' || u.ord.t === 'atk')) { u.brk = G.R.at[j]; u.path = null; return false; } }
  const m = Math.min(1, s / d); u.face = Math.atan2(dx, dy); u.mv = G.tick;
  if (!step(G, u, dx * m, dy * m)) { u.path = null; u.fail++; u.wait = G.tick + 4; }
  if (u.path && G.tick - u.pt > 0 && (G.tick - u.pt) % 24 === 0) { if (Math.hypot(u.x - u.sx, u.y - u.sy) < s * 6) { u.path = null; u.fail++; u.wait = G.tick + (Math.random() * 8 | 0); } u.sx = u.x; u.sy = u.y; }
  return false;
}

/* ---------- orders ---------- */
function order(G, u, ord) { u.ord = ord; u.brk = 0; u.path = null; u.fail = 0; u.wait = 0; if (ord) { if (ord.t === 'move' || ord.t === 'amove') { u.gx = ord.x; u.gy = ord.y; } else if (ord.t === 'gather') { const w = G.R.work; w.set(ord.id, (w.get(ord.id) || 0) + 1); } } else { u.gx = u.x; u.gy = u.y; } }
function command(G, ids, x, y, tid, amove) {  // what a tap or right-click means for the chosen units
  const us = ids.map(i => G.R.id.get(i)).filter(u => u && u.k === 'u' && u.o === ids.owner); if (!us.length) return null;
  const t = tid && G.R.id.get(tid); let kind = amove ? 'amove' : 'move'; const walkers = [];
  for (const u of us) {
    if (t && t.k !== 'n' && t.o !== u.o) { order(G, u, { t: 'atk', id: t.id }); kind = 'atk'; }
    else if (t && u.type === 'maker' && t.k === 'n') { order(G, u, { t: 'gather', id: t.id, r: N_[t.type].res }); kind = 'gather'; }
    else if (t && u.type === 'maker' && t.k === 'b' && (t.prog < 1 || t.hp < maxHp(t))) { order(G, u, { t: 'build', id: t.id }); kind = 'build'; }
    else if (t && u.type === 'maker' && t.type === 'field') { order(G, u, { t: 'gather', id: (G.R.work.get(t.id) ? (freeField(G, u) || t) : t).id, r: 'food' }); kind = 'gather'; }
    else walkers.push(u);
  }
  if (walkers.length) {
    const c = Math.ceil(Math.sqrt(walkers.length)), sp = .85; let cx = 0, cy = 0; for (const u of walkers) { cx += u.x; cy += u.y; } cx /= walkers.length; cy /= walkers.length;
    const a = Math.atan2(y - cy, x - cx), ca = Math.cos(a), sa = Math.sin(a);
    walkers.sort((p, q) => (U[p.type].range || 0) - (U[q.type].range || 0));
    walkers.forEach((u, i) => { const f = -(i / c | 0) * sp, s = (i % c - (Math.min(c, walkers.length) - 1) / 2) * sp, p = free(G, x + ca * f - sa * s, y + sa * f + ca * s); order(G, u, { t: amove ? 'amove' : 'move', x: p[0], y: p[1] }); });
  }
  return kind;
}
function place(G, o, type, x, y, ids) {
  const P = G.P[o], d = B[type]; if (P.age < d.age || !can(P, d.cost) || !canPlace(G, type, x, y, o)) return null;
  pay(P, d.cost); if (type === 'gate') { const w = ownWall(G, x, y, o); if (w) drop(G, w); } const b = addB(G, type, o, x, y, false);
  for (const i of ids) { const u = G.R.id.get(i); if (u && u.type === 'maker') order(G, u, { t: 'build', id: b.id }); }
  return b;
}
function lineOf(x0, y0, x1, y1) { const out = [], dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0), sx = Math.sign(x1 - x0), sy = Math.sign(y1 - y0); let e = dx - dy; for (let k = 0; k < 64; k++) { out.push([x0, y0]); if (x0 === x1 && y0 === y1) break; const f = 2 * e; if (f > -dy) { e -= dy; x0 += sx; } if (f < dx) { e += dx; y0 += sy; } } return out; }
function placeLine(G, o, type, tiles, ids) { // as much of the line as there is room and clay for
  const made = []; for (const [x, y] of tiles) { const b = place(G, o, type, x, y, []); if (b) made.push(b); }
  const us = ids.map(i => G.R.id.get(i)).filter(u => u && u.type === 'maker'); if (made.length) us.forEach((u, i) => order(G, u, { t: 'build', id: made[Math.floor(i * made.length / us.length)].id })); return made;
}
function raze(G, b) { if (B[b.type].line) drop(G, b, true); }
function cancelSite(G, b) { if (b.prog >= 1) return; pay(G.P[b.o], B[b.type].cost, 1); drop(G, b); }
function itemOf(P, kind, id) { return kind === 'u' ? U[id] : kind === 't' ? T[id] : AGES[P.age + 1]; }
function blocked(G, b, kind, id) { // why an item cannot be queued, or null
  const P = G.P[b.o], d = itemOf(P, kind, id); if (!d) return 'Nothing left to reach';
  if ((d.age || 0) > P.age) return 'Needs the ' + AGES[d.age].name; if (kind === 't' && d.need && !P.tech[d.need]) return 'Needs ' + T[d.need].name;
  const busy = G.blds.some(o => o.o === b.o && o.q.some(q => q.k === kind && (kind === 'a' || q.id === id))); if (kind !== 'u' && busy) return 'Already under way'; if (kind === 't' && P.tech[id]) return 'Done';
  if (b.q.length >= 6) return 'Queue is full'; for (const r in d.cost) if (P.res[r] < d.cost[r]) return 'Need ' + Math.ceil(d.cost[r] - P.res[r]) + ' more ' + r;
  return null;
}
function enqueue(G, b, kind, id) { const why = blocked(G, b, kind, id); if (why) return why; const P = G.P[b.o], d = itemOf(P, kind, id); pay(P, d.cost); b.q.push({ k: kind, id, t: 0, d: d.time, c: d.cost }); return null; }
function dequeue(G, b, i) { const q = b.q[i]; if (!q) return; pay(G.P[b.o], q.c, 1); b.q.splice(i, 1); }
function pops(G, o) { let used = 0, cap = 0; for (const u of G.units) if (u.o === o) used++; for (const b of G.blds) if (b.o === o && b.prog >= 1) cap += B[b.type].pop || 0; return [used, Math.min(cap, POP_MAX)]; }

/* ---------- choosing targets ---------- */
function nearNode(G, x, y, res, max = 14) { let best = null, bd = max; for (const n of G.nodes) { if (N_[n.type].res !== res || n.n <= 0) continue; const d = Math.hypot(n.x + .5 - x, n.y + .5 - y) + (G.R.work.get(n.id) || 0) * 1.1; if (d < bd) { bd = d; best = n; } } return best; }
function freeField(G, u, max = 16) { let best = null, bd = max; for (const b of G.blds) if (b.o === u.o && b.type === 'field' && b.prog >= 1 && !G.R.work.get(b.id)) { const d = Math.hypot(b.x + 1 - u.x, b.y + 1 - u.y); if (d < bd) { bd = d; best = b; } } return best; }
function nearDrop(G, o, x, y) { let best = null, bd = 1e9; for (const b of G.blds) if (b.o === o && b.prog >= 1 && B[b.type].drop) { const d = dBox(x, y, boxOf(b)); if (d < bd) { bd = d; best = b; } } return best; }
function nearFoe(G, o, x, y, r, blds) {
  let best = null, bd = r; const H = G.R.hash;
  for (let cy = (y - r) / 4 | 0; cy <= (y + r) / 4; cy++) for (let cx = (x - r) / 4 | 0; cx <= (x + r) / 4; cx++) { const l = H.get(cy * 100 + cx); if (l) for (const u of l) if (u.o !== o && u.hp > 0) { const d = Math.hypot(u.x - x, u.y - y) + (u.type === 'maker' ? 1.5 : 0); if (d < bd) { bd = d; best = u; } } }
  if (!best && blds) { bd = r; for (const b of G.blds) if (b.o !== o && b.hp > 0 && !B[b.type].line) { const d = dBox(x, y, boxOf(b)) + (b.type === 'field' ? 3 : 0); if (d < bd) { bd = d; best = b; } } }
  return best;
}

/* ---------- damage ---------- */
function hurt(G, e, raw, o, src) {
  if (e.hp <= 0) return; const P = G.P[e.o], ar = e.k === 'u' ? U[e.type].ar + (e.type === 'maker' ? 0 : (P.tech.slip ? 1 : 0) + (P.tech.slip2 ? 2 : 0)) : 1;
  e.hp -= Math.max(1, raw - ar); e.hit = G.tick; const [x, y] = mid(e); P.alarm = { x, y, t: G.tick, by: o }; G.R.ev.push({ t: 'hit', e, x, y, o: e.o });
  if (e.hp <= 0) { if (e.o !== o) { if (e.k === 'u') { P.lost++; G.P[o].broke++; } } drop(G, e, true); return; }
  if (e.k === 'u' && src && e.type !== 'maker' && !e.ord) { const s = G.R.id.get(src); if (s) order1(e, s); }
}
const order1 = (u, s) => { u.brk = 0; u.ord = { t: 'atk', id: s.id, auto: 1 }; u.path = null; u.fail = 0; u.wait = 0; };
function drop(G, e, loud) {
  e.hp = 0; G.R.id.delete(e.id); G.R.dirty = true; if (e.k !== 'u') mark(G, e, false); if (loud) G.R.ev.push({ t: 'die', e, x: mid(e)[0], y: mid(e)[1] });
  if (e.k === 'b') { for (const q of e.q) pay(G.P[e.o], q.c, 1); if (e.type === 'hearth' && !G.blds.some(b => b !== e && b.hp > 0 && b.o === e.o && b.type === 'hearth' && b.prog >= 1)) defeat(G, e.o); }
}
function defeat(G, o) {
  const P = G.P[o]; if (P.dead) return; P.dead = true; G.R.ev.push({ t: 'out', o });
  for (const e of [...G.units, ...G.blds]) if (e.o === o && e.hp > 0) drop(G, e, true);
  if (o === 0) G.over = { win: false, why: 'Your last Hearth was broken.' }; else if (G.P.every(p => p.i === 0 || p.dead) && !G.over) G.over = { win: true, why: 'Every rival Hearth is broken.' };
}
function strike(G, a, e, d) {
  const P = G.P[a.o], tech = a.type === 'maker' ? 0 : (P.tech.tips ? 2 : 0) + (P.tech.tips2 ? 3 : 0);
  const ease = !LEVELS[G.level].calm ? 1 : a.o ? .4 : e.k === 'b' ? 2 : 1.3; // Practice is forgiving
  const dmg = ease * (e.k === 'b' ? (d.atk + tech) * (d.vsB || 1) : d.atk + tech + (d.bonus && d.bonus[e.type] || 0)); a.at = G.tick; const [ax, ay] = mid(a), [ex, ey] = mid(e);
  if (d.range) { G.shots.push({ x: ax, y: ay, tx: ex, ty: ey, z: a.k === 'b' ? (a.type === 'tower' ? 3 : 2.4) : a.type === 'cart' ? 1 : .8, t: 0, d: Math.hypot(ex - ax, ey - ay) / (a.type === 'cart' ? 7 : 12) + .05, id: e.id, dmg, o: a.o, src: a.id, sp: d.splash || 0, vs: d.vsB || 1, hot: a.type !== 'slinger' }); G.R.ev.push({ t: 'shoot', x: ax, y: ay, hot: a.type === 'cart' }); }
  else { hurt(G, e, dmg, a.o, a.id); G.R.ev.push({ t: 'blow', x: ex, y: ey }); }
}

/* ---------- one unit, one tick ---------- */
function attack(G, u, e) {
  const d = U[u.type], b = boxOf(e), reach = d.range ? d.range - .2 : e.k === 'u' ? .4 + d.r + U[e.type].r : .8 + Math.max(0, d.r - .4);
  if (go(G, u, b, reach)) { const [ex, ey] = mid(e); u.face = Math.atan2(ex - u.x, ey - u.y); u.fail = 0; if (u.cd <= 0) { u.cd = d.cd; strike(G, u, e, d); } }
}
function seek(G, u, blds) { return nearFoe(G, u.o, u.x, u.y, Math.max(6.5, (U[u.type].range || 0) + 1.5), blds); }
function think(G, u) {
  const o = u.ord, R = G.R, d = U[u.type], fast = (G.tick + u.id) % 8 === 0; if (u.cd > 0) u.cd -= DT;
  if (!o) {
    if (u.type !== 'maker' && fast) { const e = seek(G, u, false); if (e) order1(u, e); else if (Math.hypot(u.x - u.gx, u.y - u.gy) > 2.5) { const gx = u.gx, gy = u.gy; order(G, u, { t: 'move', x: gx, y: gy }); } }
    return;
  }
  if (u.brk) { // a wall stands in the way: bring it down, unless a rival comes within arm's reach
    const w = R.id.get(u.brk), near = fast && nearFoe(G, u.o, u.x, u.y, d.range || 1.6, false);
    if (!w || near) { u.brk = 0; u.path = null; if (near) o.id = near.id; } else { attack(G, u, w); if (u.fail > 4) { u.brk = 0; u.fail = 0; } return; }
  }
  if (o.t === 'move' || o.t === 'amove') {
    if (o.t === 'amove') { if (o.id) { const e = R.id.get(o.id); if (e && dBox(u.x, u.y, boxOf(e)) < 11 && u.fail < 5) { if (e.k === 'b' && fast) { const n = seek(G, u, false); if (n) { o.id = n.id; u.path = null; } } attack(G, u, e); return; } o.id = 0; u.path = null; u.fail = 0; } if (fast) { const e = seek(G, u, true); if (e) { o.id = e.id; u.path = null; return; } } }
    if (go(G, u, { x0: o.x, x1: o.x, y0: o.y, y1: o.y }, .45) || u.fail > 2) { u.ord = null; u.path = null; u.gx = u.x; u.gy = u.y; } return;
  }
  if (o.t === 'atk') { const e = R.id.get(o.id); if (!e || u.fail > 6 || o.auto && Math.hypot(u.x - u.gx, u.y - u.gy) > 11) { const gx = u.gx, gy = u.gy; u.ord = null; u.path = null; if (!o.auto) { u.gx = u.x; u.gy = u.y; } else if (e) order(G, u, { t: 'move', x: gx, y: gy }); return; }
    if (o.auto && e.k === 'u' && fast) { const n = seek(G, u, false); if (n && n !== e && Math.hypot(n.x - u.x, n.y - u.y) + 1.5 < Math.hypot(e.x - u.x, e.y - u.y)) { o.id = n.id; u.path = null; } } attack(G, u, e); return; }
  if (o.t === 'build') {
    const b = R.id.get(o.id); if (!b || u.fail > 6 || b.prog >= 1 && b.hp >= maxHp(b)) return afterBuild(G, u, b, o);
    if (!go(G, u, boxOf(b), .8)) return; u.fail = 0; const [x, y] = mid(b); u.face = Math.atan2(x - u.x, y - u.y); u.wk = G.tick; const D = B[b.type];
    if (b.prog < 1) { o.made = 1; b.prog = Math.min(1, b.prog + DT / D.time); b.hp = Math.min(D.hp, b.hp + D.hp * .9 * DT / D.time); if (b.prog >= 1) { G.P[b.o].made++; R.ev.push({ t: 'built', e: b, x, y, o: b.o }); if (b.type === 'great') { b.hold = HOLD; } } }
    else { const h = 14 * DT, P = G.P[u.o]; if (P.res.clay < h * .08) { u.ord = null; return; } P.res.clay -= h * .08; b.hp = Math.min(D.hp, b.hp + h); }
    return;
  }
  if (o.t === 'gather') {
    const P = G.P[u.o], cap = 10 + (P.tech.baskets ? 6 : 0);
    if (u.cr && u.cr !== o.r) { if (!o.back) { u.cr = null; u.cn = 0; } }
    if (o.back || u.cn >= cap) {
      o.back = 1; const b = nearDrop(G, u.o, u.x, u.y); if (!b) { u.ord = null; return; }
      if (go(G, u, boxOf(b), .8)) { P.res[u.cr] += u.cn; P.got += u.cn; R.ev.push({ t: 'stored', r: u.cr, n: Math.round(u.cn), x: u.x, y: u.y, o: u.o }); u.cn = 0; u.cr = null; o.back = 0; u.fail = 0; if (o.stop) { u.ord = null; } } else if (u.fail > 8) { u.ord = null; } return;
    }
    let e = R.id.get(o.id); if (!e || u.fail > 3) { const nx = o.lx ?? u.x, ny = o.ly ?? u.y; let n = o.r === 'food' ? nearNode(G, nx, ny, 'food', 9) || freeField(G, u) : nearNode(G, nx, ny, o.r); if (n && n.id === o.id) n = null; if (!n) { if (u.cn > 0) { o.back = 1; o.stop = 1; u.fail = 0; } else { u.ord = null; u.gx = u.x; u.gy = u.y; } return; } o.id = n.id; u.path = null; u.fail = 0; R.work.set(n.id, (R.work.get(n.id) || 0) + 1); e = n; }
    o.lx = e.x; o.ly = e.y; if (!go(G, u, boxOf(e), e.k === 'b' ? .35 : .8)) return; u.fail = 0; u.wk = G.tick; const [x, y] = mid(e);
    if (e.type === 'field') { u.face = Math.sin(G.tick / 60 + u.id) * 3; } else u.face = Math.atan2(x - u.x, y - u.y);
    const base = e.type === 'field' ? .82 : N_[e.type].rate, boost = o.r === 'food' ? P.tech.canals : P.tech.picks, amt = Math.min(base * (boost ? 1.25 : 1) * (P.ai ? LEVELS[G.level].rate : 1) * DT, cap - u.cn, e.k === 'n' ? e.n : 9);
    u.cr = o.r; u.cn += amt; if (cap - u.cn < 1e-6) u.cn = cap; if (e.k === 'n') { e.n -= amt; if (e.n <= 1e-6) { drop(G, e); R.nodes = true; } } if (G.tick % 26 === u.id % 26) R.ev.push({ t: 'work', x, y, r: o.r, o: u.o });
  }
}
function afterBuild(G, u, b, o) {
  u.ord = null; u.path = null; u.fail = 0; u.gx = u.x; u.gy = u.y; if (!b) return; const done = b.prog >= 1;
  if (done && b.type === 'field' && o.made && !G.R.work.get(b.id)) return order(G, u, { t: 'gather', id: b.id, r: 'food' });
  let s = null, sd = 12; for (const c of G.blds) if (c !== b && c.o === u.o && c.prog < 1) { const d = dBox(u.x, u.y, boxOf(c)); if (d < sd) { sd = d; s = c; } } if (s) return order(G, u, { t: 'build', id: s.id });
  if (done && o.made && b.type === 'store') { let n = null, bd = 8; for (const r of RES) { const c = nearNode(G, b.x + 1, b.y + 1, r, bd); if (c) { bd = Math.hypot(c.x - b.x, c.y - b.y); n = c; } } if (n) order(G, u, { t: 'gather', id: n.id, r: N_[n.type].res }); }
}

/* ---------- the world, one tick ---------- */
function tick(G) {
  if (G.over) return; const R = G.R; G.tick++; R.pb = 14;
  if (G.tick % 10 === 1) { R.work.clear(); for (const u of G.units) if (u.ord && u.ord.t === 'gather') R.work.set(u.ord.id, (R.work.get(u.ord.id) || 0) + 1); }
  R.hash.clear(); for (const u of G.units) { u.px = u.x; u.py = u.y; const k = (u.y / 4 | 0) * 100 + (u.x / 4 | 0), l = R.hash.get(k); l ? l.push(u) : R.hash.set(k, [u]); }
  for (const u of G.units) if (u.hp > 0) think(G, u);
  // keep bodies apart
  for (const l of R.hash.values()) for (const u of l) for (let cy = -1; cy < 1; cy++) for (let cx = -1; cx < 2; cx++) {
    if (cy === 0 && cx > 0) continue; const m = R.hash.get(((u.y / 4 | 0) + cy) * 100 + (u.x / 4 | 0) + cx); if (!m) continue;
    for (const v of m) { if (v === u || (cx === 0 && cy === 0 && v.id > u.id)) continue; const mn = (U[u.type].r + U[v.type].r) * .95; let dx = u.x - v.x, dy = u.y - v.y, d = Math.hypot(dx, dy); if (d >= mn) continue;
      if (u.type === 'maker' && v.type === 'maker' && u.ord && v.ord && (u.path || v.path)) continue; if (d < .01) { dx = Math.random() - .5; dy = Math.random() - .5; d = .7; }
      const p = (mn - d) * .28 / d, uw = u.wk === G.tick ? .2 : 1, vw = v.wk === G.tick ? .2 : 1; step(G, u, dx * p * uw, dy * p * uw); step(G, v, -dx * p * vw, -dy * p * vw); }
  }
  for (const b of G.blds) {
    if (b.hp <= 0 || b.prog < 1) continue; const D = B[b.type], P = G.P[b.o];
    if (D.atk) { b.cd -= DT; if (b.cd <= 0) { const [x, y] = mid(b), e = nearFoe(G, b.o, x, y, D.range + b.s / 2, false); if (e) { b.cd = D.cd; strike(G, b, e, { atk: D.atk + P.age * 2, range: D.range }); } else b.cd = .4; } }
    if (b.hold !== undefined) { b.hold -= DT; if (b.hold <= 0 && !G.over) G.over = b.o === 0 ? { win: true, why: 'Your Great Kiln stood through the firing.' } : { win: false, why: 'A rival Great Kiln stood through the firing.' }; }
    const q = b.q[0]; if (!q) continue; if (q.t < q.d) q.t += DT; if (q.t < q.d) continue;
    if (q.k === 'u') {
      const [used, cap] = pops(G, b.o); b.full = used >= cap; if (b.full) continue; const [mx, my] = mid(b), r = b.rally, a = r ? Math.atan2(r.y - my, r.x - mx) : Math.atan2(G.N / 2 - my, G.N / 2 - mx), f = free(G, mx + Math.cos(a) * (b.s / 2 + .6), my + Math.sin(a) * (b.s / 2 + .6)), u = addU(G, q.id, b.o, f[0], f[1]);
      if (r) { const t = r.id && R.id.get(r.id); if (q.id === 'maker' && r.r) { const n = t && t.k === 'n' ? t : nearNode(G, r.x, r.y, r.r) || (r.r === 'food' && freeField(G, u)); if (n) order(G, u, { t: 'gather', id: n.id, r: r.r }); } if (!u.ord) { const p = free(G, r.x + Math.random() * 1.6 - .8, r.y + Math.random() * 1.6 - .8); order(G, u, { t: 'move', x: p[0], y: p[1] }); } } R.ev.push({ t: 'trained', o: b.o, id: q.id, x: f[0], y: f[1] });
    } else if (q.k === 't') { P.tech[q.id] = 1; R.ev.push({ t: 'tech', o: b.o, id: q.id }); } else { P.age++; R.ev.push({ t: 'age', o: b.o, age: P.age }); }
    b.full = false; b.q.shift();
  }
  for (const s of G.shots) { s.t += DT; const e = R.id.get(s.id); if (e && !s.sp) { const m = mid(e); s.tx = m[0]; s.ty = m[1]; } if (s.t < s.d) continue; s.end = 1;
    if (s.sp) { R.ev.push({ t: 'boom', x: s.tx, y: s.ty }); for (const u of [...G.units]) if (u.o !== s.o && u.hp > 0 && Math.hypot(u.x - s.tx, u.y - s.ty) < s.sp) hurt(G, u, e && e.k === 'b' ? s.dmg / s.vs : s.dmg, s.o, s.src); if (e && e.k === 'b') hurt(G, e, s.dmg, s.o, s.src); } else if (e) hurt(G, e, s.dmg, s.o, s.src); }
  if (G.shots.length) G.shots = G.shots.filter(s => !s.end);
  if (R.dirty) { R.dirty = false; const live = e => R.id.get(e.id) === e; G.units = G.units.filter(live); G.blds = G.blds.filter(live); const n = G.nodes.length; G.nodes = G.nodes.filter(live); if (n !== G.nodes.length) R.nodes = true; }
  if (G.tick % 5 === 0) see(G);
  for (const P of G.P) if (P.ai && !P.dead && (G.tick + P.i * 7) % LEVELS[G.level].think === 0) rival(G, P);
}
function see(G) {
  const N = G.N, v = G.R.vis; v.fill(0);
  const eye = (cx, cy, r) => { for (let y = Math.max(0, cy - r | 0); y <= Math.min(N - 1, cy + r); y++) for (let x = Math.max(0, cx - r | 0); x <= Math.min(N - 1, cx + r); x++) if ((x + .5 - cx) ** 2 + (y + .5 - cy) ** 2 < r * r) v[y * N + x] = G.exp[y * N + x] = 1; };
  for (const u of G.units) if (u.o === 0) eye(u.x, u.y, U[u.type].sight); for (const b of G.blds) if (b.o === 0) { const [x, y] = mid(b); eye(x, y, b.prog < 1 ? 3 : B[b.type].sight); }
  for (const b of G.blds) if (!b.seen) for (let j = b.y; j < b.y + b.s && !b.seen; j++) for (let i = b.x; i < b.x + b.s; i++) if (v[j * N + i]) { b.seen = true; break; }
}

/* ---------- computer rivals ---------- */
function spot(G, o, type, cx, cy, r0, r1) {
  const N = G.N, s = B[type].s, gap = type === 'field' ? 0 : 1;
  for (let r = r0; r <= r1; r++) { const c = []; for (let k = 0; k < 14 + r * 3; k++) { const a = Math.random() * 6.283; c.push([Math.round(cx + Math.cos(a) * r - s / 2), Math.round(cy + Math.sin(a) * r - s / 2)]); }
    for (const [x, y] of c) { if (!canPlace(G, type, x, y, o)) continue; let ok = true; for (let j = y - gap; j < y + s + gap && ok; j++) for (let i = x - gap; i < x + s + gap; i++) if (i < 0 || j < 0 || i >= N || j >= N || G.R.occ[j * N + i]) { ok = false; break; } if (ok && G.R.reach[y * N + x]) return [x, y]; } }
  return null;
}
function rival(G, P) {
  const o = P.i, L = LEVELS[G.level], t = G.tick * DT, mine = G.units.filter(u => u.o === o), blds = G.blds.filter(b => b.o === o), done = blds.filter(b => b.prog >= 1);
  const hearth = done.find(b => b.type === 'hearth'); if (!hearth) return; const [hx, hy] = mid(hearth), makers = mine.filter(u => u.type === 'maker'), army = mine.filter(u => u.type !== 'maker');
  const n = k => blds.filter(b => b.type === k).length, has = k => done.some(b => b.type === k), sites = blds.filter(b => b.prog < 1 && !B[b.type].line), rows = blds.filter(b => b.prog < 1 && B[b.type].line), [used, cap] = pops(G, o), left = { ...P.res };
  const want = c => { const ok = Object.keys(c).every(r => left[r] >= c[r]); for (const r in c) left[r] -= c[r]; return ok; };
  const crew = (x, y, k) => makers.filter(u => !u.ord || u.ord.t === 'gather').sort((a, b) => (a.ord ? 6 : 0) + Math.hypot(a.x - x, a.y - y) - (b.ord ? 6 : 0) - Math.hypot(b.x - x, b.y - y)).slice(0, k).map(u => u.id);
  const build = (type, cx = hx, cy = hy, r0 = 5, r1 = 15, k = 2) => { if (!want(B[type].cost)) return false; const p = spot(G, o, type, cx, cy, r0, r1); if (!p) { return false; } return place(G, o, type, p[0], p[1], crew(p[0], p[1], k)); };
  for (const s of sites) if (!makers.some(u => u.ord && u.ord.t === 'build' && u.ord.id === s.id)) for (const i of crew(s.x, s.y, 2)) order(G, G.R.id.get(i), { t: 'build', id: s.id });
  for (const b of done) if (b.hp < maxHp(b) * .7 && G.tick - (b.hit || 0) > 100 && !B[b.type].line && !makers.some(u => u.ord && u.ord.id === b.id)) for (const i of crew(b.x, b.y, 1)) order(G, G.R.id.get(i), { t: 'build', id: b.id });
  // spend, most urgent first; what an early item needs is held back from later ones
  if (cap < POP_MAX && cap - used < 3 + n('yard') + n('pen') && !sites.some(s => s.type === 'hut')) build('hut', hx, hy, 5, 16, 1);
  const goal = Math.min(L.makers, 10 + t / 14), ups = hearth.q.some(q => q.k === 'a'); if (makers.length < goal && hearth.q.length < 1 && want(U.maker.cost)) enqueue(G, hearth, 'u', 'maker');
  const by = { food: [], reed: [], clay: [], copper: [] }; for (const u of makers) if (u.ord && u.ord.t === 'gather') by[u.ord.r].push(u);
  if (makers.length > 7 && sites.length < 2) for (const r of ['reed', 'copper', 'clay', 'food']) { const g = by[r].filter(u => !u.ord.back && G.R.id.get(u.ord.id)?.k === 'n'); if (g.length < 2) continue; const e = G.R.id.get(g[0].ord.id), dr = nearDrop(G, o, e.x, e.y); if (dr && dBox(e.x, e.y, boxOf(dr)) > 5.5 && !sites.some(s => s.type === 'store')) { build('store', e.x + .5, e.y + .5, 2, 5, 1); break; } }
  const figs = G.nodes.filter(e => e.type === 'fig' && Math.hypot(e.x - hx, e.y - hy) < 12).length, fw = Math.max(0, Math.round(makers.length * .48) - figs * 2); if (n('field') < Math.min(fw, 14) && !sites.some(s => s.type === 'field')) build('field', hx, hy, 3, 11, 1);
  if (makers.length >= 9 && !n('yard')) build('yard', hx, hy, 6, 14);
  if (P.age < 2 && !ups && has('yard') && makers.length >= (P.age ? Math.min(L.makers, 20) : 13) && (!P.age || t > 300)) { if (want(AGES[P.age + 1].cost)) enqueue(G, hearth, 'a'); }
  if (P.age > 0) { if (!n('pen')) build('pen', hx, hy, 6, 15); if (!n('glazery')) build('glazery', hx, hy, 5, 14); if (!L.calm && n('tower') < P.age + G.level) build('tower', hx + (G.N / 2 - hx) * .2, hy + (G.N / 2 - hy) * .2, 2, 9, 1); if (n('yard') < 2 && makers.length > 18) build('yard', hx, hy, 6, 16); }
  if (rows.length && !makers.some(u => u.ord && u.ord.t === 'build' && B[G.R.id.get(u.ord.id)?.type]?.line)) for (const i of crew(rows[0].x, rows[0].y, 2)) order(G, G.R.id.get(i), { t: 'build', id: rows[0].id });
  if (G.level && !L.calm && P.age > 0 && has('pen') && has('glazery') && !P.ring && left.clay > 190) {
    P.ring = 1; const a0 = Math.atan2(G.N / 2 - hy, G.N / 2 - hx), pts = []; let prev = null;
    for (let k = -8; k <= 8; k++) { const a = a0 + k * .1, q = [Math.floor(hx + Math.cos(a) * 14), Math.floor(hy + Math.sin(a) * 14)]; if (prev) pts.push(...lineOf(prev[0], prev[1], q[0], q[1]).slice(1)); prev = q; }
    pts.forEach(([x, y], i) => { place(G, o, i % 7 === 3 ? 'gate' : 'wall', x, y, []); });
  }
  if (P.age > 1 && !n('works')) build('works', hx, hy, 6, 16);
  if (makers.length > 11) for (const b of done) for (const id of B[b.type].tech || []) if (!b.q.length && !P.tech[id] && !blocked(G, b, 't', id) && want(T[id].cost)) { enqueue(G, b, 't', id); break; }
  if (army.length < L.cap) for (const b of done) { const tr = B[b.type].train; if (!tr || b.type === 'hearth' || b.q.length) continue; const id = tr[Math.random() * tr.length | 0]; if (U[id].age <= P.age && want(U[id].cost)) enqueue(G, b, 'u', id); }
  // share out the makers
  const mix = P.age === 0 ? { food: .52, reed: .38, clay: .06, copper: .04 } : P.age === 1 ? { food: .45, reed: .22, clay: .13, copper: .2 } : { food: .4, reed: .2, clay: .14, copper: .26 };
  const tot = makers.length || 1, need = () => RES.slice().sort((a, b) => (by[a].length / tot - mix[a]) - (by[b].length / tot - mix[b])), assign = (u, list) => { for (const r of list) { const e = (r === 'food' && freeField(G, u)) || nearNode(G, hx, hy, r, 26); if (e) { order(G, u, { t: 'gather', id: e.id, r }); by[r].push(u); return true; } } return false; };
  for (const u of makers) if (!u.ord) assign(u, need());
  const nl = need(), lo = nl[0], hi_ = nl[3]; if (by[hi_].length / tot - mix[hi_] > .1 && by[lo].length / tot < mix[lo] - .06) { const u = by[hi_].find(u => !u.ord.back && u.cn < 2); if (u) { by[hi_].splice(by[hi_].indexOf(u), 1); assign(u, [lo]); } }
  // army: defend first, then march in waves
  const send = (us, x, y, am) => { const ids = us.map(u => u.id); ids.owner = o; command(G, ids, x, y, 0, am); };
  const al = P.alarm; if (al && G.tick - al.t < 60 && blds.some(b => dBox(al.x, al.y, boxOf(b)) < 9)) { const idle = army.filter(u => (!u.ord || u.ord.t === 'move') && Math.hypot(u.x - al.x, u.y - al.y) < 40); if (idle.length) send(idle, al.x, al.y, true); }
  if (!P.att && t > L.first && army.length >= P.wave) { const foes = G.P.filter(q => q.i !== o && !q.dead).map(q => ({ q, h: G.blds.find(b => b.o === q.i && b.type === 'hearth') })).filter(f => f.h); const great = G.blds.find(b => b.type === 'great' && b.o !== o); foes.sort((a, b) => Math.hypot(a.h.x - hx, a.h.y - hy) - Math.hypot(b.h.x - hx, b.h.y - hy)); const f = foes[Math.random() < .7 ? 0 : foes.length - 1]; if (f) { P.att = { id: great ? great.id : f.h.id, n: army.length }; P.wave = Math.min(L.cap - 2, P.wave + L.grow); const m = mid(great || f.h); send(army, m[0], m[1], true); } }
  else if (P.att) { const e = G.R.id.get(P.att.id); if (!e || army.length < P.att.n * .3) { P.att = null; const a = Math.atan2(G.N / 2 - hy, G.N / 2 - hx); if (army.length) send(army, hx + Math.cos(a) * 6, hy + Math.sin(a) * 6, false); } else { const idle = army.filter(u => !u.ord); if (idle.length) { const m = mid(e); send(idle, m[0], m[1], true); } } }
}

/* ---------- saving ---------- */
function save(G) {
  const { R, exp, ...g } = G; let s = '', c = 0, last = 0; for (const v of exp) { if (v === last) c++; else { s += c + ','; last = v; c = 1; } } s += c;
  return { ...g, units: G.units.map(({ path, ...u }) => u), exp: s };
}
function load(d) {
  const G = JSON.parse(JSON.stringify(d)); if (G.v !== 1) throw Error('old save'); G.R = {}; terrain(G); connected(G); const e = new Uint8Array(G.N * G.N); let i = 0, v = 0; for (const c of d.exp.split(',')) { e.fill(v, i, i += +c); v ^= 1; } G.exp = e;
  for (const l of [G.units, G.blds, G.nodes]) for (const x of l) { G.R.id.set(x.id, x); if (x.k === 'u') { x.path = null; x.wait = 0; } else mark(G, x, true); } see(G); return G;
}
root.Sim = { DT, RES, AGES, POP_MAX, U, B, T, NODES: N_, LEVELS, HOLD, newGame, tick, order, command, place, placeLine, lineOf, raze, canPlace, cancelSite, enqueue, dequeue, blocked, itemOf, pops, can, mid, boxOf, dBox, defOf, maxHp, save, load, noise, free, clamp, addU, addB, see };
if (typeof module !== 'undefined') module.exports = root.Sim;
})(typeof window !== 'undefined' ? window : globalThis);
