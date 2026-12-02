/* Afterburn: the studio's exported assets, worn in the browser build.
   - Viewmodels: every <Gun>_Viewmodel.glb in ARSENAL below takes the place of one game weapon's built hands, each: the rifle, arms and hands with their 13
     clips, played from the game's own state (fire, aim, reload, swap, sprint). It takes the Assault Rifle's place in
     first person; grenades, the knife and kits still use the built hands. Its CamShake joint and a camera spring kick
     the view on shots at the Firing Range's 50% values; its MuzzleFlash cards, Muzzle and EjectPort drive the flash and
     the casings; its ember parts glow past white so the pixel pass blooms them, and its metal takes reflections.
   - The pilot (Pilot_EmberJumper.glb, an R15 skinned rig): worn over the pilot figure with mf/puppet.js, so every pose
     the figure knows (run, sprint, crouch, slide, jump, double jump, wall run) carries over. Press H for a
     third-person view of your own pilot.
   Nothing is copied into the repository. Click "Link Animation/Exports folder" (Chrome or Edge) and pick the Exports
   folder on this computer: the game reads the canonical exports from it on every visit and swaps in a newer save
   within a few seconds, so each re-export shows up as it does in the labs. A host page can hand them over instead
   through window.AB_ASSETS ({ get(name), watch(name, cb) }), and a .glb dropped on the page loads too (one with a camera
   is a viewmodel, one without is the pilot).
   The integration follows the Firing Range artifact's (clip roles, CamShake, flash, sheen, ember glow). */
import { THREE, clamp, lerp, gunScene, gunCam, grad, renderer } from "./engine.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { VM } from "./hands.js";
import { setPilotModel } from "./figure.js";

// each weapon's camera spring per shot (degrees a second): the Ember AR at the Range's 50% values, the sidearm lighter (Range v10)
/* Which game weapon each export replaces (the export's prefix -> the game's gun kind), and its fallback feel. The arsenal
   redesign's stats come from the vault's Pilot Arsenal, the same as the game's own, so the game keeps its numbers (mag,
   fire rate, auto); a file's glTF extra gcg_weapon sets only how it feels here (kick, spring, sway, bob, fov, adsFov),
   and a gcg_weapon.gameKind can point it at another game weapon. */
// the anti-Titan exports name the game's ATW keys; the game asks for these gun kinds
const AT_KIND = { rail: "charge", seeker: "seeker", arc: "arccannon", mag: "maglauncher" };
const ARSENAL = [
  { pre: "EmberAR", k: "carbine", label: "Ember AR" }, { pre: "Sidearm", k: "pistol", label: "Sidearm" },
  { pre: "Wasp", k: "smg", label: "Wasp" }, { pre: "Scatter", k: "shotgun", label: "Scatter" }, { pre: "Warden", k: "longrifle", label: "Warden" },
  { pre: "Longbolt", k: "sniper", label: "Longbolt" }, { pre: "Anvil", k: "lmg", label: "Anvil" }, { pre: "Drumfire", k: "grenadier", label: "Drumfire" },
  { pre: "Flicker", k: "mpistol", label: "Flicker" }, { pre: "Brand", k: "revolver", label: "Brand" },
  // anti-Titan weapons, keyed by the game's gun kind for each (rail, seeker, arc, mag)
  { pre: "Railspike", k: "charge", label: "Railspike" }, { pre: "Skyhook", k: "seeker", label: "Skyhook" }, { pre: "Arcwell", k: "arccannon", label: "Arcwell" }, { pre: "Twinmag", k: "maglauncher", label: "Twinmag" }];
/* gear (ordnance, tactical kits, knife): left-hand overlays that play over the held gun, keyed "ord:<ORD key>", "kit:<KITS key>" or "knife" */
const GEAR = [{ pre: "Frag", k: "ord:frag" }, { pre: "ThermiteStar", k: "ord:therm", label: "Thermite Star" }, { pre: "ArcGrenade", k: "ord:arc", label: "Arc Grenade" }, { pre: "Satchel", k: "ord:satchel" },
  { pre: "HoloDecoy", k: "kit:decoy", label: "Holo-Decoy" }, { pre: "Stim", k: "kit:stim" }, { pre: "Sonar", k: "kit:sonar" }, { pre: "FieldShield", k: "kit:shield", label: "Field Shield" },
  { pre: "PhaseShift", k: "kit:phase", label: "Phase Shift" }, { pre: "Grapple", k: "kit:grapple" }, { pre: "Knife", k: "knife" }];
const KICK = { carbine: { up: 55, side: 17, roll: 15 }, pistol: { up: 45, side: 12, roll: 10 } }, LABEL = Object.fromEntries([...ARSENAL.map((a) => [a.k, a.label]), ...GEAR.map((g) => [g.k, g.label || g.pre])]);
const BASE = { kickUp: 55, kickSide: 17, kickRoll: 15, springK: 220, springD: 22, swayMaxDeg: 4, bobScale: 1, fov: 70, adsFov: 55 };
function feelOf(gk, gltf) { const ex = (gltf.scene && gltf.scene.userData && gltf.scene.userData.gcg_weapon) || (gltf.asset && gltf.asset.extras && gltf.asset.extras.gcg_weapon) || null; let fromNode = null; if (!ex && gltf.scene) gltf.scene.traverse((o) => { if (!fromNode && o.userData && o.userData.gcg_weapon) fromNode = o.userData.gcg_weapon; });
  const g = ex || fromNode || {}, k = KICK[gk] || {}, num = (v, d) => (typeof v === "number" && isFinite(v) ? v : d);
  return { up: num(g.kickUp, k.up ?? BASE.kickUp), side: num(g.kickSide, k.side ?? BASE.kickSide), roll: num(g.kickRoll, k.roll ?? BASE.kickRoll), K: num(g.springK, BASE.springK), D: num(g.springD, BASE.springD),
    sway: num(g.swayMaxDeg, BASE.swayMaxDeg), bob: num(g.bobScale, BASE.bobScale), fov: num(g.fov, BASE.fov), adsFov: num(g.adsFov, BASE.adsFov), raw: ex || fromNode, mag: num(g.mag, 0), loop: Array.isArray(g.reloadLoop) && g.reloadLoop.length === 2 && +g.reloadLoop[1] > +g.reloadLoop[0] ? [Math.max(0, +g.reloadLoop[0] - 1) / FPS, Math.max(0, +g.reloadLoop[1] - 1) / FPS] : null, fullTarget: +g.reloadFullTarget > 0 ? +g.reloadFullTarget : null, emptyRounds: Math.max(1, Math.round(num(g.reloadEmptyRounds, 3))), handoff: +g.reloadEmptyHandoff > 0 ? Math.max(0, +g.reloadEmptyHandoff - 1) / FPS : null, gameKind: typeof g.gameKind === "string" ? g.gameKind : null,
    ...feelLayer(g, AT_KIND[g.gameKind] || g.gameKind || gk, num) }; }
function feelLayer(g, kind, num) { const weight = WEIGHT[g.weight] ? g.weight : KIND_WEIGHT[kind] || "medium", W = WEIGHT[weight], R = RECOIL[kind] || DEF_RECOIL;
  return { weight, rec: [num(g.recoilBack, R[0]), num(g.recoilClimb, R[1]), num(g.recoilSide, R[2]), num(g.recoilTwist, R[3])], recW: num(g.recoilStiffness, W.w), recZ: clamp(num(g.recoilDamping, W.z), .1, 1),
    fireLayer: g.fireLayer === "mech" || g.fireLayer === "full" ? g.fireLayer : null }; }
const FPS = 30, BLEND = .08, GUN_FOV = 62;
// the Firing Range's camera spring at half the Roblox spec (Hayden, 2026-12-01): degrees a second per shot, stiffness, damping
const FEEL = { kickUp: 55, kickSide: 17, kickRoll: 15, springK: 220, springD: 22, swayMaxDeg: 4, swayGain: 2, swaySmooth: 12, bobScale: 1,
  tuck: .6 };   // Firing Range v9 tuck: a roll of .35·k rad about the view axis and a pull back of .12·k studs, so the barrel stays on the crosshair
const rnd = (a, b) => a + Math.random() * (b - a);
/* ---------- the feel layer (P90; studio vault: FPS Animation Refinement Plan, phase 1) ----------
   Shipped shooters keep the mechanics in keyed clips and put recoil, sway and movement on springs in code. Here:
   - a gun whose Fire clip doesn't move the hands on the gun (no pump, no bolt) plays only the clip's mechanical parts
     (bolt, cover, trigger finger, casing) over the held pose, sped up to fit the fire rate, and its kick comes from
     springs on the whole viewmodel that stack in full auto and recover when you let go;
   - look sway is a spring (the gun trails your turn, then overshoots a little), with a strafe lean, a lift and drop
     on jumps and falls, and a landing that bounces;
   - camera roll on shots only for heavy guns.
   J switches back to the P89 feel to compare. Every number can be set per gun in gcg_weapon (weight, recoilBack,
   recoilClimb, recoilSide, recoilTwist, recoilStiffness, recoilDamping, fireLayer "mech" | "full"). */
