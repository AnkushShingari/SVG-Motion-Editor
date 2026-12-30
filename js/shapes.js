// Outlines in a box from -50 to 50. Use only M, L, C and Z so every number can be scaled.
const regular = (n, inner) => 'M' + Array.from({length:inner ? n * 2 : n}, (_, i) => {
  const a = i * Math.PI * 2 / (inner ? n * 2 : n) - Math.PI / 2, r = inner && i % 2 ? inner : 50;
  return `${(Math.cos(a) * r).toFixed(1)},${(Math.sin(a) * r).toFixed(1)}`;
}).join('L') + 'Z';
const SHAPES = {
  rect: 'M-100,-50L100,-50L100,50L-100,50Z',
  square: 'M-50,-50L50,-50L50,50L-50,50Z',
  circle: 'M0,-50C28,-50 50,-28 50,0C50,28 28,50 0,50C-28,50 -50,28 -50,0C-50,-28 -28,-50 0,-50Z',
  ellipse: 'M0,-32C28,-32 50,-18 50,0C50,18 28,32 0,32C-28,32 -50,18 -50,0C-50,-18 -28,-32 0,-32Z',
  triangle: 'M0,-45L50,45L-50,45Z',
  'right triangle': 'M-45,-45L45,45L-45,45Z',
  diamond: 'M0,-50L40,0L0,50L-40,0Z',
  pentagon: regular(5), hexagon: regular(6), octagon: regular(8),
  star: regular(5, 22), burst: regular(12, 38),
  heart: 'M0,45C-70,0 -50,-45 -24,-45C-10,-45 0,-35 0,-24C0,-35 10,-45 24,-45C50,-45 70,0 0,45Z',
  arrow: 'M-50,-15L10,-15L10,-35L50,0L10,35L10,15L-50,15Z',
  'double arrow': 'M-50,0L-20,-30L-20,-12L20,-12L20,-30L50,0L20,30L20,12L-20,12L-20,30Z',
  plus: 'M-15,-50L15,-50L15,-15L50,-15L50,15L15,15L15,50L-15,50L-15,15L-50,15L-50,-15L-15,-15Z',
  check: 'M-50,0L-32,-18L-12,2L32,-42L50,-24L-12,38Z',
  line: 'M-50,-4L50,-4L50,4L-50,4Z',
  parallelogram: 'M-25,-30L50,-30L25,30L-50,30Z',
  trapezoid: 'M-25,-30L25,-30L50,30L-50,30Z',
  'speech bubble': 'M-50,-40L50,-40L50,20L-5,20L-30,45L-25,20L-50,20Z',
  cloud: 'M-28,30C-55,30 -58,-8 -28,-8C-30,-42 18,-48 24,-16C55,-24 62,30 28,30Z',
  lightning: 'M5,-50L-30,8L-4,8L-12,50L30,-12L4,-12L22,-50Z',
  moon: 'M10,-50C-60,-48 -60,48 10,50C-20,25 -20,-25 10,-50Z'
};
const halves = new Map();
function drawShape(l, parent) {
  const s = +l.size;
  halves.set(l.id, l.type === 'rect' ? [s, s / 2] : [s / 2, s / 2]);
  const d = (SHAPES[l.type] || SHAPES.square).replace(/-?\d+(\.\d+)?/g, n => +(n * s / 100).toFixed(2));
  return el('path', {d, 'stroke-linejoin':'round'}, parent);
}
function bounds(set) {
  const edges = set.map(l => {
    const [w, h] = l.source || l.type === 'image' ? [l.size / 2, l.size * l.ratio / 2] : halves.get(l.id) || [20, 20];
    return [l.x - w, l.y - h, l.x + w, l.y + h];
  });
  return [0, 1, 2, 3].map(i => Math[i < 2 ? 'min' : 'max'](...edges.map(e => e[i])));
}
function drawHandles() {
  const set = movable().filter(l => l.type !== 'audio'); if (!set.length) return;
  const [x1, y1, x2, y2] = bounds(set), g = el('g', {id:'handles'}, art);
  [[x1, y1, 'nwse'], [x2, y1, 'nesw'], [x2, y2, 'nwse'], [x1, y2, 'nesw']].forEach(([x, y, cursor]) => {
    const h = el('rect', {x:x - 8, y:y - 8, width:16, height:16, rx:4, fill:'#ffffff', stroke:'#4f46e5', 'stroke-width':3, 'data-handle':1}, g);
    h.style.cursor = cursor + '-resize';
  });
}
// Scales the selection around its center, keeping proportions.
function resize(e) {
  const set = movable().filter(l => l.type !== 'audio'), [x1, y1, x2, y2] = bounds(set), cx = (x1 + x2) / 2, cy = (y1 + y2) / 2;
  const distance = ev => { const p = point(ev); return Math.hypot(p.x - cx, p.y - cy); };
  const start = distance(e) || 1, from = set.map(l => ({size:+l.size, x:l.x, y:l.y}));
  let moved = false;
  art.setPointerCapture(e.pointerId);
  art.onpointermove = ev => {
    if (!moved) { snapshot(); moved = true; }
    const r = Math.max(distance(ev) / start, .05);
    set.forEach((l, i) => {
      l.size = Math.max(8, Math.min(1200, Math.round(from[i].size * r)));
      if (set.length > 1) { l.x = Math.round(cx + (from[i].x - cx) * r); l.y = Math.round(cy + (from[i].y - cy) * r); }
    });
    render();
  };
  art.onpointerup = art.onpointercancel = () => { art.onpointermove = null; update(); };
}
$('shapes').replaceChildren(...Object.entries(SHAPES).map(([type, d]) => {
  const b = document.createElement('button');
  b.className = 'btn shape'; b.title = type; b.setAttribute('aria-label', `Add ${type}`);
  b.innerHTML = `<svg viewBox="${type === 'rect' ? '-105 -105 210 210' : '-55 -55 110 110'}" fill="currentColor"><path d="${d}"/></svg>`;
  b.onclick = () => {
    now = 0;
    change(() => { const l = layer(type, {anim:'none', ...center()}); doc.layers.push(l); picked = new Set([l.id]); selected = l.id; });
  };
  return b;
}));
// While dragging: a thirds grid, plus a line wherever an edge or center lines up
// with the canvas or another visible item. Hold Alt to move without snapping.
function snapMove(set, from, dx, dy, free) {
  art.querySelector('#guides')?.remove();
  const [W, H] = dims(), g = el('g', {id:'guides', 'pointer-events':'none'}, art);
  const line = (axis, v, strong) => el('line', {
    ...(axis ? {x1:0, x2:W, y1:v, y2:v} : {x1:v, x2:v, y1:0, y2:H}),
    stroke:strong ? '#ff2d96' : '#ffffff', 'stroke-width':strong ? 1.5 : 1, opacity:strong ? 1 : .25, 'vector-effect':'non-scaling-stroke'
  }, g);
  for (const i of [1, 2]) { line(0, W * i / 3); line(1, H * i / 3); }
  const others = doc.layers.filter(l => !set.includes(l) && !l.hidden && l.type !== 'audio' && now >= l.delay && now <= l.delay + l.length);
  const moving = bounds(set.map((l, i) => ({...l, x:from[i][0] + dx, y:from[i][1] + dy})));
  const shift = [0, 1].map(axis => {
    const size = axis ? H : W;
    const targets = [0, size / 2, size, ...others.flatMap(l => { const b = bounds([l]); return [b[axis], (b[axis] + b[axis + 2]) / 2, b[axis + 2]]; })];
    const points = [moving[axis], (moving[axis] + moving[axis + 2]) / 2, moving[axis + 2]];
    let best = null;
    for (const t of targets) for (const p of points)
      if (Math.abs(t - p) < 7 && (!best || Math.abs(t - p) < Math.abs(best.by))) best = {by:t - p, at:t};
    if (!best || free) return 0;
    line(axis, best.at, true);
    return best.by;
  });
  return [dx + shift[0], dy + shift[1]];
}
