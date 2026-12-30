// Video files live in IndexedDB, since they are too big for localStorage.
const mediaURLs = new Map(), players = new Map(), wired = new WeakSet();
const db = new Promise((ok, fail) => { const r = indexedDB.open('svg-motion-editor', 1); r.onupgradeneeded = () => r.result.createObjectStore('media'); r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error); });
const store = async (mode, run) => { const base = await db; return new Promise((ok, fail) => { const r = run(base.transaction('media', mode).objectStore('media')); r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error); }); };
async function loadMedia(l) {
  if (mediaURLs.has(l.media)) return;
  try { const blob = await store('readonly', s => s.get(l.media)); if (blob) mediaURLs.set(l.media, URL.createObjectURL(blob)); } catch {}
}
function player(l) {
  let v = players.get(l.id);
  if (!v) {
    v = document.createElement('video'); v.src = mediaURLs.get(l.media) || ''; v.playsInline = true; v.preload = 'auto';
    v.style.cssText = 'width:100%;height:100%;display:block;pointer-events:none';
    players.set(l.id, v);
  }
  return v;
}
function syncVideos(t, run) {
  const layers = doc.layers.filter(l => l.type === 'video');
  for (const [id, v] of players) if (!layers.some(l => l.id === id)) v.pause();
  for (const l of layers) {
    const v = player(l), on = !l.hidden && t >= l.delay && t < l.delay + l.length;
    const at = l.offset + Math.min(Math.max(t - l.delay, 0), l.length);
    v.muted = Boolean(l.muted);
    if (Math.abs(v.currentTime - at) > (on && run ? .25 : .001) && !v.seeking) v.currentTime = at;
    if (on && run) { if (v.paused) v.play().catch(() => { v.muted = true; v.play().catch(() => {}); }); }
    else v.pause();
  }
}
// SVG files and exported frames cannot play video, so swap in the current picture.
function stillVideos(svg) {
  svg.querySelectorAll('[data-video]').forEach(node => {
    const v = players.get(node.dataset.video), image = el('image', {preserveAspectRatio:'none'});
    for (const k of ['x', 'y', 'width', 'height']) image.setAttribute(k, node.getAttribute(k));
    if (v?.videoWidth) {
      const scale = Math.min(1, 1280 / v.videoWidth), c = Object.assign(document.createElement('canvas'), {width:v.videoWidth * scale, height:v.videoHeight * scale});
      c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
      image.setAttribute('href', c.toDataURL('image/jpeg', .85));
    }
    node.replaceWith(image);
  });
}
async function mixAudio(stream) {
  const videos = doc.layers.filter(l => l.type === 'video' && !l.muted && !l.hidden).map(player);
  const sources = audio.src ? [audio, ...videos] : videos;
  if (!sources.length) return;
  audioCtx ??= new AudioContext(); audioOut ??= audioCtx.createMediaStreamDestination();
  for (const element of sources) if (!wired.has(element)) {
    const node = audioCtx.createMediaElementSource(element);
    node.connect(audioOut); node.connect(audioCtx.destination); wired.add(element);
  }
  await audioCtx.resume();
  stream.addTrack(audioOut.stream.getAudioTracks()[0].clone());
}
$('clip').onchange = async e => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  const url = URL.createObjectURL(file), probe = document.createElement('video');
  probe.preload = 'metadata'; probe.src = url;
  try {
    await new Promise((ok, fail) => { probe.onloadedmetadata = ok; probe.onerror = fail; });
    if (probe.duration === Infinity) await new Promise(ok => { probe.ondurationchange = () => probe.duration !== Infinity && ok(); probe.currentTime = 1e7; });
    if (!probe.videoWidth) throw new Error('No picture');
  } catch { return toast('Could not read that video. Try MP4 or WebM.'); }
  const media = layer('video').id, ratio = probe.videoHeight / probe.videoWidth, [W, H] = dims(), seconds = Math.floor(probe.duration * 1000) / 1000;
  mediaURLs.set(media, url);
  try { await store('readwrite', s => s.put(file, media)); } catch { toast('Video added, but it will not survive a reload'); }
  const l = layer('video', {...center(), name:file.name, media, ratio, size:Math.round(Math.min(W, H / ratio)), anim:'none', offset:0, source:seconds, length:seconds, muted:false});
  change(() => { doc.length = Math.max(doc.length, seconds); doc.layers.push(l); picked = new Set([l.id]); selected = l.id; });
};

const zoom = () => 2 ** +$('zoom').value;
function setZoom(value) {
  $('zoom').max = Math.max(1, Math.log2(doc.length * 1000 / $('timeline').clientWidth));
  $('zoom').value = value;
  renderTimeline();
  $('timeline').scrollLeft = now / doc.length * $('inner').clientWidth - $('timeline').clientWidth / 2;
}
$('zoom').oninput = e => setZoom(e.target.value);
$('fit').onclick = () => setZoom(0);
$('timeline').addEventListener('wheel', e => { if (e.ctrlKey) { e.preventDefault(); setZoom(+$('zoom').value - Math.sign(e.deltaY) * .4); } }, {passive:false});
