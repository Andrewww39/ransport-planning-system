import asyncio
import json

import jwt
from fastapi import APIRouter, Depends, HTTPException, Query, WebSocket, WebSocketDisconnect, status
from sqlalchemy import select, update
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import SessionLocal, get_db
from app.modules.auth.models import User
from app.modules.auth.security import JWT_ALGORITHM, get_current_user
from app.modules.communications.manager import manager
from app.modules.communications.models import Notification
from app.modules.communications.schemas import NotificationOut, ReadAllOut

ws_router = APIRouter(tags=["WebSocket"])
router = APIRouter(prefix="/api/notifications", tags=["Notifications"])


def _authenticate_ws_token(token: str | None) -> tuple[int, str] | None:
    if not token:
        return None
    try:
        payload = jwt.decode(token, settings.jwt_secret, algorithms=[JWT_ALGORITHM])
    except jwt.InvalidTokenError:
        return None
    if payload.get("type") != "access":
        return None
    user_id = payload.get("user_id")
    if user_id is None:
        return None

    with SessionLocal() as db:
        user = db.get(User, user_id)
        if user is None or not user.is_active:
            return None
        return user.id, user.role.value


@ws_router.websocket("/ws/notifications")
async def notifications_ws(websocket: WebSocket, token: str | None = Query(default=None)):
    if token:
        auth = _authenticate_ws_token(token)
        if auth is None:
            await websocket.accept()
            await websocket.close(code=1008)
            return
        user_id, role = auth
        await manager.connect(websocket, user_id, role)
    else:
        await websocket.accept()
        try:
            raw_auth = await asyncio.wait_for(websocket.receive_text(), timeout=10.0)
            parsed_auth = json.loads(raw_auth)
        except (asyncio.TimeoutError, WebSocketDisconnect, json.JSONDecodeError):
            await websocket.close(code=1008)
            return
        auth_token = (
            parsed_auth.get("token")
            if isinstance(parsed_auth, dict) and parsed_auth.get("type") == "auth"
            else None
        )
        auth = _authenticate_ws_token(auth_token if isinstance(auth_token, str) else None)
        if auth is None:
            await websocket.close(code=1008)
            return
        user_id, role = auth
        manager.register(websocket, user_id, role)

    try:
        while True:
            raw = await websocket.receive_text()
            if raw.strip().lower() == "ping":
                await websocket.send_json({"type": "pong"})
                continue
            try:
                parsed = json.loads(raw)
                if isinstance(parsed, dict) and parsed.get("type") == "ping":
                    await websocket.send_json({"type": "pong"})
            except json.JSONDecodeError:
                pass
    except WebSocketDisconnect:
        pass
    finally:
        manager.disconnect(websocket)


@router.get("/", response_model=list[NotificationOut])
def list_notifications(
    unread_only: bool = Query(default=False),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    stmt = (
        select(Notification)
        .where(Notification.user_id == current_user.id)
        .order_by(Notification.created_at.desc(), Notification.id.desc())
    )
    if unread_only:
        stmt = stmt.where(Notification.is_read.is_(False))
    return list(db.scalars(stmt).all())


@router.patch("/{notification_id}/read", response_model=NotificationOut)
def mark_notification_read(
    notification_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    notif = db.get(Notification, notification_id)
    if notif is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found")
    if notif.user_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cannot modify another user's notification",
        )
    if not notif.is_read:
        notif.is_read = True
        try:
            db.commit()
            db.refresh(notif)
        except SQLAlchemyError:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to update notification",
            )
    return notif


@router.post("/read-all", response_model=ReadAllOut)
def mark_all_notifications_read(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        res = db.execute(
            update(Notification)
            .where(Notification.user_id == current_user.id, Notification.is_read.is_(False))
            .values(is_read=True)
        )
        db.commit()
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to update notifications",
        )
    return ReadAllOut(updated_count=res.rowcount or 0)
