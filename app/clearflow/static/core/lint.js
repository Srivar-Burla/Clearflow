// Readability checks. Each finding: { level: 'warn' | 'info', code, message }.
// The rules come from what makes diagrams hard to read: too much on one canvas, unlabelled
// branches, long labels, tangled lines and boxes that connect to nothing.

const LIMITS = { nodesWarn: 18, nodesSplit: 30, label: 42, fanIn: 6, crossings: 4 };

export function lintSource(text, model) {
  const out = [];
  if (!model) {
    const lines = text.split(/\r?\n/).filter(l => l.trim() && !l.trim().startsWith('%%'));
    if (lines.length > 60) out.push({ level: 'warn', code: 'too-long', message: `This diagram has ${lines.length} lines. Consider splitting it into two or three smaller diagrams.` });
    return out;
  }
  const { nodes, groups, edges } = model;
  if (nodes.length > LIMITS.nodesSplit) out.push({ level: 'warn', code: 'too-many-nodes', message: `${nodes.length} boxes is a lot for one diagram. Split it into an overview plus one diagram per area.` });
  else if (nodes.length > LIMITS.nodesWarn) out.push({ level: 'info', code: 'many-nodes', message: `${nodes.length} boxes. Readers take in about ${LIMITS.nodesWarn} at a glance; group related boxes or split the diagram.` });

  const outgoing = new Map(), incoming = new Map(), touched = new Set();
  for (const e of edges) {
    (outgoing.get(e.src) || outgoing.set(e.src, []).get(e.src)).push(e);
    (incoming.get(e.dst) || incoming.set(e.dst, []).get(e.dst)).push(e);
    touched.add(e.src); touched.add(e.dst);
  }
  for (const n of nodes) {
    if (n.kind === 'diamond') {
      const outs = outgoing.get(n.id) || [];
      const unl = outs.filter(e => !e.label);
      if (outs.length > 1 && unl.length) out.push({ level: 'warn', code: 'unlabelled-branch', message: `Decision "${n.title}" has ${unl.length} unlabelled branch${unl.length > 1 ? 'es' : ''}. Label each one (for example Yes / No).` });
    }
    const longest = Math.max(n.title.length, ...n.sub.map(s => s.length), 0);
    if (longest > LIMITS.label) out.push({ level: 'info', code: 'long-label', message: `"${n.title.slice(0, 30)}…" has a long label. Keep titles short and move detail to a subtitle line.` });
    if (nodes.length > 1 && !touched.has(n.id) && !(n.parent && touched.has(n.parent))) out.push({ level: 'info', code: 'orphan', message: `"${n.title}" is not connected to anything.` });
    const ins = incoming.get(n.id) || [];
    if (ins.length > LIMITS.fanIn) out.push({ level: 'info', code: 'hub', message: `"${n.title}" has ${ins.length} incoming lines. A group or a shared bus box may read better.` });
  }
  for (const g of groups) {
    const kids = nodes.filter(n => n.parent === g.id).length + groups.filter(x => x.parent === g.id).length;
    if (kids === 1) out.push({ level: 'info', code: 'thin-group', message: `Group "${g.title}" holds only one box. Drop the group or label the box instead.` });
  }
  const labelled = edges.filter(e => e.label).length;
  if (edges.length >= 6 && labelled === 0) out.push({ level: 'info', code: 'no-edge-labels', message: 'No lines are labelled. Label the important ones with what flows along them (a request, an event, data).' });
  if (nodes.length && edges.length / nodes.length > 2.2) out.push({ level: 'warn', code: 'dense', message: 'There are many more lines than boxes, so the diagram will look tangled. Show only the main flows.' });
  out.push(...vagueLabels(nodes), ...shapeHints(nodes, edges, outgoing, incoming));
  return out;
}

// Labels that name a kind of thing instead of the thing itself teach nothing ("Service" -> "Database").
// A good diagram says which service and what flows: "Orders API", "order.created".
const VAGUE = /^(?:[a-z]|[a-z]?\d+|step\s*\d*|stage\s*\d*|phase\s*\d*|input|output|process(?:ing)?|service|server|system|component|module|thing|node|box|item|data|entity|object|element|part|task\s*\d*|action|handler|logic|stuff|other|misc)$/i;

export function vagueLabels(nodes) {
  const vague = nodes.filter(n => n.title && VAGUE.test(n.title.trim()));
  if (!vague.length) return [];
  const names = vague.slice(0, 4).map(n => `"${n.title}"`).join(', ') + (vague.length > 4 ? ` and ${vague.length - 4} more` : '');
  const level = vague.length >= 3 && vague.length >= nodes.length / 2 ? 'warn' : 'info';
  return [{ level, code: 'vague-label', message: `${names} ${vague.length > 1 ? 'are' : 'is a'} generic label${vague.length > 1 ? 's' : ''}. Name the real thing (which service, what data, which step) so the diagram teaches something.` }];
}

const DATED = /\b(?:1[89]\d\d|20\d\d|Q[1-4]|H[12]|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|week\s*\d+|day\s*\d+|v\d+(?:\.\d+)*)\b/i;

