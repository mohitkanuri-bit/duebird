# Waves

- **01:51** v1 was not finished, so no upgrade wave. Resumed and finished v1: connector, CI on Linux and Windows, README, preview build, audit round 1.
- **02:51** Second audit: 14 findings, all fixed and tested. The reviewer's 25,200-evening simulation went from 32 false "clear" to 0, and a readable version of it now runs with the tests. Upgrade (a): "Did you press Turn in?". v1 finished.
- **03:51** Upgrade (b), the first minute on a phone: one-tap paste, steps that fit an iPhone, an Android phone or a laptop, the answer stays above the keyboard, and the guide shows which system is already in. 4 new browser tests. The steps were written from how those browsers work, not tried on a real phone.
  - After the merge the browser tests failed on GitHub for about 10 minutes: a new tip repeated the words one test searched for, and the local result was cut off before I read it. The app was not affected. `scripts/ship.sh` now stops at the first failure and runs before every push.
- **04:51** Upgrade (c), messy input: 75 homework lines written the way people write them. 19 were read wrongly before ("pg 45-46 evens" as one problem, "math due today at midnight" lost, "due the 21st", "in 3 days", "end of week" without a date, "no homework" as work). All fixed, 39 of the lines are now tests. Calendar files saved in UTF-16 or Windows-1252 open correctly.