const WEIGHT = { light: { w: 30, z: .5, sw: 20 }, medium: { w: 24, z: .5, sw: 16 }, heavy: { w: 17, z: .6, sw: 11 } };   // spring stiffness (rad/s), damping ratio, sway stiffness
const KIND_WEIGHT = { smg: "light", pistol: "light", mpistol: "light", carbine: "medium", longrifle: "medium", revolver: "medium", shotgun: "medium",
  lmg: "heavy", sniper: "heavy", grenadier: "heavy", charge: "heavy", seeker: "heavy", arccannon: "heavy", maglauncher: "heavy" };
// per shot at the hip: push back (scene units), muzzle climb, side, twist (degrees). Only for guns on the mechanics layer; the rest keep their baked kick
const RECOIL = { carbine: [.05, 1.8, .7, 1.2], smg: [.035, 1.3, .9, 1], lmg: [.055, 1.5, .8, .8], pistol: [.04, 4, .6, 2], mpistol: [.03, 1.8, 1.1, 1.2], longrifle: [.06, 3, .6, 1.5], revolver: [.05, 5, .6, 2],
  grenadier: [.09, 6, 1, 2.5], charge: [.1, 5, .8, 2], seeker: [.08, 4, .6, 1.5], arccannon: [.06, 3, .6, 1.5], maglauncher: [.08, 5, .8, 2] };
const DEF_RECOIL = [.05, 2, .7, 1.2];
const CAM_ROLL = { light: .3, medium: .3, heavy: 1 };   // share of the camera's shot roll kept (rotation makes people sick; heavy guns earn it)
const LAYER = { on: true, swayLag: .033, adsRot: .45, adsBack: .6, sideBias: .25, lean: .02, leanRoll: .035, lift: .004 };
// peak = v0 / w * g(z) for a damped spring kicked from rest, so a per-shot peak becomes a velocity impulse
const peakGain = (z) => (z >= 1 ? Math.exp(-1) : Math.exp(-z / Math.sqrt(1 - z * z) * Math.atan(Math.sqrt(1 - z * z) / z)));
const kickV = (peak, w, z) => peak * w / peakGain(z);
function sprStep(o, x, v, target, w, z, dt) { const n = Math.max(1, Math.ceil(dt * 240)), h = dt / n; for (let i = 0; i < n; i++) { o[v] += (w * w * (target - o[x]) - 2 * z * w * o[v]) * h; o[x] += o[v] * h; } }
if (typeof window !== "undefined") window.AB_FEEL = { LAYER, WEIGHT, RECOIL, CAM_ROLL };   // tune live from the console
const ROLES = { equip: ["equip", "draw", "deploy"], idle: ["idle"], inspect: ["inspect"], fire: ["fire", "shoot"], reload: ["reload"], reloadEmpty: ["reloadempty", "reload_empty"],
  adsIn: ["ads_in", "aimin", "aim_in"], adsIdle: ["ads_idle", "aimidle", "aim_idle"], adsFire: ["ads_fire", "aimfire", "aim_fire"], adsOut: ["ads_out", "aimout", "aim_out"], sprint: ["sprint", "run"], holster: ["holster", "stow"], showcase: ["showcase"],
  charge: ["charge"], adsCharge: ["ads_charge", "aim_charge"], lockStart: ["lockstart", "lock_start"], lock: ["lock"], lockEnd: ["lockend", "lock_end"] };

/* ---------- status line (bottom left), so you can see which export is in ---------- */
const tag = document.createElement("div");
tag.style.cssText = "position:fixed;left:10px;bottom:8px;z-index:50;font:11px ui-monospace,Menlo,monospace;color:#e8e2d0;text-shadow:0 1px 2px #000;pointer-events:none;opacity:.85;white-space:pre";
document.body.appendChild(tag);
const status = { pilot: "", note: "" };
const when = (iso) => { try { return iso ? new Date(iso).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : ""; } catch (e) { return ""; } };
const loadedGuns = new Set();   // one short line for the guns in hand, so the list stays out of the HUD's way
function showStatus() { const msgs = Object.keys(status).filter((k) => k !== "pilot" && k !== "note" && status[k] && !loadedGuns.has(k)).map((k) => status[k]);
  tag.textContent = [loadedGuns.size ? "Exports in: " + [...loadedGuns].map((k) => LABEL[k] || k).join(" · ") : "", ...msgs, status.pilot, status.note].filter(Boolean).join("\n"); }
let noteT = 0; function note(s) { status.note = s; showStatus(); clearTimeout(noteT); noteT = setTimeout(() => { status.note = ""; showStatus(); }, 6000); }
showStatus();

/* ---------- the viewmodel ---------- */
let envTex = null; try { const pm = new THREE.PMREMGenerator(renderer); envTex = pm.fromScene(new RoomEnvironment(), .04).texture; } catch (e) {}
const vmRoot = new THREE.Group(); vmRoot.matrixAutoUpdate = false; vmRoot.visible = false; gunScene.add(vmRoot);
const vmLight = new THREE.PointLight("#ffb050", 0, 8, 1.5); gunScene.add(vmLight);
const VMS = {};   // game gun kind -> loaded viewmodel
let M = null;   // the one in hand: { gltf, model, mixer, info, roles, camShake, flashNode, muzzle, eject, embers, fileCamInv, acts }
// marks a material as "what the pilot holds" for the pixel pass (alpha .6), like gunMat in engine.js
const held = (m, key) => { const was = m.onBeforeCompile; m.onBeforeCompile = (sh, r) => { if (was) was.call(m, sh, r); sh.fragmentShader = sh.fragmentShader.replace("#include <dithering_fragment>", "#include <dithering_fragment>\n  gl_FragColor.a = 0.6;"); }; m.customProgramCacheKey = () => "emHeld" + key; m.transparent = false; return m; };
const LOOK = { sheen: true };
function prep(model) {
  const embers = []; model.traverse((o) => { if (o.userData && o.userData.gcg_hidden) o.visible = false; if (/^CamShake_Mesh/i.test(o.name)) o.visible = false; if (o.isMesh) o.frustumCulled = false; });
  const flashNode = model.getObjectByName("MuzzleFlash") || null; if (flashNode) flashNode.visible = false;
  const inFlash = (o) => { for (let p = o; p; p = p.parent) if (p === flashNode) return true; return false; };
  model.traverse((o) => { if (!o.isMesh || !o.material) return; const src = Array.isArray(o.material) ? o.material[0] : o.material;
    if (flashNode && inFlash(o)) { const m = held(src.clone(), "F"); if (m.emissive && !(m.emissiveIntensity > 1)) m.emissiveIntensity = 8; o.material = m; o.renderOrder = 10; return; }
    const name = (src.name || "") + " " + (o.name || ""), em = src.emissive ? src.emissive.r + src.emissive.g + src.emissive.b : 0, last = (s) => String(s || "").split("_").pop();
    const isEmber = em > .3 || /^(ember|glow|neon)$/i.test(last(src.name)) || /^(ember|glow|neon)$/i.test(last(o.name.replace(/_Mesh$/, "")));
    const sheen = held(src.clone(), "S"); if (sheen.isMeshStandardMaterial) { sheen.envMap = envTex; sheen.envMapIntensity = .3; const metal = /steel|metal|barrel|bolt|rail|muzzle|trigger|recess/i.test(name) || src.metalness > .3;
      if (metal) { sheen.metalness = Math.max(.75, src.metalness); sheen.roughness = Math.min(.32, src.roughness); } else sheen.roughness = Math.max(.45, Math.min(.8, src.roughness)); }
    const toon = held(new THREE.MeshToonMaterial({ color: src.color ? src.color.clone() : new THREE.Color(.8, .8, .8), map: src.map || null, emissive: src.emissive ? src.emissive.clone() : new THREE.Color(0), emissiveMap: src.emissiveMap || null, gradientMap: grad }), "T");
    const baseI = (src.emissiveIntensity || 1) > 1 ? src.emissiveIntensity : 4;   // KHR_materials_emissive_strength when the file sets one, else 4 so it glows past white
    for (const m of [sheen, toon]) if (isEmber && m.emissive) { if (em < .05) m.emissive.set(0xff7a2a); m.emissiveIntensity = baseI; }
    o.userData.mats = { sheen, toon }; o.userData.baseI = baseI; o.material = LOOK.sheen ? sheen : toon; if (isEmber) embers.push(o); });
  return { embers, flashNode };
}
function clipInfo(a) { let tmin = Infinity; for (const t of a.tracks) if (t.times.length) tmin = Math.min(tmin, t.times[0]); if (!isFinite(tmin)) tmin = 0; const start = Math.round(tmin * FPS), end = Math.max(start + 1, Math.round(a.duration * FPS)); return { start, end, len: (end - start) / FPS }; }
function mapRoles(anims) { const ns = anims.map((a) => a.name || ""); let p = ns[0] || ""; for (const n of ns) while (!n.startsWith(p)) p = p.slice(0, -1); const c = p.lastIndexOf("_"), pre = ns.length > 1 && c >= 0 ? p.slice(0, c + 1) : "";
  const short = ns.map((n) => (pre && n.startsWith(pre) ? n.slice(pre.length) : n).toLowerCase()), roles = {};
  for (const [role, want] of Object.entries(ROLES)) { let i = short.findIndex((s) => want.includes(s)); if (i < 0) i = short.findIndex((s) => want.some((w) => s.endsWith(w)) && !(/^(fire|idle|charge)$/.test(role) && s.includes("ads")) && !(role === "reload" && s.includes("empty"))); if (i >= 0) roles[role] = i; }
  return roles; }

