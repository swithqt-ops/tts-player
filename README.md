# TTS 암기

운동하면서 공부한 내용을 듣고 외우기 위한 아이폰용 웹앱(PWA).
텍스트/마크다운 → Google Cloud TTS **WaveNet(ko-KR)** → mp3 에피소드 → 스크립트와 함께 재생.

- Cloudflare Worker 하나가 앱 화면과 API를 함께 제공합니다.
- 스크립트·재생 위치·월 사용량은 D1, mp3는 KV에 저장되어 기기 간에 동기화됩니다.
- KV 무료 용량은 계정 전체 1GB입니다(3분 30초 에피소드 약 1,100개). 가득 차면 에피소드를 지우거나 R2로 옮깁니다.
- 각 기기에는 사본(IndexedDB)이 남아 있어 인터넷 없이도 들을 수 있습니다.
- 생성된 에피소드는 수정할 수 없고 삭제만 가능합니다(삭제하면 모든 기기에서 사라집니다).

## 보안

- Google API 키와 앱 비밀번호는 Worker 비밀값(`GOOGLE_TTS_KEY`, `APP_PASSWORD`)으로만 저장합니다. 저장소, 앱 화면, 폰에는 들어가지 않습니다.
- 로그인 외의 모든 API는 로그인 쿠키(HttpOnly, Secure, SameSite=Strict, 1년)가 있어야 합니다. 로그인 시도는 IP당 1분에 5회 정도로 제한합니다.
- `APP_PASSWORD`를 바꾸면 모든 기기가 로그아웃됩니다.
- API 키는 **API 제한: Cloud Text-to-Speech API**만 걸어 둡니다. 서버가 호출하므로 *웹사이트* 제한을 걸면 동작하지 않습니다.
- 서버가 월 사용량을 세어 3,900,000자에서 생성을 막습니다(WaveNet 무료 한도 4,000,000자). 이 앱을 거치지 않은 사용량은 세지 못합니다.

## 배포 (Cloudflare)

처음 한 번 (만들어진 ID는 `wrangler.jsonc`에 적습니다):

```bash
npx wrangler kv namespace create tts-player-audio
npx wrangler d1 migrations apply tts-player --remote
npm run deploy
npx wrangler secret put APP_PASSWORD
npx wrangler secret put GOOGLE_TTS_KEY
```

이후에는 `npm run deploy`만 실행합니다(테스트 → 빌드 → 배포).

## 개발

로컬 실행에는 `.dev.vars` 파일(저장소에서 제외됨)에 `APP_PASSWORD`와 `GOOGLE_TTS_KEY`가 필요합니다.

```bash
npm install
npx wrangler d1 migrations apply tts-player --local
npm run dev      # http://localhost:8787
npm test
```

## 아이콘

원본은 `design/icon-source.png`(1181×1181)이고, `public/`의 아이콘(180/192/512px)은 이 원본을 축소한 PNG입니다. 아이폰이 홈 화면 아이콘을 오래 기억하므로, 아이콘을 바꿀 때는 파일명의 버전(`-v4`)을 올려야 반영됩니다.

## 동작 방식

- 마크다운 → 문장 목록: 제목은 한 문장, 목록은 항목별, 링크는 텍스트만 읽고, 코드블록·표·이미지·URL은 건너뜁니다.
- 문장마다 WaveNet으로 합성(동시 4건)하고, mp3 프레임을 세어 정확한 길이를 구해 하나의 mp3로 이어 붙입니다.
  이 길이로 재생 중인 문장 하이라이트와 탭 이동을 구현합니다.
- 재생: 이전/다음 문장, 배속(0.75–2x), 문장 탭 이동, 마지막 재생 위치 기억, 잠금화면 컨트롤(Media Session).
