from datetime import date
from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from typing import List, Optional


class Settings(BaseSettings):
    port: int = Field(default=8000, alias="PORT")
    environment: str = Field(default="development", alias="ENVIRONMENT")
    log_level: str = Field(default="INFO", alias="LOG_LEVEL")

    season_id: int = Field(alias="SEASON_ID")
    league_id: int = Field(alias="LEAGUE_ID")
    # Normally replaced at startup by the opener derived from ESPN (main.py);
    # this is only the fallback when that fails. Left unset, it is estimated
    # from SEASON_ID (openers land around Oct 22 of the year the season starts)
    # rather than pinned to one season's date that goes stale the next year.
    season_start: Optional[date] = Field(default=None, alias="SEASON_START")
    # Last regular-season game date. Replaced at startup from the same ESPN
    # schedule as season_start; this fallback is only used when that fails.
    season_end: Optional[date] = Field(default=None, alias="SEASON_END")
    cors_origins: str = Field(default="http://localhost:5173", alias="CORS_ORIGINS")
    database_url: Optional[str] = Field(default=None, alias="DATABASE_URL")
    # Allow PostgreSQL access unless explicitly disabled.
    db_enabled: bool = Field(default=True, alias="DB_ENABLED")
    # Master switch for everything that runs on a timer or warms up in the
    # background at startup (injury poll, estimator, model nightly, NBA players
    # refresh, ADP snapshots, league activity warm-up). Off, none of them start
    # whatever their own flags say; on (the default) the per-job flags decide.
    # Staging turns it off so it never runs jobs against its database.
    jobs_enabled: bool = Field(default=True, alias="JOBS_ENABLED")
    # Every database session opens with default_transaction_read_only=on, so
    # Postgres itself rejects INSERT/UPDATE/DELETE/DDL from any code path; the
    # write methods log the error and carry on. Needs the direct (unpooled)
    # connection string: Neon's pooler refuses the startup parameter.
    db_read_only: bool = Field(default=False, alias="DB_READ_ONLY")
    # Comma-separated hostnames DATABASE_URL may point at; any other host gets
    # no connection at all. Empty (the default) skips the check. Staging lists
    # only its own Neon endpoint so a pasted production URL can't be used.
    db_allowed_hosts: str = Field(default="", alias="DB_ALLOWED_HOSTS")
    injury_scheduler_enabled: bool = Field(default=True, alias="INJURY_SCHEDULER_ENABLED")
    model_nightly_enabled: bool = Field(default=False, alias="MODEL_NIGHTLY_ENABLED")
    nba_players_refresh_enabled: bool = Field(default=False, alias="NBA_PLAYERS_REFRESH_ENABLED")
    # Hourly ADP refresh/snapshots only matter during draft season; off by default
    # so it stays idle between drafts. Turn on ahead of the next season's drafts.
    adp_scheduler_enabled: bool = Field(default=False, alias="ADP_SCHEDULER_ENABLED")
    # When the deployed models need a feature the stored vectors lack, should the
    # nightly rebuild them itself? Detection is always on and costs three queries;
    # the rebuild is what needs memory (~380 MB), so it defaults to OFF and the
    # nightly just logs what to run. Turn on only where the container can afford it.
    model_feature_heal_auto: bool = Field(default=False, alias="MODEL_FEATURE_HEAL_AUTO")
    # Build the league activity view in the background at startup, so the first
    # visitor doesn't wait for one ESPN roster snapshot per day of the season.
    league_activity_warm: bool = Field(default=True, alias="LEAGUE_ACTIVITY_WARM")
    # Refresh the saved ESPN data the pages share shortly before it gets too old
    # to serve, so a visitor after a quiet hour does not wait for ESPN
    # (app/services/keep_warm.py), except while games are on. It never reads the database.
    keep_warm_enabled: bool = Field(default=True, alias="KEEP_WARM_ENABLED")
    # Surprises of the night ("Boom or Bust" tab). Scores are on an N(0,1) scale
    # against the reference season; a player is worth mentioning past these
    # thresholds. Server-side on purpose — the UI only shows what crossed the bar.
    # Kill switch for the nightly scoring step (the tab then keeps its last night).
    surprise_nightly_enabled: bool = Field(default=True, alias="SURPRISE_NIGHTLY_ENABLED")
    # The score is symmetric (equally rare either way at the same |score|); the
    # league set the bust bar a step stricter on purpose (Oct 2026).
    surprise_good_threshold: float = Field(default=2.1, alias="SURPRISE_GOOD_THRESHOLD")
    surprise_bad_threshold: float = Field(default=2.2, alias="SURPRISE_BAD_THRESHOLD")
    surprise_min_minutes: float = Field(default=0.0, alias="SURPRISE_MIN_MINUTES")
    # Trends (Minutes Movers, Usage & Role, Categories): games a player needs this
    # season before he can be listed. Lower it on a staging service early in the
    # season, when nobody has 10 games yet, to see the tabs with real data.
    trends_min_season_gp: int = Field(default=10, ge=1, alias="TRENDS_MIN_SEASON_GP")
    # Live standings (plans/live_data_updates_design.md): tonight's games on
    # top of ESPN's official totals, computed in memory and never stored. Off,
    # every response is exactly as before; the overlay still runs in shadow
    # and logs the morning reconciliation (/health?verbose=1, "live").
    live_standings_enabled: bool = Field(default=False, alias="LIVE_STANDINGS_ENABLED")
    model_config = SettingsConfigDict(
        env_file=".env",             # Loads .env if it exists
        env_file_encoding="utf-8",
        case_sensitive=False
    )
    
    @model_validator(mode="after")
    def _default_season_start(self) -> "Settings":
        if self.season_start is None:
            self.season_start = date(self.season_id - 1, 10, 22)
        if self.season_end is None:
            self.season_end = date(self.season_id, 4, 15)
        return self

    @property
    def cors_origins_list(self) -> List[str]:
        return [origin.strip() for origin in self.cors_origins.split(",")]

    @property
    def active_database_url(self) -> Optional[str]:
        return self.database_url if self.db_enabled else None

    @property
    def db_allowed_hosts_list(self) -> List[str]:
        return [h.strip().lower() for h in self.db_allowed_hosts.split(",") if h.strip()]


settings = Settings()
