// Renders the profile as stacked full-width slices (light + dark) into
// assets/ using Satori. The README stacks them into one framed object; the
// project slices are separate images so each one can carry its own link.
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
const CUE = 'View repository';

// Slices below the intro, top to bottom. `kind` picks the layout.
const WORK = [
  {
    id: 'justifia',
    kind: 'project',
    name: 'Justifia',
    text: 'Absence justification management system',
    meta: 'Thesis · Next.js, TypeScript, PostgreSQL',
    motif: 'rosette',
  },
  {
    id: 'justifia-laravel',
    kind: 'subentry',
    name: 'Justifia · Laravel edition',
    text: 'The first version: Laravel 12, MySQL, Apache on Ubuntu',
  },
  {
    id: 'elepe',
    kind: 'project',
    name: 'Elepé',
    text: 'A desktop record player for Spotify',
    meta: 'Personal · Rust, Tauri, TypeScript',
    motif: 'rope',
  },
];

// ---------------------------------------------------------------------------
// Grid. Every slice is 1280 wide and shares the same margins and frame, so
// the stack reads as one object. Fixed block heights keep graphic positions
// known to the underlay.
// ---------------------------------------------------------------------------

const W = 1280;
const FRAME = 24; // microtext frame line (distance from the outer edge)
const CORNER = FRAME + 12; // microtext stops short of the corners
const MARGIN = 80; // side margins, the shared left edge
const COL2 = 540; // second grid line
const COL3 = 980; // third grid line

// Intro slice
const TOP = 82;
const HEAD_H = 222; // name + role + affiliation
const GAP = 44;
const BAND_H = 110;
const BAND_Y = TOP + HEAD_H + GAP;
const INTRO_H = 4 * 36;
const FOOT_H = 78;
const LABEL_H = 19;
const INTRO_SLICE_H = BAND_Y + BAND_H + GAP + INTRO_H + 40 + FOOT_H + 56 + LABEL_H + 26;

// Work slices
const PROJECT_H = 252;
const SUBENTRY_H = 150;
const BOTTOM_EXTRA = 34; // room for the bottom microtext on the last slice
const MOTIF_BOX = { x: 820, y: 26, width: W - MARGIN - 820, height: 150 };

function sliceHeight(item, index) {
  const base = item.kind === 'subentry' ? SUBENTRY_H : PROJECT_H;
  return base + (index === WORK.length - 1 ? BOTTOM_EXTRA : 0);
}

const SLICE_HEIGHTS = [INTRO_SLICE_H, ...WORK.map(sliceHeight)];
const STACK_H = SLICE_HEIGHTS.reduce((a, b) => a + b, 0);

// ---------------------------------------------------------------------------
// Guilloche geometry
// ---------------------------------------------------------------------------

const round = (v) => Math.round(v * 10) / 10;

