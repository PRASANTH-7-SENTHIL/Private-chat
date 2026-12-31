import uuid
import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_protected_routes_require_auth(client: AsyncClient):
    for path in (
        "/api/v1/users/me",
        "/api/v1/contacts",
        "/api/v1/contacts/blocked",
        "/api/v1/conversations",
        "/api/v1/devices",
    ):
        resp = await client.get(path)
        assert resp.status_code == 401, f"Expected 401 for {path}, got {resp.status_code}"


@pytest.mark.asyncio
async def test_user_search_never_leaks_secrets(client: AsyncClient):
    await client.post(
        "/api/v1/auth/register",
        json={"login_id": "sec_target", "username": "Target User", "password": "SecurePassword123!"},
    )
    r_caller = await client.post(
        "/api/v1/auth/register",
        json={"login_id": "sec_caller", "password": "SecurePassword123!"},
    )
    token = r_caller.json()["access_token"]

    resp = await client.get(
        "/api/v1/users/search?login_id=sec_target",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert "password_hash" not in body
    assert "password" not in body
    assert "access_token" not in body
    assert body["login_id"] == "sec_target"


@pytest.mark.asyncio
async def test_remove_contact_and_missing_attachment(client: AsyncClient):
    ra = await client.post(
        "/api/v1/auth/register",
        json={"login_id": "sec_a", "password": "SecurePassword123!"},
    )
    rb = await client.post(
        "/api/v1/auth/register",
        json={"login_id": "sec_b", "password": "SecurePassword123!"},
    )
    ta, tb = ra.json()["access_token"], rb.json()["access_token"]
    bob_id = rb.json()["user"]["id"]

    req = await client.post(
        "/api/v1/contacts/requests",
        json={"recipient_id": bob_id},
        headers={"Authorization": f"Bearer {ta}"},
    )
    await client.post(
        f"/api/v1/contacts/requests/{req.json()['id']}/accept",
        headers={"Authorization": f"Bearer {tb}"},
    )

    rem = await client.delete(
        f"/api/v1/contacts/{bob_id}",
        headers={"Authorization": f"Bearer {ta}"},
    )
    assert rem.status_code == 200

    contacts = await client.get("/api/v1/contacts", headers={"Authorization": f"Bearer {ta}"})
    assert not any(c["id"] == bob_id for c in contacts.json())

    # Non-existent attachment returns 404
    missing = await client.get(
        f"/api/v1/attachments/{uuid.uuid4()}",
        headers={"Authorization": f"Bearer {ta}"},
    )
    assert missing.status_code == 404
