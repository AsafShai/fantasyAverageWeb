import polars as pl
import os
import pytest
import pytest_asyncio
from fastapi.testclient import TestClient
from httpx import AsyncClient
from unittest.mock import AsyncMock, patch
import asyncio

# Mock environment variables for testing
os.environ.update({
    "SEASON_ID": "2026",
    "LEAGUE_ID": "1234567890",
    "CORS_ORIGINS": "http://localhost:3000,http://localhost:5173",
    "ENVIRONMENT": "test",
    "LOG_LEVEL": "WARNING",
    "PORT": "8000",
    "LEAGUE_ACTIVITY_WARM": "false",
    "KEEP_WARM_ENABLED": "false",
})

# Import after setting environment variables
from app.main import app
from app.services.data_provider import DataProvider
from app.services.db_service import DBService

@pytest.fixture(autouse=True)
def _unpatched_db_pool():
    """monkeypatch undoes a patch on the DBService singleton by writing the bound
    method back onto the instance, where it hides any later patch of the class."""
    yield
    if DBService._instance is not None:
        DBService._instance.__dict__.pop("_get_pool", None)

@pytest.fixture(scope="session")
def event_loop():
    """Create an instance of the default event loop for the test session."""
    policy = asyncio.get_event_loop_policy()
    loop = policy.new_event_loop()
    yield loop
    loop.close()

class MockDBService:
    """Mock DBService covering only the methods the dynamic time-range player
    stats feature needs; returns empty fs_player_games aggregates. Season
    presets still use the mocked ESPN frame; last_7/15/30 only zero rostered
    players when the aggregate has at least one game in the window."""

    async def aggregate_player_games(self, start, end, season):
        import polars as pl
        return pl.DataFrame(), None, None

    async def get_latest_game_date(self, season):
        return None

    async def get_usage_components(self, season, start, end):
        return pl.DataFrame()


