/* Afterburn: the Galactic War (Prototype 110). Rules only, no screen code, so this file can become a Roblox ModuleScript.
   Design: vault 01 Design Docs/Galactic War (draft, from Hayden's Gemini session, 2026-12-02).
   Everyone enlists with one side for a two week war over the nine canon systems of Galactic Conquest. Two or three fronts
   are contested at once; each has a control bar and a timer. Every war match on a front pushes its bar.
   The browser has no server, so the war is simulated here: "the rest of the playerbase" is a seeded crowd that plays an
   hour at a time, so the bars move between visits and every browser sees the same war for the same hours. On Roblox the
   state lives in a MemoryStore hash map with a DataStore snapshot, and tick() runs on a server, not in a client.
   Kept under ab-war and in the save file. */
import { LAYOUT, TYPES, WX } from "./campaign.js";

export const WAR_KEY = "ab-war";
const H = 3600e3, DAY = 24 * H;
export const FACS = { militia: { name: "Frontier Coalition", short: "Coalition" }, machine: { name: "Core Directorate", short: "Directorate" } };
export const foe = (f) => (f === "militia" ? "machine" : "militia");
// the wars, one after another. Each lasts its days unless a capital falls first.
export const WARS = [{ id: "w01", n: 1, name: "The Frontier Fracture", days: 14 }, { id: "w02", n: 2, name: "The Long Dark", days: 14 }, { id: "w03", n: 3, name: "Iron Tide", days: 21 }];
// v1.1 of the spec: the base swing and the planet timer scale with how many play the war each day
export const BRACKETS = [{ upTo: 199, swing: 1.75, hours: 24, name: "small" }, { upTo: 999, swing: .8, hours: 48, name: "medium" }, { upTo: Infinity, swing: .4, hours: 72, name: "large" }];
export const RULES = {
  fronts: 3,                 // contested at once
  mode: { pvp: 2, ai: 1 },   // war impact of a match against players, or the AI when nobody is found
  pop: [.65, 1.6],           // clamp on (average activity / your side's activity)
  aiFull: 2, aiTail: .25,    // the first two AI war matches a day count fully, then a quarter
  aiCap: 65, aiCapCapital: 52, // AI wins can't push past these; a capital needs players to close it
  hold: 53, sunder: [48, 52], // at the timer: 53 or more takes or holds it, 48 to 52 Sunders it
  start: { neutral: 50, held: 35 }, // the attacker's share when a front opens (a defender starts on 65)
  underdog: .55, underdogBonus: .25, sunderBonus: .25,
  reassignHours: 24, rotateHours: 6, searchSecs: [20, 30],
  crowdMatches: 3 };          // the simulated crowd: war matches each pilot plays a day (browser only)
// each system's world in the War: its planet (mapgen PLANETS) and the three fields it rotates through every six hours
const PLANET = { aegis: "", astra: "frost", helios: "arid", vulcan: "volcanic", aether: "frost", prometheus: "jungle", bastion9: "", veridian: "jungle", haven: "arid" };
const START = { machine: ["aegis", "astra", "helios"], militia: ["haven", "bastion9", "veridian"] }, CAPITAL = { machine: "aegis", militia: "haven" };
export const SYSTEMS = Object.fromEntries(LAYOUT.map(([id, name, type, x, y, adj], i) => [id, { id, name, type, x, y, adj, wx: WX[id], planet: PLANET[id], num: 1500 + i * 137, capital: type === "capital", perk: TYPES[type].perk, kind: TYPES[type].kind }]));

/* a small seeded random, so the crowd plays the same hours the same way in every browser */
const hash = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const rng = (seed) => { let a = hash(seed); return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), r1 = (v) => Math.round(v * 10) / 10;
export const dayOf = (now) => Math.floor(now / DAY);
export const bracketOf = (daily) => BRACKETS.find((b) => daily <= b.upTo);

export const WS = { s: null, store: null };
const S = () => WS.s;
export function initWar(storage, now = Date.now()) { WS.store = storage; try { WS.s = JSON.parse(storage.get(WAR_KEY) || "null"); } catch (e) { WS.s = null; } if (!WS.s || WS.s.v !== 1) WS.s = fresh(0, now, []); return tick(now); }
export const saveWar = () => { try { if (WS.store) WS.store.set(WAR_KEY, JSON.stringify(WS.s)); } catch (e) {} };
const log = (t, now, kind = "") => { S().log.unshift({ t, at: now, kind }); S().log.length = Math.min(S().log.length, 60); };

