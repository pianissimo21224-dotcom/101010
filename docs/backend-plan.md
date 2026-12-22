# 한국관광공사 TourAPI × 익명 게시판 FastAPI 백엔드 기획서

> **작성 기준일**: 2026-12-22  
> **대상 저장소**: `pianissimo21224-dotcom/101010` (`/Users/chunseungho/Desktop/Vibe coding_4th`)  
> **외부 API 기준**: 공공데이터포털 `한국관광공사_국문 관광정보 서비스_GW` (`https://apis.data.go.kr/B551011/KorService2`, Swagger 실측 18개 오퍼레이션)

---

## 1. 프로젝트 개요 및 확정 설계 결정

본 문서는 프론트엔드 화면에 맞춘 **관광정보 BFF(Backend-for-Frontend) API**와 **관광지 연계 익명 게시판 API**를 **Python FastAPI** 단일 백엔드 서버로 구축하기 위한 상세 기획서입니다.

### 1.1 핵심 목표
1. **프론트엔드 친화적 데이터 정제**: TourAPI 원본 응답의 비정형 요소(`items: ""` 빈 문자열, 단건 객체/배열 혼재, `<br>` HTML 문자열, 4개 상세 엔드포인트 분리 호출 등)를 백엔드에서 일관된 JSON 스키마로 변환합니다.
2. **인증키 보호 및 일 1,000건 한도 방어**: `serviceKey`를 서버 `.env`에만 보관하고, SQLite 기반 TTL 캐시와 일일 호출 예산 가드로 개발계정 트래픽(일 1,000건, 자동승인)을 안정적으로 관리합니다.
3. **관광지와 자연스럽게 연결되는 익명 게시판**: 로그인 없이도 글·댓글 작성, 비밀번호 기반 수정·삭제, IP 해시 기반 도배 방지 및 신고 기능이 동작하며, 선택적으로 특정 관광지(`contentId`)를 태그해 장소 상세 페이지에서도 후기를 함께 볼 수 있게 합니다.

### 1.2 확정된 기획 의사결정 요약

| 항목 | 확정 내용 |
| :--- | :--- |
| **TourAPI 1차 연결 범위** | 지역·키워드 탐색 + 상세정보 (`ldongCode2`, `areaBasedList2`, `searchKeyword2`, `detailCommon2`, `detailIntro2`, `detailInfo2`, `detailImage2`) |
| **익명 게시판 × 관광지 연결** | 카테고리형 익명 게시판(`free` 자유 · `review` 후기 · `qna` 질문) + 게시글에 특정 관광지(`contentId`) 선택 연결 |
| **익명 게시판 기능·보안** | 닉네임(기본 `'익명'`) + 글/댓글 비밀번호 해시로 수정·삭제 + IP 기반 Rate Limit(도배 방지) + 신고 기능 |
| **저장소 및 캐싱 전략** | SQLite (`SQLAlchemy 2.0` + `aiosqlite`) + `tour_api_cache` 응답 캐시 테이블/TTL (일 1,000건 한도 절약) |
| **프론트엔드 연동 방식** | 분리형 REST API (`/api/v1/...`) + `CORSMiddleware` (현재 정적 HTML/JS 및 향후 React/Next.js 연동 대응) |

---

## 2. 전체 시스템 아키텍처

```mermaid
flowchart LR
    FE["프론트엔드 (HTML/JS · React/Next.js)"]
    API["FastAPI 서버 (/api/v1 · CORS · Rate Limit)"]
    BFF["TourAPI BFF 서비스 (정규화 · 병렬조회 · Singleflight)"]
    BOARD["익명 게시판 서비스 (글 · 댓글 · 비밀번호 · 신고)"]
    DB[("SQLite WAL (posts · comments · reports · cache)")]
    TOUR["한국관광공사 TourAPI (KorService2)"]

    FE <-->|"JSON over HTTP(S)"| API
    API --> BFF
    API --> BOARD
    BFF <-->|"TTL 캐시 · 일일 호출량 체크"| DB
    BFF <-->|"캐시 미스 시 호출 (.env serviceKey)"| TOUR
    BOARD <-->|"CRUD · 신고 누적"| DB
```

### 아키텍처 핵심 원칙
- **브라우저는 `apis.data.go.kr`를 직접 호출하지 않음**: 인증키 노출과 브라우저 CORS 문제를 구조적으로 차단합니다.
- **정규화·캐시 경계 일원화**: 프론트엔드는 TourAPI 내부 명세(`MobileOS`, `MobileApp`, `_type`, `lDongRegnCd` 등)를 알 필요 없이 단순하고 일관된 `/api/v1/...` 계약만 사용합니다.
- **향후 확장 대비**: SQLAlchemy 2.0 + Alembic으로 DB 계층을 분리하여, 트래픽 증가 시 `DATABASE_URL` 변경만으로 SQLite → PostgreSQL 전환이 가능하도록 설계합니다.