# Create a mock DataProvider class that behaves properly with the singleton pattern
class MockDataProvider:
    """Mock DataProvider that doesn't interfere with singleton pattern."""

    def __init__(self):
        self.db_service = MockDBService()
        # What get_live_state returns: None is the flag-off behaviour (no live
        # block); a test sets a LiveState to simulate the flag on.
        self.live_state = None
        self.live_calls = []

        # Sample DataFrames that match the expected structure
        self.sample_totals_df = pl.DataFrame({
            'team_id': [1, 2, 3],
            'team_name': ['Team Alpha', 'Team Beta', 'Team Gamma'],
            'FGM': [3842, 3756, 3699],
            'FGA': [8234, 8456, 8123], 
            'FG%': [46.7, 44.4, 45.5],
            'FTM': [1523, 1645, 1456],
            'FTA': [2034, 2156, 1923],
            'FT%': [74.9, 76.3, 75.7],
            '3PM': [1245, 1367, 1123],
            'AST': [2345, 2267, 2456],
            'REB': [3567, 3423, 3678],
            'STL': [756, 689, 823],
            'BLK': [456, 534, 423],
            'PTS': [9452, 9924, 8977],
            'GP': [82, 82, 82]
        })
        
        self.sample_averages_df = pl.DataFrame({
            'team_id': [1, 2, 3],
            'team_name': ['Team Alpha', 'Team Beta', 'Team Gamma'],
            'FG%': [46.7, 44.4, 45.5],
            'FT%': [74.9, 76.3, 75.7],
            '3PM': [15.2, 16.7, 13.7],
            'AST': [28.6, 27.6, 30.0],
            'REB': [43.5, 41.7, 44.9],
            'STL': [9.2, 8.4, 10.0],
            'BLK': [5.6, 6.5, 5.2],
            'PTS': [115.3, 121.0, 109.5],
            'GP': [82, 82, 82]
        })
        
        self.sample_rankings_df = pl.DataFrame({
            'team_id': [1, 2, 3],
            'team_name': ['Team Alpha', 'Team Beta', 'Team Gamma'],
            'FG%': [2, 3, 1],
            'FT%': [3, 1, 2],
            '3PM': [2, 1, 3],
            'AST': [2, 3, 1],
            'REB': [2, 3, 1],
            'STL': [2, 3, 1],
            'BLK': [3, 1, 2],
            'PTS': [2, 1, 3],
            'TOTAL_POINTS': [18, 17, 15],
            'RANK': [1, 2, 3],
            'GP': [82, 82, 82]
        })
        
        self.sample_players_df = pl.DataFrame({
            'team_id': [1, 1, 2, 2, 3, 3],
            'player_id': [101, 102, 201, 202, 301, 302],
            'Name': ['Player A1', 'Player A2', 'Player B1', 'Player B2', 'Player C1', 'Player C2'],
            'Pro Team': ['Team Alpha', 'Team Alpha', 'Team Beta', 'Team Beta', 'Team Gamma', 'Team Gamma'],
            'Positions': ['PG', 'SF', 'SG', 'PF', 'C', 'SF'],
            'PTS': [20.5, 18.2, 22.1, 16.8, 19.5, 15.2],
            'REB': [5.2, 7.8, 4.1, 9.2, 11.5, 6.3],
            'AST': [8.1, 3.2, 6.5, 2.8, 2.1, 4.7],
            'STL': [1.2, 0.8, 1.5, 0.9, 0.7, 1.1],
            'BLK': [0.5, 2.1, 0.3, 1.8, 2.5, 0.6],
            'FGM': [8.2, 6.9, 9.1, 6.4, 7.8, 5.9],
            'FGA': [17.5, 14.2, 19.8, 13.6, 16.1, 12.7],
            'FTM': [3.1, 2.4, 3.8, 2.1, 2.9, 2.0],
            'FTA': [3.8, 3.0, 4.5, 2.6, 3.6, 2.5],
            'FG%': [46.9, 48.6, 46.0, 47.1, 48.4, 46.5],
            'FT%': [81.6, 80.0, 84.4, 80.8, 80.6, 80.0],
            '3PM': [2.8, 1.2, 3.4, 0.8, 0.9, 1.6],
            'GP': [72, 68, 75, 70, 74, 69],
            'MIN': [28.5, 27.4, 30.1, 26.8, 29.6, 27.8]
        })
    
    async def get_totals_df(self, live=False, settled=False):
        self.live_calls.append(('totals', live))
        return self.sample_totals_df

    async def memo_response(self, name, params, build, live=False):
        self.live_calls.append((name, live))
        return await build()

    async def get_live_state(self, include_finals=False):
        self.live_calls.append(('state', include_finals))
        return self.live_state
    
    async def get_averages_df(self, live=False):
        self.live_calls.append(('averages', live))
        return self.sample_averages_df
    
    async def get_rankings_df(self, live=False):
        self.live_calls.append(('rankings', live))
        return self.sample_rankings_df

    async def get_players_df(self, stat_split_type_id: int = 0):
        return self.sample_players_df

    async def get_all_dataframes(self, live=False):
        self.live_calls.append(('all', live))
        return (self.sample_totals_df, self.sample_averages_df, self.sample_rankings_df)

    async def get_ranking_categories(self):
        from app.utils.constants import RANKING_CATEGORIES
        return list(RANKING_CATEGORIES)

    async def get_reverse_categories(self):
        return set()

    async def get_trade_deadline(self):
        return None

    async def get_standings_updated_at(self):
        return None

    def cached_totals_raw(self):
        return None

    async def get_slot_usage(self, raw=None, live=False):
        self.live_calls.append(('slots', live))
        return {}

    async def get_starters_live(self, team_id):
        self.live_calls.append(('starters', True))
        return 2

    async def get_lineup_slots(self):
        return {}

    async def get_draft_detail_raw(self):
        return {
            'draftDetail': {
                'picks': [
                    {'overallPickNumber': 1, 'roundId': 1, 'teamId': 1, 'playerId': 101},
                    {'overallPickNumber': 2, 'roundId': 1, 'teamId': 2, 'playerId': 201},
                ]
            }
        }

    async def get_players_directory(self):
        return {101: 'Player A1', 201: 'Player B1'}

    def get_data_date(self):
        return None

    async def close(self):
        pass