function polyline(pts) {
  let d = `M${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) {
    const dx = +(pts[i][0] - pts[i - 1][0]).toFixed(1);
    const dy = +(pts[i][1] - pts[i - 1][1]).toFixed(1);
    if (dx || dy) d += `l${dx} ${dy}`;
  }
  return `<path pathLength="1" d="${d.replace(/ -/g, '-')}"/>`;
}

function strokeGroup(theme, paths, extra = '') {
  return (
    `<g class="gl" fill="none" stroke="${theme.line}" stroke-opacity="${theme.lineOpacity}" ` +
    `stroke-width="${theme.lineWidth}" stroke-linejoin="round" stroke-linecap="round"${extra}>` +
    `${paths.join('')}</g>`
  );
}

// The full-width band: strands woven inside a gently beaded envelope,
// like a banknote border.
//   kind 'wave': v = E(s) * sin(2*pi*s/wavelength + phi)
//   kind 'edge': a fine ripple riding on the envelope, on both sides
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

function bandPaths(layer) {
  const { x0, y0, length, halfWidth, bead, beadDepth } = BAND;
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
        const v = layer.kind === 'wave'
          ? layer.scale * e * Math.sin((2 * Math.PI * s) / layer.wavelength + phi)
          : side * (e * layer.scale + layer.ripple * Math.sin((2 * Math.PI * s) / layer.wavelength + phi));
        pts.push([round(x0 + s), round(y0 + v)]);
      }
      curves.push(polyline(pts));
    }
  }
  return curves;
}

const band = (theme) => strokeGroup(theme, BAND.layers.flatMap(bandPaths));

// Project motifs: members of the same family, each with fixed parameters,
// clipped to the motif box at the right margin.

// Woven rosette: z(t) = a e^{it} + b e^{-i(k-1)t} + c e^{i(k+1)t}. With b close
// to a the strands run through the centre, so the rosette is filled and its
// contour is star shaped. Rotated copies across one sector weave it.
function rosetteMotif() {
  // Copies span only half of each sector, so the outer contour stays lobed.
  const cx = 1136, cy = MOTIF_BOX.y + MOTIF_BOX.height / 2, R = 74, k = 7, copies = 8, spread = 0.5;
  const terms = [[1, 1], [0.7, 1 - k], [0.1, 1 + k, 0.6]];
  const norm = terms.reduce((s, [a]) => s + a, 0);
  const samples = 720;
  const paths = [];
  for (let c = 0; c < copies; c++) {
    const rot = ((2 * Math.PI) / k) * spread * (c / copies);
    const pts = [];
    for (let i = 0; i <= samples; i++) {
      const t = (2 * Math.PI * i) / samples;
      let x = 0, y = 0;
      for (const [a, n, p = 0] of terms) {
        x += a * Math.cos(n * t + p);
        y += a * Math.sin(n * t + p);
      }
      const xr = x * Math.cos(rot) - y * Math.sin(rot);
      const yr = x * Math.sin(rot) + y * Math.cos(rot);
      pts.push([round(cx + (R / norm) * xr), round(cy + (R / norm) * yr)]);
    }
    paths.push(polyline(pts));
  }
  return paths;
}

// Looped rope: prolate trochoids rolling along a horizontal axis, several
// strands out of phase, framed by two rippled edge lines. Constant height:
// it reads as a fragment of an endless rope, cut by the motif box.
function ropeMotif() {
  const x0 = MOTIF_BOX.x + 20, x1 = W - MARGIN + 30, cy = MOTIF_BOX.y + MOTIF_BOX.height / 2;
  const length = x1 - x0, strands = 4, wavelength = 34, roll = 14, amp = 34;
  const ease = () => 1;
  const paths = [];
  for (let c = 0; c < strands; c++) {
    const phi = (2 * Math.PI * c) / strands;
    const pts = [];
    for (let s = 0; s <= length; s += 1.25) {
      const k = (2 * Math.PI * s) / wavelength + phi;
      pts.push([round(x0 + s + roll * ease(s) * Math.cos(k)), round(cy + amp * ease(s) * Math.sin(k))]);
    }
    paths.push(polyline(pts));
  }
  for (const side of [1, -1]) {
    const pts = [];
    for (let s = 0; s <= length; s += 2) {
      pts.push([round(x0 + s), round(cy + side * (amp + 9 + 1.8 * Math.sin(s / 2.2)) * ease(s))]);
    }
    paths.push(polyline(pts));
  }
  return paths;
}

const MOTIFS = { rosette: rosetteMotif, rope: ropeMotif };

function motif(kind, theme) {
  const { x, y, width, height } = MOTIF_BOX;
  return (
    `<clipPath id="mbox"><rect x="${x + 60}" y="${y}" width="${width - 60}" height="${height}"/></clipPath>` +
    // A notch quieter than the band so the motif never fights the name.
    strokeGroup(theme, MOTIFS[kind](), ' clip-path="url(#mbox)" opacity="0.75"')
  );
}

// A thin three-strand braid for the compact sub-entry.
function braid(theme, y) {
  const x0 = 900, x1 = W - MARGIN, amp = 5, wavelength = 40;
  const paths = [];
  for (let c = 0; c < 3; c++) {
    const pts = [];
    for (let x = x0; x <= x1; x += 2) {
      const ease = Math.min(1, (x - x0) / 60);
      pts.push([round(x), round(y + amp * ease * Math.sin((2 * Math.PI * x) / wavelength + (2 * Math.PI * c) / 3))]);
    }
    paths.push(polyline(pts));
  }
  return strokeGroup(theme, paths);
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
  const fmt = (tenths) => String(tenths / 10).replace(/^(-?)0\./, '$1.');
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
    else if (rel[0] >= 0) out += ' ';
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
// Microtext frame (security-printing style)
// ---------------------------------------------------------------------------

const MICRO_SIZE = 7;
const MICRO_BOX = 10;
const MICRO_GAP = 5.2; // space + letter spacing between repeats

// The phrase is rendered once and tiled with <use>. Positions are computed
// along the whole stack, so the side text runs on unbroken from one slice
// to the next.
async function microUnit(theme) {
  const node = h('div', {
    width: 600, height: MICRO_BOX, display: 'flex', alignItems: 'center',
    fontFamily: 'Archivo', fontWeight: 600, fontSize: MICRO_SIZE, letterSpacing: 1.4,
    color: theme.micro, whiteSpace: 'nowrap',
  }, MICROTEXT.trim());
  const svg = await render(node, 600, MICRO_BOX);
  let maxX = 0; // right edge of the last glyph (x values sit at even positions)
  for (const [, d] of svg.matchAll(/ d="([^"]*)"/g)) {
    const nums = d.match(/-?\d*\.?\d+/g) ?? [];
    for (let k = 0; k < nums.length; k += 2) maxX = Math.max(maxX, Number(nums[k]));
  }
  return {
    advance: Math.round((maxX + MICRO_GAP) * 10) / 10,
    glyphs: fragment(svg, 'mu').replace(/<mask[\s\S]*?<\/mask>/g, '').replace(/ mask="[^"]*"/g, ''),
  };
}

// One strip: phrase copies covering local x in [from, to], placed by `transform`.
function microStrip(id, unit, from, to, transform) {
  const uses = [];
  for (let k = Math.floor(from / unit.advance); k * unit.advance < to; k++) {
    uses.push(`<use xlink:href="#mu" x="${round(k * unit.advance)}"/>`);
  }
  return (
    `<clipPath id="${id}"><rect x="${round(from)}" width="${round(to - from)}" height="${MICRO_BOX}"/></clipPath>` +
    `<g transform="${transform}"><g clip-path="url(#${id})">${uses.join('')}</g></g>`
  );
}

// `y0` is the slice's offset within the stack, `height` its own height.
function microFrame(theme, unit, { y0, height, top, bottom }) {
  const half = MICRO_BOX / 2;
  const startY = top ? CORNER : 0; // slice-local span covered by the sides
  const endY = bottom ? height - CORNER : height;
  // Right side reads downward from the stack's top-right corner.
  const right = microStrip('cr', unit, y0 + startY - CORNER, y0 + endY - CORNER,
    `translate(${W - FRAME + half} ${CORNER - y0}) rotate(90)`);
  // Left side reads upward from the stack's bottom-left corner.
  const origin = STACK_H - CORNER;
  const left = microStrip('cl', unit, origin - (y0 + endY), origin - (y0 + startY),
    `translate(${FRAME - half} ${origin - y0}) rotate(-90)`);
  let out = `<defs><g id="mu">${unit.glyphs}</g></defs><g opacity="${theme.microOpacity}">${left}${right}`;
  if (top) out += microStrip('ct', unit, 0, W - 2 * CORNER, `translate(${CORNER} ${FRAME - half})`);
  if (bottom) out += microStrip('cb', unit, 0, W - 2 * CORNER, `translate(${CORNER} ${height - FRAME - half})`);
  return out + '</g>';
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
// Slices
// ---------------------------------------------------------------------------

function svgDoc({ theme, height, title, layers }) {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" ` +
    `width="${W}" height="${height}" viewBox="0 0 ${W} ${height}" role="img" aria-label="${esc(title)}">` +
    `<title>${esc(title)}</title><style>${ANIMATION_CSS}</style>` +
    `<rect width="${W}" height="${height}" fill="${theme.bg}"/>` +
    layers.join('') +
    '</svg>\n'
  );
}

