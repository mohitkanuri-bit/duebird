import { describe, expect, it } from 'vitest';
import { findDate, withoutDate } from '../src/core/dates.ts';
import { dateOf, instantToDue, logicalDay, sayDue, sayMinutes, wall } from '../src/core/time.ts';

// A Tuesday, 9:40 pm.
const now = wall('2026-10-13', '21:40');
const read = (text: string, more = {}) => findDate(text, { now, ...more })?.due ?? null;

describe('dates as schools write them', () => {
  it.each([
    ['Due Tomorrow, 11:59 PM', '2026-10-14', '23:59'],
    ['Tomorrow, 8:00 AM', '2026-10-14', '08:00'],
    ['Due Today', '2026-10-13', undefined],
    ['Due 11:59 PM', '2026-10-13', '23:59'],
    ['Friday, 11:59 PM', '2026-10-16', '23:59'],
    ['Due Sunday, Oct 18', '2026-10-18', undefined],
    ['Due Mar 3', '2027-03-03', undefined],
    ['Mar 3, 2025', '2025-03-03', undefined],
    ['Due Nov 6, 2:15 PM', '2026-11-06', '14:15'],
    ['Saturday, Nov 28', '2026-11-28', undefined],
    ['due 24.12.2026', '2026-12-24', undefined],
    ['3rd of November', '2026-11-03', undefined],
    ['2026-10-20 14:30', '2026-10-20', '14:30'],
    ['Bio lab due fri 11:40', '2026-10-16', '11:40'],
    ['essay due next friday', '2026-10-23', undefined],
    ['worksheet at 9am on Thursday', '2026-10-15', '09:00'],
    ['Posted Oct 3, due Oct 19', '2026-10-19', undefined],
    ['hand in by noon tomorrow', '2026-10-14', '12:00'],
    ['due 10/20 at 3pm', '2026-10-20', '15:00'],
    ['due tomorrow at midnight', '2026-10-14', '23:59'],
  ])('%s', (text, date, time) => {
    expect(read(text)).toEqual(time ? { date, time } : { date });
  });

  it.each([
    'p. 214 #1-29 odd',
    'SAT practice',
    'read 3/4 of the chapter',
    'Unit 3.2 HW 5',
    'sun and moon diagram',
    'version 1.2.3',
    'You may use notes',
    'Lab 12:1 ratio',
  ])('finds no date in "%s"', (text) => {
    expect(read(text)).toBeNull();
  });

  it('reads weekdays as past on a missing list', () => {
    expect(read('Friday, 11:59 PM', { past: true })).toEqual({ date: '2026-10-09', time: '23:59' });
    expect(read('Oct 20', { past: true })).toEqual({ date: '2025-10-20' });
  });

  it('follows the day and month order, and says when it could be either', () => {
    expect(findDate('due 03/04', { now, dayFirst: true })).toMatchObject({
      due: { date: '2027-04-03' },
      unsure: true,
    });
    expect(findDate('due 11/12', { now })).toMatchObject({
      due: { date: '2026-11-12' },
      unsure: true,
    });
    expect(findDate('due 24/12', { now })).toMatchObject({
      due: { date: '2026-12-24' },
      unsure: false,
    });
  });

  it('leaves a clean title', () => {
    const line = 'Bio lab report, due Friday at 11:40 am';
    const f = findDate(line, { now });
    expect(f && withoutDate(line, f)).toBe('Bio lab report');
  });
});

describe('wall time', () => {
  it('turns the time Infinite Campus sends into the evening before', () => {
    const iso = '2026-01-15T04:59:00.000Z';
    expect(instantToDue(iso, 'America/New_York')).toEqual({ date: '2026-01-14', time: '23:59' });
    expect(instantToDue('2026-07-15T06:59:00.000Z', 'America/Los_Angeles')).toEqual({
      date: '2026-07-14',
      time: '23:59',
    });
    expect(instantToDue('nonsense')).toBeNull();
  });
  it('counts half past midnight as last night', () => {
    expect(logicalDay(wall('2026-10-14', '00:30'))).toBe('2026-10-13');
    expect(logicalDay(wall('2026-10-14', '04:00'))).toBe('2026-10-14');
    expect(dateOf(wall('2026-10-14', '00:30'))).toBe('2026-10-14');
  });
  it('speaks plainly', () => {
    expect(sayDue({ date: '2026-10-14', time: '08:15' }, '2026-10-13')).toBe('tomorrow, 8:15 am');
    expect(sayDue({ date: '2026-10-28' }, '2026-10-13')).toBe('Wed Oct 28');
    expect(sayMinutes(24)).toBe('25 min');
    expect(sayMinutes(90)).toBe('1 h 30 min');
  });
});
