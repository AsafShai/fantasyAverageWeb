"""The services on top of serve_saved: a stale result is returned at once, one
refresh runs, a failed one keeps the old result, too-old data waits, and live
data keeps its short maximum age."""
import asyncio
from datetime import date, datetime, timedelta
from unittest.mock import AsyncMock, MagicMock

import polars as pl
import pytest

from app.services import box_score_service as boxes
from app.services import box_score_value_service as values
from app.services import freshness, surprise_service
from app.services.data_provider import DataProvider
from app.utils import background_tasks

NOW = datetime(2026, 12, 24, 20, 0, tzinfo=boxes.EASTERN)
TODAY, YESTERDAY = NOW.date(), NOW.date() - timedelta(days=1)


async def drain():
    while background_tasks._tasks:
        await asyncio.gather(*list(background_tasks._tasks), return_exceptions=True)
        await asyncio.sleep(0)


@pytest.fixture
def clock(monkeypatch):
    """time.monotonic moved by hand (the event loop's clock moves along)."""
    real, shift = boxes.time.monotonic, {"s": 0.0}
    monkeypatch.setattr(boxes.time, "monotonic", lambda: real() + shift["s"])
    return shift


@pytest.fixture
def quiet(monkeypatch):
    monkeypatch.setattr(freshness, "games_on_since", lambda age_s: False)


# --- standings --------------------------------------------------------------

def standings_answer(points):
    resp = MagicMock(status_code=200, headers={"ETag": f"e{points}"})
    resp.json.return_value = {"scoringPeriodId": 0, "teams": [{"id": 1, "name": "A"}], "points": points}
    return resp


@pytest.fixture
def provider(monkeypatch):
    DataProvider._instance, DataProvider._initialized = None, False
    p = DataProvider.__new__(DataProvider)
    DataProvider.__init__(p)
    p.cache_manager.invalidate_cache()
    p.db_service = AsyncMock()
    p._sync_db_if_needed = AsyncMock()
    p.data_transformer = MagicMock()
    p.data_transformer.resolve_ranking_categories.return_value = ["PTS"]
    p.data_transformer.raw_standings_to_totals_df.side_effect = (
        lambda api, _cats: pl.DataFrame({"team_id": [1], "PTS": [api["points"]]}))
    p._client = MagicMock()
    p._client.get = AsyncMock(return_value=standings_answer(1))
    yield p
    p.cache_manager.invalidate_cache()
    DataProvider._instance, DataProvider._initialized = None, False


@pytest.fixture(autouse=True)
def mock_data_provider_globally_off():
    """This file needs the real DataProvider (conftest swaps it for a mock)."""
    from unittest.mock import patch
    real_new, real_init = _REAL
    with patch.object(DataProvider, "__new__", real_new), patch.object(DataProvider, "__init__", real_init):
        yield


_REAL = (DataProvider.__new__, DataProvider.__init__)


@pytest.mark.asyncio
async def test_standings_stale_then_new(provider, clock):
    old = await provider.get_totals_df()
    provider._client.get = AsyncMock(return_value=standings_answer(2))
    clock["s"] += 40
    served = await asyncio.gather(*(provider.get_totals_df() for _ in range(3)))
    assert all(df is old for df in served)
    await drain()
    assert provider._client.get.await_count == 1
    assert (await provider.get_totals_df())["PTS"].to_list() == [2]


@pytest.mark.asyncio
async def test_failed_standings_refresh_keeps_the_old_ones(provider, clock):
    old = await provider.get_totals_df()
    provider._client.get = AsyncMock(side_effect=RuntimeError("down"))
    clock["s"] += 40
    assert await provider.get_totals_df() is old
    await drain()
    assert await provider.get_totals_df() is old


@pytest.mark.asyncio
async def test_standings_wait_after_75_seconds_with_games_on(provider, clock):
    await provider.get_totals_df()
    provider._client.get = AsyncMock(return_value=standings_answer(2))
    clock["s"] += freshness.STANDINGS.games_s + 1
    assert (await provider.get_totals_df())["PTS"].to_list() == [2]


