"""Surprises of the night: score one night's player-games and serve them.

Runs right after the nightly job has ingested a night (model_nightly_service),
and can backfill by hand: one ingested night, or every night this season the
nightly processed before the step existed (or failed on):

    uv run python -m app.services.surprise_service --date YYYY-MM-DD
    uv run python -m app.services.surprise_service --missing

Inputs are all in Postgres already: fs_player_games (the night's lines plus
every player's history, for the z-scores) and model_eval_results (the model's
expectation for the minutes he actually played). The maths lives in
model_stats_inference/serving/surprise.py; the thresholds that decide who is
worth mentioning are server settings (SURPRISE_* in app/config.py).
"""

from __future__ import annotations

import asyncio
import gc
import json
import logging
import time
from datetime import date, timezone

import math

import numpy as np
import polars as pl

import httpx

from app.config import settings
from app.exceptions import DataSourceError
from app.services import schedule_service
from app.services.data_provider import get_data_provider
from app.services.db_service import DBService
from app.utils import data_generation
from app.utils.constants import LINEUP_SLOT_MAP
from app.utils.frames import dicts_frame
from app.utils.memory import log_memory, release_memory
from app.utils.ssl_context import shared_ssl_context
from model_stats_inference.espn.teams import TEAM_ID_TO_ABBR
from model_stats_inference.serving import surprise

logger = logging.getLogger(__name__)

# The line stored and shown; turnovers play no part in the score and are left out.
_LINE_STATS = ["PTS", "REB", "AST", "FG3M", "STL", "BLK", "FGM", "FGA", "FTM", "FTA"]


NOT_STARTED_SLOTS = {"BE", "IR"}

# Read side, kept in memory between nightly runs: the nights list, the latest
# night and that night's response only change when the nightly writes (scored
# rows or a ledger row), which clears this, and those writes also bump
# data_generation.NIGHTLY. The expiry is the generations' safety cap, for
# writes from another process (a manual backfill from the command line).
_READ_CACHE_TTL_S = data_generation.MAX_AGE_S
_MISS = object()
_read_cache: dict = {"ts": None, "values": {}, "generation": None}
# Bumped on every clear so a read that started before a write never stores
# what it read.
_read_generation = 0


def clear_surprise_read_cache() -> None:
    global _read_generation
    _read_generation += 1
    _read_cache.update({"ts": None, "values": {}, "generation": None})


def _generation() -> tuple:
    """Taken before a read and checked before storing it: changed by a clear
    or by any write to the nightly tables."""
    return _read_generation, data_generation.current(data_generation.NIGHTLY)


def _cache_fresh() -> bool:
    ts = _read_cache["ts"]
    return (ts is not None and time.monotonic() - ts < _READ_CACHE_TTL_S
            and _read_cache["generation"] == _generation())


def _cache_get(key: str):
    return _read_cache["values"].get(key, _MISS) if _cache_fresh() else _MISS


def _cache_put(key: str, value, generation: tuple) -> None:
    if generation != _generation():
        return
    if not _cache_fresh():
        _read_cache.update({"ts": time.monotonic(), "values": {}, "generation": generation})
    _read_cache["values"][key] = value


_roster_client: httpx.AsyncClient | None = None


def _roster_http() -> httpx.AsyncClient:
    """One client for every roster read: a game log asks for a night per game,
    and a new client per request rebuilt the TLS context (CPU-heavy) and paid a
    fresh handshake each time."""
    global _roster_client
    if _roster_client is None:
        _roster_client = httpx.AsyncClient(timeout=20.0, verify=shared_ssl_context())
    return _roster_client


async def season_first_day() -> date:
    """The day of scoring period 1."""
    return await schedule_service.get_season_start_date() or settings.season_start