---

## 3. 프론트엔드 맞춤 TourAPI 데이터 설계 (BFF)

### 3.1 1차(v1) 채택 오퍼레이션 매핑 (7종)

공공데이터포털 Swagger 실측 기준(`KorService2`, 18개 오퍼레이션)에서 **삭제 예정(`미사용항목`)인 `areaCode`, `sigunguCode`, `cat1~3`를 배제**하고, 신규 표준인 **법정동 코드(`lDongRegnCd`, `lDongSignguCd`)** 중심으로 백엔드를 구성합니다.

| 프론트엔드 기능 | FastAPI 엔드포인트 | 내부 호출 `KorService2` 오퍼레이션 | 비고 (Swagger 실측 반영) |
| :--- | :--- | :--- | :--- |
| 지역 필터 드롭다운 | `GET /api/v1/regions` | `ldongCode2` | 소문자 `d` 표기. `lDongRegnCd` 미입력 시 시·도 목록, 입력 시 시·군·구 목록 |
| 관광지 목록 · 키워드 검색 | `GET /api/v1/places` | `areaBasedList2` / `searchKeyword2` | `q` 파라미터 유무에 따라 백엔드가 자동 분기. `arrange` (`A/C/D/O/Q/R`) 지원 |
| 관광지 통합 상세 화면 | `GET /api/v1/places/{contentId}` | `detailCommon2` + `detailIntro2` + `detailInfo2` + `detailImage2` | `asyncio.gather` 병렬 조회 후 단일 JSON 병합. `detailCommon2` 레거시 플래그(`overviewYN` 등) 미전송 |

> **2차(v2) 확장 후보 (동일 BFF 패턴으로 추가 가능)**  
> `lclsSystmCode2`(신분류 필터), `locationBasedList2`(내 주변 지도 탐색, `radius` 최대 `20000m`), `searchFestival2`(축제), `searchStay2`(숙박), `detailPetTour2`(반려동물), `barrierFreeList2`/`Detail2`/`Image2`(무장애·열린관광지), `areaBasedSyncList2`(배치 동기화).

### 3.2 TourAPI 원본 → 프론트엔드 정규화 규칙

FastAPI 서비스 계층(`app/services/tour_normalizer.py`)이 아래 불규칙성을 모두 처리한 뒤 응답합니다.

1. **빈 결과 및 단건 객체 정규화**
   - `response.body.items`가 `""`(빈 문자열) 또는 `null` → 항상 `[]` 반환
   - `items.item`이 단일 dict 객체로 내려오는 경우 → `[item]` 배열로 통일
2. **HTML / 텍스트 정제**
   - `detailCommon2.overview` 내 `<br>`, `<br/>` → `\n`으로 변환하고 나머지 HTML 태그는 제거해 순수 텍스트 제공
   - `detailCommon2.homepage`의 `<a href="https://...">...</a>` 형태 문자열 → 안전한 `http(s)://` URL만 파싱해 `homepageUrl` 필드로 분리
3. **좌표·날짜·타입 메타 보강**
   - 문자열 `mapx`/`mapy` → `float | null` 변환 (`lng`, `lat`)
   - `contenttypeid` (`"12"` 등) → 한글 라벨(`"관광지"`)을 `contentTypeName`으로 함께 내려 프론트 하드코딩 최소화
   - `firstimage`/`firstimage2`가 빈 문자열이면 `null`로 통일 (HTTP URL은 가능한 경우 그대로 유지하되 프론트 fallback 이미지와 구분)
4. **`detailIntro2` / `detailInfo2` 타입별 응답 정리**
   - `contentTypeId`(12~39)마다 키 구성이 다르므로, 핵심 공통 요약(`hours`, `closedDays`, `parking`, `contact`, `fee` 등)을 추출한 `introSummary` + 빈 값이 제거된 `introRaw` 키-값 배열을 함께 제공하여 프론트가 타입과 무관하게 상세 표를 그릴 수 있게 합니다.
5. **인증키 이중 인코딩 방지**
   - `.env`에는 공공데이터포털의 **Decoding 키**를 기본으로 저장하고, `httpx.AsyncClient`의 `params` 딕셔너리로 넘겨 정확히 1회만 URL 인코딩되도록 통일합니다. (만약 Encoding 키를 써야 한다면 설정 플래그 `TOUR_API_KEY_ENCODED=true`로 분리 처리)

