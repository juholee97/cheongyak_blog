// 외부 API 호출 가드(2026-10-28 사용자 지시): 공공 API가 아닌 기업 API는 많이 부르면 유료 결제가 된다 — 부르기 전에 항상 한도를 확인한다.
// 사용: await useApi('naver_hub')            // 호출 1번을 쓰고 한도를 넘으면 오류(API_BUDGET:…)를 던진다
//       await useApi('youtube', 100)         // 단위가 있는 API는 단위만큼
// 호출 횟수는 data/api_usage.json에 날짜별로 쌓인다. 한도는 아래 기본값이고 data/api_limits.json({ "naver_hub": { "day": 80 } })으로 바꾼다.
// paid:true = 한도를 넘기면 돈이 나갈 수 있는 서비스 — 기본 한도를 일부러 낮게 잡았다. 올리려면 사용자가 요금 안내를 확인한 뒤 api_limits.json을 직접 고친다.
// node zip/guard.mjs        오늘·이번 달 사용량 표
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
// tistory/common.mjs를 부르지 않는다: 그 파일은 playwright를 불러오는데, 달력 자동 배포(GitHub Actions, crawler/sh.mjs가 이 가드를 씀)에는 설치돼 있지 않다
const ROOT = fileURLToPath(new URL('..', import.meta.url));

export const DEFAULTS = {
  // 네이버 API HUB 요금표(2026-10-28 사용자가 알려 줌): 검색어 트렌드 0~30,000건 무료(30,001~50,000건 한시적 무료), 검색 API 0~775,000건 무료·하루 최대 25,000건. 기간(월/일)이 표에 없어 월 기준으로 보고 무료 구간보다 한참 낮게 잡는다
  naver_trend: { day: 300, month: 5000, paid: true, note: '네이버 API HUB 검색어 트렌드 — 무료 월 30,000건까지(표 기준, 기간 단위는 확인 못 함)' },
  naver_search: { day: 1000, month: 20000, paid: true, note: '네이버 API HUB 검색 API(뉴스) — 무료 775,000건까지, 하루 25,000건 제한' },
  youtube: { day: 3000, month: 60000, paid: false, note: 'YouTube Data API 단위(검색 100·목록 1). 기본 무료 할당 하루 10,000 — 결제 계정은 연결하지 않았다' },
  vworld: { day: 20000, month: 400000, paid: false, note: '브이월드 지오코더(무료, 일일 한도 있음 — 2026-10-28 초과)' },
  sh: { day: 400, month: 6000, paid: false, note: 'SH 공고 게시판 읽기(공식 API 없음 — 목록·글·첨부 쪽 이미지 한 번에 1회). 사이트 부담을 줄이는 한도(2026-10-28 첨부 읽기 때문에 200→400)' },
  soco: { day: 400, month: 4000, paid: false, note: '서울시 청년안심주택 누리집 읽기(공식 API 없음 — 모집공고 목록 10건·단지 한 곳에 1회, zip/youth.mjs). 사이트 부담을 줄이는 한도(2026-12-26)' },
  applyhome: { day: 40, month: 600, paid: false, note: '청약홈 무순위 공고 상세 화면과 모집공고문 PDF 읽기(zip/notice_text.mjs — 공고 하나에 2회). 사이트 부담을 줄이는 한도(2026-12-27)' },
  searchad: { day: 50, month: 500, paid: true, note: '네이버 검색광고 API 키워드 도구(tools/keyword_volume.mjs) — 조회는 광고비가 나가지 않는다고 알려졌지만 확인 못 함, 묶음 5개당 1회' },
  datago: { day: 8000, month: 160000, paid: false, note: '공공데이터포털(개발계정 API당 일 10,000)' },
  kakao_notify: { day: 5, month: 100, paid: true, note: '티스토리 무인 저장 카톡 알림(tistory/notify.mjs — claude -p haiku + PlayMCP 나와의 채팅방, 2026-11-19). API 키 로그인이면 과금될 수 있어 낮게' },
};
const FILE = () => process.env.ZIP_USAGE_FILE || join(ROOT, 'data/api_usage.json');
const read = (f, d) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return d; } };
const kst = () => new Date(Date.now() + 9 * 3600e3).toISOString();

export function limitsOf(api) {
  const custom = read(join(ROOT, 'data/api_limits.json'), {});
  return { ...(DEFAULTS[api] || { day: 0, month: 0, paid: true, note: '등록되지 않은 API — 한도를 정해야 쓸 수 있다' }), ...(custom[api] || {}) };
}

// 호출을 쓴다(동기 읽고-쓰기라 병렬 호출에서도 세는 값이 어긋나지 않는다)
export function useApi(api, n = 1) {
  const lim = limitsOf(api), day = kst().slice(0, 10), month = day.slice(0, 7), st = read(FILE(), {});
  const u = st[api] = st[api] || {};
  if (u.day !== day) { u.day = day; u.dayCount = 0; }
  if (u.month !== month) { u.month = month; u.monthCount = 0; }
  if (u.dayCount + n > lim.day || u.monthCount + n > lim.month) {
    const which = u.dayCount + n > lim.day ? `하루 ${lim.day}` : `한 달 ${lim.month}`;
    throw new Error(`API_BUDGET:${api} — ${which} 한도에 도달(${lim.paid ? '유료 전환 위험 서비스' : '무료 한도 보호'}). ${lim.note}. 한도는 data/api_limits.json에서 바꾼다`);
  }
  u.dayCount += n; u.monthCount += n;
  try { mkdirSync(join(FILE(), '..'), { recursive: true }); writeFileSync(FILE(), JSON.stringify(st, null, 1)); } catch { /* 쓸 수 없는 환경(읽기 전용)이면 이번 실행 안에서만 세지 못할 뿐 막지는 않는다 */ }
  return { dayCount: u.dayCount, monthCount: u.monthCount };
}

export const isBudgetError = (e) => /API_BUDGET:|VWORLD_QUOTA/.test(e?.message || '');

if (process.argv.includes('--check')) {
  const assert = (await import('node:assert/strict')).default;
  const { mkdtempSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  process.env.ZIP_USAGE_FILE = join(mkdtempSync(join(tmpdir(), 'guard-')), 'u.json');
  for (let i = 0; i < 300; i++) useApi('naver_trend');
  assert.throws(() => useApi('naver_trend'), /API_BUDGET:naver_trend/); // 하루 300번 넘으면 막힌다
  useApi('youtube', 100); assert.equal(read(FILE(), {}).youtube.dayCount, 100); // 단위 호출
  assert.throws(() => useApi('youtube', 3000), /API_BUDGET:youtube/); // 한 번에 한도를 넘는 단위도 막힌다
  assert.throws(() => useApi('없는API'), /API_BUDGET/); // 등록 안 된 API는 한도 0
  assert.equal(isBudgetError(new Error('API_BUDGET:x')), true);
  console.log('guard 점검 통과');
} else if (process.argv[1]?.endsWith('guard.mjs')) {
  const st = read(FILE(), {}), today = kst().slice(0, 10);
  for (const [api, d] of Object.entries(DEFAULTS)) { const l = limitsOf(api), u = st[api] || {}; console.log(`${api.padEnd(10)} 오늘 ${u.day === today ? u.dayCount : 0}/${l.day} · 이번 달 ${u.month === today.slice(0, 7) ? u.monthCount : 0}/${l.month}${l.paid ? '  [유료 위험]' : ''}`); }
}
