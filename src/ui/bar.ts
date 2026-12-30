import type { Mode } from '../view/cameras';
import type { TimeName } from '../world/atmosphere';
import type { Dir } from '../sim/routes';

/** The control bar. It only reports what was pressed and shows the state it is told; main.ts does the work. */
export interface BarState { mode: Mode; time: TimeName; dir: Dir; /** The wind has turned, but traffic has not yet. */ turning: boolean; rate: number; paused: boolean; names: boolean; sound: boolean; /** The browser still waits for a click. */ soundWaits: boolean; radio: boolean; wantHangar: boolean; wantMax: boolean; wantWide: boolean; /** A special event is running, or being set up. */ scenario: boolean; setting: boolean }
export interface BarActions {
  mode(m: Mode): void; step(way: 1 | -1): void; time(t: TimeName): void; wind(d: Dir): void; rate(r: number): void; names(): void; sound(): void; radio(): void;
  arrival(): void; departure(): void; hangar(): void; wide(): void; max(): void; scenario(): void;
  photo(): void; film(): void;
}

const icon = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ICONS: Record<string, string> = {
  auto: '<path d="M4 7h11v10H4zM15 11l5-3v8l-5-3z"/><path d="M7.5 9.5v5l3.8-2.5z" fill="currentColor" stroke="none"/>',
  sketch: '<path d="M4 6l5-2 6 2 5-2v14l-5 2-6-2-5 2zM9 4v14M15 6v14"/>',
  air: '<path d="M2 17c4-5 8-5 10-5s6 0 10 5"/><path d="M12 12V5M8.5 8.5L12 5l3.5 3.5"/>',
  tower: '<path d="M9 21l1-9h4l1 9M7 6h10l-1.6 6H8.600zM12 6V3"/>',
  runway: '<path d="M8 3L4 21M16 3l4 18M12 4v3M12 10v3M12 16v4"/>',
  gate: '<path d="M3 20V8l9-4 9 4v12M8 20v-8h8v8"/>',
  follow: '<path d="M12 3c1 0 1.500 1.500 1.500 3.500V9l7 4.500v2L13.500 13.500V18l2 1.500V21L12 20l-3.500 1v-1.500l2-1.500v-4.500L3.500 15.500v-2l7-4.500V6.500C10.500 4.500 11 3 12 3z"/>',
  pilot: '<path d="M3 13c1-5 5-8 9-8s8 3 9 8l-3 5H6zM12 5v8M4 13h16"/>',
  wing: '<rect x="6" y="3" width="12" height="18" rx="6"/><path d="M6.500 15L18 10.500"/>',
  crew: '<path d="M7 12V9.500a5 5 0 0 1 10 0V12M5.500 12h13M10.500 4.800V9M13.500 4.800V9"/><path d="M8 12v1.500a4 4 0 0 0 8 0V12M5 21c.6-2.600 3-4 7-4s6.400 1.400 7 4"/>',
  scenario: '<path d="M4 9.500h16V20H4zM4 9.500l1-4.600 15.400 1.300-.4 3.300M8.600 5.200l-1.400 4.300M13.200 5.600l-1.400 4.300M17.600 6l-1.300 3.900"/>',
  day: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2.500M12 18.500V21M3 12h2.500M18.500 12H21M5.600 5.600l1.800 1.800M16.600 16.600l1.800 1.800M18.400 5.600l-1.800 1.800M7.400 16.600l-1.800 1.800"/>',
  sunset: '<path d="M7 16a5 5 0 0 1 10 0M3 16h18M6 20h12M12 5v3M5 9l1.700 1.700M19 9l-1.700 1.700"/>',
  dusk: '<path d="M3 15h18M6 19h12M9 11.500a4 4 0 0 0 6 0"/><circle cx="17.500" cy="6" r=".8" fill="currentColor"/><circle cx="6.500" cy="7" r=".8" fill="currentColor"/>',
  night: '<path d="M19.500 14.500A8 8 0 0 1 9.500 4.500a8 8 0 1 0 10 10z"/>',
  arrival: '<path d="M3 20h18M4 9l3 .8 2 2.700 4 1.100-2.500-6.100 2.200.6 4.800 6.800 3 .8c1.500.4 1.800 2.300-.2 2.100L6.500 13.500z"/>',
  departure: '<path d="M3 20h18M3.500 12l2-.5 2.800 1.700 4-1-5-4.300 2.200-.6 7.400 3.200 3-.8c1.500-.4 2.700 1.100.9 1.900L6.500 16.500z"/>',
  hangar: '<path d="M3 20v-9c3-4 6-6 9-6s6 2 9 6v9M7 20v-7h10v7M7 16.500h10"/>',
  left: '<path d="M21 12H4M10 6l-6 6 6 6"/>',
  right: '<path d="M3 12h17M14 6l6 6-6 6"/>',
  photo: '<path d="M3 8h4l1.500-2.500h7L17 8h4v11H3z"/><circle cx="12" cy="13" r="3.500"/>',
  film: '<path d="M4 5h16v14H4zM8 5v14M16 5v14M4 9.700h4M4 14.300h4M16 9.700h4M16 14.300h4"/>',
  names: '<path d="M4 5h16v10h-9l-4 4v-4H4zM8 9h8M8 12h5"/>',
  sound: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500z"/><path d="M15 9a4.200 4.200 0 0 1 0 6M17.500 6.500a7.800 7.800 0 0 1 0 11"/>',
  radio: '<path d="M5 14v-2a7 7 0 0 1 14 0v2"/><path d="M5 13.500h2.500v5H6a1.500 1.500 0 0 1-1.500-1.500v-3zM19 13.500h-2.500v5H18a1.500 1.500 0 0 0 1.500-1.500v-3zM17 18.500c0 1.500-1.500 2-3.500 2"/>',
};
const CAMERAS: readonly [Mode, string, string][] = [
  ['auto', 'Auto', 'The camera finds the best view by itself'], ['sketch', 'Map', 'Straight down, like Nathan’s drawing. Drag to move, wheel to zoom'], ['air', 'Air', 'The whole airport from the air. Drag to turn, right button to move, wheel to zoom'],
  ['tower', 'Tower', 'From the gallery of the control tower'], ['runway', 'Runway', 'Beside the runway, for the next landing or take-off'], ['gate', 'Gate', 'At a gate, cargo stand or hangar'],
  ['follow', 'Follow', 'Alongside the aircraft. Drag to turn round it'], ['pilot', 'Pilot', 'From the pilot’s seat. Wheel zooms in on the PAPI lights'], ['wing', 'Window', 'Out of a passenger’s window'], ['crew', 'Crew', 'At the ground crew station, where the teams set out for the stands'],
];
const TIMES: readonly [TimeName, string][] = [['day', 'Day'], ['sunset', 'Sunset'], ['dusk', 'Dusk'], ['night', 'Night']];

