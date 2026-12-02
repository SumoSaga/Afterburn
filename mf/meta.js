/* Afterburn: the meta layer between matches (Prototype 108).
   The store and the wallet, kept apart from any screen code so the rules can move to a Roblox ModuleScript as they are.
   Design: Afterburn vault, 01 Design Docs/Store and Armory and Progression and Retention (drafts from the Gemini docs).
   Hayden's calls (2026-12-02): Scrap buys looks only, every weapon, card and Titan part stays open; no Armory Expansion.

   The browser is a test bed. Scrap is real here (earned in matches, saved under ab-meta). R$ is a TEST wallet: a balance
   you can reset, and every R$ "purchase" is marked as a test. Nothing is ever charged. On Roblox, price() becomes
   MarketplaceService:GetProductInfoAsync and buy() becomes the MarketplaceService prompt plus ProcessReceipt; the confirm
   step and the fair-play rules stay the same. */

export const META_KEY = "ab-meta";
export const TEST_ROBUX = 1000;

// No pay to win: everything sold here is a look, a sound or a convenience that every player can also do without.
export const FAIR = { midMatchPrompts: false, deathScreenPrompts: false, cosmeticOnlyTag: true, twoStepConfirm: true };

export const CATS = [
  { id: "featured", name: "Featured" },
  { id: "warbond", name: "Warbond" },
  { id: "titans", name: "Titans" },
  { id: "pilots", name: "Pilots" },
  { id: "squads", name: "Squads" },
  { id: "passes", name: "Passes" },
];

/* The catalog. cur is "scrap" (earned) or "robux". kind says what the item changes; "paint" items carry a colour and
   preview live on your own Titan and pilot in the hangar. Other kinds have no model or sound yet, so they say so. */