@pytest.fixture(scope="session", autouse=True)
def mock_data_provider_globally():
    """Mock the DataProvider globally for all tests to avoid HTTP client issues."""
    mock_provider = MockDataProvider()

    # Mock the original DataProvider class methods to avoid HTTP calls
    with patch.object(DataProvider, '__new__', return_value=mock_provider), \
         patch.object(DataProvider, '__init__', return_value=None), \
         patch('app.services.data_provider.get_data_provider', return_value=mock_provider):
        yield mock_provider

@pytest.fixture(autouse=True)
def block_real_network(request):
    """Unit tests must not reach ESPN/NBA: a real call is slow, flaky and only
    "passes" because the code falls back when it fails. Refuse httpx's real
    transports (mock and ASGI transports are separate classes and still work);
    the code under test sees a ConnectError, as if the source were down.
    Tests marked `live` are exempt."""
    if request.node.get_closest_marker("live"):
        yield
        return
    import httpx

    def refuse(self, req, *args, **kwargs):
        raise httpx.ConnectError(f"real network blocked in tests: {req.url.host}", request=req)

    async def refuse_async(self, req, *args, **kwargs):
        refuse(self, req)

    with patch.object(httpx.HTTPTransport, "handle_request", refuse), \
         patch.object(httpx.AsyncHTTPTransport, "handle_async_request", refuse_async):
        yield


@pytest.fixture(autouse=True)
def reset_season_anchor_cache():
    """The anchor-date cache is a module-level dict with a multi-hour TTL —
    reset it every test so state can't leak across tests/files."""
    from app.services.player_service import _season_anchor_cache
    _season_anchor_cache.clear()
    _season_anchor_cache.update({'season': None, 'date': None, 'ts': None})
    yield
    _season_anchor_cache.clear()
    _season_anchor_cache.update({'season': None, 'date': None, 'ts': None})

@pytest.fixture(autouse=True)
def reset_espn_site_host():
    """A test that gets a 403 from site.api.espn.com switches every later ESPN
    request to the mirror host for half an hour: start each test on the first host."""
    from model_stats_inference.espn import site_host
    site_host.reset()
    yield
    site_host.reset()

@pytest.fixture(autouse=True)
def reset_windowed_players_cache():
    """Same as reset_season_anchor_cache, for the windowed-players preset cache."""
    from app.services.player_service import _preset_agg_cache, _windowed_players_cache
    _windowed_players_cache.clear()
    _preset_agg_cache.clear()
    yield
    _windowed_players_cache.clear()
    _preset_agg_cache.clear()

@pytest.fixture(autouse=True)
def reset_box_store_and_data_generations():
    """The in-memory box-score store and the write generations caches key on
    are process state."""
    from app.services import player_box_store
    from app.services.db_service import DBService
    from app.utils import data_generation
    from app.services import with_without_service
    from app.services.roster_stints import service as stints_service
    with_without_service.clear_cache()
    stints_service.clear_cache()
    player_box_store.clear()
    data_generation.reset()
    DBService._recent_dates.clear()
    DBService._season_snapshots.clear()
    DBService._rankings_seasons.clear()
    DBService._season_snapshot_loads.clear()
    DBService._rankings_season_loads.clear()
    yield
    player_box_store.clear()
    data_generation.reset()
    DBService._recent_dates.clear()
    DBService._season_snapshots.clear()
    DBService._rankings_seasons.clear()
    DBService._season_snapshot_loads.clear()
    DBService._rankings_season_loads.clear()

