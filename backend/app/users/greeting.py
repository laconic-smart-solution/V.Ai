"""The first project and chat of a new user, made once when an admin approves Claude access.

Claude can answer only when the user also has a Claude key and credit, and those often arrive after
the approval. So the chat is made at approval, and ``greet_loop`` sends the prompt when all is ready.
"""

from __future__ import annotations

import asyncio
import logging
import uuid
from typing import TYPE_CHECKING

from sqlalchemy import select, true

from app.billing.credits import credit_status
from app.claude.sessions import ClaudeAgentService, ClaudeSessionService
from app.models import CodingSession, User, Workspace
from app.models.enums import ClaudeEligibilityStatus, SessionLocation, SessionStatus
from app.projects.service import ProjectService
from app.schemas.sessions import SessionCreate
from app.schemas.workspaces import ProjectCreate
from app.workspaces.service import WorkspaceService

if TYPE_CHECKING:
    from sqlalchemy.ext.asyncio import AsyncSession

    from app.core.container import Container

log = logging.getLogger(__name__)

NAME = "Greeting"
PROMPT = 'Hello, reply only the word "Hello"'
GREET_SECONDS = 10
CLAIM_SECONDS = 60
MARK = "greeting"  # in runtime_metadata, so a chat the user names "Greeting" is left alone


async def create_greeting(db: AsyncSession, workspaces: WorkspaceService, user: User) -> CodingSession | None:
    """Call after the approval is flushed: that locks the user's row, so two approvals cannot both create it.

    Someone who ever had a chat, even a deleted one, is not new. That also makes this happen only once.
    """
    if await db.scalar(select(CodingSession.id).where(CodingSession.user_id == user.id).limit(1)):
        return None
    ws = await workspaces.provision_for(user, actor_id=None)
    project = await ProjectService(db, workspaces).create(ws, ProjectCreate(name=NAME))
    session = await ClaudeSessionService(db, workspaces.settings).create(
        user, ws, project, SessionCreate(project_id=project.id, title=NAME), None)
    session.runtime_metadata = {MARK: True}
    await db.flush()
    return session


async def _waiting(db: AsyncSession, session_id: uuid.UUID | None = None) -> list[CodingSession]:
    """Greeting chats without a message, whose user is approved and has a Claude key."""
    stmt = select(CodingSession).join(User, User.id == CodingSession.user_id).where(
        CodingSession.title == NAME, CodingSession.last_sequence == 0, CodingSession.deleted_at.is_(None),
        CodingSession.status == SessionStatus.CREATED, CodingSession.location == SessionLocation.SERVER.value,
        User.is_active == true(), User.claude_access_eligible == ClaudeEligibilityStatus.APPROVED.value,
        User.claude_key_hint.is_not(None))
    if session_id:
        stmt = stmt.where(CodingSession.id == session_id)
    return [s for s in (await db.scalars(stmt)).all() if (s.runtime_metadata or {}).get(MARK)]


async def send_greetings(container: Container) -> int:
    """Send the prompt in each greeting chat that is ready. Returns how many were sent."""
    async with container.database.session() as db:
        ready = [s.id for s in await _waiting(db) if not (await credit_status(db, s.user_id)).exhausted]
    sent = 0
    for session_id in ready:
        # Every API process runs this loop. The claim lets one of them send; after that the chat has a message.
        if not await container.broker.set_if_absent(f"greeting:{session_id}", "1", CLAIM_SECONDS):
            continue
        try:
            async with container.database.session() as db:
                if not (found := await _waiting(db, session_id)):
                    continue
                session = found[0]
                user = await db.get(User, session.user_id)
                ws = await db.get(Workspace, session.workspace_id)
                await WorkspaceService(db, container.runtime, container.settings).ensure_running(ws)
                agent = ClaudeAgentService(db, container.settings, container.runtime_service, container.events,
                                           container.permissions, container.runtime)
                await agent.send_message(user, session, PROMPT, None)
            sent += 1
        except Exception:
            log.exception("greeting not sent", extra={"session_id": str(session_id)})
    return sent


async def greet_loop(container: Container) -> None:
    while True:
        await asyncio.sleep(GREET_SECONDS)
        try:
            await send_greetings(container)
        except Exception:
            log.exception("checking new users for a greeting failed")
