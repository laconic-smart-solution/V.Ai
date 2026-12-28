"""The Permissions card must only list rules that are really enforced."""

import json
import re

import pytest

from app.claude.permissions import ToolPolicy
from app.core.config import REPO_ROOT
from app.runtime.policy import get_command_policy

TABLE = json.loads((REPO_ROOT / "frontend/src/features/chat/permissionRules.json").read_text(encoding="utf-8"))
MODES = TABLE["modes"]["server"]


def example(rule: str) -> tuple[str, dict]:
    tool, inside = re.fullmatch(r"([^()]+)(?:\((.*)\))?", rule).groups()
    if tool == "mcp__*":
        return "mcp__github__get_me", {}
    if inside is None:
        return tool, {}
    if inside == "../**":
        return tool, {"file_path": "../secret.txt"}
    return tool, {"command": "python app.py" if inside == "*" else inside.removesuffix(" *")}


@pytest.mark.parametrize("entry", [r for r in TABLE["rules"] if "server" in r], ids=lambda r: r["rule"])
def test_listed_rules_match_the_policy(entry, tmp_path):
    policy = ToolPolicy(get_command_policy(), allow_web=False)
    tool, tool_input = example(entry["rule"])
    assert [policy.evaluate(tool, tool_input, tmp_path, mode).action for mode in MODES] == entry["server"]
