"""Write generations: caches keep a DB read until its tables are written."""

from datetime import date
from unittest.mock import AsyncMock

import pytest

from app.services import data_generation as gen
from app.services.db_service import DBService

D1, D2, D3 = date(2026, 11, 1), date(2026, 11, 2), date(2026, 11, 3)


class TestGenerations:
    def test_bump_changes_only_its_family(self):
        before = gen.current(gen.BOX_SCORES, gen.RANKINGS)
        gen.bump(gen.RANKINGS)
        after = gen.current(gen.BOX_SCORES, gen.RANKINGS)
        assert after[0] == before[0] and after[1] == before[1] + 1

    def test_dates_written_since(self):
        start = gen.current(gen.BOX_SCORES)[0]
        assert gen.dates_written_since(gen.BOX_SCORES, start) == frozenset()
        gen.bump(gen.BOX_SCORES, [D1])
        gen.bump(gen.BOX_SCORES, [D2, D1])
        assert gen.dates_written_since(gen.BOX_SCORES, start) == {D1, D2}
        assert gen.dates_written_since(gen.BOX_SCORES, start + 1) == {D2, D1}

    def test_a_write_without_dates_means_everything(self):
        start = gen.current(gen.BOX_SCORES)[0]
        gen.bump(gen.BOX_SCORES, [D1])
        gen.bump(gen.BOX_SCORES)
        gen.bump(gen.BOX_SCORES, [D3])
        assert gen.dates_written_since(gen.BOX_SCORES, start) is None
        assert gen.dates_written_since(gen.BOX_SCORES, start + 2) == {D3}

    def test_a_reader_further_back_than_the_log_rereads_everything(self):
        start = gen.current(gen.BOX_SCORES)[0]
        for _ in range(gen._DATE_LOG_SIZE + 1):
            gen.bump(gen.BOX_SCORES, [D1])
        assert gen.dates_written_since(gen.BOX_SCORES, start) is None
        assert gen.dates_written_since(gen.BOX_SCORES, start + 1) == {D1}

    def test_a_generation_from_before_a_reset_is_unknown(self):
        gen.bump(gen.BOX_SCORES, [D1])
        gen.bump(gen.BOX_SCORES, [D1])
        gen.reset()
        assert gen.dates_written_since(gen.BOX_SCORES, 2) is None


class TestGenerationCache:
    @pytest.mark.asyncio
    async def test_kept_until_its_family_is_written(self):
        cache = gen.GenerationCache(gen.BOX_SCORES)
        read = AsyncMock(return_value=[1])
        assert await cache.read("k", read) == [1]
        assert await cache.read("k", read) == [1]
        gen.bump(gen.RANKINGS)
        assert await cache.read("k", read) == [1]
        assert read.await_count == 1
        gen.bump(gen.BOX_SCORES)
        await cache.read("k", read)
        assert read.await_count == 2

    @pytest.mark.asyncio
    async def test_any_of_several_families(self):
        cache = gen.GenerationCache(gen.RANKINGS, gen.NIGHTLY_RUNS)
        read = AsyncMock(return_value=[1])
        await cache.read("k", read)
        gen.bump(gen.NIGHTLY_RUNS)
        await cache.read("k", read)
        assert read.await_count == 2

    @pytest.mark.asyncio
    async def test_a_write_during_the_read_leaves_the_entry_stale(self):
        cache = gen.GenerationCache(gen.BOX_SCORES)

        async def read():
            gen.bump(gen.BOX_SCORES)
            return [1]

        calls = []

        async def counted():
            calls.append(1)
            return await read()

        await cache.read("k", counted)
        await cache.read("k", counted)
        assert len(calls) == 2

    @pytest.mark.asyncio
    async def test_empty_or_rejected_values_are_not_kept(self):
        cache = gen.GenerationCache(gen.BOX_SCORES)
        read = AsyncMock(return_value=[])
        await cache.read("k", read)
        await cache.read("k", read)
        assert read.await_count == 2
        read = AsyncMock(return_value=(None, 0))
        await cache.read("j", read, keep=lambda v: v[0] is not None)
        await cache.read("j", read, keep=lambda v: v[0] is not None)
        assert read.await_count == 2

    @pytest.mark.asyncio
    async def test_expires_after_the_safety_cap(self, monkeypatch):
        clock = [1000.0]
        monkeypatch.setattr(gen.time, "monotonic", lambda: clock[0])
        cache = gen.GenerationCache(gen.BOX_SCORES)
        assert cache.ttl_s == gen.SAFETY_TTL_S == 24 * 3600
        read = AsyncMock(return_value=[1])
        await cache.read("k", read)
        clock[0] += gen.SAFETY_TTL_S - 1
        await cache.read("k", read)
        assert read.await_count == 1
        clock[0] += 1
        await cache.read("k", read)
        assert read.await_count == 2

    def test_least_recently_used_goes_first(self):
        cache = gen.GenerationCache(gen.BOX_SCORES, maxsize=2)
        cache.put("a", 1)
        cache.put("b", 2)
        assert cache.get("a") == 1
        cache.put("c", 3)
        assert cache.get("b") is None and cache.get("a") == 1 and cache.get("c") == 3
        assert len(cache) == 2

    def test_reset_empties_every_cache(self):
        cache = gen.GenerationCache(gen.BOX_SCORES)
        cache.put("a", 1)
        gen.reset()
        assert cache.get("a") is None


