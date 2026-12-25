"""Usage & Role, Category Movers and the players list's window USG% work on whole
columns. Each must give exactly what the plain per-row, per-player version below
gives: same floats to the last bit, same order, same players."""

import random
from datetime import date, timedelta
from unittest.mock import AsyncMock

import numpy as np
import polars as pl
import pytest

from app.models.trend_models import CategoryMoverItem, CategoryStatItem, UsageRoleItem
from app.services import player_box_store, player_service
from app.services import trend_service as T
from app.utils import pdcompat
from app.utils.name_matching import resolve_join_key

FIRST = date(2026, 10, 20)
STATS = ("pts", "reb", "ast", "stl", "blk", "fg3m")


# --- the plain versions --------------------------------------------------------

def _plain_usg(row) -> float:
    denom = row["p_min"] * (row["t_fga"] + 0.44 * row["t_fta"] + row["t_tov"])
    if denom == 0:
        return 0.0
    return 100 * (row["p_fga"] + 0.44 * row["p_fta"] + row["p_tov"]) * (row["t_min"] / 5) / denom


def _plain_usg_values(df):
    return np.array([_plain_usg(r) for r in df.iter_rows(named=True)], dtype=np.float64)


def _plain_players(df):
    parts = df.partition_by("player_id", maintain_order=True, as_dict=True)
    for key in sorted(parts):
        yield int(key[0]), parts[key]


def _plain_espn(players_df):
    return {resolve_join_key(str(r.get("Name", ""))): r for r in players_df.iter_rows(named=True)}


def _plain_identity(player_id, name, row, games_last_15d):
    team = row.get("fantasy_team_name")
    return dict(
        player_id=player_id,
        player_name=name,
        pro_team=str(row.get("Pro Team", "Unknown")),
        position=str(row.get("Positions", "Unknown")).split(",")[0].strip() or "Unknown",
        fantasy_status=team if isinstance(team, str) and team else "FA",
        games_last_15d=games_last_15d.get(player_id, 0),
    )


def _plain_usage_role(games_df, games_last_15d, players_df, window_start, min_season_gp):
    if games_df.is_empty():
        return []
    espn, items = _plain_espn(players_df), []
    for player_id, group in _plain_players(games_df):
        window = group.filter(pl.col("game_date") >= window_start)
        if len(group) < min_season_gp or len(window) < T.MIN_WINDOW_GP:
            continue
        name = str(group["player_name"][0])
        row = espn.get(resolve_join_key(name))
        if row is None:
            continue
        season_usg = float(pdcompat.nanmean(_plain_usg_values(group)))
        l5_usg = float(pdcompat.nanmean(_plain_usg_values(window)))
        season_mpg = float(pdcompat.nanmean(group["p_min"]))
        l5_mpg = float(pdcompat.nanmean(window["p_min"]))
        items.append(UsageRoleItem(
            **_plain_identity(player_id, name, row, games_last_15d),
            season_usg=season_usg, l5_usg=l5_usg, delta_usg=l5_usg - season_usg,
            season_mpg=season_mpg, l5_mpg=l5_mpg, delta_mpg=l5_mpg - season_mpg,
            season_gp=len(group), window_gp=len(window),
            role_badge=T.classify_role_badge(l5_mpg - season_mpg, l5_usg - season_usg),
        ))
    items.sort(key=lambda i: abs(i.delta_usg), reverse=True)
    return items


def _plain_category_movers(games_df, games_last_15d, players_df, window_start, min_season_gp):
    if games_df.is_empty():
        return []
    espn, items = _plain_espn(players_df), []
    for player_id, group in _plain_players(games_df):
        mask = (group["game_date"] >= window_start).to_numpy()
        window_gp = int(mask.sum())
        if len(group) < min_season_gp or window_gp < T.MIN_WINDOW_GP:
            continue
        minutes = pdcompat.as_float(group["p_min"])
        stats = []
        for cat, col in T._CATEGORY_COLUMNS.items():
            values = pdcompat.as_float(group[col])
            season_avg = float(pdcompat.nanmean(values))
            window_avg = float(pdcompat.nanmean(values[mask]))
            delta = window_avg - season_avg
            stats.append(CategoryStatItem(cat=cat, season_avg=season_avg, window_avg=window_avg,
                                          delta=delta, flagged=abs(delta) >= T.CATEGORY_MIN_DELTA[cat]))
        if not any(s.flagged for s in stats):
            continue
        name = str(group["player_name"][0])
        row = espn.get(resolve_join_key(name))
        if row is None:
            continue
        items.append(CategoryMoverItem(
            **_plain_identity(player_id, name, row, games_last_15d),
            season_gp=len(group), window_gp=window_gp,
            season_mpg=float(pdcompat.nanmean(minutes)), window_mpg=float(pdcompat.nanmean(minutes[mask])),
            low_sample=window_gp < T.LOW_SAMPLE_GP, stats=stats,
        ))
    items.sort(key=lambda i: i.player_name)
    return items


