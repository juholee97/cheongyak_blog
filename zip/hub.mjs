// 지역 페이지(개편 시안, docs/claude/auleezip-rebuild.md) — 글은 zip/hubs/<key>.json에 손으로 쓰고, 표·그림·「지금 넣을 수 있는 공고」는 청약홈 자료에서 뽑는다.
// node zip/hub.mjs <key> --preview   preview/rebuild_20261224/<key>.html (혼자 열리는 파일)
// node zip/hub.mjs <key> --lint      글의 숫자·주장·링크·금지 표현 검사(--date YYYY-MM-DD: 그날 기준)
// node zip/hub.mjs <key> --shot      미리보기를 390·768·1024·1400 폭으로 찍고 가로 넘침을 잰다
// node zip/hub.mjs <key> --check     렌더·검사 코드 자체 점검
// 올리는 쪽(zip/front.mjs innerPage)은 open()으로 만들고 lint()가 비어 있을 때만 쓴다. CSS는 zip/inner.css, 틀은 zip/site.mjs INNER_TEMPLATE. 매일 다시 만드는 지역은 front.mjs HUBS_LIVE.
//
// 글 자료(JSON):
//   slug           워드프레스 주소(한글 — 영문만 있는 페이지 주소는 티스토리 달력이 버린다). title·description은 검색 제목·설명
//   match·not      이 지역 공고인지 보는 정규식(주소). 이름만 같은 다른 지역(금천구 시흥동)을 not으로 뺀다
//   alias          이름이 바뀐 재공고 { 뒤 공고: 처음 공고 }
//   receipt        자료의 접수일이 사전청약 당첨자 몫일 때 공고문에서 확인한 { start, end, rows: [[이름, 날짜]] , cite: [글 키, 그대로 옮긴 글] }
//   groups         공고 묶음 — 표와 식(G.이름)에서 쓴다
//   p84            84㎡ 대표 분양가에서 뺄 주택형 { 공고: { drop: ["084.9695P"] } } — 몇 세대뿐인 펜트하우스가 최고가일 때. 이 지역 페이지의 그림·표·식·머리 숫자에 모두 같은 값을 쓴다
//   chartNot       84㎡ 분양가 그림에서 뺄 공고번호 [번호] — 사전청약의 추정 분양가, 한두 세대짜리 잔여 모집. 뺀 까닭은 그림 주석에 적는다
//   resale         분양 뒤 실거래 { sgg, from, to, rows: [{ no, kind: apt|silv, apt }] }. 표 블록 없이 식에서만 써도 되고, 84㎡가 있는 무순위 공고도 된다
//   dong           동네별 84㎡ 매매 { sgg, from, to } — 블록 dong과 식 DONG에서 쓴다. resale이 없어도 된다
//   블록           open · area · units · result · resale · price · lotto(무순위 공고 표, rows: [공고번호]) · dong(동네별 실거래, rows: [[동 이름, 곁에 적을 말]] — 적은 순서 그대로)
//   lead·sections  글. 문장의 숫자는 모두 nums·cite·ref에 있어야 한다(아래 lint)
//     nums   [[보이는 글자, 식]]  식은 청약홈 기록에서 계산: r(번호)·G.묶음·sum·p(번호, ㎡)·T(번호, ㎡)·won·ym·md·resale(번호)·DEAL(번호: resale 설정의 단지, 분양가와 견주지 않은 84㎡ 거래)·OPEN·RATED·DONG(동 이름) → { n, mid, top 가장 비싼 거래, direct 뺀 직거래 수 }
//            ·LOT(이 지역 무순위 가운데 신청 기록이 있는 공고, 신청 많은 순)·LOTALL(전국)·RATEDALL(전국 분양 공고 1순위, 경쟁률 높은 순). 예: LOTALL.slice(0, 12).filter(x => LOT.includes(x)).length
//     claims [식]                 숫자가 없는 주장(「모두」·「가장」)을 참/거짓으로 확인. 새 공고가 나와 사실이 바뀌면 여기서 걸린다
//     cite   [[보이는 글자, 글 키, 그대로 옮긴 글]]  검증을 마친 우리 글(data/zip_deep)에만 있는 사실
//     ref    [[보이는 글자, 자료 이름, 원문에서 확인한 내용]]  공고문·법령·기관 발표에서 직접 확인한 사실. 자료 이름은 sources에 있어야 하고, 보이는 숫자는 확인한 내용에도 있어야 한다
//     until  날짜가 지나면 틀리는 글에 단다(그날까지 보인다). 문단은 { p: 글, until, after?: 그 뒤에 대신 넣을 글, nums·claims·cite·ref?: 보일 동안만 쓰는 근거 },
//     when   그날 자료로 갈리는 글에 단다: 식이 참일 때만 보인다(예: "OPEN.length === 0"). 꼴은 until과 같고, 거짓이면 else를 넣거나 뺀다. until보다 먼저 본다
//            절은 { h, body, …, until, after?: 대신 넣을 절 }. after가 없으면 빠진다. 렌더와 lint는 그날 맞는 쪽만 본다(atDate)
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { esc } from '../posts/weekly.mjs';
import { BANNED } from '../posts/check.mjs';
import { won } from './timeline.mjs';
import { deepUrl, PATH_RE } from './deep.mjs';
import { load, records, receiptOf, stateOf, is84 } from './apply_data.mjs';
import { cut, kindOf, price, priceOf, receiptInfo, innerShell } from './home.mjs'; // home.mjs도 이 파일을 읽는다(돌고 도는 import) — 함수 안에서만 쓰고 맨 바깥에서 부르지 않는다
import { ROOT } from '../tistory/common.mjs';

const OUT = join(ROOT, 'preview/rebuild_20261224');
const FAMILY = /우리 가족|우리 아기|우리 아이|아기와 |예비 신혼부부인|우리 기준|우리 부부|아기 계획/, MEDIA = /유튜브|영상|채널|출연자|자막|구독|조회수|외부 분석/, CASUAL = /(해요|에요|예요|세요|어요|아요|네요|죠)[.!?]/, FORECAST = /오를 것|내릴 것|상승할|하락할|전망입니다|예상됩니다/;
const kst = () => new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10);
const n = (v) => v.toLocaleString('ko-KR'), dot = (d) => `${+d.slice(0, 4)}.${+d.slice(5, 7)}`;
const md = (d) => `${+d.slice(5, 7)}월 ${+d.slice(8, 10)}일`, ym = (d) => `${+d.slice(0, 4)}년 ${+d.replace('-', '').slice(4, 6)}월`, day = (d) => `${md(d)}(${'일월화수목금토'[new Date(`${d}T00:00:00Z`).getUTCDay()]})`;
const sum = (a, f) => a.reduce((t, x) => t + f(x), 0), median = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
// 경쟁률: 10 미만은 소수 둘째 자리(0.13과 0.34가 갈리게), 그 위는 첫째 자리
export const rateText = (r) => `${r < 10 ? r.toFixed(2) : n(+r.toFixed(1))}대 1`;

// 분양 뒤 84㎡ 실거래(국토교통부, data/rtms_cache): 해제·직거래를 빼고, 거래마다 같은 전용면적 주택형의 최고 분양가를 뺀 값의 중앙값
export function resaleOf(rec, items) {
  const v = items.filter((x) => !x.cancelled && !x.direct && is84(x.ar)).map((x) => ({ ...x, base: rec.types.find((t) => Math.abs(t.area - x.ar) < 0.0051)?.price })).filter((x) => x.base);
  return v.length ? { n: v.length, mid: median(v.map((x) => x.amount)), diff: median(v.map((x) => x.amount - x.base)), below: v.filter((x) => x.amount < x.base).length } : { n: 0 };
}
// 동네별 84㎡ 매매: 해제·직거래를 뺀 건수와 중앙값
export function dongOf(items) { const all = items.filter((x) => !x.cancelled && is84(x.ar)), v = all.filter((x) => !x.direct).map((x) => x.amount), direct = all.length - v.length; return v.length ? { n: v.length, mid: median(v), top: Math.max(...v), direct } : { n: 0, direct }; }
// rows: 「종류|단지」 → 거래(resale), dong: 동 이름 → 매매(dong)
async function trades({ resale, dong }) {
  const dir = join(ROOT, 'data/rtms_cache'), files = await readdir(dir), out = { rows: new Map(), dong: new Map(), at: [] };
  const read = async (kind, cfg, to, keyOf) => {
    for (const f of files) {
      const m = f.match(new RegExp(`^${kind}_${cfg.sgg}_(\\d{6})\\.json$`));
      if (!m || m[1] < cfg.from || m[1] > cfg.to) continue;
      const j = JSON.parse(await readFile(join(dir, f), 'utf8'));
      out.at.push(j.at);
      for (const x of j.items) { const k = keyOf(x); if (to.has(k)) to.get(k).push(x); else to.set(k, [x]); }
    }
  };
  for (const kind of new Set((resale?.rows || []).map((x) => x.kind))) await read(kind, resale, out.rows, (x) => `${kind}|${x.apt}`);
  if (dong) await read('apt', dong, out.dong, (x) => x.umd);
  out.at.sort();
  return out;
}

