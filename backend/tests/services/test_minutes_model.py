from unittest.mock import AsyncMock
import pytest
import httpx
"""The default-minutes features (model_stats_inference/serving/minutes.py)."""

from datetime import date, timedelta
from unittest.mock import MagicMock, patch


from model_stats_inference.serving.minutes import (
    ABSENCE_FEATURES, FEATURES, MODEL_PATH, MinutesModel, MinutesState, absence_of_played_night, history_start, replay,
)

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


def test_coming_back_from_an_absence_is_remembered_for_his_next_games():
    # The star plays 4 games, misses 4, and comes back.
    state = _state(games=8, star_plays=lambda g: g < 4)
    back = _row(_night(state, [STAR, STARTER, BENCH, OTHER], [], games=8), STAR)
    assert (back["RET_NO"], back["RET_ABS"], back["PRE_GAP"]) == (1.0, 4.0, 0.0)
    assert back["RET_GAP"] != back["RET_GAP"]                # no game since the return yet
    steady = _row(_night(state, [STAR, STARTER, BENCH, OTHER], [], games=8), STARTER)
    assert steady["RET_NO"] != steady["RET_NO"]              # he never left

    # His first game back is 20 minutes, 16 under the 36 he played before.
    state.add_game(TEAM, "2026-27", DAY + timedelta(days=16), [(STAR, 20.0, "G"), (STARTER, 30.0, "G"), (OTHER, 24.0, "F")])
    second = _row(state.night(TEAM, [STAR, STARTER, OTHER], [], DAY + timedelta(days=18), True, "2026-27"), STAR)
    assert (second["RET_NO"], second["RET_ABS"], second["RET_GAP"]) == (2.0, 4.0, -16.0)
    assert second["PRE_GAP"] > 0                             # his default has dropped since


def test_the_stat_models_are_told_what_the_teammates_out_produce():
    state = MinutesState()
    for g in range(6):
        # (PTS, FGA, AST, REB, FG3A, FTA)
        state.add_game(TEAM, "2026-27", DAY + timedelta(days=2 * g), [
            (STAR, 36.0, "G", (30, 20, 8, 5, 9, 7)), (STARTER, 30.0, "G", (12, 10, 4, 3, 4, 2)),
            (BENCH, 8.0, "F", (2, 2, 0, 1, 1, 0)), (OTHER, 24.0, "F", (10, 8, 2, 6, 2, 2)),
        ])

    def told(playing, out):
        night = _night(state, playing, out)
        return {pid: dict(zip(ABSENCE_FEATURES, row)) for pid, row in zip(night.player_ids, night.absence)}

    out = told([STARTER, BENCH, OTHER], [STAR])
    assert (out[STARTER]["OUT_MIN"], out[STARTER]["OUT_N"], out[STARTER]["D_OUT_MIN"]) == (36.0, 1.0, 36.0)
    assert out[STARTER]["OUT_MIN_POS"] == 36.0 and out[OTHER]["OUT_MIN_POS"] == 0.0     # a guard is out
    assert [out[OTHER][f"VAC_{s}"] for s in ("PTS", "FGA", "AST", "REB", "FG3A", "FTA")] == [30, 20, 8, 5, 9, 7]
    assert out[OTHER]["DVAC_PTS"] == 30.0                    # he played all of his last games
    nobody = told([STAR, STARTER, BENCH, OTHER], [])
    assert set(nobody[STAR].values()) == {0.0}
    bench = told([STAR, STARTER, OTHER], [BENCH])            # an 8-minute player leaves nothing
    assert set(bench[STAR].values()) == {0.0}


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


def _slate(state, out_names=frozenset(), model=None, *, rows=ROWS, names=NAMES):
    return _slate_and_absence(state, out_names, model, rows=rows, names=names)[0]


def _slate_and_absence(state, out_names=frozenset(), model=None, *, rows=ROWS, names=NAMES):
    from app.services.nba_matchup_service import GameInfo

    service, store, patched = _service(state, model or MinutesModel.load(MODEL_PATH), names)
    with patched, patch("app.services.live_projection_service.current_season", return_value="2026-27"), \
            patch("app.services.live_projection_service.team_id_for_abbr", return_value=DEN):
        return service._slate_minutes(
            store, rows, {"DEN": GameInfo(opponent="LAL", is_home=True)}, out_names, DAY + timedelta(days=24),
        )


