import { ingest } from '../src/core/ingest.ts';
import {
  type Check,
  emptyState,
  type Sighting,
  type SourceId,
  type State,
} from '../src/core/model.ts';
import { type Wall, wall } from '../src/core/time.ts';

/** Tuesday 13 October 2026, a school day. */
export const TUE = '2026-10-13';
export const at = (time: string, date = TUE): Wall => wall(date, time);

export function sees(source: SourceId, title: string, more: Partial<Sighting> = {}): Sighting {
  return {
    source,
    title,
    className: 'Biology',
    status: source === 'campus' ? 'unknown' : 'open',
    seenAt: at('17:30'),
    ...more,
  };
}

export const read = (source: SourceId, when: Wall, more: Partial<Check> = {}): Check => ({
  source,
  scope: 'all',
  at: when,
  by: 'page',
  gaps: [],
  ...more,
});

/** A student who confirmed their hours and read their Classroom list at `when`. */
export function student(
  list: Sighting[],
  when: Wall = at('17:30'),
  checks: Check[] = [read('classroom', when)],
): State {
  const s = emptyState();
  s.settings.hoursConfirmed = true;
  return ingest(s, list, when, checks).state;
}
