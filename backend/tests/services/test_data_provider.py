import asyncio
import json
import pytest
import httpx
from datetime import datetime
from unittest.mock import AsyncMock, MagicMock


import polars as pl
from polars.testing import assert_frame_equal as assert_pl_frame_equal

import app.services.data_provider as data_provider_module
from app.services import freshness
from app.services.cache_manager import CacheManager
from app.services.data_provider import DataProvider

pytestmark = pytest.mark.real_dataprovider
from app.exceptions import DataSourceError
from app.utils.constants import RANKING_CATEGORIES


def _api_teams_payload():
    return {
        "scoringPeriodId": 5,
        "teams": [
            {
                "id": 1,
                "name": " Alpha ",
                "valuesByStat": {
                    "0": 100,
                    "1": 2,
                    "2": 5,
                    "3": 20,
                    "6": 40,
                    "13": 40,
                    "14": 85,
                    "15": 15,
                    "16": 20,
                    "17": 10,
                    "19": 47.1,
                    "20": 75.0,
                    "42": 82,
                    "40": 2000,
                },
            }
        ],
    }


@pytest.fixture
def provider():
    DataProvider._instance = None
    DataProvider._initialized = False
    # CacheManager is a process-wide singleton too: without a fresh one, what an
    # earlier test cached decides what this one asks ESPN for.
    CacheManager._instance = None
    CacheManager._initialized = False
    p = DataProvider()
    p._client = AsyncMock()
    p.db_service = AsyncMock()
    p.data_transformer = MagicMock()
    p.data_transformer.raw_standings_to_totals_df.return_value = pl.DataFrame(
        {"team_id": [1], "team_name": ["A"], "PTS": [10]}
    )
    p.data_transformer.raw_all_players_to_df.return_value = pl.DataFrame({"Name": ["P"], "team_id": [1]})
    p.data_transformer.totals_to_averages_df.return_value = pl.DataFrame({"team_id": [1]})
    p.data_transformer.averages_to_rankings_df.return_value = pl.DataFrame({"team_id": [1], "RANK": [1]})
    yield p
    DataProvider._instance = None
    DataProvider._initialized = False
    CacheManager._instance = None
    CacheManager._initialized = False


@pytest.mark.asyncio
async def test_get_totals_200_caches_and_transforms(provider):
    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.headers = {"ETag": "e1"}
    mock_resp.json.return_value = _api_teams_payload()
    provider._client.get = AsyncMock(return_value=mock_resp)

    df = await provider.get_totals_df()

    provider._client.get.assert_awaited()
    assert not df.is_empty()
    assert provider.cache_manager.totals_cache["etag"] == "e1"
    mock_resp.raise_for_status.assert_called_once()


@pytest.mark.asyncio
async def test_get_totals_200_spawns_db_sync_as_tracked_background_task(provider, monkeypatch):
    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.headers = {"ETag": "e1"}
    mock_resp.json.return_value = _api_teams_payload()
    provider._client.get = AsyncMock(return_value=mock_resp)
    provider._sync_db_if_needed = AsyncMock()
    spawned = []

    def fake_spawn(coro, *, name):
        spawned.append(name)
        coro.close()

    monkeypatch.setattr(data_provider_module.background_tasks, "spawn", fake_spawn)

    await provider.get_totals_df()

    assert spawned == ["standings-db-sync"]


@pytest.mark.asyncio
async def test_get_totals_304_returns_cached(provider):
    cached = pl.DataFrame({"team_id": [99]})
    provider.cache_manager.totals_cache = {"etag": "old", "data": cached}

    mock_resp = MagicMock()
    mock_resp.status_code = 304
    provider._client.get = AsyncMock(return_value=mock_resp)

    df = await provider.get_totals_df()
    assert_pl_frame_equal(df, cached)


@pytest.mark.asyncio
async def test_get_totals_failure_fallback_db(provider):
    provider.cache_manager.totals_cache = {"etag": None, "data": None}
    provider._client.get = AsyncMock(side_effect=RuntimeError("network"))
    provider.db_service.get_latest_snapshot = AsyncMock(
        return_value=("2025-01-01", [{"team_id": 1, "team_name": "T", "pts": 1, "date": "2025-01-01"}])
    )

    df = await provider.get_totals_df()
    assert "PTS" in df.columns or "team_id" in df.columns


@pytest.mark.asyncio
async def test_sync_db_now_returns_false_when_snapshot_current(provider):
    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.headers = {}
    mock_resp.json.return_value = {"scoringPeriodId": 10, "teams": _api_teams_payload()["teams"]}
    provider._client.get = AsyncMock(return_value=mock_resp)
    provider.db_service.get_db_max_scoring_period = AsyncMock(return_value=99)

    ok = await provider.sync_db_now()
    assert ok is False


@pytest.mark.asyncio
async def test_sync_db_now_asks_the_db_once_per_period(provider):
    """Once the DB is known to hold the period's snapshot, later calls that day
    skip the query, so page views do not wake the database."""
    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.headers = {}
    mock_resp.json.return_value = {"scoringPeriodId": 10, "teams": _api_teams_payload()["teams"]}
    provider._client.get = AsyncMock(return_value=mock_resp)
    provider.db_service.get_db_max_scoring_period = AsyncMock(return_value=9)

    assert await provider.sync_db_now() is False
    assert await provider.sync_db_now() is False
    provider.db_service.get_db_max_scoring_period.assert_awaited_once()

    # A new period is unknown again: one query, then the write path.
    mock_resp.json.return_value = {"scoringPeriodId": 11, "teams": _api_teams_payload()["teams"]}
    provider._sync_db_if_needed = AsyncMock(return_value=True)
    assert await provider.sync_db_now() is True
    assert provider.db_service.get_db_max_scoring_period.await_count == 2


