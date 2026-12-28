"""Default minutes that know which significant teammates are out tonight.

The slider default was 60% of a player's last 5 appearances and 40% of his
season average. That number cannot see tonight: a starter who is out, or one
who comes back. This module corrects it with a small tree model fed by two
families of features, the player's own minutes (averages, spread, trend) and
the significant teammates who are out tonight against what his last games
looked like.

One code path for training and serving. ``MinutesState`` is filled by replaying
box scores in date order (``add_game``); ``night`` then describes one team's
coming game given who plays and who is out. Training calls it before every
historical game, with "out" read from the box score itself (there is no history
of injury reports); serving calls it for tonight with "out" read from the
current injury report. NumPy only: the web process imports nothing else for it.

Only teammates whose own default is SIGNIFICANT minutes or more count. A bench
player's absence is mostly the coach's choice, which no report announces.
Significant is judged by his default from when he last played, however long
ago: a starter out for two months still counts, and still shows as someone who
can be switched back to playing.

A player who comes back after RETURN_GAMES or more team games out is followed
for his next RETURN_MEMORY games: which game it is, how long he was out, his
default before he went out and what he has played since. Without them the
model put him back on his old minutes in his second game back (over by 1.1
minutes a game, 1.7 after ten or more games out; with them 0.0 and 0.3,
measured on 2026-27).

Three small groups were added after looking for the players the model missed
most (measured on 2025-26 and 2026-27, each predicted from earlier seasons;
together -0.5% RMSE, and no group of players worse):
  - a centre's own count of the centre minutes out and back. A backup centre
    got 1.5 minutes too few when the starting centre was out and 2.8 too many
    when he came back; now 0.9 and 1.7 (RMSE -3% and -7% there).
  - how his last games went: his minutes in the close ones, how many were
    blowouts, whether the latest went to overtime. A blowout or an overtime
    moves his minutes for one night and says little about the next.
  - his mean and highest minutes over his last USUAL_GAMES games, none older
    than USUAL_DAYS. Not his career: the server replays last season and this
    one (history_start), and training must see what it sees.
Measured and left out: fouls, games in the last week, how regularly he
plays, his place in the depth chart, and his minutes in earlier games without
the very teammate who is out.

``Night.absence`` is the same report told to the stat models
(ABSENCE_FEATURES, training/absence.py): the minutes the significant teammates
out leave, and what they produce a game.

Memory: the state keeps some hundred and fifty numbers a player and ten small sets a team.
"""

from __future__ import annotations

from collections import deque
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path

import numpy as np

SIGNIFICANT = 15.0      # default minutes from which a teammate counts
WINDOW = 10             # team games looked back, and own appearances kept
RECENT = 5              # the games "his last games" means
SEASON_WEIGHT = 0.4     # the season average's share of the 60/40 default
MIN_GAMES = 10          # games on record before the model speaks for a player (as the stat models)
MAX_MINUTES = 48.0
REST_CAP = 30.0
USUAL_GAMES = 30        # his appearances "his usual minutes" looks back on,
USUAL_DAYS = 365        # none older than this: the server replays from last season on (history_start)
CLOSE = 15.0            # a game decided by fewer points says what he plays when it matters
BLOWOUT = 20.0          # a game decided by this many or more
OVERTIME_FROM = 246.0   # a team's minutes above which the game went to overtime (240 in regulation)
RETURN_GAMES = 3        # team games missed in a row from which his next game is a return
RETURN_MEMORY = 8       # his games after a return that still count as coming back
MODEL_PATH = Path(__file__).resolve().parents[1] / "models" / "minutes" / "MIN.trees.npz"

