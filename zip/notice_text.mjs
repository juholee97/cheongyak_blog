// 무순위 공고의 모집공고문(청약홈 PDF) 글자를 받아 data/notice_text/<공고번호>.json에 둔다. 「무순위 청약」 페이지가 여기서 신청 지역을 읽는다(zip/lotto.mjs whoOf). 2026-12-27
// node zip/notice_text.mjs --daily                       매일 실행(front.mjs updateInner)이 부른다: 접수가 끝나지 않은 공고 가운데 글자 파일이 없는 것만
// node zip/notice_text.mjs --read 번호… --out 폴더         시험용. 그 폴더에 두고 읽은 지역을 찍는다. 접수가 끝난 공고도 되고, data/notice_text는 건드리지 않는다
// node zip/notice_text.mjs --check                       자체 점검(네트워크 없음)
// 파일 꼴은 posts/notice_terms.mjs와 같다: { no, pdfUrl, fetched, pages: [쪽별 글자] }. 이미 있는 파일은 덮어쓰지 않는다
// 못 받은 공고는 data/notice_text_miss.json { 번호: { name, why, tries, at } } — 하루 한 번, 모두 세 번까지만 다시 해 본다
import { readFile, writeFile, mkdir, mkdtemp, rename, link, rm } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { useApi, isBudgetError } from './guard.mjs';
import { load, records, receiptOf, stateOf } from './apply_data.mjs';
import { whoOf } from './lotto.mjs';
import { ROOT } from '../tistory/common.mjs';

const DIR = join(ROOT, 'data/notice_text'), MISS = join(ROOT, 'data/notice_text_miss.json'), UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';
const PAGE = 'https://www.applyhome.co.kr/', FILE = 'https://static.applyhome.co.kr/ai/aia/getAtchmnfl.do', MB = 2 ** 20, TRIES = 3;
const LIMIT = 180e3, ONE = 85e3; // 전체 3분. 공고 하나가 가장 오래 걸릴 때(화면 20초 + PDF 40초 + 글자 20초 + 쉬기 4초)만큼 남아 있을 때만 새로 시작한다
const kst = () => new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10), wait = (ms) => new Promise((f) => setTimeout(f, ms));
const stop = (m) => Object.assign(new Error(m), { stop: true }); // 막힌 것으로 보이면 남은 공고도 부르지 않는다

// 실제로 쓰는 것들. 점검에서는 바꿔 끼운다
const real = { dir: DIR, miss: MISS, fetch: (...a) => fetch(...a), api: () => useApi('applyhome'), text: pdfText, wait, now: Date.now, log: (l) => console.log(l) };

