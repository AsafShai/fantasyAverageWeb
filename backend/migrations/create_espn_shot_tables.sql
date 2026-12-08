-- ESPN shot layer for the Shooting Breakdown (plans/shot_quality_regression_plan.md, phase 2).
--
-- Until this file is applied, nothing writes shots: the nightly's shots step and
-- the Shooting Breakdown endpoint see the tables missing, log once, and the card
-- shows the box-score part only.
--
-- fs_player_shots: one row per field-goal attempt, parsed from the ESPN game
--   summary the model nightly already downloads for box scores. Keep this season
--   and last season (the area comparison and the expected-eFG model use both);
--   older seasons can be deleted by hand, their player_shot_quality rows stay.
-- shot_league_cells: league attempts and makes per season, area, points,
--   distance and shot type. A few thousand rows; the card's league % per area
--   and per shot type read it.
-- player_shot_quality: one row per player-season: attempts, makes, expected
--   eFG% and its variance. ~1,000 rows; the board's Shot-making column reads it.
-- Both summary tables are rebuilt by the nightly with INSERT ... SELECT inside
-- the database, so shot rows never leave Neon.

CREATE TABLE IF NOT EXISTS fs_player_shots (
    game_id        TEXT     NOT NULL,             -- ESPN event id (as in fs_player_games)
    play_id        TEXT     NOT NULL,             -- ESPN play id
    season         TEXT     NOT NULL,             -- '2026-27'
    game_date      DATE     NOT NULL,
    espn_player_id BIGINT   NOT NULL,             -- = fs_player_games.player_id
    team_id        SMALLINT NOT NULL,
    period         SMALLINT NOT NULL,
    x              SMALLINT NOT NULL,             -- feet across, 0-50 (ESPN)
    y              SMALLINT NOT NULL,             -- feet from the baseline (ESPN)
    distance       SMALLINT NOT NULL,             -- whole feet, from the play text
    points         SMALLINT NOT NULL,             -- 2 or 3
    made           BOOLEAN  NOT NULL,
    shot_type      TEXT     NOT NULL,             -- ESPN label, e.g. 'Pullup Jump Shot'
    type_group     TEXT     NOT NULL,             -- dunk | tip | layup | hook | floater | jump_dribble | jump_moving | jump
    zone           TEXT     NOT NULL,             -- rim | smr | lmr | c3 | ab3
    assisted       BOOLEAN  NOT NULL,
    PRIMARY KEY (game_id, play_id)
);
CREATE INDEX IF NOT EXISTS idx_fs_player_shots_player ON fs_player_shots (espn_player_id, season);

CREATE TABLE IF NOT EXISTS shot_league_cells (
    season     TEXT     NOT NULL,
    zone       TEXT     NOT NULL,
    points     SMALLINT NOT NULL,
    distance   SMALLINT NOT NULL,
    type_group TEXT     NOT NULL,
    fga        INT      NOT NULL,
    fgm        INT      NOT NULL,
    PRIMARY KEY (season, zone, points, distance, type_group)
);

CREATE TABLE IF NOT EXISTS player_shot_quality (
    season         TEXT   NOT NULL,
    espn_player_id BIGINT NOT NULL,
    fga            INT    NOT NULL,
    fgm            INT    NOT NULL,
    fg3a           INT    NOT NULL,
    fg3m           INT    NOT NULL,
    xefg           REAL,                          -- expected eFG%, league make rate for the same area and distance, his own shots left out
    xefg_var       REAL,                          -- variance of his eFG% if he shot exactly at those rates (%^2), for the luck test
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (season, espn_player_id)
);
