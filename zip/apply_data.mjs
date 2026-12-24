// 청약홈 공개 자료 전체(2020-02~)를 받아 두고(data/applyhome/*.json) 공고 하나에 기록 하나로 묶는다 — 개편 지역 페이지(zip/hub.mjs)의 재료(docs/claude/auleezip-rebuild.md).
// node zip/apply_data.mjs                줄 수·받은 날·기록 요약
// node zip/apply_data.mjs --refresh      7개 자료를 모두 다시 받는다(요청 약 120번, 한도 guard datago). 줄 수가 totalCount와 같을 때만 그 파일을 바꾼다
// node zip/apply_data.mjs --check        계산 방법 점검(만든 줄 + data/zip_results.json·resultStats와 대조 + 보도된 경쟁률 3건)
// node zip/apply_data.mjs --region 시흥시  주소에 그 글자가 든 공고를 한 줄씩
// 매일 07:00 실행에는 넣지 않았다(2026-12-24, 개편 승인 전).
//
// 원자료 줄이 실제로 어떻게 생겼나(2026-12-24 전체를 훑어 확인):
// - 공고번호(PBLANC_NO)는 APT·잔여세대 자료 안에서 겹치지 않고 주택관리번호와 늘 같다.
// - cmpet은 주택형마다 [1·2순위] × [해당지역·기타지역(·기타경기)] 줄. SUPLY_HSHLDCO는 거주지역 줄마다 같은 값이 되풀이된다 — 더하면 안 되고 한 줄만 쓴다(REQ_CNT는 줄마다 달라 더한다).
// - 그 공급 세대수는 특별공급에서 남아 넘어온 몫까지 든 실제 일반공급이다. mdl의 SUPLY_HSHLDCO(모집공고의 일반공급)보다 큰 주택형이 절반쯤이다. 경쟁률은 cmpet 값으로 나눈다.
// - CMPET_RATE 「(△52)」는 그 순위·지역까지 받고도 모자란 수, 「-」는 앞에서 마감. 지역별로 남은 물량 기준이라 공고 전체 경쟁률로 쓰지 않는다. 우리는 접수 합계 ÷ 공급을 쓴다(deep.mjs resultStats와 같은 방법).
// - 2순위에서야 다 찬 주택형은 「미달」 줄이 안 남지만, 계약까지 간 것은 아니다. 뒤이은 무순위 공고의 세대수를 함께 봐야 한다.
// - score의 「-」는 가점으로 가른 적이 없는 주택형(미달·추첨), 「0/0/0」은 그 지역 줄에 가점 당첨자가 없다는 뜻(다른 지역 줄에 점수가 있다). 둘 다 점수로 세지 않는다.
// - LH가 직접 접수한 공공분양·신혼희망타운은 cmpet 줄이 없다(국민 유형 101건). 2020년 민영 1건(취소후재공급)도 없다. 없는 것은 null — 0이나 미달로 쓰지 않는다.
// - 본청약(사전청약 있던 LH 공고)은 TOT_SUPLY_HSHLDCO에 사전청약 당첨자 몫이 들어 있고, mdl 세대수 합이 이번에 새로 뽑는 수다. 접수 시작일도 사전청약 당첨자 접수일이다(preFirst).
// - 취소된 공고를 표시하는 칸은 없다. 접수가 끝났는데 경쟁률이 없는 민영은 위 1건뿐이라, 취소된 공고는 자료에서 빠진 것으로 보인다(확인된 사실은 아님).
// - 잔여세대 자료(rdetail)는 무순위·불법행위 재공급뿐이다. 「임의공급」과 선착순 계약은 여기 없다.
import { readFile, writeFile, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), DIR = join(ROOT, 'data/applyhome');
const INFO = 'https://api.odcloud.kr/api/ApplyhomeInfoDetailSvc/v1/', RATE = 'https://api.odcloud.kr/api/ApplyhomeInfoCmpetRtSvc/v1/';
export const SETS = {
  detail: INFO + 'getAPTLttotPblancDetail', mdl: INFO + 'getAPTLttotPblancMdl', cmpet: RATE + 'getAPTLttotPblancCmpet', score: RATE + 'getAptLttotPblancScore',
  rdetail: INFO + 'getRemndrLttotPblancDetail', rmdl: INFO + 'getRemndrLttotPblancMdl', rcmpet: RATE + 'getRemndrLttotPblancCmpet',
};

