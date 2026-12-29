import type { Noises } from './noise';

/** Short sounds that happen once. */
export class Shots {
  constructor(private readonly ctx: BaseAudioContext, private readonly noises: Noises) {}
  private burst(out: AudioNode, at: number, b: AudioBuffer, type: BiquadFilterType, from: number, to: number, q: number, level: number, attack: number, fall: number) {
    const { ctx } = this, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = b; s.loop = true; f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(from, at); f.frequency.exponentialRampToValueAtTime(to, at + attack + fall * 2); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(level, at + attack); g.gain.setTargetAtTime(0, at + attack, fall);
    s.connect(f).connect(g).connect(out); s.start(at, Math.random() * (b.duration - 0.1)); s.stop(at + attack + fall * 7);
  }
  private tone(out: AudioNode, at: number, type: OscillatorType, from: number, to: number, level: number, fall: number) {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain(); o.type = type; o.frequency.setValueAtTime(from, at); o.frequency.exponentialRampToValueAtTime(to, at + fall * 3); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(level, at + 0.004); g.gain.setTargetAtTime(0, at + 0.01, fall); o.connect(g).connect(out); o.start(at); o.stop(at + fall * 8);
  }
  /** Tyres that stood still a moment ago meet the runway: left and right, never quite together. */
  touchdown(out: AudioNode, level = 1) {
    const at = this.ctx.currentTime + 0.01, { white, pink } = this.noises;
    for (const late of [0, 0.05 + Math.random() * 0.06]) {
      this.burst(out, at + late, white, 'bandpass', 1750 + Math.random() * 300, 820, 7, 2.6 * level, 0.012, 0.11); this.burst(out, at + late, white, 'bandpass', 3100, 1500, 3, 0.7 * level, 0.008, 0.07);
      this.burst(out, at + late, pink, 'lowpass', 160, 60, 0.7, 1.3 * level, 0.008, 0.09);
    }
  }
  nose(out: AudioNode, level = 1) { const at = this.ctx.currentTime + 0.01; this.burst(out, at, this.noises.white, 'bandpass', 1900, 1100, 6, 0.8 * level, 0.01, 0.07); this.burst(out, at, this.noises.pink, 'lowpass', 140, 60, 0.7, 0.7 * level, 0.008, 0.07); }
  /** The legs lock, or a door shuts. */
  clunk(out: AudioNode, level = 1) { const at = this.ctx.currentTime + 0.01; this.burst(out, at, this.noises.pink, 'lowpass', 210, 80, 1, 1.1 * level, 0.004, 0.05); this.tone(out, at, 'sine', 92, 48, 0.4 * level, 0.07); this.burst(out, at + 0.05, this.noises.pink, 'bandpass', 900, 500, 2, 0.25 * level, 0.003, 0.03); }
  /** Air shoots backwards out of a damaged engine. */
  bang(out: AudioNode, level = 1) { const at = this.ctx.currentTime + 0.01, { white, pink } = this.noises; this.burst(out, at, pink, 'lowpass', 520, 70, 0.8, 5.5 * level, 0.003, 0.12); this.burst(out, at, white, 'bandpass', 1300, 380, 0.9, 1.3 * level, 0.002, 0.05); this.tone(out, at, 'sine', 74, 34, 1.4 * level, 0.13); }
  chime(out: AudioNode, times: number) { for (let k = 0; k < times; k++) for (const [f, v] of [[587, 0.09], [1174, 0.03], [1761, 0.012]] as const) this.tone(out, this.ctx.currentTime + 0.02 + k * 0.62, 'sine', f, f * 0.999, v, 0.36); }
  beep(out: AudioNode, level: number) { const o = this.ctx.createOscillator(), g = this.ctx.createGain(), at = this.ctx.currentTime + 0.01; o.type = 'square'; o.frequency.value = 1180; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(level, at + 0.006); g.gain.setValueAtTime(level, at + 0.34); g.gain.linearRampToValueAtTime(0, at + 0.35); o.connect(g).connect(out); o.start(at); o.stop(at + 0.4); }
  bell(out: AudioNode, level: number) { for (const [f, v] of [[1960, 1], [3170, 0.5], [4480, 0.3]] as const) this.tone(out, this.ctx.currentTime + 0.01, 'sine', f, f * 0.998, v * level, 0.1); }
}
