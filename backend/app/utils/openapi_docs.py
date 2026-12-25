from typing import Any


def documented(model: Any) -> dict[int | str, dict[str, Any]]:
    """`responses=` for a route that returns a ready-made payload: the 200 body
    is `model` in the OpenAPI schema (and in the frontend's generated types),
    but nothing is validated or re-encoded on a request, unlike `response_model`.

    For payloads that are large or already encoded (the server has 0.15 CPU).
    Since nothing checks them at run time, every one is checked in
    tests/routes/test_documented_responses.py."""
    return {200: {"model": model}}
