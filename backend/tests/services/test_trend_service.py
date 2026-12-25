import asyncio
from datetime import date, datetime, timedelta
from unittest.mock import AsyncMock, patch

import pandas as pd

import polars as pl
import pytest

from app.config import settings
from app.services import trend_service
from app.services.trend_service import (
    MAX_RECENCY_WINDOW_DAYS,
    MIN_RECENCY_WINDOW_DAYS,
    TrendService,
    _normalize_baseline_seasons,
    _normalize_window_days,
    _TTLLRUCache,
    build_game_log,
    classify_role_badge,
    compute_category_movers,
    compute_minutes_movers,
    compute_regression_groups,
    compute_usage_role,
    prior_season_strings,
)


def _empty_players_df() -> pd.DataFrame:
    return pl.DataFrame({'Name': [], 'Pro Team': [], 'Positions': [], 'fantasy_team_name': []})


def _current_row(player_id, player_name, gp, fg3m=0, fg3a=0, ftm=0, fta=0, fgm=0, fga=0):
    return {
        "player_id": player_id, "player_name": player_name, "gp": gp,
        "fg3m": fg3m, "fg3a": fg3a, "fg3_pct": (fg3m / fg3a) if fg3a else 0.0,
        "ftm": ftm, "fta": fta, "ft_pct": (ftm / fta) if fta else 0.0,
        "fgm": fgm, "fga": fga, "fg_pct": (fgm / fga) if fga else 0.0,
    }


def _players_df(rows):
    return pl.DataFrame(rows)


def test_qualifying_stat_computes_dev_and_drift():
    # Cold 3P%: current 33.1% on 8.4 att/g (420 attempts over 50 games),
    # baseline 41.2% on heavy volume — large volume, large dev, should qualify.
    current = pl.DataFrame([_current_row(1, "Klay Thompson", 50, fg3m=139, fg3a=420)])
    baseline = pl.DataFrame([_current_row(1, "Klay Thompson", 100, fg3m=350, fg3a=850)])
    players_df = _players_df([{
        "Name": "Klay Thompson", "Pro Team": "DAL", "Positions": "SG",
        "status": "FREEAGENT", "fantasy_team_name": None,
    }])

    groups = compute_regression_groups(current, baseline, {1: 6}, players_df)

    assert len(groups) == 1
    group = groups[0]
    assert group.player_name == "Klay Thompson"
    assert group.pro_team == "DAL"
    assert group.position == "SG"
    assert group.fantasy_status == "FA"
    assert group.games_last_15d == 6
    assert len(group.stats) == 1
    stat = group.stats[0]
    assert stat.stat == "3P%"
    current_pct = 139 / 420 * 100
    baseline_pct = 350 / 850 * 100
    assert stat.current_pct == pytest.approx(current_pct)
    assert stat.baseline_pct == pytest.approx(baseline_pct)
    assert stat.dev == pytest.approx(current_pct - baseline_pct)
    assert stat.attempts_per_game == pytest.approx(420 / 50)


def test_volume_gate_excludes_low_current_attempts():
    # Only 20 current 3PA (< 40 gate) despite a real baseline — excluded.
    current = pl.DataFrame([_current_row(1, "Player One", 50, fg3m=5, fg3a=20)])
    baseline = pl.DataFrame([_current_row(1, "Player One", 100, fg3m=300, fg3a=800)])
    players_df = _players_df([{
        "Name": "Player One", "Pro Team": "LAL", "Positions": "PG",
        "status": "ONTEAM", "fantasy_team_name": "Team Rocket",
    }])

    groups = compute_regression_groups(current, baseline, {1: 5}, players_df)

    assert groups == []


def test_volume_gate_excludes_low_baseline_attempts():
    # Heavy current volume but thin baseline (<150 3PA) — excluded, baseline unreliable.
    current = pl.DataFrame([_current_row(1, "Player Two", 50, fg3m=140, fg3a=420)])
    baseline = pl.DataFrame([_current_row(1, "Player Two", 20, fg3m=30, fg3a=100)])
    players_df = _players_df([{
        "Name": "Player Two", "Pro Team": "BOS", "Positions": "SF",
        "status": "FREEAGENT", "fantasy_team_name": None,
    }])

    groups = compute_regression_groups(current, baseline, {1: 5}, players_df)

    assert groups == []


def test_drift_threshold_excludes_big_pp_swing_on_low_volume():
    # -14pp FT% dev, but only ~2.1 FTA/g -> drift_score well under 0.35 -> excluded.
    current = pl.DataFrame([_current_row(1, "Low Volume FT", 50, ftm=82, fta=105)])
    baseline = pl.DataFrame([_current_row(1, "Low Volume FT", 100, ftm=350, fta=380)])
    players_df = _players_df([{
        "Name": "Low Volume FT", "Pro Team": "DAL", "Positions": "SG",
        "status": "FREEAGENT", "fantasy_team_name": None,
    }])

    groups = compute_regression_groups(current, baseline, {1: 6}, players_df)

    assert groups == []


def test_drift_threshold_includes_modest_pp_swing_on_high_volume():
    # -3.2pp FG% dev on 14.2 FGA/g -> drift_score ~0.45 -> qualifies despite
    # being under any flat-pp threshold like 3.5pp.
    fga_per_g = 14.2
    gp = 50
    fga = fga_per_g * gp
    current = pl.DataFrame([_current_row(1, "High Volume FG", gp, fgm=fga * 0.548, fga=fga)])
    baseline = pl.DataFrame([_current_row(1, "High Volume FG", 100, fgm=580 * 0.58, fga=1000)])
    players_df = _players_df([{
        "Name": "High Volume FG", "Pro Team": "CHI", "Positions": "C",
        "status": "ONTEAM", "fantasy_team_name": "Hoop Dreams",
    }])

    groups = compute_regression_groups(current, baseline, {1: 7}, players_df)

    assert len(groups) == 1
    assert groups[0].stats[0].stat == "FG%"


def test_multi_stat_player_grouped_and_sorted_by_abs_dev_desc():
    # Two independently qualifying stats for the same player: 3P% has the
    # bigger |dev| (~8.1pp) than FG% (~3.2pp) -> 3P% must sort first.
    current = pl.DataFrame([_current_row(
        1, "Two Stat Player", 50, fg3m=139, fg3a=420, fgm=389.08, fga=710,
    )])
    baseline = pl.DataFrame([_current_row(
        1, "Two Stat Player", 100, fg3m=350, fg3a=850, fgm=580, fga=1000,
    )])
    players_df = _players_df([{
        "Name": "Two Stat Player", "Pro Team": "CHI", "Positions": "C",
        "status": "FREEAGENT", "fantasy_team_name": None,
    }])

    groups = compute_regression_groups(current, baseline, {1: 6}, players_df)

    assert len(groups) == 1
    stats = groups[0].stats
    assert [s.stat for s in stats] == ["3P%", "FG%"]
    assert abs(stats[0].dev) > abs(stats[1].dev)


def test_player_missing_from_baseline_is_excluded():
    current = pl.DataFrame([_current_row(1, "Rookie Player", 50, fg3m=139, fg3a=420)])
    baseline = pl.DataFrame(schema=[
        "player_id", "player_name", "gp", "fg3m", "fg3a", "fg3_pct",
        "ftm", "fta", "ft_pct", "fgm", "fga", "fg_pct",
    ])
    players_df = _players_df([{
        "Name": "Rookie Player", "Pro Team": "SAC", "Positions": "PF",
        "status": "FREEAGENT", "fantasy_team_name": None,
    }])

    groups = compute_regression_groups(current, baseline, {1: 6}, players_df)

    assert groups == []


def test_player_without_espn_match_is_skipped():
    current = pl.DataFrame([_current_row(1, "Unknown To ESPN", 50, fg3m=139, fg3a=420)])
    baseline = pl.DataFrame([_current_row(1, "Unknown To ESPN", 100, fg3m=350, fg3a=850)])
    players_df = _players_df([{
        "Name": "Someone Else Entirely", "Pro Team": "MIA", "Positions": "PG",
        "status": "FREEAGENT", "fantasy_team_name": None,
    }])

    groups = compute_regression_groups(current, baseline, {1: 6}, players_df)

    assert groups == []


def test_fantasy_status_uses_team_name_when_rostered():
    current = pl.DataFrame([_current_row(1, "Rostered Player", 50, fg3m=139, fg3a=420)])
    baseline = pl.DataFrame([_current_row(1, "Rostered Player", 100, fg3m=350, fg3a=850)])
    players_df = _players_df([{
        "Name": "Rostered Player", "Pro Team": "NYK", "Positions": "SF",
        "status": "ONTEAM", "fantasy_team_name": "Splash Zone",
    }])

    groups = compute_regression_groups(current, baseline, {1: 6}, players_df)

    assert groups[0].fantasy_status == "Splash Zone"


def test_missing_games_last_15d_defaults_to_zero():
    current = pl.DataFrame([_current_row(1, "No Recency Data", 50, fg3m=139, fg3a=420)])
    baseline = pl.DataFrame([_current_row(1, "No Recency Data", 100, fg3m=350, fg3a=850)])
    players_df = _players_df([{
        "Name": "No Recency Data", "Pro Team": "PHX", "Positions": "SG",
        "status": "FREEAGENT", "fantasy_team_name": None,
    }])

    groups = compute_regression_groups(current, baseline, {}, players_df)

    assert groups[0].games_last_15d == 0


@pytest.fixture
def service():
    return TrendService()


