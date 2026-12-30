const NS = 'http://www.w3.org/2000/svg';
const $ = id => document.getElementById(id);
const art = $('art');
const FONTS = ['Inter','Roboto','Montserrat','Playfair Display','Oswald','Merriweather','Bebas Neue','Pacifico','Space Mono'];
const WEIGHTS = {'Bebas Neue':'', 'Pacifico':'', 'Space Mono':':wght@400;700', 'Oswald':':wght@400;700'};
const fontURL = f => `https://fonts.googleapis.com/css2?family=${f.replace(/ /g,'+')}${WEIGHTS[f] ?? ':wght@400;700;900'}&display=swap`;
const ANIMS = {none:'None', draw:'Stroke draw', fade:'Fill fade', letters:'Letters fade in', rise:'Letters rise', type:'Typewriter', wave:'Wave', pop:'Pop in', spin:'Spin', pulse:'Pulse', flicker:'Neon flicker'};
const PER_LETTER = ['draw','letters','rise','type','wave'];
const KEYFRAMES = `
@keyframes draw{0%{stroke-dashoffset:var(--len);fill-opacity:0}70%{fill-opacity:0}100%{stroke-dashoffset:0;fill-opacity:1}}
@keyframes fade{from{opacity:0}}
@keyframes rise{from{opacity:0;transform:translateY(40px)}}
@keyframes wave{50%{transform:translateY(-18px)}}
@keyframes pop{0%{opacity:0;transform:scale(0)}70%{transform:scale(1.15)}}
@keyframes spin{to{transform:rotate(360deg)}}
@keyframes pulse{50%{transform:scale(1.12)}}
@keyframes flicker{0%,18%,22%,60%{opacity:.15}20%,24%,55%,64%,100%{opacity:1}}
@keyframes show{from,to{visibility:visible}}
@keyframes outFade{to{opacity:0}}
@keyframes outDrop{to{opacity:0;transform:translateY(80px)}}
@keyframes outShrink{to{opacity:0;transform:scale(0)}}
.fx{transform-box:fill-box;transform-origin:center}`;

const dims = () => {
  const [a, b] = (doc.ratio || '16:9').split(':').map(Number);
  return a >= b ? [800, Math.round(800 * b / a)] : [Math.round(800 * a / b), 800];
};
const center = () => { const [w, h] = dims(); return {x:w / 2, y:h / 2}; };
const layer = (type, extra = {}) => ({
  id: Math.random().toString(36).slice(2,8), type, x:400, y:225,
  text:'Make it move', font:'Montserrat', weight:'900', size: type === 'text' ? 72 : 120, spacing:0,
  fill:'#ffd23f', fill2:'#ff5c8a', gradient:false, stroke:'#ffffff', strokeWidth: type === 'text' ? 2 : 0,
  anim: type === 'text' ? 'draw' : 'pop', duration:2, delay:0, ...extra
});
const PRESETS = {
  neon: () => ({bg:'#0d0b1f', layers:[
    layer('rect',{size:300, fill:'none', stroke:'#27e0ff', strokeWidth:5, anim:'draw'}),
    layer('text',{text:'Open late', font:'Pacifico', weight:'400', size:96, fill:'#ff4fd8', stroke:'#ff4fd8', anim:'flicker', delay:1})]}),
  launch: () => ({bg:'#2334d0', layers:[
    layer('star',{x:660, y:110, size:90, anim:'spin', duration:8}),
    layer('text',{text:'We are live', size:96, y:200, gradient:true, strokeWidth:0, anim:'rise'}),
    layer('text',{text:'Come take a look', font:'Inter', weight:'400', size:32, y:300, fill:'#ffffff', strokeWidth:0, anim:'type', delay:1.5})]})
};

let doc = PRESETS.launch(), selected = null, history = [], now = 0, playing = true, last = 0, total = 10, anims = [], exporting = false;
try { doc = JSON.parse(localStorage.getItem('svg-motion-editor') || localStorage.getItem('kinetic')) || doc; } catch {}
const current = () => doc.layers.find(l => l.id === selected);
let future = [], lastSaved = '';
const save = () => {
  const state = JSON.stringify(doc);
  if (state !== lastSaved) { future = []; $('redo').disabled = true; lastSaved = state; }
  try { localStorage.setItem('svg-motion-editor', JSON.stringify(doc)); } catch {} };