async def fantasy_roster_for(game_date: date) -> dict[int, dict]:
    """{espn_player_id: {team_id, slot}} for the league's rosters on that night,
    from one ESPN request for that scoring period (period 1 = the season's first
    day). Only the few fields the row needs are kept. {} when the night is
    before the season or ESPN is unavailable: the rows then just carry no
    fantasy context.

    view=mMatchup, not mRoster: both carry teams[].roster.entries for the
    period with the same player ids and lineup slots, but mRoster attaches each
    player's full card (season stats, outlook, ranks): ~2 MB per night against
    ~250 kB."""
    period = (game_date - await season_first_day()).days + 1
    if period < 1:
        return {}
    url = (
        f"https://lm-api-reads.fantasy.espn.com/apis/v3/games/fba/seasons/{settings.season_id}"
        f"/segments/0/leagues/{settings.league_id}"
    )
    try:
        resp = await _roster_http().get(url, params=[("view", "mMatchup"), ("scoringPeriodId", str(period))])
        resp.raise_for_status()
        payload = resp.json()
    except Exception as e:
        logger.warning(f"Fantasy rosters for {game_date} (period {period}) unavailable: {type(e).__name__}: {e}")
        return {}
    if isinstance(payload, list):
        payload = payload[0] if payload else {}
    out = _parse_roster(payload)
    logger.info(
        f"Fantasy rosters for {game_date}: season {settings.season_id} period {period}, "
        f"{len(out)} rostered players"
    )
    return out


def _parse_roster(payload: dict) -> dict[int, dict]:
    # A team id means a different team in another season (ESPN reuses them), so
    # a payload for any season but ours must not tag the rows.
    if payload.get("seasonId") != settings.season_id:
        logger.warning(f"Fantasy rosters: got season {payload.get('seasonId')}, expected {settings.season_id}")
        return {}
    out: dict[int, dict] = {}
    # One dict per (team, slot), shared by its players: a season of nights is
    # kept in memory. Readers never change them.
    owners: dict[tuple, dict] = {}
    for team in payload.get("teams", []):
        for entry in (team.get("roster") or {}).get("entries", []):
            pid = entry.get("playerId")
            if pid is not None:
                owner = (team.get("id"), LINEUP_SLOT_MAP.get(entry.get("lineupSlotId")))
                out[int(pid)] = owners.setdefault(owner, {"team_id": owner[0], "slot": owner[1]})
    return out


def _verdict(score: float) -> str:
    if np.isnan(score):
        return ""
    if score >= settings.surprise_good_threshold:
        return "good"
    if score <= -settings.surprise_bad_threshold:
        return "bad"
    return ""


def _missing(v) -> bool:
    return v is None or (isinstance(v, float) and math.isnan(v))


