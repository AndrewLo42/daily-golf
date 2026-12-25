// Which hole is today's, saving progress, and building the share text.

import { HOLES } from './holes.ts';
import { GENERATED } from './generated-holes.ts';

// Day #1 of Daily Golf. Everyone gets the same hole on the same calendar day.
const LAUNCH = Date.UTC(2026, 11, 16); // months are 0-based: 11 = December

export function todayNumber(now = new Date()): number {
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(1, Math.floor((today - LAUNCH) / 86_400_000) + 1);
}

/** True when that day has a generated (rather than hand-made) hole. */
export function isGenerated(dayNumber: number) {
  return GENERATED.some((g) => g.day === dayNumber);
}

// ---------- Weekly difficulty ----------
// Easy at the start of the week, hardest at the weekend.
// level goes from 0 (easiest) to 1 (hardest) and steers the generator.
const WEEK = [
  { name: 'Sunday', level: 1.0 },
  { name: 'Monday', level: 0.0 },
  { name: 'Tuesday', level: 0.2 },
  { name: 'Wednesday', level: 0.4 },
  { name: 'Thursday', level: 0.55 },
  { name: 'Friday', level: 0.7 },
  { name: 'Saturday', level: 0.85 },
];

export function levelLabel(level: number) {
  if (level < 0.3) return 'Easy';
  if (level < 0.6) return 'Medium';
  if (level < 0.8) return 'Tricky';
  return 'Hard';
}

export function difficultyFor(dayNumber: number) {
  const weekday = new Date(LAUNCH + (dayNumber - 1) * 86_400_000).getUTCDay();
  const { name, level } = WEEK[weekday];
  return { weekday: name, level, label: levelLabel(level) };
}

/** A generated hole if one is scheduled for that day, otherwise a hand-made one. */
export function holeFor(dayNumber: number) {
  const generated = GENERATED.find((g) => g.day === dayNumber);
  return generated ? generated.hole : HOLES[(dayNumber - 1) % HOLES.length];
}

/** Milliseconds until the next local midnight, when a new hole unlocks. */
export function msUntilTomorrow(now = new Date()): number {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return next.getTime() - now.getTime();
}

/** One entry per stroke: a normal shot, or a shot that ended in water. */
export type Mark = 'shot' | 'splash';

export type Saved = {
  day: number;
  strokes: number;
  ball: { x: number; y: number };
  marks: Mark[];
  finished: boolean;
  sunk: boolean;
  /** Started after its own day was over, from the Past holes list. */
  late?: boolean;
};

const key = (day: number) => `daily-golf:${day}`;

export function load(day: number): Saved | null {
  try {
    const raw = localStorage.getItem(key(day));
    return raw ? (JSON.parse(raw) as Saved) : null;
  } catch {
    return null;
  }
}

export function save(state: Saved) {
  try {
    localStorage.setItem(key(state.day), JSON.stringify(state));
  } catch {
    // Private browsing or storage full: the game still works, it just won't remember.
  }
}

export const MAX_STROKES = 8;

export function scoreName(strokes: number, par: number, sunk: boolean): string {
  if (!sunk) return 'Picked up';
  if (strokes === 1) return 'Hole in one!';
  const diff = strokes - par;
  const names: Record<number, string> = {
    [-3]: 'Albatross',
    [-2]: 'Eagle',
    [-1]: 'Birdie',
    0: 'Par',
    1: 'Bogey',
    2: 'Double bogey',
    3: 'Triple bogey',
  };
  return names[diff] ?? `+${diff}`;
}

export function scoreEmoji(strokes: number, par: number, sunk: boolean): string {
  if (!sunk) return '🫠';
  if (strokes === 1) return '🤯';
  const diff = strokes - par;
  if (diff <= -2) return '🦅';
  if (diff === -1) return '🐦';
  if (diff === 0) return '👌';
  if (diff === 1) return '😬';
  return '💀';
}

export function shareText(s: Saved, par: number, holeName: string): string {
  const row = s.marks.map((m) => (m === 'splash' ? '💦' : '🏌️')).join('') + (s.sunk ? '⛳' : '❌');
  const score = s.sunk ? `${s.strokes}/${par}` : `X/${par}`;
  return [
    `Daily Golf #${s.day} ⛳ ${holeName}${s.late ? ' (played late)' : ''}`,
    `${scoreEmoji(s.strokes, par, s.sunk)} ${scoreName(s.strokes, par, s.sunk)} · ${score}`,
    row,
  ].join('\n');
}
