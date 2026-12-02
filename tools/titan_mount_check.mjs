// Titan arsenal mount check: serves the repo + the arsenal exports, drives tools/titan_mount_check.html in headless
// Chromium, and saves one game-look screenshot per chassis and loadout plus the current kit for comparison.
//   node tools/titan_mount_check.mjs <exportsDir> <outDir> [metresPerStud]
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import { createRequire } from "node:module";
const require = createRequire(process.env.PW_DIR ? process.env.PW_DIR + "/" : import.meta.url); const { chromium } = (() => { try { return require("playwright"); } catch (e) { return require("playwright-core"); } })();
const [EXP, OUT, S = ".45"] = process.argv.slice(2), ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1")), "..");
fs.mkdirSync(OUT, { recursive: true });
const MIME = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".glb": "model/gltf-binary", ".json": "application/json", ".png": "image/png", ".mp3": "audio/mpeg", ".wav": "audio/wav" };
const srv = http.createServer((q, s) => { const u = decodeURIComponent(q.url.split("?")[0]); const f = u.startsWith("/items/") ? path.join(EXP, u.slice(7)) : path.join(ROOT, u);
  fs.readFile(f, (e, d) => { if (e) { s.writeHead(404); s.end(); return; } s.writeHead(200, { "content-type": MIME[path.extname(f)] || "application/octet-stream" }); s.end(d); }); }).listen(0);
const port = srv.address().port;
const SETS = {
  light: [{ prim: "rail", q: "cluster", e: "phase", em: "arm" }, { prim: "flak", q: "arcwave", e: "vtol", em: "back" }, { prim: "arcrep", q: "tether", e: "buckler", em: "arm" }],
  medium: [{ prim: "auto", q: "salvo", e: "vortex", em: "arm", kit: "coax" }, { prim: "tracker", q: "laser", e: "pwall", em: "arm" }, { prim: "splitter", q: "siphon", e: "sonar", em: "arm" }],
  heavy: [{ prim: "slag", q: "gas", e: "furnace", em: "arm" }, { prim: "vulcan", q: "power", e: "gunshield", em: "gun" }, { prim: "howitzer", q: "smokeb", e: "anchor", em: "legs", blade: true }] };
const CUR = { light: { prim: "rail", q: "cluster", e: "phase", x: "overclock", kit: "turbo" }, medium: { prim: "auto", q: "salvo", e: "vortex", x: "upgrade", kit: "coax" }, heavy: { prim: "vulcan", q: "gas", e: "gunshield", x: "smart", kit: "smoke" } };
const b = await chromium.launch({ executablePath: process.env.CHROME_EXE || undefined, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const p = await b.newPage({ viewport: { width: 720, height: 820 } });
p.on("pageerror", (e) => console.log("PAGEERR", e.message)); p.on("console", (m) => { if (m.type() === "error") console.log("CONSOLE", m.text()); });
await p.goto(`http://localhost:${port}/tools/titan_mount_check.html?s=${S}`); await p.waitForFunction(() => window.TMC_READY, null, { timeout: 60000 });
const shots = {};
for (const cls of ["light", "medium", "heavy"]) {
  const runs = [{ tag: "current", lo: CUR[cls], current: true }, ...SETS[cls].map((lo, i) => ({ tag: "new" + i, lo, current: false }))];
  for (const run of runs) for (const view of ["34", "side"]) {
    const info = await p.evaluate(async ({ cls, run, view }) => { const T = window.TMC, { THREE, scene, cam } = T;
      for (const o of [...scene.children]) { if (o.userData.tmc) o.removeFromParent(); else if (!o.isLight && o !== window._ground) o.visible = false; }
      if (!window._ground) { const g = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2), new THREE.MeshToonMaterial({ color: "#6f6656" })); g.receiveShadow = true; scene.add(g); window._ground = g; }
      const L = run.lo, { r, info } = await T.build(cls, L, { current: run.current, emount: L.em, blade: !!L.blade });
      if (L.blade && !run.current) { /* hilt over the right shoulder, on the back plate */ }
      r.root.userData.tmc = true; r.root.position.set(0, 0, 0); scene.add(r.root); r.pose(.016, {}); r.root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(r.root), c = box.getCenter(new THREE.Vector3()), h = box.max.y - box.min.y;
      const dir = view === "side" ? new THREE.Vector3(1, .08, 0) : new THREE.Vector3(.75, .3, -1); dir.normalize();
      cam.fov = 30; cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); const dist = h * 2.15;
      cam.position.copy(c).addScaledVector(dir, dist); cam.lookAt(c); cam.updateMatrixWorld(); window._dbg = { c: c.toArray(), h, cam: cam.position.toArray(), n: scene.children.length };
      for (let i = 0; i < 4; i++) T.render(i * .1, .1); await new Promise((res) => requestAnimationFrame(res)); T.render(.5, .1);
      info.height_m = h / T.U; info.dbg = window._dbg; return info; }, { cls, run, view });
    const f = path.join(OUT, `onbody_${cls}_${run.tag}_${view}.png`); await p.screenshot({ path: f }); shots[`${cls}_${run.tag}_${view}`] = f; if (view === "34") shots[`${cls}_${run.tag}_info`] = info;
    console.log("SHOT", cls, run.tag, view, info.height_m.toFixed(2), JSON.stringify(info.dbg));
  }
}
fs.writeFileSync(path.join(OUT, "onbody.json"), JSON.stringify(shots, null, 1));
await b.close(); srv.close();
