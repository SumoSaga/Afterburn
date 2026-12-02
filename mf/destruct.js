/* Afterburn, prototype 118: destruction. Craters in the ground and walls that break where they are hit.
   Design and the Roblox plan: vault 02 Systems/Destruction and Craters.
   - Thin walls (mf/engine.js breakable()) are built from chunks about a metre square. A blast takes out the chunks in
     its radius and cracks the ring round it; a cracked chunk goes on the next hit. Chunks no longer joined to the
     ground fall. The game state is only each chunk's health (2, 1 or 0), which is what a Roblox server would send.
   - Collision is rebuilt from the chunks that are left, merged into as few boxes as it takes (an intact wall is one).
   - Flying and falling pieces are effects only: pooled, no collision, gone in a few seconds.
   - A blast near the ground carves a crater into the height map, so feet, troops and Titans all walk in it.
     The ground mesh is pushed down under it and a finer patch, coloured like the ground round it plus scorch, is
     laid over the top. Capped per match.
   Everything here is in metres; meshes are drawn at U. */
import { THREE, U, clamp, lerp, scene, BOXES, boxesChanged, boxesNear, groundH, SOL, PLAN, TERR, BRKW, puff, V3 } from "./engine.js";

const { HM, HM0, HX0, HZ0, HW, HD, FLK, LAND, YARDS, LAND_N, LAND_M, LAND_X0, LAND_Z0, LAND_S, flatToon } = TERR;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
export const DEST = { walls: [], chunks: 0, craters: 0, broken: 0, fallen: 0, debrisLive: 0, events: 0, MAXC: 64, onBreak: null };

/* ---------- breakable walls ---------- */
const CHU = 1, CHV = 1.1;   // target chunk size: a metre along, 1.1 metres up
const halls = PLAN && PLAN.halls ? PLAN.halls : [];
const inHall = (s) => halls.some(([x0, z0, x1, z1]) => s.x > x0 - .8 && s.x < x1 + .8 && s.z > z0 - .8 && s.z < z1 + .8);
const WALLS = DEST.walls;
for (const s of BRKW) { const az = s.d > s.w, L = az ? s.d : s.w, T = az ? s.w : s.d, nu = Math.max(1, Math.round(L / CHU)), nv = Math.max(1, Math.round(s.h / CHV));
  WALLS.push({ s, az, L, T, nu, nv, cu: L / nu, cv: s.h / nv, base: DEST.chunks, hp: new Uint8Array(nu * nv).fill(2), boxes: [], sol: [], hall: inHall(s), raised: s.raised,
    x0: s.x - s.w / 2, x1: s.x + s.w / 2, z0: s.z - s.d / 2, z1: s.z + s.d / 2, y0: s.y, y1: s.y + s.h });
  DEST.chunks += nu * nv; }

// chunk c of wall W: its centre and half sizes
function chunkBox(W, c, out) { const u = c % W.nu, v = (c / W.nu) | 0, a = -W.L / 2 + (u + .5) * W.cu, s = W.s;
  out.x = W.az ? s.x : s.x + a; out.z = W.az ? s.z + a : s.z; out.y = s.y + (v + .5) * W.cv; out.hx = W.az ? W.T / 2 : W.cu / 2; out.hz = W.az ? W.cu / 2 : W.T / 2; out.hy = W.cv / 2; return out; }
const _cb = {}, _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _col = new THREE.Color(), _col2 = new THREE.Color();

// one instanced mesh draws every chunk of every wall
let WMESH = null;
if (DEST.chunks) { const g = new THREE.BoxGeometry(1, 1, 1); g.deleteAttribute("uv"); g.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));
  WMESH = new THREE.InstancedMesh(g, flatToon, DEST.chunks); WMESH.scale.setScalar(U); WMESH.castShadow = WMESH.receiveShadow = true; WMESH.frustumCulled = false; scene.add(WMESH);
  for (const W of WALLS) for (let c = 0; c < W.nu * W.nv; c++) { chunkBox(W, c, _cb); _m.compose(_p.set(_cb.x, _cb.y, _cb.z), _q, _s.set(_cb.hx * 2, _cb.hy * 2, _cb.hz * 2)); WMESH.setMatrixAt(W.base + c, _m); WMESH.setColorAt(W.base + c, chunkCol(W, c, _col)); } }