const I = (id, cat, kind, name, cur, price, holds, extra = {}) => ({ id, cat, kind, name, cur, price, holds, ...extra });
export const CATALOG = [
  // Titans: paints are the one look the models can wear today
  I("paint_gunmetal", "titans", "paint", "Gunmetal", "scrap", 300, "A plain gunmetal finish for your Titan and pilot trim.", { color: "#5f676d" }),
  I("paint_tan", "titans", "paint", "Desert Tan", "scrap", 300, "Sun-faded tan, the colour of the frontier flats.", { color: "#b8956a" }),
  I("paint_olive", "titans", "paint", "Olive Drab", "scrap", 400, "Old army green with the edges worn back.", { color: "#556b2f" }),
  I("paint_brass", "titans", "paint", "Scorched Brass", "robux", 49, "A burnt brass finish that catches the light on the plates.", { color: "#a8792c" }),
  I("paint_night", "titans", "paint", "Night Ops", "robux", 79, "Near-black with a blue cast. Team outlines still show.", { color: "#232a33" }),
  I("paint_signal", "titans", "paint", "Signal White", "robux", 79, "Clean white trim with a cold edge.", { color: "#d9dde0" }),
  I("pack_titan_decals", "titans", "decal", "Frontier Nose Art", "robux", 99, "Six nose-art decals for Recon, Vanguard and Siege."),
  I("vfx_titanfall", "titans", "vfx", "Orbital Plasma Drop", "robux", 149, "A plasma trail for your Titanfall and a matching core flare."),
  I("voice_veteran", "titans", "voice", "Titan OS: Grizzled Veteran", "robux", 199, "A new cabin voice and radio calls for your Titan."),
  // Pilots
  I("visor_amber", "pilots", "visor", "Amber Visor", "scrap", 250, "A warm amber tint on the flight helmet visor."),
  I("trail_ember", "pilots", "trail", "Ember Jump Trail", "scrap", 350, "Orange jump-kit exhaust. Readable, never blinding."),
  I("visor_mirror", "pilots", "visor", "Mirror Visor", "robux", 49, "A chrome visor that shows the field back at them."),
  I("skin_ember_carbon", "pilots", "skin", "Ember AR: Carbon Weave", "robux", 99, "Carbon weave on the Ember AR, with a brass charm."),
  // Squads
  I("livery_stripes", "squads", "livery", "Regimental Stripes", "scrap", 400, "Helmet stripes in your paint colour for every squad you send."),
  I("livery_hazard", "squads", "livery", "Hazard Pods", "robux", 99, "Hazard-striped drop pods and shoulder marks for your battlegroup."),
  I("banner_frontier", "squads", "banner", "Frontier Banner", "scrap", 150, "A field banner shown on the end screen and the war map."),
  // Passes (Hayden, 2026-12-02: no Armory Expansion; twelve presets stay free)
  I("pass_private", "passes", "pass", "Private Servers", "robux", 100, "Host 1v1 to 3v3 friend lobbies with custom fields and weekend mutators. Monthly on Roblox.", { per: "a month" }),
  I("pass_warbond", "passes", "pass", "Operations Warbond", "robux", 299, "The paid Warbond track: seasonal looks next to the free track. Arrives with the Warbond."),
  I("boost_xp2h", "passes", "boost", "Warbond XP Boost (2 h)", "robux", 39, "Doubles Warbond XP for two hours of play. Never touches CP, the Titan meter or damage.", { consumable: true }),
  // Warbond looks: earned on the Warbond tracks, never sold on their own
  I("wb_paint_rust", "warbond", "paint", "Frontier Rust", "warbond", 0, "Free-track capstone of the Frontier Fracture Warbond.", { color: "#8a3b1c", earn: true }),
  I("wb_banner", "warbond", "banner", "Fracture Banner", "warbond", 0, "A cracked-planet field banner from the Frontier Fracture Warbond.", { earn: true }),
  I("wb_paint_ochre", "warbond", "paint", "Fracture Ochre", "warbond", 0, "A dusty ochre with dark seams. Warbond pass, tier 1.", { color: "#b5762a", earn: true }),
  I("wb_visor", "warbond", "visor", "Fracture Visor", "warbond", 0, "A cracked-glass visor tint. Warbond pass.", { earn: true }),
  I("wb_trail", "warbond", "trail", "Fault-Line Trail", "warbond", 0, "A jump trail that breaks up like a fault line. Warbond pass.", { earn: true }),
  I("wb_livery", "warbond", "livery", "Fracture Regiment", "warbond", 0, "Squad markings for the Frontier Fracture. Warbond pass.", { earn: true }),
  I("wb_decals", "warbond", "decal", "Fracture Nose Art", "warbond", 0, "Four Titan decals from the war. Warbond pass.", { earn: true }),
  I("wb_paint_brass", "warbond", "paint", "Fracture Brass", "warbond", 0, "Warbond pass capstone: brass plates with a black seam.", { color: "#c08a2e", earn: true }),
];
export const FEATURED = { hero: "paint_brass", impulse: ["visor_mirror", "paint_night"] };
export const itemById = (id) => CATALOG.find((x) => x.id === id) || null;
export const itemsIn = (cat) => (cat === "featured" ? [FEATURED.hero, ...FEATURED.impulse].map(itemById).filter(Boolean) : CATALOG.filter((x) => x.cat === cat && !x.earn));

/* Scrap from a match (draft numbers in Progression and Retention): 60 for finishing, 40 more for a win, 10 a sector. */
export const REWARD = { finish: 60, win: 40, perSector: 10 };

// ---------- state ----------
const fresh = () => ({ v: 1, scrap: 0, robux: TEST_ROBUX, owned: {}, log: [], matches: 0, boostUntil: 0, orders: { day: null, list: [], rerollDay: null, n: 0 }, wb: { xp: 0, free: {}, paid: {} } });
let store = null;   // { get(key), set(key, value) }; localStorage in the browser, a DataStore wrapper on Roblox
export const META = fresh();
export function initMeta(storage) { store = storage || null; let d = null; try { d = JSON.parse((store && store.get(META_KEY)) || "null"); } catch (e) {}
  Object.assign(META, fresh(), d && d.v === 1 ? d : {}); return META; }