async function parse(buf) { return await new Promise((res, rej) => new GLTFLoader().parse(buf, "", res, rej)); }
async function loadWeapon(buf, meta = {}, gk0 = "carbine") {
  const gltf = await parse(buf), feel = feelOf(gk0, gltf), gk = AT_KIND[feel.gameKind] || feel.gameKind || gk0, fc = gltf.cameras && gltf.cameras[0]; if (!fc) throw new Error("no camera in the file, so it isn't a first-person viewmodel");
  const model = gltf.scene; model.updateMatrixWorld(true); fc.updateMatrixWorld(true);
  const old = VMS[gk]; if (old) { vmRoot.remove(old.model); old.mixer.stopAllAction(); }
  vmRoot.add(model); const { embers, flashNode } = prep(model);
  const nodes = new Map(); for (const a of gltf.animations) for (const t of a.tracks) { const n = t.name.slice(0, t.name.lastIndexOf(".")); if (!nodes.has(n)) { const o = model.getObjectByName(n); if (o) nodes.set(n, { o, q: o.quaternion.clone() }); } }
  const W = { gk, feel, gltf, model, mixer: new THREE.AnimationMixer(model), info: gltf.animations.map(clipInfo), roles: mapRoles(gltf.animations), camShake: nodes.get("CamShake") || null, flashNode, embers,
    left: armMeshes(model, "Left"), muzzle: model.getObjectByName("Muzzle"), eject: model.getObjectByName("EjectPort"), fileCamInv: fc.matrixWorld.clone().invert(), acts: new Map(), meta };
  W.mech = buildMech(W);
  model.visible = false; VMS[gk] = W; if (M === old) { M = null; A.cur = A.prev = null; S.shown = false; }
  menuSource(gk, gltf, fc, W.roles.idle != null ? gltf.animations[W.roles.idle] : null);
  loadedGuns.add(gk); status[gk] = ""; note((LABEL[gk] || gk) + " on the " + gk + ": " + (meta.title || "local file") + (meta.modifiedTime ? ", saved " + when(meta.modifiedTime) : "") + ", " + gltf.animations.length + " clips" + (feel.raw ? ", feel from gcg_weapon" : "") + (W.mech.ok ? ", spring recoil" : ""));
}
/* The mechanics layer: the Fire and ADS_Fire clips without the arms, hands (bar the trigger finger), weapon socket,
   root or CamShake, on a second mixer that writes over the held pose. A gun whose hands work the action during the
   Fire clip (a pump, a bolt: the hands move on the gun by more than a tenth of the hand span) keeps its whole clip. */
const MECH_SKIP = /^(Root|VM|VM_Cam|Weapon|CamShake|(Left|Right)(UpperArm|LowerArm|Hand|Thumb\d|Index\d|Middle\d|Ring\d|Pinky\d))$/, TRIGGER_FINGER = /^RightIndex\d$/;
function buildMech(W) {
  const out = { mixer: new THREE.AnimationMixer(W.model), clips: {}, ok: false, pivot: new THREE.Vector3(0, -.2, -.6) };
  for (const role of ["fire", "adsFire"]) { const i = W.roles[role]; if (i == null) continue; const c = W.gltf.animations[i];
    const tracks = c.tracks.filter((t) => { const n = t.name.slice(0, t.name.lastIndexOf(".")); return !MECH_SKIP.test(n) || TRIGGER_FINGER.test(n); });
    if (tracks.length) out.clips[role] = { action: out.mixer.clipAction(new THREE.AnimationClip(c.name + "_mech", c.duration, tracks)), info: W.info[i] }; }
  let works = true; try { works = sampleFire(W, out); } catch (e) { console.warn("[ember] fire sample", e); }
  out.ok = W.feel.fireLayer === "mech" ? !!out.clips.fire : W.feel.fireLayer === "full" ? false : !!out.clips.fire && !works;
  return out; }
// samples the Fire clip off to the side (the pose is put back after), and finds the grip the recoil pivots on
function sampleFire(W, out) {
  const m = W.model, par = m.parent, save = []; if (par) par.remove(m); m.traverse((o) => save.push([o, o.position.clone(), o.quaternion.clone(), o.scale.clone()]));
  const wN = m.getObjectByName("Weapon"), L = m.getObjectByName("LeftHand"), R = m.getObjectByName("RightHand"), mx = new THREE.AnimationMixer(m);
  const at = (i, t) => { mx.stopAllAction(); const a = mx.clipAction(W.gltf.animations[i]); a.play(); a.time = W.info[i].start / FPS + t; mx.update(0); m.updateMatrixWorld(true); };
  let works = true;
  try {
    if (!wN || !L || !R) return true;
    const ii = W.roles.idle != null ? W.roles.idle : W.roles.fire; if (ii != null) { at(ii, 0); out.pivot = R.getWorldPosition(new THREE.Vector3()).applyMatrix4(W.fileCamInv); }
    const fi = W.roles.fire; if (fi == null) return true; const inf = W.info[fi], inv = new THREE.Matrix4(); let l0 = null, r0 = null, span = 1e-3, dev = 0;
    for (let k = 0; k <= 16; k++) { at(fi, inf.len * k / 16); inv.copy(wN.matrixWorld).invert();
      const pl = L.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv), pr = R.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv);
      if (!k) { l0 = pl; r0 = pr; span = Math.max(span, pl.distanceTo(pr)); } else dev = Math.max(dev, pl.distanceTo(l0), pr.distanceTo(r0)); }
    works = dev > .1 * span; out.handDev = +(dev / span).toFixed(3);
  } finally { mx.stopAllAction(); mx.uncacheRoot(m); for (const [o, p, q, s] of save) { o.position.copy(p); o.quaternion.copy(q); o.scale.copy(s); } if (par) par.add(m); m.updateMatrixWorld(true); }
  return works; }

/* ---------- gear overlays ---------- */
const GEARS_KEY = /^(ord:|kit:|knife$)/, GEARS = {};
function armMeshes(model, side) { const out = []; model.traverse((o) => { if (new RegExp("^" + side + "[A-Za-z0-9]*_Mesh$").test(o.name)) out.push(o); }); return out; }
async function loadGear(buf, meta, k) {
  const gltf = await parse(buf), fc = gltf.cameras && gltf.cameras[0]; if (!fc) throw new Error("no camera in the file, so it isn't a first-person viewmodel");
  const model = gltf.scene; model.updateMatrixWorld(true); fc.updateMatrixWorld(true);
  const old = GEARS[k]; if (old) { vmRoot.remove(old.model); old.mixer.stopAllAction(); if (G.W === old) G.W = null; }
  vmRoot.add(model); prep(model); model.matrixAutoUpdate = false; model.visible = false;
  // a left-hand overlay keeps only its left arm and the item; the knife is a right-hand move and keeps everything
  if (k !== "knife") for (const o of armMeshes(model, "Right")) o.visible = false;
  const clips = {}; for (let i = 0; i < gltf.animations.length; i++) { const a = gltf.animations[i], n = (a.name || "").toLowerCase(), r = n.slice(n.lastIndexOf("_") + 1);
    const role = r === "throw" || r === "use" ? "act" : r; if (/^(equip|idle|holster|act|cook|detonate)$/.test(role)) clips[role] = { clip: a, info: clipInfo(a) }; }
  let gx = null; model.traverse((o) => { if (!gx && o.userData && o.userData.gcg_gear) gx = o.userData.gcg_gear; }); gx = gx || (gltf.asset && gltf.asset.extras && gltf.asset.extras.gcg_gear) || null;
  /* gcg_gear marks are Blender frames, {"clip", "frame"} (or a bare number), so seconds into the clip = (frame - 1) / 30 */
  const mark = (m) => { const f = m && typeof m === "object" ? +m.frame : +m; return f > 0 ? (f - 1) / FPS : null; };
  const L = clips.act ? clips.act.info.len : 0, rf = gx ? mark(gx.releaseFrame) ?? mark(gx.hitFrame) : null, df = gx ? mark(gx.detonateFrame) : null;
  GEARS[k] = { k, model, mixer: new THREE.AnimationMixer(model), clips, rel: clamp(rf ?? RELEASE[k] ?? L * .35, 0, L), det: df, fromFile: rf != null, fileCamInv: fc.matrixWorld.clone().invert(), meta };
  menuSource(k, gltf, fc, clips.idle ? clips.idle.clip : null);
  loadedGuns.add(k); status[k] = ""; note((LABEL[k] || k) + ": " + (meta.title || "local file") + (meta.modifiedTime ? ", saved " + when(meta.modifiedTime) : "") + ", " + gltf.animations.length + " clips");
}
/* One overlay at a time. A plan is a list of steps [clip role, from, to (clip seconds), how long (s)]; a step with Infinity length holds
   (a cooked frag waits on Idle). The game's own timer still decides when the grenade leaves, the kit fires or the knife hits; the
   overlay is fitted so the release falls there, then finishes at its own speed while the gun is already back in play. */
