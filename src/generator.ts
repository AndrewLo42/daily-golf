// Procedural hole generator.
//
// 1. Lay a 4 x 6 grid over the course.
// 2. Walk a random winding path of cells from the bottom row (tee) to the top row (cup).
//    Harder holes get longer paths.
// 3. Widen some stretches to two cells, for open areas and bank shots.
// 4. Sometimes add a pocket off the side for a pond or bunker.
// 5. Trace the outline of all those cells to get the walls.
// 6. Decorate: divider walls or one-way gates where the path doubles back,
//    then bumpers, posts, sand, slopes and windmills.
//
// `level` runs from 0 (Monday-easy) to 1 (Sunday-hard) and controls length,
// how many obstacles there are, and which kinds are allowed.
//
// A generated hole is not guaranteed to be fun. scripts/generate-holes.ts plays
// every candidate with the solver, throws out bad ones and sets par.

import type { Circle, Gate, Hole, Rect, Slope, Vec, Windmill } from './physics.ts';
import { between, mulberry32, pick, type Rand } from './rng.ts';

const COLS = 4;
const ROWS = 6;
const CW = 90; // cell width
const CH = 110; // cell height
const X0 = 20;
const Y0 = 20;

type Cell = { c: number; r: number };
const id = (c: number, r: number) => r * COLS + c;
const inGrid = (c: number, r: number) => c >= 0 && c < COLS && r >= 0 && r < ROWS;
const cellX = (c: number) => X0 + c * CW;
const cellY = (r: number) => Y0 + r * CH;
const center = (cell: Cell): Vec => ({ x: cellX(cell.c) + CW / 2, y: cellY(cell.r) + CH / 2 });
const cellRect = (cell: Cell): Rect => ({ x: cellX(cell.c), y: cellY(cell.r), w: CW, h: CH });

const DIRS = [
  { dc: 0, dr: -1, w: 3 }, // up, toward the cup
  { dc: 1, dr: 0, w: 2 },
  { dc: -1, dr: 0, w: 2 },
  { dc: 0, dr: 1, w: 0.5 }, // down: rare, makes hairpins
];

function weightedOrder(rand: Rand) {
  const pool = [...DIRS];
  const out: typeof DIRS = [];
  while (pool.length) {
    const total = pool.reduce((s, d) => s + d.w, 0);
    let x = rand() * total;
    const i = pool.findIndex((d) => (x -= d.w) <= 0);
    out.push(pool.splice(i < 0 ? pool.length - 1 : i, 1)[0]);
  }
  return out;
}

/** Random self-avoiding walk from the bottom row to the top row. */
function findPath(rand: Rand, target: number): Cell[] | null {
  const start: Cell = { c: Math.floor(rand() * COLS), r: ROWS - 1 };
  const path: Cell[] = [start];
  const used = new Set([id(start.c, start.r)]);
  let budget = 4000;

  const walk = (): boolean => {
    if (--budget < 0) return false;
    const cur = path[path.length - 1];
    if (cur.r === 0 && path.length >= target) return true;
    if (path.length > target + 2) return false;
    for (const d of weightedOrder(rand)) {
      const c = cur.c + d.dc;
      const r = cur.r + d.dr;
      if (!inGrid(c, r) || used.has(id(c, r))) continue;
      path.push({ c, r });
      used.add(id(c, r));
      if (walk()) return true;
      path.pop();
      used.delete(id(c, r));
    }
    return false;
  };
  return walk() ? path : null;
}

