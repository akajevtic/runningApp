import { addFix, breakTrack, emptyTrack, type Fix } from './track.ts';

const escape = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

export function toGpx(title: string, fixes: Fix[], breaks: { started: number }[]): string {
  const segments: string[][] = [[]];
  let track = emptyTrack;
  for (const fix of fixes) {
    while (segments.length <= breaks.length && breaks[segments.length - 1].started < fix.t) {
      segments.push([]);
      track = breakTrack(track);
    }
    const { accepted } = track;
    track = addFix(track, fix);
    if (track.accepted === accepted) continue;
    segments
      .at(-1)!
      .push(
        `<trkpt lat="${fix.lat.toFixed(7)}" lon="${fix.lon.toFixed(7)}"><time>${new Date(fix.t).toISOString()}</time></trkpt>`,
      );
  }
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="Running" xmlns="http://www.topografix.com/GPX/1/1">',
    `<trk><name>${escape(title)}</name><type>running</type>`,
    ...segments.filter((points) => points.length).map((points) => `<trkseg>\n${points.join('\n')}\n</trkseg>`),
    '</trk>',
    '</gpx>',
  ].join('\n');
}
