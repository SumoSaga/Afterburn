/* Tuning v4: the Gemini v4.1 spec, built as a switch for A/B playtesting (Prototype 92).
   Off by default, so the game plays exactly as the baseline. Turn it on with ?tuning=v4 or the button in the Tuning (P)
   panel; ?tuning=base turns it off again. Nothing here is canon until Hayden has played both and picked.
   The numbers are the spec's own (afterburnTacticalUpdateV4_1). Each one is read through V4 where it is used. */
import { CFG, saveCfg } from "./engine.js";

try { const q = new URLSearchParams(location.search).get("tuning"); if (q === "v4") CFG.tuningV4 = 1; else if (q === "base" || q === "off") CFG.tuningV4 = 0; } catch (e) {}
export const v4 = () => !!CFG.tuningV4;
export function setV4(on) { CFG.tuningV4 = on ? 1 : 0; saveCfg(); for (const f of LISTEN) try { f(!!on); } catch (e) {} }
const LISTEN = []; export const onV4 = (f) => { LISTEN.push(f); try { f(v4()); } catch (e) {} };

export const V4 = {
  pacing: { tpp: 12, tpp1: 15, soloWipe: .5, soloTitan: 2, refundMeter: 15, emergencyCp: 60, underdogMeter: 1.15,
    link2: .10, link3: .15, finalNeutral: 15, finalCapture: 15, finalRespawnDelay: 2, overtimeGrace: 15, overtimeDecay: 1.25,
    rallyMult: 1.15, rallySec: 10 },
  move: { jumpGrace: .18, mantleGrace: .22, mantleCos: Math.cos(35 * Math.PI / 180), mantleUp: 1.6, cueSpeed: 11, evadeSpeed: 11.5, evadePenalty: .25 },
  guns: { sniperHip: 105, sniperAds: 135, sniperAdsSec: .32, swapSide: .35, lmgCrouchSpread: .7, lmgCrouchReload: 2.8, smgParkour: .85,
    grenadierDirect: 95, grenadierStructure: 1.5, railGlint: .35, magPull: .5, stimRadius: 10, stimSpeed: 1.25, sonarAcc: 1.1 },
  stance: {
    assault: { cap: 1, splash: 0, pin: 1, lane: 1, sprint: 1 },
    hold: { cap: 1, splash: .25, pin: .5, cover: 12 },
    flank: { cap: 1, splash: .1, pin: 1, lane: 2.4, sprint: 1.15 },
    overwatch: { cap: 0, splash: .15, pin: .75, spacing: 3.5, range: [35, 60] } },
  ux: { pingRange: 40, holdToggle: .4, snap: 6, mapOpacity: .75 },
  cards: { breachSprint: 1.2, breachSec: 4, paint: 1.15, paintSec: 3, glint: .9, glintFast: 1.15, medicOffset: 6, grenStruct: 2.5,
    battMax: 2, battCd: 12, turretFar: .5, beaconPulse: 6, beaconRefund: 60,
    disperse: 15, quickHack: 1.35, salvageCp: 35, salvageSec: 10, mineArm: 1.2,
    officerCost: 130, officerPulse: 20, reconCost: 150, reconScan: 4, lancerRange: 45, lancerCharge: .7, mortarRing: 1.1 },
  doctrine: { combinedArms: .9, shockLand: 1.8, shockRing: .75, mechLogCost: .85, mechLogCd: 4, attritionNth: 3, attritionCost: .75, attritionMeter: 2,
    fortHp: 1.5, fortSplash: .35, salvage: .2, vetSec: 60, vetHeal: .75, fwdSpawns: 5 },
  titan: { hardenSec: 5, hardenMult: .5, anchorRoof: .85, anchorWindup: 1, arcTurnSlow: 2.5, arcDashLock: 1.5, tetherMark: 4, splitterAds: 1.25 } };

/* Apply a set of value patches to a table, keeping the originals so turning the switch off puts them back. */
export function patchTable(T, patches) { const base = {}; for (const k in patches) { base[k] = {}; for (const f in patches[k]) base[k][f] = T[k] ? T[k][f] : undefined; }
  onV4((on) => { for (const k in patches) if (T[k]) for (const f in patches[k]) T[k][f] = on ? patches[k][f] : base[k][f]; }); }