// 상세 화면에서 그 공고의 모집공고문 주소. 링크 속 번호가 다르면 버리고, 여럿이면 「모집공고문」 단추의 것
export function pickLink(html, no) {
  const all = [...html.matchAll(/<a\b[^>]*?href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map(([, u, t]) => ({ u: u.replace(/&amp;/g, '&'), t: t.replace(/<[^>]+>|\s+/g, '') })).filter((l) => l.u.includes('getAtchmnfl.do'));
  if (!all.length) throw /captcha|보안문자|자동입력|비정상적인 접근/i.test(html) ? stop('청약홈이 확인 화면을 보냄') : new Error('모집공고문 링크 없음');
  const mine = all.filter(({ u }) => { const q = u.startsWith(`${FILE}?`) && new URL(u).searchParams; return q && q.get('houseManageNo') === no && q.get('pblancNo') === no && q.get('atchmnflSeqNo') && q.get('atchmnflSn'); });
  if (!mine.length) throw new Error('모집공고문 링크의 공고번호나 주소가 다름');
  const named = mine.filter((l) => l.t.includes('모집공고문')), us = [...new Set((named.length ? named : mine).map((l) => l.u))];
  if (us.length > 1) throw new Error(`모집공고문 링크가 ${us.length}개라 고르지 못함`);
  return us[0];
}

// 한 번 부르기: 한도 확인 → 요청(시간 제한, 다른 주소로 넘기면 받지 않는다) → 크기를 넘으면 끊는다
async function get(io, url, ms, max, headers) {
  io.api();
  const r = await io.fetch(url, { headers: { 'user-agent': UA, 'accept-language': 'ko-KR,ko;q=0.9', referer: PAGE, ...headers }, redirect: 'manual', signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw ([403, 429].includes(r.status) ? stop : (m) => new Error(m))(`청약홈 응답 ${r.status}`);
  const out = []; let n = 0;
  for await (const c of r.body) { n += c.length; if (n > max) throw new Error(`${max / MB}MB가 넘음`); out.push(c); }
  return Buffer.concat(out);
}
async function pdfText(buf) {
  const dir = await mkdtemp(join(tmpdir(), 'notice-'));
  try {
    const f = join(dir, 'n.pdf'); await writeFile(f, buf);
    const { stdout } = await promisify(execFile)(join(ROOT, 'tools/ocr_venv/Scripts/python.exe'), ['-I', join(ROOT, 'zip/pdf_text.py'), f], { encoding: 'utf8', timeout: 20e3, maxBuffer: 50 * MB, windowsHide: true }).catch((e) => { throw new Error(e.killed ? 'PDF 글자 읽기가 20초를 넘음' : 'PDF 글자를 읽지 못함'); });
    try { return JSON.parse(stdout); } catch { throw new Error('PDF 글자를 읽지 못함'); }
  } finally { await rm(dir, { recursive: true, force: true }).catch(() => {}); }
}

// 공고 하나를 받아 글자까지. 어긋나면 던진다
export async function readNotice(x, io = real) {
  if (!String(x.url).startsWith(PAGE)) throw new Error('청약홈 상세 주소가 아님');
  const pdfUrl = pickLink((await get(io, x.url, 20e3, 5 * MB)).toString('utf8'), x.no);
  await io.wait(2000);
  const buf = await get(io, pdfUrl, 40e3, 30 * MB, { referer: x.url });
  if (buf.subarray(0, 4).toString('latin1') !== '%PDF') throw new Error('받은 것이 PDF가 아님');
  const { pages } = await io.text(buf);
  if (!Array.isArray(pages) || !pages.every((p) => typeof p === 'string')) throw new Error('PDF 글자를 읽지 못함');
  if (pages.join('').replace(/\s/g, '').length < 1000) throw new Error('글자가 거의 없는 PDF(그림으로 된 공고문)');
  return { no: x.no, pdfUrl, fetched: kst(), pages };
}

// 임시 이름으로 다 쓴 뒤 제 이름을 붙인다. 그 사이 다른 작업이 만든 파일이 있으면(EEXIST) 그것을 둔다 — rename은 덮어쓴다
async function save(dir, doc) {
  await mkdir(dir, { recursive: true });
  const f = join(dir, `${doc.no}.json`), t = `${f}.${process.pid}.tmp`;
  try { await writeFile(t, JSON.stringify(doc)); await link(t, f).catch((e) => { if (e.code !== 'EEXIST') throw e; }); } finally { await rm(t, { force: true }); }
}
// 글자 파일의 쪽들. 파일이 없으면 null, 깨졌으면 []
const pagesIn = (dir, no) => readFile(join(dir, `${no}.json`), 'utf8').then((t) => { try { const p = JSON.parse(t).pages; return Array.isArray(p) ? p : []; } catch { return []; } }, (e) => { if (e.code === 'ENOENT') return null; throw e; });
const say = (x, pages, why) => { const who = pages && whoOf(pages.join(' '), x); return { who, line: `  ${x.no} ${x.name} → ${who || `신청 지역을 읽지 못함(${why || (pages.length ? '글자는 있으나 신청 자격 문장을 못 찾음' : '글자 파일이 비었거나 깨짐')})`}` }; };
const whyOf = (e) => (e.name === 'TimeoutError' ? '시간 초과' : e.message === 'fetch failed' || e.message === 'terminated' ? `연결 실패 ${e.cause?.code || ''}`.trim() : String(e.message).split('\n')[0]);

// 무순위 페이지가 「지금 신청할 수 있는」 목록에 두는 공고(zip/hub.mjs contextOf의 OPEN과 같은 조건). 마감이 가까운 것부터
export const openNotices = (recs, today, receipt = {}) => { const at = (x) => receipt[x.no] || receiptOf(x); return recs.filter((x) => x.src === 'remndr' && ['접수 전', '접수 중'].includes(stateOf(x, today, at(x)))).sort((a, b) => (at(a).end < at(b).end ? -1 : at(a).end > at(b).end ? 1 : 0)); };

// 매일: 새로 읽은 공고와 아직 신청 지역을 모르는 공고를 한 줄씩 남긴다(모르는 공고는 접수가 끝날 때까지 날마다)
export async function daily(list, today = kst(), io = real) {
  const miss = JSON.parse(await readFile(io.miss, 'utf8').catch(() => '{}').then((t) => { try { JSON.parse(t); return t; } catch { return '{}'; } })), t0 = io.now(), lines = [];
  let got = 0, calls = 0, halt = '';
  const note = async () => { await writeFile(`${io.miss}.tmp`, JSON.stringify(miss, null, 1)); await rename(`${io.miss}.tmp`, io.miss); };
  for (const x of list) {
    const old = await pagesIn(io.dir, x.no), m = miss[x.no];
    if (old) { const s = say(x, old); if (!s.who) lines.push(s.line); continue; }
    if (m && (m.tries >= TRIES || m.at === today)) { lines.push(say(x, null, `${m.why}, ${m.tries}번 해 봄`).line); continue; }
    if (!halt && io.now() - t0 > LIMIT - ONE) halt = '시간이 모자라 내일 다시';
    if (halt) { lines.push(say(x, null, halt).line); continue; }
    if (calls++) await io.wait(2000);
    try {
      const doc = await readNotice(x, io);
      await save(io.dir, doc); got++; lines.push(say(x, doc.pages).line);
      if (m) { delete miss[x.no]; await note(); }
    } catch (e) {
      const why = whyOf(e);
      if (isBudgetError(e)) halt = '오늘 청약홈 요청 한도를 다 씀'; // 부르지 못한 것이라 횟수로 세지 않는다
      else { if (e.stop) halt = `${why} — 오늘은 더 부르지 않음`; miss[x.no] = { name: x.name, why, tries: (m?.tries || 0) + 1, at: today }; await note(); }
      lines.push(say(x, null, halt || why).line);
    }
  }
  io.log([`무순위 공고문: 접수가 끝나지 않은 ${list.length}건, 새로 읽음 ${got}건, 신청 지역을 모르는 것 ${lines.filter((l) => l.includes('읽지 못함')).length}건`, ...lines].join('\n'));
}

// 시험용: 이미 그 폴더에 받아 둔 공고는 다시 받지 않는다
async function readTo(nos, out, by, io = { ...real, dir: out }) {
  let calls = 0;
  for (const no of nos) {
    const x = by.get(no); if (!x) { io.log(`  ${no} 청약홈 자료에 없는 번호`); continue; }
    try {
      let pages = await pagesIn(out, no);
      if (!pages) { if (calls++) await io.wait(2000); const doc = await readNotice(x, io); await save(out, doc); pages = doc.pages; }
      io.log(say(x, pages).line);
    } catch (e) { io.log(say(x, null, whyOf(e)).line); if (e.stop || isBudgetError(e)) break; }
  }
}

/* ---------- 점검(네트워크 없음) ---------- */
async function check() {
  const assert = (await import('node:assert/strict')).default, { readdir } = await import('node:fs/promises');
  const L = (no, t = '모집공고문 보기', seq = 7) => `<a href="${FILE}?houseManageNo=${no}&amp;pblancNo=${no}&amp;atchmnflSeqNo=${seq}&amp;atchmnflSn=3" class="radius_btn">${t}</a>`, U = (no, seq = 7) => `${FILE}?houseManageNo=${no}&pblancNo=${no}&atchmnflSeqNo=${seq}&atchmnflSn=3`, [A, B, C, D] = ['2026910001', '2026910002', '2026910003', '2026910004'];
  // 링크 고르기: 하나, 여럿(단추 이름으로), 번호가 다름, 다른 누리집, 없음, 못 고름, 확인 화면
  assert.deepEqual([pickLink(L(A), A), pickLink(L(A, '평면도', 8) + L(A) + L(B, '모집공고문 보기', 9), A), pickLink(L(A, '첨부'), A)], [U(A), U(A), U(A)]);
  for (const [h, re] of [[L(B), /번호나 주소가 다름/], [L(A).replace('static.applyhome.co.kr', 'example.com'), /번호나 주소가 다름/], ['<a href="/x">목록</a>', /링크 없음/], ['', /링크 없음/], [L(A) + L(A, '정정 모집공고문', 8), /2개라/]]) assert.throws(() => pickLink(h, A), (e) => re.test(e.message) && !e.stop);
  assert.throws(() => pickLink('<img src="/captcha.do">', A), (e) => e.stop);
  // 목록: 분양 공고와 접수가 끝난 공고는 빼고, 마감이 가까운 것부터. 손으로 적은 접수일이 이긴다
  const X = (no, end, more) => ({ no, src: 'remndr', name: `단지${no.slice(-1)}`, address: '부산광역시 동구', region: '부산', url: `${PAGE}ai/aia/x.do?pblancNo=${no}`, phases: [{ k: 'gen', date: '2026-12-28', ...(end && { end }) }, { k: 'win', date: '2027-01-02' }], ...more });
  const xs = [X(A, '2026-12-30'), X(B), X(C, null, { src: 'apt' })], ids = (l) => l.map((x) => x.no);
  assert.deepEqual([ids(openNotices(xs, '2026-12-27')), ids(openNotices(xs, '2026-12-28')), ids(openNotices(xs, '2026-12-29')), ids(openNotices(xs, '2026-12-31')), ids(openNotices(xs, '2026-12-31', { [B]: { start: '2026-12-31', end: '2026-12-31' } }))], [[B, A], [B, A], [A], [], [B]]);
  const tmp = await mkdtemp(join(tmpdir(), 'notice-check-'));
  try {
    const TEXT = [`입주자모집공고일 현재 전국에 거주하는 무주택세대구성원 ${'가'.repeat(1000)}`], PDF = '%PDF-1.7', R = (b, status = 200) => new Response(b, { status }); let n = 0;
    // page·pdf = 응답을 만드는 함수. 부른 주소와 찍은 줄, 쉰 시간을 모은다
    const lab = async (list, { today = '2026-12-27', page = (no) => R(L(no)), pdf = () => R(PDF), text = async () => ({ pages: TEXT }), api = () => {}, dir = join(tmp, `t${++n}`), now = () => 0 } = {}) => {
      const urls = [], out = [], rests = []; await mkdir(dir, { recursive: true });
      await daily(list, today, { dir, miss: join(dir, 'miss.json'), api, text, now, wait: async (ms) => { rests.push(ms); }, log: (l) => out.push(l), fetch: async (u, o) => { urls.push(u); assert.ok(o.signal && o.redirect === 'manual' && !/Headless/.test(o.headers['user-agent']) && o.headers.referer.startsWith(PAGE)); return (u.startsWith(FILE) ? pdf : page)(new URL(u).searchParams.get('pblancNo')); } });
      return { dir, urls, rests, out: out.join('\n'), files: (await readdir(dir)).filter((f) => f !== 'miss.json').sort(), miss: JSON.parse(await readFile(join(dir, 'miss.json'), 'utf8').catch(() => 'null')) };
    };
    const ok = await lab([X(A), X(B)]); // 평소: 요청 네 번, 사이마다 2초
    assert.deepEqual([ok.urls.length, ok.rests, ok.files, ok.miss], [4, [2000, 2000, 2000], [`${A}.json`, `${B}.json`], null]); assert.match(ok.out, /^무순위 공고문: .*2건, 새로 읽음 2건, 신청 지역을 모르는 것 0건\n {2}2026910001 단지1 → 전국\n/);
    const doc = JSON.parse(await readFile(join(ok.dir, `${A}.json`), 'utf8')); assert.deepEqual([Object.keys(doc), doc.pdfUrl, doc.pages], [['no', 'pdfUrl', 'fetched', 'pages'], U(A), TEXT]);
    const again = await lab([X(A), X(B)], { dir: ok.dir }); assert.deepEqual([again.urls, again.out.split('\n').length], [[], 1]); // 이미 있으면 부르지 않고 한 줄
    // 있는 파일은 깨졌어도 그대로 두고, 읽지 못한 공고는 날마다 알린다
    await writeFile(join(ok.dir, `${C}.json`), '{"pages":['); await writeFile(join(ok.dir, `${D}.json`), JSON.stringify({ pages: ['딴 글'] }));
    const kept = await lab([X(C), X(D)], { dir: ok.dir }); assert.deepEqual([kept.urls, await readFile(join(ok.dir, `${C}.json`), 'utf8')], [[], '{"pages":[']); assert.match(kept.out, /모르는 것 2건\n.*깨짐\)\n.*문장을 못 찾음\)$/);
    await save(ok.dir, { no: A, pages: ['새것'] }); assert.equal(JSON.parse(await readFile(join(ok.dir, `${A}.json`), 'utf8')).pages[0], TEXT[0]); assert.ok(!(await readdir(ok.dir)).some((f) => f.endsWith('.tmp')));
    // 실패: 파일을 만들지 않고 까닭을 남기고, 다음 공고로 간다
    const drop = () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } }); }, slow = () => { throw new DOMException('x', 'TimeoutError'); };
    for (const [opt, why] of [[{ page: () => R('<p>없음</p>') }, /링크 없음/], [{ page: () => R(L(D)) }, /번호나 주소가 다름/], [{ pdf: () => R('<html>오류</html>') }, /PDF가 아님/], [{ pdf: () => R('') }, /PDF가 아님/], [{ pdf: () => R(new Uint8Array(31 * MB)) }, /30MB가 넘음/], [{ page: () => R('', 500) }, /응답 500/], [{ page: () => new Response(null, { status: 302 }) }, /응답 302/], [{ page: drop }, /연결 실패 ECONNRESET/], [{ pdf: slow }, /시간 초과/], [{ text: async () => ({ pages: ['- 1 -', '- 2 -'] }) }, /글자가 거의 없는/], [{ text: async () => ({}) }, /읽지 못함/], [{ text: async () => JSON.parse('{"pag') }, /JSON/]]) {
      const r = await lab([X(A), X(B)], opt); assert.deepEqual([r.files, r.miss[A].tries, r.miss[A].at, r.miss[A].name, Object.keys(r.miss).length], [[], 1, '2026-12-27', '단지1', 2]); assert.match(r.miss[A].why, why); assert.match(r.out, /새로 읽음 0건, 신청 지역을 모르는 것 2건\n.*신청 지역을 읽지 못함\(/);
    }
    // 하루 한 번, 모두 세 번. 네 번째 날부터는 부르지 않지만 줄은 남는다. 받으면 목록에서 지운다
    const bad = { page: () => R('', 500) }, d1 = await lab([X(A)], bad), run = (today, opt = bad) => lab([X(A)], { ...opt, today, dir: d1.dir });
    assert.equal((await run('2026-12-27')).urls.length, 0); await run('2026-12-28'); const d3 = await run('2026-12-29'), d4 = await run('2026-12-30'); assert.deepEqual([d3.miss[A].tries, d4.urls.length, d4.miss[A].tries], [3, 0, 3]); assert.match(d4.out, /읽지 못함\(청약홈 응답 500, 3번 해 봄\)/);
    const e1 = await lab([X(A)], bad), e2 = await lab([X(A)], { dir: e1.dir, today: '2026-12-28' }); assert.deepEqual([e2.files, e2.miss], [[`${A}.json`], {}]);
    // 막힘: 남은 공고는 부르지 않는다. 한도: 횟수로 세지 않는다. 시간: 새로 시작하지 않는다
    for (const page of [() => R('', 403), () => R('', 429), () => R('<div>보안문자를 입력하세요</div>')]) { const r = await lab([X(A), X(B)], { page }); assert.deepEqual([r.urls.length, Object.keys(r.miss)], [1, [A]]); assert.match(r.out, /더 부르지 않음\)\n.*더 부르지 않음\)$/); }
    let left = 2; const over = await lab([X(A), X(B), X(C)], { api: () => { if (!left--) throw new Error('API_BUDGET:applyhome'); } }); assert.deepEqual([over.files, over.urls.length, over.miss], [[`${A}.json`], 2, null]); assert.match(over.out, /한도를 다 씀\)\n.*한도를 다 씀\)$/);
    let clock = 0; const late = await lab([X(A), X(B)], { now: () => (clock += 60e3) }); assert.deepEqual([late.files.length, late.miss], [1, null]); assert.match(late.out, /시간이 모자라/);
    await writeFile(join(ok.dir, 'miss.json'), '{"깨'); assert.equal((await lab([X('2026910005')], { ...bad, dir: ok.dir })).miss['2026910005'].tries, 1);
    // 진짜 PDF 읽기: 한 쪽짜리를 만들어 넣는다(파이썬이 도는지, 임시 폴더가 남지 않는지)
    const S = 'BT /F1 12 Tf 20 100 Td (Hello   notice) Tj ET', objs = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>', `<</Length ${S.length}>>stream\n${S}\nendstream`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'];
    assert.deepEqual((await pdfText(Buffer.from(`%PDF-1.4\n${objs.map((o, i) => `${i + 1} 0 obj${o}endobj\n`).join('')}trailer<</Root 1 0 R/Size 6>>\n%%EOF`))).pages, ['Hello notice']);
    await assert.rejects(pdfText(Buffer.from('%PDF 깨진 파일')), /PDF 글자를 읽지 못함/);
  } finally { await rm(tmp, { recursive: true, force: true }); }
  console.log('notice_text 점검 통과');
}

if (process.argv[1]?.endsWith('notice_text.mjs')) {
  const a = process.argv.slice(2);
  if (a.includes('--check')) await check();
  else if (a.includes('--daily')) { const today = kst(), cfg = JSON.parse(await readFile(join(ROOT, 'zip/hubs/lotto.json'), 'utf8')); await daily(openNotices(records(await load()), today, cfg.receipt), today); }
  else if (a.includes('--read')) {
    const out = a.includes('--out') && a[a.indexOf('--out') + 1], nos = a.filter((v) => /^\d{10}$/.test(v));
    if (!out || !nos.length || resolve(out).toLowerCase() === resolve(DIR).toLowerCase()) { console.log('사용: node zip/notice_text.mjs --read 번호… --out 폴더 (data/notice_text는 안 됨)'); process.exitCode = 1; } else await readTo(nos, resolve(out), new Map(records(await load()).map((x) => [x.no, x])));
  } else console.log('사용: node zip/notice_text.mjs --daily | --read 번호… --out 폴더 | --check');
}
