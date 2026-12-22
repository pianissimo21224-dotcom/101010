import httpx
import pytest

from app.main import create_app
from tests.conftest import make_test_settings


@pytest.mark.asyncio
async def test_post_crud_password_and_view_debounce(client: httpx.AsyncClient):
    # Create anonymous post (nickname omitted -> defaults to '익명')
    create_res = await client.post(
        "/api/v1/posts",
        json={
            "category": "free",
            "password": "secret123",
            "title": "첫 번째 익명 글입니다",
            "body": "서울 주말 나들이 코스를 추천받고 싶습니다.",
            "contentId": "126508",
            "placeTitle": "경복궁",
            "placeAddr": "서울특별시 종로구 사직로 161",
        },
        headers={"X-Forwarded-For": "203.0.113.10"},
    )
    assert create_res.status_code == 201
    created = create_res.json()
    assert created["nickname"] == "익명"
    assert created["place"]["contentId"] == "126508"
    assert "password_hash" not in created
    assert "ip_hash" not in created
    post_id = created["id"]

    # List filter by category & contentId
    list_res = await client.get("/api/v1/posts", params={"category": "free", "contentId": "126508"})
    assert list_res.status_code == 200
    assert list_res.json()["pagination"]["totalCount"] == 1

    # Detail view count debounces same IP, increments for another IP
    d1 = await client.get(f"/api/v1/posts/{post_id}", headers={"X-Forwarded-For": "203.0.113.10"})
    assert d1.status_code == 200
    assert d1.json()["viewCount"] == 1

    d2 = await client.get(f"/api/v1/posts/{post_id}", headers={"X-Forwarded-For": "203.0.113.10"})
    assert d2.json()["viewCount"] == 1  # Debounced!

    d3 = await client.get(f"/api/v1/posts/{post_id}", headers={"X-Forwarded-For": "203.0.113.11"})
    assert d3.json()["viewCount"] == 2

    # Update with wrong password -> 403
    bad_patch = await client.patch(
        f"/api/v1/posts/{post_id}",
        json={"password": "wrong-pw", "title": "수정 시도"},
    )
    assert bad_patch.status_code == 403
    assert bad_patch.json()["error"]["code"] == "INVALID_PASSWORD"

    # Update with right password -> 200
    ok_patch = await client.patch(
        f"/api/v1/posts/{post_id}",
        json={"password": "secret123", "title": "수정된 제목입니다", "category": "qna"},
    )
    assert ok_patch.status_code == 200
    assert ok_patch.json()["title"] == "수정된 제목입니다"
    assert ok_patch.json()["category"] == "qna"

    # Delete with wrong password -> 403
    bad_del = await client.request(
        "DELETE",
        f"/api/v1/posts/{post_id}",
        json={"password": "nope"},
    )
    assert bad_del.status_code == 403

    # Delete with right password -> 200 & hidden afterwards
    ok_del = await client.request(
        "DELETE",
        f"/api/v1/posts/{post_id}",
        json={"password": "secret123"},
    )
    assert ok_del.status_code == 200
    assert ok_del.json() == {"deleted": True}

    after = await client.get(f"/api/v1/posts/{post_id}")
    assert after.status_code == 404


@pytest.mark.asyncio
async def test_comments_sync_count_and_soft_delete_masking(client: httpx.AsyncClient):
    post_res = await client.post(
        "/api/v1/posts",
        json={
            "category": "qna",
            "password": "postpw",
            "title": "주차장 질문 있어요",
            "body": "주말 오전 10시쯤 주차 자리가 여유로운가요?",
        },
    )
    post_id = post_res.json()["id"]

    c_res = await client.post(
        f"/api/v1/posts/{post_id}/comments",
        json={"nickname": "현지인", "password": "compw", "body": "9시 반 전에 오셔야 여유롭습니다!"},
    )
    assert c_res.status_code == 201
    comment_id = c_res.json()["id"]

    # Post commentCount should now be 1
    detail = (await client.get(f"/api/v1/posts/{post_id}")).json()
    assert detail["commentCount"] == 1
    assert len(detail["comments"]) == 1
    assert detail["comments"][0]["nickname"] == "현지인"

    # Edit comment
    edit_res = await client.patch(
        f"/api/v1/comments/{comment_id}",
        json={"password": "compw", "body": "9시 전에 오시는 걸 추천해요!"},
    )
    assert edit_res.status_code == 200
    assert edit_res.json()["body"] == "9시 전에 오시는 걸 추천해요!"

    # Soft delete comment -> commentCount back to 0, thread slot stays masked
    del_res = await client.request(
        "DELETE",
        f"/api/v1/comments/{comment_id}",
        json={"password": "compw"},
    )
    assert del_res.status_code == 200

    detail_after = (await client.get(f"/api/v1/posts/{post_id}")).json()
    assert detail_after["commentCount"] == 0
    assert detail_after["comments"][0]["status"] == "deleted"
    assert detail_after["comments"][0]["body"] == "삭제된 댓글입니다."


