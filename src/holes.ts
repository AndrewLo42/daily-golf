import type { Hole, Rect, Vec } from './physics.ts';

// The course is 400 wide by 700 tall. Tee near the bottom, cup near the top.
// Holes rotate one per day; add more to the end of the list any time.

const box = (x0: number, y0: number, x1: number, y1: number): Vec[] => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];
const area = (x0: number, y0: number, x1: number, y1: number): Rect => ({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
const pts = (...xy: number[]): Vec[] => {
  const out: Vec[] = [];
  for (let i = 0; i < xy.length; i += 2) out.push({ x: xy[i], y: xy[i + 1] });
  return out;
};

export const HOLES: Hole[] = [
  {
    name: 'The Opener',
    par: 2,
    tee: { x: 200, y: 580 },
    cup: { x: 200, y: 140 },
    boundary: box(60, 60, 340, 640),
    blocks: [box(165, 330, 235, 370)],
    bumpers: [],
    sand: [],
    water: [],
  },
  {
    name: 'Dogleg',
    par: 3,
    tee: { x: 130, y: 580 },
    cup: { x: 290, y: 125 },
    boundary: pts(60, 640, 200, 640, 200, 200, 340, 200, 340, 60, 60, 60),
    blocks: [],
    bumpers: [],
    sand: [area(225, 150, 275, 196)],
    water: [],
  },
  {
    name: 'The Bridge',
    par: 3,
    tee: { x: 200, y: 590 },
    cup: { x: 200, y: 120 },
    boundary: box(50, 50, 350, 650),
    blocks: [],
    bumpers: [{ x: 200, y: 200, r: 22 }],
    sand: [],
    water: [area(50, 300, 160, 400), area(240, 300, 350, 400)],
  },
  {
    name: 'Pinball',
    par: 3,
    tee: { x: 200, y: 600 },
    cup: { x: 200, y: 110 },
    boundary: box(50, 50, 350, 650),
    blocks: [],
    bumpers: [
      { x: 130, y: 250, r: 20 },
      { x: 270, y: 250, r: 20 },
      { x: 200, y: 350, r: 20 },
      { x: 130, y: 450, r: 20 },
      { x: 270, y: 450, r: 20 },
    ],
    sand: [],
    water: [],
  },
  {
    name: 'Zigzag',
    par: 3,
    tee: { x: 120, y: 600 },
    cup: { x: 290, y: 110 },
    boundary: box(50, 50, 350, 650),
    blocks: [box(50, 430, 250, 450), box(150, 250, 350, 270)],
    bumpers: [],
    sand: [],
    water: [],
  },
  {
    name: 'Beach Day',
    par: 2,
    tee: { x: 200, y: 590 },
    cup: { x: 200, y: 120 },
    boundary: box(70, 60, 330, 640),
    blocks: [],
    bumpers: [{ x: 200, y: 350, r: 26 }],
    sand: [area(70, 300, 170, 400), area(230, 300, 330, 400)],
    water: [],
  },
  {
    name: 'The Funnel',
    par: 2,
    tee: { x: 200, y: 600 },
    cup: { x: 200, y: 100 },
    boundary: pts(40, 650, 360, 650, 360, 350, 240, 200, 240, 60, 160, 60, 160, 200, 40, 350),
    blocks: [pts(200, 420, 255, 510, 145, 510)],
    bumpers: [],
    sand: [],
    water: [],
  },
  {
    name: 'Hairpin',
    par: 3,
    tee: { x: 120, y: 590 },
    cup: { x: 280, y: 560 },
    boundary: box(50, 60, 350, 650),
    blocks: [box(190, 220, 210, 650)],
    bumpers: [],
    sand: [area(165, 70, 235, 115)],
    water: [],
  },
  {
    name: 'The Moat',
    par: 3,
    tee: { x: 200, y: 600 },
    cup: { x: 200, y: 150 },
    boundary: box(60, 50, 340, 650),
    blocks: [],
    bumpers: [{ x: 200, y: 420, r: 24 }],
    sand: [],
    water: [
      area(100, 60, 300, 100),
      area(100, 100, 150, 200),
      area(250, 100, 300, 200),
      area(100, 200, 180, 240),
      area(220, 200, 300, 240),
    ],
  },
];
