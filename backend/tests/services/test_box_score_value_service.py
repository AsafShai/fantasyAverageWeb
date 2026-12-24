from datetime import date
from unittest.mock import AsyncMock, patch

import pytest

from app.services import box_score_value_service as svc
from app.services.box_score_value_service import category_stats, fantasy_nights_for, slate_values, stat_line


def _player(pid, name, minutes="30", pts="10", fg="4-8", fg3="1-3", ft="1-2", reb="5", ast="3",
            stl="1", blk="0", tov="2"):
    return {
        "player_id": pid, "name": name, "position": "G", "ejected": False,
        "min": minutes, "pts": pts, "fg": fg, "fg3": fg3, "ft": ft, "reb": reb, "ast": ast,
        "tov": tov, "stl": stl, "blk": blk, "oreb": "1", "dreb": "4", "pf": "2", "plus_minus": "+3", "usg": "28.1%",
    }


def _box(game_id, status, away_players, home_players):
    def team(abbr, players):
        return {"abbreviation": abbr, "logo": "", "starters": players, "bench": [], "did_not_play": []}
    return {"game_id": game_id, "status": status, "away": team("LAL", away_players), "home": team("UTAH", home_players)}


def test_stat_line_parses_made_attempted_and_keeps_zero_minute_lines():
    line = stat_line(_player("1", "A", fg="17-30", fg3="8-18", ft="10-11", pts="52"))
    assert line["FGM"] == 17 and line["FGA"] == 30
    assert line["3PM"] == 8 and line["FTA"] == 11 and line["PTS"] == 52
    blank = stat_line(_player("2", "B", minutes="0", pts="", fg="", fg3="", ft="", reb="", ast="", stl="", blk="", tov=""))
    assert blank["MIN"] == 0 and blank["PTS"] == 0 and blank["FGA"] == 0


def test_category_stats_key_the_line_by_category_code():
    stats = category_stats(stat_line(_player("1", "A", pts="52", fg="17-30", fg3="8-18", ft="10-11", tov="4")))
    assert stats["PTS"] == 52 and stats["3PM"] == 8 and stats["TO"] == 4 and stats["PPG"] == 52
    assert stats["FG%"] == pytest.approx(17 / 30) and stats["FT%"] == pytest.approx(10 / 11)
    assert stats["MIN"] == 30
    # No attempts: the percentage is 0, as in the players list.
    assert category_stats(stat_line(_player("2", "B", ft="0-0")))["FT%"] == 0


@pytest.mark.asyncio
async def test_slate_values_tags_owner_on_that_night_and_free_agents():
    svc.clear_box_score_value_cache()
    board = {"date": "2026-10-25", "games": [
        {"game_id": "100", "status": "final"},
        {"game_id": "200", "status": "final"},
    ]}
    boxes = {
        "100": _box("100", "final", [_player("1", "Luka", pts="52", fg="17-30")], [_player("2", "Bench Guy", pts="2")]),
        "200": _box("200", "final", [_player("3", "Quiet", minutes="0", pts="0", fg="0-0", fg3="0-0", ft="0-0", reb="0", ast="0", stl="0", tov="0")], []),
    }
    boxes["200"]["plays"] = [
        {"kind": "sub", "period": 4, "clock": "0:01.5", "athlete_ids": ["3", "4"]},
    ]
    with patch.object(svc, "scoreboard_for", AsyncMock(return_value=board)), \
         patch.object(svc, "boxscore_for", AsyncMock(side_effect=lambda gid: boxes[gid])), \
         patch.object(svc, "fantasy_roster_for", AsyncMock(return_value={1: {"team_id": 7, "slot": "PG"}})), \
         patch.object(svc, "_league_categories", AsyncMock(return_value=(["PTS", "FG%"], set()))), \
         patch.object(svc, "_fantasy_teams", AsyncMock(return_value=({7: "TTP"}, {7: "Trust the process"}))):
        result = await slate_values(date(2026, 10, 25))
    assert result["complete"] is True
    assert result["categories"] == ["PTS", "FG%"] and result["reverse_categories"] == []
    # Every non-DNP line, 0-minute ones too; the Z is the browser's to compute.
    luka, bench, quiet = result["players"]
    assert [luka["name"], bench["name"], quiet["name"]] == ["Luka", "Bench Guy", "Quiet"]
    assert "z" not in luka
    assert luka["stats"]["PTS"] == 52 and quiet["stats"]["MIN"] == 0
    assert [luka[key] for key in ("usg", "oreb", "dreb", "pf", "plus_minus")] == ["28.1%", "1", "4", "2", "+3"]
    assert quiet["played_seconds"] == 1.5
    assert luka["fantasy_team"] == "TTP" and luka["fantasy_team_name"] == "Trust the process"
    assert luka["lineup_slot"] == "PG" and luka["started"] is True
    assert bench["fantasy_team"] is None
    assert bench["lineup_slot"] is None and bench["started"] is None
    assert luka["opponent_abbr"] == "UTAH" and bench["is_home"] is True
    assert result["fantasy_players"] == {
        "1": {
            "fantasy_team": "TTP",
            "fantasy_team_name": "Trust the process",
            "lineup_slot": "PG",
            "started": True,
        },
    }