// When the shape of the graph says the idea would read better as another diagram type.
export function shapeHints(nodes, edges, outgoing, incoming) {
  const out = [];
  if (nodes.length < 4) return out;
  const plain = nodes.filter(n => n.kind !== 'diamond');
  const deg = n => (outgoing.get(n.id) || []).length + (incoming.get(n.id) || []).length;
  // A chain of dated steps is a timeline.
  const chain = plain.length === nodes.length && edges.length === nodes.length - 1 &&
    nodes.every(n => (outgoing.get(n.id) || []).length <= 1 && (incoming.get(n.id) || []).length <= 1);
  const dated = nodes.filter(n => DATED.test([n.title, ...(n.sub || [])].join(' '))).length;
  if (chain && dated >= Math.max(3, Math.ceil(nodes.length * 0.6))) {
    out.push({ level: 'info', code: 'try-timeline', message: 'These steps are dated and follow each other in a line. A timeline diagram shows events over time more clearly than boxes and arrows.' });
  }
  // One box connected to nearly everything is a hub: radial layout or a mindmap shows it better.
  const hub = nodes.find(n => deg(n) >= 5 && deg(n) >= (nodes.length - 1) * 0.8);
  if (hub && edges.length <= nodes.length) {
    out.push({ level: 'info', code: 'try-radial', message: `Everything connects to "${hub.title}". Try layout=radial, or a mindmap if the lines carry no meaning.` });
  }
  return out;
}

function segs(pts) { const s = []; for (let i = 0; i < pts.length - 1; i++) s.push([pts[i], pts[i + 1]]); return s; }
function cross(a, b, c, d) {
  const o = (p, q, r) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  const near = (p, q) => Math.abs(p.x - q.x) < 1 && Math.abs(p.y - q.y) < 1;
  if (near(a, c) || near(a, d) || near(b, c) || near(b, d)) return false;
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
}

function hitsBox(p, q, b, pad = 3) {
  // Does segment p-q pass through the inside of box b (shrunk by pad)?
  const x0 = b.ax + pad, y0 = b.ay + pad, x1 = b.ax + b.w - pad, y1 = b.ay + b.h - pad;
  if (x1 <= x0 || y1 <= y0) return false;
  let t0 = 0, t1 = 1;
  const dx = q.x - p.x, dy = q.y - p.y;
  for (const [pp, qq] of [[-dx, p.x - x0], [dx, x1 - p.x], [-dy, p.y - y0], [dy, y1 - p.y]]) {
    if (pp === 0) { if (qq < 0) return false; continue; }
    const t = qq / pp;
    if (pp < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
  }
  return t1 - t0 > 1e-6;
}
function overlap(a, b, pad = 0) {
  return a.x < b.x + b.w - pad && b.x < a.x + a.w - pad && a.y < b.y + b.h - pad && b.y < a.y + a.h - pad;
}

export function lintLayout(edges, nodes = []) {
  const out = [];
  const boxes = nodes.filter(n => n.ax !== undefined && n.w && !n.isGroup);
  // Lines drawn straight through a box read as if they connect to it.
  const through = new Set();
  for (const e of edges) {
    if (e.invisible || !e.pts) continue;
    for (const b of boxes) {
      if (b.id === e.src || b.id === e.dst) continue;
      if (segs(e.pts).some(([p, q]) => hitsBox(p, q, b))) through.add(b.title || b.id);
    }
  }
  if (through.size) {
    const names = [...through].slice(0, 3).map(t => `"${t}"`).join(', ');
    out.push({ level: 'warn', code: 'line-through-box', message: `A line passes through ${names}${through.size > 3 ? ' and others' : ''}. Reorder the boxes, change direction, or move the box so lines go around it.` });
  }
  // Line labels that sit on boxes or on each other cannot be read.
  const labels = edges.filter(e => e.label && e.labelPos && !e.invisible).map(e => ({ x: e.labelPos.x - (e.lw || 0) / 2, y: e.labelPos.y - 10, w: e.lw || 0, h: 20, label: e.label }));
  let hidden = 0;
  for (let i = 0; i < labels.length; i++) {
    const a = labels[i];
    if (labels.slice(i + 1).some(b => overlap(a, b, 2)) || boxes.some(b => overlap(a, { x: b.ax, y: b.ay, w: b.w, h: b.h }, 2))) hidden++;
  }
  if (hidden) out.push({ level: 'warn', code: 'label-overlap', message: `${hidden} line label${hidden > 1 ? 's overlap' : ' overlaps'} a box or another label. Shorten the labels or use spacing=roomy.` });
  let crossings = 0;
  for (let i = 0; i < edges.length; i++) for (let j = i + 1; j < edges.length; j++) {
    const a = edges[i], b = edges[j];
    if (a.src === b.src || a.dst === b.dst || a.src === b.dst || a.dst === b.src) continue;
    for (const [p, q] of segs(a.pts)) for (const [r, s] of segs(b.pts)) if (cross(p, q, r, s)) crossings++;
  }
  if (crossings > LIMITS.crossings) out.push({ level: 'warn', code: 'crossings', message: `${crossings} line crossings. Try another layout or direction, or reorder the boxes in the code.` });
  return out;
}