const snapshot = () => { history.push(JSON.stringify(doc)); if (history.length > 50) history.shift(); };

function el(name, attrs = {}, parent) {
  const node = document.createElementNS(NS, name);
  for (const k in attrs) node.setAttribute(k, attrs[k]);
  parent?.appendChild(node);
  return node;
}
function animate(node, l, i = 0, n = 1) {
  if (l.anim === 'none') return;
  const d = l.duration, step = d * .5 / n;
  let name = l.anim, time = d, delay = l.delay, rest = 'ease-out 1 both';
  if (['letters','rise','type'].includes(name)) { time = name === 'type' ? .01 : d * .5; delay += i * step * (name === 'type' ? 2 : 1); name = name === 'rise' ? 'rise' : 'fade'; }
  if (name === 'draw') { delay += i * step; time = d * .5; const len = l.size * 8; node.style.setProperty('--len', len); node.style.strokeDasharray = len; rest = 'ease-in-out 1 both'; }
  if (name === 'wave') { delay += i * .08; rest = 'ease-in-out infinite both'; }
  if (name === 'spin') rest = 'linear infinite both';
  if (name === 'pulse' || name === 'flicker') rest = 'ease-in-out infinite both';
  node.classList.add('fx');
  node.dataset.d = delay;
  node.style.animation = `${name} ${time}s ${delay.toFixed(3)}s ${rest}`;
}
function paint(node, l, defs) {
  let fill = l.fill;
  if (l.gradient) {
    const g = el('linearGradient', {id:'g'+l.id, gradientUnits:'userSpaceOnUse', x1:0, x2:400, spreadMethod:'reflect'}, defs);
    el('stop', {offset:0, 'stop-color':l.fill}, g);
    el('stop', {offset:1, 'stop-color':l.fill2}, g);
    el('animateTransform', {attributeName:'gradientTransform', type:'translate', from:'0 0', to:'800 0', dur:'4s', repeatCount:'indefinite'}, g);
    fill = `url(#g${l.id})`;
  }
  const drawing = l.anim === 'draw';
  node.setAttribute('fill', fill);
  node.setAttribute('stroke', drawing && !+l.strokeWidth ? l.fill : l.stroke);
  node.setAttribute('stroke-width', drawing ? Math.max(l.strokeWidth, 2) : l.strokeWidth);
  node.setAttribute('stroke-linecap', 'round');
}
function render() {
  const [W, H] = dims();
  art.setAttribute('viewBox', `0 0 ${W} ${H}`);
  art.style.width = `min(100%, ${70 * W / H}vh)`;
  $('ratio').value = doc.ratio || '16:9';
  art.replaceChildren();
  el('style', {}, art).textContent = [...new Set(doc.layers.filter(l => l.type === 'text').map(l => `@import url('${fontURL(l.font)}');`))].join('') + KEYFRAMES;
  const defs = el('defs', {}, art);
  el('rect', {width:W, height:H, fill:doc.bg}, art);
  for (const l of doc.layers) {
    if (l.hidden || l.type === 'audio') continue;
    const g = el('g', {'data-id':l.id, transform:`translate(${l.x} ${l.y})`}, art);
    if (chosen().includes(l)) g.classList.add('selected');
    if (l.id === selected) g.classList.add('editing');
    if (l.locked) g.style.pointerEvents = 'none';
    g.style.visibility = 'hidden'; g.dataset.d = l.delay;
    g.style.animation = `show ${l.length}s ${l.delay}s linear`;
    const out = el('g', {}, g);
    if (l.exit !== 'none') {
      const d = Math.min(.6, l.length / 2), at = l.delay + l.length - d;
      out.classList.add('fx'); out.dataset.d = at;
      out.style.animation = `${l.exit} ${d}s ${at}s ease-in forwards`;
    }
    const box = el('g', {}, out);
    if (l.type === 'text') {
      const style = {'font-family':l.font, 'font-size':l.size, 'font-weight':l.weight, 'dominant-baseline':'central'};
      const whole = el('text', {...style, 'text-anchor':'middle', 'letter-spacing':l.spacing}, box);
      whole.textContent = l.text; whole.style.whiteSpace = 'pre';
      paint(whole, l, defs);
      const bounds = whole.getBBox(); halves.set(l.id, [bounds.width / 2, bounds.height / 2]);
      if (PER_LETTER.includes(l.anim) && l.text.trim()) {
        const chars = [...l.text]; let at = 0;
        const xs = chars.map(c => { const x = whole.getStartPositionOfChar(at).x; at += c.length; return x; });
        whole.remove();
        chars.forEach((c, i) => {
          if (!c.trim()) return;
          const t = el('text', {...style, x:xs[i]}, box);
          t.textContent = c; paint(t, l, defs); animate(t, l, i, chars.length);
        });
      } else animate(box, l);
    } else if (l.type === 'video') {
      const w = +l.size, h = w * l.ratio;
      const frameBox = el('foreignObject', {x:-w/2, y:-h/2, width:w, height:h, 'data-video':l.id}, box);
      frameBox.append(player(l));
      animate(frameBox, {...l, anim:l.anim === 'draw' || PER_LETTER.includes(l.anim) && l.anim !== 'wave' ? 'fade' : l.anim});
    } else if (l.type === 'image') {
      const w = +l.size, h = w * l.ratio;
      animate(el('image', {href:l.src, x:-w/2, y:-h/2, width:w, height:h}, box), {...l, anim:l.anim === 'draw' || PER_LETTER.includes(l.anim) && l.anim !== 'wave' ? 'fade' : l.anim});
    } else {
      const s = +l.size, r = s / 2;
      const shape = drawShape(l, box);
      paint(shape, l, defs);
      animate(shape, {...l, anim: l.anim === 'wave' || !PER_LETTER.includes(l.anim) || l.anim === 'draw' ? l.anim : 'fade'});
    }
  }
  drawHandles();
  total = doc.length;
  $('scrub').max = total;
  anims = art.getAnimations({subtree:true});
  seek();
}
function seek() {
  anims.forEach(a => { a.pause(); a.currentTime = now * 1000; });
  art.pauseAnimations(); art.setCurrentTime(now);
  $('scrub').value = now;
  $('time').textContent = `${now.toFixed(3)} / ${total.toFixed(3)}s`;
}
function tick(ts) {
  syncAudio();
  if (playing && !exporting) {
    now += Math.min((ts - last) / 1000, .1);
    if (now >= total) { if ($('loop').checked) now = 0; else { now = total; setPlaying(false); } }
    seek();
  }
  last = ts; requestAnimationFrame(tick);
}
function setPlaying(v) { playing = v; $('play').textContent = v ? 'Pause' : 'Play'; }

