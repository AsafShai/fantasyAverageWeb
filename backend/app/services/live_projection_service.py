"""Live per-player next-game projections, served from the resident nightly
feature store (never the historical replay store used by the Simulation page).

Shared by two callers: matchups.py (batch, one predict_many() call for every
player with a game today) and the /projections/predict route (single player,
custom minutes from the UI slider).
"""

from __future__ import annotations

import asyncio
import time
from dataclasses import dataclass
from datetime import date, datetime, timedelta
import logging
from zoneinfo import ZoneInfo

import numpy as np
import polars as pl

from app.services.db_service import DBService
from app.services.model_nightly_service import ModelNightlyService
from app.services.nba_matchup_service import GameInfo
from app.services.player_box_store import current_season
from app.utils.name_matching import normalize_player_name
from app.utils.team_abbr_map import team_id_for_abbr
from app.utils.log_once import warn_on_change
from model_stats_inference.serving.feature_store import FeatureStore
from model_stats_inference.serving.inference import LiveInference, PredictionRequest, _as_date
from model_stats_inference.serving.minutes import (
    ABSENCE_FEATURES, MIN_GAMES, MODEL_PATH, SEASON_WEIGHT, SIGNIFICANT, MinutesModel, MinutesState,
)

logger = logging.getLogger(__name__)

# A prediction older than this many days since the player's last tracked game
# is flagged amber — the live store has no raw rows (only vectors), so this
# is a coarser proxy for "thin recent form" than Simulation's window-count check.
_STALE_DAYS = 10

# project_today's model batch is most of a slate rebuild (~270ms CPU for a
# 58-player slate, ~1.8s at 0.15 CPU), yet its inputs only move on a nightly
# store refresh, a date change or a roster change. Its output is kept per
# distinct request list (~1.3 KB a player, ~0.45 MB for a full slate): two
# entries cover the default view plus one date picked in the slate picker.
_SLATE_PROJECTIONS_MAX = 2

# Box scores the minutes model replays: this season, and enough of the last
# for a player's ten latest games on opening night.
_MINUTES_HISTORY_DAYS = 400
# After a failed load (database down at warm-up) it is tried again this often,
# so one blip does not leave the defaults on 60/40 until the next nightly.
_MINUTES_RETRY_S = 600
@dataclass(slots=True)
class _Minutes:
    """The default-minutes model and the box-score state it reads (~0.3 MB)."""
    model: MinutesModel
    state: MinutesState


def _games_played(row: dict) -> float:
    try:
        return float(row.get('GP') or 0)
    except (TypeError, ValueError):
        return 0.0


