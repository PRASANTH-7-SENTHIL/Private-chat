import uuid
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, field_validator
from sqlalchemy.ext.asyncio import AsyncSession
from app.database import get_db
from app.services.user_service import (
    search_user_by_login_id,
    search_users_by_query,
    update_username,
)
from app.services.device_service import get_user_key_bundle
from app.api.v1.deps import get_current_user
from app.models.user import User

router = APIRouter()


class UpdateProfileRequest(BaseModel):
    username: str

    @field_validator("username")
    @classmethod
    def validate_username(cls, v: str) -> str:
        s = v.strip()
        if len(s) < 2 or len(s) > 64:
            raise ValueError("Username must be between 2 and 64 characters")
        return s


def _serialize_user(user: User) -> dict:
    return {
        "id": str(user.id),
        "login_id": user.login_id,
        "username": user.username,
        "status": user.status.value,
        "created_at": user.created_at.isoformat(),
    }


@router.get("/me")
async def get_me(current_user: User = Depends(get_current_user)):
    return _serialize_user(current_user)


@router.patch("/me")
async def update_me(
    body: UpdateProfileRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    updated = await update_username(db, current_user, body.username)
    await db.commit()
    return _serialize_user(updated)


@router.get("/search")
async def search_users(
    login_id: str | None = Query(default=None, min_length=1, max_length=64),
    q: str | None = Query(default=None, min_length=1, max_length=64),
    db: AsyncSession = Depends(get_db),
    current_user=Depends(get_current_user),
):
    # Flexible search by login_id or username when `q` is provided
    if q is not None:
        users = await search_users_by_query(db, q.strip())
        return [_serialize_user(u) for u in users if u.id != current_user.id]

    if login_id is None:
        raise HTTPException(status_code=400, detail="Provide login_id or q query parameter")

    user = await search_user_by_login_id(db, login_id.strip())
    if user is None:
        raise HTTPException(status_code=404, detail="User not found")
    # Never expose passwords, tokens, or private secrets
    return _serialize_user(user)


@router.get("/{user_id}/key-bundle")
async def get_key_bundle(
    user_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user=Depends(get_current_user),
):
    bundle = await get_user_key_bundle(db, user_id)
    if bundle is None:
        raise HTTPException(status_code=404, detail="Key bundle not found for user")
    return bundle
