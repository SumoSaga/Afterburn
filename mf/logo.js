/* Afterburn: the AFTERBURN wordmark, built from hand-set block letters (no font), so the same shapes draw on a canvas,
   export as SVG for the store and Roblox, and stay original. Letters sit on a 10-unit cap height with a 2.5-unit stroke
   and chamfered shoulders, like stencilled plate. Coordinates run y down. Shared by the intro (mf/intro.js) and the menu. */
export const CAP = 10, GAP = 1.2, SKEW = -.2;   // SKEW leans the word forward (x shifts left as y grows)
const L = {
  A: { w: 7.4, p: [[[0, 10], [0, 3.2], [2.6, 0], [4.8, 0], [7.4, 3.2], [7.4, 10], [4.9, 10], [4.9, 7.4], [2.5, 7.4], [2.5, 10]], [[2.5, 4.9], [2.5, 3.9], [3.5, 2.5], [3.9, 2.5], [4.9, 3.9], [4.9, 4.9]]] },
  F: { w: 6.2, p: [[[0, 10], [0, 1.5], [1.5, 0], [6.2, 0], [6.2, 2.5], [2.5, 2.5], [2.5, 3.9], [5.4, 3.9], [5.4, 6.2], [2.5, 6.2], [2.5, 10]]] },
  T: { w: 6.8, p: [[[0, 0], [6.8, 0], [6.8, 2.5], [4.65, 2.5], [4.65, 10], [2.15, 10], [2.15, 2.5], [0, 2.5]]] },
  E: { w: 6.2, p: [[[0, 8.5], [0, 1.5], [1.5, 0], [6.2, 0], [6.2, 2.5], [2.5, 2.5], [2.5, 3.9], [5.4, 3.9], [5.4, 6.1], [2.5, 6.1], [2.5, 7.5], [6.2, 7.5], [6.2, 10], [1.5, 10]]] },
  R: { w: 7.0, p: [[[0, 10], [0, 0], [5.5, 0], [7, 1.5], [7, 4.6], [5.9, 5.7], [7, 6.8], [7, 10], [4.5, 10], [4.5, 7.6], [3.9, 7], [2.5, 7], [2.5, 10]], [[2.5, 2.5], [4.5, 2.5], [4.5, 4.5], [2.5, 4.5]]] },
  B: { w: 7.0, p: [[[0, 0], [5.5, 0], [7, 1.5], [7, 4], [6.1, 5], [7, 6], [7, 8.5], [5.5, 10], [0, 10]], [[2.5, 2.4], [4.5, 2.4], [4.5, 3.9], [2.5, 3.9]], [[2.5, 6.1], [4.5, 6.1], [4.5, 7.6], [2.5, 7.6]]] },
  U: { w: 7.0, p: [[[0, 0], [2.5, 0], [2.5, 7.5], [4.5, 7.5], [4.5, 0], [7, 0], [7, 8.5], [5.5, 10], [1.5, 10], [0, 8.5]]] },
  N: { w: 7.4, p: [[[0, 10], [0, 0], [2.5, 0], [4.9, 5], [4.9, 0], [7.4, 0], [7.4, 10], [4.9, 10], [2.5, 5], [2.5, 10]]] } };

// lay a word out: each glyph's x and width, plus the total width, in cap units
export function layout(word = "AFTERBURN", gap = GAP) { let x = 0; const g = [...word].map((ch) => { const o = { ch, x, w: L[ch].w, p: L[ch].p }; x += L[ch].w + gap; return o; }); return { glyphs: g, width: x - gap }; }

// trace glyphs into a canvas path (fill with "evenodd"); s = units to pixels, (ox, oy) = top left of the word
export function tracePath(ctx, glyphs, ox, oy, s, skew = SKEW) {
  for (const g of glyphs) for (const ring of g.p) ring.forEach(([x, y], i) => { const px = ox + (g.x + x + skew * (y - CAP)) * s, py = oy + y * s; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }), ctx.closePath(); }

// the word as an SVG path string, in cap units, for exports
export function svgPath(word = "AFTERBURN", skew = SKEW, gap = GAP) { const { glyphs } = layout(word, gap); let d = "";
  for (const g of glyphs) for (const ring of g.p) d += ring.map(([x, y], i) => (i ? "L" : "M") + (+(g.x + x + skew * (y - CAP)).toFixed(3)) + " " + y).join("") + "Z";
  return d; }

