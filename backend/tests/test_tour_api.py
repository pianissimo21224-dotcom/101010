from datetime import datetime, timedelta, timezone

import httpx
import pytest
import respx
from sqlalchemy import update

from app.db.models import ApiUsageDaily, TourApiCache
from app.main import create_app
from app.services.tour_client import kst_today_str
from tests.conftest import make_test_settings

BASE_TOUR = "https://apis.data.go.kr/B551011/KorService2"


def tour_ok(items, total_count=None):
    if total_count is None:
        if isinstance(items, list):
            total_count = len(items)
        elif isinstance(items, dict):
            total_count = 1
        else:
            total_count = 0
    body_items = "" if items == "" else {"item": items}
    return {
        "response": {
            "header": {"resultCode": "0000", "resultMsg": "OK"},
            "body": {
                "items": body_items,
                "numOfRows": 12,
                "pageNo": 1,
                "totalCount": total_count,
            },
        }
    }


@pytest.mark.asyncio
async def test_health_and_meta(client: httpx.AsyncClient):
    res = await client.get("/api/v1/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["database"] == "connected"
    assert body["tourApi"]["serviceKeyConfigured"] is True
    assert body["tourApi"]["remainingSoftBudget"] == 900

    meta_res = await client.get("/api/v1/meta/content-types")
    assert meta_res.status_code == 200
    meta = meta_res.json()
    assert len(meta["contentTypes"]) == 8
    assert len(meta["boardCategories"]) == 3
    assert len(meta["reportReasons"]) == 5

    # Allowlisted frontend viewer served; sensitive files strictly blocked (404)
    viewer_res = await client.get("/backend-viewer.html")
    assert viewer_res.status_code == 200
    assert (await client.get("/.env")).status_code == 404
    assert (await client.get("/backend/data/app.db")).status_code == 404


@pytest.mark.asyncio
@respx.mock
async def test_regions_caching_hits_db_on_second_call(client: httpx.AsyncClient):
    route = respx.get(f"{BASE_TOUR}/ldongCode2").mock(
        return_value=httpx.Response(
            200,
            json=tour_ok(
                [
                    {"rnum": 1, "code": "11", "name": "서울특별시"},
                    {"rnum": 2, "code": "26", "name": "부산광역시"},
                ]
            ),
        )
    )

    r1 = await client.get("/api/v1/regions")
    assert r1.status_code == 200
    d1 = r1.json()
    assert len(d1["items"]) == 2
    assert d1["items"][0] == {"code": "11", "name": "서울특별시"}
    assert d1["meta"]["cached"] is False
    assert route.call_count == 1

    r2 = await client.get("/api/v1/regions")
    assert r2.status_code == 200
    d2 = r2.json()
    assert d2["meta"]["cached"] is True
    assert d2["meta"]["stale"] is False
    assert route.call_count == 1  # No extra upstream call!

    health = (await client.get("/api/v1/health")).json()
    assert health["tourApi"]["upstreamCalls"] == 1
    assert health["tourApi"]["cacheHits"] == 1


@pytest.mark.asyncio
@respx.mock
async def test_places_list_search_normalization_and_post_counts(client: httpx.AsyncClient):
    # Seed 2 board posts for contentId=126508
    for i in range(2):
        pr = await client.post(
            "/api/v1/posts",
            json={
                "category": "review",
                "nickname": f"유저{i}",
                "password": "pw1234",
                "title": f"경복궁 방문 후기 {i}",
                "body": "날씨가 맑고 산책하기 아주 좋았습니다.",
                "contentId": "126508",
                "contentTypeId": "12",
                "placeTitle": "경복궁",
            },
        )
        assert pr.status_code == 201

    area_route = respx.get(f"{BASE_TOUR}/areaBasedList2").mock(
        return_value=httpx.Response(
            200,
            json=tour_ok(
                {
                    "contentid": "126508",
                    "contenttypeid": "12",
                    "title": "경복궁",
                    "addr1": "서울특별시 종로구 사직로 161",
                    "mapx": "126.9769",
                    "mapy": "37.5796",
                    "firstimage": "https://example.com/gyeongbok.jpg",
                    "tel": "02-3700-3900",
                    "modifiedtime": "20261201103000",
                },
                total_count=1,
            ),
        )
    )
    keyword_route = respx.get(f"{BASE_TOUR}/searchKeyword2").mock(
        return_value=httpx.Response(200, json=tour_ok("", total_count=0))
    )

    # Validation: signguCd without regnCd -> 422
    bad = await client.get("/api/v1/places", params={"signguCd": "110"})
    assert bad.status_code == 422
    assert bad.json()["error"]["code"] == "MISSING_PARENT_REGION"

    # Area list (single dict item normalized to list + postCount=2)
    res = await client.get("/api/v1/places", params={"regnCd": "11", "contentTypeId": "12"})
    assert res.status_code == 200
    body = res.json()
    assert area_route.call_count == 1
    assert body["meta"]["sourceOperation"] == "areaBasedList2"
    assert len(body["items"]) == 1
    item = body["items"][0]
    assert item["contentId"] == "126508"
    assert item["contentTypeName"] == "관광지"
    assert item["lat"] == 37.5796
    assert item["lng"] == 126.9769
    assert item["postCount"] == 2

    # Keyword search returning items="" -> normalized cleanly to []
    res_empty = await client.get("/api/v1/places", params={"q": "존재하지않는장소"})
    assert res_empty.status_code == 200
    empty_body = res_empty.json()
    assert keyword_route.call_count == 1
    assert empty_body["meta"]["sourceOperation"] == "searchKeyword2"
    assert empty_body["items"] == []
    assert empty_body["pagination"]["totalCount"] == 0


@pytest.mark.asyncio
@respx.mock
async def test_place_detail_parallel_merge_and_html_cleaning(client: httpx.AsyncClient):
    respx.get(f"{BASE_TOUR}/detailCommon2").mock(
        return_value=httpx.Response(
            200,
            json=tour_ok(
                [
                    {
                        "contentid": "126508",
                        "contenttypeid": "12",
                        "title": "경복궁",
                        "addr1": "서울특별시 종로구 사직로 161",
                        "zipcode": "03045",
                        "tel": "02-3700-3900",
                        "homepage": '<a href="https://royal.khs.go.kr" target="_blank">공식 홈페이지</a>',
                        "mapx": "126.9769",
                        "mapy": "37.5796",
                        "overview": "조선 왕조 제일의 법궁.<br/><b>가을 단풍</b>이 아름답습니다.",
                    }
                ]
            ),
        )
    )
    respx.get(f"{BASE_TOUR}/detailIntro2").mock(
        return_value=httpx.Response(
            200,
            json=tour_ok(
                [
                    {
                        "contentid": "126508",
                        "contenttypeid": "12",
                        "infocenter": "02-3700-3900",
                        "restdate": "매주 화요일",
                        "usetime": "09:00 ~ 18:00",
                        "parking": "유료 주차장 이용 가능",
                    }
                ]
            ),
        )
    )
    respx.get(f"{BASE_TOUR}/detailInfo2").mock(
        return_value=httpx.Response(
            200,
            json=tour_ok(
                [
                    {
                        "infoname": "관람 소요 시간",
                        "infotext": "약 1시간 30분<br>여유롭게 관람 가능",
                    }
                ]
            ),
        )
    )
    respx.get(f"{BASE_TOUR}/detailImage2").mock(
        return_value=httpx.Response(
            200,
            json=tour_ok(
                [
                    {
                        "originimgurl": "https://example.com/orig1.jpg",
                        "smallimageurl": "https://example.com/small1.jpg",
                        "imgname": "근정전",
                        "cpyrhtDivCd": "Type3",
                    }
                ]
            ),
        )
    )

    await client.post(
        "/api/v1/posts",
        json={
            "category": "review",
            "password": "pw1234",
            "title": "상세 페이지 연관 후기",
            "body": "야간 개장 때 다녀왔는데 정말 예뻤습니다.",
            "contentId": "126508",
            "placeTitle": "경복궁",
        },
    )

    res1 = await client.get("/api/v1/places/126508", params={"contentTypeId": "12"})
    assert res1.status_code == 200
    d1 = res1.json()
    assert d1["place"]["homepageUrl"] == "https://royal.khs.go.kr"
    assert d1["place"]["overview"] == "조선 왕조 제일의 법궁.\n가을 단풍이 아름답습니다."
    assert d1["intro"]["summary"]["closedDays"] == "매주 화요일"
    assert d1["extraInfos"][0]["title"] == "관람 소요 시간"
    assert d1["images"][0]["caption"] == "근정전"
    assert d1["community"]["postCount"] == 1
    assert len(d1["community"]["recentPosts"]) == 1
    assert d1["meta"]["cachedParts"] == []

    # Second call should serve all 4 parts from cache
    res2 = await client.get("/api/v1/places/126508", params={"contentTypeId": "12"})
    assert res2.status_code == 200
    d2 = res2.json()
    assert set(d2["meta"]["cachedParts"]) == {
        "detailCommon2",
        "detailIntro2",
        "detailInfo2",
        "detailImage2",
    }


@pytest.mark.asyncio
@respx.mock
async def test_quota_guard_and_stale_fallback():
    app = create_app(make_test_settings(tour_api_soft_limit=1))
    async with app.router.lifespan_context(app):
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as ac:
            respx.get(f"{BASE_TOUR}/ldongCode2").mock(
                return_value=httpx.Response(
                    200,
                    json=tour_ok([{"code": "11", "name": "서울특별시"}]),
                )
            )

            # 1st call populates cache and hits soft_limit=1
            r1 = await ac.get("/api/v1/regions")
            assert r1.status_code == 200

            # Force cache expiry in DB
            async with app.state.session_factory() as db:
                await db.execute(
                    update(TourApiCache).values(
                        expires_at=datetime.now(timezone.utc) - timedelta(hours=1)
                    )
                )
                await db.commit()

            # Expired cache + quota reached -> stale fallback (200 with stale=True)
            r2 = await ac.get("/api/v1/regions")
            assert r2.status_code == 200
            assert r2.json()["meta"]["stale"] is True

            # Uncached query + quota reached -> 503 TOUR_API_QUOTA_GUARD
            r3 = await ac.get("/api/v1/regions", params={"regnCd": "26"})
            assert r3.status_code == 503
            assert r3.json()["error"]["code"] == "TOUR_API_QUOTA_GUARD"

            # Verify usage stats recorded stale fallback
            async with app.state.session_factory() as db:
                usage = await db.get(ApiUsageDaily, kst_today_str())
                assert usage is not None
                assert usage.upstream_calls == 1
                assert usage.stale_fallbacks == 1


@pytest.mark.asyncio
@respx.mock
async def test_missing_key_and_invalid_key_error_handling():
    app_no_key = create_app(make_test_settings(tour_api_service_key=""))
    async with app_no_key.router.lifespan_context(app_no_key):
        transport = httpx.ASGITransport(app=app_no_key)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as ac:
            r = await ac.get("/api/v1/regions")
            assert r.status_code == 503
            assert r.json()["error"]["code"] == "TOUR_API_KEY_NOT_CONFIGURED"

    app_bad_key = create_app(make_test_settings(tour_api_service_key="wrong"))
    async with app_bad_key.router.lifespan_context(app_bad_key):
        respx.get(f"{BASE_TOUR}/ldongCode2").mock(
            return_value=httpx.Response(
                200,
                text="<OpenAPI_ServiceResponse><errMsg>SERVICE_KEY_IS_NOT_REGISTERED_ERROR</errMsg></OpenAPI_ServiceResponse>",
            )
        )
        transport = httpx.ASGITransport(app=app_bad_key)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as ac:
            r = await ac.get("/api/v1/regions")
            assert r.status_code == 502
            assert r.json()["error"]["code"] == "TOUR_API_INVALID_KEY"


@pytest.mark.asyncio
async def test_dev_service_key_endpoint_guards():
    app_disabled = create_app(make_test_settings(dev_key_setup_enabled=False))
    async with app_disabled.router.lifespan_context(app_disabled):
        transport = httpx.ASGITransport(app=app_disabled)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as ac:
            r = await ac.post(
                "/api/v1/dev/service-key",
                json={"serviceKey": "a" * 40},
            )
            assert r.status_code == 403
            assert r.json()["error"]["code"] == "DEV_LOCAL_ONLY"
