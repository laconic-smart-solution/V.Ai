"""Previewed project pages run scripts, but cut off from the app, and hidden files stay hidden."""

import json
import uuid
from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.deps import current_user, file_service, get_container, project_service, workspace_service
from app.api.v1 import files as files_api
from app.core.errors import NotFoundError
from app.files.preview import with_storage
from app.security.paths import SandboxPath

USER, PROJECT = uuid.uuid4(), uuid.uuid4()


class Keys(dict):
    async def set(self, key, value, ttl_seconds=None):
        self[key] = value

    async def get(self, key):  # type: ignore[override]
        return dict.get(self, key)

    async def expire(self, key, ttl_seconds):
        pass


class Projects:
    async def get_owned(self, project_id, user_id):
        if (project_id, user_id) != (PROJECT, USER):
            raise NotFoundError("Project not found")
        return SimpleNamespace(id=project_id)


class Workspaces:
    async def get_for_owner(self, user_id):
        return SimpleNamespace(id=user_id)


@pytest.fixture
def site(tmp_path):
    root = tmp_path / "project"
    (root / "js").mkdir(parents=True)
    (root / ".git").mkdir()
    (root / "index.html").write_text("<!doctype html><html><head><script src=js/game.js></script></head></html>")
    (root / "js" / "game.js").write_text("run()")
    (root / ".env").write_text("KEY=1")
    (root / ".git" / "config").write_text("token")
    (tmp_path / "outside.txt").write_text("no")
    keys = Keys()
    app = FastAPI()
    app.include_router(files_api.router)
    app.dependency_overrides = {
        current_user: lambda: SimpleNamespace(id=USER),
        get_container: lambda: SimpleNamespace(broker=keys),
        file_service: lambda: SimpleNamespace(sandbox=lambda ws, project: SandboxPath(root)),
        project_service: Projects,
        workspace_service: Workspaces,
    }
    client = TestClient(app, raise_server_exceptions=False)
    client.keys = keys
    return client


def test_page_and_its_script_are_served_in_a_sandbox(site):
    base = site.post("/files/preview-link", json={"project_id": str(PROJECT)}).json()["path"]
    for path in ("index.html", ""):
        page = site.get(base + path)
        assert page.status_code == 200 and page.headers["content-type"].startswith("text/html")
        policy = page.headers["content-security-policy"]
        assert policy.startswith("sandbox allow-scripts") and "allow-same-origin" not in policy
        assert page.text.startswith("<!doctype html><html><head><script>[")
        assert "src=js/game.js" in page.text
    script = site.get(base + "js/game.js")
    assert script.text == "run()" and script.headers["content-type"].startswith("text/javascript")
    assert script.headers["access-control-allow-origin"] == "*"
    assert "allow-same-origin" not in script.headers["content-security-policy"]


@pytest.mark.parametrize("path", [".env", ".git/config", "%2e%2e/outside.txt", "..%5Coutside.txt", "missing.js", "js/"])
def test_nothing_else_is_served(site, path):
    base = site.post("/files/preview-link", json={"project_id": str(PROJECT)}).json()["path"]
    assert site.get(base + path).status_code != 200


def test_only_a_link_for_an_owned_project_works(site):
    assert site.post("/files/preview-link", json={"project_id": str(uuid.uuid4())}).status_code != 200
    assert site.get("/files/preview/made-up/index.html").status_code != 200
    site.keys["preview:other"] = json.dumps([str(uuid.uuid4()), str(PROJECT)])
    assert site.get("/files/preview/other/index.html").status_code != 200


def test_storage_goes_after_the_doctype_and_before_the_page():
    assert with_storage(b"<!DOCTYPE html>\n<p>x").startswith(b"<!DOCTYPE html><script>")
    assert with_storage(b"<p>x").startswith(b"<script>")
    assert with_storage(b"<header>x</header>").startswith(b"<script>")