const G = { W: null, plan: [], t: 0, cook: false, knife: false, run: "" }, AFTER = .25, HOLSTER_X = 2;
/* where the item leaves the hand in each Throw/Use clip (s): the first frame the Weapon node leaves the hand, as the Firing Range measures it.
   A gcg_gear.releaseFrame in the export wins over this table. After the release the overlay plays AFTER s more, then a quick holster. */
const RELEASE = {   // fallback only: the exports now carry gcg_gear marks
 "ord:frag": .47, "ord:therm": .53, "ord:arc": .57, "ord:satchel": .83, "kit:decoy": .57, "kit:stim": .31, "kit:sonar": .57, "kit:shield": .6, "kit:phase": .37, "kit:grapple": .39, knife: .44 };
const glen = (W, r) => (W.clips[r] ? W.clips[r].info.len : 0);
function gearStart(W, kind, rel, cook) {
  G.W = W; G.t = 0; G.cook = !!cook; G.knife = W.k === "knife"; const eq = glen(W, "equip"), L = glen(W, "act"), ho = glen(W, "holster");
  if (kind === "detonate") { const D = glen(W, "detonate"), d = W.det != null ? clamp(W.det, 0, D) : 0, a = Math.max(0, d - .12); G.plan = [["detonate", a, D, D - a]]; }
  else if (G.knife) { const r = W.rel, a2 = Math.min(L, r + AFTER); G.plan = [["act", 0, r, Math.max(.05, rel)], ["act", r, a2, a2 - r]]; }
  else if (cook) G.plan = [["equip", 0, eq, eq * .6], ["cook", 0, glen(W, "cook"), glen(W, "cook")], ["idle", 0, glen(W, "idle"), Infinity]];
  else { const e = Math.min(eq * .5, rel * .4), r = W.rel, a2 = Math.min(L, r + AFTER); G.plan = [["equip", 0, eq, e], ["act", 0, r, Math.max(.05, rel - e)], ["act", r, a2, a2 - r], ["holster", 0, ho, ho / HOLSTER_X]]; }
  G.plan = G.plan.filter((p) => W.clips[p[0]] && p[3] > 0);
}
function gearRelease(rel) { const W = G.W, L = glen(W, "act"), ho = glen(W, "holster"), r = W.rel, a0 = Math.max(0, r - .2), a2 = Math.min(L, r + AFTER); G.t = 0; G.cook = false;
  G.plan = [["act", a0, r, Math.max(.04, rel)], ["act", r, a2, a2 - r], ["holster", 0, ho, ho / HOLSTER_X]].filter((p) => W.clips[p[0]] && p[3] > 0); }
function gearStop() { if (G.W) G.W.model.visible = false; G.W = null; G.plan = []; for (const V of Object.values(VMS)) for (const o of V.left) o.visible = true; if (M) M.model.visible = true; }
function gearStep(dt) {
  if (!G.W) return; G.t += dt; let t = G.t, step = null;
  for (const p of G.plan) { if (t < p[3]) { step = p; break; } t -= p[3]; }
  if (!step) { gearStop(); return; }
  const W = G.W, c = W.clips[step[0]], u = step[3] === Infinity ? (t % (step[2] || 1)) / (step[2] || 1) : t / step[3], ct = step[3] === Infinity ? t % Math.max(.01, step[2]) : step[1] + (step[2] - step[1]) * u;
  W.mixer.stopAllAction(); const a = W.mixer.clipAction(c.clip); a.play(); a.time = Math.min(c.info.start / FPS + ct, c.info.end / FPS); W.mixer.update(0);
  W.model.visible = true; if (M) { if (G.knife) M.model.visible = false; else for (const o of M.left) o.visible = false; }
  if (M) W.model.matrix.copy(M.fileCamInv).invert().multiply(W.fileCamInv);   // the gun's camera back out, the gear's camera in
  W.model.matrixWorldNeedsUpdate = true;
}

/* ---------- clip player: the current clip and the one fading out (as in the Firing Range) ---------- */
const A = { cur: null, prev: null, fade: 0, fadeDur: BLEND, slot: 0 };
const has = (r) => M && M.roles[r] != null;
function act(i, slot) { const k = i + ":" + slot; let a = M.acts.get(k); if (!a) { const c = M.gltf.animations[i]; a = M.mixer.clipAction(slot ? c.clone() : c); M.acts.set(k, a); } return a; }
function play(role, o = {}) { if (!has(role)) return false; A.slot ^= 1; A.prev = A.cur; A.cur = { i: M.roles[role], role, t: o.t || 0, loop: !!o.loop, onEnd: o.onEnd || null, slot: A.slot, ended: false, driven: !!o.driven }; A.fade = 0; A.fadeDur = o.fade ?? BLEND; return true; }
function adv(c, dt) { if (!c || c.driven) return; c.t += dt; const L = M.info[c.i].len; if (c.t >= L) { if (c.loop) c.t %= L; else { c.t = L; if (!c.ended) { c.ended = true; if (c === A.cur && c.onEnd) c.onEnd(); } } } }
// a clip whose time is set by the game's own clock (reload, swap), so it always lands with the game
function drive(role, u, at) { if (!has(role)) return; if (!A.cur || A.cur.role !== role || !A.cur.driven) play(role, { driven: true, fade: .06 }); const L = M.info[A.cur.i].len; A.cur.t = at != null ? clamp(at, 0, L) : clamp(u, 0, 1) * L; }
// Tube reload (Scatter, Drumfire; gcg_weapon.reloadLoop [from, to] in Blender frames, so seconds = (frame - 1) / 30). A tube gun always uses Reload and loops its beat, never ReloadEmpty: intro (0..a), one pass of the shell-load beat (a..b) per missing shell, then the outro (b..len).
// The game's reload is one flat timer, so the whole sequence plays at one even speed that fits it.
function tubeTime(u, lp, len, shells) { const [a, b] = lp, beat = b - a, nat = a + shells * beat + (len - b); let t = clamp(u, 0, 1) * nat; if (t < a) return t; t -= a; if (t < shells * beat) return a + (t % beat); return Math.min(len, b + t - shells * beat); }
function pose() { if (!A.cur) return; const w = A.fadeDur > 0 ? clamp(A.fade / A.fadeDur, 0, 1) : 1; M.mixer.stopAllAction();
  const set = (c, wt) => { const a = act(c.i, c.slot), inf = M.info[c.i]; a.play(); a.setEffectiveWeight(wt); a.time = Math.min(inf.start / FPS + c.t, inf.end / FPS); };
  set(A.cur, w); if (A.prev && w < 1) set(A.prev, 1 - w); M.mixer.update(0);
  const mc = S.mech && M.mech.clips[S.mech.role];
  if (mc) { mc.action.play(); mc.action.setEffectiveWeight(1); mc.action.time = Math.min(mc.info.start / FPS + S.mech.t, mc.info.end / FPS); M.mech.mixer.update(0); } }
function mechOff() { if (S.mech && M && M.mech.clips[S.mech.role]) M.mech.clips[S.mech.role].action.stop(); S.mech = null; }

