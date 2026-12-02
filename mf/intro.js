/* Afterburn: the opening intro (Prototype 116). It plays over the menu on every launch while the game loads:
   a black screen; a pilot sprints in from the left and the AFTERBURN letters light up as they pass; halfway through the
   word they drop into a slide, then jump off the end of the N, all the while leaving a red glowing trail that curves
   down into the slide and up into the jump. At the top of the jump the pilot bursts into a red star flare that shines
   back across the word. A Titan drop capsule then falls from the top of the screen through the middle, in front of
   the word, trailing fire and cutting the screen in two. The two halves slide apart, left and right, to show the menu.
   Esc or Space skips straight to the split. Settings > Display can turn it off or replay it (saved in "ab-intro").
   Plain 2D canvas with no imports beyond mf/logo.js, so it starts before three.js and the game modules have loaded.
   The pilot is a back-lit silhouette posed from the same numbers as mf/figure.js (run, slide, tucked jump). */
import { layout, tracePath, CAP, route, ROUTE, BURST_T, wordmarkSVG } from "./logo.js";

const KEY = "ab-intro", M2U = 5;   // M2U: cap units per metre of pilot (hip .95 m = 4.75 units; the pilot stands about 0.9 of the letters, feet a little below them)
const pxSize = () => { try { return JSON.parse(localStorage.getItem("mf-fps-cfg3") || "{}").px || 3; } catch (e) { return 3; } };   // the game's pixel size
const POST = new Uint8Array(256).map((_, v) => Math.round(Math.round(v / 255 * 11) / 11 * 255));   // 12 steps a channel
const store = { get: () => { try { return localStorage.getItem(KEY); } catch (e) { return null; } }, set: (v) => { try { localStorage.setItem(KEY, v); } catch (e) { } } };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, k) => a + (b - a) * k, sm = (k) => (k = clamp(k, 0, 1), k * k * (3 - 2 * k));
const canvas = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };

// the look of the finished word for each logo option (A Burn Line, B Field Stencil, C Drop Seam). Hayden picked C with
// the pilot's trail and star kept as part of the logo (2026-12-02); A and B stay for the preview page.
const LOOKS = {
  A: { skew: true, keepTrail: true, keepStar: true, fill: (x, oy, s) => grad(x, oy, s, ["#fbf8f2", "#d9d3c8", "#9d978d"]), edge: "#140c0a" },
  B: { skew: false, stencil: true, fill: (x, oy, s) => grad(x, oy, s, ["#d6c79e", "#c8b98f", "#a99a70"]), edge: null },
  C: { skew: true, split: true, keepTrail: true, keepStar: true, fill: (x, oy, s) => grad(x, oy, s, ["#fbf8f2", "#d9d3c8", "#a8a298"]), fill2: (x, oy, s) => grad(x, oy, s, ["#ffb070", "#f06a34", "#d42a16"]), edge: "#140c0a" } };
function grad(x, oy, s, cols) { const g = x.createLinearGradient(0, oy, 0, oy + CAP * s); cols.forEach((c, i) => g.addColorStop(i / (cols.length - 1), c)); return g; }

// a glowing line: wide dim red, a red body, a hot core
function trail(x, pts, w, a) { if (pts.length < 2 || a <= 0) return; x.save(); x.globalCompositeOperation = "lighter"; x.lineCap = x.lineJoin = "round";
  for (const [lw, c, al] of [[w * 5, "#ff1a0a", .12], [w * 2.4, "#ff2a14", .35], [w, "#ff5a2a", .9], [w * .35, "#ffe0c8", 1]]) { x.globalAlpha = al * a; x.strokeStyle = c; x.lineWidth = lw; x.beginPath(); pts.forEach(([px, py], i) => i ? x.lineTo(px, py) : x.moveTo(px, py)); x.stroke(); }
  x.restore(); }
// a four-point star flare with a long horizontal streak of half-length len
function star(x, px, py, r, len, a) { if (a <= 0) return; x.save(); x.globalCompositeOperation = "lighter"; x.globalAlpha = clamp(a, 0, 1);
  let g = x.createRadialGradient(px, py, 0, px, py, r * .55); g.addColorStop(0, "#fff"); g.addColorStop(.25, "#ffd0b0"); g.addColorStop(1, "rgba(255,40,20,0)"); x.fillStyle = g; x.beginPath(); x.arc(px, py, r * .55, 0, 7); x.fill();
  for (const [w, h] of [[Math.max(len, r * 2.2), r * .06], [r * .06, r * 1.2]]) { g = x.createRadialGradient(px, py, 0, px, py, Math.max(w, h)); g.addColorStop(0, "#fff"); g.addColorStop(.12, "#ff6a40"); g.addColorStop(1, "rgba(255,30,10,0)"); x.fillStyle = g; x.beginPath(); x.ellipse(px, py, w, h, 0, 0, 7); x.fill(); }
  x.restore(); }

