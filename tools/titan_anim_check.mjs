// Titan arsenal animation check: serves the repo, drives tools/titan_anim_check.html (?tarsenal) in headless Chromium,
// runs each loadout through equip, three shots, Q, a reload and E, gates the arms (no joint turns more than 20 deg in a
// frame) and screenshots the beats.   node tools/titan_anim_check.mjs <outDir> [cls]
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import { createRequire } from "node:module";
const require = createRequire(process.env.PW_DIR ? process.env.PW_DIR + "/" : import.meta.url); const { chromium } = (() => { try { return require("playwright"); } catch (e) { return require("playwright-core"); } })();
const [OUT, ONLY] = process.argv.slice(2), ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1")), "..");
fs.mkdirSync(OUT, { recursive: true });
const MIME = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".glb": "model/gltf-binary", ".json": "application/json", ".png": "image/png" };
const srv = http.createServer((q, s) => { const f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0]));
  fs.readFile(f, (e, d) => { if (e) { s.writeHead(404); s.end(); return; } s.writeHead(200, { "content-type": MIME[path.extname(f)] || "application/octet-stream" }); s.end(d); }); }).listen(0);
const SETS = {
  light: [{ prim: "rail", q: "cluster", e: "phase" }, { prim: "flak", q: "arcwave", e: "vtol" }, { prim: "arcrep", q: "tether", e: "buckler" }],
  medium: [{ prim: "auto", q: "salvo", e: "vortex", kit: "coax" }, { prim: "tracker", q: "laser", e: "pwall" }, { prim: "splitter", q: "siphon", e: "sonar" }],
  heavy: [{ prim: "slag", q: "gas", e: "furnace" }, { prim: "vulcan", q: "power", e: "gunshield" }, { prim: "howitzer", q: "smokeb", e: "anchor" }] };
// the beats to look at (frame, label)
const BEATS = [[20, "equip"], [31, "shot"], [33, "kick"], [40, "recover"], [90, "Q"], [128, "reload grab"], [138, "part out"], [157, "fresh part"], [163, "seated"], [178, "back on"], [204, "E use"], [262, "E active"]];
const b = await chromium.launch({ executablePath: process.env.CHROME_EXE || undefined, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const p = await b.newPage({ viewport: { width: 520, height: 600 } });
p.on("pageerror", (e) => console.log("PAGEERR", e.message)); p.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") console.log("CONSOLE", m.text()); });
await p.goto(`http://localhost:${srv.address().port}/tools/titan_anim_check.html?tarsenal`); await p.waitForFunction(() => window.TAC_READY, null, { timeout: 90000 });
const report = {}; let fail = 0;
for (const cls of ONLY ? [ONLY] : ["light", "medium", "heavy"]) for (const lo of SETS[cls]) {
  const tag = `${cls}_${lo.prim}`, su = await p.evaluate(({ cls, lo }) => window.TAC.setup(cls, lo), { cls, lo });
  const shots = [];
  for (const [f, label] of BEATS) { await p.evaluate((f) => window.TAC.stepTo(f), f); await p.evaluate(() => window.TAC.shoot("34"));
    const file = path.join(OUT, `anim_${tag}_${String(f).padStart(3, "0")}.png`); await p.screenshot({ path: file }); shots.push([f, label, path.basename(file)]); }
  const r = await p.evaluate(() => window.TAC.stepTo(window.TAC.END));
  const ok = r.worst.deg <= 20; if (!ok) fail++;
  report[tag] = { lo, fitted: su.fitted, worst: r.worst, gate: ok ? "pass" : "FAIL", shots };
  console.log("GATE", tag, su.fitted ? "" : "NOT FITTED", ok ? "pass" : "FAIL", JSON.stringify(r.worst)); }
fs.writeFileSync(path.join(OUT, "anim_check.json"), JSON.stringify(report, null, 1));
await b.close(); srv.close(); process.exit(fail ? 1 : 0);