@pytest.mark.asyncio
async def test_last_updated_says_when_stale_standings_were_read(provider, clock):
    await provider.get_totals_df()
    read_at = provider.cache_manager.totals_cache["fetched_at"]
    assert freshness.standings_as_of() >= read_at
    clock["s"] += 40
    assert freshness.standings_as_of() == read_at


# --- scoreboards and boxes -----------------------------------------------------

def board(status, start="2026-12-25T00:00Z"):
    return {"date": TODAY.isoformat(), "games": [
        {"game_id": "1", "status": status, "start_time": start, "counts": True,
         "away": {"score": None if status == "scheduled" else 50}, "home": {"score": None if status == "scheduled" else 52}}]}


@pytest.fixture
def espn(monkeypatch):
    """ESPN's parsed scoreboard, changed by the test; counts the requests."""
    boxes.clear_box_score_cache()
    values.clear_box_score_value_cache()
    state = {"board": board("live"), "calls": 0, "error": None}

    async def get_json(url, params):
        state["calls"] += 1
        if state["error"]:
            raise state["error"]
        return {}

    monkeypatch.setattr(boxes, "_get_json", get_json)
    monkeypatch.setattr(boxes, "parse_scoreboard", lambda payload, day: state["board"])
    for module in (boxes, values):
        monkeypatch.setattr(module, "_eastern_today", lambda: TODAY)
        monkeypatch.setattr(module, "_now", lambda: state.get("now", NOW))
    yield state
    boxes.clear_box_score_cache()
    values.clear_box_score_value_cache()


@pytest.mark.asyncio
async def test_a_live_board_is_never_served_older_than_a_minute(espn, clock):
    first = await boxes.scoreboard_for(TODAY)
    espn["board"] = board("final")
    clock["s"] += 61
    assert await boxes.scoreboard_for(TODAY) is not first


@pytest.mark.asyncio
async def test_a_live_board_past_30_seconds_is_refreshed_behind_the_visitor(espn, clock):
    first = await boxes.scoreboard_for(TODAY)
    espn["board"] = board("final")
    clock["s"] += 31
    assert await boxes.scoreboard_for(TODAY) is first
    await drain()
    assert (await boxes.scoreboard_for(TODAY))["games"][0]["status"] == "final"
    assert espn["calls"] == 2


@pytest.mark.asyncio
async def test_a_board_saved_before_the_tip_stops_being_served_at_the_tip(espn, clock):
    espn["board"] = board("scheduled")
    espn["now"] = NOW - timedelta(hours=2)
    first = await boxes.scoreboard_for(TODAY)
    clock["s"] += 20 * 60
    assert await boxes.scoreboard_for(TODAY) is first    # nothing has tipped off
    await drain()
    clock["s"] += 20 * 60
    espn["now"], espn["board"] = NOW, board("live")      # past 7 pm ET
    assert (await boxes.scoreboard_for(TODAY))["games"][0]["status"] == "live"


@pytest.mark.asyncio
async def test_a_failed_refresh_keeps_the_board_and_does_not_ask_again_at_once(espn, clock):
    espn["board"] = board("final")
    first = await boxes.scoreboard_for(YESTERDAY)
    espn["error"] = boxes.BoxScoreUnavailable("bad payload")
    clock["s"] += 7 * 3600
    assert await boxes.scoreboard_for(YESTERDAY) is first
    await drain()
    assert await boxes.scoreboard_for(YESTERDAY) is first
    await drain()
    assert espn["calls"] == 2


def test_limits_of_a_slate():
    live = [{"status": "live", "start_time": ""}]
    final = [{"status": "final", "start_time": ""}]
    assert values._slate_limits(live, date(2000, 1, 1), False) == (60, 120)
    assert values._slate_limits(final, date(2000, 1, 1), True) == (60, 120)   # a box is missing
    assert values._slate_limits(final, date(2000, 1, 1), False) == (5 * 60, 30 * 60)