// the pilot's pose for a moment on the route: limb angles in radians (forward is +), hip drop in metres (down is +)
// The sprint is keyed like a hand-animated run cycle (contact, load, push-off, heel kick, knee drive, reach), played
// through a smooth loop; the hips ride on whichever foot is lower, so the planted foot stays on the ground.
const RUN_KEYS = [[0, .45, .12, .05], [.12, .12, .4, -.05], [.3, -.6, .2, .45], [.45, -.35, 1.7, .3], [.62, .55, 2.05, -.1], [.8, .95, 1.15, -.25], [.92, .7, .35, -.1]];
function runLeg(ph) { ph = ((ph % 1) + 1) % 1; const K = RUN_KEYS, n = K.length; let i = n - 1; for (let j = 0; j < n; j++) if (K[j][0] <= ph) i = j;
  const P = (j) => { const a = K[((j % n) + n) % n], wrap = Math.floor(j / n); return [a[0] + wrap, a[1], a[2], a[3]]; }, p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2), u = (ph - p1[0]) / (p2[0] - p1[0]);
  const cr = (a, b, c, d) => .5 * (2 * b + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (-a + 3 * b - 3 * c + d) * u * u * u);   // Catmull-Rom
  return [1, 2, 3].map((q) => cr(p0[q], p1[q], p2[q], p3[q])); }
const depth = ([th, kn]) => .42 * Math.cos(th) + .42 * Math.cos(th - kn) + .07;   // how far below the hip a leg's sole reaches
const easeBack = (k, o = 1.6) => (k = clamp(k, 0, 1), 1 + (o + 1) * (k - 1) ** 3 + o * (k - 1) ** 2);   // overshoots, then settles
function poseAt(r, time, since, rt) {
  const ph = time * 1.75, legs = [runLeg(ph), runLeg(ph + .5)], bob = Math.sin(ph * 4 * Math.PI);
  const air = .035 * Math.max(0, Math.sin((ph * 2 % 1 - .22) / .3 * Math.PI)) * ((ph * 2 % 1) > .22 && (ph * 2 % 1) < .52 ? 1 : 0);   // the flight between strides
  const run = { legs, lean: .36 + .05 * bob, drop: Math.min(.09, .95 - Math.max(depth(legs[0]), depth(legs[1]))) - air, gun: .55 + .09 * bob, thrust: 0 };
  // a gather step just before the slide: dip and lean in
  if (r.mode === "run") { const pre = sm(1 - (-rt) / .14); if (pre > 0) { run.drop += .1 * pre; run.lean += .12 * pre; } return run; }
  // a real slide: hips a hand's width off the ground, the lead leg straight out with the heel on the ground and the toe up,
  // the other leg folded under with the shin flat, the body leaned back
  const slide = { legs: [[1.27, 0, -.45], [1.1, 2.55, .3]], lean: -.6, drop: 0, gun: .2, thrust: 0 };
  if (r.mode === "slide") { const k = easeBack(since / .16), P = mix(run, slide, sm(since / .1)); P.legs[0][0] = lerp(run.legs[0][0], slide.legs[0][0], k); P.lean = lerp(run.lean, slide.lean, easeBack(since / .2, 2.2));
      P.drop += (Math.sin(time * 90) * .006 + Math.sin(time * 57) * .004) * (since > .12 ? 1 : 0);   // judder on the ground
      const load = sm((since - (ROUTE.slideT - .14)) / .14); if (load > 0) { P.lean = lerp(P.lean, .3, load); P.legs[1] = [lerp(P.legs[1][0], 1.0, load), lerp(P.legs[1][1], 1.9, load), 0]; P.drop += .04 * load; }   // gather to spring
      return P; }
  // the jump: legs drive straight first (the push), then snap into a tuck as the thrusters light
  const push = { legs: [[-.1, .15, .5], [-.25, .3, .5]], lean: .3, drop: 0, gun: .4, thrust: .6 }, tuck = { legs: [[1.2, 1.85, -.2], [.85, 1.5, -.1]], lean: .1, drop: 0, gun: .15, thrust: 1 };
  if (since < .09) return mix(slide, push, sm(since / .09));
  return mix(push, tuck, easeBack((since - .09) / .18, 1.2)); }
function mix(a, b, k) { return { legs: a.legs.map((l, i) => [lerp(l[0], b.legs[i][0], k), lerp(l[1], b.legs[i][1], k), lerp(l[2] || 0, b.legs[i][2] || 0, k)]), lean: lerp(a.lean, b.lean, k), drop: lerp(a.drop, b.drop, k), gun: lerp(a.gun, b.gun, k), thrust: lerp(a.thrust, b.thrust, k) }; }

// two-bone reach: the elbow for a shoulder S reaching T with bone lengths a and b, bending downward
function reach(S, T, a, b) { const dx = T[0] - S[0], dy = T[1] - S[1], d = clamp(Math.hypot(dx, dy), .01, a + b - .001), ang = Math.atan2(dy, dx), A = Math.acos(clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1));
  return [S[0] + Math.cos(ang + A) * a, S[1] + Math.sin(ang + A) * a]; }

