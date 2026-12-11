import re
from datetime import datetime, timezone

from pydantic import BaseModel, ConfigDict, Field, computed_field, field_validator

from app.core.validators import validate_meaningful_text
from app.modules.auth.models import UserRole

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s.]+(?:\.[^@\s.]+)+$")


def check_email(value: str) -> str:
    email = value.strip().lower()
    if not EMAIL_RE.match(email):
        raise ValueError("Invalid email format")
    return email


def check_password(value: str) -> str:
    if len(value) < 8 or len(value) > 64:
        raise ValueError("Password must be between 8 and 64 characters")
    if not any(c.isalpha() for c in value) or not any(c.isdigit() for c in value):
        raise ValueError("Password must contain at least one letter and one digit")
    return value


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    full_name: str
    phone: str | None
    role: UserRole
    is_active: bool
    created_at: datetime


class LoginRequest(BaseModel):
    email: str
    password: str = Field(min_length=1, max_length=64)

    @field_validator("email")
    @classmethod
    def validate_email(cls, v: str) -> str:
        return check_email(v)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class RegisterRequest(BaseModel):
    key_code: str = Field(min_length=1, max_length=64)
    email: str
    full_name: str = Field(min_length=2, max_length=255)
    phone: str | None = Field(default=None, max_length=32)
    password: str

    @field_validator("key_code")
    @classmethod
    def strip_key(cls, v: str) -> str:
        code = v.strip()
        if not code:
            raise ValueError("Registration key cannot be empty")
        return code

    @field_validator("email")
    @classmethod
    def validate_email(cls, v: str) -> str:
        return check_email(v)

    @field_validator("full_name")
    @classmethod
    def strip_name(cls, v: str) -> str:
        return validate_meaningful_text(
            v,
            min_len=2,
            max_len=255,
            min_letters=2,
            label_uk="Повне ім'я",
            short_error="Full name must be at least 2 characters",
        )

    @field_validator("password")
    @classmethod
    def validate_password(cls, v: str) -> str:
        return check_password(v)


class ForgotPasswordRequest(BaseModel):
    email: str

    @field_validator("email")
    @classmethod
    def validate_email(cls, v: str) -> str:
        return check_email(v)


class ForgotPasswordResponse(BaseModel):
    message: str
    reset_token: str | None = None


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=1)
    new_password: str

    @field_validator("new_password")
    @classmethod
    def validate_password(cls, v: str) -> str:
        return check_password(v)


class MessageResponse(BaseModel):
    message: str


class ProfileUpdateRequest(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=255)
    phone: str | None = Field(default=None, max_length=32)
    current_password: str | None = Field(default=None, max_length=64)
    new_password: str | None = None

    @field_validator("full_name")
    @classmethod
    def strip_name(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return validate_meaningful_text(
            v,
            min_len=2,
            max_len=255,
            min_letters=2,
            label_uk="Повне ім'я",
            short_error="Full name must be at least 2 characters",
        )

    @field_validator("new_password")
    @classmethod
    def validate_new_password(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return check_password(v)


class KeyCreateRequest(BaseModel):
    target_role: UserRole
    expires_in_hours: int = Field(default=48, ge=1, le=720)


class RegistrationKeyOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    key_code: str
    target_role: UserRole
    is_used: bool
    expires_at: datetime
    created_by: int
    created_at: datetime

    @computed_field
    @property
    def status(self) -> str:
        if self.is_used:
            return "used"
        exp = self.expires_at
        if exp.tzinfo is None:
            exp = exp.replace(tzinfo=timezone.utc)
        if exp <= datetime.now(timezone.utc):
            return "expired"
        return "active"


class UserRoleUpdateRequest(BaseModel):
    role: UserRole


class AdminUserUpdateRequest(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=255)
    phone: str | None = Field(default=None, max_length=32)
    email: str | None = None

    @field_validator("full_name")
    @classmethod
    def strip_name(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return validate_meaningful_text(
            v,
            min_len=2,
            max_len=255,
            min_letters=2,
            label_uk="Повне ім'я",
            short_error="Full name must be at least 2 characters",
        )

    @field_validator("email")
    @classmethod
    def validate_email(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return check_email(v)


class UserStatusUpdateRequest(BaseModel):
    is_active: bool
