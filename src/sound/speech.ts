import type { Exchange, Say } from '../sim/radio';
import type { Noises } from './noise';

/** Where each part of a sentence lies in the file of its voice: start, length in bytes, and seconds. */
export type Index = Record<string, Record<string, readonly [start: number, bytes: number, seconds: number]>>;

/** Fetches the recordings, and unpacks each part when it is needed. */
export class Bank {
  private index: Promise<Index> | null = null;
  private readonly files = new Map<string, Promise<ArrayBuffer>>();
  private readonly ready = new Map<string, Promise<AudioBuffer | null>>();
  constructor(private readonly ctx: BaseAudioContext, private readonly base: string) {}
  private get<T>(url: string, as: (r: Response) => Promise<T>) { return fetch(url).then((r) => { if (!r.ok) throw new Error(`${url}: ${r.status}`); return as(r); }); }
  part(voice: string, say: string): Promise<AudioBuffer | null> {
    const key = `${voice} ${say}`, known = this.ready.get(key);
    if (known) return known;
    const made = (async () => {
      const at = (await (this.index ??= this.get(`${this.base}index.json`, (r) => r.json() as Promise<Index>)))[voice]?.[say];
      if (!at) { console.warn(`no recording: ${key}`); return null; }
      if (!this.files.has(voice)) this.files.set(voice, this.get(`${this.base}${voice}.bin`, (r) => r.arrayBuffer()));
      return this.ctx.decodeAudioData((await this.files.get(voice)!).slice(at[0], at[0] + at[1]));
    })().catch((e: unknown) => { this.index = null; this.files.delete(voice); this.ready.delete(key); console.warn(e); return null; });
    this.ready.set(key, made);
    if (this.ready.size > 90) this.ready.delete(this.ready.keys().next().value!); // the oldest is unpacked anew if it is needed again
    return made;
  }
}

/** Plays one conversation after the other, with the narrow, hoarse sound of an aircraft radio. */
export class RadioPlayer {
  /** What is being said now, for the text on the screen. */
  onSay: (s: Say | null) => void = () => {};
  private readonly input; private readonly hush; private busyUntil = 0; private loading = false;
  private marks: { at: number; say: Say | null }[] = [];
  private playing: AudioBufferSourceNode[] = [];
  private round = 0;
  constructor(private readonly ctx: BaseAudioContext, private readonly bank: Bank, noises: Noises, out: AudioNode) {
    const f = (type: BiquadFilterType, freq: number, q: number, gain = 0) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = freq; b.Q.value = q; b.gain.value = gain; return b; };
    const push = ctx.createWaveShaper(), curve = new Float32Array(1025); for (let i = 0; i < 1025; i++) curve[i] = Math.tanh((i / 512 - 1) * 2.6) * 0.8; push.curve = curve; push.oversample = '2x';
    this.input = ctx.createGain(); this.input.gain.value = 1.5; this.hush = ctx.createGain(); this.hush.gain.value = 0;
    const even = ctx.createDynamicsCompressor(); even.threshold.value = -26; even.ratio.value = 5; even.attack.value = 0.004; even.release.value = 0.12;
    this.input.connect(f('highpass', 330, 0.8)).connect(f('highpass', 300, 0.6)).connect(f('peaking', 1900, 0.8, 5)).connect(even).connect(push).connect(f('lowpass', 3100, 0.8)).connect(f('lowpass', 3400, 0.6)).connect(out);
    const n = ctx.createBufferSource(); n.buffer = noises.white; n.loop = true; n.start(); n.connect(f('bandpass', 1700, 0.5)).connect(this.hush).connect(out);
  }
  /** Seconds since the last word; 0 while somebody speaks. */
  get quiet() { return this.loading ? 0 : Math.max(0, this.ctx.currentTime - this.busyUntil); }
  get speaking() { return this.loading || this.ctx.currentTime < this.busyUntil; }

  async play(x: Exchange): Promise<void> {
    this.loading = true; const round = ++this.round;
    const parts = await Promise.all(x.says.map((s) => Promise.all(s.parts.map((p) => this.bank.part(s.voice, p.say)))));
    if (round !== this.round) return; // switched off meanwhile
    this.loading = false;
    let t = this.ctx.currentTime + 0.05;
    x.says.forEach((s, i) => {
      if (i) t += 0.45 + 0.35 * ((s.parts.length * 7 + i) % 3) / 2; // the other one reaches for the button
      this.marks.push({ at: t, say: s });
      const h = this.hush.gain, noise = s.voice.startsWith('pilot') ? 0.055 : 0.022; h.setValueAtTime(0.16, t); h.setTargetAtTime(noise, t + 0.012, 0.01);
      t += 0.2;
      s.parts.forEach((_, k) => { const b = parts[i]![k]; if (!b) return; const src = this.ctx.createBufferSource(); src.buffer = b; src.connect(this.input); src.start(t); this.playing.push(src); src.onended = () => { this.playing = this.playing.filter((q) => q !== src); }; t += b.duration + (k < s.parts.length - 1 ? 0.045 : 0.07); });
      // the hiss right after the button is let go
      h.setValueAtTime(0.3, t); h.setTargetAtTime(0, t + 0.05, 0.018); t += 0.12;
    });
    this.marks.push({ at: t + 0.9, say: null }); this.busyUntil = t;
  }
  /** Tells the page whose turn it is. To be called for every picture. */
  tick() { let last: { say: Say | null } | undefined; while (this.marks.length && this.marks[0]!.at <= this.ctx.currentTime) last = this.marks.shift(); if (last) this.onSay(last.say); }
  stop() { this.round++; this.loading = false; for (const s of this.playing) s.stop(); this.playing = []; this.marks = []; this.busyUntil = this.ctx.currentTime; this.hush.gain.cancelScheduledValues(this.ctx.currentTime); this.hush.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02); this.onSay(null); }
}
