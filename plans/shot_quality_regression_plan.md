# Shot quality & shooting regression: plan

Source analysis: the "NAW Shot Quality" artifact (method, K values, sources).
Mockups: Claude Design canvas "Shot quality & shooting regression · mockups"
(https://claude.ai/artifact/WuJqKTPbQhjU39jp12ej7E, private to you), and
in the repo at `/mockups/shot-quality` (set `VITE_FF_SHOT_QUALITY_MOCKUPS=true`;
static sample data, no API calls).

**Status: proposal. Nothing is wired, scheduled or deployed.** No backend code
changes on this branch. One fix to existing frontend code: the Trends shooting
sort (section 5), in its own commit. (The temporary source probe from the first version is
removed: ESPN, which Render already reaches every night, replaced the sources
it was checking.)

**Decisions so far**
- No buy / sell labels; numbers only (Dec 4).
- ESPN play-by-play is the shot source; PBP Stats was only the yardstick (Dec 4).
- Shot chart: red = hot, blue = cold (Dec 5).
- **Descriptive only** (Dec 8): the site explains a player's shooting so far and
  leaves the conclusion to you. No rest-of-season projections; z-scores and
  rankings are untouched. The projection backtest stays in section 3 in case
  you want to revisit.
- Every part ships behind a flag, off by default (Dec 8, section 6).
- Readable by everyone: pictures and plain words first, statistics in small
  print and tooltips; as little text as the picture allows (Dec 8).
- **Baseline** is the site's Baseline, named and computed as today ("his level"
  was my rename; dropped Dec 8). The card gets the board's choice too: prior 2
  seasons or last season only (Dec 8). Whether FG% is adjusted for the shot
  mix is open question 8.
- Board: today's default sort (Δ vs baseline) stays; σ in small print; threes
  by type shown; phase 1 ships on desktop **and** the phone layout (Dec 8).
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
type" on the card, labelled as coming from ESPN's play text, as information
only (it feeds no other number). Open question 2.

**Assisted share of makes** comes free (ESPN names the assister): NAW 93% of
made threes and 60% of made twos assisted this season (PBP Stats: 93% and
60%).

---

## 2. Should we? Features for this league

Descriptive only (your call, Dec 8). Each feature describes what has happened
and how unusual it is; none of them forecasts or changes the site's z-scores.