def test_rounded_zero_seconds_does_not_count_substitutions_without_elapsed_time():
    box = {"plays": [
        {"kind": "sub", "period": 4, "clock": "0:02", "athlete_ids": ["1", "3"]},
        {"kind": "sub", "period": 4, "clock": "0:02", "athlete_ids": ["2", "1"]},
        {"kind": "sub", "period": 4, "clock": "0:01", "athlete_ids": ["3", "2"]},
    ]}
    assert svc._rounded_zero_seconds(box, {"1", "2", "4"}) == {"1": 0.0, "2": 1.0}


@pytest.mark.asyncio
async def test_slate_values_is_incomplete_while_a_game_is_live():
    svc.clear_box_score_value_cache()
    board = {"date": "2026-10-25", "games": [
        {"game_id": "100", "status": "final"},
        {"game_id": "200", "status": "scheduled"},
    ]}
    with patch.object(svc, "scoreboard_for", AsyncMock(return_value=board)), \
         patch.object(svc, "boxscore_for", AsyncMock(return_value=_box("100", "final", [_player("1", "A")], []))) as box, \
         patch.object(svc, "fantasy_roster_for", AsyncMock(return_value={})), \
         patch.object(svc, "_league_categories", AsyncMock(return_value=(["PTS"], set()))), \
         patch.object(svc, "_fantasy_teams", AsyncMock(return_value=({}, {}))):
        result = await slate_values(date(2026, 10, 25))
    assert result["complete"] is False
    assert result["players"][0]["on_court"] is False
    box.assert_awaited_once_with("100")


@pytest.mark.asyncio
async def test_slate_values_marks_bench_and_ir_slots():
    svc.clear_box_score_value_cache()
    board = {"date": "2026-10-25", "games": [{"game_id": "100", "status": "final"}]}
    roster = {
        1: {"team_id": 7, "slot": "BE"},
        2: {"team_id": 7, "slot": "IR"},
        3: {"team_id": 8, "slot": "UTIL"},
    }
    with patch.object(svc, "scoreboard_for", AsyncMock(return_value=board)), \
         patch.object(svc, "boxscore_for", AsyncMock(return_value=_box("100", "final", [_player("1", "A"), _player("2", "B")], [_player("3", "C")]))), \
         patch.object(svc, "fantasy_roster_for", AsyncMock(return_value=roster)), \
         patch.object(svc, "_league_categories", AsyncMock(return_value=(["PTS"], set()))), \
         patch.object(svc, "_fantasy_teams", AsyncMock(return_value=({7: "AAA", 8: "BBB"}, {7: "Team A", 8: "Team B"}))):
        result = await slate_values(date(2026, 10, 25))
    by_id = {row["player_id"]: row for row in result["players"]}
    assert by_id["1"]["started"] is False and by_id["1"]["lineup_slot"] == "BE"
    assert by_id["2"]["started"] is False and by_id["2"]["lineup_slot"] == "IR"
    assert by_id["3"]["started"] is True and by_id["3"]["lineup_slot"] == "UTIL"
    assert set(result["fantasy_players"]) == {"1", "2", "3"}