class LiveProjectionService:
    """Singleton: holds one warm LiveInference (models loaded once) built from
    ModelNightlyService's resident store, plus a player-name index rebuilt only
    when the underlying store object changes (i.e. after a nightly refresh)."""

    _instance = None
    _inference: LiveInference | None
    _store_ref: FeatureStore | None
    _name_index: dict[str, int]
    _minutes: _Minutes | None
    _minutes_tried_at: float
    _slate_projections: dict[tuple, dict[str, dict]]
    _lock: asyncio.Lock

    def __new__(cls):
        if cls._instance is None:
            cls._instance = super().__new__(cls)
            cls._instance._inference = None
            cls._instance._store_ref = None
            cls._instance._name_index = {}
            cls._instance._minutes = None
            cls._instance._minutes_tried_at = 0.0
            cls._instance._slate_projections = {}
            cls._instance._lock = asyncio.Lock()
        return cls._instance

    async def _ensure_inference(self) -> LiveInference | None:
        store = await ModelNightlyService().get_inference_store()
        if store is None:
            return None
        if self._inference is not None and self._store_ref is store:
            if self._minutes is None and time.monotonic() - self._minutes_tried_at > _MINUTES_RETRY_S:
                self._minutes_tried_at = time.monotonic()
                self._minutes = await _load_minutes()
            return self._inference
        async with self._lock:
            if self._inference is not None and self._store_ref is store:
                return self._inference
            self._inference = await asyncio.to_thread(LiveInference, store)
            self._minutes_tried_at = time.monotonic()
            self._minutes = await _load_minutes()
            self._store_ref = store
            self._name_index = _build_name_index(store)
            self._slate_projections = {}
            return self._inference

    async def warm(self) -> None:
        """Load the models now instead of on the first projection request. At
        0.15 CPU the sklearn import + unpickling adds ~6s to whichever request
        pays for it. A failure here resurfaces on that request instead."""
        try:
            await self._ensure_inference()
        except Exception as e:
            logger.warning(f"Projection model warm-up failed: {type(e).__name__}: {e}")

    async def has_minutes_model(self) -> bool:
        """The default minutes come from the minutes model (not the plain 60/40)."""
        return await self._ensure_inference() is not None and self._minutes is not None

    async def project_today(
        self, players_df: pl.DataFrame, games_today: dict[str, GameInfo],
        out_names: frozenset[str] | None = frozenset(), *, cache: bool = True,
    ) -> dict[str, dict]:
        """player_name -> {default_minutes, base_minutes, significant, counted_out,
        out_teammates, status, reason, stats|None} for every player with a game
        today who resolves in the live store. ``out_names`` (normalized) are the
        players taken as not playing: they get 0 minutes and their teammates'
        defaults move (injury_service.counted_out). None: who is out is not known,
        so every default is the plain 60/40. ``cache=False`` for a what-if that must not push the real
        slate out of the cache."""
        inference = await self._ensure_inference()
        if inference is None or not games_today:
            return {}

        reqs: list[PredictionRequest] = []
        meta: list[tuple[str, int, dict]] = []
        unmatched: list[str] = []
        today = _today()
        rows = players_df.to_dicts()
        defaults, absence = self._slate_minutes(inference.store, rows, games_today, out_names, today)
        for row in rows:
            name = str(row.get('Name', ''))
            info = games_today.get(str(row.get('Pro Team', '')))
            if info is None:
                continue
            pid = self._name_index.get(normalize_player_name(name))
            if pid is None:
                # No game this season and no history is expected (rookies yet
                # to debut, retired players ESPN still lists); a player who has
                # played and is missing is a name-join gap worth a warning.
                if _games_played(row) > 0:
                    unmatched.append(name)
                continue
            opp_id = _opponent_team_id(info.opponent)
            if opp_id is None:
                continue
            default = defaults[pid]
            reqs.append(PredictionRequest(
                player_id=pid, opponent_team_id=opp_id, is_home=info.is_home,
                game_date=today, minutes=default['default_minutes'], absence=absence.get(pid),
            ))
            meta.append((name, pid, default))

        if unmatched:
            warn_on_change(
                logger, f"live-projection-unmatched:{today}", unmatched,
                f"No feature-store match for {len(unmatched)} player(s) with a game today, "
                f"skipped: {', '.join(unmatched[:20])}"
                + (f" (+{len(unmatched) - 20} more)" if len(unmatched) > 20 else ""),
            )
        if not reqs:
            return {}

        # Same store, same date and the same requests predict the same lines.
        # A store refresh rebuilds the inference and empties this cache.
        key = (id(inference.store), today, tuple(
            (name, r.player_id, r.opponent_team_id, r.is_home, r.minutes, d['counted_out'], tuple(d['out_teammates']))
            for (name, _, d), r in zip(meta, reqs)
        ))
        cached = self._slate_projections.get(key)
        if cached is not None:
            return cached

        results, errors = await asyncio.to_thread(inference.predict_many, reqs)
        out: dict[str, dict] = {}
        for (name, pid, default), res, err in zip(meta, results, errors):
            out[name] = {**default, **_to_projection(inference.store, pid, today, res, err)}
        if cache and inference is self._inference:
            if len(self._slate_projections) >= _SLATE_PROJECTIONS_MAX:
                self._slate_projections.pop(next(iter(self._slate_projections)))
            self._slate_projections[key] = out
        return out

    def _slate_minutes(
        self, store: FeatureStore, rows: list[dict], games_today: dict[str, GameInfo],
        out_names: frozenset[str] | None, today: date,
    ) -> tuple[dict[int, dict], dict[int, dict[str, float]]]:
        """player id -> his default minutes tonight and what moved them, and
        player id -> what the stat models are told about his teammates out
        (minutes.ABSENCE_FEATURES). Without the minutes model every default is
        the plain 60/40 and nobody is out; the same when ``out_names`` is None
        (who is out is not known)."""
        rosters: dict[str, dict[int, str]] = {}
        for row in rows:
            team, name = str(row.get('Pro Team', '')), str(row.get('Name', ''))
            pid = self._name_index.get(normalize_player_name(name))
            if pid is not None and team in games_today:
                rosters.setdefault(team, {})[pid] = name
        minutes = self._minutes
        season = current_season()
        defaults: dict[int, dict] = {}
        absence: dict[int, dict[str, float]] = {}
        for team, names in rosters.items():
            base = {pid: _default_minutes(store, pid) for pid in names}
            team_id = team_id_for_abbr(team)
            if minutes is None or team_id is None or out_names is None:
                # Who is out is not known: the stat models are not told either.
                defaults.update((pid, _plain_default(base[pid])) for pid in names)
                continue
            out = {pid for pid, name in names.items() if normalize_player_name(name) in out_names}
            night = minutes.state.night(
                team_id, [pid for pid in names if pid not in out], list(out), today, games_today[team].is_home, season,
            )
            predicted = dict(zip(night.player_ids, minutes.model.predict(night.features)))
            absence.update(_absence(night))
            # The significant teammates taken as out, biggest first: why a default moved.
            moved_by = sorted(night.out, key=lambda p: -night.out[p])
            # Out, but no game for this team yet: night left them out of the picture.
            unseen = out - minutes.state.members(team_id)
            for pid in names:
                value = predicted.get(pid)
                # The model was fitted on players with MIN_GAMES on record; fewer keep the plain default.
                trusted = value is not None and np.isfinite(value) and minutes.state.games(pid) >= MIN_GAMES
                defaults[pid] = {
                    'default_minutes': 0.0 if pid in out else float(round(value, 1)) if trusted else base[pid],
                    'base_minutes': base[pid],
                    # An out player who has not played for this team yet moves nobody's
                    # minutes (night drops him), but he is still listed as significant.
                    'significant': pid in night.significant or pid in night.out
                    or (pid in out and minutes.state.default(pid) >= SIGNIFICANT),
                    'counted_out': pid in out,
                    'out_teammates': [names[p] for p in moved_by if p != pid],
                    'out_unseen': sorted(names[p] for p in unseen if p != pid),
                    'out_known': True,
                }
        return defaults, absence

    async def project_next_game(
        self, player_name: str, opponent: str, is_home: bool, minutes: float | None = None,
        *, team: str | None = None, players_df: pl.DataFrame | None = None, out_names: frozenset[str] | None = frozenset(),
    ) -> dict | None:
        """Single player, full projection envelope (default_minutes + status +
        stats) — the player-page card, which has no batch slate to read from.
        With ``team`` (his NBA team, as the players frame spells it) and
        ``players_df`` the default minutes are the Projections page's: the
        team's roster and ``out_names`` (normalized) tell who is out."""
        inference = await self._ensure_inference()
        if inference is None:
            return None
        pid = self._name_index.get(normalize_player_name(player_name))
        if pid is None:
            logger.warning(f"No feature-store match for '{player_name}' - next-game projection skipped")
            return None
        opp_id = _opponent_team_id(opponent)
        if opp_id is None:
            return None
        today = _today()
        default, absence = None, None
        if team is not None and players_df is not None:
            roster = players_df.filter(pl.col('Pro Team') == team).to_dicts()
            game = GameInfo(opponent=opponent, is_home=is_home)
            defaults, absences = self._slate_minutes(inference.store, roster, {team: game}, out_names, today)
            default, absence = defaults.get(pid), absences.get(pid)
        if default is None:
            default = _plain_default(_default_minutes(inference.store, pid))
        req = PredictionRequest(
            player_id=pid, opponent_team_id=opp_id, is_home=is_home,
            game_date=today, minutes=default['default_minutes'] if minutes is None else minutes, absence=absence,
        )
        results, errors = await asyncio.to_thread(inference.predict_many, [req])
        return {**default, **_to_projection(inference.store, pid, today, results[0], errors[0])}

    async def project_one(
        self, player_name: str, opponent: str, is_home: bool, minutes: float,
        *, team: str | None = None, players_df: pl.DataFrame | None = None, out_names: frozenset[str] | None = None,
    ) -> dict | None:
        """Single re-predicted stat line at custom minutes (slider). With
        ``team``, its roster (``players_df``) and the teammates taken as out
        (``out_names``, normalized), the line is told who is out as the slate's
        own line was: the two agree at the same minutes."""
        inference = await self._ensure_inference()
        if inference is None:
            return None
        pid = self._name_index.get(normalize_player_name(player_name))
        if pid is None:
            logger.warning(f"No feature-store match for '{player_name}' - projection request skipped")
            return None
        opp_id = _opponent_team_id(opponent)
        if opp_id is None:
            return None
        today, absence = _today(), None
        if team is not None and players_df is not None and out_names is not None:
            roster = players_df.filter(pl.col('Pro Team') == team).to_dicts()
            game = GameInfo(opponent=opponent, is_home=is_home)
            absence = self._slate_minutes(inference.store, roster, {team: game}, out_names, today)[1].get(pid)
        req = PredictionRequest(
            player_id=pid, opponent_team_id=opp_id, is_home=is_home,
            game_date=today, minutes=minutes, absence=absence,
        )
        results, errors = await asyncio.to_thread(inference.predict_many, [req])
        if errors[0] is not None:
            return None
        return {'stats': _stat_dict(results[0])}