// 그날 보일 글만 남긴 자료(until·after, 꼴은 맨 위 설명). 보이는 문단이 들고 있던 근거는 그 절의 근거로 합친다
// holds: when 식이 그날 자료에서 참인지 보는 함수(open이 넣어 준다)
export function atDate(raw, today, holds = () => true) {
  // null = 조건 없음, true = 보임, 그 밖 = 대신 넣을 글(없으면 빈 배열)
  const state = (x) => {
    if (x.until && !/^\d{4}-\d\d-\d\d$/.test(x.until)) throw new Error(`until은 YYYY-MM-DD: ${x.until}`);
    if (!x.until && !x.when) return null;
    if (x.when && !holds(x.when)) return x.else ? [x.else] : [];
    return x.until && today > x.until ? (x.after ? [x.after] : []) : true;
  };
  const part = (s, k) => {
    const out = { ...s };
    out[k] = s[k].flatMap((x) => {
      const st = state(x);
      if (st === null) return [x];
      if (st !== true) return st;
      const { p, until, after, when, else: other, nums, claims, cite, ref, ...rest } = x;
      for (const [e, v] of Object.entries({ nums, claims, cite, ref })) if (v) out[e] = [...(out[e] || []), ...v];
      return [p ?? rest];
    });
    return out;
  };
  return { ...raw, lead: part(raw.lead, 'p'), sections: raw.sections.flatMap((s) => { const st = state(s); return st === null || st === true ? [s] : st; }).map((s) => part(s, 'body')) };
}

// 84㎡ 대표 분양가에서 뺄 주택형(자료의 p84)이 있으면 뺀 최고가를 단 사본. 원본 기록은 첫 화면·전국 결과도 쓰므로 바꾸지 않는다. 세대수는 그대로 둔다
function own84(x, off) {
  if (!off) return x;
  const types = x.types.map((t) => (off.includes(t.ty) ? { ...t, drop: true } : t)), t = types.filter((q) => !q.drop && is84(q.ty) && q.price).sort((a, b) => b.price - a.price)[0];
  return { ...x, types, p84: t ? { price: t.price, ty: t.ty } : null };
}
// 지역 자료 한 벌: 공고 고르기 → 재공고 표시 → 묶음 → 식에서 쓸 이름들
export function contextOf(d, all, trade, today) {
  const re = new RegExp(d.match), not = d.not && new RegExp(d.not), list = all.filter((x) => re.test(x.address) && !(not && not.test(x.address)) && !x.rent).map((x) => (d.alias?.[x.no] ? { ...x, repeatOf: d.alias[x.no] } : x)).map((x) => own84(x, d.p84?.[x.no]?.drop));
  const by = new Map(list.map((x) => [x.no, x])), r = (no) => { const x = by.get(no); if (!x) throw new Error(`이 지역 공고에 없는 번호 ${no}`); return x; };
  const G = Object.fromEntries(Object.entries(d.groups).map(([k, nos]) => [k, nos.map(r)]));
  const receipt = (x) => d.receipt?.[x.no] || receiptOf(x), OPEN = list.filter((x) => ['접수 전', '접수 중'].includes(stateOf(x, today, receipt(x)))).sort((a, b) => (receipt(a).start < receipt(b).start ? -1 : 1));
  const p = (no, m2) => Math.max(...r(no).types.filter((t) => !t.drop && (m2 === 84 ? is84(t.ty) : Math.floor(t.area) === m2)).map((t) => t.price));
  const resale = (no) => { const c = (d.resale?.rows || []).filter((x) => x.no === no); if (!c.length) throw new Error(`resale 설정에 없는 공고 ${no}`); return resaleOf(r(no), c.flatMap((x) => trade.rows.get(`${x.kind}|${x.apt}`) || [])); };
  const DEAL = (no) => dongOf((d.resale?.rows || []).filter((x) => x.no === no).flatMap((x) => trade.rows.get(`${x.kind}|${x.apt}`) || []));
  const DONG = (umd) => { if (!d.dong) throw new Error('dong 설정이 없음'); return dongOf(trade.dong.get(umd) || []); };
  const RATED = list.filter((x) => x.src === 'apt' && x.special === '일반' && !x.repeatOf && x.first), T = (no, m2) => r(no).types.find((t) => Math.floor(t.area) === m2);
  const LOTALL = all.filter((x) => x.src === 'remndr' && x.first).map((x) => by.get(x.no) || x).sort((a, b) => b.first.req - a.first.req), LOT = LOTALL.filter((x) => by.has(x.no));
  const RATEDALL = all.filter((x) => x.src === 'apt' && x.special === '일반' && !x.rent && x.first).sort((a, b) => b.first.rate - a.first.rate);
  return { d, list, r, G, OPEN, RATED, RATEDALL, LOT, LOTALL, receipt, p, resale, DEAL, DONG, T, today, trade, sum, won, md, ym, day, n, max: Math.max, min: Math.min };
}
const NAMES = ['r', 'G', 'OPEN', 'RATED', 'RATEDALL', 'LIST', 'LOT', 'LOTALL', 'p', 'T', 'resale', 'DEAL', 'DONG', 'sum', 'won', 'md', 'ym', 'day', 'max', 'min', 'TODAY', 'RS', 'RS_AT'];
// 식은 이 저장소의 zip/hubs/*.json에 우리가 쓴 것만 넣는다(밖에서 온 글자를 계산하지 않는다)
const evalIn = (cx, expr) => new Function(...NAMES, `return (${expr})`)(cx.r, cx.G, cx.OPEN, cx.RATED, cx.RATEDALL, cx.list, cx.LOT, cx.LOTALL, cx.p, cx.T, cx.resale, cx.DEAL, cx.DONG, sum, won, md, ym, day, Math.max, Math.min, cx.today, cx.d.resale || cx.d.dong, cx.trade.at);
// 계산 값이 보이는 글자와 같은가: 글자면 그대로, 수면 단위(억·만원 / 대 1 / 그 밖)에 맞춰 본다
export function sameShown(shown, v) {
  if (typeof v === 'string') return v === shown;
  if (typeof v !== 'number' || !Number.isFinite(v)) return false;
  if (/[억만]/.test(shown)) return shown.replace(/원$/, '') === won(Math.abs(v)).replace(/원$/, '');
  const m = shown.match(/[\d,]+(?:\.(\d+))?/);
  return !!m && Number(m[0].replace(/,/g, '')) === Number(v.toFixed(m[1]?.length || 0));
}

const LINK = /\[\[l:([^\[\]|]+)\|([\w-]+)\]\]/g, HL = /\[\[([yrg]):([^\[\]]+)\]\]/g;
const plain = (t) => t.replace(LINK, '$1').replace(HL, '$2');
// 줄 끝에서 갈라지면 읽기 나쁜 것(4억 / 7,048만원, 1월 / 4일, 0.13대 / 1, A- / 10블록, 59 / ㎡)은 한 덩어리로 묶는다
const nowrap = (h) => h.split(/(<[^>]+>)/).map((x) => (x.startsWith('<') ? x : x.replace(/\d+억 [\d,]+만원?~?|\d+월 \d+일|[\d,.]+대 1|[A-Z]-\d+(?:블록)?|[\d.]+㎡당?/g, (m) => `<span class="az-nw">${m}</span>`))).join('');
const inline = (t, d) => nowrap(esc(t).replace(LINK, (_, s, k) => `<a href="${esc(d.live[k])}">${s}</a>`).replace(HL, (_, c, s) => `<mark class="az-hl ${c}">${s}</mark>`));