---

## 4. TourAPI 캐싱 및 일 1,000건 쿼터 보호 전략

개발계정은 **일 1,000건** 제한이 있으므로, 프론트엔드 개발·테스트와 게시판 장소 연결 과정에서 한도가 소진되지 않도록 다층 방어를 적용합니다.

### 4.1 오퍼레이션별 TTL 정책

| 대상 오퍼레이션 | 권장 TTL | 근거 |
| :--- | :--- | :--- |
| `ldongCode2` (법정동 시·도/시·군·구) | **7일 (604,800초)** | 행정구역 코드는 변경 빈도가 극히 낮음 |
| `areaBasedList2` (지역 기반 목록) | **6시간 (21,600초)** | 목록 탐색 시 페이지 재방문 캐시 적중률 극대화 |
| `searchKeyword2` (키워드 검색) | **6시간 (21,600초)** | 동일 키워드 반복 검색 및 새로고침 방어 |
| `detailCommon2` / `Intro2` / `Info2` / `Image2` | **24시간 (86,400초)** | 상세 페이지 1회 진입당 최대 4회 호출을 24시간 동안 1세트로 압축 |

### 4.2 캐시 키 및 장애·한도 대응
- **캐시 키 생성**: `sha256("{operation}:" + canonical_sorted_query_without_serviceKey)` — `serviceKey`는 캐시 키와 DB에 절대 기록하지 않습니다.
- **Singleflight(중복 호출 병합)**: 캐시가 만료된 순간 동일 키로 동시 요청이 들어오면 `asyncio.Lock`(키별)으로 업스트림 호출을 1회만 수행하고 결과를 공유합니다.
- **일일 호출 예산 가드 (`api_usage_daily`)**:
  - `TOUR_API_DAILY_LIMIT=1000`, `TOUR_API_SOFT_LIMIT=900` 설정
  - 당일 업스트림 호출이 `900`건을 넘기면: (1) 만료된 캐시라도 존재하면 `stale: true` 표시와 함께 반환(Stale-on-limit), (2) 캐시가 전혀 없으면 `503 TOUR_API_QUOTA_GUARD` 반환
- **업스트림 오류 폴백**: `apis.data.go.kr` 타임아웃(기본 8초) 또는 5xx 발생 시에도 만료 캐시가 있으면 우선 반환해 화면 중단 최소화.
- **상세 조회 최적화 팁**: 프론트엔드가 `GET /api/v1/places/{contentId}?contentTypeId=12`처럼 목록에서 알고 있는 `contentTypeId`를 함께 넘기면 4개 상세 API를 즉시 병렬 호출할 수 있습니다. `contentTypeId`를 생략한 경우에만 `detailCommon2`를 먼저 조회해 `contenttypeid`를 확보한 뒤 나머지 3종을 병렬 호출합니다.

---

## 5. 데이터베이스 스키마 설계 (SQLite)

> 상세 컬럼 타입·제약조건·인덱스·검증된 SQLite DDL·트랜잭션 쿼리는 [데이터베이스 테이블 설계서](./database-schema.md)를 참고하세요.

### 5.1 ERD

```mermaid
erDiagram
    POSTS ||--o{ COMMENTS : "has"
    POSTS {
        integer id PK
        text category "free | review | qna"
        text content_id "nullable, TourAPI contentid"
        text content_type_id "nullable"
        text place_title "nullable, 장소명 스냅샷"
        text place_addr "nullable, 주소 스냅샷"
        text nickname "기본값 '익명'"
        text password_hash "Argon2id 해시"
        text title
        text body
        text ip_hash "HMAC-SHA256"
        integer view_count
        integer report_count
        text status "active | blinded | deleted"
        datetime created_at
        datetime updated_at
    }
    COMMENTS {
        integer id PK
        integer post_id FK
        text nickname "기본값 '익명'"
        text password_hash "Argon2id 해시"
        text body
        text ip_hash "HMAC-SHA256"
        integer report_count
        text status "active | blinded | deleted"
        datetime created_at
        datetime updated_at
    }
    REPORTS {
        integer id PK
        text target_type "post | comment"
        integer target_id
        text reason "spam | abuse | privacy | misleading | other"
        text detail "nullable"
        text reporter_ip_hash "HMAC-SHA256"
        datetime created_at
    }
    TOUR_API_CACHE {
        text cache_key PK
        text operation
        text query_summary
        text payload_json
        datetime fetched_at
        datetime expires_at
    }
    API_USAGE_DAILY {
        text usage_date PK "YYYY-MM-DD (KST)"
        integer upstream_calls
        integer cache_hits
        datetime updated_at
    }
```

