from datetime import date

from app.config import Settings


def test_season_start_defaults_from_season_id(monkeypatch):
    monkeypatch.delenv("SEASON_START", raising=False)
    s = Settings(SEASON_ID=2027, LEAGUE_ID=1, _env_file=None)
    assert s.season_start == date(2026, 10, 22)


def test_explicit_season_start_wins(monkeypatch):
    monkeypatch.setenv("SEASON_START", "2026-10-20")
    s = Settings(SEASON_ID=2027, LEAGUE_ID=1, _env_file=None)
    assert s.season_start == date(2026, 10, 20)


def test_database_uses_configured_url_by_default(monkeypatch):
    monkeypatch.delenv("DB_ENABLED", raising=False)
    monkeypatch.setenv("DATABASE_URL", "postgresql://db.example/test")
    s = Settings(SEASON_ID=2027, LEAGUE_ID=1, _env_file=None)
    assert s.db_enabled is True
    assert s.active_database_url == s.database_url == "postgresql://db.example/test"


def test_database_can_be_disabled_without_removing_url(monkeypatch):
    monkeypatch.setenv("DB_ENABLED", "false")
    monkeypatch.setenv("DATABASE_URL", "postgresql://db.example/test")
    s = Settings(SEASON_ID=2027, LEAGUE_ID=1, _env_file=None)
    assert s.db_enabled is False
    assert s.database_url == "postgresql://db.example/test"
    assert s.active_database_url is None


def test_staging_guards_default_to_production_behaviour(monkeypatch):
    for name in ("JOBS_ENABLED", "DB_READ_ONLY", "DB_ALLOWED_HOSTS"):
        monkeypatch.delenv(name, raising=False)
    s = Settings(SEASON_ID=2027, LEAGUE_ID=1, _env_file=None)
    assert s.jobs_enabled is True
    assert s.db_read_only is False
    assert s.db_allowed_hosts_list == []


def test_staging_guards_read_from_env(monkeypatch):
    monkeypatch.setenv("JOBS_ENABLED", "false")
    monkeypatch.setenv("DB_READ_ONLY", "true")
    monkeypatch.setenv("DB_ALLOWED_HOSTS", "ep-a.neon.tech, ep-b.neon.tech")
    s = Settings(SEASON_ID=2027, LEAGUE_ID=1, _env_file=None)
    assert s.jobs_enabled is False
    assert s.db_read_only is True
    assert s.db_allowed_hosts_list == ["ep-a.neon.tech", "ep-b.neon.tech"]
