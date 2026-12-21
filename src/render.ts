// Drawing the course, ball and aim line onto a canvas.

import {
  BALL_R,
  COURSE_H,
  COURSE_W,
  CUP_R,
  WINDMILL_HUB,
  WINDMILL_THICK,
  windmillAngle,
  type Hole,
  type Rect,
  type Slope,
  type Vec,
} from './physics.ts';

const C = {
  outside: '#1d4d33',
  grassA: '#5cbf5f',
  grassB: '#54b257',
  wall: '#7a4e2d',
  wallTop: '#9c6a42',
  sand: '#ecd59a',
  sandDot: '#d6bb78',
  water: '#3aa0db',
  waterLine: '#7fcaf2',
  bumper: '#ff6b5b',
  bumperRing: '#fff3e6',
  cup: '#123',
  flag: '#ff4d4d',
  ball: '#ffffff',
  slope: 'rgba(20, 70, 30, 0.22)',
  slopeArrow: 'rgba(255, 255, 255, 0.45)',
  gate: '#ffd24a',
  millArm: '#f2efe6',
  millEdge: '#7a4e2d',
};

export type View = { scale: number; offX: number; offY: number; dpr: number };

export function fitView(cssW: number, cssH: number, dpr: number): View {
  const pad = 6;
  const scale = Math.min((cssW - pad * 2) / COURSE_W, (cssH - pad * 2) / COURSE_H);
  return {
    scale,
    offX: (cssW - COURSE_W * scale) / 2,
    offY: (cssH - COURSE_H * scale) / 2,
    dpr,
  };
}

function polyPath(ctx: CanvasRenderingContext2D, pts: Vec[]) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
}

function roundRect(ctx: CanvasRenderingContext2D, r: Rect, rad: number) {
  ctx.beginPath();
  ctx.roundRect(r.x, r.y, r.w, r.h, rad);
}

// Tiny seeded random so sand speckles don't flicker between frames.
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

