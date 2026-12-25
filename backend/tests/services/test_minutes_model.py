"""The default-minutes features (model_stats_inference/serving/minutes.py)."""

from datetime import date, timedelta
from unittest.mock import MagicMock, patch

import numpy as np

from model_stats_inference.serving.minutes import FEATURES, MODEL_PATH, MinutesModel, MinutesState

TEAM, DAY = 7, date(2026, 11, 1)
STAR, STARTER, BENCH, OTHER = 1, 2, 3, 4


def _state(games: int = 6, star_plays=lambda g: True) -> MinutesState:
    state = MinutesState()
    for g in range(games):
        lines = [(STARTER, 30.0, "G"), (BENCH, 8.0, "F"), (OTHER, 24.0, "F")]
        if star_plays(g):
            lines.append((STAR, 36.0, "G"))
        state.add_game(TEAM, "2026-27", DAY + timedelta(days=2 * g), lines)
    return state


def _row(night, player_id: int) -> dict[str, float]:
    return dict(zip(FEATURES, night.features[night.player_ids.index(player_id)]))


def _night(state: MinutesState, playing, out, games: int = 6):
    return state.night(TEAM, playing, out, DAY + timedelta(days=2 * games), True, "2026-27")


def test_a_significant_teammate_out_tonight_counts_as_newly_out():
    night = _night(_state(), [STARTER, BENCH, OTHER], [STAR])
    row = _row(night, STARTER)
    assert row["OUT_SUM"] == row["NEW_OUT_SUM"] == row["OUT_POS"] == 36.0   # same position group
    assert row["D_OUT_SUM"] == 36.0                                          # he played all the recent games
    assert _row(night, OTHER)["OUT_POS"] == 0.0                              # a forward: other position
    assert night.out == {STAR: 36.0}
    assert set(night.significant) == {STARTER, OTHER}                        # the bench player is not significant


def test_a_bench_player_out_moves_nothing():
    row = _row(_night(_state(), [STAR, STARTER, OTHER], [BENCH]), STARTER)
    assert row["OUT_SUM"] == 0.0 and row["D_OUT_SUM"] == 0.0


def test_a_teammate_long_out_still_counts_and_coming_back_shows():
    # The star played only the first game: out for the five since.
    state = _state(star_plays=lambda g: g == 0)
    still_out = _row(_night(state, [STARTER, BENCH, OTHER], [STAR]), STARTER)
    assert still_out["OUT_SUM"] == 36.0 and still_out["NEW_OUT_SUM"] == 0.0
    assert still_out["D_OUT_SUM"] == 0.0             # nothing new: his last games were without him too
    back = _night(state, [STAR, STARTER, BENCH, OTHER], [])
    assert _row(back, STARTER)["RET_OTH"] == 36.0 and _row(back, STARTER)["D_OUT_SUM"] == -36.0
    assert _row(back, STAR)["MISSED"] == 5.0 and _row(back, STAR)["RET_OTH"] == 0.0


def test_own_minutes_and_default():
    state = _state()
    row = _row(_night(state, [STAR, STARTER, BENCH, OTHER], []), STARTER)
    assert row["BASE"] == row["L5"] == row["SEASON_AVG"] == 30.0
    assert row["REST"] == 2.0 and row["HOME"] == 1.0 and row["TG_NO"] == 6.0 and row["MISSED"] == 0.0


def test_a_player_without_a_game_on_record_is_dropped():
    night = _night(_state(), [STARTER, 99], [98])
    assert night.player_ids == [STARTER] and night.out == {}


def test_the_shipped_model_gives_a_missing_star_minutes_to_his_backups():
    roster = [(1, 36, "G"), (2, 34, "F"), (3, 32, "G"), (4, 30, "F"), (5, 28, "C"), (6, 22, "G"), (7, 18, "F"), (8, 14, "C"), (9, 8, "G")]
    state = MinutesState()
    for g in range(12):
        state.add_game(TEAM, "2026-27", DAY + timedelta(days=2 * g), [(pid, float(m), pos) for pid, m, pos in roster])
    ids = [pid for pid, _, _ in roster]
    model = MinutesModel.load(MODEL_PATH)

    def minutes(playing, out):
        night = state.night(TEAM, playing, out, DAY + timedelta(days=24), True, "2026-27")
        return dict(zip(night.player_ids, model.predict(night.features)))

    everyone, without_star = minutes(ids, []), minutes(ids[1:], [1])
    assert all(0 <= v <= 48 for v in without_star.values())
    assert abs(everyone[6] - 22) < 1.5                  # nothing changed: close to his usual minutes
    assert without_star[6] > everyone[6] + 2            # the backup guard plays more
    assert sum(without_star.values()) > sum(everyone[p] for p in ids[1:]) + 8


# --- the state across trades and seasons ----------------------------------------

