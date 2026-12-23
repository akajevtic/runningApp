const DAY_MS = 86_400_000;

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function toDay(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / DAY_MS;
}

export function fromDay(n: number): string {
  return new Date(n * DAY_MS).toISOString().slice(0, 10);
}

export function weekday(n: number): number {
  return (((n + 3) % 7) + 7) % 7;
}

export function mondayOf(n: number): number {
  return n - weekday(n);
}

export function localDay(time: number): string {
  const date = new Date(time);
  return fromDay(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS);
}

export function addDays(day: string, days: number): string {
  return fromDay(toDay(day) + days);
}

export function formatDay(day: string, withYear = false): string {
  const [y, m, d] = day.split('-').map(Number);
  return `${WEEKDAYS[weekday(toDay(day))]} ${d} ${MONTHS[m - 1]}${withYear ? ` ${y}` : ''}`;
}
