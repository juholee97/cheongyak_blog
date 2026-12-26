// 지역 페이지(개편 시안, docs/claude/auleezip-rebuild.md) — 글은 zip/hubs/<key>.json에 손으로 쓰고, 표·그림·「지금 넣을 수 있는 공고」는 청약홈 자료에서 뽑는다.
// node zip/hub.mjs <key> --preview   preview/rebuild_20261224/<key>.html (혼자 열리는 파일)
// node zip/hub.mjs <key> --lint      글의 숫자·주장·링크·금지 표현 검사(--date YYYY-MM-DD: 그날 기준)
// node zip/hub.mjs <key> --shot      미리보기를 390·768·1024·1400 폭으로 찍고 가로 넘침을 잰다
// node zip/hub.mjs <key> --check     렌더·검사 코드 자체 점검
// 올리는 쪽(zip/front.mjs innerPage)은 open()으로 만들고 lint()가 비어 있을 때만 쓴다. CSS는 zip/inner.css, 틀은 zip/site.mjs INNER_TEMPLATE. 매일 다시 만드는 지역은 front.mjs HUBS_LIVE.
//
// 글 자료(JSON):
//   youth          true면 청년안심주택 페이지: 청약홈 공고 대신 zip/youth.mjs의 자료 Y를 식에서 쓰고(이름과 뜻은 그 파일의 build 위) 블록 yopen·yweek·ybands·ytable·yagain을 쓴다(zip/youth_blocks.mjs). match·pick·groups·live·short는 없어도 된다.
//                  pics: [{ code: 단지 번호, file, alt, credit }]와 wallAt(그림 벽을 앞에 둘 블록). basis가 맨 아래 자료 문장이 된다. 예: nums [["98곳", "Y.rows.length"]]
//   lotto          true면 무순위 청약 페이지: 식에서 zip/lotto.mjs의 자료 Z를 쓰고(이름과 뜻은 그 파일 머리) 블록 zband·zback·zrounds·zrepeat·zgap·zregion·zflow를 쓴다(zip/lotto_blocks.mjs). pick으로 공고를 고르고, alias는 뒤 무순위 → 처음 공고(null이면 잇지 않음), gap은 실거래와 견줄 주택형. wallAt·basis는 위와 같다
//   slug           워드프레스 주소(한글 — 영문만 있는 페이지 주소는 티스토리 달력이 버린다). title·description은 검색 제목·설명
//   match·not      이 지역 공고인지 보는 정규식(주소). 이름만 같은 다른 지역(금천구 시흥동)을 not으로 뺀다
//   pick           지역이 아니라 유형으로 모으는 페이지(신혼희망타운): match·not 대신 공고를 고르는 식. 공고는 x. 예: "x.special === '신혼희망타운'". 임대는 늘 뺀다. 식 PAIRS·ORPHANS와 블록 more는 이 모드에서만 쓴다
//   rep            84㎡ 대신 쓸 대표 면적 { m2: 화면에 적을 면적, lo, hi: 전용면적 lo 이상 hi 미만 } — 이 범위의 최고 분양가를 그림·표·식(x.rep.price, p(번호, m2))·머리 숫자에 쓰고, 실거래도 이 범위만 본다. p84의 drop도 이 범위의 주택형에 쓴다
//   basis          맨 아래 자료 문장에 청약홈 자료와 나란히 적을 자료 이름(없으면 청약홈만). 예: "LH 접수 결과"
//   notFirst       이름에 추가·잔여라는 말이 없지만 최초 공고가 아닌 것 [번호] — PAIRS에도 ORPHANS에도 들지 않는다(pick)
//   lh             LH 청약플러스가 공지한 접수 결과(pick — LH가 접수하는 공고는 청약홈에 경쟁률이 없다) { 최초 공고: { sup: 본청약 모집 세대(공고의 새로 모집하는 세대 + 사전청약 당첨자가 신청하지 않아 넘어온 세대), req: 신청 건수, at: 결과를 올린 날, sn: 공지 번호,
//                  again: [{ date: 공고일, sup, req, at, no?: 청약홈에도 있을 때 그 공고번호, kind?: "선착순"처럼 신청 건수가 없는 모집 }] } } — 모르는 sup·req는 null이거나 뺀다(옛 단지는 again만). 날짜순으로 적는다. 결과가 없는 공고는 표에 「자료 없음」, 청약홈에만 있는 추가모집의 경쟁률은 「-」로 나온다
//   figures        머리 숫자를 직접 적을 때 [{ k: 이름, v: 큰 글자, t: 설명, nums·claims·cite·ref? }] — 최근 분양가·최근 1순위 결과(pick이면 최근 본청약 결과) 대신 나온다. {{이름}}을 쓸 수 있다. 접수 중·예정 공고 칸은 하던 대로 앞에 붙고 모두 세 칸까지
//   wallTitle      「○○에서 최근에 나온 단지」 대신 쓸 제목
//   wallPick       그림 벽에 놓을 공고를 고르는 식(공고 = x). 예: "x.first && receipt(x).end < TODAY"(결과가 나온 것만)
//   alias          이름이 바뀐 재공고 { 뒤 공고: 처음 공고 }. pick 페이지에서는 추가모집과 최초 공고를 잇는 데도 쓰고, 자동으로 이은 것보다 먼저다(null이면 잇지 않는다)
//   receipt        자료의 접수일이 사전청약 당첨자 몫이거나 LH 공고처럼 공고문과 다를 때 확인한 { start, end, rows: [[이름, 날짜, 끝나는 날짜?]], where: 접수하는 곳, cite: [글 키, 그대로 옮긴 글] 또는 ref: [자료 이름, 원문에서 확인한 내용] }
//   groups         공고 묶음 — 표와 식(G.이름)에서 쓴다. [번호, …] 또는 공고 배열을 내는 식(새 공고가 저절로 든다). 예: "RATED.filter(x => x.date >= '2026' && x.under)"
//   vals           글에 넣을 살아 있는 값 { 이름: 식 } — 도입과 절의 글(제목 h, 문단, ul, 표 이름, 주석, 그림 설명)에 {{이름}}이라고 쓰면 그날 계산한 값이 들어간다(수는 쉼표를 넣고, 글자는 그대로).
//                  새 공고가 자주 나와 nums로 굳혀 두면 갱신이 멈추는 지역용. 넣은 숫자는 nums가 없어도 된다. title·description에는 쓰지 않는다. 예: "미달": "RATED.filter(x => x.under).length"
//   now            머리에 세울 숫자(최근 분양가·최근 1순위 결과)를 이 지역 공고로만 셀 때의 식. 공고는 x. 예: "x.date >= '2025' && GUOF(x) === '동탄구'"(구가 생기기 전 주소는 GUOF가 읽지 못해 날짜로 먼저 거른다). 없으면 match에 든 공고 전체. nowPlace에 그 지역 이름을 적으면 숫자 아래에 「동탄구에서 …」로 붙는다. 접수 중인 공고는 늘 전체에서 고른다
//   place          제목의 지역보다 match가 넓을 때 「…에서 최근에 나온 단지」에 쓸 이름(동탄 페이지에 봉담·향남 단지가 섞이면 「화성시」). 없으면 제목의 지역
//   head           머리에 쓸 그림의 공고번호. 그림이 없으면 하던 대로 그림이 있는 가장 새 공고
//   gu             구·군별 84㎡ 매매 { from, to, newFrom: 이 해부터 지은 것을 새 아파트로, sgg: { 구·군: 시군구 번호 }, of?: { 주소로 구·군을 못 읽는 공고: 구·군 } } — 블록 gu와 식 GU·GUOF. 거래는 market.mjs --cache로 받는다
//   again          AGAIN이 잘못 고른 무순위를 바로잡는다 { 분양 공고: 무순위 공고 또는 null(없음) }
//   p84            84㎡ 대표 분양가에서 뺄 주택형 { 공고: { drop: ["084.9695P"] } } — 몇 세대뿐인 펜트하우스가 최고가일 때. 이 지역 페이지의 그림·표·식·머리 숫자에 모두 같은 값을 쓴다
//   chartNot       84㎡ 분양가 그림에서 뺄 공고번호 [번호] — 사전청약의 추정 분양가, 한두 세대짜리 잔여 모집. 뺀 까닭은 그림 주석에 적는다
//   resale         분양 뒤 실거래 { sgg, from, to, rows: [{ no, kind: apt|silv, apt }] }. 표 블록 없이 식에서만 써도 되고, 84㎡가 있는 무순위 공고도 된다. 한 공고에 여러 줄(이름이 바뀐 단지, 분양권 뒤의 매매)을 적으면 합쳐서 한 줄로 센다. 표에 일부만 실을 때는 블록에 rows: [공고번호]
//                  단지마다 시·군·구가 다르면 줄에 sgg를 적는다({ no, kind, apt, sgg }). rep이 있으면 rep 범위의 거래를 rep 분양가와 견주고, 5건이 안 되는 단지는 lint가 알린다. 블록에 sort: true면 분양가와 차이가 큰 순
//   dong           동네별 84㎡ 매매 { sgg, from, to } — 블록 dong과 식 DONG에서 쓴다. resale이 없어도 된다
//   블록           open · area · units · result · score(남은 세대 대신 면적별 최저 당첨 가점, 꼴과 from은 result와 같다) · resale · price · lotto(무순위 공고 표, rows: [공고번호]) · dong(동네별 실거래, rows: [[동 이름, 곁에 적을 말]] — 적은 순서 그대로)
//                  · gu(구·군별 분양가와 거래, from: 이날부터 나온 공고, rows: [[구·군, 「공고 n건」 대신 적을 말]] — from부터 공고가 나온 구·군은 모두 있어야 한다) · again(1순위를 채운 단지의 다음 무순위, from) · table(직접 적은 표: head, rows, 「A|b」는 b가 아랫줄)
//                  · more(최초 공고의 본청약 경쟁률 → 처음 나온 추가모집의 세대와 경쟁률, rows: [[묶음 제목, 묶음 이름]], from: 이날부터 나온 최초 공고가 표에 빠짐없이 있는지 본다). 노란 바탕 = 미달
//     more    years: true면 표 위에 해마다 쌓은 본청약 경쟁률 칸 그림(노란 칸 = 미달, from부터 나온 공고 가운데 lh에 결과가 있는 것만) · key: [노란 칸 뜻, 짙은 칸 뜻] · yearNote: 그림 설명
//     result from: 이날부터 나온 공고만 표에 빠짐없이 있는지 본다(그 위의 해마다 그림은 늘 모든 해)
//     price   from: 이날부터 그린다 · max: 이 값(만원)보다 비싼 공고는 빼고 주석에 적는다 · by: { c: 파란 원의 이름, m: 흰 네모의 이름, test: x를 쓰는 식(참이면 파란 원) } — 분양가상한제 대신 다른 기준으로 나눌 때
//   lead·sections  글. 문장의 숫자는 모두 nums·cite·ref에 있어야 한다(아래 lint)
//     nums   [[보이는 글자, 식]]  식은 청약홈 기록에서 계산: r(번호)·G.묶음·sum·p(번호, ㎡)·T(번호, ㎡)·won·ym·md·resale(번호)·DEAL(번호: resale 설정의 단지, 분양가와 견주지 않은 84㎡ 거래)·OPEN·RATED·DONG(동 이름) → { n, mid, top 가장 비싼 거래, direct 뺀 직거래 수 }(GU·DONG에 달을 더 적으면 그달 계약부터: DONG('반송동', '2026-07'))
//            ·LOT(이 지역 무순위 가운데 신청 기록이 있는 공고, 신청 많은 순)·LOTALL(전국)·RATEDALL(전국 분양 공고 1순위, 경쟁률 높은 순)·LIST(이 지역 공고, 새것부터)·rate(경쟁률 → 「0.13대 1」)·n(수에 쉼표). 예: LOTALL.slice(0, 12).filter(x => LOT.includes(x)).length
//            ·GUOF(공고) → 구·군 이름·GU(구·군) → DONG과 같고 fresh: { n, mid, top }(새 아파트)·APT(구·군, 단지 이름, ㎡) → { n, mid, top, direct, built, umd }(gu 자료에서 한 단지만, 거래가 없으면 오류)·receipt(공고) → { start, end }·AGAIN(이날부터) → [{ x: 1순위를 채운 공고, y: 그 단지의 첫 무순위 또는 null }]. 예: AGAIN('2025').filter(a => a.y).length
//            ·PAIRS(pick 페이지의 최초 공고, 새것부터) → [{ x: 최초 공고(lh에 결과가 있으면 x.first = { req, sup, rate }와 x.under — RATED도 이것만 든다), ys: [청약홈의 추가모집 공고], again: [{ date, sup, req, rate, kind, x?: 청약홈 공고 }](청약홈과 lh를 합친 추가모집, 날짜순. 모르는 신청은 null),
//             max: 추가모집 한 번에 나온 가장 많은 세대, last: again의 마지막 또는 null, rate: max / x.units(사전청약 몫까지 — 추가모집에는 사전청약 당첨자가 계약하지 않은 집도 섞인다), wait: 추가모집이 없고 계약이 끝난 지 60일이 안 됨 }]
//            ·LHOF(번호) → 그 최초 공고의 PAIRS 한 칸. 예: LHOF('2026820002').again[0].req·ORPHANS(최초 공고를 찾지 못한 추가모집 공고)·pct(비율 → 「48%」·「1% 미만」). 예: RATED.filter(x => x.under).length
//     링크   [[l:글자|글 키]]는 우리 글(live), [[h:글자|지역 키]]는 지역 페이지(zip/hubs/<키>.json의 slug). 문장과 표의 묶음 제목에 쓴다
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
import { deepUrl, siteUrl, PATH_RE } from './deep.mjs';
import { load, records, receiptOf, stateOf, is84, baseName } from './apply_data.mjs';
import { cut, kindOf, price, priceOf, receiptInfo, innerShell } from './home.mjs'; // home.mjs도 이 파일을 읽는다(돌고 도는 import) — 함수 안에서만 쓰고 맨 바깥에서 부르지 않는다
import { youthData } from './youth.mjs';
import { YBLOCKS, youthPictures, shrinkPictures, headPic, youthWall, youthIssues } from './youth_blocks.mjs';
import { lottoData } from './lotto.mjs';
import { ZBLOCKS, PLACES, lottoIssues } from './lotto_blocks.mjs';
import { ROOT } from '../tistory/common.mjs';

const OUT = join(ROOT, 'preview/rebuild_20261224');
const FAMILY = /우리 가족|우리 아기|우리 아이|아기와 |예비 신혼부부인|우리 기준|우리 부부|아기 계획/, MEDIA = /유튜브|영상|채널|출연자|자막|구독|조회수|외부 분석/, CASUAL = /(해요|에요|예요|세요|어요|아요|네요|죠)[.!?]/, FORECAST = /오를 것|내릴 것|상승할|하락할|전망입니다|예상됩니다/;
const kst = () => new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10);
const n = (v) => v.toLocaleString('ko-KR'), dot = (d) => `${+d.slice(0, 4)}.${+d.slice(5, 7)}`;
const md = (d) => `${+d.slice(5, 7)}월 ${+d.slice(8, 10)}일`, ym = (d) => `${+d.slice(0, 4)}년 ${+d.replace('-', '').slice(4, 6)}월`, day = (d) => `${md(d)}(${'일월화수목금토'[new Date(`${d}T00:00:00Z`).getUTCDay()]})`;
const sum = (a, f) => a.reduce((t, x) => t + f(x), 0), median = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
// 경쟁률: 10 미만은 소수 둘째 자리(0.13과 0.34가 갈리게), 그 위는 첫째 자리
export const rateText = (r) => `${r < 10 ? r.toFixed(2) : n(+r.toFixed(1))}대 1`;
// 추가모집 비율: 소수 없이. 있는데 0%로 보이면 「1% 미만」
const pct = (v) => (v > 0 && v < 0.005 ? '1% 미만' : `${Math.round(v * 100)}%`);
// 대표 분양가 { price, ty }와 그 면적: rep을 적은 페이지는 x.rep. x.p84에 덮어쓰면 home.mjs priceOf가 84㎡ 값이라고 적는다
const rp = (cx, x) => (cx.d.rep ? x.rep : x.p84), m2Of = (cx) => cx.d.rep?.m2 || 84;