def _absence(night) -> dict[int, dict[str, float]]:
    """player id -> what the stat models are told about his teammates out."""
    return {pid: dict(zip(ABSENCE_FEATURES, row.tolist())) for pid, row in zip(night.player_ids, night.absence)}


def _plain_default(base: float) -> dict:
    return {
        'default_minutes': base, 'base_minutes': base, 'significant': False, 'counted_out': False,
        'out_teammates': [], 'out_unseen': [], 'out_known': False,
    }


async def _load_minutes() -> _Minutes | None:
    """The minutes model and its state, replayed from the box scores in the
    database. None (so every default stays the plain 60/40) when the model file
    or the box scores are missing: the projections must not depend on it."""
    try:
        if not MODEL_PATH.exists():
            logger.warning(f"No minutes model at {MODEL_PATH}, defaults stay 60/40")
            return None
        games = await DBService().get_minutes_games(_today() - timedelta(days=_MINUTES_HISTORY_DAYS))
        if not games:
            logger.warning("No box scores for the minutes model (database unavailable or empty), defaults stay 60/40")
            return None

        def _build() -> _Minutes:
            state = MinutesState()
            for game_date, team_id, season, players, mins, positions, *stats in games:
                lines = zip(players, mins, positions, zip(*stats, strict=True)) if stats else zip(players, mins, positions)
                state.add_game(int(team_id), season, game_date, list(lines))
            return _Minutes(MinutesModel.load(), state)

        return await asyncio.to_thread(_build)
    except Exception as e:
        logger.warning(f"Minutes model unavailable, defaults stay 60/40: {type(e).__name__}: {e}")
        return None