@pytest.fixture
def finished_night(espn, monkeypatch):
    """Last night's one finished game; the test changes its box or makes it fail."""
    espn["board"] = board("final")
    state = {"blk": "1", "error": None}

    def side(abbr, starters):
        return {"abbreviation": abbr, "logo": "", "starters": starters, "bench": []}

    async def box(game_id):
        if state["error"]:
            raise state["error"]
        player = {"player_id": "1", "name": "A", "position": "G", **dict.fromkeys(
            ("min", "pts", "reb", "ast", "stl", "tov", "fg", "fg3", "ft"), ""), "blk": state["blk"]}
        return {"game_id": game_id, "status": "final", "away": side("CHA", []), "home": side("ATL", [player])}

    monkeypatch.setattr(values, "boxscore_for", box)
    monkeypatch.setattr(values, "fantasy_roster_for", AsyncMock(return_value={1: {"team_id": 1, "slot": "PG"}}))
    monkeypatch.setattr(values, "_league_categories", AsyncMock(return_value=(["BLK"], set())))
    monkeypatch.setattr(values, "_fantasy_teams", AsyncMock(return_value=({1: "A"}, {1: "A"})))
    return state


async def blocks():
    return [p["blk"] for p in (await values.slate_values(YESTERDAY))["players"]]


@pytest.mark.asyncio
async def test_a_finished_slate_picks_up_a_stat_correction(finished_night, clock):
    assert await blocks() == ["1"]
    finished_night["blk"] = "2"
    clock["s"] += 5 * 60 + 1
    assert await blocks() == ["1"]    # refreshed behind this visitor
    await drain()
    assert await blocks() == ["2"]


@pytest.mark.asyncio
async def test_a_box_that_fails_does_not_empty_a_finished_slate(finished_night, clock):
    assert await blocks() == ["1"]
    finished_night["error"] = boxes.BoxScoreUnavailable("bad payload")
    clock["s"] += 5 * 60 + 1
    assert await blocks() == ["1"]
    await drain()
    assert await blocks() == ["1"]
    await drain()
    clock["s"] += 3 * 3600            # past its maximum age: still better than nothing
    assert await blocks() == ["1"]
    finished_night.update(blk="2", error=None)
    assert await blocks() == ["2"]    # ESPN is back


@pytest.mark.asyncio
@pytest.mark.parametrize("status, kept", [("final", True), ("live", False)])
async def test_only_a_finished_box_outlives_its_maximum_age_when_espn_fails(espn, clock, monkeypatch, status, kept):
    monkeypatch.setattr(boxes, "parse_boxscore", lambda payload, game_id: {
        "game_id": game_id, "status": status, "start_time": "2026-12-24T00:00Z", "read": espn["calls"]})
    first = await boxes.boxscore_for("1")
    espn["error"] = boxes.BoxScoreUnavailable("down")
    clock["s"] += 3 * 3600
    for _ in range(2):    # the failed request, then the pause that follows it
        if kept:
            assert await boxes.boxscore_for("1") is first
        else:
            with pytest.raises(boxes.BoxScoreUnavailable):
                await boxes.boxscore_for("1")
    assert espn["calls"] == 2
    espn["error"] = None
    clock["s"] += boxes._NEGATIVE_TTL + 1
    assert (await boxes.boxscore_for("1"))["read"] == 3


# --- the rosters behind a game log ------------------------------------------------

@pytest.mark.asyncio
async def test_past_rosters_are_kept_for_days(espn, clock, monkeypatch):
    read = AsyncMock(return_value={1: {"team_id": 1, "slot": "PG"}})
    monkeypatch.setattr(values, "fantasy_roster_for", read)
    night = TODAY - timedelta(days=10)
    await values._roster_on(night)
    clock["s"] += 3 * 24 * 3600
    await values._roster_on(night)
    await drain()
    assert read.await_count == 1


