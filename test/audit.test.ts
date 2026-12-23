/** Every one of these was a real way to get a false "You're clear" or a wrong count, found by an audit. */
import { describe, expect, it } from 'vitest';
import { findDate } from '../src/core/dates.ts';
import { estimate } from '../src/core/estimate.ts';
import { finePrint } from '../src/core/fineprint.ts';
import { ingest, joinClasses, joinItems, moveToClass, recordCheck } from '../src/core/ingest.ts';
import { classLikeness, findClass, openQuestions } from '../src/core/match.ts';
import { emptyState, type Sighting, type State, viewAll } from '../src/core/model.ts';
import { checkOf, readAnything } from '../src/core/read/index.ts';
import { readLoose } from '../src/core/read/loose.ts';
import { planTonight } from '../src/core/tonight.ts';
import { at, read, sees, student } from './help.ts';

const now = at('18:00');
const both = [read('classroom', at('17:30')), read('campus', at('17:30'))];
const wed = { due: { date: '2026-10-14', time: '08:00' } };
const verdict = (s: State) => planTonight(s, now).verdict;
const more = (s: State, list: Sighting[]) => ingest(s, list, now, both).state;
const type = (s: State, line: string, when = now) =>
  ingest(
    s,
    readLoose(line, { now: when, dayFirst: false, classes: s.classes.map((c) => c.name) }, 'hand')
      .sightings,
    when,
  ).state;
const paste = (text: string, s = student([], now, [])) => {
  const page = readAnything(text, { now, dayFirst: false, classes: s.classes.map((c) => c.name) });
  const res = ingest(s, page.sightings, now);
  const c = checkOf(page, (n) => findClass(res.state.classes, n, page.source)?.id, now, true);
  return { page, check: c, state: c ? ingest(res.state, [], now, [c]).state : res.state };
};

describe('finished work never hides new work', () => {
  it('typed again with a date', () => {
    const s = type(student([], now), 'bio worksheet');
    s.items[0]!.finishedAt = at('19:00', '2026-10-01');
    expect(verdict(type(s, 'bio worksheet due tomorrow'))).toBe('tonight');
  });
  it('posted again with a date, or without one', () => {
    const s = student([sees('classroom', 'Journal entry')]);
    s.items[0]!.finishedAt = at('19:00', '2026-10-01');
    expect(verdict(more(s, [sees('classroom', 'Journal entry', wed)]))).toBe('tonight');
    const old = student([sees('classroom', 'Journal entry', { due: { date: '2026-10-01' } })]);
    old.items[0]!.letGo = true;
    expect(verdict(more(old, [sees('classroom', 'Journal entry')]))).toBe('almost');
  });
  it.each(['campus', 'friend', 'hand'] as const)('daily work seen next in %s', (source) => {
    const s = student([
      sees('classroom', 'Daily warm up', { due: { date: '2026-10-13' }, status: 'turned-in' }),
    ]);
    expect(verdict(more(s, [sees(source, 'Daily warm up', wed)]))).toBe('tonight');
  });
  it.each([
    ['Ch 4 worksheet part A', 'Ch 4 worksheet part B'],
    ['Unit 3 Homework', 'Unit 3 Homework 2'],
    ['Unit 3 Vocab', 'Unit 3 Vocab Sentences'],
    ['Homework 3', 'Assignment 3'],
  ])('%s and %s', (a, b) => {
    const s = student([sees('classroom', a, { ...wed, status: 'turned-in' })]);
    expect(verdict(more(s, [sees('campus', b, wed)]))).toBe('tonight');
    expect(verdict(more(s, [sees('classroom', b, wed)]))).toBe('tonight');
  });
  it('but the same title on the same day is one job', () => {
    const s = student([sees('classroom', 'Lab 2', { ...wed, status: 'turned-in' })]);
    const r = more(s, [sees('campus', 'Lab 2', wed)]);
    expect(r.items).toHaveLength(1);
    expect(verdict(r)).toBe('clear');
  });
  it('graded in one place, open in the other, with time left', () => {
    const s = more(student([sees('classroom', 'Lab 2', wed)]), [
      sees('campus', 'Lab 2', { ...wed, status: 'graded' }),
    ]);
    expect(verdict(s)).toBe('almost');
  });
});