def _build_name_index(store: FeatureStore) -> dict[str, int]:
    pv = store.player_vectors
    if 'PLAYER_NAME' not in pv.columns:
        return {}
    return {
        normalize_player_name(str(name)): int(pid)
        for pid, name in zip(pv['PLAYER_ID'].to_list(), pv['PLAYER_NAME'].to_list())
    }


def _today() -> date:
    """Today's US Eastern date, the one NBA games are dated by: the server's
    UTC date is already tomorrow during the evening's games."""
    return datetime.now(ZoneInfo("America/New_York")).date()


def _opponent_team_id(espn_abbr: str) -> int | None:
    return team_id_for_abbr(espn_abbr)


# How much of the default minutes comes from his season average, the rest from his
# last 5 appearances. Chosen on 2024-25 and 2025-26; on 2026-27 it misses his real
# minutes by 5.2% less than the last 5 alone (95% interval 4.0-6.4%) and every
# stat gets closer with it, points by 1.8% (docs/prediction-accuracy.md).
SEASON_MINUTES_WEIGHT = SEASON_WEIGHT


def _default_minutes(store: FeatureStore, player_id: int) -> float:
    """Slider default t: 60% the average of his last 5 appearances, 40% his
    season average (UNGATED — sub-MIN_MINUTES cameos count, unlike the model's
    feature windows). The last 5 alone, then the gated window means, are only
    fallbacks for stores without the columns."""
    meta = store.player_meta(player_id)
    if meta is None:
        return 0.0
    # MIN_LAST5_ALL rides along with the metadata columns, the fallbacks are
    # model features, so both dicts have to be consulted in that fixed order.
    feats = store.player_features(player_id) or {}
    last5, season = meta.get('MIN_LAST5_ALL'), meta.get('MIN_SEASON_ALL')
    if last5 is not None and season is not None and np.isfinite(last5) and np.isfinite(season):
        return float(round((1 - SEASON_MINUTES_WEIGHT) * last5 + SEASON_MINUTES_WEIGHT * season, 1))
    for col in ('MIN_LAST5_ALL', 'MIN_w5_mean', 'MIN_w10_mean', 'MIN_global_mean'):
        v = meta.get(col, feats.get(col))
        if v is not None and np.isfinite(v):
            return float(round(v, 1))
    return 0.0


