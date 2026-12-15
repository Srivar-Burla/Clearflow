// Clearflow core: turns Mermaid text into a clean, readable SVG.
// Flowcharts are laid out with ELK and drawn by Clearflow itself (cards with icons, subtitles,
// badges and status). Every other Mermaid diagram type is drawn by Mermaid with a Clearflow theme.
// Needs the globals `mermaid` (vendor/mermaid.min.js) and `ELK` (vendor/elk.bundled.js).

import { THEMES, TONES, STATUS_TONE, mermaidThemeVariables } from './themes.js';
import { lintSource, lintLayout } from './lint.js';
import { sketchSvg } from './sketch.js';

export { THEMES };
export const LAYOUTS = {
  layered: 'Layered (flow)',
  tree: 'Tree',
  radial: 'Radial',
  organic: 'Organic',
};
export const STYLES = { clean: 'Clean', sketch: 'Hand-drawn' };
export const CURVES = { rounded: 'Right angles', smooth: 'Smooth', straight: 'Straight' };
export const VERSION = '0.1.0';

let elk = null;
let mermaidReady = false;
let uid = 0;

function ensureEngines() {
  if (!globalThis.mermaid) throw new Error('Mermaid is not loaded.');
  if (!globalThis.ELK) throw new Error('ELK is not loaded.');
  if (!elk) elk = new globalThis.ELK();
  if (!mermaidReady) {
    globalThis.mermaid.initialize({ startOnLoad: false, securityLevel: 'strict' });
    mermaidReady = true;
  }
}

// ---------------------------------------------------------------------------------------------
// Directives. Clearflow extras live in Mermaid comments, so the same file still renders anywhere
// Mermaid does (GitHub, docs sites) and just looks plainer there.
//   %% clearflow: theme=ink layout=tree curve=smooth spacing=roomy
//   %% API: icon=lucide:server sub="Python 3.12" badge=256MB badge="v2:blue" status=ok
//   %% API: at=420,180      (a box moved by hand: its centre, kept when the rest is laid out)
// ---------------------------------------------------------------------------------------------
const DIRECTIVE = /^\s*%%\s*(?:cf|clearflow)?\s*([A-Za-z0-9_.\-]+)?\s*:\s*(.*)$/;
const KV = /([A-Za-z_][\w-]*)\s*=\s*("([^"]*)"|'([^']*)'|[^\s]+)/g;

export function parseDirectives(text) {
  const global = {};
  const nodes = {};
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*%%\s*(.*)$/);
    if (!m || m[1].startsWith('{')) continue;
    const body = m[1];
    let target = null;
    let rest = null;
    const g = body.match(/^(?:clearflow|cf)\s*:\s*(.*)$/i);
    if (g) rest = g[1];
    else {
      const n = body.match(/^([A-Za-z0-9_\-]+)\s*:\s*(.*)$/);
      if (!n || !/=/.test(n[2])) continue;
      target = n[1];
      rest = n[2];
    }
    const kv = {};
    for (const p of rest.matchAll(KV)) {
      const key = p[1].toLowerCase();
      const val = p[3] ?? p[4] ?? p[2];
      if (key === 'badge') (kv.badges ||= []).push(val);
      else kv[key] = val;
    }
    if (target) nodes[target] = Object.assign(nodes[target] || {}, kv, kv.badges ? { badges: [...(nodes[target]?.badges || []), ...kv.badges] } : {});
    else Object.assign(global, kv);
  }
  return { global, nodes };
}

// ---------------------------------------------------------------------------------------------
// Text helpers
// ---------------------------------------------------------------------------------------------
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };
function decode(s) {
  return s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => {
    if (e[0] === '#') return String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    return ENT[e] ?? m;
  });
}
export function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
// A Mermaid label becomes a title line plus optional subtitle lines.
function splitLabel(raw) {
  let s = String(raw ?? '');
  s = s.replace(/^`|`$/g, '');
  s = s.replace(/fa:fa-[\w-]+\s*/g, '');
  const lines = s.split(/<br\s*\/?>|\\n|\n/i).map(l => decode(l.replace(/<[^>]+>/g, '')).replace(/\*\*|__/g, '').replace(/^\s*[*_]|[*_]\s*$/g, '').trim()).filter(Boolean);
  return { title: lines[0] || '', sub: lines.slice(1) };
}

let measureCtx = null;
function textWidth(text, size, weight) {
  if (!measureCtx) measureCtx = (typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(1, 1) : document.createElement('canvas')).getContext('2d');
  measureCtx.font = `${weight} ${size}px "Hanken Grotesk", ui-sans-serif, system-ui, sans-serif`;
  return measureCtx.measureText(text).width;
}
function wrap(text, size, weight, max) {
  const words = text.split(/\s+/);
  const out = [];
  let line = '';
  for (const w of words) {
    const t = line ? line + ' ' + w : w;
    if (line && textWidth(t, size, weight) > max) { out.push(line); line = w; }
    else line = t;
  }
  if (line) out.push(line);
  return out;
}

// ---------------------------------------------------------------------------------------------
// Icons. The host passes iconResolver(names[]) -> { "pack:name": { body, width, height } }.
// ---------------------------------------------------------------------------------------------
async function defaultIconResolver(names) {
  if (!names.length || typeof fetch === 'undefined') return {};
  try {
    const r = await fetch('api/icons?names=' + encodeURIComponent(names.join(',')));
    return r.ok ? await r.json() : {};
  } catch { return {}; }
}
// Brand logos drawn in near-black vanish on dark themes; repaint those in the theme's icon colour.
function lightenDarkIcon(icon) {
  const cols = [...icon.body.matchAll(/(?:fill|stroke)="(#[0-9a-fA-F]{3,6})"/g)].map(m => m[1]);
  if (!cols.length) return icon;
  const lum = h => { if (h.length === 4) h = '#' + [...h.slice(1)].map(c => c + c).join(''); const n = parseInt(h.slice(1), 16); return (0.2126 * (n >> 16) + 0.7152 * (n >> 8 & 255) + 0.0722 * (n & 255)) / 255; };
  if (cols.every(c => lum(c) < 0.25)) return { ...icon, body: icon.body.replace(/(fill|stroke)="#[0-9a-fA-F]{3,6}"/g, '$1="currentColor"') };
  return icon;
}
function iconSvg(icon, x, y, size, color) {
  if (!icon) return '';
  const w = icon.width || 24, h = icon.height || 24;
  return `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="${icon.left || 0} ${icon.top || 0} ${w} ${h}" color="${color}" style="color:${color}">${icon.body}</svg>`;
}

// ---------------------------------------------------------------------------------------------
// Node model
// ---------------------------------------------------------------------------------------------
const TITLE = { size: 14, weight: 600, lh: 19 };
const SUB = { size: 12, weight: 400, lh: 16 };
const BADGE = { size: 11, weight: 500, h: 18, padX: 7, gap: 5 };
const MAX_TEXT = 220;

function shapeKind(shape) {
  switch (shape) {
    case 'diamond': case 'question': case 'diam': return 'diamond';
    case 'cylinder': case 'cyl': case 'database': case 'db': case 'h-cyl': case 'lin-cyl': return 'cylinder';
    case 'circle': case 'circ': case 'doublecircle': case 'dbl-circ': case 'sm-circ': case 'small-circle': case 'fr-circ': case 'f-circ': return 'circle';
    case 'stadium': case 'pill': case 'terminal': return 'stadium';
    case 'hexagon': case 'hex': case 'prepare': return 'hexagon';
    case 'subroutine': case 'subproc': case 'fr-rect': return 'subroutine';
    case 'lean_right': case 'lean-r': case 'lean_left': case 'lean-l': case 'trapezoid': case 'trap-b': case 'inv_trapezoid': case 'trap-t': return 'slant';
    case 'odd': case 'flag': return 'flag';
    case 'doc': case 'document': return 'document';
    case 'stateStart': return 'start';
    case 'stateEnd': return 'end';
    case 'choice': return 'choice';
    case 'fork': case 'join': return 'bar';
    case 'note': return 'note';
    case 'classBox': case 'erBox': return 'table';
    default: return 'card';
  }
}

// Class and entity boxes: a title band, then rows in sections.
const ROW = { size: 12.5, lh: 20 };
function measureTable(n) {
  const head = n.title || '';
  const annW = n.annotation ? textWidth(`«${n.annotation}»`, 11, 500) : 0;
  let w = Math.max(textWidth(head, TITLE.size, TITLE.weight), annW) + 32;
  n.colW = [];
  for (const sec of n.sections) for (const row of sec) {
    const cells = Array.isArray(row) ? row : [row];
    cells.forEach((c, i) => { n.colW[i] = Math.max(n.colW[i] || 0, textWidth(c, ROW.size, i === 1 ? 500 : 400)); });
  }
  const rowsW = n.colW.reduce((a, b) => a + b, 0) + Math.max(0, n.colW.length - 1) * 14 + 28;
  w = Math.max(w, rowsW, 120);
  const headH = 36 + (n.annotation ? 14 : 0);
  const rows = n.sections.reduce((a, sec) => a + Math.max(sec.length, n.keepEmpty ? 1 : 0), 0);
  const secs = n.sections.filter(sec => sec.length || n.keepEmpty).length;
  const h = headH + rows * ROW.lh + secs * 10;
  Object.assign(n, { kind: 'table', w: Math.ceil(w), h: Math.ceil(Math.max(h, headH)), headH, titleLines: [head], subLines: [], badgesM: [] });
}

