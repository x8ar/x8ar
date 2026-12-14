// Renders the profile poster (light + dark) into assets/ using Satori.
// Everything is deterministic except the "Latest" value, which reads the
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
// Palettes. Red is reserved for large type and fine graphic lines.
// ---------------------------------------------------------------------------

const RED = '#F20000';

const THEMES = {
  light: {
    bg: '#EFEEEA',
    ink: '#141414',
    name: RED,
    muted: '#55565C',
    rule: '#D9D9DC',
    line: RED,
    lineOpacity: 0.75,
    lineWidth: 0.7,
    micro: RED,
    microOpacity: 0.75,
  },
  dark: {
    bg: '#0B0B0C',
    ink: '#EFEEEA',
    name: RED,
    muted: '#9A9A9F',
    rule: 'rgba(239,238,234,.16)',
    line: RED,
    lineOpacity: 1,
    lineWidth: 0.95,
    micro: '#9A9A9F',
    microOpacity: 0.7,
  },
};

// ---------------------------------------------------------------------------
// Content
// ---------------------------------------------------------------------------

const NAME = 'Armando Alguera';
const ROLE = 'Full stack developer';
const AFFILIATION = 'Systems Engineer · Universidad Americana · Managua, Nicaragua';
const INTRO =
  'I build web applications end to end, from the database to the interface, mostly with ' +
  'TypeScript, Next.js and PostgreSQL, and also with PHP and Laravel. I work in an orderly ' +
  'way: I plan before I write code, and I like to understand how every part works inside.';
const MICROTEXT = 'ARMANDO ALGUERA · FULL STACK DEVELOPER · MANAGUA · ';
const STACK = 'TypeScript, React, Next.js, PostgreSQL, PHP, Laravel';
const ELSEWHERE = ['linkedin.com/in/armando-arroliga-37098034b', `github.com/${USER}`];

const PROJECTS = [
  {
    name: 'Justifia',
    text: 'Absence justification management system',
    meta: 'Thesis · Next.js, TypeScript, PostgreSQL',
  },
  {
    name: 'Elepé',
    text: 'A desktop record player for Spotify',
    meta: 'Personal · Rust, Tauri, TypeScript',
  },
  {
    name: 'Business Intelligence',
    text: 'Data warehouses, ETL and dashboards',
    meta: 'Academic · SQL Server, SSIS, Power BI',
  },
];

// ---------------------------------------------------------------------------
// Grid. Fixed block heights keep the band position known to the underlay.
// ---------------------------------------------------------------------------

const W = 1280;
const FRAME = 24; // microtext frame inset
const MARGIN = 80; // side margins, the shared left edge
const COL2 = 540; // second grid line (index details, footer column 2)
const COL3 = 980; // third grid line (footer column 3)
const TOP = 82;
const HEAD_H = 222; // name + role + affiliation
const GAP = 44;
const BAND_H = 110;
const BAND_Y = TOP + HEAD_H + GAP;
const ROW_H = 92;

const INTRO_H = 4 * 36;
const LABEL_H = 19;
const INDEX_H = PROJECTS.length * (ROW_H + 1) + 1;
const FOOT_H = 78;
const BOTTOM = 66;
const H =
  BAND_Y + BAND_H + GAP + INTRO_H + 52 + LABEL_H + 14 + INDEX_H + 48 + FOOT_H + BOTTOM;

// ---------------------------------------------------------------------------
// Guilloche band: strands woven inside a gently beaded envelope, computed in
// band space (s along, v across) like a banknote border.
//   kind 'wave': v = E(s) * sin(2*pi*s/wavelength + phi)
//   kind 'loop': trochoid rolling along the axis (a rope of small loops)
//   kind 'edge': a fine ripple riding on the envelope, on both sides
// ---------------------------------------------------------------------------

const BAND = {
  x0: MARGIN,
  y0: BAND_Y + BAND_H / 2,
  length: W - 2 * MARGIN,
  halfWidth: 48,
  bead: 140,
  beadDepth: 0.12,
  layers: [
    { kind: 'wave', copies: 14, wavelength: 140, scale: 1, phase: 0, step: 2.5 },
    { kind: 'wave', copies: 6, wavelength: 70, scale: 0.55, phase: 0.4, step: 1.6 },
    { kind: 'edge', copies: 2, wavelength: 20, ripple: 2.6, scale: 1.08, phase: 0, step: 2 },
  ],
};