/** Outline of a set of grid cells as closed polygons (outer wall + any enclosed islands). */
function traceOutline(occupied: Set<number>): Vec[][] {
  const has = (c: number, r: number) => inGrid(c, r) && occupied.has(id(c, r));
  type Edge = { x0: number; y0: number; x1: number; y1: number; used: boolean };
  const edges: Edge[] = [];
  const add = (x0: number, y0: number, x1: number, y1: number) => edges.push({ x0, y0, x1, y1, used: false });
  for (const k of occupied) {
    const c = k % COLS;
    const r = Math.floor(k / COLS);
    // Clockwise on screen: the fairway is always on the right-hand side of each edge.
    if (!has(c, r - 1)) add(c, r, c + 1, r);
    if (!has(c + 1, r)) add(c + 1, r, c + 1, r + 1);
    if (!has(c, r + 1)) add(c + 1, r + 1, c, r + 1);
    if (!has(c - 1, r)) add(c, r + 1, c, r);
  }
  const from = new Map<string, Edge[]>();
  for (const e of edges) {
    const k = `${e.x0},${e.y0}`;
    if (!from.has(k)) from.set(k, []);
    from.get(k)!.push(e);
  }

  const loops: Vec[][] = [];
  for (const first of edges) {
    if (first.used) continue;
    const loop: { x: number; y: number }[] = [];
    let e: Edge | undefined = first;
    while (e && !e.used) {
      e.used = true;
      loop.push({ x: e.x0, y: e.y0 });
      const dx = e.x1 - e.x0;
      const dy = e.y1 - e.y0;
      const options: Edge[] = (from.get(`${e.x1},${e.y1}`) ?? []).filter((o) => !o.used);
      // Where two cells only touch at a corner, take the sharpest right turn
      // so the outline stays on its own side.
      const turn = (o: Edge) => {
        const ox = o.x1 - o.x0;
        const oy = o.y1 - o.y0;
        if (ox === -dy && oy === dx) return 0; // right
        if (ox === dx && oy === dy) return 1; // straight
        return 2; // left
      };
      e = options.sort((a, b) => turn(a) - turn(b))[0];
    }
    // Drop points in the middle of straight runs.
    const simple = loop.filter((p, i) => {
      const a = loop[(i - 1 + loop.length) % loop.length];
      const b = loop[(i + 1) % loop.length];
      return (p.x - a.x) * (b.y - p.y) - (p.y - a.y) * (b.x - p.x) !== 0;
    });
    loops.push(simple.map((p) => ({ x: X0 + p.x * CW, y: Y0 + p.y * CH })));
  }
  return loops;
}

function polyArea(pts: Vec[]) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return Math.abs(a / 2);
}

function box(x0: number, y0: number, x1: number, y1: number): Vec[] {
  return [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
  ];
}

/** The wall segment two side-by-side cells share. */
function sharedEdge(a: Cell, b: Cell): { a: Vec; b: Vec } {
  if (a.r === b.r) {
    const x = cellX(Math.max(a.c, b.c));
    return { a: { x, y: cellY(a.r) }, b: { x, y: cellY(a.r) + CH } };
  }
  const y = cellY(Math.max(a.r, b.r));
  return { a: { x: cellX(a.c), y }, b: { x: cellX(a.c) + CW, y } };
}

const ADJECTIVES = ['Windy', 'Crooked', 'Sneaky', 'Lucky', 'Sunny', 'Wobbly', 'Hidden', 'Rusty', 'Mossy', 'Breezy', 'Twisty', 'Sleepy', 'Dizzy', 'Muddy', 'Grumpy', 'Jolly'];
const NOUNS = ['Creek', 'Ridge', 'Alley', 'Bend', 'Hollow', 'Lagoon', 'Canyon', 'Meadow', 'Gulch', 'Pass', 'Cove', 'Gardens', 'Mill', 'Hill', 'Bayou', 'Fairway'];

export type Generated = { hole: Hole; estimatedPar: number };

