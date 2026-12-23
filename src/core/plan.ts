import { addDays, fromDay, mondayOf, toDay } from './days.ts';
import { estimateFitness, isRun, raceSeconds, trainingPaces, vdot, type Past } from './fitness.ts';
import { formatClock } from './format.ts';
import type { Step } from './goal.ts';

export type PlanGoal = {
  meters: number;
  targetSeconds: number | null;
  raceDate: string;
  startDate: string;
  days: number[];
  longDay: number;
  best: { meters: number; seconds: number } | null;
};

export type Pause = { from: string; to: string | null };

export type Workout = {
  date: string;
  kind: 'easy' | 'long' | 'tempo' | 'intervals' | 'race';
  meters: number;
  pace: number;
  why: string;
  steps: Step[];
};

export type GoalCheck = {
  ok: boolean;
  fitness: number | null;
  predicted: [number, number] | null;
  message: string;
  saferDate: string | null;
};

const DEFAULT_FITNESS = 30;
const STARTING_CAP_M = 3000;
const SPIKE_LIMIT = 1.1;
const SPIKE_WINDOW_DAYS = 30;
const HARD_EFFORT = 7;
const MAX_WEEKS = 52;
const WEEKS_PER_FITNESS_POINT = 5;
const MAX_FITNESS_GAIN = 6;

const profiles = [
  { upTo: 5000, longPeak: 8000, weekPeak: 30_000, taper: 1, ready: 0.8 },
  { upTo: 10_000, longPeak: 14_000, weekPeak: 45_000, taper: 1, ready: 0.75 },
  { upTo: 21_100, longPeak: 19_000, weekPeak: 55_000, taper: 2, ready: 0.75 },
  { upTo: Infinity, longPeak: 32_000, weekPeak: 70_000, taper: 2, ready: 0.65 },
];

const profileFor = (meters: number) => profiles.find((p) => meters <= p.upTo)!;
const tidy = (meters: number) => {
  const step = meters < 6000 ? 100 : 500;
  return Math.floor(meters / step + 1e-9) * step;
};
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

type Load = { n: number; meters: number };

export function buildPlan(goal: PlanGoal, past: Past[], today: string, pauses: Pause[] = []): Workout[] {
  const paused = pauses.some((pause) => pause.to === null);
  const now = toDay(today);
  const race = toDay(goal.raceDate);
  if (paused || race < now) return [];

  const profile = profileFor(goal.meters);
  const known = estimateFitness(past, today, goal.best);
  const tired = isTired(past, now);
  const paces = trainingPaces(known ?? DEFAULT_FITNESS);
  const easyPace = paces.easy + (tired ? 10 : 0);
  const load: Load[] = past
    .filter(isRun)
    .map((run) => ({ n: toDay(run.day), meters: run.meters }))
    .filter((run) => run.n >= now - 60);
  const ranToday = past.some((run) => run.day === today && isRun(run));
  const firstMonday = mondayOf(toDay(goal.startDate));
  const raceMonday = mondayOf(race);
  const days = [...new Set([...goal.days, goal.longDay])].sort((a, b) => a - b);
  const workouts: Workout[] = [];

  for (let monday = mondayOf(now); monday <= raceMonday; monday += 7) {
    const week = Math.round((monday - firstMonday) / 7);
    const weeksLeft = Math.round((raceMonday - monday) / 7);
    const taper = weeksLeft < profile.taper;
    const lighter = !taper && week % 4 === 3;
    const comeback = returnFactor(pauses, monday);
    const firstWeek = monday === mondayOf(now);

    const recent = Math.max(...[7, 14, 21].map((back) => weekMeters(load, monday - back)));
    const base = Math.max(recent, days.length * STARTING_CAP_M);
    let target = Math.min(base * SPIKE_LIMIT, profile.weekPeak);
    if (taper) target = base * (weeksLeft === 0 ? 0.4 : 0.7);
    else if (lighter) target = base * 0.75;
    target *= comeback;
    if (tired && firstWeek) target *= 0.85;

    const share = [1, 1, 0.6, 0.45, 0.38][days.length] ?? 0.32;
    const wantedLong = Math.min(target * share, profile.longPeak);
    const reachableLong = Math.min(wantedLong, capFor(load, monday + goal.longDay));
    const quality =
      days.length >= 3 && known !== null && comeback === 1 && weeksLeft > 0 && race - monday > 10 && !(tired && firstWeek)
        ? qualityDay(days, goal.longDay)
        : null;
    const qualityMeters = clamp(target * 0.25, 5500, 10_000);
    const easyDays = days.length - 1 - (quality === null ? 0 : 1);
    const easyMeters = easyDays
      ? (target - reachableLong - (quality === null ? 0 : qualityMeters)) / easyDays
      : 0;

    for (const day of days) {
      const n = monday + day;
      if (n < now || (n === now && ranToday) || n >= race - 1) continue;
      const cap = capFor(load, n);
      const date = fromDay(n);
      let workout: Workout;
      if (race - n <= 6) {
        workout = easy(date, Math.min(easyMeters, 5000, cap), easyPace, 'Short and easy, so you reach race day fresh.');
      } else if (day === goal.longDay) {
        workout = {
          ...easy(date, Math.min(wantedLong, cap), easyPace, longReason(taper, lighter)),
          kind: 'long',
        };
      } else if (day === quality && cap >= 5500) {
        const size = Math.min(qualityMeters, cap);
        workout = week % 2 === 0 ? tempo(date, size, paces.tempo) : intervals(date, size, paces.interval);
      } else {
        workout = easy(
          date,
          Math.min(easyMeters, Math.max(STARTING_CAP_M, wantedLong * 0.8), cap),
          easyPace,
          comeback < 1
            ? 'Coming back after a break, so the load grows slowly.'
            : tired
              ? 'Your last runs felt hard, so this one is lighter.'
              : 'Easy running builds endurance and lets you recover.',
        );
      }
      workouts.push(workout);
      load.push({ n, meters: workout.meters });
    }
  }

  const racePace = goal.targetSeconds
    ? goal.targetSeconds / (goal.meters / 1000)
    : raceSeconds(known ?? DEFAULT_FITNESS, goal.meters) / (goal.meters / 1000);
  workouts.push({
    date: goal.raceDate,
    kind: 'race',
    meters: goal.meters,
    pace: racePace,
    why: 'Race day. Start calm and hold your pace.',
    steps: [{ kind: 'run', meters: goal.meters, seconds: null, pace: racePace, ceiling: false }],
  });
  return workouts;
}

