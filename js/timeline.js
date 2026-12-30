const audio = new Audio();
let audioCtx, audioOut;
const round = v => Math.round(v * 10) / 10;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function normalize(d) {
  d.length = clamp(+d.length || 10, 1, 60);
  for (const l of d.layers) {
    l.delay = clamp(+l.delay || 0, 0, d.length - .1);
    l.length = clamp(+l.length || d.length, .1, d.length - l.delay);
    l.exit ??= 'none';
  }
}
function renderTimeline() {
  $('length').value = doc.length;
  const ruler = document.createElement('div'); ruler.id = 'ruler';
  const gap = doc.length > 30 ? 10 : doc.length > 12 ? 5 : 1;
  for (let t = 0; t < doc.length; t += gap) {
    const mark = document.createElement('span'); mark.textContent = t + 's'; mark.style.left = t / doc.length * 100 + '%'; ruler.append(mark);
  }
  ruler.onpointerdown = e => {
    const go = ev => { const r = ruler.getBoundingClientRect(); setPlaying(false); now = round(clamp((ev.clientX - r.left) / r.width, 0, 1) * doc.length); seek(); moveHead(); };
    ruler.setPointerCapture(e.pointerId); go(e);
    ruler.onpointermove = go;
    ruler.onpointerup = ruler.onpointercancel = () => ruler.onpointermove = null;
  };
  const clips = new Map();
  const place = l => { const c = clips.get(l.id); c.style.left = l.delay / doc.length * 100 + '%'; c.style.width = l.length / doc.length * 100 + '%'; };
  $('tracks').replaceChildren(ruler, ...[...doc.layers].reverse().map(l => {
    const track = document.createElement('div'), clip = document.createElement('div');
    const left = document.createElement('i'), right = document.createElement('i');
    track.className = 'track';
    clip.className = 'clip' + (chosen().includes(l) ? ' on' : '') + (l.id === selected ? ' editing' : '');
    clip.append(left, label(l), right);
    if (l.group) clip.style.boxShadow = `inset 0 -5px 0 ${groupInfo(l.group).color}`;
    if (chosen().includes(l)) clip.append(statusIcons([l]));
    clips.set(l.id, clip); place(l); track.append(clip);
    clip.onpointerdown = e => {
      pick(l.id, {shiftKey:e.shiftKey, altKey:e.altKey || (!e.shiftKey && isDouble(l.id))});
      const set = movable(), x = e.clientX, start = l.delay, len = l.length, width = track.clientWidth;
      const from = set.map(m => m.delay);
      const min = -Math.min(...from), max = Math.min(...set.map(m => doc.length - m.delay - m.length));
      let moved = false;
      clip.setPointerCapture(e.pointerId);
      clip.onpointermove = ev => {
        if (l.locked || (!moved && Math.abs(ev.clientX - x) < 3)) return;
        const d = (ev.clientX - x) / width * doc.length;
        if (!moved) { snapshot(); moved = true; }
        if (e.target === left) { l.delay = round(clamp(start + d, 0, start + len - .2)); l.length = round(start + len - l.delay); place(l); }
        else if (e.target === right) { l.length = round(clamp(len + d, .2, doc.length - start)); place(l); }
        else set.forEach((m, i) => { m.delay = round(from[i] + clamp(d, min, max)); place(m); });
      };
      clip.onpointerup = clip.onpointercancel = () => { clip.onpointermove = null; update(); };
    };
    return track;
  }));
  moveHead();
}
const ICONS = {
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
  return bar;
}
function moveHead() { $('head').style.left = now / doc.length * 100 + '%'; }
$('scrub').addEventListener('input', moveHead);
function syncAudio() {
  moveHead();
  if (!audio.src || exporting) return;
  if (playing && now < audio.duration) {
    if (Math.abs(audio.currentTime - now) > .3) audio.currentTime = now;
    if (audio.paused) audio.play().catch(() => {});
  } else audio.pause();
}
$('music').onchange = e => { const f = e.target.files[0]; if (f) { audio.src = URL.createObjectURL(f); now = 0; toast('Music added'); } };
$('length').onchange = e => { snapshot(); const full = doc.layers.filter(l => l.delay + l.length >= doc.length - .05); doc.length = clamp(+e.target.value || 10, 1, 60); full.forEach(l => l.length = doc.length); now = Math.min(now, doc.length); update(); };
$('split').onclick = () => {
  const l = current();
  if (!l || now <= l.delay + .1 || now >= l.delay + l.length - .1) return toast('Select a clip and put the playhead inside it');
  change(() => {
    const at = round(now), b = {...l, id:layer('text').id, delay:at, length:round(l.delay + l.length - at), anim:'none'};
    l.length = round(at - l.delay); l.exit = 'none';
    doc.layers.splice(doc.layers.indexOf(l) + 1, 0, b); selected = b.id;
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
  svg.querySelectorAll('[data-d]').forEach(n => { n.style.animationDelay = `${n.dataset.d - t}s`; n.style.animationPlayState = 'paused'; });
  svg.querySelectorAll('linearGradient').forEach(g => { g.querySelector('animateTransform')?.remove(); g.setAttribute('gradientTransform', `translate(${t % 4 * 200} 0)`); });
  const img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg));
  await img.decode();
  ctx.drawImage(img, 0, 0, 1280, 720);
}
$('video').onclick = async () => {
  if (exporting) return;
  if (!window.MediaRecorder) return toast('This browser cannot record video');
  exporting = true; setPlaying(false); audio.pause();
  const button = $('video');
  try {
    button.textContent = 'Preparing…';
    const base = art.cloneNode(true);
    base.setAttribute('width', 1280); base.setAttribute('height', 720);
    base.querySelector('#handles')?.remove();
    base.querySelectorAll('.selected').forEach(n => n.classList.remove('selected'));
    base.querySelector('style').textContent = await embeddedFonts() + KEYFRAMES;
    const canvas = Object.assign(document.createElement('canvas'), {width:1280, height:720}), ctx = canvas.getContext('2d');
    await frame(base, 0, ctx);
    const stream = canvas.captureStream(30);
    if (audio.src) {
      if (!audioCtx) {
        audioCtx = new AudioContext(); audioOut = audioCtx.createMediaStreamDestination();
        const source = audioCtx.createMediaElementSource(audio);
        source.connect(audioOut); source.connect(audioCtx.destination);
      }
      await audioCtx.resume();
      stream.addTrack(audioOut.stream.getAudioTracks()[0].clone());
      audio.currentTime = 0;
    }
    const type = ['video/mp4', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t));
    const rec = new MediaRecorder(stream, {mimeType:type, videoBitsPerSecond:8e6}), parts = [];
    rec.ondataavailable = e => parts.push(e.data);
    const stopped = new Promise(done => rec.onstop = done);
    rec.start();
    if (audio.src) await audio.play();
    const began = performance.now();
    for (let t = 0; t < doc.length; t = (performance.now() - began) / 1000) {
      button.textContent = `Recording ${Math.floor(t / doc.length * 100)}%`;
      await frame(base, t, ctx);
      await new Promise(requestAnimationFrame);
    }
    rec.stop(); await stopped;
    const a = Object.assign(document.createElement('a'), {href:URL.createObjectURL(new Blob(parts, {type})), download:'video.' + type.split('/')[1]});
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    stream.getTracks().forEach(t => t.stop()); toast('Video downloaded');
  } catch (err) { console.error(err); toast('Export failed. Check your connection and try again.'); }
  audio.pause(); exporting = false; button.textContent = 'Export video';
};

open(doc).then(() => requestAnimationFrame(tick));
