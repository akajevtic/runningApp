import { setAudioModeAsync, setIsAudioActiveAsync } from 'expo-audio';
import * as Speech from 'expo-speech';

export const voiceStats = { spoken: 0, failed: 0, lastError: '' };

let pending = 0;

export async function say(text: string): Promise<void> {
  pending++;
  let settled = false;
  const finish = (error?: unknown) => {
    if (settled) return;
    settled = true;
    clearTimeout(watchdog);
    if (error) {
      voiceStats.failed++;
      voiceStats.lastError = String(error);
    } else {
      voiceStats.spoken++;
    }
    pending--;
    if (pending === 0) setIsAudioActiveAsync(false).catch(noteError);
  };
  const watchdog = setTimeout(() => finish('Voice did not finish in 20 seconds'), 20_000);

  try {
    await setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      interruptionMode: 'duckOthers',
    });
    await setIsAudioActiveAsync(true);
    Speech.speak(text, {
      language: 'en-US',
      onDone: () => finish(),
      onStopped: () => finish('Voice was stopped'),
      onError: (error) => finish(error),
    });
  } catch (error) {
    finish(error);
  }
}

function noteError(error: unknown) {
  voiceStats.lastError = String(error);
}
