// Renders the GitHub profile: four SVG images (header, stack, portfolio,
// languages) in light and dark variants into assets/, and README.md with the pinned
// repositories and recent activity as plain markdown. Text is drawn with
// Satori so the SVGs carry their own glyph outlines; everything else is
// hand-written SVG.
//
// Data comes from the GitHub API (GITHUB_TOKEN, or `gh auth token` locally).
// If a call fails, the previous languages image and markdown blocks are kept.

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
const PORTFOLIO = 'https://armandoalguera.pages.dev/en';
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

// Text as glyph outlines inside a w x h box, plus its drawn horizontal extent.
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
  const left = xs.length ? Math.min(...xs) : 0;
  const right = xs.length ? Math.max(...xs) : 0;
  return { inner, left, width: right - left };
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
  const nameX = MARGIN - 3;
  const nameStyle = {
    w: W - MARGIN * 2, h: 106, size: 100, weight: 700, family: 'Archivo Narrow', lineHeight: 1, color: RED,
  };
  // The rule under the name is exactly as wide as its first word.
  const first = await glyphs(NAME.split(' ')[0], nameStyle);
  const body = [
    panel(t.bg, HEADER_H, 'top'),
    place(nameX, 44, (await glyphs(NAME, nameStyle)).inner),
    `<path class="rule" d="M${(nameX + first.left).toFixed(1)} 161h${first.width.toFixed(1)}" ` +
      `stroke="${RED}" stroke-width="3" pathLength="1" fill="none"/>`,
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

const STACK_H = 156;
const ICON = 40;
const ICON_Y = 20;

async function stack(mode) {
  const t = THEMES[mode];
  const used = STACK.filter((key) => icons[key]).map((key) => icons[key]);
  const labels = await Promise.all(
    used.map((icon) => glyphs(icon.title, { w: 200, h: 20, size: 15, color: t.muted })),
  );
  // Each item is as wide as its label (or icon), the gaps spread the items
  // edge to edge, and the icon is centred over its label.
  const widths = labels.map((l) => Math.max(ICON, l.width));
  const gap = (W - MARGIN * 2 - widths.reduce((a, b) => a + b, 0)) / (used.length - 1);
  let x = MARGIN;
  const items = used.map((icon, i) => {
    const center = x + widths[i] / 2;
    x += widths[i] + gap;
    const iconX = (center - ICON / 2).toFixed(1);
    const labelX = (center - labels[i].width / 2 - labels[i].left).toFixed(1);
    return (
      `<g class="i" style="animation-delay:${i * 60}ms">` +
      `<path transform="translate(${iconX} ${ICON_Y}) scale(${ICON / 24})" fill="${t.ink}" d="${icon.path}"/>` +
      place(labelX, ICON_Y + ICON + 16, labels[i].inner) +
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
// Portfolio link
// ---------------------------------------------------------------------------

const PORTFOLIO_H = 132;
const PORTFOLIO_TEXT = new URL(PORTFOLIO).host;

// The address is the largest text after the name, so it still reads on a
// phone, where the image is about a quarter of its size. The arrow is the one
// the site uses for links that leave the page.
async function portfolio(mode) {
  const t = THEMES[mode];
  const size = 60;
  const label = await glyphs(PORTFOLIO_TEXT, {
    w: W - MARGIN * 2, h: size + 8, size, weight: 700, family: 'Archivo Narrow', lineHeight: 1, color: t.ink,
  });
  const arrowX = MARGIN + label.width + 46;
  return svgDoc({
    height: PORTFOLIO_H,
    title: `Portfolio: ${PORTFOLIO_TEXT}`,
    body:
      panel(t.bg, PORTFOLIO_H) +
      place((MARGIN - label.left).toFixed(1), (PORTFOLIO_H - size) / 2, label.inner) +
      `<path transform="translate(${arrowX.toFixed(1)} ${PORTFOLIO_H / 2 + 2}) rotate(-45) scale(1.9) translate(-12 -12)" ` +
      `d="M1 12H21M12 3L21 12L12 21" fill="none" stroke="${RED}" stroke-width="3"/>`,
  });
}

// ---------------------------------------------------------------------------
// Languages
// ---------------------------------------------------------------------------

const TOP_LANGUAGES = 5;
// Red marks the main language; the rest step down through the neutral ramp so each segment stays distinct.
const RAMP = {
  light: [RED, '#141414', '#55565C', '#8E8F94', '#BDBDC1'],
  dark: [RED, '#EFEEEA', '#9A9A9F', '#626368', '#3A3B40'],
};
const BAR_Y = 48;
const BAR_H = 16;
const LANG_H = 156;

// Byte totals per language, largest first: the top five plus "Other".
function languageShares(repos) {
  const bytes = new Map();
  for (const repo of repos) {
    for (const { size, node } of repo.languages.edges) bytes.set(node.name, (bytes.get(node.name) ?? 0) + size);
  }
  const total = [...bytes.values()].reduce((a, b) => a + b, 0);
  if (!total) return [];
  const sorted = [...bytes].sort((a, b) => b[1] - a[1]);
  const shares = sorted.slice(0, TOP_LANGUAGES).map(([name, size]) => ({ name, share: size / total }));
  const rest = sorted.slice(TOP_LANGUAGES).reduce((a, [, size]) => a + size, 0) / total;
  if (rest >= 0.0005) shares.push({ name: 'Other', share: rest, other: true });
  return shares;
}

const percent = (share) => `${(share * 100).toFixed(1)}%`;
const languagesAlt = (shares) =>
  `Languages by bytes of code: ${shares.map((s) => `${s.name} ${percent(s.share)}`).join(', ')}.`;

async function languages(mode, shares) {
  const t = THEMES[mode];
  const color = (s, i) => (s.other ? t.rule : RAMP[mode][i]);
  const barW = W - MARGIN * 2;
  const SEP = 3; // panel-coloured gap between segments
  const MIN = 4; // keeps the smallest languages visible
  const room = barW - SEP * (shares.length - 1);
  const widths = shares.map((s) => Math.max(MIN, s.share * room));
  widths[0] -= widths.reduce((a, b) => a + b, 0) - room; // the largest absorbs the minimums

  let x = MARGIN;
  const segments = shares.map((s, i) => {
    const rect = `<rect x="${x.toFixed(1)}" y="${BAR_Y}" width="${widths[i].toFixed(1)}" height="${BAR_H}" fill="${color(s, i)}"/>`;
    x += widths[i] + SEP;
    return rect;
  });

  const legend = [];
  let lx = MARGIN;
  for (const [i, s] of shares.entries()) {
    const label = await glyphs(`${s.name} ${percent(s.share)}`, { w: 300, h: 22, size: 16, color: t.muted });
    legend.push(
      `<rect x="${lx}" y="${BAR_Y + BAR_H + 34}" width="12" height="12" rx="2" fill="${color(s, i)}"/>` +
        place(lx + 20 - label.left, BAR_Y + BAR_H + 29, label.inner),
    );
    lx += Math.ceil(20 + label.width + 36);
  }

  return svgDoc({
    height: LANG_H,
    title: languagesAlt(shares),
    css:
      '@keyframes grow{from{transform:scaleX(0)}to{transform:scaleX(1)}}' +
      '.bar{transform-box:fill-box;transform-origin:left;animation:grow 1.1s cubic-bezier(.16,1,.3,1) .2s both}',
    body:
      panel(t.bg, LANG_H) +
      `<clipPath id="bar"><rect x="${MARGIN}" y="${BAR_Y}" width="${barW}" height="${BAR_H}" rx="${BAR_H / 2}"/></clipPath>` +
      `<g clip-path="url(#bar)"><g class="bar">${segments.join('')}</g></g>` +
      legend.join(''),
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

const HEADERS = () => ({ Authorization: `Bearer ${token()}`, 'User-Agent': 'profile-render' });

async function graphql(query) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { ...HEADERS(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(json.errors?.[0]?.message ?? `HTTP ${res.status}`);
  return json.data;
}

async function rest(path) {
  const res = await fetch(`https://api.github.com${path}`, {
    headers: { ...HEADERS(), Accept: 'application/vnd.github+json' },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function fetchPinned() {
  const data = await graphql(`{
    user(login: "${USER}") {
      pinnedItems(first: 6, types: REPOSITORY) {
        nodes { ... on Repository { name nameWithOwner description url } }
      }
    }
  }`);
  return pinnedBlock(data.user.pinnedItems.nodes);
}

// Only the owner's own public, non-fork repositories. Co-authored work that
// lives on other accounts is left out: its bytes are not all his.
async function fetchLanguages() {
  const data = await graphql(`{
    user(login: "${USER}") {
      repositories(ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC, first: 100) {
        nodes { languages(first: 10, orderBy: { field: SIZE, direction: DESC }) { edges { size node { name } } } }
      }
    }
  }`);
  return languageShares(data.user.repositories.nodes);
}

// ---------------------------------------------------------------------------
// Recent activity
// ---------------------------------------------------------------------------

const ACTIVITY_LINES = 5;
const TIME_ZONE = 'America/Managua';

const repoLink = (full) => `[${full.split('/')[1]}](https://github.com/${full})`;
const dayKey = (iso) => new Date(iso).toLocaleDateString('en-CA', { timeZone: TIME_ZONE });
const pullNumber = (e) => e.payload.number ?? e.payload.pull_request?.number;
const pullLink = (e) => `[#${pullNumber(e)}](https://github.com/${e.repo.name}/pull/${pullNumber(e)})`;

function shortDate(iso) {
  const date = new Date(iso);
  const sameYear = date.getUTCFullYear() === new Date().getUTCFullYear();
  return date.toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: sameYear ? undefined : 'numeric', timeZone: TIME_ZONE,
  });
}

// What an event is worth a line as, or null.
function activityKind(e) {
  const p = e.payload ?? {};
  if (e.type === 'PushEvent') return 'push';
  if (e.type === 'CreateEvent' && p.ref_type === 'repository') return 'create';
  if (e.type === 'PublicEvent') return 'public';
  if (e.type === 'ReleaseEvent' && p.action === 'published') return 'release';
  if (e.type === 'PullRequestEvent') {
    if (p.action === 'merged' || (p.action === 'closed' && p.pull_request?.merged)) return 'merged';
    if (p.action === 'opened') return 'opened';
  }
  return null;
}

// Distinct non-merge commits by the owner across one day's pushes to a
// repository, or null when that cannot be told: a new branch, a force push,
// a comparison too long to list (a merge of main), or an API error.
async function commitCount(pushes) {
  const shas = new Set();
  for (const { payload: p, repo } of pushes) {
    if (!p.before || !p.head || /^0+$/.test(p.before)) return null;
    try {
      const diff = await rest(`/repos/${repo.name}/compare/${p.before}...${p.head}`);
      if (diff.status !== 'ahead' || diff.total_commits > diff.commits.length) return null;
      for (const c of diff.commits) {
        if (c.parents.length === 1 && (c.author?.login ?? c.committer?.login) === USER) shas.add(c.sha);
      }
    } catch {
      return null;
    }
  }
  return shas.size || null;
}

async function activityLine({ kind, repo, events }) {
  const where = repoLink(repo);
  const date = shortDate(events[0].created_at);
  if (kind === 'push') {
    const n = await commitCount(events);
    return `- Pushed ${n ? `${n} commit${n === 1 ? '' : 's'} ` : ''}to ${where} · ${date}`;
  }
  if (kind === 'create') return `- Created ${where} · ${date}`;
  if (kind === 'public') return `- Made ${where} public · ${date}`;
  if (kind === 'release') {
    const r = events[0].payload.release ?? {};
    const tag = r.tag_name ?? r.name ?? 'a release';
    return `- Released [${tag}](${r.html_url ?? `https://github.com/${repo}/releases`}) in ${where} · ${date}`;
  }
  const verb = kind === 'merged' ? 'Merged' : 'Opened';
  const pulls = [...new Map(events.map((e) => [pullNumber(e), pullLink(e)])).values()];
  return pulls.length === 1
    ? `- ${verb} pull request ${pulls[0]} in ${where} · ${date}`
    : `- ${verb} ${pulls.length} pull requests in ${where} · ${date}`;
}

// The last few meaningful public events, one line per kind, repository and
// day, newest first. Pushes to the profile repository itself are skipped.
async function fetchActivity() {
  const events = (await rest(`/users/${USER}/events/public?per_page=100`))
    .filter((e) => e.repo.name !== `${USER}/${USER}`)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));

  const day = (e) => `${e.repo.name}#${pullNumber(e)}@${dayKey(e.created_at)}`;
  const mergedSameDay = new Set(events.filter((e) => activityKind(e) === 'merged').map(day));
  const groups = new Map();
  for (const e of events) {
    const kind = activityKind(e);
    if (!kind || (kind === 'opened' && mergedSameDay.has(day(e)))) continue;
    const key = `${kind}|${e.repo.name}|${dayKey(e.created_at)}`;
    if (!groups.has(key)) groups.set(key, { kind, repo: e.repo.name, events: [] });
    groups.get(key).events.push(e);
  }
  const lines = [];
  for (const group of [...groups.values()].slice(0, ACTIVITY_LINES)) lines.push(await activityLine(group));
  return lines.join('\n');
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

const block = (name, content) => `<!-- ${name}:start -->\n${content}\n<!-- ${name}:end -->`;

function readme({ pinned, activity, languagesText }) {
  return [
    `<p>${picture('header', `${NAME}. ${ROLE}. ${AFFILIATION}. ${INTRO}`)}` +
      `${picture('stack', `Stack: ${STACK.filter((k) => icons[k]).map((k) => icons[k].title).join(', ')}.`)}</p>`,
    '#### Portfolio',
    `<a href="${PORTFOLIO}">${picture('portfolio', `Portfolio: ${PORTFOLIO_TEXT}`)}</a>`,
    '#### Pinned',
    block('pinned', pinned),
    '#### Languages',
    picture('languages', languagesText),
    '#### Recent activity',
    block('activity', activity),
    '#### Contact',
    `[Portfolio](${PORTFOLIO}) · [LinkedIn](${LINKEDIN})`,
    '',
  ].join('\n\n');
}

const previousReadme = existsSync(README) ? readFileSync(README, 'utf8') : '';

function previousBlock(name) {
  const match = previousReadme.match(new RegExp(`<!-- ${name}:start -->\\n([\\s\\S]*?)\\n<!-- ${name}:end -->`));
  return match ? match[1] : '';
}

function previousLanguagesText() {
  const match = previousReadme.match(/languages-light\.svg"[^>]*alt="([^"]*)"/);
  return match ? match[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&') : 'Languages by bytes of code.';
}

// Runs a data step. On failure, or when it finds nothing, it logs and
// returns the fallback so the previous output stays in place.
async function attempt(label, run, fallback) {
  try {
    const value = await run();
    if (!value?.length) throw new Error('nothing to show');
    return value;
  } catch (err) {
    console.warn(`${label} failed, keeping the previous version: ${err.message}`);
    return fallback();
  }
}

// ---------------------------------------------------------------------------

async function main() {
  mkdirSync(ASSETS, { recursive: true });
  const write = (file, content) => writeFileSync(join(ASSETS, file), content);
  const missing = STACK.filter((key) => !icons[key]);
  if (missing.length) console.warn(`simple-icons is missing: ${missing.join(', ')}`);

  const pinned = await attempt('Pinned query', fetchPinned, () => previousBlock('pinned'));
  const activity = await attempt('Activity call', fetchActivity, () => previousBlock('activity'));
  const shares = await attempt('Languages query', fetchLanguages, () => null);

  for (const mode of Object.keys(THEMES)) {
    write(`header-${mode}.svg`, await header(mode));
    write(`stack-${mode}.svg`, await stack(mode));
    write(`portfolio-${mode}.svg`, await portfolio(mode));
    if (shares) write(`languages-${mode}.svg`, await languages(mode, shares));
  }
  const languagesText = shares ? languagesAlt(shares) : previousLanguagesText();
  writeFileSync(README, readme({ pinned, activity, languagesText }));
  console.log(`Rendered header, stack, portfolio${shares ? ', languages' : ''} and README.md`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
