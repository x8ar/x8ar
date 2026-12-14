// Renders the profile images (light + dark) into assets/ using Satori.
// Everything is deterministic except the activity line, which reads the
// GitHub public events API at render time.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import satori from 'satori';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'assets');
const USER = 'x8ar';

// ---------------------------------------------------------------------------
// Fonts (Satori needs TTF/OTF/WOFF, not WOFF2)
// ---------------------------------------------------------------------------

function fontFile(pkg, file) {
  const dir = dirname(require.resolve(`${pkg}/package.json`));
  return readFileSync(join(dir, 'files', file));
}

const FONTS = [
  ['Archivo Narrow', '@fontsource/archivo-narrow', 'archivo-narrow', 700],
  ['Archivo', '@fontsource/archivo', 'archivo', 400],
  ['Archivo', '@fontsource/archivo', 'archivo', 600],
].flatMap(([name, pkg, prefix, weight]) =>
  ['latin', 'latin-ext'].map((subset) => ({
    name,
    weight,
    style: 'normal',
    data: fontFile(pkg, `${prefix}-${subset}-${weight}-normal.woff`),
  })),
);

// ---------------------------------------------------------------------------
// Palettes
// ---------------------------------------------------------------------------

const SIGNAL = '#FF5A1F';

const THEMES = {
  light: {
    bg: '#EFEEEA',
    ink: '#141414',
    name: '#0F1B3D',
    muted: '#55565C',
    rule: '#D9D9DC',
    line: '#0F1B3D',
    lineOpacity: 0.55,
  },
  dark: {
    bg: '#0F1B3D',
    ink: '#EFEEEA',
    name: '#EFEEEA',
    muted: '#A9B0C2',
    rule: 'rgba(239,238,234,.18)',
    line: '#EFEEEA',
    lineOpacity: 0.3,
  },
};

// ---------------------------------------------------------------------------
// Guilloche: sums of trochoid terms, many rotated copies
// ---------------------------------------------------------------------------

// Deterministic PRNG so each card gets its own, stable motif.
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(s) {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  return h >>> 0;
}

// A banknote-border band: many phase-shifted curves woven inside a beaded
// envelope. Curves are computed in band space (s along the axis, v across it)
// and then rotated onto the canvas. Each layer is one family of copies:
//   kind 'wave': v = E(s) * sin(2*pi*s/wavelength + phi)
//   kind 'loop': trochoid rolling along the axis (a rope of small loops)
//   kind 'edge': a fine ripple riding on the envelope, on both sides
function bandPaths(band, layer, bounds) {
  const { x0, y0, angle = 0, length, halfWidth, bead, beadDepth, taperIn = 0, taperOut = 0 } = band;
  const ca = Math.cos(angle);
  const sa = Math.sin(angle);
  const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
  const envelope = (s) =>
    halfWidth *
    (taperIn ? smooth(s / taperIn) : 1) *
    (taperOut ? smooth((length - s) / taperOut) : 1) *
    (1 - beadDepth * (0.5 - 0.5 * Math.cos((2 * Math.PI * s) / bead)));

  const curves = [];
  const step = 1.25;
  const n = Math.ceil(length / step);
  for (let c = 0; c < layer.copies; c++) {
    const phi = layer.phase + (2 * Math.PI * c) / layer.copies;
    const sides = layer.kind === 'edge' ? [1, -1] : [1];
    for (const side of sides) {
      const pts = [];
      for (let i = 0; i <= n; i++) {
        const s = i * step;
        const e = envelope(s);
        let u = s;
        let v;
        if (layer.kind === 'wave') {
          v = layer.scale * e * Math.sin((2 * Math.PI * s) / layer.wavelength + phi);
        } else if (layer.kind === 'loop') {
          const k = (2 * Math.PI * s) / layer.wavelength + phi;
          u = s + layer.roll * (e / halfWidth) * Math.cos(k);
          v = layer.scale * e * Math.sin(k);
        } else {
          v = side * (e * layer.scale + layer.ripple * (e / halfWidth) *
            Math.sin((2 * Math.PI * s) / layer.wavelength + phi));
        }
        pts.push([
          Math.round((x0 + u * ca - v * sa) * 10) / 10,
          Math.round((y0 + u * sa + v * ca) * 10) / 10,
        ]);
      }
      curves.push(pts);
    }
  }
  return curves.map((pts) => polyline(pts, bounds)).filter(Boolean);
}

// Relative path data; segments entirely outside the canvas are dropped.
function polyline(pts, bounds) {
  const pad = 4;
  const inside = ([x, y]) =>
    x >= -pad && y >= -pad && x <= bounds.width + pad && y <= bounds.height + pad;
  let d = '';
  let pen = false;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1];
    const [bx, by] = pts[i];
    if (!inside(pts[i - 1]) && !inside(pts[i])) {
      pen = false;
      continue;
    }
    if (ax === bx && ay === by) continue;
    if (!pen) d += `M${ax} ${ay}`;
    pen = true;
    d += `l${+(bx - ax).toFixed(1)} ${+(by - ay).toFixed(1)}`;
  }
  return d ? `<path pathLength="1" d="${d.replace(/ -/g, '-')}"/>` : null;
}

