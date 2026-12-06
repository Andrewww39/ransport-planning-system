from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.modules.auth.models import User, UserRole
from app.modules.communications.manager import manager
from app.modules.communications.models import Notification


def serialize_notification(notif: Notification) -> dict:
    return {
        "id": notif.id,
        "user_id": notif.user_id,
        "type": notif.type,
        "title": notif.title,
        "message": notif.message,
        "payload": notif.payload,
        "is_read": notif.is_read,
        "created_at": notif.created_at.isoformat(),
    }


async def create_and_push_notification(
    db: Session,
    user_id: int,
    notif_type: str,
    title: str,
    message: str,
    payload: dict | None = None,
) -> Notification:
    notif = Notification(
        user_id=user_id,
        type=notif_type,
        title=title,
        message=message,
        payload=payload,
    )
    try:
        db.add(notif)
        db.commit()
        db.refresh(notif)
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to save notification",
        )

    await manager.send_to_user(user_id, serialize_notification(notif))
    return notif


async def notify_dispatchers(
    db: Session,
    notif_type: str,
    title: str,
    message: str,
    payload: dict | None = None,
) -> list[Notification]:
    users = list(
        db.scalars(
            select(User).where(
                User.is_active.is_(True),
                User.role.in_([UserRole.DISPATCHER, UserRole.ADMIN]),
            )
        ).all()
    )
    if not users:
        return []

    notifs = [
        Notification(
            user_id=u.id,
            type=notif_type,
            title=title,
            message=message,
            payload=payload,
        )
        for u in users
    ]
    try:
        db.add_all(notifs)
        db.commit()
        for notif in notifs:
            db.refresh(notif)
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to save notifications",
        )

    for notif in notifs:
        await manager.send_to_user(notif.user_id, serialize_notification(notif))
    return notifs
