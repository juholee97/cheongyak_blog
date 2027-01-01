// 서울주택도시개발공사(SH) 입주자 모집공고(i-sh.co.kr 「주택임대 > 공고 및 공지」) → schedule.json 항목 (2026-10-28).
// 공식 API가 없다(공공데이터포털에 SH 공고 API 0건 — 파일 자료뿐): 게시판 목록(robots.txt가 허용하는 /main 경로)을 읽고, 모집공고 글 본문에서 접수 일정을 뽑는다.
// 호출은 zip/guard.mjs의 'sh'로 센다(하루 쪽 수·글 수 한도). 사이트에 부담 주지 않게 요청 사이에 쉰다.
import { pathToFileURL } from 'node:url';
import { reviewSH, onlineSHIds } from './sh_review.mjs';
import { useApi } from '../zip/guard.mjs';
const BASE = 'https://www.i-sh.co.kr/main/lay2/program/S1T294C297/www/brd/m_241';
const UA = { 'user-agent': 'Mozilla/5.0 (compatible; cheongyak-calendar; +https://aulee.tistory.com)' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const clean = (h) => String(h || '').replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&middot;/g, '·').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/\s+/g, ' ');

// 모집공고 글만: 「입주자 모집공고」·「모집 공고」. 당첨자 발표·사전점검·계약 안내·입주 안내·정정·변경은 뺀다
export const isRecruit = (title) => /모집\s*공고|입주자\s*모집/.test(title) && !/당첨자|예비입주자\s*발표|사전점검|계약\s*안내|입주\s*안내|입주안내|정정|변경|취소|연기|결과|발표|서류\s*심사|심사\s*서류|서류\s*제출|제출\s*안내|임대상가|기숙사|돌보미|사무지원|채용|직원|기간제|인턴|매력일자리.*참여자\s*모집/.test(title); // 집이 아닌 사람 모집(2026-11-11: 희망돌보미 사무지원 공고가 달력·주간 글에 들어감)

