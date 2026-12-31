from datetime import UTC, date, datetime

import pytest

from app.services.box_score_service import (
    BoxScoreUnavailable,
    parse_boxscore,
    parse_scoreboard,
)
from app.services.with_without_service import usage_pct


def _usg(p_fga, p_fta, p_tov, p_min, t_fga, t_fta, t_tov, t_min) -> str:
    return f"{usage_pct(p_fga, p_fta, p_tov, p_min, t_fga, t_fta, t_tov, t_min):.1f}%"


def _team(team_id, abbr, name, short, home_away, score="0", winner=False, color="002B5C"):
    return {
        "homeAway": home_away,
        "score": score,
        "winner": winner,
        "records": [{"summary": "10-5"}],
        "linescores": [
            {"displayValue": "30"},
            {"displayValue": "28"},
            {"displayValue": "22"},
            {"displayValue": "25"},
            {"displayValue": "12"},
        ],
        "team": {
            "id": team_id,
            "abbreviation": abbr,
            "displayName": name,
            "shortDisplayName": short,
            "logo": f"https://example.com/{abbr}.png",
            "color": color,
        },
    }


def _athlete(player_id, name, stats, starter=False, dnp=False, reason="", active=False, ejected=False, jersey=""):
    return {
        "starter": starter,
        "didNotPlay": dnp,
        "reason": reason,
        "active": active,
        "ejected": ejected,
        "athlete": {"id": player_id, "displayName": name, "jersey": jersey, "position": {"abbreviation": "G"}},
        "stats": stats,
    }


def _summary():
    names = ["MIN", "PTS", "FG", "3PT", "FT", "REB", "AST", "TO", "STL", "BLK", "OREB", "DREB", "PF", "+/-"]
    starter = _athlete("1", "Starter One", ["34", "22", "8-16", "2-6", "4-4", "8", "5", "2", "1", "0", "1", "7", "2", "+5"], starter=True, active=True, jersey="15")
    bench = _athlete("2", "Bench Two", ["18", "9", "3-7", "1-3", "2-2", "3", "1", "1", "0", "1", "0", "3", "1", "-2"])
    dnp = _athlete("3", "Sit Out", [], dnp=True, reason="Coach's Decision", jersey="0")
    return {
        "gameInfo": {
            "attendance": 17867,
            "venue": {"fullName": "Delta Center", "address": {"city": "Salt Lake City"}},
        },
        "header": {
            "id": "100",
            "competitions": [{
                "id": "100",
                "date": "2026-10-26T02:00Z",
                "status": {"type": {"state": "post", "completed": True, "shortDetail": "Final"}},
                "venue": {"fullName": "Delta Center"},
                "broadcasts": [{"names": ["ESPN"]}],
                "competitors": [
                    _team("26", "UTAH", "Utah Jazz", "Jazz", "home", "117", False, "002B5C"),
                    _team("13", "LAL", "Los Angeles Lakers", "Lakers", "away", "129", True, "552583"),
                ],
            }],
        },
        "boxscore": {
            "players": [
                {"team": {"id": "13"}, "statistics": [{"names": names, "athletes": [starter, bench, dnp]}]},
                {"team": {"id": "26"}, "statistics": [{"names": names, "athletes": [starter]}]},
            ],
            "teams": [
                {
                    "team": {"id": "13"},
                    "statistics": [
                        {"name": "fieldGoalsMade-fieldGoalsAttempted", "displayValue": "48-90"},
                        {"name": "fieldGoalPct", "displayValue": "53.3"},
                        {"name": "threePointFieldGoalsMade-threePointFieldGoalsAttempted", "displayValue": "12-30"},
                        {"name": "threePointFieldGoalPct", "displayValue": "40.0"},
                        {"name": "freeThrowsMade-freeThrowsAttempted", "displayValue": "21-24"},
                        {"name": "freeThrowPct", "displayValue": "87.5"},
                        {"name": "totalRebounds", "displayValue": "45"},
                        {"name": "offensiveRebounds", "displayValue": "10"},
                        {"name": "defensiveRebounds", "displayValue": "35"},
                        {"name": "assists", "displayValue": "28"},
                        {"name": "steals", "displayValue": "8"},
                        {"name": "blocks", "displayValue": "4"},
                        {"name": "totalTurnovers", "displayValue": "12"},
                        {"name": "fouls", "displayValue": "18"},
                        {"name": "pointsInPaint", "displayValue": "52"},
                        {"name": "fastBreakPoints", "displayValue": "14"},
                        {"name": "largestLead", "displayValue": "16"},
                    ],
                }
            ],
        },
    }


