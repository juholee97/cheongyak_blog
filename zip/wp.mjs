// auleezip.com(워드프레스) 글 올리기 — REST API + 애플리케이션 비밀번호
// .env: WP_URL=https://auleezip.com  WP_USER=관리자아이디  WP_APP_PASSWORD=xxxx xxxx ...  (값은 로그·파일에 남기지 않는다)
// node zip/wp.mjs --ping                     연결·권한만 확인
// node zip/wp.mjs --check                    다시 부르기 점검(가짜 fetch, 네트워크·.env 없음)
// node zip/wp.mjs post.json                  임시글(draft)로 올림 — 같은 slug가 있으면 그 글을 고친다
// node zip/wp.mjs post.json --at "YYYY-MM-DD HH:MM"   그 시각 예약(future)
// 즉시 공개(--now)는 zip/publish.mjs가 사용자 승인 뒤에만 쓴다(2026-10-30: 시세 비교·임대 글은 바로, 심층 분석 글만 접수 7일 전 06:00 예약)
// post.json: { slug, title, html, excerpt?, tags?[], categories?[], wpSlug? }  (zip/post.mjs가 만든다. wpSlug = 워드프레스 주소가 slug와 다를 때 — zip/deep.mjs)
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ROOT } from '../tistory/common.mjs';

export const UPDATE_CAP = 10; // 이미 공개된 글을 하루에 고치는 횟수(아래 upsert). 84편 틀을 한꺼번에 바꾸면 9일쯤에 나뉜다
const BUDGET = join(ROOT, 'data/zip_update_budget.json');
export const APT_EDIT_HOLD = true; // 2026-11-13 사용자: 시세 비교 글 존폐 결정(11.14 뒤)까지 이미 공개된 apt 글 본문 수정 멈춤(제목이 바뀌는 날도 — 제목 표시는 publish.mjs의 stampLive가 제목만 고친다). 풀려면 false
export const heldEdit = (slug, hold = APT_EDIT_HOLD) => hold && slug.startsWith('apt-');
export const APT_NEW_HOLD = true; // 2026-11-15 사용자 「멈추기」: 새 공고의 시세 비교(apt) 글은 따로 올리지 않는다 — 워드프레스에 없거나 공개 전인 apt 글을 만들거나 공개하지 않음. 계산·자료(deals.mjs·post.mjs → data/zip_posts)는 그대로 심층 분석 가격 절이 쓴다. 공개된 apt 글은 그대로(APT_EDIT_HOLD). 풀려면 false
export const heldNew = (slug, status, hold = APT_NEW_HOLD) => hold && slug.startsWith('apt-') && status !== 'publish';

// 지역 페이지로 합쳐 내린 옛 글(2026-12-24, zip/retire.mjs --go만 쓴다): { 안쪽 이름: { id, to(지역 페이지 주소), nos(공고번호들) … } }. 파일이 없으면 합친 글이 없는 것이라 매일 실행은 예전과 같다. 깨진 파일이면 멈춘다(빈 것으로 보면 내린 글을 다시 공개한다)
export const loadRetired = async () => JSON.parse(await readFile(join(ROOT, 'data/zip_retired.json'), 'utf8').catch((e) => { if (e.code === 'ENOENT') return '{}'; throw e; }));

export const env = async (k) => process.env[k] || (await readFile(join(ROOT, '.env'), 'utf8').catch(() => '')).match(new RegExp(`^${k}=(.+)$`, 'm'))?.[1]?.trim();