// 분양 뒤 84㎡ 실거래(국토교통부, data/rtms_cache): 해제·직거래를 빼고, 거래마다 같은 전용면적 주택형의 최고 분양가를 뺀 값의 중앙값
// fit(대표 면적인가)을 주면 그 면적의 거래를 모두 대표 분양가(rec.rep)와 견준다 — LH 본청약은 주택형이 055.0000O처럼 뭉뚱그려져 거래의 면적과 맞출 수 없다
export function resaleOf(rec, items, fit) {
  // 면적이 가장 가까운 주택형과 견준다(A 84.9948㎡와 B 84.9967㎡처럼 0.005㎡ 안에 둘이 있을 수 있다). 면적이 똑같으면 거래로는 가를 수 없어 가장 비싼 분양가
  const base = (ar) => { const l = rec.types.map((t) => [Math.abs(t.area - ar), t.price]).filter(([g]) => g < 0.0051), m = Math.min(...l.map(([g]) => g)); return l.length ? Math.max(...l.filter(([g]) => g - m < 1e-6).map(([, q]) => q)) : null; };
  const v = items.filter((x) => !x.cancelled && !x.direct && (fit || is84)(x.ar)).map((x) => ({ ...x, base: fit ? rec.rep?.price : base(x.ar) })).filter((x) => x.base);
  return v.length ? { n: v.length, mid: median(v.map((x) => x.amount)), diff: median(v.map((x) => x.amount - x.base)), below: v.filter((x) => x.amount < x.base).length } : { n: 0 };
}
// 동네별 84㎡ 매매: 해제·직거래를 뺀 건수와 중앙값
export function dongOf(items, fit = is84) { const all = items.filter((x) => !x.cancelled && fit(x.ar)), v = all.filter((x) => !x.direct).map((x) => x.amount), direct = all.length - v.length; return v.length ? { n: v.length, mid: median(v), top: Math.max(...v), direct } : { n: 0, direct }; }
// 구·군 이름: 주소에 가장 먼저 나오는 것. 「강서구」 안의 「서구」가 걸리지 않게 앞에 한글이 없을 때만(「부산시남구」처럼 시에 붙여 쓴 것은 된다), 「남구로」 같은 길 이름은 뺀다. 「동래구사직동」은 된다
export function guOf(cfg, x) {
  const g = cfg.of?.[x.no] || Object.keys(cfg.sgg).map((k) => [x.address.search(new RegExp(`(?:(?<![가-힣])|(?<=시))${k}(?![로길청역릉])`)), k]).filter(([i]) => i >= 0).sort((a, b) => a[0] - b[0])[0]?.[1];
  if (!Object.hasOwn(cfg.sgg, g ?? '')) throw new Error(`구·군을 읽지 못한 공고 ${x.no} 「${x.address}」 — gu.of에 적는다`);
  return g;
}
const dealKey = (x) => [x.kind, x.sgg, x.apt].filter(Boolean).join('|'); // 줄에 sgg를 적었으면 다른 시·군·구의 같은 단지 이름과 섞이지 않게 함께 넣는다
// rows: 「종류|단지」(dealKey) → 거래(resale), dong: 동 이름 → 매매(dong), gu: 구·군 → { items: 매매, ym: 자료가 있는 달 }
async function trades({ resale, dong, gu }) {
  const dir = join(ROOT, 'data/rtms_cache'), files = await readdir(dir), out = { rows: new Map(), dong: new Map(), gu: new Map(), at: [] };
  const read = async (kind, cfg, to, keyOf) => {
    for (const f of files) {
      const m = f.match(new RegExp(`^${kind}_${cfg.sgg}_(\\d{6})\\.json$`));
      if (!m || m[1] < cfg.from || m[1] > cfg.to) continue;
      const j = JSON.parse(await readFile(join(dir, f), 'utf8'));
      out.at.push(j.at);
      for (const x of j.items) { const k = keyOf(x); if (to.has(k)) to.get(k).push(x); else to.set(k, [x]); }
    }
  };
  for (const { kind, sgg } of new Map((resale?.rows || []).map((x) => [`${x.kind}|${x.sgg}`, x])).values()) await read(kind, sgg ? { ...resale, sgg } : resale, out.rows, (x) => dealKey({ kind, sgg, apt: x.apt }));
  if (dong) await read('apt', dong, out.dong, (x) => x.umd);
  if (gu) {
    const name = new Map(Object.entries(gu.sgg).map(([g, c]) => [c, g]));
    for (const g of name.values()) out.gu.set(g, { items: [], ym: new Set() });
    await Promise.all(files.map(async (f) => {
      const [, c, ym] = f.match(/^apt_(\d{5})_(\d{6})\.json$/) || [], to = name.has(c) && out.gu.get(name.get(c));
      if (!to || ym < gu.from || ym > gu.to) return;
      const j = JSON.parse(await readFile(join(dir, f), 'utf8'));
      out.at.push(j.at); to.ym.add(ym); to.items.push(...j.items);
    }));
  }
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
  const types = x.types.map((t) => (off.includes(t.ty) ? { ...t, drop: true } : t));
  return { ...x, types, p84: topOf(types, is84) };
}
function topOf(types, fit) { const t = types.filter((q) => !q.drop && fit(q.ty) && q.price).sort((a, b) => b.price - a.price)[0]; return t ? { price: t.price, ty: t.ty } : null; }

// 최초 공고와 추가모집 잇기(pick 페이지). LH가 접수하는 신혼희망타운은 청약홈에 경쟁률이 없어, 다시 나온 세대로 결과를 본다. 청약홈에는 둘을 잇는 칸이 없다.
// 지구 이름 + 블록 번호로 잇는다. 「A4블록·A-4블럭·A-4BL」, 「시흥하중·시흥하중지구」, 「고양장항·장항지구」처럼 표기가 흔들린다. 「하우스토리(부천역곡지구 A-2BL)」는 괄호 안이 지구 이름
function siteOf(x) {
  const m = x.name.match(/([A-Z])-?(\d+(?:-\d+)?)\s*(?:BL|블[록럭])/), at = m ? x.name.slice(0, m.index).replace(/^.*\((?![^)]*\))/, '') : x.name.replace(/신혼희망타운.*$/, '');
  return { at: at.replace(/지구|[^가-힣A-Za-z\d]/g, ''), bl: m ? m[1] + m[2] : '' };
}
const sameSite = (x, y) => { const a = siteOf(x), b = siteOf(y); return x.region === y.region && a.bl === b.bl && Math.min(a.at.length, b.at.length) > 1 && (a.at.endsWith(b.at) || b.at.endsWith(a.at)); };
// 계약이 끝난 지 60일이 안 됐나 — 남은 집이 다시 나올지 아직 모른다
const waiting = (x, today, end) => { const c = x.phases.find((q) => q.k === 'con'); return (Date.parse(today) - Date.parse(c?.end || c?.date || end)) / 864e5 < 60; };
// list는 새것부터. 이은 추가모집에는 repeatOf도 단다(그림과 단지 벽이 최초 공고만 쓰게) — 그래서 list는 사본이어야 한다
function pairsOf(d, list, today, receipt) {
  const PAIRS = [], ORPHANS = [], late = []; // late: 최초 공고가 자료에 없는 블록에서 나온 것. 그 뒤의 공고는 이름에 「추가」가 없어도 최초 공고가 아니다
  for (const x of [...list].reverse()) {
    if (d.notFirst?.includes(x.no)) { late.push(x); continue; }
    const to = PAIRS.find((p) => (d.alias && Object.hasOwn(d.alias, x.no) ? p.x.no === d.alias[x.no] : sameSite(p.x, x)));
    if (to) { to.ys.push(x); x.repeatOf = to.x.no; } else if (x.src === 'remndr' || /추가|잔여|회차/.test(x.name) || late.some((y) => sameSite(x, y))) { ORPHANS.unshift(x); late.push(x); } else { PAIRS.unshift({ x, ys: [] }); x.repeatOf = null; }
  }
  for (const p of PAIRS) {
    // LH가 공지한 결과(d.lh)를 최초 공고와 추가모집에 단다. 청약홈에 없는 추가모집은 again에만 들고, 양쪽에 다 있는 것은 한 번만 센다(번호가 없으면 날짜가 7일 안이고 세대수가 같은 것)
    const h = d.lh?.[p.x.no], more = h?.again || [], left = [...p.ys], took = (a) => { const i = left.findIndex((y) => (a.no ? y.no === a.no : !more.some((b) => b.no === y.no) && y.fresh === a.sup && Math.abs(Date.parse(y.date) - Date.parse(a.date)) <= 7 * 864e5)); return i < 0 ? undefined : left.splice(i, 1)[0]; };
    p.again = [...more.map((a) => ({ ...a, x: took(a) })), ...left.map((x) => ({ date: x.date, sup: x.fresh, x }))].map(({ date, sup, req = null, kind = '추가모집', x }) => ({ date, sup, req, rate: resultOf(req, sup)?.first.rate ?? null, kind, ...(x && { x }) })).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    for (const { x, req, sup } of [{ x: p.x, ...h }, ...p.again]) if (x) Object.assign(x, resultOf(req, sup));
    p.max = Math.max(0, ...p.again.map((a) => a.sup)); Object.assign(p, { last: p.again.at(-1) || null, rate: p.max / p.x.units, wait: !p.again.length && waiting(p.x, today, receipt(p.x)?.end) });
  }
  return { PAIRS, ORPHANS };
}
// 신청 건수를 모르면(null) 결과를 달지 않는다
const resultOf = (req, sup) => (req != null && sup ? { first: { req, sup, rate: req / sup }, under: req < sup } : null);
// 지역 자료 한 벌: 공고 고르기 → 재공고 표시 → 묶음 → 식에서 쓸 이름들
export function contextOf(d, all, trade, today) {
  // 사전청약을 거친 단지는 본청약이 첫 분양이다. 재공고로 묶이면 경쟁률·분양가 표에서 통째로 빠지므로, 본청약을 처음 공고로 보고 그 뒤의 무순위는 본청약에 잇는다
  const pre = new Set(all.filter((x) => x.presale).map((x) => x.no)), main = new Map(all.filter((x) => x.src === 'apt' && pre.has(x.repeatOf)).sort((a, b) => (a.date < b.date ? 1 : -1)).map((x) => [x.repeatOf, x.no]));
  const first = (x) => (pre.has(x.repeatOf) ? { ...x, repeatOf: main.get(x.repeatOf) === x.no ? null : main.get(x.repeatOf) || null } : x);
  const re = new RegExp(d.match), not = d.not && new RegExp(d.not), pick = d.pick ? new Function('x', `return (${d.pick})`) : (x) => re.test(x.address) && !(not && not.test(x.address));
  const fit = d.rep ? (a) => parseFloat(a) >= d.rep.lo && parseFloat(a) < d.rep.hi : is84, own = all.filter((x) => pick(x) && !x.rent).map((x) => (d.alias?.[x.no] ? { ...x, repeatOf: d.alias[x.no] } : first(x))).map((x) => own84(x, d.p84?.[x.no]?.drop)), list = d.rep || d.pick ? own.map((x) => ({ ...x, ...(d.rep && { rep: topOf(x.types, fit) }) })) : own;
  const by = new Map(list.map((x) => [x.no, x])), r = (no) => { const x = by.get(no); if (!x) throw new Error(`이 지역 공고에 없는 번호 ${no}`); return x; };
  const G = Object.fromEntries(Object.entries(d.groups).filter(([, nos]) => typeof nos !== 'string').map(([k, nos]) => [k, nos.map(r)]));
  const receipt = (x) => d.receipt?.[x.no] || receiptOf(x), OPEN = list.filter((x) => ['접수 전', '접수 중'].includes(stateOf(x, today, receipt(x)))).sort((a, b) => (receipt(a).start < receipt(b).start ? -1 : receipt(a).start > receipt(b).start ? 1 : b.fresh - a.fresh)); // 같은 날 시작하면 세대수가 많은 공고부터
  const p = (no, m2) => Math.max(...r(no).types.filter((t) => !t.drop && (m2 === d.rep?.m2 ? fit(t.ty) : m2 === 84 ? is84(t.ty) : Math.floor(t.area) === m2)).map((t) => t.price));
  const resale = (no) => { const c = (d.resale?.rows || []).filter((x) => x.no === no); if (!c.length) throw new Error(`resale 설정에 없는 공고 ${no}`); return resaleOf(r(no), c.flatMap((x) => trade.rows.get(dealKey(x)) || []), d.rep && fit); };
  const DEAL = (no) => dongOf((d.resale?.rows || []).filter((x) => x.no === no).flatMap((x) => trade.rows.get(dealKey(x)) || []), fit);
  const since = (l, from) => (from ? l.filter((x) => x.ym >= from) : l), DONG = (umd, from) => { if (!d.dong) throw new Error('dong 설정이 없음'); return dongOf(since(trade.dong.get(umd) || [], from), fit); };
  const pairs = d.pick ? pairsOf(d, list, today, receipt) : {}, plainSale = (x) => d.pick || x.special === '일반'; // 유형 페이지는 그 유형이 모두 견줄 공고다
  const RATED = list.filter((x) => x.src === 'apt' && plainSale(x) && !x.repeatOf && x.first), T = (no, m2) => r(no).types.find((t) => Math.floor(t.area) === m2);
  const LOTALL = all.filter((x) => x.src === 'remndr' && x.first).map((x) => by.get(x.no) || x).sort((a, b) => b.first.req - a.first.req), LOT = LOTALL.filter((x) => by.has(x.no));
  const RATEDALL = all.filter((x) => x.src === 'apt' && x.special === '일반' && !x.rent && x.first).sort((a, b) => b.first.rate - a.first.rate);
  const hasGu = () => { if (!d.gu) throw new Error('gu 설정이 없음'); }, GUOF = (x) => { hasGu(); return guOf(d.gu, typeof x === 'string' ? r(x) : x); }, seen = new Map();
  const GU = (g, from) => { hasGu(); if (!Object.hasOwn(d.gu.sgg, g)) throw new Error(`gu 설정에 없는 구·군 ${g}`); if (from) return dongOf(since(trade.gu?.get(g)?.items || [], from), fit); if (!seen.has(g)) { const l = trade.gu?.get(g)?.items || [], { direct, ...fresh } = dongOf(l.filter((x) => x.built >= d.gu.newFrom), fit); seen.set(g, { ...dongOf(l, fit), fresh }); } return seen.get(g); };
  const APT = (g, apt, m2) => { const l = (trade.gu?.get(g)?.items || []).filter((x) => x.apt === apt && Math.floor(x.ar) === m2 && !x.cancelled), v = l.filter((x) => !x.direct).map((x) => x.amount), built = l[0]?.built; if (!v.length) throw new Error(`거래가 없는 단지 ${g} ${apt} ${m2}㎡`); return { n: v.length, mid: median(v), top: Math.max(...v), direct: l.length - v.length, built, umd: l[0].umd }; };
  // 1순위를 채운 단지의 다음 무순위. baseName은 회차를 떼므로 「경동리인뷰」와 「경동리인뷰 2차」가 같아진다 — 이미 다른 분양 공고의 재공고로 묶인 것(repeatOf)은 뺀다. 불법행위 재공급과 조합원 취소분은 남은 물량이 아니라서 뺀다
  const nick = (x) => baseName(x.name).replace(/본청약|BL|블록/g, ''), kin = (x, y) => y.repeatOf === x.no || (!RATED.some((z) => z.no === y.repeatOf) && nick(x) && nick(y) && (nick(x).includes(nick(y)) || nick(y).includes(nick(x))) && (!d.gu || GUOF(x) === GUOF(y)));
  const AGAIN = (from = '') => RATED.filter((x) => x.date >= from && !x.under && receipt(x)?.end < today).map((x) => ({ x, y: d.again && Object.hasOwn(d.again, x.no) ? (d.again[x.no] ? r(d.again[x.no]) : null) : list.filter((y) => y.src === 'remndr' && y.secd !== '불법행위 재공급' && plainSale(y) && y.date > x.date && kin(x, y)).at(-1) || null }));
  const cx = { d, list, r, G, fit, ...pairs, OPEN, RATED, RATEDALL, LOT, LOTALL, receipt, p, resale, DEAL, DONG, GUOF, GU, APT, AGAIN, T, today, trade, sum, won, md, ym, day, n, max: Math.max, min: Math.min };
  // 식으로 적은 묶음은 나머지가 다 선 뒤에, 적은 순서대로(앞의 묶음을 G.이름으로 쓸 수 있다)
  for (const [k, e] of Object.entries(d.groups)) if (typeof e === 'string') { try { const v = evalIn(cx, e); if (!Array.isArray(v)) throw new Error('공고 배열이 아님'); G[k] = v.map((x) => r(typeof x === 'string' ? x : x?.no)); } catch (err) { throw new Error(`묶음 「${k}」의 식: ${err.message}`); } }
  return cx;
}
const envOf = (cx) => ({ r: cx.r, G: cx.G, OPEN: cx.OPEN, RATED: cx.RATED, RATEDALL: cx.RATEDALL, LIST: cx.list, LOT: cx.LOT, LOTALL: cx.LOTALL, p: cx.p, T: cx.T, resale: cx.resale, DEAL: cx.DEAL, DONG: cx.DONG, GUOF: cx.GUOF, GU: cx.GU, APT: cx.APT, AGAIN: cx.AGAIN, PAIRS: cx.PAIRS, LHOF: (no) => { const p = cx.PAIRS?.find((q) => q.x.no === no); if (!p) throw new Error(`최초 공고가 아닌 번호 ${no}`); return p; }, ORPHANS: cx.ORPHANS, receipt: cx.receipt, sum, won, md, ym, day, n, rate: rateText, pct, max: Math.max, min: Math.min, TODAY: cx.today, RS: cx.d.resale || cx.d.dong || cx.d.gu, RS_AT: cx.trade.at, Y: cx.Y, Z: cx.Z });
// 식은 이 저장소의 zip/hubs/*.json에 우리가 쓴 것만 넣는다(밖에서 온 글자를 계산하지 않는다). more: 그 식에만 주는 이름(그림 by.test의 x)
const evalIn = (cx, expr, more) => { const e = { ...envOf(cx), ...more }; return new Function(...Object.keys(e), `return (${expr})`)(...Object.values(e)); };
// 글 속 {{이름}}에 넣을 값(자료의 vals): 글자는 그대로, 수는 쉼표를 넣어. 쓸 수 없는 값은 { bad: 까닭 }
const VAL = /\{\{\s*([^{}]*?)\s*\}\}/g;
function valsOf(cx) {
  return Object.fromEntries(Object.entries(cx.d.vals || {}).map(([k, e]) => {
    try { const v = evalIn(cx, e), s = typeof v === 'number' && Number.isFinite(v) ? n(v) : typeof v === 'string' ? v : ''; return [k, s.trim() && !/undefined|NaN|null|Infinity|\[object/.test(s) ? { s } : { bad: `값이 「${v}」` }]; } catch (err) { return [k, { bad: err.message }]; }
  }));
}
// {{이름}}을 바꾼 사본. 없는 이름과 못 쓰는 값은 그대로 남겨 lint가 알리게 한다. put: 값 대신 넣을 글자(lint가 넣은 값의 숫자를 근거 검사에서 뺄 때)
function filled(d, vals, put) {
  const t = (x) => (typeof x === 'string' ? x.replace(VAL, (m, k) => (vals[k]?.s ? put ?? vals[k].s : m)) : Array.isArray(x) ? x.map(t) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, t(v)])) : x);
  return d.vals ? { ...d, figures: t(d.figures), lead: { ...d.lead, p: t(d.lead.p) }, sections: d.sections.map((s) => ({ ...s, h: t(s.h), body: t(s.body) })) } : d;
}
// 계산 값이 보이는 글자와 같은가: 글자면 그대로, 수면 단위(억·만원 / 대 1 / 그 밖)에 맞춰 본다
export function sameShown(shown, v) {
  if (typeof v === 'string') return v === shown;
  if (typeof v !== 'number' || !Number.isFinite(v)) return false;
  if (/[억만]/.test(shown)) return shown.replace(/원$/, '') === won(Math.abs(v)).replace(/원$/, '');
  const m = shown.match(/[\d,]+(?:\.(\d+))?/);
  return !!m && Number(m[0].replace(/,/g, '')) === Number(v.toFixed(m[1]?.length || 0));
}