@pytest.mark.asyncio
async def test_sync_db_now_skips_the_db_after_its_own_write(provider):
    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.headers = {}
    mock_resp.json.return_value = {"scoringPeriodId": 10, "teams": _api_teams_payload()["teams"]}
    provider._client.get = AsyncMock(return_value=mock_resp)
    provider.db_service.get_db_max_scoring_period = AsyncMock(return_value=0)
    provider._last_synced_period = 9

    assert await provider.sync_db_now() is False
    provider.db_service.get_db_max_scoring_period.assert_not_awaited()


@pytest.mark.asyncio
async def test_get_players_df_fetch_error_raises(provider):
    provider.cache_manager.totals_cache["data"] = pl.DataFrame({"team_id": [1], "team_name": ["X"]})
    provider._client.get = AsyncMock(side_effect=httpx.ConnectError("x"))

    with pytest.raises(DataSourceError, match="Error fetching players"):
        await provider.get_players_df(0)


@pytest.mark.asyncio
async def test_get_players_df_304_returns_cached(provider):
    cached = pl.DataFrame({"Name": ["Cached"], "team_id": [1]})
    provider.cache_manager.players_0 = {"data": cached, "etag": "e1", "timestamp": datetime.now()}
    # Force the TTL check to be bypassed by expiring the timestamp, so the
    # 304 branch (not the fresh in-memory hit) is what's under test.
    from datetime import timedelta
    provider.cache_manager.players_0["timestamp"] = datetime.now() - timedelta(hours=3)

    mock_resp = MagicMock()
    mock_resp.status_code = 304
    provider._client.get = AsyncMock(return_value=mock_resp)

    df = await provider.get_players_df(0)

    assert_pl_frame_equal(df, cached)
    provider.data_transformer.raw_all_players_to_df.assert_not_called()


@pytest.mark.asyncio
async def test_get_players_df_sends_if_none_match(provider):
    from datetime import timedelta
    cached = pl.DataFrame({"Name": ["Cached"], "team_id": [1]})
    provider.cache_manager.players_0 = {
        "data": cached,
        "etag": "e1",
        "timestamp": datetime.now() - timedelta(hours=3),
    }

    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.headers = {"ETag": "e2"}
    mock_resp.content = b'{"players": []}'
    provider._client.get = AsyncMock(return_value=mock_resp)

    await provider.get_players_df(0)

    # The first request is the players one; with no totals cached yet, a totals
    # request follows it.
    _, kwargs = provider._client.get.call_args_list[0]
    assert kwargs["headers"]["If-None-Match"] == "e1"


@pytest.mark.asyncio
@pytest.mark.parametrize("same_frame", [True, False])
async def test_get_players_df_keeps_cached_frame_when_new_body_parses_equal(provider, same_frame):
    """Ownership drift changes ESPN's body but not the frame; the cached
    object is kept so the players list built from it is reused."""
    from datetime import timedelta
    cached = pl.DataFrame({"Name": ["A"], "team_id": [1], "PTS": [10.0]})
    provider.cache_manager.totals_cache["data"] = pl.DataFrame({"team_id": [1], "team_name": ["A"]})
    provider.cache_manager.players_0 = {
        "data": cached, "etag": "e1", "timestamp": datetime.now() - timedelta(hours=3),
    }
    parsed = cached.clone() if same_frame else cached.with_columns(pl.Series('PTS', [12.0]))
    provider.data_transformer.raw_all_players_to_df.return_value = parsed
    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.headers = {"ETag": "e2"}
    mock_resp.content = b'{"players": [{"id": 1}]}'
    provider._client.get = AsyncMock(return_value=mock_resp)

    df = await provider.get_players_df(0)

    assert (df is cached) is same_frame
    assert provider.cache_manager.players_0["data"] is df
    assert provider.cache_manager.players_0["etag"] == "e2"
    assert provider.data_transformer.raw_all_players_to_df.call_args.args[0] == {"players": [{"id": 1}]}


@pytest.mark.asyncio
@pytest.mark.parametrize("split", [0, 1, 2, 3])
async def test_get_players_df_asks_espn_for_only_the_split_and_actual_lines_it_reads(provider, split):
    """Unfiltered, kona_player_info carries every per-game split and projection
    for every player (~25 MB); only this split's actual line is ever read."""
    provider.cache_manager.totals_cache["data"] = pl.DataFrame({"team_id": [1], "team_name": ["A"]})
    setattr(provider.cache_manager, f"players_{split}", {"data": None, "timestamp": None, "etag": None})
    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.headers = {"ETag": "e1"}
    mock_resp.content = b'{"players": []}'
    provider._client.get = AsyncMock(return_value=mock_resp)

    await provider.get_players_df(split)

    players_call = next(c for c in provider._client.get.await_args_list if c.args[0] == provider.espn_players_url)
    sent = json.loads(players_call.kwargs["headers"]["X-Fantasy-Filter"])["players"]
    assert sent["filterStatsForSplitTypeIds"] == {"value": [split]}
    assert sent["filterStatsForSourceIds"] == {"value": [0]}
    assert sent["limit"] == 1200
    assert sent["filterStatus"] == {"value": ["ONTEAM", "FREEAGENT", "WAIVERS"]}