### 5.2 주요 테이블 제약 및 인덱스

1. **`posts`**
   - `category`: `CHECK (category IN ('free', 'review', 'qna'))`
   - `status`: `CHECK (status IN ('active', 'blinded', 'deleted'))`, 기본값 `'active'`
   - `content_id`: 선택 입력 (`NULL` 허용). 값이 있을 때 백엔드가 캐시된 `detailCommon2` 또는 프론트 전달값을 검증·조회해 `place_title`, `place_addr`, `content_type_id` 스냅샷을 저장합니다. *(게시판 목록 조회 시 TourAPI를 재호출하지 않기 위함)*
   - **인덱스**:
     - `idx_posts_status_created (status, created_at DESC)` — 전체 목록 최신순 조회
     - `idx_posts_category_status_created (category, status, created_at DESC)` — 카테고리별 필터
     - `idx_posts_content_id_status (content_id, status, created_at DESC)` — 특정 관광지 상세 페이지의 연관 후기 조회
2. **`comments`**
   - `post_id`: `FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE`
   - `status`: `CHECK (status IN ('active', 'blinded', 'deleted'))`
   - **인덱스**: `idx_comments_post_created (post_id, created_at ASC)`
3. **`reports`**
   - `UNIQUE (target_type, target_id, reporter_ip_hash)` — 동일 IP의 중복 신고를 DB 레벨에서 원천 차단
   - 누적 신고가 임계치(기본 `REPORT_BLIND_THRESHOLD=5`)에 도달하면 대상의 `status`를 `'blinded'`로 자동 전환
4. **`tour_api_cache`**
   - `idx_cache_expires (expires_at)` — 만료 캐시 주기적 정리용
5. **SQLite 운영 PRAGMA**
   - 연결 초기화 시 `PRAGMA journal_mode=WAL;`, `PRAGMA foreign_keys=ON;`, `PRAGMA busy_timeout=5000;` 적용해 동시 읽기/쓰기 경합을 줄입니다.

---

## 6. REST API 명세 (`/api/v1`)

### 6.1 공통 규격

- **Base Prefix**: `/api/v1`
- **시간 형식**: ISO 8601 UTC (`2026-12-22T07:30:00Z`) — 프론트엔드에서 한국 시간(KST)으로 포맷
- **공통 에러 응답 형식**:
  ```json
  {
    "error": {
      "code": "INVALID_PASSWORD",
      "message": "비밀번호가 일치하지 않습니다.",
      "details": null
    }
  }
  ```
- **민감 필드 절대 미노출**: 어떤 API 응답에도 `password_hash`, `ip_hash`, `serviceKey`는 포함하지 않습니다.

---

### 6.2 시스템 · 메타 API

| Method | Path | 설명 |
| :--- | :--- | :--- |
| `GET` | `/api/v1/health` | 서버·DB 상태 및 오늘 TourAPI 잔여 호출 예산(비민감 수치) 확인 |
| `GET` | `/api/v1/meta/content-types` | `contentTypeId` 8종 코드·라벨 + 게시판 카테고리(`free`/`review`/`qna`) + 신고 사유 목록 반환 |

---

### 6.3 관광정보 API (TourAPI BFF)

#### 1) 법정동 지역 목록 조회 — `GET /api/v1/regions`
- **Query Params**:
  - `regnCd` (`string`, 선택): 비우면 시·도 목록, 입력(예: `11`)하면 해당 시·도의 시·군·구 목록 조회
- **Response (`200 OK`)**:
  ```json
  {
    "items": [
      { "code": "11", "name": "서울특별시" },
      { "code": "26", "name": "부산광역시" }
    ],
    "meta": { "cached": true, "stale": false }
  }
  ```

#### 2) 관광지 목록 · 키워드 통합 검색 — `GET /api/v1/places`
- **Query Params**:
  - `q` (`string`, 선택, 1~50자): 입력 시 `searchKeyword2`, 비우면 `areaBasedList2` 자동 선택
  - `regnCd` (`string`, 선택): 법정동 시도 코드 (`lDongRegnCd`)
  - `signguCd` (`string`, 선택): 법정동 시군구 코드 (`lDongSignguCd`, `regnCd` 없을 시 `422` 검증 에러)
  - `contentTypeId` (`string`, 선택): `12 | 14 | 15 | 25 | 28 | 32 | 38 | 39`
  - `sort` (`string`, 기본 `title`): `title`(A) · `modified`(C) · `created`(D) · `title_img`(O) · `modified_img`(Q) · `created_img`(R)
  - `page` (`int`, 기본 `1`, `>= 1`), `size` (`int`, 기본 `12`, `1~40`)