const LINK = /\[\[l:([^\[\]|]+)\|([\w-]+)\]\]/g, HUB = /\[\[h:([^\[\]|]+)\|([\w-]+)\]\]/g, HL = /\[\[([yrg]):([^\[\]]+)\]\]/g;
const plain = (t) => t.replace(LINK, '$1').replace(HUB, '$1').replace(HL, '$2');
// 줄 끝에서 갈라지면 읽기 나쁜 것(4억 / 7,048만원, 1월 / 4일, 0.13대 / 1, A- / 10블록, 59 / ㎡)은 한 덩어리로 묶는다
const nowrap = (h) => h.split(/(<[^>]+>)/).map((x) => (x.startsWith('<') ? x : x.replace(/\d+억 [\d,]+만원?~?|\d+월 \d+일|[\d,.]+대 1|[A-Z]\d*-\d+(?:블록)?|[\d.]+㎡당?/g, (m) => `<span class="az-nw">${m}</span>`))).join('');
const inline = (t, d) => nowrap(esc(t).replace(LINK, (_, s, k) => `<a href="${esc(d.live[k])}">${s}</a>`).replace(HL, (_, c, s) => `<mark class="az-hl ${c}">${s}</mark>`));

// 표: 머리 [이름, …], 줄은 칸 배열 또는 { group, more }(묶음 이름 줄, more: 긴 표에서 줄 끝에 다시 적을 머리글). 첫 칸만 글자, 나머지는 숫자 칸. 휴대폰에서도 접지 않는다(3~4칸, 덧붙는 말은 small로 아래 줄). wide: 칸 너비(%) — inner.css의 기본 너비가 맞지 않는 표만.
// fit: 칸이 꽉 찬 표 — 좁은 화면에서 글자를 조금 줄이고 c4를 붙이지 않는다(크롬은 inner.css의 .c4 th 너비와 col 너비 가운데 큰 쪽을 써서 wide가 틀어진다)
const grid = (cap, head, rows, wide, fit) => `<table class="tb${fit ? '" style="font-size:min(16px,3.85vw)' : ` c${head.length}`}"><caption>${esc(cap)}</caption>${wide ? `<colgroup>${wide.map((w) => `<col style="width:${w}%">`).join('')}</colgroup>` : ''}<thead><tr>${head.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.map((x) => (x.group ? `<tr class="g"><th scope="colgroup" colspan="${head.length - (x.more || []).length}">${x.group}</th>${(x.more || []).map((m) => `<th scope="col" style="font-size:14px;vertical-align:bottom">${m}</th>`).join('')}</tr>` : `<tr>${x.map((c) => `<td>${c}</td>`).join('')}</tr>`)).join('')}</tbody></table>`;
const sm = (t) => `<small>${t}</small>`, nw = (t) => `<span class="az-nw">${t}</span>`, bare = (v) => won(v).replace('원', '');
const rateCell = (x) => (x.under ? `<b class="u">${rateText(x.first.rate)}</b>` : rateText(x.first.rate)); // 노란 바탕 = 1순위 미달
const blockNw = (h) => h.replace(/[A-Z]-\d+(?:-\d+)?(?:블록)?/g, (m) => `<span class="az-nw">${m}</span>`), nameOf = (cx, x) => { const t = blockNw(esc(cx.d.short[x.no] || x.name)), u = cx.d.live[x.no]; return u ? `<a href="${esc(u)}">${t}</a>` : t; };
const priceTail = (cx, x) => { const q = rp(cx, x); return q ? ` · ${nw(bare(q.price))}` : ''; }; // 표의 공고월 뒤에 붙는 대표 분양가