def score_night(
    history: pl.DataFrame, night_info: pl.DataFrame | None, evals: pl.DataFrame, game_date: date, calibration: dict
) -> pl.DataFrame:
    """Pure scoring of one night. ``history`` holds every played row up to and
    including the night, numeric columns only (uppercase, as
    fs_records_to_frame returns); ``night_info`` the night's rows' display
    fields (PLAYER_NAME, TEAM_ID, MATCHUP), which may already sit in
    ``history``; ``evals`` the night's model_eval_results rows (lowercase)."""
    on_night = history["GAME_DATE"].cast(pl.Date) == game_date
    night_ids = history.filter(on_night)["PLAYER_ID"].unique(maintain_order=True)
    in_night = history["PLAYER_ID"].is_in(night_ids.to_list())
    rows = history.filter(in_night)
    # Night-only z-scores: the same numbers compute_zscores gives at the last
    # row, without walking every row of the history (memory and time).
    z = surprise.night_zscores(rows, game_date)
    night = history.filter(on_night & in_night).join(
        z, on=["PLAYER_ID", "GAME_ID"], how="left", maintain_order="left", suffix="_z")
    if night_info is not None and not night_info.is_empty():
        info = night_info.select("PLAYER_ID", "GAME_ID", "PLAYER_NAME", "TEAM_ID", "MATCHUP").with_columns(
            pl.col("GAME_ID").cast(pl.String))
        night = night.with_columns(pl.col("GAME_ID").cast(pl.String))
        night = night.drop([c for c in ("PLAYER_NAME", "TEAM_ID", "MATCHUP") if c in night.columns])
        night = night.join(info, on=["PLAYER_ID", "GAME_ID"], how="left", maintain_order="left")
    for col, default in (("PLAYER_NAME", ""), ("TEAM_ID", -1), ("MATCHUP", "")):
        if col not in night.columns:
            night = night.with_columns(pl.lit(default).alias(col))

    if not evals.is_empty():
        ev = evals.rename({c: c.upper() for c in evals.columns})
        ev = ev.filter(pl.col("ELIGIBLE").cast(pl.Boolean))
        pred_cols = [f"PRED_{s}" for s in surprise.ERR_TARGETS]
        ev = ev.select(["PLAYER_ID", "GAME_ID", "OPPONENT_TEAM_ID", "IS_HOME"] + pred_cols)
        ev = ev.with_columns(pl.col("GAME_ID").cast(pl.String),
                             *[pl.col(c).cast(pl.Float64).fill_null(float("nan")) for c in pred_cols])
        night = night.with_columns(pl.col("GAME_ID").cast(pl.String))
        night = night.join(ev, on=["PLAYER_ID", "GAME_ID"], how="left", maintain_order="left")
    for s in surprise.ERR_TARGETS:
        if f"PRED_{s}" not in night.columns:
            night = night.with_columns(pl.lit(float("nan")).alias(f"PRED_{s}"))
    night = surprise.add_errors(night)

    scores = surprise.score_frame(night, calibration)
    night = pl.concat([night, scores], how="horizontal")
    night = night.with_columns(pl.Series("REASONS", surprise.reasons_for(night, scores, calibration),
                                         dtype=pl.Object))
    mins = night["MIN"].cast(pl.Float64).fill_null(float("nan")).to_numpy()
    if (~np.isnan(mins)).any():
        night = night.filter(pl.Series(mins >= settings.surprise_min_minutes))
    return night


def _opponent(row: dict) -> tuple[int, bool]:
    """Opponent team id and home flag: from the eval row when it exists, else
    parsed from the ESPN matchup string ('BOS vs NYK' / 'BOS @ NYK')."""
    opp = row.get("OPPONENT_TEAM_ID")
    is_home = row.get("IS_HOME")
    matchup = str(row.get("MATCHUP", ""))
    if _missing(is_home):
        is_home = " vs" in matchup
    if _missing(opp):
        abbr = matchup.replace("@", " ").replace("vs", " ").split()
        from model_stats_inference.espn.teams import team_id_for_abbr
        opp = team_id_for_abbr(abbr[-1]) if abbr else None
        opp = -1 if opp is None else opp
    return int(opp), bool(is_home)


def _to_tuple(row: dict, game_date: date, roster: dict[int, dict] | None = None) -> tuple:
    opp, is_home = _opponent(row)
    score = float(row["SCORE"]) if not _missing(row["SCORE"]) else float("nan")
    owner = (roster or {}).get(int(row["PLAYER_ID"]))
    return (
        str(row["GAME_ID"]), int(row["PLAYER_ID"]), game_date, str(row.get("PLAYER_NAME", "")),
        int(row["TEAM_ID"]), opp, is_home, float(row["MIN"]),
        *[float(row[s]) for s in _LINE_STATS],
        None if _missing(row["METRIC_Z"]) else float(row["METRIC_Z"]),
        None if _missing(row["METRIC_ERR"]) else float(row["METRIC_ERR"]),
        None if np.isnan(score) else score,
        bool(row["HAS_ESTIMATE"]),
        _verdict(score),
        row["REASONS"],
        settings.season_id,
        owner["team_id"] if owner else None,
        owner["slot"] if owner else None,
    )


