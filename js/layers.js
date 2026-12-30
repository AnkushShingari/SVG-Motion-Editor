let picked = new Set();
const chosen = () => picked.has(selected) ? doc.layers.filter(l => picked.has(l.id)) : doc.layers.filter(l => l.id === selected);
const movable = () => chosen().filter(l => !l.locked && !l.hidden);
const label = l => l.name || (l.type === 'text' ? l.text || 'Empty text' : l.type);
const uid = () => Math.random().toString(36).slice(2, 8);

let lastTap = {};
function isDouble(id) {
  const double = id && lastTap.id === id && Date.now() - lastTap.time < 400;
  lastTap = {id, time:Date.now()};
  return Boolean(double);
}
function pick(id, e = {}) {
  const l = doc.layers.find(m => m.id === id);
  if (!l) { if (!e.shiftKey) { picked.clear(); selected = null; } return; }
  const ids = l.group && !e.altKey ? doc.layers.filter(m => m.group === l.group).map(m => m.id) : [id];
  const has = chosen().some(m => m.id === id);
  if (e.shiftKey) {
    picked = new Set(chosen().map(m => m.id));
    ids.forEach(i => has ? picked.delete(i) : picked.add(i));
    selected = has ? [...picked].at(-1) ?? null : id;
  } else {
    const current = chosen().map(m => m.id);
    const solo = current.length === 1 && current[0] === id && !e.whole;
    if (e.altKey || (!solo && !ids.every(i => current.includes(i)))) picked = new Set(ids);
    selected = id;
  }
}
const PALETTE = ['#e5484d', '#0091ff', '#30a46c', '#f76b15', '#8e4ec6', '#e93d82', '#12a594', '#ad7f00'];
const collapsed = new Set();
function groupInfo(id) {
  doc.groups ??= {};
  const n = doc.groups[id] ??= Object.keys(doc.groups).length;
  return {name:doc.groupNames?.[id] || `Group ${n + 1}`, color:PALETTE[n % PALETTE.length]};
}
// Stacking units, bottom first: a whole group, or one ungrouped layer.
function units() {
  const out = [], seen = new Set();
  for (const l of [...doc.layers].reverse()) {
    if (!l.group) out.unshift([l]);
    else if (!seen.has(l.group)) { seen.add(l.group); out.unshift(doc.layers.filter(m => m.group === l.group)); }
  }
  return out;
}
// Reorder within a group when only part of it is selected, otherwise move whole units.
function arrange(set, move) {
  const all = units(), home = all.find(u => set.every(l => u.includes(l)));
  if (home && set.length < home.length) { const next = move(home, l => set.includes(l)); home.splice(0, home.length, ...next); doc.layers = all.flat(); }
  else doc.layers = move(all, u => u.some(l => set.includes(l))).flat();
}
function order(where) {
  const set = chosen(); if (!set.length) return;
  change(() => arrange(set, (items, on) => {
    const a = [...items];
    if (where === 'front') return [...a.filter(x => !on(x)), ...a.filter(on)];
    if (where === 'back') return [...a.filter(on), ...a.filter(x => !on(x))];
    const step = where === 'up' ? 1 : -1;
    for (const x of step > 0 ? [...items].reverse() : items) {
      const i = a.indexOf(x), other = a[i + step];
      if (on(x) && other && !on(other)) [a[i], a[i + step]] = [other, x];
    }
    return a;
  }));
}
function group() {
  const set = chosen(); if (set.length < 2) return toast('Shift-click at least two layers first');
  change(() => {
    const id = uid(), at = doc.layers.indexOf(set.at(-1));
    const below = doc.layers.slice(0, at + 1).filter(l => !set.includes(l));
    set.forEach(l => l.group = id);
    doc.layers = [...below, ...set, ...doc.layers.slice(at + 1)];
  });
}
const ungroup = () => chosen().length && change(() => chosen().forEach(l => delete l.group));
function duplicate() {
  const set = chosen(); if (!set.length) return;
  change(() => {
    const groups = {};
    const copies = set.map(l => ({...l, track:undefined, id:uid(), x:l.x + 24, y:l.y + 24, group:l.group && (groups[l.group] ??= uid())}));
    doc.layers.push(...copies);
    picked = new Set(copies.map(l => l.id)); selected = copies.at(-1).id;
  });
}
function remove() {
  const set = movable(); if (set.length) change(() => { doc.layers = doc.layers.filter(l => !set.includes(l)); selected = null; });
}
function button(text, cls, onclick) {
  const b = document.createElement('button');
  b.className = cls; b.textContent = text; b.onclick = onclick; return b;
}
// Where a drop would land: a group header, a layer row, or outside every group.
function dropTarget(e) {
  const hit = document.elementFromPoint(e.clientX, e.clientY);
  return hit?.closest('#dropout, [data-head], [data-drop]') || (hit === $('layers') ? $('dropout') : null);
}
function moveLayers(target, before, isGroup) {
  const set = chosen(), head = target.dataset.head, to = doc.layers.find(l => l.id === target.dataset.drop);
  if (!set.length || set.includes(to) || (isGroup && head && head === set[0].group)) return update();
  change(() => {
    const rest = doc.layers.filter(l => !set.includes(l));
    const gid = head || to?.group, members = rest.filter(l => gid && l.group === gid);
    let group, at = rest.length;
    if (head || (isGroup && to)) {
      const block = members.length ? members : to ? [to] : [];
      at = block.length ? rest.indexOf(before ? block.at(-1) : block[0]) + (before ? 1 : 0) : doc.layers.indexOf(set[0]);
      // The lower half of a header means "into this group, at the top".
      if (head && !isGroup && !before) { group = head; at = members.length ? rest.indexOf(members.at(-1)) + 1 : at; }
      else if (head && !isGroup) at = members.length ? rest.indexOf(members.at(-1)) + 1 : at;
    } else if (to) { group = to.group; at = rest.indexOf(to) + (before ? 1 : 0); }
    if (!isGroup) set.forEach(l => { if (group) l.group = group; else delete l.group; });
    rest.splice(at, 0, ...set);
    doc.layers = rest;
  });
}
// Click selects. Dragging a layer moves it into or out of groups; dragging a header moves the group.
function draggable(node, id, isGroup) {
  node.dataset.layer = id;
  node.onpointerdown = e => {
    pick(id, isGroup ? {shiftKey:e.shiftKey, whole:true} : e);
    const y = e.clientY; let over = null, before = false, dragging = false;
    node.setPointerCapture(e.pointerId);
    const unmark = () => over?.classList.remove('drop', 'drop-before', 'drop-after');
    const clear = () => { unmark(); $('dropout').hidden = true; node.onpointermove = null; };
    node.onpointermove = ev => {
      if (!dragging && Math.abs(ev.clientY - y) < 6) return;
      dragging = true; $('dropout').hidden = isGroup;
      unmark(); over = dropTarget(ev);
      if (!over) return;
      const box = over.getBoundingClientRect(); before = ev.clientY < box.top + box.height / 2;
      const own = chosen().some(l => l.id === over.dataset.drop);
      if (!own) over.classList.add(over.id === 'dropout' ? 'drop' : before ? 'drop-before' : 'drop-after');
    };
    node.onpointerup = () => {
      const target = over; clear();
      if (dragging && target) moveLayers(target, before, isGroup); else update();
    };
    node.onpointercancel = () => { clear(); update(); };
  };
  node.onclick = e => { if (!e.detail) select(id, e); };
}
function row(l) {
  const li = document.createElement('li'); li.className = 'flex gap-1 items-center';
  const name = button(label(l), 'btn layer');
  name.setAttribute('aria-pressed', chosen().includes(l));
  draggable(name, l.id);
  // Inside a group, a click edits just that layer.
  if (l.group) {
    const down = name.onpointerdown;
    name.onpointerdown = e => { down(e); if (!e.shiftKey) { picked = new Set([l.id]); selected = l.id; } };
    name.onclick = e => { if (!e.detail) select(l.id, {altKey:true}); };
  }
  if (l.id === selected) name.classList.add('editing');
  if (l.hidden) name.classList.add('dim');
  li.append(name, statusIcons([l]));
  li.dataset.drop = l.id;
  return li;
}
function renameGroup(id, title) {
  const input = document.createElement('input'); input.value = groupInfo(id).name;
  input.className = 'rename'; input.setAttribute('aria-label', 'Group name');
  let done = false;
  const finish = keep => {
    if (done) return; done = true;
    const value = input.value.trim();
    if (keep && value && value !== groupInfo(id).name) change(() => (doc.groupNames ??= {})[id] = value);
    else panels();
  };
  input.onkeydown = e => { if (e.key === 'Enter') finish(true); if (e.key === 'Escape') finish(false); };
  input.onblur = () => finish(true);
  title.replaceWith(input); input.select();
}
function renderLayers() {
  $('layers').replaceChildren(...units().reverse().map(u => {
    if (!u[0].group) return row(u[0]);
    const id = u[0].group, info = groupInfo(id), open = !collapsed.has(id);
    const li = document.createElement('li'); li.className = 'group'; li.style.setProperty('--group', info.color);
    const head = document.createElement('div'); head.className = 'flex gap-1 items-center';
    const arrow = button(open ? '▾' : '▸', 'btn', () => { open ? collapsed.add(id) : collapsed.delete(id); renderLayers(); });
    arrow.setAttribute('aria-expanded', open); arrow.setAttribute('aria-label', `Toggle ${info.name}`);
    const title = button(`${info.name} (${u.length})`, 'btn layer');
    title.setAttribute('aria-pressed', u.every(l => chosen().includes(l)));
    draggable(title, u.at(-1).id, true);
    const edit = button('✎', 'btn', () => renameGroup(id, title));
    edit.title = 'Rename group'; edit.setAttribute('aria-label', 'Rename group');
    head.dataset.head = id;
    head.append(arrow, title, edit, statusIcons(u)); li.append(head);
    if (open) { const list = document.createElement('ul'); list.className = 'space-y-1 mt-1'; list.append(...[...u].reverse().map(row)); li.append(list); }
    return li;
  }));
}
document.querySelectorAll('[data-act]').forEach(b => b.onclick = () => {
  const act = b.dataset.act;
  if (act === 'group') group(); else if (act === 'ungroup') ungroup(); else order(act);
});
document.onkeydown = e => {
  if (e.target.matches('input,select')) return;
  const key = e.key.toLowerCase(), cmd = e.ctrlKey || e.metaKey;
  const move = {arrowleft:[-1,0], arrowright:[1,0], arrowup:[0,-1], arrowdown:[0,1]}[key];
  const jump = t => { setPlaying(false); now = clamp(t, 0, doc.length); seek(); moveHead(); };
  if (key === ' ') { if (e.target.matches('button')) return; $('play').click(); }
  else if (key === ',') jump(round(now - .01));
  else if (key === '.') jump(round(now + .01));
  else if (key === 'home') jump(0);
  else if (key === 'end') jump(doc.length);
  else if (cmd && key === 'g') e.shiftKey ? ungroup() : group();
  else if (cmd && key === 'd') duplicate();
  else if (cmd && key === 'z') $(e.shiftKey ? 'redo' : 'undo').click();
  else if (cmd && key === 'y') $('redo').click();
  else if (cmd && key === 'a') { picked = new Set(doc.layers.map(l => l.id)); selected = doc.layers.at(-1)?.id; render(); panels(); }
  else if (key === '[' || key === '{') order(e.shiftKey ? 'back' : 'down');
  else if (key === ']' || key === '}') order(e.shiftKey ? 'front' : 'up');
  else if (key === 'delete' || key === 'backspace') remove();
  else if (move && movable().length) { const k = e.shiftKey ? 10 : 1; change(() => movable().forEach(l => { l.x += move[0] * k; l.y += move[1] * k; })); }
  else return;
  e.preventDefault();
};
$('image').onchange = async e => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  try {
    const bitmap = await createImageBitmap(file), scale = Math.min(1, 1000 / Math.max(bitmap.width, bitmap.height));
    const canvas = Object.assign(document.createElement('canvas'), {width:Math.round(bitmap.width * scale), height:Math.round(bitmap.height * scale)});
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const ratio = canvas.height / canvas.width;
    const l = layer('image', {...center(), name:file.name, src:canvas.toDataURL('image/webp', .85), ratio, size:Math.round(Math.min(300, 300 / ratio)), anim:'none'});
    now = 0;
    change(() => { doc.layers.push(l); picked = new Set([l.id]); selected = l.id; });
    try { localStorage.setItem('svg-motion-editor', JSON.stringify(doc)); } catch { toast('Too large to autosave. Export before closing.'); }
  } catch { toast('Could not read that image. Try a PNG or JPG.'); }
};
