// 「무순위 청약」 유형 페이지의 자료(zip/hub.mjs가 lotto: true인 글에서만 부른다). 청약홈 기록(zip/apply_data.mjs)과 실거래(data/rtms_cache)에서 계산한다.
// node zip/lotto.mjs            주요 값
// node zip/lotto.mjs --check    자체 점검
// lottoData(records, today, cfg) → Z. cfg는 zip/hubs/lotto.json 그대로: alias { 뒤 공고: 처음 공고 | null(잇지 않음) }, gap { from, to, rows: [{ no, ty, sgg, apt: [실거래의 단지 이름 그대로], kind: 'apt' | 'silv' }] }
//
// Z (글의 식과 블록에서 쓴다)
//   바탕: 무순위 가운데 조합원 취소분을 뺀 것(special '일반'), 신청 결과가 있고 접수가 끝난 공고. 경쟁률 = 신청 합계 ÷ 모집 세대. mid = 중앙값(짝수면 가운데 둘의 평균). today보다 뒤에 나온 공고는 없는 것으로 본다
//   from · year · n · units · req · under · top · over(k)   오늘에서 1년 전 날짜 · 그 뒤에 나온 바탕 공고(새것부터) · 건수 · 세대 · 신청 · 1대 1 미만 건수 · 경쟁률이 가장 높은 공고 · k대 1 이상 건수
//   bands · band(이름)      남은 세대 다섯 구간 { name, lo, hi, list, n, mid, under, over100, days: 최초 공고 뒤 지난 날의 중앙값, known: 최초 공고를 아는 건수 }
//   ages · age(이름) · aged  최초 분양 공고 뒤 지난 날로 나눈 세 구간 { name, lo, hi, list, n, mid, under, over100, sup: 모집 세대의 중앙값 } · 최초 공고를 아는 건수
//   regions · region(이름)  시·도(1년) { name, list, n, mid, under }, 많은 순
//   periods · period(키)    제도가 바뀐 날로 나눈 네 시기 { key, from, to, list, n, mid, under, bands, band }
//   back                    일반 분양의 1순위 결과 뒤 무순위가 나왔나 { rows, row(이름), n, back, region(시·도), range(lo, hi): 1순위 경쟁률이 lo 이상 hi 미만 }. 꼴은 { name, lo, hi, list: [{ x, y }], n, back, ratio, days, mid }
//   firstOf(공고)            그 단지의 최초 분양 공고(모르면 null). alias → repeatOf를 끝까지 따라가고, 사전청약이면 본청약으로 바꾼다
//   rounds(번호) · repeats  그 단지의 무순위 전부 [{ no, date, sup, req, rate, x }](날짜순, 접수 전이면 req·rate가 null) · 1년 안에 무순위가 나왔고 지금까지 5번 이상 되풀이한 단지 { x, rounds, n }
//   pace                    { n, open, openMin, openMax, one, win, con, all, dow }(날수는 중앙값)
//   price                   최초 분양 공고의 같은 주택형 최고가와 견준 주택형 수 { n, same, lower, higher, up: 높은 것 }
//   resupply                불법행위 재공급 { list, n, units }
//   who(번호)                신청할 수 있는 거주지 「전국」 「수도권」 「부산·울산·경남」 「서울」 「평택시」. 받아 둔 공고문 글자(data/notice_text)가 없거나 못 읽으면 null
//   gap                     [{ x, t, price, mid, n, diff, sup, req, rate, kind, lo, hi, at }] — sup·req·rate는 그 주택형의 것. gapAll은 5건이 안 되는 것까지(lint가 본다)
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { load, records, receiptOf } from './apply_data.mjs';
import { ROOT } from '../tistory/common.mjs';

const median = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null; };
const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5), sum = (a, f) => a.reduce((t, x) => t + f(x), 0), ph = (x, k) => x.phases.find((p) => p.k === k);
const RULE = '2025-06-10'; // 무주택자만 넣게 바뀐 날
const LEFT = /분양전환|공가세대/; // 임대로 살던 집을 뒤늦게 파는 공고(「우선분양전환 후 잔여세대」)는 새 분양이 아니라서 1순위 비교에서 뺀다
const BANDS = [['1세대', 1, 1], ['2~3세대', 2, 3], ['4~10세대', 4, 10], ['11~50세대', 11, 50], ['51세대 이상', 51, Infinity]];
const AGES = [['6개월 안', 0, 182], ['6개월~2년', 183, 730], ['2년 넘음', 731, Infinity]];
const PERIODS = [['a', '0000-00-00', '2021-05-27'], ['b', '2021-05-28', '2023-02-27'], ['c', '2023-02-28', '2025-06-09'], ['d', RULE, '9999-12-31']];
const BACK = [['미달', 0, 1], ['1~5', 1, 5], ['5~10', 5, 10], ['10~30', 10, 30], ['30~100', 30, 100], ['100 이상', 100, Infinity]];
const DO = { 서울: '서울', 부산: '부산', 대구: '대구', 인천: '인천', 광주광: '광주', 대전: '대전', 울산: '울산', 세종: '세종', 행정중심복합도시: '세종', 경기: '경기', 강원: '강원', 충북: '충북', 충청북: '충북', 충남: '충남', 충청남: '충남', 전북: '전북', 전라북: '전북', 전남: '전남', 전라남: '전남', 경북: '경북', 경상북: '경북', 경남: '경남', 경상남: '경남', 제주: '제주' };

