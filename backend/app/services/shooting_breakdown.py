"""Pure builders for the Shooting Breakdown card (plans/shot_quality_regression_plan.md).

No DB or network: the service passes in the frames it already caches. Percentages
are 0-100.
"""
from __future__ import annotations

import math
from typing import Any, Optional

import polars as pl

from app.models.trend_models import (
    ShootingBaselineLine,
    ShootingStatLine,
    ShotLayer,
    ShotQualityLine,
    ShotTypeLine,
    ShotZoneLine,
)
from app.services.shooting_luck import luck_sigma, mix_adjusted_fg_baseline, normal_range

ZONE_KEYS = ('rim', 'smr', 'lmr', 'c3', 'ab3')
THREE_ZONES = ('c3', 'ab3')

# ESPN type groups (model_stats_inference.espn.shots.type_group) -> what the card says.
TYPE_LABEL = {
    'dunk': 'Dunk',
    'tip': 'Putback / tip',
    'layup': 'Layup',
    'hook': 'Hook',
    'floater': 'Floater',
    'jump_dribble': 'Off the dribble',
    'jump_moving': 'Catch-and-shoot',
    'jump': 'Catch-and-shoot',
}
OTHER = 'Other'
MIN_TYPE_ATTEMPTS = 6  # a type with fewer shots over both seasons is folded into "Other"
THREE_KINDS = ('Catch-and-shoot', 'Off the dribble')

# Shot-making needs this many ESPN attempts in the season to be shown.
MIN_QUALITY_FGA = 50

# (stat, makes column, attempts column)
_STATS = (('FG%', 'fgm', 'fga'), ('FT%', 'ftm', 'fta'), ('3P%', 'fg3m', 'fg3a'))


def _pct(made: float, att: float) -> Optional[float]:
    return made / att * 100 if att else None


def _int(row: Optional[dict], col: str) -> int:
    if row is None:
        return 0
    v = row.get(col)
    return int(v) if v is not None and not (isinstance(v, float) and math.isnan(v)) else 0


def baseline_line(
    stat: str,
    current: dict,
    prior: Optional[dict],
    baseline_seasons: int,
    min_att_per_season: int,
) -> ShootingBaselineLine:
    """One Baseline choice: the prior %, FG% on this season's mix of 2s and 3s,
    the luck test and the normal range for this season's attempts."""
    _, mk, att = next(s for s in _STATS if s[0] == stat)
    p_made, p_att = _int(prior, mk), _int(prior, att)
    plain = _pct(p_made, p_att)
    pct, adjusted = plain, False
    if stat == 'FG%' and plain is not None:
        adj = mix_adjusted_fg_baseline(
            p_made, p_att, _int(prior, 'fg3m'), _int(prior, 'fg3a'), _int(current, 'fga'), _int(current, 'fg3a')
        )
        if adj is not None:
            pct, adjusted = adj, True
    c_made, c_att = _int(current, mk), _int(current, att)
    season_pct = _pct(c_made, c_att)
    sigma = luck_sigma(season_pct, pct, c_att) if pct is not None and season_pct is not None else None
    band = normal_range(pct, c_att) if pct is not None else None
    return ShootingBaselineLine(
        baseline_seasons=baseline_seasons,
        pct=pct,
        plain_pct=plain if adjusted else None,
        adjusted=adjusted,
        attempts=p_att,
        enough=p_att >= min_att_per_season * baseline_seasons,
        sigma=sigma,
        normal_low=band[0] if band else None,
        normal_high=band[1] if band else None,
    )


def stat_lines(
    current: dict,
    priors: dict[int, Optional[dict]],
    specs: dict[str, dict],
) -> list[ShootingStatLine]:
    """FG%, FT%, 3P% with every Baseline choice in `priors` ({2: row, 1: row})."""
    gp = _int(current, 'gp')
    out = []
    for stat, mk, att in _STATS:
        made, attempts = _int(current, mk), _int(current, att)
        spec = specs[stat]
        out.append(ShootingStatLine(
            stat=stat,
            made=made,
            attempts=attempts,
            pct=_pct(made, attempts),
            attempts_per_game=attempts / gp if gp else 0.0,
            min_attempts=spec['current_min_att'],
            baselines=[
                baseline_line(stat, current, prior, n, spec['baseline_min_att_per_season'])
                for n, prior in sorted(priors.items(), reverse=True)
            ],
        ))
    return out


def shot_making(fga: int, fgm: int, fg3m: int, xefg: Optional[float], xefg_var: Optional[float]):
    """(eFG%, shot-making, its luck test) from a player_shot_quality row."""
    if not fga:
        return None, None, None
    efg = (fgm + 0.5 * fg3m) / fga * 100
    if xefg is None:
        return efg, None, None
    sm = efg - xefg
    sig = sm / math.sqrt(xefg_var) if xefg_var and xefg_var > 0 else None
    return efg, sm, sig


def quality_line(season: str, row: Optional[dict]) -> ShotQualityLine:
    if row is None:
        return ShotQualityLine(season=season, attempts=0)
    fga = _int(row, 'fga')
    efg, sm, sig = shot_making(fga, _int(row, 'fgm'), _int(row, 'fg3m'), row.get('xefg'), row.get('xefg_var'))
    enough = fga >= MIN_QUALITY_FGA
    return ShotQualityLine(
        season=season, attempts=fga, efg=efg,
        xefg=row.get('xefg') if enough else None,
        shot_making=sm if enough else None,
        shot_making_sigma=sig if enough else None,
    )