const FIELDS = [['name','Layer name','text'],['text','Text','text'],['font','Font',FONTS],['weight','Weight',['400','700','900']],['size','Size','number'],['spacing','Letter spacing','number'],['anim','Animation',ANIMS],['delay','Start (s)','number'],['length','On screen (s)','number'],['duration','Intro speed (s)','number'],['exit','Exit',{none:'None', outFade:'Fade out', outDrop:'Drop away', outShrink:'Shrink'}],['fill','Fill','color'],['gradient','Moving gradient','checkbox'],['fill2','Gradient end','color'],['stroke','Stroke','color'],['strokeWidth','Stroke width','number']];
function panels() {
  $('bg').value = doc.bg;
  renderLayers();
  const box = $('inspector'), l = current();
  box.replaceChildren();
  renderTimeline();
  if (!l) { box.textContent = 'Select a layer to edit it.'; return; }
  const info = document.createElement('p'); info.className = 'editing-title';
  info.textContent = `Editing ${label(l)}` + (l.group ? ` in ${groupInfo(l.group).name}` : '');
  box.append(info);
  for (const [key, title, kind] of FIELDS) {
    if (l.type === 'audio' && !['name','delay','length'].includes(key)) continue;
    if (['image','video'].includes(l.type) && ['fill','gradient','fill2','stroke','strokeWidth'].includes(key)) continue;
    if (l.type !== 'text' && ['text','font','weight','spacing'].includes(key)) continue;
    const label = document.createElement('label'); label.textContent = title;
    const choice = typeof kind === 'object';
    const input = document.createElement(choice ? 'select' : 'input');
    if (choice) (Array.isArray(kind) ? kind.map(v => [v,v]) : Object.entries(kind)).forEach(([v,t]) => input.add(new Option(t, v)));
    else input.type = kind;
    if (kind === 'checkbox') input.checked = l[key];
    else input.value = l[key] === undefined ? '' : l[key] === 'none' && kind === 'color' ? '#000000' : l[key];
    if (kind === 'number') input.step = ['duration','delay','length'].includes(key) ? .001 : 1;
    input.onfocus = snapshot;
    input.oninput = async () => {
      l[key] = kind === 'checkbox' ? input.checked : kind === 'number' ? Math.max(key === 'spacing' ? -20 : ['duration','length'].includes(key) ? .01 : 0, +input.value || 0) : input.value;
      if (key === 'anim' || key === 'delay') now = 0;
      if (key === 'font' || key === 'weight') await loadFont(l);
      normalize(doc); save(); render();
    };
    input.onchange = () => { if (key === 'delay' || key === 'length') { normalize(doc); fit(l); } update(); };
    label.append(input); box.append(label);
  }
  if (l.type === 'audio' || l.type === 'video') box.append(volumeControl(l));
  const row = document.createElement('div'); row.className = 'flex flex-wrap gap-2';
  [['Duplicate', duplicate], ['Delete', remove]].forEach(([t, fn]) => {
    const b = document.createElement('button'); b.className = 'btn'; b.textContent = t; b.onclick = fn; row.append(b);
  });
  box.append(row);
  if (l.type === 'video' || l.type === 'audio') {
    const b = document.createElement('button'); b.className = 'btn mt-2'; b.textContent = l.muted ? 'Unmute' : 'Mute';
    b.onclick = () => change(() => l.muted = !l.muted); box.append(b);
  }
}
function volumeControl(l) {
  const label = document.createElement('label'), value = document.createElement('output'), input = document.createElement('input');
  const show = () => { const v = l.volume || 0; value.textContent = `${v > 0 ? '+' : ''}${v}%${v === -100 ? ' (mute)' : ''}`; };
  Object.assign(input, {type:'range', min:-100, max:100, step:1, value:l.volume || 0, className:'w-full', title:'Double-click to reset to 0'});
  input.onpointerdown = input.onfocus = snapshot;
  const set = v => { l.volume = v; show(); save(); renderTimeline(); };
  input.oninput = () => set(+input.value);
  input.ondblclick = () => { snapshot(); input.value = 0; set(0); };
  show(); label.append('Volume ', value, input);
  return label;
}
const update = () => { normalize(doc); now = Math.min(now, doc.length); save(); render(); panels(); };
const select = (id, e) => { pick(id, e); render(); panels(); };
function change(fn) { snapshot(); fn(); update(); }
async function loadFont(l) {
  if (l.type === 'video' || l.type === 'audio') return loadMedia(l);
  if (l.type !== 'text') return;
  let link = document.querySelector(`link[data-font="${l.font}"]`);
  if (!link) {
    link = Object.assign(document.createElement('link'), {rel:'stylesheet', href:fontURL(l.font)});
    link.dataset.font = l.font;
    await new Promise(done => { link.onload = link.onerror = done; document.head.append(link); });
  }
  try { await document.fonts.load(`${l.weight} 40px "${l.font}"`, l.text); } catch {}
}

