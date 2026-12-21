// Checks every hand-made hole is playable. Run with: npm run test:holes
import { HOLES } from '../src/holes.ts';
import { solve } from './solver.ts';

const only = process.argv[2] ? Number(process.argv[2]) : null;

HOLES.forEach((hole, idx) => {
  if (only !== null && only !== idx) return;
  const { best, aceRate } = solve(hole);
  const verdict = !best ? 'NOT SOLVED in 4' : best <= hole.par ? 'ok' : 'harder than par';
  console.log(
    `#${idx} ${hole.name.padEnd(12)} par ${hole.par}  best ${best || '-'}  aces ${(aceRate * 100).toFixed(1)}%  ${verdict}`,
  );
});
