import uuid
import base64
from datetime import datetime, timezone
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from sqlalchemy.orm import selectinload
from app.models.message import Message, MessageReceipt
from app.models.device import Device
from app.models.user import User
from app.models.conversation import ConversationMember


async def persist_message(
    db: AsyncSession,
    client_message_id: str,
    conversation_id: uuid.UUID,
    sender_device_id: uuid.UUID,
    encrypted_payload: str,
    protocol_version: int,
) -> Message:
    payload_bytes = encrypted_payload.encode("utf-8") if isinstance(encrypted_payload, str) else encrypted_payload

    msg = Message(
        client_message_id=client_message_id,
        conversation_id=conversation_id,
        sender_device_id=sender_device_id,
        encrypted_payload=payload_bytes,
        protocol_version=protocol_version,
        server_sequence=int(datetime.now(timezone.utc).timestamp() * 1000),
    )
    db.add(msg)
    await db.flush()
    await db.refresh(msg)
    return msg


async def get_messages(
    db: AsyncSession,
    conversation_id: uuid.UUID,
    cursor: int | None = None,
    limit: int = 50,
) -> list[dict]:
    query = (
        select(Message, Device.user_id, User.login_id)
        .outerjoin(Device, Message.sender_device_id == Device.id)
        .outerjoin(User, Device.user_id == User.id)
        .where(Message.conversation_id == conversation_id)
    )
    if cursor:
        query = query.where(Message.server_sequence < cursor)
    query = query.order_by(Message.server_sequence.desc()).limit(limit)

    result = await db.execute(query)
    rows = result.all()

    messages = []
    for row in reversed(rows):
        msg, sender_user_id, sender_login_id = row
        payload = msg.encrypted_payload
        if isinstance(payload, bytes):
            encoded = payload.decode("utf-8")
        else:
            encoded = payload
        created_at = msg.created_at
        if created_at.tzinfo is None:
            created_at = created_at.replace(tzinfo=timezone.utc)
        messages.append({
            "id": str(msg.id),
            "client_message_id": msg.client_message_id,
            "conversation_id": str(msg.conversation_id),
            "sender_device_id": str(msg.sender_device_id),
            "sender_id": str(sender_user_id) if sender_user_id else "",
            "sender_login_id": sender_login_id or "",
            "encrypted_payload": encoded,
            "protocol_version": msg.protocol_version,
            "server_sequence": msg.server_sequence,
            "created_at": created_at.isoformat(),
            "status": "delivered",
        })
    return messages


async def upsert_receipt(
    db: AsyncSession,
    message_id: uuid.UUID,
    recipient_device_id: uuid.UUID,
    delivered: bool = False,
    read: bool = False,
) -> MessageReceipt:
    now = datetime.now(timezone.utc)
    result = await db.execute(
        select(MessageReceipt).where(
            MessageReceipt.message_id == message_id,
            MessageReceipt.recipient_device_id == recipient_device_id,
        )
    )
    receipt = result.scalar_one_or_none()
    if receipt is None:
        receipt = MessageReceipt(
            message_id=message_id,
            recipient_device_id=recipient_device_id,
            delivered_at=now if (delivered or read) else None,
            read_at=now if read else None,
        )
        db.add(receipt)
    else:
        if delivered and receipt.delivered_at is None:
            receipt.delivered_at = now
        if read:
            if receipt.delivered_at is None:
                receipt.delivered_at = now
            if receipt.read_at is None:
                receipt.read_at = now
    await db.flush()
    return receipt
