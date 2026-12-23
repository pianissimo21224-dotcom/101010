export const CONTENT_TYPE_MAP = {
  "12": "관광지",
  "14": "문화시설",
  "15": "축제공연행사",
  "25": "여행코스",
  "28": "레포츠",
  "32": "숙박",
  "38": "쇼핑",
  "39": "음식점",
};

export const BOARD_CATEGORIES = [
  { id: "free", label: "자유" },
  { id: "review", label: "방문 후기" },
  { id: "qna", label: "질문" },
];

export const REPORT_REASONS = [
  { id: "spam", label: "스팸 / 홍보" },
  { id: "abuse", label: "욕설 / 비방" },
  { id: "privacy", label: "개인정보 노출" },
  { id: "misleading", label: "허위 정보" },
  { id: "other", label: "기타" },
];

const INTRO_FIELD_LABELS = {
  infocenter: "문의 및 안내",
  infocenterculture: "문의 및 안내",
  infocenterleports: "문의 및 안내",
  infocenterlodging: "문의 및 안내",
  infocentershopping: "문의 및 안내",
  infocenterfood: "문의 및 안내",
  infocentertourcourse: "문의 및 안내",
  sponsor1tel: "주최자 연락처",
  restdate: "쉬는날",
  restdateculture: "쉬는날",
  restdateleports: "쉬는날",
  restdateshopping: "쉬는날",
  restdatefood: "쉬는날",
  usetime: "이용시간",
  usetimeculture: "이용시간",
  usetimeleports: "이용시간",
  opentime: "영업시간",
  opentimefood: "영업시간",
  playtime: "공연시간",
  checkintime: "입실시간",
  checkouttime: "퇴실시간",
  parking: "주차시설",
  parkingculture: "주차시설",
  parkingleports: "주차시설",
  parkinglodging: "주차시설",
  parkingshopping: "주차시설",
  parkingfood: "주차시설",
  usefee: "이용요금",
  usefeeleports: "입장료",
  usetimefestival: "이용요금",
  chkbabycarriage: "유모차 대여",
  chkpet: "애완동물 동반",
  chkcreditcard: "신용카드 가능",
  firstmenu: "대표메뉴",
  treatmenu: "취급메뉴",
  eventplace: "행사장소",
  eventstartdate: "행사시작일",
  eventenddate: "행사종료일",
  distance: "코스 총거리",
  taketime: "코스 총소요시간",
};

const INTRO_SKIP_KEYS = new Set(["contentid", "contenttypeid"]);

export function extractItems(payload) {
  const body = payload?.response?.body;
  if (!body || typeof body !== "object") return [];
  const rawItems = body.items;
  if (!rawItems || typeof rawItems !== "object") return [];
  const item = rawItems.item;
  if (!item) return [];
  if (Array.isArray(item)) return item.filter((r) => r && typeof r === "object");
  if (typeof item === "object") return [item];
  return [];
}

