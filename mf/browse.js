/* Afterburn: Server Browser, Community Maps, weekend mutators and the first-match guide (Prototype 111). Rules and data
   only, no screen code, so this file can become a Roblox ModuleScript.
   Design: vault 01 Design Docs/Galactic War (Server browser and community maps) and Progression and Retention (First match,
   Live-ops calendar), drafts from Hayden's Gemini session, 2026-12-02.
   The browser has no server, so the public server list is a seeded mock that turns over every ten minutes, and Community
   Maps ranks your own Field Editor library with made-up plays and upvotes. On Roblox: the server list is a MemoryStore
   sorted map (short TTL, cached reads per server) joined through TeleportService reserved servers; maps are ranked in an
   OrderedDataStore; every name passes text filtering. */
const hash = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const rng = (seed) => { let a = hash(seed); return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const pick = (R, a) => a[Math.floor(R() * a.length)];

// the weekend playlists from the live-ops calendar. Tags only for now: the rules for each come later, through Tuning (P).
export const MUTATORS = {
  ironrain: { name: "Iron Rain", desc: "Orbital strikes and mortars recharge far faster." },
  parkour: { name: "High-Velocity Parkour", desc: "Faster on foot, longer slides, a stronger double jump." },
  overdrive: { name: "Commander Overdrive", desc: "Command Points come in double; squads cost less." },
  analog: { name: "Hardcore Analog", desc: "No minimap or markers, more damage, no health regen." } };
const MK = Object.keys(MUTATORS);
// the weekend runs from Friday 18:00 to Monday 06:00 UTC; each weekend features the next mutator in turn
export function weekend(now = Date.now()) { const d = new Date(now), day = d.getUTCDay(), h = d.getUTCHours(), on = (day === 5 && h >= 18) || day === 6 || day === 0 || (day === 1 && h < 6);
  const week = Math.floor((now / 864e5 + 3) / 7), k = MK[week % MK.length], next = MK[(week + (on ? 1 : 0)) % MK.length];
  return { on, key: on ? k : next, ...MUTATORS[on ? k : next], seed: "highlands-" + (300 + (week % 600)) + "-sa" }; }   // and a Map of the Week seed

/* ---------- Server Browser (mock) ---------- */
const ADJ = ["Rusty", "Iron", "Late", "Cold", "Loud", "Red", "Quiet", "Broken", "Last", "Night"], NOUN = ["Lancers", "Foundry", "Convoy", "Outpost", "Hammers", "Relay", "Wardens", "Battery", "Ridge", "Drop"];
const HOSTS = ["kestrel_77", "Nomad Six", "PilotPip", "ash_runner", "HavenKid", "VulcanVee", "gridlock", "MarrowFox", "tin_soldier", "Juniper"];
const KINDS = [["city", "City"], ["colony", "Colony"], ["highlands", "Highlands"], ["works", "Works"], ["town", "Town"], ["airfield", "Airfield"], ["ship", "Ship"]], PL = [["", "Temperate"], ["frost", "Frost"], ["volcanic", "Volcanic"], ["jungle", "Jungle"], ["arid", "Arid"]];
export const SIZES = { s: ["1v1", 2], m: ["2v2", 4], l: ["3v3", 6] };
// a list that turns over every ten minutes, the same in every browser
export function servers(now = Date.now()) { const slot = Math.floor(now / 6e5), R = rng("srv:" + slot), n = 6 + Math.floor(R() * 4), out = [];
  for (let i = 0; i < n; i++) { const sz = pick(R, ["s", "m", "m", "l", "l"]), k = pick(R, KINDS), pl = k[0] === "ship" ? PL[0] : pick(R, PL), muts = R() < .45 ? [pick(R, MK)] : R() < .2 ? [pick(R, MK), pick(R, MK)] : [];
    const max = SIZES[sz][1], have = 1 + Math.floor(R() * max);
    out.push({ id: slot + "-" + i, name: `${pick(R, ADJ)} ${pick(R, NOUN)}`, host: pick(R, HOSTS), key: `${k[0]}-${100 + Math.floor(R() * 900)}-${sz}a${pl[0] ? "-" + pl[0] : ""}`, field: k[1] + (pl[0] ? " · " + pl[1] : ""), size: sz, players: have, max, muts: [...new Set(muts)], ping: 30 + Math.floor(R() * 140), side: R() < .5 ? "militia" : "machine", locked: R() < .15 }); }
  return out.sort((a, b) => (a.players >= a.max) - (b.players >= b.max) || a.ping - b.ping); }
export function filterServers(list, { size = "", mut = "", open = false } = {}) { return list.filter((s) => (!size || s.size === size) && (!mut || s.muts.includes(mut)) && (!open || (s.players < s.max && !s.locked))); }

/* ---------- Community Maps ---------- */
// a map can be published once it passes the editor's checks (objectives in order, at least one); the walk test itself runs in the editor
export const publishable = (m) => !!m && Array.isArray(m.pts) && m.pts.length > 0 && [...new Set(m.pts.map((p) => p.s))].sort().every((s, i) => s === i);
// your library, ranked as the Roblox board would rank it: upvotes first, then plays. The numbers are made up from the map's id.
export function community(lib, votes = {}) { return Object.values(lib || {}).map((m) => { const R = rng("map:" + m.id), plays = 20 + Math.floor(R() * 900), up = Math.floor(plays * (.05 + R() * .3)) + (votes[m.id] ? 1 : 0);
  return { id: m.id, name: m.name || "Untitled field", pts: (m.pts || []).length, sectors: new Set((m.pts || []).map((p) => p.s)).size, ok: publishable(m), plays, up, voted: !!votes[m.id], key: "custom-" + m.id + "-sa" }; }).sort((a, b) => b.ok - a.ok || b.up - a.up || b.plays - a.plays); }

/* ---------- First match ---------- */
// what a new pilot is told, and when (seconds into the match). Teach the loop, the rest later: control in 10 s, a first action by 30 s.
export const FIRST_MATCH = [
  [1.5, "Welcome, pilot. W A S D to move, the mouse to look. Left click fires."],
  [12, "Your squads are already moving. Stand in the lit point with them to take it."],
  [32, "Tab opens the battle map: send squads where you need them."],
  [60, "When your Titan meter fills, press V to call it down, then E beside it to climb in."],
  [95, "Take every sector, or run them out of tickets. Esc any time for settings."]];
// what opens after match one (soft: the player can open any of it early)
export const AFTER_FIRST = ["war", "browse"];
