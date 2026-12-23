import { speakDistance, speakDuration, speakPace } from './format.ts';

export type GoalField = 'meters' | 'pace' | 'seconds';
export type Goal = Record<GoalField, number | null>;

export type Step = {
  kind: 'run' | 'warmup' | 'work' | 'recover' | 'cooldown';
  meters: number | null;
  seconds: number | null;
  pace: number | null;
  ceiling: boolean;
};

export function solveGoal(values: Goal, edited: GoalField[]): Goal {
  const [first, second] = edited.filter((field) => values[field]);
  const goal: Goal = { meters: null, pace: null, seconds: null };
  if (first) goal[first] = values[first];
  if (second) goal[second] = values[second];
  const { meters, pace, seconds } = goal;
  if (meters && pace) goal.seconds = (meters / 1000) * pace;
  else if (meters && seconds) goal.pace = seconds / (meters / 1000);
  else if (pace && seconds) goal.meters = (seconds / pace) * 1000;
  return goal;
}

export function goalSteps(goal: Goal, edited: GoalField[]): Step[] {
  const chosen = edited.filter((field) => goal[field]).slice(0, 2);
  const byDistance = chosen.includes('meters');
  return [
    {
      kind: 'run',
      meters: byDistance ? goal.meters : null,
      seconds: byDistance ? null : goal.seconds,
      pace: goal.pace,
      ceiling: false,
    },
  ];
}

export function describeStep(step: Step): string {
  const amount =
    step.meters !== null
      ? speakDistance(step.meters)
      : step.seconds !== null
        ? speakDuration(step.seconds)
        : '';
  const pace = step.pace === null ? '' : speakPace(step.pace);
  switch (step.kind) {
    case 'warmup':
      return `Warm up. ${amount}, easy.`;
    case 'cooldown':
      return `Cool down. ${amount}, easy.`;
    case 'recover':
      return `Recover for ${amount}.`;
    default: {
      if (step.kind === 'work' && step.pace === null) return `Run fast for ${amount}.`;
      const target = pace && (step.ceiling ? `no faster than ${pace}` : `at ${pace}`);
      const text = [amount, target].filter(Boolean).join(' ');
      return text ? `Run ${text}.` : 'Run free.';
    }
  }
}
