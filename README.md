# 고정비 (fixed-coast)

월세·통신비·보험·구독료 같은 **고정비를 관리하는 Android 앱**.
Galaxy Z Fold 8에 맞춰 접힘(커버 화면)·펼침(메인 화면) 레이아웃을 따로 잡았고, 데이터는 기기 안에만 저장한다.

| 화면 | 레이아웃 |
| --- | --- |
| 커버 (접힘, 폭 600dp 미만) | 1단: 요약 → 목록 → 카테고리. 추가·수정은 전체화면 시트 |
| 메인 (펼침, 폭 600dp 이상) | 2단: 왼쪽 요약·목록 / 오른쪽 폼 또는 카테고리 비중 |

### 주요 기능

- 고정비 등록 (매월·매년·매주), 월 환산·연간 합계, 카테고리/결제수단별 비중
- 목록 보기 3가지: **결제일순 / 결제수단별 / 출금일정**
- **결제수단 관리**: 신용카드·체크카드·계좌이체·기타
  - 신용카드는 **카드 결제일**과 **이용기간**(예: 전월 12일 ~ 당월 11일)을 입력
  - 각 항목의 결제일 = 카드 **승인일** → 이용기간에 맞춰 실제 **통장 출금일**을 계산
  - 출금일정 화면에서 카드별 대금(이용기간 승인분 묶음)과 계좌이체를 날짜순으로 확인
  - 카드 대금·계좌이체 출금일이 **주말·공휴일이면 다음 영업일**로 계산 (대체공휴일·설·추석 포함, 공휴일 표는 매년 갱신)

## 기술 스택

| 영역 | 선택 | 이유 |
| --- | --- | --- |
| UI | React 19 + TypeScript + Vite 8 | 폰에서 Claude로 수정하기 쉬운 웹 기술 |
| 앱 패키징 | Capacitor 9 (Android, targetSdk 37) | 웹 코드를 그대로 APK로. 알림·파일 등 네이티브 플러그인 |
| 저장 | `@capacitor/preferences` (SharedPreferences) | 서버 없음. WebView 저장소와 달리 OS가 정리하지 않음 |
| 빌드 | GitHub Actions | 폰에는 Android SDK가 없으므로 클라우드에서 APK 빌드 |
| 설치·업데이트 | GitHub Releases + [Obtainium](https://github.com/ImranR98/Obtainium) | 새 빌드가 나오면 폰에서 바로 업데이트 |

## 앱 두 개: dev와 release

| | dev 앱 | release 앱 |
| --- | --- | --- |
| 패키지 | `com.fixedcoast.app.dev` | `com.fixedcoast.app` |
| 런처 이름 | 고정비 dev | 고정비 |
| 언제 빌드되나 | **모든 브랜치 push** | `main` push 또는 `v*` 태그 |
| 게시 위치 | Releases의 prerelease `dev-<번호>` (최근 5개 유지) | Releases의 정식 릴리스 |
| 서명 | 저장소에 커밋된 **공개** 디버그 키 | GitHub Secrets의 **비공개** 키 |
| 용도 | 새 기능 테스트 | **실제 데이터 입력용** |

두 앱은 패키지명이 달라 **동시에 설치되고 데이터도 따로** 저장된다.
dev 키는 공개되어 있으므로 실제 금융 정보는 release 앱에만 넣는다.

## Fold 8에 설치하기

### 1. Obtainium 설치 (최초 1회)

1. 폰 브라우저에서 Obtainium GitHub Releases의 최신 APK를 받아 설치한다.
   (설정 → 애플리케이션 → 특별한 접근 → **알 수 없는 앱 설치**에서 브라우저 허용)
2. Obtainium → **Add App** → URL에 `https://github.com/lsy860224/fixed-coast`
3. 앱 두 개를 따로 추가한다.

| 추가할 앱 | Obtainium 설정 |
| --- | --- |
| release 앱 | Include prereleases **끔** |
| dev 앱 | Include prereleases **켬**, Filter release titles by regex: `^dev` |

이후 새 빌드가 올라오면 Obtainium이 알려주고, 누르면 업데이트 설치된다.

### 2. Obtainium 없이 수동 설치

GitHub → Releases → 원하는 릴리스의 `fixed-coast-*.apk`를 받아 설치.

## 릴리스 서명 (최초 1회)

release 앱을 만들려면 저장소 시크릿 2개가 필요하다. 없으면 dev 앱만 빌드된다.

GitHub → 저장소 **Settings → Secrets and variables → Actions → New repository secret**

| 이름 | 값 |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | 키스토어 파일(`.jks`)을 base64로 인코딩한 한 줄 |
| `ANDROID_KEYSTORE_PASSWORD` | 키스토어 비밀번호 (키 별칭은 `fixedcoast`) |

> [!WARNING]
> 이 키를 잃어버리면 기존 release 앱 위에 업데이트를 설치할 수 없다 (삭제 후 재설치 = 데이터 삭제).
> 키스토어와 비밀번호는 비밀번호 관리자 등에 따로 백업해 둔다. 저장소에는 절대 커밋하지 않는다.

## 개발 흐름 (폰에서)

```
Fold 8에서 Claude Code(웹/앱)에 요청
  → Claude가 브랜치에 커밋·push
  → GitHub Actions가 dev APK 빌드 (약 5분)
  → Obtainium에서 "고정비 dev" 업데이트 → 테스트
  → 괜찮으면 main에 병합 → release 앱 업데이트
```

## 로컬 명령어

```bash
npm install          # Node 24 이상
npm run dev          # 웹 개발 서버 (브라우저에서 UI 확인)
npm test             # 단위 테스트 (vitest)
npm run build        # 타입 체크 + 웹 빌드
npm run cap:sync     # 웹 빌드를 android/에 복사
npm run android:apk  # dev APK 빌드 (Android SDK 필요)
```

## 디렉터리

```
src/
  domain/      타입·계산 로직 (월 환산, 다음 결제일, 요약) + 테스트
  storage/     기기 저장소 접근, 스키마 마이그레이션 + 테스트
  components/  화면 컴포넌트
  hooks.ts     상태·뒤로가기·접힘 감지 훅
  styles/      CSS (커버/메인 브레이크포인트 600px)
android/       Capacitor가 생성한 Android 프로젝트
assets/        앱 아이콘 원본 (icon.svg)
scripts/       아이콘 생성, Fold 크기 스크린샷
.github/       APK 빌드·배포 워크플로
```
