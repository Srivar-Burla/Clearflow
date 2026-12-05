// Clearflow flowchart editing: small, targeted changes to Mermaid flowchart text, so the canvas
// can add, rename, connect, regroup and delete things while the code stays the person's own.
// Only the lines a change touches are rewritten; everything else (comments, order, spacing,
// styles) is left exactly as it was.

// Node shapes: [name, opener, closers]. Longest openers first.
export const SHAPES = [
  ['circle2', '(((', [')))']], ['stadium', '([', ['])']], ['subroutine', '[[', [']]']], ['cylinder', '[(', [')]']],
  ['circle', '((', ['))']], ['hexagon', '{{', ['}}']], ['lean_r', '[/', ['/]', '\\]']], ['lean_l', '[\\', ['\\]', '/]']],
  ['round', '(', [')']], ['square', '[', [']']], ['diamond', '{', ['}']], ['odd', '>', [']']],
];
// What the canvas offers, and how each is written.
export const SHAPE_SYNTAX = {
  square: ['[', ']'], round: ['(', ')'], stadium: ['([', '])'], diamond: ['{', '}'], cylinder: ['[(', ')]'],
  circle: ['((', '))'], hexagon: ['{{', '}}'], subroutine: ['[[', ']]'], lean_r: ['[/', '/]'], odd: ['>', ']'],
};