function measureNode(n, theme, iconMap) {
  const kind = shapeKind(n.shape);
  const tiny = { start: [18, 18], end: [22, 22], choice: [30, 30], bar: n.horizontalFlow ? [8, 70] : [70, 8] };
  if (tiny[kind]) { const [w, h] = tiny[kind]; Object.assign(n, { kind, w, h, titleLines: [], subLines: [], badgesM: [], contentH: 0, contentW: 0, textW: 0, textH: 0 }); return; }
  if (kind === 'table') return measureTable(n);
  const hasIcon = !!(n.icon && iconMap[n.icon]);
  const bigIcon = hasIcon && (n.iconStyle === 'large' || (!n.title && !n.sub.length));
  const iconSize = bigIcon ? 32 : 18;
  const titleLines = n.title ? wrap(n.title, TITLE.size, TITLE.weight, MAX_TEXT) : [];
  const subLines = n.sub.flatMap(s => wrap(s, SUB.size, SUB.weight, MAX_TEXT));
  let textW = 0;
  for (const l of titleLines) textW = Math.max(textW, textWidth(l, TITLE.size, TITLE.weight));
  for (const l of subLines) textW = Math.max(textW, textWidth(l, SUB.size, SUB.weight));
  const badges = (n.badges || []).map(b => {
    const [text, tone] = b.split(':');
    return { text, tone, w: textWidth(text, BADGE.size, BADGE.weight) + BADGE.padX * 2 };
  });
  const badgesW = badges.reduce((a, b) => a + b.w, 0) + Math.max(0, badges.length - 1) * BADGE.gap;
  let textH = titleLines.length * TITLE.lh + (subLines.length ? 3 + subLines.length * SUB.lh : 0);
  const iconInline = hasIcon && !bigIcon;
  let contentW = Math.max(textW + (iconInline ? iconSize + 9 : 0), badgesW);
  let contentH = Math.max(textH, iconInline ? iconSize : 0) + (badges.length ? 8 + BADGE.h : 0);
  if (bigIcon) {
    contentW = Math.max(contentW, iconSize);
    contentH += iconSize + (textH ? 8 : 0);
  }
  if (n.status) contentW += 12;
  let padX = 14, padY = 11;
  let w = Math.ceil(contentW + padX * 2);
  let h = Math.ceil(contentH + padY * 2);
  if (kind === 'diamond') { w = Math.ceil(contentW * 1.45 + 36); h = Math.ceil(contentH * 1.6 + 30); }
  else if (kind === 'circle') { const d = Math.ceil(Math.max(contentW, contentH) + 28); w = h = d; }
  else if (kind === 'hexagon' || kind === 'slant' || kind === 'flag') w += 26;
  else if (kind === 'stadium') w += Math.round(h / 2);
  else if (kind === 'cylinder') h += 14;
  else if (kind === 'subroutine') w += 14;
  else if (kind === 'document') h += 8;
  w = Math.max(w, kind === 'circle' ? 48 : 64);
  Object.assign(n, { kind, titleLines, subLines, badgesM: badges, w, h, iconSize, iconInline, bigIcon, textW, textH, contentW, contentH, hasIcon });
}

// ---------------------------------------------------------------------------------------------
// Layout with ELK
// ---------------------------------------------------------------------------------------------
const ELK_DIR = { TB: 'DOWN', TD: 'DOWN', BT: 'UP', LR: 'RIGHT', RL: 'LEFT' };
const SPACING = { compact: [26, 40], normal: [40, 58], roomy: [56, 80] };

function elkOptions(opts, dir) {
  const [nn, layers] = SPACING[opts.spacing] || SPACING.normal;
  const base = {
    'elk.spacing.nodeNode': String(nn),
    'elk.spacing.edgeNode': '18',
    'elk.spacing.edgeEdge': '12',
    'elk.spacing.edgeLabel': '6',
    'elk.spacing.labelNode': '6',
    'elk.padding': '[top=16,left=16,bottom=16,right=16]',
  };
  switch (opts.layout) {
    case 'tree':
      // A layered layout with parents centred over their children: reads like a tree, but still
      // copes with shared children, groups and edge labels (a strict tree algorithm does not).
      return {
        ...layered(opts, dir, layers),
        'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF',
        'elk.layered.nodePlacement.bk.fixedAlignment': 'BALANCED',
        'elk.layered.spacing.nodeNodeBetweenLayers': String(layers + 14),
      };
    case 'radial':
      return { ...base, 'elk.algorithm': 'radial', 'elk.radial.compactor': 'WEDGE_COMPACTION', 'elk.spacing.nodeNode': String(nn + 10) };
    case 'organic':
      return { ...base, 'elk.algorithm': 'stress', 'elk.stress.desiredEdgeLength': String(layers * 2.2) };
    default:
      return layered(opts, dir, layers);
  }
  function layered() {
      return {
        ...base,
        'elk.algorithm': 'layered',
        'elk.direction': ELK_DIR[dir] || 'DOWN',
        'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
        'elk.layered.spacing.nodeNodeBetweenLayers': String(layers),
        'elk.layered.spacing.edgeNodeBetweenLayers': '18',
        'elk.layered.spacing.edgeEdgeBetweenLayers': '12',
        'elk.edgeRouting': opts.curve === 'straight' ? 'POLYLINE' : 'ORTHOGONAL',
        'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
        'elk.layered.crossingMinimization.strategy': 'LAYER_SWEEP',
        'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
        'elk.layered.mergeEdges': 'false',
        'elk.layered.thoroughness': '20',
        'elk.layered.unnecessaryBendpoints': 'false',
        'elk.layered.edgeLabels.sideSelection': 'SMART_DOWN',
        'elk.edgeLabels.inline': 'true',
      };
  }
}
const ELK_ROUTED = new Set(['layered', 'tree']);

// ELK is the slow part, so the last few layouts are kept: dragging a box re-draws without
// laying the graph out again.
const elkCache = new Map();
async function layoutCached(graph) {
  const key = JSON.stringify(graph);
  if (elkCache.has(key)) return structuredClone(elkCache.get(key));
  const laid = await layoutCached(graph);
  elkCache.set(key, structuredClone(laid));
  if (elkCache.size > 8) elkCache.delete(elkCache.keys().next().value);
  return laid;
}

// A right-angle route between two boxes, used for lines that touch a box moved by hand.
// Prefers leaving along the diagram's direction, and falls back to an L or a straight line.
function orthoRoute(s, t, horizontal) {
  const sx0 = s.ax, sx1 = s.ax + s.w, sy0 = s.ay, sy1 = s.ay + s.h;
  const tx0 = t.ax, tx1 = t.ax + t.w, ty0 = t.ay, ty1 = t.ay + t.h;
  const sc = { x: (sx0 + sx1) / 2, y: (sy0 + sy1) / 2 }, tc = { x: (tx0 + tx1) / 2, y: (ty0 + ty1) / 2 };
  const ox = Math.min(sx1, tx1) - Math.max(sx0, tx0), oy = Math.min(sy1, ty1) - Math.max(sy0, ty0);
  const gapX = Math.max(tx0 - sx1, sx0 - tx1), gapY = Math.max(ty0 - sy1, sy0 - ty1);
  const right = tc.x > sc.x, down = tc.y > sc.y;
  const MIN = 26;
  if (gapY > 8 && ox > 30) { const x = (Math.max(sx0, tx0) + Math.min(sx1, tx1)) / 2; return [{ x, y: down ? sy1 : sy0 }, { x, y: down ? ty0 : ty1 }]; }
  if (gapX > 8 && oy > 20) { const y = (Math.max(sy0, ty0) + Math.min(sy1, ty1)) / 2; return [{ x: right ? sx1 : sx0, y }, { x: right ? tx0 : tx1, y }]; }
  let useH = horizontal ? gapX >= MIN || gapY < MIN : !(gapY >= MIN || gapX < MIN);
  if (useH && gapX >= MIN) {
    const a = right ? sx1 : sx0, b = right ? tx0 : tx1, m = (a + b) / 2;
    return [{ x: a, y: sc.y }, { x: m, y: sc.y }, { x: m, y: tc.y }, { x: b, y: tc.y }];
  }
  if (!useH && gapY >= MIN) {
    const a = down ? sy1 : sy0, b = down ? ty0 : ty1, m = (a + b) / 2;
    return [{ x: sc.x, y: a }, { x: sc.x, y: m }, { x: tc.x, y: m }, { x: tc.x, y: b }];
  }
  // Close on both axes: an L from the side of one box to the top or bottom of the other.
  if (gapX > 0 && (tc.x < sx0 || tc.x > sx1) && (sc.y < ty0 || sc.y > ty1)) return [{ x: right ? sx1 : sx0, y: sc.y }, { x: tc.x, y: sc.y }, { x: tc.x, y: down ? ty0 : ty1 }];
  if (gapY > 0 && (tc.y < sy0 || tc.y > sy1) && (sc.x < tx0 || sc.x > tx1)) return [{ x: sc.x, y: down ? sy1 : sy0 }, { x: sc.x, y: tc.y }, { x: right ? tx0 : tx1, y: tc.y }];
  return [clipToShape(s, tc), clipToShape(t, sc)];
}
// Several re-routed lines meeting the same side of a box would sit on top of each other; fan their
// ends out along that side (ordered by where each line comes from) and keep the bends square.
function spreadPorts(list, byId) {
  const sides = new Map();
  for (const e of list) {
    if (e.pts.length < 3) continue;
    for (const end of [0, 1]) {
      const i = end ? e.pts.length - 1 : 0, j = end ? i - 1 : 1;
      const n = byId.get(end ? e.dst : e.src), a = e.pts[i], b = e.pts[j];
      if (['diamond', 'circle', 'hexagon', 'slant', 'flag'].includes(n.kind)) continue;
      const horiz = Math.abs(a.y - b.y) < 0.5;
      const side = horiz ? (a.x <= n.ax + 0.5 ? 'L' : 'R') : (a.y <= n.ay + 0.5 ? 'T' : 'B');
      const key = n.id + side;
      if (!sides.has(key)) sides.set(key, { n, horiz, list: [] });
      const far = e.pts[end ? 0 : e.pts.length - 1];
      sides.get(key).list.push({ e, i, j, order: horiz ? far.y : far.x });
    }
  }
  for (const { n, horiz, list: ends } of sides.values()) {
    if (ends.length < 2) continue;
    ends.sort((p, q) => p.order - q.order);
    const span = (horiz ? n.h : n.w) * 0.6, start = (horiz ? n.ay + n.h / 2 : n.ax + n.w / 2) - span / 2;
    ends.forEach((p, k) => {
      const v = start + span * (k + 0.5) / ends.length;
      const a = p.e.pts[p.i], b = p.e.pts[p.j];
      if (horiz) { a.y = v; b.y = v; } else { a.x = v; b.x = v; }
    });
  }
  for (const e of list) {
    if (!e.label) continue;
    let best = 0, bi = 0;
    for (let i = 0; i < e.pts.length - 1; i++) { const d = Math.hypot(e.pts[i + 1].x - e.pts[i].x, e.pts[i + 1].y - e.pts[i].y); if (d > best) { best = d; bi = i; } }
    e.labelPos = { x: (e.pts[bi].x + e.pts[bi + 1].x) / 2, y: (e.pts[bi].y + e.pts[bi + 1].y) / 2 };
  }
}
function parseAt(v) {
  const m = String(v || '').match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
  return m ? { x: Number(m[1]), y: Number(m[2]) } : null;
}

// ---------------------------------------------------------------------------------------------
// Drawing
// ---------------------------------------------------------------------------------------------
function r(v) { return Math.round(v * 10) / 10; }

