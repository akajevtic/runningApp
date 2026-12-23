import { Unzip, UnzipInflate } from 'fflate';

export type ImportedRun = {
  source: 'health' | 'strava';
  started: number;
  ended: number;
  meters: number;
  seconds: number;
};

type Reader = { push: (text: string) => void; finish: () => ImportedRun[] };

const NOT_RECOGNISED = 'This file has no running data. Choose the Apple Health or Strava export.';

export async function readExport(chunks: AsyncIterable<Uint8Array>): Promise<ImportedRun[]> {
  let feed: ((chunk: Uint8Array, last: boolean) => void) | null = null;
  let finish: () => ImportedRun[] = () => {
    throw new Error(NOT_RECOGNISED);
  };

  for await (const chunk of chunks) {
    if (!feed) {
      if (chunk[0] === 0x50 && chunk[1] === 0x4b) {
        const zip = zipReader();
        feed = zip.push;
        finish = zip.finish;
      } else {
        const start = new TextDecoder().decode(chunk.subarray(0, 4000));
        const reader = /<\?xml|<HealthData/.test(start) ? healthReader() : stravaReader();
        const decoder = new TextDecoder();
        feed = (bytes, last) => reader.push(decoder.decode(bytes, { stream: !last }));
        finish = reader.finish;
      }
    }
    feed(chunk, false);
  }
  feed?.(new Uint8Array(0), true);
  return finish();
}

function zipReader() {
  const readers: Reader[] = [];
  const zip = new Unzip((file) => {
    const name = file.name.toLowerCase();
    const health = name.endsWith('.xml') && !name.includes('cda');
    const strava = name.endsWith('activities.csv');
    if (!health && !strava) return;
    const reader = health ? healthReader() : stravaReader();
    const decoder = new TextDecoder();
    readers.push(reader);
    file.ondata = (error, data, final) => {
      if (error) throw error;
      reader.push(decoder.decode(data, { stream: !final }));
    };
    file.start();
  });
  zip.register(UnzipInflate);
  return {
    push: (chunk: Uint8Array, last: boolean) => zip.push(chunk, last),
    finish: () => {
      if (!readers.length) throw new Error(NOT_RECOGNISED);
      return readers.flatMap((reader) => reader.finish());
    },
  };
}

const OPEN = '<Workout ';
const CLOSE = '</Workout>';

function healthReader(): Reader {
  const runs: ImportedRun[] = [];
  let buffer = '';
  return {
    push(text) {
      buffer += text;
      let at = 0;
      for (;;) {
        const start = buffer.indexOf(OPEN, at);
        if (start < 0) {
          buffer = buffer.slice(Math.max(at, buffer.length - OPEN.length));
          return;
        }
        const tagEnd = buffer.indexOf('>', start);
        const end =
          tagEnd < 0 ? -1 : buffer[tagEnd - 1] === '/' ? tagEnd + 1 : buffer.indexOf(CLOSE, tagEnd);
        if (end < 0) {
          buffer = buffer.slice(start);
          return;
        }
        const run = healthRun(buffer.slice(start, tagEnd), buffer.slice(tagEnd, end));
        if (run) runs.push(run);
        at = end;
      }
    },
    finish: () => runs,
  };
}

function healthRun(tag: string, body: string): ImportedRun | null {
  const workout = attributes(tag);
  if (workout.workoutActivityType !== 'HKWorkoutActivityTypeRunning') return null;
  let distance = toMeters(workout.totalDistance, workout.totalDistanceUnit);
  if (!distance) {
    const line = body
      .match(/<WorkoutStatistics [^>]*>/g)
      ?.find((item) => item.includes('DistanceWalkingRunning'));
    const total = line ? attributes(line) : {};
    distance = toMeters(total.sum, total.unit);
  }
  const started = healthDate(workout.startDate);
  const ended = healthDate(workout.endDate);
  const perUnit = { s: 1, sec: 1, min: 60, hr: 3600, h: 3600 }[workout.durationUnit ?? ''];
  const seconds = perUnit ? Number(workout.duration) * perUnit : (ended - started) / 1000;
  return valid({ source: 'health', started, ended, meters: distance, seconds });
}