// 시·도: 주소의 첫머리로, 시·도 없이 적은 주소(용현ㆍ학익 1블록, 김포 풍무역세권)는 자료의 공급지역으로. 광주광역시와 경기도 광주시가 섞이지 않게 「광주」는 「광주광역시」일 때만. 「전남광주통합특별시」는 광주와 전남이 함께 쓰는 주소라 공급지역으로 나눈다
export function regionOf(x) {
  const k = x.address.startsWith('전남광주통합특별시') ? null : Object.keys(DO).find((p) => x.address.startsWith(p)), r = String(x.region || '').split(',').map((s) => s.trim()).filter(Boolean);
  return k ? DO[k] : r.length === 1 ? r[0] : r.length ? r.join('·') : '기타';
}

// 화면에 적을 위치 「경기 안산시」 「서울 영등포구」: 시·도 + 시·군(서울과 광역시는 구·군). 시·군·구를 못 읽으면 시·도만, 시·도도 모르면 빈 글자
const METRO = ['서울', '부산', '대구', '인천', '광주', '대전', '울산'];
export function placeOf(x) {
  const r = regionOf(x), a = x.address.replace(/\s+/g, ' ');
  if (!Object.values(DO).includes(r) || r === '세종') return r === '세종' ? r : '';
  const m = METRO.includes(r) ? [...a.matchAll(/(?<![^\s(])[가-힣]{1,3}[구군](?=[\s,)]|$)/g)].map((q) => q[0]).find((q) => !q.endsWith('지구')) : a.match(/(?<![^\s(])([가-힣]{1,4}?)(?:특례)?([시군])(?=[\s,)]|$)/)?.slice(1).join('');
  return m ? `${r} ${m}` : r;
}

// 규제지역(조정대상지역 = 투기과열지구, docs/policy/tax.md). 서울은 모두, 경기는 아래 15곳. 값은 지정된 날이고, 구가 적힌 시는 그 구만이다(성남시는 세 구가 모두 들어가 구 이름이 없어도 안다)
const REGULATED = { 서울: '2025-10-16', 과천시: '2025-10-16', 광명시: '2025-10-16', 의왕시: '2025-10-16', 하남시: '2025-10-16', 구리시: '2026-07-01', 성남시: '2025-10-16', 수원시: { 영통구: '2025-10-16', 장안구: '2025-10-16', 팔달구: '2025-10-16' }, 안양시: { 동안구: '2025-10-16' }, 용인시: { 수지구: '2025-10-16', 기흥구: '2026-07-01' }, 화성시: { 동탄구: '2026-07-01' } };
// 공고일에 규제지역이었으면 true. 주소로 가릴 수 없거나(구 이름 없는 화성시) 2025-10-16 전 공고면 null
export function regulated(x) {
  const r = regionOf(x), city = placeOf(x).split(' ')[1];
  if (x.date < REGULATED.서울 || !Object.values(DO).includes(r)) return null;
  if (r !== '경기') return r === '서울';
  if (!city) return null;
  const v = REGULATED[city];
  if (!v || typeof v === 'string') return !!v && x.date >= v;
  const gu = x.address.replace(/\s+/g, ' ').match(/시 ([가-힣]{2}구)(?=[\s,(]|$)/)?.[1];
  return gu ? !!v[gu] && x.date >= v[gu] : null;
}

// 공고문 글자에서 신청할 수 있는 거주지: 「전국」 「수도권」 「부산·울산·경남」 「서울」 「평택시」. 읽은 곳마다 말이 다르거나, 그 단지가 있는 곳이 빠져 있으면 잘못 읽은 것으로 보고 null
function areaOf(t) {
  if (/^수도권(?:(?:서울|경기|인천)(?:특별시|광역시|도)?)+$/.test(t.replace(/[^가-힣]/g, ''))) return '수도권'; // 괄호와 가운뎃점이 글자에서 떨어져 나온 PDF: 「수도권경기도 ( ) ( ·서울인천 ·」(2026910308)
  const l =t.replace(/\([^)]*\)/g, ' ').split(/[,·ㆍ∙]|\s및\s|\s또는\s/).map((s) => s.trim()).filter(Boolean).map((s) => {
    if (/^(전국|국내|수도권)$/.test(s)) return s === '국내' ? '전국' : s;
    const k = s.match(/^(.+?)(?:통합)?(?:특별시|광역시|특별자치시|특별자치도|도)?$/)[1];
    return Object.hasOwn(DO, k) ? DO[k] : k === '광주' ? k : s.match(/^(?:[가-힣]+도 )?([가-힣]{1,3}[시군])$/)?.[1] || null;
  });
  if (!l.length || l.includes(null)) return null;
  const order = Object.values(DO), set = [...new Set(l)].sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return set.join() === '서울,인천,경기' ? '수도권' : set.join('·');
}
export function whoOf(text, x) {
  const t = String(text || '').replace(/\s+/g, ' '), got = [
    ...t.matchAll(/공고일 ?(?:\([^)]{0,30}\) ?)?현재 (?:해당 주택건설지역인 )?((?:(?!공고일).){2,60}?) ?에 거주 ?(?:\([^)]*\) ?)?하(?:는|며|고|면서) .{0,90}?무주택/g),
    ...t.matchAll(/거주 ?요건 ([가-힣 ·ㆍ,]{2,40}?) 거주자/g)].map((m) => areaOf(m[1])).filter(Boolean), one = [...new Set(got)];
  if (one.length !== 1) return null;
  const l = one[0].split('·'), r = x && regionOf(x), here = !x || one[0] === '전국' || l.includes(r) || (one[0] === '수도권' && ['서울', '인천', '경기'].includes(r)) || l.some((s) => /[시군]$/.test(s) && x.address.includes(s.slice(0, -1)));
  return here ? one[0] : null;
}