/* ---------- 그림 ---------- */
// 공식 조감도·투시도(data/zip_views.json)와 직접 모은 큰 그림(data/zip_front_photos/index.json). 그림마다 출처를 함께 적는다.
// { 공고번호: { url: 사이트에 올라간 주소(없으면 null), local: 미리보기 폴더에서 본 길, credit, label, w, h } }. 큰 그림의 url은 지역 페이지에서만 sitePictures()가 더한다
const PHOTOS = 'data/zip_front_photos', SKIP = new Set(['2026910280', '2026910283', '2026910281']); // 지도 2장, 글자표가 붙은 그림 1장
const entry = (v, local, url, w, h) => ({ url, local, w, h, label: v.label || '조감도', credit: `${v.label || '조감도'} · ${v.site || (/lh\.or\.kr/.test(v.page || '') ? 'LH 청약플러스 공고' : '분양 홈페이지')}` });
export async function loadPictures(root = ROOT) {
  const read = async (f) => JSON.parse(await readFile(join(root, f), 'utf8').catch(() => '{}')), [views, photos] = await Promise.all([read('data/zip_views.json'), read(`${PHOTOS}/index.json`)]), out = {};
  const put = (no, v, local, url, w, h) => { if (!SKIP.has(no)) out[no] = entry(v, local, url, w, h); };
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
// 아직 승인받지 않은 그림(data/<키>_photos/index.json, 꼴은 zip_front_photos와 같다)을 미리보기에만 더한다. url을 주지 않아 사이트 본문에는 나오지 않고, 이미 있는 공고의 그림은 바꾸지 않는다
export async function draftPictures(pics, key, root = ROOT) {
  const dir = `data/${key}_photos`, more = JSON.parse(await readFile(join(root, dir, 'index.json'), 'utf8').catch(() => '{}'));
  for (const [no, v] of Object.entries(more)) if (v?.file && !pics[no] && !SKIP.has(no)) pics[no] = entry(v, `../../${dir}/${v.file}`, null, v.w, v.h);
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
  const ours = (x) => !cx.d.now || !!evalIn(cx, cx.d.now, { x }), sale = chartRows(cx).filter(ours), day = sale.at(-1)?.date, latest = sale.filter((x) => x.date === day), ps = latest.map((x) => rp(cx, x).price);
  const done = cx.RATED.filter((x) => receiptOf(x)?.end < cx.today && ours(x)), rated = done.slice(0, 5);
  return { done, next: cx.OPEN[0] || null, latest, lo: ps.length ? Math.min(...ps) : null, hi: ps.length ? Math.max(...ps) : null, rated, under: rated.filter((x) => x.under).length };
}
// own: 자료에 직접 적은 머리 숫자(figures)
function figures(cx, own) {
  const s = nowOf(cx), out = [], short = (x) => nw(esc(cx.d.short[x.no] || plainName(x)));
  if (s.next) { const r = cx.receipt(s.next), on = r.start <= cx.today, more = (cx.Z ? cx.OPEN.filter((x) => cx.receipt(x).start === r.start) : cx.OPEN).length - 1; out.push([on ? '접수 마감' : '청약 시작', nw(md(on ? r.end : r.start)), `${short(s.next)} ${nw(`${n(s.next.fresh)}세대`)}${more ? ` ${nw(`외 ${more}곳`)}` : ''}`]); }
  if (own) return [...out, ...own.map((f) => [f.k, f.v, f.t || ''].map((t) => nowrap(esc(t))))].slice(0, 3);
  if (s.latest.length) out.push([`최근 공고의 ${m2Of(cx)}㎡ 최고 분양가`, s.lo === s.hi ? nw(bare(s.hi)) : `${nw(`${bare(s.lo)}~`)}${nw(bare(s.hi))}`, s.latest.length > 1 ? `${nw(when(s.latest[0].date, cx.today))}에 나온 공고 ${s.latest.length}건 기준` : `${short(s.latest[0])}, ${nw(`${when(s.latest[0].date, cx.today)} 공고 기준`)}`]);
  if (s.rated.length) { const k = s.rated.length, d = s.rated.at(-1).date; const since = (v) => s.done.filter((x) => x.date >= v).length === k, y = d.slice(0, 4) === cx.today.slice(0, 4) ? '' : `${+d.slice(0, 4)}년 `; // 다섯 건만 보므로 같은 달에 여섯째가 있으면 「11월 이후」가 틀린 말이 된다
    // 유형 페이지는 LH 결과를 아직 못 받은 공고가 사이에 있을 수 있어 「11월 이후에 나온 공고」라고 하지 않는다
    out.push([cx.d.pick ? '최근 본청약 결과' : '최근 1순위 결과', s.under === k ? nw(`${k}건 모두 미달`) : s.under ? nw(`${k}건 중 ${s.under}건 미달`) : nw(`${k}건, 미달 없음`), cx.d.pick ? `결과를 확인한 최근 공고 ${nw(`${k}건`)} 기준` : since(d.slice(0, 7)) ? `${nw(`${y}${+d.slice(5, 7)}월`)} 이후에 나온 공고 기준` : since(d) ? `${nw(`${y}${md(d)}`)} 이후에 나온 공고 기준` : `최근에 나온 공고 ${nw(`${k}건`)} 기준`]); }
  return out.map(([k, v, t], i) => [k, v, cx.d.nowPlace && !(s.next && !i) ? `${nw(esc(`${cx.d.nowPlace}에서`))} ${t}` : t]);
}

// 신혼희망타운에는 1순위가 없는데 청약홈 자료는 접수일을 1순위·2순위 칸에 나누어 적는다 — 유형 페이지에서는 「접수」 한 줄로 합친다
const lhDates = (cx, rows) => (cx.d.pick && rows.every(([k]) => /순위$/.test(k)) ? [['접수', rows[0][1], rows.at(-1)[2]]] : rows);
const BLOCKS = {
  // 지금 넣을 수 있는 공고 — 자료에서 접수가 안 끝난 것만. 노란 칸에 날짜, 그 옆에 조건
  open: (cx) => `<p class="src">${ym(cx.today)} ${+cx.today.slice(8)}일 기준</p>` + (cx.OPEN.length ? cx.OPEN.map((x) => {
    const c = cx.d.receipt?.[x.no], w = x.phases.find((q) => q.k === 'win'), tys = [...new Set(x.types.map((t) => Math.floor(t.area)))].map((a) => { const ps = x.types.filter((t) => Math.floor(t.area) === a), top = ps.filter((t) => !t.drop); return [a, Math.max(...(top.length ? top : ps).map((t) => t.price)), sum(ps, (t) => t.general), sum(ps, (t) => t.special)]; });
    const [sp, gen] = ['sp', 'gen'].map((k) => x.src === 'remndr' && x.phases.find((q) => q.k === k)), dates = c?.rows?.map(([k, v, e]) => [k, v, e || v]) || (sp && gen && sp.date !== gen.date ? [['특별공급', sp.date, sp.end || sp.date], ['일반공급', gen.date, gen.end || gen.date]] : lhDates(cx, receiptInfo(x).rows)), dow = (v) => `${'일월화수목금토'[new Date(`${v}T00:00:00Z`).getUTCDay()]}요일`;
    return `<div class="on"><div class="dt">${dates.map(([k, a, b]) => `<p><span>${x.src === 'remndr' ? `${x.secd === '불법행위 재공급' ? '재공급' : '무순위'} ${k}` : k}</span><b>${nw(md(a))}${a === b ? '' : nw(`~${a.slice(0, 7) === b.slice(0, 7) ? `${+b.slice(8)}일` : md(b)}`)}</b><span>${a === b ? dow(a) : `${dow(a)}~${dow(b)}`}</span></p>`).join('')}</div><div class="in"><h3>${nameOf(cx, x)}</h3><dl>${[[x.src === 'remndr' ? '모집 세대' : '새로 모집하는 세대', `${n(x.fresh)}세대${(x.src === 'remndr' || cx.d.pick) && !(sum(x.types, (t) => t.special) && sum(x.types, (t) => t.general)) ? '' : sm(`특별공급 ${n(sum(x.types, (t) => t.special))} · 일반공급 ${n(sum(x.types, (t) => t.general))}`)}`], ['최고 분양가', tys.map(([a, pr]) => nw(`${sm(`${a}㎡`)} ${won(pr)}`)).join('<br>')], ...(w ? [['당첨 발표', day(w.date)]] : []), ['입주 예정', ym(x.move)]].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl><p class="to"><a href="${esc(x.url)}">청약홈 공고 상세</a>${c?.where ? `<span>접수는 ${esc(c.where)}</span>` : ''}</p></div></div>`;
  }).join('') : '<p class="none">지금 접수 중이거나 곧 접수가 시작되는 분양 공고가 없습니다.</p>'),
  // 지구 하나를 공고별로: 분양가와 1순위
  area: (cx, b) => grid(b.caption, ['블록·단지', '최고 분양가', cx.d.pick ? '본청약 경쟁률' : '1순위 경쟁률'], b.rows.filter(([, g]) => cx.G[g].length).flatMap(([title, g]) => [{ group: title }, ...cx.G[g].map((x) => {
    const q = rp(cx, x), top = q ? [m2Of(cx), q.price] : x.types.reduce((a, t) => (t.price > a[1] ? [Math.floor(t.area), t.price] : a), [0, 0]);
    return [`${nameOf(cx, x)}${sm(`${dot(x.date)} · ${x.fresh < x.units ? `신규 ${n(x.fresh)}세대` : `${n(x.fresh)}세대`}`)}`, `${bare(top[1])}${sm(`전용 ${top[0]}㎡`)}`, x.first ? `${rateCell(x)}${sm(`${n(x.first.req)}건 / ${n(x.first.sup)}세대`)}` : `<span class="na">자료 없음</span>`];
  })])),
  // 신혼희망타운처럼 경쟁률이 없는 묶음: 새로 뽑는 세대를 크게, 한 면적의 분양가를 곁에
  units: (cx, b) => `<p class="cap">${esc(b.caption)}</p><div class="ut">${b.rows.map(([title, g]) => `<div><h3>${title}</h3><ol>${cx.G[g].map((x) => `<li><span class="nm">${nameOf(cx, x)}${sm(dot(x.date))}</span><b class="num">${n(x.fresh)}<small>세대</small></b><span class="pr">${b.m2}㎡ 최고 분양가 ${nw(bare(cx.p(x.no, b.m2)))}</span></li>`).join('')}</ol></div>`).join('')}</div>`,
  // 1순위 접수·남은 세대·가점
  result: (cx, b) => grid(b.caption, [`단지 · ${m2Of(cx)}㎡ 분양가`, '1순위', '남은 세대', '최저 가점'], b.rows.filter(([, g]) => cx.G[g].length).flatMap(([title, g]) => [{ group: title }, ...cx.G[g].map((x) => [`${nameOf(cx, x)}${sm(`${dot(x.date)}${priceTail(cx, x)}`)}`, rateCell(x), x.first.left ? n(x.first.left) : '0', x.score ? `${x.score.low}점` : '<span class="na">-</span>'])])),
  // 1순위를 늘 채우는 지역용: 남은 세대 대신 주택형마다의 최저 당첨 가점(가장 낮은 주택형~가장 높은 주택형). 가점제 비율이 갈리는 60㎡에서 나눈다
  score: (cx, b) => grid(b.caption, [`단지 · ${m2Of(cx)}㎡ 분양가`, '1순위', '60㎡ 이하', '60㎡ 초과'], b.rows.filter(([, g]) => cx.G[g].length).flatMap(([title, g], i) => [{ group: title, more: i ? ['60㎡ 이하', '60㎡ 초과'] : [] }, ...cx.G[g].map((x) => {
    const low = (f) => { const l = x.types.filter((t) => t.score && f(t.area)).map((t) => t.score.low), a = Math.min(...l), z = Math.max(...l); return l.length ? nw(`${a < z ? `${a}~` : ''}${z}점`) : '<span class="na">-</span>'; };
    return [`${nameOf(cx, x)}${sm(`${cx.d.gu ? `${esc(cx.GUOF(x))} · ` : ''}${dot(x.date)}${priceTail(cx, x)}`)}`, rateCell(x), low((a) => a <= 60), low((a) => a > 60)];
  })]), [36, 25, 19.5, 19.5], true),
  // 분양가와 실거래가의 차이: 0에서 왼쪽은 분양가보다 낮게, 오른쪽은 높게 거래된 곳
  resale: (cx, b) => {
    const all = cx.d.resale.rows, l = (b.rows || [...new Set(all.map((x) => x.no))]).map((no) => ({ kinds: [...new Set(all.filter((x) => x.no === no).map((x) => x.kind))], s: cx.resale(no), q: cx.r(no) })).filter(({ s }) => !cx.d.rep || s.n).sort((a, c) => (b.sort ? c.s.diff - a.s.diff : 0)), lo = Math.max(0, ...l.map(({ s }) => -s.diff)), hi = Math.max(0, ...l.map(({ s }) => s.diff)), pc = (v) => +((v / (lo + hi || 1)) * 100).toFixed(1);
    return `<div class="rv" style="--z:${pc(lo)}%">${grid(b.caption, ['단지', '최근 거래 중앙값', '분양가와 차이'], l.map(({ kinds, s, q }) => [`${nameOf(cx, q)}${sm(`${dot(q.date)} ${cx.d.rep ? '공고' : '분양'} ${nw(bare(rp(cx, q).price))}`)}`, `${bare(s.mid)}${sm(`${kinds.length > 1 ? '거래' : kinds[0] === 'silv' ? '분양권' : '매매'} ${s.n}건`)}`, `<span>${s.diff < 0 ? '-' : '+'}${bare(Math.abs(s.diff))}</span><i${s.diff < 0 ? ' class="dn"' : ''} style="--w:${pc(Math.abs(s.diff))}%"></i>`]))}</div>`;
  },
  price: (cx, b) => chart(cx, b),
  // 직접 적은 표: { caption, head: [열 이름], rows: [[칸]], wide?: [열 너비 %] }. 칸의 「A|b」는 b를 아랫줄 작은 글로, 빈칸은 줄표로. 숫자는 문장과 똑같이 nums·ref로 근거를 단다
  table: (cx, b) => grid(b.caption, b.head, b.rows.map((row) => row.map((c, i) => { const [t, sub] = c.split('|'); return `${t ? (i ? nw(esc(t)) : esc(t)) : '<span class="na">-</span>'}${sub ? sm(nw(esc(sub))) : ''}`; })), b.wide, !!b.wide),
  // 무순위 공고: 분양가는 그 공고 주택형의 최저~최고, 신청은 접수 전체
  lotto: (cx, b) => grid(b.caption, ['공고', '모집 세대', '분양가', '신청'], b.rows.map((no) => {
    const x = cx.r(no), ps = x.types.filter((t) => t.price).map((t) => t.price), lo = Math.min(...ps), hi = Math.max(...ps), a = [...new Set(x.types.map((t) => Math.floor(t.area)))].sort((p, q) => p - q);
    return [`${nameOf(cx, x)}${sm(dot(x.date))}`, n(x.fresh), ps.length ? `${lo < hi ? `${nw(`${bare(lo)}~`)}<br>${nw(bare(hi))}` : bare(hi)}${sm(`${a.length > 2 ? `${a[0]}~${a.at(-1)}` : a.join('·')}㎡`)}` : '<span class="na">자료 없음</span>', x.first ? `${n(x.first.req)}건${sm(rateText(x.first.rate))}` : '<span class="na">자료 없음</span>'];
  }), [30, 12, 31, 27], b.rows.some((no) => cx.r(no).types.some((t) => t.price >= 1e5))), // 10억이 넘는 값은 휴대폰에서 칸을 넘친다
  // 구·군별: 그 뒤 나온 분양 공고의 84㎡ 최고 분양가(최저~최고)와 84㎡ 매매 중앙값(새 아파트·전체). 5건이 안 되면 값을 적지 않는다
  gu: (cx, b) => grid(b.caption, [b.rows.every(([g]) => /구$/.test(g)) ? '구' : '구·군', `${m2Of(cx)}㎡ 최고 분양가`, `${cx.d.gu?.newFrom}년 이후 준공`, '전체 거래'], b.rows.map(([g, note]) => {
    const l = saleOf(cx, b.from).filter((x) => cx.GUOF(x) === g), ps = l.filter((x) => rp(cx, x) && !cx.d.chartNot?.includes(x.no)).map((x) => rp(cx, x).price), lo = Math.min(...ps), hi = Math.max(...ps), s = cx.GU(g), mid = (v) => `${v.n < 5 ? '<span class="na">거래 적음</span>' : bare(v.mid)}${sm(`${n(v.n)}건`)}`;
    return [`${esc(g)}${note || l.length ? sm(note ? esc(note) : `공고 ${l.length}건`) : ''}`, ps.length ? (lo < hi ? `${nw(`${bare(lo)}~`)}<br>${nw(bare(hi))}` : bare(hi)) : `<span class="na">${l.length ? `${m2Of(cx)}㎡ 없음` : '공고 없음'}</span>`, mid(s.fresh), mid(s)];
  }), [17.5, 28.5, 27, 27], true),
  // 1순위를 채운 단지가 무순위로 다시 나왔나. 계약이 끝난 지 60일이 안 된 곳은 아직 모르므로 「-」, 지났는데 없으면 「없음」
  again: (cx, b) => grid(b.caption, ['단지', '1순위 경쟁률', '무순위 물량', '무순위 신청'], cx.AGAIN(b.from).map(({ x, y }) => {
    const wait = waiting(x, cx.today, cx.receipt(x).end), na = (t) => `<span class="na">${t}</span>`, st = y && stateOf(y, cx.today, cx.receipt(y));
    return [`${nameOf(cx, x)}${sm(`${dot(x.date)} · ${nw(`${n(x.fresh)}세대`)}`)}`, `${rateText(x.first.rate)}${sm(`${n(x.first.req)}건/${n(x.first.sup)}`)}`, y ? `${n(y.fresh)}세대` : na(wait ? '-' : '없음'), !y ? na('-') : y.first ? `${n(y.first.req)}건${sm(rateText(y.first.rate))}` : na(st === '접수 끝' ? '자료 없음' : st)];
  }), [30, 30, 18, 22], true),
  // 최초 공고의 본청약 경쟁률 → 처음 나온 추가모집의 세대와 경쟁률. 「없음」과 「-」의 기준은 again과 같다. 작은 글은 칸이 좁으면 낱말 사이에서 꺾인다(표의 칸은 줄을 바꾸지 않는다)
  more: (cx, b) => grid(b.caption, [`단지 · ${m2Of(cx)}㎡ 분양가`, '본청약 경쟁률', '추가모집', '추가모집 경쟁률'], b.rows.map(([title, g]) => [title, cx.G[g].map((x) => cx.PAIRS.find((p) => p.x === x)).filter(Boolean)]).filter(([, l]) => l.length).flatMap(([title, l]) => [{ group: title }, ...l.map((p) => {
    const na = (s) => `<span class="na">${s}</span>`, sub = (...l) => `<small style="white-space:normal">${l.map(nw).join(' ')}</small>`, [a] = p.again, st = stateOf(p.x, cx.today, cx.receipt(p.x));
    return [`${nameOf(cx, p.x)}${sm(`${dot(p.x.date)}${priceTail(cx, p.x)}`)}`, p.x.first ? `${rateCell(p.x)}${sub(`${n(p.x.first.req)}건 /`, `${n(p.x.first.sup)}세대`)}` : na(st === '접수 끝' ? '자료 없음' : st), a ? `${n(a.sup)}세대${p.again.length > 1 ? sub(`${dot(a.date)}부터`, `${p.again.length}번`) : sm(dot(a.date))}` : na(p.wait ? '-' : '없음'), !a ? '' : a.rate == null ? na('-') : `${a.rate >= 1000 ? `${n(Math.round(a.rate))}대 1` : rateCell({ under: a.req < a.sup, first: a })}${sm(`${n(a.req)}건`)}`]; // 네 자리 경쟁률은 휴대폰 칸을 넘친다
  })]), [26, 25, 26, 23], true),
  // 동네별 84㎡ 매매 중앙값. 줄은 자료에 적은 순서 그대로
  dong: (cx, b) => grid(b.caption, ['동네', '거래 건수', '중앙값'], b.rows.map(([umd, note]) => { const s = cx.DONG(umd); return [`${esc(umd)}${note ? sm(esc(note)) : ''}`, `${n(s.n)}건`, s.n ? bare(s.mid) : '<span class="na">자료 없음</span>']; })),
};
// 구역 모양을 새로 만들지 않은 블록은 있는 모양을 빌린다. inner.css를 고치면 템플릿을 다시 올릴 때까지 매일 갱신이 멈춘다(front.mjs onTemplate)
const LOOK = { lotto: 'area', dong: 'result', gu: 'area', again: 'result', score: 'result', more: 'result', table: 'area' };

// 해마다 나온 분양 공고를 칸으로 쌓는다(첫 화면 그래프와 같은 칸, 노랑 = 1순위 미달). 한 해에 14건이 넘는 지역은 글자를 빼고 작은 칸으로
// more: more 블록을 주면 그 표의 from부터 나온 공고만 쌓고, 범례와 설명은 블록의 key·yearNote
export function yearBlocks(cx, more) {
  const l = cx.RATED.filter((x) => receiptOf(x)?.end < cx.today && x.date >= (more?.from || '')), ys = l.map((x) => +x.date.slice(0, 4)), y0 = Math.min(...ys), y1 = Math.max(...ys);
  if (l.length < 2 || y0 === y1) return '';
  const cols = Array.from({ length: y1 - y0 + 1 }, (_, i) => [y0 + i, l.filter((x) => +x.date.slice(0, 4) === y0 + i).sort((a, b) => a.first.rate - b.first.rate)]), small = Math.max(...cols.map(([, c]) => c.length)) > 14;
  const rate = (x) => (x.first.rate >= 1000 ? n(Math.round(x.first.rate)) : rateText(x.first.rate).replace('대 1', '')), name = (x) => esc((cx.d.short[x.no] || plainName(x)).replace(/\s*\([^)]*\)/g, '')), [on, off] = (more ? more.key : ['1순위 미달', '1대 1 이상']).map(esc);
  const alt = `연도별 ${more ? '본청약' : '1순위'} 결과. ${cols.map(([y, c]) => (c.length ? `${y}년 ${c.length}건 가운데 ${c.filter((x) => x.under).length}건 미달` : `${y}년 공고 없음`)).join(', ')}.`;
  return `<figure class="yb${small ? ' sm' : ''}"><p class="key"><span class="u">${on}</span><span class="o">${off}</span></p><div role="img" aria-label="${alt}">${cols.map(([y, c]) => `<div>${c.map((x) => `<i${x.under ? ' class="u"' : ''}>${small ? '' : `<span>${blockNw(name(x))}</span><b>${rate(x)}</b>`}</i>`).join('')}<em>${y}<small>년</small></em></div>`).join('')}</div><figcaption class="src">${more ? nowrap(esc(more.yearNote || '')) : `한 칸은 공고 하나를 뜻합니다.${small ? '' : ' 칸 안의 숫자는 1순위 경쟁률(몇 대 1)입니다.'}`}</figcaption></figure>`;
}

