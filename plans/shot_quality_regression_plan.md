# Shot quality & shooting regression: plan

Source analysis: the "NAW Shot Quality" artifact (method, K values, sources).
Mockups: Claude Design canvas "Shot quality & shooting regression · mockups"
(https://claude.ai/artifact/WuJqKTPbQhjU39jp12ej7E, private to you), and
in the repo at `/mockups/shot-quality` (set `VITE_FF_SHOT_QUALITY_MOCKUPS=true`;
no API calls). The repo mockups now draw the real Shooting tab, desktop and
phone, fed a sample response built by the backend's own builders
(`frontend/src/mockups/shotQuality/sampleBreakdown.ts`); the board mockups are
still static.

**Status: built on branch `ccr-7d8795d1-3q0xt5`. Not merged, not deployed.**
No flag: it ships as the real feature (Dec 8). The shot parts need two manual
steps first: apply `backend/migrations/create_espn_shot_tables.sql`, then run
the backfill (section 6). Until then the site works and shows the box-score
parts only.

**Decisions so far**
- No buy / sell labels; numbers only (Dec 4).
- ESPN play-by-play is the shot source; PBP Stats was only the yardstick (Dec 4).
- Shot chart: red = hot, blue = cold (Dec 5).
- **Descriptive only** (Dec 8): the site explains a player's shooting so far and
  leaves the conclusion to you. No rest-of-season projections; z-scores and
  rankings are untouched. The projection backtest stays in section 3 in case
  you want to revisit.
- **No flags**: the real feature (Dec 8). Section 6 is the rollout.
- Readable by everyone: pictures and plain words first, statistics in small
  print and tooltips; as little text as the picture allows (Dec 8).
- **Baseline** is the site's Baseline with the board's choice (prior 2 seasons
  or last season only), shared by the board and the player page (Dec 8). For
  **FG% it is adjusted for his mix of 2s and 3s** (Dec 8, question 8), with the
  tooltip "adjusted for his mix of 2s and 3s"; 3P% and FT% stay plain.
- **Nightly**: the shots step runs inside the model nightly, which already
  downloads the same ESPN file (approved Dec 8). Injury polling is untouched.
- **League % per area and per shot type** next to his FG% (Dec 8): the
  league's FG% in that area this season. Not for the share of shots.
- **Words** (Dec 8): "shot diet" is gone. The FG% split is "Why his FG%
  dropped" (or rose) with two parts, "Shot choice" and "Shot making" (Dec 9;
  were "Which shots he took" and "How many went in"); the area list is "By area: last season vs this season". Clearer names
  on screen (Dec 8): shot quality is shown as **"Shot difficulty"** (same /
  easier / harder than last season), shot-making as **"Makes vs the league"**
  ("6.0 below", on the same shots, eFG% points), "Δ vs baseline" as **"vs
  Baseline"**, the FG% split in "FG%" (not "pts"), "A game" as "Makes/game",
  subtitles for Corner 3 ("sideline") and Above-break 3 ("wings and top"),
  "Compare on Trends →" for the board link, dates as "Dec 4", eFG% defined in
  the tooltips, and the board's filter note in plain words. σ stays in small
  print.
- **Where**: a new **Shooting** tab on the player page (`?tab=shooting`),
  left to me (Dec 8; section 5).
- Board: today's default sort (vs Baseline) stays; σ in small print; threes
  by type shown; desktop **and** the phone layout (Dec 8).
- Neon: left to me (Dec 8); see section 4.

---

## 1. Can we? Data sources, as seen from a cloud IP

Tested from this cloud container on Dec 4, 2026. Render is also a datacenter IP,
so I expect the same answers there.