// a chunk's colour: the wall's own, a panel tone per chunk, dark at the foot, the cap colour along the top, darker when cracked
function chunkCol(W, c, out) { const u = c % W.nu, v = (c / W.nu) | 0, o = W.s.o; out.set(W.s.col);
  if (v === W.nv - 1 && W.nv > 1 && o.cap && o.cap !== W.s.col && W.s.h >= 3) out.set(o.cap);
  else if (v === 0 && !W.raised && W.s.h >= 3) out.set(o.base && o.base !== W.s.col ? o.base : "#3c4046");
  out.multiplyScalar(lerp(.8, 1.04, (v + .5) / W.nv) * (.9 + hash(W.base + u, v) * .14));
  if (W.hp[c] === 1) out.multiplyScalar(.58); return out; }

// collision: the chunks still standing, merged along each row and then up, so an intact wall is still one box
function rebuildBoxes(W, gone) { for (const b of W.boxes) gone.add(b); W.boxes = []; let prev = [];
  for (let v = 0; v < W.nv; v++) { const row = []; let u = 0;
    while (u < W.nu) { if (!W.hp[v * W.nu + u]) { u++; continue; } const u0 = u; while (u < W.nu && W.hp[v * W.nu + u]) u++; const u1 = u - 1;
      const old = prev.find((b) => b._u0 === u0 && b._u1 === u1); if (old) { old.max[1] = W.s.y + (v + 1) * W.cv; row.push(old); continue; }
      const a0 = -W.L / 2 + u0 * W.cu, a1 = -W.L / 2 + (u1 + 1) * W.cu, s = W.s, b = { min: [0, s.y + v * W.cv, 0], max: [0, s.y + (v + 1) * W.cv, 0], _u0: u0, _u1: u1, brk: W };
      if (W.az) { b.min[0] = s.x - W.T / 2; b.max[0] = s.x + W.T / 2; b.min[2] = s.z + a0; b.max[2] = s.z + a1; } else { b.min[0] = s.x + a0; b.max[0] = s.x + a1; b.min[2] = s.z - W.T / 2; b.max[2] = s.z + W.T / 2; }
      W.boxes.push(b); row.push(b); }
    prev = row; } }
// what the troops path round: each run of columns standing up from the ground, as one piece of cover or one solid
function rebuildSol(W) { if (!SOL || W.raised) return; for (const q of W.sol) SOL.removeSolid(q); W.sol = []; const s = W.s; let u = 0;
  const stack = (u) => { let v = 0; while (v < W.nv && W.hp[v * W.nu + u]) v++; return v; };
  while (u < W.nu) { const n = stack(u); if (!n) { u++; continue; } const u0 = u; while (u < W.nu && stack(u) === n) u++;
    const a0 = -W.L / 2 + u0 * W.cu, a1 = -W.L / 2 + u * W.cu, am = (a0 + a1) / 2, x = W.az ? s.x : s.x + am, z = W.az ? s.z + am : s.z, gb = groundH(x, z), top = s.y + n * W.cv - gb;
    if (top <= .5) continue; const hw = W.az ? W.T / 2 : (a1 - a0) / 2, hd = W.az ? (a1 - a0) / 2 : W.T / 2;
    W.sol.push((top >= .8 && top <= 2.6 && hw * 2 < 8 && hd * 2 < 8 ? SOL.addCover : SOL.addSolid)({ x: x * U, z: z * U, yaw: 0, w: hw * U, d: hd * U, h: top * U })); } }
function commitBoxes(walls) { const gone = new Set(); for (const W of walls) rebuildBoxes(W, gone);
  if (gone.size) { let j = 0; for (let i = 0; i < BOXES.length; i++) if (!gone.has(BOXES[i])) BOXES[j++] = BOXES[i]; BOXES.length = j; }
  for (const W of walls) for (const b of W.boxes) BOXES.push(b); boxesChanged(); for (const W of walls) rebuildSol(W); }
commitBoxes(WALLS);