function roundedPath(pts, radius) {
  if (pts.length < 2) return '';
  let d = `M${r(pts[0].x)},${r(pts[0].y)}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const p0 = pts[i - 1], p1 = pts[i], p2 = pts[i + 1];
    const d1 = Math.hypot(p1.x - p0.x, p1.y - p0.y), d2 = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const rr = Math.min(radius, d1 / 2, d2 / 2);
    if (rr < 0.5) { d += ` L${r(p1.x)},${r(p1.y)}`; continue; }
    const a = { x: p1.x - (p1.x - p0.x) / d1 * rr, y: p1.y - (p1.y - p0.y) / d1 * rr };
    const b = { x: p1.x + (p2.x - p1.x) / d2 * rr, y: p1.y + (p2.y - p1.y) / d2 * rr };
    d += ` L${r(a.x)},${r(a.y)} Q${r(p1.x)},${r(p1.y)} ${r(b.x)},${r(b.y)}`;
  }
  const last = pts[pts.length - 1];
  return d + ` L${r(last.x)},${r(last.y)}`;
}
function smoothPath(pts) {
  if (pts.length < 3) return roundedPath(pts, 0);
  let d = `M${r(pts[0].x)},${r(pts[0].y)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
    d += ` C${r(c1.x)},${r(c1.y)} ${r(c2.x)},${r(c2.y)} ${r(p2.x)},${r(p2.y)}`;
  }
  return d;
}

const OUTLINE = { start: 'circle', end: 'circle', choice: 'diamond' };
const ROUND_ENDS = ['diamond', 'circle', 'hexagon', 'slant', 'flag', 'start', 'end', 'choice'];
// Where the straight line from a node's centre towards `toward` leaves the node's shape.
function clipToShape(n, toward) {
  const cx = n.ax + n.w / 2, cy = n.ay + n.h / 2;
  const dx = toward.x - cx, dy = toward.y - cy;
  if (!dx && !dy) return { x: cx, y: cy };
  const k = OUTLINE[n.kind] || n.kind;
  if (k === 'circle') { const rad = n.w / 2, len = Math.hypot(dx, dy); return { x: cx + dx / len * rad, y: cy + dy / len * rad }; }
  if (k === 'diamond') { const t = 1 / (Math.abs(dx) / (n.w / 2) + Math.abs(dy) / (n.h / 2)); return { x: cx + dx * t, y: cy + dy * t }; }
  const t = Math.min(Math.abs((n.w / 2) / (dx || 1e-9)), Math.abs((n.h / 2) / (dy || 1e-9)));
  return { x: cx + dx * t, y: cy + dy * t };
}

// Slide an edge end along its first segment until it touches a non-rectangular outline,
// so right-angle routes stay straight instead of turning diagonal.
function snapToOutline(n, end, next) {
  n = { ...n, kind: OUTLINE[n.kind] || n.kind };
  const cx = n.ax + n.w / 2, cy = n.ay + n.h / 2, a = n.w / 2, b = n.h / 2;
  const vertical = Math.abs(next.x - end.x) < Math.abs(next.y - end.y);
  if (vertical) {
    const dx = Math.min(Math.abs(end.x - cx), a * 0.92);
    let off;
    if (n.kind === 'diamond') off = b * (1 - dx / a);
    else if (n.kind === 'circle') off = Math.sqrt(Math.max(0, a * a - dx * dx));
    else return end;
    const x = cx + Math.sign(end.x - cx) * dx;
    const y = cy + Math.sign(end.y - cy || (next.y - cy)) * off;
    return { x, y };
  }
  const dy = Math.min(Math.abs(end.y - cy), b * 0.92);
  let off;
  if (n.kind === 'diamond') off = a * (1 - dy / b);
  else if (n.kind === 'circle') off = Math.sqrt(Math.max(0, a * a - dy * dy));
  else if (n.kind === 'hexagon') off = a - 13 * (dy / b);
  else return end;
  return { x: cx + Math.sign(end.x - cx || (next.x - cx)) * off, y: cy + Math.sign(end.y - cy) * dy };
}

function shapePath(n, theme) {
  const { ax: x, ay: y, w, h } = n;
  const rad = Math.min(theme.radius, h / 2);
  switch (n.kind) {
    case 'diamond': return `<path d="M${x + w / 2},${y} L${x + w},${y + h / 2} L${x + w / 2},${y + h} L${x},${y + h / 2} Z"/>`;
    case 'circle': return `<circle cx="${x + w / 2}" cy="${y + h / 2}" r="${w / 2}"/>`;
    case 'stadium': return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}"/>`;
    case 'hexagon': { const k = 13; return `<path d="M${x + k},${y} L${x + w - k},${y} L${x + w},${y + h / 2} L${x + w - k},${y + h} L${x + k},${y + h} L${x},${y + h / 2} Z" stroke-linejoin="round"/>`; }
    case 'slant': { const k = 13; return `<path d="M${x + k},${y} L${x + w},${y} L${x + w - k},${y + h} L${x},${y + h} Z" stroke-linejoin="round"/>`; }
    case 'flag': { const k = 13; return `<path d="M${x},${y} L${x + w},${y} L${x + w - k},${y + h / 2} L${x + w},${y + h} L${x},${y + h} Z" stroke-linejoin="round"/>`; }
    case 'cylinder': { const e = 7; return `<path d="M${x},${y + e} A${w / 2},${e} 0 0 1 ${x + w},${y + e} L${x + w},${y + h - e} A${w / 2},${e} 0 0 1 ${x},${y + h - e} Z"/><path d="M${x},${y + e} A${w / 2},${e} 0 0 0 ${x + w},${y + e}" fill="none"/>`; }
    case 'document': { const e = 8; return `<path d="M${x + rad},${y} L${x + w - rad},${y} Q${x + w},${y} ${x + w},${y + rad} L${x + w},${y + h - e} C${x + w * 0.75},${y + h - 2 * e} ${x + w * 0.25},${y + h + e} ${x},${y + h - e} L${x},${y + rad} Q${x},${y} ${x + rad},${y} Z"/>`; }
    case 'note': { const f = 10; return `<path d="M${x},${y} L${x + w - f},${y} L${x + w},${y + f} L${x + w},${y + h} L${x},${y + h} Z"/><path d="M${x + w - f},${y} V${y + f} H${x + w}" fill="none"/>`; }
    case 'subroutine': return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${Math.min(rad, 4)}"/><path d="M${x + 7},${y} V${y + h} M${x + w - 7},${y} V${y + h}" fill="none"/>`;
    default: return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rad}"/>`;
  }
}

function styleOf(n) {
  // Honour Mermaid `style` / `classDef` fill, stroke and color so authors keep control.
  const out = {};
  for (const s of n.styles) {
    const [k, v] = s.split(':').map(x => x && x.trim());
    if (!v) continue;
    if (k === 'fill') out.fill = v;
    else if (k === 'stroke') out.stroke = v;
    else if (k === 'color') out.color = v;
    else if (k === 'stroke-width') out.strokeWidth = v;
    else if (k === 'stroke-dasharray') out.dash = v;
  }
  return out;
}

function drawSpecial(n, theme, tones) {
  const { ax: x, ay: y, w, h } = n, cx = x + w / 2, cy = y + h / 2, ink = theme.text;
  const open = `<g class="ps-node" data-id="${esc(n.id)}">`;
  if (n.kind === 'start') return open + `<circle cx="${cx}" cy="${cy}" r="${w / 2}" fill="${ink}"/></g>`;
  if (n.kind === 'end') return open + `<circle cx="${cx}" cy="${cy}" r="${w / 2}" fill="${theme.bg}" stroke="${ink}" stroke-width="1.5"/><circle cx="${cx}" cy="${cy}" r="${w / 2 - 4.5}" fill="${ink}"/></g>`;
  if (n.kind === 'choice') return open + `<path d="M${cx},${y} L${x + w},${cy} L${cx},${y + h} L${x},${cy} Z" fill="${theme.nodeFill}" stroke="${theme.edge}" stroke-width="1.4"/></g>`;
  if (n.kind === 'bar') return open + `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${Math.min(w, h) / 2}" fill="${ink}"/></g>`;
  if (n.kind !== 'table') return null;
  const tint = theme.groups[(n.tintIndex || 0) % theme.groups.length];
  const rad = Math.min(theme.radius, 10);
  const filter = theme.shadow ? ' filter="url(#ps-shadow)"' : '';
  let s = open + `<g${filter}><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rad}" fill="${theme.nodeFill}" stroke="${theme.nodeStroke}"/></g>`;
  const bare = n.h <= n.headH + 1;
  if (bare) s += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rad}" fill="${theme.groupShade ? tint.fill : theme.nodeFill}" stroke="${theme.nodeStroke}" stroke-width="1"/>`;
  else s += `<path d="M${x},${y + n.headH} V${y + rad} Q${x},${y} ${x + rad},${y} H${x + w - rad} Q${x + w},${y} ${x + w},${y + rad} V${y + n.headH} Z" fill="${theme.groupShade ? tint.fill : theme.nodeFill}" stroke="${theme.nodeStroke}" stroke-width="1"/>`;
  let ty = y + 23;
  if (n.annotation) { s += `<text x="${cx}" y="${y + 17}" text-anchor="middle" font-size="11" font-weight="500" fill="${theme.muted}">«${esc(n.annotation)}»</text>`; ty += 12; }
  s += `<text x="${cx}" y="${ty}" text-anchor="middle" font-size="${TITLE.size}" font-weight="600" fill="${theme.groupShade ? tint.title : ink}">${esc(n.title)}</text>`;
  let yy = y + n.headH + 5;
  n.sections.forEach((sec, si) => {
    if (!sec.length && !n.keepEmpty) return;
    if (si > 0) s += `<path d="M${x},${yy} H${x + w}" stroke="${theme.nodeStroke}" stroke-width="1"/>`;
    yy += si > 0 ? 5 : 0;
    for (const row of sec) {
      const cells = Array.isArray(row) ? row : [row];
      let xx = x + 14;
      cells.forEach((c, i) => {
        const key = n.keyCol === i;
        const col = key ? (tones.amber) : i === 0 && cells.length > 1 ? theme.muted : ink;
        s += `<text x="${r(xx)}" y="${r(yy + 14)}" font-size="${key ? 11 : ROW.size}" font-weight="${i === 1 || key ? 600 : 400}" fill="${col}">${esc(c)}</text>`;
        xx += (n.colW[i] || 0) + 14;
      });
      yy += ROW.lh;
    }
    if (!sec.length) yy += ROW.lh;
    yy += 5;
  });
  return s + '</g>';
}

