// Records simulated traffic for the review page, with positions fitted onto Nathan's hand-drawn lines.
// The demo's airport is a straightened version of the drawing, so points are matched by hand and everything between
// them is bent smoothly (a thin-plate spline). node scripts/record-traffic.mjs  ->  review/step3/traffic.js
import path from 'node:path';
import { writeFile } from 'node:fs/promises';
import { createServer } from 'vite';

// [demo X, demo Z, drawing x, drawing y]
const MATCH = `
-1273 0 112 742|-1256 -120 118 660|-1178 0 215 745|-1120 -249 240 578|-1230 -225 135 600|-1024 0 305 745
-869 -249 405 590|-869 -88 410 690|-791 0 440 757|-705 0 525 764|-519 -249 672 592|-519 -88 668 690|-441 0 700 787|-405 0 742 797
-333 -249 808 588|-333 -411 800 446|-333 -330 806 520|-600 -411 632 446|-674 -330 570 505|-748 -249 505 572|-532 -411 680 437|-430 -411 745 438
61 -411 1103 469|200 -411 1215 474|338 -411 1322 480|476 -411 1420 490|613 -411 1520 498|745 -411 1600 504|815 -330 1650 575|815 -249 1672 645
-150 -249 960 596|20 -249 1070 590|141 -249 1152 592|333 -249 1302 605|520 -249 1455 625|718 -249 1605 650|930 -249 1780 668|1020 -220 1838 690|1051 -120 1850 745|1020 -10 1808 835|940 0 1760 838
141 -88 1147 690|141 0 1152 775|141 88 1158 865|141 195 1162 915|141 343 1176 1000|141 431 1180 1092|141 519 1182 1190|141 620 1180 1260|141 714 1172 1306|141 855 1168 1392|60 943 1060 1458|223 943 1325 1480
333 -88 1310 720|333 0 1312 788|333 88 1302 850|333 195 1310 920|718 -88 1605 740|640 0 1530 822|0 0 1040 768|480 0 1420 805
40 431 1050 1098|-90 400 970 1050|-60 310 1000 985|-6 195 1055 908|-140 431 930 1077|-238 431 862 1084|-338 400 806 1040|-315 313 836 965|-262 215 872 912|-150 195 955 905|230 195 1240 925
-520 431 725 1093|-660 431 590 1078|-735 431 488 1062|-826 343 455 1000|-810 200 440 915|-1000 182 300 908|-1235 200 112 920|-1262 343 100 1010|-1184 431 160 1068|-1327 431 78 1060|600 431 1500 1108|300 431 1300 1098
915 431 1735 1117|1051 431 1836 1115|1300 431 2030 1115|1051 88 1826 915|1051 195 1834 970|1051 343 1830 1052|1051 519 1838 1200|1051 620 1822 1280|1051 760 1815 1350|1051 855 1829 1412|1010 935 1815 1496|950 943 1757 1503
649 943 1515 1463|760 920 1610 1440|864 825 1690 1378|975 730 1765 1312|0 714 1080 1308|-200 714 905 1313|-480 714 700 1300|-760 714 493 1292|-1040 714 285 1296|-1150 740 200 1318|-1165 855 195 1388|-1087 943 255 1458
-1300 943 92 1452|-800 943 460 1462|-500 943 690 1465|-200 943 900 1462|440 943 1400 1475|1300 943 2030 1505|1300 0 2015 882|1091 0 1870 850
-532 -676 662 203|-532 -540 662 322|-370 -676 768 197|-370 -540 790 330|61 -650 1100 212|61 -530 1102 340|200 -650 1212 252|200 -530 1215 360|338 -650 1312 270|338 -530 1318 375|476 -650 1400 282|476 -530 1412 385|613 -650 1505 292|613 -530 1512 395
-1006 -249 320 583|-1006 -330 290 540|-1000 -500 268 455|-968 -563 288 420|-914 -617 340 352|-1052 -300 262 552|-1100 -360 236 505|-1127 -422 214 455|-1127 -529 186 385
74 -330 1107 538|354 -330 1325 548|-1900 0 -350 725|-1900 431 -355 1045|-1900 943 -350 1445|1900 0 2460 935|1900 431 2475 1135|1900 943 2475 1520`.trim().split(/[|\n]/).map((l) => l.trim().split(/\s+/).map(Number));