@pytest.mark.asyncio
async def test_get_players_df_concurrent_calls_coalesce(provider):
    provider.cache_manager.totals_cache["data"] = pl.DataFrame({"team_id": [1], "team_name": ["A"]})
    provider.cache_manager.players_0 = {"data": None, "timestamp": None, "etag": None}
    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.headers = {"ETag": "e1"}
    mock_resp.content = b'{"players": []}'

    async def slow_get(*args, **kwargs):
        await asyncio.sleep(0.05)
        return mock_resp

    provider._client.get = AsyncMock(side_effect=slow_get)

    results = await asyncio.gather(
        provider.get_players_df(0),
        provider.get_players_df(0),
    )

    urls = [call.args[0] for call in provider._client.get.await_args_list]
    assert urls.count(provider.espn_players_url) == 1
    assert_pl_frame_equal(results[0], results[1])


@pytest.mark.asyncio
async def test_get_players_df_different_splits_do_not_block(provider):
    provider.cache_manager.totals_cache["data"] = pl.DataFrame({"team_id": [1], "team_name": ["A"]})
    provider.cache_manager.players_0 = {"data": None, "timestamp": None, "etag": None}
    provider.cache_manager.players_1 = {"data": None, "timestamp": None, "etag": None}
    mock_resp_0 = MagicMock()
    mock_resp_0.status_code = 200
    mock_resp_0.headers = {"ETag": "e-split0"}
    mock_resp_0.content = b'{"players": []}'

    calls = []

    async def routed_get(*args, **kwargs):
        calls.append(kwargs)
        await asyncio.sleep(0.05)
        return mock_resp_0

    provider._client.get = AsyncMock(side_effect=routed_get)

    df0, df1 = await asyncio.gather(
        provider.get_players_df(0),
        provider.get_players_df(1),
    )

    urls = [call.args[0] for call in provider._client.get.await_args_list]
    assert urls.count(provider.espn_players_url) == 2


@pytest.mark.asyncio
async def test_get_all_dataframes_tuple(provider):
    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.headers = {"ETag": "e"}
    mock_resp.json.return_value = _api_teams_payload()
    provider._client.get = AsyncMock(return_value=mock_resp)

    totals = pl.DataFrame({"team_id": [1], "team_name": ["A"], "GP": [82], "PTS": [100]})
    provider.data_transformer.raw_standings_to_totals_df.return_value = totals
    avg = pl.DataFrame({"team_id": [1]})
    rnk = pl.DataFrame({"team_id": [1], "RANK": [1]})
    provider.data_transformer.totals_to_averages_df.return_value = avg
    provider.data_transformer.averages_to_rankings_df.return_value = rnk

    t, a, r = await provider.get_all_dataframes()
    assert len(t) == len(a) == len(r)


@pytest.mark.asyncio
async def test_get_all_dataframes_issues_single_espn_request(provider):
    """Resolving ranking categories must reuse the payload already fetched
    for totals, not issue its own ESPN request."""
    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.headers = {"ETag": "e"}
    mock_resp.json.return_value = _api_teams_payload()
    provider._client.get = AsyncMock(return_value=mock_resp)

    totals = pl.DataFrame({"team_id": [1], "team_name": ["A"], "GP": [82], "PTS": [100]})
    provider.data_transformer.raw_standings_to_totals_df.return_value = totals
    provider.data_transformer.resolve_ranking_categories.return_value = ["PTS"]
    provider.data_transformer.totals_to_averages_df.return_value = pl.DataFrame({"team_id": [1]})
    provider.data_transformer.averages_to_rankings_df.return_value = pl.DataFrame({"team_id": [1], "RANK": [1]})

    await provider.get_all_dataframes()

    assert provider._client.get.await_count == 1


@pytest.mark.asyncio
async def test_get_averages_df_passes_resolved_categories(provider):
    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.headers = {"ETag": "e"}
    mock_resp.json.return_value = _api_teams_payload()
    provider._client.get = AsyncMock(return_value=mock_resp)

    # An equal frame left cached by an earlier test would be kept by identity.
    provider.cache_manager.totals_cache = {"etag": None, "data": None, "fetched_at": None}
    totals = pl.DataFrame({"team_id": [1], "team_name": ["A"], "GP": [82], "PTS": [100]})
    provider.data_transformer.raw_standings_to_totals_df.return_value = totals
    provider.data_transformer.resolve_ranking_categories.return_value = ["PTS", "TO"]

    await provider.get_averages_df()

    provider.data_transformer.totals_to_averages_df.assert_called_once_with(totals, ["PTS", "TO"])


@pytest.mark.asyncio
async def test_fallback_from_db_raises_when_no_rows(provider):
    """No DB fallback data for this league/season is a real 'nothing to
    serve' state, not a generic crash — the route layer maps DataSourceError
    to 503 so the frontend can show a specific message."""
    provider.db_service.get_latest_snapshot = AsyncMock(return_value=(None, []))

    with pytest.raises(DataSourceError, match="ESPN unavailable and no DB fallback data"):
        await provider._fallback_from_db()


@pytest.mark.asyncio
async def test_fallback_from_db_carries_categories_beyond_the_fixed_columns(provider):
    """get_latest_snapshot hands back category-code rows, so a league scoring
    more than the fixed 8 gets those categories in the fallback frame too."""
    rows = [{
        "team_id": 1, "team_name": "T",
        "FG%": 46.7, "FT%": 74.9, "3PM": 15.0, "REB": 43.0, "AST": 28.0,
        "STL": 9.0, "BLK": 4.0, "PTS": 112.0, "GP": 10.0,
        "FGM": 40.0, "FGA": 85.0, "FTM": 20.0, "FTA": 27.0, "TO": 18.0,
    }]
    provider.db_service.get_latest_snapshot = AsyncMock(return_value=("2025-01-01", rows))

    df = await provider._fallback_from_db()

    assert df["TO"][0] == 18.0
    for col in ["FG%", "FT%", "3PM", "REB", "AST", "STL", "BLK", "PTS", "GP", "TO"]:
        assert df[col].dtype == pl.Float64, f"{col} should be float, got {df[col].dtype}"


