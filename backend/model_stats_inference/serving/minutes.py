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

Memory: the state keeps ten numbers a player and ten small sets a team.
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
MODEL_PATH = Path(__file__).resolve().parents[1] / "models" / "minutes" / "MIN.trees.npz"

PLAYER_FEATURES = [
    "BASE", "L1", "L3", "L5", "L10", "SD10", "MAX5", "MIN5", "SEASON_AVG", "SEASON_G", "TEAM_AVG", "TEAM_G",
    "REST", "HOME", "MISSED", "TG_NO",
    "TR_L1_L5", "TR_L3_L10", "TR_L5_SEASON", "TR_L3_TEAM", "SLOPE10", "EWM3",
]
REPORT_FEATURES = [
    "OUT_SUM", "OUT_POS", "NEW_OUT_SUM", "RET_OTH", "AVAIL_OTH", "AVAIL_POS_OTH",
    "OUT_SUM_L5", "OUT_POS_L5", "AVAIL_OTH_L5", "AVAIL_POS_OTH_L5",
    "D_OUT_SUM", "D_OUT_POS", "D_AVAIL_OTH", "D_AVAIL_POS_OTH",
]
FEATURES = [*PLAYER_FEATURES, *REPORT_FEATURES]
_IDX = {name: i for i, name in enumerate(FEATURES)}
_EWM = 0.5 ** (np.arange(WINDOW - 1, -1, -1) / 3.0)   # halflife of 3 games, newest last


def position_group(position: str) -> str:
    """G, F or C: the last letter of ESPN's position (PG, SF, C...)."""
    return position.strip()[-1:].upper()


@dataclass(slots=True)
class _Player:
    minutes: deque = field(default_factory=lambda: deque(maxlen=WINDOW))  # newest last
    last_date: date | None = None
    season: str = ""
    season_sum: float = 0.0
    season_n: int = 0
    team_id: int = -1
    team_sum: float = 0.0
    team_n: int = 0
    position: str = ""
    games: int = 0          # appearances replayed: the model is trained on MIN_GAMES or more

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
    out: dict[int, float]           # significant teammate counted out -> his default minutes
    significant: dict[int, float]   # significant teammate expected to play -> his default minutes


class MinutesState:
    def __init__(self) -> None:
        self.players: dict[int, _Player] = {}
        self.teams: dict[int, _Team] = {}

    def add_game(self, team_id: int, season: str, game_date: date, lines: list[tuple[int, float, str]]) -> None:
        """One team's box score: (player_id, minutes, position) of whoever played."""
        played = [(pid, float(m), pos) for pid, m, pos in lines if m is not None and m > 0]
        if not played:
            return
        team = self.teams.setdefault(team_id, _Team())
        if team.season != season:
            team.season, team.games = season, 0
        team.games += 1
        team.recent.append(frozenset(pid for pid, _, _ in played))
        for pid, m, pos in played:
            p = self.players.setdefault(pid, _Player())
            if p.season != season:
                p.season, p.season_sum, p.season_n = season, 0.0, 0
                p.team_sum, p.team_n = 0.0, 0
            if p.team_id != team_id:
                if p.team_id in self.teams:
                    self.teams[p.team_id].members.discard(pid)
                p.team_id, p.team_sum, p.team_n = team_id, 0.0, 0
                team.members.add(pid)
            p.minutes.append(m)
            p.season_sum += m
            p.season_n += 1
            p.team_sum += m
            p.team_n += 1
            p.last_date = game_date
            p.games += 1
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

    def last_played(self, player_id: int) -> date | None:
        """The date of his latest game on record."""
        p = self.players.get(player_id)
        return p.last_date if p is not None else None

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

        for i, pid in enumerate(ids):
            p = self.players[pid]
            played_here = np.nonzero(was[i])[0]
            if played_here.size:
                missed = float(played_here[0])
            else:
                missed = float(WINDOW) if p.team_id == team_id and recent else float("nan")
            self._own(X[i], p, team_id, game_date, is_home, missed, team_games)

        sig = default >= SIGNIFICANT
        return Night(
            player_ids=ids,
            features=X,
            out={members[k]: float(default[k]) for k in range(n_play, n) if sig[k]},
            significant={members[k]: float(default[k]) for k in range(n_play) if sig[k]},
        )

    @staticmethod
    def _own(row: np.ndarray, p: _Player, team_id: int, game_date: date, is_home: bool, missed: float, team_games: int) -> None:
        m = np.array(p.minutes, dtype=np.float64)
        mean = lambda k: float(m[-k:].mean())  # noqa: E731
        l1, l3, l5, l10 = float(m[-1]), mean(3), mean(5), mean(10)
        season_avg = p.season_sum / p.season_n
        here = p.team_id == team_id
        team_avg = p.team_sum / p.team_n if here and p.team_n else float("nan")
        values = {
            "BASE": (1 - SEASON_WEIGHT) * l5 + SEASON_WEIGHT * season_avg,
            "L1": l1, "L3": l3, "L5": l5, "L10": l10,
            "SD10": float(m.std(ddof=1)) if m.size > 1 else float("nan"),
            "MAX5": float(m[-RECENT:].max()), "MIN5": float(m[-RECENT:].min()),
            "SEASON_AVG": season_avg, "SEASON_G": float(p.season_n),
            "TEAM_AVG": team_avg, "TEAM_G": float(p.team_n if here else 0),
            "REST": min(max(float((game_date - p.last_date).days), 0.0), REST_CAP),
            "HOME": float(is_home), "MISSED": missed, "TG_NO": float(team_games),
            "TR_L1_L5": l1 - l5, "TR_L3_L10": l3 - l10, "TR_L5_SEASON": l5 - season_avg, "TR_L3_TEAM": l3 - team_avg,
            "SLOPE10": float(np.polyfit(np.arange(m.size), m, 1)[0]) if m.size >= 4 else float("nan"),
            "EWM3": float((m * _EWM[-m.size:]).sum() / _EWM[-m.size:].sum()),
        }
        for name, v in values.items():
            row[_IDX[name]] = v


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
