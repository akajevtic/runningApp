import { router } from 'expo-router';
import { ScrollView, Text, View } from 'react-native';

import { formatDay, localDay } from '../../core/days.ts';
import { shortKm } from '../../core/format.ts';
import { getRun } from '../../device/recorder.ts';
import { getHistory } from '../../device/store.ts';
import { getTraining, resumePlan, today } from '../../device/training.ts';
import { Button, Section, page, text } from '../../ui/theme.tsx';
import { useStore } from '../../ui/useStore.ts';
import { begin, StepList, workoutNames } from '../../ui/workout.tsx';

export default function Today() {
  useStore();
  const day = today();
  const { goal, paused, workouts } = getTraining();
  const running = getRun() !== null;
  const doneMeters = getHistory()
    .filter((run) => localDay(run.started) === day)
    .reduce((sum, run) => sum + run.meters, 0);
  const workout = doneMeters >= 1000 ? undefined : workouts.find((item) => item.date === day);
  const next = workouts.find((item) => item.date > day);

  return (
    <ScrollView
      style={page.screen}
      contentContainerStyle={page.content}
      contentInsetAdjustmentBehavior="automatic"
    >
      <Text style={text.title}>{formatDay(day)}</Text>

      {running ? (
        <Section>
          <Text style={text.heading}>A run is in progress</Text>
          <Button label="Back to the run" onPress={() => router.push('/run')} />
        </Section>
      ) : paused ? (
        <Section>
          <Text style={text.heading}>Plan is paused</Text>
          <Text style={text.muted}>When you feel well again, the plan restarts gently.</Text>
          <Button label="I'm ready to run again" onPress={resumePlan} />
        </Section>
      ) : workout ? (
        <Section>
          <View>
            <Text style={text.heading}>{workoutNames[workout.kind]}</Text>
            <Text style={text.figure}>{shortKm(workout.meters)} km</Text>
          </View>
          <StepList steps={workout.steps} />
          <Text style={text.muted}>{workout.why}</Text>
          <Button
            label="Start"
            onPress={() => begin(workoutNames[workout.kind], workout.steps)}
          />
        </Section>
      ) : (
        <Section>
          <Text style={text.heading}>
            {doneMeters > 0 ? `${shortKm(doneMeters)} km done today` : goal ? 'Rest day' : 'No plan yet'}
          </Text>
          {next ? (
            <Text style={text.muted}>
              Next: {workoutNames[next.kind].toLowerCase()}, {shortKm(next.meters)} km on {formatDay(next.date)}.
            </Text>
          ) : (
            <>
              <Text style={text.muted}>
                Choose a distance and a date. The plan is built around the days you can run.
              </Text>
              <Button label="Make a plan" onPress={() => router.push('/goal')} />
            </>
          )}
        </Section>
      )}

      {!running && (
        <Button label="Custom run" quiet onPress={() => router.push('/custom')} />
      )}
    </ScrollView>
  );
}
