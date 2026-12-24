import polars as pl
from datetime import date
from unittest.mock import AsyncMock, MagicMock

import pytest

import app.services.estimator_service as estimator_service_module
from app.services.estimator_service import EstimatorService, _NBA_AVG_PACE_FALLBACK


@pytest.fixture(autouse=True)
def reset_estimator_service_singleton():
    EstimatorService._instance = None
    EstimatorService._initialized = False
    yield
    EstimatorService._instance = None
    EstimatorService._initialized = False


@pytest.fixture
def estimator_service():
    return EstimatorService()


@pytest.mark.asyncio
async def test_get_nba_avg_pace_does_not_close_shared_nba_service(estimator_service, monkeypatch):
    """NBAStatsService is a shared singleton closed once at app shutdown —
    this caller runs concurrently with get_team_slot_pace_df's own use of it
    via the same asyncio.gather, so closing it here would break whichever
    call is still in flight. Regression test for that race condition."""
    nba_service = MagicMock()
    nba_service.get_nba_average_pace = AsyncMock(return_value=101.2)
    nba_service.close = AsyncMock()
    monkeypatch.setattr(estimator_service_module, 'NBAStatsService', lambda: nba_service)

    pace = await estimator_service._get_nba_avg_pace()

    assert pace == 101.2
    nba_service.close.assert_not_called()


@pytest.mark.asyncio
async def test_get_nba_avg_pace_falls_back_on_none(estimator_service, monkeypatch):
    nba_service = MagicMock()
    nba_service.get_nba_average_pace = AsyncMock(return_value=None)
    nba_service.close = AsyncMock()
    monkeypatch.setattr(estimator_service_module, 'NBAStatsService', lambda: nba_service)

    pace = await estimator_service._get_nba_avg_pace()

    assert pace == _NBA_AVG_PACE_FALLBACK


@pytest.mark.asyncio
async def test_get_nba_avg_pace_falls_back_on_exception(estimator_service, monkeypatch):
    nba_service = MagicMock()
    nba_service.get_nba_average_pace = AsyncMock(side_effect=RuntimeError("network down"))
    monkeypatch.setattr(estimator_service_module, 'NBAStatsService', lambda: nba_service)

    pace = await estimator_service._get_nba_avg_pace()

    assert pace == _NBA_AVG_PACE_FALLBACK


# --- overlapping runs / timezone (#3) ---------------------------------------

def _stub_run_inputs(svc, monkeypatch, estimate):
    """Everything around the Monte Carlo stubbed; `estimate` stands in for it."""
    import pandas as pd
    import polars as pl
    svc.db_service = MagicMock()
    svc.db_service.get_latest_snapshot_date = AsyncMock(return_value=date(2026, 1, 1))
    svc.db_service.get_estimator_as_of = AsyncMock(return_value=None)
    for name in ("upsert_estimator_prediction", "upsert_estimator_ranking", "upsert_estimator_rank_probability"):
        setattr(svc.db_service, name, AsyncMock())
    monkeypatch.setattr(svc, "_get_snapshot_df", AsyncMock(return_value=pl.DataFrame({"x": [1]})))
    monkeypatch.setattr(svc, "_get_nba_avg_pace", AsyncMock(return_value=60.0))
    monkeypatch.setattr(estimator_service_module, "get_team_slot_pace_df", AsyncMock(return_value=pl.DataFrame()))
    fake_est = MagicMock()
    fake_est.return_value.estimate.side_effect = estimate
    monkeypatch.setattr("app.fantsy_estimator.FantasyEstimator", fake_est)
    return fake_est


def _estimate_result(*_args):
    import pandas as pd
    import time
    time.sleep(0.05)  # long enough for concurrent callers to overlap
    frame = pl.DataFrame({"team_id": [1]})
    return frame, frame, frame


@pytest.mark.asyncio
async def test_concurrent_runs_execute_estimator_once(estimator_service, monkeypatch):
    import asyncio
    fake_est = _stub_run_inputs(estimator_service, monkeypatch, _estimate_result)

    results = await asyncio.gather(*(estimator_service.run_and_store() for _ in range(5)))

    assert fake_est.return_value.estimate.call_count == 1
    assert sorted(results) == [False, False, False, False, True]


@pytest.mark.asyncio
async def test_waiting_caller_shares_in_flight_run(estimator_service, monkeypatch):
    import asyncio
    fake_est = _stub_run_inputs(estimator_service, monkeypatch, _estimate_result)

    first = asyncio.create_task(estimator_service.run_and_store())
    await asyncio.sleep(0)  # let it take the lock
    waited = await estimator_service.run_and_store(wait=True)

    assert await first is True
    assert waited is True
    assert fake_est.return_value.estimate.call_count == 1


