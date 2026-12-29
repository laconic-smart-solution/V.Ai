"""Usage accounting.

Token counts come from the provider (reported by Claude Code per model).
Monetary amounts are *estimates* from price tables (Claude Code's own
``costUSD`` per model) and are stored with ``cost_source`` so they are never
confused with invoiced amounts (``provider_cost_usd``, populated only from an
authoritative billing import).
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal
from typing import Any

from sqlalchemy import Date, cast, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.models import UsageRecord, User
from app.models.enums import CostSource
from app.usage.running_total import TURN


def month_start(now: datetime | None = None) -> datetime:
    now = now or datetime.now(UTC)
    return datetime(now.year, now.month, 1, tzinfo=UTC)


def day_start(now: datetime | None = None) -> datetime:
    now = now or datetime.now(UTC)
    return datetime.combine(now.date(), time.min, tzinfo=UTC)


@dataclass
class UsageTotals:
    input_tokens: int = 0
    output_tokens: int = 0
    cache_read_tokens: int = 0
    cache_creation_tokens: int = 0
    api_requests: int = 0
    estimated_cost_usd: Decimal = Decimal(0)

    def as_dict(self) -> dict[str, Any]:
        return {k: (str(v) if isinstance(v, Decimal) else v) for k, v in self.__dict__.items()}


_SUMS = (
    func.coalesce(func.sum(UsageRecord.input_tokens), 0),
    func.coalesce(func.sum(UsageRecord.output_tokens), 0),
    func.coalesce(func.sum(UsageRecord.cache_read_tokens), 0),
    func.coalesce(func.sum(UsageRecord.cache_creation_tokens), 0),
    func.coalesce(func.sum(UsageRecord.api_requests), 0),
    func.coalesce(func.sum(UsageRecord.estimated_cost_usd), 0),
)


def _totals(row) -> UsageTotals:
    return UsageTotals(int(row[0]), int(row[1]), int(row[2]), int(row[3]), int(row[4]), Decimal(row[5]))


class UsageService:
    def __init__(self, db: AsyncSession, settings: Settings) -> None:
        self.db = db
        self.settings = settings

    async def record(self, *, user_id: uuid.UUID, workspace_id: uuid.UUID | None, project_id: uuid.UUID | None,
                     session_id: uuid.UUID | None, rows: list[dict[str, Any]], api_requests: int,
                     request_status: str, external_id: str | None,
                     cost_source: CostSource = CostSource.CLAUDE_CODE_ESTIMATE) -> int:
        inserted = 0
        for i, row in enumerate(rows):
            ext = f"{external_id}:{i}" if external_id else None
            if ext:
                already = await self.db.scalar(select(UsageRecord.id).where(UsageRecord.external_id == ext))
                if already:
                    continue
            try:
                async with self.db.begin_nested():
                    self.db.add(UsageRecord(
                        id=uuid.uuid4(), user_id=user_id, workspace_id=workspace_id, project_id=project_id,
                        session_id=session_id, api_requests=api_requests if i == 0 else 0, request_status=request_status,
                        cost_source=cost_source, external_id=ext, metadata_=dict(TURN), **row,
                    ))
                inserted += 1
            except IntegrityError:
                continue
        return inserted

    async def totals(self, *, user_id: uuid.UUID | None, since: datetime, until: datetime | None = None) -> UsageTotals:
        stmt = select(*_SUMS).where(UsageRecord.occurred_at >= since)
        if until:
            stmt = stmt.where(UsageRecord.occurred_at < until)
        if user_id:
            stmt = stmt.where(UsageRecord.user_id == user_id)
        return _totals((await self.db.execute(stmt)).one())

    async def daily(self, *, user_id: uuid.UUID | None, days: int) -> list[dict[str, Any]]:
        since = day_start() - timedelta(days=days - 1)
        dialect = self.db.bind.dialect.name if self.db.bind is not None else "postgresql"
        day_expr = func.trunc(UsageRecord.occurred_at) if dialect == "oracle" else func.timezone("UTC", UsageRecord.occurred_at)
        day = cast(day_expr, Date).label("day")
        stmt = select(day, *_SUMS).where(UsageRecord.occurred_at >= since).group_by(day).order_by(day)
        if user_id:
            stmt = stmt.where(UsageRecord.user_id == user_id)
        out = []
        for row in (await self.db.execute(stmt)).all():
            out.append({"day": row[0].isoformat() if isinstance(row[0], date) else str(row[0]),
                        **_totals(row[1:]).as_dict()})
        return out

    async def history(self, *, user_id: uuid.UUID, since: datetime | None, until: datetime | None,
                      session_id: uuid.UUID | None, limit: int, offset: int) -> tuple[list[UsageRecord], int]:
        stmt = select(UsageRecord).where(UsageRecord.user_id == user_id)
        if since:
            stmt = stmt.where(UsageRecord.occurred_at >= since)
        if until:
            stmt = stmt.where(UsageRecord.occurred_at < until)
        if session_id:
            stmt = stmt.where(UsageRecord.session_id == session_id)
        total = await self.db.scalar(select(func.count()).select_from(stmt.subquery()))
        rows = (await self.db.scalars(stmt.order_by(UsageRecord.occurred_at.desc()).limit(limit).offset(offset))).all()
        return list(rows), int(total or 0)

    async def by_user(self, since: datetime) -> list[dict[str, Any]]:
        stmt = (select(User.id, User.username, User.display_name, *_SUMS)
                .join(UsageRecord, UsageRecord.user_id == User.id)
                .where(UsageRecord.occurred_at >= since)
                .group_by(User.id, User.username, User.display_name)
                .order_by(func.sum(UsageRecord.estimated_cost_usd).desc()))
        return [{"user_id": str(r[0]), "username": r[1], "display_name": r[2], **_totals(r[3:]).as_dict()}
                for r in (await self.db.execute(stmt)).all()]

    async def by_model(self, since: datetime) -> list[dict[str, Any]]:
        stmt = (select(UsageRecord.model, *_SUMS).where(UsageRecord.occurred_at >= since)
                .group_by(UsageRecord.model).order_by(UsageRecord.model))
        return [{"model": r[0], **_totals(r[1:]).as_dict()} for r in (await self.db.execute(stmt)).all()]
