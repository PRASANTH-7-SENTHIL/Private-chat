import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.api.v1.deps import get_current_user
from app.models.user import User

router = APIRouter()

# Simple bounded cache: (target, text) -> translated_text
_TRANSLATION_CACHE: dict[tuple[str, str], str] = {}
MAX_CACHE_ENTRIES = 1000


class TranslateRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=4000)
    target: str = Field(default="ta", min_length=2, max_length=10)


@router.post("")
async def translate_text(
    body: TranslateRequest,
    current_user: User = Depends(get_current_user),
):
    text = body.text.strip()
    if not text:
        return {"translated": body.text, "target": body.target}

    cache_key = (body.target, text)
    if cache_key in _TRANSLATION_CACHE:
        return {"translated": _TRANSLATION_CACHE[cache_key], "target": body.target}

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get(
                "https://translate.googleapis.com/translate_a/single",
                params={
                    "client": "gtx",
                    "sl": "auto",
                    "tl": body.target,
                    "dt": "t",
                    "q": text,
                },
            )
            resp.raise_for_status()
            data = resp.json()
            translated = "".join(part[0] for part in data[0] if part and part[0])
            if not translated:
                translated = text
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Translation service unavailable: {exc}")

    if len(_TRANSLATION_CACHE) >= MAX_CACHE_ENTRIES:
        _TRANSLATION_CACHE.pop(next(iter(_TRANSLATION_CACHE)))
    _TRANSLATION_CACHE[cache_key] = translated

    return {"translated": translated, "target": body.target}
