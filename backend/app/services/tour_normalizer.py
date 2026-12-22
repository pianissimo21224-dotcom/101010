import html
import re
from typing import Any, Dict, List, Optional, Tuple

from app.schemas.common import CONTENT_TYPE_MAP

_BR_RE = re.compile(r"<br\s*/?>", re.IGNORECASE)
_TAG_RE = re.compile(r"<[^>]+>")
_URL_RE = re.compile(r"https?://[^\s\"'<>]+", re.IGNORECASE)
_MULTI_NEWLINE_RE = re.compile(r"\n{3,}")

INTRO_FIELD_LABELS: Dict[str, str] = {
    "infocenter": "문의 및 안내",
    "infocenterculture": "문의 및 안내",
    "infocenterleports": "문의 및 안내",
    "infocenterlodging": "문의 및 안내",
    "infocentershopping": "문의 및 안내",
    "infocenterfood": "문의 및 안내",
    "infocentertourcourse": "문의 및 안내",
    "sponsor1tel": "주최자 연락처",
    "restdate": "쉬는날",
    "restdateculture": "쉬는날",
    "restdateleports": "쉬는날",
    "restdateshopping": "쉬는날",
    "restdatefood": "쉬는날",
    "usetime": "이용시간",
    "usetimeculture": "이용시간",
    "usetimeleports": "이용시간",
    "opentime": "영업시간",
    "opentimefood": "영업시간",
    "playtime": "공연시간",
    "checkintime": "입실시간",
    "checkouttime": "퇴실시간",
    "parking": "주차시설",
    "parkingculture": "주차시설",
    "parkingleports": "주차시설",
    "parkinglodging": "주차시설",
    "parkingshopping": "주차시설",
    "parkingfood": "주차시설",
    "usefee": "이용요금",
    "usefeeleports": "입장료",
    "usetimefestival": "이용요금",
    "chkbabycarriage": "유모차 대여",
    "chkpet": "애완동물 동반",
    "chkcreditcard": "신용카드 가능",
    "firstmenu": "대표메뉴",
    "treatmenu": "취급메뉴",
    "eventplace": "행사장소",
    "eventstartdate": "행사시작일",
    "eventenddate": "행사종료일",
    "distance": "코스 총거리",
    "taketime": "코스 총소요시간",
}

INTRO_SKIP_KEYS = {"contentid", "contenttypeid"}


def extract_items(payload: Optional[Dict[str, Any]]) -> List[Dict[str, Any]]:
    if not isinstance(payload, dict):
        return []
    body = payload.get("response", {}).get("body")
    if not isinstance(body, dict):
        return []
    raw_items = body.get("items")
    if not isinstance(raw_items, dict):
        return []
    item = raw_items.get("item")
    if item is None:
        return []
    if isinstance(item, list):
        return [row for row in item if isinstance(row, dict)]
    if isinstance(item, dict):
        return [item]
    return []


def extract_total_count(payload: Optional[Dict[str, Any]]) -> int:
    if not isinstance(payload, dict):
        return 0
    body = payload.get("response", {}).get("body")
    if not isinstance(body, dict):
        return 0
    try:
        return max(0, int(body.get("totalCount", 0)))
    except (TypeError, ValueError):
        return 0


def clean_html_text(raw: Optional[Any]) -> str:
    if raw is None:
        return ""
    text = str(raw)
    text = _BR_RE.sub("\n", text)
    text = _TAG_RE.sub("", text)
    text = html.unescape(text)
    lines = [line.strip() for line in text.splitlines()]
    text = "\n".join(lines).strip()
    return _MULTI_NEWLINE_RE.sub("\n\n", text)


def extract_homepage_url(raw: Optional[Any]) -> Optional[str]:
    if not raw:
        return None
    text = html.unescape(str(raw))
    match = _URL_RE.search(text)
    if not match:
        return None
    url = match.group(0).rstrip(".,);")
    return url if url.lower().startswith(("http://", "https://")) else None


def to_float_or_none(raw: Optional[Any]) -> Optional[float]:
    if raw is None or str(raw).strip() == "":
        return None
    try:
        return float(raw)
    except (TypeError, ValueError):
        return None


def to_url_or_none(raw: Optional[Any]) -> Optional[str]:
    if not raw:
        return None
    val = str(raw).strip()
    if val.lower().startswith(("http://", "https://")):
        return val
    return None


def _pick_first_non_empty(source: Dict[str, Any], keys: Tuple[str, ...]) -> Optional[str]:
    for key in keys:
        val = clean_html_text(source.get(key))
        if val:
            return val
    return None


def normalize_regions(payload: Dict[str, Any]) -> List[Dict[str, str]]:
    items = extract_items(payload)
    results: List[Dict[str, str]] = []
    for row in items:
        code = str(row.get("code", "")).strip()
        name = str(row.get("name", "")).strip()
        if code and name:
            results.append({"code": code, "name": name})
    return results


