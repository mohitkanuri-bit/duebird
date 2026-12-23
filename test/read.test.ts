import { describe, expect, it } from 'vitest';
import { campusDataUrl } from '../src/core/read/campus.ts';
import { checkOf, readAnything } from '../src/core/read/index.ts';
import { readLoose } from '../src/core/read/loose.ts';
import { at } from './help.ts';

const ctx = { now: at('18:00'), dayFirst: false, timeZone: 'America/Los_Angeles' };
const brief = (t: string, more = {}) =>
  readAnything(t, { ...ctx, ...more }).sightings.map((s) => [
    s.title,
    s.className,
    s.due?.date,
    s.due?.time,
    s.status,
  ]);

const TODO = `Classroom
To-do
Assigned
Missing
Done
All classes
expand_more
No due date
1
assignment
Course survey
Biology 101
Posted Wednesday, Aug 12
This week
2
assignment
Cell membrane lab report
Biology 101
Friday, 11:59 PM
quiz
Unit 2 check
World History
Tomorrow, 8:00 AM
Next week
3
Later
0`;

describe('Google Classroom, as text', () => {
  it('reads the to-do list', () => {
    expect(brief(TODO)).toEqual([
      ['Course survey', 'Biology 101', undefined, undefined, 'open'],
      ['Cell membrane lab report', 'Biology 101', '2026-10-16', '23:59', 'open'],
      ['Unit 2 check', 'World History', '2026-10-14', '08:00', 'open'],
    ]);
  });
  it('says which sections were closed', () => {
    const p = readAnything(TODO, ctx);
    expect(p).toMatchObject({
      label: 'Classroom to-do list',
      covers: 'all',
      gaps: ['Next week'],
      unread: [],
    });
  });
  it('reads the missing list as past work', () => {
    const t =
      'Assigned\nMissing\nDone\nThis week\n1\nVocab 3\nSpanish 2\nMonday, 11:59 PM\nLast week\n1\nMap\nWorld History\nOct 6\nEarlier\n0';
    expect(brief(t)).toEqual([
      ['Vocab 3', 'Spanish 2', '2026-10-12', '23:59', 'missing'],
      ['Map', 'World History', '2026-10-06', undefined, 'missing'],
    ]);
    expect(readAnything(t, ctx).covers).toBeNull();
  });
  it('reads a classwork page', () => {
    const t = `Main menu\nBiology 101\nStream\nClasswork\nPeople\nUnit 1\nAssignment\nDraw a cell\nDue Tomorrow, 8:00 AM\nCompleted Assignment\nMicroscope lab\nDue Mar 3\nMaterial\nSlides\nPosted Oct 1\nQuestion\nExit ticket\nNo due date`;
    const p = readAnything(t, ctx);
    expect(p.covers).toEqual({ className: 'Biology 101' });
    expect(brief(t).map((r) => [r[0], r[2], r[4]])).toEqual([
      ['Draw a cell', '2026-10-14', 'open'],
      ['Microscope lab', '2027-03-03', 'turned-in'],
      ['Exit ticket', undefined, 'open'],
    ]);
  });
  it('reads one assignment with its instructions', () => {
    const t = `Biology 101 - Period 2\nCell membrane lab report\nMore options\nMs. Rivera\n•\nOct 8\n100 points\nDue Friday, 11:59 PM\nAnswer questions 1-8.\nGet it signed.\nClass comments\nAdd class comment\nYour work\nTurned in\nUnsubmit`;
    const p = readAnything(t, {
      ...ctx,
      url: 'https://classroom.google.com/u/1/c/NzE/a/ODI5/details',
    });
    expect(p.sightings).toMatchObject([
      {
        title: 'Cell membrane lab report',
        className: 'Biology 101 - Period 2',
        points: 100,
        status: 'turned-in',
        key: 'ODI5',
        text: 'Answer questions 1-8.\nGet it signed.',
        due: { date: '2026-10-16', time: '23:59' },
      },
    ]);
  });
});