// 읽기(GET)만 두 번까지 다시 부른다: 사이트가 잠깐 502·503·504를 주거나 연결이 끊길 때(2026-12-27 07:00에 502로 페이지 4개가 갱신되지 않음).
// 쓰기(POST)는 다시 부르지 않는다 — 답만 못 받고 저장은 됐을 수 있어 글·그림이 두 번 생기고, live.mjs가 90초에 포기하고 되돌린 뒤에 늦은 쓰기가 들어간다
const AGAIN = [3e3, 10e3], rest = (ms) => new Promise((f) => setTimeout(f, ms));
export async function wp(path, { method = 'GET', body } = {}, sleep = rest) {
  const [url, user, pass] = [await env('WP_URL'), await env('WP_USER'), await env('WP_APP_PASSWORD')];
  if (!url || !user || !pass) throw new Error('.env에 WP_URL·WP_USER·WP_APP_PASSWORD 필요');
  if (!url.startsWith('https://')) throw new Error('WP_URL은 https:// 로 — http로는 비밀번호가 암호화 없이 오간다');
  const call = () => fetch(`${url.replace(/\/$/, '')}/wp-json/wp/v2/${path}`, {
    method, headers: { Authorization: 'Basic ' + Buffer.from(`${user}:${pass}`).toString('base64'), 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  let r;
  for (const ms of method === 'GET' ? AGAIN : []) {
    r = await call().catch(() => null);
    if (r && ![502, 503, 504].includes(r.status)) break;
    r = null; await sleep(ms);
  }
  r ||= await call();
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`워드프레스 ${method} ${path} HTTP ${r.status} ${j?.code || ''}`);
  return j;
}

// 이미지 올리기(미디어 라이브러리) → id. 같은 파일 이름·내용이면 다시 올리지 않는다(data/zip_media.json)
export async function uploadMedia(file, name, alt = '') {
  const { createHash } = await import('node:crypto');
  const { writeFile } = await import('node:fs/promises');
  const buf = await readFile(file), hash = createHash('sha1').update(buf).digest('hex');
  const cacheFile = join(ROOT, 'data/zip_media.json'), cache = JSON.parse(await readFile(cacheFile, 'utf8').catch(() => '{}'));
  if (cache[name]?.hash === hash) return cache[name].id;
  const [url, user, pass] = [await env('WP_URL'), await env('WP_USER'), await env('WP_APP_PASSWORD')];
  const type = /\.svg$/.test(name) ? 'image/svg+xml' : /\.png$/.test(name) ? 'image/png' : 'image/jpeg';
  const r = await fetch(`${url.replace(/\/$/, '')}/wp-json/wp/v2/media`, { method: 'POST', headers: { Authorization: 'Basic ' + Buffer.from(`${user}:${pass}`).toString('base64'), 'Content-Type': type, 'Content-Disposition': `attachment; filename="${name}"` }, body: buf });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`이미지 올리기 HTTP ${r.status} ${j?.code || ''}`);
  if (alt) await wp(`media/${j.id}`, { method: 'POST', body: { alt_text: alt, title: alt } });
  cache[name] = { id: j.id, hash };
  await writeFile(cacheFile, JSON.stringify(cache, null, 1));
  return j.id;
}

// 태그·카테고리 이름 → id(없으면 만든다). kind: 'tags' | 'categories'
async function termIds(kind, names = []) {
  const ids = [];
  for (const name of names) {
    const hit = (await wp(`${kind}?search=${encodeURIComponent(name)}&per_page=20`)).find((t) => t.name === name);
    ids.push(hit ? hit.id : (await wp(kind, { method: 'POST', body: { name } })).id);
  }
  return ids;
}

// 마지막으로 보낸 내용의 지문을 저장해, 같으면 다시 보내지 않는다(불필요한 호출·「수정됨」 날짜 갱신 방지). ZIP_FORCE=1이면 무조건 보낸다
async function unchanged(key, sig) {
  const { createHash } = await import('node:crypto');
  const file = join(ROOT, 'data/zip_wp_state.json'), st = JSON.parse(await readFile(file, 'utf8').catch(() => '{}'));
  const hash = createHash('sha1').update(JSON.stringify(sig)).digest('hex');
  return { hit: !process.env.ZIP_FORCE && st[key]?.hash === hash ? st[key] : null, prev: st[key], save: async (v) => { st[key] = { hash, ...v }; await (await import('node:fs/promises')).writeFile(file, JSON.stringify(st, null, 1)); } };
}

// 오늘 공개 글 수정 한도에서 한 번을 쓴다. 다 썼으면 false. upsert와 stage.mjs stampLive(옛 [신청마감] 떼기)가 같이 쓴다
export async function takeBudget() {
  const day = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), used = JSON.parse(await readFile(BUDGET, 'utf8').catch(() => '{}'));
  if ((used[day] || 0) >= UPDATE_CAP) return false;
  await (await import('node:fs/promises')).writeFile(BUDGET, JSON.stringify({ [day]: (used[day] || 0) + 1 })); // 오늘 것만 남긴다
  return true;
}