@pytest.mark.asyncio
async def test_get_team_names_reuses_cached_raw_payload(provider):
    """Reuses the raw standings payload already cached by get_totals_df —
    doesn't make an extra ESPN request when one is already in memory."""
    provider.cache_manager.totals_cache["raw"] = {"teams": [{"id": 1, "name": "Alpha"}]}
    provider.data_transformer.raw_standings_to_team_names.return_value = [
        {"team_id": 1, "team_name": "Alpha"}
    ]
    provider._client.get = AsyncMock()

    result = await provider.get_team_names()

    provider._client.get.assert_not_awaited()
    provider.data_transformer.raw_standings_to_team_names.assert_called_once_with(
        {"teams": [{"id": 1, "name": "Alpha"}]}
    )
    assert result == [{"team_id": 1, "team_name": "Alpha"}]


@pytest.mark.asyncio
async def test_get_team_names_fetches_fresh_when_nothing_cached(provider):
    """No cached payload yet (e.g. totals were never successfully fetched
    this run, as in preseason) -> a fresh standings request is made."""
    provider.cache_manager.totals_cache["raw"] = None
    raw_payload = {"teams": [{"id": 2, "name": "Beta"}]}
    mock_resp = MagicMock()
    mock_resp.json.return_value = raw_payload
    provider._client.get = AsyncMock(return_value=mock_resp)
    provider.data_transformer.raw_standings_to_team_names.return_value = [
        {"team_id": 2, "team_name": "Beta"}
    ]

    result = await provider.get_team_names()

    provider._client.get.assert_awaited_once()
    mock_resp.raise_for_status.assert_called_once()
    assert provider.cache_manager.totals_cache["raw"] == raw_payload
    assert result == [{"team_id": 2, "team_name": "Beta"}]


@pytest.mark.asyncio
async def test_get_team_names_raises_data_source_error_on_fetch_failure(provider):
    provider.cache_manager.totals_cache["raw"] = None
    provider._client.get = AsyncMock(side_effect=httpx.ConnectError("down"))

    with pytest.raises(DataSourceError, match="Error fetching team names"):
        await provider.get_team_names()


@pytest.mark.asyncio
async def test_get_team_abbrevs_reuses_cached_raw_payload(provider):
    provider.cache_manager.totals_cache["raw"] = {"teams": [{"id": 1, "abbrev": "ASAF"}]}
    provider.data_transformer.raw_standings_to_team_abbrevs.return_value = {1: "ASAF"}
    provider._client.get = AsyncMock()

    assert await provider.get_team_abbrevs() == {1: "ASAF"}
    provider._client.get.assert_not_awaited()


@pytest.mark.asyncio
async def test_get_ranking_categories_delegates_to_transformer(provider):
    """get_ranking_categories reads the raw payload already cached by a prior
    get_totals_df() call rather than fetching itself, so callers within the
    same request never trigger a second ESPN round trip."""
    provider.cache_manager.totals_cache = {"etag": "e1", "data": None, "raw": _api_teams_payload()}
    provider.data_transformer.resolve_ranking_categories.return_value = ["PTS", "TO"]

    categories = await provider.get_ranking_categories()

    assert categories == ["PTS", "TO"]
    provider.data_transformer.resolve_ranking_categories.assert_called_once_with(_api_teams_payload())
    provider._client.get.assert_not_called()


@pytest.mark.asyncio
async def test_get_ranking_categories_falls_back_when_settings_unreachable(provider):
    """No cached payload and ESPN down: fall back to the fixed categories rather
    than propagating the failure, since a date-range request can still be served
    from the DB."""
    from app.utils.constants import RANKING_CATEGORIES

    provider.cache_manager.totals_cache = {"etag": None, "data": None}
    provider._client.get = AsyncMock(side_effect=httpx.ConnectError("down"))
    provider.db_service.get_latest_snapshot = AsyncMock(return_value=(None, []))

    categories = await provider.get_ranking_categories()

    assert categories == list(RANKING_CATEGORIES)


@pytest.mark.asyncio
async def test_get_ranking_categories_loads_settings_when_cache_is_cold(provider):
    """The DB-backed date-range paths never fetch totals, so resolving from a
    cache nobody warmed silently returned the fixed 8 for a league scoring more."""
    payload = _api_teams_payload()
    payload["settings"] = {"scoringSettings": {"scoringItems": [
        {"statId": sid} for sid in (19, 20, 17, 3, 6, 2, 1, 0, 11)
    ]}}
    resp = MagicMock()
    resp.status_code = 200
    resp.headers = {"ETag": "e1"}
    resp.json.return_value = payload
    resp.raise_for_status = MagicMock()

    provider.cache_manager.totals_cache = {"etag": None, "data": None}
    provider._client.get = AsyncMock(return_value=resp)

    await provider.get_ranking_categories()

    provider._client.get.assert_awaited()
    provider.data_transformer.resolve_ranking_categories.assert_called_with(payload)


