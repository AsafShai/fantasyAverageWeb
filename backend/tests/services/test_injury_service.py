import json
import asyncio
import logging
from datetime import date, datetime, timezone
from pathlib import Path
from unittest.mock import patch
from zoneinfo import ZoneInfo

import pytest

from app.models.injury_models import InjuryRecord
from app.services import injury_service as inj


def _rec(team="LAL", player="A. Player", status="Out", last_update=""):
    return InjuryRecord(
        game="7:30 PM",
        team=team,
        player=player,
        status=status,
        injury="Knee",
        last_update=last_update,
        game_time_utc=None,
    )


class TestComputeDiff:
    def test_added(self):
        old = {}
        new = [_rec(player="New Guy")]
        notes = inj.compute_diff(old, new, "t1")
        assert len(notes) == 1
        assert notes[0].type == "added"
        assert notes[0].new_status == "Out"

    def test_status_change(self):
        key = "LAL|Same Guy"
        old = {key: _rec(player="Same Guy", status="Questionable")}
        new = [_rec(player="Same Guy", status="Out")]
        notes = inj.compute_diff(old, new, "t1")
        assert len(notes) == 1
        assert notes[0].type == "status_change"
        assert notes[0].old_status == "Questionable"
        assert notes[0].new_status == "Out"

    def test_removed_when_team_still_in_report(self):
        old = {"LAL|Old": _rec(player="Old")}
        new = [_rec(player="Other")]
        notes = inj.compute_diff(old, new, "t1")
        removed = [n for n in notes if n.type == "removed"]
        assert len(removed) == 1
        assert removed[0].player == "Old"

    def test_not_removed_when_team_absent_from_new_report(self):
        old = {"BOS|Only": _rec(team="BOS", player="Only")}
        new = [_rec(team="LAL", player="Laker")]
        notes = inj.compute_diff(old, new, "t1")
        assert not any(n.type == "removed" for n in notes)

    def test_removed_when_team_plays_with_nobody_listed(self):
        # The NBA leaves a team with no injuries out of the Team column, so
        # its stale statuses must clear via the report's matchups.
        old = {"Milwaukee Bucks|Myles Turner": _rec(team="Milwaukee Bucks", player="Myles Turner")}
        new = [_rec(team="Orlando Magic", player="Paolo Banchero")]
        notes = inj.compute_diff(old, new, "t1", {"Orlando Magic", "Milwaukee Bucks"})
        removed = [n for n in notes if n.type == "removed"]
        assert [n.player for n in removed] == ["Myles Turner"]


class TestParseInjuryReport:
    """Real report (2026-11-13 10:45 AM ET): MIL@ORL lists only Orlando, and the
    next day's games are all NOT YET SUBMITTED."""

    @pytest.fixture(scope="class")
    def report(self):
        from pathlib import Path
        pdf = Path(__file__).parents[1] / "fixtures" / "injury_report_2026-11-13_10_45AM.pdf"
        return inj.parse_injury_report(pdf.read_bytes())

    def test_team_with_nobody_listed_is_reported(self, report):
        assert "Milwaukee Bucks" in report.reported_teams
        assert "New York Knicks" in report.reported_teams
        assert not any(r.team == "Milwaukee Bucks" for r in report.records)

    def test_not_yet_submitted_teams_are_not_reported(self, report):
        # Denver only appears for tomorrow's game, not yet submitted.
        assert "Denver Nuggets" not in report.reported_teams
        assert "Brooklyn Nets" not in report.reported_teams

    def test_team_submitted_today_but_pending_tomorrow_is_reported(self, report):
        assert "Cleveland Cavaliers" in report.reported_teams

    def test_submission_is_per_game_date(self, report):
        today, tomorrow = date(2026, 11, 13), date(2026, 11, 14)
        # Cleveland submitted for today's game but not yet for tomorrow's.
        assert "Cleveland Cavaliers" in report.submitted_by_date[today]
        assert "Cleveland Cavaliers" in report.teams_playing_by_date[tomorrow]
        assert "Cleveland Cavaliers" not in report.submitted_by_date.get(tomorrow, set())
        # Milwaukee listed nobody but its game is in: submitted.
        assert "Milwaukee Bucks" in report.submitted_by_date[today]
        assert "Denver Nuggets" in report.teams_playing_by_date[tomorrow]
        assert "Denver Nuggets" not in report.submitted_by_date.get(tomorrow, set())

    def test_listed_teams_are_reported(self, report):
        assert {r.team for r in report.records} <= report.reported_teams
        assert any(r.team == "Orlando Magic" and r.player == "Paolo Banchero" for r in report.records)


_FIXTURES = Path(__file__).parents[1] / "fixtures"
_GOLDEN = json.loads((_FIXTURES / "injury_reports_golden.json").read_text())


class TestParseInjuryReportGolden:
    """Every record (all fields, in order) and the reported teams must equal what
    the former pdfplumber-based parser produced for these real reports.

    The fixtures cover: the current layout with NOT YET SUBMITTED teams
    (2026-11-13), a 15-minute report with G League notes (2026-02-12), a reason
    split across a page break (2024-10-24), a hyphen pdfium marks as a line-end
    hyphenation (2023-11-10, "Non-displaced"), and the rotated pre-2023 layout
    (2022-06-01). The golden file was generated by pdfplumber; the whole
    verification ran on 512 reports from 2021-2026.
    """

    # game_date was added after the golden file; it is checked on its own below.
    @pytest.mark.parametrize("name", sorted(_GOLDEN))
    def test_matches_pdfplumber_output(self, name):
        report = inj.parse_injury_report((_FIXTURES / name).read_bytes())
        assert [r.model_dump(exclude={"game_date"}) for r in report.records] == _GOLDEN[name]["records"]
        assert sorted(report.reported_teams) == _GOLDEN[name]["reported_teams"]

    def test_parse_and_trim_returns_the_same_report(self):
        name = "injury_report_2024-10-24_08AM.pdf"
        report = inj._parse_and_trim((_FIXTURES / name).read_bytes())
        assert [r.model_dump(exclude={"game_date"}) for r in report.records] == _GOLDEN[name]["records"]

    @pytest.mark.parametrize("name", sorted(_GOLDEN))
    def test_game_date_is_the_et_date_of_the_game(self, name):
        report = inj.parse_injury_report((_FIXTURES / name).read_bytes())
        for rec in report.records:
            assert rec.game_date is not None
            if rec.game_time_utc:
                tip = datetime.fromisoformat(rec.game_time_utc).astimezone(ZoneInfo("America/New_York"))
                assert tip.date().isoformat() == rec.game_date


