"""Today's fantasy team names for rows read from the database.

Every stored row carries the name its team had on the day it was written, so a
renamed team keeps its old name in history. The stored rows stay as they are;
what a page shows is looked up here by team id."""
import logging
from typing import Iterable

logger = logging.getLogger(__name__)


async def current_team_names(provider) -> dict[int, str]:
    """{team_id: name} from the same standings the Rankings page shows (the
    latest stored snapshot while ESPN is down). Empty when neither can be read."""
    try:
        totals = await provider.get_totals_df()
        return {int(team_id): str(name)
                for team_id, name in zip(totals['team_id'].to_list(), totals['team_name'].to_list()) if name}
    except Exception as e:
        logger.warning(f"Current team names unavailable, using stored ones: {type(e).__name__}: {e}")
        return {}


def with_current_names(rows: Iterable[dict], names: dict[int, str]) -> list[dict]:
    """Copies of ``rows`` (oldest first) with one name per team: its current
    one, else the newest name among the rows."""
    rows = list(rows)
    latest = {row['team_id']: row['team_name'] for row in rows}
    return [{**row, 'team_name': names.get(row['team_id'], latest[row['team_id']])} for row in rows]
