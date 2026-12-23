# RFC: Duebird v1 (LOCKED after critic round 2: GATE PASS)

**Thesis:** the homework app that tells you when you can stop. It puts every school system on one list, reads the fine print, measures the real work from three quick tries, and says "You're clear" only after checking, and shows what it checked.

## Principles

1. Never say "clear" without showing what was checked. Stale, undated or unreadable things make it "almost clear", with the reason.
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
- **match**: see below. Class names are matched the same way and can be corrected; corrections are remembered.
- **three**: 3 or more units are cut into 3 blocks and the middle one of each is tried. With block pace t and n units left: m = sum(n t), s = 0.4 sqrt(sum(t^2 (n + n^2))). Fewer than 3 units use pace. Stuck blocks keep the slowest measured pace.
- **pace**: for untried work, minutes per unit by type, pulled towards the student's own measured times for that class: (2 x default + sum of measured) / (2 + n).
- **clear**: see below.
- **findings**: records disagree; last time to ask; needs a person; due on a day off.
- **share**: class -> compressed text for a link. See below.
- **ticket**: hand-off text for any AI chat, and a reader for its one-line answer `DUEBIRD <code> | <units> | ready or not yet | <note>`. "Ready" is only a claim: it never removes minutes, and the block unlocks when the student does one alone.
- **learn**: topic words -> search links on Khan Academy, YouTube, Wikipedia, CK-12, PhET, GeoGebra, chosen by subject.
- **remind**: .ics with one duration-type alarm per event.

## Clear, exactly (revision 2, after the critic)

**Days.** A day starts at 4 am, so 12:30 am still belongs to last night. Each day has one free window: school days (default 17:00 to 22:00) and days off (default 11:00 to 17:00). The defaults are shown on screen until the student confirms them. School start and end default to 08:00 and 15:00.

**Real deadline.**

- A due time is used as given.
- No time given: start of school that day.
- 11:59 pm on work flagged quiz, bring, on paper or in class: start of school that day.

**Minutes.** Each unfinished item has total T = m + 0.84 s and left R. Every kind of work has a default, so nothing is ever zero: 10 minutes minimum while unfinished. Stuck blocks count at the pace of the slowest measured block, and are marked stuck. Words are a quantity, not units. Finished means the student said it is handed in, or a school system shows turned in or graded. "All parts done" is not finished: it becomes a 5 minute "hand it in".

**Placing work.** Work can be split across days, so placing is by minutes:

1. A future day holds 75% of its window. For a deadline inside the window, clip first, then take 75%.
2. Go through items from latest deadline to earliest. Put each one's minutes on the latest days that still have room before its deadline.
3. Whatever finds no room lands in **tonight**.
4. Anything due before the next free window starts is tonight in full, whatever its size.
5. Pace for big work (T over 60 min): it was added at A and is due at D. If less is done than the straight line from A to D asks for by the end of tonight, tonight gets one part of at most 45 minutes. Never more than one pace part per item per night. A is stored, so the line does not slide.
6. An item that waits shows the first day it was placed on.
7. If tonight needs more minutes than are left before the window closes, say so with the number.

**Verdict.**

- **Tonight**: anything in tonight, or late work still open. Late work can be "let go", which keeps it on the list but out of the verdict.
- **Almost clear**: nothing to do, but something is unproven. Each reason is listed with a button that settles it: a page not checked since school last ended; sections that were closed when the page was read; items with no date; lines that could not be read; pairs that may be the same; nothing ever checked.
- **Clear**: none of the above.
- "I looked, nothing new" counts as a check and is shown as the student's word, not ours.

**Checks** are kept per page kind and class (Classroom to-do list, one class page, Campus list, calendar file), never per whole system. One-off text, typed items and friend links are not checks. A page read more than 6 hours after it loaded does not count, and its "tomorrow" is resolved from when it loaded, if known. Pasted pages show the resolved date for the student to confirm.

## Matching, exactly

- Never two from the same source. Status "not turned in" from Campus is ignored: it is shown on graded work too.
- Overlap = shared words / all words, after common short forms (homework = hw, chapter = ch).
- score = 0.5 overlap + 0.3 max(0, 1 - days/3) + 0.2 if both have numbers and they are equal.
- Joins on its own only at 0.6 or more **and** overlap 0.5 or more **and** numbers that do not conflict. 0.4 to 0.6 asks. A 45+ character beginning counts as full overlap, unless it fits several items, then it asks.
- The student can join or split by hand and it is remembered.
- Turned in on one side and missing on the other is a finding, not a silent choice.

## Sharing, exactly

Titles, dates, points. Instructions are off unless switched on, with a warning about personal arrangements. On the way in: https links only, text only, at most 64 KB after unpacking and 100 items, never later than a teacher's date, never marks work done.

## Storage, exactly

localStorage document with a revision number. Before each save the stored revision is re-read; if another tab saved, the change is applied to that newer copy. Other tabs refresh on the storage event. The page says "on this device only" and offers a backup file, because Safari can clear storage after 7 days without a visit.

## Web

Preact, one page, works offline after first load. Views: Tonight, Work (all items), Add, Me. First visit shows one box: paste a line of homework, watch it become squares. A sample week runs the same code on bundled text.

## AI connection

Main path: copy the ticket into any chat, paste the last line back. Optional: `duebird-connect`, a local MCP program on 127.0.0.1 with a pairing code. Tools: read tonight, read one item, propose progress, add a note. Proposals are shown on the page and need a tap. No tool submits anything.

## Not in v1

Accounts, server, grade display, extension, app stores, languages other than English, photo reading.

## Build order

1 core slice: dates, fineprint, read, match, clear, with tests. 2 page: first box, Tonight, item sheet. 3 three, ticket, learn. 4 findings, share, remind, backup. 5 button, offline. 6 connect. 7 audit, README, release.

## Amendments from critic round 2 (binding, each has a test)

- **A** A check also expires after 24 hours.
- **B** Every known class needs a fresh check for each system it has been seen in, or the student's word.
- **C** The load time of a page counts, not the reading time. A pasted page counts as a check only when the student says it was just loaded.
- **D** Titles that differ by a word like prelab, report, draft, final, quiz, test, practice or review are asked about, never joined.
- **E** Any conflict between systems about whether work is finished gives almost clear.
- **F** Free hours that were never confirmed give almost clear.
- **G** Pace debt under 20 minutes is ignored unless the deadline is within two days.
- **H** A fresh, fully open to-do list covers all its classes. Classes can be retired.
- **I** Excused counts as finished.
- **J** Campus 11:59 pm is a default stamp: treated as start of school unless another source gives the time.
- **K** A page with no recognised work is not a check unless it says there is none.