function guilloche(band, theme, { strokeWidth, opacity, bounds }) {
  const paths = band.layers.flatMap((l) => bandPaths(band, l, bounds)).join('');
  return (
    `<g class="gl" fill="none" stroke="${theme.line}" stroke-opacity="${opacity}" ` +
    `stroke-width="${strokeWidth}" stroke-linejoin="round" stroke-linecap="round">${paths}</g>`
  );
}

// Header: a horizontal band that grows out of a point right of the name and
// runs off the right edge.
const HEADER_BAND = {
  x0: 884, y0: 180, angle: 0, length: 440, halfWidth: 92,
  bead: 132, beadDepth: 0.14, taperIn: 150,
  layers: [
    { kind: 'wave', copies: 18, wavelength: 118, scale: 1, phase: 0 },
    { kind: 'loop', copies: 5, wavelength: 40, roll: 16, scale: 0.36, phase: 0.3 },
    { kind: 'edge', copies: 3, wavelength: 22, ripple: 4, scale: 1.08, phase: 0 },
  ],
};

// Cards: a short diagonal slice of the same band across the top-right corner,
// parameters seeded from the card id.
function cardBand(id) {
  const rnd = mulberry32(hashString(id));
  const angle = (Math.PI / 180) * (38 + rnd() * 14);
  const cx = 372 + rnd() * 8;
  const cy = 22 + rnd() * 8;
  const length = 260;
  return {
    x0: cx - (length / 2) * Math.cos(angle),
    y0: cy - (length / 2) * Math.sin(angle),
    angle, length, halfWidth: 30 + rnd() * 6,
    bead: 70 + rnd() * 30, beadDepth: 0.25 + rnd() * 0.15,
    layers: [
      { kind: 'wave', copies: 12 + Math.floor(rnd() * 5), wavelength: 46 + rnd() * 20, scale: 1, phase: rnd() * 6 },
      { kind: 'loop', copies: 3, wavelength: 18 + rnd() * 6, roll: 7, scale: 0.36, phase: rnd() * 6 },
      { kind: 'edge', copies: 2, wavelength: 11, ripple: 1.8, scale: 1.1, phase: 0 },
    ],
  };
}

// ---------------------------------------------------------------------------
// SVG assembly
// ---------------------------------------------------------------------------

const ANIMATION_CSS =
  '@keyframes gl-draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}' +
  '@media (prefers-reduced-motion:no-preference){' +
  '.gl path{stroke-dasharray:1 1;animation:gl-draw 2.5s cubic-bezier(.16,1,.3,1) 1 forwards}}' +
  '@media (prefers-reduced-motion:reduce){.gl path{animation:none;stroke-dasharray:none}}';

// Satori draws text and layout on a transparent root. We add the background
// and the guilloche underneath, plus an accessible title and optional CSS.
function compose(satoriSvg, { width, height, theme, title, underlay = '', css = '' }) {
  const open = satoriSvg.match(/^<svg[^>]*>/)[0];
  const body = satoriSvg.slice(open.length);
  const head =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" ` +
    `viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(title)}">` +
    `<title>${esc(title)}</title>` +
    (css ? `<style>${css}</style>` : '') +
    `<rect width="${width}" height="${height}" fill="${theme.bg}"/>` +
    underlay;
  return head + body + '\n';
}

