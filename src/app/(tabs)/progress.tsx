import { router } from 'expo-router';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { formatDay, fromDay, localDay, mondayOf, toDay } from '../../core/days.ts';
import { averagePace, formatClock, formatKm, formatPace, formatRange, shortKm } from '../../core/format.ts';
import { predictRaces } from '../../core/fitness.ts';
import type { PastRun } from '../../core/history.ts';
import { getHistory } from '../../device/store.ts';
import { getPast, today } from '../../device/training.ts';
import { Section, colors, page, text } from '../../ui/theme.tsx';
import { useStore } from '../../ui/useStore.ts';

const WEEKS = 8;
const sources = { app: '', health: 'Apple Health', strava: 'Strava' };

export default function Progress() {
  useStore();
  const runs = getHistory();
  return (
    <FlatList
      style={page.screen}
      contentContainerStyle={[page.content, { gap: 0 }]}
      contentInsetAdjustmentBehavior="automatic"
      data={runs}
      keyExtractor={(run) => `${run.source}-${run.id}`}
      ListHeaderComponent={
        <View style={{ gap: 24, paddingBottom: 12 }}>
          <Text style={text.title}>Progress</Text>
          {runs.length > 0 && <WeeklyDistance runs={runs} />}
          <RaceTimes />
          <Text style={text.heading}>Runs</Text>
        </View>
      }
      ListEmptyComponent={
        <Text style={text.muted}>No runs yet. Go for one, or import your old runs in Settings.</Text>
      }
      renderItem={({ item }) => <RunRow run={item} />}
    />
  );
}

function RunRow({ run }: { run: PastRun }) {
  const row = (
    <>
      <View style={{ flex: 1 }}>
        <Text style={text.body}>{formatKm(run.meters)} km</Text>
        <Text style={text.muted}>
          {[formatDay(localDay(run.started), true), sources[run.source]].filter(Boolean).join(' · ')}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text style={text.number}>{formatClock(run.seconds)}</Text>
        <Text style={text.muted}>{formatPace(averagePace(run.meters, run.seconds))} /km</Text>
      </View>
    </>
  );
  return run.source === 'app' ? (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push(`/history/${run.id}`)}
      style={({ pressed }) => [styles.run, pressed && { opacity: 0.7 }]}
    >
      {row}
    </Pressable>
  ) : (
    <View style={styles.run}>{row}</View>
  );
}

function RaceTimes() {
  const prediction = predictRaces(getPast(), today());
  return (
    <Section>
      <Text style={text.heading}>Race times today</Text>
      {prediction ? (
        <>
          {prediction.races.map(({ name, range, longRun }) => (
            <View key={name} style={styles.race}>
              <Text style={text.muted}>{name}</Text>
              <Text style={range ? text.number : text.muted}>
                {range ? formatRange(range) : `Run ${longRun / 1000} km first`}
              </Text>
            </View>
          ))}
          <Text style={text.muted}>
            From your {shortKm(prediction.from.meters)} km in {formatClock(prediction.from.seconds)} on{' '}
            {formatDay(prediction.from.day)}. Half and marathon need a long run in the last 6 weeks.
          </Text>
        </>
      ) : (
        <Text style={text.muted}>Run 3 or 5 km as hard as you can to see your times.</Text>
      )}
    </Section>
  );
}

function WeeklyDistance({ runs }: { runs: PastRun[] }) {
  const thisWeek = mondayOf(toDay(today()));
  const weeks = Array.from({ length: WEEKS }, (_, i) => ({ monday: thisWeek - (WEEKS - 1 - i) * 7, meters: 0 }));
  for (const run of runs) {
    const i = (mondayOf(toDay(localDay(run.started))) - weeks[0].monday) / 7;
    if (i >= 0 && i < WEEKS) weeks[i].meters += run.meters;
  }
  const most = Math.max(1, ...weeks.map((week) => week.meters));
  return (
    <Section>
      <Text style={text.heading}>Kilometers per week</Text>
      <View style={styles.chart}>
        {weeks.map(({ monday, meters }) => {
          const label = formatDay(fromDay(monday)).slice(4);
          return (
            <View key={monday} accessible accessibilityLabel={`Week of ${label}, ${shortKm(meters)} kilometers`} style={styles.week}>
              <Text style={styles.value}>{meters ? Math.round(meters / 1000) : ''}</Text>
              <View style={[
                  styles.bar,
                  { height: Math.max(2, (meters / most) * 110) },
                  monday === thisWeek && { backgroundColor: colors.text },
                ]} />
              <Text style={styles.label}>{label.replace(' ', '\n')}</Text>
            </View>
          );
        })}
      </View>
    </Section>
  );
}

const styles = StyleSheet.create({
  race: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  run: {
    borderTopColor: colors.line,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 12,
  },
  chart: { flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
  week: { flex: 1, alignItems: 'center', gap: 4 },
  bar: { alignSelf: 'stretch', backgroundColor: colors.line },
  value: { color: colors.text, fontSize: 13, fontVariant: ['tabular-nums'] },
  label: { color: colors.muted, fontSize: 12, textAlign: 'center' },
});