// 받아 둔 자료 읽기: { detail: [...], …, at: 가장 오래된 받은 시각 }
export async function load(dir = DIR) {
  const out = {}, at = [];
  await Promise.all(Object.keys(SETS).map(async (k) => { const j = JSON.parse(await readFile(join(dir, `${k}.json`), 'utf8')); out[k] = j.data; at.push(j.at); }));
  return { ...out, at: at.sort()[0] };
}

const n0 = (v) => Number(String(v ?? '').replace(/,/g, '')) || 0;
const group = (rows, key) => { const m = new Map(); for (const r of rows) { const k = r[key]; if (m.has(k)) m.get(k).push(r); else m.set(k, [r]); } return m; };
export const areaOf = (ty) => parseFloat(ty); // 전용면적은 주택형 앞 숫자(SUPLY_AR은 공급면적)
export const is84 = (ty) => { const a = areaOf(ty); return a >= 83.5 && a <= 85; };

// 분양가를 한 줄에 놓고 비교할 수 없는 유형. 앞에 있는 것이 이긴다.
//   신혼희망타운: 주택구분(HOUSE_SECD_NM)이 「신혼희망타운」이거나 공고 이름에 있음
//   토지임대부·지분적립형·이익공유형: 자료에 유형 칸이 없어 공고 이름으로만 안다(2026-12-24 전체: 4건·1건·1건). 이름에 안 적은 공고는 못 잡는다
//   조합원 취소분: 이름의 「조합원」·「취소분」(조합원 자격상실·제명 세대 포함). 물량이 몇 세대뿐이고 이미 지은·짓는 단지라 새 분양과 섞지 않는다
export function specialOf(d) {
  const nm = `${d.HOUSE_NM || ''}`;
  if (/토지임대/.test(nm)) return '토지임대부';
  if (/지분적립/.test(nm)) return '지분적립형';
  if (/이익공유/.test(nm)) return '이익공유형';
  if (d.HOUSE_SECD_NM === '신혼희망타운' || /신혼희망타운/.test(nm)) return '신혼희망타운';
  if (/조합원|취소분/.test(nm)) return '조합원 취소분';
  return '일반';
}

// 접수·발표 일정. 이름(sp·p1·p2·win·con)은 일정 수집본(crawler)과 같다. 지역마다 접수일이 다르면 가장 이른 날~가장 늦은 날
export function phases(d) {
  const span = (k, from, to) => { const a = from.filter(Boolean).sort()[0], b = to.filter(Boolean).sort().at(-1); return a ? [{ k, date: a, ...(b && b !== a ? { end: b } : {}) }] : []; };
  const area = ['CRSPAREA', 'ETC_AREA', 'ETC_GG'], rk = (n) => span(`p${n}`, area.map((a) => d[`GNRL_RNK${n}_${a}_RCPTDE`]), area.map((a) => d[`GNRL_RNK${n}_${a}_ENDDE`]));
  return [...span('sp', [d.SPSPLY_RCEPT_BGNDE], [d.SPSPLY_RCEPT_ENDDE]), ...rk(1), ...rk(2), ...span('gen', [d.GNRL_RCEPT_BGNDE || d.SUBSCRPT_RCEPT_BGNDE], [d.GNRL_RCEPT_ENDDE || d.SUBSCRPT_RCEPT_ENDDE]),
    ...span('win', [d.PRZWNER_PRESNATN_DE], [d.PRZWNER_PRESNATN_DE]), ...span('con', [d.CNTRCT_CNCLS_BGNDE], [d.CNTRCT_CNCLS_ENDDE])];
}
export const receiptOf = (r) => { const ph = r.phases.filter((p) => !['win', 'con'].includes(p.k)); return ph.length ? { start: ph.map((p) => p.date).sort()[0], end: ph.map((p) => p.end || p.date).sort().at(-1) } : null; };
// 접수 상태. receipt: 자료의 접수일이 사전청약 당첨자 몫일 때 손으로 확인한 { start, end }
export const stateOf = (r, today, receipt = receiptOf(r)) => (!receipt ? null : today < receipt.start ? '접수 전' : today <= receipt.end ? '접수 중' : '접수 끝');