export function generateHole(seed: number, level = 0.5): Generated {
  const rand = mulberry32(seed);
  const target = 4 + Math.round(level * 5) + Math.floor(rand() * 3); // easy ~5 cells, hard ~10
  let path: Cell[] | null = null;
  while (!path) path = findPath(rand, target);

  const pathIndex = new Map(path.map((p, i) => [id(p.c, p.r), i]));
  const occupied = new Set(pathIndex.keys());

  // A new cell may only touch cells from its own group, so we never accidentally
  // join two separate parts of the course together.
  const onlyTouches = (cell: Cell, allowed: Set<number>) =>
    DIRS.every(({ dc, dr }) => {
      const c = cell.c + dc, r = cell.r + dr;
      return !inGrid(c, r) || !occupied.has(id(c, r)) || allowed.has(id(c, r));
    });

  // Wide stretches: a run of 2-3 path cells gets a twin alongside it.
  const wide: Cell[] = [];
  const runs = level < 0.25 ? (rand() < 0.5 ? 1 : 0) : 1 + (rand() < 0.5 ? 1 : 0);
  for (let n = 0, made = 0; n < runs * 6 && made < runs && path.length > 3; n++) {
    const start = 1 + Math.floor(rand() * (path.length - 2));
    const len = 2 + Math.floor(rand() * 2);
    const side = pick(rand, DIRS);
    const group = new Set<number>();
    const added: Cell[] = [];
    for (let i = start; i < Math.min(path.length, start + len); i++) group.add(id(path[i].c, path[i].r));
    for (let i = start; i < Math.min(path.length, start + len); i++) {
      const cell = { c: path[i].c + side.dc, r: path[i].r + side.dr };
      if (!inGrid(cell.c, cell.r) || occupied.has(id(cell.c, cell.r)) || !onlyTouches(cell, group)) break;
      added.push(cell);
      group.add(id(cell.c, cell.r));
    }
    if (added.length < 2) continue;
    for (const cell of added) {
      occupied.add(id(cell.c, cell.r));
      wide.push(cell);
    }
    made++;
  }

  // Pockets off the side, for ponds and bunkers. None on easy days.
  const pockets: Cell[] = [];
  const pocketCount = level < 0.25 ? 0 : Math.floor(rand() * 3);
  for (let n = 0; n < pocketCount * 4 && pockets.length < pocketCount; n++) {
    const base = path[1 + Math.floor(rand() * (path.length - 2))];
    const d = pick(rand, DIRS);
    const cell = { c: base.c + d.dc, r: base.r + d.dr };
    if (!inGrid(cell.c, cell.r) || occupied.has(id(cell.c, cell.r))) continue;
    if (!onlyTouches(cell, new Set([id(base.c, base.r)]))) continue;
    occupied.add(id(cell.c, cell.r));
    pockets.push(cell);
  }

  const loops = traceOutline(occupied).sort((a, b) => polyArea(b) - polyArea(a));
  const boundary = loops[0];
  const blocks: Vec[][] = loops.slice(1); // fully enclosed islands become solid walls
  const bumpers: Circle[] = [];
  const sand: Rect[] = [];
  const water: Rect[] = [];
  const slopes: Slope[] = [];
  const windmills: Windmill[] = [];
  const gates: Gate[] = [];

  const startC = center(path[0]);
  const endC = center(path[path.length - 1]);
  const tee: Vec = { x: startC.x, y: startC.y + 22 };
  const cup: Vec = { x: endC.x + between(rand, -14, 14), y: endC.y + between(rand, -20, 8) };

  // Where the path doubles back next to itself: usually a wall, sometimes a
  // one-way gate that lets a brave shot skip ahead, otherwise left open.
  for (let i = 0; i < path.length; i++) {
    for (let j = i + 2; j < path.length; j++) {
      const a = path[i];
      const b = path[j];
      if (Math.abs(a.c - b.c) + Math.abs(a.r - b.r) !== 1) continue;
      const roll = rand();
      const edge = sharedEdge(a, b);
      if (roll < 0.6) {
        const { x: x0, y: y0 } = edge.a, { x: x1, y: y1 } = edge.b;
        blocks.push(x0 === x1 ? box(x0 - 4, y0, x0 + 4, y1) : box(x0, y0 - 4, x1, y0 + 4));
      } else if (roll < 0.85 && level >= 0.2) {
        gates.push({ ...edge, dir: { x: Math.sign(b.c - a.c), y: Math.sign(b.r - a.r) } });
      }
    }
  }

  // Pockets become a pond or a bunker. Water only from Wednesday on.
  for (const p of pockets) {
    const inset = 10;
    const r: Rect = { x: cellX(p.c) + inset, y: cellY(p.r) + inset, w: CW - inset * 2, h: CH - inset * 2 };
    (level >= 0.3 && rand() < 0.6 ? water : sand).push(r);
  }

  // Obstacles on the fairway, never on the tee or cup cell.
  const clearOf = (p: Vec, room: number) =>
    Math.hypot(p.x - tee.x, p.y - tee.y) > room + 30 &&
    Math.hypot(p.x - cup.x, p.y - cup.y) > room + 30 &&
    bumpers.every((b) => Math.hypot(p.x - b.x, p.y - b.y) > b.r + room + 20);
  const isStraight = (cell: Cell) => {
    const i = pathIndex.get(id(cell.c, cell.r));
    if (i === undefined || i === 0 || i === path.length - 1) return false;
    const a = path[i - 1], b = path[i + 1];
    return a.c === b.c || a.r === b.r;
  };
  const isWideCell = (cell: Cell) => wide.some((w) => w.c === cell.c && w.r === cell.r);
  const nextToWide = (cell: Cell) =>
    DIRS.some(({ dc, dr }) => wide.some((w) => w.c === cell.c + dc && w.r === cell.r + dr));

  const candidates = [...path.slice(1, -1), ...wide].sort(() => rand() - 0.5);
  const budget = 1 + Math.round(level * 2.5) + (rand() < 0.5 ? 1 : 0);
  let placed = 0;
  for (const cell of candidates) {
    if (placed >= budget) break;
    const cc = center(cell);
    const options: [string, number][] = [
      ['bumper', 3],
      ['post', isWideCell(cell) ? 0 : 2],
      ['sand', 2],
      ['slope', level >= 0.3 ? 2.5 : 0],
      ['windmill', level >= 0.5 && !windmills.length && isStraight(cell) && !nextToWide(cell) ? 4 : 0],
    ];
    const total = options.reduce((s, [, w]) => s + w, 0);
    let x = rand() * total;
    const kind = options.find(([, w]) => (x -= w) <= 0)?.[0] ?? 'bumper';

    if (kind === 'bumper') {
      const b = { x: cc.x + between(rand, -12, 12), y: cc.y + between(rand, -15, 15), r: between(rand, 14, 20) };
      if (!clearOf(b, b.r)) continue;
      bumpers.push(b);
    } else if (kind === 'post') {
      const s = between(rand, 12, 15); // square post, leaves a gap either side
      if (!clearOf(cc, s)) continue;
      blocks.push(box(cc.x - s, cc.y - s, cc.x + s, cc.y + s));
    } else if (kind === 'sand') {
      const w = between(rand, 0.5, 0.8) * CW;
      const h = between(rand, 0.35, 0.6) * CH;
      sand.push({ x: cc.x - w / 2, y: cc.y - h / 2, w, h });
    } else if (kind === 'slope') {
      const d = pick(rand, DIRS);
      const push = 130 + level * 150 + between(rand, 0, 40);
      slopes.push({ ...cellRect(cell), ax: d.dc * push, ay: d.dr * push });
    } else {
      windmills.push({
        x: cc.x,
        y: cc.y,
        len: between(rand, 33, 38),
        speed: (1.3 + level * 1.3) * (rand() < 0.5 ? -1 : 1),
        phase: rand() * Math.PI * 2,
      });
    }
    placed++;
  }

  let turns = 0;
  for (let i = 2; i < path.length; i++) {
    const d1 = [path[i - 1].c - path[i - 2].c, path[i - 1].r - path[i - 2].r];
    const d2 = [path[i].c - path[i - 1].c, path[i].r - path[i - 1].r];
    if (d1[0] !== d2[0] || d1[1] !== d2[1]) turns++;
  }
  const estimatedPar = Math.min(4, 2 + (turns >= 2 ? 1 : 0) + (path.length >= 10 ? 1 : 0));

  const hole: Hole = {
    name: `${pick(rand, ADJECTIVES)} ${pick(rand, NOUNS)}`,
    par: estimatedPar,
    tee,
    cup,
    boundary,
    blocks,
    bumpers,
    sand,
    water,
  };
  if (slopes.length) hole.slopes = slopes;
  if (windmills.length) hole.windmills = windmills;
  if (gates.length) hole.gates = gates;
  return { hole, estimatedPar };
}