const read = async (f) => JSON.parse(await readFile(f, 'utf8'));
// 실거래: 단지 이름이 글자까지 같고 전용면적이 똑같은 거래만(0.06㎡까지 받으면 다른 주택형이 섞인다). 해제와 직거래는 뺀다. 분양가는 그 무순위 공고의 그 주택형 금액
async function gapsOf(cfg, by, dir) {
  if (!cfg?.rows?.length) return [];
  const files = await readdir(dir).catch(() => []);
  const all = await Promise.all(cfg.rows.map(async ({ no, ty, sgg, apt, kind = 'apt' }) => {
    const x = by.get(no), t = x?.types.find((q) => q.ty === ty), names = [apt].flat();
    if (!t) return { bad: `${no}에 없는 주택형 ${ty}` };
    const months = files.filter((f) => { const m = f.match(/^(apt|silv)_(\d{5})_(\d{6})\.json$/); return m && m[1] === kind && m[2] === sgg && m[3] >= cfg.from && m[3] <= cfg.to; });
    const got = await Promise.all(months.map((f) => read(join(dir, f)))), l = got.flatMap((j) => j.items).filter((d) => names.includes(d.apt) && !d.cancelled && !d.direct && Math.abs(d.ar - t.area) < 0.00005).map((d) => d.amount), mid = median(l);
    return { x, t, price: t.price, mid, n: l.length, diff: mid == null ? null : mid - t.price, sup: t.sup, req: t.req, rate: t.rate, kind, lo: l.length ? Math.min(...l) : null, hi: l.length ? Math.max(...l) : null, at: got.map((j) => j.at).sort().at(-1) || null };
  }));
  return all.sort((a, b) => (b.diff ?? -Infinity) - (a.diff ?? -Infinity));
}