// 표: 머리 [이름, …], 줄은 칸 배열 또는 { group }(묶음 이름 줄). 첫 칸만 글자, 나머지는 숫자 칸. 휴대폰에서도 접지 않는다(3~4칸, 덧붙는 말은 small로 아래 줄). wide: 칸 너비(%) — inner.css의 기본 너비가 맞지 않는 표만
const grid = (cap, head, rows, wide) => `<table class="tb c${head.length}"><caption>${cap}</caption>${wide ? `<colgroup>${wide.map((w) => `<col style="width:${w}%">`).join('')}</colgroup>` : ''}<thead><tr>${head.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.map((x) => (x.group ? `<tr class="g"><th scope="colgroup" colspan="${head.length}">${x.group}</th></tr>` : `<tr>${x.map((c) => `<td>${c}</td>`).join('')}</tr>`)).join('')}</tbody></table>`;
const sm = (t) => `<small>${t}</small>`, nw = (t) => `<span class="az-nw">${t}</span>`, bare = (v) => won(v).replace('원', '');
const rateCell = (x) => (x.under ? `<b class="u">${rateText(x.first.rate)}</b>` : rateText(x.first.rate)); // 노란 바탕 = 1순위 미달
const nameOf = (cx, x) => { const t = esc(cx.d.short[x.no] || x.name), u = cx.d.live[x.no]; return u ? `<a href="${esc(u)}">${t}</a>` : t; };

/* ---------- 그림 ---------- */
// 공식 조감도·투시도(data/zip_views.json)와 직접 모은 큰 그림(data/zip_front_photos/index.json). 그림마다 출처를 함께 적는다.
// { 공고번호: { url: 사이트에 올라간 주소(없으면 null), local: 미리보기 폴더에서 본 길, credit, label, w, h } }. 큰 그림의 url은 지역 페이지에서만 sitePictures()가 더한다
const PHOTOS = 'data/zip_front_photos', SKIP = new Set(['2026910280', '2026910283', '2026910281']); // 지도 2장, 글자표가 붙은 그림 1장
export async function loadPictures(root = ROOT) {
  const read = async (f) => JSON.parse(await readFile(join(root, f), 'utf8').catch(() => '{}')), [views, photos] = await Promise.all([read('data/zip_views.json'), read(`${PHOTOS}/index.json`)]), out = {};
  const put = (no, v, local, url, w, h) => { if (!SKIP.has(no)) out[no] = { url, local, w, h, label: v.label || '조감도', credit: `${v.label || '조감도'} · ${v.site || (/lh\.or\.kr/.test(v.page || '') ? 'LH 청약플러스 공고' : '분양 홈페이지')}` }; };
  for (const [no, v] of Object.entries(photos)) if (v?.file) put(no, v, `../../${PHOTOS}/${v.file}`, null, v.w, v.h);
  for (const [no, v] of Object.entries(views)) if (v?.file) put(no, v, `../../${v.file}`, v.url || out[no]?.url || null, 800, 500);
  return out;
}
// 사이트에 올려 둔 큰 그림의 주소(data/zip_front_media.json — front.mjs mediaFor가 적는다)를 더한다. 조감도 장부에 주소가 있는 공고는 그대로 둔다. set: [폭, 높이, 주소] 768px부터
export async function sitePictures(pics, root = ROOT) {
  const media = JSON.parse(await readFile(join(root, 'data/zip_front_media.json'), 'utf8').catch(() => '{}'));
  for (const [no, p] of Object.entries(pics)) { const set = p.url ? [] : (media[no]?.sizes || []).filter(([w]) => w >= 768); if (set.length) { const [w, h, url] = set.at(-1); Object.assign(p, { url, w, h, set }); } }
  return pics;
}
// 화면에 넣을 그림. at: 'local'(미리보기) | 'url'(사이트). 사이트에 없는 그림은 사이트 본문에 넣지 않는다
export function pictureOf(pics, no, at = 'url') { const p = pics?.[no]; return p?.[at] ? { ...p, src: p[at] } : null; }
export const pictureTag = (p, alt, first) => `<img src="${esc(p.src)}" width="${p.w}" height="${p.h}" alt="${esc(alt)}"${p.set?.length > 1 && p.src === p.url ? ` srcset="${p.set.map(([w, , u]) => `${esc(u)} ${w}w`).join(', ')}" sizes="${first ? '100vw' : '(min-width: 900px) 58vw, 50vw'}"` : ''}${first ? ' fetchpriority="high"' : ' loading="lazy" decoding="async"'}>`;
// 그림에 붙일 이름: 공고 이름에서 괄호와 「추가입주자모집공고」 같은 꼬리를 뗀다
const plainName = (x) => cut(x.name).replace(/\s*(신혼희망타운)?\s*(잔여세대)?\s*추가\s*입주자\s*모집공고$/, '');

/* ---------- 머리에 세울 숫자 ---------- */
const when = (d, today) => (d.slice(0, 4) === today.slice(0, 4) ? md(d) : `${+d.slice(0, 4)}년 ${md(d)}`);
// 가장 최근 84㎡ 분양가(같은 날 여러 공고면 범위)와 결과가 나온 최근 다섯 공고. 첫 화면의 지역 칸과 같은 기준
export function nowOf(cx) {
  const sale = chartRows(cx), day = sale.at(-1)?.date, latest = sale.filter((x) => x.date === day), ps = latest.map((x) => x.p84.price);
  const rated = cx.RATED.filter((x) => receiptOf(x)?.end < cx.today).slice(0, 5);
  return { next: cx.OPEN[0] || null, latest, lo: ps.length ? Math.min(...ps) : null, hi: ps.length ? Math.max(...ps) : null, rated, under: rated.filter((x) => x.under).length };
}
function figures(cx) {
  const s = nowOf(cx), out = [], short = (x) => nw(esc(cx.d.short[x.no] || plainName(x)));
  if (s.next) { const r = cx.receipt(s.next), on = r.start <= cx.today, more = cx.OPEN.length - 1; out.push([on ? '접수 마감' : '청약 시작', nw(md(on ? r.end : r.start)), `${short(s.next)} ${nw(`${n(s.next.fresh)}세대`)}${more ? ` ${nw(`외 ${more}곳`)}` : ''}`]); }
  if (s.latest.length) out.push(['84㎡ 최고 분양가', s.lo === s.hi ? nw(bare(s.hi)) : `${nw(`${bare(s.lo)}~`)}${nw(bare(s.hi))}`, s.latest.length > 1 ? `${nw(when(s.latest[0].date, cx.today))}에 나온 공고 ${s.latest.length}건 기준` : `${short(s.latest[0])}, ${nw(`${when(s.latest[0].date, cx.today)} 공고 기준`)}`]);
  if (s.rated.length) { const k = s.rated.length, d = s.rated.at(-1).date; out.push(['최근 1순위 결과', s.under === k ? nw(`${k}건 모두 미달`) : s.under ? nw(`${k}건 중 ${s.under}건 미달`) : nw(`${k}건, 미달 없음`), `${nw(`${d.slice(0, 4) === cx.today.slice(0, 4) ? '' : `${+d.slice(0, 4)}년 `}${+d.slice(5, 7)}월`)} 이후에 나온 공고 기준`]); }
  return out;
}

