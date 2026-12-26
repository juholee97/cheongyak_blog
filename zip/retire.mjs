// 지역 페이지로 합치기(2026-12-24): 공고별 옛 글을 지역 페이지로 301 넘기고 임시글로 돌린다. 지우지 않고, 지역 하나씩, 되돌릴 수 있다.
// 어느 글을 어디로: zip/retire_map.json(사람이 확인한 표). 한 일: data/zip_retired.json(이 도구만 쓴다. 매일 07:00 실행이 읽어 합친 글을 다시 공개하지 않는다)
// node zip/retire.mjs [--region siheung]              계획만(읽기만): 지역별 편수, 지역을 주면 글마다 막히는 이유까지
// node zip/retire.mjs --region siheung --go           원본 저장(data/retired/<키>.json) → 넘김 만들고 실제 주소로 확인 → 임시글 → 다시 확인. 안 되면 그 글은 원래대로
// node zip/retire.mjs --region siheung --undo         다시 공개하고 넘김을 지운 뒤 원본과 대조
// node zip/retire.mjs [--region …] --verify           합친 글마다 옛 주소 301 → 지역 페이지 200인지 확인(쓰기 없음)
// node zip/retire.mjs --summary                       읽는 표 preview/rebuild_20261224/retire_summary.md 다시 쓰기
// node zip/retire.mjs --check                         네트워크 없는 자체 점검(가짜 워드프레스로 합치기·되돌리기)
//   --only 키,키  그 글만
// 넘김은 Rank Math 「Redirections」 모듈이 한다(주인이 켜야 한다. 이 도구는 설정을 바꾸지 않는다). 성공은 API 응답이 아니라 실제 주소로만 판정한다.
import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { ROOT } from '../tistory/common.mjs';
import { robotsOf } from './noindex.mjs';

const SITE = 'https://auleezip.com', GAP = 700, STOP = 3, PAUSE = [650, 830]; // PAUSE: 매일 07:00 실행과 겹치지 않게 --go·--undo를 막는 시각(시분)
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36'; // 방화벽이 기본 UA를 막는다
// 모듈이 켜졌는지: 넘김 만드는 주소에 OPTIONS로 물으면(쓰기 없음) 워드프레스가 권한 함수를 돌려 Allow에 POST를 적는데, Rank Math는 그 함수에서 모듈부터 본다.
// 그림 주소가 물음표 뒤를 붙여 넘기는지로 보던 방법은 틀렸다(2026-12-25: 그 판정은 모듈을 불러오기 전에 이뤄져 켜져 있어도 늘 꺼짐으로 보인다)
// 워드프레스가 옛 주소를 넘겨 주는 글(색인 시험 글이라 합치지 않는다). Rank Math 「Auto Post Redirect」를 켜면 이 기능이 꺼져 여기서 걸린다
const CANARY = `${SITE}/deep-2026000527/`;

const dec = (u) => { try { return decodeURIComponent(u); } catch { return String(u); } };
const same = (a, b) => dec(a || '') === dec(b || '');
const slugOf = (path) => path.replace(/^\/|\/$/g, '');
const flat = (s) => s.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&(?:nbsp|#8211|#8212);/g, '').replace(/[\s\-–—·]/g, '');
// 지역 페이지 본문(머리·메뉴·꼬리 빼고)에 단지 이름이 모두 있나
export const hubBody = (html) => { const i = html.search(/class="[^"]*\baz-hub\b/); return i < 0 ? '' : html.slice(i).split(/<footer\b/i)[0]; };
export const missing = (body, words) => { const t = flat(body); return words.filter((w) => !t.includes(flat(w))); };
export const pickRegion = (map, s) => Object.keys(map.regions).find((k) => k === s || map.regions[k].name === s) || null;
// 접수가 아직 안 끝난 글은 표에 retire로 있어도 합치지 않는다
export const rowsOf = (map, region, today, only) => map.posts.filter((p) => p.act === 'retire' && (!region || p.region === region) && (!only || only.includes(p.key))).map((p) => ({ ...p, open: !p.end || p.end >= today }));

// 바깥과 만나는 곳(--check는 가짜로 바꿔 끼운다)
const real = {
  root: ROOT,
  now: () => new Date(Date.now() + 9 * 3600e3),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  say: (s) => console.log(s),
  wp: async (...a) => (await import('./wp.mjs')).wp(...a),
  purge: async () => (await import('./site.mjs')).purge(),
  groups: async (region) => Object.values((await (await import('./hub.mjs')).open(region)).cx.G).flat().map((x) => x.no), // 식으로 적은 묶음은 지역 페이지를 만드는 코드로 계산한다
  allow: async () => {
    const { env } = await import('./wp.mjs'), [url, user, pass] = [await env('WP_URL'), await env('WP_USER'), await env('WP_APP_PASSWORD')];
    if (!url?.startsWith('https://') || !user || !pass) throw new Error('.env에 WP_URL(https)·WP_USER·WP_APP_PASSWORD 필요');
    const r = await fetch(`${url.replace(/\/$/, '')}/wp-json/rankmath/v1/updateRedirection`, { method: 'OPTIONS', headers: { Authorization: 'Basic ' + Buffer.from(`${user}:${pass}`).toString('base64') }, signal: AbortSignal.timeout(20e3) });
    if (r.status !== 200) throw new Error(`HTTP ${r.status}`);
    return r.headers.get('allow') || '';
  },
  // 실제 주소를 넘김을 따라가지 않고 연다
  get: async (url) => {
    const r = await fetch(url, { redirect: 'manual', headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20e3) });
    return { status: r.status, location: r.headers.get('location'), by: r.headers.get('x-redirect-by'), html: r.status === 200 ? await r.text() : '' };
  },
};

