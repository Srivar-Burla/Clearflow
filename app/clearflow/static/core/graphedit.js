// Canvas edits for state, class and ER (data model) diagrams.
//
// Like flowedit.js, every operation takes the Mermaid text and returns new text, rewriting only
// the lines it has to so the rest of the code stays as the person (or an AI) wrote it. The editor
// calls setLayout() after each drawing so operations can tell start/end dots, groups and notes apart.

const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const COMMENT = /^\s*%%/;
const split = text => ({ eol: text.includes('\r\n') ? '\r\n' : '\n', ls: text.split(/\r?\n/) });
const fmtValue = v => { v = String(v); return /[\s"]/.test(v) || !v ? '"' + v.replace(/"/g, "'") + '"' : v; };

let layout = { boxes: {}, edgePairs: [], noteEdges: [] };
export function setLayout(l) { layout = l || { boxes: {}, edgePairs: [], noteEdges: [] }; }
const box = id => layout.boxes?.[id];

// `%% id: key=value` directives (same format as flowcharts).
export function setNodeKey(text, id, key, value) {
  const { eol, ls } = split(text);
  const re = new RegExp('^(\\s*%%\\s*' + reEsc(id) + '\\s*:)(.*)$');
  const kre = new RegExp('\\s*\\b' + key + '=("[^"]*"|\'[^\']*\'|\\S+)', 'g');
  const vals = value === null || value === undefined ? [] : Array.isArray(value) ? value : [value];
  const add = vals.map(v => ` ${key}=${fmtValue(v)}`).join('');
  const i = ls.findIndex(l => re.test(l));
  if (i >= 0) {
    const [, head, rest] = ls[i].match(re);
    const body = rest.replace(kre, '').trimEnd() + add;
    if (!body.trim()) ls.splice(i, 1); else ls[i] = head + (body.startsWith(' ') ? body : ' ' + body);
    return ls.join(eol);
  }
  if (!add) return text;
  let at = 0;
  for (let j = 0; j < ls.length; j++) { if (COMMENT.test(ls[j])) at = j + 1; else if (ls[j].trim()) break; }
  ls.splice(at, 0, `%% ${id}:${add}`);
  return ls.join(eol);
}
const withAt = (text, id, at) => at ? setNodeKey(text, id, 'at', `${Math.round(at.x)},${Math.round(at.y)}`) : text;

// Identifier tokens outside quotes. Names may contain letters, digits, _ and (for ER) -.
const NAME = '[\\p{L}\\p{N}_-]';
const tokenRe = id => new RegExp(`(?<!${NAME})${reEsc(id)}(?!${NAME})`, 'gu');
function outsideQuotes(line, fn) { return line.split(/("[^"]*")/).map((part, i) => i % 2 ? part : fn(part)).join(''); }
const mentions = (line, id) => !COMMENT.test(line) && line.split(/"[^"]*"/).some(p => tokenRe(id).test(p));
const dropDirectives = (ls, id) => ls.filter(l => !new RegExp('^\\s*%%\\s*' + reEsc(id) + '\\s*:').test(l));

// Names on removed lines that would otherwise vanish from the diagram get a line of their own.
// `removed` are the lines taken out; `ends` gives the box names a line connects.
const ends = l => { const t = l.match(TRANSITION); if (t) return [t[2], t[3]].filter(x => x !== '[*]'); const c = parseRelation(l); if (c) return [c.tail, c.head]; const e = parseErRelation(l); return e ? [e.a, e.b] : []; };
function keepNames(ls, removed, gone, bare) {
  const names = new Set(removed.flatMap(ends));
  for (const n of names) if (!gone.includes(n) && bare(n) && !ls.some(l => mentions(l, n))) appendTop(ls, [bare(n)]);
  return ls;
}

export function renameId(text, from, to) {
  if (!to || from === to) return text;
  const { eol, ls } = split(text);
  const dre = new RegExp('^(\\s*%%\\s*)' + reEsc(from) + '(\\s*:)');
  return ls.map(l => COMMENT.test(l) ? l.replace(dre, `$1${to}$2`) : outsideQuotes(l, p => p.replace(tokenRe(from), to))).join(eol);
}
export function nameFrom(title, fallback) {
  const n = String(title || '').trim().replace(/\s+/g, '_').replace(/[^\p{L}\p{N}_-]/gu, '');
  return n && !/^\d/.test(n) ? n : fallback;
}
export function newId(text, prefix) {
  const { ls } = split(text);
  let k = 1;
  while (ls.some(l => mentions(l, prefix + k) || l.match(/^\s*%%\s*([\w.-]+)\s*:/)?.[1] === prefix + k)) k++;
  return prefix + k;
}

// Lines between `open` (a line index ending in "{") and its closing "}".
function blockEnd(ls, open) {
  let depth = 0;
  for (let i = open; i < ls.length; i++) {
    if (COMMENT.test(ls[i])) continue;
    const t = ls[i].replace(/"[^"]*"/g, '');
    depth += (t.match(/\{/g) || []).length - (t.match(/\}/g) || []).length;
    if (depth <= 0 && i > open) return i;
    if (depth <= 0 && i === open && t.includes('}')) return i;
  }
  return ls.length - 1;
}
const indentOf = l => l.match(/^\s*/)[0];
function headerIndex(ls) { return ls.findIndex(l => l.trim() && !COMMENT.test(l)); }
// Append lines at the end of the document (top level), keeping trailing blank lines last.
function appendTop(ls, lines, indent = '  ') {
  let at = ls.length;
  while (at > 0 && !ls[at - 1].trim()) at--;
  ls.splice(at, 0, ...lines.map(l => indent + l));
}

// =============================================================================================
// State diagrams
// =============================================================================================
const TRANSITION = /^(\s*)(\[\*\]|[\p{L}\p{N}_.-]+)\s*-->\s*(\[\*\]|[\p{L}\p{N}_.-]+)\s*(?::\s*(.*?))?\s*$/u;
const isStartEnd = id => ['start', 'end'].includes(box(id)?.kind);

function stateBlocks(ls) {
  const out = new Map();
  ls.forEach((l, i) => {
    const m = !COMMENT.test(l) && l.match(/^\s*state\s+(?:"[^"]*"\s+as\s+)?([\p{L}\p{N}_.-]+)\s*\{\s*$/u);
    if (m) out.set(m[1], { open: i, close: blockEnd(ls, i) });
  });
  return out;
}
// Lines that belong directly to a scope (null = top level), skipping nested blocks.
function scopeLines(ls, scope) {
  const blocks = stateBlocks(ls);
  let from = 0, to = ls.length;
  if (scope) { const b = blocks.get(scope); if (!b) return []; from = b.open + 1; to = b.close; }
  const out = [];
  for (let i = from; i < to; i++) {
    const nested = [...blocks.values()].find(b => b.open === i);
    if (nested) { i = nested.close; continue; }
    out.push(i);
  }
  return out;
}
function insertInScope(ls, scope, lines) {
  const b = scope && stateBlocks(ls).get(scope);
  if (!b) return appendTop(ls, lines);
  ls.splice(b.close, 0, ...lines.map(l => indentOf(ls[b.open]) + '  ' + l));
}
const transitions = ls => ls.map((l, i) => !COMMENT.test(l) && l.match(TRANSITION) ? i : -1).filter(i => i >= 0);
const nonNoteIndex = idx => { const notes = new Set(layout.noteEdges || []); if (notes.has(idx)) return -1; let k = 0; for (let i = 0; i < idx; i++) if (!notes.has(i)) k++; return k; };

export const State = {
  type: 'state',
  setNodeKey,
  ok: text => { const n = transitions(split(text).ls).length; return n === (layout.edgePairs || []).length - (layout.noteEdges || []).length; },
  addNode(text, { label = 'State', kind = 'state', group = null, at = null } = {}) {
    const { eol, ls } = split(text);
    const id = newId(text, kind === 'choice' ? 'choice' : kind === 'fork' || kind === 'join' ? kind : 's');
    const scope = group && box(group)?.group ? group : null;
    const lines = ['choice', 'fork', 'join'].includes(kind) ? [`state ${id} <<${kind}>>`]
      : [label && label !== id ? `state "${label.replace(/"/g, "'")}" as ${id}` : id];
    if (kind === 'start') lines.push(`[*] --> ${id}`);
    if (kind === 'end') lines.push(`${id} --> [*]`);
    insertInScope(ls, scope, lines);
    return { text: withAt(ls.join(eol), id, at), id };
  },
  // A start or end dot dropped onto a state: "[*] --> X" or "X --> [*]".
  addTerminal(text, id, kind) {
    const { eol, ls } = split(text);
    insertInScope(ls, box(id)?.parent || null, [kind === 'start' ? `[*] --> ${id}` : `${id} --> [*]`]);
    return ls.join(eol);
  },
  addGroup(text, { title = 'Composite', at = null, parent = null } = {}) {
    const { eol, ls } = split(text);
    const id = newId(text, 'group');
    insertInScope(ls, parent && box(parent)?.group ? parent : null, [`state "${title.replace(/"/g, "'")}" as ${id} {`, '}']);
    return { text: withAt(ls.join(eol), id, at), id };
  },
  addEdge(text, a, b) {
    if (box(b)?.kind === 'start' || box(a)?.kind === 'end') return text;
    const { eol, ls } = split(text);
    const ref = id => isStartEnd(id) ? '[*]' : id;
    const pa = box(a)?.parent || null, pb = box(b)?.parent || null;
    const scope = isStartEnd(a) ? pa : isStartEnd(b) ? pb : pa === pb ? pa : null;
    insertInScope(ls, scope, [`${ref(a)} --> ${ref(b)}`]);
    return ls.join(eol);
  },
  setNodeText(text, id, title, sub) {
    const { eol, ls } = split(text);
    const scope = box(id)?.parent || null;
    const g = box(id)?.group;
    const decl = new RegExp(`^(\\s*state\\s+)(?:"[^"]*"\\s+as\\s+)?${reEsc(id)}(\\s*\\{?\\s*)$`, 'u');
    const label = title && title !== id ? `"${title.replace(/"/g, "'")}" as ` : '';
    let i = ls.findIndex(l => !COMMENT.test(l) && decl.test(l));
    if (i >= 0) ls[i] = ls[i].replace(decl, (_, a, b) => a + label + id + b);
    else if (label) {
      // A bare mention, e.g. "Idle" on a line of its own, becomes the declaration.
      const bare = ls.findIndex(l => l.trim() === id);
      if (bare >= 0) ls[bare] = indentOf(ls[bare]) + `state ${label}${id}`;
      else insertInScope(ls, scope, [`state ${label}${id}`]);
    }
    if (sub !== undefined && !g) {
      const dre = new RegExp(`^\\s*${reEsc(id)}\\s*:(?!:)`);
      const keep = ls.filter(l => COMMENT.test(l) || !dre.test(l));
      ls.length = 0; ls.push(...keep);
      if (sub.trim()) {
        const at = ls.findIndex(l => !COMMENT.test(l) && (decl.test(l) || l.trim() === id));
        const line = `${id} : ${sub.trim()}`;
        if (at >= 0) ls.splice(at + 1, 0, indentOf(ls[at]) + line); else insertInScope(ls, scope, [line]);
      }
    }
    return ls.join(eol);
  },
  deleteNode(text, id) {
    let { eol, ls } = split(text);
    const b = box(id);
    if (b?.kind === 'start' || b?.kind === 'end') {
      const re = b.kind === 'start' ? /^\s*\[\*\]\s*-->/ : /-->\s*\[\*\]\s*(:.*)?$/;
      const own = new Set(scopeLines(ls, b.parent || null).filter(i => !COMMENT.test(ls[i]) && re.test(ls[i])));
      return ls.filter((_, i) => !own.has(i)).join(eol);
    }
    const blk = stateBlocks(ls).get(id);
    if (blk) {
      for (let i = blk.open + 1; i < blk.close; i++) ls[i] = ls[i].replace(/^ {2}/, '');
      ls.splice(blk.close, 1); ls.splice(blk.open, 1);
    }
    // Notes may span lines: "note right of X" ... "end note".
    const out = [], removed = [];
    for (let i = 0; i < ls.length; i++) {
      const l = ls[i];
      if (/^\s*note\s+(left|right)\s+of\s+/.test(l) && mentions(l.replace(/:.*/, ''), id)) {
        if (!l.includes(':')) while (i < ls.length && !/^\s*end\s+note\s*$/.test(ls[i])) i++;
        continue;
      }
      if (mentions(l, id)) { if (TRANSITION.test(l)) removed.push(l); continue; }
      out.push(l);
    }
    return keepNames(dropDirectives(out, id), removed, [id], n => n).join(eol);
  },
  deleteEdge(text, idx) {
    const { eol, ls } = split(text);
    const k = nonNoteIndex(idx), i = transitions(ls)[k];
    if (i === undefined) return text;
    const [line] = ls.splice(i, 1);
    return keepNames(ls, [line], [], n => n).join(eol);
  },
  setEdge(text, idx, change) {
    const { eol, ls } = split(text);
    const k = nonNoteIndex(idx), i = transitions(ls)[k];
    if (i === undefined) return text;
    let [, ind, a, b, label] = ls[i].match(TRANSITION);
    if (change.label !== undefined) label = change.label;
    if (change.reverse && a !== '[*]' && b !== '[*]') [a, b] = [b, a];
    ls[i] = `${ind}${a} --> ${b}${label ? ' : ' + label : ''}`;
    return ls.join(eol);
  },
  setNodeGroup: text => text,
  sourceLine(text, what) {
    const { ls } = split(text);
    if (what.edge !== undefined) { const k = nonNoteIndex(what.edge); return k < 0 ? null : transitions(ls)[k] ?? null; }
    const b = box(what.id);
    if (b?.kind === 'start' || b?.kind === 'end') { const re = b.kind === 'start' ? /^\s*\[\*\]/ : /\[\*\]\s*(:.*)?$/; return scopeLines(ls, b.parent || null).find(i => re.test(ls[i])) ?? null; }
    const decl = ls.findIndex(l => !COMMENT.test(l) && new RegExp(`^\\s*state\\s+(?:"[^"]*"\\s+as\\s+)?${reEsc(what.id)}\\b`).test(l));
    if (decl >= 0) return decl;
    const i = ls.findIndex(l => mentions(l, what.id));
    return i >= 0 ? i : null;
  },
};

// =============================================================================================
// Class diagrams
// =============================================================================================
// Relations are kept in one direction: the marker (triangle, diamond, arrow) sits at the "head".
export const CLASS_RELATIONS = {
  assoc: { right: '-->', left: '<--', name: 'Association (arrow)' },
  inherit: { right: '--|>', left: '<|--', name: 'Inheritance (triangle)' },
  realize: { right: '..|>', left: '<|..', name: 'Realization (dashed triangle)' },
  compose: { right: '--*', left: '*--', name: 'Composition (filled diamond)' },
  aggregate: { right: '--o', left: 'o--', name: 'Aggregation (hollow diamond)' },
  depend: { right: '..>', left: '<..', name: 'Dependency (dashed arrow)' },
  link: { right: '--', left: '--', name: 'Link (line)' },
  dashed: { right: '..', left: '..', name: 'Dashed link' },
};
const ARROWS = Object.entries(CLASS_RELATIONS).flatMap(([k, r]) => [[r.right, k, 'right'], [r.left, k, 'left']])
  .filter(([a], i, all) => all.findIndex(x => x[0] === a) === i).sort((x, y) => y[0].length - x[0].length);
const CNAME = '[\\p{L}\\p{N}_~-]+';
const RELATION = new RegExp(`^(\\s*)(${CNAME})\\s*(?:"([^"]*)"\\s*)?(${ARROWS.map(a => reEsc(a[0])).join('|')})\\s*(?:"([^"]*)"\\s*)?(${CNAME})\\s*(?::\\s*(.*?))?\\s*$`, 'u');

export function parseRelation(line) {
  if (COMMENT.test(line)) return null;
  const m = line.match(RELATION);
  if (!m) return null;
  const [, ind, a, ca, arrow, cb, b, label] = m;
  const [, rel, side] = ARROWS.find(x => x[0] === arrow);
  // Canonical: tail --> head.
  return side === 'left' && arrow !== '--' && arrow !== '..'
    ? { ind, tail: b, head: a, tailCard: cb || '', headCard: ca || '', rel, label: label || '' }
    : { ind, tail: a, head: b, tailCard: ca || '', headCard: cb || '', rel, label: label || '' };
}
export function writeRelation(r) {
  const q = c => c ? ` "${c.replace(/"/g, "'")}"` : '';
  return `${r.ind}${r.tail}${q(r.tailCard)} ${CLASS_RELATIONS[r.rel].right}${q(r.headCard)} ${r.head}${r.label ? ' : ' + r.label : ''}`;
}
const relations = ls => ls.map((l, i) => parseRelation(l) ? i : -1).filter(i => i >= 0);
function classBlocks(ls, kw) {
  const out = new Map();
  ls.forEach((l, i) => {
    const m = !COMMENT.test(l) && l.match(kw ? new RegExp(`^\\s*${kw}\\s+(${CNAME})(?:\\[[^\\]]*\\])?\\s*\\{\\s*$`, 'u') : new RegExp(`^\\s*(${CNAME})(?:\\s*\\[[^\\]]*\\])?\\s*\\{\\s*$`, 'u'));
    if (m) out.set(m[1], { open: i, close: blockEnd(ls, i) });
  });
  return out;
}

function deleteEdgeAt(list, bare, plain = false) {
  return (text, idx) => {
    const { eol, ls } = split(text);
    const i = list(ls)[plain ? idx : nonNoteIndex(idx)];
    if (i === undefined) return text;
    const [line] = ls.splice(i, 1);
    return keepNames(ls, [line], [], bare).join(eol);
  };
}
// Rewrites a box's body block (class members, entity attributes) in place.
function setBody(text, id, kw, rows, head = []) {
  const { eol, ls } = split(text);
  const blk = classBlocks(ls, kw).get(id);
  let at = -1, ind = '  ';
  if (blk) { at = blk.open; ind = indentOf(ls[blk.open]); ls.splice(blk.open, blk.close - blk.open + 1); }
  if (kw === 'class') {
    // "Dog : +bark()" member lines and "<<interface>> Dog" annotation lines move into the block.
    for (let i = ls.length - 1; i >= 0; i--) {
      const l = ls[i];
      if (COMMENT.test(l)) continue;
      const bare = new RegExp(`^\\s*class\\s+${reEsc(id)}\\s*$`, 'u').test(l);
      if (bare || new RegExp(`^\\s*${reEsc(id)}\\s*:(?!:)`, 'u').test(l) && !parseRelation(l) || new RegExp(`^\\s*<<[^>]*>>\\s*${reEsc(id)}\\s*$`, 'u').test(l)) {
        if (at < 0 || i < at) { at = i; ind = indentOf(l); }
        ls.splice(i, 1);
        if (i < at) at--;
      }
    }
  } else {
    const bare = ls.findIndex(l => !COMMENT.test(l) && l.trim() === id);
    if (bare >= 0 && at < 0) { at = bare; ind = indentOf(ls[bare]); ls.splice(bare, 1); }
    else if (bare >= 0) { ls.splice(bare, 1); if (bare < at) at--; }
  }
  const body = [...head, ...rows].map(r => r.trim()).filter(Boolean);
  const pre = kw ? `${kw} ` : '';
  const make = ind => body.length ? [`${ind}${pre}${id} {`, ...body.map(r => `${ind}  ${r}`), `${ind}}`] : [`${ind}${pre}${id}`];
  if (at < 0) appendTop(ls, make(''));
  else ls.splice(Math.min(at, ls.length), 0, ...make(ind));
  return ls.join(eol);
}

// The body lines of a class or entity as written (block lines, plus "Dog : +bark()" lines).
export function bodyOf(text, id, kw) {
  const { ls } = split(text);
  const blk = classBlocks(ls, kw).get(id);
  const rows = blk ? ls.slice(blk.open + 1, blk.close).map(l => l.trim()).filter(l => l && !COMMENT.test(l)) : [];
  let annotation = '';
  if (kw === 'class') {
    for (const l of ls) {
      if (COMMENT.test(l) || parseRelation(l)) continue;
      const m = l.match(new RegExp(`^\\s*${reEsc(id)}\\s*:(?!:)\\s*(.*)$`, 'u'));
      if (m) rows.push(m[1].trim());
      const a = l.match(new RegExp(`^\\s*<<([^>]*)>>\\s*${reEsc(id)}\\s*$`, 'u'));
      if (a) annotation = a[1];
    }
    const i = rows.findIndex(r => /^<<[^>]*>>$/.test(r));
    if (i >= 0) { annotation = rows[i].slice(2, -2); rows.splice(i, 1); }
  }
  return { annotation, rows };
}

function deleteBoxLines(text, id, body, isRel, bare) {
  let { eol, ls } = split(text);
  const blk = classBlocks(ls, body).get(id);
  if (blk) ls.splice(blk.open, blk.close - blk.open + 1);
  const removed = ls.filter(l => mentions(l, id) && isRel(l));
  return keepNames(dropDirectives(ls.filter(l => !mentions(l, id)), id), removed, [id], bare).join(eol);
}

export const Class = {
  type: 'class',
  setNodeKey,
  ok: text => relations(split(text).ls).length === (layout.edgePairs || []).length - (layout.noteEdges || []).length,
  addNode(text, { label = 'Class', at = null } = {}) {
    const { eol, ls } = split(text);
    const base = nameFrom(label, 'Class');
    const id = mentionsAny(ls, base) ? newId(text, base) : base;
    appendTop(ls, [`class ${id}`]);
    return { text: withAt(ls.join(eol), id, at), id };
  },
  addEdge(text, a, b) {
    const { eol, ls } = split(text);
    appendTop(ls, [`${a} --> ${b}`]);
    return ls.join(eol);
  },
  rename(text, id, title) {
    const to = nameFrom(title, id);
    if (to === id || mentionsAny(split(text).ls, to)) return { text, id };
    return { text: renameId(text, id, to), id: to };
  },
  setBody(text, id, { annotation = '', rows = [] }) {
    return setBody(text, id, 'class', rows, annotation.trim() ? [`<<${annotation.trim().replace(/^<<|>>$/g, '')}>>`] : []);
  },
  deleteNode: (text, id) => deleteBoxLines(text, id, 'class', parseRelation, n => `class ${n}`),
  deleteEdge: deleteEdgeAt(relations, n => `class ${n}`),
  setEdge(text, idx, change) {
    const { eol, ls } = split(text);
    const i = relations(ls)[nonNoteIndex(idx)];
    if (i === undefined) return text;
    const r = parseRelation(ls[i]);
    for (const k of ['label', 'rel', 'tailCard', 'headCard']) if (change[k] !== undefined) r[k] = change[k];
    if (change.reverse) [r.tail, r.head, r.tailCard, r.headCard] = [r.head, r.tail, r.headCard, r.tailCard];
    ls[i] = writeRelation(r);
    return ls.join(eol);
  },
  edgeInfo(text, idx) { const ls = split(text).ls, i = relations(ls)[nonNoteIndex(idx)]; return i === undefined ? null : parseRelation(ls[i]); },
  bodyOf: (text, id) => bodyOf(text, id, 'class'),
  setNodeGroup: text => text,
  sourceLine: (text, what) => boxSourceLine(text, what, relations, 'class'),
};
const mentionsAny = (ls, id) => ls.some(l => mentions(l, id));
function boxSourceLine(text, what, list, kw) {
  const { ls } = split(text);
  if (what.edge !== undefined) { const k = nonNoteIndex(what.edge); return k < 0 ? null : list(ls)[k] ?? null; }
  const blk = classBlocks(ls, kw).get(what.id);
  if (blk) return blk.open;
  const i = ls.findIndex(l => mentions(l, what.id));
  return i >= 0 ? i : null;
}

// =============================================================================================
// ER (data model) diagrams
// =============================================================================================
// Cardinality at each end. Left-hand and right-hand spellings mirror each other.
export const ER_CARDS = {
  one: { left: '||', right: '||', name: 'Exactly one' },
  zeroOne: { left: '|o', right: 'o|', name: 'Zero or one' },
  many1: { left: '}|', right: '|{', name: 'One or more' },
  many0: { left: '}o', right: 'o{', name: 'Zero or more' },
};
const cardOf = (t, side) => Object.keys(ER_CARDS).find(k => ER_CARDS[k][side] === t);
const ENAME = '[\\p{L}\\p{N}_-]+';
const ER_REL = new RegExp(`^(\\s*)(${ENAME})\\s*(\\|\\||\\|o|\\}\\||\\}o)(--|\\.\\.)(\\|\\||o\\||\\|\\{|o\\{)\\s*(${ENAME})\\s*:\\s*(.*?)\\s*$`, 'u');
export function parseErRelation(line) {
  if (COMMENT.test(line)) return null;
  const m = line.match(ER_REL);
  if (!m) return null;
  const [, ind, a, ca, dash, cb, b, label] = m;
  return { ind, a, b, aCard: cardOf(ca, 'left'), bCard: cardOf(cb, 'right'), identifying: dash === '--', label: label.replace(/^"(.*)"$/, '$1') };
}
export function writeErRelation(r) {
  const label = /^[\p{L}\p{N}_-]+$/u.test(r.label) ? r.label : `"${(r.label || '').replace(/"/g, "'")}"`;
  return `${r.ind}${r.a} ${ER_CARDS[r.aCard].left}${r.identifying ? '--' : '..'}${ER_CARDS[r.bCard].right} ${r.b} : ${label}`;
}
const erRelations = ls => ls.map((l, i) => parseErRelation(l) ? i : -1).filter(i => i >= 0);

export const Er = {
  type: 'er',
  setNodeKey,
  ok: text => erRelations(split(text).ls).length === (layout.edgePairs || []).length,
  addNode(text, { label = 'ENTITY', at = null } = {}) {
    const { eol, ls } = split(text);
    const base = nameFrom(label, 'ENTITY');
    const id = mentionsAny(ls, base) ? newId(text, base) : base;
    appendTop(ls, [id]);
    return { text: withAt(ls.join(eol), id, at), id };
  },
  addEdge(text, a, b) {
    const { eol, ls } = split(text);
    appendTop(ls, [`${a} ||--o{ ${b} : has`]);
    return ls.join(eol);
  },
  rename: (text, id, title) => Class.rename(text, id, title),
  setBody: (text, id, { rows = [] }) => setBody(text, id, '', rows),
  deleteNode: (text, id) => deleteBoxLines(text, id, '', parseErRelation, n => n),
  deleteEdge: deleteEdgeAt(erRelations, n => n, true),
  setEdge(text, idx, change) {
    const { eol, ls } = split(text);
    const i = erRelations(ls)[idx];
    if (i === undefined) return text;
    const r = parseErRelation(ls[i]);
    for (const k of ['label', 'aCard', 'bCard', 'identifying']) if (change[k] !== undefined) r[k] = change[k];
    if (change.reverse) [r.a, r.b, r.aCard, r.bCard] = [r.b, r.a, r.bCard, r.aCard];
    ls[i] = writeErRelation(r);
    return ls.join(eol);
  },
  edgeInfo(text, idx) { const ls = split(text).ls, i = erRelations(ls)[idx]; return i === undefined ? null : parseErRelation(ls[i]); },
  bodyOf: (text, id) => bodyOf(text, id, ''),
  setNodeGroup: text => text,
  sourceLine: (text, what) => boxSourceLine(text, what, erRelations, ''),
};

// What a new, empty diagram of each type starts as (an empty classDiagram does not parse).
export const HEADERS = { flowchart: 'flowchart LR', state: 'stateDiagram-v2', class: 'classDiagram\n  direction TB', er: 'erDiagram' };
export function adapter(type) { return { state: State, class: Class, er: Er }[type] || null; }
