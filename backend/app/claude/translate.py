"""Translate Claude Agent SDK messages into the stable ctu event contract."""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any

from app.claude.documents import WORD_TOOL_NAME
from app.claude.events import EventType
from app.claude.server_paths import ServerPathMask, StreamMask
from app.security.redaction import redact

MAX_TOOL_RESULT_CHARS = 20_000
CREATE_TOOLS = {"Write", WORD_TOOL_NAME}
FILE_TOOLS = {*CREATE_TOOLS, "Edit", "MultiEdit", "NotebookEdit"}
PATH_KEYS = ("file_path", "notebook_path", "path")


def _block_kind(block: Any) -> str:
    return type(block).__name__


def _tool_result_text(content: Any) -> str:
    if content is None:
        return ""
    if isinstance(content, str):
        return content
    parts = []
    for item in content if isinstance(content, list) else [content]:
        if isinstance(item, dict) and item.get("type") == "text":
            parts.append(str(item.get("text", "")))
        elif isinstance(item, dict):
            parts.append(f"[{item.get('type', 'content')}]")
        else:
            parts.append(str(item))
    return "\n".join(parts)


class MessageTranslator:
    """Stateful: remembers tool calls so results can be correlated."""

    def __init__(self, project_dir: Path) -> None:
        self.project_dir = Path(os.path.realpath(project_dir))
        self.tools: dict[str, tuple[str, dict[str, Any]]] = {}
        self.sdk_session_id: str | None = None
        self.mask = ServerPathMask(project_dir)
        self.stream = StreamMask(self.mask)

    def _rel(self, path: str) -> str | None:
        try:
            p = Path(os.path.realpath(path if os.path.isabs(path) else self.project_dir / path))
            return p.relative_to(self.project_dir).as_posix()
        except (ValueError, OSError):
            return None

    def _shown_input(self, tool_input: dict[str, Any]) -> dict[str, Any]:
        """What the tool was asked, with files named from the project folder."""
        shown = self.mask.data(tool_input)
        for key in PATH_KEYS:
            path = tool_input.get(key)
            if isinstance(path, str) and os.path.isabs(path) and (rel := self._rel(path)):
                shown[key] = rel
        return shown

    def translate(self, msg: Any) -> list[tuple[str, dict[str, Any]]]:
        kind = type(msg).__name__
        handler = getattr(self, f"_on_{kind}", None)
        return handler(msg) if handler else []

    def _on_SystemMessage(self, msg: Any) -> list[tuple[str, dict[str, Any]]]:
        data = getattr(msg, "data", {}) or {}
        if msg.subtype == "init":
            self.sdk_session_id = data.get("session_id") or self.sdk_session_id
            # Only non-sensitive fields: no cwd, paths, env or server info.
            return [(EventType.SYSTEM, {"subtype": "init", "model": data.get("model"),
                                        "tools": data.get("tools", []),
                                        "permission_mode": data.get("permissionMode")})]
        return [(EventType.SYSTEM, {"subtype": msg.subtype})]

    def _on_StreamEvent(self, msg: Any) -> list[tuple[str, dict[str, Any]]]:
        ev = msg.event or {}
        parent, index = msg.parent_tool_use_id, ev.get("index", 0)

        def piece(type_: str, text: str) -> list[tuple[str, dict[str, Any]]]:
            return [(type_, {"text": text, "index": index, "parent_tool_use_id": parent})] if text else []

        if ev.get("type") == "content_block_stop":
            return [e for type_ in (EventType.THINKING_DELTA, EventType.TEXT_DELTA)
                    for e in piece(type_, self.stream.finish((parent, index, type_)))]
        if ev.get("type") == "content_block_delta":
            delta = ev.get("delta") or {}
            if delta.get("type") == "text_delta":
                type_, text = EventType.TEXT_DELTA, str(delta.get("text") or "")
                return piece(type_, self.stream.feed((parent, index, type_), text))
            if delta.get("type") == "thinking_delta":
                type_, text = EventType.THINKING_DELTA, str(delta.get("thinking") or delta.get("text") or "")
                return piece(type_, self.stream.feed((parent, index, type_), text))
        return []

    def _on_AssistantMessage(self, msg: Any) -> list[tuple[str, dict[str, Any]]]:
        if getattr(msg, "session_id", None):
            self.sdk_session_id = msg.session_id
        out: list[tuple[str, dict[str, Any]]] = []
        texts: list[str] = []
        self.stream.forget(msg.parent_tool_use_id)
        for block in msg.content:
            k = _block_kind(block)
            if k == "TextBlock":
                texts.append(block.text)
            elif k == "ThinkingBlock":
                thinking_text = str(getattr(block, "thinking", "") or getattr(block, "text", "") or "").strip()
                if thinking_text:
                    out.append((EventType.THINKING, {"text": self.mask.text(thinking_text)}))
            elif k == "ToolUseBlock":
                self.tools[block.id] = (block.name, block.input or {})
                out.append((EventType.TOOL_CALL, {"tool_use_id": block.id, "name": block.name,
                                                  "input": redact(self._shown_input(block.input or {}), max_str=8000),
                                                  "parent_tool_use_id": msg.parent_tool_use_id}))
                out.append((EventType.TOOL_STATUS, {"tool_use_id": block.id, "name": block.name, "status": "running"}))
        if texts:
            out.insert(0, (EventType.ASSISTANT_MESSAGE, {
                "content": self.mask.text("".join(texts)), "message_id": getattr(msg, "message_id", None),
                "model": msg.model, "parent_tool_use_id": msg.parent_tool_use_id,
            }))
        if getattr(msg, "error", None):
            out.append((EventType.ERROR, {"code": "ASSISTANT_ERROR", "message": self.mask.text(str(msg.error))}))
        return out

    def _on_UserMessage(self, msg: Any) -> list[tuple[str, dict[str, Any]]]:
        out: list[tuple[str, dict[str, Any]]] = []
        if isinstance(msg.content, str):
            return out
        for block in msg.content:
            if _block_kind(block) != "ToolResultBlock":
                continue
            name, tool_input = self.tools.pop(block.tool_use_id, ("unknown", {}))
            text = redact(self.mask.text(_tool_result_text(block.content)), max_str=MAX_TOOL_RESULT_CHARS)
            failed = bool(block.is_error)
            result = {"tool_use_id": block.tool_use_id, "name": name, "is_error": failed, "content": text}
            # The picture itself is not saved. The chat loads it from the project.
            if name == "Read" and text.strip() == "[image]" and (image := self._rel(str(tool_input.get("file_path")))):
                result["image_path"] = image
            out.append((EventType.TOOL_RESULT, result))
            out.append((EventType.TOOL_STATUS, {"tool_use_id": block.tool_use_id, "name": name,
                                                "status": "failed" if failed else "completed"}))
            if name in FILE_TOOLS and not failed:
                path = tool_input.get("file_path") or tool_input.get("notebook_path")
                rel = self._rel(path) if isinstance(path, str) else None
                if rel:
                    out.append((EventType.FILE_CHANGED, {"path": rel, "tool": name,
                                                         "change": "created" if name in CREATE_TOOLS else "modified"}))
        return out

    def _on_ResultMessage(self, msg: Any) -> list[tuple[str, dict[str, Any]]]:
        self.sdk_session_id = msg.session_id or self.sdk_session_id
        data = {
            "subtype": msg.subtype,
            "is_error": msg.is_error,
            "num_turns": msg.num_turns,
            "duration_ms": msg.duration_ms,
            "stop_reason": msg.stop_reason,
            "result": redact(self.mask.text(msg.result or ""), max_str=MAX_TOOL_RESULT_CHARS),
            "estimated_cost_usd": msg.total_cost_usd,
            "permission_denials": len(msg.permission_denials or []),
        }
        if msg.is_error and getattr(msg, "errors", None):
            data["errors"] = [redact(self.mask.data(e), max_str=1000) for e in msg.errors]
        return [(EventType.SESSION_COMPLETED, data)]
