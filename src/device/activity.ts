import { requireOptionalNativeModule } from 'expo';

export type ActivityState = {
  title: string;
  status: string;
  offPace: boolean;
  distance: string;
  pace: string;
  elapsed: string;
  runningSince: number | null;
  step: string;
  stepLeft: string;
  stepEnds: number | null;
};

type Native = {
  start: (state: ActivityState) => Promise<void>;
  update: (state: ActivityState) => Promise<void>;
  end: () => Promise<void>;
};

const native = requireOptionalNativeModule<Native>('RunActivity');

const attempt = (task: Promise<void> | undefined) => void task?.catch(() => {});

export const startActivity = (state: ActivityState) => attempt(native?.start(state));
export const updateActivity = (state: ActivityState) => attempt(native?.update(state));
export const endActivity = () => attempt(native?.end());
