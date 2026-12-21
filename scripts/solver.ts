// A brute-force "perfect player": tries hundreds of shots from each spot and
// keeps the most promising landing spots for the next stroke.

import { BALL_R, inPolygon, inRect, makeCourse, simulateShot, type Hole, type Vec } from '../src/physics.ts';

const ANGLES = 120; // every 3 degrees
const POWERS = [0.15, 0.25, 0.35, 0.45, 0.55, 0.65, 0.8, 1];
const KEEP = 30; // landing spots explored per stroke

/** Walking distance to the cup around walls, so the search favours real progress. */
function distanceField(hole: Hole) {
  const C = 10, W = 40, H = 70;
  const free = (x: number, y: number) => {
    const p = { x: x * C + C / 2, y: y * C + C / 2 };
    return (
      inPolygon(p, hole.boundary) &&
      !hole.blocks.some((b) => inPolygon(p, b)) &&
      !hole.water.some((r) => inRect(p, r)) &&
      !hole.bumpers.some((b) => Math.hypot(p.x - b.x, p.y - b.y) < b.r + BALL_R)
    );
  };
  const dist = new Float64Array(W * H).fill(Infinity);
  const cx = Math.floor(hole.cup.x / C), cy = Math.floor(hole.cup.y / C);
  dist[cy * W + cx] = 0;
  const q = [[cx, cy]];
  for (let i = 0; i < q.length; i++) {
    const [x, y] = q[i];
    for (const [ax, ay] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + ax, ny = y + ay;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H || dist[ny * W + nx] !== Infinity || !free(nx, ny)) continue;
      dist[ny * W + nx] = dist[y * W + x] + 1;
      q.push([nx, ny]);
    }
  }
  return (v: Vec) => dist[Math.floor(v.y / C) * W + Math.floor(v.x / C)] ?? Infinity;
}

export type Solution = {
  /** Fewest strokes the perfect player needed (0 = not solved within maxStrokes). */
  best: number;
  /** Share of first shots that went straight in. */
  aceRate: number;
  /** Share of first shots that ended in water or out of bounds. */
  hazardRate: number;
};

export function solve(hole: Hole, maxStrokes = 4): Solution {
  const course = makeCourse(hole);
  const d = distanceField(hole);
  const total = ANGLES * POWERS.length;
  let frontier: Vec[] = [hole.tee];
  let best = 0, aces = 0, hazards = 0;
  for (let stroke = 1; stroke <= maxStrokes && !best; stroke++) {
    const seen = new Map<string, Vec>();
    for (const from of frontier) {
      for (let a = 0; a < ANGLES; a++) {
        for (let pi = 0; pi < POWERS.length; pi++) {
          const p = POWERS[pi];
          // Windmills depend on timing: shoot at a spread of moments.
          const startTime = ((a * 7 + pi * 3) % 8) * 0.37;
          const r = simulateShot(course, from, (a / ANGLES) * Math.PI * 2, p, startTime);
          if (r.result === 'sunk') {
            best = stroke;
            if (stroke === 1) aces++;
          } else if (r.result === 'stopped') {
            seen.set(`${Math.round(r.x / 12)},${Math.round(r.y / 12)}`, { x: r.x, y: r.y });
          } else if (stroke === 1) hazards++;
        }
      }
    }
    frontier = [...seen.values()].sort((u, v) => d(u) - d(v)).slice(0, KEEP);
  }
  return { best, aceRate: aces / total, hazardRate: hazards / total };
}
