"""The frontend's API types are generated from the committed OpenAPI schema."""
import json

from tests.api_routes import api_routes

from app.main import app
from scripts import export_openapi


def exported() -> dict:
    return json.loads(export_openapi.render())


def test_the_committed_schema_is_up_to_date():
    committed = export_openapi.OUTPUT.read_text(encoding="utf-8")
    # `==` first: pytest's diff of two 300 KB strings is slow and says less.
    up_to_date = committed == export_openapi.render()
    assert up_to_date, "The API changed: run `npm run api:types` in frontend/ and commit the result."


def test_every_model_is_described():
    empty = [name for name, model in exported()["components"]["schemas"].items() if not model]
    assert empty == []   # an empty schema is an `unknown` in the frontend


def test_a_response_field_is_required_unless_the_server_leaves_it_out():
    schemas = exported()["components"]["schemas"]
    summary = schemas["LeagueSummary"]
    assert "data_date" in summary["required"]   # has a default, but the key is always sent
    assert "live" not in summary["required"]    # left out while the live flag is off...
    assert summary["properties"]["live"] == {"$ref": "#/components/schemas/LiveBlock"}   # ...and never null
    # A request body keeps its optional fields.
    assert schemas["QualifyRequest"]["required"] == ["bestStreak"]


def test_no_route_leaves_out_fields_in_a_way_the_export_does_not_know():
    """The export counts on every key being sent, apart from `omit_when_none`."""
    routes = api_routes(app)
    assert routes
    assert [
        route.path for route in routes
        if (route.response_model_exclude_unset or route.response_model_exclude_none
             or route.response_model_exclude_defaults or route.response_model_exclude or route.response_model_include)
    ] == []
