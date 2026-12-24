import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { currentStep, paceLabels, paceStatus, stepLeft } from '../core/coach.ts';
import { averagePace, formatClock, formatKm, formatPace } from '../core/format.ts';
import { amount, stepLabel, type Step } from '../core/goal.ts';
import { liveMeters } from '../core/track.ts';
import {
  cancelStart,
  continueRun,
  countDown,
  getRun,
  getStart,
  isPaused,
  movingSeconds,
  pauseRun,
  stopRun,
  type RunState,
  type Start,
} from '../device/recorder.ts';
import { getCoachSettings } from '../device/store.ts';
import { Button, colors, Stat, text } from '../ui/theme.tsx';
import { useStore } from '../ui/useStore.ts';
import { lapText, showError, stepText } from '../ui/workout.tsx';

const NO_SIGNAL_MS = 20_000;

export default function Run() {
  useStore();
  const [, redraw] = useState(0);
  const insets = useSafeAreaInsets();
  useEffect(() => {
    const timer = setInterval(() => redraw((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  const start = getStart();
  if (start) return <Starting start={start} />;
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
        : describePace(run);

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

      {step && left && run.steps.length > 1 ? (
        <Interval run={run} step={step} left={left} meters={meters} seconds={seconds} paused={paused} />
      ) : (
        <>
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
                <Text style={text.muted}>Target</Text>
                <Text style={text.heading}>{stepText(step)}</Text>
                {amount(left) !== '' && <Text style={text.body}>{amount(left)} to go</Text>}
              </>
            ) : (
              <Text style={text.heading}>{run.steps.length ? 'Goal reached' : 'Free run'}</Text>
            )}
          </View>
        </>
      )}

      <View style={{ gap: 12 }}>
        <Button label={paused ? 'Resume' : 'Pause'} onPress={paused ? continueRun : pauseRun} />
        <Button label="Finish" quiet onPress={confirmFinish} />
      </View>
    </View>
  );
}

function Starting({ start }: { start: Start }) {
  const insets = useSafeAreaInsets();
  const late = Date.now() - start.since >= NO_SIGNAL_MS;

  function cancel() {
    router.back();
    cancelStart().catch(showError);
  }

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 }]}>
      <View style={{ gap: 4 }}>
        <Text style={text.muted}>{start.title}</Text>
        <Text style={text.title}>{start.count === null ? 'Finding GPS' : 'Get ready'}</Text>
      </View>
      {start.count === null ? (
        <Text style={text.body}>
          {late
            ? 'No GPS signal yet. Move away from buildings, or start anyway. Distance counts once the signal arrives.'
            : 'The run starts after a countdown as soon as the signal is good.'}
        </Text>
      ) : (
        <Text style={styles.distance}>{start.count}</Text>
      )}
      <View style={{ gap: 12 }}>
        {late && start.count === null && <Button label="Start anyway" onPress={countDown} />}
        <Button label="Cancel" quiet onPress={cancel} />
      </View>
    </View>
  );
}

function Interval({
  run,
  step,
  left,
  meters,
  seconds,
  paused,
}: {
  run: RunState;
  step: Step;
  left: Step;
  meters: number;
  seconds: number;
  paused: boolean;
}) {
  const { coach, steps } = run;
  const next = steps[coach.step + 1];
  const last = coach.laps.findLast((lap) => steps[lap.step].kind === 'work');
  return (
    <>
      <View style={{ gap: 12 }}>
        <View style={styles.progress}>
          {steps.map((_, i) => (
            <View key={i} style={[styles.segment, i <= coach.step && { backgroundColor: colors.text }]} />
          ))}
        </View>
        <Text style={text.title}>{stepLabel(steps, coach.step)}</Text>
        <Text style={styles.distance} adjustsFontSizeToFit numberOfLines={1}>
          {countdown(left)}
        </Text>
        <Text style={text.muted}>left of {stepText(step)}</Text>
      </View>

      <View style={styles.row}>
        <Stat value={formatClock(seconds - coach.from.s)} label="this part" />
        <Stat value={formatPace(paused ? null : coach.pace)} label="pace now" />
      </View>
      <View style={styles.row}>
        <Stat value={formatClock(seconds)} label="total time" />
        <Stat value={formatKm(meters)} label="total km" />
      </View>

      <View style={styles.target}>
        <Text style={text.heading}>
          {next ? `Next: ${stepLabel(steps, coach.step + 1)}, ${stepText(next)}` : 'Last part'}
        </Text>
        {last && <Text style={text.muted}>Last fast part: {lapText(last)}</Text>}
      </View>
    </>
  );
}

function countdown(left: Step): string {
  if (left.seconds !== null) return formatClock(Math.ceil(left.seconds));
  return left.meters !== null && left.meters >= 950 ? `${formatKm(left.meters)} km` : amount(left);
}

function describePace(run: RunState) {
  const pace = paceStatus(run.coach, getCoachSettings().tolerance);
  if (pace === null) return { label: 'Recording', color: colors.text };
  return { label: paceLabels[pace], color: pace === 'good' ? colors.good : colors.bad };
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
  progress: { flexDirection: 'row', gap: 3 },
  segment: { flex: 1, height: 4, backgroundColor: colors.line },
  target: {
    borderColor: colors.line,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 4,
    paddingVertical: 18,
  },
});