// draw the pilot side-on facing right, hip at (hx, hy) in pixels, k pixels per metre; returns the pack nozzle point
function drawPilot(x, hx, hy, k, P, col, pix) {
  const down = (a) => [Math.sin(a), Math.cos(a)], at = (p, a, l) => { const d = down(a); return [p[0] + d[0] * l * k, p[1] + d[1] * l * k]; };
  const hip = [hx, hy + P.drop * k], up = [Math.sin(P.lean), -Math.cos(P.lean)], fw = [Math.cos(P.lean), Math.sin(P.lean)];
  const T = (p, u, f) => [p[0] + (up[0] * u + fw[0] * f) * k, p[1] + (up[1] * u + fw[1] * f) * k];
  const neck = T(hip, .52, 0), sh = T(hip, .46, .02), head = T(hip, .7, .03);
  const seg = (a, b, w) => { x.lineWidth = w * k; x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); x.stroke(); };
  const leg = ([th, kn, an = 0]) => { const knee = at(hip, th, .42), ank = at(knee, th - kn, .42); seg(hip, knee, .22); seg(knee, ank, .17); x.beginPath(); x.arc(knee[0], knee[1], .105 * k, 0, 7); x.fill();
    const fa = th - kn + Math.PI / 2 - .1 - an, toe = at(ank, fa, .24), heel = at(ank, fa, -.07); seg(heel, toe, .14); };
  // the rifle: held across the chest, muzzle low while running, up in the slide
  const ga = P.lean + P.gun, gd = [Math.cos(ga), Math.sin(ga)], stock = T(hip, .36, .1), G = (l) => [stock[0] + gd[0] * l * k, stock[1] + gd[1] * l * k];
  x.save(); x.fillStyle = x.strokeStyle = col || "#050404"; x.lineCap = "round"; x.lineJoin = "round";
  // far side first, a touch lighter so the near limbs read over them
  x.fillStyle = x.strokeStyle = col || (pix ? "#4a1a12" : "#1c0f0c"); leg(P.legs[1]); const shF = T(hip, .46, -.03), gripF = G(.5), elF = reach(shF, gripF, .29 * k, .27 * k); seg(shF, elF, .13); seg(elF, gripF, .11); x.fillStyle = x.strokeStyle = col || "#050404";
  // torso and plate carrier
  x.beginPath(); for (const [u, f] of [[-.06, -.16], [-.06, .15], [.28, .21], [.5, .17], [.54, -.15], [.3, -.19]]) { const p = T(hip, u, f); x.lineTo(p[0], p[1]); } x.closePath(); x.fill();
  // jump pack with two nozzles on the back
  x.beginPath(); for (const [u, f] of [[.08, -.16], [.5, -.16], [.52, -.36], [.12, -.38]]) { const p = T(hip, u, f); x.lineTo(p[0], p[1]); } x.closePath(); x.fill();
  const noz = T(hip, .06, -.28); x.beginPath(); x.arc(noz[0], noz[1], .08 * k, 0, 7); x.fill();
  // helmet with a visor lip
  x.beginPath(); x.arc(head[0], head[1], .175 * k, 0, 7); x.fill(); const lip = T(hip, .69, .2); seg(T(hip, .74, .08), lip, .08); seg(neck, head, .13);
  leg(P.legs[0]);
  // rifle, then the near arm over it
  seg(stock, G(.62), .1); seg(G(.6), G(.92), .05); const mag = G(.34); seg(mag, [mag[0] - gd[1] * .16 * k, mag[1] + gd[0] * .16 * k], .08);
  const gripN = G(.22), elN = reach(sh, gripN, .29 * k, .27 * k); seg(sh, elN, .15); seg(elN, gripN, .12);
  x.restore();
  return { noz, visor: T(hip, .7, .17), dir: [-up[0] * .6 - fw[0] * .8, -up[1] * .6 - fw[1] * .8] }; }