export function saveMeta() { try { if (store) store.set(META_KEY, JSON.stringify(META)); } catch (e) {} }
export function loadMeta(d) { if (d && d.v === 1) { Object.assign(META, fresh(), d); saveMeta(); } }

// The one place a price is read. On Roblox this asks MarketplaceService, because regional pricing and the Plus discount
// change what each player pays.
export const price = (id) => { const it = itemById(id); return it ? { cur: it.cur, amount: it.price } : null; };
export const owns = (id) => !!META.owned[id];
export const balance = (cur) => (cur === "scrap" ? META.scrap : META.robux);
export function canBuy(id) { const it = itemById(id), p = price(id); if (!it || !p) return { ok: false, why: "Not in the catalog." }; if (it.earn) return { ok: false, why: "Earned on the Warbond, not sold." };
  if (owns(id) && !it.consumable) return { ok: false, why: "Already yours." };
  if (balance(p.cur) < p.amount) return { ok: false, why: p.cur === "scrap" ? `You need ${p.amount - META.scrap} more Scrap.` : "Not enough test R$. Reset the test wallet." };
  return { ok: true }; }
/* buy() runs only after the player confirms. Scrap is spent for real; R$ comes out of the test wallet and the log marks it. */
export function buy(id, now = Date.now()) { const c = canBuy(id); if (!c.ok) return c; const it = itemById(id), p = price(id);
  if (p.cur === "scrap") META.scrap -= p.amount; else META.robux -= p.amount;
  if (it.kind === "boost") META.boostUntil = Math.max(META.boostUntil, now) + 2 * 3600e3; else META.owned[id] = { at: now, test: p.cur === "robux" };
  META.log.unshift({ id, cur: p.cur, amount: p.amount, at: now, test: p.cur === "robux" }); META.log.length = Math.min(META.log.length, 40); saveMeta(); return { ok: true, item: it }; }
export function resetTestRobux() { META.robux = TEST_ROBUX; saveMeta(); }
// Paints a player can equip: the six that were always free, plus any they own.
export const ownedPaints = () => CATALOG.filter((x) => x.kind === "paint" && owns(x.id)).map((x) => ({ color: x.color, name: x.name }));
/* ---------- Daily Orders (Prototype 109) ----------
   Three a day, team play only (Guardrails v1.1): nothing that pulls a player off the objective. Unclaimed orders bank for
   three days, nine at most, so a weekend player never falls behind, and there is one free reroll a day. Progress comes
   from the match stats the game hands in at the end of a match. The day is the UTC day; on Roblox it is the server's
   os.time(), never the client clock. Claiming marks the order, saves, then pays (LihFolk: Retention and Return Hooks). */
