/* Afterburn: the new Titan arsenal (2026-12-02), worn by the game's own block Titans.
   Every Titan gun, Q module, E kit and the coax is a hand-built model (models/titan/*.glb, made by
   tools/blender/run_titan_arsenal.py in the afterburn-roblox repo) carrying its own clips: the parts move
   (mags, bolts, barrels, doors, prongs), the walker's body does the rest. This file hangs the models on
   makeRig's own joints, plays their clips from the walker's state and gives the gun a spring recoil.
   Off unless ?tarsenal is in the address (Hayden reviews it first); the built gun and pods stay the default.
   Models are in studs (Blender, front -Y; glTF front +Z) and hang at S metres a stud. */
import { THREE, grad } from "./engine.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

export const TARSENAL = new URLSearchParams(location.search).has("tarsenal");
const S = .45, FPS = 30;
const FILE = { prim: "TitanWpn_", q: "TitanOrd_", e: "TitanDef_" };
const KEYS = { prim: ["rail", "flak", "arcrep", "auto", "tracker", "splitter", "slag", "vulcan", "howitzer"],
  q: ["cluster", "arcwave", "tether", "salvo", "laser", "siphon", "gas", "power", "smokeb"],
  e: ["phase", "vtol", "buckler", "vortex", "pwall", "sonar", "furnace", "gunshield", "anchor"] };
// where each kit is worn (the models were built for these, which differs from the old pods for phase and sonar)
const EMOUNT = { phase: "arm", vtol: "back", buckler: "arm", vortex: "arm", pwall: "arm", sonar: "arm", furnace: "arm", gunshield: "gun", anchor: "legs" };
// the part the left hand takes in a reload
const RPART = { rail: "Cell", flak: "Mag", arcrep: "Cell", auto: "Mag", tracker: "Mag", splitter: "Cell", slag: "Tank", vulcan: "AmmoBox", howitzer: "Breech" };
/* Spring recoil (the P90 feel, at a walker's size): back (m), climb, side and twist (rad) per shot, stiffness and damping.
   Weight sets the base; each gun scales it. Side drifts a little right, as on the pilot guns. */
const WEIGHT = { light: [.16, .05, .018, .03, 260, 20], medium: [.24, .07, .022, .035, 210, 18], heavy: [.34, .09, .028, .04, 160, 15] };
const GUNK = { rail: 1.4, flak: 1.6, arcrep: .45, auto: 1, tracker: 1.3, splitter: .6, slag: 1.5, vulcan: .4, howitzer: 2.1 };
const CLS = { rail: "light", flak: "light", arcrep: "light", auto: "medium", tracker: "medium", splitter: "medium", slag: "heavy", vulcan: "heavy", howitzer: "heavy" };

const GL = new Map();
if (TARSENAL) { const L = new GLTFLoader(), names = [...KEYS.prim.map((k) => FILE.prim + k), ...KEYS.q.map((k) => FILE.q + k), ...KEYS.e.map((k) => FILE.e + k), "TitanKit_coax"];
  await Promise.all(names.map((n) => L.loadAsync(new URL("../models/titan/" + n + ".glb", import.meta.url).href).then((g) => GL.set(n, g)).catch((e) => console.warn("tarsenal: no", n, e.message)))); }

/* the game's masked toon, so the pixel pass outlines and bands the models like the blocks; the foe's paint is the palette row
   16 pixels below the player's, so a foe's copy only moves its texture down */
const MATS = new Map();
function toon(src, team) { const k = src.uuid + team; if (MATS.has(k)) return MATS.get(k);
  const sh = (t) => { if (!t || team === "you") return t; const c = t.clone(); c.offset.set(0, 16 / 256); c.needsUpdate = true; return c; };
  const m = new THREE.MeshToonMaterial({ map: sh(src.map), color: src.color, emissive: src.emissive, emissiveMap: sh(src.emissiveMap), emissiveIntensity: src.emissiveIntensity, gradientMap: grad });
  m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace("#include <dithering_fragment>", "#include <dithering_fragment>\n  gl_FragColor.a = 0.5;"); };
  m.customProgramCacheKey = () => "mfItem"; MATS.set(k, m); return m; }
function item(name, team) { const G = GL.get(name); if (!G) return null; const g = G.scene.clone(true);
  g.traverse((o) => { if (o.isMesh) { o.material = toon(o.material, team); o.castShadow = true; o.frustumCulled = false; } });
  g.scale.setScalar(S); const w = new THREE.Group(); w.add(g);
  const mixer = new THREE.AnimationMixer(g), acts = {}; for (const c of G.animations) acts[c.name] = mixer.clipAction(c);
  return { w, g, mixer, acts, cur: null, extra: (G.scene.children[0] && G.scene.children[0].userData.gcg_titan_item) || null }; }
