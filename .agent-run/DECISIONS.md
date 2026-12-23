# Decisions

- **001 No Google sign-in.** Under-18 school accounts are blocked from unapproved apps by default.
- **002 No background calls to Infinite Campus.** Its data pages are undocumented and its site terms object to scraping. The student opens a page; Duebird reads what is on screen.
- **003 Bookmark button instead of an extension in v1.** Nothing to install, one code path, works where extensions are blocked.
- **004 Works with any AI chat first, MCP second.** Consumer Claude is 18+; ChatGPT and Gemini allow 13+; school rules differ.
- **005 No grades in v1.** The first user does not want them, and checking grades can feed worry.
- **006 Wall-clock dates.** Homework is due at a local time. Storing instants caused off-by-one-day errors in similar projects.
