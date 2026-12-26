// 서울시 청년안심주택 자료(soco.seoul.go.kr/youth, 공식 API 없음 — 화면이 쓰는 목록 JSON과 단지 화면을 읽는다). 2026-12-26
// node zip/youth.mjs --fetch            모집공고 목록 + 단지 화면 전부 → data/youth/*.json (약 170번, 1분 남짓)
// node zip/youth.mjs --fetch --recent   새 모집공고만(받아 둔 것과 만날 때까지) + 처음 보는 단지만
// node zip/youth.mjs --daily            매일 실행(front.mjs updateInner)이 부른다: 평소엔 --recent, 단지 화면을 받은 지 7일이 넘으면 전부
// node zip/youth.mjs --table            받아 둔 자료로 단지별 요약을 찍는다
// node zip/youth.mjs --market           국토부 전월세 신고(data/rtms_cache, 없는 달만 받는다)로 서울시 표가 실제 계약과 맞는지와 보증금·월세 전환율을 계산 → data/youth/market.json
// node zip/youth.mjs --check            읽기·계산 점검(네트워크 없음)
// youthData(오늘) → 페이지(zip/hub.mjs의 youth: true, 블록은 zip/youth_blocks.mjs)가 쓰는 자료 한 벌. 이름과 뜻은 그 함수 위에 있다
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { useApi } from './guard.mjs';
import { ROOT } from '../tistory/common.mjs';