// which chunks are still held up: joined, side to side or up and down, to one standing on the ground
// (a raised wall, such as the piece over a doorway, rests on its two end chunks)
function unsupported(W) { const n = W.nu * W.nv, seen = new Uint8Array(n), st = [];
  for (let u = 0; u < W.nu; u++) { if (W.raised && u !== 0 && u !== W.nu - 1) continue; if (W.hp[u]) { seen[u] = 1; st.push(u); } }
  while (st.length) { const c = st.pop(), u = c % W.nu; for (const k of [c - 1, c + 1, c - W.nu, c + W.nu]) { if (k < 0 || k >= n || seen[k] || !W.hp[k]) continue; if ((k === c - 1 && u === 0) || (k === c + 1 && u === W.nu - 1)) continue; seen[k] = 1; st.push(k); } }
  const out = []; for (let c = 0; c < n; c++) if (W.hp[c] && !seen[c]) out.push(c); return out; }

/* ---------- debris: effects only, never collision, never sent ---------- */
const DMAX = 320, DEB = [];
let DMESH = null;
{ const g = new THREE.BoxGeometry(1, 1, 1); g.deleteAttribute("uv"); g.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));
  DMESH = new THREE.InstancedMesh(g, flatToon, DMAX); DMESH.scale.setScalar(U); DMESH.castShadow = true; DMESH.frustumCulled = false; DMESH.setColorAt(0, _col.set(1, 1, 1)); DMESH.count = 0; scene.add(DMESH);
  for (let i = 0; i < DMAX; i++) DEB.push({ live: false, p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler(), w: new THREE.Vector3(), sz: new THREE.Vector3(), col: new THREE.Color(), t: 0, life: 0, rest: false }); }
let dNext = 0;
function debris(x, y, z, sx, sy, sz, col, vx, vy, vz, life = 4 + Math.random() * 2) { let d = DEB.find((q) => !q.live); if (!d) { d = DEB[dNext]; dNext = (dNext + 1) % DMAX; }
  d.live = true; d.rest = false; d.p.set(x, y, z); d.v.set(vx, vy, vz); d.r.set(Math.random() * 3, Math.random() * 3, Math.random() * 3); d.w.set((Math.random() - .5) * 9, (Math.random() - .5) * 9, (Math.random() - .5) * 9); d.sz.set(sx, sy, sz); d.col.copy(col); d.t = 0; d.life = life; }
export function tickDestruction(dt) { if (!DMESH) return; let n = 0;
  for (const d of DEB) { if (!d.live) continue; d.t += dt; if (d.t >= d.life) { d.live = false; continue; }
    if (!d.rest) { d.v.y -= 22 * dt; d.p.addScaledVector(d.v, dt); d.r.x += d.w.x * dt; d.r.y += d.w.y * dt; d.r.z += d.w.z * dt;
      const g = groundH(d.p.x, d.p.z) + Math.min(d.sz.x, d.sz.y, d.sz.z) * .45; if (d.p.y < g) { d.p.y = g; if (Math.abs(d.v.y) < 2.2) { d.rest = true; d.v.set(0, 0, 0); } else { d.v.set(d.v.x * .45, -d.v.y * .28, d.v.z * .45); d.w.multiplyScalar(.5); } } }
    const k = 1 - smooth(d.life - .9, d.life, d.t); _m.compose(d.p, _q.setFromEuler(d.r), _s.copy(d.sz).multiplyScalar(k)); DMESH.setMatrixAt(n, _m); DMESH.setColorAt(n, d.col); n++; }
  DMESH.count = n; DEST.debrisLive = n; if (n) { DMESH.instanceMatrix.needsUpdate = true; if (DMESH.instanceColor) DMESH.instanceColor.needsUpdate = true; } }

