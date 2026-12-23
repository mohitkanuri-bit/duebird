/**
 * A made-up week. The texts below are what school pages look like, and they go through the same
 * readers, matching and planning as real ones. Nothing here is a prepared answer.
 */
import { ingest } from '../core/ingest.ts';
import { findClass } from '../core/match.ts';
import { type Check, emptyState, type State } from '../core/model.ts';
import { checkOf, readAnything } from '../core/read/index.ts';
import { addDays, dateOf, logicalDay, type Wall, wall, weekday } from '../core/time.ts';

const NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const short = (d: string) => `${MONTHS[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8))}`;
const named = (d: string) => `${NAMES[weekday(d)]}, ${short(d)}`;

/** The instant a school server would send for a wall time here. */
const instant = (date: string, time: string) => new Date(`${date}T${time}:00`).toISOString();

export function samplePages(now: Wall): string[] {
  const t = logicalDay(now);
  /** The nth school day from today, so the sample makes sense on a weekend too. */
  const d = (n: number) => {
    let day = t;
    for (let left = Math.abs(n); left > 0; ) {
      day = addDays(day, Math.sign(n));
      if (weekday(day) % 6 !== 0) left--;
    }
    return day;
  };
  const next = d(1) === addDays(t, 1) ? 'Tomorrow' : named(d(1));
  const todo = `Classroom
To-do
Assigned
Missing
Done
All classes
No due date
0
This week
4
assignment
Read Ch. 4-5
AP English Literature - Period 4
${next}, 11:59 PM
assignment
p. 214 #1-29 odd
Honors Chemistry - Period 2
${next}, 11:40 AM
assignment
Lab safety contract
Honors Chemistry - Period 2
${named(d(2))}, 8:30 AM
assignment
Imperialism essay
World History - Period 6
${named(d(5))}, 11:59 PM
Next week
0
Later
0`;
  const chem = `Honors Chemistry - Period 2
p. 214 #1-29 odd
More options
Ms. Okafor
•
${short(d(-1))}
15 points
Due ${next}, 11:40 AM
Mole ratios. Show your setup for each one, no calculator until #20.
Class comments
Add class comment
Your work
Assigned`;
  const essay = `World History - Period 6
Imperialism essay
More options
Mr. Lindqvist
•
${short(d(-2))}
100 points
Due ${named(d(5))}, 11:59 PM
800-1000 words. Use at least three of the sources from class.
Class comments
Your work
Assigned`;
  const lab = `Honors Chemistry - Period 2
Density lab write-up
More options
Ms. Okafor
•
${short(d(-7))}
25 points
Due ${named(d(-3))}, 11:59 PM
Your work
Turned in`;
  const row = (
    id: number,
    name: string,
    course: string,
    date: string,
    time: string,
    more = {},
  ) => ({
    objectSectionID: id,
    assignmentName: name,
    courseName: course,
    dueDate: instant(date, time),
    totalPoints: 10,
    score: null,
    missing: false,
    turnedIn: false,
    notGraded: false,
    dropped: false,
    comments: null,
    ...more,
  });
  const campus = JSON.stringify([
    row(1, 'Read Ch. 4-5', 'AP English Lit', d(1), '10:20', {
      totalPoints: 20,
      comments: 'Reading quiz at the start of class.',
    }),
    row(2, 'Density lab write-up', 'Honors Chemistry', d(-3), '23:59', {
      totalPoints: 25,
      missing: true,
      score: '0',
    }),
    row(3, 'FRQ practice set 6', 'AP Computer Science A', d(3), '12:55', {
      totalPoints: 9,
      comments: '4 questions, handwritten',
    }),
    row(4, 'Derivatives check-in', 'Calculus BC', d(-1), '09:10', { score: '9' }),
  ]);
  return [todo, chem, essay, lab, campus];
}

export function sampleState(now: Wall): State {
  let s = emptyState();
  s.settings.hoursConfirmed = true;
  for (const text of samplePages(now)) {
    const page = readAnything(text, { now, dayFirst: false });
    const res = ingest(s, page.sightings, now);
    // The pages are read as if they had just been opened.
    const at = Math.max(now - 4, wall(dateOf(now)));
    const check: Check | null = checkOf(
      page,
      (n) => findClass(res.state.classes, n, page.source)?.id,
      at,
      true,
    );
    s = check ? ingest(res.state, [], now, [check]).state : res.state;
  }
  return s;
}
