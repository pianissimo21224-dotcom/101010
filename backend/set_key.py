#!/usr/bin/env python3
"""Safely store data.go.kr TourAPI serviceKey into project root .env."""

from getpass import getpass
from pathlib import Path
import sys

ENV_PATH = Path(__file__).resolve().parent.parent / ".env"


def main() -> int:
    if not ENV_PATH.exists():
        print(f"오류: {ENV_PATH} 파일이 없습니다.")
        return 1

    print("크롬 data.go.kr 상세 화면에서 '일반 인증키 (Decoding)'를 복사한 뒤 아래에 붙여넣고 Enter를 누르세요.")
    print("(보안을 위해 입력한 키는 화면에 표시되지 않습니다.)")
    raw_key = getpass("TOUR_API_SERVICE_KEY: ").strip()

    if not raw_key:
        print("취소: 키가 비어 있습니다.")
        return 1

    if " " in raw_key or len(raw_key) < 20 or len(raw_key) > 250:
        print(
            f"오류: 입력값이 올바른 인증키 형식이 아닌 것 같습니다 (길이 {len(raw_key)}자, 공백 포함 여부 확인)."
        )
        return 1

    is_encoded = "true" if "%" in raw_key else "false"
    lines = ENV_PATH.read_text(encoding="utf-8").splitlines()
    out = []
    found_key = False
    found_enc = False

    for line in lines:
        if line.startswith("TOUR_API_SERVICE_KEY="):
            out.append(f"TOUR_API_SERVICE_KEY={raw_key}")
            found_key = True
        elif line.startswith("TOUR_API_KEY_ENCODED="):
            out.append(f"TOUR_API_KEY_ENCODED={is_encoded}")
            found_enc = True
        else:
            out.append(line)

    if not found_key:
        out.append(f"TOUR_API_SERVICE_KEY={raw_key}")
    if not found_enc:
        out.append(f"TOUR_API_KEY_ENCODED={is_encoded}")

    ENV_PATH.write_text("\n".join(out) + "\n", encoding="utf-8")
    print(f"저장 완료! (.env 반영됨 · 길이={len(raw_key)}자 · TOUR_API_KEY_ENCODED={is_encoded})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