const BLOCKS = {
  // 지금 넣을 수 있는 공고 — 자료에서 접수가 안 끝난 것만. 노란 칸에 날짜, 그 옆에 조건
  open: (cx) => `<p class="src">${ym(cx.today)} ${+cx.today.slice(8)}일 기준</p>` + (cx.OPEN.length ? cx.OPEN.map((x) => {
    const c = cx.d.receipt?.[x.no], w = x.phases.find((q) => q.k === 'win'), tys = [...new Set(x.types.map((t) => Math.floor(t.area)))].map((a) => { const ps = x.types.filter((t) => Math.floor(t.area) === a), top = ps.filter((t) => !t.drop); return [a, Math.max(...(top.length ? top : ps).map((t) => t.price)), sum(ps, (t) => t.general), sum(ps, (t) => t.special)]; });
    const dates = c?.rows?.map(([k, v]) => [k, v, v]) || receiptInfo(x).rows, dow = (v) => `${'일월화수목금토'[new Date(`${v}T00:00:00Z`).getUTCDay()]}요일`;
    return `<div class="on"><div class="dt">${dates.map(([k, a, b]) => `<p><span>${k}</span><b>${nw(md(a))}${a === b ? '' : nw(`~${a.slice(0, 7) === b.slice(0, 7) ? `${+b.slice(8)}일` : md(b)}`)}</b><span>${a === b ? dow(a) : `${dow(a)}~${dow(b)}`}</span></p>`).join('')}</div><div class="in"><h3>${nameOf(cx, x)}</h3><dl>${[['새로 모집하는 세대', `${n(x.fresh)}세대${sm(`특별공급 ${n(sum(x.types, (t) => t.special))} · 일반공급 ${n(sum(x.types, (t) => t.general))}`)}`], ['최고 분양가', tys.map(([a, pr]) => nw(`${sm(`${a}㎡`)} ${won(pr)}`)).join('<br>')], ...(w ? [['당첨 발표', day(w.date)]] : []), ['입주 예정', ym(x.move)]].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl><p class="to"><a href="${esc(x.url)}">청약홈 공고 상세</a>${c?.where ? `<span>접수는 ${esc(c.where)}</span>` : ''}</p></div></div>`;
  }).join('') : '<p class="none">지금 접수 중이거나 곧 접수가 시작되는 분양 공고가 없습니다.</p>'),
  // 지구 하나를 공고별로: 분양가와 1순위
  area: (cx, b) => grid(b.caption, ['블록·단지', '최고 분양가', '1순위 경쟁률'], b.rows.flatMap(([title, g]) => [{ group: title }, ...cx.G[g].map((x) => {
    const top = x.p84 ? [84, x.p84.price] : x.types.reduce((a, t) => (t.price > a[1] ? [Math.floor(t.area), t.price] : a), [0, 0]);
    return [`${nameOf(cx, x)}${sm(`${dot(x.date)} · ${x.fresh < x.units ? `신규 ${n(x.fresh)}세대` : `${n(x.fresh)}세대`}`)}`, `${bare(top[1])}${sm(`전용 ${top[0]}㎡`)}`, x.first ? `${rateCell(x)}${sm(`${n(x.first.req)}건 / ${n(x.first.sup)}세대`)}` : `<span class="na">자료 없음</span>`];
  })])),
  // 신혼희망타운처럼 경쟁률이 없는 묶음: 새로 뽑는 세대를 크게, 한 면적의 분양가를 곁에
  units: (cx, b) => `<p class="cap">${esc(b.caption)}</p><div class="ut">${b.rows.map(([title, g]) => `<div><h3>${title}</h3><ol>${cx.G[g].map((x) => `<li><span class="nm">${nameOf(cx, x)}${sm(dot(x.date))}</span><b class="num">${n(x.fresh)}<small>세대</small></b><span class="pr">${b.m2}㎡ 최고 분양가 ${nw(bare(cx.p(x.no, b.m2)))}</span></li>`).join('')}</ol></div>`).join('')}</div>`,
  // 1순위 접수·남은 세대·가점
  result: (cx, b) => grid(b.caption, ['단지 · 84㎡ 분양가', '1순위', '남은 세대', '최저 가점'], b.rows.flatMap(([title, g]) => [{ group: title }, ...cx.G[g].map((x) => [`${nameOf(cx, x)}${sm(`${dot(x.date)}${x.p84 ? ` · ${nw(bare(x.p84.price))}` : ''}`)}`, rateCell(x), x.first.left ? n(x.first.left) : '0', x.score ? `${x.score.low}점` : '<span class="na">-</span>'])])),
  // 분양가와 실거래가의 차이: 0에서 왼쪽은 분양가보다 낮게, 오른쪽은 높게 거래된 곳
  resale: (cx, b) => {
    const l = cx.d.resale.rows.map((x) => ({ x, s: cx.resale(x.no), q: cx.r(x.no) })), lo = Math.max(0, ...l.map(({ s }) => -s.diff)), hi = Math.max(0, ...l.map(({ s }) => s.diff)), pc = (v) => +((v / (lo + hi || 1)) * 100).toFixed(1);
    return `<div class="rv" style="--z:${pc(lo)}%">${grid(b.caption, ['단지', '최근 거래 중앙값', '분양가와 차이'], l.map(({ x, s, q }) => [`${nameOf(cx, q)}${sm(`${dot(q.date)} 분양 ${nw(bare(q.p84.price))}`)}`, `${bare(s.mid)}${sm(`${x.kind === 'silv' ? '분양권' : '매매'} ${s.n}건`)}`, `<span>${s.diff < 0 ? '-' : '+'}${bare(Math.abs(s.diff))}</span><i${s.diff < 0 ? ' class="dn"' : ''} style="--w:${pc(Math.abs(s.diff))}%"></i>`]))}</div>`;
  },
  price: (cx, b) => chart(cx, b),
  // 무순위 공고: 분양가는 그 공고 주택형의 최저~최고, 신청은 접수 전체
  lotto: (cx, b) => grid(b.caption, ['공고', '모집 세대', '분양가', '신청'], b.rows.map((no) => {
    const x = cx.r(no), ps = x.types.filter((t) => t.price).map((t) => t.price), lo = Math.min(...ps), hi = Math.max(...ps), a = [...new Set(x.types.map((t) => Math.floor(t.area)))].sort((p, q) => p - q);
    return [`${nameOf(cx, x)}${sm(dot(x.date))}`, n(x.fresh), ps.length ? `${lo < hi ? `${nw(`${bare(lo)}~`)}<br>${nw(bare(hi))}` : bare(hi)}${sm(`${a.length > 2 ? `${a[0]}~${a.at(-1)}` : a.join('·')}㎡`)}` : '<span class="na">자료 없음</span>', x.first ? `${n(x.first.req)}건${sm(rateText(x.first.rate))}` : '<span class="na">자료 없음</span>'];
  }), [30, 12, 31, 27]),
  // 동네별 84㎡ 매매 중앙값. 줄은 자료에 적은 순서 그대로
  dong: (cx, b) => grid(b.caption, ['동네', '거래 건수', '중앙값'], b.rows.map(([umd, note]) => { const s = cx.DONG(umd); return [`${esc(umd)}${note ? sm(esc(note)) : ''}`, `${n(s.n)}건`, s.n ? bare(s.mid) : '<span class="na">자료 없음</span>']; })),
};
// 구역 모양을 새로 만들지 않은 블록은 있는 모양을 빌린다. inner.css를 고치면 템플릿을 다시 올릴 때까지 매일 갱신이 멈춘다(front.mjs onTemplate)
const LOOK = { lotto: 'area', dong: 'result' };

// 해마다 나온 분양 공고를 칸으로 쌓는다(첫 화면 그래프와 같은 칸, 노랑 = 1순위 미달). 한 해에 14건이 넘는 지역은 글자를 빼고 작은 칸으로
export function yearBlocks(cx) {
  const l = cx.RATED.filter((x) => receiptOf(x)?.end < cx.today), ys = l.map((x) => +x.date.slice(0, 4)), y0 = Math.min(...ys), y1 = Math.max(...ys);
  if (l.length < 2 || y0 === y1) return '';
  const cols = Array.from({ length: y1 - y0 + 1 }, (_, i) => [y0 + i, l.filter((x) => +x.date.slice(0, 4) === y0 + i).sort((a, b) => a.first.rate - b.first.rate)]), small = Math.max(...cols.map(([, c]) => c.length)) > 14;
  const rate = (x) => (x.first.rate >= 1000 ? n(Math.round(x.first.rate)) : rateText(x.first.rate).replace('대 1', '')), name = (x) => esc((cx.d.short[x.no] || plainName(x)).replace(/\s*\([^)]*\)/g, ''));
  const alt = `연도별 1순위 결과. ${cols.map(([y, c]) => (c.length ? `${y}년 ${c.length}건 가운데 ${c.filter((x) => x.under).length}건 미달` : `${y}년 공고 없음`)).join(', ')}.`;
  return `<figure class="yb${small ? ' sm' : ''}"><p class="key"><span class="u">1순위 미달</span><span class="o">1대 1 이상</span></p><div role="img" aria-label="${alt}">${cols.map(([y, c]) => `<div>${c.map((x) => `<i${x.under ? ' class="u"' : ''}>${small ? '' : `<span>${name(x)}</span><b>${rate(x)}</b>`}</i>`).join('')}<em>${y}<small>년</small></em></div>`).join('')}</div><figcaption class="src">한 칸은 공고 하나를 뜻합니다.${small ? '' : ' 칸 안의 숫자는 1순위 경쟁률(몇 대 1)입니다.'}</figcaption></figure>`;
}

