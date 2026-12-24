# How accurate are the predictions?

Measured in December 2026 on real games. Every prediction used only what was known
before the game it was scored on.

| Prediction | Verdict |
|---|---|
| Player stats | Slightly better than simple averages, once minutes are guessed well. The old guess at minutes cancelled the gain; **fixed here**. |
| Boom or Bust | A good ranking on a fair scale, but extreme nights were rarer than the score claims. The bust side is **mostly fixed here**; the boom side is not. |
| Standings estimator | The chances of each finishing place are honest. The projected points are no better than using each team's season average. **Left as is**; one season is too little to prove a change. |

"Typical miss" below is the root-mean-square miss: big misses count more. Square
brackets are 95% intervals. They come from resampling whole nights (for the
standings, teams), so a change counts only when its interval stays clear of zero.

## Leaks

- **Features: none found.** We rewrote every result from 15 January 2026 on. None of
  the 419 features known before that night's games moved, for 83,906 player games.
- **Shipped models: 2026-27 is clean.** Their row count matches the seasons
  2022-23 to 2025-26, so all of 2026-27 so far is unseen. It is the main test here.
- **The model card is not a forecast.** Its numbers use the minutes the player
  *really* played: points miss by 5.1 there. Before a game, with minutes
  guessed, they miss by about 6.0.
- **The standings spread was fitted on 2025-26**, so its calibration on that season
  is not an independent test.
- A smaller mismatch: about 5% of served rows have a last-5-games window that
  differs from the one used in training, because it is counted from the player's last game and
  not from the next one. This affects players who were out for weeks.

## 1. Player stats and minutes

9,252 player games of 2026-27, up to 23 December, for players with at least 10
career games. "Averages" is half the season average and half the last 15 games,
the hardest simple rule to beat overall.

| | Season avg | Last 10 | Last 15 | Averages | Model before | Model now | Now against averages |
|---|---|---|---|---|---|---|---|
| Minutes | 6.39 | 6.70 | 6.86 | 6.35 | 6.63 | **6.29** | -1.0% [-2.0, +0.1] |
| Points | 6.12 | 6.14 | 6.15 | 6.00 | 6.07 | **5.96** | -0.6% [-1.5, +0.3] |
| Rebounds | 2.53 | 2.55 | 2.53 | 2.48 | 2.48 | **2.44** | -1.7% [-2.3, -1.1] |
| Assists | 1.88 | 1.88 | 1.88 | 1.84 | 1.84 | **1.82** | -0.9% [-1.6, -0.1] |
| Threes | 1.29 | 1.28 | 1.27 | 1.26 | 1.25 | **1.24** | -1.6% [-2.5, -0.8] |
| Steals | 0.98 | 0.96 | 0.95 | 0.95 | 0.93 | **0.93** | -2.7% [-3.5, -1.9] |
| Blocks | 0.76 | 0.74 | 0.73 | 0.73 | 0.72 | **0.72** | -2.4% [-3.7, -1.3] |
| FG made | 2.32 | 2.34 | 2.34 | 2.28 | 2.30 | **2.26** | -0.6% [-1.4, +0.1] |
| FG attempts | 3.58 | 3.68 | 3.72 | 3.54 | 3.61 | **3.53** | -0.2% [-0.8, +0.5] |
| FT made | 1.98 | 1.94 | 1.93 | 1.92 | 1.90 | **1.89** | -1.6% [-2.7, -0.7] |
| FT attempts | 2.36 | 2.31 | 2.30 | 2.29 | 2.27 | **2.25** | -1.6% [-2.6, -0.7] |

**Where the model does not beat the averages.** Before this change it was *worse* on
points (+1.3%), FG made (+1.1%) and FG attempts (+2.2%), and level on rebounds and
assists. Now it is level on points, FG made and FG attempts, and ahead on the rest.
On the full 2025-26 season (25,152 games, same recipe trained only on earlier
seasons) the new version is ahead on all ten stats, by 0.8% to 1.6%. That season
also helped choose the minutes rule.

**Minutes are the bottleneck.** Given the real minutes, the same model misses points
by 4.89 and beats per-minute averages by 1-3% on every stat but FG attempts (0.7%, within noise).

### The change: default minutes