@pytest.mark.asyncio
async def test_waiting_caller_reports_failed_in_flight_run(estimator_service, monkeypatch):
    import asyncio

    def boom(*_a):
        import time
        time.sleep(0.05)
        raise RuntimeError("mc failed")

    _stub_run_inputs(estimator_service, monkeypatch, boom)
    first = asyncio.create_task(estimator_service.run_and_store())
    await asyncio.sleep(0)

    assert await estimator_service.run_and_store(wait=True) is False
    assert await first is False


@pytest.mark.asyncio
async def test_runs_again_only_when_a_newer_snapshot_lands(estimator_service, monkeypatch):
    fake_est = _stub_run_inputs(estimator_service, monkeypatch, _estimate_result)
    latest = estimator_service.db_service.get_latest_snapshot_date

    assert await estimator_service.run_and_store() is True
    assert await estimator_service.run_and_store() is False  # same snapshot: cached
    latest.return_value = date(2026, 1, 2)
    assert await estimator_service.run_and_store() is True
    assert fake_est.return_value.estimate.call_count == 2
    assert estimator_service._cache_date == date(2026, 1, 2)


@pytest.mark.asyncio
async def test_skips_when_stored_results_cover_latest_snapshot(estimator_service, monkeypatch):
    fake_est = _stub_run_inputs(estimator_service, monkeypatch, _estimate_result)
    estimator_service.db_service.get_estimator_as_of.return_value = date(2026, 1, 1)

    assert await estimator_service.run_and_store() is False
    assert fake_est.return_value.estimate.call_count == 0
    assert await estimator_service.run_and_store(wait=True) is False  # lock free: runs the check again


@pytest.mark.asyncio
async def test_skips_without_snapshot(estimator_service, monkeypatch):
    fake_est = _stub_run_inputs(estimator_service, monkeypatch, _estimate_result)
    estimator_service.db_service.get_latest_snapshot_date.return_value = None

    assert await estimator_service.run_and_store() is False
    assert fake_est.return_value.estimate.call_count == 0


class TestEstimatorSlots:
    """The estimator follows ESPN's rollover, which runs on New York time
    (~03:00 ET in the Nov 2026 logs), so its slots are New York times."""

    def _next(self, *args):
        from datetime import datetime
        from app.services import estimator_scheduler as es
        return es._compute_next_trigger(datetime(*args, tzinfo=es.EASTERN))

    def test_slots_are_every_fifteen_minutes_from_0230_to_0500_et(self):
        from app.services import estimator_scheduler as es
        assert es.SCHEDULE_TIMES[0] == (2, 30) and es.SCHEDULE_TIMES[-1] == (5, 0)
        minutes = [h * 60 + m for h, m in es.SCHEDULE_TIMES]
        assert all(b - a == 15 for a, b in zip(minutes, minutes[1:]))

    def test_next_slot_within_the_window(self):
        assert self._next(2026, 11, 20, 3, 7).strftime('%H:%M') == '03:15'
        assert self._next(2026, 11, 20, 3, 15).strftime('%H:%M') == '03:30'   # strictly after

    def test_after_the_window_it_is_tomorrow_morning(self):
        nxt = self._next(2026, 11, 20, 5, 0)
        assert (nxt.day, nxt.strftime('%H:%M')) == (21, '02:30')
        nxt = self._next(2026, 11, 20, 23, 59)
        assert (nxt.day, nxt.strftime('%H:%M')) == (21, '02:30')

    def test_slots_cover_the_observed_rollovers_in_israel_time(self):
        """The window spans 09:30-12:00 Israel in winter; ESPN rolled over
        between ~09:15 and 10:45 Israel on every morning checked."""
        from app.services import estimator_scheduler as es
        first = self._next(2026, 11, 20, 0, 0)
        assert first.astimezone(es.ISRAEL_TZ).strftime('%H:%M') == '09:30'

    def test_slots_follow_new_york_through_its_clock_change(self):
        from datetime import timezone
        before = self._next(2026, 10, 31, 12, 0)    # Nov 1 02:30: EDT, clocks go back at 02:00 -> EST
        assert before.strftime('%H:%M') == '02:30' and before.utcoffset().total_seconds() == -5 * 3600
        after = self._next(2026, 11, 1, 12, 0)
        assert after.astimezone(timezone.utc).strftime('%H:%M') == '07:30'

    def test_any_timezone_in_is_read_as_new_york(self):
        from datetime import datetime
        from zoneinfo import ZoneInfo
        from app.services import estimator_scheduler as es
        israel = datetime(2026, 11, 20, 10, 0, tzinfo=ZoneInfo('Asia/Jerusalem'))   # 03:00 ET
        assert es._compute_next_trigger(israel).strftime('%H:%M') == '03:15'


