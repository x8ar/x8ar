// Renders the GitHub profile: three SVG images (header, stack, contribution
// heatmap) in light and dark variants into assets/, and README.md with the
// pinned repositories as plain markdown. Text is drawn with Satori so the
// SVGs carry their own glyph outlines; everything else is hand-written SVG.
//
// Data comes from the GitHub GraphQL API (GITHUB_TOKEN, or `gh auth token`
// locally). If a query fails, the previous heatmap and pinned block are kept.

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import satori from 'satori';
import * as icons from 'simple-icons';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ASSETS = join(ROOT, 'assets');
const README = join(ROOT, 'README.md');
const USER = 'x8ar';

// ---------------------------------------------------------------------------
// Content
// ---------------------------------------------------------------------------

const NAME = 'Armando Alguera Arróliga';
const ROLE = 'Full stack developer';
const AFFILIATION = 'Systems Engineer · Universidad Americana · Managua, Nicaragua';
const INTRO =
  'Web applications built end to end, from the data model to the interface, with TypeScript, ' +
  'Next.js and PostgreSQL. Planning comes before code: clear requirements, readable architecture ' +
  'and systems that stay easy to maintain. Driven by curiosity about how each part works inside.';
const LINKEDIN = 'https://www.linkedin.com/in/armando-arroliga-37098034b/';

const STACK = [
  'siTypescript', 'siJavascript', 'siReact', 'siNextdotjs', 'siTailwindcss', 'siLaravel',
  'siPostgresql', 'siMysql', 'siRust', 'siTauri', 'siGit', 'siVercel',
];

// Used when a pinned repository has no description on GitHub.
const DESCRIPTIONS = {
  'Josuedcm03/justifia':
    'Absence justification management system. Thesis project with Next.js, TypeScript and PostgreSQL.',
  'Josuedcm03/justifia_laravel': 'The first version of Justifia, built with Laravel 12 and MySQL.',
};

// ---------------------------------------------------------------------------
// Palette and grid
// ---------------------------------------------------------------------------

const RED = '#F20000';

const THEMES = {
  light: { bg: '#EFEEEA', ink: '#141414', muted: '#55565C', rule: '#D9D9DC' },
  dark: { bg: '#0B0B0C', ink: '#EFEEEA', muted: '#9A9A9F', rule: '#1E1E21' },
};

const W = 1280;
const MARGIN = 64; // the shared left edge of every image
const RADIUS = 16;

// ---------------------------------------------------------------------------
// Fonts (Satori needs TTF/OTF/WOFF, not WOFF2)
// ---------------------------------------------------------------------------

function fontFile(pkg, file) {
  return readFileSync(join(dirname(require.resolve(`${pkg}/package.json`)), 'files', file));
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
// SVG helpers
// ---------------------------------------------------------------------------

function esc(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

let textId = 0;

// Text as glyph outlines inside a w x h box, plus its drawn width.
async function glyphs(content, { w, h, size, color, weight = 400, family = 'Archivo', lineHeight = 1.25 }) {
  const node = {
    type: 'div',
    props: {
      style: { display: 'flex', width: w, height: h, fontFamily: family, fontWeight: weight, fontSize: size, lineHeight, color },
      children: content,
    },
  };
  const svg = await satori(node, { width: w, height: h, fonts: FONTS });
  // Every glyph command has an even number of absolute coordinates, so the
  // even positions are x values.
  const xs = [...svg.matchAll(/ d="([^"]*)"/g)].flatMap(([, d]) =>
    (d.match(/-?\d*\.?\d+/g) ?? []).filter((_, i) => i % 2 === 0).map(Number));
  const inner = svg
    .replace(/^<svg[^>]*>/, '')
    .replace(/<\/svg>\s*$/, '')
    .replace(/satori_/g, `t${textId++}_`)
    .replace(/ d="([^"]*)"/g, (_, d) => ` d="${compactPath(d)}"`);
  return { inner, width: xs.length ? Math.max(...xs) : 0 };
}

