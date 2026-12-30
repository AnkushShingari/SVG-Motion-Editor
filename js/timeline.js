let audioCtx, audioOut;
const round = v => Math.round(v * 1000) / 1000;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function normalize(d) {
  const base = +d.length || 10;
  for (const l of d.layers) {
    l.delay = Math.max(0, +l.delay || 0);
    l.length = clamp(+l.length || base, .01, l.source ? l.source - l.offset : Infinity);
    l.exit ??= 'none';
    l.track ??= l.id;
  }
  d.length = base;
  fitLength(d);
}
// The video ends where its last item ends.
function fitLength(d) {
  if (d.layers.length) d.length = Math.max(1, round(Math.max(...d.layers.map(l => l.delay + l.length))));
}
function renderTimeline() {
  $('length').value = doc.length;
  const ruler = document.createElement('div'); ruler.id = 'ruler';
  $('inner').style.width = zoom() * 100 + '%';
  $('inner').style.minWidth = '';
  const perSecond = $('timeline').clientWidth * zoom() / doc.length;
  const gap = [.01,.02,.05,.1,.2,.5,1,2,5,10,30,60,120,300,600].find(g => g * perSecond >= 55) || 1800;
  const marks = () => {
    ruler.replaceChildren();
    for (let t = 0; t < doc.length; t += gap) {
      const mark = document.createElement('span'); mark.textContent = +t.toFixed(2) + 's'; mark.style.left = t / doc.length * 100 + '%'; ruler.append(mark);
    }
  };
  marks();
  ruler.onpointerdown = e => {
    const go = ev => { const r = ruler.getBoundingClientRect(); setPlaying(false); now = round(clamp((ev.clientX - r.left) / r.width, 0, 1) * doc.length); seek(); moveHead(); };
    ruler.setPointerCapture(e.pointerId); go(e);
    ruler.onpointermove = go;
    ruler.onpointerup = ruler.onpointercancel = () => ruler.onpointermove = null;
  };
  const clips = new Map();
  const place = l => { const c = clips.get(l.id); c.style.left = l.delay / doc.length * 100 + '%'; c.style.width = l.length / doc.length * 100 + '%'; const wave = c.querySelector('canvas'); if (wave) drawWave(wave); };
  const isAudio = id => doc.layers.some(l => l.track === id && l.type === 'audio');
  // Audio tracks sit at the bottom.
  const tracks = [...new Set([...doc.layers].reverse().map(l => l.track))].sort((a, b) => isAudio(a) - isAudio(b));
  const rows = tracks.map(id => {
    const track = document.createElement('div'); track.className = isAudio(id) ? 'track audio' : 'track'; track.dataset.track = id;
    for (const l of doc.layers.filter(m => m.track === id)) {
      const clip = document.createElement('div'), left = document.createElement('i'), right = document.createElement('i');
      const on = chosen().includes(l);
      clip.className = 'clip' + (on ? ' on' : '') + (l.id === selected ? ' editing' : '');
      const name = document.createElement('span'); name.textContent = label(l);
      clip.append(left, name, right);
      if (l.type === 'audio') { const wave = document.createElement('canvas'); wave.layer = l; clip.append(wave); }
      if (l.group) clip.style.boxShadow = `inset 0 -5px 0 ${groupInfo(l.group).color}`;
      if (on) clip.append(statusIcons([l]));
      clips.set(l.id, clip); place(l); track.append(clip);
      clip.onpointerdown = e => {
        pick(l.id, {shiftKey:e.shiftKey, altKey:e.altKey || (!e.shiftKey && isDouble(l.id))});
        const set = movable(), x = e.clientX, y = e.clientY, start = l.delay, len = l.length, width = track.clientWidth;
        const full = doc.length, scrolled = $('timeline').scrollLeft;
        const offset = l.offset, from = set.map(m => m.delay), others = doc.layers.filter(m => m !== l && m.track === l.track);
        const floor = Math.max(l.source ? start - l.offset : 0, ...others.map(m => m.delay + m.length).filter(v => v <= start + .01));
        const ceil = Math.min(l.source ? start + l.source - l.offset : Infinity, ...others.map(m => m.delay).filter(v => v >= start + len - .01));
        const min = -Math.min(...from), max = Infinity;
        const trimming = e.target === left || e.target === right;
        let moved = false, over = null;
        const unmark = () => over?.classList.remove('drop');
        clip.setPointerCapture(e.pointerId);
        clip.onpointermove = ev => {
          if (l.locked || (!moved && Math.hypot(ev.clientX - x, ev.clientY - y) < 4)) return;
          // Scroll along when the pointer passes either side, keeping seconds per pixel fixed.
          const view = $('timeline').getBoundingClientRect();
          if (moved) $('timeline').scrollLeft += ev.clientX > view.right - 30 ? 20 : ev.clientX < view.left + 30 ? -20 : 0;
          const d = (ev.clientX - x + $('timeline').scrollLeft - scrolled) / width * full;
          if (!moved) { snapshot(); moved = true; if (!trimming) $('newtrack').hidden = false; }
          if (e.target === left) { l.delay = round(clamp(start + d, floor, start + len - .01)); l.length = round(start + len - l.delay); if (l.source) l.offset = round(offset + l.delay - start); place(l); }
          else if (e.target === right) { l.length = round(clamp(len + d, .01, ceil - start)); place(l); }
          else {
            set.forEach((m, i) => { m.delay = round(from[i] + clamp(d, min, max)); place(m); });
            unmark(); over = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.track, #newtrack'); if (over?.classList.contains('track') && over.classList.contains('audio') !== (l.type === 'audio')) over = null;
            over?.classList.add('drop');
          }
          fitLength(doc);
          $('inner').style.minWidth = '0';
          $('inner').style.width = zoom() * 100 * doc.length / full + '%';
          doc.layers.forEach(place); marks(); $('length').value = doc.length; moveHead();
          if (trimming) showDelta(l.length, l.length - len, ev);
        };
        clip.onpointerup = () => {
          clip.onpointermove = null; unmark(); $('newtrack').hidden = true; $('delta').hidden = true;
          if (moved && !trimming) {
            if (over) l.track = over.id === 'newtrack' ? uid() : over.dataset.track;
            set.forEach(m => fit(m));
          }
          update();
        };
        clip.onpointercancel = () => { $('newtrack').hidden = true; $('delta').hidden = true; update(); };
      };
    }
    return track;
  });
  const extra = document.createElement('div'); extra.id = 'newtrack'; extra.hidden = true; extra.textContent = 'Drop here for a new track';
  $('tracks').replaceChildren(ruler, ...rows, extra);
  placeBars();
  drawWaves();
  $('delete').hidden = !chosen().length;
  $('delete').disabled = !movable().length;
  moveHead();
}
// Length of the clip being trimmed, and how much it has grown or shrunk.
function showDelta(length, change, e) {
  const tip = $('delta'), v = round(change);
  tip.textContent = `${length.toFixed(3)}s (${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(3)}s)`;
  tip.hidden = false;
  tip.style.left = clamp(e.clientX, 85, innerWidth - 85) + 'px';
  tip.style.top = Math.max(4, e.clientY - 44) + 'px';
}
// Keeps clips on one track from overlapping: use the nearest free slot, or a new track.
function fit(l) {
  const others = doc.layers.filter(m => m !== l && m.track === l.track);
  const free = t => t >= -.001 && others.every(m => t + l.length <= m.delay + .001 || t >= m.delay + m.length - .001);
  const slots = [l.delay, 0, ...others.flatMap(m => [m.delay + m.length, m.delay - l.length])].filter(free);
  if (!slots.length) l.track = uid();
  else l.delay = round(slots.sort((a, b) => Math.abs(a - l.delay) - Math.abs(b - l.delay))[0]);
}
// Keeps each clip's icons in view when the clip runs past the edge of the timeline.
function placeBars() {
  const edge = $('timeline').getBoundingClientRect().left + $('timeline').clientWidth;
  for (const bar of $('timeline').querySelectorAll('.clip .status'))
    bar.style.right = Math.max(12, bar.parentElement.getBoundingClientRect().right - edge + 12) + 'px';
}
$('timeline').addEventListener('scroll', placeBars);
window.addEventListener('resize', placeBars);
$('delete').onclick = () => remove();
function trashButton(set) {
  const b = document.createElement('button');
  b.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">${ICONS.trash}</svg>`;
  b.title = set.length > 1 ? 'Delete these layers' : 'Delete'; b.setAttribute('aria-label', b.title);
  b.disabled = set.some(l => l.locked);
  b.onpointerdown = e => e.stopPropagation();
  b.onclick = () => change(() => { doc.layers = doc.layers.filter(l => !set.includes(l)); selected = null; });
  return b;
}
const ICONS = {
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  visible: '<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  hidden: '<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12zM4 20L20 4"/>',
  locked: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  unlocked: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.5-2"/>',
  grouped: '<rect x="3" y="3" width="12" height="12" rx="2"/><rect x="9" y="9" width="12" height="12" rx="2"/>',
  single: '<rect x="5" y="5" width="14" height="14" rx="2" stroke-dasharray="3 3"/>'
};
function statusIcons(set) {
  const bar = document.createElement('span'); bar.className = 'status';
  const add = (icon, text, key, on) => {
    const node = document.createElement(key ? 'button' : 'span');
    node.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">${ICONS[icon]}</svg>`;
    node.title = text; node.setAttribute('aria-label', text);
    if (!key) node.setAttribute('role', 'img');
    node.onpointerdown = e => e.stopPropagation();
    if (key) node.onclick = () => change(() => set.forEach(l => l[key] = !on));
    bar.append(node); return node;
  };
  const hidden = set.every(l => l.hidden), locked = set.every(l => l.locked), l = set[0];
  add(hidden ? 'hidden' : 'visible', hidden ? 'Hidden. Click to show' : 'Visible. Click to hide', 'hidden', hidden);
  add(locked ? 'locked' : 'unlocked', locked ? 'Locked. Click to unlock' : 'Unlocked. Click to lock', 'locked', locked);
  const g = l.group && groupInfo(l.group);
  const mark = add(g ? 'grouped' : 'single', g ? `In ${g.name}` : 'Not grouped');
  if (g) mark.style.background = g.color;
  bar.append(trashButton(set));
  return bar;
}
let waveState = '';
function moveHead() {
  $('head').style.left = now / doc.length * 100 + '%';
  if (waveState !== (waveState = `${now} ${playing}`)) drawWaves();
}
$('scrub').addEventListener('input', moveHead);
function syncAudio() {
  moveHead();
  if (!exporting) syncVideos(now, playing);
}
$('split').onclick = () => {
  const l = current();
  if (!l || now <= l.delay + .01 || now >= l.delay + l.length - .01) return toast('Select a clip and put the playhead inside it');
  change(() => {
    const at = round(now), b = {...l, id:layer('text').id, delay:at, length:round(l.delay + l.length - at), anim:'none'};
    if (l.source) b.offset = round(l.offset + at - l.delay);
    l.length = round(at - l.delay); l.exit = 'none';
    doc.layers.splice(doc.layers.indexOf(l) + 1, 0, b); selected = b.id; picked = new Set([b.id]);
  });
};

