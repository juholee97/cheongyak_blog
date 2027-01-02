// LH 임대주택 공고(행복주택·국민임대·영구임대 등, apply.lh.or.kr) → schedule.json 항목. 청약홈에 올라오지 않는 공고라 따로 받는다(2026-10-27).
// 공공데이터포털 「한국토지주택공사_임대공고문 정보」(15058530, lhLeaseNoticeInfo1) — 같은 DATA_GO_KR_KEY, 활용신청은 운영자가 했다.
// 목록에는 공고 게시일·마감일만 있다. 접수 시작일은 공고마다 「상세정보 조회」(15057999, lhLeaseNoticeDtlInfo1)로 받아 p1을 시작~마감으로 싣고 startKnown을 붙인다(2026-11-11). 못 받으면 예전처럼 마감일만.
// 공급정보 조회(15056765)는 주택형·임대료뿐이고 일정이 없다(2026-11-11 실측).
import { useApi, isBudgetError } from '../zip/guard.mjs';
import { clean as cleanTitle } from './merge.mjs';

const URL_ = 'https://apis.data.go.kr/B552555/lhLeaseNoticeInfo1/lhLeaseNoticeInfo1';
const DTL_URL = 'https://apis.data.go.kr/B552555/lhLeaseNoticeDtlInfo1/getLeaseNoticeDtlInfo1';
const REGIONS = ['서울', '경기', '인천', '부산', '대구', '광주', '대전', '울산', '세종', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주'];
const LONG = { 충청북: '충북', 충청남: '충남', 전라북: '전북', 전라남: '전남', 경상북: '경북', 경상남: '경남' };

export const dot = (s) => (/^(\d{4})[.\-/]?(\d{2})[.\-/]?(\d{2})/.exec(String(s || '').trim()) || []).slice(1).join('-') || null; // 2026.10.23 → 2026-10-23
const regionOf = (s) => { s = String(s || '').trim(); const r = LONG[s.slice(0, 3)] || s.slice(0, 2); return REGIONS.includes(r) ? r : null; };

// 응답은 [{dsSch:[…]}, {dsList:[…], resHeader:[…]}] 꼴 — 위치에 기대지 않고 PAN_ID가 있는 행을 모은다
export function rowsOf(j) {
  const out = [];
  const walk = (v) => { if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') { if (v.PAN_ID || v.PAN_NM) out.push(v); else Object.values(v).forEach(walk); } };
  walk(j);
  return out;
}

export function toLhItem(row) {
  const close = dot(row.CLSG_DT);
  return {
    id: `lh-${row.PAN_ID}`,
    name: String(row.PAN_NM || '').trim(),
    region: regionOf(row.CNP_CD_NM), // 「전국」·여러 시·도 공고는 null → 달력에서 빠짐
    district: null,
    kind: String(row.AIS_TP_CD_NM || '').trim() || 'LH 임대',
    source: 'lh',
    units: null,
    pricePerPyeong: null,
    address: null,
    noticeDate: dot(row.PAN_NT_ST_DT),
    applyhomeUrl: String(row.DTL_URL || '').trim() || null, // LH청약플러스 공고 상세
    homepageUrl: null,
    phases: close ? [{ k: 'p1', date: close }] : [],
  };
}

// 상세정보 응답에서 가장 이른 접수 시작일. 단지마다 줄이 따로 있고, 10년 공공임대 리츠처럼 신청일시(ACP_DTTM)로만 오는 공고도 있다
export function startOf(j, close) {
  const s = [j].flat().flatMap((x) => x?.dsSplScdl || []).map((r) => dot(r.SBSC_ACP_ST_DT) || dot(r.ACP_DTTM)).filter(Boolean).sort()[0];
  return s && close && s <= close ? s : null;
}
export const withStart = (it, start) => (start ? { ...it, startKnown: true, phases: [{ k: 'p1', date: start, ...(start < it.phases[0].date ? { end: it.phases[0].date } : {}) }] } : it);

// 단지별 공급일정의 당첨자 발표(PZWR_ANC_DT)만 대조한다. 서류심사 발표는 쓰지 않는다.
function exactDay(v) {
  const m = /^(\d{4})([./-]?)(\d{2})\2(\d{2})$/.exec(String(v ?? '').trim());
  if (!m) return null;
  const day = m[1] + '-' + m[3] + '-' + m[4], stamp = Date.parse(day);
  return Number.isFinite(stamp) && new Date(stamp).toISOString().slice(0, 10) === day ? day : null;
}

export function withSchedule(it, detail, today, prior) {
  const close = it.phases[0]?.date;
  const base = withStart(it, startOf(detail, close));
  if (!base.startKnown || !exactDay(close)) return base;
  const rows = [detail].flat().flatMap(x => x?.dsSplScdl || []);
  const results = new Set(rows.map(r => exactDay(r.PZWR_ANC_DT)));
  if (results.size !== 1 || results.has(null)) return base;
  const [win] = results;
  if (win <= close || (win < today && !prior?.phases?.some(p => p.k === 'win' && p.date === win))) return base;
  const ends = [];
  for (const r of rows) {
    const start = exactDay(r.SBSC_ACP_ST_DT), end = exactDay(r.SBSC_ACP_CLSG_DT);
    if (!start || !end || start > end) return base;
    ends.push(end);
  }
  if (ends.sort().at(-1) !== close) return base;
  return { ...base, phases: [...base.phases, { k: 'win', date: win }] };
}

// 접수가 이미 달력 범위보다 앞선 공고는 상세 API를 다시 부르지 않는다.
// 지난 공개본에서 대조한 발표를 남기되 목록에 변경이 있으면 가져오지 않는다.
export function carryLH(fresh, previous, from, noticeFrom) {
  const byId = new Map(fresh.map(it => [it.id, it]));
  // 월이 바뀌면 API가 요청한 시작일보다 뒤에서 목록을 잘라 줄 때가 있다.
  const oldest = fresh.map(it => exactDay(it.noticeDate)).filter(Boolean).sort()[0] || noticeFrom;
  return previous.filter(it => {
    if (it.source !== 'lh' || !/^lh-\d+$/.test(it.id) || !it.startKnown || it.phases?.length !== 2) return false;
    const [p, w] = it.phases, close = exactDay(p.end || p.date);
    if (p.k !== 'p1' || !close || close >= from || w.k !== 'win' || !exactDay(w.date) || w.date < from) return false;
    const next = byId.get(it.id);
    if (!next) return !!exactDay(it.noticeDate) && it.noticeDate < oldest;
    // 공개본에는 정정 표시를 뺀 제목이 들어간다. 같은 번호·공고일·마감일도 모두 맞아야 한다.
    return cleanTitle(next.name) === it.name && next.noticeDate === it.noticeDate && next.region === it.region &&
      next.kind === it.kind && next.applyhomeUrl === it.applyhomeUrl &&
      next.phases.length === 1 && next.phases[0].k === 'p1' && next.phases[0].date === close && !next.startKnown;
  });
}

async function fetchDetail(row, key) {
  useApi('datago');
  const u = new URL(DTL_URL);
  u.searchParams.set('serviceKey', key);
  for (const k of ['SPL_INF_TP_CD', 'CCR_CNNT_SYS_DS_CD', 'PAN_ID', 'UPP_AIS_TP_CD', 'AIS_TP_CD']) u.searchParams.set(k, row[k] ?? '');
  const r = await fetch(u), text = await r.text();
  if (!r.ok || !/^\s*[[{]/.test(text)) throw new Error(`LH 상세정보 HTTP ${r.status}`); // 주소를 넣지 않는다(serviceKey)
  return JSON.parse(text);
}

// 공고 게시일 noticeFrom(YYYY-MM-DD) 이후 임대주택(06) 공고 전부. 오류 메시지에 주소를 넣지 않는다(serviceKey가 로그에 남지 않게)
export async function fetchLH(key, noticeFrom, want = () => false, today = '', previous = []) {
  const old = new Map(previous.filter(it => it.source === 'lh').map(it => [it.id, it]));
  const rows = [];
  for (let page = 1; page <= 20; page++) {
    const u = new URL(URL_);
    u.searchParams.set('serviceKey', key);
    for (const [k, v] of Object.entries({ PG_SZ: 500, PAGE: page, UPP_AIS_TP_CD: '06', PAN_NT_ST_DT: noticeFrom.replace(/-/g, '.'), CLSG_DT: '2099.12.31' })) u.searchParams.set(k, v);
    const r = await fetch(u);
    const text = await r.text();
    if (!r.ok || !/^\s*[[{]/.test(text)) throw new Error(`LH 임대공고 HTTP ${r.status}: ${text.replace(/\s+/g, ' ').slice(0, 160)}`);
    const got = rowsOf(JSON.parse(text));
    rows.push(...got);
    if (got.length < 500) break;
  }
  const items = [];
  let fails = 0, stop = false, got = 0, asked = 0;
  for (const row of rows) {
    let it = toLhItem(row);
    if (/어린이집|상가|토지/.test(it.kind)) continue; // 집이 아닌 임대(어린이집 등)는 뺀다
    if (!stop && want(it)) {
      asked++;
      try {
        const detail = await fetchDetail(row, key);
        it = withSchedule(it, detail, today, old.get(it.id));
        fails = 0;
        if (it.startKnown) got++;
      }
      catch (e) { console.warn(`LH 접수 시작일 실패: ${e.message}`); fails++; if (isBudgetError(e) || fails >= 5) { stop = true; console.warn('  ↳ 조회를 멈추고 남은 공고는 마감일만 싣습니다'); } }
      await new Promise((f) => setTimeout(f, 100));
    }
    items.push(it);
  }
  console.log(`LH 접수 시작일: ${asked}건 조회, ${got}건 찾음`);
  items.raw = rows.slice(0, 1); // 수집 기록에 항목 이름만 찍는 데 쓴다(값은 찍지 않음)
  return items;
}