const validScore = (s) => n0(s.LWET_SCORE) > 0;
// 가점: 가점 당첨자가 있는 줄만. low = 가장 낮은 최저점(지역·주택형을 통틀어), local = 해당지역 줄만 본 최저점, areas = 거주지역별 최저점.
// avg는 줄 평균의 단순 평균이다 — 줄마다 당첨자 수가 자료에 없어 진짜 평균은 낼 수 없다. 화면에 쓸 땐 avgMin~avgMax 범위를 쓴다
export function scoreOf(rows) {
  const v = rows.filter(validScore), loc = v.filter((s) => s.RESIDE_SENM === '해당지역');
  if (!v.length) return null;
  const av = v.map((s) => n0(s.AVRG_SCORE)), low = v.reduce((a, s) => (n0(s.LWET_SCORE) < n0(a.LWET_SCORE) ? s : a));
  return { low: n0(low.LWET_SCORE), lowTy: low.HOUSE_TY.trim(), local: loc.length ? Math.min(...loc.map((s) => n0(s.LWET_SCORE))) : null, areas: Object.fromEntries([...new Set(v.map((s) => s.RESIDE_SENM))].map((a) => [a, Math.min(...v.filter((s) => s.RESIDE_SENM === a).map((s) => n0(s.LWET_SCORE)))])), top: Math.max(...v.map((s) => n0(s.TOP_SCORE))), avg: av.reduce((a, b) => a + b, 0) / av.length, avgMin: Math.min(...av), avgMax: Math.max(...av) };
}

// 주택형 하나: 공급은 되풀이되는 값이라 첫 줄만, 접수는 거주지역 줄을 더한다
function typeOf(m, cm, sc, remndr) {
  const r1 = remndr ? cm : cm.filter((r) => n0(r.SUBSCRPT_RANK_CODE) === 1), r2 = remndr ? [] : cm.filter((r) => n0(r.SUBSCRPT_RANK_CODE) === 2);
  const sup = r1.length ? n0(r1[0].SUPLY_HSHLDCO) : null, req = r1.length ? r1.reduce((t, r) => t + n0(r.REQ_CNT), 0) : null, req2 = r2.reduce((t, r) => t + n0(r.REQ_CNT), 0);
  return { ty: m.HOUSE_TY.trim(), area: areaOf(m.HOUSE_TY), price: n0(m.LTTOT_TOP_AMOUNT) || null, general: n0(m.SUPLY_HSHLDCO), special: n0(m.SPSPLY_HSHLDCO),
    sup, req, req2, rate: sup ? req / sup : null, under: sup ? req < sup : null, left: sup == null ? null : Math.max(0, sup - req - req2), score: scoreOf(sc),
    reqBy: r1.length && !remndr ? Object.fromEntries([...new Set(r1.map((r) => r.RESIDE_SENM))].map((a) => [a, r1.filter((r) => r.RESIDE_SENM === a).reduce((t, r) => t + n0(r.REQ_CNT), 0)])) : null }; // 1순위 신청을 거주지역(해당지역·기타지역)으로 나눈 것
}

