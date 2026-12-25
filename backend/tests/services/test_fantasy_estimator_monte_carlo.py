"""The vectorised Monte Carlo ranking gives what a plain run-by-run loop gives."""
from unittest import mock

import numpy as np
import pytest

from app.fantsy_estimator import FantasyEstimator
from app.fantsy_estimator.output_tables.column_names import OutputColumnNames
from app.utils import pdcompat

_default_rng = np.random.default_rng


def reference(mc_data, n_runs, rng):
    """The loop as it was: one multivariate_normal per team per run, pandas ranks."""
    n = len(mc_data)
    pts = np.zeros((n, 8))
    counts = np.zeros((n, n), dtype=np.int64)
    for _ in range(n_runs):
        s = np.zeros((n, 10))
        for i, (_, __, mean, cov, ___) in enumerate(mc_data):
            try:
                s[i] = rng.multivariate_normal(mean, np.array(cov, dtype=float) + 1e-6 * np.eye(10))
            except np.linalg.LinAlgError:
                s[i] = mean
        stats = np.column_stack([
            s[:, 0] / np.clip(s[:, 1], 1e-10, None), s[:, 2] / np.clip(s[:, 3], 1e-10, None), s[:, 4:],
        ])
        run = np.column_stack([
            n + 1 - pdcompat.rank(stats[:, j], ascending=False, method="average") for j in range(8)
        ])
        pts += run
        finish = pdcompat.rank(run.sum(axis=1), ascending=False, method="first").astype(int)
        for i in range(n):
            counts[i, finish[i] - 1] += 1
    return pts / n_runs, counts / n_runs


def teams(n, seed=0, cov=None):
    rng = _default_rng(seed)
    data = []
    for i in range(n):
        mean = np.array([3000, 6400, 1200, 1500, 900, 3400, 2100, 600, 400, 8500]) * rng.normal(1, 0.05, 10)
        a = rng.normal(size=(10, 12)) * np.sqrt(mean)[:, None] / 3
        data.append((i + 1, f"T{i + 1}", mean, a @ a.T if cov is None else cov.copy(), 800.0 + i))
    return data


def check(mc_data, seed=0, n_runs=300):
    estimator = FantasyEstimator()
    estimator.fantasy_configuration.num_monte_carlo = n_runs
    used = []

    def seeded(*_):
        used.append(_default_rng(seed))
        return used[-1]

    with mock.patch("numpy.random.default_rng", seeded):
        ranking, probs = estimator._run_monte_carlo_ranking(mc_data)
    rng = _default_rng(seed)
    pts, prob = reference(mc_data, n_runs, rng)
    # Same numbers drawn, in the same order
    assert used[0].bit_generator.state == rng.bit_generator.state

    cols = [OutputColumnNames.RankingExpectedPts.for_stat(s) for s in OutputColumnNames.STAT_NAMES]
    got = {row[0]: row[1:] for row in ranking.select("team_id", *cols).iter_rows()}
    np.testing.assert_array_equal([got[t[0]] for t in mc_data], pts)
    np.testing.assert_array_equal(probs["prob"].to_numpy().reshape(len(mc_data), -1), prob)


@pytest.mark.parametrize("n_teams", [1, 2, 12, 20])
@pytest.mark.parametrize("seed", [0, 1, 2])
def test_same_result_as_the_loop(n_teams, seed):
    check(teams(n_teams, seed), seed)


def test_several_batches():
    # 30 teams take 222 runs per batch
    check(teams(30), n_runs=500)


def test_ties_between_identical_teams():
    # A failed decomposition leaves the mean, so equal means tie in every stat
    mean = teams(1)[0][2]
    data = [(i, f"T{i}", mean.copy(), np.full((10, 10), np.nan), 800.0) for i in range(1, 5)]
    data += [(t[0] + 4, *t[1:]) for t in teams(3, seed=4)]
    check(data)


@pytest.mark.parametrize("cov", [np.zeros((10, 10)), np.full((10, 10), np.nan), np.full((10, 10), np.inf)],
                         ids=["zeros", "nan", "inf"])
def test_degenerate_covariance(cov):
    data = teams(4)
    data[1] = (*data[1][:3], cov, data[1][4])
    check(data)


def test_all_zero_means_and_covariances():
    zero = np.zeros(10)
    check([(i, f"T{i}", zero, np.zeros((10, 10)), 0.0) for i in range(1, 4)])


def test_missing_mean_still_raises():
    data = teams(3)
    data[0][2][9] = np.nan
    with pytest.raises(ValueError, match="NaN"):
        FantasyEstimator()._run_monte_carlo_ranking(data)