const place = (x, y, inner) => `<g transform="translate(${x} ${y})">${inner}</g>`;

async function text(content, { x, y, ...style }) {
  return place(x, y, (await glyphs(content, style)).inner);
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

// Rounded panel. `corners` picks which corners are rounded: top, bottom, all.
function panel(fill, height, corners = 'all') {
  const t = corners === 'bottom' ? 0 : RADIUS;
  const b = corners === 'top' ? 0 : RADIUS;
  return (
    `<path fill="${fill}" d="M${t} 0H${W - t}a${t} ${t} 0 0 1 ${t} ${t}V${height - b}` +
    `a${b} ${b} 0 0 1 -${b} ${b}H${b}a${b} ${b} 0 0 1 -${b} -${b}V${t}a${t} ${t} 0 0 1 ${t} -${t}z"/>`
  );
}

// Animations only run when the reader has not asked for reduced motion, so
// the static default is always the final state.
function svgDoc({ height, title, css = '', body }) {
  const style = css ? `<style>@media (prefers-reduced-motion:no-preference){${css}}</style>` : '';
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${height}" ` +
    `viewBox="0 0 ${W} ${height}" role="img" aria-label="${esc(title)}">` +
    `<title>${esc(title)}</title>${style}${body}</svg>\n`
  );
}

// ---------------------------------------------------------------------------
// Header
// ---------------------------------------------------------------------------

const HEADER_H = 388;

async function header(mode) {
  const t = THEMES[mode];
  const ruleY = 161;
  const body = [
    panel(t.bg, HEADER_H, 'top'),
    await text(NAME, {
      x: MARGIN - 3, y: 44, w: W - MARGIN * 2, h: 106,
      size: 100, weight: 700, family: 'Archivo Narrow', lineHeight: 1, color: RED,
    }),
    `<path class="rule" d="M${MARGIN} ${ruleY}h96" stroke="${RED}" stroke-width="3" pathLength="1" fill="none"/>`,
    await text(ROLE, { x: MARGIN, y: 187, w: 800, h: 36, size: 28, weight: 600, color: t.ink }),
    await text(AFFILIATION, { x: MARGIN, y: 227, w: 900, h: 28, size: 19, color: t.muted }),
    await text(INTRO, { x: MARGIN, y: 271, w: 1000, h: 96, size: 21, lineHeight: 1.5, color: t.ink }),
  ];
  return svgDoc({
    height: HEADER_H,
    title: `${NAME}. ${ROLE}. ${AFFILIATION}. ${INTRO}`,
    css:
      '@keyframes draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}' +
      '.rule{stroke-dasharray:1;animation:draw 1.2s cubic-bezier(.16,1,.3,1) .3s both}',
    body: body.join(''),
  });
}

// ---------------------------------------------------------------------------
// Stack row
// ---------------------------------------------------------------------------

const STACK_H = 152;
const ICON = 36;

async function stack(mode) {
  const t = THEMES[mode];
  const used = STACK.filter((key) => icons[key]).map((key) => icons[key]);
  const labels = await Promise.all(
    used.map((icon) => glyphs(icon.title, { w: 200, h: 20, size: 15, color: t.muted })),
  );
  // Each item is as wide as its label; the gaps spread them edge to edge.
  const widths = labels.map((l) => Math.max(ICON, Math.ceil(l.width)));
  const gap = (W - MARGIN * 2 - widths.reduce((a, b) => a + b, 0)) / (used.length - 1);
  let x = MARGIN;
  const items = used.map((icon, i) => {
    const left = Math.round(x);
    x += widths[i] + gap;
    return (
      `<g class="i" style="animation-delay:${i * 60}ms">` +
      `<path transform="translate(${left} 24) scale(${ICON / 24})" fill="${t.ink}" d="${icon.path}"/>` +
      place(left, 24 + ICON + 14, labels[i].inner) +
      '</g>'
    );
  });
  return svgDoc({
    height: STACK_H,
    title: `Stack: ${used.map((i) => i.title).join(', ')}.`,
    css: '@keyframes in{from{opacity:0}to{opacity:1}}.i{animation:in .6s ease-out both}',
    body: panel(t.bg, STACK_H, 'bottom') + items.join(''),
  });
}