export class Bar {
  private readonly all: HTMLButtonElement[] = [];
  private readonly marks: ((s: BarState) => void)[] = [];
  readonly title: HTMLElement;
  constructor(private readonly root: HTMLElement, on: BarActions) {
    const button = (label: string, tip: string, key: string, run: () => void, art = '', extra = '') => {
      const b = document.createElement('button'); b.type = 'button'; b.title = key ? `${tip} (key ${key})` : tip; b.setAttribute('aria-label', label); b.className = extra;
      b.innerHTML = `${art ? icon(ICONS[art]!) : ''}${extra.includes('plain') ? '' : `<span>${label}</span>`}`;
      // a pressed button must not keep the keyboard, or Space would press it again
      b.addEventListener('click', () => { run(); b.blur(); });
      this.all.push(b);
      return b;
    };
    const group = (name: string, ...items: HTMLElement[]) => { const g = document.createElement('div'); g.className = 'group'; g.setAttribute('role', 'group'); g.setAttribute('aria-label', name); const h = document.createElement('small'); h.textContent = name; const r = document.createElement('div'); r.append(...items); g.append(h, r); return g; };
    const row = (...items: HTMLElement[]) => { const r = document.createElement('div'); r.className = 'row'; r.append(...items); root.append(r); };
    const press = (b: HTMLButtonElement, is: (s: BarState) => boolean, wait?: (s: BarState) => boolean) => { this.marks.push((s) => { b.setAttribute('aria-pressed', String(is(s))); b.classList.toggle('wait', !!wait?.(s)); }); return b; };

    this.title = document.createElement('output'); this.title.className = 'plane';
    row(
      group('Camera', ...CAMERAS.map(([m, label, tip], i) => press(button(label, `${tip}. Press again for another angle`.replace(/^(The camera finds.*|Straight.*)\. Press again for another angle$/, '$1'), String((i + 1) % 10), () => on.mode(m), m), (s) => s.mode === m))),
      group('Aircraft', button('Previous aircraft', 'Previous aircraft', '←', () => on.step(-1), '', 'plain arrow back'), this.title, button('Next aircraft', 'Next aircraft', '→', () => on.step(1), '', 'plain arrow')),
      group('Save', button('Photo', 'A large photo in full quality, saved in Downloads', 'O', on.photo, 'photo'), button('Film', 'A film in full quality of what this camera sees, saved in Downloads', 'R', on.film, 'film')),
    );
    const speed = (label: string, r: number, tip: string, key = 'T') => press(button(label, tip, key, () => on.rate(r)), (s) => (r === 0 ? s.paused : !s.paused && s.rate === r));
    row(
      group('Call', button('Landing', 'Another aircraft comes in to land', 'A', on.arrival, 'arrival'), button('Take-off', 'The next aircraft leaves its gate', 'D', on.departure, 'departure'),
        press(button('Hangar', 'The next aircraft that can goes to a hangar', 'H', on.hangar, 'hangar'), () => false, (s) => s.wantHangar), press(button('MAX', 'A Boeing 737 MAX: the 7, the 8 and the 9 in turn', 'X', on.max), () => false, (s) => s.wantMax), press(button('Widebody', 'A large long-haul aircraft: Cathay Pacific’s 777, American’s 787, United’s 777 and American’s 777 in turn', 'B', on.wide), () => false, (s) => s.wantWide)),
      group('Scenario', press(button('Scenario', 'A go-around, a bird strike, or the rush hour', 'E', on.scenario, 'scenario'), (s) => s.scenario && !s.setting, (s) => s.setting)),
      group('Traffic runs', press(button('To the left', 'The wind turns, and traffic runs from right to left', 'W', () => on.wind(-1), 'left', 'plain'), (s) => s.dir === -1, (s) => s.turning && s.dir === 1), press(button('To the right', 'The wind turns, and traffic runs from left to right', 'W', () => on.wind(1), 'right', 'plain'), (s) => s.dir === 1, (s) => s.turning && s.dir === -1)),
      group('Light', ...TIMES.map(([t, label]) => press(button(label, `${label} light`, 'S', () => on.time(t), t), (s) => s.time === t))),
      group('Speed', speed('Pause', 0, 'Pause', 'Space'), speed('1×', 1, 'Real speed'), speed('2×', 2, 'Twice as fast'), speed('4×', 4, 'Four times as fast')),
      group('Show', press(button('Names', 'Names of the aircraft in the picture', 'N', on.names, 'names'), (s) => s.names)),
      group('Hear', press(button('Sound', 'Everything that can be heard', 'M', on.sound, 'sound'), (s) => s.sound, (s) => s.soundWaits), press(button('Radio', 'Tower, ground and pilots on the radio', 'V', on.radio, 'radio'), (s) => s.sound && s.radio)),
    );
  }
  show(s: BarState, plane: string) { for (const m of this.marks) m(s); if (this.title.textContent !== plane) this.title.textContent = plane; }
  /** The mouse or the keyboard is in the bar. */
  get busy() { return this.root.matches(':hover') || this.root.contains(document.activeElement); }
}
