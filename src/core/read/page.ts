import type { Sighting, SourceId } from '../model.ts';
import type { Wall } from '../time.ts';

export interface ReadContext {
  now: Wall;
  dayFirst: boolean;
  /** Where the text came from, when known. */
  url?: string;
  /** Names of classes already on the list, to recognise them in loose text. */
  classes?: string[];
  timeZone?: string;
}

export interface Page {
  source: SourceId;
  /** What it was recognised as, in plain words: "Classroom to-do list". */
  label: string;
  sightings: Sighting[];
  /** What a check of this page covers: every class, one class by name, or nothing. */
  covers: 'all' | { className: string } | null;
  /** Sections that were closed. */
  gaps: string[];
  /** Lines that looked useful but could not be read. */
  unread: string[];
  /** Old finished work that was left out. */
  skipped: number;
  /** Something the student must know before trusting this. Set together with covers = null. */
  warning?: string;
  /** The page itself says there is no work. */
  saysEmpty: boolean;
}

export const page = (source: SourceId, label: string, more: Partial<Page> = {}): Page => ({
  source,
  label,
  sightings: [],
  covers: null,
  gaps: [],
  unread: [],
  skipped: 0,
  saysEmpty: false,
  ...more,
});
