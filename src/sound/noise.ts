/** Noise that repeats without a seam. Engines, tyres and wind are all made from it, so it is worked out only once. */
export interface Noises { white: AudioBuffer; pink: AudioBuffer; /** Deep and uneven, like the exhaust of a jet. */ roar: AudioBuffer; /** How an open field answers: a long, soft echo. */ field: AudioBuffer }

export function makeNoises(ctx: BaseAudioContext): Noises {
  const rate = ctx.sampleRate; let seed = 20261225;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2147483648 - 1; };
  /** Makes a loop: the end is blended into the beginning. */
  const loop = (seconds: number, fill: (d: Float32Array) => void) => {
    const n = Math.round(rate * seconds), over = Math.round(rate * 0.25), raw = new Float32Array(n + over); fill(raw);
    const b = ctx.createBuffer(1, n, rate), d = b.getChannelData(0); d.set(raw.subarray(0, n));
    for (let i = 0; i < over; i++) { const k = i / over; d[i] = raw[i]! * Math.sqrt(k) + raw[n + i]! * Math.sqrt(1 - k); }
    let sum = 0; for (const v of d) sum += v * v; const g = 0.25 / Math.sqrt(sum / n); for (let i = 0; i < n; i++) d[i]! *= g; // all equally loud
    return b;
  };
  const pinkInto = (d: Float32Array) => { let a = 0, b = 0, c = 0; for (let i = 0; i < d.length; i++) { const w = rnd(); a = 0.99765 * a + w * 0.099046; b = 0.963 * b + w * 0.2965164; c = 0.57 * c + w * 1.0526913; d[i] = a + b + c + w * 0.1848; } };
  const white = loop(3.7, (d) => { for (let i = 0; i < d.length; i++) d[i] = rnd(); });
  const pink = loop(5.3, pinkInto);
  const roar = loop(7.9, (d) => {
    pinkInto(d);
    let deep = 0, slow = 0, puff = 0;
    for (let i = 0; i < d.length; i++) {
      const w = rnd(); deep += (d[i]! - deep) * 0.035; slow += (w - slow) * 0.0012; if (rnd() > 0.9988) puff = 0.6 + 0.4 * rnd(); puff *= 0.9992; // now and then the exhaust crackles
      d[i] = (deep * 2.2 + d[i]! * 0.5) * (1 + slow * 16 + puff * 0.7);
    }
  });
  const n = Math.round(rate * 1.7), field = ctx.createBuffer(2, n, rate);
  for (let c = 0; c < 2; c++) { const d = field.getChannelData(c); let soft = 0; for (let i = 0; i < n; i++) { const t = i / rate; soft += (rnd() - soft) * (0.5 * Math.exp(-t * 1.6) + 0.04); d[i] = soft * Math.exp(-t * 2.8) * Math.min(1, t / 0.03) * Math.min(1, (1.7 - t) / 0.3); } }
  return { white, pink, roar, field };
}

/** Turns a recording into a loop: its last second is blended into its first. */
export function seamless(ctx: BaseAudioContext, b: AudioBuffer): AudioBuffer {
  const over = Math.round(b.sampleRate * 1.2), n = b.length - over, out = ctx.createBuffer(b.numberOfChannels, n, b.sampleRate);
  for (let c = 0; c < b.numberOfChannels; c++) { const from = b.getChannelData(c), to = out.getChannelData(c); to.set(from.subarray(0, n)); for (let i = 0; i < over; i++) { const k = i / over; to[i] = from[i]! * Math.sqrt(k) + from[n + i]! * Math.sqrt(1 - k); } }
  return out;
}

/** A pitch that is worked out 375 times a second instead of 48,000 times. Nobody hears the difference, but the processor does. */
export const coarse = <T extends { frequency: AudioParam }>(n: T): T => { n.frequency.automationRate = 'k-rate'; return n; };

/** Moves a value smoothly to where it should be. */
export const glide = (p: AudioParam, v: number, at: number, seconds = 0.05) => { p.setTargetAtTime(Number.isFinite(v) ? v : 0, at, seconds); };
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
