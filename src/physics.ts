// Course geometry and ball physics. Pure logic, no drawing, so the same code
// runs in the game and in the hole-tester script.

export type Vec = { x: number; y: number };
export type Rect = { x: number; y: number; w: number; h: number };
export type Circle = { x: number; y: number; r: number };

/** A tilted patch of green that keeps pushing the ball in one direction. */
export type Slope = Rect & { ax: number; ay: number };
/** A spinning bar. `len` is the length of each arm from the hub, `speed` is radians per second. */
export type Windmill = { x: number; y: number; len: number; speed: number; phase: number };
/** A wall the ball can only cross in one direction: along `dir` (a unit vector). */
export type Gate = { a: Vec; b: Vec; dir: Vec };

export type Hole = {
  name: string;
  par: number;
  tee: Vec;
  cup: Vec;
  /** Outer wall of the course, as a closed polygon. The ball stays inside. */
  boundary: Vec[];
  /** Solid wall blocks inside the course, each a closed polygon. */
  blocks: Vec[][];
  /** Round bumpers that bounce the ball harder than walls. */
  bumpers: Circle[];
  /** Sand slows the ball down a lot. */
  sand: Rect[];
  /** Rolling into water costs a stroke and sends the ball back. */
  water: Rect[];
  slopes?: Slope[];
  windmills?: Windmill[];
  gates?: Gate[];
};

export type Ball = { x: number; y: number; vx: number; vy: number; impact: number; still: number };
export type StepResult = 'rolling' | 'stopped' | 'sunk' | 'water' | 'out';

export const COURSE_W = 400;
export const COURSE_H = 700;
export const BALL_R = 7;
export const CUP_R = 11;
export const MAX_SPEED = 950; // course units per second, at full power
export const STEP = 1 / 240; // fixed physics step, so every device plays the same
export const WINDMILL_HUB = 9;
export const WINDMILL_THICK = 4; // half-thickness of a windmill arm

const SINK_SPEED = 430; // faster than this and the ball skips over the cup
const STOP_SPEED = 6;
const WALL_BOUNCE = 0.72;
const BUMPER_BOUNCE = 1.0;
const WINDMILL_BOUNCE = 0.8;

type Seg = { a: Vec; b: Vec };

export type Course = {
  hole: Hole;
  segs: Seg[];
  slopes: Slope[];
  windmills: Windmill[];
  gates: Gate[];
};

export function makeCourse(hole: Hole): Course {
  const segs: Seg[] = [];
  const addPoly = (pts: Vec[]) => {
    for (let i = 0; i < pts.length; i++) segs.push({ a: pts[i], b: pts[(i + 1) % pts.length] });
  };
  addPoly(hole.boundary);
  hole.blocks.forEach(addPoly);
  return { hole, segs, slopes: hole.slopes ?? [], windmills: hole.windmills ?? [], gates: hole.gates ?? [] };
}

export function inRect(p: Vec, r: Rect): boolean {
  return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}

