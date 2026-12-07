"""How hot was the league's night: one score for every line our fantasy teams
started that night, measured against the league's own earlier nights this
season.

For each category the night's value is per started line, so a 4-game night
and a 12-game night compare: a counting stat is its mean per line; FG% and FT%
are the effect, the makes above the league's own rate on the night's attempts,
per line. Each is then a z against the earlier nights' values. A small night
swings more by chance, so the spread it is measured with is the spread of one
line divided by the square root of the night's lines. The night's raw score is
the mean of its categories' z, and the score shown is that mean once more as a
z against the earlier nights' raw scores, so +1 means the same thing every
night: a clearly hot night for us.

Everything comes from model_surprise_results (each played line with its
fantasy team and lineup slot), so nothing new is stored.
"""

from __future__ import annotations

import math
from datetime import date
from typing import Iterable, Mapping

# Category code -> the stored stat. Categories the rows cannot score (TO and
# the like) are left out of the night score.
COUNTING = {"PTS": "pts", "REB": "reb", "AST": "ast", "3PM": "fg3m", "STL": "stl", "BLK": "blk"}
PERCENTAGES = {"FG%": ("fgm", "fga"), "FT%": ("ftm", "fta")}
SUPPORTED = set(COUNTING) | set(PERCENTAGES)

# Earlier nights needed before a night is scored: fewer, and one odd night
# sets the whole scale.
MIN_NIGHTS = 10


def _metrics(rows: list[Mapping], categories: list[str], rates: dict[str, float]) -> dict[str, float]:
    n = len(rows)
    out: dict[str, float] = {}
    for cat in categories:
        if cat in COUNTING:
            out[cat] = sum(float(r[COUNTING[cat]]) for r in rows) / n
        else:
            made, attempts = PERCENTAGES[cat]
            out[cat] = (sum(float(r[made]) for r in rows) - rates[cat] * sum(float(r[attempts]) for r in rows)) / n
    return out


def _line_spread(values: list[float], sizes: list[int]) -> tuple[float, float]:
    """Mean of the nights' values, and the spread of one line behind them."""
    mean = sum(values) / len(values)
    var = sum(k * (v - mean) ** 2 for v, k in zip(values, sizes)) / len(values)
    return mean, math.sqrt(var)


def score_league_night(
    rows: Iterable[Mapping], night: date, categories: list[str], min_nights: int = MIN_NIGHTS,
) -> dict | None:
    """The night's score from every started line of the season through
    ``night`` (keys game_date plus the stats above). None when the night has
    no lines, the league has no category to score, or there are fewer than
    ``min_nights`` earlier nights."""
    cats = [c for c in categories if c in SUPPORTED]
    by_night: dict[date, list[Mapping]] = {}
    for r in rows:
        if r["game_date"] <= night:
            by_night.setdefault(r["game_date"], []).append(r)
    tonight = by_night.pop(night, None)
    earlier = sorted(by_night)
    if not cats or not tonight or len(earlier) < min_nights:
        return None

    base_rows = [r for d in earlier for r in by_night[d]]
    rates: dict[str, float] = {}
    for cat, (made, attempts) in PERCENTAGES.items():
        att = sum(float(r[attempts]) for r in base_rows)
        rates[cat] = sum(float(r[made]) for r in base_rows) / att if att else 0.0

    sizes = [len(by_night[d]) for d in earlier]
    past = [_metrics(by_night[d], cats, rates) for d in earlier]
    scale = {c: _line_spread([m[c] for m in past], sizes) for c in cats}

    def raw(metrics: dict[str, float], n: int) -> float:
        zs = []
        for c in cats:
            mean, sd = scale[c]
            zs.append((metrics[c] - mean) / (sd / math.sqrt(n)) if sd else 0.0)
        return sum(zs) / len(zs)

    past_raw = [raw(m, k) for m, k in zip(past, sizes)]
    now = raw(_metrics(tonight, cats, rates), len(tonight))
    mean = sum(past_raw) / len(past_raw)
    sd = math.sqrt(sum((v - mean) ** 2 for v in past_raw) / len(past_raw))
    return {
        "score": round((now - mean) / sd, 2) if sd else 0.0,
        "better_than_pct": round(100 * sum(v < now for v in past_raw) / len(past_raw)),
        "lines": len(tonight),
        "nights_compared": len(earlier),
    }
