// 특별공급 접수 결과 집계(다자녀·신생아 글의 근거 숫자, 문서 docs/policy/special-stats.md)
// node --env-file=.env posts/sp_stats.mjs --refresh   청약홈 특별공급 신청현황 전체를 받아 data/applyhome_sp.json에 저장(요청 약 13번, 한도 guard datago). 줄 수가 totalCount와 같을 때만 바꾼다
// node posts/sp_stats.mjs                             집계 표(문서에 붙이는 마크다운)
// node posts/sp_stats.mjs --check                     계산 방법 점검(만든 줄) + 받은 자료 대조(배정세대수·표 합계)
// node posts/sp_stats.mjs --web 2026000374 …          청약홈 웹 「특별공급 청약접수 현황」 화면과 칸마다 대조
//
// 세는 방법(2026-12-25)
// - 자료는 주택형 하나에 한 줄. 접수 = 해당지역 + 기타경기 + 기타지역. 공급 = 그 유형 배정세대수. 비율은 접수 합계 ÷ 공급 합계
// - 공고 지역·공고일·민영/국민·규제지역은 data/applyhome/detail.json(zip/apply_data.mjs가 받은 것, 읽기만)에서 붙인다
// - 뺀 공고(skipOf): 조합원 취소분, 앞서 모집한 단지에서 처음 공고의 20%도 안 되는 세대만 다시 모집한 재공고, 임대
import { readFile, writeFile, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { load, records, areaOf } from '../zip/apply_data.mjs';
import { useApi, isBudgetError } from '../zip/guard.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), FILE = join(ROOT, 'data/applyhome_sp.json');
const API = 'https://api.odcloud.kr/api/ApplyhomeInfoCmpetRtSvc/v1/getAPTSpsplyReqstStus';
const WEB = 'https://www.applyhome.co.kr/ai/aia/selectSpsplyReqstStusPopup.do';
// 유형: [배정세대수 칸, 접수건수 칸 가운데 글자, mdl.json의 배정세대수 칸]
export const KINDS = { 다자녀: ['MNYCH_HSHLDCO', 'MNYCH', 'MNYCH_HSHLDCO'], 신혼부부: ['NWWDS_NMTW_HSHLDCO', 'NWWDS_NMTW', 'NWWDS_HSHLDCO'], 생애최초: ['LFE_FRST_HSHLDCO', 'LFE_FRST', 'LFE_FRST_HSHLDCO'], 신생아: ['NWBB_NWBBSHR_HSHLDCO', 'NWBB_NWBBSHR', 'NWBB_HSHLDCO'] };
const FROM = '2026-06-15'; // 민영 신생아 특별공급 시행일(주택공급에 관한 규칙 제1592호)

const METRO = new Set(['부산', '대구', '광주', '대전', '울산', '세종']);
const regionOf = (r) => (['서울', '경기', '인천'].includes(r) ? r : METRO.has(r) ? '그 밖 광역시·세종' : '그 밖 도');
const sizeOf = (a) => (a <= 60 ? '60㎡ 이하' : a <= 85 ? '60㎡ 초과 85㎡ 이하' : '85㎡ 초과');

// 빼는 이유(없으면 null). first: 같은 단지의 처음 공고 기록(zip/apply_data.mjs markRepeats)
export function skipOf(rec, first) {
  if (rec.rent) return '임대';
  if (rec.special === '조합원 취소분') return '조합원 취소분';
  return first && rec.units < first.units * 0.2 ? '일부만 다시 모집' : null;
}

// 자료 한 줄 + 공고 기록 → 주택형 하나
export function typeOf(row, rec, d, first) {
  const kinds = Object.fromEntries(Object.entries(KINDS).map(([k, [sup, mid]]) => {
    const [loc, gg, etc] = ['CRSPAREA', 'CTPRVN', 'ETC_AREA'].map((a) => row[`${a}_${mid}_CNT`]);
    return [k, { sup: row[sup], loc, req: loc + gg + etc }];
  }));
  return { no: rec.no, name: rec.name, date: rec.date, year: rec.date.slice(0, 4), kind: rec.kind, region: regionOf(rec.region), size: sizeOf(areaOf(row.HOUSE_TY)), ty: row.HOUSE_TY,
    reg: d.SPECLT_RDN_EARTH_AT === 'Y' ? '규제지역' : '규제지역 아님', kinds, skip: skipOf(rec, first) };
}

// 유형 하나의 집계: 배정세대수가 1 이상인 주택형만
export function stat(types, k) {
  const v = types.map((t) => ({ no: t.no, name: t.name, ...t.kinds[k] })).filter((t) => t.sup > 0), sum = (l, f) => l.reduce((a, t) => a + t[f], 0);
  const m = new Map();
  for (const t of v) { const a = m.get(t.no) || { no: t.no, name: t.name, sup: 0, req: 0 }; a.sup += t.sup; a.req += t.req; m.set(t.no, a); }
  const ann = [...m.values()].sort((a, b) => b.req - a.req), rates = v.map((t) => t.req / t.sup).sort((a, b) => a - b), h = rates.length >> 1;
  return { sup: sum(v, 'sup'), req: sum(v, 'req'), types: v.length, under: v.filter((t) => t.req < t.sup).length, zero: v.filter((t) => !t.req).length,
    mid: rates.length ? (rates.length % 2 ? rates[h] : (rates[h - 1] + rates[h]) / 2) : null,
    local: v.filter((t) => t.loc >= t.sup).length, wide: v.filter((t) => t.loc < t.sup && t.req >= t.sup).length, // 해당지역만으로 공급 이상 / 다른 지역까지 더해야 공급 이상
    ann, annUnder: ann.filter((a) => a.req < a.sup).length, annZero: ann.filter((a) => !a.req).length };
}

async function data() {
  const raw = await load(), sp = JSON.parse(await readFile(FILE, 'utf8')), recs = new Map(records(raw).map((r) => [r.no, r])), det = new Map(raw.detail.map((d) => [d.PBLANC_NO, d]));
  const today = new Date(Date.parse(sp.at) + 9 * 3600e3).toISOString().slice(0, 10);
  const types = sp.data.flatMap((r) => { const rec = recs.get(r.PBLANC_NO), d = det.get(r.PBLANC_NO); return rec && d.SPSPLY_RCEPT_ENDDE < today ? [typeOf(r, rec, d, recs.get(rec.repeatOf))] : []; });
  return { raw, sp, det, recs, today, types };
}

const num = (n) => n.toLocaleString('en-US'), one = (x) => (x == null ? '-' : (Math.round(x * 10 + 1e-9) / 10).toFixed(1)), pct = (a, b) => (b ? `${one((a / b) * 100)}% (${num(a)}/${num(b)})` : '-');
const table = (head, rows) => [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n');
const HEAD = ['구분', '공고', '주택형', '공급(세대)', '접수(건)', '접수÷공급', '주택형별 비율의 가운데 값', '접수가 공급보다 적은 주택형', '접수 0건 주택형'];
const line = (name, s) => [name, num(s.ann.length), num(s.types), num(s.sup), num(s.req), s.sup ? `${one(s.req / s.sup)}` : '-', one(s.mid), pct(s.under, s.types), pct(s.zero, s.types)];
const LOCAL = ['구분', '주택형', '해당지역 접수만으로 공급 이상', '다른 지역 접수까지 더해야 공급 이상', '모두 더해도 공급보다 적음'];
const localLine = (name, s) => [name, num(s.types), pct(s.local, s.types), pct(s.wide, s.types), pct(s.under, s.types)];
export const GROUPS = { region: ['서울', '경기', '인천', '그 밖 광역시·세종', '그 밖 도'], reg: ['규제지역', '규제지역 아님'], size: ['60㎡ 이하', '60㎡ 초과 85㎡ 이하', '85㎡ 초과'], kind: ['민영', '국민'] };
const split = (types, k, fields, fmt = line) => [fmt('전체', stat(types, k)), ...fields.flatMap((f) => GROUPS[f].map((g) => fmt(g, stat(types.filter((t) => t[f] === g), k))))];
const annLine = (name, s) => [name, num(s.ann.length), pct(s.annUnder, s.ann.length), pct(s.annZero, s.ann.length)];
const top = (s, n = 5) => { const t = s.ann.slice(0, n), sum = (f) => t.reduce((a, x) => a + x[f], 0); return `접수가 많은 공고 ${t.length}곳(${t.map((a) => `${a.name} ${num(a.req)}건/${num(a.sup)}세대`).join(', ')})의 접수 합계 ${pct(sum('req'), s.req)}, 공급 합계 ${pct(sum('sup'), s.sup)}. 이 ${t.length}곳을 뺀 나머지의 접수÷공급은 ${one((s.req - sum('req')) / (s.sup - sum('sup')))}(${num(s.req - sum('req'))}/${num(s.sup - sum('sup'))}).`; };
const AREA3 = [['서울', (t) => t.region === '서울'], ['경기·인천', (t) => ['경기', '인천'].includes(t.region)], ['그 밖', (t) => t.region.startsWith('그 밖')]];
export const sameTypes = (types) => types.filter((t) => t.kind === '민영' && t.date >= FROM && Object.keys(KINDS).every((k) => t.kinds[k].sup > 0));

function report({ types: all, today }) {
  const use = all.filter((t) => !t.skip && t.year >= '2025'), y = (n) => use.filter((t) => t.year === n), y26 = y('2026'), out = [], p = (...x) => out.push(...x, '');
  const dates = (l) => l.map((t) => t.date).sort(), cnt = (l) => `공고 ${new Set(l.map((t) => t.no)).size}곳·주택형 ${num(l.length)}개`;
  for (const n of ['2025', '2026']) p(`- ${n}년: 공고일 ${dates(y(n))[0]}~${dates(y(n)).at(-1)}, ${cnt(y(n))}`);
  p(`집계 기준일 ${today}`);
  p('### 뺀 공고', table(['연도', '이유', '공고', '다자녀 접수/공급', '신생아 접수/공급'], ['2025', '2026'].flatMap((n) => ['임대', '조합원 취소분', '일부만 다시 모집'].map((w) => { const l = all.filter((t) => t.skip === w && t.year === n), a = stat(l, '다자녀'), b = stat(l, '신생아'); return [n, w, `${new Set(l.map((t) => t.no)).size}곳`, `${num(a.req)}/${num(a.sup)}`, `${num(b.req)}/${num(b.sup)}`]; }))));
  p('일부만 다시 모집: ' + [...new Set(all.filter((t) => t.skip === '일부만 다시 모집' && t.year >= '2025').map((t) => `${t.name}(${t.date})`))].join(', '));
  for (const n of ['2026', '2025']) {
    const l = y(n), s = stat(l, '다자녀');
    p(`### A. 다자녀 ${n}년`, table(HEAD, split(l, '다자녀', ['region', 'reg', 'size', 'kind'])));
    p(`공고 단위 ${n}년`, table(['구분', '공고', '다자녀 접수 합계가 공급보다 적은 공고', '접수 0건 공고'], split(l, '다자녀', ['region', 'reg', 'kind'], annLine)));
    p(`해당지역 접수 ${n}년`, table(LOCAL, split(l, '다자녀', ['region', 'reg'], localLine)));
    p('쏠림: ' + top(s));
    for (const r of ['서울', '그 밖 도']) p(`쏠림(${r}): ` + top(stat(l.filter((t) => t.region === r), '다자녀'), 2));
  }
  p('### A-2. 다자녀 상·하반기', table(HEAD, [['2025년 1~6월', '2025-01', '2025-07'], ['2025년 7~12월', '2025-07', '2026-01'], ['2026년 1~6월', '2026-01', '2026-07'], ['2026년 7~12월', '2026-07', '2027-01']].map(([name, a, b]) => line(name, stat(use.filter((t) => t.date >= a && t.date < b), '다자녀')))));
  const pv = y26.filter((t) => t.kind === '민영'), nb = pv.filter((t) => t.kinds.신생아.sup > 0), after = pv.filter((t) => t.date >= FROM), noNb = [...new Set(after.map((t) => t.no))].filter((no) => !nb.some((t) => t.no === no));
  p('### B. 신생아 민영 2026년', `민영 신생아 물량이 있는 첫 공고일 ${dates(nb)[0]}(${[...new Set(nb.filter((t) => t.date === dates(nb)[0]).map((t) => t.name))].join(', ')}). ${FROM} 이후 민영 ${cnt(after)} 가운데 신생아 물량이 없는 공고 ${noNb.length}곳: ${noNb.map((no) => after.find((t) => t.no === no).name).join(', ')}`);
  p(table(HEAD, split(pv, '신생아', ['region', 'reg', 'size'])));
  p('공고 단위', table(['구분', '공고', '신생아 접수 합계가 공급보다 적은 공고', '접수 0건 공고'], split(pv, '신생아', ['region', 'reg'], annLine)));
  p('해당지역 접수', table(LOCAL, split(pv, '신생아', ['region', 'reg'], localLine)), '', '쏠림: ' + top(stat(pv, '신생아')), '', ...['서울', '그 밖 도'].flatMap((r) => [`쏠림(${r}): ` + top(stat(pv.filter((t) => t.region === r), '신생아'), 2), '']));
  const gm = y26.filter((t) => t.kind === '국민'), g = stat(gm, '신생아');
  p('### B-2. 신생아 국민 2026년', table(HEAD, split(gm, '신생아', ['region', 'reg', 'size'])));
  p('공고 단위', table(['구분', '공고', '신생아 접수 합계가 공급보다 적은 공고', '접수 0건 공고'], split(gm, '신생아', ['region', 'reg'], annLine)));
  p('해당지역 접수', table(LOCAL, split(gm, '신생아', ['region', 'reg'], localLine)), '', '쏠림: ' + top(g));
  p('공고별', table(['공고일', '공고', '신생아 공급', '신생아 접수', '접수÷공급', '다자녀 공급', '다자녀 접수'], g.ann.map((a) => { const t = gm.find((x) => x.no === a.no), c = stat(gm.filter((x) => x.no === a.no), '다자녀'); return [t.date, a.name, num(a.sup), num(a.req), one(a.req / a.sup), num(c.sup), num(c.req)]; }).sort((a, b) => (a[0] < b[0] ? -1 : 1))));
  p('2025년 국민(비교)', table(HEAD, [line('전체', stat(y('2025').filter((t) => t.kind === '국민'), '신생아'))]));
  const same = sameTypes(use);
  p('### C. 같은 주택형 안에서 견주기', `${FROM} 이후 민영, 네 유형 물량이 모두 1세대 이상: ${cnt(same)}`);
  for (const [name, f] of [['전체', () => true], ...AREA3]) p(`${name} — ${cnt(same.filter(f))}`, table(['유형', '공급(세대)', '접수(건)', '접수÷공급', '주택형별 비율의 가운데 값', '접수가 공급보다 적은 주택형', '접수 0건 주택형'], ['신생아', '신혼부부', '생애최초', '다자녀'].map((k) => { const r = line(k, stat(same.filter(f), k)); return [r[0], ...r.slice(3)]; })));
  p('쏠림(신생아, 그 밖): ' + top(stat(same.filter(AREA3[2][1]), '신생아'), 2));
  console.log(out.join('\n'));
}

async function refresh() {
  let key = process.env.DATA_GO_KR_KEY || '';
  if (/%[0-9a-f]{2}/i.test(key)) key = decodeURIComponent(key);
  if (!key) throw new Error('DATA_GO_KR_KEY 없음 — node --env-file=.env 로 실행');
  const get = async (page) => {
    for (let i = 1; ; i++) {
      useApi('datago');
      try {
        const u = new URL(API);
        for (const [k, v] of Object.entries({ serviceKey: key, page, perPage: 1000 })) u.searchParams.set(k, v);
        const r = await fetch(u, { signal: AbortSignal.timeout(20e3) });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const j = await r.json();
        if (!Array.isArray(j.data)) throw new Error('data 없음');
        return j;
      } catch (e) {
        if (isBudgetError(e)) throw e;
        if (i >= 3) throw new Error(`${page}쪽: ${/^HTTP \d+$|^data 없음$/.test(e.message) ? e.message : e.name}`); // 주소에 키가 있어 원래 오류 글자는 찍지 않는다
      }
    }
  };
  const first = await get(1), total = first.totalCount, rows = [...first.data];
  for (let p = 2; p <= Math.ceil(total / 1000); p++) rows.push(...(await get(p)).data);
  const uniq = new Set(rows.map((r) => `${r.PBLANC_NO}|${r.HOUSE_TY}`)).size;
  if (!total || rows.length !== total || uniq !== total) throw new Error(`${rows.length}줄(주택형 ${uniq}개) ≠ totalCount ${total} — 파일을 바꾸지 않음`);
  await writeFile(`${FILE}.tmp`, JSON.stringify({ at: new Date().toISOString(), total, data: rows }));
  await rename(`${FILE}.tmp`, FILE);
  console.log(`특별공급 신청현황 ${total}줄`);
}

// 청약홈 웹 화면의 표를 { 주택형: { 유형: { sup, 해당지역, 기타경기, 기타지역 } } }로. 칸 순서: 다자녀·신혼부부·생애최초·청년·노부모·신생아
export function parsePopup(html) {
  const out = {}, col = { 다자녀: 0, 신혼부부: 1, 생애최초: 2, 신생아: 5 };
  let ty;
  for (const [, tr] of html.split('</table>')[0].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    if (/총합계/.test(tr)) break;
    let c = [...tr.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1].replace(/<[^>]*>|\s|,/g, ''));
    if (/^\d{3}\.\d+/.test(c[0] || '')) { ty = c[0]; out[ty] = Object.fromEntries(Object.keys(col).map((k) => [k, {}])); c = c.slice(2); }
    if (!ty || !['배정세대수', '해당지역', '기타경기', '기타지역'].includes(c[0])) continue;
    for (const [k, i] of Object.entries(col)) out[ty][k][c[0]] = Number(c[i + 1]);
  }
  return out;
}
async function web(nos) {
  const { sp, det } = await data();
  let bad = 0;
  for (const no of nos) {
    const r = await fetch(WEB, { method: 'POST', body: new URLSearchParams({ houseManageNo: no, pblancNo: no }), headers: { 'user-agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(20e3) });
    const w = parsePopup(await r.text()), rows = sp.data.filter((x) => x.PBLANC_NO === no), d = det.get(no);
    if (!rows.length || !Object.keys(w).length) { bad++; console.log(`대조 못 함 ${no} ${d?.HOUSE_NM || ''}: 자료 ${rows.length}줄, 웹 표 ${Object.keys(w).length}줄`); continue; } // 2020·2021년 공고는 웹 표가 비어 있다
    let same = 0; const diff = [];
    if (Object.keys(w).length !== rows.length) diff.push(`주택형 ${Object.keys(w).length}≠${rows.length}`);
    for (const x of rows) for (const [k, [sup, mid]] of Object.entries(KINDS)) for (const [area, col] of [['배정세대수', sup], ['해당지역', `CRSPAREA_${mid}_CNT`], ['기타경기', `CTPRVN_${mid}_CNT`], ['기타지역', `ETC_AREA_${mid}_CNT`]]) {
      const v = w[x.HOUSE_TY.trim()]?.[k][area]; // 기타경기 줄은 있는 공고에만 나온다
      if (v === x[col] || (area === '기타경기' && v === undefined && !x[col])) same++; else diff.push(`${x.HOUSE_TY} ${k} ${area} 웹 ${v} 자료 ${x[col]}`);
    }
    if (diff.length) bad++;
    console.log(`${diff.length ? '다름' : '같음'} ${no} ${d?.HOUSE_NM} (${d?.SUBSCRPT_AREA_CODE_NM}, ${d?.RCRIT_PBLANC_DE}) 주택형 ${rows.length}개, 같은 칸 ${same}개${diff.length ? ` / ${diff.slice(0, 5).join('; ')}` : ''}`);
  }
  if (bad) process.exitCode = 1;
}

async function check() {
  const assert = (await import('node:assert/strict')).default;
  // 만든 줄
  const T = (no, sup, loc, req) => ({ no, name: no, kinds: { 다자녀: { sup, loc, req } } });
  const s = stat([T('가', 10, 12, 30), T('가', 5, 2, 6), T('나', 4, 0, 0), T('다', 0, 0, 0), T('라', 1, 0, 0)], '다자녀');
  assert.deepEqual([s.sup, s.req, s.types, s.under, s.zero, s.local, s.wide, s.ann.length, s.annUnder, s.annZero], [20, 36, 4, 2, 2, 1, 1, 3, 2, 2]); // 물량 0세대 주택형은 세지 않는다
  assert.equal(s.mid, 0.6); // 비율 0, 0, 1.2, 3의 가운데
  assert.equal(stat([], '다자녀').mid, null);
  const row = { HOUSE_TY: '084.9000A', ...Object.fromEntries(Object.values(KINDS).flatMap(([a, m]) => [[a, 2], [`CRSPAREA_${m}_CNT`, 1], [`CTPRVN_${m}_CNT`, 10], [`ETC_AREA_${m}_CNT`, 100]])) };
  const t = typeOf(row, { no: '1', name: '가', date: '2026-07-01', kind: '민영', region: '세종', units: 100, special: '일반' }, { SPECLT_RDN_EARTH_AT: 'N' });
  assert.deepEqual([t.kinds.신생아, t.region, t.size, t.reg, t.skip], [{ sup: 2, loc: 1, req: 111 }, '그 밖 광역시·세종', '60㎡ 초과 85㎡ 이하', '규제지역 아님', null]);
  assert.deepEqual([[{ units: 19, special: '일반' }, { units: 100 }], [{ units: 20, special: '일반' }, { units: 100 }], [{ units: 50, special: '조합원 취소분' }], [{ units: 50, special: '일반', rent: true }]].map((x) => skipOf(...x)), ['일부만 다시 모집', null, '조합원 취소분', '임대']);
  assert.deepEqual([one(0.05), one(2), one(1.25), pct(1, 3)], ['0.1', '2.0', '1.3', '33.3% (1/3)']);
  // 받은 자료
  const { raw, sp, det, types } = await data(), mdl = new Map(raw.mdl.map((m) => [`${m.PBLANC_NO}|${m.HOUSE_TY}`, m])), n = (v) => Number(v || 0);
  assert.equal(sp.data.length, sp.total);
  assert.ok(sp.data.every((r) => det.has(r.PBLANC_NO) && r.SUBSCRPT_RESULT_NM === '청약접수 종료'));
  for (const [k, [a, , b]] of Object.entries(KINDS)) {
    const diff = sp.data.filter((r) => r[a] !== n(mdl.get(`${r.PBLANC_NO}|${r.HOUSE_TY}`)?.[b]));
    console.log(`${k} 배정세대수: mdl.json과 같음 ${sp.data.length - diff.length}줄, 다름 ${diff.length}줄`);
    assert.equal(diff.length, 0);
  }
  const inst = sp.data.map((r) => [r.INSTT_RECOMEND_HSHLDCO, mdl.get(`${r.PBLANC_NO}|${r.HOUSE_TY}`)]).filter(([v, m]) => v !== n(m.INSTT_RECOMEND_HSHLDCO));
  assert.ok(inst.every(([v, m]) => v === n(m.INSTT_RECOMEND_HSHLDCO) + n(m.ETC_HSHLDCO))); // 신청현황의 기관추천에는 mdl의 「기타」가 들어 있다
  console.log(`기관추천 배정세대수: 다름 ${inst.length}줄, 모두 mdl.json의 기관추천 + 기타와 같음`);
  assert.ok(sp.data.every((r) => r.SPSPLY_HSHLDCO === ['MNYCH_HSHLDCO', 'NWWDS_NMTW_HSHLDCO', 'LFE_FRST_HSHLDCO', 'YGMN_HSHLDCO', 'OLD_PARNTS_SUPORT_HSHLDCO', 'NWBB_NWBBSHR_HSHLDCO', 'INSTT_RECOMEND_HSHLDCO', 'TRANSR_INSTT_ENFSN_HSHLDCO'].reduce((a, k) => a + r[k], 0)));
  const use = types.filter((x) => !x.skip && x.year >= '2025');
  for (const y of ['2025', '2026']) for (const kind of ['민영', '국민', null]) for (const k of ['다자녀', '신생아']) {
    const l = use.filter((x) => x.year === y && (!kind || x.kind === kind)), all = stat(l, k);
    assert.equal(all.local + all.wide + all.under, all.types);
    for (const [f, gs] of Object.entries(GROUPS)) for (const c of ['sup', 'req', 'types', 'under', 'zero', 'local', 'wide']) assert.equal(gs.reduce((a, g) => a + stat(l.filter((x) => x[f] === g), k)[c], 0), all[c], `${y} ${kind} ${k} ${f} ${c}: 구분별 합이 전체와 다름`);
  }
  const same = sameTypes(use);
  for (const k of Object.keys(KINDS)) assert.equal(AREA3.reduce((a, [, f]) => a + stat(same.filter(f), k).req, 0), stat(same, k).req);
  console.log('sp_stats 점검 통과');
}

if (process.argv[1]?.endsWith('sp_stats.mjs')) {
  const a = process.argv;
  if (a.includes('--refresh')) await refresh();
  else if (a.includes('--check')) await check();
  else if (a.includes('--web')) await web(a.slice(a.indexOf('--web') + 1));
  else report(await data());
}