/* ---------- breaking ---------- */
function hideChunk(W, c) { _m.makeScale(0, 0, 0); WMESH.setMatrixAt(W.base + c, _m); }
// take chunks out of a wall; from = where the force came from, push = how hard the pieces fly. Returns chunks lost.
function applyHits(W, hits, from, push, budget) { let lost = 0;
  for (const [c, dmg] of hits) { if (!W.hp[c]) continue; W.hp[c] = Math.max(0, W.hp[c] - dmg);
    if (W.hp[c]) { WMESH.setColorAt(W.base + c, chunkCol(W, c, _col)); continue; }
    lost++; hideChunk(W, c); chunkBox(W, c, _cb); chunkCol(W, c, _col);
    if (budget.n > 0) { const dx = _cb.x - from.x, dy = _cb.y - from.y, dz = _cb.z - from.z, dl = Math.hypot(dx, dy, dz) || 1, n = budget.n > 20 ? 2 : 1;
      for (let i = 0; i < n; i++) { const k = push * (.6 + Math.random() * .7); debris(_cb.x + (Math.random() - .5) * _cb.hx, _cb.y + (Math.random() - .5) * _cb.hy, _cb.z + (Math.random() - .5) * _cb.hz, _cb.hx * (.7 + Math.random() * .6), _cb.hy * (.7 + Math.random() * .6), _cb.hz * 1.4 + .1, _col, dx / dl * k + (Math.random() - .5) * 3, dy / dl * k * .5 + 3 + Math.random() * 4, dz / dl * k + (Math.random() - .5) * 3); budget.n--; } } }
  if (!lost) return 0;
  // what is left hanging falls in one piece per chunk, slowly at first
  for (const c of unsupported(W)) { W.hp[c] = 0; hideChunk(W, c); DEST.fallen++; chunkBox(W, c, _cb); if (budget.f-- > 0) debris(_cb.x, _cb.y, _cb.z, _cb.hx * 2, _cb.hy * 2, _cb.hz * 2, chunkCol(W, c, _col).multiplyScalar(1), (Math.random() - .5) * 1.2, -.5, (Math.random() - .5) * 1.2, 5 + Math.random()); lost++; }
  return lost; }
function finish(changed, at, lost) { if (!changed.length) return; WMESH.instanceMatrix.needsUpdate = true; if (WMESH.instanceColor) WMESH.instanceColor.needsUpdate = true; commitBoxes(changed);
  if (lost) { DEST.broken += lost; puff(V3(at.x * U, at.y * U, at.z * U), { n: Math.min(30, 8 + lost * 2), color: "#9a8f80", dark: true, opacity: .55, size: 10 + Math.min(lost, 20), life: 1.6, grow: 2, drag: 2.5, vel: () => V3((Math.random() - .5) * 50, 10 + Math.random() * 30, (Math.random() - .5) * 50) }); if (DEST.onBreak) DEST.onBreak(at, lost); } }
const distBox = (x, y, z, b) => Math.hypot(Math.max(b.x - b.hx - x, 0, x - b.x - b.hx), Math.max(b.y - b.hy - y, 0, y - b.y - b.hy), Math.max(b.z - b.hz - z, 0, z - b.z - b.hz));
// a blast: chunks inside ri go, chunks out to ro are cracked (or go if they were cracked already)
function breakWalls(x, y, z, radius) { if (!WMESH) return 0; const ri = clamp(radius * .3, .45, 3), ro = clamp(radius * .55, .8, 4.5), changed = [], budget = { n: 60, f: 120 }, from = { x, y, z }; let lost = 0;
  for (const W of WALLS) { if (x < W.x0 - ro || x > W.x1 + ro || z < W.z0 - ro || z > W.z1 + ro || y < W.y0 - ro || y > W.y1 + ro) continue; const hits = [];
    for (let c = 0; c < W.nu * W.nv; c++) { if (!W.hp[c]) continue; const d = distBox(x, y, z, chunkBox(W, c, _cb)); if (d < ri) hits.push([c, 2]); else if (d < ro) hits.push([c, 1]); }
    if (!hits.length) continue; const n = applyHits(W, hits, from, 6 + radius * 2.5, budget); changed.push(W); lost += n; }
  finish(changed, { x, y, z }, lost); return lost; }
// a Titan walking into low cover (3.2 m or less, never the walls of a roofed point) knocks it down
export function crushAt(x, y, z, r, h, vx, vz) { if (!WMESH) return 0; const reach = r + .55, changed = [], budget = { n: 30, f: 40 }; let lost = 0;
  for (const W of WALLS) { if (W.hall || W.s.h > 3.2 || x < W.x0 - reach || x > W.x1 + reach || z < W.z0 - reach || z > W.z1 + reach) continue; const hits = [];
    for (let c = 0; c < W.nu * W.nv; c++) { if (!W.hp[c]) continue; chunkBox(W, c, _cb); if (_cb.y - _cb.hy > y + h * .6) continue; if (Math.hypot(Math.max(_cb.x - _cb.hx - x, 0, x - _cb.x - _cb.hx), Math.max(_cb.z - _cb.hz - z, 0, z - _cb.z - _cb.hz)) < reach) hits.push([c, 2]); }
    if (!hits.length) continue; lost += applyHits(W, hits, { x: x - vx, y: y - 1, z: z - vz }, 5, budget); changed.push(W); }
  finish(changed, { x, y: y + 1, z }, lost); return lost; }