export const ORDER_POOL = [
  { id: "match1", text: "Finish a match", stat: "matches", goal: 1, scrap: 60, xp: 150 },
  { id: "match2", text: "Finish 2 matches", stat: "matches", goal: 2, scrap: 100, xp: 250 },
  { id: "win1", text: "Win a match", stat: "wins", goal: 1, scrap: 80, xp: 200 },
  { id: "sector3", text: "Take or hold 3 sectors", stat: "sectors", goal: 3, scrap: 70, xp: 200 },
  { id: "caps3", text: "Capture 3 points", stat: "caps", goal: 3, scrap: 60, xp: 150 },
  { id: "caps6", text: "Capture 6 points", stat: "caps", goal: 6, scrap: 100, xp: 250 },
  { id: "battpull", text: "Tear the battery out of an enemy Titan", stat: "battPull", goal: 1, scrap: 90, xp: 250 },
  { id: "battin", text: "Fit a battery to a friendly Titan", stat: "battIn", goal: 1, scrap: 90, xp: 250 },
  { id: "deploy8", text: "Send in 8 squads", stat: "deploys", goal: 8, scrap: 60, xp: 150 },
  { id: "deploy15", text: "Send in 15 squads", stat: "deploys", goal: 15, scrap: 100, xp: 250 },
  { id: "titan2", text: "Call your Titan down twice", stat: "titans", goal: 2, scrap: 70, xp: 200 },
];
export const ORDERS = { perDay: 3, bankDays: 3, max: 9, rerollsPerDay: 1 };
export const dayOf = (now = Date.now()) => Math.floor(now / 86400e3);
export const orderTpl = (o) => ORDER_POOL.find((t) => t.id === o.tpl) || ORDER_POOL[0];
const pickFor = (day, k, avoid) => { const free = ORDER_POOL.filter((t) => !avoid.includes(t.id)); let h = (day * 2654435761 + k * 97) >>> 0; return free[h % free.length].id; };
// Bring the order list up to today: up to three missed days are added (three orders each), the oldest dropped past nine.
export function refreshOrders(now = Date.now()) { const O = META.orders, d = dayOf(now); if (O.day === d) return false;
  const from = O.day == null ? d : Math.max(O.day + 1, d - ORDERS.bankDays + 1);
  for (let day = from; day <= d; day++) { const ids = []; for (let k = 0; k < ORDERS.perDay; k++) { const id = pickFor(day, k, ids); ids.push(id); O.list.push({ uid: ++O.n, tpl: id, day, prog: 0, done: false }); } }
  while (O.list.length > ORDERS.max) O.list.shift(); O.day = d; saveMeta(); return true; }
export const canReroll = (now = Date.now()) => META.orders.rerollDay !== dayOf(now);
export function rerollOrder(uid, now = Date.now()) { const O = META.orders, o = O.list.find((x) => x.uid === uid); if (!o || o.done) return { ok: false, why: "Only an unfinished order can be swapped." };
  if (!canReroll(now)) return { ok: false, why: "One free swap a day. The next comes tomorrow." };
  const taken = O.list.map((x) => x.tpl); o.tpl = pickFor(dayOf(now) + 7, o.uid, taken); o.prog = 0; O.rerollDay = dayOf(now); saveMeta(); return { ok: true }; }
export function claimOrder(uid) { const O = META.orders, i = O.list.findIndex((x) => x.uid === uid); if (i < 0 || !O.list[i].done) return { ok: false };
  const t = orderTpl(O.list[i]); O.list.splice(i, 1); saveMeta();   // mark (remove) and save first, then pay
  META.scrap += t.scrap; const xp = addWbXP(t.xp); saveMeta(); return { ok: true, scrap: t.scrap, xp }; }

/* ---------- Operations Warbond (Prototype 109) ----------
   Ten tiers a page, two pages. The free track (Scrap, a banner, a capstone paint) is for everyone; the paid track holds the
   matching looks and is retroactive: buy the pass late and every tier already reached is claimable. Tier 1 is reached at
   0 XP so there is something to claim at once. Warbonds never expire (Guardrails v1.1). */
export const WARBOND = { id: "wb01", name: "Frontier Fracture", xpPerTier: 600, tiers: 20,
  free: [{ scrap: 100 }, { scrap: 100 }, { scrap: 150 }, { scrap: 150 }, { scrap: 200 }, { scrap: 150 }, { scrap: 150 }, { scrap: 200 }, { scrap: 200 }, { item: "wb_banner" },
    { scrap: 200 }, { scrap: 200 }, { scrap: 250 }, { scrap: 250 }, { scrap: 300 }, { scrap: 250 }, { scrap: 250 }, { scrap: 300 }, { scrap: 300 }, { item: "wb_paint_rust" }],
  paid: [{ item: "wb_paint_ochre" }, { scrap: 150 }, { item: "wb_visor" }, { scrap: 150 }, { scrap: 200 }, { item: "wb_trail" }, { scrap: 200 }, { scrap: 200 }, { scrap: 250 }, { item: "wb_livery" },
    { scrap: 250 }, { scrap: 250 }, { item: "wb_decals" }, { scrap: 300 }, { scrap: 300 }, { scrap: 300 }, { scrap: 350 }, { scrap: 350 }, { scrap: 400 }, { item: "wb_paint_brass" }] };
