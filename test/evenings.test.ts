/**
 * The promise, tested as a whole: made-up students, two school systems, ten school days. Teachers post,
 * move dates and reuse titles. Every evening the pages are read by the real readers, the student works
 * until Duebird says "clear", and then the truth is checked. Same seeds, same evenings, every run.
 */
import { describe, expect, it } from 'vitest';
import { ingest, joinClasses, joinItems, keepApart, recordCheck } from '../src/core/ingest.ts';
import { findClass } from '../src/core/match.ts';
import { emptyState, type Item, type State } from '../src/core/model.ts';
import { checkOf, readAnything } from '../src/core/read/index.ts';
import { addDays, type Wall, wall, weekday } from '../src/core/time.ts';
import { planTonight } from '../src/core/tonight.ts';

interface Work {
  id: number;
  title: string;
  klass: number;
  due: string;
  time: string;
  inClassroom: boolean;
  inCampus: boolean;
  done: boolean;
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** The same class as each system writes it. */
const CLASSES = [
  ['Biology - Period 2', 'Biology'],
  ['AP English Literature - Period 4', 'AP English Lit'],
  ['World History', 'World History'],
  ['Spanish 2', 'Spanish 2'],
] as const;
const TITLES = [
  'Warm-up',
  'Reading log',
  'Weekly vocab',
  'Homework',
  'Essay',
  'Essay final draft',
  'Map quiz',
];
const EVENINGS = 12;

function dice(seed: number) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function classroomPage(open: Work[], today: string): string {
  const when = (w: Work) => {
    const away = (wall(w.due) - wall(today)) / 1440;
    const [h = 0, m = 0] = w.time.split(':').map(Number);
    const clock = `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
    const date = `${DAYS[weekday(w.due)]}, ${MONTHS[Number(w.due.slice(5, 7)) - 1]} ${Number(w.due.slice(8))}`;
    return `${away === 1 ? 'Tomorrow' : away < 7 ? DAYS[weekday(w.due)] : date}, ${clock}`;
  };
  const endOfWeek = addDays(today, 6 - ((weekday(today) + 6) % 7));
  const part = (name: string, from: string, to: string) => {
    const rows = open
      .filter((w) => w.due > from && w.due <= to)
      .sort((a, b) => a.due.localeCompare(b.due));
    const text = rows.map((w) => `assignment\n${w.title}\n${CLASSES[w.klass]?.[0]}\n${when(w)}\n`);
    return `${name}\n${rows.length}\n${text.join('')}`;
  };
  return [
    'Classroom\nTo-do\nAssigned\nMissing\nDone\nAll classes\nNo due date\n0\n',
    part('This week', today, endOfWeek),
    part('Next week', endOfWeek, addDays(endOfWeek, 7)),
    part('Later', addDays(endOfWeek, 7), '9999-12-31'),
  ].join('');
}

const campusPage = (all: Work[]) =>
  JSON.stringify(
    all.map((w) => ({
      objectSectionID: w.id,
      assignmentName: w.title.toUpperCase(),
      courseName: CLASSES[w.klass]?.[1],
      dueDate: `${w.due}T${w.time}:00.000Z`,
      score: null,
      // Teachers rarely mark this by hand, so half of it stays silent.
      turnedIn: w.done && w.id % 2 === 0,
      missing: false,
      totalPoints: 10,
    })),
  );

/** Which piece of real work an item on the list stands for. */
const real = (item: Item, all: Work[], names: State['classes']) => {
  const klass = CLASSES.findIndex((c) => {
    const k = names.find((n) => n.id === item.classId);
    return k !== undefined && c.some((n) => n === k.name || k.aliases.includes(n));
  });
  const dates = item.sightings.map((s) => s.due?.date);
  return all.filter(
    (w) =>
      w.klass === klass &&
      dates.includes(w.due) &&
      item.sightings.some((s) => s.title.toLowerCase() === w.title.toLowerCase()),
  );
};

function liveThrough(seed: number): { false: string[]; clear: number } {
  const roll = dice(seed);
  const chance = (p: number) => roll() < p;
  const below = (n: number) => Math.floor(roll() * n);
  const all: Work[] = [];
  let serial = 0;
  const out = { false: [] as string[], clear: 0 };
  let s = emptyState();
  s.settings.hoursConfirmed = true;
  const taken = (w: Work, due: string) =>
    all.some((o) => o !== w && o.klass === w.klass && o.title === w.title && o.due === due);

  for (let n = 0; n < EVENINGS; n++) {
    const today = addDays('2026-10-12', n);
    const now: Wall = wall(today, '19:00');
    if (weekday(today) % 6 !== 0) {
      for (let k = 2 + below(3); k > 0; k--) {
        const inClassroom = chance(0.75);
        const w: Work = {
          id: 1000 + serial++,
          title: TITLES[below(TITLES.length)] ?? 'Homework',
          klass: below(CLASSES.length),
          due: addDays(today, 1 + below(chance(0.2) ? 10 : 4)),
          time: chance(0.5) ? '23:59' : '08:00',
          inClassroom,
          inCampus: !inClassroom || chance(0.6),
          done: false,
        };
        if (!taken(w, w.due)) all.push(w);
      }
    }
    // Some work is handed in at school, and nobody tells Duebird.
    for (const w of all) if (chance(0.15)) w.done = true;
    for (const w of all) {
      const due = addDays(today, 1 + below(4));
      if (!w.done && chance(0.03) && !taken(w, due)) w.due = due;
    }

    const read = (text: string) => {
      const page = readAnything(text, {
        now,
        dayFirst: false,
        classes: s.classes.map((c) => c.name),
        timeZone: 'UTC',
      });
      s = ingest(s, page.sightings, now).state;
      const check = checkOf(page, (name) => findClass(s.classes, name, page.source)?.id, now, true);
      if (check) s = ingest(s, [], now, [check]).state;
    };
    const pages = [
      () =>
        read(
          classroomPage(
            all.filter((w) => w.inClassroom && !w.done && w.due > today),
            today,
          ),
        ),
      () => read(campusPage(all.filter((w) => w.inCampus))),
    ];
    for (const p of chance(0.5) ? pages : pages.reverse()) p();

    for (let step = 0; ; step++) {
      if (step > 150) throw new Error(`Seed ${seed}, ${today}: the evening never ends`);
      const plan = planTonight(s, now);
      if (plan.verdict === 'clear') break;
      s = structuredClone(s);
      const mine = (id: string) => s.items.find((i) => i.id === id);
      const job = plan.tonight[0] ?? plan.late[0];
      if (job) {
        const item = mine(job.view.id);
        if (!item) throw new Error('The plan names work that is not on the list');
        // The student does the one job the card describes, not whatever is hidden behind it.
        const [w] = real(item, all, s.classes).filter(
          (x) => !x.done && x.due === job.view.due?.date,
        );
        if (w) w.done = true;
        item.finishedAt = now;
        continue;
      }
      const r = plan.reasons[0];
      if (r?.kind === 'same') {
        const [a, b] = [real(r.a, all, s.classes), real(r.b, all, s.classes)];
        s = a.some((w) => b.includes(w))
          ? joinItems(s, r.a.id, r.b.id)
          : keepApart(s, r.a.id, r.b.id);
      } else if (r?.kind === 'same-class') {
        const same = CLASSES.some((c) => [r.a.name, r.b.name].every((x) => c.some((y) => y === x)));
        s = same ? joinClasses(s, r.a.id, r.b.id) : keepApart(s, r.a.id, r.b.id);
      } else if (r?.kind === 'unsaid') {
        for (const v of r.views) {
          const item = mine(v.id);
          if (!item) continue;
          if (real(item, all, s.classes).every((w) => w.done)) item.finishedAt = now;
          else item.stillOpen = true;
        }
      } else if (r?.kind === 'conflict') {
        const item = mine(r.view.id);
        if (!item) continue;
        for (const w of real(item, all, s.classes)) w.done = true;
        item.letGo = true;
      } else if (r?.kind === 'gaps' || r?.kind === 'stale') {
        const scope = r.kind === 'gaps' ? r.scope : 'all';
        recordCheck(s, { source: r.source, scope, at: now, by: 'student', gaps: [] }, now);
      } else throw new Error(`Seed ${seed}, ${today}: no answer for ${r?.kind}`);
    }
    out.clear++;
    const tomorrow = addDays(today, 1);
    const limit = wall(tomorrow, '09:00');
    for (const w of all)
      if (!w.done && w.due >= today && wall(w.due, w.time) <= limit)
        out.false.push(
          `seed ${seed}, ${today}: ${CLASSES[w.klass]?.[0]}, ${w.title}, due ${w.due} ${w.time}`,
        );
  }
  return out;
}

describe('"clear" over many evenings', () => {
  it('is never said while work due by the next morning is open', () => {
    const students = Number(process.env.STUDENTS ?? 300);
    const runs = Array.from({ length: students }, (_, i) => liveThrough(i + 1));
    expect(runs.flatMap((r) => r.false)).toEqual([]);
    expect(runs.reduce((n, r) => n + r.clear, 0)).toBe(students * EVENINGS);
  }, 600_000);
});
