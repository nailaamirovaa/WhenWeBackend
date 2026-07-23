import { RRule } from 'rrule';

export interface RecurrenceSpec {
  rrule?: string | null;
  weekdays: number[];
  time?: string | null;
  interval: number;
  timeZone: string;
}

/** Returns the next `count` occurrences (as UTC Dates) after `after`, for either an RFC5545 rrule or a structured weekdays+time+interval spec. */
export function nextOccurrences(spec: RecurrenceSpec, after: Date, count: number): Date[] {
  if (spec.rrule) {
    const parsed = RRule.fromString(spec.rrule);
    // A bare RRULE string has no DTSTART; without one, rrule.js defaults it to
    // "now" at parse time, which can post-date `after` and hide every occurrence.
    // Pin it well before `after` so BYDAY/BYHOUR still anchor correctly.
    const dtstart = parsed.origOptions.dtstart ?? new Date(after.getTime() - 400 * 86_400_000);
    const rule = new RRule({ ...parsed.origOptions, dtstart });
    const horizon = new Date(after.getTime() + 366 * 86_400_000);
    return rule.between(after, horizon, false).slice(0, count);
  }

  if (!spec.weekdays.length || !spec.time) return [];

  const [hour, minute] = spec.time.split(':').map(Number);
  const interval = spec.interval ?? 1;

  // Anchor week 0 = the Sunday on/before `after`, so "every N weeks" has a stable reference point.
  const anchorWeekStart = new Date(after);
  anchorWeekStart.setUTCHours(0, 0, 0, 0);
  anchorWeekStart.setUTCDate(anchorWeekStart.getUTCDate() - anchorWeekStart.getUTCDay());

  const results: Date[] = [];
  const cursor = new Date(after);
  cursor.setUTCHours(0, 0, 0, 0);

  let guard = 0;
  while (results.length < count && guard < 400 * Math.max(interval, 1)) {
    guard += 1;
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    if (!spec.weekdays.includes(cursor.getUTCDay())) continue;

    const weeksSinceAnchor = Math.floor(
      (cursor.getTime() - anchorWeekStart.getTime()) / (7 * 86_400_000),
    );
    if (weeksSinceAnchor % interval !== 0) continue;

    const candidate = new Date(cursor);
    candidate.setUTCHours(hour, minute, 0, 0);
    if (candidate <= after) continue;

    results.push(candidate);
  }

  return results.slice(0, count);
}
