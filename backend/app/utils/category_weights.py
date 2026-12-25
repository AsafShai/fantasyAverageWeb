"""Category weights a reader set in the site's settings, as a request carries them.

The site keeps the weights in the browser, so a number that is worked out here
(a stint's z-score and its rank) only follows them when the request says what
they are. `AST:1.3,FT%:0` counts assists 1.3 times and leaves out free throws;
a category that is not named counts once.
"""
from typing import Optional

MAX_WEIGHT = 2.0
# "AST:1.3,FT%:0". Anything else is a 422.
WEIGHTS_PATTERN = r"^[^:,]{1,12}:\d(\.\d{1,3})?(,[^:,]{1,12}:\d(\.\d{1,3})?)*$"
WEIGHTS_MAX_LENGTH = 300


def parse_category_weights(raw: Optional[str]) -> dict[str, float]:
    """The weights that are not 1, each 0 to 2 in the settings' steps of 0.1.
    Empty when every category counts the same."""
    weights: dict[str, float] = {}
    for part in (raw or "").split(","):
        category, separator, value = part.rpartition(":")
        if not separator:
            continue
        weight = round(min(MAX_WEIGHT, max(0.0, float(value))), 1)
        weights[category.strip()] = weight
    return {category: weight for category, weight in weights.items() if weight != 1.0}


def league_weights(weights: Optional[dict[str, float]], categories: list[str]) -> tuple[tuple[str, float], ...]:
    """The weights that touch this league's categories, in the league's order:
    the same choice always gives the same key. Empty: every category counts the same."""
    return tuple((c, weights[c]) for c in categories if weights and weights.get(c, 1.0) != 1.0)