// 84㎡ 최고 분양가를 공고일 순서로 찍은 그림. 스크립트 없이 좁은 화면용·넓은 화면용 두 장을 두고 CSS로 하나만 보인다(한 장을 줄이면 휴대폰에서 글자가 7px이 된다)
export function chartRows(cx) { return cx.list.filter((x) => x.src === 'apt' && x.special === '일반' && !x.repeatOf && x.p84 && !cx.d.chartNot?.includes(x.no)).sort((a, b) => (a.date < b.date ? -1 : 1)); }
function chart(cx, b) {
  const rows = chartRows(cx), t = (d) => Date.parse(d), y0 = +rows[0].date.slice(0, 4), y1 = +rows.at(-1).date.slice(0, 4) + 1, lo = Math.floor(Math.min(...rows.map((x) => x.p84.price)) / 1e4), hi = Math.ceil(Math.max(...rows.map((x) => x.p84.price)) / 1e4);
  const draw = (W, H, k) => {
    const L = 34, R = 8, T = 14, B = 26, X = (d) => L + ((t(d) - t(`${y0}-01-01`)) / (t(`${y1}-01-01`) - t(`${y0}-01-01`))) * (W - L - R), Y = (v) => T + ((hi * 1e4 - v) / ((hi - lo) * 1e4)) * (H - T - B), f = (v) => +v.toFixed(1);
    const grids = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i).map((e) => `<line class="g" x1="${L}" x2="${W - R}" y1="${f(Y(e * 1e4))}" y2="${f(Y(e * 1e4))}"/><text class="a" x="${L - 6}" y="${f(Y(e * 1e4) + 4)}" text-anchor="end">${e}억</text>`).join('');
    const years = Array.from({ length: y1 - y0 }, (_, i) => y0 + i).map((y) => `<text class="a" x="${f((X(`${y}-01-01`) + X(`${y + 1}-01-01`)) / 2)}" y="${H - 6}" text-anchor="middle">${k === 'n' ? `${String(y).slice(2)}년` : `${y}년`}</text>`).join('');
    const dots = rows.map((x) => { const cxx = f(X(x.date)), cy = f(Y(x.p84.price)); return x.cap ? `<circle class="c" cx="${cxx}" cy="${cy}" r="5"/>` : `<rect class="m" x="${f(cxx - 4.5)}" y="${f(cy - 4.5)}" width="9" height="9"/>`; }).join('');
    const labels = (b.labels || []).filter((l) => l[k]).map((l) => { const q = cx.r(l.no), [dx, dy, a] = l[k], x = f(X(q.date) + dx), y = f(Y(q.p84.price) + dy); return `<text class="l" x="${x}" y="${y}" text-anchor="${a}"><tspan>${esc(l.text)}</tspan>${l.price === false ? '' : `<tspan class="v" x="${x}" dy="14">${bare(q.p84.price)}</tspan>`}</text>`; }).join('');
    return `<svg class="${k}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(b.alt)}">${grids}${years}${dots}${labels}</svg>`;
  };
  return `<figure class="ch"><p class="key"><span class="c">분양가상한제 적용</span><span class="m">미적용(${esc(b.off || '민간택지')})</span></p>${draw(358, 380, 'n')}${draw(960, 420, 'w')}<figcaption class="src">${esc(b.note)}</figcaption></figure>`;
}

// 이 지역에서 그림이 있는 공고 넷까지(머리 그림에 쓴 것은 빼고, 새 공고부터. 분양 공고로 넷이 차면 무순위는 뺀다). 하나뿐이면 넣지 않는다
function wall(cx, region, used) {
  const all = cx.list.filter((x) => x.no !== used && pictureOf(cx.pics, x.no, cx.picAt)), sale = all.filter((x) => x.src === 'apt'), l = (sale.length < 4 ? all : sale).slice(0, 4);
  if (l.length < 2) return '';
  const tile = (x) => {
    const p = pictureOf(cx.pics, x.no, cx.picAt), c = priceOf(x), u = cx.d.live[x.no], nm = nowrap(esc(plainName(x)));
    return `<li>${pictureTag(p, `${plainName(x)} ${p.label}`)}<div><h3>${u ? `<a href="${esc(u)}">${nm}</a>` : nm}</h3><p>${kindOf(x)} ${nw(`${n(x.fresh)}세대`)}${/추가\s*입주자/.test(x.name) ? ' 추가 모집' : ''}, ${nw(`${when(x.date, cx.today)} 공고`)}</p>${c ? `<p class="p">${nw(price(c.price))} <small>전용 ${c.m}㎡ 최고 분양가</small></p>` : ''}${x.first && receiptOf(x).end < cx.today ? `<p>${x.src === 'remndr' ? '' : '1순위 '}경쟁률 ${nw(rateText(x.first.rate))}</p>` : ''}${u ? '<p class="has">분석 글 있음</p>' : ''}<p class="c">${esc(p.credit)}</p></div></li>`;
  };
  return `<section class="s-wall"><h2>${region}에서 최근에 나온 단지</h2><ul class="w${l.length}">${l.map(tile).join('')}</ul></section>`;
}

// 본문은 .az-inn(안쪽 페이지 공통 모양) > .az-rg. 구역 모양은 첫 블록 종류로 정한다(s-open·s-area·s-units·s-price·s-result·s-resale·s-list, lotto와 dong은 LOOK). 글 순서는 자료 그대로
// cx.pics: loadPictures() 결과(없으면 그림 없이 나온다). cx.picAt: 'url'(사이트, 기본) | 'local'(미리보기)
export function render(cx) {
  const { d } = cx, para = (t) => `<p>${inline(t, d)}</p>`, [big, ...rest] = d.title.split(': '), sub = rest.join(': '), region = big.replace(/\s*청약$/, '');
  const lead = cx.list.find((x) => pictureOf(cx.pics, x.no, cx.picAt)), pic = lead && pictureOf(cx.pics, lead.no, cx.picAt);
  const top = `<header class="top${pic ? '' : ' np'}">${pic ? `<figure>${pictureTag(pic, `${plainName(lead)} ${pic.label}`, true)}<figcaption>${esc(`${plainName(lead)} ${pic.credit}`)}</figcaption></figure>` : ''}<div class="hd"><h1><span class="nm">${big === region ? esc(big) : `<b>${esc(region)}</b> 청약`}</span>${sub ? ` <span class="sb">${nowrap(esc(sub))}</span>` : ''}</h1><dl>${figures(cx).map(([k, v, s]) => `<div><dt>${k}</dt><dd><b>${v}</b><span>${s}</span></dd></div>`).join('')}</dl></div></header>`;
  const section = (s) => {
    const kind = s.body.find((x) => x.block)?.block || (s.body.some((x) => x.ul) ? 'list' : 'text'), out = [];
    // 이어지는 문단은 한 덩어리로, 블록과 그 주석은 다른 덩어리로 묶어 넓은 화면에서 나란히 놓는다
    for (const x of s.body) {
      const text = typeof x === 'string' || x.ul, h = typeof x === 'string' ? para(x) : x.ul ? `<ul>${x.ul.map((t) => { const m = t.match(/^([^:.]{2,30}): (.+)$/s); return `<li>${m ? `<b>${inline(m[1], d)}</b> ${inline(m[2], d)}` : inline(t, d)}</li>`; }).join('')}</ul>` : x.src ? `<p class="src">${inline(x.src, d)}</p>` : BLOCKS[x.block](cx, x), last = out.at(-1);
      if (last?.text === !!text) last.h += h; else out.push({ text: !!text, h });
    }
    const at = out.findIndex((o) => !o.text), blocks = kind === 'result' ? yearBlocks(cx) : '';
    return `<section class="${LOOK[kind] ? `s-${LOOK[kind]} ` : ''}s-${kind}"><h2>${inline(s.h, d)}</h2>${out.map((o, i) => `${i === at ? blocks : ''}<div class="${o.text ? (i < at ? 'tx pre' : 'tx') : 'mn'}">${o.h}</div>`).join('\n')}</section>`;
  };
  const secs = d.sections.map((s) => ({ k: s.body.find((x) => x.block)?.block, h: section(s) })), at = secs.findIndex((s) => ['price', 'result', 'resale'].includes(s.k)), pictures = wall(cx, esc(region), lead?.no);
  secs.splice(at < 0 ? secs.length : at, 0, { h: pictures });
  return `<div class="az-inn az-rg az-hub">
${top}
<div class="lead">${d.lead.p.map(para).join('')}</div>
${secs.map((s) => s.h).filter(Boolean).join('\n')}
<section class="s-end"><h2>자료</h2><div><ul>${d.sources.map(([t, u]) => `<li><a href="${esc(u)}">${esc(t)}</a></li>`).join('')}</ul>
<p>${ym(cx.at)} ${+cx.at.slice(8)}일에 받은 청약홈 자료를 바탕으로 정리했습니다. 신청하기 전에는 입주자모집공고 원문을 꼭 확인하시기 바랍니다.</p></div></section>
</div>`;
}

// 문장마다 [글, 근거 묶음]. 표·그림 이름과 주석도 글로 본다
const textsOf = (d) => [
  { at: '제목', s: { nums: d.titleNums || [] }, t: [d.title, d.description] }, { at: '도입', s: d.lead, t: d.lead.p },
  ...d.sections.map((s) => ({ at: s.h, s, t: [s.h, ...s.body.flatMap((x) => (typeof x === 'string' ? [x] : x.ul || (x.src ? [x.src] : [x.caption, x.note, x.alt, ...(x.block === 'lotto' ? [] : x.block === 'dong' ? x.rows.flat() : (x.rows || []).map((y) => y[0])), ...(x.labels || []).map((l) => l.text)].filter(Boolean))))] })),
];
// 숫자로 세지 않는 것: 블록 이름(A-10·B6), 생활권 이름(5-1생활권), 순위, 면적(그 지역 주택형에 있는지는 따로 본다), 3.3㎡당
const strip = (t) => t.replace(/3\.3㎡당/g, '').replace(/(?<![\d-])\d-\d생활권/g, '').replace(/[A-Z]-?\d+/g, '').replace(/[12]·?2?순위/g, '');