const ID = /^[\p{L}\p{N}_]+(?:[.\-][\p{L}\p{N}_]+)*/u;
const EDGE_ID = /^[\p{L}\p{N}_]+@(?=[-=<xo.~])/u;
const TEXT_LINK = /^([<xo]?)(--|==|-\.)\s+(.+?)\s+(-{2,}[>xo]|-{3,}|={2,}[>xo]|={3,}|\.-+[>xo]?)(?=\s|[\p{L}\p{N}_"])/u;
const PLAIN_LINK = /^([<xo]?)(-{2,}|={2,}|-\.+-|~{3,})([>xo]?)/;

// ---------------------------------------------------------------------------------------------
// Parsing one statement: a node, or a chain like `a & b -->|x| c --> d`.
// ---------------------------------------------------------------------------------------------
function parseRef(s, i) {
  const m = s.slice(i).match(ID);
  if (!m) return null;
  const ref = { id: m[0] };
  i += m[0].length;
  if (s.startsWith('@{', i)) {
    const j = s.indexOf('}', i);
    if (j < 0) return null;
    ref.meta = s.slice(i, j + 1); i = j + 1;
  } else {
    for (const [name, open, closers] of SHAPES) {
      if (!s.startsWith(open, i)) continue;
      let j = i + open.length, k = -1, close = null;
      if (s[j] === '"') {
        const q = s.indexOf('"', j + 1);
        if (q < 0) return null;
        for (const c of closers) if (s.startsWith(c, q + 1)) { k = q + 1; close = c; break; }
      } else {
        for (const c of closers) { const p = s.indexOf(c, j); if (p >= 0 && (k < 0 || p < k)) { k = p; close = c; } }
      }
      if (k < 0) return null;
      ref.shape = name; ref.open = open; ref.close = close; ref.text = s.slice(j, k);
      i = k + close.length;
      break;
    }
  }
  const c = s.slice(i).match(/^:::([\w-]+)/);
  if (c) { ref.cls = c[1]; i += c[0].length; }
  return [ref, i];
}

function parseLink(s, i) {
  let eid = '';
  const e = s.slice(i).match(EDGE_ID);
  if (e) { eid = e[0]; i += e[0].length; }
  const rest = s.slice(i);
  let m = rest.match(TEXT_LINK), link;
  if (m) {
    link = { start: m[1], body: m[2] + m[4], end: /[>xo]$/.test(m[4]) ? m[4].slice(-1) : '', label: m[3], len: m[0].length };
  } else if ((m = rest.match(PLAIN_LINK))) {
    link = { start: m[1], body: m[2], end: m[3], label: '', len: m[0].length };
    const p = rest.slice(m[0].length).match(/^\s*\|([^|]*)\|/);
    if (p) { link.label = p[1]; link.len += p[0].length; }
  } else return null;
  link.raw = eid + rest.slice(0, link.len);
  link.stroke = link.body.includes('~') ? 'invisible' : link.body.includes('=') ? 'thick' : link.body.includes('.') ? 'dotted' : 'solid';
  link.label = unquote(link.label.trim());
  return [link, i + link.len];
}

export function parseStatement(s) {
  let i = 0;
  const groups = [], links = [];
  const ws = () => { while (i < s.length && /\s/.test(s[i])) i++; };
  ws();
  if (i >= s.length) return null;
  for (;;) {
    const group = [];
    for (;;) {
      ws();
      const r = parseRef(s, i);
      if (!r) return null;
      group.push(r[0]); i = r[1];
      ws();
      if (s[i] === '&') { i++; continue; }
      break;
    }
    groups.push(group);
    ws();
    if (i >= s.length) break;
    const l = parseLink(s, i);
    if (!l) return null;
    links.push(l[0]); i = l[1];
  }
  return groups.length === links.length + 1 ? { groups, links } : null;
}

// Split a line on `;` outside quotes and brackets.
function splitStatements(t) {
  const out = [];
  let depth = 0, q = false, cur = '';
  for (const ch of t) {
    if (ch === '"') q = !q;
    else if (!q && '([{'.includes(ch)) depth++;
    else if (!q && ')]}'.includes(ch)) depth = Math.max(0, depth - 1);
    if (ch === ';' && !q && !depth) { out.push(cur); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) out.push(cur);
  return out;
}

// ---------------------------------------------------------------------------------------------
// Writing
// ---------------------------------------------------------------------------------------------
function unquote(t) { return t.length > 1 && t.startsWith('"') && t.endsWith('"') ? t.slice(1, -1) : t; }
export function labelText(raw) {
  return unquote(String(raw || '').trim()).replace(/#quot;/g, '"').replace(/#lt;/g, '<').replace(/#gt;/g, '>').replace(/#amp;/g, '&');
}
// Label text as Mermaid wants it: quoted when it holds characters that would end the shape.
export function quoteLabel(t) {
  t = String(t);
  const bare = t.replace(/<br\s*\/?>/gi, '');
  if (!/[()[\]{}|"<>;#&]/.test(bare) && bare === bare.trim() && bare.length) return t;
  return '"' + t.replace(/"/g, '#quot;') + '"';
}
function writeRef(r) {
  return r.id + (r.meta || '') + (r.shape ? r.open + r.text + r.close : '') + (r.cls ? ':::' + r.cls : '');
}
export function writeLink(l) {
  if (l.stroke === 'invisible') return '~~~';
  let body;
  if (l.stroke === 'thick') body = l.end ? '==' + l.end : '===';
  else if (l.stroke === 'dotted') body = l.end ? '-.-' + l.end : '-.-';
  else body = l.end ? '--' + l.end : '---';
  const lab = l.label ? `|${/[|"]/.test(l.label) ? '"' + l.label.replace(/"/g, '#quot;') + '"' : l.label}|` : '';
  return (l.start || '') + body + lab;
}
function writeStatement(st) {
  let s = st.groups[0].map(writeRef).join(' & ');
  st.links.forEach((l, k) => { s += ' ' + (l.dirty ? writeLink(l) : l.raw) + ' ' + st.groups[k + 1].map(writeRef).join(' & '); });
  return s;
}

// ---------------------------------------------------------------------------------------------
// Document model
// ---------------------------------------------------------------------------------------------
const SUBGRAPH = /^subgraph\s+(.+?)\s*$/;
function parseSubgraph(rest) {
  let m = rest.match(/^([^\s[]+)\s*\[(.*)\]$/);
  if (m) return { id: m[1], title: labelText(m[2]) };
  m = rest.match(/^"(.*)"$/);
  if (m) return { id: m[1], title: m[1] };
  return { id: rest, title: rest };
}

export class FlowDoc {
  constructor(text) {
    this.eol = text.includes('\r\n') ? '\r\n' : '\n';
    const raw = text.split(/\r?\n/);
    this.lines = [];
    this.groups = new Map();
    this.ok = true;
    const stack = [];
    let front = raw[0]?.trim() === '---', topIndent = null;
    raw.forEach((text, i) => {
      const L = { doc: this, i, text, indent: text.match(/^\s*/)[0], kind: 'raw', group: stack.at(-1)?.id || null, before: [], after: [] };
      const t = text.trim();
      if (front) { if (i > 0 && t === '---') front = false; }
      else if (!t) L.kind = 'blank';
      else if (t.startsWith('%%')) L.kind = 'comment';
      else if (/^(flowchart|graph)\b/i.test(t)) L.kind = 'header';
      else if (SUBGRAPH.test(t)) {
        const g = { ...parseSubgraph(t.match(SUBGRAPH)[1]), start: L, end: null, parent: stack.at(-1)?.id || null };
        L.kind = 'subgraph'; L.sg = g;
        this.groups.set(g.id, g); stack.push(g);
      } else if (/^end\s*;?\s*$/.test(t)) {
        L.kind = 'end';
        const g = stack.pop();
        if (g) { g.end = L; L.group = g.parent; }
      } else if (/^(direction|classDef|class|style|linkStyle|click)\b/.test(t)) L.kind = t.split(/\s/)[0];
      else {
        const parts = splitStatements(t).map(p => parseStatement(p));
        if (parts.some(p => !p)) { L.kind = 'opaque'; this.ok = false; }
        else { L.kind = 'stmt'; L.stmts = parts; if (!L.group && topIndent === null) topIndent = L.indent; }
      }
      this.lines.push(L);
    });
    this.topIndent = topIndent ?? '  ';
    this.index();
  }

  index() {
    this.refs = new Map();
    this.edges = [];
    for (const L of this.lines) {
      if (L.kind !== 'stmt' || L.deleted) continue;
      L.stmts.forEach((st, si) => {
        st.groups.forEach((g, gi) => g.forEach(r => {
          if (!this.refs.has(r.id)) this.refs.set(r.id, []);
          this.refs.get(r.id).push({ L, st, si, gi, r });
        }));
        st.links.forEach((link, k) => {
          for (const a of st.groups[k]) for (const b of st.groups[k + 1]) this.edges.push({ L, st, si, k, a, b, src: a.id, dst: b.id, link });
        });
      });
    }
  }

  // The same edges, in the same order, as Mermaid's own parser found? Then edge numbers line up.
  matches(pairs) {
    return this.ok && pairs.length === this.edges.length && pairs.every(([s, d], i) => this.edges[i].src === s && this.edges[i].dst === d);
  }

  toString() {
    const out = [];
    for (const L of this.lines) {
      out.push(...L.before);
      if (!L.deleted) {
        if (L.dirty && L.kind === 'stmt') for (const st of L.stmts) out.push(L.indent + writeStatement(st));
        else out.push(L.text);
      }
      out.push(...L.after);
    }
    return out.join(this.eol);
  }

  // Lines that end the diagram: new top-level lines go after the last non-blank line.
  lastLine() { for (let i = this.lines.length - 1; i >= 0; i--) if (this.lines[i].kind !== 'blank') return this.lines[i]; return this.lines.at(-1); }
  appendTop(s) { this.lastLine().after.push(this.topIndent + s); }
  appendIn(gid, s) {
    const g = this.groups.get(gid);
    if (!g?.end) return this.appendTop(s);
    g.end.before.push(g.start.indent + '  ' + s);
  }

  // Rewrite one statement as simple `a --> b` statements, keeping or changing edges one by one.
  // keep(edge) returns the link to write (or null to drop the edge); `drop` lists node ids to remove.
  explode(L, si, keep, drop = new Set()) {
    const st = L.stmts[si];
    const shapeRef = new Map();
    for (const g of st.groups) for (const r of g) if ((r.shape || r.meta || r.cls) && !shapeRef.has(r.id)) shapeRef.set(r.id, r);
    const printed = new Set();
    const ref = r => { if (!printed.has(r.id) && shapeRef.has(r.id)) { printed.add(r.id); return shapeRef.get(r.id); } printed.add(r.id); return { id: r.id }; };
    const out = [], covered = new Set();
    for (const e of this.edges.filter(e => e.L === L && e.si === si)) {
      if (drop.has(e.src) || drop.has(e.dst)) continue;
      const link = keep(e);
      if (!link) continue;
      out.push({ groups: [[ref(e.a)], [ref(e.b)]], links: [link] });
      covered.add(e.src); covered.add(e.dst);
    }
    const seen = new Set();
    for (const g of st.groups) for (const r of g) {
      if (drop.has(r.id) || covered.has(r.id) || seen.has(r.id)) continue;
      seen.add(r.id);
      // A bare mention adds nothing when the node is written elsewhere too (outside groups).
      const elsewhere = (this.refs.get(r.id) || []).some(x => x.st !== st);
      if (!shapeRef.has(r.id) && !L.group && elsewhere) continue;
      out.push({ groups: [[ref(r)]], links: [] });
    }
    L.stmts.splice(si, 1, ...out);
    if (!L.stmts.length) L.deleted = true;
    L.dirty = true;
  }
}

// ---------------------------------------------------------------------------------------------
// %% directive lines
// ---------------------------------------------------------------------------------------------
const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function fmtValue(v) { v = String(v); return /[\s"]/.test(v) || !v ? '"' + v.replace(/"/g, "'") + '"' : v; }
// Set a key on a node's `%% id: ...` line (value null removes it; an array writes it repeated).
export function setNodeKey(text, id, key, value) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  const re = new RegExp('^(\\s*%%\\s*' + reEsc(id) + '\\s*:)(.*)$');
  const kre = new RegExp('\\s*\\b' + key + '=("[^"]*"|\'[^\']*\'|\\S+)', 'g');
  const vals = value === null || value === undefined ? [] : Array.isArray(value) ? value : [value];
  const add = vals.map(v => ` ${key}=${fmtValue(v)}`).join('');
  const i = lines.findIndex(l => re.test(l));
  if (i >= 0) {
    const [, head, rest] = lines[i].match(re);
    const body = rest.replace(kre, '').trimEnd() + add;
    if (!body.trim()) lines.splice(i, 1); else lines[i] = head + (body.startsWith(' ') ? body : ' ' + body);
    return lines.join(eol);
  }
  if (!add) return text;
  let at = 0;
  for (let j = 0; j < lines.length; j++) { if (/^\s*%%/.test(lines[j])) at = j + 1; else if (lines[j].trim()) break; }
  lines.splice(at, 0, `%% ${id}:${add}`);
  return lines.join(eol);
}
function dropNodeLines(text, id) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const idre = reEsc(id);
  const lines = text.split(/\r?\n/).filter(l => !new RegExp('^\\s*%%\\s*' + idre + '\\s*:').test(l) && !new RegExp('^\\s*(style|click)\\s+' + idre + '\\b').test(l));
  return lines.map(l => {
    const m = l.match(/^(\s*class\s+)([^\s]+)(\s+.*)$/);
    if (!m) return l;
    const ids = m[2].split(',').filter(x => x !== id);
    return ids.length ? m[1] + ids.join(',') + m[3] : null;
  }).filter(l => l !== null).join(eol);
}
// Plain Mermaid: the same diagram without Clearflow's %% extras.
export function plainMermaid(text) {
  return text.split(/\r?\n/).filter(l => {
    const m = l.match(/^\s*%%\s*(.*)$/);
    if (!m || m[1].startsWith('{')) return true;
    if (/^(clearflow|cf)\s*:/i.test(m[1])) return false;
    const n = m[1].match(/^[A-Za-z0-9_\-.]+\s*:\s*(.*)$/);
    return !(n && /=/.test(n[1]));
  }).join('\n');
}

// ---------------------------------------------------------------------------------------------
// Operations. Each takes the text and returns the new text.
// ---------------------------------------------------------------------------------------------
export function newId(text, prefix = 'n') {
  const doc = new FlowDoc(text);
  const taken = new Set([...doc.refs.keys(), ...doc.groups.keys()]);
  for (const l of text.split(/\r?\n/)) { const m = l.match(/^\s*%%\s*([\w.-]+)\s*:/); if (m) taken.add(m[1]); }
  let k = 1;
  while (taken.has(prefix + k)) k++;
  return prefix + k;
}

export function addNode(text, { id, label = 'Box', shape = 'square', group = null, at = null, keys = {} } = {}) {
  if (!text.trim()) text = 'flowchart LR\n';
  id = id || newId(text);
  const doc = new FlowDoc(text);
  const [o, c] = SHAPE_SYNTAX[shape] || SHAPE_SYNTAX.square;
  const line = id + o + quoteLabel(label) + c;
  if (group && doc.groups.has(group)) doc.appendIn(group, line); else doc.appendTop(line);
  let out = doc.toString();
  for (const [k, v] of Object.entries(keys)) if (v !== undefined && v !== null && v !== '') out = setNodeKey(out, id, k, v);
  if (at) out = setNodeKey(out, id, 'at', `${Math.round(at.x)},${Math.round(at.y)}`);
  return { text: out, id };
}

export function addGroup(text, { id, title = 'Group', at = null, parent = null } = {}) {
  if (!text.trim()) text = 'flowchart LR\n';
  id = id || newId(text, 'g');
  const doc = new FlowDoc(text);
  const head = `subgraph ${id} [${quoteLabel(title)}]`;
  if (parent && doc.groups.has(parent)) { const g = doc.groups.get(parent); const ind = g.start.indent + '  '; g.end.before.push(ind + head, ind + 'end'); }
  else { const L = doc.lastLine(); L.after.push(doc.topIndent + head, doc.topIndent + 'end'); }
  let out = doc.toString();
  if (at) out = setNodeKey(out, id, 'at', `${Math.round(at.x)},${Math.round(at.y)}`);
  return { text: out, id };
}

export function addEdge(text, src, dst, { label = '', stroke = 'solid', end = '>', start = '' } = {}) {
  const doc = new FlowDoc(text);
  doc.appendTop(`${src} ${writeLink({ label, stroke, end, start })} ${dst}`);
  return doc.toString();
}

// The reference that defines a node's label and shape (the first one with a shape).
function defRef(doc, id) {
  const refs = doc.refs.get(id) || [];
  return refs.find(x => x.r.shape || x.r.meta) || refs[0] || null;
}

export function setNodeText(text, id, title, sub) {
  const dir = nodeDirectives(text, id);
  const doc = new FlowDoc(text);
  const g = doc.groups.get(id);
  if (g) {
    const p = g.start.text.match(/^\s*/)[0];
    g.start.text = `${p}subgraph ${/\s/.test(g.id) ? JSON.stringify(g.id) : g.id} [${quoteLabel(title)}]`;
    return doc.toString();
  }
  const d = defRef(doc, id);
  if (!d) return text;
  let out;
  const useDir = sub !== undefined && 'sub' in dir;
  const label = sub && !useDir ? `${title}<br>${sub}` : title;
  if (!d.r.shape) Object.assign(d.r, { shape: 'square', open: '[', close: ']' });
  if (d.r.meta) {
    const m = d.r.meta.match(/label\s*:\s*("([^"]*)"|[^,}]*)/);
    d.r.meta = m ? d.r.meta.replace(m[0], `label: "${label.replace(/"/g, "'")}"`) : d.r.meta.replace(/\}$/, `, label: "${label.replace(/"/g, "'")}" }`);
  } else d.r.text = quoteLabel(label);
  d.L.dirty = true;
  out = doc.toString();
  if (useDir) out = setNodeKey(out, id, 'sub', sub || null);
  if ('title' in dir) out = setNodeKey(out, id, 'title', null);
  return out;
}

export function setNodeShape(text, id, shape) {
  const doc = new FlowDoc(text);
  const d = defRef(doc, id);
  if (!d || d.r.meta) return text;
  const [o, c] = SHAPE_SYNTAX[shape] || SHAPE_SYNTAX.square;
  if (!d.r.shape) d.r.text = quoteLabel(id);
  else if (!d.r.text.startsWith('"') && /[()[\]{}]/.test(d.r.text)) d.r.text = quoteLabel(d.r.text);
  Object.assign(d.r, { shape, open: o, close: c });
  d.L.dirty = true;
  return doc.toString();
}

export function nodeDirectives(text, id) {
  for (const l of text.split(/\r?\n/)) {
    const m = l.match(new RegExp('^\\s*%%\\s*' + reEsc(id) + '\\s*:(.*)$'));
    if (!m) continue;
    const out = {};
    for (const p of m[1].matchAll(/([A-Za-z_][\w-]*)\s*=\s*("([^"]*)"|'([^']*)'|[^\s]+)/g)) out[p[1].toLowerCase()] = p[3] ?? p[4] ?? p[2];
    return out;
  }
  return {};
}

export function deleteNode(text, id) {
  const doc = new FlowDoc(text);
  const drop = new Set([id]);
  const lines = new Set((doc.refs.get(id) || []).map(x => x.L));
  for (const L of lines) for (let si = L.stmts.length - 1; si >= 0; si--) {
    if (L.stmts[si].groups.some(g => g.some(r => r.id === id))) { doc.explode(L, si, e => e.link, drop); doc.index(); }
  }
  const g = doc.groups.get(id);
  if (g) ungroup(g);
  return dropNodeLines(doc.toString(), id);
}
function ungroup(g) {
  g.start.deleted = true;
  if (!g.end) return;
  g.end.deleted = true;
  // Pull the group's lines back out by one level.
  const doc = g.start.doc;
  for (let i = g.start.i + 1; i < g.end.i; i++) {
    const L = doc.lines[i];
    if (L.text.startsWith('  ')) { L.text = L.text.slice(2); L.indent = L.indent.slice(2); }
  }
}

export function deleteEdge(text, index) {
  const doc = new FlowDoc(text);
  const e = doc.edges[index];
  if (!e) return text;
  doc.explode(e.L, e.si, x => (x === e ? null : x.link));
  return doc.toString();
}

// Change an edge's label, stroke (solid, dotted, thick) or arrow ends; `reverse` swaps its ends.
export function setEdge(text, index, change) {
  const doc = new FlowDoc(text);
  const e = doc.edges[index];
  if (!e) return text;
  const link = { ...e.link, ...change, dirty: true };
  const single = e.st.links.length === 1 && e.st.groups.every(g => g.length === 1);
  if (single && !change.reverse) { e.st.links[0] = link; e.L.dirty = true; return doc.toString(); }
  doc.explode(e.L, e.si, x => (x === e ? (change.reverse ? null : link) : x.link));
  if (change.reverse) {
    // Re-add it the other way round, on the same line.
    const back = { ...link, start: '', end: link.end || '>' };
    if (link.start && link.end) back.start = link.start;
    e.L.stmts.push({ groups: [[{ id: e.dst }], [{ id: e.src }]], links: [back] });
    e.L.deleted = false; e.L.dirty = true;
  }
  return doc.toString();
}

// Move a node into a group (or out of all groups with gid null). `parents` maps node ids to the
// group each one is drawn in now, so other boxes keep their groups when lines move.
export function setNodeGroup(text, id, gid, parents = {}) {
  const doc = new FlowDoc(text);
  let carried = null;
  const toTop = [];
  for (const x of doc.refs.get(id) || []) {
    const L = x.L;
    if (!L.group || L.deleted) continue;
    const st = x.st;
    if (!st.links.length && st.groups.every(g => g.every(r => r.id === id))) {
      if (x.r.shape || x.r.meta) carried = carried || x.r;
      const i = L.stmts.indexOf(st);
      if (i >= 0) L.stmts.splice(i, 1);
      if (!L.stmts.length) L.deleted = true; else L.dirty = true;
    } else if (!toTop.includes(L)) toTop.push(L);
  }
  for (const L of toTop) {
    // Other boxes on this line stay in the group they are drawn in.
    const keepers = new Set();
    for (const st of L.stmts) for (const g of st.groups) for (const r of g) if (r.id !== id && parents[r.id] === L.group) keepers.add(r.id);
    L.deleted = true;
    const text2 = L.dirty ? L.stmts.map(st => writeStatement(st)) : [L.text.trim()];
    doc.lastLine().after.push(...text2.map(s => doc.topIndent + s));
    for (const k of keepers) L.after.push(L.indent + k);
  }
  const ref = carried ? writeRef(carried) : id;
  if (gid && doc.groups.has(gid)) doc.appendIn(gid, ref);
  else if (carried) doc.appendTop(ref);
  // A group placed by hand while empty now takes its place from its boxes.
  return gid ? setNodeKey(doc.toString(), gid, 'at', null) : doc.toString();
}

// Where things are drawn from: the line number (0-based) that defines a node, group or edge.
export function sourceLine(text, what) {
  const doc = new FlowDoc(text);
  if (what.edge !== undefined) return doc.edges[what.edge]?.L.i ?? null;
  const g = doc.groups.get(what.id);
  if (g) return g.start.i;
  return defRef(doc, what.id)?.L.i ?? null;
}
