import { speakDistance, speakDuration, speakPace, speakSummary } from './format.ts';
import { announceStep, type Step } from './goal.ts';

export type CoachSettings = {
  tolerance: number;
  everySeconds: number;
  paceCues: boolean;
  summaryKm: number | 'auto';
};

export const defaultCoachSettings: CoachSettings = {
  tolerance: 10,
  everySeconds: 60,
  paceCues: true,
  summaryKm: 'auto',
};

type Sample = { s: number; m: number };

export type Lap = { step: number; meters: number; seconds: number };

export type Coach = {
  steps: Step[];
  step: number;
  from: Sample;
  done: boolean;
  samples: Sample[];
  pace: number | null;
  offSince: number | null;
  lastPaceCue: number;
  corrected: boolean;
  splits: number[];
  laps: Lap[];
  warned: boolean;
};

const WINDOW_S = 40;
const MIN_WINDOW_S = 20;
const MIN_WINDOW_M = 30;
const SILENCE_RESETS_S = 10;
const OFF_TARGET_FOR_S = 45;
const REP_OFF_TARGET_FOR_S = 15;
const SETTLE_S = 30;
const WARN_S = 10;
const WARN_M = 100;
const LONG_RUN_M = 10_000;
const USUAL_PACE = 360;

export function startCoach(steps: Step[]): Coach {
  return {
    steps,
    step: 0,
    from: { s: 0, m: 0 },
    done: false,
    samples: [],
    pace: null,
    offSince: null,
    lastPaceCue: -Infinity,
    corrected: false,
    splits: [],
    laps: [],
    warned: false,
  };
}

export function currentStep(coach: Coach): Step | null {
  return coach.done ? null : (coach.steps[coach.step] ?? null);
}

export function stepLeft(coach: Coach, meters: number, seconds: number): Step | null {
  const step = currentStep(coach);
  if (!step) return null;
  return {
    ...step,
    meters: step.meters === null ? null : Math.max(0, step.meters - (meters - coach.from.m)),
    seconds: step.seconds === null ? null : Math.max(0, step.seconds - (seconds - coach.from.s)),
  };
}

export function forgetPace(coach: Coach): Coach {
  return { ...coach, samples: [], pace: null, offSince: null };
}

export function tick(
  before: Coach,
  meters: number,
  seconds: number,
  settings: CoachSettings,
  moved = true,
): { coach: Coach; cues: string[] } {
  const coach = { ...before, splits: [...before.splits] };
  const cues: string[] = [];

  const last = coach.samples.at(-1);
  if (last && seconds - last.s > SILENCE_RESETS_S) coach.samples = [];
  if (moved) {
    coach.samples = [...coach.samples.filter((p) => seconds - p.s <= WINDOW_S), { s: seconds, m: meters }];
  }
  coach.pace = paceOver(coach.samples);

  const step = currentStep(coach);
  if (step && stepIsOver(coach, step, meters, seconds)) {
    coach.laps = [
      ...coach.laps,
      { step: coach.step, meters: meters - coach.from.m, seconds: seconds - coach.from.s },
    ];
    coach.step++;
    coach.from = { s: seconds, m: meters };
    coach.offSince = null;
    coach.corrected = false;
    coach.warned = false;
    if (coach.steps[coach.step]) {
      coach.samples = moved ? [{ s: seconds, m: meters }] : [];
      coach.pace = null;
      cues.push(announceStep(coach.steps, coach.step));
    } else {
      coach.done = true;
      cues.push(`Goal reached. ${speakSummary(meters, seconds)}`);
    }
  } else if (step && !coach.warned && nearlyOver(coach, step, meters, seconds)) {
    coach.warned = true;
    cues.push(step.meters === null ? `${WARN_S} seconds.` : `${WARN_M} meters left.`);
  }

  const km = Math.floor(meters / 1000);
  if (km > coach.splits.length) {
    const start = last ?? { s: coach.splits.at(-1) ?? 0, m: coach.splits.length * 1000 };
    while (coach.splits.length < km) {
      const mark = (coach.splits.length + 1) * 1000;
      coach.splits.push(start.s + ((mark - start.m) / (meters - start.m)) * (seconds - start.s));
    }
    const summaryKm = settings.summaryKm === 'auto' ? summaryEvery(coach.steps, km) : settings.summaryKm;
    const due = summaryKm > 0 && Math.floor(km / summaryKm) > Math.floor(before.splits.length / summaryKm);
    if (due && coach.done === before.done) {
      cues.push(`${speakSummary(km * 1000, coach.splits[km - 1])} ${remaining(coach, meters, seconds)}`.trim());
    }
  }

  const target = currentStep(coach);
  if (moved && settings.paceCues && target?.pace && coach.pace !== null && seconds - coach.from.s >= SETTLE_S) {
    const off = coach.pace - target.pace;
    const standing = coach.pace > target.pace * 2;
    const wrong = off < -settings.tolerance || (off > settings.tolerance && !target.ceiling && !standing);
    if (!wrong) {
      coach.offSince = null;
      if (coach.corrected && !cues.length && !standing) {
        cues.push('On pace.');
        coach.corrected = false;
      }
    } else {
      coach.offSince ??= seconds;
      const due =
        seconds - coach.offSince >= (isRep(coach) ? REP_OFF_TARGET_FOR_S : OFF_TARGET_FOR_S) &&
        seconds - coach.lastPaceCue >= settings.everySeconds;
      if (due && !cues.length) {
        const by = Math.max(5, Math.round(Math.abs(off) / 5) * 5);
        cues.push(
          off > 0
            ? `Too slow. Go ${speakPace(by)} faster.`
            : `Too fast. Go ${speakPace(by)} slower.`,
        );
        coach.lastPaceCue = seconds;
        coach.corrected = true;
      }
    }
  } else if (moved) {
    coach.offSince = null;
  }

  return { coach, cues };
}