export function lint(cx, html, posts) {
  const { d } = cx, issues = [], areas = new Set(cx.list.flatMap((x) => x.types.map((t) => Math.floor(t.area))));
  for (const { at, s, t } of textsOf(d)) {
    const ok = [], all = t.map(plain), has = (x) => all.some((y) => y.includes(x));
    for (const [shown, expr] of s.nums || []) {
      try { const v = evalIn(cx, expr); if (!sameShown(shown, v)) issues.push(`${at}: 「${shown}」 — 자료로 계산하면 ${typeof v === 'number' ? +v.toFixed(3) : v} (${expr})`); else ok.push(shown); } catch (e) { issues.push(`${at}: 식을 계산하지 못함 ${expr} — ${e.message}`); }
      if (!has(shown)) issues.push(`${at}: 근거만 있고 글에 없는 숫자 「${shown}」`);
    }
    for (const [shown, key, quote] of s.cite || []) {
      if (!posts[key]?.includes(quote)) issues.push(`${at}: ${key} 글에 그 문장이 없음 「${quote}」`);
      else if ((shown.match(/[\d,.]*\d/g) || []).some((x) => !quote.includes(x))) issues.push(`${at}: 옮긴 문장에 없는 숫자 「${shown}」`);
      else ok.push(shown);
      if (!has(shown)) issues.push(`${at}: 근거만 있고 글에 없는 사실 「${shown}」`);
    }
    for (const [shown, src, note] of s.ref || []) {
      if (!d.sources.some(([t]) => t === src)) issues.push(`${at}: 자료 목록에 없는 출처 「${src}」`);
      else if (!note || (shown.match(/[\d,.]*\d/g) || []).some((x) => !note.includes(x))) issues.push(`${at}: 확인한 내용에 없는 숫자 「${shown}」`);
      else ok.push(shown);
      if (!has(shown)) issues.push(`${at}: 근거만 있고 글에 없는 사실 「${shown}」`);
    }
    for (const c of s.claims || []) { try { if (evalIn(cx, c) !== true) issues.push(`${at}: 이제 사실이 아닌 주장 — ${c}`); } catch (e) { issues.push(`${at}: 주장을 확인하지 못함 ${c} — ${e.message}`); } }
    const uniq = [...new Set(ok)].sort((a, b) => b.length - a.length);
    for (const y of all) {
      let left = strip(y);
      for (const x of uniq) left = left.split(strip(x)).join(' ');
      left = left.replace(/(\d+)(?:·(\d+))?㎡/g, (m, a, b) => ([a, b].filter(Boolean).every((q) => areas.has(+q)) ? '' : m));
      for (const m of left.match(/[\d,.]*\d/g) || []) issues.push(`${at}: 근거가 없는 숫자 ${m} — 「${y.slice(0, 60)}」`);
      for (const w of BANNED) if (y.includes(w)) issues.push(`${at}: 금지 표현 「${w}」`);
      for (const [re, why] of [[FAMILY, '가족 정보'], [MEDIA, '매체 흔적'], [CASUAL, '해요체'], [FORECAST, '가격 전망'], [/한 채/, '「한 채」'], [/\*\*/, '굵게 표시']]) if (re.test(y)) issues.push(`${at}: ${why} — 「${y.slice(0, 60)}」`);
      if (y.match(PATH_RE)) issues.push(`${at}: 작업 파일 경로 — 「${y.slice(0, 60)}」`);
      for (const [, , k] of (t.join(' ')).matchAll(LINK)) if (!d.live[k]) issues.push(`${at}: 공개 글 목록(live)에 없는 링크 ${k}`);
    }
  }
  for (const [k, u] of Object.entries(d.live)) if (!posts[k] || deepUrl(JSON.parse(posts[k]), k) !== u) issues.push(`링크 주소가 글 자료와 다름: ${k}`);
  for (const [no, c] of Object.entries(d.receipt || {})) { if (!posts[c.cite[0]]?.includes(c.cite[1])) issues.push(`접수일 근거가 글 자료에 없음: ${no}`); if (c.start !== c.rows[0][1] || c.end !== c.rows.at(-1)[1]) issues.push(`접수일이 줄과 다름: ${no}`); }
  // 84㎡ 대표 분양가에서 뺀 주택형이 정말 있는 것인가
  for (const [no, c] of Object.entries(d.p84 || {})) {
    const x = cx.list.find((y) => y.no === no);
    if (!x || !c.drop?.length) { issues.push(`p84: ${x ? '뺄 주택형(drop)이 없음' : '이 지역 공고에 없는 번호'} ${no}`); continue; }
    for (const ty of c.drop) if (!x.types.some((t) => t.ty === ty && is84(ty))) issues.push(`p84: ${no} 공고에 없는 84㎡ 주택형 ${ty}`);
    if (!x.p84) issues.push(`p84: ${no} 공고에 남은 84㎡ 주택형이 없음`);
  }
  for (const no of d.chartNot || []) if (!cx.list.some((x) => x.no === no)) issues.push(`chartNot: 이 지역 공고에 없는 번호 ${no}`);
  for (const x of d.sections.flatMap((s) => s.body)) {
    if (x.block === 'lotto') for (const no of x.rows) if (cx.r(no).src !== 'remndr') issues.push(`무순위 표에 무순위가 아닌 공고: ${no} ${cx.r(no).name}`);
    if (x.block === 'dong') for (const [umd] of x.rows) { const s = cx.DONG(umd); if (s.n < 5) issues.push(`동네 표에 거래가 5건이 안 되는 곳: ${umd} ${s.n}건`); }
  }
  // 빠뜨린 공고: 경쟁률이 있는 분양 공고는 모두 결과 표에 있어야 한다(고른 것만 보여 주지 않게)
  const shownNos = new Set(d.sections.flatMap((s) => s.body.filter((x) => x.block === 'result').flatMap((x) => x.rows.flatMap(([, g]) => d.groups[g]))));
  for (const x of cx.RATED) if (!shownNos.has(x.no)) issues.push(`결과 표에 없는 공고: ${x.no} ${x.name}`);
  // 지구 묶음: 이름·주소에 그 지구가 있는데 묶음에 없는 분양 공고
  for (const [re, gs] of d.cover || []) { const inG = new Set(gs.flatMap((g) => d.groups[g])); for (const x of cx.list) if (x.src === 'apt' && new RegExp(re).test(`${x.name} ${x.address}`) && !inG.has(x.no)) issues.push(`지구 표에 없는 공고: ${x.no} ${x.name}`); }
  // 자료가 묵었는지는 --date가 아니라 진짜 오늘로 본다
  if ((Date.parse(kst()) - Date.parse(cx.at)) / 864e5 > 2) issues.push(`청약홈 자료가 ${cx.at}에 받은 것 — node zip/apply_data.mjs --refresh`);
  if (/<script|<iframe|<form|\son\w+=|javascript:/i.test(html)) issues.push('본문에 스크립트·이벤트 속성이 있음(방화벽이 막음)');
  for (const m of html.matchAll(/<img [^>]*>/g)) if (!/ alt="[^"]+"/.test(m[0])) issues.push(`설명이 없는 그림 ${m[0].slice(0, 80)}`);
  if ((html.match(/<img /g) || []).length !== (html.match(/<figcaption>[^<]*(?:조감도|투시도)[^<]* · |<p class="c">(?:조감도|투시도)[^<]* · /g) || []).length) issues.push('출처가 없는 그림이 있음');
  if (/undefined|NaN|\[object|\[\[|\]\]|Infinity/.test(html)) issues.push(`빈 값이나 표시가 남음: ${html.match(/.{0,40}(?:undefined|NaN|\[object|\[\[|\]\]|Infinity)/)[0]}`);
  for (const m of html.matchAll(/(\d+)월 ?(\d+)?일?/g)) if (+m[1] < 1 || +m[1] > 12 || +(m[2] || 1) > 31) issues.push(`없는 날짜 「${m[0]}」`);
  const size = Buffer.byteLength(html);
  if (size > 110e3) issues.push(`본문 ${size}바이트 — 116KB 한도에 가까움`);
  return [...new Set(issues)];
}

// picAt: 'url'이면 사이트에 올라간 그림만, 'local'이면 미리보기 폴더에서 보는 그림
export async function open(key, today = kst(), picAt = 'url') {
  const text = JSON.parse(await readFile(join(ROOT, `zip/hubs/${key}.json`), 'utf8')), raw = await load(), at0 = contextOf(text, records(raw), await trades(text), today), d = atDate(text, today, (w) => evalIn(at0, w) === true), cx = { ...at0, d, pics: await sitePictures(await loadPictures()), picAt, at: new Date(Date.parse(raw.at) + 9 * 36e5).toISOString().slice(0, 10) };
  const keys = new Set([...Object.keys(d.live), ...Object.values(d.receipt || {}).map((c) => c.cite[0]), ...[d.lead, ...d.sections].flatMap((s) => (s.cite || []).map((c) => c[1]))]), posts = {};
  for (const k of keys) posts[k] = await readFile(join(ROOT, `data/zip_deep/${k}.json`), 'utf8').catch(() => '');
  return { d, cx, posts, html: render(cx) };
}

async function preview(key, today) {
  const { d, html } = await open(key, today, 'local'), out = join(OUT, `${key}.html`);
  await mkdir(OUT, { recursive: true });
  await writeFile(out, await innerShell(d.title, d.description, html));
  console.log(`${out} (본문 ${n(Buffer.byteLength(html))}바이트)`);
}
async function shot(key) {
  const { chromium } = await import('playwright'), { blockAnalytics } = await import('./shot.mjs'), { pathToFileURL } = await import('node:url'), b = await chromium.launch();
  try {
    await Promise.all([390, 768, 1024, 1400].map(async (w) => {
      const p = await b.newPage({ viewport: { width: w, height: w === 390 ? 844 : 900 }, deviceScaleFactor: w === 390 ? 2 : 1 });
      await blockAnalytics(p);
      await p.goto(pathToFileURL(join(OUT, `${key}.html`)).href, { waitUntil: 'networkidle' });
      await p.evaluate(() => Promise.all([...document.images].map((i) => { i.loading = 'eager'; return i.decode().catch(() => {}); })));
      const over = await p.evaluate(() => ({ page: document.documentElement.scrollWidth - innerWidth, wide: [...document.querySelectorAll('.az-inn *')].filter((e) => e.getClientRects().length && e.getBoundingClientRect().right > innerWidth + 0.5).map((e) => `${e.tagName}.${e.className?.baseVal ?? e.className}`).slice(0, 5) }));
      await p.screenshot({ path: join(OUT, `${key}_${w}.png`), fullPage: true });
      console.log(join(OUT, `${key}_${w}.png`), over.page > 0 || over.wide.length ? `가로 넘침 ${over.page}px ${over.wide.join(' ')}` : '가로 넘침 없음');
      if (over.page > 0) process.exitCode = 1;
    }));
  } finally { await b.close(); }
}

// 시흥과 사정이 다른 지역(열린 공고 없음, 무순위 표, 동네 표, 84㎡에서 뺄 주택형, 표 없이 쓰는 resale)을 진짜 자료와 만든 글로 점검
async function checkSejong(assert) {
  const deal = (umd, amount, x = {}) => ({ umd, amount, ar: 84.96, ...x }), trade = { at: ['2026-11-04'], dong: new Map([['산울동', [10, 30, 20, 50, 40].map((v) => deal('산울동', v * 1000)).concat(deal('산울동', 9e5, { direct: true }), deal('산울동', 9e5, { cancelled: true }), deal('산울동', 9e5, { ar: 59.9 }))], ['반곡동', [deal('반곡동', 7e4)]]]), rows: new Map([['apt|한뜰마을4단지', [deal('어진동', 80000, { ar: 84.6373 })]]]) };
  const all = records(await load()), today = '2026-12-25', asp = '2024000725', was = JSON.stringify(all.find((x) => x.no === asp)), lots = ['2024910241', '2024910240', '2022910375'];
  const d = { title: '세종 청약: 시험', description: '시험', match: '세종', live: {}, short: { 2024910241: '리버파크 H4' }, groups: {}, sources: [], p84: { [asp]: { drop: ['084.9695P'] } }, dong: { sgg: '36110', from: '202512', to: '202611' }, resale: { rows: [{ no: '2024910042', kind: 'apt', apt: '한뜰마을4단지' }] },
    lead: { p: ['5-1생활권 이야기입니다.'], claims: ['OPEN.length === 0'] }, sections: [
      { h: '무순위', body: ['앞 글', { block: 'lotto', caption: '무순위 공고', rows: lots }, '전국 1위부터 12위 가운데 4건이고 가장 많은 곳은 628,746건입니다. 차이는 4억 1,500만원입니다.'], nums: [['1위', '1'], ['12위', '12'], ['4건', "LOTALL.slice(0, 12).filter(x => LOT.includes(x)).length"], ['628,746건', 'LOT[0].first.req'], ['4억 1,500만원', "resale('2024910042').diff"]] },
      { h: '동네', body: [{ block: 'dong', caption: '동네별 실거래', rows: [['산울동', '6-3생활권']] }, '산울동은 5건, 중앙값은 3억원입니다.'], nums: [['5건', "DONG('산울동').n"], ['3억원', "DONG('산울동').mid"]] }] };
  const make = (f = () => {}) => { const q = structuredClone(d); f(q); const cx = { ...contextOf(q, all.filter((x) => x.date < '2026-12-01'), trade, today), at: kst(), picAt: 'url' }, html = render(cx); return { cx, html, bad: lint(cx, html, {}).filter((x) => !x.startsWith('결과 표에 없는 공고')) }; }, o = make();
  assert.deepEqual(o.bad, []);
  const cells = [...o.html.split('s-area s-lotto')[1].split('</table>')[0].matchAll(/<tr>(<td>.*?)<\/tr>/g)].map((m) => m[1].replace(/<\/td><td>/g, '|').replace(/<small>/g, ' ').replace(/<[^>]+>/g, '')), rent = o.cx.r('2022910375').types.map((t) => t.price);
  assert.equal(cells[0], `리버파크 H4 2025.1|2|${bare(Math.min(...o.cx.r(lots[0]).types.map((t) => t.price)))}${o.cx.r(lots[0]).types.length > 1 ? `~${bare(Math.max(...o.cx.r(lots[0]).types.map((t) => t.price)))}` : ''} ${[...new Set(o.cx.r(lots[0]).types.map((t) => Math.floor(t.area)))].sort((a, b) => a - b).join('·')}㎡|628,746건 314,373대 1`);
  assert.ok(cells.length === 3 && cells[2].includes(`|4|${bare(Math.min(...rent))}~${bare(Math.max(...rent))}`));
  assert.ok(o.html.includes('s-result s-dong') && o.html.includes('<td>산울동<small>6-3생활권</small></td><td>5건</td><td>3억</td>') && !/<div class="on"|접수 마감<|청약 시작</.test(o.html));
  assert.deepEqual(dongOf([deal('가', 1, { direct: true })]), { n: 0, direct: 1 });
  // 뺀 주택형: 그림·식·머리 숫자가 같은 값이고, 원본 기록과 세대수는 그대로
  const x = o.cx.r(asp), raw = all.find((y) => y.no === asp);
  assert.deepEqual([raw.p84.price, x.p84.price, o.cx.p(asp, 84), chartRows(o.cx).find((y) => y.no === asp).p84.price, x.fresh], [89900, 66500, 66500, 66500, raw.fresh]); assert.equal(JSON.stringify(raw), was);
  const only = { ...o.cx, list: [x], RATED: [x] }; assert.ok(nowOf(only).hi === 66500 && render({ ...only, d: { ...o.cx.d, sections: [] } }).includes('6억 6,500만'));
  // 잘못 적은 것은 알린다
  for (const [f, why] of [[(q) => { q.p84 = { 1: { drop: ['084.9695P'] } }; }, '이 지역 공고에 없는 번호 1'], [(q) => { q.p84[asp].drop = ['084.1111Z']; }, '없는 84㎡ 주택형 084.1111Z'], [(q) => { q.sections[1].body[0].rows.push(['반곡동', '']); }, '반곡동 1건'], [(q) => { q.sections[0].body[1].rows = [asp]; }, '무순위가 아닌 공고'], [(q) => { q.lead.p[0] += ' 5-1블록'; }, '근거가 없는 숫자 5'], [(q) => { q.lead.claims = ["resale('2024910241').n === 0"]; }, 'resale 설정에 없는 공고']]) assert.ok(make(f).bad.some((b) => b.includes(why)), why);
  // resale 없이 dong만, 둘 다 없이도 된다
  assert.deepEqual(make((q) => { delete q.resale; q.sections[0].nums.pop(); q.sections[0].body[2] = q.sections[0].body[2].replace(/ 차이는.*/, ''); }).bad, []);
  assert.throws(() => make((q) => { delete q.dong; }), /dong 설정이 없음/);
}
async function selfCheck(key) {
  const assert = (await import('node:assert/strict')).default;
  assert.deepEqual([rateText(0.1259), rateText(21766 / 434), rateText(6140.5)], ['0.13대 1', '50.2대 1', '6,140.5대 1']);
  assert.deepEqual([sameShown('5억 8,670만원', 58670), sameShown('5억 8,670만원', 58671), sameShown('1,444세대', 1444), sameShown('0.57대 1', 0.5672), sameShown('0.58대 1', 0.5672), sameShown('2,780만원', -2780), sameShown('다섯', '다섯')], [true, false, true, true, false, true, true]);
  const rs = resaleOf({ types: [{ area: 84.9607, price: 100 }] }, [{ ar: 84.96, amount: 90 }, { ar: 84.96, amount: 120 }, { ar: 84.96, amount: 500, direct: true }, { ar: 84.96, amount: 1, cancelled: true }, { ar: 59.9, amount: 1 }, { ar: 84.1, amount: 1 }]);
  assert.deepEqual(rs, { n: 2, mid: 105, diff: 5, below: 1 }); // 직거래·해제·다른 면적은 빼고, 분양가를 모르는 면적도 뺀다
  const o = await open(key, '2026-12-24'), bad = (f) => { const d = structuredClone(o.d); f(d); return lint({ ...o.cx, d }, o.html, o.posts); }, base = lint({ ...o.cx, d: o.d }, o.html, o.posts).length;
  assert.ok(bad((d) => { d.lead.p[0] += ' 경쟁률은 7.77대 1입니다.'; }).some((x) => x.includes('근거가 없는 숫자 7.77')));
  assert.ok(bad((d) => { d.lead.nums[0][1] = '1'; }).length > base && bad((d) => { d.lead.claims = ['1 === 2']; }).some((x) => x.includes('사실이 아닌')));
  assert.ok(bad((d) => { d.sections[0].body.push('영상에서 본 내용이에요.'); }).filter((x) => /매체 흔적|해요체/.test(x)).length === 2);
  assert.ok(lint(o.cx, `${o.html}<p onclick="x()">`, o.posts).some((x) => x.includes('이벤트')));
  assert.equal([ym('2030-04'), ym('203004'), ym('2026-12-24')].join(), '2030년 4월,2030년 4월,2026년 12월');
  assert.ok(lint(o.cx, `${o.html}<p>24월 24일</p>`, o.posts).some((x) => x.includes('없는 날짜')));
  // until: 그날까지는 그대로, 다음 날부터 after(없으면 빠짐). 근거도 함께 들어오고 빠진다
  const X = { lead: { p: [{ p: '가', until: '2026-12-31', nums: [['1', '1']], after: '나' }, '다'], nums: [['2', '2']] }, sections: [{ h: '절', until: '2026-12-31', body: ['a'] }, { h: '둘', until: '2026-12-31', body: ['b'], after: { h: '셋', body: ['c'] } }, { h: '넷', body: ['d', { src: 'e', until: '2026-12-30' }] }] };
  const see = (t) => { const r = atDate(X, t); return [r.lead.p.join(), r.lead.nums.length, r.sections.map((s) => s.h).join(), r.sections.at(-1).body.length]; };
  assert.deepEqual(['2026-12-30', '2026-12-31', '2027-01-01'].map(see), [['가,다', 2, '절,둘,넷', 2], ['가,다', 2, '절,둘,넷', 1], ['나,다', 1, '셋,넷', 1]]);
  assert.throws(() => atDate({ lead: { p: [] }, sections: [{ until: '1월 5일', body: [] }] }, '2026-12-24'), /YYYY-MM-DD/);
  // when: 식이 참일 때만. 거짓이면 else, until보다 먼저 본다
  const Y = { lead: { p: [{ p: '없음', when: 'A', until: '2026-12-31', nums: [['3', '3']], after: '지남', else: '있음' }] }, sections: [{ h: '접수', when: 'B', body: [] }, { h: '늘', body: [] }] };
  const sees = (t, l) => { const q = atDate(Y, t, (w) => l.includes(w)); return [q.lead.p.join(), (q.lead.nums || []).length, q.sections.map((x) => x.h).join()].join('|'); };
  assert.deepEqual([sees('2026-12-31', 'A'), sees('2027-01-01', 'A'), sees('2026-12-31', 'B'), sees('2027-01-01', 'B')], ['없음|1|늘', '지남|0|늘', '있음|0|접수,늘', '있음|0|접수,늘']);
  // ref: 자료 목록에 있는 출처와, 보이는 숫자가 든 확인 내용이 있어야 통과한다
  const refs = (l) => bad((d) => { d.lead.p[0] += ' 60%입니다.'; d.lead.ref = l; }).filter((x) => /60|출처/.test(x)).length, src = o.d.sources[0][0];
  assert.deepEqual([refs([['60%', src, '물량의 60%']]), refs([['60%', '없는 자료', '물량의 60%']]) > 0, refs([['60%', src, '물량의 절반']]) > 0, refs([]) > 0], [0, true, true, true]);
  // 큰 그림: 사이트에 올린 주소일 때만 크기별 그림을 함께 적는다. 조감도 장부에 주소가 있는 공고는 바꾸지 않는다
  const big = { url: 'https://a/b.jpg', local: 'b.jpg', w: 9, h: 9, set: [[768, 480, 'https://a/s.jpg'], [1600, 1000, 'https://a/b.jpg']] }, kept = { x: { url: 'https://a/v.jpg', w: 800, h: 500 } };
  assert.deepEqual([/srcset="https:\/\/a\/s\.jpg 768w, https:\/\/a\/b\.jpg 1600w"/.test(pictureTag({ ...big, src: big.url }, 'ㄱ')), /srcset/.test(pictureTag({ ...big, src: big.local }, 'ㄱ')), (await sitePictures(structuredClone(kept))).x], [true, false, kept.x]);
  // 접수가 끝난 뒤에도 글을 그대로 두면 「지금 넣을 수 있는 공고」 주장이 걸려야 한다. until대로 바뀐 글은 통과한다
  const later = await open(key, '2027-01-06'), stale = { ...later.cx, d: o.d };
  assert.ok(lint(stale, render(stale), o.posts).some((x) => x.includes('이제 사실이 아닌 주장')) && render(stale).includes('공고가 없습니다'));
  if (key === 'siheung') assert.deepEqual([/1월 4일/.test(o.html), /1월 [45]일/.test(later.html), later.d.sections.length - o.d.sections.length, lint(later.cx, later.html, later.posts)], [true, false, -1, []]);
  // 머리 숫자와 칸: 자료에서 다시 세어 같은가. 사이트 본문에는 올라간 그림만, 그림마다 출처
  const s = nowOf(o.cx), cells = yearBlocks(o.cx), rated = o.cx.RATED.filter((x) => receiptOf(x).end < o.cx.today);
  assert.deepEqual([(cells.match(/<i[ >]/g) || []).length, (cells.match(/<i class="u"/g) || []).length], [rated.length, rated.filter((x) => x.under).length]);
  assert.ok(s.rated.length <= 5 && s.under === s.rated.filter((x) => x.first.req < x.first.sup).length && s.latest.every((x) => x.p84.price >= s.lo && x.p84.price <= s.hi));
  assert.ok([...o.html.matchAll(/<img src="([^"]+)"/g)].every(([, u]) => u.startsWith('https://')) && !/<img/.test(render({ ...o.cx, pics: undefined })));
  await checkSejong(assert);
  console.log(`hub 점검 통과 (${key}: 공고 ${o.cx.list.length}건, 결과 표 ${o.cx.RATED.length}건, 84㎡ 그림 ${chartRows(o.cx).length}점)`);
}

if (process.argv[1]?.endsWith('hub.mjs')) {
  const a = process.argv.slice(2), key = a.find((x) => /^[\w-]+$/.test(x) && !x.startsWith('--')), today = a.includes('--date') ? a[a.indexOf('--date') + 1] : undefined;
  if (!key) { console.log('node zip/hub.mjs <key> --preview | --lint | --shot | --check'); process.exit(1); }
  if (a.includes('--check')) await selfCheck(key);
  if (a.includes('--lint')) { const o = await open(key, today), bad = lint(o.cx, o.html, o.posts); console.log(bad.length ? bad.map((x) => `- ${x}`).join('\n') : `${key} 검사 통과 (본문 ${n(Buffer.byteLength(o.html))}바이트)`); if (bad.length) process.exitCode = 1; }
  if (a.includes('--preview')) await preview(key, today);
  if (a.includes('--shot')) await shot(key);
}