// 천천히 풀기 한도 세기(index_watch.mjs capUse): 워드프레스의 공개·예약 글 중 day(KST 'YYYY-MM-DD')가 든 주(월~일)에 놓인 글.
// 워드프레스 date는 사이트 시간(KST, date_gmt + 9시간 — 2026-12-13 글 1005로 확인)이고 after·before도 그 시간으로 거른다(after·before는 경계를 빼서 앞뒤로 1초씩 넓힌다)
export const kstToday = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
export async function capCount(day) {
  const { weekOf, capUse } = await import('./index_watch.mjs'), { mon, sun } = weekOf(day);
  const after = new Date(Date.parse(`${mon}T00:00:00Z`) - 1e3).toISOString().slice(0, 19), before = new Date(Date.parse(`${sun}T00:00:00Z`) + 864e5).toISOString().slice(0, 19);
  const list = await wp(`posts?status=publish,future&after=${after}&before=${before}&per_page=100&_fields=id,date,slug&context=edit`);
  return { ...capUse(list.map((p) => p.date), day), posts: list };
}

// 저장 표시 지문 재료. post.wpSlug(워드프레스 주소, 2026-11-16)는 있을 때만 넣는다 — 없는 글은 예전과 한 글자도 같아야 공개 글이 한꺼번에 다시 저장되지 않는다(publish.mjs --check)
export const sigOf = (post, at, now) => [post.title, post.html, post.excerpt, post.tags, post.categories, post.featured, at, now, ...(post.wpSlug ? [post.wpSlug] : [])];
export const sendSlug = (post) => post.wpSlug || post.slug; // 워드프레스에 보내는 주소
// post.slug = 안쪽 이름(저장 표시·단계 장부·로그, 심층 분석은 deep-<키>), post.wpSlug = 워드프레스 주소(없으면 post.slug)
export async function upsert(post, at, now = false) {
  const gone = (await loadRetired())[post.slug];
  if (gone) { console.log(`건너뜀 ${post.slug}: 지역 페이지로 합친 글(${gone.to}) — 되돌리려면 zip/retire.mjs --undo`); return { id: gone.id, link: gone.to, status: 'retired', ok: false }; }
  const u = await unchanged(`post:${post.slug}`, sigOf(post, at, now));
  if (u.hit) return { id: u.hit.id, link: u.hit.link, status: u.hit.status, ok: true, skipped: true };
  // 글 찾기: 저장 표시의 id → 워드프레스 주소 → 안쪽 이름 순. 주소가 바뀐 글을 새 글로 다시 만들지 않게(2026-11-16)
  const LIVE = ['draft', 'future', 'publish'], byId = u.prev?.id ? await wp(`posts/${u.prev.id}?context=edit`).catch(() => null) : null;
  let [old] = LIVE.includes(byId?.status) ? [byId] : [];
  for (const s of [post.wpSlug, post.slug]) if (!old && s) [old] = await wp(`posts?slug=${encodeURIComponent(s)}&status=draft,future,publish&context=edit`);
  if (old?.status === 'publish' && !at && !now) throw new Error(`이미 공개된 글(${old.link}) — 고치려면 --at 없이 따로 결정`);
  if (heldNew(post.slug, old?.status)) { console.log(`미룸 ${post.slug}: 새 공고 시세 비교 글은 따로 올리지 않음(2026-11-15 멈추기)`); return { id: old?.id ?? null, link: old?.link || '', status: 'stopped', ok: false }; }
  // 서치 콘솔 비율이 오르면 새 글만 멈춘다(zip/index_watch.mjs). 임시글(at·now 없음)과 기존 글 고치기는 막지 않는다
  // 임시글로 돌려 둔 글을 다시 예약·공개하는 것도 새 글이다(2026-12-23 시흥거모 A-10)
  if ((!old || old.status === 'draft') && (at || now)) { const hold = await (await import('./index_watch.mjs')).holdReason(); if (hold) { console.log(`새 글 보류 ${post.slug}: ${hold}`); return { id: old?.id ?? null, link: old?.link || '', status: 'held', ok: false }; } }
  // 천천히 풀기(2026-12-13 사용자 「주 2~3편 풀기」): --release … --weekly·--daily로 푼 동안 새 공개 글은 공개되는 날의 주(월~일)·그날 한도까지만.
  // 임시글로 먼저 올려 둔 글을 처음 공개·예약하는 것도 새 글로 센다(deep.mjs --draft 뒤 --publish). 이미 공개·예약된 글 고치기는 세지 않는다
  if ((!old || old.status === 'draft') && (at || now)) {
    const iw = await import('./index_watch.mjs'), cap = await iw.releaseCap();
    if (cap) {
      const today = kstToday(), full = iw.capBlock(await capCount(at ? at.slice(0, 10) : today), cap, today);
      if (full) { console.log(`새 글 보류 ${post.slug}: ${full}`); return { id: old?.id ?? null, link: old?.link || '', status: 'held', ok: false }; }
    }
  }
  // 일괄 수정 속도 제한(2026-11-11 사용자: 일괄 수정에도 색인에서 빠지지 않게). 11.9~10에 이틀 동안 공개 글을 440번 고친 뒤 다시 크롤링된 글이 색인에서 빠졌다.
  // 이미 공개된 글은 하루 UPDATE_CAP번까지만 고치고, 넘친 글은 고치지 않고 넘긴다(저장 표시를 안 남기므로 다음 날 같은 작업이 다시 시도해 며칠에 나뉜다).
  // 제목이 바뀌는 수정([종료] 표시, 옛 [신청마감] 떼기)과 post.urgent(청약 결과 숫자)는 한도와 관계없이 바로 고친다
  const bump = old?.status === 'publish' && !post.urgent && old.title.raw.replace(/^\[신청마감\]\s*/, '') === post.title; // 옛 [신청마감]만 떨어지는 수정은 한도 안에서(2026-11-13)
  if (old?.status === 'publish' && !post.urgent && heldEdit(post.slug)) { console.log(`미룸 ${post.slug}: 시세 비교 글 결정 전까지 기존 글 수정 멈춤`); return { id: old.id, link: old.link, status: 'deferred', ok: false }; }
  if (bump && !(await takeBudget())) { console.log(`미룸 ${post.slug}: 오늘 공개 글 수정 ${UPDATE_CAP}번을 다 씀 — 내일 다시`); return { id: old.id, link: old.link, status: 'deferred', ok: false }; }
  // 2026-11-14 미루기: 떼기 보류 중(stage.mjs UNSTAMP_FROM)엔 공개 글의 옛 [신청마감] 제목을 그대로 두고 본문·숫자만 고친다(--urgent 포함)
  const title = old?.status === 'publish' && /^\[신청마감\]/.test(old.title.raw) && old.title.raw.replace(/^\[신청마감\]\s*/, '') === post.title && (await import('./stage.mjs')).unstampHeld(new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10)) ? old.title.raw : post.title;
  const body = { slug: sendSlug(post), title, content: post.html, excerpt: post.excerpt || '', tags: await termIds('tags', post.tags), categories: await termIds('categories', post.categories), ...(post.featured ? { featured_media: post.featured } : {}), status: at ? 'future' : now ? 'publish' : 'draft', ...(at ? { date: at.replace(' ', 'T') + ':00' } : now && old?.status === 'future' ? { date: new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 19) } : {}) }; // 예약 글을 바로 공개할 때는 날짜도 지금으로(미래 날짜가 남으면 워드프레스가 예약 상태로 둔다)
  const res = await wp(old ? `posts/${old.id}` : 'posts', { method: 'POST', body });
  // 확인: 다시 불러와 제목·본문 길이·상태 대조
  const back = await wp(`posts/${res.id}?context=edit`);
  // 워드프레스 주소: 한글은 소문자 퍼센트 인코딩으로 돌려준다. 겹쳐서 -2가 붙거나 잘리면 실패로
  const slugOk = !post.wpSlug || decodeURIComponent(back.slug || '') === post.wpSlug;
  if (!slugOk) console.log(`주소 다름 ${post.slug}: 원한 주소 ${post.wpSlug}, 워드프레스 주소 ${decodeURIComponent(back.slug || '')}`);
  const ok = back.title.raw === title && back.content.raw === post.html && back.status === body.status && slugOk;
  if (ok) await u.save({ id: res.id, link: back.link, status: back.status });
  return { id: res.id, link: back.link, status: back.status, ok };
}

