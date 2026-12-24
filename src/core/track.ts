export type Fix = {
  t: number;
  lat: number;
  lon: number;
  accuracy: number | null;
  speed: number | null;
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
const STANDING_MPS = 0.5;
const GAP_S = 10;
const GAP_MOVED_M = 30;

export function usableSpeed(speed: number | null, error: number | null): number | null {
  if (speed === null || error === null) return null;
  return Math.abs(speed - STANDING_MPS) > error ? speed : null;
}

const isMoving = (fix: Fix) => fix.speed !== null && fix.speed >= STANDING_MPS;

export function addFix(track: Track, fix: Fix): Track {
  if (fix.accuracy === null || fix.accuracy < 0 || fix.accuracy > MAX_ACCURACY_M) return track;
  if (!track.last || !track.anchor) {
    return { ...track, accepted: track.accepted + 1, last: fix, anchor: fix };
  }

  const seconds = (fix.t - track.last.t) / 1000;
  if (seconds <= 0) return track;
  const moved = distance(track.last, fix);
  if (moved / seconds > MAX_SPEED_MPS) return track;

  const lost = seconds > GAP_S && moved > GAP_MOVED_M;
  const step = distance(track.anchor, fix);
  const moving = isMoving(fix);
  const standing = fix.speed !== null && !moving && !isMoving(track.last);
  const needed = moving ? MIN_STEP_M : Math.max(MIN_STEP_M, track.anchor.accuracy! + fix.accuracy);
  const counts = step >= needed && (!standing || lost);
  return {
    meters: counts ? track.meters + step : standing ? liveMeters(track) : track.meters,
    accepted: track.accepted + 1,
    lostGaps: track.lostGaps + (lost ? 1 : 0),
    longestLostS: lost ? Math.max(track.longestLostS, seconds) : track.longestLostS,
    last: fix,
    anchor: counts || standing ? fix : track.anchor,
  };
}

export function breakTrack(track: Track): Track {
  return { ...track, last: null, anchor: null };
}

export function liveMeters(track: Track): number {
  if (!track.last || !track.anchor || track.last.speed === null) return track.meters;
  return track.meters + distance(track.anchor, track.last);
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