Before: the average of the last 5 games. Now: 60% last 5 games, 40% season average.
The weight was the best one in both 2024-25 and 2025-26, then scored on 2026-27.
(An unweighted averages comparison on 2026-27 had already been seen by then, but
it was not used to pick the weight.)

- Minutes miss: -5.2% [-6.4, -4.0]. Points: -1.8% [-2.4, -1.4].
- All ten stats improved, each beyond noise.

| 2026-27, before the change | Games | Points: model against averages | Minutes guessed too high by | Points miss after the change |
|---|---|---|---|---|
| Bench, under 15 min | 1,666 | +3.3% [+1.6, +5.1] | -0.7 | -2.4% [-3.3, -1.6] |
| Rotation, 15-25 | 3,466 | -0.4% [-1.5, +0.6] | +0.5 | -1.6% [-2.3, -1.0] |
| Starters, 25-32 | 2,709 | +2.4% [+1.2, +3.8] | +0.5 | -2.2% [-3.0, -1.6] |
| Stars, 32+ | 1,411 | +1.1% [-1.1, +3.1] | +0.8 | -1.3% [-2.1, -0.5] |
| Back-to-back | 1,244 | -0.5% [-2.0, +1.0] | -1.2 | -0.9% [-1.7, -0.2] |
| Back after missing 1-4 team games | 803 | +5.9% [+2.8, +9.3] | +1.9 | -4.3% [-5.9, -2.9] |
| Back after missing 5 or more | 112 | +7.6% [-0.6, +16.6] | +3.5 | -4.0% [-8.8, -0.6] |
| First 10 team games | 3,018 | +2.3% [+0.5, +3.9] | +1.0 | -3.1% [-4.4, -1.9] |
| First 10 games after a trade (2025-26) | 590 | +0.2% [-2.9, +3.3] | -0.8 | -1.7% [-3.3, -0.3] |

"Missing games" means the player did not appear while his team played. It includes
rest and coach's decisions, not only injuries. Only 62 post-trade games exist in
2026-27, so that row uses 2025-26. Players who did not play are not scored at all.

### Tried and not kept

All with real minutes given, so only the models are compared.

- **Other model settings.** Four alternatives were trained on 2022-24 and compared on
  2024-25. The best (smaller, slower trees with bigger leaves) also gained 0.1% on
  2025-26, but nothing on 2026-27 (-0.01% on average; threes got worse).
- **Mixing 15% per-minute averages into the model.** Better in all three seasons, but
  by 0.14% on 2026-27: less than 0.01 points a game. Real, and too small to be worth
  storing more averages per player.

## 2. Boom or Bust

The page shows a score, not a probability. The score claims to follow a bell curve,
so "2.1 or more" claims to be a 1.8% night. 9,856 lines of 2026-27:

| Share of nights | Claimed | Before | Now |
|---|---|---|---|
| Boom bar, 2.1 and up | 1.79% | 1.34% [1.11, 1.57] | 1.36% [1.13, 1.60] |
| Bust bar, -2.2 and down | 1.39% | 0.99% [0.81, 1.19] | 1.25% [1.04, 1.45] |
| 1.7 and up | 4.46% | 3.26% [2.93, 3.66] | 3.43% [3.09, 3.84] |
| -1.7 and down | 4.46% | 3.60% [3.27, 3.92] | 4.18% [3.82, 4.51] |

**The change.** The old calibration came from a replay that gave a player a model
estimate only after 10 games that season. Production does so after 10 career games.
Rebuilt on 2025-26 with the live rule, weights untouched, the four shares are on
average 0.47 points from their claims instead of 0.72: -0.26 [-0.30, -0.19].

- 25 busts and 2 booms change verdict. All of the 20 best nights stay and 18 of the 20 worst.
- **Only busts really improved.** Booms went from 1.34% to 1.36% against a claimed 1.79%:
  no real change, still about 3 for every 4 the score implies.
- Not checked: agreement with the league's ballots. The votes are not in the repo.
- **To do after deploying:** `scripts/rescore_boom_or_bust.py`, or the page mixes two scales.

**Who gets extreme scores** (old calibration, share past the bust bar): bench 0.0%,
rotation 0.3%, starters 1.4%, stars 3.6%. A bench player cannot fall far, so busts are
mostly a stars' list. Players without a model estimate almost never reach a bar.
Back-to-backs look like other nights. The first 10 team games lean slightly to busts (average score -0.10).