function esc(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const h = (type, style, children) => ({
  type,
  props: { style: { boxSizing: 'border-box', ...style }, children },
});

async function render(node, width, height) {
  return satori(node, { width, height, fonts: FONTS });
}

function dot(size = 6) {
  return h('div', {
    width: size, height: size, borderRadius: size, backgroundColor: SIGNAL, flexShrink: 0,
  });
}

// ---------------------------------------------------------------------------
// Header
// ---------------------------------------------------------------------------

async function header(mode) {
  const t = THEMES[mode];
  const W = 1280;
  const H = 360;
  const node = h('div', {
    width: W, height: H, display: 'flex', flexDirection: 'column', justifyContent: 'center',
    padding: '0 80px', fontFamily: 'Archivo',
  }, [
    // The signal dot marks the point the engraved band grows from.
    h('div', { position: 'absolute', left: HEADER_BAND.x0 - 15, top: HEADER_BAND.y0 - 3, display: 'flex' }, [dot(6)]),
    h('div', {
      fontFamily: 'Archivo Narrow', fontWeight: 700, fontSize: 108, lineHeight: 1,
      color: t.name, marginLeft: -4,
    }, 'Armando Alguera'),
    h('div', { width: 64, height: 1, backgroundColor: t.rule, margin: '30px 0 22px' }, []),
    h('div', { fontSize: 30, fontWeight: 600, color: t.ink, lineHeight: 1.2 }, 'Full stack developer'),
    h('div', { fontSize: 20, fontWeight: 400, color: t.muted, marginTop: 10, lineHeight: 1.3 },
      'Systems Engineer · Universidad Americana · Managua, Nicaragua'),
  ]);
  const svg = await render(node, W, H);
  return compose(svg, {
    width: W, height: H, theme: t,
    title: 'Armando Alguera · Full stack developer · Systems Engineer, Universidad Americana, Managua, Nicaragua',
    underlay: guilloche(HEADER_BAND, t, { strokeWidth: 0.7, opacity: t.lineOpacity, bounds: { width: W, height: H } }),
    css: ANIMATION_CSS,
  });
}

// ---------------------------------------------------------------------------
// Project cards
// ---------------------------------------------------------------------------

const CARDS = [
  {
    id: 'justifia', title: 'Justifia',
    text: 'Absence justification management system',
    meta: 'Thesis · Next.js, TypeScript, PostgreSQL',
  },
  {
    id: 'elepe', title: 'Elepé',
    text: 'A desktop record player for Spotify',
    meta: 'Personal · Rust, Tauri, TypeScript',
  },
  {
    id: 'data', title: 'Business Intelligence',
    text: 'Data warehouses, ETL and dashboards',
    meta: 'Academic · SQL Server, SSIS, Power BI',
  },
];

async function card(c, mode) {
  const t = THEMES[mode];
  const W = 400;
  const H = 230;
  const node = h('div', {
    width: W, height: H, display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
    padding: '32px 30px 26px', border: `1px solid ${t.rule}`, fontFamily: 'Archivo',
  }, [
    h('div', { display: 'flex', flexDirection: 'column' }, [
      h('div', { fontSize: 28, fontWeight: 600, color: t.name, lineHeight: 1.1 }, c.title),
      h('div', { fontSize: 18, fontWeight: 400, color: t.ink, lineHeight: 1.35, marginTop: 10, maxWidth: 300 }, c.text),
    ]),
    h('div', { display: 'flex', flexDirection: 'column' }, [
      h('div', { width: '100%', height: 1, backgroundColor: t.rule, marginBottom: 12 }, []),
      h('div', { fontSize: 14, fontWeight: 400, color: t.muted }, c.meta),
    ]),
  ]);
  const svg = await render(node, W, H);
  return compose(svg, {
    width: W, height: H, theme: t,
    title: `${c.title} · ${c.text} · ${c.meta}`,
    underlay: guilloche(cardBand(c.id), t, {
      bounds: { width: W, height: H },
      strokeWidth: 0.8, opacity: mode === 'light' ? 0.34 : 0.2,
    }),
  });
}

// ---------------------------------------------------------------------------
// Activity line
// ---------------------------------------------------------------------------

async function latestActivity() {
  try {
    const headers = { Accept: 'application/vnd.github+json', 'User-Agent': `${USER}-profile-render` };
    if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
    const res = await fetch(`https://api.github.com/users/${USER}/events/public?per_page=30`, {
      headers, signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const events = await res.json();
    // Skip the profile repo itself so the line points at real work.
    const ev = Array.isArray(events)
      ? events.find((e) => e?.repo?.name && e.repo.name.toLowerCase() !== `${USER}/${USER}`)
      : null;
    if (!ev) return null;
    return { repo: ev.repo.name, date: String(ev.created_at).slice(0, 10) };
  } catch (err) {
    console.warn(`activity: falling back (${err.message})`);
    return null;
  }
}

async function activity(mode, act) {
  const t = THEMES[mode];
  const W = 1280;
  const H = 64;
  const parts = act
    ? [
        h('div', { color: t.muted }, 'Latest public activity:'),
        h('div', { color: t.ink, fontWeight: 600, marginLeft: 8 }, act.repo),
        h('div', { color: t.muted, margin: '0 10px' }, '·'),
        h('div', { color: t.muted }, act.date),
      ]
    : [
        h('div', { color: t.muted }, 'Latest public activity:'),
        h('div', { color: t.ink, fontWeight: 600, marginLeft: 8 }, `github.com/${USER}`),
      ];
  const node = h('div', {
    width: W, height: H, display: 'flex', alignItems: 'center', padding: '0 80px',
    fontFamily: 'Archivo', fontSize: 18, borderTop: `1px solid ${t.rule}`, borderBottom: `1px solid ${t.rule}`,
  }, [
    h('div', { display: 'flex', alignItems: 'center', marginRight: 14 }, [dot(6)]),
    ...parts,
  ]);
  const svg = await render(node, W, H);
  const label = act
    ? `Latest public activity: ${act.repo} · ${act.date}`
    : `Latest public activity: github.com/${USER}`;
  return compose(svg, { width: W, height: H, theme: t, title: label });
}

// ---------------------------------------------------------------------------

async function main() {
  mkdirSync(OUT, { recursive: true });
  const act = await latestActivity();
  const jobs = [];
  for (const mode of ['light', 'dark']) {
    jobs.push([`header-${mode}.svg`, header(mode)]);
    CARDS.forEach((c) => jobs.push([`card-${c.id}-${mode}.svg`, card(c, mode)]));
    jobs.push([`activity-${mode}.svg`, activity(mode, act)]);
  }
  for (const [file, p] of jobs) {
    const svg = await p;
    writeFileSync(join(OUT, file), svg);
    console.log(`${file.padEnd(26)} ${(Buffer.byteLength(svg) / 1024).toFixed(1)} KB`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