@pytest.mark.asyncio
async def test_a_roster_read_during_the_day_is_not_its_record_after_midnight(espn, clock, monkeypatch):
    read = AsyncMock(side_effect=[{1: {"team_id": 1, "slot": "BE"}}, {1: {"team_id": 1, "slot": "PG"}}])
    monkeypatch.setattr(values, "fantasy_roster_for", read)
    await values._roster_on(TODAY)
    clock["s"] += 5 * 3600
    monkeypatch.setattr(values, "_eastern_today", lambda: TODAY + timedelta(days=1))
    assert (await values._roster_on(TODAY))[1]["slot"] == "PG"


@pytest.mark.asyncio
async def test_a_failed_roster_refresh_keeps_the_good_one(espn, clock, monkeypatch):
    good = {1: {"team_id": 1, "slot": "PG"}}
    monkeypatch.setattr(values, "fantasy_roster_for", AsyncMock(return_value=good))
    await values._roster_on(YESTERDAY)
    monkeypatch.setattr(values, "fantasy_roster_for", AsyncMock(return_value={}))
    clock["s"] += 7 * 3600
    assert await values._roster_on(YESTERDAY) == good
    await drain()
    assert await values._roster_on(YESTERDAY) == good


@pytest.mark.asyncio
async def test_warming_reads_every_past_night_once_and_gives_up_when_espn_is_down(espn, monkeypatch):
    monkeypatch.setattr(values, "_WARM_PAUSE_S", 0)
    read = AsyncMock(return_value={1: {"team_id": 1, "slot": "PG"}})
    monkeypatch.setattr(values, "fantasy_roster_for", read)
    assert await values.warm_roster_nights(TODAY - timedelta(days=5)) == 5
    assert [c.args[0] for c in read.await_args_list] == [TODAY - timedelta(days=n) for n in range(1, 6)]

    values.clear_box_score_value_cache()
    read = AsyncMock(return_value={})
    monkeypatch.setattr(values, "fantasy_roster_for", read)
    assert await values.warm_roster_nights(TODAY - timedelta(days=50)) == 0
    assert read.await_count == 3


@pytest.mark.asyncio
async def test_a_page_missing_past_nights_has_them_read_once_in_the_background(espn, clock, monkeypatch):
    monkeypatch.setattr(values, "_WARM_PAUSE_S", 0)
    read = AsyncMock(return_value={1: {"team_id": 1, "slot": "PG"}})
    monkeypatch.setattr(values, "fantasy_roster_for", read)
    first = TODAY - timedelta(days=3)
    # Two visitors at once: one round of reading.
    assert values.read_missing_nights(first) and values.read_missing_nights(first)
    await drain()
    assert read.await_count == 3
    assert all(values.cached_roster(TODAY - timedelta(days=n)) for n in (1, 2, 3))
    # Whatever is still missing is not asked for again until a while later.
    assert not values.read_missing_nights(TODAY - timedelta(days=4))
    clock["s"] += 6 * 60
    assert values.read_missing_nights(TODAY - timedelta(days=4))
    await drain()
    assert read.await_count == 4


def test_players_of_one_team_and_slot_share_one_owner(monkeypatch):
    entries = [{"playerId": n, "lineupSlotId": 12} for n in (1, 2)]
    roster = surprise_service._parse_roster(
        {"seasonId": surprise_service.settings.season_id, "teams": [{"id": 3, "roster": {"entries": entries}}]})
    assert roster[1] == {"team_id": 3, "slot": "BE"} and roster[1] is roster[2]


# --- league activity ---------------------------------------------------------------