class TestClearsTeamWithNobodyListed:
    @pytest.mark.asyncio
    async def test_stale_db_status_is_deleted(self, monkeypatch):
        from unittest.mock import AsyncMock, MagicMock

        # Fresh process: the stale "Out" lives only in the DB, not in memory.
        monkeypatch.setattr(inj, "injury_store", {
            "Orlando Magic|Paolo Banchero": _rec(team="Orlando Magic", player="Paolo Banchero"),
        })
        monkeypatch.setattr(inj, "fetch_pdf_bytes", AsyncMock(return_value=b"pdf"))
        monkeypatch.setattr(inj, "parse_injury_report", lambda _: inj.InjuryReport(
            [_rec(team="Orlando Magic", player="Paolo Banchero")],
            {"Orlando Magic", "Milwaukee Bucks"},
        ))
        db = MagicMock(
            upsert_injury_status=AsyncMock(), delete_injury_status=AsyncMock(),
            get_injury_statuses_for_teams=AsyncMock(return_value=[
                {"team": "Milwaukee Bucks", "player": "Myles Turner", "status": "Out"},
            ]),
        )
        monkeypatch.setattr(inj, "get_db_service", lambda: db)
        monkeypatch.setattr(inj, "broadcast_notifications", AsyncMock())
        monkeypatch.setattr(inj, "broadcast_fetch_update", AsyncMock())
        monkeypatch.setattr("app.routes.matchups.apply_injury_changes", MagicMock())

        assert await inj._try_update_injury_data() is True

        db.get_injury_statuses_for_teams.assert_awaited_once_with(["Milwaukee Bucks"])
        db.delete_injury_status.assert_awaited_once_with("Milwaukee Bucks", "Myles Turner")


class TestBuildUpdatedStore:
    def test_preserves_last_update_when_unchanged(self):
        old = {"LAL|P": _rec(player="P", last_update="old-ts")}
        new = [_rec(player="P", last_update="")]
        notifications = []
        store = inj.build_updated_store(old, new, notifications, "now")
        assert store["LAL|P"].last_update == "old-ts"

    def test_sets_now_when_changed(self):
        old = {"LAL|P": _rec(player="P", status="?")}
        new = [_rec(player="P", status="Out")]
        notifications = inj.compute_diff(old, new, "now")
        store = inj.build_updated_store(old, new, notifications, "now")
        assert store["LAL|P"].last_update == "now"
        assert store["LAL|P"].status == "Out"


class TestParseGameTimeUtc:
    def test_none_on_empty_game(self):
        assert inj.parse_game_time_utc("", date(2025, 1, 1)) is None

    def test_parses_pm_style(self):
        out = inj.parse_game_time_utc("7:30 (ET)", date(2025, 6, 15))
        assert out is not None
        assert "T" in out


class TestGetCurrentPdfUrl:
    def test_url_contains_date_and_bucket(self):
        fixed = datetime(2025, 12, 1, 14, 30, tzinfo=ZoneInfo("America/New_York"))
        with patch("app.services.injury_service.datetime") as dt_mock:
            dt_mock.now.return_value = fixed
            dt_mock.strptime = datetime.strptime
            url = inj.get_current_pdf_url()
        assert "2025-12-01" in url
        assert "Injury-Report_" in url
        assert "_02_30PM" in url


class TestPatchesCachedMatchups:
    """Each report's changes are pushed into the cached matchup slates, mirroring
    the injury table (Available / removed players have no row -> None)."""

    @pytest.mark.asyncio
    async def test_report_changes_reach_matchup_cache(self, monkeypatch):
        from unittest.mock import AsyncMock, MagicMock

        monkeypatch.setattr(inj, "injury_store", {
            "LAL|LeBron James": _rec(player="LeBron James", status="Out"),
            "LAL|Old Guy": _rec(player="Old Guy", status="Doubtful"),
            "LAL|Back Soon": _rec(player="Back Soon", status="Out"),
        })
        new = [
            _rec(player="LeBron James", status="Questionable"),
            _rec(player="New Guy", status="Out"),
            _rec(player="Back Soon", status="Available"),
        ]
        monkeypatch.setattr(inj, "fetch_pdf_bytes", AsyncMock(return_value=b"pdf"))
        monkeypatch.setattr(inj, "parse_injury_report", lambda _: inj.InjuryReport(new))
        db = MagicMock(
            upsert_injury_status=AsyncMock(), delete_injury_status=AsyncMock(),
            get_injury_statuses_for_teams=AsyncMock(return_value=[]),
        )
        monkeypatch.setattr(inj, "get_db_service", lambda: db)
        monkeypatch.setattr(inj, "broadcast_notifications", AsyncMock())
        monkeypatch.setattr(inj, "broadcast_fetch_update", AsyncMock())
        apply = MagicMock()
        monkeypatch.setattr("app.routes.matchups.apply_injury_changes", apply)

        assert await inj._try_update_injury_data() is True

        apply.assert_called_once_with({
            "lebronjames": "Questionable",
            "newguy": "Out",
            "backsoon": None,
            "oldguy": None,
        })

    @pytest.mark.asyncio
    async def test_unchanged_report_leaves_matchup_cache_alone(self, monkeypatch):
        from unittest.mock import AsyncMock, MagicMock

        monkeypatch.setattr(inj, "injury_store", {"LAL|LeBron James": _rec(player="LeBron James")})
        monkeypatch.setattr(inj, "fetch_pdf_bytes", AsyncMock(return_value=b"pdf"))
        monkeypatch.setattr(inj, "parse_injury_report", lambda _: inj.InjuryReport([_rec(player="LeBron James")]))
        monkeypatch.setattr(inj, "get_db_service", lambda: MagicMock(get_injury_statuses_for_teams=AsyncMock(return_value=[])))
        monkeypatch.setattr(inj, "broadcast_fetch_update", AsyncMock())
        apply = MagicMock()
        monkeypatch.setattr("app.routes.matchups.apply_injury_changes", apply)

        await inj._try_update_injury_data()

        apply.assert_not_called()


class TestInjuryPollLogging:
    @pytest.mark.asyncio
    async def test_unavailable_pdf_is_not_a_warning_per_attempt(self, monkeypatch, caplog):
        async def forbidden(url):
            inj.last_fetch_error = "HTTP 403"
            return None

        monkeypatch.setattr(inj, "fetch_pdf_bytes", forbidden)
        with caplog.at_level(logging.INFO, logger=inj.__name__):
            assert await inj._try_update_injury_data() is False
        assert not [r for r in caplog.records if r.levelno >= logging.WARNING]


