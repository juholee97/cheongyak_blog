// 전국 청약 결과 페이지(/results/)와, 첫 화면(zip/front.mjs)·지역 페이지(zip/hub.mjs)가 함께 쓰는 계산 — 숫자는 모두 청약홈 자료(zip/apply_data.mjs)에서 계산한다. 손으로 적은 숫자는 없다.
// node zip/home.mjs --preview results   preview/rebuild_20261224/results.html (--date YYYY-MM-DD: 그날 기준)
// node zip/home.mjs --shot results      미리보기를 390·768·1024·1400 폭으로 찍고 가로 넘침을 잰다(휴대폰 첫 화면은 results_390_first.png)
// node zip/home.mjs --check             계산·날짜·주소 표시(#r-)·크기 점검
// 올리는 쪽(zip/front.mjs innerPage)은 buildResults(cx, 사이트 주소, 공개된 지역 페이지)를 부른다. CSS는 zip/inner.css, 틀은 zip/site.mjs INNER_TEMPLATE.
//
// 접수일을 어떻게 쓰나(receiptInfo):
// - 본청약(preFirst: 새로 뽑는 수 < 전체 세대수, 특별공급 날짜 없음)은 자료의 첫 날이 사전청약 당첨자 접수일이다. 공고문에서 확인한 날(zip/hubs/*.json receipt, data/zip_deep/<번호>.json receipt)이
//   있으면 그 날을 쓰고, 없으면 시작일을 적지 않고 「접수 시작일은 공고문 확인」 묶음에 마감일만 적는다.
// - LH 공고처럼 특별공급이 있는데 그 날짜 칸이 비어 있으면 자료의 「1순위」 첫날에 특별공급이 섞여 있을 수 있다 → 1순위라고 부르지 않고 「접수 28~30일」로만 적는다.
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { esc } from '../posts/weekly.mjs';
import { BANNED } from '../posts/check.mjs';
import { won } from './timeline.mjs';
import { resultPosts, loadResults, resultStats } from './deep.mjs';
import { load, record, records, receiptOf } from './apply_data.mjs';
import { rateText, loadPictures, pictureOf, pictureTag } from './hub.mjs';
import { ROOT } from '../tistory/common.mjs';

const OUT = join(ROOT, 'preview/rebuild_20261224'), LIMIT = 112e3; // 워드프레스 본문 한도 116KB 앞에서 멈춘다
const kst = () => new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10);
const n = (v) => v.toLocaleString('ko-KR'), sum = (a, f) => a.reduce((t, x) => t + f(x), 0);
const median = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const addDays = (d, k) => new Date(Date.parse(`${d}T00:00:00Z`) + k * 864e5).toISOString().slice(0, 10);
const md = (d) => `${+d.slice(5, 7)}월 ${+d.slice(8, 10)}일`, dot = (d) => `${+d.slice(0, 4)}.${+d.slice(5, 7)}`, mdDot = (d) => `${+d.slice(5, 7)}.${+d.slice(8, 10)}`;
const dow = (d) => '일월화수목금토'[new Date(`${d}T00:00:00Z`).getUTCDay()], price = (v) => won(Math.round(v)).replace('원', '');

// 첫 화면에 두는 지역. 부천 주소에 인천 계양구 공고가, 수원 이름에 다른 시 공고가 걸리지 않게 시·도까지 본다
export const REGIONS = [
  ['seoul', '서울', '서울', /./], ['incheon', '인천', '인천', /./], ['suwon', '수원·광교', '경기', /수원|광교/], ['hwaseong', '화성·동탄', '경기', /화성/], ['pyeongtaek', '평택', '경기', /평택/],
  ['siheung', '시흥', '경기', /시흥시|시흥장현/], ['bucheon', '부천', '경기', /부천/], ['namyangju', '남양주', '경기', /남양주/], ['sejong', '세종', '세종', /./], ['busan', '부산', '부산', /./],
].map(([key, name, sido, re]) => ({ key, name, sido, re }));
const inRegion = (g, x) => x.region === g.sido && g.re.test(x.address);
const SIDO = ['서울', '인천', '경기', '부산', '대구', '광주', '대전', '울산', '세종', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주'];

// 시·군·구(세종은 동). 주소 첫머리가 개발지구 이름인 공고는 괄호 안의 행정 주소를 읽는다. 못 읽으면 빈 글자
export function districtOf(x) {
  const m = x.address.match(/(?:[가-힣]+(?:특별시|광역시|특별자치시|특별자치도)|[가-힣]+도)\s+([가-힣]+)/);
  return (m?.[1] || '').replace('특례시', '시');
}
const placeOf = (x) => [x.region, districtOf(x)].filter(Boolean).join(' ');
const kindOf = (x) => (x.special !== '일반' ? x.special : x.src === 'remndr' ? x.secd : x.kind === '국민' ? '공공분양' : '민영');

// 표에 쓸 짧은 이름: 괄호와 끝의 「공공분양주택」(유형은 이름 밑에 적는다)을 떼되 블록 번호는 남긴다. 같은 목록에서 이름이 겹치면 원래 이름
const BLOCK = /[A-Z][A-Za-z]{0,2}-?\d+(?:-\d+)?\s*(?=BL|블록)/;
const cut = (s) => { const b = [...s.matchAll(/\(([^)]*)\)/g)].map((m) => m[1].match(BLOCK)?.[0].trim()).find(Boolean), r = s.match(/\(\d+회차\)/)?.[0], t = s.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim().replace(/ 공공분양(주택)?$/, ''); return `${t}${b && !t.includes(b) ? ` ${b}블록` : ''}${r ? ` ${r}` : ''}`; };
export function shortNames(list) {
  const c = new Map();
  for (const x of list) c.set(cut(x.name), (c.get(cut(x.name)) || 0) + 1);
  return new Map(list.map((x) => [x.no, c.get(cut(x.name)) > 1 ? x.name : cut(x.name)]));
}

