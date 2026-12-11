from datetime import date
from unittest.mock import patch

from . import games, shots


def _play(pid="1", sh=True, sc=False, pa=2, ty="Jump Shot", xy=(25, 10), who=("100",), text="x misses 9-foot jumper", team="13"):
    return {
        "id": pid, "period": {"number": 1}, "team": {"id": team} if team else None,
        "type": {"text": ty}, "shootingPlay": sh, "scoringPlay": sc, "pointsAttempted": pa,
        "coordinate": {"x": xy[0], "y": xy[1]} if xy else None,
        "participants": [{"athlete": {"id": w}} for w in who], "text": text,
    }


def _rows(*plays):
    return shots.build_shot_rows("401", date(2026, 12, 1), "2026-27", {"plays": list(plays)})


def test_only_field_goal_attempts_count():
    rows = _rows(
        _play("1"),
        _play("2", pa=1, ty="Free Throw - 1 of 2"),          # free throw
        _play("3", sh=False, pa=0, ty="Defensive Rebound"),  # not a shot
        _play("4", ty="Heave", pa=3, xy=(25, 70), text="x misses 70-foot heave"),  # missed heave: not an FGA
        _play("5", ty="Heave", pa=3, sc=True, xy=(25, 70), text="x makes 70-foot heave"),  # made heave counts
    )
    assert [r["play_id"] for r in rows] == ["1", "5"]


def test_plays_without_usable_coordinate_or_shooter_are_skipped():
    rows = _rows(
        _play("1", xy=None),
        _play("2", xy=(-214748340, -214748365)),  # ESPN's "no location" sentinel
        _play("3", who=()),
        _play("4"),
    )
    assert [r["play_id"] for r in rows] == ["4"]


def test_zones_follow_the_whole_foot_distance_and_corner_rule():
    rows = _rows(
        _play("1", text="x makes 3-foot layup", ty="Layup Shot", sc=True),
        _play("2", text="x misses 4-foot jumper"),
        _play("3", text="x misses 13-foot jumper"),
        _play("4", text="x misses 14-foot jumper"),
        _play("5", pa=3, xy=(1, 8), text="x misses 22-foot three point jumper"),
        _play("6", pa=3, xy=(3, 9), text="x misses 23-foot three point jumper"),
    )
    assert [r["zone"] for r in rows] == ["rim", "smr", "smr", "lmr", "c3", "ab3"]
    assert [r["distance"] for r in rows] == [3, 4, 13, 14, 22, 23]


def test_distance_falls_back_to_the_coordinate():
    (row,) = _rows(_play("1", xy=(25, 11), text="x misses jumper"))
    assert row["distance"] == 10


def test_type_groups():
    cases = {
        "Driving Dunk Shot": "dunk", "Tip Shot": "tip", "Putback Layup Shot": "tip",
        "Driving Finger Roll Layup": "layup", "Alley Oop Layup shot": "layup",
        "Turnaround Hook Shot": "hook", "Floating Jump Shot": "floater",
        "Pullup Jump Shot": "jump_dribble", "Step Back Jump Shot": "jump_dribble",
        "Fade Away Jump Shot": "jump_dribble", "Running Jump Shot": "jump_moving", "Jump Shot": "jump",
    }
    assert {t: shots.type_group(t) for t in cases} == cases


def test_made_assisted_and_ids():
    (row,) = _rows(_play("9", sc=True, who=("100", "200"), text="x makes 25-foot three (y assists)", pa=3, xy=(25, 26)))
    assert row["made"] is True and row["assisted"] is True
    assert row["espn_player_id"] == 100 and row["team_id"] == 13 and row["game_id"] == "401"
    assert row["season"] == "2026-27" and row["game_date"] == date(2026, 12, 1)
    assert len(shots.shot_tuples([row])[0]) == len(shots.SHOT_COLUMNS)


def test_a_repeated_play_id_keeps_both_shots():
    rows = _rows(_play("341"), _play("341", text="y misses 6-foot jumper"), _play("341"))
    assert [r["play_id"] for r in rows] == ["341", "341-2", "341-3"]


def test_pooled_seasons():
    assert shots.pooled_seasons("2026-27") == ["2025-26", "2026-27"]
    assert shots.pooled_seasons("1999-00") == ["1998-99", "1999-00"]


def _event(event_id: int) -> dict:
    return {
        "id": str(event_id), "date": "2026-01-15T19:00Z",
        "season": {"type": games.REGULAR_SEASON_TYPE}, "status": {"type": {"completed": True}},
        "competitions": [{"competitors": [{"team": {"id": "13"}}, {"team": {"id": "30"}}], "notes": []}],
    }


def test_fetch_day_carries_shots_and_a_shots_error_keeps_the_box_rows(monkeypatch):
    events = [_event(1), _event(2)]
    monkeypatch.setattr(games.client, "scoreboard", lambda dates: {"events": events})
    monkeypatch.setattr(games.client, "game_summary", lambda event_id: {"plays": [_play("1")]})

    def box(event, summary):
        gid = event["id"]
        return [{"PLAYER_ID": 1, "GAME_ID": gid}], [{"TEAM_ID": 13, "GAME_ID": gid}, {"TEAM_ID": 30, "GAME_ID": gid}]

    real = shots.build_shot_rows

    def flaky(game_id, *args):
        if game_id == "2":
            raise TypeError("unexpected play shape")
        return real(game_id, *args)

    with patch.object(games, "build_game_rows", side_effect=box), patch.object(shots, "build_shot_rows", side_effect=flaky):
        day = games.fetch_day(date(2026, 1, 15))

    assert set(day.players["GAME_ID"]) == {"1", "2"}  # both games keep their box rows
    assert [s["game_id"] for s in day.shots] == ["1"]  # only game 1's shots