class TestLegacyTeamRename:
    @pytest.mark.asyncio
    async def test_renames_before_fetch_even_if_pdf_unavailable(self, monkeypatch):
        from unittest.mock import AsyncMock, MagicMock

        db = MagicMock(rename_injury_team=AsyncMock())
        monkeypatch.setattr(inj, "get_db_service", lambda: db)
        monkeypatch.setattr(inj, "fetch_pdf_bytes", AsyncMock(return_value=None))

        await inj.initialize()

        db.rename_injury_team.assert_awaited_once_with("Philadelphia76ers", "Philadelphia 76ers")

    @pytest.mark.asyncio
    async def test_renamed_rows_keep_their_last_update(self, monkeypatch):
        from unittest.mock import AsyncMock, MagicMock

        rows = [{"team": "Philadelphia76ers", "player": "Joel Embiid", "status": "Out", "last_updated": "2026-10-20T10:00:00+00:00"}]

        async def rename(old, new):
            for row in rows:
                if row["team"] == old:
                    row["team"] = new

        db = MagicMock(
            rename_injury_team=AsyncMock(side_effect=rename),
            load_all_injury_statuses=AsyncMock(side_effect=lambda: rows),
        )
        monkeypatch.setattr(inj, "get_db_service", lambda: db)
        monkeypatch.setattr(inj, "injury_store", {})
        monkeypatch.setattr(inj, "fetch_pdf_bytes", AsyncMock(return_value=b"pdf"))
        monkeypatch.setattr(inj, "parse_injury_report", lambda _: inj.InjuryReport([_rec(team="Philadelphia 76ers", player="Joel Embiid")]))

        await inj.initialize()

        assert inj.injury_store["Philadelphia 76ers|Joel Embiid"].last_update == "2026-10-20T10:00:00+00:00"