- **Response (`200 OK`)**:
  ```json
  {
    "items": [
      {
        "contentId": "126508",
        "contentTypeId": "12",
        "contentTypeName": "관광지",
        "title": "경복궁",
        "address": "서울특별시 종로구 사직로 161",
        "thumbnailUrl": "https://...",
        "imageUrl": "https://...",
        "tel": "02-3700-3900",
        "lat": 37.5796,
        "lng": 126.9769,
        "modifiedAt": "20261201103000",
        "postCount": 4
      }
    ],
    "pagination": {
      "page": 1,
      "size": 12,
      "totalCount": 148,
      "totalPages": 13
    },
    "meta": {
      "sourceOperation": "areaBasedList2",
      "cached": true,
      "stale": false
    }
  }
  ```
  > `postCount`는 로컬 SQLite `posts` 테이블에서 `content_id IN (...) AND status = 'active'`를 단일 `GROUP BY` 쿼리로 집계해 붙여 줍니다(추가 TourAPI 호출 0회).

#### 3) 관광지 통합 상세 조회 — `GET /api/v1/places/{contentId}`
- **Query Params**:
  - `contentTypeId` (`string`, 선택): 전달 시 4개 상세 API 즉시 병렬 호출, 생략 시 `detailCommon2` 먼저 조회 후 나머지 3종 병렬 호출
  - `includeRecentPosts` (`bool`, 기본 `true`): 해당 장소에 연결된 최신 익명 게시글 최대 5건 포함 여부
- **Response (`200 OK`)**:
  ```json
  {
    "place": {
      "contentId": "126508",
      "contentTypeId": "12",
      "contentTypeName": "관광지",
      "title": "경복궁",
      "overview": "조선 왕조 제일의 법궁으로...",
      "address": "서울특별시 종로구 사직로 161",
      "zipcode": "03045",
      "tel": "02-3700-3900",
      "homepageUrl": "https://royal.khs.go.kr",
      "lat": 37.5796,
      "lng": 126.9769,
      "thumbnailUrl": "https://...",
      "imageUrl": "https://..."
    },
    "intro": {
      "summary": {
        "contact": "02-3700-3900",
        "closedDays": "매주 화요일",
        "hours": "계절별 상이",
        "parking": "주차 가능"
      },
      "rawFields": [
        { "key": "chkbabycarriage", "label": "유모차 대여", "value": "가능" }
      ]
    },
    "extraInfos": [
      { "title": "관람 소요 시간", "content": "약 1시간 30분" }
    ],
    "images": [
      { "url": "https://...", "thumbUrl": "https://...", "caption": "근정전", "copyrightCode": "Type3" }
    ],
    "community": {
      "postCount": 4,
      "recentPosts": [
        {
          "id": 12,
          "category": "review",
          "nickname": "서울산책러",
          "title": "오전 9시 입장하면 한적해요",
          "commentCount": 2,
          "createdAt": "2026-12-22T06:10:00Z"
        }
      ]
    },
    "meta": {
      "cachedParts": ["detailCommon2", "detailIntro2", "detailInfo2", "detailImage2"],
      "partialWarnings": []
    }
  }
  ```

---

### 6.4 익명 게시판 API

#### 1) 게시글 목록 조회 — `GET /api/v1/posts`
- **Query Params**:
  - `category` (`free | review | qna`, 선택)
  - `contentId` (`string`, 선택): 특정 관광지에 연결된 글만 조회
  - `q` (`string`, 선택): 제목·본문·장소명 검색 (`LIKE` 또는 추후 FTS5)
  - `sort` (`latest | views | comments`, 기본 `latest`)
  - `page` (`int`, 기본 `1`), `size` (`int`, 기본 `15`, `1~50`)
- **동작 규칙**: `status = 'active'`인 글만 노출 (`blinded`는 상세 진입 시 가림 안내 또는 목록 제외, `deleted`는 완전 제외).

#### 2) 게시글 작성 — `POST /api/v1/posts`
- **Request Body**:
  ```json
  {
    "category": "review",
    "nickname": "주말여행자",
    "password": "my-secret-password",
    "title": "경복궁 오전 방문 후기",
    "body": "아침 일찍 가니 사진 찍기 정말 좋았습니다.",
    "contentId": "126508",
    "contentTypeId": "12",
    "placeTitle": "경복궁",
    "placeAddr": "서울특별시 종로구 사직로 161"
  }
  ```
