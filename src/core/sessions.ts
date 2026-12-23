import type { trainingPaces } from './fitness.ts';
import type { Step } from './goal.ts';
import type { Workout } from './plan.ts';

type Rep = { meters?: number; seconds?: number; pace: number | null; rest: number };
type Session = { name: string; kind: 'intervals' | 'tempo'; pace: number; why: string; options: Rep[][] };

export type HardRun = {
  date: string;
  size: number;
  paces: ReturnType<typeof trainingPaces>;
  racePace: number;
  raceMeters: number;
  week: number;
  weeks: number;
  lighter: boolean;
};

const REST_SPEED = 2.5;
const LONGEST_TEMPO_S = 25 * 60;
const LONGEST_PROGRESSION_M = 5000;

const hundred = (meters: number) => Math.floor(meters / 100 + 1e-9) * 100;

function repeat(rep: Rep, most: number, least = 3): Rep[][] {
  return Array.from({ length: most - least + 1 }, (_, i) => Array<Rep>(most - i).fill(rep));
}

export function hardRun(run: HardRun): Workout {
  const { date, size, paces, racePace, raceMeters, week, weeks, lighter } = run;
  const { before, after } = edges(size);
  const room = size - before - after;
  const { fast, interval, tempo, steady } = paces;

  const short: Session = {
    name: '400 m repeats',
    kind: 'intervals',
    pace: fast,
    why: 'Short fast repeats raise your top speed, so race pace feels easier.',
    options: repeat({ meters: 400, pace: fast, rest: 75 }, 10),
  };
  const sessions = {
    short,
    fartlek: {
      name: 'Fartlek',
      kind: 'intervals',
      pace: interval,
      why: 'One minute fast, one minute easy. A playful way to get used to speed.',
      options: repeat({ seconds: 60, pace: interval, rest: 60 }, 12, 4),
    },
    hills: {
      name: 'Hill repeats',
      kind: 'intervals',
      pace: interval,
      why: 'Find a hill. Run up hard, walk or jog down. Hills build strength with less impact.',
      options: repeat({ seconds: 45, pace: null, rest: 90 }, 10, 4),
    },
    long: {
      name: '800 m repeats',
      kind: 'intervals',
      pace: interval,
      why: 'Longer repeats train you to keep going when it gets hard.',
      options: repeat({ meters: 800, pace: interval, rest: 120 }, 5, 2),
    },
    kilometers: {
      name: '1 km repeats',
      kind: 'intervals',
      pace: interval,
      why: 'Full kilometers at a hard pace build the engine for your race.',
      options: repeat({ meters: 1000, pace: interval, rest: 150 }, 5, 2),
    },
    pyramid: {
      name: 'Pyramid',
      kind: 'intervals',
      pace: interval,
      why: 'Up and back down in length. Changing the pace teaches you control.',
      options: [
        [200, 400, 600, 800, 600, 400, 200],
        [200, 400, 800, 400, 200],
        [200, 400, 600, 400, 200],
        [200, 400, 400, 200],
      ].map((lengths) =>
        lengths.map((meters) => ({ meters, pace: meters <= 400 ? fast : interval, rest: meters <= 400 ? 60 : 90 })),
      ),
    },
    race: {
      name: 'Race pace',
      kind: 'intervals',
      pace: racePace,
      why: 'Practice the exact pace of your goal, so race day feels familiar.',
      options: racePieces(raceMeters).flatMap((meters) => repeat({ meters, pace: racePace, rest: 120 }, 5, 2)),
    },
    tempo: {
      name: 'Tempo run',
      kind: 'tempo',
      pace: tempo,
      why: 'Comfortably hard running teaches you to hold a faster pace for longer.',
      options: [[{ meters: hundred(Math.min(room, (LONGEST_TEMPO_S / tempo) * 1000)), pace: tempo, rest: 0 }]],
    },
    blocks: {
      name: 'Tempo blocks',
      kind: 'tempo',
      pace: tempo,
      why: 'Tempo in blocks with short rests. Strong but never all out.',
      options: repeat({ meters: 1000, pace: tempo, rest: 60 }, 5, 2),
    },
    mixed: {
      name: 'Tempo and speed',
      kind: 'tempo',
      pace: tempo,
      why: 'Tempo first, then short fast repeats on tired legs, like the end of a race.',
      options: [4, 3].map((count) => {
        const speed = Array<Rep>(count).fill({ meters: 200, pace: fast, rest: 60 });
        const used = 300 + count * 350;
        return [{ meters: hundred(Math.min(room - used, 3000)), pace: tempo, rest: 120 }, ...speed];
      }),
    },
    progression: {
      name: 'Progression run',
      kind: 'tempo',
      pace: steady,
      why: 'Start controlled and finish faster. It teaches you not to start too hard.',
      options: [
        [
          { meters: hundred(Math.min(room, LONGEST_PROGRESSION_M) * 0.6), pace: steady, rest: 0 },
          { meters: hundred(Math.min(room, LONGEST_PROGRESSION_M) * 0.4), pace: tempo, rest: 0 },
        ],
      ],
    },
  } satisfies Record<string, Session>;

  const { fartlek, hills, long, kilometers, pyramid, race, blocks, mixed, progression } = sessions;
  const steadyRun = sessions.tempo;
  const phases =
    raceMeters <= 7500
      ? [[fartlek, hills, steadyRun], [short, mixed, pyramid, long], [race, short, race, steadyRun]]
      : raceMeters <= 15_000
        ? [[fartlek, hills, steadyRun], [long, mixed, pyramid, kilometers], [race, steadyRun, race, long]]
        : [[fartlek, hills, steadyRun], [long, mixed, kilometers, pyramid], [race, steadyRun, race, kilometers]];
  const phaseOf = (n: number) => (n < weeks * 0.3 ? 0 : n < weeks * 0.65 ? 1 : 2);
  const phase = phaseOf(week);
  let turn = 0;
  for (let n = 0; n < week; n++) if (phaseOf(n) === phase && n % 4 !== 3) turn++;
  const session: Session = lighter
    ? [progression, blocks][Math.floor(week / 4) % 2]
    : phases[phase][turn % phases[phase].length];

  const chosen = [session, short, sessions.tempo].find((option) => fitting(option, room, interval))!;
  return build(date, size, chosen, fitting(chosen, room, interval)!, interval);
}

