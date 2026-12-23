# Morning report

## 1. What I made of your idea

You asked for one place for Infinite Campus and Google Classroom work, that gets you to do it, tracks how much is done, helps you learn it, and connects to your own AI. You also said: don't build exactly that, make it better.

What I heard underneath: the hard part isn't the list. It's never knowing if you're really finished. So **Duebird** answers one question: _am I done for tonight?_

> Every job is a bird on a wire at dusk. Hand one in and it flies off. When the wire is empty it turns to night: **"You're clear."** It only says that after checking, and it shows what it checked.

Four things make it more than a planner:

1. **It catches your school's systems disagreeing.** Turned in on Classroom, missing on Infinite Campus? You see both, with a polite note to send.
2. **It reads the fine print.** "#1-29 odd" is 15 problems. "Read Ch. 4-5" hides a quiz that only the other system mentions.
3. **Try three, then you know.** Do three problems spread over the sheet. It works out how long the rest takes and which part waits behind the one thing you're stuck on.
4. **Did you press Turn in?** If you say it's handed in and Classroom still shows it open, that comes first, with the link.

Your AI: "Help me learn it" copies a tutoring request into any AI chat. AI apps on your computer can also read your plan and suggest progress. They can't hand anything in, and nothing counts until you say yes.

## 2. Try it in 60 seconds

**On your phone or laptop, nothing to install:** open the private preview linked in our chat. It starts in a made-up week.

**The full app on a computer** (needs Node.js 22.12 or newer):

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

## 3. Two things only you can do

**Switch on the public website.** On GitHub open the repository, then Settings, Pages, and set Source to "GitHub Actions". Then open Actions, "site", Run workflow. After that the open beta is at `https://mohitkanuri-bit.github.io/duebird/`.

**Decide about your email address.** The first commit, the one that created the repository, shows your personal Gmail address, and the repository is public. An older version of one notes file also names your school district. Removing either means rewriting the project's history, which I did not do without asking. Say "remove them from the history" and I will.

## 4. How it is built, and what I chose

- A web page with no server and no accounts. Your list stays in your browser.
- **No Google sign-in.** Google blocks apps like this for under-18 school accounts unless the school approves them. So you paste the page, or click a bookmark button that reads it.
- **Infinite Campus:** you open your own assignment data page and paste it. Duebird never logs in or fetches it, because their site terms object to automated collection.
- No AI is used to read, match or plan. Fixed rules do that, so the answer is the same every time and free.
- When two assignments look alike but aren't identical, it asks. A wrong "clear" costs you more than a question.

## 5. Proof

Every number comes from a command I ran at 7:51 AM on a fresh copy from GitHub. The later commit only changed the privacy scanner and these notes.

| Check                                          | Command                                                                                  | Result                                                          |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Unit tests                                     | `npm test`                                                                               | 300 passed                                                      |
| Browser tests, phone and laptop size           | `npm run e2e`                                                                            | 58 passed, 2 skipped (one is for laptops only, one for phones)  |
| Types and lint                                 | `npm run types`, `npm run lint`                                                          | no errors                                                       |
| Simulated evenings, inside `npm test`          | 300 made-up students, 12 evenings each                                                   | 3,600 evenings, 0 false "clear"                                 |
| The second reviewer's own simulation           | 2,100 students, 12 evenings each                                                         | 32 false "clear" before the fixes, 0 after (25,200 evenings)    |
| Fresh copy, following only the README          | clone, install, `npm run dev`, open the sample                                           | works, no errors on the page                                    |
| Connector with the official MCP client library | list the tools, call them (at 3 AM; it starts from GitHub with `npx` in the final check) | works                                                           |
| Secrets and personal data                      | `python3 scripts/scan_secrets.py`, also with `--history`                                 | files clean; the history holds only the two things in section 3 |

Separate reviewers attacked the finished app twice and found 54 problems, 18 of them critical. The usual one was saying "clear" too early. 53 are fixed; the last is the email address in section 3.

## 6. What is not proven

- **Never tried on a real signed-in Classroom or Infinite Campus page.** I built the readers from public descriptions and made-up examples. This is the biggest risk, and you are the best first tester.
- **Two different assignments with the same class, title and date can look like one.** In 25,200 simulated evenings this hid 2 pieces of work that were not due by the next morning. If you see one card for two jobs, "Change" on the card can split it.
- The steps for copying a page on an iPhone or Android phone were not tried on a real phone.
- Not tried in Safari, Firefox or a real calendar app. The AI connector was tested with the official MCP client library, not yet inside a real AI app.
- The links to learning sites were not clicked one by one.
- I found no other tool that compares the two systems like this. That isn't proof that none exists.
- The idea team was smaller than I first told you: two idea people, three researchers and one critic. Later, three separate reviewers attacked the finished app.

## 7. What changed while you slept

- **2:51** "Did you press Turn in?" and 14 fixes from the last reviewer.
- **3:51** A first minute that works on a phone: one-tap paste, steps for your device.
- **4:51** Reads messy homework lines much better. 39 of 78 test lines improved.
- **5:51** Fast with a full school year on the list: handing in went from 6.2 to 0.5 seconds on a computer slowed down to act like a cheap laptop.
- **6:51** You now see the bird fly off, and the project page has a recorded demo.
- **7:51** Final check. It found and fixed a bug in the privacy scanner.

The full log is in `.agent-run/WAVES.md`.

## 8. Next three upgrades

1. Fix the readers against your real pages. Paste one, tell me what looks wrong.
2. A browser extension, so reading a page is one click everywhere.
3. QR codes for class links, for sharing across a table.