class TestDBServiceWritesBump:
    """The DBService write methods bump their family, with the dates they
    wrote for the box-score tables, whether the write worked or not."""

    @pytest.fixture
    def db(self, monkeypatch):
        db = DBService()
        monkeypatch.setattr(db, "_get_pool", AsyncMock(return_value=None))
        return db

    @staticmethod
    def _fs_row(game_date):
        # insert_fs_rows order: GAME_DATE is the 4th column.
        return (1, "0022600001", "2026-27", game_date)

    @pytest.mark.asyncio
    async def test_insert_reports_the_nights_it_wrote(self, db):
        start = gen.current(gen.BOX_SCORES)[0]
        await db.insert_fs_rows([self._fs_row(D1)], [self._fs_row(D2)])
        assert gen.current(gen.BOX_SCORES)[0] == start + 1
        assert gen.dates_written_since(gen.BOX_SCORES, start) == {D1, D2}

    @pytest.mark.asyncio
    async def test_bootstrap_copy_means_everything(self, db):
        start = gen.current(gen.BOX_SCORES)[0]
        await db.insert_fs_rows([self._fs_row(D1)], [], use_copy=True)
        assert gen.dates_written_since(gen.BOX_SCORES, start) is None

    @pytest.mark.asyncio
    async def test_corrections_bump_box_scores_and_nightly_runs(self, db):
        before = gen.current(gen.BOX_SCORES, gen.NIGHTLY_RUNS)
        try:
            await db.apply_corrections([self._fs_row(D3)], [])
        except Exception:
            pass  # no pool: whatever it does, the generations still move
        after = gen.current(gen.BOX_SCORES, gen.NIGHTLY_RUNS)
        assert after == (before[0] + 1, before[1] + 1)
        assert gen.dates_written_since(gen.BOX_SCORES, before[0]) == {D3}

    @pytest.mark.asyncio
    @pytest.mark.parametrize("call, family", [
        (lambda db: db.save_roster_day(16, 1, []), gen.ROSTER_DAY),
        (lambda db: db.save_roster_moves(16, []), gen.ROSTER_DAY),
        (lambda db: db.delete_injury_status("LAL", "A"), gen.INJURIES),
        (lambda db: db.truncate_fs_tables(), gen.BOX_SCORES),
    ])
    async def test_each_writer_bumps_its_family(self, db, call, family):
        before = gen.current(family)[0]
        try:
            await call(db)
        except Exception:
            pass
        assert gen.current(family)[0] == before + 1
