"""The live task list Claude keeps in the chat while it works, and the answer buttons it can end a reply with.

The tools store nothing: each call carries everything, and the chat draws the latest
one from the recorded tool call. ``desktop/src/local/taskList.ts`` offers the same
tools to chats that run on the developer's computer; keep the two in step.
"""

from __future__ import annotations

import logging
from typing import Any

log = logging.getLogger(__name__)

SERVER_NAME = "vai_tasks"
TOOL_NAME = f"mcp__{SERVER_NAME}__update_plan"
NEXT_STEP_TOOL_NAME = f"mcp__{SERVER_NAME}__next_step"

DESCRIPTION = (
    "Show the person a live task list in the chat while you work. Use it for every request that changes files, runs "
    "commands, or needs more than one tool call, without being asked. Skip it only for conversation, or a question "
    "that at most one lookup answers. Call it first, in the same message as your first other tool call. Call it again whenever a "
    "step finishes, in the same message as the next tool call, so it costs no extra turn. Send the whole list "
    "every time. Keep exactly one step in_progress while you work, and mark every finished step completed before "
    "your final answer. Write in the person's language. Do not repeat the list in your reply."
)
SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "intro": {"type": "string", "description": "One short sentence telling the person what you are about to do."},
        "steps": {
            "type": "array",
            "minItems": 1,
            "maxItems": 12,
            "description": "The whole list, in order.",
            "items": {
                "type": "object",
                "properties": {
                    "title": {"type": "string", "description": "Short phrase, at most about 7 words."},
                    "status": {"type": "string", "enum": ["pending", "in_progress", "completed"]},
                },
                "required": ["title", "status"],
            },
        },
    },
    "required": ["intro", "steps"],
}


NEXT_STEP_DESCRIPTION = (
    "Show the person a box at the end of your reply with buttons that answer you in one click. Use it when "
    "your work for this message is done and the next move is theirs: a go-ahead (to commit, push, send, "
    "delete or publish), or a choice between a few options. Skip it when nothing waits on them, or in plain "
    "conversation. Call it once, after your last other tool call and before your closing message; the box "
    "appears below that message, which must still answer in full. Ask for one decision only. Each button is "
    "the person's own reply, such as 'Yes, push' or 'Not yet', with the one you recommend first. If you "
    "cannot go on without an answer in the middle of the work, use AskUserQuestion instead. A click is only a"
    " reply: it does not replace the approval a command may need. Write in the person's language."
)
NEXT_STEP_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "recap": {"type": "string", "description": "Two or three short sentences: what is now true, and what is not done or not checked."},
        "question": {"type": "string", "description": "The one decision you need, as a short question."},
        "answers": {
            "type": "array",
            "minItems": 1,
            "maxItems": 3,
            "description": "One to three replies of one to four words, the recommended one first.",
            "items": {"type": "string"},
        },
    },
    "required": ["recap", "question", "answers"],
}


async def update_plan(_args: dict[str, Any]) -> dict[str, Any]:
    return {"content": [{"type": "text", "text": "The task list is on screen."}]}


async def next_step(_args: dict[str, Any]) -> dict[str, Any]:
    return {"content": [{"type": "text", "text": "The box appears below your closing message. Write that message now."}]}


def task_list_server() -> dict[str, Any]:
    try:
        from claude_agent_sdk import create_sdk_mcp_server, tool

        server = create_sdk_mcp_server(SERVER_NAME, tools=[
            tool("update_plan", DESCRIPTION, SCHEMA)(update_plan),
            tool("next_step", NEXT_STEP_DESCRIPTION, NEXT_STEP_SCHEMA)(next_step),
        ])
    except Exception:  # an SDK mismatch must not stop the chat itself
        log.exception("task list tool unavailable")
        return {}
    # Offer it to the model directly; otherwise Claude Code hides it behind tool search.
    return {SERVER_NAME: {**server, "alwaysLoad": True}}