const dataURL = blob => new Promise(done => { const r = new FileReader(); r.onload = () => done(r.result); r.readAsDataURL(blob); });
async function embeddedFonts() {
  const names = [...new Set(doc.layers.filter(l => l.type === 'text').map(l => l.font))];
  const sheets = await Promise.all(names.map(async name => {
    const all = await (await fetch(fontURL(name))).text();
    let css = (all.match(/\/\* latin(-ext)? \*\/\s*@font-face\s*{[^}]*}/g) || [all]).join('\n');
    for (const [match, url] of [...css.matchAll(/url\((https:[^)]+)\)/g)])
      css = css.replace(match, `url(${await dataURL(await (await fetch(url)).blob())})`);
    return css;
  }));
  return sheets.join('\n');
}
async function frame(base, t, ctx) {
  const svg = base.cloneNode(true);
  stillVideos(svg);
  svg.querySelectorAll('[data-d]').forEach(n => { n.style.animationDelay = `${n.dataset.d - t}s`; n.style.animationPlayState = 'paused'; });
  svg.querySelectorAll('linearGradient').forEach(g => { g.querySelector('animateTransform')?.remove(); g.setAttribute('gradientTransform', `translate(${t % 4 * 200} 0)`); });
  const img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg));
  await img.decode();
  ctx.drawImage(img, 0, 0, ctx.canvas.width, ctx.canvas.height);
}
$('video').onclick = async () => {
  if (exporting) return;
  if (!window.MediaRecorder) return toast('This browser cannot record video');
  exporting = true; setPlaying(false);
  const button = $('video');
  try {
    button.textContent = 'Preparing…';
    const base = art.cloneNode(true);
    const [W, H] = dims(), k = 1280 / Math.max(W, H), width = Math.round(W * k / 2) * 2, height = Math.round(H * k / 2) * 2;
    base.removeAttribute('style'); base.setAttribute('width', width); base.setAttribute('height', height);
    base.querySelectorAll('[data-video]').forEach(n => n.replaceChildren());
    base.querySelector('#handles')?.remove();
    base.querySelectorAll('.selected').forEach(n => n.classList.remove('selected'));
    base.querySelector('style').textContent = await embeddedFonts() + KEYFRAMES;
    const canvas = Object.assign(document.createElement('canvas'), {width, height}), ctx = canvas.getContext('2d');
    await frame(base, 0, ctx);
    const stream = canvas.captureStream(30);
    syncVideos(0, false);
    await new Promise(done => setTimeout(done, 300));
    await mixAudio(stream);
    const type = ['video/mp4', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t));
    const rec = new MediaRecorder(stream, {mimeType:type, videoBitsPerSecond:8e6}), parts = [];
    rec.ondataavailable = e => parts.push(e.data);
    const stopped = new Promise(done => rec.onstop = done);
    rec.start();
    const began = performance.now();
    for (let t = 0; t < doc.length; t = (performance.now() - began) / 1000) {
      button.textContent = `Recording ${Math.floor(t / doc.length * 100)}%`;
      syncVideos(t, true);
      await frame(base, t, ctx);
      await new Promise(requestAnimationFrame);
    }
    rec.stop(); await stopped;
    const a = Object.assign(document.createElement('a'), {href:URL.createObjectURL(new Blob(parts, {type})), download:'video.' + type.split('/')[1]});
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    stream.getTracks().forEach(t => t.stop()); toast('Video downloaded');
  } catch (err) { console.error(err); toast('Export failed. Check your connection and try again.'); }
  syncVideos(now, false); exporting = false; button.textContent = 'Export video';
};

open(doc).then(() => requestAnimationFrame(tick));
// Positions and sizes follow the new width, so switching back restores the layout.
$('ratio').onchange = e => change(() => {
  const [w, h] = dims(); doc.ratio = e.target.value;
  const [W, H] = dims();
  doc.layers.forEach(l => { l.x = Math.round(l.x * W / w); l.y = Math.round(l.y * H / h); l.size = Math.max(8, Math.round(l.size * W / w)); });
});