function racePieces(raceMeters: number): number[] {
  if (raceMeters <= 7500) return [1000];
  if (raceMeters <= 15_000) return [2000, 1000];
  return raceMeters <= 30_000 ? [3000, 2000, 1000] : [5000, 3000, 2000, 1000];
}

function edges(size: number) {
  if (size >= 7500) return { before: 2000, after: 1500 };
  return { before: size >= 5500 ? 1500 : 1000, after: 1000 };
}

function repsMeters(reps: Rep[], pace: number): number {
  return reps.reduce(
    (sum, rep, i) =>
      sum +
      (rep.meters ?? (rep.seconds! / (rep.pace ?? pace)) * 1000) +
      (i < reps.length - 1 ? rep.rest * REST_SPEED : 0),
    0,
  );
}

function fitting(session: Session, room: number, pace: number): Rep[] | undefined {
  return session.options.find(
    (reps) => reps.every((rep) => (rep.meters ?? 200) >= 200) && repsMeters(reps, pace) <= room,
  );
}

function build(date: string, size: number, session: Session, reps: Rep[], pace: number): Workout {
  let { before, after } = edges(size);
  const core = repsMeters(reps, pace);
  const spare = Math.floor((size - before - after - core) / 500 + 1e-9) * 500;
  const extra = Math.min(1000, spare);
  before += extra;
  after += Math.min(1000, spare - extra);
  const steps: Step[] = [{ kind: 'warmup', meters: before, seconds: null, pace: null, ceiling: false }];
  reps.forEach((rep, i) => {
    steps.push({ kind: 'work', meters: rep.meters ?? null, seconds: rep.seconds ?? null, pace: rep.pace, ceiling: false });
    if (rep.rest && i < reps.length - 1) {
      steps.push({ kind: 'recover', meters: null, seconds: rep.rest, pace: null, ceiling: false });
    }
  });
  steps.push({ kind: 'cooldown', meters: after, seconds: null, pace: null, ceiling: false });
  const { name, kind, why } = session;
  return { date, kind, name, meters: hundred(before + core + after), pace: session.pace, why, steps };
}