class TestBatchedDbWrites:
    """Report changes go to the table when the database is awake anyway, else
    once the oldest has waited a day (and on shutdown), so a 15-minute poll with
    changes does not wake the database."""

    @pytest.fixture(autouse=True)
    def _fresh_queue(self, monkeypatch):
        monkeypatch.setattr(inj, "_pending_db_writes", {})
        monkeypatch.setattr(inj, "_oldest_change_at", None)

    def _db(self):
        from unittest.mock import AsyncMock, MagicMock

        return MagicMock(
            upsert_injury_status=AsyncMock(), delete_injury_status=AsyncMock(),
            get_injury_statuses_for_teams=AsyncMock(return_value=[]),
        )

    async def _apply_report(self, monkeypatch, db, store, new):
        from unittest.mock import AsyncMock, MagicMock

        monkeypatch.setattr(inj, "injury_store", store)
        monkeypatch.setattr(inj, "fetch_pdf_bytes", AsyncMock(return_value=b"pdf"))
        monkeypatch.setattr(inj, "parse_injury_report", lambda _: inj.InjuryReport(new))
        monkeypatch.setattr(inj, "get_db_service", lambda: db)
        monkeypatch.setattr(inj, "broadcast_notifications", AsyncMock())
        monkeypatch.setattr(inj, "broadcast_fetch_update", AsyncMock())
        monkeypatch.setattr("app.routes.matchups.apply_injury_changes", MagicMock())
        assert await inj._try_update_injury_data() is True

    @pytest.mark.asyncio
    async def test_report_changes_are_queued_not_written(self, monkeypatch):
        db = self._db()
        await self._apply_report(
            monkeypatch, db,
            {"LAL|Gone": _rec(player="Gone"), "LAL|Changed": _rec(player="Changed")},
            [_rec(player="Changed", status="Questionable"), _rec(player="New")],
        )
        db.upsert_injury_status.assert_not_awaited()
        db.delete_injury_status.assert_not_awaited()
        assert set(inj._pending_db_writes) == {"LAL|Gone", "LAL|Changed", "LAL|New"}

        assert await inj.flush_pending_db_writes() == 3
        assert {c.args[0].player for c in db.upsert_injury_status.await_args_list} == {"Changed", "New"}
        db.delete_injury_status.assert_awaited_once_with("LAL", "Gone")
        assert inj._pending_db_writes == {}

    @pytest.mark.asyncio
    async def test_newest_change_per_player_wins(self, monkeypatch):
        db = self._db()
        monkeypatch.setattr(inj, "get_db_service", lambda: db)
        inj._pending_db_writes["LAL|A"] = _rec(player="A", status="Out")
        inj._pending_db_writes["LAL|A"] = ("LAL", "A")
        await inj.flush_pending_db_writes()
        db.upsert_injury_status.assert_not_awaited()
        db.delete_injury_status.assert_awaited_once_with("LAL", "A")

    @pytest.mark.asyncio
    async def test_write_reported_failed_is_requeued(self, monkeypatch):
        """DBService's write methods log and return False rather than raise."""
        from unittest.mock import AsyncMock

        db = self._db()
        db.delete_injury_status = AsyncMock(return_value=False)
        monkeypatch.setattr(inj, "get_db_service", lambda: db)
        inj._pending_db_writes["LAL|A"] = ("LAL", "A")
        await inj.flush_pending_db_writes()
        assert inj._pending_db_writes == {"LAL|A": ("LAL", "A")}

    @pytest.mark.asyncio
    async def test_failed_write_is_requeued(self, monkeypatch):
        from unittest.mock import AsyncMock

        db = self._db()
        db.upsert_injury_status = AsyncMock(side_effect=RuntimeError("down"))
        monkeypatch.setattr(inj, "get_db_service", lambda: db)
        rec = _rec(player="A")
        inj._pending_db_writes["LAL|A"] = rec
        await inj.flush_pending_db_writes()
        assert inj._pending_db_writes == {"LAL|A": rec}

    @pytest.mark.asyncio
    async def test_flush_waits_out_the_interval(self, monkeypatch):
        db = self._db()
        monkeypatch.setattr(inj, "get_db_service", lambda: db)
        clock = [1000.0]
        monkeypatch.setattr(inj.time, "monotonic", lambda: clock[0])

        inj._pending_db_writes["LAL|A"] = _rec(player="A")
        await inj.flush_pending_db_writes_if_due()  # the poll that queued it
        clock[0] += inj.DB_FLUSH_INTERVAL_S - 1
        await inj.flush_pending_db_writes_if_due()
        db.upsert_injury_status.assert_not_awaited()
        clock[0] += 1
        await inj.flush_pending_db_writes_if_due()
        db.upsert_injury_status.assert_awaited_once()

    def _clock(self, monkeypatch, start=100_000.0):
        clock = [start]
        monkeypatch.setattr(inj.time, "monotonic", lambda: clock[0])
        return clock

    @pytest.mark.asyncio
    async def test_the_interval_is_a_day(self):
        assert inj.DB_FLUSH_INTERVAL_S == 24 * 3600
        assert inj.DB_AWAKE_WINDOW_S < 300   # inside Neon's five-minute suspend timeout

    @pytest.mark.asyncio
    async def test_flushes_at_once_when_the_database_was_just_used(self, monkeypatch):
        from app.services import db_service

        db = self._db()
        monkeypatch.setattr(inj, "get_db_service", lambda: db)
        clock = self._clock(monkeypatch)
        await inj.flush_pending_db_writes_if_due()
        inj._pending_db_writes["LAL|A"] = _rec(player="A")
        clock[0] += 900
        monkeypatch.setattr(db_service, "_last_db_use", clock[0] - (inj.DB_AWAKE_WINDOW_S - 1))
        await inj.flush_pending_db_writes_if_due()
        db.upsert_injury_status.assert_awaited_once()
        assert inj._pending_db_writes == {}

    @pytest.mark.asyncio
    async def test_waits_while_the_database_sleeps(self, monkeypatch):
        from app.services import db_service

        db = self._db()
        monkeypatch.setattr(inj, "get_db_service", lambda: db)
        clock = self._clock(monkeypatch)
        inj._pending_db_writes["LAL|A"] = _rec(player="A")
        await inj.flush_pending_db_writes_if_due()
        for _ in range(95):                                # 15-minute polls for ~24h
            clock[0] += 900
            # Last used just past the window: the compute may be suspending.
            monkeypatch.setattr(db_service, "_last_db_use", clock[0] - inj.DB_AWAKE_WINDOW_S)
            await inj.flush_pending_db_writes_if_due()
        db.upsert_injury_status.assert_not_awaited()
        clock[0] += 900                                     # 24h since the change
        await inj.flush_pending_db_writes_if_due()
        db.upsert_injury_status.assert_awaited_once()

    @pytest.mark.asyncio
    async def test_never_used_database_counts_as_asleep(self, monkeypatch):
        db = self._db()
        monkeypatch.setattr(inj, "get_db_service", lambda: db)
        clock = self._clock(monkeypatch)
        await inj.flush_pending_db_writes_if_due()
        inj._pending_db_writes["LAL|A"] = _rec(player="A")
        clock[0] += 900
        await inj.flush_pending_db_writes_if_due()
        db.upsert_injury_status.assert_not_awaited()

    @pytest.mark.asyncio
    async def test_nothing_queued_touches_nothing(self, monkeypatch):
        from app.services import db_service

        db = self._db()
        monkeypatch.setattr(inj, "get_db_service", lambda: db)
        clock = self._clock(monkeypatch)
        monkeypatch.setattr(db_service, "_last_db_use", clock[0])
        await inj.flush_pending_db_writes_if_due()
        clock[0] += inj.DB_FLUSH_INTERVAL_S + 1
        await inj.flush_pending_db_writes_if_due()
        db.upsert_injury_status.assert_not_awaited()
        db.delete_injury_status.assert_not_awaited()

    @pytest.mark.asyncio
    async def test_a_failed_write_waits_for_the_next_chance(self, monkeypatch):
        from unittest.mock import AsyncMock
        from app.services import db_service

        db = self._db()
        db.upsert_injury_status = AsyncMock(return_value=False)
        monkeypatch.setattr(inj, "get_db_service", lambda: db)
        clock = self._clock(monkeypatch)
        await inj.flush_pending_db_writes_if_due()
        inj._pending_db_writes["LAL|A"] = _rec(player="A")
        monkeypatch.setattr(db_service, "_last_db_use", clock[0])
        await inj.flush_pending_db_writes_if_due()
        assert set(inj._pending_db_writes) == {"LAL|A"}   # queued again
        clock[0] += 900                                     # asleep now: wait
        await inj.flush_pending_db_writes_if_due()
        assert db.upsert_injury_status.await_count == 1

    @pytest.mark.asyncio
    async def test_first_change_after_a_quiet_spell_waits(self, monkeypatch):
        """The interval runs from the change, not from the last flush."""
        db = self._db()
        monkeypatch.setattr(inj, "get_db_service", lambda: db)
        clock = self._clock(monkeypatch)
        await inj.flush_pending_db_writes_if_due()
        clock[0] += 3 * inj.DB_FLUSH_INTERVAL_S             # days without a change
        inj._pending_db_writes["LAL|A"] = _rec(player="A")
        await inj.flush_pending_db_writes_if_due()
        clock[0] += inj.DB_FLUSH_INTERVAL_S - 1
        inj._pending_db_writes["LAL|B"] = _rec(player="B")  # a newer one does not reset it
        await inj.flush_pending_db_writes_if_due()
        db.upsert_injury_status.assert_not_awaited()
        clock[0] += 1
        await inj.flush_pending_db_writes_if_due()
        assert db.upsert_injury_status.await_count == 2

        inj._pending_db_writes["LAL|C"] = _rec(player="C")  # after a flush: its own interval
        clock[0] += 900
        await inj.flush_pending_db_writes_if_due()
        clock[0] += inj.DB_FLUSH_INTERVAL_S - 1
        await inj.flush_pending_db_writes_if_due()
        assert db.upsert_injury_status.await_count == 2

    @pytest.mark.asyncio
    async def test_a_change_requeued_by_a_ride_along_keeps_its_age(self, monkeypatch):
        from unittest.mock import AsyncMock
        from app.services import db_service

        db = self._db()
        db.upsert_injury_status = AsyncMock(return_value=False)
        monkeypatch.setattr(inj, "get_db_service", lambda: db)
        clock = self._clock(monkeypatch)
        inj._pending_db_writes["LAL|A"] = _rec(player="A")
        await inj.flush_pending_db_writes_if_due()
        clock[0] += inj.DB_FLUSH_INTERVAL_S - 900
        monkeypatch.setattr(db_service, "_last_db_use", clock[0])
        await inj.flush_pending_db_writes_if_due()          # ride-along, fails
        assert db.upsert_injury_status.await_count == 1
        clock[0] += 900                                     # asleep, a day after the change
        await inj.flush_pending_db_writes_if_due()
        assert db.upsert_injury_status.await_count == 2

    @pytest.mark.asyncio
    async def test_a_failed_overdue_flush_does_not_retry_on_every_poll(self, monkeypatch):
        from unittest.mock import AsyncMock

        db = self._db()
        db.upsert_injury_status = AsyncMock(return_value=False)
        monkeypatch.setattr(inj, "get_db_service", lambda: db)
        clock = self._clock(monkeypatch)
        inj._pending_db_writes["LAL|A"] = _rec(player="A")
        await inj.flush_pending_db_writes_if_due()
        clock[0] += inj.DB_FLUSH_INTERVAL_S
        for _ in range(96):                                 # the next day's polls
            await inj.flush_pending_db_writes_if_due()
            clock[0] += 900
        assert db.upsert_injury_status.await_count == 1
        await inj.flush_pending_db_writes_if_due()
        assert db.upsert_injury_status.await_count == 2

    @pytest.mark.asyncio
    async def test_shutdown_flush_does_not_wait(self, monkeypatch):
        """main.py's shutdown calls flush_pending_db_writes directly."""
        db = self._db()
        monkeypatch.setattr(inj, "get_db_service", lambda: db)
        inj._pending_db_writes["LAL|A"] = _rec(player="A")
        await inj.flush_pending_db_writes_if_due()
        db.upsert_injury_status.assert_not_awaited()
        assert await inj.flush_pending_db_writes() == 1
        db.upsert_injury_status.assert_awaited_once()

    @pytest.mark.asyncio
    async def test_only_changes_seen_happening_restamp(self, monkeypatch):
        """A team new to memory is "added" with the current time, which is not
        when its players' statuses changed."""
        db = self._db()
        await self._apply_report(
            monkeypatch, db, {"LAL|A": _rec(player="A")},
            [_rec(player="A", status="Doubtful"), _rec(player="B"), _rec(team="BOS", player="C")],
        )
        await inj.flush_pending_db_writes()
        calls = db.upsert_injury_status.await_args_list
        assert {c.args[0].player: c.kwargs["restamp"] for c in calls} == {"A": True, "B": True, "C": False}
        assert all(c.args[0].last_update for c in calls)

    @pytest.mark.asyncio
    async def test_queue_is_flushed_before_reading_new_teams(self, monkeypatch):
        """The read for teams new to memory must not see rows whose delete is
        still queued."""
        db = self._db()
        inj._pending_db_writes["BOS|Old"] = ("BOS", "Old")
        await self._apply_report(monkeypatch, db, {"LAL|A": _rec(player="A")},
                                 [_rec(player="A"), _rec(team="BOS", player="B")])
        db.delete_injury_status.assert_any_await("BOS", "Old")
        db.get_injury_statuses_for_teams.assert_awaited_once_with(["BOS"])