// ---------------------------------------------------------------------------
// Contribution heatmap
// ---------------------------------------------------------------------------

const LEVELS = ['NONE', 'FIRST_QUARTILE', 'SECOND_QUARTILE', 'THIRD_QUARTILE', 'FOURTH_QUARTILE'];
const MIX = [0, 0.3, 0.55, 0.8, 1];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function mix(a, b, k) {
  const ch = (hex, i) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  return '#' + [0, 1, 2]
    .map((i) => Math.round(ch(a, i) + (ch(b, i) - ch(a, i)) * k).toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}

function streaks(days) {
  let longest = 0;
  let run = 0;
  for (const d of days) {
    run = d.contributionCount > 0 ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  // Today still counts as "on streak" if nothing has been pushed yet.
  let i = days.length - 1;
  if (i >= 0 && days[i].contributionCount === 0) i--;
  let current = 0;
  while (i >= 0 && days[i].contributionCount > 0) {
    current++;
    i--;
  }
  return { longest, current };
}

const plural = (n, word) => `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`;

const GAP = 4;
const PITCH = (W - MARGIN * 2 + GAP) / 53;
const CELL = +(PITCH - GAP).toFixed(2);
const GRID_Y = 64;
const GRID_H = Math.round(PITCH * 7 - GAP);
const HEAT_H = GRID_Y + GRID_H + 84;

async function heatmap(mode, calendar) {
  const t = THEMES[mode];
  const fills = MIX.map((k) => mix(t.rule, RED, k));
  const days = calendar.weeks.flatMap((w) => w.contributionDays);
  const { longest, current } = streaks(days);

  const columns = calendar.weeks.map((week, col) => {
    const x = +(MARGIN + col * PITCH).toFixed(2);
    const cells = week.contributionDays.map((d) => {
      const row = new Date(`${d.date}T00:00:00Z`).getUTCDay();
      const level = LEVELS.indexOf(d.contributionLevel);
      return `<rect x="${x}" y="${+(GRID_Y + row * PITCH).toFixed(2)}" width="${CELL}" height="${CELL}" rx="4" class="l${level}"/>`;
    });
    return `<g class="w" style="animation-delay:${col * 18}ms">${cells.join('')}</g>`;
  });

  // A month label sits over the first column whose week starts in it,
  // unless the next label would crowd it.
  const starts = [];
  for (const [col, week] of calendar.weeks.entries()) {
    const month = Number(week.contributionDays[0].date.slice(5, 7)) - 1;
    if (starts.at(-1)?.month !== month) starts.push({ col, month });
  }
  const labels = [];
  for (const [i, { col, month }] of starts.entries()) {
    if (i + 1 < starts.length && starts[i + 1].col - col < 3) continue;
    labels.push(await text(MONTHS[month], { x: Math.round(MARGIN + col * PITCH), y: GRID_Y - 32, w: 48, h: 20, size: 15, color: t.muted }));
  }

  const stats =
    `${plural(calendar.totalContributions, 'contribution')} in the last year · ` +
    `Longest streak ${plural(longest, 'day')} · Current streak ${plural(current, 'day')}`;
  const levelCss = fills.map((f, i) => `.l${i}{fill:${f}}`).join('');

  return svgDoc({
    height: HEAT_H,
    title: `Contribution calendar. ${stats}.`,
    css: '@keyframes in{from{opacity:0}to{opacity:1}}.w{animation:in .5s ease-out both}',
    body:
      `<style>${levelCss}</style>` +
      panel(t.bg, HEAT_H) +
      labels.join('') +
      columns.join('') +
      (await text(stats, { x: MARGIN, y: GRID_Y + GRID_H + 26, w: W - MARGIN * 2, h: 24, size: 17, color: t.muted })),
  });
}

// ---------------------------------------------------------------------------
// GitHub data
// ---------------------------------------------------------------------------

function token() {
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN;
  try {
    return execFileSync('gh', ['auth', 'token'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

async function graphql(query) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json', 'User-Agent': 'profile-render' },
    body: JSON.stringify({ query }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(json.errors?.[0]?.message ?? `HTTP ${res.status}`);
  return json.data;
}

async function fetchPinned() {
  const data = await graphql(`{
    user(login: "${USER}") {
      pinnedItems(first: 6, types: REPOSITORY) {
        nodes { ... on Repository { name nameWithOwner description url } }
      }
    }
  }`);
  return data.user.pinnedItems.nodes;
}

async function fetchCalendar() {
  const data = await graphql(`{
    user(login: "${USER}") {
      contributionsCollection {
        contributionCalendar {
          totalContributions
          weeks { contributionDays { date contributionCount contributionLevel } }
        }
      }
    }
  }`);
  return data.user.contributionsCollection.contributionCalendar;
}

// ---------------------------------------------------------------------------
// README
// ---------------------------------------------------------------------------

function sentence(s) {
  const trimmed = s.trim().replace(/\.+$/, '');
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

function pinnedBlock(repos) {
  return repos
    .map((r) => {
      const description = r.description || DESCRIPTIONS[r.nameWithOwner];
      return `**[${r.name}](${r.url})**` + (description ? ` · ${sentence(description)}` : '');
    })
    .join('\n\n');
}

const picture = (name, alt) =>
  `<picture><source media="(prefers-color-scheme: dark)" srcset="./assets/${name}-dark.svg">` +
  `<img src="./assets/${name}-light.svg" width="100%" align="top" alt="${esc(alt)}"></picture>`;

function readme(pinned) {
  return [
    `<p>${picture('header', `${NAME}. ${ROLE}. ${AFFILIATION}. ${INTRO}`)}` +
      `${picture('stack', `Stack: ${STACK.filter((k) => icons[k]).map((k) => icons[k].title).join(', ')}.`)}</p>`,
    '#### Pinned',
    `<!-- pinned:start -->\n${pinned}\n<!-- pinned:end -->`,
    '#### Contributions',
    picture('contributions', 'Contribution calendar for the last year.'),
    '#### Contact',
    `[LinkedIn](${LINKEDIN})\n<!-- Portfolio: add the link here once it is live. -->`,
    '',
  ].join('\n\n');
}

function previousPinned() {
  if (!existsSync(README)) return '';
  const match = readFileSync(README, 'utf8').match(/<!-- pinned:start -->\n([\s\S]*?)\n<!-- pinned:end -->/);
  return match ? match[1] : '';
}

// ---------------------------------------------------------------------------

async function main() {
  mkdirSync(ASSETS, { recursive: true });
  const write = (file, content) => writeFileSync(join(ASSETS, file), content);
  const missing = STACK.filter((key) => !icons[key]);
  if (missing.length) console.warn(`simple-icons is missing: ${missing.join(', ')}`);

  let calendar = null;
  try {
    calendar = await fetchCalendar();
  } catch (err) {
    console.warn(`Contributions query failed, keeping the previous heatmap: ${err.message}`);
  }

  let pinned;
  try {
    pinned = pinnedBlock(await fetchPinned());
  } catch (err) {
    console.warn(`Pinned query failed, keeping the previous list: ${err.message}`);
    pinned = previousPinned();
  }

  for (const mode of Object.keys(THEMES)) {
    write(`header-${mode}.svg`, await header(mode));
    write(`stack-${mode}.svg`, await stack(mode));
    if (calendar) write(`contributions-${mode}.svg`, await heatmap(mode, calendar));
  }
  writeFileSync(README, readme(pinned));
  console.log(`Rendered header, stack${calendar ? ', contributions' : ''} and README.md`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
