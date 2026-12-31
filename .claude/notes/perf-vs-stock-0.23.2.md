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