class TestInjuryStatusRows:
    """The in-memory mirror of player_injury_status, which keeps teams the
    latest report does not cover (injury_store does not)."""

    @pytest.mark.asyncio
    async def test_teams_outside_the_report_keep_their_statuses(self, monkeypatch):
        """BOS is not in today's report: its season-long Out stays tagged, while
        LAL's report changes show at once (before the hourly DB flush)."""
        from unittest.mock import AsyncMock, MagicMock

        inj._load_table_rows([
            {"team": "BOS", "player": "Long Term", "status": "Out"},
            {"team": "LAL", "player": "Gone", "status": "Out"},
        ])
        monkeypatch.setattr(inj, "fetch_pdf_bytes", AsyncMock(return_value=b"pdf"))
        monkeypatch.setattr(inj, "parse_injury_report", lambda _: inj.InjuryReport([_rec(player="New")]))
        monkeypatch.setattr(inj, "injury_store", {"LAL|Gone": _rec(player="Gone")})
        db = MagicMock(upsert_injury_status=AsyncMock(), delete_injury_status=AsyncMock(),
                       get_injury_statuses_for_teams=AsyncMock(return_value=[]))
        monkeypatch.setattr(inj, "get_db_service", lambda: db)
        monkeypatch.setattr(inj, "broadcast_notifications", AsyncMock())
        monkeypatch.setattr(inj, "broadcast_fetch_update", AsyncMock())
        monkeypatch.setattr("app.routes.matchups.apply_injury_changes", MagicMock())
        assert await inj._try_update_injury_data() is True

        assert sorted(r["player"] for r in inj.injury_status_rows()) == ["Long Term", "New"]
        db.upsert_injury_status.assert_not_awaited()

    def test_queued_changes_apply_over_a_late_table_load(self):
        inj._pending_db_writes["LAL|A"] = ("LAL", "A")
        inj._pending_db_writes["LAL|B"] = _rec(player="B", status="Doubtful")
        inj._load_table_rows([{"team": "LAL", "player": "A", "status": "Out"}])
        assert inj.injury_status_rows() == [{"team": "LAL", "player": "B", "status": "Doubtful"}]


class TestStartupReconcile:
    """initialize() queues the writes that bring the table in line with the
    report for the teams it covers: a change lost with a crash before the
    hourly flush is repaired on the next start."""

    async def _init(self, monkeypatch, rows, report):
        from unittest.mock import AsyncMock, MagicMock

        db = MagicMock(rename_injury_team=AsyncMock(), load_all_injury_statuses=AsyncMock(return_value=rows))
        monkeypatch.setattr(inj, "get_db_service", lambda: db)
        monkeypatch.setattr(inj, "injury_store", {})
        monkeypatch.setattr(inj, "fetch_pdf_bytes", AsyncMock(return_value=b"pdf"))
        monkeypatch.setattr(inj, "parse_injury_report", lambda _: report)
        await inj.initialize()

    @staticmethod
    def _row(player, status="Out", team="LAL", reason="Knee"):
        return {"team": team, "player": player, "status": status, "injury_reason": reason, "last_updated": None}

    @pytest.mark.asyncio
    async def test_stale_and_missing_rows_are_queued(self, monkeypatch):
        rows = [
            self._row("Recovered"),            # not listed any more: delete
            self._row("Same"),                 # unchanged: nothing
            self._row("Changed"),              # Out -> Questionable: upsert
            self._row("Other Team", team="BOS"),   # team not covered: untouched
        ]
        report = inj.InjuryReport([
            _rec(player="Same"),
            _rec(player="Changed", status="Questionable"),
            _rec(player="Hurt While Down"),    # no row: upsert
        ])
        await self._init(monkeypatch, rows, report)

        assert inj._pending_db_writes["LAL|Recovered"] == ("LAL", "Recovered")
        assert inj._pending_db_writes["LAL|Changed"].status == "Questionable"
        assert inj._pending_db_writes["LAL|Hurt While Down"].status == "Out"
        assert set(inj._pending_db_writes) == {"LAL|Recovered", "LAL|Changed", "LAL|Hurt While Down"}
        tags = {r["player"]: r["status"] for r in inj.injury_status_rows()}
        assert tags == {"Same": "Out", "Changed": "Questionable", "Hurt While Down": "Out", "Other Team": "Out"}

    @pytest.mark.asyncio
    async def test_queued_writes_carry_the_stamp_the_page_shows(self, monkeypatch):
        """A stored time belongs to the stored status: a status that changed
        while the process was down is stamped now, in memory and in the table."""
        old = datetime(2026, 1, 1, 12, tzinfo=timezone.utc)
        rows = [{**self._row(p), "last_updated": old} for p in ("Same", "Changed")]
        await self._init(monkeypatch, rows, inj.InjuryReport(
            [_rec(player="Same"), _rec(player="Changed", status="Questionable")]))
        assert inj.injury_store["LAL|Same"].last_update == "2026-01-01T12:00:00+00:00"
        changed = inj.injury_store["LAL|Changed"].last_update
        assert changed > "2026-01-01T12:00:00+00:00"
        assert inj._pending_db_writes["LAL|Changed"].last_update == changed

    @pytest.mark.asyncio
    async def test_available_in_report_deletes_the_row(self, monkeypatch):
        await self._init(monkeypatch, [self._row("Back")],
                         inj.InjuryReport([_rec(player="Back", status="Available")]))
        assert inj._pending_db_writes == {"LAL|Back": ("LAL", "Back")}

    @pytest.mark.asyncio
    async def test_team_covered_with_nobody_listed_is_cleared(self, monkeypatch):
        await self._init(monkeypatch, [self._row("Old", team="BOS")],
                         inj.InjuryReport([], {"BOS"}))
        assert inj._pending_db_writes == {"BOS|Old": ("BOS", "Old")}

    @pytest.mark.asyncio
    async def test_reason_only_change_queues_nothing(self, monkeypatch):
        """last_updated means "status last changed": a new reason text with the
        same status must not get a fresh stamp from a restart."""
        await self._init(monkeypatch, [self._row("Same", reason="Ankle")],
                         inj.InjuryReport([_rec(player="Same")]))
        assert inj._pending_db_writes == {}

    @pytest.mark.asyncio
    async def test_matching_table_queues_nothing(self, monkeypatch):
        await self._init(monkeypatch, [self._row("Same")], inj.InjuryReport([_rec(player="Same")]))
        assert inj._pending_db_writes == {}


