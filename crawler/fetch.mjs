// 청약홈 분양정보 조회 서비스(공공데이터포털 15098547) → schedule.json
// 사용: DATA_GO_KR_KEY=... node crawler/fetch.mjs [--out site/schedule.json]
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { fetchYouth } from './youth.mjs';
import { fetchLH, carryLH } from './lh.mjs';
import { fillSH, carrySH, insideSH } from './sh_review.mjs';
import { collectSH, isRecruit } from './sh.mjs';
import { mergeNotices, carryYouthResults } from './merge.mjs';
import { typeOf } from './supply.mjs';

const BASE = 'https://api.odcloud.kr/api/ApplyhomeInfoDetailSvc/v1/';
const PREV_URL = 'https://juholee97.github.io/cheongyak_blog/schedule.json'; // 지난번 배포본
const PREV_NOTICES_URL = 'https://juholee97.github.io/cheongyak_blog/notices.json'; // 계산기용 공고 정보 지난 배포본
const SOURCES = [
  { kind: 'APT', detail: 'getAPTLttotPblancDetail', model: 'getAPTLttotPblancMdl' },
  { kind: 'URBTY', detail: 'getUrbtyOfctlLttotPblancDetail' }, // 오피스텔·도시형 (민간임대·생숙은 제외)
  { kind: '무순위', detail: 'getRemndrLttotPblancDetail', model: 'getRemndrLttotPblancMdl' }, // 2026-10 현재 API 전체 0건
  // 아래 둘은 공고일이 YYYYMMDD라 조건도 같은 형식으로. 공급금액이 전용면적 기준·임대보증금이라 분양가는 비운다.
  { kind: '임의공급', detail: 'getOPTLttotPblancDetail', compactDate: true },
  { kind: '공공지원 민간임대', detail: 'getPblPvtRentLttotPblancDetail', compactDate: true },
];
const REGIONS = ['서울', '경기', '인천', '부산', '대구', '광주', '대전', '울산', '세종', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주'];
const SEOUL_GU = new Set('강남구 강동구 강북구 강서구 관악구 광진구 구로구 금천구 노원구 도봉구 동대문구 동작구 마포구 서대문구 서초구 성동구 성북구 송파구 양천구 영등포구 용산구 은평구 종로구 중구 중랑구'.split(' '));
const LONG = { 충청북: '충북', 충청남: '충남', 전라북: '전북', 전라남: '전남', 경상북: '경북', 경상남: '경남' };
// [단계, 시작일 필드, 종료일 필드(있으면)] — 1·2순위는 해당지역 접수일 기준
const PHASE_FIELDS = {
  APT: [['sp', 'SPSPLY_RCEPT_BGNDE', 'SPSPLY_RCEPT_ENDDE'], ['p1', 'GNRL_RNK1_CRSPAREA_RCPTDE', 'GNRL_RNK1_CRSPAREA_ENDDE'], ['p2', 'GNRL_RNK2_CRSPAREA_RCPTDE', 'GNRL_RNK2_CRSPAREA_ENDDE'], ['win', 'PRZWNER_PRESNATN_DE'], ['con', 'CNTRCT_CNCLS_BGNDE', 'CNTRCT_CNCLS_ENDDE']],
  오피스텔: [['p1', 'SUBSCRPT_RCEPT_BGNDE', 'SUBSCRPT_RCEPT_ENDDE'], ['win', 'PRZWNER_PRESNATN_DE'], ['con', 'CNTRCT_CNCLS_BGNDE', 'CNTRCT_CNCLS_ENDDE']],
  무순위: [['p1', 'SUBSCRPT_RCEPT_BGNDE', 'SUBSCRPT_RCEPT_ENDDE'], ['win', 'PRZWNER_PRESNATN_DE']],
};
// 종료일은 시작일보다 뒤일 때만 둔다(같은 날이면 생략)
const phaseOf = (row) => ([k, f, fe]) => {
  const date = ymd(row[f]), end = fe ? ymd(row[fe]) : null;
  return end && date && end > date ? { k, date, end } : { k, date };
};
PHASE_FIELDS.도시형 = PHASE_FIELDS.임의공급 = PHASE_FIELDS['공공지원 민간임대'] = PHASE_FIELDS.오피스텔;

export function regionOf(s) {
  s = String(s || '').trim();
  const r = LONG[s.slice(0, 3)] || s.slice(0, 2);
  return REGIONS.includes(r) ? r : null;
}

export function ymd(v) {
  const s = String(v || '').trim();
  if (/^\d{8}$/.test(s)) return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null;
}

const num = (v) => Number(String(v ?? '').replace(/,/g, '')) || 0;

function url(v) {
  const s = String(v || '').trim();
  if (!s) return null;
  return /^https?:\/\//i.test(s) ? s : `http://${s}`;
}

// 청약홈 공고문과 SH 게시글에서 두 날짜를 대조한 단일 접수만 마감 표시에 포함한다.
// 날짜 사이를 연속 접수로 해석하지 않는다. 순위별 접수와 날짜가 바뀐 정정공고는 제외한다.
const checkedDeadlines = new Map([
  ['2026950104-2026950104', ['선유 노블레르', '2026-12-24', '2026-12-29', '2027-01-05']],
  ['2026910322-2026910322', ['청계 노르웨이숲(15차)', '2026-12-28', '2027-01-04', '2027-01-05']],
  ['2026850060-2026850060', ['서면 지원 더뷰 드림아파트(공공지원민간임대)', '2026-12-31', '2027-01-05', '2027-01-06']],
  ['sh-315392', ['[토지지원 사회주택]유니버설디자인하우스_창동 입주자 모집 공고', '2026-12-28', '2026-12-28', '2027-01-04']],
  ['sh-315262', ['[토지지원 사회주택]유니버설디자인하우스_장안 입주자 모집 공고', '2026-12-28', '2026-12-28', '2027-01-04']],
  ['sh-314821', ['동작구 신혼부부(수요자맞춤형)주택 잔여세대 입주자 모집 공고', '2026-12-14', '2026-12-21', '2027-01-04']],
]);
export function withCheckedDeadline(it) {
  const rule = checkedDeadlines.get(it.id);
  if (!rule || it.startKnown != null || !Array.isArray(it.phases)) return it;
  const [name, posted, first, last] = rule;
  const application = it.phases.filter(p => ['sp', 'p1', 'p2'].includes(p.k));
  const p = application[0];
  if (it.name !== name || it.noticeDate !== posted || application.length !== 1 ||
      p.k !== 'p1' || p.date !== first || p.end !== last) return it;
  return { ...it, startKnown: true };
}

export function toItem(row, sourceKind) {
  let kind = sourceKind;
  if (kind === 'URBTY') {
    kind = { '01': '도시형', '02': '오피스텔' }[row.HOUSE_DTL_SECD];
    if (!kind) return null;
  }
  const addr = String(row.HSSPLY_ADRES || '').trim().split(/\s+/);
  const region = regionOf(row.SUBSCRPT_AREA_CODE_NM) || regionOf(addr[0]);
  // 서울은 자치구 필터가 정확히 일치로 비교하므로 25개 구 중 하나가 아니면 null
  const district = region === '서울' ? (SEOUL_GU.has(addr[1]) ? addr[1] : null) : addr[1] || '';
  return {
    id: `${row.HOUSE_MANAGE_NO}-${row.PBLANC_NO}`,
    name: String(row.HOUSE_NM || '').trim(),
    region,
    district,
    kind,
    units: num(row.TOT_SUPLY_HSHLDCO) || null,
    pricePerPyeong: null,
    address: String(row.HSSPLY_ADRES || '').trim() || null, // 공급위치(위치 지도용)
    noticeDate: ymd(row.RCRIT_PBLANC_DE),
    applyhomeUrl: url(row.PBLANC_URL),
    homepageUrl: url(row.HMPG_ADRES),
    phases: PHASE_FIELDS[kind].map(phaseOf(row)).filter((p) => p.date),
  };
}

// 공고 한 건의 계산기용 정보(site/notices.json, docs/eligibility-calculator-design.md 16-2). 이미 받은 상세·주택형 행에서 계산만 한다(API 추가 0건).
// 모르는 값은 null(계산기가 「모름」으로 다룬다). 무순위 상세 행의 민영/국민·규제 칸 이름은 미확인이라 값이 정확히 맞을 때만 쓴다.
const flagOf = (row) => (row.SPECLT_RDN_EARTH_AT === undefined && row.MDAT_TRGET_AREA_SECD === undefined ? null
  : [row.SPECLT_RDN_EARTH_AT === 'Y' && '투기과열', row.MDAT_TRGET_AREA_SECD === 'Y' && '조정'].filter(Boolean));
export function noticeOf(row, it, models, today) {
  const hk = String(row.HOUSE_DTL_SECD_NM || '').trim();
  return {
    name: it.name, kind: it.kind,
    houseKind: ['민영', '국민'].includes(hk) ? hk : null,
    publicLaw: row.PUBLIC_HOUSE_SPCLW_APPLC_AT === undefined ? null : row.PUBLIC_HOUSE_SPCLW_APPLC_AT === 'Y',
    regFlags: flagOf(row),
    region: it.region, district: it.district, address: it.address, noticeDate: it.noticeDate,
    buyKind: { APT: 'apt', 무순위: 'apt', 오피스텔: 'officetel' }[it.kind] || null,
    src: 'api', areaExact: true,
    types: (models || []).map(typeOf),
    seen: today,
  };
}

// 지난 배포본 위에 오늘 값을 쌓는다. 오늘 주택형을 못 받았으면(조회 실패·0건) 지난 주택형을 남긴다. 공고일(없으면 마지막으로 본 날) + 18개월이 지나면 지운다
export function stackNotices(prev, today, todayDate) {
  const n = { ...prev };
  for (const [k, v] of Object.entries(today)) {
    const old = n[k];
    n[k] = !v.types.length && old?.types?.length ? { ...v, types: old.types, src: old.src, areaExact: old.areaExact } : v;
  }
  const [y, m, d] = todayDate.split('-').map(Number);
  const cut = isoDate(new Date(Date.UTC(y, m - 1 - 18, d)));
  for (const k of Object.keys(n)) if ((n[k].noticeDate || n[k].seen || '') < cut) delete n[k];
  return n;
}

// 주택형별 최고분양가 ÷ 공급면적 × 3.3㎡, 세대수 가중 평균 (만원)
export function pricePerPyeong(models) {
  let sum = 0, n = 0;
  for (const m of models) {
    const amt = num(m.LTTOT_TOP_AMOUNT), ar = num(m.SUPLY_AR), h = num(m.SUPLY_HSHLDCO) + num(m.SPSPLY_HSHLDCO);
    if (!(amt > 0 && ar > 0 && h > 0)) continue;
    sum += (amt / ar) * 3.305785 * h;
    n += h;
  }
  return n ? Math.round(sum / n) : null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 오류 메시지에 URL을 넣지 않는다(serviceKey가 로그에 남지 않게).
async function getPage(op, params, key) {
  const u = new URL(BASE + op);
  u.searchParams.set('serviceKey', key);
  u.searchParams.set('returnType', 'JSON');
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  const r = await fetch(u);
  const text = await r.text();
  if (!r.ok) throw new Error(`${op} HTTP ${r.status}: ${text.slice(0, 200)}`);
  return JSON.parse(text);
}

async function getAll(op, cond, key) {
  const out = [];
  for (let page = 1; ; page++) {
    const j = await getPage(op, { page, perPage: 500, ...cond }, key);
    out.push(...(j.data || []));
    if (!j.data || j.data.length < 500 || out.length >= j.matchCount) return out;
  }
}

// 조건 조회가 0건일 때: 조건 없이 전체 건수와 마지막 페이지(최근 공고 쪽) 공고일 형식을 찍는다.
async function diagnoseEmpty(op, key) {
  try {
    const { totalCount } = await getPage(op, { page: 1, perPage: 1 }, key);
    const per = 5, last = Math.max(1, Math.ceil(totalCount / per));
    const pick = (j) => (j.data || []).map((d) => JSON.stringify(d.RCRIT_PBLANC_DE)).join(', ');
    const head = await getPage(op, { page: 1, perPage: per }, key);
    const tail = await getPage(op, { page: last, perPage: per }, key);
    console.log(`  [진단] ${op}: 조건 없이 totalCount=${totalCount}, 첫 페이지 공고일 ${pick(head)} / 마지막 페이지(${last}) 공고일 ${pick(tail)}`);
  } catch (e) {
    console.log(`  [진단] ${op}: 실패 ${e.message}`);
  }
}

const pad = (n) => String(n).padStart(2, '0');
const isoDate = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

async function main() {
  let key = process.env.DATA_GO_KR_KEY || '';
  if (!key) throw new Error('DATA_GO_KR_KEY 환경변수가 없습니다.');
  if (/%[0-9a-f]{2}/i.test(key)) key = decodeURIComponent(key); // 인코딩 키를 넣은 경우
  const outArg = process.argv.indexOf('--out');
  const out = outArg > 0 ? process.argv[outArg + 1] : 'site/schedule.json';

  // 기준은 KST. 이번 달 −1개월 ~ +2개월 안에 단계가 하나라도 있는 공고만 남긴다.
  const now = new Date(Date.now() + 9 * 3600e3);
  const y = now.getUTCFullYear(), m = now.getUTCMonth();
  const from = isoDate(new Date(Date.UTC(y, m - 1, 1)));
  const to = isoDate(new Date(Date.UTC(y, m + 3, 0)));
  const noticeFrom = isoDate(new Date(Date.UTC(y, m - 1, 1 - 90))); // 공고 후 계약까지 길어도 3개월 안쪽

  const items = new Map();
  // 한 출처가 0건이거나 실패하면 지난번 배포본에서 그 출처 항목을 이어 쓴다 — 2026-10-27 00:16 청약홈 API가 전부 0건을 돌려줘 아파트가 달력에서 사라졌던 일
  const prev = await fetch(PREV_URL).then((r) => (r.ok ? r.json() : { items: [] })).catch(() => ({ items: [] }));
  // 지난 배포본에도 없으면 저장소의 마지막 정상본(crawler/fallback-schedule.json, 2026-10-26 07:51 수집)에서
  const seed = JSON.parse(await readFile(new URL('./fallback-schedule.json', import.meta.url), 'utf8').catch(() => '{"items":[]}'));
  const lastPublished = prev.items || [];
  const seen = new Set(lastPublished.map((it) => it.id));
  prev.items = [...(prev.items || []), ...(seed.items || []).filter((it) => !seen.has(it.id))];
  const keepPrev = (label, test) => {
    const old = (prev.items || []).filter((it) => test(it) && it.phases?.some((p) => (p.end || p.date) >= from && p.date <= to)); // 기간이 범위에 걸치면 남긴다(LH는 시작일이 범위 앞이어도 마감이 범위 안일 수 있다)
    old.forEach((it) => items.set(it.id, it));
    console.warn(`  ↳ ${label}: 지난 배포본 ${old.length}건을 그대로 씀`);
  };
  const KINDS_OF = { APT: ['APT'], URBTY: ['오피스텔', '도시형'] };
  const notices = {}; // 청약홈 공고번호 → noticeOf(...)
  const today = isoDate(now);
  const keyLogged = new Set(); // 상세·주택형 행 키를 출처마다 한 번 찍는다(무순위 칸 이름 확인용, 설계 6-2의 3)
  const logKeys = (label, row) => { if (row && !keyLogged.has(label)) { keyLogged.add(label); console.log(`  [키] ${label}: ${Object.keys(row).join(',')}`); } };
  for (const src of SOURCES) {
    const since = src.compactDate ? noticeFrom.replace(/-/g, '') : noticeFrom;
    const rows = await getAll(src.detail, { 'cond[RCRIT_PBLANC_DE::GTE]': since }, key);
    if (!rows.length) {
      await diagnoseEmpty(src.detail, key);
      const ks = KINDS_OF[src.kind] || [src.kind];
      keepPrev(src.detail, (it) => ks.includes(it.kind) && !it.source && !String(it.id).startsWith('youth-'));
      continue;
    }
    let kept = 0;
    for (const row of rows) {
      const it = toItem(row, src.kind);
      if (!it || !it.region || !it.phases.some((p) => p.date >= from && p.date <= to)) continue;
      // 분양전환 임대(RENT_SECD 1)는 공급금액이 분양가가 아니라 비워 둔다
      let models = [];
      if (src.model && row.RENT_SECD !== '1') {
        try {
          models = await getAll(src.model, { 'cond[HOUSE_MANAGE_NO::EQ]': row.HOUSE_MANAGE_NO, 'cond[PBLANC_NO::EQ]': row.PBLANC_NO }, key);
          it.pricePerPyeong = pricePerPyeong(models);
        } catch (e) {
          console.warn(`분양가 조회 실패 ${it.name}: ${e.message}`);
        }
        await sleep(100);
      }
      if (src.model) { logKeys(src.detail, row); logKeys(src.model, models[0]); }
      if (row.HOUSE_MANAGE_NO) notices[row.HOUSE_MANAGE_NO] = noticeOf(row, it, models, today);
      items.set(it.id, it);
      kept++;
    }
    console.log(`${src.detail}: ${rows.length}건 중 ${kept}건`);
  }
  // 서울시 청년안심주택(청약홈 밖의 공고). 실패해도 청약홈 일정은 그대로 배포한다
  try {
    const youth = await fetchYouth(noticeFrom);
    // 건물 유형은 건축물대장을 로컬에서 조회해 둔 값(crawler/youth_house.json, push_house.bat)
    const youthHouse = JSON.parse(await readFile(new URL('./youth_house.json', import.meta.url), 'utf8').catch(() => '{}'));
    for (const it of youth) if (youthHouse[it.address]?.house) it.house = youthHouse[it.address].house;
    let kept = 0;
    for (const it of youth) if (it.phases.some((p) => p.date >= from && p.date <= to)) { items.set(it.id, it); kept++; }
    console.log(`청년안심주택: ${youth.length}건 중 ${kept}건${youth.some((i) => !i.phases.length) ? ` (일정 못 읽음 ${youth.filter((i) => !i.phases.length).length}건 — 본문 형식 확인)` : ''}`);
  } catch (e) {
    console.warn(`청년안심주택 수집 실패: ${e.message}`);
    keepPrev('청년안심주택', (it) => it.kind === '청년안심주택');
  }
  // LH 임대주택(행복주택·국민임대 등). 실패해도 나머지는 그대로 배포한다
  try {
    const inWindow = (it) => it.region && it.phases.some((p) => (p.end || p.date) >= from && p.date <= to);
    const lh = await fetchLH(key, noticeFrom, inWindow, today, lastPublished);
    const carried = carryLH(lh, lastPublished, from, noticeFrom);
    let kept = 0;
    const kinds = {};
    for (const it of lh) if (inWindow(it)) { items.set(it.id, it); kept++; kinds[it.kind] = (kinds[it.kind] || 0) + 1; }
    for (const it of carried) if (!items.has(it.id)) items.set(it.id, it);
    console.log('LH 당첨자 발표: 상세 확인 ' + lh.filter(it => it.phases.some(p => p.k === 'win')).length + '건, 이전 접수분 유지 ' + carried.length + '건');
    console.log(`LH 임대공고: ${lh.length}건 중 ${kept}건 ${JSON.stringify(kinds)} · 공고 번호 ${new Set(lh.map((i) => i.id)).size}가지 · 첫 행 항목 ${Object.keys(lh.raw?.[0] || {}).join(',')}`);
  } catch (e) {
    console.warn(`LH 임대공고 수집 실패: ${e.message}`);
    keepPrev('LH 임대공고', (it) => it.source === 'lh');
    // 목록 자체를 못 받았을 때는 현재 표시 범위보다 뒤에 발표하는 공고도 잃지 않는다.
    for (const it of carryLH([], lastPublished, from, from)) items.set(it.id, it);
  }
  // SH 입주자 모집공고(장기전세·매입임대·사회주택 등 — 공식 API가 없어 공고 게시판을 읽는다). 실패해도 나머지는 그대로 배포한다
  try {
    const { items: sh, errors, excluded } = await collectSH(noticeFrom, { from });
    if (errors.length) {
      console.warn('SH 부분 수집:', errors.join(', '));
      const read = new Set([...excluded, ...sh.map(it => it.id)]);
      keepPrev('SH 미수집 공고', it => it.source === 'sh' && !read.has(it.id) && isRecruit(it.name));
    }
    // 본문에 일정이 없는 글은 첨부 이미지를 읽어 둔 값(crawler/sh_attach.json — 로컬에서 OCR로 만든다)으로 채운다
    const att = JSON.parse(await readFile(new URL('./sh_attach.json', import.meta.url), 'utf8').catch(() => '{}'));
    const resolved = sh.map(it => fillSH(it, att[it.id]));
    const carried = carrySH(resolved, lastPublished.filter(it => !excluded.has(it.id)), from);
    let kept = 0;
    for (const it of [...resolved, ...carried]) if (insideSH(it, from, to)) { items.set(it.id, it); kept++; }
    console.log(`SH 공고: 수집 ${sh.length}건 + 발표 유지 ${carried.length}건 중 ${kept}건${resolved.some((i) => !i.phases.length) ? ` (일정 확인 필요 ${resolved.filter((i) => !i.phases.length).length}건)` : ''}`);
  } catch (e) {
    console.warn(`SH 공고 수집 실패: ${e.message}`);
    keepPrev('SH 공고', (it) => it.source === 'sh' && isRecruit(it.name));
    for (const it of carrySH([], lastPublished, from)) items.set(it.id, it);
  }
  if (!items.size) throw new Error('수집 결과 0건 — 빈 달력을 배포하지 않도록 중단합니다.');

  for (const it of carryYouthResults([...items.values()], lastPublished, { noticeFrom, from, to })) items.set(it.id, it);
  const t = now.toISOString().slice(0, 19);
  const merged = mergeNotices([...items.values()]).map(withCheckedDeadline); // LH·SH 정정공고·중복 글 정리(crawler/merge.mjs)
  console.log(`중복·정정 정리: ${items.size}건 → ${merged.length}건`);
  const json = { updatedAt: `${t}+09:00`, items: merged };
  await mkdir(dirname(out), { recursive: true });
  await writeFile(out, JSON.stringify(json));
  console.log(`${out}: ${merged.length}건 (${from} ~ ${to})`);

  // 계산기용 공고 정보(site/notices.json). 실패해도 달력 배포는 막지 않는다
  try {
    let prevN = await fetch(PREV_NOTICES_URL).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (!prevN?.n) {
      prevN = JSON.parse(await readFile(new URL('./fallback-notices.json', import.meta.url), 'utf8').catch(() => '{"n":{}}'));
      console.warn(`  ↳ notices.json 지난 배포본 없음 — 대체본 ${Object.keys(prevN.n || {}).length}건에서 시작`);
    }
    const n = stackNotices(prevN.n || {}, notices, today);
    const nOut = `${dirname(out)}/notices.json`;
    await writeFile(nOut, JSON.stringify({ schema: 1, updated: `${t}+09:00`, n }));
    console.log(`${nOut}: ${Object.keys(n).length}건 (오늘 ${Object.keys(notices).length}건, 주택형 있는 공고 ${Object.values(n).filter((v) => v.types.length).length}건)`);
  } catch (e) {
    console.warn(`notices.json 실패: ${e.message}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