function bandPaths(band, layer) {
  const { x0, y0, length, halfWidth, bead, beadDepth } = band;
  // Bead phase is centred so both ends of the band match.
  const envelope = (s) =>
    halfWidth * (1 - beadDepth * (0.5 - 0.5 * Math.cos((2 * Math.PI * (s - length / 2)) / bead)));
  const n = Math.ceil(length / layer.step);
  const curves = [];
  for (let c = 0; c < layer.copies; c++) {
    const phi = layer.phase + (2 * Math.PI * c) / layer.copies;
    for (const side of layer.kind === 'edge' ? [1, -1] : [1]) {
      const pts = [];
      for (let i = 0; i <= n; i++) {
        const s = (length * i) / n;
        const e = envelope(s);
        let u = s;
        let v;
        if (layer.kind === 'wave') {
          v = layer.scale * e * Math.sin((2 * Math.PI * s) / layer.wavelength + phi);
        } else if (layer.kind === 'loop') {
          const k = (2 * Math.PI * s) / layer.wavelength + phi;
          u = s + layer.roll * Math.cos(k);
          v = layer.scale * e * Math.sin(k);
        } else {
          v = side * (e * layer.scale + layer.ripple * Math.sin((2 * Math.PI * s) / layer.wavelength + phi));
        }
        // Loops may poke past the ends; clamp to the grid.
        u = Math.min(Math.max(u, 0), length);
        pts.push([Math.round((x0 + u) * 10) / 10, Math.round((y0 + v) * 10) / 10]);
      }
      curves.push(polyline(pts));
    }
  }
  return curves;
}

