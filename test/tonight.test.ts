import { describe, expect, it } from 'vitest';
import { ingest } from '../src/core/ingest.ts';
import type { State } from '../src/core/model.ts';
import { planTonight } from '../src/core/tonight.ts';
import { at, read, sees, student } from './help.ts';

const plan = (s: State, now = at('18:00')) => planTonight(s, now);
const titles = (jobs: { view: { title: string } }[]) => jobs.map((j) => j.view.title);
const kinds = (s: State, now = at('18:00')) => plan(s, now).reasons.map((r) => r.kind);
const FRI = '2026-10-16';
const WED = '2026-10-14';

describe('it never says clear when something is due', () => {
  it('work due first thing, opened after the evening is over', () => {
    const s = student([sees('classroom', 'Worksheet', { due: { date: WED, time: '08:00' } })]);
    const p = plan(s, at('22:05'));
    expect(p.verdict).toBe('tonight');
    expect(p.over).toBeGreaterThan(0);
  });

  it.each([
    ['an essay with nothing to count', 'Rhetorical analysis essay'],
    ['something to bring', 'Bring poster board'],
    ['a quiz', 'Unit 2 quiz'],
  ])('%s', (_, title) => {
    const s = student([sees('classroom', title, { due: { date: WED, time: '10:00' } })]);
    expect(titles(plan(s).tonight)).toEqual([title]);
  });

  it('every problem stuck', () => {
    const s = student([sees('classroom', '#1-3', { due: { date: WED, time: '10:00' } })]);
    for (const n of ['1', '2', '3']) s.items[0]!.marks[n] = { state: 'stuck' };
    expect(plan(s).verdict).toBe('tonight');
  });

  it('every problem done but not handed in', () => {
    const s = student([sees('classroom', '#1-3', { due: { date: WED, time: '10:00' } })]);
    for (const n of ['1', '2', '3']) s.items[0]!.marks[n] = { state: 'done', minutes: 2 };
    expect(plan(s).tonight[0]?.est.how).toBe('hand-in');
  });

  it('no time given means the start of school, not the evening', () => {
    const s = student([sees('classroom', 'Worksheet', { due: { date: WED } })]);
    expect(plan(s).tonight).toHaveLength(1);
  });

  it('an 11:59 pm stamp from Infinite Campus is not trusted on its own', () => {
    const due = { date: WED, time: '23:59' };
    const alone = student([sees('campus', 'WS 4.2', { due })], at('17:30'), [
      read('campus', at('17:30')),
    ]);
    expect(plan(alone).tonight).toHaveLength(1);
    const both = ingest(alone, [sees('classroom', 'WS 4.2', { due })], at('17:31'), [
      read('classroom', at('17:31')),
    ]).state;
    expect(plan(both).tonight).toHaveLength(0);
    expect(plan(both).waiting[0]?.until).toBe(WED);
  });

  it('11:59 pm on something handed over in class', () => {
    const s = student([
      sees('classroom', 'Notes', { text: 'On paper please', due: { date: WED, time: '23:59' } }),
    ]);
    expect(plan(s).tonight).toHaveLength(1);
  });

  it('two evenings of work with one evening to do it', () => {
    const essay = (n: number) =>
      sees('classroom', `Essay ${n}`, { due: { date: WED, time: '23:59' }, text: '1500 words' });
    const s = student([essay(1), essay(2), essay(3)]);
    const p = plan(s);
    expect(p.verdict).toBe('tonight');
    // Three 170 minute essays, 225 usable minutes tomorrow.
    expect(p.need).toBeGreaterThan(250);
  });
});