def test_scoreboard_orders_away_first_and_hides_scheduled_scores():
    payload = {
        "events": [
            {
                "id": "200",
                "date": "2026-10-27T00:00Z",
                "status": {"type": {"state": "pre", "shortDetail": "7:00 PM EDT"}},
                "competitions": [{
                    "broadcasts": [{"names": ["NBA TV"]}],
                    "venue": {"fullName": "Arena"},
                    "competitors": [
                        _team("13", "LAL", "Los Angeles Lakers", "Lakers", "home"),
                        _team("26", "UTAH", "Utah Jazz", "Jazz", "away"),
                    ],
                }],
            },
            {
                "id": "100",
                "date": "2026-10-26T23:00Z",
                "status": {"type": {"state": "in", "shortDetail": "Q3 4:12"}},
                "competitions": [{
                    "competitors": [
                        _team("2", "BOS", "Boston Celtics", "Celtics", "away", "80"),
                        _team("1", "ATL", "Atlanta Hawks", "Hawks", "home", "77"),
                    ],
                }],
            },
        ]
    }
    board = parse_scoreboard(payload, date(2026, 10, 26))
    assert [game["game_id"] for game in board["games"]] == ["100", "200"]
    live = board["games"][0]
    assert live["status"] == "live"
    assert live["away"]["abbreviation"] == "BOS"
    assert live["away"]["score"] == 80
    assert live["away"]["winner"] is False
    scheduled = board["games"][1]
    assert scheduled["status"] == "scheduled"
    assert scheduled["away"]["abbreviation"] == "UTAH"
    assert scheduled["home"]["abbreviation"] == "LAL"
    assert scheduled["away"]["score"] is None
    assert scheduled["broadcast"] == "NBA TV"
    assert scheduled["home"]["color"] == "002B5C"
    assert live["counts"] is True and scheduled["counts"] is True


def _odds_board(odds, state="pre"):
    payload = {"events": [{
        "id": "401910232",
        "date": "2027-01-01T01:00Z",
        "status": {"type": {"state": state, "shortDetail": "8:00 PM EST"}},
        "competitions": [{
            "odds": odds,
            "competitors": [
                _team("13", "LAL", "Los Angeles Lakers", "Lakers", "away"),
                _team("3", "NO", "New Orleans Pelicans", "Pelicans", "home"),
            ],
        }],
    }]}
    return parse_scoreboard(payload, date(2026, 12, 31))["games"][0]["odds"]


def _book(**lines):
    return {"details": "LAL -12.5", "spread": 12.5, "overUnder": 226.5, **lines}


def test_scoreboard_has_the_lines_before_tip():
    assert _odds_board([_book()]) == {"home_spread": 12.5, "total": 226.5}


@pytest.mark.parametrize("state", ["in", "post"])
def test_scoreboard_drops_the_lines_once_a_game_starts(state):
    assert _odds_board([_book()], state) is None


def test_scoreboard_keeps_one_line_when_the_other_is_not_up():
    assert _odds_board([None, _book(overUnder=None)]) == {"home_spread": 12.5, "total": None}


@pytest.mark.parametrize("odds", [None, [], [None], [{"provider": {"id": "100"}}]])
def test_scoreboard_without_lines_has_no_odds(odds):
    assert _odds_board(odds) is None


def test_scoreboard_flags_the_nba_cup_final_as_not_counting():
    payload = {"events": [{
        "id": "401909456",
        "date": "2026-12-12T01:00Z",
        "status": {"type": {"state": "pre", "shortDetail": "8:00 PM EST"}},
        "competitions": [{
            "notes": [{"type": "event", "headline": "NBA Cup Championship"}],
            "competitors": [
                _team("24", "SA", "San Antonio Spurs", "Spurs", "away"),
                _team("2", "BOS", "Boston Celtics", "Celtics", "home"),
            ],
        }],
    }]}
    board = parse_scoreboard(payload, date(2026, 12, 11))
    assert board["games"][0]["counts"] is False


