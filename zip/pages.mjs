// 우리의 집(auleezip) 고정 페이지: 현재 열린 공고(첫 화면 — 매일 다시 만든다) · 비교 기준 · 소개 · 개인정보처리방침. 틀은 zip/ui.mjs, 모양은 zip/site.css
import { esc } from '../posts/weekly.mjs';
import { areaOf } from '../posts/analysis_post.mjs';
import { shortName, closedOf, receiptOf, span, OPEN_URL, CAL_URL, METHOD_URL } from './post.mjs';
import { stageOf, stamped } from './stage.mjs';
import { table, cmpBar, note, src } from './ui.mjs';
import { GAP, RATE } from './deals.mjs';
import { won } from './timeline.mjs';
import { resultStats, resultBlocks } from './deep.mjs';

const link = (u, t) => `<a href="${esc(u)}">${esc(t)}</a>`;
const page = (html) => `<!-- wp:html -->\n<div class="az az-page">\n${html}\n</div>\n<!-- /wp:html -->`;
const DEEP_URL = 'https://auleezip.com/category/%EC%8B%AC%EC%B8%B5-%EB%B6%84%EC%84%9D/';
const days = (a, b) => Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 864e5);

// 첫 화면(현재 열린 공고) — 2026-10-30 사용자 승인 시안(넓은 두 단, 눌러서 골라 보기): 요약 4칸 → 청약 일정 2주(날짜를 누르면 그날 일정 공고만)
// → 왼쪽 공고 표(지역·구분·정렬·마감 포함) + 오른쪽 심층 분석·시세보다 낮은 공고·이번 주 발표. 표는 서버에서 다 그린다(검색엔진에도 보임).
// 골라 보기는 스크립트 없이 라디오·체크박스 + CSS :has()로 줄을 숨긴다 — 사이트 방화벽(NinjaFirewall)이 글 안의 <script>를 막는다(10-30 실측 403).
// 정렬은 순서가 다른 tbody 세 벌 중 하나만 보인다. 고정 규칙은 site.css, 날짜별 규칙은 날마다 바뀌어 글 안 <style>. 넓은 틀은 site.css의 .home 규칙(첫 화면에만).
// list: 장부(data/zip_registry.json)의 공고들. res: 공고번호 → { d(분양가가 비교 시세보다 높으면 + %), leasehold, p(주력 최고가 만원), m(주력 면적) } | { text }
// deeps: 공개된 심층 분석 { key, link, title, card, nos(다루는 공고번호들) }. views: 조감도(분양 시세비교 목록과 같은 그림)
const DOW = '일월화수목금토';
const addDays = (s, n) => new Date(Date.parse(`${s}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const weekday = (s) => { const d = new Date(`${s}T00:00:00Z`).getUTCDay(); return d > 0 && d < 6; };
const mdd = (s) => `${+s.slice(5, 7)}.${+s.slice(8, 10)}`;
const dowOf = (s) => DOW[new Date(`${s}T00:00:00Z`).getUTCDay()];
const SALE = ['APT', '오피스텔', '도시형'], RANDOM = ['무순위', '임의공급'];
const kindOf = (r) => (RANDOM.includes(r.kind) ? '무순위' : r.source === 'sh' || (r.kind && !SALE.includes(r.kind)) ? '임대' : '분양');
const regionOf = (r) => (['서울', '경기', '인천'].includes(r.region) ? r.region : '지방');
// 글이 없는 공고(r.url)는 청약홈·LH·SH 공고 화면으로
const postUrl = (r) => r.url || `https://auleezip.com/${r.slug || 'apt-' + r.no}/`;
// 장부(글이 있는 공고) + 청약달력 수집본의 접수가 남은 공고. 같은 공고번호는 장부를 쓴다
// 사이트에는 아파트(분양·무순위·임의공급)·오피스텔·도시형만 싣는다 — 임대(LH·SH·민간임대·청년안심주택)는 뺀다(2026-11-03 사용자)
export function withSchedule(list, items, today) {
  const have = new Set(list.map((r) => r.no)), out = [...list];
  for (const it of items) {
    const no = /^\d+-\d+$/.test(it.id) ? it.id.split('-')[0] : it.id;
    if (have.has(no) || !receiptOf(it.phases) || closedOf(it.phases, today)) continue;
    have.add(no);
    out.push({ no, name: it.name, region: it.region, district: it.district || '', kind: it.kind, address: it.address || '', phases: it.phases, url: it.applyhomeUrl || it.url || it.homepageUrl, ...(no.startsWith('sh-') ? { source: 'sh' } : {}) });
  }
  return out.filter((r) => kindOf(r) !== '임대');
}
// 임대 공고는 매매(분양) 표와 따로, 집이 아파트·오피스텔인 것만(2026-11-03 사용자). 공고 자료에 주택 유형 칸이 없어 이렇게 가린다:
// LH 건설임대(국민·영구·행복·통합공공·10년 공공임대)는 아파트 단지 — 매입·전세임대(다가구·다세대)와 기업·기관 대상 공고는 뺀다.
// 청약홈 공공지원 민간임대는 아파트 청약. 서울 청년안심주택은 역세권 고층(아파트·오피스텔). SH는 호별 자료(data/sh_units.json)의 주택 종류가 아파트·오피스텔일 때만
const NOT_HOME = /매입|전세임대|다가구|다세대|기관공급|대상기업|돌보미|모집계획/;
export function rentals(items, today, units = []) {
  const shOk = new Set(units.filter((u) => /아파트|오피스텔/.test(u.type || '')).map((u) => u.id));
  const ok = (it) => it.source === 'lh' ? !NOT_HOME.test(`${it.kind} ${it.name}`) : it.source === 'sh' ? shOk.has(it.id) : ['공공지원 민간임대', '청년안심주택'].includes(it.kind);
  return items.filter((it) => kindOf(it) === '임대' && receiptOf(it.phases) && !closedOf(it.phases, today) && ok(it))
    .sort((a, b) => (receiptOf(a.phases).start < receiptOf(b.phases).start ? -1 : 1));
}
// 공고 일정 → 날짜별 할 일(주말은 뺀다). 무순위·임대의 접수는 「접수」
export function eventsOf(r) {
  const name = { sp: '특공', p1: kindOf(r) === '분양' ? '1순위' : '접수', p2: '2순위', win: '발표' }, ev = {};
  for (const p of r.phases || []) {
    const k = name[p.k];
    if (!k || !p.date) continue;
    for (let s = p.date; s <= (p.end || p.date); s = addDays(s, 1)) if (weekday(s)) { ev[s] ||= []; if (!ev[s].includes(k)) ev[s].push(k); }
  }
  return ev;
}

// 첫 화면(2026-11-10 사용자: 지역·구분·「접수 중인 공고만 보기」(2026-12-03 사용자 지시 — 예전 「접수 끝난 공고도 보기」를 뒤집음, 기본 꺼짐 = 전부 보임)만 심층 분석 위에 두고 나머지 목록은 모두 뺀다 — 날짜별 일정은 티스토리 달력, 분양가 비교는 「분양 시세비교」 목록)
// 고르는 칸 번호는 site.css 고정 규칙과 맞춘다(g1 서울 … g4 지방, k1 분양, k2 무순위)
export function openPage(list, today, res = {}, deeps = [], views = {}) {
  const opt = (name, id, label, on = false) => `<input type="radio" class="az-sr${on ? '' : ' az-x'}" name="${name}" id="${id}"${on ? ' checked' : ''}><label for="${id}" class="az-fc">${label}</label>`;
  const chips = (name, label, vals) => `<div class="az-fg" role="radiogroup" aria-label="${label}"><span>${label}</span>${vals.map((t, i) => opt(name, `${name}${i}`, t, i === 0)).join('')}</div>`;
  return page([
    '<form class="az-front" action="#">',
    `<p class="az-flead">청약 공고마다 공고문과 주변 실거래로 단지를 하나씩 따져 봤습니다. <time class="az-fdate" datetime="${today}">${esc(today.replaceAll('-', '.'))} 기준</time>이고 매일 아침 다시 만듭니다.</p>`,
    `<div class="az-fbar">${chips('az-g', '지역', ['전체', '서울', '경기', '인천', '지방'])}${chips('az-k', '구분', ['전체', '분양', '무순위'])}<label class="az-fck"><input type="checkbox" id="az-c" class="az-x">접수 중인 공고만 보기</label></div>`,
    deepGrid(deeps, list, today, views),
    src(`날짜별 전체 청약 일정은 ${link(CAL_URL, '우리의 청약달력')}, 공고별 분양가와 주변 시세 비교는 ${link('https://auleezip.com/category/%EB%B6%84%EC%96%91-%EC%8B%9C%EC%84%B8%EB%B9%84%EA%B5%90/', '분양 시세비교')}에서 봅니다. 접수 일정은 입주자모집공고 기준이며 바뀔 수 있으니 신청 전 공고문을 확인하시기 바랍니다.`),
    '</form>',
  ].join('\n'));
}

// 「분양 시세비교」 목록(카테고리 템플릿 category-5에 들어간다): 글마다 왼쪽 글, 오른쪽 조감도(2026-10-29 사용자 요청 — 정보 제공용, 출처는 사업주체 분양 홈페이지).
// posts: 공고번호 → { title, excerpt, link }. views: 공고번호 → { url, homepage }(조감도가 없으면 단지 이름 칸으로 자리만 채운다)
export function saleList(list, today, res = {}, posts = {}, views = {}) {
  const start = (r) => receiptOf(r.phases)?.start || '9999';
  const items = list.filter((r) => r.source !== 'sh' && posts[r.no]);
  const open = items.filter((r) => !closedOf(r.phases, today)).sort((a, b) => (start(a) < start(b) ? -1 : 1));
  const done = items.filter((r) => closedOf(r.phases, today)).sort((a, b) => ((receiptOf(a.phases)?.end || '') < (receiptOf(b.phases)?.end || '') ? 1 : -1));
  const lcp = [...open, ...done].find((r) => views[r.no]?.url); // 휴대폰 LCP(2026-11-13): 맨 위 그림만 바로 받는다
  const item = (r) => {
    const p = posts[r.no], v = views[r.no], rc = receiptOf(r.phases), x = res[r.no];
    const status = !rc ? '' : closedOf(r.phases, today) ? '접수 마감' : recLabel(rc, today);
    const meta = [esc(areaOf(r)), r.kind === '무순위' ? '무순위' : '분양', rc ? `접수 ${span(rc.start, rc.end)}` : '', status ? `<span class="az-status${status === '접수 마감' ? ' end' : ''}">${status}</span>` : ''].filter(Boolean).join(' · ');
    // 그림 밑 출처: 그림 이름(조감도·투시도) · 그림이 있던 곳(기본 분양 홈페이지 — LH 공고·공고문에서 받은 것은 그 이름, zip/views.mjs의 label·site)
    const label = esc(v?.label || '조감도'), site = esc(v?.site || '분양 홈페이지'), href = v?.page || v?.homepage;
    const img = v?.url
      ? `<figure class="az-vimg"><a href="${esc(p.link)}" tabindex="-1" aria-hidden="true"><img src="${esc(v.url)}" alt="${esc(shortName(r.name))} ${label}" width="800" height="500" ${r === lcp ? 'loading="eager" fetchpriority="high"' : 'loading="lazy"'}></a><figcaption>${label} · ${href ? `<a href="${esc(href)}" rel="nofollow noopener">${site}</a>` : site}</figcaption></figure>`
      : `<div class="az-vph" aria-hidden="true">${esc(shortName(r.name))}</div>`;
    return `<li class="az-vitem"><div class="az-vtext"><p class="az-vmeta">${meta}</p><h2><a href="${esc(p.link)}">${esc(p.title)}</a></h2><p class="az-vex">${esc(p.excerpt)}</p>${x && !x.text && !x.leasehold ? `<p class="az-vcmp">${cmpBar(x.d)}</p>` : ''}</div>${img}</li>`;
  };
  return [
    `<p class="az-vlead">청약 공고마다 주력 주택형 분양가를 주변 단지 실거래(전용 3.3㎡당 중앙값)와 비교합니다. 접수 중이거나 곧 열리는 공고가 위에 있고, ${esc(today.replaceAll('-', '.'))} 기준입니다.</p>`,
    open.length ? `<h2 class="az-vgroup">접수 중·예정 ${open.length}곳</h2><ul class="az-vlist">${open.map(item).join('')}</ul>` : '',
    done.length ? `<h2 class="az-vgroup">접수가 끝난 공고 ${done.length}곳</h2><ul class="az-vlist">${done.map(item).join('')}</ul>` : '',
    src('조감도·투시도는 사업주체 분양 홈페이지(청약홈 공고에 적힌 주소), LH 청약플러스 공고, 입주자모집공고문 같은 공식 자료에서 정보 제공을 위해 옮긴 그림으로, 실제와 다를 수 있습니다. 그림마다 밑에 출처를 적었습니다. 그림이 없는 공고는 공식 자료에서 찾지 못한 경우입니다.'),
  ].filter(Boolean).join('\n');
}

// 「심층 분석」·「임대 시세비교」 목록(2026-10-31 사용자 요청): 분양 시세비교처럼 오른쪽에 카드. 글자는 그림에 굽지 않고 HTML로 얹는다(선명하고 휴대폰에서도 같은 글).
// 심층 분석 카드 = 공식 조감도 위에 한 줄 훅(data/zip_deep/<key>.json의 hook: [작은 줄, 큰 줄, 노란 줄] — 글에 있는 사실만), 임대 카드 = 가장 낮은 월세와 주변 월세 대비 비율
// 「D-2」만으로는 시작인지 마감인지 모른다(2026-10-31 사용자) — 시작 전은 「2일 뒤 접수 시작」, 접수 중은 마감일까지 적는다
// 마감까지 남은 날(D-3)은 제목이 아니라 여기(2026-11-09 사용자)
export const recLabel = (rc, today) => { const n = days(today, rc.start), end = rc.end || rc.start, left = days(today, end); return `${n > 0 ? (n === 1 ? '내일 접수 시작' : `${n}일 뒤 접수 시작`) : end === today ? '오늘 접수 마감' : `접수 중 · ${mdd(end)} 마감`} · ${left ? `D-${left}` : 'D-Day'}`; };
const statusOf = (phases, today) => { const rc = receiptOf(phases); return !rc ? '' : closedOf(phases, today) ? '접수 마감' : recLabel(rc, today); };
// 접수 중·곧 열리는 것 먼저(첫 접수일 오름차순), 다음 마감된 것(접수 끝난 날 내림차순 — 최근에 끝난 것부터. 2026-12-03 첫 화면 기본에 마감 글도 보이게 되어), 일정 자료 없는 글은 맨 뒤
// 값의 크기: 열린 글 ≤ 3.3e13(2999년) < 마감 글 6.7e13~1e14 < 자료 없음 2e14
const order = (r, today) => {
  if (!r) return 2e14;
  const rc = receiptOf(r.phases);
  return closedOf(r.phases, today) ? 1e14 - Date.parse(rc?.end || rc?.start || '1970-01-01') : Date.parse(rc?.start || '2999-01-01');
};
const metaOf = (parts, status) => [...parts, status ? `<span class="az-status${status === '접수 마감' ? ' end' : ''}">${status}</span>` : ''].filter(Boolean).join(' · ');
const listItem = (meta, title, link, excerpt, card) => `<li class="az-vitem az-wide"><div class="az-vtext"><p class="az-vmeta">${meta}</p><h2><a href="${esc(link)}">${esc(title)}</a></h2><p class="az-vex">${esc(excerpt)}</p></div>${card}</li>`;

// 심층 분석 카드(조감도 + 훅 세 줄)와 접수 순 정렬 — 「심층 분석」 목록과 첫 화면 격자가 같이 쓴다
const deepCard = (d, r, v, first = false) => {
  const h = d.hook || [d.card?.[1] || '', shortName(r?.name || d.title), ''];
  const label = esc(v?.label || '조감도'), site = esc(v?.site || '분양 홈페이지'), href = v?.page || v?.homepage;
  return `<figure class="az-thumb-f"><a class="az-thumb deep" href="${esc(d.link)}" tabindex="-1" aria-hidden="true">${v?.url ? `<img src="${esc(v.url)}" alt="" width="800" height="500" ${first ? 'loading="eager" fetchpriority="high"' : 'loading="lazy"'}>` : ''}<span class="k">${esc(h[0])}</span><span class="t">${esc(h[1])}${h[2] ? `<em>${esc(h[2])}</em>` : ''}</span></a>${v?.url ? `<figcaption>${label} · ${href ? `<a href="${esc(href)}" rel="nofollow noopener">${site}</a>` : site}</figcaption>` : ''}</figure>`;
};
// d.r: 표 목록에 없는 공고(임대·접수 끝나 수집본에서만 보이는 공고)의 일정 자료 — publish.mjs가 붙인다
const sortDeeps = (deeps, reg, today) => deeps.map((d) => [d, d.nos.map((n) => reg[n]).find(Boolean) || d.r]).sort(([, a], [, b]) => order(a, today) - order(b, today));
// 첫 화면 심층 분석 격자. 칸마다 지역·구분·접수 마감 표시를 달아 위의 고르는 칸(site.css)이 숨긴다(2026-11-10 사용자: 첫 화면은 필터 + 심층 분석만)
export const deepGrid = (deeps, list, today, views = {}) => {
  const reg = Object.fromEntries(list.map((r) => [r.no, r]));
  const tags = (r) => (r ? ` data-g="${regionOf(r)}" data-k="${kindOf(r)}"${closedOf(r.phases, today) ? ' data-cl="1"' : ''}` : ' data-cl="1"');
  // 휴대폰 LCP(2026-11-12 SEO 점검): 기본 화면에서 맨 위 카드의 그림만 바로 받는다. 2026-12-03부터 기본 화면에 마감 카드도 보여(「접수 중인 공고만 보기」 꺼짐) 마감 여부와 상관없이 정렬 맨 위의 그림 있는 카드
  const sorted = sortDeeps(deeps, reg, today), lcp = sorted.find(([d]) => views[d.key]?.url)?.[0];
  return deeps.length ? `<section class="az-dgrid" aria-label="심층 분석 글"><ul>${sorted.map(([d, r]) => `<li${tags(r)}>${deepCard(d, r, views[d.key], d === lcp)}<p class="az-vmeta">${metaOf([r ? esc(areaOf(r)) : ''], r ? statusOf(r.phases, today) : '')}</p><h3><a href="${esc(d.link)}">${esc(d.title)}</a></h3></li>`).join('')}</ul><p class="az-dcount" aria-live="polite"><a href="${esc(DEEP_URL)}">전체 보기</a></p></section>` : '';
};

export function deepList(deeps, list, today, views = {}) {
  const reg = Object.fromEntries(list.map((r) => [r.no, r]));
  const sorted = sortDeeps(deeps, reg, today), lcp = sorted.find(([d]) => views[d.key]?.url)?.[0]; // 맨 위 그림만 바로 받는다(2026-11-13)
  const item = (d, r) => listItem(metaOf([r ? esc(areaOf(r)) : '', '심층 분석'], r ? statusOf(r.phases, today) : ''), d.title, d.link, d.excerpt, deepCard(d, r, views[d.key], d === lcp));
  return [
    `<p class="az-vlead">시세 비교만으로는 보이지 않는 것 — 입지·교통 계획, 주택형별 분양가와 필요한 돈, 공고문과 맞춰 본 공개된 분석 의견을 단지마다 정리했습니다. ${esc(today.replaceAll('-', '.'))} 기준입니다.</p>`,
    `<ul class="az-vlist">${sorted.map(([d, r]) => item(d, r)).join('')}</ul>`,
    src('카드의 조감도·투시도는 사업주체 분양 홈페이지, LH 청약플러스 공고, 입주자모집공고문 같은 공식 자료에서 정보 제공을 위해 옮긴 그림으로, 실제와 다를 수 있습니다. 카드 문구는 각 글의 내용을 줄인 것입니다.'),
  ].join('\n');
}

// units: data/sh_rent.json(호별 보증금·월세, 만원). 비율은 비교 거래가 충분한 호만
export function rentList(list, today, posts = {}, units = []) {
  const items = list.filter((r) => r.source === 'sh' && posts[r.no]);
  const item = (r) => {
    const p = posts[r.no], us = units.filter((u) => u.id === r.no), low = us.reduce((a, u) => (!a || u.rent < a.rent ? u : a), null);
    const rs = us.filter((u) => u.result && !u.result.insufficient).map((u) => Math.round(u.result.ratio * 100)), lo = Math.min(...rs), hi = Math.max(...rs);
    const areas = us.map((u) => Math.round(u.area)), ar = Math.min(...areas) === Math.max(...areas) ? `${areas[0]}㎡` : `${Math.min(...areas)}~${Math.max(...areas)}㎡`;
    const badge = rs.length ? `<span class="b${hi < 100 ? ' dn' : ''}">주변 월세의 ${lo === hi ? lo : `${lo}~${hi}`}%</span>` : '<span class="b">주변 비교 거래 부족</span>';
    const card = low ? `<figure class="az-thumb-f"><a class="az-thumb rent" href="${esc(p.link)}" tabindex="-1" aria-hidden="true"><span class="k">서울 ${esc(r.district || '')} · ${esc(r.kind || 'SH 임대')}</span><span class="t"><small>월세</small>${esc(Math.round(low.rent))}만원<small>부터</small></span><span class="s">보증금 ${esc(won(low.deposit))} · ${ar} · ${us.length}호</span>${low.result && !low.result.insufficient && low.result.ratio < 1 ? `<span class="s">주변 비슷한 집 월세 <s>${esc(Math.round(low.result.market))}만원</s></span>` : ''}${badge}</a></figure>` : '';
    return listItem(metaOf([`서울 ${esc(r.district || '')}`, '임대'], statusOf(r.phases, today)), p.title, p.link, p.excerpt, card);
  };
  return [
    `<p class="az-vlead">SH 임대 공고마다 호별 보증금·월세를 같은 구의 비슷한 면적·층·보증금 전월세 실거래와 비교합니다. ${esc(today.replaceAll('-', '.'))} 기준입니다.</p>`,
    `<ul class="az-vlist">${items.map(item).join('')}</ul>`,
    src('카드의 월세는 공고문의 호별 임대조건 중 가장 낮은 값이고, 비율은 주변 월세 거래 중앙값과 견준 값입니다(비교 거래가 모자란 호는 뺐습니다). 계산 방법은 비교 기준에 있습니다.'),
  ].join('\n');
}

// 비교 기준: zip/deals.mjs(분양)·zip/sh_rent.mjs(임대)·zip/ui.mjs(눈금)가 실제로 하는 그대로 적는다 — 코드를 바꾸면 이 글도 같이 고친다
export const methodPage = () => page([
  '<p>우리의 집 글이 숫자를 어떻게 고르고 계산하는지 한곳에 적었습니다. 글마다 쓴 기간과 단지 수는 각 글의 「이 글의 자료」에 있습니다. 이 기준의 최종 확인일은 2026.11.10입니다.</p>',
  '<h2>분양 공고: 분양가와 비교 단지 실거래</h2>',
  '<ul><li><b>분양가</b>: 청약홈 입주자모집공고에서 세대수가 가장 많은 주력 주택형의 최고 분양가를 씁니다. 발코니 확장·옵션 비용은 빠져 있습니다.</li>'
  + '<li><b>비교 단지</b>: 반경으로 자르지 않고, 같은 생활권으로 받아들여지는지·상급지/하급지·브랜드·단지 규모를 보고 aulee가 직접 고릅니다. 같은 시·군·구와 생활권이 이어지는 옆 시·군·구에서 고르고, 단지마다 고른 이유를 글에 적습니다. 고르는 일은 판단이라 다른 의견이 있을 수 있습니다.</li>'
  + '<li><b>실거래</b>: 국토교통부 실거래가(아파트 매매·분양권 전매·오피스텔 매매, 공공데이터포털)의 최근 12개월 거래를 씁니다.</li>'
  + '<li><b>비교 단지 시세</b>: 단지마다 전용 3.3㎡당 거래가의 중앙값을 내고, 그 값들의 중앙값을 씁니다. 거래 몇 건이 크게 튀어도 덜 흔들리게 평균 대신 중앙값을 씁니다.</li>'
  + '<li><b>같은 면적 환산</b>: 비교 단지 시세(전용 3.3㎡당)를 주력 주택형의 전용면적에 맞춰 바꾼 뒤 분양가와 견줍니다.</li></ul>',
  '<h2>비교 결과 눈금</h2>',
  '<p>분양가가 비교 단지 시세보다 몇 % 높거나 낮은지를 반올림한 값으로 다섯 구간에 놓습니다.</p>',
  `<div style="max-width:720px">${table(['구간', '기준'], [['많이 낮음', '20% 이상 낮음'], ['낮음', '5~19% 낮음'], ['비슷', '위아래 4% 안'], ['높음', '5~19% 높음'], ['많이 높음', '20% 이상 높음']], { stack: false })}</div>`,
  `<p>토지임대부 공고는 땅값이 빠진 분양가라 일반 아파트 거래가와 그대로 견줄 수 없어서 눈금을 그리지 않습니다. 「꿀분양」은 주력 주택형 기준으로 비교 단지 시세보다 ${GAP / 10000}억원 이상 또는 ${Math.round(RATE * 100)}% 이상 낮은 공고입니다(토지임대부는 넣지 않습니다).</p>`,
  '<h2>날짜와 고친 기록</h2>',
  '<p>글 위에는 처음 올린 날과 마지막으로 고친 날을 적습니다. 실거래가 새로 쌓이거나 공고가 정정돼 숫자가 바뀌면 같은 글을 고치고, 글 끝 「고친 기록」에 날짜와 바뀐 내용을 남깁니다. 화면 모양만 바꾼 것은 기록하지 않습니다. 접수가 끝난 공고의 글은 「접수 마감」 표시를 달고 그대로 둡니다.</p>',
  '<h2>비교 글에서 지키는 것</h2>',
  '<ul><li>숫자는 공고문과 국토교통부 실거래 자료에서만 가져오고, 계산은 이 페이지에 적은 방법 그대로 합니다.</li><li>기사·영상의 이야기는 공식 자료와 맞춰 본 것만 「확인」으로 적습니다.</li><li>광고나 협찬을 받은 글은 글 첫머리에 따로 밝힙니다.</li></ul>',
].join('\n'));

// 「청약 결과 모음」(2026-11-17 주인 결정): 결과가 나와도 글을 다시 저장하지 않고 이 페이지 한 장에 모은다(주소 /results/, 공고마다 따로 글을 만들지 않는다).
// res: data/zip_results.json(공고번호 → { apt, score, remndr, at }). posts: deep.mjs resultPosts() — { key, nos, name, url(공개된 심층 분석 글만, 아니면 null), win }.
// 숫자와 문장은 글의 「청약 결과」 절과 같은 계산(deep.mjs resultStats·resultBlocks). 기준일은 결과 자료 날짜 중 가장 늦은 날 — 결과가 그대로면 페이지도 그대로(다시 보내지 않음)
// 가격 판정·청약 권유는 쓰지 않는다. 상세 절 id="r-<키>"는 새 글의 「청약 결과 모음」 한 줄이 가리키는 자리
export function resultsPage(res, posts) {
  const dot = (s) => String(s || '').replaceAll('-', '.');
  // 경쟁률은 1,000 이상이면 소수점 없이 천 단위 쉼표(2,565대 1 — 2026-11-18). 심층 분석 글의 결과 절은 예전 모양 그대로라 이 페이지만 comma=true
  const rows = posts.map((p) => ({ ...p, st: resultStats(p.nos, res, true) })).filter((p) => p.st).sort((a, b) => (a.st.at === b.st.at ? (a.key < b.key ? 1 : -1) : a.st.at < b.st.at ? 1 : -1));
  const at = rows.map((p) => p.st.at).filter(Boolean).sort().at(-1);
  const name = (p) => (p.url ? link(p.url, p.name) : esc(p.name));
  const cell = (t) => `<span>${esc(t)}</span>`;
  const detail = (p) => {
    const [, take, tb, s] = resultBlocks(p.nos, res, p.win, true); // [소제목, 한 줄 요약, 주택형별 표, 출처 줄] — 소제목(평균 경쟁률)은 위 요약 표에 있어 단지 이름으로 바꾼다
    return [
      `<h2 id="r-${esc(p.key)}">${esc(p.name)}</h2>`,
      `<p class="az-take">${esc(take.take)}</p>`,
      table(tb.table.head, tb.table.rows.map((r) => r.map(cell)), { stack: !tb.table.compact }),
      src(`${esc(s.src)}${p.url ? ` 공고 분석은 ${link(p.url, `${p.name} 심층 분석`)}에 있습니다.` : ''}`),
    ].join('\n');
  };
  return page([
    `<p>우리의 집이 분석한 공고의 청약 결과(경쟁률)를 한곳에 모았습니다. 청약홈 경쟁률 공개 자료 기준이며 ${esc(dot(at))} 기준입니다.</p>`,
    // 휴대폰 폭(390)에서 표가 옆으로 밀리지 않게: 구분(1순위·무순위)과 기준일은 단지 이름 밑 작은 줄에, 단위(세대·건)는 칸 이름에(칸 5개 436px, 단위를 칸마다 쓰면 376px로 358px 칸을 넘었다 — 2026-11-17 미리보기)
    rows.length ? table(['단지', { t: '공급 <br>(세대)', n: true }, { t: '접수 <br>(건)', n: true }, { t: '평균 <br>경쟁률', n: true }], rows.map((p) => [`${name(p)}<small>${p.st.kind} · ${esc(mdd(p.st.at))} 기준 · <a href="#r-${esc(p.key)}">주택형별</a></small>`, p.st.sup.toLocaleString(), p.st.req.toLocaleString(), p.st.avg]), { stack: false }) : '<p>아직 모은 청약 결과가 없습니다.</p>',
    src('단지 이름 밑의 1순위는 일반공급 1순위 접수, 무순위는 무순위(잔여세대) 접수입니다. 평균 경쟁률은 접수 건수 합계를 공급 세대수 합계로 나눈 값입니다.'),
    ...rows.map(detail),
    src('경쟁률은 청약홈 경쟁률 공개 자료를 옮긴 것입니다. 특별공급과 지역별 경쟁률, 당첨 가점은 청약홈에서 확인할 수 있습니다. 이 페이지는 청약 판단을 돕는 정보이고 청약이나 투자를 권하지 않습니다.'),
  ].join('\n'));
}

export const aboutPage = () => page([
  // 2026-11-01 사용자 문안. 첫 문단이 검색 설명(Rank Math 자동)이 되니 두 문장을 한 문단에. 「최소 5명」은 실제와 달라(중앙하이츠 구성 1명·엘리프 시흥 3명 등) 「여러」로 — 수를 적으려면 영상별 폴더의 채널 수로 확인
  '<p>우리의 집(auleezip.com)은 청약 공고에 나온 분양 단지를 분석하는 블로그입니다. 먼저 입지와 미래 가치를 근거로 분석하고, 저 혼자만의 시선에 머물지 않도록 다른 애널리스트들의 인사이트까지 함께 살펴 분양 분석 리포트를 씁니다. 한쪽으로 치우치지 않는 중립적인 청약 리포트를 지향합니다.</p>',
  // 2026-11-16 사용자 문안: 운영자 소개(개발자 출신·AI로 자료 수집·부동산 투자와 입지 분석에 관심 많은 애널리스트), 문의는 티스토리 방명록
  '<h2>운영자</h2><p>운영자 aulee는 개발자 출신으로, AI를 활용해 수많은 지표와 데이터, 정보를 수집해 부동산 투자와 입지를 분석하는 데 관심이 많은 애널리스트입니다.</p>',
  '<h2>이렇게 만듭니다</h2>',
  '<ul><li><b>공식 자료 수집:</b> 청약홈 입주자모집공고, 국토교통부 실거래가, 정부·지자체·사업주체의 공식 발표처럼 공식 기관이 제공하는 객관적인 자료를 모읍니다.</li>'
  + '<li><b>사실에 근거한 작성:</b> 모은 자료와 실제 입지, 공식 발표된 미래 계획만을 바탕으로 글을 씁니다.</li>'
  + '<li><b>여러 시선 교차 검토:</b> 객관성을 위해 공개된 여러 애널리스트의 분석을 함께 참고합니다. 그 내용을 사실과 하나씩 맞춰 보고, 놓친 정보는 보태고 한쪽으로 치우친 정보는 최대한 걸러 객관적인 내용만 전해 드립니다.</li></ul>',
  '<h2>글을 쓸 때 지키는 것</h2>',
  '<ul><li>작성된 모든 글은 청약이나 투자를 권하는 글이 아닙니다.</li><li>미래를 확신하는 말로 현혹하지 않고 객관적으로 분석합니다.</li><li>광고나 협찬을 받은 글은 글 첫머리에 따로 밝히며, 뒷광고는 하지 않습니다.</li></ul>',
  `<h2>함께 보면 좋은 곳</h2><p>청약 일정과 대출·정책 가이드는 ${link('https://aulee.tistory.com', '우리의 청약달력')}에서 매일 정리합니다. 지금 열린 공고의 심층 분석은 ${link(OPEN_URL, '첫 화면')}에서 볼 수 있습니다.</p>`,
  `<h2>문의</h2><p>글에서 틀린 내용을 발견하셨거나 문의할 내용이 있으면 ${link('https://aulee.tistory.com/guestbook', '우리의 청약달력 방명록')}에 남겨 주시기 바랍니다.</p>`,
].join('\n'));

export const privacyPage = () => page([
  '<p>우리의 집(auleezip.com, 이하 「사이트」)은 방문자의 개인정보를 직접 수집하지 않습니다. 회원가입과 댓글 기능이 없습니다.</p>',
  '<h2>자동으로 처리되는 정보</h2>',
  '<ul><li><b>방문 통계:</b> 구글 애널리틱스(Site Kit)를 통해 방문 기록(접속 페이지, 대략적인 지역, 기기 종류 등)이 익명으로 집계됩니다.</li><li><b>글꼴:</b> 한글 글꼴(IBM Plex Sans KR)을 구글 글꼴 서버에서 불러옵니다. 이때 브라우저가 구글 서버에 접속합니다.</li><li><b>쿠키:</b> 통계와 광고를 위해 쿠키가 쓰일 수 있습니다. 브라우저 설정에서 쿠키를 막거나 지울 수 있습니다.</li><li><b>서버 기록:</b> 호스팅 서버에는 접속 IP와 접속 시각이 보안·장애 대응을 위해 기록될 수 있습니다.</li></ul>',
  // 애드센스 필수 고지(제3자 광고 쿠키·Google 광고 쿠키·광고 설정·aboutads.info) — 2026-11-10 사이트에 직접 반영한 문구와 같게 유지
  '<h2>광고</h2>',
  '<ul><li>이 사이트에는 Google 애드센스 광고가 게재됩니다.</li><li>Google을 포함한 제3자 광고 업체는 쿠키를 사용하여 방문자가 이 사이트나 다른 웹사이트를 방문한 기록을 바탕으로 광고를 게재합니다.</li><li>Google은 광고 쿠키를 사용하여 방문자가 이 사이트 및 인터넷의 다른 사이트를 방문한 기록을 바탕으로, Google과 파트너가 광고를 게재할 수 있도록 합니다.</li><li>맞춤 광고는 <a href="https://adssettings.google.com" target="_blank" rel="noopener">Google 광고 설정</a>에서 끌 수 있으며, 제3자 업체의 맞춤 광고 쿠키는 <a href="https://www.aboutads.info" target="_blank" rel="noopener">www.aboutads.info</a>에서 거부할 수 있습니다.</li><li>자세한 내용은 <a href="https://policies.google.com/technologies/ads" target="_blank" rel="noopener">Google 광고 정책</a>에서 볼 수 있습니다.</li></ul>',
  '<h2>제3자 제공</h2><p>위 서비스(구글 등)가 각자의 정책에 따라 처리하는 것 외에 개인정보를 제3자에게 제공하지 않습니다.</p>',
  '<h2>문의</h2><p>개인정보와 관련한 문의는 <a href="https://aulee.tistory.com">우리의 청약달력</a> 블로그의 방명록으로 남겨 주시기 바랍니다.</p>',
  note('이 방침은 사이트 운영 방식이 바뀌면 고쳐서 이 페이지에 알립니다.'),
  note('시행일: 2026년 11월 10일'),
].join('\n'));
