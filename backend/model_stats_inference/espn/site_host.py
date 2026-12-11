"""ESPN's public NBA site API answers on two hosts with the same responses:
site.api.espn.com, which every caller names, and site.web.api.espn.com.

ESPN's edge can refuse one server's address on the first host while still
serving it on the second: in Dec 2026 staging got 403 on every scoreboard and
box score from site.api.espn.com, while site.web.api.espn.com answered it
with byte-identical payloads. So a 403 from the first host is asked again on
the second, and for a while after that every request goes straight there.
Any other status, and any error, is the caller's to handle as before.
"""

from __future__ import annotations

import logging
import time
from urllib.parse import urlsplit, urlunsplit

import httpx

logger = logging.getLogger(__name__)

PRIMARY_HOST = "site.api.espn.com"
MIRROR_HOST = "site.web.api.espn.com"
# After a 403, the mirror serves this long before the first host is tried again.
MIRROR_HOLD_S = 30 * 60

_mirror_until = 0.0


def reset() -> None:
    """Back to the first host (tests)."""
    global _mirror_until
    _mirror_until = 0.0


def mirror_active() -> bool:
    return time.monotonic() < _mirror_until


def _on_primary(url: str) -> bool:
    return urlsplit(url).hostname == PRIMARY_HOST


def _on_mirror(url: str) -> str:
    return urlunsplit(urlsplit(url)._replace(netloc=MIRROR_HOST))


def preferred_url(url: str) -> str:
    """The URL to ask first: the mirror while a recent 403 holds, else as given."""
    return _on_mirror(url) if _on_primary(url) and mirror_active() else url


def _refused(asked: str, response: httpx.Response) -> bool:
    return _on_primary(asked) and getattr(response, "status_code", None) == 403


def _switch_to_mirror(url: str) -> str:
    global _mirror_until
    if not mirror_active():
        logger.warning(
            f"ESPN {PRIMARY_HOST} refused this server (403): asking {MIRROR_HOST} "
            f"for the next {MIRROR_HOLD_S // 60} min"
        )
    _mirror_until = time.monotonic() + MIRROR_HOLD_S
    return _on_mirror(url)


async def get(client: httpx.AsyncClient, url: str, **kwargs) -> httpx.Response:
    """``client.get(url, **kwargs)``, asked again on the mirror after a 403."""
    asked = preferred_url(url)
    response = await client.get(asked, **kwargs)
    if _refused(asked, response):
        response = await client.get(_switch_to_mirror(url), **kwargs)
    return response


def get_sync(client: httpx.Client, url: str, **kwargs) -> httpx.Response:
    """Blocking twin of ``get`` for the nightly ingest's synchronous client."""
    asked = preferred_url(url)
    response = client.get(asked, **kwargs)
    if _refused(asked, response):
        response = client.get(_switch_to_mirror(url), **kwargs)
    return response