// the drop capsule, nose down at (cx, cy) (its nose tip), w wide and h tall: a blocky armoured pod with fins and a hot nose
function drawCapsule(x, cx, cy, w, h, t) {
  x.save(); const top = cy - h;
  // fire trail above it
  x.globalCompositeOperation = "lighter";
  for (let i = 0; i < 3; i++) { const pw = w * [2.1, 1.35, .7][i], col = [["rgba(255,40,10,.0)", "rgba(255,60,20,.35)"], ["rgba(255,90,20,0)", "rgba(255,140,40,.6)"], ["rgba(255,200,120,0)", "rgba(255,245,220,.95)"]][i];
    const len = h * [6, 4.2, 2.2][i] * (1 + .08 * Math.sin(t * 40 + i)); const g = x.createLinearGradient(0, top - len, 0, top + h * .2); g.addColorStop(0, col[0]); g.addColorStop(1, col[1]); x.fillStyle = g;
    x.beginPath(); x.moveTo(cx - pw * .5, top + h * .15); for (let j = 0; j <= 12; j++) { const v = j / 12, wob = Math.sin(t * 50 + j * 1.7 + i) * w * .12 * v; x.lineTo(cx - pw * .5 * (1 - v * .7) + wob, top - len * v); }
    for (let j = 12; j >= 0; j--) { const v = j / 12, wob = Math.sin(t * 47 + j * 2.1 + i) * w * .12 * v; x.lineTo(cx + pw * .5 * (1 - v * .7) + wob, top - len * v); } x.closePath(); x.fill(); }
  // the glow it throws on everything
  let g = x.createRadialGradient(cx, cy - h * .5, 0, cx, cy - h * .5, h * 2.2); g.addColorStop(0, "rgba(255,120,40,.45)"); g.addColorStop(1, "rgba(255,60,20,0)"); x.fillStyle = g; x.fillRect(cx - h * 2.2, cy - h * 2.7, h * 4.4, h * 4.4);
  x.globalCompositeOperation = "source-over";
  // fins near the top
  x.fillStyle = "#1d1712"; for (const sd of [-1, 1]) { x.beginPath(); x.moveTo(cx + sd * w * .5, top + h * .05); x.lineTo(cx + sd * w * .78, top - h * .06); x.lineTo(cx + sd * w * .78, top + h * .22); x.lineTo(cx + sd * w * .5, top + h * .34); x.fill(); }
  // body: a box with a chamfered nose
  const n = h * .2; x.beginPath(); x.moveTo(cx - w * .5, top); x.lineTo(cx + w * .5, top); x.lineTo(cx + w * .5, cy - n); x.lineTo(cx + w * .22, cy); x.lineTo(cx - w * .22, cy); x.lineTo(cx - w * .5, cy - n); x.closePath();
  g = x.createLinearGradient(cx - w * .5, 0, cx + w * .5, 0); g.addColorStop(0, "#2a221b"); g.addColorStop(.45, "#4a3c2e"); g.addColorStop(1, "#1a1510"); x.fillStyle = g; x.fill();
  // panel lines and a hazard band
  x.strokeStyle = "rgba(0,0,0,.6)"; x.lineWidth = Math.max(1, w * .03); for (const v of [.3, .55]) { x.beginPath(); x.moveTo(cx - w * .5, top + h * v); x.lineTo(cx + w * .5, top + h * v); x.stroke(); }
  x.beginPath(); x.moveTo(cx, top); x.lineTo(cx, cy - n); x.stroke(); x.fillStyle = "#c4501e"; x.fillRect(cx - w * .5, top + h * .08, w, h * .06);
  // the heat on its nose
  x.globalCompositeOperation = "lighter"; g = x.createLinearGradient(0, cy - n * 2.2, 0, cy); g.addColorStop(0, "rgba(255,80,20,0)"); g.addColorStop(.6, "rgba(255,120,40,.75)"); g.addColorStop(1, "rgba(255,240,200,1)"); x.fillStyle = g;
  x.beginPath(); x.moveTo(cx - w * .5, cy - n * 2.2); x.lineTo(cx + w * .5, cy - n * 2.2); x.lineTo(cx + w * .5, cy - n); x.lineTo(cx + w * .22, cy); x.lineTo(cx - w * .22, cy); x.lineTo(cx - w * .5, cy - n); x.fill();
  g = x.createRadialGradient(cx, cy, 0, cx, cy, w * .9); g.addColorStop(0, "rgba(255,250,230,.9)"); g.addColorStop(1, "rgba(255,120,40,0)"); x.fillStyle = g; x.beginPath(); x.ellipse(cx, cy + w * .05, w * .9, w * .45, 0, 0, 7); x.fill();
  x.restore(); }

