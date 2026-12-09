"""Field-goal attempts out of an ESPN game summary's ``plays`` (shot chart rows).

Same summary file the nightly already downloads for box scores
(``client.game_summary``). One row per FGA, for the Shooting Breakdown card
(plans/shot_quality_regression_plan.md, phase 2). Validated against PBP Stats
on two seasons (Dec 4): per-player zone counts match within a few shots.

Rules, as in the validation:
- an FGA is a shooting play worth 2 or 3 points; a missed end-of-quarter heave
  is not one (the box score has not counted those since 2025-26);
- coordinates are ESPN's (x: 0-50 ft across, y: ft from the baseline); plays
  with a missing or off-court coordinate are skipped;
- distance is the whole feet in the play text ("26-foot"), else the
  straight-line distance from the coordinate;
- zones: rim <= 3 ft, short mid 4-13 ft, long mid 14 ft to the arc,
  corner 3 = a three with y <= 8, above-break 3 = every other three.
"""

from __future__ import annotations

import math
import re
from datetime import date

SHOT_COLUMNS = [
    "game_id", "play_id", "season", "game_date", "espn_player_id", "team_id",
    "period", "x", "y", "distance", "points", "made", "shot_type", "type_group",
    "zone", "assisted",
]

ZONES = ("rim", "smr", "lmr", "c3", "ab3")
RIM_MAX_FT = 3
SHORT_MID_MAX_FT = 13
CORNER_MAX_Y = 8

# Jumpers that start off the dribble; every other jumper counts as catch-and-shoot.
_DRIBBLE_WORDS = ("pullup", "pull-up", "step back", "stepback", "fade", "turnaround")
_FEET = re.compile(r"(\d+)-foot")


def type_group(shot_type: str) -> str:
    """ESPN's play type ('Pullup Jump Shot', 'Driving Layup Shot', ...) -> a group:
    dunk | tip | layup | hook | floater | jump_dribble | jump_moving | jump."""
    t = (shot_type or "").lower()
    if "dunk" in t:
        return "dunk"
    if "tip" in t or "putback" in t:
        return "tip"
    if "layup" in t or "finger roll" in t or "alley oop" in t:
        return "layup"
    if "hook" in t:
        return "hook"
    if "float" in t:
        return "floater"
    if any(w in t for w in _DRIBBLE_WORDS):
        return "jump_dribble"
    if "running" in t or "driving" in t:
        return "jump_moving"
    return "jump"


def zone_for(points: int, distance: int, y: float) -> str:
    if points == 3:
        return "c3" if y <= CORNER_MAX_Y else "ab3"
    if distance <= RIM_MAX_FT:
        return "rim"
    if distance <= SHORT_MID_MAX_FT:
        return "smr"
    return "lmr"


def _on_court(x, y) -> bool:
    return isinstance(x, (int, float)) and isinstance(y, (int, float)) and -3 <= x <= 53 and -6 <= y <= 94


def build_shot_rows(game_id: str, game_date: date, season: str, summary: dict) -> list[dict]:
    """One final game's summary -> its field-goal attempts. A summary without
    plays gives no rows (the corrections sweep fetches the night again later)."""
    game_id = str(game_id)
    rows: list[dict] = []
    seen: dict[str, int] = {}
    for p in summary.get("plays") or []:
        points = p.get("pointsAttempted")
        if not p.get("shootingPlay") or points not in (2, 3):
            continue
        shot_type = str((p.get("type") or {}).get("text") or "")
        made = bool(p.get("scoringPlay"))
        if "heave" in shot_type.lower() and not made:
            continue
        who = [str(((x or {}).get("athlete") or {}).get("id") or "") for x in p.get("participants") or []]
        coord = p.get("coordinate") or {}
        x, y = coord.get("x"), coord.get("y")
        team = (p.get("team") or {}).get("id")
        if not who or not who[0].isdigit() or not _on_court(x, y) or team is None or p.get("id") is None:
            continue
        # ESPN once in a season gives two different shots the same play id;
        # keep both (plays come in a stable order, so the suffix is stable too).
        play_id = str(p["id"])
        seen[play_id] = seen.get(play_id, 0) + 1
        if seen[play_id] > 1:
            play_id = f"{play_id}-{seen[play_id]}"
        text = str(p.get("text") or "")
        m = _FEET.search(text)
        distance = int(m.group(1)) if m else round(math.hypot(x - 25, y - 1))
        rows.append({
            "game_id": game_id,
            "play_id": play_id,
            "season": season,
            "game_date": game_date,
            "espn_player_id": int(who[0]),
            "team_id": int(team),
            "period": int((p.get("period") or {}).get("number") or 0),
            "x": round(x),
            "y": round(y),
            "distance": distance,
            "points": int(points),
            "made": made,
            "shot_type": shot_type,
            "type_group": type_group(shot_type),
            "zone": zone_for(int(points), distance, y),
            "assisted": len(who) > 1 and "assist" in text.lower(),
        })
    return rows


def pooled_seasons(season: str) -> list[str]:
    """The seasons whose shots the expected-eFG rates pool: last season and this one."""
    start = int(season[:4]) - 1
    return [f"{start}-{str(start + 1)[-2:]}", season]


def shot_tuples(rows: list[dict]) -> list[tuple]:
    """Rows in SHOT_COLUMNS order, for executemany."""
    return [tuple(r[c] for c in SHOT_COLUMNS) for r in rows]