@pytest.mark.asyncio
async def test_report_dedupe_and_auto_blind(client: httpx.AsyncClient):
    post_res = await client.post(
        "/api/v1/posts",
        json={
            "category": "free",
            "password": "pw1234",
            "title": "스팸 테스트 게시글",
            "body": "신고 임계치 테스트용 본문입니다.",
        },
    )
    post_id = post_res.json()["id"]

    # 1st report from IP 1
    r1 = await client.post(
        f"/api/v1/posts/{post_id}/reports",
        json={"reason": "spam", "detail": "홍보성 글"},
        headers={"X-Forwarded-For": "198.51.100.1"},
    )
    assert r1.status_code == 201
    assert r1.json() == {"reported": True, "blinded": False}

    # Duplicate report from same IP 1 -> 409 ALREADY_REPORTED
    r1_dup = await client.post(
        f"/api/v1/posts/{post_id}/reports",
        json={"reason": "abuse"},
        headers={"X-Forwarded-For": "198.51.100.1"},
    )
    assert r1_dup.status_code == 409
    assert r1_dup.json()["error"]["code"] == "ALREADY_REPORTED"

    # 2nd and 3rd reports from different IPs -> auto-blind (threshold=3 in test settings)
    r2 = await client.post(
        f"/api/v1/posts/{post_id}/reports",
        json={"reason": "spam"},
        headers={"X-Forwarded-For": "198.51.100.2"},
    )
    assert r2.json() == {"reported": True, "blinded": False}

    r3 = await client.post(
        f"/api/v1/posts/{post_id}/reports",
        json={"reason": "spam"},
        headers={"X-Forwarded-For": "198.51.100.3"},
    )
    assert r3.status_code == 201
    assert r3.json() == {"reported": True, "blinded": True}

    # Blinded post hidden from active list, masked on detail, blocks new comments
    list_after = (await client.get("/api/v1/posts")).json()
    assert list_after["pagination"]["totalCount"] == 0

    detail_blinded = (await client.get(f"/api/v1/posts/{post_id}")).json()
    assert detail_blinded["isBlinded"] is True
    assert "숨김 처리" in detail_blinded["body"]

    comment_blocked = await client.post(
        f"/api/v1/posts/{post_id}/comments",
        json={"password": "pw1234", "body": "댓글 시도"},
    )
    assert comment_blocked.status_code == 409


@pytest.mark.asyncio
async def test_rate_limit_blocks_rapid_post_spam():
    app = create_app(make_test_settings(rate_limit_enabled=True))
    async with app.router.lifespan_context(app):
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as ac:
            headers = {"X-Forwarded-For": "203.0.113.99"}
            payload = {
                "category": "free",
                "password": "pw1234",
                "title": "도배 테스트 글",
                "body": "빠르게 여러 번 글을 올려 Rate Limit를 테스트합니다.",
            }
            assert (await ac.post("/api/v1/posts", json=payload, headers=headers)).status_code == 201
            assert (await ac.post("/api/v1/posts", json=payload, headers=headers)).status_code == 201
            r3 = await ac.post("/api/v1/posts", json=payload, headers=headers)
            assert r3.status_code == 429
            assert r3.json()["error"]["code"] == "RATE_LIMIT_EXCEEDED"
            assert "retry-after" in r3.headers