function label(t, text, style = {}) {
  return h('div', { fontSize: 15, fontWeight: 600, color: t.muted, lineHeight: 1.25, ...style }, text);
}

function footerColumn(t, width, title, lines) {
  return h('div', { display: 'flex', flexDirection: 'column', width }, [
    label(t, title, { marginBottom: 10 }),
    ...lines.map((line) => (typeof line === 'string'
      ? h('div', { fontSize: 17, color: t.ink, lineHeight: 1.45 }, line)
      : line)),
  ]);
}

async function introSlice(mode, act, unit) {
  const t = THEMES[mode];
  const height = INTRO_SLICE_H;
  const latest = h('div', { display: 'flex', alignItems: 'center', fontSize: 17, color: t.ink, lineHeight: 1.45 }, [
    // The single accent mark.
    h('div', { width: 7, height: 7, backgroundColor: RED, marginRight: 10, flexShrink: 0 }, []),
    h('div', { display: 'flex' }, act ? `${act.repo} · ${act.date}` : `github.com/${USER}`),
  ]);
  const node = h('div', {
    width: W, height, display: 'flex', flexDirection: 'column',
    padding: `${TOP}px ${MARGIN}px 0`, fontFamily: 'Archivo', color: t.ink,
  }, [
    h('div', { height: HEAD_H, display: 'flex', flexDirection: 'column' }, [
      h('div', {
        fontFamily: 'Archivo Narrow', fontWeight: 700, fontSize: 128, lineHeight: 1,
        color: t.name, marginLeft: -5,
      }, NAME),
      h('div', { fontSize: 30, fontWeight: 600, lineHeight: 1.2, marginTop: 22 }, ROLE),
      h('div', { fontSize: 20, color: t.muted, lineHeight: 1.3, marginTop: 10 }, AFFILIATION),
    ]),
    h('div', { height: BAND_H, marginTop: GAP, flexShrink: 0 }, []), // band, drawn underneath
    h('div', { fontSize: 24, lineHeight: 1.5, marginTop: GAP, maxWidth: 780, height: INTRO_H }, INTRO),
    h('div', { display: 'flex', marginTop: 40, height: FOOT_H }, [
      footerColumn(t, COL2 - MARGIN, 'Stack', [STACK]),
      footerColumn(t, COL3 - COL2, 'Elsewhere', ELSEWHERE),
      footerColumn(t, W - MARGIN - COL3, 'Latest', [latest]),
    ]),
    label(t, 'Selected work', { marginTop: 56, height: LABEL_H }),
  ]);
  const latestText = act ? `${act.repo} (${act.date})` : `github.com/${USER}`;
  const title =
    `${NAME}. ${ROLE}. ${AFFILIATION}. ${INTRO} Stack: ${STACK}. ` +
    `Elsewhere: ${ELSEWHERE.join(', ')}. Latest public activity: ${latestText}.`;
  return svgDoc({
    theme: t, height, title,
    layers: [
      microFrame(t, unit, { y0: 0, height, top: true, bottom: false }),
      band(t),
      fragment(await render(node, W, height), 'pb'),
    ],
  });
}

