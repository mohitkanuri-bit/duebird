/** A whole school year on the list must not make every tap slow. */
import { expect, it } from 'vitest';
import { ingest } from '../src/core/ingest.ts';
import { emptyState, type Sighting } from '../src/core/model.ts';
import { addDays, wall } from '../src/core/time.ts';
import { planTonight } from '../src/core/tonight.ts';

const TITLES = ['Homework', 'Lab', 'Worksheet', 'Reading Ch.', 'Quiz', 'Essay draft', 'Vocab list'];
const CLASSES = ['Biology', 'AP English', 'World History', 'Spanish 2', 'Algebra 2', 'Art', 'PE'];
const text = 'Read the instructions carefully. Do #1-29 odd on page 214, skip 7. '.repeat(6);

function year() {
  let s = emptyState();
  let key = 0;
  for (let d = 0; d < 180; d++) {
    const day = addDays('2026-08-20', d);
    const now = wall(day, '18:00');
    const due = { date: addDays(day, 2), time: '23:59' };
    const rows = Array.from({ length: 6 }, (_, k): Sighting[] => {
      const n = d * 6 + k;
      const same = {
        title: `${TITLES[n % 7]} ${1 + Math.floor(n / 7)}`,
        className: CLASSES[(d + k) % 7] ?? '',
        seenAt: now,
        due,
      };
      return [
        { ...same, source: 'classroom', status: 'open', text },
        { ...same, source: 'campus', status: 'unknown', key: String(key++) },
      ];
    });
    s = ingest(s, rows.flat(), now).state;
    for (const i of s.items) if ((i.sightings[0]?.due?.date ?? '') < day) i.finishedAt ??= now;
  }
  return s;
}

it('plans an evening in March as fast as one in September', () => {
  const s = year();
  expect(s.items.length).toBe(1080);
  const now = wall(addDays('2026-08-20', 179), '18:30');
  planTonight(s, now);
  const start = performance.now();
  for (let i = 0; i < 5; i++) planTonight(s, now);
  // About 16 ms when this was written, and 930 ms before it was made fast. The room is for slow machines.
  expect((performance.now() - start) / 5).toBeLessThan(250);
}, 60_000);