**Against simpler scores.** Points minus season average, put on the same scale, is
closer to its claimed shares (1.63% and 1.24% past the two bars). That only says
its scale carries over better, not that it picks better nights. Nothing in the data
says which nights were "really" booms; only the league's votes can.

## 3. Standings estimator

The database was not used. The league's daily lineups were rebuilt from ESPN's
public API, with the per-slot games limits. The 2025-26 totals match ESPN's final
ones exactly for all 12 teams. The estimator then ran as of 20 dates in 2025-26.

Average miss in a team's final roto points:

| 2025-26, by part of the season | 1st quarter | 2nd | 3rd | 4th | All |
|---|---|---|---|---|---|
| Season average for the games left | 9.9 | 9.2 | 7.3 | 3.1 | **7.2** |
| Half season, half last 15 game days | 11.0 | 10.1 | 7.0 | 2.9 | 7.5 |
| Last 15 game days | 12.5 | 11.4 | 7.8 | 2.7 | 8.4 |
| Last 10 game days | 13.6 | 11.0 | 8.2 | 3.1 | 8.7 |
| Today's standings, unchanged | 12.4 | 10.6 | 8.0 | 3.6 | 8.4 |
| **Estimator, as shown** | 12.2 | 11.3 | 7.9 | 3.3 | 8.5 |

- **It does not beat the simple methods.** Against the season average it is worse by
  1.2 points [-0.1, +2.4]; against today's standings it is level. On 2026-27, with 23
  December as the finish line, it is behind the season average by 0.4 [-0.9, +1.8].
  Neither gap is beyond noise, so the estimator was not changed.
- **The finishing-place chances are honest:**

| Chance given of finishing top 1, 3 or 6 (2025-26) | It happened |
|---|---|
| 11% | 9% |
| 30% | 22% |
| 50% | 56% |
| 71% | 77% |
| 88% | 95% |

- **The ranges are right on average, wrong by category.** 80% ranges held 80-89% of
  the time. They are too narrow for points (misses 1.5 times the stated size) and too
  wide for FG%, FT%, steals and blocks (0.6-0.8 times).
- **It expects too many games**: 20 too many per team in the first quarter of the
  season, 8 in the third. Some managers stop filling their lineups.

Limits: one finished season and 12 teams that depend on each other. The 2026-27
check gives every method the games really played, so it tests only the per-game part.
ESPN has no earlier seasons for this league.

## What to do next

1. **Rescore the stored Boom or Bust nights** after deploying.
2. **A small minutes model.** Trained on 2024-25 it missed 2025-26 minutes by 6.32,
   against 6.46 for the new rule. Knowing who started the last game takes it to 6.29,
   but starters are not stored today. Not yet tested on 2026-27.
3. **Test the estimator again in April**, when a second season is complete: season
   average as the per-game rate, a lower games projection, a spread per category.
4. **Save the league's Boom or Bust votes in the repo**, so a change can be checked against them.

## Reproduce it

Data is cached in `~/nba-cache` (about 5,400 box scores for 2022-23 on; set
`ACCURACY_CACHE` to move it). From `backend/`:

```bash
export SEASON_ID=2026 LEAGUE_ID=<league id> DB_ENABLED=true JOBS_ENABLED=true
A="uv run python -m model_stats_inference.research.accuracy"
$A.fetch games 2022-23 2023-24 2024-25 2025-26 2026-27   # about 25 minutes, once
$A.fetch league 2026 && $A.fetch league 2027             # daily lineups
$A.replay 2024-25 2025-26 2026-27                        # about 2 minutes a season
$A.players train 2025-26                                 # models that never saw 2025-26
$A.players leaks                                         # leak checks
$A.players report 2026-27                                # section 1, before the change
$A.players report 2025-26
$A.players minutes                                       # section 1, the change
$A.tune choose                                           # other model settings
$A.tune confirm "small, slow, big leaves"
git show ae009c4:backend/model_stats_inference/serving/surprise_calibration.json > /tmp/old.json
$A.boom --old-calibration /tmp/old.json                  # section 2
$A.standings 2026 && $A.standings 2027                   # section 3
```

2026-27 is still being played, so later runs include more games and the numbers
will move a little.