/* ---------- craters ---------- */
const SCH = new Float32Array(HW * HD);   // scorch, 0 to 1, per metre of the height map
const CRATERS = [];
// the land's grid points, and which of its vertices sit on each (built the first time a crater needs them)
let LIDX = null, LOFF = null, LGH = null, YIDX = null, YOFF = null; const YC = 2, YX0 = HX0, YZ0 = HZ0, YNX = Math.ceil(HW / YC) + 1, YNZ = Math.ceil(HD / YC) + 1;
function csr(P, keyOf, nKeys) { const cnt = new Int32Array(nKeys + 1), keys = new Int32Array(P.count); for (let v = 0; v < P.count; v++) { const k = keyOf(P.getX(v), P.getZ(v)); keys[v] = k; if (k >= 0) cnt[k + 1]++; }
  for (let i = 0; i < nKeys; i++) cnt[i + 1] += cnt[i]; const fill = cnt.slice(0, nKeys), idx = new Int32Array(cnt[nKeys]); for (let v = 0; v < P.count; v++) if (keys[v] >= 0) idx[fill[keys[v]]++] = v; return [idx, cnt]; }
function landIndex() { if (LIDX) return; const NX = LAND_N + 1, NZ = LAND_M + 1, P = LAND.geometry.attributes.position;
  [LIDX, LOFF] = csr(P, (x, z) => { const i = Math.round((x - LAND_X0) / LAND_S), j = Math.round((z - LAND_Z0) / LAND_S); return i < 0 || j < 0 || i >= NX || j >= NZ ? -1 : j * NX + i; }, NX * NZ);
  LGH = new Float32Array(NX * NZ); for (let k = 0; k < NX * NZ; k++) if (LOFF[k + 1] > LOFF[k]) LGH[k] = P.getY(LIDX[LOFF[k]]);
  if (YARDS) [YIDX, YOFF] = csr(YARDS.geometry.attributes.position, (x, z) => { const i = Math.floor((x - YX0) / YC), j = Math.floor((z - YZ0) / YC); return i < 0 || j < 0 || i >= YNX || j >= YNZ ? -1 : j * YNX + i; }, YNX * YNZ); }
// the land mesh's own height at a spot (its 2.5 m grid, between the points)
function coarseAt(x, z) { const NX = LAND_N + 1, fx = clamp((x - LAND_X0) / LAND_S, 0, LAND_N - .001), fz = clamp((z - LAND_Z0) / LAND_S, 0, LAND_M - .001), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * NX + i;
  return (LGH[k] * (1 - u) + LGH[k + 1] * u) * (1 - v) + (LGH[k + NX] * (1 - u) + LGH[k + NX + 1] * u) * v; }
const minAround = (x, z, s) => { let m = Infinity; for (const a of [-s, 0, s]) for (const b of [-s, 0, s]) m = Math.min(m, groundH(x + a, z + b)); return m; };
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c3 = new THREE.Vector3();
function reflat(geo, tris) { const P = geo.attributes.position, n = geo.attributes.normal; for (const t of tris) { const i = t * 3; _a.fromBufferAttribute(P, i); _b.fromBufferAttribute(P, i + 1).sub(_a); _c3.fromBufferAttribute(P, i + 2).sub(_a); _b.cross(_c3).normalize(); for (let k = 0; k < 3; k++) n.setXYZ(i + k, _b.x, _b.y, _b.z); } n.needsUpdate = true; }
function pushDown(geo, idx, off, keys, depthFn) { const P = geo.attributes.position, tris = new Set(); for (const k of keys) for (let q = off[k]; q < off[k + 1]; q++) { const v = idx[q], y = depthFn(P.getX(v), P.getZ(v)); if (y < P.getY(v)) { P.setY(v, y); tris.add((v / 3) | 0); } }
  if (tris.size) { P.needsUpdate = true; reflat(geo, tris); } }
