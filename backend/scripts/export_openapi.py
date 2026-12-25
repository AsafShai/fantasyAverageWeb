"""Write the API's OpenAPI schema for the frontend's types. Run it through
`npm run api:types` in frontend/, which then generates the TypeScript from it.

    uv run python -m scripts.export_openapi

Only imports the app: no server, no database, no network, no .env needed.
tests/test_openapi_export.py fails when the committed file is out of date."""
from __future__ import annotations

import copy
import json
import os
from pathlib import Path

OUTPUT = Path(__file__).resolve().parents[2] / "frontend" / "src" / "types" / "generated" / "openapi.json"


def render() -> str:
    from app.main import app
    from app.models.live import OmitWhenNone

    return render_schema(app.openapi(), {m.__name__: m.omit_when_none for m in _subclasses(OmitWhenNone)})


def render_schema(schema: dict, omitted: dict[str, tuple[str, ...]]) -> str:
    schema = copy.deepcopy(schema)
    _mark_sent_fields(schema, omitted)
    return json.dumps(_without_titles(schema), indent=2, ensure_ascii=False) + "\n"


def _subclasses(cls: type) -> set[type]:
    return {c for sub in cls.__subclasses__() for c in {sub} | _subclasses(sub)}


def _refs(node) -> set[str]:
    """The component schemas `node` points at."""
    if isinstance(node, dict):
        own = {node["$ref"].rsplit("/", 1)[-1]} if isinstance(node.get("$ref"), str) else set()
        return own.union(*(_refs(v) for v in node.values()))
    if isinstance(node, list):
        return set().union(*(_refs(v) for v in node))
    return set()


def _mark_sent_fields(schema: dict, omitted: dict[str, tuple[str, ...]]) -> None:
    """Pydantic calls a field with a default "not required", which is right for
    a request body but not for a response: there the key is always sent, null or
    not. The exception is a field in its model's `omit_when_none`, which is
    either sent with a value or left out, never null."""
    schemas = schema["components"]["schemas"]
    in_requests = _refs([op.get("requestBody") for path in schema["paths"].values() for op in path.values()])
    in_requests |= {"HTTPValidationError", "ValidationError"}   # FastAPI's own, not one of our models
    while more := _refs([schemas[name] for name in in_requests]) - in_requests:
        in_requests |= more
    for name, model in schemas.items():
        if name in in_requests or "properties" not in model:
            continue
        omit = omitted.get(name, ())
        model["required"] = [field for field in model["properties"] if field not in omit]
        if not model["required"]:
            del model["required"]
        for field in omit:
            spec = model["properties"][field]
            options = [o for o in spec.pop("anyOf") if o != {"type": "null"}]
            spec.update(options[0] if len(options) == 1 else {"anyOf": options})


def _without_titles(node):
    """Drops the "title" Pydantic derives from every name: it only repeats the
    name. (A property called title has a dict there, not a string.)"""
    if isinstance(node, dict):
        return {k: _without_titles(v) for k, v in node.items() if not (k == "title" and isinstance(v, str))}
    if isinstance(node, list):
        return [_without_titles(v) for v in node]
    return node


if __name__ == "__main__":
    # The settings need a season and a league to load; neither is in the schema.
    os.environ.update(SEASON_ID="2026", LEAGUE_ID="1", DB_ENABLED="false", JOBS_ENABLED="false")
    text = render()
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(text, encoding="utf-8")
    print(f"Wrote {OUTPUT} ({len(text) // 1024} KB)")