describe('it says almost when something is unproven', () => {
  it('nothing was ever read', () => {
    expect(kinds(student([], at('17:30'), []))).toEqual(['nothing-read']);
  });
  it('the hours are only our guess', () => {
    const s = student([]);
    s.settings.hoursConfirmed = false;
    expect(plan(s)).toMatchObject({ verdict: 'almost', reasons: [{ kind: 'hours' }] });
  });
  it('the page was loaded before school ended', () => {
    expect(kinds(student([], at('14:00')))).toEqual(['stale']);
  });
  it('a check from before the holidays has worn out', () => {
    const s = student([], at('15:30', '2026-12-18'));
    s.settings.daysOff = [
      '2026-12-21',
      '2026-12-22',
      '2026-12-23',
      '2026-12-24',
      '2026-12-25',
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
    ];
    expect(plan(s, at('19:00', '2026-12-18')).verdict).toBe('clear');
    expect(kinds(s, at('18:00', '2027-01-03'))).toEqual(['stale']);
  });
  it('a class page was read, but another class was not', () => {
    const s = student(
      [
        sees('classroom', 'Old', { status: 'turned-in' }),
        sees('classroom', 'Older', { className: 'Chemistry', status: 'turned-in' }),
      ],
      at('17:30'),
      [],
    );
    const bio = s.classes[0]!.id;
    s.checks = [read('classroom', at('17:30'), { scope: bio })];
    expect(plan(s).reasons).toMatchObject([
      { kind: 'stale', source: 'classroom', classIds: [s.classes[1]!.id] },
    ]);
    s.checks.push(read('classroom', at('17:40')));
    expect(plan(s).verdict).toBe('clear');
  });
  it('both systems count, not just one', () => {
    const s = student([
      sees('classroom', 'A', { status: 'turned-in' }),
      sees('campus', 'B', { status: 'graded' }),
    ]);
    expect(plan(s).reasons).toMatchObject([{ kind: 'stale', source: 'campus' }]);
  });
  it('a section of the page was closed', () => {
    expect(
      kinds(student([], at('17:30'), [read('classroom', at('17:30'), { gaps: ['Next week'] })])),
    ).toEqual(['gaps']);
  });
  it('a class no system shows', () => {
    const s = ingest(
      student([]),
      [sees('hand', 'Essay', { className: 'Spanish', due: { date: '2026-10-30' } })],
      at('17:40'),
    ).state;
    expect(kinds(s)).toEqual(['your-word']);
  });
  it('work without a date, or past work nobody has confirmed', () => {
    expect(kinds(student([sees('classroom', 'Someday')]))).toEqual(['undated']);
    const s = student(
      [sees('campus', 'WS 1', { due: { date: '2026-10-12', time: '10:00' } })],
      at('17:30'),
      [read('campus', at('17:30'))],
    );
    expect(plan(s)).toMatchObject({ verdict: 'almost', late: [], reasons: [{ kind: 'unsaid' }] });
  });
  it('one system says handed in and the other says missing', () => {
    const due = { date: '2026-10-12', time: '10:00' };
    const s = student(
      [
        sees('classroom', 'Lab 2', { due, status: 'turned-in' }),
        sees('campus', 'Lab 2', { due, status: 'missing' }),
      ],
      at('17:30'),
      [read('classroom', at('17:30')), read('campus', at('17:30'))],
    );
    expect(s.items).toHaveLength(1);
    expect(kinds(s)).toEqual(['conflict']);
  });
  it('two things that may be one', () => {
    const s = student(
      [
        sees('classroom', 'Lab 3 prelab', {
          due: { date: '2026-10-15', time: '23:59' },
          status: 'turned-in',
        }),
        sees('campus', 'Lab 3 report', { due: { date: FRI, time: '14:00' } }),
      ],
      at('17:30'),
      [read('classroom', at('17:30')), read('campus', at('17:30'))],
    );
    expect(s.items).toHaveLength(2);
    expect(kinds(s)).toEqual(['same']);
  });
});

describe('it does say clear when it is true', () => {
  it('with everything checked and the work far enough away', () => {
    const s = student([
      sees('classroom', 'Reading, pp. 10-19', { due: { date: FRI, time: '14:00' } }),
      sees('classroom', 'Done one', { due: { date: WED, time: '08:00' }, status: 'turned-in' }),
    ]);
    const p = plan(s);
    expect(p.verdict).toBe('clear');
    expect(p.waiting.map((w) => w.until)).toEqual(['2026-10-15']);
  });
  it('still at half past midnight', () => {
    expect(plan(student([]), at('00:30', WED)).verdict).toBe('clear');
  });
  it('excused work and work let go do not hold it back', () => {
    const s = student([
      sees('classroom', 'Lab', { due: { date: WED, time: '08:00' }, status: 'excused' }),
      sees('classroom', 'Ancient', { due: { date: '2026-09-01' }, status: 'missing' }),
    ]);
    expect(plan(s).late).toHaveLength(1);
    s.items[1]!.letGo = true;
    expect(plan(s).verdict).toBe('clear');
  });
  it('on the word of a student who looked at everything', () => {
    const s = student([], at('17:30'), [read('hand', at('17:30'), { by: 'student' })]);
    expect(plan(s).verdict).toBe('clear');
  });
});

describe('big work is walked towards its deadline', () => {
  const project = () =>
    student([
      sees('classroom', 'History essay', {
        text: '1200 words',
        due: { date: '2026-10-27', time: '08:00' },
      }),
    ]);

  it('leaves the first night alone', () => {
    expect(plan(project()).verdict).toBe('clear');
  });
  it('names the day it comes back, asks for one part at most, and is satisfied by it', () => {
    const s = project();
    const until = plan(s).waiting[0]?.until ?? '';
    expect(until > '2026-10-13' && until < '2026-10-17').toBe(true);
    s.checks[0]!.at = at('17:30', until);
    const p = plan(s, at('18:00', until));
    expect(p.tonight).toMatchObject([{ why: 'pace' }]);
    expect(p.tonight[0]!.minutes).toBeLessThanOrEqual(45);
    s.items[0]!.fraction = 0.35;
    expect(plan(s, at('19:00', until)).verdict).toBe('clear');
  });
  it('does not slide: ignoring it brings it back every night', () => {
    const s = project();
    for (const d of ['2026-10-19', '2026-10-21', '2026-10-23']) {
      expect(plan(s, at('18:00', d)).tonight).toHaveLength(1);
    }
  });
  it('does not flip between 60 and 61 minutes', () => {
    for (const minutes of [50, 51, 52, 60]) {
      const s = student([
        sees('classroom', 'Poster', { due: { date: '2026-10-20', time: '14:00' } }),
      ]);
      s.items[0]!.edits.minutes = minutes;
      expect(plan(s).verdict).toBe('clear');
    }
  });
});

it('a deadline inside the free window counts only the time before it', () => {
  // Two 50 minute jobs due at 7 pm tomorrow: 2 hours before it, 90 usable, so a little spills into tonight.
  const s = student([
    sees('classroom', 'Alpha', { due: { date: WED, time: '19:00' } }),
    sees('classroom', 'Beta', { due: { date: WED, time: '19:00' } }),
  ]);
  for (const i of s.items) i.edits.minutes = 50;
  const p = plan(s);
  expect(Math.round(p.need)).toBe(Math.round(2 * 50 * 1.168 - 90));
});
