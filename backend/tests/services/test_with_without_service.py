from datetime import date
from unittest.mock import AsyncMock, patch

import polars as pl
import pytest

from app.models.injury_models import InjuryRecord
from app.services import injury_service
from app.services import with_without_service as svc

IND = 11


def game(gid: str, d: str, opp: str = "NYK", home: bool = True) -> dict:
    return {"game_id": gid, "date": d, "date_obj": date.fromisoformat(d), "opp": opp, "home": home, "result": "W 110-100"}


def line(pid: int, gid: str, name: str = "P", mins: float = 30, pts: float = 20) -> dict:
    r = {c: 1.0 for c in svc._COLUMNS}
    r.update(player_id=pid, player_name=name, position="G", game_id=gid, min=mins, pts=pts)
    return r


def stint(pid: int, start: str, end: str | None = None, source: str = "feed", two_way: bool = False, name: str = "") -> dict:
    return {
        "player_id": pid, "player_name": name, "position": "F",
        "start_date": date.fromisoformat(start), "end_date": date.fromisoformat(end) if end else None,
        "two_way": two_way, "source": source,
    }


GAMES = [game("g1", "2026-10-22"), game("g2", "2026-10-24", "BOS", False), game("g3", "2026-10-26")]


def build(rows, stints, owners=None, outs=None):
    return svc.build_team_payload(
        IND, "2026-27", GAMES, rows, stints, owners or {}, outs or {}, ["PTS", "REB"], [],
    )


def by_id(payload):
    return {p["player_id"]: p for p in payload["players"]}


def test_usage_matches_the_trends_per_game_formula():
    # 100 * (14 + 0.44*2 + 2) * (240/5) / (30 * (88 + 0.44*20 + 13))
    assert svc.usage_pct(14, 2, 2, 30, 88, 20, 13, 240) == pytest.approx(
        100 * (14 + 0.44 * 2 + 2.0) * (240.0 / 5) / (30.0 * (88.0 + 0.44 * 20.0 + 13.0))
    )
    assert svc.usage_pct(1, 1, 1, 0, 10, 10, 10, 240) == 0.0


def test_a_played_game_carries_that_games_usage():
    row = line(1, "g1", mins=30, pts=20)
    row.update(fga=14, fta=2, tov=2, t_fga=88, t_fta=20, t_tov=13)
    p = by_id(build([row], [stint(1, "2026-10-20")]))[1]
    assert p["lines"][0][-1] == round(svc.usage_pct(14, 2, 2, 30, 88, 20, 13, 30), 1)
    assert build([row], [stint(1, "2026-10-20")])["line_fields"][-1] == "USG%"


def test_played_sat_and_not_on_team_are_encoded_separately():
    rows = [line(1, "g1", "Pascal Siakam"), line(1, "g3", "Pascal Siakam")]
    stints = [stint(1, "2026-10-20")]
    p = by_id(build(rows, stints))[1]
    assert p["lines"][0][:2] == [30.0, 20.0]
    assert p["lines"][1] == 0          # on the team, sat
    assert p["lines"][2][:2] == [30.0, 20.0]


def test_hurt_all_season_player_is_listed_from_his_stint():
    p = by_id(build([], [stint(2, "2026-10-20", name="Tyrese Haliburton")]))[2]
    assert p["name"] == "Tyrese Haliburton"
    assert p["lines"] == [0, 0, 0]


def test_mid_season_signing_is_null_before_he_joined():
    p = by_id(build([line(3, "g3")], [stint(3, "2026-10-25")]))[3]
    assert p["lines"][:2] == [None, None]


def test_zero_minute_row_counts_as_sat():
    p = by_id(build([line(4, "g1", mins=0)], [stint(4, "2026-10-20")]))[4]
    assert p["lines"][0] == 0


def test_flags_owner_and_injury():
    payload = build(
        [line(5, "g1", "Tyrese Haliburton")],
        [stint(5, "2026-10-20", source="box", two_way=True)],
        owners={5: {"team_id": 9, "abbrev": "KHA", "name": "Khachapuri"}},
        outs={"tyresehaliburton": {"status": "Out", "note": "Left Hamstring Strain"}},
    )
    p = by_id(payload)[5]
    assert p["two_way"] is True and p["approx"] is True
    assert p["owner"]["team_id"] == 9
    assert p["out_today"]["note"] == "Left Hamstring Strain"
    assert payload["line_fields"][:2] == ["MIN", "PTS"]
    assert "date_obj" not in payload["games"][0]


