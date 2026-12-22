/* The look of a client: from a logo to colors that can be read. Used by the workspace (to suggest colors and show them) and by
   the server (which checks every color again before guests see it). Plain arithmetic, no picture leaves the computer for it.

   The app has two brand colors. main is dark: text, titles, buttons, the water. accent is light: the header, the band, "today".
   Transcend's own are Midnight Blue and Butter Yellow. A client gets the same two roles, so every page keeps its contrast:
     white on main      at least 7 to 1   (large and small text for older eyes)
     main on accent     at least 5.5 to 1
     em on white        at least 5 to 1   (the italic word in a title) */
(function(){
  const HEX = /^#[0-9a-f]{6}$/i, NEED = {main:7, accent:5.5, em:5};
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const hex = a => "#" + a.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("").toUpperCase();
  const lin = v => (v /= 255) <= .04045 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4), gam = v => 255 * (v <= .0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - .055);
  const lum = h => { const [r, g, b] = rgb(h).map(lin); return .2126 * r + .7152 * g + .0722 * b; };
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  /* OKLCH: lightness, strength and hue the way eyes see them, so "the same blue, darker" stays that blue. */
  const lab = ([r, g, b]) => { r = lin(r); g = lin(g); b = lin(b); const l = Math.cbrt(.4122214708*r + .5363325363*g + .0514459929*b), m = Math.cbrt(.2119034982*r + .6806995451*g + .1073969566*b), s = Math.cbrt(.0883024619*r + .2817188376*g + .6299787005*b);
    return [.2104542553*l + .793617785*m - .0040720468*s, 1.9779984951*l - 2.428592205*m + .4505937099*s, .0259040371*l + .7827717662*m - .808675766*s]; };
  const unlab = ([L, a, b]) => { const l = (L + .3963377774*a + .2158037573*b) ** 3, m = (L - .1055613458*a - .0638541728*b) ** 3, s = (L - .0894841775*a - 1.291485548*b) ** 3;
    return [4.0767416621*l - 3.3077115913*m + .2309699292*s, -1.2684380046*l + 2.6097574011*m - .3413193965*s, -.0041960863*l - .7034186147*m + 1.707614701*s]; };
  const lch = h => { const [L, a, b] = lab(rgb(h)); return {L, C:Math.hypot(a, b), H:Math.atan2(b, a)}; };
  /* The color with this lightness, strength and hue. If a screen cannot show it that strong, the strength gives way, never the hue. */
  const make = ({L, C, H}) => { L = Math.max(0, Math.min(1, L)); for (let c = C; ; c -= .004){ const v = unlab([L, Math.max(0, c) * Math.cos(H), Math.max(0, c) * Math.sin(H)]); if (c <= 0 || v.every(x => x >= -.0005 && x <= 1.0005)) return hex(v.map(x => gam(Math.max(0, Math.min(1, x))))); } };
  const until = (h, step, ok) => { const c = lch(h); let out = h; for (let i = 0; i < 100 && !ok(out); i++){ c.L += step; if (c.L <= 0 || c.L >= 1) return step < 0 ? "#000000" : "#FFFFFF"; out = make(c); } return out; };
  const darker = (h, need, on = "#FFFFFF") => until(h, -.01, x => contrast(x, on) >= need), lighter = (h, need, on) => until(h, .01, x => contrast(x, on) >= need);

  /* Any two colors, made safe. What is already fine stays exactly as it was given. */
  function safe(b){
    const main = darker(HEX.test(b.main || "") ? b.main.toUpperCase() : "#081A3D", NEED.main), accent = lighter(HEX.test(b.accent || "") ? b.accent.toUpperCase() : "#F8E092", NEED.accent, main);
    const a = lch(accent), m = lch(main), src = a.C >= .03 ? a : m, em = darker(make({L:.54, C:Math.max(.03, Math.min(src.C, .13)), H:src.H}), NEED.em);
    return {main, accent, em};
  }
  /* The colors of a logo: the pixels are sorted into groups that look alike, the largest first. px: RGBA values of a small copy. */
  function extract(px){
    const bins = new Map(); let n = 0;
    for (let i = 0; i < px.length; i += 4){ if (px[i + 3] < 140) continue; n++; const c = [px[i], px[i + 1], px[i + 2]], k = c.map(v => v >> 4).join(), b = bins.get(k) || {n:0, s:[0, 0, 0]}; b.n++; c.forEach((v, j) => { b.s[j] += v; }); bins.set(k, b); }
    if (!n) return [];
    const groups = []; for (const b of [...bins.values()].sort((x, y) => y.n - x.n)){ const c = b.s.map(v => v / b.n), p = lab(c), g = groups.find(x => Math.hypot(x.p[0] - p[0], 1.6 * (x.p[1] - p[1]), 1.6 * (x.p[2] - p[2])) < .11); if (g) g.n += b.n; else groups.push({n:b.n, c, p}); }
    return groups.sort((x, y) => y.n - x.n).filter(g => g.n / n > .012).slice(0, 7).map(g => { const h = hex(g.c), o = lch(h); return {hex:h, share:+(g.n / n).toFixed(3), L:o.L, C:o.C, H:o.H}; });
  }
  const turn = (a, b) => { const d = Math.abs(a - b) % (2 * Math.PI); return d > Math.PI ? 2 * Math.PI - d : d; };
  /* Three ways to wear the colors of a logo, all of them safe. */
  function palettes(cols){
    const col = (cols || []).filter(c => c.C > .045).sort((x, y) => y.share * (.4 + 4 * y.C) - x.share * (.4 + 4 * x.C)), one = col[0], two = col.find(c => c !== one && (turn(c.H, one.H) > .6 || Math.abs(c.L - one.L) > .25)), out = [];
    const add = (name, main, accent) => { const s = safe({main, accent}); if (!out.some(o => Math.abs(lch(o.main).L - lch(s.main).L) < .04 && !(lch(s.main).C > .03 && turn(lch(o.main).H, lch(s.main).H) > .6) && turn(lch(o.accent).H, lch(s.accent).H) < .3 && Math.abs(lch(o.accent).L - lch(s.accent).L) < .05 && Math.abs(lch(o.accent).C - lch(s.accent).C) < .03)) out.push({name, ...s}); };
    if (!one){      /* a black, grey or white logo has no color of its own */
      const dark = (cols || []).filter(c => c.L < .45).sort((x, y) => y.share - x.share)[0]; const ink = dark ? dark.hex : "#1C1C1E";
      add("As in the logo", ink, "#E8E6E1"); add("Warm", ink, "#EADFC8"); add("Transcend colors", "#081A3D", "#F8E092"); return out;
    }
    const tint = (c, L, k) => make({L, C:Math.min(.09, Math.max(.022, c.C * k)), H:c.H}), deep = c => make({L:.25, C:Math.min(.09, Math.max(.03, c.C * .5)), H:c.H}), isDark = c => contrast(c.hex, "#FFFFFF") >= 4.5;
    if (isDark(one)) add("As in the logo", one.hex, two ? (isDark(two) ? tint(two, .88, .5) : two.hex) : tint(one, .89, .45));
    else add("As in the logo", two && isDark(two) ? two.hex : deep(one), one.hex);
    add("Soft", isDark(one) ? one.hex : deep(one), tint(one, .93, .28));
    add("Bold", deep(one), one.hex);
    if (two && out.length < 4) add("Second color", isDark(two) ? two.hex : deep(two), isDark(two) ? tint(two, .9, .4) : two.hex);
    const ink = isDark(one) ? one.hex : deep(one);      /* a logo in one color still gets three ways to wear it */
    if (out.length < 3) add("Sand", ink, "#EFE6D2"); if (out.length < 3) add("Dark", deep(one), tint(one, .93, .28)); if (out.length < 3) add("With our blue", "#081A3D", isDark(one) ? tint(one, .89, .45) : one.hex);
    return out.slice(0, 4);
  }
  /* How much of a logo can be seen on a background, from 0 to 1. */
  const seen = (cols, bg) => { const l = (cols || []).filter(c => c.share > .02), all = l.reduce((s, c) => s + c.share, 0); return all ? l.reduce((s, c) => s + c.share * Math.max(0, Math.min(1, (contrast(c.hex, bg) - 1.15) / .85)), 0) / all : 1; };
  /* The header the logo stands on: the accent color, white, or the main color. The first one on which the whole logo can be seen, or else the best of the three. */
  const HEADS = ["accent", "white", "main"], headBg = (b, h) => h === "main" ? b.main : h === "white" ? "#FFFFFF" : b.accent;
  const head = (cols, b) => { const l = HEADS.map(h => ({h, v:seen(cols, headBg(b, h))})); return (l.find(x => x.v >= .9) || l.sort((x, y) => y.v - x.v)[0]).h; };
  globalThis.TC_LOOK = {HEX, NEED, HEADS, rgb, contrast, lch, make, safe, extract, palettes, seen, head, headBg};
})();
