"""Live per-player next-game projections, served from the resident nightly
feature store (never the historical replay store used by the Simulation page).

Shared by two callers: matchups.py (batch, one predict_many() call for every
player with a game today) and the /projections/predict route (single player,
custom minutes from the UI slider).
"""

from __future__ import annotations

import asyncio
from datetime import date, datetime
import logging
from zoneinfo import ZoneInfo

import numpy as np
import polars as pl

from app.services.model_nightly_service import ModelNightlyService
from app.services.nba_matchup_service import GameInfo
from app.utils.name_matching import normalize_player_name
from app.utils.team_abbr_map import team_id_for_abbr
from app.utils.log_once import warn_on_change
from model_stats_inference.serving.feature_store import FeatureStore
from model_stats_inference.serving.inference import LiveInference, PredictionRequest, _as_date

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
    _slate_projections: dict[tuple, dict[str, dict]]
    _lock: asyncio.Lock

    def __new__(cls):
        if cls._instance is None:
            cls._instance = super().__new__(cls)
            cls._instance._inference = None
            cls._instance._store_ref = None
            cls._instance._name_index = {}
            cls._instance._slate_projections = {}
            cls._instance._lock = asyncio.Lock()
        return cls._instance

    async def _ensure_inference(self) -> LiveInference | None:
        store = await ModelNightlyService().get_inference_store()
        if store is None:
            return None
        if self._inference is not None and self._store_ref is store:
            return self._inference
        async with self._lock:
            if self._inference is not None and self._store_ref is store:
                return self._inference
            self._inference = await asyncio.to_thread(LiveInference, store)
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

    async def project_today(
        self, players_df: pl.DataFrame, games_today: dict[str, GameInfo]
    ) -> dict[str, dict]:
        """player_name -> {default_minutes, status, reason, stats|None} for every
        player with a game today who resolves in the live store."""
        inference = await self._ensure_inference()
        if inference is None or not games_today:
            return {}

        reqs: list[PredictionRequest] = []
        meta: list[tuple[str, int, float]] = []
        unmatched: list[str] = []
        today = _today()
        for row in players_df.to_dicts():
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
            default_min = _default_minutes(inference.store, pid)
            reqs.append(PredictionRequest(
                player_id=pid, opponent_team_id=opp_id, is_home=info.is_home,
                game_date=today, minutes=default_min,
            ))
            meta.append((name, pid, default_min))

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
            (name, r.player_id, r.opponent_team_id, r.is_home, r.minutes)
            for (name, _, _), r in zip(meta, reqs)
        ))
        cached = self._slate_projections.get(key)
        if cached is not None:
            return cached

        results, errors = await asyncio.to_thread(inference.predict_many, reqs)
        out: dict[str, dict] = {}
        for (name, pid, default_min), res, err in zip(meta, results, errors):
            out[name] = _to_projection(inference.store, pid, default_min, today, res, err)
        if inference is self._inference:
            if len(self._slate_projections) >= _SLATE_PROJECTIONS_MAX:
                self._slate_projections.pop(next(iter(self._slate_projections)))
            self._slate_projections[key] = out
        return out

    async def project_next_game(
        self, player_name: str, opponent: str, is_home: bool, minutes: float | None = None
    ) -> dict | None:
        """Single player, full projection envelope (default_minutes + status +
        stats) — the player-page card, which has no batch slate to read from."""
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
        default_min = _default_minutes(inference.store, pid)
        req = PredictionRequest(
            player_id=pid, opponent_team_id=opp_id, is_home=is_home,
            game_date=today, minutes=default_min if minutes is None else minutes,
        )
        results, errors = await asyncio.to_thread(inference.predict_many, [req])
        return _to_projection(inference.store, pid, default_min, today, results[0], errors[0])

    async def project_one(
        self, player_name: str, opponent: str, is_home: bool, minutes: float
    ) -> dict | None:
        """Single re-predicted stat line at custom minutes (slider)."""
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
        req = PredictionRequest(
            player_id=pid, opponent_team_id=opp_id, is_home=is_home,
            game_date=_today(), minutes=minutes,
        )
        results, errors = await asyncio.to_thread(inference.predict_many, [req])
        if errors[0] is not None:
            return None
        return {'stats': _stat_dict(results[0])}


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
SEASON_MINUTES_WEIGHT = 0.4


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


def _to_projection(store: FeatureStore, pid: int, default_min: float, game_date, res, err) -> dict:
    if err is not None:
        return {'default_minutes': default_min, 'status': 'red', 'reason': str(err), 'stats': None}
    status, reason = _freshness(store, pid, game_date)
    return {'default_minutes': default_min, 'status': status, 'reason': reason, 'stats': _stat_dict(res)}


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