def test_boxscore_splits_lineup_and_labels_overtime():
    box = parse_boxscore(_summary(), "100")
    assert box["status"] == "final"
    assert box["status_detail"] == "Final"
    assert box["broadcast"] == "ESPN"
    assert box["venue"] == "Delta Center, Salt Lake City"
    assert box["attendance"] == 17867
    assert box["periods"] == ["1", "2", "3", "4", "OT"]
    assert box["away"]["abbreviation"] == "LAL"
    assert box["away"]["score"] == 129
    assert box["away"]["winner"] is True
    assert box["home"]["score"] == 117
    assert [player["name"] for player in box["away"]["starters"]] == ["Starter One"]
    assert [player["name"] for player in box["away"]["bench"]] == ["Bench Two"]
    assert box["away"]["did_not_play"] == [{
        "player_id": "3",
        "name": "Sit Out",
        "jersey": "0",
        "position": "G",
        "reason": "Coach's Decision",
    }]
    assert box["away"]["starters"][0]["jersey"] == "15"
    assert box["away"]["starters"][0]["fg"] == "8-16"
    assert box["away"]["starters"][0]["plus_minus"] == "+5"
    assert box["away"]["starters"][0]["on_court"] is False
    assert box["away"]["starters"][0]["ejected"] is False
    assert box["away"]["totals"]["fg"] == "48-90"
    assert box["away"]["totals"]["pts"] == "129"
    assert box["away"]["totals"]["min"] == "52"
    # Same Dean Oliver rate as Trends. Team minutes are the players who played (34 + 18).
    assert box["away"]["starters"][0]["usg"] == _usg(16, 4, 2, 34, 90, 24, 12, 52)
    assert box["away"]["bench"][0]["usg"] == _usg(7, 2, 1, 18, 90, 24, 12, 52)
    assert box["away"]["totals"]["usg"] == ""
    assert "usg" not in box["away"]["did_not_play"][0]
    # No team totals on this side, so possessions are this one player's line and usage is 20%.
    assert box["home"]["starters"][0]["usg"] == "20.0%"
    assert box["away"]["shooting"]["points_in_paint"] == "52"
    assert box["home"]["totals"]["fg"] == ""
    assert box["home"]["totals"]["reb"] == "8"


def test_usage_follows_a_live_box_and_stays_blank_before_tip():
    live = _summary()
    live["header"]["competitions"][0]["status"] = {"type": {"state": "in", "shortDetail": "Q1 8:00"}}
    athletes = live["boxscore"]["players"][0]["statistics"][0]["athletes"]
    athletes[0]["stats"][0] = "12:30"
    athletes.append(_athlete("4", "Just Checked In", ["0", "0", "0-0", "0-0", "0-0", "0", "0", "0", "0", "0", "0", "0", "0", "0"]))
    box = parse_boxscore(live, "100")
    # 12:30 is 12.5 minutes, and team minutes include that fraction plus the bench's 18.
    assert box["away"]["starters"][0]["usg"] == _usg(16, 4, 2, 12.5, 90, 24, 12, 30.5)
    assert box["away"]["bench"][0]["usg"] == _usg(7, 2, 1, 18, 90, 24, 12, 30.5)
    assert box["away"]["bench"][1]["usg"] == ""

    scheduled = _summary()
    scheduled["header"]["competitions"][0]["status"] = {"type": {"state": "pre", "shortDetail": "7:00 PM EDT"}}
    before = parse_boxscore(scheduled, "100")
    assert before["status"] == "scheduled"
    assert before["away"]["starters"][0]["usg"] == ""
    assert before["away"]["bench"][0]["usg"] == ""


def test_live_box_records_who_is_on_the_court():
    payload = _summary()
    payload["header"]["competitions"][0]["status"] = {"type": {"state": "in", "shortDetail": "Q3 4:12"}}
    athletes = payload["boxscore"]["players"][0]["statistics"][0]["athletes"]
    athletes[0]["active"] = True
    athletes[1]["active"] = False
    athletes[1]["ejected"] = True
    box = parse_boxscore(payload, "100")
    assert box["status"] == "live"
    assert [player["name"] for player in box["away"]["starters"]] == ["Starter One"]
    assert [player["name"] for player in box["away"]["bench"]] == ["Bench Two"]
    assert box["away"]["starters"][0]["on_court"] is True
    assert box["away"]["bench"][0]["on_court"] is False
    assert box["away"]["bench"][0]["ejected"] is True


