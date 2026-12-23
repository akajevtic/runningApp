import { router } from 'expo-router';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { formatDay, fromDay, localDay, mondayOf, toDay } from '../../core/days.ts';
import { formatClock, shortKm } from '../../core/format.ts';
import { checkGoal, type Workout } from '../../core/plan.ts';
import { getHistory } from '../../device/store.ts';
import { deleteGoal, getPast, getTraining, pausePlan, resumePlan, today } from '../../device/training.ts';
import { Button, Section, colors, page, text } from '../../ui/theme.tsx';
import { useStore } from '../../ui/useStore.ts';
import { workoutName, workoutSummary } from '../../ui/workout.tsx';

export default function Plan() {
  useStore();
  const { goal, paused, pauses, workouts } = getTraining();
  const day = today();

  if (!goal) {
    return (
      <ScrollView
        style={page.screen}
        contentContainerStyle={page.content}
        contentInsetAdjustmentBehavior="automatic"
      >
        <Text style={text.title}>Plan</Text>
        <Section>
          <Text style={text.heading}>No plan yet</Text>
          <Text style={text.muted}>
            Import your past runs in Settings first if you have them. The plan then starts from your real level.
          </Text>
          <Button label="Make a plan" onPress={() => router.push('/goal')} />
        </Section>
      </ScrollView>
    );
  }

  const ran = new Set(
    getHistory()
      .filter((run) => run.meters >= 1000)
      .map((run) => localDay(run.started)),
  );
  const thisWeek = mondayOf(toDay(day));
  const weeks = [...Map.groupBy(workouts, (workout) => mondayOf(toDay(workout.date)))].filter(
    ([monday]) => monday >= thisWeek,
  );
  const past = workouts.filter((workout) => workout.date < day);
  const check = paused ? null : checkGoal(goal, getPast(), day, pauses);

  return (
    <ScrollView
      style={page.screen}
      contentContainerStyle={page.content}
      contentInsetAdjustmentBehavior="automatic"
    >
      <Text style={text.title}>Plan</Text>
      <Section>
        <Text style={text.heading}>
          {shortKm(goal.meters)} km{goal.targetSeconds ? ` in ${formatClock(goal.targetSeconds)}` : ''}
        </Text>
        <Text style={text.muted}>{formatDay(goal.raceDate, true)}</Text>
        {goal.raceDate < day ? (
          <Text style={text.body}>The race day has passed. Set a new goal to continue.</Text>
        ) : (
          check && <Text style={[text.body, !check.ok && { color: colors.bad }]}>{check.message}</Text>
        )}
        {past.length > 0 && (
          <Text style={text.muted}>
            {past.filter((workout) => ran.has(workout.date)).length} of {past.length} planned runs done
          </Text>
        )}
        <Button label="Change goal" quiet onPress={() => router.push('/goal')} />
      </Section>

      {paused ? (
        <Section>
          <Text style={text.heading}>Plan is paused</Text>
          <Text style={text.muted}>When you feel well again, the plan restarts gently.</Text>
          <Button label="I'm ready to run again" onPress={resumePlan} />
        </Section>
      ) : (
        weeks.map(([monday, items], i) => (
          <Section key={monday}>
            <View style={styles.between}>
              <Text style={text.heading}>{i === 0 && monday === thisWeek ? 'This week' : `Week of ${formatDay(fromDay(monday)).slice(4)}`}</Text>
              <Text style={text.muted}>{shortKm(items.reduce((sum, item) => sum + item.meters, 0))} km</Text>
            </View>
            {items.map((item) => (
              <Row key={item.date} workout={item} done={ran.has(item.date)} missed={item.date < day} />
            ))}
          </Section>
        ))
      )}

      {!paused && goal.raceDate >= day && (
        <Button
          label="I'm sick or injured"
          quiet
          onPress={() =>
            Alert.alert('Pause the plan?', 'Nothing is planned until you say you are ready again.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Pause', onPress: pausePlan },
            ])
          }
        />
      )}
      <Button
        label="Delete plan"
        quiet
        onPress={() =>
          Alert.alert('Delete this plan?', 'Your runs stay saved.', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Delete', style: 'destructive', onPress: deleteGoal },
          ])
        }
      />
    </ScrollView>
  );
}

function Row({ workout, done, missed }: { workout: Workout; done: boolean; missed: boolean }) {
  const status = done ? 'Done' : missed ? 'Missed' : workoutSummary(workout);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push(`/workout/${workout.date}`)}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}
    >
      <Text style={[text.muted, { width: 84 }]}>{formatDay(workout.date)}</Text>
      <View style={{ flex: 1 }}>
        <Text style={text.body}>{workoutName(workout)}</Text>
        <Text style={[text.muted, done && { color: colors.good }]}>{status}</Text>
      </View>
      <Text style={text.number}>{shortKm(workout.meters)} km</Text>
      <Text style={text.muted}>›</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48 },
});