// the overlay: 15 m tiles on the land's grid, each only as far round its craters as they reach, rebuilt when one lands
const TILE = 15, TSEG = 24, TQ = TILE / TSEG, TILES = new Map(), scorchA = new THREE.Color("#241d16"), scorchB = new THREE.Color("#15120f"), ejecta = new THREE.Color("#7a634a");
function groundCol(x, z, out) { const Y = TERR.yards; for (let i = Y.length - 1; i >= 0; i--) { const [cx, cz, r] = Y[i]; if (Math.abs(x - cx) < r && Math.abs(z - cz) < r) { const N = Math.round(2 * r / .75), q = 2 * r / N; return TERR.yardCol(cx - r + (Math.floor((x - cx + r) / q) + .5) * q, cz - r + (Math.floor((z - cz + r) / q) + .5) * q, out); } }
  return TERR.landCol(LAND_X0 + (Math.floor((x - LAND_X0) / LAND_S) + .5) * LAND_S, LAND_Z0 + (Math.floor((z - LAND_Z0) / LAND_S) + .5) * LAND_S, out); }
const scorchAt = (x, z) => { const fx = clamp(x - HX0, 0, HW - 1.001), fz = clamp(z - HZ0, 0, HD - 1.001), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * HW + i; return (SCH[k] * (1 - u) + SCH[k + 1] * u) * (1 - v) + (SCH[k + HW] * (1 - u) + SCH[k + HW + 1] * u) * v; };
function buildTile(ti, tj) { const key = tj * 1000 + ti, x0 = LAND_X0 + ti * TILE, z0 = LAND_Z0 + tj * TILE, near = CRATERS.filter((c) => c.x + c.reach > x0 && c.x - c.reach < x0 + TILE && c.z + c.reach > z0 && c.z - c.reach < z0 + TILE);
  // the patch sits 3 cm over the ground and dips under it near its edge, so where it ends the two meet with no step for the outline to catch
  const H = new Float32Array((TSEG + 1) * (TSEG + 1)); for (let j = 0; j <= TSEG; j++) for (let i = 0; i <= TSEG; i++) { const x = x0 + i * TQ, z = z0 + j * TQ; let e = -1; for (const c of near) e = Math.max(e, c.reach - Math.hypot(x - c.x, z - c.z));
    H[j * (TSEG + 1) + i] = Math.max(groundH(x, z), coarseAt(x, z) + .04) + lerp(-.3, .03, smooth(.9, 2.9, e)); }
  const pos = [], col = [], cache = new Map();
  for (let j = 0; j < TSEG; j++) for (let i = 0; i < TSEG; i++) { const cx = x0 + (i + .5) * TQ, cz = z0 + (j + .5) * TQ; if (!near.some((c) => Math.hypot(cx - c.x, cz - c.z) < c.reach)) continue;
    const ck = Math.floor((cx - LAND_X0) / LAND_S) * 4096 + Math.floor((cz - LAND_Z0) / LAND_S); let base = cache.get(ck); if (!base) { base = groundCol(cx, cz, new THREE.Color()); cache.set(ck, base); }
    let ej = 0; for (const c of near) { const t = Math.hypot(cx - c.x, cz - c.z) / c.cr; ej = Math.max(ej, Math.exp(-(((t - 1.25) / .3) ** 2))); }
    const sc = scorchAt(cx, cz); _col.copy(base).lerp(_col2.copy(ejecta), ej * .55 * (.7 + hash(cz, cx) * .6)).lerp(_col2.copy(scorchA).lerp(scorchB, hash(cx, cz)), sc * .9); if (sc > .05 && hash(cz, cx) > .88) _col.multiplyScalar(.7);   // thrown-up dirt round the rim, scorch in the bowl
    const q = [[i, j], [i, j + 1], [i + 1, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]]; for (const [a, b] of q) { pos.push(x0 + a * TQ, H[b * (TSEG + 1) + a], z0 + b * TQ); col.push(_col.r, _col.g, _col.b); } }
  let m = TILES.get(key); if (m) { scene.remove(m); m.geometry.dispose(); TILES.delete(key); } if (!pos.length) return;
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
  m = new THREE.Mesh(g, flatToon); m.scale.setScalar(U); m.receiveShadow = true; m.layers.set(3); scene.add(m); TILES.set(key, m); }   // layer 3: drawn in colour but left out of the outline pass, so the patch's edge never shows
// how much a crater may dig at a spot: nothing under or right beside anything standing on the ground, nothing in a river or lava
function digMask(x, z, h) { if (FLK[clamp(Math.round(z - HZ0), 0, HD - 1) * HW + clamp(Math.round(x - HX0), 0, HW - 1)] > .1) return 0; let w = 1;
  for (const b of boxesNear(x, z, 2)) { if (b.min[1] > h + .8) continue; const d = Math.hypot(Math.max(b.min[0] - x, 0, x - b.max[0]), Math.max(b.min[2] - z, 0, z - b.max[2])); w = Math.min(w, smooth(.4, 1.8, d)); if (!w) return 0; } return w; }
