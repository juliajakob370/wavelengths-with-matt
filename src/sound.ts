let ctx: AudioContext | null = null;

function note(freq: number, start: number, dur: number, gain = 0.15): void {
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.value = freq;
  g.gain.setValueAtTime(0, ctx.currentTime + start);
  g.gain.linearRampToValueAtTime(gain, ctx.currentTime + start + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + dur);
  osc.connect(g).connect(ctx.destination);
  osc.start(ctx.currentTime + start);
  osc.stop(ctx.currentTime + start + dur + 0.05);
}

function play(notes: [number, number, number][], muted: boolean): void {
  if (muted) return;
  try {
    ctx ??= new AudioContext();
    void ctx.resume();
    for (const [f, s, d] of notes) note(f, s, d);
  } catch {
    // Audio is a nicety; never break the game over it.
  }
}

/** "Eyes open" chime, played when the Psychic hides the target. */
export const chime = (muted: boolean) => play([[660, 0, 0.5], [880, 0.18, 0.7]], muted);
/** Reveal sting. */
export const reveal = (muted: boolean) => play([[392, 0, 0.3], [523, 0.15, 0.3], [659, 0.3, 0.3], [784, 0.45, 0.6]], muted);

let lastClick = 0;
/** Short plastic detent click for each notch the needle moves, like turning the real dial. */
export function click(muted: boolean): void {
  if (muted) return;
  try {
    ctx ??= new AudioContext();
    void ctx.resume();
    const now = ctx.currentTime;
    if (now - lastClick < 0.03) return; // a fast drag is a ratchet, not a buzz
    lastClick = now;
    const len = Math.floor(ctx.sampleRate * 0.025);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.exp((-i / len) * 9);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1800 + Math.random() * 600;
    filter.Q.value = 1.2;
    const g = ctx.createGain();
    g.gain.value = 0.9;
    src.connect(filter).connect(g).connect(ctx.destination);
    src.start(now);
  } catch {
    // Audio is a nicety; never break the game over it.
  }
}
