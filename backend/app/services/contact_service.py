import uuid
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, and_, or_, delete
from sqlalchemy.orm import selectinload
from app.models.contact import ContactRequest, ContactStatus, Contact, BlockedUser
from app.models.user import User


async def send_contact_request(
    db: AsyncSession,
    sender_id: uuid.UUID,
    recipient_id: uuid.UUID,
) -> ContactRequest:
    if sender_id == recipient_id:
        raise ValueError("Cannot send a contact request to yourself")

    # Reject if either user has blocked the other
    blocked = await db.execute(
        select(BlockedUser).where(
            or_(
                and_(BlockedUser.blocker_id == sender_id, BlockedUser.blocked_id == recipient_id),
                and_(BlockedUser.blocker_id == recipient_id, BlockedUser.blocked_id == sender_id),
            )
        )
    )
    if blocked.scalar_one_or_none() is not None:
        raise ValueError("Cannot send request")

    result = await db.execute(
        select(ContactRequest).where(
            or_(
                and_(ContactRequest.sender_id == sender_id, ContactRequest.recipient_id == recipient_id),
                and_(ContactRequest.sender_id == recipient_id, ContactRequest.recipient_id == sender_id),
            )
        )
    )
    existing = result.scalar_one_or_none()
    if existing:
        if existing.status == ContactStatus.accepted:
            raise ValueError("Already connected")
        if existing.status == ContactStatus.pending:
            raise ValueError("Request already pending")
        if existing.status == ContactStatus.blocked:
            raise ValueError("Cannot send request")

    req = ContactRequest(sender_id=sender_id, recipient_id=recipient_id)
    db.add(req)
    await db.flush()
    await db.refresh(req)
    return req


async def get_contact_requests(
    db: AsyncSession,
    user_id: uuid.UUID,
) -> list[ContactRequest]:
    result = await db.execute(
        select(ContactRequest)
        .options(selectinload(ContactRequest.sender), selectinload(ContactRequest.recipient))
        .where(
            or_(
                ContactRequest.sender_id == user_id,
                ContactRequest.recipient_id == user_id,
            )
        ).order_by(ContactRequest.created_at.desc())
    )
    return list(result.scalars().all())


async def accept_request(
    db: AsyncSession,
    request_id: uuid.UUID,
    user_id: uuid.UUID,
) -> ContactRequest:
    result = await db.execute(
        select(ContactRequest).where(
            ContactRequest.id == request_id,
            ContactRequest.recipient_id == user_id,
            ContactRequest.status == ContactStatus.pending,
        )
    )
    req = result.scalar_one_or_none()
    if req is None:
        raise ValueError("Request not found or not authorized")
    req.status = ContactStatus.accepted

    # Ensure mutual Contact rows exist in the contacts table
    for owner_id, peer_id in ((req.sender_id, req.recipient_id), (req.recipient_id, req.sender_id)):
        exists = await db.execute(
            select(Contact).where(Contact.user_id == owner_id, Contact.contact_user_id == peer_id)
        )
        if exists.scalar_one_or_none() is None:
            db.add(Contact(user_id=owner_id, contact_user_id=peer_id))

    await db.flush()
    return req


async def reject_request(
    db: AsyncSession,
    request_id: uuid.UUID,
    user_id: uuid.UUID,
) -> ContactRequest:
    result = await db.execute(
        select(ContactRequest).where(
            ContactRequest.id == request_id,
            ContactRequest.recipient_id == user_id,
            ContactRequest.status == ContactStatus.pending,
        )
    )
    req = result.scalar_one_or_none()
    if req is None:
        raise ValueError("Request not found or not authorized")
    req.status = ContactStatus.rejected
    await db.flush()
    return req


async def get_accepted_contacts(
    db: AsyncSession,
    user_id: uuid.UUID,
) -> list[User]:
    # Prefer normalized contacts table, also include legacy accepted ContactRequests
    c_res = await db.execute(
        select(Contact.contact_user_id).where(Contact.user_id == user_id)
    )
    contact_ids = set(c_res.scalars().all())

    result = await db.execute(
        select(ContactRequest).where(
            or_(
                ContactRequest.sender_id == user_id,
                ContactRequest.recipient_id == user_id,
            ),
            ContactRequest.status == ContactStatus.accepted,
        )
    )
    for r in result.scalars().all():
        contact_ids.add(r.recipient_id if r.sender_id == user_id else r.sender_id)

    if not contact_ids:
        return []
    users_result = await db.execute(select(User).where(User.id.in_(list(contact_ids))))
    return list(users_result.scalars().all())


async def remove_contact(
    db: AsyncSession,
    user_id: uuid.UUID,
    contact_id: uuid.UUID,
) -> None:
    await db.execute(
        delete(Contact).where(
            or_(
                and_(Contact.user_id == user_id, Contact.contact_user_id == contact_id),
                and_(Contact.user_id == contact_id, Contact.contact_user_id == user_id),
            )
        )
    )
    await db.execute(
        delete(ContactRequest).where(
            or_(
                and_(ContactRequest.sender_id == user_id, ContactRequest.recipient_id == contact_id),
                and_(ContactRequest.sender_id == contact_id, ContactRequest.recipient_id == user_id),
            ),
            ContactRequest.status == ContactStatus.accepted,
        )
    )
    await db.flush()


async def block_contact(
    db: AsyncSession,
    blocker_id: uuid.UUID,
    blocked_id: uuid.UUID,
) -> None:
    if blocker_id == blocked_id:
        raise ValueError("Cannot block yourself")

    # Remove mutual contacts
    await remove_contact(db, blocker_id, blocked_id)

    # Record in blocked_users
    b_res = await db.execute(
        select(BlockedUser).where(
            BlockedUser.blocker_id == blocker_id, BlockedUser.blocked_id == blocked_id
        )
    )
    if b_res.scalar_one_or_none() is None:
        db.add(BlockedUser(blocker_id=blocker_id, blocked_id=blocked_id))

    result = await db.execute(
        select(ContactRequest).where(
            or_(
                and_(ContactRequest.sender_id == blocker_id, ContactRequest.recipient_id == blocked_id),
                and_(ContactRequest.sender_id == blocked_id, ContactRequest.recipient_id == blocker_id),
            )
        )
    )
    req = result.scalar_one_or_none()
    if req:
        req.status = ContactStatus.blocked
    else:
        db.add(ContactRequest(
            sender_id=blocker_id,
            recipient_id=blocked_id,
            status=ContactStatus.blocked,
        ))
    await db.flush()


async def unblock_contact(
    db: AsyncSession,
    blocker_id: uuid.UUID,
    blocked_id: uuid.UUID,
) -> None:
    await db.execute(
        delete(BlockedUser).where(
            BlockedUser.blocker_id == blocker_id,
            BlockedUser.blocked_id == blocked_id,
        )
    )
    await db.execute(
        delete(ContactRequest).where(
            ContactRequest.sender_id == blocker_id,
            ContactRequest.recipient_id == blocked_id,
            ContactRequest.status == ContactStatus.blocked,
        )
    )
    await db.flush()


async def get_blocked_users(
    db: AsyncSession,
    user_id: uuid.UUID,
) -> list[User]:
    res = await db.execute(
        select(User)
        .join(BlockedUser, BlockedUser.blocked_id == User.id)
        .where(BlockedUser.blocker_id == user_id)
    )
    return list(res.scalars().all())