export function keepPast(saved: Workout[], fresh: Workout[], past: Past[], today: string): Workout[] {
  const ranToday = past.some((run) => run.day === today && isRun(run));
  const kept = saved.filter((workout) => workout.date < today || (workout.date === today && ranToday));
  const dates = new Set(kept.map((workout) => workout.date));
  return [...kept, ...fresh.filter((workout) => !dates.has(workout.date))];
}

export function checkGoal(goal: PlanGoal, past: Past[], today: string, pauses: Pause[] = []): GoalCheck {
  const fitness = estimateFitness(past, today, goal.best);
  const predicted: [number, number] | null =
    fitness === null
      ? null
      : [raceSeconds(fitness * 1.03, goal.meters), raceSeconds(fitness * 0.97, goal.meters)];
  const result = { fitness, predicted, saferDate: null };

  if (!reachesDistance(goal, past, today, pauses)) {
    for (let weeks = 1; weeks <= MAX_WEEKS; weeks++) {
      const raceDate = addDays(goal.raceDate, weeks * 7);
      if (toDay(raceDate) - toDay(today) > MAX_WEEKS * 7) break;
      if (reachesDistance({ ...goal, raceDate }, past, today, pauses)) {
        return {
          ...result,
          ok: false,
          saferDate: raceDate,
          message: 'There is not enough time to build up to this distance safely.',
        };
      }
    }
    return {
      ...result,
      ok: false,
      message: 'This distance is a big jump from your current running. Pick a shorter goal first.',
    };
  }

  if (goal.targetSeconds && fitness !== null) {
    const weeks = (toDay(goal.raceDate) - toDay(today)) / 7;
    const possible = fitness + Math.min(MAX_FITNESS_GAIN, weeks / WEEKS_PER_FITNESS_POINT);
    if (vdot(goal.meters, goal.targetSeconds) > possible) {
      const seconds = Math.ceil(raceSeconds(possible, goal.meters) / 30) * 30;
      return {
        ...result,
        ok: false,
        message: `That time is ambitious for the weeks you have. A realistic target is about ${formatClock(seconds)}.`,
      };
    }
  }

  return {
    ...result,
    ok: true,
    message:
      fitness === null
        ? 'No recent runs to judge from yet. The plan starts gently and adjusts as you run.'
        : 'This goal fits your current running.',
  };
}

