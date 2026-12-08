"""Shooting luck test and Baseline helpers for the Shooting Breakdown card and
the Trends board (plans/shot_quality_regression_plan.md, section 3).

Pure functions, no DB or network. Percentages go in and out as 0-100 values,
like the rest of trend_service.

- luck_sigma: how far the season % sits from the Baseline, in units of the
  spread luck alone gives for this many attempts (a binomial standard error).
- normal_range: the Baseline ± NORMAL_RANGE_SIGMA of that spread. A player who
  still shoots his Baseline lands inside it about 7 times in 8.
- mix_adjusted_fg_baseline: FG% Baseline re-weighted to this season's mix of
  twos and threes (prior 2P% and 3P%, this season's share of each).
"""
from __future__ import annotations

import math
from typing import Optional

# Provisional, like DRIFT_THRESHOLD: |σ| under this is an ordinary luck swing.
NORMAL_RANGE_SIGMA = 1.5


def _sd_pct(baseline_pct: float, attempts: float) -> Optional[float]:
    """Spread (in % points) of a season % over `attempts` shots taken at baseline_pct."""
    if attempts <= 0:
        return None
    b = baseline_pct / 100
    if not 0 < b < 1:
        return None
    return math.sqrt(b * (1 - b) / attempts) * 100


def luck_sigma(season_pct: float, baseline_pct: float, attempts: float) -> Optional[float]:
    """(season % − Baseline) / √(b(1−b)/attempts). None when it can't be judged
    (no attempts, or a Baseline of 0% or 100%)."""
    sd = _sd_pct(baseline_pct, attempts)
    if sd is None:
        return None
    return (season_pct - baseline_pct) / sd


def normal_range(
    baseline_pct: float, attempts: float, k: float = NORMAL_RANGE_SIGMA
) -> Optional[tuple[float, float]]:
    """(low, high) % around the Baseline that luck alone covers, clipped to 0-100."""
    sd = _sd_pct(baseline_pct, attempts)
    if sd is None:
        return None
    return max(0.0, baseline_pct - k * sd), min(100.0, baseline_pct + k * sd)


def is_unusual(sigma: Optional[float], k: float = NORMAL_RANGE_SIGMA) -> bool:
    return sigma is not None and abs(sigma) >= k


def mix_adjusted_fg_baseline(
    prior_fgm: float,
    prior_fga: float,
    prior_fg3m: float,
    prior_fg3a: float,
    current_fga: float,
    current_fg3a: float,
) -> Optional[float]:
    """FG% Baseline on this season's mix of twos and threes:
    prior 2P% × this season's 2PA share + prior 3P% × this season's 3PA share.

    Falls back to the plain prior FG% when a part can't be measured (no prior
    twos or threes for a shot type he takes now, no attempts this season, or
    totals that don't add up).
    None when there's no prior FG% at all."""
    if prior_fga <= 0:
        return None
    plain = prior_fgm / prior_fga * 100
    if current_fga <= 0:
        return plain
    prior_fg2a = prior_fga - prior_fg3a
    prior_fg2m = prior_fgm - prior_fg3m
    share3 = min(max(current_fg3a / current_fga, 0.0), 1.0)
    share2 = 1.0 - share3
    if (share2 > 0 and prior_fg2a <= 0) or (share3 > 0 and prior_fg3a <= 0):
        return plain
    if not (0 <= prior_fg2m <= prior_fg2a and 0 <= prior_fg3m <= prior_fg3a):
        return plain  # inconsistent totals: don't split them
    pct2 = prior_fg2m / prior_fg2a if prior_fg2a > 0 else 0.0
    pct3 = prior_fg3m / prior_fg3a if prior_fg3a > 0 else 0.0
    return (pct2 * share2 + pct3 * share3) * 100