- **검증 규칙**:
  - `nickname`: 선택 (공백/미입력 시 `'익명'`, 최대 20자)
  - `password`: 필수, 4~32자 (서버에서 Argon2id 해시 저장)
  - `title`: 필수, 공백 제외 2~100자
  - `body`: 필수, 공백 제외 5~5,000자
  - `contentId`: 선택 (입력 시 캐시된 `detailCommon2`가 있으면 서버가 공식 `placeTitle`/`placeAddr`로 보정, 없으면 전달된 스냅샷을 길이·형식 검증 후 저장)
- **Response**: `201 Created` (생성된 게시글 요약 + `id`, 비밀번호 미포함)

#### 3) 게시글 상세 조회 — `GET /api/v1/posts/{postId}`
- **동작 규칙**:
  - `status == 'deleted'` → `404 NOT_FOUND`
  - `status == 'blinded'` → 본문 대신 `"신고가 누적되어 숨김 처리된 게시글입니다."` 마스킹 응답 (`isBlinded: true`)
  - `view_count` 증가 (동일 IP 해시 단시간 중복 조회수 뻥튀기 방지용 메모리 TTL 10분 디바운스 권장)
  - 댓글 목록(`comments`) 함께 반환 (`status == 'deleted'` 댓글은 `"삭제된 댓글입니다."`, `'blinded'`는 `"신고로 숨김 처리된 댓글입니다."`로 표시)

#### 4) 게시글 수정 — `PATCH /api/v1/posts/{postId}`
- **Request Body**: `{ "password": "...", "category"?: "...", "title"?: "...", "body"?: "..." }`
- **검증**: 저장된 `password_hash`와 일치 시 수정 (`200 OK`), 불일치 시 `403 INVALID_PASSWORD`. (`blinded`/`deleted` 글은 수정 불가 `409`)

#### 5) 게시글 삭제 — `DELETE /api/v1/posts/{postId}`
- **Request Body**: `{ "password": "..." }` *(또는 `X-Post-Password` 헤더 지원 가능 — REST 클라이언트 호환을 위해 본문 JSON을 기본으로 하고, 문서/프론트엔드 계약을 일치시킴)*
- **동작**: 비밀번호 일치 시 소프트 삭제(`status = 'deleted'`), `200 OK` (`{ "deleted": true }`).

