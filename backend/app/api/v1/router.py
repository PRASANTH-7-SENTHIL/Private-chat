from fastapi import APIRouter
from app.api.v1 import auth, users, contacts, conversations, devices, attachments, translate

api_router = APIRouter()
api_router.include_router(auth.router, prefix="/auth", tags=["auth"])
api_router.include_router(users.router, prefix="/users", tags=["users"])
api_router.include_router(contacts.router, prefix="/contacts", tags=["contacts"])
api_router.include_router(conversations.router, prefix="/conversations", tags=["conversations"])
api_router.include_router(devices.router, prefix="/devices", tags=["devices"])
api_router.include_router(attachments.router, prefix="/attachments", tags=["attachments"])
api_router.include_router(translate.router, prefix="/translate", tags=["translate"])
