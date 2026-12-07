# 우리팀 플레이어 카드

풋살 팀 전용 모바일 웹앱. 개인 링크로 들어와 동료 칭찬으로 쌓인 플레이어 카드를 보고, 경기 후 서로 평가하고, 관리자가 수요일 팀을 편성한다.

- 실행: `npm install` → `npm run dev` (메모리 DB) → http://localhost:8787/setup.html 에서 명단 등록
- 테스트: `npm test`
- 배포: Vercel + Neon Postgres. 환경변수 `DATABASE_URL`, `SETUP_KEY`
- 팀원 이름·평가 등 실제 데이터는 이 저장소에 없고 DB에만 있다.
