import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_profile_and_flexible_search(client: AsyncClient):
    r1 = await client.post(
        "/api/v1/auth/register",
        json={"username": "Alice Example", "login_id": "alice_p6", "password": "SecurePassword123!"},
    )
    assert r1.status_code == 201
    token_a = r1.json()["access_token"]
    assert r1.json()["user"]["username"] == "Alice Example"

    r2 = await client.post(
        "/api/v1/auth/register",
        json={"username": "Bob Builder", "login_id": "bob_p6", "password": "SecurePassword123!"},
    )
    assert r2.status_code == 201
    bob_id = r2.json()["user"]["id"]

    # Read and update own profile
    me = await client.get("/api/v1/users/me", headers={"Authorization": f"Bearer {token_a}"})
    assert me.status_code == 200
    assert me.json()["username"] == "Alice Example"

    upd = await client.patch(
        "/api/v1/users/me",
        json={"username": "Alice Updated"},
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert upd.status_code == 200
    assert upd.json()["username"] == "Alice Updated"

    # Search by username substring (?q=)
    s = await client.get(
        "/api/v1/users/search?q=Builder",
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert s.status_code == 200
    results = s.json()
    assert any(u["id"] == bob_id for u in results)


@pytest.mark.asyncio
async def test_contact_block_unblock_remove_and_logout_all(client: AsyncClient):
    ra = await client.post(
        "/api/v1/auth/register",
        json={"login_id": "alice_blk", "password": "SecurePassword123!"},
    )
    rb = await client.post(
        "/api/v1/auth/register",
        json={"login_id": "bob_blk", "password": "SecurePassword123!"},
    )
    ta, tb = ra.json()["access_token"], rb.json()["access_token"]
    bob_id = rb.json()["user"]["id"]

    # Send & accept request
    req = await client.post(
        "/api/v1/contacts/requests",
        json={"recipient_id": bob_id},
        headers={"Authorization": f"Bearer {ta}"},
    )
    req_id = req.json()["id"]
    acc = await client.post(
        f"/api/v1/contacts/requests/{req_id}/accept",
        headers={"Authorization": f"Bearer {tb}"},
    )
    assert acc.status_code == 200

    # Block Bob -> removed from contacts and appears in blocked list
    blk = await client.post(
        f"/api/v1/contacts/{bob_id}/block",
        headers={"Authorization": f"Bearer {ta}"},
    )
    assert blk.status_code == 200
    blocked_list = await client.get(
        "/api/v1/contacts/blocked",
        headers={"Authorization": f"Bearer {ta}"},
    )
    assert any(u["id"] == bob_id for u in blocked_list.json())

    contacts_after_block = await client.get(
        "/api/v1/contacts",
        headers={"Authorization": f"Bearer {ta}"},
    )
    assert not any(c["id"] == bob_id for c in contacts_after_block.json())

    # Unblock Bob
    unblk = await client.post(
        f"/api/v1/contacts/{bob_id}/unblock",
        headers={"Authorization": f"Bearer {ta}"},
    )
    assert unblk.status_code == 200
    blocked_after = await client.get(
        "/api/v1/contacts/blocked",
        headers={"Authorization": f"Bearer {ta}"},
    )
    assert not any(u["id"] == bob_id for u in blocked_after.json())

    # Logout all sessions
    lo = await client.post(
        "/api/v1/auth/logout-all",
        headers={"Authorization": f"Bearer {ta}"},
    )
    assert lo.status_code == 200


@pytest.mark.asyncio
async def test_attachment_upload_download_and_auth(client: AsyncClient):
    ra = await client.post(
        "/api/v1/auth/register",
        json={"login_id": "alice_att", "password": "SecurePassword123!"},
    )
    rb = await client.post(
        "/api/v1/auth/register",
        json={"login_id": "bob_att", "password": "SecurePassword123!"},
    )
    rc = await client.post(
        "/api/v1/auth/register",
        json={"login_id": "eve_att", "password": "SecurePassword123!"},
    )
    ta, tb, tc = ra.json()["access_token"], rb.json()["access_token"], rc.json()["access_token"]
    bob_id = rb.json()["user"]["id"]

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

    # Reject disallowed MIME type
    bad = await client.post(
        "/api/v1/attachments",
        data={"conversation_id": conv_id},
        files={"file": ("bad.exe", b"MZ", "application/x-msdownload")},
        headers={"Authorization": f"Bearer {ta}"},
    )
    assert bad.status_code == 400

    # Upload valid text attachment
    up = await client.post(
        "/api/v1/attachments",
        data={"conversation_id": conv_id},
        files={"file": ("hello.txt", b"hello attachment", "text/plain")},
        headers={"Authorization": f"Bearer {ta}"},
    )
    assert up.status_code == 201
    att_id = up.json()["id"]

    # Bob (member) can download
    dl_b = await client.get(
        f"/api/v1/attachments/{att_id}",
        headers={"Authorization": f"Bearer {tb}"},
    )
    assert dl_b.status_code == 200
    assert dl_b.content == b"hello attachment"

    # Eve (non-member) is rejected with 403
    dl_c = await client.get(
        f"/api/v1/attachments/{att_id}",
        headers={"Authorization": f"Bearer {tc}"},
    )
    assert dl_c.status_code == 403