@pytest.mark.real_dataprovider
class TestExtraRankPayloads:
    """What actually reaches the JSONB column on the write path."""

    @staticmethod
    def _provider():
        from app.services.data_provider import DataProvider
        DataProvider._instance = None
        DataProvider._initialized = False
        provider = DataProvider()
        provider.db_service = AsyncMock()
        return provider

    @staticmethod
    def _averages(with_turnovers: bool):
        row_a = {'team_id': 1, 'team_name': 'Alpha', 'FG%': 0.47, 'FT%': 0.75,
                 '3PM': 12.0, 'AST': 25.0, 'REB': 44.0, 'STL': 8.0, 'BLK': 5.0,
                 'PTS': 112.0, 'GP': 47}
        row_b = {**row_a, 'team_id': 2, 'team_name': 'Beta', 'PTS': 118.0}
        if with_turnovers:
            row_a['TO'] = 16.0
            row_b['TO'] = 11.0
        return pl.DataFrame([row_a, row_b])

    def test_none_when_league_scores_only_fixed_categories(self):
        """No extras means the column stays NULL — the whole cost argument."""
        provider = self._provider()
        try:
            payload = provider._extra_rank_payloads(
                self._averages(with_turnovers=False), list(RANKING_CATEGORIES), set()
            )
            assert payload is None
        finally:
            from app.services.data_provider import DataProvider
            DataProvider._instance = None
            DataProvider._initialized = False

    def test_extra_category_is_ranked_and_totalled(self):
        provider = self._provider()
        try:
            payload = provider._extra_rank_payloads(
                self._averages(with_turnovers=True),
                list(RANKING_CATEGORIES) + ['TO'],
                {'TO'},
            )

            assert set(payload) == {1, 2}
            # TO is reverse-scored: Beta turns it over less, so it ranks higher.
            assert payload[2]['TO'] > payload[1]['TO']
            # TOTAL spans all 9 categories, which rk_total cannot represent.
            assert payload[1]['TOTAL'] > 0
            assert set(payload[1]) == {'TO', 'TOTAL'}
        finally:
            from app.services.data_provider import DataProvider
            DataProvider._instance = None
            DataProvider._initialized = False

    def test_payload_is_json_serializable(self):
        """numpy scalars off a DataFrame would otherwise blow up json.dumps."""
        provider = self._provider()
        try:
            payload = provider._extra_rank_payloads(
                self._averages(with_turnovers=True),
                list(RANKING_CATEGORIES) + ['TO'],
                set(),
            )
            json.dumps(payload[1])
        finally:
            from app.services.data_provider import DataProvider
            DataProvider._instance = None
            DataProvider._initialized = False


def _pro_team_schedules_payload():
    return {"settings": {"proTeams": [{"id": 18, "abbrev": "NY", "proGamesByScoringPeriod": {}}]}}


@pytest.fixture
def pro_schedules_provider(provider):
    provider.cache_manager.pro_team_schedules_cache = {"etag": None, "data": None, "fetched_at": 0.0}
    return provider


@pytest.mark.asyncio
async def test_get_pro_team_schedules_caches_payload_and_etag(pro_schedules_provider):
    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.headers = {"ETag": "pts-1"}
    mock_resp.json.return_value = _pro_team_schedules_payload()
    pro_schedules_provider._client.get = AsyncMock(return_value=mock_resp)

    first = await pro_schedules_provider.get_pro_team_schedules()
    second = await pro_schedules_provider.get_pro_team_schedules()

    assert first == _pro_team_schedules_payload()
    assert second is first
    assert pro_schedules_provider._client.get.await_count == 1
    assert pro_schedules_provider.cache_manager.pro_team_schedules_cache["etag"] == "pts-1"
    url = pro_schedules_provider._client.get.await_args.args[0]
    assert url.endswith("?view=proTeamSchedules_wl")


@pytest.mark.asyncio
async def test_get_pro_team_schedules_refetches_after_ttl(pro_schedules_provider, monkeypatch):
    clock = 1000.0
    monkeypatch.setattr(data_provider_module.time, "monotonic", lambda: clock)

    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.headers = {"ETag": "pts-1"}
    mock_resp.json.return_value = _pro_team_schedules_payload()
    pro_schedules_provider._client.get = AsyncMock(return_value=mock_resp)

    await pro_schedules_provider.get_pro_team_schedules()
    clock += freshness.SCHEDULE.quiet_s + 1
    await pro_schedules_provider.get_pro_team_schedules()

    assert pro_schedules_provider._client.get.await_count == 2
    assert pro_schedules_provider._client.get.await_args.kwargs["headers"]["If-None-Match"] == "pts-1"


@pytest.mark.asyncio
async def test_get_pro_team_schedules_304_keeps_cached_payload(pro_schedules_provider, monkeypatch):
    clock = 1000.0
    monkeypatch.setattr(data_provider_module.time, "monotonic", lambda: clock)
    cached = _pro_team_schedules_payload()
    pro_schedules_provider.cache_manager.pro_team_schedules_cache = {
        "etag": "pts-1", "data": cached, "fetched_at": clock,
    }
    clock += freshness.SCHEDULE.quiet_s + 1

    mock_resp = MagicMock()
    mock_resp.status_code = 304
    pro_schedules_provider._client.get = AsyncMock(return_value=mock_resp)

    assert await pro_schedules_provider.get_pro_team_schedules() is cached