PLAYER_FEATURES = [
    "BASE", "L1", "L3", "L5", "L10", "SD10", "MAX5", "MIN5", "SEASON_AVG", "SEASON_G", "TEAM_AVG", "TEAM_G",
    "REST", "HOME", "MISSED", "TG_NO",
    "RET_NO", "RET_ABS", "PRE_GAP", "RET_GAP",
    "TR_L1_L5", "TR_L3_L10", "TR_L5_SEASON", "TR_L3_TEAM", "SLOPE10", "EWM3",
    # What his last games were like: a blowout or an overtime moves his minutes for one night.
    "L1_AMARGIN", "CLOSE5", "CLOSE10", "BLOW5", "MARGIN5", "OT_L1",
    # His usual minutes over a longer stretch, and his position.
    "AVG30", "MAX30",
    "IS_C", "IS_G",
]
REPORT_FEATURES = [
    "OUT_SUM", "OUT_POS", "NEW_OUT_SUM", "RET_OTH", "AVAIL_OTH", "AVAIL_POS_OTH",
    "OUT_SUM_L5", "OUT_POS_L5", "AVAIL_OTH_L5", "AVAIL_POS_OTH_L5",
    "D_OUT_SUM", "D_OUT_POS", "D_AVAIL_OTH", "D_AVAIL_POS_OTH",
    # The same for a centre alone: his position is filled by the next centre more than any other.
    "C_OUT_POS", "C_D_OUT_POS", "C_D_AVAIL_POS",
]
FEATURES = [*PLAYER_FEATURES, *REPORT_FEATURES]
# What the stat models are told about tonight's absences (training/absence.py):
# the minutes the significant teammates out leave, and what they produce a game.
VACATED_STATS = ["PTS", "FGA", "AST", "REB", "FG3A", "FTA"]
ABSENCE_FEATURES = [
    "OUT_MIN", "OUT_MIN_POS", "OUT_N", "D_OUT_MIN",
    *[f"VAC_{s}" for s in VACATED_STATS], *[f"DVAC_{s}" for s in VACATED_STATS],
]
_IDX = {name: i for i, name in enumerate(FEATURES)}
_EWM = 0.5 ** (np.arange(WINDOW - 1, -1, -1) / 3.0)   # halflife of 3 games, newest last


def position_group(position: str) -> str:
    """G, F or C: the last letter of ESPN's position (PG, SF, C...)."""
    return position.strip()[-1:].upper()


@dataclass(slots=True)
class _Player:
    minutes: deque = field(default_factory=lambda: deque(maxlen=WINDOW))  # newest last
    margins: deque = field(default_factory=lambda: deque(maxlen=WINDOW))  # his team's margin in those games, NaN when unknown
    usual: deque = field(default_factory=lambda: deque(maxlen=USUAL_GAMES))  # (date, minutes) of his last USUAL_GAMES
    overtime: bool = False                                                # his latest game went to overtime
    last_date: date | None = None
    season: str = ""
    season_sum: float = 0.0
    season_n: int = 0
    team_id: int = -1
    team_sum: float = 0.0
    team_n: int = 0
    position: str = ""
    games: int = 0          # appearances replayed: the model is trained on MIN_GAMES or more
    stats: deque = field(default_factory=lambda: deque(maxlen=WINDOW))   # his VACATED_STATS lines, newest last
    # Coming back from an absence: minutes rise over several games, not at once.
    last_team_game: int = 0     # the team's game number (this season) of his latest game
    ret_no: int = 0             # his games since the return, 0 when not coming back
    ret_abs: float = 0.0        # team games he missed before it
    pre_base: float = 0.0       # his 60/40 default when he went out
    ret_sum: float = 0.0        # minutes played since the return

    def returning(self, same_team: bool, season: str, team_games: int) -> tuple[int, float, float, float]:
        """His next game, the team's ``team_games`` + 1 of ``season``: (games since
        the return counting it, team games missed, default before the absence,
        minutes since the return). The first is 0 when he is not coming back."""
        if not same_team or not self.games:
            return 0, 0.0, 0.0, 0.0
        if self.season != season:            # he missed the season's start, or did not
            missed, no = team_games, 0
        else:
            missed, no = team_games - self.last_team_game, self.ret_no
        if missed >= RETURN_GAMES:
            return 1, float(missed), self.default(), 0.0
        if no:
            no = no + 1 if no < RETURN_MEMORY else 0
        return no, self.ret_abs, self.pre_base, self.ret_sum

    def default(self) -> float:
        """The 60/40 default after his latest game."""
        if not self.minutes:
            return float("nan")
        last5 = list(self.minutes)[-RECENT:]
        return (1 - SEASON_WEIGHT) * (sum(last5) / len(last5)) + SEASON_WEIGHT * (self.season_sum / self.season_n)


