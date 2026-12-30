"""Desktop apps hear about a new installer once, from whichever API process they are connected to."""

import asyncio

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app.api.v1 import ws as ws_module
from app.core.errors import AuthenticationError
from app.core.redis import InMemoryBroker
from app.desktop.announcer import _LOCK, ReleaseAnnouncer, newest_builds


def files(*paths):
    return [{"relativePath": f"lacodex/desktop/{p}"} for p in paths]


def test_the_newest_build_of_each_platform():
    assert newest_builds(files("9/a.exe", "12/a.exe", "11/a.dmg", "10/a.zip", "8/a.AppImage", "9/a.deb", "99/a.txt",
                               "x/a.exe")) == {"win32": 12, "darwin": 11, "linux": 9}


@pytest.mark.asyncio
async def test_one_process_asks_and_all_tell_their_clients():
    broker, calls = InMemoryBroker(), []
    published = files("1/a.exe")

    async def list_installers():
        calls.append(1)
        if published is None:
            raise RuntimeError("down")
        return published

    first, second = ReleaseAnnouncer(broker, list_installers), ReleaseAnnouncer(broker, list_installers)
    async with second.listen() as queue:
        for announcer in (first, second, second):
            await announcer.refresh()
        assert len(calls) == 1
        assert queue.get_nowait() == {"win32": 1}
        assert queue.empty()

        published = None  # the file server is down: nothing is forgotten or repeated
        await broker.delete(_LOCK)
        await second.refresh()
        assert queue.empty() and second.builds == {"win32": 1}

        published = files("2/a.exe")
        await broker.delete(_LOCK)
        await first.refresh()
        await second.refresh()
        assert queue.get_nowait() == {"win32": 2}
    async with second.listen() as late:
        assert late.get_nowait() == {"win32": 2}
    assert not second._listeners


class _Session:
    async def __aenter__(self):
        return None

    async def __aexit__(self, *_):
        return False


@pytest.fixture
def client(monkeypatch):
    from types import SimpleNamespace

    async def none(*_a, **_k):
        return []

    async def authenticate(ws):
        if ws.query_params.get("access_token") != "good":
            raise AuthenticationError("Sign in")

    class Users:
        def __init__(self, *_):
            pass

        resolve_identity = none

    monkeypatch.setattr(ws_module, "UserService", Users)
    monkeypatch.setattr(ws_module, "WorkspaceService", lambda *_: None)
    app = FastAPI()
    app.include_router(ws_module.router)
    releases = ReleaseAnnouncer(InMemoryBroker(), none)
    releases.builds = {"win32": 5}
    app.state.container = SimpleNamespace(
        database=SimpleNamespace(session=_Session), auth=SimpleNamespace(authenticate=authenticate),
        runtime=None, settings=None, releases=releases)
    with TestClient(app) as c:
        c.releases = releases
        yield c


def test_the_socket_sends_the_builds_and_then_changes(client):
    with client.websocket_connect("/updates?access_token=good") as socket:
        assert socket.receive_json() == {"type": "desktop.builds", "data": {"win32": 5}}
        socket.send_json({"type": "ping"})
        assert socket.receive_json()["type"] == "ws.pong"
        for queue in client.releases._listeners:
            client.portal.call(queue.put, {"win32": 6})
        assert socket.receive_json()["data"] == {"win32": 6}
    client.portal.call(asyncio.sleep, 0.05)
    assert not client.releases._listeners


def test_the_socket_needs_a_sign_in(client):
    with client.websocket_connect("/updates") as socket:
        assert socket.receive_json()["type"] == "ws.error"
        with pytest.raises(WebSocketDisconnect) as closed:
            socket.receive_json()
        assert closed.value.code == 4401