@pytest.mark.asyncio
async def test_get_shooting_regression_wires_db_calls_and_returns_response(service):
    empty_df = pl.DataFrame()
    players_df = pl.DataFrame([{
        "Name": "Klay Thompson", "Pro Team": "DAL", "Positions": "SG",
        "status": "FREEAGENT", "fantasy_team_name": None,
    }])

    with patch.object(service, "_db") as mock_db, \
         patch("app.services.trend_service.get_season_anchor_date", new_callable=AsyncMock) as mock_anchor:
        mock_anchor.return_value = date(2026, 6, 1)
        mock_db.aggregate_shooting_by_player = AsyncMock(return_value=empty_df)
        mock_db.get_games_since = AsyncMock(return_value={})

        response = await service.get_shooting_regression(players_df)

        assert response.items == []
        assert mock_db.aggregate_shooting_by_player.call_count == 3
        current_call, window_call, baseline_call = mock_db.aggregate_shooting_by_player.call_args_list
        assert current_call.args[0] == ["2025-26"]
        assert window_call.args[0] == ["2025-26"]
        assert window_call.kwargs["start"] == date(2026, 5, 17)
        assert baseline_call.args[0] == ["2024-25", "2023-24"]
        mock_db.get_games_since.assert_awaited_once_with(date(2026, 5, 17))


@pytest.mark.asyncio
async def test_get_shooting_regression_uses_cache_within_ttl(service):
    players_df = pl.DataFrame([{
        "Name": "Klay Thompson", "Pro Team": "DAL", "Positions": "SG",
        "status": "FREEAGENT", "fantasy_team_name": None,
    }])

    with patch.object(service, "_db") as mock_db, \
         patch("app.services.trend_service.get_season_anchor_date", new_callable=AsyncMock) as mock_anchor:
        mock_anchor.return_value = date(2026, 6, 1)
        mock_db.aggregate_shooting_by_player = AsyncMock(return_value=pl.DataFrame())
        mock_db.get_games_since = AsyncMock(return_value={})

        await service.get_shooting_regression(players_df)
        await service.get_shooting_regression(players_df)

        assert mock_db.aggregate_shooting_by_player.call_count == 3  # only the first call


@pytest.mark.asyncio
async def test_get_shooting_regression_recomputes_after_ttl_expires(service):
    players_df = pl.DataFrame([{
        "Name": "Klay Thompson", "Pro Team": "DAL", "Positions": "SG",
        "status": "FREEAGENT", "fantasy_team_name": None,
    }])

    with patch.object(service, "_db") as mock_db, \
         patch("app.services.trend_service.get_season_anchor_date", new_callable=AsyncMock) as mock_anchor:
        mock_anchor.return_value = date(2026, 6, 1)
        mock_db.aggregate_shooting_by_player = AsyncMock(return_value=pl.DataFrame())
        mock_db.get_games_since = AsyncMock(return_value={})

        await service.get_shooting_regression(players_df)
        service._regression_cache[(15, 2, 'season')]['ts'] = datetime.now() - timedelta(hours=7)
        await service.get_shooting_regression(players_df)

        # season + baseline shooting are hoisted (keyed by season/baseline_seasons,
        # unaffected by the regression cache's own TTL). The per-window read is
        # kept too, but not when it came back empty (a failed read looks the
        # same), so here it alone is read again: 3 calls, then 1 more.
        assert mock_db.aggregate_shooting_by_player.call_count == 4


def _season_row(player_id, player_name, gp, min_total):
    return {"player_id": player_id, "player_name": player_name, "gp": gp, "min": min_total}


def _window_row(player_id, window_gp, window_avg_min):
    return {"player_id": player_id, "gp": window_gp, "min": window_gp * window_avg_min}


def test_minutes_qualifying_player_computes_mpg_and_delta():
    season_df = pl.DataFrame([_season_row(1, "Ayo Dosunmu", 48, 48 * 24.1)])
    window_df = pl.DataFrame([_window_row(1, 5, 31.8)])
    players_df = pl.DataFrame([{
        "Name": "Ayo Dosunmu", "Pro Team": "CHI", "Positions": "PG",
        "status": "FREEAGENT", "fantasy_team_name": None,
    }])

    items = compute_minutes_movers(season_df, window_df, {1: 7}, players_df)

    assert len(items) == 1
    item = items[0]
    assert item.player_name == "Ayo Dosunmu"
    assert item.season_mpg == pytest.approx(24.1)
    assert item.l5_mpg == pytest.approx(31.8)
    assert item.delta_mpg == pytest.approx(31.8 - 24.1)
    assert item.season_gp == 48
    assert item.window_gp == 5
    assert item.low_sample is False
    assert item.fantasy_status == "FA"
    assert item.games_last_15d == 7


def test_minutes_excludes_below_season_gp_gate():
    season_df = pl.DataFrame([_season_row(1, "Rookie", 8, 8 * 20.0)])  # < 10 gate
    window_df = pl.DataFrame([_window_row(1, 5, 25.0)])
    players_df = pl.DataFrame([{
        "Name": "Rookie", "Pro Team": "SAC", "Positions": "SF",
        "status": "FREEAGENT", "fantasy_team_name": None,
    }])

    items = compute_minutes_movers(season_df, window_df, {1: 5}, players_df)

    assert items == []


def test_minutes_excludes_below_window_gp_gate():
    season_df = pl.DataFrame([_season_row(1, "Just Back", 40, 40 * 20.0)])
    window_df = pl.DataFrame([_window_row(1, 1, 25.0)])  # < 2 gate
    players_df = pl.DataFrame([{
        "Name": "Just Back", "Pro Team": "SAC", "Positions": "SF",
        "status": "FREEAGENT", "fantasy_team_name": None,
    }])

    items = compute_minutes_movers(season_df, window_df, {1: 3}, players_df)

    assert items == []


def test_minutes_low_sample_badge_when_window_partial():
    season_df = pl.DataFrame([_season_row(1, "Partial Window", 40, 40 * 20.0)])
    window_df = pl.DataFrame([_window_row(1, 2, 25.0)])  # eligible (>=2) but partial (<5)
    players_df = pl.DataFrame([{
        "Name": "Partial Window", "Pro Team": "SAC", "Positions": "SF",
        "status": "FREEAGENT", "fantasy_team_name": None,
    }])

    items = compute_minutes_movers(season_df, window_df, {1: 3}, players_df)

    assert items[0].low_sample is True


def test_minutes_player_without_window_row_is_skipped():
    season_df = pl.DataFrame([_season_row(1, "No Window Data", 40, 40 * 20.0)])
    window_df = pl.DataFrame(schema=["player_id", "gp", "min"])
    players_df = pl.DataFrame([{
        "Name": "No Window Data", "Pro Team": "SAC", "Positions": "SF",
        "status": "FREEAGENT", "fantasy_team_name": None,
    }])

    items = compute_minutes_movers(season_df, window_df, {}, players_df)

    assert items == []


def test_minutes_player_without_espn_match_is_skipped():
    season_df = pl.DataFrame([_season_row(1, "Unknown To ESPN", 40, 40 * 20.0)])
    window_df = pl.DataFrame([_window_row(1, 5, 25.0)])
    players_df = pl.DataFrame([{
        "Name": "Someone Else", "Pro Team": "SAC", "Positions": "SF",
        "status": "FREEAGENT", "fantasy_team_name": None,
    }])

    items = compute_minutes_movers(season_df, window_df, {}, players_df)

    assert items == []


def test_minutes_fantasy_status_uses_team_name_when_rostered():
    season_df = pl.DataFrame([_season_row(1, "Rostered Player", 40, 40 * 20.0)])
    window_df = pl.DataFrame([_window_row(1, 5, 25.0)])
    players_df = pl.DataFrame([{
        "Name": "Rostered Player", "Pro Team": "NYK", "Positions": "SF",
        "status": "ONTEAM", "fantasy_team_name": "Splash Zone",
    }])

    items = compute_minutes_movers(season_df, window_df, {}, players_df)

    assert items[0].fantasy_status == "Splash Zone"


def test_minutes_sorted_by_abs_delta_desc():
    season_df = pl.DataFrame([
        _season_row(1, "Small Mover", 40, 40 * 20.0),
        _season_row(2, "Big Mover", 40, 40 * 20.0),
    ])
    window_df = pl.DataFrame([
        _window_row(1, 5, 21.0),  # delta +1
        _window_row(2, 5, 30.0),  # delta +10
    ])
    players_df = pl.DataFrame([
        {"Name": "Small Mover", "Pro Team": "SAC", "Positions": "SF", "status": "FREEAGENT", "fantasy_team_name": None},
        {"Name": "Big Mover", "Pro Team": "SAC", "Positions": "SF", "status": "FREEAGENT", "fantasy_team_name": None},
    ])

    items = compute_minutes_movers(season_df, window_df, {}, players_df)

    assert [i.player_name for i in items] == ["Big Mover", "Small Mover"]


@pytest.mark.asyncio
async def test_get_minutes_movers_wires_db_calls_and_returns_response(service):
    players_df = pl.DataFrame([{
        "Name": "Ayo Dosunmu", "Pro Team": "CHI", "Positions": "PG",
        "status": "FREEAGENT", "fantasy_team_name": None,
    }])

    with patch.object(service, "_db") as mock_db, \
         patch("app.services.trend_service.get_season_anchor_date", new_callable=AsyncMock) as mock_anchor:
        mock_anchor.return_value = date(2026, 6, 1)
        mock_db.aggregate_shooting_by_player = AsyncMock(return_value=pl.DataFrame())
        mock_db.get_games_since = AsyncMock(return_value={})

        response = await service.get_minutes_movers(players_df)

        assert response.items == []
        assert mock_db.aggregate_shooting_by_player.call_count == 2
        season_call, window_call = mock_db.aggregate_shooting_by_player.call_args_list
        assert season_call.args[0] == ["2025-26"]
        assert season_call.kwargs["end"] == date(2026, 6, 1)
        assert window_call.args[0] == ["2025-26"]
        assert window_call.kwargs["start"] == date(2026, 5, 17)
        assert window_call.kwargs["end"] == date(2026, 6, 1)
        mock_db.get_games_since.assert_awaited_once_with(date(2026, 5, 17))