function polyline(pts) {
  let d = `M${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) {
    const dx = +(pts[i][0] - pts[i - 1][0]).toFixed(1);
    const dy = +(pts[i][1] - pts[i - 1][1]).toFixed(1);
    if (dx || dy) d += `l${dx} ${dy}`;
  }
  return `<path pathLength="1" d="${d.replace(/ -/g, '-')}"/>`;
}

function guilloche(theme) {
  const paths = BAND.layers.flatMap((l) => bandPaths(BAND, l)).join('');
  return (
    `<g class="gl" fill="none" stroke="${theme.line}" stroke-opacity="${theme.lineOpacity}" ` +
    `stroke-width="${theme.lineWidth}" stroke-linejoin="round" stroke-linecap="round">${paths}</g>`
  );
}

const ANIMATION_CSS =
  '@keyframes gl-draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}' +
  '@media (prefers-reduced-motion:no-preference){' +
  '.gl path{stroke-dasharray:1 1;animation:gl-draw 2.5s cubic-bezier(.16,1,.3,1) 1 forwards}}' +
  '@media (prefers-reduced-motion:reduce){.gl path{animation:none;stroke-dasharray:none}}';

// ---------------------------------------------------------------------------
// Satori helpers
// ---------------------------------------------------------------------------

const h = (type, style, children) => ({
  type,
  props: { style: { boxSizing: 'border-box', ...style }, children },
});

const render = (node, width, height) => satori(node, { width, height, fonts: FONTS });

function esc(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// Strip Satori's outer <svg>, namespace its ids so fragments can be nested,
// and compact the glyph outlines.
function fragment(svg, prefix) {
  const inner = svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
  return inner
    .replace(/satori_/g, `${prefix}_`)
    .replace(/ d="([^"]*)"/g, (_, d) => ` d="${compactPath(d)}"`);
}

// Satori writes glyphs as absolute M/L/Q/C/Z commands with one decimal.
// Rewriting them as relative commands with implicit repeats roughly halves
// the size. Anything else is left untouched.
function compactPath(d) {
  if (/[^MLQCZ\d\s.,-]/.test(d)) return d;
  const tokens = d.match(/[MLQCZ]|-?\d*\.?\d+/g) ?? [];
  const arity = { M: 2, L: 2, Q: 4, C: 6, Z: 0 };
  const fmt = (tenths) => {
    let s = String(tenths / 10);
    s = s.replace(/^(-?)0\./, '$1.');
    return s;
  };
  let out = '';
  let last = '';
  let cx = 0, cy = 0, sx = 0, sy = 0;
  let i = 0;
  while (i < tokens.length) {
    const cmd = tokens[i++];
    if (!(cmd in arity)) return d;
    if (cmd === 'Z') {
      out += 'z';
      last = 'z';
      cx = sx;
      cy = sy;
      continue;
    }
    const nums = tokens.slice(i, i + arity[cmd]).map((n) => Math.round(Number(n) * 10));
    if (nums.length !== arity[cmd] || nums.some(Number.isNaN)) return d;
    i += arity[cmd];
    const rel = nums.map((n, k) => n - (k % 2 ? cy : cx));
    const letter = cmd.toLowerCase();
    if (letter !== last || letter === 'm') out += letter;
    else if (!rel[0].toString().startsWith('-')) out += ' ';
    out += rel.map((n, k) => (k && n >= 0 ? ' ' : '') + fmt(n)).join('');
    last = letter;
    cx = nums[nums.length - 2];
    cy = nums[nums.length - 1];
    if (cmd === 'M') {
      sx = cx;
      sy = cy;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Microtext frame (security-printing style), one strip per side
// ---------------------------------------------------------------------------

const MICRO_SIZE = 7;
const MICRO_BOX = 10;

const MICRO_GAP = 5.2; // space + letter spacing between repeats

// The repeating phrase is rendered once and tiled with <use>, clipped per side.
async function microFrame(theme) {
  const unit = MICROTEXT.trim();
  const node = h('div', {
    width: 600, height: MICRO_BOX, display: 'flex', alignItems: 'center',
    fontFamily: 'Archivo', fontWeight: 600, fontSize: MICRO_SIZE, letterSpacing: 1.4,
    color: theme.micro, whiteSpace: 'nowrap',
  }, unit);
  const svg = await render(node, 600, MICRO_BOX);
  // Advance = right edge of the last glyph (x values sit at even positions).
  let maxX = 0;
  for (const [, d] of svg.matchAll(/ d="([^"]*)"/g)) {
    const nums = d.match(/-?\d*\.?\d+/g) ?? [];
    for (let k = 0; k < nums.length; k += 2) maxX = Math.max(maxX, Number(nums[k]));
  }
  const advance = Math.round((maxX + MICRO_GAP) * 10) / 10;
  const glyphs = fragment(svg, 'mu').replace(/<mask[\s\S]*?<\/mask>/g, '').replace(/ mask="[^"]*"/g, '');

  const inset = FRAME + 12; // leave the corners open
  const half = MICRO_BOX / 2;
  const strip = (id, length, transform) => {
    const uses = [];
    for (let x = 0; x < length; x += advance) uses.push(`<use xlink:href="#mu" x="${+x.toFixed(1)}"/>`);
    return (
      `<clipPath id="${id}"><rect width="${length}" height="${MICRO_BOX}"/></clipPath>` +
      `<g transform="${transform}"><g clip-path="url(#${id})">${uses.join('')}</g></g>`
    );
  };
  const horiz = W - 2 * inset;
  const vert = H - 2 * inset;
  return (
    `<defs><g id="mu">${glyphs}</g></defs>` +
    `<g opacity="${theme.microOpacity}">` +
    strip('ct', horiz, `translate(${inset} ${FRAME - half})`) +
    strip('cb', horiz, `translate(${inset} ${H - FRAME - half})`) +
    strip('cl', vert, `translate(${FRAME - half} ${H - inset}) rotate(-90)`) +
    strip('cr', vert, `translate(${W - FRAME + half} ${inset}) rotate(90)`) +
    `</g>`
  );
}

// ---------------------------------------------------------------------------
// Latest public activity (repos owned by the user only)
// ---------------------------------------------------------------------------

async function latestActivity() {
  try {
    const headers = { Accept: 'application/vnd.github+json', 'User-Agent': `${USER}-profile-render` };
    if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
    const res = await fetch(`https://api.github.com/users/${USER}/events/public?per_page=100`, {
      headers, signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const events = await res.json();
    const own = `${USER}/`.toLowerCase();
    const ev = Array.isArray(events)
      ? events.find((e) => {
          const name = String(e?.repo?.name ?? '').toLowerCase();
          return name.startsWith(own) && name !== `${own}${USER}`;
        })
      : null;
    if (!ev) return null;
    return { repo: ev.repo.name.split('/')[1], date: String(ev.created_at).slice(0, 10) };
  } catch (err) {
    console.warn(`activity: falling back (${err.message})`);
    return null;
  }
}

// ---------------------------------------------------------------------------
// Poster
// ---------------------------------------------------------------------------

function label(t, text) {
  return h('div', { fontSize: 15, fontWeight: 600, color: t.muted, lineHeight: 1.2, marginBottom: 10 }, text);
}

function footerColumn(t, width, title, lines) {
  return h('div', { display: 'flex', flexDirection: 'column', width }, [
    label(t, title),
    ...lines.map((line) => (typeof line === 'string'
      ? h('div', { fontSize: 17, color: t.ink, lineHeight: 1.45 }, line)
      : line)),
  ]);
}