const DIR = join(ROOT, 'data/youth'), BASE = 'https://soco.seoul.go.kr/youth', UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';
const sleep = (ms) => new Promise((f) => setTimeout(f, ms)), json = async (f, d) => JSON.parse(await readFile(join(DIR, f), 'utf8').catch((e) => { if (e.code === 'ENOENT') return JSON.stringify(d); throw e; }));
async function get(path, body) {
  for (let i = 0; ; i++) {
    useApi('soco');
    const r = await fetch(BASE + path, { method: body ? 'POST' : 'GET', body, headers: { 'user-agent': UA, ...(body ? { 'content-type': 'application/x-www-form-urlencoded' } : {}) }, signal: AbortSignal.timeout(20e3) }).catch((e) => ({ ok: false, status: e.message }));
    if (r.ok) { const t = await r.text(); await sleep(200); return t; }
    if (i === 2) throw new Error(`청년안심주택 누리집 ${r.status} ${path}`);
    await sleep(1500);
  }
}
const ent = (s) => s.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
export const plain = (h) => ent(String(h || '').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

// 단지 화면 → { 이름, 주소, 세대, 공급 표 }. 표는 특별공급·일반공급 두 개이고 줄마다 [구분, 공급유형, 신청자격, 전체세대수, 보증금, 월임대료, 관리비]
export function complexOf(html, row) {
  const h = html.replace(/<!--[\s\S]*?-->/g, ' '), t = plain(h), pick = (re) => t.match(re)?.[1].trim() || null, num = (s) => { const v = +String(s).replace(/[^\d]/g, ''); return /\d/.test(s) ? v : null; };
  const rows = [];
  for (const m of h.matchAll(/<table[\s\S]*?<\/table>/g)) {
    const head = [...m[0].matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map((x) => plain(x[1])); if (!head.includes('월임대료')) continue;
    const kind = plain(h.slice(Math.max(0, m.index - 1500), m.index)).match(/(특별공급|일반공급|공공임대)(?!.*(특별공급|일반공급|공공임대))/)?.[1] || null, at = (k) => head.findIndex((x) => x.replace(/\s/g, '').includes(k));
    for (const tr of m[0].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) { const c = [...tr[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((x) => plain(x[1])); if (c.length < 5) continue; rows.push({ kind, form: c[at('구분')], type: c[at('공급유형')], who: c[at('신청자격')], units: num(c[at('전체세대수')] || ''), dep: num(c[at('보증금')] || ''), rent: num(c[at('월임대료')] || ''), fee: num(c[at('관리비')] || '') }); }
  }
  return { code: row.homeCode, name: plain(row.homeName), gu: row.adresGu, addr: pick(/주소 : (.*?) 주택명 :/) || row.adres, subway: row.optionSubway, scale: pick(/규모 : (.*?) 시행사 :/), owner: pick(/시행사 : (.*?) 시공사 :/), first: pick(/최초모집공고일 : ([\d-]{8,10})/), movein: pick(/입주\(예정\)일 : ([\d-]{8,10})/), tel: pick(/대표전화 : ([\d-]+)/), home: row.homepage || pick(/홈페이지 : (https?:\/\/\S+)/), special: num(pick(/특별공급 : (\d+)/) || ''), general: num(pick(/일반공급 : (\d+)/) || ''), rows };
}

async function fetchAll(recent) {
  if (recent === 'daily') { const rows = (await json('complexes.json', { rows: [] })).rows.filter((x) => x.rows.length), week = new Date(Date.now() + 9 * 36e5 - 7 * 864e5).toISOString().slice(0, 10); recent = rows.length > 0 && rows.every((x) => x.at > week); }
  await mkdir(DIR, { recursive: true });
  const at = new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10), old = await json('notices.json', { rows: [] }), seen = new Set(old.rows.map((x) => x.boardId)), fresh = [];
  for (let page = 1; page <= 80; page++) {
    const list = JSON.parse(await get('/pgm/home/yohome/bbsListJson.json', `bbsId=BMSR00015&pageIndex=${page}`)).resultList || [], add = list.filter((x) => !seen.has(x.boardId) && !fresh.some((y) => y.boardId === x.boardId));
    fresh.push(...add.map(({ boardId, nttSj, optn1, optn2, optn3, content, atchFileId }) => ({ boardId, title: nttSj, date: optn1, pub: optn2 === '1', by: optn3, file: atchFileId, text: plain(String(content || '').replace(/<(br|\/p|\/li|\/tr|\/div)[^>]*>/g, ' ⏎ ')) })));
    if (list.length < 10 || (recent && !add.length)) break;
  }
  const rows = [...fresh, ...old.rows].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.boardId - a.boardId));
  await writeFile(join(DIR, 'notices.json'), JSON.stringify({ at, rows }));
  console.log(`모집공고 ${rows.length}건(새로 ${fresh.length}) ${rows.at(-1).date}~${rows[0].date}`);
  const { resultList } = JSON.parse(await get('/pgm/home/yohome/yoHomeListJson.json', 'pageNum=1&rowCount=300&searchPresale=&searchTheme=&searchMovinHoman=&searchHouseType=&searchHouseForm=&searchAdresGu=&searchSil=&searchWrd=')), was = await json('complexes.json', { rows: [] }), out = [];
  for (const r of resultList) { const keep = recent && was.rows.find((x) => x.code === r.homeCode && x.rows.length); out.push(keep || { ...complexOf(await get(`/pgm/home/yohome/view.do?menuNo=400002&homeCode=${r.homeCode}`), r), at }); }
  // 누리집이 바뀌거나 잠깐 비어 단지가 크게 줄면 받아 둔 것을 지키고 멈춘다
  const full = (l) => l.filter((x) => x.rows.length).length; if (full(out) < full(was.rows) * 0.9) throw new Error(`임대료 표가 있는 단지가 ${full(was.rows)}곳에서 ${full(out)}곳으로 줄어 저장하지 않음`);
  await writeFile(join(DIR, 'complexes.json'), JSON.stringify({ at, rows: out }, null, 1));
  console.log(`단지 ${out.length}곳, 임대료 표 있음 ${out.filter((x) => x.rows.length).length}곳, 줄 ${out.reduce((t, x) => t + x.rows.length, 0)}개`);
}

/* ---------- 자료 읽기(순수 계산) ---------- */
export const RATE = 4; // 보증금 1,000만원 = 월세 4만원(연 4.8%). --market이 잰 전환율(m.rate.mid)이 4.5~5.1%를 벗어나면 점검이 알린다
const kst = () => new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10), DAY = 864e5, plus = (d, k) => new Date(Date.parse(d) + k * DAY).toISOString().slice(0, 10);
export const weekday = (d) => new Date(`${d}T00:00:00Z`).getUTCDay(); // 0 일요일 ~ 6 토요일
const median = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null; };
// 세는 해: 올해. 다만 1~3월에는 올해 공고가 몇 건뿐이라 지난해를 그대로 쓴다
export const yearOf = (today) => +today.slice(0, 4) - (+today.slice(5, 7) < 4 ? 1 : 0);
export const nextThu = (today) => plus(today, (11 - weekday(today)) % 7); // 오늘이 목요일이면 오늘
// 보증금 1억원 기준 월세(만원, 반올림)
const even = (dep, rent) => rent + ((dep - 1e4) / 1e3) * RATE;
export const at1 = (dep, rent) => Math.round(even(dep, rent));
const areaOf = (type) => +(type.match(/\(([\d.]+)/) || type.match(/([\d.]+)/) || [0, 0])[1];
const share = (r) => /셰어|쉐어/.test(`${r.form}${r.type}${r.who}`), most = (l) => l.reduce((a, r) => (!a || (r.units || 0) > (a.units || 0) ? r : a), null), man = (v) => +(v / 1e4).toFixed(1);
const priced = (c) => c.rows.filter((r) => r.kind === '일반공급' && r.dep && r.rent && !share(r));
// 대표 원룸: 일반공급 가운데 청년만 신청하는 유형(없으면 청년이 든 유형)에서 세대가 가장 많은 것. 신혼부부는 신혼부부가 신청할 수 있는 유형에서
// 원룸(복층형 포함)이 있으면 1.5룸·투룸은 뺀다: 에드가쌍문은 1.5룸 65세대보다 원룸 46세대를 고른다
const isRoom = (r) => !/[1-9](\.5)?룸|투룸/.test(r.form);
export const repOf = (c) => { const l = priced(c), only = l.filter((r) => r.who.trim() === '청년'), y = only.length ? only : l.filter((r) => /청년/.test(r.who)), room = y.filter(isRoom); return most(room.length ? room : y); };
// 대표 원룸을 특별공급으로도 모집한 단지에서, 보증금 1억원으로 맞춘 월세가 특별공급에서 얼마나 낮은지(만원). 단지마다 낸 값의 중앙값
export function specialOf(list) {
  const g = list.flatMap((c) => { const r = repOf(c), l = r ? c.rows.filter((q) => q.kind === '특별공급' && q.dep && q.rent && q.type === r.type && q.form === r.form && q.who === r.who) : []; return l.length ? [median(l.map((q) => even(r.dep / 1e4, r.rent / 1e4) - even(q.dep / 1e4, q.rent / 1e4)))] : []; });
  return { n: g.length, mid: median(g) };
}
export const coupleOf = (c) => { const r = most(priced(c).filter((x) => /신혼/.test(x.who))); return r && { type: r.type, dep: man(r.dep), rent: man(r.rent), fee: r.fee ? man(r.fee) : null }; };
// 「공덕역 e·seo(이서)」 → 역 이름, 역을 뺀 이름. 괄호 속 영문·옛 이름은 뗀다(한글이 하나도 없는 이름은 괄호 속 한글을 남긴다)
const STATION = /^(\S+역)(?:\(예정\))?\s+/;
export function nameOf(full) {
  const station = full.match(STATION)?.[1] || '', rest = full.replace(STATION, ''), bare = rest.replace(/\s*\([^)]*\)/g, ''), stem = (/[가-힣]/.test(bare) || !/\([^)]*[가-힣]/.test(rest) ? bare : rest).trim(), short = (station ? stem.replace(`${station} `, '') : stem).replace(/\s*청년(안심)?주택$/, '');
  return { station, short, name: `${station} ${short}`.trim() };
}
const norm = (s) => s.toLowerCase().replace(/[^0-9a-z가-힣]/g, ''), core = (t) => norm(t.replace(/\([^)]*\)/g, '').trim().replace(/^\S+역\s+/, '')).replace(/청년(안심)?주택$/, '');
// 공고 제목 ↔ 단지: 이름이 서로 들어 있는 단지 → 같은 이름 → 같은 역 → 괄호까지 같은 이름 순으로 좁혀 하나만 남을 때 잇는다
const ALIAS = { 20000552: 'lumino816', 20000513: '166타워' };
export function codeOf(title, complexes) {
  const t = title.replace(/^\[[^\]]*\]\s*/, '').replace(/\s*\(?(입주자)?\s*(최초|추가)?\s*(입주자)?\s*모집(\s*공고.*)?$/, '').trim(), b = core(t), st = t.match(STATION)?.[1];
  if (b.length < 2) return null;
  const keys = (c) => [core(c.name), ALIAS[c.code], ...[...c.name.matchAll(/\(([^)]*)\)/g)].map((m) => norm(m[1])).filter((k) => k.length > 3)].filter(Boolean);
  let l = complexes.filter((c) => keys(c).some((k) => k.includes(b) || b.includes(k)));
  for (const f of [(c) => keys(c).includes(b), (c) => c.name.match(STATION)?.[1] === st, (c) => norm(c.name) === norm(t)]) if (l.length > 1) { const q = l.filter(f); if (q.length) l = q; }
  return l.length === 1 ? l[0].code : null;
}
// 이번에 모집하는 세대: 「총 589세대 중 공공지원민간임대 438세대 중 39세대」는 39. 예비 입주자만 뽑으면 units가 null
export function unitsOf(text) {
  const t = text.replace(/⏎/g, ' ').match(/공급\s*호수\s*:([^■]*)/)?.[1] || '', m = t.replace(/\([^)]*\)/g, ' ').replace(/[\d,]+\s*세대\s*중/g, ' ').match(/([\d,]+)\s*세대/), reserve = /예비/.test(t);
  const of = (k) => +(t.match(new RegExp(`${k}공급\\s*:?\\s*([\\d,]+)\\s*세대`))?.[1].replace(/,/g, '') || 0), special = of('특별'), general = of('일반');
  return m || reserve ? { units: m ? +m[1].replace(/,/g, '') : null, reserve, ...(m && special + general === +m[1].replace(/,/g, '') && { special, general }) } : null; // 특별·일반은 합이 맞을 때만
}
// 접수 시작·끝: 「‘26. 12. 28. (월) 09:00 ~ 12. 30. (수) 23:00」. 끝나는 날에 해가 없고 시작보다 이르면 이듬해다. 읽지 못하거나 공고일과 동떨어진 날이면 null
export function datesOf(text, date) {
  const t = text.replace(/[‘’'`]/g, '').match(/■\s*(?:청약\s*신청|청약\s*접수일?|신청\s*기간|접수\s*기간)\s*:([^■⏎]*)/)?.[1] || '', l = [...t.matchAll(/(?:(\d{2,4})\s*\.\s*)?(\d{1,2})\s*\.\s*(\d{1,2})\s*\./g)].slice(0, 2);
  const iso = (y, m) => { const d = `${y}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`; return Number.isNaN(Date.parse(d)) || plus(d, 0) !== d ? null : d; }, y = (m, or) => (m[1] ? 2000 + (+m[1] % 100) : or);
  if (!l.length) return null;
  let from = iso(y(l[0], +date.slice(0, 4)), l[0]); if (from && !l[0][1] && from < date) from = iso(+date.slice(0, 4) + 1, l[0]);
  const y0 = +from?.slice(0, 4); let to = l[1] ? iso(y(l[1], y0), l[1]) : from; if (to && l[1] && !l[1][1] && to < from) to = iso(y0 + 1, l[1]);
  return from && to && from >= date && from <= plus(date, 60) && to >= from && to <= plus(from, 40) ? { from, to } : null;
}
export const openOf = (notices, today) => notices.filter((x) => x.to >= today).sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : a.to < b.to ? -1 : a.to > b.to ? 1 : (b.units || 0) - (a.units || 0)));
export const ZONES = { 도심권: '종로구 중구 용산구', 서북권: '은평구 서대문구 마포구', 동북권: '성동구 광진구 동대문구 중랑구 성북구 강북구 도봉구 노원구', 서남권: '양천구 강서구 구로구 금천구 영등포구 동작구 관악구', 동남권: '서초구 강남구 송파구 강동구' };

