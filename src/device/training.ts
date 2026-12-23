import { fromDay, localDay, mondayOf, toDay } from '../core/days.ts';
import type { Past } from '../core/fitness.ts';
import { toPast } from '../core/history.ts';
import { buildPlan, keepPast, type Pause, type PlanGoal, type Workout } from '../core/plan.ts';
import { changed, getHistory, getRevision, getSetting, putSetting } from './store.ts';

export type Training = {
  goal: PlanGoal | null;
  pauses: Pause[];
  paused: boolean;
  workouts: Workout[];
};

export const today = () => localDay(Date.now());

export function getPast(): Past[] {
  return toPast(getHistory());
}

let cached: { key: string; training: Training } | null = null;

export function getTraining(): Training {
  const now = today();
  const key = `${getRevision()} ${now}`;
  if (cached?.key !== key) {
    const goal = getSetting<PlanGoal | null>('goal', null);
    const pauses = getSetting<Pause[]>('pauses', []);
    const past = getPast();
    let workouts: Workout[] = [];
    if (goal) {
      workouts = keepPast(getSetting<Workout[]>('workouts', []), buildPlan(goal, past, now, pauses), past, now);
      putSetting('workouts', workouts);
    }
    cached = {
      key,
      training: { goal, pauses, paused: pauses.some((pause) => pause.to === null), workouts },
    };
  }
  return cached.training;
}

export function saveGoal(goal: PlanGoal): void {
  putSetting('goal', goal);
  changed();
}

export function deleteGoal(): void {
  putSetting('goal', null);
  putSetting('workouts', []);
  putSetting('pauses', []);
  changed();
}

export function pausePlan(): void {
  putSetting('pauses', [...getTraining().pauses, { from: today(), to: null }]);
  changed();
}

export function resumePlan(): void {
  putSetting('pauses', getTraining().pauses.map((pause) => ({ ...pause, to: pause.to ?? today() })));
  changed();
}

export function defaultGoal(): PlanGoal {
  return {
    meters: 10_000,
    targetSeconds: null,
    raceDate: fromDay(mondayOf(toDay(today())) + 83),
    startDate: today(),
    days: [1, 3, 6],
    longDay: 6,
    best: null,
  };
}