// 84㎡ 최고 분양가를 공고일 순서로 찍은 그림. 스크립트 없이 좁은 화면용·넓은 화면용 두 장을 두고 CSS로 하나만 보인다(한 장을 줄이면 휴대폰에서 글자가 7px이 된다)
export function chartRows(cx) { return saleOf(cx).filter((x) => rp(cx, x) && !cx.d.chartNot?.includes(x.no)).sort((a, b) => (a.date < b.date ? -1 : 1)); }
// 구·군 표와 그 검사가 함께 쓰는 분양 공고(84㎡가 없어도 센다). 유형 페이지는 최초 공고만
const saleOf = (cx, from = '') => (cx.PAIRS ? cx.PAIRS.map((p) => p.x) : cx.list.filter((x) => x.src === 'apt' && x.special === '일반' && !x.repeatOf)).filter((x) => x.date >= from);
// 이 블록이 그리는 점: from보다 앞선 공고와 max(만원)보다 비싼 공고는 뺀다
const drawn = (cx, b) => chartRows(cx).filter((x) => x.date >= (b.from || '') && rp(cx, x).price <= (b.max || Infinity));
function chart(cx, b) {
  const rows = drawn(cx, b), t = (d) => Date.parse(d), y0 = +rows[0].date.slice(0, 4), y1 = +rows.at(-1).date.slice(0, 4) + 1, lo1 = Math.floor(Math.min(...rows.map((x) => rp(cx, x).price)) / 1e4), hi1 = Math.ceil(Math.max(...rows.map((x) => rp(cx, x).price)) / 1e4);
  // 값의 폭이 9억을 넘으면 눈금을 짝수 억마다. 점이 60개를 넘으면 작게
  const step = hi1 - lo1 > 9 ? 2 : 1, lo = lo1 - (lo1 % step), hi = hi1 + (hi1 % step), [cr, sq] = rows.length > 60 ? [3.6, 6.4] : [5, 9], blue = new Set(rows.filter((x) => (b.by ? evalIn(cx, b.by.test, { x }) : x.cap)));
  const draw = (W, H, k) => {
    const L = 34, R = 8, T = 14, B = 26, X = (d) => L + ((t(d) - t(`${y0}-01-01`)) / (t(`${y1}-01-01`) - t(`${y0}-01-01`))) * (W - L - R), Y = (v) => T + ((hi * 1e4 - v) / ((hi - lo) * 1e4)) * (H - T - B), f = (v) => +v.toFixed(1);
    const grids = Array.from({ length: (hi - lo) / step + 1 }, (_, i) => lo + i * step).map((e) => `<line class="g" x1="${L}" x2="${W - R}" y1="${f(Y(e * 1e4))}" y2="${f(Y(e * 1e4))}"/><text class="a" x="${L - 6}" y="${f(Y(e * 1e4) + 4)}" text-anchor="end">${e}억</text>`).join('');
    const years = Array.from({ length: y1 - y0 }, (_, i) => y0 + i).map((y) => `<text class="a" x="${f((X(`${y}-01-01`) + X(`${y + 1}-01-01`)) / 2)}" y="${H - 6}" text-anchor="middle">${k === 'n' ? `${String(y).slice(2)}년` : `${y}년`}</text>`).join('');
    const dots = rows.map((x) => { const cxx = f(X(x.date)), cy = f(Y(rp(cx, x).price)); return blue.has(x) ? `<circle class="c" cx="${cxx}" cy="${cy}" r="${cr}"/>` : `<rect class="m" x="${f(cxx - sq / 2)}" y="${f(cy - sq / 2)}" width="${sq}" height="${sq}"/>`; }).join('');
    const labels = (b.labels || []).filter((l) => l[k]).map((l) => { const q = cx.r(l.no), [dx, dy, a] = l[k], x = f(X(q.date) + dx), y = f(Y(rp(cx, q).price) + dy); return `<text class="l" x="${x}" y="${y}" text-anchor="${a}"><tspan>${esc(l.text)}</tspan>${l.price === false ? '' : `<tspan class="v" x="${x}" dy="14">${bare(rp(cx, q).price)}</tspan>`}</text>`; }).join('');
    return `<svg class="${k}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(b.alt)}">${grids}${years}${dots}${labels}</svg>`;
  };
  return `<figure class="ch"><p class="key">${b.by ? `<span class="c">${esc(b.by.c)}</span><span class="m">${esc(b.by.m)}</span>` : `<span class="c">분양가상한제 적용</span><span class="m">미적용(${esc(b.off || '민간택지')})</span>`}</p>${draw(358, 380, 'n')}${draw(960, 420, 'w')}<figcaption class="src">${nowrap(esc(b.note))}</figcaption></figure>`;
}

// 이 지역에서 그림이 있는 공고 넷까지(머리 그림에 쓴 것과 같은 단지는 빼고, 새 공고부터. 같은 단지인지는 재공고 표시와 「같은 날 같은 주소에서 나온 분양 공고」(84㎡와 지분적립형을 나누어 낸 광교 자연앤 센트레빌)로만 본다 — 이름으로 보면 한 브랜드의 여러 블록이 빠진다. 분양 공고로 넷이 차면 무순위는 뺀다). 하나뿐이면 넣지 않는다
function wall(cx, region, used) {
  const same = (a, b) => a.no === b.no || a.repeatOf === b.no || b.repeatOf === a.no || (!!a.repeatOf && a.repeatOf === b.repeatOf) || (a.src === 'apt' && b.src === 'apt' && a.date === b.date && a.address === b.address), once = (l) => l.reduce((o, x) => (o.some((y) => same(x, y)) ? o : [...o, x]), cx.list.filter((x) => x.no === used)).filter((x) => x.no !== used);
  const all = cx.list.filter((x) => pictureOf(cx.pics, x.no, cx.picAt) && (!cx.d.wallPick || evalIn(cx, cx.d.wallPick, { x }))), sale = once(all.filter((x) => x.src === 'apt')), l = (sale.length < 4 ? once(all) : sale).slice(0, 4);
  if (l.length < 2) return '';
  const tile = (x) => {
    const p = pictureOf(cx.pics, x.no, cx.picAt), c = priceOf(x), u = cx.d.live[x.no], nm = nowrap(esc(plainName(x)));
    return `<li>${pictureTag(p, `${plainName(x)} ${p.label}`)}<div><h3>${u ? `<a href="${esc(u)}">${nm}</a>` : nm}</h3><p>${kindOf(x)} ${nw(`${n(x.fresh)}세대`)}${/추가\s*입주자/.test(x.name) ? ' 추가 모집' : ''}, ${nw(`${when(x.date, cx.today)} 공고`)}</p>${c ? `<p class="p">${nw(price(c.price))} <small>전용 ${c.m}㎡ 최고 분양가</small></p>` : ''}${x.first && receiptOf(x).end < cx.today ? `<p>${x.src === 'remndr' || cx.d.pick ? '' : '1순위 '}경쟁률 ${nw(rateText(x.first.rate))}</p>` : ''}${u ? '<p class="has">분석 글 있음</p>' : ''}<p class="c">${esc(p.credit)}</p></div></li>`;
  };
  return `<section class="s-wall"><h2>${cx.d.wallTitle ? esc(cx.d.wallTitle) : `${region}에서 최근에 나온 단지`}</h2><ul class="w${l.length}">${l.map(tile).join('')}</ul></section>`;
}

const eul = (t = '') => ((t.replace(/[^가-힣]/g, '').charCodeAt(t.replace(/[^가-힣]/g, '').length - 1) - 0xac00) % 28 ? '을' : '를');
// 본문은 .az-inn(안쪽 페이지 공통 모양) > .az-rg. 구역 모양은 첫 블록 종류로 정한다(s-open·s-area·s-units·s-price·s-result·s-resale·s-list, lotto·dong·gu·again·score·more는 LOOK). 글 순서는 자료 그대로
// cx.pics: loadPictures() 결과(없으면 그림 없이 나온다). cx.picAt: 'url'(사이트, 기본) | 'local'(미리보기)
export function render(cx) {
  const d = filled(cx.d, valsOf(cx)), para = (t) => `<p>${inline(t, d)}</p>`, [big, ...rest] = d.title.split(': '), sub = rest.join(': '), region = big.replace(/\s*청약$/, '');
  const lead = [...cx.list.filter((x) => x.no === d.head), ...cx.list].find((x) => pictureOf(cx.pics, x.no, cx.picAt)), own = lead && pictureOf(cx.pics, lead.no, cx.picAt), hp = cx.Y ? headPic(cx) : own && { pic: own, alt: `${plainName(lead)} ${own.label}`, cap: `${plainName(lead)} ${own.credit}` };
  const long = region.length > 5 ? ' style="font-size:min(15vw,max(66px,7.4vw),150px);white-space:normal"' : ''; // 「신혼희망타운 청약」은 지역 이름 크기로는 화면을 넘친다
  const top = `<header class="top${hp ? '' : ' np'}">${hp ? `<figure>${pictureTag(hp.pic, hp.alt, true)}<figcaption>${esc(hp.cap)}</figcaption></figure>` : ''}<div class="hd"><h1><span class="nm"${long}>${big === region ? esc(big) : `<b>${esc(region)}</b> 청약`}</span>${sub ? ` <span class="sb">${nowrap(esc(sub))}</span>` : ''}</h1><dl>${figures(cx, d.figures).map(([k, v, s]) => `<div><dt>${k}</dt><dd><b>${v}</b><span>${s}</span></dd></div>`).join('')}</dl></div></header>`;
  const section = (s) => {
    const kind = s.body.find((x) => x.block)?.block || (s.body.some((x) => x.ul) ? 'list' : 'text'), out = [];
    // 이어지는 문단은 한 덩어리로, 블록과 그 주석은 다른 덩어리로 묶어 넓은 화면에서 나란히 놓는다
    for (const x of s.body) {
      const text = typeof x === 'string' || x.ul, h = typeof x === 'string' ? para(x) : x.ul ? `<ul>${x.ul.map((t) => { const m = t.match(/^([^:.]{2,30}): (.+)$/s); return `<li>${m ? `<b>${inline(m[1], d)}</b> ${inline(m[2], d)}` : inline(t, d)}</li>`; }).join('')}</ul>` : x.src ? `<p class="src">${inline(x.src, d)}</p>` : (cx.Z && ZBLOCKS[x.block] ? ZBLOCKS[x.block](cx, x, BLOCKS[x.block]) : (cx.Y && YBLOCKS[x.block] || BLOCKS[x.block])(cx, x)), last = out.at(-1);
      if (last?.text === !!text) last.h += h; else out.push({ text: !!text, h });
    }
    const at = out.findIndex((o) => !o.text), more = s.body.find((x) => x.block === 'more' && x.years), blocks = kind === 'result' ? yearBlocks(cx) : more ? yearBlocks(cx, more) : '';
    return `<section class="${LOOK[kind] ? `s-${LOOK[kind]} ` : ''}s-${kind}"><h2>${inline(s.h, d)}</h2>${out.map((o, i) => `${i === at ? blocks : ''}<div class="${o.text ? (i < at ? 'tx pre' : 'tx') : 'mn'}">${o.h}</div>`).join('\n')}</section>`;
  };
  const secs = d.sections.map((s) => ({ k: s.body.find((x) => x.block)?.block, h: section(s) })), at = secs.findIndex((s) => (cx.Y ? [d.wallAt || 'ytable'] : cx.Z ? [d.wallAt || 'zback'] : ['price', 'result', 'score', 'more', 'resale']).includes(s.k)), pictures = cx.Y ? youthWall(cx) : wall(cx, esc(d.place || region), lead?.no);
  secs.splice(at < 0 ? secs.length : at, 0, { h: pictures });
  return `<div class="az-inn az-rg az-hub">
${top}
<div class="lead">${d.lead.p.map(para).join('')}</div>
${secs.map((s) => s.h).filter(Boolean).join('\n')}
<section class="s-end"><h2>자료</h2><div><ul>${d.sources.map(([t, u]) => `<li>${u ? `<a href="${esc(u)}">${esc(t)}</a>` : esc(t)}</li>`).join('')}</ul>
<p>${ym(cx.at)} ${+cx.at.slice(8)}일에 받은 ${cx.Y ? `${esc(d.basis)}${eul(d.basis)}` : `청약홈 자료${d.basis ? `와 ${esc(d.basis)}` : ''}를`} 바탕으로 정리했습니다. 신청하기 전에는 입주자모집공고 원문을 꼭 확인하시기 바랍니다.</p></div></section>
</div>`.replace(HUB, (m, s, k) => (cx.hubs?.[k] ? `<a href="${esc(cx.hubs[k])}">${s}</a>` : m)); // 지역 페이지 링크는 문장에도 표의 묶음 제목에도 있어 다 만든 뒤에 바꾼다. 없는 키는 그대로 남겨 lint가 알린다
}

// 문장마다 [글, 근거 묶음]. 표·그림 이름과 주석도 글로 본다
const textsOf = (d) => [
  { at: '제목', s: { nums: d.titleNums || [] }, t: [d.title, d.description] }, { at: '도입', s: d.lead, t: d.lead.p },
  ...(d.figures || []).map((f) => ({ at: `머리 숫자 「${f.k}」`, s: f, t: [f.k, f.v, f.t || ''] })), ...(d.wallTitle ? [{ at: '단지 그림 제목', s: {}, t: [d.wallTitle] }] : []),
  ...d.sections.map((s) => ({ at: s.h, s, t: [s.h, ...s.body.flatMap((x) => (typeof x === 'string' ? [x] : x.ul || (x.src ? [x.src] : [x.caption, x.note, x.alt, x.by?.c, x.by?.m, ...(x.key || []), x.yearNote, ...(['lotto', 'resale'].includes(x.block) ? [] : ['dong', 'gu', 'table'].includes(x.block) ? [...(x.head || []), ...x.rows.flat()] : (x.rows || []).map((y) => y[0])), ...(x.labels || []).map((l) => l.text)].filter(Boolean))))] })),
];
// 숫자로 세지 않는 것: 블록 이름(A-10·B6·A-57-2)과 그 앞 지구 이름의 숫자(성남복정2 A-1), 생활권 이름(5-1생활권), 순위, 면적(그 지역 주택형에 있는지는 따로 본다), 3.3㎡당
const strip = (t) => t.replace(/3\.3㎡당/g, '').replace(/(?<![\d-])\d-\d생활권/g, '').replace(/(?:(?<=[가-힣])\d+ )?[A-Z]-?\d+(?:-\d+)?/g, '').replace(/[12]·?2?순위/g, '');

