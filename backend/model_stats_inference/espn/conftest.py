import pytest

from . import site_host


@pytest.fixture(autouse=True)
def reset_espn_site_host():
    """A 403 in one test must not send the next test's requests to the mirror."""
    site_host.reset()
    yield
    site_host.reset()
