# てるてるぼうず — 실시간 기상 반응형 웹앱

기상청 초단기실황(getUltraSrtNcst)으로 현재 위치의 **강수 형태 · 강수량 · 풍속**을 받아, Three.js로 만든 테루테루보즈의 천(Verlet 클로스 시뮬레이션)과 흔들림, 비·눈 입자를 실시간으로 바꿉니다.

## 파일 구성

| 파일 | 설명 | 커밋 |
|---|---|---|
| `index.html` | 화면 전체 (HTML·CSS·JS 한 파일, Three.js는 CDN) | O |
| `worker.js` | Cloudflare Worker 프록시 (인증키를 서버에서만 붙임) | O |
| `config.local.example.js` | 로컬 설정 예시 | O |
| `config.local.js` | **로컬 실습용 인증키** — `.gitignore` 처리됨 | **X** |

### 인증키를 어디에 두나

`index.html` 맨 위 설정 블록:

```js
var SERVICE_KEY = '';   // 개인 실습용 일반 인증키
var PROXY_URL   = '';   // 공개 배포용 Worker 주소
```

- **PROXY_URL이 있으면** 프록시로 호출합니다 (공개 배포).
- 없으면 **SERVICE_KEY**로 기상청 API를 브라우저에서 직접 호출합니다 (개인 실습).
- **둘 다 비어 있을 때만** 화면에 인증키 입력창이 나타납니다 (입력한 키는 그 브라우저의 localStorage에만 저장).
- localhost나 파일로 열면 `config.local.js`를 추가로 읽어 위 값을 덮어씁니다. 그래서 키는 `config.local.js`에만 두고, 저장소의 `index.html`은 항상 `SERVICE_KEY = ''`로 둡니다.

## 1. 인증키 발급

