/* Afterburn, prototype 6: the game (the pilot and what the pilot carries, the Titans, the cockpit, the screens).
   The battle itself (squads, vehicles, points, the commander's map) is in mf/battle.js.
   Everything here is in metres; the engine draws at U units to the metre. */
import { THREE, U, clamp, lerp, V3, rnd, $, CFG, DEF, saveCfg, renderer, scene, cam, gunScene, gunMat, makeRTs, render, BOXES, hitsBox, free, freeG, boxesNear, groundH, WORLD, rayBox, rayWorld,
  post, flash, puff, ringFx, flareFx, chunksFx, tracer, fxLayer, SOL, WEATHER, charMat, PLAN, MAPKEY, MAPNAME, SALT, retryField, lavaAt, PLANETS, setMap as pickMap , compileFor } from "./engine.js";
import { VM, gunProp, heldProp } from "./hands.js";
import { iconOf, iconLater, signOf } from "./icons.js";
import { GARAGE, GARAGE_FOV } from "./garage.js";
import { makeRig, TITAN, cockpitRifle } from "./titan.js";
import "./editor.js";
import { addSmoke, smokeAt, liveSector, TINT, tintOf, mateTint, B, GRUNTS, ALLIES, VEH, SQUADS, POINTS, FACTIONS, DOCTRINES, LIST_MAX, PASSIVES, SUPCAP, supUsed, squadsOut, thumbOf, bounds, income, outnumbered, credit, nearAI, pingTo, fieldTest, stunAt, addDome, GOAL, OP, SECN, homeOf, setHomes, spend, opLine, LOAD, saveLoad, MAP, setMap, mapCamera, mapFrame, deploy, damage, rayUnits, blastUnits, nearestEnemy, stepBattle, resetBattle, buildPass, flowTo, flowDir, domeAt, useUtil, snapshot, applySnap, netIn, UTILS, utilsFor, layMine, popMines, dropPilotAggro, finalPressure, STANCES, stanceOf, refund, TECH, MAST, saveMast, levelOf, xpNext, tpFree, buyTier, pickBranch, wornTech } from "./battle.js";
import { NET, RETRY, onMsg, send, host, join, leave, cut } from "./net.js";
import { DEST, blastAt, crushAt, tickDestruction } from "./destruct.js";
import { CHASSIS, PRIM, ORDQ, DEFE, CORES, UKITS, BUILDS, AIROLE, slotPool, fixLoadout, buildOf, loadoutSchema, readLoadout } from "./loadout.js";
import { makeFigure } from "./figure.js";
import { EMBER } from "./ember.js";
import { CAMP, TYPES as CTYPES, CARDS as CCARDS, newCampaign, cost as campCost, fleetCap, buyFleet, fortify, buyCard, resupply, setCard, reach as fleetReach, canMove, moveFleet, endTurn as campEndTurn, startDefence, autoDefend, resolve as campResolve, pendingFor, battleSetup, standing, endCampaign, other as otherFac } from "./campaign.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { V4, patchTable } from "./tuning.js";
import { GRAPPLE, grappleFire, grappleForces, grappleRope, grappleHead, grappleCooldown } from "./grapple.js";
import { META, CATS, TEST_ROBUX, initMeta, itemById, itemsIn, owns, canBuy, buy, resetTestRobux, ownedPaints, matchEnd, refreshOrders, orderTpl, canReroll, rerollOrder, claimOrder, WARBOND, wbTier, wbIntoTier, canClaimTier, claimTier, claimAllTiers, claimable, hasWarbondPass, boostOn, dayOf } from "./meta.js";
import { MUTATORS, weekend, servers, filterServers, SIZES, community, FIRST_MATCH, AFTER_FIRST } from "./browse.js";
import { WS, FACS, RULES, SYSTEMS, initWar, tick, warInfo, bracket, shareOf, fieldOf, hoursLeft, enlist, canReassign, underdog, foe, deployTo, pendingWar, rewardBonus, warResult, recap, skipHours, resetWar, warMatchesToday } from "./war.js";
initMeta({ get: (k) => localStorage.getItem(k), set: (k, v) => localStorage.setItem(k, v) }); refreshOrders();
initWar({ get: (k) => localStorage.getItem(k), set: (k, v) => localStorage.setItem(k, v) });
// what this match did for the Daily Orders (Prototype 109): reset when a match starts, handed to matchEnd() when it ends
const MST = { caps: 0, battPull: 0, battIn: 0, deploys: 0, titans: 0 };

const toU = (v) => V3(v.x * U, v.y * U, v.z * U);
/* SOUND HOOKS (keep these when editing this file): the Punch package in punch/punch.js makes every sound. Each snd(...) call below is one hook.
   They are safe when sound is missing or still loading. The list of hooks is in punch/HOOKS.md. */
const SND = window.PUNCH || null; try { if (SND && !localStorage.getItem("ab-snd-off-1")) { localStorage.setItem("ab-snd-off-1", "1"); SND.enable(false); } } catch (e) {}   // sound starts off until it has been reworked; after that the choice in Settings is kept
if (SND) { const kick = () => { if (!SND.SET.on) return; SND.start(); if (SND.ctx && SND.ctx.state === "suspended") SND.ctx.resume(); }; addEventListener("pointerdown", kick, true); addEventListener("keydown", kick, true); }   // P98: browsers only start audio after a click or key, so the menu music starts on the first one
const xyz = (v) => [v.x, v.y, v.z];
const snd = (name, o) => { try { return SND ? SND.play(name, o) : null; } catch (e) { return null; } };
if (SND) SND.probe = (x, y, z, dx, dy, dz, m) => rayWorld(V3(x, y, z), V3(dx, dy, dz), m, false);   // Punch v0.6 asks the world what kind of space a shot is in (open, street, room, hall)
const surface = (p) => p.y < .12 ? "impact_dirt" : (Math.floor(p.x / 6) + Math.floor(p.z / 6)) & 1 ? "impact_metal" : "impact_concrete";
const angD = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };

/* ---------- bodies that walk into boxes: the pilot and the Titans ---------- */
function axis(B, ax, delta, stepOK, hits) {
  if (!delta) return; const p = B.pos; p.setComponent(ax, p.getComponent(ax) + delta);
  for (const b of boxesNear(p.x, p.z, B.r)) { if (!hitsBox(p.x, p.y, p.z, B.h, b, B.r)) continue;
    if (ax === 1) { if (delta < 0) { p.y = b.max[1]; if (B.vel.y < -9 && B.onLand) B.onLand(-B.vel.y); B.grounded = true; } else p.y = b.min[1] - B.h - .001; B.vel.y = 0; }
    else { const up = b.max[1] - p.y;
      if (stepOK && up > 0 && up <= (B.step || .5) && free(p.x, b.max[1] + .001, p.z, B.h, B.r)) { p.y = b.max[1] + .001; B.lagY = Math.min(2.2, (B.lagY || 0) + up); continue; }   // a low lip: step up onto it (a Titan steps over a fence, a crate or a car the same way, and its body rises after its feet)
      p.setComponent(ax, delta > 0 ? b.min[ax] - B.r - .001 : b.max[ax] + B.r + .001); hits.push({ ax, n: delta > 0 ? -1 : 1, b }); B.vel.setComponent(ax, 0); } } 
  // the ground itself: hills are walked up, and landed on
  const gh = groundH(p.x, p.z); if (p.y < gh) { if (ax === 1 && delta < 0 && B.vel.y < -9 && B.onLand) B.onLand(-B.vel.y); p.y = gh; if (B.vel.y < 0) B.vel.y = 0; B.grounded = true; }
  if (ax !== 1) p.setComponent(ax, clamp(p.getComponent(ax), ax === 0 ? WORLD.x0 + 1 : WORLD.z0 + 1, ax === 0 ? WORLD.x1 - 1 : WORLD.z1 - 1)); }
function moveBody(B, dt) { const hits = [], was = B.grounded, x0 = B.pos.x, z0 = B.pos.z; B.grounded = false; const n = Math.max(1, Math.ceil(B.vel.length() * dt / .2)), s = dt / n;
  for (let i = 0; i < n; i++) { axis(B, 0, B.vel.x * s, was, hits); axis(B, 2, B.vel.z * s, was, hits); axis(B, 1, B.vel.y * s, was, hits); }
  if (was && !B.grounded && B.vel.y <= .5 && !(B === P && P.jumpG > 0)) stickDown(B, .3 + Math.hypot(B.pos.x - x0, B.pos.z - z0) * (B.sliding ? 2.6 : 1.6));   /* a slide keeps to the ground on steep hills too */
  return { hits, was }; }
/* Walking, running or sliding down a hill moves a body sideways off the slope faster than it falls, so it used to spend most
   frames a few centimetres in the air: no grip, no sprint, slides cut short, and a camera that hopped. A body that was on the
   ground and is not jumping now keeps its feet on the ground (or on a box top) as long as the ground is within reach below:
   a little more than the slope could drop in the distance it just moved. Anything further down is a real ledge, and it falls. */
function stickDown(B, reach) { const p = B.pos; let top = groundH(p.x, p.z);
  for (const b of boxesNear(p.x, p.z, B.r)) if (p.x + B.r > b.min[0] && p.x - B.r < b.max[0] && p.z + B.r > b.min[2] && p.z - B.r < b.max[2] && b.max[1] <= p.y + .01 && b.max[1] > top) top = b.max[1];
  if (p.y - top > reach || !free(p.x, top + .001, p.z, B.h, B.r)) return; p.y = top + (top > groundH(p.x, p.z) ? .001 : 0); B.vel.y = 0; B.grounded = true; }
function accelerate(B, wx, wz, wishSpeed, accel, dt) { const cur = B.vel.x * wx + B.vel.z * wz, add = wishSpeed - cur; if (add <= 0) return; const a = Math.min(accel * wishSpeed * dt, add); B.vel.x += wx * a; B.vel.z += wz * a; }
function friction(B, f, dt) { const s = Math.hypot(B.vel.x, B.vel.z); if (s < .01) { B.vel.x = B.vel.z = 0; return; } const k = Math.max(0, s - Math.max(s, 2.5) * f * dt) / s; B.vel.x *= k; B.vel.z *= k; }

/* ---------- the pilot ---------- */
const SPAWN = [0, .1, 126];
const P = { pos: V3(), vel: V3(), h: 1.8, r: .35, eye: 1.68, yaw: 0, pitch: 0, roll: 0, grounded: false, canDouble: true, jumpBuf: 0, coyote: 0, sliding: false, slideCd: 0, crouchLatch: false,
  wall: null, lastWall: null, wallCd: 0, mantle: null, hp: 125, hurtT: 9, dead: 0, dip: 0, bob: 0, shake: 0, weapon: 0, ammo: 24, reload: 0, swapT: -1, swapFrom: "carbine", swapTo: 0, nadeT: -1, meleeT: -1, kitT: -1, bloom: 0, shotN: 0, rcP: 0, rcY: 0, rcT: 9, nades: 2, fireCd: 0, kick: 0, spread: 0, charge: 0,
  meter: 0, titan: null, mine: null, onLand(v) { P.dip = clamp(v * .012, 0, .25); } };
const CK = { mode: "off", t: 0, glitch: 0 };   // the cockpit screens: off, dark, boot, on, shut
const K = {}; let mouseDown = false, started = false, panelOpen = false, locked = false, noLock = false;
let runT = 0, runOn = false, runDone = false, hurtFx = 0, coolFx = 0, sayT = 0, clock = 0;
const hs = () => Math.hypot(P.vel.x, P.vel.z);
function nearWall(ax, n) { const p = P.pos, x = p.x - (ax === 0 ? n * .4 : 0), z = p.z - (ax === 2 ? n * .4 : 0);
  for (const b of boxesNear(x, z, P.r)) if (b.max[1] >= p.y + 1.2 && b.min[1] <= p.y + .8 && hitsBox(x, p.y + .5, z, .8, b, P.r)) return b; return null; }
const _down = V3(0, -1, 0);
/* climbing up onto something: the top must be in reach, there must be room to stand on it, and the space above your head
   must be clear. It tries a few depths so thin rails and deep roofs both work. */
function tryMantle(b, dx, dz, vb) { const top = b.max[1], up = top - P.pos.y; if (up < .3 || up > 2.7) return false; if (!free(P.pos.x, P.pos.y + .05, P.pos.z, top + 1.82 - P.pos.y, .3)) return false;
  for (const k of [.75, .55, 1, 1.3]) { const x1 = P.pos.x + dx * k, z1 = P.pos.z + dz * k; if (!free(x1, top + .02, z1, 1.8, .3) || free(x1, top - .2, z1, .15, .2)) continue;
    P.mantle = { t: 0, dur: .15 + up * .075, x0: P.pos.x, y0: P.pos.y, z0: P.pos.z, x1, y1: top + .02, z1, dx, dz, sp: Math.max(4.5, Math.hypot(vb.x, vb.z) * .8) }; P.h = 1.8; P.vel.set(0, 0, 0); P.wall = null; return true; }
  return false; }
/* reach for a ledge in front of you while in the air: no need to bump into the wall first */
function ledgeGrab(dx, dz) { const px = P.pos.x + dx * (P.r + .4), pz = P.pos.z + dz * (P.r + .4); let best = null;
  for (const b of boxesNear(px, pz, .3)) { if (px < b.min[0] - .15 || px > b.max[0] + .15 || pz < b.min[2] - .15 || pz > b.max[2] + .15) continue; const up = b.max[1] - P.pos.y; if (up < .3 || up > 2.7 || b.min[1] > P.pos.y + 1.7) continue; if (!best || b.max[1] > best.max[1]) best = b; }
  return best ? tryMantle(best, dx, dz, P.vel) : false; }
/* catch a wall beside you while in the air, even when you are not quite touching it, and slide flush against it */
function wallSnap() { if (P.wallCd > 0 || P.mantle) return false; for (const ax of [0, 2]) for (const n of [-1, 1]) { const tx0 = ax === 0 ? 0 : 1, tz0 = ax === 0 ? 1 : 0, along = P.vel.x * tx0 + P.vel.z * tz0, away = (ax === 0 ? P.vel.x : P.vel.z) * n; if (Math.abs(along) < 2.2 || away > 2.5) continue;
    const p = P.pos, x = p.x - (ax === 0 ? n * .75 : 0), z = p.z - (ax === 2 ? n * .75 : 0);
    for (const b of boxesNear(x, z, P.r)) { if (!(b.max[1] >= p.y + 1.2 && b.min[1] <= p.y + .8 && hitsBox(x, p.y + .5, z, .8, b, P.r))) continue;
      const same = P.lastWall && P.lastWall.ax === ax && P.lastWall.n === n && Math.abs(P.lastWall.c - p.getComponent(ax)) < .5; if (same) continue;
      const c = n > 0 ? b.max[ax] + P.r + .01 : b.min[ax] - P.r - .01, nx = ax === 0 ? c : p.x, nz = ax === 2 ? c : p.z; if (!free(nx, p.y, nz, P.h)) continue; if (p.y - groundBelow() < .35) return false;
      p.setComponent(ax, c); const sg = Math.sign(along); P.wall = { ax, n, tx: tx0 * sg, tz: tz0 * sg, sp: Math.abs(along), t: 0, miss: 0 }; P.vel.y = clamp(P.vel.y * .6, 1.5, 4.5); return true; } }
  return false; }
function groundBelow() { const t = rayWorld(P.pos.clone().setY(P.pos.y + .1), _down, 50); return P.pos.y + .1 - t; }
function endWall(cd) { const w = P.wall; P.lastWall = { ax: w.ax, n: w.n, c: P.pos.getComponent(w.ax) }; P.wall = null; P.wallCd = cd; }
function respawn() { const ox = B.mp ? (MY.slot > 1 ? 5 : 0) : 0; const north = B.mp && !MY.south, hm = homeOf(north ? "foe" : "you"), tz = north ? -400 : 400, pt0 = POINTS.find((p) => p.sector === Math.min(OP.sector, SECN - 1)) || { x: hm[0], z: hm[1] - tz }; P.pos.set(hm[0] + ox, groundH(hm[0] + ox, hm[1]) + .1, hm[1]); P.vel.set(0, 0, 0); P.yaw = Math.atan2(-(pt0.x - hm[0]), -(pt0.z - hm[1])); P.pitch = 0; P.hp = HP; P.dead = 0; P.mags = { 0: PW[LOAD.weapon] ? PW[LOAD.weapon].mag : 28, 2: PW.pistol.mag }; P.weapon = 0; P.ads = 0; P.adsHeld = false; P.grap = null; P.stimT = 0; P.wall = P.mantle = null; P.sliding = false; P.h = 1.8; P.nades = 2; P.swapT = P.nadeT = P.meleeT = -1; P.ammo = pw().mag; P.reload = 0; P.canDouble = true; P.titan = null; atFill(); }

function useKit() { if (P.dead > 0 || P.seq || !started || MAP.on) return; if (P.grap) { endGrapple(); return; } if (P.kitCd > 0) { snd("ui_deny"); return; } P.kitT = 0; P.kitHit = false;
  if (LOAD.kit === "sonar") { B.sonar = { side: "you", x: P.pos.x, z: P.pos.z, r: 20, until: B.time + 4 }; P.kitCd = 20; P.sonarT = 4; P.sonarN = 0; P.sonarR = 20; snd("kit_sonar"); say("Sonar.", 1); return; }
  if (LOAD.kit === "phase") { { FOOT.set("me", 0); dropPilotAggro(); } P.kitCd = 22; P.phaseT = 2; P.reload = 0; P.charge = 0; coolFx = 1; snd("kit_phase"); say("Phase.", 1); return; }
  if (LOAD.kit === "decoy") { if (DECOYS.length >= 2) { snd("ui_deny"); return; } P.kitCd = DECOYS.length ? 12 : 1; const f = makeFigure(LOAD.side, false, LOAD.paint); scene.add(f.root); const d = Math.max(hs(), 6.5); DECOYS.push({ decoy: true, slot: -1 - DECOYS.length - Math.floor(clock * 10), side: "you", ok: true, on: true, fig: f, pos: P.pos.clone(), chest: V3(), yaw: P.yaw, vx: -Math.sin(P.yaw) * d, vz: -Math.cos(P.yaw) * d, speed: d, grounded: true, h: 1.8, t: 5 }); snd("kit_decoy"); return; }
  if (LOAD.kit === "shield") { P.kitCd = 30; const x = P.pos.x, z = P.pos.z; if (B.mp === "guest") relay("kdome", [Math.round(x * 10) / 10, Math.round(z * 10) / 10]); else addDome("you", x, z, 6, 10); snd("kit_shield_up"); say("Field shield.", 1); return; }
  if (LOAD.kit === "stim") { for (const q of SQUADS) if (q.owner === "you" && !q.dead && q.stand && q.stand.type === "follow" && q.c && Math.hypot(q.c.x - P.pos.x, q.c.z - P.pos.z) < V4.guns.stimRadius) q.stimT = B.time + 3.5; P.stimT = 3.5; P.kitCd = 18; P.hurtT = 99; snd("kit_stim"); say("Stim.", 1); return; }
  aimRay(0); const g = grappleFire(_o, _d, gRay); if (!g) { snd("ui_deny"); say("Nothing within " + GRAPPLE.range + " metres for the line to bite.", 1.5); return; }
  P.grap = g; P.reload = 0; P.charge = 0; snd("kit_grapple_fire"); if (!ROPE.parent) scene.add(ROPE); }
const gRay = (o, d, m) => rayWorld(V3(o.x, o.y, o.z), V3(d.x, d.y, d.z), m), gChest = () => ({ x: P.pos.x, y: P.pos.y + P.h * .6, z: P.pos.z }), _gl = V3();
function endGrapple() { if (!P.grap) return; P.kitCd = P.grap.bit ? grappleCooldown(P.grap) : 2; P.grap = null; ROPE.visible = false; P.canDouble = true; snd("kit_grapple_release"); }
const ROPE = new THREE.Line(new THREE.BufferGeometry().setFromPoints([V3(), V3()]), new THREE.LineBasicMaterial({ color: "#d8d2c0" })); ROPE.frustumCulled = false; ROPE.visible = false;
const DECOYS = [], MARKS = [];
function mark(x, y, z) { let m = MARKS.find((q) => !q.visible); if (!m) { m = new THREE.Mesh(new THREE.OctahedronGeometry(.28 * U), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, .7, .4), depthTest: false, transparent: true, opacity: .9 })); m.renderOrder = 50; scene.add(m); MARKS.push(m); } m.visible = true; m.position.set(x * U, y * U, z * U); }
function stepDecoys(dt) { for (let i = DECOYS.length - 1; i >= 0; i--) { const d = DECOYS[i]; d.t -= dt; const nx = d.pos.x + d.vx * dt, nz = d.pos.z + d.vz * dt; if (freeG(nx, nz, 1.6, .4, .6)) { d.pos.x = nx; d.pos.z = nz; } else { d.vx = d.vz = 0; d.speed = 0; } d.pos.y = groundH(d.pos.x, d.pos.z); d.chest.set(d.pos.x, d.pos.y + 1.1, d.pos.z);
    d.fig.pose(dt, { x: d.pos.x, y: d.pos.y, z: d.pos.z, yaw: d.yaw, pitch: 0, speed: d.speed, grounded: true, sliding: false, crouch: false, wall: 0, dj: 9, vy: 0, dead: false, hidden: false }); if (d.t <= 0 || d.hit) { d.fig.dispose(); DECOYS.splice(i, 1); puff(toU(d.chest), { n: 14, color: "#8fe0f0", hot: 2.4, size: 3, life: .3, vel: () => V3((rnd() - .5) * 60, rnd() * 60, (rnd() - .5) * 60) }); } } }
function stepKit(dt) { P.kitCd = Math.max(0, (P.kitCd || 0) - dt); P.ordCd = Math.max(0, (P.ordCd || 0) - dt); P.phaseT = Math.max(0, (P.phaseT || 0) - dt); if (P.phaseT > 0) coolFx = Math.max(coolFx, .8); stepDecoys(dt);
  for (const m of MARKS) m.visible = false; if (P.sonarT > 0) { P.sonarT -= dt; const pulse = P.sonarT < 2 ? 1 : 0; if (pulse >= P.sonarN) { P.sonarN = pulse + 1; snd("kit_sonar_ping"); ringFx(toU(P.pos).setY(P.pos.y * U + 8), "#ff8a6a", 20 * U, .8); }
    for (const u of GRUNTS) if (u.s.dead < 0) { const q = u.s.root.position; if (Math.hypot(q.x / U - P.pos.x, q.z / U - P.pos.z) < (P.sonarR || 20)) mark(q.x / U, q.y / U + 1.1, q.z / U); } for (const v of VEH) if (v.alive && v.side === "foe" && Math.hypot(v.pos.x - P.pos.x, v.pos.z - P.pos.z) < (P.sonarR || 20)) mark(v.pos.x, groundH(v.pos.x, v.pos.z) + 1.2, v.pos.z); for (const rp of RPS.values()) if (rp.ok && rp.side === "foe" && Math.hypot(rp.pos.x - P.pos.x, rp.pos.z - P.pos.z) < (P.sonarR || 20)) mark(rp.pos.x, rp.pos.y + 1.1, rp.pos.z); for (const t of TITANS) if (t.alive && t.team === "foe" && Math.hypot(t.pos.x - P.pos.x, t.pos.z - P.pos.z) < (P.sonarR || 20)) mark(t.pos.x, t.pos.y + 3, t.pos.z); } for (const t of TITANS) if (t.alive && t.team === "foe" && t.xrayT > 0) mark(t.pos.x, t.pos.y + t.h * .6, t.pos.z); P.stimT = Math.max(0, (P.stimT || 0) - dt); if (P.stimT > 0) P.hurtT = Math.max(P.hurtT, 5);
  if (P.titan && P.titan.cls === "light") { for (const u of GRUNTS) if (u.s.dead < 0 && u.s.moving) { const q = u.s.root.position; if (Math.hypot(q.x / U - P.pos.x, q.z / U - P.pos.z) < 25) mark(q.x / U, q.y / U + 1.1, q.z / U); } for (const rp of RPS.values()) if (rp.ok && rp.side !== "you" && Math.hypot(rp.pos.x - P.pos.x, rp.pos.z - P.pos.z) < 25) mark(rp.pos.x, rp.pos.y + 1.1, rp.pos.z); }   /* Predator Optics */
  const s = hs(); if (s > 13.5) { const ns = Math.min(18, s - (s - 13.5) * .9 * dt); P.vel.x *= ns / s; P.vel.z *= ns / s; }   // above 13.5 the air takes a little back; 18 is the most there is
  const gp = P.grap; if (!gp) return;   /* P114: the swinging tether, see mf/grapple.js */
  if (P.titan || P.dead > 0 || P.mantle || P.seq) { endGrapple(); return; }
  if (P.wall) { if (gp.bit && gp.tb > .3) { endGrapple(); return; } P.wall = null; }   /* swing into a wall and the run takes over */
  const jump = gp.bit && P.jumpBuf > 0; if (jump) P.jumpBuf = 0; cam.getWorldDirection(_gl);
  const ev = grappleForces(gp, P, gChest(), _gl, jump, CFG.gravity, dt, gRay);
  if (ev && ev.startsWith("off:")) { endGrapple(); return; } if (gp.bit) P.sliding = false;
  const c = gChest(), hand = V3(c.x, c.y - .15, c.z).addScaledVector(_r, -.25), hd = grappleHead(gp); ROPE.geometry.setFromPoints([toU(hand), toU(V3(hd.x, hd.y, hd.z))]); ROPE.visible = true; }
function stepPilot(dt) {
  P.jumpBuf -= dt; P.coyote -= dt; P.slideCd -= dt; P.wallCd -= dt; P.hurtT += dt; if (P.dead <= 0) stepKit(dt);
  if (P.dead > 0) { P.dead -= dt; if (P.dead <= 0) { respawn(); if (B.mp === "guest") relay("back", 1); else spend(B.mp && !MY.south ? "foe" : "you", 1); say("You are back at your drop point. Click to take the mouse back.", 3); if (MAP.auto) setMap(false); } return; }
  if (P.hurtT > 4.5 && P.hp < HP) P.hp = Math.min(HP, P.hp + 45 * dt);
  if (P.seq) { stepSeq(dt); if (!P.titan) return; }
  if (P.titan) return stepRide(dt);
  P.jumpG = Math.max(0, (P.jumpG || 0) - dt);
  if (P.mantle) { const m = P.mantle; m.t += dt / m.dur; const k = Math.min(1, m.t);
    P.pos.y = lerp(m.y0, m.y1, Math.min(1, k * 1.7)); const q = clamp((k - .35) / .65, 0, 1); P.pos.x = lerp(m.x0, m.x1, q); P.pos.z = lerp(m.z0, m.z1, q);
    if (k >= 1) { P.mantle = null; P.vel.set(m.dx * m.sp, 0, m.dz * m.sp); } return; }
  const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw), rx = Math.cos(P.yaw), rz = -Math.sin(P.yaw);
  const mz = (K.KeyW ? 1 : 0) - (K.KeyS ? 1 : 0), mx = (K.KeyD ? 1 : 0) - (K.KeyA ? 1 : 0);
  let wx = fx * mz + rx * mx, wz = fz * mz + rz * mx; const wl = Math.hypot(wx, wz); if (wl > 0) { wx /= wl; wz /= wl; }
  const crouchKey = !!K.KeyC; if (!crouchKey) P.crouchLatch = false;

  if (P.wall) {
    const w = P.wall; w.t += dt; P.canDouble = true;
    w.sp = Math.min(Math.max(w.sp, CFG.wallSpeed * .8) + 6 * dt, Math.max(w.sp, CFG.wallSpeed * (P.stimT > 0 ? 1.4 : 1)));
    P.vel.x = w.tx * w.sp; P.vel.z = w.tz * w.sp;
    const late = w.t > CFG.wallTime * .7; P.vel.y = late ? P.vel.y - CFG.gravity * .45 * dt : Math.max(P.vel.y - 9 * dt, 0);
    const b = nearWall(w.ax, w.n); if (b) { w.miss = 0; w.lastB = b; } else w.miss = (w.miss || 0) + dt;
    /* v4: a wall that runs out under you can still be climbed for a moment if you turn in toward it and its top is close */
    const inTo = (fx * -(w.ax === 0 ? w.n : 0) + fz * -(w.ax === 2 ? w.n : 0)) > V4.move.mantleCos; if (inTo && !b && w.lastB && w.miss < V4.move.mantleGrace && w.lastB.max[1] - P.pos.y <= V4.move.mantleUp && tryMantle(w.lastB, w.ax === 0 ? -w.n : 0, w.ax === 2 ? -w.n : 0, P.vel)) return;
    if (b && wl > 0 && wx * -(w.ax === 0 ? w.n : 0) + wz * -(w.ax === 2 ? w.n : 0) > .55 && tryMantle(b, w.ax === 0 ? -w.n : 0, w.ax === 2 ? -w.n : 0, P.vel)) return;
    if (P.jumpBuf > 0) { P.jumpBuf = 0; if (w.ax === 0) P.vel.x += w.n * CFG.wallKick; else P.vel.z += w.n * CFG.wallKick; P.jumpG = .18, P.vel.y = CFG.jump * 1.03; endWall(.15); }
    else if (w.miss > (inTo ? V4.move.mantleGrace : .14) || w.t > CFG.wallTime || P.grounded || (mz < 0)) endWall(.25);
  } else if (P.grounded) {
    P.slideAir = 0; P.canDouble = true; P.lastWall = null; P.coyote = .1;
    if (crouchKey && !P.sliding && !P.crouchLatch) { if (hs() > 5.6) { P.sliding = true; if (P.slideCd <= 0) { const s = hs(), k = (s + CFG.slideBoost) / s; P.vel.x *= k; P.vel.z *= k; P.slideCd = 1.8; } } else P.crouchLatch = true; }
    if (P.sliding && (!crouchKey || hs() < 3.5)) { P.sliding = false; if (crouchKey) P.crouchLatch = true; }
    if (P.jumpBuf > 0) { P.jumpBuf = 0; P.coyote = 0; P.jumpG = .18, P.vel.y = CFG.jump; P.grounded = false; P.sliding = false; }
    else if (P.sliding) { friction(P, .5, dt); accelerate(P, wx, wz, 1.5, 6, dt); { const gx = (groundH(P.pos.x + .5, P.pos.z) - groundH(P.pos.x - .5, P.pos.z)), gz = (groundH(P.pos.x, P.pos.z + .5) - groundH(P.pos.x, P.pos.z - .5)), sl = Math.hypot(gx, gz); if (sl > .05) { const a = CFG.gravity * sl / Math.sqrt(1 + sl * sl) * dt; P.vel.x -= gx / sl * a; P.vel.z -= gz / sl * a; const v = hs(); if (v > 16) { P.vel.x *= 16 / v; P.vel.z *= 16 / v; } } }   /* a slide runs faster down a hill and slows going up one */ if (rnd() < dt * 30) puff(toU(P.pos).setY(P.pos.y * U + 2), { n: 2, color: "#ad9677", dark: true, opacity: .4, size: 4, life: .5, grow: 1.5, drag: 2, vel: () => V3((rnd() - .5) * 20, 8, (rnd() - .5) * 20) }); }
    else { friction(P, 7, dt); accelerate(P, wx, wz, P.crouchLatch && crouchKey ? 3 : (P.ads > .5 ? 3.2 : (K.ShiftLeft || K.ShiftRight) && mz > 0 ? CFG.sprint : CFG.walk) * (P.stimT > 0 ? 1.4 : 1) * (P.weapon === 1 ? atw().mv : 1) * (B.rallyT > B.time && B.rallySide === mySide() ? V4.pacing.rallyMult : 1), 11, dt); }
  } else {
    P.slideAir = (P.slideAir || 0) + dt; if (P.slideAir > .3 || !crouchKey) P.sliding = false;   /* a slide that leaves the ground for a moment over a bump carries on when it lands */
    accelerate(P, wx, wz, CFG.air, 14, dt);
    if (P.jumpBuf > 0) {
      if (P.coyote > 0) { P.jumpBuf = 0; P.coyote = 0; P.jumpG = .18, P.vel.y = CFG.jump; }
      else if (P.canDouble) { P.jumpBuf = 0; P.canDouble = false; P.jumpG = .18, P.vel.y = CFG.jump; if (wl > 0) { const s = hs(); P.vel.x = lerp(P.vel.x, wx * s, .4); P.vel.z = lerp(P.vel.z, wz * s, .4); }
        puff(toU(P.pos), { n: 10, color: "#8fe0f0", hot: 2.6, size: 3, life: .25, vel: () => V3((rnd() - .5) * 40, -40 - rnd() * 60, (rnd() - .5) * 40) }); }
    }
  }
  if (!P.wall) P.vel.y -= CFG.gravity * dt;
  const wantH = P.sliding || (crouchKey && P.crouchLatch && P.grounded) ? 1.0 : 1.8;
  if (wantH < P.h) P.h = wantH; else if (wantH > P.h && free(P.pos.x, P.pos.y, P.pos.z, wantH)) P.h = wantH;

  if (P.grap) grappleRope(P.grap, P, gChest(), dt);
  const vb = P.vel.clone(), { hits, was } = moveBody(P, dt);

  // a wall got in the way while in the air: pull up onto it if the top is in reach, otherwise run along it
  if (!P.grounded && !P.wall && hits.length) {
    for (const hI of hits) { const b = hI.b, up = b.max[1] - P.pos.y, nx = hI.ax === 0 ? hI.n : 0, nz = hI.ax === 2 ? hI.n : 0;
      if (up > .3 && up <= 2.7 && wx * -nx + wz * -nz > .15 && tryMantle(b, -nx, -nz, vb)) return;
      const tx0 = hI.ax === 0 ? 0 : 1, tz0 = hI.ax === 0 ? 1 : 0, along = vb.x * tx0 + vb.z * tz0;
      const same = P.lastWall && P.lastWall.ax === hI.ax && P.lastWall.n === hI.n && Math.abs(P.lastWall.c - P.pos.getComponent(hI.ax)) < .5;
      if (P.wallCd <= 0 && !same && !was && Math.abs(along) > 2.2 && b.max[1] >= P.pos.y + 1.2 && b.min[1] <= P.pos.y + .8 && P.pos.y - groundBelow() > .35) {
        const sg = Math.sign(along); P.wall = { ax: hI.ax, n: hI.n, tx: tx0 * sg, tz: tz0 * sg, sp: Math.abs(along), t: 0, miss: 0 }; P.vel.y = clamp(vb.y * .6, 1.5, 4.5); break; } } }
  if (!P.grounded && !P.wall && !P.mantle && !P.seq) { if (wl > 0 && (wx * fx + wz * fz > .3 || hs() > 2) && ledgeGrab(wx, wz)) return; wallSnap(); }
}

/* ---------- blasts and damage ---------- */
function hurtPilot(n, from) { if (P.dead > 0 || P.titan || P.seq || P.phaseT > 0) return; if (MAP.on && !MAP.auto) { toggleMap(); const ed = $("mapedge"); if (ed) { ed._hitT = performance.now() + 650; ed.classList.remove("hit"); void ed.offsetWidth; ed.classList.add("hit"); } say("Hit. The battle map closed.", 1.5); } if (domeAt(P.pos.x, P.pos.z, "you")) n *= .5; if (B.mp !== "guest" && nearAI("you", P.pos.x, P.pos.z, 20)) n *= .8; /* the Field Commander Aura: a fifth less damage beside your own troops */ snd("pilot_hurt", { gain: clamp(.6 + n / 40, .6, 1.4) }); P.hp -= n; P.hurtT = 0; hurtFx = 1; if (P.hp <= 0) { P.hp = 0; P.dead = 6 + (finalPressure(mySide()) ? V4.pacing.finalRespawnDelay : 0); P.battery = false; P.rodeo = null; if (!B.mp && OP.phase === "retreat" && OP.atk !== "you") refund(2); mouseDown = false; if (B.mp) relay("pdown", 0); if (!MAP.on) { setMap(true, true); if (document.pointerLockElement) document.exitPointerLock(); } } }
function blast(at, radius, o = {}) {   // at in metres
  const p = toU(at); snd("explosion", { pos: xyz(at), gain: clamp(radius / 2.2, .6, 2) }); flash(p.clone().setY(p.y + 12), "#ffb45a", 2500 + radius * 2200, .35);
  puff(p, { n: 26, color: "#fbe6a0", hot: 3, size: 5 + radius, life: .32, drag: 3, vel: () => V3((rnd() - .5) * 90 * radius, rnd() * 70 * radius, (rnd() - .5) * 90 * radius) });
  puff(p, { n: 16, color: "#332a21", dark: true, opacity: .7, size: 9 + radius * 3, life: 2, grow: 2.2, drag: 2, vel: () => V3((rnd() - .5) * 40, 20 + rnd() * 40, (rnd() - .5) * 40) });
  ringFx(p.clone().setY(p.y + .6), "#f2c46a", radius * U * 1.2, .4); if (radius > 1.5) chunksFx(p.clone().setY(p.y + 2), "#5c4c3a", 4, 40 + radius * 8);
  const d = Math.hypot(at.x - P.pos.x, at.z - P.pos.z); if (d < 30) P.shake = Math.max(P.shake, clamp(radius / (d + 2), 0, .6));
  blastUnits(at, radius, victims(o.team), 9999, 70, o.team === "you");
  if (o.team !== "you" && o.pilot && d < radius && Math.abs(at.y - P.pos.y) < radius + 1) hurtPilot(o.pilot * (1 - d / radius * .6));
  if (B.mp && o.team && o.pilot && (o.team === "you" || B.mp === "host")) for (const rp of RPS.values()) { if (!rp.ok || rp.side === o.team) continue; const d2 = Math.hypot(at.x - rp.pos.x, at.z - rp.pos.z); if (d2 < radius && Math.abs(at.y - rp.pos.y) < radius + 1) relay("phit", [rp.slot, Math.round(o.pilot * (1 - d2 / radius * .6)), 0]); }
  for (const t of TITANS) if (t.alive && t.team !== o.team && o.titan && Math.hypot(t.pos.x - at.x, t.pos.z - at.z) < radius + t.r) { hurtTitan(t, o.titan, false, 1, at); if (o.emp && t.remote == null) { t.dash = 0; t.dashT = -2; } }
  destroy(at, radius, o);
}
/* Destruction (mf/destruct.js): a blast breaks walls and digs a crater. Alone, every blast does. In a match the host
   breaks for every blast it sees and a joiner only for its own; each tells the others, and the copy that comes back is let go. */
function destroy(at, radius, o) { if (o.nodest || (B.mp === "guest" && o.team !== "you")) return; blastAt(at.x, at.y, at.z, radius); if (B.mp) send("dest", [0, +at.x.toFixed(2), +at.y.toFixed(2), +at.z.toFixed(2), +radius.toFixed(2)]); }
DEST.onBreak = (at, n) => snd("impact_concrete", { pos: [at.x, at.y, at.z], gain: clamp(.8 + n / 12, .8, 1.6), pitch: .55 });

/* ---------- the battle's units, as the pilot's weapons and the Titans meet them ---------- */
const _o = V3(), _d = V3();
const gruntHit = (o, d, best) => rayUnits(o, d, best, "foe");
const victims = (team) => (team === "you" ? "foe" : team === "foe" ? "you" : null);
/* The pilot's guns, from the outline. dmg is [close, far] and rng is [where it starts to fall, where it reaches the far
   number]. hs multiplies a head shot. spread is from the hip, ads is down the sights. zoom is how far the view closes in. */
const HP = 125;
/* The pilot's arsenal. Every pick weighs two jobs against each other: putting down enemy pilots, and clearing or holding
   off the troops who take points. A pilot has 125 health and a rifle trooper about 84, so damage on its own says little
   about troops. What does the work against them is how many rounds go out, how far they reach, and three numbers here:
   dmg: damage to a pilot near and far, falling off between the two ranges in rng. hs: the head multiplier.
   tro: the multiplier on damage against troops (Titanfall 2 keeps the same separate figure for its grunts).
   pin: seconds a hit pins the trooper's whole squad. A pinned squad counts for under a third on a point and shoots badly.
   role: how good it is, out of five, against pilots and against troops. It is shown on the Pilot tab. */
const PW = { carbine: { name: "Assault Rifle", snd: "ember_ar", mag: 30, cd: 60 / 650, dmg: [25, 18], rng: [30, 60], hs: 1.5, tro: 1, pin: .5, spread: .011, ads: .0007, zoom: .25, reload: 1.5, kick: 1, role: [3, 3], desc: "The middle of the road. Five to the body puts a pilot down, four a trooper, and it holds its damage out to the far side of a point." },
  smg: { name: "SMG", snd: "smg", mag: 40, cd: 60 / 900, dmg: [20, 9], rng: [10, 30], hs: 1.25, tro: 1.45, pin: 1.2, spread: .005, ads: .004, zoom: .14, reload: 1.3, kick: .7, role: [2, 5], desc: "Made for clearing a point. Its rounds tear through troopers, three to drop one, and every hit pins the squad. Against a pilot it needs seven up close and it falls off hard past 10 metres, so you have to stay on them." },
  lmg: { name: "LMG", snd: "anvil", mag: 80, cd: 60 / 600, dmg: [22, 17], rng: [30, 70], hs: 1.3, tro: 1.3, pin: 2, spread: .02, ads: .003, zoom: .2, reload: 3.4, kick: 1.1, role: [2, 5], desc: "An 80-round belt for holding a point from range. Every hit pins the trooper's whole squad for two seconds. Wide from the hip, slow to reload, and six to the body for a pilot." },
  shotgun: { name: "Shotgun", snd: "shotgun", mag: 6, cd: 60 / 85, dmg: [16, 3], rng: [6, 16], max: 18, pellets: 8, hs: 1.2, tro: 1.2, pin: .8, spread: .055, ads: .05, zoom: .1, reload: 2.2, tube: { intro: .35, beat: .5, out: 1.1 }, kick: 3.2, role: [3, 4], desc: "Eight pellets, nothing past 18 metres. The spread walks through a group of troopers in a room, and two shots put a pilot down close in." },
  longrifle: { name: "Marksman Rifle", snd: "warden", mag: 10, cd: 60 / 240, dmg: [55, 46], rng: [40, 90], hs: 1.9, tro: 1.45, pin: 0, spread: .022, ads: .0003, zoom: .5, reload: 1.8, kick: 2.2, role: [4, 3], desc: "Three to the body or one to the head and one more for a pilot. One to the head or two to the body drops any ordinary trooper at any range, but at four shots a second at best, a full squad on a point is still a job." },
  grenadier: { name: "Grenadier", snd: "drumfire", mag: 6, cd: 60 / 110, dmg: [95, 95], rng: [0, 1], hs: 1, tro: 1, pin: 0, spread: .004, ads: .002, zoom: .12, reload: 2.4, tube: { intro: .35, beat: .55, out: 1.1 }, kick: 2.6, lob: 45, role: [2, 4], desc: "Lobs a grenade at 45 metres a second that goes off on what it hits. It clears troopers off a point and hurts turrets, and does 65 to a pilot close by. Hard to land on a pilot who keeps moving." },
  sniper: { name: "Heavy Sniper", snd: "sniper", mag: 5, cd: 60 / 45, dmg: [135, 135], rng: [200, 300], hs: 2, tro: 1.25, pin: 0, spread: .06, ads: .0001, zoom: .68, reload: 2.6, kick: 4.2, role: [5, 2], desc: "One shot to the chest or head puts a pilot down at any range. One to the body drops any ordinary trooper, and a heavy goes down to one in the head or two in the body. It still fires once every second and a half, so a squad on a point outlasts it. Carry something for the troops." },
  pistol: { name: "Sidearm", snd: "pistol", mag: 12, cd: 60 / 360, dmg: [30, 18], rng: [15, 40], hs: 1.5, tro: 1, pin: 0, spread: .006, ads: .002, zoom: .14, reload: 1.1, kick: 1.3, side: true, role: [2, 2], desc: "A steady all-rounder. Five to the body for a pilot, three for a trooper." },
  mpistol: { name: "Machine Pistol", snd: "flicker", mag: 22, cd: 60 / 1100, dmg: [15, 7], rng: [8, 22], hs: 1.2, tro: 1.5, pin: .8, spread: .009, ads: .006, zoom: .1, reload: 1.2, kick: .5, side: true, role: [1, 4], desc: "Fully automatic and very fast. It empties into a squad and drops a trooper in four, and pins them. Poor against a pilot. Pairs with a sniper or a marksman rifle." },
  revolver: { name: "Revolver", snd: "brand", mag: 6, cd: 60 / 110, dmg: [70, 50], rng: [20, 45], hs: 1.6, tro: 1.2, pin: 0, spread: .008, ads: .0015, zoom: .2, reload: 2.4, kick: 3, side: true, role: [4, 2], desc: "Two to the body puts a pilot down, or one to the head and one more. Up close one round drops a rifle trooper. Six rounds and a slow reload. Pairs with an SMG or an LMG, or doubles down with a sniper." } };
/* How each gun handles. All cones are half-angles in radians.
   hip: the cone from the hip standing still. bloom: how much each shot widens it, up to most, and it closes again at
   back a second once you stop for a moment. move: added at a full run, air: added off the ground. ads: the cone down
   the sights. kick: the climb of each shot in degrees, up and to the right (a negative goes left), in order; once the
   pattern runs out its last few shots repeat. Down the sights the pattern is followed exactly; from the hip it is
   softer and a little random. back: how much of the climb the gun settles back by on its own once you stop firing. */
const HANDLING = { lmg: { hip: .03, bloom: .0035, most: .03, rec: .07, move: .02, air: .04, ads: .0028, back: .5, loop: 10, kick: [[.5, .05], [.45, .1], [.42, .14], [.4, .12], [.38, .06], [.36, -.04], [.35, -.12], [.34, -.16], [.33, -.1], [.32, 0], [.32, .1], [.32, .14], [.32, .06], [.32, -.06], [.32, -.12], [.32, -.04]] },
  mpistol: { hip: .02, bloom: .0045, most: .03, rec: .14, move: .006, air: .012, ads: .006, back: .55, loop: 8, kick: [[.35, .3], [.35, -.3], [.38, .34], [.36, -.32], [.36, .28], [.34, -.34], [.34, .3], [.34, -.3]] },
  revolver: { hip: .02, bloom: .015, most: .04, rec: .1, move: .01, air: .02, ads: .0015, back: .7, loop: 2, kick: [[2.4, .3], [2.4, -.25]] },
  carbine: { hip: .022, bloom: .0055, most: .03, rec: .09, move: .014, air: .03, ads: .0012, back: .55, loop: 6, kick: [[.55, .05], [.6, .12], [.55, .18], [.5, .1], [.48, -.04], [.45, -.16], [.42, -.22], [.4, -.12], [.4, .06], [.4, .18], [.38, .12], [.38, -.06], [.38, -.16], [.36, -.08]] },
  smg: { hip: .016, bloom: .0035, most: .024, rec: .12, move: .006, air: .012, ads: .0035, back: .6, loop: 8, kick: [[.3, .22], [.32, -.2], [.3, .26], [.28, -.24], [.3, .18], [.28, -.3], [.26, .2], [.28, -.14], [.26, .26], [.26, -.22], [.25, .14], [.25, -.18]] },
  shotgun: { hip: .055, bloom: .012, most: .024, rec: .08, move: .01, air: .02, ads: .04, back: .7, loop: 2, kick: [[2.6, .35], [2.6, -.4]] },
  longrifle: { hip: .04, bloom: .02, most: .05, rec: .07, move: .03, air: .05, ads: .0003, back: .75, loop: 4, kick: [[1.5, .2], [1.6, -.18], [1.5, .3], [1.6, -.26]] },
  grenadier: { hip: .006, bloom: .006, most: .02, rec: .06, move: .004, air: .01, ads: .003, back: .8, loop: 2, kick: [[1.6, .1], [1.6, -.1]] },
  sniper: { hip: .07, bloom: .035, most: .06, rec: .05, move: .05, air: .08, ads: .0001, back: .8, loop: 2, kick: [[3.4, .5], [3.4, -.45]] },
  pistol: { hip: .014, bloom: .008, most: .03, rec: .12, move: .006, air: .012, ads: .0025, back: .65, loop: 6, kick: [[1, .14], [1.05, -.1], [1, .2], [1.05, -.16], [1, .1], [1.05, -.2]] } };
const KITS = { shield: ["Field Shield", "A dome 6 metres across where you stand, for 10 seconds. Your troopers inside take a third of the damage from anything outside it. For holding a point while your squads take it. 30 seconds to come back."], grapple: ["Grapple Hook", "A 28 metre line that bites and reels you in. The rope never stretches, so speed you carry turns into a swing around what it bit: aim to one side of the anchor to swing that way, round corners and up buildings. Jump just as it bites for a boost; jump later to let go and fly. It lets go on its own once you swing past or over the anchor, or lose sight of it. 6 to 14 seconds to come back."], stim: ["Stim Boost", "40 percent faster for 3.5 seconds, and your health starts coming back at once. 18 seconds to come back."],
  sonar: ["Sonar Pulse", "Two pulses over 4 seconds that show you every enemy within 20 metres through walls, and put their squads on your map. 20 seconds to come back."], phase: ["Phase Shift", "Two seconds out of the world. Nothing can hurt you or see you, and you cannot fire. 22 seconds to come back."], decoy: ["Holo-Decoy", "A copy of you that runs on ahead and draws their fire for 5 seconds, or until it is hit. Two charges, 12 seconds each."] };
const ANTI = { mag: ["Magnetic Grenade Launcher", "Each pull fires two grenades that bend toward a mech inside 28 metres and go off on its hull: 350 each, 420 on a weak point, and a little more into a shield. 200 to a placed asset and 75 to a pilot. Eight in the drum and 24 spare. R reloads."], arc: ["Arc Disruptor Cannon", "A slow ball of lightning. Every mech within 6 metres of it takes 150 a tick, two and a half times that into a shield, and an enemy mech whose shield runs low backs off for a few seconds. It shuts turrets and drones down for 2 seconds, does 200 to a placed asset and 45 to a pilot. Four in the cell and 12 spare."], rail: ["Rail-Charge Rifle", "Hold to charge for 0.85 seconds, then a beam: 650 to a Titan, 975 on a weak point, 250 to a vehicle or placed asset and 125 to a pilot. The charge glows, so a mech that sees it coming may brace. Six in the cell and 18 spare."], seeker: ["Seeker Launcher", "Hold on a Titan, a vehicle or a placed asset for 1.35 seconds to lock. The rocket climbs and drops on the roof: 1,800 to a Titan, 450 to anything else and 150 to a pilot near the blast. A Vortex can catch it, and smoke breaks the lock. One loaded and six spare."] };
const ORD = { frag: ["Frag Grenade", "The all-rounder. Hold G to pull the pin and cook it, let go to throw. It clears the troopers round where it lands and does up to 140 to a pilot. Four seconds from pin to blast, so do not hold it for all four. Dropped in an empty battery slot it does 1,800."], therm: ["Thermite Star", "Throw it on a point and the ground burns 4.5 metres across for 7 seconds. Troopers standing in it last about a second, and a pilot takes 40 a second, so the other side has to pull back off the point or lose what is on it. Stuck to a mech it does 1,100, and stuck high on its face it blinds the pilot for 4 seconds. It does 400 to a placed asset."], arc: ["Arc Grenade", "Goes off the moment it touches anything. Every trooper within 6 metres takes 40 and is pinned for 5 seconds, which nearly stops them taking the point. It also shuts down turrets, beacons and pods for 4 seconds, and stings a pilot for 40. A mech caught in it has its optics scrambled and turns slowly for 4 seconds."], satchel: ["Satchel Charge", "A short throw that waits for you. Press G again to set it off: 160 to pilots, enough to take one out, and 1,400 to a mech. Leave it where a pilot will come and wait for them."] };
const KROLE = { shield: [1, 4], grapple: [4, 1], stim: [4, 2], sonar: [4, 3], phase: [3, 1], decoy: [3, 1] }, OROLE = { frag: [3, 4], therm: [2, 5], arc: [2, 4], satchel: [4, 2] };
/* anti-Titan weapons: what each one carries, how long a reload takes, how much it slows the pilot holding it, and how much
   noise each hit makes. A pilot who keeps hurting mechs gets loud, and a loud pilot gets hunted. */
const ATW = { rail: { mag: 6, res: 18, rl: 2.2, mv: .9, foot: 20 }, seeker: { mag: 1, res: 6, rl: 2.4, mv: .88, foot: 25 }, arc: { mag: 4, res: 12, rl: 2.1, mv: .92, foot: 15 }, mag: { mag: 8, res: 24, rl: 1.9, mv: .95, foot: 15 } };
const atw = () => ATW[LOAD.anti] || ATW.rail;
function atFill() { const w = atw(); P.atMag = w.mag; P.atRes = w.res; P.atRl = 0; }
function atTop(n) { const w = atw(); if (P.atMag == null) atFill(); const was = P.atRes; P.atRes = Math.min(w.res, P.atRes + n); return P.atRes > was; }
const FOOT = new Map();   /* "me" or a player's slot: how loud that pilot has been against mechs */
let critT = 0, lockWarn = 0, lockSent = 0, myBlind = 0, huntT = 0, wasHunted = false;
function footAdd(k, n) { FOOT.set(k, Math.min(120, (FOOT.get(k) || 0) + n)); }
/* every anti-Titan hit pays a little meter and some Command Points, and makes the pilot louder */
function atHit(crit, loud = true) { P.meter = Math.min(100, P.meter + (crit ? 4 : 2.5)); const cp = crit ? 8 : 5, f = loud ? atw().foot : 0;
  if (B.mp === "guest") relay("foot", [f, cp]); else { if (f) footAdd("me", f); credit("you", cp); }
  if (crit) { critT = .3; snd("hit_crit"); markHit(.2); } }
/* the soft spots on a mech: the head and cockpit glass up top, and the battery housing on its back */
function weakHit(t, at, from) { if ((at.y - t.pos.y) / t.h > .78) return true; const fx = -Math.sin(t.yaw), fz = -Math.cos(t.yaw), dx = from.x - t.pos.x, dz = from.z - t.pos.z, l = Math.hypot(dx, dz) || 1; return (dx * fx + dz * fz) / l < -.45; }
/* ---------- v4 Titan rules (Prototype 93) ----------
   Hardened Systems: once a Titan recovers from a dash lock, a snare root or scrambled optics it has 5 s in which the next
   one lasts half as long, so stuns cannot be chained. Anchor takes 1 s to let go of the ground. Snared or dash-locked legs
   spark blue and amber at the ankles, and a snared Titan shows through walls to the side that snared it for 4 s. */
const ccDur = (t, sec) => ((t.hardT || 0) > B.time ? sec * V4.titan.hardenMult : sec);
function titanV4(t, dt) { const cc = t.tetherT > 0 || t.blindT > 0 || (t.dashLockT || 0) > 0; if (t.ccWas && !cc) t.hardT = B.time + V4.titan.hardenSec; t.ccWas = cc; t.dashLockT = (t.dashLockT || 0) - dt; t.xrayT = (t.xrayT || 0) - dt;
  if (t.fortT > 0) t.wasFort = true; else if (t.wasFort) { t.wasFort = false; t.unanchorT = V4.titan.anchorWindup; } t.unanchorT = (t.unanchorT || 0) - dt;
  if ((t.tetherT > 0 || t.dashLockT > 0) && rnd() < dt * 14) { const s = rnd() < .5 ? -1 : 1, yaw = t.yaw || 0, p = toU(V3(t.pos.x + Math.cos(yaw) * s * 1.1, t.pos.y + .4, t.pos.z - Math.sin(yaw) * s * 1.1)); puff(p, { n: 3, color: rnd() < .5 ? "#8fe0f0" : "#ffb060", hot: 3, size: 2, life: .18, vel: () => V3((rnd() - .5) * 60, rnd() * 50, (rnd() - .5) * 60) }); } }
function blindMe(sec) { if (P.titan) sec = ccDur(P.titan, sec); if (!(myBlind > 0)) say("Your optics are scrambled. You turn slowly for a few seconds.", 2.5); myBlind = Math.max(myBlind, sec); snd("ui_scrambled"); }
function blindAI(o, sec) { if (o.remote != null || B.mp === "guest") return; sec = ccDur(o, sec); o.blindT = Math.max(o.blindT || 0, sec); o.slowT = Math.max(o.slowT || 0, sec); }
/* the AI side answers a loud pilot: a squad goes hunting for them and its mechs look for them first */
function huntStep(dt) { for (const [k, v] of FOOT) { const n = v - 5 * dt; if (n > 0) FOOT.set(k, n); else FOOT.delete(k); }
  for (const q of SQUADS) if (q.huntT > 0 && (q.huntT -= dt) <= 0) { q.hunt = false; q.huntOf = null; q.auto = true; q.order = null; }
  if (B.mp === "guest" || (huntT -= dt) > 0) return; huntT = 2; let me = false;
  for (const [k, v] of FOOT) { if (v < 60) continue; const rp = k === "me" ? null : RPS.get(k); if (k === "me" ? P.dead > 0 || P.titan : !rp || !rp.ok) continue; const pos = k === "me" ? P.pos : rp.pos, foe = k === "me" ? "foe" : rp.side === "you" ? "foe" : "you"; if (k === "me") me = true;
    const on = SQUADS.filter((q) => q.hunt && q.huntOf === k && !q.dead); if (on.length) { for (const q of on) q.order = { type: "move", pos: V3(pos.x, 0, pos.z) }; continue; }
    let best = null, bd = 110; for (const q of SQUADS) if (!q.dead && !q.veh && !q.hunt && q.side === foe && q.owner === "foe" && q.c) { const d = Math.hypot(q.c.x - pos.x, q.c.z - pos.z); if (d < bd) { bd = d; best = q; } }
    if (best) { best.hunt = true; best.huntOf = k; best.huntT = 25; best.auto = false; best.order = { type: "move", pos: V3(pos.x, 0, pos.z) }; } }
  if (me && !wasHunted) say("You have been loud against their mechs. They are sending troops after you.", 3); wasHunted = me; }
/* Gemini v4.1 weapon numbers (Prototype 93, the only tuning since Prototype 106) */
patchTable(PW, { longrifle: { mag: 12 }, carbine: { pin: .8 }, shotgun: { dmg: [16, 4], max: 24 }, revolver: { hs: 2 },
  sniper: { desc: "Full scope (held a third of a second) or a head shot does 135 and puts a pilot down at any range. From the hip or half way up the sights the body shot is 105. One to the body still drops any ordinary trooper. It fires once every second and a half." } });
const sniperDmg = (w, dm) => (w === PW.sniper && (P.adsT || 0) < V4.guns.sniperAdsSec ? dm * V4.guns.sniperHip / V4.guns.sniperAds : dm);
const dmgAt = (w, d) => (P.campDmg || 1) * (w.max && d > w.max ? 0 : lerp(w.dmg[0], w.dmg[1], clamp((d - w.rng[0]) / (w.rng[1] - w.rng[0]), 0, 1)));
/* The Pilot tab's two bars and the real numbers behind them. Shots are worked out from the gun's own figures. */
const TROOP_HP = 84, HEAVY_HP = 280, bar5 = (n) => "<i>" + "&#9632;".repeat(n) + "<s>" + "&#9632;".repeat(5 - n) + "</s></i>";
function roleBars(r, big) { if (!r) return ""; return `<div class="roles${big ? " big" : ""}"><span><b>Against pilots</b>${bar5(Math.round(r[0]))}</span><span><b>Against troops</b>${bar5(Math.round(r[1]))}</span></div>`; }
/* picture cards for the Pilot tab: the item itself, its name, and two small bars for how it does against pilots and troops */
const BLANK = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
const ANTIG = { mag: "maglauncher", arc: "arccannon", rail: "charge", seeker: "seeker" };
const gunIcon = (k) => iconOf("g:" + k, () => gunProp(k, gunMat)), itemIcon = (k) => iconOf("h:" + k, () => heldProp(k), { w: 84, h: 72, yaw: -.7, pitch: .55 });
const pips = (n) => `<s>${[1, 2, 3, 4, 5].map((i) => `<u class="${i <= Math.round(n) ? "on" : ""}"></u>`).join("")}</s>`;
const miniRole = (r) => (r ? `<i class="mr"><em>Pilots</em>${pips(r[0])}<em>Troops</em>${pips(r[1])}</i>` : "");
const gc = (attr, k, name, img, on, r, small) => `<button data-${attr}="${k}" data-gfocus="${attr}" class="gc ${on ? "on" : ""}${small ? " sm" : ""}"><span class="gi">${img ? `<img src="${img}" draggable="false">` : ""}</span><b>${name}</b>${miniRole(r)}</button>`;
// the Titan tab's pictures: the gun or the module as it sits on your mech, and drawn signs for the cores and kits
const hpKey = (slot, k) => "tp:" + BYF[LOAD.side][LOAD.chassis] + slot + k;
function hpIcon(slot, k) { if (slot === "x" || slot === "kit") return signOf(k, slot === "x" ? "#f6c868" : "#8fe0f0"); const cls = LOAD.chassis, mech = BYF[LOAD.side][cls];
  return iconLater(hpKey(slot, k), () => { const r = makeRig("you", { cls, mech, lo: fixLoadout(cls, { ...LOAD.tlo[cls], [slot]: k }), accent: LOAD.paint }), o = slot === "prim" ? r.gun : r.mods[slot]; if (!o) return null; o.removeFromParent(); o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); return o; }, slot === "prim" ? {} : { w: 84, h: 72, yaw: -.7, pitch: .35 }); }
function gunCard(w) { if (!w) return ""; const near = w.dmg[0] * (w.pellets || 1), far = w.dmg[1] * (w.pellets || 1), sp = (n) => Math.max(1, Math.ceil(HP / n)), st = (n) => Math.max(1, Math.ceil(TROOP_HP / (n * (w.tro || 1)))), rpm = Math.round(60 / w.cd);
  const tro = w.tro || 1, n1 = (hp, d) => Math.max(1, Math.ceil(hp / (d * tro))), tline = (a, b, hp) => { const s = n1(hp, a), f = n1(hp, b), h = w.pellets ? 0 : n1(hp, w.dmg[0] * w.hs); return s + (f !== s ? " to " + f : "") + " body" + (h && h < s ? " · " + h + " head" : ""); };
  const lob = !!w.lob, facts = lob ? [["Rate", rpm + " a minute"], ["Rounds", w.mag], ["Reload", w.tube ? w.tube.beat + " s a round" : w.reload + " s"], ["Troopers", "clears a group where it lands"], ["Pilots", "65 close to the blast"]] : [["Damage", w.pellets ? w.pellets + " × " + w.dmg[0] : w.dmg[0] + (w.dmg[1] !== w.dmg[0] ? " to " + w.dmg[1] : "")], ["Rate", rpm + " a minute"], ["Rounds", w.mag], ["Reload", w.tube ? w.tube.beat + " s a round" : w.reload + " s"], ["Pilot", sp(near) + (sp(far) !== sp(near) ? " to " + sp(far) : "") + (sp(near) === 1 ? " shot" : " shots")], ["Trooper", tline(near, far, TROOP_HP)], ["Heavy", tline(near, far, HEAVY_HP)]];
  if (w.pin) facts.push(["Pins squad", w.pin + " s a hit"]); return roleBars(w.role) + `<div class="facts">${facts.map(([k, v]) => `<span><em>${k}</em>${v}</span>`).join("")}</div><p class="note">${w.desc}</p>`; }
function loadRole() { const p = PW[LOAD.weapon] && !PW[LOAD.weapon].side ? PW[LOAD.weapon] : PW.carbine, s = PW[sideK()], o = OROLE[LOAD.ord] || [3, 3], k = KROLE[LOAD.kit] || [3, 3]; return [0, 1].map((i) => clamp(p.role[i] * .5 + s.role[i] * .2 + o[i] * .15 + k[i] * .15, 1, 5)); }
const sideK = () => (PW[LOAD.sidearm] && PW[LOAD.sidearm].side ? LOAD.sidearm : "pistol"), pw = () => (P.weapon === 2 ? PW[sideK()] : PW[LOAD.weapon] && !PW[LOAD.weapon].side ? PW[LOAD.weapon] : PW.carbine);
/* Mechs on the outline's scale. Hull is in bars of 2,500. No shield of its own: that will come from batteries. At no hull a
   mech is doomed: it gets one last bar of 2,500 and can still fight, and its pilot can get out (press B) before it goes.
   Damage written for the old scale (a hull of 500) is multiplied by TS on the way in; the outline's own numbers are passed raw. */
const TS = 20, BAR = 2500;
const MECHS = {
  kestrel: { name: "Kestrel", cls: "light", fac: "Core Directorate", hull: 7500, speed: 8.5, dash: 3, dashCd: 5, h: 5, eye: 4.55, mag: 6, wpn: "Gauss Rail-Carbine", keys: ["Designator", "Aegis", "Thruster"], desc: "The Directorate's scout. Three bars, three dashes, the fastest legs. Its rail-carbine does 450 a shot, or up to 1,400 if you hold the trigger a second before letting go. Q is a dart that does 600 and marks a mech so everything hurts it a fifth more, E a buckler that soaks 1,500 for a moment, F three seconds in the air on thrusters, and X the Orbital Lock Core: up to three targets in view take 3,500 each from above." },
  centurion: { name: "Centurion", cls: "medium", fac: "Core Directorate", hull: 10000, speed: 7, dash: 2, dashCd: 6.5, h: 5.8, eye: 5.3, mag: 24, wpn: "Autocannon", keys: ["Salvo", "Wall", "Pulse"], desc: "The Directorate's line mech. Four bars of hull, two dashes, a 30 mm autocannon. Q is a salvo of eight tracking missiles, E a Vortex Wall that turns fire aside for 6 seconds, F a sensor pulse out to 40 metres, and X the Salvo Core once it has charged." },
  bastion: { name: "Bastion", cls: "heavy", fac: "Core Directorate", hull: 12500, speed: 5.5, dash: 1, dashCd: 8, h: 6.3, eye: 5.8, mag: 120, wpn: "Rotary Vulcan", keys: ["Mortar", "Gun-shield", "Fortify"], desc: "The Directorate's anchor. Five bars, one dash, slow. Its Vulcan spins up the longer you hold it, 140 a round from a belt of 120. Q lobs a concussion mortar that does 1,100 and shoves mechs back, E puts a 3,500 shield on the gun for 6 seconds and slows you, F digs in for 5 seconds (a quarter less damage, faster spin, no moving), and X is the Aegis Overdrive Core: a full shield for you and cover for troops within 15 metres." },
  jackal: { name: "Jackal", cls: "light", fac: "Frontier Coalition", hull: 7500, speed: 8.5, dash: 3, dashCd: 5, h: 5, eye: 4.55, mag: 5, wpn: "Scrap Flak-Shotgun", keys: ["Arc wave", "Phase dash", "Jammer"], desc: "The Coalition's flanker. Three bars, three dashes, fast. Its flak-shotgun does up to 900 close in and little past 40 metres. Q is an arc wave that strips the shields off mechs in front of you, E a 15 metre blink, F a jammer that blinds enemy turrets and pods within 30 metres for 6 seconds, and X the Overclock Core: dashes back at once and twice as fast, and a melee of 1,400, for 8 seconds." },
  nomad: { name: "Nomad", cls: "medium", fac: "Frontier Coalition", hull: 10000, speed: 7, dash: 2, dashCd: 6.5, h: 5.8, eye: 5.3, mag: 30, wpn: "Plasma Repeater", keys: ["Mines", "Siphon", "Rearm"], desc: "The Coalition's skirmisher, built on a working frame. Four bars of hull, two dashes, a plasma repeater that fires in threes and bites harder into shields and turrets. Q throws three EMP mines, E is a claw that pulls the shield off an enemy mech and onto yours, F makes your dashes and mines ready again at once, and X is the Arc Storm Core, a burst 25 metres across." },
  furnace: { name: "Furnace", cls: "heavy", fac: "Frontier Coalition", hull: 12500, speed: 5.5, dash: 1, dashCd: 8, h: 6.3, eye: 5.8, mag: 4, wpn: "Slag Launcher", keys: ["Canister", "Plating", "Slag wall"], desc: "The Coalition's siege frame. Five bars, one dash, slow. Its launcher lobs slag that does 1,100 where it lands and leaves a fire that burns 1,200 more. Q sets down a gas canister (two at a time) that slag turns into a wide fire, E raises furnace plating that soaks 3,000 and scorches mechs pressed against it, F sends a line of fire 30 metres ahead, and X is the Meltdown Core: 4,500 to mechs close by and burning ground after." } };
const BYF = { machine: { light: "kestrel", medium: "centurion", heavy: "bastion" }, militia: { light: "jackal", medium: "nomad", heavy: "furnace" } };
if (!BYF.machine[LOAD.chassis]) LOAD.chassis = "medium";
LOAD.tlo = LOAD.tlo || {}; for (const c in CHASSIS) LOAD.tlo[c] = fixLoadout(c, LOAD.tlo[c]);   // your loadout for each chassis, kept apart so switching frames keeps what you built
const loOf = (t) => t.lo || (t.lo = fixLoadout(t.cls || "medium"));   // the frame you bring: light, medium or heavy
const mechOf = (fac, cls = LOAD.chassis) => MECHS[BYF[fac === "militia" ? "militia" : "machine"][cls] || BYF.machine.medium];
B.hooks = { dmgNum: (p, n, ref, head) => dmgNum(p.x, p.y + .6, p.z, n, ref, head ? "crit" : "hull"), feedTitan: (t) => { if (t.remote != null) relay("tbat", [t.remote]); else installBattery(t); }, uplinks: () => TITANS.filter((t) => t.alive && t.doom <= 0 && t.cls === "medium").map((t) => ({ side: t.team, x: t.pos.x, z: t.pos.z })), pilot: () => ({ ok: P.dead <= 0 && !P.titan && !P.seq && !(P.phaseT > 0), alive: P.dead <= 0, dead: P.dead, pos: V3(P.pos.x, P.pos.y + P.h * .6, P.pos.z), at: P.pos, speed: hs(), grounded: P.grounded, titan: !!P.titan, tcls: P.titan ? P.titan.cls : null }),
  titans: () => { for (const t of TITANS) t.piloted = t === P.titan; return TITANS; }, hurtPilot: (n) => hurtPilot(n), net: (k, d) => send(k, d), hurtRemote: (slot, n) => { if (slot < 0) { const d = DECOYS.find((q) => q.slot === slot); if (d) d.hit = true; return; } relay("phit", [slot, Math.round(n), 0]); }, rpilots: () => (B.mp ? [...RPS.values(), ...DECOYS] : DECOYS), pilots: () => { const L = P.dead <= 0 ? [{ key: "you", side: "you", x: P.pos.x, z: P.pos.z }] : []; if (!(P.phaseT > 0) || !L.length) {} else L.length = 0; if (B.mp) for (const rp of RPS.values()) if (rp.ok || rp.inTitan) L.push({ key: keyOf(rp.slot), side: rp.side, x: rp.pos.x, z: rp.pos.z }); return L; }, attackers: () => (B.mp ? Math.max(1, Math.ceil((1 + RPS.size) / 2)) : 1),
  healPilot: (n) => { if (P.dead > 0) return false; const now = performance.now(); if (now - (P.crateAt || 0) > 4000 && atTop(99)) { P.crateAt = now; say("The crate topped up your anti-Titan rounds.", 2); snd("ui_resupply"); } if (P.hp >= HP) return false; P.hp = Math.min(HP, P.hp + n); return true; }, hurtTitan: (t, n) => hurtTitan(t, n), fire: (x, z, r, sec, dps, side) => addFire(x, z, r, sec, dps, side), blast: (at, r, o) => blast(at, r, o), onKill: (n) => { DMN.killT = .35; snd("kill_trooper"); P.meter = Math.min(100, P.meter + (n >= 15 ? 5 : 2)); }, emp: (x, z, r, side) => { for (const t of TITANS) if (t.alive && t.team !== side && t.remote == null && Math.hypot(t.pos.x - x, t.pos.z - z) < r + t.r) { t.shield = 0; t.dash = 0; t.dashT = -2; if (t === P.titan) say("EMP. Your shield is gone and your dashes are down.", 2.5); } }, retreatOver: (d) => { if (d === "you" && P.dead <= 0) { P.meter = Math.min(100, P.meter + 10); say("You made the next line. 50 Command Points and a tenth on your meter.", 3.5); } }, assetWait: () => P.campAssets || 1, cpRate: () => P.campRate || 1, battery: () => { if (P.battery || P.dead > 0) return false; P.battery = true; atTop(atw().mag); say("You have a battery. Carry it to a friendly mech and press E. Your launcher took a charge from it too.", 3.5); return true; }, deployed: () => { MST.deploys++; }, onCap: (p) => { MST.caps++; if (P.dead <= 0 && Math.hypot(P.pos.x - p.x, P.pos.z - p.z) < 12) P.meter = Math.min(100, P.meter + 15); },
  shotSnd: (q, atPilot, hit) => { snd("grunt_shot", { pos: [q.x / U, q.y / U + 1.4, q.z / U] }); if (atPilot && !hit && rnd() < .6) snd("flyby", { pos: [P.pos.x + (rnd() - .5) * 5, P.pos.y + 1.5, P.pos.z + (rnd() - .5) * 5], delay: .02 + rnd() * .05 }); }, say: (t, sec) => say(t, sec) };

/* ---------- Titans ---------- */
const TITANS = [], DROPS = [], LATER = [], ROCKETS = [], HUSKS = []; let foeCalled = false;
const later = (t, fn) => LATER.push({ t, fn });
const approach = (v, to, r) => (Math.abs(to - v) <= r ? to : v + Math.sign(to - v) * r);
const ease = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
function makeTitan(team, x, z, yaw, kit = null) {
  const myF = (B.fac && B.fac.you) || LOAD.side, fac = team === "you" ? myF : myF === "militia" ? "machine" : "militia";   // each side is one faction, and the two sides are opposite
  const cls = kit && BYF.machine[kit.chassis] ? kit.chassis : team === "you" ? LOAD.chassis : ["medium", "medium", "heavy", "light"][Math.floor(rnd() * 4)], mech = BYF[fac][cls], ch = { ...MECHS[mech], ...CHASSIS[cls] }, lo = kit ? fixLoadout(cls, kit.tlo) : team === "you" ? LOAD.tlo[cls] : fixLoadout(cls, BUILDS[cls][Math.floor(rnd() * BUILDS[cls].length)]), rig = makeRig(team, { cls, mech, lo, ...(team === "you" ? { accent: kit ? kit.paint : LOAD.paint } : {}) }); scene.add(rig.root);
  const t = { team, rig, mech, batt: true, smoke: 0, smokeT: 0, pos: V3(x, .05, z), vel: V3(), yaw, r: cls === "heavy" ? 1.7 : cls === "light" ? 1.3 : 1.5, h: ch.h, eye: ch.eye, ward: 0, wardT: 0, markT: 0, drT: 0, fortT: 0, ocT: 0, hoverT: 0, spin: 0, chg: 0, cans: 2, shield: 0, hull: ch.hull, hullMax: ch.hull, speed: ch.speed, dashMax: ch.dash, shieldT: 9, hitT: 9, alive: true, doom: 0, doomed: false, vortex: 0, vortexCd: 0, pulseCd: 0, core: 0, coreT: 0, ammo: PRIM[lo.prim].mag, reload: 0, cls, lo, plate: 0, locks: 0, lockT: 0, slowT: 0, tetherT: 0, smartT: 0, coaxT: 1, vmode: "close", fireCd: 0, dash: ch.dash, dashT: 0, dashing: 0, grounded: true,
    cd: 2 + rnd(), rk: 4 + rnd() * 4, think: 0, flow: null, strafe: 1, strafeT: 0, walk: 0, kneel: 0, kneelTo: 0, hatch: 0, hatchTo: 0, aimYaw: 0, aimPitch: 0, recoil: 0, punch: 0, punchCd: 0, busy: false, land: 1, step: cls === "heavy" ? 1.9 : 1.7, lagY: 0 };
  if (lo.kit === "turbo") { t.dashMax++; t.dash++; } if (lo.kit === "overcore") t.core = .2;
  if (team === "you" && P.campCore) t.core = Math.max(t.core, P.campCore); TITANS.push(t); return t;
}
// a point given in the Titan's own frame (metres, forward is -z), out in the yard
function titanPoint(t, lx, ly, lz) { const s = Math.sin(t.yaw), c = Math.cos(t.yaw); return V3(t.pos.x + lx * c + lz * s, t.pos.y + ly, t.pos.z - lx * s + lz * c); }
const chestY = (t) => TITAN.CHEST - TITAN.KNEEL * t.kneel;
const seatPt = (t) => titanPoint(t, 0, chestY(t) + .05, .1), hatchPt = (t) => titanPoint(t, 0, chestY(t) + .2, -2.8);
function placeTitan(t, dt) {
  t.kneel = approach(t.kneel, t.kneelTo, dt * 1.5); t.hatch = approach(t.hatch, t.hatchTo, dt * 2.4); t.recoil = Math.max(0, t.recoil - dt * 6); t.land = Math.max(0, t.land - dt * 1.1); if (t.punch > 0) t.punch -= dt; t.punchCd -= dt;
  const fwd = -t.vel.x * Math.sin(t.yaw) - t.vel.z * Math.cos(t.yaw), sp = Math.hypot(t.vel.x, t.vel.z);
  t.lagY = Math.max(0, (t.lagY || 0) - dt * (2 + t.lagY * 4)); t.rig.root.position.set(t.pos.x * U, (t.pos.y - t.lagY) * U, t.pos.z * U); t.rig.root.rotation.y = t.yaw; t.rig.root.visible = t !== P.titan || MAP.on;
  t.rig.pose(dt, { speed: sp * (fwd < -.5 ? -1 : 1), kneel: Math.max(t.kneel, ease(t.land) * .7), hatch: t.hatch, aimYaw: t.aimYaw, aimPitch: t.aimPitch, recoil: t.recoil, punch: t.punch > 0 ? Math.sin(clamp(1 - t.punch / .45, 0, 1) * Math.PI) : 0, limp: t.doom > 0 || t.doomed, reload: t.reload > 0 ? clamp(1 - t.reload / 2.2, 0, 1) : -1, rk: t.rk, ecd: t.vortexCd });
}
const muzzleOf = (t) => t.rig.muzzle.getWorldPosition(V3());
function hurtTitan(t, n, raw = false, shMul = 1, from = null) { if (!t.alive || t.doom > 0) return; let dmg = raw ? n : n * TS; if (t.markT > 0) dmg *= 1.2; if (t.paintT > B.time) dmg *= V4.cards.paint;   /* v4: painted by an Anti-Armor Team */
  if (from && t.cls === "heavy" && ((from.x - t.pos.x) * -Math.sin(t.yaw) + (from.z - t.pos.z) * -Math.cos(t.yaw)) > 0) dmg *= .75;   /* Reactive Bulkhead: a blast in front of a Siege frame does a quarter less */
  if (t.plate) dmg *= 1 - .06 * t.plate; if (t.remote != null) { pendHit(t.pos.x, t.pos.y + t.h * .8, t.pos.z, dmg, t, critT > 0 ? "crit" : "hull"); relay("thit", [t.remote, Math.round(dmg)]); snd("titan_hit", { pos: [t.pos.x, t.pos.y + t.h * .6, t.pos.z], gain: clamp(.45 + dmg / 1200, .45, 1.3) }); return; }
  if (t.vortex > 0) dmg *= .25; if (t.fortT > 0 || t.drT > 0) dmg *= .75; if (t.ward > 0) { const w = Math.min(t.ward, dmg); t.ward -= w; dmg -= w; if (dmg <= 0) { snd("shield_hit", { pos: [t.pos.x, t.pos.y + t.h * .6, t.pos.z], gain: .8, pitch: 1.4 }); return; } } t.shieldT = 0; t.hitT = 0; const s = Math.min(t.shield, dmg * shMul); if (t !== P.titan) pendHit(t.pos.x, t.pos.y + t.h * .8, t.pos.z, s / shMul + (dmg - s / shMul), t, s > 0 ? "shield" : critT > 0 ? "crit" : "hull"); snd(s > 0 ? "shield_hit" : "titan_hit", { pos: [t.pos.x, t.pos.y + t.h * .6, t.pos.z], gain: clamp(.45 + dmg / 1200, .45, 1.3) }); t.shield -= s; t.hull -= dmg - s / shMul; if (t === P.titan) { hurtFx = Math.max(hurtFx, s > 0 ? 0 : .6); if (s > 0) coolFx = 1; P.shake = Math.max(P.shake, .12 + dmg * .0002); CK.glitch = .18; }
  if (t.hull <= 0 && !t.doomed) { t.doomed = true; t.hull = BAR; if (t === P.titan && loOf(t).kit === "eject") later(0, () => { if (P.titan !== t) return; throwClear(t); P.vel.y = 28; P.phaseT = 2.5; t.doom = 1.6; t.hatchTo = 1; say("Auto-eject. You are clear and unseen for a moment.", 2.5); }); else if (t === P.titan) say("Your mech is doomed. It has one bar left. Fight on, or press B to get out.", 4); else say(t.team === "you" ? "A friendly mech is doomed." : "Their mech is doomed. Finish it.", 3); }
  else if (t.hull <= 0) { t.hull = 0; t.doom = 2.6; t.hatchTo = 1; if (t === P.titan || (P.seq && P.seq.T === t)) { throwClear(t); say("Your mech is gone. You have been thrown clear.", 3); } else say(t.team === "you" ? "A friendly mech is going up." : "Their mech is going up.", 3); } }
/* ---------- the three layers ----------
   Layer A is the open ground and the wide lanes, where mechs rule and count extra on a point. Layer B is the roofed halls
   and blockhouses: a mech cannot go in (it is put back out of the doorway), and a mech counts nothing on a roofed point.
   Layer C is the high routes, 5 metres and more up the roofs and walls: a pilot up there is above a mech's sightline, so the
   machine's mechs cannot see or shoot them, and a pilot who drops onto an enemy mech from above lands on it and rides. */
function hallGuard(t) { crushCover(t); const H = PLAN && PLAN.halls; if (!H) return; for (const [x0, z0, x1, z1, top] of H) { if (t.pos.y > top - .6) continue; const r = t.r + .2;
  if (t.pos.x > x0 - r && t.pos.x < x1 + r && t.pos.z > z0 - r && t.pos.z < z1 + r) { const dl = t.pos.x - (x0 - r), dr = x1 + r - t.pos.x, dn = t.pos.z - (z0 - r), df = z1 + r - t.pos.z, m = Math.min(dl, dr, dn, df);
    if (m === dl) { t.pos.x = x0 - r; t.vel.x = Math.min(0, t.vel.x); } else if (m === dr) { t.pos.x = x1 + r; t.vel.x = Math.max(0, t.vel.x); } else if (m === dn) { t.pos.z = z0 - r; t.vel.z = Math.min(0, t.vel.z); } else { t.pos.z = z1 + r; t.vel.z = Math.max(0, t.vel.z); }
    if (t === P.titan && !(t.hallSaid > 0)) { t.hallSaid = 6; say("A mech cannot get inside a roofed building. Troops and pilots can.", 2.5); } } } t.hallSaid = (t.hallSaid || 0) - 1 / 60; }
// a mech that walks into low cover knocks it down (never the walls of a roofed point); whoever runs the mech decides, and tells the rest
function crushCover(t) { if (t.remote != null || (B.mp === "guest" && t !== P.titan) || Math.hypot(t.vel.x, t.vel.z) < 1.2) return; const n = crushAt(t.pos.x, t.pos.y, t.pos.z, t.r, t.h, t.vel.x, t.vel.z);
  if (n && B.mp) send("dest", [1, +t.pos.x.toFixed(2), +t.pos.y.toFixed(2), +t.pos.z.toFixed(2), +t.r.toFixed(2), +t.h.toFixed(2), +t.vel.x.toFixed(2), +t.vel.z.toFixed(2)]); }
// how far a pilot stands above the ground under them, in metres
const pilotLift = () => P.pos.y - groundH(P.pos.x, P.pos.z);
// Layer C: can this mech's eye see a pilot there? Not when the pilot is 5 metres or more up and the look would be steeper than about 17 degrees
const aboveSight = (t, x, y, z) => { const up = y - (t.pos.y + t.eye), d = Math.hypot(x - t.pos.x, z - t.pos.z); return y - groundH(x, z) >= 5 && up > 0 && up / Math.max(d, .1) > .3; };
// dropping onto an enemy mech from above: you land on its back and start pulling the battery
function dropRodeo() { if (P.titan || P.seq || P.rodeo || P.dead > 0 || P.vel.y > -2 || P.grounded) return; for (const T of TITANS) { if (!T.alive || T.doom > 0 || T.team === "you" || T.busy) continue;
  const top = T.pos.y + T.h; if (Math.hypot(P.pos.x - T.pos.x, P.pos.z - T.pos.z) < T.r + .7 && P.pos.y > top - .8 && P.pos.y < top + 1.6) { startRodeo(T); say("You came down on its back.", 2); return; } } }
function stepTitans(dt) { stepRodeo(dt); stepFires(dt); dropRodeo();
  for (let i = SNARES.length - 1; i >= 0; i--) { const s = SNARES[i]; s.t -= dt; s.mesh.rotation.y += dt * 3; const o = TITANS.find((q) => q.alive && q.team !== s.team && q.remote == null && Math.hypot(q.pos.x - s.x, q.pos.z - s.z) < 6 + q.r);
    if (o || s.t <= 0) { scene.remove(s.mesh); SNARES.splice(i, 1); if (o) { o.tetherT = ccDur(o, 4); o.xrayT = V4.titan.tetherMark; ringFx(toU(V3(s.x, groundH(s.x, s.z) + .5, s.z)), "#ffb060", 6 * U, .6); snd("shield_hit", { pos: [s.x, 1, s.z], pitch: .5, gain: 1.3 }); if (o === P.titan) say("A snare has you. Your legs are held for 4 seconds.", 2.5); else say("Snared.", 1.5); } } }
  for (let i = LATER.length - 1; i >= 0; i--) { const l = LATER[i]; l.t -= dt; if (l.t <= 0) { LATER.splice(i, 1); l.fn(); } }
  for (let i = DROPS.length - 1; i >= 0; i--) { const D = DROPS[i]; D.t += dt; const gy = groundH(D.x, D.z), k = Math.min(1, D.t / D.dur), y = lerp(gy + 150, gy + 2.5, k * k); D.pod.position.set(D.x * U, y * U, D.z * U);
    if (D.mk) { const s = 1 + .07 * Math.sin(D.t * 10); D.mk.ring.scale.set(s, 1, s); D.mk.arrow.position.y = (10 + Math.sin(D.t * 6) * 1.5) * U; D.mk.arrow.rotation.y += dt * 2.5; }
    if (rnd() < dt * 60) puff(V3(D.x * U, (y + 4) * U, D.z * U), { n: 5, color: "#ffb060", hot: 3, size: 6, life: .5, drag: 1, vel: () => V3((rnd() - .5) * 30, 60 + rnd() * 80, (rnd() - .5) * 30) });
    if (k >= 1) { DROPS.splice(i, 1); scene.remove(D.pod); if (D.mk) scene.remove(D.mk.g); snd("titanfall", { pos: [D.x, 1, D.z] }); const at = V3(D.x, gy + .05, D.z); if (D.ghost) { const p = toU(at); flareFx(p, "#ffb060", 9, 1.1); ringFx(p.clone().setY(p.y + 1), "#f2c46a", 11 * U, .7); chunksFx(p.clone().setY(p.y + 3), "#5c4c3a", 8, 70); continue; } const t = makeTitan(D.team, D.x, D.z, D.yaw); t.pos.y = gy + .05; placeTitan(t, .016); if (D.team === "you") P.mine = t;
      const p = toU(at); flareFx(p, "#ffb060", 9, 1.1); ringFx(p.clone().setY(p.y + 1), "#f2c46a", 11 * U, .7); chunksFx(p.clone().setY(p.y + 3), "#5c4c3a", 8, 70);
      puff(p, { n: 40, color: "#ad9677", dark: true, opacity: .5, size: 8, life: 2.6, grow: 2.2, drag: 1.4, vel: () => { const a = rnd() * 6.28; return V3(Math.cos(a) * (60 + rnd() * 90), 8 + rnd() * 30, Math.sin(a) * (60 + rnd() * 90)); } });
      const d = Math.hypot(D.x - P.pos.x, D.z - P.pos.z); P.shake = Math.max(P.shake, clamp(9 / (d + 4), 0, .9));
      blastUnits(at, 4.5, victims(D.team), 9999, 220, D.team === "you");
      for (const o of TITANS) if (o !== t && o.alive && Math.hypot(o.pos.x - D.x, o.pos.z - D.z) < 4.5) hurtTitan(o, 180);
      if (D.team !== "you" && d < 4.5 && !P.titan) hurtPilot(100);
      say(D.team === "you" ? "Your Titan is down and standing by. Walk up to it and press E to climb in." : "The Opposition's Titan has landed.", 4); } }
  // rockets in flight: they climb out of the pod, then turn onto what they were sent at
  for (let i = ROCKETS.length - 1; i >= 0; i--) { const r = ROCKETS[i]; r.t += dt; _d.copy(r.tgt).sub(r.pos); const dist = _d.length(); _d.divideScalar(dist || 1); r.vel.lerp(_d.clone().multiplyScalar(38), clamp(dt * (2 + r.t * 9), 0, 1));
    const step = r.vel.length() * dt, dir = r.vel.clone().normalize(), hitW = rayWorld(r.pos, dir, step + .2) < step + .2; r.pos.addScaledVector(r.vel, dt); r.mesh.position.set(r.pos.x * U, r.pos.y * U, r.pos.z * U); r.mesh.lookAt(r.mesh.position.clone().add(dir));
    puff(toU(r.pos), { n: 2, color: "#8f8a80", dark: true, opacity: .45, size: 5, life: .9, grow: 1.8, drag: 2, vel: () => V3((rnd() - .5) * 8, 4, (rnd() - .5) * 8) });
    if (hitW || dist < 1.4 || r.t > 4) { scene.remove(r.mesh); ROCKETS.splice(i, 1); blast(r.pos, 1.9, r.ghost ? {} : { team: r.team, titan: r.dmg || 10, pilot: 24 }); } }
  for (let i = TITANS.length - 1; i >= 0; i--) { const t = TITANS[i]; if (t.remote != null) { stepPuppet(t, dt); continue; }
    if (t.doom > 0) { t.doom -= dt; t.vel.set(0, t.vel.y, 0); if (rnd() < dt * 12) { const q = toU(t.pos).add(V3((rnd() - .5) * 30, (1 + rnd() * 4) * U, (rnd() - .5) * 30)); puff(q, { n: 8, color: "#ff9a3c", hot: 3, size: 5, life: .4, vel: () => V3((rnd() - .5) * 50, 40 + rnd() * 50, (rnd() - .5) * 50) }); flash(q, "#ff8a3a", 1200, .15); }
      placeTitan(t, dt);
      if (t.doom <= 0) { t.alive = false; if (OP.ai && t.team === OP.atk) spend(OP.atk, (V4.pacing.soloTitan)); blast(V3(t.pos.x, t.pos.y + 2.5, t.pos.z), 5, { team: t.team, titan: 60, pilot: 60 }); chunksFx(toU(t.pos).setY(t.pos.y * U + 60), "#34373a", 8, 90); t.rig.wreck(); HUSKS.push(t.rig); TITANS.splice(i, 1); if (t.team === "you") { P.mine = null; P.meter = 0; } checkDone(); }
      continue; }
    t.shieldT += dt; t.hitT += dt; t.blindT = (t.blindT || 0) - dt; t.fleeT = (t.fleeT || 0) - dt; t.threatT = (t.threatT || 0) - dt; t.reactCd = (t.reactCd || 0) - dt; t.vortex = Math.max(0, t.vortex - dt); t.vortexCd = Math.max(0, t.vortexCd - dt); t.pulseCd = Math.max(0, t.pulseCd - dt); t.core = Math.min(1, t.core + dt / 75); if (t.wall) t.wall.visible = t.vortex > 0;
    t.fireCd -= dt; t.rk -= dt; if (t.reload > 0) { t.reload -= dt; if (t.reload <= 0) t.ammo = PRIM[loOf(t).prim].mag; } t.slowT -= dt; t.tetherT -= dt; titanV4(t, dt); t.smartT -= dt; if ((t.lockT -= dt) <= 0) t.locks = 0; if (loOf(t).kit === "coax") coaxStep(t, dt); if (!t.smokeGot && t.core >= .25) { t.smokeGot = true; t.smoke = loOf(t).kit === "smoke" ? 2 : 1; if (t === P.titan) say("Electric smoke is ready. C sets it off, and it throws off anyone riding you.", 3.5); } if (t.smokeT > 0) smokeStep(t, dt); t.markT -= dt; t.drT -= dt; t.ocT -= dt; if (t.wardT > 0) { t.wardT -= dt; if (t.wardT <= 0) t.ward = 0; } t.spinT = (t.spinT || 0) - dt; if (t.spinT <= 0) t.spin = Math.max(0, t.spin - dt * .8); if (t.scorchT > 0) { t.scorchT -= dt; const fx = -Math.sin(t.yaw), fz = -Math.cos(t.yaw); for (const o of TITANS) if (o.alive && o.team !== t.team && Math.hypot(o.pos.x - t.pos.x - fx * 3, o.pos.z - t.pos.z - fz * 3) < 4.5) { if (o.remote == null) hurtTitan(o, 400 * dt, true); else if (rnd() < dt * 4) hurtTitan(o, 100, true); } }
    if (t.dash < t.dashMax) { t.dashT += dt; if (t.dashT > CHASSIS[t.cls].dashCd / (t.ocT > 0 ? 2 : 1)) { t.dash++; t.dashT = 0; } }
    if (t !== P.titan && !t.busy) stepTitanAI(t, dt); else if (t.busy && t !== P.titan) { friction(t, 5, dt); t.vel.y -= 22 * dt; moveBody(t, dt); hallGuard(t); t.aimYaw = approach(t.aimYaw, 0, dt * 2); t.aimPitch = approach(t.aimPitch, 0, dt * 2); }
    placeTitan(t, dt);
  }
}
// the rocket pod: six rockets, one after another
function fireRockets(t, at, n = 8, dmg = 10) { if (n === 8) t.rk = t === P.titan ? 12 : 12 + rnd() * 4; for (let i = 0; i < n; i++) later(i * .09, () => { if (!t.alive || t.doom > 0) return; const from = t.rig.pod.getWorldPosition(V3()).divideScalar(U), aim = at.clone().sub(from).normalize();
  const m = fxLayer(new THREE.Mesh(new THREE.BoxGeometry(3, 3, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 2, .8) }))); scene.add(m);
  ROCKETS.push({ pos: from, vel: aim.multiplyScalar(14).add(V3((rnd() - .5) * 6, 9 + rnd() * 4, (rnd() - .5) * 6)), tgt: at.clone().add(V3((rnd() - .5) * 2.4, (rnd() - .5) * 1, (rnd() - .5) * 2.4)), team: t.team, t: 0, mesh: m, dmg }); if (B.mp) { const q = ROCKETS[ROCKETS.length - 1].tgt; relay("tfx", [1, r2(from.x), r2(from.y), r2(from.z), r2(q.x), r2(q.y), r2(q.z)], false); }
  snd("rocket", t === P.titan ? undefined : { pos: xyz(from) }); flash(toU(from), "#ffb060", 1800, .12); puff(toU(from), { n: 8, color: "#c7cbc8", dark: true, opacity: .5, size: 8, life: 1.2, grow: 2, drag: 2, vel: () => V3((rnd() - .5) * 30, 10 + rnd() * 20, (rnd() - .5) * 30) }); if (t === P.titan) P.shake = Math.max(P.shake, .08); }); }
// the fist: whatever stands in front of it is hit hard
function doPunch(t, yaw) { if (t.punchCd > 0) return; t.punch = .45; t.punchCd = 1.3; if (B.mp) relay("tfx", [2]); later(.17, () => { if (!t.alive || t.doom > 0) return; const fx = -Math.sin(yaw), fz = -Math.cos(yaw), at = V3(t.pos.x + fx * 3, t.pos.y + 3.4, t.pos.z + fz * 3); let hit = false;
  for (const o of TITANS) if (o !== t && o.alive && o.team !== t.team) { const dx = o.pos.x - t.pos.x, dz = o.pos.z - t.pos.z, d = Math.hypot(dx, dz); if (d < 4.8 && (dx * fx + dz * fz) / (d || 1) > .3) { hurtTitan(o, t.ocT > 0 ? 1400 : 2200, true); o.vel.x += fx * 9; o.vel.z += fz * 9; hit = true; } }
  blastUnits(at, 3.2, victims(t.team), 9999, 110, t.team === "you"); hit = true;
  if (t.team !== "you" && !P.titan && !P.seq && Math.hypot(P.pos.x - at.x, P.pos.z - at.z) < 3 && Math.abs(P.pos.y - t.pos.y) < 5) { hurtPilot(80); hit = true; }
  if (hit) { const p = toU(at); flash(p, "#ffd28a", 4000, .2); puff(p, { n: 22, color: "#ffe9b0", hot: 3, size: 5, life: .3, vel: () => V3((rnd() - .5) * 160, (rnd() - .3) * 120, (rnd() - .5) * 160) }); ringFx(p, "#f2c46a", 60, .3); P.shake = Math.max(P.shake, t === P.titan ? .5 : .25); } }); }
/* A mech the machine is driving uses its own hardpoints. Its defensive kit goes up when it is being hit, its ordnance goes at
   an enemy mech (or a pilot, for a Recon) in reach, and with a full core and an enemy mech within 20 metres it lets the core go. */
function aiDefend(t) { const e = loOf(t).e, fx = -Math.sin(t.yaw), fz = -Math.cos(t.yaw); t.vortexCd = DEFE[e].cd + 4;
  if (e === "buckler" || e === "furnace" || e === "gunshield") { t.ward = e === "buckler" ? 1500 : e === "furnace" ? 3000 : 3500; t.wardT = e === "buckler" ? 2.5 : 5; if (e === "furnace") t.scorchT = 5; }
  else if (e === "vortex") t.vortex = 6; else if (e === "anchor") t.fortT = 5; else if (e === "vtol") t.hoverT = 3; else if (e === "sonar") { t.rk = 0; t.dash = t.dashMax; }
  else if (e === "pwall") { if (B.mp !== "guest") addDome(t.team, t.pos.x + fx * 6, t.pos.z + fz * 6, 8, 6); }
  else if (e === "phase") { const s = rnd() < .5 ? -1 : 1, o = V3(t.pos.x, t.pos.y + 2.5, t.pos.z), dx = -fz * s, dz = fx * s, d = Math.max(0, Math.min(12, rayWorld(o, V3(dx, 0, dz), 14) - 2)); flash(toU(o), "#b8a0ff", 3000, .2); t.pos.x += dx * d; t.pos.z += dz * d; } }
function aiOrdnance(t, o, d, mine) { const q = loOf(t).q, at = V3(o.pos.x, o.pos.y + (o.h ? o.h * .6 : 1), o.pos.z), isT = !!o.h; t.rk = ORDQ[q].cd + 3 + rnd() * 4;
  if (q === "salvo" && isT) fireRockets(t, at); else if (q === "salvo") fireRockets(t, at, 8, 6);
  else if (q === "arcwave" && d < 30) { if (isT && o.remote == null) { o.shield = 0; o.slowT = 2.5; } ringFx(toU(V3(t.pos.x, t.pos.y + 1, t.pos.z)), "#9fd8ff", 30 * U, .6); if (mine) say("An arc wave took your shield.", 2); }
  else if (q === "tether" && isT && o.remote == null && d < 35) { o.tetherT = ccDur(o, 3.5); o.xrayT = V4.titan.tetherMark; if (mine) say("A snare has you. Your legs are held.", 2); }
  else if (q === "cluster") { for (let i = 0; i < 5; i++) later(.4 + i * .1, () => { const p = V3(at.x + (rnd() - .5) * 7, 0, at.z + (rnd() - .5) * 7); p.y = groundH(p.x, p.z) + .4; blast(p, 1.8, { team: t.team, titan: 8, pilot: 50 }); }); }
  else if (q === "laser" && isT) { const m = muzzleOf(t); tracer(m, toU(at), "#ff5a3a", 30000, 4); hurtTitan(o, 1200, true); }
  else if (q === "siphon" && isT && o.shield > 0 && o.remote == null) { const n = Math.min(1500, o.shield); o.shield -= n; t.shield = Math.min(BAR, t.shield + n); tracer(muzzleOf(t), toU(at), "#8fe0f0", 4000, 2.4); if (mine) say("Their claw pulled your shield away.", 2); }
  else if (q === "gas" || q === "power" && d > 25) { if (B.mp !== "guest") addFire(o.pos.x, o.pos.z, 4, 4, 400, t.team); blast(V3(o.pos.x, o.pos.y + .5, o.pos.z), 3, { team: t.team, pilot: 60 }); }
  else if (q === "power") { if (isT) { hurtTitan(o, 1000, true); knock(o, (o.pos.x - t.pos.x) / (d || 1) * 12, (o.pos.z - t.pos.z) / (d || 1) * 12); } blast(V3(t.pos.x - Math.sin(t.yaw) * 6, t.pos.y + 2, t.pos.z - Math.cos(t.yaw) * 6), 6, { team: t.team, pilot: 110 }); }
  else if (q === "smokeb" && B.mp !== "guest") { for (let i = 1; i <= 3; i++) { const k = i / 4, x = t.pos.x + (o.pos.x - t.pos.x) * k, z = t.pos.z + (o.pos.z - t.pos.z) * k; addSmoke(t.team, x, z, 6, 12); puff(toU(V3(x, groundH(x, z) + 1, z)), { n: 24, color: "#9a9a94", dark: true, opacity: .7, size: 16, life: 4, grow: 2.4, drag: 1.2, vel: () => V3((rnd() - .5) * 40, 6 + rnd() * 16, (rnd() - .5) * 40) }); } } }
function aiAbility(t, dt) { if (t.vortexCd <= 0 && t.hitT < .6) aiDefend(t);
  /* it sees a rail glow or hears a seeker lock: a Recon side-steps, anything else puts up its defence */
  if (t.threatT > 0 && t.reactCd <= 0 && t.doom <= 0) { t.reactCd = 6 + rnd() * 3; if (t.cls === "light" && t.threatAt) { const dx = t.pos.x - t.threatAt.x, dz = t.pos.z - t.threatAt.z, l = Math.hypot(dx, dz) || 1, sg = rnd() < .5 ? -1 : 1; knock(t, -dz / l * 14 * sg, dx / l * 14 * sg); snd("thump", { pos: [t.pos.x, t.pos.y + 1, t.pos.z], pitch: 1.4 }); } else if (t.vortexCd <= 0) aiDefend(t); }
  t.abT = (t.abT == null ? 4 + rnd() * 4 : t.abT) - dt; if (t.abT > 0) return; const o = TITANS.find((q) => q.team !== t.team && q.alive && q.doom <= 0), d = o ? Math.hypot(o.pos.x - t.pos.x, o.pos.z - t.pos.z) : 1e9, mine = o === P.titan;
  const pl = t.team !== "you" && !P.titan && P.dead <= 0 && !P.seq && !aboveSight(t, P.pos.x, P.pos.y + 1, P.pos.z) ? Math.hypot(P.pos.x - t.pos.x, P.pos.z - t.pos.z) : 1e9;
  if (!o && pl > 40) { t.abT = 2; return; } t.abT = 3 + rnd() * 3;
  if (o && t.core >= 1 && d < (AIROLE[t.cls] || AIROLE.medium).opt + 8) { t.core = 0; const c = toU(V3(t.pos.x, t.pos.y + 2, t.pos.z)); flash(c, "#ffd0a0", 8000, .5); ringFx(c, "#ffb060", 20 * U, .8); snd("charge_fire", { pos: [t.pos.x, t.pos.y + 3, t.pos.z], pitch: .5, gain: 1.5 }); hurtTitan(o, 2500, true); if (loOf(t).x === "upgrade") { t.shield = BAR; t.plate = Math.min(3, t.plate + 1); } if (mine) say("Their " + MECHS[t.mech].name + " let its " + CORES[loOf(t).x].name + " go.", 2.5); return; }
  if (t.rk > 0) return; if (o && d < 45 && !(t.cls === "light" && pl < 30)) aiOrdnance(t, o, d, mine); else if (pl < 40) aiOrdnance(t, { pos: P.pos, alive: true }, pl, false); }
/* how the machine's mechs fire each primary: rounds in a burst, the gap between them, the wait after, and what a round that
   lands does to a mech (on the outline's scale). The rest of a round's effect on troops and pilots is the same blast for all. */
const AIW = { rail: { n: 1, gap: 0, cd: 2.8, td: 800 }, flak: { n: 1, gap: 0, cd: 1.7, td: (d) => (d < 20 ? 700 : d < 40 ? 300 : 80) }, arcrep: { n: 6, gap: .08, cd: 2.2, td: 90, sh: 1.5 },
  auto: { n: 3, gap: .13, cd: 2.4, td: 220 }, tracker: { n: 2, gap: .4, cd: 2.6, td: 320, lock: true }, splitter: { n: 4, gap: .12, cd: 2.5, td: 180 },
  slag: { n: 1, gap: 0, cd: 2.9, td: 900, fire: true }, vulcan: { n: 8, gap: .07, cd: 2.8, td: 100 }, howitzer: { n: 1, gap: 0, cd: 3.3, td: 900, knock: true } };
// the spot a machine's mech wants to be at when it cannot see what it is after: null to hunt as before
function aiPost(t, R) { if (t.team === "you") return null; const ls = liveSector(), pts = POINTS.filter((p) => p.sector === ls); if (!pts.length) return null;
  if (R.anchor) { let best = null, bd = 1e9; for (const p of pts) { const d = Math.hypot(p.x - t.pos.x, p.z - t.pos.z); if (d < bd) { bd = d; best = p; } } return best ? V3(best.x, 0, best.z) : null; }
  if (R.escort) { const side = t.team === OP.atk ? OP.atk : t.team; let best = null, bd = 1e9; for (const q of SQUADS) if (!q.dead && !q.veh && q.side === side) { for (const p of pts) { const d = Math.hypot(q.c.x - p.x, q.c.z - p.z); if (d < bd) { bd = d; best = q; } } } if (best) { const p = pts.reduce((a, b) => (Math.hypot(a.x - best.c.x, a.z - best.c.z) < Math.hypot(b.x - best.c.x, b.z - best.c.z) ? a : b)), dx = best.c.x - p.x, dz = best.c.z - p.z, l = Math.hypot(dx, dz) || 1; return V3(best.c.x + dx / l * 8, 0, best.c.z + dz / l * 8); } }
  return null; }
function stepTitanAI(t, dt) { aiAbility(t, dt);
  const chest = V3(t.pos.x, t.pos.y + t.h * .7, t.pos.z);
  // what it shoots at: the other side's Titan first, then the pilot or the nearest grunt it can see
  let tgt = null, kind = null; const foe = TITANS.find((o) => o.team !== t.team && o.alive && o.doom <= 0);
  const sees = (q) => { _d.copy(q).sub(chest); const d = _d.length(); _d.divideScalar(d); return d < 75 && rayWorld(chest, _d, d) >= d - .01 ? d : -1; };
  const R = AIROLE[t.cls] || AIROLE.medium, pd = t.team !== "you" && !P.titan && P.dead <= 0 && !P.seq ? Math.hypot(P.pos.x - t.pos.x, P.pos.z - t.pos.z) : 1e9;
  const high = aboveSight(t, P.pos.x, P.pos.y + 1, P.pos.z); if ((R.pilots > .8 && pd < 50 || (FOOT.get("me") || 0) >= 60 && pd < 70) && !high) { tgt = V3(P.pos.x, P.pos.y + 1, P.pos.z); kind = "pilot"; }   // a Recon goes for the pilot on foot first
  else if (foe) { tgt = V3(foe.pos.x, foe.pos.y + foe.h * .6, foe.pos.z); kind = foe; }
  else { const e = nearestEnemy(t.team, chest, R.max); if (e && e.kind !== "titan" && !((e.kind === "pilot" || e.kind === "rpilot") && aboveSight(t, e.pos.x, e.pos.y, e.pos.z))) { tgt = e.pos.clone(); kind = e.kind === "pilot" ? "pilot" : e.ref; } }
  const d = tgt ? sees(tgt) : -1, los = d > 0;
  let wx = 0, wz = 0;
  if (t.team !== "you" && tgt) {   // the Opposition's Titan hunts; yours holds where it stands
    // where it wants to stand: a Siege holds the live point nearest it, a Vanguard walks behind its own troops, a Recon hunts
    const home = t.fleeT > 0 ? homeOf(t.team) : null, post = home ? V3(home[0], 0, home[1]) : !los ? aiPost(t, R) : null, goal = post || tgt; t.think -= dt; if (t.think <= 0 || !t.flow || t.goalK !== (post ? 1 : 0)) { t.think = .7; t.goalK = post ? 1 : 0; t.flow = flowTo(goal.x, goal.z); }
    if (post) { if (Math.hypot(post.x - t.pos.x, post.z - t.pos.z) > (R.anchor ? 8 : 10)) [wx, wz] = flowDir(t.flow, t.pos.x, t.pos.z); }
    else if (!los || d > R.opt + 12) [wx, wz] = flowDir(t.flow, t.pos.x, t.pos.z);
    else { t.strafeT -= dt; if (t.strafeT <= 0) { t.strafeT = 3 + rnd() * 3; t.strafe = rnd() < .5 ? -1 : 1; } const ux = (tgt.x - t.pos.x) / d, uz = (tgt.z - t.pos.z) / d, inK = d > R.opt && !R.anchor ? .5 : d < R.min ? -.8 : 0, sw = .6 + R.flank * .4; wx = -uz * t.strafe * sw + ux * inK; wz = ux * t.strafe * sw + uz * inK; const l = Math.hypot(wx, wz) || 1; wx /= l; wz /= l; }
  }
  if (t.fortT > 0 || t.tetherT > 0 || t.unanchorT > 0) wx = wz = 0; friction(t, 3, dt); if (wx || wz) accelerate(t, wx, wz, 4.4 * t.speed / 6.5, 2.2, dt); t.vel.y -= 22 * dt; if (t.hoverT > 0) { t.hoverT -= dt; t.vel.y = t.hoverT > 2.3 ? 8 : Math.max(t.vel.y, 0); } moveBody(t, dt); hallGuard(t);
  const face = los ? Math.atan2(-(tgt.x - t.pos.x), -(tgt.z - t.pos.z)) : (wx || wz) ? Math.atan2(-wx, -wz) : t.yaw, legs = (wx || wz) && los ? Math.atan2(-wx, -wz) : face;
  const tr = t.slowT > 0 || t.blindT > 0 ? .5 : 1.5; t.yaw += clamp(angD(t.yaw, Math.abs(angD(legs, face)) < 1 ? legs : face), -tr * dt, tr * dt);
  t.aimYaw = los ? clamp(angD(t.yaw, face), -1.1, 1.1) : approach(t.aimYaw, 0, dt * 2); t.aimPitch = los ? clamp(Math.atan2(tgt.y - chest.y, d), -.6, .6) : approach(t.aimPitch, 0, dt * 2);
  t.cd -= dt; const onTgt = los && Math.abs(angD(t.yaw + t.aimYaw, face)) < .25;
  if (onTgt && kind && kind.alive && d < 4.6) doPunch(t, face);
    if (onTgt && t.cd <= 0 && d < R.max + 15) { const W = AIW[loOf(t).prim] || AIW.auto; t.cd = W.cd + rnd() * .8; const who = kind;
    for (let i = 0; i < W.n; i++) later(i * W.gap, () => { if (!t.alive || t.doom > 0 || t.busy) return; t.recoil = 1; const mz = muzzleOf(t); snd("cannon", { pos: [mz.x / U, mz.y / U, mz.z / U] }); flash(mz, "#ffc477", 2600, .1);
      let end;
      if (who === "pilot") { const hit = !P.titan && !P.seq && !aboveSight(t, P.pos.x, P.pos.y + 1, P.pos.z) && rnd() < .2 * clamp(1 - hs() / 15, .15, 1) * (P.grounded ? 1 : .55) * (t.blindT > 0 ? .4 : 1); end = hit ? V3(P.pos.x, P.pos.y + .2, P.pos.z) : V3(P.pos.x + (rnd() - .5) * 7, Math.max(0, P.pos.y), P.pos.z + (rnd() - .5) * 7); blast(end, 2, { team: t.team, pilot: hit ? 45 : 22 }); }
      else if (who && who.veh) { end = V3(who.pos.x, 1, who.pos.z); if (rnd() < .8) damage(who, 45, mz); blast(end, 1.5, {}); }
      else if (who && who.s) { const q = who.s.root.position; end = V3(q.x / U, q.y / U + .3, q.z / U); if (i === 0 && rnd() < .85) blast(end, 2.2, { team: t.team, pilot: 60 }); else blast(end.add(V3((rnd() - .5) * 3, 0, (rnd() - .5) * 3)), 1.4, {}); }
      else if (who && who.alive) { end = V3(who.pos.x + (rnd() - .5) * 2, who.pos.y + who.h * (.3 + rnd() * .5), who.pos.z + (rnd() - .5) * 2); if (rnd() < (t.blindT > 0 ? .35 : .75)) { hurtTitan(who, typeof W.td === "function" ? W.td(d) : W.td, true, W.sh || 1); if (W.lock) { who.locks = Math.min(3, (who.locks || 0) + 1); who.lockT = 8; } if (W.knock && who.remote == null) knock(who, (who.pos.x - t.pos.x) / d * 6, (who.pos.z - t.pos.z) / d * 6); } blast(end, 1.3, {}); }
      if (end && W.fire && B.mp !== "guest" && i === 0) addFire(end.x, end.z, 3, 3, 400, t.team);
      if (end) tracer(mz, toU(end), "#ffb070", 9000, 1.5); }); }
}
/* Where a Titan is coming down: a ring on the ground in the caller's colour, a faint glow inside it, a thin beam up to the
   sky and an arrow over the ring pointing down. It is there from the call to the landing, so friends get out of the way and
   foes know what is coming. The shapes and colours are made once and shared by every drop. */
const DZ = { ring: new THREE.RingGeometry(3.9 * U, 5.1 * U, 24, 1).rotateX(-Math.PI / 2), disc: new THREE.CircleGeometry(3.9 * U, 24).rotateX(-Math.PI / 2), arrow: new THREE.ConeGeometry(2.2 * U, 4 * U, 4).rotateX(Math.PI), beam: new THREE.BoxGeometry(.3 * U, 1, .3 * U), mats: {} };
const dzMat = (col, o) => DZ.mats[col + o] || (DZ.mats[col + o] = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: o, depthWrite: false, side: THREE.DoubleSide, fog: false }));
function dropMark(team, x, z) { const col = team === "you" ? "#5ec8ff" : "#ff5a3c", gy = groundH(x, z), g = new THREE.Group(); g.position.set(x * U, (gy + .4) * U, z * U);
  const ring = new THREE.Mesh(DZ.ring, dzMat(col, .85)), disc = new THREE.Mesh(DZ.disc, dzMat(col, .22)), arrow = new THREE.Mesh(DZ.arrow, dzMat(col, 1)), beam = new THREE.Mesh(DZ.beam, dzMat(col, .22));
  beam.scale.y = 70 * U; beam.position.y = 35 * U; arrow.position.y = 10 * U; for (const m of [ring, disc, arrow, beam]) m.renderOrder = 3; g.add(ring, disc, arrow, beam); scene.add(g); return { g, ring, arrow }; }
function callTitan(team, x, z, yaw) { const pod = new THREE.Group(), body = new THREE.Mesh(new THREE.BoxGeometry(3.2 * U, 5 * U, 3.2 * U), new THREE.MeshToonMaterial({ color: "#332a21" })), fire = new THREE.Mesh(new THREE.BoxGeometry(2.4 * U, 9 * U, 2.4 * U), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 2, .7) }));
  fire.position.y = 7 * U; pod.add(body, fire); pod.position.set(x * U, 150 * U, z * U); scene.add(pod); DROPS.push({ team, x, z, yaw, t: 0, dur: 2.4, pod, mk: dropMark(team, x, z) }); }
function tryCallTitan() {
  if (PLAN && PLAN.indoor) { say("No mech can come down through the deck. This fight is on foot.", 2.5); return; } if (P.mine || DROPS.some((D) => D.team === "you" && !D.ghost)) return; if (P.meter < 100) { say("Your Titan is not ready yet. The meter fills over time and with every grunt you put down.", 2.5); return; }
  cam.getWorldDirection(_d); _o.copy(P.pos).setY(P.pos.y + P.eye); const t = rayWorld(_o, _d, 60), at = _o.clone().addScaledVector(_d, t);
  if (t >= 60 || at.y > groundH(at.x, at.z) + .7 || !freeG(at.x, at.z, 5.9, 1.7, .55) || rayWorld(V3(at.x, groundH(at.x, at.z) + 6.5, at.z), V3(0, 1, 0), 100, false) < 100) { say("Your Titan needs open ground under open sky. Aim at a clear patch within 60 metres.", 3); return; }
  P.meter = 0; { const yw = Math.atan2(-(P.pos.x - at.x), -(P.pos.z - at.z)); callTitan("you", at.x, at.z, yw); MST.titans++; if (B.mp) relay("tdrop", [r2(at.x), r2(at.z), r2(yw)]); } say("Titanfall is on its way. Stand clear.", 2.4);
}
function callFoe() { foeCalled = true; if (PLAN && PLAN.indoor) return; let best = null, bd = 0; for (const [x, z] of [[0, -120], [0, -80], [20, -22], [-10, 8], [22, 16], [-36, -8], [10, 24], [100, 0], [-60, -30], [0, 80]]) { if (!freeG(x, z, 5.9, 1.8, .55)) continue; const d = Math.hypot(x - P.pos.x, z - P.pos.z); if (d > bd) { bd = d; best = [x, z]; } }
  if (!best) return; callTitan("foe", best[0], best[1], 0); say("The Opposition is dropping a Titan of its own.", 3.5); }

/* ---------- getting in and out: the pilot really goes in through the chest ----------
   In: the Titan kneels and lifts its hatch, the pilot jumps to the opening, drops into the seat and turns to face out,
   the hatch comes down and it goes dark, then the screens come on one by one and the Titan stands.
   Out: the screens go dark, the Titan kneels, the hatch lifts, and the pilot climbs out and down in front of it. */
function startEnter(t) { if (P.seq || t.busy || t.land > .1) return; P.seq = { kind: "in", t: 0, T: t, p0: V3(P.pos.x, P.pos.y + P.eye, P.pos.z), yaw0: P.yaw, pitch0: P.pitch }; t.busy = true; t.kneelTo = 1; P.vel.set(0, 0, 0); P.wall = P.mantle = null; P.sliding = false; mouseDown = false; say(""); }
function startExit() { const t = P.titan; if (!t || P.seq) return; P.seq = { kind: "out", t: 0, T: t }; t.busy = true; t.kneelTo = 1; t.vel.set(0, t.vel.y, 0); mouseDown = false; CK.mode = "shut"; CK.t = 0; }
function exitSpot(t) { for (const a of [0, .7, -.7, Math.PI / 2, -Math.PI / 2, Math.PI]) { const x = t.pos.x - Math.sin(t.yaw + a) * 3.8, z = t.pos.z - Math.cos(t.yaw + a) * 3.8; if (free(x, groundH(x, z) + .1, z, 1.8)) return V3(x, groundH(x, z) + .1, z); } return V3(t.pos.x, t.pos.y + t.h + .2, t.pos.z); }
function throwClear(t) { P.seq = null; P.titan = null; t.busy = false; CK.mode = "off"; P.pos.set(t.pos.x, t.pos.y + t.h + .3, t.pos.z); P.vel.set(-Math.sin(P.yaw) * 4, 18, -Math.cos(P.yaw) * 4); P.canDouble = true; P.h = 1.8; P.grounded = false;
  chunksFx(toU(titanPoint(t, 0, chestY(t), -1.2)), "#8f8a80", 4, 80); flash(toU(P.pos), "#ffd28a", 3000, .2); }
function stepSeq(dt) { const s = P.seq, T = s.T; s.t += dt; const k = s.t;
  if (!T.alive || T.doom > 0) { throwClear(T); return; }
  if (s.kind === "in") {
    if (k > .25 && k < 1.6) T.hatchTo = 1; if (k >= 1.6) T.hatchTo = 0;
    if (k >= 1.6 && CK.mode === "off") { CK.mode = "dark"; CK.t = 0; }
    if (k >= 2.25 && !s.in) { s.in = true; P.titan = T; T.rk = 0; T.cd = 2; T.kneelTo = 0; P.yaw = T.yaw; P.pitch = 0; P.pos.copy(T.pos); CK.mode = "boot"; CK.t = 0; }
    if (k >= 3.3) { P.seq = null; T.busy = false; say("You are in. Left button fires the " + PRIM[loOf(T).prim].name + (PRIM[loOf(T).prim].alt ? ", the right button is its other fire" : "") + ". Q is " + ORDQ[loOf(T).q].name + ", E " + DEFE[loOf(T).e].name + ", X the " + CORES[loOf(T).x].name + ", C smoke, V the melee. Shift sprints and Space dashes. Press B to get out.", 7); }
  } else {
    if (k >= .45 && !s.outp) { s.outp = true; P.titan = null; T.hatchTo = 1; s.g = exitSpot(T); CK.mode = "off"; }
    if (k >= 2.05) { P.pos.copy(s.g); P.vel.set(0, 0, 0); P.yaw = T.yaw; P.pitch = 0; P.h = 1.8; P.grounded = false; P.seq = null; T.busy = false; T.kneelTo = 0; T.hatchTo = 0; }
  }
}
// where the eye is during the sequence: [position in metres, yaw, pitch], or null when the ordinary view applies
function seqCam() { const s = P.seq; if (!s) return null; const T = s.T, k = s.t, face = T.yaw + Math.PI;
  if (s.kind === "in") {
    if (k < .9) { const u = ease(k / .9), p = s.p0.clone().lerp(hatchPt(T), u); p.y += Math.sin(u * Math.PI) * 1.2; return [p, s.yaw0 + angD(s.yaw0, face) * u, lerp(s.pitch0, -.12, u)]; }
    if (k < 1.6) { const u = ease((k - .9) / .7); return [hatchPt(T).lerp(seatPt(T), u), face + Math.PI * u, lerp(-.12, 0, u)]; }
    if (k < 2.25) return [seatPt(T), T.yaw, 0];
    return null;
  }
  if (k < .45) return null;
  if (k < 1.05) return [seatPt(T), T.yaw, 0];
  if (k < 1.5) { const u = ease((k - 1.05) / .45); return [seatPt(T).lerp(hatchPt(T), u), T.yaw, lerp(0, -.3, u)]; }
  const u = ease((k - 1.5) / .55), g = s.g.clone(); g.y += 1.68; return [hatchPt(T).lerp(g, u), T.yaw, lerp(-.3, 0, u)];
}
function stepRide(dt) { const t = P.titan; if (!t.alive || t.doom > 0) { throwClear(t); return; }
  const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw), rx = Math.cos(P.yaw), rz = -Math.sin(P.yaw), go = P.seq ? 0 : 1, mz = go * ((K.KeyW ? 1 : 0) - (K.KeyS ? 1 : 0)), mx = go * ((K.KeyD ? 1 : 0) - (K.KeyA ? 1 : 0));
  let wx = fx * mz + rx * mx, wz = fz * mz + rz * mx; const wl = Math.hypot(wx, wz); if (wl > 0) { wx /= wl; wz /= wl; }
  if (go && K._dash && t.dash > 0 && t.dashing <= 0 && !(t.fortT > 0) && !(t.tetherT > 0) && !(t.dashLockT > 0) && !(t.unanchorT > 0)) { t.dash--; t.dashing = .32; const dx = wl > 0 ? wx : fx, dz = wl > 0 ? wz : fz; t.vel.x = dx * 17; t.vel.z = dz * 17; P.shake = Math.max(P.shake, .15);
    puff(toU(t.pos).setY(t.pos.y * U + 8), { n: 24, color: "#ad9677", dark: true, opacity: .5, size: 10, life: 1.2, grow: 2, drag: 2, vel: () => V3((rnd() - .5) * 90, 6 + rnd() * 20, (rnd() - .5) * 90) }); } K._dash = false;
  if (go && K._punch) doPunch(t, P.yaw); K._punch = false;
  if (go && K._smoke) { if (t.smoke > 0) { mechSmoke(t); say("Electric smoke.", 1.5); } else say(t.smokeGot ? "The smoke is spent." : "Smoke comes at a quarter core.", 1.5); } K._smoke = false;
  if (go) useHardpoints(t); K._wall = K._pulse = K._core = K._rockets = false;
  if (t.coreT > 0) { t.coreT -= dt; const due = Math.floor((3.6 - t.coreT) / .16); while (t.coreN < due && t.coreN < 22) { t.coreN++; const lk = t.coreTgt && t.coreTgt.alive ? t.coreTgt : null; aimRay(0); const best = rayWorld(_o, _d, 140); fireRockets(t, lk ? V3(lk.pos.x, lk.pos.y + lk.h * .6, lk.pos.z) : aimSpot(140), 1, 12.5); } }
  if (go && K._eject) { if (t.doomed) { throwClear(t); P.vel.y = 22; t.doom = 1.6; t.hatchTo = 1; say("Out. Your mech is going up.", 2.5); } else startExit(); } K._eject = false;   /* one press of B and you are out */
  if (t.fortT > 0) { t.fortT -= dt; wx = wz = 0; } else if (t.unanchorT > 0) wx = wz = 0;
  if (t.dashing > 0) t.dashing -= dt; else { friction(t, 4, dt); accelerate(t, wx, wz, t.speed * (loOf(t).e === "gunshield" && t.wardT > 0 ? .6 : 1) * (t.tetherT > 0 ? .1 : 1) * ((K.ShiftLeft || K.ShiftRight) && t.reload <= 0 ? 1.45 : 1), 3.2, dt); }
  t.vel.y -= 22 * dt; if (t.hoverT > 0) { t.hoverT -= dt; t.vel.y = t.hoverT > 2.3 ? 8 : Math.max(t.vel.y, 0); } moveBody(t, dt); hallGuard(t); const tr = (t.slowT > 0 ? .35 : 1) * 2.6; t.yaw += clamp(angD(t.yaw, P.yaw), -tr * dt, tr * dt); t.aimYaw = clamp(angD(t.yaw, P.yaw), -1.1, 1.1); t.aimPitch = P.pitch;
  t.walk += Math.hypot(t.vel.x, t.vel.z) * dt; P.pos.copy(t.pos); P.pos.y -= t.lagY || 0; P.vel.copy(t.vel); P.grounded = t.grounded;
}

/* ---------- what the pilot holds ---------- */
const gun = new THREE.Group(); gun.scale.setScalar(.62); gunScene.add(gun);   // the Titan cannon you see from the cockpit; the pilot's own hands are in hands.js
function partGeo(list) { const g = []; const c = new THREE.Color(); for (const [w, h, d, x, y, z, col] of list) { const b = new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z).toNonIndexed(); b.deleteAttribute("uv"); c.set(col); const a = []; for (let i = 0; i < b.attributes.position.count; i++) a.push(c.r, c.g, c.b); b.setAttribute("color", new THREE.Float32BufferAttribute(a, 3)); g.push(b); } return mergeGeometries(g); }
const cannonBuilt = new THREE.Mesh(partGeo([[.24, .22, 1.2, 0, 0, -.4, "#454c52"], [.07, .07, 1.0, -.055, .12, -1.5, "#231d17"], [.07, .07, 1.0, .055, .12, -1.5, "#231d17"], [.07, .07, 1.0, 0, .03, -1.5, "#231d17"], [.2, .2, .1, 0, .01, -1.52, "#5f676d"], [.2, .2, .08, 0, .01, -1.98, "#5f676d"],
  [.28, .05, .8, 0, .22, -.5, "#7d858a"], [.26, .04, .5, 0, -.03, -.55, "#c9733a"], [.3, .3, .36, 0, -.04, .3, "#5f676d"], [.22, .26, .26, -.2, -.06, -.2, "#4f5a3c"], [.23, .05, .27, -.2, .06, -.2, "#c9733a"], [.04, .1, .3, .13, .08, -.3, "#231d17"]]), gunMat);
// From the cockpit you see the mech's own rifle (the model), low on the right, with its drum coming off in a reload. The built cannon is the fallback.
/* What you see of your mech's weapon from the cockpit is the weapon itself: the same blocks the mech carries outside,
   one per kind of mech, made the first time you climb into that kind. Its drum comes off in a reload. */
const cannon = new THREE.Group(), CGUN = {}; let CR = cockpitRifle(); if (CR) { CR.g.scale.setScalar(.8); CR.g.position.set(0, .1, 1.0); cannon.add(CR.g); } cannon.scale.setScalar(.72); gunScene.add(cannon); const CR_MODEL = !!CR;
function cockpitGun(mech, lo) { if (CR_MODEL) return; mech = mech + ":" + (lo ? lo.prim + lo.e : ""); if (!CGUN[mech]) { const r = makeRig("you", { mech: mech.split(":")[0], lo, accent: LOAD.paint }), gun = r.gun; gun.position.set(0, .1, 1.0); gun.rotation.set(0, 0, 0); gun.scale.setScalar(.6); gun.traverse((o) => { o.visible = true; }); r.flash.visible = false; cannon.add(gun); CGUN[mech] = { g: gun, mag: r.hold.mag }; } for (const k in CGUN) CGUN[k].g.visible = k === mech; CR = CGUN[mech]; }
const fist = new THREE.Mesh(partGeo([[.5, .44, .5, 0, 0, 0, "#34373a"], [.56, .2, .56, 0, .2, 0, "#b9b3a4"], [.44, .44, .9, 0, 0, .7, "#8f8a80"], [.16, .16, .52, -.16, .1, -.3, "#34373a"], [.16, .16, .52, .16, .1, -.3, "#34373a"]]), gunMat); fist.visible = false; gunScene.add(fist);
const flashM = new THREE.Mesh(new THREE.BoxGeometry(.11, .11, .14), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 2.8, 1) })); flashM.visible = false; gunScene.add(flashM);
let flashT = 0, hitT = 0;
/* hit markers and damage numbers. A hit you land stamps the frame; damage dealt to mechs and pilots in that frame is
   counted as yours. Hits on the same target close together add up into one number that grows, like Titanfall's. */
const DMN = { box: null, list: [], pend: [], frame: 0, hitF: -1, killT: 0, hm: null };
function markHit(t) { hitT = Math.max(hitT, t); DMN.hitF = DMN.frame; if (DMN.hm) { DMN.hm.classList.remove("on"); void DMN.hm.offsetWidth; DMN.hm.classList.add("on"); } }
function dmgNum(x, y, z, n, ref, kind) { if (!(n > 0)) return; const now = performance.now(), old = DMN.list.find((d) => d.ref && d.ref === ref && now - d.t0 < 700);
  if (old) { old.n += n; old.t0 = now; old.x = x; old.y = y; old.z = z; if (kind === "crit") old.kind = "crit"; else if (kind === "hull" && old.kind === "shield") old.kind = "hull"; old.pop = 1; return; }
  let e = DMN.list.length > 24 ? DMN.list.shift().el : null; if (!e) { e = document.createElement("b"); DMN.box.append(e); } DMN.list.push({ el: e, x, y, z, n, ref, kind, t0: now, pop: 1, jx: (rnd() - .5) * 26 }); }
const pendHit = (x, y, z, n, ref, kind) => DMN.pend.push([DMN.frame, x, y, z, n, ref, kind]);
function stepDmg(dt) { DMN.frame++; const keep = []; for (const p of DMN.pend) { if (p[0] === DMN.hitF) dmgNum(p[1], p[2], p[3], p[4], p[5], p[6] === "hull" && critT > 0 ? "crit" : p[6]); else if (p[0] >= DMN.frame - 1) keep.push(p); } DMN.pend = keep; DMN.killT -= dt;
  if (DMN.hm) DMN.hm.className = (DMN.hm.classList.contains("on") ? "on " : "") + (critT > 0 ? "crit" : "") + (DMN.killT > 0 ? " kill" : "");
  const now = performance.now(), v = V3(); for (let i = DMN.list.length - 1; i >= 0; i--) { const d = DMN.list[i], age = (now - d.t0) / 1000; if (age > 1.1 || MAP.on) { d.el.remove(); DMN.list.splice(i, 1); continue; }
    v.set(d.x * U, (d.y + age * .9) * U, d.z * U); const c = v.clone().applyMatrix4(cam.matrixWorldInverse); if (c.z >= 0) { d.el.style.opacity = 0; continue; } v.project(cam); d.pop = Math.max(0, d.pop - dt * 6);
    d.el.textContent = Math.round(d.n); d.el.className = d.kind; d.el.style.opacity = age < .75 ? 1 : 1 - (age - .75) / .35; d.el.style.transform = `translate(${((v.x * .5 + .5) * innerWidth + d.jx).toFixed(1)}px, ${((-v.y * .5 + .5) * innerHeight).toFixed(1)}px) translate(-50%, -50%) scale(${(1 + d.pop * .45).toFixed(2)})`; } }
const _f = V3(), _r = V3(), _u = V3();
function cone(w) { const H = HANDLING[gunKind()] || HANDLING.carbine, run = clamp(Math.hypot(P.vel.x, P.vel.z) / CFG.sprint, 0, 1), low = (K.KeyC && P.crouchLatch) || P.sliding ? .75 : 1;
  const hip = (H.hip * low + H.move * run * (P.wall ? .5 : 1) + (P.grounded || P.wall ? 0 : H.air)) + P.bloom, c = lerp(hip, H.ads + P.bloom * .12, P.ads);
  { const k = gunKind(); if (k === "lmg" && P.grounded && K.KeyC && P.crouchLatch) return c * V4.guns.lmgCrouchSpread; if (k === "smg" && (P.wall || P.sliding)) return c * V4.guns.smgParkour; } return c; }
function aimCone(c) { const r = c * Math.sqrt(rnd()), a = rnd() * Math.PI * 2; cam.getWorldDirection(_f); _r.set(1, 0, 0).applyQuaternion(cam.quaternion); _u.set(0, 1, 0).applyQuaternion(cam.quaternion); _d.copy(_f).addScaledVector(_r, Math.cos(a) * r).addScaledVector(_u, Math.sin(a) * r).normalize(); _o.copy(cam.position).divideScalar(U); }
function kickGun(w) { const H = HANDLING[gunKind()] || HANDLING.carbine, n = P.shotN < H.kick.length ? P.shotN : H.kick.length - H.loop + ((P.shotN - H.kick.length) % H.loop), k = H.kick[n], a = P.ads, D = Math.PI / 180;
  const up = k[0] * D * lerp(.65, 1, a) * (K.KeyC && P.crouchLatch ? .85 : 1), side = (k[1] * lerp(.5, 1, a) + (rnd() - .5) * .3 * (1 - a)) * D; P.pitch = clamp(P.pitch + up, -1.5, 1.5); P.yaw -= side; P.rcP += up; P.rcY += side; P.shotN++; P.rcT = 0;
  P.bloom = Math.min(H.most, P.bloom + H.bloom); }
function aimRay(spread) { if (!smartAim(_f)) cam.getWorldDirection(_f); _r.set(1, 0, 0).applyQuaternion(cam.quaternion); _u.set(0, 1, 0).applyQuaternion(cam.quaternion); _d.copy(_f).addScaledVector(_r, (rnd() - .5) * spread * 2).addScaledVector(_u, (rnd() - .5) * spread * 2).normalize(); _o.copy(cam.position).divideScalar(U); }
function titanHit(o, d, best, team) { let who = null; for (const t of TITANS) { if (!t.alive || t.team === team) continue; const tt = rayBox(o, d, [t.pos.x - t.r, t.pos.y, t.pos.z - t.r], [t.pos.x + t.r, t.pos.y + t.h, t.pos.z + t.r], best); if (tt < best) { best = tt; who = t; } } return { best, who }; }
function muzzleAt(side, down, fwd) { return _o.clone().addScaledVector(_r, side).addScaledVector(_u, -down).addScaledVector(_f, fwd).multiplyScalar(U); }
// Tube reload plan (P89). From empty with a ReloadEmpty export: that clip plays once and loads its own rounds (e.rounds) by the handoff,
// then one Reload beat per remaining round, then the Reload tail; exactly full after its own inserts = the whole ReloadEmpty clip.
// Never faster from empty than from 1 round (approved per-shell rule): the ReloadEmpty phase is stretched if it would be.
function tubePlan(tb, need, empty, mag) { const T = { t: 0, got: 0, need, intro: tb.intro, beat: tb.beat, out: tb.out, e: 0, er: 0, eh: 0, full: false };
  T.rate = tb.rate || 1; T.total = tb.intro + need * tb.beat + tb.out; const E = tb.empty; if (!empty || !E) return T;
  const er = Math.min(E.rounds, need), full = er >= need, floor = tb.intro + Math.max(0, mag - 1) * tb.beat + tb.out; let e = E.handoff;
  const rest = full ? E.len - E.handoff : (need - er) * tb.beat + tb.out; if (e + rest < floor) e = floor - rest;
  Object.assign(T, { e, er, eh: E.handoff, full, total: e + rest }); return T; }
function fireCarbine() { const w = pw(); if (w.lob) { P.ammo--; snd(w.snd, { pitch: .8 }); P.fireCd = w.cd; VM.kick(w.kick); flashT = .045; aimCone(cone(w)); kickGun(w); launch(_o.clone().addScaledVector(_f, .7).addScaledVector(_u, -.12), _d.clone().multiplyScalar(w.lob).addScaledVector(P.vel, .5), 5, "gl"); return; }
  P.ammo--; snd(w.snd, { layerGain: { mech: P.ammo < 6 ? 1 + (6 - P.ammo) * .5 : 1 } }); P.fireCd = w.cd; P.kick = Math.min(1, P.kick + .35); VM.kick(w.kick * (1 - P.ads * .35)); flashT = .045; if (!runOn && !runDone) runOn = true;
  const sp = cone(w), spray = w.pellets ? lerp(w.spread, w.ads, P.ads) : 0; kickGun(w); const from = muzzleAt(.2, .16, .7); flash(from, "#ffc477", 900, .06); let marked = false, shown = 0;
  for (let k = 0; k < (w.pellets || 1); k++) { if (w.pellets) { aimCone(spray); const dd = _d.clone(); aimCone(sp * .5); _d.add(dd).sub(_f).normalize(); } else aimCone(sp);
    let best = rayWorld(_o, _d, 220); const gh = gruntHit(_o, _d, best); best = gh.best; const th = titanHit(_o, _d, best, "you"); best = th.best; const rh = rpHit(_o, _d, best); best = rh.best;
    const end = _o.clone().addScaledVector(_d, best), eu = toU(end), dm = sniperDmg(w, dmgAt(w, best)); if (shown++ < 3) tracer(from, eu, "#ffd890", 9000, .5); if (k === 0) netShot(end, 0);
    const mark = (head) => { if (!marked) { marked = true; snd(head ? "hit_head" : "hit_body"); } markHit(.12); };
    if (rh.hit) { if (dm > 0) { const head = end.y - rh.rp.pos.y > rh.rp.h * .82; relay("phit", [rh.rp.slot, Math.round(dm * (head ? w.hs : 1)), head ? 1 : 0]); if (k < 2) snd("impact_body", { pos: xyz(end) }); mark(head); } }
    else if (th.who) { hurtTitan(th.who, w.pellets ? .2 : .5); if (!marked) { marked = true; snd("hit_titan", { gain: .7 }); } markHit(.08); if (k < 3) puff(eu, { n: 6, color: th.who.shield > 0 ? "#8fe0f0" : "#ffe9b0", hot: 3, size: 2, life: .2, vel: () => V3((rnd() - .5) * 70, rnd() * 50, (rnd() - .5) * 70) }); }
    else if (gh.who) { if (dm > 0) { const g2 = gh.who, head = !g2.veh && end.y - g2.hitY > g2.hitH * .8; if (k < 2) snd(g2.veh ? "impact_metal" : "impact_body", { pos: xyz(end) }); mark(head); damage(g2, dm * (head ? w.hs : 1) * (g2.veh ? (g2.def.veh.static && w.pellets ? .5 : .4) : (w.tro || 1)), toU(P.pos), head ? "head" : "chest", true, g2.veh ? 0 : (w.pin || 0)); if (g2.veh) puff(eu, { n: 6, color: "#ffe9b0", hot: 3, size: 2, life: .2, vel: () => V3((rnd() - .5) * 70, rnd() * 50, (rnd() - .5) * 70) }); } }
    else if (k < 3) { snd(surface(end), { pos: xyz(end) }); puff(eu, { n: 6, color: "#ffe9b0", hot: 3, size: 2, life: .2, grav: -170, vel: () => V3((rnd() - .5) * 70, rnd() * 50, (rnd() - .5) * 70) }); puff(eu, { n: 2, color: "#a09684", dark: true, opacity: .4, size: 4, life: .7, grow: 1.8, drag: 3, vel: () => V3((rnd() - .5) * 12, 8, (rnd() - .5) * 12) }); } }
}
let chargeSnd = null;
function fireCharge() {
  if (chargeSnd) { chargeSnd.stop(.03); chargeSnd = null; } snd("charge_fire"); snd("charge_cool"); P.charge = 0; P.glinted = false; P.fireCd = .9; P.atMag--; P.kick = 1; VM.kick(3.2); flashT = .08; if (!runOn && !runDone) runOn = true; aimRay(0); P.pitch = clamp(P.pitch + .02, -1.5, 1.5); coolFx = .5;
  let best = rayWorld(_o, _d, 260); const gh = gruntHit(_o, _d, best); best = gh.best; const th = titanHit(_o, _d, best, "you"); best = th.best; const rh = rpHit(_o, _d, best); best = rh.best;
  const end = _o.clone().addScaledVector(_d, best), eu = toU(end), from = muzzleAt(.2, .16, .8); tracer(from, eu, "#8fe0f0", 30000, 1.6); flash(from, "#8fe0f0", 2600, .14); flash(eu, "#8fe0f0", 2200, .2);
  puff(eu, { n: 18, color: "#d8f8ff", hot: 3, size: 4, life: .35, vel: () => V3((rnd() - .5) * 110, rnd() * 90, (rnd() - .5) * 110) }); ringFx(eu, "#8fe0f0", 30, .3);
  netShot(end, 1);
  if (rh.hit) { const head = end.y - rh.rp.pos.y > rh.rp.h * .82; relay("phit", [rh.rp.slot, 125, head ? 1 : 0]); snd("impact_body", { pos: xyz(end) }); snd(head ? "hit_head" : "hit_body"); markHit(.12); }
  else if (th.who) { const crit = weakHit(th.who, end, P.pos); hurtTitan(th.who, crit ? 975 : 650, true, 1, P.pos); snd("hit_titan", { gain: .9 }); markHit(.15); atHit(crit); } else if (!gh.who) snd("impact_metal", { pos: xyz(end), gain: 1.4, pitch: .8 }); else if (gh.who) { snd("hitmarker"); markHit(.15); damage(gh.who, gh.who.veh ? 250 : 9999, toU(P.pos), "chest", true); }
}
/* a mech gun's real spread: its own base, opened by sustained fire (bloom), by moving and dashing, by being in the air
   and by scrambled optics, and tightened by Overclock and by being dug in. The cockpit reticle draws this same number. */
const BLOOM = { auto: .35, tracker: .5, splitter: .18, arcrep: .12, vulcan: .05, flak: .6, rail: 0, howitzer: .8, slag: 0 };
function spreadMul(t) { const sp = Math.hypot(t.vel.x, t.vel.z); return (1 + (t.bloom || 0)) * (1 + clamp(sp / 12, 0, 1) * .45 + (t.dashing > 0 ? .6 : 0)) * (t.pos.y - groundH(t.pos.x, t.pos.z) > 1.2 ? 1.3 : 1) * (myBlind > 0 ? 1.7 : 1) * (t.ocT > 0 ? .7 : 1) * (t.fortT > 0 ? .6 : 1); }
function baseSpread(t) { const p = loOf(t).prim; return p === "splitter" ? (P.adsHeld ? .003 : .006) : p === "arcrep" ? .018 : p === "vulcan" ? (t.vmode === "long" ? .003 + .002 * t.spin : .012 + .01 * t.spin) : p === "flak" ? .05 : p === "rail" ? .001 : p === "howitzer" ? .002 : p === "slag" ? 0 : .006; }
const mechSpread = (t) => baseSpread(t) * spreadMul(t);
function bloomUp(t) { t.bloom = Math.min(1.6, (t.bloom || 0) + (BLOOM[loOf(t).prim] ?? .3)); }
function mechBolt(t, dmg, col, shMul, r) {
  snd("cannon", shMul > 1 ? { pitch: 1.5, gain: .8 } : undefined); P.kick = 1; t.recoil = 1; flashT = .06; P.shake = Math.max(P.shake, .1); aimRay(mechSpread(t)); bloomUp(t);
  let best = rayWorld(_o, _d, 260); const gh = gruntHit(_o, _d, best); best = gh.best; const th = titanHit(_o, _d, best, "you"); best = th.best; const rh = rpHit(_o, _d, best); best = rh.best;
  if (rh.hit) { relay("phit", [rh.rp.slot, Math.min(999, Math.round(dmg)), 0]); markHit(.12); snd("hit_titan", { gain: .8 }); }   /* a mech round that strikes a pilot does its whole damage to them */
  const end = _o.clone().addScaledVector(_d, Math.max(0, best - .1)), from = muzzleAt(.9, .7, 2.4); tracer(from, toU(end), col, 9000, 1.5); flash(from, col, 3200, .1); if (B.mp) relay("tfx", [0, r2(end.x), r2(end.y), r2(end.z)], false);
  puff(from, { n: 8, color: "#8f8a80", dark: true, opacity: .35, size: 8, life: 1.2, grow: 2, drag: 2.4, vel: () => V3((rnd() - .5) * 20, 10 + rnd() * 14, (rnd() - .5) * 20) });
  if (th.who) { hurtTitan(th.who, dmg, true, shMul); t.core = Math.min(1, t.core + .012); markHit(.12); if (loOf(t).prim === "tracker") { th.who.locks = Math.min(3, (th.who.locks || 0) + 1); th.who.lockT = 8; if (th.who.locks === 3) { say("Three locks. Salvo pods and the Salvo Core will home in on it.", 2); snd("ui_lock_tone"); } } } else if (gh.who) damage(gh.who, dmg * (gh.who.veh && gh.who.def.veh.static ? shMul : 1), toU(P.pos), gh.who.veh ? "blast" : "chest", true); if (gh.who || th.who) { markHit(.12); snd("hit_titan", { gain: .8 }); }
  blast(end, r, { team: "you", pilot: 90 });
}
// one pellet or slug with no blast of its own
let pelletTro = 1;
function mechPellet(t, dmg, spread, col, trace, shMul = 1, side = 0) { aimRay(spread); if (side) _d.applyAxisAngle(_u, side); let best = rayWorld(_o, _d, 220); const gh = gruntHit(_o, _d, best); best = gh.best; const th = titanHit(_o, _d, best, "you"); best = th.best; const rh = rpHit(_o, _d, best); best = rh.best; if (rh.hit) { relay("phit", [rh.rp.slot, Math.min(999, Math.round(typeof dmg === "function" ? dmg(best) : dmg)), 0]); markHit(.12); } const end = _o.clone().addScaledVector(_d, Math.max(0, best - .1));
  if (trace) tracer(muzzleAt(.9, .7, 2.4), toU(end), col, 12000, 1.2); const k = typeof dmg === "function" ? dmg(best) : dmg; t._gh = gh.who; if (th.who) { hurtTitan(th.who, k, true, shMul); t.core = Math.min(1, t.core + .006); markHit(.12); } else if (gh.who) { damage(gh.who, k * (gh.who.veh && gh.who.def.veh.static ? shMul : gh.who.veh ? 1 : pelletTro), toU(P.pos), gh.who.veh ? "blast" : "chest", true); markHit(.12); } return end; }
const kickMech = (t, k) => { P.kick = k; t.recoil = 1; flashT = .06; P.shake = Math.max(P.shake, .08 * k); flash(muzzleAt(.9, .7, 2.4), "#ffc477", 3000, .1); };
/* How each primary fires. Autocannon: one 220 round a pull. Tracker: 320 explosive rounds that lock. Splitter: 200 a shot, or
   three beams of 90 across while the right button is held. Arc-Repeater: 85 a round, fast, half again on shields. Vulcan: 140
   a round, faster the longer it spins, close spread or long precision. Flak: nine pellets of 100, falling to 20 by 40 metres.
   Slag: lands a moment later for 1,100 and leaves a fire. Howitzer: 900 with a shove. The rail fires on letting go: see railShot.
   While the Smart Core runs, nothing uses ammo. */
function fireCannon(t) { const p = loOf(t).prim, use = () => { if (!(t.smartT > 0)) t.ammo--; };
  if (p === "splitter") { use(); t.fireCd = .13; if (P.adsHeld) { snd("ti_splitter_split"); kickMech(t, .6); pelletTro = (V4.titan.splitterAds); for (const s of [-.045, 0, .045]) mechPellet(t, 90, mechSpread(t), "#c79bff", true, 1.2 * pelletTro, s); pelletTro = 1; } else { snd("ti_splitter"); kickMech(t, .7); mechPellet(t, 200, mechSpread(t), "#c79bff", true, 1.2); } bloomUp(t); return; }
  if (p === "arcrep") { use(); t.fireCd = .085; t.arcN = (t.arcN || 0) + 1; snd("ti_arcrep"); kickMech(t, .35); mechPellet(t, 85, mechSpread(t), "#9fd8ff", t.arcN % 2 === 0, 1.5); bloomUp(t); const v = t._gh; if (v && v.veh && v.def.veh.static && B.mp !== "guest") stunAt(v.pos.x, v.pos.z, 2, "you", 1.5); return; }
  if (p === "tracker") { use(); t.fireCd = .5; mechBolt(t, 320, "#ffb070", 1, 2); return; }
  if (p === "howitzer") { use(); t.fireCd = 1.6; howitzerShot(t); return; }
  if (p === "vulcan") { use(); t.spin = Math.min(1, t.spin + (t.fortT > 0 ? .16 : .08)); t.spinT = .35; t.fireCd = lerp(.2, .06, t.spin); snd("ti_vulcan"); kickMech(t, .5); mechPellet(t, 140, mechSpread(t), "#ffd890", true); bloomUp(t); return; }
  if (p === "flak") { use(); t.fireCd = .72; snd("ti_flak"); kickMech(t, 2.2); const fs = mechSpread(t); bloomUp(t); for (let i = 0; i < 9; i++) mechPellet(t, (d) => (d < 12 ? 100 : d > 40 ? 20 : 100 - 80 * (d - 12) / 28), fs, "#ffb070", i % 3 === 0); return; }
  if (p === "slag") { use(); t.fireCd = 1.1; snd("ti_slag"); kickMech(t, 2.6); const at = aimSpot(90); tracer(muzzleAt(.9, .7, 2.4), toU(at), "#ff8a3a", 2600, 3); later(.4, () => slagLand(at)); return; }
  use(); t.fireCd = .2; mechBolt(t, 220, "#ffd890", 1, 2.2); }
// the Howitzer: a heavy shell, a shove for mechs, and 1.75 times as much into turrets and barriers
function howitzerShot(t) { snd("ti_howitzer"); kickMech(t, 3); P.shake = Math.max(P.shake, .3); aimRay(mechSpread(t)); bloomUp(t);
  let best = rayWorld(_o, _d, 200); const gh = gruntHit(_o, _d, best); best = gh.best; const th = titanHit(_o, _d, best, "you"); best = th.best; const rh = rpHit(_o, _d, best); best = rh.best; const end = _o.clone().addScaledVector(_d, Math.max(0, best - .1));
  tracer(muzzleAt(.9, .7, 2.4), toU(end), "#ffd28a", 7000, 3.2); if (B.mp) relay("tfx", [0, r2(end.x), r2(end.y), r2(end.z)], false);
  if (th.who) { hurtTitan(th.who, 900, true); knock(th.who, _d.x * 12, _d.z * 12); t.core = Math.min(1, t.core + .02); markHit(.15); snd("hitmarker"); }
  else if (gh.who && gh.who.veh) { damage(gh.who, gh.who.def.veh.static ? 1575 : 900, toU(P.pos), "blast", true); markHit(.15); snd("hitmarker"); }
  if (rh.hit) relay("phit", [rh.rp.slot, 150, 0]); blast(end, 3.2, { team: "you", pilot: 120 }); }
// the Kestrel: hold to charge, let go to fire. 450 at a tap, 1,400 after a second.
function railShot(t) { const c = clamp(t.chg, 0, 1); t.chg = 0; if (!(t.smartT > 0)) t.ammo--; t.fireCd = .45; snd("ti_rail", { pitch: 1 + c * .3, gain: .9 + c * .5 }); kickMech(t, 1 + c * 2); mechPellet(t, 450 + 950 * c, mechSpread(t), c > .9 ? "#d8f8ff" : "#8fe0f0", true); }
/* fire on the ground: it burns mechs, troops and pilots of the other side that stand in it */
const FIRES = [], CANS = []; let fireTick = 0;
function addFire(x, z, r, sec, dps, team = "you", ghost = false) { FIRES.push({ x, z, r, t: sec, dps, team, ghost }); if (!ghost && team === "you" && B.mp) relay("fire", [r2(x), r2(z), r, sec, dps]); else if (!ghost && B.mp === "host") send("fire2", [r2(x), r2(z), r, sec, dps, team]); }   // the host also sends the fires lit on the far side (the machine's flamers, an enemy mech's slag), so every guest sees them and burns in them   // a ghost is another player's fire: drawn here, and it burns this pilot, but the mechs and troops are its owner's to count
function slagLand(at) { blast(at, 3.5, { team: "you", titan: 55, pilot: 120 }); addFire(at.x, at.z, 4, 3, 400); for (let i = CANS.length - 1; i >= 0; i--) { const c = CANS[i]; if (Math.hypot(c.x - at.x, c.z - at.z) < 6) { const boom = () => { const k = CANS.indexOf(c); if (k < 0) return; scene.remove(c.mesh); CANS.splice(k, 1); blast(V3(c.x, groundH(c.x, c.z) + 1, c.z), 5, { team: "you", titan: 40, pilot: 120 }); addFire(c.x, c.z, 7, 6, 500); }; if (!c.lit) { c.lit = true; const p = toU(V3(c.x, groundH(c.x, c.z) + 1.2, c.z)); for (let k = 0; k < 4; k++) later(k * .2, () => puff(p, { n: 6, color: "#7dff9a", opacity: .55, size: 5, life: .5, grow: 1.6, drag: 2, vel: () => V3((rnd() - .5) * 20, 18, (rnd() - .5) * 20) })); later(.8, boom); } } } }
function stepFires(dt) { fireTick -= dt; const tick = fireTick <= 0; if (tick) fireTick = .25;
  for (let i = CANS.length - 1; i >= 0; i--) { const c = CANS[i]; c.t -= dt; if (c.t <= 0) { scene.remove(c.mesh); CANS.splice(i, 1); } }
  for (let i = FIRES.length - 1; i >= 0; i--) { const f = FIRES[i]; f.t -= dt; if (f.t <= 0) { FIRES.splice(i, 1); continue; } const gy = groundH(f.x, f.z);
    if (rnd() < dt * 5 * f.r) { const a = rnd() * 6.28, d = Math.sqrt(rnd()) * f.r; puff(toU(V3(f.x + Math.cos(a) * d, gy + .3, f.z + Math.sin(a) * d)), { n: 5, color: "#ff9a3c", hot: 3, size: 6, life: .5, vel: () => V3((rnd() - .5) * 20, 40 + rnd() * 50, (rnd() - .5) * 20) }); }
    if (!tick) continue; const n = f.dps * .25; if (f.team !== "you" && !P.titan && P.dead <= 0 && Math.hypot(P.pos.x - f.x, P.pos.z - f.z) < f.r) hurtPilot(n * .2); if (f.ghost) continue; for (const o of TITANS) if (o.alive && o.team !== f.team && Math.hypot(o.pos.x - f.x, o.pos.z - f.z) < f.r + o.r) hurtTitan(o, n, true);
    blastUnits(V3(f.x, gy + .5, f.z), f.r, victims(f.team), n * .4, n, f.team === "you"); } }
/* ---------- what Q, E, F and X do in each mech but the Centurion (whose four are in stepRide) ---------- */
const aimSpot = (far) => { aimRay(0); const w = rayWorld(_o, _d, far), th = titanHit(_o, _d, w, "you"); return _o.clone().addScaledVector(_d, Math.max(3, (th.who ? th.best : w) - .4)); }   // where you are aiming, stopping at a mech in the way, aimMech = (far) => { aimRay(0); return titanHit(_o, _d, rayWorld(_o, _d, far), "you").who; };
const ahead = (t, o, far, cone) => { const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw), dx = o.pos.x - t.pos.x, dz = o.pos.z - t.pos.z, d = Math.hypot(dx, dz); return d < far && (dx * fx + dz * fz) / (d || 1) > cone; };
const coreGo = (t, name, fn) => { if (!K._core) return; if (t.core >= 1) { t.core = 0; say(name + ".", 2); snd("ti_core"); P.shake = Math.max(P.shake, .4); fn(); } else say("The core is at " + Math.round(t.core * 100) + " percent.", 1.5); };
/* ---------- the hardpoints: Q ordnance, E defensive kit, X core ----------
   Q waits on t.rk and E on t.vortexCd, each by its own cooldown. Each one is written once and works on any body. */
const knock = (o, vx, vz) => { if (o.remote != null || o.fortT > 0) return; o.vel.x += vx; o.vel.z += vz; };   // anchored mechs do not move
// everything along a line: troopers and machines of the other side within a metre or so of it
function lineHit(o, d, len, fn) { for (const u of GRUNTS) if (u.s.dead < 0) { const q = u.s.root.position, px = q.x / U - o.x, py = q.y / U + 1 - o.y, pz = q.z / U - o.z, k = px * d.x + py * d.y + pz * d.z; if (k > 0 && k < len && Math.hypot(px - d.x * k, py - d.y * k, pz - d.z * k) < 1.2) fn(u); }
  for (const v of VEH) if (v.alive && v.side === "foe") { const px = v.pos.x - o.x, pz = v.pos.z - o.z, k = px * d.x + pz * d.z; if (k > 0 && k < len && Math.hypot(px - d.x * k, pz - d.z * k) < 2) fn(v); } }
const lockedFoe = (t) => TITANS.filter((o) => o.alive && o.team !== t.team && o.locks >= 3 && o.lockT > 0).sort((a, b) => Math.hypot(a.pos.x - t.pos.x, a.pos.z - t.pos.z) - Math.hypot(b.pos.x - t.pos.x, b.pos.z - t.pos.z))[0] || null;
function smokeLane(t, side) { aimRay(0); const far = rayWorld(_o, _d, 70), o = _o.clone(), d = _d.clone(); for (let i = 0; i < 6; i++) later(.15 + i * .12, () => { const k = Math.min(far - 2, 10 + i * 9), x = o.x + d.x * k, z = o.z + d.z * k, p = toU(V3(x, groundH(x, z) + 1, z));
  puff(p, { n: 30, color: "#9a9a94", dark: true, opacity: .7, size: 16, life: 4, grow: 2.4, drag: 1.2, vel: () => V3((rnd() - .5) * 40, 6 + rnd() * 16, (rnd() - .5) * 40) }); snd("thump", { pos: [x, 1, z], pitch: 1.2, gain: .7 }); if (B.mp !== "guest") { addSmoke(side, x, z, 6, 12); stunAt(x, z, 6, side, 10); } }); }
// the shoulder gun of the Sensor-Linked Coax kit: every half second it takes a shot at an enemy trooper or drone within 30 metres
function coaxStep(t, dt) { if (t.remote != null || t.doom > 0 || (t.coaxT -= dt) > 0) return; t.coaxT = .45; const from = V3(t.pos.x, t.pos.y + t.h * .9, t.pos.z), e = nearestEnemy(t.team, from, 30);
  if (!e || e.kind === "titan" || e.kind === "rpilot" || e.kind === "pilot") return; const ref = e.ref; if (B.mp === "guest" && !ref.veh) return; damage(ref, ref.veh ? 35 : 28, toU(from), ref.veh ? "blast" : "chest", t.team === "you"); tracer(toU(from), toU(e.pos), "#ffe0a0", 6000, .6); snd("grunt_shot", { pos: [from.x, from.y, from.z], pitch: 1.4 }); }
const ORD_USE = {
  cluster(t) { const at = aimSpot(80); snd("ti_cluster"); tracer(muzzleAt(-.9, .7, 2), toU(at), "#ffb060", 4000, 2); later(.45, () => { blast(at, 2, { team: "you", titan: 15, pilot: 70 }); for (let i = 0; i < 6; i++) later(.15 + i * .1, () => { const a = i * 1.047 + rnd() * .5, r = 2.5 + rnd() * 2.5, p = V3(at.x + Math.cos(a) * r, 0, at.z + Math.sin(a) * r); p.y = groundH(p.x, p.z) + .4; blast(p, 1.7, { team: "you", titan: 8, pilot: 60 }); }); }); say("Cluster out.", 1.2); },
  arcwave(t) { const p = toU(V3(t.pos.x, t.pos.y + 1, t.pos.z)); for (const k of [.3, .6, 1]) ringFx(p, "#9fd8ff", 30 * U * k, .3 + k * .3); snd("ti_arcwave"); let n = 0; for (const o of TITANS) if (o.alive && o.team !== t.team && ahead(t, o, 30, .4)) { n++; if (o.remote == null) { o.shield = 0; o.slowT = ccDur(o, 2.5); o.dashLockT = ccDur(o, V4.titan.arcDashLock); } hurtTitan(o, 300, true); } say(n ? "Arc wave. Their shields are gone." : "Arc wave.", 1.5); },
  tether(t) { const at = aimSpot(35), m = new THREE.Mesh(new THREE.CylinderGeometry(.25 * U, .5 * U, 1.4 * U, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.2, .4) })); m.position.set(at.x * U, (groundH(at.x, at.z) + .7) * U, at.z * U); scene.add(m); SNARES.push({ x: at.x, z: at.z, t: 12, team: t.team, mesh: m }); snd("ti_tether"); say("Snare down.", 1.2); },
  salvo(t) { const o = lockedFoe(t); if (o) { o.locks = 0; fireRockets(t, V3(o.pos.x, o.pos.y + o.h * .6, o.pos.z), 8, 12.5); say("Salvo onto the locked mech.", 1.5); } else fireRockets(t, aimSpot(120)); },
  laser(t) { aimRay(0); let best = rayWorld(_o, _d, 220); const th = titanHit(_o, _d, best, "you"); if (th.who) { best = th.best; hurtTitan(th.who, 1400, true); t.core = Math.min(1, t.core + .03); markHit(.15); snd("hitmarker"); } const rh = rpHit(_o, _d, best); if (rh.hit) relay("phit", [rh.rp.slot, 200, 0]);
    lineHit(_o, _d, best, (u) => damage(u, u.veh ? 400 : 9999, toU(P.pos), u.veh ? "blast" : "chest", true)); const end = _o.clone().addScaledVector(_d, best), from = muzzleAt(-.9, .7, 2); tracer(from, toU(end), "#ff5a3a", 40000, 5); flash(from, "#ff5a3a", 4000, .2); flash(toU(end), "#ff8a6a", 4000, .2); snd("ti_laser"); if (B.mp) relay("tfx", [0, r2(end.x), r2(end.y), r2(end.z)], false); },
  siphon(t) { aimRay(0); const th = titanHit(_o, _d, rayWorld(_o, _d, 45), "you"); if (th.who && th.who.shield > 0) { const n = Math.min(1500, Math.round(th.who.shield)); hurtTitan(th.who, n, true); t.shield = Math.min(BAR, t.shield + n); tracer(muzzleAt(-.9, .7, 2), toU(V3(th.who.pos.x, th.who.pos.y + 3.5, th.who.pos.z)), "#8fe0f0", 4000, 2.4); snd("ti_siphon"); say("The claw took " + n + " of their shield.", 2); } else { say(th.who ? "That mech has no shield to take." : "No mech in reach of the claw.", 1.8); return false; } },
  gas(t) { if (t.cans <= 0) { say("No canister ready.", 1.2); return false; } const at = aimSpot(40), m = new THREE.Mesh(new THREE.CylinderGeometry(.5 * U, .5 * U, 1.3 * U, 8), new THREE.MeshToonMaterial({ color: "#a4532a" })); m.position.set(at.x * U, (groundH(at.x, at.z) + .65) * U, at.z * U); scene.add(m); CANS.push({ x: at.x, z: at.z, t: 25, mesh: m }); t.cans--; say("Canister down. Put slag or fire on it.", 1.8); return t.cans > 0 ? "free" : true; },
  power(t) { aimRay(0); const best = rayWorld(_o, _d, 140), th = titanHit(_o, _d, best, "you"), d = th.who ? th.best : best, fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw); snd("ti_power"); kickMech(t, 3.4); P.shake = Math.max(P.shake, .4);
    if (d < 25) { for (const o of TITANS) if (o.alive && o.team !== t.team && ahead(t, o, 14, .5)) { hurtTitan(o, 1200, true); knock(o, fx * 14, fz * 14); } const c = V3(t.pos.x + fx * 6, t.pos.y + 2, t.pos.z + fz * 6); blast(c, 6, { team: "you", pilot: 120 }); puff(toU(c), { n: 40, color: "#ffe9b0", hot: 3, size: 4, life: .35, vel: () => V3(fx * 260 + (rnd() - .5) * 120, (rnd() - .3) * 80, fz * 260 + (rnd() - .5) * 120) }); say("Power shot.", 1); }
    else { if (th.who) { hurtTitan(th.who, 1500, true); markHit(.15); snd("hitmarker"); } lineHit(_o, _d, d, (u) => damage(u, u.veh ? 500 : 9999, toU(P.pos), u.veh ? "blast" : "chest", true)); const end = _o.clone().addScaledVector(_d, d); tracer(muzzleAt(.9, .7, 2.4), toU(end), "#fff0c0", 30000, 2.4); blast(end, 1.6, { team: "you", pilot: 90 }); say("Slug.", 1); } },
  smokeb(t) { smokeLane(t, "you"); say("Smoke down the lane.", 1.4); } };
const DEF_USE = {
  phase(t) { const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw), o = V3(t.pos.x, t.pos.y + 2.5, t.pos.z), d = Math.max(0, Math.min(15, rayWorld(o, V3(fx, 0, fz), 17) - 2)); flash(toU(o), "#b8a0ff", 3000, .2); t.pos.x += fx * d; t.pos.z += fz * d; hallGuard(t); t.vel.x = fx * 6; t.vel.z = fz * 6; flash(toU(V3(t.pos.x, t.pos.y + 2.5, t.pos.z)), "#b8a0ff", 3000, .2); snd("ti_phase"); },
  vtol(t) { t.hoverT = 3; snd("ti_vtol"); say("Thrusters.", 1.2); },
  buckler(t) { t.ward = 1500; t.wardT = 2.5; snd("ti_buckler"); say("Buckler up.", 1.2); },
  vortex(t) { t.vortex = 6; if (!t.wall) { t.wall = fxLayer(new THREE.Mesh(new THREE.BoxGeometry(9 * U, 6.5 * U, .15 * U), new THREE.MeshBasicMaterial({ color: new THREE.Color(.5, 1.8, 2.4), transparent: true, opacity: .22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }))); t.wall.position.set(0, 3.4 * U, -4.2 * U); t.rig.root.add(t.wall); } snd("ti_vortex"); if (B.mp !== "guest") addDome("you", t.pos.x - Math.sin(P.yaw) * 5, t.pos.z - Math.cos(P.yaw) * 5, 7, 6); say("Vortex up.", 1.5); },
  pwall(t) { const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw), x = t.pos.x + fx * 8, z = t.pos.z + fz * 8, gy = groundH(x, z), m = fxLayer(new THREE.Mesh(new THREE.BoxGeometry(14 * U, 7 * U, .2 * U), new THREE.MeshBasicMaterial({ color: new THREE.Color(.5, 1.8, 2.4), transparent: true, opacity: .25, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })));
    m.position.set(x * U, (gy + 3.5) * U, z * U); m.rotation.y = P.yaw; scene.add(m); later(6, () => scene.remove(m)); if (B.mp === "guest") relay("kdome", [r2(x), r2(z)]); else addDome("you", x, z, 8, 6); snd("ti_pwall"); say("Particle wall down.", 1.4); },
  sonar(t) { P.sonarT = 4; P.sonarN = 0; P.sonarR = 40; t.dash = t.dashMax; t.dashT = 0; t.rk = 0; if (t.cans < 2) t.cans = 2; snd("ti_sonar"); say("Sonar pulse. Dashes and ordnance are ready again.", 1.8); },
  furnace(t) { t.ward = 3000; t.wardT = 5; t.scorchT = 5; snd("ti_furnace"); say("Furnace shield up.", 1.2); },
  gunshield(t) { t.ward = 3500; t.wardT = 6; snd("ti_gunshield"); say("Gun-shield up. You are slower behind it.", 1.8); },
  anchor(t) { t.fortT = 5; snd("ti_anchor"); say("Anchored.", 1.5); } };
const CORE_USE = {
  overclock(t) { t.dash = t.dashMax; t.dashT = 0; t.ocT = 8; },
  orbital(t) { t.hoverT = 4; const picks = TITANS.filter((o) => o.alive && o.team !== t.team && ahead(t, o, 110, .3)).slice(0, 3).map((o) => o.pos); for (const v of VEH) if (picks.length < 3 && v.alive && v.side === "foe" && ahead(t, v, 110, .3)) picks.push(v.pos);
    if (!picks.length) picks.push(aimSpot(110)); picks.forEach((p, i) => later(1 + i * .25, () => { const at = V3(p.x, groundH(p.x, p.z) + .5, p.z); tracer(toU(V3(at.x, at.y + 160, at.z)), toU(at), "#d8f8ff", 30000, 4); blast(at, 5, { team: "you", titan: 175, pilot: 150 }); })); },
  upgrade(t) { t.shield = BAR; t.drT = 8; t.plate = Math.min(3, (t.plate || 0) + 1); if (B.mp !== "guest") addDome("you", t.pos.x, t.pos.z, 15, 8); say("Upgrade " + t.plate + ". A plate of armour that stays, and a full shield.", 2.2); },
  salvocore(t) { t.coreT = 3.6; t.coreN = 0; t.coreTgt = lockedFoe(t); if (t.coreTgt) t.coreTgt.locks = 0; },
  meltdown(t) { const c = V3(t.pos.x, t.pos.y + 1.5, t.pos.z); blast(c, 9, { team: "you", titan: 0, pilot: 150 }); for (const o of TITANS) if (o.alive && o.team !== t.team && Math.hypot(o.pos.x - t.pos.x, o.pos.z - t.pos.z) < 14 + o.r) hurtTitan(o, 4500, true); addFire(t.pos.x, t.pos.z, 12, 5, 500); },
  smart(t) { t.smartT = 8; t.ammo = Math.max(t.ammo, 1); t.reload = 0; } };
function useHardpoints(t) { const lo = loOf(t);
  if (lo.q === "gas" && t.cans < 2 && t.rk <= 0) { t.cans++; t.rk = ORDQ.gas.cd; }
  if (K._rockets) { if (lo.q === "gas" ? true : t.rk <= 0) { const r = ORD_USE[lo.q](t); if (r !== false && r !== "free" && lo.q !== "salvo") t.rk = ORDQ[lo.q].cd; else if (lo.q === "salvo" && r !== false) t.rk = ORDQ.salvo.cd; } else say(ORDQ[lo.q].name + " in " + Math.ceil(t.rk) + " s.", 1); }
  if (K._wall) { if (t.vortexCd <= 0) { DEF_USE[lo.e](t); t.vortexCd = DEFE[lo.e].cd; } else say(DEFE[lo.e].name + " in " + Math.ceil(t.vortexCd) + " s.", 1); }
  coreGo(t, CORES[lo.x].name, () => CORE_USE[lo.x](t)); }
// the smart core's aim: the nearest enemy in front of the camera that can be seen
function smartAim(out) { const t = P.titan; if (!t || !(t.smartT > 0)) return false; const now = performance.now(); if (!t.smartPick || now - t.smartAt > 120) { t.smartAt = now; cam.getWorldDirection(_f); const eye = cam.position.clone().divideScalar(U); let best = null, bs = .82;
    const tryAt = (p) => { const v = p.clone().sub(eye), d = v.length(); if (d > 80 || d < 1) return; v.divideScalar(d); const s = v.dot(_f); if (s > bs && rayWorld(eye, v, d) >= d - .5) { bs = s; best = p; } };
    for (const o of TITANS) if (o.alive && o.team !== t.team) tryAt(V3(o.pos.x, o.pos.y + o.h * .6, o.pos.z)); for (const u of GRUNTS) if (u.s.dead < 0) { const q = u.s.root.position; tryAt(V3(q.x / U, q.y / U + 1.1, q.z / U)); } for (const rp of RPS.values()) if (rp.ok && rp.side !== "you") tryAt(rp.chest || V3(rp.pos.x, rp.pos.y + 1.2, rp.pos.z));
    t.smartPick = best; } if (!t.smartPick) return false; out.copy(t.smartPick).sub(cam.position.clone().divideScalar(U)).normalize(); return true; }
const SNARES = [];
/* ---------- batteries, riding a mech, and electric smoke ----------
   A mech has no shield of its own. A battery gives it one bar of shield and mends half a bar of hull, and pays whoever
   brought it a quarter of their call-in meter. Batteries come from a dispenser crate or out of an enemy mech: climb on
   (E beside it), and after a moment you tear its battery out for a full bar of damage. If the slot is already empty you
   leave a grenade in it instead. A mech earns one charge of electric smoke at a quarter core, and smoke throws a rider off. */
function installBattery(t) { if (loOf(t).kit === "overcore") t.core = Math.min(1, t.core + .1); t.shield = BAR; if (!t.doomed) t.hull = Math.min(t.hullMax, t.hull + 1250); t.batt = true; const p = toU(V3(t.pos.x, t.pos.y + 3.5, t.pos.z)); flash(p, "#8fe0f0", 3000, .3); ringFx(p, "#8fe0f0", 4 * U, .5); snd("shield_hit", { pos: [t.pos.x, t.pos.y + 3, t.pos.z], gain: 1.2, pitch: 1.2 }); }
function giveBattery(t) { MST.battIn++; P.battery = false; P.meter = Math.min(100, P.meter + 25); if (t.remote != null) relay("tbat", [t.remote]); else installBattery(t); say("Battery in. That mech has a shield, and you have a quarter more on your own meter.", 3); }
function throwRider(hurt) { const T = P.rodeo && P.rodeo.T; P.rodeo = null; if (T) { const s = Math.sin(T.yaw), c = Math.cos(T.yaw); P.vel.set(s * 7, 9, c * 7); P.grounded = false; } if (hurt) { hurtPilot(hurt); say("Electric smoke. You are thrown off.", 2.5); } }
function mechSmoke(t) { t.smoke = Math.max(0, t.smoke - 1); t.smokeT = 4; snd("thump", { pos: [t.pos.x, t.pos.y + 4, t.pos.z], gain: 1.3, pitch: .7 }); if (t.remote == null && B.mp) relay("tsmk", 0); if (P.rodeo && P.rodeo.T === t) throwRider(45); }
function smokeStep(t, dt) { t.smokeT -= dt; if (rnd() < dt * 22) puff(toU(V3(t.pos.x + (rnd() - .5) * 5, t.pos.y + 2 + rnd() * 4, t.pos.z + (rnd() - .5) * 5)), { n: 5, color: "#9fb4c0", dark: true, opacity: .55, size: 12, life: 1.6, grow: 2, drag: 1.5, vel: () => V3((rnd() - .5) * 30, 10 + rnd() * 20, (rnd() - .5) * 30) }); if (rnd() < dt * 6) flash(toU(V3(t.pos.x, t.pos.y + 4, t.pos.z)), "#9fd8ff", 900, .08);
  const wide = loOf(t).kit === "smoke", R = wide ? 9 : 6; if (t.team !== "you" && !P.titan && P.dead <= 0 && Math.hypot(P.pos.x - t.pos.x, P.pos.z - t.pos.z) < R && Math.abs(P.pos.y - t.pos.y) < 9) hurtPilot(30 * dt);
  if (wide && t.remote == null && B.mp !== "guest" && (t.shockT = (t.shockT || 0) - dt) <= 0) { t.shockT = .5; blastUnits(V3(t.pos.x, t.pos.y + 1, t.pos.z), 9, victims(t.team), 9999, 20, t.team === "you"); } }
function stepRodeo(dt) { const R = P.rodeo; if (!R) return; const T = R.T; if (!T.alive || T.doom > 0 || P.dead > 0 || P.titan) { P.rodeo = null; return; } if (K.Space && R.t > .3) { throwRider(0); return; }
  R.t += dt; const at = titanPoint(T, 0, T.h + .05, .7); P.pos.copy(at); P.vel.set(0, 0, 0); P.grounded = true;
  if (R.t >= 1.3) { if (T.batt !== false) { T.batt = false; MST.battPull++; hurtTitan(T, 2500, true); if (!P.battery) { P.battery = true; atTop(atw().mag); say("You tore its battery out, and it topped up your launcher. Carry it to a friendly mech and press E.", 3.5); } else say("You tore its battery out.", 2.5); } else { const fr = LOAD.ord === "frag"; hurtTitan(T, fr ? 1800 : 600, true); say(fr ? "The slot was empty, so you dropped a frag in it." : "The slot was empty. Only a frag does real harm in there.", 2.5); } snd("explosion", { pos: [T.pos.x, T.pos.y + 5, T.pos.z], gain: .9 }); throwRider(0); } }
function startRodeo(T) { P.rodeo = { T, t: 0 }; say(T.batt !== false ? "You are on. Hold tight while you get the battery out. Space lets go." : "You are on. Space lets go.", 2.5); if (T.remote == null && T.smoke > 0) later(T.cls === "light" || T.cls === "heavy" ? .1 : .6, () => { if (P.rodeo && P.rodeo.T === T && T.alive) mechSmoke(T); }); else if (T.remote == null && T.cls === "heavy" && T.vortexCd <= 0) aiDefend(T); }

/* The order wheel. Hold the middle mouse button (or G) and a wheel opens in the middle of the screen with three orders:
   Move at the top, Attack down on the left and Follow Me down on the right. Push the mouse into an order and your squads
   close by (within 60 metres) that are not locked to a point show up as small cards around it, each with its sign. Click
   a card to pick that squad, and click it again to drop it; picked cards light up. Let go of the button and the order goes
   to the squads you picked, or to every card shown if you did not pick any. A quick tap without moving the mouse sends
   your nearby squads to where you are looking, the same as before.
   Move: they go where you are looking, and take the point if you looked at one.
   Attack: if you are looking at an enemy (a trooper, a vehicle or a Titan) they go after it and keep after it as it moves;
   if you are looking at open ground they go there and hunt anything that turns up within 30 metres.
   Follow Me: they stay a few metres behind you wherever you go, until you give them another order.
   Squads you sent to a point from the map are locked there, so they never show up on the wheel. */
const OW = { on: false, x: 0, y: 0, t0: 0, cmd: null, sel: new Set(), list: [], hover: null, el: null, moved: 0, src: null, drawn: false, spots: [] };
const OCMD = { move: { name: "Move", a: -Math.PI / 2, ico: '<path d="M24 40V10M13 21l11-11 11 11"/>' }, attack: { name: "Attack", a: Math.PI * 5 / 6, ico: '<circle cx="24" cy="24" r="13"/><path d="M24 5v10M24 33v10M5 24h10M33 24h10"/><circle class="f" cx="24" cy="24" r="2.5"/>' }, follow: { name: "Follow Me", a: Math.PI / 6, ico: '<circle cx="24" cy="13" r="6"/><path d="M13 42c0-10 5-16 11-16s11 6 11 16"/><path d="M6 30l5 5-5 5M40 30l-5 5 5 5" />' } };
/* Four slices (Gemini v4.1, folded in at Prototype 106): Move up, Follow Me right, Hold down, Attack left. Hold sends them to dig in (into a blockhouse or hall
   if one is close); Shift as you let go of Move sends them on a flank. */
const OCMD4 = { move: { ...OCMD.move, a: -Math.PI / 2 }, follow: { ...OCMD.follow, a: 0 }, hold: { name: "Hold", a: Math.PI / 2, ico: '<path d="M10 40h28M14 40V22l10-8 10 8v18"/><path d="M20 40v-9h8v9"/>' }, attack: { ...OCMD.attack, a: Math.PI } };
const ocmd = () => OCMD4;
const owFree = (q) => q.owner === "you" && !q.dead && q.c && !(q.def.veh && q.def.veh.static) && !q.lock;
const owSpot = () => { aimRay(0); const dist = Math.min(140, rayWorld(_o, _d, 140)); return V3(_o.x + _d.x * dist, 0, _o.z + _d.z * dist); };
// the nearest enemy to a spot within r metres: a Titan, a vehicle or a trooper
function foeAt(x, z, r) { let best = null, bd = r; const see = (p, kind) => { const d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; best = { x: p.x, z: p.z, kind }; } };
  for (const t of TITANS) if (t.alive && t.team !== "you" && !(t.doom > 0)) see(t.pos, "a Titan"); for (const v of VEH) if (v.alive && v.side !== "you") see(v.pos, "a vehicle"); for (const g of GRUNTS) if (g.s.dead < 0) see({ x: g.s.root.position.x / U, z: g.s.root.position.z / U }, "their troops"); return best; }
// the enemy closest along where you are looking (within a few metres of the line, and not behind a wall)
function foeOnAim() { aimRay(0); const far = Math.min(160, rayWorld(_o, _d, 160)) + 4; let best = null, bt = far; const see = (x, y, z, w, kind) => { const t = (x - _o.x) * _d.x + (y - _o.y) * _d.y + (z - _o.z) * _d.z; if (t < 2 || t > bt) return; const px = _o.x + _d.x * t - x, py = _o.y + _d.y * t - y, pz = _o.z + _d.z * t - z; if (Math.hypot(px, py, pz) < w) { bt = t; best = { x, z, kind }; } };
  for (const t of TITANS) if (t.alive && t.team !== "you" && !(t.doom > 0)) see(t.pos.x, t.pos.y + t.h * .5, t.pos.z, 4.5, "a Titan"); for (const v of VEH) if (v.alive && v.side !== "you") see(v.pos.x, groundH(v.pos.x, v.pos.z) + 1.2, v.pos.z, 3.5, "a vehicle"); for (const g of GRUNTS) if (g.s.dead < 0) see(g.s.root.position.x / U, g.s.root.position.y / U + 1, g.s.root.position.z / U, 2.5, "their troops"); return best; }
function owOpen(src) { if (!started || P.dead > 0 || MAP.on || OW.on) return; OW.on = true; OW.src = src; OW.t0 = performance.now(); OW.x = OW.y = 0; OW.moved = 0; OW.cmd = null; OW.hover = null; OW.sel.clear(); mouseDown = false;
  const at = P.pos; OW.list = SQUADS.filter((q) => owFree(q) && Math.hypot(q.c.x - at.x, q.c.z - at.z) < 60).sort((a, b) => Math.hypot(a.c.x - at.x, a.c.z - at.z) - Math.hypot(b.c.x - at.x, b.c.z - at.z)).slice(0, 14); owDraw(); }
function owClose(cancel) { if (!OW.on) return; OW.on = false; owDraw(); if (cancel) return;
  if (!OW.cmd && performance.now() - OW.t0 < 260 && OW.moved < 14) return pingNear();
  if (OW.cmd) owFire(OW.cmd); }
// a quick tap: the squads within 35 metres go where you are looking
/* v4 Smart-Ping: a quick tap sends the nearest free squad within 40 m, and what it does depends on what you are aiming at:
   an enemy, go after it; a point, take it; a blockhouse or hall, hold it; open ground, move there. */
function smartPing() { const sp = owSpot(), R = V4.ux.pingRange, q = SQUADS.filter((q) => owFree(q) && Math.hypot(q.c.x - P.pos.x, q.c.z - P.pos.z) < R).sort((a, b) => Math.hypot(a.c.x - P.pos.x, a.c.z - P.pos.z) - Math.hypot(b.c.x - P.pos.x, b.c.z - P.pos.z))[0];
  if (!q) { say("No free squad within " + R + " metres. Hold the middle mouse button for the order wheel.", 3); snd("ui_deny"); return; } snd("ui_click"); q.stand = null;
  const f = foeOnAim(), pt = POINTS.find((p) => Math.hypot(p.x - sp.x, p.z - sp.z) < 8), hall = ((PLAN && PLAN.houses) || []).some((h) => Math.hypot(h[0] - sp.x, h[1] - sp.z) < 6) || ((PLAN && PLAN.halls) || []).some((h) => sp.x > h[0] - 2 && sp.x < h[2] + 2 && sp.z > h[1] - 2 && sp.z < h[3] + 2);
  if (f) { q.stand = { k: "attack", x: f.x, z: f.z, r: 16, idle: 0, t: 0 }; standStep(0, [q]); say(q.name + ": go after " + f.kind + ".", 2.5); }
  else if (pt) { if (q.stance === "overwatch") q.stance = "assault"; pingTo(sp, [q]); say(q.name + ": take point " + pt.name + ".", 2.5); }
  else if (hall) { q.stance = "hold"; pingTo(sp, [q]); say(q.name + ": hold that building.", 2.5); }
  else { pingTo(sp, [q]); say(q.name + ": move there.", 2.5); } }
function pingNear() { return smartPing(); }
function owFire(cmd) { const who = (OW.sel.size ? OW.list.filter((q) => OW.sel.has(q)) : OW.list).filter((q) => owFree(q));
  if (!who.length) { say("None of your squads are close by and free. Squads you locked to a point from the map stay where they are.", 3); snd("ui_deny"); return; }
  const n = who.length === 1 ? who[0].name : who.length + " squads", sp = owSpot(); snd("ui_order");
  if (cmd === "hold") { for (const q of who) { q.stand = null; q.stance = "hold"; } pingTo(sp, who); say(n + ": hold there" + (who.some((q) => q.garrison) ? " and take the building." : "."), 2.5); }
  else if (cmd === "move") { const fl = (K.ShiftLeft || K.ShiftRight); for (const q of who) { q.stand = null; if (fl) q.stance = "flank"; else if (q.stance === "hold") q.stance = "assault"; } pingTo(sp, who); const pt = POINTS.find((p) => Math.hypot(p.x - sp.x, p.z - sp.z) < 8); say(n + (fl ? ": flank round to there." : pt ? ": take point " + pt.name + "." : ": move there."), 2.5); }
  else if (cmd === "attack") { const f = foeOnAim() || foeAt(sp.x, sp.z, 9), a = f || sp; for (const q of who) { q.stand = { k: "attack", x: a.x, z: a.z, r: f ? 16 : 30, idle: 0, t: 0 }; } standStep(0, who); say(n + (f ? ": go after " + f.kind + " there." : ": push up there and hunt what you find."), 2.5); }
  else { who.forEach((q, i) => { q.stand = { k: "follow", i, t: 0 }; }); standStep(0, who); say(n + (who.length === 1 ? " is" : " are") + " following you. Give them another order to let them go.", 2.5); } }
/* standing orders, checked a little more than once a second: Follow Me keeps the squad behind you, Attack keeps it on
   whatever it is after. Each one sends an ordinary ping, so it works the same for the host and for a guest. */
let standT = 0;
function standStep(dt, only) { if (!only) { standT -= dt; if (standT > 0) return; standT = 1.2; }
  const me = P.titan ? P.titan.pos : P.pos, fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw);
  for (const q of only || SQUADS) { const S = q.stand; if (!S || q.owner !== "you") continue; if (q.dead || q.lock || q.auto) { q.stand = null; continue; }
    const go = (x, z, far) => { if (Math.hypot(q.c.x - x, q.c.z - z) < far) return; const g = V3(x, 0, z); g.keep = true; pingTo(g, [q]); };
    if (S.k === "follow") { if (P.dead > 0) continue; const side = ((S.i % 3) - 1) * 4, back = 6 + Math.floor(S.i / 3) * 4; go(me.x - fx * back - fz * side, me.z - fz * back + fx * side, 7); }
    else if (S.k === "escort") { const t = S.ref; if (!t || !t.alive) { q.stand = null; continue; } const a = S.i * 2.1 + 2.4; go(t.pos.x + Math.cos(a) * 8, t.pos.z + Math.sin(a) * 8, 6); }   // v4: escorting a friendly Titan
    else if (S.k === "attack") { const f = foeAt(S.x, S.z, S.r);
      if (f) { S.idle = 0; S.x = f.x; S.z = f.z; S.r = 18; const dx = q.c.x - f.x, dz = q.c.z - f.z, d = Math.hypot(dx, dz) || 1, keep = q.veh ? 14 : 12; go(f.x + dx / d * keep, f.z + dz / d * keep, 5); }
      else { if (!S.t) go(S.x, S.z, 5); S.idle += 1.2; if (S.idle > 14) q.stand = null; }
      S.t = 1; } } }
function owDraw() { if (!OW.el) { OW.el = document.createElement("div"); OW.el.id = "orderwheel"; document.body.appendChild(OW.el);
    const st = document.createElement("style"); st.textContent = `#orderwheel{position:fixed;left:50%;top:50%;width:0;height:0;z-index:30;pointer-events:none;font:600 12px ui-monospace,Menlo,monospace;color:#d8f4f8;text-shadow:0 0 6px rgba(80,210,240,.5)}
#orderwheel svg.ow-ring{position:absolute;left:-130px;top:-130px;width:260px;height:260px;overflow:visible}
#orderwheel .ow-w{fill:rgba(10,30,38,.55);stroke:rgba(120,220,240,.45);stroke-width:1.5}#orderwheel .ow-w.on{fill:rgba(40,150,180,.42);stroke:#8fe9f8;stroke-width:2.5}
#orderwheel .ow-l{position:absolute;transform:translate(-50%,-50%);text-align:center;letter-spacing:.06em;text-transform:uppercase;font-size:11px;opacity:.75}#orderwheel .ow-l.on{opacity:1;color:#fff}
#orderwheel .ow-l svg{display:block;margin:0 auto 3px;width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:3;stroke-linecap:round;stroke-linejoin:round}#orderwheel .ow-l svg .f{fill:currentColor}
#orderwheel .ow-c{position:absolute;width:50px;height:56px;margin:-28px 0 0 -25px;border:1.5px solid rgba(120,220,240,.4);background:rgba(8,22,28,.72);border-radius:6px;text-align:center;font-size:10px;line-height:12px;color:#bfe9f0}
#orderwheel .ow-c .pc-ico{width:30px;height:30px;margin:4px auto 2px}#orderwheel .ow-c .pc-ico svg{width:24px;height:24px}
#orderwheel .ow-c.hov{border-color:#fff;transform:scale(1.08)}#orderwheel .ow-c.sel{border-color:#f6c868;background:rgba(70,52,16,.82);color:#ffe3a0;box-shadow:0 0 10px rgba(246,200,104,.55)}
#orderwheel .ow-k{position:absolute;width:8px;height:8px;margin:-4px 0 0 -4px;border-radius:50%;background:#fff;box-shadow:0 0 6px #8fe9f8}
#orderwheel .ow-tip{position:absolute;left:0;top:150px;transform:translateX(-50%);white-space:nowrap;font-size:11px;opacity:.85}`; document.head.appendChild(st); }
  OW.el.style.display = OW.on ? "block" : "none"; if (!OW.on) return;
  const arc = (a, r0, r1) => { const h = ((Math.PI / 4)) - .06, p = (r, t) => (r * Math.cos(t)).toFixed(1) + " " + (r * Math.sin(t)).toFixed(1); return `M${p(r0, a - h)}A${r0} ${r0} 0 0 1 ${p(r0, a + h)}L${p(r1, a + h)}A${r1} ${r1} 0 0 0 ${p(r1, a - h)}Z`; };
  let h = `<svg class="ow-ring" viewBox="-130 -130 260 260">${Object.keys(ocmd()).map((k) => `<path class="ow-w ${OW.cmd === k ? "on" : ""}" d="${arc(ocmd()[k].a, 38, 118)}"/>`).join("")}</svg>`;
  for (const k in ocmd()) { const c = ocmd()[k]; h += `<div class="ow-l ${OW.cmd === k ? "on" : ""}" style="left:${(Math.cos(c.a) * 78).toFixed(0)}px;top:${(Math.sin(c.a) * 78).toFixed(0)}px"><svg viewBox="0 0 48 48">${c.ico}</svg>${c.name}</div>`; }
  owLayout(); if (OW.cmd) { const n = OW.list.length;
    OW.spots.forEach(({ q, x, y }) => {
      const d = Math.round(Math.hypot(q.c.x - P.pos.x, q.c.z - P.pos.z)); h += `<div class="ow-c ${OW.sel.has(q) ? "sel" : ""} ${OW.hover === q ? "hov" : ""}" style="left:${x.toFixed(0)}px;top:${y.toFixed(0)}px">${cardIcon({ k: q.defId, d: q.def, unit: true })}${q.veh ? "" : "×" + q.n + " "}${d}m</div>`; });
    if (!n) h += `<div class="ow-tip">None of your squads are close by and free.</div>`; else h += `<div class="ow-tip">${OW.hover ? OW.hover.name + (OW.sel.has(OW.hover) ? " (picked)" : "") + " · " : ""}${ocmd()[OW.cmd].name}: ${OW.sel.size ? OW.sel.size + " picked" : "click cards to pick squads, or let go to send all " + n}</div>`; }
  else h += `<div class="ow-tip">Push the mouse into an order</div>`;
  h += `<div class="ow-k" style="left:${OW.x.toFixed(0)}px;top:${OW.y.toFixed(0)}px"></div>`; OW.el.innerHTML = h; OW.drawn = true; }
// where each squad's card sits: on an arc beyond the chosen order, seven to a row
function owLayout() { OW.spots = []; if (!OW.cmd) return; const a0 = ocmd()[OW.cmd].a, n = OW.list.length;
  OW.list.forEach((q, i) => { const row = i < 7 ? 0 : 1, inRow = row ? n - 7 : Math.min(7, n), j = row ? i - 7 : i, R = row ? 240 : 182, step = 58 / R, a = a0 + (j - (inRow - 1) / 2) * step; OW.spots.push({ q, x: Math.cos(a) * R, y: Math.sin(a) * R }); }); }
let owRaf = 0; const owLater = () => { if (!owRaf) owRaf = requestAnimationFrame(() => { owRaf = 0; owDraw(); }); };
function owMove(dx, dy) { OW.moved += Math.abs(dx) + Math.abs(dy); OW.x += dx; OW.y += dy; const r = Math.hypot(OW.x, OW.y); if (r > 290) { OW.x *= 290 / r; OW.y *= 290 / r; }
  const rr = Math.hypot(OW.x, OW.y); if (rr > 34 && rr < 122) { const a = Math.atan2(OW.y, OW.x); let best = null, bd = 9; for (const k in ocmd()) { let d = Math.abs(a - ocmd()[k].a) % (Math.PI * 2); if (d > Math.PI) d = Math.PI * 2 - d; if (d < bd) { bd = d; best = k; } } if (best !== OW.cmd) { OW.cmd = best; owLayout(); } }
  OW.hover = null; for (const s of OW.spots) if (Math.abs(s.x - OW.x) < 27 && Math.abs(s.y - OW.y) < 30) OW.hover = s.q; owLater(); }
function owClick() { if (!OW.hover) return; if (OW.sel.has(OW.hover)) OW.sel.delete(OW.hover); else OW.sel.add(OW.hover); snd("ui_click"); owLater(); }
addEventListener("keyup", (e) => { if (e.code === "KeyG") P.nadeHold = false; });
/* v4: tap Z or B to send the fireteam where you look; hold it 0.4 s to switch the fireteam between Hold and Follow Me */
const ftDown = {}; addEventListener("keyup", (e) => { const t = e.code === "KeyZ" ? "a" : e.code === "KeyB" ? "b" : null; if (!t || !ftDown[t]) return; const held = (performance.now() - ftDown[t]) / 1000; ftDown[t] = 0; if (held < V4.ux.holdToggle) return pingTeam(t); teamToggle(t); });
function teamToggle(t) { if (!started || P.dead > 0 || MAP.on) return; const tags = (LOAD.tags && LOAD.tags[LOAD.side]) || {}, nm = t === "a" ? "Fireteam Alpha" : "Fireteam Beta", mine = SQUADS.filter((q) => owFree(q) && tags[q.defId] === t); if (!mine.length) { say("No free squads in " + nm + " are on the field.", 2.5); snd("ui_deny"); return; }
  snd("ui_click"); if (mine.some((q) => q.stand && q.stand.k === "follow")) { for (const q of mine) { q.stand = null; q.stance = "hold"; } pingTo(V3(mine[0].c.x, 0, mine[0].c.z), mine); say(nm + ": hold where you are.", 2.5); } else { mine.forEach((q, i) => { q.stand = { k: "follow", i, t: 0 }; }); standStep(0, mine); say(nm + ": follow me.", 2.5); } }
// Z and B: the squads you tagged into Fireteam Alpha or Beta in your battlegroup go where you are looking
function pingTeam(t) { if (!started || P.dead > 0 || MAP.on) return; const tags = (LOAD.tags && LOAD.tags[LOAD.side]) || {}, nm = t === "a" ? "Fireteam Alpha" : "Fireteam Beta", mine = SQUADS.filter((q) => owFree(q) && tags[q.defId] === t);
  if (!mine.length) { say("No free squads in " + nm + " are on the field. Tag cards in your battlegroup to put them in a fireteam.", 3); snd("ui_deny"); return; }
  const sp = owSpot(); for (const q of mine) q.stand = null; pingTo(sp, mine); snd("ui_order"); say(nm + ", " + (mine.length === 1 ? "one squad" : mine.length + " squads") + ": move there.", 2.5); }
const SWAP = .5, swapLen = () => ((P.swapTo === 2 || P.swapFrom === sideK()) ? V4.guns.swapSide : SWAP), NADE = .8, KNIFE = .5, KITU = .6, gunKind = () => P.weapon === 1 ? ({ mag: "maglauncher", arc: "arccannon", seeker: "seeker" }[LOAD.anti] || "charge") : P.weapon === 2 ? sideK() : PW[LOAD.weapon] && !PW[LOAD.weapon].side ? LOAD.weapon : "carbine", handsBusy = () => P.swapT >= 0 || P.nadeT >= 0 || P.meleeT >= 0 || !!P.grap || P.phaseT > 0;
const NADES = [];
function startSwap(to) { if (P.titan || handsBusy() || to === P.weapon) return; P.swapFrom = gunKind(); P.swapTo = to; P.swapT = 0; P.reload = 0; P.charge = 0; snd("swap"); }
function startNade() { const sat = NADES.find((n) => n.kind === "satchel" && n.team === "you" && !n.boom); if (sat && !P.titan) { sat.boom = true; EMBER.detonate(); snd("gear_satchel_click"); if (B.mp) relay("boom", 0); return; } if (P.titan || P.seq || P.dead > 0 || handsBusy() || P.ordCd > 0) { if (P.ordCd > 0 && !P.titan) snd("ui_deny"); return; } P.nadeT = 0; P.nadeOut = false; P.nadeHold = LOAD.ord === "frag"; P.fuse = 0; P.reload = 0; P.charge = 0; snd("frag_pin"); }
function startKnife() { if (P.titan || P.seq || P.dead > 0 || handsBusy()) return; P.meleeT = 0; P.meleeHit = false; P.reload = 0; P.charge = 0; snd("melee_knife"); }
function throwNade() { const kind = LOAD.ord, short = kind === "satchel"; P.ordCd = kind === "satchel" ? 20 : 18; const fuse = kind === "frag" ? Math.max(.15, 4 - P.fuse) : kind === "satchel" ? 40 : 6; aimRay(0); const pos = _o.clone().addScaledVector(_r, -.25).addScaledVector(_f, .5), vel = _f.clone().multiplyScalar(short ? 12 : 21).add(V3(0, 4.5, 0)).addScaledVector(P.vel, .6); snd("gear_throw"); launch(pos, vel, fuse, kind); }
// send something through the air: frag, arc, therm (thermite star), satchel, gl (the Grenadier's round), mag (magnetic grenade), orb (the arc disruptor's ball)
function launch(pos, vel, fuse, kind) { mkNade(pos, vel, "you", fuse, kind); if (B.mp) relay("nade", [r2(pos.x), r2(pos.y), r2(pos.z), r2(vel.x), r2(vel.y), r2(vel.z), r2(fuse), kind]); }
const NCOL = { frag: "#2f3528", arc: "#3f8fb0", therm: "#ff8a3a", satchel: "#6a5a3a", gl: "#3a3f2a", mag: "#5a6a7a", orb: "#bfeaff" };
function mkNade(pos, vel, team, fuse = 1.7, kind = "frag", side = null) { if (kind === true || kind === 1) kind = "arc"; else if (!kind) kind = "frag"; const big = kind === "orb" ? 3 : kind === "satchel" ? 1.6 : 1, m = new THREE.Mesh(new THREE.BoxGeometry(2.2 * big, 2.6 * big, 2.2 * big), new THREE.MeshBasicMaterial({ color: new THREE.Color(NCOL[kind] || NCOL.frag).multiplyScalar(kind === "orb" || kind === "therm" ? 2.6 : 1) })); scene.add(m); NADES.push({ pos, vel, team, t: fuse, kind, arc: kind === "arc", side: side || team, mesh: m, spin: rnd() * 6, tick: 0 }); }
// a grenade in the air: it falls, bounces off whatever it meets and goes off when its fuse runs out
function stepNades(dt) { for (let i = NADES.length - 1; i >= 0; i--) { const n = NADES[i], p = n.pos, v = n.vel; n.t -= dt; const K2 = n.kind, mine = n.team === "you", gone = () => { scene.remove(n.mesh); NADES.splice(i, 1); }; let hit = false;
    if (K2 === "orb") { p.addScaledVector(v, dt); n.mesh.position.set(p.x * U, p.y * U, p.z * U); n.mesh.rotation.y += dt * 9; n.tick -= dt; if (rnd() < dt * 30) flash(toU(p), "#9fd8ff", 700, .06);
      if (n.tick <= 0) { n.tick = .4; if (n.side && B.mp !== "guest") stunAt(p.x, p.z, 6, n.side, 2); if (n.side && B.mp !== "guest") popMines(p.x, p.z, 6, n.side === "you" ? "you" : "foe"); if (mine) { const once = n.once || (n.once = new Set());
        for (const o of TITANS) if (o.alive && o.team !== "you" && Math.hypot(o.pos.x - p.x, o.pos.z - p.z) < 6 + o.r) { hurtTitan(o, 150, true, 2.5, P.pos); tracer(toU(p), toU(V3(o.pos.x, o.pos.y + 3, o.pos.z)), "#bfeaff", 20000, 1); atHit(false, !once.has(o)); once.add(o); if (o.remote == null && B.mp !== "guest" && o.shield < BAR * .25 && !(o.fleeT > 0)) arcRetreat(o, p); }
        for (const u of VEH) if (u.alive && u.side === "foe" && !once.has(u) && Math.hypot(u.pos.x - p.x, u.pos.z - p.z) < 6) { once.add(u); damage(u, 200, toU(P.pos), "blast", true); }
        for (const rp of RPS.values()) if (rp.ok && rp.side === "foe" && !once.has(rp) && rp.pos.distanceTo(p) < 6) { once.add(rp); relay("phit", [rp.slot, 45, 0]); } } }
      if (n.t <= 0 || !free(p.x, p.y, p.z, .3, .3) || p.y < groundH(p.x, p.z)) { ringFx(toU(p), "#9fd8ff", 4 * U, .4); gone(); } continue; }
    if (K2 === "satchel" && n.boom) { gone(); snd("gear_satchel_blast", { pos: xyz(p) }); blast(p.clone(), 5, mine ? { team: "you", titan: 70, pilot: 160 } : {}); if (mine && n.stuckV && n.stuckV.alive) damage(n.stuckV, 600, toU(P.pos), "blast", true); if (mine) for (const u of VEH) if (u.alive && u.side === "foe" && Math.hypot(u.pos.x - p.x, u.pos.z - p.z) < 5) damage(u, 600, toU(P.pos), "blast", true); continue; }
    const sat = K2 === "satchel" && !n.onMech; if (sat && !n.stuckV) { const bv = VEH.find((u) => u.alive && u.side !== (n.side === "you" ? "you" : "foe") && u.def.veh.static && Math.hypot(u.pos.x - p.x, u.pos.z - p.z) < (u.r || .8) + .6); if (bv) { n.stuckV = bv; n.off = V3(p.x - bv.pos.x, p.y - groundH(bv.pos.x, bv.pos.z), p.z - bv.pos.z); } }
    if (n.stuckV) { if (n.stuckV.alive) { p.set(n.stuckV.pos.x + n.off.x, groundH(n.stuckV.pos.x, n.stuckV.pos.z) + n.off.y, n.stuckV.pos.z + n.off.z); v.set(0, 0, 0); } n.mesh.position.set(p.x * U, p.y * U, p.z * U); if (n.t <= 0 || (n.stuckV && !n.stuckV.alive)) gone(); continue; }
    if (K2 === "satchel" && n.onMech && n.stuck) { if (n.stuck.alive) { p.set(n.stuck.pos.x + n.off.x, n.stuck.pos.y + n.off.y, n.stuck.pos.z + n.off.z); v.set(0, 0, 0); } n.mesh.position.set(p.x * U, p.y * U, p.z * U); if (n.t <= 0 || (n.stuckV && !n.stuckV.alive)) gone(); continue; }
    if (K2 === "gl" || K2 === "mag" || K2 === "therm" || sat) { const o = TITANS.find((q) => q.alive && (n.team ? q.team !== n.team : true) && Math.hypot(q.pos.x - p.x, q.pos.z - p.z) < q.r + (K2 === "mag" ? .7 + V4.guns.magPull : .7) && p.y > q.pos.y - .5 && p.y < q.pos.y + q.h + .5); if (o) { n.stuck = o; hit = true; n.onMech = true; if (sat) n.off = V3(p.x - o.pos.x, p.y - o.pos.y, p.z - o.pos.z); } }
    if (K2 === "mag" && !n.onMech) { if (n.t <= 0) hit = true; let tg = null, bd = 14; for (const q of TITANS) if (q.alive && q.team !== n.side) { const d = Math.hypot(q.pos.x - p.x, q.pos.y + q.h * .55 - p.y, q.pos.z - p.z); if (d < bd) { bd = d; tg = q; } } if (tg) { const sp = Math.max(20, v.length()); v.lerp(V3(tg.pos.x - p.x, tg.pos.y + tg.h * .55 - p.y, tg.pos.z - p.z).normalize().multiplyScalar(sp), Math.min(1, dt * 6)); } }
    v.y -= (K2 === "gl" ? 12 : K2 === "mag" ? 7 : 24) * dt;
    const nx = p.x + v.x * dt, nz = p.z + v.z * dt; if (free(nx, p.y, p.z, .15, .12)) p.x = nx; else { v.x *= -.45; hit = true; } if (free(p.x, p.y, nz, .15, .12)) p.z = nz; else { v.z *= -.45; hit = true; }
    const ny = p.y + v.y * dt, g = groundH(p.x, p.z) + .08; if (ny <= g) { p.y = g; if (v.y < -3) hit = true; v.y *= -.35; v.x *= .7; v.z *= .7; } else if (!free(p.x, ny, p.z, .15, .12)) { if (v.y < -3) hit = true; v.y *= -.35; v.x *= .7; v.z *= .7; } else p.y = ny;
    if (hit && v.length() > 2.5) snd("frag_bounce", { pos: xyz(p) }); n.spin += dt * 9; n.mesh.position.set(p.x * U, p.y * U, p.z * U); n.mesh.rotation.set(n.spin, n.spin * .7, 0);
    if ((K2 === "gl" || K2 === "mag") && (hit || n.onMech)) { gone(); snd(K2 === "mag" ? "at_mag_blast" : "wpn_drumfire_blast", { pos: xyz(p) }); if (K2 === "gl") { blast(p.clone(), 3, mine ? { team: "you", titan: 4, pilot: 65 } : {}); if (mine) for (const rp of RPS.values()) if (rp.ok && rp.side === "foe" && Math.hypot(rp.pos.x - p.x, rp.pos.z - p.z) < .9 && p.y > rp.pos.y - .3 && p.y < rp.pos.y + 2) relay("phit", [rp.slot, V4.guns.grenadierDirect - 65, 0]); if (mine) for (const u of VEH) if (u.alive && u.side === "foe" && Math.hypot(u.pos.x - p.x, u.pos.z - p.z) < 3.5) damage(u, 165 * (u.def.veh.static ? V4.guns.grenadierStructure : 1), toU(P.pos), "blast", true); } else { blast(p.clone(), 2.2, mine ? { team: "you", pilot: 75 } : {}); if (mine && n.stuck && n.stuck.alive) { const o = n.stuck, fr = n.from || P.pos, crit = weakHit(o, p, fr); hurtTitan(o, crit ? 420 : 350, true, 1.15, fr); atHit(crit); } if (mine) for (const u of VEH) if (u.alive && u.side === "foe" && Math.hypot(u.pos.x - p.x, u.pos.z - p.z) < 3) damage(u, 200, toU(P.pos), "blast", true); } continue; }
    if (K2 === "therm" && (hit || n.onMech)) { gone(); snd("gear_therm", { pos: xyz(p) }); if (n.stuck && n.stuck.team !== n.side && (p.y - n.stuck.pos.y) / n.stuck.h > .7) { if (n.stuck === P.titan) blindMe(4); else if (mine) blindAI(n.stuck, 4); } if (mine) { if (n.stuck) { const o = n.stuck; atHit(false); for (let k = 0; k < 8; k++) later(k * .5, () => { if (o.alive) hurtTitan(o, 137.5, true); }); } else for (const u of VEH) if (u.alive && u.side === "foe" && Math.hypot(u.pos.x - p.x, u.pos.z - p.z) < 3) damage(u, 400, toU(P.pos), "blast", true); addFire(p.x, p.z, n.stuck ? 2.5 : 4.5, n.stuck ? 4 : 7, n.stuck ? 0 : 200); } continue; }
    if (K2 === "satchel") { if (hit) { v.x *= .3; v.z *= .3; } }
    if (n.arc && hit) { scene.remove(n.mesh); NADES.splice(i, 1); snd("gear_arc", { pos: xyz(p) }); flash(toU(p), "#8fe0f0", 2600, .25); ringFx(toU(p), "#8fe0f0", 6 * U, .5); puff(toU(p), { n: 18, color: "#d8f8ff", hot: 3, size: 3, life: .3, vel: () => V3((rnd() - .5) * 110, rnd() * 80, (rnd() - .5) * 110) });
      if (n.side && B.mp !== "guest") stunAt(p.x, p.z, 6, n.side, 4); for (const o of TITANS) if (o.alive && o.team !== n.side && Math.hypot(o.pos.x - p.x, o.pos.z - p.z) < 6 + o.r) { if (o === P.titan) blindMe(4); else blindAI(o, 4); } if (n.team === "you") { for (const u of GRUNTS) if (u.s.dead < 0 && Math.hypot(u.s.root.position.x / U - p.x, u.s.root.position.z / U - p.z) < 6) damage(u, 40, toU(P.pos), "blast", true, 5); for (const rp of RPS.values()) if (rp.ok && rp.side === "foe" && rp.pos.distanceTo(p) < 4) relay("phit", [rp.slot, 40, 0]); } continue; }
    if (n.t <= 0) { scene.remove(n.mesh); NADES.splice(i, 1); if (K2 === "satchel" || K2 === "therm") continue; snd("frag_blast", { pos: xyz(p) }); blast(p.clone(), 4.2, n.team ? { team: n.team, pilot: n.team === "you" && K2 === "frag" ? 140 : 0 } : {}); } } }
function knifeHit() { aimRay(0); const fast = Math.hypot(P.vel.x, P.vel.y, P.vel.z) > 11; let best = Math.min(2.7, rayWorld(_o, _d, 2.7)); const gh = gruntHit(_o, _d, best); best = gh.best; const th = titanHit(_o, _d, best, "you"); best = th.best; const rh = rpHit(_o, _d, best), end = _o.clone().addScaledVector(_d, rh.best);
  const behind = (yaw) => Math.sin(yaw) * _d.x + Math.cos(yaw) * _d.z > .3;   // they are facing the way the blade is travelling
  if (rh.hit) { const kill = fast || behind(rh.rp.yaw + Math.PI); relay("phit", [rh.rp.slot, kill ? 999 : 65, 0]); snd("melee_hit", { pos: xyz(end) }); snd(kill ? "hit_head" : "hit_body"); markHit(.15); P.shake = Math.max(P.shake, .12); }
  else if (th.who) { hurtTitan(th.who, 2); snd("impact_metal", { pos: xyz(end) }); P.shake = Math.max(P.shake, .08); }
  else if (gh.who) { const u = gh.who, kill = !u.veh && (fast || behind(u.s.root.rotation.y)); snd(u.veh ? "impact_metal" : "melee_hit", { pos: xyz(end) }); snd(kill ? "hit_head" : "hit_body"); markHit(.15); P.shake = Math.max(P.shake, .12); damage(u, u.veh ? 20 : kill ? 9999 : 65, toU(P.pos), "chest", true); } }
const SEEK = [];   // seeker rockets in the air: each climbs, then drops on the roof of what it is locked to
function mkSeek(fromU, tg) { const from = V3(fromU.x / U, fromU.y / U, fromU.z / U), len = Math.max(4, from.distanceTo(tg.at)), m = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.4, 4.2), new THREE.MeshBasicMaterial({ color: new THREE.Color("#ffb060").multiplyScalar(2.4) })); scene.add(m);
  SEEK.push({ from, to: tg.at.clone(), tg, u: 0, len, arc: Math.min(14, len * .3), mesh: m, last: from.clone(), lost: false }); }
function stepSeek(dt) { for (let i = SEEK.length - 1; i >= 0; i--) { const s = SEEK[i], r = s.tg.ref; s.u += dt * 42 / s.len;
    if (!s.lost && r.alive) { const at = s.tg.kind === "t" ? V3(r.pos.x, r.pos.y + r.h * .85, r.pos.z) : V3(r.pos.x, groundH(r.pos.x, r.pos.z) + 1, r.pos.z); s.to.lerp(at, Math.min(1, dt * 6));
      if (s.tg.kind === "t" && (r.smokeT > 0 || smokeAt(r.pos.x, r.pos.z))) { s.lost = true; say("Smoke broke your lock. The rocket is flying blind.", 2); } }
    const u = Math.min(1, s.u), p = s.from.clone().lerp(s.to, u); p.y += Math.sin(Math.PI * u) * s.arc; s.mesh.position.set(p.x * U, p.y * U, p.z * U); s.mesh.lookAt(toU(s.last.clone().lerp(p, 2))); s.last.copy(p);
    if (rnd() < dt * 50) puff(toU(p), { n: 2, color: "#cfc6b8", dark: true, opacity: .5, size: 5, life: .7, grow: 2, drag: 2, vel: () => V3((rnd() - .5) * 8, rnd() * 8, (rnd() - .5) * 8) }); if (rnd() < dt * 20) flash(toU(p), "#ffb060", 900, .05);
    if (s.tg.kind === "t" && !s.lost && r.alive && r.vortex > 0 && u > .8) { scene.remove(s.mesh); s.mesh.geometry.dispose(); SEEK.splice(i, 1); flash(toU(p), "#8fe0f0", 2600, .2); ringFx(toU(p), "#8fe0f0", 3 * U, .3); snd("shield_hit", { pos: xyz(p), pitch: 1.3 }); say("Their Vortex caught your rocket.", 2); continue; }
    if (u < 1) continue; scene.remove(s.mesh); s.mesh.geometry.dispose(); SEEK.splice(i, 1); blast(p, 2.5, { team: "you", pilot: 150 }); if (s.lost || !r.alive) continue; snd("hitmarker"); markHit(.15);
    if (s.tg.kind === "t") { hurtTitan(r, 1800 * (r.fortT > 0 ? V4.titan.anchorRoof : 1), true); atHit(false); } else damage(r, 450, toU(P.pos), "blast", true); } }
/* v4: the last third of a second of a Rail-Charge shows a glint at the barrel that the Titan it is aimed at can see */
function railGlint(x, y, z, mine) { if (mine) { relay("glint", [r2(x), r2(y), r2(z)], false); return; } const p = V3(x * U, y * U, z * U); flash(p, "#e8f6ff", 5200, .35); puff(p, { n: 4, color: "#ffffff", hot: 4, size: 3, life: .3, vel: () => V3(0, 0, 0) }); }
function railThreat() { aimRay(0); const th = titanHit(_o, _d, rayWorld(_o, _d, 200), "you"); if (th.who) { th.who.threatT = .4; th.who.threatAt = P.pos.clone(); } }
function arcRetreat(o, p) { o.fleeT = 6; let best = null, bd = 45; for (const q of SQUADS) if (!q.dead && !q.veh && !q.hunt && q.side === o.team && q.owner === "foe" && q.c) { const d = Math.hypot(q.c.x - o.pos.x, q.c.z - o.pos.z); if (d < bd) { bd = d; best = q; } } if (best) { best.hunt = true; best.huntT = 12; best.auto = false; best.order = { type: "move", pos: V3(p.x, 0, p.z) }; } }
const VS = { visible: false };
function stepGun(dt) {
  if (P.atMag == null) atFill(); critT -= dt; lockWarn -= dt; myBlind -= dt; huntStep(dt);
  P.fireCd -= dt; P.kick = Math.max(0, P.kick - dt * 5); { const H = HANDLING[gunKind()] || HANDLING.carbine; P.rcT = (P.rcT || 0) + dt; if (P.rcT > Math.max(.14, pw().cd * 1.4)) P.shotN = 0; if (P.rcT > Math.min(.3, pw().cd + .08)) { P.bloom = Math.max(0, P.bloom - H.rec * dt); const k = Math.min(1, dt * 7), tp = P.rcP * k, ty = P.rcY * k; P.pitch = clamp(P.pitch - tp * H.back, -1.5, 1.5); P.yaw += ty * H.back; P.rcP -= tp; P.rcY -= ty; } } flashT -= dt; hitT -= dt; stepNades(dt); stepSeek(dt);
  const t = P.titan, out = t || P.dead > 0 || P.seq; if (out) { P.swapT = P.nadeT = P.meleeT = P.kitT = -1; }
  // the moves the hands make: each has its own clock, and the thing it does happens part way through
  if (P.swapT >= 0) { const was = P.swapT; P.swapT += dt; const SW = swapLen(); if (was < SW * .42 && P.swapT >= SW * .42) { if (P.weapon !== 1) P.mags[P.weapon] = P.ammo; P.weapon = P.swapTo; if (P.weapon !== 1) P.ammo = P.mags[P.weapon]; snd("raise"); } if (P.swapT >= SW) { P.swapT = -1; VM.bump(-1.2); } }
  if (P.nadeT >= 0) { P.fuse += dt; if (P.nadeHold && P.nadeT >= NADE * .4) { P.nadeT = NADE * .4 - dt; if (P.fuse >= 4) { P.nadeT = -1; P.nadeHold = false; P.ordCd = 18; snd("frag_blast"); blast(P.pos.clone().setY(P.pos.y + 1), 4.2, {}); hurtPilot(140); } } }
  if (P.nadeT >= 0) { P.nadeT += dt; if (!P.nadeOut && P.nadeT >= NADE * .5) { P.nadeOut = true; throwNade(); VM.bump(1.6); } if (P.nadeT >= NADE) P.nadeT = -1; }
  if (P.kitT >= 0) { P.kitT += dt; if (!P.kitHit && P.kitT >= KITU * .5) { P.kitHit = true; VM.bump(1.2); } if (P.kitT >= KITU) P.kitT = -1; }
  if (P.meleeT >= 0) { P.meleeT += dt; if (!P.meleeHit && P.meleeT >= KNIFE * .36) { P.meleeHit = true; knifeHit(); VM.bump(1); } if (P.meleeT >= KNIFE) P.meleeT = -1; }
  P.adsT = P.adsHeld && P.ads > .9 ? (P.adsT || 0) + dt : 0; P.ads += ((P.adsHeld && !t && !handsBusy() && P.reload <= 0 && P.dead <= 0 && !P.wall ? 1 : 0) - P.ads) * (1 - Math.exp(-dt * 12));
  const busy = handsBusy(), canFire = mouseDown && P.dead <= 0 && !P.mantle && !P.seq && !busy;
  if (chargeSnd && (t || P.weapon !== 1 || P.dead > 0 || busy)) { chargeSnd.stop(.05); chargeSnd = null; }
  if (t) { if (t.smartT > 0 && t.ammo <= 0) t.ammo = 1; if ((K.KeyR && t.ammo < PRIM[loOf(t).prim].mag && t.reload <= 0) || (t.ammo <= 0 && t.reload <= 0)) { t.reload = 2.2; snd("reload", { pitch: .6, gain: 1.2 }); } else if (loOf(t).prim === "rail") { const ok = P.dead <= 0 && !P.seq && t.fireCd <= 0 && t.reload <= 0 && t.ammo > 0; if (mouseDown && ok) t.chg = Math.min(1.2, t.chg + dt); else if (t.chg > 0) { if (ok) railShot(t); else t.chg = 0; } } else if (mouseDown && P.dead <= 0 && !P.seq && t.fireCd <= 0 && t.reload <= 0) fireCannon(t); }
  else if (busy) { }
  else if (P.weapon === 1 && P.atRl > 0) { P.charge = 0; P.lockOn = null; const R = atw().rl, u0 = 1 - P.atRl / R; P.atRl -= dt; if (u0 < .55 && 1 - P.atRl / R >= .55) { VM.bump(2); snd("at_" + (ATW[LOAD.anti] ? LOAD.anti : "rail") + "_seat"); } if (P.atRl <= 0) { P.atRl = 0; const n = Math.min(atw().mag - P.atMag, P.atRes); P.atMag += n; P.atRes -= n; } }
  else if (P.weapon === 1 && (P.atMag <= 0 || (K.KeyR && P.atMag < atw().mag && P.atRes > 0))) { P.charge = 0; P.lockOn = null; if (chargeSnd) { chargeSnd.stop(.05); chargeSnd = null; } if (P.atRes > 0) { P.atRl = atw().rl; snd("at_reload"); } else if (canFire && P.fireCd <= 0) { P.fireCd = 1.2; snd("at_empty"); say("Out of anti-Titan rounds. A supply crate, a battery or your drop point fills you back up.", 2.5); } }
  else if (P.weapon === 1 && LOAD.anti === "seeker") { let tg = null; if (canFire && P.fireCd <= 0) { aimRay(0); let bs = .14; const see = (ref, x, y, z, kind) => { const dx = x - _o.x, dy = y - _o.y, dz = z - _o.z, d = Math.hypot(dx, dy, dz); if (d > 130 || (kind === "t" && (ref.smokeT > 0 || smokeAt(x, z)))) return; const off = Math.acos(clamp((dx * _d.x + dy * _d.y + dz * _d.z) / d, -1, 1)); if (off < bs && rayWorld(_o, V3(dx / d, dy / d, dz / d), d) >= d - 1.5) { bs = off; tg = { ref, kind, at: V3(x, y, z) }; } };
      for (const q of TITANS) if (q.alive && q.team === "foe") see(q, q.pos.x, q.pos.y + q.h * .55, q.pos.z, "t"); for (const v of VEH) if (v.alive && v.side === "foe") see(v, v.pos.x, groundH(v.pos.x, v.pos.z) + (v.def.veh.hover || 1.2), v.pos.z, "v"); }
    if (tg) { if (P.lockOn !== tg.ref) { P.lockOn = tg.ref; P.charge = 0; snd("at_seeker_lock"); } P.charge += dt / 1.35; if (tg.kind === "t") { tg.ref.threatT = .5; tg.ref.threatAt = P.pos.clone(); if (tg.ref.remote != null && performance.now() - lockSent > 300) { lockSent = performance.now(); relay("lockw", [tg.ref.remote], false); } } if (P.charge >= 1) { P.charge = 0; P.fireCd = .6; P.atMag--; P.lockOn = null; P.kick = 1; VM.kick(3.4); flashT = .08; snd("at_seeker_fire"); const from = muzzleAt(.2, .16, .8); tracer(from, toU(tg.at), "#ffb060", 6000, 2.2); flash(from, "#ffb060", 2400, .14); netShot(tg.at, 1);
        mkSeek(from, tg); } } else { P.lockOn = null; P.charge = Math.max(0, P.charge - dt * 2.5); } }
  else if (P.weapon === 1 && LOAD.anti === "mag") { P.charge = 0; if (canFire && P.fireCd <= 0) { P.fireCd = .95; const n = Math.min(2, P.atMag); P.atMag -= n; for (let i = 0; i < n; i++) later(i * .14, () => { if (P.dead > 0 || P.titan) return; aimRay(.008); VM.kick(2.2); flashT = .06; snd("at_mag_fire"); launch(_o.clone().addScaledVector(_f, .7).addScaledVector(_u, -.12), _d.clone().multiplyScalar(34).add(V3(0, 1.2, 0)).addScaledVector(P.vel, .3), 28 / 34, "mag"); const g = NADES[NADES.length - 1]; if (g) g.from = P.pos.clone(); }); } }
  else if (P.weapon === 1 && LOAD.anti === "arc") { P.charge = 0; if (canFire && P.fireCd <= 0) { P.fireCd = 1.4; P.atMag--; aimRay(0); VM.kick(3); flashT = .08; snd("at_arc_fire"); launch(_o.clone().addScaledVector(_f, 1), _d.clone().multiplyScalar(16), 6, "orb"); } }
  else if (P.weapon === 1) { if (canFire && P.fireCd <= 0) { if (!chargeSnd) chargeSnd = snd("charge_up"); P.charge += dt / .85; if (P.charge > .3) railThreat(); if (P.charge >= 1 - V4.guns.railGlint / .85 && !P.glinted) { P.glinted = true; railGlint(P.pos.x, P.pos.y + 1.5, P.pos.z, true); } if (P.charge >= 1) fireCharge(); } else { if (chargeSnd) { chargeSnd.stop(.05); chargeSnd = null; } P.charge = Math.max(0, P.charge - dt * 2); if (P.charge < .3) P.glinted = false; } }
  else if (P.tube && P.reload > 0) { const T = P.tube, w = pw(); if (canFire && P.fireCd <= 0 && P.ammo > 0) { P.reload = 0; P.tube = null; fireCarbine(); }
    else { T.t += dt; const done = T.e > 0 ? (T.t < T.e ? Math.floor(T.er * T.t / T.e + 1e-6) : T.er + clamp(Math.floor((T.t - T.e) / T.beat + 1e-6), 0, T.need - T.er)) : clamp(Math.floor((T.t - T.intro) / T.beat), 0, T.need); while (T.got < done) { T.got++; P.ammo = Math.min(w.mag, P.ammo + 1); snd("wpn_" + (P.weapon === 0 ? LOAD.weapon : sideK()) + "_round"); VM.bump(.6); } P.reload = Math.max(0, T.total - T.t); if (P.reload <= 0) P.tube = null; } }
  else { if (P.reload > 0) { const R = pw().reload, u0 = 1 - P.reload / R; P.reload -= dt * (gunKind() === "lmg" && P.grounded && K.KeyC && P.crouchLatch ? R / V4.guns.lmgCrouchReload : 1); const u1 = 1 - P.reload / R; if (u0 < .27 && u1 >= .27) VM.bump(-.8); if (u0 < .655 && u1 >= .655) { VM.bump(2.2); snd("wpn_" + (P.weapon === 2 ? sideK() : PW[LOAD.weapon] && !PW[LOAD.weapon].side ? LOAD.weapon : "carbine") + "_seat"); } if (u0 < .87 && u1 >= .87) VM.bump(-1.6); if (P.reload <= 0) P.ammo = pw().mag; }
    else if ((K.KeyR && P.ammo < pw().mag) || P.ammo <= 0) { const w = pw(); P.tube = null; if (w.tube) { const tb = EMBER.tubeFor(gunKind(), w.mag) || w.tube, need = w.mag - Math.max(0, P.ammo); P.tube = tubePlan(tb, need, P.ammo <= 0, w.mag); P.reload = P.tube.total; } else P.reload = w.reload; snd("wpn_" + (P.weapon === 2 ? sideK() : PW[LOAD.weapon] && !PW[LOAD.weapon].side ? LOAD.weapon : "carbine") + "_reload"); } else if (canFire && P.fireCd <= 0) fireCarbine(); }
  const s = hs(), moving = P.grounded && !P.sliding && !t ? Math.min(1, s / 9) : 0; P.bob += dt * (5 + s * .9) * (moving > 0 ? 1 : 0);
  const scoped = SCOPED[gunKind()] && P.ads > .82; VS.visible = !EMBER.tpv && !t && P.dead <= 0 && !P.seq && !MAP.on && started && !scoped; VS.kind = gunKind(); VS.charge = P.weapon === 1 ? P.charge : 0; VS.ads = P.ads; VS.ammo = P.weapon === 1 ? P.atMag : P.ammo; VS.reload = P.weapon === 1 ? (P.atRl > 0 ? clamp(1 - P.atRl / atw().rl, 0, 1) : -1) : P.reload > 0 ? (P.tube ? clamp(P.tube.t / (P.tube.t + P.reload), 0, 1) : clamp(1 - P.reload / pw().reload, 0, 1)) : -1; VS.tube = P.weapon !== 1 && P.reload > 0 && P.tube ? P.tube : null; VS.swap = P.swapT >= 0 ? P.swapT / swapLen() : -1; VS.swapFrom = P.swapFrom; VS.nade = P.nadeT >= 0 ? P.nadeT / NADE : -1; VS.melee = P.meleeT >= 0 ? P.meleeT / KNIFE : -1; VS.kit = P.kitT >= 0 ? P.kitT / KITU : -1; VS.kitKind = LOAD.kit; VS.cook = P.nadeT >= 0 && !!P.nadeHold; VS.nadeLen = NADE; VS.kitLen = KITU; VS.knifeLen = KNIFE; VS.ord = LOAD.ord;
  VS.speed = s; VS.grounded = P.grounded; VS.vy = P.vel.y; VS.vy0 = P.vyWas || 0; P.vyWas = P.vel.y; VS.sliding = P.sliding; VS.mantle = !!P.mantle; VS.roll = P.roll; VS.dip = P.dip; VS.yaw = P.yaw; VS.pitch = P.pitch; VS.firing = mouseDown || P.fireCd > -.25; if (EMBER.step(dt, VS, P)) VS.visible = false; VM.step(dt, VS);
  if (t) cockpitGun(t.mech, loOf(t)); gun.visible = !!t; cannon.visible = !!t && CK.mode === "on"; fist.visible = cannon.visible && t.punch > 0; if (fist.visible) { const u = Math.sin(clamp(1 - t.punch / .45, 0, 1) * Math.PI); fist.position.set(-.5 + u * .3, -.75 + u * .35, -.6 - u * .9); }
  if (t) { const tr = t.reload > 0 ? Math.sin(Math.min(1, (2.2 - t.reload) / 2.2) * Math.PI) : 0, wb = Math.sin(t.walk * 1.1); cannon.position.set(CR ? .5 : .66, (CR ? -.4 : -.6) - tr * (CR ? .3 : .4) + Math.abs(wb) * .02, (CR ? -1.15 : -.5) + P.kick * .1); cannon.rotation.set(P.kick * .03 + tr * .5, .04, CR ? -tr * .35 : 0); if (CR) { const re = t.reload > 0 ? clamp(1 - t.reload / 2.2, 0, 1) : -1, k = (a, b) => clamp((re - a) / (b - a), 0, 1); CR.mag.visible = re < 0 || re < .33 || re > .52; CR.mag.position.y = re < 0 ? 0 : re < .33 ? -.9 * k(.22, .32) : -1.4 * (1 - k(.58, .68)); CR.g.position.set(0, .1, 1.0); CR.g.rotation.set(0, 0, 0); } }
  flashM.visible = flashT > 0 && (!!t || VS.visible); if (flashM.visible) { if (t) { flashM.position.set(CR ? .5 : .66, CR ? -.33 : -.52, CR ? -2.36 : -2.0); flashM.scale.setScalar(2.6); } else { flashM.position.copy(VM.muzzle); flashM.position.z -= .05; flashM.scale.setScalar(P.weapon === 1 ? 1.5 : .9); } flashM.rotation.z = rnd() * 3; }
}

/* ---------- the run ---------- */
function checkDone() {}
function restart() { for (const rp of RPS.values()) rp.titan = null; for (const t of TITANS) scene.remove(t.rig.root); TITANS.length = 0; for (const h of HUSKS) scene.remove(h.root); HUSKS.length = 0; for (const r of ROCKETS) scene.remove(r.mesh); ROCKETS.length = 0; P.seq = null; CK.mode = "off"; for (const D of DROPS) scene.remove(D.pod); DROPS.length = 0; LATER.length = 0; foeCalled = false; P.mine = null; P.meter = 0; P.weapon = 0; P.charge = 0;
  resetBattle(); respawn(); if (MAP.on) setMap(false); runT = 0; runOn = true; runDone = false; say("");
  campDone = false; P.campCore = 0; P.campAssets = 1; P.campRate = 1; P.campDmg = 1;
  WEATHER.state.weather = PLAN && PLAN.indoor ? "clear" : (PLAN && PLAN.weather) || CFG.weather;   // a planet brings its own weather
  if (!B.mp && pendingFor(MAPKEY)) { const k = battleSetup(); if (k.weather && !(PLAN && PLAN.indoor)) WEATHER.state.weather = k.weather; P.meter = Math.min(100, k.meter); B.supply.you = Math.max(0, B.supply.you + k.cp); if (OP.atk === "you") { OP.max = Math.max(3, OP.max + k.tickets); OP.tickets = OP.max; } P.campCore = k.core; P.campAssets = k.assets; P.campRate = k.rate; P.campDmg = k.dmg;
    if (k.strike) { if (!B.assets.includes("strike")) B.assets.push("strike"); B.supply.you += 180; }
    if (k.turrets) for (const p of POINTS) if (p.sector < k.turrets) deploy("you", "turret", false, [p.x + 3, p.z + 3]);
    if (k.notes.length) later(1.5, () => say("The campaign gives you: " + k.notes.join(". ") + ".", 7)); }
  if (!B.mp && firstTime()) for (const [t, m] of FIRST_MATCH) later(t, () => say(m, 7));
  { const wp = !B.mp && pendingWar(MAPKEY); if (wp && WS.s.enlist) later(1.5, () => say(`War match on ${SYSTEMS[wp.id].name} for the ${FACS[WS.s.enlist.fac].name}. A win pushes the front.`, 6)); } }
let campDone = false;
function campWatch() { if (campDone || B.mp || !B.over || !pendingFor(MAPKEY)) return; campDone = true; const msg = campResolve(B.over === "you", OP.max ? Math.min(1, OP.tickets / OP.max) : 0, OP.sector); say(msg + " Press T to go back to the war.", 0); }

/* ---------- input ---------- */
const cv = renderer.domElement;
/* A refused lock is usually the browser's cool-down (Chrome refuses a new lock for about a second after Escape frees the mouse),
   not a browser without pointer lock. Falling back to free-cursor look for good on that one refusal left the cursor to hit the
   bottom of the screen, and then the view couldn't go down any further (P100). Now only repeated refusals outside the cool-down,
   or no pointer lock at all, switch to free-cursor look; otherwise the field says "click to take the mouse back". */
/* P104 F8 look readout: everything that decides where the view points, for a screenshot when the view stops going down.
   "last down move" is when the browser last reported the mouse going down: if that stays fresh while the view is stuck, the
   game is dropping the moves ("ignored" says why); if it goes stale while you pull down, the browser isn't sending them. */
const LOOK = { on: false, dy: 0, n: 0, downAt: 0, why: "", el: Object.assign(document.createElement("pre"), { id: "lookdbg" }) };
LOOK.el.style.cssText = "display:none;position:fixed;left:10px;top:120px;z-index:60;margin:0;padding:8px 10px;background:rgba(0,0,0,.72);color:#bfe;font:12px/1.35 monospace;pointer-events:none;white-space:pre";
document.body.appendChild(LOOK.el);
function lookDbg() { if (!LOOK.on) return; const D = 180 / Math.PI, f = (v) => (v * D).toFixed(1) + "\u00b0", tot = cam.rotation.x;
  LOOK.el.textContent = ["LOOK READOUT  P" + (window.AB_BUILD || "?") + "  (F8 hides)",
    "pitch " + f(P.pitch) + "   limits " + f(-1.5) + " .. " + f(1.5) + "   camera " + f(tot),
    "offsets  gun kick " + f(VM.cam.pitch) + "  clip shake " + f(EMBER.cam.p) + "  roll " + f(P.roll + VM.cam.roll + EMBER.cam.r),
    "recoil to settle " + f(P.rcP || 0) + "   since last shot " + (P.rcT || 0).toFixed(2) + " s",
    "mouse  locked " + locked + "  free-cursor " + noLock + "  refusals " + lockFails + "  lock element " + (document.pointerLockElement ? document.pointerLockElement.tagName : "none"),
    "moves " + LOOK.n + "  last down move " + (LOOK.downAt ? ((performance.now() - LOOK.downAt) / 1000).toFixed(1) + " s ago" : "never") + "  last dy " + LOOK.dy + "  ignored: " + (LOOK.why || "no"),
    "state  wall " + !!P.wall + "  mantle " + !!P.mantle + "  slide " + !!P.sliding + "  ground " + !!P.grounded + "  seq " + (P.seq ? P.seq.kind : "none") + "  titan " + !!P.titan,
    "       map " + !!MAP.on + "  panel " + !!panelOpen + "  wheel " + !!OW.on + "  3rd person " + !!EMBER.tpv + "  dead " + (P.dead > 0) + "  reload " + (P.reload || 0).toFixed(2)].join("\n"); }
let lockFails = 0, unlockAt = -1e9;
let lockReq = null;
function lockFailed() { const q = lockReq; lockReq = null; if (!q || performance.now() - unlockAt < 1600) return; if (++lockFails >= 4) noLock = true; }   // P104: Chrome reports one refusal twice (the pointerlockerror event and the promise), so each request now counts once; two clicks used to count as four
function wantLock() { if (!cv.requestPointerLock) { noLock = true; return; } lockReq = {}; try { const r = cv.requestPointerLock(); if (r && r.catch) r.catch(lockFailed); } catch (e) { lockFailed(); } }
document.addEventListener("pointerlockchange", () => { const was = locked; locked = document.pointerLockElement === cv;  if (locked) { lockFails = 0; noLock = false; } else unlockAt = performance.now(); if (!locked) { mouseDown = false; for (const k in K) K[k] = false; if (was && started && !panelOpen && !MAP.on) openSettings(); } });   // Escape frees the mouse, and that is the way into Settings
document.addEventListener("pointerlockerror", lockFailed);
const active = () => started && !panelOpen && (locked || noLock || MAP.on);
function toggleMap() { if (MAP.on) { setMap(false); wantLock(); } else { setMap(true); for (const k in K) K[k] = false; mouseDown = false; if (document.pointerLockElement) document.exitPointerLock(); } }
function useKey() { if (P.seq || P.titan || P.rodeo) return; const near = (t, r) => t.alive && t.doom <= 0 && Math.hypot(t.pos.x - P.pos.x, t.pos.z - P.pos.z) < r && Math.abs(t.pos.y - P.pos.y) < 9;
  if (P.battery) { const f = TITANS.find((t) => t.team === "you" && near(t, 7)); if (f) { giveBattery(f); return; } }
  const m = P.mine; if (m && near(m, 7) && Math.abs(m.pos.y - P.pos.y) < 6) { startEnter(m); return; }
  const foe = TITANS.find((t) => t.team !== "you" && near(t, 5.5)); if (foe) startRodeo(foe); }
addEventListener("keydown", (e) => { if (started && !panelOpen && e.ctrlKey) e.preventDefault(); if (e.repeat) return; if (started && ["Space", "Tab", "KeyC", "KeyR", "KeyE", "KeyV", "KeyQ", "KeyF", "KeyG", "KeyX", "Digit1", "Digit2", "Digit3"].includes(e.code)) e.preventDefault();
  if (e.code === "F8") { e.preventDefault(); LOOK.on = !LOOK.on; LOOK.el.style.display = LOOK.on ? "block" : "none"; return; }
  if (e.code === "KeyP" && started && !MAP.on) { togglePanel(); return; }
  if (e.code === "Tab" && started && !panelOpen) { toggleMap(); return; }
  if (MAP.on) { MAP.keys[e.code] = true; if (e.code === "KeyT") again(); return; }
  if (!active()) return; const code = e.code === "ControlLeft" ? "KeyC" : e.code; K[code] = true;
  if (code === "Space") P.jumpBuf = .14; if (code === "KeyT") again(); if (code === "KeyH") EMBER.tpv = !EMBER.tpv; if (code === "KeyJ") EMBER.toggleFeel(); if (code === "KeyI") EMBER.inspect(); if (code === "KeyE" && P.dead <= 0) useKey(); if (code === "KeyV" && P.dead <= 0 && !P.titan) tryCallTitan();
  if (code === "KeyB" && !e.repeat && P.titan) K._eject = true;
  if (code === "Space") K._dash = !!P.titan; if (code === "KeyF") { if (P.titan) K._pulse = true; else startKnife(); } if (P.titan && !e.repeat) { if (code === "KeyV") K._punch = true; if (code === "KeyQ") K._rockets = true; if (code === "KeyE") K._wall = true; if (code === "KeyX") K._core = true; if (code === "KeyC") K._smoke = true; } if (code === "KeyZ" && !e.repeat) { ftDown.a = performance.now(); } if (code === "KeyB" && !e.repeat && !P.titan) { ftDown.b = performance.now(); } if (code === "KeyG" && !P.titan) startNade();
  if (!P.titan && (code === "Digit1" || code === "Digit2" || code === "Digit3")) startSwap(code === "Digit1" ? 0 : code === "Digit2" ? 1 : 2); if (code === "KeyQ" && !P.titan && !e.repeat) useKit();
  if (!runOn && !runDone && ["KeyW", "KeyA", "KeyS", "KeyD"].includes(code)) runOn = true; });
addEventListener("keyup", (e) => { K[e.code === "ControlLeft" ? "KeyC" : e.code] = false; MAP.keys[e.code] = false; });
addEventListener("blur", () => { for (const k in K) K[k] = false; mouseDown = false; });
cv.addEventListener("mousedown", (e) => { if (!started || panelOpen) return; if (!locked) { wantLock(); if (!noLock) return; } if (e.button === 1) { e.preventDefault(); owOpen("mouse"); return; } if (OW.on) { if (e.button === 0) owClick(); return; } if (e.button === 0) mouseDown = true; if (e.button === 2 && P.titan) { const pr = loOf(P.titan).prim; if (pr === "vulcan") { P.titan.vmode = P.titan.vmode === "long" ? "close" : "long"; say(P.titan.vmode === "long" ? "Barrels on long precision." : "Barrels on close spread.", 1.4); snd("ti_vmode"); } else if (PRIM[pr].alt) P.adsHeld = true; else K._rockets = true; } if (e.button === 2 && !P.titan) P.adsHeld = true; });
addEventListener("mouseup", (e) => { if (e.button === 1) owClose(); if (e.button === 0) mouseDown = false; if (e.button === 2) P.adsHeld = false; });
addEventListener("mousemove", (e) => { LOOK.dy = e.movementY; LOOK.n++; LOOK.why = OW.on ? "order wheel" : !started ? "menu" : panelOpen ? "panel open" : !(locked || noLock || MAP.on) ? "mouse not taken" : MAP.on ? "map" : P.dead > 0 ? "dead" : P.seq ? "climbing in/out" : ""; if (e.movementY > 0) LOOK.downAt = performance.now(); if (OW.on) { owMove(e.movementX, e.movementY); return; } if (!active() || MAP.on || P.dead > 0 || P.seq) return; const k = .0022 * CFG.sens * (P.titan ? (myBlind > 0 ? .4 : .8) * (P.titan.slowT > 0 ? .55 : 1) : 1) * (1 - (P.ads || 0) * pw().zoom * 1.2); P.yaw -= e.movementX * k; P.pitch = clamp(P.pitch - e.movementY * k, -1.5, 1.5); });
cv.addEventListener("contextmenu", (e) => e.preventDefault());

/* ---------- screen furniture ---------- */
const msg = $("msg"); function say(t, secs = 0) { msg.textContent = t; msg.style.display = t ? "block" : "none"; sayT = secs; }
function begin(lock = true) { for (const k in MST) MST[k] = 0; prevEnd(true); if (SND) SND.start(); saveLoad(); GARAGE.leave(); started = true; $("start").style.display = "none"; document.body.classList.remove("menu-up", "menu-noplay"); $("hud").style.display = "block"; restart(); if (lock) wantLock(); }
$("go").onclick = () => { if (UI.mode === "war" && !pendingWar(MAPKEY)) { warDeploy(); return; } if (UI.mode === "lobby") { if (NET.role === "host") hostStart(false); return; } if (NET.open) return; begin(); };   // the ready bar's button: Drop in alone, or Start match for a host
/* ---------- going back to a match ----------
   Every few seconds the match you are in is noted in this browser. A match against the machine keeps where the
   operation stands: the sector, the tickets, who holds each point, both sides' Command Points and your Titan meter. The
   troops on the field are not kept, so both sides send theirs again. A match with other people keeps the host's code,
   and going back joins it again in your old seat, which the host holds for you. A host cannot go back: when the host
   leaves, the match is over. A note is dropped when its match ends, and after six hours. */
const lastGet = () => { try { const d = JSON.parse(localStorage.getItem("ab-last") || "null"); return d && Date.now() - d.at < 6 * 3600e3 ? d : null; } catch (e) { return null; } }, lastSet = (d) => { try { if (d) localStorage.setItem("ab-last", JSON.stringify(d)); else localStorage.removeItem("ab-last"); } catch (e) {} };
let lastT = 3;
function lastStep(dt) { lastT -= dt; if (lastT > 0) return; lastT = 4; if (B.over) { lastSet(null); return; } const base = { at: Date.now(), key: MAPKEY, field: PLAN.name, sector: OP.sector, of: SECN, atk: OP.atk === "you" };
  if (B.mp === "guest") lastSet({ ...base, kind: "mp", code: NET.code, name: MY.name || "" }); else if (!B.mp && !pendingFor(MAPKEY)) lastSet({ ...base, kind: "solo", phase: OP.phase, tickets: OP.tickets, max: OP.max, batt: OP.batt, pts: POINTS.map((p) => [p.owner || "", Math.round(p.prog * 100) / 100]), cp: [Math.round(B.supply.you), Math.round(B.supply.foe)], meter: Math.round(P.meter) }); }
function lastCard() { const d = lastGet(), e = $("rejoin"); if (!d || started) { e.hidden = true; return; } const mins = Math.max(1, Math.round((Date.now() - d.at) / 60000)); e.hidden = false;
  const sz = ({ s: "1v1", m: "2v2", l: "3v3" })[(String(d.key).split("-")[2] || "s")[0]] || "";
  e.innerHTML = `<div class="rj-top"><b>Last match</b><button class="rj-x" id="rj-drop" title="Forget it">✕</button></div><p>${esc(d.field || "A field")} ${sz} · ${d.atk ? "attacking" : "defending"} sector <span class="num">${d.sector + 1}/${d.of}</span> · <span class="num">${mins}</span> min ago${d.kind === "mp" ? ` · code <span class="num">${esc(d.code)}</span>, only while the host still plays` : ". Troops are not kept."}</p><button id="rj-go">Resume</button>`;
  $("rj-drop").onclick = () => { lastSet(null); lastCard(); snd("ui_click", { pitch: .8 }); }; $("rj-go").onclick = () => { try { if (d.kind === "mp") { sessionStorage.setItem("ab-map-join", d.key); sessionStorage.setItem("ab-autojoin", JSON.stringify({ code: d.code, name: d.name })); location.reload(); } else { sessionStorage.setItem("ab-resume", "1"); if (d.key === MAPKEY) location.reload(); else pickMap(d.key); } } catch (err) {} }; }
function resume() { const d = lastGet(); if (!d || d.kind !== "solo" || d.key !== MAPKEY) return; begin(false); OP.sector = Math.min(d.sector, SECN - 1); OP.phase = "fight"; OP.t = 0; OP.max = d.max; OP.tickets = d.tickets; OP.batt = d.batt; POINTS.forEach((p, i) => { const q = d.pts[i]; if (q) { p.owner = q[0] || null; p.prog = q[1]; } });
  B.supply.you = d.cp[0]; B.supply.foe = d.cp[1]; P.meter = d.meter; setHomes(); respawn(); say("You are back in. Sector " + (OP.sector + 1) + " of " + SECN + ". Click to take the controls.", 5); }
lastCard(); try { if (sessionStorage.getItem("ab-resume")) { sessionStorage.removeItem("ab-resume"); setTimeout(resume, 400); } } catch (e) {}
const PAINTS = ["#c45a1e", "#3f6f9a", "#5c7f36", "#b0312a", "#c9a03a", "#e2d0ae"];
function masteryRow(id) { const L = levelOf(id), nx = xpNext(id), T = TECH[id], tp = tpFree(id), t = MAST.tiers[id] || {}; let h = `<br><em>Level ${L}${nx ? " · " + nx[0] + " of " + nx[1] + " XP to the next" : " · mastered"}${T ? " · " + tp + " Tech Point" + (tp === 1 ? "" : "s") + " to spend" : ""}</em>`;
  if (T) for (const br of ["a", "b"]) { const n = t[br] || 0, worn = MAST.pick[id] === br && n > 0, cost = [1, 1, 2][n]; h += `<br><span class="tech"><button data-wear="${id}:${br}" class="${worn ? "on" : ""}" ${n ? "" : "disabled"}>${worn ? "Worn" : "Wear"}</button> <strong>${T[br].name}</strong>${T[br].tag ? ` <em>${T[br].tag}</em>` : ""} ${T[br].tiers.map((x, i) => `<i class="${i < n ? "got" : ""}">${i + 1}. ${x}</i>`).join(" ")} ${n < 3 ? `<button data-tier="${id}:${br}" ${tp >= cost ? "" : "disabled"}>Open tier ${n + 1} (${cost})</button>` : ""}</span>`; }
  return h; }
/* One file holds everything this browser knows about you: loadout, battlegroups, assets, mastery and tech, and settings. */
function exportSave() { const data = { app: "afterburn", v: 1, when: new Date().toISOString(), load: LOAD, mastery: MAST, cfg: CFG, campaign: CAMP.s, meta: META, war: WS.s }, a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: "application/json" })); a.download = "afterburn-save.json"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
function importSave(file, note) { const r = new FileReader(); r.onload = () => { try { const d = JSON.parse(r.result); if (d.app !== "afterburn" || !d.load) throw new Error("not a save"); localStorage.setItem("mf-fps-load", JSON.stringify(d.load)); if (d.mastery) localStorage.setItem("ab-mastery", JSON.stringify(d.mastery)); if (d.cfg) localStorage.setItem("mf-fps-cfg3", JSON.stringify(d.cfg)); if (d.campaign) localStorage.setItem("ab-campaign", JSON.stringify(d.campaign)); if (d.meta) localStorage.setItem("ab-meta", JSON.stringify(d.meta)); if (d.war) localStorage.setItem("ab-war", JSON.stringify(d.war)); note.textContent = "Loaded. The page will start again with it."; setTimeout(() => location.reload(), 900); } catch (e) { note.textContent = "That file is not an Afterburn save."; } }; r.readAsText(file); }
function buildCampaign() { const host = $("camp"); if (!host) return; const s = CAMP.s;
  if (!s) { host.innerHTML = `<h2>Galactic Conquest</h2><p class="note">Nine systems lie between Aegis Prime and Haven Outpost. You play one side and the machine plays the other. Each turn you collect War Credits, spend them on fleets, garrisons and Bonus Cards, and move one Strike Fleet one jump. A fleet that arrives over an enemy system starts an operation on the ground, and you fight it. The systems you hold help you in every battle, and how a battle ends carries into the next. Take their capital, hold three quarters of the map for two turns, or leave them with no fleet and no means to build one.</p><div class="row"><button data-camp="new" class="on">Begin as the ${FACTIONS[LOAD.side].name}</button></div><p class="note">You go to war as the faction chosen on the Faction tab. The Directorate earns a tenth more and pays less for fleets and garrisons. The Coalition pays less for Bonus Cards, and its fleets may jump twice when the first jump is through its own space.</p>`; return; }
  const me = s.fac, col = (o) => (o === me ? "#8fe0f0" : o ? "#ff7a5a" : "#8a8272"), N = Object.values(s.nodes), sel = s.nodes[s.sel] || null, pend = s.pending, lanes = [], mine = s.fleets.filter((q) => q.f === me), fs = mine.find((q) => q.id === s.fsel), can = fs && !s.moved ? fleetReach(fs) : []; for (const n of N) for (const a of n.adj) if (a > n.id) lanes.push([n, s.nodes[a]]);
  const fleetsAt = (id, f) => s.fleets.filter((q) => q.at === id && q.f === f).length, your = s.phase === "you" && !s.over && !pend;
  let act = "";
  if (s.over) act = `<p class="note"><b>${s.over === "won" ? "The war is won." : "The war is lost."}</b></p>`;
  else if (pend) act = `<p class="note">A battle is waiting on <b>${s.nodes[pend.id].name}</b>: you ${pend.role === "a" ? "attack" : "defend"}${pend.card ? ", with " + CCARDS[pend.card].name : ""}. ${pend.key === MAPKEY ? "The field is loaded. Go to Play and drop in alone." : ""}</p><div class="row">${pend.key === MAPKEY ? "" : `<button data-camp="resume" class="on">Load the field</button>`}<button data-camp="concede">Call it off (counts as lost)</button></div>`;
  else if (s.phase === "defend") { const t = s.nodes[s.threat]; act = `<p class="note">Their fleet is over <b>${t.name}</b> (garrison ${t.gar}). Pick a Bonus Card below if you want one for this fight.</p><div class="row"><button data-camp="defend" class="on">Defend it yourself</button><button data-camp="auto">Leave it to the garrison</button></div>`; }
  else { act = `<h2>Fleets <span class="pts">${mine.length} of ${fleetCap(me)}${s.moved ? " · you have moved this turn" : " · one fleet may move one jump"}</span></h2><div class="row">${mine.map((q, i) => `<button data-fleet="${q.id}" class="${s.fsel === q.id ? "on" : ""}">Fleet ${i + 1} at ${s.nodes[q.at].name}${q.dep ? " (depleted)" : ""}</button>${q.dep ? `<button data-resup="${q.id}" ${s.credits[me] >= campCost(me, "resupply") ? "" : "disabled"}>Resupply (${campCost(me, "resupply")})</button>` : ""}`).join("") || "<span class='note'>You have no fleet.</span>"}<button data-camp="fleet" ${s.credits[me] >= campCost(me, "fleet") && mine.length < fleetCap(me) ? "" : "disabled"}>Build a fleet (${campCost(me, "fleet")})</button></div>
      <p class="note">${fs ? (s.moved ? "You have already moved this turn." : "Pick a lit system to send this fleet there. An enemy system means an assault; an empty one is taken without a fight.") : "Pick a fleet, then a system for it."}</p>`;
    if (sel) { const T = CTYPES[sel.type]; act += `<p class="note"><b>${sel.name}</b> · ${T.name} · ${sel.owner === me ? "yours" : sel.owner ? "theirs" : "nobody's"} · garrison ${sel.gar} · ${({ day: "clear days", clear: "long dusk", overcast: "overcast", rain: "rain", storm: "storms", snow: "snow", fog: "fog" })[sel.wx] || "clear"}<br>${T.perk}</p><div class="row">${fs && canMove(fs.id, sel.id) ? `<button data-camp="move" class="on">${sel.owner && sel.owner !== me ? "Assault " : "Send the fleet to "}${sel.name}</button>` : ""}${sel.owner === me ? `<button data-camp="fortify" ${s.credits[me] >= campCost(me, "fortify") ? "" : "disabled"}>Strengthen the garrison (${campCost(me, "fortify")})</button>` : ""}</div>`; }
    act += `<div class="row"><button data-camp="endturn">End the turn</button></div>`; }
  const cards = s.over ? "" : `<h2>Bonus Cards <span class="pts">one may be played in each operation · ${campCost(me, "card")} War Credits each</span></h2><div class="cat">${Object.entries(CCARDS).map(([k, c]) => { const n = s.cards[me].filter((x) => x === k).length; return `<div class="${s.play === k ? "in" : ""}"><b>${n || "·"}</b><span><strong>${c.name}</strong><br>${c.desc}</span><span class="cbtns">${your || s.phase === "defend" ? `<button data-buy="${k}" ${s.credits[me] >= campCost(me, "card") && s.phase === "you" ? "" : "disabled"}>Buy</button>` : ""}${n ? `<button data-play="${k}" class="${s.play === k ? "on" : ""}">${s.play === k ? "Will be played" : "Play in the next fight"}</button>` : ""}</span></div>`; }).join("")}</div>`;
  host.innerHTML = `<h2>Galactic Conquest <span class="pts">Turn ${s.turn} · ${s.credits[me]} War Credits · ${N.filter((n) => n.owner === me).length} of ${N.length} systems</span></h2>
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" style="width:100%;height:300px;background:rgba(10,9,8,.55);border:1px solid #5a4630">${lanes.map(([a, b]) => `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="#5a4630" stroke-width=".5" vector-effect="non-scaling-stroke"/>`).join("")}</svg>
    <div style="position:relative;height:0">${N.map((n) => `<button data-node="${n.id}" style="position:absolute;left:${n.x}%;top:${-300 + n.y * 3}px;transform:translate(-50%,-50%);padding:2px 7px;font-size:12px;border-color:${can.includes(n.id) ? "#f2c46a" : col(n.owner)};color:${col(n.owner)};background:${s.sel === n.id ? "#3a2a12" : "rgba(20,16,12,.92)"}">${n.type === "capital" ? "★ " : ""}${n.name}${"▲".repeat(fleetsAt(n.id, me))}<span style="color:#ff7a5a">${"▼".repeat(fleetsAt(n.id, otherFac(me)))}</span>${s.threat === n.id ? " ⚠" : ""}</button>`).join("")}</div>
    <p class="note">▲ your fleets · <span style="color:#ff7a5a">▼</span> theirs · Standing perks: ${standing().join(", ") || "none yet"}.</p>${act}${cards}<p class="note">${s.log.slice(0, 6).join("<br>")}</p><div class="row"><button data-camp="end">${s.over ? "Clear the map for a new war" : "Give up this war"}</button></div>`; }
$("camp").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; const s = CAMP.s, d = b.dataset, side = () => { if (LOAD.side !== s.fac) { LOAD.side = s.fac; saveLoad(); } };
  if (d.node) { s.sel = d.node; } else if (d.fleet) { s.fsel = s.fsel === +d.fleet ? 0 : +d.fleet; } else if (d.resup) resupply(+d.resup); else if (d.buy) buyCard(d.buy); else if (d.play) setCard(d.play);
  else if (d.camp === "new") newCampaign(LOAD.side); else if (d.camp === "end") endCampaign(); else if (d.camp === "endturn") campEndTurn(); else if (d.camp === "fortify") fortify(s.sel); else if (d.camp === "fleet") buyFleet(); else if (d.camp === "auto") autoDefend();
  else if (d.camp === "move") { const key = moveFleet(s.fsel, s.sel); if (key) { side(); pickMap(key); return; } } else if (d.camp === "defend") { side(); pickMap(startDefence()); return; }
  else if (d.camp === "resume") { side(); pickMap(s.pending.key); return; } else if (d.camp === "concede") campResolve(false, 1, 0);
  buildCampaign(); });
/* ---------- the deck builder ----------
   Eight slots, each card once. Squads and machines go in LOAD.list, tactical assets in LOAD.assets; on screen they share
   the eight slots. A card is dragged from the collection onto a slot (or clicked) to go in, and dragged out (or clicked)
   to come out. Dropping a card on a full slot swaps it for the one there. */
const ROLEC = { "Takes points": "#f6c868", "Holds ground": "#c9a27a", "Breaks armour and clusters": "#ff8a5a", "Hunts pilots": "#e08ad8", "Keeps squads standing": "#8fe08a", "Cheap bodies": "#d9d2c2", "Flanks and steals points": "#f6c868", "Burns out a point": "#ff8a5a", "Pushes into fire": "#7fe3f5", "Shells points from afar": "#ff8a5a", "Shuts down Titans": "#7fe3f5", "Covers an angle": "#c9a27a", "Moves your front": "#8fe08a", "Mends and spots": "#8fe08a", "Mines a lane": "#ff8a5a", "Spots squads": "#7fe3f5", "Digs troops out of cover": "#ff8a5a", "Feeds your mechs": "#7fe3f5", "Earns Command Points": "#f6c868", "Wrecks placed assets": "#ff8a5a", "Pins a lane": "#c9a27a", "Steadies nearby squads": "#8fe08a" };
let DKF = null, DFILT = "all", DSORT = "cost", DPOP = "", DELARM = -1, LIBNOTE = ""; const TOPEN = new Set();   // which faction's deck is open in the builder, the collection's filter and order, and which cards have their tech open
const DF = () => (FACTIONS[DKF] ? DKF : LOAD.side), cid = (c) => (c.unit ? "u" : "a") + ":" + c.k;
const cardArt = (c) => { const th = c.unit ? thumbOf(DF(), c.k, "you") : ""; return `<span class="pc-art">${th ? `<img src="${th}" draggable="false">` : `<b>${c.d.icon}</b>`}</span>`; };
/* a drawn sign for every card, in the colour of its role */
const CARD_SVG = {
  assault: '<path d="M14 42V7"/><path d="M14 8h19l-5 7 5 7H14"/><path d="M8 42h12"/>',
  breachers: '<path d="M24 5l15 5v12c0 10-7 16-15 21-8-5-15-11-15-21V10z"/><path d="M24 13v22M17 22h14"/>',
  antiarmor: '<path d="M8 40l19-19"/><path d="M27 21l5-11 6 6-11 5z"/><path d="M38 6l5-2M41 11h5M35 3l1-3"/>',
  marksmen: '<circle cx="24" cy="24" r="12"/><path d="M24 5v9M24 34v9M5 24h9M34 24h9"/><circle class="f" cx="24" cy="24" r="2.5"/>',
  medics: '<path d="M19 7h10v12h12v10H29v12H19V29H7V19h12z"/>',
  grenadiers: '<circle cx="21" cy="29" r="11"/><path d="M21 18v-5h7M28 13l7-5"/><path d="M15 29h12M21 23v12"/>',
  runners: '<rect x="7" y="14" width="26" height="17" rx="2"/><path d="M33 19v7"/><path class="f" d="M21 16l-5 8h6l-4 8 9-10h-6l4-6z"/><path d="M30 40h12M38 36l4 4-4 4"/>',
  turret: '<rect x="15" y="11" width="17" height="11" rx="2"/><path d="M32 15h11M24 22l-10 19M24 22l10 19M24 22v19"/>',
  beacon: '<path d="M24 44V16M16 44h16"/><circle class="f" cx="24" cy="13" r="3"/><path d="M15 10a12 12 0 0 1 18 0M10 5a18 18 0 0 1 28 0"/>',
  drones: '<rect x="6" y="22" width="14" height="6" rx="2"/><rect x="28" y="22" width="14" height="6" rx="2"/><path d="M4 17h8M14 17h8M26 17h8M36 17h8M13 17v5M35 17v5"/><path d="M24 33v8M20 37h8"/>',
  volunteers: '<circle cx="13" cy="17" r="4.5"/><circle cx="24" cy="13" r="4.5"/><circle cx="35" cy="17" r="4.5"/><path d="M6 36q7-12 14 0M17 32q7-13 14 0M28 36q7-12 14 0"/>',
  skirmishers: '<path d="M8 11l13 13-13 13M22 11l13 13-13 13"/><path d="M38 14v20"/>',
  flamers: '<path d="M24 44c-10 0-14-8-11-16 2-5 6-8 6-15 7 4 9 10 8 15 2-2 3-5 3-8 6 5 8 12 5 18-2 4-6 6-11 6z"/><path d="M24 44c-4 0-6-4-4-8 1-2 3-4 3-7 4 3 6 7 4 11-1 2-2 4-3 4z"/>',
  haulers: '<rect x="9" y="22" width="30" height="20" rx="1"/><path d="M9 30h30M19 22v20M29 22v20"/><path d="M24 17V4M18 10l6-6 6 6"/>',
  sappers: '<rect x="10" y="22" width="26" height="16" rx="2"/><path d="M16 22v16M23 22v16M30 22v16"/><path d="M33 22q1-9 9-12"/><path d="M42 5l2-3M45 10l3-1M40 4l-1-3"/>',
  miner: '<circle cx="24" cy="27" r="9"/><path d="M24 14V8M24 40v6M11 27H5M37 27h6M15 18l-4-4M33 18l4-4M15 36l-4 4M33 36l4 4"/><circle class="f" cx="24" cy="27" r="3"/>',
  aegis: '<path d="M7 37q17-34 34 0z"/><path d="M15 37V26M24 37V20M33 37V26"/>',
  mortar: '<path d="M13 41l13-21"/><path d="M7 43h20"/><path d="M29 15q6-11 15 1" stroke-dasharray="3 4"/><circle class="f" cx="27" cy="18" r="2.5"/>',
  lancers: '<path d="M7 41l21-21"/><path class="f" d="M30 8l-7 12h7l-4 11 12-15h-7l5-8z"/>',
  gunners: '<path d="M5 20h26v7H5z"/><path d="M31 23h12M14 27l-5 12M14 27l5 12"/><path d="M38 15l4-3M40 31l4 3" stroke-dasharray="2 3"/>',
  officers: '<path class="f" d="M24 4l2.6 5.6 6 .6-4.5 4 1.3 6-5.4-3.2-5.4 3.2 1.3-6-4.5-4 6-.6z"/><path d="M11 32l13-8 13 8M11 41l13-8 13 8"/>',
  recon: '<path d="M5 24q19-17 38 0q-19 17-38 0z"/><circle cx="24" cy="24" r="6"/><circle class="f" cx="24" cy="24" r="2"/>',
  strike: '<path d="M14 6v15M24 4v18M34 6v15"/><path d="M10 17l4 5 4-5M20 18l4 5 4-5M30 17l4 5 4-5"/><ellipse cx="24" cy="37" rx="15" ry="5"/><circle class="f" cx="24" cy="37" r="2"/>',
  shield: '<path d="M5 38a19 19 0 0 1 38 0"/><path d="M3 38h42"/><path d="M14 38a10 10 0 0 1 20 0" stroke-dasharray="3 3"/>',
  med: '<rect x="9" y="13" width="30" height="25" rx="2"/><path d="M24 18v15M16.5 25.5h15"/><path d="M15 13V9h18v4"/>',
  smoke: '<circle cx="16" cy="28" r="8"/><circle cx="27" cy="21" r="10"/><circle cx="35" cy="31" r="7"/><path d="M8 38h33"/>',
  emp: '<circle cx="24" cy="24" r="17" stroke-dasharray="5 4"/><path class="f" d="M27 8l-11 18h8l-4 14 13-19h-8l5-13z"/>' };
const cardIcon = (c, rc) => `<span class="pc-art pc-ico" style="color:${rc || ROLEC[c.d.role] || (c.unit ? "#d9d2c2" : "#7fe3f5")}"><svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">${CARD_SVG[c.k] || `<text x="24" y="32" text-anchor="middle" font-size="24" fill="currentColor" stroke="none">${c.d.icon}</text>`}</svg></span>`;
const kindOf = (c) => (c.unit ? (c.d.veh ? (c.d.veh.static ? "Placed" : "Machine") : c.d.guns.length + " troops") : "Support · " + c.d.cd + " s");
const inDeckOf = (c) => (c.unit ? LOAD.list[DF()] : LOAD.assets[DF()]).includes(c.k);
// the deck along the bottom: small cards, the picture and the name, the cost on top
function techTag(k) { const T = TECH[k], br = MAST.pick[k], n = br && MAST.tiers[k] ? MAST.tiers[k][br] || 0 : 0; return T && n ? `<i class="pc-tb" title="${T[br].name}, tier ${n}">${T[br].name} ${"I".repeat(n)}</i>` : ""; }
/* the tech menu: right-click a card in your deck. It shows how far the card is toward its next level and toward a whole
   branch, both branches with their three tiers, what each tier costs, and which branch goes into the fight with this deck. */
/* The card inspector (Prototype 94): the right-hand panel of the Battlegroup tab, with an Overview and the card's Tech Tree
   side by side. It replaces the right-click popup, so a branch is switched in one click with the deck still in sight. */
const INSP = { id: "", tab: "over" };
const WNAME = { rifle: "rifle", lmg: "machine gun", dmr: "long rifle", shotgun: "shotgun", at: "rocket launcher", flamer: "flame projector", mortar: "mortar", arc: "arc lance", gl: "grenade launcher", charge: "breaching charge", hmg: "heavy machine gun" };
const wname = (g) => WNAME[g] || WNAME[g.replace(/[0-9q]+$/, "")] || WNAME[g.replace(/[0-9]+$/, "").replace(/q$/, "")] || g;
function statPills(id, unit) { const d = unit ? FACTIONS[DF()].units[id] : UTILS[id], rows = [["Cost", d.cost + " CP"]];
  if (unit && !d.veh) { const g = {}; for (const w of d.guns) g[wname(w)] = (g[wname(w)] || 0) + 1; rows.push(["Count", d.guns.length + ""], ["HP", d.hp + " each"], ["Weapons", Object.entries(g).map(([w, n]) => (n > 1 ? n + " " + w + "s" : "1 " + w)).join(", ")]); if (d.capw != null) rows.push(["Cap weight", d.capw + ""]); if (d.shield) rows.push(["Special", "shield " + d.shield + " front"]); if (d.steady) rows.push(["Special", "cannot be pinned"]); if (d.rally) rows.push(["Special", "steadies within " + d.rally + " m"]); if (d.salvage) rows.push(["Special", d.salvage + " CP a second on a point"]); }
  else if (unit) rows.push(["HP", d.veh.hp + ""], ["Kind", d.veh.static ? "placed" : "moves"], ["Speed", d.veh.speed ? d.veh.speed + " m/s" : "fixed"]);
  else rows.push(["Ready again", d.cd + " s"]);
  return rows; }
const xpAt = (L) => 60 * L * (L - 1) / 2;
function inspPanel() { const f = DF(), all = [...LOAD.list[f].map((k) => "u:" + k), ...LOAD.assets[f].map((k) => "a:" + k)], ok = (id) => { const [t, k] = id.split(":"); return t === "u" ? !!FACTIONS[f].units[k] : !!UTILS[k] && utilsFor(f).includes(k); };
  if (!INSP.id || !ok(INSP.id)) INSP.id = all[0] || (Object.keys(FACTIONS[f].units)[0] ? "u:" + Object.keys(FACTIONS[f].units)[0] : "");
  const [t, id] = INSP.id.split(":"), unit = t === "u", d = unit ? FACTIONS[f].units[id] : UTILS[id]; if (!d) return "";
  const c = { k: id, d, unit }, rc = ROLEC[d.role] || (unit ? "#b4ac9c" : "#7fe3f5"), T = TECH[id], L = levelOf(id), inDeck = inDeckOf(c), full = deckSize() >= LIST_MAX;
  let h = `<nav class="bi-tabs"><button data-itab="over" class="${INSP.tab === "over" ? "on" : ""}">Overview</button><button data-itab="tech" class="${INSP.tab === "tech" ? "on" : ""}" ${T ? "" : "disabled"}>Tech tree <span class="num">(Lvl ${L})</span></button></nav><div class="bi-body">`;
  if (INSP.tab !== "tech" || !T) { const br = MAST.pick[id], n = br && MAST.tiers[id] ? MAST.tiers[id][br] || 0 : 0;
    h += `<div class="bi-hd">${cardIcon(c, rc)}<div><b class="bi-name">${d.name}</b><em style="color:${rc}">${d.role || "Support"}</em><span class="bi-kind">${kindOf(c)}</span></div></div><p class="bi-desc">${d.desc}</p><div class="bi-pills">${statPills(id, unit).map(([a, b]) => `<span><i>${a}</i><b class="num">${b}</b></span>`).join("")}</div>`
      + (T ? `<p class="bi-note">${n ? `Goes in with <b>${T[br].name}</b>, tier ${n}. The numbers above are before tech.` : "Goes in with no tech."}</p>` : "")
      + `<button class="bi-act ${inDeck ? "out" : ""}" data-${inDeck ? "out" : "in"}="${INSP.id}" ${!inDeck && full ? "disabled" : ""}>${inDeck ? "Remove from deck" : full ? "Deck is full" : "+ Add to deck"}</button>`; }
  else { const nx = xpNext(id), tp = tpFree(id), tr = MAST.tiers[id] || {}, pick = MAST.pick[id] || "", xp = MAST.xp[id] || 0, need = L < 5 ? Math.max(0, Math.ceil(xpAt(5) - xp)) : 0;
    h += `<div class="bi-lv"><b>Level ${L}</b><span class="num">${nx ? nx[0] + " / " + nx[1] + " XP" : "Mastered"}</span></div><div class="bi-xp"><i style="width:${nx ? (nx[0] / nx[1] * 100).toFixed(1) : 100}%"></i></div>
      <p class="bi-note"><b class="num">${tp}</b> Tech Point${tp === 1 ? "" : "s"} to spend. ${need ? `${need} XP more reaches level 5, enough for a whole branch.` : "Enough levels for a whole branch."} 10 XP each time you send it in, 1 a second on a point.</p><div class="bi-branches">`;
    for (const br of ["a", "b"]) { const n = tr[br] || 0, on = pick === br && n > 0, cost = [1, 1, 2][n];
      h += `<div class="bi-br ${on ? "on" : ""}"><header><b>${T[br].name}</b>${T[br].tag ? `<i class="bi-tag">${T[br].tag}</i>` : ""}<button data-twear="${br}" ${n ? "" : "disabled"} class="${on ? "on" : ""}">${on ? "Equipped" : n ? "Equip" : "Locked"}</button></header>`
        + T[br].tiers.map((x, i) => `<div class="bi-t ${i < n ? "got" : i === n ? "next" : ""}"><span class="num">T${i + 1}</span><em>${x}</em>${i === n ? `<button data-tbuy="${br}" ${tp >= cost ? "" : "disabled"}>Open · ${cost} TP</button>` : i < n ? "<s>✓</s>" : `<s class="num">${[1, 1, 2][i]} TP</s>`}</div>`).join("") + `</div>`; }
    h += `</div><button class="bi-none ${pick ? "" : "on"}" data-twear="">${pick ? "Run stock (no tech)" : "Running stock (no tech)"}</button>`; }
  return h + "</div>"; }
$("m-main").addEventListener("contextmenu", (e) => { const c = e.target.closest("[data-card]"); if (!c) return; e.preventDefault(); INSP.id = c.dataset.card; INSP.tab = "tech"; snd("ui_click", { pitch: 1.1 }); buildSetup(); });   // right-click still goes straight to a card's tech
const ftOf = (k) => (LOAD.tags[DF()] || {})[k] || "";
function deckCard(c, i) { const id = cid(c), tg = c.unit ? ftOf(c.k) : "", br = MAST.pick[c.k], n = br && MAST.tiers[c.k] ? MAST.tiers[c.k][br] || 0 : 0;
  return `<div class="bd ${c.unit ? "" : "asset"} ${INSP.id === id ? "sel" : ""}" draggable="true" data-card="${id}" data-insp="${id}" data-slot="${i}"><span class="bd-cp num">${c.d.cost}</span>${n ? `<i class="bd-t" title="${TECH[c.k][br].name}, tier ${n}">T${n}</i>` : ""}<button class="bd-x" data-out="${id}" title="Take it out">✕</button>${cardIcon(c)}<b>${c.d.name}</b>`
    + (c.unit ? `<button class="bd-ft ${tg}" data-tag="${c.k}" title="Fireteam: Z calls Alpha, B calls Beta in the fight. Click to cycle.">${tg === "a" ? "ALPHA [Z]" : tg === "b" ? "BETA [B]" : "—"}</button>` : `<span class="bd-ft none">Battle map</span>`) + `</div>`; }
// the collection above it: full cards with what each one does
function collCard(c) { const id = cid(c), inDeck = inDeckOf(c), full = deckSize() >= LIST_MAX, rc = ROLEC[c.d.role] || "#b4ac9c", br = MAST.pick[c.k], n = br && MAST.tiers[c.k] ? MAST.tiers[c.k][br] || 0 : 0;
  return `<div class="bc ${inDeck ? "in" : ""} ${INSP.id === id ? "sel" : ""} ${c.unit ? "" : "asset"}" draggable="${inDeck ? "false" : "true"}" data-card="${id}" data-insp="${id}" style="--rc:${rc}" title="Click to inspect, double-click to add or remove">
    <span class="bc-cp num">${c.d.cost}</span><span class="bc-lv num">L${levelOf(c.k)}${n ? " · T" + n : ""}</span>${cardIcon(c, rc)}<b class="bc-name">${c.d.name}</b><em class="bc-role">${c.d.role || "Support"}</em>
    <button class="bc-add" data-${inDeck ? "out" : "in"}="${id}" ${!inDeck && full ? "disabled" : ""} title="${inDeck ? "Take it out of the deck" : full ? "The deck is full: drag it onto a card in the dock to swap" : "Put it in the deck"}">${inDeck ? "✓" : "+"}</button></div>`; }
const deckSize = () => LOAD.list[DF()].length + LOAD.assets[DF()].length;
function cardIn(id, at) { const f = DF(), [t, k] = id.split(":"), L = t === "u" ? LOAD.list[f] : LOAD.assets[f], ok = t === "u" ? FACTIONS[f].units[k] : UTILS[k] && utilsFor(f).includes(k); if (!ok || L.includes(k)) return;
  if (deckSize() >= LIST_MAX) { const sl = deckSlots()[at]; if (!sl) return; const SL = sl.unit ? LOAD.list[f] : LOAD.assets[f], j = SL.indexOf(sl.k); SL.splice(j, 1); if (SL === L) { L.splice(j, 0, k); return; } } L.push(k); }   // on a full deck the card takes the place of the one it was dropped on
function cardOut(id) { const f = DF(), [t, k] = id.split(":"), L = t === "u" ? LOAD.list[f] : LOAD.assets[f], i = L.indexOf(k); if (i >= 0) L.splice(i, 1); }
const deckSlots = () => { const f = DF(), U2 = FACTIONS[f].units, s = [...LOAD.list[f].map((k) => ({ k, d: U2[k], unit: true })), ...LOAD.assets[f].map((k) => ({ k, d: UTILS[k] }))]; while (s.length < LIST_MAX) s.push(null); return s; };
// each faction's deck carries its own doctrine, and a library of decks saved by name
const pasOf = (f) => { const b = LOAD.pasBy || (LOAD.pasBy = {}); return f in b ? b[f] : LOAD.passive || ""; };
const libOf = (f) => { const L = LOAD.decks || (LOAD.decks = {}); return L[f] || (L[f] = []); };
function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]); }   // a declaration, so the rejoin card can use it before this line is reached
function deckSave(name) { const f = DF(), lib = libOf(f); name = (name || "").trim().slice(0, 32) || FACTIONS[f].name + " deck " + (lib.length + 1); const d = { name, list: LOAD.list[f].slice(), assets: LOAD.assets[f].slice(), tags: { ...(LOAD.tags[f] || {}) }, pas: pasOf(f), pick: Object.fromEntries(LOAD.list[f].map((k) => [k, MAST.pick[k] || ""])), t: Date.now() };
  const i = lib.findIndex((x) => x.name.toLowerCase() === name.toLowerCase()); if (i >= 0) lib[i] = d; else lib.unshift(d); return i >= 0; }
function deckLoad(i) { const f = DF(), d = libOf(f)[i]; if (!d) return; const U2 = FACTIONS[f].units; LOAD.list[f] = d.list.filter((k) => U2[k]); LOAD.assets[f] = (d.assets || []).filter((k) => UTILS[k] && utilsFor(f).includes(k)); while (LOAD.list[f].length + LOAD.assets[f].length > LIST_MAX) (LOAD.assets[f].length ? LOAD.assets[f] : LOAD.list[f]).pop();
  LOAD.tags[f] = { ...(d.tags || {}) }; LOAD.pasBy[f] = PASSIVES[d.pas] ? d.pas : ""; if (d.pick) { for (const k in d.pick) if (TECH[k]) MAST.pick[k] = d.pick[k]; saveMast(); } }
function docMenu() { const p = pasOf(DF()); return `<div class="bg-scrim"></div><div class="dk-pop dk-docmenu"><h4>Choose a doctrine</h4><p>A doctrine is one standing bonus that comes with this deck into every fight.</p>${Object.entries(PASSIVES).map(([k, d]) => `<button data-pasp="${k}" class="${p === k ? "on" : ""}"><b>${d[0]}</b><span>${d[1]}</span></button>`).join("")}<button data-pasp="" class="none ${p ? "" : "on"}"><b>No doctrine</b><span>Leave the slot empty.</span></button></div>`; }
function libPanel() { const f = DF(), lib = libOf(f), U2 = FACTIONS[f].units;
  return `<div class="dk-pop dk-lib"><h4>${FACTIONS[f].name} deck library</h4><div class="dk-save"><input id="dk-name" maxlength="32" placeholder="Name this deck" autocomplete="off" spellcheck="false"><button data-dsave="1" class="go2">Save this deck</button></div><p class="${LIBNOTE ? "ok" : ""}">${LIBNOTE || "Saving under a name you already used writes over that deck."}</p>
    ${lib.length ? lib.map((d, i) => `<div class="dk-row"><span class="dk-thumbs">${d.list.slice(0, 8).map((k) => { const th = U2[k] ? thumbOf(f, k, "you") : ""; return th ? `<img src="${th}">` : ""; }).join("")}${(d.assets || []).map((k) => UTILS[k] ? `<b>${UTILS[k].icon}</b>` : "").join("")}</span><span class="dk-meta"><strong>${esc(d.name)}</strong><em>${d.list.length + (d.assets || []).length} cards · ${PASSIVES[d.pas] ? PASSIVES[d.pas][0] : "no doctrine"}</em></span><button data-dload="${i}">Load</button><button data-ddel="${i}" class="${DELARM === i ? "arm" : ""}">${DELARM === i ? "Sure?" : "Delete"}</button></div>`).join("") : `<p class="dk-empty">No saved decks for ${FACTIONS[f].name} yet. Put a deck together, give it a name and save it here.</p>`}</div>`; }
const FILTS = { all: "All", sq: "Squads", mc: "Machines", sp: "Support" }, SORTS = { cost: "Cost", name: "Name", role: "Role" };
function collList() { const f = DF(), U2 = FACTIONS[f].units; let l = [...Object.keys(U2).map((k) => ({ k, d: U2[k], unit: true })), ...utilsFor(f).map((k) => ({ k, d: UTILS[k] }))];
  l = l.filter((c) => DFILT === "all" || (DFILT === "sp" ? !c.unit : c.unit && (DFILT === "mc") === !!c.d.veh));
  return l.sort((a, b) => (DSORT === "name" ? a.d.name.localeCompare(b.d.name) : DSORT === "role" ? (a.d.role || "~").localeCompare(b.d.role || "~") || a.d.cost - b.d.cost : a.d.cost - b.d.cost || a.d.name.localeCompare(b.d.name))); }
/* the Titan tab: a chassis, its two signature builds, a pick for each of the four hardpoints and the chassis kit, and the
   loadout as a code to share */
/* ---------- saved loadouts ----------
   A pilot loadout is the five picks on the Pilot tab; a Titan loadout is a chassis and its five hardpoints. Each list keeps up
   to twelve by name. Wear one from its tab or from the Play tab before a match; change anything and save under the same name
   to update it. */
LOAD.psets = Array.isArray(LOAD.psets) ? LOAD.psets : []; LOAD.tsets = Array.isArray(LOAD.tsets) ? LOAD.tsets : [];
const PKEYS = ["weapon", "sidearm", "ord", "kit", "anti"], pNow = () => ({ weapon: LOAD.weapon, sidearm: sideK(), ord: LOAD.ord, kit: LOAD.kit, anti: LOAD.anti });
const pSame = (s) => PKEYS.every((k) => s[k] === pNow()[k]), tSame = (s) => s.chassis === LOAD.chassis && JSON.stringify(fixLoadout(s.chassis, s.lo)) === JSON.stringify(LOAD.tlo[LOAD.chassis]);
let LDEL = "", LNOTE = "";
function wearSet(kind, i) { if (kind === "p") { const s = LOAD.psets[i]; if (!s) return; if (PW[s.weapon] && !PW[s.weapon].side) LOAD.weapon = s.weapon; if (PW[s.sidearm] && PW[s.sidearm].side) LOAD.sidearm = s.sidearm; if (ORD[s.ord]) LOAD.ord = s.ord; if (KITS[s.kit]) LOAD.kit = s.kit; if (ANTI[s.anti]) LOAD.anti = s.anti; }
  else { const s = LOAD.tsets[i]; if (!s || !CHASSIS[s.chassis]) return; LOAD.chassis = s.chassis; LOAD.tlo[s.chassis] = fixLoadout(s.chassis, s.lo); } }
function saveSet(kind, name) { const L = kind === "p" ? LOAD.psets : LOAD.tsets; name = (name || "").trim().slice(0, 24) || (kind === "p" ? PW[LOAD.weapon].name + " kit" : buildOf(LOAD.chassis, LOAD.tlo[LOAD.chassis]) === "Custom" ? CHASSIS[LOAD.chassis].short + " " + (L.length + 1) : buildOf(LOAD.chassis, LOAD.tlo[LOAD.chassis]));
  const d = kind === "p" ? { name, ...pNow() } : { name, chassis: LOAD.chassis, lo: { ...LOAD.tlo[LOAD.chassis] } }, i = L.findIndex((s) => s.name.toLowerCase() === name.toLowerCase());
  if (i >= 0) { L[i] = d; LNOTE = "Saved over “" + name + "”."; } else if (L.length >= 12) { LNOTE = "Twelve is the most you can keep. Delete one first."; } else { L.push(d); LNOTE = "Saved “" + name + "”."; } }
const setLabel = (kind, s) => (kind === "p" ? `${PW[s.weapon] ? PW[s.weapon].name : ""} · ${PW[s.sidearm] ? PW[s.sidearm].name : ""}` : `${CHASSIS[s.chassis] ? CHASSIS[s.chassis].short : ""} · ${PRIM[s.lo && s.lo.prim] ? PRIM[s.lo.prim].name : ""}`);
let LDELT = 0;
/* ---------- the menu shell (Prototype 94) ----------
   The vault's UI layout spec: a 56px top bar with three tabs (Play, Loadouts, Battlegroup), the faction pill, a More menu for
   the rarer pages and the settings gear. Play keeps a 440px column on the left and the field open on the right, with the
   ready bar along the bottom: four pills that say what you are taking in, each a shortcut to where it is set, and the button
   that drops you in. What the menu last showed (solo or lobby, pilot or Titan) is kept under ab-ui. */
const UI = (() => { let d = {}; try { d = JSON.parse(localStorage.getItem("ab-ui") || "{}") || {}; } catch (e) {} return { tab: "play", mode: ["lobby", "war", "browse"].includes(d.mode) ? d.mode : "solo", lsub: d.lsub === "titan" ? "titan" : "pilot" }; })();
const uiSave = () => { try { localStorage.setItem("ab-ui", JSON.stringify({ mode: UI.mode, lsub: UI.lsub })); } catch (e) {} };
const FACCOL = { machine: "#38BDF8", militia: "#F97316" }, otherSide = (f) => (f === "machine" ? "militia" : "machine");
function goTab(tab, sub) { if (tab !== "loadouts") { loClose(); LPOP = ""; } if (sub) { UI.lsub = sub; uiSave(); } if (tab !== "armory" && UI.tab === "armory") { armRestore(); ARM.confirm = false; } const bay = tab === "loadouts" ? UI.lsub : tab === "armory" ? armBay() : null;
  if (!!bay !== GARAGE.on) { const f = $("m-fade"); f.style.transition = "none"; f.style.opacity = 1; requestAnimationFrame(() => requestAnimationFrame(() => { f.style.transition = "opacity .5s"; f.style.opacity = 0; })); }
  GARAGE.setTab(bay); if (tab !== UI.tab || sub) snd("ui_click"); UI.tab = tab; $("m-main").className = "tab-" + tab + (tab === "loadouts" ? " lsub-" + UI.lsub : "");
  $("start").classList.toggle("on-play", tab === "play"); document.body.classList.toggle("menu-noplay", tab !== "play");
  for (const q of document.querySelectorAll("#m-nav button[data-tab], #m-moremenu button[data-tab]")) q.classList.toggle("on", q.dataset.tab === tab);
  $("m-morebtn").classList.toggle("on", ["editor", "campaign", "controls"].includes(tab)); morePop(false); if (tab === "loadouts" || tab === "group") buildSetup(); if (tab === "armory") buildArmory(); setTimeout(bayFrame, 60); }
const morePop = (on) => { const m = $("m-moremenu"); if (m) m.classList.toggle("open", !!on); };
function facPill() { const b = $("m-fac"), f = FACTIONS[LOAD.side]; if (!b || !f) return; b.textContent = f.name; b.style.setProperty("--fac", FACCOL[LOAD.side] || "#F97316"); b.title = "You play the " + f.name + ". Click to play the " + FACTIONS[otherSide(LOAD.side)].name + "."; }
const pill = (k, lab, val, warn) => `<button class="m-pill ${warn ? "warn" : ""}" data-jump="${k}" title="Change it"><i>${lab}</i><b>${val}</b></button>`;
const deckStats = (f) => { const cards = [...LOAD.list[f].map((k) => FACTIONS[f].units[k]), ...LOAD.assets[f].map((k) => UTILS[k])].filter(Boolean); return { n: cards.length, avg: cards.length ? Math.round(cards.reduce((t, c) => t + c.cost, 0) / cards.length) : 0, cards }; };
function readyBar() { const el = $("m-pills"); if (!el) return; const ps = LOAD.psets.find(pSame), ts = LOAD.tsets.find(tSame), lo = LOAD.tlo[LOAD.chassis], f = LOAD.side, ds = deckStats(f), pas = PASSIVES[pasOf(f)], gun = PW[LOAD.weapon] && !PW[LOAD.weapon].side ? PW[LOAD.weapon] : PW.carbine;
  el.innerHTML = pill("pilot", "Pilot", ps ? esc(ps.name) : gun.name + " · " + ANTI[LOAD.anti][0]) + pill("titan", "Titan", ts ? esc(ts.name) : CHASSIS[LOAD.chassis].short + " · " + buildOf(LOAD.chassis, lo))
    + pill("deck", "Deck", `<span class="n">${ds.n}/${LIST_MAX}</span> · <span class="n">${ds.avg}</span> avg CP`, ds.n < LIST_MAX) + pill("doctrine", "Doctrine", pas ? pas[0] : "None", !pas);
  facPill(); cta(); }
function cta() { const b = $("go"); if (!b) return; let nR = 0; try { nR = ROSTER.length; } catch (e) {} const empty = !LOAD.list[LOAD.side].length; let t = "Drop in", dis = empty;
  if (UI.mode === "browse") { t = "Drop in"; }
  else if (UI.mode === "war") { const s = WS.s, wp = pendingWar(MAPKEY); t = wp ? "Drop in" : WUI.search ? "Searching" : !s.enlist || s.over ? "Enlist first" : "Deploy"; dis = dis || (!wp && (!!WUI.search || !s.enlist || !!s.over || !WUI.sel || (firstTime() && !BUI.early.war))); }
  else if (UI.mode === "lobby") { if (NET.role === "host") { t = "Start match"; dis = nR < 2; } else if (NET.role === "guest") { t = NET.open ? "Waiting for host" : "Linking"; dis = true; } else { t = "Host or join"; dis = true; } }
  b.innerHTML = t + (dis ? "" : " <span>▶</span>"); b.disabled = dis; b.title = empty ? "Your battlegroup has no squads. Add some in Battlegroup." : ""; }
const kitOut = () => { try { if (typeof mpOn !== "undefined" && mpOn && NET.role === "guest" && !started) hello(); else if (NET.role === "host" && !started && ROSTER[0]) ROSTER[0].kit = myKit(); } catch (e) {} };   // in a lobby, the host hears about the change
/* ---------- LOADOUTS: one hangar for the pilot and the Titan (Prototype 94) ----------
   A 48px strip over the bay switches Pilot and Titan, holds the twelve saved presets of that side (the cross arms a red
   "Del?" for three seconds), + Save and the { } code. Under it a 360px column of slot cards. Clicking a slot opens a 320px
   drawer of everything that fits it; hovering an item puts it on the model, frames that part and fills the 300px inspector
   bottom right with its numbers against what is equipped. Clicking equips it. The camera only moves on a slot click or an
   item hover, never on the mouse wheel. */
let LSLOT = "", LPOP = "", LPIN = false, PREV = null, LHOV = null;
const TSL = { ch: 1, prim: 1, q: 1, e: 1, x: 1, tkit: 1 };
const loNow = () => LOAD.tlo[LOAD.chassis];
const slotGet = (sl) => (sl === "wpn" ? LOAD.weapon : sl === "sidearm" ? sideK() : sl === "ch" ? LOAD.chassis : sl === "tkit" ? loNow().kit : TSL[sl] ? loNow()[sl] : LOAD[sl]);
function slotSet(sl, k) { if (sl === "wpn") LOAD.weapon = k; else if (sl === "ch") LOAD.chassis = k; else if (sl === "tkit") loNow().kit = k; else if (TSL[sl]) loNow()[sl] = k; else LOAD[sl] = k; }
const camPart = (sl) => (sl === "tkit" ? "kit" : sl === "ch" ? null : sl);
// hovering a drawer item wears it for a moment; leaving puts the real pick back, and nothing is saved until a click
function preview(sl, k) { if (PREV && PREV.sl !== sl) prevEnd(true); if (!PREV) PREV = { sl, orig: slotGet(sl), ch: LOAD.chassis }; if (slotGet(sl) === k) return; slotSet(sl, k); GARAGE.refresh(); }
function prevEnd(restore) { if (!PREV) return; const p = PREV; PREV = null; if (restore) { LOAD.chassis = p.ch; slotSet(p.sl, p.orig); GARAGE.refresh(); } }
const firstLine = (t) => { const m = String(t || "").match(/^.*?[.!?](\s|$)/); return (m ? m[0] : String(t || "")).trim(); };
const cdOf = (t) => { const m = String(t).match(/(\d+) seconds (to come back|each)/); return m ? +m[1] : null; };
const NICHE = { mag: "Homing grenades · hull", arc: "Shield breaker · area", rail: "Charged beam · weak points", seeker: "Lock-on roof hit" };
const ICOL = { x: "#f6c868", tkit: "#8fe0f0" };
function slotIcon(sl, k) { if (sl === "wpn" || sl === "sidearm") return gunIcon(k); if (sl === "anti") return gunIcon(ANTIG[k] || "charge"); if (sl === "kit" || sl === "ord") return itemIcon(k);
  if (sl === "ch") return ""; const key = sl === "tkit" ? "kit" : sl; return hpIcon(key, k) || BLANK; }
const imgOf = (sl, k) => { if (sl === "ch") return `<span class="lo-chg">${CHASSIS[k].short[0]}</span>`; const key = sl === "tkit" ? "kit" : sl, ik = TSL[sl] ? ` data-ik="${hpKey(key, k)}"` : ""; return `<img src="${slotIcon(sl, k) || BLANK}"${ik} draggable="false">`; };
// what each slot holds and how its items are named and described
const SLOTS = {
  wpn: { lab: "Primary", key: "1", items: () => Object.keys(PW).filter((k) => !PW[k].side), name: (k) => PW[k].name, line: (k) => firstLine(PW[k].desc), role: (k) => PW[k].role },
  anti: { lab: "Anti-Titan", key: "2", items: () => Object.keys(ANTI), name: (k) => ANTI[k][0], line: (k) => firstLine(ANTI[k][1]), tag: (k) => NICHE[k] || "" },
  sidearm: { lab: "Sidearm", key: "3", items: () => Object.keys(PW).filter((k) => PW[k].side), name: (k) => PW[k].name, line: (k) => firstLine(PW[k].desc), role: (k) => PW[k].role },
  kit: { lab: "Tactical", key: "Q", items: () => Object.keys(KITS), name: (k) => KITS[k][0], line: (k) => firstLine(KITS[k][1]), role: (k) => KROLE[k], cd: (k) => cdOf(KITS[k][1]) },
  ord: { lab: "Ordnance", key: "G", items: () => Object.keys(ORD), name: (k) => ORD[k][0], line: (k) => firstLine(ORD[k][1]), role: (k) => OROLE[k], cd: () => 18 },
  ch: { lab: "Chassis", items: () => Object.keys(CHASSIS), name: (k) => CHASSIS[k].short, line: (k) => CHASSIS[k].traitName + ". " + firstLine(CHASSIS[k].traitDesc) },
  prim: { lab: "Primary", key: "LMB", items: () => slotPool("prim", LOAD.chassis), name: (k) => PRIM[k].name, line: (k) => firstLine(PRIM[k].desc) },
  q: { lab: "Ordnance", key: "Q", items: () => slotPool("q", LOAD.chassis), name: (k) => ORDQ[k].name, line: (k) => firstLine(ORDQ[k].desc), cd: (k) => ORDQ[k].cd },
  e: { lab: "Defense", key: "E", items: () => slotPool("e", LOAD.chassis), name: (k) => DEFE[k].name, line: (k) => firstLine(DEFE[k].desc), cd: (k) => DEFE[k].cd },
  x: { lab: "Core", key: "X", items: () => slotPool("x", LOAD.chassis), name: (k) => CORES[k].name, line: (k) => firstLine(CORES[k].desc) },
  tkit: { lab: "Chassis kit", items: () => Object.keys(UKITS), name: (k) => UKITS[k].name, line: (k) => UKITS[k].desc } };
const PSLOTS = ["wpn", "anti", "sidearm", "kit", "ord"], TSLOTS = ["ch", "prim", "q", "e", "x", "tkit"];
// the click that equips an item is the old page's click, so saving, sounds and the light pulse stay as they were
const equipAttr = (sl, k) => (sl === "wpn" ? `data-wpn="${k}"` : sl === "ch" ? `data-ch="${k}"` : TSL[sl] ? `data-tslot="${sl === "tkit" ? "kit" : sl}:${k}"` : `data-${sl}="${k}"`);
/* the inspector's numbers: [label, value, higher is better, unit]. Bars run against the best in the slot. */
function statsOf(sl, k) { if (sl === "wpn" || sl === "sidearm") { const w = PW[k]; return [["Damage", w.dmg[0] * (w.pellets || 1), 1], ["Rate", Math.round(60 / w.cd), 1, "/min"], ["Magazine", w.mag, 1], ["Reload", w.tube ? w.tube.beat : w.reload, 0, "s"], ["Vs pilots", w.role[0], 1, "/5"], ["Vs troops", w.role[1], 1, "/5"]]; }
  if (sl === "anti") { const a = ATW[k] || ATW.rail; return [["Magazine", a.mag, 1], ["Reserve", a.res, 1], ["Reload", a.rl, 0, "s"], ["Move speed", Math.round(a.mv * 100), 1, "%"]]; }
  if (sl === "kit" || sl === "ord") { const r = (sl === "kit" ? KROLE : OROLE)[k] || [0, 0], c = SLOTS[sl].cd(k); return [["Vs pilots", r[0], 1, "/5"], ["Vs troops", r[1], 1, "/5"], ...(c ? [["Cooldown", c, 0, "s"]] : [])]; }
  if (sl === "ch") { const c = CHASSIS[k]; return [["Hull", c.hull / 2500, 1, " bars"], ["Dashes", c.dash, 1], ["Speed", c.speed, 1, " m/s"], ["Dash recharge", c.dashCd, 0, "s"], ["Capture weight", c.capW, 1, "x"]]; }
  if (sl === "prim") return [["Magazine", PRIM[k].mag, 1]];
  if (sl === "q") return [["Cooldown", ORDQ[k].cd, 0, "s"], ...(ORDQ[k].charges ? [["Charges", ORDQ[k].charges, 1]] : [])];
  if (sl === "e") return [["Cooldown", DEFE[k].cd, 0, "s"]];
  return []; }
const fmtN = (v) => (Math.round(v * 100) / 100).toLocaleString("en");
function inspHtml(sl, k) { const S = SLOTS[sl]; if (!S || k == null) return ""; const eq = slotGet(sl), now = PREV && PREV.sl === sl ? PREV.orig : eq, mine = statsOf(sl, k), base = statsOf(sl, now), pool = S.items().map((q) => statsOf(sl, q));
  const rows = mine.map(([lab, v, hi, u = ""], i) => { const b = base[i] ? base[i][1] : v, top = Math.max(...pool.map((r) => (r[i] ? r[i][1] : 0)), v, 1e-6), d = v - b, good = hi ? d > 0 : d < 0;
    return `<div class="li-row"><span class="li-lab">${lab}</span><span class="li-bar"><i style="width:${(v / top * 100).toFixed(1)}%"></i><s style="left:${(b / top * 100).toFixed(1)}%"></s></span><span class="li-v num">${fmtN(v)}${u}</span><span class="li-d num ${Math.abs(d) < 1e-9 ? "" : good ? "up" : "down"}">${Math.abs(d) < 1e-9 ? "" : (d > 0 ? "+" : "−") + fmtN(Math.abs(d))}</span></div>`; }).join("");
  const desc = sl === "ch" ? CHASSIS[k].role : sl === "wpn" || sl === "sidearm" ? PW[k].desc : sl === "anti" ? ANTI[k][1] : sl === "kit" ? KITS[k][1] : sl === "ord" ? ORD[k][1] : S.line(k);
  return `<div class="li-hd"><span class="lo-kbd">${S.lab}</span>${k === now ? '<span class="li-eq">Equipped</span>' : '<span class="li-cmp">vs ' + esc(S.name(now)) + "</span>"}</div><b class="li-name">${S.name(k)}</b><p class="li-role">${firstLine(desc)}</p>${rows || '<p class="li-none">No numbers to compare for this slot.</p>'}`; }
function slotCard(sl) { const S = SLOTS[sl], k = slotGet(sl), r = S.role && S.role(k), tg = S.tag && S.tag(k), cd = S.cd && S.cd(k);
  let extra = r ? miniRole(r) : tg ? `<em class="lo-tag">${tg}</em>` : "";
  if (sl === "ch") { const C = CHASSIS[k], bn = buildOf(k, loNow()); extra = `<span class="lo-pips"><em>Hull</em>${pips(C.hull / 2500)}<em>Dash</em>${pips(C.dash)}</span>`;
    return `<div class="lo-slot ${LSLOT === sl ? "open" : ""}" data-lslot="${sl}" data-cam="${sl}" role="button" tabindex="0"><span class="lo-ico">${imgOf(sl, k)}</span><span class="lo-txt"><i>${S.lab}</i><b>${C.short} · ${mechOf(LOAD.side).name}</b>${extra}</span>${(() => { const i = BUILDS[k].findIndex((b) => b.name === bn), nx = (i + 1) % BUILDS[k].length; return `<button class="lo-build ${i >= 0 ? "on" : ""}" data-tbuild="${nx}" title="Signature builds fill every slot at once. Click to load ${esc(BUILDS[k][nx].name)}.">${i >= 0 ? bn : "Custom"} ⇄</button>`; })()}</div>`; }
  return `<div class="lo-slot ${LSLOT === sl ? "open" : ""}" data-lslot="${sl}" role="button" tabindex="0"><span class="lo-ico">${imgOf(sl, k)}</span><span class="lo-txt"><i>${S.lab}${S.key ? ` <kbd>${S.key}</kbd>` : ""}</i><b>${S.name(k)}</b>${extra}</span>${cd ? `<span class="lo-cd num">${cd}s</span>` : ""}</div>`; }
function drawerHtml() { const S = SLOTS[LSLOT]; if (!S) return ""; const eq = PREV && PREV.sl === LSLOT ? PREV.orig : slotGet(LSLOT);
  let h = `<div class="lo-dh"><b>${S.lab}</b><span>${S.items().length} to choose from</span><button data-lpin class="lo-pin ${LPIN ? "on" : ""}" title="Keep the drawer open after equipping">Pin</button><button data-lclose class="lo-x" title="Close (Esc)">✕</button></div><div class="lo-items">`;
  h += S.items().map((k) => { const r = S.role && S.role(k), cd = S.cd && S.cd(k); return `<button class="lo-item ${k === eq ? "on" : ""}" ${equipAttr(LSLOT, k)} data-prev="${LSLOT}:${k}"><span class="lo-ico">${imgOf(LSLOT, k)}</span><span class="lo-txt"><b>${S.name(k)}</b>${r ? miniRole(r) : `<em>${S.tag && S.tag(k) || S.line(k)}</em>`}</span>${cd ? `<span class="lo-cd num">${cd}s</span>` : ""}</button>`; }).join("") + "</div>";
  if (LSLOT === "ch") h += `<div class="lo-paint"><span class="m-lab">Paint</span>${[...PAINTS.map((c) => ({ color: c, name: "Paint" })), ...ownedPaints()].map((p) => `<button data-paint="${p.color}" class="sw ${LOAD.paint === p.color ? "on" : ""}" style="background:${p.color}" title="${esc(p.name)}"></button>`).join("")}<button class="lo-armlink" data-armory>More in the Armory</button></div>`;
  return h; }
const pCode = () => JSON.stringify(pNow(), null, 1);
function readPilot(t) { let j; try { j = JSON.parse(t); } catch (e) { return null; } if (!j || !PW[j.weapon] || PW[j.weapon].side) return null; return { weapon: j.weapon, sidearm: PW[j.sidearm] && PW[j.sidearm].side ? j.sidearm : sideK(), ord: ORD[j.ord] ? j.ord : LOAD.ord, kit: KITS[j.kit] ? j.kit : LOAD.kit, anti: ANTI[j.anti] ? j.anti : LOAD.anti }; }
function loadoutsPane() { const kind = UI.lsub === "titan" ? "t" : "p", L = kind === "p" ? LOAD.psets : LOAD.tsets, same = kind === "p" ? pSame : tSame, slots = kind === "p" ? PSLOTS : TSLOTS;
  const chips = L.map((x, i) => `<span class="lo-chip ${same(x) ? "on" : ""}" title="${esc(setLabel(kind, x))}"><button data-lwear="${kind}${i}">${esc(x.name)}</button><button class="x ${LDEL === kind + i ? "arm" : ""}" data-ldel="${kind}${i}" title="Delete">${LDEL === kind + i ? "Del?" : "✕"}</button></span>`).join("") || `<em class="lo-none">No saved ${kind === "p" ? "pilot" : "Titan"} presets yet</em>`;
  const pop = LPOP === "save" ? `<div class="lo-pop"><b>Save this ${kind === "p" ? "pilot" : "Titan"} preset</b><div class="m-lobrow"><input id="lname-${kind}" maxlength="24" placeholder="Name it" autocomplete="off" spellcheck="false"><button data-lsave="${kind}" class="m-mini">Save</button></div><p class="m-sub">${LNOTE || "A name you already used is saved over. Twelve at most."}</p></div>`
    : LPOP === "code" ? `<div class="lo-pop wide"><b>${kind === "p" ? "Pilot" : "Titan"} loadout code</b><textarea id="tcode" spellcheck="false">${esc(kind === "p" ? pCode() : JSON.stringify(loadoutSchema(LOAD.chassis, loNow()), null, 1))}</textarea><div class="m-lobrow"><button data-tcopy="1" class="m-mini">Copy</button><button data-tpaste="1" class="m-mini">Wear the code in the box</button></div><p class="m-sub" id="tnote">Copy it to share, or paste someone's code and press Wear.</p></div>` : "";
  const foot = kind === "p" ? `<div class="lo-foot"><span class="m-lab">Loadout leans</span>${miniRole(loadRole())}</div>` : `<div class="lo-foot"><span class="m-lab">${CHASSIS[LOAD.chassis].traitName}</span><span class="m-sub">${firstLine(CHASSIS[LOAD.chassis].traitDesc)}</span></div>`;
  const insK = LHOV && LHOV.sl === LSLOT ? LHOV.k : LSLOT ? slotGet(LSLOT) : null;
  return `<section data-pane="loadouts"><div class="lo-head" data-occ><div class="m-seg lo-sw"><button data-lsub="pilot" class="${kind === "p" ? "on" : ""}">Pilot</button><button data-lsub="titan" class="${kind === "t" ? "on" : ""}">Titan</button></div>
      <div class="lo-chips">${chips}</div><button data-lpop="save" class="lo-hb ${LPOP === "save" ? "on" : ""}">+ Save</button><button data-lpop="code" class="lo-hb ${LPOP === "code" ? "on" : ""}" title="Share or paste a loadout code">{ }</button>${pop}</div>
    <div class="lo-slots ${kind === "p" ? "pil" : "tit"}" data-occ>${slots.map(slotCard).join("")}${foot}</div>
    ${LSLOT ? `<div class="lo-drawer" data-occ>${drawerHtml()}</div>` : ""}
    <div class="lo-insp" id="lo-insp" ${insK == null ? "hidden" : ""}>${insK == null ? "" : inspHtml(LSLOT, insK)}</div></section>`; }
function loClose() { prevEnd(true); LSLOT = ""; LHOV = null; GARAGE.focus(null); }
/* ---------- BATTLEGROUP (Prototype 94) ----------
   A 52px utility bar (which faction's deck, its health with a CP curve, the doctrine and the saved decks), the collection on
   the left 68% and the card inspector fixed on the right, and the eight-slot dock along the bottom with one-click fireteam
   pills. Click a card to inspect it, double-click or + to put it in, or drag it onto a slot. */
function cpCurve(cards) { const b = [0, 0, 0]; for (const c of cards) b[c.cost < 120 ? 0 : c.cost < 180 ? 1 : 2]++; const mx = Math.max(1, ...b);
  return `<span class="bg-spark" title="${b[0]} under 120 CP · ${b[1]} at 120–179 · ${b[2]} at 180 or more"><svg viewBox="0 0 90 20" preserveAspectRatio="none">${b.map((n, i) => `<rect x="${i * 30 + 6}" y="${19 - n / mx * 17}" width="18" height="${Math.max(1, n / mx * 17)}" rx="1.5"/>`).join("")}<path d="M0 19.5H90"/></svg><span><i>&lt;120</i><i>120–170</i><i>180+</i></span></span>`; }
function groupPane() { const f = DF(), ds = deckStats(f), dk = deckSlots(), pas = pasOf(f);
  return `<section data-pane="group" class="bg">
    <div class="bg-bar"><div class="m-seg bg-facs">${Object.entries(FACTIONS).map(([k, x]) => `<button data-dkf="${k}" class="${f === k ? "on" : ""}" style="--fac:${FACCOL[k]}">${k === "machine" ? "Directorate" : "Coalition"}${LOAD.side === k ? '<i class="bg-act">Active</i>' : ""}</button>`).join("")}</div>
      ${f !== LOAD.side ? `<button data-side="${f}" class="bg-play">Play this side</button>` : ""}
      <div class="bg-health"><span><b class="num ${ds.n < LIST_MAX ? "warn" : ""}">${ds.n} / ${LIST_MAX}</b> cards</span><span><b class="num">${ds.avg}</b> avg CP</span>${cpCurve(ds.cards)}</div>
      <div class="bg-right"><div class="dk-wrap"><button data-dpop="doc" class="bg-doc ${pas ? "set" : ""}" title="${pas ? esc(PASSIVES[pas][1]) : "Pick a doctrine for this deck"}"><i>Doctrine</i><b>${pas ? PASSIVES[pas][0] : "None"}</b></button></div>
        <div class="dk-wrap dk-right"><button data-dpop="lib" class="bg-lib ${DPOP === "lib" ? "on" : ""}">Saved decks <span class="num">(${libOf(f).length})</span></button></div></div></div>
    ${DPOP === "doc" ? docMenu() : ""}${DPOP === "lib" ? `<div class="bg-libwrap">${libPanel()}</div>` : ""}
    <div class="bg-work"><div class="bg-coll"><div class="bg-tools">${Object.entries(FILTS).map(([k, n]) => `<button data-dfilt="${k}" class="${DFILT === k ? "on" : ""}">${n}</button>`).join("")}
        <label class="bg-sel">Sort <select data-sortsel>${Object.entries(SORTS).map(([k, n]) => `<option value="${k}" ${DSORT === k ? "selected" : ""}>${n}</option>`).join("")}</select></label>
        <label class="bg-sel" title="${esc(DOCTRINES[LOAD.doctrine][1])}">Arrival <select data-arrival>${Object.entries(DOCTRINES).map(([k, d]) => `<option value="${k}" ${LOAD.doctrine === k ? "selected" : ""}>${d[0]}</option>`).join("")}</select></label></div>
      <div class="bg-grid" id="coll">${collList().map((c) => collCard(c)).join("") || `<p class="m-sub">No cards of that kind for this faction.</p>`}</div></div>
      <aside class="bg-insp">${inspPanel()}</aside></div>
    <div class="bg-dock" id="dock"><div class="bg-deck" id="deck">${dk.map((c, i) => (c ? deckCard(c, i) : `<div class="bd empty" data-slot="${i}"><span>Empty</span></div>`)).join("")}</div></div></section>`; }
function buildSetup() { const U2 = FACTIONS[LOAD.side].units, list = LOAD.list[LOAD.side] = LOAD.list[LOAD.side].filter((id) => U2[id]), AS = LOAD.assets[LOAD.side], slots = deckSlots(), deckN = list.length + AS.length, avg = deckN ? Math.round(slots.filter(Boolean).reduce((t, c) => t + c.d.cost, 0) / deckN) : 0, btn = (attr, k, label, on, extra = "") => `<button data-${attr}="${k}" class="${on ? "on" : ""}" ${extra}>${label}</button>`;
  const tags = LOAD.tags[LOAD.side] || (LOAD.tags[LOAD.side] = {}); { const f = DF(), U3 = FACTIONS[f].units; LOAD.list[f] = (LOAD.list[f] || []).filter((id) => U3[id]); LOAD.assets[f] = LOAD.assets[f] || []; if (!LOAD.tags[f]) LOAD.tags[f] = {}; }
  const dkSlots = deckSlots(), dkN = dkSlots.filter(Boolean).length, dkAvg = dkN ? Math.round(dkSlots.filter(Boolean).reduce((t, c) => t + c.d.cost, 0) / dkN) : 0;
  $("setup").innerHTML = `${loadoutsPane()}
    ${groupPane()}`;
  readyBar(); GARAGE.refresh(); buildCampaign(); }
$("setup").addEventListener("click", (e) => { const ic = e.target.closest("[data-insp]"); if (!ic || e.target.closest("button")) return; if (INSP.id !== ic.dataset.insp) { INSP.id = ic.dataset.insp; snd("ui_click", { pitch: 1.2 }); buildSetup(); } });
$("setup").addEventListener("dblclick", (e) => { const ic = e.target.closest("[data-insp]"); if (!ic || e.target.closest("button")) return; const id = ic.dataset.insp, [t, k] = id.split(":"), inDeck = (t === "u" ? LOAD.list[DF()] : LOAD.assets[DF()]).includes(k); if (inDeck) cardOut(id); else cardIn(id, -1); snd("ui_click", { pitch: inDeck ? .8 : 1.3 }); saveLoad(); buildSetup(); kitOut(); });
$("setup").addEventListener("change", (e) => { const t = e.target; if (t.dataset.sortsel != null) DSORT = t.value; else if (t.dataset.arrival != null) LOAD.doctrine = t.value; else return; snd("ui_click"); saveLoad(); buildSetup(); kitOut(); });
$("setup").addEventListener("click", (e) => { const sc = e.target.closest(".lo-slot[data-lslot]"); if (!sc || e.target.closest("button")) return; const sl = sc.dataset.lslot;
  if (LSLOT === sl) loClose(); else { prevEnd(true); LSLOT = sl; LHOV = null; GARAGE.focus(camPart(sl)); } LPOP = ""; snd("ui_click", { pitch: 1.05 }); buildSetup(); bayFrame(); });
$("setup").addEventListener("click", (e) => { if (DPOP && !e.target.closest(".dk-pop, [data-dpop]")) { DPOP = ""; DELARM = -1; buildSetup(); } const b = e.target.closest("button"); if (!b) return; const d = b.dataset;
  if (d.itab) { INSP.tab = d.itab; snd("ui_click", { pitch: 1.2 }); buildSetup(); return; }
  if (d.tbuy || d.twear != null) { const id = INSP.id.slice(2); if (d.tbuy) { if (buyTier(id, d.tbuy)) { snd("ui_click", { pitch: 1.3 }); snd("reload", { gain: .5, pitch: 1.3 }); } } else { const br = d.twear; if (br) { if (MAST.pick[id] !== br) pickBranch(id, br); } else { MAST.pick[id] = ""; saveMast(); } snd("ui_click"); } saveLoad(); buildSetup(); kitOut(); return; }
  if (d.lsub) { if (d.lsub !== UI.lsub) { loClose(); LPOP = ""; } goTab("loadouts", d.lsub); return; }
  if (d.lpop) { LPOP = LPOP === d.lpop ? "" : d.lpop; LNOTE = ""; buildSetup(); if (LPOP === "save") { const i = $("lname-" + (UI.lsub === "titan" ? "t" : "p")); if (i) i.focus(); } return; }
  if (d.lclose != null) { loClose(); buildSetup(); bayFrame(); return; } if (d.lpin != null) { LPIN = !LPIN; buildSetup(); return; }
  if (d.wpn || d.sidearm || d.ord || d.kit || d.anti || d.ch || d.tslot) prevEnd(false);   // the hovered pick is the one being equipped
  if (d.tcopy) { const c = $("tcode"); try { navigator.clipboard.writeText(c.value); $("tnote").textContent = "Copied. Paste it anywhere to share this build."; } catch (err) { c.select(); document.execCommand("copy"); } return; }
  if (d.tpaste) { if (UI.lsub !== "titan") { const r = readPilot($("tcode").value); if (!r) { $("tnote").textContent = "That is not a pilot loadout code."; return; } Object.assign(LOAD, r); LPOP = ""; } else { const r = readLoadout($("tcode").value); if (!r) { $("tnote").textContent = "That is not a loadout code this game can read."; return; } LOAD.chassis = r.cls; LOAD.tlo[r.cls] = r.lo; LPOP = ""; } }
  else if (d.tslot) { const [s, k] = d.tslot.split(":"); LOAD.tlo[LOAD.chassis] = fixLoadout(LOAD.chassis, { ...LOAD.tlo[LOAD.chassis], [s]: k }); }
  else if (d.tbuild != null) LOAD.tlo[LOAD.chassis] = fixLoadout(LOAD.chassis, BUILDS[LOAD.chassis][+d.tbuild]);
  if (d.lsave) { saveSet(d.lsave, ($("lname-" + d.lsave) || {}).value); LDEL = ""; if (/^Saved/.test(LNOTE)) LPOP = ""; }
  else if (d.lwear) { wearSet(d.lwear[0], +d.lwear.slice(1)); LDEL = ""; LNOTE = ""; GARAGE.pulse(d.lwear[0] === "p" ? "wpn" : "prim"); snd("ui_equip"); }
  else if (d.ldel) { clearTimeout(LDELT); if (LDEL === d.ldel) { (d.ldel[0] === "p" ? LOAD.psets : LOAD.tsets).splice(+d.ldel.slice(1), 1); LDEL = ""; LNOTE = "Deleted."; snd("ui_click", { pitch: .7 }); } else { LDEL = d.ldel; const armed = LDEL; LDELT = setTimeout(() => { if (LDEL === armed) { LDEL = ""; buildSetup(); } }, 3000); } }
  if (d.dpop != null) { DPOP = DPOP === d.dpop ? "" : d.dpop; DELARM = -1; LIBNOTE = ""; buildSetup(); return; }
  if (d.pasp != null) { LOAD.pasBy = LOAD.pasBy || {}; LOAD.pasBy[DF()] = d.pasp; DPOP = ""; }
  else if (d.dsave) { const n = $("dk-name"), over = deckSave(n ? n.value : ""); LIBNOTE = over ? "Saved over the deck with that name." : "Saved to your library."; DELARM = -1; }
  else if (d.dload != null) { deckLoad(+d.dload); DPOP = ""; }
  else if (d.ddel != null) { const i = +d.ddel; if (DELARM === i) { libOf(DF()).splice(i, 1); DELARM = -1; } else DELARM = i; }
  else 
  if (d.tier) { const [id, br] = d.tier.split(":"); buyTier(id, br); } else if (d.wear) { const [id, br] = d.wear.split(":"); pickBranch(id, br); } else if (d.in) cardIn(d.in, -1); else if (d.out) cardOut(d.out); else if (d.side) { LOAD.side = d.side; DKF = null; } else if (d.dkf) DKF = d.dkf === LOAD.side ? null : d.dkf; else if (d.dfilt) DFILT = d.dfilt; else if (d.dsort) DSORT = d.dsort; else if (d.wpn) LOAD.weapon = d.wpn; else if (d.sidearm) LOAD.sidearm = d.sidearm; else if (d.kit) LOAD.kit = d.kit; else if (d.anti) LOAD.anti = d.anti; else if (d.ord) LOAD.ord = d.ord; else if (d.ch) LOAD.chassis = d.ch; else if (d.paint) LOAD.paint = d.paint; else if (d.doc) LOAD.doctrine = d.doc; else if (d.pas) LOAD.passive = d.pas; else if (d.tag) { const t = LOAD.tags[DF()] || (LOAD.tags[DF()] = {}); t[d.tag] = t[d.tag] === "a" ? "b" : t[d.tag] === "b" ? "" : "a"; }
  { const s = d.wpn ? "wpn" : d.sidearm ? "sidearm" : d.ord ? "ord" : d.kit ? "kit" : d.anti ? "anti" : d.tslot ? d.tslot.split(":")[0] : d.tbuild != null || d.ch ? "x" : ""; if (s) { snd("ui_click", { pitch: .9 + Math.random() * .15 }); if (d.wpn || d.sidearm || d.anti || d.tslot) snd("ui_equip"); GARAGE.pulse(s); } }
  if (LSLOT && !LPIN && (d.wpn || d.sidearm || d.ord || d.kit || d.anti || d.ch || d.tslot)) loClose();
  LOAD.passive = pasOf(LOAD.side); saveLoad(); buildSetup(); bayFrame(); kitOut(); });
function bayFrame() { let x = 0; for (const el of document.querySelectorAll("#m-main [data-occ]")) { const r = el.getBoundingClientRect(); if (r.width && r.height) x = Math.max(x, r.right); } GARAGE.frame((x + innerWidth) / 2 / innerWidth); }
addEventListener("resize", bayFrame); setTimeout(bayFrame, 300);
{ let pt = 0; $("setup").addEventListener("mouseover", (e) => { const b = e.target.closest && e.target.closest(".lo-item[data-prev]"); if (!b) return; const [sl, k] = b.dataset.prev.split(":");
    if (LHOV && LHOV.sl === sl && LHOV.k === k) return; LHOV = { sl, k }; GARAGE.focus(camPart(sl)); const ins = $("lo-insp"); if (ins) { ins.hidden = false; ins.innerHTML = inspHtml(sl, k); } clearTimeout(pt); pt = setTimeout(() => { if (LHOV && LHOV.k === k) preview(sl, k); }, 90); });
  $("setup").addEventListener("mouseout", (e) => { const dr = e.target.closest && e.target.closest(".lo-items"); if (!dr || (e.relatedTarget && dr.contains(e.relatedTarget))) return; clearTimeout(pt); LHOV = null; prevEnd(true); const ins = $("lo-insp"); if (ins && LSLOT) ins.innerHTML = inspHtml(LSLOT, slotGet(LSLOT)); }); }
$("setup").addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && e.target.classList && e.target.classList.contains("lo-slot")) { e.preventDefault(); e.target.click(); return; } if (e.key === "Enter" && /^lname-/.test(e.target.id)) { e.preventDefault(); const b = $("setup").querySelector(`[data-lsave="${e.target.id.slice(6)}"]`); if (b) b.click(); return; } if (e.key === "Enter" && e.target.id === "dk-name") { e.preventDefault(); const b = $("setup").querySelector("[data-dsave]"); if (b) b.click(); } else if (e.key === "Escape" && DPOP) { DPOP = ""; buildSetup(); } });
// dragging cards between the collection and the deck
{ const S = $("setup"); let dragId = null;
  S.addEventListener("dragstart", (e) => { const c = e.target.closest && e.target.closest("[data-card]"); if (!c || c.getAttribute("draggable") !== "true") return; dragId = c.dataset.card; e.dataTransfer.effectAllowed = "move"; try { e.dataTransfer.setData("text/plain", dragId); } catch (err) {} c.classList.add("drag"); S.classList.add("dragging"); });
  S.addEventListener("toggle", (e) => { const t = e.target; if (t.dataset && t.dataset.tech) { if (t.open) TOPEN.add(t.dataset.tech); else TOPEN.delete(t.dataset.tech); } }, true);   // keep a card's tech open while the page redraws
  S.addEventListener("dragend", () => { dragId = null; S.classList.remove("dragging"); for (const x of S.querySelectorAll(".drag, .over")) x.classList.remove("drag", "over"); });
  S.addEventListener("dragover", (e) => { if (!dragId) return; const tgt = e.target.closest && (e.target.closest("#deck [data-slot]") || e.target.closest("#dock") || e.target.closest("#coll")); if (!tgt) return; e.preventDefault(); for (const x of S.querySelectorAll(".over")) if (x !== tgt) x.classList.remove("over"); tgt.classList.add("over"); });
  S.addEventListener("drop", (e) => { if (!dragId) return; e.preventDefault(); const slot = e.target.closest && e.target.closest("#deck [data-slot]"), dock = e.target.closest && e.target.closest("#dock"), coll = e.target.closest && e.target.closest("#coll"), fromDeck = [...S.querySelectorAll("#deck [data-card]")].some((x) => x.dataset.card === dragId);
    if (slot && !fromDeck) cardIn(dragId, +slot.dataset.slot); else if (dock && !fromDeck) cardIn(dragId, -1); else if (coll && fromDeck) cardOut(dragId); dragId = null; saveLoad(); buildSetup(); }); }
buildSetup();
$("m-nav").addEventListener("click", (e) => { const b = e.target.closest("button[data-tab]"); if (b) goTab(b.dataset.tab); });
$("m-morebtn").onclick = (e) => { e.stopPropagation(); morePop(!$("m-moremenu").classList.contains("open")); snd("ui_click", { pitch: 1.1 }); };
$("m-moremenu").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; if (b.dataset.tab) goTab(b.dataset.tab); else morePop(false); });
addEventListener("mousedown", (e) => { if (!(e.target.closest && e.target.closest(".m-more"))) morePop(false); });
$("m-fac").onclick = () => { LOAD.side = otherSide(LOAD.side); DKF = null; LOAD.passive = pasOf(LOAD.side); saveLoad(); buildSetup(); kitOut(); snd("ui_click", { pitch: .9 }); };
$("m-pills").addEventListener("click", (e) => { const b = e.target.closest("[data-jump]"); if (!b) return; const k = b.dataset.jump; if (k === "pilot" || k === "titan") goTab("loadouts", k); else { if (k === "doctrine") DPOP = "doc"; goTab("group"); } });
document.body.classList.add("menu-up"); readyBar();
for (const b of document.querySelectorAll("#m-modes button[data-role]")) { b.classList.toggle("on", (MAPKEY.split("-")[2] || "sa")[1] === b.dataset.role); b.onclick = () => { if ((MAPKEY.split("-")[2] || "sa")[1] === b.dataset.role) return; $("map-role").value = b.dataset.role; $("map-go").click(); }; }
/* Settings: Escape opens it in a match (the browser frees the mouse on Escape, so losing the mouse is the cue), and the
   menu has a button for it. It holds what a player would look for: sound on or off and its levels, mouse speed, view. */
let setOpen = false, setAt = 0;
function slRow(host, label, mn, mx, st, get, set, show = (v) => v) { const row = document.createElement("label"); row.className = "sl"; const a = document.createElement("span"); a.textContent = label; const r = document.createElement("input"); r.type = "range"; r.min = mn; r.max = mx; r.step = st; r.value = get(); const v = document.createElement("span"); v.textContent = show(+r.value);
  r.oninput = () => { set(+r.value); v.textContent = show(+r.value); }; row.append(a, r, v); host.append(row); }
function buildSettings() { const sb = $("s-snd"), mix = $("s-mix"), view = $("s-view"), pc = (v) => Math.round(v * 100) + "%"; mix.innerHTML = view.innerHTML = "";
  if (SND) { const on = !!SND.SET.on; sb.textContent = on ? "Sound is on" : "Sound is off"; sb.className = on ? "on" : ""; mix.style.opacity = on ? 1 : .45; const lv = (k, label, mx = 1.2) => slRow(mix, label, 0, mx, .01, () => SND.SET[k], (v) => { SND.SET[k] = v; SND.applyMix(); SND.saveMix(); }, pc);
    lv("master", "Overall volume"); lv("weapons", "Weapons", 1.5); lv("impacts", "Hits and blasts", 1.5); lv("world", "Troops and machines", 1.5); lv("voice", "Voices", 1.5); lv("ambience", "Wind and weather", 1.5); lv("foley", "Your footsteps and jumpkit", 1.5); lv("music", "Music", 1.5); lv("ui", "Menus and markers", 1.5);
    if (SND.setGuns) { const gb = document.createElement("button"), nw = SND.SET.guns === "new"; gb.className = nw ? "" : "on"; gb.style.cssText = "margin:8px 0;width:100%"; gb.textContent = "Gunfire: " + (nw ? "new takes (P97 to P99)" : "classic (before the sound pass)") + ". Click to compare"; gb.onclick = () => { SND.setGuns(nw ? "classic" : "new"); SND.saveMix(); buildSettings(); }; mix.append(gb); } }
  else { sb.textContent = "No sound on this browser"; sb.disabled = true; }
  slRow(view, "Mouse speed", .3, 2.5, .05, () => CFG.sens, (v) => { CFG.sens = v; saveCfg(); }); slRow(view, "Field of view", 70, 115, 1, () => CFG.fov, (v) => { CFG.fov = v; saveCfg(); }); slRow(view, "Pixel size", 1, 6, 1, () => CFG.px, (v) => { CFG.px = v; saveCfg(); makeRTs(); });
  { const wx = $("s-wx"); wx.innerHTML = ""; for (const [k, n] of SKIES) { const b = document.createElement("button"); b.textContent = n; b.className = CFG.weather === k ? "on" : ""; b.onclick = () => { CFG.weather = WEATHER.state.weather = k; saveCfg(); buildSettings(); }; wx.append(b); } }
  const tg = (id, k, label) => { const b = $(id), on = CFG[k] !== 0; b.textContent = label + (on ? " on" : " off"); b.className = on ? "on" : ""; b.onclick = () => { CFG[k] = on ? 0 : 1; saveCfg(); buildSettings(); }; }; tg("s-shadow", "shadows", "Shadows"); tg("s-line", "outlines", "Outlines"); tg("s-fps", "fps", "Frame counter"); $("fps").style.display = CFG.fps ? "block" : "none"; }
{ let n = 0, t0 = performance.now(); const tick = () => { n++; const t = performance.now(); if (t - t0 >= 1000) { if (CFG.fps) $("fps").textContent = Math.round(n * 1000 / (t - t0)) + " fps"; n = 0; t0 = t; } requestAnimationFrame(tick); }; tick(); $("fps").style.display = CFG.fps ? "block" : "none"; }
/* Leaving a match goes back to the menu by loading the page again. What you earned is saved first. A host who leaves ends the match for everybody. */
$("s-leave").onclick = () => { const b = $("s-leave"); if (!b._sure) { b._sure = true; b.textContent = B.mp === "host" ? "Press again: this ends the match for everyone" : "Press again to leave"; setTimeout(() => { b._sure = false; b.textContent = "Leave the match"; }, 4000); return; } try { saveMast(); } catch (e) {} location.reload(); };
function openSettings() { if (setOpen) return; if (panelOpen) togglePanel(); setOpen = true; setAt = performance.now(); panelOpen = true; buildSettings(); $("s-leave").style.display = started ? "" : "none"; $("settings").style.display = "block"; if (document.pointerLockElement) document.exitPointerLock(); }
function closeSettings(lock) { if (!setOpen) return; setOpen = false; panelOpen = false; $("settings").style.display = "none"; buildPanel(); if (lock && started) wantLock(); }
$("s-snd").onclick = () => { if (!SND) return; SND.enable(!SND.SET.on); if (SND.SET.on && SND.ctx && SND.ctx.state === "suspended") SND.ctx.resume(); buildSettings(); };
$("s-close").onclick = $("s-x").onclick = () => closeSettings(true); $("s-tune").onclick = () => { closeSettings(false); togglePanel(); };
const sTab = (k) => { for (const b of $("s-tabs").querySelectorAll("button")) b.classList.toggle("on", b.dataset.stab === k); for (const p of $("settings").querySelectorAll(".s-pane")) p.classList.toggle("on", p.dataset.spane === k); };
$("s-tabs").addEventListener("click", (e) => { const b = e.target.closest("button[data-stab]"); if (b) { sTab(b.dataset.stab); snd("ui_tab", { pitch: 1.15 }); } }); sTab("audio");
$("s-lab").onclick = () => { if (SND && SND.lab) { closeSettings(false); SND.lab.open(); } };
addEventListener("pagehide", () => saveMast());
/* ---------- GALACTIC WAR (Prototype 110) ----------
   A third Play mode beside Solo and Private Lobby. The rules are in mf/war.js; this is only the screen. You enlist with one
   side, pick a contested front on the star map, and Deploy to Front: the game "looks for players" (the browser never finds
   any), then loads that world's field against the AI. A win pushes the front's bar by the real formula when the match ends. */
const WUI = { sel: "", pick: "", search: null, recap: null, chron: false, note: "" };
const FCOL = { militia: "#e07a32", machine: "#4fc9dc", "": "#8a8272" }, FSH = (f) => (f ? FACS[f].short : "Nobody");
const hrs = (h) => (h >= 48 ? Math.round(h / 24) + " days" : h >= 1 ? Math.round(h) + " h" : Math.max(1, Math.round(h * 60)) + " min");
function warBar(f) { const m = shareOf(f, "militia");
  return `<div class="wf-bar" title="Coalition ${m.toFixed(1)}% · Directorate ${(100 - m).toFixed(1)}%"><i style="width:${m}%"></i><b style="left:${RULES.sunder[0]}%;width:${RULES.sunder[1] - RULES.sunder[0]}%"></b><u style="left:50%"></u><em>${m.toFixed(1)}%</em><em class="r">${(100 - m).toFixed(1)}%</em></div>`; }
function warMap(s) { const lanes = [], seen = new Set(), F = Object.fromEntries(s.fronts.map((f) => [f.id, f]));
  for (const id in SYSTEMS) for (const a of SYSTEMS[id].adj) { const k = [id, a].sort().join(); if (seen.has(k)) continue; seen.add(k); const A = SYSTEMS[id], Bq = SYSTEMS[a], hot = (F[id] && F[id].from === a) || (F[a] && F[a].from === id);
    lanes.push(`<line x1="${A.x}" y1="${A.y * .44}" x2="${Bq.x}" y2="${Bq.y * .44}" class="${hot ? "hot" : ""}"/>`); }
  const nodes = Object.values(SYSTEMS).map((q) => { const n = s.nodes[q.id], f = F[q.id], c = FCOL[n.owner], y = q.y * .44;
    return `<g data-wf="${q.id}" class="wn ${f ? "front" : ""} ${WUI.sel === q.id ? "sel" : ""}" transform="translate(${q.x} ${y})">${f ? `<circle r="3.8" class="ring"/>` : ""}<circle r="${q.capital ? 2.5 : 1.9}" fill="${n.sundered ? "url(#wf-scar)" : c}" stroke="${c}"/>${q.capital ? `<path d="M0-1.6l.5 1.1 1.2.1-.9.8.3 1.2L0 .9l-1.1.7.3-1.2-.9-.8 1.2-.1z" fill="#1a140e" transform="scale(.8)"/>` : ""}<text y="${y > 22 ? 6.2 : -4.4}">${q.name}</text>${f ? `<text y="${y > 22 ? 9 : -7.2}" class="pc">${shareOf(f, "militia").toFixed(0)} · ${shareOf(f, "machine").toFixed(0)}</text>` : ""}</g>`; }).join("");
  return `<svg class="wf-map" viewBox="-6 -9 112 58"><defs><pattern id="wf-scar" width="2" height="2" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="2" height="2" fill="#3a2a1e"/><rect width="1" height="2" fill="#a0522d"/></pattern></defs><g class="lanes">${lanes.join("")}</g>${nodes}</svg>`; }
function warFront(f, s, me, now) { const sys = SYSTEMS[f.id], n = s.nodes[f.id], fld = fieldOf(f.id, me, now), sel = WUI.sel === f.id, mine = shareOf(f, me), tags = [];
  if (sys.capital) tags.push(`<span class="wt red">Capital</span>`); if (f.sundered || n.sundered) tags.push(`<span class="wt gold">Sundered · +25% Scrap</span>`); if (f.from) tags.push(`<span class="wt">Supply lane from ${SYSTEMS[f.from].name}</span>`); if (fld.ship) tags.push(`<span class="wt">Boarding action · no Titans</span>`);
  const who = f.att ? `${FACS[f.att].name} attacks · ${FSH(n.owner)} defends` : "Neutral world · first to 53% at the timer takes it";
  return `<button class="wf ${sel ? "on" : ""}" data-wf="${f.id}"><div class="wf-h"><b>${sys.name}</b><span>${hrs(hoursLeft(f.ends, now))} left</span></div><div class="wf-s">${who}</div>${warBar(f)}
    <div class="wf-r">${f.rate.militia + f.rate.machine ? `<span style="color:${FCOL.militia}">+${f.rate.militia}%/hr</span><span style="color:${FCOL.machine}">+${f.rate.machine}%/hr</span>` : "<span>Front just opened</span>"}</div>${tags.length ? `<div class="wf-t">${tags.join("")}</div>` : ""}</button>`; }
function warDetail(f, s, me, now) { if (!f) return ""; const sys = SYSTEMS[f.id], fld = fieldOf(f.id, me, now), mine = shareOf(f, me);
  return `<div class="wf-d"><b>${sys.name}</b> · ${({ ship: "Ship boarding" })[fld.key.split("-")[0]] || CTYPES[sys.type].name} · ${PLANETS[sys.planet || "temperate"].name} · you ${fld.role === "a" ? "attack" : "defend"} · ${({ day: "clear days", clear: "clear", overcast: "overcast", rain: "rain", storm: "storms", snow: "snow", fog: "fog" })[sys.wx] || "clear"}<br>Field code ${fld.key} until the next rotation in ${hrs(hoursLeft(fld.next, now))}. Your side holds ${mine.toFixed(1)}% here; ${f.att ? (f.att === me ? "take it with 53% at the timer, or 100% early" : "keep it above 47% at the timer") : "53% at the timer takes it"}.<br><i>Perks are off in the War until a perk list is picked (canon Conquest perks or Gemini's).</i></div>`; }
function buildWar() { const host = $("m-war"); if (!host || UI.mode !== "war") return; const now = Date.now(); tick(now); const s = WS.s, w = warInfo(), b = bracket(), day = Math.min(w.days, Math.floor((now - s.start) / 864e5) + 1), tot = s.pop.militia + s.pop.machine;
  const head = `<div class="m-cardhead"><span class="m-lab">War ${String(w.n).padStart(2, "0")}: ${w.name}</span><span class="m-sub">Day ${day} of ${w.days} · ${hrs(hoursLeft(s.ends, now))} left</span></div><p class="m-sub">${s.daily} pilots in the war today (simulated) · ${b.name} bracket: a win swings ${b.swing}%, fronts last ${b.hours} h.</p>`;
  if (WUI.search) { const sr = WUI.search; host.innerHTML = head + `<div class="wf-search"><b>${sr.found === null ? `Looking for ${FACS[foe(s.enlist.fac)].name} pilots…` : "Nobody found."}</b><span>${sr.found === null ? `${SYSTEMS[sr.id].name} · a match against players counts double` : `Deploying to ${SYSTEMS[sr.id].name} against the AI. Full rewards, 1x war impact${warMatchesToday(now) >= RULES.aiFull ? " (0.25x: your two full-impact AI matches today are used)" : ""}.`}</span><i style="animation-duration:${sr.ms}ms"></i><p class="m-sub">On Roblox this search runs ${RULES.searchSecs[0]} to ${RULES.searchSecs[1]} s; here it is shortened.</p><button class="m-mini" data-war="cancel">Cancel</button></div>`; return; }
  if (s.over) { const c = s.chron[0]; host.innerHTML = head + `<div class="wf-over"><b>${c.winner === "draw" ? "The war ended in a draw." : FACS[c.winner].name + " won the war."}</b><span>${c.why}. Coalition held ${c.held.militia}, Directorate ${c.held.machine}. The next war starts within the hour.</span></div><div class="m-lobrow"><button class="m-mini" data-war="skip1">Skip an hour (test)</button></div>`; return; }
  if (!s.enlist || WUI.pick) { const pk = WUI.pick || "", moving = !!s.enlist;
    host.innerHTML = head + `<p class="wf-lead">${moving ? "Change sides once: in your first 24 hours, or before your first war match." : "Pick your side for this war. You stay with it until a capital falls or the clock ends."}</p><div class="wf-sides">${["militia", "machine"].map((f) => `<button data-enl="${f}" class="wf-side ${f} ${pk === f ? "on" : ""}" ${moving && s.enlist.fac === f ? "disabled" : ""}><b>${FACS[f].name}</b><span>${Math.round(s.pop[f] / tot * 100)}% of today's pilots</span>${underdog(f) ? `<em>Urgent reinforcements: +25% Scrap and Warbond XP</em>` : ""}<small>Friends here: on Roblox this lists them.</small></button>`).join("")}</div>
      <div class="m-lobrow"><button id="wf-enlist" class="m-mini on" data-war="enlist" ${pk ? "" : "disabled"}>${pk ? (moving ? "Move to the " : "Enlist with the ") + FACS[pk].name : "Pick a side"}</button>${moving ? `<button class="m-mini" data-war="unpick">Stay</button>` : ""}</div>
      <p class="m-sub">Solo and Private Lobby stay open: either side, any deck, full rewards, no effect on the war. Urgent reinforcements are rewards only, never combat stats.</p>`; return; }
  const me = s.enlist.fac; if (!s.fronts.some((f) => f.id === WUI.sel)) WUI.sel = s.fronts[0] ? s.fronts[0].id : "";
  const rc = WUI.recap ? `<div class="wf-recap"><b>While you were gone · ${WUI.recap.hours} h</b>${WUI.recap.lines.map((l) => `<span>${esc(l)}</span>`).join("")}<button class="m-mini" data-war="recapx">Got it</button></div>` : "";
  const m = s.me, used = warMatchesToday(now), wp = pendingWar(MAPKEY);
  host.innerHTML = head + rc + (wp ? `<div class="wf-recap"><b>Field loaded: ${SYSTEMS[wp.id].name}</b><span>No ${FACS[foe(me)].short} pilots were found, so this is against the AI. Press Drop in. When it ends, a win pushes the front.</span></div>` : "") + `<div class="wf-you"><span class="wf-chip ${me}">${FACS[me].name}${underdog(me) ? " · urgent +25%" : ""}</span>${canReassign(now) ? `<button class="m-link" data-war="move">Change sides</button>` : ""}<span class="m-sub">${m.matches} war match${m.matches === 1 ? "" : "es"} · you pushed ${m.push}% this war, ${m.day === dayOf(now) ? m.today : 0}% today · AI matches today ${Math.min(used, RULES.aiFull)} of ${RULES.aiFull} at full impact</span></div>`
    + warMap(s) + `<div class="wf-list">${s.fronts.map((f) => warFront(f, s, me, now)).join("")}</div>${warDetail(s.fronts.find((f) => f.id === WUI.sel), s, me, now)}${WUI.note ? `<p class="m-sub wf-note">${WUI.note}</p>` : ""}
    <details class="wf-chron" ${WUI.chron ? "open" : ""}><summary>War Chronicles</summary>${s.chron.map((c) => `<p><b>${esc(c.name)}</b>: ${c.winner === "draw" ? "a draw" : FACS[c.winner].name + " won"} (${esc(c.why)}, ${c.days} days).${c.mine ? ` You fought for the ${FACS[c.mine].short}${c.medal ? " and earned the campaign medal" : ""}.` : ""}</p>`).join("") || "<p>No war has ended yet.</p>"}<p class="m-sub">${s.log.slice(0, 8).map((e) => esc(e.t)).join("<br>")}</p></details>
    <div class="m-lobrow wf-test"><span class="m-sub">Test:</span><button class="m-mini" data-war="skip6">Skip 6 h</button><button class="m-mini" data-war="skip24">Skip a day</button><button class="m-mini" data-war="reset">New war</button></div>`; }
function warDeploy() { const s = WS.s; if (!s.enlist || !WUI.sel || WUI.search) return; const ms = 2600; WUI.search = { id: WUI.sel, found: null, ms }; snd("ui_confirm"); buildWar(); cta();
  WUI.search.t = setTimeout(() => { if (!WUI.search) return; WUI.search.found = false; buildWar(); WUI.search.t = setTimeout(() => { const fld = deployTo(WUI.search.id); WUI.search = null; if (!fld) { buildWar(); cta(); return; } if (LOAD.side !== s.enlist.fac) { LOAD.side = s.enlist.fac; saveLoad(); } pickMap(fld.key); }, 1600); }, ms); }
$("m-war").addEventListener("click", (e) => { const t = e.target.closest("[data-wf],[data-enl],[data-war]"); if (!t || t.disabled) return; const d = t.dataset, now = Date.now(); WUI.note = "";
  if (d.wf) { WUI.sel = d.wf; snd("ui_tab"); } else if (d.enl) WUI.pick = d.enl;
  else if (d.war === "enlist" && WUI.pick) { enlist(WUI.pick, now); WUI.pick = ""; snd("ui_equip"); } else if (d.war === "unpick") WUI.pick = ""; else if (d.war === "move") WUI.pick = foe(WS.s.enlist.fac);
  else if (d.war === "recapx") WUI.recap = null; else if (d.war === "cancel") { clearTimeout(WUI.search && WUI.search.t); WUI.search = null; }
  else if (d.war === "skip6" || d.war === "skip24" || d.war === "skip1") { skipHours({ skip6: 6, skip24: 24, skip1: 1 }[d.war], now); WUI.recap = recap(now); }
  else if (d.war === "reset") { resetWar(now); WUI.recap = null; }
  buildWar(); cta(); });
/* ---------- BROWSE, the weekend card and the first-match guide (Prototype 111) ----------
   Browse is a fourth Play mode: a mock Server Browser (Roblox needs a real server) and Community Maps, which ranks your own
   Field Editor library. The rules are in mf/browse.js. */
const BUI = { sub: "servers", size: "", mut: "", open: false, note: "", early: {} };
const firstTime = () => { let skip = false; try { skip = !!localStorage.getItem("ab-fm-skip"); } catch (e) {} return META.matches === 0 && !skip; };
const votes = () => { try { return JSON.parse(localStorage.getItem("ab-votes") || "{}") || {}; } catch (e) { return {}; } };
const edLib = () => { try { return JSON.parse(localStorage.getItem("ab-maps") || "{}") || {}; } catch (e) { return {}; } };
const mutTag = (k) => `<span class="wt gold" title="${esc(MUTATORS[k].desc)}">${MUTATORS[k].name}</span>`;
function buildBrowse() { const host = $("m-browse"); if (!host || UI.mode !== "browse") return; const now = Date.now(), wk = weekend(now);
  const seg = `<div class="m-seg"><button data-bsub="servers" class="${BUI.sub === "servers" ? "on" : ""}">Server Browser</button><button data-bsub="maps" class="${BUI.sub === "maps" ? "on" : ""}">Community Maps</button></div>`;
  let body = "";
  if (BUI.sub === "servers") { const all = servers(now), list = filterServers(all, BUI);
    body = `<div class="br-filt"><div class="m-seg">${[["", "All"], ["s", "1v1"], ["m", "2v2"], ["l", "3v3"]].map(([k, t]) => `<button data-bsize="${k}" class="${BUI.size === k ? "on" : ""}">${t}</button>`).join("")}</div>
      <select id="br-mut"><option value="">Any mutator</option>${Object.entries(MUTATORS).map(([k, m]) => `<option value="${k}" ${BUI.mut === k ? "selected" : ""}>${m.name}</option>`).join("")}</select>
      <label class="br-chk"><input type="checkbox" id="br-open" ${BUI.open ? "checked" : ""}> Room to join</label><button class="m-mini" data-br="host">Host a public game</button></div>
      <div class="br-list">${list.map((s) => { const full = s.players >= s.max; return `<div class="br-row ${full ? "full" : ""}"><span class="br-n"><b>${esc(s.name)}</b><small>${esc(s.host)} · ${FACTIONS[s.side].name} short a pilot</small></span><span>${s.field}<small>${SIZES[s.size][0]}</small></span><span class="br-t">${s.muts.map(mutTag).join("") || "<small>Standard</small>"}</span><span class="br-p">${s.players}/${s.max}${s.locked ? " 🔒" : ""}<small>${s.ping} ms</small></span><button class="m-mini" data-join="${s.id}" ${full ? "disabled" : ""}>${full ? "Full" : "Join"}</button></div>`; }).join("") || `<p class="m-sub">Nothing matches those filters.</p>`}</div>
      <p class="m-sub">${all.length} public games (made up: the browser has no server, so this list is a stand-in that changes every ten minutes). On Roblox, Join teleports you into that server.</p>`; }
  else { const V = votes(), maps = community(edLib(), V);
    body = `<div class="br-week"><b>Map of the Week</b><span>Highlands ${wk.seed.split("-")[1]}, picked for everyone this week.</span><button class="m-mini" data-play="${wk.seed}">Play it</button></div>
      <div class="br-list">${maps.map((m, i) => `<div class="br-row"><span class="br-rank">${m.ok ? i + 1 : "·"}</span><span class="br-n"><b>${esc(m.name)}</b><small>${m.sectors} sector${m.sectors === 1 ? "" : "s"} · ${m.pts} objective${m.pts === 1 ? "" : "s"} · ${m.ok ? "published" : "needs objectives in order before it can be published"}</small></span><span class="br-p">${m.plays} plays<small>▲ ${m.up}</small></span><button class="m-mini ${m.voted ? "on" : ""}" data-vote="${m.id}" ${m.ok ? "" : "disabled"}>${m.voted ? "Upvoted" : "Upvote"}</button><button class="m-mini" data-play="${m.key}" ${m.ok ? "" : "disabled"}>Play</button></div>`).join("") || `<p class="m-sub">Your Field Editor library is empty. Build a field and it shows up here.</p>`}</div>
      <div class="m-lobrow"><button class="m-mini" data-br="editor">Open the Field Editor</button></div>
      <p class="m-sub">These are the fields in your own library, ranked as the Roblox board would rank them (upvotes, then plays). The plays and votes are made up for now. On Roblox only fields that pass the editor's walk test can be published.</p>`; }
  host.innerHTML = `<div class="m-cardhead"><span class="m-lab">Browse</span><span class="m-sub">Weekend Op: ${wk.name}${wk.on ? " · on now" : " · from Friday 18:00 UTC"}</span></div>${seg}${body}${BUI.note ? `<p class="m-sub wf-note">${BUI.note}</p>` : ""}`; }
$("m-browse").addEventListener("click", (e) => { const t = e.target.closest("button"); if (!t || t.disabled) return; const d = t.dataset; BUI.note = "";
  if (d.bsub) BUI.sub = d.bsub; else if (d.bsize !== undefined) BUI.size = d.bsize;
  else if (d.join) BUI.note = "Joining a public game needs a Roblox server. In the browser, ask the host for their room code and join it from Lobby.";
  else if (d.br === "host") { setMode("lobby"); snd("ui_tab"); return; } else if (d.br === "editor") { goTab("editor"); return; }
  else if (d.vote) { const V = votes(); if (V[d.vote]) delete V[d.vote]; else V[d.vote] = 1; try { localStorage.setItem("ab-votes", JSON.stringify(V)); } catch (e) {} }
  else if (d.play) { pickMap(d.play); return; }
  snd("ui_tab"); buildBrowse(); });
$("m-browse").addEventListener("change", (e) => { if (e.target.id === "br-mut") BUI.mut = e.target.value; else if (e.target.id === "br-open") BUI.open = e.target.checked; buildBrowse(); });
// the weekend card in Solo, and the first-match card above everything for a new pilot
function buildExtras() { const wk = weekend(), w = $("m-weekend"), f = $("m-first"); if (w) w.innerHTML = `<div class="m-cardhead"><span class="m-lab">Weekend Op${wk.on ? " · on now" : " · Friday 18:00 UTC"}</span></div><p class="br-wk"><b>${wk.name}</b> ${esc(wk.desc)}</p><p class="m-sub">Weekend playlists are tags for now; their rules come later through Tuning.</p>`;
  if (f) { const on = firstTime() && UI.mode === "solo"; f.hidden = !on; if (on) f.innerHTML = `<div class="m-cardhead"><span class="m-lab">Your first drop</span></div><p class="br-wk">One guided solo match: you attack, your squads go with you, and tips come as you need them. Galactic War and Browse open after it.</p><div class="m-lobrow"><button class="m-mini" data-fm="skip">Skip the guide</button></div>`; } }
$("m-first").addEventListener("click", (e) => { if (e.target.closest("[data-fm]")) { try { localStorage.setItem("ab-fm-skip", "1"); } catch (er) {} buildExtras(); setMode(UI.mode); } });
function gateHtml(m) { return `<div class="m-cardhead"><span class="m-lab">${m === "war" ? "Galactic War" : "Browse"}</span></div><p class="br-wk">This opens after your first match, so the first thing you do is play.</p><div class="m-lobrow"><button class="m-mini on" data-gate="play">Back to Solo</button><button class="m-mini" data-gate="${m}">Open it now</button></div>`; }
$("m-gate").addEventListener("click", (e) => { const b = e.target.closest("[data-gate]"); if (!b) return; if (b.dataset.gate === "play") setMode("solo"); else { BUI.early[b.dataset.gate] = true; setMode(b.dataset.gate); } });
function setMode(m) { UI.mode = m; uiSave(); for (const b of $("m-mode").querySelectorAll("button")) b.classList.toggle("on", b.dataset.mode === m); $("m-lobby").hidden = m !== "lobby";
  const gate = AFTER_FIRST.includes(m) && firstTime() && !BUI.early[m], war = m === "war" && !gate, br = m === "browse" && !gate, wide = war || br, col = $("m-war").closest(".m-col");
  $("m-gate").hidden = !gate; if (gate) $("m-gate").innerHTML = gateHtml(m); $("m-war").hidden = !war; $("m-browse").hidden = !br; $("m-weekend").hidden = m !== "solo";
  $("m-modes").hidden = m === "war" || m === "browse"; $("m-fieldcard").hidden = m === "war" || m === "browse"; col.classList.toggle("war", wide); buildExtras();
  if (wide) col.dataset.occ = ""; else delete col.dataset.occ; if (war) { if (!WUI.recap) WUI.recap = recap(); buildWar(); } if (br) buildBrowse(); cta(); setTimeout(bayFrame, 60); }
$("m-mode").addEventListener("click", (e) => { const b = e.target.closest("button[data-mode]"); if (b && b.dataset.mode !== UI.mode) { setMode(b.dataset.mode); snd("ui_tab"); } }); setMode(UI.mode);
/* the four preset kinds come in three sizes, numbered 101, 202 and 303; a size pill on a custom field keeps its kind and number */
{ const cur = MAPKEY.split("-"), tail = cur[2] || "sa", NUM = { s: "101", m: "202", l: "303" }, PS = cur[3] ? "-" + cur[3] : "", preset = ["city", "ship", "colony", "highlands"].includes(cur[0]) && cur[1] === NUM[tail[0]];
  for (const b of document.querySelectorAll("#presets button[data-kind]")) { b.classList.toggle("on", preset && cur[0] === b.dataset.kind); b.onclick = () => { if (preset && cur[0] === b.dataset.kind) return; pickMap(b.dataset.kind + "-" + NUM[tail[0]] + "-" + tail + PS); }; }
  for (const b of document.querySelectorAll("#m-size button[data-size]")) { const z = b.dataset.size; b.classList.toggle("on", tail[0] === z); b.onclick = () => { if (tail[0] === z) return; pickMap(cur[0] + "-" + (preset ? NUM[z] : cur[1]) + "-" + z + (tail[1] || "a") + PS); }; }
  /* the planet: the same field on another world (P95). Temperate is the plain key. */
  { const row = $("m-planet"), now = PLANETS[cur[3]] ? cur[3] : "temperate"; for (const [k, pl] of Object.entries(PLANETS)) { const b = document.createElement("button"); b.textContent = pl.name; b.classList.toggle("on", k === now); b.onclick = () => { if (k === now) return; pickMap(cur[0] + "-" + cur[1] + "-" + tail + (k === "temperate" ? "" : "-" + k)); }; row.appendChild(b); } }
  $("m-custom").onclick = () => { const f = $("m-field"); f.hidden = !f.hidden; snd("ui_click", { pitch: 1.1 }); }; } addEventListener("keydown", (e) => { if (e.code === "KeyU" && started && B.over && !B.mp && !campDone && !pendingFor(MAPKEY)) { const p = MAPKEY.split("-"); p[2] = p[2][0] + (p[2][1] === "a" ? "d" : "a"); pickMap(p.join("-")); } }); $("m-settings").onclick = openSettings;
$("s-export").onclick = () => { saveLoad(); saveMast(); exportSave(); $("s-savenote").textContent = "Saved as afterburn-save.json."; }; $("s-import").onclick = () => $("s-file").click(); $("s-file").onchange = (e) => { if (e.target.files[0]) importSave(e.target.files[0], $("s-savenote")); };
/* ---------- ARMORY: the store (Prototype 108) ----------
   The vault's Store and Armory draft (from the Gemini shop spec), with Hayden's calls of 2026-12-02: a fourth top tab,
   Scrap buys looks only, no Armory Expansion. A 44px sub-nav (Featured, Warbond, Titans, Pilots, Squads, Passes) with the
   Scrap and R$ pills, a 520px catalog column on the left, the hangar open on the right wearing what you hover, and a 300px
   inspector bottom right. Paid items carry a "Cosmetic only" tag and need a second click to confirm. R$ here is a test
   wallet: nothing is charged. The rules (prices, wallet, rewards) live in mf/meta.js with no screen code. */
const ARM = { cat: "featured", sel: null, confirm: false, note: "", base: null, hov: null, wbPage: 0 };
const CURN = { scrap: "Scrap", robux: "R$" };
const fmtP = (it) => (it.cur === "scrap" ? `${it.price.toLocaleString()} Scrap` : `${it.price} R$`) + (it.per ? " " + it.per : "");
const KINDN = { paint: "Paint", decal: "Decals", vfx: "Titanfall effect", voice: "Voice pack", visor: "Visor", trail: "Jump trail", skin: "Weapon skin", livery: "Squad livery", banner: "Banner", pass: "Pass", boost: "Boost" };
const armBay = () => (ARM.cat === "pilots" ? "pilot" : "titan");
// paints preview on your own Titan and pilot: hovering puts it on, leaving takes it off unless it's the one picked
function armWear(id) { const it = itemById(id); if (ARM.base === null) ARM.base = LOAD.paint; const want = it && it.kind === "paint" ? it.color : ARM.base; if (LOAD.paint !== want) { LOAD.paint = want; GARAGE.refresh(); } }
function armRestore() { if (ARM.base !== null && LOAD.paint !== ARM.base) { LOAD.paint = ARM.base; GARAGE.refresh(); } ARM.base = null; ARM.hov = null; }
const armCard = (it, big) => { const own = owns(it.id) && !it.consumable, paid = it.cur === "robux";
  return `<button class="ar-item ${big ? "hero" : ""} ${ARM.sel === it.id ? "on" : ""} ${own ? "own" : ""}" data-item="${it.id}">
    <span class="ar-sw ${it.kind}" ${it.color ? `style="--sw:${it.color}"` : `data-k="${KINDN[it.kind] || ""}"`}></span>
    <b>${esc(it.name)}</b><i>${KINDN[it.kind] || ""}</i>
    <span class="ar-price ${it.cur}">${own ? "Owned" : fmtP(it)}</span>${paid ? `<em class="ar-tag">Cosmetic only</em>` : ""}</button>`; };
function armInspector() { const it = itemById(ARM.sel); if (!it) return `<div class="ar-insp ar-empty"><span class="m-lab">Armory</span><p class="m-sub">Hover an item to see it on your loadout. Click one to look closer.</p></div>`;
  const own = owns(it.id) && !it.consumable, c = canBuy(it.id), paid = it.cur === "robux", live = it.kind === "paint";
  const wearing = live && ARM.base === it.color;
  let act = "";
  if (own) act = live ? `<button class="ar-btn ${wearing ? "" : "ar-go"}" data-equip="${it.id}" ${wearing ? "disabled" : ""}>${wearing ? "Equipped" : "Equip"}</button>` : `<p class="m-sub">Yours. It goes on when its model or sound is ready.</p>`;
  else if (ARM.confirm) act = `<div class="ar-confirm"><b>${esc(it.name)} · ${fmtP(it)}</b><span>${paid ? "Cosmetic only · Permanent unlock" + (it.consumable ? " · Used once" : "") : "Permanent unlock"}</span>${paid ? `<span class="ar-test">Test purchase: R$ comes from the test wallet, nothing is charged.</span>` : ""}
      <div class="ar-row"><button class="ar-btn ar-go" data-buy="${it.id}">Confirm</button><button class="ar-btn" data-cancel>Cancel</button></div></div>`;
  else act = `<button class="ar-btn ar-go" data-ask="${it.id}" ${c.ok ? "" : "disabled"}>Unlock · ${fmtP(it)}</button>${c.ok ? "" : `<p class="m-sub warn">${esc(c.why)}</p>`}`;
  return `<div class="ar-insp"><div class="ar-ihead"><span class="m-lab">${KINDN[it.kind] || ""}</span>${paid ? `<em class="ar-tag">Cosmetic only</em>` : `<em class="ar-tag free">Earned</em>`}</div>
    <h3>${esc(it.name)}</h3><p class="m-sub">${esc(it.holds)}</p>
    ${live ? `<p class="ar-fair">Shows on your Titan and pilot trim. Team outlines never change.</p>` : it.kind === "voice" || it.kind === "vfx" ? `<button class="ar-btn" disabled title="Not recorded yet">▶ Test ${it.kind === "voice" ? "voice" : "VFX"}</button><p class="m-sub">The voice lines and effects aren't made yet, so there's nothing to play.</p>` : it.kind === "pass" || it.kind === "boost" ? "" : `<p class="m-sub">No preview yet: this look arrives with its model.</p>`}
    ${act}${ARM.note ? `<p class="ar-note">${esc(ARM.note)}</p>` : ""}</div>`; }
function armHtml() { const items = itemsIn(ARM.cat);
  let list = "";
  if (ARM.cat === "warbond") list = wbHtml();
  else if (ARM.cat === "featured") list = armCard(items[0], true) + `<div class="ar-grid two">${items.slice(1).map((x) => armCard(x)).join("")}</div>`;
  else list = `<div class="ar-grid">${items.map((x) => armCard(x)).join("")}</div>`;
  const lastBuy = META.log[0];
  return `<section data-pane="armory"><nav class="ar-nav">${CATS.map((c) => `<button data-cat="${c.id}" class="${ARM.cat === c.id ? "on" : ""}">${c.name}</button>`).join("")}
      <span class="ar-wallet"><span class="ar-cur scrap" title="Scrap: earned in matches">${META.scrap.toLocaleString()} <i>Scrap</i></span><span class="ar-cur robux" title="Test R$: nothing is charged">${META.robux.toLocaleString()} <i>R$ test</i></span><button class="ar-reset" data-reset title="Put the test wallet back to ${TEST_ROBUX} R$">↺</button></span></nav>
    <div class="ar-col ${ARM.cat === "warbond" ? "wide" : ""}" data-occ>${list}<p class="ar-fairline">Everything you can play with is open to everyone. The Armory only sells looks, sounds and conveniences. ${lastBuy ? `Last: ${esc((itemById(lastBuy.id) || {}).name || lastBuy.id)}${lastBuy.test ? " (test)" : ""}.` : ""}</p></div>
    ${armInspector()}</section>`; }
/* The Warbond and Daily Orders (Prototype 109): a free track (cyan) and the pass track (amber), ten tiers a page, a bar to
   the next tier, and today's orders underneath with claim and one free swap a day. Hovering a paint reward shows it on you. */
const rwName = (r) => (r.scrap ? `${r.scrap} Scrap` : (itemById(r.item) || {}).name || r.item);
function wbTile(track, n) { const r = WARBOND[track][n - 1], got = META.wb[track][n], can = canClaimTier(track, n), reached = n <= wbTier(), locked = track === "paid" && !hasWarbondPass();
  return `<div class="wb-t ${track} ${got ? "got" : can ? "can" : reached ? "" : "far"}" ${r.item ? `data-item="${r.item}"` : ""} title="Tier ${n}: ${esc(rwName(r))}">
    <i>${n}</i>${r.item && itemById(r.item).color ? `<span class="wb-sw" style="background:${itemById(r.item).color}"></span>` : `<span class="wb-ic ${r.item ? "it" : "sc"}">${r.scrap ? r.scrap : ({ visor: "Visor", trail: "Trail", livery: "Livery", decal: "Decals", banner: "Banner" })[itemById(r.item).kind] || "Look"}</span>`}
    ${got ? `<u>✓</u>` : can ? `<button data-tier="${track}:${n}">Claim</button>` : locked && reached ? `<u class="lk">Pass</u>` : ""}</div>`; }
function wbHtml() { const page = ARM.wbPage || 0, tiers = Array.from({ length: 10 }, (_, i) => page * 10 + i + 1), tier = wbTier(), into = wbIntoTier(), pct = Math.round(100 * into / WARBOND.xpPerTier), O = META.orders, nClaim = claimable();
  const left = 86400e3 - (Date.now() % 86400e3), hh = Math.floor(left / 3600e3), mm = Math.floor(left / 60e3) % 60;
  const ord = O.list.map((o) => { const t = orderTpl(o); return `<div class="od ${o.done ? "done" : ""}"><div class="od-top"><b>${esc(t.text)}</b><span>${t.scrap} Scrap · ${t.xp} XP</span></div>
      <div class="od-bar"><div style="width:${Math.round(100 * o.prog / t.goal)}%"></div></div><div class="od-foot"><span class="n">${o.prog} / ${t.goal}</span>${o.day < dayOf() ? `<em>banked</em>` : ""}
      ${o.done ? `<button class="ar-btn ar-go" data-claimo="${o.uid}">Claim</button>` : canReroll() ? `<button class="ar-btn" data-reroll="${o.uid}" title="One free swap a day">Swap</button>` : ""}</div></div>`; }).join("");
  return `<div class="wb-head"><div><span class="m-lab">Operations Warbond</span><h3>${esc(WARBOND.name)}</h3></div><div class="wb-tier"><b class="n">${tier}</b><span>/ ${WARBOND.tiers}</span></div></div>
    <div class="wb-prog"><div class="wb-bar"><div style="width:${tier >= WARBOND.tiers ? 100 : pct}%"></div></div><span class="n">${tier >= WARBOND.tiers ? "Complete" : `${into} / ${WARBOND.xpPerTier} XP to tier ${tier + 1}`}</span>${boostOn() ? `<em class="wb-boost">2x XP</em>` : ""}</div>
    <div class="wb-pages"><div class="m-seg"><button data-wbpage="0" class="${page === 0 ? "on" : ""}">Tiers 1-10</button><button data-wbpage="1" class="${page === 1 ? "on" : ""}">Tiers 11-20</button></div>${nClaim ? `<button class="ar-btn ar-go" data-claimall>Claim all (${nClaim})</button>` : ""}</div>
    <div class="wb-row"><span class="wb-lab free">Free track</span><div class="wb-tiles">${tiers.map((n) => wbTile("free", n)).join("")}</div></div>
    <div class="wb-row"><span class="wb-lab paid">Warbond pass${hasWarbondPass() ? "" : ` <button class="m-link" data-cat="passes">Get it</button>`}</span><div class="wb-tiles">${tiers.map((n) => wbTile("paid", n)).join("")}</div></div>
    <p class="ar-fairline">Warbonds never run out. Buy the pass late and every tier you have reached opens at once.</p>
    <div class="od-head"><span class="m-lab">Daily Orders</span><span class="m-sub">New orders in ${hh}h ${mm}m · they bank for 3 days</span></div>
    <div class="od-list">${ord || `<p class="m-sub">All done. New orders arrive at the next reset.</p>`}</div>`; }
function armBadge() { const b = document.querySelector('#m-nav button[data-tab="armory"]'); if (!b) return; const n = claimable(); b.innerHTML = "Armory" + (n ? ` <span class="m-badge">${n}</span>` : ""); }
function buildArmory() { const el = $("armory"); if (!el) return; refreshOrders(); el.innerHTML = armHtml(); armBadge(); if (UI.tab === "armory") setTimeout(bayFrame, 30); }
function armClick(e) { const b = e.target.closest("button"); if (!b || b.disabled) return; const d = b.dataset;
  if (d.cat) { if (ARM.cat !== d.cat) { ARM.cat = d.cat; ARM.sel = null; ARM.confirm = false; ARM.note = ""; armRestore(); GARAGE.setTab(armBay()); snd("ui_tab"); } }
  else if (d.item) { ARM.sel = d.item; ARM.confirm = false; ARM.note = ""; armWear(d.item); snd("ui_click"); }
  else if (d.ask) { ARM.confirm = true; snd("ui_click"); }
  else if ("cancel" in d) { ARM.confirm = false; snd("ui_click"); }
  else if (d.buy) { const r = buy(d.buy); ARM.confirm = false; if (r.ok) { ARM.note = r.item.cur === "robux" ? "Unlocked (test purchase)." : "Unlocked."; snd("ui_equip"); } else { ARM.note = r.why; snd("ui_deny"); } }
  else if (d.equip) { const it = itemById(d.equip); if (it && it.color) { ARM.base = it.color; LOAD.paint = it.color; saveLoad(); GARAGE.refresh(); GARAGE.pulse("ch"); readyBar(); ARM.note = "Equipped. Change it any time in Loadouts."; snd("ui_equip"); } }
  else if (d.wbpage) { ARM.wbPage = +d.wbpage; snd("ui_click"); }
  else if (d.tier) { const [tr, n] = d.tier.split(":"), r = claimTier(tr, +n); if (r.ok) { ARM.note = ""; snd("ui_equip"); } }
  else if ("claimall" in d) { claimAllTiers(); for (const o of [...META.orders.list]) if (o.done) claimOrder(o.uid); snd("ui_equip"); }
  else if (d.claimo) { if (claimOrder(+d.claimo).ok) snd("ui_equip"); }
  else if (d.reroll) { const r = rerollOrder(+d.reroll); snd(r.ok ? "ui_click" : "ui_deny"); }
  else if ("reset" in d) { resetTestRobux(); ARM.note = "Test wallet back to " + TEST_ROBUX + " R$."; snd("ui_click"); }
  buildArmory(); }
$("armory").addEventListener("click", armClick); armBadge();
$("setup").addEventListener("click", (e) => { const b = e.target.closest("[data-armory]"); if (b) { e.stopPropagation(); ARM.cat = "titans"; goTab("armory"); } }, true);
$("armory").addEventListener("mouseover", (e) => { const b = e.target.closest("[data-item]"); if (b && ARM.hov !== b.dataset.item) { ARM.hov = b.dataset.item; armWear(b.dataset.item); } });
$("armory").addEventListener("mouseleave", () => { ARM.hov = null; armWear(ARM.sel); });
function escStep() { if (setOpen) return false; if (panelOpen) { togglePanel(); return true; }
  if ($("m-moremenu").classList.contains("open")) { morePop(false); return true; }
  if (typeof DPOP !== "undefined" && DPOP) { DPOP = ""; DELARM = -1; buildSetup(); return true; }
  if (LPOP) { LPOP = ""; buildSetup(); return true; } if (LSLOT) { loClose(); buildSetup(); bayFrame(); return true; }
  if (UI.tab === "armory" && ARM.confirm) { ARM.confirm = false; buildArmory(); return true; } if (UI.tab === "armory" && ARM.sel) { ARM.sel = null; ARM.note = ""; armWear(null); buildArmory(); return true; }
  if (UI.tab !== "play") { goTab("play"); return true; } return false; }
addEventListener("keydown", (e) => { if (e.code !== "Escape" || e.repeat || started) return; if (escStep()) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
addEventListener("keydown", (e) => { if (e.code !== "Escape" || e.repeat) return; if (setOpen) { if (performance.now() - setAt > 300) closeSettings(false); } else if (!document.pointerLockElement && (!started || noLock) && !MAP.on) openSettings(); });   // closing with Escape leaves the mouse free: click the field to take it back
function togglePanel() { if (setOpen) return; panelOpen = !panelOpen; $("panel").style.display = panelOpen ? "block" : "none"; if (panelOpen) { if (document.pointerLockElement) document.exitPointerLock(); } else if (started) wantLock(); }
const SLIDERS = [["px", "Pixel size", 1, 6, 1], ["fov", "Field of view", 70, 115, 1], ["sens", "Mouse speed", .3, 2.5, .05], ["sprint", "Sprint speed", 6, 14, .5], ["jump", "Jump power", 5, 11, .2],
  ["gravity", "Gravity", 12, 34, 1], ["air", "Air control", .5, 6, .25], ["wallTime", "Wall run time", .6, 4, .05], ["wallSpeed", "Wall run speed", 7, 16, .5], ["wallKick", "Wall kick", 3, 11, .5], ["slideBoost", "Slide boost", 0, 7, .5]];
const SKIES = [["day", "Clear day"], ["clear", "Dusk"], ["overcast", "Overcast"], ["rain", "Rain"], ["storm", "Storm"], ["snow", "Snow"], ["fog", "Fog"]];
function buildPanel() { const host = $("sliders"); host.innerHTML = "";
  for (const [k, label, mn, mx, st] of SLIDERS) { const row = document.createElement("label"); row.className = "sl"; const a = document.createElement("span"); a.textContent = label; const r = document.createElement("input"); r.type = "range"; r.min = mn; r.max = mx; r.step = st; r.value = CFG[k]; const v = document.createElement("span"); v.textContent = CFG[k];
    r.oninput = () => { CFG[k] = +r.value; v.textContent = r.value; saveCfg(); if (k === "px") makeRTs(); }; row.append(a, r, v); host.append(row); }
  $("t-outline").className = CFG.outlines ? "on" : ""; $("t-pal").className = CFG.palette ? "on" : ""; $("t-block").className = CFG.blocks ? "on" : "";
  const sk = $("skies"); sk.innerHTML = ""; for (const [k, n] of SKIES) { const b = document.createElement("button"); b.textContent = n; b.className = CFG.weather === k ? "on" : ""; b.onclick = () => { CFG.weather = WEATHER.state.weather = k; saveCfg(); buildPanel(); }; sk.append(b); } }
$("t-outline").onclick = () => { CFG.outlines = CFG.outlines ? 0 : 1; saveCfg(); buildPanel(); };
$("t-pal").onclick = () => { CFG.palette = CFG.palette ? 0 : 1; saveCfg(); buildPanel(); };
$("t-block").onclick = () => { CFG.blocks = CFG.blocks ? 0 : 1; saveCfg(); buildPanel(); };
$("t-reset").onclick = () => { Object.assign(CFG, DEF); WEATHER.state.weather = CFG.weather; saveCfg(); buildPanel(); makeRTs(); };
$("t-close").onclick = togglePanel;
/* v4 pacing hooks: whose side this pilot is on, the Titan meter for the side with fewer Titans up, and a sector taken */
function mySide() { return B.mp && !MY.south ? "foe" : "you"; }
function fewerTitans() { const me = mySide(), n = (s) => TITANS.filter((t) => t.alive && t.team === s).length; return n(me) < n(me === "you" ? "foe" : "you"); }
B.hooks.standNow = (sels) => standStep(0, sels);
B.hooks.meterFor = (who, n) => { if (who === "you" && !P.mine) P.meter = Math.min(100, P.meter + n); };
B.hooks.sectorFell = (a) => { if (a === mySide() && P.dead <= 0 && !P.mine) P.meter = Math.min(100, P.meter + V4.pacing.refundMeter); else if (a !== mySide()) say("Emergency reserve: 60 Command Points to hold the next line.", 3); };
if (SND) { const vol = $("t-vol"), volv = $("t-volv"), sb = $("t-snd"), showSnd = () => { vol.value = SND.SET.master; volv.textContent = (+SND.SET.master).toFixed(2); sb.textContent = SND.SET.on ? "Sound is on" : "Sound is off"; sb.className = SND.SET.on ? "on" : ""; };
  vol.oninput = () => { SND.SET.master = +vol.value; SND.applyMix(); SND.saveMix(); showSnd(); }; sb.onclick = () => { SND.enable(!SND.SET.on); showSnd(); };
  $("t-lab").onclick = $("lab").onclick = () => SND.lab.open(); SND.lab.onClose = showSnd; showSnd(); }
$("t-meter").onclick = () => { P.meter = 100; $("t-note").textContent = "Your Titan is ready. Go back to the yard and press V."; };
$("t-copy").onclick = () => { const txt = JSON.stringify(CFG); const done = (ok) => { $("t-note").textContent = ok ? "Copied. Paste it to Claude and the numbers can become the new defaults." : txt; };
  try { navigator.clipboard.writeText(txt).then(() => done(true), () => done(false)); } catch (e) { done(false); } };
buildPanel();

const el = Object.fromEntries(["speed", "ammo", "hpfill", "kills", "timer", "state", "cross", "meterfill", "meterlab", "wname", "lab1", "foe", "foefill", "cockpit", "tl", "bl", "br",
  "pn0", "pn1", "pn2", "ck", "ck2", "ck-strip", "ck-rng", "ck-lock", "ck-locklab", "ck-warn", "ck-sys", "ck-radar", "ck-wpn", "ck-vit", "ck-boot", "ck-ammo", "ck-ammoarc", "ck-sharc", "ck-frame"].map((k) => [k, $(k)]));
let hudT = 0, warnKey = "";
{ let h = ""; for (let d = -360; d <= 720; d += 15) { const n = ((d % 360) + 360) % 360; h += `<span style="left:${(d + 360) * 4}px">${n % 90 === 0 ? "NESW"[n / 90] : n % 45 === 0 ? n : "·"}</span>`; } el["ck-strip"].innerHTML = h; }
const TRI = '<svg viewBox="0 0 20 18" width="15" height="13"><path d="M10 1.5 18.5 16.5H1.5Z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M10 6.5v5M10 13.5v1.2" stroke="currentColor" stroke-width="2"/></svg>';
const segs = (n, of, ch = "▮") => `<b>${ch.repeat(Math.max(0, n))}</b><i>${ch.repeat(Math.max(0, of - n))}</i>`;
const flick = (u) => (u < 0 ? 1 : u < .15 ? .25 : u < .3 ? .9 : u < .45 ? .4 : u < .6 ? .8 : u < .85 ? (.85 - u) * 2 : 0);
const rctx = el["ck-radar"].getContext("2d");
/* the ability bar: one picture per button. Full colour when it can be used, grey while it charges, with the colour filling
   back up from the bottom as the wait runs down. The key that fires it sits on the corner. */
const AB = { box: $("ck-abil"), sig: "", cells: {}, was: {} };
function abBar(t) { const lo = loOf(t), list = [["q", "Q", lo.q, ORDQ[lo.q].name, "#f6c868"], ["e", "E", lo.e, DEFE[lo.e].name, "#8fe0f0"], ["v", "V", "punch", "Fist", "#f1ead9"], ["c", "C", "smoke", "Electric smoke", "#bfeaff"], ["sp", "SPACE", "dash", "Dash", "#8fe0f0"], ["x", "X", lo.x, CORES[lo.x].name, "#f6c868"]];
  const sig = list.map((l) => l[2]).join(); if (AB.sig !== sig) { AB.sig = sig; AB.was = {}; AB.box.innerHTML = list.map(([id, key, k, name, col]) => `<div class="ab ab-${id}" data-ab="${id}" title="${name}"><img class="g" src="${signOf(k, "#8f969b")}"><img class="c" src="${signOf(k, col)}"><kbd>${key}</kbd><span></span></div>`).join(""); AB.cells = {}; for (const e of AB.box.children) AB.cells[e.dataset.ab] = e; }
  const dcd = CHASSIS[t.cls].dashCd / (t.ocT > 0 ? 2 : 1), st = {
    q: lo.q === "gas" ? [t.cans > 0 ? 1 : 1 - t.rk / ORDQ.gas.cd, t.cans > 0 ? t.cans : Math.ceil(t.rk)] : [t.rk <= 0 ? 1 : 1 - t.rk / ORDQ[lo.q].cd, t.rk > 0 ? Math.ceil(t.rk) : ""],
    e: [t.vortexCd <= 0 ? 1 : 1 - t.vortexCd / DEFE[lo.e].cd, t.vortexCd > 0 ? Math.ceil(t.vortexCd) : ""],
    v: [t.punchCd <= 0 ? 1 : 1 - t.punchCd / 1.3, ""],
    c: [t.smoke > 0 ? 1 : t.smokeGot ? 0 : Math.min(.99, t.core / .25), t.smoke > 0 ? (t.smoke > 1 ? t.smoke : "") : t.smokeGot ? "" : Math.floor(t.core * 400) + "%"],
    sp: [t.dash >= 1 ? 1 : clamp(t.dashT / dcd, 0, .99), t.dash >= 1 ? t.dash : Math.ceil(dcd - t.dashT)],
    x: [Math.min(1, t.core), t.core >= 1 ? "" : Math.floor(t.core * 100) + "%"] };
  for (const id in st) { const e = AB.cells[id]; if (!e) continue; const [p0, txt] = st[id], p = clamp(p0, 0, 1), rdy = p >= 1; if (rdy && AB.was[id] === false) { e.classList.remove("pop"); void e.offsetWidth; e.classList.add("pop"); } AB.was[id] = rdy;
    e.classList.toggle("rdy", rdy); e.children[1].style.clipPath = `inset(${((1 - p) * 100).toFixed(1)}% 0 0 0)`; e.children[1].style.opacity = rdy ? 1 : .75; const sp = e.children[3]; sp.className = rdy ? "n" : ""; sp.textContent = txt; } }
/* the reticle shows the gun as it is right now: brackets at the edge of the real spread, a three-way fan for the Splitter's
   split shot, a closing ring while the rail charges, a wide ring for the Leadwall, and amber while the Smart Core aims for you */
const CKC = { r: 20, svg: null };
function ckCone(t, dt) { if (!CKC.svg) { CKC.svg = $("ck-ret"); CKC.tk = $("ck-tk"); CKC.ring = $("ck-sp"); CKC.fan = $("ck-fan"); }
  t.bloom = Math.max(0, (t.bloom || 0) - dt * (loOf(t).prim === "vulcan" ? 1.2 : 2.4)); const p = loOf(t).prim, s = mechSpread(t), px = Math.tan(s) / Math.tan(cam.fov * Math.PI / 360) * innerHeight / 2;
  let want = clamp(7 + px * 1.5, 7, 100);   /* drawn half again as wide as the true cone, never smaller than the dot */ if (p === "rail") want = 8 + (1 - clamp(t.chg || 0, 0, 1)) * 34; CKC.r += (want - CKC.r) * (1 - Math.exp(-dt * 18)); const r = CKC.r, g = 7;
  CKC.tk.setAttribute("d", `M0 ${-r}V${-r - g}M0 ${r}V${r + g}M${-r} 0H${-r - g}M${r} 0H${r + g}`); CKC.ring.setAttribute("r", r.toFixed(1)); CKC.ring.style.opacity = p === "flak" || p === "rail" || p === "arcrep" ? .9 : .35;
  const fan = p === "splitter" && P.adsHeld; CKC.fan.style.display = fan ? "" : "none"; if (fan) { const o = Math.tan(.045) / Math.tan(cam.fov * Math.PI / 360) * innerHeight / 2; CKC.fan.setAttribute("d", [-o, 0, o].map((x) => `M${x.toFixed(1)} -9V9`).join("")); }
  CKC.svg.setAttribute("stroke", t.smartT > 0 ? "#f2c46a" : myBlind > 0 ? "#ff8a6a" : "#8fe0f0"); CKC.svg.classList.toggle("lob", p === "slag" || p === "howitzer"); }
function cockpit(dt) {
  CK.t += dt; CK.glitch = Math.max(0, CK.glitch - dt); const t = P.titan, on = CK.mode !== "off" && !MAP.on; $("hud").classList.toggle("mapon", MAP.on);
  el.cockpit.style.display = on ? "block" : "none"; el.tl.style.display = el.bl.style.display = el.br.style.display = on ? "none" : "block"; el.cross.style.display = on ? "none" : "block"; msg.style.top = on ? "28%" : "22%"; if (!on) return;
  let op = [0, 0, 0], hud = 1, frame = 1;
  if (CK.mode === "dark") { const k = clamp(CK.t / .45, 0, 1); op = [k, k, k]; hud = 0; frame = k; }
  else if (CK.mode === "boot") { op = [flick((CK.t - .4) / .5), flick((CK.t - .12) / .5), flick((CK.t - .56) / .5)]; hud = CK.t < .75 ? 0 : CK.t < 1.05 ? (rnd() < .6 ? 1 : .2) : 1; if (CK.t > 1.5) CK.mode = "on"; }
  else if (CK.mode === "shut") { const k = clamp(CK.t / .3, 0, 1); op = [k, k * k, k]; hud = 1 - k; }
  else if (CK.glitch > 0) { op = [rnd() * .35, rnd() * .2, rnd() * .35]; el.ck.style.transform = `translate(${(rnd() - .5) * 8}px, ${(rnd() - .5) * 4}px)`; } else el.ck.style.transform = "";
  el.pn0.style.opacity = op[0]; el.pn1.style.opacity = op[1]; el.pn2.style.opacity = op[2]; el.ck.style.opacity = el.ck2.style.opacity = hud; el["ck-frame"].style.opacity = frame;
  const bt = el["ck-boot"]; if (CK.mode === "boot" && CK.t < 1.45) { bt.style.display = "block"; bt.innerHTML = ["REACTOR ONLINE", "PILOT LINK ESTABLISHED", "WEAPONS FREE"].filter((_, i) => CK.t > .2 + i * .3).join("<br>"); } else bt.style.display = "none";
  if (!t) return;
  // the bracket: whatever hostile thing is nearest the middle of the view and in sight
  cam.getWorldDirection(_f); _o.copy(cam.position).divideScalar(U); let best = .26, lock = null, lp = null, ld = 0;
  const tryLock = (pt, ref) => { _d.copy(pt).sub(_o); const d = _d.length(); _d.divideScalar(d); const a = Math.acos(clamp(_d.dot(_f), -1, 1)); if (a < best && rayWorld(_o, _d, d) >= d - .01) { best = a; lock = ref; lp = pt; ld = d; } };
  for (const o of TITANS) if (o.team === "foe" && o.alive) tryLock(V3(o.pos.x, o.pos.y + o.h * .55, o.pos.z), o);
  for (const g of GRUNTS) if (g.s.dead < 0) { const q = g.s.root.position; tryLock(V3(q.x / U, q.y / U + 1, q.z / U), g); }
  const L = el["ck-lock"]; if (lock) { const v = toU(lp).project(cam), size = clamp((lock.s ? 2.2 : 7) / ld * innerHeight * .62, 26, innerHeight * .7); L.style.display = "block"; L.style.left = (v.x * .5 + .5) * innerWidth - size / 2 + "px"; L.style.top = (-v.y * .5 + .5) * innerHeight - size / 2 + "px"; L.style.width = L.style.height = size + "px"; L.className = best < .06 ? "hot" : "";
    el["ck-locklab"].textContent = (lock.s ? "INFANTRY" : "HOSTILE TITAN " + Math.round((lock.hull + lock.shield) / (lock.hullMax + 150) * 100) + "%") + "  " + Math.round(ld) + " M"; } else L.style.display = "none";
  ckCone(t, dt);
  el["ck-strip"].style.transform = `translateX(${-((((-P.yaw * 180 / Math.PI) % 360) + 360) % 360 + 360) * 4}px)`;
  hudT -= dt; if (hudT > 0) return; hudT = .08;
  aimRay(0); const rng = rayWorld(_o, _d, 300); el["ck-rng"].textContent = rng >= 300 ? "RNG ---" : "RNG " + Math.round(rng) + " M";
  el["ck-ammo"].textContent = t.reload > 0 ? "--" : t.ammo; el["ck-ammoarc"].setAttribute("stroke-dasharray", (t.reload > 0 ? (1 - t.reload / 2.2) : t.ammo / PRIM[loOf(t).prim].mag) * 88 + " 400"); el["ck-sharc"].setAttribute("stroke-dasharray", t.shield / BAR * 88 + " 400");
  const foe = TITANS.find((o) => o.team === "foe"), W = [];
  { let on = false; for (const rp of RPS.values()) if (rp.ok && rp.side !== "you" && Math.hypot(rp.pos.x - t.pos.x, rp.pos.z - t.pos.z) < 2.2 && rp.pos.y > t.pos.y + t.h - 2) on = true; t.rodT = on ? (t.rodT || 0) + dt : 0; if (t.rodT > (t.cls === "light" ? 0 : 1)) W.push(["red", "PILOT ON YOUR HULL: C SMOKE"]); }
  { const lk = TITANS.find((o) => o.alive && o.team !== "you" && o.locks > 0 && o.lockT > 0); if (lk && loOf(t).prim === "tracker") W.push([lk.locks >= 3 ? "amber" : "", "TRACKER LOCK " + lk.locks + " OF 3"]); } if (t.smartT > 0) W.push(["amber", "SMART CORE " + Math.ceil(t.smartT) + "s"]); if (t.tetherT > 0) W.push(["red", "SNARED"]);
  if (t.hitT < 1) W.push(["red", "INCOMING FIRE"]); if (t.hull < t.hullMax * .35 || t.doomed) W.push(["red", t.doomed ? "DOOMED: B TO GET OUT" : "HULL CRITICAL"]); if (t.core >= 1) W.push(["amber", "CORE READY: X"]); if (foe) W.push(["amber", "HOSTILE TITAN ON FIELD"]); if (DROPS.some((D) => D.team === "foe")) W.push(["amber", "TITANFALL DETECTED"]); if (t.reload > 0) W.push(["", "RELOADING"]);
  const key = W.map((w) => w[1]).join("|"); if (key !== warnKey) { warnKey = key; el["ck-warn"].innerHTML = W.map(([c, x]) => `<div class="${c}">${TRI}${x}</div>`).join(""); }
  putH(el["ck-sys"], `<u>${MECHS[t.mech].name.toUpperCase()} · ${CHASSIS[t.cls].short.toUpperCase()}</u>${CHASSIS[t.cls].traitName.toUpperCase()}${t.plate ? "<br>PLATE " + t.plate : ""}<br>KIT ${UKITS[loOf(t).kit].name.toUpperCase()}<br><br>SECTOR &nbsp;${Math.min(OP.sector + 1, SECN)} OF ${SECN}<br>TICKETS ${OP.tickets}<br>POINTS &nbsp;${POINTS.filter((p) => p.sector === OP.sector).map((p) => (p.owner === "you" ? p.name : p.owner === "foe" ? p.name.toLowerCase() : "·")).join(" ")}<br>CP &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;${Math.floor(B.supply.you)}<br><br>TAB &nbsp;&nbsp;&nbsp;COMMAND · B OUT`); abBar(t);
  putH(el["ck-wpn"], `<u>${PRIM[loOf(t).prim].name.toUpperCase()}${loOf(t).prim === "vulcan" ? " · " + (t.vmode === "long" ? "LONG" : "CLOSE") : ""}</u><em>${t.smartT > 0 ? "SMART" : t.reload > 0 ? "RELOAD" : t.ammo + " / " + PRIM[loOf(t).prim].mag}</em><span class="pips">${segs(t.reload > 0 ? 0 : Math.round(t.ammo / PRIM[loOf(t).prim].mag * 18), 18)}</span><small>LMB &nbsp;RMB</small>`);
  // radar: what is around, turned so that ahead is up
  const c = rctx, R = 78; c.clearRect(0, 0, 160, 160); c.strokeStyle = "rgba(143,224,240,.55)"; c.lineWidth = 1; for (const r of [R, R * .66, R * .33]) { c.beginPath(); c.arc(80, 80, r, 0, 6.3); c.stroke(); } c.beginPath(); c.moveTo(80, 2); c.lineTo(80, 158); c.moveTo(2, 80); c.lineTo(158, 80); c.stroke();
  const fxx = -Math.sin(P.yaw), fzz = -Math.cos(P.yaw), blip = (x, z, col, sz) => { const dx = x - t.pos.x, dz = z - t.pos.z, px = (dx * -fzz + dz * fxx) / 60 * R, py = (dx * fxx + dz * fzz) / 60 * R, l = Math.hypot(px, py), k = l > R ? R / l : 1; c.fillStyle = col; c.fillRect(80 + px * k - sz / 2, 80 - py * k - sz / 2, sz, sz); };
  for (const g of GRUNTS) if (g.s.dead < 0) blip(g.s.root.position.x / U, g.s.root.position.z / U, "#e05a3a", 4); if (foe) blip(foe.pos.x, foe.pos.z, "#ff3a3a", 9); c.fillStyle = "#8fe0f0"; c.beginPath(); c.moveTo(80, 73); c.lineTo(85, 86); c.lineTo(75, 86); c.fill();
}
const HX = Object.fromEntries(["hp", "hpbar", "mag", "pips", "ord", "kit", "w", "cp", "sup", "tm"].map((k) => [k, $("h-" + k)]));
function slot(e, name, cd, full) { const wait = cd > 0; e.classList.toggle("wait", wait); e.children[0].style.width = (wait ? clamp(1 - cd / full, 0, 1) * 100 : 0) + "%"; e.children[2].textContent = name; e.children[3].textContent = wait ? Math.ceil(cd) : ""; }
/* ---------- finding your way: point markers in the world, a compass, a small map, and the point you are standing on ----------
   The small map is the field drawn once from the plan (lanes and anything taller than a pilot) and turned each frame so
   that ahead is up. Your side is blue on it and theirs red; their troops show only inside 45 metres. The compass is a
   strip of 140 degrees with the points and the mechs set along it. Each point carries its letter above it in the world,
   in its owner's colour, with how far it has gone toward one side or the other. */
const NAV = { mini: $("mini"), ctx: $("mini").getContext("2d"), comp: $("compass"), marks: $("ptmarks"), cap: $("capbox"), base: null, pool: {}, v: new THREE.Vector3() };
function navBase() { const c = document.createElement("canvas"), k = 2, X = (x) => (x + 150) * k, Z = (z) => (z + 200) * k; c.width = 300 * k; c.height = 360 * k; const g = c.getContext("2d"); g.fillStyle = "#15181b"; g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = "#343a40"; g.lineWidth = 8 * k; g.lineCap = "round"; for (const r of PLAN.roads || []) { g.beginPath(); g.moveTo(X(r.ax), Z(r.az)); g.lineTo(X(r.bx), Z(r.bz)); g.stroke(); }
  for (const p of PLAN.prims || []) { if (p[0] === "s" && p[4] + (p[8] || 0) > 2.2 && !(p[7] && p[7].roof) && p[4] > 1) { g.fillStyle = p[4] + (p[8] || 0) > 6 ? "#9aa2a8" : "#6a7178"; g.fillRect(X(p[1] - p[3] / 2), Z(p[2] - p[5] / 2), p[3] * k, p[5] * k); } else if (p[0] === "ct") { g.fillStyle = "#9aa2a8"; g.beginPath(); g.arc(X(p[1]), Z(p[2]), p[3] * k, 0, 6.3); g.fill(); } }
  for (const q of PLAN.gens || []) if (q.kind === "b") { g.fillStyle = "#7d858b"; g.fillRect(X(q.x - q.hw), Z(q.z - q.hd), q.hw * 2 * k, q.hd * 2 * k); } NAV.base = c; }
const navEl = (key, host, cls) => { let e = NAV.pool[key]; if (!e) { e = NAV.pool[key] = document.createElement("div"); host.append(e); } e.className = cls; e._used = true; return e; };
const NAVC = { you: "#7fe3f5", foe: "#ff6a4a", none: "#d9d2c2" }, wrapA = (a) => { a %= Math.PI * 2; return a > Math.PI ? a - Math.PI * 2 : a < -Math.PI ? a + Math.PI * 2 : a; };
function nav() { const on = started && P.dead <= 0 && !MAP.on && !P.seq, ride = !!P.titan || CK.mode !== "off"; const nv = on && (!ride || (P.titan && CK.mode === "on")); NAV.mini.style.display = NAV.comp.style.display = nv ? "block" : "none"; NAV.mini.classList.toggle("ride", ride); NAV.comp.classList.toggle("ride", ride); NAV.marks.style.display = on ? "block" : "none"; if (!on) { NAV.cap.style.display = "none"; return; }
  for (const k in NAV.pool) NAV.pool[k]._used = false; const yaw = P.yaw, cs = Math.cos(yaw), sn = Math.sin(yaw), src = P.titan ? P.titan.pos : P.pos, px = src.x, pz = src.z, act = liveSector(), foes = TITANS.filter((t) => t.team !== "you" && t.alive);
  // the points, written in the world
  let here = null; for (const p of POINTS) { const d = Math.hypot(p.x - px, p.z - pz), live = p.sector === act; if (d < 9 && (!here || d < here.d)) here = { p, d };
    NAV.v.set(p.x * U, (groundH(p.x, p.z) + (d < 14 ? 4.2 : 9)) * U, p.z * U); const front = NAV.v.clone().applyMatrix4(cam.matrixWorldInverse).z < 0; NAV.v.project(cam); if (!front || Math.abs(NAV.v.x) > 1.05 || Math.abs(NAV.v.y) > 1.05) continue;
    const e = navEl("w" + p.name, NAV.marks, "wpt " + (p.owner || "none") + (live ? "" : " off") + (p.n && p.n.you && p.n.foe ? " con" : "")), pr = Math.round(Math.abs(p.prog) * 100), key = (p.owner || "") + pr + (p.prog > 0) + Math.round(d / 2); e.style.transform = `translate(${((NAV.v.x * .5 + .5) * innerWidth).toFixed(1)}px, ${((-NAV.v.y * .5 + .5) * innerHeight).toFixed(1)}px) translate(-50%, -100%) scale(${d > 90 ? .8 : 1})`;
    if (e._k !== key) { e._k = key; e.innerHTML = `<b>${p.name}</b><i><u style="width:${pr}%;background:${p.prog > 0 ? NAVC.you : NAVC.foe}"></u></i><em>${Math.round(d)} m</em>`; } }
  // the point under your feet
  if (here) { const p = here.p, live = p.sector === act && OP.phase === "fight", net = p.w ? p.w.you - p.w.foe : (p.n ? p.n.you - p.n.foe : 0), both = p.n && p.n.you > 0 && p.n.foe > 0, pr = Math.round(Math.abs(p.prog) * 100);
    const state = !live ? (p.sector < act ? "Already taken" : "Not in play yet") : both && Math.abs(net) < .05 ? "Contested" : net > 0 ? (p.owner === "you" && p.prog >= 1 ? "Held" : p.prog < 0 ? "Breaking their hold" : "Capturing") : net < 0 ? "Losing it" : p.owner === "you" ? "Held" : "Holding"; const key = p.name + state + pr + (p.prog > 0) + (p.n ? p.n.you + "," + p.n.foe : "") + (P.titan ? P.titan.cls : "");
    NAV.cap.style.display = "block"; if (NAV.cap._k !== key) { NAV.cap._k = key; NAV.cap.className = (p.owner || "none") + (both ? " con" : ""); NAV.cap.innerHTML = `<b>${p.name}</b><span><strong>${state}</strong><i><u style="width:${pr}%;background:${p.prog > 0 ? NAVC.you : NAVC.foe}"></u></i><em>${p.label} · your side ${p.n ? p.n.you : 0} · theirs ${p.n ? p.n.foe : 0}</em><em class="lay">${p.roof ? "Roofed: mechs count nothing here" : P.titan ? "Open ground: your " + CHASSIS[P.titan.cls].short + " counts " + CHASSIS[P.titan.cls].capW + " here" : "Open ground: a mech counts 1.5 to 2 here"}</em></span>`; } } else NAV.cap.style.display = "none";
  if (nv) { // the compass
    const W = 280, K = 228, put = (key, yawTo, cls, html) => { const x = -wrapA(yawTo - yaw) * K; if (Math.abs(x) > W - 8) return; const e = navEl(key, NAV.comp, cls); e.style.transform = `translateX(${(W + x).toFixed(1)}px) translateX(-50%)`; if (e._k !== html) { e._k = html; e.innerHTML = html; } }, to = (x, z) => Math.atan2(-(x - px), -(z - pz));
    ["N", "NE", "E", "SE", "S", "SW", "W", "NW"].forEach((n, i) => put("c" + n, -i * Math.PI / 4, "cc" + (i % 2 ? " minor" : ""), n)); for (let i = 0; i < 24; i++) if (i % 3) put("t" + i, -i * Math.PI / 12, "ct", "");
    for (const p of POINTS) if (p.sector === act || p.sector === act + 1) put("p" + p.name, to(p.x, p.z), "cp " + (p.owner || "none") + (p.sector === act ? "" : " off"), `<b>${p.name}</b><em>${Math.round(Math.hypot(p.x - px, p.z - pz))}</em>`);
    foes.forEach((t, i) => put("f" + i, to(t.pos.x, t.pos.z), "cti foe", `<b>&#9670;</b><em>${Math.round(Math.hypot(t.pos.x - px, t.pos.z - pz))}</em>`)); if (P.mine && P.mine.alive && !ride) put("mine", to(P.mine.pos.x, P.mine.pos.z), "cti you", `<b>&#9670;</b><em>${Math.round(Math.hypot(P.mine.pos.x - px, P.mine.pos.z - pz))}</em>`);
    // the small map
    if (!NAV.base) navBase(); const g = NAV.ctx, R = 100, k = R / (ride ? 95 : 62), see = ride ? 75 : 45; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, 200, 200); g.save(); g.beginPath(); g.arc(R, R, R - 1, 0, 6.3); g.clip(); g.translate(R, R); g.rotate(yaw); g.scale(k / 2, k / 2); g.globalAlpha = .9; g.drawImage(NAV.base, -(px + 150) * 2, -(pz + 200) * 2); if (OOB.lim) { const L = OOB.lim, z0 = (L.z - pz) * 2; g.globalAlpha = .6; g.fillStyle = "#050607"; g.fillRect(-(px + 200) * 2, L.out > 0 ? z0 : z0 - 800, 800, 800); g.globalAlpha = 1; g.fillStyle = "#ff5a3a"; g.fillRect(-(px + 200) * 2, z0 - 2, 800, 4); } g.restore(); g.save(); g.beginPath(); g.arc(R, R, R - 1, 0, 6.3); g.clip();
    const at = (x, z, edge) => { const dx = x - px, dz = z - pz; let rx = (dx * cs - dz * sn) * k, ry = (dx * sn + dz * cs) * k; const l = Math.hypot(rx, ry); if (l > R - 9) { if (!edge) return null; rx *= (R - 9) / l; ry *= (R - 9) / l; } return [R + rx, R + ry]; }, dot = (x, z, col, s, edge) => { const q = at(x, z, edge); if (q) { g.fillStyle = col; g.fillRect(q[0] - s / 2, q[1] - s / 2, s, s); } };
    for (const u of ALLIES) if (u.s.dead < 0) dot(u.s.root.position.x / U, u.s.root.position.z / U, TINT[tintOf(u.sq)] || NAVC.you, 4); for (const u of GRUNTS) if (u.s.dead < 0) { const x = u.s.root.position.x / U, z = u.s.root.position.z / U; if (u.mark) { const q = at(x, z, true); g.strokeStyle = "#ffd24a"; g.lineWidth = 2; g.strokeRect(q[0] - 5, q[1] - 5, 10, 10); dot(x, z, NAVC.foe, 4, true); } else if (Math.hypot(x - px, z - pz) < see) dot(x, z, NAVC.foe, 4); }
    if (B.mp) for (const rp of RPS.values()) if (rp.ok && rp.side === "you") { const q = at(rp.pos.x, rp.pos.z); if (q) { g.fillStyle = "#fff"; g.fillRect(q[0] - 4, q[1] - 4, 8, 8); g.fillStyle = TINT[mateTint(rp.slot)]; g.fillRect(q[0] - 3, q[1] - 3, 6, 6); } } /* a teammate pilot, in their own colour */
    for (const t of TITANS) if (t.alive && t !== P.titan) { const q = at(t.pos.x, t.pos.z, true); if (!q) continue; g.fillStyle = t.team === "you" ? NAVC.you : NAVC.foe; g.save(); g.translate(q[0], q[1]); g.rotate(Math.PI / 4); g.fillRect(-5, -5, 10, 10); g.restore(); }
    g.font = "bold 12px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; for (const p of POINTS) { if (p.sector !== act && p.sector !== act + 1) continue; const q = at(p.x, p.z, true); g.fillStyle = "#101214"; g.beginPath(); g.arc(q[0], q[1], 10, 0, 6.3); g.fill(); const pc = p.sector === act ? NAVC[p.owner || "none"] : "#6d6a64"; g.globalAlpha = p.sector === act ? 1 : .7; g.strokeStyle = pc; g.lineWidth = 2; g.beginPath(); g.arc(q[0], q[1], 9, -Math.PI / 2, -Math.PI / 2 + Math.max(.04, Math.abs(p.prog)) * Math.PI * 2); g.stroke(); g.fillStyle = pc; g.fillText(p.name, q[0], q[1] + .5); g.globalAlpha = 1; }
    g.restore(); g.fillStyle = "#fff"; g.beginPath(); g.moveTo(R, R - 8); g.lineTo(R + 5.5, R + 6); g.lineTo(R, R + 3); g.lineTo(R - 5.5, R + 6); g.fill(); g.strokeStyle = "rgba(255,255,255,.35)"; g.lineWidth = 2; g.beginPath(); g.arc(R, R, R - 1, 0, 6.3); g.stroke(); }
  for (const k in NAV.pool) if (!NAV.pool[k]._used) NAV.pool[k].className = "gone"; }
/* ---------- out of bounds ----------
   A red curtain stands on the line you may not cross, the ground past it is greyed on the battle map and the small map,
   and stepping over starts a count of ten. An attacker who is still out when it ends is shelled until they come back or
   die. A defender who is still in the attackers' ground when it ends is killed. */
const OOB = { t: -1, shell: 0, el: $("oob"), wall: new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: "#ff4a2a", transparent: true, opacity: .1, side: THREE.DoubleSide, depthWrite: false, fog: false })), line: new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: "#ff6a3a", fog: false })),
  grey: new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: "#07090b", transparent: true, opacity: .72, side: THREE.DoubleSide, depthWrite: false, fog: false })), lim: null };
OOB.wall.scale.set(320 * U, 12 * U, 1); OOB.line.scale.set(320 * U, .25 * U, .5 * U); OOB.grey.rotation.x = -Math.PI / 2; for (const m of [OOB.wall, OOB.line, OOB.grey]) { m.visible = false; m.renderOrder = 5; scene.add(m); }
function oob(dt) { const bd = started ? bounds() : null, atk = OP.atk === "you", lim = bd ? (atk ? bd.atk : bd.def) : null, out = bd && lim !== null ? (atk ? 1 : -1) * bd.dir : 0, retreat = !!(bd && bd.retreat); OOB.lim = lim === null ? null : { z: lim, out };   // out: the way along z that is forbidden
  // a sector changing hands is told to everybody
  if (started && B.over && OOB.over !== B.over) { OOB.over = B.over; const e = $("secban"), win = B.over === "you"; e.className = (win ? "won" : "lost") + " end"; e.innerHTML = win ? `<b>Victory</b><span>${OP.atk === "you" ? "Every sector is yours. The operation is won." : "They are spent and the line held. The operation is won."} Press T to fight it again${B.mp ? "" : ", or U to swap sides"}.</span>` : `<b>Defeat</b><span>${OP.atk === "you" ? "The attack is spent. The operation is lost." : "Every sector has fallen. The operation is lost."} Press T to fight it again${B.mp ? "" : ", or U to swap sides"}.</span>`; e.style.display = "block"; clearTimeout(OOB.ban); snd(win ? "ui_banner_good" : "ui_banner_bad");
    { const atk = OP.atk === "you", secs = Math.max(0, atk ? OP.sector + (win ? 1 : 0) : (win ? OP.sector + 1 : OP.sector)), wp = B.mp ? null : pendingWar(MAPKEY), r = matchEnd({ win, sectors: secs, stats: { ...MST }, ...(wp ? rewardBonus(wp.id) : {}) }); e.querySelector("span").insertAdjacentHTML("beforeend", `<em class="scrapline">+${r.total} Scrap · +${r.xp} Warbond XP${r.boosted ? " (boosted)" : ""}${r.done.length ? " · Order done: " + r.done.map(esc).join(", ") : ""}</em>`); armBadge();
      if (wp) { const w = warResult({ win }), fs = FACS[WS.s.enlist.fac].short; if (w) e.querySelector("span").insertAdjacentHTML("beforeend", `<em class="warline">${win ? `War: ${esc(w.name)} +${w.swing}% for the ${fs}${w.mult < 1 ? " (0.25x after two AI matches today)" : ""}${w.capped ? " (AI wins stop at " + (SYSTEMS[w.id].capital ? RULES.aiCapCapital : RULES.aiCap) + "%; players close it)" : ""}${w.closed ? ". The front is decided" : ` · now ${w.share.toFixed(1)}%${w.swing > 0 ? ` · top ${w.top}% today` : ""}`}` : `War: ${esc(w.name)} didn't move. Only wins push the bar`}. Go back to Play to deploy again.</em>`); } } } if (!B.over && OOB.over) { OOB.over = null; $("secban").style.display = "none"; }
  if (started && OP.phase !== OOB.phase) { if (OP.phase === "retreat") { const n = OP.sector + 1, e = $("secban"); e.className = atk ? "won" : "lost"; e.innerHTML = atk ? `<b>Sector secured</b><span>Sector ${n} is yours. Run them down, then push on to sector ${n + 1}.</span>` : `<b>Sector lost</b><span>Fall back to sector ${n + 1}. In 8 seconds their guns range on anyone left behind.</span>`; e.style.display = "block"; clearTimeout(OOB.ban); OOB.ban = setTimeout(() => { e.style.display = "none"; }, 6000); snd(atk ? "ui_banner_good" : "ui_banner_bad"); } OOB.phase = OP.phase; }
  const show = lim !== null; OOB.wall.visible = show && !MAP.on; OOB.line.visible = show; OOB.grey.visible = show && MAP.on; if (show) { OOB.wall.position.set(0, 6 * U, lim * U); OOB.line.position.set(0, (MAP.on ? 13.3 : .3) * U, lim * U); OOB.line.scale.set(320 * U, .25 * U, (MAP.on ? 1.6 : .5) * U); OOB.grey.scale.set(320 * U, 400 * U, 1); OOB.grey.position.set(0, 13 * U, (lim + out * 200) * U); }
  const isOut = show && P.dead <= 0 && !P.seq && (P.pos.z - lim) * out > 0, falling = retreat && !atk; if (!isOut) { OOB.on = false; OOB.el.style.display = "none"; return; }
  if (OOB.mode !== falling) { OOB.mode = falling; OOB.on = false; } if (!OOB.on) { OOB.on = true; OOB.t = falling ? 0 : 10; OOB.shell = 0; if (!falling) snd("ui_oob"); } if (falling) OOB.t = bd.grace; else OOB.t -= dt; const left = Math.ceil(OOB.t); OOB.el.style.display = "block";
  const html = `<b>${falling ? "Fall back" : "Out of bounds"}</b><span>${falling ? (left > 0 ? "This sector is lost. Get past the line before their guns range on you." : "Their guns have you marked. Get past the line.") : atk ? (left > 0 ? "That ground is not in play yet. Turn back before the guns open up." : "The guns are on you. Get back to the fight.") : "This is their staging ground. Turn back or you will not leave it."}</span><em>${left > 0 ? left : "!"}</em>`; if (OOB.el._k !== html) { OOB.el._k = html; OOB.el.innerHTML = html; }
  if (OOB.t > 0) return; if (!atk && !falling) { if (P.titan) hurtTitan(P.titan, 1e6, true); else { P.phaseT = 0; hurtPilot(9999); } return; }
  OOB.shell -= dt; if (OOB.shell <= 0) { OOB.shell = .7; const at = V3(P.pos.x + (rnd() - .5) * 7, groundH(P.pos.x, P.pos.z), P.pos.z + (rnd() - .5) * 7); blast(at, 5); if (P.titan) hurtTitan(P.titan, 700, true); else hurtPilot(50); } }
/* A rifle with a scope is looked through, not at: past four fifths of the way up, the rifle drops out of the picture and
   the scope's own view takes the screen, with the reticle, the dark ring round the glass and a little sway. */
const SCOPED = { longrifle: "mk", sniper: "hv" }, SCOPE = $("scope");
function scope(dt) { const k = !P.titan && P.dead <= 0 && !MAP.on && started && SCOPED[gunKind()], a = k ? clamp((P.ads - .62) / .26, 0, 1) : 0; SCOPE.style.display = a > 0 ? "block" : "none"; el.cross.style.visibility = a > .2 || (P.ads > .7 && !P.titan) ? "hidden" : "visible"; if (!a) return;
  SCOPE.style.opacity = a; SCOPE.className = SCOPED[gunKind()]; const t = performance.now() / 1000, s = (P.grounded ? 1 : 2.4) * (Math.hypot(P.vel.x, P.vel.z) > 1 ? 2 : 1); SCOPE.style.transform = `translate(${(Math.sin(t * 1.3) * 3 + Math.sin(t * 2.9) * 1.2) * s}px, ${(Math.cos(t * 1.1) * 2.4 + Math.sin(t * 3.3) * 1) * s}px) scale(${1.15 - .15 * a})`; }
/* the four ticks sit on the edge of the cone a shot can go in, so the crosshair opens as the gun blooms and closes as it settles */
function crossGap() { if (P.titan || P.weapon === 1) { el.cross.style.setProperty("--g", "6px"); return; } const c = cone(pw()), px = Math.tan(c) / Math.tan(cam.fov * Math.PI / 360) * innerHeight / 2; el.cross.style.setProperty("--g", clamp(px, 3, 140).toFixed(1) + "px"); }
/* ---------- Titan health, the Titanfall way ----------
   Solid bars: shield on top, hull underneath split into its bars of 2,500. What a hit takes off shows as a pale chunk that
   holds for a moment and then drains away, so you can see a duel going your way. Your own mech's bars sit low in the middle
   of the cockpit; every other mech you can see carries its own bars over its head. */
const TB = { box: $("tbars"), me: $("mybar"), pool: new Map(), v: new THREE.Vector3(), n: 0 };
const tbInner = `<b></b><div class="tb-sh"><i class="lag"></i><i class="fill"></i></div><div class="tb-hu"><i class="lag"></i><i class="fill"></i><s></s></div><em></em>`;
function tbRefs(e) { if (!e._r) { e.innerHTML = tbInner; const q = (s) => e.querySelector(s); e._r = { name: q("b"), sh: q(".tb-sh"), shf: q(".tb-sh .fill"), shl: q(".tb-sh .lag"), huf: q(".tb-hu .fill"), hul: q(".tb-hu .lag"), seg: q(".tb-hu s"), em: q("em") }; } return e._r; }
function tbLag(t, dt) { const hm = t.doomed ? BAR : t.hullMax, h = clamp(t.hull / hm, 0, 1), s = clamp((t.shield || 0) / BAR, 0, 1); if (t._dm !== !!t.doomed) { t._dm = !!t.doomed; t._lh = h; }
  for (const [k, v] of [["_lh", h], ["_ls", s]]) { if (t[k] == null || v >= t[k]) { t[k] = v; t[k + "t"] = .5; } else { t[k + "t"] -= dt; if (t[k + "t"] <= 0) t[k] = Math.max(v, t[k] - dt * .5); } }
  return [h, s, hm]; }
function tbFill(e, t, h, s, hm, label) { const r = tbRefs(e), pc = (x) => (x * 100).toFixed(1) + "%", n = Math.max(1, Math.round(hm / BAR)), key = [label, pc(h), pc(t._lh), pc(s), pc(t._ls), n, t.doomed].join();
  if (e._k === key) return; e._k = key; r.name.textContent = label; r.huf.style.width = pc(h); r.hul.style.width = pc(t._lh); r.shf.style.width = pc(s); r.shl.style.width = pc(t._ls); r.sh.classList.toggle("empty", s <= 0 && t._ls <= 0);
  r.seg.style.backgroundSize = (100 / n) + "% 100%"; r.em.textContent = t.doomed ? "DOOMED · " + Math.ceil(t.hull) : Math.ceil(t.hull / BAR) + " OF " + n + " BARS" + (s > 0 ? " · SHIELD " + Math.ceil(t.shield) : ""); e.classList.toggle("doom", !!t.doomed); }
function tbars(dt) { const on = started && !MAP.on && !P.seq; for (const e of TB.pool.values()) e._used = false;
  // your own mech
  const mt = on && P.titan; TB.me.style.display = mt ? "block" : "none"; if (mt) { const [h, s, hm] = tbLag(P.titan, dt); tbFill(TB.me, P.titan, h, s, hm, MECHS[P.titan.mech].name.toUpperCase() + " · " + CHASSIS[P.titan.cls].short.toUpperCase()); }
  // every other mech in sight
  if (on && P.dead <= 0) { const cx = cam.position.x / U, cz = cam.position.z / U; cam.updateMatrixWorld();
    TITANS.forEach((t, i) => { if (!t.alive || t === P.titan) return; const d = Math.hypot(t.pos.x - cx, t.pos.z - cz); if (d > (P.titan ? 260 : 180)) return; const [h, s, hm] = tbLag(t, dt);
      TB.v.set(t.pos.x * U, (t.pos.y + t.h + 1.3) * U, t.pos.z * U); if (TB.v.clone().applyMatrix4(cam.matrixWorldInverse).z >= 0) return; TB.v.project(cam); if (Math.abs(TB.v.x) > 1.1 || Math.abs(TB.v.y) > 1.1) return;
      const key = t._tb || (t._tb = ++TB.n); let e = TB.pool.get(key); if (!e) { e = document.createElement("div"); TB.box.append(e); TB.pool.set(key, e); } e._used = true;
      e.className = "tbf " + (t.team === "you" ? "you" : "foe") + (t.doomed ? " doom" : ""); e.style.display = "";
      const sc = clamp(1.2 - d / 220, .62, 1.12); e.style.transform = `translate(${((TB.v.x * .5 + .5) * innerWidth).toFixed(1)}px, ${((-TB.v.y * .5 + .5) * innerHeight).toFixed(1)}px) translate(-50%, -100%) scale(${sc.toFixed(3)})`;
      tbFill(e, t, h, s, hm, (t.team === "you" ? "" : "ENEMY ") + MECHS[t.mech].name.toUpperCase() + " · " + Math.round(d) + " M"); }); }
  for (const e of TB.pool.values()) if (!e._used) e.style.display = "none"; }
/* aiming down the sights with an anti-Titan weapon marks each enemy mech's weak points in amber: the head, and the battery housing when you can see its back */
DMN.box = $("dmgn"); DMN.hm = $("hm");
const WK = { box: $("wk"), pool: [], lock: $("lockw"), blind: $("blind") };
function weakMarks() { let n = 0; const put = (x, y, z) => { const v = V3(x * U, y * U, z * U); if (v.clone().applyMatrix4(cam.matrixWorldInverse).z >= 0) return; v.project(cam); if (Math.abs(v.x) > 1 || Math.abs(v.y) > 1) return; let e = WK.pool[n]; if (!e) { e = document.createElement("i"); WK.box.append(e); WK.pool.push(e); } n++; e.style.display = ""; e.style.transform = `translate(${((v.x * .5 + .5) * innerWidth).toFixed(1)}px, ${((-v.y * .5 + .5) * innerHeight).toFixed(1)}px) rotate(45deg)`; };
  if (started && !MAP.on && !P.titan && P.dead <= 0 && !P.seq && P.weapon === 1 && P.ads > .5) { cam.updateMatrixWorld(); for (const t of TITANS) { if (!t.alive || t.team === "you") continue; const d = Math.hypot(t.pos.x - P.pos.x, t.pos.z - P.pos.z); if (d > 150) continue;
      put(t.pos.x, t.pos.y + t.h * .9, t.pos.z); const fx = -Math.sin(t.yaw), fz = -Math.cos(t.yaw); if (((P.pos.x - t.pos.x) * fx + (P.pos.z - t.pos.z) * fz) / (d || 1) < .2) put(t.pos.x - fx * t.r * .9, t.pos.y + t.h * .6, t.pos.z - fz * t.r * .9); } }
  for (let i = n; i < WK.pool.length; i++) WK.pool[i].style.display = "none"; }
/* the helmet display: on when you are on foot in the fight. It lags a touch behind your head as you turn and land, and boots up when you drop in. */
const HELM = { on: false, yaw: 0, pitch: 0, x: 0, y: 0, el: $("hud") };
function helm(dt) { const on = started && !MAP.on && !P.titan && !P.seq && P.dead <= 0 && CK.mode === "off" && !(SCOPED[gunKind()] && P.ads > .82);
  if (on !== HELM.on) { HELM.on = on; HELM.el.classList.toggle("helm", on); if (on) { HELM.el.classList.add("boot"); later(.75, () => HELM.el.classList.remove("boot")); HELM.yaw = P.yaw; HELM.pitch = P.pitch; } }
  if (!on || dt <= 0) return; const dy = angD(HELM.yaw, P.yaw) / dt, dp = (P.pitch - HELM.pitch) / dt; HELM.yaw = P.yaw; HELM.pitch = P.pitch; const k = 1 - Math.exp(-dt * 7);
  HELM.x = lerp(HELM.x, clamp(dy * 5, -16, 16), k); HELM.y = lerp(HELM.y, clamp(dp * 4 + P.vel.y * .5 + P.dip * 30, -14, 14), k); HELM.el.style.setProperty("--sx", HELM.x.toFixed(1) + "px"); HELM.el.style.setProperty("--sy", HELM.y.toFixed(1) + "px"); }
/* only touch the page when the text has really changed: rewriting it every frame made the browser lay the HUD out again 60 times a second */
const putT = (e, v) => { v = String(v); if (e._t !== v) { e._t = v; e.textContent = v; } }, putH = (e, v) => { if (e._h !== v) { e._h = v; e.innerHTML = v; } };
// a planet's lava burns whoever stands in it, pilot or Titan (the planets are in mf/mapgen.js)
let lavaT = 0; function lavaBurn(dt) { if ((lavaT -= dt) > 0 || P.dead > 0) return; lavaT = .3; const T0 = P.titan, at = T0 ? T0.pos : P.pos; if (!lavaAt(at.x, at.z) || at.y - groundH(at.x, at.z) > 1.2) return; if (T0) hurtTitan(T0, 120, true); else hurtPilot(25); say("Lava. Get out of it.", 1); }
function hud(dt) { lookDbg(); stepDmg(dt); helm(dt); tbars(dt); weakMarks(); campWatch(); oob(dt); lavaBurn(dt); nav(); scope(dt); crossGap(); el.cross.className = hitT > 0 ? (critT > 0 ? "hit crit" : "hit") : ""; WK.lock.style.display = P.titan && lockWarn > 0 ? "block" : "none"; WK.blind.style.opacity = P.titan && myBlind > 0 ? Math.min(1, myBlind / 1.2) : 0; if (sayT > 0) { sayT -= dt; if (sayT <= 0) say(""); } cockpit(dt); if (P.titan || CK.mode !== "off") { putT(el.state, ""); el.foe.style.display = "none"; return; }
  hudT -= dt; if (hudT > 0) return; hudT = .08; const m = P.mine;
  const W = pw(), anti = P.weapon === 1, word = anti ? (P.atRl > 0 ? "reloading" : P.charge > 0 ? (LOAD.anti === "seeker" ? "locking " + Math.round(P.charge * 100) + "%" : "charging") : P.atMag <= 0 && P.atRes <= 0 ? "empty" : "") : P.reload > 0 ? "reloading" : "";
  putT(el.lab1, "Pilot"); el.hpfill.style.width = P.hp / HP * 100 + "%"; putT(HX.hp, Math.max(0, Math.ceil(P.hp))); HX.hpbar.classList.toggle("low", P.hp < HP * .35); putT(el.speed, hs().toFixed(1) + " m/s");
  putT(el.wname, anti ? ANTI[LOAD.anti][0] : W.name); putT(el.ammo, word || (anti ? P.atMag : P.ammo)); el.ammo.className = word ? "word" : (anti ? P.atMag <= 1 : P.ammo <= W.mag * .25) ? "low" : ""; putT(HX.mag, word ? "" : "/ " + (anti ? P.atRes : W.mag));
  HX.pips.style.display = anti ? "none" : "block"; HX.pips.style.width = Math.min(240, W.mag * 6) + "px"; HX.pips.firstChild.style.width = (word ? 0 : P.ammo / W.mag * 100) + "%";
  slot(HX.ord, ORD[LOAD.ord][0], P.ordCd, 20); slot(HX.kit, KITS[LOAD.kit][0], P.kitCd, 20); { const ks = HX.w.children; for (let i = 0; i < 3; i++) ks[i].className = (P.weapon === 0 ? 0 : P.weapon === 1 ? 1 : 2) === i ? "on" : ""; }
  putH(el.kills, opLine()); putT(HX.cp, Math.floor(B.supply.you)); putT(HX.sup, squadsOut("you")); putT(el.timer, "Hold middle mouse: orders · Tab command");
  el.meterfill.style.width = (m ? 100 : P.meter) + "%"; HX.tm.classList.toggle("full", !m && P.meter >= 100); putT(el.meterlab, m ? "Titan: standing by" : DROPS.some((D) => D.team === "you") ? "Titan: on its way" : P.meter >= 100 ? "Titan ready: press V" : "Titan " + Math.floor(P.meter) + "%");
  const foe = TITANS.find((o) => o.team === "foe"); el.foe.style.display = "none"; 
  const near = !P.seq && m && m.alive && m.doom <= 0 && Math.hypot(m.pos.x - P.pos.x, m.pos.z - P.pos.z) < 7, nearFoe = !near && !P.rodeo && TITANS.some((t) => t.team !== "you" && t.alive && t.doom <= 0 && Math.hypot(t.pos.x - P.pos.x, t.pos.z - P.pos.z) < 5.5 && Math.abs(t.pos.y - P.pos.y) < 9);
  putT(el.state, !locked && !noLock && !panelOpen ? "CLICK TO TAKE THE MOUSE BACK" : !locked && noLock && !panelOpen && !window.__hold ? "MOUSE NOT LOCKED · THE VIEW STOPS AT THE SCREEN EDGE · CLICK TO LOCK" : P.rodeo ? "RIDING. SPACE LETS GO" : near ? (P.battery ? "PRESS E TO FIT THE BATTERY" : "PRESS E TO CLIMB IN") : nearFoe ? "PRESS E TO CLIMB ON" : P.battery ? "CARRYING A BATTERY" : P.wall ? "WALL RUN" : P.mantle ? "CLIMB" : P.sliding ? "SLIDE" : pilotLift() >= 5 && TITANS.some((t) => t.team !== "you" && t.alive && aboveSight(t, P.pos.x, P.pos.y + 1, P.pos.z) && Math.hypot(t.pos.x - P.pos.x, t.pos.z - P.pos.z) < 60) ? "HIGH GROUND · ABOVE THE MECH'S SIGHTLINE" : ""); }

/* ---------- frame ---------- */
const H = 1 / 120; let acc = 0, last = performance.now(), menuSpin = 0;
function advance(dt) { if (started && B.mp !== "spectate") try { standStep(dt); } catch (e) {}
  if (active() || (B.mp && started)) { acc += dt; while (acc >= H) { stepPilot(H); acc -= H; } stepGun(dt); stepBattle(dt); stepTitans(dt); if (!B.mp && !foeCalled && B.time > 100 && !B.over) callFoe(); if (!P.mine && !B.over) P.meter = Math.min(100, P.meter + .8 * dt * (fewerTitans() ? V4.pacing.underdogMeter : 1)); if (B.mp) netTick(dt); }
  try { SOL.update(dt); } catch (e) { if (!advance.w1) { advance.w1 = 1; console.error("[soldiers]", e); } }
}
/* Building a Titan is slow the first time each kind is made, so the kinds this match can call in are built once ahead of
   time, one every few frames on the menu and one every second and a half in the match, and their shaders compiled. When a
   Titan really falls it takes those finished shapes and lands without a hitch. */
const WARM = new Set(); let warmT = 0;
function warmTitans(dt) { if (PLAN && PLAN.indoor) return; warmT -= dt; if (warmT > 0) return; warmT = started ? 1.5 : .25;
  const myF = (B.fac && B.fac.you) || LOAD.side, foeF = myF === "militia" ? "machine" : "militia", want = [["you", myF, LOAD.chassis, LOAD.tlo[LOAD.chassis], LOAD.paint]];
  for (const cls of ["medium", "heavy", "light"]) for (const b of BUILDS[cls]) want.push(["foe", foeF, cls, fixLoadout(cls, b), null]);
  for (const [team, fac, cls, lo, accent] of want) { const mech = BYF[fac] && BYF[fac][cls]; if (!mech || !lo) continue; const k = [team, mech, cls, JSON.stringify(lo), accent].join("|"); if (WARM.has(k)) continue; WARM.add(k);
    const r = makeRig(team, { cls, mech, lo, ...(accent ? { accent } : {}) }); r.root.position.set(0, -400 * U, 0); scene.add(r.root);
    if (!WARM.done) { WARM.done = true; const a = dropMark("you", 0, 0), b = dropMark("foe", 0, 0); a.g.position.y = b.g.position.y = -400 * U; compileFor(scene); r.wreck(); compileFor(scene); scene.remove(a.g, b.g); }
    scene.remove(r.root); return; } }
/* H: your own pilot seen from behind (the studio's pilot export when one is loaded, see mf/ember.js), posed from the same state other players see */
let selfFig = null, selfV = -1, myDj = 9, myDbl = true;
function stepSelf(dt) { const on = EMBER.tpv && started && !MAP.on && !P.titan && !P.seq;
  if (selfFig && (!on || selfV !== EMBER.pilotV)) { selfFig.dispose(); selfFig = null; } if (!on) return;
  if (!selfFig) { selfFig = makeFigure(LOAD.side, false, LOAD.paint); selfV = EMBER.pilotV; }
  if (myDbl && !P.canDouble && !P.grounded) myDj = 0; myDbl = P.canDouble; myDj += dt;
  const w = P.wall ? Math.sign(-(P.wall.ax === 0 ? P.wall.n * Math.cos(P.yaw) : -P.wall.n * Math.sin(P.yaw))) : 0;
  selfFig.pose(dt, { x: P.pos.x, y: P.pos.y, z: P.pos.z, yaw: P.yaw, pitch: P.pitch, speed: hs(), grounded: P.grounded, sliding: P.sliding, crouch: P.h < 1.5 && !P.sliding, wall: w, dj: myDj, vy: P.vel.y, dead: P.dead > 0, hidden: false }); }
function frame(now) {
  requestAnimationFrame(frame);
  try { warmTitans(Math.min(.05, Math.max(0, (now - last) / 1000))); } catch (e) {}
  const dt = clamp((now - last) / 1000, 0, .05); last = now; clock += dt;   // never negative: a frame stamped earlier than the last one used to wind the hurt and chill tints up instead of down, and they stayed on the edges of the view
  tickDestruction(dt);
  if (!window.__hold) advance(dt);
  hurtFx = Math.max(0, hurtFx - dt * 1.6); { const sc = $("speedcue"), on = started && !MAP.on && !P.titan && P.dead <= 0 ? clamp((Math.hypot(P.vel.x, P.vel.y * .5, P.vel.z) - V4.move.cueSpeed + .6) / 3, 0, 1) : 0; if (sc) sc.style.opacity = (on * .55).toFixed(2); const ed = $("mapedge"); if (ed) ed.style.display = ((MAP.on && !MAP.auto) || (ed._hitT || 0) > performance.now()) ? "block" : "none"; } coolFx = Math.max(0, coolFx - dt * 2.5); P.shake = Math.max(0, P.shake - dt * 1.5);
  if (!started) { menuSpin += dt * .06; if (!GARAGE.step(dt)) { cam.position.set(Math.sin(menuSpin) * 30 * U, 12 * U, (Math.cos(menuSpin) * 30 + 4) * U); cam.rotation.set(-.28, menuSpin, 0); } gun.visible = cannon.visible = false; VS.visible = false; EMBER.step(dt, VS, P); VM.step(dt, VS); }
  else if (MAP.on) { mapCamera(dt); mapFrame(dt); gun.visible = cannon.visible = fist.visible = flashM.visible = false; VS.visible = false; EMBER.step(dt, VS, P); VM.step(dt, VS); }
  else if (seqCam()) { const [p, yaw, pitch] = seqCam(); cam.position.set(p.x * U, p.y * U, p.z * U); cam.rotation.set(pitch, yaw, 0); if (Math.abs(cam.fov - 84) > .05) { cam.fov = lerp(cam.fov, 84, 1 - Math.exp(-dt * 6)); cam.updateProjectionMatrix(); } }
  else { const t = P.titan, sh = P.shake * .06;
    const wallRoll = P.wall ? -(P.wall.ax === 0 ? P.wall.n * Math.cos(P.yaw) : -P.wall.n * Math.sin(P.yaw)) * .2 : 0;
    P.roll = lerp(P.roll, wallRoll + (P.sliding ? .04 : 0), 1 - Math.exp(-dt * 10)); P.dip = Math.max(0, P.dip - dt * .9); P.lagY = Math.max(0, (P.lagY || 0) - dt * (1.5 + (P.lagY || 0) * 10));
    P.eye = t ? t.eye - TITAN.KNEEL * Math.max(t.kneel, ease(t.land) * .7) : lerp(Math.min(P.eye, 1.8), P.h - .12 - (P.dead > 0 ? .9 : 0), 1 - Math.exp(-dt * 14));
    const moving = P.grounded && !P.sliding && !t ? Math.min(1, hs() / 9) : 0, bob = t ? Math.abs(Math.sin(t.walk * 1.1)) * .09 : Math.abs(Math.sin(P.bob)) * .035 * moving;
    cam.position.set(P.pos.x * U, (P.pos.y + P.eye - P.dip - (P.titan ? 0 : P.lagY || 0) + bob) * U, P.pos.z * U); cam.rotation.set(P.pitch + VM.cam.pitch + EMBER.cam.p + (rnd() - .5) * sh, P.yaw + EMBER.cam.y + (rnd() - .5) * sh, P.roll + VM.cam.roll + EMBER.cam.r + (P.dead > 0 ? .5 : 0) + (rnd() - .5) * sh);
    if (EMBER.tpv && !t) { cam.translateZ(2.4 * U); cam.translateX(.5 * U); cam.translateY(.2 * U); }   // H: over the shoulder, to watch your own pilot move
    const fov = !started && GARAGE.on ? GARAGE_FOV : (t ? 88 : CFG.fov * (1 - (P.ads || 0) * (P.weapon === 1 ? .3 : pw().zoom))) + clamp((hs() - 9) / 8, 0, 1) * 9 * (1 - (P.ads || 0)) + (P.stimT > 0 ? 6 : 0); if (Math.abs(cam.fov - fov) > .05) { cam.fov = lerp(cam.fov, fov, 1 - Math.exp(-dt * 6)); cam.updateProjectionMatrix(); } }
  stepSelf(dt);
  const t = P.titan;
  render(clock, dt, Math.max(MAP.on ? 0 : hurtFx, P.dead > 0 && !MAP.on ? .8 : 0, t ? (1 - t.hull / t.hullMax) * .4 : (1 - P.hp / HP) * .5), Math.max(coolFx, P.charge * .6), MAP.on);
  if (SND) { cam.getWorldDirection(_f); SND.listener(cam.position.x / U, cam.position.y / U, cam.position.z / U, _f.x, _f.y, _f.z); }
  if (started) { hud(dt); lastStep(dt); }
}
buildPass(); setHomes(); respawn();
{ const bad = fieldTest(); if (bad.length) { console.warn("[field] " + MAPKEY + " salt " + SALT + ": " + bad.join("; ")); if (MAPKEY.startsWith("custom-") || !retryField()) window.__fieldBad = bad; } else console.log("[field] " + MAPKEY + " salt " + SALT + ": every point can be reached"); }

/* ---------- more than one player ----------
   Up to four: two sides of one or two. Each player's own pilot and Titan run on their own machine and are sent to the
   others about twenty times a second, by way of the host. A hit is decided on the screen of the one who fired. The
   battle itself runs on the host (see mf/battle.js). A player whose link drops keeps their place, their troops stay on
   the field, and they are let back in when their browser finds the host again. */
const MY = { slot: 0, team: 0, south: true, name: "", token: (() => { try { if (/[?&]local/.test(location.search)) throw 0; let t = localStorage.getItem("afterburn-token"); if (!t) { t = Math.random().toString(36).slice(2, 12); localStorage.setItem("afterburn-token", t); } return t; } catch (e) { return Math.random().toString(36).slice(2, 12); } })() };
let ROSTER = [], mpOn = false;   // everyone in the match: { slot, name, team, kit, here } and, on the host, { id, token }
const RPS = new Map(), keyOf = (slot) => (slot === 0 ? "you" : "p" + slot), slotOf = (id) => { const r = ROSTER.find((q) => q.id === id); return r ? r.slot : -1; };
const myKit = () => ({ fac: LOAD.side, tech: wornTech(), lists: LOAD.list, list: LOAD.list[LOAD.side].slice(), doctrine: LOAD.doctrine, passive: pasOf(LOAD.side) || null, chassis: LOAD.chassis, tlo: LOAD.tlo[LOAD.chassis], paint: LOAD.paint });
const relSide = (hostSide) => ((hostSide === "you") === MY.south ? "you" : "foe");   // the host's side names, as this screen sees them
const ONE = { phit: 1, thit: 1, tbat: 1, lockw: 1 };   // messages meant for one player; the rest are for everybody
// send something to the player it is for, or to everyone, whichever this player is
function relay(k, d, sure = true) { if (!B.mp) return; if (k === "phit") { P.lastPhit = { slot: d[0], t: performance.now() }; for (const rp of RPS.values()) if (rp.slot === d[0] && rp.pos) pendHit(rp.pos.x, rp.pos.y + 1.7, rp.pos.z, d[1], rp, d[2] ? "crit" : "hull"); } if (B.mp === "guest") return send(k, d, sure); if (ONE[k]) { const r = ROSTER.find((q) => q.slot === d[0]); if (r && r.id) send(k, d, sure, r.id); } else send(k, [0, d], sure); }
function mkRP(r) { const rp = { slot: r.slot, name: r.name, kit: r.kit || {}, side: r.team === MY.team ? "you" : "foe", on: false, seen: 0, pos: V3(), net: V3(), chest: V3(), yaw: 0, pitch: 0, h: 1.8, dead: false, grounded: true, sliding: false, wall: 0, speed: 0, vy: 0, djN: 0, djT: 9, inTitan: false, fig: null, titan: null, pk: null,
    get ok() { return this.on && !this.dead && !this.inTitan; } }; RPS.set(r.slot, rp); return rp; }
function dropRP(rp) { if (rp.fig) { rp.fig.dispose(); rp.fig = null; } if (rp.titan) { scene.remove(rp.titan.rig.root); const i = TITANS.indexOf(rp.titan); if (i >= 0) TITANS.splice(i, 1); rp.titan = null; } }
function setRoster(list) { for (const rp of RPS.values()) dropRP(rp); RPS.clear(); ROSTER = list; const me = ROSTER.find((r) => r.slot === MY.slot); if (me) MY.team = me.team; B.mates = ROSTER.filter((r) => r.team === MY.team && r.slot !== MY.slot).map((r) => r.slot).sort((a, b) => a - b); /* each teammate gets their own colour on the maps */ for (const r of ROSTER) if (r.slot !== MY.slot) mkRP(r); }
function rpHit(o, d, best) { let rp = null; if (B.mp) for (const q of RPS.values()) { if (!q.ok || q.side === "you") continue; const p = q.pos, t = rayBox(o, d, [p.x - .42, p.y, p.z - .42], [p.x + .42, p.y + q.h, p.z + .42], best); if (t < best) { best = t; rp = q; } } return { best, hit: !!rp, rp }; }
function netShot(end, kind) { if (B.mp) relay("sh", [+P.pos.x.toFixed(1), +(P.pos.y + P.h * .8).toFixed(1), +P.pos.z.toFixed(1), +end.x.toFixed(1), +end.y.toFixed(1), +end.z.toFixed(1), kind], false); }
const r2 = (v) => +v.toFixed(2);
let djN = 0, wasDouble = true;
function myPacket() { if (wasDouble && !P.canDouble && !P.grounded) djN++; wasDouble = P.canDouble; const t = P.mine && P.mine.alive ? P.mine : null, w = P.wall ? Math.sign(-(P.wall.ax === 0 ? P.wall.n * Math.cos(P.yaw) : -P.wall.n * Math.sin(P.yaw))) : 0;
  return [r2(P.pos.x), r2(P.pos.y), r2(P.pos.z), r2(P.yaw), r2(P.pitch), r2(P.h), (P.dead > 0 ? 1 : 0) | (P.grounded ? 2 : 0) | (P.sliding ? 4 : 0) | (P.titan || P.seq ? 8 : 0), +hs().toFixed(1), w, djN, +P.vel.y.toFixed(1),
    t ? [r2(t.pos.x), r2(t.pos.y), r2(t.pos.z), r2(t.yaw), +t.vel.x.toFixed(1), +t.vel.z.toFixed(1), r2(t.kneel), r2(t.hatch), r2(t.aimYaw), r2(t.aimPitch), Math.round(t.shield), Math.round(t.hull), t.hullMax, (t.doom > 0 ? 1 : 0) | (t === P.titan ? 2 : 0)] : 0]; }
function applyPk(rp, a) { rp.pk = a; rp.net.set(a[0], a[1], a[2]); if (!rp.on) rp.pos.copy(rp.net); rp.on = true; rp.seen = performance.now(); rp.yaw = a[3]; rp.pitch = a[4]; rp.h = a[5]; rp.dead = !!(a[6] & 1); rp.grounded = !!(a[6] & 2); rp.sliding = !!(a[6] & 4); rp.inTitan = !!(a[6] & 8); rp.speed = a[7]; rp.wall = a[8]; if (a[9] !== rp.djN) { rp.djN = a[9]; rp.djT = 0; } rp.vy = a[10];
  const tn = a[11]; if (tn) { if (!rp.titan) { const t = makeTitan(rp.side, tn[0], tn[2], tn[3], rp.kit); t.remote = rp.slot; t.pos.y = tn[1]; t.land = 0; rp.titan = t; } rp.titan.net = tn; } else if (rp.titan) { const t = rp.titan; rp.titan = null; const i = TITANS.indexOf(t); if (i >= 0) TITANS.splice(i, 1); blast(V3(t.pos.x, t.pos.y + 2.5, t.pos.z), 5, {}); chunksFx(toU(t.pos).setY(t.pos.y * U + 60), "#34373a", 8, 90); t.rig.wreck(); HUSKS.push(t.rig); } }
// a Titan that belongs to someone else: it goes where its owner's machine says it is
function stepPuppet(t, dt) { const n = t.net; if (n) { const k = 1 - Math.exp(-dt * 12); t.pos.x += (n[0] - t.pos.x) * k; t.pos.y += (n[1] - t.pos.y) * k; t.pos.z += (n[2] - t.pos.z) * k; let dy = (n[3] - t.yaw) % (Math.PI * 2); if (dy > Math.PI) dy -= Math.PI * 2; if (dy < -Math.PI) dy += Math.PI * 2; t.yaw += dy * k;
    t.vel.set(n[4], 0, n[5]); t.kneelTo = n[6]; t.hatchTo = n[7]; t.aimYaw = n[8]; t.aimPitch = n[9]; t.shield = n[10]; t.hull = n[11]; t.hullMax = n[12]; t.doom = n[13] & 1 ? 1 : 0; } placeTitan(t, dt); }
function stepRemote(dt) { const now = performance.now(); for (const rp of RPS.values()) { if (rp.on && now - rp.seen > 2500) rp.on = false; if (!rp.on) { if (rp.fig) rp.fig.root.visible = false; continue; }
    rp.pos.lerp(rp.net, rp.pos.distanceTo(rp.net) > 12 ? 1 : 1 - Math.exp(-dt * 18)); rp.chest.set(rp.pos.x, rp.pos.y + rp.h * .6, rp.pos.z); rp.djT += dt;
    if (!rp.fig) rp.fig = makeFigure(rp.kit.fac, rp.side === "foe", rp.kit.paint);
    rp.fig.pose(dt, { x: rp.pos.x, y: rp.pos.y, z: rp.pos.z, yaw: rp.yaw, pitch: rp.pitch, speed: rp.speed, grounded: rp.grounded, sliding: rp.sliding, crouch: rp.h < 1.5 && !rp.sliding, wall: rp.wall, dj: rp.djT, vy: rp.vy, dead: rp.dead, hidden: rp.inTitan }); } }
let netT = 0, snapT = 0, pingT = 0;
function netTick(dt) { stepRemote(dt); netT += dt; snapT += dt; pingT += dt;
  if (netT >= .05) { netT = 0; const pk = myPacket(); if (B.mp === "guest") send("p", pk, false); else send("pp", [[0, pk], ...ROSTER.filter((r) => r.here && r.slot && RPS.get(r.slot) && RPS.get(r.slot).pk).map((r) => [r.slot, RPS.get(r.slot).pk])], false); }
  if (B.mp === "host" && snapT >= .1) { snapT = 0; for (const r of ROSTER) if (r.id && r.here) send("snap", snapshot(keyOf(r.slot)), false, r.id); }
  if (pingT >= 1) { pingT = 0; const n = ROSTER.filter((r) => r.here !== false).length; $("tr").textContent = (B.mp === "host" ? "Hosting " + NET.code : "In " + NET.code + "  ·  ping " + NET.ping + " ms") + "  ·  " + n + " of " + ROSTER.length + " here  ·  Esc: free the mouse"; } }
// what happens on this screen when another player does something
const ACT = {
  foot: (slot, a) => { if (B.mp !== "host") return; if (a[0]) footAdd(slot, a[0]); credit(keyOf(slot), a[1] || 0); },
  sh: (slot, a) => { const from = V3(a[0] * U, a[1] * U, a[2] * U), to = V3(a[3] * U, a[4] * U, a[5] * U); tracer(from, to, a[6] ? "#8fe0f0" : "#ffb890", a[6] ? 30000 : 9000, a[6] ? 1.6 : .5); flash(from, a[6] ? "#8fe0f0" : "#ffc477", 900, .06); snd(a[6] ? "charge_fire" : "ember_ar", { pos: [a[0], a[1], a[2]] }); },
  back: (slot) => { const rp = RPS.get(slot); if (rp && B.mp === "host") spend(rp.side, 1); },
  pdown: (slot) => { const rp = RPS.get(slot); if (!rp) return; if (B.mp === "host" && OP.phase === "retreat" && rp.side !== OP.atk) refund(2); if (B.mp === "host") for (const w of B.cmds) if (B.side[w] !== rp.side) credit(w, 40 / Math.max(1, B.cmds.filter((k) => B.side[k] !== rp.side).length)); if (rp.side === "foe") { snd("kill_pilot"); say("An enemy pilot is down.", 2.5); if (P.lastPhit && P.lastPhit.slot === slot && performance.now() - P.lastPhit.t < 2500) P.meter = Math.min(100, P.meter + 10); } else say((rp.name || "Your teammate") + " is down.", 2.5); },
  tdrop: (slot, a) => { const rp = RPS.get(slot); if (!rp) return; callTitan(rp.side, a[0], a[1], a[2]); DROPS[DROPS.length - 1].ghost = true; say(rp.side === "foe" ? "An enemy Titan is dropping." : (rp.name || "Your teammate") + " has called a Titan.", 3); },
  tfx: (slot, a) => { const rp = RPS.get(slot), t = rp && rp.titan; if (!t) return;
    if (a[0] === 0) { const from = muzzleOf(t), end = V3(a[1], a[2], a[3]); tracer(from, toU(end), "#ffd890", 9000, 1.5); flash(from, "#ffc477", 3200, .1); t.recoil = 1; snd("cannon", { pos: [t.pos.x, t.pos.y + 4, t.pos.z] }); later(.03, () => blast(end, 2.2, {})); }
    else if (a[0] === 1) { const from = V3(a[1], a[2], a[3]), tgt = V3(a[4], a[5], a[6]), m = fxLayer(new THREE.Mesh(new THREE.BoxGeometry(3, 3, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 2, .8) }))); scene.add(m); ROCKETS.push({ pos: from, vel: tgt.clone().sub(from).normalize().multiplyScalar(14).add(V3(0, 10, 0)), tgt, team: null, ghost: true, t: 0, mesh: m }); snd("rocket", { pos: xyz(from) }); }
    else if (a[0] === 2) { t.punch = .45; } },
  fire: (slot, a) => { const rp = RPS.get(slot); if (rp) addFire(a[0], a[1], a[2], a[3], a[4], rp.side, true); },
  tsmk: (slot) => { const rp = RPS.get(slot), t = rp && rp.titan; if (!t) return; t.smokeT = 4; if (P.rodeo && P.rodeo.T === t) throwRider(45); },
  nmine: (slot, a) => { const rp = RPS.get(slot); if (rp && B.mp === "host") layMine(a[0], a[1], rp.side, true); },
  glint: (slot, a) => railGlint(a[0], a[1], a[2], false),
  nade: (slot, a) => { const rp = RPS.get(slot); mkNade(V3(a[0], a[1], a[2]), V3(a[3], a[4], a[5]), null, a[6] || 1.7, a[7], rp ? rp.side : null); },
  boom: (slot) => { const rp = RPS.get(slot); for (const n of NADES) if (n.kind === "satchel" && !n.team && n.side === (rp && rp.side)) n.boom = true; } };
for (const k in ACT) onMsg(k, (m, from) => { if (B.mp === "host") { const slot = slotOf(from); if (slot < 0) return; ACT[k](slot, m); send(k, [slot, m], k !== "sh", null, from); } else if (B.mp === "guest" && m[0] !== MY.slot) ACT[k](m[0], m[1]); });
for (const k in ONE) onMsg(k, (a, from) => { if (B.mp === "host" && a[0] !== 0) { const r = ROSTER.find((q) => q.slot === a[0]); if (r && r.id) send(k, a, true, r.id); return; } if (!B.mp) return; if (k === "phit") hurtPilot(a[1] * (a[2] ? 1.25 : 1)); else if (k === "lockw") { if (P.titan && lockWarn <= 0) snd("ui_lock_warn"); lockWarn = .6; } else if (k === "tbat") { if (P.mine && P.mine.alive) { installBattery(P.mine); say("A battery has been fitted to your mech.", 2.5); } } else if (P.mine) hurtTitan(P.mine, a[1], true); });
onMsg("p", (a, from) => { const rp = RPS.get(slotOf(from)); if (rp && B.mp === "host") applyPk(rp, a); });
onMsg("pp", (list) => { if (B.mp !== "guest") return; for (const [slot, pk] of list) { const rp = RPS.get(slot); if (rp && pk) applyPk(rp, pk); } });
onMsg("snap", (o) => { if (B.mp === "guest") applySnap(o); });
onMsg("dest", (a, from) => { if (!B.mp || !Array.isArray(a) || !a.slice(1).every((v) => Number.isFinite(v))) return; if (a[0] === 1) crushAt(a[1], a[2], a[3], Math.min(a[4], 6), Math.min(a[5], 20), a[6], a[7]); else blastAt(a[1], a[2], a[3], Math.min(a[4], 12)); if (B.mp === "host") send("dest", a, true, null, from); });   // a wall broken or a crater dug somewhere else in the match
onMsg("util", (a, from) => { if (B.mp === "guest") useUtil(a[0], V3(a[1], 0, a[2]), a[3] || undefined, relSide(a[4]), true); else if (B.mp === "host" && slotOf(from) > 0) netIn.util(a, keyOf(slotOf(from))); });
for (const k of ["dep", "doc", "order", "act"]) onMsg(k, (a, from) => { if (B.mp === "host" && slotOf(from) > 0) netIn[k](a, keyOf(slotOf(from))); });
onMsg("fire2", (a) => { if (B.mp !== "guest" || !Array.isArray(a)) return; addFire(+a[0] || 0, +a[1] || 0, Math.min(+a[2] || 0, 12), Math.min(+a[3] || 0, 20), Math.min(+a[4] || 0, 600), relSide(a[5] === "you" ? "you" : "foe"), true); });   // a fire from the host's side of the battle: a ghost here, drawn and burning this pilot if it is the other side's
onMsg("kdome", (a, from) => { const rp = RPS.get(slotOf(from)); if (B.mp === "host" && rp && Array.isArray(a)) addDome(rp.side, +a[0] || 0, +a[1] || 0, 6, 10); });   // a guest's field shield goes up on the host, who keeps the battle
onMsg("hit", (a, from) => { const slot = slotOf(from), rp = RPS.get(slot); if (B.mp === "host" && rp) netIn.hit(a, keyOf(slot), V3(rp.pos.x * U, rp.pos.y * U, rp.pos.z * U)); });

/* the room before a match, and getting into one */
const mpNote = (t) => { $("mp-status").textContent = t; };
function showRoster() { const el = $("mp-roster"), size = (MAPKEY.split("-")[2] || "sa")[0], per = { s: 1, m: 2, l: 3 }[size] || 1, nm = { s: "1v1", m: "2v2", l: "3v3" };
  $("m-room").textContent = NET.role && NET.code ? NET.code : "—"; $("m-copy").disabled = !(NET.role === "host" && NET.code);
  const warn = $("m-mismatch"), want = ROSTER.length <= 2 ? "s" : ROSTER.length <= 4 ? "m" : "l"; warn.hidden = !(ROSTER.length > 1 && want !== size); if (!warn.hidden) warn.textContent = ROSTER.length + " players, but this field is the " + nm[size] + " size. Pick " + nm[want] + " under Battlefield before you start, or start anyway.";
  if (!ROSTER.length) { el.innerHTML = ""; $("mp-team").hidden = true; cta(); return; }
  const hostFac = NET.role === "host" ? LOAD.side : null, col = (t) => (hostFac ? FACCOL[t === ROSTER[0].team ? hostFac : otherSide(hostFac)] : "#94A3B8");
  const seat = (r) => `<div class="m-seat ${r.slot === MY.slot ? "me" : ""}"><i class="dot" style="background:${col(r.team)}"></i>${esc(r.name || "Player " + (r.slot + 1))}${r.slot === 0 ? ' <span class="m-sub">host</span>' : ""}${r.here === false ? '<span class="off">dropped</span>' : '<span class="ok" title="Linked">✓</span>'}</div>`;
  const team = (t, lab) => { const rs = ROSTER.filter((r) => (r.team ? 1 : 0) === t); return `<div class="m-team"><span class="m-lab">${lab}</span>${rs.map(seat).join("")}${Array.from({ length: Math.max(0, per - rs.length) }, () => '<div class="m-seat empty">Open seat</div>').join("")}</div>`; };
  el.innerHTML = team(0, "Team A") + team(1, "Team B"); $("mp-team").hidden = !!started; cta(); }
const lobbyOut = () => { for (const r of ROSTER) if (r.id) send("lobby", { you: r.slot, map: MAPKEY, salt: SALT, players: ROSTER.map(({ slot, name, team, here }) => ({ slot, name, team, here })) }, true, r.id); showRoster(); };
const startMsg = (r, back) => ({ fac: r.team === ROSTER[0].team ? LOAD.side : LOAD.side === "militia" ? "machine" : "militia", map: MAPKEY, salt: SALT, slot: r.slot, duo: B.duo, south: r.team === ROSTER[0].team, back: !!back, roster: ROSTER.map(({ slot, name, team, kit, here }) => ({ slot, name, team, kit, here })) });
function mpBegin(role) { B.mp = role; mpOn = true; RETRY.endless = role === "guest"; B.flip = !MY.south; if (role === "host") B.roster = ROSTER.map((r) => ({ key: keyOf(r.slot), side: r.team === ROSTER[0].team ? "you" : "foe", ...(r.kit || {}) })); begin(false); showRoster(); }
function hostStart(again) { if (ROSTER.length < 2) { mpNote("Wait for at least one other player to join."); return; }
  { const want = ROSTER.length <= 2 ? "s" : ROSTER.length <= 4 ? "m" : "l", have = (MAPKEY.split("-")[2] || "sa")[0], nm = { s: "1v1", m: "2v2", l: "3v3" }; if (want !== have && !hostStart.warned && !again) { hostStart.warned = true; mpNote("This field is the " + nm[have] + " size and there are " + ROSTER.length + " of you. For the " + nm[want] + " size, load it from the Play tab and host again. Press Start once more to play on this one."); return; } } if (!ROSTER.some((r) => r.team !== ROSTER[0].team)) { mpNote("Both sides need at least one player. Someone has to switch sides."); return; }
  ROSTER[0].kit = myKit(); B.duo = ROSTER.length > 2; MY.slot = 0; MY.south = true; MY.team = ROSTER[0].team; const list = ROSTER; setRoster(list); for (const r of ROSTER) if (r.id) send(again ? "again" : "start", startMsg(r), true, r.id);
  if (again) { B.roster = ROSTER.map((r) => ({ key: keyOf(r.slot), side: r.team === ROSTER[0].team ? "you" : "foe", ...(r.kit || {}) })); restart(); } else mpBegin("host"); say(again ? "The match starts again." : "The match is on.", 3); }
onMsg("_join", () => {});
onMsg("hello", (m, from) => { if (NET.role !== "host") return; let r = ROSTER.find((q) => q.token === m.token && q.slot);
  if (r) { r.id = from; r.here = true; r.kit = started ? r.kit : m.kit; r.name = m.name || r.name; B.away[keyOf(r.slot)] = false; if (started) { send("start", startMsg(r, true), true, from); say((r.name || "A player") + " is back in.", 3); } lobbyOut(); return; }
  if (started) { send("no", "That match has already started.", true, from); return; } if (ROSTER.length >= 4) { send("no", "That match is full.", true, from); return; }
  const slot = [1, 2, 3].find((k) => !ROSTER.some((q) => q.slot === k)), t0 = ROSTER.filter((q) => !q.team).length, t1 = ROSTER.length - t0;
  ROSTER.push({ slot, token: m.token, id: from, name: m.name || "Player " + (slot + 1), team: t1 < t0 ? 1 : 0, kit: m.kit, here: true }); ROSTER.sort((a, b) => a.slot - b.slot); mpNote("Your code is " + NET.code + ". " + (ROSTER.length - 1) + " joined. Start when everyone is in."); lobbyOut(); });
onMsg("_leave", (id) => { const r = ROSTER.find((q) => q.id === id); if (!r) return; if (!started) { ROSTER = ROSTER.filter((q) => q !== r); lobbyOut(); return; } r.here = false; r.id = null; B.away[keyOf(r.slot)] = true; const rp = RPS.get(r.slot); if (rp) rp.on = false; say((r.name || "A player") + " has dropped. Their place is held for them.", 4); lobbyOut(); });
onMsg("team", (x, from) => { if (NET.role !== "host" || started) return; const r = ROSTER.find((q) => q.id === from); if (r && ROSTER.filter((q) => q.team !== r.team).length < 2) { r.team = r.team ? 0 : 1; lobbyOut(); } });
// the host's field is the field: if this page built another one, load the host's and come straight back in
function wrongField(key, salt) { if (key && key === MAPKEY && salt != null && salt !== SALT) { try { sessionStorage.setItem("ab-map-join", key); sessionStorage.setItem("ab-autojoin", JSON.stringify({ code: NET.code, name: MY.name || "" })); } catch (e) { return false; } leave(); return retryField(salt); } if (!key || key === MAPKEY) return false; try { if (salt != null) localStorage.setItem("ab-salt:" + key, salt); } catch (e) {} mpNote("The host is on another field. Loading it and joining again..."); try { sessionStorage.setItem("ab-map-join", key); sessionStorage.setItem("ab-autojoin", JSON.stringify({ code: NET.code, name: MY.name || "" })); } catch (e) { return false; } leave(); setTimeout(() => location.reload(), 300); return true; }
onMsg("lobby", (m) => { if (NET.role !== "guest" || wrongField(m.map, m.salt)) return; MY.slot = m.you; ROSTER = m.players; showRoster(); if (!started) mpNote("You are in. Waiting for the host to start the match."); });
onMsg("no", (why) => { mpNote(why); leave(); ROSTER = []; showRoster(); });
onMsg("start", (m) => { if (NET.role !== "guest" || wrongField(m.map, m.salt)) return; MY.slot = m.slot; MY.south = m.south; B.duo = m.duo; B.myFac = m.fac; setRoster(m.roster); if (m.back && B.mp === "guest" && started) { B.over = null; say("You are back in.", 3); return; } mpBegin("guest"); say(m.back ? "You are back in." : "The match is on.", 3); });
onMsg("again", (m) => { if (B.mp !== "guest") return; MY.slot = m.slot; MY.south = m.south; B.duo = m.duo; B.flip = !MY.south; setRoster(m.roster); restart(); say("The host has started the match again.", 3); });
const hello = () => send("hello", { token: MY.token, name: MY.name, kit: myKit() });
onMsg("_open", () => { if (mpOn) hello(); });   // the link came back by itself: ask for the same place
onMsg("_close", () => { if (B.mp === "guest" && started) say("The link to the host dropped. Getting you back in. Keep playing, the field is still here.", 0); else mpNote("The link to the host has dropped."); });
onMsg("_retry", (n) => { if (RETRY.endless) { if (n > 1) say("Getting you back in to the host. Try " + n + ".", 0); } else mpNote("Trying to get back in. " + n + " seconds left."); });
onMsg("_lost", () => { mpNote("Could not get back in."); if (B.mp && started) { say("Could not get back to the host. Press T to play on alone.", 0); B.over = B.over || "foe"; } });
function again() { if (campDone) { location.reload(); return; } if (B.mp === "guest") { if (NET.open) { say("Only the host can start the match again.", 2.5); return; } leave(); B.mp = null; mpOn = false; B.duo = false; B.flip = false; setRoster([]); $("tr").textContent = "P: tuning   T: restart   Esc: free the mouse"; restart(); return; } if (B.mp === "host") { hostStart(true); return; } restart(); }
const nameOf = () => { MY.name = ($("mp-name").value || "").trim().slice(0, 16); try { localStorage.setItem("afterburn-name", MY.name); } catch (e) {} };
try { $("mp-name").value = localStorage.getItem("afterburn-name") || ""; $("mp-code").value = sessionStorage.getItem("afterburn-code") || ""; } catch (e) {}
$("mp-host").onclick = async () => { if (NET.role) return; nameOf(); mpNote("Asking for a code..."); try { const code = await host(); setMode("lobby"); MY.slot = 0; ROSTER = [{ slot: 0, id: null, token: MY.token, name: MY.name || "Player 1", team: 0, kit: myKit(), here: true }]; mpNote("Your code is " + code + ". Give it to the other players, and start when everyone is in."); $("mp-code").value = code; showRoster(); } catch (e) { mpNote(e.message + " Try again."); } };
$("mp-join").onclick = async () => { if (NET.role) return; nameOf(); const code = $("mp-code").value.trim(); if (code.length < 3 && !/[?&]local/.test(location.search)) { mpNote("Type the host's code first."); return; } mpNote("Linking..."); try { await join(code); try { sessionStorage.setItem("afterburn-code", NET.code); } catch (e) {} mpOn = true; mpNote("Linked."); hello(); } catch (e) { mpNote(e.message); } };
$("mp-team").onclick = () => { if (NET.role === "guest") send("team", 0); else if (NET.role === "host") { const r = ROSTER[0]; if (ROSTER.filter((q) => q.team !== r.team).length < 2) { r.team = r.team ? 0 : 1; lobbyOut(); } } };
$("m-copy").onclick = () => { if (!NET.code) return; try { navigator.clipboard.writeText(NET.code); } catch (e) {} const b = $("m-copy"); b.textContent = "Copied"; snd("ui_click", { pitch: 1.3 }); setTimeout(() => { b.textContent = "Copy"; }, 1400); };
try { const aj = JSON.parse(sessionStorage.getItem("ab-autojoin") || "null"); if (aj && aj.code) { sessionStorage.removeItem("ab-autojoin"); setMode("lobby"); $("mp-code").value = aj.code; if (aj.name) $("mp-name").value = aj.name; setTimeout(() => $("mp-join").click(), 600); } } catch (e) {}
// choosing the field: a kind and a number. The page loads again with the new field built.
{ const kind = $("map-kind"), num = $("map-num"), size = $("map-size"), role = $("map-role"), cur = MAPKEY.split("-"), tail = cur[2] || "sa"; for (const [k, name] of [["highlands", "Highlands"], ["colony", "Frontier colony"], ["city", "City blocks"], ["ship", "Ship boarding"], ["mixed", "Mixed country"], ["town", "Town"], ["works", "Works"], ["airfield", "Airfield"], ["farm", "Farmland"]]) { const o = document.createElement("option"); o.value = k; o.textContent = name; kind.appendChild(o); }
  kind.value = cur[0]; num.value = cur[1] || ""; size.value = tail[0]; role.value = tail[1];
  const go = (n) => pickMap(kind.value + "-" + (String(n).replace(/\D/g, "").slice(0, 6) || "1") + "-" + size.value + role.value + (PLANETS[cur[3]] && cur[3] !== "temperate" ? "-" + cur[3] : ""));
  $("map-go").onclick = () => go(num.value || "1"); $("map-new").onclick = () => go(1000 + Math.floor(Math.random() * 9000));
  $("map-now").textContent = MAPNAME + " · " + SECN + " sectors · you " + (OP.atk === "you" ? "attack" : "defend"); $("map-now").title = POINTS.map((p) => p.name + " " + p.label.toLowerCase() + (p.roof ? " (roofed)" : "")).join(", "); showRoster(); }
window.__mf = { DEST, blastAt, SECN, WEATHER, EMBER, callTitan, DROPS, moveBody, foeOnAim, OW, DMN, mechSpread, spreadMul, baseSpread, SEEK, FOOT, ATW, weakHit, get critT() { return critT; }, aimDbg() { aimRay(0); const best = rayWorld(_o, _d, 220), th = titanHit(_o, _d, best, "you"); return { o: _o.toArray().map((v) => +v.toFixed(1)), d: _d.toArray().map((v) => +v.toFixed(2)), world: +best.toFixed(1), hit: th.who ? th.who.team + " at " + th.best.toFixed(1) : null, later: LATER.length }; }, FIRES, addFire, useKit, HANDLING, cone, income, lastStep, GRUNTS, ALLIES, bounds, oob, post, OP, renderer, scene, cannon, CR, CK, gunScene, TITANS, makeTitan, hurtTitan, startEnter, K, PLAN, MAPKEY, groundH, VM, startSwap, startNade, startKnife, NADES, NET, RPS, MY, cut, get ROSTER() { return ROSTER; }, makeFigure, send, snapshot, useUtil, snd, SND, B, MAP, setMap, deploy, SQUADS, ALLIES, VEH, POINTS, LOAD, P, K, GRUNTS, TITANS, DROPS, CFG, BOXES, stepPilot, stepTitans, fireCarbine, fireCannon, callTitan, callFoe, startEnter, startExit, tryCallTitan, CK, ROCKETS, fireRockets, doPunch, useKey, hurtTitan, restart, SOL, U, cam,
  get started() { return started; }, sim(sec) { for (let i = 0; i < sec * 30; i++) advance(1 / 30); }, mouse(v) { mouseDown = v; }, force() { started = true; noLock = true; $("start").style.display = "none"; $("hud").style.display = "block"; restart(); } };
requestAnimationFrame(frame);
