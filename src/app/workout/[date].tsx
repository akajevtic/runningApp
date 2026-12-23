import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

import { formatDay } from '../../core/days.ts';
import { shortKm } from '../../core/format.ts';
import { getRun } from '../../device/recorder.ts';
import { getTraining } from '../../device/training.ts';
import { Button, page, Section, text } from '../../ui/theme.tsx';
import { useStore } from '../../ui/useStore.ts';
import { begin, StepList, workoutName } from '../../ui/workout.tsx';

export default function WorkoutDetail() {
  const { date } = useLocalSearchParams<{ date: string }>();
  useStore();
  const [busy, setBusy] = useState(false);
  const workout = getTraining().workouts.find((item) => item.date === date);
  if (!workout) return <View style={page.screen} />;

  async function start() {
    setBusy(true);
    await begin(workoutName(workout!), workout!.steps);
    setBusy(false);
  }

  return (
    <ScrollView
      style={page.screen}
      contentContainerStyle={page.content}
      contentInsetAdjustmentBehavior="automatic"
    >
      <View>
        <Text style={text.muted}>{formatDay(workout.date, true)}</Text>
        <Text style={text.title}>{workoutName(workout)}</Text>
        <Text style={text.figure}>{shortKm(workout.meters)} km</Text>
      </View>
      <Section>
        <StepList steps={workout.steps} />
        <Text style={text.muted}>{workout.why}</Text>
      </Section>
      {getRun() ? (
        <Button label="Back to the run" onPress={() => router.push('/run')} />
      ) : (
        <Button label="Start" disabled={busy} onPress={start} />
      )}
    </ScrollView>
  );
}
