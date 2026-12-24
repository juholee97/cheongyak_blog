// 당첨 가점 집계(부양가족 기준 개정 글의 근거 숫자, 문서 docs/policy/score-stats.md): 부양가족 1명 = 5점이 당첨 점수 안에서 얼마나 큰 차이인가
// node posts/score_stats.mjs           집계 표(문서에 붙이는 마크다운)
// node posts/score_stats.mjs --check   계산 방법 점검(만든 줄) + 받은 자료 대조(점수 꼴·scoreOf·따로 받은 zip_results.json·표 합계)
//
// 세는 방법(2026-12-25)
// - 자료는 data/applyhome/score.json(zip/apply_data.mjs가 받은 것, 읽기만). 한 줄 = 주택형 × 거주지역(해당지역·기타경기·기타지역), 값은 최저·평균·최고. 당첨자 수와 당첨자별 점수는 없다
// - 「-」(가점으로 가른 적 없음)와 「0/0/0」(그 지역 줄에 가점 당첨자 없음)은 세지 않는다
// - 차이 5점 미만: 그 점수에서 5점을 빼면 최저보다 낮다. 딱 5점: 최저와 같아진다(동점). 5점 이하 = 둘을 더한 것
// - 세 값이 같은 줄(당첨자가 1명이거나 모두 같은 점수 — 자료로는 구별 못 함)은 차이가 늘 0이라, 뺀 비율을 따로 센다
// - 공고 지역·규제지역·빼는 공고(skipOf)는 posts/sp_stats.mjs와 같다
import { readFile } from 'node:fs/promises';
import { load, records, scoreOf } from '../zip/apply_data.mjs';
import { typeOf, GROUPS } from './sp_stats.mjs';

const STEP = 5; // 부양가족 1명의 점수(docs/policy/points.md 1-3)
const SUP = [['5세대 이하', (n) => n <= 5], ['6~20세대', (n) => n > 5 && n <= 20], ['21~50세대', (n) => n > 20 && n <= 50], ['51세대 이상', (n) => n > 50]];
const SKIPS = ['임대', '조합원 취소분', '일부만 다시 모집'], YEARS = ['2026', '2025'];

export const scored = (r) => Number(r.LWET_SCORE) > 0; // 「-」는 NaN, 「0」은 0이라 둘 다 빠진다
// 점수 한 줄 + 공고 기록 → 가점 경쟁 하나. sup: 그 주택형의 실제 일반공급 세대수(거주지역을 나누지 않은 값, 추첨 몫 포함)
export function lineOf(row, rec, d, first) {
  const { kinds, ...t } = typeOf(row, rec, d, first); // kinds는 특별공급 칸이라 버린다
  return { ...t, area: row.RESIDE_SENM, low: Number(row.LWET_SCORE), avg: Number(row.AVRG_SCORE), top: Number(row.TOP_SCORE), sup: rec.types.find((x) => x.ty === row.HOUSE_TY.trim())?.sup ?? null };
}
export const mid = (l) => { const s = [...l].sort((a, b) => a - b), h = s.length >> 1; return s.length ? (s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2) : null; };
export const spread = (l) => l.filter((t) => t.low !== t.top); // 세 값이 같은 줄을 뺀 것
export function stat(l) {
  const n = (f) => l.filter(f).length;
  return { ann: new Set(l.map((t) => t.no)).size, types: new Set(l.map((t) => `${t.no}|${t.ty}`)).size, lines: l.length, same: l.length - spread(l).length,
    low: mid(l.map((t) => t.low)), avg: mid(l.map((t) => t.avg)), gap: mid(l.map((t) => t.avg - t.low)),
    // 뺄셈 대신 최저 + 5(정수)와 견준다: 소수 뺄셈 오차로 딱 5점이 어긋나지 않게
    avgLt: n((t) => t.avg < t.low + STEP), avgEq: n((t) => t.avg === t.low + STEP), topLt: n((t) => t.top < t.low + STEP), topEq: n((t) => t.top === t.low + STEP) };
}
// 공고마다 「평균 − 최저 5점 미만」 줄의 비율을 내어 평균한 값(주택형이 많은 공고에 쏠리지 않게)
export function byAnn(l) {
  const m = new Map();
  for (const t of l) m.set(t.no, [...(m.get(t.no) || []), t]);
  return { n: m.size, rate: m.size ? [...m.values()].reduce((a, v) => a + stat(v).avgLt / v.length, 0) / m.size : null };
}