export function lint(cx, page, posts) {
  const html = page.replace(/^<style>[^<]*<\/style>\n/, ''); // 청년안심주택 본문 앞의 스타일은 글이 아니다
  const vals = valsOf(cx), d = filled(cx.d, vals), blank = textsOf(filled(cx.d, vals, ' ')), issues = [], areas = new Set(cx.list.flatMap((x) => x.types.map((t) => Math.floor(t.area)))), nosOf = (g) => (Array.isArray(d.groups[g]) ? d.groups[g] : cx.G[g].map((x) => x.no));
  // {{이름}}: 오늘 안 보이는 글(when·until·else·after)까지 본다. 못 내는 값은 보이는 글에 쓰였을 때만 — 열린 공고가 있을 때만 맞는 식을 when으로 감싼 것은 괜찮다
  const named = (o) => [...JSON.stringify(o).matchAll(VAL)].map((m) => m[1]), shown = named([cx.d.lead, cx.d.sections, cx.d.figures]), used = new Set([...shown, ...named({ ...cx.text, vals: 0 })]);
  for (const k of used) if (!Object.hasOwn(d.vals || {}, k)) issues.push(`vals에 없는 이름 {{${k}}}`);
  for (const [k, e] of Object.entries(d.vals || {})) { if (!used.has(k)) issues.push(`vals: 글에 쓰지 않은 이름 「${k}」`); if (vals[k].bad && shown.includes(k)) issues.push(`vals: 「${k}」를 계산하지 못함 — ${vals[k].bad} (${e})`); }
  if (/\{\{|\}\}/.test(`${d.title} ${d.description}`)) issues.push('제목: 제목과 설명에는 {{ }}를 쓰지 않는다(매일 바뀌면 검색에 보이는 제목이 흔들린다)');
  const nums2 = (cx.Y?.rows || []).map((x) => x.short).filter((x) => /\d/.test(strip(x))); // 숫자가 든 단지 이름(유니트125)은 근거가 필요 없다
  for (const [i, { at, s, t }] of textsOf(d).entries()) {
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
    for (const [j, y] of all.entries()) {
      let left = strip(plain(blank[i].t[j])); // vals로 넣은 값은 빼고 본다
      for (const x of [...uniq, ...nums2]) left = left.split(strip(x)).join(' ');
      left = left.replace(/(\d+)(?:·(\d+))?㎡/g, (m, a, b) => ([a, b].filter(Boolean).every((q) => areas.has(+q)) ? '' : m));
      for (const m of left.match(/[\d,.]*\d/g) || []) issues.push(`${at}: 근거가 없는 숫자 ${m} — 「${y.slice(0, 60)}」`);
      for (const w of BANNED) if (y.replace(/기관추천|수익공유(?:형)?/g, '').includes(w)) issues.push(`${at}: 금지 표현 「${w}」`); // 공식 제도 이름은 뺀다(deep.mjs와 같다)
      for (const [re, why] of [[FAMILY, '가족 정보'], [MEDIA, '매체 흔적'], [CASUAL, '해요체'], [FORECAST, '가격 전망'], [/한 채/, '「한 채」'], [/\*\*/, '굵게 표시']]) if (re.test(y)) issues.push(`${at}: ${why} — 「${y.slice(0, 60)}」`);
      if (y.match(PATH_RE)) issues.push(`${at}: 작업 파일 경로 — 「${y.slice(0, 60)}」`);
      for (const [, , k] of (t.join(' ')).matchAll(LINK)) if (!d.live[k]) issues.push(`${at}: 공개 글 목록(live)에 없는 링크 ${k}`);
      for (const [, s, k] of t.join(' ').matchAll(HUB)) if (!cx.hubs?.[k]) issues.push(`${at}: 지역 자료(zip/hubs)에 없는 키 「${k}」 — ${s}`);
    }
  }
  for (const [k, u] of Object.entries(d.live)) if (!posts[k] || deepUrl(JSON.parse(posts[k]), k) !== u) issues.push(`링크 주소가 글 자료와 다름: ${k}`);
  for (const [no, c] of Object.entries(d.receipt || {})) { if (c.cite ? !posts[c.cite[0]]?.includes(c.cite[1]) : !(d.sources.some(([s]) => s === c.ref?.[0]) && c.rows.every(([, a, e]) => [a, e || a].every((v) => c.ref[1].includes(v))))) issues.push(`접수일 근거가 ${c.cite ? '글 자료' : '자료 목록이나 확인한 내용'}에 없음: ${no}`); if (c.start !== c.rows[0][1] || c.end !== (c.rows.at(-1)[2] || c.rows.at(-1)[1])) issues.push(`접수일이 줄과 다름: ${no}`); }
  // 84㎡ 대표 분양가에서 뺀 주택형이 정말 있는 것인가
  for (const [no, c] of Object.entries(d.p84 || {})) {
    const x = cx.list.find((y) => y.no === no);
    if (!x || !c.drop?.length) { issues.push(`p84: ${x ? '뺄 주택형(drop)이 없음' : '이 지역 공고에 없는 번호'} ${no}`); continue; }
    for (const ty of c.drop) if (!x.types.some((t) => t.ty === ty && cx.fit(ty))) issues.push(`p84: ${no} 공고에 없는 ${m2Of(cx)}㎡ 주택형 ${ty}`);
    if (!d.rep && !x.p84) issues.push(`p84: ${no} 공고에 남은 84㎡ 주택형이 없음`);
  }
  if (d.head && !cx.list.some((x) => x.no === d.head)) issues.push(`head: 이 지역 공고에 없는 번호 ${d.head}`);
  for (const no of d.chartNot || []) if (!cx.list.some((x) => x.no === no)) issues.push(`chartNot: 이 지역 공고에 없는 번호 ${no}`);
  for (const x of d.sections.flatMap((s) => s.body)) {
    if (x.block === 'lotto') for (const no of x.rows) if (cx.r(no).src !== 'remndr') issues.push(`무순위 표에 무순위가 아닌 공고: ${no} ${cx.r(no).name}`);
    if (x.block === 'dong') for (const [umd] of x.rows) { const s = cx.DONG(umd); if (s.n < 5) issues.push(`동네 표에 거래가 5건이 안 되는 곳: ${umd} ${s.n}건`); }
    if (x.block === 'gu') {
      const rows = x.rows.map(([g]) => g), miss = saleOf(cx, x.from).map(cx.GUOF).filter((g) => !rows.includes(g));
      for (const g of new Set(miss)) issues.push(`구·군 표에 없는 곳: ${g} — ${x.from}부터 나온 분양 공고 ${miss.filter((q) => q === g).length}건`);
      for (const g of rows) { const s = cx.GU(g); if (s.n < 5) issues.push(`구·군 표에 거래가 5건이 안 되는 곳: ${g} ${s.n}건`); }
    }
    if (x.block === 'price') {
      if (x.max && !x.note?.trim()) issues.push(`분양가 그림: ${won(x.max)}보다 비싼 공고를 뺐다는 주석(note)이 없음`);
      const on = new Set(drawn(cx, x).map((q) => q.no)); for (const l of x.labels || []) if (!on.has(l.no)) issues.push(`분양가 그림: 그리지 않은 공고의 이름표 ${l.no} ${l.text}`);
    }
  }
  // 유형 페이지: 손으로 적은 번호가 맞는지와, 표에 빠진 최초 공고. 짝을 못 찾은 새 추가모집은 ORPHANS에 두고 막지 않는다(매일 갱신이 멈춘다)
  if (d.pick) {
    for (const no of d.notFirst || []) if (!cx.list.some((x) => x.no === no)) issues.push(`notFirst: 이 페이지 공고에 없는 번호 ${no}`);
    if (!cx.Z) for (const [no, to] of Object.entries(d.alias || {})) if (to && !cx.PAIRS.some((p) => p.x.no === to && p.ys.some((y) => y.no === no))) issues.push(`alias: ${no}을 최초 공고 ${to}에 잇지 못함`);
    for (const x of d.sections.flatMap((s) => s.body).filter((x) => x.block === 'more')) {
      const nos = new Set(x.rows.flatMap(([, g]) => nosOf(g)));
      for (const p of cx.PAIRS) if (p.x.date >= (x.from || '') && !nos.has(p.x.no)) issues.push(`추가모집 표에 없는 최초 공고: ${p.x.no} ${p.x.name}`);
      for (const no of nos) if (!cx.PAIRS.some((p) => p.x.no === no)) issues.push(`추가모집 표에 최초 공고가 아닌 것: ${no} ${cx.r(no).name}`);
      if (x.years && x.key?.length !== 2) issues.push('본청약 그림: 범례(key: [노란 칸 뜻, 짙은 칸 뜻])가 없음');
    }
    // LH 결과를 손으로 옮기다 틀리는 것. 결과가 아직 없는 공고는 알리지 않는다(표에 「자료 없음」, 매일 갱신이 멈춘다)
    for (const [no, h] of Object.entries(d.lh || {})) {
      const p = cx.PAIRS.find((q) => q.x.no === no), again = h.again || [], count = (v) => Number.isInteger(v) && v >= 0;
      if (!p) { issues.push(`lh: ${cx.list.some((x) => x.no === no) ? '최초 공고가 아닌 번호' : '이 페이지 공고에 없는 번호'} ${no}`); continue; }
      if (![h.sup, h.req].every((v) => v == null || count(v)) || (h.req != null && h.sup == null) || again.some((a) => !count(a.sup) || !(a.req == null || count(a.req)))) issues.push(`lh: ${no}의 세대수(sup)·신청(req)이 정수가 아님`);
      if (h.sup != null && (h.sup < p.x.fresh || h.sup > p.x.units)) issues.push(`lh: ${no}의 본청약 ${h.sup}세대가 공고의 새로 모집 ${p.x.fresh}~분양 ${p.x.units}세대를 벗어남`);
      for (const [i, a] of again.entries()) {
        if (!/^\d{4}-\d\d-\d\d$/.test(a.date) || a.date <= p.x.date || (i && a.date < again[i - 1].date)) issues.push(`lh: ${no}의 추가모집 날짜 ${a.date}이 최초 공고보다 앞서거나 순서가 다름`);
        if (a.no && !p.ys.some((y) => y.no === a.no)) issues.push(`lh: ${a.no}은 ${no}에 이어진 추가모집이 아님`);
      }
    }
  }
  if (d.rep) for (const no of new Set((d.resale?.rows || []).map((x) => x.no))) { const { n: k } = cx.resale(no); if (k < 5) issues.push(`resale: 거래가 5건이 안 되는 단지 ${no} ${k}건`); }
  for (const [no, y] of Object.entries(d.again || {})) { const a = cx.RATED.find((x) => x.no === no), b = cx.list.find((x) => x.no === y); if (!a || (y && !(b?.src === 'remndr' && b.date > a.date))) issues.push(`again: ${a ? `${no} 뒤에 나온 무순위가 아닌 번호 ${y}` : `1순위 결과가 없는 공고 ${no}`}`); }
  // 구·군 거래: 설정한 기간에 받지 않은 달이 있으면 중앙값이 조용히 틀린다
  if (d.gu) for (const g of Object.keys(d.gu.sgg)) { const no = []; for (let y = +d.gu.from; y <= +d.gu.to; y += y % 100 === 12 ? 89 : 1) if (!cx.trade.gu?.get(g)?.ym.has(String(y))) no.push(y); if (no.length) issues.push(`gu: ${g} 거래 자료가 없는 달 ${no.join(', ')} — node zip/market.mjs --cache ${d.gu.sgg[g]} ${d.gu.from} ${d.gu.to}`); }
  for (const [no, g] of Object.entries(d.gu?.of || {})) if (!Object.hasOwn(d.gu.sgg, g) || !cx.list.some((x) => x.no === no)) issues.push(`gu.of: 없는 공고나 구·군 ${no} ${g}`);
  // 빠뜨린 공고: 경쟁률이 있는 분양 공고는 모두(표에 from이 있으면 그날부터) 결과 표에 있어야 한다(고른 것만 보여 주지 않게)
  const results = d.sections.flatMap((s) => s.body.filter((x) => ['result', 'score'].includes(x.block))), shownNos = new Set(results.flatMap((x) => x.rows.flatMap(([, g]) => nosOf(g)))), since = results.map((x) => x.from || '').sort()[0] || '';
  if (!d.pick) for (const x of cx.RATED) if (x.date >= since && !shownNos.has(x.no)) issues.push(`결과 표에 없는 공고: ${x.no} ${x.name}`);
  // 지구 묶음: 이름·주소에 그 지구가 있는데 묶음에 없는 분양 공고
  for (const [re, gs] of d.cover || []) { const inG = new Set(gs.flatMap(nosOf)); for (const x of cx.list) if (x.src === 'apt' && new RegExp(re).test(`${x.name} ${x.address}`) && !inG.has(x.no)) issues.push(`지구 표에 없는 공고: ${x.no} ${x.name}`); }
  // 자료가 묵었는지는 --date가 아니라 진짜 오늘로 본다
  if ((Date.parse(kst()) - Date.parse(cx.at)) / 864e5 > 2) issues.push(cx.Y ? `서울시 자료가 ${cx.at}에 받은 것 — node zip/youth.mjs --fetch --recent` : `청약홈 자료가 ${cx.at}에 받은 것 — node zip/apply_data.mjs --refresh`);
  if (cx.Y) { issues.push(...youthIssues(cx)); if (!d.basis) issues.push('basis: 맨 아래 자료 문장에 적을 자료 이름이 없음'); }
  if (cx.Z) issues.push(...lottoIssues(cx));
  if (/<script|<iframe|<form|\son\w+=|javascript:/i.test(html)) issues.push('본문에 스크립트·이벤트 속성이 있음(방화벽이 막음)');
  for (const m of html.matchAll(/<img [^>]*>/g)) if (!/ alt="[^"]+"/.test(m[0])) issues.push(`설명이 없는 그림 ${m[0].slice(0, 80)}`);
  if ((html.match(/<img /g) || []).length !== (html.match(/<figcaption>[^<]*(?:조감도|투시도)[^<]* · |<p class="c">(?:조감도|투시도)[^<]* · /g) || []).length) issues.push('출처가 없는 그림이 있음');
  if (/undefined|NaN|\[object|\[\[|\]\]|\{\{|\}\}|Infinity/.test(html)) issues.push(`빈 값이나 표시가 남음: ${html.match(/.{0,40}(?:undefined|NaN|\[object|\[\[|\]\]|\{\{|\}\}|Infinity)/)[0]}`);
  for (const m of html.matchAll(/(\d+)월 ?(\d+)?일?/g)) if (+m[1] < 1 || +m[1] > 12 || +(m[2] || 1) > 31) issues.push(`없는 날짜 「${m[0]}」`);
  const size = Buffer.byteLength(page);
  if (size > 110e3) issues.push(`본문 ${size}바이트 — 116KB 한도에 가까움`);
  return [...new Set(issues)];
}

// picAt: 'url'이면 사이트에 올라간 그림만, 'local'이면 미리보기 폴더에서 보는 그림. given: 파일 대신 쓸 글(시험용)
export async function open(key, today = kst(), picAt = 'url', given) {
  const file = given || JSON.parse(await readFile(join(ROOT, `zip/hubs/${key}.json`), 'utf8')), Y = file.youth ? await youthData(today) : undefined, text = Y ? { pick: 'false', groups: {}, live: {}, short: {}, ...file } : file; // 청년안심주택은 청약홈에 없다 — 공고 목록을 비우고 Y만 쓴다
  const raw = Y ? null : await load(), recs = Y ? [] : records(raw), Z = file.lotto && await lottoData(recs, today, file), at0 = { ...contextOf(text, recs, await trades(text), today), ...(Y && { Y }), ...(Z && { Z }) }, pics = await sitePictures(Y ? await youthPictures(text.pics) : await loadPictures()), d = atDate(text, today, (w) => evalIn(at0, w) === true), cx = { ...at0, d, text, pics: picAt === 'local' && !Y ? await draftPictures(pics, key) : pics, picAt, at: Y ? Y.at : new Date(Date.parse(raw.at) + 9 * 36e5).toISOString().slice(0, 10) };
  const keys = new Set([...Object.keys(d.live), ...Object.values(d.receipt || {}).filter((c) => c.cite).map((c) => c.cite[0]), ...[d.lead, ...d.sections].flatMap((s) => (s.cite || []).map((c) => c[1]))]), posts = {};
  for (const k of keys) posts[k] = await readFile(join(ROOT, `data/zip_deep/${k}.json`), 'utf8').catch(() => '');
  cx.hubs = {}; // [[h:글자|키]]가 가리키는 지역 페이지 주소. 쓰다 만 지역 파일 때문에 이 페이지가 멈추지 않게, 못 읽으면 없는 키로 본다
  for (const [, , k] of JSON.stringify(text).matchAll(HUB)) { const { slug } = await readFile(join(ROOT, `zip/hubs/${k}.json`), 'utf8').then(JSON.parse).catch(() => ({})); if (slug) cx.hubs[k] = siteUrl(slug); }
  if (Z) for (const k of Object.values(PLACES)) { const { slug } = await readFile(join(ROOT, `zip/hubs/${k}.json`), 'utf8').then(JSON.parse).catch(() => ({})); if (slug) cx.hubs[k] = siteUrl(slug); }
  // 청년안심주택·무순위 청약 블록의 모양은 이 페이지 본문에 싣는다. inner.css에 넣으면 같은 틀을 쓰는 다른 페이지까지 모두 받는다
  const css = Y || Z ? (await readFile(join(ROOT, `zip/inner_${Y ? 'youth' : 'lotto'}.css`), 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s*\n\s*/g, '') : '';
  return { d, cx, posts, html: `${css && `<style>${css}</style>\n`}${render(cx)}` };
}

export async function preview(key, today, given) {
  const file = given || JSON.parse(await readFile(join(ROOT, `zip/hubs/${key}.json`), 'utf8')); if (file.youth) await shrinkPictures(file.pics);
  const { d, html } = await open(key, today, 'local', given), out = join(OUT, `${key}.html`);
  await mkdir(OUT, { recursive: true });
  await writeFile(out, await innerShell(d.title, d.description, html));
  console.log(`${out} (본문 ${n(Buffer.byteLength(html))}바이트)`);
}
export async function shot(key) {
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
// 공고가 자주 나오는 큰 지역(살아 있는 값, 식으로 적은 묶음, 구·군, 다시 나온 단지, 그림 고르기)을 진짜 공고와 만든 거래로 점검
async function checkBusan(assert) {
  const names = '중구 서구 동구 영도구 부산진구 동래구 남구 북구 해운대구 사하구 금정구 강서구 연제구 수영구 사상구 기장군'.split(' '), sgg = Object.fromEntries(names.map((g, i) => [g, String(26000 + i)])), gu = { from: '202601', to: '202602', newFrom: 2021, sgg };
  const at = (address, of) => guOf({ sgg, of }, { no: '1', address });
  assert.deepEqual(['부산광역시 강서구 강동동 에코델타시티 2BL', '부산광역시 부산진구 양정동', '부산광역시 동래구사직동 1058번지', '부산시남구 대연동', '동구 초량동', '부산광역시 동래구 온천동 100 및 금정구 장전동', '부산광역시 남구로 3 서구 암남동'].map((x) => at(x)), ['강서구', '부산진구', '동래구', '남구', '동구', '동래구', '서구']);
  assert.throws(() => at('부산광역시 에코델타시티 2BL'), /읽지 못한 공고 1 /); assert.equal(at('부산광역시 에코델타시티 2BL', { 1: '강서구' }), '강서구');
  const all = records(await load()).filter((x) => x.date < '2026-12-25'), deal = (amount, built, x = {}) => ({ amount, built, ar: 84.9, ...x }), old = [1, 2, 3, 4, 5].map((v) => deal(v * 1e4, 2001)), box = (items) => ({ items, ym: new Set(['202601', '202602']) });
  const trade = () => ({ at: ['2026-12-24'], rows: new Map(), dong: new Map(), gu: new Map(names.map((g) => [g, box(old)])) }), hae = [...old, ...[6, 7, 8, 9, 10].map((v) => deal(v * 1e4, 2021)), deal(9e5, 2024, { direct: true }), deal(9e5, 2024, { cancelled: true }), deal(9e5, 2024, { ar: 59.9 })];
  const d = { title: '부산 청약: 시험', description: '시험', match: '부산', live: {}, short: {}, sources: [], gu, groups: { 미달: "RATED.filter(x => x.date >= '2026-12' && x.under)", 번호: ['2026000469'], 둘: '[...G.번호, G.미달[0].no]', 빈: '[]' }, vals: { 건: 'G.미달.length * 1000', 값: "won(GU('해운대구').mid)", 열림: "OPEN.find(x => x.src === 'apt').name" },
    lead: { p: ['모두 {{건}}건, [[y:{{ 값 }}]]입니다.', { p: '{{열림}}', when: 'OPEN.length > 0', else: '없음' }] }, sections: [
      { h: '접수', body: [{ block: 'open' }] },
      { h: '구·군', body: [{ block: 'gu', caption: '{{건}}건', from: '2026-12-01', rows: [['해운대구'], ['서구', '바다 & 산'], ['사하구'], ['부산진구'], ['중구']] }] },
      { h: '분양가', body: [{ block: 'price', from: '2023-01-01', max: 170000, by: { c: '해운대', m: '그 밖', test: "GUOF(x) === '해운대구'" }, alt: '그림 {{건}}', note: '비싼 곳을 뺐습니다.', labels: [{ no: '2025000311', text: '남천', n: [0, 0, 'end'], w: [0, 0, 'end'] }] }] },
      { h: '결과', body: [{ block: 'result', caption: '결과', from: '2026-12-01', rows: [['미달', '미달'], ['빈 묶음', '빈']] }] },
      { h: '다시', body: [{ block: 'again', caption: '다시', from: '2025-01-01' }] }] };
  const make = (f = () => {}, { t = trade(), today = '2026-12-25', pics } = {}) => { const q = structuredClone(d); f(q, t); if (t.gu.get('해운대구').items === old) t.gu.get('해운대구').items = hae; const cx0 = contextOf(q, all, t, today), cx = { ...cx0, d: atDate(q, today, (w) => evalIn(cx0, w) === true), text: q, at: kst(), pics, picAt: 'local' }, html = render(cx); return { cx, html, bad: lint(cx, html, {}) }; }, o = make(), cells = (h, k) => [...h.split(`s-${k}">`)[1].split('</table>')[0].matchAll(/<tr>(<td>.*?)<\/tr>/g)].map((m) => m[1].replace(/<\/td><td>/g, '|').replace(/<small>/g, ' ').replace(/<[^>]+>/g, ''));
  assert.deepEqual(o.bad, []);
  // 살아 있는 값: 넣은 숫자는 근거가 없어도 되고 쉼표가 붙는다. 표 이름·그림 설명에도 들어간다. 원래 자료는 그대로
  assert.ok(o.html.includes('모두 3,000건, <mark class="az-hl y"><span class="az-nw">5억 5,000만원</span></mark>입니다.') && o.html.includes('<caption>3,000건</caption>') && o.html.includes('aria-label="그림 3,000"') && o.cx.d.lead.p[0].includes('{{건}}') && o.html.includes('<p>괴정역 푸르지오 더 센트럴</p>'));
  for (const [f, why] of [[(q) => { q.lead.p[0] += ' {{없는이름}}'; }, 'vals에 없는 이름 {{없는이름}}'], [(q) => { q.lead.p[1].else += '{{숨은이름}}'; }, 'vals에 없는 이름 {{숨은이름}}'], [(q) => { q.vals.안씀 = '1'; }, '쓰지 않은 이름 「안씀」'], [(q) => { q.vals.건 = 'G.없음.length'; }, '「건」를 계산하지 못함'], [(q) => { q.vals.건 = '0 / 0'; }, '값이 「NaN」'], [(q) => { q.vals.건 = "''"; }, '값이 「」'], [(q) => { q.vals.건 = 'LIST[0].없음'; }, '값이 「undefined」'], [(q) => { q.title += ' {{건}}'; }, '제목과 설명에는'], [(q) => { q.lead.p[0] += ' 77{{건}}'; }, '근거가 없는 숫자 77'],
    [(q) => { q.sections[1].body[0].rows.shift(); }, '구·군 표에 없는 곳: 해운대구 — 2026-12-01부터 나온 분양 공고 1건'], [(q, t) => { t.gu.set('중구', box(old.slice(1))); }, '5건이 안 되는 곳: 중구 4건'], [(q, t) => { t.gu.get('중구').ym.delete('202602'); }, '중구 거래 자료가 없는 달 202602'], [(q) => { q.gu.of = { 1: '중구' }; }, 'gu.of'],
    [(q) => { q.sections[2].body[0].note = ' '; }, '주석(note)이 없음'], [(q) => { q.sections[2].body[0].from = '2026-01-01'; }, '그리지 않은 공고의 이름표 2025000311'], [(q) => { q.sections[2].body[0].by.c = '99곳'; }, '근거가 없는 숫자 99'], [(q) => { q.sections[3].body[0].from = '2026-11-25'; }, '결과 표에 없는 공고: 2026000588'], [(q) => { q.again = { 2025000552: '2026000469' }; }, '무순위가 아닌 번호'], [(q) => { q.again = { 2026000588: null, 1: null }; }, '1순위 결과가 없는 공고 1'], [(q) => { q.head = '1'; }, 'head: 이 지역 공고에 없는 번호 1']]) assert.ok(make(f).bad.some((x) => x.includes(why)), why);
  // 숨은 글에만 쓴 값은 못 내도 알리지 않는다(열린 공고가 없는 날)
  const quiet = make((q) => { q.sections.shift(); q.lead.p[1].when = 'OPEN.length > 99'; q.vals.열림 = 'OPEN[99].name'; }); assert.ok(quiet.html.includes('<p>없음</p>') && !quiet.bad.some((x) => x.startsWith('vals')));
  // 식으로 적은 묶음: 앞 묶음을 쓸 수 있고, 빈 묶음은 제목 줄도 없다. 배열이 아니거나 이 지역 공고가 아니면 던진다
  assert.deepEqual([o.cx.G.둘.length, o.cx.G.미달.every((x) => x.under), o.html.includes('빈 묶음')], [2, true, false]);
  for (const [e, why] of [['1', /「미달」의 식: 공고 배열이 아님/], ["['2026000570']", /「미달」의 식: 이 지역 공고에 없는 번호/]]) assert.throws(() => make((q) => { q.groups.미달 = e; }), why);
  // 구·군: 새 아파트는 2021년부터, 직거래·해제·다른 면적은 뺀다
  assert.deepEqual([o.cx.GU('해운대구'), o.cx.GU('중구').fresh], [{ n: 10, mid: 55000, top: 100000, direct: 1, fresh: { n: 5, mid: 80000, top: 100000 } }, { n: 0 }]); assert.throws(() => o.cx.GU('강남구'), /없는 구·군/); assert.throws(() => make((q) => { delete q.gu; }), /gu 설정이 없음/);
  assert.deepEqual(cells(o.html, 'gu'), ['해운대구 공고 1건|8억 9,020만|8억 5건|5억 5,000만 10건', '서구 바다 &amp; 산|7억 7,400만|거래 적음 0건|3억 5건', '사하구 공고 1건|84㎡ 없음|거래 적음 0건|3억 5건', '부산진구 공고 1건|84㎡ 없음|거래 적음 0건|3억 5건', '중구|공고 없음|거래 적음 0건|3억 5건']);
  // 다시 나온 단지(2026-12-25 자료로 손으로 세어 본 것과 같은가)
  const ag = o.cx.AGAIN('2025'), y = (no) => ag.find((a) => a.x.no === no).y?.no ?? null; assert.deepEqual([ag.length, ag.filter((a) => a.y).length, ...['2025000552', '2024000742', '2026000318', '2026000469', '2024000694'].map(y)], [13, 11, null, null, '2026910239', '2026910295', '2025910152']);
  // 사전청약 뒤의 본청약은 처음 공고, 그 뒤 무순위는 본청약에 이어진다(인천 검단 AB13블록)
  { const l = contextOf({ match: '인천', groups: {} }, all, { rows: new Map(), dong: new Map(), gu: new Map(), at: [] }, '2026-12-26'); assert.deepEqual([l.r('2025000585').repeatOf, l.r('2026910307').repeatOf, l.RATED.some((x) => x.no === '2025000585'), l.RATED.some((x) => x.no === '2022520003')], [null, '2025000585', true, false]); }
  // 가점 표: 60㎡를 경계로 주택형마다의 최저 당첨 가점을 낮은 쪽~높은 쪽으로. 결과 표처럼 빠뜨린 공고를 찾는다
  { const l = contextOf({ match: '서울', groups: { 가: ['2026000505', '2026000560'] }, live: {}, short: {} }, all, { rows: new Map(), dong: new Map(), gu: new Map(), at: [] }, '2026-12-26'), t = BLOCKS.score(l, { caption: '가점', rows: [['표', '가']] }); assert.deepEqual([...t.matchAll(/<tr>(<td>.*?)<\/tr>/g)].map((m) => m[1].split('</td><td>').slice(2).join('|').replace(/<[^>]+>/g, '')), ['64점|49~52점', '-|48~56점']); }
  assert.ok(make((q) => { Object.assign(q.sections[3].body[0], { block: 'score', from: '2026-11-25' }); }).bad.some((x) => x.includes('결과 표에 없는 공고: 2026000588')));
  assert.deepEqual(['2026000318', '2025000552'].map((no) => make((q) => { q.again = { 2026000318: null, 2025000552: '2026910295' }; }).cx.AGAIN('2025').find((a) => a.x.no === no).y?.no), [undefined, '2026910295']);
  const rows = cells(o.html, 'again'), then = cells(make((q) => { q.lead.p.pop(); delete q.vals.열림; q.sections = q.sections.slice(4); }, { today: '2026-02-01' }).html, 'again'); assert.ok(rows.length === 13 && rows[0] === '연제갤러리자이 2026.10 · 459세대|1.63대 1 667건/409|315세대|32건 0.10대 1' && rows.some((x) => /^한화포레나 부산대연 .*\|없음\|-$/.test(x)) && then.some((x) => /^한화포레나 부산대연 .*\|-\|-$/.test(x)));
  // 분양가 그림: 짝수 눈금, 작은 점, 다른 기준의 범례
  const ch = o.html.split('s-price">')[1].split('</section>')[0], wide = ch.split('class="w"')[1], pts = chartRows(o.cx).filter((x) => x.date >= '2023' && x.p84.price <= 170000); assert.ok(pts.length > 60 && [...wide.matchAll(/>(\d+)억<\/text>/g)].every((m) => +m[1] % 2 === 0) && !ch.includes('상한제') && ch.includes('<span class="c">해운대</span>') && ch.includes('r="3.6"'));
  assert.deepEqual([(wide.match(/<circle/g) || []).length, (wide.match(/<(?:circle|rect)/g) || []).length], [pts.filter((x) => o.cx.GUOF(x) === '해운대구').length, pts.length]);
  // 무순위 공고에는 특별공급·일반공급을 나눠 적지 않는다
  const on = o.html.split('s-open">')[1].split('</section>')[0]; assert.ok(on.includes('<dd>45세대</dd>') && on.includes('<dd>228세대<small>특별공급 125 · 일반공급 103</small></dd>') && !on.includes('특별공급 0'));
  // 그림: 머리와 같은 단지의 재공고는 벽에 되풀이하지 않는다. head가 있으면 그 그림을 머리에, 그림이 없으면 가장 새 것
  const pics = Object.fromEntries(['2026910330', '2026000566', '2026000588', '2026000469', '2026910295'].map((no) => [no, { url: null, local: `${no}.jpg`, w: 8, h: 5, label: '조감도', credit: '조감도 · 가' }])), seenIn = (head) => [...make((q) => { q.head = head; }, { pics }).html.matchAll(/<img src="(\d+)/g)].map((m) => m[1]);
  assert.deepEqual([seenIn(), seenIn('2026000588'), seenIn('2026000620')], [['2026910330', '2026000588', '2026910295'], ['2026000588', '2026910330', '2026910295'], ['2026910330', '2026000588', '2026910295']]);
  // 승인 전 그림: 있던 것은 그대로, 더한 것은 주소가 없어 사이트에는 나오지 않는다
  const { mkdtemp, rm } = await import('node:fs/promises'), tmp = await mkdtemp(join((await import('node:os')).tmpdir(), 'hub-'));
  try { await mkdir(join(tmp, 'data/x_photos'), { recursive: true }); await writeFile(join(tmp, 'data/x_photos/index.json'), JSON.stringify({ 1: { file: '1.jpg', w: 8, h: 5, label: '투시도' }, 2: { file: '2.jpg', w: 8, h: 5 } })); const p = await draftPictures({ 1: { url: 'https://a/1.jpg', local: 'a' } }, 'x', tmp); assert.deepEqual([p[1].local, pictureOf(p, '2', 'local').src, pictureOf(p, '2', 'url'), await draftPictures({}, '없는키', tmp)], ['a', '../../data/x_photos/2.jpg', null, {}]); } finally { await rm(tmp, { recursive: true }); }
}
// 유형 페이지(신혼희망타운): 추가모집 잇기, 대표 면적, 비율 표와 그림, 지역 페이지 링크를 진짜 공고(2026-12-26까지)와 만든 거래로 점검
async function checkNewlywed(assert) {
  const all = records(await load()).filter((x) => x.date <= '2026-12-26'), today = '2026-12-26', was = JSON.stringify(all), deals = (v, c, ar = 55.9) => Array.from({ length: c }, () => ({ ar, amount: v }));
  const trade = { at: ['2026-12-20'], dong: new Map(), gu: new Map(), rows: new Map([['apt|41595|가', [...deals(51800, 5), ...deals(9e5, 9, 59.9), ...deals(9e5, 9, 57)]], ['apt|41113|가', deals(71800, 5)]]) };
  const d = { title: '신혼희망타운 청약: 시험', description: '시험', pick: "x.special === '신혼희망타운'", rep: { m2: 55, lo: 55, hi: 57 }, notFirst: ['2020000755', '2020000825'], p84: { 2025820006: { drop: ['055.0000S'] }, 2025820009: { drop: ['055.9700B'] } }, live: {}, short: {}, sources: [], wallTitle: '최근에 나온 단지 모음',
    // 2022820005: 첫 추가모집은 청약홈 2022820017(2022-05-16, 162세대)과 같은 모집인데 번호가 없고 날짜가 며칠 다르다. 선착순은 청약홈에 없는 모집
    lh: { 2026820015: { sup: 439, req: 130 }, 2026820002: { sup: 331, req: 294, at: '2026-06-02', sn: '9102431829', again: [{ date: '2026-10-23', sup: 175, req: 103, at: '2026-11-03', no: '2026820012' }] }, 2025820014: { sup: 163, req: 20403 }, 2023820025: { sup: 406, req: 265 }, 2022820005: { again: [{ date: '2022-05-19', sup: 162, req: 40 }, { date: '2022-08-01', sup: 9, kind: '선착순' }] } },
    groups: { 수도권: "PAIRS.filter(p => /서울|경기|인천/.test(p.x.region)).map(p => p.x)", 지방: 'PAIRS.map(p => p.x).filter(x => !G.수도권.includes(x))' }, vals: { 곳: 'PAIRS.length' }, figures: [{ k: '모두', v: '{{곳}}곳' }, { k: '둘', v: '2곳', nums: [['2곳', '2']] }, { k: '셋', v: '셋째' }, { k: '넷', v: '넷째' }],
    resale: { from: '202512', to: '202612', rows: [{ no: '2020001110', kind: 'apt', apt: '가', sgg: '41595' }, { no: '2020001438', kind: 'apt', apt: '가', sgg: '41113' }] }, lead: { p: ['[[h:시흥 5곳|siheung]]과 성남복정2 A-1블록, 평택고덕 A-57-2블록의 수익공유형 모기지입니다.'], nums: [['5곳', '5']] }, sections: [
      { h: '추가모집', body: [{ block: 'more', caption: '추가모집', years: true, key: ['본청약 미달', '미달 아님'], yearNote: '한 칸은 공고 하나', rows: [['수도권 [[h:시흥|siheung]]', '수도권'], ['지방', '지방']] }] },
      { h: '분양가', body: [{ block: 'price', by: { c: '경기', m: '그 밖', test: "x.region === '경기'" }, alt: '그림', note: '주석' }] }, { h: '실거래', body: [{ block: 'resale', caption: '거래', sort: true }] }] };
  const make = (f = () => {}, list = all) => { const q = structuredClone(d); f(q); const cx = { ...contextOf(q, list, trade, today), at: kst(), picAt: 'url', hubs: { siheung: siteUrl('시흥-청약') } }, html = render(cx); return { cx, html, bad: lint(cx, html, {}) }; }, o = make(), P = (no) => o.cx.PAIRS.find((p) => p.x.no === no);
  assert.deepEqual(o.bad, []);
  // 손으로 맞춘 짝. 자동으로 이은 것과 하나라도 다르면 안 된다
  const want = `2022820014·2023820022:2020001438 2022820016:2020001436 2022820015:2020001435 2023820009·2023820021:2020001110 2024820007·2025820007:2021820001 2022820021:2022820004 2022820026:2022820003 2022820018·2022820028:2022820006 2022820017·2022820027:2022820005
    2023820004:2022820013 2023820001:2022820022 2023820002:2022820024 2024820004:2022820029 2025820009:2022820030 2023820014·2024820008:2022820032 2025820008:2023820019 2024820017:2023820024 2025820010:2023820026 2024820006:2023820025 2025820006:2024820015 2025820004:2024820014 2026820007:2024820016 2026820009:2025820011 2026820011:2025820015 2026820012:2026820002 2026820014:2025820013`.split(/\s+/);
  const alone = `2020000603 2020000606 2020000609 2022820001 2022820002 2022820007 2022820008 2022820009 2022820011 2022820012 2022820019 2022820020 2022820023 2023820003 2023820005 2023820006 2023820007 2023820008 2023820010 2023820013 2023820015 2023820018 2023820020 2023820023 2024820002 2024820003 2024820005 2024820009 2024820010 2024820012 2024820013`.split(' ');
  assert.deepEqual([o.cx.PAIRS.filter((p) => p.ys.length).map((p) => `${p.ys.map((y) => y.no).join('·')}:${p.x.no}`).sort(), o.cx.ORPHANS.map((x) => x.no).sort(), o.cx.PAIRS.length], [want.sort(), alone, 52]);
  // 대표 면적: 56.94㎡도 들고, 59㎡뿐이면 없다. 84㎡ 자리(x.p84)에는 넣지 않는다. 금액이 잘못 적힌 두 공고는 뺀다
  assert.deepEqual(['2026820015', '2026820008', '2023820026', '2025820006', '2025820009'].map((no) => o.cx.r(no).rep?.price ?? null), [43390, 81214, null, null, null]);
  assert.ok(o.cx.list.every((x) => !x.p84 || is84(x.p84.ty)) && o.cx.p('2026820008', 55) === 81214 && chartRows(o.cx).length === o.cx.PAIRS.filter((p) => p.x.rep).length && JSON.stringify(all) === was);
  // 추가모집 비율: 여러 번 나온 곳은 가장 많았던 때로, 0으로 보이는 값은 「1% 미만」. 60일이 안 지난 곳은 wait
  assert.deepEqual([['2022820005', '2022820024', '2024820014', '2022820029'].map((no) => pct(P(no).rate)), [0, 0.0049, 0.005, 0.486].map(pct), P('2022820006').max, P('2022820006').last.x.no, P('2020000520').wait, P('2026820015').wait], [['38%', '95%', '25%', '1% 미만'], ['0%', '1% 미만', '1%', '49%'], 105, '2022820028', false, true]);
  // LH 결과: 최초 공고와 추가모집 양쪽에 달리고, RATED는 결과가 있는 최초 공고만. 청약홈과 겹치는 추가모집은 한 번만
  assert.deepEqual([o.cx.RATED.map((x) => `${x.no} ${x.first.req}/${x.first.sup}${x.under ? ' 미달' : ''}`), o.cx.r('2026820012').first.req, P('2022820005').again.map((a) => [a.date, a.sup, a.req, a.kind, a.x?.no])], [['2026820015 130/439 미달', '2026820002 294/331 미달', '2025820014 20403/163', '2023820025 265/406 미달'], 103, [['2022-05-19', 162, 40, '추가모집', '2022820017'], ['2022-08-01', 9, null, '선착순', undefined], ['2022-10-31', 186, null, '추가모집', '2022820027']]]);
  const sec = o.html.split('s-more">')[1].split('</section>')[0], figure = sec.split('</figure>')[0], row = (no) => [...sec.split('</figure>')[1].matchAll(/<tr>(<td>.*?)<\/tr>/g)].map((m) => m[1].split('</td><td>').slice(1).map((c) => c.replace(/<small[^>]*>/g, '|').replace(/<b class="u">/g, '*').replace(/<[^>]+>/g, '')))[o.cx.G.수도권.concat(o.cx.G.지방).findIndex((x) => x.no === no)];
  assert.deepEqual([(figure.match(/<i[ >]/g) || []).length, (figure.match(/<i class="u"/g) || []).length, figure.includes('2026년 2건 가운데 2건 미달'), sec.split('</figure>')[1].match(/<tr><td>/g).length], [4, 3, true, 52]);
  assert.deepEqual(['2026820002', '2023820025', '2025820014', '2022820005', '2026820015', '2020000520'].map(row), [['*0.89대 1|294건 / 331세대', '175세대|2026.10', '*0.59대 1|103건'], ['*0.65대 1|265건 / 406세대', '255세대|2024.6', '-'], ['125.2대 1|20,403건 / 163세대', '없음', ''], ['자료 없음', '162세대|2022.5부터 3번', '*0.25대 1|40건'], ['*0.30대 1|130건 / 439세대', '-', ''], ['자료 없음', '없음', '']]);
  // 신혼희망타운에는 1순위가 없다: 머리 숫자·단지 그림·접수일 어디에도 나오지 않는다
  const open = make((q) => { delete q.figures; q.sections[0].body.push({ block: 'open' }); }), day = { ...open.cx, today: '2026-12-26', OPEN: [open.cx.r('2026820012')], pics: Object.fromEntries(open.cx.RATED.map((x) => [x.no, { url: `https://a/${x.no}.jpg`, local: '', w: 8, h: 5, label: '조감도', credit: '조감도 · 가' }])) };
  for (const h of [open.html, render(day)]) assert.ok(!/[12]순위/.test(h)); assert.ok(open.html.includes('최근 본청약 결과') && open.html.includes('4건 중 3건 미달') && render(day).includes('<span>접수</span><b><span class="az-nw">11월 2일</span><span class="az-nw">~3일</span></b>') && render(day).includes('<p>경쟁률 <span'));
  // 링크는 문장과 묶음 제목에서 소문자 퍼센트 주소로, 머리 숫자는 세 칸까지, 「최근에 나온 단지」 제목
  const url = 'https://auleezip.com/%ec%8b%9c%ed%9d%a5-%ec%b2%ad%ec%95%bd/'; assert.ok(o.html.includes(`<a href="${url}">시흥 5곳</a>`) && o.html.includes(`<th scope="colgroup" colspan="4">수도권 <a href="${url}">시흥</a></th>`) && plain('[[h:시흥|siheung]] 청약') === '시흥 청약');
  assert.ok(o.html.includes('<b>52곳</b>') && o.html.includes('셋째') && !o.html.includes('넷째'));
  const pics = Object.fromEntries(['2026820015', '2026820013', '2026820014', '2026820012'].map((no) => [no, { url: `https://a/${no}.jpg`, local: '', w: 8, h: 5, label: '조감도', credit: '조감도 · 가' }])), walled = render({ ...o.cx, pics }); assert.ok(walled.includes('<h2>최근에 나온 단지 모음</h2>') && !walled.includes('전용 84㎡ 최고'));
  // 실거래: 줄마다 다른 시·군·구, 55~57㎡만, 차이가 큰 순
  assert.deepEqual([o.cx.resale('2020001110').n, o.cx.resale('2020001110').diff, o.cx.DEAL('2020001110').n], [5, 51800 - 30797, 5]); const rv = o.html.split('class="rv"')[1]; assert.ok(rv.indexOf('고양지축') < rv.indexOf('화성능동'));
  // alias가 자동보다 먼저. 짝을 못 찾은 새 추가모집은 ORPHANS에 두고 막지 않는다
  const cutOff = make((q) => { delete q.lh; q.alias = { 2026820012: null, 2026820011: '2026820002' }; }); assert.deepEqual([cutOff.cx.PAIRS.find((p) => p.x.no === '2026820002').ys.map((y) => y.no), cutOff.cx.ORPHANS.some((x) => x.no === '2026820012'), cutOff.bad], [['2026820011'], true, []]);
  const fresh = { ...all.find((x) => x.no === '2026820012'), no: '2026829999', name: '없는지구 A-1블록 신혼희망타운 추가입주자모집공고', date: '2026-12-26' }, late = make(undefined, [fresh, ...all]); assert.ok(late.cx.ORPHANS[0].no === '2026829999' && !late.bad.length);
  for (const [f, why] of [[(q) => { q.groups.지방 = '[]'; }, '추가모집 표에 없는 최초 공고: 2022820024'], [(q) => { q.groups.지방 = ['2023820002']; }, '최초 공고가 아닌 것: 2023820002'], [(q) => { q.lead.p[0] += ' [[h:없음|nowhere]]'; }, '없는 키 「nowhere」'], [(q) => { q.notFirst.push('1'); }, 'notFirst: 이 페이지 공고에 없는 번호 1'], [(q) => { q.alias = { 2026820012: '1' }; }, '최초 공고 1에 잇지 못함'],
    [(q) => { q.resale.rows[0].apt = '나'; }, '거래가 5건이 안 되는 단지 2020001110 0건'], [(q) => { q.figures[1].nums = []; }, '머리 숫자 「둘」: 근거가 없는 숫자 2'], [(q) => { q.p84[2025820006].drop = ['084.0000A']; }, '없는 55㎡ 주택형'], [(q) => { q.lead.p[0] += ' 수익이 좋습니다.'; }, '금지 표현 「수익'], [(q) => { delete q.sections[0].body[0].key; q.sections[0].body[0].key = ['하나']; }, '범례'],
    [(q) => { q.lh[1] = { sup: 1, req: 1 }; }, 'lh: 이 페이지 공고에 없는 번호 1'], [(q) => { q.lh[2026820012] = { sup: 175, req: 103 }; }, 'lh: 최초 공고가 아닌 번호 2026820012'], [(q) => { q.lh[2026820002].sup = 203; }, '본청약 203세대가 공고의 새로 모집 204~분양 400세대를 벗어남'], [(q) => { q.lh[2026820002].sup = 401; }, '본청약 401세대가'], [(q) => { q.lh[2026820002].req = '294'; }, '정수가 아님'],
    [(q) => { q.lh[2026820002].again[0].date = '2026-04-01'; }, '날짜 2026-04-01이 최초 공고보다'], [(q) => { q.lh[2022820005].again.reverse(); }, '순서가 다름'], [(q) => { q.lh[2026820002].again[0].no = '2026820011'; }, '2026820011은 2026820002에 이어진 추가모집이 아님']]) assert.ok(make(f).bad.some((x) => x.includes(why)), why);
  // 지역 페이지는 하던 대로: 유형 페이지의 이름이 없고, 기록을 베끼지 않는다
  const area = contextOf({ match: '시흥', groups: {} }, all, trade, today); assert.ok(area.PAIRS === undefined && area.list.every((x) => !('rep' in x)) && area.list.some((x) => all.includes(x)));
}
async function selfCheck(key) {
  const assert = (await import('node:assert/strict')).default;
  assert.deepEqual([rateText(0.1259), rateText(21766 / 434), rateText(6140.5)], ['0.13대 1', '50.2대 1', '6,140.5대 1']);
  assert.deepEqual([sameShown('5억 8,670만원', 58670), sameShown('5억 8,670만원', 58671), sameShown('1,444세대', 1444), sameShown('0.57대 1', 0.5672), sameShown('0.58대 1', 0.5672), sameShown('2,780만원', -2780), sameShown('다섯', '다섯')], [true, false, true, true, false, true, true]);
  const rs = resaleOf({ types: [{ area: 84.9607, price: 100 }] }, [{ ar: 84.96, amount: 90 }, { ar: 84.96, amount: 120 }, { ar: 84.96, amount: 500, direct: true }, { ar: 84.96, amount: 1, cancelled: true }, { ar: 59.9, amount: 1 }, { ar: 84.1, amount: 1 }]);
  assert.deepEqual(rs, { n: 2, mid: 105, diff: 5, below: 1 }); // 직거래·해제·다른 면적은 빼고, 분양가를 모르는 면적도 뺀다
  const o = await open(key, '2026-12-24'), bad = (f) => { const d = structuredClone(o.d); f(d); return lint({ ...o.cx, d }, o.html, o.posts); }, base = lint({ ...o.cx, d: o.d }, o.html, o.posts).length;
  assert.ok(bad((d) => { d.lead.p[0] += ' 경쟁률은 7.77대 1입니다.'; }).some((x) => x.includes('근거가 없는 숫자 7.77')));
  assert.ok((!o.d.lead.nums?.length || bad((d) => { d.lead.nums[0][1] = "'다른 값'"; }).length > base) && bad((d) => { d.lead.claims = ['1 === 2']; }).some((x) => x.includes('사실이 아닌')));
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
  const refs = (l) => bad((d) => { d.lead.p[0] += ' 73%입니다.'; d.lead.ref = [...(d.lead.ref || []), ...l]; }).filter((x) => /73|출처/.test(x)).length, src = o.d.sources[0][0];
  assert.deepEqual([refs([['73%', src, '물량의 73%']]), refs([['73%', '없는 자료', '물량의 73%']]) > 0, refs([['73%', src, '물량의 절반']]) > 0, refs([]) > 0], [0, true, true, true]);
  // 큰 그림: 사이트에 올린 주소일 때만 크기별 그림을 함께 적는다. 조감도 장부에 주소가 있는 공고는 바꾸지 않는다
  const big = { url: 'https://a/b.jpg', local: 'b.jpg', w: 9, h: 9, set: [[768, 480, 'https://a/s.jpg'], [1600, 1000, 'https://a/b.jpg']] }, kept = { x: { url: 'https://a/v.jpg', w: 800, h: 500 } };
  assert.deepEqual([/srcset="https:\/\/a\/s\.jpg 768w, https:\/\/a\/b\.jpg 1600w"/.test(pictureTag({ ...big, src: big.url }, 'ㄱ')), /srcset/.test(pictureTag({ ...big, src: big.local }, 'ㄱ')), (await sitePictures(structuredClone(kept))).x], [true, false, kept.x]);
  // 접수가 끝난 뒤에도 글을 그대로 두면 「지금 넣을 수 있는 공고」 주장이 걸려야 한다. until대로 바뀐 글은 통과한다(열린 공고를 주장하는 시흥 글로만 본다)
  const later = await open(key, '2027-01-06'), stale = { ...later.cx, d: o.d };
  if (key === 'siheung') assert.ok(lint(stale, render(stale), o.posts).some((x) => x.includes('이제 사실이 아닌 주장')) && render(stale).includes('공고가 없습니다'));
  if (key === 'siheung') assert.deepEqual([/1월 4일/.test(o.html), /1월 [45]일/.test(later.html), later.d.sections.length - o.d.sections.length, lint(later.cx, later.html, later.posts)], [true, false, -1, []]);
  // 머리 숫자와 칸: 자료에서 다시 세어 같은가. 사이트 본문에는 올라간 그림만, 그림마다 출처
  const s = nowOf(o.cx), cells = yearBlocks(o.cx), rated = o.cx.RATED.filter((x) => receiptOf(x).end < o.cx.today);
  assert.deepEqual([(cells.match(/<i[ >]/g) || []).length, (cells.match(/<i class="u"/g) || []).length], [rated.length, rated.filter((x) => x.under).length]);
  assert.ok(s.rated.length <= 5 && s.under === s.rated.filter((x) => x.first.req < x.first.sup).length && s.latest.every((x) => rp(o.cx, x).price >= s.lo && rp(o.cx, x).price <= s.hi));
  assert.ok([...o.html.matchAll(/<img src="([^"]+)"/g)].every(([, u]) => u.startsWith('https://')) && !/<img/.test(render({ ...o.cx, pics: undefined })));
  await checkSejong(assert);
  await checkBusan(assert);
  await checkNewlywed(assert);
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
