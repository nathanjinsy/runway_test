import * as THREE from 'three';
import { atmospheric } from './atmosphere';
import { block, merge, mergeStatic, range, rod, surface, type V3 } from '../aircraft/shape';
import { BUILDINGS, FIRE_BAYS, TOWER, type Building } from '../sim/layout';
import { DOOR } from './rescue';
import { cladding, indoor, noiseMap, roomGlass, solid } from './facades';
import { Shape, bar, box, glowAt } from './parts';
import { Signs } from './signs';
import { landside, mesh, terminal } from './terminal';
import { crewStation } from './yard';

export interface Buildings { group: THREE.Group; signs: Signs; /** Coloured solids that stay where they are; more may be added until `finish`. */ solids: Shape; finish(): void; setIndoor(k: number): void }

const std = (color: THREE.ColorRepresentation, roughness: number, metalness = 0, extra: THREE.MeshStandardMaterialParameters = {}) =>
  atmospheric(new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra }), undefined, 'plain');
const PAINT = { rough: 0.45, metal: 0.1 }, METAL = { rough: 0.42, metal: 0.6 }, MATT = { rough: 0.85 }, PANE = { rough: 0.05 };
const WHITE = '#e9e9e6', DARK = '#26292d', STEEL = '#a9aeb2', WARM = '#ffdda8';
const SOUTH = Math.PI / 2;

