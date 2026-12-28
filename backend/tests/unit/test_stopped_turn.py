import uuid
from decimal import Decimal
from types import SimpleNamespace

import pytest
from claude_agent_sdk import ResultMessage

from app.claude.runner import AgentRunner
from app.claude.translate import MessageTranslator


class _Client:
    """Answers one turn with an error, as Claude Code does when a turn is interrupted."""

    def __init__(self, before_result=None):
        self.before_result = before_result
        self.interrupts = 0

    async def query(self, prompt):
        pass

    async def interrupt(self):
        self.interrupts += 1

    async def receive_response(self):
        if self.before_result:
            await self.before_result()
        yield ResultMessage(subtype="error_during_execution", duration_ms=1, duration_api_ms=1, is_error=True,
                            num_turns=1, session_id="s", total_cost_usd=0.01, usage={}, errors=["[ede_diagnostic] x"])


async def _turn(tmp_path, *, stop):
    runner = AgentRunner(SimpleNamespace(), uuid.uuid4(), "lease", uuid.uuid4())
    events, results = [], []

    async def emit(type_, data):
        events.append((type_, data))

    async def on_result(result, rows, ctx, *, failed):
        results.append(failed)

    async def ignore(*args, **kwargs):
        pass

    runner._emit, runner._on_result = emit, on_result
    runner._set_status = runner._save_sdk_session_id = ignore
    runner.meter = SimpleNamespace(turn_rows=lambda msg: [{"estimated_cost_usd": Decimal("0.01")}])

    async def press_stop():
        await runner.handle_command({"type": "interrupt"})

    client = runner.client = _Client(press_stop if stop else None)
    await runner._turn(client, "hi", MessageTranslator(tmp_path), {})
    return dict(events)["session_completed"], results, client.interrupts


@pytest.mark.asyncio
async def test_a_stopped_turn_is_not_a_failure(tmp_path):
    done, failed, interrupts = await _turn(tmp_path, stop=True)
    assert interrupts == 1
    assert (done["subtype"], done["is_error"], failed) == ("interrupted", False, [False])
    assert "errors" not in done
    assert done["estimated_cost_usd"] == 0.01  # still counted


@pytest.mark.asyncio
async def test_a_real_failure_stays_one(tmp_path):
    done, failed, _ = await _turn(tmp_path, stop=False)
    assert done["is_error"] and done["errors"] and failed == [True]