export function tool(io) {
  const at = (f) => join(io.root, f), day = () => io.now().toISOString().slice(0, 10), stamp = () => io.now().toISOString().slice(0, 16).replace('T', ' ');
  const json = async (f, d) => { const t = await readFile(at(f), 'utf8').catch(() => null); return t == null ? d : JSON.parse(t); };
  const save = async (f, v) => { await writeFile(at(`${f}.tmp`), JSON.stringify(v, null, 1)); await rename(at(`${f}.tmp`), at(f)); }; // 쓰다 끊겨도 장부가 깨지지 않게
  const BOOK = 'data/zip_retired.json', keepFile = (key) => `data/retired/${key}.json`;
  const loadMap = () => json('zip/retire_map.json');
  const get = async (u) => io.get(u).catch((e) => ({ status: 0, location: null, html: '', err: e.message }));
  const lands = (v, to) => v.status === 301 && same(v.location, to);
  const saw = (v) => v.err || `${v.status}${v.location ? ` → ${dec(v.location)}` : ''}`;
  const purge = async () => { if (!(await io.purge().catch(() => false))) throw new Error('캐시 비우기 실패'); await io.sleep(GAP); };
  const redirect = (body) => io.wp('../../rankmath/v1/updateRedirection', { method: 'POST', body: { objectType: 'post', ...body } });

  // 사이트 준비 상태: 넘김 모듈, 옛 주소 넘김
  async function site() {
    const a = await io.allow().then((v) => ({ on: /\bPOST\b/.test(v) }), (e) => ({ err: e.message })), c = await get(CANARY);
    return { module: a.err ? 'unknown' : a.on ? 'on' : 'off', oldSlug: c.status === 301 && !same(c.location, SITE) && !same(c.location, `${SITE}/`), saw: { allow: a.err, canary: saw(c) } };
  }
  // 지역 페이지가 받을 준비가 됐나 → { to, stop: [지역 전체를 막는 이유], bad: { 키: [이유] }, note: [알림] }
  async function hub(map, region, rows) {
    const R = map.regions[region], stop = [], note = [], bad = {}, add = (k, t) => (bad[k] ||= []).push(t);
    if (!R.page) return { to: null, stop: [`지역 페이지 주소가 정해지지 않음(zip/retire_map.json regions.${region}.page)`], bad, note };
    if (!/[가-힣]/.test(dec(R.page))) note.push('주소에 한글이 없음: 티스토리 달력(skin/images/todo.js wpLink)과 주간 글(posts/weekly.mjs)은 apt-·deep-·한글 주소만 알아봐서 이 지역 단지의 버튼이 사라진다');
    const slug = slugOf(dec(R.page)), found = await io.wp(`pages?slug=${encodeURIComponent(slug)}&status=publish,draft,private,future&context=edit&_fields=id,slug,status,link`).catch((e) => { stop.push(e.message); return []; });
    const page = found.find((x) => same(x.slug, slug));
    if (!page) return { to: null, stop: [...stop, `워드프레스에 페이지 ${dec(R.page)} 없음`], bad, note };
    if (page.status !== 'publish') return { to: null, stop: [`페이지 ${dec(R.page)}가 공개 전(${page.status})`], bad, note };
    const v = await get(page.link), body = hubBody(v.html);
    if (v.status !== 200) stop.push(`페이지가 200이 아님: ${saw(v)}`);
    else if (!body) stop.push('페이지에 지역 본문(az-hub)이 없음');
    else {
      if (robotsOf(v.html) === 'noindex') stop.push('페이지가 검색 제외(noindex)');
      const h = await json(`zip/hubs/${region}.json`), sets = Object.values(h?.groups || {});
      // 다루는 공고: 묶음에 든 것과 글의 식이 직접 부르는 번호 r('…')(예: 표에는 없고 문장에만 나오는 무순위). 청년안심주택 페이지는 공고 번호가 아니라 단지로 묶어서 이름만 본다
      const made = sets.some((g) => typeof g === 'string') ? await io.groups(region).catch((e) => { stop.push(`지역 페이지 묶음을 계산하지 못함: ${e.message}`); return []; }) : [];
      const covers = h && !h.youth && new Set([...sets.filter(Array.isArray).flat(), ...made, ...[...JSON.stringify(h).matchAll(/\br\('(\d+)'\)/g)].map((m) => m[1])]);
      for (const p of rows) {
        const no = missing(body, p.mention);
        if (no.length) add(p.key, `지역 페이지에 이름이 없음: ${no.join(', ')}`);
        const out = covers && p.nos.filter((n) => !covers.has(n));
        if (out?.length) add(p.key, `지역 페이지 자료(zip/hubs/${region}.json groups)에 없는 공고: ${out.join(', ')}`);
        if ([p.path, ...(p.oldPaths || [])].some((x) => dec(body).includes(`href="${SITE}${x}`))) add(p.key, '지역 페이지가 이 글로 링크함(자기에게 돌아오는 링크가 된다)');
      }
    }
    return { to: page.link, stop, bad, note };
  }
  async function plan(region, only) {
    const map = await loadMap(), book = await json(BOOK, {}), all = rowsOf(map, region, day(), only), rows = all.filter((p) => !book[p.key]), todo = rows.filter((p) => !p.open);
    return { map, book, all, rows, todo, open: rows.filter((p) => p.open), h: await hub(map, region, todo), s: await site() };
  }
  const list = (key, why) => why.map((t) => `    ✗ ${key}: ${t}`).join('\n');
  function show(region, { map, book, all, todo, open, h, s }) {
    io.say(`${map.regions[region].name}: 합칠 글 ${todo.length}편${all.length - todo.length - open.length ? ` · 이미 합침 ${all.filter((p) => book[p.key]).length}편` : ''}${open.length ? ` · 접수가 안 끝나 그대로 ${open.length}편(${open.map((p) => p.key).join(', ')})` : ''}`);
    for (const p of todo) io.say(`  ${p.key} (id ${p.id}) ${[p.path, ...(p.oldPaths || [])].join(' · ')} → ${h.to ? dec(h.to) : '(페이지 미정)'} · ${p.name}`);
    for (const n of h.note) io.say(`  주의: ${n}`);
    const why = [...h.stop, ...(s.module === 'off' ? ['Rank Math 「Redirections」 모듈이 꺼져 있음(주인이 켜야 함) — 또는 이 계정에 넘김 권한이 없음'] : []), ...(s.oldSlug ? [] : [`옛 주소 넘김이 안 됨(${CANARY} ${s.saw.canary}): Rank Math 「Auto Post Redirect」가 켜졌는지 확인`])];
    for (const t of why) io.say(`  ✗ ${t}`);
    for (const [k, t] of Object.entries(h.bad)) io.say(list(k, t));
    if (s.module === 'unknown') io.say(`  주의: 모듈이 켜졌는지 알 수 없음(${s.saw.allow}). 꺼져 있으면 첫 글의 넘김 만들기가 거절되고 아무것도 바뀌지 않는다`);
    return why.length + Object.keys(h.bad).length;
  }

  const FIELDS = ['title', 'content', 'excerpt', 'slug', 'status', 'date', 'featured_media', 'categories', 'tags'];
  const val = (p, k) => (p[k] && typeof p[k] === 'object' && 'raw' in p[k] ? p[k].raw : p[k]);
  const differs = (a, b, keys) => keys.filter((k) => JSON.stringify(val(a, k)) !== JSON.stringify(val(b, k)));

  // 합치기 전 상태로: 다시 공개(넘김이 살아 있는 동안) → 넘김 지우기 → 캐시 → 실제 주소와 원본 대조
  async function restore(key, book) {
    const e = book[key], was = (await json(keepFile(key)))?.post;
    if (!was) throw new Error(`원본 파일 없음 ${keepFile(key)}`);
    const cur = await io.wp(`posts/${e.id}?context=edit`), diff = differs(cur, was, FIELDS);
    if (diff.length) await io.wp(`posts/${e.id}`, { method: 'POST', body: { ...Object.fromEntries(diff.map((k) => [k, val(was, k)])), ...(cur.status !== 'publish' && '_jetpack_dont_email_post_to_subs' in (was.meta || {}) ? { meta: { _jetpack_dont_email_post_to_subs: true } } : {}) } }); // 다시 공개할 때 구독자에게 새 글 메일이 나가지 않게
    const left = differs(await io.wp(`posts/${e.id}?context=edit`), was, FIELDS);
    if (left.length) throw new Error(`원본과 다름: ${left.join(', ')}`);
    while (e.redirects.length) {
      const r = await redirect({ objectID: e.id, hasRedirect: false, redirectionID: e.redirects.at(-1).id });
      if (r?.action !== 'delete') throw new Error(`넘김 ${e.redirects.at(-1).id}번을 못 지움: ${JSON.stringify(r)?.slice(0, 120)}`);
      e.redirects.pop();
      await save(BOOK, book);
    }
    await purge();
    const v = await get(`${SITE}${encodeURI(e.path)}`);
    if (v.status !== 200) throw new Error(`옛 주소가 200이 아님: ${saw(v)}`);
    delete book[key];
    await save(BOOK, book);
  }
  async function retireOne(p, to, region, book) {
    const post = await io.wp(`posts/${p.id}?context=edit`);
    if (post.status !== 'publish') throw new Error(`공개 글이 아님(${post.status})`);
    if (!same(post.slug, slugOf(p.path))) throw new Error(`주소가 표와 다름: ${dec(post.slug)}`);
    // 예전 주소는 지금 이 글로 넘어올 때만 함께 넘긴다(그림이 차지한 주소는 어차피 Rank Math가 첫 화면으로 보낸다)
    const paths = [p.path];
    for (const o of p.oldPaths || []) if (lands(await get(`${SITE}${encodeURI(o)}`), post.link)) paths.push(o);
    await mkdir(at('data/retired'), { recursive: true });
    await save(keepFile(p.key), { savedAt: stamp(), post });
    if (differs((await json(keepFile(p.key))).post, post, FIELDS).length) throw new Error('원본 저장 확인 실패');
    book[p.key] = { id: p.id, path: p.path, paths, to, region, nos: p.nos, at: stamp(), state: 'working', redirects: [] };
    await save(BOOK, book); // 여기부터 07:00 실행은 이 글을 건드리지 않는다
    const landed = async () => { for (const x of paths) { const v = await get(`${SITE}${encodeURI(x)}`); if (!lands(v, to)) throw new Error(`${x} 가 지역 페이지로 넘어가지 않음: ${saw(v)}`); } const t = await get(to); if (t.status !== 200) throw new Error(`지역 페이지가 200이 아님: ${saw(t)}`); };
    for (const x of paths) {
      const r = await redirect({ objectID: p.id, hasRedirect: true, redirectionUrl: to, redirectionSources: slugOf(x), redirectionType: '301' });
      if (r?.action !== 'new' || !(+r.id > 0)) throw new Error(`넘김을 못 만듦(${x}): ${JSON.stringify(r)?.slice(0, 160)}${r?.action === 'update' ? ' — 같은 주소의 넘김이 이미 있다. Rank Math 화면에서 확인' : ''}`);
      book[p.key].redirects.push({ id: +r.id, from: x });
      await save(BOOK, book);
    }
    await purge();
    await landed(); // 아직 공개 상태에서 먼저 확인한다 — 404가 되는 틈이 없다
    await io.wp(`posts/${p.id}`, { method: 'POST', body: { status: 'draft' } });
    const now = await io.wp(`posts/${p.id}?context=edit`), diff = differs(now, post, FIELDS.filter((k) => k !== 'status'));
    if (now.status !== 'draft' || diff.length) throw new Error(`임시글로 바꾼 뒤 다름: ${now.status} ${diff.join(', ')}`);
    await purge();
    await landed();
    book[p.key].state = 'done';
    await save(BOOK, book);
    return paths.length;
  }
  const paused = () => { const t = +io.now().toISOString().slice(11, 16).replace(':', ''); return t >= PAUSE[0] && t < PAUSE[1]; };

  async function go(region, only) {
    if (paused()) { io.say('07:00 자동 실행 시간(06:50~08:30)이라 하지 않음'); return 4; }
    const pl = await plan(region, only), { book, todo, h } = pl;
    const half = Object.entries(book).filter(([, e]) => e.state !== 'done');
    if (half.length) { io.say(`끝나지 않은 작업이 있음: ${half.map(([k]) => k).join(', ')} — 먼저 --region ${half[0][1].region} --undo --only ${half.map(([k]) => k).join(',')}`); return 3; }
    if (show(region, pl)) { io.say('막히는 것이 있어 아무것도 바꾸지 않음'); return 3; }
    let ok = 0, bad = 0, streak = 0;
    for (const [i, p] of todo.entries()) {
      if (i) await io.sleep(GAP);
      try { const n = await retireOne(p, h.to, region, book); ok++; streak = 0; io.say(`✓ ${p.key} → ${dec(h.to)}${n > 1 ? ` (주소 ${n}개)` : ''}`); } catch (e) {
        bad++; streak++;
        io.say(`✗ ${p.key}: ${e.message}`);
        if (book[p.key]) try { await restore(p.key, book); io.say('  원래대로 돌려놓음'); } catch (e2) { io.say(`  원래대로 못 돌림: ${e2.message} — 멈춤. 원인을 고친 뒤 --undo --only ${p.key}`); break; }
        if (streak >= STOP) { io.say(`실패가 ${STOP}번 이어져 멈춤(남은 ${todo.length - i - 1}편은 손대지 않음)`); break; }
      }
    }
    io.say(`끝: 합침 ${ok}편 · 실패 ${bad}편 (장부 ${BOOK})${ok ? '\n첫 화면·목록·결과 모음·달력 링크는 다음 07:00 실행이 고친다' : ''}`);
    return bad ? 2 : 0;
  }
  async function undo(region, only) {
    if (paused()) { io.say('07:00 자동 실행 시간(06:50~08:30)이라 하지 않음'); return 4; }
    const book = await json(BOOK, {}), keys = Object.keys(book).filter((k) => book[k].region === region && (!only || only.includes(k)));
    io.say(`되돌릴 글 ${keys.length}편`);
    let ok = 0, bad = 0, streak = 0;
    for (const [i, k] of keys.entries()) {
      if (i) await io.sleep(GAP);
      try { await restore(k, book); ok++; streak = 0; io.say(`✓ ${k} 다시 공개`); } catch (e) { bad++; streak++; io.say(`✗ ${k}: ${e.message}`); if (streak >= STOP) { io.say(`실패가 ${STOP}번 이어져 멈춤`); break; } }
    }
    io.say(`끝: 되돌림 ${ok}편 · 실패 ${bad}편`);
    return bad ? 2 : 0;
  }
  async function verify(region, only) {
    const book = await json(BOOK, {}), map = await loadMap(), keys = Object.keys(book).filter((k) => (!region || book[k].region === region) && (!only || only.includes(k))), s = await site();
    io.say(`넘김 모듈 ${{ on: '켜짐', off: '꺼짐', unknown: '알 수 없음' }[s.module]} · 옛 주소 넘김 ${s.oldSlug ? '정상' : `안 됨(${s.saw.canary})`} · 합친 글 ${keys.length}편`);
    let bad = keys.length && s.module === 'off' ? 1 : 0;
    const pages = {};
    for (const k of keys) {
      const e = book[k], why = [];
      for (const x of e.paths) { const v = await get(`${SITE}${encodeURI(x)}`); if (!lands(v, e.to)) why.push(`${x} ${saw(v)}`); }
      const t = (pages[e.to] ||= await get(e.to)), words = map.posts.find((p) => p.key === k)?.mention || [], no = t.status === 200 ? missing(hubBody(t.html), words) : [];
      if (t.status !== 200) why.push(`지역 페이지 ${saw(t)}`);
      if (no.length) why.push(`지역 페이지에 이름이 없음: ${no.join(', ')}`);
      const p = await io.wp(`posts/${e.id}?context=edit`).catch((x) => ({ status: x.message }));
      if (p.status !== 'draft') why.push(`글 상태 ${p.status}`);
      if (e.state !== 'done') why.push('작업이 끝나지 않음');
      if (why.length) bad++;
      io.say(`${why.length ? '✗' : '✓'} ${k} → ${dec(e.to)}${why.length ? `: ${why.join(' · ')}` : ''}`);
      await io.sleep(GAP);
    }
    return bad ? 2 : 0;
  }
  return { plan, show, go, undo, verify, loadMap, json };
}

