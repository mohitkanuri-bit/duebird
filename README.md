# Duebird

**The homework app that tells you when you can stop.**

Your homework is split over systems that don't agree. Duebird puts it on one list, reads the fine print, and answers one question: _am I done for tonight?_ It says yes only after checking, and shows what it checked.

<img src="docs/demo.gif" width="300" alt="Two birds sit on a wire at dusk. Each time homework is handed in, one flies off. When the last question is settled, night falls and the page says: You're clear." />

_The running app with its made-up sample week. `node scripts/demo.mjs` records it again._

| Every job is a bird on the wire         | It counts the real work                | Try three, then you know                    | An empty wire is night          |
| --------------------------------------- | -------------------------------------- | ------------------------------------------- | ------------------------------- |
| ![Two things tonight](docs/tonight.png) | ![15 problems, not 29](docs/count.png) | ![8 you can do now, 5 wait](docs/three.png) | ![You're clear](docs/clear.png) |

Free, open source, no account, no server. Your list stays on your device.

## Try it in a minute

You need [Node.js](https://nodejs.org) 22.12 or newer.

```bash
git clone https://github.com/mohitkanuri-bit/duebird
```

```bash
cd duebird
```

```bash
npm install
```

```bash
npm run dev
```

Open the address it prints and press **Open the sample week**. It is a made-up student whose two school systems disagree. The sample runs through the same code as real pages.

## What it does that a planner doesn't

- **Finds where your school's systems disagree.** The same work on Google Classroom and Infinite Campus becomes one item. If one says "turned in" and the other says "missing", you see both, plus a polite note to send. It asks; "missing" is sometimes right.
- **Reads what the title hides.** "#1-29 odd" is 15 problems, not 29. "Read Ch. 4-5" has a quiz, mentioned only on the other system. It always quotes the teacher's words.
- **Measures instead of guessing.** Try three problems spread over the sheet. Now it knows how long the rest takes, and which part waits behind one thing you're stuck on.
- **Notices when you did it but never pressed Turn in.** You marked it handed in, and Classroom still shows it open: that comes first, with a link to the page.
- **Says "almost clear" when it isn't sure.** A page not read since school ended, a closed section, work without a date: each gets a button that settles it.

It also does the ordinary things: partial progress, reminders through your own calendar, free places to learn a topic, and a link that shows a classmate only the work they are missing.

## Getting your work in

No sign-in and no approval from your school. Google blocks apps like this from student accounts under 18 unless the school allows them, so Duebird reads what you can already see.

| From                                              | How                                                                          |
| ------------------------------------------------- | ---------------------------------------------------------------------------- |
| Google Classroom                                  | Select all, copy, one tap to paste. Or the Duebird button in your bookmarks  |
| Infinite Campus                                   | Open your own assignment data page (the app gives you the link), copy, paste |
| Canvas, Moodle, Schoology, Brightspace, ManageBac | Open their calendar file (.ics)                                              |
| A classmate, a message, a whiteboard              | A class link, pasted text, or one typed line                                 |

## Your own AI

- **Any AI chat, on any device:** "Help me learn it" copies a tutoring request. It tells the AI to teach you with different examples and not to solve your work. Paste its last line back and Duebird remembers what you mixed up.
- **AI apps on your computer that support MCP:** they can read your plan and _suggest_ progress. Nothing counts until you say yes, and there is no way for them to hand anything in.

```json
{
  "mcpServers": {
    "duebird": { "command": "npx", "args": ["-y", "github:mohitkanuri-bit/duebird"] }
  }
}
```

Then type the code it gives you under **Me** in Duebird. Everything else works with AI switched off. Check your AI's age limit and your school's rules first.

## Privacy

- Everything is stored in your browser. The page's own rules stop it from contacting any address except your own computer, and that only for the AI connection.
- A class link carries the data after `#`, which browsers do not send to the web host. The chat app you send it with can see it. Duebird shows you exactly what is inside first, and leaves out instructions, progress and grades.
- The Duebird button reads one page, when you click it.
- Grades are not shown anywhere, on purpose.

## How it decides

```
pasted page, file, link, typed line
  -> readers      what the page says                     src/core/read
  -> matching     same work in two systems               src/core/match.ts
  -> fine print   how much, and what is hidden           src/core/fineprint.ts
  -> estimate     minutes, from your own pace            src/core/estimate.ts, three.ts
  -> tonight      what can't wait, and is it proven      src/core/tonight.ts
```

Rules only: no AI is used for any of it. Work is placed on the latest days that still have room before each deadline. What finds no room is for tonight. Big work is spread out, so "can wait" never means "all on the last night".

## What it can't do yet

- It needs Chrome or Edge 110, Firefox 115, or Safari 16.4 (iOS 16.4) or newer. Older iPads show a message instead.
- **It has never been tested on a real signed-in school page.** The readers were built from public descriptions of those pages and made-up examples. Expect some to need fixing. If one fails, open an issue with the text, after removing names.
- Google Classroom is read in English only.
- The Infinite Campus data page is not an official feature. Your district may have it switched off, and Infinite Campus's site terms object to automated collection. You open and copy it yourself.
- The first time estimates are guesses until you have timed a few problems.
- Your list doesn't move between devices by itself. Use the backup file.
- Safari can delete saved lists after a week without a visit, and does not allow the AI app connection.

## Working on it

```bash
npm test
```

```bash
npm run lint
```

```bash
npm run types
```

The browser tests need Chromium once: `npx playwright install chromium`. Then:

```bash
npm run e2e
```

MIT license.
