// Genera los recursos estáticos propios: balones SVG (alternativa al 3D) e iconos PWA.
// Uso: node scripts/make-assets.mjs   (requiere Playwright para rasterizar los PNG)
import { mkdirSync, writeFileSync } from 'node:fs';

const C = '#111111';
const W = '#FFFFFF';
const A = '#FFB000';
const f = (n) => Number(n.toFixed(2));

mkdirSync('public/balls', { recursive: true });
mkdirSync('public/icons', { recursive: true });

/* ---------------- Balón NFL ---------------- */
function nflSvg() {
  const lace = [];
  const yAt = (x) => {
    const t = (x - 48) / 304;
    return 160 - 144 * t * (1 - t);
  };
  for (let i = 0; i < 8; i++) {
    const x = 146 + i * 15.4;
    const y = yAt(x) - 4;
    lace.push(`<path d="M${f(x - 1.5)} ${f(y - 11)} L${f(x + 1.5)} ${f(y + 11)}" />`);
  }
  const lacePath = `M138 ${f(yAt(138) - 4)} Q200 ${f(yAt(200) - 22)} 262 ${f(yAt(262) - 4)}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 344" role="img" aria-label="Balón de fútbol americano">
<defs>
  <radialGradient id="body" cx="38%" cy="30%" r="80%">
    <stop offset="0" stop-color="${W}" stop-opacity="0.2"/>
    <stop offset="0.45" stop-color="${W}" stop-opacity="0.05"/>
    <stop offset="1" stop-color="${C}" stop-opacity="0"/>
  </radialGradient>
  <linearGradient id="rim" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0.55" stop-color="${A}" stop-opacity="0"/>
    <stop offset="1" stop-color="${A}" stop-opacity="0.9"/>
  </linearGradient>
  <pattern id="grain" width="7" height="7" patternUnits="userSpaceOnUse">
    <circle cx="2" cy="2" r="1" fill="${W}" fill-opacity="0.06"/>
    <circle cx="5.5" cy="5" r="0.8" fill="${W}" fill-opacity="0.04"/>
  </pattern>
  <clipPath id="clip"><path id="shape" d="M30 172 C 70 80, 330 80, 370 172 C 330 264, 70 264, 30 172 Z"/></clipPath>
</defs>
<ellipse cx="200" cy="318" rx="120" ry="14" fill="${A}" fill-opacity="0.16"/>
<g transform="rotate(-24 200 172)">
  <path d="M30 172 C 70 80, 330 80, 370 172 C 330 264, 70 264, 30 172 Z" fill="${C}"/>
  <g clip-path="url(#clip)">
    <rect x="0" y="0" width="400" height="344" fill="url(#grain)"/>
    <rect x="0" y="0" width="400" height="344" fill="url(#body)"/>
    <path d="M48 160 Q200 88 352 160" fill="none" stroke="${C}" stroke-width="5" stroke-opacity="0.9"/>
    <path d="M48 160 Q200 88 352 160" fill="none" stroke="${W}" stroke-width="1" stroke-opacity="0.18" transform="translate(0 3)"/>
    <path d="M48 186 Q200 262 352 186" fill="none" stroke="${W}" stroke-width="1.2" stroke-opacity="0.12"/>
    <path d="M40 172 Q200 150 360 172" fill="none" stroke="${W}" stroke-width="1" stroke-opacity="0.07"/>
  </g>
  <path d="M30 172 C 70 80, 330 80, 370 172 C 330 264, 70 264, 30 172 Z" fill="none" stroke="url(#rim)" stroke-width="5"/>
  <g stroke="${W}" stroke-linecap="round" fill="none">
    <path d="${lacePath}" stroke-width="7"/>
    <g stroke-width="6">${lace.join('')}</g>
  </g>
  <ellipse cx="150" cy="130" rx="70" ry="18" fill="${W}" fill-opacity="0.07" transform="rotate(-8 150 130)"/>
</g>
</svg>`;
}

