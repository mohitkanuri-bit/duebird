# RFC: Duebird (DRAFT, not locked)

**Thesis:** the homework app that tells you when you can stop. It puts every school system on one list, reads the fine print, measures the real work from three quick tries, and only says "You're clear" when it can prove it.

## Principles
1. Never say "clear" without proof. Stale or unreadable sources make it "almost clear", with the reason.
2. Every claim shows the teacher's own words behind it.
3. No grades on screen unless switched on. No streaks, no shame.
4. Nothing leaves the device unless the student shares it, after seeing exactly what is in it.
5. Coaches, never completes or submits.
6. The first surprise needs no setup: paste one line.

## Pieces
| Module | Job |
|---|---|
| core/dates | "Due Tomorrow, 11:59 PM", 12/04 vs 04/12, wall-clock time |
| core/fineprint | instruction text -> countable units, flags (quiz, person, bring), evidence spans |
| core/readers | pasted page text, calendar files, Infinite Campus data -> sightings |
| core/match | sightings from several systems -> one item; unsure ones are asked |
| core/three | sample 3 units, estimate the rest, lock stuck blocks |
| core/clear | latest-possible schedule -> must do tonight / can wait until (named slot) / clear |
| core/findings | records disagree, last time to ask, person needed, filler |
| core/share | class link: titles, dates, instructions only |
| core/ticket | hand-off text for any AI chat, and reading its one-line answer back |
| core/learn | topic -> free places to learn |
| web | the page |
| grab | one-click button and extension that read the page the student has open |
| connect | optional local program so the student's AI can read and update the list |

## Clear, exactly
- Work left per item: mean m and spread s in minutes (measured if tried, otherwise a starting guess by type).
- Plan with m + 0.84 s. Count only 75% of future free time.
- Big jobs get evenly spaced inner deadlines, so "can wait" never means "leave it to the last night".
- Fill free time backwards from the latest deadline. Whatever lands in tonight must be done tonight. The rest has a named slot, which is its reason to wait.
- Clear = nothing lands in tonight, every connected source was checked since school ended, and nothing is undated or unreadable.

## Non-goals
Accounts, our own server, doing or submitting work, grade alerts, social features, ads, tracking.

## Open until research lands
How Infinite Campus data looks; what Classroom pages show; how the AI connector talks to the page; which reminders are dependable.