/** The cargo hall, shared by FedEx (left) and UPS (right). Aircraft side to the south, lorry docks to the north. */
function cargo(b: Building, s: Shape, signs: Signs): THREE.Group {
  const g = new THREE.Group(), hw = b.w / 2, hd = b.d / 2, front = b.z + hd, back = b.z - hd, X = (x: number) => b.x + x;
  const walls = [cladding('#e7e8ea', 1.05, 0.2, 0.5, 0.3), cladding('#d9d6cf', 1.05, 0.2, 0.5, 0.3)], roof = cladding('#cfd2d3', 0.75, 0.08, 0.45, 0.35, 26);
  for (const k of [0, 1]) g.add(mesh(block((k - 0.5) * hw, b.h / 2, 0, hw, b.h, b.d), walls[k]!));
  g.add(mesh(block(0, b.h + 0.25, 0, b.w + 0.6, 0.5, b.d + 0.6), roof));
  g.position.set(b.x, 0, b.z);
  // coloured band, parapet and gutter
  for (const [k, c1, c2] of [[0, '#4d148c', '#ff6200'], [1, '#351c15', '#ffb500']] as const) {
    const cx = X((k - 0.5) * hw);
    s.add(box(cx, b.h - 1.1, b.z, hw + 0.2, 2.2, b.d + 0.3, 0), c1, PAINT); s.add(box(cx, b.h - 2.4, b.z, hw + 0.22, 0.4, b.d + 0.32, 0), c2, PAINT);
    for (const e of [-1, 1]) s.add(box(cx, b.h + 0.8, b.z + e * (hd + 0.1), hw + 0.4, 0.8, 0.5, 0.06), '#dfe0de', PAINT);
  }
  s.add(box(X(0), b.h / 2, b.z, 0.5, b.h + 1.2, b.d + 0.8, 0), '#d5d7d6', PAINT); for (const e of [-1, 1]) s.add(box(X(e * hw), b.h + 0.8, b.z, 0.5, 0.8, b.d + 0.6), '#dfe0de', PAINT);
  // big doors to the apron, some open: racks with containers under lamps
  let n = 0;
  for (let x = -hw + 18; x < hw - 10; x += 26) {
    const c = X(x), z = front, open = n++ % 3 !== 1;
    s.add(box(c, 3.8, z + 0.04, 14, 7.6, 0.12, 0), open ? '#14120e' : '#b7bcbf', open ? { rough: 0.9 } : METAL);
    if (open) {
      s.add(box(c, 6.9, z + 0.12, 13.2, 0.25, 0.05, 0), WARM, { rough: 0.4, glow: 1.4 }); s.add(box(c, 0.6, z + 0.12, 13.6, 1.2, 0.05, 0), '#3b372f', MATT);
      for (let k = 0; k < 4; k++) s.add(box(c - 4.8 + k * 3.2, 2.2, z + 0.14, 2.7, 2.5, 0.06, 0), k % 2 ? '#83888b' : '#6d7275', METAL); s.add(box(c, 7.9, z + 0.25, 14.4, 0.7, 0.4), '#9fa4a7', METAL);
    } else for (let y = 0.4; y < 7.4; y += 0.45) s.add(box(c, y, z + 0.12, 13.8, 0.05, 0.05, 0), '#979ca0', METAL);
    for (const e of [-7.3, 7.3]) { s.add(box(c + e, 3.9, z + 0.18, 0.5, 7.8, 0.5), '#e5e6e4', PAINT); s.add(box(c + e, 0.65, z + 1.4, 0.3, 1.3, 0.3), '#e0a81c', PAINT); }
    s.add(box(c, 8.5, z + 2.0, 16, 0.3, 4), '#d5d7d6', PAINT); for (const e of [-7, 7]) s.add(bar([c + e, 10.6, z + 0.1], [c + e, 8.6, z + 3.7], 0.07, 6), STEEL, METAL);
    signs.text(String(n).padStart(2, '0'), { back: '#f4f4f2', ink: '#1c1c1e', size: 0.75 }, [c - 9.6, 5.2, z + 0.12], 2.2, 1.5, SOUTH, 48);
    s.add(box(c + 9.6, 6.4, z + 0.4, 0.8, 0.3, 0.5), WARM, { rough: 0.4, glow: 2.2 });
  }
  // the companies' names, on both long sides
  for (const [e, h, z] of [[1, SOUTH, front], [-1, -SOUTH, back]] as const) {
    const fx = X(-hw / 2 - 2), ux = X(hw / 2 - 2);
    signs.text([['Fed', '#4d148c'], ['Ex', '#ff6200']], { back: '#f1f1f2', ink: '#4d148c', weight: 900, font: '"Arial Black", Arial, sans-serif', size: 0.74, spacing: -0.06, lit: 0.7 }, [fx, 11.6, z + e * 0.16], 17, 5, h, 160);
    signs.picture('ups shield', 150, 170, (c, w, q) => {
      c.fillStyle = '#d9d6cf'; c.fillRect(0, 0, w, q); c.translate(w / 2, q / 2); c.scale(41, 41);
      const shield = () => { c.beginPath(); c.moveTo(-1.6, -1.55); c.bezierCurveTo(-0.7, -2.1, 0.7, -2.1, 1.6, -1.55); c.lineTo(1.6, 0.35); c.bezierCurveTo(1.55, 1.35, 0.7, 1.75, 0, 2.05); c.bezierCurveTo(-0.7, 1.75, -1.55, 1.35, -1.6, 0.35); c.closePath(); };
      shield(); c.fillStyle = '#ffb500'; c.fill(); c.save(); c.scale(0.88, 0.88); shield(); c.fillStyle = '#351c15'; c.fill(); c.clip(); c.beginPath(); c.moveTo(-1.7, -0.75); c.bezierCurveTo(-0.6, -1.55, 0.9, -1.55, 1.7, -1.2); c.lineTo(1.7, -2.4); c.lineTo(-1.7, -2.4); c.fillStyle = '#ffb500'; c.fill(); c.restore();
      c.scale(0.0195, 0.0195); c.font = '800 100px "Trebuchet MS", Arial, sans-serif'; c.textAlign = 'center'; c.fillStyle = '#ffb500'; c.fillText('ups', -3, 38);
    }, [ux, 11.2, z + e * 0.16], 6.0, 6.8, h, 0.7);
  }
  // roof: skylights and smoke vents
  for (let x = -hw + 16; x < hw - 8; x += 13) for (const z of [-34, -12, 12, 34]) s.add(box(X(x), b.h + 0.75, b.z + z, 2.4, 0.5, 9, 0.12), '#93aeb9', { rough: 0.15, glow: 0.3 });
  for (let x = -hw + 40; x < hw; x += 78) { s.add(box(X(x), b.h + 1.7, b.z - 23, 8, 2.4, 4.6, 0.08), '#c3c8c9', PAINT); s.add(box(X(x) + 7, b.h + 1.1, b.z - 23, 5, 0.8, 1), STEEL, METAL); for (const k of [-2, 2]) s.add(new THREE.CylinderGeometry(1.1, 1.1, 0.3, 14).translate(X(x) + k, b.h + 3.0, b.z - 23), DARK, MATT); }
  // lorry docks behind: rubber seals, bumpers and number boards
  let m = 0;
  for (let x = -hw + 14; x < hw - 6; x += 9.5) {
    const c = X(x), z = back; m++;
    s.add(box(c, 2.7, z - 0.1, 3.0, 3.1, 0.2, 0), m % 4 ? '#c9cdcf' : '#16140f', m % 4 ? METAL : MATT); s.add(box(c, 4.5, z - 0.35, 3.9, 0.7, 0.7), DARK, MATT); for (const e of [-1.75, 1.75]) s.add(box(c + e, 2.7, z - 0.35, 0.5, 3.2, 0.7), DARK, MATT);
    s.add(box(c, 0.9, z - 0.3, 3.2, 0.5, 0.6), '#d8a21a', PAINT); s.add(box(c + 2.9, 5.3, z - 0.5, 0.6, 0.25, 0.8), WARM, { rough: 0.4, glow: 1.6 });
  }
  return g;
}