@pytest.mark.asyncio
async def test_get_pro_team_schedules_serves_stale_payload_on_failure(pro_schedules_provider, monkeypatch):
    clock = 1000.0
    monkeypatch.setattr(data_provider_module.time, "monotonic", lambda: clock)
    cached = _pro_team_schedules_payload()
    pro_schedules_provider.cache_manager.pro_team_schedules_cache = {
        "etag": "pts-1", "data": cached, "fetched_at": clock,
    }
    clock += freshness.SCHEDULE.quiet_s + 1
    pro_schedules_provider._client.get = AsyncMock(side_effect=httpx.RequestError("boom"))

    assert await pro_schedules_provider.get_pro_team_schedules() is cached


@pytest.mark.asyncio
async def test_get_pro_team_schedules_raises_without_any_cache(pro_schedules_provider):
    pro_schedules_provider._client.get = AsyncMock(side_effect=httpx.RequestError("boom"))

    with pytest.raises(DataSourceError):
        await pro_schedules_provider.get_pro_team_schedules()


# --- standings TTL (#4) ---------------------------------------------------
# Every page load fans out to several endpoints that each call get_totals_df.
# A short TTL lets those share one ESPN round trip instead of queueing behind
# _fetch_lock for one request apiece.

def _standings_resp(status=200, etag="e1"):
    resp = MagicMock()
    resp.status_code = status
    resp.headers = {"ETag": etag}
    resp.json.return_value = _api_teams_payload()
    return resp


@pytest.fixture
def ttl_provider(provider, monkeypatch):
    provider.cache_manager.totals_cache = {"etag": None, "data": None, "fetched_at": None}
    clock = {"now": 1000.0}
    monkeypatch.setattr(data_provider_module.time, "monotonic", lambda: clock["now"])
    provider.clock = clock
    return provider


@pytest.mark.asyncio
async def test_get_totals_within_ttl_reuses_cached_frame(ttl_provider):
    ttl_provider._client.get = AsyncMock(return_value=_standings_resp())

    first = await ttl_provider.get_totals_df()
    ttl_provider.clock["now"] += data_provider_module.TOTALS_TTL_SECONDS - 1
    second = await ttl_provider.get_totals_df()

    assert ttl_provider._client.get.await_count == 1
    assert second is first


@pytest.mark.asyncio
async def test_get_totals_after_ttl_revalidates_with_etag(ttl_provider):
    ttl_provider._client.get = AsyncMock(return_value=_standings_resp())
    await ttl_provider.get_totals_df()

    ttl_provider.clock["now"] += freshness.STANDINGS.games_s + 1
    ttl_provider._client.get = AsyncMock(return_value=_standings_resp(status=304))
    await ttl_provider.get_totals_df()

    assert ttl_provider._client.get.await_count == 1
    assert ttl_provider._client.get.await_args.kwargs["headers"]["If-None-Match"] == "e1"


@pytest.mark.asyncio
async def test_get_totals_304_restarts_ttl(ttl_provider):
    cached = pl.DataFrame({"team_id": [99]})
    ttl_provider.cache_manager.totals_cache = {"etag": "old", "data": cached, "fetched_at": None}
    ttl_provider._client.get = AsyncMock(return_value=_standings_resp(status=304))

    await ttl_provider.get_totals_df()
    ttl_provider.clock["now"] += data_provider_module.TOTALS_TTL_SECONDS - 1
    df = await ttl_provider.get_totals_df()

    assert ttl_provider._client.get.await_count == 1
    assert_pl_frame_equal(df, cached)


@pytest.mark.asyncio
async def test_get_totals_concurrent_callers_share_one_request(ttl_provider):
    ttl_provider._client.get = AsyncMock(return_value=_standings_resp())

    frames = await asyncio.gather(*(ttl_provider.get_totals_df() for _ in range(10)))

    urls = [call.args[0] for call in ttl_provider._client.get.await_args_list]
    assert urls.count(ttl_provider.espn_standings_url) == 1
    assert all(f is frames[0] for f in frames)


@pytest.mark.asyncio
async def test_get_totals_espn_failure_does_not_start_ttl(ttl_provider):
    cached = pl.DataFrame({"team_id": [7]})
    ttl_provider.cache_manager.totals_cache = {"etag": "e", "data": cached, "fetched_at": None}
    ttl_provider._client.get = AsyncMock(side_effect=RuntimeError("network"))

    assert_pl_frame_equal(await ttl_provider.get_totals_df(), cached)
    assert_pl_frame_equal(await ttl_provider.get_totals_df(), cached)

    # ESPN is retried on every call while it's failing, same as before
    assert ttl_provider._client.get.await_count == 2


@pytest.mark.asyncio
async def test_get_totals_db_fallback_does_not_start_ttl(ttl_provider):
    ttl_provider._client.get = AsyncMock(side_effect=RuntimeError("network"))
    ttl_provider.db_service.get_latest_snapshot = AsyncMock(
        return_value=("2025-01-01", [{"team_id": 1, "team_name": "T", "pts": 1, "date": "2025-01-01"}])
    )
    await ttl_provider.get_totals_df()

    ttl_provider._client.get = AsyncMock(return_value=_standings_resp())
    await ttl_provider.get_totals_df()

    assert ttl_provider._client.get.await_count == 1
    assert ttl_provider.cache_manager.totals_cache["data_date"] is None


@pytest.mark.asyncio
async def test_get_totals_expires_after_invalidate_cache(ttl_provider):
    ttl_provider._client.get = AsyncMock(return_value=_standings_resp())
    await ttl_provider.get_totals_df()

    ttl_provider.cache_manager.invalidate_cache()
    await ttl_provider.get_totals_df()

    assert ttl_provider._client.get.await_count == 2