@pytest.mark.asyncio
async def test_get_minutes_movers_uses_cache_within_ttl(service):
    players_df = pl.DataFrame([{
        "Name": "Ayo Dosunmu", "Pro Team": "CHI", "Positions": "PG",
        "status": "FREEAGENT", "fantasy_team_name": None,
    }])

    with patch.object(service, "_db") as mock_db, \
         patch("app.services.trend_service.get_season_anchor_date", new_callable=AsyncMock) as mock_anchor:
        mock_anchor.return_value = date(2026, 6, 1)
        mock_db.aggregate_shooting_by_player = AsyncMock(return_value=pl.DataFrame())
        mock_db.get_games_since = AsyncMock(return_value={})

        await service.get_minutes_movers(players_df)
        await service.get_minutes_movers(players_df)

        assert mock_db.aggregate_shooting_by_player.call_count == 2


@pytest.mark.parametrize("delta_mpg,delta_usg,expected", [
    (5.0, 3.0, "Role ↑"),
    (4.0, 2.0, "Role ↑"),  # boundary: exactly at both thresholds
    (5.0, 0.0, "Minutes ↑"),
    (0.0, 4.0, "Usage ↑"),
    (0.0, 3.0, "Usage ↑"),  # boundary
    (-5.0, -3.0, "Role ↓"),
    (-5.0, 0.0, "Minutes ↓"),
    (0.0, -4.0, "Usage ↓"),
    (1.0, 1.0, None),
    (0.0, 0.0, None),
])
def test_classify_role_badge(delta_mpg, delta_usg, expected):
    assert classify_role_badge(delta_mpg, delta_usg) == expected


def _usage_row(player_id, player_name, game_date, fga, min_, fta=0.0, tov=0.0,
                t_fga=100.0, t_fta=0.0, t_tov=0.0, t_min=240.0):
    return {
        "player_id": player_id, "player_name": player_name,
        "game_id": f"G{game_date.isoformat()}", "game_date": game_date,
        "p_min": min_, "p_fga": fga, "p_fta": fta, "p_tov": tov,
        "t_fga": t_fga, "t_fta": t_fta, "t_tov": t_tov, "t_min": t_min,
    }


def _usage_games_df(player_id, player_name, older_five, recent_five):
    """older_five/recent_five: 5 (fga, min) tuples each. With fta=tov=0,
    t_fga=100, t_min=240 (this file's fixed defaults), usg reduces to
    48 * fga / min — easy to hand-verify."""
    base = date(2026, 1, 1)
    rows = [
        _usage_row(player_id, player_name, base + timedelta(days=i), fga, min_)
        for i, (fga, min_) in enumerate(older_five)
    ]
    rows += [
        _usage_row(player_id, player_name, base + timedelta(days=20 + i), fga, min_)
        for i, (fga, min_) in enumerate(recent_five)
    ]
    return pl.DataFrame(rows)


def test_usage_qualifying_player_computes_correct_averages():
    games_df = _usage_games_df(
        1, "Ayo Dosunmu",
        older_five=[(10, 30)] * 5,   # usg = 48*10/30 = 16.0, min=30
        recent_five=[(15, 32)] * 5,  # usg = 48*15/32 = 22.5, min=32
    )
    players_df = pl.DataFrame([{
        "Name": "Ayo Dosunmu", "Pro Team": "CHI", "Positions": "PG",
        "status": "FREEAGENT", "fantasy_team_name": None,
    }])

    items = compute_usage_role(games_df, {1: 7}, players_df, date(2026, 1, 16))

    assert len(items) == 1
    item = items[0]
    assert item.season_usg == pytest.approx((5 * 16.0 + 5 * 22.5) / 10)
    assert item.l5_usg == pytest.approx(22.5)
    assert item.delta_usg == pytest.approx(22.5 - (5 * 16.0 + 5 * 22.5) / 10)
    assert item.season_mpg == pytest.approx((5 * 30 + 5 * 32) / 10)
    assert item.l5_mpg == pytest.approx(32.0)
    assert item.season_gp == 10
    assert item.window_gp == 5
    assert item.role_badge == "Usage ↑"  # delta_usg ~3.25 >= 3.0, delta_mpg ~1.0 < 4.0
    assert item.games_last_15d == 7


def test_usage_excludes_below_season_gp_gate():
    games_df = _usage_games_df(
        1, "Too Few Games",
        older_five=[(10, 30)] * 3, recent_five=[(15, 32)] * 3,
    )  # only 6 total games, < 10 gate
    players_df = pl.DataFrame([{
        "Name": "Too Few Games", "Pro Team": "CHI", "Positions": "PG",
        "status": "FREEAGENT", "fantasy_team_name": None,
    }])

    items = compute_usage_role(games_df, {}, players_df, date(2026, 1, 16))

    assert items == []


def test_usage_skips_player_without_espn_match():
    games_df = _usage_games_df(1, "Unknown To ESPN", [(10, 30)] * 5, [(15, 32)] * 5)
    players_df = pl.DataFrame([{
        "Name": "Someone Else", "Pro Team": "CHI", "Positions": "PG",
        "status": "FREEAGENT", "fantasy_team_name": None,
    }])

    items = compute_usage_role(games_df, {}, players_df, date(2026, 1, 16))

    assert items == []


def test_usage_fantasy_status_uses_team_name_when_rostered():
    games_df = _usage_games_df(1, "Rostered Player", [(10, 30)] * 5, [(15, 32)] * 5)
    players_df = pl.DataFrame([{
        "Name": "Rostered Player", "Pro Team": "NYK", "Positions": "SF",
        "status": "ONTEAM", "fantasy_team_name": "Splash Zone",
    }])

    items = compute_usage_role(games_df, {}, players_df, date(2026, 1, 16))

    assert items[0].fantasy_status == "Splash Zone"


def test_usage_missing_games_last_15d_defaults_to_zero():
    games_df = _usage_games_df(1, "No Recency Data", [(10, 30)] * 5, [(15, 32)] * 5)
    players_df = pl.DataFrame([{
        "Name": "No Recency Data", "Pro Team": "CHI", "Positions": "PG",
        "status": "FREEAGENT", "fantasy_team_name": None,
    }])

    items = compute_usage_role(games_df, {}, players_df, date(2026, 1, 16))

    assert items[0].games_last_15d == 0


def test_usage_sorted_by_abs_delta_usg_desc():
    small_mover = _usage_games_df(1, "Small Mover", [(10, 30)] * 5, [(10, 30)] * 5)  # delta_usg = 0
    big_mover = _usage_games_df(2, "Big Mover", [(10, 30)] * 5, [(20, 30)] * 5)  # big delta_usg
    games_df = pl.concat([small_mover, big_mover], how="diagonal_relaxed")
    players_df = pl.DataFrame([
        {"Name": "Small Mover", "Pro Team": "CHI", "Positions": "PG", "status": "FREEAGENT", "fantasy_team_name": None},
        {"Name": "Big Mover", "Pro Team": "CHI", "Positions": "PG", "status": "FREEAGENT", "fantasy_team_name": None},
    ])

    items = compute_usage_role(games_df, {}, players_df, date(2026, 1, 16))

    assert [i.player_name for i in items] == ["Big Mover", "Small Mover"]


def test_usage_empty_games_df_returns_empty_list():
    empty = pl.DataFrame(schema=[
        "player_id", "player_name", "game_id", "game_date",
        "p_min", "p_fga", "p_fta", "p_tov", "t_fga", "t_fta", "t_tov", "t_min",
    ])
    items = compute_usage_role(empty, {}, pl.DataFrame(), date(2026, 1, 16))
    assert items == []


@pytest.mark.asyncio
async def test_get_usage_role_wires_db_calls_and_returns_response(service):
    players_df = pl.DataFrame([{
        "Name": "Ayo Dosunmu", "Pro Team": "CHI", "Positions": "PG",
        "status": "FREEAGENT", "fantasy_team_name": None,
    }])

    with patch.object(service, "_db") as mock_db, \
         patch("app.services.trend_service.get_season_anchor_date", new_callable=AsyncMock) as mock_anchor:
        mock_anchor.return_value = date(2026, 6, 1)
        mock_db.get_usage_components = AsyncMock(return_value=pl.DataFrame())
        mock_db.get_games_since = AsyncMock(return_value={})

        response = await service.get_usage_role(players_df)

        assert response.items == []
        mock_db.get_usage_components.assert_awaited_once_with("2025-26", settings.season_start, date(2026, 6, 1))
        mock_db.get_games_since.assert_awaited_once_with(date(2026, 5, 17))


@pytest.mark.asyncio
async def test_get_usage_role_uses_cache_within_ttl(service):
    players_df = pl.DataFrame([{
        "Name": "Ayo Dosunmu", "Pro Team": "CHI", "Positions": "PG",
        "status": "FREEAGENT", "fantasy_team_name": None,
    }])

    with patch.object(service, "_db") as mock_db, \
         patch("app.services.trend_service.get_season_anchor_date", new_callable=AsyncMock) as mock_anchor:
        mock_anchor.return_value = date(2026, 6, 1)
        mock_db.get_usage_components = AsyncMock(return_value=pl.DataFrame())
        mock_db.get_games_since = AsyncMock(return_value={})

        await service.get_usage_role(players_df)
        await service.get_usage_role(players_df)

        assert mock_db.get_usage_components.call_count == 1


