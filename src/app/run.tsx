import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { currentStep, stepLeft } from '../core/coach.ts';
import { averagePace, formatClock, formatKm, formatPace } from '../core/format.ts';
import { liveMeters } from '../core/track.ts';
import { continueRun, getRun, isPaused, movingSeconds, pauseRun, stopRun } from '../device/recorder.ts';
import { getCoachSettings } from '../device/store.ts';
import { Button, colors, Stat, text } from '../ui/theme.tsx';
import { useStore } from '../ui/useStore.ts';
import { amount, showError, stepNames, stepText } from '../ui/workout.tsx';

export default function Run() {
  useStore();
  const [, redraw] = useState(0);
  const insets = useSafeAreaInsets();
  useEffect(() => {
    const timer = setInterval(() => redraw((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  const run = getRun();
  if (!run) return <View style={styles.screen} />;

  const paused = isPaused(run);
  const meters = liveMeters(run.track);
  const seconds = movingSeconds(run);
  const step = currentStep(run.coach);
  const left = stepLeft(run.coach, meters, seconds);
  const status = paused
    ? { label: 'Paused', color: colors.muted }
    : run.error
      ? { label: run.error, color: colors.bad }
      : run.track.accepted === 0
        ? { label: 'Finding GPS', color: colors.muted }
        : paceStatus(run.coach.pace, step?.pace ?? null, step?.ceiling ?? false);

  async function finish() {
    try {
      const id = await stopRun();
      if (id === null) router.back();
      else router.replace(`/history/${id}`);
    } catch (error) {
      showError(error);
    }
  }

  function confirmFinish() {
    Alert.alert('Finish this run?', undefined, [
      { text: 'Keep running', style: 'cancel' },
      { text: 'Finish', style: 'destructive', onPress: finish },
    ]);
  }

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 }]}>
      <View style={{ gap: 4 }}>
        <Text style={text.muted}>{run.title}</Text>
        <Text style={[text.title, { color: status.color }]}>{status.label}</Text>
      </View>

      <View>
        <Text style={styles.distance} adjustsFontSizeToFit numberOfLines={1}>
          {formatKm(meters)}
        </Text>
        <Text style={text.muted}>kilometers</Text>
      </View>

      <View style={styles.row}>
        <Stat value={formatClock(seconds)} label="time" />
        <Stat value={formatPace(paused ? null : run.coach.pace)} label="pace now" />
        <Stat value={formatPace(averagePace(meters, seconds))} label="average" />
      </View>

      <View style={styles.target}>
        {step && left ? (
          <>
            <Text style={text.muted}>
              {run.steps.length > 1 ? `${stepNames[step.kind]}, step ${run.coach.step + 1} of ${run.steps.length}` : 'Target'}
            </Text>
            <Text style={text.heading}>{stepText(step)}</Text>
            {amount(left) !== '' && <Text style={text.body}>{amount(left)} to go</Text>}
          </>
        ) : (
          <Text style={text.heading}>{run.steps.length ? 'Goal reached' : 'Free run'}</Text>
        )}
      </View>

      <View style={{ gap: 12 }}>
        <Button label={paused ? 'Resume' : 'Pause'} onPress={paused ? continueRun : pauseRun} />
        <Button label="Finish" quiet onPress={confirmFinish} />
      </View>
    </View>
  );
}

function paceStatus(pace: number | null, target: number | null, ceiling: boolean) {
  if (pace === null || target === null) return { label: 'Recording', color: colors.text };
  const { tolerance } = getCoachSettings();
  if (pace < target - tolerance) return { label: 'Too fast', color: colors.bad };
  if (pace > target + tolerance && !ceiling) return { label: 'Too slow', color: colors.bad };
  return { label: 'On pace', color: colors.good };
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
    paddingHorizontal: 24,
    justifyContent: 'space-between',
  },
  distance: { color: colors.text, fontSize: 112, fontWeight: '600', letterSpacing: -5, fontVariant: ['tabular-nums'] },
  row: { flexDirection: 'row', gap: 12 },
  target: {
    borderColor: colors.line,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 4,
    paddingVertical: 18,
  },
});
