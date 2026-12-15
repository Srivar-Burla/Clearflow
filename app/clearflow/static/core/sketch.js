// Hand-drawn look (style=sketch). The diagram is drawn as usual, then every outline and line is
// redrawn with rough.js (MIT) in the same colours, and text switches to the Caveat hand-written
// font. The original shapes stay in place, invisible, so the editor can still click and drag them.

const SKETCH_SKIP = 'defs, marker, clipPath, mask, pattern, symbol, .ps-hits, [data-icon]';
const SKETCH_FONT = '"Caveat", "Segoe Print", "Bradley Hand", cursive';

function rgb(hex) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return `rgb(${n >> 16}, ${(n >> 8) & 255}, ${n & 255})`;
}
function paint(v) { return v && v !== 'none' && !/^rgba\(.*,\s*0\)$/.test(v) && v !== 'transparent' ? v : null; }
function roundRectPath(x, y, w, h, rx) {
  rx = Math.max(0, Math.min(rx || 0, w / 2, h / 2));
  if (!rx) return `M${x},${y} H${x + w} V${y + h} H${x} Z`;
  return `M${x + rx},${y} H${x + w - rx} Q${x + w},${y} ${x + w},${y + rx} V${y + h - rx} Q${x + w},${y + h} ${x + w - rx},${y + h} H${x + rx} Q${x},${y + h} ${x},${y + h - rx} V${y + rx} Q${x},${y} ${x + rx},${y} Z`;
}

export function sketchSvg(svgText, theme, opts = {}) {
  const rough = globalThis.rough;
  if (!rough || typeof document === 'undefined') return svgText;
  const host = document.createElement('div');
  host.style.cssText = 'position:absolute;left:-99999px;top:0;pointer-events:none';
  host.innerHTML = svgText;
  document.body.append(host);
  try {
    const svg = host.querySelector('svg');
    if (!svg) return svgText;
    const gen = rough.generator();
    const NS = 'http://www.w3.org/2000/svg';
    let seed = 7;
    // Pale card outlines vanish once they wobble, so a sketch draws them in the line colour.
    const faint = rgb(theme.nodeStroke), ink = theme.edge;
    const shapes = [...svg.querySelectorAll('rect, path, circle, ellipse, line, polygon, polyline')];
    const bg = svg.querySelector(':scope > rect');
    for (const el of shapes) {
      if (el === bg || el.closest(SKETCH_SKIP) || el.ownerSVGElement !== svg) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || el.closest('[visibility=hidden]')) continue;
      let stroke = paint(cs.stroke);
      const fill = paint(cs.fill);
      if (stroke && stroke === faint) stroke = ink;
      if (!stroke && !fill) continue;
      const sw = parseFloat(cs.strokeWidth) || 1;
      const o = { seed: seed++, roughness: 1.35, bowing: 1.1, stroke: stroke || 'none', strokeWidth: stroke ? Math.max(1, sw) : 0,
        fill: fill || undefined, fillStyle: 'solid', preserveVertices: true, disableMultiStroke: sw > 2 };
      if (cs.strokeDasharray && cs.strokeDasharray !== 'none') o.strokeLineDash = cs.strokeDasharray.split(/[ ,]+/).map(Number).filter(n => !isNaN(n));
      let d;
      const tag = el.tagName.toLowerCase(), n = k => parseFloat(el.getAttribute(k)) || 0;
      try {
        if (tag === 'rect') {
          const w = n('width'), h = n('height');
          if (w < 4 || h < 4) continue;
          d = gen.path(roundRectPath(n('x'), n('y'), w, h, n('rx') || n('ry')), o);
        } else if (tag === 'circle') { if (n('r') < 8) continue; d = gen.circle(n('cx'), n('cy'), n('r') * 2, o); }
        else if (tag === 'ellipse') d = gen.ellipse(n('cx'), n('cy'), n('rx') * 2, n('ry') * 2, o);
        else if (tag === 'line') d = gen.line(n('x1'), n('y1'), n('x2'), n('y2'), o);
        else if (tag === 'polygon' || tag === 'polyline') {
          const pts = (el.getAttribute('points') || '').trim().split(/[\s,]+/).map(Number);
          const P = []; for (let i = 0; i + 1 < pts.length; i += 2) P.push([pts[i], pts[i + 1]]);
          if (P.length < 2) continue;
          d = tag === 'polygon' ? gen.polygon(P, o) : gen.linearPath(P, o);
        } else {
          const pd = el.getAttribute('d');
          if (!pd || pd.length > 4000) continue;
          d = gen.path(pd, o);
        }
      } catch { continue; }
      const g = document.createElementNS(NS, 'g');
      g.setAttribute('class', 'cf-sketch');
      g.setAttribute('pointer-events', 'none');
      if (el.getAttribute('transform')) g.setAttribute('transform', el.getAttribute('transform'));
      if (cs.opacity && cs.opacity !== '1') g.setAttribute('opacity', cs.opacity);
      for (const p of gen.toPaths(d)) {
        const pe = document.createElementNS(NS, 'path');
        pe.setAttribute('d', p.d);
        pe.setAttribute('stroke', p.stroke || 'none');
        pe.setAttribute('stroke-width', String(p.strokeWidth || 0));
        pe.setAttribute('fill', p.fill || 'none');
        pe.setAttribute('stroke-linecap', 'round');
        pe.setAttribute('stroke-linejoin', 'round');
        if (o.strokeLineDash && p.stroke && p.stroke !== 'none') pe.setAttribute('stroke-dasharray', o.strokeLineDash.join(' '));
        g.append(pe);
      }
      el.parentNode.insertBefore(g, el);
      // Keep the original for clicks and arrowheads, but stop it painting.
      el.style.setProperty('fill-opacity', '0');
      el.style.setProperty('stroke-opacity', '0');
      el.removeAttribute('filter');
    }
    svg.setAttribute('font-family', SKETCH_FONT);
    const style = document.createElementNS(NS, 'style');
    style.textContent = (opts.sketchFont || '') + `svg text, svg tspan, svg foreignObject * { font-family: ${SKETCH_FONT} !important; }`;
    svg.insertBefore(style, svg.firstChild);
    svg.setAttribute('data-style', 'sketch');
    return svg.outerHTML;
  } finally {
    host.remove();
  }
}