def test_out_today_maps_report_team_names_to_espn_ids():
    with patch.dict(injury_service.injury_store, {
        "a": InjuryRecord(game="", team="Indiana Pacers", player="Tyrese Haliburton", status="Out", injury="Hamstring", last_update=""),
        "b": InjuryRecord(game="", team="Indiana Pacers", player="T.J. McConnell", status="Questionable", injury="Hamstring", last_update=""),
    }, clear=True):
        outs = svc.out_today_by_team()
        teams = {t["team_id"]: t for t in svc.teams_payload()["teams"]}
    assert list(outs[IND]) == ["tyresehaliburton"]
    assert teams[IND]["has_out_today"] is True
    assert teams[2]["has_out_today"] is False
    assert len(teams) == 30


def test_team_route(test_client):
    svc.clear_cache()
    with patch.object(svc, "_query", AsyncMock(return_value=(GAMES, [line(1, "g1")]))), \
         patch.object(svc.RosterStintsService, "team_stints", AsyncMock(return_value=[stint(1, "2026-10-20")])), \
         patch.object(svc, "_owners", AsyncMock(return_value={})), \
         patch.object(svc, "_league_categories", AsyncMock(return_value=(["PTS", "REB"], set()))):
        res = test_client.get(f"/api/nba/with-without/{IND}")
    assert res.status_code == 200
    body = res.json()
    assert body["abbr"] == "IND" and len(body["games"]) == 3
    assert body["players"][0]["lines"][1] == 0
    assert test_client.get("/api/nba/with-without/99").status_code == 404
    assert len(test_client.get("/api/nba/with-without/teams").json()["teams"]) == 30


@pytest.mark.asyncio
async def test_team_rows_are_read_once_per_box_score_write():
    """The payload keeps its 30 minutes (today's owners and outs); the team's
    stored rows under it are read again only after a write."""
    from app.utils import data_generation

    svc.clear_cache()
    query = AsyncMock(return_value=(GAMES, [line(1, "g1")]))
    stints = AsyncMock(return_value=[stint(1, "2026-10-20")])
    owners = AsyncMock(return_value={})
    with patch.object(svc, "_query", query), \
         patch.object(svc.RosterStintsService, "team_stints", stints), \
         patch.object(svc, "_owners", owners), \
         patch.object(svc, "_league_categories", AsyncMock(return_value=(["PTS", "REB"], set()))):
        first = await svc.team_payload(IND)
        svc._cache.clear()                     # the 30-minute payload ran out
        again = await svc.team_payload(IND)
        assert again == first
        assert query.await_count == 1 and stints.await_count == 1
        assert owners.await_count == 2         # today's owners: still on the payload's cadence

        data_generation.bump(data_generation.BOX_SCORES)
        svc._cache.clear()
        await svc.team_payload(IND)
        assert query.await_count == 2 and stints.await_count == 2


@pytest.mark.asyncio
async def test_no_team_rows_are_not_kept():
    svc.clear_cache()
    query = AsyncMock(return_value=([], []))
    with patch.object(svc, "_query", query), \
         patch.object(svc.RosterStintsService, "team_stints", AsyncMock(return_value=[])), \
         patch.object(svc, "_owners", AsyncMock(return_value={})), \
         patch.object(svc, "_league_categories", AsyncMock(return_value=(["PTS"], set()))):
        await svc.team_payload(IND)
        svc._cache.clear()
        await svc.team_payload(IND)
    assert query.await_count == 2


@pytest.mark.asyncio
async def test_an_empty_team_is_not_served_for_the_whole_cache_time():
    """No rows is also what an unreachable database gives: the page must
    recover soon after it does, not half an hour later."""
    svc.clear_cache()
    with patch.object(svc, "_query", AsyncMock(return_value=([], []))), \
         patch.object(svc.RosterStintsService, "team_stints", AsyncMock(return_value=[])), \
         patch.object(svc, "_owners", AsyncMock(return_value={})), \
         patch.object(svc, "_league_categories", AsyncMock(return_value=(["PTS"], set()))):
        before = svc.time.monotonic()
        await svc.team_payload(IND)
    (expires_at, _), = svc._cache.values()
    svc.clear_cache()
    assert expires_at - before <= 120