export const WB_XP = { finish: 100, win: 60, perSector: 20 };
export const hasWarbondPass = () => owns("pass_warbond");
export const boostOn = (now = Date.now()) => META.boostUntil > now;
export const wbTier = () => Math.min(WARBOND.tiers, 1 + Math.floor(META.wb.xp / WARBOND.xpPerTier));
export const wbIntoTier = () => (wbTier() >= WARBOND.tiers ? WARBOND.xpPerTier : META.wb.xp % WARBOND.xpPerTier);
function addWbXP(n, now = Date.now()) { const g = Math.round(n * (boostOn(now) ? 2 : 1)); META.wb.xp += g; return g; }
export function canClaimTier(track, n) { if (n < 1 || n > wbTier()) return false; if (META.wb[track][n]) return false; return track === "free" || hasWarbondPass(); }
export function claimTier(track, n) { if (!canClaimTier(track, n)) return { ok: false }; const r = WARBOND[track][n - 1]; META.wb[track][n] = true; saveMeta();
  if (r.scrap) META.scrap += r.scrap; if (r.item) META.owned[r.item] = { at: Date.now(), warbond: WARBOND.id }; saveMeta(); return { ok: true, reward: r }; }
export function claimAllTiers() { let n = 0; for (const track of ["free", "paid"]) for (let t = 1; t <= wbTier(); t++) if (canClaimTier(track, t)) { claimTier(track, t); n++; } return n; }
// how many things are waiting to be claimed (the badge on the Armory tab)
export const claimable = () => META.orders.list.filter((o) => o.done).length + ["free", "paid"].reduce((t, k) => { let c = 0; for (let n = 1; n <= wbTier(); n++) if (canClaimTier(k, n)) c++; return t + c; }, 0);

/* ---------- end of a match ----------
   Scrap (draft numbers: 60 for finishing, 40 more for a win, 10 a sector), Warbond XP (100, 60, 20 a sector, doubled by the
   boost) and order progress from the match stats: caps, battPull, battIn, deploys, titans. */
// bonus: a share on top of Scrap and Warbond XP, from the Galactic War (urgent reinforcements +0.25, a Sundered world +0.25 Scrap). Rewards only, never combat.
export function matchEnd({ win = false, sectors = 0, stats = {}, now = Date.now(), bonus = 0, scrapBonus = 0 } = {}) { refreshOrders(now);
  const parts = [{ what: "Match finished", n: REWARD.finish }]; if (win) parts.push({ what: "Victory", n: REWARD.win }); if (sectors > 0) parts.push({ what: `${sectors} sector${sectors > 1 ? "s" : ""}`, n: sectors * REWARD.perSector });
  const base = parts.reduce((t, p) => t + p.n, 0); if (bonus + scrapBonus > 0) parts.push({ what: "War bonus", n: Math.round(base * (bonus + scrapBonus)) });
  const total = parts.reduce((t, p) => t + p.n, 0); META.scrap += total; META.matches++;
  const xp = addWbXP(Math.round((WB_XP.finish + (win ? WB_XP.win : 0) + sectors * WB_XP.perSector) * (1 + bonus)), now);
  const st = { ...stats, matches: 1, wins: win ? 1 : 0, sectors }, done = [];
  for (const o of META.orders.list) { if (o.done) continue; const t = orderTpl(o); o.prog = Math.min(t.goal, o.prog + (st[t.stat] || 0)); if (o.prog >= t.goal) { o.done = true; done.push(t.text); } }
  saveMeta(); return { parts, total, xp, done, boosted: boostOn(now) }; }
export const matchReward = (o) => matchEnd(o);