describe('what the second audit found', () => {
  const thu = { due: { date: '2026-10-15', time: '08:00' } };
  it("next week's post under last week's title is new work", () => {
    const s = more(student([sees('classroom', 'Weekly vocab', wed)]), [
      sees('campus', 'Weekly vocab', wed),
    ]);
    expect(s.items).toHaveLength(1);
    expect(more(s, [sees('classroom', 'Weekly vocab', thu)]).items).toHaveLength(2);
  });
  it('joining with a dropped class brings the class back', () => {
    const s = student([
      sees('classroom', 'Old', {
        className: 'Biology A',
        due: { date: '2026-10-01' },
        status: 'graded',
      }),
      sees('classroom', 'Lab 9', { className: 'Biology B', ...wed }),
    ]);
    s.classes[0]!.retired = true;
    expect(verdict(joinClasses(s, s.classes[0]!.id, s.classes[1]!.id))).toBe('tonight');
    expect(verdict(moveToClass(s, s.items[1]!.id, 'Biology A'))).toBe('tonight');
  });
  it('a cut title does not swallow part 2', () => {
    const t = 'Primary source analysis of the Industrial Revolution part';
    const s = student([sees('classroom', `${t} 1`, wed)]);
    const r = more(s, [sees('campus', `${t} 2`.slice(0, 50), wed)]);
    expect(r.items).toHaveLength(2);
    expect(openQuestions(r)).toHaveLength(1);
  });
  it('daily homework that is typed asks nothing', () => {
    let s = student([], at('17:00', '2026-10-05'));
    for (let d = 5; d < 10; d++) {
      const day = at('18:00', `2026-10-0${d}`);
      s = type(s, 'math hw due tomorrow', day);
      expect(openQuestions(s)).toEqual([]);
      s.items.at(-1)!.finishedAt = day;
    }
    expect(s.items).toHaveLength(5);
  });
  it('joining by hand does not finish work that is due later', () => {
    const s = student([
      sees('classroom', 'Lab', { due: { date: '2026-10-12' } }),
      sees('campus', 'Lab', wed),
    ]);
    s.items[0]!.finishedAt = at('20:00', '2026-10-11');
    expect(verdict(joinItems(s, s.items[0]!.id, s.items[1]!.id))).toBe('tonight');
  });
  it('done, but never turned in', () => {
    const s = student([sees('classroom', 'Lab 9', wed)]);
    s.items[0]!.finishedAt = at('17:45');
    expect(verdict(s)).toBe('clear');
    const again = more(s, [sees('classroom', 'Lab 9', { ...wed, seenAt: now })]);
    expect(viewAll(again, now)[0]?.conflict).toMatchObject({
      done: 'student',
      missing: { status: 'open' },
    });
    expect(verdict(again)).toBe('almost');
    again.settings.hoursConfirmed = false;
    expect(planTonight(again, now).reasons[0]?.kind).toBe('conflict');
    again.settings.hoursConfirmed = true;
    const paper = structuredClone(again);
    paper.items[0]!.onPaper = true;
    expect(verdict(paper)).toBe('clear');
    again.items[0]!.finishedAt = now;
    expect(verdict(again)).toBe('clear');
    expect(
      verdict(more(s, [sees('classroom', 'Lab 9', { ...wed, seenAt: now, status: 'turned-in' })])),
    ).toBe('clear');
  });
  it('work moved to another class is recognised there', () => {
    const s = moveToClass(student([sees('classroom', 'Lab 9', wed)]), 'i1', 'Chemistry');
    expect(more(s, [sees('classroom', 'Lab 9', wed)]).items).toHaveLength(1);
  });
});

describe('teacher changes win over old answers', () => {
  it('a date the student set is dropped when the teacher moves it', () => {
    const s = student([
      sees('classroom', 'Lab report', { due: { date: '2026-10-20', time: '08:00' } }),
    ]);
    s.items[0]!.edits.due = { date: '2026-10-20', time: '09:00' };
    expect(
      verdict(
        more(s, [sees('classroom', 'Lab report', { due: { date: '2026-10-20', time: '08:00' } })]),
      ),
    ).toBe('clear');
    expect(verdict(more(s, [sees('classroom', 'Lab report', wed)]))).toBe('tonight');
  });
  it('let go, then given a new deadline', () => {
    const s = student(
      [sees('campus', 'Essay', { key: '7', due: { date: '2026-10-05' }, status: 'missing' })],
      now,
      both,
    );
    s.items[0]!.letGo = true;
    expect(
      verdict(more(s, [sees('campus', 'Essay', { key: '7', ...wed, status: 'missing' })])),
    ).toBe('tonight');
  });
  it.each([
    ['English 2025-26', 'English 2026-27'],
    ['Biology - Period 2', 'Biology - Period 5'],
    ['Biology', 'Biology'],
  ])('dropped "%s", then work arrives in "%s"', (a, b) => {
    const s = student([
      sees('classroom', 'Old', { className: a, due: { date: '2026-10-01' }, status: 'graded' }),
    ]);
    s.classes[0]!.retired = true;
    expect(verdict(more(s, [sees('classroom', 'Essay', { className: b, ...wed })]))).toBe(
      'tonight',
    );
  });
});