const node = (o, suffix) => { let f = null; o.traverse((x) => { if (!f && x.name.endsWith(suffix)) f = x; }); return f; };
const clear = (j) => { for (const c of [...j.children]) c.removeFromParent(); };
const R_TORSO = new THREE.Matrix4().makeRotationY(Math.PI);
const R_ARM = new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, -1, 0));
const place = (w, m, x, y, z) => { w.quaternion.setFromRotationMatrix(m); w.position.set(x, y, z); return w; };

/* play one clip: once (restarts it), loop, or held at a time (t, 0..1 of its length) */
function play(it, name, mode = "once", t = 0) { const a = it && it.acts[name]; if (!a) return false;
  if (it.cur !== a) { if (it.cur) it.cur.stop(); a.reset(); a.play(); it.cur = a; }
  a.setLoop(mode === "loop" ? THREE.LoopRepeat : THREE.LoopOnce, Infinity); a.clampWhenFinished = mode !== "loop";
  if (mode === "at") { a.paused = true; a.time = Math.min(1, Math.max(0, t)) * a.getClip().duration; } else a.paused = false;
  if (mode === "restart") { a.reset(); a.setLoop(THREE.LoopOnce, 1); a.play(); }
  return true; }
const done = (it) => !it.cur || (!it.cur.isRunning() && it.cur.loop === THREE.LoopOnce);

/* Hang the arsenal on a walker makeRig has just built. Returns false (and changes nothing) if a model is missing. */
export function fitArsenal(rig, o) {
  const lo = o.lo || {}, team = o.team, D = o.dims, prim = item(FILE.prim + lo.prim, team); if (!prim) return false;
  const g = rig.gun; for (const c of g.children) if (c !== rig.muzzle && c !== rig.flash) c.visible = false;
  prim.w.rotation.y = Math.PI; prim.w.position.copy(rig.hold.grip); g.add(prim.w); prim.w.updateMatrixWorld(true);
  const inGun = (n) => g.worldToLocal(n.getWorldPosition(new THREE.Vector3()));
  const fg = node(prim.w, "_Foregrip"), mz = node(prim.w, "_Muzzle"), sm = node(prim.w, "_ShieldMount");
  if (fg) rig.hold.fore = inGun(fg); if (mz) rig.muzzle.position.copy(inGun(mz));
  rig.hold.mag = null; rig.hold.rpart = node(prim.w, "_" + RPART[lo.prim]) || null;
  const A = { prim, q: null, e: null, kit: null, key: lo.prim, ekey: lo.e, rec: [0, 0, 0, 0], vel: [0, 0, 0, 0], last: 0, rk: 0, ecd: 0, eT: -1, side: 1, spun: 0 };
  const W = WEIGHT[CLS[lo.prim]] || WEIGHT.medium, k = GUNK[lo.prim] || 1; A.W = [W[0] * k, W[1] * k, W[2] * k, W[3] * k, W[4], W[5]];
  const M = rig.mods;
  if (M.q && lo.q) { const it = item(FILE.q + lo.q, team); if (it) { clear(M.q); M.q.add(place(it.w, R_TORSO, 0, -.05, 0)); A.q = it; } }
  if (M.kit && lo.kit === "coax") { const it = item("TitanKit_coax", team); if (it) { clear(M.kit); M.kit.add(place(it.w, R_TORSO, 0, -.15, 0)); A.kit = it; } }
  const em = EMOUNT[lo.e];
  if (em && lo.e) { const its = [];
    // the old pod: for arm and gun kits the joint is on the forearm or gun; phase and sonar used to sit on the back
    if (M.e) { const holder = M.e.parent; clear(M.e); if (em === "arm" && holder !== rig.armL.fore) { M.e.removeFromParent(); M.e = null; } }
    if (em === "arm") { const it = item(FILE.e + lo.e, team); if (it) { const j = M.e || new THREE.Object3D(); if (!M.e) { rig.armL.fore.add(j); M.e = j; } j.add(place(it.w, R_ARM, -.36, -D.A2 * .55, 0)); its.push(it); } }
    else if (em === "back" && M.e) { const it = item(FILE.e + lo.e, team); if (it) { M.e.add(place(it.w, R_TORSO, 0, 0, -.1)); its.push(it); } }
    else if (em === "gun" && sm) { const it = item(FILE.e + lo.e, team); if (it) { it.g.scale.setScalar(1); sm.add(it.w); its.push(it); } }
    else if (em === "legs" && M.e) { const sig = (j) => j.children.filter((c) => c.isMesh).map((c) => c.geometry.attributes.position.count).join(",");
      for (const leg of rig.legs || []) { const j = leg.shin.children.find((c) => !c.isMesh && c.children.length) || null; if (j) clear(j); }
      for (const leg of rig.legs || []) { const it = item(FILE.e + lo.e, team); if (!it) continue; const sd = leg.sd; const j = new THREE.Object3D(); leg.shin.add(j);
        j.add(place(it.w, R_TORSO, sd * .3, -D.L2 * .42, 0)); if (sd > 0) it.w.scale.x = -1; its.push(it); } }
    A.e = its; }
  for (const it of [prim, A.q, A.kit, ...(A.e || [])]) if (it) play(it, "Idle", "loop");
  play(prim, "Equip");
  rig.arsenal = A; return true; }