def normalize_place_list(
    payload: Dict[str, Any],
    post_counts: Optional[Dict[str, int]] = None,
) -> Tuple[List[Dict[str, Any]], int]:
    counts = post_counts or {}
    items = extract_items(payload)
    total_count = extract_total_count(payload)

    normalized: List[Dict[str, Any]] = []
    for row in items:
        content_id = str(row.get("contentid", "")).strip()
        content_type_id = str(row.get("contenttypeid", "")).strip()
        addr1 = clean_html_text(row.get("addr1"))
        addr2 = clean_html_text(row.get("addr2"))
        address = f"{addr1} {addr2}".strip() if addr2 else addr1
        tel = clean_html_text(row.get("tel")) or None
        image_url = to_url_or_none(row.get("firstimage"))
        thumb_url = to_url_or_none(row.get("firstimage2")) or image_url

        normalized.append(
            {
                "contentId": content_id,
                "contentTypeId": content_type_id,
                "contentTypeName": CONTENT_TYPE_MAP.get(content_type_id, "기타"),
                "title": clean_html_text(row.get("title")),
                "address": address,
                "thumbnailUrl": thumb_url,
                "imageUrl": image_url,
                "tel": tel,
                "lat": to_float_or_none(row.get("mapy")),
                "lng": to_float_or_none(row.get("mapx")),
                "modifiedAt": str(row.get("modifiedtime", "")).strip() or None,
                "postCount": counts.get(content_id, 0),
            }
        )
    return normalized, total_count


def normalize_place_detail(
    common_payload: Dict[str, Any],
    intro_payload: Optional[Dict[str, Any]],
    info_payload: Optional[Dict[str, Any]],
    image_payload: Optional[Dict[str, Any]],
) -> Optional[Dict[str, Any]]:
    common_items = extract_items(common_payload)
    if not common_items:
        return None

    c = common_items[0]
    content_id = str(c.get("contentid", "")).strip()
    content_type_id = str(c.get("contenttypeid", "")).strip()
    addr1 = clean_html_text(c.get("addr1"))
    addr2 = clean_html_text(c.get("addr2"))
    address = f"{addr1} {addr2}".strip() if addr2 else addr1
    image_url = to_url_or_none(c.get("firstimage"))
    thumb_url = to_url_or_none(c.get("firstimage2")) or image_url

    place = {
        "contentId": content_id,
        "contentTypeId": content_type_id,
        "contentTypeName": CONTENT_TYPE_MAP.get(content_type_id, "기타"),
        "title": clean_html_text(c.get("title")),
        "overview": clean_html_text(c.get("overview")),
        "address": address,
        "zipcode": clean_html_text(c.get("zipcode")) or None,
        "tel": clean_html_text(c.get("tel")) or None,
        "homepageUrl": extract_homepage_url(c.get("homepage")),
        "lat": to_float_or_none(c.get("mapy")),
        "lng": to_float_or_none(c.get("mapx")),
        "thumbnailUrl": thumb_url,
        "imageUrl": image_url,
    }

    intro_items = extract_items(intro_payload)
    intro_row = intro_items[0] if intro_items else {}

    checkin = clean_html_text(intro_row.get("checkintime"))
    checkout = clean_html_text(intro_row.get("checkouttime"))
    lodging_hours = (
        f"입실 {checkin} / 퇴실 {checkout}".strip(" /") if (checkin or checkout) else None
    )

    intro_summary = {
        "contact": _pick_first_non_empty(
            intro_row,
            (
                "infocenter",
                "infocenterculture",
                "infocenterleports",
                "infocenterlodging",
                "infocentershopping",
                "infocenterfood",
                "infocentertourcourse",
                "sponsor1tel",
            ),
        ),
        "closedDays": _pick_first_non_empty(
            intro_row,
            ("restdate", "restdateculture", "restdateleports", "restdateshopping", "restdatefood"),
        ),
        "hours": _pick_first_non_empty(
            intro_row,
            (
                "usetime",
                "usetimeculture",
                "usetimeleports",
                "opentime",
                "opentimefood",
                "playtime",
            ),
        )
        or lodging_hours,
        "parking": _pick_first_non_empty(
            intro_row,
            (
                "parking",
                "parkingculture",
                "parkingleports",
                "parkinglodging",
                "parkingshopping",
                "parkingfood",
            ),
        ),
        "fee": _pick_first_non_empty(
            intro_row, ("usefee", "usefeeleports", "usetimefestival")
        ),
    }

    raw_fields: List[Dict[str, str]] = []
    for k, v in intro_row.items():
        if k in INTRO_SKIP_KEYS:
            continue
        cleaned_v = clean_html_text(v)
        if not cleaned_v:
            continue
        raw_fields.append(
            {
                "key": k,
                "label": INTRO_FIELD_LABELS.get(k, k),
                "value": cleaned_v,
            }
        )

    extra_infos: List[Dict[str, str]] = []
    for row in extract_items(info_payload):
        title = _pick_first_non_empty(row, ("infoname", "roomtitle", "subname"))
        content = _pick_first_non_empty(row, ("infotext", "roomintro", "subdetailoverview"))
        if title or content:
            extra_infos.append({"title": title or "상세 안내", "content": content or ""})

    images: List[Dict[str, Optional[str]]] = []
    for row in extract_items(image_payload):
        orig = to_url_or_none(row.get("originimgurl"))
        small = to_url_or_none(row.get("smallimageurl"))
        if not orig and not small:
            continue
        images.append(
            {
                "url": orig or small or "",
                "thumbUrl": small or orig,
                "caption": clean_html_text(row.get("imgname")) or None,
                "copyrightCode": clean_html_text(row.get("cpyrhtDivCd")) or None,
            }
        )

    return {
        "place": place,
        "intro": {
            "summary": intro_summary,
            "rawFields": raw_fields,
        },
        "extraInfos": extra_infos,
        "images": images,
    }