@pytest.fixture(autouse=True)
def reset_leaderboard_cache():
    """The minigame leaderboards are kept in memory between submits."""
    from app.minigames import leaderboard
    leaderboard.clear_cache()
    yield
    leaderboard.clear_cache()

@pytest.fixture(autouse=True)
def no_read_prewarm(monkeypatch):
    """The startup's and the jobs' cache refill (read_prewarm) reads through the real services:
    off in unit tests, which fake the job's own database. test_read_prewarm
    runs the real steps (imported before this patch)."""
    from app.services import read_prewarm
    read_prewarm.reset()
    monkeypatch.setattr(read_prewarm, "_startup_steps", list)
    monkeypatch.setattr(read_prewarm, "_nightly_steps", list)
    monkeypatch.setattr(read_prewarm, "_standings_steps", list)
    yield
    read_prewarm.reset()

@pytest.fixture(autouse=True)
def reset_injury_db_queue():
    """Injury report changes queued for the deferred DB flush are module state."""
    from app.services import db_service, injury_service
    injury_service._pending_db_writes.clear()
    injury_service._oldest_change_at = None
    injury_service._startup_stamped.clear()
    injury_service._table_rows = None
    injury_service._reports_by_date.clear()
    db_service._last_db_use = None   # what the flush asks: is the database awake?
    yield
    db_service._last_db_use = None
    injury_service._pending_db_writes.clear()
    injury_service._oldest_change_at = None
    injury_service._startup_stamped.clear()
    injury_service._table_rows = None
    injury_service._reports_by_date.clear()

@pytest.fixture(autouse=True)
def reset_surprise_read_cache():
    """The surprises read side is a module-level cache with a multi-hour TTL."""
    from app.services.surprise_service import clear_surprise_read_cache
    clear_surprise_read_cache()
    yield
    clear_surprise_read_cache()

@pytest.fixture(autouse=True)
def reset_nba_stats_service_singleton():
    """NBAStatsService is a singleton (pooled httpx client + TTL caches
    persisting across requests in production) — reset it every test so
    cached values/mocked clients from one test can't leak into another,
    across any test file."""
    from app.services.nba_stats_service import NBAStatsService
    NBAStatsService._instance = None
    NBAStatsService._initialized = False
    yield
    NBAStatsService._instance = None
    NBAStatsService._initialized = False

async def _idle():
    """Stand-in for a background scheduler/warm-up: never does any work."""


@pytest.fixture
def test_client():
    """Create a test client for the FastAPI application.

    Entering the client runs the app's lifespan. Its startup work (season-date
    lookups, injury PDF fetch, player-catalog warm, schedulers, projection
    model warm) is stubbed here: unstubbed, every test made ~7 real requests to
    ESPN/NBA and spent ~1.8 s starting up. The lifespan itself is tested in
    tests/test_startup.py.
    """
    from app import main
    with patch.object(main, "derive_season_start", AsyncMock(return_value=None)), \
         patch.object(main.schedule_service, "get_season_end_date", AsyncMock(return_value=None)), \
         patch.object(main.injury_service, "initialize", AsyncMock()), \
         patch.object(main.nba_player_catalog, "warm_cache", AsyncMock(return_value=1)), \
         patch.object(main.injury_service, "start_scheduler", _idle), \
         patch.object(main.injury_service, "recheck_startup_stamps", _idle), \
         patch.object(main.estimator_scheduler, "start_scheduler", _idle), \
         patch.object(main.model_nightly_scheduler, "start_scheduler", _idle), \
         patch.object(main.nba_players_scheduler, "start_scheduler", _idle), \
         patch.object(main.adp_snapshot_scheduler, "start_scheduler", _idle), \
         patch.object(main.LiveProjectionService, "warm", lambda self: _idle()), \
         TestClient(app) as client:
        yield client