def test_a_player_taken_as_out_gets_zero_and_his_teammates_know_why():
    defaults = _slate(_season_state(), frozenset({"player1"}))
    assert defaults[1] == {"default_minutes": 0.0, "base_minutes": 20.0, "significant": True, "counted_out": True,
                           "out_teammates": [], "out_unseen": [], "out_known": True}
    assert defaults[6]["out_teammates"] == ["Player 1"] and not defaults[6]["counted_out"]
    assert defaults[6]["default_minutes"] > _slate(_season_state())[6]["default_minutes"] + 2
    assert not defaults[9]["significant"]                    # an 8-minute player


def test_the_slate_tells_the_stat_models_who_is_out():
    _, absence = _slate_and_absence(_season_state(), frozenset({"player1"}))
    assert absence[6]["OUT_MIN"] == 36.0 and absence[6]["OUT_N"] == 1.0 and 1 not in absence
    # Who is out is not known, or there is no minutes model: the stat models are not told.
    defaults, unknown = _slate_and_absence(_season_state(), None)
    assert unknown == {} and not defaults[6]["out_known"]
    assert _slate_and_absence(None)[1] == {}


def test_a_bench_player_taken_as_out_is_nobodys_reason():
    defaults = _slate(_season_state(), frozenset({"player9"}))
    assert defaults[9]["default_minutes"] == 0.0 and defaults[9]["counted_out"] and not defaults[9]["significant"]
    assert defaults[6]["out_teammates"] == []


def test_without_the_model_or_with_too_few_games_the_default_is_the_plain_one():
    plain = {"default_minutes": 20.0, "base_minutes": 20.0, "significant": False, "counted_out": False,
             "out_teammates": [], "out_unseen": [], "out_known": False}
    assert _slate(None, frozenset({"player1"}))[1] == plain   # no model: nobody is taken as out either
    few = _slate(_season_state(games=4))                      # the model was fitted on 10+ games
    assert few[6]["default_minutes"] == 20.0 and few[6]["significant"]


def test_a_new_arrival_taken_as_out_stays_listed_but_moves_nobody():
    # 34 minutes a night for another team, no game for this one yet.
    state = _season_state()
    for g in range(12):
        state.add_game(99, "2026-27", DAY + timedelta(days=2 * g), [(10, 34.0, "G")])
    rows, names = ROWS + [{"Name": "Player 10", "Pro Team": "DEN"}], {**NAMES, "player10": 10}
    playing = _slate(state, rows=rows, names=names)
    out = _slate(state, frozenset({"player10"}), rows=rows, names=names)
    assert playing[10]["significant"] and out[10]["significant"] and out[10]["counted_out"]
    assert out[6]["out_teammates"] == []                     # his new teammates never played with him
    assert out[6]["out_unseen"] == ["Player 10"] and out[10]["out_unseen"] == [] and playing[6]["out_unseen"] == []


def test_a_re_prediction_is_told_what_the_slate_was_told():
    # The slider sends back the row's own out lists; the absence row must be the slate's.
    state = _season_state()
    for g in range(12):
        state.add_game(99, "2026-27", DAY + timedelta(days=2 * g), [(10, 34.0, "G")])
    rows, names = ROWS + [{"Name": "Player 10", "Pro Team": "DEN"}], {**NAMES, "player10": 10}
    reported = frozenset({"player1", "player9", "player10"})       # a star, a bench player, a new arrival
    defaults, slate = _slate_and_absence(state, reported, rows=rows, names=names)
    for pid in (2, 6, 8):
        sent = frozenset(f"player{n.split()[-1]}" for n in defaults[pid]["out_teammates"] + defaults[pid]["out_unseen"])
        assert _slate_and_absence(state, sent, rows=rows, names=names)[1][pid] == slate[pid]
    # Without the arrival he would be taken as playing, and the row would differ.
    assert _slate_and_absence(state, frozenset({"player1"}), rows=rows, names=names)[1][6] != slate[6]


def test_who_counts_as_out_today_and_on_a_later_day():
    from app.models.injury_models import InjuryBadge
    from app.services import injury_service

    badges = {
        "reported": InjuryBadge(player="Reported", team="Denver Nuggets", status="Out", source="report"),
        "espnout": InjuryBadge(player="Espn Out", team="DEN", status="Out", source="espn"),
        "doubtful": InjuryBadge(player="Doubtful", team="DEN", status="Doubtful", source="espn"),
        "questionable": InjuryBadge(player="Questionable", team="Denver Nuggets", status="Questionable", source="report"),
    }
    with patch.object(injury_service, "today_et", return_value=DAY):
        assert injury_service.counted_out(DAY, badges) == {"reported", "espnout", "doubtful"}
        # ESPN's status is today's: for a later game it holds until the day ESPN expects him back.
        later = DAY + timedelta(days=4)
        assert injury_service.counted_out(later, badges) == {"reported"}
        returns = {"espnout": later + timedelta(days=1), "doubtful": later, "questionable": later + timedelta(days=9)}
        assert injury_service.counted_out(later, badges, returns) == {"reported", "espnout"}