#### 6) 댓글 작성 · 수정 · 삭제
| Method | Path | Request Body | 비고 |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/posts/{postId}/comments` | `{ "nickname"?, "password", "body" }` | `body` 1~1,000자, 닉네임 기본 `'익명'` |
| `PATCH` | `/api/v1/comments/{commentId}` | `{ "password", "body" }` | 비밀번호 검증 후 수정 |
| `DELETE` | `/api/v1/comments/{commentId}` | `{ "password" }` | 비밀번호 검증 후 소프트 삭제 |

#### 7) 신고 — `POST /api/v1/posts/{postId}/reports`, `POST /api/v1/comments/{commentId}/reports`
- **Request Body**:
  ```json
  {
    "reason": "spam",
    "detail": "홍보성 반복 게시글입니다."
  }
  ```
  - `reason` 허용값: `spam`(스팸/홍보), `abuse`(욕설/비방), `privacy`(개인정보 노출), `misleading`(허위 정보), `other`(기타)
- **동작**:
  - `reports` 테이블에 `(target_type, target_id, reporter_ip_hash)` 삽입
  - 이미 같은 IP가 신고한 대상이면 `409 ALREADY_REPORTED`
  - `report_count` 증가 후 `>= REPORT_BLIND_THRESHOLD`(기본 5)이면 자동으로 `status = 'blinded'` 전환
  - 응답: `{ "reported": true, "blinded": false }`

---

## 7. 보안 · 익명성 · 어뷰징 방지 설계

### 7.1 비밀키 및 GitHub 저장소 보안
- `.gitignore`에 아래 항목을 **구현 첫 단계에서 반드시 추가**합니다:
  ```gitignore
  .env
  .env.*
  !.env.example
  backend/data/*.db
  backend/data/*.db-wal
  backend/data/*.db-shm
  .venv/
  __pycache__/
  *.pyc
  ```
- 저장소에는 값이 비어 있는 `.env.example`만 커밋합니다.
- 서버 로그·에러 메시지에는 `serviceKey`가 포함된 업스트림 URL을 절대 그대로 출력하지 않고 `serviceKey=***`로 마스킹합니다.

### 7.2 익명성 및 비밀번호 보안
- **비밀번호 해시**: `pwdlib[argon2]`(Argon2id) 사용. 평문·단순 SHA256 금지.
- **IP 주소 비식별 저장**: 클라이언트 IP는 원문 그대로 DB에 저장하지 않고, 서버 비밀 솔트(`IP_HASH_SECRET`)로 `HMAC-SHA256(secret, ip)`를 계산해 해시값만 저장합니다.
- **프록시 헤더 주의**: 리버스 프록시 뒤에 배포할 때만 `TRUST_PROXY_HEADERS=true`로 `X-Forwarded-For` 최좌측 신뢰 IP를 추출하고, 로컬 직접 접속 시에는 `request.client.host`를 사용해 헤더 위조를 막습니다.

### 7.3 Rate Limit(도배 및 브루트포스 방어) 정책

| 엔드포인트 그룹 | 기본 한도 (IP 기준) | 목적 |
| :--- | :--- | :--- |
| `POST /api/v1/posts` | 분당 2회 · 시간당 10회 | 게시글 도배 방지 |
| `POST /api/v1/posts/{id}/comments` | 분당 5회 · 시간당 30회 | 댓글 도배 방지 |
| `POST .../reports` | 분당 5회 · 시간당 20회 | 악의적 신고 폭탄 방지 |
| `PATCH / DELETE` (비밀번호 검증) | 10분당 실패 10회 | 글/댓글 비밀번호 무차별 대입(Brute-force) 방어 |
| `GET /api/v1/places*` | 분당 60회 | TourAPI 쿼터 소진 유도 크롤링 방어 |

- 초과 시 `429 Too Many Requests` + `Retry-After` 헤더 + 표준 에러 JSON 반환.

### 7.4 CORS 및 XSS 방어
- **CORS**: `CORSMiddleware`에서 `ALLOWED_ORIGINS` 환경변수 리스트만 명시 허용 (예: `http://127.0.0.1:4173,http://localhost:5173,http://localhost:3000`). `allow_origins=["*"]`와 `allow_credentials=True` 조합 금지.
- **XSS**: 백엔드는 게시글·댓글을 순수 텍스트로 저장(HTML 렌더링 미지원)하고 제어문자/과도한 공백을 정리하며, 프론트엔드는 반드시 `textContent` 또는 프레임워크 기본 텍스트 이스케이프로 렌더링합니다.

---

## 8. 권장 기술 스택 및 프로젝트 구조

### 8.1 기술 스택 (Python 3.12+)
- **Web Framework**: `fastapi`, `uvicorn[standard]`
- **Validation & Config**: `pydantic>=2`, `pydantic-settings`
- **HTTP Client (TourAPI)**: `httpx` (async, connection pooling, explicit timeout)
- **Database & Migration**: `sqlalchemy>=2.0`, `aiosqlite`, `alembic`
- **Security**: `pwdlib[argon2]`, 경량 슬라이딩 윈도우 Rate Limiter (또는 `slowapi`)
- **Testing**: `pytest`, `pytest-asyncio`, `respx` (TourAPI 목킹), `httpx.AsyncClient` (`ASGITransport`)

### 8.2 디렉터리 구조

```text
Vibe coding_4th/
├── index.html                  # 기존 API 미리보기 프론트엔드 (추후 앱 UI 확장 가능)
├── styles.css
├── data.js
├── app.js
├── docs/
│   └── backend-plan.md         # 본 기획서
├── .env.example                # 환경변수 템플릿 (Git 커밋 대상)
├── .env                        # 실제 키/시크릿 (Git 제외)
└── backend/
    ├── pyproject.toml          # 의존성 및 pytest 설정
    ├── alembic.ini
    ├── alembic/
    │   └── versions/
    ├── data/                   # SQLite 파일 위치 (Git 제외)
    ├── app/
    │   ├── main.py             # FastAPI 앱 생성, lifespan, CORS, 예외 핸들러
    │   ├── core/
    │   │   ├── config.py       # Settings (pydantic-settings)
    │   │   ├── security.py     # Argon2 비밀번호 해시, HMAC IP 해시
    │   │   ├── rate_limit.py   # 슬라이딩 윈도우 Rate Limit 의존성
    │   │   └── errors.py       # 표준 에러 코드 및 Exception Handler
    │   ├── db/
    │   │   ├── session.py      # AsyncEngine, WAL PRAGMA, get_db
    │   │   └── models.py       # Post, Comment, Report, TourApiCache, ApiUsageDaily
    │   ├── schemas/
    │   │   ├── common.py       # Pagination, ErrorResponse
    │   │   ├── tour.py         # RegionItem, PlaceSummary, PlaceDetailResponse
    │   │   └── board.py        # PostCreate/Update/Out, CommentOut, ReportCreate
    │   ├── services/
    │   │   ├── tour_client.py  # apis.data.go.kr KorService2 호출 + 캐시 + 예산 가드
    │   │   ├── tour_normalizer.py  # items=""/단건/HTML 정제 및 상세 병합
    │   │   └── board_service.py    # 게시글·댓글·비밀번호·신고 비즈니스 로직
    │   └── api/
    │       └── v1/
    │           ├── router.py
    │           ├── health.py
    │           ├── tour.py     # /regions, /places, /places/{contentId}
    │           └── board.py    # /posts, /comments, /reports
    └── tests/
        ├── conftest.py         # 테스트용 인메모리 SQLite + Mock TourAPI
        ├── test_tour_api.py    # 정규화·캐시 히트·일일 한도 가드 테스트
        └── test_board_api.py   # 익명 CRUD·비밀번호 실패·중복신고·블라인드·Rate Limit 테스트
```

### 8.3 필수 환경변수 (`.env.example`)

```dotenv
# TourAPI (공공데이터포털 Decoding 키 권장)
TOUR_API_BASE_URL=https://apis.data.go.kr/B551011/KorService2
TOUR_API_SERVICE_KEY=
TOUR_API_KEY_ENCODED=false
TOUR_API_MOBILE_OS=ETC
TOUR_API_MOBILE_APP=TourBoardApp
TOUR_API_DAILY_LIMIT=1000
TOUR_API_SOFT_LIMIT=900

# Database
DATABASE_URL=sqlite+aiosqlite:///./data/app.db

# Security & CORS
IP_HASH_SECRET=change-me-to-a-long-random-string
REPORT_BLIND_THRESHOLD=5
ALLOWED_ORIGINS=http://127.0.0.1:4173,http://localhost:4173,http://localhost:5173
TRUST_PROXY_HEADERS=false
```

---

## 9. 단계별 구현 로드맵 및 검증 기준

### Phase 1: 백엔드 뼈대 & 보안 기반
- `.gitignore` 보안 항목 추가 및 `.env.example` 작성
- `backend/` 스캐폴딩 (`pyproject.toml`, `Settings`, FastAPI `lifespan`, CORS, 표준 에러 핸들러)
- SQLite `WAL` 엔진 + 5개 테이블 SQLAlchemy 모델 및 Alembic 초기 마이그레이션
- `GET /api/v1/health`, `GET /api/v1/meta/content-types` 구현

### Phase 2: TourAPI BFF & 캐시 계층
- `tour_client.py` 구현: `httpx.AsyncClient` + `tour_api_cache` TTL 조회/저장 + 키별 Singleflight + `api_usage_daily` 예산 가드
- `tour_normalizer.py` 구현: `items=""`/단건 배열화, HTML 정제, `detail*2` 4종 병렬 병합
- `GET /api/v1/regions`, `GET /api/v1/places`, `GET /api/v1/places/{contentId}` 구현
- `respx` 기반 자동화 테스트 (캐시 적중 시 업스트림 0회 호출, 빈 문자열 `items: ""` 처리, 소프트 한도 초과 시 stale 폴백 검증)

### Phase 3: 익명 게시판 & 어뷰징 방어
- `posts` / `comments` / `reports` CRUD 및 Argon2id 비밀번호 검증 구현
- `contentId` 연계 조회(`GET /api/v1/posts?contentId=...`, 관광지 목록·상세의 `postCount` 집계)
- IP 해시 기반 중복 신고 방지, 임계치 자동 블라인드, Rate Limit 의존성 적용
- `pytest` 통합 테스트 (작성→조회→비밀번호 오입력 403→수정→삭제, 중복 신고 409→5회 누적 블라인드, Rate Limit 429 검증)

### Phase 4: 프론트엔드 연동 & 저장소 반영
- FastAPI Swagger UI(`/docs`)로 전체 API 계약 확인
- 프론트엔드(기존 미리보기 또는 실제 관광 탐색 + 익명 게시판 UI)에서 `/api/v1/...` 연동 테스트
- `.env`·`*.db` 미포함 여부 `git status` 점검 후 GitHub(`101010`) 커밋·푸시

### Phase 5 (v2 확장 아이디어)
- 위치기반(`locationBasedList2`), 축제·숙박(`searchFestival2`, `searchStay2`), 반려동물(`detailPetTour2`), 무장애(`barrierFree*2`) 엔드포인트 추가
- 관리자 시크릿 키 기반 블라인드 해제·강제 삭제 API (`X-Admin-Key`)
- SQLite → PostgreSQL 전환 및 배포(Render/Railway/Fly + 프론트 Vercel)