1. [공공데이터포털](https://www.data.go.kr)에 로그인합니다.
2. [기상청_단기예보 ((구)_동네예보) 조회서비스](https://www.data.go.kr/data/15084084/openapi.do)에서 **활용신청**을 합니다. 개발계정은 보통 바로 승인됩니다.
3. 마이페이지 → 데이터활용 → Open API → 활용신청 현황에서 **일반 인증키**를 복사합니다. Encoding과 Decoding 중 어느 것을 써도 됩니다.
4. 일일 호출 제한은 10,000회입니다.

## 2. 로컬 실행 (개인 실습)

```bash
cp config.local.example.js config.local.js
```

`config.local.js`의 `SERVICE_KEY`에 키를 넣습니다. 위치 권한은 HTTPS나 localhost에서만 동작하므로 로컬 서버로 엽니다.

```bash
python3 -m http.server 8000
```

브라우저에서 `http://localhost:8000`을 열면 위치 권한 요청 → 격자 변환 → API 호출이 자동으로 진행됩니다.

## 3. Worker 프록시 배포 (wrangler)

공개 배포에서는 브라우저가 키를 갖지 않고, Worker가 키를 붙여 기상청에 대신 요청합니다.

1. `worker.js` 상단의 허용 출처를 본인 Pages 주소로 바꿉니다. 경로 없이 출처만 씁니다.
   ```js
   const ALLOWED_ORIGINS = ['https://hunyd.github.io'];
   ```
2. Cloudflare에 로그인합니다.
   ```bash
   npx wrangler login
   ```
3. 배포합니다.
   ```bash
   npx wrangler deploy worker.js --name teru-proxy --compatibility-date 2026-11-01
   ```
   출력에 나오는 주소를 적어 둡니다 (예: `https://teru-proxy.내계정.workers.dev`).
4. 인증키를 secret으로 등록합니다. 프롬프트에 키를 붙여 넣습니다.
   ```bash
   npx wrangler secret put KMA_SERVICE_KEY --name teru-proxy
   ```
5. 확인합니다. `Origin`이 허용 목록과 같아야 응답이 옵니다.
   ```bash
   curl -H "Origin: https://hunyd.github.io" "https://teru-proxy.내계정.workers.dev/?base_date=20261127&base_time=1600&nx=60&ny=127"
   ```

참고:
- 같은 시각·격자 요청은 Worker가 5분간 캐시해 호출 수를 아낍니다.
- Origin 제한은 브라우저 CORS 기준입니다. 서버 간 호출까지 막지는 못합니다. 키 자체는 Worker 밖으로 나가지 않습니다.
- 허용 출처를 코드 대신 변수로 주려면 대시보드나 `--var ALLOWED_ORIGINS:https://hunyd.github.io`로 `ALLOWED_ORIGINS`(쉼표 구분)를 설정합니다.

## 4. GitHub Pages 배포

1. `index.html`의 `PROXY_URL`에 Worker 주소를 넣고, `SERVICE_KEY`가 `''`인지 확인합니다.
2. 커밋 전에 키가 들어가지 않았는지 확인합니다. `config.local.js`만 나오거나 아무것도 나오지 않아야 합니다.
   ```bash
   grep -rl "본인키앞8자리" . --exclude-dir=.git
   ```
   ```bash
   git status --ignored
   ```
3. 저장소 루트에 `index.html`이 오도록 push 합니다.
4. GitHub 저장소 → Settings → Pages → Build and deployment → **Deploy from a branch**, Branch `main` / `/(root)`를 선택합니다.
5. `https://hunyd.github.io/저장소이름/`으로 접속합니다. Worker의 허용 출처는 경로를 뺀 `https://hunyd.github.io`입니다.

## 동작 요약

- **위치**: 접속하면 바로 위치 권한을 요청합니다. 위도·경도를 기상청 격자(nx, ny)로 변환하고, 지역명은 OpenStreetMap Nominatim 역지오코딩으로 표시합니다. 위치를 얻지 못하면 '지역 정보 없음'으로 표시하고, 임의 지역으로 대체하지 않습니다.
- **갱신**: 매시 정각 자료가 10분 이후 제공되므로 매시 15분에 다시 조회합니다(1시간 주기). 현재 시각은 매초 갱신합니다(한국 표준시). API가 실패하면 상태를 표시하고 10→20→40→60→120→300초 간격으로 재시도합니다.
- **강수 형태**: PTY 1·2·5·6 → 비, 3·7 → 눈, 0 → 맑음.
- **시각화 범위**: 강수량 0~150mm/h, 풍속 0~60m/s에 로그 스케일을 적용합니다.
- **천 시뮬레이션**: 원형 천 한 장을 머리 공에 씌우고 목에서 실로 묶은 구조입니다. 머리·목은 인형 강체를 따라 형태를 유지합니다. 목 아래 치마는 Verlet 적분과 거리 제약(방사·링·전단·굽힘)으로 계산합니다. 늘어남은 강하게, 압축은 약하게 처리해 주름이 생깁니다. 목 기준 최대 거리 제약과 길이 상한을 두어 강풍에서도 메시가 늘어나거나 찢어지지 않습니다.
- **표정**: 글자(へのへのもへ)는 그대로 두고 기울기·크기·위치만 바꿉니다. 맑음은 웃는 얼굴(입 へ를 뒤집은 ∨), 비는 울상(눈썹 안쪽↑, 깊은 へ), 눈은 가장 찌그러진 얼굴(찌푸린 눈썹, 찡그린 눈)입니다. 테스트 모드에서도 같은 규칙이 적용됩니다.
- **젖음**: 비가 오면 무게·중력·감쇠가 늘고 탄성은 줄어 천이 처집니다. 색이 어두워지고 광택이 생깁니다.
- **입자 순환**: 화면을 벗어난 빗줄기·눈송이는 반대편(바람 상류)으로 되돌려 강풍에서도 밀도가 유지됩니다.
- **테스트 모드**: 하단의 강수 형태와 수치를 클릭해 바꾸면 자동으로 테스트 모드가 됩니다. '실시간 복귀'를 누르면 API 값으로 돌아갑니다.
- **최적화**: 기기 성능에 따라 메시 해상도, 입자 수, 렌더링 해상도, 그림자 해상도를 정합니다. 실행 중 프레임이 떨어지면 해상도와 입자 수를 더 낮춥니다.

## 출처

- 기상 데이터: 기상청 단기예보 조회서비스 (공공데이터포털), 공공누리 제1유형
- 지역명: © OpenStreetMap contributors (Nominatim)