class _StoreOnly:
    """A box-score store holding one team's season."""

    def __init__(self, games, rows):
        self.team_season = lambda team_id, cols: (games, rows)


STORE_GAMES = [{"game_id": "g1", "game_date": date(2026, 10, 22), "matchup": "IND vs. NYK",
                "pts": 110.0, "opp_pts": 100.0, "opp_id": 18}]


def _served_from(store):
    return patch.object(svc.player_box_store, "get_store", AsyncMock(return_value=store))


@pytest.mark.asyncio
async def test_a_team_opens_without_the_database():
    """Box scores and stints in memory: no database pool is asked for, before
    any rebuild in this process (last_success None) as after one."""
    row = ("2026-27", 1, "Pascal Siakam", "F", IND, date(2026, 10, 20), None, False, "feed")
    svc.stints_service._publish("2026-27", [row])
    pool = AsyncMock(side_effect=AssertionError("read the database"))
    with _served_from(_StoreOnly(STORE_GAMES, [line(1, "g1")])), \
         patch.object(svc, "current_season", lambda: "2026-27"), \
         patch.object(svc.DBService, "_get_pool", pool), \
         patch.object(svc.stints_service.status, "last_success", None), \
         patch.object(svc, "_owners", AsyncMock(return_value={})), \
         patch.object(svc, "_league_categories", AsyncMock(return_value=(["PTS"], set()))):
        payload = await svc.team_payload(IND)
        before = svc.time.monotonic()
        (expires_at, _), = svc._cache.values()
    assert payload["games"] == [{"game_id": "g1", "date": "2026-10-22", "opp": svc.TEAM_ID_TO_ABBR[18],
                                 "home": True, "result": "W 110-100"}]
    assert by_id(payload)[1]["approx"] is False
    assert expires_at - before > svc.EMPTY_TTL
    assert svc._stored == {}      # the store already holds the rows


@pytest.mark.asyncio
async def test_box_scores_without_stints_are_not_served_for_the_whole_cache_time():
    """The store can serve while the stints' read fails: the players who sat
    are missing then, so the page must ask again soon."""
    with _served_from(_StoreOnly(STORE_GAMES, [line(1, "g1")])), \
         patch.object(svc.RosterStintsService, "team_stints", AsyncMock(return_value=[])), \
         patch.object(svc, "_owners", AsyncMock(return_value={})), \
         patch.object(svc, "_league_categories", AsyncMock(return_value=(["PTS"], set()))):
        before = svc.time.monotonic()
        await svc.team_payload(IND)
    (expires_at, _), = svc._cache.values()
    assert expires_at - before <= 2 * svc.EMPTY_TTL


@pytest.mark.asyncio
async def test_without_the_store_the_sql_is_read_and_a_failure_is_not_kept():
    """Store unavailable: the SQL path. A failed read reaches the caller and
    leaves nothing cached, so the next view reads again."""
    query = AsyncMock(side_effect=[RuntimeError("boom"), (GAMES, [line(1, "g1")])])
    with _served_from(None), \
         patch.object(svc, "_query", query), \
         patch.object(svc.RosterStintsService, "team_stints", AsyncMock(return_value=[stint(1, "2026-10-20")])), \
         patch.object(svc, "_owners", AsyncMock(return_value={})), \
         patch.object(svc, "_league_categories", AsyncMock(return_value=(["PTS"], set()))):
        with pytest.raises(RuntimeError):
            await svc.team_payload(IND)
        assert svc._cache == {} and svc._stored == {}
        assert len((await svc.team_payload(IND))["games"]) == 3
    assert query.await_count == 2 and len(svc._stored) == 1


def test_positions_are_held_once_as_text():
    store = svc.player_box_store
    assert store.PLAYER_SCHEMA["position"] == pl.Categorical
    assert "position" not in store._FLOAT_PLAYER_COLS