/* ---------- 국토부 전월세 신고와 견주기 ---------- */
// 신고된 건물 이름이 단지 이름과 다른 곳. [이름, 동] — 지번으로만 신고된 곳은 동까지 본다
const DEALS = { 20000364: ['한강리슈빌|천호역한강'], 20000437: ['STAY1'], 20000413: ['도림브라보'], 20000544: ['코브|cove'], 20000613: ['송파해링턴'], 20000366: ['제이스타|^역세권청년주택$', '상봉동'], 20000359: ['영하우스'], 20000352: ['어바니엘|스타일충정로|더스타일하우스디센트럴'], 20000540: ['THESTUDIO163|더스튜디오163'], 20000417: ['와이엔타워|YNTOWER'], 20000618: ['브릭스'], 20000513: ['166'], 20000443: ['회기역하트리움'], 20000353: ['서교동효성'], 20000365: ['크리원'], 20000577: ['종암라온'], 20000479: ['코네스트|CONEST'], 20000552: ['루미노|umino'], 20000386: ['BX201|^\\(854-3\\)$', '봉천동'], 20000563: ['길동생활B'], 20000562: ['길동생활A'], 20000611: ['e\\.seo'], 20000370: ['^리스트강남'], 20000498: ['천호역효성'], 20000616: ['케이제이타워|^\\(50-5\\)$', '공항동'] };
export function isDeal(c, t) {
  if ((t.built || 0) < 2018) return false;
  const [re, umd] = DEALS[c.code] || [], k = core(c.name), a = norm(t.apt.replace(/\([^)]*\)/g, ''));
  return re ? (!umd || t.umd === umd) && new RegExp(re, 'i').test(t.apt.replace(/ /g, '')) : k.length > 1 && a.includes(k);
}
// 새 계약 가운데 서울시 표의 보증금과 0.3% 안쪽으로 같은 것의 월세 차이(신고 - 표)
export function gapsOf(c, deals) {
  const g = c.rows.filter((r) => r.dep && r.rent).map((r) => [r.dep / 1e4, r.rent / 1e4]);
  return deals.flatMap((t) => { const m = g.filter(([a]) => Math.abs(t.deposit - a) <= Math.max(1, a * 0.003)).map(([, r]) => t.rent - r); return m.length ? [m.reduce((a, b) => (Math.abs(b) < Math.abs(a) ? b : a))] : []; });
}
// 대표 유형과 같은 면적의 새 계약에서 보증금이 1,500만원 이상 다른 묶음끼리 잰 전환율(연 %)의 중앙값
export function rateOf(area, deals) {
  const d = deals.filter((t) => Math.abs(t.ar - area) <= 1.2), by = new Map(), rates = [];
  if (d.length < 8) return null;
  for (const t of d) { const k = t.ar.toFixed(1), m = by.get(k) || by.set(k, new Map()).get(k), q = `${t.deposit}|${t.rent}`; m.set(q, (m.get(q) || 0) + 1); }
  const size = (m) => [...m.values()].reduce((a, b) => a + b, 0), top = [...by.values()].reduce((a, m) => (size(m) > size(a) ? m : a)), g = [...top].sort((a, b) => b[1] - a[1]).slice(0, 7).filter(([, k]) => k > 1).map(([q]) => q.split('|').map(Number)).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  g.forEach(([d0, r0], i) => g.slice(i + 1).forEach(([d1, r1]) => { const x = ((r0 - r1) * 1200) / (d1 - d0); if (d1 - d0 >= 1500 && r0 > r1 && x >= 2.5 && x <= 8) rates.push(+x.toFixed(1)); }));
  return median(rates);
}
async function market(today = kst()) {
  const { GU, month } = await import('./sh_rent.mjs'), { dataKey } = await import('../posts/trades.mjs'), list = (await json('complexes.json', { rows: [] })).rows.filter((c) => c.rows.length), from = `${yearOf(today)}01`, to = today.slice(0, 7).replace('-', ''), yms = [], deals = {};
  for (let y = +from; y <= +to; y += y % 100 === 12 ? 89 : 1) yms.push(String(y));
  let key, got = 0;
  const read = async (gu, kind, ym) => {
    const hit = JSON.parse(await readFile(join(ROOT, `data/rtms_cache/${kind === 'offi' ? 'rentoffi' : 'rent'}_${GU[gu]}_${ym}.json`), 'utf8').catch(() => 'null'));
    if (hit?.v === 2 && (ym < to || hit.at === new Date().toISOString().slice(0, 10))) return hit.items;
    key ||= await dataKey();
    for (let i = 0; ; i++) try { const l = await month(GU[gu], ym, key, kind); got++; await sleep(200); return l; } catch (e) { if (!/HTTP 429/.test(e.message) || i === 4) throw e; await sleep(15e3); } // 오피스텔은 빨리 부르면 429
  };
  for (const gu of new Set(list.map((c) => c.gu))) { deals[gu] = []; for (const kind of ['apt', 'offi']) for (const ym of yms) deals[gu].push(...await read(gu, kind, ym)); }
  const own = new Map(list.map((c) => [c.code, deals[c.gu].filter((t) => !t.renewal && isDeal(c, t))])), fit = [], few = [], rate = [];
  for (const c of list) {
    const l = own.get(c.code), g = gapsOf(c, l), rep = repOf(c), r = rep && rateOf(areaOf(rep.type), l), { name } = nameOf(c.name);
    (g.length > 2 ? fit : few).push({ code: c.code, name, n: g.length, deals: l.length, ...(g.length > 2 && { gap: +median(g).toFixed(1) }) });
    if (r) rate.push({ code: c.code, name, rate: r });
  }
  const m = { at: kst(), from, to, fit: { n: fit.length, near: fit.filter((x) => Math.abs(x.gap) <= 2).length, deals: fit.reduce((t, x) => t + x.n, 0), rows: fit.sort((a, b) => a.gap - b.gap), few }, rate: { n: rate.length, mid: +median(rate.map((x) => x.rate)).toFixed(1), rows: rate.sort((a, b) => a.rate - b.rate) } };
  await writeFile(join(DIR, 'market.json'), JSON.stringify(m, null, 1));
  console.log(`전월세 신고 ${from}~${to}(새로 받은 달 ${got}) · 표와 보증금이 같은 새 계약 ${m.fit.deals}건, 단지 ${m.fit.n}곳, 월세 차이 2만원 이내 ${m.fit.near}곳 · 전환율 ${m.rate.mid}%(${m.rate.n}곳)`);
  console.log(`차이가 2만원을 넘는 곳: ${m.fit.rows.filter((x) => Math.abs(x.gap) > 2).map((x) => `${x.name} ${x.gap}(${x.n}건)`).join(', ') || '없음'}\n3건이 안 되는 곳: ${few.map((x) => `${x.name} ${x.n}/${x.deals}`).join(', ')}`);
}

