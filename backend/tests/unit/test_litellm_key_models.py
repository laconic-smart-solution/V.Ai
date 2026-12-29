"""Keys issued earlier must get the models added since, and lose the monthly budget they once had."""

import json
import uuid
from types import SimpleNamespace

import httpx
import pytest
from pydantic import SecretStr

from app.core.config import Settings
from app.litellm import gateway
from app.litellm.gateway import LiteLLMGateway


class Db:
    def __init__(self, identity):
        self.identity = identity

    async def scalar(self, _query):
        return self.identity

    async def flush(self):
        pass


@pytest.mark.parametrize("status", [200, 500])
async def test_old_key_gets_the_new_models_and_loses_its_budget_once(monkeypatch, status):
    monkeypatch.setattr(gateway, "read_user_key", lambda *_: "set")
    calls = []

    def handler(request):
        calls.append((request.url.path, json.loads(request.content)))
        return httpx.Response(status, json={})

    settings = Settings(_env_file=None, litellm_master_key=SecretStr("m"))
    identity = SimpleNamespace(id=uuid.uuid4(), secret_ref="ref", metadata_={"max_budget": 50.0})
    gw = LiteLLMGateway(settings, SimpleNamespace(get=lambda ref: "sk-old"), transport=httpx.MockTransport(handler))
    for _ in range(2):
        cred = await gw.credential_for(Db(identity), SimpleNamespace(id=uuid.uuid4()))
        assert cred.token == "sk-old"  # chats keep working even when the update fails
    path, body = calls[0]
    assert path == "/key/update" and body["key"] == "sk-old"
    assert {"claude-opus-5-6", "claude-sonnet-5-6", "claude-sonnet-5-5"} <= set(body["models"])
    assert body["max_budget"] is None and body["budget_duration"] is None  # null clears a limit in LiteLLM
    if status == 200:
        assert [path for path, _ in calls] == ["/key/update", "/user/update"]
        assert calls[1][1]["max_budget"] is None
        assert "max_budget" not in identity.metadata_
    else:
        assert [path for path, _ in calls] == ["/key/update"] * 2
        assert identity.metadata_["max_budget"] == 50.0