/** An open hangar: arched roof on steel trusses, sliding doors pushed aside, lamps, and workshop things along the walls. */
function hangar(b: Building, color: string, s: Shape, signs: Signs): THREE.Group {
  const g = new THREE.Group();
  const hw = b.w / 2, hd = b.d / 2, wall = cladding(color, 1.1, 0.2, 0.5, 0.35), roof = cladding('#d6d9da', 0.8, 0.09, 0.42, 0.4, 14), frame = std('#eceeef', 0.5);
  const inner = std('#8b8c8a', 0.85, 0, { emissive: '#ffe8c8', emissiveIntensity: 0.07 }), floor = std('#63635f', 0.32, 0, { emissive: '#ffe8c8', emissiveIntensity: 0.05 }), steel = std('#8a9096', 0.55, 0.4), lamp = std('#fff3dc', 0.5, 0, { emissive: '#ffe9c4', emissiveIntensity: 5 });
  const yellow = std('#c99a16', 0.55), red = std('#a32a20', 0.5), blue = std('#2a4d7d', 0.5);
  const y = (x: number) => b.h * 0.58 + b.h * 0.42 * Math.cos((x / hw) * Math.PI * 0.5);
  const xs = range(-hw, hw, 40), open = b.w * 0.36, h = b.h * 0.715, uv = (p: number, q: number): [number, number] => [p, q];
  g.add(mesh(surface(xs, [-hd, hd], (x, z): V3 => [x, y(x), z], uv, true), roof));
  const under = mesh(surface(xs, [-hd + 0.3, hd - 0.3], (x, z): V3 => [x, y(x) - 0.35, z], uv), inner); under.castShadow = false; g.add(under);
  // back and side walls, each with an inner face
  g.add(mesh(surface(xs, [0, 1], (x, k): V3 => [x, y(x) * k, -hd], uv, true), wall), mesh(surface(xs, [0, 1], (x, k): V3 => [x, (y(x) - 0.3) * k, -hd + 0.4], uv), inner));
  for (const e of [-1, 1]) {
    g.add(mesh(surface([-hd, hd], [0, 1], (z, k): V3 => [e * hw, b.h * 0.58 * k, z], uv, e > 0), wall));
    g.add(mesh(surface([-hd, hd], [0, 1], (z, k): V3 => [e * (hw - 0.4), b.h * 0.58 * k, z], uv, e < 0), inner));
    // front wall beside the opening, and the doors pushed in front of it
    const side = range(open, hw, 12);
    g.add(mesh(surface(side, [0, 1], (x, k): V3 => [e * x, y(x) * k, hd], uv, e > 0), wall), mesh(surface(side, [0, 1], (x, k): V3 => [e * x, (y(x) - 0.3) * k, hd - 0.4], uv, e < 0), inner));
    for (let i = 0; i < 3; i++) g.add(mesh(block(e * (open + (hw - open) * 0.55 + i * 0.9), h / 2, hd + 0.5 + i * 0.6, (hw - open) * 0.92, h, 0.4), wall));
    g.add(mesh(block(e * open, h / 2, hd, 0.9, h, 1.2), frame));
  }
  // wall above the opening
  const top = range(-open, open, 24);
  g.add(mesh(surface(top, [0, 1], (x, k): V3 => [x, h + (y(x) - h) * k, hd], uv), wall), mesh(surface(top, [0, 1], (x, k): V3 => [x, h + (y(x) - 0.3 - h) * k, hd - 0.4], uv, true), inner));
  g.add(mesh(block(0, h + 0.5, hd + 1.2, b.w * 0.98, 1.1, 2.6), frame));
  // floor, trusses and rows of lamps
  const slab = mesh(block(0, 0.02, 0.2, b.w - 0.8, 0.04, b.d - 0.2), floor); slab.castShadow = false; g.add(slab);
  const truss: THREE.BufferGeometry[] = [], lamps: THREE.BufferGeometry[] = [];
  for (let z = -hd + 8; z < hd - 4; z += 12) {
    const low = (x: number) => y(x) - 2.6;
    for (let i = 0; i < 24; i++) {
      const x0 = -hw + 1 + ((b.w - 2) * i) / 24, x1 = -hw + 1 + ((b.w - 2) * (i + 1)) / 24, m = (x0 + x1) / 2;
      truss.push(rod([x0, low(x0), z], [x1, low(x1), z], 0.14, 0.14, 5), rod([x0, low(x0), z], [m, y(m) - 0.4, z], 0.09, 0.09, 4), rod([m, y(m) - 0.4, z], [x1, low(x1), z], 0.09, 0.09, 4));
    }
    for (let x = -hw * 0.75; x <= hw * 0.76; x += hw * 0.3) lamps.push(block(x, low(x) - 0.3, z + 6, 3.2, 0.12, 0.7));
  }
  g.add(mesh(merge(truss), steel));
  const light = mesh(merge(lamps), lamp); light.castShadow = false; g.add(light);
  // yellow line for the nose wheel, work stands, cabinets and carts along the walls
  const line = mesh(block(b.id === 'hangar2' ? 15 : 0, 0.05, 2, 0.5, 0.02, b.d - 8), yellow); line.castShadow = false; g.add(line);
  const stands: THREE.BufferGeometry[] = [], cabinets: THREE.BufferGeometry[] = [], carts: THREE.BufferGeometry[] = [];
  for (const e of [-1, 1]) for (const z of [-hd * 0.45, hd * 0.2]) {
    const cx = e * (hw - 9);
    for (const [px, pz] of [[-2.4, -1.6], [2.4, -1.6], [-2.4, 1.6], [2.4, 1.6]] as const) stands.push(rod([cx + px, 0, z + pz], [cx + px, 6.2, z + pz], 0.09, 0.09, 5));
    for (const fy of [2.2, 4.4]) stands.push(block(cx, fy, z, 5.2, 0.16, 3.6));
    for (let i = 0; i < 6; i++) stands.push(block(cx - 3 + i * 0.36, 0.35 + i * 0.35, z + 2.3, 0.4, 0.08, 1));
  }
  for (let x = -hw * 0.8; x < hw * 0.8; x += 7) cabinets.push(block(x, 1.05, -hd + 1.4, 4.4, 2.1, 1));
  for (let i = 0; i < 5; i++) carts.push(block(-hw + 5.5, 0.6, -hd + 10 + i * 5, 1.3, 1.1, 2.2));
  g.add(mesh(merge(stands), yellow), mesh(merge(cabinets), blue), mesh(merge(carts), red));
  g.position.set(b.x, 0, b.z);
  g.rotation.y = -b.angle;
  // outside: workshops along both sides, roof vents, lamps over the door and the number
  const own = new Shape(), side = 9;
  for (const e of [-1, 1]) {
    own.add(box(e * (hw + side / 2), 3.6, -2, side, 7.2, b.d - 14, 0.08), '#dcdeda', PAINT); own.add(box(e * (hw + side / 2), 7.35, -2, side + 0.7, 0.35, b.d - 13.2, 0.06), '#8f979c', PAINT);
    for (let z = -hd + 10; z < hd - 14; z += 5.2) { own.add(box(e * (hw + side + 0.02), 2.0, z, 0.06, 1.5, 3.2, 0), '#141d23', { rough: 0.05, glow: 0 }); own.add(box(e * (hw + side + 0.02), 5.4, z, 0.06, 1.5, 3.2, 0), '#141d23', PANE); own.add(box(e * (hw + side + 0.05), 6.35, z, 0.1, 0.12, 3.4, 0), '#f1f1ee', PAINT); }
    own.add(box(e * (hw + side / 2), 1.2, hd - 8.9, 2.2, 2.4, 0.1, 0), '#3a5a78', PAINT);
    for (const k of [0.3, 0.62, 0.92]) own.add(box(e * open * k, h + 1.6, hd + 2.5, 1.6, 0.5, 0.7), WARM, { rough: 0.4, glow: 3 });
  }
  for (let z = -hd + 10; z < hd - 6; z += 14) { own.add(new THREE.CylinderGeometry(0.9, 0.9, 1.1, 14).translate(0, y(0) + 0.5, z), STEEL, METAL); own.add(new THREE.ConeGeometry(1.4, 0.7, 14).translate(0, y(0) + 1.4, z), '#c6cacc', METAL); }
  const m = new THREE.Matrix4().makeRotationY(-b.angle).setPosition(b.x, 0, b.z);
  s.put(own, m);
  const p = new THREE.Vector3(0, h + 3.6, hd + 0.35).applyMatrix4(m), text = b.id === 'hangar1' ? 'HANGAR 1' : 'HANGAR 2';
  signs.text(text, { back: '#1f3550', ink: '#ffffff', size: 0.62, lit: 0.9, spacing: 0.05 }, [p.x, p.y, p.z], 20, 3.4, SOUTH + b.angle, 96);
  return g;
}