function drawNode(n, theme, tones, iconMap) {
  const special = drawSpecial(n, theme, tones);
  if (special) return special;
  const st = styleOf(n);
  const fill = st.fill || (n.kind === 'note' ? theme.groups[2 % theme.groups.length].fill : null) || n.groupTint?.nodeFill || theme.nodeFill;
  const stroke = st.stroke || theme.nodeStroke;
  const color = st.color || theme.text;
  const filter = theme.shadow && n.kind !== 'circle' ? ' filter="url(#ps-shadow)"' : '';
  let s = `<g class="ps-node" data-id="${esc(n.id)}"><g fill="${fill}" stroke="${stroke}" stroke-width="${st.strokeWidth || 1}"${st.dash ? ` stroke-dasharray="${st.dash}"` : ''}${filter}>${shapePath(n, theme)}</g>`;
  const cx = n.ax + n.w / 2;
  let top = n.ay + (n.h - n.contentH) / 2 + (n.kind === 'cylinder' ? 6 : 0) - (n.kind === 'document' ? 3 : 0);
  const centred = n.kind !== 'card' && n.kind !== 'subroutine' && n.kind !== 'cylinder' && n.kind !== 'document' || n.bigIcon;
  const iconColor = st.color || theme.iconColor;
  if (n.bigIcon) {
    s += iconSvg(iconMap[n.icon], cx - n.iconSize / 2, top, n.iconSize, iconColor);
    top += n.iconSize + (n.textH ? 8 : 0);
  }
  // Text block: inline icon on the left of the title, text left-aligned inside cards, centred elsewhere.
  const blockW = n.textW + (n.iconInline ? n.iconSize + 9 : 0);
  let left = centred ? cx - blockW / 2 : n.ax + (n.w - n.contentW - (n.status ? 12 : 0)) / 2 + (n.kind === 'subroutine' ? 0 : 0);
  if (!centred) left = n.ax + 14 + (n.kind === 'subroutine' ? 7 : 0);
  if (n.iconInline) {
    const iconY = top + (Math.min(n.textH, TITLE.lh * n.titleLines.length + (n.subLines.length ? SUB.lh + 3 : 0)) - n.iconSize) / 2;
    s += iconSvg(iconMap[n.icon], left, n.subLines.length ? top + 1 : iconY, n.iconSize, iconColor);
    left += n.iconSize + 9;
  }
  const anchor = centred && !n.iconInline ? 'middle' : 'start';
  const tx = anchor === 'middle' ? cx : left;
  let y = top;
  for (const l of n.titleLines) { y += TITLE.lh; s += `<text x="${r(tx)}" y="${r(y - 5)}" text-anchor="${anchor}" font-size="${TITLE.size}" font-weight="${TITLE.weight}" fill="${color}">${esc(l)}</text>`; }
  if (n.subLines.length) y += 3;
  for (const l of n.subLines) { y += SUB.lh; s += `<text x="${r(tx)}" y="${r(y - 4)}" text-anchor="${anchor}" font-size="${SUB.size}" font-weight="${SUB.weight}" fill="${st.color || theme.muted}">${esc(l)}</text>`; }
  if (n.badgesM.length) {
    y += 8;
    const total = n.badgesM.reduce((a, b) => a + b.w, 0) + (n.badgesM.length - 1) * BADGE.gap;
    let bx = centred ? cx - total / 2 : n.ax + 14 + (n.kind === 'subroutine' ? 7 : 0);
    for (const b of n.badgesM) {
      const tone = b.tone && tones[b.tone];
      const bf = tone ? tone + (theme.dark ? '33' : '1a') : theme.badge.fill;
      const bt = tone || theme.badge.text;
      s += `<rect x="${r(bx)}" y="${r(y)}" width="${r(b.w)}" height="${BADGE.h}" rx="${BADGE.h / 2}" fill="${bf}"${theme.badge.stroke ? ` stroke="${theme.badge.stroke}" stroke-width="0.8"` : ''}/>`;
      s += `<text x="${r(bx + b.w / 2)}" y="${r(y + 12.6)}" text-anchor="middle" font-size="${BADGE.size}" font-weight="${BADGE.weight}" fill="${bt}">${esc(b.text)}</text>`;
      bx += b.w + BADGE.gap;
    }
  }
  if (n.status) {
    const tone = tones[STATUS_TONE[n.status.toLowerCase()] || n.status] || tones.grey;
    const sx = n.kind === 'card' || n.kind === 'subroutine' ? n.ax + n.w - 11 : cx + n.w / 2 - 12;
    const sy = n.kind === 'card' || n.kind === 'subroutine' ? n.ay + 11 : n.ay + 12;
    s += `<circle cx="${sx}" cy="${sy}" r="6" fill="${tone}" opacity="0.18"/><circle cx="${sx}" cy="${sy}" r="3.2" fill="${tone}"/>`;
  }
  return s + '</g>';
}

const GROUP_TITLE_H = 30;
function drawGroup(g, theme, iconMap) {
  const tint = g.tint;
  const fill = theme.groupShade ? tint.fill : 'none';
  const st = styleOf(g);
  let s = `<g class="ps-group" data-id="${esc(g.id)}"><rect x="${g.ax}" y="${g.ay}" width="${g.w}" height="${g.h}" rx="${theme.radius + 4}" fill="${st.fill || fill}" stroke="${st.stroke || tint.stroke}" stroke-width="1"${theme === THEMES.print ? ' stroke-dasharray="5 4"' : ''}/>`;
  let tx = g.ax + 14;
  if (g.icon && iconMap[g.icon]) { s += iconSvg(iconMap[g.icon], tx, g.ay + 9, 15, st.color || tint.title); tx += 21; }
  s += `<text x="${tx}" y="${g.ay + 21}" font-size="12" font-weight="600" letter-spacing="0.04em" fill="${st.color || tint.title}">${esc(g.title.toUpperCase())}</text>`;
  if (g.sub.length) s += `<text x="${tx + textWidth(g.title.toUpperCase(), 12, 600) * 1.04 + 10}" y="${g.ay + 21}" font-size="12" fill="${theme.muted}">${esc(g.sub.join(' · '))}</text>`;
  return s + '</g>';
}

function markerDefs(theme, id) {
  const c = theme.edge;
  return `<marker id="${id}-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse" markerUnits="userSpaceOnUse"><path d="M1,1.5 L9,5 L1,8.5 Z" fill="${c}" stroke="${c}" stroke-width="1" stroke-linejoin="round"/></marker>`
    + `<marker id="${id}-arrow-thick" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="9" markerHeight="9" orient="auto-start-reverse" markerUnits="userSpaceOnUse"><path d="M1,1.5 L9,5 L1,8.5 Z" fill="${c}" stroke="${c}" stroke-width="1" stroke-linejoin="round"/></marker>`
    + `<marker id="${id}-circle" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="8" markerHeight="8" orient="auto" markerUnits="userSpaceOnUse"><circle cx="5" cy="5" r="3.6" fill="${theme.bg}" stroke="${c}" stroke-width="1.4"/></marker>`
    + `<marker id="${id}-cross" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="9" markerHeight="9" orient="auto" markerUnits="userSpaceOnUse"><path d="M2,2 L8,8 M8,2 L2,8" stroke="${c}" stroke-width="1.5"/></marker>`;
}
// Class and ER line ends. Each is drawn as if at the end of the line, pointing into the box.
function relationMarkers(theme, id) {
  const c = theme.edge, bg = theme.bg;
  const m = (name, body, w = 20) => `<marker id="${id}-${name}" viewBox="0 0 ${w} 20" refX="${w}" refY="10" markerWidth="${w}" markerHeight="20" orient="auto-start-reverse" markerUnits="userSpaceOnUse">${body}</marker>`;
  return m('extension', `<path d="M4,3.5 L19.5,10 L4,16.5 Z" fill="${bg}" stroke="${c}" stroke-width="1.3" stroke-linejoin="round"/>`)
    + m('composition', `<path d="M1,10 L10,5 L19.5,10 L10,15 Z" fill="${c}" stroke="${c}" stroke-width="1.1" stroke-linejoin="round"/>`)
    + m('aggregation', `<path d="M1,10 L10,5 L19.5,10 L10,15 Z" fill="${bg}" stroke="${c}" stroke-width="1.3" stroke-linejoin="round"/>`)
    + m('dependency', `<path d="M7,4 L19.5,10 L7,16" fill="none" stroke="${c}" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round"/>`)
    + m('lollipop', `<circle cx="14" cy="10" r="5" fill="${bg}" stroke="${c}" stroke-width="1.3"/>`)
    + m('only_one', `<path d="M13,4 V16 M17,4 V16" stroke="${c}" stroke-width="1.4"/>`, 24)
    + m('zero_or_one', `<path d="M17,4 V16" stroke="${c}" stroke-width="1.4"/><circle cx="9" cy="10" r="3.6" fill="${bg}" stroke="${c}" stroke-width="1.3"/>`, 24)
    + m('one_or_more', `<path d="M24,4 L15,10 L24,16 M11,4 V16" fill="none" stroke="${c}" stroke-width="1.4"/>`, 24)
    + m('zero_or_more', `<path d="M24,4 L15,10 L24,16" fill="none" stroke="${c}" stroke-width="1.4"/><circle cx="8.5" cy="10" r="3.6" fill="${bg}" stroke="${c}" stroke-width="1.3"/>`, 24);
}
const RELATION = new Set(['extension', 'composition', 'aggregation', 'dependency', 'lollipop', 'only_one', 'zero_or_one', 'one_or_more', 'zero_or_more']);
function markerFor(type, thick, id) {
  if (RELATION.has(type)) return `url(#${id}-${type})`;
  if (!type || type === 'none' || type === 'arrow_open') return '';
  if (type.includes('circle')) return `url(#${id}-circle)`;
  if (type.includes('cross')) return `url(#${id}-cross)`;
  return `url(#${id}-arrow${thick ? '-thick' : ''})`;
}

