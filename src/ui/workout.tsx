import { Alert, Text, View } from 'react-native';
import { router } from 'expo-router';

import { formatClock, formatPace, shortKm } from '../core/format.ts';
import type { Step } from '../core/goal.ts';
import type { Workout } from '../core/plan.ts';
import { startRun } from '../device/recorder.ts';
import { text } from './theme.tsx';

export const workoutNames: Record<Workout['kind'], string> = {
  easy: 'Easy run',
  strides: 'Easy run + sprints',
  long: 'Long run',
  tempo: 'Tempo run',
  intervals: 'Intervals',
  race: 'Race day',
};

export const stepNames: Record<Step['kind'], string> = {
  run: 'Run',
  warmup: 'Warm up',
  work: 'Fast',
  recover: 'Recover',
  cooldown: 'Cool down',
};

export function amount(step: Pick<Step, 'meters' | 'seconds'>): string {
  if (step.meters !== null && step.meters < 950) return `${Math.round(step.meters / 10) * 10} m`;
  if (step.meters !== null) return `${shortKm(step.meters)} km`;
  return step.seconds === null ? '' : formatClock(step.seconds);
}

export function stepText(step: Step): string {
  const pace = step.pace === null ? '' : `${step.ceiling ? 'no faster than ' : ''}${formatPace(step.pace)} /km`;
  return [amount(step), pace].filter(Boolean).join(' · ') || 'No target';
}

export function workoutSummary({ kind, pace, steps }: Workout): string {
  const base = `${formatPace(pace)} /km`;
  const fast = steps.filter((step) => step.kind === 'work');
  if (!fast.length) return base;
  const size = `${fast.length > 1 ? `${fast.length} × ` : ''}${amount(fast[0])}`;
  if (kind === 'strides') return `${base}, then ${fast.length} sprints`;
  if (kind === 'long') return `${base}, last ${size} at ${formatPace(fast[0].pace)}`;
  return `${size} at ${base}`;
}

export function StepList({ steps }: { steps: Step[] }) {
  const reps = steps.filter((step) => step.kind === 'work').length;
  const rows = steps.filter(
    (step, i) => steps.findIndex((other) => other.kind === step.kind) === i,
  );
  return (
    <View style={{ gap: 4 }}>
      {rows.map((step) => (
        <View key={step.kind} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
          <Text style={text.muted}>
            {stepNames[step.kind]}
            {step.kind === 'work' && reps > 1 ? ` ×${reps}` : ''}
          </Text>
          <Text style={text.number}>{stepText(step)}</Text>
        </View>
      ))}
    </View>
  );
}

export async function begin(title: string, steps: Step[]): Promise<void> {
  try {
    await startRun(title, steps);
    if (router.canDismiss()) router.dismissAll();
    router.push('/run');
  } catch (error) {
    showError(error);
  }
}

export function showError(error: unknown): void {
  Alert.alert('Something went wrong', error instanceof Error ? error.message : String(error));
}
