import secrets
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import func, or_, select, update
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.modules.auth.models import RegistrationKey, User, UserRole
from app.modules.auth.schemas import (
    AdminUserUpdateRequest,
    KeyCreateRequest,
    RegistrationKeyOut,
    UserOut,
    UserRoleUpdateRequest,
    UserStatusUpdateRequest,
)
from app.modules.auth.security import require_role
from app.modules.orders.models import Vehicle
from app.modules.routing.models import Route

KEY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

router = APIRouter(
    prefix="/api/admin",
    tags=["Admin"],
    dependencies=[Depends(require_role(UserRole.ADMIN))],
)


def count_active_admins(db: Session) -> int:
    return (
        db.scalar(
            select(func.count(User.id)).where(
                User.role == UserRole.ADMIN,
                User.is_active.is_(True),
            )
        )
        or 0
    )


def generate_key_code(db: Session) -> str:
    for _ in range(10):
        part1 = "".join(secrets.choice(KEY_ALPHABET) for _ in range(4))
        part2 = "".join(secrets.choice(KEY_ALPHABET) for _ in range(4))
        code = f"LOGI-{part1}-{part2}"
        if db.scalar(select(RegistrationKey.id).where(RegistrationKey.key_code == code)) is None:
            return code
    raise HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail="Could not generate unique registration key",
    )


@router.get("/keys", response_model=list[RegistrationKeyOut])
def list_keys(status_filter: str | None = None, db: Session = Depends(get_db)):
    stmt = select(RegistrationKey).order_by(RegistrationKey.created_at.desc())
    now = datetime.now(timezone.utc)
    if status_filter is not None:
        if status_filter == "used":
            stmt = stmt.where(RegistrationKey.is_used.is_(True))
        elif status_filter == "expired":
            stmt = stmt.where(
                RegistrationKey.is_used.is_(False),
                RegistrationKey.expires_at <= now,
            )
        elif status_filter == "active":
            stmt = stmt.where(
                RegistrationKey.is_used.is_(False),
                RegistrationKey.expires_at > now,
            )
        else:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid key status filter",
            )
    return list(db.scalars(stmt).all())


@router.post("/keys", response_model=RegistrationKeyOut, status_code=status.HTTP_201_CREATED)
def create_key(
    data: KeyCreateRequest,
    admin: User = Depends(require_role(UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    key = RegistrationKey(
        key_code=generate_key_code(db),
        target_role=data.target_role,
        is_used=False,
        expires_at=datetime.now(timezone.utc) + timedelta(hours=data.expires_in_hours),
        created_by=admin.id,
    )
    db.add(key)
    db.commit()
    db.refresh(key)
    return key


@router.delete("/keys/{key_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_key(key_id: int, db: Session = Depends(get_db)):
    key = db.get(RegistrationKey, key_id)
    if key is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Key not found")
    if key.is_used:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot delete a used registration key",
        )
    db.delete(key)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/users", response_model=list[UserOut])
def list_users(
    role: UserRole | None = None,
    is_active: bool | None = None,
    search: str | None = None,
    db: Session = Depends(get_db),
):
    stmt = select(User).order_by(User.id.asc())
    if role is not None:
        stmt = stmt.where(User.role == role)
    if is_active is not None:
        stmt = stmt.where(User.is_active.is_(is_active))
    if search:
        pattern = f"%{search.strip()}%"
        stmt = stmt.where(or_(User.full_name.ilike(pattern), User.email.ilike(pattern)))
    return list(db.scalars(stmt).all())


@router.patch("/users/{user_id}/role", response_model=UserOut)
def update_user_role(
    user_id: int,
    data: UserRoleUpdateRequest,
    db: Session = Depends(get_db),
):
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    if (
        user.role == UserRole.ADMIN
        and user.is_active
        and data.role != UserRole.ADMIN
        and count_active_admins(db) <= 1
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot remove admin role from the only active administrator",
        )
    user.role = data.role
    db.commit()
    db.refresh(user)
    return user


@router.patch("/users/{user_id}", response_model=UserOut)
def update_user(
    user_id: int,
    data: AdminUserUpdateRequest,
    db: Session = Depends(get_db),
):
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    fields = data.model_fields_set
    if "email" in fields and data.email is not None and data.email != user.email:
        if db.scalar(select(User.id).where(User.email == data.email)) is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Email is already in use",
            )
        user.email = data.email
    if "full_name" in fields and data.full_name is not None:
        user.full_name = data.full_name
    if "phone" in fields:
        user.phone = data.phone
    db.commit()
    db.refresh(user)
    return user


@router.patch("/users/{user_id}/status", response_model=UserOut)
def update_user_status(
    user_id: int,
    data: UserStatusUpdateRequest,
    admin: User = Depends(require_role(UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    if not data.is_active:
        if user.id == admin.id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot deactivate your own account",
            )
        if user.role == UserRole.ADMIN and user.is_active and count_active_admins(db) <= 1:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot deactivate the only active administrator",
            )
    user.is_active = data.is_active
    db.commit()
    db.refresh(user)
    return user


@router.delete("/users/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_user(
    user_id: int,
    admin: User = Depends(require_role(UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    if user.id == admin.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot delete your own account",
        )
    if user.role == UserRole.ADMIN and user.is_active and count_active_admins(db) <= 1:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot delete the only active administrator",
        )

    db.execute(update(Vehicle).where(Vehicle.driver_id == user.id).values(driver_id=None))
    db.execute(update(Route).where(Route.driver_id == user.id).values(driver_id=None))
    db.execute(
        update(RegistrationKey)
        .where(RegistrationKey.created_by == user.id)
        .values(created_by=admin.id)
    )
    db.delete(user)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