/* ---------- 페이지가 쓰는 자료 한 벌 ---------- */
// Y(식에서 쓰는 이름):
//   rows    대표 원룸이 있는 단지 { code, name(역 + 이름), station, short, gu, zone, first(최초 모집공고일), scale(총 세대), type, room(원룸인가, 1.5룸이면 false), dep·rent·fee(만원), at1(보증금 1억원 기준 월세, 만원), raw(반올림하기 전), won(관리비, 원), couple(신혼부부 유형) 또는 null, home, tel }, 1억원 기준 월세가 낮은 순
//   none    대표 원룸을 정할 수 없는 단지 { code, name, why }(표가 없거나 전세뿐이거나 33㎡ 초과) · year 세는 해(1~3월에는 지난해)
//   notices 그해 민간임대 공고 { id, code, name, short, gu, date, weekday(공고 요일, 0 일~6 토), first(최초인가), units(예비자만이면 null), reserve, special·general(공고에 나눠 적힌 세대수, 없으면 null), from, to, start(접수 시작 요일), url } · add 그 가운데 추가모집 · firsts 최초모집
//   open    오늘 기준 접수가 끝나지 않은 공고(시작이 빠른 순) · thu 다음 목요일(오늘이 목요일이면 오늘)
//   again   그해 추가모집을 단지마다 모은 것 { code, name, short, gu, n, sum(모집 세대 합), list }, 많이 나온 순
//   zones   권역 { name, gus, rows } · m market.json · at 서울시 자료를 받은 날 · bad 읽지 못한 것(점검이 알린다)
//   med(조건?) 1억원 기준 월세의 중앙값(만원, 반올림) · count(조건) 단지 수 · mid(배열) 중앙값 · special { n, mid }(대표 원룸에서 특별공급이 낮은 정도) · by(이름) 한 단지 · sum(배열, 식)
export function build({ complexes, notices, market: m, today }) {
  const bad = [], year = yearOf(today), rows = [], none = [], list = complexes.rows.filter((c) => c.gu), zoneOf = (gu) => Object.keys(ZONES).find((z) => ZONES[z].split(' ').includes(gu));
  for (const c of list) {
    const r = repOf(c), id = { code: c.code, ...nameOf(c.name) }, why = !c.rows.length ? '임대료 표 없음' : !r ? (c.rows.some((x) => x.kind === '일반공급' && x.dep && x.rent) ? '청년이 신청하는 일반공급 없음' : '일반공급 월세 없음') : areaOf(r.type) > 33 && r.form !== '원룸' ? `대표 유형 ${r.type}` : null; // 「35형」 원룸처럼 계약면적으로 부르는 이름이 있어 원룸이라고 적힌 것은 남긴다
    if (why) { none.push({ code: c.code, name: id.name, why }); continue; }
    const dep = man(r.dep), rent = man(r.rent), x = { ...id, gu: c.gu, zone: zoneOf(c.gu), first: c.first, scale: +c.scale?.match(/총\s*([\d,]+)/)?.[1].replace(/,/g, '') || null, type: r.type, dep, rent, room: isRoom(r), fee: r.fee ? man(r.fee) : null, at1: at1(r.dep / 1e4, r.rent / 1e4), raw: even(r.dep / 1e4, r.rent / 1e4), won: r.fee || null, couple: coupleOf(c), home: c.home, tel: c.tel };
    if (!x.zone || !/^\d{4}-\d\d-\d\d$/.test(x.first || '') || !x.scale) bad.push(`단지 ${c.code} ${c.name}: 구·최초 모집공고일·세대수를 읽지 못함`);
    rows.push(x);
  }
  rows.sort((a, b) => a.at1 - b.at1 || (a.name < b.name ? -1 : 1));
  const all = notices.rows.filter((r) => !r.pub && r.date <= today && (r.date >= `${year}-01-01` || r.date >= plus(today, -100))).map((r) => {
    const code = codeOf(r.title, list), c = list.find((x) => x.code === code), u = unitsOf(r.text), d = datesOf(r.text, r.date), first = /최초/.test(r.title), miss = [!c && '단지', !u && '세대수', !d && '접수일', !first && !/추가/.test(r.title) && '최초·추가'].filter(Boolean);
    if (miss.length) bad.push(`공고 ${r.boardId} ${r.title}: ${miss.join('·')}를 읽지 못함`);
    return { id: r.boardId, code, ...(c ? (({ name, short }) => ({ name, short }))(nameOf(c.name)) : { name: r.title, short: r.title }), gu: c?.gu || null, date: r.date, weekday: weekday(r.date), first, units: u?.units ?? null, reserve: !!u?.reserve, special: u?.special ?? null, general: u?.general ?? null, from: d?.from || null, to: d?.to || null, start: d ? weekday(d.from) : null, url: `https://soco.seoul.go.kr/youth/bbs/BMSR00015/view.do?boardId=${r.boardId}&menuNo=400008` };
  });
  const mine = all.filter((x) => x.date.startsWith(`${year}-`)), add = mine.filter((x) => !x.first), sum = (l, f) => l.reduce((t, x) => t + f(x), 0), again = Object.values(Object.groupBy(add.filter((x) => x.code), (x) => x.code)).map((l) => ({ code: l[0].code, name: l[0].name, short: l[0].short, gu: l[0].gu, n: l.length, sum: sum(l, (x) => x.units || 0), list: [...l].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id)) })).sort((a, b) => b.n - a.n || b.sum - a.sum || (a.name < b.name ? -1 : 1));
  const by = (k) => { const l = rows.filter((x) => [x.name, x.short, x.code].includes(k)), q = l.length ? l : rows.filter((x) => x.name.includes(k)); if (q.length !== 1) throw new Error(`단지 「${k}」 ${q.length}곳`); return q[0]; };
  return { today, at: [complexes.at, notices.at].sort()[0], year, rows, none, notices: mine, add, firsts: mine.filter((x) => x.first), open: openOf(all, today), thu: nextThu(today), again, zones: Object.entries(ZONES).map(([name, g]) => ({ name, gus: g.split(' ').filter((x) => rows.some((r) => r.gu === x)), rows: rows.filter((r) => r.zone === name) })), m, bad, sum, by, med: (f = () => true) => { const v = median(rows.filter(f).map((x) => x.raw)); return v === null ? null : Math.round(v); }, mid: median, special: specialOf(list), count: (f = () => true) => rows.filter(f).length };
}
export async function youthData(today = kst()) {
  const [complexes, notices, m] = await Promise.all([json('complexes.json', { rows: [] }), json('notices.json', { rows: [] }), json('market.json', null)]);
  return build({ complexes, notices, market: m, today });
}