async function poster(mode, act) {
  const t = THEMES[mode];
  const content = W - 2 * MARGIN;

  const latest = h('div', { display: 'flex', alignItems: 'center', fontSize: 17, color: t.ink, lineHeight: 1.45 }, [
    // The single accent mark on the poster.
    h('div', { width: 7, height: 7, backgroundColor: RED, marginRight: 10, flexShrink: 0 }, []),
    h('div', { display: 'flex' }, act ? `${act.repo} · ${act.date}` : `github.com/${USER}`),
  ]);

  const node = h('div', {
    width: W, height: H, display: 'flex', flexDirection: 'column',
    padding: `${TOP}px ${MARGIN}px 0`, fontFamily: 'Archivo', color: t.ink,
  }, [
    // 1. Name block
    h('div', { height: HEAD_H, display: 'flex', flexDirection: 'column' }, [
      h('div', {
        fontFamily: 'Archivo Narrow', fontWeight: 700, fontSize: 128, lineHeight: 1,
        color: t.name, marginLeft: -5,
      }, NAME),
      h('div', { fontSize: 30, fontWeight: 600, lineHeight: 1.2, marginTop: 22 }, ROLE),
      h('div', { fontSize: 20, color: t.muted, lineHeight: 1.3, marginTop: 10 }, AFFILIATION),
    ]),
    // 2. Guilloche band placeholder (drawn in the underlay)
    h('div', { height: BAND_H, marginTop: GAP, flexShrink: 0 }, []),
    // 3. Intro
    h('div', { fontSize: 24, lineHeight: 1.5, marginTop: GAP, maxWidth: 780, height: INTRO_H }, INTRO),
    // 4. Selected work index
    h('div', { fontSize: 15, fontWeight: 600, color: t.muted, lineHeight: 1.25, marginTop: 52, height: LABEL_H }, 'Selected work'),
    h('div', { display: 'flex', flexDirection: 'column', marginTop: 14, borderBottom: `1px solid ${t.rule}` },
      PROJECTS.map((p) => h('div', {
        display: 'flex', alignItems: 'center', height: ROW_H + 1, borderTop: `1px solid ${t.rule}`,
      }, [
        h('div', {
          width: COL2 - MARGIN, fontFamily: 'Archivo Narrow', fontWeight: 700, fontSize: 44,
          lineHeight: 1, color: t.ink,
        }, p.name),
        h('div', { display: 'flex', flexDirection: 'column', width: content - (COL2 - MARGIN) }, [
          h('div', { fontSize: 20, lineHeight: 1.3 }, p.text),
          h('div', { fontSize: 16, color: t.muted, lineHeight: 1.3, marginTop: 4 }, p.meta),
        ]),
      ])),
    ),
    // 5. Footer
    h('div', { display: 'flex', marginTop: 48, height: FOOT_H }, [
      footerColumn(t, COL2 - MARGIN, 'Stack', [STACK]),
      footerColumn(t, COL3 - COL2, 'Elsewhere', ELSEWHERE),
      footerColumn(t, W - MARGIN - COL3, 'Latest', [latest]),
    ]),
  ]);

  const [body, frame] = await Promise.all([render(node, W, H), microFrame(t)]);
  const latestText = act ? `${act.repo} (${act.date})` : `github.com/${USER}`;
  const title =
    `${NAME}. ${ROLE}. ${AFFILIATION}. ${INTRO} Selected work: ` +
    PROJECTS.map((p) => `${p.name}, ${p.text} (${p.meta})`).join('; ') +
    `. Stack: ${STACK}. Elsewhere: ${ELSEWHERE.join(', ')}. Latest public activity: ${latestText}.`;

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" ` +
    `viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}">` +
    `<title>${esc(title)}</title><style>${ANIMATION_CSS}</style>` +
    `<rect width="${W}" height="${H}" fill="${t.bg}"/>` +
    frame +
    guilloche(t) +
    fragment(body, 'pb') +
    '</svg>\n'
  );
}

// ---------------------------------------------------------------------------

async function main() {
  mkdirSync(OUT, { recursive: true });
  const act = await latestActivity();
  for (const mode of ['light', 'dark']) {
    const svg = await poster(mode, act);
    const file = `profile-${mode}.svg`;
    writeFileSync(join(OUT, file), svg);
    console.log(`${file.padEnd(20)} ${W}x${H}  ${(Buffer.byteLength(svg) / 1024).toFixed(1)} KB`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