def _counts(df: Optional[pl.DataFrame], season: Optional[str] = None) -> dict[tuple[str, str], list[int]]:
    """{(zone, type_group): [made, attempts]} for one season (or a league frame)."""
    out: dict[tuple[str, str], list[int]] = {}
    if df is None or df.is_empty():
        return out
    for r in df.iter_rows(named=True):
        if season is not None and r['season'] != season:
            continue
        c = out.setdefault((r['zone'], r['type_group']), [0, 0])
        c[0] += int(r['fgm'])
        c[1] += int(r['fga'])
    return out


def _labelled(counts: dict[tuple[str, str], list[int]]) -> dict[tuple[str, str], list[int]]:
    """Same counts keyed by (zone, card label): 'jump' and 'jump_moving' merge."""
    out: dict[tuple[str, str], list[int]] = {}
    for (zone, group), (m, a) in counts.items():
        c = out.setdefault((zone, TYPE_LABEL.get(group, OTHER)), [0, 0])
        c[0] += m
        c[1] += a
    return out


def zone_lines(
    player_counts: pl.DataFrame, seasons: list[str], league_counts: Optional[pl.DataFrame]
) -> list[ShotZoneLine]:
    """Per area: makes and attempts both seasons, the league's FG% there this
    season, and the shot types inside it (types under MIN_TYPE_ATTEMPTS shots
    over both seasons are folded into "Other", listed last)."""
    last = _labelled(_counts(player_counts, seasons[0]))
    now = _labelled(_counts(player_counts, seasons[1]))
    league = _labelled(_counts(league_counts))
    zones = []
    for z in ZONE_KEYS:
        kinds = {k for (zz, k) in (*last, *now) if zz == z}
        rows: list[tuple[str, list[int], list[int], list[int]]] = []  # kind, made, att, league [m, a]
        other = ([0, 0], [0, 0], [0, 0])
        for k in kinds:
            lm, la = last.get((z, k), [0, 0])
            nm, na = now.get((z, k), [0, 0])
            lg = league.get((z, k), [0, 0])
            if la + na >= MIN_TYPE_ATTEMPTS and k != OTHER:
                rows.append((k, [lm, nm], [la, na], lg))
            else:
                for i, v in enumerate((lm, nm)):
                    other[0][i] += v
                for i, v in enumerate((la, na)):
                    other[1][i] += v
                other[2][0] += lg[0]
                other[2][1] += lg[1]
        rows.sort(key=lambda r: (-(r[2][0] + r[2][1]), r[0]))
        if other[1][0] + other[1][1]:
            rows.append((OTHER, *other))
        made = [sum(r[1][i] for r in rows) for i in (0, 1)]
        att = [sum(r[2][i] for r in rows) for i in (0, 1)]
        lg_m = sum(m for (zz, _), (m, _a) in league.items() if zz == z)
        lg_a = sum(a for (zz, _), (_m, a) in league.items() if zz == z)
        zones.append(ShotZoneLine(
            key=z, made=made, attempts=att, league_pct=_pct(lg_m, lg_a),
            types=[ShotTypeLine(kind=k, made=m, attempts=a, league_pct=_pct(*lg)) for k, m, a, lg in rows],
        ))
    return zones


def three_lines(
    player_counts: pl.DataFrame, seasons: list[str], league_counts: Optional[pl.DataFrame]
) -> list[ShotTypeLine]:
    """Threes by type, both 3-point areas together: catch-and-shoot and off the dribble."""
    last = _labelled(_counts(player_counts, seasons[0]))
    now = _labelled(_counts(player_counts, seasons[1]))
    league = _labelled(_counts(league_counts))

    def tot(src: dict, kind: str) -> list[int]:
        return [sum(src.get((z, kind), [0, 0])[i] for z in THREE_ZONES) for i in (0, 1)]

    out = []
    for kind in THREE_KINDS:
        lm, la = tot(last, kind)
        nm, na = tot(now, kind)
        lg = tot(league, kind)
        out.append(ShotTypeLine(kind=kind, made=[lm, nm], attempts=[la, na], league_pct=_pct(*lg)))
    return out


def mix_effect(zones: list[ShotZoneLine]) -> Optional[float]:
    """FG% points of the change that come from which shots he took: this season's
    area mix at last season's FG% in each area, minus last season's FG% (both from
    ESPN shots, so the part is pure mix). None without shots in either season."""
    last_att = sum(z.attempts[0] for z in zones)
    now_att = sum(z.attempts[1] for z in zones)
    if not last_att or not now_att:
        return None
    last_fg = sum(z.made[0] for z in zones) / last_att * 100
    at_last_rates = 0.0
    for z in zones:
        if z.attempts[1]:
            # an area he didn't use last season counts at his overall FG% then
            rate = z.made[0] / z.attempts[0] * 100 if z.attempts[0] else last_fg
            at_last_rates += z.attempts[1] / now_att * rate
    return at_last_rates - last_fg


def shot_layer(
    *,
    seasons: list[str],
    games: list[int],
    player_counts: Optional[pl.DataFrame],
    league_counts: Optional[pl.DataFrame],
    quality_rows: dict[str, Optional[dict[str, Any]]],
    points: Optional[list[tuple[int, int, int, int]]],
    fg_last: Optional[float],
    fg_now: Optional[float],
) -> Optional[ShotLayer]:
    """None when there are no stored shots for him (tables missing or empty)."""
    if player_counts is None or player_counts.is_empty():
        return None
    zones = zone_lines(player_counts, seasons, league_counts)
    return ShotLayer(
        seasons=seasons,
        games=games,
        zones=zones,
        threes=three_lines(player_counts, seasons, league_counts),
        quality=[quality_line(s, quality_rows.get(s)) for s in seasons],
        fg_last=fg_last,
        fg_now=fg_now,
        mix_effect=mix_effect(zones),
        points=[list(p) for p in (points or [])],
    )