export async function lottoData(recs, today, cfg = {}, dir = join(ROOT, 'data/rtms_cache'), texts = join(ROOT, 'data/notice_text')) {
  const ALL = recs.filter((x) => x.date <= today), by = new Map(ALL.map((x) => [x.no, x])), alias = cfg.alias || {}, asc = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.no < b.no ? -1 : 1);
  const main = new Map(ALL.filter((x) => x.src === 'apt' && !x.presale && by.get(x.repeatOf)?.presale).sort(asc).reverse().map((x) => [x.repeatOf, x])); // 사전청약 → 본청약(가장 이른 것)
  const rootOf = (x) => { let y = x; for (let i = 0; i < 20; i++) { const to = by.get(Object.hasOwn(alias, y.no) ? alias[y.no] : y.repeatOf); if (!to) break; y = to; } const m = main.get(y.no); return m && m.date < x.date ? m : m === x ? x : y; };
  const root = new Map(ALL.map((x) => [x.no, rootOf(x)])), firstOf = (x) => { const r = root.get(x.no); return r?.src === 'apt' ? r : null; };
  const over = (x) => { const r = receiptOf(x); return !!r && r.end < today; }, plain = ALL.filter((x) => x.src === 'remndr' && x.secd === '무순위' && x.special === '일반'), base = plain.filter((x) => x.first?.sup && over(x));
  const from = `${+today.slice(0, 4) - 1}${today.slice(4)}`, year = base.filter((x) => x.date >= from);
  const stat = (list) => ({ list, n: list.length, mid: median(list.map((x) => x.first.rate)), under: list.filter((x) => x.first.rate < 1).length }), hot = (list) => list.filter((x) => x.first.rate >= 100).length;
  const pickIn = (l, k, what) => { const v = l.find((x) => (x.key ?? x.name) === k); if (!v) throw new Error(`${what}에 없는 이름 「${k}」`); return v; };
  const age = (x) => { const f = firstOf(x); return f ? days(f.date, x.date) : null; };
  const bandsOf = (l) => BANDS.map(([name, lo, hi]) => { const b = l.filter((x) => x.first.sup >= lo && x.first.sup <= hi), d = b.map(age).filter((v) => v != null); return { name, lo, hi, ...stat(b), over100: hot(b), days: median(d), known: d.length }; });
  const bands = bandsOf(year), known = year.filter((x) => firstOf(x)), ages = AGES.map(([name, lo, hi]) => { const l = known.filter((x) => age(x) >= lo && age(x) <= hi); return { name, lo, hi, ...stat(l), over100: hot(l), sup: median(l.map((x) => x.first.sup)) }; });
  const regions = Object.entries(Object.groupBy(year, regionOf)).map(([name, l]) => ({ name, ...stat(l) })).sort((a, b) => b.n - a.n || (a.name < b.name ? -1 : 1));
  const periods = PERIODS.map(([key, a, b]) => { const l = base.filter((x) => x.date >= a && x.date <= b), bs = bandsOf(l); return { key, from: a, to: b, ...stat(l), bands: bs, band: (k) => pickIn(bs, k, '세대 구간') }; });

  // 그 단지의 무순위 전부(최초 공고 번호로 묶는다. 최초 공고를 모르면 가장 이른 무순위로)
  const kids = Map.groupBy(plain, (x) => root.get(x.no).no), roundsOf = (no) => (kids.get(no) || []).slice().sort(asc);
  const rounds = (no) => { const x = by.get(no); if (!x) throw new Error(`없는 공고 ${no}`); return roundsOf(root.get(no).no).map((y) => { const f = over(y) && y.first?.sup ? y.first : null; return { no: y.no, date: y.date, sup: f?.sup ?? y.fresh, req: f?.req ?? null, rate: f?.rate ?? null, x: y }; }); };
  const repeats = [...kids.keys()].map((no) => ({ x: by.get(no), rounds: rounds(no) })).map((r) => ({ ...r, n: r.rounds.length })).filter((r) => r.n >= 5 && r.rounds.at(-1).date >= from).sort((a, b) => b.n - a.n || (a.rounds.at(-1).date < b.rounds.at(-1).date ? 1 : -1));

  const conEnd = (x) => { const c = ph(x, 'con'); return c?.end || c?.date || null; };
  const sale = ALL.filter((x) => x.src === 'apt' && x.special === '일반' && !LEFT.test(x.name) && !x.rent && !x.presale && x.first && x.date >= RULE && root.get(x.no) === x && conEnd(x) && days(conEnd(x), today) >= 60).map((x) => ({ x, y: roundsOf(x.no)[0] || null }));
  const backOf = (list) => { const l = list.filter((p) => p.y); return { list, n: list.length, back: l.length, ratio: median(l.map(({ x, y }) => y.fresh / x.fresh)), days: median(l.map(({ x, y }) => days(conEnd(x), y.date))), mid: median(l.filter(({ y }) => y.first?.sup && over(y)).map(({ y }) => y.first.rate)) }; };
  const between = (lo, hi) => sale.filter(({ x }) => x.first.rate >= lo && x.first.rate < hi), rows = BACK.map(([name, lo, hi]) => ({ name, lo, hi, ...backOf(between(lo, hi)) })), whole = backOf(sale);
  const back = { rows, row: (k) => pickIn(rows, k, '1순위 경쟁률 구간'), n: whole.n, back: whole.back, region: (k) => backOf(sale.filter(({ x }) => regionOf(x) === k)), range: (lo, hi = Infinity) => backOf(between(lo, hi)) };

  const start = (x) => receiptOf(x).start, conned = year.filter((x) => ph(x, 'con')), wonned = year.filter((x) => ph(x, 'win')), opens = year.map((x) => days(x.date, start(x))), dows = Array(7).fill(0);
  for (const x of year) dows[new Date(`${x.date}T00:00:00Z`).getUTCDay()]++;
  const pace = { n: year.length, open: median(opens), openMin: opens.length ? Math.min(...opens) : null, openMax: opens.length ? Math.max(...opens) : null, one: year.filter((x) => start(x) === receiptOf(x).end).length, win: median(wonned.map((x) => days(start(x), ph(x, 'win').date))), con: median(conned.filter((x) => ph(x, 'win')).map((x) => days(ph(x, 'win').date, ph(x, 'con').date))), all: median(conned.map((x) => days(x.date, ph(x, 'con').date))), dow: year.length ? `${'일월화수목금토'[dows.indexOf(Math.max(...dows))]}요일` : '' };

  const cmp = plain.filter((x) => x.date >= from && firstOf(x)).flatMap((y) => y.types.map((t) => ({ y, t, was: firstOf(y).types.find((q) => q.ty === t.ty)?.price })).filter((c) => c.t.price && c.was)), up = cmp.filter((c) => c.t.price > c.was);
  const price = { n: cmp.length, same: cmp.filter((c) => c.t.price === c.was).length, lower: cmp.filter((c) => c.t.price < c.was).length, higher: up.length, up };
  const again = ALL.filter((x) => x.src === 'remndr' && x.secd === '불법행위 재공급' && x.date >= from), gapAll = await gapsOf(cfg.gap, by, dir);
  // 받아 둔 공고문 글자가 있는 1년 안의 무순위·재공급만 읽는다(여기서 내려받지 않는다)
  const saved = new Set(await readdir(texts).catch(() => [])), whos = new Map(await Promise.all(ALL.filter((x) => x.src === 'remndr' && x.date >= from && saved.has(`${x.no}.json`)).map(async (x) => [x.no, whoOf((await read(join(texts, `${x.no}.json`)).catch(() => ({}))).pages?.join(' '), x)])));
  return {
    today, from, year, n: year.length, units: sum(year, (x) => x.first.sup), req: sum(year, (x) => x.first.req), under: year.filter((x) => x.first.rate < 1).length, top: year.length ? year.reduce((a, x) => (x.first.rate > a.first.rate ? x : a)) : null, over: (k) => year.filter((x) => x.first.rate >= k).length,
    bands, band: (k) => pickIn(bands, k, '세대 구간'), ages, age: (k) => pickIn(ages, k, '지난 날 구간'), aged: known.length, regions, region: (k) => pickIn(regions, k, '시·도'), periods, period: (k) => pickIn(periods, k, '시기'),
    back, firstOf, rounds, repeats, pace, price, resupply: { list: again, n: again.length, units: sum(again, (x) => x.fresh) }, gap: gapAll.filter((g) => !g.bad && g.price && g.n >= 5), gapAll, who: (no) => whos.get(no) ?? null, whos, orphans: plain.filter((x) => x.date >= from && !firstOf(x)), alias, by,
  };
}