class SurpriseService:
    def __init__(self, db: DBService | None = None) -> None:
        # The nightly passes its own DBService so a test's fake DB stays in charge.
        self._db = db if db is not None else DBService()
        self._calibration: dict | None = None

    @property
    def calibration(self) -> dict:
        if self._calibration is None:
            self._calibration = surprise.load_calibration()
        return self._calibration

    async def compute_and_store(
        self, game_date: date, require_roster: bool = False, players: list[int] | None = None
    ) -> str:
        """Score an ingested night and upsert model_surprise_results.

        Logs one line per stage (inputs read, scored, rosters, written, done)
        so each morning's log says how far the step got and with what: a run
        that stops without its "done" line stopped at the stage after the last
        one logged.

        ``require_roster`` (the rescore) stores nothing when ESPN's rosters are
        unavailable, so a night that already has rows keeps its fantasy owners
        rather than being rewritten without them.

        ``players`` (the correction sweep) scores only those players and leaves
        every other stored row of the night alone. A score depends on the
        player's own games and the fixed calibration, never on the rest of the
        night, so it is the one the whole night would give him. One of them
        with no line to score any more loses his stored row."""
        db = self._db
        started = time.monotonic()
        log_memory(f"surprises {game_date}: start", logger)
        logger.info(f"Surprises {game_date}: start (thresholds good {settings.surprise_good_threshold}, "
                    f"bad {settings.surprise_bad_threshold}, min minutes {settings.surprise_min_minutes})")
        history, night_info, evals = await asyncio.gather(
            db.get_fs_player_rows_through(game_date, players),
            db.get_fs_night_rows(game_date),
            db.get_model_eval_for_date(game_date),
        )
        if history is None:
            logger.error(f"Surprises {game_date}: the box scores could not be read; the stored rows are kept")
            return "read_failed"
        night_rows = (
            history.filter(history["GAME_DATE"].cast(pl.Date) == game_date) if not history.is_empty() else history
        )
        n_games = int(night_info["GAME_ID"].n_unique()) if not night_info.is_empty() else 0
        n_eligible = sum(1 for e in evals if e.get("eligible"))
        logger.info(
            f"Surprises {game_date}: inputs read: {n_games} games, {len(night_info)} night rows, "
            f"{len(night_rows)} played rows of {night_rows['PLAYER_ID'].n_unique() if len(night_rows) else 0} players, "
            f"{len(history)} history rows, {len(evals)} model estimates ({n_eligible} eligible)"
        )
        if players is not None and night_rows.is_empty():
            # Read fine, and none of them played (a line corrected to 0 minutes).
            return await self._store(game_date, [], players, started)
        if history.is_empty() or night_rows.is_empty():
            # The readers return an empty frame on a DB error too (and log it
            # there): an empty night right after the nightly wrote it is an error.
            logger.error(
                f"Surprises {game_date}: no played rows for that night "
                f"(history rows {len(history)}, night rows {len(night_info)}); nothing scored"
            )
            return "no_rows"
        if not evals:
            logger.warning(f"Surprises {game_date}: no model estimates for that night; every row is scored on history only")
        evals_df = dicts_frame([dict(e) for e in evals])
        night = await asyncio.to_thread(score_night, history, night_info, evals_df, game_date, self.calibration)
        names_missing = night_info.is_empty()
        del history, night_info, evals, evals_df, night_rows   # the step runs after the feature-store build; keep its peak low
        gc.collect()
        score_arr = night["SCORE"].to_numpy()
        n_scored = int((~np.isnan(score_arr)).sum())
        n_estimate = int(night["HAS_ESTIMATE"].sum())
        n_good = int((score_arr >= settings.surprise_good_threshold).sum())
        n_bad = int((score_arr <= -settings.surprise_bad_threshold).sum())
        log_memory(f"surprises {game_date}: scored", logger)
        logger.info(
            f"Surprises {game_date}: scored {len(night)} players with {settings.surprise_min_minutes}+ minutes: "
            f"{n_scored} with a score ({n_estimate} with a model estimate, {n_scored - n_estimate} on history only), "
            f"{len(night) - n_scored} without; {n_good} booms, {n_bad} busts"
        )
        roster = await fantasy_roster_for(game_date)
        if require_roster and not roster:
            logger.error(f"Surprises {game_date}: fantasy rosters unavailable; the stored rows are kept, run it again")
            return "roster_unavailable"
        if require_roster and names_missing:
            # A rescore rewrites stored rows: this would blank their names, teams and matchups.
            logger.error(f"Surprises {game_date}: the night's names could not be read; the stored rows are kept")
            return "read_failed"
        rows = [_to_tuple(r, game_date, roster) for r in night.iter_rows(named=True)]
        if not rows and players is None:
            # Nothing to store, so the night stays without rows: not a success.
            logger.error(f"Surprises {game_date}: no player passed the minutes floor; nothing stored")
            return "no_players"
        n_rostered = sum(1 for pid in night["PLAYER_ID"].to_list() if int(pid) in roster)
        logger.info(f"Surprises {game_date}: writing {len(rows)} rows ({n_rostered} on a fantasy roster)")
        return await self._store(game_date, rows, players, started, f", {n_good} booms, {n_bad} busts")

    async def _store(
        self, game_date: date, rows: list[tuple], players: list[int] | None, started: float, summary: str = ""
    ) -> str:
        written = await self._db.insert_model_surprise_rows(rows, night=game_date, players=players)
        clear_surprise_read_cache()
        elapsed = time.monotonic() - started
        if not written:
            logger.error(f"Surprises {game_date}: writing {len(rows)} rows failed after {elapsed:.1f}s; nothing stored")
            return "db_write_failed"
        log_memory(f"surprises {game_date}: done", logger)
        logger.info(f"Surprises {game_date}: done in {elapsed:.1f}s: {len(rows)} players stored{summary}")
        return "processed"

    async def backfill_missing(self, since: date | None = None) -> dict[date, str]:
        """Score every night the nightly ingested (processed, or recorded as
        store_already_ingested after a crash) that has no surprise rows yet,
        from ``since`` (default: the season start), oldest first; one status
        per night. Nothing is rescored, so it is safe to run any time."""
        if since is None:
            since = await schedule_service.get_season_start_date() or settings.season_start
        nights = await self._db.get_unscored_processed_nights(since)
        if not nights:
            logger.info(f"Surprises backfill: every ingested night since {since} is scored")
            return {}
        logger.info(f"Surprises backfill: {len(nights)} nights to score, {nights[0]} .. {nights[-1]}")
        results: dict[date, str] = {}
        for night in nights:
            try:
                results[night] = await self.compute_and_store(night)
            except Exception as e:
                logger.error(f"Surprises backfill {night}: {type(e).__name__}: {e}", exc_info=True)
                results[night] = "failed"
            # One night's frames are gone before the next one loads.
            release_memory(f"surprises backfill {night}: {results[night]}", logger)
        return results

    async def rescore(self, since: date | None = None) -> dict[date, str]:
        """Score again every night that already has surprise rows, from
        ``since`` (default: the season start), oldest first, replacing them:
        the one-off after the score's math, weights or calibration changed, so
        every stored night reads by the same score. One status per night."""
        if since is None:
            since = await schedule_service.get_season_start_date() or settings.season_start
        nights = [d for d in await self._db.get_surprise_dates() if d >= since]
        nights.sort()
        if not nights:
            logger.info(f"Surprises rescore: no stored night since {since}")
            return {}
        logger.info(f"Surprises rescore: {len(nights)} stored nights, {nights[0]} .. {nights[-1]}")
        results: dict[date, str] = {}
        for night in nights:
            try:
                results[night] = await self.compute_and_store(night, require_roster=True)
            except Exception as e:
                logger.error(f"Surprises rescore {night}: {type(e).__name__}: {e}", exc_info=True)
                results[night] = "failed"
            release_memory(f"surprises rescore {night}: {results[night]}", logger)
        return results

    # --- read side ------------------------------------------------------------

    async def dates(self) -> list[str]:
        cached = _cache_get("dates")
        if cached is not _MISS:
            return list(cached)
        generation = _generation()
        dates = [d.isoformat() for d in await self._db.get_surprise_dates()]
        if dates:   # empty is also what a failed read returns
            _cache_put("dates", dates, generation)
        return list(dates)

    async def latest_date(self) -> date | None:
        cached = _cache_get("latest")
        if cached is not _MISS:
            return cached
        generation = _generation()
        latest = await self._db.get_latest_surprise_date()
        if latest is not None:   # None is also what a failed read returns
            _cache_put("latest", latest, generation)
        return latest

    async def night(self, game_date: date) -> dict | None:
        """One night's response. Only the latest night is kept in memory: it is
        what the page opens on, and older nights are rarely revisited."""
        cached = _cache_get("night")
        if cached is not _MISS and cached[0] == game_date:
            return cached[1]
        generation = _generation()
        result = await self._build_night(game_date)
        if result is not None and _cache_get("latest") == game_date:
            _cache_put("night", (game_date, result), generation)
        return result

    async def _build_night(self, game_date: date) -> dict | None:
        rows = await self._db.get_surprises_for_date(game_date)
        if not rows:
            return None
        # Every scored row goes out, split by sign: the page filters with its own
        # sliders, starting from the server thresholds (the verdict on each row).
        scored = [r for r in rows if r["score"] is not None]
        abbrevs, names = await self._team_abbrevs(), await self._team_names()
        good = [self._row_out(r, abbrevs, names) for r in scored if r["score"] >= 0]
        bad = [self._row_out(r, abbrevs, names) for r in scored if r["score"] < 0]
        bad.sort(key=lambda r: r["score"])
        computed = max(r["updated_at"] for r in rows)
        # The nightly's newest ledger row, so the page can tell "no games last
        # night" (the ledger says no_games for a newer date) from "the night
        # hasn't been scored yet", without looking at the viewer's clock.
        run = await self._db.get_latest_model_nightly_run()
        latest_run = (
            {"game_date": run["game_date"].isoformat(), "status": run["status"]} if run else None
        )
        return {
            "latest_run": latest_run,
            "game_date": game_date.isoformat(),
            "games": len({r["game_id"] for r in rows}),
            "players_played": len(rows),
            "players_scored": sum(1 for r in rows if r["score"] is not None),
            "players_with_estimate": sum(1 for r in rows if r["has_estimate"]),
            "thresholds": {
                "good": settings.surprise_good_threshold,
                "bad": settings.surprise_bad_threshold,
            },
            "good": good,
            "bad": bad,
            "computed_at": (computed if computed.tzinfo else computed.replace(tzinfo=timezone.utc)).isoformat(),
        }

    async def period(self, start: date, end: date, min_score: float) -> dict | None:
        """The booms and busts of a range of nights, on the same score bar as a
        single night: every player-night at least ``min_score`` from 0 (the
        sliders' lowest point), one row per player-night; the page filters
        with its sliders, starting from the server thresholds."""
        summary, rows = await self._db.get_surprise_period(start, end, min_score)
        if summary is None:
            return None
        abbrevs, names = await self._team_abbrevs(), await self._team_names()
        good = [self._row_out(r, abbrevs, names) for r in rows if r["score"] > 0]
        bad = sorted((self._row_out(r, abbrevs, names) for r in rows if r["score"] < 0), key=lambda r: r["score"])
        computed = summary["computed_at"]
        return {
            "start": start.isoformat(),
            "end": end.isoformat(),
            "nights": summary["nights"],
            "games": summary["games"],
            "players_played": summary["players_played"],
            "players_scored": summary["players_scored"],
            "players_with_estimate": summary["players_with_estimate"],
            "min_score": min_score,
            "thresholds": {
                "good": settings.surprise_good_threshold,
                "bad": settings.surprise_bad_threshold,
            },
            "good": good,
            "bad": bad,
            "computed_at": (computed if computed.tzinfo else computed.replace(tzinfo=timezone.utc)).isoformat(),
        }

    @staticmethod
    async def _team_names() -> dict[int, str]:
        """Current season's fantasy team id -> full name ("Trust the process"),
        from the same cached standings as the codes, so a team that renames
        itself shows its new name. Best effort: the code when it fails."""
        try:
            return {int(t["team_id"]): t["team_name"] for t in await get_data_provider().get_team_names()}
        except DataSourceError:
            return {}

    @staticmethod
    async def _team_abbrevs() -> dict[int, str]:
        try:
            return await get_data_provider().get_team_abbrevs()
        except DataSourceError:
            return {}

    @staticmethod
    def _row_out(r: dict, abbrevs: dict[int, str], names: dict[int, str] | None = None) -> dict:
        reasons = r["reasons"]
        if isinstance(reasons, str):
            reasons = json.loads(reasons)
        # Rows scored under another season carry that season's team ids, which
        # name different teams now: show them without fantasy context.
        current = r.get("season_id") == settings.season_id
        team_id = r.get("fantasy_team_id") if current else None
        slot = r.get("lineup_slot") if current else None
        return {
            "game_date": r["game_date"].isoformat(),
            "player_id": r["player_id"],
            "player_name": r["player_name"],
            "team_abbr": TEAM_ID_TO_ABBR.get(r["team_id"], str(r["team_id"])),
            "opponent_abbr": TEAM_ID_TO_ABBR.get(r["opponent_team_id"], "?"),
            "is_home": r["is_home"],
            "minutes": r["minutes"],
            **{s.lower(): r[s.lower()] for s in _LINE_STATS},
            "score": r["score"],
            "metric_z": r["metric_z"],
            "metric_err": r["metric_err"],
            "has_estimate": r["has_estimate"],
            "verdict": r["verdict"],
            "reasons": reasons,
            # fantasy context that night: None = free agent
            "fantasy_team_id": team_id,
            "fantasy_team": abbrevs.get(team_id, str(team_id)) if team_id is not None else None,
            # The team's current full name, by the same season-scoped id.
            "fantasy_team_name": ((names or {}).get(team_id) or abbrevs.get(team_id, str(team_id))) if team_id is not None else None,
            "lineup_slot": slot,
            "started": (slot not in NOT_STARTED_SLOTS) if slot else None,
        }


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description="Score ingested nights' surprises")
    which = parser.add_mutually_exclusive_group(required=True)
    which.add_argument("--date", help="YYYY-MM-DD of an ingested night")
    which.add_argument("--missing", action="store_true",
                       help="every processed night this season without surprise rows")
    which.add_argument("--rescore", action="store_true",
                       help="score again every stored night this season (or since --since), "
                            "replacing its rows: after the score's math or calibration changed")
    parser.add_argument("--since", help="YYYY-MM-DD, with --rescore: the first night to score again")
    args = parser.parse_args()
    if args.since and not args.rescore:
        parser.error("--since goes with --rescore")

    async def _main() -> str:
        try:
            svc = SurpriseService()
            if args.rescore:
                since = date.fromisoformat(args.since) if args.since else None
                done = await svc.rescore(since)
                return "\n".join(f"{d}: {status}" for d, status in done.items()) or "nothing to rescore"
            if args.missing:
                done = await svc.backfill_missing()
                return "\n".join(f"{d}: {status}" for d, status in done.items()) or "nothing to score"
            return await svc.compute_and_store(date.fromisoformat(args.date))
        finally:
            await DBService().close()

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")
    print(asyncio.run(_main()))