// 공고 하나의 기록. src: 'apt'(분양 공고) | 'remndr'(무순위·불법행위 재공급)
export function record(d, mdl = [], cmpet = [], score = [], src = 'apt') {
  const rem = src === 'remndr', by = (rows, ty) => rows.filter((r) => r.HOUSE_TY === ty), types = mdl.map((m) => typeOf(m, by(cmpet, m.HOUSE_TY), by(score, m.HOUSE_TY), rem));
  const rated = types.filter((t) => t.sup), sum = (k) => rated.reduce((a, t) => a + t[k], 0), t84 = types.filter((t) => is84(t.ty) && t.price).sort((a, b) => b.price - a.price)[0];
  const fresh = types.reduce((a, t) => a + t.general + t.special, 0), units = n0(d.TOT_SUPLY_HSHLDCO);
  return {
    no: d.PBLANC_NO, src, name: String(d.HOUSE_NM || '').replace(/\s+/g, ' ').trim(), date: d.RCRIT_PBLANC_DE, address: String(d.HSSPLY_ADRES || '').trim(), region: d.SUBSCRPT_AREA_CODE_NM,
    kind: d.HOUSE_DTL_SECD_NM || null, secd: d.HOUSE_SECD_NM, special: specialOf(d), rent: rem ? false : String(d.RENT_SECD) !== '0', presale: d.HOUSE_SECD_NM === '민간사전청약',
    cap: d.PARCPRC_ULS_AT === 'Y', publicLand: d.PUBLIC_HOUSE_EARTH_AT === 'Y', // 분양가상한제 · 공공주택지구
    units, fresh, preFirst: !rem && fresh < units && !d.SPSPLY_RCEPT_BGNDE, // 사전청약 몫이 있는 공고: 새로 뽑는 수는 fresh, 자료의 접수 시작일은 사전청약 당첨자 접수일
    types, p84: t84 ? { price: t84.price, ty: t84.ty } : null,
    // 1순위(무순위는 접수 전체): 접수 합계 ÷ 공급. under = 전체가 모자람, underTypes = 1순위에서 모자란 주택형, left = 2순위까지 받고도 남은 세대
    first: rated.length ? { req: sum('req'), sup: sum('sup'), req2: sum('req2'), rate: sum('req') / sum('sup'), left: sum('left') } : null,
    under: rated.length ? sum('req') < sum('sup') : null, underTypes: rated.filter((t) => t.under).map((t) => t.ty),
    score: scoreOf(score), phases: phases(d), move: d.MVN_PREARNGE_YM || null, url: d.PBLANC_URL,
  };
}

// 같은 단지의 재공고: 이름에서 회차·괄호·「추가…」를 떼고 같고, 공고일이 늦고, 소수점까지 같은 주택형이 하나는 겹칠 때만 repeatOf(처음 공고번호).
// 이름만 보면 같은 날 나온 다른 블록이 묶인다. 단지 이름이 바뀐 재공고(신천역 한라비발디 → 신천역 에피트)는 못 잡는다 — 지역 자료의 alias에 적는다
export const baseName = (s) => s.replace(/\([^)]*\)|추가\s*입주자.*$|추가모집.*$|무순위.*$|제?\d+회?차.*$|지구|[\s\-·.,]/g, '');
export function markRepeats(recs) {
  const g = new Map();
  for (const r of [...recs].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.no < b.no ? -1 : 1))) {
    const k = baseName(r.name), prev = g.get(k) || [], tys = new Set(r.types.map((t) => t.ty));
    r.repeatOf = prev.find((p) => p.date < r.date && p.types.some((t) => tys.has(t.ty)))?.no || null;
    g.set(k, [...prev, r]);
  }
  return recs;
}

