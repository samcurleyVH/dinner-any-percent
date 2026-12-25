export const RATE = 44_100;

export interface Cue { t: number; good: boolean }

/** An original chiptune loop, crushed, with a noise for every split. */
export function makeSound(total: number, start: number, finish: number, cues: Cue[], roll: boolean): Float32Array<ArrayBuffer> {
  const out = new Float32Array(Math.round(total * RATE));
  const add = (t0: number, d: number, at: (t: number) => number) => {
    const from = Math.floor(t0 * RATE), to = Math.min(out.length, Math.floor((t0 + d) * RATE));
    for (let i = from; i < to; i++) out[i]! += at((i - from) / RATE);
  };
  const beep = (t0: number, d: number, f: number | ((t: number) => number), v: number) =>
    add(t0, d, (t) => Math.sign(Math.sin(2 * Math.PI * (typeof f === 'number' ? f : f(t)) * t)) * v * Math.min(1, (d - t) * 12));
  const hiss = (t0: number, d: number, v: number) => add(t0, d, (t) => (Math.random() * 2 - 1) * v * (1 - t / d));
  const hz = (note: number) => 440 * 2 ** ((note - 69) / 12);

  if (roll) for (let t = 0; t < 1.9; t += 1 / 14) beep(t, 0.03, 700 + (Math.round(t * 14) % 5) * 90, 0.12);
  beep(roll ? 1.9 : 0.4, 0.7, (t) => [523, 659, 784, 1047][Math.min(3, Math.floor(t * 9))]!, 0.16);

  const bass = [45, 45, 41, 43], shift = [0, 0, -4, -2];
  const lead = [69, 72, 76, 72, 79, 76, 72, 64, 69, 74, 77, 74, 81, 77, 74, 69];
  // Speeds up for the last stretch, like every good boss fight.
  for (let t = start, n = 0; t < finish - 0.1; n++) {
    const beat = t < start + (finish - start) * 0.75 ? 0.14 : 0.108, bar = Math.floor(n / 16) % 4;
    if (n % 2 === 0) beep(t, beat * 1.6, hz(bass[bar]! - (n % 4 ? 0 : 12)), 0.1);
    beep(t, beat * 0.9, hz(lead[(n + bar * 3) % 16]! + shift[bar]!), 0.06);
    if (n % 4 === 2) hiss(t, 0.05, 0.13);
    t += beat;
  }
  for (const { t, good } of cues) {
    if (good) [784, 988, 1319].forEach((f, k) => beep(t + k * 0.07, 0.12, f, 0.2));
    else { beep(t, 0.6, (x) => 150 - x * 60, 0.26); hiss(t, 0.3, 0.18); }
  }
  [523, 523, 523, 698, 880].forEach((f, k) => beep(finish + k * 0.16, k === 4 ? 1.3 : 0.14, f, 0.2));

  let held = 0;
  for (let i = 0; i < out.length; i++) {
    if (i % 4 === 0) held = Math.round(Math.max(-1, Math.min(1, out[i]! * 1.5)) * 24) / 24;
    out[i] = held * 0.79;
  }
  return out;
}
