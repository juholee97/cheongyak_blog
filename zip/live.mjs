// 새 첫 화면·전국 결과·지역 페이지를 한 번에 올리고 되돌리기(2026-12-24). 스위치는 zip/front.mjs의 FRONT_LIVE·RESULTS_NATIONWIDE·HUBS_LIVE
// node zip/live.mjs --plan    읽기만: --go가 바꿀 것과 크기, 막는 것
// node zip/live.mjs --draft   전국 결과(rebuild-test-results)와 지역 페이지(rebuild-test-<키>)를 비공개 초안과 시험용 템플릿으로 올리고 다시 불러와 대조. 공개된 페이지면 멈춘다
// node zip/live.mjs --go      스위치 셋이 모두 켜져 있을 때만 올린다
// node zip/live.mjs --back    마지막 저장본으로 되돌린다(여러 번 해도 같다). 그 뒤 스위치를 끄고 node zip/publish.mjs --go --pages
// node zip/live.mjs --check   만든 사이트로 점검: 쓰기가 어디서 끊겨도 --back이 처음 그대로 돌려놓는가(워드프레스를 부르지 않는다)
//
// --go 순서: 자료·그림·본문·템플릿을 모두 만들고 검사 → 바꿀 것의 지금 내용을 data/live_backup_<날짜시각>.json에 저장 → 쓰기(몇 초) → 다시 불러와 대조 → 캐시 비우기 한 번.
//   이 사이트는 글을 고쳐도 캐시가 저절로 비워지지 않아, 비우기 전까지 방문자는 예전 화면을 본다. 그래서 대조가 끝난 뒤에 비운다. 대조는 주소 뒤에 ?az=시각을 붙여 캐시를 비켜 본다.
//   쓰기 순서: 아직 아무도 안 쓰는 템플릿 → 지역 페이지 → 전국 결과 → 첫 화면 → 안쪽 머리. 본문과 틀(template 값)은 한 번의 저장으로 같이 바뀌므로 새 본문이 옛 틀에 들어가는 때가 없다.
// 되돌리기는 지우는 호출을 쓰지 않는다: 첫 화면·전국 결과는 틀까지 예전 값으로, 새로 공개한 지역 페이지는 임시글로. 새 템플릿은 쓰는 페이지 없이 남는다.
// 매일 07:00 실행(publish.mjs)과 겹치는 시각에는 --go·--back을 하지 않는다.
import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { ROOT } from '../tistory/common.mjs';
import { wp as realWp } from './wp.mjs';
import { FRONT_LIVE, RESULTS_NATIONWIDE, HUBS_LIVE, FRONT_TPL, INNER_TPL, FRONT_PAGE, block, published, hubSlugs, refreshOnce, produce, innerPage } from './front.mjs';
import { FRONT_TEMPLATE, INNER_TEMPLATE, TITLES, frontHeader, purge as realPurge } from './site.mjs';

const SITE = 'https://auleezip.com', TPL = 'templates/twentytwentyfive//', HEADER = 'template-parts/twentytwentyfive//header', BACK = 'node zip/live.mjs --back', TEST_TPL = 'az-inner-test';
const UA = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36' };
const kst = () => new Date(Date.now() + 9 * 36e5).toISOString(), kb = (s) => `${(Buffer.byteLength(s || '') / 1024).toFixed(1)}KB`, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// 답이 없는 요청에 매달리지 않는다. 쓰기가 실제로 됐는지 모르는 경우도 실패로 보고 --back이 모두 다시 쓴다
const within = (p, what, ms = 90e3) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error(`${what}: ${ms / 1000}초 동안 답이 없음`)), ms); })]).finally(() => clearTimeout(t)); };
export const realIo = { dir: join(ROOT, 'data'), log: (...a) => console.log(...a), purge: realPurge, wp: (path, opt) => within(realWp(path, opt), path.split('?')[0]), get: async (url) => { const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(60e3) }); return { status: r.status, text: await r.text() }; } };