/* ---------- 점검 ---------- */
async function selfCheck() {
  const assert = (await import('node:assert/strict')).default, { mkdtemp, rm, writeFile } = await import('node:fs/promises'), { tmpdir } = await import('node:os');
  assert.deepEqual([median([3, 1, 2]), median([4, 1, 2, 3]), median([])], [2, 2.5, null]);
  assert.deepEqual([['광주광역시 남구', '광주'], ['경기도 광주시 쌍령동', '경기'], ['행정중심복합도시 3-3생활권', '세종'], ['전라북도 익산시', '전북'], ['전북특별자치도 군산시', '전북'], ['용현ㆍ학익 1블록', '인천', '인천'], ['유천동', '경기·인천', '경기,인천'], ['전남광주통합특별시 광산구 하산동', '광주', '광주'], ['전남광주통합특별시 나주시', '전남', '전남']].map(([address, , region]) => regionOf({ address, region })), ['광주', '경기', '세종', '전북', '전북', '인천', '경기·인천', '광주', '전남']);
  const at = (address, region = '', date = '2026-12-01') => ({ address, region, date });
  assert.deepEqual([at('경기도 화성특례시 동탄구 반송동'), at('서울특별시 영등포구 문래동3가'), at('부산광역시 동구 초량3동'), at('인천광역시 검단지구 공동주택용지'), at('인천 검단신도시 AB13블록 (인천광역시 검단구 이음4로 101)'), at('경기도 광주시 광주대로'), at('전남광주통합특별시 광산구 하산동', '광주'), at('김포 풍무역세권 B4블록 (경기도 김포시 사우동)', '경기'), at('세종특별자치시 반곡1길 9'), at('안양동 190-6', '경기,서울')].map(placeOf), ['경기 화성시', '서울 영등포구', '부산 동구', '인천', '인천 검단구', '경기 광주시', '광주 광산구', '경기 김포시', '세종', '']);
  assert.deepEqual([at('서울특별시 중구 황학동'), at('경기도 과천시 갈현동'), at('경기도 화성특례시 동탄구 반송동'), at('경기도 화성시 만세구 향남읍'), at('경기도 화성시 신동 동탄2택지개발지구'), at('경기도 성남시 판교대장지구'), at('경기도 안양시 만안구 석수2동'), at('경기도 용인시 기흥구 마북동', '', '2026-06-30'), at('경기도 평택시 고덕'), at('부산광역시 동구'), at('서울특별시 중구', '', '2025-01-01')].map(regulated), [true, true, true, false, null, true, false, false, false, false, null]);
  const say = (w) => `본 주택은 무순위(사후) 입주자모집공고일 현재 ${w} 무주택세대구성원을 대상으로 공급합니다.`, B = at('부산광역시 동구 초량3동'), G = at('경기도 평택시 지제동삭3로');
  assert.deepEqual([whoOf(say('전국에 거주하는')), whoOf(say('수도권에 거주하는'), G), whoOf(say('수도권(경기도, 인천광역시, 서울특별시)에 거주하는'), G), whoOf(say('서울특별시, 경기도 및 인천광역시에 거주하는'), G), whoOf(say('부산광역시·울산광역시·경상남도에 거주하는'), B), whoOf(say('부산광역시, 울산광역시 및 경상남도에 거주하는') + say('부산광역시, 울산광역시, 경상남도에 거주하는'), B)], ['전국', '수도권', '수도권', '수도권', '부산·울산·경남', '부산·울산·경남']);
  assert.deepEqual([whoOf('입주자모집공고일 (2026.12.23.) 현재 해당 주택건설지역인 평택시에 거주(주민등록표등본 기준)하는 무주택세대주', G), whoOf('거주요건 경기도 평택시 거주자 분양가상한제 미적용', G), whoOf(say('경기도에 거주하는'), G), whoOf(say('광주광역시에 거주하는')), whoOf(say('경기도 광주시에 거주하는'))], ['평택시', '평택시', '경기', '광주', '광주시']);
  assert.deepEqual([whoOf('무순위사후입주자모집공고일 현재 수도권경기도 ( ) ( ▌ ·서울인천 · 에 거주하는 무주택세대구성원', G), whoOf('공고일 현재 수도권경기도 ( ) ( ·부산인천 · 에 거주하는 무주택세대구성원', G)], ['수도권', null]);
  // 말이 서로 다르거나, 단지가 없는 곳이거나, 거주 기간이 붙거나, 글자가 없으면 null
  assert.deepEqual([whoOf(say('전국에 거주하는') + say('경기도에 거주하는'), G), whoOf(say('서울특별시에 거주하는'), B), whoOf(say('평택시에 2년 이상 거주하는'), G), whoOf('공고일 현재 해외에 거주하는 무주택자', G), whoOf('', G), whoOf(null)], [null, null, null, null, null, null]);
  // 만든 공고로: 잇기(되풀이·alias·사전청약), 구간의 경계, 접수 전, 조합원 취소분, 재공고
  const T = (ty, price, sup, req) => ({ ty, area: parseFloat(ty), price, sup, req, rate: sup ? req / sup : null });
  const R = (no, src, date, sup, req, x = {}) => ({ no, src, date, name: no, address: '서울특별시 가구', region: '서울', secd: src === 'apt' ? 'APT' : '무순위', special: '일반', rent: false, presale: false, repeatOf: null, fresh: sup, units: sup, types: [T('084.0000A', 100, sup, req)], first: req == null ? null : { sup, req, rate: req / sup }, phases: src === 'apt' ? [{ k: 'p1', date }, { k: 'con', date, end: date }] : [{ k: 'gen', date }, { k: 'win', date }, { k: 'con', date }], url: '', ...x });
  const L = [
    R('A1', 'apt', '2026-01-01', 100, 50), R('A2', 'apt', '2026-01-01', 10, 100), R('A3', 'apt', '2026-01-01', 10, 1000), R('A4', 'apt', '2026-11-20', 10, 10), R('A5', 'apt', '2026-02-01', 100, 100, { repeatOf: 'A1' }), R('A6', 'apt', '2026-01-01', 10, 10, { rent: true }),
    R('S1', 'apt', '2024-01-01', 10, null, { presale: true }), R('S2', 'apt', '2025-07-01', 10, 299, { repeatOf: 'S1' }),
    R('R1', 'remndr', '2026-02-01', 51, 51, { repeatOf: 'A1' }), R('R2', 'remndr', '2026-03-01', 50, 49, { repeatOf: 'A1' }), R('R3', 'remndr', '2026-04-01', 11, 22, { repeatOf: 'R2' }), R('R4', 'remndr', '2026-05-01', 10, 30, { repeatOf: 'A1' }), R('R5', 'remndr', '2026-12-20', 3, null, { repeatOf: 'A1', phases: [{ k: 'gen', date: '2026-12-28' }] }),
    R('N1', 'remndr', '2026-06-01', 1, 100), R('N2', 'remndr', '2026-07-01', 4, 4, { repeatOf: 'S1', types: [T('084.0000A', 120, 4, 4)] }), R('M1', 'remndr', '2026-07-01', 4, 0, { special: '조합원 취소분' }), R('B1', 'remndr', '2026-07-01', 2, null, { secd: '불법행위 재공급' }), R('O1', 'remndr', '2025-12-26', 2, 2), R('F1', 'remndr', '2026-12-28', 2, 2)];
  const tmp = await mkdtemp(join(tmpdir(), 'lotto-'));
  try {
    const deal = (apt, amount, x = {}) => ({ apt, ar: 84, amount, cancelled: false, direct: false, ...x });
    await writeFile(join(tmp, 'R4.json'), JSON.stringify({ pages: ['공고일 현재', '전국에 거주하는 무주택세대구성원'] }));
    await writeFile(join(tmp, 'apt_11110_202601.json'), JSON.stringify({ at: 'x', items: [...[100, 110, 120, 130, 140].map((v) => deal('가', v)), deal('가', 9e5, { direct: true }), deal('가', 9e5, { cancelled: true }), deal('가', 9e5, { ar: 84.05 }), deal('가나', 9e5)] })); await writeFile(join(tmp, 'apt_11110_202512.json'), JSON.stringify({ at: 'x', items: [deal('가', 1)] })); await writeFile(join(tmp, 'silv_11110_202601.json'), JSON.stringify({ at: 'x', items: [deal('가', 1)] }));
    const row = { no: 'R4', ty: '084.0000A', sgg: '11110', apt: ['가'], kind: 'apt' }, Z = await lottoData(L, '2026-12-27', { alias: { N1: 'A3' }, gap: { from: '202601', to: '202612', rows: [row, { ...row, apt: ['가나'] }, { ...row, ty: '1' }] } }, tmp, tmp);
    assert.deepEqual([Z.from, Z.n, Z.units, Z.req, Z.under, Z.top.no, Z.over(100), Z.over(1)], ['2025-12-27', 6, 127, 256, 1, 'N1', 1, 5]);
    assert.deepEqual([Z.bands.map((b) => b.n), Z.band('11~50세대').under, Z.band('4~10세대').mid, Z.band('1세대').over100, Z.band('2~3세대').mid], [[1, 0, 2, 2, 1], 1, 2, 1, null]); assert.throws(() => Z.band('없음'), /없는 이름/);
    assert.deepEqual([Z.band('1세대').days, Z.band('1세대').known, Z.aged, Z.ages.map((a) => a.n), Z.age('6개월 안').sup, Z.age('2년 넘음').mid], [151, 1, 6, [5, 1, 0], 11, null]);
    assert.deepEqual([Z.who('R4'), Z.who('R3'), Z.who('없음')], ['전국', null, null]);
    assert.deepEqual([Z.firstOf(Z.by.get('R3')).no, Z.firstOf(Z.by.get('N2')).no, Z.firstOf(Z.by.get('N1')).no], ['A1', 'S2', 'A3']);
    assert.deepEqual([Z.rounds('A1').map((r) => [r.no, r.sup, r.rate]), Z.rounds('R3').length, Z.repeats.map((r) => [r.x.no, r.n])], [[['R1', 51, 1], ['R2', 50, 0.98], ['R3', 11, 2], ['R4', 10, 3], ['R5', 3, null]], 5, [['A1', 5]]]); assert.throws(() => Z.rounds('없음'), /없는 공고/);
    // 재공고(A5)·임대(A6)·계약이 끝난 지 60일이 안 된 곳(A4)·사전청약(S1)은 세지 않고, 본청약(S2)은 센다
    assert.deepEqual([Z.back.n, Z.back.back, Z.back.rows.map((r) => [r.n, r.back]), Z.back.row('미달').ratio, Z.back.row('미달').days, Z.back.region('서울').n, Z.back.range(10, 30).list.map((p) => [p.x.no, p.y?.no ?? null])], [4, 3, [[1, 1], [0, 0], [0, 0], [2, 1], [0, 0], [1, 1]], 0.51, 31, 4, [['A2', null], ['S2', 'N2']]]);
    assert.deepEqual([Z.price.n, Z.price.same, Z.price.lower, Z.price.higher, Z.resupply.n, Z.resupply.units], [7, 6, 0, 1, 1, 2]);
    assert.deepEqual([Z.gap.map((g) => [g.mid, g.n, g.diff, g.rate]), Z.gapAll.filter((g) => !g.bad && g.n < 5).length, Z.gapAll.filter((g) => g.bad).length], [[[120, 5, 20, 3]], 1, 1]);
    assert.equal((await lottoData(L, '2026-12-27', { alias: { R1: null, R2: null } }, tmp)).back.row('미달').back, 1); // R4가 남아 있다
    // 빈 자료: 던지지 않고 0과 null
    const none = await lottoData([], '2026-12-27', {}, tmp); assert.deepEqual([none.n, none.top, none.band('1세대').mid, none.back.n, none.repeats, none.pace.dow, none.gap], [0, null, null, 0, [], '', []]);
  } finally { await rm(tmp, { recursive: true }); }
  // 진짜 자료: 구간·시·도·시기는 바탕을 빠짐없이 한 번씩 나눈다. alias의 번호가 모두 있고 주택형이 하나는 겹친다
  const all = records(await load()), cfg = await read(join(ROOT, 'zip/hubs/lotto.json')).catch(() => ({})), Z = await lottoData(all, '2026-12-27', cfg), one = (l) => sum(l, (x) => x.n);
  assert.deepEqual([one(Z.bands), one(Z.regions), sum(Z.bands, (b) => b.under), one(Z.ages), one(Z.back.rows)], [Z.n, Z.n, Z.under, Z.aged, Z.back.n]);
  assert.ok(Z.periods.every((p) => one(p.bands) === p.n) && Z.periods.at(-1).list.length >= Z.n && Z.repeats.every((r) => new Set(r.rounds.map((y) => y.no)).size === r.n) && new Set(Z.repeats.map((r) => r.x.no)).size === Z.repeats.length);
  for (const [no, to] of Object.entries(cfg.alias || {})) { const x = Z.by.get(no), y = Z.by.get(to); assert.ok(x && (to === null || (y && y.date < x.date)), `alias ${no}`); if (to) assert.ok(x.types.some((t) => y.types.some((q) => q.ty === t.ty)), `alias ${no}: 겹치는 주택형이 없음`); }
  console.log(`lotto 점검 통과 (1년 ${Z.n}건, 1순위 결과 뒤 ${Z.back.n}곳, 되풀이 ${Z.repeats.length}곳, 실거래 ${Z.gap.length}줄)`);
}
async function show(today) {
  const Z = await lottoData(records(await load()), today, await read(join(ROOT, 'zip/hubs/lotto.json')).catch(() => ({}))), f = (v) => (v == null ? '-' : +v.toFixed(2));
  console.log(`1년 ${Z.from}~ ${Z.n}건 ${Z.units}세대 신청 ${Z.req} 미달 ${Z.under} 100대 1 이상 ${Z.over(100)} 1위 ${Z.top?.name} ${f(Z.top?.first.rate)}`);
  for (const b of Z.bands) console.log(b.name, b.n, '중앙', f(b.mid), '미달', b.under, '100이상', b.over100, '지난 날', f(b.days), '/', b.known);
  console.log('최초 공고를 앎', Z.aged); for (const a of Z.ages) console.log(a.name, a.n, '중앙', f(a.mid), '미달', a.under, '100이상', a.over100, '세대 중앙', a.sup);
  console.log('시·도', Z.regions.map((r) => `${r.name} ${r.n}/${f(r.mid)}/${r.under}`).join(' · '));
  for (const p of Z.periods) console.log(p.key, p.from, p.n, f(p.mid), p.under, '|', p.bands.map((b) => `${b.name} ${b.n}/${f(b.mid)}/${b.under}`).join(' · '));
  for (const r of [...Z.back.rows, { name: '서울', ...Z.back.region('서울') }, { name: '1~30', ...Z.back.range(1, 30) }, { name: '30~', ...Z.back.range(30) }, { name: '모두', ...Z.back.range(0) }]) console.log('back', r.name, r.n, r.back, f(r.ratio), f(r.days), f(r.mid));
  console.log('되풀이', Z.repeats.length); for (const r of Z.repeats) console.log('  ', r.x.no, r.x.src, r.x.date, r.x.name, r.n, r.rounds.map((y) => y.sup).join('>'), r.rounds.at(-1).date, f(r.rounds.at(-1).rate));
  console.log('pace', JSON.stringify(Z.pace)); console.log('price', Z.price.n, Z.price.same, Z.price.lower, Z.price.higher); console.log('재공급', Z.resupply.n, Z.resupply.units, '| 최초 공고 모름', Z.orphans.map((x) => `${x.no} ${x.name}`).join(' / '));
  console.log('신청 거주지', [...Z.whos].map(([no, w]) => `${no} ${w ?? '모름'}`).join(' · '));
  for (const g of Z.gapAll) console.log('gap', g.bad || `${g.x.no} ${g.x.name} ${g.t.ty} ${g.price} → ${g.mid} (${g.n}건 ${g.lo}~${g.hi}) ${g.diff} 경쟁률 ${f(g.rate)} ${g.sup}세대`);
}
if (process.argv[1]?.endsWith('lotto.mjs')) await (process.argv.includes('--check') ? selfCheck() : show(process.argv.includes('--date') ? process.argv[process.argv.indexOf('--date') + 1] : new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10)));