@dataclass(slots=True)
class _Team:
    season: str = ""
    games: int = 0
    recent: deque = field(default_factory=lambda: deque(maxlen=WINDOW))  # who played, newest last
    members: set = field(default_factory=set)                            # players whose latest game was for it


@dataclass(slots=True)
class Night:
    """One team's coming game: a feature row per player expected to play, and
    the significant teammates behind the report features."""
    player_ids: list[int]
    features: np.ndarray            # (players, len(FEATURES))
    absence: np.ndarray             # (players, len(ABSENCE_FEATURES)), for the stat models
    out: dict[int, float]           # significant teammate counted out -> his default minutes
    significant: dict[int, float]   # significant teammate expected to play -> his default minutes


class MinutesState:
    def __init__(self) -> None:
        self.players: dict[int, _Player] = {}
        self.teams: dict[int, _Team] = {}

    def add_game(self, team_id: int, season: str, game_date: date, lines: list[tuple], margin: float | None = None) -> None:
        """One team's box score: (player_id, minutes, position) of whoever played,
        and optionally his VACATED_STATS line as a fourth item. ``margin`` is
        the team's points less the opponent's, None when not known."""
        played = [(pid, float(m), pos, *rest) for pid, m, pos, *rest in lines if m is not None and m > 0]
        if not played:
            return
        margin = float("nan") if margin is None else float(margin)
        overtime = sum(line[1] for line in played) > OVERTIME_FROM
        team = self.teams.setdefault(team_id, _Team())
        if team.season != season:
            team.season, team.games = season, 0
        team.games += 1
        team.recent.append(frozenset(line[0] for line in played))
        for pid, m, pos, *rest in played:
            p = self.players.setdefault(pid, _Player())
            p.ret_no, p.ret_abs, p.pre_base, p.ret_sum = p.returning(p.team_id == team_id, season, team.games - 1)
            if p.ret_no:
                p.ret_sum += m
            p.last_team_game = team.games
            if p.season != season:
                p.season, p.season_sum, p.season_n = season, 0.0, 0
                p.team_sum, p.team_n = 0.0, 0
            if p.team_id != team_id:
                if p.team_id in self.teams:
                    self.teams[p.team_id].members.discard(pid)
                p.team_id, p.team_sum, p.team_n = team_id, 0.0, 0
                team.members.add(pid)
            p.minutes.append(m)
            p.margins.append(margin)
            p.usual.append((game_date, m))
            p.overtime = overtime
            p.season_sum += m
            p.season_n += 1
            p.team_sum += m
            p.team_n += 1
            p.last_date = game_date
            p.games += 1
            if rest:
                p.stats.append(np.nan_to_num(np.asarray(rest[0], dtype=np.float64)))
            if pos:
                p.position = position_group(pos)

    def games(self, player_id: int) -> int:
        """His appearances on record (0 when unknown)."""
        p = self.players.get(player_id)
        return p.games if p is not None else 0

    def default(self, player_id: int) -> float:
        """His 60/40 default minutes, whichever team his games were for (NaN when unknown)."""
        p = self.players.get(player_id)
        return p.default() if p is not None else float("nan")


    def members(self, team_id: int) -> set[int]:
        """Players whose latest game on record was for this team."""
        team = self.teams.get(team_id)
        return set(team.members) if team is not None else set()

    def night(
        self, team_id: int, playing: list[int], out: list[int], game_date: date, is_home: bool, season: str,
    ) -> Night:
        """Features for ``playing`` (players without a game on record are dropped).
        ``out`` are teammates said not to play; only the significant ones whose
        latest game was for this team count. ``season`` is the coming game's,
        so a team's game count starts again on opening night."""
        team = self.teams.get(team_id) or _Team()
        recent = list(team.recent)
        team_games = team.games if season == team.season else 0
        ids = [pid for pid in dict.fromkeys(playing) if pid in self.players]
        absent = [
            pid for pid in dict.fromkeys(out)
            if pid not in ids and pid in self.players and self.players[pid].team_id == team_id
        ]
        members = ids + absent
        n, n_play = len(members), len(ids)
        default = np.array([self.players[pid].default() for pid in members], dtype=np.float64)
        weight = np.where(default >= SIGNIFICANT, default, 0.0)
        pos = np.array([self.players[pid].position for pid in members], dtype="U1")
        plays = np.arange(n) < n_play
        # was[m, j]: member m played the team's j-th most recent game (0 = the latest).
        was = np.zeros((n, len(recent)), dtype=bool)
        for j, game in enumerate(reversed(recent)):
            was[:, j] = [pid in game for pid in members]

        X = np.full((n_play, len(FEATURES)), np.nan)
        same_pos = pos[:, None] == pos[None, :]                     # [i, m]
        w_pos = np.where(same_pos, weight[None, :], 0.0)            # [i, m]
        own = weight[:n_play]
        # Tonight.
        gone = ~plays
        X[:, _IDX["OUT_SUM"]] = weight[gone].sum()
        X[:, _IDX["OUT_POS"]] = w_pos[:n_play][:, gone].sum(axis=1)
        X[:, _IDX["AVAIL_OTH"]] = weight[plays].sum() - own
        X[:, _IDX["AVAIL_POS_OTH"]] = w_pos[:n_play][:, plays].sum(axis=1) - own
        if recent:
            latest = was[:, 0]
            X[:, _IDX["NEW_OUT_SUM"]] = weight[gone & latest].sum()
            X[:, _IDX["RET_OTH"]] = weight[plays & ~latest].sum() - np.where(latest[:n_play], 0.0, own)
            # The same sums in each recent game, then his last RECENT of them.
            out_j = weight @ ~was                                   # [j]
            avail_j = weight @ was
            out_pos_j = w_pos[:n_play] @ ~was                       # [i, j]
            avail_pos_j = w_pos[:n_play] @ was
            for i in range(n_play):
                mine = np.nonzero(was[i])[0][:RECENT]
                if mine.size == 0:
                    continue
                X[i, _IDX["OUT_SUM_L5"]] = out_j[mine].mean()
                X[i, _IDX["OUT_POS_L5"]] = out_pos_j[i, mine].mean()
                X[i, _IDX["AVAIL_OTH_L5"]] = avail_j[mine].mean() - own[i]
                X[i, _IDX["AVAIL_POS_OTH_L5"]] = avail_pos_j[i, mine].mean() - own[i]
        for name in ("OUT_SUM", "OUT_POS", "AVAIL_OTH", "AVAIL_POS_OTH"):
            X[:, _IDX[f"D_{name}"]] = X[:, _IDX[name]] - X[:, _IDX[f"{name}_L5"]]
        centre = (pos[:n_play] == "C").astype(np.float64)
        X[:, _IDX["C_OUT_POS"]] = centre * X[:, _IDX["OUT_POS"]]
        X[:, _IDX["C_D_OUT_POS"]] = centre * X[:, _IDX["D_OUT_POS"]]
        X[:, _IDX["C_D_AVAIL_POS"]] = centre * X[:, _IDX["D_AVAIL_POS_OTH"]]

        # For the stat models: what the significant teammates out produce a game,
        # and how that differs from his last games.
        k = len(VACATED_STATS)
        produce = np.zeros((n, k))
        for m, pid in enumerate(members):
            if weight[m] and self.players[pid].stats:
                produce[m] = np.mean(self.players[pid].stats, axis=0)
        A = np.full((n_play, len(ABSENCE_FEATURES)), np.nan)
        A[:, 0] = X[:, _IDX["OUT_SUM"]]
        A[:, 1] = X[:, _IDX["OUT_POS"]]
        A[:, 2] = np.count_nonzero(weight[gone])
        A[:, 3] = X[:, _IDX["D_OUT_SUM"]]
        A[:, 4:4 + k] = produce[gone].sum(axis=0)
        if recent:
            vacated_j = produce.T @ ~was                            # [stat, j]
            for i in range(n_play):
                mine = np.nonzero(was[i])[0][:RECENT]
                if mine.size:
                    A[i, 4 + k:] = A[i, 4:4 + k] - vacated_j[:, mine].mean(axis=1)

        for i, pid in enumerate(ids):
            p = self.players[pid]
            played_here = np.nonzero(was[i])[0]
            if played_here.size:
                missed = float(played_here[0])
            else:
                missed = float(WINDOW) if p.team_id == team_id and recent else float("nan")
            self._own(X[i], p, team_id, game_date, is_home, missed, team_games, season)

        sig = default >= SIGNIFICANT
        return Night(
            player_ids=ids,
            features=X,
            absence=A,
            out={members[k]: float(default[k]) for k in range(n_play, n) if sig[k]},
            significant={members[k]: float(default[k]) for k in range(n_play) if sig[k]},
        )

    @staticmethod
    def _own(
        row: np.ndarray, p: _Player, team_id: int, game_date: date, is_home: bool, missed: float, team_games: int, season: str,
    ) -> None:
        m = np.array(p.minutes, dtype=np.float64)
        mean = lambda k: float(m[-k:].mean())  # noqa: E731
        l1, l3, l5, l10 = float(m[-1]), mean(3), mean(5), mean(10)
        season_avg = p.season_sum / p.season_n
        here = p.team_id == team_id
        base = (1 - SEASON_WEIGHT) * l5 + SEASON_WEIGHT * season_avg
        ret_no, ret_abs, pre_base, ret_sum = p.returning(here, season, team_games)
        nan = float("nan")
        team_avg = p.team_sum / p.team_n if here and p.team_n else float("nan")
        margin = np.array(p.margins, dtype=np.float64)
        decided_by = np.abs(margin)
        last5, decided5 = m[-RECENT:], decided_by[-RECENT:]
        close5, close10 = last5[decided5 < CLOSE], m[decided_by < CLOSE]
        known5 = margin[-RECENT:][~np.isnan(margin[-RECENT:])]
        usual = np.array([x for day, x in p.usual if (game_date - day).days <= USUAL_DAYS], dtype=np.float64)
        values = {
            "BASE": base,
            "L1": l1, "L3": l3, "L5": l5, "L10": l10,
            "SD10": float(m.std(ddof=1)) if m.size > 1 else float("nan"),
            "MAX5": float(m[-RECENT:].max()), "MIN5": float(m[-RECENT:].min()),
            "SEASON_AVG": season_avg, "SEASON_G": float(p.season_n),
            "TEAM_AVG": team_avg, "TEAM_G": float(p.team_n if here else 0),
            "REST": min(max(float((game_date - p.last_date).days), 0.0), REST_CAP),
            "HOME": float(is_home), "MISSED": missed, "TG_NO": float(team_games),
            # Coming back: which game since, how long he was out, how far his default has
            # dropped from before, and how far below that level he has played since.
            "RET_NO": float(ret_no) if ret_no else nan, "RET_ABS": ret_abs if ret_no else nan,
            "PRE_GAP": pre_base - base if ret_no else nan,
            "RET_GAP": ret_sum / (ret_no - 1) - pre_base if ret_no > 1 else nan,
            "TR_L1_L5": l1 - l5, "TR_L3_L10": l3 - l10, "TR_L5_SEASON": l5 - season_avg, "TR_L3_TEAM": l3 - team_avg,
            "SLOPE10": float(np.polyfit(np.arange(m.size), m, 1)[0]) if m.size >= 4 else float("nan"),
            "EWM3": float((m * _EWM[-m.size:]).sum() / _EWM[-m.size:].sum()),
            # His minutes in the close games among his last, how many were blowouts, and
            # whether the latest was one or went to overtime.
            "L1_AMARGIN": float(decided_by[-1]),
            "CLOSE5": float(close5.mean()) if close5.size else nan,
            "CLOSE10": float(close10.mean()) if close10.size else nan,
            "BLOW5": float((decided5 >= BLOWOUT).mean()),
            "MARGIN5": float(known5.mean()) if known5.size else nan,
            "OT_L1": float(p.overtime),
            "AVG30": float(usual.mean()) if usual.size else nan, "MAX30": float(usual.max()) if usual.size else nan,
            "IS_C": float(p.position == "C"), "IS_G": float(p.position == "G"),
        }
        for name, v in values.items():
            row[_IDX[name]] = v