// 읽는 표
export function summary(map) {
  const by = (f) => map.posts.filter(f), row = (p) => `| ${p.key} | ${p.id} | ${p.name} | ${p.end || ''} | ${[p.path, ...(p.oldPaths || [])].join(' , ')} |`, head = '| 글 | id | 단지 | 접수 끝 | 옛 주소 |\n|---|---|---|---|---|';
  const n = (act) => by((p) => p.act === act).length, why = {};
  for (const p of by((x) => x.act === 'undecided')) (why[p.reason] ||= []).push(p);
  return [
    '# 옛 글을 지역 페이지로 합치는 표', '', '`zip/retire_map.json`을 읽기 쉽게 옮긴 것입니다. 고칠 때는 그 파일을 고치고 `node zip/retire.mjs --summary`로 다시 만듭니다.', '',
    `전체 ${map.posts.length}편: 합침 ${n('retire')} · 그대로 ${n('keep')} · 정해야 함 ${n('undecided')} · 원래 공개 글이 아님 ${n('hidden')}`, '',
    '| 지역 | 합칠 글 | 심층 분석 | 시세 비교 | 페이지 주소 |', '|---|---|---|---|---|',
    ...Object.entries(map.regions).map(([k, r]) => { const a = by((p) => p.region === k); return `| ${r.name} (${k}) | ${a.length} | ${a.filter((p) => p.key.startsWith('deep-')).length} | ${a.filter((p) => p.key.startsWith('apt-')).length} | ${r.page || '정해지지 않음'} |`; }), '',
    ...Object.entries(map.regions).flatMap(([k, r]) => [`## ${r.name}`, '', head, ...by((p) => p.region === k).map(row), '']),
    '## 그대로 두는 글', '', '| 글 | id | 단지 | 이유 |', '|---|---|---|---|', ...by((p) => p.act === 'keep' || p.act === 'hidden').map((p) => `| ${p.key} | ${p.id} | ${p.name} | ${p.reason} |`), '',
    '## 정해야 하는 글', '', '받을 지역 페이지가 없어 지금은 그대로 공개해 둡니다.', '',
    ...Object.entries(why).flatMap(([t, a]) => [`### ${t} (${a.length}편)`, '', head, ...a.map(row), '']),
  ].join('\n');
}