function projectNode(item, t, height) {
  return h('div', {
    width: W, height, display: 'flex', padding: `0 ${MARGIN}px`, fontFamily: 'Archivo', color: t.ink,
  }, [
    h('div', {
      display: 'flex', flexDirection: 'column', width: '100%', height: PROJECT_H,
      borderTop: `1px solid ${t.rule}`, paddingTop: 48,
    }, [
      h('div', { fontFamily: 'Archivo Narrow', fontWeight: 700, fontSize: 76, lineHeight: 1, marginLeft: -3 }, item.name),
      h('div', { fontSize: 24, lineHeight: 1.3, marginTop: 18 }, item.text),
      h('div', { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 8 }, [
        h('div', { fontSize: 17, color: t.muted, lineHeight: 1.3 }, item.meta),
        cue(t),
      ]),
    ]),
  ]);
}

// "View repository" plus a drawn arrow: the Archivo subsets have no U+2192.
function cue(t) {
  const stroke = 1.6;
  return h('div', { display: 'flex', alignItems: 'center', fontSize: 16, fontWeight: 600, color: t.muted, lineHeight: 1.3 }, [
    h('div', { display: 'flex' }, CUE),
    h('div', { display: 'flex', position: 'relative', width: 14, height: 10, marginLeft: 8 }, [
      h('div', { position: 'absolute', left: 0, top: 5 - stroke / 2, width: 13, height: stroke, backgroundColor: t.muted }, []),
      h('div', {
        position: 'absolute', right: 1.2, top: 1.5, width: 7, height: 7,
        borderTop: `${stroke}px solid ${t.muted}`, borderRight: `${stroke}px solid ${t.muted}`,
        transform: 'rotate(45deg)',
      }, []),
    ]),
  ]);
}

