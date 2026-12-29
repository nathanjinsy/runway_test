import { expect, test } from 'vitest';
import { FLEET, Traffic } from '../src/sim/traffic';
import { card, doing, news, teams } from '../src/ui/info';

test('every aircraft can be described at every moment, in both directions', () => {
  const said = new Set<string>();
  for (const dir of [1, -1] as const) {
    const t = new Traffic({ seed: 71, dir, maxPlanes: 8, fleet: FLEET, windEvery: 1500 });
    for (let s = 0; s < 5400; s++) {
      if (s === 600) t.requestHangar();
      t.advance(1);
      for (const p of t.planes) { const text = doing(p, t.crews.find((c) => c.stand === p.stand)); expect(text).toBeTruthy(); expect(text, `${p.phase} ${p.way}`).not.toMatch(/undefined|null|NaN/); said.add(text.replace(/\d+[LCR]?/g, '#')); }
      if (s % 5 === 0) expect(JSON.stringify([teams(t), news(t), ...t.planes.map((p) => card(t, p))])).not.toMatch(/undefined|null|NaN/);
    }
  }
  expect([...said].some((x) => x.includes('towed into hangar'))).toBe(true);
  for (const words of ['waiting for the tug', 'on its way to the door', 'being unloaded', 'clearing the stand']) expect([...said].some((x) => x.includes(words)), words).toBe(true);
}, 300000);
