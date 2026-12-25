"""The app's API routes with their full paths, whichever way FastAPI stores them."""
from fastapi import routing
from fastapi.routing import APIRoute


def api_routes(app) -> list:
    # Newer FastAPI keeps each included router as one nested entry in app.routes,
    # and offers iter_route_contexts to walk them.
    walk = getattr(routing, "iter_route_contexts", None)
    if walk is None:
        return [route for route in app.routes if isinstance(route, APIRoute)]
    return [context for context in walk(app.routes) if isinstance(context.original_route, APIRoute)]