class TestNewTeamsFromMirror:
    """A team new to memory (first report of the day that lists it) is checked
    against the in-memory table copy, not the database."""

    @pytest.mark.asyncio
    async def test_stale_rows_come_from_the_mirror_without_the_db(self, monkeypatch):
        from unittest.mock import AsyncMock, MagicMock

        inj._load_table_rows([
            {"team": "BOS", "player": "Gone", "status": "Out"},
            {"team": "BOS", "player": "Still", "status": "Out"},
            {"team": "NYK", "player": "Other", "status": "Out"},   # team not in the report
        ])
        monkeypatch.setattr(inj, "injury_store", {"LAL|A": _rec(player="A")})
        monkeypatch.setattr(inj, "fetch_pdf_bytes", AsyncMock(return_value=b"pdf"))
        monkeypatch.setattr(inj, "parse_injury_report", lambda _: inj.InjuryReport(
            [_rec(player="A"), _rec(team="BOS", player="Still")]))
        db = MagicMock(upsert_injury_status=AsyncMock(), delete_injury_status=AsyncMock(),
                       get_injury_statuses_for_teams=AsyncMock(return_value=[]))
        monkeypatch.setattr(inj, "get_db_service", lambda: db)
        broadcast = AsyncMock()
        monkeypatch.setattr(inj, "broadcast_notifications", broadcast)
        monkeypatch.setattr(inj, "broadcast_fetch_update", AsyncMock())
        monkeypatch.setattr("app.routes.matchups.apply_injury_changes", MagicMock())

        assert await inj._try_update_injury_data() is True

        db.get_injury_statuses_for_teams.assert_not_awaited()
        db.delete_injury_status.assert_not_awaited()
        assert inj._pending_db_writes["BOS|Gone"] == ("BOS", "Gone")
        assert "BOS|Still" not in {k for k, v in inj._pending_db_writes.items() if isinstance(v, tuple)}
        tags = {r["player"] for r in inj.injury_status_rows()}
        assert "Gone" not in tags and {"Still", "Other"} <= tags
        removed = [n for n in broadcast.await_args.args[0] if n.type == "removed"]
        assert [(n.team, n.player) for n in removed] == [("BOS", "Gone")]


class TestReadOnlyDatabase:
    """DB_READ_ONLY (staging): the injury feed works from memory and never
    sends a write; production (flag off) is covered by the tests above."""

    @pytest.mark.asyncio
    async def test_flush_drops_the_queue_without_writing(self, monkeypatch):
        from unittest.mock import AsyncMock, MagicMock

        db = MagicMock(upsert_injury_status=AsyncMock(), delete_injury_status=AsyncMock())
        monkeypatch.setattr(inj, "get_db_service", lambda: db)
        monkeypatch.setattr(inj.settings, "db_read_only", True)
        monkeypatch.setattr(inj, "_pending_db_writes", {"LAL|A": _rec(player="A"), "LAL|B": ("LAL", "B")})

        assert await inj.flush_pending_db_writes() == 0

        assert inj._pending_db_writes == {}
        db.upsert_injury_status.assert_not_awaited()
        db.delete_injury_status.assert_not_awaited()

    @pytest.mark.asyncio
    async def test_startup_skips_the_legacy_team_rename(self, monkeypatch):
        from unittest.mock import AsyncMock, MagicMock

        db = MagicMock(rename_injury_team=AsyncMock())
        monkeypatch.setattr(inj, "get_db_service", lambda: db)
        monkeypatch.setattr(inj, "fetch_pdf_bytes", AsyncMock(return_value=None))
        monkeypatch.setattr(inj.settings, "db_read_only", True)

        await inj.initialize()

        db.rename_injury_team.assert_not_awaited()


