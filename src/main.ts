import * as THREE from 'three';
import { Hand, type Act } from './film/hand';
import { Player } from './film/player';
import { FPS, Recorder } from './film/recorder';
import { LONG, TALKS, hasPanel, lay, sceneNamed } from './film/long';
import { HOT_AIR, SCENES, filmSeconds, findScene, framesOf, trafficOf } from './film/scenes';
import { SHOTS, type Shot } from './film/shots';
import { Studio } from './film/studio';
import { Bar, type BarActions } from './ui/bar';
import { BRAND, Tags, planeAt } from './ui/tags';
import { TIMES, type TimeName } from './world/atmosphere';
import type { Dir } from './sim/routes';
import { MAX_FAMILY } from './sim/specs';
import type { Plane } from './sim/plane';
import { Radio } from './sim/radio';
import { DT, FLEET, RUSH_PLANES, Traffic, type TrafficOptions } from './sim/traffic';
import { makeNoises } from './sound/noise';
import { Sound } from './sound/sound';
import { Bank, RadioPlayer } from './sound/speech';
import { PAPI_WORDS, card, news, teams } from './ui/info';
import { ScenarioMenu } from './ui/scenarios';
import { Cameras, type Mode } from './view/cameras';
import { createRenderer } from './view/graphics';
import { Pipeline } from './view/pipeline';
import { TrafficView } from './view/traffic';
import { createWorld, type World } from './world/world';

const q = new URLSearchParams(location.search);
const cover = document.querySelector<HTMLDivElement>('#start')!, label = document.querySelector<HTMLParagraphElement>('#status')!;
const canvas = document.querySelector<HTMLCanvasElement>('#view')!;

const renderer = await createRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: q.has('capture') }, (s) => { label.textContent = s; });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.NoToneMapping;
renderer.info.autoReset = false;

const camera = new THREE.PerspectiveCamera(35, 16 / 9, 0.8, 60000);

/** Sets up a posed picture, without traffic. */
function pose(s: Shot, w: World, colours: number) {
  w.setLineWeight(s.lineWeight ?? 1.1, s.position[1] > 2000);
  w.setSketchColours(colours);
  w.parkSpares();
  s.stage(w, 0);
  camera.fov = s.fov;
  camera.position.set(...s.position);
  camera.up.set(0, 1, 0);
  camera.near = s.position[1] > 200 ? 40 : 0.6;
  camera.lookAt(...s.target);
  camera.updateProjectionMatrix();
  w.stage.focus.center.set(...s.shadow.center);
  w.stage.focus.radius = s.shadow.radius;
  w.stage.focus.height = s.shadow.height;
}

const crafts = Math.min(8, Number(q.get('planes') ?? 8));
/** The traffic a viewer sees first; it has been running for a while, so that something is already going on. */
const begin = () => {
  const t = new Traffic({ seed: Number(q.get('seed') ?? Math.floor(Math.random() * 1e6)), dir: q.get('dir') === 'left' ? -1 : 1, maxPlanes: crafts, windEvery: 1500, fleet: FLEET, first: MAX_FAMILY });
  t.advance(150);
  return t;
};

/** Somebody else moves time, picture by picture, and a hand presses the buttons: for the film with sound. */
interface Direction { sim: Traffic; time: TimeName; mode: Mode; plane: () => Plane | null; angle?: number | undefined; acts: readonly Act[]; /** The bar is out of sight until the mouse moves. */ quiet?: boolean | undefined; ctx: BaseAudioContext;
  /** Seconds that are played before the first picture, and seconds of film before the scene really begins. */ warmUp: number; early: number }