def _one_season_baseline_case():
    """~90 baseline 3PA: passes the 1-season gate (75), fails the 2-season one (150)."""
    current = pl.DataFrame([_current_row(1, "Thin Baseline", 50, fg3m=120, fg3a=400)])
    baseline = pl.DataFrame([_current_row(1, "Thin Baseline", 30, fg3m=36, fg3a=90)])
    players_df = _players_df([{
        "Name": "Thin Baseline", "Pro Team": "PHX", "Positions": "SG",
        "status": "FREEAGENT", "fantasy_team_name": None,
    }])
    return current, baseline, players_df


def test_baseline_gate_scales_down_for_one_season_baseline():
    current, baseline, players_df = _one_season_baseline_case()

    assert compute_regression_groups(current, baseline, {1: 5}, players_df, baseline_seasons=2) == []
    groups = compute_regression_groups(current, baseline, {1: 5}, players_df, baseline_seasons=1)

    assert len(groups) == 1
    assert groups[0].stats[0].stat == "3P%"


def test_prior_season_strings_length_follows_baseline_seasons():
    with patch.object(settings, "season_id", 2026):
        assert prior_season_strings(1) == ["2024-25"]
        assert prior_season_strings(2) == ["2024-25", "2023-24"]


def test_regression_items_carry_player_id():
    current = pl.DataFrame([_current_row(77, "Id Carrier", 50, fg3m=140, fg3a=420)])
    baseline = pl.DataFrame([_current_row(77, "Id Carrier", 100, fg3m=320, fg3a=800)])
    players_df = _players_df([{
        "Name": "Id Carrier", "Pro Team": "MIA", "Positions": "SF",
        "status": "FREEAGENT", "fantasy_team_name": None,
    }])

    groups = compute_regression_groups(current, baseline, {77: 5}, players_df)

    assert groups[0].player_id == 77


def test_rostered_players_are_no_longer_filtered_out():
    current = pl.DataFrame([_current_row(1, "Rostered Guy", 50, fg3m=140, fg3a=420)])
    baseline = pl.DataFrame([_current_row(1, "Rostered Guy", 100, fg3m=320, fg3a=800)])
    players_df = _players_df([{
        "Name": "Rostered Guy", "Pro Team": "BOS", "Positions": "SF",
        "status": "ONTEAM", "fantasy_team_name": "Team Rocket",
    }])

    groups = compute_regression_groups(current, baseline, {1: 5}, players_df)

    assert [g.fantasy_status for g in groups] == ["Team Rocket"]


def _game_log_row(game_date, p_min, fgm, fga, ftm, fta, fg3m, fg3a, tov=2.0):
    return {
        "player_name": "Log Guy", "game_date": game_date, "matchup": "BOS vs. MIA",
        "p_min": p_min, "fgm": fgm, "fga": fga, "ftm": ftm, "fta": fta,
        "fg3m": fg3m, "fg3a": fg3a,
        "p_fga": fga, "p_fta": fta, "p_tov": tov,
        "t_fga": 88.0, "t_fta": 20.0, "t_tov": 13.0, "t_min": 240.0,
    }


def test_build_game_log_aggregates_season_percentages_from_totals():
    games_df = pl.DataFrame([
        _game_log_row(date(2026, 6, 1), 30.0, 7, 14, 2, 2, 2, 5),
        _game_log_row(date(2026, 6, 3), 26.0, 5, 12, 4, 6, 1, 3),
    ])

    log = build_game_log(
        games_df, 42, "2025-26", 15, date(2026, 5, 20), {"3P%": 38.0}, 2
    )

    assert log.season_gp == 2
    assert log.season_mpg == pytest.approx(28.0)
    assert log.season_pct["FG%"] == pytest.approx(12 / 26 * 100)
    assert log.season_pct["3P%"] == pytest.approx(3 / 8 * 100)
    assert log.season_pct["FT%"] == pytest.approx(6 / 8 * 100)
    assert log.baseline_pct == {"3P%": 38.0}
    assert log.baseline_seasons == 2


def test_build_game_log_usg_matches_usage_role_formula():
    games_df = pl.DataFrame([_game_log_row(date(2026, 6, 1), 30.0, 7, 14, 2, 2, 2, 5)])

    log = build_game_log(games_df, 42, "2025-26", 15, date(2026, 5, 20), {}, 2)

    expected = 100 * (14 + 0.44 * 2 + 2.0) * (240.0 / 5) / (30.0 * (88.0 + 0.44 * 20.0 + 13.0))
    assert log.games[0].usg == pytest.approx(expected)
    assert log.season_usg == pytest.approx(expected)


def test_build_game_log_preserves_game_order_and_shot_counts():
    games_df = pl.DataFrame([
        _game_log_row(date(2026, 6, 1), 30.0, 7, 14, 2, 2, 2, 5),
        _game_log_row(date(2026, 6, 3), 26.0, 5, 12, 4, 6, 1, 3),
    ])

    log = build_game_log(games_df, 42, "2025-26", 15, date(2026, 5, 20), {}, 2)

    assert [g.game_date for g in log.games] == ["2026-06-01", "2026-06-03"]
    assert [g.fg3a for g in log.games] == [5, 3]


def _regression_case():
    current = pl.DataFrame([_current_row(9, "Window Guy", 50, fg3m=140, fg3a=420)])
    baseline = pl.DataFrame([_current_row(9, "Window Guy", 100, fg3m=320, fg3a=800)])
    players_df = _players_df([{
        "Name": "Window Guy", "Pro Team": "GSW", "Positions": "SG",
        "status": "FREEAGENT", "fantasy_team_name": None,
    }])
    return current, baseline, players_df


def test_window_pct_reported_from_window_frame():
    current, baseline, players_df = _regression_case()
    window = pl.DataFrame([_current_row(9, "Window Guy", 6, fg3m=15, fg3a=30)])

    groups = compute_regression_groups(current, baseline, {9: 6}, players_df, 2, window)
    stat = groups[0].stats[0]

    assert stat.window_pct == pytest.approx(50.0)
    assert stat.window_attempts == 30
    assert stat.current_pct == pytest.approx(140 / 420 * 100)


def test_window_pct_is_none_when_window_has_no_attempts():
    current, baseline, players_df = _regression_case()
    window = pl.DataFrame([_current_row(9, "Window Guy", 2, fg3m=0, fg3a=0)])

    groups = compute_regression_groups(current, baseline, {9: 2}, players_df, 2, window)
    stat = groups[0].stats[0]

    assert stat.window_pct is None
    assert stat.window_attempts == 0


def test_window_pct_is_none_when_player_absent_from_window():
    current, baseline, players_df = _regression_case()
    window = pl.DataFrame([_current_row(999, "Someone Else", 5, fg3m=10, fg3a=20)])

    groups = compute_regression_groups(current, baseline, {9: 0}, players_df, 2, window)

    assert groups[0].stats[0].window_pct is None


def test_window_frame_omitted_leaves_window_fields_empty():
    current, baseline, players_df = _regression_case()

    groups = compute_regression_groups(current, baseline, {9: 6}, players_df)
    stat = groups[0].stats[0]

    assert stat.window_pct is None
    assert stat.window_attempts == 0


def _form_players_df(name="Klay Thompson"):
    return _players_df([{
        "Name": name, "Pro Team": "DAL", "Positions": "SG",
        "status": "FREEAGENT", "fantasy_team_name": None,
    }])


def test_form_baseline_excludes_the_window():
    # season 100/300, window 30/60 -> pre is 70/240; prior adds 140/400.
    current = pl.DataFrame([_current_row(1, "Klay Thompson", 30, fg3m=100, fg3a=300)])
    baseline = pl.DataFrame([_current_row(1, "Klay Thompson", 60, fg3m=140, fg3a=400)])
    window = pl.DataFrame([_current_row(1, "Klay Thompson", 6, fg3m=30, fg3a=60)])

    groups = compute_regression_groups(
        current, baseline, {1: 6}, _form_players_df(), 2, window, 'form'
    )

    stat = next(s for s in groups[0].stats if s.stat == "3P%")
    assert stat.baseline_pct == pytest.approx(210 / 640 * 100)
    assert stat.current_pct == pytest.approx(50.0)
    assert stat.dev == pytest.approx(50.0 - 210 / 640 * 100)
    assert stat.attempts_per_game == pytest.approx(10.0)
    assert stat.window_attempts == 60
    assert stat.z == pytest.approx(2.68, abs=0.02)
    assert stat.drift_score == pytest.approx(abs(stat.z))


def test_form_mode_ranks_rookie_that_season_mode_drops():
    current = pl.DataFrame([_current_row(7, "Rookie Guy", 20, fg3m=60, fg3a=200)])
    window = pl.DataFrame([_current_row(7, "Rookie Guy", 5, fg3m=25, fg3a=50)])
    players_df = _form_players_df("Rookie Guy")

    form_groups = compute_regression_groups(
        current, pl.DataFrame(), {7: 5}, players_df, 2, window, 'form'
    )
    season_groups = compute_regression_groups(
        current, pl.DataFrame(), {7: 5}, players_df, 2, window, 'season'
    )

    assert [g.player_name for g in form_groups] == ["Rookie Guy"]
    stat = form_groups[0].stats[0]
    assert stat.baseline_pct == pytest.approx(35 / 150 * 100)
    assert season_groups == []


def test_form_z_gate_rejects_thin_window_and_keeps_thick_one():
    baseline = pl.DataFrame([_current_row(1, "Klay Thompson", 60, fg3m=200, fg3a=500)])
    players_df = _form_players_df()

    thin_current = pl.DataFrame([_current_row(1, "Klay Thompson", 3, fg3m=6, fg3a=12)])
    thin_window = pl.DataFrame([_current_row(1, "Klay Thompson", 3, fg3m=6, fg3a=12)])
    thick_current = pl.DataFrame([_current_row(1, "Klay Thompson", 20, fg3m=45, fg3a=90)])
    thick_window = pl.DataFrame([_current_row(1, "Klay Thompson", 20, fg3m=45, fg3a=90)])

    thin = compute_regression_groups(
        thin_current, baseline, {1: 3}, players_df, 2, thin_window, 'form'
    )
    thick = compute_regression_groups(
        thick_current, baseline, {1: 20}, players_df, 2, thick_window, 'form'
    )

    # Same 10pp gap in both; only the larger sample clears |z| >= 1.5.
    assert thin == []
    assert thick[0].stats[0].z == pytest.approx(1.77, abs=0.02)