class TestInjuryBadges:
    """Report when the player's team has submitted for that day, else ESPN."""

    TODAY = date(2026, 12, 11)

    def _report(self, records=(), playing=(), submitted=()):
        from app.utils.name_matching import normalize_player_name
        return inj.DateReport(
            report_time="2026-12-11T19:15+00:00",
            teams_playing=set(playing) | set(submitted),
            submitted=set(submitted),
            records={normalize_player_name(r.player): r for r in records},
        )

    def _badges(self, report, players, day=None):
        return {b.player: b for b in inj.build_injury_badges(day or self.TODAY, self.TODAY, report, players)}

    def test_submitted_team_uses_report_even_when_espn_disagrees(self):
        rec = _rec(team="New York Knicks", player="Jalen Brunson", status="Questionable")
        rec = rec.model_copy(update={"game": "07:30 (ET) BOS@NYK"})
        report = self._report([rec], submitted={"New York Knicks", "Boston Celtics"})
        badges = self._badges(report, [("Jalen Brunson", "NYK", "OUT")])
        assert badges["Jalen Brunson"].status == "Questionable"
        assert badges["Jalen Brunson"].source == "report"
        assert badges["Jalen Brunson"].matchup == "BOS@NYK"
        assert badges["Jalen Brunson"].report_time == "2026-12-11T19:15+00:00"

    def test_submitted_team_player_not_listed_has_no_badge(self):
        report = self._report(submitted={"Dallas Mavericks"})
        assert self._badges(report, [("Anthony Davis", "DAL", "DAY_TO_DAY")]) == {}

    def test_listed_available_has_no_badge(self):
        report = self._report([_rec(team="Dallas Mavericks", player="Anthony Davis", status="Available")],
                              submitted={"Dallas Mavericks"})
        assert self._badges(report, [("Anthony Davis", "DAL", "OUT")]) == {}

    def test_team_without_a_game_falls_back_to_espn(self):
        report = self._report(submitted={"Boston Celtics"})
        badge = self._badges(report, [("Kawhi Leonard", "TOR", "OUT")])["Kawhi Leonard"]
        assert (badge.status, badge.source, badge.reason, badge.team) == ("Out", "espn", "no_game", "TOR")

    def test_report_not_submitted_yet_falls_back_to_espn(self):
        report = self._report(playing={"Memphis Grizzlies"}, submitted={"LA Clippers"})
        badge = self._badges(report, [("Ja Morant", "MEM", "DAY_TO_DAY")])["Ja Morant"]
        assert (badge.status, badge.reason) == ("Day-To-Day", "not_submitted")

    def test_no_report_for_the_day_falls_back_to_espn(self):
        badge = self._badges(None, [("Kawhi Leonard", "TOR", "SUSPENSION")])["Kawhi Leonard"]
        assert (badge.status, badge.reason) == ("Suspended", "no_report")

    def test_espn_active_has_no_badge(self):
        assert self._badges(self._report(), [("A", "SAS", "ACTIVE"), ("B", "SAS", None), ("C", "SAS", 0)]) == {}

    def test_past_day_has_no_badges(self):
        report = self._report([_rec(team="Boston Celtics", player="X")], submitted={"Boston Celtics"})
        assert self._badges(report, [("Kawhi Leonard", "TOR", "OUT")], day=date(2026, 12, 10)) == {}

    def test_report_name_match_wins_over_espn_team(self):
        # Traded: ESPN still has him on his old team, which has no game.
        report = self._report([_rec(team="Toronto Raptors", player="Traded Guy", status="Out")],
                              submitted={"Toronto Raptors"})
        badges = self._badges(report, [("Traded Guy", "MEM", "DAY_TO_DAY")])
        assert badges["Traded Guy"].source == "report"
        assert len(badges) == 1

    def test_team_without_a_game_uses_its_next_games_submitted_report(self):
        # Late ET game: still "tomorrow" in ET, but MIL's report is already in.
        today = self._report(submitted={"Boston Celtics"})
        rec = _rec(team="Milwaukee Bucks", player="Kyle Kuzma", status="Probable")
        rec = rec.model_copy(update={"game": "08:00(ET) PHX@MIL"})
        tomorrow = self._report([rec], submitted={"Milwaukee Bucks"})
        tomorrow.report_time = "t2"
        players = [("Kyle Kuzma", "MIL", "OUT"), ("Myles Turner", "MIL", "OUT"), ("Kawhi Leonard", "TOR", "OUT")]
        badges = {b.player: b for b in inj.build_injury_badges(self.TODAY, self.TODAY, today, players, [tomorrow])}
        assert (badges["Kyle Kuzma"].status, badges["Kyle Kuzma"].source) == ("Probable", "report")
        assert (badges["Kyle Kuzma"].matchup, badges["Kyle Kuzma"].report_time) == ("PHX@MIL", "t2")
        assert "Myles Turner" not in badges  # MIL's report is in and he is not on it
        assert (badges["Kawhi Leonard"].source, badges["Kawhi Leonard"].reason) == ("espn", "no_game")

    def test_next_report_not_submitted_falls_back_to_espn(self):
        tomorrow = self._report(playing={"Milwaukee Bucks"}, submitted={"Phoenix Suns"})
        badges = {b.player: b for b in inj.build_injury_badges(
            self.TODAY, self.TODAY, self._report(), [("Kyle Kuzma", "MIL", "OUT")], [tomorrow])}
        assert (badges["Kyle Kuzma"].source, badges["Kyle Kuzma"].reason) == ("espn", "no_game")

    def test_todays_game_is_not_overridden_by_the_next_report(self):
        today = self._report(playing={"Memphis Grizzlies"})
        tomorrow = self._report([_rec(team="Memphis Grizzlies", player="Ja Morant", status="Out")],
                                submitted={"Memphis Grizzlies"})
        badges = {b.player: b for b in inj.build_injury_badges(
            self.TODAY, self.TODAY, today, [("Ja Morant", "MEM", "DAY_TO_DAY")], [tomorrow])}
        assert (badges["Ja Morant"].source, badges["Ja Morant"].reason) == ("espn", "not_submitted")

    def test_only_the_earliest_next_game_decides(self):
        d2 = self._report(playing={"Milwaukee Bucks"})
        d3 = self._report([_rec(team="Milwaukee Bucks", player="Kyle Kuzma", status="Out")],
                          submitted={"Milwaukee Bucks"})
        badges = {b.player: b for b in inj.build_injury_badges(
            self.TODAY, self.TODAY, self._report(), [("Kyle Kuzma", "MIL", "DAY_TO_DAY")], [d2, d3])}
        assert badges["Kyle Kuzma"].source == "espn"

    def test_badges_from_frame_read_later_dates(self, monkeypatch):
        import polars as pl
        rec = _rec(team="Milwaukee Bucks", player="Kyle Kuzma", status="Probable")
        monkeypatch.setattr(inj, "today_et", lambda: self.TODAY)
        monkeypatch.setattr(inj, "_reports_by_date", {
            "2026-12-11": self._report(submitted={"Boston Celtics"}),
            "2026-12-12": self._report([rec], submitted={"Milwaukee Bucks"}),
        })
        df = pl.DataFrame({"Name": ["Kyle Kuzma"], "Pro Team": ["MIL"], "injury_status": ["OUT"]})
        badges = inj.injury_badges_from_frame(self.TODAY, df)
        assert [(b.player, b.status, b.source) for b in badges] == [("Kyle Kuzma", "Probable", "report")]

    def test_espn_team_names_match_report_team_names(self):
        from app.utils.constants import NBA_TEAM_NAMES
        assert set(NBA_TEAM_NAMES.values()) == set(inj.NBA_TRICODE_TEAM_NAMES.values())


