"""Keys issued before a model was added must be allowed to use it."""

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
async def test_old_key_gets_the_new_models_once(monkeypatch, status):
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
    assert len(calls) == (1 if status == 200 else 2)
    assert identity.metadata_["max_budget"] == 50.0
