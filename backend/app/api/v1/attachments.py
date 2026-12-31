import hashlib
import os
import re
import uuid
from pathlib import Path
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.deps import get_current_user
from app.config import get_settings
from app.database import get_db
from app.models.attachment import Attachment
from app.models.user import User
from app.services.conversation_service import is_member

router = APIRouter()
settings = get_settings()

MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB
ALLOWED_CONTENT_TYPES = {
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/gif",
    "application/pdf",
    "text/plain",
    "text/csv",
    "application/json",
    "application/zip",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "audio/webm",
    "audio/ogg",
    "audio/mpeg",
    "audio/wav",
}


def _sanitize_filename(name: str) -> str:
    base = os.path.basename(name or "file")
    cleaned = re.sub(r"[^a-zA-Z0-9._-]", "_", base)
    return cleaned[:200] or "file"


def _upload_root() -> Path:
    root = Path(settings.local_upload_dir).resolve()
    root.mkdir(parents=True, exist_ok=True)
    return root


@router.post("", status_code=201)
async def upload_attachment(
    conversation_id: uuid.UUID = Form(...),
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not await is_member(db, conversation_id, current_user.id):
        raise HTTPException(status_code=403, detail="Not a member of this conversation")

    content_type = (file.content_type or "application/octet-stream").lower()
    if content_type not in ALLOWED_CONTENT_TYPES:
        raise HTTPException(status_code=400, detail=f"Unsupported file type: {content_type}")

    data = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(data) == 0:
        raise HTTPException(status_code=400, detail="Empty file is not allowed")
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="File exceeds maximum allowed size (10 MB)")

    safe_name = _sanitize_filename(file.filename or "file")
    sha256_hex = hashlib.sha256(data).hexdigest()
    object_key = f"{conversation_id}/{uuid.uuid4().hex}_{safe_name}"

    target_path = _upload_root() / object_key
    target_path.parent.mkdir(parents=True, exist_ok=True)
    target_path.write_bytes(data)

    attachment = Attachment(
        conversation_id=conversation_id,
        uploader_id=current_user.id,
        object_key=object_key,
        filename=safe_name,
        content_type=content_type,
        size_bytes=len(data),
        sha256=sha256_hex,
    )
    db.add(attachment)
    await db.commit()
    await db.refresh(attachment)

    return {
        "id": str(attachment.id),
        "conversation_id": str(attachment.conversation_id),
        "filename": attachment.filename,
        "content_type": attachment.content_type,
        "size_bytes": attachment.size_bytes,
        "sha256": attachment.sha256,
        "created_at": attachment.created_at.isoformat(),
    }


@router.get("/{attachment_id}")
async def download_attachment(
    attachment_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    res = await db.execute(select(Attachment).where(Attachment.id == attachment_id))
    attachment = res.scalar_one_or_none()
    if attachment is None:
        raise HTTPException(status_code=404, detail="Attachment not found")

    if not await is_member(db, attachment.conversation_id, current_user.id):
        raise HTTPException(status_code=403, detail="Not authorized to access this attachment")

    root = _upload_root()
    target = (root / attachment.object_key).resolve()
    if root not in target.parents or not target.is_file():
        raise HTTPException(status_code=404, detail="Attachment file not found")

    return FileResponse(
        path=target,
        media_type=attachment.content_type,
        filename=attachment.filename,
    )