@pytest.mark.asyncio
async def test_sync_db_now_ignores_totals_ttl(ttl_provider):
    ttl_provider._client.get = AsyncMock(return_value=_standings_resp())
    ttl_provider.db_service.get_db_max_scoring_period = AsyncMock(return_value=99)
    await ttl_provider.get_totals_df()

    await ttl_provider.sync_db_now()

    assert ttl_provider._client.get.await_count == 2


@pytest.mark.asyncio
async def test_sync_db_now_304_keeps_the_cached_frame(ttl_provider):
    ttl_provider._client.get = AsyncMock(return_value=_standings_resp())
    ttl_provider.db_service.get_db_max_scoring_period = AsyncMock(return_value=99)
    first = await ttl_provider.get_totals_df()

    ttl_provider._client.get = AsyncMock(return_value=_standings_resp(status=304))
    assert await ttl_provider.sync_db_now() is False

    sent = ttl_provider._client.get.await_args.kwargs["headers"]
    assert sent == {"If-None-Match": "e1"}
    assert await ttl_provider.get_totals_df() is first
    assert ttl_provider._client.get.await_count == 1  # the 304 restarted the TTL


@pytest.mark.asyncio
async def test_sync_db_now_304_still_syncs_a_behind_snapshot(ttl_provider):
    ttl_provider._client.get = AsyncMock(return_value=_standings_resp())
    ttl_provider.db_service.get_db_max_scoring_period = AsyncMock(return_value=0)
    first = await ttl_provider.get_totals_df()
    ttl_provider._sync_db_if_needed = AsyncMock()

    ttl_provider._client.get = AsyncMock(return_value=_standings_resp(status=304))
    assert await ttl_provider.sync_db_now() is True
    # The payload carries no standingsUpdateDate, so the G1 guard gets None.
    ttl_provider._sync_db_if_needed.assert_awaited_once_with(5, first, None)


@pytest.mark.asyncio
async def test_sync_db_now_fetches_unconditionally_after_db_fallback(ttl_provider):
    ttl_provider.cache_manager.totals_cache = {"etag": None, "data": pl.DataFrame({"team_id": [1]}), "fetched_at": None}
    ttl_provider._client.get = AsyncMock(return_value=_standings_resp())
    ttl_provider.db_service.get_db_max_scoring_period = AsyncMock(return_value=99)
    await ttl_provider.sync_db_now()
    assert ttl_provider._client.get.await_args.kwargs["headers"] == {}


@pytest.mark.asyncio
async def test_sync_db_now_fresh_fetch_restarts_totals_ttl(ttl_provider):
    ttl_provider._client.get = AsyncMock(return_value=_standings_resp())
    ttl_provider.db_service.get_db_max_scoring_period = AsyncMock(return_value=99)

    await ttl_provider.sync_db_now()
    await ttl_provider.get_totals_df()

    assert ttl_provider._client.get.await_count == 1


@pytest.mark.asyncio
@pytest.mark.parametrize("draft_detail, cached", [
    ({"drafted": True, "picks": [{"playerId": 1}]}, True),
    ({"drafted": False, "inProgress": True, "picks": [{"playerId": 1}]}, False),
    ({"drafted": False, "picks": []}, False),
])
async def test_draft_detail_cached_only_once_drafted(draft_detail, cached):
    from unittest.mock import AsyncMock, MagicMock
    from app.services.data_provider import DataProvider

    provider = object.__new__(DataProvider)
    provider.cache_manager = MagicMock(draft_detail_cache=None)
    provider.logger = MagicMock()
    provider.espn_draft_detail_url = "http://espn/draft"
    response = MagicMock()
    response.json.return_value = {"draftDetail": draft_detail}
    provider._client = MagicMock(get=AsyncMock(return_value=response))

    result = await provider.get_draft_detail_raw()

    assert result == {"draftDetail": draft_detail}
    assert (provider.cache_manager.draft_detail_cache is not None) == cached


@pytest.fixture
def lineup_provider(provider, monkeypatch):
    provider.cache_manager.lineup_slots_cache = {"etag": None, "data": None, "fetched_at": 0.0}
    provider.data_transformer.parse_lineup_slots.return_value = {10: "PG"}
    clock = {"now": 1000.0}
    monkeypatch.setattr(data_provider_module.time, "monotonic", lambda: clock["now"])
    provider.clock = clock
    return provider


def _roster_resp(status_code=200, etag="r1"):
    resp = MagicMock()
    resp.status_code = status_code
    resp.headers = {"ETag": etag}
    resp.json.return_value = {"teams": []}
    return resp


@pytest.mark.asyncio
async def test_get_lineup_slots_caches_within_ttl(lineup_provider):
    lineup_provider._client.get = AsyncMock(return_value=_roster_resp())

    first = await lineup_provider.get_lineup_slots()
    second = await lineup_provider.get_lineup_slots()

    assert first == {10: "PG"}
    assert second is first
    assert lineup_provider._client.get.await_count == 1
    assert lineup_provider._client.get.await_args.args[0].endswith("?view=mMatchup")


@pytest.mark.asyncio
async def test_get_lineup_slots_revalidates_with_etag_after_ttl(lineup_provider):
    lineup_provider._client.get = AsyncMock(return_value=_roster_resp())
    first = await lineup_provider.get_lineup_slots()

    lineup_provider.clock["now"] += freshness.LINEUPS.quiet_s + 1
    lineup_provider._client.get = AsyncMock(return_value=_roster_resp(status_code=304))
    second = await lineup_provider.get_lineup_slots()

    assert second is first
    assert lineup_provider._client.get.await_args.kwargs["headers"]["If-None-Match"] == "r1"


