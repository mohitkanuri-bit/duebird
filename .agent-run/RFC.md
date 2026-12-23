# RFC: Duebird v1

**Thesis:** the homework app that tells you when you can stop. It puts every school system on one list, reads the fine print, measures the real work from three quick tries, and says "You're clear" only when it can prove it.

## Principles

1. Never say "clear" without proof. Stale, undated or unreadable things make it "almost clear", with the reason.
2. Every claim shows the teacher's own words behind it.
3. No grades on screen in v1. No streaks, no shame.
4. Nothing leaves the device unless the student shares it, after seeing exactly what is in it.
5. Coaches. Never completes or submits work.
6. The first surprise needs no setup: paste one line of homework.
7. Complete with AI switched off.

## Ways in (no server, no school approval)

| Route            | How                                                                                                                      | Works on                                      |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------- |
| Paste            | select all, copy, paste. Classroom pages, Campus pages, messages, anything                                               | every device                                  |
| Duebird button   | bookmark that reads the visible text of the page that is open and hands it over in the part of the link after `#`        | laptops, including many that block extensions |
| Calendar file    | .ics from Canvas, Moodle, Schoology, ManageBac, Brightspace                                                              | every device                                  |
| Campus data page | the student opens their own `/campus/api/portal/assignment/listView` page while signed in, then uses the button or paste | laptops                                       |
| Class link or QR | a friend's list for one class                                                                                            | every device                                  |
| By hand          | one line: "Bio lab due fri 11:40"                                                                                        | every device                                  |

Not used: Google sign-in (under-18 school accounts are blocked unless the school approves), background calls to school systems, stored passwords. The browser extension moves to the roadmap: the button does the same job with nothing to install.

## Data

```ts
type SourceId = 'classroom' | 'campus' | 'calendar' | 'paste' | 'friend' | 'hand';
interface Due {
  date: string /* YYYY-MM-DD */;
  time?: string /* HH:MM */;
} // wall-clock, local
type Status = 'open' | 'turned-in' | 'missing' | 'graded' | 'excused' | 'unknown';
interface Sighting {
  source: SourceId;
  key?: string;
  title: string;
  className: string;
  due?: Due;
  points?: number;
  status: Status;
  text?: string;
  url?: string;
  seenAt: number;
}
interface Unit {
  label: string;
} // "#5", "p. 43", "Ch. 2"
interface Mark {
  state: 'done' | 'stuck';
  minutes?: number;
  at: number;
}
interface Item {
  id: string;
  classId: string;
  sightings: Sighting[];
  edits: Edits;
  marks: Record<string, Mark>;
  finishedAt?: number;
  notes: string[];
}
```
Stored as one versioned JSON document in localStorage, saved after every change, with file backup and restore. Unknown versions are refused, not guessed.

Dates are kept as wall-clock text. Campus sends UTC instants ("2026-01-15T04:59:00.000Z" is 11:59 pm on the 14th in New York), so they are converted once, on the way in, using the device's time zone.

## Core modules (pure functions, `now` always passed in)

- **dates**: "Due Tomorrow, 11:59 PM", "Friday, 11:59 PM", "Mar 3", "24.12.2026", "03/04". On a missing list a bare weekday is in the past. 03/04 follows the student's day/month setting.
- **fineprint(text)** -> `{ kind, units, minutesGiven?, flags[], evidence[] }`. Ranges, odd/even/every nth, skips, pages, chapters, words, given minutes. Flags: quiz, person, bring, on-paper, in-class, optional. Every finding carries the character span it came from. Counting is capped at 400 units.
- **read(text | file)**: picks the Classroom, Campus JSON, calendar or general reader. Returns sightings plus lines it could not use, which are shown.
- **match**: within one class, score = 0.5 title overlap + 0.3 nearness of dates + 0.2 same numbers; a title of 45+ characters that is the beginning of the other counts as full overlap (Campus cuts at 50). Different numbers in otherwise equal titles never match ("HW 2" / "HW 3"). 0.6 joins, 0.4 to 0.6 asks, never two from the same source. Class names are matched the same way and can be corrected; corrections are remembered.
- **three**: blocks of units, middle one of each sampled, estimate = sum over blocks of (left x time per unit), spread from c = 0.4. A stuck block is locked and not counted as minutes.
- **pace**: for untried work, minutes per unit by type, pulled towards the student's own measured times for that class: (6 x default + sum of measured) / (6 + n).
- **clear**: see below.
- **findings**: records disagree; last time to ask; needs a person; due on a day off.
- **share**: class -> compressed text for a link or QR. Only titles, dates, instructions, points. Sender unticks items first.
- **ticket**: hand-off text for any AI chat, and a reader for its one-line answer `DUEBIRD <code> | <units> | ready or not yet | <note>`. "Ready" is a claim: the block unlocks when the student does one alone.
- **learn**: topic words -> search links on Khan Academy, YouTube, Wikipedia, CK-12, PhET, GeoGebra, chosen by subject.
- **remind**: .ics with one duration-type alarm per event.

## Clear, exactly

1. Each unfinished item needs m + 0.84 s minutes. Quiz items without units get a 25 minute review.
2. Items over 90 minutes are cut into 45 minute parts with evenly spaced inner deadlines, so "can wait" never means "leave it all to the last night".
3. Free time = evenings between two set times plus any free periods, on each day from now. Future windows are cut to 75% of their length.
4. Take parts from latest deadline to earliest and place each as late as it fits before its deadline. What lands in tonight is **tonight**. The rest has a named slot, which is the reason it can wait.
5. What does not fit is said plainly, with the shortfall in minutes.
6. **Clear** = nothing in tonight, no overdue work open, every source used in the last 30 days was checked since 2 pm today (or within 12 hours on days off), nothing undated. Otherwise **almost clear** plus the reasons.

## Web

Preact, one page, works offline after first load. Views: Tonight, Work (all items), Add, Me. First visit shows one box: paste a line of homework, watch it become squares. A sample week runs the same code on bundled text.

## AI connection

Main path: copy the ticket into any chat, paste the last line back. Optional: `duebird-connect`, a local MCP program on 127.0.0.1 with a pairing code. Tools: read tonight, read one item, propose progress, add a note. Proposals are shown on the page and need a tap. No tool submits anything.

## Not in v1

Accounts, server, grade display, extension, app stores, languages other than English, photo reading.

## Build order

1 core slice: dates, fineprint, read, match, clear, with tests. 2 page: first box, Tonight, item sheet. 3 three, ticket, learn. 4 findings, share, remind, backup. 5 button, offline. 6 connect. 7 audit, README, release.