/** The fire station: brick, three doors to the south that roll up (rescue.ts), rooms for the crew on the right, and a tower for drying hoses. */
function fireStation(b: Building, s: Shape, signs: Signs): THREE.Group {
  const g = new THREE.Group(), BRICK = '#7b5042', TRIM = '#dcd9cf', x0 = b.x - b.w / 2, x1 = b.x + b.w / 2, front = b.z + b.d / 2, back = b.z - b.d / 2, wall = { rough: 0.85 }, hall = FIRE_BAYS[FIRE_BAYS.length - 1]! + 6;
  const slab = (xa: number, xb: number, ya: number, yb: number, z: number, thick: number, color = BRICK, f = wall as Parameters<Shape['add']>[2]) => s.add(box((xa + xb) / 2, (ya + yb) / 2, z, xb - xa, yb - ya, thick, 0), color, f);
  // front wall: pillars between the doors, and what is above them
  const edges = [x0, ...FIRE_BAYS.flatMap((x) => [x - DOOR.w / 2, x + DOOR.w / 2]), x1];
  for (let i = 0; i < edges.length; i += 2) slab(edges[i]!, edges[i + 1]!, 0, DOOR.h, front - 0.25, 0.5);
  slab(x0, x1, DOOR.h, b.h, front - 0.25, 0.5); slab(x0, x1, 0, b.h, back + 0.25, 0.5);
  for (const x of [x0 + 0.25, hall, x1 - 0.25]) s.add(box(x, b.h / 2, b.z, 0.5, b.h, b.d - 0.1, 0), BRICK, wall);
  s.add(box(b.x, b.h + 0.1, b.z, b.w - 0.2, 0.3, b.d - 0.2, 0), '#b9bab5', MATT); // flat roof behind a pale edge
  for (const z of [front, back]) s.add(box(b.x, b.h + 0.25, z, b.w + 0.5, 0.9, 0.7, 0.05), TRIM, PAINT); for (const x of [x0, x1]) s.add(box(x, b.h + 0.25, b.z, 0.7, 0.9, b.d + 0.5, 0.05), TRIM, PAINT);
  slab(x0 - 0.05, x1 + 0.05, 0, 0.7, front + 0.02, 0.1, '#77756f');
  // the hall inside: pale walls, floor, lamps, lockers along the back
  const hx = (x0 + hall) / 2, hw = hall - x0 - 1.1;
  s.add(box(hx, 0.03, b.z, hw, 0.06, b.d - 1, 0), '#7c7b76', { rough: 0.4 }); s.add(box(hx, 4.4, back + 0.56, hw, 8.6, 0.1, 0), '#d9d7cd', { rough: 0.7, glow: 0.12 }); s.add(box(hx, b.h - 0.35, b.z, hw, 0.1, b.d - 1, 0), '#cfcdc4', { rough: 0.8, glow: 0.1 });
  for (const x of [x0 + 0.56, hall - 0.31]) s.add(box(x, 4.4, b.z, 0.1, 8.6, b.d - 1, 0), '#d9d7cd', { rough: 0.7, glow: 0.12 });
  for (const x of FIRE_BAYS) { for (const z of [-7, 0, 7]) s.add(box(x, b.h - 0.6, b.z + z, 5, 0.12, 0.5, 0), '#fff3dc', { rough: 0.4, glow: 3.2 }); for (const e of [-1, 1]) s.add(box(x + e * (DOOR.w / 2 + 0.35), 0.65, front + 1.3, 0.3, 1.3, 0.3), '#e0a81c', PAINT); s.add(box(x, 0.09, b.z, 0.25, 0.02, b.d - 2, 0), '#d9b21c', PAINT); }
  for (let x = x0 + 2; x < hall - 1.5; x += 1.3) s.add(box(x, 1.25, back + 1.0, 1.1, 2.3, 0.7, 0.03), '#a5281f', { rough: 0.5 });
  // white frames round the doors, lamps above them, the sign
  for (const x of FIRE_BAYS) { for (const e of [-1, 1]) s.add(box(x + e * (DOOR.w / 2 + 0.15), DOOR.h / 2, front + 0.06, 0.35, DOOR.h, 0.2, 0), TRIM, PAINT); s.add(box(x, DOOR.h + 0.15, front + 0.06, DOOR.w + 0.65, 0.35, 0.2, 0), TRIM, PAINT); s.add(box(x, 7.15, front + 0.35, 0.9, 0.26, 0.6), WARM, { rough: 0.4, glow: 2.4 }); }
  signs.text('AIRPORT FIRE RESCUE', { back: '#1d2226', ink: '#ffffff', size: 0.62, lit: 0.9, spacing: 0.04 }, [FIRE_BAYS[1]!, 8.1, front + 0.12], 21, 1.35, SOUTH, 72);
  // rooms: a door and two rows of windows, also on the right-hand end
  s.add(box(-755, 1.6, front + 0.05, 1.8, 3.2, 0.12, 0), '#20262b', PANE); s.add(box(-755, 3.45, front + 0.7, 3, 0.2, 1.6), TRIM, PAINT);
  for (const y of [2.3, 6.0]) { for (const x of [-750.6, -746.4]) { s.add(box(x, y, front + 0.04, 2.9, 1.7, 0.1, 0), '#26343c', { rough: 0.06, glow: 0.5 }); s.add(box(x, y - 0.95, front + 0.14, 3.2, 0.18, 0.3), TRIM, PAINT); } for (let z = back + 5; z < front - 2; z += 5) s.add(box(x1 + 0.03, y, z, 0.1, 1.7, 2.9, 0), '#26343c', { rough: 0.06, glow: 0.5 }); }
  const glass = mesh(merge([-750.6, -746.4].flatMap((x) => [2.3, 6.0].map((y) => new THREE.PlaneGeometry(2.8, 1.6).translate(x + 748, y, 0)))), roomGlass([4, 3.6, 7], '#101a1e'), false); glass.position.set(-748, 0, front + 0.11); g.add(glass);
  s.add(box(x1 - 4.6, 7.5, back + 4.6, 5.6, 15, 5.6, 0.06), BRICK, wall); s.add(box(x1 - 4.6, 15.2, back + 4.6, 6.3, 0.6, 6.3, 0.06), TRIM, PAINT); for (const y of [11, 13.4]) s.add(box(x1 - 4.6, y, back + 7.44, 3, 1.1, 0.1, 0), '#2b2f33', MATT);
  s.add(bar([x0 + 5, b.h, b.z + 4], [x0 + 5, b.h + 9, b.z + 4], 0.07, 6, 0.04), '#e8e8e6', PAINT); s.add(box(b.x - 14, b.h + 1.0, b.z - 4, 3.2, 1.5, 2.4, 0.06), '#bfc4c5', PAINT);
  return g;
}