/* ---------- state, from the game's VS and P each frame ---------- */
const S = { shown: false, ads: false, one: null, rl: null, swapping: false, lastFire: -9, clock: 0, mech: null };
const spring = { p: 0, y: 0, r: 0, vp: 0, vy: 0, vr: 0 };
const rec = { z: 0, p: 0, y: 0, r: 0, vz: 0, vp: 0, vy: 0, vr: 0 };   // the gun's recoil springs (feel layer)
const sw = { x: 0, y: 0, vx: 0, vy: 0, l: 0, vl: 0, h: 0, vh: 0 };      // look sway (yaw, pitch), strafe lean, height
const sway = { x: 0, y: 0 }; let tuckK = 0, lastYaw = 0, lastPitch = 0, bobT = 0, flashUntil = 0, land = 0, wasAir = false;
const sprinting = (st) => st.speed > 7.2 && st.grounded && !st.sliding && !st.firing && !S.ads;
function baseRole(st) { if (S.ads) return has("adsIdle") ? "adsIdle" : "idle"; if (sprinting(st) && has("sprint")) return "sprint"; return "idle"; }
function toBase() { S.one = null; }
function oneShot(role, o = {}) { if (!has(role)) return false; S.one = role; return play(role, { onEnd: toBase, fade: o.fade }); }

