"""Real-time SSE sync stream and shared ULB activity feed endpoints."""

import asyncio
import json

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import StreamingResponse
import jwt
from sqlalchemy.orm import Session

from ..auth import get_current_user
from ..config import ALGORITHM, SECRET_KEY
from ..database import get_db
from ..models import AccessLog, User
from ..services.sync_bus import sync_bus

router = APIRouter(prefix="/api/sync", tags=["sync"])


def _resolve_user_from_token(token: str, db: Session) -> User:
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        user_id = payload.get("sub")
    except jwt.PyJWTError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid sync token") from exc
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")
    return user


@router.get("/stream")
async def sync_stream(
    request: Request,
    token: str = Query(...),
    db: Session = Depends(get_db),
):
    """Server-Sent Events stream notifying all connected Web & App clients of updates."""
    user = _resolve_user_from_token(token, db)
    queue = sync_bus.subscribe(user.ulb_id)

    async def event_generator():
        try:
            init_data = json.dumps({"version": sync_bus.version, "ulb_id": user.ulb_id, "event_type": "connected"})
            yield f"event: sync\ndata: {init_data}\n\n"
            while True:
                if await request.is_disconnected():
                    break
                try:
                    msg = await asyncio.wait_for(queue.get(), timeout=20.0)
                    yield f"event: sync\ndata: {msg}\n\n"
                except asyncio.TimeoutError:
                    yield f": heartbeat v{sync_bus.version}\n\n"
        finally:
            sync_bus.unsubscribe(user.ulb_id, queue)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.get("/state")
def sync_state(user: User = Depends(get_current_user)):
    """Return current sync version for lightweight polling fallback."""
    return {"version": sync_bus.version, "ulb_id": user.ulb_id}


@router.get("/activity")
def team_activity(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Return latest 25 actions across all users in the ULB so everyone sees team updates."""
    team_users = {u.id: u for u in db.query(User).filter(User.ulb_id == user.ulb_id).all()}
    team_ids = set(team_users.keys())
    logs = (
        db.query(AccessLog)
        .filter(AccessLog.user_id.in_(team_ids) if team_ids else AccessLog.user_id == user.id)
        .order_by(AccessLog.created_at.desc())
        .limit(25)
        .all()
    )
    return [
        {
            "id": lg.id,
            "user_id": lg.user_id,
            "actor_name": team_users[lg.user_id].full_name if lg.user_id in team_users else lg.user_id,
            "actor_role": team_users[lg.user_id].role if lg.user_id in team_users else "system",
            "action": lg.action,
            "resource": lg.resource,
            "details": lg.details,
            "created_at": lg.created_at.isoformat(),
        }
        for lg in logs
    ]