def test_form_mode_skips_players_with_no_window_games():
    current = pl.DataFrame([_current_row(1, "Klay Thompson", 30, fg3m=100, fg3a=300)])
    baseline = pl.DataFrame([_current_row(1, "Klay Thompson", 60, fg3m=140, fg3a=400)])
    window = pl.DataFrame([_current_row(999, "Someone Else", 5, fg3m=10, fg3a=20)])

    groups = compute_regression_groups(
        current, baseline, {1: 0}, _form_players_df(), 2, window, 'form'
    )

    assert groups == []


def test_season_mode_output_unchanged_when_mode_is_explicit():
    current, baseline, players_df = _regression_case()
    window = pl.DataFrame([_current_row(9, "Klay Thompson", 5, fg3m=12, fg3a=30)])

    default_groups = compute_regression_groups(current, baseline, {9: 6}, players_df, 2, window)
    explicit_groups = compute_regression_groups(
        current, baseline, {9: 6}, players_df, 2, window, 'season'
    )

    assert default_groups == explicit_groups
    assert all(s.z is None for g in explicit_groups for s in g.stats)


def test_zero_baseline_seasons_judges_form_against_this_season_only():
    # prior seasons exist but must be ignored: baseline is 70/240 from the
    # pre-window games alone, not pooled with the 140/400 prior rows.
    current = pl.DataFrame([_current_row(1, "Klay Thompson", 30, fg3m=100, fg3a=300)])
    baseline = pl.DataFrame([_current_row(1, "Klay Thompson", 60, fg3m=140, fg3a=400)])
    window = pl.DataFrame([_current_row(1, "Klay Thompson", 6, fg3m=30, fg3a=60)])

    pooled = compute_regression_groups(
        current, baseline, {1: 6}, _form_players_df(), 2, window, 'form'
    )
    this_season = compute_regression_groups(
        current, pl.DataFrame(), {1: 6}, _form_players_df(), 0, window, 'form'
    )

    assert next(s for s in pooled[0].stats if s.stat == "3P%").baseline_pct == pytest.approx(210 / 640 * 100)
    assert next(s for s in this_season[0].stats if s.stat == "3P%").baseline_pct == pytest.approx(70 / 240 * 100)


def test_zero_baseline_seasons_is_rejected_for_season_mode():
    assert _normalize_baseline_seasons(0, 'form') == 0
    assert _normalize_baseline_seasons(0, 'season') == 2
    assert _normalize_baseline_seasons(1, 'form') == 1
    assert _normalize_baseline_seasons(9, 'form') == 2


class TestTTLLRUCache:
    def test_evicts_past_maxsize(self):
        cache = _TTLLRUCache(maxsize=2, ttl=timedelta(hours=1))
        cache.set('a', 1)
        cache.set('b', 2)
        cache.set('c', 3)

        assert cache.get('a') is None
        assert cache.get('b') == 2
        assert cache.get('c') == 3

    def test_lru_evicts_least_recently_used_not_oldest_insertion(self):
        cache = _TTLLRUCache(maxsize=2, ttl=timedelta(hours=1))
        cache.set('a', 1)
        cache.set('b', 2)
        cache.get('a')  # touch 'a' -> 'b' becomes the least-recently-used
        cache.set('c', 3)

        assert cache.get('b') is None
        assert cache.get('a') == 1
        assert cache.get('c') == 3

    def test_ttl_expiry_on_read(self):
        cache = _TTLLRUCache(maxsize=10, ttl=timedelta(milliseconds=20))
        cache.set('a', 1)
        cache._data['a'] = (1, datetime.now() - timedelta(seconds=1))

        assert cache.get('a') is None

    def test_sweep_on_write_clears_expired_entries(self):
        cache = _TTLLRUCache(maxsize=10, ttl=timedelta(milliseconds=20))
        cache.set('a', 1)
        cache._data['a'] = (1, datetime.now() - timedelta(seconds=1))
        cache.set('b', 2)

        assert len(cache._data) == 1
        assert 'a' not in cache._data
        assert 'b' in cache._data


class TestCachePresetResponse:
    def test_non_preset_window_is_not_cached(self):
        svc = TrendService()
        cache: dict = {}
        svc._cache_preset_response(cache, 45, 45, 'response')

        assert cache == {}

    def test_preset_window_is_cached(self):
        svc = TrendService()
        cache: dict = {}
        svc._cache_preset_response(cache, 15, 15, 'response')

        assert cache[15]['data'] == 'response'


class TestNormalizeWindowDays:
    def test_below_min_clamps_up(self):
        assert _normalize_window_days(1) == MIN_RECENCY_WINDOW_DAYS

    def test_above_max_clamps_down(self):
        assert _normalize_window_days(500) == MAX_RECENCY_WINDOW_DAYS

    def test_off_preset_value_is_honoured(self):
        assert _normalize_window_days(21) == 21

    def test_min_boundary_passes_through(self):
        assert _normalize_window_days(MIN_RECENCY_WINDOW_DAYS) == MIN_RECENCY_WINDOW_DAYS

    def test_max_boundary_passes_through(self):
        assert _normalize_window_days(MAX_RECENCY_WINDOW_DAYS) == MAX_RECENCY_WINDOW_DAYS


@pytest.mark.asyncio
class TestHoistedInputs:
    async def test_season_shooting_reused_across_multiple_windows(self, monkeypatch):
        svc = TrendService()
        anchor = date(2026, 1, 15)
        monkeypatch.setattr(trend_service, 'get_season_anchor_date', AsyncMock(return_value=anchor))
        monkeypatch.setattr(svc._db, 'get_games_since', AsyncMock(return_value={}))

        season_calls = []

        async def fake_shooting(seasons, start=None, end=None):
            if start == settings.season_start:
                season_calls.append((start, end))
            return pl.DataFrame()

        monkeypatch.setattr(svc._db, 'aggregate_shooting_by_player', fake_shooting)

        players_df = _empty_players_df()
        for window_days in (7, 15, 30):
            await svc.get_minutes_movers(players_df, window_days)

        assert len(season_calls) == 1

    async def test_season_usage_reused_across_multiple_windows(self, monkeypatch):
        svc = TrendService()
        anchor = date(2026, 1, 15)
        monkeypatch.setattr(trend_service, 'get_season_anchor_date', AsyncMock(return_value=anchor))
        monkeypatch.setattr(svc._db, 'get_games_since', AsyncMock(return_value={}))

        usage_calls = []

        async def fake_usage(season, start, end):
            usage_calls.append((season, start, end))
            return pl.DataFrame()

        monkeypatch.setattr(svc._db, 'get_usage_components', fake_usage)

        players_df = _empty_players_df()
        for window_days in (7, 15, 30):
            await svc.get_usage_role(players_df, window_days)

        assert len(usage_calls) == 1


@pytest.mark.asyncio
class TestAnchorInvalidation:
    async def test_anchor_change_clears_caches_and_recomputes(self, monkeypatch):
        svc = TrendService()
        anchor_a = date(2026, 1, 15)
        anchor_b = date(2026, 1, 16)
        monkeypatch.setattr(
            trend_service, 'get_season_anchor_date', AsyncMock(side_effect=[anchor_a, anchor_a, anchor_b])
        )
        monkeypatch.setattr(svc._db, 'get_games_since', AsyncMock(return_value={}))

        season_calls = []

        async def fake_shooting(seasons, start=None, end=None):
            if start == settings.season_start:
                season_calls.append(end)
            return pl.DataFrame()

        monkeypatch.setattr(svc._db, 'aggregate_shooting_by_player', fake_shooting)

        players_df = _empty_players_df()
        await svc.get_minutes_movers(players_df, 7)
        await svc.get_minutes_movers(players_df, 7)  # same anchor+window -> response cache hit
        await svc.get_minutes_movers(players_df, 7)  # anchor moved -> must recompute

        assert season_calls == [anchor_a, anchor_b]

    async def test_league_refs_reflects_different_end_within_same_season(self, monkeypatch):
        # Regression test for defect (3): _get_league_refs used to key/cache on
        # `season` alone and silently ignore `end`, so a second call with a
        # different `end` in the same season returned stale figures.
        svc = TrendService()

        async def fake_shooting(seasons, start=None, end=None):
            fgm = 10 + (end.day if end else 0)
            return pl.DataFrame({
                'fgm': [fgm], 'fga': [20],
                'ftm': [5], 'fta': [10],
                'fg3m': [3], 'fg3a': [9],
            })

        monkeypatch.setattr(svc._db, 'aggregate_shooting_by_player', fake_shooting)
        monkeypatch.setattr(svc._db, 'get_usage_components', AsyncMock(return_value=pl.DataFrame()))

        pct_1, _ = await svc._get_league_refs('2025-26', date(2026, 1, 1))
        pct_2, _ = await svc._get_league_refs('2025-26', date(2026, 1, 10))

        assert pct_1['FG%'] != pct_2['FG%']