export const EMBER = {
  cam: { p: 0, y: 0, r: 0 },   // added to the main camera: the clip's CamShake plus the shot spring
  get loaded() { return !!VMS.carbine; }, get kinds() { return Object.keys(VMS); }, get shown() { return S.shown; }, get clip() { return M && A.cur ? { name: M.info[A.cur.i].name, t: +A.cur.t.toFixed(3), len: M.info[A.cur.i].len, shells: S.shells || 0, loop: M.feel.loop } : null; },
  tpv: false,                  // third-person view of your own pilot (H)
  loadWeapon, loadPilot,
  look(sheen) { LOOK.sheen = sheen; for (const W of Object.values(VMS)) W.model.traverse((o) => { if (o.userData.mats) o.material = sheen ? o.userData.mats.sheen : o.userData.mats.toon; }); },
  /* the shell-load timing a tube-fed export carries (seconds): start, one beat per shell, finish. The game's tube reload runs on it, so the clip and the rounds stay in step */
  tubeFor(gk, mag) { const W = VMS[gk]; if (!W || !W.feel.loop || W.roles.reload == null) return null; const [a, b] = W.feel.loop, L = W.info[W.roles.reload].len; if (!(b <= L && b > a)) return null; const T = { intro: a, beat: b - a, out: L - b };
    // ReloadEmpty on a tube gun (P89): it plays once and loads feel.emptyRounds (gcg_weapon.reloadEmptyRounds, default 3), up to
    // gcg_weapon.reloadEmptyHandoff (the frame after its last insert, posed like the Reload loop start; missing = the whole clip),
    // then the Reload beat loops per remaining round and the Reload tail plays. Exactly full after its own inserts = the full clip.
    if (W.roles.reloadEmpty != null) { const E = W.info[W.roles.reloadEmpty].len, h = W.feel.handoff; T.empty = { len: E, rounds: W.feel.emptyRounds, handoff: h != null && h > 0 && h <= E ? h : E }; }
    // P92: gcg_weapon.reloadFullTarget (s) sets one playback rate so a full reload from empty lands on it; partial reloads use the same
    // rate. The clips are untouched: game times are divided by the rate and the clip time is game time x rate.
    T.rate = 1; const m = mag || W.feel.mag || 6, F = T.empty ? T.empty.handoff + Math.max(0, m - Math.min(T.empty.rounds, m)) * T.beat + (T.empty.rounds >= m ? T.empty.len - T.empty.handoff : T.out) : T.intro + m * T.beat + T.out;
    if (W.feel.fullTarget && F > 0) { const r = T.rate = F / W.feel.fullTarget; T.intro /= r; T.beat /= r; T.out /= r; if (T.empty) { T.empty.len /= r; T.empty.handoff /= r; } }
    T.full = F / T.rate; return T; },
  get gearMarks() { return Object.fromEntries(Object.values(GEARS).map((W) => [W.k, [+W.rel.toFixed(3), W.det, W.fromFile]])); },
  detonate() { const W = GEARS["ord:satchel"]; if (W && W.clips.detonate && S.shown) gearStart(W, "detonate", 0, false); },
  inspect() { if (S.shown && !S.one && !S.ads && !S.rl) oneShot("inspect"); },
  // the game calls VM.kick on every shot; a carbine shot while the Ember AR is up plays the fire clip and kicks the spring
  shot(k) { if (!S.shown || k <= 0) return; const gap = S.clock - S.lastFire; S.lastFire = S.clock; const ads = S.ads, role = ads && has("adsFire") ? "adsFire" : "fire", K = M.feel;
    if (LAYER.on && M.mech.ok && !S.rl && !S.swapping) {
      // mechanics only, sped up when the next shot would cut the cycle short; the arms stay on the held pose
      const r = ads && M.mech.clips.adsFire ? "adsFire" : "fire", len = M.mech.clips[r].info.len; mechOff();
      S.mech = { role: r, t: 0, speed: gap < len ? clamp(len / Math.max(gap * .95, .02), 1, 4) : 1 }; if (S.one === "fire" || S.one === "adsFire") S.one = null;
      const R = K.rec, w = K.recW, z = K.recZ, rs = ads ? LAYER.adsRot : 1, deg = Math.PI / 180;
      rec.vz += kickV(R[0] * (ads ? LAYER.adsBack : 1) * rnd(.85, 1.15), w, z);
      rec.vp += kickV(R[1] * rs * rnd(.85, 1.15) * deg, w * .85, z);   // a softer climb spring, so the muzzle keeps rising a beat after the push
      rec.vy += kickV(R[2] * rs * (rnd(-1, 1) + LAYER.sideBias) * deg, w, z);
      rec.vr += kickV(R[3] * rs * rnd(-1, 1) * deg, w, z);
    } else oneShot(role, { fade: .02 });
    const kk = (ads ? .6 : 1) * Math.PI / 180, roll = LAYER.on ? CAM_ROLL[K.weight] ?? 1 : 1; spring.vp += rnd(.82, 1.18) * K.up * kk; spring.vy += rnd(-1, 1) * K.side * kk; spring.vr += rnd(-1, 1) * K.roll * kk * roll;
    muzzleFlash(); ejectCasing(); },
  toggleFeel() { LAYER.on = !LAYER.on; mechOff(); for (const o of [rec, sw]) for (const k in o) o[k] = 0; note(LAYER.on ? "Feel layer on (spring recoil and sway)" : "Feel layer off (P89 feel, for comparison)"); return LAYER.on; },
  get feelOn() { return LAYER.on; },
  get feelDbg() { return M ? { kind: M.gk, weight: M.feel.weight, mech: M.mech.ok, handDev: M.mech.handDev, pivot: M.mech.pivot.toArray().map((v) => +v.toFixed(3)), clip: A.cur && A.cur.role, one: S.one, mechT: S.mech && +S.mech.t.toFixed(3),
    rec: Object.fromEntries(Object.entries(rec).map(([k, v]) => [k, +v.toFixed(4)])), sway: Object.fromEntries(Object.entries(sw).map(([k, v]) => [k, +v.toFixed(4)])) } : null; },
  get feelAll() { return Object.fromEntries(Object.values(VMS).map((W) => [W.gk, { mech: W.mech.ok, handDev: W.mech.handDev, weight: W.feel.weight }])); },
  /* st is the game's VS (see hands.js VM.step); returns true when the Ember AR is drawn in place of the built hands */
  step(dt, st, P) { S.clock += dt;
    for (let s = 0; s < 4; s++) { const h = dt / 4; for (const [x, v] of [["p", "vp"], ["y", "vy"], ["r", "vr"]]) { spring[v] += (-(M ? M.feel.K : 220) * spring[x] - (M ? M.feel.D : 22) * spring[v]) * h; spring[x] += spring[v] * h; } }
    const nm = VMS[st.kind] || null; if (nm !== M) { mechOff(); if (M) M.model.visible = false; M = nm; A.cur = A.prev = null; S.one = null; S.ads = false; S.lk = false; if (M) M.model.visible = true; if (!M && S.shown) { S.shown = false; vmRoot.visible = false; gunCam.fov = GUN_FOV; gunCam.updateProjectionMatrix(); } }
    const gN = st.nade >= 0 ? GEARS["ord:" + st.ord] : null, gK = st.kit >= 0 ? GEARS["kit:" + st.kitKind] : null, gM = st.melee >= 0 ? GEARS.knife : null;
    const want = !!M && st.visible && !EMBER.tpv && !(st.nade >= 0 && !gN) && !(st.melee >= 0 && !gM) && !(st.kit >= 0 && !gK);
    if (want) { const run = gN ? "n" : gK ? "k" : gM ? "m" : "";
      if (run && run !== G.run) gearStart(gN || gK || gM, run, run === "n" ? (st.nadeLen || .8) * .5 : run === "k" ? (st.kitLen || .6) * .5 : (st.knifeLen || .5) * .36, run === "n" && st.cook && !!(gN && gN.clips.cook));
      else if (G.cook && !st.cook && G.W) gearRelease((st.nadeLen || .8) * .1);
      G.run = run; } else { G.run = ""; if (G.W) gearStop(); }
    let shake = null;
    if (!want) { if (S.shown) { S.shown = false; vmRoot.visible = false; gunCam.fov = GUN_FOV; gunCam.updateProjectionMatrix(); } }
    else {
      const first = !S.shown; S.shown = true; vmRoot.visible = true;
      if ((st.swap >= 0 || st.reload >= 0) && S.mech) mechOff();
      if (st.swap >= 0) { S.swapping = true; S.rl = null; if (st.swap < .42) drive("holster", st.swap / .42); else drive("equip", (st.swap - .42) / .58); }
      else if (st.reload >= 0) { if (!S.rl) { S.rl = !M.feel.loop && (st.ammo != null ? st.ammo : P ? P.ammo : 1) <= 0 && has("reloadEmpty") ? "reloadEmpty" : "reload"; S.shells = clamp((M.feel.mag || 6) - (P ? Math.max(0, P.ammo) : 0), 1, 12); } S.ads = false; S.one = null;
        const tb = st.tube; if (tb && tb.e > 0 && has("reloadEmpty") && (tb.full || tb.t < tb.e)) drive("reloadEmpty", 0, (tb.rate || 1) * (tb.t < tb.e ? tb.t * tb.eh / tb.e : tb.eh + (tb.t - tb.e)));
        else if (tb && S.rl === "reload" && has("reload")) { const a = tb.intro, e = tb.e || 0, n = tb.need - (tb.er || 0), u = tb.t - e; drive("reload", 0, (tb.rate || 1) * (!e && u < a ? u : e ? (u < n * tb.beat ? a + u % tb.beat : a + tb.beat + (u - n * tb.beat)) : u < a + n * tb.beat ? a + (u - a) % tb.beat : a + tb.beat + (u - a - n * tb.beat))); }
        else { const lp = M.feel.loop && has(S.rl) ? M.feel.loop : null; if (lp) { const L = M.info[M.roles[S.rl]].len; drive(S.rl, st.reload, lp[1] <= L ? tubeTime(st.reload, lp, L, S.shells) : null); } else drive(S.rl, st.reload); } }
      else if (st.charge > 0 && st.kind === "charge" && has("charge")) { S.rl = null; S.swapping = false; S.one = null; S.ads = st.ads > .5; drive(S.ads && has("adsCharge") ? "adsCharge" : "charge", st.charge); }
      else {
        if (S.rl || S.swapping || (A.cur && A.cur.driven)) { S.rl = null; S.swapping = false; S.one = null; A.cur && (A.cur.driven = false, A.cur.ended = true); }
        if (first) { S.ads = false; oneShot("equip", { fade: 0 }); }
        const adsNow = S.ads ? st.ads > .4 : st.ads > .6;
        if (adsNow !== S.ads) { S.ads = adsNow; if (S.one !== "fire" && S.one !== "adsFire" || S.clock - S.lastFire > .12) { if (!oneShot(adsNow ? "adsIn" : "adsOut")) S.one = null; } }
        if ((S.one === "inspect" || S.one === "showcase") && (sprinting(st) || st.firing || S.ads)) S.one = null;
        if (has("lock")) { if (st.charge > 0 && !S.lk) { S.lk = true; if (!oneShot("lockStart")) S.one = null; } else if (!(st.charge > 0) && S.lk) { S.lk = false; if (S.one !== "fire" && S.one !== "adsFire") { if (!oneShot("lockEnd")) S.one = null; } } }
        if (!S.one) { const r = S.lk && has("lock") ? "lock" : baseRole(st); if (!A.cur || A.cur.role !== r || A.cur.ended) play(r, { loop: true }); }
      }
      A.fade += dt; adv(A.prev, dt); adv(A.cur, dt);
      if (S.mech) { S.mech.t += dt * S.mech.speed; const mc = M.mech.clips[S.mech.role]; if (!mc || S.mech.t >= mc.info.len) mechOff(); }
      pose(); gearStep(dt);
      if (M.camShake) { const d = M.camShake.q.clone().invert().multiply(M.camShake.o.quaternion); shake = new THREE.Euler().setFromQuaternion(d, "YXZ"); }
      // sway and bob: the Viewmodel.luau formula (as the Firing Range plays it)
      let dy = st.yaw - lastYaw; if (dy > Math.PI) dy -= Math.PI * 2; if (dy < -Math.PI) dy += Math.PI * 2; const dp = st.pitch - lastPitch;
      const max = M.feel.sway * Math.PI / 180 * (S.ads ? .35 : 1), WT = WEIGHT[M.feel.weight] || WEIGHT.medium;
      if (LAYER.on && dt > 0) {
        // the gun trails the turn on a spring (so it overshoots a little when you stop), as Infinity Ward's "active idle" and Overwatch's aim sway
        const inv = 1 / Math.max(dt, 1 / 240), tx = clamp(dy * inv * LAYER.swayLag, -max, max), ty = clamp(dp * inv * LAYER.swayLag, -max, max);
        sprStep(sw, "x", "vx", tx, WT.sw, .45, dt); sprStep(sw, "y", "vy", ty, WT.sw, .45, dt); sway.x = sw.x; sway.y = sw.y;
        const vel = P && P.vel, lat = vel ? vel.x * Math.cos(st.yaw || 0) - vel.z * Math.sin(st.yaw || 0) : 0;   // sideways speed, + to the right
        sprStep(sw, "l", "vl", clamp(lat / 8, -1, 1) * (S.ads ? .3 : 1), WT.sw * .6, .7, dt);
        const lift = st.grounded ? 0 : clamp(-(st.vy || 0) * LAYER.lift, -.05, .05);   // rising, the gun lags low; falling, it floats up
        if (wasAir && st.grounded) sw.vh -= kickV(Math.min(.12, Math.max(0, -(st.vy0 || 0) * .012)), WT.sw * .8, .45);
        sprStep(sw, "h", "vh", lift, WT.sw * .8, .45, dt); wasAir = !st.grounded; land = 0;
        const RW = M.feel.recW, RZ = M.feel.recZ; sprStep(rec, "z", "vz", 0, RW, RZ, dt); sprStep(rec, "p", "vp", 0, RW * .85, RZ, dt); sprStep(rec, "y", "vy", 0, RW, RZ, dt); sprStep(rec, "r", "vr", 0, RW, RZ, dt);
      } else {
        const tx = clamp(dy * FEEL.swayGain, -max, max), ty = clamp(dp * FEEL.swayGain, -max, max), a = Math.min(dt * FEEL.swaySmooth, 1);
        sway.x += (tx - sway.x) * a; sway.y += (ty - sway.y) * a;
        if (wasAir && st.grounded) land = Math.min(.12, Math.max(land, -(st.vy0 || 0) * .012)); wasAir = !st.grounded; land = Math.max(0, land - dt * .5);
      }
      const amount = st.grounded && !st.sliding ? clamp(st.speed / 5.6, 0, 1.4) : 0; bobT += dt * (6 + st.speed * 1.4);
      const crouch = !!(P && P.h < 1.5 && !st.sliding), bk = crouch ? .6 : 1;   // as the Range: no bob while sliding, .6 of it crouched
      const bob = new THREE.Vector3(Math.sin(bobT) * .04, Math.abs(Math.cos(bobT)) * -.05, 0).multiplyScalar(M.feel.bob * bk * (S.ads ? .25 : 1) * amount); bob.y -= land;
      tuckK += ((st.sliding ? 1 : crouch ? .3 : 0) * (S.ads ? .2 : 1) - tuckK) * Math.min(1, dt * 10); const tk = tuckK * FEEL.tuck;
      const tuck = new THREE.Matrix4().makeRotationZ(.35 * tk).setPosition(0, 0, .12 * tk);
      if (LAYER.on) { bob.x -= sw.l * LAYER.lean; bob.y += sw.h; }
      const mtx = new THREE.Matrix4().compose(bob, new THREE.Quaternion().setFromEuler(new THREE.Euler(sway.y, sway.x, LAYER.on ? -sw.l * LAYER.leanRoll : 0, "XYZ")), new THREE.Vector3(1, 1, 1));
      vmRoot.matrix.multiplyMatrices(tuck, mtx);
      if (LAYER.on && (rec.z || rec.p || rec.y || rec.r)) {   // recoil turns about the grip, then pushes back toward the eye
        const pv = M.mech.pivot, rm = new THREE.Matrix4().makeTranslation(pv.x, pv.y, pv.z).multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rec.p, rec.y, rec.r, "XYZ")))
          .multiply(new THREE.Matrix4().makeTranslation(-pv.x, -pv.y, -pv.z + rec.z));
        vmRoot.matrix.multiply(rm); }
      vmRoot.matrix.multiply(M.fileCamInv); vmRoot.matrixWorldNeedsUpdate = true;
      const fov = lerp(M.feel.fov, M.feel.adsFov, clamp(st.ads, 0, 1)); if (Math.abs(gunCam.fov - fov) > .01) { gunCam.fov = fov; gunCam.updateProjectionMatrix(); }
      for (const o of M.embers) { const m = o.material; if (m && m.emissive) m.emissiveIntensity = (o.userData.baseI || 4) * (1 + .12 * Math.sin(S.clock * 3.1 + o.id)) * (S.clock < flashUntil ? 1.6 : 1); }
    }
    lastYaw = st.yaw || 0; lastPitch = st.pitch || 0;
    EMBER.cam.p = spring.p + (shake ? shake.x : 0); EMBER.cam.y = spring.y + (shake ? shake.y : 0); EMBER.cam.r = spring.r + (shake ? shake.z : 0);
    if (S.clock > flashUntil) { vmLight.intensity = 0; if (M && M.flashNode) M.flashNode.visible = false; }
    stepCasings(dt);
    return S.shown;
  },
};
// every shot already goes through VM.kick (mf/game.js); listen there rather than touch each weapon
{ const kick = VM.kick; VM.kick = (k) => { kick(k); EMBER.shot(k); }; }