// 전체 기록(공고일 늦은 순)
export function records(raw) {
  const pick = (rows) => { const m = group(rows, 'PBLANC_NO'); return (no) => m.get(no) || []; };
  const m = pick(raw.mdl), c = pick(raw.cmpet), s = pick(raw.score), rm = pick(raw.rmdl), rc = pick(raw.rcmpet);
  return markRepeats([...raw.detail.map((d) => record(d, m(d.PBLANC_NO), c(d.PBLANC_NO), s(d.PBLANC_NO))), ...raw.rdetail.map((d) => record(d, rm(d.PBLANC_NO), rc(d.PBLANC_NO), [], 'remndr'))])
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.no < b.no ? 1 : -1));
}

// 다시 받기: 쪽을 4개씩 나란히, 요청마다 한도 가드. 줄 수가 totalCount와 다르거나 받는 사이 줄이 겹치면 그 파일은 그대로 둔다
async function refresh() {
  const { env } = await import('./wp.mjs'), { useApi, isBudgetError } = await import('./guard.mjs');
  let key = (await env('DATA_GO_KR_KEY')) || '';
  if (/%[0-9a-f]{2}/i.test(key)) key = decodeURIComponent(key);
  if (!key) throw new Error('DATA_GO_KR_KEY 없음');
  const get = async (name, page) => {
    for (let i = 1; ; i++) {
      useApi('datago');
      try {
        const u = new URL(SETS[name]);
        for (const [k, v] of Object.entries({ serviceKey: key, page, perPage: 1000 })) u.searchParams.set(k, v);
        const r = await fetch(u, { signal: AbortSignal.timeout(20e3) });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const j = await r.json();
        if (!Array.isArray(j.data)) throw new Error('data 없음');
        return j;
      } catch (e) {
        if (isBudgetError(e) || i >= 3) throw new Error(isBudgetError(e) ? e.message : `${name} ${page}쪽: ${/^HTTP \d+$|data 없음/.test(e.message) ? e.message : e.name}`); // 주소에 키가 있어 원래 오류 글자는 찍지 않는다
      }
    }
  };
  let bad = 0;
  for (const name of Object.keys(SETS)) {
    try {
      const first = await get(name, 1), total = first.totalCount, pages = Math.ceil(total / 1000), out = [first.data];
      let next = 2;
      await Promise.all(Array.from({ length: 4 }, async () => { while (next <= pages) { const p = next++; out[p - 1] = (await get(name, p)).data; } }));
      const data = out.flat(), uniq = new Set(data.map((r) => JSON.stringify(r))).size;
      if (!total || data.length !== total || uniq !== total) { bad++; console.log(`${name}: ${data.length}줄(겹침 빼고 ${uniq}) ≠ totalCount ${total} — 파일을 바꾸지 않음`); continue; }
      const f = join(DIR, `${name}.json`);
      await writeFile(`${f}.tmp`, JSON.stringify({ at: new Date().toISOString(), total, data }));
      await rename(`${f}.tmp`, f);
      console.log(`${name}: ${total}줄`);
    } catch (e) { bad++; console.log(`${name}: 받지 못함(${e.message}) — 파일을 바꾸지 않음`); }
  }
  if (bad) process.exitCode = 1;
}