@pytest.mark.asyncio
class TestInFlightCoalescing:
    async def test_concurrent_callers_on_same_key_share_one_db_call(self):
        svc = TrendService()
        call_count = 0

        async def fake_shooting(seasons, start=None, end=None):
            nonlocal call_count
            call_count += 1
            await asyncio.sleep(0.05)
            return pl.DataFrame({'fgm': [1]})

        with patch.object(svc._db, 'aggregate_shooting_by_player', fake_shooting):
            results = await asyncio.gather(*[
                svc._get_season_shooting('2025-26', date(2026, 1, 15)) for _ in range(10)
            ])

        assert call_count == 1
        assert all(r['fgm'][0] == 1 for r in results)

    async def test_raising_computation_propagates_to_waiters_and_clears_slot(self):
        svc = TrendService()
        call_count = 0

        async def flaky_shooting(seasons, start=None, end=None):
            nonlocal call_count
            call_count += 1
            await asyncio.sleep(0.02)
            if call_count == 1:
                raise RuntimeError('db exploded')
            return pl.DataFrame({'fgm': [1]})

        with patch.object(svc._db, 'aggregate_shooting_by_player', flaky_shooting):
            results = await asyncio.gather(
                *[svc._get_season_shooting('2025-26', date(2026, 1, 15)) for _ in range(5)],
                return_exceptions=True,
            )

            assert call_count == 1
            assert all(isinstance(r, RuntimeError) for r in results)
            assert svc._season_shooting_inflight == {}

            second = await svc._get_season_shooting('2025-26', date(2026, 1, 15))

        assert call_count == 2
        assert second['fgm'][0] == 1


# --- Category Movers -------------------------------------------------------

def _cat_games_df(player_id, player_name, older, recent, min_old=30.0, min_new=30.0, **flat):
    """older/recent: lists of PTS per game; every other category is held flat
    (overridable via **flat) so only PTS can move. recent games fall on/after
    date(2026, 1, 20)."""
    base = date(2026, 1, 1)
    cols = {"reb": 5.0, "ast": 3.0, "stl": 1.0, "blk": 1.0, "fg3m": 2.0, "p_tov": 2.0}
    cols.update(flat)
    rows = []
    for i, pts in enumerate(older):
        rows.append({"player_id": player_id, "player_name": player_name, "game_date": base + timedelta(days=i),
                     "p_min": min_old, "pts": pts, **cols})
    for i, pts in enumerate(recent):
        rows.append({"player_id": player_id, "player_name": player_name, "game_date": base + timedelta(days=19 + i),
                     "p_min": min_new, "pts": pts, **cols})
    return pl.DataFrame(rows)


_CAT_WINDOW_START = date(2026, 1, 19)


def _cat_players(name="Cat Mover", team=None):
    return _players_df([{"Name": name, "Pro Team": "DEN", "Positions": "SG,SF", "fantasy_team_name": team}])


def test_category_flags_big_points_jump():
    games = _cat_games_df(1, "Cat Mover", [10, 12, 8, 11, 9, 10, 12, 8, 10, 10], [20, 22, 18, 21])
    items = compute_category_movers(games, {1: 4}, _cat_players(), _CAT_WINDOW_START)
    assert len(items) == 1
    item = items[0]
    assert item.season_gp == 14 and item.window_gp == 4
    assert item.position == "SG" and item.fantasy_status == "FA"
    pts = next(s for s in item.stats if s.cat == "PTS")
    assert pts.window_avg == pytest.approx(20.25)
    assert pts.season_avg == pytest.approx((100 + 81) / 14)
    assert pts.delta == pytest.approx(20.25 - 181 / 14)
    assert pts.flagged
    # unchanged categories don't flag
    reb = next(s for s in item.stats if s.cat == "REB")
    assert reb.delta == pytest.approx(0.0) and not reb.flagged
    assert [s.cat for s in item.stats] == ["PTS", "REB", "AST", "3PM", "STL", "BLK", "TO"]


def test_category_reports_minutes_alongside_the_change():
    games = _cat_games_df(1, "Cat Mover", [10, 12, 8, 11, 9, 10, 12, 8, 10, 10], [20, 24, 16, 20],
                          min_old=15.0, min_new=30.0)
    item = compute_category_movers(games, {}, _cat_players(), _CAT_WINDOW_START)[0]
    assert item.season_mpg == pytest.approx((10 * 15 + 4 * 30) / 14)
    assert item.window_mpg == pytest.approx(30.0)
    pts = next(s for s in item.stats if s.cat == "PTS")
    assert pts.delta == pytest.approx(20 - 180 / 14)


def test_category_below_min_delta_not_flagged():
    # consistent change, but below the 3.0 PTS minimum
    games = _cat_games_df(1, "Cat Mover", [10, 11] * 5, [12, 13, 12, 13])
    assert compute_category_movers(games, {}, _cat_players(), _CAT_WINDOW_START) == []


def test_category_season_and_window_gp_gates():
    short_season = _cat_games_df(1, "Cat Mover", [10] * 4 + [12] * 3, [25, 25])  # 9 games
    assert compute_category_movers(short_season, {}, _cat_players(), _CAT_WINDOW_START) == []
    one_window_game = _cat_games_df(1, "Cat Mover", [10, 12] * 6, [30])
    assert compute_category_movers(one_window_game, {}, _cat_players(), _CAT_WINDOW_START) == []


def test_category_window_covering_whole_season_has_no_change():
    games = _cat_games_df(1, "Cat Mover", [], [10, 30] * 6)
    assert compute_category_movers(games, {}, _cat_players(), date(2025, 12, 1)) == []


def test_category_skips_unmatched_and_uses_team_name():
    games = _cat_games_df(1, "Cat Mover", [10, 12, 8, 11, 9, 10, 12, 8, 10, 10], [20, 22, 18, 21])
    assert compute_category_movers(games, {}, _cat_players(name="Someone Else"), _CAT_WINDOW_START) == []
    items = compute_category_movers(games, {}, _cat_players(team="Dunk Tank"), _CAT_WINDOW_START)
    assert items[0].fantasy_status == "Dunk Tank"


def test_category_empty_games_df_returns_empty_list():
    assert compute_category_movers(pl.DataFrame(), {}, pl.DataFrame(), _CAT_WINDOW_START) == []


@pytest.mark.asyncio
async def test_get_category_movers_reuses_usage_rows_and_stamps_league(service):
    games = _cat_games_df(1, "Cat Mover", [10, 12, 8, 11, 9, 10, 12, 8, 10, 10], [20, 22, 18, 21])
    with patch.object(service, "_db") as mock_db, \
         patch("app.services.trend_service.get_season_anchor_date", new_callable=AsyncMock) as mock_anchor:
        mock_anchor.return_value = date(2026, 6, 1)
        mock_db.get_usage_components = AsyncMock(return_value=games)
        mock_db.get_games_since = AsyncMock(return_value={})

        response = await service.get_category_movers(
            _cat_players(), 15, ["FG%", "FT%", "3PM", "REB", "PTS", "TO"], ["TO"]
        )
        await service.get_category_movers(_cat_players(), 15, ["PTS"], [])

        assert mock_db.get_usage_components.call_count == 1
        assert response.league_categories == ["3PM", "REB", "PTS", "TO"]
        assert response.reverse_categories == ["TO"]
        assert response.min_season_gp == 10 and response.min_window_gp == 2
        assert response.min_delta["PTS"] == 3.0
        assert not hasattr(response, "min_abs_z")


def test_category_min_season_gp_is_configurable():
    # 6 season games: below the default 10, enough once the gate is lowered to 5
    games = _cat_games_df(1, "Cat Mover", [10, 12], [20, 22, 18, 21], min_old=30.0)
    assert compute_category_movers(games, {}, _cat_players(), _CAT_WINDOW_START) == []
    items = compute_category_movers(games, {}, _cat_players(), _CAT_WINDOW_START, min_season_gp=5)
    assert len(items) == 1 and items[0].season_gp == 6


def test_usage_min_season_gp_is_configurable():
    games = _usage_games_df(1, "Ayo Dosunmu", [(5, 20)] * 5, [(10, 20)] * 5)  # 10 games
    players = _players_df([{"Name": "Ayo Dosunmu", "Pro Team": "CHI", "Positions": "PG", "fantasy_team_name": None}])
    window_start = date(2026, 1, 16)
    assert len(compute_usage_role(games, {}, players, window_start)) == 1
    assert compute_usage_role(games, {}, players, window_start, min_season_gp=11) == []


@pytest.mark.asyncio
async def test_trends_read_min_season_gp_from_settings(service, monkeypatch):
    monkeypatch.setattr(settings, "trends_min_season_gp", 5)
    games = _cat_games_df(1, "Cat Mover", [10, 12], [20, 22, 18, 21], min_old=30.0)
    with patch.object(service, "_db") as mock_db, \
         patch("app.services.trend_service.get_season_anchor_date", new_callable=AsyncMock) as mock_anchor:
        mock_anchor.return_value = date(2026, 6, 1)
        mock_db.get_usage_components = AsyncMock(return_value=games)
        mock_db.get_games_since = AsyncMock(return_value={})
        mock_db.aggregate_shooting_by_player = AsyncMock(return_value=pl.DataFrame())

        cats = await service.get_category_movers(_cat_players(), 15)
        usage = await service.get_usage_role(_cat_players(), 15)
        minutes = await service.get_minutes_movers(_cat_players(), 15)

    assert cats.min_season_gp == usage.min_season_gp == minutes.min_season_gp == 5


def test_trends_min_season_gp_defaults_to_ten():
    from app.config import Settings
    assert Settings.model_fields["trends_min_season_gp"].default == 10


def test_category_change_gate_is_the_minimum_either_direction():
    # a noisy scorer: the window drop clears the 3.0 minimum, so he is listed
    # (no spread-based filter), and the drop is kept as a negative change
    games = _cat_games_df(1, "Cat Mover", [30, 5, 28, 6, 25, 8, 27, 4, 26, 7], [8, 10, 6, 9])
    items = compute_category_movers(games, {}, _cat_players(), _CAT_WINDOW_START)
    pts = next(s for s in items[0].stats if s.cat == "PTS")
    assert pts.flagged and pts.delta < -3.0