@pytest_asyncio.fixture
async def async_client():
    """Create an async test client for the FastAPI application."""
    async with AsyncClient(app=app, base_url="http://test") as ac:
        yield ac


# Shared DataFrame fixtures - consolidated from individual test files
@pytest.fixture
def sample_totals_df():
    """Sample totals DataFrame for testing - matches ESPN data structure"""
    return pl.DataFrame({
        'team_id': [1, 2, 3],
        'team_name': ['Team Alpha', 'Team Beta', 'Team Gamma'],
        'FGM': [3842, 3756, 3699],
        'FGA': [8234, 8456, 8123], 
        'FG%': [46.7, 44.4, 45.5],
        'FTM': [1523, 1645, 1456],
        'FTA': [2034, 2156, 1923],
        'FT%': [74.9, 76.3, 75.7],
        '3PM': [1245, 1367, 1123],
        'AST': [2345, 2267, 2456],
        'REB': [3567, 3423, 3678],
        'STL': [756, 689, 823],
        'BLK': [456, 534, 423],
        'PTS': [9452, 9924, 8977],
        'GP': [82, 82, 82]
    })

@pytest.fixture
def sample_averages_df():
    """Sample averages DataFrame for testing - matches per-game structure"""
    return pl.DataFrame({
        'team_id': [1, 2, 3],
        'team_name': ['Team Alpha', 'Team Beta', 'Team Gamma'],
        'FG%': [46.7, 44.4, 45.5],
        'FT%': [74.9, 76.3, 75.7],
        '3PM': [15.2, 16.7, 13.7],
        'AST': [28.6, 27.6, 30.0],
        'REB': [43.5, 41.7, 44.9],
        'STL': [9.2, 8.4, 10.0],
        'BLK': [5.6, 6.5, 5.2],
        'PTS': [115.3, 121.0, 109.5],
        'GP': [82, 82, 82]
    })

@pytest.fixture
def sample_rankings_df():
    """Sample rankings DataFrame for testing - matches ranking structure"""
    return pl.DataFrame({
        'team_id': [1, 2, 3],
        'team_name': ['Team Alpha', 'Team Beta', 'Team Gamma'],
        'FG%': [2, 3, 1],
        'FT%': [3, 1, 2],
        '3PM': [2, 1, 3],
        'AST': [2, 3, 1],
        'REB': [2, 3, 1],
        'STL': [2, 3, 1],
        'BLK': [3, 1, 2],
        'PTS': [2, 1, 3],
        'TOTAL_POINTS': [18, 17, 15],
        'RANK': [1, 2, 3],
        'GP': [82, 82, 82]
    })

@pytest.fixture
def sample_stats_calculator_averages_df():
    """Sample averages DataFrame for stats calculator testing - values create distinct rankings"""
    return pl.DataFrame({
        'team_id': [1, 2, 3],
        'team_name': ['Team Alpha', 'Team Beta', 'Team Gamma'],
        'FG%': [48.0, 44.0, 46.0],   
        'FT%': [76.0, 78.0, 74.0],   
        '3PM': [16.0, 18.0, 14.0],   
        'AST': [30.0, 26.0, 28.0],   
        'REB': [45.0, 40.0, 42.0],   
        'STL': [10.0, 8.0, 9.0],     
        'BLK': [6.0, 7.0, 5.0],      
        'PTS': [118.0, 122.0, 115.0],
        'GP': [82, 82, 82]
    })


@pytest.fixture(autouse=True)
def _no_roster_stints_network():
    """The nightly catch-up and startup rebuild roster stints, which downloads
    the NBA movement feed and ESPN rosters. Tests of those flows don't need it."""
    from app.services.roster_stints.service import RosterStintsService
    with patch.object(RosterStintsService, "rebuild", AsyncMock()), \
         patch.object(RosterStintsService, "rebuild_if_empty", AsyncMock()):
        yield