describe('different classes stay apart', () => {
  it.each([
    ['Science (Chemistry)', 'Science (Physics)'],
    ['AP Computer Science Principles', 'AP Computer Science A'],
    ['AP English Language and Composition', 'AP English Literature and Composition'],
    ['Year 10 Maths', 'Year 10 Further Maths'],
    ['Mr. Lee Period 2', 'Mr. Lee Period 5'],
    ['Period 3', 'Period 4'],
  ])('%s and %s', (a, b) => {
    const s = student([
      sees('classroom', 'Homework 3', { className: a, ...wed, status: 'turned-in' }),
    ]);
    expect(verdict(more(s, [sees('campus', 'Homework 3', { className: b, ...wed })]))).toBe(
      'tonight',
    );
  });
  it('and the same one is recognised', () => {
    expect(classLikeness('AP English Literature & Comp.', 'AP English Lit')).toBe(1);
    expect(classLikeness('AP Computer Science A', 'AP Comp Sci A - Period 3')).toBe(1);
  });
  it('asks when a word is missing', () => {
    const s = more(student([sees('classroom', 'x', { className: 'AP Calculus BC' })]), [
      sees('campus', 'y', { className: 'Calculus BC' }),
    ]);
    expect(planTonight(s, now).reasons.map((r) => r.kind)).toContain('same-class');
  });
});

describe('pages that prove nothing', () => {
  it('the Done tab', () => {
    const r = paste(
      'Assigned\nMissing\nDone\nAll classes\nNo due date\n0\nDone early\n0\nThis week\n1\nVocab 3\nSpanish 2\nMonday\nLast week\n0\nEarlier\n0',
    );
    expect(r.check).toBeNull();
    expect(r.page.sightings[0]).toMatchObject({ status: 'turned-in', due: { date: '2026-10-12' } });
  });
  it('titles that begin with a status word', () => {
    const r = paste(
      'Assigned\nMissing\nDone\nThis week\nCell lab\nBiology\nTomorrow, 8:00 AM\nGraded discussion 3\nHistory\nTomorrow, 9:00 AM\nCompleted notes packet\nHistory\nFriday\nNext week\n0\nLater\n0',
    );
    expect(r.page.sightings.map((s) => [s.title, s.status])).toEqual([
      ['Cell lab', 'open'],
      ['Graded discussion 3', 'open'],
      ['Completed notes packet', 'open'],
    ]);
  });
  it('a line that ends in a tick box', () => {
    const r = paste('Read ch 4 for bio due tomorrow [ ]');
    expect(r.check).toBeNull();
    expect(r.page.sightings).toHaveLength(1);
  });
  it("a teacher's own page", () => {
    const r = paste(
      'This week\nRead chapter 3 for Wednesday\nBiology quiz\nThursday\nNext week\nEssay draft\nEnglish\nMonday',
    );
    expect(r.check).toBeNull();
    expect(r.page.sightings[0]).toMatchObject({
      title: 'Read chapter 3',
      due: { date: '2026-10-14' },
    });
  });
  it('a classwork page with "View more"', () => {
    const r = paste(
      'Biology\nStream\nClasswork\nPeople\nAssignment\nDraw a cell\nNo due date\nView more',
    );
    expect(r.page.gaps).toEqual(['View more']);
  });
  it('a page loaded before the last check', () => {
    const s = student([], now, [read('classroom', at('17:30'), { gaps: ['Next week'] })]);
    recordCheck(s, read('classroom', at('12:00')), now);
    expect(s.checks[0]).toMatchObject({ at: at('17:30'), gaps: ['Next week'] });
  });
  it('a check from the future, after flying west', () => {
    const s = student([], now, [read('classroom', at('21:00'))]);
    recordCheck(s, read('classroom', now), now);
    expect(s.checks[0]?.at).toBe(now);
  });
  it('a zero or a letter in the gradebook', () => {
    const row = (score: string) => ({
      assignmentName: 'Lab',
      courseName: 'Bio',
      dueDate: '2026-10-16T06:59:00.000Z',
      score,
    });
    const p = readAnything(JSON.stringify([row('0'), row('M'), row('8.5'), row('A-')]), {
      now,
      dayFirst: false,
    });
    expect(p.sightings.map((s) => s.status)).toEqual(['unknown', 'unknown', 'graded', 'graded']);
  });
});

describe('calendar files', () => {
  const ics = (b: string[]) => ['BEGIN:VCALENDAR', ...b, 'END:VCALENDAR'].join('\n');
  it('reads tasks and named zones', () => {
    const p = readAnything(
      ics([
        'BEGIN:VTODO',
        'SUMMARY:Essay',
        'DUE;TZID=America/New_York:20261015T003000',
        'END:VTODO',
        'BEGIN:VEVENT',
        'SUMMARY:Map',
        'DTSTART;TZID=Pacific Standard Time:20261015T080000',
        'END:VEVENT',
      ]),
      { now, dayFirst: false, timeZone: 'America/Los_Angeles' },
    );
    expect(p.saysEmpty).toBe(false);
    expect(p.sightings.map((s) => s.due)).toEqual([
      { date: '2026-10-14', time: '21:30' },
      { date: '2026-10-15', time: '08:00' },
    ]);
  });
});