def test_boxscore_keeps_the_play_by_play_in_order():
    payload = _summary()
    payload["plays"] = [
        {
            "id": "1",
            "text": "End of the 1st Quarter",
            "awayScore": 30,
            "homeScore": 28,
            "scoringPlay": False,
            "scoreValue": 0,
            "period": {"number": 1},
            "clock": {"displayValue": "0.0"},
            "wallclock": "2026-10-26T02:30:00Z",
            "type": {"text": "End Period"},
        },
        {
            "id": "2",
            "text": "Damian Lillard makes 21-foot pullup jump shot",
            "awayScore": 33,
            "homeScore": 28,
            "scoringPlay": True,
            "scoreValue": 3,
            "team": {"id": "13"},
            "period": {"number": 1},
            "clock": {"displayValue": "34.6"},
            "type": {"text": "Pullup Jump Shot"},
        },
        {"text": "   ", "period": {"number": 1}, "clock": {"displayValue": "1:00"}},
        "not-a-play",
        {
            "id": "3",
            "text": "Isaiah Collier enters the game for Darryn Peterson",
            "awayScore": 33,
            "homeScore": 28,
            "period": {"number": 2},
            "clock": {"displayValue": "8:12"},
            "team": {"id": 26},
            "type": {"text": "Substitution"},
            "participants": [{"athlete": {"id": 5001}}, {"athlete": {"id": "5002"}}, {"athlete": {}}, "junk"],
        },
    ]
    plays = parse_boxscore(payload, "100")["plays"]
    assert [play["text"] for play in plays] == [
        "End of the 1st Quarter",
        "Damian Lillard makes 21-foot pullup jump shot",
        "Isaiah Collier enters the game for Darryn Peterson",
    ]
    assert plays[0]["clock"] == "0:00"
    assert plays[0]["kind"] == "period"
    assert plays[0]["team_id"] == ""
    assert plays[0]["wallclock"] == "2026-10-26T02:30:00Z"
    assert plays[1]["clock"] == "0:34.6"
    assert plays[1]["wallclock"] == ""
    assert plays[1]["scoring"] is True
    assert plays[1]["points"] == 3
    assert plays[1]["team_id"] == "13"
    assert plays[1]["kind"] == "score"
    assert plays[1]["away_score"] == 33
    assert plays[2]["kind"] == "sub"
    assert plays[2]["clock"] == "8:12"
    assert plays[2]["team_id"] == "26"
    assert plays[2]["athlete_ids"] == ["5001", "5002"]
    assert plays[1]["athlete_ids"] == []


def test_boxscore_rejects_a_summary_without_teams():
    with pytest.raises(BoxScoreUnavailable):
        parse_boxscore({"header": {"competitions": [{"competitors": []}]}}, "9")


@pytest.mark.asyncio
async def test_a_bad_espn_box_is_not_fetched_again_right_away(monkeypatch):
    from app.services import box_score_service as svc

    svc.clear_box_score_cache()
    calls = {"n": 0}

    async def boom(url, params):
        calls["n"] += 1
        return {"not": "a box"}

    monkeypatch.setattr(svc, "_get_json", boom)
    with pytest.raises(BoxScoreUnavailable):
        await svc.boxscore_for("401")
    with pytest.raises(BoxScoreUnavailable):
        await svc.boxscore_for("401")
    assert calls["n"] == 1
    svc.clear_box_score_cache()


@pytest.mark.asyncio
async def test_concurrent_box_fetches_share_one_espn_call(monkeypatch):
    import asyncio

    from app.services import box_score_service as svc

    svc.clear_box_score_cache()
    calls = {"n": 0}

    async def slow(url, params):
        calls["n"] += 1
        await asyncio.sleep(0.05)
        return _summary()

    monkeypatch.setattr(svc, "_get_json", slow)
    first, second = await asyncio.gather(svc.boxscore_for("100"), svc.boxscore_for("100"))
    assert calls["n"] == 1
    assert first["game_id"] == second["game_id"] == "100"
    svc.clear_box_score_cache()


