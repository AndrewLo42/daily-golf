import './style.css';
import { makeCourse, nearWindmill, step, STEP, MAX_SPEED, type Ball, type Vec } from './physics.ts';
import {
  todayNumber,
  holeFor,
  load,
  save,
  MAX_STROKES,
  scoreName,
  scoreEmoji,
  shareText,
  msUntilTomorrow,
  difficultyFor,
  isGenerated,
  levelLabel,
  type Saved,
} from './daily.ts';
import { fitView, drawCourse, drawFlag, drawTrail, drawBall, drawAim, type View } from './render.ts';
import { sfx, unlockAudio, buzz } from './sound.ts';
import { generateHole } from './generator.ts';

// ---------- Which hole ----------
//   (no params)  today's hole, saved
//   ?day=4       a past day's hole, saved, so it shows up in the Past holes list
//   ?day=40      a future day: practice only, nothing saved (for testing)
//   ?seed=123    preview a freshly generated hole (par is a rough guess)
//   ?seed=123&level=0.9  ... at a difficulty from 0 (Monday-easy) to 1 (Sunday-hard)
const params = new URLSearchParams(location.search);
const today = todayNumber();
const seed = params.has('seed') ? Math.floor(Number(params.get('seed'))) || 0 : null;
const requested = params.has('day') ? Math.max(1, Math.floor(Number(params.get('day'))) || 1) : null;
type Mode = 'today' | 'past' | 'practice';
const mode: Mode =
  seed !== null ? 'practice' : requested === null || requested === today ? 'today' : requested < today ? 'past' : 'practice';
const practice = mode === 'practice';
const day = requested ?? today;
const level = seed !== null ? Math.min(1, Math.max(0, Number(params.get('level') ?? 0.5) || 0)) : null;
const hole = seed !== null ? generateHole(seed, level ?? 0.5).hole : holeFor(day);
const course = makeCourse(hole);

const fresh = (): Saved => ({
  day,
  strokes: 0,
  ball: { ...hole.tee },
  marks: [],
  finished: false,
  sunk: false,
  ...(mode === 'past' ? { late: true } : {}),
});
const state: Saved = (practice ? null : load(day)) ?? fresh();
const persist = () => {
  if (!practice) save(state);
};

// ---------- Page elements ----------
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const stage = $('stage');
const canvas = $<HTMLCanvasElement>('course');
const ctx = canvas.getContext('2d')!;
const toastEl = $('toast');
const hintEl = $('hint');
const resultEl = $('result');

$('day').textContent =
  seed !== null ? `Seed ${seed}` : mode === 'past' ? `#${day} · Past hole` : practice ? `Practice · #${day}` : `#${day}`;
$('hole-name').textContent = hole.name;
const difficulty = level !== null ? levelLabel(level) : isGenerated(day) ? difficultyFor(day).label : null;
$('par').textContent = (seed !== null ? `Par ~${hole.par}` : `Par ${hole.par}`) + (difficulty ? ` · ${difficulty}` : '');
const strokesEl = $('strokes');

// ---------- Game state ----------
type Phase = 'aim' | 'rolling' | 'sinking' | 'splash' | 'done';
const ball: Ball = { x: state.ball.x, y: state.ball.y, vx: 0, vy: 0, impact: 0, still: 0 };
let phase: Phase = state.finished ? 'done' : 'aim';
let shotFrom: Vec = { ...state.ball };
let trail: Vec[] = [];
let aim: { start: Vec; angle: number; power: number } | null = null;
let timer = 0; // seconds spent in the current sinking/splash animation
let stepCount = 0;
let view: View = fitView(1, 1, 1);

function updateHud() {
  strokesEl.textContent = `Strokes ${state.strokes}`;
}
updateHud();

let toastTimer = 0;
function toast(msg: string) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl.classList.remove('show'), 1400);
}

// ---------- Aiming: drag back from anywhere, release to putt ----------
const FULL_PULL = 160; // course units of drag for full power

function toCourse(e: PointerEvent): Vec {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left - view.offX) / view.scale, y: (e.clientY - r.top - view.offY) / view.scale };
}

stage.addEventListener('pointerdown', (e) => {
  unlockAudio();
  if (phase !== 'aim' || (e.target as HTMLElement).closest('button')) return;
  stage.setPointerCapture(e.pointerId);
  aim = { start: toCourse(e), angle: 0, power: 0 };
  hintEl.classList.add('hidden');
});

stage.addEventListener('pointermove', (e) => {
  if (!aim) return;
  const p = toCourse(e);
  const px = aim.start.x - p.x;
  const py = aim.start.y - p.y;
  aim.angle = Math.atan2(py, px);
  aim.power = Math.min(Math.hypot(px, py) / FULL_PULL, 1);
});

