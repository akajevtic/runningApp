const two = (n: number) => String(n).padStart(2, '0');

export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  return hours ? `${hours}:${two(minutes)}:${two(s % 60)}` : `${minutes}:${two(s % 60)}`;
}

export function formatPace(secondsPerKm: number | null): string {
  return secondsPerKm === null ? '--:--' : formatClock(Math.round(secondsPerKm));
}

export function formatRange([from, to]: [number, number]): string {
  const step = to < 3600 ? 10 : 60;
  const show = (seconds: number) => formatClock(Math.round(seconds / step) * step);
  return `${show(from)} to ${show(to)}`;
}

export function averagePace(meters: number, seconds: number): number | null {
  return meters < 50 ? null : (seconds / meters) * 1000;
}

export function formatKm(meters: number, digits = 2): string {
  return (meters / 1000).toFixed(digits);
}

export function shortKm(meters: number): string {
  return String(Math.round(meters / 100) / 10);
}

const count = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`;

export function speakDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const parts = [
    [Math.floor(s / 3600), 'hour'],
    [Math.floor((s % 3600) / 60), 'minute'],
    [s % 60, 'second'],
  ] as const;
  const spoken = parts.filter(([n]) => n > 0).map(([n, unit]) => count(n, unit));
  return spoken.length ? spoken.join(' ') : '0 seconds';
}

export function speakPace(secondsPerKm: number): string {
  return `${speakDuration(secondsPerKm)} per kilometer`;
}

export function speakDistance(meters: number): string {
  if (meters < 950) return count(Math.round(meters), 'meter');
  const km = Math.round(meters / 100) / 10;
  return `${km} kilometer${km === 1 ? '' : 's'}`;
}

export function speakSummary(meters: number, seconds: number): string {
  const pace = averagePace(meters, seconds);
  const average = pace === null ? '' : ` Average ${speakPace(pace)}.`;
  return `${speakDistance(meters)} in ${speakDuration(seconds)}.${average}`;
}
