// Grapple sanity sim (P114): runs mf/grapple.js against one pillar with no engine. node tools/grapple_sim.mjs
import { GRAPPLE as C, grappleFire, grappleForces, grappleRope } from "../mf/grapple.js";
// world: a tall pillar (box) x in [10,12], z in [-1,1], y 0..20; ground y=0
const box = { min: [10, 0, -1], max: [12, 20, 1] };
function ray(o, d, m) { let t0 = 0, t1 = m; for (let a = 0; a < 3; a++) { const k = "xyz"[a]; if (Math.abs(d[k]) < 1e-9) { if (o[k] < box.min[a] || o[k] > box.max[a]) return m; continue; }
  let ta = (box.min[a] - o[k]) / d[k], tb = (box.max[a] - o[k]) / d[k]; if (ta > tb) [ta, tb] = [tb, ta]; t0 = Math.max(t0, ta); t1 = Math.min(t1, tb); if (t0 > t1) return m; } return t0 > 0 ? t0 : m; }
const norm = (v) => { const l = Math.hypot(v.x, v.y, v.z); return { x: v.x / l, y: v.y / l, z: v.z / l }; };
function run(name, pos, vel, aimAt, look) {
  const body = { pos: { ...pos }, vel: { ...vel }, h: 1.8, grounded: pos.y <= 0 }; const eye = { x: pos.x, y: pos.y + 1.6, z: pos.z };
  const g = grappleFire(eye, norm({ x: aimAt.x - eye.x, y: aimAt.y - eye.y, z: aimAt.z - eye.z }), ray); if (!g) return console.log(name, "no bite");
  const dt = 1 / 60; let out = []; let ev;
  for (let i = 0; i < 300; i++) { const chest = { x: body.pos.x, y: body.pos.y + 1.08, z: body.pos.z };
    ev = grappleForces(g, body, chest, look(body, g), false, 22, dt, ray); if (ev && ev.startsWith("off:")) break;
    body.vel.y -= 22 * dt; grappleRope(g, body, { x: body.pos.x, y: body.pos.y + 1.08, z: body.pos.z }, dt);
    body.pos.x += body.vel.x * dt; body.pos.y += body.vel.y * dt; body.pos.z += body.vel.z * dt; if (body.pos.y < 0) { body.pos.y = 0; body.vel.y = 0; body.grounded = true; } else body.grounded = false;
    if (i % 10 === 0) out.push(`t${(i * dt).toFixed(2)} p(${body.pos.x.toFixed(1)},${body.pos.y.toFixed(1)},${body.pos.z.toFixed(1)}) v${Math.hypot(body.vel.x, body.vel.y, body.vel.z).toFixed(1)} L${g.L.toFixed(1)}`); }
  console.log("==", name, "anchor", JSON.stringify(g.at), "end:", ev); console.log(out.join("\n")); console.log("final vel", JSON.stringify(body.vel)); }
const lookAnchor = (b, g) => norm({ x: g.at.x - b.pos.x, y: g.at.y - b.pos.y - 1.6, z: g.at.z - b.pos.z });
// 1: standing, grapple straight up the pillar face high
run("climb", { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 10, y: 14, z: 0 }, lookAnchor);
// 2: running past at 9 m/s along -z... hook the pillar corner, look ahead (swing around corner)
run("corner swing", { x: 4, y: 3, z: 8 }, { x: 0, y: 0, z: -11 }, { x: 10, y: 9, z: 1 }, () => ({ x: 0, y: 0, z: -1 }));
run("corner no-steer", { x: 4, y: 3, z: 8 }, { x: 0, y: 0, z: -11 }, { x: 10, y: 9, z: 1 }, lookAnchor);
// pendulum: high anchor on the pillar top far ahead, running toward it fast, low
run("pendulum", { x: -6, y: 0, z: 0 }, { x: 11, y: 0, z: 0 }, { x: 10.5, y: 20, z: 0 }, (b) => norm(b.vel));
// standing, anchor ahead, look 60 deg to the side
run("steer side", { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 10, y: 10, z: 0 }, () => norm({ x: .5, y: .2, z: .85 }));
