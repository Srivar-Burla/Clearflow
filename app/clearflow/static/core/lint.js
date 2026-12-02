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
  return out;
}

function segs(pts) { const s = []; for (let i = 0; i < pts.length - 1; i++) s.push([pts[i], pts[i + 1]]); return s; }
function cross(a, b, c, d) {
  const o = (p, q, r) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  const near = (p, q) => Math.abs(p.x - q.x) < 1 && Math.abs(p.y - q.y) < 1;
  if (near(a, c) || near(a, d) || near(b, c) || near(b, d)) return false;
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
}

export function lintLayout(edges, nodes) {
  const out = [];
  let crossings = 0;
  for (let i = 0; i < edges.length; i++) for (let j = i + 1; j < edges.length; j++) {
    const a = edges[i], b = edges[j];
    if (a.src === b.src || a.dst === b.dst || a.src === b.dst || a.dst === b.src) continue;
    for (const [p, q] of segs(a.pts)) for (const [r, s] of segs(b.pts)) if (cross(p, q, r, s)) crossings++;
  }
  if (crossings > LIMITS.crossings) out.push({ level: 'warn', code: 'crossings', message: `${crossings} line crossings. Try another layout or direction, or reorder the boxes in the code.` });
  return out;
}