async function selfCheck() {
  const assert = (await import('node:assert/strict')).default;
  const D = (x = {}) => ({ PBLANC_NO: '1', HOUSE_NM: '가나 자이', HOUSE_SECD_NM: 'APT', HOUSE_DTL_SECD_NM: '민영', RENT_SECD: '0', TOT_SUPLY_HSHLDCO: 100, RCRIT_PBLANC_DE: '2026-01-01', SPSPLY_RCEPT_BGNDE: '2026-01-10', SPSPLY_RCEPT_ENDDE: '2026-01-10', GNRL_RNK1_CRSPAREA_RCPTDE: '2026-01-11', GNRL_RNK1_ETC_AREA_RCPTDE: '2026-01-12', ...x });
  const M = (ty, g, s, p) => ({ HOUSE_TY: ty, SUPLY_HSHLDCO: g, SPSPLY_HSHLDCO: s, LTTOT_TOP_AMOUNT: String(p) });
  const C = (ty, rk, area, sup, req, rate) => ({ HOUSE_TY: ty, SUBSCRPT_RANK_CODE: rk, RESIDE_SENM: area, SUPLY_HSHLDCO: sup, REQ_CNT: String(req), CMPET_RATE: rate });
  const S = (ty, area, l, a, t) => ({ HOUSE_TY: ty, RESIDE_SENM: area, LWET_SCORE: l, AVRG_SCORE: a, TOP_SCORE: t });
  const r = record(D(), [M('084.9607A', 30, 20, 60000), M('084.4100B', 30, 20, 59000), M('085.7500C', 0, 0, 90000)],
    [C('084.9607A', 1, '해당지역', 40, 5, '(△35)'), C('084.9607A', 1, '기타지역', 40, 3, '(△32)'), C('084.9607A', 2, '해당지역', 40, 2, '(△30)'), C('084.4100B', 1, '해당지역', 30, 90, '3.00'), C('084.4100B', 1, '기타지역', 30, 30, '-')],
    [S('084.9607A', '해당지역', '-', '-', '-'), S('084.4100B', '해당지역', '0', '0', '0'), S('084.4100B', '기타지역', '41', '50.5', '60')]);
  assert.deepEqual(r.first, { req: 128, sup: 70, req2: 2, rate: 128 / 70, left: 30 }); // 공급은 지역 줄마다 되풀이 — 한 번만 센다. (△)는 접수 수에서 다시 셈
  assert.deepEqual([r.under, r.underTypes, r.p84.price, r.fresh, r.preFirst], [false, ['084.9607A'], 60000, 100, false]); // 85.75㎡는 84㎡로 치지 않는다
  assert.deepEqual([r.score.low, r.score.local, r.score.top, r.score.avgMin], [41, null, 60, 50.5]); // 「-」·「0」은 점수가 아니다
  assert.deepEqual(r.phases.map((p) => [p.k, p.date, p.end]), [['sp', '2026-01-10', undefined], ['p1', '2026-01-11', undefined]]);
  const none = record(D({ HOUSE_DTL_SECD_NM: '국민', SPSPLY_RCEPT_BGNDE: null, TOT_SUPLY_HSHLDCO: 301 }), [M('059.0000A', 27, 83, 47048)]);
  assert.deepEqual([none.first, none.under, none.score, none.p84, none.fresh, none.preFirst], [null, null, null, null, 110, true]); // 자료가 없으면 0이 아니라 null
  assert.deepEqual(['고덕강일지구 3단지 토지임대부(본청약)', '광교 자연앤 센트레빌(A17BL) 지분적립형 분양주택', '고양창릉지구 S-3블록 이익공유형 분양주택(본청약)', '시흥 은계 에피트(조합원 취소분)(2회차)', '더샵 트리센트(조합원 자격상실 세대분)', '하남 포웰시티 B6,C2,C3(취소후재공급)', '엘리프'].map((x) => specialOf({ HOUSE_NM: x })), ['토지임대부', '지분적립형', '이익공유형', '조합원 취소분', '조합원 취소분', '일반', '일반']);
  assert.equal(specialOf({ HOUSE_NM: 'LH 트리플센텀', HOUSE_SECD_NM: '신혼희망타운' }), '신혼희망타운');
  const ph = { phases: [{ k: 'p1', date: '2026-12-21' }, { k: 'p2', date: '2027-01-05' }, { k: 'win', date: '2027-01-15' }] };
  assert.deepEqual([stateOf(ph, '2026-12-24'), stateOf(ph, '2027-01-06'), stateOf(ph, '2026-12-24', { start: '2027-01-04', end: '2027-01-05' })], ['접수 중', '접수 끝', '접수 전']);
  const raw = await load(), all = records(raw), by = new Map(all.map((x) => [x.no, x]));
  assert.equal(all.length, raw.detail.length + raw.rdetail.length);
  for (const [k, s] of Object.entries({ cmpet: raw.cmpet })) { const seen = new Map(); for (const x of s) { const id = `${x.PBLANC_NO}|${x.HOUSE_TY}|${x.SUBSCRPT_RANK_CODE}`; if (seen.has(id)) assert.equal(seen.get(id), x.SUPLY_HSHLDCO, `${k} ${id}: 거주지역 줄마다 공급 수가 다름 — 계산 방법을 다시 볼 것`); seen.set(id, x.SUPLY_HSHLDCO); } }
  // 재공고: 하중 A1 본청약 → 추가모집은 묶이고, 같은 날 나온 롯데캐슬 1·2블록은 묶이지 않는다
  assert.deepEqual([by.get('2026820012').repeatOf, by.get('2023000289').repeatOf, by.get('2023000165').repeatOf], ['2026820002', null, '2022000378']);
  // 1) 이미 공개된 「청약 결과」와 같은 숫자인가(deep.mjs resultStats, 우리 글 공고 전부)
  const { resultStats, loadResults } = await import('./deep.mjs'), res = await loadResults(), rows = [];
  for (const no of Object.keys(res)) { const st = resultStats([no], res), x = by.get(no); if (st && x?.first) rows.push([no, x.name, `${st.req}/${st.sup}`, `${x.first.req}/${x.first.sup}`]); }
  for (const x of rows) console.log(`${x[2] === x[3] ? '같음' : '다름'} ${x[0]} ${x[1]}: resultStats ${x[2]} · apply_data ${x[3]}`);
  assert.ok(rows.length >= 5 && rows.every((x) => x[2] === x[3]), '청약 결과 페이지와 숫자가 다름');
  // 2) 보도된 1순위 평균 경쟁률(2022-05-04 fnnews.com 1만2726건·189.94대 1, 2021-08 medigatenews.com 8.57대 1·6.21대 1)
  for (const [no, want] of [['2022000235', '189.94'], ['2020000885', '8.57'], ['2020000900', '6.21']]) { const x = by.get(no); console.log(`보도 ${want} · 계산 ${x.first.rate.toFixed(2)} (${x.first.req}/${x.first.sup}) ${x.name}`); assert.equal(x.first.rate.toFixed(2), want); }
  console.log(`apply_data 점검 통과 (결과 페이지 대조 ${rows.length}건, 보도 대조 3건)`);
}

