from datetime import date, timedelta

from app.services.league_night import MIN_NIGHTS, score_league_night

CATS = ["FG%", "FT%", "3PM", "REB", "AST", "STL", "BLK", "PTS"]
START = date(2026, 10, 21)


def line(day: date, pts: float = 15, reb: float = 5, ast: float = 4, fgm: float = 6, fga: float = 13) -> dict:
    return {"game_date": day, "pts": pts, "reb": reb, "ast": ast, "fg3m": 2, "stl": 1, "blk": 0.5,
            "fgm": fgm, "fga": fga, "ftm": 3, "fta": 4}


def season(nights: int, last: list[dict] | None = None) -> tuple[list[dict], date]:
    """``nights`` ordinary nights that wobble a little, then one more night."""
    rows = []
    for i in range(nights):
        day = START + timedelta(days=i)
        wobble = (i % 3) - 1
        rows += [line(day, pts=15 + wobble, reb=5 + wobble * 0.3) for _ in range(40)]
    night = START + timedelta(days=nights)
    rows += [dict(r, game_date=night) for r in (last or [line(night) for _ in range(40)])]
    return rows, night


def test_an_ordinary_night_scores_near_zero():
    rows, night = season(15)
    result = score_league_night(rows, night, CATS)
    assert result is not None
    assert abs(result["score"]) < 0.5
    assert result["lines"] == 40
    assert result["nights_compared"] == 15


def test_a_hot_night_scores_high_and_a_cold_one_low():
    hot, night = season(15, [line(START, pts=24, reb=8, ast=6, fgm=8) for _ in range(40)])
    cold, _ = season(15, [line(START, pts=9, reb=3, ast=2, fgm=4) for _ in range(40)])
    hot_score = score_league_night(hot, night, CATS)
    cold_score = score_league_night(cold, night, CATS)
    assert hot_score["score"] > 1 and hot_score["better_than_pct"] == 100
    assert cold_score["score"] < -1 and cold_score["better_than_pct"] == 0


def test_later_nights_do_not_count():
    rows, night = season(15)
    later = [line(night + timedelta(days=1), pts=40) for _ in range(40)]
    assert score_league_night(rows + later, night, CATS) == score_league_night(rows, night, CATS)


def test_too_few_earlier_nights_or_no_lines_is_none():
    rows, night = season(MIN_NIGHTS - 1)
    assert score_league_night(rows, night, CATS) is None
    rows, night = season(15)
    assert score_league_night(rows, night + timedelta(days=5), CATS) is None


def test_only_categories_the_lines_carry_are_scored():
    rows, night = season(15)
    assert score_league_night(rows, night, ["TO"]) is None
    assert score_league_night(rows, night, CATS + ["TO"]) == score_league_night(rows, night, CATS)
