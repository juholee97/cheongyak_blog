// auleezip.com 사이트 모양 맞추기(2026-10-29 디자인 적용): 글쓴이 이름·주소, 전역 스타일(zip/site.css), 템플릿(글·페이지·목록), 머리·바닥 템플릿 파트
// node zip/site.mjs            바꿀 것만 출력(올리지 않음)
// node zip/site.mjs --go       올리고 다시 불러와 대조 → 캐시 비우기
// node zip/site.mjs --purge    WP Super Cache 전체 비우기(글·페이지를 고친 뒤 — 이 사이트는 글을 고쳐도 캐시를 자동으로 안 비운다)
// 되돌리기: 워드프레스 사이트 편집기에서 템플릿 「초기화」, 또는 REST DELETE templates/twentytwentyfive//single 등
import { readFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../tistory/common.mjs';
import { wp } from './wp.mjs';
import { FRONT_LIVE, RESULTS_NATIONWIDE, HUBS_LIVE, FRONT_TPL, INNER_TPL } from './front.mjs'; // 새 화면 스위치(2026-12-24). 꺼져 있으면 아래 FRONT_TEMPLATE·INNER_TEMPLATE·frontHeader는 올라가지 않는다

const THEME = 'twentytwentyfive', SITE = 'https://auleezip.com';
// url은 구조화 데이터의 sameAs로 나간다(호스팅 기본 주소 juholee97.mycafe24.com이 나가던 것) — 같은 사람이 쓰는 티스토리로
export const AUTHOR = { name: 'aulee', nickname: 'aulee', slug: 'aulee', url: 'https://aulee.tistory.com/', description: '청약 공고의 분양가를 주변 실거래와 맞춰 보는 「우리의 집」과 청약 일정을 정리하는 「우리의 청약달력」을 운영합니다.' };
// 한글 글꼴: 구글 글꼴 조각(쓰인 글자만 받음). 사이트 서버에 두면 188조각 @font-face가 모든 페이지에 붙어 오히려 무거워진다
export const FONT = '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+KR:wght@400;600&amp;family=Noto+Serif+KR:wght@700&amp;display=swap">';
// 로고 「우리의 집」: 우리 위에 aulee, 집 위에 zip(루비) — 주소 auleezip.com을 그대로 읽게 한다(2026-10-29 사용자: 이름은 우리의 집, aulee는 디자인으로)
export const LOGO = `<a class="az-logo" href="${SITE}/" rel="home" aria-label="우리의 집"><ruby>우리<rt aria-hidden="true">aulee</rt></ruby>의 <ruby>집<rt aria-hidden="true">zip</rt></ruby></a>`;
// 첫 화면이 심층 분석이 됐다(2026-11-10): 메뉴 「심층 분석」은 첫 화면으로, 전체 목록은 첫 화면의 「전체 보기」로
// 「청약 결과」(/results/ 고정 페이지)는 2026-11-17 주인 승인으로 추가
const NAV = [['심층 분석', `${SITE}/`], ['분양 시세', `${SITE}/category/분양-시세비교/`], ['청약 결과', `${SITE}/results/`], ['비교 기준', `${SITE}/method/`]];

const header = `<!-- wp:html -->
${FONT}
<!-- /wp:html -->
<!-- wp:group {"className":"az-header","layout":{"type":"default"}} -->
<div class="wp-block-group az-header"><!-- wp:group {"className":"az-header-in","layout":{"type":"default"}} -->
<div class="wp-block-group az-header-in"><!-- wp:group {"className":"az-brand","layout":{"type":"flex","flexWrap":"nowrap","verticalAlignment":"center"}} -->
<div class="wp-block-group az-brand"><!-- wp:html -->
${LOGO}
<!-- /wp:html -->
<!-- wp:paragraph {"className":"az-tag"} -->
<p class="az-tag">청약 공고 × 실거래 비교</p>
<!-- /wp:paragraph --></div>
<!-- /wp:group -->
<!-- wp:navigation {"overlayBackgroundColor":"base","overlayTextColor":"contrast","layout":{"type":"flex","justifyContent":"right","flexWrap":"wrap"}} -->
${NAV.map(([label, url]) => `<!-- wp:navigation-link {"label":"${label}","url":"${encodeURI(url)}","kind":"custom","isTopLevelLink":true} /-->`).join('\n')}
<!-- /wp:navigation --></div>
<!-- /wp:group --></div>
<!-- /wp:group -->`;

const footer = `<!-- wp:group {"className":"az-footer","layout":{"type":"default"}} -->
<div class="wp-block-group az-footer"><!-- wp:html -->
<div class="az-footer-in"><div class="az-foot-cols"><div><p class="az-foot-name">${LOGO}</p><p>청약 공고의 분양가를 주변 실거래와 나란히 놓고 봅니다. auleezip.com</p></div>
<nav class="az-foot-nav" aria-label="사이트 안내"><a href="${SITE}/">심층 분석</a><a href="${SITE}/results/">청약 결과</a><a href="${SITE}/method/">비교 기준</a><a href="${SITE}/about/">소개</a><a href="${SITE}/privacy/">개인정보처리방침</a><a href="https://aulee.tistory.com">우리의 청약달력</a></nav></div>
<p class="az-foot-note">분석은 aulee가 직접 합니다. 청약 공고문과 국토교통부 실거래 자료를 하나하나 맞춰 보고, 비교 단지를 고른 이유와 계산 방법을 글마다 밝힙니다. 신청 전에는 반드시 입주자모집공고 원문을 확인하시기 바랍니다.</p></div>
<!-- /wp:html --></div>
<!-- /wp:group -->`;

const part = (slug) => `<!-- wp:template-part {"slug":"${slug}","theme":"${THEME}"} /-->`;
// 글: 카테고리 → 제목 → 글쓴이·올린 날·고친 날 → 본문(zip/ui.mjs 틀) → 태그. 대표 이미지는 화면에선 빼고(제목과 겹침) 검색·공유 미리보기용으로만 둔다. 댓글 없음
const single = `${part('header')}
<!-- wp:group {"tagName":"main","className":"az-main","layout":{"type":"default"}} -->
<main class="wp-block-group az-main"><!-- wp:group {"className":"az-head","layout":{"type":"default"}} -->
<div class="wp-block-group az-head"><!-- wp:post-terms {"term":"category","separator":" · ","className":"az-eyebrow"} /-->
<!-- wp:post-title {"level":1,"className":"az-title"} /-->
<!-- wp:group {"className":"az-meta","layout":{"type":"flex","flexWrap":"wrap"}} -->
<div class="wp-block-group az-meta"><!-- wp:post-author-name /-->
<!-- wp:post-date {"format":"Y.m.d"} /-->
<!-- wp:post-date {"format":"Y.m.d","displayType":"modified"} /--></div>
<!-- /wp:group --></div>
<!-- /wp:group -->
<!-- wp:post-content {"className":"az-content","layout":{"type":"default"}} /-->
<!-- wp:group {"className":"az-after","layout":{"type":"default"}} -->
<div class="wp-block-group az-after"><!-- wp:post-terms {"term":"post_tag","separator":"","className":"az-tags"} /--></div>
<!-- /wp:group --></main>
<!-- /wp:group -->
${part('footer')}`;

const page = `${part('header')}
<!-- wp:group {"tagName":"main","className":"az-main","layout":{"type":"default"}} -->
<main class="wp-block-group az-main"><!-- wp:group {"className":"az-head","layout":{"type":"default"}} -->
<div class="wp-block-group az-head"><!-- wp:post-title {"level":1,"className":"az-title"} /--></div>
<!-- /wp:group -->
<!-- wp:post-content {"className":"az-content","layout":{"type":"default"}} /--></main>
<!-- /wp:group -->
${part('footer')}`;

const archive = `${part('header')}
<!-- wp:group {"tagName":"main","className":"az-main","layout":{"type":"default"}} -->
<main class="wp-block-group az-main"><!-- wp:group {"className":"az-head","layout":{"type":"default"}} -->
<div class="wp-block-group az-head"><!-- wp:query-title {"type":"archive","showPrefix":false,"className":"az-title"} /-->
<!-- wp:term-description {"className":"az-note"} /--></div>
<!-- /wp:group -->
<!-- wp:group {"className":"az-content","layout":{"type":"default"}} -->
<div class="wp-block-group az-content"><!-- wp:query {"queryId":1,"query":{"perPage":20,"pages":0,"offset":0,"postType":"post","order":"desc","orderBy":"date","inherit":true},"className":"az-list"} -->
<div class="wp-block-query az-list"><!-- wp:post-template -->
<!-- wp:group {"className":"az-item","layout":{"type":"default"}} -->
<div class="wp-block-group az-item"><!-- wp:post-title {"level":2,"isLink":true} /-->
<!-- wp:post-excerpt {"excerptLength":70} /-->
<!-- wp:post-date {"format":"Y.m.d"} /--></div>
<!-- /wp:group -->
<!-- /wp:post-template -->
<!-- wp:query-pagination -->
<!-- wp:query-pagination-previous /-->
<!-- wp:query-pagination-numbers /-->
<!-- wp:query-pagination-next /-->
<!-- /wp:query-pagination -->
<!-- wp:query-no-results -->
<!-- wp:paragraph -->
<p>아직 글이 없습니다.</p>
<!-- /wp:paragraph -->
<!-- /wp:query-no-results --></div>
<!-- /wp:query --></div>
<!-- /wp:group --></main>
<!-- /wp:group -->
${part('footer')}`;

/* ---------- 새 화면 틀(스위치가 켜졌을 때만. 처음 올리기와 되돌리기는 zip/live.mjs) ---------- */
// 첫 화면 템플릿: 머리·바닥 파트를 쓰지 않는다(본문 zip/front.mjs가 자기 머리와 바닥을 갖고 있다). CSS는 이 템플릿 안 <style>이라 다른 페이지는 받지 않는다.
// <style>이 남는 근거: 2026-10-30~11-10 첫 화면 본문이 글 안 <style>을 달고 같은 길(REST + 애플리케이션 비밀번호)로 올라갔고(커밋 eb3d186 — 올린 뒤 원문 대조 통과), 지금 머리 파트의 <link>도 그대로 남아 있다(권한이 없는 계정이면 둘 다 지워진다)
const FRONT_CSS = join(ROOT, 'zip/front.css');
export const FRONT_TEMPLATE = existsSync(FRONT_CSS) ? `<!-- wp:html -->
${FONT}<style>${readFileSync(FRONT_CSS, 'utf8').replace(/\r/g, '').trim()}</style>
<!-- /wp:html -->
<!-- wp:group {"tagName":"main","className":"hp-main","layout":{"type":"default"}} -->
<main class="wp-block-group hp-main"><!-- wp:post-content {"className":"hp-content","layout":{"type":"default"}} /--></main>
<!-- /wp:group -->` : null;
// 안쪽 페이지 머리: 첫 화면과 같은 먹색 띠·흰 로고·노란 루비. 휴대폰에서는 로고 줄과 메뉴 줄로 나뉜다
export const FRONT_NAV = [['청약 일정', `${SITE}/#open`], ['청약 결과', `${SITE}/results/`], ['분석 글', `${SITE}/category/심층-분석/`], ['비교 기준', `${SITE}/method/`]];
export const frontHeader = `<!-- wp:html -->
${FONT}<style>
.az-bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:0 20px;padding:10px clamp(20px,4.6vw,72px);background:#17212b;color:#fff;font-size:16px;font-weight:400;line-height:1.6;letter-spacing:normal}
.az-bar a{color:#fff;text-decoration:none}
.az-bar a:hover{color:#fff}
.az-bar :focus-visible{outline:3px solid #ffd84d;outline-offset:3px}
.az-bar .az-logo{padding-top:6px;font-size:23px;line-height:1.3}
.az-bar .az-logo rt{font-size:10px;color:#ffd84d;padding:0}
.az-bar nav{display:flex;flex-wrap:wrap;gap:0 clamp(14px,2.4vw,34px)}
.az-bar nav a{display:inline-flex;align-items:center;min-height:44px}
.az-bar nav a:hover{text-decoration:underline;text-decoration-color:#ffd84d;text-decoration-thickness:3px!important;text-underline-offset:8px}
@media (max-width:640px){.az-bar{padding-block:6px 2px}.az-bar nav{width:100%;gap:0 20px;font-size:15px}}
</style>
<div class="az-bar">${LOGO}<nav aria-label="주 메뉴">${FRONT_NAV.map(([label, url]) => `<a href="${encodeURI(url)}">${label}</a>`).join('')}</nav></div>
<!-- /wp:html -->`;

// 전국 결과·지역 페이지 템플릿: 새 머리를 파트 대신 안에 넣는다(머리 파트를 바꾸는 때와 관계없이 늘 같은 화면). 제목 블록은 없다(본문에 h1이 있다). CSS는 이 템플릿을 쓰는 페이지만 받는다
const INNER_CSS = join(ROOT, 'zip/inner.css');
export const INNER_TEMPLATE = existsSync(INNER_CSS) ? `<!-- wp:group {"tagName":"header","layout":{"type":"default"}} -->
<header class="wp-block-group">${frontHeader}</header>
<!-- /wp:group -->
<!-- wp:html -->
<style>${readFileSync(INNER_CSS, 'utf8').replace(/\r/g, '').trim()}</style>
<!-- /wp:html -->
<!-- wp:group {"tagName":"main","className":"az-main","layout":{"type":"default"}} -->
<main class="wp-block-group az-main"><!-- wp:post-content {"className":"az-content","layout":{"type":"default"}} /--></main>
<!-- /wp:group -->
${part('footer')}` : null;
export const TITLES = { [FRONT_TPL]: '첫 화면', [INNER_TPL]: '안쪽 페이지' }; // 테마에 없어 처음엔 새로 만드는 템플릿

export const TEMPLATES = { single, page, archive, ...(FRONT_LIVE && FRONT_TEMPLATE ? { [FRONT_TPL]: FRONT_TEMPLATE } : {}), ...((RESULTS_NATIONWIDE || HUBS_LIVE.length) && INNER_TEMPLATE ? { [INNER_TPL]: INNER_TEMPLATE } : {}) }, PARTS = { header: FRONT_LIVE ? frontHeader : header, footer };

export async function purge() {
  const env = await readFile(join(ROOT, '.env'), 'utf8');
  const g = (k) => env.match(new RegExp(`^${k}=(.+)$`, 'm'))?.[1]?.trim();
  const r = await fetch(`${g('WP_URL').replace(/\/$/, '')}/wp-json/wp-super-cache/v1/cache`, { method: 'POST', headers: { Authorization: 'Basic ' + Buffer.from(`${g('WP_USER')}:${g('WP_APP_PASSWORD')}`).toString('base64'), 'Content-Type': 'application/json' }, body: JSON.stringify({ all: true }) });
  return r.ok;
}

if (process.argv[1]?.endsWith('site.mjs')) {
  const go = process.argv.includes('--go');
  if (process.argv.includes('--purge')) console.log('캐시 비우기', (await purge()) ? '✓' : '✗');
  else await apply(go);
}

async function apply(go) {
  const css = await readFile(join(ROOT, 'zip/site.css'), 'utf8');
  const todo = [];
  // 1) 글쓴이: 화면·작성자 주소·구조화 데이터에 로그인 아이디 대신 aulee
  const me = await wp('users/me?context=edit');
  if (Object.entries(AUTHOR).some(([k, v]) => me[k] !== v)) todo.push(['글쓴이', () => wp('users/me', { method: 'POST', body: AUTHOR }), async () => { const u = await wp('users/me?context=edit'); return Object.entries(AUTHOR).every(([k, v]) => u[k] === v); }]);
  // 2) 전역 스타일: 본문·제목 폭, 추가 CSS
  const [t] = await wp('themes?status=active&context=edit');
  const gsId = t._links['wp:user-global-styles'][0].href.match(/global-styles\/(\d+)/)[1];
  const gs = await wp(`global-styles/${gsId}?context=edit`);
  const settings = { ...gs.settings, layout: { contentSize: '720px', wideSize: '1040px' } };
  if (gs.styles?.css !== css || JSON.stringify(gs.settings?.layout) !== JSON.stringify(settings.layout)) todo.push(['전역 스타일', () => wp(`global-styles/${gsId}`, { method: 'POST', body: { styles: { ...gs.styles, css }, settings } }), async () => (await wp(`global-styles/${gsId}?context=edit`)).styles?.css === css]);
  // 3) 템플릿·파트
  for (const [kind, map] of [['templates', TEMPLATES], ['template-parts', PARTS]]) {
    for (const [slug, content] of Object.entries(map)) {
      const cur = await wp(`${kind}/${THEME}//${slug}?context=edit`).catch((e) => { if (TITLES[slug] && /HTTP 404/.test(e.message)) return null; throw e; });
      if (cur?.content?.raw?.trim() !== content.trim()) todo.push([`${kind === 'templates' ? '템플릿' : '파트'} ${slug}${!cur ? '(새로 만듦)' : cur.source === 'theme' ? '(테마 기본 → 사용자 수정)' : ''}`, () => (cur ? wp(`${kind}/${THEME}//${slug}`, { method: 'POST', body: { content } }) : wp(kind, { method: 'POST', body: { slug, title: TITLES[slug], content } })), async () => (await wp(`${kind}/${THEME}//${slug}?context=edit`)).content.raw.trim() === content.trim()]);
    }
  }
  if (!todo.length) console.log('바꿀 것 없음');
  for (const [what, run, check] of todo) {
    if (!go) { console.log('바꿀 것:', what); continue; }
    await run();
    console.log(`${(await check()) ? '✓' : '✗ 다시 불러온 값이 다름'} ${what}`);
  }
  if (go && todo.length) console.log('캐시 비우기', (await purge()) ? '✓' : '✗');
}
