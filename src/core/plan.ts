import { addDays, fromDay, mondayOf, toDay } from './days.ts';
import { estimateFitness, isRun, provenFitness, raceSeconds, trainingPaces, vdot, type Past } from './fitness.ts';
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
  longest?: number | null;
};

export type Pause = { from: string; to: string | null };

export type Workout = {
  date: string;
  kind: 'easy' | 'strides' | 'long' | 'tempo' | 'intervals' | 'race';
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
const LOWEST_GUESS = 20;
const HIGHEST_GUESS = 45;
const TARGET_SHARE = 0.92;
const STARTING_CAP_M = 3000;
const SPIKE_LIMIT = 1.1;
const SPIKE_WINDOW_DAYS = 30;
const MIN_HARD_M = 4000;
const MIN_STRIDES_M = 3000;
const MIN_FAST_FINISH_M = 6000;
const REST_SPEED = 2.5;
const MAX_TEMPO_S = 25 * 60;
const HARD_EFFORT = 7;
const MAX_WEEKS = 52;
const WEEKS_PER_FITNESS_POINT = 5;
const MAX_FITNESS_GAIN = 6;

const profiles = [
  { upTo: 5000, longPeak: 10_000, weekPeak: 35_000, taper: 1, ready: 0.8 },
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
  const fitness = Math.max(known ?? guessFitness(goal), provenFitness(past, today));
  const paces = trainingPaces(fitness);
  const declared = startingLongest(goal, past, now);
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
    const base = Math.max(recent, Math.max(days.length * STARTING_CAP_M, declared * (1 + 0.6 * (days.length - 1))));
    let target = Math.min(base * SPIKE_LIMIT, profile.weekPeak);
    if (taper) target = base * (weeksLeft === 0 ? 0.4 : 0.7);
    else if (lighter) target = base * 0.75;
    target *= comeback;
    if (tired && firstWeek) target *= 0.85;

    const share = [1, 1, 0.6, 0.45, 0.38][days.length] ?? 0.32;
    const longCap = capFor(load, monday + goal.longDay, declared);
    const wantedLong = Math.min(target * share, profile.longPeak, tired && firstWeek ? longCap * 0.85 : Infinity);
    const reachableLong = Math.min(wantedLong, longCap);
    const canPush = comeback === 1 && weeksLeft > 0 && race - monday > 10 && !(tired && firstWeek);
    const hardDay = canPush ? qualityDay(days, goal.longDay) : null;
    const hardMeters =
      hardDay === null
        ? 0
        : Math.min(clamp(target * 0.25, lighter || taper ? 4500 : 5500, 10_000), capFor(load, monday + hardDay, declared));
    const quality = hardMeters >= MIN_HARD_M ? hardDay : null;
    const easyDays = days.filter((day) => day !== goal.longDay && day !== quality);
    const stridesDay = canPush && !lighter && !taper && (quality === null || week % 2 === 1) ? easyDays.at(-1) : undefined;
    const fastFinish = canPush && !lighter && !taper && week > 0 && week % 2 === 0 && goal.meters <= 21_100;
    const easyMeters = easyDays.length
      ? clamp(
          (target - reachableLong - (quality === null ? 0 : hardMeters)) / easyDays.length,
          Math.min(reachableLong * 0.7, 4000),
          Math.max(STARTING_CAP_M, reachableLong * 0.8),
        )
      : 0;

    for (const day of days) {
      const n = monday + day;
      if (n < now || (n === now && ranToday) || n >= race - 1) continue;
      const cap = capFor(load, n, declared);
      const date = fromDay(n);
      let workout: Workout;
      if (race - n <= 6) {
        workout = easy(date, Math.min(easyMeters, 5000, cap), easyPace, 'Short and easy, so you reach race day fresh.');
      } else if (day === goal.longDay) {
        const meters = Math.min(wantedLong, cap);
        workout =
          fastFinish && meters >= MIN_FAST_FINISH_M
            ? longFastFinish(date, meters, easyPace, paces.steady)
            : { ...easy(date, meters, easyPace, longReason(taper, lighter)), kind: 'long' };
      } else if (day === quality && cap >= MIN_HARD_M) {
        workout = hardRun(date, Math.min(hardMeters, cap), paces, week, goal.meters);
      } else if (day === stridesDay && Math.min(easyMeters, cap) >= MIN_STRIDES_M) {
        workout = strides(date, Math.min(easyMeters, cap), easyPace);
      } else {
        workout = easy(
          date,
          Math.min(easyMeters, cap),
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
    : raceSeconds(fitness, goal.meters) / (goal.meters / 1000);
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
        ? 'No hard run to judge from yet. Add your best recent time so the paces fit you.'
        : 'This goal fits your current running.',
  };
}

export function longestRecent(load: Load[], n: number): number {
  return Math.max(
    0,
    ...load.filter((run) => run.n < n && run.n >= n - SPIKE_WINDOW_DAYS).map((run) => run.meters),
  );
}

export function needsLongest(goal: PlanGoal, past: Past[]): boolean {
  const start = toDay(goal.startDate);
  return !past.some((run) => {
    const age = start - toDay(run.day);
    return isRun(run) && age >= 0 && age <= SPIKE_WINDOW_DAYS;
  });
}

export function guessLongest(goal: PlanGoal): number {
  if (goal.best) return goal.best.meters;
  return goal.targetSeconds ? Math.min(goal.meters, 5000) : STARTING_CAP_M;
}

function startingLongest(goal: PlanGoal, past: Past[], now: number): number {
  if (now - toDay(goal.startDate) > SPIKE_WINDOW_DAYS || !needsLongest(goal, past)) return 0;
  return goal.longest ?? guessLongest(goal);
}

function guessFitness(goal: PlanGoal): number {
  if (!goal.targetSeconds) return DEFAULT_FITNESS;
  return clamp(vdot(goal.meters, goal.targetSeconds) * TARGET_SHARE, LOWEST_GUESS, HIGHEST_GUESS);
}

function capFor(load: Load[], n: number, declared: number): number {
  return Math.max(STARTING_CAP_M, Math.max(declared, longestRecent(load, n)) * SPIKE_LIMIT);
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

function hardRun(
  date: string,
  size: number,
  paces: ReturnType<typeof trainingPaces>,
  week: number,
  goalMeters: number,
): Workout {
  const short = goalMeters <= 10_000;
  switch (week % 4) {
    case 0:
      return short
        ? repeats(date, size, 400, 75, 10, paces.fast, 'intervals', 'Short fast repeats raise your top speed, so race pace feels easier.')
        : repeats(date, size, 800, 120, 6, paces.interval, 'intervals', 'Fast repeats raise your top speed, so race pace feels easier.');
    case 2:
      return repeats(date, size, short ? 800 : 1000, 120, 5, paces.interval, 'intervals', 'Longer repeats train you to keep going when it gets hard.');
    case 3:
      return repeats(date, size, 1000, 60, 5, paces.tempo, 'tempo', 'Tempo in blocks with short rests. A lighter week, so stay in control.');
    default:
      return tempo(date, size, paces.tempo);
  }
}

const edges = (size: number) => (size >= 5500 ? { before: 1500, after: 1000 } : { before: 1000, after: 1000 });

function tempo(date: string, size: number, pace: number): Workout {
  const { before, after } = edges(size);
  const work = tidy(Math.min(size - before - after, (MAX_TEMPO_S / pace) * 1000));
  return {
    date,
    kind: 'tempo',
    meters: before + work + after,
    pace,
    why: 'Comfortably hard running teaches you to hold a faster pace for longer.',
    steps: [
      edge('warmup', before),
      { kind: 'work', meters: work, seconds: null, pace, ceiling: false },
      edge('cooldown', after),
    ],
  };
}

function repeats(
  date: string,
  size: number,
  meters: number,
  rest: number,
  most: number,
  pace: number,
  kind: 'intervals' | 'tempo',
  why: string,
): Workout {
  const { before, after } = edges(size);
  const jog = rest * REST_SPEED;
  const reps = Math.min(most, Math.floor((size - before - after + jog) / (meters + jog)));
  if (reps < 2) return tempo(date, size, pace);
  const steps: Step[] = [edge('warmup', before)];
  for (let i = 0; i < reps; i++) {
    if (i) steps.push({ kind: 'recover', meters: null, seconds: rest, pace: null, ceiling: false });
    steps.push({ kind: 'work', meters, seconds: null, pace, ceiling: false });
  }
  steps.push(edge('cooldown', after));
  return { date, kind, meters: before + after + reps * meters + (reps - 1) * jog, pace, why, steps };
}

function strides(date: string, wanted: number, pace: number): Workout {
  const meters = tidy(wanted);
  const steps: Step[] = [{ kind: 'run', meters: meters - 1200, seconds: null, pace, ceiling: true }];
  for (let i = 0; i < 6; i++) {
    steps.push({ kind: 'work', meters: null, seconds: 20, pace: null, ceiling: false });
    steps.push({ kind: 'recover', meters: null, seconds: 60, pace: null, ceiling: false });
  }
  return {
    date,
    kind: 'strides',
    meters,
    pace,
    why: 'An easy run with six short sprints at the end. They sharpen your stride without tiring you.',
    steps,
  };
}

function longFastFinish(date: string, wanted: number, pace: number, finish: number): Workout {
  const meters = tidy(wanted);
  const fast = Math.min(3000, Math.floor((meters * 0.25) / 500) * 500);
  return {
    date,
    kind: 'long',
    meters,
    pace,
    why: 'Finish faster than you start. It teaches your legs to work when they are tired.',
    steps: [
      { kind: 'run', meters: meters - fast, seconds: null, pace, ceiling: true },
      { kind: 'work', meters: fast, seconds: null, pace: finish, ceiling: false },
    ],
  };
}