describe('dates', () => {
  const d = (t: string, when = now) =>
    findDate(t, { now: when, dayFirst: false })?.due.date ?? null;
  it.each([
    ['bio: do exercise 5.2.', null],
    ['do exercise 5.2. for tomorrow', '2026-10-14'],
    ['math hw 3.4. fri', '2026-10-16'],
    ['Worksheet 2/3', null],
    ['Essay part 1/2', null],
    ['Quiz 10/16', '2026-10-16'],
    ['bis 15.10.', '2026-10-15'],
    ['Read Tuesdays with Morrie ch 1-3 by Thursday', '2026-10-15'],
    ['Tom Sawyer essay Fri', '2026-10-16'],
    ['due Weds', '2026-10-14'],
    ['ws due tom', '2026-10-14'],
    ['WS DUE TOM', '2026-10-14'],
    ['bio quiz wed and thurs', '2026-10-14'],
    ['bio quiz wed/thurs', '2026-10-14'],
    ['quiz Thursday or Friday', '2026-10-15'],
  ])('%s', (t, date) => expect(d(t)).toBe(date));
  it('a weekday typed that same morning is today', () => {
    expect(d('bio quiz fri', at('07:00', '2026-10-16'))).toBe('2026-10-16');
    expect(d('bio quiz fri', at('18:00', '2026-10-16'))).toBe('2026-10-23');
  });
  it('two jobs on one line are two jobs', () => {
    const jobs = (t: string) =>
      readLoose(t, { now, dayFirst: false }, 'hand').sightings.map((s) => [s.title, s.due?.date]);
    expect(jobs('Essay due Friday, quiz Wed')).toEqual([
      ['Essay', '2026-10-16'],
      ['Quiz', '2026-10-14'],
    ]);
    expect(jobs('Read Romeo and Juliet by Thursday and essay by Friday')).toHaveLength(2);
    expect(jobs('Essay due Friday, Oct 16')).toHaveLength(1);
    expect(
      readLoose('chem lab tomorrow, math quiz friday', { now, dayFirst: false }).sightings.map(
        (x) => x.className,
      ),
    ).toEqual(['Chem', 'Math']);
    expect(jobs('Test on Friday and bring a calculator')).toHaveLength(1);
  });
});

describe('counts', () => {
  it.each([
    ['Do problems 1-5 on page 30 and 6-9 on page 31', 9],
    ['#1 – #10', 10],
    ['Exercise 4A Q1-10', 10],
    ['Q1-5, Q8', 6],
    ['Ch 5 #s 2, 4, 6-10', 7],
    ['Problems: 1-5, 10', 6],
    ['do odd problems 1-29', 15],
    ['1-10 all, 11-20 evens', 15],
    ['Answer questions 1-3, 200 words each', 3],
  ])('%s', (t, n) => expect(finePrint(t).units).toHaveLength(n));
  it('knows hours, and words for each answer', () => {
    expect(finePrint('Read for 2 hours').givenMinutes).toBe(120);
    expect(finePrint('Answer questions 1-3, 200 words each').words).toBe(600);
  });
  it('an essay about ten pages is still an essay', () => {
    const s = student([
      sees('classroom', 'Essay', {
        text: 'Write a 1500 word essay using the sources on pages 10-12.',
      }),
    ]);
    const left = () => estimate(viewAll(s, now)[0]!, s).left;
    expect(left()).toBeGreaterThan(120);
    for (const u of viewAll(s, now)[0]!.units) s.items[0]!.marks[u] = { state: 'done' };
    expect(left()).toBeGreaterThan(110);
  });
  it('one small problem left does not make a sheet long', () => {
    const s = student([sees('classroom', '#1-20')]);
    for (let i = 1; i < 20; i++) s.items[0]!.marks[String(i)] = { state: 'done', minutes: 1 };
    expect(estimate(viewAll(s, now)[0]!, s).total).toBeLessThan(60);
  });
  it('a pasted book does not freeze the page', () => {
    const t = performance.now();
    finePrint('x', 'p. 1 '.repeat(80_000));
    readAnything('p. 1 '.repeat(400_000), { now, dayFirst: false });
    readAnything('Read ch 4 due friday, '.repeat(90_000), { now, dayFirst: false });
    expect(performance.now() - t).toBeLessThan(3000);
  });
});

it('starts from nothing without claiming anything', () => {
  expect(planTonight(emptyState(), now).verdict).toBe('almost');
});
