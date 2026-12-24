"""The app's rate limiter, here so route files can use it without importing main."""

from slowapi import Limiter
from slowapi.util import get_remote_address

# No default limits: only routes with a @limiter.limit are limited.
limiter = Limiter(key_func=get_remote_address)


def everyone() -> str:
    """key_func for a limit that all callers share. A caller can fake its IP
    through X-Forwarded-For, so a per-IP limit alone doesn't protect a costly
    route."""
    return "everyone"