/* ---------------- Balón de fútbol ---------------- */
function icosa() {
  const p = (1 + Math.sqrt(5)) / 2;
  const v = [
    [-1, p, 0], [1, p, 0], [-1, -p, 0], [1, -p, 0],
    [0, -1, p], [0, 1, p], [0, -1, -p], [0, 1, -p],
    [p, 0, -1], [p, 0, 1], [-p, 0, -1], [-p, 0, 1],
  ];
  const faces = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
    [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
    [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];
  return { v, faces };
}
const add = (a, b) => a.map((x, i) => x + b[i]);
const mul = (a, s) => a.map((x) => x * s);
const len = (a) => Math.hypot(...a);
const norm = (a) => mul(a, 1 / len(a));
const lerp = (a, b, t) => add(mul(a, 1 - t), mul(b, t));

function rotate(p, ax, ay) {
  let [x, y, z] = p;
  [y, z] = [y * Math.cos(ax) - z * Math.sin(ax), y * Math.sin(ax) + z * Math.cos(ax)];
  [x, z] = [x * Math.cos(ay) + z * Math.sin(ay), -x * Math.sin(ay) + z * Math.cos(ay)];
  return [x, y, z];
}

function soccerSvg() {
  const { v, faces } = icosa();
  const polys = [];
  // Pentágonos: alrededor de cada vértice del icosaedro.
  v.forEach((vert, i) => {
    const neigh = [];
    faces.forEach((fc) => {
      if (fc.includes(i)) fc.forEach((j) => j !== i && !neigh.includes(j) && neigh.push(j));
    });
    const pts = neigh.map((j) => lerp(vert, v[j], 1 / 3));
    const c = norm(vert);
    const ref = norm(add(pts[0], mul(c, -1)));
    const other = norm([c[1] * ref[2] - c[2] * ref[1], c[2] * ref[0] - c[0] * ref[2], c[0] * ref[1] - c[1] * ref[0]]);
    pts.sort((a, b) => {
      const da = add(a, mul(c, -1));
      const db = add(b, mul(c, -1));
      return Math.atan2(da[0] * other[0] + da[1] * other[1] + da[2] * other[2], da[0] * ref[0] + da[1] * ref[1] + da[2] * ref[2]) -
        Math.atan2(db[0] * other[0] + db[1] * other[1] + db[2] * other[2], db[0] * ref[0] + db[1] * ref[1] + db[2] * ref[2]);
    });
    polys.push({ pts, pent: true, c });
  });
  faces.forEach(([a, b, c]) => {
    const pts = [lerp(v[a], v[b], 1 / 3), lerp(v[a], v[b], 2 / 3), lerp(v[b], v[c], 1 / 3), lerp(v[b], v[c], 2 / 3), lerp(v[c], v[a], 1 / 3), lerp(v[c], v[a], 2 / 3)];
    polys.push({ pts, pent: false, c: norm(add(add(v[a], v[b]), v[c])) });
  });
  const R = 150;
  const cx = 200;
  const cy = 168;
  const ax = 0.45;
  const ay = 0.32;
  const proj = (p) => {
    const q = rotate(norm(p), ax, ay);
    return [cx + q[0] * R, cy - q[1] * R, q[2]];
  };
  const out = [];
  for (const poly of polys) {
    const cz = rotate(poly.c, ax, ay)[2];
    if (cz < -0.2) continue;
    const ring = [];
    for (let k = 0; k < poly.pts.length; k++) {
      const a = poly.pts[k];
      const b = poly.pts[(k + 1) % poly.pts.length];
      for (let s = 0; s < 6; s++) ring.push(proj(lerp(a, b, s / 6)));
    }
    const d = 'M' + ring.map((p) => `${f(p[0])} ${f(p[1])}`).join('L') + 'Z';
    out.push(`<path d="${d}" fill="${poly.pent ? C : W}" stroke="${C}" stroke-opacity="0.55" stroke-width="2.2" stroke-linejoin="round"/>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 344" role="img" aria-label="Balón de fútbol">
<defs>
  <clipPath id="c"><circle cx="${cx}" cy="${cy}" r="${R}"/></clipPath>
  <radialGradient id="shade" cx="36%" cy="30%" r="78%">
    <stop offset="0" stop-color="${W}" stop-opacity="0.35"/>
    <stop offset="0.5" stop-color="${W}" stop-opacity="0"/>
    <stop offset="0.82" stop-color="${C}" stop-opacity="0.35"/>
    <stop offset="1" stop-color="${C}" stop-opacity="0.75"/>
  </radialGradient>
  <linearGradient id="rim" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0.6" stop-color="${A}" stop-opacity="0"/>
    <stop offset="1" stop-color="${A}" stop-opacity="0.95"/>
  </linearGradient>
</defs>
<ellipse cx="200" cy="326" rx="110" ry="12" fill="${A}" fill-opacity="0.16"/>
<circle cx="${cx}" cy="${cy}" r="${R}" fill="${W}"/>
<g clip-path="url(#c)">${out.join('')}<circle cx="${cx}" cy="${cy}" r="${R}" fill="url(#shade)"/></g>
<circle cx="${cx}" cy="${cy}" r="${R - 2}" fill="none" stroke="url(#rim)" stroke-width="5"/>
</svg>`;
}

/* ---------------- Icono ---------------- */
function iconSvg(maskable = false) {
  const pad = maskable ? 80 : 0;
  const s = (512 - pad * 2) / 512;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
<rect width="512" height="512" rx="${maskable ? 0 : 112}" fill="${C}"/>
<g transform="translate(${pad} ${pad}) scale(${s})">
  <path d="M196 96 L256 146 L316 96" fill="none" stroke="${W}" stroke-width="22" stroke-linecap="round" stroke-linejoin="round"/>
  <rect x="64" y="146" width="384" height="290" rx="70" fill="none" stroke="${W}" stroke-width="26"/>
  <rect x="112" y="194" width="232" height="194" rx="44" fill="${A}"/>
  <circle cx="396" cy="236" r="18" fill="${W}"/>
  <circle cx="396" cy="300" r="18" fill="${W}"/>
  <g transform="rotate(-28 228 291)">
    <path d="M150 291 C 172 248, 284 248, 306 291 C 284 334, 172 334, 150 291 Z" fill="${C}"/>
    <path d="M196 283 L260 283" stroke="${W}" stroke-width="7" stroke-linecap="round"/>
    <path d="M206 274v18M219 274v18M232 274v18M245 274v18" stroke="${W}" stroke-width="6" stroke-linecap="round"/>
  </g>
</g>
</svg>`;
}

writeFileSync('public/balls/nfl.svg', nflSvg());
writeFileSync('public/balls/futbol.svg', soccerSvg());
writeFileSync('public/icons/icon.svg', iconSvg());

// PNG con Playwright
const { chromium } = await import('playwright');
const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
for (const [name, size, svg] of [
  ['icon-192.png', 192, iconSvg()],
  ['icon-512.png', 512, iconSvg()],
  ['maskable-512.png', 512, iconSvg(true)],
  ['apple-touch-icon.png', 180, iconSvg(true)],
]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0;background:${C}">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`);
  await page.screenshot({ path: `public/icons/${name}`, omitBackground: false });
}
await browser.close();
console.log('Recursos generados');
