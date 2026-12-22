(() => {
  const els = {
    apiBaseInput: document.getElementById("apiBaseInput"),
    refreshAllBtn: document.getElementById("refreshAllBtn"),
    healthStatusBadge: document.getElementById("healthStatusBadge"),
    healthTableWrap: document.getElementById("healthTableWrap"),
    keyMissingBanner: document.getElementById("keyMissingBanner"),
    saveKeyForm: document.getElementById("saveKeyForm"),
    devKeyInput: document.getElementById("devKeyInput"),
    toggleDevKeyBtn: document.getElementById("toggleDevKeyBtn"),
    tourMetaPill: document.getElementById("tourMetaPill"),
    tourRegnInput: document.getElementById("tourRegnInput"),
    tourTypeSelect: document.getElementById("tourTypeSelect"),
    tourKeywordInput: document.getElementById("tourKeywordInput"),
    tourSortSelect: document.getElementById("tourSortSelect"),
    fetchPlacesBtn: document.getElementById("fetchPlacesBtn"),
    fetchRegionsBtn: document.getElementById("fetchRegionsBtn"),
    tourErrorBanner: document.getElementById("tourErrorBanner"),
    tourTableWrap: document.getElementById("tourTableWrap"),
    placeDetailDrawer: document.getElementById("placeDetailDrawer"),
    placeDetailTitle: document.getElementById("placeDetailTitle"),
    placeDetailBody: document.getElementById("placeDetailBody"),
    closePlaceDetailBtn: document.getElementById("closePlaceDetailBtn"),
    boardCountPill: document.getElementById("boardCountPill"),
    boardCatFilter: document.getElementById("boardCatFilter"),
    boardContentIdFilter: document.getElementById("boardContentIdFilter"),
    boardQueryFilter: document.getElementById("boardQueryFilter"),
    boardSortFilter: document.getElementById("boardSortFilter"),
    fetchPostsBtn: document.getElementById("fetchPostsBtn"),
    postsTableWrap: document.getElementById("postsTableWrap"),
    postDetailDrawer: document.getElementById("postDetailDrawer"),
    postDetailHeading: document.getElementById("postDetailHeading"),
    postDetailContent: document.getElementById("postDetailContent"),
    reportPostBtn: document.getElementById("reportPostBtn"),
    closePostDetailBtn: document.getElementById("closePostDetailBtn"),
    createPostForm: document.getElementById("createPostForm"),
    postCatInput: document.getElementById("postCatInput"),
    postNicknameInput: document.getElementById("postNicknameInput"),
    postPasswordInput: document.getElementById("postPasswordInput"),
    postContentIdInput: document.getElementById("postContentIdInput"),
    postPlaceTitleInput: document.getElementById("postPlaceTitleInput"),
    postTitleInput: document.getElementById("postTitleInput"),
    postBodyInput: document.getElementById("postBodyInput"),
    toast: document.getElementById("toast")
  };

  let activePostId = null;
  let toastTimer = null;

  function showToast(msg) {
    els.toast.textContent = msg;
    els.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.hidden = true;
    }, 2400);
  }

  function apiBase() {
    return els.apiBaseInput.value.trim().replace(/\/+$/, "");
  }

  if (window.location.port === "8000" && window.location.origin.startsWith("http")) {
    els.apiBaseInput.value = window.location.origin;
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

  async function apiFetch(path, options = {}) {
    const res = await fetch(`${apiBase()}${path}`, {
      headers: { "Content-Type": "application/json", ...(options.headers || {}) },
      ...options
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = data?.error?.message || `HTTP ${res.status}`;
      const code = data?.error?.code || `HTTP_${res.status}`;
      const err = new Error(`${msg} (${code})`);
      err.code = code;
      throw err;
    }
    return data;
  }

  function buildTable(headers, rows) {
    const table = el("table", { className: "data-table" });
    table.appendChild(
      el("thead", {}, el("tr", {}, headers.map((h) => el("th", { textContent: h }))))
    );
    const tbody = el("tbody");
    if (!rows.length) {
      tbody.appendChild(
        el("tr", {}, el("td", { colspan: headers.length, className: "muted", textContent: "표시할 데이터가 없습니다." }))
      );
    } else {
      rows.forEach((cells) => {
        tbody.appendChild(
          el("tr", {}, cells.map((cell) => el("td", {}, cell)))
        );
      });
    }
    table.appendChild(tbody);
    return table;
  }

  async function loadHealth() {
    els.healthStatusBadge.className = "status-pill status-loading";
    els.healthStatusBadge.textContent = "연결 확인 중...";
    try {
      const data = await apiFetch("/api/v1/health");
      const t = data.tourApi || {};
      els.healthStatusBadge.className = "status-pill status-live";
      els.healthStatusBadge.textContent = "FastAPI 연결 정상";
      els.keyMissingBanner.hidden = Boolean(t.serviceKeyConfigured);

      els.healthTableWrap.replaceChildren(
        buildTable(
          ["항목", "실제 백엔드 값"],
          [
            ["status / database", `${data.status} / ${data.database}`],
            ["기준 날짜 (KST)", t.usageDate || "-"],
            ["TOUR_API_SERVICE_KEY 설정", t.serviceKeyConfigured ? "설정됨" : "미설정 (.env 입력 필요)"],
            ["오늘 외부 호출 (upstreamCalls)", `${t.upstreamCalls ?? 0} / ${t.dailyLimit ?? 1000}`],
            ["캐시 적중 (cacheHits)", String(t.cacheHits ?? 0)],
            ["Stale 폴백 / 오류", `${t.staleFallbacks ?? 0} / ${t.errorCalls ?? 0}`],
            ["잔여 안전 예산 (900 기준)", String(t.remainingSoftBudget ?? 0)]
          ]
        )
      );
    } catch (err) {
      els.healthStatusBadge.className = "status-pill status-error";
      els.healthStatusBadge.textContent = "서버 미연결";
      els.healthTableWrap.replaceChildren(
        el("div", { className: "callout callout-error", textContent: `백엔드에 연결하지 못했습니다: ${err.message}` })
      );
    }
  }

  async function loadRegions() {
    els.tourErrorBanner.hidden = true;
    els.tourMetaPill.className = "status-pill status-loading";
    els.tourMetaPill.textContent = "지역코드 조회 중...";
    try {
      const regnCd = els.tourRegnInput.value.trim();
      const qs = regnCd ? `?regnCd=${encodeURIComponent(regnCd)}` : "";
      const data = await apiFetch(`/api/v1/regions${qs}`);
      els.tourMetaPill.className = "status-pill status-live";
      els.tourMetaPill.textContent = `ldongCode2 · ${data.items.length}건 · cached=${data.meta.cached}`;
      els.tourTableWrap.replaceChildren(
        buildTable(
          ["법정동 코드 (code)", "지역명 (name)"],
          data.items.map((item) => [el("code", { textContent: item.code }), item.name])
        )
      );
      await loadHealth();
    } catch (err) {
      els.tourMetaPill.className = "status-pill status-error";
      els.tourMetaPill.textContent = "조회 오류";
      els.tourErrorBanner.hidden = false;
      els.tourErrorBanner.textContent = err.message;
    }
  }

  async function loadPlaceDetail(contentId, contentTypeId) {
    els.placeDetailDrawer.hidden = false;
    els.placeDetailTitle.textContent = `관광지 통합 상세 조회 중 (contentId=${contentId})...`;
    els.placeDetailBody.replaceChildren();
    try {
      const qs = contentTypeId ? `?contentTypeId=${encodeURIComponent(contentTypeId)}` : "";
      const data = await apiFetch(`/api/v1/places/${encodeURIComponent(contentId)}${qs}`);
      els.placeDetailTitle.textContent = `${data.place.title} (contentId: ${data.place.contentId})`;

      const wrap = el("div", { className: "form-stack" });
      wrap.appendChild(
        buildTable(
          ["필드", "정제된 백엔드 값"],
          [
            ["유형", `${data.place.contentTypeName} (${data.place.contentTypeId})`],
            ["주소", data.place.address || "-"],
            ["전화 / 홈페이지", `${data.place.tel || "-"} / ${data.place.homepageUrl || "-"}`],
            ["좌표 (lat / lng)", `${data.place.lat ?? "-"} / ${data.place.lng ?? "-"}`],
            ["개요 (overview)", data.place.overview || "-"],
            ["이용시간 / 휴무", `${data.intro.summary.hours || "-"} / ${data.intro.summary.closedDays || "-"}`],
            ["주차 / 문의", `${data.intro.summary.parking || "-"} / ${data.intro.summary.contact || "-"}`],
            ["이미지 / 연관 게시글", `${data.images.length}장 / ${data.community.postCount}건`],
            ["캐시 적중 파트", data.meta.cachedParts.join(", ") || "없음 (신규 호출)"]
          ]
        )
      );
      els.placeDetailBody.replaceChildren(wrap);
      await loadHealth();
    } catch (err) {
      els.placeDetailTitle.textContent = "상세 조회 실패";
      els.placeDetailBody.replaceChildren(
        el("div", { className: "callout callout-error", textContent: err.message })
      );
    }
  }

  async function loadPlaces() {
    els.tourErrorBanner.hidden = true;
    els.tourMetaPill.className = "status-pill status-loading";
    els.tourMetaPill.textContent = "관광지 조회 중...";
    try {
      const params = new URLSearchParams({ size: "12", page: "1", sort: els.tourSortSelect.value });
      if (els.tourRegnInput.value.trim()) params.set("regnCd", els.tourRegnInput.value.trim());
      if (els.tourTypeSelect.value) params.set("contentTypeId", els.tourTypeSelect.value);
      if (els.tourKeywordInput.value.trim()) params.set("q", els.tourKeywordInput.value.trim());

      const data = await apiFetch(`/api/v1/places?${params.toString()}`);
      els.tourMetaPill.className = "status-pill status-live";
      els.tourMetaPill.textContent = `${data.meta.sourceOperation} · ${data.items.length}/${data.pagination.totalCount}건 · cached=${data.meta.cached}`;

      els.tourTableWrap.replaceChildren(
        buildTable(
          ["contentId", "유형", "장소명", "주소", "좌표 (lat/lng)", "연관글", "동작"],
          data.items.map((item) => {
            const detailBtn = el("button", { type: "button", className: "btn btn-sm btn-ghost", textContent: "상세표" });
            detailBtn.addEventListener("click", () => loadPlaceDetail(item.contentId, item.contentTypeId));

            const writeBtn = el("button", { type: "button", className: "btn btn-sm btn-ghost", textContent: "후기연결" });
            writeBtn.addEventListener("click", () => {
              els.postContentIdInput.value = item.contentId;
              els.postPlaceTitleInput.value = item.title;
              els.postCatInput.value = "review";
              showToast(`'${item.title}'(${item.contentId})을 글쓰기 폼에 연결했습니다.`);
            });

            return [
              el("code", { textContent: item.contentId }),
              `${item.contentTypeName} (${item.contentTypeId})`,
              item.title,
              item.address || "-",
              item.lat != null ? `${item.lat}, ${item.lng}` : "-",
              String(item.postCount),
              el("div", { className: "inline-actions" }, [detailBtn, writeBtn])
            ];
          })
        )
      );
      await loadHealth();
    } catch (err) {
      els.tourMetaPill.className = "status-pill status-error";
      els.tourMetaPill.textContent = "조회 오류";
      els.tourErrorBanner.hidden = false;
      els.tourErrorBanner.textContent = err.message;
      els.tourTableWrap.replaceChildren(
        buildTable(["contentId", "유형", "장소명", "주소", "좌표", "연관글"], [])
      );
    }
  }

  async function loadPosts() {
    try {
      const params = new URLSearchParams({ sort: els.boardSortFilter.value, page: "1", size: "20" });
      if (els.boardCatFilter.value) params.set("category", els.boardCatFilter.value);
      if (els.boardContentIdFilter.value.trim()) params.set("contentId", els.boardContentIdFilter.value.trim());
      if (els.boardQueryFilter.value.trim()) params.set("q", els.boardQueryFilter.value.trim());

      const data = await apiFetch(`/api/v1/posts?${params.toString()}`);
      els.boardCountPill.textContent = `총 ${data.pagination.totalCount}건`;

      els.postsTableWrap.replaceChildren(
        buildTable(
          ["ID", "분류", "닉네임", "제목", "연결 장소", "댓글", "조회", "상세"],
          data.items.map((p) => {
            const viewBtn = el("button", { type: "button", className: "btn btn-sm btn-ghost", textContent: "열기" });
            viewBtn.addEventListener("click", () => loadPostDetail(p.id));
            const placeText = p.place
              ? `${p.place.placeTitle || "장소"} (${p.place.contentId})`
              : "-";
            return [
              String(p.id),
              el("code", { textContent: p.category }),
              p.nickname,
              p.title,
              placeText,
              String(p.commentCount),
              String(p.viewCount),
              viewBtn
            ];
          })
        )
      );
    } catch (err) {
      els.postsTableWrap.replaceChildren(
        el("div", { className: "callout callout-error", textContent: `게시판 조회 실패: ${err.message}` })
      );
    }
  }

  async function loadPostDetail(postId) {
    activePostId = postId;
    els.postDetailDrawer.hidden = false;
    try {
      const post = await apiFetch(`/api/v1/posts/${postId}`);
      els.postDetailHeading.textContent = `#${post.id} · ${post.title}`;

      const wrap = el("div", { className: "form-stack" });
      wrap.appendChild(
        buildTable(
          ["필드", "값"],
          [
            ["작성자 / 분류", `${post.nickname} / ${post.category}`],
            ["연결 관광지", post.place ? `${post.place.placeTitle || "-"} (${post.place.contentId})` : "없음"],
            ["조회 / 댓글 / 상태", `${post.viewCount} / ${post.commentCount} / ${post.status}`],
            ["본문", post.body]
          ]
        )
      );

      // Delete post with password
      const delPw = el("input", { type: "password", placeholder: "삭제용 글 비밀번호" });
      const delBtn = el("button", { type: "button", className: "btn btn-sm btn-ghost", textContent: "비밀번호로 글 삭제" });
      delBtn.addEventListener("click", async () => {
        if (!delPw.value) return showToast("비밀번호를 입력해 주세요.");
        try {
          await apiFetch(`/api/v1/posts/${post.id}`, {
            method: "DELETE",
            body: JSON.stringify({ password: delPw.value })
          });
          showToast("게시글이 삭제되었습니다.");
          els.postDetailDrawer.hidden = true;
          activePostId = null;
          await loadPosts();
        } catch (err) {
          showToast(err.message);
        }
      });
      wrap.appendChild(el("div", { className: "inline-form" }, [delPw, delBtn]));

      // Comments table
      wrap.appendChild(el("h4", { style: "margin: 8px 0 0", textContent: `댓글 표 (${post.comments.length}건)` }));
      wrap.appendChild(
        buildTable(
          ["ID", "닉네임", "내용", "상태"],
          post.comments.map((c) => [String(c.id), c.nickname, c.body, el("code", { textContent: c.status })])
        )
      );

      // Quick comment form
      const cNick = el("input", { type: "text", placeholder: "닉네임(선택)" });
      const cPw = el("input", { type: "password", placeholder: "비밀번호(4자+)" });
      const cBody = el("input", { type: "text", placeholder: "댓글 내용 입력" });
      const cSubmit = el("button", { type: "button", className: "btn btn-sm btn-primary", textContent: "댓글 등록" });
      cSubmit.addEventListener("click", async () => {
        try {
          await apiFetch(`/api/v1/posts/${post.id}/comments`, {
            method: "POST",
            body: JSON.stringify({
              nickname: cNick.value || null,
              password: cPw.value,
              body: cBody.value
            })
          });
          showToast("댓글이 등록되었습니다.");
          await loadPostDetail(post.id);
          await loadPosts();
        } catch (err) {
          showToast(err.message);
        }
      });
      wrap.appendChild(el("div", { className: "inline-form" }, [cNick, cPw, cBody, cSubmit]));

      els.postDetailContent.replaceChildren(wrap);
    } catch (err) {
      els.postDetailContent.replaceChildren(
        el("div", { className: "callout callout-error", textContent: err.message })
      );
    }
  }

  els.createPostForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await apiFetch("/api/v1/posts", {
        method: "POST",
        body: JSON.stringify({
          category: els.postCatInput.value,
          nickname: els.postNicknameInput.value || null,
          password: els.postPasswordInput.value,
          contentId: els.postContentIdInput.value || null,
          placeTitle: els.postPlaceTitleInput.value || null,
          title: els.postTitleInput.value,
          body: els.postBodyInput.value
        })
      });
      els.createPostForm.reset();
      showToast("익명 게시글이 SQLite DB에 저장되었습니다.");
      await loadPosts();
    } catch (err) {
      showToast(err.message);
    }
  });

  els.reportPostBtn.addEventListener("click", async () => {
    if (!activePostId) return;
    try {
      const res = await apiFetch(`/api/v1/posts/${activePostId}/reports`, {
        method: "POST",
        body: JSON.stringify({ reason: "spam", detail: "뷰어에서 테스트 신고" })
      });
      showToast(res.blinded ? "신고 누적으로 블라인드 처리되었습니다." : "신고가 접수되었습니다.");
      await loadPostDetail(activePostId);
      await loadPosts();
    } catch (err) {
      showToast(err.message);
    }
  });

  els.refreshAllBtn.addEventListener("click", () => {
    loadHealth();
    loadPosts();
  });
  els.fetchPlacesBtn.addEventListener("click", loadPlaces);
  els.fetchRegionsBtn.addEventListener("click", loadRegions);
  els.fetchPostsBtn.addEventListener("click", loadPosts);
  els.closePlaceDetailBtn.addEventListener("click", () => {
    els.placeDetailDrawer.hidden = true;
  });
  els.closePostDetailBtn.addEventListener("click", () => {
    els.postDetailDrawer.hidden = true;
  });

  if (els.toggleDevKeyBtn && els.devKeyInput) {
    els.toggleDevKeyBtn.addEventListener("click", () => {
      const hidden = els.devKeyInput.type === "password";
      els.devKeyInput.type = hidden ? "text" : "password";
      els.toggleDevKeyBtn.textContent = hidden ? "숨기기" : "보기";
    });
  }

  if (els.saveKeyForm && els.devKeyInput) {
    els.saveKeyForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        const res = await apiFetch("/api/v1/dev/service-key", {
          method: "POST",
          body: JSON.stringify({ serviceKey: els.devKeyInput.value.trim() })
        });
        els.devKeyInput.value = "";
        showToast(`.env 저장 완료 (길이 ${res.keyLength}자) — 바로 관광지 표를 불러옵니다!`);
        await loadHealth();
        await loadPlaces();
      } catch (err) {
        showToast(err.message);
      }
    });
  }

  // Initial load
  loadHealth();
  loadPosts();
})();