const U = (r2) => (r2 < 1e-9 ? 0 : r2 * Math.log(r2));
function spline(points, column) {
  const n = points.length, S = 1000, P = points.map((p) => [p[0] / S, p[1] / S]), stiff = 0.0006; // a little slack, because hand-read points are not exact
  const A = Array.from({ length: n + 3 }, () => new Float64Array(n + 4));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) A[i][j] = U((P[i][0] - P[j][0]) ** 2 + (P[i][1] - P[j][1]) ** 2) + (i === j ? stiff : 0);
    A[i][n] = A[n][i] = 1; A[i][n + 1] = A[n + 1][i] = P[i][0]; A[i][n + 2] = A[n + 2][i] = P[i][1]; A[i][n + 3] = points[i][column];
  }
  for (let c = 0; c < n + 3; c++) {
    let b = c; for (let r = c + 1; r < n + 3; r++) if (Math.abs(A[r][c]) > Math.abs(A[b][c])) b = r;
    [A[c], A[b]] = [A[b], A[c]];
    for (let r = 0; r < n + 3; r++) { if (r === c) continue; const f = A[r][c] / A[c][c]; if (f) for (let k = c; k < n + 4; k++) A[r][k] -= f * A[c][k]; }
  }
  const w = A.map((row, i) => row[n + 3] / row[i]);
  return (x, z) => { const a = x / S, b = z / S; let v = w[n] + w[n + 1] * a + w[n + 2] * b; for (let i = 0; i < n; i++) v += w[i] * U((a - P[i][0]) ** 2 + (b - P[i][1]) ** 2); return v; };
}
const toX = spline(MATCH, 2), toY = spline(MATCH, 3);

const root = path.resolve(import.meta.dirname, '..');
const server = await createServer({ root, server: { middlewareMode: true, watch: null }, appType: 'custom', logLevel: 'error' });
const { FLEET, Traffic } = await server.ssrLoadModule('/src/sim/traffic.ts');
const { doing } = await server.ssrLoadModule('/src/ui/info.ts');
const MINUTES = 16, EVERY = 1;
const out = {};
for (const [name, dir, seed] of [['right', 1, 4], ['left', -1, 5]]) {
  const sim = new Traffic({ seed, dir, maxPlanes: 8, fleet: FLEET });
  sim.advance(200);
  sim.requestHangar(); // so that the hangars are part of the story
  sim.advance(100);
  const words = [], frames = [];
  for (let t = 0; t < MINUTES * 60; t += EVERY) {
    frames.push(sim.planes.filter((p) => Math.abs(p.x) < 1750).map((p) => {
      const c = Math.cos(p.heading), s = Math.sin(p.heading), mid = p.spec.wheelbase * 0.4;
      const x = toX(p.x + c * mid, p.z + s * mid), y = toY(p.x + c * mid, p.z + s * mid);
      const a = Math.atan2(toY(p.x + c * 60, p.z + s * 60) - toY(p.x - c * 60, p.z - s * 60), toX(p.x + c * 60, p.z + s * 60) - toX(p.x - c * 60, p.z - s * 60));
      const text = `${p.flight} ${doing(p)}`;
      let w = words.indexOf(text); if (w < 0) w = words.push(text) - 1;
      const colour = ['american', 'united', 'delta', 'fedex', 'ups'].indexOf(p.livery);
      return [p.id, Math.round(x * 10) / 10, Math.round(y * 10) / 10, Math.round(a * 1000) / 1000, Math.round(p.y), w, colour, Math.round(p.spec.length / 1.25)];
    }));
    sim.advance(EVERY);
  }
  out[name] = { words, frames };
}
const file = path.join(root, 'review/step3/traffic.js');
await writeFile(file, `window.TRAFFIC = ${JSON.stringify(out)};\n`);
await server.close();
const off = MATCH.map((m) => Math.hypot(toX(m[0], m[1]) - m[2], toY(m[0], m[1]) - m[3]));
console.log(`${out.right.frames.length} seconds each way; matched points are off by ${(off.reduce((a, b) => a + b, 0) / off.length).toFixed(1)} px on average, ${Math.max(...off).toFixed(0)} at most`);