stage.addEventListener('pointerup', () => {
  if (!aim) return;
  const { angle, power } = aim;
  aim = null;
  if (power < 0.06) return; // tiny drags cancel the shot
  shoot(angle, power);
});
stage.addEventListener('pointercancel', () => (aim = null));

function shoot(angle: number, power: number) {
  shotFrom = { x: ball.x, y: ball.y };
  ball.vx = Math.cos(angle) * power * MAX_SPEED;
  ball.vy = Math.sin(angle) * power * MAX_SPEED;
  state.strokes++;
  state.marks.push('shot');
  state.ball = { ...shotFrom }; // if the page reloads mid-roll, the ball returns here
  persist();
  updateHud();
  trail = [{ ...shotFrom }];
  phase = 'rolling';
  sfx.putt(power);
  buzz(10);
}

// ---------- Outcomes ----------
function onStopped() {
  phase = 'aim';
  state.ball = { x: ball.x, y: ball.y };
  if (state.strokes >= MAX_STROKES) return finish(false);
  persist();
}

function onSunk() {
  phase = 'sinking';
  timer = 0;
  sfx.sink();
  buzz(40);
  finish(true);
}

function onSplash(kind: 'water' | 'out') {
  phase = 'splash';
  timer = 0;
  state.strokes++; // penalty stroke
  state.marks[state.marks.length - 1] = 'splash';
  updateHud();
  sfx.splash();
  buzz(30);
  toast(kind === 'water' ? 'Splash! +1 stroke' : 'Out of bounds! +1 stroke');
}

function afterSplash() {
  ball.x = shotFrom.x;
  ball.y = shotFrom.y;
  ball.vx = ball.vy = 0;
  trail = [];
  onStopped();
}

function finish(sunk: boolean) {
  state.finished = true;
  state.sunk = sunk;
  state.ball = { x: ball.x, y: ball.y };
  persist();
  if (!sunk) phase = 'done';
  setTimeout(showResult, sunk ? 900 : 300);
}

// ---------- Result card ----------
function showResult() {
  phase = 'done';
  $('r-emoji').textContent = scoreEmoji(state.strokes, hole.par, state.sunk);
  $('r-title').textContent = scoreName(state.strokes, hole.par, state.sunk);
  $('r-detail').textContent = state.sunk
    ? `${state.strokes} stroke${state.strokes === 1 ? '' : 's'} · par ${hole.par}`
    : `Out of strokes (max ${MAX_STROKES}) · par ${hole.par}`;
  $('r-row').textContent =
    state.marks.map((m) => (m === 'splash' ? '💦' : '🏌️')).join('') + (state.sunk ? '⛳' : '❌');
  $('r-next').hidden = !practice;
  $('r-past').hidden = practice || today < 2;
  $('r-today').hidden = mode !== 'past';
  $('r-countdown').hidden = mode !== 'today';
  resultEl.hidden = false;
  tickCountdown();
}

$('r-share').addEventListener('click', async () => {
  const text = `${shareText(state, hole.par, hole.name)}\n${location.origin}${location.pathname}`;
  const btn = $('r-share');
  try {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      await navigator.share({ text });
      return;
    }
    await navigator.clipboard.writeText(text);
    btn.textContent = 'Copied!';
  } catch {
    btn.textContent = 'Could not share';
  }
  setTimeout(() => (btn.textContent = 'Share'), 1600);
});

$('r-view').addEventListener('click', () => {
  resultEl.hidden = true;
  $('show-result').hidden = false;
});
$('show-result').addEventListener('click', () => {
  $('show-result').hidden = true;
  resultEl.hidden = false;
});
$('r-past').addEventListener('click', openPastHoles);
$('past-btn').addEventListener('click', openPastHoles);
$('past-close').addEventListener('click', () => ($('past').hidden = true));
$('r-today').addEventListener('click', () => (location.search = ''));
$('past-btn').hidden = practice || today < 2;

// ---------- Past holes ----------
// Every hole stays in the schedule, so any earlier day can be played again.
// Days you missed count as "played late"; days you already finished show your score.
const PAST_DAYS = 30;

function openPastHoles() {
  const list = $('past-list');
  list.replaceChildren();
  let played = 0;
  const first = Math.max(1, today - PAST_DAYS);
  for (let d = today; d >= first; d--) {
    const h = holeFor(d);
    const saved = load(d);
    if (saved?.finished) played++;
    const row = document.createElement('button');
    row.className = 'past-row' + (d === day ? ' current' : '');
    const when = d === today ? 'Today' : difficultyFor(d).weekday.slice(0, 3);
    const level = isGenerated(d) ? ` · ${difficultyFor(d).label}` : '';
    let status = 'Play';
    let statusClass = 'todo';
    if (saved?.finished) {
      status = `${scoreEmoji(saved.strokes, h.par, saved.sunk)} ${saved.sunk ? saved.strokes : 'X'}`;
      statusClass = 'done';
    } else if (saved && saved.strokes > 0) {
      status = 'Resume';
    }
    const left = document.createElement('span');
    left.className = 'past-info';
    const title = document.createElement('strong');
    title.textContent = `#${d} ${h.name}`;
    const sub = document.createElement('small');
    sub.textContent = `${when} · Par ${h.par}${level}${saved?.late && saved.finished ? ' · played late' : ''}`;
    left.append(title, sub);
    const right = document.createElement('span');
    right.className = `past-status ${statusClass}`;
    right.textContent = status;
    row.append(left, right);
    row.addEventListener('click', () => {
      location.search = d === today ? '' : `?day=${d}`;
    });
    list.append(row);
  }
  $('past-summary').textContent = `You've finished ${played} of the last ${today - first + 1} holes`;
  resultEl.hidden = true;
  $('past').hidden = false;
}

