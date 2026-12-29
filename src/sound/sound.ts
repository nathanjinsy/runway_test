import type * as THREE from 'three';
import { CALLS } from '../sim/phrases';
import type { Plane } from '../sim/plane';
import { Radio, type Say } from '../sim/radio';
import { BANGS } from '../sim/scenario';
import type { Traffic } from '../sim/traffic';
import type { Kind } from '../view/director';
import type { TimeName } from '../world/atmosphere';
import { Jet, type Place } from './jet';
import { clamp, coarse, glide, makeNoises, seamless, smooth, type Noises } from './noise';
import { Shots } from './shots';
import { Bank, RadioPlayer } from './speech';

/** What the listener sees, and from where. */
export interface Scene { camera: THREE.PerspectiveCamera; kind: Kind | 'sketch' | 'fixed'; plane: Plane | null; time: TimeName; /** Where an aircraft is drawn. */ where(p: Plane): { x: number; y: number; z: number; heading: number } }
interface Known { /** Seconds since birds hit an engine. */ struck?: number; phase: string; noseUp: number; gear: number; y: number; v: number; called: Set<string> }
/** A diesel engine: a tug or another vehicle nearby. */
interface Motor { tone: OscillatorNode; level: GainNode; side: StereoPannerNode; beepAt: number }

/** Seconds of sound worked out in advance. With less, there are gaps whenever the PC is busy with the picture. */
const RESERVE = 0.06;
/** So many aircraft are worked out at once: the loudest ones. */
const AUDIBLE = 4;
const MOTORS = 3, FEET = 3.281, BIRDS: Record<TimeName, number> = { day: 1, sunset: 0.55, dusk: 0.1, night: 0 }, CRICKETS: Record<TimeName, number> = { day: 0, sunset: 0.2, dusk: 0.8, night: 1 };

/** Everything that can be heard at the airport. The browser lets a page make sound only after the first click or key. */
export class Sound {
  readonly radio: Radio;
  readonly ctx: BaseAudioContext;
  readonly player: RadioPlayer;
  /** Loadings that are on their way, for the checks. */
  loading: Promise<unknown>[] = [];
  private readonly bank: Bank; private readonly shots: Shots; private readonly noises: Noises;
  private readonly master: GainNode; private readonly outside: GainNode; private readonly wall: BiquadFilterNode; private readonly dip: GainNode; private readonly inside: GainNode; private readonly hall: GainNode; private readonly talk: GainNode;
  private readonly wind: { level: GainNode; band: BiquadFilterNode }; private readonly cabin: { level: GainNode; band: BiquadFilterNode; pump: GainNode; motor: GainNode; motorTone: OscillatorNode; hum: GainNode };
  private readonly nature = new Map<'birds' | 'crickets', GainNode>();
  private readonly jets = new Map<number, Jet>(); private readonly known = new Map<Plane, Known>(); private readonly motors: Motor[] = [];
  private readonly siren: { tone: OscillatorNode; level: GainNode; side: StereoPannerNode };
  private eye = ''; private last = -1; private bellAt = 0; private flaps = 0;
  private wanted = true; private voices = true; private stopped = false; private going = false;

