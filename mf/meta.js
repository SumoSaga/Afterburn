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
];
export const FEATURED = { hero: "paint_brass", impulse: ["visor_mirror", "paint_night"] };
export const itemById = (id) => CATALOG.find((x) => x.id === id) || null;
export const itemsIn = (cat) => (cat === "featured" ? [FEATURED.hero, ...FEATURED.impulse].map(itemById).filter(Boolean) : CATALOG.filter((x) => x.cat === cat));

/* Scrap from a match (draft numbers in Progression and Retention): 60 for finishing, 40 more for a win, 10 a sector. */
export const REWARD = { finish: 60, win: 40, perSector: 10 };

// ---------- state ----------
const fresh = () => ({ v: 1, scrap: 0, robux: TEST_ROBUX, owned: {}, log: [], matches: 0, boostUntil: 0 });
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
export function canBuy(id) { const it = itemById(id), p = price(id); if (!it || !p) return { ok: false, why: "Not in the catalog." };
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
export function matchReward({ win = false, sectors = 0 } = {}) { const parts = [{ what: "Match finished", n: REWARD.finish }];
  if (win) parts.push({ what: "Victory", n: REWARD.win }); if (sectors > 0) parts.push({ what: `${sectors} sector${sectors > 1 ? "s" : ""}`, n: sectors * REWARD.perSector });
  const total = parts.reduce((t, p) => t + p.n, 0); META.scrap += total; META.matches++; saveMeta(); return { parts, total }; }