async function start() {
  const t0 = performance.now();
  /** What happened when, in milliseconds since the page was opened. */
  const steps: [string, number][] = [];
  let traffic: Traffic | null = null;
  const world = await createWorld(renderer, `${import.meta.env.BASE_URL}assets/`, crafts, (s, done) => { label.textContent = s; cover.style.setProperty('--done', String(done)); steps.push([s, Math.round(performance.now())]); }, (q.get('time') ?? 'day') in TIMES ? ((q.get('time') ?? 'day') as TimeName) : 'day', Number(q.get('sharp') ?? (q.has('capture') ? 0.75 : 0.5)), () => { Pipeline.fillTable(renderer); if (!q.has('capture')) traffic = begin(); });
  const setLight = (name: TimeName) => { const t = world.setTime(name); pipe.exposure = t.exposure; pipe.bloom = t.bloom; pipe.adapt = t.adapt; };
  const pipe = new Pipeline(renderer, world.stage);
  pipe.instant = q.has('capture');
  const resize = (w: number, h: number) => { renderer.setPixelRatio(1); renderer.setSize(w, h, false); pipe.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); };
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const wait = () => { gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); };

  /** Used by the check scripts to take pictures and measure speed. */
  const api = {
    loadMs: performance.now() - t0, steps,
    gpu: (() => { const e = gl.getExtension('WEBGL_debug_renderer_info'); return e ? String(gl.getParameter(e.UNMASKED_RENDERER_WEBGL)) : 'unknown'; })(),
    async shoot(o: { view: string; quality: 'live' | 'film'; colours?: number; width: number; height: number; samples?: number; tweak?: string }) {
      cancelAnimationFrame(raf);
      const s = SHOTS[o.view]!;
      resize(o.width, o.height);
      await api.time(s.time);
      pose(s, world, o.colours ?? 0);
      if (o.tweak) new Function('camera', 'world', 'pipe', 'THREE', o.tweak)(camera, world, pipe, THREE);
      return api.render(o, s.aperture, camera.position.distanceTo(new THREE.Vector3(...s.focusOn)), (k) => s.stage(world, k));
    },
    /** Draws the scene as it stands. */
    async render(o: { quality: 'live' | 'film'; samples?: number }, aperture = 0, focusDistance = 100, shutter?: (k: number) => void) {
      renderer.info.reset();
      const t = performance.now();
      if (o.quality === 'live') pipe.live(camera);
      else await pipe.film(camera, { samples: o.samples ?? 32, aperture, focusDistance, shutter });
      wait();
      return { ms: performance.now() - t, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, light: (() => { const r = pipe.readings(); return `brightness ${r.brightness.toFixed(3)}, corrected ${r.stops.toFixed(2)} stops`; })() };
    },
    planeTriangles: world.planes.map((p) => p.craft.triangles)[0],
    world, pipe, camera, renderer, resize, THREE, Sound, Radio, Bank, RadioPlayer, makeNoises,
    /** Changes the light only. */
    async time(name: TimeName) { await world.ready(name); setLight(name); },
    /** The finished film: its scenes, and somebody to play them. */
    film: {
      scenes: [...SCENES, HOT_AIR], seconds: filmSeconds(), player: () => new Player(world, pipe, camera, canvas, (name) => api.time(name)),
      /** The film with sound: its scenes, the radio, and where everything lies. A page can play one scene with the control panel, or any number of others. */
      long: LONG, talks: TALKS, lay, named: sceneNamed, trafficOf, findScene,
      async open(name: string, early = 0, ctx?: BaseAudioContext) {
        const s = sceneNamed(name); if (!hasPanel(s)) return api.film.player().open(s, early);
        const found = findScene(s); if (!found) throw new Error(`${name}: its moment never comes`);
        const sim = trafficOf(s), warmUp = Math.min(6, found.begins - early); while (sim.time < found.begins - early - warmUp - DT / 2) sim.step();
        for (const t of Object.keys(TIMES) as TimeName[]) if (t === s.time || s.panel.acts.some((a) => a.press?.toLowerCase() === t)) await world.ready(t);
        const play = live({ sim, time: s.time, ...s.panel, plane: () => sim.planes.find((p) => p.id === found.id) ?? null, ctx: ctx ?? new OfflineAudioContext(2, 48000, 48000), warmUp, early })!;
        return Object.assign(play, { frames: framesOf(s) });
      },
    },
    /** Starts traffic for pictures and speed checks; the caller moves time itself. */
    traffic(options: TrafficOptions) {
      const view = new TrafficView(world, new Traffic({ fleet: FLEET, ...options }));
      const cameras = new Cameras(camera, canvas, world.stage, view);
      world.setLineWeight(1.1);
      return { view, sim: view.sim, cameras };
    },
  };
  Object.assign(window, { demo: api });

  let raf = 0;
  if (q.has('capture')) { cover.remove(); Object.assign(api, { direct: live }); return; }
  label.textContent = 'Ready'; cover.style.setProperty('--done', '1');
  live();

  // ---------------------------------------------------------------- the live demo

  function live(by?: Direction): ReturnType<typeof directed> | null {
    const asked = q.get('time') as TimeName | null, wanted = q.get('view') as Mode | null;
    const sim = by?.sim ?? traffic ?? begin();
    const view = new TrafficView(world, sim), cameras = new Cameras(camera, canvas, world.stage, view);
    const $ = <T extends HTMLElement>(id: string) => document.querySelector<T>(id)!;
    let rate = 1, paused = false, waiting = false, names = true, time: TimeName = by?.time ?? (asked && asked in TIMES ? asked : 'day'), fading = 0;
    /** Seconds of film made so far, and what shows the time: the film, or the PC. */
    let film = by ? -by.early : 0; const recorder = by ? new Recorder(world, pipe, camera) : null, clock = () => (by ? film * 1000 : performance.now());

    // --- the old picture fades out over the new one
    const old = $<HTMLCanvasElement>('#old'), paper = old.getContext('2d')!;
    let fade = { from: -9, seconds: 1 };
    const dissolve = (seconds: number, part = 0.5) => {
      if (by) { old.width = canvas.width; old.height = canvas.height; paper.drawImage(canvas, 0, 0); fade = { from: film, seconds }; return; }
      old.width = Math.max(1, Math.round(canvas.width * part)); old.height = Math.max(1, Math.round(canvas.height * part));
      pipe.live(camera); paper.drawImage(canvas, 0, 0, old.width, old.height);
      old.style.transition = 'none'; old.style.opacity = '1'; fading = seconds;
    };
    let cuts = 0;
    cameras.onCut = (soft) => { if (soft && cuts++) dissolve(0.45); pipe.cut(); recorder?.cut(); };

    const light = async (name: TimeName) => {
      if (name === time && world.damp >= 0) return;
      time = name;
      await world.ready(name);
      if (time !== name) return; // the viewer has chosen another one meanwhile
      dissolve(1.1); setLight(name); pipe.cut();
    };

    // --- on a warm or busy PC the picture is drawn a little smaller and stretched, so that motion stays smooth. Many screens have more
    // pixels than the page has units (125% in the Windows display settings, for example); views that are drawn fast enough use them all
    let scale = 1, slow = 0, frames = 0;
    const sharpest = Math.max(1, Math.min(1.5, devicePixelRatio)), manages = new Map<string, { sharp: boolean; at: number }>();
    const fit = () => resize(Math.round(innerWidth * scale), Math.round(innerHeight * scale));
    const draw = (next: number) => { if (Math.abs(next - scale) > 0.01) { scale = next; fit(); } };
    /** What is known about the present view: can it be drawn with all pixels? It may be tried again after two minutes. */
    const known = () => { const m = manages.get(`${cameras.kind} ${time}`); return m && performance.now() - m.at < 120000 ? m.sharp : undefined; };
    const learn = (sharp: boolean) => manages.set(`${cameras.kind} ${time}`, { sharp, at: performance.now() });
    const adapt = (seconds: number) => {
      slow += seconds;
      if (++frames < 45) return;
      const mean = slow / frames;
      slow = frames = 0;
      if (scale > 1) { const good = mean < 1 / 40; learn(good); if (!good) draw(1); }
      else if (mean > 1 / 31) draw(Math.max(0.75, scale - 0.07));
      else if (scale < 1) { if (mean < 1 / 38) draw(Math.min(1, scale + 0.05)); }
      else if (sharpest > 1 && mean < 1 / 52 && known() !== false) draw(sharpest);
    };
    /** With another view the sharpness may change at once, because nobody can see the step then. */
    let seen = '';
    const adaptToView = () => { if (cameras.kind === seen || q.has('fixed')) return; seen = cameras.kind; slow = frames = 0; if (scale > 1 && known() !== true) draw(1); else if (scale === 1 && known()) draw(sharpest); };
    addEventListener('resize', () => { if (studio.busy) return; fit(); if (cameras.kind === 'sketch') cameras.set('sketch', null, false); });
    if (!by) fit();
    setLight(time); pipe.cut();

    // --- controls
    const nextLanding = () => {
      const p = sim.planes.filter((k) => k.phase === 'approach' && k.eta > 40).sort((m, n) => n.eta - m.eta)[0];
      if (p) { waiting = false; cameras.pilot(p); }
      return p;
    };
    const does: BarActions = {
      mode: (m) => { waiting = false; cameras.set(m); }, step: (w) => { waiting = false; cameras.step(w); }, time: (t) => { void light(t); },
      wind: (d) => sim.setWind(d), names: () => { names = !names; },
      rate: (r) => { if (r === 0) paused = !paused; else { rate = r; paused = false; } },
      arrival: () => sim.requestArrival(), departure: () => sim.requestDeparture(), hangar: () => sim.requestHangar(), wide: () => sim.requestWide(), max: () => sim.requestMax(), scenario: () => { menu.toggle(); told = 0; },
      photo: () => { void studio.photo(); }, film: () => studio.ask(),
      // a click on the button may be the very one that lets the page be heard
      sound: () => { if (waited) { waited = false; return; } sound.setOn(!sound.on); keep('sound', sound.on); }, radio: () => { if (!sound.on) { sound.setOn(true); sound.setRadio(true); } else sound.setRadio(!sound.radioOn); keep('sound', sound.on); keep('radio', sound.radioOn); },
    };

    // --- scenarios. Setting the stage can take some minutes of the airport's time, so they are worked out at once while the old picture stands still
    let jump: { until: () => boolean; left: number; then: () => void } | null = null;
    const leap = (until: () => boolean, limit: number, then: () => void) => { if (jump) return; dissolve(0.9); jump = { until, left: limit, then }; told = 0; };
    const leaping = () => {
      if (!jump) return false;
      const t = performance.now(); let there = false;
      do { there = jump.until() || view.skip(1, jump.until); jump.left--; } while (!there && jump.left > 0 && performance.now() - t < 30);
      if (there || jump.left <= 0) { const { then } = jump; jump = null; sound.radio.skip(); then(); pipe.cut(); return false; }
      return true;
    };
    const menu = new ScenarioMenu($('#scenes'), {
      play: (kind) => { waiting = false; paused = false; sim.play(kind); const c = sim.scenario; leap(() => !!c?.ready || !!c?.over, 900, () => { cuts = 0; cameras.set('auto', c?.star ?? null, false); }); },
      ahead: () => { const until = sim.scenario?.ahead(); if (until) leap(until, 700, () => { cuts = 0; cameras.set('auto', sim.scenario?.star ?? null, false); }); },
      endRush: () => sim.endRush(),
    });
    // --- sound. The browser allows it only after the first click or key
    const keep = (what: string, on: boolean) => { try { localStorage.setItem(what, on ? 'on' : 'off'); } catch { /* then it is on again next time */ } }, off = (what: string) => { try { return localStorage.getItem(what) === 'off'; } catch { return false; } };
    const sound = new Sound(sim, `${import.meta.env.BASE_URL}assets/`, by?.ctx); let waited = false;
    sound.setRadio(!off('radio')); if (off('sound')) sound.setOn(false); else sound.wake();
    for (const n of ['pointerdown', 'keydown'] as const) addEventListener(n, () => { waited = sound.blocked; if (waited) sound.wake(); }, { capture: true });
    for (const n of ['pointerup', 'keyup'] as const) addEventListener(n, () => setTimeout(() => { waited = false; }), { capture: true });
    const radioBox = $('#radio');
    sound.onSay = (s) => { radioBox.replaceChildren(); if (!s) return; const who = document.createElement('b'); who.textContent = s.from; who.className = s.voice.startsWith('pilot') ? 'pilot' : ''; radioBox.append(who, ` ${s.parts.map((p) => p.show).join(' ')}`); };
    const studio = new Studio({
      world, pipe, camera, canvas, view, cameras, resize, freeze: () => dissolve(0.6, 1),
      begin: () => { cancelAnimationFrame(raf); sound.hold(true); }, end: () => { fit(); if (cameras.kind === 'sketch') cameras.set('sketch', null, false); dissolve(0.6); pipe.cut(); last = performance.now(); raf = requestAnimationFrame(loop); },
    }, $('#studio'));
    document.addEventListener('visibilitychange', () => sound.hold(document.hidden || paused || studio.busy));
    addEventListener('beforeunload', (e) => { if (studio.busy) e.preventDefault(); });
    const bar = new Bar($('#bar'), does), tags = new Tags($('#tags'), RUSH_PLANES, (p) => cameras.set('follow', p));
    $('#bar').hidden = false;
    new ResizeObserver(() => document.body.style.setProperty('--bar', `${$('#bar').offsetHeight}px`)).observe($('#bar'));
    const landing = () => { const p = cameras.kind === 'pilot' ? cameras.plane : null; return p?.phase === 'approach' ? p : null; };
    const ORDER = Object.keys(TIMES) as TimeName[], MODES: Mode[] = ['auto', 'sketch', 'air', 'tower', 'runway', 'gate', 'follow', 'pilot', 'wing', 'crew'];
    const KEYS: Record<string, () => void> = {
      l: () => { if (!nextLanding()) { waiting = true; sim.requestArrival(); } }, f: () => { const l = cameras.worth(), i = l.indexOf(cameras.plane!); if (l.length) cameras.follow(l[(i + 1) % l.length]!); }, p: () => does.mode(cameras.mode === 'pilot' ? 'follow' : 'pilot'),
      w: () => does.wind(-(sim.turningTo ?? sim.dir) as Dir), a: does.arrival, d: does.departure, h: does.hangar, b: does.wide, x: does.max, e: does.scenario, n: does.names, s: () => does.time(ORDER[(ORDER.indexOf(time) + 1) % ORDER.length]!),
      t: () => does.rate(rate === 1 ? 2 : rate === 2 ? 4 : 1), ' ': () => does.rate(0), arrowleft: () => does.step(-1), arrowright: () => does.step(1), c: () => { hidden = !hidden; stir(); }, o: does.photo, r: does.film, m: does.sound, v: does.radio,
    };
    addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key === 'Escape') { if (menu.open) menu.toggle(false); else studio.escape(); return; }
      if (studio.busy || jump) return;
      if (menu.key(e.key)) { e.preventDefault(); return; }
      const key = e.key.toLowerCase(), m = /^\d$/.test(e.key) ? MODES[(Number(e.key) + 9) % 10] : undefined, q = landing();
      if ((key === 'arrowup' || key === 'arrowdown') && q) { q.nudge = key === 'arrowup' ? 1 : -1; e.preventDefault(); return; }
      const run = m ? () => does.mode(m) : KEYS[key];
      if (!run || (key === ' ' && document.activeElement instanceof HTMLButtonElement && document.activeElement !== document.body)) return;
      e.preventDefault(); waiting = false; run(); told = 0;
    });
    const letGo = () => { for (const p of sim.planes) p.nudge = 0; };
    addEventListener('keyup', (e) => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') letGo(); });
    addEventListener('blur', letGo);
    // a click on an aircraft follows it; a drag turns the camera
    let from: [number, number] | null = null;
    canvas.addEventListener('pointerdown', (e) => { from = [e.clientX, e.clientY]; menu.toggle(false); });
    canvas.addEventListener('pointerup', (e) => { if (from && e.button === 0 && Math.hypot(e.clientX - from[0], e.clientY - from[1]) < 5) { const p = planeAt(e.clientX, e.clientY, sim.planes, camera, (k) => view.where(k), innerWidth, innerHeight); if (p && p !== cameras.plane) cameras.set('follow', p); } from = null; });
    // the bar leaves the picture when the mouse rests
    let stirred = by?.quiet ? -Infinity : clock(), hidden = false, told = by ? -Infinity : 0;
    const stir = () => { stirred = clock(); };
    for (const n of ['pointermove', 'pointerdown', 'wheel', 'touchstart']) addEventListener(n, stir, { passive: true });
    $('#bar').addEventListener('focusin', stir);
    $('#bar').addEventListener('click', () => { told = 0; }); // show the new state at once

    // --- the texts
    const cardBox = $('#card'), title = cardBox.querySelector('h1')!, what = cardBox.querySelector('.what')!, [speed, height] = cardBox.querySelectorAll('.numbers span'), papi = $('#papi'), lamps = papi.querySelectorAll('i'), word = papi.querySelector('span')!, newsBox = $('#news');
    const put = (el: Element, t: string) => { if (el.textContent !== t) el.textContent = t; };
    const tell = () => {
      const p = cameras.kind === 'sketch' || cameras.kind === 'air' || cameras.kind === 'fixed' || cameras.kind === 'crew' || cameras.kind === 'rescue' ? null : cameras.plane, there = p && p.phase !== 'gone';
      cardBox.hidden = !there;
      if (there) {
        const c = card(sim, p); cardBox.style.setProperty('--airline', BRAND[c.airline]);
        const head = `${c.name} ${c.flight.slice(2)}`; if (title.dataset.t !== head + c.type) { title.dataset.t = head + c.type; title.textContent = head; const s = document.createElement('span'); s.textContent = `  ${c.type}`; title.append(s); }
        put(what, c.text); put(speed!, c.speed); put(height!, c.height);
      }
      const lines = news(sim);
      if (cameras.kind === 'crew') lines.push(teams(sim));
      if (waiting) lines.unshift('Waiting for the next landing');
      if (paused) lines.unshift('Paused');
      if (sound.blocked) lines.unshift('Click once to hear the airport');
      if (landing() && landing()!.eta > 20) lines.push('Hold ↑ or ↓ to fly higher or lower, and watch the lights change');
      put(newsBox, lines.join('. '));
      const chosen = cameras.plane && cameras.plane.phase !== 'gone' ? `${cameras.plane.flight}  ${cameras.plane.spec.name.replace(/^(Airbus|Boeing) /, '')}` : 'None';
      bar.show({ mode: cameras.mode, time, dir: sim.dir, turning: sim.turningTo !== null, rate, paused, names, sound: sound.on, soundWaits: sound.blocked, radio: sound.radioOn, wantHangar: sim.wantHangar, wantMax: sim.wantMax !== null, wantWide: sim.wantWide, wideHere: sim.planes.some((k) => k.spec.wide && k.phase !== 'gone'), scenario: sim.scenario !== null, setting: !!jump || (!!sim.scenario && !sim.scenario.ready) }, chosen);
      menu.show({ kind: sim.scenario?.kind ?? null, setting: !!sim.scenario && !sim.scenario.ready, ahead: !!sim.scenario?.ahead() });
      document.body.classList.toggle('idle', hidden || (clock() - stirred > 4200 && !bar.busy && !menu.open));
    };

    /** The texts and names that belong to the picture. */
    const write = (now: number) => {
      if (now - told > 200) { told = now; tell(); }
      // the same lamps the pilot sees, as the left-hand row shows them: the outer units turn white first
      const whites = landing()?.whites ?? null;
      papi.hidden = whites === null;
      if (whites !== null) { lamps.forEach((l, i) => l.classList.toggle('white', i < whites)); put(word, PAPI_WORDS[whites]!); }
      tags.update(names && (cameras.kind === 'sketch' || cameras.kind === 'air' || cameras.kind === 'tower'), sim.planes, camera, (p) => view.where(p), innerWidth, innerHeight);
    };
    const paint = () => world.setLineWeight(cameras.kind === 'sketch' ? 2.6 : cameras.kind === 'air' ? 1.4 : 1.1, cameras.kind === 'sketch');
    if (by) return directed(by, recorder!);

    if (wanted && MODES.includes(wanted)) cameras.set(wanted, null, false); else cameras.set('auto', null, false);
    let last = performance.now(), shown = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (++shown === 3) { steps.push(['Live', Math.round(performance.now())]); cover.classList.add('gone'); setTimeout(() => cover.remove(), 1200); } // two pictures are on the screen
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (leaping()) { if (now - told > 200) { told = now; tell(); } sound.hold(true); return; }
      if (!q.has('fixed')) adapt(dt);
      view.rate = paused ? 0 : rate; cameras.director.rate = rate;
      view.update(dt);
      world.update(dt * view.rate);
      paint();
      if (waiting) nextLanding();
      cameras.update(dt); adaptToView();
      sound.hold(paused); camera.updateMatrixWorld(); sound.update({ camera, kind: cameras.kind, plane: cameras.plane, time, where: (p) => view.where(p) });
      write(now);
      world.paintMore();
      renderer.info.reset();
      pipe.live(camera);
      if (fading) { old.style.transition = `opacity ${fading}s ease-out`; old.style.opacity = '0'; fading = 0; }
    };
    raf = requestAnimationFrame(loop);
    // the other skies follow once the picture runs, one after the other
    setTimeout(async () => { for (const t of ORDER) await world.ready(t).catch(() => {}); }, 2500);
    Object.assign(api, { live: { sim, view, cameras, light, studio, sound, get time() { return time; } } });
    return null;

    /** For the film: the same page, but every picture is asked for, and time stands still in between. */
    function directed({ mode, plane, angle = 0, acts, warmUp }: Direction, recorder: Recorder) {
      for (let n = Math.round(warmUp / DT); n > 0; n--) { view.tick(); world.update(DT); }
      const hand = new Hand(acts), star = plane(); for (let i = 0; i <= angle; i++) cameras.set(mode, star, false); cameras.update(0.001); paint(); write(film * 1000);
      const move = (dt: number) => { if (waiting) nextLanding(); cameras.update(dt); };
      const before = async () => {
        film += 1 / FPS; hand.act(film); await new Promise((ok) => setTimeout(ok)); // what was pressed takes effect
        if (jump) return false; // while the stage of a scenario is being set, the picture stands still
        for (let n = 2 * (rate - 1); n > 0; n--) { view.tick(); world.update(DT); } // at 2x and 4x more time passes from picture to picture
        return true;
      };
      const after = () => { paint(); world.paintMore(); camera.updateMatrixWorld(); write(film * 1000); };
      return {
        sim, view, cameras, camera, sound, hand, radioBox, old,
        get t() { return film; },
        /** How much of the old picture still lies over the new one, from 1 to 0. */
        get over() { const k = (film - fade.from) / fade.seconds; return k >= 1 ? 0 : (1 - Math.max(0, k)) ** 2; },
        async frame(samples: number) { if (await before()) await recorder.frame(view, move, () => studio.lens(), samples); after(); },
        async skip() { if (await before()) { recorder.step(view, move); world.update(DT); } after(); },
        hear() { sound.update({ camera, kind: cameras.kind, plane: cameras.plane, time, where: (p) => view.where(p) }); },
      };
    }
  }
}

start().catch((e: unknown) => { label.textContent = `Could not start: ${e instanceof Error ? e.message : String(e)}`; console.error(e); });
