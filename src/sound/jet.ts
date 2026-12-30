import type { Plane } from '../sim/plane';
import type { Spec } from '../sim/specs';
import { clamp, coarse, glide, smooth, type Noises } from './noise';

/** The fan of each engine: turns per second at full power, and number of blades. Together they give the pitch of the whine. */
const FANS: Record<Spec['id'], { turns: number; blades: number; size: number }> = {
  a321: { turns: 65, blades: 18, size: 1 }, b738: { turns: 86, blades: 24, size: 1 }, b37m: { turns: 76, blades: 18, size: 1 }, b38m: { turns: 76, blades: 18, size: 1 }, b39m: { turns: 76, blades: 18, size: 1 }, b763: { turns: 55, blades: 38, size: 1.3 }, b763f: { turns: 55, blades: 38, size: 1.3 }, b788: { turns: 43, blades: 18, size: 1.15 }, b77w: { turns: 42, blades: 22, size: 1.5 },
};
/** Sound needs time to arrive. Far away that would only confuse, so the delay grows no further than this many metres. */
const LATEST = 380, SPEED_OF_SOUND = 343;

const nearness = (w: Place) => clamp((70 / Math.max(28, w.ear)) ** 1.12, 0, 2);
/** Where the sound is heard from. */
export interface Place { /** Metres to the ears. */ d: number; /** The same, but nearer when the picture is zoomed in. */ ear: number; /** -1 = left, 1 = right. */ pan: number; /** 1 = the aircraft points at the listener, -1 = away. */ facing: number }

/**
 * Everything that one aircraft sounds like: exhaust, fan and compressor of its engines, wind, tyres, and the small engine in the tail that
 * supplies power at the gate. Nothing is recorded; it is worked out from power, speed and direction, and the changing delay bends the pitch as it passes.
 */
export class Jet {
  /** Sounds that belong to the aircraft, such as the tyres touching down, go in here. */
  readonly input: GainNode;
  /** Engines and tyres, and the small engine in the tail. Whatever is silent is taken out, so that it costs nothing. */
  private readonly run: { node: GainNode; on: boolean; since: number }[] = [];
  private readonly sources: AudioScheduledSourceNode[] = [];
  private readonly roar; private readonly roarLow; private readonly hiss; private readonly hissBand; private readonly fan; private readonly fans: OscillatorNode[]; private readonly breath: BiquadFilterNode[]; private readonly core; private readonly coreTone; private readonly buzz; private readonly buzzTone;
  private readonly tyres; private readonly small; private readonly air; private readonly delay; private readonly level; private readonly side; private readonly echo;

