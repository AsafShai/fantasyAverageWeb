import math

import pytest

from app.services.shooting_luck import (
    NORMAL_RANGE_SIGMA,
    is_unusual,
    luck_sigma,
    mix_adjusted_fg_baseline,
    normal_range,
)


# The card's sample player (Hawks, Dec 8): FG 141/355 against a 45.2% Baseline,
# 3P 68/205 against 39.2%, FT 77/86 against 86.8%.
@pytest.mark.parametrize("made,att,base,expected", [
    (141, 355, 45.2, -2.08),
    (68, 205, 39.2, -1.77),
    (77, 86, 86.8, 0.75),
])
def test_luck_sigma_sample_player(made, att, base, expected):
    assert luck_sigma(made / att * 100, base, att) == pytest.approx(expected, abs=0.01)


def test_luck_sigma_is_none_when_it_cannot_be_judged():
    assert luck_sigma(40.0, 45.0, 0) is None
    assert luck_sigma(100.0, 100.0, 50) is None
    assert luck_sigma(0.0, 0.0, 50) is None


def test_normal_range_is_baseline_plus_minus_one_and_a_half_spreads():
    lo, hi = normal_range(45.2, 355)
    sd = math.sqrt(0.452 * 0.548 / 355) * 100
    assert lo == pytest.approx(45.2 - NORMAL_RANGE_SIGMA * sd)
    assert hi == pytest.approx(45.2 + NORMAL_RANGE_SIGMA * sd)
    # few attempts: a wide range, clipped to 0-100
    lo, hi = normal_range(95.0, 3)
    assert hi == 100.0 and lo < 80


def test_is_unusual():
    assert is_unusual(-2.08) and is_unusual(1.5)
    assert not is_unusual(1.49) and not is_unusual(None)


def test_mix_adjusted_fg_baseline_reweights_to_this_seasons_mix():
    # Prior: 2P 300/600 (50%), 3P 120/400 (30%) -> plain FG 42%.
    plain = 420 / 1000 * 100
    # Same 40% threes this season: unchanged.
    assert mix_adjusted_fg_baseline(420, 1000, 120, 400, 300, 120) == pytest.approx(plain)
    # Now 60% threes: 50% x 0.4 + 30% x 0.6 = 38%.
    assert mix_adjusted_fg_baseline(420, 1000, 120, 400, 300, 180) == pytest.approx(38.0)
    # Only twos now: his prior 2P%.
    assert mix_adjusted_fg_baseline(420, 1000, 120, 400, 100, 0) == pytest.approx(50.0)


def test_mix_adjusted_fg_baseline_falls_back_to_plain():
    assert mix_adjusted_fg_baseline(0, 0, 0, 0, 100, 40) is None       # no history
    assert mix_adjusted_fg_baseline(420, 1000, 120, 400, 0, 0) == pytest.approx(42.0)  # no shots yet
    assert mix_adjusted_fg_baseline(300, 600, 0, 0, 100, 20) == pytest.approx(50.0)    # never shot threes before
    assert mix_adjusted_fg_baseline(580, 1000, 350, 850, 710, 420) == pytest.approx(58.0)  # totals don't add up