/* ---------- flash and casings ---------- */
const tmp = new THREE.Vector3();
function muzzleFlash() { if (!M || !M.muzzle) return; M.muzzle.getWorldPosition(tmp); vmLight.position.copy(tmp); vmLight.intensity = rnd(5, 7); flashUntil = S.clock + .05;
  const f = M.flashNode; if (f) { f.visible = true; if (!f.userData.base) f.userData.base = { q: f.quaternion.clone(), s: f.scale.clone() }; const b = f.userData.base, ax = new THREE.Vector3(0, 1, 0).applyQuaternion(b.q.clone().invert()).normalize();
    f.quaternion.copy(b.q).multiply(new THREE.Quaternion().setFromAxisAngle(ax, rnd(0, 6.28))); f.scale.copy(b.s).multiplyScalar(rnd(.8, 1.25)); } }
const casings = [], caseGeo = new THREE.BoxGeometry(.07, .07, .22), caseMat = held(new THREE.MeshStandardMaterial({ color: 0xc9a043, metalness: .8, roughness: .35, envMap: envTex }), "C");
function ejectCasing() { if (!M || !M.eject) return; M.eject.getWorldPosition(tmp); const m = new THREE.Mesh(caseGeo, caseMat); m.position.copy(tmp); gunScene.add(m);
  casings.push({ m, v: new THREE.Vector3(rnd(7, 10), rnd(6, 9), rnd(-1.5, .5)), spin: new THREE.Vector3(rnd(-20, 20), rnd(-20, 20), rnd(-20, 20)), life: .7 }); if (casings.length > 20) gunScene.remove(casings.shift().m); }
function stepCasings(dt) { for (let i = casings.length - 1; i >= 0; i--) { const c = casings[i]; c.v.y -= 60 * dt; c.m.position.addScaledVector(c.v, dt); c.m.rotation.x += c.spin.x * dt; c.m.rotation.y += c.spin.y * dt; c.m.rotation.z += c.spin.z * dt; c.life -= dt; if (c.life <= 0) { gunScene.remove(c.m); casings.splice(i, 1); } } }

/* ---------- the pilot model (R15) worn over the figure ---------- */
// mixamo-style names puppet.js asks for, and the R15 bone that plays each part
const R15 = { Hips: "LowerTorso", LeftUpLeg: "LeftUpperLeg", RightUpLeg: "RightUpperLeg", LeftLeg: "LeftLowerLeg", RightLeg: "RightLowerLeg", LeftFoot: "LeftFoot", RightFoot: "RightFoot",
  LeftArm: "LeftUpperArm", RightArm: "RightUpperArm", LeftForeArm: "LeftLowerArm", RightForeArm: "RightLowerArm", LeftHand: "LeftHand", RightHand: "RightHand", UpperTorso: "UpperTorso", Head: "Head" };
const figMat = (src, tint, key) => { const m = new THREE.MeshToonMaterial({ color: src.color ? src.color.clone().multiply(tint) : tint.clone(), map: src.map || null, gradientMap: grad, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace("#include <dithering_fragment>", "#include <dithering_fragment>\n  gl_FragColor.a = 0.5;"); }; m.customProgramCacheKey = () => "emPilot" + key; return m; };   // .5 marks a figure for the pixel pass
async function loadPilot(buf, meta = {}) {
  const g = await parse(buf); const skins = []; g.scene.traverse((o) => { if (o.isSkinnedMesh) skins.push(o); }); if (!skins.length) throw new Error("no skinned mesh in the pilot file");
  for (const n of ["LowerTorso", "UpperTorso", "Head", "LeftUpperLeg", "LeftLowerLeg", "LeftFoot", "LeftUpperArm", "LeftLowerArm", "LeftHand"]) if (!g.scene.getObjectByName(n)) throw new Error("the pilot has no " + n + " bone (expects an R15 rig)");
  // each material of the file becomes a toon one (a figure for the pixel pass), once per team; the size comes from the whole model
  g.scene.updateMatrixWorld(true); const box = new THREE.Box3(); for (const s of skins) box.expandByObject(s); const h = Math.max(.01, box.max.y - box.min.y);
  const white = new THREE.Color(1, 1, 1), foe = new THREE.Color(.62, .5, .48), cache = new Map();
  const matFor = (src, team) => { const k = (src && src.uuid) + team; if (!cache.has(k)) cache.set(k, figMat(src || {}, team === "foe" ? foe : white, (src && src.name || "m") + team)); return cache.get(k); };
  const mats = { you: null, foe: null, husk: figMat({}, new THREE.Color("#2a2624"), "H") };
  // the figure faces +z. Which way the file faces depends on how it was exported (a Roblox rig faces -Z, Blender's glTF
  // export faces +Z), so read it from the rig: facing +z, the left arm is on +x. Only a model facing -z turns half round.
  const lx = g.scene.getObjectByName("LeftUpperArm").getWorldPosition(new THREE.Vector3()).x, rx = (g.scene.getObjectByName("RightUpperArm") || g.scene.getObjectByName("LeftUpperArm")).getWorldPosition(new THREE.Vector3()).x;
  setPilotModel({ scene: g.scene, mats, matFor, bones: R15, height: 1.84 / h, turn: lx >= rx ? 0 : Math.PI, r15: true });
  status.pilot = "Pilot: " + (meta.title || "local file") + (meta.modifiedTime ? ", saved " + when(meta.modifiedTime) : "") + " (H: third person)"; showStatus();
  EMBER.pilotV = (EMBER.pilotV || 0) + 1;
}
EMBER.pilotV = 0;

/* ---------- the menus' pictures (Prototype 119) ----------
   Every export that loads also stands in for its item in the menus: the loadout cards' pictures and what the pilot wears
   in the hangar (which the Armory shows too). menuModel(k) is a fresh copy of the item alone (no arms, cuffs, flash, spare
   mags or casings), posed as its Idle clip starts and set in the file camera's frame (a card keeps the first-person sheen, the bay gets the game's toon), so the barrel runs along -z with +y
   up, the same way round as the game's built guns. menuV(k) goes up each time that export loads, and an "ab-exports" event
   tells the menus to draw again, so a re-export shows on the cards as it does in the labs. Unlinked, the built models stay. */
const ARM_MESH = /^(Left|Right)(UpperArm|LowerArm|Hand|Cuff|Thumb\d|Index\d|Middle\d|Ring\d|Pinky\d)_Mesh$/, MENU_SKIP = /^(MuzzleFlash|CamShake|Casing|Muzzle$|EjectPort$)|Spare/i;
const MENU = {}; let menuPing = 0;
function menuSource(k, gltf, fc, idle) { MENU[k] = { gltf, camInv: fc.matrixWorld.clone().invert(), idle, v: ((MENU[k] && MENU[k].v) || 0) + 1 };
  if (!menuPing) menuPing = setTimeout(() => { menuPing = 0; window.dispatchEvent(new Event("ab-exports")); }, 250); }
const MENU_MATS = new Map();
// the game's masked toon (as the Titan arsenal wears it), so the pixel pass outlines and bands the item like the rest of the bay
function menuMat(m) { const src = (m && m.userData && m.userData.src) || m; if (MENU_MATS.has(src)) return MENU_MATS.get(src);
  const t = new THREE.MeshToonMaterial({ color: src.color ? src.color.clone() : new THREE.Color(.8, .8, .8), map: src.map || null, emissive: src.emissive ? src.emissive.clone() : new THREE.Color(0),
    emissiveMap: src.emissiveMap || null, emissiveIntensity: Math.min(2, src.emissiveIntensity || 1), gradientMap: grad });
  t.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace("#include <dithering_fragment>", "#include <dithering_fragment>\n  gl_FragColor.a = 0.5;"); }; t.customProgramCacheKey = () => "mfItem";
  MENU_MATS.set(src, t); return t; }