const point = e => new DOMPoint(e.clientX, e.clientY).matrixTransform(art.getScreenCTM().inverse());
art.onpointerdown = e => {
  if (e.target.dataset.handle) return resize(e);
  const id = e.target.closest('[data-id]')?.dataset.id ?? null;
  select(id, {shiftKey:e.shiftKey, altKey:e.altKey || (!e.shiftKey && isDouble(id))});
  const set = movable(); if (!set.length || e.shiftKey) return;
  const start = point(e), from = set.map(l => [l.x, l.y]); let moved = false;
  art.setPointerCapture(e.pointerId);
  art.onpointermove = ev => {
    const p = point(ev);
    const [dx, dy] = snapMove(set, from, p.x - start.x, p.y - start.y, ev.altKey);
    if (!moved) { snapshot(); moved = true; }
    art.querySelector('#handles')?.remove();
    set.forEach((l, i) => {
      l.x = Math.round(from[i][0] + dx); l.y = Math.round(from[i][1] + dy);
      art.querySelector(`[data-id="${l.id}"]`)?.setAttribute('transform', `translate(${l.x} ${l.y})`);
    });
  };
  art.onpointerup = art.onpointercancel = () => { art.onpointermove = null; save(); render(); };
};

function exportSVG() {
  const copy = art.cloneNode(true);
  stillVideos(copy);
  copy.querySelector('#handles')?.remove();
  copy.querySelectorAll('.selected').forEach(n => n.classList.remove('selected', 'editing'));
  copy.querySelectorAll('.fx').forEach(n => { n.style.animationPlayState = 'running'; });
  const [W, H] = dims();
  copy.removeAttribute('style'); copy.setAttribute('width', W); copy.setAttribute('height', H);
  return new XMLSerializer().serializeToString(copy);
}
function toast(msg) { $('toast').textContent = msg; $('toast').classList.add('show'); setTimeout(() => $('toast').classList.remove('show'), 1800); }
$('download').onclick = () => {
  const a = Object.assign(document.createElement('a'), {href:URL.createObjectURL(new Blob([exportSVG()], {type:'image/svg+xml'})), download:'animation.svg'});
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); toast('SVG downloaded');
};
$('copy').onclick = async () => {
  const html = `<!DOCTYPE html>\n<html lang="en"><meta charset="UTF-8"><meta name="viewport" content="width=device-width"><title>Animation</title>\n<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:${doc.bg}">\n${exportSVG().replace(/width="\d+" height="\d+"/, `style="width:100%;max-width:${dims()[0]}px;max-height:100vh"`)}\n</body></html>`;
  try { await navigator.clipboard.writeText(html); toast('HTML copied'); } catch { toast('Copy failed. Use Download SVG instead.'); }
};
async function open(next) { await Promise.all(next.layers.map(loadFont)); doc = next; selected = null; now = 0; setPlaying(true); update(); }
document.querySelectorAll('[data-add]').forEach(b => b.onclick = async () => {
  const light = parseInt(doc.bg.slice(1,3),16)*.3 + parseInt(doc.bg.slice(3,5),16)*.6 + parseInt(doc.bg.slice(5,7),16)*.1 > 140;
  const plain = {text:'New text', font:'Inter', weight:'400', size:20, fill:light ? '#000000' : '#ffffff', strokeWidth:0, anim:'none'};
  const heading = {...plain, text:'Heading', weight:'900', size:64};
  const l = layer('text', {...(b.dataset.add === 'heading' ? heading : plain), ...center()}); await loadFont(l); now = 0;
  change(() => { doc.layers.push(l); selected = l.id; });
});
document.querySelectorAll('[data-preset]').forEach(b => b.onclick = () => { snapshot(); open(PRESETS[b.dataset.preset]()); });
// Moves one step between the undo and redo stacks, keeping the playhead and selection.
async function travel(from, to) {
  const current = JSON.stringify(doc);
  let state;
  do state = from.pop(); while (state === current);
  if (!state) return;
  to.push(current);
  const next = JSON.parse(state);
  await Promise.all(next.layers.map(loadFont));
  doc = next; lastSaved = state; now = Math.min(now, doc.length);
  update();
  $('redo').disabled = !future.length;
}
$('undo').onclick = () => travel(history, future);
$('redo').onclick = () => travel(future, history);
$('bg').onfocus = snapshot;
$('bg').oninput = e => { doc.bg = e.target.value; save(); render(); };
$('play').onclick = () => { if (now >= total) now = 0; setPlaying(!playing); };
$('scrub').oninput = e => { setPlaying(false); now = +e.target.value; seek(); };

