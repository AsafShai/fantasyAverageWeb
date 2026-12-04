# Shot quality & shooting regression: plan

Source analysis: the "NAW Shot Quality" artifact (method, K values, sources).
Mockups: Claude Design canvas "Shot quality & shooting regression · mockups"
(https://claude.ai/artifact/WuJqKTPbQhjU39jp12ej7E, private to you), and
in the repo at `/mockups/shot-quality` (set `VITE_FF_SHOT_QUALITY_MOCKUPS=true`;
static sample data, no API calls).

**Status: proposal. Nothing is wired, scheduled or deployed.** The only backend
change on this branch is a temporary probe (`GET /health?probe=shot_sources`)
for checking which sources Render can reach. It is not deployed.

---

## 1. Can we? Data sources, as seen from a cloud IP

Tested from this cloud container on Dec 4, 2026. Render is also a datacenter IP,
so I expect the same answers there. The probe confirms it once it is deployed.

| Source | What it gives | Result from the cloud | Verdict |
|---|---|---|---|
| `fs_player_games` (ESPN box scores, already in Neon) | FGM/FGA, 3PM/3PA, FTM/FTA per game, 2023-24 to now | Already synced nightly | **Yes.** Enough for regression, ROS projections and the K backtest. No new source needed. |
| PBP Stats `api.pbpstats.com/get-totals/nba`, `Type=Player`, one `TeamId` | Per player: 2P/3P makes and attempts, zones (rim, short mid, long mid, corner 3, above-the-break 3), `ShotQualityAvg` (expected eFG), `EfgPct`, FT | 200 OK. First call 15–50 s, repeat ~0.5 s (server-side cache). League-wide (no `TeamId`) → 502. `get-game-logs` → 502. | **Yes, per team.** 30 calls a night. No API key, no published rate limit. See open question 6. |
| stats.nba.com `/stats/*` API (`playerdashptshots`, `shotqualityleaders`, the JSON behind NBA.com *Inside the Game: Shot Difficulty*) | Closest defender, catch-and-shoot vs pull-up, contest-aware xFG% | Connection hangs until timeout | **No** (blocked for datacenter IPs). The probe checks this from Render. |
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
applies to it indirectly (open question 6). The site already uses one NBA.com
file, the player movement feed. That feed is transactions, not player
statistics, but it is NBA.com content.

**Partial stand-in for tracking (phase 2, no extra calls).** The PBP Stats row we'd
fetch anyway has assisted vs unassisted makes by zone (NAW: 93% of made threes
assisted, 60% of made twos), shots blocked by zone, and 3P% without heaves. That's
enough for a rough "self-created vs set up" read. It counts made shots only, not
attempts, so it's not catch-and-shoot vs pull-up.

**Probe** (`backend/app/services/shot_source_probe.py`): `GET /health?probe=shot_sources`
makes one request to each of the three candidates (PBP Stats for one team, and the
two stats.nba.com endpoints for one player). It reports status, size, rows, whether
the fields we'd store are there, and timing. The result is cached for 5 minutes and
only one probe runs at a time, so it never sends more than 3 requests per 5 minutes.
Nothing is stored. Delete it once the sources are decided. Deploying it to staging
is your call.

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
| 3 | **Player shot-quality card** (#1) | Medium | Partly. The projection, luck test and z change come from Neon; shot diet and shot-making need PBP Stats. | S without PBP (~1 d); +M with PBP (~3 d: sync, ID map, card section) | OK: 30 calls once a night, ~600 rows upserted, a few minutes of mostly waiting | **Phase 1** ships the card with the Neon parts. **Phase 2** adds the PBP diet/shot-making section once the probe and question 6 are settled. |
| 4 | Before/after-date split (#4) | Low | Yes (Neon) | S | Fine | **Don't build it separately.** The custom time frame and With/Without already cover most of it. If wanted, add a "since date" field to the card later. |
| 5 | Tracking context (#5) | Low–Med | **No.** The stats.nba.com API is blocked from the cloud. | — | — | **Drop** unless the Render probe surprises us. |

Why 1 before 3: the card *explains* a number. The projection *changes the
number you act on* (z-scores, rankings, trades), and it needs no new data.

What shot quality adds (phase 2) is confidence, not a different
number: when expected eFG holds steady and the drop is all shot-making (NAW: xeFG
56.1 → 56.3, shot-making +0.3 → −7.0), the projected rebound is more believable. When xeFG drops because
the shot diet changed, part of the drop is real. Fantasy scores FG%, not eFG%:
more threes raise eFG and *lower* FG%, so the FG% projection uses
FG%-unit expectations (2P%/3P% on this season's shot mix) and never raw
`ShotQualityAvg`.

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
for Dyson Daniels (5.8 → ~6.0) and +0.10 for Jalen Johnson, roughly a
twentieth of a z-score at a typical ~2 AST/g pool spread. Modelling it would need
who-passed-to-whom data that we don't have. Revisit in phase 2, when the
PBP Stats per-shooter assisted share is in Neon, if you want it.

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

### Phase 2: PBP Stats nightly layer (after the probe and question 6)

```sql
CREATE TABLE IF NOT EXISTS pbp_player_shooting (
    season          TEXT    NOT NULL,          -- '2026-27'
    nba_player_id   BIGINT  NOT NULL,
    nba_team_id     BIGINT  NOT NULL,          -- a traded player has one row per team
    espn_player_id  BIGINT,                    -- from nba_player_map; NULL if unmatched
    games           INT     NOT NULL,
    fg2m INT, fg2a INT, fg3m INT, fg3a INT, ftm INT, fta INT,
    rim_fgm INT, rim_fga INT, short_mid_fgm INT, short_mid_fga INT,
    long_mid_fgm INT, long_mid_fga INT, corner3_fgm INT, corner3_fga INT,
    arc3_fgm INT, arc3_fga INT,
    shot_quality_avg REAL,                     -- PBP expected eFG
    efg_pct          REAL,
    fetched_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (season, nba_player_id, nba_team_id)
);

CREATE TABLE IF NOT EXISTS nba_player_map (   -- NBA person id -> ESPN athlete id
    nba_player_id  BIGINT PRIMARY KEY,
    espn_player_id BIGINT NOT NULL,
    name           TEXT   NOT NULL,
    matched_by     TEXT   NOT NULL,            -- 'name+team' | 'name' | 'manual'
    updated_at     TIMESTAMPTZ NOT NULL
);
```

Latest snapshot only (one upsert a night). No history. The matching already exists
in `roster_stints/matching.py` (`match_players`, name + team). Phase 2
persists its output and adds a short manual-override list.

Job `pbp_shooting_scheduler`, the same custom asyncio pattern as the other
schedulers (the handoff says APScheduler; the code doesn't use it):
- flag `PBP_SHOOTING_SYNC_ENABLED`, **default false**, and also off whenever
  `JOBS_ENABLED=false` or `DB_READ_ONLY=true`;
- once a day at a quiet hour after the model nightly (e.g. 10:00 UTC), never per
  page view;
- 30 sequential team calls, 2 s apart, 75 s timeout, one retry on 502/timeout;
  worst case ~25 min of mostly waiting, little memory; one upsert transaction at the end;
- if fewer than 25 teams succeed, keep yesterday's rows and log it;
- last run summary in `/health?verbose=1`, like the nightly;
- doesn't touch the injury poll (separate task, I/O-bound, no shared lock).

Staging: leave the flag off until you say so. Test against a Neon branch, not
the staging database.

---

## 5. How? UI placement (see mockups)

- **Player page → Stats tab.** Fantasy Value card gets a *To date / Rest of
  season* switch (the other view shown as a marker, plus a Δ column). New **Shooting
  Outlook** card under it: a one-line summary, 3 tiles (FG%, 3P%, FT% with range), and the
  luck test. Phase 2 adds the shot quality ledger, the FG% drop split (diet vs
  accuracy) and zones.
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
3. Deploy the probe to staging (if you OK it) → decide on phase 2.
4. Phase 2 behind `PBP_SHOOTING_SYNC_ENABLED`, off by default everywhere.

---

## 7. Open questions

1. **"3RR scoring"**: what does it mean? I assumed standard 8-cat roto standings.
2. **Games cap**: per week or per season, and how many? It decides whether ROS value should use per-game rates (what I did) or total remaining games.
3. **Weights**: the board's "my weights" mode reads your saved Player Rankings weights (`fw:playerRankings.weights`, per browser). The mockup shows FG% ×1.5, FT% ×1.5, 3PM ×0.5 as placeholders. OK?
4. **Staging jobs**: the handoff says staging runs the nightly and injury write jobs. `config.py` says "Staging turns [JOBS_ENABLED] off so it never runs jobs against its database." Which is current? Phase 1 adds no job either way; phase 2 needs the answer.
5. **Probe**: OK to deploy `/health?probe=shot_sources` to staging to confirm reachability from Render?
6. **PBP Stats**: it's a free, one-person site with no API key or published limits, and it builds its numbers from NBA play-by-play (see NBA.com terms in section 1). OK to depend on it nightly? Do you want to contact its owner first, and how should the site credit it?
7. **Default view**: should the player page and rankings open on *To date* (as now) or *Rest of season*?
8. **Player Rankings**: should the regressed view be a separate switch (my suggestion) or a time-frame option next to the existing ones?
9. **PTS / AST**: should the regressed view also re-project PTS from the projected makes (the mockup does: NAW 20.3 → 21.9)? And do you want the small assist knock-on for passers (section 3), or leave AST as is (my suggestion)?
10. **Priors**: last 2 seasons pooled (matches the current board), or more seasons with recent ones weighted higher?
11. **Mobile**: should phase 1 cover the mobile redesign too, or desktop first?
