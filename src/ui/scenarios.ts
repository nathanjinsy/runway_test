import type { ScenarioKind } from '../sim/scenario';

/** The menu of special events, opened with the button "Scenario". It only reports what was pressed; main.ts does the work. */
export interface ScenarioActions { play(kind: ScenarioKind): void; ahead(): void; endRush(): void }
export interface ScenarioState { kind: ScenarioKind | null; /** The stage is still being set. */ setting: boolean; /** There is a next moment to skip to. */ ahead: boolean }

export const SCENARIOS: readonly (readonly [ScenarioKind, string, string])[] = [
  ['go-around', 'Go-around', 'The runway is not free. The pilots climb away, fly a circuit and land at the second try.'],
  ['bird-strike', 'Bird strike', 'Geese hit an engine just after take-off. The aircraft comes back, and the fire trucks are waiting.'],
  ['rush-hour', 'Rush hour', 'Up to twelve aircraft at once, and queues at the runways.'],
];

export class ScenarioMenu {
  private state: ScenarioState = { kind: null, setting: false, ahead: false }; private shown = '';
  constructor(private readonly root: HTMLElement, private readonly on: ScenarioActions) {}
  get open() { return !this.root.hidden; }
  toggle(open = !this.open) { this.root.hidden = !open; document.body.classList.toggle('menu', open); if (open) { this.shown = ''; this.show(this.state); } }
  /** Keys 1 to 3 while the menu is open. Returns whether the key meant something here. */
  key(k: string): boolean {
    if (!this.open) return false;
    const n = Number(k); if (!(n >= 1 && n <= 9)) return false;
    this.root.querySelectorAll('button')[n - 1]?.click(); return true;
  }
  show(s: ScenarioState) {
    this.state = s; if (!this.open) return;
    const now = JSON.stringify(s); if (now === this.shown) return; this.shown = now;
    const make = <K extends keyof HTMLElementTagNameMap>(tag: K, text: string, cls = '') => { const e = document.createElement(tag); e.textContent = text; e.className = cls; return e; };
    const button = (title: string, text: string, run: () => void) => { const b = make('button', ''); b.type = 'button'; b.append(make('b', title), ...(text ? [make('span', text)] : [])); b.addEventListener('click', () => { this.toggle(false); run(); }); return b; };
    const name = SCENARIOS.find(([k]) => k === s.kind)?.[1];
    if (!s.kind) this.root.replaceChildren(make('p', 'Scenario', 'head'), ...SCENARIOS.map(([k, title, text]) => button(title, text, () => this.on.play(k))));
    else if (s.kind === 'rush-hour') this.root.replaceChildren(make('p', name!, 'head'), button('End the rush hour', 'Whoever is here finishes, and then it is quiet again.', this.on.endRush));
    else this.root.replaceChildren(make('p', name!, 'head'), ...(s.ahead ? [button('Skip ahead', 'To the next important moment.', this.on.ahead)] : [make('p', s.setting ? 'One moment, the scene is being set.' : 'Another scenario can start when this one is over.', 'note')]));
  }
}