  /** Taken into the mix. An aircraft that others drown out is not worked out at all. */
  private linked = false; private silentSince = 0;
  constructor(private readonly ctx: BaseAudioContext, noises: Noises, private readonly out: AudioNode, private readonly hall: AudioNode, readonly plane: Plane) {
    const at = ctx.currentTime, gain = (v = 0) => { const g = ctx.createGain(); g.gain.automationRate = 'k-rate'; g.gain.value = v; return g; };
    const filter = (type: BiquadFilterType, f: number, q = 0.7) => { const b = coarse(ctx.createBiquadFilter()); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
    const noise = (b: AudioBuffer, speed = 1) => { const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.playbackRate.value = speed; s.start(at, (plane.id * 1.37) % b.duration); this.sources.push(s); return s; };
    const tone = (wave: PeriodicWave | null, f: number) => { const o = coarse(ctx.createOscillator()); if (wave) o.setPeriodicWave(wave); o.frequency.value = f; o.start(at); this.sources.push(o); return o; };
    this.input = gain(1); const main = gain(1), gate = gain(1); this.run.push({ node: main, on: false, since: 0 }, { node: gate, on: false, since: 0 });
    this.roarLow = filter('lowpass', 200, 0.4); this.roar = gain(); noise(noises.roar, 0.94 + (plane.id % 5) * 0.03).connect(this.roarLow).connect(this.roar).connect(main);
    this.hissBand = filter('bandpass', 1200, 0.45); this.hiss = gain(); noise(noises.white).connect(this.hissBand).connect(this.hiss).connect(main);
    // two engines never turn at exactly the same speed: their whines beat against each other
    const wave = ctx.createPeriodicWave(new Float32Array(5), new Float32Array([0, 1, 0.34, 0.12, 0.05])); this.fan = gain(); this.fans = [tone(wave, 400), tone(wave, 403)]; for (const o of this.fans) o.connect(this.fan); this.fan.connect(main);
    // most of the whine is not a pure note, but air that hisses at that pitch
    const airy = noise(noises.white, 0.97); this.breath = [filter('bandpass', 400, 16), filter('bandpass', 800, 16), filter('bandpass', 2000, 12)]; [30, 13, 9].forEach((v, i) => { const g = gain(v); airy.connect(this.breath[i]!).connect(g).connect(this.fan); });
    this.core = gain(); this.coreTone = tone(null, 2000); this.coreTone.connect(this.core).connect(main);
    // at full power the blade tips are faster than sound, and the fan buzzes like a saw
    const teeth = new Float32Array(34).map((_, i) => (i < 2 ? 0 : (0.4 + 0.6 * Math.abs(Math.sin(i * 12.9898 + plane.id))) / i ** 0.55)); this.buzz = gain(); this.buzzTone = tone(ctx.createPeriodicWave(new Float32Array(34), teeth), 60); this.buzzTone.connect(this.buzz).connect(main);
    const rumble = filter('lowpass', 150, 0.5); this.tyres = gain(); noise(noises.pink, 0.8).connect(rumble).connect(this.tyres).connect(main);
    const hum = filter('bandpass', 1500, 0.8), low = tone(null, 412 + (plane.id % 7) * 4), lowLevel = gain(0.16); this.small = gain(); noise(noises.pink, 1.2).connect(hum).connect(this.small); low.connect(lowLevel).connect(this.small); this.small.connect(gate);
    this.air = filter('lowpass', 8000, 0.3); this.delay = ctx.createDelay(1.5); this.level = gain(); this.side = ctx.createStereoPanner(); this.side.pan.automationRate = 'k-rate'; this.echo = gain();
    this.input.connect(this.air).connect(this.delay).connect(this.level).connect(this.side); this.level.connect(this.echo);
  }

  /** Roughly how loud the aircraft is at the ears, to find out which ones matter. */
  loudness(w: Place) { const { engine: e, v, phase } = this.plane; return nearness(w) * (0.02 + 2 * Math.max(0, e - 0.1) ** 2.2 + 0.25 * Math.min(1, v / 70) ** 2 + (phase === 'parked' ? 0.02 : 0.05)); }
  /** `jump` = the camera has moved to another place: no gliding there. `heard` = it is among the loudest. */
  update(at: number, w: Place, own: boolean, jump: boolean, heard: boolean) {
    if (heard) { this.silentSince = at; if (!this.linked) { this.linked = true; jump = true; this.side.connect(this.out); this.echo.connect(this.hall); } }
    else if (!this.linked) return;
    else if (at - this.silentSince > 1.2) { this.linked = false; this.side.disconnect(); this.echo.disconnect(); return; }
    const fresh = jump && this.silentSince === at && heard, p = this.plane, f = FANS[p.spec.id], e = p.engine, n1 = e < 0.2 ? e * 1.1 : 0.22 + (e - 0.2) * 0.9125, n2 = e < 0.2 ? Math.sqrt(e / 0.2) * 0.6 : 0.6 + 0.4 * ((e - 0.2) / 0.8) ** 0.7;
    const front = 0.3 + 0.7 * smooth(-0.5, 0.75, w.facing), back = 0.42 + 0.58 * smooth(0.55, -0.55, w.facing), air = clamp(p.v / 75, 0, 1.4), up = p.airborne ? 1 : 0;
    const both = p.failed ? 0.6 : 1; // only one engine runs
    glide(this.roar.gain, both * 2.4 * n1 ** 3 * back * f.size * (1 + 0.55 * p.reverse), at, 0.08); glide(this.roarLow.frequency, 130 + 1050 * n1 ** 2.4 + 600 * p.reverse, at, 0.08);
    glide(this.hiss.gain, both * 0.62 * n1 ** 1.3 * (0.5 + 0.5 * front) + up * 0.13 * air ** 4 * (0.55 + 0.45 * Math.max(p.gear, p.flaps)), at, 0.08); glide(this.hissBand.frequency, 700 + 1500 * n1, at, 0.08);
    const hunt = 1 + 0.004 * Math.sin(at * 0.9 + p.id) + 0.003 * Math.sin(at * 2.3 + p.id * 2), whine = f.turns * f.blades * n1 * hunt; // an engine never keeps quite the same speed
    this.breath.forEach((b, i) => glide(b.frequency, i < 2 ? whine * (i + 1) : 5400 * n2, at, 0.06)); this.fans.forEach((o, i) => glide(o.frequency, whine * (1 + i * 0.0068), at, 0.06));
    glide(this.fan.gain, own ? 0.006 * smooth(0.05, 0.3, n1) : 0.02 * smooth(0.04, 0.24, n1) * front * (1 - 0.35 * smooth(0.6, 1, n1)), at, 0.08);
    glide(this.coreTone.frequency, 5400 * n2, at, 0.06); glide(this.core.gain, own ? 0 : 0.006 * smooth(0.2, 0.6, n2) * (0.45 + 0.55 * front) * (1 - 0.6 * smooth(0.65, 1, n2)), at, 0.08);
    glide(this.buzzTone.frequency, f.turns * n1, at, 0.06); glide(this.buzz.gain, both * 0.36 * smooth(0.8, 0.96, n1) * front, at, 0.1);
    glide(this.tyres.gain, up ? 0 : 0.5 * clamp(p.v / 70, 0, 1) ** 1.4, at, 0.05);
    const tail = (p.phase === 'parked' || p.phase === 'pushback' || p.phase === 'start-up' || p.phase === 'tow-in') && p.stand?.kind !== 'hangar' ? 0.11 * (1 - smooth(0.1, 0.2, e)) : 0; glide(this.small.gain, tail, at, 0.8);
    [e > 0.002 || p.v > 0.3, tail > 0].forEach((needed, i) => { const r = this.run[i]!; if (needed) { r.since = at; if (!r.on) { r.on = true; r.node.connect(this.input); } } else if (r.on && at - r.since > 5) { r.on = false; r.node.disconnect(); } });
    const level = heard ? nearness(w) : 0, far = LATEST * (1 - Math.exp(-w.d / LATEST));
    if (jump) { this.delay.delayTime.cancelScheduledValues(at); this.delay.delayTime.setValueAtTime(far / SPEED_OF_SOUND, at); this.level.gain.cancelScheduledValues(at); if (fresh) { this.level.gain.setValueAtTime(0, at); glide(this.level.gain, level, at, 0.12); } else this.level.gain.setValueAtTime(level, at); this.side.pan.setValueAtTime(w.pan, at); }
    else { const t = this.delay.delayTime, v = t.value; t.cancelScheduledValues(at); t.setValueAtTime(v, at); t.linearRampToValueAtTime(far / SPEED_OF_SOUND, at + 0.3); // cancelAndHoldAtTime stumbles once a second in Chrome
      glide(this.level.gain, level, at, heard ? 0.06 : 0.25); glide(this.side.pan, w.pan, at, 0.08); }
    // the air swallows the high notes first
    glide(this.air.frequency, clamp(19000 / (1 + (w.ear / 230) ** 1.35), 320, 19000), at, 0.08); glide(this.echo.gain, clamp(w.ear / 1400, 0.05, 0.9), at, 0.2);
  }
  end() { this.level.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15); for (const s of this.sources) s.stop(this.ctx.currentTime + 1); setTimeout(() => { this.level.disconnect(); this.side.disconnect(); this.echo.disconnect(); }, 1500); }
}