@pytest.mark.asyncio
async def test_scheduler_runs_estimator_when_sync_wrote_nothing_and_survives_errors(monkeypatch):
    """A page load may have written the snapshot before the slot fires, so a
    no-op sync must still run the estimator; and one failing slot must not end
    the scheduler loop."""
    from app.services import estimator_scheduler

    class _Stop(Exception):
        pass

    sleeps = {"n": 0}

    async def fake_sleep(_seconds):
        sleeps["n"] += 1
        if sleeps["n"] > 2:
            raise _Stop

    provider = MagicMock()
    provider.sync_db_now = AsyncMock(return_value=False)
    service = MagicMock()
    service.run_and_store = AsyncMock(side_effect=[RuntimeError("db down"), True])
    monkeypatch.setattr(estimator_scheduler.asyncio, "sleep", fake_sleep)
    monkeypatch.setattr(estimator_scheduler, "DataProvider", lambda: provider)
    monkeypatch.setattr(estimator_scheduler, "EstimatorService", lambda: service)

    with pytest.raises(_Stop):
        await estimator_scheduler.start_scheduler()

    assert service.run_and_store.await_count == 2


@pytest.mark.asyncio
async def test_warmup_status_counts_the_slowest_teams_game_days(estimator_service, monkeypatch):
    from tests.services.test_fantasy_estimator_fallback import make_snapshot
    from app.fantsy_estimator import FantasyEstimator
    needed = FantasyEstimator().periods_needed

    import pandas as pd
    one_ready_one_not = pl.from_pandas(pd.concat([make_snapshot(1, 30), make_snapshot(2, 6)], ignore_index=True))
    monkeypatch.setattr(estimator_service, "_get_snapshot_df", AsyncMock(return_value=one_ready_one_not))
    played, need = await estimator_service.warmup_status()
    assert need == needed and 0 < played < needed                   # the slowest team, not the furthest

    both_ready = pd.concat([make_snapshot(1, 30), make_snapshot(2, 30)], ignore_index=True)
    monkeypatch.setattr(estimator_service, "_get_snapshot_df", AsyncMock(return_value=both_ready))
    assert await estimator_service.warmup_status() is None          # enough: the 404 has another cause

    monkeypatch.setattr(estimator_service, "_get_snapshot_df", AsyncMock(side_effect=RuntimeError("No snapshot data in DB")))
    assert await estimator_service.warmup_status() == (0, needed)   # before the first games

    monkeypatch.setattr(estimator_service, "_get_snapshot_df", AsyncMock(side_effect=OSError("db down")))
    assert await estimator_service.warmup_status() is None          # unknown: the generic 404, never a 500


@pytest.mark.asyncio
async def test_force_reruns_when_stored_results_cover_latest_snapshot(estimator_service, monkeypatch):
    """After a model change today's results already exist; force recomputes them."""
    fake_est = _stub_run_inputs(estimator_service, monkeypatch, _estimate_result)
    estimator_service.db_service.get_estimator_as_of.return_value = date(2026, 1, 1)

    assert await estimator_service.run_and_store() is False
    assert await estimator_service.run_and_store(force=True) is True
    assert fake_est.return_value.estimate.call_count == 1
    estimator_service.db_service.upsert_estimator_prediction.assert_awaited_once()


@pytest.mark.asyncio
async def test_force_reruns_even_with_a_cached_run(estimator_service, monkeypatch):
    fake_est = _stub_run_inputs(estimator_service, monkeypatch, _estimate_result)

    assert await estimator_service.run_and_store() is True
    assert await estimator_service.run_and_store() is False
    assert await estimator_service.run_and_store(force=True) is True
    assert fake_est.return_value.estimate.call_count == 2


@pytest.mark.asyncio
async def test_force_waits_for_a_run_in_flight_then_runs(estimator_service, monkeypatch):
    import asyncio
    fake_est = _stub_run_inputs(estimator_service, monkeypatch, _estimate_result)

    first = asyncio.create_task(estimator_service.run_and_store())
    await asyncio.sleep(0)
    assert await estimator_service.run_and_store(force=True) is True
    assert await first is True
    assert fake_est.return_value.estimate.call_count == 2