$('r-next').addEventListener('click', () => {
  location.search = seed !== null ? `?seed=${seed + 1}` : `?day=${day + 1}`;
});

function tickCountdown() {
  const ms = msUntilTomorrow();
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms / 60_000) % 60);
  const s = Math.floor((ms / 1000) % 60);
  const pad = (n: number) => String(n).padStart(2, '0');
  $('r-countdown').textContent = `Next hole in ${h}:${pad(m)}:${pad(s)}`;
}
setInterval(() => {
  if (!resultEl.hidden) tickCountdown();
  // A new day started while the page was open: load the new hole.
  if (mode === 'today' && todayNumber() !== day && phase !== 'rolling') location.reload();
}, 1000);

// ---------- Main loop ----------
let acc = 0;
let last = performance.now();
let time = 0;

const hasWindmills = (hole.windmills ?? []).length > 0;

function update(dt: number) {
  if (phase === 'sinking' || phase === 'splash') {
    timer += dt;
    if (phase === 'splash' && timer > 0.8) afterSplash();
  }

  // Time moves in fixed steps all the time, so windmills keep turning while you aim.
  acc += dt;
  while (acc >= STEP) {
    acc -= STEP;
    time += STEP;

    // A windmill arm can knock a resting ball. It rolls on with no stroke added.
    if (phase === 'aim' && hasWindmills && nearWindmill(course, ball)) {
      step(course, ball, time);
      if (ball.vx || ball.vy) {
        aim = null;
        trail = [{ x: ball.x, y: ball.y }];
        phase = 'rolling';
        sfx.wall(ball.impact * 3);
      }
      continue;
    }
    if (phase !== 'rolling') continue;

    const result = step(course, ball, time);
    if (ball.impact > 40) {
      const nearBumper = hole.bumpers.some((b) => Math.hypot(ball.x - b.x, ball.y - b.y) < b.r + 10);
      if (nearBumper) sfx.bumper();
      else sfx.wall(ball.impact);
    }
    if (++stepCount % 3 === 0) {
      trail.push({ x: ball.x, y: ball.y });
      if (trail.length > 40) trail.shift();
    }
    if (result === 'stopped') onStopped();
    else if (result === 'sunk') onSunk();
    else if (result === 'water' || result === 'out') onSplash(result);
  }
}

function render() {
  const { dpr, scale, offX, offY } = view;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * offX, dpr * offY);

  drawCourse(ctx, hole, time);
  drawTrail(ctx, trail);

  const distToCup = Math.hypot(ball.x - hole.cup.x, ball.y - hole.cup.y);
  const sunkNow = phase === 'sinking' || (phase === 'done' && state.sunk);

  if (phase === 'splash') {
    drawBall(ctx, ball, Math.max(0, 1 - timer * 2.5));
  } else if (phase === 'sinking') {
    drawBall(ctx, ball, Math.max(0, 1 - timer * 3));
  } else if (!sunkNow) {
    drawBall(ctx, ball);
  }

  if (phase === 'aim' && aim && aim.power >= 0.06) drawAim(ctx, ball, aim.angle, aim.power);

  // Gentle pulse around the ball before the first putt, so people know to start there.
  if (phase === 'aim' && !aim && state.strokes === 0) {
    const t = (time % 1.4) / 1.4;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, 9 + t * 18, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255,255,255,${0.6 * (1 - t)})`;
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  const lift = sunkNow ? 1 : Math.max(0, Math.min(1, 1 - (distToCup - 20) / 90));
  drawFlag(ctx, hole.cup, time, lift);
}

function frame(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  update(dt);
  render();
  requestAnimationFrame(frame);
}

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const w = stage.clientWidth;
  const h = stage.clientHeight;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  view = fitView(w, h, dpr);
}
new ResizeObserver(resize).observe(stage);
resize();

if (state.finished) {
  if (state.sunk) {
    ball.x = hole.cup.x;
    ball.y = hole.cup.y;
  }
  hintEl.classList.add('hidden');
  showResult();
} else if (state.strokes > 0) {
  hintEl.classList.add('hidden');
}

requestAnimationFrame(frame);
