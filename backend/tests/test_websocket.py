import asyncio
import json
import uuid
import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.websocket.handler import handle_websocket
from app.websocket.ticket import ticket_store


class FakeWebSocket:
    """In-memory WebSocket double running on the same event loop as handle_websocket."""

    def __init__(self):
        self.incoming: asyncio.Queue[str] = asyncio.Queue()
        self.outgoing: asyncio.Queue[str] = asyncio.Queue()
        self.accepted = False

    async def accept(self):
        self.accepted = True

    async def receive_text(self) -> str:
        from fastapi import WebSocketDisconnect
        msg = await self.incoming.get()
        if msg == "__DISCONNECT__":
            raise WebSocketDisconnect()
        return msg

    async def send_text(self, data: str):
        await self.outgoing.put(data)

    async def push(self, event_type: str, payload: dict):
        await self.incoming.put(json.dumps({"type": event_type, "payload": payload}))

    async def recv_event(self, timeout: float = 2.0) -> dict:
        raw = await asyncio.wait_for(self.outgoing.get(), timeout=timeout)
        return json.loads(raw)

    async def close_client(self):
        await self.incoming.put("__DISCONNECT__")


@pytest.mark.asyncio
async def test_health_check(client: AsyncClient):
    resp = await client.get("/health")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok", "version": "1.0.0"}


def test_ws_ticket_is_single_use():
    ticket = ticket_store.issue_ticket(user_id=str(uuid.uuid4()), device_id="dev-1")
    first = ticket_store.consume_ticket(ticket)
    second = ticket_store.consume_ticket(ticket)
    assert first is not None
    assert first[1] == "dev-1"
    assert second is None


@pytest.mark.asyncio
async def test_two_user_websocket_messaging_typing_sync_and_auth(client: AsyncClient, engine):
    session_factory = async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)

    # Register Alice, Bob, and unauthorized Eve
    ra = await client.post("/api/v1/auth/register", json={"login_id": "ws_alice", "password": "SecurePassword123!"})
    rb = await client.post("/api/v1/auth/register", json={"login_id": "ws_bob", "password": "SecurePassword123!"})
    rc = await client.post("/api/v1/auth/register", json={"login_id": "ws_eve", "password": "SecurePassword123!"})
    assert ra.status_code == 201 and rb.status_code == 201 and rc.status_code == 201

    alice_id = ra.json()["user"]["id"]
    bob_id = rb.json()["user"]["id"]
    eve_id = rc.json()["user"]["id"]
    ta, tb = ra.json()["access_token"], rb.json()["access_token"]

    # Connect Alice & Bob and open conversation
    req = await client.post(
        "/api/v1/contacts/requests",
        json={"recipient_id": bob_id},
        headers={"Authorization": f"Bearer {ta}"},
    )
    await client.post(
        f"/api/v1/contacts/requests/{req.json()['id']}/accept",
        headers={"Authorization": f"Bearer {tb}"},
    )
    conv = await client.post(
        "/api/v1/conversations",
        json={"participant_id": bob_id},
        headers={"Authorization": f"Bearer {ta}"},
    )
    conv_id = conv.json()["id"]

    ws_a, ws_b, ws_c = FakeWebSocket(), FakeWebSocket(), FakeWebSocket()

    async with session_factory() as db_a, session_factory() as db_b, session_factory() as db_c:
        task_a = asyncio.create_task(handle_websocket(ws_a, alice_id, "", db_a))
        task_b = asyncio.create_task(handle_websocket(ws_b, bob_id, "", db_b))
        task_c = asyncio.create_task(handle_websocket(ws_c, eve_id, "", db_c))

        try:
            # Give handlers a tick to accept and register presence
            await asyncio.sleep(0.05)

            # 1. Typing indicator Alice -> Bob
            await ws_a.push("typing.start", {"conversation_id": conv_id})
            seen_typing = False
            for _ in range(5):
                evt = await ws_b.recv_event()
                if evt["type"] == "typing.start":
                    assert evt["payload"]["conversation_id"] == conv_id
                    seen_typing = True
                    break
            assert seen_typing

            # 2. Message send Alice -> ACK + delivered + Bob receives message.new
            client_msg_id = str(uuid.uuid4())
            await ws_a.push("message.send", {
                "client_message_id": client_msg_id,
                "conversation_id": conv_id,
                "encrypted_payload": "E2EE_V2:dummy_ciphertext_payload",
                "protocol_version": 2,
            })

            got_ack = False
            got_delivered = False
            for _ in range(5):
                evt = await ws_a.recv_event()
                if evt["type"] == "message.ack" and evt["payload"]["client_message_id"] == client_msg_id:
                    got_ack = True
                elif evt["type"] == "message.delivered" and evt["payload"]["client_message_id"] == client_msg_id:
                    got_delivered = True
                if got_ack and got_delivered:
                    break
            assert got_ack
            assert got_delivered

            got_new = False
            for _ in range(5):
                evt = await ws_b.recv_event()
                if evt["type"] == "message.new" and evt["payload"]["client_message_id"] == client_msg_id:
                    assert evt["payload"]["encrypted_payload"] == "E2EE_V2:dummy_ciphertext_payload"
                    got_new = True
                    break
            assert got_new

            # 3. conversation.sync returns persisted message
            await ws_b.push("conversation.sync", {})
            synced_ids = set()
            for _ in range(10):
                evt = await ws_b.recv_event()
                if evt["type"] == "message.new":
                    synced_ids.add(evt["payload"]["client_message_id"])
                elif evt["type"] == "sync.complete":
                    break
            assert client_msg_id in synced_ids

            # 4. Unauthorized Eve is rejected when attempting message.send into A<->B
            await ws_c.push("message.send", {
                "client_message_id": str(uuid.uuid4()),
                "conversation_id": conv_id,
                "encrypted_payload": "E2EE_V2:evil",
                "protocol_version": 2,
            })
            err_evt = await ws_c.recv_event()
            assert err_evt["type"] == "error"
            assert "Unauthorized" in err_evt["payload"]["message"]
        finally:
            await ws_a.close_client()
            await ws_b.close_client()
            await ws_c.close_client()
            await asyncio.gather(task_a, task_b, task_c, return_exceptions=True)