export function longestRecent(load: Load[], n: number): number {
  return Math.max(
    0,
    ...load.filter((run) => run.n < n && run.n >= n - SPIKE_WINDOW_DAYS).map((run) => run.meters),
  );
}

function capFor(load: Load[], n: number): number {
  return Math.max(STARTING_CAP_M, longestRecent(load, n) * SPIKE_LIMIT);
}

function weekMeters(load: Load[], monday: number): number {
  return load
    .filter((run) => run.n >= monday && run.n < monday + 7)
    .reduce((sum, run) => sum + run.meters, 0);
}

function isTired(past: Past[], now: number): boolean {
  const efforts = past
    .filter((run) => run.effort !== null && now - toDay(run.day) <= 10 && now >= toDay(run.day))
    .map((run) => run.effort!);
  return efforts.length >= 2 && efforts.reduce((a, b) => a + b, 0) / efforts.length >= HARD_EFFORT;
}

function returnFactor(pauses: Pause[], monday: number): number {
  let factor = 1;
  for (const pause of pauses) {
    if (!pause.to) continue;
    const length = toDay(pause.to) - toDay(pause.from);
    const weeksBack = (monday - mondayOf(toDay(pause.to))) / 7;
    if (length < 3 || weeksBack < 0 || weeksBack > 1) continue;
    const steps = length >= 7 ? [0.6, 0.8] : [0.8, 0.9];
    factor = Math.min(factor, steps[weeksBack]);
  }
  return factor;
}

function qualityDay(days: number[], longDay: number): number | null {
  const gap = (day: number) => {
    const d = Math.abs(day - longDay);
    return Math.min(d, 7 - d);
  };
  const [best] = days.filter((day) => day !== longDay).sort((a, b) => gap(b) - gap(a));
  return best !== undefined && gap(best) >= 2 ? best : null;
}

function reachesDistance(goal: PlanGoal, past: Past[], today: string, pauses: Pause[]): boolean {
  const done = past.filter(isRun).map((run) => ({ n: toDay(run.day), meters: run.meters }));
  const planned = buildPlan(goal, past, today, pauses.filter((pause) => pause.to !== null))
    .filter((workout) => workout.kind !== 'race')
    .map((workout) => ({ n: toDay(workout.date), meters: workout.meters }));
  const longest = longestRecent([...done, ...planned], toDay(goal.raceDate));
  return longest >= Math.min(goal.meters, 42_195) * profileFor(goal.meters).ready;
}

function longReason(taper: boolean, lighter: boolean): string {
  if (taper) return 'A shorter long run, so your legs recover before the race.';
  if (lighter) return 'A lighter week. This is when your body absorbs the training.';
  return 'Builds the endurance you need for your goal distance.';
}

function easy(date: string, wanted: number, pace: number, why: string): Workout {
  const meters = Math.max(2000, tidy(wanted));
  return {
    date,
    kind: 'easy',
    meters,
    pace,
    why,
    steps: [{ kind: 'run', meters, seconds: null, pace, ceiling: true }],
  };
}

const edge = (kind: 'warmup' | 'cooldown', meters: number): Step => ({
  kind, meters, seconds: null, pace: null, ceiling: false,
});

function tempo(date: string, size: number, pace: number): Workout {
  const work = tidy(size - 2500);
  return {
    date,
    kind: 'tempo',
    meters: work + 2500,
    pace,
    why: 'Comfortably hard running teaches you to hold a faster pace for longer.',
    steps: [
      edge('warmup', 1500),
      { kind: 'work', meters: work, seconds: null, pace, ceiling: false },
      edge('cooldown', 1000),
    ],
  };
}

function intervals(date: string, size: number, pace: number): Workout {
  const reps = clamp(Math.floor((size - 2500 + 250) / 1050), 3, 8);
  const steps: Step[] = [edge('warmup', 1500)];
  for (let i = 0; i < reps; i++) {
    if (i) steps.push({ kind: 'recover', meters: null, seconds: 90, pace: null, ceiling: false });
    steps.push({ kind: 'work', meters: 800, seconds: null, pace, ceiling: false });
  }
  steps.push(edge('cooldown', 1000));
  return {
    date,
    kind: 'intervals',
    meters: 2500 + reps * 800 + (reps - 1) * 250,
    pace,
    why: 'Short fast repeats raise your top speed, so race pace feels easier.',
    steps,
  };
}

