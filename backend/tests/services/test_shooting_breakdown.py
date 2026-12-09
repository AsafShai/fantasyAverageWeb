import polars as pl
import pytest

from app.services import shooting_breakdown as sbd
from app.services.trend_service import _STAT_SPECS, _shot_making_by_player

SEASONS = ["2025-26", "2026-27"]


def _row(**kw):
    base = dict(player_id=1, player_name="P", gp=21, fgm=141, fga=355, ftm=77, fta=86, fg3m=68, fg3a=205)
    base.update(kw)
    return base


def test_stat_lines_carry_both_baselines_with_luck_test():
    current = _row()
    prior2 = _row(gp=150, fgm=900, fga=2000, fg3m=300, fg3a=800, ftm=300, fta=350)
    prior1 = _row(gp=78, fgm=550, fga=1200, fg3m=250, fg3a=630, ftm=150, fta=170)
    lines = sbd.stat_lines(current, {2: prior2, 1: prior1}, _STAT_SPECS)
    assert [line.stat for line in lines] == ["FG%", "FT%", "3P%"]
    fg = lines[0]
    assert fg.made == 141 and fg.attempts == 355 and fg.attempts_per_game == pytest.approx(355 / 21)
    assert [b.baseline_seasons for b in fg.baselines] == [2, 1]
    two = fg.baselines[0]
    # FG% Baseline on this season's mix: prior 2P 600/1200, 3P 300/800, now 205/355 threes
    share3 = 205 / 355
    assert two.adjusted and two.plain_pct == pytest.approx(45.0)
    assert two.pct == pytest.approx((0.5 * (1 - share3) + 0.375 * share3) * 100)
    assert two.normal_low < two.pct < two.normal_high
    assert two.sigma < 0 and two.enough
    ft = lines[1]
    assert not ft.baselines[0].adjusted and ft.baselines[0].plain_pct is None
    assert ft.baselines[0].pct == pytest.approx(300 / 350 * 100)


def test_rookie_has_no_baseline():
    (fg, *_rest) = sbd.stat_lines(_row(), {2: None, 1: None}, _STAT_SPECS)
    b = fg.baselines[0]
    assert b.pct is None and b.sigma is None and not b.enough and b.attempts == 0


def _counts(rows):
    return pl.DataFrame(rows, schema=["season", "zone", "type_group", "fga", "fgm"], orient="row")


def test_zone_lines_types_league_and_other():
    player = _counts([
        ("2025-26", "rim", "layup", 261, 162), ("2026-27", "rim", "layup", 65, 37),
        ("2025-26", "rim", "dunk", 12, 11), ("2026-27", "rim", "dunk", 2, 2),
        ("2025-26", "rim", "hook", 2, 0), ("2026-27", "rim", "hook", 1, 1),          # 3 shots: Other
        ("2025-26", "c3", "jump", 150, 72), ("2026-27", "c3", "jump", 50, 15),
        ("2026-27", "c3", "jump_moving", 7, 3),                                      # merges into Catch-and-shoot
        ("2025-26", "ab3", "jump_dribble", 161, 52), ("2026-27", "ab3", "jump_dribble", 53, 17),
    ])
    league = pl.DataFrame([
        ("rim", "layup", 1000, 600), ("rim", "dunk", 200, 180), ("rim", "hook", 50, 25),
        ("c3", "jump", 400, 150), ("ab3", "jump_dribble", 300, 100),
    ], schema=["zone", "type_group", "fga", "fgm"], orient="row")
    zones = {z.key: z for z in sbd.zone_lines(player, SEASONS, league)}
    rim = zones["rim"]
    assert rim.attempts == [275, 68] and rim.made == [173, 40]
    assert rim.league_pct == pytest.approx(805 / 1250 * 100)
    assert [t.kind for t in rim.types] == ["Layup", "Dunk", "Other"]
    assert rim.types[-1].attempts == [2, 1] and rim.types[-1].league_pct == pytest.approx(50.0)
    c3 = zones["c3"]
    assert [t.kind for t in c3.types] == ["Catch-and-shoot"] and c3.types[0].attempts == [150, 57]
    assert zones["smr"].attempts == [0, 0] and zones["smr"].types == [] and zones["smr"].league_pct is None

    threes = sbd.three_lines(player, SEASONS, league)
    assert [(t.kind, t.attempts) for t in threes] == [("Catch-and-shoot", [150, 57]), ("Off the dribble", [161, 53])]


def test_mix_effect_is_pure_area_mix():
    # Same area FG% both seasons; more threes now -> the whole change is the mix.
    player = _counts([
        ("2025-26", "rim", "layup", 100, 60), ("2025-26", "ab3", "jump", 100, 35),
        ("2026-27", "rim", "layup", 50, 30), ("2026-27", "ab3", "jump", 150, 52),
    ])
    zones = sbd.zone_lines(player, SEASONS, None)
    assert sbd.mix_effect(zones) == pytest.approx((0.25 * 60 + 0.75 * 35) - 47.5)


def test_shot_making_and_quality_line():
    efg, sm, sig = sbd.shot_making(354, 141, 68, 55.48, 11.15)
    assert efg == pytest.approx((141 + 34) / 354 * 100)
    assert sm == pytest.approx(efg - 55.48) and sig == pytest.approx(sm / 11.15 ** 0.5)
    small = sbd.quality_line("2026-27", dict(fga=20, fgm=9, fg3m=2, xefg=50.0, xefg_var=60.0))
    assert small.efg is not None and small.shot_making is None and small.xefg is None


def test_shot_making_by_player_for_the_board():
    q = pl.DataFrame([
        ("2025-26", 1, 1196, 547, 251, 55.08, 3.18),
        ("2026-27", 1, 354, 141, 68, 55.48, 11.15),
        ("2026-27", 2, 30, 10, 2, 50.0, 40.0),  # too few shots: left out
    ], schema=["season", "espn_player_id", "fga", "fgm", "fg3m", "xefg", "xefg_var"], orient="row")
    out = _shot_making_by_player(q, SEASONS)
    assert set(out) == {1}
    assert out[1]["shot_making"] == pytest.approx(-6.04, abs=0.01)
    assert out[1]["xefg_change"] == pytest.approx(0.40)


def test_shot_layer_none_without_shots():
    assert sbd.shot_layer(seasons=SEASONS, games=[78, 21], player_counts=None, league_counts=None,
                          quality_rows={}, points=None, fg_last=None, fg_now=None) is None