/** The control tower: tapering shaft with a stair window, glazed cab with leaning panes, aerials and a small radar. */
function tower(s: Shape, signs: Signs): THREE.Group {
  const g = new THREE.Group(), [tx, tz] = TOWER;
  const lathe = (pts: [number, number][], seg = 40) => new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), seg).translate(tx, 0, tz), ring = (r: number, h: number, y: number, seg = 32) => new THREE.CylinderGeometry(r, r, h, seg).translate(tx, y, tz);
  s.add(lathe([[6.4, 0], [4.9, 8], [4.1, 30], [4.2, 48], [5.6, 54], [8.6, 58.5], [9.3, 60], [9.3, 62.6], [0, 62.6]]), '#d9d6ce', { rough: 0.75 });
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; s.add(bar([tx + Math.cos(a) * 6.5, 0, tz + Math.sin(a) * 6.5], [tx + Math.cos(a) * 4.2, 30, tz + Math.sin(a) * 4.2], 0.28, 5, 0.2), '#c9c6be', { rough: 0.75 }); s.add(bar([tx + Math.cos(a) * 4.2, 30, tz + Math.sin(a) * 4.2], [tx + Math.cos(a) * 4.28, 48, tz + Math.sin(a) * 4.28], 0.2, 5), '#c9c6be', { rough: 0.75 }); }
  // floors below the cab, with a band of windows and a balcony
  s.add(ring(9.36, 1.15, 61.2), '#141d22', PANE); for (let i = 0; i < 28; i++) { const a = (i / 28) * Math.PI * 2; s.add(new THREE.BoxGeometry(0.16, 1.2, 0.2).translate(9.36, 0, 0).rotateY(a).translate(tx, 61.2, tz), WHITE, PAINT); }
  s.add(ring(10.9, 0.3, 62.75, 40), '#cfd1cf', PAINT);
  for (let i = 0; i < 36; i++) { const a = (i / 36) * Math.PI * 2; s.add(bar([tx + Math.cos(a) * 10.7, 62.9, tz + Math.sin(a) * 10.7], [tx + Math.cos(a) * 10.7, 64, tz + Math.sin(a) * 10.7], 0.035, 4), STEEL, METAL); }
  for (const y of [63.45, 64]) s.add(new THREE.TorusGeometry(10.7, 0.04, 5, 48).rotateX(Math.PI / 2).translate(tx, y, tz), STEEL, METAL);
  s.add(ring(8.0, 1.3, 63.5), WHITE, PAINT);
  // the cab: twelve panes that lean outwards, so that screens do not mirror in them
  const cab = new THREE.CylinderGeometry(9.7, 8.0, 4.6, 12, 1, true).toNonIndexed(); cab.computeVertexNormals(); cab.setIndex([...Array(cab.attributes.position!.count).keys()]);
  const cm = mesh(cab, std('#0b1418', 0.04), false); cm.position.set(tx, 66.4, tz); g.add(cm);
  s.add(ring(6.6, 0.1, 64.4), '#2a2a2c', MATT); s.add(new THREE.CylinderGeometry(6.4, 6.4, 1.1, 24, 1, true).translate(tx, 64.8, tz), '#3b3f44', MATT);
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2 + Math.PI / 12, c = Math.cos(a - Math.PI / 12), q = Math.sin(a - Math.PI / 12); s.add(bar([tx + c * 8.05, 64.1, tz + q * 8.05], [tx + c * 9.75, 68.7, tz + q * 9.75], 0.13, 6), WHITE, PAINT); s.add(new THREE.BoxGeometry(0.1, 0.7, 1.2).translate(6.2, 0, 0).rotateY(-a).translate(tx, 65.7, tz), '#7fc7e8', { rough: 0.3, glow: 1.2 }); }
  s.add(lathe([[0, 71.6], [6, 71.2], [10.9, 69.9], [11.2, 69.3], [10.6, 68.6], [0, 68.6]]), '#e4e6e4', PAINT);
  s.add(ring(3.2, 1.6, 72.2, 24), '#cdd0d0', PAINT); s.add(new THREE.SphereGeometry(2.3, 24, 14).translate(tx, 75.0, tz), '#f0f0ed', { rough: 0.35 });
  for (const [x, z, h] of [[5.5, 2, 9], [-5, 3, 7], [3, -6, 8], [-4, -5, 11], [7, -2, 5]] as const) { s.add(bar([tx + x, 70.6, tz + z], [tx + x, 71 + h, tz + z], 0.09, 6, 0.04), '#e8e8e6', PAINT); s.add(box(tx + x, 71 + h * 0.6, tz + z, 0.9, 0.06, 0.06, 0), STEEL, METAL); }
  s.add(box(tx, 77.6, tz, 0.3, 0.5, 0.3, 0.05), '#ff2414', { rough: 0.3, glow: 4 });
  // offices at the foot
  s.add(box(tx, 4.5, tz - 19, 52, 9, 24, 0.12), '#dedcd4', PAINT); s.add(box(tx, 9.3, tz - 19, 53, 0.7, 25, 0.1), '#8f979c', PAINT);
  const offices = new THREE.Group(); // two rows of lit windows on every side
  offices.add(mesh(merge([new THREE.PlaneGeometry(50, 6).translate(0, 3, 12.08), new THREE.PlaneGeometry(50, 6).rotateY(Math.PI).translate(0, 3, -12.08), new THREE.PlaneGeometry(22, 6).rotateY(Math.PI / 2).translate(26.08, 3, 0), new THREE.PlaneGeometry(22, 6).rotateY(-Math.PI / 2).translate(-26.08, 3, 0)]), roomGlass([5, 3, 7], '#101a1e', 0), false));
  offices.position.set(tx, 1.6, tz - 19); g.add(offices);
  for (const x of [-16, 2, 17]) s.add(box(tx + x, 10.6, tz - 20, 6, 2, 4, 0.08), '#bfc4c5', PAINT);
  void signs;
  return g;
}