def history_start(day: date) -> date:
    """The first day of box scores to replay for a game on ``day``: the summer
    before last season. A player who has not played yet this season stands on
    last season's average, so the whole of it is needed: a window that cuts
    its first games moves his default, and with it whether he counts as
    significant for his teammates."""
    season_year = day.year if day.month >= 9 else day.year - 1
    return date(season_year - 1, 9, 1)


def replay(state: MinutesState, games: list[tuple]) -> None:
    """Add the database's box scores (db_service.get_minutes_games) to ``state``:
    rows of (game date, team id, season, player ids, minutes, positions, then
    one list a stat of VACATED_STATS, then the team's margin)."""
    for game_date, team_id, season, players, mins, positions, *rest in games:
        margin = rest.pop() if rest and not isinstance(rest[-1], (list, tuple)) else None
        lines = zip(players, mins, positions, zip(*rest, strict=True)) if rest else zip(players, mins, positions)
        state.add_game(int(team_id), season, game_date, list(lines), margin)


def absence_of_played_night(
    state: MinutesState, lines: list[tuple[int, int]], game_date: date, season: str,
) -> dict[int, dict[str, float]]:
    """player id -> his ABSENCE_FEATURES in a game already played, from who
    really sat. ``lines`` are its (team id, player id) and ``state`` must hold
    earlier games only. Out is who training takes as out at the end of its
    data (train_minutes._still_here): a teammate whose latest game was for
    this team, this season, and who has no line tonight."""
    teams: dict[int, list[int]] = {}
    for team_id, player_id in lines:
        teams.setdefault(int(team_id), []).append(int(player_id))
    told: dict[int, dict[str, float]] = {}
    for team_id, playing in teams.items():
        sat = [pid for pid in state.members(team_id) - set(playing) if state.players[pid].season == season]
        night = state.night(team_id, playing, sat, game_date, True, season)
        for pid, row in zip(night.player_ids, night.absence):
            told[pid] = dict(zip(ABSENCE_FEATURES, row.tolist()))
    return told


class MinutesModel:
    """The compiled trees: they predict the correction to the 60/40 default."""

    def __init__(self, compiled) -> None:
        if list(compiled.features) != FEATURES:
            raise ValueError("the minutes model was trained on other features: retrain it")
        self._compiled = compiled

    @classmethod
    def load(cls, path: Path = MODEL_PATH) -> "MinutesModel":
        from .compiled_model import CompiledModel
        return cls(CompiledModel.load(path))

    def predict(self, features: np.ndarray) -> np.ndarray:
        if features.shape[0] == 0:
            return np.zeros(0)
        return np.clip(features[:, _IDX["BASE"]] + self._compiled.raw_predict(features), 0.0, MAX_MINUTES)