def test_a_trade_and_a_new_season_start_his_team_and_season_averages_again():
    state = MinutesState()
    state.add_game(TEAM, "2025-26", DAY, [(STAR, 30.0, "G")])
    state.add_game(8, "2025-26", DAY + timedelta(days=2), [(STAR, 20.0, "G")])     # traded
    assert state.members(TEAM) == set() and state.members(8) == {STAR}
    row = _row(state.night(8, [STAR], [], DAY + timedelta(days=4), False, "2025-26"), STAR)
    assert row["SEASON_AVG"] == 25.0 and row["TEAM_AVG"] == 20.0 and row["TEAM_G"] == 1.0 and row["L5"] == 25.0
    # Opening night of the next season: his last games still count, the team's game count starts again.
    opening = _row(state.night(8, [STAR], [], DAY + timedelta(days=300), False, "2026-27"), STAR)
    assert opening["TG_NO"] == 0.0 and opening["L5"] == 25.0 and opening["REST"] == 30.0
    state.add_game(8, "2026-27", DAY + timedelta(days=300), [(STAR, 10.0, "G")])
    after = _row(state.night(8, [STAR], [], DAY + timedelta(days=302), False, "2026-27"), STAR)
    assert after["SEASON_AVG"] == 10.0 and after["SEASON_G"] == 1.0 and after["TG_NO"] == 1.0


def test_a_game_dated_before_his_last_one_has_no_negative_rest():
    row = _row(_state().night(TEAM, [STARTER], [], DAY, True, "2026-27"), STARTER)
    assert row["REST"] == 0.0


def test_training_reads_who_is_out_and_who_is_gone():
    from model_stats_inference.training.train_minutes import _still_here

    career = [(TEAM, "2025-26"), (TEAM, "2025-26"), (8, "2025-26"), (8, "2026-27")]
    assert _still_here(career, 1, TEAM, "2025-26")          # next game is for this team: out tonight
    assert not _still_here(career, 2, TEAM, "2025-26")      # next game is for another team: traded
    assert _still_here(career, 4, 8, "2026-27")             # no later game, last one this season: out
    assert not _still_here(career[:3], 3, 8, "2026-27")     # no later game since last season: gone


# --- the server's side: who is out, and the plain default when the model cannot speak ---

def _service(state, model, names: dict[str, int]):
    from app.services import live_projection_service as lps

    service = lps.LiveProjectionService()
    store = MagicMock()
    store.player_meta.side_effect = lambda pid: {"MIN_LAST5_ALL": 20.0, "MIN_SEASON_ALL": 20.0}
    store.player_features.return_value = {}
    return service, store, patch.multiple(
        service, _minutes=lps._Minutes(model, state) if state is not None else None, _name_index=names,
    )


ROSTER = [(1, 36, "G"), (2, 34, "F"), (3, 32, "G"), (4, 30, "F"), (5, 28, "C"), (6, 22, "G"), (7, 18, "F"), (8, 14, "C"), (9, 8, "G")]
ROWS = [{"Name": f"Player {pid}", "Pro Team": "DEN"} for pid, _, _ in ROSTER]
NAMES = {f"player{pid}": pid for pid, _, _ in ROSTER}
DEN = 7


def _season_state(games: int = 12) -> MinutesState:
    state = MinutesState()
    for g in range(games):
        state.add_game(DEN, "2026-27", DAY + timedelta(days=2 * g), [(pid, float(m), pos) for pid, m, pos in ROSTER])
    return state


def _slate(state, out_names=frozenset(), model=None):
    from app.services.nba_matchup_service import GameInfo

    service, store, patched = _service(state, model or MinutesModel.load(MODEL_PATH), NAMES)
    with patched, patch("app.services.live_projection_service.current_season", return_value="2026-27"), \
            patch("app.services.live_projection_service.team_id_for_abbr", return_value=DEN):
        return service._slate_minutes(store, ROWS, {"DEN": GameInfo(opponent="LAL", is_home=True)}, out_names, DAY + timedelta(days=24))


def test_a_player_taken_as_out_gets_zero_and_his_teammates_know_why():
    defaults = _slate(_season_state(), frozenset({"player1"}))
    assert defaults[1] == {"default_minutes": 0.0, "base_minutes": 20.0, "significant": True, "counted_out": True, "out_teammates": []}
    assert defaults[6]["out_teammates"] == ["Player 1"] and not defaults[6]["counted_out"]
    assert defaults[6]["default_minutes"] > _slate(_season_state())[6]["default_minutes"] + 2
    assert not defaults[9]["significant"]                    # an 8-minute player


def test_a_bench_player_taken_as_out_is_nobodys_reason():
    defaults = _slate(_season_state(), frozenset({"player9"}))
    assert defaults[9]["default_minutes"] == 0.0 and defaults[9]["counted_out"] and not defaults[9]["significant"]
    assert defaults[6]["out_teammates"] == []


def test_without_the_model_or_with_too_few_games_the_default_is_the_plain_one():
    plain = {"default_minutes": 20.0, "base_minutes": 20.0, "significant": False, "counted_out": False, "out_teammates": []}
    assert _slate(None, frozenset({"player1"}))[1] == plain   # no model: nobody is taken as out either
    few = _slate(_season_state(games=4))                      # the model was fitted on 10+ games
    assert few[6]["default_minutes"] == 20.0 and few[6]["significant"]