/* one frame: the gun's spring, then the clips from the walker's state.
   s.recoil jumps to 1 on each shot; s.reload runs 0..1 (or -1); s.rk and s.ecd are the Q and E cooldowns (a jump up = used). */
export function stepArsenal(rig, dt, s, re) { const A = rig.arsenal; if (!A) return; const W = A.W, rec = s.recoil || 0;
  const shot = rec > A.last + .3; A.last = rec;
  if (shot) { A.side = Math.random() < .62 ? 1 : -1; const imp = [W[0], W[1], W[2] * A.side, W[3] * (Math.random() * 2 - 1)];
    for (let i = 0; i < 4; i++) A.vel[i] += imp[i] * W[4] * .09; }
  const h = Math.min(dt, 1 / 30); for (let n = 0; n < 2; n++) for (let i = 0; i < 4; i++) { const a = -W[4] * A.rec[i] - W[5] * A.vel[i]; A.vel[i] += a * h / 2; A.rec[i] += A.vel[i] * h / 2; }
  const P = A.prim;
  if (re >= 0) play(P, "Reload", "at", re);
  else if (shot) { if (A.key === "vulcan" && A.spun <= 0) play(P, "SpinUp", "once"); play(P, "Fire", "restart"); A.spun = .6; }
  else if (done(P) || (P.cur && P.cur.getClip().name === "Reload")) { if (A.key === "vulcan" && A.spun > 0 && A.spun - dt <= 0) play(P, "SpinDown"); else if (!(A.key === "vulcan" && P.cur && P.cur.getClip().name === "SpinDown" && P.cur.isRunning())) play(P, "Idle", "loop"); }
  A.spun -= dt;
  if (A.q) { const rk = s.rk || 0; if (rk > A.rk + 1) play(A.q, "Fire", "restart"); else if (done(A.q)) play(A.q, "Idle", "loop"); A.rk = rk; }
  if (A.e && A.e.length) { const ecd = s.ecd || 0, used = ecd > A.ecd + 1; A.ecd = ecd; if (used) A.eT = 0; else if (A.eT >= 0) A.eT += dt;
    const nm = (it) => it.cur && it.cur.getClip().name;
    for (const it of A.e) {
      if (used) play(it, it.acts.Throw ? "Throw" : "Use", "restart");                       // deploy (the wall's pylon is thrown)
      else if (A.eT >= 0 && A.eT < 4.5) { if (done(it) && nm(it) !== "Idle" && it.acts.Active) play(it, "Active", "loop"); }   // held out while it works
      else if (A.eT >= 4.5 && nm(it) !== "Stow" && nm(it) !== "Idle" && nm(it) !== "Throw") play(it, "Stow");
      else if (done(it) && nm(it) !== "Idle") play(it, "Idle", "loop"); }
    if (A.eT > 6) A.eT = -1; }
  if (A.kit && done(A.kit)) play(A.kit, "Idle", "loop");
  for (const it of [P, A.q, A.kit, ...(A.e || [])]) if (it) it.mixer.update(re >= 0 && it === P ? 0 : dt); }

/* the spring on the gun, after the game has posed it: back along the barrel, muzzle climb about the grip, side, twist */
export function recoilGun(rig, gun) { const A = rig.arsenal, r = A.rec;
  gun.rotateX(r[1]); gun.rotateY(-r[2]); gun.rotateZ(r[3]); gun.translateZ(r[0]); }