// 접수 일정. sure=false면 시작일을 말할 수 없다(자료의 날이 사전청약 당첨자 몫인데 확인한 날이 없음)
export function receiptInfo(x, verified = {}) {
  const r = receiptOf(x), v = verified[x.no];
  if (!r) return null;
  if (x.preFirst) {
    if (!v) return { sure: false, start: null, end: r.end, rows: [['접수 마감', r.end, r.end]] };
    const end = v.end || r.end;
    return { sure: true, checked: true, start: v.start, end, rows: v.rows ? v.rows.map(([k, d]) => [k, d, d]) : [['접수', v.start, end]] };
  }
  const NAME = { sp: '특별공급', p1: '1순위', p2: '2순위' }, special = sum(x.types, (t) => t.special) > 0;
  if (x.src === 'remndr' || (special && !x.phases.some((p) => p.k === 'sp'))) return { sure: true, start: r.start, end: r.end, rows: [['접수', r.start, r.end]], merged: x.src !== 'remndr' };
  return { sure: true, start: r.start, end: r.end, rows: x.phases.filter((p) => NAME[p.k]).map((p) => [NAME[p.k], p.date, p.end || p.date]) };
}
// 84㎡ 최고가. 없으면 가장 많이 뽑는 면적의 최고가
export function priceOf(x) {
  if (x.p84) return { m: 84, price: x.p84.price };
  const by = new Map();
  for (const t of x.types.filter((q) => q.price)) { const k = Math.floor(t.area), o = by.get(k) || { m: k, units: 0, price: 0 }; by.set(k, { m: k, units: o.units + t.general + t.special, price: Math.max(o.price, t.price) }); }
  return [...by.values()].sort((a, b) => b.units - a.units || b.price - a.price)[0] || null;
}

// 접수가 안 끝난 공고를 다음에 할 일이 있는 날로 묶는다
export function openList(all, today, verified) {
  return all.filter((x) => !x.rent && !x.presale).map((x) => ({ x, rc: receiptInfo(x, verified) })).filter(({ rc }) => rc && rc.end >= today).map((o) => {
    const rest = o.rc.rows.filter((r) => r[2] >= today);
    return { ...o, rest, next: !o.rc.sure ? null : rest[0][1] < today ? today : rest[0][1] };
  }).sort((a, b) => ((a.next || '9999') + a.rc.end < (b.next || '9999') + b.rc.end ? -1 : (a.next || '9999') + a.rc.end > (b.next || '9999') + b.rc.end ? 1 : b.x.fresh - a.x.fresh));
}
// 결과를 볼 공고: 분양(임대·무순위 아님), 분양가를 견줄 수 있는 일반 유형, 접수가 끝났고 경쟁률 자료가 있는 것
const ended = (x, today) => { const r = receiptOf(x); return !!r && r.end < today; };
export const ratedOf = (all, today) => all.filter((x) => x.src === 'apt' && !x.rent && !x.presale && x.special === '일반' && x.first && ended(x, today));

const link = (u, t) => (u ? `<a href="${esc(u)}">${t}</a>` : t);

