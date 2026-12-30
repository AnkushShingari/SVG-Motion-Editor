// Volume runs from -100 (mute) through 0 (normal) to +100 (double).
const gainOf = l => l.muted ? 0 : 1 + clamp(+l.volume || 0, -100, 100) / 100;
const gains = new WeakMap(), peaks = new Map(), decoding = new Set();

// Browsers only start audio after the person has clicked or pressed a key.
const wakeAudio = () => { audioCtx ??= new AudioContext(); if (audioCtx.state === 'suspended') audioCtx.resume(); };
addEventListener('pointerdown', wakeAudio, true);
addEventListener('keydown', wakeAudio, true);

// A media element alone cannot go above 100%, so louder sound goes through a gain node.
function route(element) {
  let node = gains.get(element);
  if (!node) {
    node = audioCtx.createGain();
    audioCtx.createMediaElementSource(element).connect(node).connect(audioCtx.destination);
    gains.set(element, node); element.volume = 1;
  }
  return node;
}
function setGain(element, value) {
  if (audioCtx?.state === 'running') route(element).gain.value = value;
  else element.volume = Math.min(1, value);
}

// 100 loudness samples per second of sound.
function makePeaks(buffer) {
  const channels = Array.from({length:buffer.numberOfChannels}, (_, i) => buffer.getChannelData(i));
  const step = buffer.sampleRate / 100, out = new Float32Array(Math.ceil(buffer.length / step));
  channels.forEach(data => { for (let i = 0; i < data.length; i++) { const p = i / step | 0, v = Math.abs(data[i]); if (v > out[p]) out[p] = v; } });
  return out;
}
const decode = async blob => { audioCtx ??= new AudioContext(); return audioCtx.decodeAudioData(await blob.arrayBuffer()); };
async function needPeaks(media) {
  if (peaks.has(media) || decoding.has(media) || !mediaURLs.has(media)) return;
  decoding.add(media);
  try { peaks.set(media, makePeaks(await decode(await (await fetch(mediaURLs.get(media))).blob()))); drawWaves(); }
  catch { peaks.set(media, new Float32Array()); }
}
function drawWave(canvas) {
  const l = canvas.layer, data = peaks.get(l.media);
  const width = Math.max(1, Math.round(l.length / doc.length * $('inner').clientWidth)), height = 42;
  const w = Math.min(width, 4000);
  if (canvas.width !== w) canvas.width = w;
  canvas.height = height;
  if (!data) return needPeaks(l.media);
  const ctx = canvas.getContext('2d'), gain = gainOf(l), head = (now - l.delay) / l.length * w;
  const color = getComputedStyle(canvas.parentElement).color;
  for (let x = 0; x < w; x += 3) {
    const from = Math.floor((l.offset + x / w * l.length) * 100), to = Math.max(from + 1, Math.floor((l.offset + (x + 3) / w * l.length) * 100));
    let peak = 0;
    for (let i = from; i < to && i < data.length; i++) peak = Math.max(peak, data[i]);
    // Bars beside the playhead bounce while the clip is sounding.
    const near = playing && gain ? Math.max(0, 1 - Math.abs(x - head) / 24) : 0;
    const h = clamp(peak * gain * height / 2 * (1 + near * .6), 1, height);
    ctx.fillStyle = near ? '#ff5c8a' : color;
    ctx.globalAlpha = near || x <= head ? 1 : .45;
    ctx.fillRect(x, (height - h) / 2, 2, h);
  }
}
const drawWaves = () => document.querySelectorAll('.clip canvas').forEach(drawWave);

$('music').onchange = async e => {
  const files = [...e.target.files]; e.target.value = '';
  // Starts at the playhead when paused, otherwise at the beginning.
  const at = !playing && now < doc.length - .1 ? round(now) : 0;
  const added = [];
  for (const file of files) {
    let buffer;
    try { buffer = await decode(file); } catch { toast(`Could not read ${file.name}. Try MP3 or WAV.`); continue; }
    const l = layer('audio', {name:file.name, anim:'none', delay:at, offset:0, volume:0, muted:false});
    l.media = l.id; l.source = l.length = Math.floor(buffer.duration * 1000) / 1000;
    mediaURLs.set(l.media, URL.createObjectURL(file)); peaks.set(l.media, makePeaks(buffer));
    try { await store('readwrite', s => s.put(file, l.media)); } catch { toast('Audio added, but it will not survive a reload'); }
    added.push(l);
  }
  if (!added.length) return;
  change(() => {
    doc.length = Math.max(doc.length, ...added.map(l => l.delay + l.length));
    doc.layers.push(...added); selected = added.at(-1).id; picked = new Set([selected]);
  });
};