export function inPolygon(p: Vec, pts: Vec[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Angle of a windmill's arms at a given time. */
export function windmillAngle(w: Windmill, time: number) {
  return w.phase + w.speed * time;
}

/** Ends of a windmill's bar at a given time. */
export function windmillBar(w: Windmill, time: number): Seg {
  const t = windmillAngle(w, time);
  const ux = Math.cos(t) * w.len, uy = Math.sin(t) * w.len;
  return { a: { x: w.x - ux, y: w.y - uy }, b: { x: w.x + ux, y: w.y + uy } };
}

function closest(p: Vec, a: Vec, b: Vec): Vec {
  const ex = b.x - a.x, ey = b.y - a.y;
  const len2 = ex * ex + ey * ey;
  let t = len2 ? ((p.x - a.x) * ex + (p.y - a.y) * ey) / len2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return { x: a.x + ex * t, y: a.y + ey * t };
}

/** Bounce off a surface with normal (nx, ny) that is itself moving at (sx, sy). */
function bounce(ball: Ball, nx: number, ny: number, e: number, sx = 0, sy = 0) {
  const rvx = ball.vx - sx, rvy = ball.vy - sy;
  const vn = rvx * nx + rvy * ny;
  if (vn < 0) {
    ball.vx -= (1 + e) * vn * nx;
    ball.vy -= (1 + e) * vn * ny;
    ball.impact = Math.max(ball.impact, -vn);
  }
}

/** Advance the ball by one fixed step. `time` drives moving pieces like windmills. */
export function step(course: Course, ball: Ball, time = 0): StepResult {
  const { hole } = course;
  ball.impact = 0;

  // Slopes push the ball downhill.
  let onSlope = false;
  for (const s of course.slopes) {
    if (inRect(ball, s)) {
      ball.vx += s.ax * STEP;
      ball.vy += s.ay * STEP;
      onSlope = true;
    }
  }

  // Friction: sand is much grippier than grass.
  let speed = Math.hypot(ball.vx, ball.vy);
  if (speed > 0) {
    const sandy = hole.sand.some((r) => inRect(ball, r));
    const k = sandy ? 3.4 : 0.7;
    const decel = sandy ? 420 : 85;
    const next = Math.max(0, speed - (speed * k + decel) * STEP);
    const s = next / speed;
    ball.vx *= s;
    ball.vy *= s;
    speed = next;
  }

  // The cup pulls a slow ball in when it rolls over the lip.
  const dx = hole.cup.x - ball.x;
  const dy = hole.cup.y - ball.y;
  const d = Math.hypot(dx, dy);
  if (d < CUP_R && speed < SINK_SPEED) {
    ball.vx += (dx / (d || 1)) * 1400 * STEP;
    ball.vy += (dy / (d || 1)) * 1400 * STEP;
  }

  ball.x += ball.vx * STEP;
  ball.y += ball.vy * STEP;

  // Walls (outer boundary and blocks).
  for (const { a, b } of course.segs) {
    const q = closest(ball, a, b);
    const ox = ball.x - q.x, oy = ball.y - q.y;
    const dist = Math.hypot(ox, oy);
    if (dist < BALL_R && dist > 1e-6) {
      const nx = ox / dist, ny = oy / dist;
      ball.x = q.x + nx * BALL_R;
      ball.y = q.y + ny * BALL_R;
      bounce(ball, nx, ny, WALL_BOUNCE);
    }
  }

  // One-way gates: solid only to a ball that is past the gate and rolling back.
  for (const g of course.gates) {
    const q = closest(ball, g.a, g.b);
    const ox = ball.x - q.x, oy = ball.y - q.y;
    const dist = Math.hypot(ox, oy);
    const side = ox * g.dir.x + oy * g.dir.y;
    if (dist < BALL_R && dist > 1e-6 && side > 0) {
      const nx = ox / dist, ny = oy / dist;
      if (ball.vx * nx + ball.vy * ny < 0) {
        ball.x = q.x + nx * BALL_R;
        ball.y = q.y + ny * BALL_R;
        bounce(ball, nx, ny, WALL_BOUNCE);
      }
    }
  }

  // Bumpers, plus the hub of each windmill (a small fixed post).
  const posts = course.windmills.length
    ? [...hole.bumpers, ...course.windmills.map((w) => ({ x: w.x, y: w.y, r: WINDMILL_HUB }))]
    : hole.bumpers;
  for (const c of posts) {
    const ox = ball.x - c.x, oy = ball.y - c.y;
    const dist = Math.hypot(ox, oy);
    const min = c.r + BALL_R;
    if (dist < min && dist > 1e-6) {
      const nx = ox / dist, ny = oy / dist;
      ball.x = c.x + nx * min;
      ball.y = c.y + ny * min;
      bounce(ball, nx, ny, c.r === WINDMILL_HUB ? WALL_BOUNCE : BUMPER_BOUNCE);
    }
  }

  // Windmill arms: moving walls that can whack the ball along.
  for (const w of course.windmills) {
    const bar = windmillBar(w, time);
    const q = closest(ball, bar.a, bar.b);
    const ox = ball.x - q.x, oy = ball.y - q.y;
    const dist = Math.hypot(ox, oy);
    const min = BALL_R + WINDMILL_THICK;
    if (dist < min && dist > 1e-6) {
      const nx = ox / dist, ny = oy / dist;
      ball.x = q.x + nx * min;
      ball.y = q.y + ny * min;
      // Speed of the arm at the contact point.
      const rx = q.x - w.x, ry = q.y - w.y;
      bounce(ball, nx, ny, WINDMILL_BOUNCE, -w.speed * ry, w.speed * rx);
      ball.impact = Math.max(ball.impact, 1);
    }
  }

  // Safety net: if the ball ever escapes the course, treat it as out of bounds.
  if (!inPolygon(ball, hole.boundary) || hole.blocks.some((p) => inPolygon(ball, p))) return 'out';
  if (hole.water.some((r) => inRect(ball, r))) return 'water';

  const nd = Math.hypot(hole.cup.x - ball.x, hole.cup.y - ball.y);
  const nspeed = Math.hypot(ball.vx, ball.vy);
  if (nd < CUP_R - BALL_R * 0.4 && nspeed < SINK_SPEED) {
    ball.x = hole.cup.x;
    ball.y = hole.cup.y;
    ball.vx = ball.vy = 0;
    return 'sunk';
  }
  if (onSlope) {
    // On a slope the ball keeps rolling, unless it's stuck against a wall.
    ball.still = nspeed < 20 ? ball.still + STEP : 0;
    if (ball.still > 0.6) {
      ball.vx = ball.vy = 0;
      ball.still = 0;
      return 'stopped';
    }
    return 'rolling';
  }
  ball.still = 0;
  if (nspeed < STOP_SPEED) {
    ball.vx = ball.vy = 0;
    return 'stopped';
  }
  return 'rolling';
}

/** Is a resting ball where a windmill arm could reach it? */
export function nearWindmill(course: Course, p: Vec) {
  return course.windmills.some((w) => Math.hypot(p.x - w.x, p.y - w.y) < w.len + BALL_R + WINDMILL_THICK + 2);
}

/** Run a whole shot to completion. Used by the hole tester. */
export function simulateShot(
  course: Course,
  from: Vec,
  angle: number,
  power: number,
  startTime = 0,
  maxSteps = 240 * 20,
) {
  const ball: Ball = {
    x: from.x,
    y: from.y,
    vx: Math.cos(angle) * power * MAX_SPEED,
    vy: Math.sin(angle) * power * MAX_SPEED,
    impact: 0,
    still: 0,
  };
  let time = startTime;
  for (let i = 0; i < maxSteps; i++) {
    time += STEP;
    const r = step(course, ball, time);
    if (r !== 'rolling') return { result: r, x: ball.x, y: ball.y };
  }
  return { result: 'stopped' as StepResult, x: ball.x, y: ball.y };
}