/* ---------- 첫 화면이 쓰는 계산 ---------- */
// 「28일」, 묶음의 달과 다르면 「1월 4일」, 이어지면 「28~29일」
const dayText = (a, b, month) => { const f = (d, m) => (d.slice(0, 7) === m ? `${+d.slice(8)}일` : md(d)); return a === b ? f(a, month) : a.slice(0, 7) === b.slice(0, 7) ? `${f(a, month).replace(/일$/, '')}~${+b.slice(8)}일` : `${f(a, month)}~${f(b, a.slice(0, 7))}`; };
// latest: 84㎡가 있는 가장 늦은 공고일의 공고 전부(같은 날 여러 블록이 나온다 — 하나만 고르면 우연히 걸린 값이 된다)
export function regionStats(g, all, open, today) {
  const mine = all.filter((x) => inRegion(g, x)), sale = mine.filter((x) => x.src === 'apt' && !x.rent && !x.presale && x.special === '일반');
  const rated = ratedOf(mine, today).slice(0, 5);
  return { open: open.filter(({ x }) => inRegion(g, x)).length, latest: sale.filter((x) => x.p84 && x.date === sale.find((y) => y.p84).date), rated, under: rated.filter((x) => x.under).length };
}
/* ---------- 전국 청약 결과 ---------- */
// 1월에는 그해 결과가 거의 없어 지난해를 그대로 보여 준다
export const yearOf = (today) => +today.slice(0, 4) - (today.slice(5, 7) === '01' ? 1 : 0);
// 남은 세대 합: 같은 단지가 목록 안에서 다시 모집했으면 앞 공고의 남은 세대는 뒤 공고에 다시 나온 것이라 뺀다
export const leftSum = (list) => { const again = new Set(list.map((x) => x.repeatOf).filter(Boolean)); return sum(list.filter((x) => !again.has(x.no)), (x) => x.first.left); };
export function yearStats(list) {
  const under = list.filter((x) => x.under), left = list.filter((x) => x.first.left), p = list.filter((x) => x.p84).map((x) => x.p84.price);
  return { n: list.length, sup: sum(list, (x) => x.first.sup), req: sum(list, (x) => x.first.req), under: under.length, leftN: left.length, left: leftSum(list), mid: list.length ? median(list.map((x) => x.first.rate)) : null, p84: p.length ? median(p) : null, p84n: p.length };
}
// 살아 있는 글이 가리키는 #r-<키>: 지금 페이지에 있는 자리(결과가 있는 글) + 모음 페이지 한 줄을 단 글
export function linkedKeys(posts, res, deeps) {
  return posts.filter((p) => resultStats(p.nos, res) || deeps[p.key]?.resultsLink).map((p) => ({ key: p.key, name: p.name }));
}
const nw = (t) => `<span class="az-nw">${t}</span>`, FEW = 5; // 공고가 다섯 건이 안 되면 비율·중앙값을 적지 않는다
// 지역 이름 → CSS가 쓰는 짧은 열쇠(site.css의 #rs-r-0 … #rs-r-16)
const keyOf = (r) => SIDO.indexOf(r);
// 지역을 골랐을 때의 한 문장(preview/home_20261224/copy.md 3의 지역 문구와 같다)
function regionLine(when, name, list) {
  const u = list.filter((x) => x.under).length, N = list.length;
  if (!N) return `${when} ${name} 분양 공고 가운데 경쟁률이 공개된 곳은 없습니다`;
  if (N === 1) return `${when} ${name} 분양 공고는 1건이었고, 1순위에서 ${u ? '미달되었습니다' : '모집을 채웠습니다'}`;
  if (!u) return `${when} ${name} 분양 공고 ${n(N)}건, 1순위에서 미달된 곳은 없었습니다`;
  if (u === N) return `${when} ${name} 분양 공고 ${n(N)}건, 모두 1순위에서 미달되었습니다`;
  if (N >= 20 && u * 2 >= N) return `${when} ${name} 분양 공고, ${nw(`무려 ${Math.round((u / N) * 100)}%가`)} 1순위에서 미달되었습니다`;
  return `${when} ${name} 분양 공고 ${n(N)}건 가운데 ${nw(`${n(u)}건이`)} 1순위에서 미달되었습니다`;
}
// 공고별 표에 넣는 해: 올해와 지난해(지난해 표는 분양가와 최저 가점을 뺀다). 본문이 한도를 넘으면 지난해 상반기 공고부터, 그래도 넘으면 지난해를 통째로 뺀다(뺀 것은 화면에 적는다)
export function renderResults(cx) {
  let html = '';
  for (const from of ['01', '07', null]) { html = drawResults(cx, from); if (Buffer.byteLength(html) <= LIMIT) break; }
  return html;
}
function drawResults(cx, from) {
  const { all, today, hubs, urls, linked } = cx, year = yearOf(today), rated = ratedOf(all, today), of = (y) => rated.filter((x) => +x.date.slice(0, 4) === y);
  const list = of(year), s = yearStats(list), names = shortNames(list), keys = new Set(linked.map((k) => k.key)), word = (y) => (y === +today.slice(0, 4) ? '올해' : y < year && from === '07' ? `${y}년 7월 이후` : `${y}년`);
  const past = from ? of(year - 1).filter((x) => x.date >= `${year - 1}-${from}`) : [], lists = [[year, list, names], ...(past.length ? [[year - 1, past, shortNames(past)]] : [])], nos = new Set(lists.flatMap(([, l]) => l.map((x) => x.no)));
  const pic = (x) => pictureOf(cx.pics, x.no, cx.picAt), end = (x) => receiptOf(x).end, late = (l) => [...l].sort((a, b) => (end(a) < end(b) ? 1 : end(a) > end(b) ? -1 : 0));
  // </td>·</tr>는 적지 않는다(HTML에서 생략할 수 있는 태그). 두 해치 500여 줄이면 15KB라 이것을 줄여야 본문 한도에 든다
  // 표 한 줄. id: 다른 글이 #r-<번호>로 가리키는 자리(한 공고에 하나). 노란 바탕(<b>)은 1순위 미달
  const full = (x) => +x.date.slice(0, 4) === year, glue = (t) => t.replace(/ /g, '\u00a0').replace('㎡', '\u2060㎡');
  const row = (x, nm, where, id) => `<tr${id && keys.has(x.no) ? ` id="r-${x.no}"` : ''}><td>${esc(nm.get(x.no))}<small>${[where, `${+x.date.slice(5, 7)}월`, full(x) && x.p84 ? glue(`84㎡ ${price(x.p84.price)}`) : ''].filter(Boolean).join(' · ')}</small><td>${x.under ? `<b>${rateText(x.first.rate)}</b>` : rateText(x.first.rate)}<td>${n(x.first.left)}${full(x) ? `<td>${x.score ? `${x.score.low}점` : '-'}` : ''}`;
  const table = (rows, yi) => `<table class="tb c${yi ? 3 : 4}"><thead><tr><th>단지</th><th>1순위</th><th>남은 세대</th>${yi ? '' : '<th>최저 가점</th>'}</tr></thead><tbody>${rows}</tbody></table>`;
  const shot = (x, nm) => { const p = pic(x); return `<figure>${pictureTag(p, `${nm.get(x.no)} ${p.label}`)}<figcaption><b>${nowrap(rateText(x.first.rate))}</b><span>${esc(nm.get(x.no))}</span><small>${esc(p.credit)}</small></figcaption></figure>`; };
  const nowrap = (t) => t.replace(/대 1$/, '<small>대 1</small>');
  const block = ([y, l, nm], yi) => {
    const pick = (f, k = 6) => [...l].filter((x) => f(x)).sort((a, b) => f(b) - f(a)).slice(0, k), rows = (g) => table(g.map((x) => row(x, nm, placeOf(x))).join(''), yi), total = yearStats(l), shown = late(l).filter(pic).slice(0, 2);
    const tops = `<div><h3>${word(y)} 경쟁률이 가장 높았던 공고</h3>${rows(pick((x) => x.first.rate))}</div><div><h3>${word(y)} 2순위까지 받고도 물량이 많이 남은 공고</h3>${rows(pick((x) => x.first.left))}</div>`;
    const whole = yi ? `<div class="pn p-all">${tops}</div>` : `<div class="pn p-all"><h3>가장 최근에 결과가 나온 공고</h3>${shown.length === 2 ? `<div class="ph">${shown.map((x) => shot(x, nm)).join('')}</div>` : ''}${rows(late(l).slice(0, 10))}</div>\n<div class="pn p-all p-b">${tops}</div>`;
    const regions = SIDO.map((r) => {
      const g = l.filter((x) => x.region === r), q = yearStats(g), k = keyOf(r), hub = REGIONS.filter((h) => h.sido === r && hubs.has(h.key)), p = yi ? null : late(g).find(pic);
      // 경기는 공고가 많아 시·군으로 한 번 더 묶는다. 다른 시·도는 새 공고부터 한 줄로
      const city = r === '경기' ? [...new Set(g.map(districtOf))].sort((a, b) => a.localeCompare(b, 'ko')) : null;
      const body = city ? city.map((c) => { const cl = g.filter((x) => districtOf(x) === c), h = hub.find((y) => inRegion(y, cl[0])); return `<tr class="g"><th colspan="${yi ? 3 : 4}">${link(h && urls.hub(h.key), c || r)}</th></tr>${cl.map((x) => row(x, nm, '', true)).join('')}`; }).join('') : g.map((x) => row(x, nm, districtOf(x), true)).join('');
      return `<label for="rs-r-${k}"><b>${r}</b><span class="bk" aria-hidden="true">${'<u></u>'.repeat(q.under)}${'<i></i>'.repeat(q.n - q.under)}</span><span class="ct">${n(q.n)}건${q.n ? `<br>미달 ${n(q.under)}건` : ''}</span></label>
<div class="pn p-${k}"><h3>${regionLine(word(y), r, g)}</h3>${q.n ? `<p>${q.left ? `2순위까지 받고도 남은 물량은 모두 ${nw(`${n(q.left)}세대입니다.`)}` : '2순위까지 받고도 남은 세대는 없습니다.'}${!city && hub[0] ? ` ${link(urls.hub(hub[0].key), `${hub[0].name} 청약 페이지`)}` : ''}</p>${p ? `<div class="ph">${shot(p, nm)}</div>` : ''}${table(body, yi)}` : ''}</div>`;
    }).join('\n');
    return `<div class="yl y${yi}"><label class="t" for="rs-r-all"><b>전국</b><span class="br" aria-hidden="true" style="--u:${((total.under / total.n) * 100).toFixed(1)}%"></span><span class="ct">${n(total.n)}건<br>미달 ${n(total.under)}건</span></label>
${whole}
${regions}
</div>`;
  };
  const picker = `<fieldset class="yr"><legend>연도 고르기</legend>${lists.map(([y, l], i) => `<label><input type="radio" name="rs-y" id="rs-y-${i}"${i ? '' : ' checked'}><span>${y}년${i && from === '07' ? ' 7~12월' : ''}</span></label>`).join('')}</fieldset><label class="op"><input type="checkbox" id="rs-all"><span>모든 공고 펼치기</span></label>
<fieldset class="rg"><legend>지역 고르기</legend><input type="radio" name="rs-r" id="rs-r-all" aria-label="전국" checked>${SIDO.map((r) => `<input type="radio" name="rs-r" id="rs-r-${keyOf(r)}" aria-label="${r}">`).join('')}</fieldset>`;
  // 해마다의 미달 비율: 자료가 있는 모든 해
  const y0 = +rated.at(-1).date.slice(0, 4), ys = Array.from({ length: year - y0 + 1 }, (_, i) => y0 + i), byYear = new Map(ys.map((y) => [y, of(y)])), share = (l) => (l.filter((x) => x.under).length / l.length) * 100;
  const cell = (l) => { if (l.length < FEW) return '<td>-</td>'; const v = share(l); return `<td class="h${v < 20 ? 0 : v < 40 ? 1 : v < 60 ? 2 : v < 80 ? 3 : 4}">${Math.round(v)}%</td>`; };
  const a = share(byYear.get(ys[0])), b = share(byYear.get(year)), grew = byYear.get(ys[0]).length >= 100 && byYear.get(year).length >= 100 && b - a >= 15; // 연초처럼 공고가 적을 때는 높아졌다고 쓰지 않는다
  const matrix = `<table class="mx"><thead><tr><th scope="col">지역</th>${ys.map((y) => `<th scope="col">${y}</th>`).join('')}</tr></thead><tbody>${[['전국', (x) => x], ...SIDO.map((r) => [r, (x) => x.region === r])].map(([r, f]) => `<tr><th scope="row">${r}</th>${ys.map((y) => cell(byYear.get(y).filter(f))).join('')}</tr>`).join('')}</tbody></table>`;
  // 분기별: 공고가 나온 때 기준
  const quarters = [1, 2, 3, 4].map((q) => [q, list.filter((x) => Math.ceil(+x.date.slice(5, 7) / 3) === q)]).filter(([, l]) => l.length).map(([q, l]) => { const y = yearStats(l), v = (y.under / y.n) * 100; return `<li style="--v:${v.toFixed(1)}"><b>${Math.round(v)}%</b><div><h3>${q}분기</h3><dl><div><dt>1순위 미달</dt><dd>${n(y.n)}건 중 ${n(y.under)}건</dd></div><div><dt>경쟁률 중앙값</dt><dd>${rateText(y.mid)}</dd></div><div><dt>남은 세대</dt><dd>${n(y.left)}</dd></div></dl></div></li>`; });
  const top10 = [...list].sort((p, q) => q.first.req - p.first.req).slice(0, 10), part = Math.round((sum(top10, (x) => x.first.req) / s.req) * 100), best = [...list].sort((p, q) => q.first.rate - p.first.rate)[0], most = [...list].sort((p, q) => q.first.left - p.first.left)[0];
  const prices = SIDO.map((r) => [r, yearStats(list.filter((x) => x.region === r))]).filter(([, y]) => y.p84n >= FEW).sort((p, q) => q[1].p84 - p[1].p84), dear = prices[0]?.[1].p84;
  // 뺀 공고의 수도 그대로 적는다
  const apt = all.filter((x) => x.src === 'apt' && !x.rent && !x.presale && +x.date.slice(0, 4) === year && ended(x, today)), noRate = apt.filter((x) => !x.first).length, other = apt.filter((x) => x.first && x.special !== '일반'), rem = all.filter((x) => x.src === 'remndr' && +x.date.slice(0, 4) === year && ended(x, today));
  const kinds = [...other.reduce((m, x) => m.set(x.special, (m.get(x.special) || 0) + 1), new Map())].map(([k, c]) => `${k} ${n(c)}건`).join(', ');
  const map = new Map(all.map((x) => [x.no, x])), extra = linked.filter((k) => !nos.has(k.key)).map((k) => {
    const x = map.get(k.key), info = x ? [kindOf(x), placeOf(x), dot(x.date)].join(' · ') : '임대';
    return `<li id="r-${esc(k.key)}"><span>${esc(x ? cut(x.name) : k.name)}<small>${info}</small></span><span class="v">${x?.first ? `${nowrap(rateText(x.first.rate))}<small>공급 ${n(x.first.sup)}세대</small>` : `<small>${x && !ended(x, today) ? '접수 전' : '자료 없음'}</small>`}</span></li>`;
  });
  const lean = ` 분양가와 최저 가점은 ${year}년 표에만 적었습니다.`, included = past.length ? (from === '01' ? `표에는 ${year}년과 ${year - 1}년에 나온 공고를 넣었습니다.${lean}` : `표에는 ${year}년에 나온 공고와 ${year - 1}년 7월 이후에 나온 공고를 넣었습니다.${lean}`) : `표에는 ${year}년에 나온 공고를 넣었습니다.`;
  return `<div class="az-inn az-rs">
<header class="top"><h1>${year}년 <span class="az-nw">전국 청약 결과</span></h1><p class="fig" aria-hidden="true">${Math.round((s.under / s.n) * 100)}<small>%</small></p><p class="ld">${year}년에 나온 분양 공고 가운데 접수가 끝나고 경쟁률이 공개된 것은 ${nw(`${n(s.n)}건입니다.`)} 이 가운데 <b>${nw(`${n(s.under)}건(${Math.round((s.under / s.n) * 100)}%)`)}이 1순위에서 미달되었습니다.</b></p></header>
<section class="ls" id="list"><div class="lh"><h2>지역별 결과</h2><p>지역을 누르면 그 지역의 공고별 결과를 볼 수 있습니다. 단지 이름으로 찾으려면 「모든 공고 펼치기」를 누른 뒤 브라우저의 찾기 기능을 쓰면 됩니다.</p>${hubs.has('newlywed') ? `<p>신혼희망타운은 이 표에 없습니다. LH가 따로 발표한 결과를 모아 ${link(urls.hub('newlywed'), '신혼희망타운 페이지')}에 정리했습니다.</p>` : ''}</div>
<div class="pk">${picker}<p class="key"><span class="u">1순위 미달</span><span class="o">1대 1 이상</span><span class="w">한 칸은 공고 하나를 뜻합니다.</span></p></div>
${lists.map(block).join('\n')}
<p class="src">${included} 그보다 먼저 나온 공고는 아래 연도별 표에 비율로만 정리했습니다. 1순위 경쟁률은 해당지역과 기타지역 신청을 더해 일반공급 세대수로 나눈 값입니다. 특별공급에서 남아 넘어온 세대도 일반공급에 들어 있습니다. 남은 세대는 2순위 신청까지 더해도 모자란 수이며, 계약하지 않은 세대는 알 수 없습니다. 최저 가점은 주택형과 거주지역을 통틀어 가장 낮은 당첨 점수이고, 줄표(-)로 적은 곳은 가점으로 뽑은 기록이 없습니다.</p></section>
<section class="yx"><div><h2>${grew ? `1순위 미달 비율은 ${nw(`${ys[0]}년 ${Math.round(a)}%에서`)} ${nw(`${year}년 ${Math.round(b)}%로`)} 높아졌습니다` : '연도별 1순위 미달 비율'}</h2><p>해마다 나온 분양 공고 가운데 1순위에서 미달된 공고의 비율입니다. 공고가 ${FEW}건이 안 되는 칸은 줄표(-)로 적었습니다.</p></div>
${matrix}</section>
<section class="qt"><h2>분기별로 보면</h2>
<ol>${quarters.join('')}</ol>
<div class="tx"><p>일반공급 ${n(s.sup)}세대에 1순위 신청 ${n(s.req)}건이 들어왔고, 신청의 ${part}%가 상위 ${top10.length}건에 몰렸습니다. 공고별 1순위 경쟁률의 중앙값은 ${rateText(s.mid)}입니다. 경쟁률이 가장 높았던 곳은 ${placeOf(best)} ${esc(names.get(best.no))}(${rateText(best.first.rate)})입니다.</p>
<p>${n(s.leftN)}건은 2순위까지 받고도 신청이 모자란 주택형이 있었습니다. 모자란 물량을 더하면 ${n(s.left)}세대이고, 가장 많은 곳은 ${placeOf(most)} ${esc(names.get(most.no))}(${n(most.first.left)}세대)입니다.</p></div>
<p class="src">중앙값은 그 분기 공고들의 1순위 경쟁률을 낮은 순서로 세웠을 때 가운데 값입니다.</p></section>
<section class="pc"><h2>지역별 84㎡ 분양가</h2>
<ol>${prices.map(([r, y]) => `<li style="--w:${((y.p84 / dear) * 100).toFixed(1)}"><b>${r}</b><i></i><span>${price(y.p84)}<small>${n(y.p84n)}건</small></span></li>`).join('')}</ol>
<p class="src">공고마다 84㎡ 최고 분양가를 하나씩 뽑아 낸 중앙값입니다. 84㎡ 공고가 5건이 안 되는 지역은 뺐습니다.</p></section>
${extra.length ? `<section class="ex"><h2>무순위 등 따로 보는 공고</h2><ul>${extra.join('')}</ul>\n<p class="src">우리 글에서 다룬 공고 가운데 위 지역별 표에 들지 않는 곳입니다. 무순위는 순위 구분이 없어 전체 신청을 공급 세대로 나눴습니다.</p></section>` : ''}
<section class="s-end"><h2>자료</h2><div><ul><li><a href="https://www.data.go.kr/data/15098547/openapi.do">공공데이터포털 청약홈 분양정보</a></li><li><a href="https://www.data.go.kr/data/15098905/openapi.do">공공데이터포털 청약홈 경쟁률·가점</a></li></ul>
<p>${nw(md(cx.at))}에 받은 자료로 ${today.replaceAll('-', '.')} 기준 계산했습니다. ${year}년 공고 가운데 표에서 뺀 것은 ${kinds ? `${kinds}, ` : ''}LH 접수처럼 청약홈에 경쟁률이 없는 공고 ${n(noRate)}건입니다. 무순위와 불법행위 재공급 ${n(rem.length)}건도 지역별 표에는 넣지 않았습니다.</p></div></section>
</div>`;
}