/* ---------- 만들기 ---------- */
// 올릴 것 한 벌: { pages: [{ what, slug, title, content, excerpt, template }], templates, header, note }. 쓰는 순서대로 담는다
async function build(today, { hubs, upload }) {
  const site = await published(hubs), pages = [];
  for (const k of [...hubs, 'results']) { const o = await innerPage(k, today, site); pages.push({ what: k === 'results' ? '전국 결과' : `지역 ${k}`, slug: o.slug, title: o.title, content: o.html, excerpt: o.description, template: INNER_TPL }); }
  const f = await produce(today, { upload, site });
  pages.push({ what: '첫 화면', slug: FRONT_PAGE.slug, title: FRONT_PAGE.title, content: block(f.html), excerpt: FRONT_PAGE.description, template: FRONT_TPL });
  if (!FRONT_TEMPLATE || !INNER_TEMPLATE) throw new Error('zip/front.css나 zip/inner.css가 없음');
  return { pages, templates: [[INNER_TPL, INNER_TEMPLATE], [FRONT_TPL, FRONT_TEMPLATE]].map(([slug, content]) => ({ slug, title: TITLES[slug], content })), header: frontHeader, note: `자료 ${f.facts.at} · 첫 화면 그림 ${f.needs.length}장(있던 것 ${f.m.reused.length}, 새로 올림 ${f.m.uploaded.length}, 없음 ${f.m.missing.length}${f.m.missing.length ? `: ${f.m.missing.map((x) => x.file || x.no).join(', ')}` : ''})` };
}

/* ---------- 지금 내용 읽기 ---------- */
const orNull = (p) => p.catch((e) => { if (/HTTP 404/.test(e.message)) return null; throw e; });
const findPage = async (io, slug) => (await io.wp(`pages?slug=${encodeURIComponent(slug)}&status=publish,draft,private,future,pending&context=edit`))[0] || null;
const keepOf = (p) => ({ id: p.id, status: p.status, link: p.link, title: p.title.raw, content: p.content.raw, excerpt: p.excerpt.raw, template: p.template });
// 바꿀 것의 지금 내용과, 올리면 안 되는 까닭
async function snapshot(io, plan) {
  const stop = [], pages = await Promise.all(plan.pages.map(async (p) => { const old = await findPage(io, p.slug); return { what: p.what, slug: p.slug, old: old && keepOf(old) }; }));
  const [templates, header, set, theme] = await Promise.all([Promise.all(plan.templates.map(async (t) => ({ slug: t.slug, old: (await orNull(io.wp(`${TPL}${t.slug}?context=edit`)))?.content.raw ?? null }))), io.wp(`${HEADER}?context=edit`), io.wp('settings'), io.wp('themes?status=active&context=edit')]);
  const by = (slug) => pages.find((p) => p.slug === slug)?.old, home = by(FRONT_PAGE.slug), res = by('results');
  if (home?.status !== 'publish' || set.show_on_front !== 'page' || set.page_on_front !== home.id) stop.push(`첫 화면이 ${FRONT_PAGE.slug} 페이지가 아님`);
  if (res?.status !== 'publish') stop.push('공개된 /results/ 페이지가 없음');
  for (const p of pages) if (p.old?.status === 'publish' && [FRONT_TPL, INNER_TPL].includes(p.old.template)) stop.push(`${p.what} 페이지가 이미 새 틀을 씀 — 먼저 ${BACK}`);
  if (header.content.raw.trim() === plan.header.trim()) stop.push(`안쪽 머리가 이미 새것이라 저장본에 예전 머리가 남지 않음 — 되돌리다 멈춘 것이면 ${BACK}, 아니면 스위치를 끄고 node zip/site.mjs --go 먼저`);
  const ids = [...(res?.content || '').matchAll(/ id="(r-[^"]+)"/g)].map((m) => m[1]), next = plan.pages.find((p) => p.slug === 'results').content, lost = ids.filter((id) => !next.includes(` id="${id}"`)); // 다른 글이 가리키는 자리
  if (lost.length) stop.push(`전국 결과에서 없어지는 자리 ${lost.join(', ')}`);
  // 전역 스타일은 여기서 바꾸지 않는다. 새 화면은 지금 zip/site.css 위에서 확인했으므로 다르면 멈춘다
  const gs = await io.wp(`global-styles/${theme[0]._links['wp:user-global-styles'][0].href.match(/global-styles\/(\d+)/)[1]}?context=edit`);
  if (gs.styles?.css !== await readFile(join(ROOT, 'zip/site.css'), 'utf8')) stop.push('사이트의 전역 스타일이 zip/site.css와 다름 — 스위치를 끈 채 node zip/site.mjs --go 먼저');
  return { stop, ids, keep: { at: kst(), pages, templates, header: header.content.raw } };
}
function table(plan, { keep, ids }) {
  const out = plan.pages.map((p, i) => { const o = keep.pages[i].old; return `페이지 ${p.what} ${SITE}/${p.slug === FRONT_PAGE.slug ? '' : `${p.slug}/`} ${o ? `(${o.id}, ${o.status})` : '(새로 만듦)'}\n    본문 ${o ? kb(o.content) : '없음'} → ${kb(p.content)}, 틀 ${o?.template || '기본'} → ${p.template}\n    제목 ${o?.title === p.title ? '그대로' : `${o ? `「${o.title}」` : '없음'} → 「${p.title}」`}, 검색 설명 ${o?.excerpt ? `「${o.excerpt}」` : '없음'} → 「${p.excerpt}」${p.slug === 'results' ? `\n    다른 글이 가리키는 자리 ${ids.length}곳 모두 남음` : ''}`; });
  for (const [i, t] of plan.templates.entries()) out.push(`템플릿 ${t.slug} 「${t.title}」 ${keep.templates[i].old == null ? '새로 만듦' : `고침 ${kb(keep.templates[i].old)}`} → ${kb(t.content)}`);
  out.push(`안쪽 머리(파트 header, 첫 화면·결과·지역을 뺀 모든 글) ${kb(keep.header)} → ${kb(plan.header)}`);
  return out;
}