function attributes(tag: string): Partial<Record<string, string>> {
  return Object.fromEntries([...tag.matchAll(/([\w:]+)="([^"]*)"/g)].map((match) => [match[1], match[2]]));
}

function toMeters(value: string | undefined, unit: string | undefined): number {
  const perUnit = { m: 1, km: 1000, mi: 1609.344, ft: 0.3048, yd: 0.9144 }[unit ?? ''];
  return perUnit ? Number(value) * perUnit : 0;
}

function healthDate(text: string | undefined): number {
  const match = /^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d) ([+-]\d\d)(\d\d)$/.exec(text ?? '');
  return match ? Date.parse(`${match[1]}T${match[2]}${match[3]}:${match[4]}`) : NaN;
}

function stravaReader(): Reader {
  const parts: string[] = [];
  return {
    push: (text) => void parts.push(text),
    finish: () => stravaRuns(parts.join('')),
  };
}

function stravaRuns(text: string): ImportedRun[] {
  const [header = [], ...rows] = parseCsv(text.replace(/^\uFEFF/, ''));
  const names = header.map((name) => name.trim().toLowerCase());
  const column = {
    type: names.indexOf('activity type'),
    date: names.indexOf('activity date'),
    distance: names.lastIndexOf('distance'),
    elapsed: names.lastIndexOf('elapsed time'),
    moving: names.lastIndexOf('moving time'),
  };
  if (column.type < 0 || column.date < 0 || column.distance < 0 || column.elapsed < 0) {
    throw new Error(NOT_RECOGNISED);
  }
  const perUnit = names.indexOf('distance') === column.distance ? 1000 : 1;

  return rows.flatMap((row) => {
    if (!/run/i.test(row[column.type] ?? '')) return [];
    const started = stravaDate(row[column.date] ?? '');
    const elapsed = Number(row[column.elapsed]);
    const run = valid({
      source: 'strava',
      started,
      ended: started + elapsed * 1000,
      meters: Number((row[column.distance] ?? '').replace(',', '')) * perUnit,
      seconds: Number(row[column.moving]) || elapsed,
    });
    return run ? [run] : [];
  });
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function stravaDate(text: string): number {
  const iso = /^(\d{4})-(\d\d)-(\d\d)[ T](\d\d):(\d\d):(\d\d)/.exec(text);
  if (iso) {
    const [y, m, d, h, min, s] = iso.slice(1).map(Number);
    return Date.UTC(y, m - 1, d, h, min, s);
  }
  const month = MONTHS.findIndex((name) => text.toLowerCase().includes(name));
  const day = /\b(\d{1,2})\b(?!:)/.exec(text);
  const year = /\b(\d{4})\b/.exec(text);
  const time = /(\d{1,2}):(\d\d):(\d\d)\s*([ap]m)?/i.exec(text);
  if (month < 0 || !day || !year || !time) return NaN;
  const half = time[4]?.toLowerCase();
  const hour = half ? (Number(time[1]) % 12) + (half === 'pm' ? 12 : 0) : Number(time[1]);
  return Date.UTC(Number(year[1]), month, Number(day[1]), hour, Number(time[2]), Number(time[3]));
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  for (const match of text.matchAll(/(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r?\n|$)/g)) {
    row.push(match[1]?.replaceAll('""', '"') ?? match[2] ?? '');
    if (match[3] !== ',') {
      if (row.length > 1 || row[0]) rows.push(row);
      row = [];
    }
  }
  return rows;
}

function valid(run: ImportedRun): ImportedRun | null {
  const ok =
    Number.isFinite(run.started) && run.ended > run.started && run.meters > 0 && run.seconds > 0;
  return ok ? run : null;
}
