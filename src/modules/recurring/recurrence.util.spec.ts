import { nextOccurrences } from './recurrence.util';

describe('nextOccurrences', () => {
  it('finds the next N weekly occurrences on a single weekday', () => {
    // Wednesday 2024-01-03 12:00 UTC as the anchor "now".
    const after = new Date(Date.UTC(2024, 0, 3, 12, 0, 0));
    const results = nextOccurrences(
      { weekdays: [1], time: '20:00', interval: 1, timeZone: 'UTC', rrule: null },
      after,
      3,
    );

    expect(results).toHaveLength(3);
    for (const date of results) {
      expect(date.getUTCDay()).toBe(1);
      expect(date.getUTCHours()).toBe(20);
      expect(date.getTime()).toBeGreaterThan(after.getTime());
    }
    // Consecutive Mondays are exactly 7 days apart.
    expect(results[1].getTime() - results[0].getTime()).toBe(7 * 86_400_000);
    expect(results[2].getTime() - results[1].getTime()).toBe(7 * 86_400_000);
  });

  it('supports multiple weekdays per week', () => {
    const after = new Date(Date.UTC(2024, 0, 1, 0, 0, 0)); // Monday
    const results = nextOccurrences(
      { weekdays: [1, 4], time: '18:30', interval: 1, timeZone: 'UTC', rrule: null },
      after,
      4,
    );

    expect(results.map((d) => d.getUTCDay())).toEqual([4, 1, 4, 1]);
  });

  it('respects an interval > 1 (every N weeks)', () => {
    const after = new Date(Date.UTC(2024, 0, 1, 0, 0, 0)); // Monday, week 0
    const results = nextOccurrences(
      { weekdays: [1], time: '20:00', interval: 2, timeZone: 'UTC', rrule: null },
      after,
      3,
    );

    expect(results[1].getTime() - results[0].getTime()).toBe(14 * 86_400_000);
    expect(results[2].getTime() - results[1].getTime()).toBe(14 * 86_400_000);
  });

  it('parses an RFC5545 rrule string', () => {
    const after = new Date(Date.UTC(2024, 0, 3, 0, 0, 0));
    const results = nextOccurrences(
      {
        rrule: 'FREQ=WEEKLY;BYDAY=MO;BYHOUR=20;BYMINUTE=0;BYSECOND=0',
        weekdays: [],
        time: null,
        interval: 1,
        timeZone: 'UTC',
      },
      after,
      2,
    );

    expect(results).toHaveLength(2);
    expect(results[0].getUTCDay()).toBe(1);
  });

  it('returns an empty array when neither rrule nor weekdays+time are provided', () => {
    const after = new Date();
    const results = nextOccurrences(
      { weekdays: [], time: null, interval: 1, timeZone: 'UTC', rrule: null },
      after,
      3,
    );
    expect(results).toEqual([]);
  });
});