EMBER.menuV = (k) => (MENU[k] ? MENU[k].v : 0);
EMBER.menuModel = (k, bay) => { const S = MENU[k]; if (!S) return null;
  const sc = S.gltf.scene.clone(true); sc.visible = true; sc.matrixAutoUpdate = true;
  if (S.idle) { const mx = new THREE.AnimationMixer(sc), a = mx.clipAction(S.idle); a.play(); mx.setTime(clipInfo(S.idle).start / FPS); }
  const drop = []; sc.traverse((o) => { if (o === sc) return; if (ARM_MESH.test(o.name) || MENU_SKIP.test(o.name) || o.isSkinnedMesh || o.isCamera || (o.isMesh && !o.visible)) drop.push(o); });
  for (const o of drop) o.removeFromParent();
  let n = 0; sc.traverse((o) => { if (o.isMesh) { n++; o.visible = true; if (bay) o.material = Array.isArray(o.material) ? o.material.map(menuMat) : menuMat(o.material); o.castShadow = true; o.frustumCulled = false; } });
  if (!n) return null;
  const g = new THREE.Group(); g.applyMatrix4(S.camInv); g.add(sc); const out = new THREE.Group(); out.add(g); return out; };
/* the export in place of a built model: the same size (longest side) and centre, in the built one's frame, so it sits
   where the built one sat (in the pilot's hands, the holster, the belt, the chest strap, across the back) */
const bbox = (o) => { o.updateMatrixWorld(true); return new THREE.Box3().setFromObject(o); };
EMBER.menuSwap = (k, built) => { const m = EMBER.menuModel(k, true); if (!m) return built; if (!built) return m;
  const hold = new THREE.Group(); hold.add(built); const bb = bbox(hold); built.removeFromParent(); if (bb.isEmpty()) return m;
  const mb = bbox(m), sz = bb.getSize(new THREE.Vector3()), ms = mb.getSize(new THREE.Vector3()), k2 = Math.max(sz.x, sz.y, sz.z) / Math.max(1e-6, ms.x, ms.y, ms.z);
  const c = bb.getCenter(new THREE.Vector3()), mc = mb.getCenter(new THREE.Vector3()); m.scale.setScalar(k2); m.position.copy(c).sub(mc.multiplyScalar(k2)); return m; };

/* ---------- where the files come from ---------- */
// what each canonical export is worn as: a game gun kind (its viewmodel) or the pilot
const FILES = [...ARSENAL.map((a) => ({ k: a.k, name: a.pre + "_Viewmodel.glb", opt: a.k !== "carbine" })), ...GEAR.map((g) => ({ k: g.k, name: g.pre + "_Viewmodel.glb", opt: true })), { k: "pilot", name: "Pilot_EmberJumper.glb" }];   // opt: not every gun is exported yet, so a missing one stays quiet
const label = (k) => LABEL[k] || "Pilot", say = (k, m) => { status[k] = label(k) + ": " + m; showStatus(); };
async function take(k, buf, meta) { try { if (k === "pilot") await loadPilot(buf, meta); else if (GEARS_KEY.test(k)) await loadGear(buf, meta, k); else await loadWeapon(buf, meta, k); return true; }
  catch (e) { console.warn("[ember] " + k, e); note(label(k) + " didn't load: " + (e && e.message || e)); say(k, "not loaded"); return false; } }
async function boot() {
  const H = window.AB_ASSETS;
  if (H && H.get) {
    for (const F of FILES) { if (!F.opt) say(F.k, "reading Drive…"); H.get(F.name).then((r) => { if (r) take(F.k, r.buf, r.meta); else if (!F.opt) say(F.k, F.name + " not found"); }).catch((e) => say(F.k, (e && e.message) || String(e)));
      if (H.watch) H.watch(F.name, async (r) => { if (await take(F.k, r.buf, r.meta)) note("Newer " + r.meta.title + " loaded (saved " + when(r.meta.modifiedTime) + ")"); }); }
  } else linkBoot();
}

/* ---------- the Exports folder on this computer (Chrome and Edge) ----------
   Link Afterburn/Animation/Exports once (Drive for Desktop keeps it in step with Blender). The link is remembered in this
   browser; each visit the game reads the two canonical files from it and checks every few seconds for a newer save,
   which it swaps in while you play. Nothing is uploaded anywhere. */
const IDB = { db: null, async open() { if (this.db) return this.db; this.db = await new Promise((res, rej) => { const r = indexedDB.open("ab-ember", 1); r.onupgradeneeded = () => r.result.createObjectStore("kv"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); return this.db; },
  async get(k) { const db = await this.open(); return await new Promise((res) => { const r = db.transaction("kv").objectStore("kv").get(k); r.onsuccess = () => res(r.result); r.onerror = () => res(null); }); },
  async set(k, v) { const db = await this.open(); return await new Promise((res) => { const t = db.transaction("kv", "readwrite"); t.objectStore("kv").put(v, k); t.oncomplete = () => res(true); t.onerror = () => res(false); }); } };
const btn = document.createElement("button");
btn.style.cssText = "position:fixed;right:12px;bottom:12px;z-index:60;font:600 12px system-ui,sans-serif;background:#f2a046;color:#14110e;border:0;border-radius:6px;padding:8px 12px;cursor:pointer;box-shadow:0 2px 8px #0008";
btn.hidden = true; document.body.appendChild(btn);
let dir = null; const stamp = {};
async function readFrom(d, F, quiet) { try { const f = await (await d.getFileHandle(F.name)).getFile(); if (stamp[F.k] === f.lastModified) return false; const first = stamp[F.k] == null; stamp[F.k] = f.lastModified;
    const ok = await take(F.k, await f.arrayBuffer(), { title: f.name, modifiedTime: new Date(f.lastModified).toISOString() }); if (ok && !first && !quiet) note("Newer " + f.name + " loaded"); return ok; }
  catch (e) { if (stamp[F.k] == null && !F.opt) say(F.k, F.name + " not in the linked folder"); return false; } }
async function useDir(d) { dir = d; btn.hidden = true; for (const F of FILES) await readFrom(d, F, true); }
setInterval(() => { if (dir && document.visibilityState === "visible") for (const F of FILES) readFrom(dir, F); }, 3000);
async function linkBoot() {
  for (const F of FILES) if (!F.opt) say(F.k, window.showDirectoryPicker ? "link the Exports folder (button, bottom right)" : "drop " + F.name + " on the page");
  if (!window.showDirectoryPicker) return;
  let saved = null; try { saved = await IDB.get("exports"); } catch (e) {}
  if (saved) { let p = "prompt"; try { p = await saved.queryPermission({ mode: "read" }); } catch (e) {}
    if (p === "granted") { await useDir(saved); return; }
    btn.textContent = "Reconnect Exports folder (" + saved.name + ")"; btn.hidden = false;
    btn.onclick = async () => { try { if ((await saved.requestPermission({ mode: "read" })) === "granted") await useDir(saved); } catch (e) { note("Folder not reconnected: " + (e && e.message || e)); } }; return; }
  btn.textContent = "Link Animation/Exports folder"; btn.hidden = false;
  btn.onclick = async () => { try { const d = await window.showDirectoryPicker({ id: "ab-exports", mode: "read" }); try { await IDB.set("exports", d); } catch (e) {} await useDir(d); } catch (e) { if (e && e.name !== "AbortError") note("Folder not linked: " + (e.message || e)); } };
}
addEventListener("dragover", (e) => { if (e.dataTransfer && [...e.dataTransfer.items].some((i) => i.kind === "file")) e.preventDefault(); });
addEventListener("drop", async (e) => { const fs = [...(e.dataTransfer ? e.dataTransfer.files : [])].filter((f) => /\.glb$/i.test(f.name)); if (!fs.length) return; e.preventDefault();
  for (const f of fs) { const buf = await f.arrayBuffer(); let cam = false; try { const dv = new DataView(buf), len = dv.getUint32(12, true); cam = !!(JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, len))).cameras || []).length; } catch (err) {}
    const a = [...GEAR, ...ARSENAL].find((x) => f.name.toLowerCase().startsWith(x.pre.toLowerCase() + "_")); await take(!cam ? "pilot" : a ? a.k : "carbine", buf, { title: f.name, modifiedTime: f.lastModified ? new Date(f.lastModified).toISOString() : "" }); } });
boot();