| Source | What it gives | Result from the cloud | Verdict |
|---|---|---|---|
| `fs_player_games` (ESPN box scores, already in Neon) | FGM/FGA, 3PM/3PA, FTM/FTA per game, 2023-24 to now | Already synced nightly | **Yes.** Enough for regression, ROS projections and the K backtest. No new source needed. |
| ESPN game summary play-by-play (`site.api.espn.com/.../summary?event=`, the same file the nightly already downloads for box scores) | Every shot: court x/y in feet, distance, ESPN's shot label ("Pullup Jump Shot", "Driving Layup"…), made or missed, 2 or 3, shooter and assister | Already fetched from Render every night | **Yes.** Zones, shot chart, assisted share of makes and our own expected eFG. Checked against PBP Stats over two seasons (below). |
| PBP Stats `api.pbpstats.com/get-totals/nba`, `Type=Player`, one `TeamId` | Per player: zones, `ShotQualityAvg` (expected eFG), `EfgPct` | 200 OK, one team per call (league-wide → 502) | **Not needed.** Used only as the yardstick for the ESPN check. It is built from NBA play-by-play, so NBA.com's terms reach it indirectly. |
| stats.nba.com `/stats/*` API (`playerdashptshots`, `shotqualityleaders`, the JSON behind NBA.com *Inside the Game: Shot Difficulty*) | Closest defender, catch-and-shoot vs pull-up, contest-aware xFG% | Connection hangs until timeout | **No.** Blocked for datacenter IPs, and the terms below rule it out anyway. |
| stats.nba.com static files (`/js/data/...`) | Player movement feed | 200. It already works from Render (PR #547). | Yes, but there is no shot data there. |
| cdn.nba.com live data | Box scores | 403 Access Denied (Akamai) | No |
| Basketball-Reference | — | Not tried. Its robots.txt disallows fetching. | Excluded |
| 3point.app (served from `3pointapp.github.io/3point-app`; the `3point.app` domain doesn't resolve) | 3P makes/attempts by defender distance (0–2, 2–4, 4–6, 6+ ft) and 3P% over expected, 2013-14 to now. All data is embedded in one 4.4 MB page. | 200 from the cloud; data updated Dec 3, 2026 (437 players this season) | Reachable, but it re-publishes NBA.com tracking data (per the site, "when the scraper last ran"), so NBA.com's terms (below) still apply. One person runs it. Use it as a link-out only, never as a feed. |

**NBA.com terms (checked Dec 4, 2026).** Section 9, "NBA Statistics", says the
stats "may not be used in connection with any fantasy game", and a site with a
"database of comprehensive, regularly updated statistics" needs the NBA's prior
consent. Any use also needs a prominent NBA.com attribution. So the problem with
stats.nba.com isn't only the datacenter-IP block. Running the fetch from a home
connection, through residential proxies or with clients that imitate a browser's
TLS fingerprint would get past the block and still break the terms. I don't
recommend any of them. The legitimate routes are NBA consent or a paid licensed
feed. PBP Stats builds its numbers from NBA play-by-play, so the same question
applies to it indirectly, one more reason to build on ESPN. The site already uses one NBA.com
file, the player movement feed. That feed is transactions, not player
statistics, but it is NBA.com content.

### ESPN shots vs PBP Stats (checked Dec 4, two seasons)

I downloaded every 2025-26 game (1,231) and every 2026-27 game to Dec 3 (322)
from ESPN, rebuilt each player's zones and expected eFG from the shots, and
compared them with PBP Stats player by player.

Two fixes made the ESPN shots match the box score:
- **Heaves**: ESPN logs missed end-of-quarter heaves as shots (1,101 last
  season, none made). The box score doesn't count them, so they're dropped.
  After that, NAW's 2025-26 play-by-play is 547/1,196 against our box score's
  548/1,195.
- **Shots behind the baseline**: ESPN puts some at y = −1 to −5 ft. They're
  kept (dropping them made totals ~4% short).

| Check | 2025-26 (284 players, 300+ FGA) | 2026-27 (154 players, 150+ FGA) |
|---|---|---|
| Shots per player, ESPN vs PBP Stats | median 0.0% apart, max 2.7% | median 0.5%, max 10.1% (one player) |
| Zone share of his shots | median 0.19 pts apart, 90% within 0.87 | median 0.36, 90% within 1.33 |
| Zone FG% (zones with 50+ shots) | median 0.37 pts, 90% within 1.31 | median 0.68, 90% within 2.18 |
| Expected eFG, ours vs PBP's | r = 0.951, average offset −0.02 pts, typical gap 0.68 | r = 0.964, offset −0.12, typical gap 0.61 |
| Shot-making, ours vs PBP's | r = 0.978 | r = 0.985 |
| Change in expected eFG, 2025-26 → 2026-27 (134 players) | r = 0.931, same direction for 89%, typical gap 0.50 pts | |

Zone rule that matches best in both seasons: rim = 3 ft or less (from the
distance in ESPN's play text), short mid 4–13 ft, long mid 14 ft to the line,
corner 3 = a three with y ≤ 8 ft from the hoop, the rest above the break.

**Expected eFG model**: the league's make rate for the same zone and distance
band, fitted on **both seasons pooled**, with the player's own shots left out
(so his makes don't raise his own expectation). Fitting each season on its own
put this season ~1 point low against PBP Stats, because the league is shooting
colder this season in every zone (corner 3 36.4% vs 38.7%, short mid 43.4% vs
44.5%). Pooling fixed that. Adding ESPN's shot labels, putbacks or transition
made the match worse (r 0.92–0.94), so the model doesn't use them.

NAW, ours vs PBP Stats: expected eFG 55.1 → 55.5 vs 56.1 → 56.3, shot-making
+1.1 → −6.0 vs +0.3 → −7.0. About a point lower overall, the same
story: shots as good as last season, makes way down.

**Verdict**: zones, shot chart, expected eFG and shot-making from ESPN are
close enough to PBP Stats to use, and they come from a file the site already
downloads. They're **our own estimate**, so the UI calls them that and doesn't
present them as PBP Stats' or NBA.com's numbers. Neither model sees defenders.

### Catch-and-shoot: usable for threes, with a label

ESPN doesn't track dribbles. Its play text does describe the shot ("pullup
jump shot", "step back jumpshot", "fade away"). Counting those as off the
dribble and the rest as catch-and-shoot, against NBA tracking for NAW (the only
player whose tracking numbers we have, from the artifact):

| NAW threes | NBA tracking | ESPN play text |
|---|---|---|
| 2025-26 catch-and-shoot | 2.5/5.7 a game, 42.6% | 2.5/5.8, 42.4% |
| 2025-26 off the dribble | 0.8/2.3, 33.7% | 0.7/2.2, 33.3% |
| 2026-27 catch-and-shoot | 2.2/6.7, 33.6% | 2.2/6.8, 32.9% |
| 2026-27 off the dribble | 1.0/3.0, 33.3% | 1.0/2.9, 34.4% |

League-wide checks that don't need NBA data (2025-26; 2026-27 the same):
threes described as a plain "jump shot" were assisted on 98% of makes, as
catch-and-shoot threes should be. Of the unassisted made threes (almost all
off the dribble), 92% carry a dribble word. The share of threes with a dribble
word ranges from 15% to 35% by team, partly style and partly how each arena's
scorer writes plays.

So for threes it's close, but it's checked on one player only, and NBA's
tracking can't be used to check more (terms, section 1). For twos it's weaker:
NAW's off-the-dribble attempts come out ~12% short. Proposal: show "threes by
type" on the Shooting tab, labelled as coming from ESPN's play text, as information
only (it feeds no other number). Shown (Dec 8).

**Assisted share of makes** comes free (ESPN names the assister): NAW 93% of
made threes and 60% of made twos assisted this season (PBP Stats: 93% and
60%).

---

## 2. Should we? Features for this league

Descriptive only (your call, Dec 8). Each feature describes what has happened
and how unusual it is; none of them forecasts or changes the site's z-scores.

| # | Feature (handoff #) | Value | Data | Effort | Render free plan | Recommendation |
|---|---|---|---|---|---|---|
| 1 | **Shooting board upgrade** (#2, built) | High | Yes, Neon only | S (~2 d) | Fine: the query the board already runs, cached 6 h. No external calls. | **Build first**, in place on Trends · Shooting · Season: Baseline, sort and "If it normalizes" as today; adds the luck test as a picture and shot-making. |
| 2 | **Shooting tab** on the player page (#1, built; was "Shooting Breakdown card") | Medium–High | Yes. Season vs Baseline and the luck test from Neon; zones, shot chart, expected eFG, shot-making and threes by type from ESPN play-by-play (checked in section 1). | S for phase 1 (~1 d); +M for phase 2 (~3–4 d: table, nightly job, backfill, card sections) | OK: 5–15 ESPN calls a night, ~2,000 rows upserted, seconds of database time | **Phase 1** with the board. **Phase 2** adds the ESPN shot sections. |
| 3 | Rest-of-season projections into z-scores (#3) | — | Neon | — | — | **Parked** (Dec 8). The backtest says it works on average (section 3), but a forecast needs more than shooting data to stand behind (role, injuries, minutes), and it would move the z-scores you judge players by. |
| 4 | Before/after-date split (#4) | Low | Yes (Neon) | S | Fine | **Don't build it separately.** The custom time frame and With/Without already cover most of it. If wanted, add a "since date" field to the card later. |
| 5 | Tracking context (#5) | Low–Med | **Partly.** NBA tracking is blocked and its terms rule it out. ESPN's play text gives catch-and-shoot vs off-the-dribble threes (close for NAW, section 1); no defender distance. | S on top of phase 2 | Same job | **Threes by type only**, labelled as ESPN play text (shown, Dec 8). No contest data. |

What shot quality adds (phase 2) is the *why*: same shots and fewer makes (NAW:
expected eFG 55.1 → 55.5, shot-making +1.1 → −6.0) reads very differently from
a player whose shots got harder. Fantasy scores FG%, not eFG%: more threes raise
eFG and *lower* FG%. So a player who now takes more threes would look cold
against a plain FG% Baseline when he isn't (hence the adjusted FG% Baseline,
question 8), the FG% split (which shots he took vs how many went in) is in FG%
units, and raw expected eFG is only shown as shot quality, never compared with
FG%.

---

## 3. How? Method

**Baseline.** The site's Baseline: made ÷ attempted over the prior seasons in
`fs_player_games`, with the board's existing switch (prior 2 seasons / last
season only) and minimum attempts. The player page shares the same remembered
choice. **FG% only**: his earlier 2P% and 3P% on this season's share of 2s and
3s (prior 2P% × this season's 2PA share + prior 3P% × this season's 3PA
share). It falls back to the plain FG% when a part can't be measured or the
totals don't add up. NAW, prior 2 seasons: plain 45.2%, adjusted 44.8%.

**Luck test** (σ): (season % − Baseline) / √(Baseline × (1 − Baseline) / attempts).
Inside ±1.5σ is a gap luck alone often produces: a player who still shoots his
Baseline lands there about 7 times in 8. "Hide normal ups and downs" filters out
|σ| < 1.5, and the card draws the same thing as a band around the Baseline (the
"normal range" on screen; the board column is "How unusual"). The 1.5 is provisional, like `DRIFT_THRESHOLD` today. The Form
tab already shows a luck column (its "z"); the Season tab gets the same idea.

**Shot quality (expected eFG%; on screen "Shot difficulty")**, computed inside Neon from the stored shots.
Each shot gets the league's make rate for shots like it: same area, 2 or 3,
and distance (2s within 4 ft foot by foot, other 2s in 3-ft steps, 3s in 2-ft
steps up to 30 ft), pooled over last season and this season, with the
player's own shots left out. Thin cells lean toward the area's rate (K = 30
shots). Expected eFG% is the average of those rates (threes × 1.5).
**Shot-making** (on screen "Makes vs the league") = his eFG% − expected eFG%, with its own luck test (divided by
the spread luck alone gives for those shots); shown from 50 attempts. NAW:
expected 55.1 → 55.5 (same shots), shot-making +1.1 → −6.0 (−1.8σ).

**Which shots vs how many went in** (FG% units, ESPN shots): this season's mix
of areas at last season's FG% in each area, minus last season's FG%, is the
part from which shots he took; the rest of the change is how many went in.
NAW: 45.9% → 39.7%, of which −0.3 from which shots and −5.9 from makes.

**Numbers only.** No buy / sell labels (Dec 4) and no forecast (Dec 8). "If it
normalizes" stays exactly as it is today: a what-if (makes a game if he went
straight back to his Baseline at his current volume), not a prediction.

### Parked: rest-of-season projections (backtest, Dec 5)

Kept for the record in case you revisit. Shrinkage toward the Baseline,
`proj = (makes + baseline × K) / (attempts + K)`, backtested on our box scores
(2024-25 and 2025-26, cut on Dec 1, Jan 1 and Feb 1, predicting the rest of
the season). Typical miss in FG% points:

| | Season-to-date | Projection | Pure luck (floor) |
|---|---|---|---|
| Players past ±1.5σ (426 cases) | 6.0 | 3.6 | 2.6 |
| Everyone else (1,366 cases) | 3.9 | 3.3 | 2.6 |

- It beat season-to-date for every stat; for flagged players the rest of the
  season moved toward it 87% of the time, and it was closer for 70%.
- Best K: 2P% 200, 3P% 450, FT% 75–100 (the handoff's 600 / 750 / 300 were too high).
- A "likely range" for his true shooting held the actual rest-of-season % only
  about half the time; a range including the luck of the remaining shots held
  77–79% (target 80%), so any range shown would have to be the wider one.
- Why it's parked: about 13% of flagged players kept moving away from their
  old Baseline (new role, injury, real change), and a shooting-only model can't
  see why. It would also change the z-scores and rankings.

---

## 4. How? Backend

### Phase 1: no new table, no new job (built)

σ and the FG% mix adjustment are computed on request in `trend_service`
(Polars) from the same `aggregate_shooting_by_player` query the board already
runs, and cached 6 h. Pure functions in `app/services/shooting_luck.py`, with
the NAW numbers as tests. Nothing new runs on a timer for this part.

Endpoints (current fields unchanged):

| Endpoint | Returns | Used by |
|---|---|---|
| `GET /api/trends/regression?mode=season` (extended) | Per stat row: `made`, `attempts`, `sigma`, `baseline_adjusted`, `baseline_plain_pct`; FG% rows also `shot_making`, `shot_making_sigma`, `xefg_change` once shots are stored. The response adds `normal_range_sigma` (1.5) and `shot_layer`. | Board |
| `GET /api/trends/player/{id}/shooting-breakdown` (new) | `stats`: makes/attempts, season %, both Baselines with σ and normal range. `shots` (null until shots are stored): areas with shot types and league %, threes by type, shot quality both seasons, the FG% split, chart points. ~6 KB. 404 = no games this season. Takes the player page's time frame: `time_period` (`season` by default, `last_night`, `last_7`, `last_15`, `last_30`, `custom` with `start`/`end`, checked like the stats endpoint); the response echoes `time_period`, `period_start`, `period_end`. | Shooting tab |

**Time frames (Dec 9).** For any time frame but the season, the "now" side is
that stretch and **last season stays the comparison**:
- Makes, attempts and the luck test: one `aggregate_shooting_by_player` query
  over the stretch for every player, cached per (season, start, end), so
  everyone opening "Last 15 Days" shares it.
- Areas, shot types and chart dots: the same queries with a date filter on
  this season's shots (last season's rows are untouched).
- Shot difficulty and makes vs the league: the stored model run for one
  player over the stretch (`ShotStore.window_quality`, one query, ~2 ms):
  league rates from `shot_league_cells`, his own shots left out. Over the
  whole season it gives the stored numbers (checked on 40 players). Needs 50
  shots in the stretch, as for the season.
- A stretch with no games returns `games: 0` (not 404), so the tab can say
  "No games in the last 7 days".
Nothing new is stored and no job changes: this runs on request, cached 6 h.

No z-score or ranking code changes.

### Phase 2: ESPN shot layer (built)

Source: the `plays` in ESPN's game summary, the same file the nightly already
downloads for box scores. No new outside source, and ESPN player IDs (the
site's player IDs), so no ID map.

Tables: `backend/migrations/create_espn_shot_tables.sql`, applied by hand.
- `fs_player_shots`: one row per field-goal attempt (game, play, season, date,
  player, team, period, x, y, distance, 2 or 3, made, ESPN shot type, type
  group, area `rim | smr | lmr | c3 | ab3`, assisted). Key (game_id, play_id).
- `shot_league_cells`: league attempts and makes per season, area, points,
  distance and type group. A few thousand rows; the league % per area and per
  shot type come from here.
- `player_shot_quality`: one row per player-season: attempts, makes, expected
  eFG% and its variance. ~1,000 rows; the board's "Makes vs league" column.

Keep shots for this season and last season (the area comparison and the
expected-eFG model use both). Deleting older seasons is by hand for now
(`DELETE FROM fs_player_shots WHERE season < '…'`); their
`player_shot_quality` rows stay.

The nightly (approved Dec 8): `fetch_day` already downloads
`summary?event=<id>` for every final game; it now also parses that file's
shots. After the box scores are stored, the nightly upserts the shots and
rebuilds the two summary tables for last season and this season with
`INSERT … SELECT` inside Neon (no shot rows leave the database). The re-fetch
sweep of recent dates stores shots the same way.
- No new job, no new ESPN calls, nothing per page view.
- Can't fail the nightly: any shots error is logged and the box-score part
  carries on. Skipped when `DB_READ_ONLY`. Tables missing: one log line
  ("apply migrations/create_espn_shot_tables.sql") and nothing else.
- Parses shots the way the validation did (section 1): missed heaves dropped,
  the same area rule. Checked live on 12 games: box-score FGA 2,075, shots
  2,075, all 244 players exact.
- Doesn't touch the injury poll.

Backfill: `backend/scripts/backfill_espn_shots.py`, for last season and this
season so far (~1,550 games, ~15 minutes of ESPN calls), month by month,
skipping games already stored, then one rebuild of the summaries. Run from a
laptop, never on Render; a Neon branch first (section 6). Tried locally on
December 2026: 37 games, 6,445 shots; a second run skipped all 37.

Reads: the Shooting tab reads one player's per-area counts and his chart
points (indexed), his `player_shot_quality` rows and the league cells; the
board reads `player_shot_quality`. All cached 6 h and cleared when the data
date moves.

### Neon impact

Measured on the production project (FanatasyApp, free plan) on Dec 8, read-only.

| | Free limit a month | Used Dec 1–8 | December at the current pace | This feature adds |
|---|---|---|---|---|
| Compute | 100 CU-h | 22.8 CU-h | **94–100 CU-h** | under 1 CU-h |
| Data sent out of Neon | 5 GB | 0.97 GB | 3.2–4.3 GB | about 0, if the rebuild stays inside the database (below) |
| Storage | 1 GB | 91 MB | — | ~70 MB (two seasons of shots) |

- **Compute**: the job runs seconds of queries right after the model nightly,
  while the database is already awake. Worst case it wakes it on its own: 5
  minutes at 0.25 CU, 0.02 CU-h a day. Backfill ~0.05 CU-h once. Page reads are
  cached 6 h.
- **Data sent out**: `player_shot_quality` is rebuilt with one SQL statement
  inside Neon (`INSERT … SELECT … GROUP BY`), so shot rows never leave the
  database. Pulling two seasons of shots into Python every night would send
  ~15–25 MB a night, 0.5–0.8 GB a month, enough to risk the 5 GB limit. The
  card reads one player's shots (under 100 KB), cached.

### What keeps the database awake (Dec 8, read-only)

From Neon's start/suspend log, Dec 1–8 (497 wake-ups, 7.35 days):

| What wakes it | Wake-ups a day | Share of awake time |
|---|---|---|
| People using the site (random times; 80% of awake time is 08:00–24:00 Israel time) | ~55 | ~81% |
| Around the injury poll's 15-minute marks (some of these are visits that land then) | ~9 | ≤ 14% |
| Scheduled jobs (model nightly, estimator, player refresh) | ~4 | 4% |
| ADP hourly job, staging | 0 | 0 (ADP is off; staging's Neon branch is archived since Nov 26) |

- Awake ~13 h a day. 43% of that is Neon's fixed 5-minute wait before it
  sleeps again, so every wake-up costs at least 5 minutes.
- **Correction**: on Dec 4 I wrote that the 15-minute injury poll was the main
  reason. It isn't: it writes to the database at most once an hour, and only
  when the report changed.
- Compute size averages 0.26 CU while awake (autoscaling above 0.25 adds ~5%).
- If December does run out: the compute is suspended until Jan 1. Neon's
  documented way back is upgrading to Launch and downgrading again, which
  resets the free allowance; paying for Launch at this usage is about $10 a
  month.

Confirmed from the backend's own log on Render (read-only, Dec 8). The backend
writes a "DB wake" line when it touches the database after 5+ idle minutes,
naming the request or job. The last 100 in a row (Dec 6 00:00 → Dec 7 13:24
UTC, 37 hours):

| Woken by | Wake-ups (of 100) |
|---|---|
| **Page views: 89** | |
| player page stats (`/nba-players/{id}/stats`) | 22 |
| Today (`/league/today`) | 14 |
| team roster for a day (`/teams/{id}/roster-day`) | 13 |
| rankings, players list | 7 + 7 |
| rank changes, team page, today's matchups | 6 + 6 + 5 |
| other pages | 9 |
| **Jobs: 11** | |
| injury poll (its hourly write, only when the report changed) | 6 |
| model nightly, player refresh, estimator | 3 + 1 + 1 |

Only one backend is live (`fantasyAverageWeb`); the other two services in the
workspace have been suspended since Sep 1.

**Decision (left to me, Dec 8)**: no change now. This feature adds under 1
CU-h. I re-check usage on Dec 20; if December is then on course to pass 100
CU-h, I tell you first, with two options: the Launch upgrade/downgrade above,
or a small caching change behind a flag (the Today page's database reads
cached until the next write instead of 1 hour; player stats and roster-day
cached until the next nightly). A cache only saves a wake-up when every request
in a quiet stretch is served from memory, so that saving is a guess (perhaps
10–25%) until measured with the same log line.

---

## 5. How? UI placement (built)

- **Player page → new Shooting tab** (`?tab=shooting`, desktop and phone).
  Stats, Games and Fantasy stay as they are. Why a tab rather than a card on
  Stats or a separate page: Stats is already long, a tab is one tap from any
  player, and it keeps the player's header and links. Three cards:
  1. **This season vs his Baseline**: a one-line summary ("Same shots, fewer
     go in."), "Shot difficulty" and "Makes vs the league", the Baseline switch (shared with
     the board) and 3 tiles (FG%, FT%, 3P%) with the normal range.
  2. **Where he shoots**: the shot chart (areas tinted by his FG% against the
     league's there, dots = his shots) and **By area: last season vs this
     season**: share of his shots, FG%, **League**, made/attempted and makes a
     game, both seasons on two lines. Clicking an area, in the list or on the
     chart, highlights it and opens its shot types (each with its league %).
  3. **Why his FG% dropped** (or rose), led by one plain sentence ("Almost
     all of it is misses: he took the same kinds of shots, and fewer went
     in."), then "Shot choice" and "Shot making" as two bars in FG% points
     that add up to the change. **Threes by type** (catch-and-shoot, off the
     dribble) as a small table: last season, now, the league, and "3.2
     below" / "1.4 above" the league, led by a sentence naming the kind that
     moved (Dec 9: the bars with a league tick read as unclear).
  Before shots are stored, the tab shows card 1 and says the rest isn't
  available yet.
- **Time frames on the Shooting tab (Dec 9)**: the player page's time frame
  row (Full Season, Last night, Last 7/15/30 Days, Custom; one choice shared
  with Stats) now shows on Shooting too, labelled "Time frame · Shooting,
  compared to last season". The cards keep their layout and name the stretch:
  "Last 15 Days vs his Baseline · Nov 20 – Dec 4, 7 games", "Shot chart, Last
  15 Days", "By area: last season vs last 15 days". The Baseline tiles test
  the stretch against the Baseline (the normal range widens with fewer
  attempts). Under 50 shots, the tab says why shot difficulty is missing ("he
  has 31 in the last 7 days"). The footnote names the stretch and says last
  season is the comparison.
- **Share shooting (Dec 9)**: a "Share shooting" button on the Shooting tab
  (desktop: the first card's header, next to "Compare on Trends"; phone: under
  the first card's title) makes the tab a poster in the Player Report's style
  (`components/share/ShootingShareCard.tsx`): name and time frame, the plain-
  words line with makes vs the league and shot difficulty, FG%/3P%/FT% against
  the Baseline with the normal range drawn, the court beside the area table,
  and why FG% moved beside threes by type. It follows the tab's time frame and
  Baseline choice; while a new time frame loads, nothing can be shared. The
  message with it names the player, the stretch, the line and FG% against the
  Baseline, with a link to the tab. Shown where share cards are on
  (`VITE_FF_SHARE_CARDS`), like every other share button.
- **Trends → Shooting · Season**, upgraded in place: Season% with
  made/attempted, Baseline (header shortened to "Baseline"; the switch above
  names the choice) and "vs Baseline" (was "Δ vs baseline"); new "How unusual"
  (the luck test as a small picture) and "Makes vs league" (when shots are
  stored); "If it
  normalizes" unchanged; owner. Today's default sort. New toggle "Hide normal
  ups and downs" (remembered). An open row links to the player's Shooting tab.
- **Sort fix (Dec 8)**: "If it normalizes" now sorts by the signed value it
  shows, on desktop and phone (`utils/trendsShared.ts`, tests in
  `utils/__tests__/regressionSort.test.ts`). Rows without a value sort last.
  A player's stats stay together, placed by his biggest gap, so one with a
  hot and a cold stat shows one row out of order (question 9: kept, Dec 8).
- **Player Rankings**: unchanged.
- **Phone** (mobile redesign, `frontend/src/mobile/`): the same tab in the
  redesign's cards (`mobile/profile/ShootingTabMobile.tsx`) and the board's new
  columns in the phone Trends table (`mobile/trends/MobileTrends.tsx`).
- **Wording**: pictures and plain words first ("normal range", "unusually
  cold"), with σ, attempts and definitions in small print and tooltips for
  the statisticians.

---

## 6. Rollout (no flags)

1. **Merge and deploy: your call.** With the migration not applied, the board
   and the Shooting tab show the box-score parts, and the nightly logs one line
   and skips shots. Nothing else changes; injury polling is untouched.
2. **Neon branch first**: apply `create_espn_shot_tables.sql` there, run the
   backfill for one month (`--month 202612`), check it (box-score FGA = shots
   per game; NAW's numbers as above), then the full backfill.
3. **Production, with your OK**: apply the migration and run the backfill
   from a laptop. From then on the nightly keeps the tables current.

Staging runs the nightly too: it stores shots only if the migration is applied
to its database (its Neon branch has been archived since Nov 26).

Turning it off: there is no flag. Reverting the branch, or dropping the three
tables (the code treats missing tables as "no shots yet"), restores today's
behaviour.

---

## 7. Questions

**Answered Dec 8**: threes by type: show. Board sort: today's default (Δ vs
baseline), and fix the sign mixing (done for "If it normalizes"). Baseline seasons: the user chooses, with today's two options (the
player page shares the choice). σ: small print, as mocked. Mobile: both.
Neon: my call (section 4: no change now, re-check Dec 20). Nightly (question
2): yes, the shots step is in the nightly. FG% Baseline (question 8): adjusted
for his mix of 2s and 3s. Flags: none, the real feature. League %: per area
and per shot type, not for share. "Shot diet": renamed (decisions above).
Card or page: a Shooting tab, my call.

Question 9 (Dec 8): players with two stats of opposite sign (e.g. FG% −8 and
3P% +6) keep today's grouping: each player once, his stats together, placed by
his biggest gap, even though his other row then sits on the wrong side of the
list. The Form tab's z column keeps ranking by size, hot or cold alike
("least likely to be luck first").

**Still open**: none.

Closed: staging (its Neon branch has been archived since Nov 26); feature flags
(none).