@pytest.mark.asyncio
async def test_feed_age_ignores_card_checks_made_by_the_history_page(quiet, monkeypatch):
    from app.services import league_activity_service as las
    las._cache.clear()
    now = las.time.monotonic()
    old = object()
    las._cache.result = old
    checked = now - freshness.ACTIVITY_QUIET_S - 1
    las._cache.result_checked = (checked, checked, checked)
    las._cache.cards_at = las._cache.stats_at = las._cache.schedule_at = now   # just refreshed, feed not rebuilt
    svc = las.LeagueActivityService(season_id=2026, league_id=1)
    svc._get_activity_locked = AsyncMock(return_value="rebuilt")
    assert await svc.get_activity() == "rebuilt"

    checked = now - 3600.0
    las._cache.result_checked = (checked, checked, checked)
    assert await svc.get_activity() is old
    await drain()
    assert svc._get_activity_locked.await_count == 2
    las._cache.clear()


@pytest.mark.asyncio
async def test_failed_stats_stay_due(monkeypatch):
    from app.services import league_activity_service as las
    las._cache.clear()
    las._cache.cards, las._cache.league, las._cache.schedule = [{"id": 1}], {}, {}
    las._cache.cards_at = las._cache.schedule_at = las.time.monotonic()
    before = las._cache.stats_at = -1e9
    svc = las.LeagueActivityService(season_id=2026, league_id=1)
    svc._stat_cards = AsyncMock(side_effect=ValueError("bad"))
    with pytest.raises(ValueError):
        await svc._refresh()
    assert las._cache.stats_at == before
    las._cache.clear()


@pytest.mark.asyncio
async def test_a_failed_card_list_does_not_lose_the_league_settings_that_arrived():
    from app.services import league_activity_service as las
    las._cache.clear()
    svc = las.LeagueActivityService(season_id=2026, league_id=1)
    svc._get = AsyncMock(return_value={"teams": []})
    svc._cards = AsyncMock(side_effect=ValueError("bad"))
    with pytest.raises(ValueError):
        await svc._refresh_cards(1.0)
    assert las._cache.league == {"teams": []} and las._cache.cards_at == 0.0
    las._cache.clear()


# --- every other cache: stale at once, refreshed once, too old waits ------------------

@pytest.mark.asyncio
async def test_players_frame_stale_then_waits(provider, monkeypatch):
    old = pl.DataFrame({"Name": ["A"], "PTS": [1.0]})
    provider.cache_manager.players_0 = {"data": old, "etag": None, "timestamp": datetime.now() - timedelta(minutes=6)}
    monkeypatch.setattr(freshness, "games_on_since", lambda age_s: False)
    new = old.with_columns(PTS=pl.lit(2.0))
    provider._client.get = AsyncMock(return_value=MagicMock(status_code=200, headers={}, content=b'{"players": []}'))
    provider.data_transformer.raw_all_players_to_df.return_value = new
    provider.get_ranking_categories = AsyncMock(return_value=[])
    provider.cache_manager.totals_cache["data"] = pl.DataFrame({"team_id": [1], "team_name": ["A"]})

    assert 350 < freshness.players_frame_age_s(old) < 370
    assert await provider.get_players_df(0) is old and await provider.get_players_df(0) is old
    await drain()
    assert await provider.get_players_df(0) is new
    assert provider._client.get.await_count == 1

    provider.cache_manager.players_0["timestamp"] -= timedelta(seconds=freshness.PLAYERS.quiet_s)
    provider._client.get = AsyncMock(side_effect=RuntimeError("down"))
    with pytest.raises(Exception):
        await provider.get_players_df(0)     # too old to serve, so the visitor sees the failure
    provider.cache_manager.players_0 = {"data": None, "etag": None, "timestamp": None}


@pytest.mark.asyncio
async def test_lineups_stale_then_new(provider, clock):
    provider.data_transformer.parse_lineup_slots.side_effect = [{1: "PG"}, {1: "BE"}]
    assert await provider.get_lineup_slots() == {1: "PG"}
    clock["s"] += 40
    assert await provider.get_lineup_slots() == {1: "PG"}
    await drain()
    assert await provider.get_lineup_slots() == {1: "BE"}