/* ---------- 점검(네트워크 없음) ---------- */
async function check() {
  { const q = (form, units) => ({ kind: '일반공급', form, type: '20', who: '청년', units, dep: 1e8, rent: 4e5 }), of = (...rows) => repOf({ rows })?.form; assert.deepEqual([of(q('원룸', 5), q('1.5룸', 9)), of(q('복층형', 9), q('원룸', 5)), of(q('1.5룸', 9), q('투룸', 3))], ['원룸', '복층형', '1.5룸']); }
  // 월세 맞춤과 요일
  assert.deepEqual([at1(10000, 37), at1(5300, 42.6), at1(14400, 18.4), at1(8000, 57)], [37, 24, 36, 49]);
  assert.deepEqual([weekday('2026-12-24'), weekday('2026-12-28'), nextThu('2026-12-26'), nextThu('2026-12-31'), nextThu('2027-01-01')], [4, 1, '2026-12-31', '2026-12-31', '2027-01-07']);
  assert.deepEqual([yearOf('2026-12-26'), yearOf('2027-01-20'), yearOf('2027-04-01')], [2026, 2026, 2027]);
  { const u = { form: '원룸', type: '19', who: '청년' }, l = [[{ ...u, kind: '일반공급', units: 5, dep: 1e8, rent: 4e5 }, { ...u, kind: '특별공급', units: 2, dep: 9e7, rent: 3e5 }], [{ ...u, kind: '일반공급', units: 5, dep: 1e8, rent: 4e5 }]].map((rows) => ({ rows })); assert.deepEqual(specialOf(l), { n: 1, mid: 14 }); }
  // 이름
  assert.deepEqual(['공덕역 e·seo(이서)', '연신내역 루미노 816(Lumino 816)', '길동역 길동생활A동'].map((x) => nameOf(x).station), ['공덕역', '연신내역', '길동역']);
  assert.equal(nameOf('연신내역 루미노 816(Lumino 816)').short, '루미노 816');
  // 공급호수: 앞의 「총 ○세대 중」을 세지 않는다
  const u = (t) => { const x = unitsOf(`■공급호수 : ${t} ⏎ ■청약신청`); return x && [x.units, x.reserve]; };
  assert.deepEqual([u('총 299세대 중 금회 추가모집 공공지원민간임대 5세대 (특별공급 2세대, 일반공급 3세대)'), u('총 589세대 중 공공지원민간임대 438세대 중 39세대 (특별공급 10세대, 일반공급 29세대) 및 예비자 모집'), u('총 724세대 중 금회 추가모집 공공지원민간임대 예비자 모집'), u('총480세대 중금회 공공지원민간임대 1,008세대(일반공급)'), u('추후 안내')], [[5, false], [39, true], [null, true], [1008, false], null]);
  assert.deepEqual([unitsOf('■공급호수 : 총 265세대 중 금회 추가공급 공공지원민간임대 3세대 (특별공급 2세대, 일반공급 1세대) ⏎'), unitsOf('■공급호수 : 총 9세대 중 3세대 (특별공급 2세대) ⏎')], [{ units: 3, reserve: false, special: 2, general: 1 }, { units: 3, reserve: false }]);
  // 접수일: 하루, 연말을 넘김, 끝에 해가 있음, 없는 날, 공고일과 동떨어진 날
  const d = (t, on = '2026-12-24') => { const x = datesOf(`■청약신청 : ${t} ⏎ ■당첨자 발표 : 27. 1. 5.`, on); return x && `${x.from}~${x.to}`; };
  assert.deepEqual([d('‘26. 12. 28. (월) 09:00 ~ 12. 30. (수) 23:00'), d('‘26. 12. 28. (월) 10:00 ~ 17:00'), d('’26. 12. 30. (수) ~ 01. 02. (토)'), d('12. 30. ~ ‘27. 1. 2.'), d('01. 06. (수) ~ 01. 08. (금)'), d('9.9.(수)~9.10.(목)', '2026-09-03'), d('‘26. 13. 40.'), d('‘24. 12. 28.'), d('추후 안내')], ['2026-12-28~2026-12-30', '2026-12-28~2026-12-28', '2026-12-30~2027-01-02', '2026-12-30~2027-01-02', '2027-01-06~2027-01-08', '2026-09-09~2026-09-10', null, null, null]);
  // 표 읽기: 청년만 신청하는 유형에서 세대가 가장 많은 것, 셰어형과 월세 없는 줄은 뺀다
  const R = (type, who, units, dep, rent, form = '원룸', kind = '일반공급') => ({ kind, form, type, who, units, dep: dep * 1e4, rent: rent * 1e4, fee: 9e4 });
  const c1 = { code: '1', name: '천호역 가나다(ABC)', gu: '강동구', first: '2021-05-04', scale: '총 299 세대 (…)', rows: [R('17A', '청년', 10, 5000, 40), R('17B', '청년', 30, 10000, 30), R('16', '청년', 90, 100, 1, '셰어'), R('19', '청년, 신혼부부', 80, 9000, 35), R('36', '신혼부부', 20, 12000, 50), R('18', '청년', 200, 5000, 20, '원룸', '특별공급'), R('20', '청년', 99, 20000, 0)] };
  const c2 = { ...c1, code: '2', name: '용산역 라마바', gu: '용산구', first: '2024-05-04', rows: [R('43A', '청년', 10, 9000, 80, '1.5룸')] }, c3 = { ...c1, code: '3', name: '상봉역 사아자', gu: '중랑구', rows: [] }, c4 = { ...c1, code: '4', name: '길동역 차카타', first: '2025-01-07', rows: [R('17', '청년,신혼부부', 10, 5000, 60)] };
  assert.deepEqual([repOf(c1).type, coupleOf(c1).type, repOf(c4).type, repOf(c3)], ['17B', '19', '17', null]);
  const N = (boardId, date, title, units, days) => ({ boardId, date, title: `[민간임대] ${title}`, pub: false, text: `■공급호수 : 총 299세대 중 금회 추가모집 ${units} ⏎ ■청약신청 : ${days} ⏎ ` }), notices = { at: '2026-12-26', rows: [N(1, '2026-12-24', '천호역 가나다 추가모집공고', '5세대', '‘26. 12. 28. (월) ~ 12. 30. (수)'), N(2, '2026-12-17', '천호역 가나다 추가모집공고', '예비자 모집', '‘26. 12. 21. (월)'), N(3, '2026-12-22', '길동역 차카타 최초모집공고', '9세대', '‘27. 1. 4. (월) ~ 1. 6. (수)')] };
  const at = (today, more = []) => build({ complexes: { at: '2026-12-25', rows: [c1, c2, c3, c4] }, notices: { ...notices, rows: [...notices.rows, ...more] }, market: { rate: { mid: 4.8 } }, today }), Y = at('2026-12-26');
  assert.deepEqual([Y.bad, Y.at, Y.rows.map((x) => [x.short, x.at1]), Y.none.map((x) => x.code), Y.med(), Y.med((x) => x.first > '2030'), Y.by('차카타').code, Y.add.length, Y.firsts.length, Y.again[0].n], [[], '2026-12-25', [['가나다', 30], ['차카타', 40]], ['2', '3'], 35, null, '4', 2, 1, 2]);
  assert.throws(() => Y.by('없는 곳'), /0곳/);
  // 읽지 못한 공고는 조용히 넘어가지 않는다
  assert.equal(at('2026-12-26', [N(4, '2026-12-24', '모르는역 처음보는단지 추가모집공고', '추후', '추후')]).bad.length, 1);
  // 접수 전 → 접수 중 → 끝남
  assert.deepEqual([Y, at('2026-12-28'), at('2026-12-31'), at('2027-01-07')].map((y) => y.open.map((x) => x.id)), [[1, 3], [1, 3], [3], []]);
  const { YBLOCKS, bandsOf } = await import('./youth_blocks.mjs'), draw = (k, y, b = {}) => YBLOCKS[k]({ Y: y, d: {} }, { block: k, ...b });
  assert.ok(draw('yopen', Y).includes('12월 28일') && !draw('yopen', Y).includes('접수 중') && draw('yopen', at('2026-12-28')).includes('<b>접수 중</b>') && /1월 7일.*오늘, 목요일.*지금 접수를 앞둔 공고가 없습니다/s.test(draw('yopen', at('2027-01-07'))));
  assert.deepEqual([(draw('yweek', Y).match(/class="t"/g) || []).length, bandsOf([{ at1: 8 }, { at1: 10 }, { at1: 59 }, { at1: 60 }, { at1: 87 }]).map(([i, l]) => [i, l.length])], [2, [[0, 1], [1, 1], [5, 1], [6, 2]]]);
  assert.ok(/class="u">가나다/.test(draw('ybands', Y)) && /<li>차카타/.test(draw('ybands', Y)) && /신혼부부 <span class="az-nw">보증금 /.test(draw('ytable', Y)) && draw('yagain', Y).includes('예비'));
  // 실제 계약과 견주기
  const T = (deposit, rent, more) => ({ apt: '가나다', umd: '천호동', built: 2021, ar: 17.2, deposit, rent, ...more }), deals = [...Array(5).fill(T(10000, 31)), ...Array(5).fill(T(5000, 51)), T(7000, 40)];
  assert.deepEqual([isDeal(c1, T(1, 1)), isDeal(c1, T(1, 1, { built: 2010 })), isDeal({ code: '20000386', name: 'BX201' }, T(1, 1, { apt: '(854-3)', umd: '봉천동' })), isDeal({ code: '20000386', name: 'BX201' }, T(1, 1, { apt: '(854-3)', umd: '신림동' }))], [true, false, true, false]);
  assert.deepEqual([gapsOf(c1, deals).filter((x) => x === 1).length, gapsOf(c1, deals).length, rateOf(17, deals)], [5, 10, 4.8]);
  console.log('youth 점검 통과');
}

if (process.argv[1]?.endsWith('youth.mjs')) {
  const a = process.argv.slice(2);
  (async () => { // 맨 바깥에서 await하면 --check가 부르는 youth_blocks → hub.mjs → 이 파일이 서로를 기다린다
  if (a.includes('--fetch')) await fetchAll(a.includes('--recent'));
  if (a.includes('--daily')) await fetchAll('daily');
  if (a.includes('--market')) await market();
  if (a.includes('--check')) await check();
  if (a.includes('--table')) for (const x of (await json('complexes.json', { rows: [] })).rows) { const g = x.rows.filter((r) => r.kind === '일반공급'); console.log([x.code, x.gu, x.name, x.first, x.scale, `특${x.special} 일${x.general} 줄${x.rows.length}`, g[0] ? `${g[0].type} ${g[0].dep}/${g[0].rent}/${g[0].fee}` : '-'].join(' | ')); }
  })().catch((e) => { console.error(e); process.exitCode = 1; });
}