class _CountingTrendDB:
    """Non-empty box-score reads, counted per method."""

    def __init__(self):
        self.calls: list[str] = []

    async def aggregate_shooting_by_player(self, seasons, start=None, end=None):
        self.calls.append("shooting")
        return pl.DataFrame([_current_row(1, "Klay Thompson", 20, fg3m=40, fg3a=100, fgm=90, fga=200)])

    async def get_games_since(self, since):
        self.calls.append("games_since")
        return {1: 5}

    async def get_usage_components(self, season, start, end):
        self.calls.append("usage")
        return pl.DataFrame()

    async def load_season_box_rows(self, season, since=None):
        return None   # the in-memory season unavailable: the game log reads the SQL below

    async def get_player_game_log(self, player_id, season, start, end):
        self.calls.append("game_log")
        return pl.DataFrame([{
            "player_name": "Klay Thompson", "game_date": date(2026, 1, 14), "matchup": "DAL vs. LAL",
            "p_min": 30.0, "fgm": 5.0, "fga": 10.0, "ftm": 2.0, "fta": 2.0, "fg3m": 3.0, "fg3a": 7.0,
            "pts": 15.0, "reb": 3.0, "ast": 2.0, "stl": 1.0, "blk": 0.0,
            "p_fga": 10.0, "p_fta": 2.0, "p_tov": 1.0, "t_fga": 88.0, "t_fta": 20.0, "t_tov": 12.0, "t_min": 240.0,
        }])


@pytest.mark.asyncio
class TestStoredDataCaches:
    """Box-score reads are kept until a box-score write (its data generation)
    or the 24h safety cap; the responses keep their 6h cadence."""

    @pytest.fixture
    def svc(self, monkeypatch):
        svc = TrendService()
        svc._db = _CountingTrendDB()
        monkeypatch.setattr(trend_service, 'get_season_anchor_date', AsyncMock(return_value=date(2026, 1, 15)))
        return svc

    async def test_an_expired_response_is_rebuilt_without_reading_the_database(self, svc):
        players = _empty_players_df()
        await svc.get_minutes_movers(players, 15)
        await svc.get_shooting_regression(players, 15)
        assert svc._db.calls.count("shooting") == 3   # season, the 15-day window, the baseline
        assert svc._db.calls.count("games_since") == 1

        svc._db.calls.clear()
        for cache, key in ((svc._minutes_cache, 15), (svc._regression_cache, (15, 2, 'season'))):
            cache[key]['ts'] = datetime.now() - timedelta(hours=7)
        await svc.get_minutes_movers(players, 15)
        await svc.get_shooting_regression(players, 15)
        assert svc._db.calls == []

    async def test_a_box_score_write_reads_again_with_the_same_anchor(self, svc):
        from app.utils import data_generation

        players = _empty_players_df()
        await svc.get_minutes_movers(players, 15)
        await svc.get_minutes_movers(players, 15)
        assert svc._db.calls == ["shooting", "shooting", "games_since"]

        data_generation.bump(data_generation.ESTIMATOR, data_generation.STANDINGS)   # other tables
        await svc.get_minutes_movers(players, 15)
        assert len(svc._db.calls) == 3

        data_generation.bump(data_generation.BOX_SCORES)   # e.g. a correction to an old night
        await svc.get_minutes_movers(players, 15)
        assert svc._db.calls[3:] == ["shooting", "shooting", "games_since"]

    async def test_the_safety_cap_reads_again(self, svc):
        players = _empty_players_df()
        await svc.get_minutes_movers(players, 15)
        svc._data_since = datetime.now() - trend_service._TREND_DATA_MAX_AGE - timedelta(minutes=1)
        await svc.get_minutes_movers(players, 15)
        assert svc._db.calls.count("shooting") == 4

    async def test_the_game_log_is_kept_past_six_hours_until_a_write(self, svc):
        from app.utils import data_generation

        assert trend_service._TREND_DATA_MAX_AGE >= timedelta(hours=12)
        first = await svc.get_player_game_log(1)
        reads = list(svc._db.calls)
        assert "game_log" in reads
        expires = svc._game_log_cache._data[(1, 15, 2, 'season')][1]
        assert expires - datetime.now() > timedelta(hours=12)
        assert await svc.get_player_game_log(1) is first
        assert svc._db.calls == reads

        data_generation.bump(data_generation.BOX_SCORES)
        again = await svc.get_player_game_log(1)
        assert again is not first and svc._db.calls.count("game_log") == 2

    async def test_a_read_that_straddles_a_write_is_not_kept(self, svc):
        from app.utils import data_generation

        real = svc._db.aggregate_shooting_by_player

        async def written_meanwhile(seasons, start=None, end=None):
            df = await real(seasons, start=start, end=end)
            data_generation.bump(data_generation.BOX_SCORES)   # the nightly lands mid-read
            return df

        svc._db.aggregate_shooting_by_player = written_meanwhile
        svc._sync_anchor(date(2026, 1, 15))
        await svc._get_window_shooting("2025-26", date(2026, 1, 1), date(2026, 1, 15))
        assert svc._window_shooting_cache == {}
        svc._db.aggregate_shooting_by_player = real
        svc._sync_anchor(date(2026, 1, 15))   # sees the write
        await svc._get_window_shooting("2025-26", date(2026, 1, 1), date(2026, 1, 15))
        assert list(svc._window_shooting_cache) == [date(2026, 1, 1)]


# --- Shooting Breakdown: luck test, FG% on this season's mix, shot-making ----------

def _two_stat_rows():
    # Prior: 2P 600/1200 (50%), 3P 300/800 (37.5%) -> plain FG 45%.
    # Now: 141/355 FG with 205 threes (58% of shots).
    current = pl.DataFrame([_current_row(1, "Sample Wing", 21, fg3m=68, fg3a=205, fgm=141, fga=355, ftm=77, fta=86)])
    baseline = pl.DataFrame([_current_row(1, "Sample Wing", 150, fg3m=300, fg3a=800, fgm=900, fga=2000, ftm=300, fta=350)])
    players_df = _players_df([{
        "Name": "Sample Wing", "Pro Team": "ATL", "Positions": "SF",
        "status": "FREEAGENT", "fantasy_team_name": None,
    }])
    return current, baseline, players_df


def test_season_rows_carry_luck_test_and_mix_adjusted_fg_baseline():
    current, baseline, players_df = _two_stat_rows()
    groups = compute_regression_groups(current, baseline, {1: 6}, players_df)
    stats = {s.stat: s for s in groups[0].stats}
    fg = stats["FG%"]
    share3 = 205 / 355
    expected_base = (0.5 * (1 - share3) + 0.375 * share3) * 100
    assert fg.baseline_adjusted and fg.baseline_plain_pct == pytest.approx(45.0)
    assert fg.baseline_pct == pytest.approx(expected_base)
    assert fg.dev == pytest.approx(141 / 355 * 100 - expected_base)
    assert fg.made == 141 and fg.attempts == 355
    sd = (expected_base / 100 * (1 - expected_base / 100) / 355) ** 0.5 * 100
    assert fg.sigma == pytest.approx(fg.dev / sd)
    three = stats["3P%"]
    assert not three.baseline_adjusted and three.baseline_plain_pct is None
    assert three.sigma is not None and three.made == 68
    assert fg.shot_making is None  # no shot layer given


def test_shot_making_lands_on_fg_rows_only():
    current, baseline, players_df = _two_stat_rows()
    sm = {1: {"shot_making": -6.0, "shot_making_sigma": -1.8, "xefg_change": 0.4}}
    groups = compute_regression_groups(current, baseline, {1: 6}, players_df, shot_making=sm)
    stats = {s.stat: s for s in groups[0].stats}
    assert stats["FG%"].shot_making == -6.0 and stats["FG%"].xefg_change == 0.4
    assert stats["3P%"].shot_making is None


def test_form_mode_rows_unchanged_by_season_fields():
    current, baseline, players_df = _two_stat_rows()
    window = current
    groups = compute_regression_groups(current, baseline, {1: 6}, players_df, 2, window, mode="form",
                                       shot_making={1: {"shot_making": -6.0}})
    assert len(groups) == 1
    for s in groups[0].stats:
        assert s.sigma is None and s.shot_making is None and not s.baseline_adjusted


class _FakeShots:
    def __init__(self, counts=None, quality=None, window_row=None):
        self._counts, self._quality, self._window_row = counts, quality, window_row
        self.windows = []  # the date windows the reads were asked for

    async def player_counts(self, pid, seasons, window=None):
        self.windows.append(("counts", window))
        return self._counts

    async def quality(self, seasons):
        return self._quality

    async def window_quality(self, pid, seasons, start, end):
        self.windows.append(("quality", (start, end)))
        return self._window_row

    async def league_counts(self, season):
        return pl.DataFrame([("rim", "layup", 1000, 600)], schema=["zone", "type_group", "fga", "fgm"], orient="row")

    async def player_points(self, pid, season, window=None):
        self.windows.append(("points", window))
        return [(25, 1, 1, 0), (3, 5, 0, 1)]


@pytest.mark.asyncio
async def test_shooting_breakdown_without_shot_tables(service, monkeypatch):
    current, baseline, _ = _two_stat_rows()
    monkeypatch.setattr(TrendService, "_shots", property(lambda self: _FakeShots(counts=None)))
    with patch.object(service, "_db") as mock_db, \
         patch("app.services.trend_service.get_season_anchor_date", new_callable=AsyncMock) as mock_anchor:
        mock_anchor.return_value = date(2026, 12, 7)
        mock_db.aggregate_shooting_by_player = AsyncMock(side_effect=lambda seasons, **kw: current if len(seasons) == 1 and "start" in kw else baseline)
        response = await service.get_shooting_breakdown(1)
        assert response.player_name == "Sample Wing" and response.games == 21
        assert [s.stat for s in response.stats] == ["FG%", "FT%", "3P%"]
        assert [b.baseline_seasons for b in response.stats[0].baselines] == [2, 1]
        assert response.stats[0].baselines[0].adjusted
        assert response.shots is None
        assert await service.get_shooting_breakdown(2) is None  # no games this season


