# Shot quality & shooting regression: plan

Source analysis: the "NAW Shot Quality" artifact (method, K values, sources).
Mockups: Claude Design canvas "Shot quality & shooting regression · mockups"
(https://claude.ai/artifact/WuJqKTPbQhjU39jp12ej7E, private to you), and
in the repo at `/mockups/shot-quality` (set `VITE_FF_SHOT_QUALITY_MOCKUPS=true`;
static sample data, no API calls).

**Status: proposal. Nothing is wired, scheduled or deployed.** No backend code
changes on this branch. (The temporary source probe from the first version is
removed: ESPN, which Render already reaches every night, replaced the sources
it was checking.)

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
+1.1 → −6.0 vs +0.3 → −7.0. About a point lower on his level, the same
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
type" on the card, labelled as coming from ESPN's play text, and don't use it
in any projection. Open question 5.

**Assisted share of makes** comes free (ESPN names the assister): NAW 93% of
made threes and 60% of made twos assisted this season (PBP Stats: 93% and
60%).

---

## 2. Should we? Features ranked for this league

The league is 8-cat roto with a games cap, so value is about category totals. FG%
and FT% count most, then BLK, then REB/AST. Shooting-percentage regression moves
FG% and FT% (and through them PTS), so that's where the value is. Everything is
judged in **the site's own z-scores** (`utils/playerRankings.ts`). For FG%/FT% that's
impact = (pct − pool mean) × attempts per game, scored against the top-300 pool,
with your Player Rankings weights.

| Rank | Feature (handoff #) | Value | Data | Effort | Render free plan | Recommendation |
|---|---|---|---|---|---|---|
| 1 | **ROS shooting projections into z-scores** (#3) | High | Yes, Neon only | M (BE ~2 d, FE ~2–3 d) | Fine: computed in-process from Neon, cached 6 h like Trends. No external calls. | **Build first.** Everything else reuses it. |
| 2 | **Regression board upgrade** (#2) | High | Yes, Neon only | S–M on top of 1 (~2 d) | Fine (same data) | **Build with 1**, in place on Trends · Shooting · Season. No new page. |
| 3 | **Player shot-quality card** (#1) | Medium | Yes. The projection, luck test and z change come from Neon; zones, shot chart, expected eFG and shot-making from ESPN play-by-play (checked in section 1). | S for phase 1 (~1 d); +M for phase 2 (~3–4 d: table, nightly job, backfill, card sections) | OK: 5–15 ESPN calls a night, ~2,000 rows upserted, seconds of database time | **Phase 1** ships the card with the Neon parts. **Phase 2** adds the ESPN shot sections. |
| 4 | Before/after-date split (#4) | Low | Yes (Neon) | S | Fine | **Don't build it separately.** The custom time frame and With/Without already cover most of it. If wanted, add a "since date" field to the card later. |
| 5 | Tracking context (#5) | Low–Med | **Partly.** NBA tracking is blocked and its terms rule it out. ESPN's play text gives catch-and-shoot vs off-the-dribble threes (close for NAW, section 1); no defender distance. | S on top of phase 2 | Same job | **Threes by type only**, labelled as ESPN play text (open question 5). No contest data. |

Why 1 before 3: the card *explains* a number. The projection *changes the
number you act on* (z-scores, rankings, trades), and it needs no new data.

What shot quality adds (phase 2) is confidence, not a different
number: when expected eFG holds steady and the drop is all shot-making (NAW: xeFG
55.1 → 55.5, shot-making +1.1 → −6.0), the projected rebound is more believable. When xeFG drops because
the shot diet changed, part of the drop is real. Fantasy scores FG%, not eFG%:
more threes raise eFG and *lower* FG%, so the FG% projection uses
FG%-unit expectations (2P%/3P% on this season's shot mix) and never raw
expected eFG.

---

## 3. How? Method

**Shrinkage.** For each of 3P%, 2P% and FT%:
`proj = (makes_this_season + prior × K) / (attempts_this_season + K)`.
The prior is the player's own last 2 seasons, pooled, from `fs_player_games`.
That's the same baseline the current board uses. A player with less than one
season of attempts is shrunk toward the league average for his shot mix instead.

**ROS FG%** = 3PA share × proj 3P% + (1 − share) × proj 2P%. It never shrinks FG%
directly, so a player who moved to more threes isn't "due" for his old FG%.

**Luck test** (the board's σ): (season FG% − mix-adjusted prior) /
√(p(1−p)/FGA), where the mix-adjusted prior is last seasons' 2P%/3P% on this
season's shot mix. Same for 3P% and FT%.

**No buy/sell labels** (your call, Dec 4). The UI shows the numbers only: season
%, his level, the projection, the luck test and the z change. "Hide gaps luck
explains" filters out |σ| < 1.5. The 1.5 is provisional, like `DRIFT_THRESHOLD`
today.

**K values are rules of thumb until validated** (handoff placeholders: 3P% 750,
2P% 600, FT% 300, shot-making 1000). Backtest before shipping, as a one-off
script (`backend/scripts/backtest_shooting_k.py`), not a job:
- seasons 2024-25 (1 prior season in Neon) and 2025-26 (2 prior seasons). 2023-24 is the earliest season stored, so it serves only as a prior;
- cut dates Dec 1, Jan 1, Feb 1; predict the rest of the season's % per player;
- score: attempt-weighted squared error (and log loss) against what actually
  happened, for a K grid (100–2000), vs two baselines (season-to-date and
  prior only);
- pick K per stat; report how much better than season-to-date it is. If it isn't, stop.

**Into the z-scores (the "regressed view").** Swap in, per player: FG% → ROS FG%,
FT% → ROS FT%, 3PM/g → proj 3P% × 3PA/g, PTS/g → recomputed from the projected
makes at the same attempts. REB, AST, STL and BLK stay unchanged, and so do attempts, minutes and games.
Pool means and SDs are recomputed on the regressed pool, so it's still the site's
z, not a new scale.

**Knock-on effects left out, on purpose.** Assists only count on makes, so
teammates' projected makes would move a passer's assists. Fewer misses would
also mean fewer rebounds to grab. Measured on the Hawks (PBP Stats, Dec 4),
regressing every Hawk with a prior gives +0.82 assisted makes a game for the
whole team. Split by each passer's share of team assists, that's +0.15 AST/g
for Dyson Daniels (5.8 → ~6.0) and +0.10 for Jalen Johnson, under a tenth
of a z-score at a typical ~2 AST/g pool spread. Modelling it needs
who-passed-to-whom data. ESPN's play-by-play has it (it names the assister on
each make), so phase 2 could add it if you want it.

---

## 4. How? Backend

### Phase 1: no new table, no new job

Projections are computed on request in `trend_service` (Polars) from the same
`aggregate_shooting_by_player` query the board already runs, and cached 6 h
(`_TREND_CACHE_TTL`). Nothing new runs on a timer, so nothing new can write
on staging.

New module `app/services/shooting_projection.py`: pure functions (shrink, mix-adjusted
prior, σ) plus unit tests with the NAW numbers from the analysis.

Endpoints (additive, current fields unchanged):

| Endpoint | Returns | Used by |
|---|---|---|
| `GET /api/trends/regression?mode=season` (extended) | Adds `proj_pct`, `prior_mix_pct`, `sigma` per stat row | Board |
| `GET /api/players/shooting-projections` (new) | `{espn_player_id: {fg_pct, fg2_pct, fg3_pct, ft_pct, fg3a_share}}` for every player with attempts this season; ~500 rows; cached 6 h | Regressed view in Player Rankings, Fantasy Value card, board z columns |
| `GET /api/players/{id}/shooting-outlook` (new) | One player: per stat makes/att, season %, prior, mix-adjusted prior, proj, σ; phase 2 adds diet fields | Shooting Outlook card |

The frontend keeps computing z-scores (it already does). The backend only
supplies percentages.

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

Job `espn_shots_scheduler`, the same custom asyncio pattern as the other
schedulers:
- flag `ESPN_SHOTS_SYNC_ENABLED`, **default false**, and also off whenever
  `JOBS_ENABLED=false` or `DB_READ_ONLY=true`;
- once a day after the model nightly is done (it runs 04:30–06:45 UTC), e.g.
  07:15 UTC; never per page view;
- re-downloads yesterday's scoreboard and its 5–15 game summaries itself, so
  the production nightly is not touched (open question 6 asks whether to share
  the nightly's download instead);
- parses shots the way the validation did (section 1): missed heaves dropped,
  zones by the same rule;
- upserts ~1,500–2,500 shots, then rebuilds `player_shot_quality` for the
  season in one pass (reads this season's and last season's shots, writes ~500
  rows);
- skips a game whose summary has no plays and retries it the next day; last
  run summary in `/health?verbose=1`, like the nightly;
- doesn't touch the injury poll (separate task, no shared lock).

Backfill: a one-off script, `backend/scripts/backfill_espn_shots.py`, for
2025-26 and this season so far (~1,550 games, ~15 minutes of ESPN calls). Run
from a laptop against a Neon branch first, then production once you OK it.
Not on Render.

Reads: the Shooting Outlook endpoint reads one player's shots (300–1,500
rows, indexed) and his `player_shot_quality` rows; the board reads
`player_shot_quality` (~500 rows). Both cached 6 h like Trends.

Staging: leave the flag off until you say so. Test against a Neon branch, not
the staging database.

### Neon impact

Measured on the production project (FanatasyApp, free plan) on Dec 4.

- **Storage**: ~35 MB of shots per season. Two seasons ≈ 70 MB, so the
  database goes from 63 MB to ~135 MB of the 1 GB limit.
- **Compute (CU-hours)**: the nightly job runs seconds of queries. Run right
  after the model nightly, the database is already awake, so it adds about
  nothing. Worst case, it wakes the database on its own: Neon keeps it up 5
  minutes at 0.25 CU, which is 0.02 CU-h a day, ~0.6 CU-h a month. The
  backfill is ~0.05 CU-h once. Page reads are cached. **Under 1 CU-h a month,
  under 1% of the free allowance.**
- **Heads-up, unrelated to this feature**: the project used 11.2 CU-h from
  Dec 1 22:21 UTC to Dec 4 23:52 UTC, 3.6 CU-h a day. At that rate December
  ends at ~109 CU-h against the free plan's 100, and Neon would suspend compute
  around Dec 29 until the period resets. The database is awake ~14 h a day;
  the 15-minute injury poll is the main reason it rarely sleeps. I haven't
  touched it (your rule). Open question 12.

---

## 5. How? UI placement (see mockups)

- **Player page → Stats tab.** Fantasy Value card gets a *To date / Rest of
  season* switch (the other view shown as a marker, plus a Δ column). New **Shooting
  Outlook** card under it: a one-line summary, 3 tiles (FG%, 3P%, FT% with range), and the
  luck test. Phase 2 adds the shot chart, zones, the shot-quality ledger and
  the FG% drop split (diet vs accuracy).
- **Trends → Shooting · Season**, upgraded in place: ROS projection, luck test,
  shot-making (phase 2), *your z now → ROS*, owner. Ranked by z move under
  your Player Rankings weights (or equal weights). Filter: hide gaps luck explains.
- **Player Rankings**: a *Rest of season shooting* switch that applies the
  regressed view. It isn't in the mockups; open question 8.
- **Mobile redesign**: the cards stack as they are, and the board becomes a list
  of cards. Not mocked.

---

## 6. Rollout

1. Backtest K (script). Report the numbers; you decide on K and whether to go on.
2. Phase 1 behind `VITE_FF_SHOOTING_PROJECTIONS` (frontend), endpoints live but unused until the flag is on.
3. Phase 2: run the backfill on a Neon branch and check it against the
   validation numbers in section 1, then ship the job behind
   `ESPN_SHOTS_SYNC_ENABLED`, off by default everywhere.

---

## 7. Open questions

1. **"3RR scoring"**: what does it mean? I assumed standard 8-cat roto standings.
2. **Games cap**: per week or per season, and how many? It decides whether ROS value should use per-game rates (what I did) or total remaining games.
3. **Weights**: the board's "my weights" mode reads your saved Player Rankings weights (`fw:playerRankings.weights`, per browser). The mockup shows FG% ×1.5, FT% ×1.5, 3PM ×0.5 as placeholders. OK?
4. **Staging jobs**: the handoff says staging runs the nightly and injury write jobs. `config.py` says "Staging turns [JOBS_ENABLED] off so it never runs jobs against its database." Which is current? Phase 1 adds no job either way; phase 2 needs the answer.
5. **Catch-and-shoot**: ESPN can't give it reliably (section 1). OK to leave it out and show the assisted share of makes instead?
6. **Nightly download**: the shots job re-downloads the 5–15 game files the nightly already fetched, so the production nightly stays untouched (my suggestion). Or should the nightly keep the shots from the file it already has? That's fewer calls but a change to a production job.
7. **Default view**: should the player page and rankings open on *To date* (as now) or *Rest of season*?
8. **Player Rankings**: should the regressed view be a separate switch (my suggestion) or a time-frame option next to the existing ones?
9. **PTS / AST**: should the regressed view also re-project PTS from the projected makes (the mockup does: NAW 20.3 → 21.9)? And do you want the small assist knock-on for passers (section 3), or leave AST as is (my suggestion)?
10. **Priors**: last 2 seasons pooled (matches the current board), or more seasons with recent ones weighted higher?
11. **Mobile**: should phase 1 cover the mobile redesign too, or desktop first?
12. **Neon allowance** (section 4, not caused by this feature): at the current rate the project ends December at ~109 of 100 free CU-hours, and compute would be suspended for the last days of the month. Do you want me to look into what keeps the database awake besides the injury poll, or will you move to a paid Neon plan? I've changed nothing.