@pytest.mark.asyncio
async def test_the_scoreboard_and_a_box_come_from_the_mirror_when_espn_refuses_this_server(monkeypatch):
    """Staging, Dec 2026: site.api.espn.com answered every request with 403,
    while site.web.api.espn.com served the same scoreboard and summary."""
    import httpx

    from app.services import box_score_service as svc

    board_payload = {"events": [{
        "id": "100",
        "date": "2026-12-10T00:00Z",
        "status": {"type": {"state": "post", "completed": True, "shortDetail": "Final"}},
        "competitions": [{"competitors": [
            _team("2", "BOS", "Boston Celtics", "Celtics", "away", "110", winner=True),
            _team("1", "ATL", "Atlanta Hawks", "Hawks", "home", "100"),
        ]}],
    }]}
    asked: list[str] = []

    def espn(request: httpx.Request) -> httpx.Response:
        asked.append(f"{request.url.host}{request.url.path}")
        if request.url.host == "site.api.espn.com":
            return httpx.Response(403)
        if request.url.path.endswith("/scoreboard"):
            return httpx.Response(200, json=board_payload)
        return httpx.Response(200, json=_summary())

    svc.clear_box_score_cache()
    monkeypatch.setattr(svc, "_client", httpx.AsyncClient(transport=httpx.MockTransport(espn)))

    board = await svc.scoreboard_for(date(2026, 12, 9))
    box = await svc.boxscore_for("100")

    assert [game["game_id"] for game in board["games"]] == ["100"]
    assert box["away"]["abbreviation"] and box["home"]["abbreviation"]
    # One refusal, then the mirror for the scoreboard and straight to it for the box.
    assert asked == [
        "site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard",
        "site.web.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard",
        "site.web.api.espn.com/apis/site/v2/sports/basketball/nba/summary",
    ]
    svc.clear_box_score_cache()


# --- an older copy of the scoreboard ---------------------------------------------

def _board_event(away, home, state="in", detail="9:47 - 2nd"):
    return {
        "id": "100", "date": "2026-12-31T00:00Z",
        "status": {"type": {"state": state, "completed": state == "post", "shortDetail": detail}},
        "competitions": [{"competitors": [
            _team("3", "NOP", "New Orleans Pelicans", "Pelicans", "away", str(away)),
            _team("8", "DET", "Detroit Pistons", "Pistons", "home", str(home)),
        ]}],
    }


@pytest.mark.asyncio
async def test_an_older_scoreboard_does_not_take_a_live_score_back(monkeypatch):
    from app.services import box_score_service as svc

    answers = [
        _board_event(32, 34),
        _board_event(23, 31, detail="End of 1st"),              # an older copy, once
        _board_event(35, 34, detail="9:12 - 2nd"),
        _board_event(33, 34, detail="9:05 - 2nd"),              # points taken off ...
        _board_event(33, 34, detail="8:50 - 2nd"),              # ... and still off: a correction
        _board_event(101, 99, "post", "Final"),
        _board_event(99, 99, detail="0:04 - 4th"),              # over is over
    ]

    async def espn(_url, _params):
        return {"events": [answers.pop(0)]}

    svc.clear_box_score_cache()
    monkeypatch.setattr(svc, "_get_json", espn)
    monkeypatch.setattr(svc, "_scoreboard_limits", lambda *_: (0.0, 0.0))
    seen = []
    while answers:
        game = (await svc.scoreboard_for(date(2026, 12, 30)))["games"][0]
        seen.append((game["away"]["score"], game["home"]["score"], game["status_detail"]))
    svc.clear_box_score_cache()

    assert seen == [
        (32, 34, "9:47 - 2nd"), (32, 34, "9:47 - 2nd"), (35, 34, "9:12 - 2nd"), (35, 34, "9:12 - 2nd"),
        (33, 34, "8:50 - 2nd"), (101, 99, "Final"), (101, 99, "Final"),
    ]


# --- the current night ----------------------------------------------------------


def _night_game(status, start="2026-10-19T23:30Z", counts=True):
    return {"status": status, "start_time": start, "counts": counts}