// A sub-entry hangs off the project above it: no rule, smaller name.
function subentryNode(item, t, height) {
  return h('div', {
    width: W, height, display: 'flex', flexDirection: 'column', padding: `14px ${MARGIN}px 0`,
    fontFamily: 'Archivo', color: t.ink,
  }, [
    h('div', { fontFamily: 'Archivo Narrow', fontWeight: 700, fontSize: 40, lineHeight: 1, marginLeft: -2 }, item.name),
    h('div', { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 12 }, [
      h('div', { fontSize: 20, lineHeight: 1.3 }, item.text),
      cue(t),
    ]),
  ]);
}

async function workSlice(item, index, mode, unit) {
  const t = THEMES[mode];
  const height = SLICE_HEIGHTS[index + 1];
  const y0 = SLICE_HEIGHTS.slice(0, index + 1).reduce((a, b) => a + b, 0);
  const last = index === WORK.length - 1;
  const sub = item.kind === 'subentry';
  const node = sub ? subentryNode(item, t, height) : projectNode(item, t, height);
  const title = sub
    ? `${item.name}: ${item.text}. View repository.`
    : `${item.name}: ${item.text}. ${item.meta}. View repository.`;
  return svgDoc({
    theme: t, height, title,
    layers: [
      microFrame(t, unit, { y0, height, top: false, bottom: last }),
      sub ? braid(t, 34) : motif(item.motif, t),
      fragment(await render(node, W, height), 'pb'),
    ],
  });
}

// ---------------------------------------------------------------------------

async function main() {
  mkdirSync(OUT, { recursive: true });
  const act = await latestActivity();
  for (const mode of ['light', 'dark']) {
    const unit = await microUnit(THEMES[mode]);
    const files = [[`intro-${mode}.svg`, await introSlice(mode, act, unit)]];
    for (const [i, item] of WORK.entries()) {
      files.push([`work-${item.id}-${mode}.svg`, await workSlice(item, i, mode, unit)]);
    }
    for (const [file, svg] of files) {
      writeFileSync(join(OUT, file), svg);
      const height = svg.match(/height="(\d+)"/)[1];
      console.log(`${file.padEnd(30)} ${W}x${height}  ${(Buffer.byteLength(svg) / 1024).toFixed(1)} KB`);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