/* ---------- 자료 읽기·미리보기 ---------- */
// 공고문에서 확인한 실제 첫 접수일. 지역 자료(시작·끝·줄)가 심층 글 자료(시작일만)보다 먼저
export async function verifiedDates(root = ROOT) {
  const out = {}, dir = join(root, 'data/zip_deep'), hubDir = join(root, 'zip/hubs'), deeps = {};
  await Promise.all((await readdir(dir)).filter((f) => f.endsWith('.json')).map(async (f) => { const j = JSON.parse(await readFile(join(dir, f), 'utf8')), k = f.slice(0, -5); deeps[k] = j; if (/^\d{4}-\d\d-\d\d$/.test(j.receipt || '')) out[k] = { start: j.receipt }; }));
  const files = (await readdir(hubDir)).filter((f) => f.endsWith('.json'));
  // 쓰다 만 지역 자료 하나 때문에 첫 화면·결과·다른 지역의 매일 갱신이 멈추지 않게, 못 읽는 파일은 알리고 건너뛴다
  for (const f of files) { try { Object.assign(out, JSON.parse(await readFile(join(hubDir, f), 'utf8')).receipt || {}); } catch (e) { console.error(`지역 자료를 못 읽어 건너뜀 ${f}: ${e.message}`); } }
  return { verified: out, deeps, hubs: new Set(files.map((f) => f.slice(0, -5))) };
}
// urls: 미리보기는 옆 파일로. 사이트에 올릴 때는 buildResults가 공개된 지역 페이지의 주소로 바꾼다
const PREVIEW = { hub: (k) => `${k}.html`, results: 'results.html' };
export async function context(today = kst(), urls = PREVIEW) {
  const [raw, v, res, posts, pics] = await Promise.all([load(), verifiedDates(), loadResults(), resultPosts([]), loadPictures()]);
  return { all: records(raw), today, ...v, urls, linked: linkedKeys(posts, res, v.deeps), pics, at: new Date(Date.parse(raw.at) + 9 * 36e5).toISOString().slice(0, 10) };
}
// 검색 제목·설명(워드프레스 제목·발췌문으로 나간다)
const PAGES = {
  results: { title: (cx) => `${yearOf(cx.today)}년 전국 청약 결과`, desc: '아파트 분양 공고의 1순위 경쟁률, 남은 세대, 최저 당첨 가점, 84㎡ 분양가를 지역별로 모았습니다.', html: renderResults },
};
// 안쪽 페이지 미리보기: 사이트가 쓸 템플릿(site.mjs INNER_TEMPLATE)에 본문을 끼우고 전역 스타일을 얹는다. 지역 페이지(hub.mjs)도 이것을 쓴다
export async function innerShell(title, desc, html) {
  const { INNER_TEMPLATE, PARTS } = await import('./site.mjs'), css = await readFile(join(ROOT, 'zip/site.css'), 'utf8'), put = { 'wp:post-content': `<div class="entry-content az-content">\n${html}\n</div>`, 'wp:template-part': `<footer>${PARTS.footer}</footer>` };
  const body = INNER_TEMPLATE.replace(/<!-- (wp:[\w-]+) [^>]*\/-->/g, (m, k) => put[k] ?? m).replace(/<!-- \/?wp:[^>]*-->\n?/g, '');
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><style>body{margin:0}
${css}</style></head><body><div class="wp-site-blocks">${body}</div></body></html>`;
}

async function preview(name, today) {
  const cx = { ...await context(today), picAt: 'local' }, p = PAGES[name], html = p.html(cx), out = join(OUT, `${name}.html`);
  await mkdir(OUT, { recursive: true });
  await writeFile(out, await innerShell(p.title(cx), p.desc, html));
  console.log(`${out} (본문 ${n(Buffer.byteLength(html))}바이트)`);
}
// 화면에 보이지 않는 고르기 단추를 누른다
const press = (p, id) => p.evaluate((i) => document.getElementById(i).click(), id);
async function shot(name) {
  const { chromium } = await import('playwright'), { blockAnalytics } = await import('./shot.mjs'), b = await chromium.launch(), url = pathToFileURL(join(OUT, `${name}.html`)).href;
  try {
    await Promise.all([390, 768, 1024, 1400].map(async (w) => {
      const p = await b.newPage({ viewport: { width: w, height: w === 390 ? 844 : 1000 }, deviceScaleFactor: w === 390 ? 2 : 1 });
      await blockAnalytics(p);
      await p.goto(url, { waitUntil: 'networkidle' });
      if (w === 390) await p.screenshot({ path: join(OUT, `${name}_390_first.png`) });
      await p.evaluate(() => Promise.all([...document.images].filter((i) => i.getClientRects().length).map((i) => { i.loading = 'eager'; return i.decode().catch(() => {}); })));
      await p.screenshot({ path: join(OUT, `${name}_${w}.png`), fullPage: true });
      // 결과 페이지는 공고를 모두 펼쳐 넘침을 잰다
      if (name === 'results') await press(p, 'rs-all');
      const over = await p.evaluate(() => { return { page: document.documentElement.scrollWidth - innerWidth, wide: [...document.querySelectorAll('.az-inn *')].filter((e) => e.getClientRects().length && e.getBoundingClientRect().right > innerWidth + 0.5).map((e) => `${e.tagName}.${e.className} ${e.textContent.slice(0, 30)}`).slice(0, 5), clash: [...document.querySelectorAll('.az-inn :is(td,th)')].filter((e) => e.scrollWidth > e.clientWidth + 6).map((e) => e.textContent.slice(0, 40)).slice(0, 8) }; });
      if (name === 'results') { await press(p, 'rs-all'); await press(p, 'rs-r-0'); await p.screenshot({ path: join(OUT, `${name}_${w}_open.png`), fullPage: true }); }
      const bad = over.page > 0 || over.wide.length || over.clash.length;
      console.log(join(OUT, `${name}_${w}.png`), bad ? `넘침 ${JSON.stringify(over)}` : '가로 넘침 없음');
      if (bad) process.exitCode = 1;
    }));
  } finally { await b.close(); }
}

/* ---------- 점검 ---------- */
const FAMILY = /우리 가족|우리 아기|아기와 |예비 신혼부부인|우리 부부|아기 계획/, CASUAL = /(해요|에요|예요|세요|어요|아요|네요|죠)[.!?<]/, FORECAST = /오를 것|내릴 것|상승할|하락할|전망입니다|예상됩니다|유망|추천합니다/;
export function lintHtml(html) {
  const bad = [], text = html.replace(/<[^>]+>/g, ' ');
  if (/<script|<iframe|<img|\son\w+=|javascript:|<style/i.test(html)) bad.push('스크립트·이벤트 속성·그림이 있음');
  if (/undefined|NaN|\[object|Infinity|null/.test(html)) bad.push(`빈 값: ${html.match(/.{0,50}(?:undefined|NaN|\[object|Infinity|null)/)[0]}`);
  for (const m of text.matchAll(/(\d+)월 ?(?:(\d+)일)?/g)) if (+m[1] < 1 || +m[1] > 12 || +(m[2] || 1) > 31) bad.push(`없는 날짜 ${m[0]}`);
  for (const w of BANNED) if (text.includes(w)) bad.push(`금지 표현 ${w}`);
  for (const [re, why] of [[FAMILY, '가족'], [CASUAL, '해요체'], [FORECAST, '전망·권유'], [/\p{Extended_Pictographic}/u, '그림 글자']]) if (re.test(text)) bad.push(`${why}: ${text.match(re)[0]}`);
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  if (new Set(ids).size !== ids.length) bad.push(`겹친 id: ${ids.filter((x, i) => ids.indexOf(x) !== i)}`);
  for (const m of html.matchAll(/href="#([^"]+)"/g)) if (!ids.includes(m[1])) bad.push(`갈 곳 없는 링크 #${m[1]}`);
  if (Buffer.byteLength(html) > LIMIT) bad.push(`본문 ${Buffer.byteLength(html)}바이트 — 한도 가까움`);
  return bad;
}
// 만들어진 결과 페이지를 자료와 다시 대조한다. 하나라도 어긋나면 던진다(--check와 buildResults가 같이 쓴다)
function verifyResults(cx, results) {
  // 그림은 하나하나 출처와 설명이 있어야 한다. 그 뒤에 그림을 뺀 글을 검사한다
  const imgs = results.match(/<img [^>]*>/g) || [];
  assert.equal((results.match(/<figure><img [^>]*alt="[^"]+"[^>]*><figcaption>.*?<small>(?:조감도|투시도)[^<]* · [^<]+<\/small><\/figcaption>/g) || []).length, imgs.length, '출처가 없는 그림');
  const bad = lintHtml(results.replace(/<img [^>]*>/g, '')); assert.deepEqual(bad, [], bad.join(' / '));
  // 줄 수 = 고른 공고 수, 시·도 합 = 전체 합, 못 읽은 시·군·구 없음
  const Y = yearOf(cx.today), list = ratedOf(cx.all, cx.today).filter((x) => x.date.startsWith(String(Y))), parts = results.slice(results.indexOf('<div class="yl y0">'), results.indexOf('<section class="yx">')).split('<div class="yl y1">');
  const said = results.match(/표에는 [^<]*?넣었습니다\./)[0], from = said.includes('7월 이후') ? `${Y - 1}-07` : `${Y - 1}-01`;
  assert.equal(parts.length > 1, said.includes(`${Y - 1}년`), '표에 넣은 해와 설명이 다름');
  assert.deepEqual(list.filter((x) => !SIDO.includes(x.region) || !districtOf(x)).map((x) => x.address), []);
  parts.forEach((part, i) => {
    const l = i ? ratedOf(cx.all, cx.today).filter((x) => x.date.startsWith(String(Y - 1)) && x.date >= from) : list, count = (s, re) => (s.match(re) || []).length;
    let left = 0;
    SIDO.forEach((r, k) => {
      const g = l.filter((x) => x.region === r), label = part.split(`<label for="rs-r-${k}">`)[1].split('</label>')[0], panel = part.split(`<div class="pn p-${k}">`)[1].split('</table>')[0].split('<label')[0];
      // 지역마다 표의 줄 = 칸 = 자료의 공고, 노란 칸 = 노란 숫자 = 미달. 이름·경쟁률·남은 세대가 줄마다 자료와 같다
      assert.deepEqual([count(panel, /<tr(?: id="[^"]+")?><td>/g), count(label, /<[ui]>/g), count(label, /<u>/g), count(panel, /<td><b>/g)], [g.length, g.length, g.filter((x) => x.under).length, g.filter((x) => x.under).length], `${r} 공고 수`);
      const got = [...panel.matchAll(/<\/small><td>(?:<b>)?([^<]+)(?:<\/b>)?<td>([^<]+)(?:<td>([^<]+))?(?=<)/g)].map((m) => m.slice(1).join('|')).sort(), want = g.map((x) => [rateText(x.first.rate), n(x.first.left), i ? '' : x.score ? `${x.score.low}점` : '-'].join('|')).sort();
      assert.deepEqual(got, want, `${r} 표의 숫자`);
      const said = panel.match(/모두 <span class="az-nw">([\d,]+)세대/);
      assert.equal(said ? +said[1].replace(/,/g, '') : 0, leftSum(g), `${r} 남은 세대`);
      left += leftSum(g);
    });
    assert.equal(left, leftSum(l));
  });
  // 접수 중인 공고(1순위만 끝난 것)를 결과로 세지 않는다
  assert.ok(list.every((x) => receiptOf(x).end < cx.today));
  // 공개된 글이 가리키는 자리: 옛 결과 페이지에 있던 #r-<키> 전부 + 한 줄을 단 글
  const want = cx.linked.map((k) => k.key);
  assert.ok(want.length >= 30, '글이 가리키는 자리를 못 읽음');
  assert.deepEqual(want.filter((k) => !results.includes(` id="r-${k}"`)), [], '없어진 자리');
  return list;
}
// 올릴 본문. 파일도 시계도 읽지 않는다 — cx는 await context(), hubs는 공개된 지역 페이지 { 키: 주소 }(없으면 지역 링크도 없다).
// 청약홈 자료가 이틀 넘게 묵었거나 verifyResults의 대조가 하나라도 어긋나면 던진다(본문을 돌려주지 않는다)
export function buildResults(cx, base, hubs = {}) {
  if (!((Date.parse(cx.today) - Date.parse(cx.at)) / 864e5 <= 2)) throw new Error(`청약홈 자료가 ${cx.at}에 받은 것(오늘 ${cx.today}) — node zip/apply_data.mjs --refresh`);
  const live = { ...cx, picAt: 'url', hubs: new Set(Object.keys(hubs)), urls: { hub: (k) => hubs[k] } }, html = renderResults(live), list = verifyResults(live, html), ok = Object.values(hubs).map(esc);
  for (const [, u] of html.matchAll(/href="([^"]*)"/g)) if (!/^(#|https:\/\/)/.test(u) || (u.startsWith(base) && !ok.includes(u))) throw new Error(`공개된 주소가 아닌 링크 ${u}`);
  // 결과가 있는 지역은 지역 페이지로 가는 링크가 있어야 한다
  for (const g of REGIONS) if (hubs[g.key] && list.some((x) => inRegion(g, x)) && !html.includes(`href="${esc(hubs[g.key])}"`)) throw new Error(`지역 페이지 링크가 없음 ${g.key}`);
  if (hubs.newlywed && !html.includes(`href="${esc(hubs.newlywed)}"`)) throw new Error('신혼희망타운 페이지 링크가 없음');
  for (const [, u] of html.matchAll(/<img src="([^"]*)"/g)) if (!u.startsWith('https://')) throw new Error(`사이트에 없는 그림 ${u}`);
  return { title: PAGES.results.title(cx), description: PAGES.results.desc, html };
}
async function selfCheck(today) {
  // 접수일: 만든 공고로
  const D = (x = {}) => ({ PBLANC_NO: '1', HOUSE_NM: '가나 자이', HOUSE_SECD_NM: 'APT', HOUSE_DTL_SECD_NM: '국민', RENT_SECD: '0', TOT_SUPLY_HSHLDCO: 100, RCRIT_PBLANC_DE: '2026-12-10', HSSPLY_ADRES: '경기도 화성특례시 동탄구 1', SUBSCRPT_AREA_CODE_NM: '경기', GNRL_RNK1_CRSPAREA_RCPTDE: '2026-12-21', GNRL_RNK1_CRSPAREA_ENDDE: '2027-01-04', GNRL_RNK2_CRSPAREA_RCPTDE: '2027-01-05', GNRL_RNK2_CRSPAREA_ENDDE: '2027-01-05', ...x });
  const M = (ty, g, s, p) => ({ HOUSE_TY: ty, SUPLY_HSHLDCO: g, SPSPLY_HSHLDCO: s, LTTOT_TOP_AMOUNT: String(p) }), T = '2026-12-24';
  const pre = record(D(), [M('059.0000A', 10, 20, 40000), M('051.0000A', 1, 2, 90000)]), full = record(D({ TOT_SUPLY_HSHLDCO: 33 }), [M('059.0000A', 10, 20, 40000), M('051.0000A', 1, 2, 90000)]);
  assert.deepEqual([receiptInfo(pre).sure, receiptInfo(pre).start, receiptInfo(pre).end], [false, null, '2027-01-05']); // 확인 못 한 본청약은 시작일을 말하지 않는다
  assert.deepEqual(receiptInfo(pre, { 1: { start: '2027-01-04' } }).rows, [['접수', '2027-01-04', '2027-01-05']]);
  assert.deepEqual([receiptInfo(full).rows, receiptInfo(full).merged], [[['접수', '2026-12-21', '2027-01-05']], true]); // 특별공급이 있는데 날짜가 없으면 「1순위」라 부르지 않는다
  assert.deepEqual([openList([pre], T, {})[0].next, openList([pre], T, { 1: { start: '2027-01-04' } })[0].next, openList([full], T, {})[0].next, openList([full], '2027-01-06', {}).length], [null, '2027-01-04', T, 0]);
  assert.deepEqual([priceOf(pre), districtOf(pre)], [{ m: 59, units: 30, price: 40000 }, '화성시']); // 84㎡가 없으면 물량이 많은 면적(가장 비싼 면적이 아니라)
  assert.equal(districtOf({ address: '광주연구개발특구 첨단3지구 A6블록(전남광주통합특별시 북구 월출동)' }), '북구');
  assert.deepEqual(['세종스마트시티 엘 수자인(행정중심복합도시 5-1생활권 L8블록, 꽃나루마을 26단지)', '왕숙 한신더휴 센텀(남양주 왕숙 A-17BL) 공공분양주택', '천안 아이파크 시티 2단지(2회차)'].map(cut), ['세종스마트시티 엘 수자인 L8블록', '왕숙 한신더휴 센텀 A-17블록', '천안 아이파크 시티 2단지 (2회차)']);
  assert.deepEqual([dayText('2026-12-28', '2026-12-29', '2026-12'), dayText('2027-01-04', '2027-01-05', '2026-12'), dayText('2026-12-31', '2027-01-04', '2026-12'), yearOf('2027-01-20'), yearOf('2027-02-01')], ['28~29일', '1월 4~5일', '31일~1월 4일', 2026, 2027]);
  assert.equal(leftSum([{ no: 'a', first: { left: 5 } }, { no: 'b', repeatOf: 'a', first: { left: 3 } }, { no: 'c', repeatOf: 'z', first: { left: 1 } }]), 4);
  // 진짜 자료. 열린 공고는 하나도 안 빠지고, 확인 안 된 접수일을 말하지 않고, 날짜 순서다
  const cx = await context(today), open = openList(cx.all, cx.today, cx.verified);
  assert.equal(open.length, cx.all.filter((x) => !x.rent && !x.presale && receiptOf(x)?.end >= cx.today).length);
  for (const { x, rc, next } of open) { assert.ok(!x.preFirst || !rc.sure || rc.checked, `확인 안 된 접수일 ${x.no}`); assert.ok(next == null || next >= cx.today); }
  assert.deepEqual(open.map((o) => o.next || '9999'), open.map((o) => o.next || '9999').sort());
  // 지역의 가장 최근 84㎡: 가장 늦은 공고일의 공고를 모두 넣었나(여기서 다시 고른다)
  for (const g of REGIONS) { const l = cx.all.filter((x) => inRegion(g, x) && x.src === 'apt' && !x.rent && !x.presale && x.special === '일반' && x.p84), day = l.map((x) => x.date).sort().at(-1); assert.deepEqual(regionStats(g, cx.all, open, cx.today).latest.map((x) => x.no).sort(), l.filter((x) => x.date === day).map((x) => x.no).sort(), `최근 84㎡ ${g.key}`); }
  const results = renderResults(cx), list = verifyResults(cx, results), want = cx.linked.map((k) => k.key);
  assert.ok((Date.parse(cx.today) - Date.parse(cx.at)) / 864e5 <= 2, `청약홈 자료가 ${cx.at}에 받은 것 — node zip/apply_data.mjs --refresh`);
  for (const g of REGIONS) assert.equal(cx.hubs.has(g.key), existsSync(join(ROOT, `zip/hubs/${g.key}.json`)));
  const { resultsPage } = await import('./pages.mjs'), was = [...resultsPage(await loadResults(), await resultPosts([])).matchAll(/id="(r-[^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual([...was, ...want.map((k) => `r-${k}`)].filter((id) => !results.includes(` id="${id}"`)), [], '없어진 자리');
  // 올릴 본문: 이틀까지 묵은 자료로는 나오고, 더 묵었거나 내용이 어긋나면 던진다. 공개된 지역 페이지만 링크가 생긴다
  const same = { ...cx, today: cx.at }, B = 'https://example.com', url = `${B}/%ec%8b%9c%ed%9d%a5/`, out = buildResults(same, B), hub = buildResults(same, B, { siheung: url });
  assert.ok(!/\.html"|<!doctype|<style/i.test(out.html) && !out.html.includes(B) && hub.html.includes(`<a href="${url}">시흥시</a>`));
  assert.ok(/^20\d\d년 전국 청약 결과$/.test(out.title) && out.description.includes('1순위 경쟁률'));
  assert.throws(() => buildResults({ ...cx, today: addDays(cx.at, 3) }, B), /--refresh/);
  assert.throws(() => buildResults({ ...same, at: undefined }, B), /--refresh/);
  assert.throws(() => buildResults(same, B, { siheung: 'siheung.html' }), /공개된 주소가 아닌/);
  assert.throws(() => buildResults({ ...same, linked: [] }, B), /자리를 못 읽음/);
  const broken = ratedOf(same.all, same.today).find((x) => x.date.startsWith(String(yearOf(same.today))));
  assert.throws(() => buildResults({ ...same, all: same.all.map((x) => (x === broken ? { ...x, name: '가나 <script>', first: { ...x.first, left: NaN } } : x)) }, B));
  console.log(`home 점검 통과: 열린 공고 ${open.length}건(확인한 접수일 ${open.filter((o) => o.rc.checked).length}, 시작일 모름 ${open.filter((o) => !o.rc.sure).length}, 기간만 ${open.filter((o) => o.rc.merged).length}) · 결과 ${list.length}건 · #r- 자리 ${new Set([...was, ...want.map((k) => `r-${k}`)]).size}곳(옛 페이지 ${was.length}) · 본문 ${n(Buffer.byteLength(results))}바이트`);
}

// 첫 화면 시안(preview/home_20261224/a·b)이 같은 계산·표기를 쓰게 내보낸다. 동작은 바꾸지 않는다
export { n, sum, addDays, md, dot, mdDot, dow, price, inRegion, placeOf, kindOf, cut, dayText, SIDO };

if (process.argv[1]?.endsWith('home.mjs')) {
  const a = process.argv.slice(2), val = (k) => (a.includes(k) ? a[a.indexOf(k) + 1] : undefined), today = val('--date');
  for (const k of ['--preview', '--shot']) if (a.includes(k) && !PAGES[val(k)]) { console.log(`${k} results`); process.exit(1); }
  if (!a.some((x) => ['--preview', '--shot', '--check'].includes(x))) console.log('node zip/home.mjs --preview results | --shot results | --check');
  if (a.includes('--check')) await selfCheck(today);
  if (a.includes('--preview')) await preview(val('--preview'), today);
  if (a.includes('--shot')) await shot(val('--shot'));
}