// a new war: the canon start (each capital and two systems, three empty between), and the crowd for it
function fresh(wi, now, chron) { const w = WARS[wi % WARS.length], R = rng(w.id + ":crowd"), daily = 120 + Math.floor(R() * 60), lean = .42 + R() * .16, nodes = {};
  for (const id in SYSTEMS) nodes[id] = { owner: START.machine.includes(id) ? "machine" : START.militia.includes(id) ? "militia" : "", sundered: false };
  const s = { v: 1, wi, war: w.id, start: now, ends: now + w.days * DAY, last: now, seen: now, daily, pop: { militia: Math.round(daily * lean), machine: daily - Math.round(daily * lean) },
    nodes, fronts: [], log: [], chron: chron || [], over: "", enlist: null, me: { matches: 0, push: 0, today: 0, day: dayOf(now), ai: 0, aiDay: dayOf(now), best: [] }, pending: null };
  WS.s = s; log(`${w.name} begins. ${daily} pilots enlisted today.`, now, "war"); openFronts(now); saveWar(); return s; }
export const warInfo = () => WARS[S().wi % WARS.length];
export const bracket = () => bracketOf(S().daily);

/* ---------- fronts ---------- */
// which systems can be fought over: an empty one next to a held one, or a held one next to the other side
function candidates() { const s = S(), out = [];
  for (const id in SYSTEMS) { if (s.fronts.some((f) => f.id === id)) continue; const o = s.nodes[id].owner, near = SYSTEMS[id].adj.map((a) => s.nodes[a].owner);
    if (!o && near.some((x) => x)) out.push({ id, att: "", from: "" });
    else if (o) { const from = SYSTEMS[id].adj.find((a) => s.nodes[a].owner === foe(o)); if (from) out.push({ id, att: foe(o), from }); } }
  return out; }
function openFronts(now) { const s = S(), R = rng(s.war + ":open:" + now), c = candidates();
  c.sort((a, b) => (s.nodes[b.id].sundered - s.nodes[a.id].sundered) || (!b.att - !a.att) || (SYSTEMS[a.id].capital - SYSTEMS[b.id].capital) || R() - .5);
  while (s.fronts.length < RULES.fronts && c.length) { const k = c.shift(), sys = SYSTEMS[k.id], sund = s.nodes[k.id].sundered;
    // ctl is the Coalition's share of the bar. A neutral world opens at 50; a held world at 65 for whoever holds it.
    const ctl = !k.att ? RULES.start.neutral : k.att === "militia" ? RULES.start.held : 100 - RULES.start.held;
    s.fronts.push({ id: k.id, att: k.att, from: k.from, ctl, opened: now, ends: now + bracket().hours * H, rate: { militia: 0, machine: 0 }, sundered: sund });
    log(k.att ? `${FACS[k.att].name} strikes at ${sys.name}${k.from ? " from " + SYSTEMS[k.from].name : ""}.` : `${sys.name} is contested.`, now, "front"); } }
// the side a front's bar favours, and its share
export const lead = (f) => (f.ctl > 50 ? "militia" : f.ctl < 50 ? "machine" : "");
export const shareOf = (f, fac) => (fac === "militia" ? f.ctl : 100 - f.ctl);
function closeFront(f, now, why) { const s = S(), n = s.nodes[f.id], sys = SYSTEMS[f.id], m = shareOf(f, "militia"); let res;
  if (why === "snap") { res = "held"; log(`The lane from ${SYSTEMS[f.from].name} was cut. The attack on ${sys.name} collapses.`, now, "snap"); }
  else if (m >= RULES.sunder[0] && m <= RULES.sunder[1] && why === "time") { res = "sundered"; n.sundered = true; log(`${sys.name} is Sundered. Neither side could hold it.`, now, "sunder"); }
  else { const w = m > 50 ? "militia" : "machine", was = n.owner; n.owner = w; n.sundered = false; res = was === w ? "held" : "taken";
    log(res === "taken" ? `${FACS[w].name} takes ${sys.name}.` : `${FACS[w].name} holds ${sys.name}.`, now, res === "taken" ? "take" : "hold"); }
  s.fronts.splice(s.fronts.indexOf(f), 1);
  if (sys.capital && n.owner && n.owner !== (START.machine.includes(f.id) ? "machine" : "militia")) endWar(n.owner, now, `${sys.name} fell`); }
function endWar(winner, now, why) { const s = S(), w = warInfo(), held = (fc) => Object.values(s.nodes).filter((n) => n.owner === fc).length;
  if (!winner) winner = held("militia") > held("machine") ? "militia" : held("machine") > held("militia") ? "machine" : "";
  s.over = winner || "draw"; s.chron.unshift({ war: w.id, name: w.name, winner: s.over, why, at: now, days: Math.round((now - s.start) / DAY), held: { militia: held("militia"), machine: held("machine") }, mine: s.enlist ? s.enlist.fac : "", matches: s.me.matches, medal: s.me.matches > 0 });
  log(winner ? `${FACS[winner].name} wins ${w.name}: ${why}.` : `${w.name} ends in a draw.`, now, "war"); s.fronts.length = 0; }