function summaryEvery(steps: Step[], km: number): number {
  const planned = steps.reduce(
    (sum, step) => sum + (step.meters ?? ((step.seconds ?? 0) / (step.pace ?? USUAL_PACE)) * 1000),
    0,
  );
  return planned >= LONG_RUN_M || km * 1000 > LONG_RUN_M ? 5 : 1;
}

function paceOver(samples: Sample[]): number | null {
  const first = samples[0];
  const last = samples.at(-1);
  if (!first || !last) return null;
  const s = last.s - first.s;
  const m = last.m - first.m;
  return s >= MIN_WINDOW_S && m >= MIN_WINDOW_M ? (s / m) * 1000 : null;
}

const isRep = (coach: Coach) => coach.steps.length > 1 && currentStep(coach)?.kind === 'work';

function nearlyOver(coach: Coach, step: Step, meters: number, seconds: number): boolean {
  const left = stepLeft(coach, meters, seconds)!;
  if (step.kind === 'recover') return left.seconds !== null && step.seconds! >= 30 && left.seconds <= WARN_S;
  return isRep(coach) && left.meters !== null && step.meters! >= 400 && left.meters <= WARN_M;
}

function stepIsOver(coach: Coach, step: Step, meters: number, seconds: number): boolean {
  if (step.meters !== null) return meters - coach.from.m >= step.meters;
  if (step.seconds !== null) return seconds - coach.from.s >= step.seconds;
  return false;
}

function remaining(coach: Coach, meters: number, seconds: number): string {
  if (coach.steps.length !== 1) return '';
  const left = stepLeft(coach, meters, seconds);
  if (left?.meters != null && left.meters >= 50) return `${speakDistance(left.meters)} to go.`;
  if (left?.seconds != null && left.seconds >= 60) {
    return `${speakDuration(Math.round(left.seconds / 60) * 60)} to go.`;
  }
  return '';
}

export type PaceStatus = 'fast' | 'slow' | 'good';

export function paceStatus(coach: Coach, tolerance: number): PaceStatus | null {
  const target = currentStep(coach);
  if (coach.pace === null || !target?.pace) return null;
  if (coach.pace < target.pace - tolerance) return 'fast';
  if (coach.pace > target.pace + tolerance && !target.ceiling) return 'slow';
  return 'good';
}

export const paceLabels: Record<PaceStatus, string> = {
  fast: 'Too fast',
  slow: 'Too slow',
  good: 'On pace',
};
