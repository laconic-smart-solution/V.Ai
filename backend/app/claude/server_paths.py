"""Keeps the server's own folders out of what people see in cloud chats.

Claude Code works with full paths, so replies, tool calls and tool results contain
them. People only know their project, so the project folder is shown by its name.
"""

from __future__ import annotations

import os
import re
import tempfile
from pathlib import Path
from typing import Any


def _spellings(path: str) -> set[str]:
    """The ways one folder is written by Windows, Git Bash, JSON and Claude Code's own folder names."""
    forward = path.replace("\\", "/")
    out = {path, forward, forward.replace("/", "\\"), forward.replace("/", "\\\\")}
    if drive := re.match(r"([A-Za-z]):/(.*)", forward):
        out |= {f"/{drive[1]}/{drive[2]}", f"/mnt/{drive[1]}/{drive[2]}"}
    temp = os.path.realpath(tempfile.gettempdir()).replace("\\", "/")
    if forward.lower().startswith(temp.lower() + "/"):
        out.add("/tmp" + forward[len(temp):])  # noqa: S108 - Git Bash shows the Temp folder as /tmp
    out.add(re.sub(r"[^A-Za-z0-9]", "-", path))
    return {s.lower() for s in out}


class ServerPathMask:
    def __init__(self, project_dir: Path) -> None:
        self.names: dict[str, str] = {}
        for base in (Path(project_dir), Path(os.path.realpath(project_dir))):
            # <workspaces>/<workspace>/projects/<project>
            folders = [(base, base.name)]
            if base.parent.name == "projects":
                folders += [(base.parent, "projects"), (base.parent.parent, "workspace"),
                            (base.parent.parent.parent, "workspaces")]
            for folder, shown in folders:
                if folder == folder.parent:
                    continue  # never treat a whole drive as a name to hide
                for spelling in _spellings(str(folder)):
                    self.names.setdefault(spelling, shown)
        longest_first = sorted(self.names, key=len, reverse=True)
        self._pattern = re.compile("|".join(map(re.escape, longest_first)), re.I)

    def text(self, value: str) -> str:
        return self._pattern.sub(lambda m: self.names[m[0].lower()], value)

    def data(self, value: Any) -> Any:
        if isinstance(value, str):
            return self.text(value)
        if isinstance(value, dict):
            return {k: self.data(v) for k, v in value.items()}
        if isinstance(value, (list, tuple)):
            return [self.data(v) for v in value]
        return value

    def unfinished(self, value: str) -> int:
        """How many last characters may be the start of a folder that has not fully arrived."""
        tail = value.lower()
        return max((k for name in self.names for k in range(1, min(len(name), len(tail) + 1))
                    if tail.endswith(name[:k])), default=0)


class StreamMask:
    """Masks text that arrives in small pieces, where a folder can be split anywhere."""

    def __init__(self, mask: ServerPathMask) -> None:
        self.mask = mask
        self._held: dict[tuple, str] = {}

    def feed(self, key: tuple, piece: str) -> str:
        text = self._held.pop(key, "") + piece
        if keep := self.mask.unfinished(text):
            self._held[key] = text[-keep:]
            text = text[:-keep]
        return self.mask.text(text)

    def finish(self, key: tuple) -> str:
        return self.mask.text(self._held.pop(key, ""))

    def forget(self, parent: str | None) -> None:
        """The whole message has arrived, so the pieces still held are not needed."""
        self._held = {k: v for k, v in self._held.items() if k[0] != parent}