class TestReportsByDate:
    def test_late_report_does_not_drop_today(self, monkeypatch):
        monkeypatch.setattr(inj, "_reports_by_date", {})
        monkeypatch.setattr(inj, "today_et", lambda: date(2026, 12, 11))
        today = inj.InjuryReport(
            [_rec(team="Boston Celtics", player="A").model_copy(update={"game_date": "2026-12-11"})],
            teams_playing_by_date={date(2026, 12, 11): {"Boston Celtics"}},
            submitted_by_date={date(2026, 12, 11): {"Boston Celtics"}},
        )
        inj._store_report_dates(today, "t1")
        tomorrow_only = inj.InjuryReport(
            [], teams_playing_by_date={date(2026, 12, 12): {"Toronto Raptors"}},
        )
        inj._store_report_dates(tomorrow_only, "t2")
        assert inj.date_report(date(2026, 12, 11)).submitted == {"Boston Celtics"}
        assert inj.date_report(date(2026, 12, 12)).teams_playing == {"Toronto Raptors"}

    def test_past_dates_are_pruned_except_last_night(self, monkeypatch):
        empty = inj.DateReport(None, set(), set(), {})
        monkeypatch.setattr(inj, "_reports_by_date", {"2026-12-09": empty, "2026-12-10": empty})
        monkeypatch.setattr(inj, "today_et", lambda: date(2026, 12, 11))
        inj._store_report_dates(inj.InjuryReport([]), None)
        assert inj.date_report(date(2026, 12, 9)) is None
        assert inj.date_report(date(2026, 12, 10)) is empty


class TestAfterMidnight:
    """The late games of Dec 10 are still on when it is Dec 11 in New York."""

    NIGHT = date(2026, 12, 10)

    @pytest.fixture(autouse=True)
    def _reports(self, monkeypatch):
        from app.utils.name_matching import normalize_player_name

        def report(player, team):
            return inj.DateReport("t", {team}, {team}, {normalize_player_name(player): _rec(team=team, player=player, status="Out")})

        monkeypatch.setattr(inj, "_reports_by_date", {
            "2026-12-09": report("Night Before", "Golden State Warriors"),
            "2026-12-10": report("Late Star", "Golden State Warriors"),
            "2026-12-11": report("Next Night", "Boston Celtics"),
        })

    @staticmethod
    def _at(monkeypatch, hour):
        class Clock(datetime):
            @classmethod
            def now(cls, tz=None):
                return datetime(2026, 12, 11, hour, 40, tzinfo=inj.NY_TZ)

        monkeypatch.setattr(inj, "datetime", Clock)

    def test_last_nights_report_answers_until_the_night_is_over(self, monkeypatch):
        import polars as pl
        # ESPN's statuses are about the coming day, so they are not used for last night.
        players = pl.DataFrame({"Name": ["Someone Else"], "Pro Team": ["SAS"], "injury_status": ["OUT"]})
        self._at(monkeypatch, 0)
        assert [(b.player, b.status) for b in inj.injury_badges_from_frame(self.NIGHT, players)] == [("Late Star", "Out")]
        assert {b.player for b in inj.injury_badges_from_frame(date(2026, 12, 11), players)} == {"Next Night", "Someone Else"}
        assert inj.injury_badges_from_frame(date(2026, 12, 9), players) == []
        self._at(monkeypatch, 9)
        assert inj.injury_badges_from_frame(self.NIGHT, players) == []

    @pytest.mark.asyncio
    async def test_no_espn_request_for_last_night(self, monkeypatch):
        from unittest.mock import AsyncMock
        from app.services.data_provider import DataProvider

        espn = AsyncMock()
        monkeypatch.setattr(DataProvider(), "get_players_df", espn)
        monkeypatch.setattr(inj, "espn_return_dates", AsyncMock(return_value=None))
        self._at(monkeypatch, 1)
        assert [b.player for b in await inj.injury_badges(self.NIGHT)] == ["Late Star"]
        espn.assert_not_awaited()
        self._at(monkeypatch, 9)
        assert await inj.injury_badges(self.NIGHT) == []


class TestDeploy:
    """A deploy starts the new process before the old one stops and flushes."""

    @pytest.mark.asyncio
    async def test_shutdown_during_a_flush_loses_nothing(self, monkeypatch):
        from unittest.mock import MagicMock

        written, started = [], asyncio.Event()

        async def write(record, **_):
            if record.player == "B" and not started.is_set():
                started.set()
                await asyncio.Event().wait()   # the poll is cancelled here
            written.append(record.player)
            return True

        monkeypatch.setattr(inj, "get_db_service", lambda: MagicMock(upsert_injury_status=write))
        for player in "ABC":
            inj._queue_upsert(_rec(player=player))
        poll = asyncio.create_task(inj.flush_pending_db_writes())
        await started.wait()
        poll.cancel()
        with pytest.raises(asyncio.CancelledError):
            await poll
        assert sorted(inj._pending_db_writes) == ["LAL|B", "LAL|C"]

        await inj.flush_pending_db_writes()   # what the shutdown runs next
        assert written == ["A", "B", "C"] and not inj._pending_db_writes

    async def _start(self, monkeypatch, rows_after_old_process):
        from unittest.mock import AsyncMock, MagicMock

        db = MagicMock(rename_injury_team=AsyncMock(),
                       load_all_injury_statuses=AsyncMock(side_effect=[[], rows_after_old_process]))
        monkeypatch.setattr(inj, "get_db_service", lambda: db)
        monkeypatch.setattr(inj, "injury_store", {})
        monkeypatch.setattr(inj, "STAMP_RECHECK_DELAY_S", 0)
        monkeypatch.setattr(inj, "fetch_pdf_bytes", AsyncMock(return_value=b"pdf"))
        monkeypatch.setattr(inj, "parse_injury_report", lambda _: inj.InjuryReport([_rec(player="A", status="Out")]))
        await inj.initialize()
        return db

    @pytest.mark.asyncio
    async def test_takes_over_the_stamp_the_old_process_wrote(self, monkeypatch):
        old = "2026-01-01T10:00:00+00:00"
        await self._start(monkeypatch, [{"team": "LAL", "player": "A", "status": "Out", "last_updated": old}])
        assert inj.injury_store["LAL|A"].last_update != old
        await inj.recheck_startup_stamps()
        assert inj.injury_store["LAL|A"].last_update == old
        assert inj._pending_db_writes["LAL|A"].last_update == old

    @pytest.mark.asyncio
    async def test_a_status_changed_since_startup_keeps_its_own_stamp(self, monkeypatch):
        await self._start(monkeypatch, [
            {"team": "LAL", "player": "A", "status": "Out", "last_updated": "2026-01-01T10:00:00+00:00"}])
        inj.injury_store["LAL|A"] = changed = _rec(player="A", status="Doubtful")
        inj._queue_upsert(changed, seen_changing=True)
        await inj.recheck_startup_stamps()
        assert inj.injury_store["LAL|A"] is changed

    @pytest.mark.asyncio
    async def test_no_second_read_when_every_stamp_was_stored(self, monkeypatch):
        db = await self._start(monkeypatch, [])
        inj._startup_stamped.clear()
        await inj.recheck_startup_stamps()
        assert db.load_all_injury_statuses.await_count == 1