describe('Infinite Campus data page', () => {
  const row = (more = {}) => ({
    objectSectionID: 1,
    assignmentName: 'WS 4.2',
    courseName: 'AP Chemistry',
    dueDate: '2026-10-16T06:59:00.000Z',
    totalPoints: 10,
    score: null,
    missing: false,
    turnedIn: false,
    notGraded: false,
    ...more,
  });
  it('keeps the evening it was due', () => {
    expect(brief(JSON.stringify([row()]))).toEqual([
      ['WS 4.2', 'AP Chemistry', '2026-10-15', '23:59', 'unknown'],
    ]);
  });
  it('reads what is graded, missing and long past', () => {
    const p = readAnything(
      JSON.stringify([
        row({ score: '9' }),
        row({ objectSectionID: 2, missing: true, dueDate: '2026-08-20T06:59:00.000Z' }),
        row({ objectSectionID: 3, score: '5', dueDate: '2026-08-20T06:59:00.000Z' }),
      ]),
      ctx,
    );
    expect(p.sightings.map((s) => s.status)).toEqual(['graded', 'missing']);
    expect(p.skipped).toBe(1);
  });
  it('says so when the copy was cut off', () => {
    const p = readAnything(JSON.stringify([row(), row()]).slice(0, 200), ctx);
    expect(p.unread[0]).toMatch(/copy it again/);
    expect(checkOf(p, () => undefined, 0, true)).toBeNull();
  });
  it('finds the data page from any address', () => {
    expect(campusDataUrl('district.infinitecampus.org/campus/nav-wrapper/student')).toBe(
      'https://district.infinitecampus.org/campus/api/portal/assignment/listView',
    );
    expect(campusDataUrl('javascript:alert(1)')).toBeNull();
    expect(campusDataUrl('hello')).toBeNull();
  });
});

describe('calendar files', () => {
  const ics = (body: string) => `BEGIN:VCALENDAR\r\n${body}\r\nEND:VCALENDAR`;
  it('reads Canvas and Moodle', () => {
    const t = ics(
      [
        'BEGIN:VEVENT',
        'UID:event-assignment-11',
        'DTSTART:20261016T065900Z',
        'SUMMARY:Titration lab\\, part 1 [CHEM 1',
        ' A]',
        'URL:https://x.test/calendar#a',
        'END:VEVENT',
        'BEGIN:VEVENT',
        'UID:event-calendar-event-3',
        'DTSTART:20261016T160000Z',
        'SUMMARY:Assembly',
        'END:VEVENT',
        'BEGIN:VEVENT',
        'UID:7@moodle.test',
        'DTSTART;VALUE=DATE;VALUE=DATE:20261020',
        'CATEGORIES:HIST',
        'SUMMARY:Essay is due',
        'BEGIN:VALARM',
        'DESCRIPTION:x',
        'END:VALARM',
        'END:VEVENT',
      ].join('\r\n'),
    );
    expect(brief(t)).toEqual([
      ['Titration lab, part 1', 'CHEM 1A', '2026-10-15', '23:59', 'unknown'],
      ['Essay', 'HIST', '2026-10-20', undefined, 'unknown'],
    ]);
  });
});

describe('loose text', () => {
  it('reads a message from a friend', () => {
    expect(
      brief(
        'hey do we have hw?\nmath p214 #1-29 odd due tmrw\nalso bio lab safety sheet signed\nlol ok',
      ),
    ).toEqual([
      ['P214 #1-29 odd', 'Math', '2026-10-14', undefined, 'open'],
      ['Lab safety sheet signed', 'Bio', undefined, undefined, 'open'],
    ]);
  });
  it('reads headings and a date on its own line', () => {
    expect(brief('Chemistry:\n- Read pp. 40-62 by Thursday\n- Problem set 3\nDue Friday')).toEqual([
      ['Read pp. 40-62', 'Chemistry', '2026-10-15', undefined, 'open'],
      ['Problem set 3', 'Chemistry', '2026-10-16', undefined, 'open'],
    ]);
  });
  it('uses the names of classes already on the list', () => {
    const p = readLoose('chem: ws 4.2 due fri', { ...ctx, classes: ['Honors Chemistry'] }, 'hand');
    expect(p.sightings[0]).toMatchObject({ className: 'Honors Chemistry', title: 'Ws 4.2' });
  });
  it('is not a check', () => {
    expect(checkOf(readAnything('bio lab due fri', ctx), () => 'c1', 0, true)).toBeNull();
  });
  it('a page with only its menu is not a check', () => {
    const p = readAnything('Classroom\nTo-do\nAssigned\nMissing\nDone\nThis week', ctx);
    expect(checkOf(p, () => undefined, 0, true)).toBeNull();
  });
});
