// 글 화면 점검: node preview/post.check.mjs [--shots] — preview/serve.mjs --check가 부른다(1분 안).
// 스킨 파일(style.css·images/post.js)로 표본 글(post.sample.mjs)·주간 글·공지를 그려 ① 글자가 그대로인지 ② 360·390·1100px 가로 넘침 ③ 칸·표 종류 ④ 계산기 자리·동작 ⑤ 글이 아닌 화면에 새지 않는지를 본다.
// 발행 글 63편 전체는 preview/redesign_20261224/b/check.mjs(받아 둔 snap/이 있을 때만).
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const BASE = 'http://localhost:5178', fails = [];
const ok = (c, m) => { if (!c) fails.push(m); };
const alive = () => fetch(`${BASE}/post-sample`).then((x) => x.ok, () => false);
let server = null;
if (!(await alive())) {
  server = spawn(process.execPath, [fileURLToPath(new URL('./serve.mjs', import.meta.url))], { stdio: 'ignore' });
  for (let i = 0; i < 50 && !(await alive()); i++) await new Promise((x) => setTimeout(x, 200));
}
const OUT = new URL('unslop/out/', import.meta.url), shots = process.argv.includes('--shots');
if (shots) await mkdir(OUT, { recursive: true });
const browser = await chromium.launch();
try {
  const page = await browser.newPage(), errors = [], asked = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.text().includes('[post.js]')) errors.push(m.text()); });
  page.on('request', (r) => asked.push(new URL(r.url()).pathname));
  await page.route(/^https?:\/\/(?!localhost)/, (x) => x.abort());
  // 계산기·스크립트를 뺀 글 전체의 글자(빈칸까지)
  const text = () => page.evaluate(() => [...document.querySelectorAll('.post > :not(script)')].map((x) => { const c = x.cloneNode(true); const w = document.createTreeWalker(c, 4), out = []; for (let n; (n = w.nextNode());) if (!n.parentNode.closest('[class^="cy-"],script,style')) out.push(n.nodeValue); return out.join(''); }).join('|'));
  const over = () => page.evaluate(() => {
    const W = innerWidth, out = [];
    if (document.documentElement.scrollWidth > W) out.push(`화면 ${document.documentElement.scrollWidth - W}px`);
    document.querySelectorAll('.contents_style .contents_style :is(td, th, p, li)').forEach((e) => {
      if (e.closest('[class^="cy-"], .pb-slide, thead') || !e.getBoundingClientRect().width) return;
      if (e.getBoundingClientRect().right > W + 1 || e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline') out.push('「' + e.textContent.trim().slice(0, 14) + '」');
    });
    return out;
  });

  const WANT = { // 화면마다 꼭 있어야 하는 것 / 없어야 하는 것
    'post-sample': [['.post.pb.pb-split', '.pb-ans .pb-num', '.pb-lead', '.pb-toc .pb-more', '.pb-grid.pb-c4.pb-right', '.pb-kv.pb-side', '.pb-kv.pb-fig', '.pb-kv.pb-stack', '.pb-step .pb-no', '.pb-rec', '.pb-slide > .pb-wide', '.pb-exs > .pb-ex:nth-child(2) .pb-no-r', '.pb-pt .pb-first', '.pb-faq .pb-qa:nth-of-type(2) .pb-q', '.pb-rel', '.pb-tail .pb-src > .pb-src-h:first-child + a', '.post-title .pb-sub', '.blog.pb-two > .pb-rail li:nth-child(8)'], []],
    'post-notip': [['.post.pb.pb-noans', '.pb-lead', '.pb-toc'], ['.pb-ans']],
    'post-weekly': [['.post.pb', '.pb-stat', '.pb-list'], []],
    'post-notice': [['.post.pb.pb-noans', '.pb-kv'], ['.post-cat', '.pb-ans', '.pb-rail']],
  };
  for (const [name, [has, no]] of Object.entries(WANT)) {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${BASE}/${name}?js=0`); const plain = await text();
    ok(!(await page.$('.pb')), `${name}: ?js=0인데 post.js가 돎`);
    ok(!(await over()).some((x) => x.startsWith('화면')), `${name}: 스크립트 없이 화면이 옆으로 넘침`);
    await page.goto(`${BASE}/${name}`);
    await page.waitForFunction(() => !document.querySelector('.pb-ans') || document.querySelector('.pb-ans .pb-num'), null, { timeout: 5000 }).catch(() => fails.push(`${name}: 답 안 숫자 강조 없음`));
    ok((await text()) === plain, `${name}: post.js가 글자를 바꿈`);
    for (const s of has) ok(await page.$(s), `${name}: ${s} 없음`);
    for (const s of no) ok(!(await page.$(s)), `${name}: ${s}가 있으면 안 됨`);
    for (const width of [360, 390, 1100]) {
      await page.setViewportSize({ width, height: 844 });
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const o = await over(); ok(!o.length, `${name} ${width}: 넘침 ${o.slice(0, 3).join(' ')}`);
      if (shots) await page.screenshot({ path: fileURLToPath(new URL(`${name}_${width}.png`, OUT)), fullPage: true });
    }
  }

  // 순서 상자 펼치기
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${BASE}/post-sample`);
  const seen = () => page.$$eval('.pb-toc li', (es) => es.filter((e) => e.getClientRects().length).length);
  const a = await seen(); await page.click('.pb-more'); ok(a === 4 && (await seen()) === 8, `순서 상자: ${a}개 → ${await seen()}개(4 → 8이어야)`);

  // 계산기: 도입 뒤, 순서 상자 앞. 안쪽 글자 모양은 스킨의 본문 값(16px/1.8) 그대로. 값을 바꾸면 결과가 바뀐다
  await page.goto(`${BASE}/post-calc`); await page.waitForSelector('.cy-calc .cy2-out');
  const at = await page.evaluate(() => { const c = document.querySelector('.cy-calc'), s = getComputedStyle(c); let e = c.nextElementSibling; while (e?.classList.contains('cy-live')) e = e.nextElementSibling; return [c.previousElementSibling?.className, e?.className.split(' ').includes('pb-toc'), c.closest('.pb-sec') === null, s.fontSize, s.lineHeight, s.letterSpacing].join(' '); });
  ok(at === 'pb-lead true true 16px 28.8px normal', `계산기 자리·모양: ${at}`);
  const b = await page.innerText('.cy-calc'); await page.fill('.cy-calc [data-k="rate"]', '3'); await page.waitForTimeout(100); ok(b !== (await page.innerText('.cy-calc')), '계산기: 값을 바꿔도 결과가 그대로');

  // 「자격 확인」은 글·홈·목록 모두 아래 막대의 넷째 칸. 홈·목록은 post.js를 부르지 않고 home.js가 목록 제목을 손질한다
  const bar = () => page.evaluate(() => { const r = document.querySelector('.cy-remote')?.getBoundingClientRect(), t = document.querySelector('.m-tabbar'); return r ? [getComputedStyle(t).paddingRight, Math.round(r.top) >= Math.round(t.getBoundingClientRect().top)].join(' ') : '없음'; });
  await page.goto(`${BASE}/post-sample`); const inPost = await bar(); ok(/^97\.5px true$/.test(inPost), `글: 아래 막대 넷째 칸 ${inPost}`);
  for (const path of ['/', '/category/x']) {
    asked.length = 0; await page.goto(BASE + path); const v = await bar();
    ok(/^97\.5px true$/.test(v), `${path}: 아래 막대 넷째 칸 ${v}`);
    ok(!asked.some((u) => u.endsWith('/post.js')) && !(await page.$('.pb, .pb-rail, html.pb-on')), `${path}: 글이 아닌데 post.js가 돎`);
    const l = await page.evaluate(() => { const c = [...document.querySelectorAll('.blog-main .post-grid .card')]; return { n: c.length, done: c.filter((e) => e.dataset.k && e.querySelector('.title .hm-a')).length, img: c.filter((e) => [...e.querySelectorAll('img')].some((i) => i.offsetHeight)).length, over: document.documentElement.scrollWidth - document.documentElement.clientWidth, tiles: document.querySelectorAll('.hm-panel .tile').length, find: document.querySelectorAll('.hm-find a').length, receipt: document.querySelector('.hm-panel [data-hero="receipt"]')?.textContent || '' }; });
    ok(l.n > 0 && l.done === l.n && !l.img && l.over <= 0, `${path}: 글 목록 ${JSON.stringify(l)}`);
    if (path === '/') ok(l.tiles === 17 && l.find === 4 && /^\d/.test(l.receipt), `홈: 남색 판·먼저 볼 글 ${JSON.stringify(l)}`);
  }
  // 쪽 번호가 가장 긴 가운데 쪽(이전 + 7칸 + 다음)에서도 옆으로 밀리지 않는다
  for (const w of [360, 390]) {
    await page.setViewportSize({ width: w, height: 844 });
    const over = await page.evaluate(() => { document.querySelector('.paging').innerHTML = '<a class="prev ">‹ 이전</a>' + [1, 2, 3, 4, 5, 6, 7].map((n) => `<a class="num"><span${n === 4 ? ' class="selected"' : ''}>${n}</span></a>`).join('') + '<a class="next ">다음 ›</a>'; return document.documentElement.scrollWidth - document.documentElement.clientWidth; });
    ok(over <= 0, `쪽 번호 7칸 ${w}px: 가로 넘침 ${over}`);
  }
  if (errors.length) fails.push('오류: ' + [...new Set(errors)].join(' / '));
} finally {
  await browser.close();
  server?.kill();
}
if (fails.length) { console.log('  글 화면 점검 실패\n   - ' + fails.join('\n   - ')); process.exit(1); }
console.log('  글 화면(post.js) 점검 통과: 표본 글·한 줄 팁 없는 글·주간 글·공지, 360·390·1100px, 계산기 자리, 홈·목록 제목과 아래 막대');