function carve(x, y, z, radius) { if (CRATERS.length >= DEST.MAXC || !LAND) return false; const gh = groundH(x, z), up = y - gh, lim = radius * .5 + .5; if (up > lim || up < -2) return false;
  const cr = clamp(radius * .5, .9, 4.5), depth = clamp(cr * .38, .3, 1.6) * (1 - Math.max(0, up) / lim * .7), rim = cr * 1.35, reach = rim + 4.2;
  landIndex(); let dug = 0;
  for (let j = Math.floor(z - rim - HZ0); j <= Math.ceil(z + rim - HZ0); j++) for (let i = Math.floor(x - rim - HX0); i <= Math.ceil(x + rim - HX0); i++) { if (i < 0 || j < 0 || i >= HW || j >= HD) continue;
    const px = HX0 + i, pz = HZ0 + j, k = j * HW + i, t = Math.hypot(px - x, pz - z) / cr; if (t > 1.6) continue; SCH[k] = Math.max(SCH[k], 1 - smooth(.75, 1.6, t)); if (t > rim / cr) continue;
    const w = digMask(px, pz, HM[k]); if (!w) continue; const dz = t < 1 ? -depth * (1 - t * t) : depth * .22 * Math.sin(Math.PI * (t - 1) / (rim / cr - 1)); HM[k] = Math.max(HM0[k] - 3, HM[k] + dz * w); dug++; }
  const NX = LAND_N + 1, keys = [], R = rim + 1.3;
  for (let j = Math.max(0, Math.floor((z - R - LAND_Z0) / LAND_S)); j <= Math.min(LAND_M, Math.ceil((z + R - LAND_Z0) / LAND_S)); j++) for (let i = Math.max(0, Math.floor((x - R - LAND_X0) / LAND_S)); i <= Math.min(LAND_N, Math.ceil((x + R - LAND_X0) / LAND_S)); i++) keys.push(j * NX + i);
  pushDown(LAND.geometry, LIDX, LOFF, keys, (vx, vz) => minAround(vx, vz, LAND_S / 2) - .06); for (const k of keys) if (LOFF[k + 1] > LOFF[k]) LGH[k] = LAND.geometry.attributes.position.getY(LIDX[LOFF[k]]);
  if (YARDS) { const yk = []; for (let j = Math.max(0, Math.floor((z - R - YZ0) / YC)); j <= Math.min(YNZ - 1, Math.floor((z + R - YZ0) / YC)); j++) for (let i = Math.max(0, Math.floor((x - R - YX0) / YC)); i <= Math.min(YNX - 1, Math.floor((x + R - YX0) / YC)); i++) yk.push(j * YNX + i); pushDown(YARDS.geometry, YIDX, YOFF, yk, (vx, vz) => minAround(vx, vz, .4) - .05); }
  CRATERS.push({ x, z, cr, depth, reach }); DEST.craters = CRATERS.length;
  for (let tj = Math.floor((z - reach - LAND_Z0) / TILE); tj <= Math.floor((z + reach - LAND_Z0) / TILE); tj++) for (let ti = Math.floor((x - reach - LAND_X0) / TILE); ti <= Math.floor((x + reach - LAND_X0) / TILE); ti++) buildTile(ti, tj);
  return dug > 0; }

/* ---------- one blast, from anywhere ----------
   The same blast can reach this from two places in a match (the host's copy and the player's own), so one that
   matches a blast in the last second and a half, within 1.5 m, is let go. */
const RECENT = [];
export function blastAt(x, y, z, radius) { const now = performance.now(); for (let i = RECENT.length - 1; i >= 0; i--) if (now - RECENT[i][4] > 1500) RECENT.splice(i, 1);
  if (RECENT.some((q) => Math.hypot(q[0] - x, q[1] - y, q[2] - z) < 1.5 && Math.abs(q[3] - radius) < .8)) return false; RECENT.push([x, y, z, radius, now]); DEST.events++;
  const lost = breakWalls(x, y, z, radius); if (radius >= 1.4) carve(x, y, z, radius); return lost; }
export const DEST_API = { blastAt, crushAt, tickDestruction, carve, breakWalls, CRATERS, TILES };