export function extractTotalCount(payload) {
  const body = payload?.response?.body;
  if (!body || typeof body !== "object") return 0;
  const n = Number.parseInt(body.totalCount, 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function cleanHtmlText(raw) {
  if (raw === null || raw === undefined) return "";
  const decoded = String(raw)
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
  return decoded
    .split("\n")
    .map((line) => line.trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function extractHomepageUrl(raw) {
  if (!raw) return null;
  const text = String(raw).replace(/&amp;/gi, "&");
  const match = text.match(/https?:\/\/[^\s"'<>]+/i);
  if (!match) return null;
  const url = match[0].replace(/[.,);]+$/, "");
  return /^https?:\/\//i.test(url) ? url : null;
}

function toFloatOrNull(raw) {
  if (raw === null || raw === undefined || String(raw).trim() === "") return null;
  const n = Number.parseFloat(raw);
  return Number.isFinite(n) ? n : null;
}

function toUrlOrNull(raw) {
  if (!raw) return null;
  const val = String(raw).trim();
  return /^https?:\/\//i.test(val) ? val : null;
}

function pickFirst(source, keys) {
  for (const k of keys) {
    const val = cleanHtmlText(source?.[k]);
    if (val) return val;
  }
  return null;
}

export function normalizeRegions(payload) {
  return extractItems(payload)
    .map((row) => ({
      code: String(row.code ?? "").trim(),
      name: String(row.name ?? "").trim(),
    }))
    .filter((r) => r.code && r.name);
}

export function normalizePlaceList(payload, postCounts = {}) {
  const items = extractItems(payload);
  const totalCount = extractTotalCount(payload);

  const normalized = items.map((row) => {
    const contentId = String(row.contentid ?? "").trim();
    const contentTypeId = String(row.contenttypeid ?? "").trim();
    const addr1 = cleanHtmlText(row.addr1);
    const addr2 = cleanHtmlText(row.addr2);
    const address = addr2 ? `${addr1} ${addr2}`.trim() : addr1;
    const imageUrl = toUrlOrNull(row.firstimage);
    const thumbUrl = toUrlOrNull(row.firstimage2) || imageUrl;

    return {
      contentId,
      contentTypeId,
      contentTypeName: CONTENT_TYPE_MAP[contentTypeId] || "기타",
      title: cleanHtmlText(row.title),
      address,
      thumbnailUrl: thumbUrl,
      imageUrl,
      tel: cleanHtmlText(row.tel) || null,
      lat: toFloatOrNull(row.mapy),
      lng: toFloatOrNull(row.mapx),
      modifiedAt: String(row.modifiedtime ?? "").trim() || null,
      postCount: postCounts[contentId] || 0,
    };
  });

  return { items: normalized, totalCount };
}

export function normalizePlaceDetail(commonPayload, introPayload, infoPayload, imagePayload) {
  const commonItems = extractItems(commonPayload);
  if (!commonItems.length) return null;

  const c = commonItems[0];
  const contentId = String(c.contentid ?? "").trim();
  const contentTypeId = String(c.contenttypeid ?? "").trim();
  const addr1 = cleanHtmlText(c.addr1);
  const addr2 = cleanHtmlText(c.addr2);
  const address = addr2 ? `${addr1} ${addr2}`.trim() : addr1;
  const imageUrl = toUrlOrNull(c.firstimage);
  const thumbUrl = toUrlOrNull(c.firstimage2) || imageUrl;

  const place = {
    contentId,
    contentTypeId,
    contentTypeName: CONTENT_TYPE_MAP[contentTypeId] || "기타",
    title: cleanHtmlText(c.title),
    overview: cleanHtmlText(c.overview),
    address,
    zipcode: cleanHtmlText(c.zipcode) || null,
    tel: cleanHtmlText(c.tel) || null,
    homepageUrl: extractHomepageUrl(c.homepage),
    lat: toFloatOrNull(c.mapy),
    lng: toFloatOrNull(c.mapx),
    thumbnailUrl: thumbUrl,
    imageUrl,
  };

  const introItems = extractItems(introPayload);
  const introRow = introItems[0] || {};
  const checkin = cleanHtmlText(introRow.checkintime);
  const checkout = cleanHtmlText(introRow.checkouttime);
  const lodgingHours = checkin || checkout ? `입실 ${checkin} / 퇴실 ${checkout}`.replace(/^\s*\/\s*|\s*\/\s*$/g, "") : null;

  const introSummary = {
    contact: pickFirst(introRow, [
      "infocenter",
      "infocenterculture",
      "infocenterleports",
      "infocenterlodging",
      "infocentershopping",
      "infocenterfood",
      "infocentertourcourse",
      "sponsor1tel",
    ]),
    closedDays: pickFirst(introRow, [
      "restdate",
      "restdateculture",
      "restdateleports",
      "restdateshopping",
      "restdatefood",
    ]),
    hours:
      pickFirst(introRow, [
        "usetime",
        "usetimeculture",
        "usetimeleports",
        "opentime",
        "opentimefood",
        "playtime",
      ]) || lodgingHours,
    parking: pickFirst(introRow, [
      "parking",
      "parkingculture",
      "parkingleports",
      "parkinglodging",
      "parkingshopping",
      "parkingfood",
    ]),
    fee: pickFirst(introRow, ["usefee", "usefeeleports", "usetimefestival"]),
  };

  const rawFields = [];
  for (const [k, v] of Object.entries(introRow)) {
    if (INTRO_SKIP_KEYS.has(k)) continue;
    const cleaned = cleanHtmlText(v);
    if (!cleaned) continue;
    rawFields.push({
      key: k,
      label: INTRO_FIELD_LABELS[k] || k,
      value: cleaned,
    });
  }

  const extraInfos = [];
  for (const row of extractItems(infoPayload)) {
    const title = pickFirst(row, ["infoname", "roomtitle", "subname"]);
    const content = pickFirst(row, ["infotext", "roomintro", "subdetailoverview"]);
    if (title || content) {
      extraInfos.push({ title: title || "상세 안내", content: content || "" });
    }
  }

  const images = [];
  for (const row of extractItems(imagePayload)) {
    const orig = toUrlOrNull(row.originimgurl);
    const small = toUrlOrNull(row.smallimageurl);
    if (!orig && !small) continue;
    images.push({
      url: orig || small || "",
      thumbUrl: small || orig,
      caption: cleanHtmlText(row.imgname) || null,
      copyrightCode: cleanHtmlText(row.cpyrhtDivCd) || null,
    });
  }

  return {
    place,
    intro: { summary: introSummary, rawFields },
    extraInfos,
    images,
  };
}