def _plain_window_usg(df):
    by_name, by_id = {}, {}
    for row in df.iter_rows(named=True):
        usg = _plain_usg(row)
        by_name.setdefault(resolve_join_key(str(row["player_name"])), []).append(usg)
        by_id.setdefault(int(row["player_id"]), []).append(usg)

    def avg(buckets):
        return {k: round(sum(v) / len(v), 1) for k, v in buckets.items()}

    return avg(by_name), avg(by_id)


# --- data ------------------------------------------------------------------------

def _season(seed):
    """A league's box rows in shuffled order: fractional values (where the order
    of addition shows), NaNs, games without minutes or team possessions, players
    with one game to more than NumPy's 128-value summing block, players with
    identical seasons (ties), a second name, a name ESPN lacks."""
    rng = random.Random(seed)

    def value(high):
        if rng.random() < 0.01:
            return float("nan")
        return rng.uniform(0, high) if rng.random() < 0.7 else float(rng.randint(0, high))

    rows, names = [], []
    lengths = [1, 2, 7, 8, 9, 10, 11, 130, 200] + [rng.randint(3, 60) for _ in range(30)]
    for pid, games in enumerate(lengths, start=1):
        name = f"Player {pid}"
        names.append(name)
        for g in range(games):
            stats = {c: value(30) for c in STATS}
            rows.append({
                "player_id": pid,
                "player_name": "Playér Renamed" if pid == 8 and g % 3 == 0 else name,
                "game_date": FIRST + timedelta(days=rng.randint(0, 60)),
                "p_min": 0.0 if rng.random() < 0.05 else value(40),
                "p_fga": value(20), "p_fta": value(8), "p_tov": value(5),
                "t_fga": value(90), "t_fta": value(30), "t_tov": value(15), "t_min": value(265),
                **stats,
            })
            if rng.random() < 0.03:
                rows[-1].update(t_fga=0.0, t_fta=0.0, t_tov=0.0)
    twin = [r for r in rows if r["player_id"] == 9]
    rows += [{**r, "player_id": 500, "player_name": "Twin"} for r in twin]
    rng.shuffle(rows)
    players = [
        {"Name": n, "Pro Team": rng.choice(["DEN", "NYK"]), "Positions": rng.choice(["PG,SG", "C", ""]),
         "fantasy_team_name": rng.choice([None, "", "Splash Zone"])}
        for n in names + ["Twin", "Playér Renamed"] if n != "Player 11"
    ]
    return pl.DataFrame(rows), pl.DataFrame(players)


def _exact(items):
    """repr keeps every bit of a float, and lets NaN equal NaN."""
    return [repr(i.model_dump()) for i in items]


WINDOWS = [FIRST, FIRST + timedelta(days=30), FIRST + timedelta(days=55), FIRST + timedelta(days=90)]


@pytest.mark.parametrize("seed", range(6))
@pytest.mark.parametrize("window_start", WINDOWS)
def test_usage_role_and_category_movers_match_the_plain_versions(seed, window_start):
    games, players = _season(seed)
    recent = {1: 3, 8: 7, 9: 2}
    for gp in (1, 10):
        args = (games, recent, players, window_start, gp)
        assert _exact(T.compute_usage_role(*args)) == _exact(_plain_usage_role(*args))
        assert _exact(T.compute_category_movers(*args)) == _exact(_plain_category_movers(*args))


def test_the_random_season_reaches_every_case():
    games, players = _season(0)
    usage = T.compute_usage_role(games, {}, players, WINDOWS[1], 1)
    assert len(usage) > 20 and T.compute_category_movers(games, {}, players, WINDOWS[1], 1)
    assert 11 not in {i.player_id for i in usage}
    assert {9, 500} <= {i.player_id for i in usage}


@pytest.mark.parametrize("seed", range(3))
def test_usg_values_match_the_per_row_formula_bitwise(seed):
    games, _ = _season(seed)
    assert T._usg_values(games).tobytes() == _plain_usg_values(games).tobytes()


@pytest.mark.parametrize("games", [pl.DataFrame(), _season(0)[0].clear()])
def test_an_empty_season_gives_nothing(games):
    assert T._usg_values(games).size == 0
    assert T.compute_usage_role(games, {}, pl.DataFrame(), FIRST) == []
    assert T.compute_category_movers(games, {}, pl.DataFrame(), FIRST) == []


@pytest.mark.asyncio
@pytest.mark.parametrize("seed", range(4))
async def test_window_usg_lookup_matches_the_plain_version(seed, monkeypatch):
    games, _ = _season(seed)
    monkeypatch.setattr(player_box_store, "usage_components", AsyncMock(return_value=games))
    got = await player_service._window_usg_lookup(None, FIRST, FIRST + timedelta(days=90))
    # repr: the same floats and the same key order, NaN included
    assert repr(got) == repr(_plain_window_usg(games))
