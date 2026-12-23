# Decisions

- **001 No Google sign-in.** Under-18 school accounts are blocked from unapproved apps by default.
- **002 No background calls to Infinite Campus.** Its data pages are undocumented and its site terms object to scraping. The student opens a page; Duebird reads what is on screen.
- **003 Bookmark button instead of an extension in v1.** Nothing to install, one code path, works where extensions are blocked.
- **004 Works with any AI chat first, MCP second.** Consumer Claude is 18+; ChatGPT and Gemini allow 13+; school rules differ.
- **005 No grades in v1.** The first user does not want them, and checking grades can feed worry.
- **006 Wall-clock dates.** Homework is due at a local time. Storing instants caused off-by-one-day errors in similar projects.
- **007 Critic round 1: 15 findings, all accepted except part of 15.** Learning links, reminders and the AI connector stay because the owner asked for them; QR codes move to a later wave and the connector is built last.
- **008 Work is placed by minutes, not whole blocks.** Whole blocks made an 80 minute job land in tonight every night.
- **009 The connector is one plain .mjs file.** It runs from GitHub with `npx`, with no build step.
- **010 The AI can only suggest.** Suggestions wait on the page for the student's yes. There is no tool that hands in, edits or deletes.
- **011 The site workflow skips when GitHub Pages is off.** Only the owner can switch it on, and a red mark on every push would hide real failures.
- **012 Finished work joins other work only on the same title and the same date.** Audit round 1 found 13 ways to get a false "clear"; most came from joining on likeness. Any extra word now means a question to the student.
- **013 A list is read back before it is saved.** Anything the app could not open again is refused at the moment of saving, not discovered on the next visit.
- **014 `scripts/ship.sh` before every push.** Reading shortened test output let one failing test reach `main` at 04:00.