/* The pilot's route through the word, in cap units with t = 0 where the slide starts (just after AFTER). It runs at hip
   height, drops into a slide under BURN, and jumps off the N to the point where the pilot bursts into the star.
   The intro moves the pilot along it and the Burn Line logo draws its trail from it, so the two always match. */
export const ROUTE = { v: 30, runY: 6.2, slideX: 37, slideY: 9.7, drop: .22, slideT: 1.046, jumpT: .5 };
export function route(t) { const R = ROUTE;
  if (t < 0) return { x: R.slideX + R.v * t, y: R.runY, mode: "run" };
  if (t < R.slideT) { const k = Math.min(1, t / R.drop); return { x: R.slideX + R.v * t - 4 * t * t, y: R.runY + (R.slideY - R.runY) * k * k * (3 - 2 * k), mode: "slide", k: t / R.slideT }; }
  const u = Math.min(t - R.slideT, R.jumpT), x0 = R.slideX + R.v * R.slideT - 4 * R.slideT ** 2, v0 = R.v - 8 * R.slideT, rise = R.slideY + 3.5;
  const k = u / R.jumpT;   // eased both ends: the line curves up out of the slide and levels off at the top
  return { x: x0 + v0 * u - 4 * u * u, y: R.slideY - rise * k * k * (3 - 2 * k), mode: "jump", k }; }
export const BURST_T = ROUTE.slideT + ROUTE.jumpT;

/* The finished logo (option C, Drop Seam, picked by Hayden 2026-12-02) as an SVG string: AFTER in steel, BURN in ember,
   the pilot's red trail behind the letters from the run, down into the slide and up off the N, and the star where they
   burst. The menu bar shows it; the same string exports as the logo file. */
export function wordmarkSVG({ seam = true, id = "ab" } = {}) {
  const { glyphs, width } = layout(), d = (gl) => gl.map((g) => g.p.map((ring) => ring.map(([x, y], i) => (i ? "L" : "M") + (+(g.x + x + SKEW * (y - CAP)).toFixed(2)) + " " + y).join("") + "Z").join("")).join("");
  const pts = []; for (let t = -1.4; t <= BURST_T + 1e-6; t += 1 / 60) { const p = route(Math.min(t, BURST_T)); pts.push(p.x.toFixed(2) + " " + p.y.toFixed(2)); }
  const B = route(BURST_T), x0 = -4, y0 = -7, w = B.x + 6 - x0, h = 18;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0} ${y0} ${w.toFixed(1)} ${h}" role="img" aria-label="Afterburn"><defs>` +
    `<linearGradient id="${id}s" x1="0" y1="0" x2="0" y2="10" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fbf8f2"/><stop offset=".55" stop-color="#d9d3c8"/><stop offset="1" stop-color="#a8a298"/></linearGradient>` +
    `<linearGradient id="${id}e" x1="0" y1="0" x2="0" y2="10" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#ffb070"/><stop offset=".55" stop-color="#f06a34"/><stop offset="1" stop-color="#d42a16"/></linearGradient>` +
    `<radialGradient id="${id}g"><stop offset="0" stop-color="#fff"/><stop offset=".3" stop-color="#ffb090"/><stop offset="1" stop-color="#ff3010" stop-opacity="0"/></radialGradient></defs>` +
    `<polyline points="${pts.join(" ")}" fill="none" stroke="#ff2a14" stroke-opacity=".35" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<polyline points="${pts.join(" ")}" fill="none" stroke="#ff6a3a" stroke-width=".55" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<polyline points="${pts.join(" ")}" fill="none" stroke="#ffe0c8" stroke-width=".18" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<path d="${d(glyphs.slice(0, 5))}" fill="url(#${id}s)" fill-rule="evenodd" stroke="#140c0a" stroke-width=".18"/>` +
    `<path d="${d(glyphs.slice(5))}" fill="url(#${id}e)" fill-rule="evenodd" stroke="#140c0a" stroke-width=".18"/>` +
    (seam ? `<rect x="${(width / 2 + 1 - .09).toFixed(2)}" y="-1" width=".18" height="12" fill="#140c0a"/>` : "") +
    `<ellipse cx="${B.x.toFixed(2)}" cy="${B.y}" rx="5.5" ry=".22" fill="url(#${id}g)"/><ellipse cx="${B.x.toFixed(2)}" cy="${B.y}" rx=".22" ry="3" fill="url(#${id}g)"/><circle cx="${B.x.toFixed(2)}" cy="${B.y}" r="1.3" fill="url(#${id}g)"/></svg>`; }
