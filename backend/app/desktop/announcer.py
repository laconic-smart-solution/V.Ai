"""Tells open desktop apps about a new installer as soon as it is published.

The installer workflow uploads to file-service, which cannot call this API, so the list is
read once a minute. Redis lets one API process do that for all of them. Every process then
passes the result to its own WebSocket clients, so clients do not each hold a Redis connection.
"""

from __future__ import annotations

import asyncio
import json
import logging
import re
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager

from app.core.redis import Broker

log = logging.getLogger(__name__)

POLL_SECONDS = 60
READ_SECONDS = 10
_BUILD = re.compile(r"^lacodex/desktop/(\d+)/[^/]+$")
_PLATFORMS = {".exe": "win32", ".dmg": "darwin", ".zip": "darwin", ".appimage": "linux", ".deb": "linux"}
_STATE = "desktop:builds"
_LOCK = "desktop:builds:check"


def newest_builds(files: list[dict]) -> dict[str, int]:
    """Platform name (as in Node) to its newest build. Mirrors ``desktop/src/updatePick.ts``."""
    builds: dict[str, int] = {}
    for file in files:
        path = str(file.get("relativePath") or "")
        match = _BUILD.match(path)
        platform = next((p for ext, p in _PLATFORMS.items() if path.lower().endswith(ext)), None)
        if match and platform:
            builds[platform] = max(builds.get(platform, 0), int(match[1]))
    return builds


class ReleaseAnnouncer:
    def __init__(self, broker: Broker, list_installers: Callable[[], Awaitable[list[dict]]]) -> None:
        self.broker = broker
        self.list_installers = list_installers
        self.builds: dict[str, int] = {}
        self._listeners: set[asyncio.Queue[dict[str, int]]] = set()
        self._reachable = True

    @asynccontextmanager
    async def listen(self) -> AsyncIterator[asyncio.Queue[dict[str, int]]]:
        """A queue with the builds known now (if any), then every change."""
        queue: asyncio.Queue[dict[str, int]] = asyncio.Queue()
        if self.builds:
            queue.put_nowait(self.builds)
        self._listeners.add(queue)
        try:
            yield queue
        finally:
            self._listeners.discard(queue)

    async def refresh(self) -> None:
        if await self.broker.set_if_absent(_LOCK, "1", POLL_SECONDS):
            try:
                found = newest_builds(await self.list_installers())
                self._reachable = True
                if found:
                    await self.broker.set(_STATE, json.dumps(found))
            except Exception:
                if self._reachable:  # once, not every minute
                    log.warning("the desktop installer list could not be read", exc_info=True)
                self._reachable = False
        saved = await self.broker.get(_STATE)
        builds = json.loads(saved) if saved else {}
        if builds and builds != self.builds:
            self.builds = builds
            for queue in self._listeners:
                queue.put_nowait(builds)

    async def run(self) -> None:
        while True:
            try:
                await self.refresh()
            except Exception:
                log.exception("checking for desktop releases failed")
            await asyncio.sleep(READ_SECONDS)
