# Speed against stock Paseo 0.23.2 (2026-12-31)

Commit f2f9e6c (this branch) against 0.15.5 and stock, all on Paseo 0.23.2
with Better Paseo 1.12.0. M5 MacBook, 120 Hz, 1496x944 window, card style.
Isolated copies, one at a time, six fresh starts each in rotating order, the
same data: a 120-question chat and a diff of 12 files with 1,200 changed lines.
Other apps were running. Medians; percentages are of one core.

| | Stock | 0.15.5 | This branch |
| --- | --- | --- | --- |
| Start to a usable chat | 3.15 s | 3.30 s | 3.37 s |
| Frame time, every task | 8.3 ms | 8.3 ms | 8.3 ms |
| Late frames, chat scroll | 0.2% | 0.9% | 0.9% |
| Late frames, diff scroll | 3.3% | 3.4% | 2.8% |
| App CPU, chat scroll | 58% | 76% | 77% |
| App CPU, diff scroll | 62% | 72% | 84% |
| App CPU, typing | 37% | 51% | 51% |
| Click to open menu | 40 ms | 55 ms | 52 ms |
| Memory | 624 MB | 871 MB | 870 MB |
| App CPU, idle (75 s, two runs) | 1.4-1.8% | 2.8-2.9% | 2.2-2.9% |

- The extra memory is in the GPU process (182 against 372 MB): the glass.
- This branch's diff scroll costs about 1.2 ms more per frame than 0.15.5: the
  scroll-linked transform of `DIFF_CODE_BOX`. Layer hints, `contain` and
  keyframes without container units did not change it.
- A 10 s idle sample misleads: each build, stock included, has a single burst
  of about half a second at some point after use.
- One stock run lost its frame data and was replaced.
- Not measured: Windows, battery, a running agent, a slower Mac.

## After the overhead work (2027-01-01)

Commit ce5a21d against f4e0ad3 (before) and stock. Same Mac and data, a
smaller window (1200x800), five fresh starts each in rotating order, so do not
compare these numbers with the table above. "No frost" is ce5a21d without the
blur of parts inside the page, such as the composer.

| Median | Stock | Before | After | No frost |
| --- | --- | --- | --- | --- |
| Click to open menu | 28 ms | 83 ms | 30 ms | 31 ms |
| Main thread, 12 menus | 829 ms | 4,192 ms | 1,499 ms | 1,475 ms |
| Main thread, typing 120 keys | 1,307 ms | 2,190 ms | 1,425 ms | 1,384 ms |
| Main thread, chat scroll | 1,556 ms | 2,548 ms | 1,736 ms | 1,721 ms |
| Late frames, menus | 0.4% | 7.7% | 4.0% | 3.7% |
| App CPU, menus | 28% | 74% | 50% | 46% |
| App CPU, typing | 37% | 48% | 41% | 41% |
| App CPU, chat scroll | 32% | 56% | 45% | 39% |
| App CPU, diff scroll | 61% | 78% | 75% | 72% |
| GPU process memory | 139 MB | 278 MB | 278 MB | 150 MB |

- The cause was not the glass: a `:has()` on `:root` restyled the page on every
  menu, the popup script polled after every key, and an inline style on
  `#root` restyled what was in it.
- What is left while scrolling a chat is mostly the GPU's: the frosted parts.
- The GPU process uses more CPU with menus than before (20% against 10%).
  Not explained; fewer frames were drawn before.
- Total memory swings between about 800 and 1,000 MB from run to run.

## The "Blur inside the window" setting (2027-01-01)

A chat of 120 turns with code, tables and messages, 1200x800, fresh starts in
mixed order. The setting also turns the table copy buttons solid. Two valid
starts each way; a third pair failed to open the chat and was dropped.

| | On | Off |
| --- | --- | --- |
| GPU process memory | 287, 287 MB | 220, 215 MB |
| App CPU, chat scroll | 116, 110% | 91, 94% |

- On an almost plain chat it saved less: about 284 MB down to 255.
- Readings taken right after a live switch jump by 100 MB or more. Use fresh starts.