/* ---------- the crowd: one simulated hour ---------- */
// every hour each front gets a few matches from each side. A win swings the bar by the formula; the smaller side's wins
// count for more (the population clamp), AI matches count half a PvP one and can't push past the AI cap.
function hourOf(hr) { const s = S(), b = bracket(), avg = (s.pop.militia + s.pop.machine) / 2;
  for (const f of [...s.fronts]) { const R = rng(s.war + ":" + f.id + ":" + hr), L = rng(s.war + ":" + f.id + ":day" + Math.floor(hr / 24))(), mom = { militia: (L - .5) * .5, machine: (.5 - L) * .5 }; f.rate = { militia: 0, machine: 0 };   // mom: which way this front leans today
    const per = s.daily * RULES.crowdMatches / 24 / RULES.fronts;   // war matches an hour on this front, both sides together
    for (const fac of ["militia", "machine"]) { const share = s.pop[fac] / (s.pop.militia + s.pop.machine), lean = mom[fac] + (R() - .5) * .2, games = Math.round(per * share * (.6 + R() * .8));
      for (let g = 0; g < games; g++) { if (R() > .5 + lean) continue; const pvp = R() < .3; let d = b.swing * (pvp ? RULES.mode.pvp : RULES.mode.ai) * clamp(avg / s.pop[fac], ...RULES.pop);
        d = push(f, fac, d, !pvp); f.rate[fac] += d; } }
    f.rate.militia = r1(f.rate.militia); f.rate.machine = r1(f.rate.machine);
    if (shareOf(f, "militia") >= 100 || shareOf(f, "machine") >= 100) closeFront(f, s.last, "full"); } }
// move a front's bar toward a side, minding the AI cap. Returns how far it moved.
function push(f, fac, d, ai) { const cap = ai ? (SYSTEMS[f.id].capital ? RULES.aiCapCapital : RULES.aiCap) : 100, have = shareOf(f, fac), to = ai && have >= cap ? have : Math.min(ai ? cap : 100, have + d), moved = Math.max(0, to - have);
  f.ctl = clamp(fac === "militia" ? f.ctl + moved : f.ctl - moved, 0, 100); return moved; }
function snapped(f) { return f.att && f.from && S().nodes[f.from].owner !== f.att; }
// bring the war up to now, an hour at a time (at most the war's length). Returns what happened while you were away.
export function tick(now = Date.now()) { let s = S(); const before = s.log.length ? s.log[0].at : 0, startCtl = Object.fromEntries(s.fronts.map((f) => [f.id, f.ctl]));
  let hrs = Math.floor((now - s.last) / H), guard = 24 * 21 + 2;
  while (hrs-- > 0 && guard-- > 0 && !s.over) { s.last += H; hourOf(Math.floor(s.last / H));
    for (const f of [...s.fronts]) { if (snapped(f)) closeFront(f, s.last, "snap"); else if (s.last >= f.ends) closeFront(f, s.last, "time"); }
    if (!s.over && s.last >= s.ends) endWar("", s.last, "the clock ran out"); if (!s.over) openFronts(s.last); }
  if (s.over && now - s.last > H) { const chron = s.chron; s = fresh(s.wi + 1, now, chron); }   // the next war starts once the last is over
  saveWar(); return { since: before, startCtl }; }

/* ---------- you ---------- */
export const warMatchesToday = (now = Date.now()) => (S().me.aiDay === dayOf(now) ? S().me.ai : 0);
export function underdog(fac) { const s = S(), t = s.pop.militia + s.pop.machine; return s.pop[foe(fac)] / t > RULES.underdog; }
export function enlist(fac, now = Date.now()) { const s = S(); if (!FACS[fac] || s.over) return false;
  if (s.enlist) { if (!canReassign(now) || s.enlist.fac === fac) return false; s.pop[s.enlist.fac]--; s.enlist.fac = fac; s.enlist.moved = true; s.pop[fac]++; log(`You moved to the ${FACS[fac].name}.`, now, "you"); }
  else { s.enlist = { fac, at: now, moved: false }; s.pop[fac]++; log(`You enlisted with the ${FACS[fac].name}.`, now, "you"); }
  saveWar(); return true; }
