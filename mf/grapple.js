/* Prototype 114 (ships as build 117): the swinging tether grapple.
   Model (after Titanfall 2 and Apex Legends): the hook flies, bites, and from then on the line is a rope that
   can only get shorter. It reels in at a steady rate and pulls you toward the anchor, and because the rope can't
   stretch, whatever speed you carry sideways turns into a swing around the anchor. Looking to the side of the
   anchor adds a small push that way. It lets go on its own when you swing past the anchor, rise over it, lose
   sight of it, get close, or run out of time.

   Kept engine-free on purpose so it ports to Luau for the Roblox rebuild: plain {x,y,z} fields only, no THREE
   calls, and the world is reached through one callback, ray(o, d, max) -> distance to the first hit (max if none). */

export const GRAPPLE = {
  range: 28,          // metres the hook can reach
  hookSpeed: 120,     // m/s the hook flies before it bites
  maxTime: 3,         // seconds on the line before it lets go
  reel: 9,            // m/s the rope shortens
  minLen: 1.5,        // lets go this close to the anchor
  pop: 6.5,           // m/s up as it lets go there, so a hook just under a roof edge lifts you to the climb
  pull: 30,           // m/s² toward the anchor
  steer: 16,          // m/s² toward where you look, sideways to the rope
  lift: .35,          // share of gravity the line holds up
  maxSpeed: 18,       // the pilot's air cap
  taut: 5,            // 1/s: how hard a slack-past rope is pulled back to length
  jumpWindow: .3,     // a jump this soon after the bite is a boost, not a release
  boostUp: 4, boostAlong: 3,
  releaseUp: 2.5,     // a later jump lets go with this much extra lift (slingshot)
  swingLimit: 100,    // degrees the rope may sweep from where it bit before it lets go
  overTop: .6,        // metres above the anchor that count as over it
  losGrace: .15,      // seconds the anchor may be out of sight
  cdMin: 6, cdMax: 14 // cooldown grows with time on the line
};

const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const len = (a) => Math.hypot(a.x, a.y, a.z);

/** Fire from the eye `o` along unit `d`. Returns a grapple state, or null when nothing is in range. */
export function grappleFire(o, d, ray, C = GRAPPLE) {
  const t = ray(o, d, C.range); if (t >= C.range) return null;
  const at = { x: o.x + d.x * (t - .2), y: o.y + d.y * (t - .2), z: o.z + d.z * (t - .2) };
  return { at, o: { x: o.x, y: o.y, z: o.z }, dir: { x: d.x, y: d.y, z: d.z }, dist: t - .2, head: 0, bit: false, t: 0, tb: 0, L: 0, u0: null, los: 0 };
}

/** Where the hook is now (for drawing the line). */
export function grappleHead(g) { if (g.bit) return g.at; const k = g.head; return { x: g.o.x + g.dir.x * k, y: g.o.y + g.dir.y * k, z: g.o.z + g.dir.z * k }; }

/** Forces, run once per step before gravity. `chest` is the body's rope point, `look` the unit view direction.
    Returns "bite", "boost", a release reason string prefixed "off:", or null. */
export function grappleForces(g, body, chest, look, jump, gravity, dt, ray, C = GRAPPLE) {
  g.t += dt;
  if (!g.bit) { g.head = Math.min(g.dist, g.head + C.hookSpeed * dt); if (g.head < g.dist) return g.t > 1 ? "off:miss" : null; g.bit = true; g.tb = 0; }
  const r = { x: g.at.x - chest.x, y: g.at.y - chest.y, z: g.at.z - chest.z }, d = len(r);
  if (!g.u0) { g.L = d; g.u0 = { x: r.x / d, y: r.y / d, z: r.z / d }; return "bite"; }
  g.tb += dt; const u = { x: r.x / d, y: r.y / d, z: r.z / d }, v = body.vel;
  if (jump) {
    if (g.tb < C.jumpWindow) { v.x += u.x * C.boostAlong; v.z += u.z * C.boostAlong; v.y += C.boostUp + u.y * C.boostAlong; g.tb = C.jumpWindow; return "boost"; }
    v.y = Math.max(v.y, 3) + C.releaseUp; return "off:jump";
  }
  if (d < C.minLen) { v.y = Math.max(v.y, C.pop); return "off:near"; }
  if (g.tb > C.maxTime) return "off:time";
  if (Math.acos(Math.max(-1, Math.min(1, dot(u, g.u0)))) * 180 / Math.PI > C.swingLimit) return "off:swing";
  if (g.tb > .2 && chest.y > g.at.y + C.overTop) return "off:over";
  const seen = ray(chest, u, d - .5) >= d - .5; g.los = seen ? 0 : g.los + dt; if (g.los > C.losGrace) return "off:sight";
  if (body.grounded && r.y > .5) { body.grounded = false; body.pos.y += .06; v.y = Math.max(v.y, 3.5); }
  const s = dot(look, u), tx = look.x - u.x * s, ty = look.y - u.y * s, tz = look.z - u.z * s;   // the look, sideways to the rope
  v.x += (u.x * C.pull + tx * C.steer) * dt; v.y += (u.y * C.pull + ty * C.steer + gravity * C.lift) * dt; v.z += (u.z * C.pull + tz * C.steer) * dt;
  g.L = Math.max(C.minLen, Math.min(g.L, d) - C.reel * dt);
  return null;
}

/** The rope, run after gravity and just before the body moves: it can't stretch, so speed away from the anchor
    past the rope's length is taken out and the rest (the swing) is kept. */
export function grappleRope(g, body, chest, dt, C = GRAPPLE) {
  if (!g.bit || !g.u0) return; const v = body.vel;
  const px = chest.x + v.x * dt - g.at.x, py = chest.y + v.y * dt - g.at.y, pz = chest.z + v.z * dt - g.at.z, pd = Math.hypot(px, py, pz);
  if (pd > g.L && pd > 1e-4) { const nx = px / pd, ny = py / pd, nz = pz / pd, out = v.x * nx + v.y * ny + v.z * nz;
    const fix = out + Math.min(8, (pd - g.L) * C.taut); if (fix > 0) { v.x -= nx * fix; v.y -= ny * fix; v.z -= nz * fix; } }
  const sp = len(v); if (sp > C.maxSpeed) { const k = C.maxSpeed / sp; v.x *= k; v.y *= k; v.z *= k; }
}

export const grappleCooldown = (g, C = GRAPPLE) => C.cdMin + (C.cdMax - C.cdMin) * Math.min(1, Math.max(0, (g.tb || 0) / C.maxTime));
