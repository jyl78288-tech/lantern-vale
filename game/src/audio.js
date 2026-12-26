// Synthesized sound: a gentle plucked-string loop and small effects,
// all WebAudio, no audio files. Starts on the first key or click.
let ctx = null, master = null, muted = false, step = 0, nextNote = 0;
const SCALE = [262, 294, 330, 392, 440, 523, 587, 659];
const MELODY = [4, -1, 5, 4, 2, -1, 3, 2, 0, -1, 2, 3, 4, -1, -1, -1,
                5, -1, 4, 5, 7, -1, 5, 4, 3, -1, 2, 1, 2, -1, -1, -1];

export function startAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
    nextNote = ctx.currentTime + 0.1;
  } catch { ctx = null; }
}
function pluck(freq, when, vol, dur = 0.9) {
  const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'triangle'; o.frequency.value = freq;
  o2.type = 'sine'; o2.frequency.value = freq * 2;
  const g2 = ctx.createGain(); g2.gain.value = 0.25;
  g.gain.setValueAtTime(vol, when);
  g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
  o.connect(g); o2.connect(g2); g2.connect(g); g.connect(master);
  o.start(when); o2.start(when); o.stop(when + dur); o2.stop(when + dur);
}
export function updateMusic(night) {
  if (!ctx || muted) return;
  if (nextNote < ctx.currentTime - 0.1) nextNote = ctx.currentTime + 0.05;
  while (nextNote < ctx.currentTime + 0.35) {
    const note = MELODY[step % MELODY.length];
    if (note >= 0) pluck(SCALE[note] * (night ? 0.5 : 1), nextNote, night ? 0.05 : 0.075);
    if (step % 16 === 0) pluck(SCALE[0] / 2, nextNote, 0.06, 2.4);
    if (step % 16 === 8) pluck(SCALE[3] / 2, nextNote, 0.05, 2.4);
    step++; nextNote += 0.34;
  }
}
export function sfx(name) {
  if (!ctx || muted) return;
  const t = ctx.currentTime;
  if (name === 'coin') { pluck(988, t, 0.12, 0.25); pluck(1319, t + 0.07, 0.12, 0.4); }
  else if (name === 'shard') { [659, 880, 1319].forEach((f, i) => pluck(f, t + i * 0.08, 0.11, 0.7)); }
  else if (name === 'lantern') { pluck(523, t, 0.13, 1.1); pluck(784, t + 0.1, 0.11, 1.2); }
  else if (name === 'quest') { [392, 523, 659, 784].forEach((f, i) => pluck(f, t + i * 0.13, 0.13, 1.3)); }
  else if (name === 'swing') {
    const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(900, t); o.frequency.exponentialRampToValueAtTime(220, t + 0.16);
    f.type = 'bandpass'; f.frequency.value = 1400;
    g.gain.setValueAtTime(0.05, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.connect(f); f.connect(g); g.connect(master); o.start(t); o.stop(t + 0.2);
  } else if (name === 'hit') { pluck(196, t, 0.16, 0.35); pluck(147, t + 0.05, 0.14, 0.4); }
  else if (name === 'hurt') { pluck(233, t, 0.15, 0.4); }
  else if (name === 'bell') { pluck(1047, t, 0.14, 2.2); pluck(1568, t, 0.05, 1.6); }
  else if (name === 'pop') { pluck(587, t, 0.09, 0.2); }
}
export function toggleMute() { muted = !muted; return muted; }
export function isMuted() { return muted; }
