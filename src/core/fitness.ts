import { toDay } from './days.ts';

export type Past = {
  day: string;
  meters: number;
  seconds: number;
  effort: number | null;
};

const RECENT_DAYS = 90;
const MIN_EFFORT_M = 3000;
const MIN_EFFORT_S = 8 * 60;
const FASTEST_PACE = 165;
const SLOWEST_RUN_PACE = 570;
const HIGHEST_VDOT = 80;
const FULL_EFFORT = 7;

export function isRun(run: { meters: number; seconds: number }): boolean {
  const pace = run.seconds / (run.meters / 1000);
  return run.meters >= 1000 && pace >= FASTEST_PACE && pace <= SLOWEST_RUN_PACE;
}

const oxygenCost = (metersPerMinute: number) =>
  -4.6 + 0.182258 * metersPerMinute + 0.000104 * metersPerMinute ** 2;

const sustainable = (minutes: number) =>
  0.8 +
  0.1894393 * Math.exp(-0.012778 * minutes) +
  0.2989558 * Math.exp(-0.1932605 * minutes);

export function vdot(meters: number, seconds: number): number {
  const minutes = seconds / 60;
  return oxygenCost(meters / minutes) / sustainable(minutes);
}

export function paceAt(fitness: number, fraction: number): number {
  const a = 0.000104;
  const b = 0.182258;
  const c = -4.6 - fitness * fraction;
  const metersPerMinute = (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a);
  return 60_000 / metersPerMinute;
}

export function raceSeconds(fitness: number, meters: number): number {
  let fast = meters / 10;
  let slow = meters;
  for (let i = 0; i < 50; i++) {
    const middle = (fast + slow) / 2;
    if (vdot(meters, middle) > fitness) fast = middle;
    else slow = middle;
  }
  return slow;
}

export function trainingPaces(fitness: number) {
  return {
    easy: paceAt(fitness, 0.7),
    steady: paceAt(fitness, 0.8),
    tempo: paceAt(fitness, 0.88),
    interval: paceAt(fitness, 0.975),
    fast: paceAt(fitness, 1.05),
  };
}

function recentScores(past: Past[], today: string): { run: Past; score: number; hard: boolean }[] {
  const now = toDay(today);
  return past
    .filter((run) => {
      const age = now - toDay(run.day);
      return (
        age >= 0 && age <= RECENT_DAYS && isRun(run) && run.meters >= MIN_EFFORT_M && run.seconds >= MIN_EFFORT_S
      );
    })
    .map((run) => ({
      run,
      score: vdot(run.meters, run.seconds),
      hard: run.effort === null || run.effort >= FULL_EFFORT,
    }))
    .filter(({ score }) => score <= HIGHEST_VDOT);
}

export function provenFitness(past: Past[], today: string): number {
  return Math.max(0, ...recentScores(past, today).map(({ score }) => score));
}

export function estimateFitness(
  past: Past[],
  today: string,
  best: { meters: number; seconds: number } | null,
): number | null {
  const recent = recentScores(past, today);
  if (!recent.some(({ hard }) => hard) && !best) return null;
  const scores = recent
    .map(({ score }) => score)
    .sort((a, b) => b - a)
    .slice(0, 2);
  const fromRuns = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null;
  const fromBest = best && isRun(best) ? Math.min(HIGHEST_VDOT, vdot(best.meters, best.seconds)) : null;
  if (fromRuns === null) return fromBest;
  return fromBest === null ? fromRuns : Math.max(fromRuns, fromBest);
}

export const RACES = [
  { name: '5 km', meters: 5000, longRun: 0 },
  { name: '10 km', meters: 10_000, longRun: 0 },
  { name: 'Half', meters: 21_097, longRun: 14_000 },
  { name: 'Marathon', meters: 42_195, longRun: 25_000 },
];

const LONG_RUN_DAYS = 42;
const MARGIN = 0.02;
const SLOWDOWN = 1.15;

export type Prediction = { name: string; range: [number, number] | null; longRun: number };

export function predictRaces(past: Past[], today: string): { from: Past; races: Prediction[] } | null {
  const recent = recentScores(past, today);
  if (!recent.some(({ hard }) => hard)) return null;
  const { run, score } = recent.reduce((best, other) => (other.score > best.score ? other : best));
  const now = toDay(today);
  const longest = Math.max(
    0,
    ...past
      .filter((other) => isRun(other) && toDay(other.day) <= now && now - toDay(other.day) <= LONG_RUN_DAYS)
      .map(({ meters }) => meters),
  );
  return {
    from: run,
    races: RACES.map(({ name, meters, longRun }) => {
      if (longest < longRun) return { name, range: null, longRun };
      const expected = raceSeconds(score, meters);
      const cautious = run.seconds * (meters / run.meters) ** SLOWDOWN;
      return { name, range: [expected * (1 - MARGIN), Math.max(expected * (1 + MARGIN), cautious)], longRun };
    }),
  };
}
