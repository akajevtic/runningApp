import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Alert, AppState, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';

import { formatClock, formatPace } from './src/core/track.ts';
import { readRecentRuns, type HealthRun } from './src/device/health.ts';
import { getRun, resumeIfNeeded, startRun, stopRun, type RunState } from './src/device/recorder.ts';
import { say, voiceStats } from './src/device/voice.ts';

export default function App() {
  const [, redraw] = useState(0);
  const [busy, setBusy] = useState(false);
  const [health, setHealth] = useState<HealthRun[] | string | null>(null);

  useEffect(() => {
    resumeIfNeeded().catch(showError);
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') redraw((n) => n + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const perform = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
    }
  };

  const run = getRun();
  const running = run !== null && run.ended === null;
  const rows = run ? runRows(run) : [];

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <StatusBar style="light" />
      <Text style={styles.title}>Phone test</Text>
      <Text style={styles.distance}>{((run?.track.meters ?? 0) / 1000).toFixed(2)} km</Text>

      <Button
        label={running ? 'Finish run' : 'Start run'}
        disabled={busy}
        onPress={() => perform(running ? stopRun : startRun)}
      />
      <Button label="Test voice" quiet onPress={() => perform(() => say('Speed up. You are 15 seconds per kilometer too slow.'))} />

      {rows.map(([label, value]) => (
        <Row key={label} label={label} value={value} />
      ))}
      {run && !running && (
        <Button label="Share report" quiet onPress={() => perform(() => shareReport(rows, health))} />
      )}

      <Text style={styles.heading}>Apple Health</Text>
      <Button
        label="Read my runs"
        quiet
        disabled={busy}
        onPress={() =>
          perform(async () => setHealth(await readRecentRuns().catch((error) => `Not available: ${message(error)}`)))
        }
      />
      {typeof health === 'string' && <Text style={styles.text}>{health}</Text>}
      {Array.isArray(health) && health.length === 0 && (
        <Text style={styles.text}>No runs found. Check that this app may read workouts in the Health app.</Text>
      )}
      {Array.isArray(health) &&
        health.map((item) => <Row key={item.id} label={item.date.toLocaleDateString('en-GB')} value={healthLine(item)} />)}
    </ScrollView>
  );
}

function runRows(run: RunState): [string, string][] {
  const { track } = run;
  const seconds = ((run.ended ?? Date.now()) - run.started) / 1000;
  const quietFor = track.last ? ((run.ended ?? Date.now()) - track.last.t) / 1000 : null;
  return [
    ['Time', formatClock(seconds)],
    ['Average pace', `${formatPace(track.meters, seconds)} /km`],
    ['GPS points used', String(track.accepted)],
    ['Points while locked', String(run.backgroundFixes)],
    ['GPS lost while moving', track.lostGaps ? `${track.lostGaps}x, longest ${Math.round(track.longestLostS)} s` : 'never'],
    [run.ended ? 'Last point before finish' : 'Last point', quietFor === null ? 'waiting for GPS' : `${Math.max(0, Math.round(quietFor))} s`],
    ['App restarted by iOS', `${run.restarts}x`],
    ['Voice', `${voiceStats.spoken} spoken, ${voiceStats.failed} failed`],
    ...(voiceStats.lastError ? [['Voice error', voiceStats.lastError] as [string, string]] : []),
    ...(run.error ? [['GPS error', run.error] as [string, string]] : []),
  ];
}

function healthLine(run: HealthRun): string {
  return [
    run.source,
    run.km === null ? 'no distance' : `${run.km.toFixed(2)} km`,
    formatClock(run.seconds),
    run.heartRate === null ? 'no heart rate' : `${Math.round(run.heartRate)} bpm`,
    run.hasRoute ? 'route' : 'no route',
  ].join(', ');
}

async function shareReport(rows: [string, string][], health: HealthRun[] | string | null) {
  const km = ((getRun()?.track.meters ?? 0) / 1000).toFixed(2);
  const healthText = Array.isArray(health) ? `${health.length} runs` : (health ?? 'not tested');
  const lines = [['Distance', `${km} km`], ...rows, ['Apple Health', healthText]];
  await Share.share({ message: lines.map((line) => line.join(': ')).join('\n') });
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));
const showError = (error: unknown) => Alert.alert('Something went wrong', message(error));

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value}>{value}</Text>
    </View>
  );
}

function Button(props: { label: string; onPress: () => void; quiet?: boolean; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={props.disabled}
      onPress={props.onPress}
      style={({ pressed }) => [
        styles.button,
        props.quiet && styles.quiet,
        (pressed || props.disabled) && styles.dim,
      ]}
    >
      <Text style={[styles.buttonText, props.quiet && styles.quietText]}>{props.label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#10151c' },
  content: { padding: 24, paddingTop: 72, paddingBottom: 48, gap: 12 },
  title: { color: '#a9b4c2', fontSize: 17 },
  distance: { color: '#ffffff', fontSize: 64, fontWeight: '700', fontVariant: ['tabular-nums'] },
  heading: { color: '#ffffff', fontSize: 22, fontWeight: '600', marginTop: 24 },
  text: { color: '#a9b4c2', fontSize: 16 },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 16 },
  label: { color: '#a9b4c2', fontSize: 16 },
  value: { color: '#ffffff', fontSize: 16, flexShrink: 1, textAlign: 'right' },
  button: { backgroundColor: '#ff6b35', borderRadius: 14, padding: 18, alignItems: 'center' },
  buttonText: { color: '#10151c', fontSize: 18, fontWeight: '700' },
  quiet: { backgroundColor: '#1e2733' },
  quietText: { color: '#ffffff' },
  dim: { opacity: 0.6 },
});
