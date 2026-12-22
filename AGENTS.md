# 프로젝트 최상위 지침

## 1. Git Commit · Push 전 민감 파일 점검 필수 규칙

**어떤 경우에도 `git commit` 또는 `git push`를 실행하기 전에 아래 점검을 반드시 완료해야 합니다.** 사용자가 빠르게 푸시를 요청하더라도 이 절차를 생략하지 않습니다.

### 1) `.gitignore` 및 제외 대상 누락 점검
아래 유형의 중요·민감 파일이 저장소에 포함되지 않고 `.gitignore`로 정확히 가려졌는지 `git check-ignore -v`로 확인합니다.
- 환경변수 및 비밀 설정: `.env`, `.env.*` (값이 비어 있는 `.env.example`만 예외)
- 인증키·토큰·인증서: `*.pem`, `*.key`, `*.p12`, `*secret*`, `*credential*`, `*token*`
- 로컬 데이터베이스 및 백업: `*.db`, `*.db-wal`, `*.db-shm`, `*.sqlite`, `*.sqlite3`, `*.sql` 덤프
- 가상환경 및 빌드·캐시 산출물: `.venv/`, `backend/.venv/`, `node_modules/`, `__pycache__/`, `.pytest_cache/`

### 2) 스테이징 목록 및 내용(Secret) 검사
1. `git status --short`와 `git diff --cached --name-only`로 커밋·푸시될 파일 목록 전체를 확인합니다.
2. `git diff --cached`에서 실제 `serviceKey`, `TOUR_API_SERVICE_KEY`, `IP_HASH_SECRET`, API 키, 비밀번호, 토큰, 개인정보가 코드·문서·설정에 하드코딩되어 있지 않은지 검사합니다.
3. `.env.example`에는 실제 키 값이 아니라 빈 값 또는 자리표시자만 들어 있는지 확인합니다.

### 3) 이상 발견 시 조치
- 민감 파일이나 실제 키가 하나라도 스테이징되었거나 추적 대상에 포함될 가능성이 보이면 **즉시 커밋·푸시를 중단**합니다.
- `.gitignore`에 누락된 패턴을 추가하고 `git reset` / `git rm --cached`로 스테이징에서 제거한 뒤, 1~2단계를 다시 통과했을 때만 푸시합니다.

---

## 2. 로컬 개발 · 배포 보안 원칙
- 외부 API 인증키(`TOUR_API_SERVICE_KEY`)는 프론트엔드 코드나 Git 저장소에 직접 넣지 않고 서버 `.env`로만 관리합니다.
- 운영 배포 시 `.env`의 `DEV_KEY_SETUP_ENABLED`는 반드시 `false`로 설정하고, `IP_HASH_SECRET`은 충분한 길이의 랜덤 시크릿을 사용합니다.