export function playIntro(opts = {}) {
  let el = document.getElementById("intro"); if (!el) { el = document.createElement("div"); el.id = "intro"; document.body.appendChild(el); }
  el.style.cssText = "position:fixed;inset:0;z-index:2147483000;background:transparent;cursor:none"; el.innerHTML = "";
  const look = LOOKS[opts.logo] || LOOKS[window.AB_LOGO] || LOOKS.C, cv = canvas(1, 1), ctx = cv.getContext("2d"); cv.style.cssText = "position:absolute;inset:0;width:100%;height:100%"; el.appendChild(cv);
  const reduce = matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const pixel = opts.pixel !== undefined ? opts.pixel : window.AB_INTRO_PIXEL !== undefined ? window.AB_INTRO_PIXEL : true;
  let trailPts = null, sprite = null, SB = 1, Pl, Plx, B = 1, Pc, Pcx, W, H, D, s, ox, oy, wordW, S, Sx, Lo, Hi, Mk, Mx, sparks = [], embers = [];
  const { glyphs, width } = layout(); wordW = width;
  function size() { D = Math.min(2, devicePixelRatio || 1); W = Math.round(innerWidth * D); H = Math.round(innerHeight * D); cv.width = W; cv.height = H;
    s = Math.min(W * .76 / (width + 4), H * .16 / CAP); ox = (W - (width + 2) * s) / 2; oy = H * .5 - CAP * s * .5;
    S = canvas(W, H); Sx = S.getContext("2d");
    // the pixel look: the scene is shrunk to blocks the size of the game's own pixel filter (Settings > Display > pixel size), with its colours stepped like pixel art, then drawn back up hard-edged
    B = pixel ? Math.max(2, Math.round(pxSize() * 2 * D)) : 1;   /* twice the game's pixel: the intro is a full-screen title, and at 1x the blocks barely show */ Pc = canvas(Math.ceil(W / B), Math.ceil(H / B)); Pcx = Pc.getContext("2d"); Pcx.imageSmoothingEnabled = true; SB = Math.max(1, Math.round(B / 2)); Pl = canvas(Math.ceil(W / SB), Math.ceil(H / SB)); Plx = Pl.getContext("2d", { willReadFrequently: true }); Mk = canvas(W, H); Mx = Mk.getContext("2d");
    // the word twice: dark steel lit red from behind (as it is revealed), and finished (after the flare)
    const sk = look.skew ? undefined : 0;
    Lo = canvas(W, H); let x = Lo.getContext("2d"); x.beginPath(); tracePath(x, glyphs, ox, oy, s, sk); let g = x.createLinearGradient(0, oy, 0, oy + CAP * s); g.addColorStop(0, "#4a2f2a"); g.addColorStop(1, "#140b0a"); x.fillStyle = g; x.fill("evenodd");
    x.lineWidth = s * .12; x.strokeStyle = "rgba(255,80,50,.55)"; x.stroke();
    Hi = canvas(W, H); x = Hi.getContext("2d");
    if (look.split) { for (const [i0, i1, f] of [[0, 5, look.fill], [5, 9, look.fill2]]) { x.beginPath(); tracePath(x, glyphs.slice(i0, i1), ox, oy, s, sk); x.fillStyle = f(x, oy, s); x.fill("evenodd"); if (look.edge) { x.lineWidth = s * .18; x.strokeStyle = look.edge; x.stroke(); } } }
    else { x.beginPath(); tracePath(x, glyphs, ox, oy, s, sk); x.fillStyle = look.fill(x, oy, s); x.fill("evenodd"); if (look.edge) { x.lineWidth = s * .18; x.strokeStyle = look.edge; x.stroke(); } }
    if (look.stencil) { x.globalCompositeOperation = "destination-out"; for (const g2 of glyphs) if ("AERB".includes(g2.ch)) x.fillRect(ox + (g2.x + g2.w * .5 - .22) * s, oy - 2, s * .44, CAP * s + 4); }
    if (look.split) { x.globalCompositeOperation = "destination-out"; x.fillRect(W / 2 - s * .18, 0, s * .36, H); }
  }
  size(); addEventListener("resize", size);
  const U = (u) => ox + u * s, V = (v) => oy + v * s;
  // timeline (seconds): the run starts just off the left edge; everything after follows from the route
  const xStart = -(ox / s) - 4, rt0 = (xStart - ROUTE.slideX) / ROUTE.v, T_RUN = .35, T_BURST = T_RUN + (BURST_T - rt0);
  const T_CAP = T_BURST + 1.25, CAP_DUR = .6, T_OPEN = T_CAP + CAP_DUR + .45; let OPEN_DUR = .85;
  let t0 = performance.now(), last = 0, done = false, raf = 0, held = null;   // held: a frozen time, for stills of the intro
  const now = () => held !== null ? held : (performance.now() - t0) / 1000;
  const skip = () => { const t = now(); if (t < T_OPEN - .05) { t0 = performance.now() - (T_OPEN - .05) * 1000; OPEN_DUR = .5; } };
  const onKey = (e) => { if (e.code === "Escape" || e.code === "Space" || e.key === " ") { e.preventDefault(); e.stopImmediatePropagation(); skip(); } };
  addEventListener("keydown", onKey, true); addEventListener("keyup", onKey, true);
  if (reduce) skip();
  function finish() { if (done) return; done = true; cancelAnimationFrame(raf); removeEventListener("keydown", onKey, true); removeEventListener("keyup", onKey, true); removeEventListener("resize", size); el.remove(); dispatchEvent(new Event("ab-intro-done")); if (opts.onDone) opts.onDone(); }


  // The pilot in the pixel look: drawn as a sprite at the game's own pixel size (half the intro's blocks, so it keeps its shape) with hard edges (no blur, no banded glow),
  // far limbs a shade lighter than near ones, a one-block red rim all round, and a bright visor pixel.
  function pixelSprite({ hx, hy, k, P, ghosts }) {
    Plx.setTransform(1, 0, 0, 1, 0, 0); Plx.clearRect(0, 0, Pl.width, Pl.height); Plx.setTransform(1 / SB, 0, 0, 1 / SB, 0, 0);
    const out = drawPilot(Plx, hx, hy, k, P, null, true);
    const r = Math.ceil(k * 2.2 / SB), cx = Math.round(hx / SB), cy = Math.round(hy / SB), x0 = clamp(cx - r * 2, 0, Pl.width - 1), y0 = clamp(cy - r * 2, 0, Pl.height - 1), w = clamp(r * 3, 1, Pl.width - x0), h = clamp(r * 3, 1, Pl.height - y0);
    const im = Plx.getImageData(x0, y0, w, h), d = im.data, on = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) { if (d[i * 4 + 3] > 110) { on[i] = 1; d[i * 4 + 3] = 255; } else d[i * 4 + 3] = 0; }
    for (let y = 0; y < h; y++) for (let x2 = 0; x2 < w; x2++) { const i = y * w + x2; if (on[i]) continue;
      if ((x2 > 0 && on[i - 1]) || (x2 < w - 1 && on[i + 1]) || (y > 0 && on[i - w]) || (y < h - 1 && on[i + w])) { const back = x2 > 0 && on[i - 1] ? 0 : 1; d[i * 4] = 255; d[i * 4 + 1] = back ? 70 : 120; d[i * 4 + 2] = back ? 36 : 70; d[i * 4 + 3] = 255; } }
    const vx = Math.round(out.visor[0] / SB) - x0, vy = Math.round(out.visor[1] / SB) - y0; for (const [a, b2, c] of [[0, 0, [255, 236, 210]], [1, 0, [255, 150, 110]], [-1, 0, [255, 90, 50]]]) { const i = ((vy + b2) * w + vx + a) * 4; if (i >= 0 && i < d.length) { d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255; } }
    Plx.setTransform(1, 0, 0, 1, 0, 0); Plx.clearRect(0, 0, Pl.width, Pl.height); Plx.putImageData(im, x0, y0); }

  // The trail in the pixel look: one solid orange-red line with a darker rim, drawn after the colours are stepped,
  // so it keeps the same colour from end to end instead of breaking into bands
  function flatTrail(pts, a) { Pcx.save(); Pcx.setTransform(1 / B, 0, 0, 1 / B, 0, 0); Pcx.lineCap = Pcx.lineJoin = "round"; Pcx.globalAlpha = clamp(a, 0, 1);
    for (const [lw, c] of [[s * 1.15, "#7a1a0e"], [s * .6, "#ff4a24"]]) { Pcx.strokeStyle = c; Pcx.lineWidth = Math.max(lw, B * (c === "#ff4a24" ? 1 : 2)); Pcx.beginPath(); pts.forEach(([px, py], i) => i ? Pcx.lineTo(px, py) : Pcx.moveTo(px, py)); Pcx.stroke(); }
    Pcx.restore(); }
  function frame() {
    if (done) return; raf = requestAnimationFrame(frame);
    const t = now(); if (held !== null && t === last) return; sprite = null; const dt = clamp(t - last, 0, .05); last = t; const x = Sx;
    x.globalCompositeOperation = "source-over"; x.globalAlpha = 1; x.fillStyle = "#020102"; x.fillRect(0, 0, W, H);
    const rt = rt0 + (t - T_RUN), alive = t >= T_RUN && t < T_BURST, R = route(Math.min(rt, BURST_T)), burstK = t - T_BURST;
    // faint red haze around the pilot (not in the pixel look, where the stepped colours turn it into a hard disc)
    if (alive && B <= 1) { const g = x.createRadialGradient(U(R.x), V(R.y), 0, U(R.x), V(R.y), s * 18); g.addColorStop(0, "rgba(120,15,8,.35)"); g.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = g; x.fillRect(0, 0, W, H); }
    // the trail: sampled along the route from the start to now
    const trailA = t < T_RUN ? 0 : burstK < 0 ? 1 : look.keepTrail ? lerp(1, .9, sm(burstK)) : 1 - sm(burstK / .9);
    trailPts = null; if (trailA > 0) { const pts = [], end = Math.min(rt, BURST_T); for (let q = rt0; q <= end; q += 1 / 120) { const p = route(q); pts.push([U(p.x), V(p.y)]); } const p = route(end); pts.push([U(p.x), V(p.y)]); if (B > 1) trailPts = [pts, trailA]; else trail(x, pts, s * .55, trailA); }
    // the word, revealed as the pilot passes
    const revealU = t < T_RUN ? -99 : burstK >= 0 ? wordW + 20 : R.x - 1;
    const litU = burstK < 0 ? wordW + 20 : lerp(route(BURST_T).x + 2, -6, sm(burstK / .6));
    const layer = (img, x0, x1, hot) => { Mx.globalCompositeOperation = "source-over"; Mx.clearRect(0, 0, W, H); const g = Mx.createLinearGradient(x0, 0, x1, 0); g.addColorStop(0, "rgba(0,0,0,1)"); g.addColorStop(1, "rgba(0,0,0,0)");
      Mx.fillStyle = g; Mx.fillRect(0, 0, W, H); Mx.globalCompositeOperation = "source-in"; Mx.drawImage(img, 0, 0);
      if (hot) { Mx.globalCompositeOperation = "source-atop"; const h = Mx.createLinearGradient(x1 + (x0 - x1) * 1.6, 0, x1, 0); h.addColorStop(0, "rgba(255,60,30,0)"); h.addColorStop(.8, hot); h.addColorStop(1, "rgba(255,60,30,0)"); Mx.fillStyle = h; Mx.fillRect(0, 0, W, H); }
      x.drawImage(Mk, 0, 0); };
    const loA = burstK < 0 ? 1 : 1 - sm((burstK - .4) / .5);   // the dark letters go once the lit ones are over them
    if (revealU > -50 && loA > 0) { x.globalAlpha = loA; layer(Lo, U(revealU - 7), U(revealU), burstK < 0 ? "rgba(255,90,40,.85)" : null); x.globalAlpha = 1; }
    if (burstK >= 0) { Mx.globalCompositeOperation = "source-over"; Mx.clearRect(0, 0, W, H); const L0 = U(litU), g = Mx.createLinearGradient(L0, 0, L0 + s * 4, 0); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,1)"); Mx.fillStyle = g; Mx.fillRect(0, 0, W, H);
      Mx.globalCompositeOperation = "source-in"; Mx.drawImage(Hi, 0, 0); Mx.globalCompositeOperation = "source-atop"; const over = 1 - sm((burstK - .3) / 1.2); if (over > 0) { const h = Mx.createLinearGradient(L0, 0, L0 + s * 14, 0); h.addColorStop(0, `rgba(255,235,215,${.95 * over})`); h.addColorStop(1, `rgba(255,120,80,${.25 * over})`); Mx.fillStyle = h; Mx.fillRect(0, 0, W, H); }
      x.drawImage(Mk, 0, 0); }
    // the pilot, back-lit by their own trail
    if (alive) { const since = R.mode === "slide" ? rt : R.mode === "jump" ? rt - ROUTE.slideT : 0, P = poseAt(R, t, since, rt), k = s * M2U, hx = U(R.x), hy = V(R.y);
      if (P.thrust > 0) { x.save(); x.globalCompositeOperation = "lighter"; const fl = s * (2.4 + Math.sin(t * 60) * .3) * P.thrust, nx = hx - .3 * k, ny = hy - .1 * k, g = x.createRadialGradient(nx, ny, 0, nx, ny, fl); g.addColorStop(0, "rgba(255,240,210,.95)"); g.addColorStop(.3, "rgba(255,90,40,.7)"); g.addColorStop(1, "rgba(255,30,10,0)"); x.fillStyle = g; x.beginPath(); x.ellipse(nx - fl * .3, ny + fl * .5, fl * .45, fl, .5, 0, 7); x.fill(); x.restore(); }
      // afterimages: the last few hundredths of a second, smeared in red behind them
      const sinceAt = (q) => q < 0 ? 0 : q < ROUTE.slideT ? q : q - ROUTE.slideT;
      const ghosts = []; for (const [lag, a] of [[.06, .22], [.03, .38]]) { const q = rt - lag, R2 = route(q); if (q >= rt0) ghosts.push([U(R2.x), V(R2.y), poseAt(R2, t - lag, sinceAt(q), q), a]); }
      let out;
      if (B > 1) { sprite = { hx, hy, k, P, ghosts }; out = { visor: [hx, hy] }; }   // pixel look: drawn later as a crisp sprite (see pixelSprite)
      else { x.save(); for (const [gx, gy, gP, a] of ghosts) drawPilot(x, gx, gy, k, gP, `rgba(110,18,10,${a})`); x.restore();
        x.save(); x.shadowColor = "rgba(255,55,25,.95)"; x.shadowBlur = 16 * D; out = drawPilot(x, hx, hy, k, P); x.restore(); }
      if (B <= 1) { x.save(); x.globalCompositeOperation = "lighter"; const g = x.createRadialGradient(out.visor[0], out.visor[1], 0, out.visor[0], out.visor[1], s * .45); g.addColorStop(0, "rgba(255,220,190,1)"); g.addColorStop(.35, "rgba(255,70,40,.7)"); g.addColorStop(1, "rgba(255,40,20,0)"); x.fillStyle = g; x.beginPath(); x.ellipse(out.visor[0], out.visor[1], s * .45, s * .2, 0, 0, 7); x.fill(); x.restore(); }
      if (R.mode === "slide" && R.k < .9 && Math.random() < .9) for (let i = 0; i < 3; i++) sparks.push({ x: hx + .82 * k, y: V(ROUTE.runY + .95 * M2U), vx: -(80 + Math.random() * 260) * D, vy: -(40 + Math.random() * 160) * D, life: .25 + Math.random() * .3 }); }
    for (const p of sparks) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 900 * D * dt; } sparks = sparks.filter((p) => p.life > 0);
    if (sparks.length) { x.save(); x.globalCompositeOperation = "lighter"; x.strokeStyle = "#ffb070"; x.lineWidth = 1.5 * D; x.beginPath(); for (const p of sparks) { x.moveTo(p.x, p.y); x.lineTo(p.x - p.vx * .02, p.y - p.vy * .02); } x.stroke(); x.restore(); }
    // the burst and the star that shines back across the word
    if (burstK >= 0) { const B = route(BURST_T), bx = U(B.x), by = V(B.y);
      const flash = 1 - sm(burstK / .35); if (flash > 0) { x.save(); x.globalCompositeOperation = "lighter"; const g = x.createRadialGradient(bx, by, 0, bx, by, s * 14 * (.4 + burstK * 2)); g.addColorStop(0, `rgba(255,255,255,${flash})`); g.addColorStop(.3, `rgba(255,90,50,${.6 * flash})`); g.addColorStop(1, "rgba(255,30,10,0)"); x.fillStyle = g; x.fillRect(0, 0, W, H); x.restore(); }
      const len = s * (wordW + 8) * sm(burstK / .5) * (1 - .7 * sm((burstK - .7) / .9)), sa = burstK < .5 ? 1 : look.keepStar ? lerp(1, .85, sm((burstK - .5) / .8)) : 1 - sm((burstK - .5) / 1);
      star(x, bx, by, s * 7 * (1 + .25 * flash), len, sa); }
    // the drop capsule, the burning cut it leaves, and the shake as it passes
    const cK = (t - T_CAP) / CAP_DUR; let shake = 0;
    if (cK > -.1) { const ph = H * .24, pw = ph * .36, cy = lerp(-ph * .2, H + ph * 1.2, Math.pow(clamp(cK, 0, 1), 1.35)), seamTo = clamp(cy - ph * .3, 0, H), cut = clamp((t - T_CAP - CAP_DUR) / .3, 0, 1);
      if (cK >= 0) { const fl = .75 + .25 * Math.sin(t * 70) * Math.sin(t * 23); x.save(); x.globalCompositeOperation = "lighter";
        let g = x.createLinearGradient(W / 2 - s * 3, 0, W / 2 + s * 3, 0); g.addColorStop(0, "rgba(255,40,10,0)"); g.addColorStop(.5, `rgba(255,110,40,${.8 * fl})`); g.addColorStop(1, "rgba(255,40,10,0)"); x.fillStyle = g; x.fillRect(W / 2 - s * 3, 0, s * 6, seamTo);
        x.fillStyle = `rgba(255,240,215,${fl})`; x.fillRect(W / 2 - 1.5 * D, 0, 3 * D, seamTo); x.restore();
        if (seamTo > 0 && !reduce) for (let i = 0; i < 4; i++) embers.push({ x: W / 2 + (Math.random() - .5) * 6 * D, y: Math.random() * seamTo, vx: (Math.random() - .5) * 140 * D, vy: -(30 + Math.random() * 120) * D, life: .4 + Math.random() * .6 }); }
      if (cK >= 0 && cK < 1.05) { drawCapsule(x, W / 2, cy, pw, ph, t); for (let i = 0; i < 6; i++) embers.push({ x: W / 2 + (Math.random() - .5) * pw * 1.6, y: cy - ph * (1 + Math.random() * 1.5), vx: (Math.random() - .5) * 400 * D, vy: -(100 + Math.random() * 300) * D, life: .3 + Math.random() * .5 }); }
      if (cK > .25 && cK < 1.6) shake = 9 * D * Math.exp(-(cK - .25) * 3.2) * (cut < 1 ? 1 : .5); }
    for (const p of embers) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= .97; } embers = embers.filter((p) => p.life > 0);
    if (embers.length) { x.save(); x.globalCompositeOperation = "lighter"; for (const p of embers) { x.fillStyle = `rgba(255,${120 + (p.life * 160 | 0)},60,${clamp(p.life * 1.6, 0, 1)})`; x.fillRect(p.x, p.y, 2.2 * D, 2.2 * D); } x.restore(); }
    // compose: the two halves slide apart to show the menu
    const oK = clamp((t - T_OPEN) / OPEN_DUR, 0, 1), dx = (W / 2 + s * 6) * (oK < .5 ? 2 * oK * oK : 1 - 2 * (1 - oK) ** 2), sx = shake * Math.sin(t * 90), sy = shake * Math.cos(t * 77);
    ctx.clearRect(0, 0, W, H); let src = S, sw = W, sh = H, px = dx, ox2 = sx, oy2 = sy;
    if (B > 1) { Pcx.clearRect(0, 0, Pc.width, Pc.height); Pcx.drawImage(S, 0, 0, Pc.width, Pc.height); const id = Pcx.getImageData(0, 0, Pc.width, Pc.height), d = id.data; for (let i = 0; i < d.length; i += 4) { d[i] = POST[d[i]]; d[i + 1] = POST[d[i + 1]]; d[i + 2] = POST[d[i + 2]]; } Pcx.putImageData(id, 0, 0); if (trailPts) flatTrail(trailPts[0], trailPts[1]); src = Pc; sw = Pc.width; sh = Pc.height; const q = (v) => Math.round(v / B) * B; px = q(dx); ox2 = q(sx); oy2 = q(sy); }
    ctx.imageSmoothingEnabled = B <= 1;
    if (reduce) { ctx.globalAlpha = 1 - oK; ctx.drawImage(src, 0, 0, sw, sh, 0, 0, sw * (W / sw), sh * (H / sh)); ctx.globalAlpha = 1; }
    else { const hw = sw / 2, dw = hw * (W / sw); ctx.drawImage(src, 0, 0, hw, sh, -px + ox2, oy2, dw, H); ctx.drawImage(src, hw, 0, hw, sh, dw + px + ox2, oy2, dw, H); }
    if (sprite) { pixelSprite(sprite); ctx.imageSmoothingEnabled = false; ctx.drawImage(Pl, 0, 0, Pl.width * SB, Pl.height * SB); }   // the pilot, at the game's own pixel size
    if (oK >= 1) finish(); }
  raf = requestAnimationFrame(frame);
  return window.AB_INTRO = { skip, finish, hold(t) { held = t; }, get time() { return now(); }, length: T_OPEN + OPEN_DUR }; }

// Settings > Display: "Opening intro: on/off" and "Play the intro"
function wireSettings() { const b = document.getElementById("s-intro"), r = document.getElementById("s-introplay"); if (!b) return;
  const label = () => { b.textContent = "Opening intro: " + (store.get() === "off" ? "off" : "on"); b.classList.toggle("on", store.get() !== "off"); }; label();
  b.addEventListener("click", () => { store.set(store.get() === "off" ? "on" : "off"); label(); });
  if (r) r.addEventListener("click", () => playIntro()); }
wireSettings();
// the logo in the menu bar, in place of the plain AFTERBURN text (the build tag stays beside it)
for (const b of document.querySelectorAll(".m-brand")) { const tag = b.querySelector("small"); b.innerHTML = wordmarkSVG({ id: "mb" }); if (tag) b.appendChild(tag); }
const first = document.getElementById("intro");
if (first) { if (store.get() === "off") first.remove(); else playIntro(); }