// ---------------------------------------------------------------------------------------------
// Timelines and block (layer) diagrams in Clearflow's own card look. Mermaid parses them; Clearflow
// lays them out and draws them with the same cards, group tints and lines as flowcharts.
// ---------------------------------------------------------------------------------------------
function svgOpen(theme, opts, box, id, extraDefs = '') {
  const pad = 24;
  const vx = Math.floor(box.minX - pad), vy = Math.floor(box.minY - pad);
  const width = Math.ceil(box.maxX - box.minX + pad * 2), height = Math.ceil(box.maxY - box.minY + pad * 2);
  let s = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="${vx} ${vy} ${width} ${height}" font-family='${theme.font}' role="img" aria-label="Diagram">`;
  s += `<defs>${markerDefs(theme, id)}${extraDefs}${theme.shadow ? `<filter id="ps-shadow" x="-10%" y="-10%" width="120%" height="140%"><feDropShadow dx="0" dy="1" stdDeviation="1.4" flood-color="${theme.shadow}" flood-opacity="1"/></filter>` : ''}</defs>`;
  if (opts.embedFont) s += `<style>${opts.embedFont}</style>`;
  if (opts.background) s += `<rect x="${vx}" y="${vy}" width="${width}" height="${height}" fill="${theme.bg}"/>`;
  return { s, width, height };
}
function bounds() {
  const b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  b.grow = (x, y, w = 0, h = 0) => { b.minX = Math.min(b.minX, x); b.minY = Math.min(b.minY, y); b.maxX = Math.max(b.maxX, x + w); b.maxY = Math.max(b.maxY, y + h); };
  return b;
}
function titleOf(text) { return text.match(/^\s*title\s+(.+?)\s*$/mi)?.[1] || ''; }
function sizeTo(m, w, h) {
  // Stretch a measured card to fill a cell; round shapes keep their proportions and sit centred.
  if (['circle', 'diamond'].includes(m.kind)) { m.ax += (w - m.w) / 2; m.ay += (h - m.h) / 2; return; }
  m.w = w; m.h = h;
}

async function renderTimeline(text, diagram, theme, opts) {
  const db = diagram.db;
  const dir = (text.match(/^\s*timeline\s+(TD|LR)\b/mi)?.[1] || 'LR').toUpperCase();
  if (dir !== 'LR') return null;
  const tasks = db.getTasks();
  if (!tasks.length) return null;
  const sections = db.getSections();
  const title = db.getCommonDb?.().getDiagramTitle?.() || titleOf(text);
  const COL_GAP = 18, GPAD = 14, AXIS_GAP = 22;
  const hasSections = sections.length > 0;

  // Columns: one per period, as wide as its widest event card.
  const cols = tasks.map((t, i) => {
    const events = (t.events || []).map((e, j) => { const m = { id: `e${i}-${j}`, title: clean(e), sub: [], styles: [], badges: [] }; measureNode(m, theme, {}); return m; });
    const period = clean(t.task);
    const periodLines = wrap(period, 15, 600, MAX_TEXT);
    const w = Math.min(MAX_TEXT + 28, Math.max(132, ...events.map(m => m.w), ...periodLines.map(l => textWidth(l, 15, 600) + 8)));
    return { t, events, periodLines, w, section: hasSections ? t.section : null };
  });
  const top = title ? 44 : 0;
  const groupTop = top;
  const periodTop = groupTop + (hasSections ? GROUP_TITLE_H + 6 : 0);
  const periodH = Math.max(...cols.map(c => c.periodLines.length)) * 19;
  const axisY = periodTop + periodH + 14;
  let x = 0, prev;
  const groups = [];
  for (const c of cols) {
    if (hasSections && c.section !== prev) {
      if (groups.length) x += GPAD * 2;
      groups.push({ id: 'sec' + groups.length, title: c.section || '', sub: [], styles: [], tint: theme.groups[groups.length % theme.groups.length], x0: x });
      x += GPAD;
    } else if (prev !== undefined || !hasSections) x += cols[0] === c ? 0 : COL_GAP;
    c.x = x; x += c.w; prev = c.section;
    if (hasSections) groups[groups.length - 1].x1 = x + GPAD;
    let y = axisY + AXIS_GAP;
    for (const m of c.events) { m.ax = c.x; m.ay = y; m.w = c.w; y += m.h + 10; }
    c.bottom = y - 10;
  }
  const bottom = Math.max(axisY + 8, ...cols.map(c => c.bottom)) + (hasSections ? GPAD : 0);
  for (const g of groups) Object.assign(g, { ax: g.x0, ay: groupTop, w: g.x1 - g.x0, h: bottom - groupTop });

  const b = bounds();
  b.grow(0, 0, x, 1);
  for (const g of groups) b.grow(g.ax, g.ay, g.w, g.h);
  for (const c of cols) b.grow(c.x, axisY, c.w, c.bottom - axisY);
  const xEnd = x + (hasSections ? GPAD : 0) + 18;
  b.grow(-6, axisY, xEnd + 12, 1);
  const id = 'ps' + (++uid);
  let { s, width, height } = svgOpen(theme, opts, b, id);
  const tones = theme.dark ? TONES.dark : TONES.light;
  if (title) s += `<text x="0" y="22" font-size="18" font-weight="600" fill="${theme.text}">${esc(title)}</text>`;
  for (const g of groups) s += drawGroup(g, theme, {});
  s += `<path d="M-6,${axisY} H${xEnd}" stroke="${theme.edge}" stroke-width="1.6" fill="none" marker-end="url(#${id}-arrow)"/>`;
  cols.forEach((c, i) => {
    const cx = c.x + c.w / 2;
    const accent = hasSections ? groups.find(g => g.title === (c.section || '') && c.x >= g.x0 && c.x < g.x1)?.tint.title || theme.text : theme.text;
    c.periodLines.forEach((l, k) => { s += `<text x="${r(cx)}" y="${periodTop + 15 + k * 19}" text-anchor="middle" font-size="15" font-weight="600" fill="${accent}">${esc(l)}</text>`; });
    if (c.events.length) s += `<path d="M${r(cx)},${axisY} V${axisY + AXIS_GAP}" stroke="${theme.edge}" stroke-width="1.2" stroke-dasharray="3 3" fill="none"/>`;
    s += `<circle cx="${r(cx)}" cy="${axisY}" r="5.5" fill="${theme.bg}" stroke="${accent}" stroke-width="2"/>`;
    for (const m of c.events) s += drawNode(m, theme, tones, {});
  });
  return { svg: s + '</svg>', width, height };
}

const BLOCK_GAP = 14, BLOCK_PAD = 14;
function blockRows(b, cols) {
  const rows = []; let row = [], col = 0;
  for (const c of b.children || []) {
    const span = Math.max(1, Math.min(cols, c.type === 'space' ? (c.width || 1) : (c.widthInColumns || 1)));
    if (col + span > cols && row.length) { rows.push(row); row = []; col = 0; }
    row.push({ c, col, span }); col += span;
  }
  if (row.length) rows.push(row);
  return rows;
}
function blockCols(b) {
  const n = (b.children || []).reduce((a, c) => a + (c.type === 'space' ? (c.width || 1) : (c.widthInColumns || 1)), 0);
  return b.columns > 0 ? b.columns : Math.max(1, n);
}
function blockNatural(b, models, root) {
  const GAP = blockNatural.gap;
  if (b.type === 'space') return (b._n = { w: 0, h: 0 });
  if (b.type !== 'composite') { const m = models.get(b.id); return (b._n = { w: m.w, h: m.h }); }
  const cols = blockCols(b), rows = blockRows(b, cols);
  let U = 0;
  const rowH = rows.map(row => Math.max(0, ...row.map(({ c, span }) => { const n = blockNatural(c, models); U = Math.max(U, (n.w - (span - 1) * BLOCK_GAP) / span); return n.h; })));
  U = Math.max(U, root ? 120 : 90);
  const pad = root ? 0 : BLOCK_PAD, head = root ? 0 : (b.label ? GROUP_TITLE_H + 2 : BLOCK_PAD);
  b._cols = cols; b._rows = rows; b._rowH = rowH.map(h => Math.max(h, 40)); b._head = head; b._pad = pad;
  return (b._n = { w: cols * U + (cols - 1) * BLOCK_GAP + pad * 2, h: b._rowH.reduce((a, h) => a + h, 0) + (rows.length - 1) * GAP + head + pad });
}
function blockPlace(b, x, y, w, h, models, groups) {
  if (b.type === 'space') return;
  if (b.type !== 'composite') { const m = models.get(b.id); m.ax = x; m.ay = y; sizeTo(m, w, h); return; }
  const g = groups.get(b.id); if (g) Object.assign(g, { ax: x, ay: y, w, h });
  const U = (w - b._pad * 2 - (b._cols - 1) * BLOCK_GAP) / b._cols;
  const extra = Math.max(0, h - b._n.h) / Math.max(1, b._rows.length);
  let yy = y + b._head;
  b._rows.forEach((row, i) => {
    const rh = b._rowH[i] + extra;
    for (const { c, col, span } of row) blockPlace(c, x + b._pad + col * (U + BLOCK_GAP), yy, span * U + (span - 1) * BLOCK_GAP, rh, models, groups);
    yy += rh + blockNatural.gap;
  });
}
const BLOCK_GAP_LINES = 44;
function blockRoute(a, z) {
  const ov = (a0, a1, b0, b1) => [Math.max(a0, b0), Math.min(a1, b1)];
  const [x0, x1] = ov(a.ax, a.ax + a.w, z.ax, z.ax + z.w), [y0, y1] = ov(a.ay, a.ay + a.h, z.ay, z.ay + z.h);
  if (x1 - x0 > 16) { const x = (x0 + x1) / 2, down = z.ay >= a.ay + a.h; return [{ x, y: down ? a.ay + a.h : a.ay }, { x, y: down ? z.ay : z.ay + z.h }]; }
  if (y1 - y0 > 16) { const y = (y0 + y1) / 2, right = z.ax >= a.ax + a.w; return [{ x: right ? a.ax + a.w : a.ax, y }, { x: right ? z.ax : z.ax + z.w, y }]; }
  const down = z.ay > a.ay, right = z.ax > a.ax, sx = a.ax + a.w / 2, ey = z.ay + z.h / 2;
  return [{ x: sx, y: down ? a.ay + a.h : a.ay }, { x: sx, y: ey }, { x: right ? z.ax : z.ax + z.w, y: ey }];
}

async function renderBlocks(text, diagram, theme, opts, warnings) {
  const db = diagram.db;
  const flat = db.getBlocksFlat();
  const root = flat.find(b => b.id === 'root');
  if (!root || flat.some(b => /arrow/i.test(b.type || ''))) return null;
  const { nodes: extra } = parseDirectives(text);
  const models = new Map(), groups = new Map();
  let gi = 0;
  const walk = (list, depth) => {
    for (const b of list || []) {
      if (b.type === 'space') continue;
      const ex = extra[b.id] || {};
      if (b.type === 'composite') {
        const label = b.label && b.label !== b.id ? clean(b.label) : '';
        b.label = ex.title || label;
        groups.set(b.id, { id: b.id, title: b.label, sub: ex.sub ? [ex.sub] : [], styles: [], icon: ex.icon || null, tint: theme.groups[(depth ? gi - 1 : gi++) % theme.groups.length] });
        walk(b.children, depth + 1);
        continue;
      }
      const lab = splitLabel(b.label ?? b.id);
      models.set(b.id, { id: b.id, shape: b.type === 'round' ? 'rounded' : b.type, title: ex.title || lab.title || b.id, sub: ex.sub ? [ex.sub] : lab.sub,
        icon: ex.icon || null, badges: ex.badges || [], status: ex.status || null, styles: (b.styles || []).slice() });
    }
  };
  walk(root.children, 0);
  const iconNames = [...new Set([...models.values(), ...groups.values()].map(m => m.icon).filter(Boolean))];
  const iconMap = iconNames.length ? await opts.iconResolver(iconNames) : {};
  if (theme.dark) for (const k of Object.keys(iconMap)) iconMap[k] = lightenDarkIcon(iconMap[k]);
  for (const name of iconNames) if (!iconMap[name]) warnings.push({ level: 'warn', code: 'unknown-icon', message: `Icon "${name}" was not found, so it is left out.` });
  for (const m of models.values()) measureNode(m, theme, iconMap);
  blockNatural.gap = (db.getEdges() || []).length ? BLOCK_GAP_LINES : BLOCK_GAP;
  const nat = blockNatural(root, models, true);
  blockPlace(root, 0, 0, nat.w, nat.h, models, groups);

  // Lines: straight down or across where the boxes face each other, otherwise one bend.
  const tones = theme.dark ? TONES.dark : TONES.light;
  const lines = [];
  for (const e of db.getEdges() || []) {
    const a = models.get(e.start) || groups.get(e.start), z = models.get(e.end) || groups.get(e.end);
    if (!a || !z) continue;
    const pts = blockRoute(a, z);
    const label = clean(e.label || '');
    let labelPos = null;
    if (label) {
      const [p, q] = pts, len = Math.hypot(q.x - p.x, q.y - p.y) || 1, d = Math.min(len / 2, BLOCK_GAP_LINES / 2);
      labelPos = { x: p.x + (q.x - p.x) / len * d, y: p.y + (q.y - p.y) / len * d };
    }
    lines.push({ idx: lines.length, src: e.start, dst: e.end, pts, label, lw: label ? textWidth(label, 12, 500) + 16 : 0, labelPos,
      end: e.arrowTypeEnd !== 'arrow_open', start: e.arrowTypeStart && e.arrowTypeStart !== 'arrow_open', dotted: e.pattern === 'dotted', thick: e.thickness === 'thick' });
  }
  const b = bounds();
  b.grow(0, 0, nat.w, nat.h);
  const id = 'ps' + (++uid);
  let { s, width, height } = svgOpen(theme, opts, b, id);
  const sortedGroups = [...groups.values()].sort((p, q) => q.w * q.h - p.w * p.h);
  for (const g of sortedGroups) s += drawGroup(g, theme, iconMap);
  for (const m of models.values()) s += drawNode(m, theme, tones, iconMap);
  for (const l of lines) s += `<path d="${roundedPath(l.pts, 8)}" fill="none" stroke="${theme.edge}" stroke-width="${l.thick ? 2.6 : 1.3}"${l.dotted ? ' stroke-dasharray="5 5"' : ''}${l.end ? ` marker-end="url(#${id}-arrow)"` : ''}${l.start ? ` marker-start="url(#${id}-arrow)"` : ''}/>`;
  for (const l of lines) if (l.label) s += `<g class="ps-edge-label"><rect x="${r(l.labelPos.x - l.lw / 2)}" y="${r(l.labelPos.y - 10)}" width="${r(l.lw)}" height="20" rx="10" fill="${theme.edgeLabelBg}" stroke="${theme.nodeStroke}" stroke-width="0.8"/><text x="${r(l.labelPos.x)}" y="${r(l.labelPos.y + 4.2)}" text-anchor="middle" font-size="12" font-weight="500" fill="${theme.edgeText}">${esc(l.label)}</text></g>`;
  const boxes = [...models.values()];
  warnings.push(...lintLayout(lines, boxes));
  return { svg: s + '</svg>', width, height };
}

// ---------------------------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------------------------
export async function detectType(text) {
  ensureEngines();
  const d = await globalThis.mermaid.mermaidAPI.getDiagramFromText(stripClearflowFrontmatter(text));
  return d.type;
}

function stripClearflowFrontmatter(text) { return text.replace(/^﻿/, ''); }

/**
 * Render Mermaid text to SVG.
 * options: theme, layout, curve, spacing, embedFont (string of @font-face CSS), iconResolver, background (bool)
 * Directives in the text (%% clearflow: ...) override the defaults but not explicit options with force: true.
 * Returns { svg, width, height, type, engine, warnings }
 */
export async function render(text, options = {}) {
  const res = await renderInner(text, options);
  const style = options.force && options.style ? options.style : (parseDirectives(text).global.style || options.style);
  if (style === 'sketch') {
    const theme = THEMES[res.theme] || THEMES.paper;
    res.svg = sketchSvg(res.svg, theme, options);
    res.style = 'sketch';
  }
  delete res.theme;
  return res;
}

async function renderInner(text, options = {}) {
  ensureEngines();
  const { global: dir } = parseDirectives(text);
  const opts = {
    theme: dir.theme || 'paper', layout: dir.layout || 'layered', curve: dir.curve || 'rounded', spacing: dir.spacing || 'normal',
    background: true, iconResolver: defaultIconResolver,
    ...Object.fromEntries(Object.entries(options).filter(([, v]) => v !== undefined && v !== null && v !== '')),
  };
  if (options.respectDirectives !== false) {
    for (const k of ['theme', 'layout', 'curve', 'spacing']) if (dir[k] && !options.force) opts[k] = dir[k];
  }
  const theme = THEMES[opts.theme] || THEMES.paper;
  const diagram = await globalThis.mermaid.mermaidAPI.getDiagramFromText(stripClearflowFrontmatter(text));
  const type = diagram.type;
  const warnings = [];
  if (type === 'flowchart-v2' || type === 'flowchart' || type === 'graph') {
    const out = await renderFlowchart(text, diagram, theme, opts, warnings);
    return { theme: opts.theme, ...out, type: 'flowchart', engine: 'clearflow', warnings };
  }
  const own = OWN_TYPES[type];
  if (own && opts.engine !== 'mermaid') {
    try {
      const out = await own(text, diagram, theme, opts, warnings);
      if (out) return { theme: opts.theme, ...out, type, engine: 'clearflow', warnings: [...warnings, ...lintSource(text, null)] };
    } catch (e) { console.warn('Clearflow fell back to Mermaid:', e); }
    warnings.length = 0;
  }
  const graphType = GRAPH_TYPES[type];
  if (graphType && opts.engine !== 'mermaid') {
    try {
      const out = await renderFlowchart(text, diagram, theme, opts, warnings, graphType);
      return { theme: opts.theme, ...out, type: graphType, engine: 'clearflow', warnings };
    } catch (e) { warnings.length = 0; /* fall back to Mermaid's own drawing */ }
  }
  return { theme: opts.theme, ...(await renderWithMermaid(text, theme, opts)), type, engine: 'mermaid', warnings: lintSource(text, null) };
}

const OWN_TYPES = { timeline: renderTimeline, block: renderBlocks };
const GRAPH_TYPES = { stateDiagram: 'state', 'stateDiagram-v2': 'state', classDiagram: 'class', 'classDiagram-v2': 'class', er: 'er', erDiagram: 'er' };

// State, class and ER diagrams use the same layout and canvas as flowcharts; this maps each
// Mermaid node onto Clearflow's node model.
const clean = t => decode(String(t ?? '').replace(/^\\/, '').replace(/<[^>]+>/g, '')).trim();
function graphNode(dtype, n, m) {
  if (n.shape === 'note') return { title: clean(n.label), sub: [] };
  if (dtype === 'state') {
    if (n.shape === 'noteGroup') return { hiddenGroup: true, title: '' };
    if (n.shape === 'roundedWithTitle') return { title: clean(n.label) || n.id };
    if (n.shape === 'note') return { title: clean(n.label), sub: [] };
    if (['stateStart', 'stateEnd', 'choice', 'fork', 'join'].includes(n.shape)) return { title: '', sub: [] };
    const desc = (Array.isArray(n.description) ? n.description : n.description ? [n.description] : []).map(clean).filter(Boolean);
    return { shape: m.shape === 'rect' ? 'rounded' : m.shape, title: m.title && m.title !== n.id ? m.title : clean(n.label) || n.id, sub: m.sub.length ? m.sub : desc, round: true };
  }
  if (dtype === 'class') {
    const ann = (n.annotations || [])[0] || null;
    return { title: clean(n.label || n.id), annotation: ann, sections: [(n.members || []).map(x => clean(x.text)), (n.methods || []).map(x => clean(x.text))], keepEmpty: false,
      members: (n.members || []).map(x => clean(x.text)), methods: (n.methods || []).map(x => clean(x.text)) };
  }
  if (dtype === 'er') {
    const attrs = (n.attributes || []).map(a => [a.type, a.name, (a.keys || []).join(','), a.comment ? `"${a.comment}"` : ''].filter((c, i) => c || i < 2));
    const anyKeys = (n.attributes || []).some(a => (a.keys || []).length);
    return { title: n.alias || clean(n.label), sections: [attrs], keyCol: anyKeys ? 2 : -1, tintIndex: n.colorIndex || 0,
      attrs: (n.attributes || []).map(a => [a.type, a.name, ...(a.keys || []).length ? [(a.keys || []).join(',')] : [], ...a.comment ? [`"${a.comment}"`] : []].join(' ')) };
  }
  return {};
}

async function renderWithMermaid(text, theme, opts) {
  const m = globalThis.mermaid;
  const id = 'psm' + (++uid);
  const body = text.replace(/^---[\s\S]*?---\s*/m, '');
  const init = { theme: 'base', themeVariables: mermaidThemeVariables(theme), fontFamily: theme.font,
    flowchart: { curve: opts.curve === 'smooth' ? 'basis' : opts.curve === 'straight' ? 'linear' : 'step', padding: 14 },
    sequence: { actorMargin: 56, width: 120, height: 44, boxMargin: 12, messageMargin: 36, noteMargin: 12, messageFontSize: 13, actorFontSize: 14, noteFontSize: 13, useMaxWidth: false },
    er: { useMaxWidth: false }, class: { useMaxWidth: false }, state: { useMaxWidth: false }, gantt: { useMaxWidth: false } };
  const src = `%%{init: ${JSON.stringify(init)}}%%\n${body}`;
  const { svg } = await m.render(id, src);
  // Normalise size and paint the background so exports look the same everywhere.
  const vb = svg.match(/viewBox="([-\d.]+)\s+([-\d.]+)\s+([\d.]+)\s+([\d.]+)"/);
  let width = 800, height = 600, out = svg;
  if (vb) {
    const [x, y, w, h] = vb.slice(1).map(Number);
    const pad = 16;
    width = Math.ceil(w + pad * 2); height = Math.ceil(h + pad * 2);
    out = out.replace(/<svg([^>]*?)style="[^"]*"/, '<svg$1')
      .replace(/viewBox="[^"]*"/, `viewBox="${x - pad} ${y - pad} ${width} ${height}"`)
      .replace(/<svg([^>]*?)width="[^"]*"/, '<svg$1')
      .replace(/<svg /, `<svg width="${width}" height="${height}" `);
    if (opts.background) out = out.replace(/(<svg[^>]*>)/, `$1<rect x="${x - pad}" y="${y - pad}" width="${width}" height="${height}" fill="${theme.bg}"/>`);
  }
  if (opts.embedFont) out = out.replace(/(<svg[^>]*>)/, `$1<style>${opts.embedFont}</style>`);
  return { svg: out, width, height };
}

async function renderFlowchart(text, diagram, theme, opts, warnings, dtype = 'flowchart') {
  const db = diagram.db;
  const data = db.getData();
  const dirLine = text.match(/^\s*direction\s+(TB|TD|LR|RL|BT)\s*$/mi)?.[1];
  const direction = ((dtype === 'flowchart' ? db.getDirection?.() : dirLine) || 'TB').toUpperCase();
  // ER node ids look like "entity-ORDER-1"; the canvas and the code use the entity name.
  const nid = id => (dtype === 'er' ? String(id).match(/^entity-(.+)-\d+$/)?.[1] ?? id : id);
  const { nodes: extra } = parseDirectives(text);
  const classes = db.getClasses?.() || new Map();
  const tones = theme.dark ? TONES.dark : TONES.light;

  // Build our node and group models.
  const byId = new Map();
  const groups = [];
  const leaves = [];
  // "state X <<choice>>" written after X was first used leaves Mermaid's node as a plain rect.
  const lateKinds = {};
  if (dtype === 'state') for (const mm of text.matchAll(/^\s*state\s+(\S+)\s*<<(choice|fork|join)>>\s*$/gmi)) lateKinds[mm[1]] = mm[2].toLowerCase();
  for (const n0 of data.nodes) {
    const n = dtype === 'er' ? { ...n0, id: nid(n0.id) } : lateKinds[n0.id] && n0.shape === 'rect' ? { ...n0, shape: lateKinds[n0.id] } : n0;
    const lab = splitLabel(n.label);
    const ex = extra[n.id] || {};
    const styles = [...(n.cssStyles || [])];
    for (const c of String(n.cssClasses || '').split(/\s+/)) {
      const cls = classes.get ? classes.get(c) : classes[c];
      if (cls && c !== 'default') styles.unshift(...(cls.styles || []));
    }
    const m = {
      id: n.id, parent: n.parentId || null, isGroup: !!n.isGroup, shape: n.shape,
      title: ex.title || lab.title || (n.isGroup ? '' : n.id), sub: ex.sub ? [ex.sub] : lab.sub,
      icon: ex.icon || (n.icon ? (n.icon.includes(':') ? n.icon : 'lucide:' + n.icon) : null),
      iconStyle: ex.iconstyle || (n.shape === 'icon' || n.shape === 'iconSquare' || n.shape === 'iconCircle' ? 'large' : null),
      badges: ex.badges || [], status: ex.status || null, styles, children: [],
    };
    if (n.shape === 'icon' || n.shape === 'iconSquare' || n.shape === 'iconCircle' || n.shape === 'iconRounded') m.shape = 'card';
    if (dtype !== 'flowchart') {
      Object.assign(m, graphNode(dtype, n, m));
      if (ex.title) m.title = ex.title;
      if (ex.sub) m.sub = [ex.sub];
      m.horizontalFlow = direction === 'LR' || direction === 'RL';
    }
    byId.set(n.id, m);
    (m.isGroup ? groups : leaves).push(m);
  }
  for (const m of byId.values()) if (m.parent && byId.has(m.parent)) byId.get(m.parent).children.push(m);

  // Icons
  const iconNames = [...new Set([...byId.values()].map(m => m.icon).filter(Boolean))];
  const iconMap = iconNames.length ? await opts.iconResolver(iconNames) : {};
  if (theme.dark) for (const k of Object.keys(iconMap)) iconMap[k] = lightenDarkIcon(iconMap[k]);
  for (const name of iconNames) if (!iconMap[name]) warnings.push({ level: 'warn', code: 'unknown-icon', message: `Icon "${name}" was not found, so it is left out.` });

  for (const m of leaves) measureNode(m, theme, iconMap);

  // Group tints: each top-level group gets the next tint; nested groups inherit and get lighter.
  let gi = 0;
  const depthOf = g => { let d = 0, p = g.parent; while (p && byId.get(p)) { d++; p = byId.get(p).parent; } return d; };
  for (const g of groups) {
    const d = depthOf(g);
    if (d === 0) g.tint = theme.groups[gi++ % theme.groups.length];
  }
  for (const g of groups) if (!g.tint) { let p = byId.get(g.parent); while (p && !p.tint) p = byId.get(p.parent); g.tint = p?.tint || theme.groups[0]; }

  // ELK graph
  const toElk = m => {
    if (m.isGroup && m.hiddenGroup) return { id: m.id, layoutOptions: { 'elk.padding': '[top=4,left=4,bottom=4,right=4]' }, children: m.children.map(toElk) };
    if (m.isGroup) {
      return {
        id: m.id,
        layoutOptions: { 'elk.padding': `[top=${GROUP_TITLE_H + 8},left=16,bottom=16,right=16]`, 'elk.nodeSize.constraints': 'MINIMUM_SIZE', 'elk.nodeSize.minimum': `(${Math.max(m.children.length ? 0 : 220, Math.ceil(textWidth(m.title.toUpperCase(), 12, 600) * 1.05 + 40))},${m.children.length ? 40 : 110})` },
        children: m.children.map(toElk),
      };
    }
    return { id: m.id, width: m.w, height: m.h };
  };
  const roots = [...byId.values()].filter(m => !m.parent || !byId.has(m.parent));
  const edges = data.edges.map((e, i) => {
    const lab = splitLabel(e.label).title ? String(e.label).replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '').trim() : '';
    const label = decode(lab);
    const lw = label ? textWidth(label, 12, 500) + 14 : 0;
    const rel = dtype === 'class' || dtype === 'er';
    const endLabels = dtype === 'class' ? [clean(e.startLabelRight), clean(e.endLabelLeft)] : ['', ''];
    const noteEdge = /note-edge/.test(e.classes || '') || [e.start, e.end].some(x => byId.get(nid(x))?.shape === 'note');
    if (dtype !== 'flowchart') return { id: 'e' + i, idx: i, src: nid(e.start), dst: nid(e.end), label, lw, type: noteEdge ? 'none' : rel ? e.arrowTypeEnd : (e.arrowTypeEnd || 'arrow_point'), startType: rel ? e.arrowTypeStart : 'none',
      dotted: noteEdge || e.pattern === 'dashed' || e.pattern === 'dotted', note: noteEdge, thick: false, invisible: false, styles: [], endLabels };
    return { id: 'e' + i, idx: i, src: e.start, dst: e.end, label, lw, type: e.arrowTypeEnd || e.type, startType: e.arrowTypeStart, pattern: e.pattern || e.stroke, thick: (e.thickness || e.stroke) === 'thick', dotted: (e.pattern || e.stroke) === 'dotted', invisible: e.stroke === 'invisible' || e.pattern === 'invisible', styles: e.style || [] };
  });
  const edgePairs = edges.map(e => [e.src, e.dst]);
  const noteEdges = edges.filter(e => e.note).map(e => e.idx);
  for (let i = edges.length - 1; i >= 0; i--) if (!byId.has(edges[i].src) || !byId.has(edges[i].dst)) edges.splice(i, 1);

  const graph = {
    id: 'root',
    layoutOptions: elkOptions(opts, direction),
    children: roots.map(toElk),
    edges: edges.map(e => ({ id: e.id, sources: [e.src], targets: [e.dst], labels: e.label ? [{ text: e.label, width: e.lw, height: 20 }] : [] })),
  };
  // Radial and organic layouts do not handle nested groups; flatten them and draw group outlines around members.
  const flat = opts.layout === 'radial' || opts.layout === 'organic';
  if (flat) {
    graph.children = leaves.map(m => ({ id: m.id, width: m.w, height: m.h }));
    graph.edges = graph.edges.filter(e => !byId.get(e.sources[0]).isGroup && !byId.get(e.targets[0]).isGroup);
  }

  const laid = await elk.layout(graph);

  // Absolute positions
  const pos = new Map();
  const walk = (node, ox, oy) => {
    for (const c of node.children || []) {
      const ax = ox + (c.x || 0), ay = oy + (c.y || 0);
      pos.set(c.id, { ax, ay, w: c.width, h: c.height, node: c });
      walk(c, ax, ay);
    }
  };
  walk(laid, 0, 0);
  for (const [id, p] of pos) { const m = byId.get(id); if (m) Object.assign(m, { ax: p.ax, ay: p.ay, w: p.w, h: p.h }); }

  // Boxes moved by hand (`%% id: at=x,y`, or opts.positions while dragging) keep their centre.
  const moved = new Set();
  for (const m of leaves) {
    const at = opts.positions?.[m.id] || parseAt(extra[m.id]?.at);
    if (!at || m.ax === undefined) continue;
    m.ax = at.x - m.w / 2; m.ay = at.y - m.h / 2;
    moved.add(m.id);
  }
  for (const g of groups) {
    const at = opts.positions?.[g.id] || parseAt(extra[g.id]?.at);
    if (!at || g.children.some(c => c.ax !== undefined) || g.w === undefined) continue;
    g.ax = at.x - g.w / 2; g.ay = at.y - g.h / 2;
    moved.add(g.id);
  }
  if (moved.size && !flat) {
    // Re-fit the groups that hold a moved box, innermost first.
    const holds = g => { const stack = [...g.children]; while (stack.length) { const c = stack.pop(); if (moved.has(c.id)) return true; stack.push(...c.children); } return false; };
    for (const g of [...groups].sort((a, b) => depthOf(b) - depthOf(a))) {
      if (!holds(g)) continue;
      const ms = g.children.filter(c => c.ax !== undefined && c.w);
      if (!ms.length) continue;
      const x0 = Math.min(...ms.map(c => c.ax)) - 16, y0 = Math.min(...ms.map(c => c.ay)) - GROUP_TITLE_H - 8;
      const x1 = Math.max(...ms.map(c => c.ax + c.w)) + 16, y1 = Math.max(...ms.map(c => c.ay + c.h)) + 16;
      const minW = Math.ceil(textWidth(g.title.toUpperCase(), 12, 600) * 1.05 + 40);
      Object.assign(g, { ax: x0, ay: y0, w: Math.max(x1 - x0, minW), h: y1 - y0 });
      moved.add(g.id);
    }
  }

  if (flat) {
    // Fit each group around its members (deepest first).
    const sorted = [...groups].sort((a, b) => depthOf(b) - depthOf(a));
    for (const g of sorted) {
      const members = [...byId.values()].filter(m => m.parent === g.id && m.ax !== undefined);
      if (!members.length) { Object.assign(g, { ax: 0, ay: 0, w: 220, h: 110 }); continue; }
      const x0 = Math.min(...members.map(m => m.ax)) - 16, y0 = Math.min(...members.map(m => m.ay)) - GROUP_TITLE_H - 8;
      const x1 = Math.max(...members.map(m => m.ax + m.w)) + 16, y1 = Math.max(...members.map(m => m.ay + m.h)) + 16;
      Object.assign(g, { ax: x0, ay: y0, w: x1 - x0, h: y1 - y0 });
    }
  }

  // Edge geometry
  const edgeOffsets = new Map();
  const collect = (node, ox, oy) => {
    for (const e of node.edges || []) edgeOffsets.set(e.id, { e, ox, oy });
    for (const c of node.children || []) collect(c, ox + (c.x || 0), oy + (c.y || 0));
  };
  collect(laid, 0, 0);
  const containerOffset = id => (id && id !== 'root' && pos.get(id)) ? { x: pos.get(id).ax, y: pos.get(id).ay } : { x: 0, y: 0 };
  const drawnEdges = [];
  for (const e of edges) {
    const rec = edgeOffsets.get(e.id);
    const s = byId.get(e.src), t = byId.get(e.dst);
    let pts = null, labelPos = null;
    const sec = rec?.e.sections?.[0];
    const touched = moved.has(e.src) || moved.has(e.dst);
    if (sec && ELK_ROUTED.has(opts.layout) && !touched) {
      const off = rec.e.container !== undefined ? containerOffset(rec.e.container) : { x: rec.ox, y: rec.oy };
      pts = [sec.startPoint, ...(sec.bendPoints || []), sec.endPoint].map(p => ({ x: p.x + off.x, y: p.y + off.y }));
      const L = rec.e.labels?.[0];
      if (L && L.x !== undefined) labelPos = { x: L.x + off.x + L.width / 2, y: L.y + off.y + L.height / 2 };
    }
    if (!pts) {
      if (s.ax === undefined || t.ax === undefined) continue;
      const sc = { x: s.ax + s.w / 2, y: s.ay + s.h / 2 }, tc = { x: t.ax + t.w / 2, y: t.ay + t.h / 2 };
      if (touched && ELK_ROUTED.has(opts.layout) && opts.curve !== 'straight' && s !== t) { pts = orthoRoute(s, t, direction === 'LR' || direction === 'RL'); e.rerouted = true; }
      else pts = [clipToShape(s, tc), clipToShape(t, sc)];
    }
    if (pts.length > 1) {
      // ELK routes to the bounding box; pull the ends onto round, diamond and slanted outlines.
      if (ROUND_ENDS.includes(s.kind)) pts[0] = snapToOutline(s, pts[0], pts[1]);
      if (ROUND_ENDS.includes(t.kind)) pts[pts.length - 1] = snapToOutline(t, pts[pts.length - 1], pts[pts.length - 2]);
    }
    if (!labelPos && e.label) {
      // Middle of the longest segment.
      let best = 0, bi = 0;
      for (let i = 0; i < pts.length - 1; i++) { const d = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y); if (d > best) { best = d; bi = i; } }
      labelPos = { x: (pts[bi].x + pts[bi + 1].x) / 2, y: (pts[bi].y + pts[bi + 1].y) / 2 };
    }
    drawnEdges.push({ ...e, pts, labelPos });
  }

  spreadPorts(drawnEdges.filter(e => e.rerouted), byId);

  // Bounds
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const grow = (x, y) => { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); };
  for (const m of byId.values()) if (m.ax !== undefined && m.w) { grow(m.ax, m.ay); grow(m.ax + m.w, m.ay + m.h); }
  for (const e of drawnEdges) { for (const p of e.pts) grow(p.x, p.y); if (e.labelPos) { grow(e.labelPos.x - e.lw / 2, e.labelPos.y - 10); grow(e.labelPos.x + e.lw / 2, e.labelPos.y + 10); } }
  if (!isFinite(minX)) { minX = minY = 0; maxX = maxY = 100; }
  const pad = 24;
  const vx = Math.floor(minX - pad), vy = Math.floor(minY - pad);
  const width = Math.ceil(maxX - minX + pad * 2), height = Math.ceil(maxY - minY + pad * 2);

  // SVG
  const id = 'ps' + (++uid);
  const strokeW = 1.3;
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="${vx} ${vy} ${width} ${height}" font-family='${theme.font}' role="img" aria-label="Diagram">`;
  svg += `<defs>${markerDefs(theme, id)}${dtype === 'flowchart' ? '' : relationMarkers(theme, id)}${theme.shadow ? `<filter id="ps-shadow" x="-10%" y="-10%" width="120%" height="140%"><feDropShadow dx="0" dy="1" stdDeviation="1.4" flood-color="${theme.shadow}" flood-opacity="1"/></filter>` : ''}</defs>`;
  if (opts.embedFont) svg += `<style>${opts.embedFont}</style>`;
  if (opts.background) svg += `<rect x="${vx}" y="${vy}" width="${width}" height="${height}" fill="${theme.bg}"/>`;
  const sortedGroups = [...groups].filter(g => g.w && !g.hiddenGroup).sort((a, b) => depthOf(a) - depthOf(b));
  for (const g of sortedGroups) svg += drawGroup(g, theme, iconMap);
  svg += `<g class="ps-edges" fill="none" stroke="${theme.edge}" stroke-linecap="round" stroke-linejoin="round">`;
  for (const e of drawnEdges) {
    if (e.invisible) continue;
    const st = styleOf({ styles: e.styles });
    const d = opts.curve === 'smooth' ? smoothPath(e.pts) : opts.curve === 'straight' ? roundedPath(e.pts, 0) : roundedPath(e.pts, 9);
    const me = markerFor(e.type, e.thick, id), ms = markerFor(e.startType, e.thick, id);
    e.d = d;
    svg += `<path data-edge="${e.idx}" d="${d}" stroke-width="${e.thick ? 2.6 : strokeW}"${e.dotted ? ' stroke-dasharray="5 5"' : ''}${st.stroke ? ` stroke="${st.stroke}"` : ''}${me ? ` marker-end="${me}"` : ''}${ms ? ` marker-start="${ms}"` : ''}/>`;
  }
  svg += '</g>';
  if (opts.interactive) {
    // Wide invisible strokes, so lines are easy to click in the editor.
    svg += '<g class="ps-hits" fill="none" stroke="transparent" stroke-width="14" pointer-events="stroke">';
    for (const e of drawnEdges) if (e.d) svg += `<path class="ps-hit" data-edge="${e.idx}" d="${e.d}"/>`;
    svg += '</g>';
  }
  for (const m of leaves) if (m.ax !== undefined) svg += drawNode(m, theme, tones, iconMap);
  for (const e of drawnEdges) {
    if (!e.label || !e.labelPos || e.invisible) continue;
    const { x, y } = e.labelPos;
    svg += `<g class="ps-edge-label" data-edge="${e.idx}"><rect x="${r(x - e.lw / 2)}" y="${r(y - 10)}" width="${r(e.lw)}" height="20" rx="10" fill="${theme.edgeLabelBg}" stroke="${theme.dark ? theme.nodeStroke : theme.nodeStroke}" stroke-width="0.8"/><text x="${r(x)}" y="${r(y + 4.2)}" text-anchor="middle" font-size="12" font-weight="500" fill="${theme.edgeText}">${esc(e.label)}</text></g>`;
  }
  for (const e of drawnEdges) {
    if (!e.endLabels || e.invisible) continue;
    e.endLabels.forEach((t, end) => {
      if (!t) return;
      const a = end ? e.pts[e.pts.length - 1] : e.pts[0], b = end ? e.pts[e.pts.length - 2] : e.pts[1];
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1, ux = (b.x - a.x) / len, uy = (b.y - a.y) / len;
      const x = a.x + ux * 26 - uy * 11, y = a.y + uy * 26 + ux * 11;
      svg += `<text x="${r(x)}" y="${r(y + 4)}" text-anchor="middle" font-size="11.5" font-weight="500" fill="${theme.edgeText}" paint-order="stroke" stroke="${theme.bg}" stroke-width="3">${esc(t)}</text>`;
    });
  }
  svg += '</svg>';

  const lintNodes = leaves.filter(m => !['start', 'end', 'choice', 'bar', 'note'].includes(m.kind));
  // Start/end dots and bars count as boxes for density; notes and their dotted lines do not.
  const lintEdges = edges.filter(e => !e.note);
  warnings.push(...lintSource(text, { nodes: leaves.filter(m => m.kind !== 'note'), groups: groups.filter(g => !g.hiddenGroup), edges: lintEdges }), ...lintLayout(drawnEdges, lintNodes));
  // Where everything ended up, for the editor's drag and drop.
  const boxes = {};
  for (const m of byId.values()) {
    if (m.ax === undefined || !m.w) continue;
    boxes[m.id] = { x: m.ax, y: m.ay, w: m.w, h: m.h, group: m.isGroup, parent: m.parent && byId.has(m.parent) ? m.parent : null, pinned: moved.has(m.id) && !m.isGroup,
      title: m.title, sub: m.sub, kind: m.kind || null, shape: m.shape, icon: m.icon, badges: m.badges, status: m.status, empty: m.isGroup && !m.children.length,
      hidden: !!m.hiddenGroup, annotation: m.annotation || null, members: m.members, methods: m.methods, attrs: m.attrs };
  }
  const lines = drawnEdges.map(e => ({ idx: e.idx, src: e.src, dst: e.dst, label: e.label, pts: e.pts, labelPos: e.labelPos, lw: e.lw, dotted: e.dotted, thick: e.thick, end: e.type, start: e.startType, note: !!e.note, endLabels: e.endLabels }));
  return { svg, width, height, layout: { x: vx, y: vy, boxes, lines, edgePairs, noteEdges } };
}

/** Readability checks without drawing anything. */
export async function check(text, options = {}) {
  const res = await render(text, options);
  return res.warnings;
}
