export type Fix = {
  t: number;
  lat: number;
  lon: number;
  accuracy: number | null;
};

export type Track = {
  meters: number;
  accepted: number;
  lostGaps: number;
  longestLostS: number;
  last: Fix | null;
  anchor: Fix | null;
};

export const emptyTrack: Track = {
  meters: 0,
  accepted: 0,
  lostGaps: 0,
  longestLostS: 0,
  last: null,
  anchor: null,
};

const MAX_ACCURACY_M = 30;
const MAX_SPEED_MPS = 12;
const MIN_STEP_M = 5;
const GAP_S = 10;
const GAP_MOVED_M = 30;

export function addFix(track: Track, fix: Fix): Track {
  if (fix.accuracy === null || fix.accuracy < 0 || fix.accuracy > MAX_ACCURACY_M) return track;
  if (!track.last || !track.anchor) {
    return { ...track, accepted: 1, last: fix, anchor: fix };
  }

  const seconds = (fix.t - track.last.t) / 1000;
  if (seconds <= 0) return track;
  const moved = distance(track.last, fix);
  if (moved / seconds > MAX_SPEED_MPS) return track;

  const lost = seconds > GAP_S && moved > GAP_MOVED_M;
  const step = distance(track.anchor, fix);
  const counts = step >= MIN_STEP_M;
  return {
    meters: track.meters + (counts ? step : 0),
    accepted: track.accepted + 1,
    lostGaps: track.lostGaps + (lost ? 1 : 0),
    longestLostS: lost ? Math.max(track.longestLostS, seconds) : track.longestLostS,
    last: fix,
    anchor: counts ? fix : track.anchor,
  };
}

function distance(a: Fix, b: Fix): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

function paceSeconds(meters: number, seconds: number): number | null {
  return meters < 50 ? null : Math.round((seconds / meters) * 1000);
}

export function formatPace(meters: number, seconds: number): string {
  const pace = paceSeconds(meters, seconds);
  return pace === null ? '--:--' : formatClock(pace);
}

export function formatClock(totalSeconds: number): string {
  const s = Math.floor(totalSeconds);
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const two = (n: number) => String(n).padStart(2, '0');
  return hours ? `${hours}:${two(minutes)}:${two(s % 60)}` : `${minutes}:${two(s % 60)}`;
}

export function minuteCue(meters: number, seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const cue = `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}. ${(meters / 1000).toFixed(2)} kilometers.`;
  const pace = paceSeconds(meters, seconds);
  if (pace === null) return cue;
  return `${cue} Average pace ${Math.floor(pace / 60)} minutes ${pace % 60} seconds per kilometer.`;
}