/* ---------- 대조 ---------- */
const plain = (s) => s.replace(/<(style|script)\b[\s\S]*?<\/\1>/g, '').replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, '').replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(d)).replace(/&#x([\da-f]+);/gi, (_, d) => String.fromCodePoint(parseInt(d, 16))).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/[‘’′]/g, "'").replace(/[“”″]/g, '"').replace(/[–—]/g, '-').replace(/…/g, '...').replace(/\s+/g, ''); // 워드프레스가 바꾸는 따옴표·줄표는 같은 글자로 본다
const COUNT = [['링크', /<a [^>]*href="/g], ['그림', /<img /g], ['표 줄', /<tr[ >]/g], ['표 칸', /<t[dh][ >]/g], ['고르는 단추', /type="radio"/g], ['그래프 칸', /<i[ >]/g], ['자리(id)', / id="/g]];
const diff = (sent, got) => [...COUNT.map(([k, re]) => [k, (sent.match(re) || []).length, (got.match(re) || []).length]).filter(([, a, b]) => a !== b).map(([k, a, b]) => `${k} ${a} → ${b}`), ...(plain(sent) === plain(got) ? [] : ['보이는 글자가 다름'])];
const attr = (h, re) => plain(h.match(re)?.[1] ?? '');
// 저장된 값(REST). want에 있는 항목만 본다. shown이면 워드프레스가 그린 본문까지
async function checkPage(io, id, want, shown = true) {
  const p = await io.wp(`pages/${id}?context=edit`), bad = [];
  for (const k of ['title', 'content', 'excerpt']) if (k in want && p[k].raw !== want[k]) bad.push(`${k}가 보낸 것과 다름`);
  for (const k of ['status', 'template']) if (k in want && p[k] !== want[k]) bad.push(`${k} ${p[k] || '없음'}`);
  if (want.slug && decodeURIComponent(p.slug) !== want.slug) bad.push(`주소 ${decodeURIComponent(p.slug)}`);
  if (shown && 'content' in want) bad.push(...diff(want.content, p.content.rendered));
  return { p, bad };
}
// 방문자가 받는 화면. fresh면 캐시를 비켜서
async function checkShown(io, link, p, template, fresh) {
  const { status, text } = await io.get(fresh ? `${link}?az=${Date.now()}` : link), a = text.indexOf('<main'), b = text.lastIndexOf('</main>'), bad = [], seo = [];
  if (status !== 200) return { bad: [`HTTP ${status}`], seo };
  bad.push(...(a < 0 ? ['<main>이 없음'] : diff(p.content, text.slice(text.indexOf('>', a) + 1, b))));
  if ((text.match(/<h1[ >]/g) || []).length !== 1) bad.push(`h1 ${(text.match(/<h1[ >]/g) || []).length}개`);
  if (!text.includes(template.content.match(/<style>[\s\S]*?<\/style>/g).at(-1).slice(0, 400))) bad.push('템플릿의 <style>이 없음');
  if (!attr(text, /<title>([^<]*)/).startsWith(plain(p.title))) seo.push(`<title> 「${text.match(/<title>([^<]*)/)?.[1]}」`);
  if (attr(text, /<meta name="description" content="([^"]*)"/) !== plain(p.excerpt)) seo.push(`meta description 「${text.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? '없음'}」`);
  return { bad, seo };
}

/* ---------- 올리기 ---------- */
const save = (io, path, body) => io.wp(path, { method: 'POST', body });
const putTemplate = (io, t, exists) => (exists ? save(io, `${TPL}${t.slug}`, { content: t.content }) : save(io, 'templates', t));
const fail = (what, bad) => { if (bad.length) throw new Error(`${what}: ${bad.join(' / ')}`); };
export async function go(io, plan) {
  const snap = await snapshot(io, plan);
  if (snap.stop.length) { io.log(`올리지 않음(바꾼 것 없음):\n  ${snap.stop.join('\n  ')}`); return false; }
  const file = join(io.dir, `live_backup_${kst().replace(/\D/g, '').slice(0, 17)}.json`), links = [];
  await writeFile(file, JSON.stringify(snap.keep, null, 1), { flag: 'wx' });
  if (JSON.stringify(JSON.parse(await readFile(file, 'utf8'))) !== JSON.stringify(snap.keep)) throw new Error('저장본을 다시 읽은 값이 다름');
  io.log(`지금 내용 저장: ${file}`);
  let step = '';
  try {
    const t0 = Date.now(), ids = [];
    for (const [i, t] of plan.templates.entries()) { step = `템플릿 ${t.slug}`; if (snap.keep.templates[i].old?.trim() !== t.content.trim()) await putTemplate(io, t, snap.keep.templates[i].old != null); }
    for (const t of plan.templates) { step = `템플릿 ${t.slug} 확인`; if ((await io.wp(`${TPL}${t.slug}?context=edit`)).content.raw.trim() !== t.content.trim()) throw new Error('저장된 내용이 보낸 것과 다름'); }
    for (const [i, p] of plan.pages.entries()) { step = `페이지 ${p.what}`; const { old } = snap.keep.pages[i], { what, ...body } = p; ids.push((await save(io, old ? `pages/${old.id}` : 'pages', { ...body, status: 'publish' })).id); }
    step = '안쪽 머리'; await save(io, HEADER, { content: plan.header });
    io.log(`쓰기 끝 ${((Date.now() - t0) / 1000).toFixed(1)}초. 방문자는 아직 예전 화면(캐시)을 본다`);
    for (const [i, p] of plan.pages.entries()) {
      step = `${p.what} 대조`; const { what, ...want } = p, { p: got, bad } = await checkPage(io, ids[i], { ...want, status: 'publish' }); fail('저장된 값', bad);
      const s = await checkShown(io, got.link, p, plan.templates.find((t) => t.slug === p.template), true); fail('화면', s.bad);
      links.push([p, got.link]); io.log(`✓ ${p.what} ${decodeURI(got.link)}${s.seo.length ? ` · 확인할 것: ${s.seo.join(', ')}` : ' · 제목·설명 맞음'}`);
    }
    step = '안쪽 머리 대조'; if ((await io.wp(`${HEADER}?context=edit`)).content.raw.trim() !== plan.header.trim()) throw new Error('저장된 내용이 보낸 것과 다름');
    const other = await io.get(`${SITE}/method/?az=${Date.now()}`); if (other.status !== 200 || !other.text.includes('class="az-bar"')) throw new Error(`/method/에 새 머리가 없음(HTTP ${other.status})`);
    io.log('✓ 안쪽 머리');
    step = '캐시 비우기'; if (!await io.purge()) throw new Error('캐시를 비우지 못함');
    io.log('✓ 캐시 비우기');
  } catch (e) { io.log(`✗ ${step}에서 멈춤: ${e.message}\n되돌리기: ${BACK}`); return false; }
  // 비운 뒤 주소 그대로. 여기서 어긋나는 것은 캐시 문제라 되돌리지 않고 알리기만 한다
  for (const [p, link] of links) { let r; for (let i = 0; i < 3; i++) { r = await checkShown(io, link, p, plan.templates.find((t) => t.slug === p.template), false).catch((e) => ({ bad: [e.message] })); if (!r.bad.length) break; await sleep(io.wait ?? 3000); } if (r.bad.length) io.log(`주의: ${decodeURI(link)}에 아직 새 화면이 안 보임(${r.bad.join(' / ')}) — node zip/site.mjs --purge`); }
  io.log(`올리기 끝. 되돌리려면: ${BACK}`);
  return true;
}

/* ---------- 되돌리기 ---------- */
export async function back(io) {
  const f = (await readdir(io.dir)).filter((x) => /^live_backup_\d{17}\.json$/.test(x)).sort().at(-1);
  if (!f) { io.log('저장본(data/live_backup_*.json)이 없음'); return false; }
  const b = JSON.parse(await readFile(join(io.dir, f), 'utf8')), bad = [], links = [];
  io.log(`저장본 ${f}(${b.at.slice(0, 16).replace('T', ' ')})으로 되돌림`);
  // 하나가 실패해도 나머지는 되돌린다. 첫 화면부터
  const run = async (what, job) => { try { await job(); io.log(`✓ ${what}`); } catch (e) { bad.push(what); io.log(`✗ ${what}: ${e.message}`); } };
  for (const { what, slug, old } of [...b.pages].reverse()) await run(`페이지 ${what}${old?.status === 'publish' ? '' : ' → 임시글'}`, async () => {
    const now = old ? { id: old.id } : await findPage(io, slug);
    if (!now) return; // 만들기 전에 멈춘 것
    // 전에 공개돼 있던 페이지는 내용·틀·상태를 모두 예전 값으로. 처음 공개한 페이지는 임시글로(전에 초안이 있었으면 그 내용까지)
    const want = old ? { title: old.title, content: old.content, excerpt: old.excerpt, template: old.template, status: old.status } : { status: 'draft' };
    await save(io, `pages/${now.id}`, want);
    const { p, bad: no } = await checkPage(io, now.id, want, false); fail('다시 불러온 값', no);
    if (want.status === 'publish') links.push(p.link);
  });
  await run('안쪽 머리', async () => { await save(io, HEADER, { content: b.header }); if ((await io.wp(`${HEADER}?context=edit`)).content.raw.trim() !== b.header.trim()) throw new Error('다시 불러온 값이 다름'); });
  await run('캐시 비우기', async () => { if (!await io.purge()) throw new Error('비우지 못함 — node zip/site.mjs --purge'); });
  for (const l of links) await run(`화면 ${decodeURI(l)}`, async () => { const { status, text } = await io.get(`${l}?az=${Date.now()}`); if (status !== 200 || /class="az-inn|class="hp"/.test(text)) throw new Error(`HTTP ${status}, 새 화면이 남아 있음`); });
  io.log(bad.length ? `되돌리지 못한 것 ${bad.length}: ${bad.join(', ')} — 같은 명령을 다시` : '되돌리기 끝. 이어서 zip/front.mjs의 스위치를 끄고(FRONT_LIVE·RESULTS_NATIONWIDE false, HUBS_LIVE []) node zip/publish.mjs --go --pages');
  return !bad.length;
}

/* ---------- 비공개 초안 ---------- */
async function draft(io, today) {
  const site = await published(), keys = Object.keys(await hubSlugs()), all = ['results', ...keys], made = [];
  for (const k of all) { const o = await innerPage(k, today, site), slug = `rebuild-test-${k}`, old = await findPage(io, slug); if (old && !['draft', 'private'].includes(old.status)) throw new Error(`${slug} 페이지가 ${old.status} 상태 — 임시 페이지에만 쓴다`); made.push({ old, want: { slug, title: `(시험) ${o.title}`, content: o.html, excerpt: o.description, template: TEST_TPL, status: old?.status || 'draft' } }); }
  const t = { slug: TEST_TPL, title: '안쪽 페이지 시험', content: INNER_TEMPLATE };
  await putTemplate(io, t, !!await orNull(io.wp(`${TPL}${TEST_TPL}?context=edit`)));
  let ok = (await io.wp(`${TPL}${TEST_TPL}?context=edit`)).content.raw.trim() === INNER_TEMPLATE.trim();
  io.log(`${ok ? '✓' : '✗ 보낸 것과 다름'} 템플릿 ${TEST_TPL} ${kb(INNER_TEMPLATE)}`);
  for (const { old, want } of made) { const { id } = await save(io, old ? `pages/${old.id}` : 'pages', want), { bad } = await checkPage(io, id, want); if (bad.length) ok = false; io.log(`${bad.length ? `✗ ${bad.join(' / ')}` : `✓ 대조 통과(${COUNT.map(([k, re]) => `${k} ${(want.content.match(re) || []).length}`).join(', ')})`} ${want.title} ${kb(want.content)}\n    관리자로 로그인한 브라우저에서: ${SITE}/?page_id=${id}&preview=true`); }
  return ok;
}

/* ---------- 점검 ---------- */
// 만든 워드프레스: 쓰기를 세고, 정한 번째 쓰기에서 끊는다(before면 저장되기 전에, 아니면 저장된 뒤에)
async function fakeSite({ css, results }) {
  const { mkdtemp } = await import('node:fs/promises'), { tmpdir } = await import('node:os'), st = { pages: [], tpl: {}, header: '<p>옛 머리</p>', writes: 0, purged: 0, failAt: 0, before: true, spoil: null };
  const page = (id, slug, status, title, content, template = '') => st.pages.push({ id, slug, status, title, content, excerpt: '', template });
  page(146, FRONT_PAGE.slug, 'publish', FRONT_PAGE.title, '<p>옛 첫 화면</p>'); page(1817, 'results', 'publish', '청약 결과 모음', results); page(2, 'method', 'publish', '비교 기준', '<p>기준</p>');
  const raw = (x) => ({ raw: x, rendered: x.replace(/<!--[\s\S]*?-->/g, '') }), link = (p) => (p.id === 146 ? `${SITE}/` : `${SITE}/${encodeURIComponent(p.slug).toLowerCase()}/`), view = (p) => ({ ...p, slug: encodeURIComponent(p.slug).toLowerCase(), link: link(p), title: raw(p.title), content: raw(st.spoil === p.slug ? p.content.replace('</td>', '') : p.content), excerpt: raw(p.excerpt) });
  const wp = async (path, { method = 'GET', body } = {}) => {
    const miss = () => { throw new Error(`워드프레스 ${method} ${path} HTTP 404`); };
    if (method === 'DELETE') throw new Error('지우는 호출');
    if (method === 'POST') { st.writes++; if (st.failAt === st.writes && st.before) throw new Error('HTTP 502'); }
    const after = (v) => { if (method === 'POST' && st.failAt === st.writes) throw new Error('HTTP 504'); return v; };
    let m;
    if (path === 'settings') return { show_on_front: 'page', page_on_front: 146 };
    if (path.startsWith('themes?')) return [{ _links: { 'wp:user-global-styles': [{ href: 'x/global-styles/9' }] } }];
    if (path.startsWith('global-styles/9')) return { styles: { css } };
    if (path.startsWith(HEADER)) { if (method === 'POST') st.header = body.content; return after({ content: raw(st.header) }); }
    if (path === 'templates') { st.tpl[body.slug] = body.content; return after({}); }
    if (path.startsWith(TPL)) { const s = path.slice(TPL.length).split('?')[0]; if (!(s in st.tpl)) miss(); if (method === 'POST') st.tpl[s] = body.content; return after({ content: raw(st.tpl[s]) }); }
    if ((m = path.match(/^pages\?slug=([^&]+)/))) return st.pages.filter((p) => p.slug === decodeURIComponent(m[1])).map(view);
    if (path === 'pages') { const p = { id: 3000 + st.pages.length, excerpt: '', template: '', ...body }; st.pages.push(p); return after(view(p)); }
    if ((m = path.match(/^pages\/(\d+)/))) { const p = st.pages.find((x) => x.id === +m[1]) || miss(); if (method === 'POST') { if (body.template && !(body.template in st.tpl)) throw new Error('HTTP 400 없는 템플릿'); Object.assign(p, body); } return after(view(p)); }
    return miss();
  };
  const get = async (url) => { const p = st.pages.find((x) => x.status === 'publish' && link(x) === url.split('?')[0]); return p ? { status: 200, text: `<title>${p.title} - 우리의 집</title><meta name="description" content="${p.excerpt}"/>${p.template ? st.tpl[p.template].split('<main')[0] : st.header}<main class="m">${view(p).content.rendered}</main>` } : { status: 404, text: '' }; };
  const dir = await mkdtemp(join(tmpdir(), 'live-')), lines = [];
  return { st, lines, io: { wp, get, dir, wait: 0, log: (x) => lines.push(x), purge: async () => { st.purged++; return st.purged !== st.purgeFail; } } };
}
async function selfCheck() {
  const assert = (await import('node:assert/strict')).default, { rm } = await import('node:fs/promises'), css = await readFile(join(ROOT, 'zip/site.css'), 'utf8');
  const results = '<h2 id="r-1">가</h2><h2 id="r-2">나</h2>', body = (cls, x = '') => `<!-- wp:html -->\n<div class="${cls}"><h1>제목</h1><table><tr><td>1 &amp; 2</td><td>3</td></tr></table>${x}</div>\n<!-- /wp:html -->`;
  const plan = { pages: [{ what: '지역 a', slug: '가-청약', title: '가 청약', content: body('az-inn az-hub'), excerpt: '가 설명', template: INNER_TPL }, { what: '전국 결과', slug: 'results', title: '새 결과', content: body('az-inn', results), excerpt: '결과 설명', template: INNER_TPL }, { what: '첫 화면', slug: FRONT_PAGE.slug, title: FRONT_PAGE.title, content: body('hp'), excerpt: '첫 설명', template: FRONT_TPL }], templates: [{ slug: INNER_TPL, title: '안', content: '<style>.i{}</style><main>' }, { slug: FRONT_TPL, title: '첫', content: '<style>.f{}</style><main>' }], header: '<div class="az-bar"></div>' };
  const state = (st) => JSON.stringify([st.pages, st.header]), dirs = [];
  const start = async () => { const f = await fakeSite({ css, results }); dirs.push(f.io.dir); return f; };
  try {
    // 잘 되는 길: 쓰기 여섯 번, 캐시 한 번. 되돌리면 처음 그대로(새 지역 페이지만 임시글로 남는다)
    const a = await start(), was = state(a.st);
    assert.ok(await go(a.io, plan), a.lines.join('\n')); assert.deepEqual([a.st.writes, a.st.purged], [6, 1]); assert.ok(!a.lines.some((l) => /확인할 것|주의/.test(l)), a.lines.join('\n'));
    assert.deepEqual(a.st.pages.map((p) => [p.slug, p.status, p.template]), [[FRONT_PAGE.slug, 'publish', FRONT_TPL], ['results', 'publish', INNER_TPL], ['method', 'publish', ''], ['가-청약', 'publish', INNER_TPL]]);
    assert.equal(await go(a.io, plan), false); assert.equal(a.st.writes, 6); // 이미 올라가 있으면 저장본을 새 화면으로 덮지 않게 멈춘다
    const same = (st, first) => { const extra = st.pages.filter((p) => p.slug === '가-청약'); assert.ok(extra.every((p) => p.status === 'draft')); assert.equal(state({ ...st, pages: st.pages.filter((p) => p.slug !== '가-청약') }), first); };
    for (let i = 0; i < 2; i++) { assert.ok(await back(a.io), a.lines.join('\n')); same(a.st, was); }
    a.st.writes = 0; assert.ok(await go(a.io, plan)); assert.ok(await back(a.io)); same(a.st, was); // 다시 올리고 다시 되돌리기(초안이 남아 있는 상태)
    // 쓰기 여섯 번 가운데 어디서 끊겨도(저장 전·저장 뒤) 거기서 멈추고, 캐시를 비우지 않고, 되돌리는 명령을 알려 주고, --back이 처음으로
    for (let k = 1; k <= 6; k++) for (const before of [true, false]) {
      const f = await start(), first = state(f.st); Object.assign(f.st, { failAt: k, before });
      assert.equal(await go(f.io, plan), false); assert.deepEqual([f.st.writes, f.st.purged], [k, 0]); assert.ok(f.lines.at(-1).includes(BACK));
      f.st.failAt = 0; assert.ok(await back(f.io), f.lines.join('\n')); same(f.st, first);
    }
    // 저장은 됐는데 칸이 사라진 화면이면 캐시를 비우기 전에 멈춘다. 캐시 비우기가 실패해도 알려 준다
    const s = await start(); s.st.spoil = 'results'; assert.equal(await go(s.io, plan), false); assert.ok(s.st.purged === 0 && s.lines.at(-1).includes('전국 결과 대조'), s.lines.at(-1));
    const c = await start(); c.st.purgeFail = 1; assert.equal(await go(c.io, plan), false); assert.ok(c.lines.at(-1).includes('캐시'));
    // 되돌리다 하나가 실패하면 나머지는 되돌리고 실패로 끝난다. 다시 하면 끝난다
    const d = await start(), d0 = state(d.st); await go(d.io, plan); Object.assign(d.st, { writes: 0, failAt: 1, before: true }); assert.equal(await back(d.io), false); assert.equal(d.st.pages[1].template, ''); d.st.failAt = 0; assert.ok(await back(d.io)); same(d.st, d0);
    // 올리면 안 되는 경우에는 하나도 쓰지 않는다: 가리키는 자리가 없어짐, 안쪽 머리가 이미 새것, 전역 스타일이 다름
    const lost = await start(); assert.equal(await go(lost.io, { ...plan, pages: plan.pages.map((p) => (p.slug === 'results' ? { ...p, content: p.content.replace('id="r-2"', '') } : p)) }), false); assert.ok(lost.st.writes === 0 && lost.lines[0].includes('r-2'));
    const top = await start(); top.st.header = plan.header; assert.equal(await go(top.io, plan), false); assert.ok(top.st.writes === 0 && top.lines[0].includes('안쪽 머리가 이미'));
    const old = await fakeSite({ css: `${css} `, results }); dirs.push(old.io.dir); assert.equal(await go(old.io, plan), false); assert.equal(old.st.writes, 0);
    assert.equal(diff('<p>가 - 나 "다"</p>', '<p>가 &#8211; 나 &#8220;다&#8221;</p>').length, 0); assert.equal(diff('<tr><td>1<tr><td>2', '<tr><td>1').length, 3);
    console.log('live 점검 통과: 올리기·되돌리기, 쓰기 6번을 저장 전·후로 끊은 12경우, 칸이 사라진 화면, 캐시 실패, 되돌리기 중 실패, 막아야 할 경우 4가지');
  } finally { for (const d of dirs) await rm(d, { recursive: true, force: true }); }
}

/* ---------- 명령 ---------- */
export async function run(mode, io = realIo, today = kst().slice(0, 10)) {
  const off = [...(FRONT_LIVE ? [] : ['FRONT_LIVE']), ...(RESULTS_NATIONWIDE ? [] : ['RESULTS_NATIONWIDE']), ...(HUBS_LIVE.length ? [] : ['HUBS_LIVE'])];
  if (mode === '--back') return back(io);
  if (mode === '--draft') return draft(io, today);
  if (mode === '--plan') {
    const plan = await build(today, { hubs: HUBS_LIVE.length ? HUBS_LIVE : Object.keys(await hubSlugs()), upload: false }), snap = await snapshot(io, plan);
    io.log(`읽기만 했습니다. --go가 바꿀 것(쓰는 순서):\n${table(plan, snap).map((l) => `  ${l}`).join('\n')}\n  ${plan.note}\n  마지막에 캐시 비우기 한 번. 지우는 것·설정 바꾸는 것 없음`);
    if (off.length) io.log(`스위치 꺼짐: ${off.join(', ')} — 켜기 전에는 --go가 멈춘다. 꺼진 채 만든 크기라 켠 뒤와 조금 다를 수 있다`);
    io.log(snap.stop.length ? `막는 것:\n  ${snap.stop.join('\n  ')}` : '막는 것 없음');
    return true;
  }
  if (off.length) { io.log(`스위치가 꺼져 있어 올리지 않음: ${off.join(', ')}(zip/front.mjs)`); return false; }
  await mkdir(io.dir, { recursive: true });
  let plan; try { await refreshOnce(today); plan = await build(today, { hubs: HUBS_LIVE, upload: true }); } catch (e) { io.log(`만들지 못해 멈춤(화면은 바꾼 것 없음): ${e.message.split('\n')[0]}`); return false; }
  io.log(plan.note);
  return go(io, plan);
}
async function main() {
  const a = process.argv.slice(2), mode = a.find((x) => ['--plan', '--draft', '--go', '--back', '--check'].includes(x));
  if (!mode || a.length > 1) { console.log('node zip/live.mjs --plan | --draft | --go | --back | --check'); process.exitCode = a.length ? 1 : 0; return; }
  if (mode === '--check') return selfCheck();
  if (!await run(mode)) process.exitCode = 1;
}
if (process.argv[1]?.endsWith('live.mjs')) main().catch((e) => { console.error(`멈춤: ${e.message}`); process.exitCode = 1; });