@pytest.mark.asyncio
async def test_shooting_breakdown_with_shots(service, monkeypatch):
    current, baseline, _ = _two_stat_rows()
    counts = pl.DataFrame([
        ("2025-26", "rim", "layup", 100, 60), ("2026-27", "rim", "layup", 40, 22),
        ("2026-27", "ab3", "jump", 60, 20),
    ], schema=["season", "zone", "type_group", "fga", "fgm"], orient="row")
    quality = pl.DataFrame([("2026-27", 1, 100, 42, 20, 52.0, 9.0)],
                           schema=["season", "espn_player_id", "fga", "fgm", "fg3m", "xefg", "xefg_var"], orient="row")
    monkeypatch.setattr(TrendService, "_shots", property(lambda self: _FakeShots(counts, quality)))
    monkeypatch.setattr(settings, "season_id", 2027)
    with patch.object(service, "_db") as mock_db, \
         patch("app.services.trend_service.get_season_anchor_date", new_callable=AsyncMock) as mock_anchor:
        mock_anchor.return_value = date(2026, 12, 7)
        mock_db.aggregate_shooting_by_player = AsyncMock(side_effect=lambda seasons, **kw: current if len(seasons) == 1 and "start" in kw else baseline)
        response = await service.get_shooting_breakdown(1)
    layer = response.shots
    assert layer.seasons == ["2025-26", "2026-27"] and layer.games == [150, 21]
    rim = next(z for z in layer.zones if z.key == "rim")
    assert rim.attempts == [100, 40] and rim.league_pct == pytest.approx(60.0)
    assert layer.quality[1].shot_making == pytest.approx((42 + 10) / 100 * 100 - 52.0)
    assert layer.quality[0].attempts == 0
    assert layer.points == [[25, 1, 1, 0], [3, 5, 0, 1]]
    assert layer.fg_now == pytest.approx(141 / 355 * 100)


def _window_rows():
    """This season (21 games) and a last-15-days window inside it (6 games)."""
    current, baseline, _ = _two_stat_rows()
    window = pl.DataFrame([_current_row(1, "Sample Wing", 6, fg3m=15, fg3a=50, fgm=36, fga=95, ftm=20, fta=22)])
    return current, baseline, window


def _db_side_effect(current, baseline, window, w_start):
    """aggregate_shooting_by_player: the season aggregate starts at season_start,
    a time-frame aggregate at w_start, prior seasons have no dates."""
    def pick(seasons, **kw):
        if len(seasons) == 1 and kw.get("start") == w_start:
            return window
        if len(seasons) == 1 and "start" in kw:
            return current
        return baseline
    return pick


@pytest.mark.asyncio
async def test_shooting_breakdown_time_frame(service, monkeypatch):
    from app.models.player import StatTimePeriod
    current, baseline, window = _window_rows()
    counts = pl.DataFrame([("2025-26", "rim", "layup", 100, 60), ("2026-27", "rim", "layup", 30, 15)],
                          schema=["season", "zone", "type_group", "fga", "fgm"], orient="row")
    quality = pl.DataFrame([("2025-26", 1, 100, 60, 0, 58.0, 9.0), ("2026-27", 1, 355, 141, 68, 55.0, 2.0)],
                           schema=["season", "espn_player_id", "fga", "fgm", "fg3m", "xefg", "xefg_var"], orient="row")
    window_row = {"fga": 95, "fgm": 36, "fg3a": 50, "fg3m": 15, "xefg": 54.0, "xefg_var": 12.0}
    shots = _FakeShots(counts, quality, window_row)
    monkeypatch.setattr(TrendService, "_shots", property(lambda self: shots))
    monkeypatch.setattr(settings, "season_id", 2027)
    anchor = date(2026, 12, 7)
    w_start = date(2026, 11, 23)  # last 15 days, inclusive of the anchor
    with patch.object(service, "_db") as mock_db, \
         patch("app.services.trend_service.get_season_anchor_date", new_callable=AsyncMock) as mock_anchor:
        mock_anchor.return_value = anchor
        mock_db.aggregate_shooting_by_player = AsyncMock(side_effect=_db_side_effect(current, baseline, window, w_start))
        response = await service.get_shooting_breakdown(1, StatTimePeriod.LAST_15)
        season = await service.get_shooting_breakdown(1)

    assert response.time_period == "last_15"
    assert (response.period_start, response.period_end) == ("2026-11-23", "2026-12-07")
    assert response.games == 6
    fg = response.stats[0]
    assert (fg.made, fg.attempts) == (36, 95)
    # the FG% Baseline uses the time frame's mix of 2s and 3s
    share3 = 50 / 95
    assert fg.baselines[0].pct == pytest.approx((0.5 * (1 - share3) + 0.375 * share3) * 100)
    layer = response.shots
    assert layer.games == [150, 6]
    assert layer.fg_now == pytest.approx(36 / 95 * 100)
    # last season from the stored row, the time frame from the window query
    assert layer.quality[0].xefg == pytest.approx(58.0)
    assert layer.quality[1].xefg == pytest.approx(54.0) and layer.quality[1].attempts == 95
    assert ("counts", (w_start, anchor)) in shots.windows and ("points", (w_start, anchor)) in shots.windows
    # the season view is its own cache entry, unchanged
    assert season.time_period == "season" and season.games == 21 and season.shots.quality[1].xefg == pytest.approx(55.0)


@pytest.mark.asyncio
async def test_shooting_breakdown_time_frame_without_games(service, monkeypatch):
    from app.models.player import StatTimePeriod
    current, baseline, _ = _window_rows()
    empty = pl.DataFrame([_current_row(9, "Someone Else", 3, fg3m=1, fg3a=3, fgm=5, fga=10, ftm=1, fta=1)])
    monkeypatch.setattr(TrendService, "_shots", property(lambda self: _FakeShots(counts=None)))
    with patch.object(service, "_db") as mock_db, \
         patch("app.services.trend_service.get_season_anchor_date", new_callable=AsyncMock) as mock_anchor:
        mock_anchor.return_value = date(2026, 12, 7)
        mock_db.aggregate_shooting_by_player = AsyncMock(side_effect=_db_side_effect(current, baseline, empty, date(2026, 12, 1)))
        response = await service.get_shooting_breakdown(1, StatTimePeriod.LAST_7)
    # he has games this season, none in the last 7 days: a response, not a 404
    assert response.player_name == "Sample Wing" and response.games == 0
    assert all(s.attempts == 0 and s.pct is None for s in response.stats)
    assert all(b.sigma is None for s in response.stats for b in s.baselines)
    assert response.shots is None


@pytest.mark.asyncio
async def test_time_frames_share_the_board_window_and_custom_dates_keep_their_own():
    """A stretch ending on the anchor (last 7/15/30 days) reuses the board's
    window read; custom dates ending earlier get one read, kept until a
    box-score write."""
    from app.utils import data_generation

    svc = TrendService()
    svc._db = _CountingTrendDB()
    anchor = date(2026, 1, 15)
    svc._sync_anchor(anchor)
    await svc._period_shooting("2025-26", date(2026, 1, 1), anchor, anchor)
    await svc._get_window_shooting("2025-26", date(2026, 1, 1), anchor)
    assert svc._db.calls == ["shooting"]

    for _ in range(2):
        await svc._period_shooting("2025-26", date(2026, 1, 1), date(2026, 1, 10), anchor)
    assert svc._db.calls == ["shooting", "shooting"]

    data_generation.bump(data_generation.BOX_SCORES)
    svc._sync_anchor(anchor)
    await svc._period_shooting("2025-26", date(2026, 1, 1), date(2026, 1, 10), anchor)
    assert svc._db.calls.count("shooting") == 3


@pytest.mark.asyncio
async def test_a_failed_read_does_not_empty_the_trends_until_the_next_box_scores(service):
    """The DB helpers return an empty frame when a read fails. Kept, the board
    and the movers stay empty for hours although the database is back."""
    from app.services import player_box_store

    season = pl.DataFrame([{"player_id": 1, "player_name": "P", "gp": 40, "min": 1200.0}])
    window = pl.DataFrame([{"player_id": 1, "player_name": "P", "gp": 5, "min": 190.0}])
    players_df = pl.DataFrame([{"Name": "P", "Pro Team": "DAL", "Positions": "SG", "fantasy_team_name": None}])
    down = True

    async def aggregate(seasons, start=None, end=None):
        if down:
            return pl.DataFrame()
        return window if start is not None and start > date(2026, 1, 1) else season

    with patch.object(service, "_db") as db, \
         patch.object(player_box_store, "usage_components", AsyncMock(side_effect=lambda *a: pl.DataFrame())), \
         patch("app.services.trend_service.get_season_anchor_date", AsyncMock(return_value=date(2026, 6, 1))):
        db.aggregate_shooting_by_player = AsyncMock(side_effect=aggregate)
        db.get_games_since = AsyncMock(return_value={})
        assert (await service.get_minutes_movers(players_df)).items == []
        assert (await service.get_usage_role(players_df)).items == []
        assert (await service._prior_shooting(2)).is_empty()

        down = False
        service._data_since -= timedelta(minutes=6)   # a few minutes later
        assert [i.player_id for i in (await service.get_minutes_movers(players_df)).items] == [1]
        assert not (await service._prior_shooting(2)).is_empty()
