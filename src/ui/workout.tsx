import { Alert, Text, View } from 'react-native';
import { router } from 'expo-router';

import type { Lap } from '../core/coach.ts';
import { averagePace, formatClock, formatPace } from '../core/format.ts';
import { amount, stepNames, type Step } from '../core/goal.ts';
import type { Workout } from '../core/plan.ts';
import { prepareRun } from '../device/recorder.ts';
import { text } from './theme.tsx';

const workoutNames: Record<Workout['kind'], string> = {
  easy: 'Easy run',
  strides: 'Easy run + sprints',
  long: 'Long run',
  tempo: 'Tempo run',
  intervals: 'Intervals',
  race: 'Race day',
};

export function stepText(step: Step): string {
  const pace = step.pace === null ? '' : `${step.ceiling ? 'no faster than ' : ''}${formatPace(step.pace)} /km`;
  return [amount(step), pace].filter(Boolean).join(' · ') || 'No target';
}

export function lapText({ meters, seconds }: Lap): string {
  const pace = averagePace(meters, seconds);
  return `${amount({ meters, seconds })} in ${formatClock(Math.round(seconds))}${pace === null ? '' : `, ${formatPace(pace)} /km`}`;
}

export const workoutName = ({ name, kind }: Workout) => name ?? workoutNames[kind];

function fastGroups(steps: Step[]): { step: Step; count: number }[] {
  const groups: { step: Step; count: number }[] = [];
  for (const step of steps.filter(({ kind }) => kind === 'work')) {
    const last = groups.at(-1);
    if (last && last.step.meters === step.meters && last.step.seconds === step.seconds && last.step.pace === step.pace) {
      last.count++;
    } else {
      groups.push({ step, count: 1 });
    }
  }
  return groups;
}

const times = (count: number, step: Step) => `${count > 1 ? `${count} × ` : ''}${amount(step)}`;

export function workoutSummary({ kind, pace, steps }: Workout): string {
  const base = `${formatPace(pace)} /km`;
  const groups = fastGroups(steps);
  if (!groups.length) return base;
  const [{ step, count }] = groups;
  if (kind === 'strides') return `${base}, then ${count} sprints`;
  if (kind === 'long') return `${base}, last ${amount(step)} at ${formatPace(step.pace)}`;
  if (groups.length > 1) return groups.map((group) => times(group.count, group.step)).join(', ');
  return step.pace === null ? `${times(count, step)} hard` : `${times(count, step)} at ${base}`;
}

export function StepList({ steps }: { steps: Step[] }) {
  const first = steps.findIndex((step) => step.kind === 'work');
  const rest = steps.find((step) => step.kind === 'recover');
  const rows = [
    ...steps.slice(0, first < 0 ? steps.length : first).map((step) => ({ name: stepNames[step.kind], value: stepText(step) })),
    ...fastGroups(steps).map(({ step, count }) => ({
      name: `${stepNames.work}${count > 1 ? ` ×${count}` : ''}`,
      value: stepText(step),
    })),
    ...(rest ? [{ name: 'Recover between', value: stepText(rest) }] : []),
    ...steps.filter((step) => step.kind === 'cooldown').map((step) => ({ name: stepNames.cooldown, value: stepText(step) })),
  ];
  return (
    <View style={{ gap: 4 }}>
      {rows.map(({ name, value }, i) => (
        <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
          <Text style={text.muted}>{name}</Text>
          <Text style={text.number}>{value}</Text>
        </View>
      ))}
    </View>
  );
}

export async function begin(title: string, steps: Step[]): Promise<void> {
  try {
    await prepareRun(title, steps);
    if (router.canDismiss()) router.dismissAll();
    router.push('/run');
  } catch (error) {
    showError(error);
  }
}

export function showError(error: unknown): void {
  Alert.alert('Something went wrong', error instanceof Error ? error.message : String(error));
}