@pytest.mark.asyncio
async def test_slate_days_are_refreshed_behind_the_visitor(quiet, monkeypatch):
    from app.services import nba_matchup_service as nms
    service = nms.NbaMatchupService()
    today = datetime.now(nms.ZoneInfo("America/New_York")).date()
    fetch = AsyncMock(return_value={"events": []})
    monkeypatch.setattr(nms.espn_client, "scoreboard_async", fetch)
    old = [(today, {"old": True})]

    def saved(day, minutes):
        service._day_events[day] = (datetime.now() - timedelta(minutes=minutes), old)

    tomorrow = today + timedelta(days=1)
    saved(today, 4), saved(tomorrow, 29)
    assert await service._events_on(today, today) is old and await service._events_on(tomorrow, today) is old
    await drain()
    assert fetch.await_count == 0
    saved(today, 10)
    assert await service._events_on(today, today) is old and await service._events_on(today, today) is old
    await drain()
    assert fetch.await_count == 1 and await service._events_on(today, today) == []
    saved(today, 7 * 60)
    assert await service._events_on(today, today) == []
    await service.close()


@pytest.mark.asyncio
async def test_depth_chart_and_pace_stale_then_new(clock, monkeypatch):
    from app.services.depth_chart_service import DepthChartService
    from app.services.nba_stats_service import NBAStatsService
    charts = DepthChartService()
    charts._cache[7] = (boxes.time.monotonic() - 3 * 3600, {"old": True})
    charts._client.get = AsyncMock(side_effect=boxes.httpx.ConnectError("down"))
    assert await charts.get_depth_chart_raw(7) == {"old": True}
    await drain()
    assert charts._cache[7][1] == {"old": True}      # the failed refresh changed nothing
    charts._cache.pop(7)

    stats = NBAStatsService()
    stats._pace_cache = {"season_id": 1, "value": 20.0, "ts": datetime.now() - timedelta(hours=1)}
    stats._fetch_nba_average_pace = AsyncMock(return_value=21.0)
    assert await stats.get_nba_average_pace(1) == 20.0
    await drain()
    assert await stats.get_nba_average_pace(1) == 21.0
    stats._pace_cache["ts"] -= timedelta(hours=7)
    stats._fetch_nba_average_pace.return_value = 22.0
    assert await stats.get_nba_average_pace(1) == 22.0


@pytest.mark.asyncio
async def test_roster_day(clock, quiet, monkeypatch):
    from app.services import roster_day_service as rds
    fake = MagicMock(get_team_names=AsyncMock(return_value=[{"team_id": 1, "team_name": "A"}]),
                     get_live_state=AsyncMock(return_value=None))
    monkeypatch.setattr(rds, "get_data_provider", lambda: fake)
    monkeypatch.setattr(rds.schedule_service, "get_season_start_date", AsyncMock(return_value=date(2026, 10, 20)))
    monkeypatch.setattr(rds.settings, "season_end", date(2027, 4, 11))
    monkeypatch.setattr(rds.settings, "live_standings_enabled", False)
    now = {"day": TODAY}
    monkeypatch.setattr(rds, "eastern_today", lambda: now["day"])
    service = rds.RosterDayService()
    service._build_day = AsyncMock(side_effect=["first", "second", "third", "fourth", "fifth"])

    assert await service.get_roster_day(1) == "first"
    clock["s"] += 5 * 60
    assert await service.get_roster_day(1) == "first" and await service.get_roster_day(1) == "first"
    await drain()
    assert await service.get_roster_day(1) == "second"
    clock["s"] += freshness.ROSTER_TODAY.quiet_s + 1
    assert await service.get_roster_day(1) == "third"

    # The same day once it is yesterday, then past: copies made before are not its record.
    now["day"] = TODAY + timedelta(days=1)
    assert await service.get_roster_day(1, TODAY) == "fourth"
    now["day"] = TODAY + timedelta(days=2)
    assert await service.get_roster_day(1, TODAY) == "fifth"