  constructor(private readonly sim: Traffic, base: string, ctx?: BaseAudioContext) {
    this.ctx = ctx ?? new AudioContext({ latencyHint: RESERVE }); this.radio = new Radio(sim);
    const c = this.ctx, gain = (v: number) => { const g = c.createGain(); g.gain.value = v; return g; }, filter = (type: BiquadFilterType, f: number, q = 0.7) => { const b = coarse(c.createBiquadFilter()); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
    const noises = this.noises = makeNoises(c); this.shots = new Shots(c, noises); this.bank = new Bank(c, `${base}voice/`);
    // --- everything meets here; loud moments are held back a little, as the ear does
    this.master = gain(0); const hold = c.createDynamicsCompressor(); hold.threshold.value = -15; hold.knee.value = 12; hold.ratio.value = 5; hold.attack.value = 0.006; hold.release.value = 0.35; this.master.connect(hold).connect(gain(0.68)).connect(c.destination); // the browser makes up for the holding back by itself, and too much
    this.wall = filter('lowpass', 20000, 0.5); this.outside = gain(1); this.dip = gain(1); this.outside.connect(this.wall).connect(this.dip).connect(this.master);
    this.hall = gain(0.55); const echo = c.createConvolver(); echo.buffer = noises.field; this.hall.connect(echo).connect(this.outside);
    this.inside = gain(1); this.inside.connect(this.dip); this.talk = gain(0.4); this.talk.connect(this.master);
    this.player = new RadioPlayer(c, this.bank, noises, this.talk);
    const noise = (b: AudioBuffer, speed = 1) => { const s = c.createBufferSource(); s.buffer = b; s.loop = true; s.playbackRate.value = speed; s.start(); return s; }, tone = (type: OscillatorType, f: number) => { const o = coarse(c.createOscillator()); o.type = type; o.frequency.value = f; o.start(); return o; };
    // --- wind, and the far hum of the town
    this.wind = { level: gain(0), band: filter('bandpass', 420, 0.5) }; noise(noises.pink, 0.7).connect(this.wind.band).connect(this.wind.level).connect(this.dip);
    const town = gain(0.03), low = filter('lowpass', 130, 0.5); noise(noises.roar, 0.6).connect(low).connect(town).connect(this.outside);
    // --- inside: air rushing past, air conditioning, pumps, and the motors of the flaps
    this.cabin = { level: gain(0), band: filter('lowpass', 700, 0.4), pump: gain(0), motor: gain(0), motorTone: tone('triangle', 236), hum: gain(0) };
    noise(noises.pink).connect(this.cabin.band).connect(this.cabin.level).connect(this.inside); const soft = filter('lowpass', 620, 0.6); noise(noises.pink, 1.3).connect(filter('bandpass', 310, 2.5)).connect(this.cabin.pump); tone('sawtooth', 184).connect(this.cabin.pump); this.cabin.pump.connect(soft).connect(this.inside);
    this.cabin.motorTone.connect(this.cabin.motor).connect(this.inside); tone('sine', 400).connect(this.cabin.hum); noise(noises.white).connect(filter('bandpass', 2600, 0.4)).connect(this.cabin.hum); this.cabin.hum.connect(this.inside);
    for (let i = 0; i < MOTORS; i++) {
      const m: Motor = { tone: tone('sawtooth', 34 + i * 3), level: gain(0), side: c.createStereoPanner(), beepAt: 0 }, box = filter('lowpass', 340, 1.1), rattle = gain(0.5); m.tone.connect(box); noise(noises.pink, 0.8 + i * 0.1).connect(rattle).connect(box); box.connect(m.level).connect(m.side).connect(this.outside); this.motors.push(m);
    }
    this.siren = { tone: tone('sawtooth', 700), level: gain(0), side: c.createStereoPanner() }; this.siren.tone.connect(filter('bandpass', 1150, 0.9)).connect(this.siren.level).connect(this.siren.side).connect(this.outside); this.siren.side.connect(this.hall);
    for (const name of ['birds', 'crickets'] as const) {
      const level = gain(0); level.connect(this.outside); this.nature.set(name, level);
      this.loading.push(fetch(`${base}sound/${name}.webm`).then(async (r) => { if (!r.ok) throw new Error(`${name}: ${r.status}`); noise(seamless(c, await c.decodeAudioData(await r.arrayBuffer()))).connect(level); }).catch((e: unknown) => console.warn(e)));
    }
  }

  // ---- on and off
  get on() { return this.wanted; }
  get radioOn() { return this.voices; }
  /** The browser still waits for a click before it lets the page be heard. */
  get blocked() { return this.ctx instanceof AudioContext && this.wanted && !this.stopped && this.ctx.state === 'suspended' && !this.going; }
  setOn(on: boolean) { this.wanted = on; if (!on) this.player.stop(); this.follow(); }
  setRadio(on: boolean) { this.voices = on; if (!on) this.player.stop(); }
  /** While time stands still, or a film is being made, or the page is hidden, there is silence. */
  hold(stop: boolean) { if (stop === this.stopped) return; this.stopped = stop; this.follow(); }
  /** To be called at a click or key press. */
  wake() { this.follow(); }
  private follow() {
    if (!(this.ctx instanceof AudioContext)) { this.master.gain.setTargetAtTime(this.wanted ? 1 : 0, this.ctx.currentTime, 0.2); return; }
    const { ctx } = this, play = this.wanted && !this.stopped;
    if (play) { this.going = true; void ctx.resume().then(() => { this.master.gain.cancelScheduledValues(ctx.currentTime); this.master.gain.setTargetAtTime(1, ctx.currentTime, 0.25); }).finally(() => { this.going = false; }); setTimeout(() => { this.going = false; }, 1500); }
    else if (ctx.state === 'running') { this.master.gain.cancelScheduledValues(ctx.currentTime); this.master.gain.setTargetAtTime(0, ctx.currentTime, 0.03); setTimeout(() => { if (!this.wanted || this.stopped) void ctx.suspend(); }, 160); }
  }

  /** To be called for every picture, after the simulation and the camera have moved. */
  update(scene: Scene) {
    this.radio.listen();
    const { ctx } = this, now = ctx.currentTime;
    if (!this.wanted || this.stopped || (ctx.state !== 'running' && ctx instanceof AudioContext)) { this.watch(scene, null, false); return; }
    if (this.voices && !this.player.speaking && this.player.quiet > 0.7) { const x = this.radio.next(scene.plane, this.player.quiet, this.busyPilots(scene) ? 19 : 0); if (x) this.loading.push(this.player.play(x)); }
    this.player.tick();
    if (this.last >= 0 && now - this.last < 0.03) return;
    this.last = now; if (this.loading.length > 40) this.loading = this.loading.slice(-10);

    // --- another camera is another place: fade out, move, and fade in
    const seat = (scene.kind === 'pilot' || scene.kind === 'wing') && scene.plane ? scene.plane : null, eye = `${scene.kind} ${scene.kind === 'air' || scene.kind === 'sketch' ? '' : scene.plane?.id}`, m = scene.camera.matrixWorld.elements;
    const jump = eye !== this.eye || Math.hypot(m[12]! - this.at[0], m[13]! - this.at[1], m[14]! - this.at[2]) > 60; this.eye = eye; this.at = [m[12]!, m[13]!, m[14]!];
    let when = now;
    if (jump) { const g = this.outside.gain; g.cancelScheduledValues(now); g.setTargetAtTime(0, now, 0.02); when = now + 0.08; g.setTargetAtTime(seat ? 0.4 : 1, when, 0.1); }
    glide(this.wall.frequency, seat ? (scene.kind === 'wing' ? 620 : 430) : 20000, when, 0.04);
    glide(this.dip.gain, this.player.speaking ? 0.66 : 1, now, 0.4); // a little quieter while somebody speaks, but slowly, or the engines would seem to pump

    const zoom = clamp(Math.tan((scene.camera.fov * Math.PI) / 360) / Math.tan(Math.PI / 9), 0.4, 1) * (scene.kind === 'air' || scene.kind === 'sketch' ? 0.42 : 1), wide = Math.tan((scene.camera.fov * Math.PI) / 360) * scene.camera.aspect;
    const place = (x: number, y: number, z: number, heading?: number): Place => {
      const dx = x - m[12]!, dy = y - m[13]!, dz = z - m[14]!, d = Math.max(1, Math.hypot(dx, dy, dz)), right = dx * m[0]! + dy * m[1]! + dz * m[2]!, ahead = -(dx * m[8]! + dy * m[9]! + dz * m[10]!);
      const pan = ahead > 0 ? clamp(right / (ahead * wide), -1.6, 1.6) / 1.6 : Math.sign(right);
      return { d, ear: Math.max(8, d * zoom), pan: pan * 0.72, facing: heading === undefined ? 0 : -(dx * Math.cos(heading) + dz * Math.sin(heading)) / d };
    };
    const all = this.sim.planes.map((p) => {
      let j = this.jets.get(p.id); if (!j) { j = new Jet(ctx, this.noises, this.outside, this.hall, p); this.jets.set(p.id, j); }
      const w = scene.where(p), at = place(w.x, w.y + 5, w.z, w.heading); const here: Place = p === seat ? { ...at, d: 30, ear: 42, pan: 0, facing: scene.kind === 'pilot' ? 0.75 : 0 } : at;
      return { j, here, own: p === seat, loud: p === seat ? Infinity : j.loudness(here) * (this.heard.has(p.id) ? 1.4 : 1) }; // whoever is heard already stays a little longer
    }).sort((a, b) => b.loud - a.loud);
    this.heard = new Set(all.slice(0, AUDIBLE).filter((a) => a.loud > 0.0012).map((a) => a.j.plane.id));
    for (const a of all) a.j.update(when, a.here, a.own, jump, this.heard.has(a.j.plane.id));
    for (const [id, j] of this.jets) if (!this.sim.planes.some((p) => p.id === id)) { j.end(); this.jets.delete(id); }
    this.watch(scene, seat, true);

    // --- the air
    const height = Math.max(0, m[13]!), low = 1 - smooth(60, 420, height), gust = 0.5 + 0.28 * Math.sin(now * 0.37) + 0.22 * Math.sin(now * 0.83 + 1.7);
    glide(this.wind.level.gain, seat ? 0 : (0.035 + 0.12 * smooth(30, 900, height)) * (0.55 + 0.75 * gust), when, 0.4); glide(this.wind.band.frequency, 300 + 260 * gust, now, 0.5);
    glide(this.nature.get('birds')!.gain, seat ? 0 : 0.13 * BIRDS[scene.time] * low, when, 0.5); glide(this.nature.get('crickets')!.gain, seat ? 0 : 0.1 * CRICKETS[scene.time] * low, when, 0.5);
    this.within(scene, seat, now); this.vehicles(place, now, seat !== null);
  }
  private at: [number, number, number] = [0, 0, 0]; private heard = new Set<number>();
  /** Shortly before the landing, and on the take-off run, the pilots need to hear their own calls; only urgent words come through then. */
  private busyPilots({ kind, plane: p }: Scene) { return kind === 'pilot' && !!p && ((p.phase === 'approach' && p.y < 105) || p.phase === 'flare' || (p.phase === 'take-off' && p.v > 20) || (p.phase === 'climb' && p.y < 60)); }

  /** What can be heard only in the aircraft itself. */
  private within(scene: Scene, seat: Plane | null, now: number) {
    const c = this.cabin, v = seat ? clamp(seat.v / 78, 0, 1.3) : 0, up = seat?.airborne ? 1 : 0, cockpit = scene.kind === 'pilot' ? 1 : 0.8;
    glide(c.level.gain, seat ? cockpit * (0.05 + 0.15 * v ** 1.7 * (0.6 + 0.4 * up) + 0.06 * v * up * Math.max(seat.gear, seat.flaps)) : 0, now, 0.12); glide(c.band.frequency, 420 + 900 * v, now, 0.15);
    glide(c.hum.gain, seat ? 0.006 : 0, now, 0.2);
    glide(c.pump.gain, seat && seat.gear > 0.01 && seat.gear < 0.99 ? 0.05 : 0, now, 0.12);
    const turning = !!seat && Math.abs(seat.flaps - this.flaps) > 0.0004; this.flaps = seat?.flaps ?? 0; glide(c.motor.gain, turning ? 0.028 : 0, now, 0.1);
  }

  /** Notices what happens to each aircraft: the wheels touch the ground, the legs lock, a height is called out. */
  private watch(scene: Scene, seat: Plane | null, heard: boolean) {
    for (const p of this.sim.planes) {
      const k = this.known.get(p);
      if (!k) { this.known.set(p, { phase: p.phase, noseUp: p.noseUp, gear: p.gear, y: p.y, v: p.v, called: new Set() }); continue; }
      const jet = this.jets.get(p.id), here = p === seat;
      if (jet && heard) {
        if (p.phase === 'rollout' && k.phase === 'flare') { this.shots.touchdown(jet.input, p.spec.small ? 1 : 1.25); if (here) this.shots.clunk(this.inside, 1.7); }
        if (p.phase === 'rollout' && k.noseUp > 0 && p.noseUp === 0) { this.shots.nose(jet.input); if (here) this.shots.clunk(this.inside, 1); }
        if ((p.gear === 0 && k.gear > 0) || (p.gear === 1 && k.gear < 1)) { if (here) this.shots.clunk(this.inside, 1); else this.shots.clunk(jet.input, 0.25); }
        if (here && scene.kind === 'wing' && p.phase !== k.phase) { if (p.phase === 'line-up') this.shots.chime(this.inside, 2); if (p.phase === 'parked') this.shots.chime(this.inside, 1); }
        if (here && scene.kind === 'pilot') this.callOut(p, k);
      }
      const c = this.sim.scenario, since = c?.star === p && p.failed ? this.sim.time - c.struck : -1;
      if (since >= 0 && jet && heard) { const n = BANGS.filter((b) => since >= b && (k.struck ?? -1) < b).length; if (n) { this.shots.bang(jet.input, 1); if (here) { this.shots.clunk(this.inside, 2.4); if ((k.struck ?? -1) < 0) this.shots.chime(this.inside, 1); } } }
      k.struck = since;
      if (p.phase === 'parked') k.called.clear();
      k.phase = p.phase; k.noseUp = p.noseUp; k.gear = p.gear; k.y = p.y; k.v = p.v;
    }
    if (this.known.size > this.sim.planes.length) for (const p of this.known.keys()) if (!this.sim.planes.includes(p)) this.known.delete(p);
  }
  private callOut(p: Plane, k: Known) {
    const say = (voice: 'altimeter' | 'mate', words: string) => {
      if (k.called.has(words)) return; k.called.add(words);
      this.loading.push(this.bank.part(voice, words).then((b) => { if (!b) return; const s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain(); f.type = 'highpass'; f.frequency.value = voice === 'mate' ? 140 : 260; g.gain.value = voice === 'mate' ? 0.5 : 0.62; s.buffer = b; s.connect(f).connect(g).connect(this.master); s.start(); }));
    }, airbus = p.spec.id === 'a321';
    if (p.phase === 'approach' || p.phase === 'flare') {
      for (const [ft, words] of CALLS.heights) if (k.y * FEET > ft && p.y * FEET <= ft && !(airbus && ft === 10)) say('altimeter', words);
      if (airbus && k.y * FEET > 14 && p.y * FEET <= 14) say('altimeter', CALLS.retard);
    } else if (p.phase === 'take-off' || p.phase === 'climb') {
      const knots = p.v * 1.944, before = k.v * 1.944, mark = airbus ? 100 : 80, turn = p.spec.rotate;
      if (before < mark && knots >= mark) say('mate', airbus ? CALLS.hundred : CALLS.eighty);
      if (k.v < turn - 4 && p.v >= turn - 4) say('mate', CALLS.v1); if (k.v < turn && p.v >= turn) say('mate', CALLS.rotate);
      if (p.phase === 'climb') { if (p.y > 5) say('mate', CALLS.positive); if (p.y > 15) say('mate', CALLS.gear); }
    }
  }

  /** The nearest tugs and trucks, the beep of those that drive backwards, and the bell of a moving jet bridge. */
  private vehicles(place: (x: number, y: number, z: number) => Place, now: number, inside: boolean) {
    const near: { w: Place; v: number; back: boolean }[] = [];
    if (!inside) {
      for (const t of this.sim.tugs) if (t.state !== 'home') near.push({ w: place(t.x, 1, t.z), v: t.state === 'hooked' ? 3 + (t.plane?.v ?? 0) * 2 : 4, back: t.state === 'coming' });
      for (const c of this.sim.crews) {
        for (const u of c.units) if (u.kind !== 'person' && u.v > 0.05) { const [x, z] = u.at(u.s); near.push({ w: place(x, 1, z), v: u.v, back: u.rearFirst && u.s > u.s0 }); }
        const b = c.bridge; if (b && b.k !== b.k0 && now > this.bellAt) { const w = place(c.stand.x, 5, c.stand.stopZ), l = 0.12 * (12 / Math.max(12, w.ear)); if (l > 0.004) { this.shots.bell(this.outside, l); this.bellAt = now + 0.62; } }
      }
      for (const c of [...this.sim.yard.vans, ...this.sim.yard.others]) if (c.v > 0.1) near.push({ w: place(c.x, 1, c.z), v: c.v, back: false });
      for (const t of this.sim.rescue.trucks) if (t.v > 0.05) { const w = place(t.x, 1.5, t.z); near.push({ w: { ...w, ear: w.ear * 0.6 }, v: 3 + t.v * 0.5, back: t.rear }); }
      near.sort((a, b) => a.w.ear - b.w.ear);
    }
    // the long wail of an American siren, up and down once every four and a half seconds
    const r = this.sim.rescue, s = this.siren, first = r.trucks[0]!, w = r.hurry && this.sim.time > 0 ? place(first.x, 4, first.z) : null, loud = w ? 0.085 * clamp(60 / Math.max(45, w.ear), 0, 1) ** 1.2 * (inside ? 0.5 : 1) : 0;
    glide(s.level.gain, loud < 0.0015 ? 0 : loud, now, 0.25); if (w) { glide(s.tone.frequency, 620 + 720 * (0.5 - 0.5 * Math.cos((now * 2 * Math.PI) / 4.5)), now, 0.05); glide(s.side.pan, w.pan, now, 0.1); }
    this.motors.forEach((m, i) => {
      const n = near[i], l = n ? 0.5 * clamp(11 / Math.max(9, n.w.ear), 0, 1) ** 1.15 : 0; glide(m.level.gain, l < 0.004 ? 0 : l, now, 0.15); if (!n) return;
      glide(m.tone.frequency, 31 + i * 2 + n.v * 5.5, now, 0.2); glide(m.side.pan, n.w.pan, now, 0.1);
      if (n.back && now > m.beepAt && l > 0.02) { this.shots.beep(m.side, l * 0.11); m.beepAt = now + 0.8; }
    });
  }
  /** Who speaks on the radio now. */
  set onSay(f: (s: Say | null) => void) { this.player.onSay = f; }
}
