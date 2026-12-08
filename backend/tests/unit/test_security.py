from datetime import datetime, timedelta, timezone

import jwt
import pytest
from fastapi import HTTPException

from app.core.config import settings
from app.modules.auth.models import UserRole
from app.modules.auth.security import (
    JWT_ALGORITHM,
    create_access_token,
    decode_token,
    hash_password,
    verify_password,
)


def test_password_hash_and_verify():
    raw = "StrongPass123!"
    hashed_1 = hash_password(raw)
    hashed_2 = hash_password(raw)
    assert hashed_1 != raw
    assert hashed_1 != hashed_2
    assert verify_password(raw, hashed_1) is True
    assert verify_password("WrongPass123!", hashed_1) is False


def test_create_and_decode_access_token():
    token = create_access_token(user_id=7, email="u@test.ua", role=UserRole.DISPATCHER)
    payload = decode_token(token)
    assert payload["user_id"] == 7
    assert payload["email"] == "u@test.ua"
    assert payload["role"] == "dispatcher"
    assert payload["type"] == "access"


def test_decode_rejects_corrupted_token():
    with pytest.raises(HTTPException) as exc:
        decode_token("not.a.valid.jwt")
    assert exc.value.status_code == 401


def test_decode_rejects_wrong_secret():
    token = jwt.encode(
        {
            "user_id": 1,
            "type": "access",
            "exp": datetime.now(timezone.utc) + timedelta(hours=1),
        },
        "wrong-secret",
        algorithm=JWT_ALGORITHM,
    )
    with pytest.raises(HTTPException) as exc:
        decode_token(token)
    assert exc.value.status_code == 401


def test_decode_rejects_expired_token():
    expired = datetime.now(timezone.utc) - timedelta(minutes=5)
    token = jwt.encode(
        {
            "user_id": 1,
            "type": "access",
            "iat": expired - timedelta(minutes=10),
            "exp": expired,
        },
        settings.jwt_secret,
        algorithm=JWT_ALGORITHM,
    )
    with pytest.raises(HTTPException) as exc:
        decode_token(token)
    assert exc.value.status_code == 401
