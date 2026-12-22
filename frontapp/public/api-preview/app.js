(() => {
  const DATA = window.TOUR_API_DATA;

  const state = {
    selectedId: "areaBasedList2",
    activeTab: "structure",
    previewView: "visual",
    codeLang: "curl",
    searchQuery: "",
    keyMode: "decoding",
    serviceKey: "",
    includeKeyInCopy: false,
    mobileOs: "ETC",
    mobileApp: "TourPreview",
    responseType: "json",
    paramValues: {},
    liveDataByEndpoint: {},
    liveErrorByEndpoint: {},
    isLoading: false
  };

  // Initialize default param values for each endpoint
  DATA.endpoints.forEach((ep) => {
    state.paramValues[ep.id] = {};
    ep.params.forEach((p) => {
      state.paramValues[ep.id][p.name] = p.default ?? "";
    });
  });

  const els = {
    serviceKeyInput: document.getElementById("serviceKeyInput"),
    toggleKeyVisibility: document.getElementById("toggleKeyVisibility"),
    clearKeyBtn: document.getElementById("clearKeyBtn"),
    mobileOsSelect: document.getElementById("mobileOsSelect"),
    mobileAppInput: document.getElementById("mobileAppInput"),
    responseTypeSelect: document.getElementById("responseTypeSelect"),
    endpointSearch: document.getElementById("endpointSearch"),
    endpointList: document.getElementById("endpointList"),
    detailGroupBadge: document.getElementById("detailGroupBadge"),
    detailNewBadge: document.getElementById("detailNewBadge"),
    detailEndpointName: document.getElementById("detailEndpointName"),
    detailKoreanTitle: document.getElementById("detailKoreanTitle"),
    detailDescription: document.getElementById("detailDescription"),
    detailNotes: document.getElementById("detailNotes"),
    runLiveBtn: document.getElementById("runLiveBtn"),
    resetSampleBtn: document.getElementById("resetSampleBtn"),
    includeKeyInCopy: document.getElementById("includeKeyInCopy"),
    copyUrlBtn: document.getElementById("copyUrlBtn"),
    liveUrlCode: document.getElementById("liveUrlCode"),
    paramsForm: document.getElementById("paramsForm"),
    resetParamsBtn: document.getElementById("resetParamsBtn"),
    responseStatusPill: document.getElementById("responseStatusPill"),
    liveErrorBanner: document.getElementById("liveErrorBanner"),
    visualPreviewContainer: document.getElementById("visualPreviewContainer"),
    jsonPreviewContainer: document.getElementById("jsonPreviewContainer"),
    jsonCodeOutput: document.getElementById("jsonCodeOutput"),
    copyJsonBtn: document.getElementById("copyJsonBtn"),
    schemaPreviewContainer: document.getElementById("schemaPreviewContainer"),
    responseFieldsTable: document.getElementById("responseFieldsTable"),
    codeSnippetOutput: document.getElementById("codeSnippetOutput"),
    codeSnippetTip: document.getElementById("codeSnippetTip"),
    copySnippetBtn: document.getElementById("copySnippetBtn"),
    contentTypeTable: document.getElementById("contentTypeTable"),
    gotchaList: document.getElementById("gotchaList"),
    toast: document.getElementById("toast")
  };

  let toastTimer = null;

  function showToast(message) {
    els.toast.textContent = message;
    els.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.hidden = true;
    }, 2200);
  }

  function getSelectedEndpoint() {
    return DATA.endpoints.find((ep) => ep.id === state.selectedId) || DATA.endpoints[0];
  }

  function getGroupLabel(groupId) {
    const g = DATA.groups.find((item) => item.id === groupId);
    return g ? g.label : groupId;
  }

  function buildRequestUrl(ep, options = {}) {
    const includeActualKey = Boolean(options.includeActualKey);
    const trimmedKey = state.serviceKey.trim();
    const parts = [];

    if (includeActualKey && trimmedKey) {
      const encodedKey =
        state.keyMode === "encoding" ? trimmedKey : encodeURIComponent(trimmedKey);
      parts.push(`serviceKey=${encodedKey}`);
    } else {
      parts.push("serviceKey=YOUR_SERVICE_KEY");
    }

    parts.push(`MobileOS=${encodeURIComponent(state.mobileOs || "ETC")}`);
    parts.push(`MobileApp=${encodeURIComponent(state.mobileApp.trim() || "TourPreview")}`);
    parts.push(`_type=${encodeURIComponent(state.responseType || "json")}`);

    const vals = state.paramValues[ep.id] || {};
    ep.params.forEach((p) => {
      const raw = String(vals[p.name] ?? "").trim();
      if (raw !== "") {
        parts.push(`${encodeURIComponent(p.name)}=${encodeURIComponent(raw)}`);
      }
    });

    return `${DATA.baseUrl}/${ep.id}?${parts.join("&")}`;
  }

  function extractItems(payload) {
    const body = payload?.response?.body;
    const rawItems = body?.items;
    if (!rawItems || typeof rawItems !== "object") return [];
    const item = rawItems.item;
    if (!item) return [];
    return Array.isArray(item) ? item : [item];
  }

  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    Object.entries(attrs).forEach(([k, v]) => {
      if (k === "className") node.className = v;
      else if (k === "textContent") node.textContent = v;
      else if (v !== null && v !== undefined && v !== false) node.setAttribute(k, String(v));
    });
    const list = Array.isArray(children) ? children : [children];
    list.forEach((child) => {
      if (child === null || child === undefined || child === false) return;
      node.appendChild(typeof child === "string" ? document.createTextNode(child) : child);
    });
    return node;
  }

  function renderSidebar() {
    const q = state.searchQuery.trim().toLowerCase();
    els.endpointList.replaceChildren();

    let totalMatches = 0;
    DATA.groups.forEach((group) => {
      const items = DATA.endpoints.filter((ep) => {
        if (ep.group !== group.id) return false;
        if (!q) return true;
        return (
          ep.id.toLowerCase().includes(q) ||
          ep.koreanTitle.toLowerCase().includes(q) ||
          ep.description.toLowerCase().includes(q)
        );
      });
      if (!items.length) return;
      totalMatches += items.length;

      const groupWrap = el("div");
      groupWrap.appendChild(
        el("div", { className: "nav-group-label" }, [
          el("span", { textContent: group.label }),
          el("span", { textContent: String(items.length) })
        ])
      );

      items.forEach((ep) => {
        const btn = el(
          "button",
          {
            type: "button",
            className: `nav-item${ep.id === state.selectedId ? " is-active" : ""}`,
            "data-ep-id": ep.id
          },
          [
            el("div", { className: "nav-item-top" }, [
              el("span", { className: "nav-slug", textContent: ep.id }),
              ep.isNew ? el("span", { className: "nav-tag-new", textContent: "NEW/개편" }) : null
            ]),
            el("span", { className: "nav-sub", textContent: ep.koreanTitle })
          ]
        );
        btn.addEventListener("click", () => selectEndpoint(ep.id));
        groupWrap.appendChild(btn);
      });

      els.endpointList.appendChild(groupWrap);
    });

    if (totalMatches === 0) {
      els.endpointList.appendChild(
        el("div", { className: "muted", textContent: "검색 조건에 맞는 오퍼레이션이 없습니다." })
      );
    }

    document.querySelectorAll(".flow-chip").forEach((chip) => {
      chip.classList.toggle("is-active", chip.dataset.jump === state.selectedId);
    });
  }

  function renderDetailHeader(ep) {
    els.detailGroupBadge.textContent = getGroupLabel(ep.group);
    els.detailNewBadge.hidden = !ep.isNew;
    els.detailEndpointName.textContent = `/${ep.id}`;
    els.detailKoreanTitle.textContent = ep.koreanTitle;
    els.detailDescription.textContent = ep.description;

    els.detailNotes.replaceChildren();
    (ep.notes || []).forEach((note) => {
      const cls = note.type === "warn" ? "callout callout-warn" : "callout callout-info";
      els.detailNotes.appendChild(el("div", { className: cls, textContent: note.text }));
    });
  }

  function renderParamsForm(ep) {
    const table = el("table", { className: "data-table" });
    table.appendChild(
      el("thead", {}, [
        el("tr", {}, [
          el("th", { textContent: "파라미터" }),
          el("th", { textContent: "입력값 (미리보기)" }),
          el("th", { textContent: "설명" })
        ])
      ])
    );

    const tbody = el("tbody");
    const vals = state.paramValues[ep.id];

    ep.params.forEach((p) => {
      let inputNode;
      if (p.type === "select") {
        inputNode = el("select", { className: "param-input", "aria-label": p.name });
        p.options.forEach((opt) => {
          const optEl = el("option", {
            value: opt,
            textContent: opt === "" ? "(생략)" : opt
          });
          if ((vals[p.name] ?? "") === opt) optEl.selected = true;
          inputNode.appendChild(optEl);
        });
      } else {
        inputNode = el("input", {
          type: p.type === "number" ? "number" : "text",
          className: "param-input",
          value: vals[p.name] ?? "",
          placeholder: p.placeholder || "",
          "aria-label": p.name
        });
      }

      const handleUpdate = () => {
        state.paramValues[ep.id][p.name] = inputNode.value;
        updateGeneratedOutputs();
      };
      inputNode.addEventListener("input", handleUpdate);
      inputNode.addEventListener("change", handleUpdate);

      const metaBadges = el("div", { className: "param-meta" }, [
        el("em", {
          className: p.required ? "req" : "opt",
          textContent: p.required ? "필수" : "선택"
        }),
        el("span", { className: "opt", textContent: p.type })
      ]);

      tbody.appendChild(
        el("tr", {}, [
          el("td", {}, [el("div", { className: "param-name", textContent: p.name }), metaBadges]),
          el("td", {}, inputNode),
          el("td", {}, [
            el("span", { textContent: p.desc }),
            p.dependsOn
              ? el("span", { className: "param-dep", textContent: `선행 조건: ${p.dependsOn}` })
              : null
          ])
        ])
      );
    });

    table.appendChild(tbody);
    els.paramsForm.replaceChildren(table);
  }

  function renderSchemaTable(ep) {
    const wrap = el("div", { className: "mini-table-wrap" });
    const table = el("table", { className: "data-table" });
    table.appendChild(
      el("thead", {}, [
        el("tr", {}, [
          el("th", { textContent: "필드명" }),
          el("th", { textContent: "의미" })
        ])
      ])
    );
    const tbody = el("tbody");
    ep.responseFields.forEach((f) => {
      tbody.appendChild(
        el("tr", {}, [
          el("td", {}, el("code", { textContent: f.key })),
          el("td", { textContent: f.desc })
        ])
      );
    });
    table.appendChild(tbody);
    wrap.appendChild(table);
    els.responseFieldsTable.replaceChildren(wrap);
  }

  function buildVisualThumb(item, index) {
    const palettes = [
      "linear-gradient(135deg, #0f6e78 0%, #1c4454 100%)",
      "linear-gradient(135deg, #355c7d 0%, #6c5b7b 100%)",
      "linear-gradient(135deg, #2b6cb0 0%, #1e4b5f 100%)",
      "linear-gradient(135deg, #7f4f3c 0%, #4b3832 100%)"
    ];
    const thumb = el("div", {
      className: "tour-thumb",
      style: `background: ${palettes[index % palettes.length]}`
    });

    const imgUrl = item.firstimage || item.firstimage2 || item.smallimageurl || item.originimgurl || "";
    if (imgUrl && /^https?:\/\//i.test(imgUrl)) {
      const img = el("img", { src: imgUrl, alt: item.title || item.imgname || "관광 이미지" });
      img.addEventListener("error", () => img.remove());
      thumb.appendChild(img);
    }

    const typeMatch = DATA.contentTypes.find((c) => c.id === String(item.contenttypeid || ""));
    const label = typeMatch ? typeMatch.name : item.cpyrhtDivCd || "이미지 슬롯";

    thumb.appendChild(
      el("div", { className: "tour-thumb-overlay" }, [
        el("span", { className: "tour-thumb-tag", textContent: label }),
        imgUrl
          ? null
          : el("span", { className: "tour-thumb-tag", textContent: "샘플 썸네일" })
      ])
    );
    return thumb;
  }

  function formatDateYmd(raw) {
    const s = String(raw || "");
    if (/^\d{8}$/.test(s)) return `${s.slice(0, 4)}.${s.slice(4, 6)}.${s.slice(6, 8)}`;
    return s;
  }

  function stripHtmlToPlainText(str) {
    if (typeof str !== "string") return String(str ?? "");
    const normalized = str.replace(/<br\s*\/?>/gi, "\n");
    const parser = new DOMParser();
    const doc = parser.parseFromString(normalized, "text/html");
    return (doc.body.textContent || "").trim();
  }

  function renderVisualPreview(ep, payload) {
    els.visualPreviewContainer.replaceChildren();
    const header = payload?.response?.header;
    const body = payload?.response?.body;
    const items = extractItems(payload);

    els.visualPreviewContainer.appendChild(
      el("div", { className: "preview-meta-bar" }, [
        el("span", {
          textContent: `resultCode: ${header?.resultCode ?? "-"} (${header?.resultMsg ?? "-"})`
        }),
        el("span", {
          textContent: `표시 ${items.length}건 / 전체 totalCount: ${body?.totalCount ?? "-"}`
        })
      ])
    );

    if (!items.length) {
      els.visualPreviewContainer.appendChild(
        el("div", { className: "empty-state" }, [
          el("strong", { textContent: "표시할 항목이 없습니다 (0건)" }),
          el("p", {
            textContent:
              "TourAPI는 결과가 없을 때 response.body.items를 빈 문자열(\"\")로 내려주는 경우가 많습니다. 프론트 코드에서 빈 상태를 처리한 모습입니다."
          })
        ])
      );
      return;
    }

    if (ep.viewType === "code") {
      const wrap = el("div", { className: "mini-table-wrap" });
      const table = el("table", { className: "data-table" });
      const keys = Object.keys(items[0]);
      table.appendChild(
        el("thead", {}, el("tr", {}, keys.map((k) => el("th", { textContent: k }))))
      );
      const tbody = el("tbody");
      items.forEach((item) => {
        tbody.appendChild(
          el(
            "tr",
            {},
            keys.map((k) =>
              el("td", {}, k === "code" ? el("code", { textContent: String(item[k] ?? "") }) : String(item[k] ?? ""))
            )
          )
        );
      });
      table.appendChild(tbody);
      wrap.appendChild(table);
      els.visualPreviewContainer.appendChild(wrap);
      return;
    }

    if (ep.viewType === "detail") {
      const first = items[0];
      const box = el("div", { className: "detail-preview-box" }, [
        el("h4", { textContent: first.title || "상세 정보" }),
        el("p", {
          className: "detail-overview-text",
          textContent: stripHtmlToPlainText(first.overview || "개요 정보가 없습니다.")
        })
      ]);
      const dl = el("dl", { className: "kv-grid" });
      ["addr1", "zipcode", "tel", "homepage", "mapx", "mapy"].forEach((key) => {
        if (!first[key]) return;
        dl.appendChild(
          el("div", { className: "kv-item" }, [
            el("dt", { textContent: key }),
            el("dd", { textContent: stripHtmlToPlainText(first[key]) })
          ])
        );
      });
      box.appendChild(dl);
      els.visualPreviewContainer.appendChild(box);
      return;
    }

    if (ep.viewType === "kv") {
      items.forEach((item, idx) => {
        const box = el("div", { className: "detail-preview-box", style: idx > 0 ? "margin-top: 10px" : "" });
        const dl = el("dl", { className: "kv-grid" });
        Object.entries(item).forEach(([k, v]) => {
          dl.appendChild(
            el("div", { className: "kv-item" }, [
              el("dt", { textContent: k }),
              el("dd", { textContent: stripHtmlToPlainText(v) })
            ])
          );
        });
        box.appendChild(dl);
        els.visualPreviewContainer.appendChild(box);
      });
      return;
    }

    // cards & images
    const grid = el("div", { className: "tour-card-grid" });
    items.forEach((item, index) => {
      const card = el("article", { className: "tour-card" }, [
        buildVisualThumb(item, index),
        el("div", { className: "tour-card-body" }, [
          el("h4", {
            className: "tour-card-title",
            textContent: item.title || item.imgname || "(제목 없음)"
          }),
          item.addr1 ? el("p", { className: "tour-card-addr", textContent: item.addr1 }) : null,
          item.eventstartdate
            ? el("p", {
                className: "tour-card-addr",
                textContent: `기간: ${formatDateYmd(item.eventstartdate)} ~ ${formatDateYmd(item.eventenddate)}`
              })
            : null,
          item.dist
            ? el("p", { className: "tour-card-addr", textContent: `중심에서 약 ${Math.round(Number(item.dist))}m` })
            : null,
          item.cpyrhtDivCd
            ? el("p", { className: "tour-card-addr", textContent: `저작권 유형: ${item.cpyrhtDivCd}` })
            : null,
          el("div", { className: "tour-card-kv" }, [
            el("span", { textContent: `contentid: ${item.contentid ?? "-"}` }),
            item.tel ? el("span", { textContent: item.tel }) : item.showflag ? el("span", { textContent: `showflag: ${item.showflag}` }) : null
          ])
        ])
      ]);
      grid.appendChild(card);
    });
    els.visualPreviewContainer.appendChild(grid);
  }

  function highlightJsonInto(codeEl, obj) {
    const jsonText = typeof obj === "string" ? obj : JSON.stringify(obj, null, 2);
    codeEl.replaceChildren();

    const regex = /("(?:\\u[a-fA-F0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+-]?\d+)?)/g;
    let lastIndex = 0;
    let match;

    while ((match = regex.exec(jsonText)) !== null) {
      if (match.index > lastIndex) {
        codeEl.appendChild(document.createTextNode(jsonText.slice(lastIndex, match.index)));
      }
      const token = match[0];
      let cls = "tok-num";
      if (token.startsWith("\"")) {
        cls = match[2] ? "tok-key" : "tok-str";
      } else if (token === "true" || token === "false" || token === "null") {
        cls = "tok-bool";
      }
      codeEl.appendChild(el("span", { className: cls, textContent: token }));
      lastIndex = regex.lastIndex;
    }
    if (lastIndex < jsonText.length) {
      codeEl.appendChild(document.createTextNode(jsonText.slice(lastIndex)));
    }
  }

  function renderPreviewSection(ep) {
    const livePayload = state.liveDataByEndpoint[ep.id];
    const liveError = state.liveErrorByEndpoint[ep.id];
    const activePayload = livePayload || ep.sampleResponse;

    if (state.isLoading) {
      els.responseStatusPill.className = "status-pill status-loading";
      els.responseStatusPill.textContent = "실제 API 호출 중...";
    } else if (liveError) {
      els.responseStatusPill.className = "status-pill status-error";
      els.responseStatusPill.textContent = "호출 오류 (샘플 유지)";
    } else if (livePayload) {
      els.responseStatusPill.className = "status-pill status-live";
      els.responseStatusPill.textContent = "실제 API 응답 표시 중";
    } else {
      els.responseStatusPill.className = "status-pill status-sample";
      els.responseStatusPill.textContent = "샘플 데이터 표시 중";
    }

    if (liveError) {
      els.liveErrorBanner.hidden = false;
      els.liveErrorBanner.textContent = liveError;
    } else {
      els.liveErrorBanner.hidden = true;
      els.liveErrorBanner.textContent = "";
    }

    els.visualPreviewContainer.hidden = state.previewView !== "visual";
    els.jsonPreviewContainer.hidden = state.previewView !== "json";
    els.schemaPreviewContainer.hidden = state.previewView !== "schema";

    renderVisualPreview(ep, activePayload);
    highlightJsonInto(els.jsonCodeOutput, activePayload);
    renderSchemaTable(ep);
  }

  function buildCodeSnippet(ep) {
    const url = buildRequestUrl(ep, { includeActualKey: state.includeKeyInCopy });
    const vals = state.paramValues[ep.id] || {};
    const paramEntries = Object.entries(vals).filter(([, v]) => String(v ?? "").trim() !== "");

    if (state.codeLang === "curl") {
      return {
        code: `curl -G "${url}"`,
        tip: "터미널에서 바로 응답을 확인할 수 있습니다. XML 대신 JSON으로 받으려면 _type=json을 유지하세요."
      };
    }

    if (state.codeLang === "js") {
      const qsLines = paramEntries
        .map(([k, v]) => `  ${k}: ${JSON.stringify(String(v).trim())},`)
        .join("\n");
      const keyLine = state.includeKeyInCopy && state.serviceKey.trim()
        ? `const SERVICE_KEY = ${JSON.stringify(state.serviceKey.trim())}; // 주의: 공개 저장소에 커밋 금지`
        : `const SERVICE_KEY = process.env.TOUR_API_SERVICE_KEY; // .env 보관`;
      return {
        code: `${keyLine}

const params = new URLSearchParams({
  MobileOS: ${JSON.stringify(state.mobileOs)},
  MobileApp: ${JSON.stringify(state.mobileApp.trim() || "TourPreview")},
  _type: ${JSON.stringify(state.responseType)},
${qsLines}
});

// Encoding 키라면 encodeURIComponent 없이 그대로, Decoding 키라면 1회만 인코딩
const serviceKeyParam = ${state.keyMode === "encoding" ? "SERVICE_KEY" : "encodeURIComponent(SERVICE_KEY)"};
const url = \`${DATA.baseUrl}/${ep.id}?serviceKey=\${serviceKeyParam}&\${params.toString()}\`;

const res = await fetch(url);
const data = await res.json();

const rawItems = data?.response?.body?.items;
const list = rawItems && typeof rawItems === "object"
  ? (Array.isArray(rawItems.item) ? rawItems.item : [rawItems.item].filter(Boolean))
  : [];

console.log(list);`,
        tip: "URLSearchParams 안에 이미 인코딩된 Encoding 키를 넣으면 이중 인코딩되므로 serviceKey만 따로 붙이는 패턴이 안전합니다."
      };
    }

    if (state.codeLang === "python") {
      const pyEntries = paramEntries
        .map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(String(v).trim())},`)
        .join("\n");
      return {
        code: `import os
import requests

service_key = os.environ["TOUR_API_SERVICE_KEY"]  # Decoding 키 권장
url = "${DATA.baseUrl}/${ep.id}"

params = {
    "serviceKey": service_key,
    "MobileOS": ${JSON.stringify(state.mobileOs)},
    "MobileApp": ${JSON.stringify(state.mobileApp.trim() || "TourPreview")},
    "_type": ${JSON.stringify(state.responseType)},
${pyEntries}
}

resp = requests.get(url, params=params, timeout=10)
resp.raise_for_status()
data = resp.json()

items = data.get("response", {}).get("body", {}).get("items")
rows = items.get("item", []) if isinstance(items, dict) else []
if isinstance(rows, dict):
    rows = [rows]

print(f"총 {len(rows)}건", rows)`,
        tip: "Python requests의 params는 값을 자동 인코딩하므로 Decoding 키를 사용하는 것이 이중 인코딩을 피하는 가장 쉬운 방법입니다."
      };
    }

    return {
      code: `// 권장 배포 구조: 브라우저 → 내 서버 프록시 → apis.data.go.kr
// 1) .env.local (.gitignore에 포함!)
// TOUR_API_SERVICE_KEY=발급받은_Decoding_인증키

// 2) 서버 라우트 예시 (Node.js / Express / Next.js Route Handler)
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const query = new URLSearchParams(searchParams);
  query.set("serviceKey", process.env.TOUR_API_SERVICE_KEY);
  query.set("MobileOS", ${JSON.stringify(state.mobileOs)});
  query.set("MobileApp", ${JSON.stringify(state.mobileApp.trim() || "TourPreview")});
  query.set("_type", "json");

  const upstream = await fetch(
    \`${DATA.baseUrl}/${ep.id}?\${query.toString()}\`
  );
  const data = await upstream.json();
  return Response.json(data);
}`,
      tip: "GitHub 저장소(101010)에는 .env를 절대 커밋하지 마세요. 서버 프록시를 두면 인증키 노출과 브라우저 CORS 문제를 동시에 해결할 수 있습니다."
    };
  }

  function updateGeneratedOutputs() {
    const ep = getSelectedEndpoint();
    els.liveUrlCode.textContent = buildRequestUrl(ep, { includeActualKey: state.includeKeyInCopy });
    const snippet = buildCodeSnippet(ep);
    els.codeSnippetOutput.textContent = snippet.code;
    els.codeSnippetTip.textContent = snippet.tip;
  }

  function renderAll() {
    const ep = getSelectedEndpoint();
    renderSidebar();
    renderDetailHeader(ep);
    renderParamsForm(ep);
    updateGeneratedOutputs();
    renderPreviewSection(ep);
  }

  function selectEndpoint(id) {
    state.selectedId = id;
    renderAll();
  }

  function switchTab(tabId) {
    state.activeTab = tabId;
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      const active = btn.dataset.tab === tabId;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", String(active));
    });
    ["structure", "preview", "code"].forEach((id) => {
      document.getElementById(`tab-${id}`).hidden = id !== tabId;
    });
  }

  async function runLiveCall() {
    const ep = getSelectedEndpoint();
    const key = state.serviceKey.trim();
    if (!key) {
      showToast("먼저 상단 serviceKey 입력란에 인증키를 넣어 주세요.");
      els.serviceKeyInput.focus();
      return;
    }

    const url = buildRequestUrl(ep, { includeActualKey: true });
    state.isLoading = true;
    delete state.liveErrorByEndpoint[ep.id];
    switchTab("preview");
    renderPreviewSection(ep);

    try {
      const res = await fetch(url);
      const rawText = await res.text();
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}: ${rawText.slice(0, 180)}`);
      }
      if (state.responseType === "xml" || rawText.trim().startsWith("<")) {
        if (rawText.includes("SERVICE_KEY_IS_NOT_REGISTERED_ERROR")) {
          throw new Error(
            "SERVICE_KEY_IS_NOT_REGISTERED_ERROR — Decoding/Encoding 키 선택이 맞는지 확인하고, 활용신청 승인 직후라면 잠시 후 다시 시도하세요."
          );
        }
        state.liveErrorByEndpoint[ep.id] =
          "XML 응답이 반환되었습니다. JSON 미리보기를 보려면 상단 _type을 json으로 선택하세요. 원본 일부: " +
          rawText.slice(0, 200);
        delete state.liveDataByEndpoint[ep.id];
      } else {
        const parsed = JSON.parse(rawText);
        const code = parsed?.response?.header?.resultCode;
        if (code && code !== "0000") {
          state.liveErrorByEndpoint[ep.id] = `API 오류 코드 ${code}: ${parsed?.response?.header?.resultMsg ?? ""}`;
        }
        state.liveDataByEndpoint[ep.id] = parsed;
      }
    } catch (err) {
      delete state.liveDataByEndpoint[ep.id];
      state.liveErrorByEndpoint[ep.id] =
        `호출에 실패했습니다 (${err.message}). 브라우저 CORS 제한이나 네트워크 문제일 수 있으니 '코드 예제' 탭의 cURL 명령으로 먼저 확인해 보세요.`;
    } finally {
      state.isLoading = false;
      renderPreviewSection(ep);
    }
  }

  async function copyText(text, successMsg) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(successMsg);
    } catch {
      const temp = document.createElement("textarea");
      temp.value = text;
      temp.style.position = "fixed";
      temp.style.opacity = "0";
      document.body.appendChild(temp);
      temp.select();
      document.execCommand("copy");
      temp.remove();
      showToast(successMsg);
    }
  }

  function renderReferenceSections() {
    const table = el("table", { className: "data-table" });
    table.appendChild(
      el("thead", {}, [
        el("tr", {}, [
          el("th", { textContent: "코드" }),
          el("th", { textContent: "유형" }),
          el("th", { textContent: "예시" })
        ])
      ])
    );
    const tbody = el("tbody");
    DATA.contentTypes.forEach((c) => {
      tbody.appendChild(
        el("tr", {}, [
          el("td", {}, el("code", { textContent: c.id })),
          el("td", {}, el("strong", { textContent: c.name })),
          el("td", { textContent: c.examples })
        ])
      );
    });
    table.appendChild(tbody);
    els.contentTypeTable.replaceChildren(table);

    els.gotchaList.replaceChildren();
    DATA.gotchas.forEach((g) => {
      els.gotchaList.appendChild(
        el("div", { className: "gotcha-item" }, [
          el("strong", { textContent: g.title }),
          el("p", { textContent: g.body })
        ])
      );
    });
  }

  // Bind events
  els.serviceKeyInput.addEventListener("input", (e) => {
    state.serviceKey = e.target.value;
    updateGeneratedOutputs();
  });

  els.toggleKeyVisibility.addEventListener("click", () => {
    const isPassword = els.serviceKeyInput.type === "password";
    els.serviceKeyInput.type = isPassword ? "text" : "password";
    els.toggleKeyVisibility.textContent = isPassword ? "숨기기" : "보기";
  });

  els.clearKeyBtn.addEventListener("click", () => {
    state.serviceKey = "";
    els.serviceKeyInput.value = "";
    updateGeneratedOutputs();
    showToast("입력한 인증키를 메모리에서 지웠습니다.");
  });

  document.querySelectorAll("[data-key-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.keyMode = btn.dataset.keyMode;
      document.querySelectorAll("[data-key-mode]").forEach((b) => {
        const active = b.dataset.keyMode === state.keyMode;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-pressed", String(active));
      });
      updateGeneratedOutputs();
    });
  });

  els.mobileOsSelect.addEventListener("change", (e) => {
    state.mobileOs = e.target.value;
    updateGeneratedOutputs();
  });

  els.mobileAppInput.addEventListener("input", (e) => {
    state.mobileApp = e.target.value;
    updateGeneratedOutputs();
  });

  els.responseTypeSelect.addEventListener("change", (e) => {
    state.responseType = e.target.value;
    updateGeneratedOutputs();
  });

  els.includeKeyInCopy.addEventListener("change", (e) => {
    state.includeKeyInCopy = e.target.checked;
    updateGeneratedOutputs();
  });

  els.endpointSearch.addEventListener("input", (e) => {
    state.searchQuery = e.target.value;
    renderSidebar();
  });

  document.querySelectorAll(".flow-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      selectEndpoint(chip.dataset.jump);
      document.getElementById("detailPanel").scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });

  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  document.querySelectorAll("[data-view]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.previewView = btn.dataset.view;
      document.querySelectorAll("[data-view]").forEach((b) => {
        b.classList.toggle("is-active", b.dataset.view === state.previewView);
      });
      renderPreviewSection(getSelectedEndpoint());
    });
  });

  document.querySelectorAll("[data-lang]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.codeLang = btn.dataset.lang;
      document.querySelectorAll("[data-lang]").forEach((b) => {
        b.classList.toggle("is-active", b.dataset.lang === state.codeLang);
      });
      updateGeneratedOutputs();
    });
  });

  els.resetParamsBtn.addEventListener("click", () => {
    const ep = getSelectedEndpoint();
    ep.params.forEach((p) => {
      state.paramValues[ep.id][p.name] = p.default ?? "";
    });
    renderParamsForm(ep);
    updateGeneratedOutputs();
    showToast("파라미터를 기본값으로 되돌렸습니다.");
  });

  els.runLiveBtn.addEventListener("click", runLiveCall);

  els.resetSampleBtn.addEventListener("click", () => {
    const ep = getSelectedEndpoint();
    delete state.liveDataByEndpoint[ep.id];
    delete state.liveErrorByEndpoint[ep.id];
    switchTab("preview");
    renderPreviewSection(ep);
    showToast("샘플 데이터 보기로 전환했습니다.");
  });

  els.copyUrlBtn.addEventListener("click", () => {
    copyText(els.liveUrlCode.textContent, "요청 URL을 복사했습니다.");
  });

  els.copyJsonBtn.addEventListener("click", () => {
    const ep = getSelectedEndpoint();
    const payload = state.liveDataByEndpoint[ep.id] || ep.sampleResponse;
    copyText(JSON.stringify(payload, null, 2), "응답 JSON을 복사했습니다.");
  });

  els.copySnippetBtn.addEventListener("click", () => {
    copyText(els.codeSnippetOutput.textContent, "코드 예제를 복사했습니다.");
  });

  document.querySelectorAll("[data-copy-target]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = document.getElementById(btn.dataset.copyTarget);
      if (target) copyText(target.textContent, "기본 URL을 복사했습니다.");
    });
  });

  // Keyboard shortcut: "/" focuses endpoint search
  document.addEventListener("keydown", (e) => {
    const tag = document.activeElement?.tagName;
    if (e.key === "/" && tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT") {
      e.preventDefault();
      els.endpointSearch.focus();
    }
  });

  renderReferenceSections();
  renderAll();
})();
