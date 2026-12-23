/** Things worth saying once, quietly, about a piece of work. Never about grades. */

import { sayUnits } from './fineprint.ts';
import type { Quote, State, View } from './model.ts';
import { SOURCE_NAME } from './model.ts';
import { logicalDay, sayDay, sayDue, sayTime, type Wall, wall } from './time.ts';
import { isSchoolDay } from './tonight.ts';

export interface Finding {
  kind:
    | 'conflict'
    | 'quiz'
    | 'count'
    | 'person'
    | 'bring'
    | 'early'
    | 'clash'
    | 'day-off'
    | 'words';
  text: string;
  quote?: Quote;
}

export function findingsOf(view: View, state: State, now: Wall): Finding[] {
  const today = logicalDay(now);
  const out: Finding[] = [];
  const add = (kind: Finding['kind'], text: string, what?: Quote['what']) => {
    const quote = what && view.quotes.find((q) => q.what === what);
    out.push({ kind, text, ...(quote ? { quote } : {}) });
  };

  if (view.conflict) {
    const { done, missing } = view.conflict;
    const who =
      done === 'student'
        ? 'You said it is handed in'
        : `${SOURCE_NAME[done.source]} says ${done.status === 'graded' ? 'graded' : 'turned in'}`;
    add(
      'conflict',
      missing.status === 'open'
        ? done === 'student'
          ? `You said it is handed in, but ${SOURCE_NAME[missing.source]} still has it open. Online work only counts after you press Turn in.`
          : `${who}. ${SOURCE_NAME[missing.source]} still shows it as not handed in. Check there before the deadline.`
        : `${who}. ${SOURCE_NAME[missing.source]} says missing. The two don't match, and that can be fixed.`,
    );
  }
  if (view.flags.includes('quiz') && !/\b(quiz|test|exam|midterm)\b/i.test(view.title)) {
    add('quiz', 'The title does not say so, but there is a quiz in this.', 'quiz');
  } else if (view.flags.includes('quiz') && /\bread|\bch\b|\bpp?\b/i.test(view.title)) {
    add('quiz', 'This is a quiz as well as a reading.', 'quiz');
  }
  if (view.print.looksLike && view.print.unitKind && !view.item.edits.units) {
    add(
      'count',
      `That is ${sayUnits(view.units.length, view.print.unitKind)}, not ${view.print.looksLike}.`,
      'units',
    );
  }
  if (view.flags.includes('person'))
    add('person', 'You need another person for this. Ask before it gets late.', 'person');
  if (view.flags.includes('bring')) add('bring', 'You have to bring something.', 'bring');
  if (view.due && view.deadlineWhy === 'brought-to-class' && view.due.time) {
    add(
      'early',
      `It says ${sayTime(view.due.time)}, but it is needed in class. Have it ready when school starts.`,
    );
  } else if (view.deadlineWhy === 'default-stamp') {
    add(
      'early',
      'Infinite Campus puts 11:59 pm on everything. Until another source gives a time, count on the start of school.',
    );
  }
  if (view.dateClash) {
    const { a, b } = view.dateClash;
    if (a.due && b.due) {
      add(
        'clash',
        `${SOURCE_NAME[a.source]} says ${sayDue(a.due, today)}, ${SOURCE_NAME[b.source]} says ${sayDue(b.due, today)}. Using the earlier one.`,
      );
    }
  }
  if (
    view.due &&
    !view.finished &&
    wall(view.due.date) >= wall(today) &&
    !isSchoolDay(view.due.date, state.settings)
  ) {
    add(
      'day-off',
      `There is no school ${sayDay(view.due.date, today)}. If it is handed over in class, it is due before that.`,
    );
  }
  return out;
}

/** A note to the teacher that asks, and never accuses: "missing" is sometimes right. */
export function noteToTeacher(view: View, now: Wall): string {
  const c = view.conflict;
  const due = view.due ? ` (due ${sayDay(view.due.date, logicalDay(now))})` : '';
  const where =
    c && c.done !== 'student'
      ? ` ${SOURCE_NAME[c.done.source]} shows it as ${c.done.status === 'graded' ? 'graded' : 'turned in'}.`
      : '';
  return `Hello,

"${view.title}"${due} is marked missing in ${c ? SOURCE_NAME[c.missing.source] : 'the gradebook'}, and I believe I handed it in.${where}

I have checked that my file opens and is complete. Could you tell me if something is missing on your side, or if I should send it again?

Thank you`;
}
