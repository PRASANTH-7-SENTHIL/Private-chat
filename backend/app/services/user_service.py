from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, or_
from app.models.user import User


async def search_user_by_login_id(db: AsyncSession, login_id: str) -> User | None:
    result = await db.execute(select(User).where(User.login_id == login_id))
    return result.scalar_one_or_none()


async def search_users_by_query(db: AsyncSession, query: str, limit: int = 20) -> list[User]:
    pattern = f"%{query}%"
    result = await db.execute(
        select(User)
        .where(or_(User.login_id.ilike(pattern), User.username.ilike(pattern)))
        .limit(limit)
    )
    return list(result.scalars().all())


async def get_user_by_id(db: AsyncSession, user_id) -> User | None:
    result = await db.execute(select(User).where(User.id == user_id))
    return result.scalar_one_or_none()


async def update_username(db: AsyncSession, user: User, username: str) -> User:
    user.username = username.strip()
    await db.flush()
    await db.refresh(user)
    return user