def _stat_dict(result) -> dict[str, float]:
    preds = {k: v.value for k, v in result.stats.items()}
    return {
        'pts': round(preds.get('PTS', 0.0), 1),
        'reb': round(preds.get('REB', 0.0), 1),
        'ast': round(preds.get('AST', 0.0), 1),
        'three_pm': round(preds.get('FG3M', 0.0), 1),
        'stl': round(preds.get('STL', 0.0), 1),
        'blk': round(preds.get('BLK', 0.0), 1),
        'fgm': round(preds.get('FGM', 0.0), 1),
        'fga': round(preds.get('FGA', 0.0), 1),
        'fg_pct': round(preds.get('FG_PCT', 0.0), 3),
        'ftm': round(preds.get('FTM', 0.0), 1),
        'fta': round(preds.get('FTA', 0.0), 1),
        'ft_pct': round(preds.get('FT_PCT', 0.0), 3),
    }


def _to_projection(store: FeatureStore, pid: int, game_date, res, err) -> dict:
    if err is not None:
        return {'status': 'red', 'reason': str(err), 'stats': None}
    status, reason = _freshness(store, pid, game_date)
    return {'status': status, 'reason': reason, 'stats': _stat_dict(res)}


def _freshness(store: FeatureStore, player_id: int, game_date) -> tuple[str, str]:
    """Coarse confidence proxy from the live store's vector metadata (last_game_date)
    — the live store holds no raw rows, so it can't reproduce Simulation's precise
    recent-form window counts. Only called once eligibility (>= MIN_INFERENCE_GAMES)
    is already confirmed by a successful predict."""
    meta = store.player_meta(player_id)
    last = meta.get('last_game_date') if meta is not None else None
    if last is None:
        return 'amber', 'no last-game date on record'
    gap = (_as_date(game_date) - _as_date(last)).days
    if gap > _STALE_DAYS:
        return 'amber', f'last tracked game {gap} days ago — recent form may be stale'
    return 'green', ''