@pytest.mark.asyncio
async def test_get_lineup_slots_failure_serves_last_good_or_empty(lineup_provider):
    lineup_provider._client.get = AsyncMock(side_effect=httpx.ConnectError("down"))
    assert await lineup_provider.get_lineup_slots() == {}

    lineup_provider._client.get = AsyncMock(return_value=_roster_resp())
    good = await lineup_provider.get_lineup_slots()
    lineup_provider.clock["now"] += freshness.LINEUPS.quiet_s + 1
    lineup_provider._client.get = AsyncMock(side_effect=httpx.ConnectError("down"))
    assert await lineup_provider.get_lineup_slots() is good


class _Built:
    """Stands in for a response model: memo_response only needs model_copy."""

    def __init__(self, n, last_updated=None):
        self.n, self.last_updated = n, last_updated

    def model_copy(self, update):
        return _Built(self.n, update['last_updated'])


@pytest.mark.asyncio
async def test_memo_response_reuses_until_standings_change(provider):
    totals = [pl.DataFrame({"team_id": [1]})]
    provider.get_totals_df = AsyncMock(side_effect=lambda: totals[0])
    provider.get_ranking_categories = AsyncMock(return_value=["PTS"])
    provider.get_reverse_categories = AsyncMock(return_value=set())
    builds = []

    async def build():
        builds.append(1)
        return _Built(len(builds))

    first = await provider.memo_response("rankings", ("PTS", "asc"), build)
    again = await provider.memo_response("rankings", ("PTS", "asc"), build)
    assert len(builds) == 1 and again.n == first.n and again.last_updated is not None

    await provider.memo_response("rankings", (None, "desc"), build)  # other params: own entry
    assert len(builds) == 2

    totals[0] = pl.DataFrame({"team_id": [1]})  # ESPN returned new standings
    assert (await provider.memo_response("rankings", ("PTS", "asc"), build)).n == 3

    provider.get_ranking_categories = AsyncMock(return_value=["PTS", "TO"])
    assert (await provider.memo_response("rankings", ("PTS", "asc"), build)).n == 4


@pytest.mark.asyncio
async def test_get_standings_updated_at_reads_cached_payload(provider):
    payload = {"status": {"standingsUpdateDate": 1793001787401}}
    provider.cache_manager.totals_cache = {"etag": "e1", "data": None, "raw": payload}
    stamp = datetime(2026, 10, 26, 8, 3)
    provider.data_transformer.resolve_standings_updated_at.return_value = stamp

    assert await provider.get_standings_updated_at() == stamp
    provider.data_transformer.resolve_standings_updated_at.assert_called_once_with(payload)
    provider._client.get.assert_not_called()


@pytest.mark.asyncio
async def test_get_standings_updated_at_is_none_on_db_fallback(provider):
    """The cached payload predates the snapshot being served; the data-date
    badge already tells the user how old the data is."""
    provider.cache_manager.totals_cache = {
        "etag": None, "data": None, "data_date": datetime(2026, 10, 20).date(),
        "raw": {"status": {"standingsUpdateDate": 1793001787401}},
    }

    assert await provider.get_standings_updated_at() is None


# --- a failed snapshot write is not a finished one --------------------------

class _DownPool:
    """A pool whose connections all fail: the database is unreachable."""

    def acquire(self):
        class _Conn:
            async def __aenter__(self):
                raise ConnectionError("database unreachable")

            async def __aexit__(self, *exc):
                return False
        return _Conn()


def _full_totals_frame():
    return pl.DataFrame({
        'team_id': [1, 2], 'team_name': ['A', 'B'], 'GP': [10, 10],
        'FGM': [40, 41], 'FGA': [80, 85], 'FG%': [0.5, 0.48], 'FTM': [10, 11], 'FTA': [12, 14], 'FT%': [0.83, 0.79],
        '3PM': [9, 8], 'AST': [20, 21], 'REB': [30, 31], 'STL': [5, 6], 'BLK': [3, 4], 'PTS': [100, 101],
    })


@pytest.mark.asyncio
async def test_a_day_whose_db_write_failed_is_written_by_the_next_sync(provider, monkeypatch):
    """The upserts log a database error and return; the day must then stay
    unsynced so the next payload writes it, not be marked done and lost."""
    from app.config import settings
    from app.services.data_transformer import DataTransformer
    from app.services.db_service import DBService

    monkeypatch.setattr(settings, 'database_url', 'postgres://test/x')
    db = DBService.__new__(DBService)
    monkeypatch.setattr(db, '_get_pool', AsyncMock(return_value=_DownPool()))
    provider.db_service = db
    provider.data_transformer = DataTransformer()
    provider.get_ranking_categories = AsyncMock(return_value=list(RANKING_CATEGORIES))
    provider.get_reverse_categories = AsyncMock(return_value=set())
    provider._schedule_games = AsyncMock(return_value={})

    assert await provider._sync_db_if_needed(6, _full_totals_frame()) is False
    assert provider.known_snapshot_period() == 0

    # The database is back: the same day is written.
    for name in ('upsert_rankings_averages', 'upsert_rankings_totals', 'upsert_daily_snapshot'):
        monkeypatch.setattr(db, name, AsyncMock(return_value=True))
    monkeypatch.setattr(db, 'get_db_max_scoring_period', AsyncMock(return_value=0))
    await provider._sync_db_if_needed(6, _full_totals_frame())
    db.upsert_daily_snapshot.assert_awaited_once()
    assert provider.known_snapshot_period() == 5