def test_return_dates_are_read_from_espns_injury_list():
    from app.services import injury_service

    payload = {"injuries": [{"injuries": [
        {"athlete": {"displayName": "Jimmy Butler III"}, "status": "Out", "details": {"returnDate": "2027-01-10"}},
        {"athlete": {"displayName": "No Date"}, "status": "Out", "details": {}},
        {"athlete": {"displayName": "Bad Date"}, "status": "Out", "details": {"returnDate": "soon"}},
    ]}, {"injuries": None}]}
    from app.utils.name_matching import normalize_player_name
    assert injury_service.parse_return_dates(payload) == {normalize_player_name("Jimmy Butler III"): date(2027, 1, 10)}


def test_a_player_who_left_the_league_is_not_a_teammate():
    import polars as pl
    from app.services.depth_chart_service import without_inactive

    df = pl.DataFrame({
        "Name": ["On Chart", "Gone Away", "Owned Rookie", "Other Team"],
        "Pro Team": ["DEN", "DEN", "DEN", "LAL"],
        "status": ["FREEAGENT", "FREEAGENT", "ONTEAM", "FREEAGENT"],
        "GP": [0, 0, 0, 0],
    })
    assert without_inactive(df, {"DEN": {"onchart"}})["Name"].to_list() == ["On Chart", "Owned Rookie", "Other Team"]
    assert without_inactive(df, {"DEN": set()}).height == 4   # a failed chart fetch hides nobody


@pytest.mark.asyncio
async def test_a_later_day_without_espns_return_dates_has_no_out_list(monkeypatch):
    """None, not "nobody is out": the minutes model is at its worst when it
    takes absent players as playing, so the caller falls back to plain 60/40."""
    from datetime import timedelta

    from app.services import injury_service

    monkeypatch.setattr(injury_service, "espn_return_dates", AsyncMock(return_value=None))
    today = injury_service.today_et()
    assert await injury_service.counted_out_on(today + timedelta(days=2), {}) is None
    assert await injury_service.counted_out_on(today, {}) == frozenset()


@pytest.mark.asyncio
async def test_a_failed_read_of_espns_return_dates_is_not_repeated_right_away(monkeypatch):
    from app.services import injury_service
    from model_stats_inference.espn import site_host

    monkeypatch.setattr(injury_service, "_return_dates", None)
    monkeypatch.setattr(injury_service, "_return_dates_failed_at", None)
    get = AsyncMock(side_effect=httpx.ConnectError("down"))
    monkeypatch.setattr(site_host, "get", get)

    assert await injury_service.espn_return_dates() is None
    assert await injury_service.espn_return_dates() is None
    assert get.await_count == 1


def test_a_played_night_tells_the_stat_models_who_really_sat():
    # The nightly evaluation: whoever was on this team this season and has no line sat.
    state = _season_state()
    state.add_game(99, "2026-27", DAY, [(50, 30.0, "G")])          # another team's player: not out here
    lines = [(DEN, pid) for pid, _, _ in ROSTER if pid != 1]
    told = absence_of_played_night(state, lines, DAY + timedelta(days=30), "2026-27")
    night = state.night(DEN, [pid for _, pid in lines], [1], DAY + timedelta(days=30), True, "2026-27")
    assert set(told) == {pid for _, pid in lines}
    assert told[6] == dict(zip(ABSENCE_FEATURES, night.absence[night.player_ids.index(6)].tolist()))
    assert told[6]["OUT_N"] == 1.0
    # A new season: last season's absentee is not counted as sitting.
    assert absence_of_played_night(state, lines, DAY + timedelta(days=300), "2027-28")[6]["OUT_N"] == 0.0