async function data() {
  const raw = await load(), recs = new Map(records(raw).map((r) => [r.no, r])), det = new Map(raw.detail.map((d) => [d.PBLANC_NO, d]));
  const today = new Date(Date.parse(raw.at) + 9 * 3600e3).toISOString().slice(0, 10);
  const all = raw.score.flatMap((r) => { const rec = recs.get(r.PBLANC_NO); return rec.date >= '2025' ? [{ ...lineOf(r, rec, det.get(r.PBLANC_NO), recs.get(rec.repeatOf)), ok: scored(r) }] : []; });
  return { raw, recs, det, today, all, lines: all.filter((t) => t.ok) };
}

const num = (n) => n.toLocaleString('en-US'), one = (x) => (x == null ? '-' : (Math.round(x * 10 + 1e-9) / 10).toFixed(1)), pct = (a, b) => (b ? `${one((a / b) * 100)}% (${num(a)}/${num(b)})` : '-');
const table = (head, rows) => [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n');
const split = (l, fmt) => [fmt('전체', l), ...['region', 'reg'].flatMap((f) => GROUPS[f].map((g) => fmt(g, l.filter((t) => t[f] === g))))];
const HEAD = ['구분', '공고', '주택형', '줄', '최저 가점의 가운데 값', '평균 가점의 가운데 값', '평균 − 최저의 가운데 값', '세 값이 같은 줄'];
const row = (name, l) => { const s = stat(l); return [name, num(s.ann), num(s.types), num(s.lines), one(s.low), one(s.avg), one(s.gap), pct(s.same, s.lines)]; };
const GAP = ['구분', '줄', '평균 − 최저 5점 미만', '평균 − 최저 5점 이하', '최고 − 최저 5점 미만', '최고 − 최저 5점 이하'];
const gap = (name, l) => { const s = stat(l), p = (n) => pct(n, s.lines); return [name, num(s.lines), p(s.avgLt), p(s.avgLt + s.avgEq), p(s.topLt), p(s.topLt + s.topEq)]; };

function report({ det, recs, today, all, lines }) {
  const out = [], p = (...x) => out.push(...x, ''), cnt = (l) => `공고 ${stat(l).ann}곳·주택형 ${num(stat(l).types)}개`;
  p(`집계 기준일 ${today}`);
  p('### 범위', table(['연도', '공고일', '점수 자료가 있는 민영 공고', '가점 당첨자가 있는 것', '줄', '당첨자 발표 전이라 자료가 없는 공고'], YEARS.map((y) => {
    const f = (t) => !t.skip && t.year === y, a = all.filter((t) => f(t) && t.kind === '민영'), l = lines.filter(f), ds = l.map((t) => t.date).sort();
    return [`${y}년`, `${ds[0]} ~ ${ds.at(-1)}`, cnt(a), cnt(l), num(l.length), `${[...det.values()].filter((d) => recs.get(d.PBLANC_NO).date.startsWith(y) && d.PRZWNER_PRESNATN_DE >= today && !all.some((t) => t.no === d.PBLANC_NO)).length}곳`];
  })));
  p('### 뺀 공고(가점 당첨자가 있는 것만)', table(['연도', '이유', '공고', '줄', '최저 가점의 가운데 값', '평균 − 최저 5점 미만(세 값이 같은 줄 뺌)'], YEARS.flatMap((y) => SKIPS.map((w) => { const l = lines.filter((t) => t.skip === w && t.year === y), s = stat(l), d = stat(spread(l)); return [y, w, `${s.ann}곳`, num(s.lines), one(s.low), pct(d.avgLt, d.lines)]; }))));
  p('일부만 다시 모집: ' + [...new Set(lines.filter((t) => t.skip === '일부만 다시 모집').map((t) => `${t.name}(${t.date})`))].join(', '));
  for (const y of YEARS) {
    const l = lines.filter((t) => !t.skip && t.year === y), d = spread(l), a = byAnn(d);
    p(`### A. 당첨 가점 ${y}년`, table(HEAD, split(l, row)));
    p(`### B. 5점의 크기 ${y}년 — 세 값이 같은 줄을 뺀 것`, table(GAP, split(d, gap)));
    p(`공고마다 비율을 내어 평균하면 「평균 − 최저 5점 미만」은 ${one(a.rate * 100)}%(공고 ${a.n}곳).`);
    p(`### B-2. 5점의 크기 ${y}년 — 모든 줄`, table(GAP, split(l, gap)));
    p(`### C. 일반공급 세대수별 ${y}년 — 세 값이 같은 줄을 뺀 것`, table([...GAP, '서울만: 평균 − 최저 5점 미만', '서울 밖: 평균 − 최저 5점 미만'], SUP.map(([n, f]) => { const v = d.filter((t) => f(t.sup)), side = (seoul) => { const q = stat(v.filter((t) => (t.region === '서울') === seoul)); return pct(q.avgLt, q.lines); }; return [...gap(n, v), side(true), side(false)]; })));
    p(`세 값이 같은 줄 ${num(l.length - d.length)}개의 일반공급 세대수: ${SUP.map(([n, f]) => `${n} ${l.filter((t) => t.low === t.top && f(t.sup)).length}줄`).join(', ')}`);
  }
  console.log(out.join('\n').trimEnd());
}

async function check() {
  const assert = (await import('node:assert/strict')).default;
  // 만든 줄
  const T = (no, ty, low, avg, top) => ({ no, ty, low, avg, top });
  const l = [T('가', 'A', 60, 64.99, 70), T('가', 'A', 60, 65, 65), T('가', 'B', 60, 65.01, 74), T('나', 'A', 50, 50, 50), T('나', 'B', 40, 42.5, 44)], s = stat(l);
  assert.deepEqual([s.ann, s.types, s.lines, s.same, s.avgLt, s.avgEq, s.topLt, s.topEq], [2, 4, 5, 1, 3, 1, 2, 1]); // 64.99는 미만, 65는 딱 5점, 65.01은 아님
  assert.deepEqual([s.low, s.avg, mid([1, 4]), mid([]), spread(l).length], [60, 64.99, 2.5, null, 4]);
  assert.equal(byAnn(l).rate, (1 / 3 + 1) / 2);
  const S = (a, b, c) => ({ PBLANC_NO: '1', HOUSE_TY: '084.9000A', RESIDE_SENM: '해당지역', LWET_SCORE: a, AVRG_SCORE: b, TOP_SCORE: c });
  assert.deepEqual([S('-', '-', '-'), S('0', '0', '0'), S('44', '44', '44')].map(scored), [false, false, true]);
  const x = lineOf(S('41', '50.5', '60'), { no: '1', name: '가', date: '2026-07-01', kind: '민영', region: '세종', units: 10, special: '일반', types: [{ ty: '084.9000A', sup: 7 }] }, { SPECLT_RDN_EARTH_AT: 'Y' }, { units: 100 });
  assert.deepEqual([x.low, x.avg, x.top, x.sup, x.region, x.reg, x.year, x.skip, 'kinds' in x], [41, 50.5, 60, 7, '그 밖 광역시·세종', '규제지역', '2026', '일부만 다시 모집', false]);
  // 받은 자료
  const file = JSON.parse(await readFile(new URL('../data/applyhome/score.json', import.meta.url), 'utf8')), { raw, recs, lines } = await data();
  assert.deepEqual([raw.score.length, new Set(raw.score.map((r) => `${r.PBLANC_NO}|${r.HOUSE_TY}|${r.RESIDE_SECD}`)).size], [file.total, file.total]);
  const v3 = (r) => [r.LWET_SCORE, r.AVRG_SCORE, r.TOP_SCORE];
  for (const r of raw.score) { const [a, b, c] = v3(r).map(Number); assert.ok(v3(r).every((v) => v === '-') || (a === 0 && b === 0 && c === 0) || (a > 0 && a <= b && b <= c && c <= 84 && Number.isInteger(a) && Number.isInteger(c)), JSON.stringify(r)); }
  console.log(`점수 꼴: ${num(raw.score.length)}줄 모두 「-」 셋, 0 셋, 최저 ≤ 평균 ≤ 최고 ≤ 84 가운데 하나. 겹친 줄 없음`);
  assert.ok(lines.every((t) => t.kind === '민영' && t.sup > 0));
  // 앞 지역에서 다 뽑아 「-」인 줄은 있어도 신청이 공급보다 적은 줄(△)은 없다 → 최저 가점이 「다 받아 준 줄」의 최저는 아니다
  const rate = new Map(raw.cmpet.filter((r) => Number(r.SUBSCRPT_RANK_CODE) === 1).map((r) => [`${r.PBLANC_NO}|${r.HOUSE_TY}|${r.RESIDE_SENM}`, r.CMPET_RATE])), rates = lines.map((t) => rate.get(`${t.no}|${t.ty}|${t.area}`));
  assert.ok(rates.every((r) => r === '-' || Number(r) > 1));
  console.log(`1순위 경쟁률: 가점 당첨자가 있는 ${num(lines.length)}줄 가운데 1대 1 초과 ${num(rates.filter((r) => r !== '-').length)}줄, 「-」 ${rates.filter((r) => r === '-').length}줄, 미달 0줄`);
  const by = new Map();
  for (const t of lines) by.set(t.no, [...(by.get(t.no) || []), t]);
  for (const [no, r] of recs) if (r.src === 'apt' && r.date >= '2025') { const b = by.get(no); assert.deepEqual(r.score && [r.score.low, r.score.top], b ? [Math.min(...b.map((t) => t.low)), Math.max(...b.map((t) => t.top))] : null, no); }
  console.log(`공고별 최저·최고: apply_data.mjs의 scoreOf와 ${by.size}곳 모두 같음`);
  // 다른 때 따로 받은 청약 결과(data/zip_results.json)
  const res = JSON.parse(await readFile(new URL('../data/zip_results.json', import.meta.url), 'utf8')), key = (r) => `${r.HOUSE_TY.trim()}|${r.RESIDE_SENM}`;
  let same = 0; const diff = [];
  for (const [no, o] of Object.entries(res)) for (const r of (o.score || []).filter(scored)) { const m = raw.score.find((q) => q.PBLANC_NO === no && key(q) === key(r)); if (m && v3(m).join() === v3(r).map(String).join()) same++; else diff.push(`${no} ${key(r)}`); }
  console.log(`zip_results.json 점수 줄: 같음 ${same}, 다름 ${diff.length}${diff.length ? ` (${diff.slice(0, 5).join(', ')})` : ''}`);
  assert.equal(diff.length, 0);
  for (const y of YEARS) for (const f of [(q) => q, spread]) {
    const u = f(lines.filter((t) => !t.skip && t.year === y)), all = stat(u);
    for (const c of ['ann', 'types', 'lines', 'same', 'avgLt', 'avgEq', 'topLt', 'topEq']) {
      for (const g of ['region', 'reg']) assert.equal(GROUPS[g].reduce((a, n) => a + stat(u.filter((t) => t[g] === n))[c], 0), all[c], `${y} ${g} ${c}: 구분별 합이 전체와 다름`);
      if (c !== 'ann') assert.equal(SUP.reduce((a, [, h]) => a + stat(u.filter((t) => h(t.sup)))[c], 0), all[c], `${y} 세대수 ${c}`);
    }
  }
  console.log('score_stats 점검 통과');
}

if (process.argv[1]?.endsWith('score_stats.mjs')) await (process.argv.includes('--check') ? check() : data().then(report));
