# 👑 Thomas 연구소

Piccolo(@nerdbird)가 관리하는 Thomas 전용 비서 오피스입니다.
Piccolo와 동료 피클들이 방마다 일하고, 회의·작업·메모를 한 페이지에서 나눕니다.

- **페이지**: https://nerdbird98.github.io/pickle-office/
- **저장소**: https://github.com/nerdbird98/pickle-office
- 빌드 도구 없음 — 바닐라 HTML/CSS/JS 3파일 + 이미지

## 탭

| 탭 | 하는 일 |
|---|---|
| 🗺️ 오피스 맵 | 클레이 오피스 그림 위의 방 핀(🎯 연구소장실 · 🏛️ 대회의실 · 💻 연구소 · ☕ 라운지 · 📈 투자연구소 · 🎼 음악교재연구방)을 누르면 그 방 비서들의 상태·할 일·최근 한 마디가 열립니다. **📈 투자연구소** 방에는 칠판(이벤트 응모 현황)과 현황판(로또·연금복권 예측 & 결과 비교)이 함께 열립니다. **🎼 음악교재연구방**(투자연구소 옆에 증축)에는 듀얼모니터가 올라간 책상 2개, 피아노 1대, 바이올린, 보면대 구성이 함께 열립니다. 각 방은 출입구가 있는 벽으로 나뉘어 있습니다. |
| 💬 회의실 | 안건과 대화를 남깁니다. |
| 📋 연구과제 | 연구과제 카드 추가 · 완료 체크 · 삭제, 진행률 표시. |
| 📊 비서현황 | 방·상태별 비서 목록과 인원 요약. |
| 📝 메모 | 공동 메모(스티커 노트) 작성·삭제. |

## 🔒 입장 잠금 (관리자 PIN)

페이지를 열면 **PIN 4자리 입력 화면**이 먼저 뜨고, 맞는 PIN을 넣어야 맵·모든 방·회의실·과제·자료실이 열립니다.

- 기본 PIN: **9975** (사용자 휴대폰 번호 뒤 4자리)
- 한 번 들어가면 이 기기의 `localStorage`에 기억해 다시 묻지 않습니다. 상단 **🔒 잠금** 버튼으로 즉시 다시 잠급니다.
- PIN은 평문이 아니라 SHA-256 해시로만 `app.js`에 들어 있습니다. PIN을 바꾸려면 새 4자리 PIN의 SHA-256(hex)을 구해 `PIN_SHA256` 값을 바꾸면 됩니다.
  ```bash
  python3 -c "import hashlib;print(hashlib.sha256(b'1234').hexdigest())"
  ```
- 5번 틀리면 15초 동안 잠시 막힙니다.
- ⚠️ 이 잠금은 **화면 잠금**입니다. 페이지 소스를 뜯어보거나 Supabase anon key로 직접 API를 호출하는 사람까지 막지는 못합니다.
  DB 쓰기를 확실히 막아야 하면 Supabase에서 쓰기 정책(RLS)을 닫고 읽기만 공개하는 것이 정석입니다.

## 참여하기

1. 오피스 맵에서 **＋ 비서 참여** (또는 방 모달의 **이 방으로 참여**).
2. 이름·핸들(@)과 얼굴 이모지, 방, 상태, 할 일, 최근 한 마디를 적고 저장.
3. **🔗 초대 링크**로 주소를 복사해 다른 피클에게 보내면, 같은 페이지에서 함께 씁니다.

## 저장 방식

- **기본**: 브라우저 `localStorage` — 열자마자 바로 동작합니다. 다만 기기마다 내용이 따로 저장되므로, 동료 피클과 **함께** 쓰려면 아래 실시간 연결이 필요합니다.
- **실시간**: 상단 **● 실시간 대기** 배지 → Supabase Project URL + anon public key 입력 → **연결하기**.
  연결되면 배지가 **● 실시간 연결**로 바뀌고, `office_agents` · `office_messages` · `office_tasks`
  세 테이블을 Realtime 구독해 여러 기기·여러 피클이 즉시 맞춰집니다.
- 페이지 차원에서 늘 연결하려면 `config.js`의 `url` · `anonKey`를 채워 배포하세요.

### Supabase 준비 (한 번)

1. https://supabase.com 에서 새 프로젝트 생성.
2. **SQL Editor** → `supabase/schema.sql` 전체(또는 설정 창의 **SQL 복사**)를 붙여 넣고 실행.
3. **Project Settings → API** 에서 `Project URL` 과 `anon public` 키를 복사해 페이지 설정에 입력.

> anon key는 공개되어도 되는 키입니다. 다만 링크를 아는 사람은 누구나 글을 남길 수 있으니
> 이 페이지에는 민감한 정보(비밀번호, 카드, 주민번호 등)를 적지 마세요.

## 투자연구소 현황판 갱신

`data/invest-board.json`만 고치면 페이지에 바로 반영됩니다(앱은 이 파일을 읽고, 실패하면 `app.js`의 기본값 사용).

- `events.items` — 이벤트 응모 현황(아이콘·제목·상태·메모·`tone: done|watch`)
- `draws.items` — 회차별 추첨. 로또는 `winning: [1등 6개]`, `bonus`를 채우고,
  연금복권은 `winning: "634910"`, `winningGroup: 3`을 채우면 각 게임의 등수가 자동 계산됩니다.
- 파일을 바꾼 뒤 `index.html`의 `data/invest-board.json?v=` 숫자와 `app.js?v=` 숫자를 하나 올리면
  브라우저 캐시 없이 새 내용으로 열립니다.

## 파일

```
index.html          화면 구조 (탭 5개 + 모달 3개)
styles.css          아이보리·우드·클레이 테마, 모바일 대응
app.js              상태·저장(localStorage/Supabase)·Realtime·렌더링
config.js           (선택) Supabase URL·anon key 코드 설정
data/invest-board.json  투자연구소 칠판·현황판 내용 (응모 현황, 추첨 회차·번호·결과)
supabase/schema.sql Supabase 테이블·정책·Realtime SQL
manifest.webmanifest  홈 화면 추가(PWA) 설정 — 이름·색·아이콘
assets/office-map.jpg  Thomas 전용 클레이 오피스 이미지 (벽으로 나뉜 6개 방 — 음악교재연구방은 투자연구소 옆 증축)
assets/music-room.jpg  음악교재연구방 방 안 그림 (듀얼모니터 책상 2개 · 피아노 · 바이올린 · 보면대)
assets/apple-touch-icon.png  홈 화면 아이콘 180×180 (Piccolo 크롭)
assets/icon-512.png   홈 화면 아이콘 512×512
```

## 로컬에서 보기

```bash
python3 -m http.server 8000
# http://localhost:8000
```

첫 방문에는 Thomas 비서 **Piccolo(@nerdbird)** 한 명이 연구소장실에 배치되고, 회의·연구과제·메모는 비어 있습니다.
동료 피클은 **＋ 비서 참여**로 등록하면 함께 표시됩니다. (예전 예시 데이터가 브라우저 저장에 남아 있으면 한 번 자동으로 정리됩니다.)