def test_his_last_games_are_read_with_how_they_went():
    # Five games: a blowout win in which he sat early, three close ones, then an overtime.
    state = MinutesState()
    games = [(20.0, 30.0, 240.0), (34.0, 4.0, 240.0), (36.0, -6.0, 240.0), (35.0, 10.0, 240.0), (42.0, 2.0, 265.0)]
    for g, (mine, margin, team_minutes) in enumerate(games):
        state.add_game(TEAM, "2026-27", DAY + timedelta(days=2 * g), [(STAR, mine, "G"), (OTHER, team_minutes - mine, "F")], margin)
    row = _row(state.night(TEAM, [STAR, OTHER], [], DAY + timedelta(days=10), True, "2026-27"), STAR)
    assert (row["L1_AMARGIN"], row["OT_L1"], row["BLOW5"]) == (2.0, 1.0, 0.2)
    assert row["CLOSE5"] == row["CLOSE10"] == (34.0 + 36.0 + 35.0 + 42.0) / 4      # the blowout is left out
    assert row["MARGIN5"] == 8.0
    assert (row["AVG30"], row["MAX30"]) == (33.4, 42.0)


def test_a_game_with_no_margin_on_record_is_neither_close_nor_a_blowout():
    row = _row(_night(_state(), [STAR, STARTER, BENCH, OTHER], []), STAR)
    for name in ("L1_AMARGIN", "CLOSE5", "CLOSE10", "MARGIN5"):
        assert row[name] != row[name]
    assert (row["BLOW5"], row["OT_L1"]) == (0.0, 0.0)


def test_a_centre_is_told_apart_when_a_centre_is_out():
    state = MinutesState()
    for g in range(6):
        state.add_game(TEAM, "2026-27", DAY + timedelta(days=2 * g), [(1, 32.0, "C"), (2, 14.0, "C"), (3, 30.0, "G"), (4, 20.0, "PG")])
    night = state.night(TEAM, [2, 3, 4], [1], DAY + timedelta(days=12), True, "2026-27")
    backup, guard = _row(night, 2), _row(night, 3)
    assert (backup["IS_C"], backup["IS_G"], guard["IS_C"], guard["IS_G"]) == (1.0, 0.0, 0.0, 1.0)
    assert (backup["C_OUT_POS"], backup["C_D_OUT_POS"]) == (32.0, 32.0)
    assert (guard["C_OUT_POS"], guard["C_D_OUT_POS"], guard["C_D_AVAIL_POS"]) == (0.0, 0.0, 0.0)
    back = _row(state.night(TEAM, [1, 2, 3, 4], [], DAY + timedelta(days=12), True, "2026-27"), 2)
    assert (back["C_OUT_POS"], back["C_D_AVAIL_POS"]) == (0.0, 0.0)


def test_the_database_rows_are_replayed_with_or_without_stats_and_margin():
    day = DAY
    plain, full = MinutesState(), MinutesState()
    replay(plain, [(day, TEAM, "2026-27", [STAR], [30.0], ["G"])])
    replay(full, [(day, TEAM, "2026-27", [STAR], [30.0], ["G"], [20], [15], [5], [4], [6], [3], -12)])
    replay(full, [(day + timedelta(days=2), TEAM, "2026-27", [STAR], [32.0], ["G"], [20], [15], [5], [4], [6], [3], None)])
    assert list(plain.players[STAR].minutes) == [30.0] and plain.players[STAR].margins[0] != plain.players[STAR].margins[0]
    assert full.players[STAR].margins[0] == -12.0 and full.players[STAR].margins[1] != full.players[STAR].margins[1]
    assert len(full.players[STAR].stats) == 2


def test_a_short_replay_gives_the_features_of_a_full_one():
    # The server replays about 400 days and training every season: a player with few
    # games lately must come out the same, so nothing older than a year is read.
    night = DAY + timedelta(days=700)
    games = [(DAY + timedelta(days=d), 40.0) for d in range(0, 40, 2)] + [(night - timedelta(days=d), 20.0) for d in range(30, 0, -2)]
    full, short = MinutesState(), MinutesState()
    for day, minutes in games:
        season = "2025-26" if day < DAY + timedelta(days=300) else "2026-27"
        full.add_game(TEAM, season, day, [(STAR, minutes, "G")], 3.0)
        if day >= night - timedelta(days=400):
            short.add_game(TEAM, season, day, [(STAR, minutes, "G")], 3.0)
    a = _row(full.night(TEAM, [STAR], [], night, True, "2026-27"), STAR)
    b = _row(short.night(TEAM, [STAR], [], night, True, "2026-27"), STAR)
    assert (a["AVG30"], a["MAX30"]) == (b["AVG30"], b["MAX30"]) == (20.0, 20.0)


def test_the_replay_starts_before_last_season():
    assert history_start(date(2026, 12, 28)) == date(2025, 9, 1)     # mid season
    assert history_start(date(2027, 4, 10)) == date(2025, 9, 1)      # its last weeks
    assert history_start(date(2026, 10, 20)) == date(2025, 9, 1)     # opening night