if (process.argv[1]?.endsWith('apply_data.mjs')) {
  const a = process.argv;
  if (a.includes('--refresh')) await refresh();
  else if (a.includes('--check')) await selfCheck();
  else {
    const raw = await load(), all = records(raw), q = a.includes('--region') ? a[a.indexOf('--region') + 1] : null;
    if (q) for (const r of all.filter((x) => x.address.includes(q) && !x.rent)) console.log([r.no, r.date, r.src === 'remndr' ? '무순위' : r.kind, r.special, r.name, `${r.fresh}세대`, r.p84 ? `84 ${r.p84.price}` : '-', r.first ? `${r.first.req}/${r.first.sup}=${r.first.rate.toFixed(2)}` : '경쟁률 없음', r.first?.left ? `남음 ${r.first.left}` : '', r.score ? `가점 ${r.score.low}` : '', r.repeatOf ? `재공고(${r.repeatOf})` : ''].join(' | '));
    else {
      const cnt = (f) => all.reduce((m, r) => { const k = f(r); m[k] = (m[k] || 0) + 1; return m; }, {});
      console.log(`받은 때 ${raw.at}`, Object.keys(SETS).map((k) => `${k} ${raw[k].length}`).join(' · '));
      console.log('유형', cnt((r) => r.special), '경쟁률 있음', all.filter((r) => r.first).length, '/', all.length, '재공고', all.filter((r) => r.repeatOf).length);
    }
  }
}