/** The parts of the course that never move, drawn once to an offscreen canvas. */
export function drawCourse(ctx: CanvasRenderingContext2D, hole: Hole, time = 0) {
  ctx.fillStyle = C.outside;
  ctx.fillRect(-1000, -1000, COURSE_W + 2000, COURSE_H + 2000);

  // Striped fairway.
  ctx.save();
  polyPath(ctx, hole.boundary);
  ctx.clip();
  ctx.fillStyle = C.grassA;
  ctx.fillRect(0, 0, COURSE_W, COURSE_H);
  ctx.fillStyle = C.grassB;
  for (let y = -COURSE_W; y < COURSE_H + COURSE_W; y += 60) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(COURSE_W, y - COURSE_W * 0.35);
    ctx.lineTo(COURSE_W, y - COURSE_W * 0.35 + 30);
    ctx.lineTo(0, y + 30);
    ctx.fill();
  }

  for (const sl of hole.slopes ?? []) drawSlope(ctx, sl, time);

  // Sand.
  for (const s of hole.sand) {
    roundRect(ctx, s, 14);
    ctx.fillStyle = C.sand;
    ctx.fill();
    const r = rng(Math.round(s.x * 7 + s.y));
    ctx.fillStyle = C.sandDot;
    for (let i = 0; i < (s.w * s.h) / 90; i++) {
      ctx.fillRect(s.x + 4 + r() * (s.w - 8), s.y + 4 + r() * (s.h - 8), 1.6, 1.6);
    }
  }

  // Water, with gently moving ripples.
  for (const w of hole.water) {
    ctx.save();
    roundRect(ctx, w, 6);
    ctx.fillStyle = C.water;
    ctx.fill();
    ctx.clip();
    ctx.strokeStyle = C.waterLine;
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.6;
    for (let y = w.y + 10; y < w.y + w.h; y += 16) {
      ctx.beginPath();
      for (let x = w.x - 10; x <= w.x + w.w + 10; x += 6) {
        const yy = y + Math.sin(x * 0.08 + time * 2 + y) * 2.5;
        if (x === w.x - 10) ctx.moveTo(x, yy);
        else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();

  // Outer wall: drawn only outside the playing area so the ball touches its edge.
  ctx.save();
  ctx.beginPath();
  ctx.rect(-1000, -1000, COURSE_W + 2000, COURSE_H + 2000);
  polyPath(ctx, hole.boundary);
  ctx.clip('evenodd');
  polyPath(ctx, hole.boundary);
  ctx.lineJoin = 'round';
  ctx.strokeStyle = C.wall;
  ctx.lineWidth = 24;
  ctx.stroke();
  ctx.strokeStyle = C.wallTop;
  ctx.lineWidth = 8;
  ctx.stroke();
  ctx.restore();

  // Wall blocks.
  for (const b of hole.blocks) {
    polyPath(ctx, b);
    ctx.fillStyle = C.wall;
    ctx.fill();
    ctx.lineJoin = 'round';
    ctx.strokeStyle = C.wallTop;
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  // One-way gates: dashed line with arrows showing the way through.
  for (const g of hole.gates ?? []) {
    ctx.save();
    ctx.strokeStyle = C.gate;
    ctx.lineWidth = 3;
    ctx.setLineDash([7, 6]);
    ctx.lineDashOffset = -time * 20;
    ctx.beginPath();
    ctx.moveTo(g.a.x, g.a.y);
    ctx.lineTo(g.b.x, g.b.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = C.gate;
    const len = Math.hypot(g.b.x - g.a.x, g.b.y - g.a.y);
    const n = Math.max(1, Math.round(len / 40));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      chevron(ctx, g.a.x + (g.b.x - g.a.x) * t + g.dir.x * 9, g.a.y + (g.b.y - g.a.y) * t + g.dir.y * 9, Math.atan2(g.dir.y, g.dir.x), 6);
    }
    ctx.restore();
  }

  // Bumpers.
  for (const b of hole.bumpers) {
    ctx.beginPath();
    ctx.arc(b.x + 2, b.y + 3, b.r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.fillStyle = C.bumper;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = C.bumperRing;
    ctx.stroke();
  }

  for (const w of hole.windmills ?? []) {
    const t = windmillAngle(w, time);
    ctx.save();
    ctx.translate(w.x, w.y);
    // Faint circle showing where the arms sweep.
    ctx.beginPath();
    ctx.arc(0, 0, w.len + WINDMILL_THICK, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    ctx.fill();
    ctx.rotate(t);
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.fillRect(-w.len + 2, -WINDMILL_THICK + 3, w.len * 2, WINDMILL_THICK * 2);
    ctx.fillStyle = C.millArm;
    ctx.strokeStyle = C.millEdge;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-w.len, -WINDMILL_THICK, w.len * 2, WINDMILL_THICK * 2, WINDMILL_THICK);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, WINDMILL_HUB, 0, Math.PI * 2);
    ctx.fillStyle = C.flag;
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Tee mat.
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.beginPath();
  ctx.roundRect(hole.tee.x - 16, hole.tee.y - 16, 32, 32, 6);
  ctx.fill();

  // Cup.
  ctx.beginPath();
  ctx.arc(hole.cup.x, hole.cup.y, CUP_R + 2, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(hole.cup.x, hole.cup.y, CUP_R, 0, Math.PI * 2);
  ctx.fillStyle = C.cup;
  ctx.fill();
}

function chevron(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, size: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(size, 0);
  ctx.lineTo(-size * 0.6, -size);
  ctx.lineTo(-size * 0.1, 0);
  ctx.lineTo(-size * 0.6, size);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** Slopes: a shaded patch with arrows drifting downhill. */
function drawSlope(ctx: CanvasRenderingContext2D, s: Slope, time: number) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(s.x, s.y, s.w, s.h);
  ctx.clip();
  ctx.fillStyle = C.slope;
  ctx.fillRect(s.x, s.y, s.w, s.h);
  const angle = Math.atan2(s.ay, s.ax);
  const ux = Math.cos(angle), uy = Math.sin(angle);
  const spacing = 30;
  const drift = (time * 25) % spacing;
  const cx = s.x + s.w / 2, cy = s.y + s.h / 2;
  const reach = Math.hypot(s.w, s.h) / 2 + spacing;
  ctx.fillStyle = C.slopeArrow;
  for (let a = -reach; a <= reach; a += spacing) {
    for (let b = -reach; b <= reach; b += spacing) {
      const along = a + drift;
      ctx.globalAlpha = 0.9;
      chevron(ctx, cx + ux * along - uy * b, cy + uy * along + ux * b, angle, 6);
    }
  }
  ctx.restore();
}

export function drawFlag(ctx: CanvasRenderingContext2D, cup: Vec, time: number, lift: number) {
  // The flag lifts out of the cup as the ball gets close, like a real caddie.
  ctx.save();
  ctx.translate(cup.x, cup.y - lift * 18);
  ctx.globalAlpha = 1 - lift * 0.6;
  ctx.strokeStyle = '#eee';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -44);
  ctx.stroke();
  const wave = Math.sin(time * 4) * 3;
  ctx.fillStyle = C.flag;
  ctx.beginPath();
  ctx.moveTo(0, -44);
  ctx.quadraticCurveTo(14, -40 + wave, 26, -36 + wave);
  ctx.lineTo(0, -28);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function drawTrail(ctx: CanvasRenderingContext2D, trail: Vec[]) {
  if (trail.length < 2) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 1; i < trail.length; i++) {
    ctx.globalAlpha = (i / trail.length) * 0.35;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = BALL_R * 1.1 * (i / trail.length);
    ctx.beginPath();
    ctx.moveTo(trail[i - 1].x, trail[i - 1].y);
    ctx.lineTo(trail[i].x, trail[i].y);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawBall(ctx: CanvasRenderingContext2D, p: Vec, size = 1) {
  ctx.beginPath();
  ctx.ellipse(p.x + 2, p.y + 3, BALL_R * size, BALL_R * size * 0.8, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fill();
  const g = ctx.createRadialGradient(p.x - 2, p.y - 2, 1, p.x, p.y, BALL_R * size);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(1, '#d9dde3');
  ctx.beginPath();
  ctx.arc(p.x, p.y, BALL_R * size, 0, Math.PI * 2);
  ctx.fillStyle = g;
  ctx.fill();
}

/** Dotted aim line in the shot direction; longer and redder with more power. */
export function drawAim(ctx: CanvasRenderingContext2D, from: Vec, angle: number, power: number) {
  const len = 30 + power * 170;
  const dx = Math.cos(angle), dy = Math.sin(angle);
  const hue = 120 - power * 120; // green → yellow → red
  ctx.save();
  ctx.fillStyle = `hsl(${hue} 95% 60%)`;
  for (let d = BALL_R + 8; d < len; d += 11) {
    const r = 3.2 - (d / len) * 1.4;
    ctx.beginPath();
    ctx.arc(from.x + dx * d, from.y + dy * d, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Arrow head.
  const tx = from.x + dx * len, ty = from.y + dy * len;
  ctx.translate(tx, ty);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(10, 0);
  ctx.lineTo(-4, -7);
  ctx.lineTo(-4, 7);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Power ring around the ball.
  ctx.save();
  ctx.strokeStyle = `hsl(${hue} 95% 60%)`;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(from.x, from.y, BALL_R + 7, -Math.PI / 2, -Math.PI / 2 + power * Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}
