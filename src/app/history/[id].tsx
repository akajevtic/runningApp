import { router, useLocalSearchParams } from 'expo-router';
import { Alert, ScrollView, Share, StyleSheet, Text, View } from 'react-native';

import { formatDay, localDay } from '../../core/days.ts';
import { averagePace, formatClock, formatKm, formatPace } from '../../core/format.ts';
import { stepLabel } from '../../core/goal.ts';
import { toGpx } from '../../core/gpx.ts';
import { liveMeters } from '../../core/track.ts';
import { shareGpx } from '../../device/files.ts';
import { deleteRun, loadRun, movingSeconds, type RunState } from '../../device/recorder.ts';
import { setEffort } from '../../device/store.ts';
import { voiceStats } from '../../device/voice.ts';
import { RouteMap } from '../../ui/RouteMap.tsx';
import { Button, Section, Choice, page, Stat, text } from '../../ui/theme.tsx';
import { useStore } from '../../ui/useStore.ts';
import { lapText, showError } from '../../ui/workout.tsx';

const efforts = Array.from({ length: 10 }, (_, i) => ({ value: i + 1, label: String(i + 1) }));

export default function RunDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  useStore();
  const loaded = loadRun(Number(id));
  if (!loaded) return <View style={page.screen} />;

  const { run, fixes } = loaded;
  const meters = liveMeters(run.track);
  const seconds = movingSeconds(run);
  const laps = run.coach.splits.map((end, i) => end - (run.coach.splits[i - 1] ?? 0));

  const fastLaps = run.steps.length > 1 ? run.coach.laps.filter((lap) => run.steps[lap.step].kind === 'work') : [];

  function confirmDelete() {
    Alert.alert('Delete this run?', 'This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          router.back();
          deleteRun(run.id);
        },
      },
    ]);
  }

  return (
    <ScrollView
      style={page.screen}
      contentContainerStyle={page.content}
      contentInsetAdjustmentBehavior="automatic"
    >
      <View>
        <Text style={text.muted}>{formatDay(localDay(run.started), true)}</Text>
        <Text style={text.title}>{run.title}</Text>
      </View>
      <View style={styles.row}>
        <Stat value={formatKm(meters)} label="km" />
        <Stat value={formatClock(seconds)} label="time" />
        <Stat value={formatPace(averagePace(meters, seconds))} label="per km" />
      </View>
      <RouteMap fixes={fixes} />

      <Section>
        <Text style={text.heading}>How hard was it?</Text>
        <Text style={text.muted}>1 is very easy, 10 is all you had. The plan uses this.</Text>
        <Choice
          columns={5}
          options={efforts}
          selected={(value) => value === run.effort}
          onSelect={(value) => setEffort(run.id, value)}
        />
      </Section>

      {fastLaps.length > 0 && (
        <Section>
          <Text style={text.heading}>Fast parts</Text>
          {fastLaps.map((lap) => (
            <View key={lap.step} style={styles.lap}>
              <Text style={text.muted}>{stepLabel(run.steps, lap.step)}</Text>
              <Text style={text.number}>{lapText(lap)}</Text>
            </View>
          ))}
        </Section>
      )}

      {laps.length > 0 && (
        <Section>
          <Text style={text.heading}>Kilometers</Text>
          {laps.map((lap, i) => (
            <View key={i} style={styles.lap}>
              <Text style={text.muted}>{i + 1}</Text>
              <Text style={text.number}>{formatClock(Math.round(lap))}</Text>
            </View>
          ))}
        </Section>
      )}

      {run.track.accepted > 0 && (
        <Section>
          <Text style={text.heading}>Strava</Text>
          <Text style={text.muted}>Choose Save to Files, then upload the file at strava.com/upload/select.</Text>
          <Button
            label="Save file for Strava"
            quiet
            onPress={() => {
              shareGpx(localDay(run.started), toGpx(run.title, fixes, run.breaks)).catch(showError);
            }}
          />
        </Section>
      )}

      <Section>
        <Text style={text.heading}>Recording</Text>
        <Text style={text.muted}>{recording(run)}</Text>
        <Button
          label="Share report"
          quiet
          onPress={() => {
            Share.share({ message: report(run, meters, seconds) }).catch(showError);
          }}
        />
      </Section>
      <Button label="Delete run" quiet onPress={confirmDelete} />
    </ScrollView>
  );
}

function recording({ track }: RunState): string {
  if (track.accepted === 0) return 'No usable GPS positions.';
  if (track.lostGaps === 0) return 'GPS worked the whole time.';
  return `GPS was lost ${track.lostGaps} ${track.lostGaps === 1 ? 'time' : 'times'}, longest ${formatClock(track.longestLostS)}.`;
}

function report(run: RunState, meters: number, seconds: number): string {
  return [
    `Distance: ${formatKm(meters)} km`,
    `Time: ${formatClock(seconds)}`,
    `Pace: ${formatPace(averagePace(meters, seconds))} /km`,
    `GPS points: ${run.track.accepted}, ${run.backgroundFixes} with the screen locked`,
    `GPS lost: ${run.track.lostGaps}, longest ${formatClock(run.track.longestLostS)}`,
    `Restarts: ${run.restarts}`,
    `Voice since opening: ${voiceStats.spoken} spoken, ${voiceStats.failed} failed ${voiceStats.lastError}`.trim(),
  ].join('\n');
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 12 },
  lap: { flexDirection: 'row', justifyContent: 'space-between' },
});
