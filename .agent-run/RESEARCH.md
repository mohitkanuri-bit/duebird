# Research

## Phase 1: decoded intent
**What was asked:** one web page, open beta, that pulls school work from Infinite Campus and Google Classroom (either or both, depending on the teacher), pushes the student to actually do it, tracks how much is done, points to places to learn it, and connects to the student's own AI. Useful worldwide, with San Ramon Valley schools as the first real case. Explicitly *not* a literal copy of the request: it needs a wow factor.

**The real problem:** at 9 pm a student cannot answer "what do I actually have to do, how long will it take, and what happens to it after I hand it in?" because the answer is split between systems that disagree.

**It worked if:** in under a minute, with no account and no permission from the school, a student sees one true list; the list knows how big each job is; and something it says surprises them.

| Must have | Later | Noise |
|---|---|---|
| Merge both systems, no duplicates | More school systems by direct link | Accounts, cloud sync |
| Partial progress per assignment | Teacher view | Social feed, streaks |
| Reminders that really arrive | Phone app stores | Grade alerts (unwanted) |
| Learn-it links | More languages | Doing or submitting the work |
| Connector to the student's own AI | | |

**Assumptions:** students mostly 13-18; phones and locked-down school laptops; schools will not approve us; no server and no budget; English first, date formats worldwide.

## Field facts (observed at a real school, anonymised)
- Neither system is complete. Some classes exist in only one.
- The same assignment appears in both under different names.
- Due times are often mid-day, not midnight.
- Real requirements hide in the instruction text.
- Filler items exist, dated far ahead with no content.
- Some work depends on another person.
- Due dates can fall on days with no school.
- Grade alerts are not wanted by default.

## Idea team (two independent members, different angles, no contact)
Scores 0-5: pain 25%, novelty 25%, buildable 20%, demo 15%, local/free 15%.

| Idea | From | Pain | Novel | Build | Demo | Local | Total |
|---|---|---|---|---|---|---|---|
| **Clear**: one list you can trust, that tells you when to stop | student | 5 | 4 | 4 | 5 | 5 | **4.55** |
| **Three First**: try 3 spread-out problems, then it knows time left and where you are stuck | engine | 4 | 5 | 4 | 5 | 5 | **4.55** |
| **Fine Print**: finds what the title hides ("#1-29 odd" is 15, "Read Ch. 1-5" is a quiz) | student | 4 | 4 | 4 | 5 | 5 | 4.30 |
| **Friend link**: one person's class list compared with yours, no server | both | 4 | 4 | 4 | 4 | 5 | 4.15 |
| Last Ask: last time you will see the person who can help | engine | 3 | 5 | 4 | 4 | 5 | 4.15 |
| Records disagree: turned in here, missing there | both | 4 | 4 | 4 | 4 | 5 | 4.15 |
| While They're Awake: partner and parent deadlines | student | 3 | 4 | 4 | 3 | 5 | 3.75 |
| Posting Clock: learns how slowly each teacher grades | engine | 2 | 4 | 3 | 3 | 5 | 3.30 |

**Choice:** Clear is the front door and the feeling. Fine Print and Three First are how it earns the right to say it. Friend link is how it spreads. Last Ask and Records Disagree are single cards. Posting Clock is dropped for now (needs weeks of data).

**Known neighbours:** Shovel already compares free time with time needed and times pages. We must not claim that part as new.
