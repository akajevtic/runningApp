import {
  isHealthDataAvailable,
  queryStatisticsForQuantity,
  queryWorkoutSamples,
  requestAuthorization,
  WorkoutActivityType,
} from '@kingstinct/react-native-healthkit';

export type HealthRun = {
  id: string;
  date: Date;
  source: string;
  km: number | null;
  seconds: number;
  heartRate: number | null;
  hasRoute: boolean;
};

const DISTANCE = 'HKQuantityTypeIdentifierDistanceWalkingRunning';
const HEART_RATE = 'HKQuantityTypeIdentifierHeartRate';

export async function readRecentRuns(): Promise<HealthRun[]> {
  if (!isHealthDataAvailable()) throw new Error('Apple Health is not available on this device.');
  await requestAuthorization({
    toRead: ['HKWorkoutTypeIdentifier', 'HKWorkoutRouteTypeIdentifier', DISTANCE, HEART_RATE],
  });
  const workouts = await queryWorkoutSamples({
    limit: 10,
    ascending: false,
    filter: { workoutActivityType: WorkoutActivityType.running },
  });
  return Promise.all(
    workouts.map(async (workout) => {
      const { startDate, endDate } = workout;
      const [heartRate, routes] = await Promise.all([
        queryStatisticsForQuantity(HEART_RATE, ['discreteAverage'], {
          unit: 'count/min',
          filter: { date: { startDate, endDate } },
        }),
        workout.getWorkoutRoutes(),
      ]);
      return {
        id: workout.uuid,
        date: startDate,
        source: workout.sourceRevision.source.name,
        km: workout.totalDistance ? workout.totalDistance.quantity / 1000 : null,
        seconds: (endDate.getTime() - startDate.getTime()) / 1000,
        heartRate: heartRate.averageQuantity?.quantity ?? null,
        hasRoute: routes.length > 0,
      };
    }),
  );
}
