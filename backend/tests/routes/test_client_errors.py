import json
import logging

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.routes import client_errors

URL = "/api/client-errors"
REPORT = {"message": "TypeError: x is undefined", "path": "/team/3", "version": "abc1234", "browser": "Chrome 140 Android"}


@pytest.fixture
def client():
    client_errors._limiter.reset()
    client_errors._recent.clear()
    yield TestClient(app)
    client_errors._limiter.reset()
    client_errors._recent.clear()


def send(client, report):
    # As the page sends it: text/plain, so the browser needs no preflight.
    return client.post(URL, content=json.dumps(report), headers={"content-type": "text/plain"})


def lines(caplog):
    return [r.getMessage() for r in caplog.records if r.name == client_errors.__name__]


def test_writes_one_line(client, caplog):
    with caplog.at_level(logging.WARNING):
        assert send(client, REPORT).status_code == 204
    assert lines(caplog) == [
        "client error: 'TypeError: x is undefined' path='/team/3' version='abc1234' browser='Chrome 140 Android'"
    ]


def test_line_breaks_and_query_do_not_reach_the_log(client, caplog):
    with caplog.at_level(logging.WARNING):
        send(client, {**REPORT, "message": "a\r\nERROR fake\u2028line", "path": "/players?q=someone#x"})
    [line] = lines(caplog)
    assert "a ERROR fake line" in line
    assert "path='/players'" in line
    assert not set(line) & {"\n", "\r", "\u2028"}


@pytest.mark.parametrize("body", ["", "not json", "[]", "{}", '{"message": ""}', "[" * 1500, json.dumps({"message": "x" * 301})])
def test_rejects_a_malformed_report(client, caplog, body):
    with caplog.at_level(logging.WARNING):
        assert client.post(URL, content=body).status_code == 422
    assert lines(caplog) == []


def test_rejects_a_large_body(client):
    assert client.post(URL, content="x" * (client_errors.MAX_BODY_BYTES + 1)).status_code == 413


def test_limits_one_address(client):
    codes = [send(client, REPORT).status_code for _ in range(11)]
    assert codes == [204] * 10 + [429]


def test_limits_all_addresses_together(client, monkeypatch):
    monkeypatch.setattr(client_errors, "MAX_REPORTS_PER_MINUTE", 2)
    assert [send(client, REPORT).status_code for _ in range(3)] == [204, 204, 429]
