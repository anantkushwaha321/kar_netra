"""In-memory async pub/sub bus for real-time cross-user and Web/App SSE sync."""

import asyncio
from datetime import datetime, timezone
import json
from typing import Any


class SyncBus:
    """Broadcasts ULB data-change events to all connected Web and App clients."""

    def __init__(self) -> None:
        self._subscribers: set[tuple[str | None, asyncio.Queue[str]]] = set()
        self._version: int = 1

    @property
    def version(self) -> int:
        return self._version

    def subscribe(self, ulb_id: str | None) -> asyncio.Queue[str]:
        q: asyncio.Queue[str] = asyncio.Queue(maxsize=64)
        self._subscribers.add((ulb_id, q))
        return q

    def unsubscribe(self, ulb_id: str | None, q: asyncio.Queue[str]) -> None:
        self._subscribers.discard((ulb_id, q))

    def publish(self, ulb_id: str | None, event_type: str, actor: str, summary: str) -> None:
        self._version += 1
        payload = json.dumps(
            {
                "version": self._version,
                "ulb_id": ulb_id,
                "event_type": event_type,
                "actor": actor,
                "summary": summary,
                "ts": datetime.now(timezone.utc).isoformat(),
            }
        )
        stale: list[tuple[str | None, asyncio.Queue[str]]] = []
        for sub_ulb, q in list(self._subscribers):
            if ulb_id is None or sub_ulb is None or sub_ulb == ulb_id:
                try:
                    q.put_nowait(payload)
                except asyncio.QueueFull:
                    stale.append((sub_ulb, q))
        for item in stale:
            self._subscribers.discard(item)


sync_bus = SyncBus()