export function createBuildings(noise: THREE.Texture): Buildings {
  noiseMap.value = noise;
  const group = new THREE.Group(), solids = new Shape(), signs = new Signs();
  for (const b of BUILDINGS) {
    const own = new Shape();
    const part = b.id === 'terminal' ? terminal(b, own, signs) : b.id === 'cargo' ? cargo(b, own, signs) : b.id === 'fire' ? fireStation(b, own, signs) : b.id === 'crew' ? crewStation(b, own, signs) : hangar(b, b.id === 'hangar1' ? '#c9d0d4' : '#7d848c', own, signs);
    part.updateMatrixWorld(true);
    group.add(keep(part), mesh(own.build(), solid()));
    if (b.id === 'terminal') { const road = new Shape(), l = landside(b, road, signs); group.add(keep(l), mesh(road.build(), solid())); }
  }
  const own = new Shape(), t = tower(own, signs);
  group.add(keep(t), mesh(own.build(), solid()));
  return {
    group, signs, solids,
    finish() { if (!solids.empty) group.add(mesh(solids.build(), solid())); group.add(signs.build(glowAt)); },
    setIndoor(k) { indoor.value = k; },
  };
}
/** Joins the pieces of one building, but leaves alone what looks up its own position to know where its rooms are. */
function keep(g: THREE.Group): THREE.Group {
  const rooms: THREE.Mesh[] = [];
  g.updateMatrixWorld(true);
  g.traverse((o) => { if (o instanceof THREE.Mesh && /rooms|clad/.test((o.material as THREE.Material).customProgramCacheKey())) rooms.push(o); });
  const out = new THREE.Group();
  for (const r of rooms) { const m = r.clone(); r.matrixWorld.decompose(m.position, m.quaternion, m.scale); r.removeFromParent(); out.add(m); }
  for (const c of mergeStatic(g).children.slice()) out.add(c);
  return out;
}
