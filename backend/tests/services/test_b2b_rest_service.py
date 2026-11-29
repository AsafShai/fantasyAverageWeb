from datetime import date

from app.services.b2b_rest_service import (
    B2bPair,
    DepthChartPlayerRef,
    ScheduleLeg,
    aggregate_team_b2b_rest,
    b2b_participation_detail,
    classify_b2b_leg_minutes,
    completed_b2b_pairs,
    next_b2b_in_days,
)


def _game(game_id: str, day: str, rest_days: int | None) -> dict:
    return {"game_id": game_id, "date": day, "rest_days": rest_days}


def test_completed_b2b_pairs_only_counts_finished_sets():
    games = [
        _game("g1", "2026-10-22", None),
        _game("g2", "2026-10-23", 0),
        _game("g3", "2026-10-25", 1),
        _game("g4", "2026-10-26", 0),
    ]
    today = date(2026, 10, 24)
    pairs = completed_b2b_pairs(games, today)
    assert len(pairs) == 1
    assert pairs[0].leg1.game_date == date(2026, 10, 22)
    assert pairs[0].leg2.game_date == date(2026, 10, 23)


def test_next_b2b_in_days_future_and_exhausted():
    games = [
        _game("g1", "2026-10-22", None),
        _game("g2", "2026-10-23", 0),
        _game("g3", "2026-10-28", 1),
        _game("g4", "2026-10-29", 0),
        _game("g5", "2026-11-05", 2),
        _game("g6", "2026-11-06", 0),
    ]
    assert next_b2b_in_days(games, date(2026, 10, 24)) == 4
    assert next_b2b_in_days(games, date(2026, 10, 28)) == 0
    assert next_b2b_in_days(games, date(2026, 11, 7)) is None


def test_completed_b2b_pairs_includes_both_when_today_after_second():
    games = [_game("g3", "2026-10-25", 1), _game("g4", "2026-10-26", 0)]
    pairs = completed_b2b_pairs(games, date(2026, 10, 27))
    assert len(pairs) == 1


def test_classify_b2b_leg_minutes_rules():
    assert classify_b2b_leg_minutes(None, None) == (False, False)
    assert classify_b2b_leg_minutes(20.0, None) == (True, True)
    assert classify_b2b_leg_minutes(None, 18.0) == (True, True)
    assert classify_b2b_leg_minutes(20.0, 0.0) == (True, True)
    assert classify_b2b_leg_minutes(20.0, 20.0) == (False, True)
    # Sub-15 on both legs still counts as playing both games; not a rest split.
    assert classify_b2b_leg_minutes(20.0, 12.0) == (False, True)
    assert classify_b2b_leg_minutes(12.0, 12.0) == (False, True)
    assert classify_b2b_leg_minutes(12.0, 6.0) == (False, True)
    # Sub-15 cameo + DNP does not count toward y or as a split.
    assert classify_b2b_leg_minutes(5.0, None) == (False, False)
    assert classify_b2b_leg_minutes(None, 8.0) == (False, False)
    assert classify_b2b_leg_minutes(14.0, 0.0) == (False, False)


def test_b2b_participation_detail_streaks():
    assert b2b_participation_detail(3, 3, [True, True, True]) == "Missed a game in all B2Bs"
    assert b2b_participation_detail(2, 3, [True, False, True]) == "Missed last B2B"
    assert b2b_participation_detail(1, 3, [False, False, True]) == "Missed last B2B"
    assert b2b_participation_detail(1, 3, [None, True, False, False]) == "Played last 2 B2Bs"
    assert b2b_participation_detail(2, 4, [True, True, False, True]) == "Missed last B2B"


def test_aggregate_team_b2b_rest_only_lists_true_sit_patterns():
    pairs = [
        B2bPair(ScheduleLeg("a", date(2026, 10, 22)), ScheduleLeg("b", date(2026, 10, 23))),
        B2bPair(ScheduleLeg("c", date(2026, 10, 28)), ScheduleLeg("d", date(2026, 10, 29))),
    ]
    depth = [
        DepthChartPlayerRef(1, "Star", "Questionable"),
        DepthChartPlayerRef(2, "Bench", "Out"),
        DepthChartPlayerRef(3, "Iron Man"),
    ]
    minutes = {
        1: {date(2026, 10, 22): 20.0},  # DNP leg 2
        2: {date(2026, 10, 28): 22.0, date(2026, 10, 29): 19.0},
        3: {date(2026, 10, 22): 30.0, date(2026, 10, 23): 30.0, date(2026, 10, 28): 30.0, date(2026, 10, 29): 30.0},
    }
    result = aggregate_team_b2b_rest(pairs, depth, minutes, {}, {})
    assert len(result) == 1
    assert result[0].player_id == 1
    assert result[0].sat_once == 1
    assert result[0].participated == 1
    assert result[0].injury_status == "Questionable"
    assert result[0].detail == "Missed a game in all B2Bs"
    assert result[0].b2b_pattern == (True,)
    assert result[0].participated == 1
    assert len(result[0].b2b_sets) == 1
    assert result[0].b2b_sets[0]["split"] is True
    assert result[0].b2b_sets[0]["b2b_index"] == 1
    assert result[0].b2b_sets[0]["legs"][0]["player_played"] is True
    assert result[0].b2b_sets[0]["legs"][1]["player_played"] is False

    games_by_id = {
        "a": {"date": "2026-10-22", "opponent_abbreviation": "GSW"},
        "b": {"date": "2026-10-23", "opponent_abbreviation": "SAC"},
    }
    results_by_id = {"a": {"won": True}, "b": {"won": False}}
    rich = aggregate_team_b2b_rest(pairs[:1], depth[:1], minutes, games_by_id, results_by_id)
    leg0 = rich[0].b2b_sets[0]["legs"][0]
    assert leg0["opponent_abbreviation"] == "GSW"
    assert leg0["won"] is True


def test_b2b_team_index_matches_team_schedule_not_player_row_order():
    pairs = [
        B2bPair(ScheduleLeg("a", date(2026, 10, 22)), ScheduleLeg("b", date(2026, 10, 23))),
        B2bPair(ScheduleLeg("c", date(2026, 10, 26)), ScheduleLeg("d", date(2026, 10, 27))),
        B2bPair(ScheduleLeg("e", date(2026, 10, 30)), ScheduleLeg("f", date(2026, 10, 31))),
    ]
    depth = [DepthChartPlayerRef(7, "Sasser")]
    minutes = {
        7: {
            date(2026, 10, 22): 20.0,  # team B2B #1 — split
            date(2026, 10, 30): 18.0,  # team B2B #3 — played leg 1 only
        },
    }
    result = aggregate_team_b2b_rest(pairs, depth, minutes, {}, {})
    assert len(result) == 1
    assert result[0].participated == 2
    assert result[0].b2b_team_indices == (1, 3)
    assert [s["b2b_index"] for s in result[0].b2b_sets] == [1, 3]