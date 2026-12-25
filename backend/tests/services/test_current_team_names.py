from unittest.mock import AsyncMock, MagicMock

import polars as pl
import pytest

from app.services.current_team_names import current_team_names, with_current_names

ROWS = [
    {"team_id": 8, "team_name": "Old", "pts": 1},
    {"team_id": 9, "team_name": "Same", "pts": 2},
    {"team_id": 8, "team_name": "Newer", "pts": 3},
]


def test_every_row_gets_the_current_name_and_keeps_its_numbers():
    out = with_current_names(ROWS, {8: "Current", 9: "Same"})
    assert [(r["team_name"], r["pts"]) for r in out] == [("Current", 1), ("Same", 2), ("Current", 3)]
    assert ROWS[0]["team_name"] == "Old"     # the shared cached rows are not touched


def test_without_a_current_name_the_newest_stored_one_is_used():
    assert [r["team_name"] for r in with_current_names(ROWS, {})] == ["Newer", "Same", "Newer"]


@pytest.mark.asyncio
async def test_names_come_from_the_standings_by_team_id():
    provider = MagicMock()
    provider.get_totals_df = AsyncMock(return_value=pl.DataFrame({"team_id": [8, 9], "team_name": ["A", "B"]}))
    assert await current_team_names(provider) == {8: "A", 9: "B"}


@pytest.mark.asyncio
async def test_unreadable_standings_give_no_names():
    provider = MagicMock()
    provider.get_totals_df = AsyncMock(side_effect=RuntimeError("espn down"))
    assert await current_team_names(provider) == {}
