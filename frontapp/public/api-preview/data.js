window.TOUR_API_DATA = {
  baseUrl: "https://apis.data.go.kr/B551011/KorService2",
  contentTypes: [
    { id: "12", name: "관광지", examples: "고궁, 공원, 전망대, 해수욕장" },
    { id: "14", name: "문화시설", examples: "박물관, 미술관, 기념관, 도서관" },
    { id: "15", name: "축제공연행사", examples: "지역축제, 전시, 공연, 박람회" },
    { id: "25", name: "여행코스", examples: "추천 당일·테마 여행 코스" },
    { id: "28", name: "레포츠", examples: "스키장, 캠핑장, 래프팅, 트레킹" },
    { id: "32", name: "숙박", examples: "호텔, 펜션, 한옥스테이, 게스트하우스" },
    { id: "38", name: "쇼핑", examples: "전통시장, 면세점, 특산품점" },
    { id: "39", name: "음식점", examples: "한식, 카페, 향토음식점" }
  ],
  gotchas: [
    {
      title: "1. areaCode · sigunguCode · cat1~3 삭제 예정(미사용항목)",
      body: "data.go.kr 공식 Swagger 기준으로 areaCode·sigunguCode는 법정동 코드(lDongRegnCd, lDongSignguCd)로, cat1~cat3는 분류체계 코드(lclsSystm1~3)로 대체 중입니다. 새로 만드는 기능은 법정동·분류체계 파라미터를 우선 사용하세요."
    },
    {
      title: "2. SERVICE_KEY_IS_NOT_REGISTERED_ERROR (이중 인코딩)",
      body: "data.go.kr는 Encoding 키와 Decoding 키를 함께 제공합니다. 이미 %2B·%3D가 포함된 Encoding 키를 URLSearchParams나 axios params에 넣으면 한 번 더 인코딩되어 실패합니다. 코드에서는 Decoding 키 + 자동 인코딩(또는 Encoding 키 직접 결합) 중 한 가지로 통일하세요."
    },
    {
      title: "3. 결과 0건일 때 items가 빈 문자열(\"\")로 반환됨",
      body: "검색 결과가 없을 때 response.body.items가 배열이나 객체가 아닌 \"\"(빈 문자열)로 내려오는 경우가 있습니다. items?.item에 바로 .map()을 호출하면 에러가 나므로 Array.isArray() 방어 코드를 꼭 넣으세요."
    },
    {
      title: "4. 브라우저 CORS 및 인증키 노출 보안",
      body: "프론트엔드 코드에 serviceKey를 직접 적거나 GitHub(101010)에 올리면 키가 노출됩니다. 배포 서비스에서는 .env와 서버 API 라우트(프록시)를 거쳐 호출하세요."
    }
  ],
  groups: [
    { id: "code", label: "코드 조회" },
    { id: "list", label: "목록 · 검색" },
    { id: "detail", label: "상세 조회" }
  ],
  endpoints: [
    // --- CODE (4) ---
    {
      id: "areaCode2",
      group: "code",
      koreanTitle: "지역코드 조회 (구 체계)",
      description: "전국 시·도 코드 또는 특정 시·도의 시·군·구 코드 목록을 조회합니다. 신규 프로젝트는 법정동 코드(ldongCode2) 사용을 함께 검토하세요.",
      viewType: "code",
      isNew: false,
      notes: [
        { type: "warn", text: "목록·검색 Swagger에서 areaCode/sigunguCode는 삭제예정(미사용항목)으로 표시되며 법정동 코드(lDongRegnCd, lDongSignguCd)로 대체되고 있습니다." },
        { type: "info", text: "예시 대표 시·도 코드: 1 서울, 2 인천, 3 대전, 4 대구, 5 광주, 6 부산, 7 울산, 8 세종, 31 경기, 32 강원, 39 제주" }
      ],
      params: [
        { name: "numOfRows", type: "number", required: false, default: "20", desc: "한 페이지 결과 수" },
        { name: "pageNo", type: "number", required: false, default: "1", desc: "페이지 번호" },
        { name: "areaCode", type: "text", required: false, default: "", placeholder: "예: 1 (서울)", desc: "비워두면 시·도 목록, 입력하면 해당 시·도의 시·군·구 목록 조회" }
      ],
      responseFields: [
        { key: "rnum", desc: "일련번호" },
        { key: "code", desc: "지역 코드 (예: \"1\", \"2\")" },
        { key: "name", desc: "지역명 (예: \"서울\", \"인천\")" }
      ],
      sampleResponse: {
        response: {
          header: { resultCode: "0000", resultMsg: "OK" },
          body: {
            items: {
              item: [
                { rnum: 1, code: "1", name: "서울" },
                { rnum: 2, code: "2", name: "인천" },
                { rnum: 3, code: "3", name: "대전" },
                { rnum: 4, code: "6", name: "부산" },
                { rnum: 5, code: "39", name: "제주" }
              ]
            },
            numOfRows: 20,
            pageNo: 1,
            totalCount: 17
          }
        }
      }
    },
    {
      id: "ldongCode2",
      group: "code",
      koreanTitle: "법정동 코드 조회",
      description: "KorService2의 표준 지역 필터인 법정동 시·도/시·군·구 코드를 조회합니다. areaBasedList2·searchKeyword2 등의 lDongRegnCd/lDongSignguCd 값을 여기서 얻습니다.",
      viewType: "code",
      isNew: true,
      notes: [
        { type: "info", text: "data.go.kr Swagger 실측 기준 엔드포인트 표기는 소문자 d가 포함된 /ldongCode2 입니다." },
        { type: "info", text: "lDongRegnCd를 비우면 전체 시·도 목록을 조회하며, lDongListYn=Y면 전체 법정동 목록을 한 번에 조회합니다." }
      ],
      params: [
        { name: "numOfRows", type: "number", required: false, default: "20", desc: "한 페이지 결과 수" },
        { name: "pageNo", type: "number", required: false, default: "1", desc: "페이지 번호" },
        { name: "lDongRegnCd", type: "text", required: false, default: "11", placeholder: "예: 11 (서울)", desc: "법정동 시도코드 (입력 없을 시 전체 시도목록 호출)" },
        { name: "lDongListYn", type: "select", required: false, default: "N", options: ["", "N", "Y"], desc: "법정동 목록조회 여부 (N: 코드조회, Y: 전체목록조회)" }
      ],
      responseFields: [
        { key: "code", desc: "법정동 코드" },
        { key: "name", desc: "법정동 지역명" },
        { key: "lDongRegnCd / lDongSignguCd", desc: "시·도 및 시·군·구 코드 (실제 응답 필드명은 키 호출로 확인)" }
      ],
      sampleResponse: {
        response: {
          header: { resultCode: "0000", resultMsg: "OK" },
          body: {
            items: {
              item: [
                { rnum: 1, code: "110", name: "종로구" },
                { rnum: 2, code: "140", name: "중구" },
                { rnum: 3, code: "170", name: "용산구" },
                { rnum: 4, code: "680", name: "강남구" }
              ]
            },
            numOfRows: 20,
            pageNo: 1,
            totalCount: 25
          }
        }
      }
    },
    {
      id: "categoryCode2",
      group: "code",
      koreanTitle: "서비스 분류코드 조회 (구 체계)",
      description: "관광지 타입(contentTypeId)별 대분류(cat1)·중분류(cat2)·소분류(cat3) 서비스 코드를 단계별로 조회합니다.",
      viewType: "code",
      isNew: false,
      notes: [
        { type: "warn", text: "목록·검색 Swagger에서 cat1~cat3는 삭제예정(미사용항목)으로 표시되며 분류체계 코드(lclsSystm1~3)로 대체되고 있습니다." },
        { type: "info", text: "cat2를 지정하려면 cat1이 먼저 필요하고, cat3을 지정하려면 cat1·cat2가 모두 필요합니다." }
      ],
      params: [
        { name: "numOfRows", type: "number", required: false, default: "20", desc: "한 페이지 결과 수" },
        { name: "pageNo", type: "number", required: false, default: "1", desc: "페이지 번호" },
        { name: "contentTypeId", type: "select", required: false, default: "12", options: ["", "12", "14", "15", "25", "28", "32", "38", "39"], desc: "관광 타입 ID" },
        { name: "cat1", type: "text", required: false, default: "", placeholder: "예: A01", desc: "대분류 코드" },
        { name: "cat2", type: "text", required: false, default: "", placeholder: "예: A0101", desc: "중분류 코드", dependsOn: "cat1" },
        { name: "cat3", type: "text", required: false, default: "", placeholder: "예: A01010100", desc: "소분류 코드", dependsOn: "cat1, cat2" }
      ],
      responseFields: [
        { key: "rnum", desc: "일련번호" },
        { key: "code", desc: "분류 코드 (예: A01, A02)" },
        { key: "name", desc: "분류명 (예: 자연, 인문(문화/예술/역사))" }
      ],
      sampleResponse: {
        response: {
          header: { resultCode: "0000", resultMsg: "OK" },
          body: {
            items: {
              item: [
                { rnum: 1, code: "A01", name: "자연" },
                { rnum: 2, code: "A02", name: "인문(문화/예술/역사)" },
                { rnum: 3, code: "A03", name: "레포츠" },
                { rnum: 4, code: "A04", name: "쇼핑" }
              ]
            },
            numOfRows: 20,
            pageNo: 1,
            totalCount: 4
          }
        }
      }
    },
    {
      id: "lclsSystmCode2",
      group: "code",
      koreanTitle: "분류체계 코드 조회",
      description: "KorService2의 표준 신규 분류체계 코드(1Depth~3Depth: lclsSystm1~3)를 조회합니다. 목록 조회 API의 분류 필터 값을 얻는 데 사용합니다.",
      viewType: "code",
      isNew: true,
      notes: [
        { type: "warn", text: "lclsSystm2는 lclsSystm1 필수, lclsSystm3은 lclsSystm1·lclsSystm2가 모두 필수입니다." },
        { type: "info", text: "lclsSystmListYn=Y로 전체 목록조회, N으로 코드조회를 선택할 수 있습니다." }
      ],
      params: [
        { name: "numOfRows", type: "number", required: false, default: "20", desc: "한 페이지 결과 수" },
        { name: "pageNo", type: "number", required: false, default: "1", desc: "페이지 번호" },
        { name: "lclsSystm1", type: "text", required: false, default: "", placeholder: "1Depth 코드", desc: "분류체계 1Depth 코드" },
        { name: "lclsSystm2", type: "text", required: false, default: "", placeholder: "2Depth 코드", desc: "분류체계 2Depth 코드", dependsOn: "lclsSystm1" },
        { name: "lclsSystm3", type: "text", required: false, default: "", placeholder: "3Depth 코드", desc: "분류체계 3Depth 코드", dependsOn: "lclsSystm1, lclsSystm2" },
        { name: "lclsSystmListYn", type: "select", required: false, default: "N", options: ["", "N", "Y"], desc: "분류체계 목록조회 여부 (N: 코드조회, Y: 전체목록조회)" }
      ],
      responseFields: [
        { key: "code", desc: "분류체계 코드" },
        { key: "name", desc: "분류체계 명칭" }
      ],
      sampleResponse: {
        response: {
          header: { resultCode: "0000", resultMsg: "OK" },
          body: {
            items: {
              item: [
                { rnum: 1, code: "NA", name: "자연 (예시 코드)" },
                { rnum: 2, code: "HS", name: "역사·문화 (예시 코드)" },
                { rnum: 3, code: "LS", name: "레저·체험 (예시 코드)" }
              ]
            },
            numOfRows: 20,
            pageNo: 1,
            totalCount: 3
          }
        }
      }
    },

    // --- LIST & SEARCH (7) ---
    {
      id: "areaBasedList2",
      group: "list",
      koreanTitle: "지역기반 관광정보 조회",
      description: "법정동·관광타입·분류체계 조건을 조합해 관광지 목록을 페이징으로 조회합니다. 여행 서비스 목록 화면의 핵심 API입니다.",
      viewType: "cards",
      isNew: false,
      notes: [
        { type: "info", text: "목록에서 받은 contentid와 contenttypeid를 detailCommon2·detailIntro2 등에 전달해 상세 화면을 만듭니다." },
        { type: "info", text: "arrange 실측값: A=제목순, C=수정일순, D=생성일순 / 대표이미지 필수 정렬: O=제목순, Q=수정일순, R=생성일순" },
        { type: "warn", text: "areaCode·sigunguCode·cat1~3는 공식 Swagger에서 삭제예정(미사용항목)이므로 lDongRegnCd·lclsSystm1~3 사용을 권장합니다." }
      ],
      params: [
        { name: "numOfRows", type: "number", required: false, default: "10", desc: "한 페이지 결과 수" },
        { name: "pageNo", type: "number", required: false, default: "1", desc: "페이지 번호" },
        { name: "arrange", type: "select", required: false, default: "A", options: ["", "A", "C", "D", "O", "Q", "R"], desc: "A=제목, C=수정일, D=생성일 / 이미지필수: O=제목, Q=수정일, R=생성일" },
        { name: "contentTypeId", type: "select", required: false, default: "12", options: ["", "12", "14", "15", "25", "28", "32", "38", "39"], desc: "관광 타입 ID" },
        { name: "lDongRegnCd", type: "text", required: false, default: "11", placeholder: "예: 11 (서울)", desc: "법정동 시도 코드 (ldongCode2 조회)" },
        { name: "lDongSignguCd", type: "text", required: false, default: "", placeholder: "예: 110 (종로구)", desc: "법정동 시군구 코드", dependsOn: "lDongRegnCd" },
        { name: "lclsSystm1", type: "text", required: false, default: "", placeholder: "1Depth 코드", desc: "분류체계 1Depth 코드" },
        { name: "lclsSystm2", type: "text", required: false, default: "", placeholder: "2Depth 코드", desc: "분류체계 2Depth 코드", dependsOn: "lclsSystm1" },
        { name: "lclsSystm3", type: "text", required: false, default: "", placeholder: "3Depth 코드", desc: "분류체계 3Depth 코드", dependsOn: "lclsSystm1, lclsSystm2" },
        { name: "modifiedtime", type: "text", required: false, default: "", placeholder: "YYYYMMDD", desc: "수정일 필터" },
        { name: "areaCode", type: "text", required: false, default: "", placeholder: "미사용(삭제예정)", desc: "미사용항목(삭제예정) — lDongRegnCd로 대체" }
      ],
      responseFields: [
        { key: "contentid", desc: "콘텐츠 고유 ID (상세 조회의 핵심 키)" },
        { key: "contenttypeid", desc: "관광 타입 ID (12, 14, 15, ...)" },
        { key: "title", desc: "장소명" },
        { key: "addr1 / addr2", desc: "기본 주소 / 상세 주소" },
        { key: "mapx / mapy", desc: "WGS84 경도(X) / 위도(Y)" },
        { key: "firstimage / firstimage2", desc: "대표 원본 이미지 / 썸네일 URL" },
        { key: "createdtime / modifiedtime", desc: "등록일시 / 수정일시 (YYYYMMDDHHMMSS)" }
      ],
      sampleResponse: {
        response: {
          header: { resultCode: "0000", resultMsg: "OK" },
          body: {
            items: {
              item: [
                {
                  contentid: "126508",
                  contenttypeid: "12",
                  title: "경복궁 (샘플 예시)",
                  addr1: "서울특별시 종로구 사직로 161",
                  areacode: "1",
                  mapx: "126.9769",
                  mapy: "37.5796",
                  firstimage: "",
                  tel: "02-3700-3900",
                  modifiedtime: "20261201103000"
                },
                {
                  contentid: "126509",
                  contenttypeid: "12",
                  title: "창덕궁 (샘플 예시)",
                  addr1: "서울특별시 종로구 율곡로 99",
                  areacode: "1",
                  mapx: "126.9910",
                  mapy: "37.5794",
                  firstimage: "",
                  tel: "02-3668-2300",
                  modifiedtime: "20261128141500"
                },
                {
                  contentid: "126535",
                  contenttypeid: "12",
                  title: "남산서울타워 (샘플 예시)",
                  addr1: "서울특별시 용산구 남산공원길 105",
                  areacode: "1",
                  mapx: "126.9882",
                  mapy: "37.5512",
                  firstimage: "",
                  tel: "02-3455-9277",
                  modifiedtime: "20261120090000"
                }
              ]
            },
            numOfRows: 10,
            pageNo: 1,
            totalCount: 3
          }
        }
      }
    },
    {
      id: "locationBasedList2",
      group: "list",
      koreanTitle: "위치기반 관광정보 조회",
      description: "GPS 좌표(경도 mapX, 위도 mapY)를 중심으로 지정 반경(radius, 최대 20,000m) 안의 주변 관광정보를 조회합니다.",
      viewType: "cards",
      isNew: false,
      notes: [
        { type: "info", text: "mapX가 경도(약 126~129), mapY가 위도(약 33~38)이며 radius 최대값은 20000m(20km)입니다." },
        { type: "info", text: "arrange 실측값: A=제목, C=수정일, D=생성일, E=거리순 / 이미지 필수: O=제목, Q=수정일, R=생성일, S=거리순" }
      ],
      params: [
        { name: "mapX", type: "text", required: true, default: "126.9780", placeholder: "경도 (WGS84)", desc: "GPS X좌표 (WGS84 경도)" },
        { name: "mapY", type: "text", required: true, default: "37.5665", placeholder: "위도 (WGS84)", desc: "GPS Y좌표 (WGS84 위도)" },
        { name: "radius", type: "number", required: true, default: "2000", desc: "거리반경 (단위: m, 최대 20000m = 20km)" },
        { name: "numOfRows", type: "number", required: false, default: "10", desc: "한 페이지 결과 수" },
        { name: "pageNo", type: "number", required: false, default: "1", desc: "페이지 번호" },
        { name: "contentTypeId", type: "select", required: false, default: "", options: ["", "12", "14", "15", "25", "28", "32", "38", "39"], desc: "관광 타입 ID" },
        { name: "arrange", type: "select", required: false, default: "E", options: ["", "A", "C", "D", "E", "O", "Q", "R", "S"], desc: "E=거리순, S=거리순(대표이미지 필수), A/C/D/O/Q/R" },
        { name: "lDongRegnCd", type: "text", required: false, default: "", placeholder: "예: 11", desc: "법정동 시도 코드" },
        { name: "lDongSignguCd", type: "text", required: false, default: "", placeholder: "예: 140", desc: "법정동 시군구 코드", dependsOn: "lDongRegnCd" },
        { name: "lclsSystm1", type: "text", required: false, default: "", placeholder: "1Depth 코드", desc: "분류체계 1Depth 코드" },
        { name: "modifiedtime", type: "text", required: false, default: "", placeholder: "YYYYMMDD", desc: "수정일 필터" }
      ],
      responseFields: [
        { key: "dist", desc: "중심 좌표로부터의 거리 (m)" },
        { key: "title", desc: "장소명" },
        { key: "addr1", desc: "주소" },
        { key: "mapx / mapy", desc: "장소 경도 / 위도" },
        { key: "contentid", desc: "콘텐츠 고유 ID" }
      ],
      sampleResponse: {
        response: {
          header: { resultCode: "0000", resultMsg: "OK" },
          body: {
            items: {
              item: [
                {
                  contentid: "126504",
                  contenttypeid: "12",
                  title: "덕수궁 (샘플 예시)",
                  addr1: "서울특별시 중구 세종대로 99",
                  dist: "215.4",
                  mapx: "126.9751",
                  mapy: "37.5658",
                  firstimage: ""
                },
                {
                  contentid: "129156",
                  contenttypeid: "14",
                  title: "서울시립미술관 (샘플 예시)",
                  addr1: "서울특별시 중구 덕수궁길 61",
                  dist: "482.7",
                  mapx: "126.9739",
                  mapy: "37.5641",
                  firstimage: ""
                }
              ]
            },
            numOfRows: 10,
            pageNo: 1,
            totalCount: 2
          }
        }
      }
    },
    {
      id: "searchKeyword2",
      group: "list",
      koreanTitle: "키워드 검색 조회",
      description: "사용자가 입력한 검색어(keyword)로 전국 관광지·맛집·숙박·행사를 통합 검색합니다.",
      viewType: "cards",
      isNew: false,
      notes: [
        { type: "info", text: "한글 keyword는 UTF-8 URL 인코딩이 필요합니다. 아래 URL과 코드 예제는 자동 인코딩합니다." },
        { type: "warn", text: "areaCode·sigunguCode·cat1~3는 공식 Swagger에서 삭제예정(미사용항목)입니다. 지역 필터는 lDongRegnCd/lDongSignguCd를 사용하세요." }
      ],
      params: [
        { name: "keyword", type: "text", required: true, default: "경복궁", placeholder: "검색어 입력", desc: "요청 키워드 (UTF-8 인코딩 필수)" },
        { name: "numOfRows", type: "number", required: false, default: "10", desc: "한 페이지 결과 수" },
        { name: "pageNo", type: "number", required: false, default: "1", desc: "페이지 번호" },
        { name: "arrange", type: "select", required: false, default: "A", options: ["", "A", "C", "D", "O", "Q", "R"], desc: "A=제목, C=수정일, D=생성일 / 이미지필수: O/Q/R" },
        { name: "contentTypeId", type: "select", required: false, default: "", options: ["", "12", "14", "15", "25", "28", "32", "38", "39"], desc: "특정 타입으로 필터" },
        { name: "lDongRegnCd", type: "text", required: false, default: "", placeholder: "예: 11", desc: "법정동 시도 코드" },
        { name: "lDongSignguCd", type: "text", required: false, default: "", placeholder: "예: 110", desc: "법정동 시군구 코드", dependsOn: "lDongRegnCd" },
        { name: "lclsSystm1", type: "text", required: false, default: "", placeholder: "1Depth 코드", desc: "분류체계 1Depth 코드" }
      ],
      responseFields: [
        { key: "contentid", desc: "콘텐츠 고유 ID" },
        { key: "contenttypeid", desc: "관광 타입 ID" },
        { key: "title", desc: "제목" },
        { key: "addr1", desc: "주소" },
        { key: "firstimage", desc: "대표 이미지 URL" }
      ],
      sampleResponse: {
        response: {
          header: { resultCode: "0000", resultMsg: "OK" },
          body: {
            items: {
              item: [
                {
                  contentid: "126508",
                  contenttypeid: "12",
                  title: "경복궁 (샘플 예시)",
                  addr1: "서울특별시 종로구 사직로 161",
                  mapx: "126.9769",
                  mapy: "37.5796",
                  tel: "02-3700-3900"
                },
                {
                  contentid: "129854",
                  contenttypeid: "14",
                  title: "국립고궁박물관 (샘플 예시)",
                  addr1: "서울특별시 종로구 효자로 12",
                  mapx: "126.9749",
                  mapy: "37.5766",
                  tel: "02-3701-7500"
                }
              ]
            },
            numOfRows: 10,
            pageNo: 1,
            totalCount: 2
          }
        }
      }
    },
    {
      id: "searchFestival2",
      group: "list",
      koreanTitle: "행사·축제 정보 조회",
      description: "시작일(eventStartDate, 필수)과 종료일(eventEndDate)을 기준으로 전국 축제·공연·행사 목록을 조회합니다.",
      viewType: "cards",
      isNew: false,
      notes: [
        { type: "info", text: "날짜 형식은 YYYYMMDD(8자리 숫자)이며 arrange는 A/C/D 및 대표이미지 필수 O/Q/R을 지원합니다." },
        { type: "warn", text: "areaCode·sigunguCode·cat1~3는 삭제예정(미사용항목)이므로 lDongRegnCd/lDongSignguCd·lclsSystm1~3를 사용하세요." }
      ],
      params: [
        { name: "eventStartDate", type: "text", required: true, default: "20261201", placeholder: "YYYYMMDD", desc: "행사 시작일 (필수)" },
        { name: "eventEndDate", type: "text", required: false, default: "20261231", placeholder: "YYYYMMDD", desc: "행사 종료일 (선택)" },
        { name: "numOfRows", type: "number", required: false, default: "10", desc: "한 페이지 결과 수" },
        { name: "pageNo", type: "number", required: false, default: "1", desc: "페이지 번호" },
        { name: "arrange", type: "select", required: false, default: "A", options: ["", "A", "C", "D", "O", "Q", "R"], desc: "A=제목, C=수정일, D=생성일 / 이미지필수: O/Q/R" },
        { name: "lDongRegnCd", type: "text", required: false, default: "", placeholder: "예: 11", desc: "법정동 시도 코드" },
        { name: "lDongSignguCd", type: "text", required: false, default: "", placeholder: "예: 110", desc: "법정동 시군구 코드", dependsOn: "lDongRegnCd" },
        { name: "lclsSystm1", type: "text", required: false, default: "", placeholder: "1Depth 코드", desc: "분류체계 1Depth 코드" },
        { name: "modifiedtime", type: "text", required: false, default: "", placeholder: "YYYYMMDD", desc: "수정일 필터" }
      ],
      responseFields: [
        { key: "eventstartdate", desc: "행사 시작일 (YYYYMMDD)" },
        { key: "eventenddate", desc: "행사 종료일 (YYYYMMDD)" },
        { key: "title", desc: "축제·행사명" },
        { key: "addr1", desc: "개최 주소" },
        { key: "tel", desc: "문의 전화" }
      ],
      sampleResponse: {
        response: {
          header: { resultCode: "0000", resultMsg: "OK" },
          body: {
            items: {
              item: [
                {
                  contentid: "3000001",
                  contenttypeid: "15",
                  title: "겨울 빛축제 (샘플 예시)",
                  addr1: "서울특별시 종로구 세종대로 일대",
                  eventstartdate: "20261212",
                  eventenddate: "20270110",
                  tel: "02-000-0000"
                },
                {
                  contentid: "3000002",
                  contenttypeid: "15",
                  title: "해맞이 문화행사 (샘플 예시)",
                  addr1: "강원특별자치도 강릉시 창해로 일대",
                  eventstartdate: "20261231",
                  eventenddate: "20270101",
                  tel: "033-000-0000"
                }
              ]
            },
            numOfRows: 10,
            pageNo: 1,
            totalCount: 2
          }
        }
      }
    },
    {
      id: "searchStay2",
      group: "list",
      koreanTitle: "숙박 정보 조회",
      description: "호텔, 펜션, 한옥스테이, 게스트하우스 등 숙박 시설(contentTypeId=32) 목록을 전용으로 조회합니다.",
      viewType: "cards",
      isNew: false,
      notes: [
        { type: "info", text: "객실 종류·요금·체크인/아웃 정보는 응답받은 contentid로 detailIntro2(개요) 및 detailInfo2(객실 반복정보)를 추가 호출하세요." }
      ],
      params: [
        { name: "numOfRows", type: "number", required: false, default: "10", desc: "한 페이지 결과 수" },
        { name: "pageNo", type: "number", required: false, default: "1", desc: "페이지 번호" },
        { name: "lDongRegnCd", type: "text", required: false, default: "50", placeholder: "예: 50 (제주, ldongCode2 확인)", desc: "법정동 시도 코드" },
        { name: "lDongSignguCd", type: "text", required: false, default: "", placeholder: "법정동 시군구 코드", desc: "법정동 시군구 코드", dependsOn: "lDongRegnCd" },
        { name: "arrange", type: "select", required: false, default: "A", options: ["", "A", "C", "D", "O", "Q", "R"], desc: "정렬 구분" },
        { name: "areaCode", type: "text", required: false, default: "", placeholder: "미사용(삭제예정)", desc: "미사용항목(삭제예정) — lDongRegnCd 대체" }
      ],
      responseFields: [
        { key: "contentid", desc: "숙박 콘텐츠 ID" },
        { key: "title", desc: "숙소명" },
        { key: "addr1", desc: "주소" },
        { key: "tel", desc: "예약·문의 전화" },
        { key: "firstimage", desc: "대표 이미지 URL" }
      ],
      sampleResponse: {
        response: {
          header: { resultCode: "0000", resultMsg: "OK" },
          body: {
            items: {
              item: [
                {
                  contentid: "3200001",
                  contenttypeid: "32",
                  title: "오션뷰 스테이 (샘플 예시)",
                  addr1: "제주특별자치도 서귀포시 중문관광로 00",
                  tel: "064-000-0000",
                  mapx: "126.4120",
                  mapy: "33.2490"
                },
                {
                  contentid: "3200002",
                  contenttypeid: "32",
                  title: "한옥 게스트하우스 (샘플 예시)",
                  addr1: "제주특별자치도 제주시 애월읍 00길 00",
                  tel: "064-000-0001",
                  mapx: "126.3100",
                  mapy: "33.4620"
                }
              ]
            },
            numOfRows: 10,
            pageNo: 1,
            totalCount: 2
          }
        }
      }
    },
    {
      id: "areaBasedSyncList2",
      group: "list",
      koreanTitle: "관광정보 동기화 목록 조회",
      description: "자체 DB에 관광 데이터를 적재해 둔 뒤 수정일(modifiedtime), 표출 여부(showflag), 이전 콘텐츠 ID(oldContentid)로 변경분을 동기화합니다.",
      viewType: "cards",
      isNew: false,
      notes: [
        { type: "info", text: "showflag=1은 표출, 0은 비표출입니다. oldContentid는 이전 DB 키 값으로 동기화 조회할 때 쓰입니다." }
      ],
      params: [
        { name: "numOfRows", type: "number", required: false, default: "10", desc: "한 페이지 결과 수" },
        { name: "pageNo", type: "number", required: false, default: "1", desc: "페이지 번호" },
        { name: "showflag", type: "select", required: false, default: "1", options: ["", "1", "0"], desc: "컨텐츠표출여부 (1=표출, 0=비표출)" },
        { name: "modifiedtime", type: "text", required: false, default: "20261201", placeholder: "YYYYMMDD", desc: "수정일 기준 증분 조회" },
        { name: "oldContentid", type: "text", required: false, default: "", placeholder: "이전 콘텐츠 ID", desc: "DB 저장 동기화 시 이전 KEY 값으로 조회 용도" },
        { name: "contentTypeId", type: "select", required: false, default: "", options: ["", "12", "14", "15", "25", "28", "32", "38", "39"], desc: "관광 타입 ID" },
        { name: "lDongRegnCd", type: "text", required: false, default: "", placeholder: "예: 11", desc: "법정동 시도 코드" },
        { name: "arrange", type: "select", required: false, default: "C", options: ["", "A", "C", "D", "O", "Q", "R"], desc: "정렬 구분" }
      ],
      responseFields: [
        { key: "contentid", desc: "콘텐츠 고유 ID" },
        { key: "showflag", desc: "표출 여부 (1 표출 / 0 비표출)" },
        { key: "modifiedtime", desc: "최종 수정일시" },
        { key: "title", desc: "장소명" }
      ],
      sampleResponse: {
        response: {
          header: { resultCode: "0000", resultMsg: "OK" },
          body: {
            items: {
              item: [
                {
                  contentid: "126508",
                  contenttypeid: "12",
                  title: "경복궁 (샘플 예시)",
                  addr1: "서울특별시 종로구 사직로 161",
                  showflag: "1",
                  modifiedtime: "20261201103000"
                }
              ]
            },
            numOfRows: 10,
            pageNo: 1,
            totalCount: 1
          }
        }
      }
    },
    {
      id: "barrierFreeList2",
      group: "list",
      koreanTitle: "무장애 정보 목록 조회",
      description: "휠체어 접근성 등 무장애(열린관광지) 여행 정보 목록을 조회합니다. data.go.kr Swagger에 새로 추가된 기능입니다.",
      viewType: "cards",
      isNew: true,
      notes: [
        { type: "info", text: "isAccessibleTourism=1이면 열린관광지 선정(지정 완료), 0이면 미선정(일반 관광지/미지정)입니다." },
        { type: "warn", text: "barrierFree*2 명세의 MobileOS 설명에는 IOS/AND/WIN/ETC가 표기되어 있습니다. 웹 테스트 시 ETC 사용이 안전합니다." }
      ],
      params: [
        { name: "numOfRows", type: "number", required: false, default: "10", desc: "한 페이지 결과 수" },
        { name: "pageNo", type: "number", required: false, default: "1", desc: "현재 페이지 번호" },
        { name: "arrange", type: "select", required: false, default: "A", options: ["", "A", "C", "D"], desc: "정렬 구분 (A=제목순, C=수정일순, D=생성일순)" },
        { name: "isAccessibleTourism", type: "select", required: false, default: "1", options: ["", "1", "0"], desc: "열린관광지 선정 여부 (1=선정, 0=미선정)" },
        { name: "contentTypeId", type: "select", required: false, default: "", options: ["", "12", "14", "15", "25", "28", "32", "38", "39"], desc: "관광 타입 ID" },
        { name: "modifiedtime", type: "text", required: false, default: "", placeholder: "YYYYMMDD", desc: "콘텐츠 수정일" },
        { name: "lDongRegnCd", type: "text", required: false, default: "", placeholder: "예: 11", desc: "법정동 시도코드" },
        { name: "lDongSignguCd", type: "text", required: false, default: "", placeholder: "예: 110", desc: "법정동 시군구코드", dependsOn: "lDongRegnCd" },
        { name: "lclsSystm1", type: "text", required: false, default: "", placeholder: "1Depth 코드", desc: "분류체계 1Depth 코드" }
      ],
      responseFields: [
        { key: "contentid", desc: "콘텐츠 ID (barrierFreeDetail2·Image2로 전달)" },
        { key: "contenttypeid", desc: "관광 타입 ID" },
        { key: "title", desc: "장소명" },
        { key: "addr1", desc: "주소" },
        { key: "firstimage", desc: "대표 이미지 URL" }
      ],
      sampleResponse: {
        response: {
          header: { resultCode: "0000", resultMsg: "OK" },
          body: {
            items: {
              item: [
                {
                  contentid: "126508",
                  contenttypeid: "12",
                  title: "열린관광지 예시 장소 A (샘플)",
                  addr1: "서울특별시 종로구 예시로 1",
                  isAccessibleTourism: "1",
                  modifiedtime: "20261201103000"
                },
                {
                  contentid: "126535",
                  contenttypeid: "12",
                  title: "열린관광지 예시 장소 B (샘플)",
                  addr1: "서울특별시 용산구 예시길 2",
                  isAccessibleTourism: "1",
                  modifiedtime: "20261125090000"
                }
              ]
            },
            numOfRows: 10,
            pageNo: 1,
            totalCount: 2
          }
        }
      }
    },

    // --- DETAIL (7) ---
    {
      id: "detailCommon2",
      group: "detail",
      koreanTitle: "공통정보 조회 (상세)",
      description: "특정 contentId의 제목, 개요(overview), 홈페이지, 전화번호, 주소, 좌표, 대표 이미지 등 공통 상세 정보를 한 번에 가져옵니다.",
      viewType: "detail",
      isNew: true,
      notes: [
        { type: "warn", text: "data.go.kr Swagger 실측 확인: overviewYN, defaultYN, firstImageYN, areacodeYN, catcodeYN, addrinfoYN, mapinfoYN, contentTypeId 파라미터는 모두 제거되었습니다." },
        { type: "info", text: "필수 파라미터는 MobileOS, MobileApp, contentId, serviceKey 4개뿐입니다." }
      ],
      params: [
        { name: "contentId", type: "text", required: true, default: "126508", placeholder: "목록에서 받은 contentid", desc: "대상 콘텐츠 ID (필수)" },
        { name: "numOfRows", type: "number", required: false, default: "10", desc: "한 페이지 결과 수" },
        { name: "pageNo", type: "number", required: false, default: "1", desc: "페이지 번호" }
      ],
      responseFields: [
        { key: "title", desc: "콘텐츠 제목" },
        { key: "overview", desc: "상세 개요 설명 (HTML 태그가 포함될 수 있어 안전하게 텍스트 정제 후 렌더링 권장)" },
        { key: "homepage", desc: "홈페이지 HTML 링크" },
        { key: "tel / telname", desc: "대표 전화번호 / 전화번호명" },
        { key: "addr1 / addr2 / zipcode", desc: "주소 및 우편번호" },
        { key: "mapx / mapy", desc: "경도 / 위도" }
      ],
      sampleResponse: {
        response: {
          header: { resultCode: "0000", resultMsg: "OK" },
          body: {
            items: {
              item: [
                {
                  contentid: "126508",
                  contenttypeid: "12",
                  title: "경복궁 (샘플 예시)",
                  tel: "02-3700-3900",
                  addr1: "서울특별시 종로구 사직로 161",
                  zipcode: "03045",
                  homepage: "https://royal.khs.go.kr (예시)",
                  mapx: "126.9769",
                  mapy: "37.5796",
                  overview: "샘플 개요 텍스트입니다. 실제 API 호출 시 overview 필드에 상세 설명과 일부 줄바꿈 HTML 태그가 포함될 수 있으므로 화면에 넣을 때는 textContent로 표시하거나 안전하게 정제(sanitize)하는 것을 권장합니다."
                }
              ]
            },
            numOfRows: 10,
            pageNo: 1,
            totalCount: 1
          }
        }
      }
    },
    {
      id: "detailIntro2",
      group: "detail",
      koreanTitle: "소개정보 조회 (상세)",
      description: "관광 타입(contentTypeId)에 따라 달라지는 운영 정보를 제공합니다. 예: 관광지는 쉬는날·이용시간·주차, 숙박은 체크인/아웃 시간 등.",
      viewType: "kv",
      isNew: false,
      notes: [
        { type: "info", text: "contentId와 contentTypeId가 모두 필수입니다. 응답 필드 구성이 contentTypeId(12~39)별로 다릅니다." }
      ],
      params: [
        { name: "contentId", type: "text", required: true, default: "126508", desc: "콘텐츠 ID (필수)" },
        { name: "contentTypeId", type: "select", required: true, default: "12", options: ["12", "14", "15", "25", "28", "32", "38", "39"], desc: "관광 타입 ID (필수)" },
        { name: "numOfRows", type: "number", required: false, default: "10", desc: "한 페이지 결과 수" },
        { name: "pageNo", type: "number", required: false, default: "1", desc: "페이지 번호" }
      ],
      responseFields: [
        { key: "infocenter", desc: "문의 및 안내 (관광지 기준)" },
        { key: "restdate", desc: "쉬는날" },
        { key: "usetime", desc: "이용시간" },
        { key: "parking", desc: "주차시설" },
        { key: "chkbabycarriage / chkpet", desc: "유모차 대여 / 애완동물 동반 가능 여부" }
      ],
      sampleResponse: {
        response: {
          header: { resultCode: "0000", resultMsg: "OK" },
          body: {
            items: {
              item: [
                {
                  contentid: "126508",
                  contenttypeid: "12",
                  infocenter: "02-3700-3900 (샘플)",
                  restdate: "매주 화요일 (샘플)",
                  usetime: "계절별 상이 · 공식 안내 확인 (샘플)",
                  parking: "주차 가능 (유료, 샘플)",
                  chkbabycarriage: "가능 (샘플)",
                  chkpet: "불가 (안내견 제외, 샘플)"
                }
              ]
            },
            numOfRows: 10,
            pageNo: 1,
            totalCount: 1
          }
        }
      }
    },
    {
      id: "detailInfo2",
      group: "detail",
      koreanTitle: "반복정보 조회 (상세)",
      description: "숙박의 객실 목록, 여행코스의 코스 순서, 관광지의 추가 안내 항목처럼 여러 줄로 반복되는 상세 데이터를 조회합니다.",
      viewType: "kv",
      isNew: false,
      notes: [
        { type: "info", text: "숙박(32)이면 roomtitle·roomsize 등 객실 항목이, 관광지(12)이면 infoname·infotext 항목이 반복 배열로 내려옵니다." }
      ],
      params: [
        { name: "contentId", type: "text", required: true, default: "126508", desc: "콘텐츠 ID (필수)" },
        { name: "contentTypeId", type: "select", required: true, default: "12", options: ["12", "14", "15", "25", "28", "32", "38", "39"], desc: "관광 타입 ID (필수)" },
        { name: "numOfRows", type: "number", required: false, default: "10", desc: "한 페이지 결과 수" },
        { name: "pageNo", type: "number", required: false, default: "1", desc: "페이지 번호" }
      ],
      responseFields: [
        { key: "serialnum", desc: "반복 일련번호" },
        { key: "infoname", desc: "안내 제목 (관광지 기준)" },
        { key: "infotext", desc: "안내 내용 (관광지 기준)" },
        { key: "roomtitle / roombasecount", desc: "객실명 / 기준 인원 (숙박=32일 때)" }
      ],
      sampleResponse: {
        response: {
          header: { resultCode: "0000", resultMsg: "OK" },
          body: {
            items: {
              item: [
                {
                  contentid: "126508",
                  contenttypeid: "12",
                  serialnum: "0",
                  infoname: "입장료 안내 (샘플)",
                  infotext: "실제 요금 및 무료 관람 대상은 공식 API 응답을 확인하세요."
                },
                {
                  contentid: "126508",
                  contenttypeid: "12",
                  serialnum: "1",
                  infoname: "관람 소요 시간 (샘플)",
                  infotext: "약 1시간 30분 ~ 2시간 (예시)"
                }
              ]
            },
            numOfRows: 10,
            pageNo: 1,
            totalCount: 2
          }
        }
      }
    },
    {
      id: "detailImage2",
      group: "detail",
      koreanTitle: "이미지 정보 조회 (상세)",
      description: "특정 콘텐츠에 연결된 원본 사진·썸네일 URL 목록을 조회합니다. 상세 화면 이미지 슬라이더에 활용합니다.",
      viewType: "images",
      isNew: false,
      notes: [
        { type: "info", text: "imageYN 실측값: Y=콘텐츠 이미지 조회, N=음식점 타입의 음식 메뉴 이미지 조회" }
      ],
      params: [
        { name: "contentId", type: "text", required: true, default: "126508", desc: "콘텐츠 ID (필수)" },
        { name: "imageYN", type: "select", required: false, default: "Y", options: ["", "Y", "N"], desc: "Y: 콘텐츠 이미지, N: 음식점 타입 음식 메뉴 이미지" },
        { name: "numOfRows", type: "number", required: false, default: "10", desc: "한 페이지 결과 수" },
        { name: "pageNo", type: "number", required: false, default: "1", desc: "페이지 번호" }
      ],
      responseFields: [
        { key: "originimgurl", desc: "원본 이미지 URL" },
        { key: "smallimageurl", desc: "썸네일 이미지 URL" },
        { key: "imgname", desc: "이미지 설명/제목" },
        { key: "cpyrhtDivCd", desc: "저작권 유형 코드 (Type1 / Type3 등 출처 표기 확인)" }
      ],
      sampleResponse: {
        response: {
          header: { resultCode: "0000", resultMsg: "OK" },
          body: {
            items: {
              item: [
                {
                  contentid: "126508",
                  imgname: "대표 전경 (샘플 슬롯 1)",
                  originimgurl: "",
                  smallimageurl: "",
                  cpyrhtDivCd: "Type3"
                },
                {
                  contentid: "126508",
                  imgname: "야간 경관 (샘플 슬롯 2)",
                  originimgurl: "",
                  smallimageurl: "",
                  cpyrhtDivCd: "Type3"
                },
                {
                  contentid: "126508",
                  imgname: "세부 건축 (샘플 슬롯 3)",
                  originimgurl: "",
                  smallimageurl: "",
                  cpyrhtDivCd: "Type3"
                }
              ]
            },
            numOfRows: 10,
            pageNo: 1,
            totalCount: 3
          }
        }
      }
    },
    {
      id: "detailPetTour2",
      group: "detail",
      koreanTitle: "반려동물 동반여행 정보",
      description: "반려동물 동반 가능 구역, 크기 제한, 구비 물품, 추가 요금 등의 상세 정보를 조회합니다.",
      viewType: "kv",
      isNew: true,
      notes: [
        { type: "info", text: "data.go.kr Swagger 실측 확인: contentId는 선택 항목이며, 비워두면 반려동물 동반여행 전체 목록을 조회합니다." }
      ],
      params: [
        { name: "contentId", type: "text", required: false, default: "126508", desc: "콘텐츠 ID (옵션, 미기입 시 전체 목록 조회)" },
        { name: "numOfRows", type: "number", required: false, default: "10", desc: "한 페이지 결과 수" },
        { name: "pageNo", type: "number", required: false, default: "1", desc: "페이지 번호" }
      ],
      responseFields: [
        { key: "acmpyTypeCd", desc: "동반 유형 (전구역 동반가능 등)" },
        { key: "acmpyPsblCpam", desc: "동반 가능 동물/크기 조건" },
        { key: "acmpyNeedMtr", desc: "동반 시 필수 준비물" },
        { key: "etcAcmpyInfo", desc: "기타 동반 유의사항" }
      ],
      sampleResponse: {
        response: {
          header: { resultCode: "0000", resultMsg: "OK" },
          body: {
            items: {
              item: [
                {
                  contentid: "126508",
                  acmpyTypeCd: "일부구역 동반가능 (샘플)",
                  acmpyPsblCpam: "소형견 기준 (샘플)",
                  acmpyNeedMtr: "목줄·배변봉투 필수 (샘플)",
                  etcAcmpyInfo: "실제 동반 가능 여부는 반드시 원본 API 응답과 현장 안내를 확인하세요."
                }
              ]
            },
            numOfRows: 10,
            pageNo: 1,
            totalCount: 1
          }
        }
      }
    },
    {
      id: "barrierFreeDetail2",
      group: "detail",
      koreanTitle: "무장애 정보 상세 조회",
      description: "특정 contentId의 주차·경사로·화장실·점자·수어 등 무장애(배리어프리) 편의시설 상세 정보를 조회합니다.",
      viewType: "kv",
      isNew: true,
      notes: [
        { type: "info", text: "필수 파라미터: MobileOS, MobileApp, serviceKey, contentId (실제 세부 응답 필드명은 인증키 호출 결과로 확인하세요)." }
      ],
      params: [
        { name: "contentId", type: "text", required: true, default: "126508", desc: "콘텐츠 ID (필수)" },
        { name: "numOfRows", type: "number", required: false, default: "10", desc: "한 페이지 결과 수" },
        { name: "pageNo", type: "number", required: false, default: "1", desc: "현재 페이지 번호" }
      ],
      responseFields: [
        { key: "contentid", desc: "콘텐츠 ID" },
        { key: "무장애 편의 필드", desc: "주차·접근로·화장실·음성안내 등 (실제 필드명은 API 응답 확인)" }
      ],
      sampleResponse: {
        response: {
          header: { resultCode: "0000", resultMsg: "OK" },
          body: {
            items: {
              item: [
                {
                  contentid: "126508",
                  note: "샘플 자리표시자입니다. 실제 무장애 상세 필드명과 값은 인증키 호출 응답을 기준으로 매핑하세요."
                }
              ]
            },
            numOfRows: 10,
            pageNo: 1,
            totalCount: 1
          }
        }
      }
    },
    {
      id: "barrierFreeImage2",
      group: "detail",
      koreanTitle: "무장애 이미지 조회",
      description: "특정 contentId의 무장애 편의시설(경사로, 주차장, 화장실 등) 관련 이미지 목록을 조회합니다.",
      viewType: "images",
      isNew: true,
      notes: [
        { type: "info", text: "필수 파라미터: MobileOS, MobileApp, serviceKey, contentId" }
      ],
      params: [
        { name: "contentId", type: "text", required: true, default: "126508", desc: "콘텐츠 ID (필수)" },
        { name: "numOfRows", type: "number", required: false, default: "10", desc: "한 페이지 결과 수" },
        { name: "pageNo", type: "number", required: false, default: "1", desc: "현재 페이지 번호" }
      ],
      responseFields: [
        { key: "contentid", desc: "콘텐츠 ID" },
        { key: "이미지 URL·설명 필드", desc: "무장애 시설 이미지 목록 (실제 필드명은 API 응답 확인)" }
      ],
      sampleResponse: {
        response: {
          header: { resultCode: "0000", resultMsg: "OK" },
          body: {
            items: {
              item: [
                {
                  contentid: "126508",
                  imgname: "무장애 접근로 예시 (샘플 슬롯 1)",
                  originimgurl: "",
                  smallimageurl: "",
                  cpyrhtDivCd: "Type3"
                },
                {
                  contentid: "126508",
                  imgname: "장애인 주차구역 예시 (샘플 슬롯 2)",
                  originimgurl: "",
                  smallimageurl: "",
                  cpyrhtDivCd: "Type3"
                }
              ]
            },
            numOfRows: 10,
            pageNo: 1,
            totalCount: 2
          }
        }
      }
    }
  ]
};
