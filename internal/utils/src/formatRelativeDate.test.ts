import { describe, expect, it } from 'vitest';
import {
  formatRelativeDate,
  type RelativeDateLabels,
  ZH_HK_RELATIVE_DATE_LABELS,
} from './formatRelativeDate';

const atZone = (dateTime: string, timeZone: string): Temporal.Instant =>
  Temporal.PlainDateTime.from(dateTime).toZonedDateTime(timeZone).toInstant();

const atUtc = (dateTime: string): Temporal.Instant => atZone(dateTime, 'UTC');

const formatInZone = (
  date: Temporal.Instant,
  now: Temporal.Instant,
  timeZone = 'UTC',
  labels: RelativeDateLabels = ZH_HK_RELATIVE_DATE_LABELS,
): string => formatRelativeDate(date, now, labels, timeZone);

const NOW_UTC = atUtc('2026-05-11T12:00:00');

describe('formatRelativeDate', () => {
  it('returns 今日 for the same calendar day across hour boundaries', () => {
    expect(formatInZone(atUtc('2026-05-11T00:00:01'), NOW_UTC)).toBe('今日');
    expect(formatInZone(atUtc('2026-05-11T23:59:59'), NOW_UTC)).toBe('今日');
  });

  it('returns 尋日 for one calendar day ago, anchored on midnight rather than 24 hours', () => {
    expect(formatInZone(atUtc('2026-05-10T00:00:01'), NOW_UTC)).toBe('尋日');
    expect(formatInZone(atUtc('2026-05-11T23:59:00'), atUtc('2026-05-12T00:01:00'))).toBe('尋日');
  });

  it('returns 前日 for two calendar days ago, including across month boundaries', () => {
    expect(formatInZone(atUtc('2026-05-09T12:00:00'), NOW_UTC)).toBe('前日');
    expect(formatInZone(atUtc('2026-02-27T12:00:00'), atUtc('2026-03-01T12:00:00'))).toBe('前日');
  });

  it('returns N日前 at the 3-to-6 day boundaries', () => {
    expect(formatInZone(atUtc('2026-05-08T12:00:00'), NOW_UTC)).toBe('3日前');
    expect(formatInZone(atUtc('2026-05-05T12:00:00'), NOW_UTC)).toBe('6日前');
  });

  it('returns 上個禮拜X for 7–13 days ago using the target weekday (Sunday wraps to index 0)', () => {
    expect(formatInZone(atUtc('2026-05-04T12:00:00'), NOW_UTC)).toBe('上個禮拜一'); // Mon, 7d
    expect(formatInZone(atUtc('2026-05-03T12:00:00'), NOW_UTC)).toBe('上個禮拜日'); // Sun, 8d
    expect(formatInZone(atUtc('2026-05-02T12:00:00'), NOW_UTC)).toBe('上個禮拜六'); // Sat, 9d
    expect(formatInZone(atUtc('2026-05-01T12:00:00'), NOW_UTC)).toBe('上個禮拜五'); // Fri, 10d
    expect(formatInZone(atUtc('2026-04-30T12:00:00'), NOW_UTC)).toBe('上個禮拜四'); // Thu, 11d
    expect(formatInZone(atUtc('2026-04-29T12:00:00'), NOW_UTC)).toBe('上個禮拜三'); // Wed, 12d
    expect(formatInZone(atUtc('2026-04-28T12:00:00'), NOW_UTC)).toBe('上個禮拜二'); // Tue, 13d
  });

  it('returns M月D日 for 14+ days ago and for future dates', () => {
    expect(formatInZone(atUtc('2026-04-27T12:00:00'), NOW_UTC)).toBe('4月27日');
    expect(formatInZone(atUtc('2024-01-15T12:00:00'), NOW_UTC)).toBe('1月15日');
    expect(formatInZone(atUtc('2026-06-11T12:00:00'), NOW_UTC)).toBe('6月11日');
  });

  it('renders via a caller-supplied label set (language-neutral)', () => {
    const englishLabels: RelativeDateLabels = {
      today: 'today',
      yesterday: 'yesterday',
      dayBeforeYesterday: '2 days ago',
      daysAgo: days => `${days} days ago`,
      lastWeekday: weekdayIndex =>
        `last ${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][weekdayIndex]}`,
      absolute: date => `${date.month}/${date.day}`,
    };
    expect(formatInZone(atUtc('2026-05-11T09:00:00'), NOW_UTC, 'UTC', englishLabels)).toBe('today');
    expect(formatInZone(atUtc('2026-05-08T12:00:00'), NOW_UTC, 'UTC', englishLabels)).toBe(
      '3 days ago',
    );
    expect(formatInZone(atUtc('2026-05-04T12:00:00'), NOW_UTC, 'UTC', englishLabels)).toBe(
      'last Mon',
    );
    expect(formatInZone(atUtc('2026-04-27T12:00:00'), NOW_UTC, 'UTC', englishLabels)).toBe('4/27');
  });

  it('rolls calendar days in the specified time zone rather than UTC', () => {
    // Both instants fall on 2026-05-11 in UTC, but straddle midnight in Asia/Hong_Kong (+08:00).
    const beforeHkMidnight = Temporal.Instant.from('2026-05-11T15:30:00Z');
    const afterHkMidnight = Temporal.Instant.from('2026-05-11T16:30:00Z');
    expect(formatInZone(beforeHkMidnight, afterHkMidnight, 'UTC')).toBe('今日');
    expect(formatInZone(beforeHkMidnight, afterHkMidnight, 'Asia/Hong_Kong')).toBe('尋日');
  });

  it('counts calendar days across a DST spring-forward change (New York, 2026-03-08)', () => {
    // Local midnights 03-08 → 03-09 are 23h apart: a fixed 24h divisor would floor that to "today".
    expect(
      formatInZone(
        atZone('2026-03-08T12:00', 'America/New_York'),
        atZone('2026-03-09T12:00', 'America/New_York'),
        'America/New_York',
      ),
    ).toBe('尋日');
    expect(
      formatInZone(
        atZone('2026-03-02T12:00', 'America/New_York'),
        atZone('2026-03-09T12:00', 'America/New_York'),
        'America/New_York',
      ),
    ).toBe('上個禮拜一');
  });
});