@pytest.mark.asyncio
async def test_slate_values_leave_out_the_nba_cup_final():
    # The Cup final is on the scoreboard but counts in no fantasy matchup.
    svc.clear_box_score_value_cache()
    board = {"date": "2026-12-11", "games": [{"game_id": "401909456", "status": "final", "counts": False}]}
    with patch.object(svc, "scoreboard_for", AsyncMock(return_value=board)), \
         patch.object(svc, "boxscore_for", AsyncMock(return_value=_box("401909456", "final", [_player("1", "A")], []))) as box, \
         patch.object(svc, "fantasy_roster_for", AsyncMock(return_value={1: {"team_id": 7, "slot": "PG"}})), \
         patch.object(svc, "_league_categories", AsyncMock(return_value=(["PTS"], set()))), \
         patch.object(svc, "_fantasy_teams", AsyncMock(return_value=({7: "TTP"}, {7: "Trust the process"}))):
        result = await slate_values(date(2026, 12, 11))
    assert result["players"] == [] and result["games_counted"] == 0
    box.assert_not_awaited()


@pytest.mark.asyncio
async def test_slate_values_marks_a_live_player_on_the_court():
    svc.clear_box_score_value_cache()
    board = {"date": "2026-10-25", "games": [{"game_id": "100", "status": "live"}]}
    playing = {**_player("1", "On Floor"), "on_court": True}
    sitting = {**_player("2", "On Bench"), "on_court": False}
    with patch.object(svc, "scoreboard_for", AsyncMock(return_value=board)), \
         patch.object(svc, "boxscore_for", AsyncMock(return_value=_box("100", "live", [playing], [sitting]))), \
         patch.object(svc, "fantasy_roster_for", AsyncMock(return_value={})), \
         patch.object(svc, "_league_categories", AsyncMock(return_value=(["PTS"], set()))), \
         patch.object(svc, "_fantasy_teams", AsyncMock(return_value=({}, {}))):
        result = await slate_values(date(2026, 10, 25))
    by_name = {row["name"]: row for row in result["players"]}
    assert by_name["On Floor"]["game_status"] == "live" and by_name["On Floor"]["on_court"] is True
    assert by_name["On Bench"]["on_court"] is False


@pytest.mark.asyncio
async def test_fantasy_nights_match_the_box_score_roster():
    night = date(2026, 11, 2)
    missed = date(2026, 11, 4)

    async def roster(day):
        if day == missed:
            return {}
        return {5160992: {"team_id": 7, "slot": "IR"}, 99: {"team_id": 8, "slot": "PG"}}

    with patch.object(svc, "_roster_on", side_effect=roster), \
         patch.object(svc, "_fantasy_teams", AsyncMock(return_value=({7: "DOR", 8: "TTP"}, {7: "DORELIT", 8: "Trust the process"}))):
        found = await fantasy_nights_for(5160992, [night, missed, night])
        free = await fantasy_nights_for(123, [night])
    assert found[night] == {
        "fantasy_team": "DOR",
        "fantasy_team_name": "DORELIT",
        "lineup_slot": "IR",
        "started": False,
    }
    assert found[missed] is None
    assert free[night]["fantasy_team"] is None and free[night]["started"] is None


@pytest.mark.asyncio
async def test_a_past_night_missing_a_box_or_its_rosters_is_not_kept_for_hours():
    """ESPN failing for one game's box (or the night's rosters) for a moment
    must not leave that game's players off the page for six hours."""
    from app.services.box_score_service import BoxScoreUnavailable

    board = {"date": "2026-10-25", "games": [
        {"game_id": "100", "status": "final"}, {"game_id": "200", "status": "final"}]}
    good = {"100": _box("100", "final", [_player("1", "A")], []), "200": _box("200", "final", [_player("2", "B")], [])}
    roster = {1: {"team_id": 7, "slot": "PG"}}

    async def ttl(box, rosters):
        svc.clear_box_score_value_cache()
        with patch.object(svc, "scoreboard_for", AsyncMock(return_value=board)), \
             patch.object(svc, "boxscore_for", AsyncMock(side_effect=box)), \
             patch.object(svc, "fantasy_roster_for", AsyncMock(return_value=rosters)), \
             patch.object(svc, "_league_categories", AsyncMock(return_value=(["PTS"], set()))), \
             patch.object(svc, "_fantasy_teams", AsyncMock(return_value=({7: "TTP"}, {7: "T"}))):
            before = svc.time.monotonic()
            await slate_values(date(2026, 10, 25))
        return svc._cache["2026-10-25"][0] - before

    def one_down(game_id):
        if game_id == "200":
            raise BoxScoreUnavailable("down")
        return good[game_id]

    assert await ttl(lambda gid: good[gid], roster) > 3600
    assert await ttl(one_down, roster) < 600
    assert await ttl(lambda gid: good[gid], {}) < 600
