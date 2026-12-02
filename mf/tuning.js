/* Gemini v4.1 tuning (the spec afterburnTacticalUpdateV4_1). Built as an A/B switch in Prototype 93 and folded in as the
   only tuning in Prototype 106 (Hayden, 2026-12-02): there is no baseline to switch back to, no ?tuning= flag and no button.
   Each number is read through V4 where it is used, so this file stays the one place to retune the spec.
   Changed since: Prototype 107 drops the spec's 105 unscoped Heavy Sniper (Hayden, 2026-12-02); it one-taps from the hip
   too and is balanced by a very wide hip cone in HANDLING.sniper (mf/game.js) instead. */
import { CFG, saveCfg } from "./engine.js";

/* Players who had the old switch saved get the stale key cleared. */
if ("tuningV4" in CFG) { delete CFG.tuningV4; saveCfg(); }

export const V4 = {
  pacing: { tpp: 12, tpp1: 15, soloWipe: .5, soloTitan: 2, refundMeter: 15, emergencyCp: 60, underdogMeter: 1.15,
    link2: .10, link3: .15, finalNeutral: 15, finalCapture: 15, finalRespawnDelay: 2, overtimeGrace: 15, overtimeDecay: 1.25,
    rallyMult: 1.15, rallySec: 10 },
  move: { jumpGrace: .18, mantleGrace: .22, mantleCos: Math.cos(35 * Math.PI / 180), mantleUp: 1.6, cueSpeed: 11, evadeSpeed: 11.5, evadePenalty: .25 },
  guns: { swapSide: .35, lmgCrouchSpread: .7, lmgCrouchReload: 2.8, smgParkour: .85,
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

/* Write the spec's values over a table's defaults, once, at load. */
export function patchTable(T, patches) { for (const k in patches) if (T[k]) Object.assign(T[k], patches[k]); }