// 고정 페이지(소개·열린 공고 등): slug로 찾아 고치거나 만든다. 공개 상태로 둔다
export async function upsertPage({ slug, title, html }) {
  const u = await unchanged(`page:${slug}`, [title, html]);
  if (u.hit) return { id: u.hit.id, link: u.hit.link, ok: true, skipped: true };
  const [old] = await wp(`pages?slug=${encodeURIComponent(slug)}&status=draft,publish,future&context=edit`);
  const res = await wp(old ? `pages/${old.id}` : 'pages', { method: 'POST', body: { slug, title, content: html, status: 'publish' } });
  const back = await wp(`pages/${res.id}?context=edit`);
  const ok = back.content.raw === html && back.status === 'publish';
  if (ok) await u.save({ id: res.id, link: back.link });
  return { id: res.id, link: back.link, ok };
}

async function selfCheck() {
  const assert = (await import('node:assert/strict')).default, was = globalThis.fetch;
  Object.assign(process.env, { WP_URL: 'https://example.test/', WP_USER: 'u', WP_APP_PASSWORD: 'p' }); // env()는 환경 변수가 있으면 .env를 읽지 않는다
  // 차례로 줄 답: 숫자 = 그 HTTP 응답, 글자 = fetch가 던지는 오류. 돌려주는 것: 결과나 오류 문장, 부른 횟수, 쉰 시간
  const run = async (list, opt) => {
    const rests = []; let n = 0;
    globalThis.fetch = async (u, o) => { assert.ok(u === 'https://example.test/wp-json/wp/v2/pages/1' && o.method === (opt?.method || 'GET')); const v = list[n++]; if (typeof v === 'string') throw new TypeError(v); return new Response(v === 502 ? '<html>Bad Gateway</html>' : JSON.stringify(v === 200 ? { id: 1 } : { code: 'no' }), { status: v }); };
    return [await wp('pages/1', opt, async (ms) => { rests.push(ms); }).catch((e) => e.message), n, rests];
  }, POST = { method: 'POST', body: { a: 1 } };
  try {
    assert.deepEqual(await run([200]), [{ id: 1 }, 1, []]);
    for (const v of [502, 503, 504, 'fetch failed']) assert.deepEqual(await run([v, 200]), [{ id: 1 }, 2, [3e3]]);
    assert.deepEqual(await run([502, 'fetch failed', 200]), [{ id: 1 }, 3, [3e3, 10e3]]);
    assert.deepEqual([await run([502, 502, 502, 200]), await run([502, 502, 'fetch failed', 200])], [['워드프레스 GET pages/1 HTTP 502 ', 3, [3e3, 10e3]], ['fetch failed', 3, [3e3, 10e3]]]);
    for (const v of [400, 401, 404, 429, 500]) assert.deepEqual(await run([v, 200]), [`워드프레스 GET pages/1 HTTP ${v} no`, 1, []]); // 다른 오류는 바로(live.mjs가 「HTTP 404」를 찾는다)
    assert.deepEqual(await run([502, 404, 200]), ['워드프레스 GET pages/1 HTTP 404 no', 2, [3e3]]);
    for (const v of [502, 503, 504]) assert.deepEqual((await run([v, 200], POST)).slice(1), [1, []]); // 쓰기는 한 번만
    assert.deepEqual([await run(['fetch failed', 200], POST), await run([200], POST), await run([502, 200], { method: 'DELETE' })], [['fetch failed', 1, []], [{ id: 1 }, 1, []], ['워드프레스 DELETE pages/1 HTTP 502 ', 1, []]]);
  } finally { globalThis.fetch = was; }
  console.log('wp 점검 통과');
}

if (process.argv[1]?.endsWith('wp.mjs')) {
  if (process.argv.includes('--check')) await selfCheck();
  else if (process.argv.includes('--ping')) {
    const me = await wp('users/me?context=edit');
    console.log(`연결됨: ${me.name} (${(me.roles || []).join(',')})`);
  } else {
    const file = process.argv[2], ai = process.argv.indexOf('--at'), nowFlag = process.argv.includes('--now');
    if (!file) { console.log('사용: node zip/wp.mjs post.json [--at "YYYY-MM-DD HH:MM"] | --ping'); process.exit(4); }
    const r = await upsert(JSON.parse(await readFile(file, 'utf8')), ai > 0 ? process.argv[ai + 1] : null, nowFlag);
    console.log(`${r.ok ? '✓' : '✗'} ${r.status} ${r.link}`);
    process.exitCode = r.ok ? 0 : 2;
  }
}
