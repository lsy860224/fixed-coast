# CLAUDE.md

고정비 관리 Android 앱. 웹(React+Vite) → Capacitor 9 → APK. 대상 기기는 Galaxy Z Fold 8.

## 작업 환경 전제

- 사용자는 주로 **Fold 8에서 Claude Code 클라우드 세션**으로 작업한다. 로컬 Android SDK·에뮬레이터·adb 없음.
- 클라우드 세션에서는 `dl.google.com`이 막혀 Android SDK를 받을 수 없다 → **APK 빌드·검증은 GitHub Actions**에서 한다.
  push 후 `gh api "repos/lsy860224/fixed-coast/actions/runs?branch=<브랜치>&per_page=1"`로 결과를 확인한다.
- Capacitor 9는 Node 24 이상 필요. 세션 기본 Node가 22면 `export PATH=/opt/node24/bin:$PATH`.
- 답변·주석·UI 문구는 한국어. 사용자는 간결한 표·체크리스트·바로 쓸 수 있는 코드를 선호한다.

## 명령어

| 목적 | 명령 |
| --- | --- |
| 테스트 | `npm test` |
| 타입 체크 + 웹 빌드 | `npm run build` |
| 웹 미리보기 | `npx vite preview --port 4173` |
| Fold 크기 스크린샷 | `node scripts/screenshots.cjs <폴더>` (preview 서버 실행 중일 때) |
| Android에 웹 반영 | `npx cap sync android` (플러그인 추가 후 필수) |
| 아이콘 재생성 | `node scripts/gen-android-icons.cjs assets/icon.svg android/app/src/main/res` |

UI를 바꾸면 커밋 전에 스크린샷(커버 416×658, 메인 1088×822)을 찍어 직접 확인한다.

## 구조와 규칙

- `src/domain/` — 순수 함수만. 날짜는 `Date` 대신 `'YYYY-MM-DD'` 문자열(`IsoDate`)로 다뤄 시간대 버그를 피한다.
  계산 로직을 바꾸면 `calc.test.ts`에 케이스를 추가한다.
- `src/storage/` — 저장 형식은 `StoredData.version`으로 관리한다. 필드를 바꾸면 version을 올리고
  `migrate.ts`에 이전 버전 변환을 추가한다. **기존 사용자 데이터가 깨지면 안 된다** (앱 재설치 = 데이터 손실).
  버전이 바뀌면 `loadData`가 원본을 `fixed-coast/data/backup-v<이전버전>` 키에 남긴 뒤 새 형식으로 저장한다. (현재 v2)
- 금액은 원 단위 정수. 표시는 `formatKrw`.
- 결제수단은 엔티티(`PaymentMethod`, 유형: 신용/체크/계좌이체/기타)이고 고정비는 `paymentMethodId`로 참조한다.
  이름 비교는 `paymentMethodKey`(공백·대소문자 무시), 같은 이름 찾기는 `findMethodByName` (`src/domain/paymentMethod.ts`).
- **날짜 의미**: 고정비의 결제일(`billingDay`) = 카드 **승인일**(이용 내역이 생기는 날).
  신용카드는 `CardSettlement`(카드 결제일 + 이용기간)로 실제 **출금일**을 계산한다 (`src/domain/settlement.ts`).
  - 이용기간은 결제월 기준 상대일(`RelativeDay`: 전전월/전월/당월 + 1–31일, 31 = 말일).
  - 승인일이 어느 회차에도 안 들면(빈 날짜) 다음 회차로 넘긴다. 체크카드·계좌이체·미설정 카드는 승인일 = 출금일.
  - **주말·공휴일**: 카드 대금(정산 설정 카드)과 계좌이체는 다음 영업일로 미룬다(`adjustForHoliday`). 체크카드·기타는 그날 그대로.
    회차 묶음 키는 원래 결제일(`cycle.payDate`), 표시·합계는 실제 출금일(`withdrawalDate`).
- 공휴일은 `src/domain/holidays.ts`. 양력 공휴일·대체공휴일은 규칙으로 계산하고, 음력(설·부처님오신날·추석)·선거일·임시공휴일만 표로 둔다.
  **매년 갱신**: 우주항공청 월력요항(6월경 다음 해 발표)·임시공휴일 발표를 보고 `LUNAR`/`EXTRA`/`HOLIDAY_DATA_UNTIL`을 고치고 `holidays.test.ts`에 그 해 목록을 추가한다.
- 요약의 "이번 달 출금/남은 출금"과 출금일정 화면은 **출금일 기준**(`src/domain/schedule.ts`), 월 환산 합계는 승인 기준.
- 화면 설정(목록 정렬, 비중 탭)은 `usePreference`로 저장한다. 데이터 스키마(`StoredData`)와 별개.
- 레이아웃 브레이크포인트는 600px 하나 (`styles/app.css`와 `hooks.ts`의 `WIDE_QUERY`를 함께 바꿀 것).
  접기/펴기 때 Activity가 재생성되지 않도록 매니페스트 `configChanges`가 설정돼 있다 → 상태는 유지되고 CSS만 바뀐다.
- 화면 가장자리는 `env(safe-area-inset-*)`를 쓴다 (Capacitor SystemBars가 edge-to-edge 처리).
- Android 뒤로가기는 `useBackButton`으로 처리한다. 시트·모달을 추가하면 여기서 닫히게 한다.

## 보안·개인정보

- 사용자의 실제 금융 데이터(백업 JSON 등)를 저장소에 커밋하지 않는다. 테스트·스크린샷은 가짜 데이터만.
- 외부 서버 전송 기능은 사용자가 명시적으로 요청할 때만 추가한다.
- `android/app/debug.keystore`는 dev 앱 전용 공개 키(의도적으로 커밋). release 키는 GitHub Secrets에만 있다.

## 빌드·배포 (`.github/workflows/android.yml`)

- 모든 브랜치 push → dev APK(`com.fixedcoast.app.dev`) → prerelease `dev-<run>` (최근 5개 유지)
- `main` push / `v*` 태그 → 서명된 release APK(`com.fixedcoast.app`) → 정식 Release (시크릿이 있을 때만)
- versionCode = GitHub run number, versionName = `package.json` version + `-b<run>`
- 네이티브 플러그인을 추가하면 `npx cap sync android` 후 생성된 `android/` 변경도 함께 커밋한다.
- **작업을 마치면 항상 설치 링크를 보낸다** (사용자 요청). push → CI 성공 확인 → 새 릴리스의 링크 두 개를 답변 끝에 넣는다:
  ```bash
  gh api "repos/lsy860224/fixed-coast/releases?per_page=1" --jq '.[0] | .html_url, .assets[0].browser_download_url'
  ```
  (릴리스 페이지 = Obtainium·브라우저용, APK 직접 링크 = 폰에서 눌러 바로 설치)
