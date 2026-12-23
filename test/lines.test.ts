/** Homework the way people really write it. One line in, what Duebird makes of it out. */
import { describe, expect, it } from 'vitest';
import { finePrint } from '../src/core/fineprint.ts';
import { decode } from '../src/core/read/decode.ts';
import { readAnything } from '../src/core/read/index.ts';
import { readLoose } from '../src/core/read/loose.ts';
import { wall } from '../src/core/time.ts';

/** A Tuesday evening. */
const now = wall('2026-10-13', '18:30');
const read = (line: string) =>
  readLoose(line, { now, dayFirst: false }, 'hand')
    .sightings.map((s) => {
      const n = finePrint(s.title).units.length;
      const due = s.due ? `${s.due.date.slice(5)}${s.due.time ? ` ${s.due.time}` : ''}` : 'no date';
      return `${s.className || '-'} | ${s.title} | ${due}${n ? ` | ${n}` : ''}`;
    })
    .join(' + ');

const LINES: [string, string][] = [
  // How much is it?
  ['math hw pg 45-46 evens due thurs', 'Math | Hw pg 45-46 evens | 10-15'],
  ['Algebra pg 101-103 odds only due Thu', 'Algebra | Pg 101-103 odds only | 10-15'],
  ['APUSH ch 7 terms (25) due wed 11:59', 'APUSH | Ch 7 terms (25) | 10-14 23:59 | 25'],
  [
    'Precalc 4.2 #3-21 (every other odd) due 10/16',
    'Precalc | 4.2 #3-21 (every other odd) | 10-16 | 5',
  ],
  ['math 5.1: 2-40 every other even due F', 'Math | 5.1: 2-40 every other even | 10-16 | 10'],
  ['calc 3.5 #1-51 eoo due wed', 'Calc | 3.5 #1-51 eoo | 10-14 | 13'],
  ['pre-calc hw 3.4: 5,7,9,...,25 due wed', 'Pre-calc | Hw 3.4: 5,7,9,...,25 | 10-14 | 11'],
  ['Problems 1, 3, 5, …, 31 due thursday', '- | Problems 1, 3, 5, …, 31 | 10-15 | 16'],
  ['math pg 230 #s 4-28 mult of 4 due thursday', 'Math | Pg 230 #s 4-28 mult of 4 | 10-15 | 7'],
  ['CSA unit 3 FRQ due 10/20 at 8am', 'CSA | Unit 3 FRQ | 10-20 08:00'],
  ['practice FRQs (4) due wed night', '- | Practice FRQs (4) | 10-14 23:59 | 4'],
  ['physics hw 4 all problems due mon', 'Physics | Hw 4 all problems | 10-19'],
  ['notes for section 3 terms', '- | Notes for section 3 terms | no date'],
  // When is it due?
  ['bio lab report due monday!!!', 'Bio | Lab report | 10-19'],
  ['Khan academy 3 lessons due sunday night', '- | Khan academy 3 lessons | 10-18 23:59'],
  ['log due friday morning', '- | Log | 10-16'],
  ['history dbq due the 21st', 'History | Dbq | 10-21'],
  ['essay due the 5th', '- | Essay | 11-05'],
  ['vocab quiz 4 on the 22nd', '- | Vocab quiz 4 | 10-22'],
  ['Read ch 3 due the 3rd period', '- | Read ch 3 due the 3rd period | no date | 1'],
  ['essay outline due in 3 days', '- | Essay outline | 10-16'],
  ['Unit 2 test in two weeks', '- | Unit 2 test | 10-27'],
  ['english journal in 3 paragraphs due tmr', 'English | Journal in 3 paragraphs | 10-14'],
  ['turn in lab by the end of the week', '- | Turn in lab | 10-16'],
  ['Algebra 2 - 7.1 WS #1–20 due Th', 'Algebra 2 | 7.1 WS #1–20 | 10-15 | 20'],
  ['lab quiz at 1:15 thursday', '- | Lab quiz | 10-15 13:15'],
  ["study 20 vocab words for monday's quiz", '- | Study 20 vocab words quiz | 10-19 | 20'],
  ['French ex 3 p 41 et ex 5 p 42 pour demain', 'French | Ex 3 p 41 et ex 5 p 42 | 10-14 | 2'],
  ['tarea: pagina 34 ejercicios 1-5 para mañana', '- | Tarea: pagina 34 ejercicios 1-5 | 10-14'],
  ['history project due after break', 'History | Project due after break | no date'],
  // Is it work at all?
  ['math due today at midnight', 'Math | Homework | 10-13 23:59'],
  ['no homework', ''],
  ['homework: none', ''],
  ['No math homework tonight!', ''],
  ['no homework but study for quiz friday', '- | No homework but study for quiz | 10-16'],
  ['science fair project due December 4', '- | Science fair project | 12-04'],
  ['lit circle job due thurs', '- | Lit circle job | 10-15'],
  ['📚 read ch. 5 ✅ due tomorrow 🙏', '- | Read ch. 5 | 10-14 | 1'],
  [
    'rough draft (2 pages) wed, final draft fri',
    '- | Rough draft (2 pages) | 10-14 + - | Final draft | 10-16',
  ],
];

describe('homework as people write it', () => {
  it.each(LINES)('%s', (line, want) => expect(read(line)).toBe(want));
});

describe('files from old Windows programs', () => {
  const ics =
    'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:1\r\nSUMMARY:Résumé für Español [French]\r\nDTSTART;VALUE=DATE:20261016\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n';
  const utf16 = (big: boolean, mark: boolean) => {
    const chars = [...(mark ? '\ufeff' : ''), ...ics].map((c) => c.charCodeAt(0));
    return Uint8Array.from(chars.flatMap((c) => (big ? [c >> 8, c & 255] : [c & 255, c >> 8])));
  };
  it.each([
    ['UTF-8', new TextEncoder().encode(ics)],
    ['UTF-8 with a mark', new TextEncoder().encode(`\ufeff${ics}`)],
    ['UTF-16', utf16(false, true)],
    ['UTF-16 the other way round', utf16(true, true)],
    ['UTF-16 without a mark', utf16(false, false)],
    ['Windows-1252', Uint8Array.from([...ics].map((c) => c.charCodeAt(0)))],
  ])('%s', (_, bytes) => {
    const page = readAnything(decode(bytes), {
      now,
      dayFirst: false,
      classes: [],
      timeZone: 'UTC',
    });
    expect(page.sightings[0]?.title).toContain('Résumé für Español');
    expect(page.sightings[0]?.due?.date).toBe('2026-10-16');
  });
});