class TestSkipsDbWhileNoNewSnapshot:
    """The morning scheduler slots ask the estimator to run every 15 minutes;
    while the snapshot period known in memory has not moved, a run must not
    read the database (each read wakes Neon for at least 5 minutes)."""

    def _service(self, monkeypatch, known):
        from datetime import date as _date
        from app.services import estimator_service as module

        svc = EstimatorService()
        svc.db_service = MagicMock(
            get_latest_snapshot_date=AsyncMock(return_value=_date(2026, 11, 20)),
            get_estimator_as_of=AsyncMock(return_value=_date(2026, 11, 20)),
        )
        monkeypatch.setattr(module, "_known_snapshot_period", lambda: known[0])
        return svc

    @pytest.mark.asyncio
    async def test_second_slot_skips_the_db(self, monkeypatch):
        known = [32]
        svc = self._service(monkeypatch, known)
        assert await svc.run_and_store() is False      # stored results already cover it
        assert await svc.run_and_store() is False
        svc.db_service.get_latest_snapshot_date.assert_awaited_once()
        assert svc._results_current is True

    @pytest.mark.asyncio
    async def test_a_new_period_reads_again(self, monkeypatch):
        known = [32]
        svc = self._service(monkeypatch, known)
        await svc.run_and_store()
        known[0] = 33
        await svc.run_and_store()
        assert svc.db_service.get_latest_snapshot_date.await_count == 2

    @pytest.mark.asyncio
    async def test_unknown_period_always_reads(self, monkeypatch):
        known = [0]
        svc = self._service(monkeypatch, known)
        await svc.run_and_store()
        await svc.run_and_store()
        assert svc.db_service.get_latest_snapshot_date.await_count == 2

    @pytest.mark.asyncio
    async def test_no_results_yet_reads_again(self, monkeypatch):
        """A slot that found no snapshot (or failed) must not stop later slots."""
        known = [32]
        svc = self._service(monkeypatch, known)
        svc.db_service.get_latest_snapshot_date = AsyncMock(return_value=None)
        await svc.run_and_store()
        await svc.run_and_store()
        assert svc.db_service.get_latest_snapshot_date.await_count == 2

    @pytest.mark.asyncio
    async def test_force_always_reads(self, monkeypatch):
        known = [32]
        svc = self._service(monkeypatch, known)
        await svc.run_and_store()
        svc._run_and_store_checked = AsyncMock(return_value=True)
        await svc.run_and_store(force=True)
        svc._run_and_store_checked.assert_awaited_once_with(True)


@pytest.mark.asyncio
async def test_a_half_written_run_is_done_again(estimator_service, monkeypatch):
    """The three result tables are written separately and a failed write only
    logs. The prediction row's date is what says "this snapshot is done": with
    it stored and the ranking lost, a restart kept yesterday's ranking (or
    none) until the next snapshot."""
    svc = estimator_service
    _stub_run_inputs(svc, monkeypatch, _estimate_result)
    stored = {}

    def upsert(table, ok=True):
        async def write(*_a):
            if ok:
                stored[table] = date(2026, 1, 1)
            return ok
        return write

    svc.db_service.get_estimator_as_of = AsyncMock(side_effect=lambda *_a: stored.get('prediction'))
    svc.db_service.upsert_estimator_prediction = upsert('prediction')
    svc.db_service.upsert_estimator_rank_probability = upsert('probability')
    svc.db_service.upsert_estimator_ranking = upsert('ranking', ok=False)
    await svc.run_and_store()
    assert 'prediction' not in stored
    assert await svc.get_latest()          # still served from memory meanwhile

    svc.db_service.upsert_estimator_ranking = upsert('ranking')
    assert await svc.run_and_store() is True
    assert set(stored) == {'prediction', 'probability', 'ranking'}


@pytest.mark.asyncio
async def test_estimator_writes_report_a_database_failure(monkeypatch):
    from app.config import settings
    from app.services.db_service import DBService

    class _DownPool:
        def acquire(self):
            raise ConnectionError("down")

    monkeypatch.setattr(settings, 'database_url', 'postgres://test/x')
    db = DBService.__new__(DBService)
    monkeypatch.setattr(db, '_get_pool', AsyncMock(return_value=_DownPool()))
    for write in (db.upsert_estimator_prediction, db.upsert_estimator_ranking, db.upsert_estimator_rank_probability):
        assert await write(pl.DataFrame({'team_id': [1]}), 1, 2026) is False