// 가짜 워드프레스(글·페이지·그림·캐시·Rank Math 넘김)로 합치기와 되돌리기를 끝까지 돌려 본다
async function selfCheck() {
  const assert = (await import('node:assert/strict')).default, { mkdtemp, rm } = await import('node:fs/promises'), { tmpdir } = await import('node:os');
  const page = '<nav>엘리프 메뉴</nav><div class="az az-page az-hub"><h2>거모지구</h2><td>B-5 <a href="#">엘리프 시흥 더프라임</a></td><td>S-1블록 공공분양</td><td>더샵 트리센트</td></div><footer>꼬리 단지</footer>';
  assert.deepEqual([missing(hubBody(page), ['엘리프시흥 더프라임', 'S1 블록']), missing(hubBody(page), ['메뉴']), missing(hubBody(page), ['꼬리 단지']), hubBody('<p>x</p>')], [[], ['메뉴'], ['꼬리 단지'], '']);
  const P = (key, id, path, x = {}) => ({ key, id, path, nos: [key.slice(-1)], name: key, end: '2026-11-01', act: 'retire', region: 'siheung', reason: '', mention: ['거모지구'], ...x });
  const base = { regions: { siheung: { name: '시흥', page: '/시흥-청약/' }, busan: { name: '부산', page: null } }, posts: [P('deep-1', 1, '/더샵-트리센트-분양/', { oldPaths: ['/deep-1/'], mention: ['더샵 트리센트'] }), P('apt-2', 2, '/apt-2/'), P('deep-3', 3, '/deep-3/', { end: '2027-01-05' }), P('deep-4', 4, '/deep-4/', { act: 'keep', region: null }), P('apt-5', 5, '/apt-5/'), P('apt-6', 6, '/apt-6/'), P('apt-7', 7, '/apt-7/', { region: 'busan' })] };
  const HUB = { groups: { 가: ['1', '2'], 나: ['5', '6'] } };
  const dir = await mkdtemp(join(tmpdir(), 'retire-'));
  async function world({ map = base, hubs = HUB, ...o } = {}) {
    const root = await mkdtemp(join(dir, 'w-'));
    for (const d of ['zip/hubs', 'data']) await mkdir(join(root, d), { recursive: true });
    await writeFile(join(root, 'zip/retire_map.json'), JSON.stringify(map));
    await writeFile(join(root, 'zip/hubs/siheung.json'), JSON.stringify(hubs));
    const w = { module: true, autoRedirect: false, pageStatus: 'publish', html: page, purgeWorks: true, clock: '2026-12-24T12:00:00Z', refuse: false, slugDrift: false, ...o, writes: [], log: [], rules: [], cache: new Map(), nextId: 1 };
    const enc = (s) => `${SITE}/${encodeURIComponent(s).toLowerCase()}/`;
    w.posts = Object.fromEntries(map.posts.map((p) => { const slug = slugOf(p.path); return [p.id, { id: p.id, slug: encodeURIComponent(slug).toLowerCase(), status: 'publish', link: enc(slug), date: '2026-11-01T06:00:00', title: { raw: `제목 ${p.id}` }, content: { raw: `<p>본문 "${p.id}" \\n</p>` }, excerpt: { raw: '' }, featured_media: 9, categories: [1], tags: [], meta: { _jetpack_dont_email_post_to_subs: false } }]; }));
    const to = (l, q) => ({ status: 301, location: l + (q ? `?${q}` : ''), html: '' }), clone = (v) => JSON.parse(JSON.stringify(v));
    const io = {
      root, now: () => new Date(w.clock), sleep: async () => {}, say: (s) => w.log.push(s),
      allow: async () => { if (w.module === null) throw new Error('HTTP 503'); return w.module ? 'POST' : ''; },
      purge: async () => { if (w.purgeWorks) w.cache.clear(); return true; },
      groups: async () => { if (!w.made) throw new Error('계산 안 됨'); return w.made; },
      get: async (url) => {
        const [u, q] = url.split('?'), path = decodeURIComponent(u.slice(SITE.length)), slug = slugOf(path);
        if (!q && w.cache.has(path)) return clone(w.cache.get(path));
        const rule = w.module && w.rules.find((r) => r.from === slug);
        if (rule) return to(rule.to, q);
        if (slug === 'deep-2026000527') return w.autoRedirect ? { status: 404, html: '' } : to(enc('광교-글'));
        const hit = Object.values(w.posts).find((p) => decodeURIComponent(p.slug) === slug && p.status === 'publish'), old = map.posts.find((p) => p.oldPaths?.includes(path));
        const v = hit ? { status: 200, html: 'post' } : slug === '시흥-청약' && w.pageStatus === 'publish' ? { status: 200, html: w.html } : old && w.posts[old.id].status === 'publish' ? to(w.posts[old.id].link) : { status: 404, html: '' };
        if (v.status === 200 && !q) w.cache.set(path, v);
        return clone(v);
      },
      wp: async (path, { method = 'GET', body } = {}) => {
        if (method !== 'GET') w.writes.push([path, body]);
        if (path.startsWith('pages?')) return [{ id: 90, slug: encodeURIComponent('시흥-청약').toLowerCase(), status: w.pageStatus, link: enc('시흥-청약') }];
        if (path.includes('updateRedirection')) {
          if (!w.module || w.refuse) throw new Error('HTTP 403 rest_forbidden');
          if (body.hasRedirect === false) { w.rules = w.rules.filter((r) => r.id !== body.redirectionID); return { action: 'delete' }; }
          const r = { id: w.nextId++, from: body.redirectionSources, to: body.redirectionUrl };
          w.rules.push(r);
          return { action: 'new', id: r.id };
        }
        const p = w.posts[+path.match(/^posts\/(\d+)/)[1]];
        if (method === 'POST') { const { meta, ...f } = body; for (const [k, v] of Object.entries(f)) p[k] = ['title', 'content', 'excerpt'].includes(k) ? { raw: v } : v; Object.assign(p.meta, meta); if (w.slugDrift && f.status === 'draft') p.slug += '-2'; }
        return clone(p);
      },
    };
    w.t = tool(io);
    w.before = clone(w.posts);
    w.book = () => readFile(join(root, 'data/zip_retired.json'), 'utf8').then(JSON.parse, () => ({}));
    w.at = async (path) => { const v = await io.get(SITE + encodeURI(path)); return v.status === 301 ? dec(v.location) : v.status; };
    return w;
  }
  const HOME = `${SITE}/시흥-청약/`, two = { ...base, posts: base.posts.filter((p) => !['apt-5', 'apt-6'].includes(p.key)) };
  // 막히는 경우: 하나라도 걸리면 쓰기가 하나도 없다
  for (const [name, o, region, want] of [
    ['페이지 주소 없음', {}, 'busan', /주소가 정해지지 않음/], ['페이지가 공개 전', { pageStatus: 'draft' }, 'siheung', /공개 전/], ['모듈 꺼짐', { module: false }, 'siheung', /꺼져 있음/], ['Auto Post Redirect', { autoRedirect: true }, 'siheung', /옛 주소 넘김이 안 됨/],
    ['단지 이름 없음', { html: page.replace('더샵 트리센트', '') }, 'siheung', /deep-1: 지역 페이지에 이름이 없음: 더샵 트리센트/], ['지역 자료에 없는 공고', { hubs: { groups: { 가: ['1'] } } }, 'siheung', /apt-2: 지역 페이지 자료.*: 2/], ['식으로 적은 묶음에도 없는 공고', { hubs: { groups: { 가: 'RATED' } }, made: ['1'] }, 'siheung', /apt-2: 지역 페이지 자료.*: 2/], ['묶음 계산 실패', { hubs: { groups: { 가: 'RATED' } } }, 'siheung', /묶음을 계산하지 못함: 계산 안 됨/], ['검색 제외 페이지', { html: `<meta name="robots" content="noindex">${page}` }, 'siheung', /noindex/],
    ['내릴 글로 링크', { html: page.replace('href="#"', `href="${SITE}/apt-2/"`) }, 'siheung', /apt-2: 지역 페이지가 이 글로 링크함/], ['지역 본문이 아님', { html: '<p>거모지구</p>' }, 'siheung', /az-hub/],
  ]) { const w = await world(o); assert.equal(await w.t.go(region), 3, name); assert.match(w.log.join('\n'), want, name); assert.deepEqual([w.writes, await w.book()], [[], {}], name); }
  { const w = await world({ clock: '2026-12-24T07:05:00Z' }); assert.equal(await w.t.go('siheung'), 4); assert.equal(await w.t.undo('siheung'), 4); assert.equal(w.writes.length, 0); }
  { // 합치기 → 확인 → 되돌리기. 캐시에 옛 글이 있어도, 예전 주소도, 접수가 안 끝난 글·남기는 글은 그대로
    const w = await world({ map: two });
    await w.at('/apt-2/');
    assert.equal(await w.t.go('siheung'), 0, w.log.join('\n'));
    assert.deepEqual([await w.at('/apt-2/'), await w.at('/더샵-트리센트-분양/'), await w.at('/deep-1/'), await w.at('/deep-3/'), await w.at('/deep-4/')], [HOME, HOME, HOME, 200, 200]);
    assert.deepEqual([1, 2, 3, 4, 7].map((i) => w.posts[i].status), ['draft', 'draft', 'publish', 'publish', 'publish']);
    const b = await w.book();
    assert.deepEqual(Object.entries(b).map(([k, e]) => [k, e.state, e.redirects.length, e.nos]), [['deep-1', 'done', 2, ['1']], ['apt-2', 'done', 1, ['2']]]);
    for (const i of [1, 2]) assert.deepEqual({ ...w.posts[i], status: 'publish' }, w.before[i]); // 상태 말고는 그대로
    assert.equal(await w.t.verify('siheung'), 0, w.log.join('\n'));
    const n = w.writes.length;
    assert.equal(await w.t.go('siheung'), 0); assert.equal(w.writes.length, n); // 두 번 해도 더 쓰지 않는다
    w.posts[2].status = 'publish'; assert.equal(await w.t.verify('siheung'), 2); w.posts[2].status = 'draft'; // 누가 다시 공개하면 잡는다
    assert.equal(await w.t.undo('siheung', ['apt-2']), 0); assert.deepEqual([await w.at('/apt-2/'), Object.keys(await w.book())], [200, ['deep-1']]);
    assert.equal(await w.t.undo('siheung'), 0, w.log.join('\n'));
    for (const p of Object.values(w.posts)) delete p.meta; for (const p of Object.values(w.before)) delete p.meta;
    assert.deepEqual([w.posts, w.rules, await w.book()], [w.before, [], {}]);
    assert.deepEqual([await w.at('/deep-1/'), await w.at('/apt-2/')], [`${SITE}/더샵-트리센트-분양/`, 200]);
  }
  { const w = await world({ map: two, hubs: { groups: { 가: 'RATED' }, vals: { 건: "r('2').units" } }, made: ['1'] }); assert.equal(await w.t.go('siheung'), 0, w.log.join('\n')); assert.deepEqual(Object.keys(await w.book()), ['deep-1', 'apt-2']); } // 식으로 적은 묶음과 문장의 식이 부르는 번호
  { // 넘김이 거절되면 3번 만에 멈추고 글은 그대로(네 번째는 손대지 않음)
    const w = await world({ refuse: true, module: null });
    w.module = null;
    assert.equal(await w.t.go('siheung'), 2);
    assert.deepEqual([w.log.filter((s) => s.startsWith('✗')).length, w.rules.length, await w.book(), Object.values(w.posts).every((p) => p.status === 'publish')], [3, 0, {}, true]);
    assert.match(w.log.join('\n'), /3번 이어져 멈춤\(남은 1편/);
  }
  for (const [name, o] of [['캐시가 안 비워져 옛 글이 계속 보임', { purgeWorks: false }], ['임시글로 바꾸자 주소가 달라짐', { slugDrift: true }]]) { // 실제 주소·원본 대조에서 걸리면 그 글을 원래대로
    const w = await world({ map: two, ...o });
    for (const p of ['/apt-2/', '/더샵-트리센트-분양/']) await w.at(p);
    assert.equal(await w.t.go('siheung'), 2, name);
    for (const i of [1, 2]) { assert.equal(w.posts[i].status, 'publish', name); assert.equal(w.posts[i].slug, w.before[i].slug, name); }
    assert.deepEqual([w.rules, await w.book()], [[], {}], name);
  }
  // 실제 표: 겹침·빠짐이 없고 남기기로 한 글이 합칠 글에 없다
  const map = JSON.parse(await readFile(join(ROOT, 'zip/retire_map.json'), 'utf8')), uniq = (f) => new Set(map.posts.map(f)).size === map.posts.length;
  assert.ok(uniq((p) => p.key) && uniq((p) => p.id) && uniq((p) => p.path), '표에 겹치는 글');
  for (const p of map.posts) {
    assert.ok(['retire', 'keep', 'undecided', 'hidden'].includes(p.act) && p.reason && /^\/[^/]+\/$/.test(p.path) && p.nos.length, p.key);
    if (p.act === 'retire') assert.ok(map.regions[p.region] && p.mention?.length && p.end, p.key); else assert.equal(p.region, null, p.key);
  }
  for (const k of ['deep-youth-6718', 'deep-youth-6719', 'deep-2026000527', 'deep-2026000373', 'deep-2026820015']) assert.equal(map.posts.find((p) => p.key === k)?.act, 'keep', k);
  await rm(dir, { recursive: true, force: true });
  console.log('retire 점검 통과');
}

if (process.argv[1]?.endsWith('retire.mjs')) {
  const a = process.argv, opt = (k) => (a.includes(k) ? a[a.indexOf(k) + 1] || '' : null);
  if (a.includes('--check')) await selfCheck();
  else {
    const t = tool(real), map = await t.loadMap(), only = opt('--only')?.split(',').filter(Boolean) || null, ask = opt('--region'), region = ask == null ? null : pickRegion(map, ask);
    const miss = (only || []).filter((k) => !map.posts.some((p) => p.key === k));
    if (ask != null && !region) { console.log(`모르는 지역 「${ask}」. 있는 지역: ${Object.entries(map.regions).map(([k, r]) => `${k}(${r.name})`).join(' ')}`); process.exitCode = 4; }
    else if (miss.length) { console.log(`표에 없는 글: ${miss.join(', ')}`); process.exitCode = 4; }
    else if (a.includes('--summary')) { const f = 'preview/rebuild_20261224/retire_summary.md'; await writeFile(join(ROOT, f), summary(map)); console.log(`→ ${f}`); }
    else if (a.includes('--verify')) process.exitCode = await t.verify(region, only);
    else if ((a.includes('--go') || a.includes('--undo')) && !region) { console.log('지역 하나를 정해야 한다: --region siheung'); process.exitCode = 4; }
    else if (a.includes('--go') && a.includes('--undo')) { console.log('--go와 --undo를 함께 쓸 수 없다'); process.exitCode = 4; }
    else if (a.includes('--go')) process.exitCode = await t.go(region, only);
    else if (a.includes('--undo')) process.exitCode = await t.undo(region, only);
    else if (region) { const n = t.show(region, await t.plan(region, only)); console.log(n ? '계획만, 쓰기 없음. 위의 ✗를 풀어야 --go가 된다' : `계획만, 쓰기 없음. 적용: node zip/retire.mjs --region ${region} --go`); }
    else {
      const book = await t.json('data/zip_retired.json', {}), today = real.now().toISOString().slice(0, 10);
      for (const [k, r] of Object.entries(map.regions)) { const rows = rowsOf(map, k, today); console.log(`${r.name.padEnd(8)} ${k.padEnd(11)} 합칠 글 ${rows.filter((p) => !book[p.key] && !p.open).length}편 · 합침 ${rows.filter((p) => book[p.key]).length}편 · 페이지 ${r.page || '정해지지 않음'}`); }
      const c = (act) => map.posts.filter((p) => p.act === act).length;
      console.log(`그대로 ${c('keep')}편 · 정해야 함 ${c('undecided')}편 · 원래 공개 글이 아님 ${c('hidden')}편\n지역별로 보기: node zip/retire.mjs --region siheung`);
    }
  }
}