// 제목 → 종류
export function kindOf(title) {
  if (/장기전세|시프트/.test(title)) return '장기전세';
  if (/미리내집/.test(title)) return '미리내집';
  if (/사회주택/.test(title)) return '사회주택';
  if (/행복주택/.test(title)) return '행복주택';
  if (/수요자\s*맞춤/.test(title)) return '수요자맞춤형';
  if (/매입임대|전세형|신혼부부\(?수요자|든든전세|도심\s*내/.test(title)) return '매입임대';
  if (/국민임대|공공임대|통합공공|영구임대|재개발임대/.test(title)) return '공공임대';
  if (/분양|공공주택\s*분양/.test(title)) return '분양';
  return '공공임대'; // 종류를 못 정하면 SH 임대주택으로 보고 공공임대
}

// 본문에서 날짜 범위 뽑기: 「2026년 10월 28일(수) ~ 2026년 11월 3일(화)」「’26. 11. 4. ~ 11. 6.」「11월 4일 ~ 11월 6일」
export function dates(s, year) {
  const out = [];
  let y = year;
  // 한글 표기(2026년 10월 28일 · 11월 3일)와 점 표기(’26. 11. 4. · 11. 6.)를 둘 다 읽는다. 점 표기는 끝 점이 있어야 날짜로 본다
  const re = /(?:(\d{4})\s*년\s*)?(\d{1,2})\s*월\s*(\d{1,2})\s*일|(?<![\d.])(2[5-9])\s*\.\s*(\d{1,2})\s*\.\s*(\d{1,2})(?!\d)|(?:(?:20)?(\d{2})\s*\.\s*)?(\d{1,2})\s*\.\s*(\d{1,2})\s*\./g; // 마지막: 「26.10.02」처럼 끝 점이 없는 표(표 첨부를 OCR로 읽을 때)
  for (const m of s.replace(/[’‘'`]/g, '').matchAll(re)) {
    const yy = m[1] ? +m[1] : m[4] ? 2000 + +m[4] : m[7] ? 2000 + +m[7] : null, mo = +(m[2] || m[5] || m[8]), d = +(m[3] || m[6] || m[9]); // 그룹: 1~3 한글 표기, 4~6 「26.10.02」, 7~9 「’26. 11. 4.」·「11. 6.」
    if (yy) y = yy;
    if (mo < 1 || mo > 12 || d < 1 || d > 31) continue;
    let date = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    if (out[0] && date < out[0]) date = `${y + 1}${date.slice(4)}`;
    out.push(date);
    if (out.length === 2) break;
  }
  return out;
}

// 본문 줄 머리 → 단계. 게시글에 「접 수 기 간」처럼 글자 사이에 띄어쓰기가 든 것이 많아 글자마다 공백을 허용한다. 먼저 맞는 것을 쓴다
const BS = String.fromCharCode(92); // 역슬래시
const lab = (w) => w.split('').join(`${BS}s*`); // 라벨은 한글뿐이라 따로 이스케이프할 것이 없다
const head = (words) => new RegExp(`(?:${words.map(lab).join('|')})${BS}s*[:：]?`);
const LINES = [
  ['p1', head(['서류접수'])], // 표로 된 첨부(OCR)에서 「서류접수 26.10.02 ~26.10.03」 — 「모집일정」 줄보다 먼저 본다
  ['p1', head(['모집신청일', '신청접수기간', '접수기간', '청약접수기간', '청약접수일', '신청기간', '접수일정', '모집일정'])],
  // 정규식의 첫 일치가 더 이른 서류심사 대상자 발표일일 수 있다. 최종 발표를 먼저 찾는다.
  ['win', head(['당첨자발표', '최종합격자발표'])],
  ['win', head(['대상자발표', '합격자발표', '발표일'])],
];

// 인터넷과 방문 일정이 다르면 인터넷 접수 기간을 대표로 쓴다.
// 표제 바로 뒤에 온 날짜만 읽고 방문·서류심사·계약 날짜는 넘겨받지 않는다.
function onlinePhases(t, year) {
  const spans = t.replace(/\s+/g, '').split(/인터넷(?:청약신청|청약접수|접수)[:：]/);
  if (spans.length !== 2) return null; // 여러 순위나 회차는 하나로 합치지 않는다.
  const period = spans[1].split(/[■□▶▷○●◆※]|방문|서류|당첨자|계약/)[0];
  const [start, finish] = period.split(/[~∼～]|부터/);
  if (!/^20\d\d(?:\.|년)/.test(start) || !/^(?:20\d\d(?:\.|년))?\d{1,2}(?:\.|월)/.test(finish || '')) return null;
  const [date, end] = dates(period, year);
  const valid = d => d && Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d;
  if (!valid(date) || !valid(end) || date > end) return null;
  // 날짜가 뒤집힌 오기를 내년으로 넘기지 않는다. 연도가 생략된 연말~연초는 허용한다.
  if (/^20\d\d/.test(finish) ? !end.startsWith(finish.slice(0, 4)) :
    end.slice(0, 4) !== date.slice(0, 4) && !(date.slice(5, 7) === '12' && end.slice(5, 7) === '01')) return null;
  const phases = [end > date ? { k: 'p1', date, end } : { k: 'p1', date }];
  const final = /당첨자(?:및예비(?:입주)?자)?발표(?:일)?[:：](20\d\d(?:\.|년)[\d.월일]+)/.exec(spans[1]);
  if (final) {
    const [win] = dates(final[1], year);
    if (valid(win) && win >= end) phases.push({ k: 'win', date: win });
  }
  return phases;
}

// 글(또는 첨부 이미지를 읽은) 텍스트 → 단계 목록. 접수일을 못 읽으면 빈 목록(발표일만 남기지 않는다)
export function phasesOf(t, year) {
  const direct = onlinePhases(t, year);
  if (direct) return direct;
  const phases = [];
  for (const [k, re] of LINES) {
    if (phases.some((p) => p.k === k)) continue;
    for (const m of t.matchAll(new RegExp(re, 'g'))) {
      // 최종일이 미정인 공고에서도 서류심사 발표를 당첨으로 대체하지 않는다.
      const prefix = t.slice(Math.max(0, m.index - 28), m.index).replace(/\s+/g, '');
      if (k === 'win' && /서류(?:심사|전형|제출|검토)?(?:대상자|합격자)?$/.test(prefix)) continue;
      const tail = t.slice(m.index + m[0].length, m.index + m[0].length + 90);
      // 다음 단계의 날짜가 앞 단계의 시작일 또는 마감일로 붙지 않도록 한다.
      const segment = k === 'win' ? tail.split(/[■□▶▷●◆]|서류\s*제출|계약\s*체결|계약\s*기간/)[0]
        : tail.split(/서류\s*(?:심사|전형|제출)\s*대상자|(?:당첨자|합격자|대상자)\s*발표/)[0];
      const [date, end] = dates(segment, year);
      if (!date) continue;
      const range = k !== 'win' || /[~∼～]|부터/.test(segment);
      phases.push(range && end && end > date ? { k, date, end } : { k, date });
      break;
    }
  }
  if (!phases.some((p) => p.k === 'p1')) phases.length = 0;
  return phases;
}

export function toShItem(row, body) {
  const whole = clean(body), a = whole.indexOf('등록일'), b = whole.indexOf('이전글'), t = a >= 0 && b > a ? whole.slice(a, b) : whole, year = +String(row.date).slice(0, 4) || new Date().getFullYear();
  const phases = phasesOf(t, year); // 첨부파일에만 일정이 있는 글은 비어 있다 — crawler/sh_attach.mjs가 첨부 이미지를 읽어 채운다
  // 「상시 접수」처럼 날짜가 없으면 접수일 = 공고일, 발표는 비움
  const name = row.title.replace(/^(\[NEW\]\s*)/, '').replace(/\s+/g, ' ').trim();
  const addr = /(?:소재지|위치|사업지)\s*[:：]\s*([^-■·]{4,60})/.exec(t)?.[1]?.trim() || null;
  const units = +((/(?:모집\s*(?:호수|세대)|공급\s*호수)\s*[:：]?\s*(?:총\s*)?(\d{1,5})\s*(?:호|세대)/.exec(t) || /총\s*(\d{1,5})\s*(?:호|세대)/.exec(t) || [])[1]) || null;
  const gu = /([가-힣]{1,4}구)\s*(?:신혼|도전숙|은빛|청년|주택|\()/.exec(row.title)?.[1] || /서울(?:특별)?시\s*([가-힣]+구)/.exec(addr || t)?.[1] || null; // 제목의 「노원구 도전숙」이 먼저, 없으면 본문 소재지
  return reviewSH({
    id: `sh-${row.seq}`, name, source: 'sh', region: '서울', district: gu, kind: kindOf(row.title), units, pricePerPyeong: null, address: addr,
    noticeDate: /^\d{4}-\d\d-\d\d$/.test(row.date) ? row.date : null,
    applyhomeUrl: `${BASE}/view.do?seq=${row.seq}`, homepageUrl: 'https://www.i-sh.co.kr', phases,
  }, body, t);
}

function parseList(h) {
  return [...h.matchAll(/<tr>\s*<td>\d+<\/td>[\s\S]*?getDetailView\('(\d+)'\)[\s\S]*?<\/a>\s*<\/td>[\s\S]*?<td class="num">\s*(\d{4}-\d\d-\d\d)\s*<\/td>/g)]
    .map((m) => ({ seq: m[1], date: m[2], title: clean(m[0].match(/getDetailView[\s\S]*?<\/a>/)[0]).replace(/^.*?;return false;"?>?/, '').replace(/\bNEW\b/, '').replace(/\s+/g, ' ').trim() }));
}

async function readSH(path) {
  useApi('sh');
  const r = await fetch(BASE + path, { headers: UA, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error('SH ' + path + ' HTTP ' + r.status);
  return r.text();
}

function detailRow(seq, html) {
  const title = clean(/<th\s+scope="col"\s+colspan="3"[^>]*>([\s\S]*?)<\/th>/i.exec(html)?.[1]).trim();
  const date = /등록일\s*:\s*(\d{4}-\d\d-\d\d)/.exec(clean(html))?.[1];
  if (!title || !date) throw new Error('SH 본문 제목·등록일 확인 불가 ' + seq);
  return { seq, title, date };
}

// 달력은 일부 쪽에 장애가 있어도 읽은 원문과 앞선 배포본을 합친다.
// 첨부 수집은 전체 목록이 필요하므로 종전처럼 장애를 호출자에 알린다.
export async function collectSH(noticeFrom, { from, maxPages = 12, read = readSH, pause = sleep } = {}) {
  const rows = new Map(), items = [], errors = [], excluded = new Set();
  const failed = e => {
    if (!from) throw e;
    errors.push(e.message);
  };
  for (let page = 1; page <= maxPages; page++) {
    try {
      const h = await read('/list.do?page=' + page);
      const list = parseList(h);
      if (!list.length) throw new Error('SH 목록 ' + page + '쪽 비어 있음');
      for (const row of list) if (row.date >= noticeFrom) rows.set(row.seq, row);
      if (list.some(x => x.date < noticeFrom)) break;
    } catch (e) { failed(e); break; }
    await pause(500);
  }

  // 원문 전체를 확인할 수 없는 경우에만 검증 대상 번호를 보충한다.
  const verified = new Set(onlineSHIds(noticeFrom, from || noticeFrom));
  if (from && errors.length) for (const seq of verified) {
    if (!rows.has(seq)) rows.set(seq, null);
  }
  for (const [seq, listed] of rows) {
    if (listed && !isRecruit(listed.title)) { excluded.add('sh-' + seq); continue; }
    await pause(500);
    try {
      const html = await read('/view.do?seq=' + seq);
      const row = !listed || verified.has(seq) ? detailRow(seq, html) : listed;
      const item = toShItem(row, html);
      // 직접 읽었을 때 제목이 취소·정정으로 바뀌면 이전 내용도 사용하지 않는다.
      items.push(isRecruit(row.title) ? item : { ...item, phases: [] });
    } catch (e) { failed(e); }
  }
  return { items, errors, excluded };
}

export async function fetchSH(noticeFrom, maxPages = 12) {
  return (await collectSH(noticeFrom, { maxPages })).items;
}

if (process.argv.includes('--check')) {
  const assert = (await import('node:assert/strict')).default;
  assert.equal(isRecruit('제50차 장기전세주택 입주자 모집공고'), true);
  assert.equal(isRecruit('제50차 장기전세주택 입주자 모집공고 당첨자 및 예비입주자 발표'), false);
  assert.equal(isRecruit('[사전점검 안내문] 동작 보라매역 프리센트(제50차 장기전세)'), false);
  assert.equal(isRecruit('2027년 양천영등포주거안심종합센터 희망돌보미(사무지원)모집공고'), false);
  assert.equal(kindOf('강북구 신혼부부(수요자맞춤형)주택 입주자 모집 공고'), '수요자맞춤형'); assert.equal(isRecruit('2026년 2차 장기미임대 매입임대주택 입주자 모집공고(2026. 8. 28.) 서류심사 대상자 발표'), false);
  assert.deepEqual(dates('모집신청일: 2026년 10월 28일(수) ~ 2026년 11월 3일(화)', 2026), ['2026-10-28', '2026-11-03']);
  assert.deepEqual(dates('’26. 11. 4. ~ 11. 6.', 2026), ['2026-11-04', '2026-11-06']);
  assert.deepEqual(dates('서류접수 26.10.02 ~26.10.03', 2026), ['2026-10-02', '2026-10-03']);
  assert.deepEqual(dates('12월 29일 ~ 1월 3일', 2026), ['2026-12-29', '2027-01-03']); // 끝이 앞서면 다음 해
  const it = toShItem({ seq: '1', date: '2026-10-28', title: '[NEW][토지임대부 사회주택] 옥류서원 입주자 모집 공고문' }, '<p>모집호수: 총 2호 - 사회주택 소재지: 서울시 종로구 옥인동 47-334 외 2필지 - 신청접수기간: 모집공고일 이후 상시 접수 (모집신청일: 2026년 10월 28일(수) ~ 2026년 11월 3일(화))</p>');
  assert.equal(it.kind, '사회주택'); assert.equal(it.units, 2); assert.equal(it.district, '종로구'); assert.equal(it.phases[0].date, '2026-10-28'); assert.equal(it.phases[0].end, '2026-11-03');
  console.log('sh 점검 통과');
} else if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const from = new Date(Date.now() - 45 * 864e5).toISOString().slice(0, 10);
  const items = await fetchSH(from);
  for (const i of items) console.log(`${i.noticeDate} ${i.kind.padEnd(5)} ${i.district || '-'} ${i.units ?? '-'}호 ${i.phases.map((p) => `${p.k}:${p.date}${p.end ? '~' + p.end.slice(5) : ''}`).join(' ') || '(일정 못 읽음)'} | ${i.name.slice(0, 50)}`);
  console.log(`\n${items.length}건 · 일정 못 읽음 ${items.filter((i) => !i.phases.length).length}건`);
}