export const canReassign = (now = Date.now()) => { const e = S().enlist; return !!e && !e.moved && (S().me.matches === 0 || now - e.at < RULES.reassignHours * H); };
// the field for a front at this hour: the system's kind and planet, one of three seeds that turns over every six hours,
// and now and then a boarding action on the canon ship map (no Titans)
export function fieldOf(id, fac, now = Date.now()) { const s = S(), sys = SYSTEMS[id], rot = Math.floor(now / (RULES.rotateHours * H)), ship = (hash(id + rot) % 7) === 0, n = s.nodes[id];
  const role = n.owner === fac ? "d" : "a", kind = ship ? "ship" : sys.kind, num = sys.num + (rot % 3) * 17;
  return { key: `${kind}-${num}-s${role}${sys.planet && !ship ? "-" + sys.planet : ""}`, role, ship, next: (rot + 1) * RULES.rotateHours * H }; }
// press Deploy to Front: remember the front, so the match that ends on this field counts for it
export function deployTo(id, now = Date.now()) { const s = S(), f = s.fronts.find((q) => q.id === id); if (!f || !s.enlist || s.over) return null; const fld = fieldOf(id, s.enlist.fac, now);
  s.pending = { id, key: fld.key, at: now, war: s.war }; saveWar(); return fld; }
export const pendingWar = (key) => { const p = S() && S().pending; return p && p.key === key && p.war === S().war ? p : null; };
export const rewardBonus = (id) => { const s = S(); if (!s.enlist) return { bonus: 0, scrapBonus: 0 }; return { bonus: underdog(s.enlist.fac) ? RULES.underdogBonus : 0, scrapBonus: s.nodes[id] && s.nodes[id].sundered ? RULES.sunderBonus : 0 }; };
// a war match ended. Only wins push the bar. pvp: whether players were found (the browser never finds any).
export function warResult({ win = false, pvp = false, now = Date.now() } = {}) { tick(now); const s = S(), p = s.pending; s.pending = null; if (!p) { saveWar(); return null; }
  const f = s.fronts.find((q) => q.id === p.id), fac = s.enlist.fac, me = s.me, day = dayOf(now);
  if (me.day !== day) { me.day = day; me.today = 0; } if (me.aiDay !== day) { me.aiDay = day; me.ai = 0; }
  me.matches++; const out = { id: p.id, name: SYSTEMS[p.id].name, win, pvp, swing: 0, mult: 1, capped: false, closed: false, gone: !f };
  if (f && win) { const avg = (s.pop.militia + s.pop.machine) / 2; if (!pvp) { me.ai++; out.mult = me.ai <= RULES.aiFull ? 1 : RULES.aiTail; }
    const want = bracket().swing * (pvp ? RULES.mode.pvp : RULES.mode.ai) * clamp(avg / s.pop[fac], ...RULES.pop) * out.mult; out.swing = r1(push(f, fac, want, !pvp)); out.capped = out.swing < r1(want);
    me.push = r1(me.push + out.swing); me.today = r1(me.today + out.swing); out.share = shareOf(f, fac);
    if (shareOf(f, fac) >= 100) { closeFront(f, now, "full"); out.closed = true; if (!s.over) openFronts(now); } }
  // how you compare with the crowd today: an average pilot pushes about one AI win a day
  const avgDay = bracket().swing * .6; out.top = Math.max(1, Math.min(99, Math.round(100 - 100 * (1 - Math.exp(-me.today / Math.max(.1, avgDay))))));
  log(win ? `Your win on ${out.name} pushed it ${out.swing}%.` : `Your match on ${out.name} was lost. The bar didn't move.`, now, "you"); saveWar(); return out; }
// the "While you were gone" lines: what changed since you last looked
export function recap(now = Date.now()) { const s = S(), was = s.seenCtl || {}, lines = s.log.filter((e) => e.at > s.seen && e.kind !== "you").slice(0, 4).map((e) => e.t);
  for (const f of s.fronts) { const d = was[f.id] === undefined ? 0 : f.ctl - was[f.id]; if (Math.abs(d) >= 1) lines.push(`${SYSTEMS[f.id].name}: the ${FACS[d > 0 ? "militia" : "machine"].short} pushed ${Math.abs(d).toFixed(1)}%, now ${shareOf(f, "militia").toFixed(0)} to ${shareOf(f, "machine").toFixed(0)}.`); }
  const away = now - s.seen; s.seen = now; s.seenCtl = Object.fromEntries(s.fronts.map((f) => [f.id, f.ctl])); saveWar(); return away > H && lines.length ? { hours: Math.round(away / H), lines } : null; }
export const hoursLeft = (t, now = Date.now()) => Math.max(0, (t - now) / H);
// a test hook: skip the war forward some hours, as if you'd been away
export function skipHours(n, now = Date.now()) { const s = S(), d = n * H; for (const k of ["last", "seen", "ends", "start"]) s[k] -= d; for (const f of s.fronts) { f.ends -= d; f.opened -= d; } if (s.enlist) s.enlist.at -= d; for (const e of s.log) e.at -= d; return tick(now); }
export function resetWar(now = Date.now()) { fresh(0, now, []); }