| # | Feature (handoff #) | Value | Data | Effort | Render free plan | Recommendation |
|---|---|---|---|---|---|---|
| 1 | **Shooting board upgrade** (#2) | High | Yes, Neon only | S (~2 d) | Fine: the query the board already runs, cached 6 h. No external calls. | **Build first**, in place on Trends · Shooting · Season: Baseline, sort and "If it normalizes" as today; adds the luck test as a picture and shot-making. |
| 2 | **Shooting Breakdown card** (#1) | Medium–High | Yes. Season vs Baseline and the luck test from Neon; zones, shot chart, expected eFG, shot-making and threes by type from ESPN play-by-play (checked in section 1). | S for phase 1 (~1 d); +M for phase 2 (~3–4 d: table, nightly job, backfill, card sections) | OK: 5–15 ESPN calls a night, ~2,000 rows upserted, seconds of database time | **Phase 1** with the board. **Phase 2** adds the ESPN shot sections. |
| 3 | Rest-of-season projections into z-scores (#3) | — | Neon | — | — | **Parked** (Dec 8). The backtest says it works on average (section 3), but a forecast needs more than shooting data to stand behind (role, injuries, minutes), and it would move the z-scores you judge players by. |
| 4 | Before/after-date split (#4) | Low | Yes (Neon) | S | Fine | **Don't build it separately.** The custom time frame and With/Without already cover most of it. If wanted, add a "since date" field to the card later. |
| 5 | Tracking context (#5) | Low–Med | **Partly.** NBA tracking is blocked and its terms rule it out. ESPN's play text gives catch-and-shoot vs off-the-dribble threes (close for NAW, section 1); no defender distance. | S on top of phase 2 | Same job | **Threes by type only**, labelled as ESPN play text (shown, Dec 8). No contest data. |

What shot quality adds (phase 2) is the *why*: same shots and fewer makes (NAW:
expected eFG 55.1 → 55.5, shot-making +1.1 → −6.0) reads very differently from
a player whose shots got harder. Fantasy scores FG%, not eFG%: more threes raise
eFG and *lower* FG%. So a player who now takes more threes can look cold
against his FG% Baseline when he isn't (open question 8), the FG% drop split
(diet vs accuracy) is in FG% units, and raw expected eFG is only shown as shot
quality, never compared with FG%.

---

## 3. How? Method

**Baseline.** The site's Baseline as it is today: made ÷ attempted over the
prior seasons in `fs_player_games`, with the board's existing switch (prior 2
seasons / last season only) and minimum attempts. The card gets the same
switch. Open question 8: for FG% only, whether to adjust it for this season's
mix of twos and threes.

**Luck test** (σ): (season % − Baseline) / √(Baseline × (1 − Baseline) / attempts).
Inside ±1.5σ is a gap luck alone often produces: a player who still shoots his
Baseline lands there about 7 times in 8. "Hide normal ups and downs" filters out
|σ| < 1.5, and the card draws the same thing as a band around the Baseline (the
"normal range" on screen; the board column is "How unusual"). The 1.5 is provisional, like `DRIFT_THRESHOLD` today. The Form
tab already shows a luck column (its "z"); the Season tab gets the same idea.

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

### Phase 1: no new table, no new job

σ (and the FG% mix adjustment, if open question 8 says so) is computed on
request in `trend_service` (Polars) from the same `aggregate_shooting_by_player`
query the board already runs, and cached 6 h (`_TREND_CACHE_TTL`). The Baseline
itself is today's. Nothing new runs on a timer, so nothing new can write on
staging.

New module `app/services/shooting_luck.py`: pure functions (σ, normal range,
the optional FG% mix adjustment) plus unit tests with the NAW numbers.

Endpoints (additive, current fields unchanged, both behind `SHOOTING_BREAKDOWN_ENABLED`, section 6):

| Endpoint | Returns | Used by |
|---|---|---|
| `GET /api/trends/regression?mode=season` (extended) | Adds `sigma` per stat row (and the adjusted FG% Baseline if open question 8 says so) | Board |
| `GET /api/players/{id}/shooting-breakdown` (new) | One player: per stat makes/att, season %, Baseline (both choices), σ, normal range; phase 2 adds zones, shot-chart points, expected eFG, shot-making and threes by type | Shooting Breakdown card |

No z-score or ranking code changes.

### Phase 2: ESPN shot layer (zones, shot chart, shot quality)

Source: the `plays` in ESPN's game summary, the same file the nightly already
downloads for box scores. No new outside source, and ESPN player IDs, so no ID
map.

```sql
CREATE TABLE IF NOT EXISTS fs_player_shots (     -- one row per field-goal attempt
    game_id        BIGINT   NOT NULL,             -- ESPN event id
    play_id        BIGINT   NOT NULL,             -- ESPN play id
    season         TEXT     NOT NULL,             -- '2026-27'
    game_date      DATE     NOT NULL,
    espn_player_id BIGINT   NOT NULL,
    team_id        SMALLINT NOT NULL,
    period         SMALLINT NOT NULL,
    x              SMALLINT NOT NULL,             -- feet across, 0-50 (ESPN)
    y              SMALLINT NOT NULL,             -- feet from the hoop (ESPN), about -5 to 90
    distance       SMALLINT NOT NULL,             -- feet, from the play text
    points         SMALLINT NOT NULL,             -- 2 or 3
    made           BOOLEAN  NOT NULL,
    shot_type      TEXT     NOT NULL,             -- ESPN label, e.g. 'Pullup Jump Shot'
    zone           TEXT     NOT NULL,             -- rim | short_mid | long_mid | corner3 | above_break3
    assisted       BOOLEAN  NOT NULL,
    PRIMARY KEY (game_id, play_id)
);
CREATE INDEX IF NOT EXISTS fs_player_shots_player ON fs_player_shots (espn_player_id, season);

CREATE TABLE IF NOT EXISTS player_shot_quality ( -- one row per player-season, rebuilt nightly
    season         TEXT   NOT NULL,
    espn_player_id BIGINT NOT NULL,
    fga INT, fgm INT, fg3a INT, fg3m INT,
    rim_fgm INT, rim_fga INT, short_mid_fgm INT, short_mid_fga INT,
    long_mid_fgm INT, long_mid_fga INT, corner3_fgm INT, corner3_fga INT,
    above_break3_fgm INT, above_break3_fga INT,
    assisted_fgm INT,
    xefg REAL,                                    -- expected eFG%, our model (section 1)
    efg  REAL,
    updated_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (season, espn_player_id)
);
```

Keep shots for this season and last season (the diet comparison and the
expected-eFG baseline use both). Older seasons keep only their
`player_shot_quality` rows.

The download is the same file (checked Dec 8): the model nightly's
`fetch_day` (`model_stats_inference/espn/games.py`) already downloads
`summary?event=<id>` for every final game, and the shots are in that file's
`plays`. Your rule (Dec 8): share it if it's the same. Sharing means a step
inside the production nightly, so it waits for your OK (open question 2):
- **Shared (suggested)**: after `fetch_day` builds the box rows, the same
  summaries go to the shots parser. Behind `ESPN_SHOTS_SYNC_ENABLED`; wrapped
  so a shots error is logged and can never fail or delay the box-score part.
  Flag off: the nightly runs exactly as today.
- **Separate**: job `espn_shots_scheduler` (same asyncio pattern as the other
  schedulers) at ~07:15 UTC, after the nightly, downloads the 5–15 summaries
  again. The nightly is untouched.

Either way:
- flag `ESPN_SHOTS_SYNC_ENABLED`, **default false**, and also off whenever
  `JOBS_ENABLED=false` or `DB_READ_ONLY=true`;
- once a day, never per page view;
- parses shots the way the validation did (section 1): missed heaves dropped,
  zones by the same rule;
- upserts ~1,500–2,500 shots, then rebuilds `player_shot_quality` for the
  season with one SQL statement inside the database (reads this season's and
  last season's shots there, writes ~500 rows; no shot rows leave Neon);
- skips a game whose summary has no plays and retries it the next day; last
  run summary in `/health?verbose=1`, like the nightly;
- doesn't touch the injury poll (separate task, no shared lock).

Backfill: a one-off script, `backend/scripts/backfill_espn_shots.py`, for
2025-26 and this season so far (~1,550 games, ~15 minutes of ESPN calls). Run
from a laptop against a Neon branch first, then production once you OK it.
Not on Render.

Reads: the Shooting Breakdown endpoint reads one player's shots (300–1,500
rows, indexed) and his `player_shot_quality` rows; the board reads
`player_shot_quality` (~500 rows). Both cached 6 h like Trends.

Staging: leave the flag off until you say so. Test against a Neon branch, not
the staging database.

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

## 5. How? UI placement (see mockups)

- **Player page → Stats tab.** Fantasy Value stays as it is. New **Shooting
  Breakdown** card under it: a one-line summary, the Baseline switch (prior 2
  seasons / last season only, as on the board) and 3 tiles (FG%, FT%, 3P%:
  season % vs Baseline, with the normal range). Phase 2 adds shot quality vs
  shot-making, the FG% drop split (diet vs accuracy), threes by type, the shot
  chart, and an area list (rim, short mid, long mid, corner 3, above-break 3)
  with both seasons on two lines: share of his shots, FG%, made/attempted and
  makes a game (Dec 8). All from `player_shot_quality`'s per-area counts and
  games played; nothing new to store. Clicking an area, in the list or on the
  chart, highlights it on the chart: the rest of the court fades and the
  area's name and numbers show above it (Dec 8). Area names as in the NAW
  Shot Quality artifact; the distances under them are ESPN's whole feet
  (≤ 3 ft, 4–13 ft), the same cut as its "≤ 4 ft, 4–14 ft".
- **Trends → Shooting · Season**, upgraded in place: Baseline and Δ vs
  baseline as today, the luck test drawn as a small picture ("How unusual",
  new), shot-making (phase 2), "If it normalizes" (unchanged) and owner.
  Today's default sort (Δ vs baseline, hottest first). Filter: hide normal
  ups and downs.
- **Sort fix (done on this branch, Dec 8)**: "If it normalizes" on the Season
  tab sorted by an unsigned size (attempts × |gap|) while showing signed
  makes a game, so gains and losses came out mixed. It now sorts by the value
  it shows, on desktop and phone (`utils/trendsShared.ts`, test in
  `utils/__tests__/regressionSort.test.ts`). Players with two stats of opposite
  sign still show mixed rows: open question 9.
- **Player Rankings**: unchanged.
- **Mobile redesign** (the phone layout under 768 px, `frontend/src/mobile/`,
  flag `VITE_FF_MOBILE_REDESIGN` or `?ff=mobile` per browser): in phase 1 too
  (Dec 8). The card goes on the phone player page (`mobile/profile/`), tiles
  stacked; the board's new columns go into the phone Trends table
  (`mobile/trends/MobileTrends.tsx`), which already shares the sort with
  desktop. Not mocked yet.
- **Wording**: pictures and plain words first ("normal range", "unusually
  cold"), with σ, attempts and definitions in small print and tooltips for
  the statisticians.

---

## 6. Rollout: everything behind a flag, off by default

| Flag | Where | Turns on | Off means |
|---|---|---|---|
| `SHOOTING_BREAKDOWN_ENABLED` | backend | the new endpoint and the new board fields | endpoint answers 404; board gets today's fields only |
| `VITE_FF_SHOOTING_BREAKDOWN` | frontend | the card, and the board's new columns and filter (desktop and phone) | today's player page and board, exactly |
| `ESPN_SHOTS_SYNC_ENABLED` | backend job | the nightly shots job (also needs `JOBS_ENABLED`, and not `DB_READ_ONLY`) | no job, no ESPN calls, no writes |
| `VITE_FF_SHOT_QUALITY` | frontend | the card's shot sections (quality, zones, chart, threes by type) | card shows phase 1 only |

1. Phase 1: ship the code with both flags off, turn on the backend flag, check
   the numbers, then the frontend flag.
2. Phase 2: backfill on a Neon branch and check it against section 1, then
   turn on the job, then `VITE_FF_SHOT_QUALITY`.

Turning a flag off restores today's behaviour; no data is deleted.

---

## 7. Questions

**Answered Dec 8**: threes by type: show. Board sort: today's default (Δ vs
baseline), and fix the sign mixing (done for "If it normalizes"; question 9 for
the rest). Baseline seasons: the user chooses, with today's two options (the
card gets the switch too; no weighted option). σ: small print, as mocked.
Mobile: both. Neon: my call (section 4: no change now, re-check Dec 20).

**Still open**

2. **Nightly download**: it is the same ESPN file (section 4, phase 2), so per
   your rule the shots step shares it. That puts a step inside the production
   nightly, flagged off by default and unable to fail it. OK to touch the
   nightly for this? *Suggestion: yes, flagged and wrapped.*
8. **FG% Baseline: plain or adjusted for the shot mix?** Plain is today's
   number. Adjusted uses his prior 2P% and 3P% on this season's mix of twos and
   threes. From our box scores, games to Dec 4:

   | Player, FG% this season | Threes, share of his shots | Plain Baseline | Adjusted | Reads as |
   |---|---|---|---|---|
   | Okongwu 48.1% | 34% → 50% | 51.9% (−3.8) | 48.2% (−0.1) | cold vs **right at normal** |
   | Kispert 51.6% | 59% → 70% | 45.8% (+5.8, +1.1σ) | 43.3% (+8.3, +1.6σ) | normal vs **unusually hot** |
   | NAW 40.5% | 55% → 58% | 45.2% (−4.6) | 44.9% (−4.3) | the same |

   *Suggestion: adjusted for FG% only, marked "adjusted for his mix of 2s and
   3s" in the tooltip. Plain makes a player who now takes more threes look
   cold when he isn't. 3P% and FT% stay plain either way.*
9. **Players with two stats of opposite sign** (e.g. FG% −8 and 3P% +6): the
   board groups a player's stats and places him by his biggest gap, so his
   second row shows the other sign inside the wrong half of the list. Options:
   one row per stat when sorting by a signed column (strict order; the name
   repeats), or keep the groups (today). *Suggestion: one row per stat.* The
   Form tab's z column also ranks by size, ignoring the sign, on purpose
   ("least likely to be luck first"). *Suggestion: keep that.*

Closed: staging (its Neon branch has been archived since Nov 26, and every new flag is off by default, so staging runs nothing new either way); feature flags (section 6).