def _nights(monkeypatch, today, boards, now=None):
    """ESPN as a dict of night -> games, with today pinned."""
    from app.services import box_score_service as svc

    asked: list[date] = []

    async def fake_scoreboard(day):
        asked.append(day)
        return {"date": day.isoformat(), "games": boards.get(day, [])}

    monkeypatch.setattr(svc, "scoreboard_for", fake_scoreboard)
    monkeypatch.setattr(svc, "_eastern_today", lambda: today)
    monkeypatch.setattr(svc, "_now", lambda: now or datetime(today.year, today.month, today.day, 12, tzinfo=svc.EASTERN))
    return svc, asked


@pytest.mark.asyncio
async def test_current_night_stays_on_last_night_until_tonights_first_tip(monkeypatch):
    svc, _ = _nights(monkeypatch, date(2026, 10, 19), {
        date(2026, 10, 18): [_night_game("final")],
        date(2026, 10, 19): [_night_game("scheduled", "2026-10-19T23:00Z"), _night_game("scheduled", "2026-10-20T02:00Z")],
    })
    night = await svc.current_night()
    assert night["date"] == "2026-10-18"
    assert night["next_tip"] == "2026-10-19T23:00Z"


@pytest.mark.asyncio
async def test_current_night_moves_on_at_the_first_tip_and_holds_through_midnight(monkeypatch):
    boards = {
        date(2026, 10, 18): [_night_game("final")],
        date(2026, 10, 19): [_night_game("live"), _night_game("scheduled", "2026-10-20T02:00Z")],
        date(2026, 10, 20): [_night_game("scheduled", "2026-10-20T23:30Z")],
    }
    svc, _ = _nights(monkeypatch, date(2026, 10, 19), boards)
    night = await svc.current_night()
    assert night["date"] == "2026-10-19"
    assert night["next_tip"] == "2026-10-20T23:30Z"

    # Past midnight Eastern, the night's last game still on: the same night.
    svc, _ = _nights(monkeypatch, date(2026, 10, 20), boards)
    assert (await svc.current_night())["date"] == "2026-10-19"


@pytest.mark.asyncio
async def test_current_night_skips_nights_without_games(monkeypatch):
    # Dec 24 has no games; Christmas Day's first tip is at noon Eastern.
    svc, _ = _nights(monkeypatch, date(2026, 12, 25), {
        date(2026, 12, 23): [_night_game("final")],
        date(2026, 12, 25): [_night_game("scheduled", "2026-12-25T17:00Z")],
    }, now=datetime(2026, 12, 25, 15, 0, tzinfo=UTC))
    night = await svc.current_night()
    assert night["date"] == "2026-12-23"
    assert night["next_tip"] == "2026-12-25T17:00Z"


@pytest.mark.asyncio
async def test_current_night_ignores_a_game_that_does_not_count(monkeypatch):
    svc, _ = _nights(monkeypatch, date(2026, 12, 16), {
        date(2026, 12, 14): [_night_game("final")],
        date(2026, 12, 16): [_night_game("live", counts=False)],
    })
    assert (await svc.current_night())["date"] == "2026-12-14"


@pytest.mark.asyncio
async def test_current_night_stays_inside_the_season(monkeypatch):
    svc, asked = _nights(monkeypatch, date(2026, 10, 5), {})
    night = await svc.current_night(season_start=date(2026, 10, 20), season_end=date(2027, 4, 11))
    assert night["date"] == "2026-10-20"
    assert night["next_tip"] is None
    assert min(asked) == date(2026, 10, 20)

    svc, _ = _nights(monkeypatch, date(2027, 6, 1), {date(2027, 4, 11): [_night_game("final")]})
    night = await svc.current_night(season_start=date(2026, 10, 20), season_end=date(2027, 4, 11))
    assert night["date"] == "2027-04-11"


@pytest.mark.asyncio
async def test_current_night_moves_at_the_tip_time_before_espn_marks_it_live(monkeypatch):
    from zoneinfo import ZoneInfo

    eastern = ZoneInfo("America/New_York")
    boards = {
        date(2026, 10, 18): [_night_game("final")],
        date(2026, 10, 19): [_night_game("scheduled", "2026-10-19T23:30Z")],
        date(2026, 10, 20): [_night_game("scheduled", "2026-10-20T23:00Z")],
    }
    before = datetime(2026, 10, 19, 19, 29, tzinfo=eastern)
    svc, _ = _nights(monkeypatch, date(2026, 10, 19), boards, now=before)
    assert (await svc.current_night())["date"] == "2026-10-18"

    after = datetime(2026, 10, 19, 19, 31, tzinfo=eastern)
    svc, _ = _nights(monkeypatch, date(2026, 10, 19), boards, now=after)
    night = await svc.current_night()
    assert night["date"] == "2026-10-19"
    assert night["next_tip"] == "2026-10-20T23:00Z"


@pytest.mark.asyncio
async def test_next_tip_looks_past_the_all_star_break(monkeypatch):
    svc, _ = _nights(monkeypatch, date(2027, 2, 13), {
        date(2027, 2, 12): [_night_game("final")],
        date(2027, 2, 19): [_night_game("scheduled", "2027-02-20T00:00Z")],
    })
    night = await svc.current_night()
    assert night["date"] == "2027-02-12"
    assert night["next_tip"] == "2027-02-20T00:00Z"


def test_a_past_night_without_games_is_cached_like_a_finished_one(monkeypatch):
    from app.services import box_score_service as svc

    monkeypatch.setattr(svc, "_eastern_today", lambda: date(2026, 12, 25))
    assert svc._scoreboard_limits({"games": []}, date(2026, 12, 24)) == svc._FINAL
    assert svc._scoreboard_limits({"games": []}, date(2026, 12, 25))[0] == 60


@pytest.mark.parametrize("start_time", ["2026-12-26T00:00Z", "2026-10-21T00:00Z"])
def test_a_finished_box_is_refreshed_for_stat_corrections_however_old_the_game(monkeypatch, start_time):
    from app.services import box_score_service as svc

    monkeypatch.setattr(svc, "_now", lambda: datetime(2026, 12, 26, 12, 0, tzinfo=UTC))
    assert svc._FINAL_BOX == (5 * 60, 30 * 60)
    assert svc._box_limits({"status": "final", "start_time": start_time}) == svc._FINAL_BOX


def test_live_and_scheduled_boxes_keep_their_own_limits(monkeypatch):
    from app.services import box_score_service as svc

    monkeypatch.setattr(svc, "_now", lambda: datetime(2026, 12, 26, 0, 0, tzinfo=UTC))
    tipped, later = "2026-12-25T23:30Z", "2026-12-26T03:00Z"
    assert svc._LIVE == (30, 60)
    assert svc._box_limits({"status": "live", "start_time": tipped}) == svc._LIVE
    assert svc._box_limits({"status": "scheduled", "start_time": tipped}) == svc._LIVE
    assert svc._box_limits({"status": "scheduled", "start_time": later}) == (10 * 60, 60 * 60)


def _postponed_event():
    return {
        "id": "401909999",
        "date": "2027-01-09T00:00Z",
        # What ESPN sends for a game it called off: "post", not completed.
        "status": {"type": {"name": "STATUS_POSTPONED", "state": "post", "completed": False, "shortDetail": "Postponed"}},
        "competitions": [{"competitors": [
            _team("24", "SA", "San Antonio Spurs", "Spurs", "away", score="0"),
            _team("2", "BOS", "Boston Celtics", "Celtics", "home", score="0"),
        ]}],
    }


def test_a_postponed_game_has_no_score_and_does_not_count():
    game = parse_scoreboard({"events": [_postponed_event()]}, date(2027, 1, 8))["games"][0]
    assert game["counts"] is False
    assert game["away"]["score"] is None and game["home"]["score"] is None
    assert game["status_detail"] == "Postponed"


@pytest.mark.asyncio
async def test_a_night_with_only_a_postponed_game_is_not_the_current_night(monkeypatch):
    postponed = parse_scoreboard({"events": [_postponed_event()]}, date(2027, 1, 8))["games"]
    svc, _ = _nights(monkeypatch, date(2027, 1, 8), {
        date(2027, 1, 7): [_night_game("final")],
        date(2027, 1, 8): postponed,
    }, now=datetime(2027, 1, 9, 3, 0, tzinfo=UTC))
    assert (await svc.current_night())["date"] == "2027-01-07"
