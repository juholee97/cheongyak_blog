// 첫 화면 합친 안: 시안 A(그림이 이끄는 화면) + 시안 B의 올해 경쟁률 그래프. 문구는 ../copy.md 그대로. 숫자는 모두 zip/home.mjs·zip/apply_data.mjs에서 가져온다. 여기서 적은 숫자는 없다.
// node preview/home_20261224/c/build.mjs                     index.html
// node preview/home_20261224/c/build.mjs --case few|none|bare  few: 열린 공고 3건 · none: 0건 · bare: 그림 없는 주 → case_<이름>.html
// node preview/home_20261224/c/build.mjs --date YYYY-MM-DD   그날 기준
// node preview/home_20261224/c/build.mjs --shot [--case …]   390·768·1024·1400 폭 화면, 넘침·누르는 크기·글자 대비 점검
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { esc } from '../../../posts/weekly.mjs';
import { rateText } from '../../../zip/hub.mjs';
import { baseName, receiptOf } from '../../../zip/apply_data.mjs';
import { liveDeep } from '../../../zip/post.mjs';
import { loadRetired } from '../../../zip/wp.mjs';
import { REGIONS, context, openList, priceOf, ratedOf, regionStats, shortNames, leftSum, yearOf, yearStats, lintHtml, n, sum, addDays, md, dot, dow, price, inRegion, placeOf, kindOf, cut, dayText } from '../../../zip/home.mjs';

const DIR = fileURLToPath(new URL('.', import.meta.url)), ROOT = join(DIR, '../../..'), PHOTOS = join(DIR, '../photos');
const URLS = { hub: (k) => `../../rebuild_20261224/${k}.html`, results: '../../rebuild_20261224/results.html' }, SITE = 'https://auleezip.com';
const SKIP = new Set(['2026910280', '2026910283', '2026910281']); // 지도 2장, 글자표가 붙은 그림 1장
const SOFT = new Set(['2026000610']); // 1600px이지만 흐려서 화면 폭 가득은 쓰지 않는다
const args = process.argv.slice(2), val = (k) => (args.includes(k) ? args[args.indexOf(k) + 1] : undefined);

/* ---------- 그림 ---------- */
async function pictures(all, chrome) {
  const views = JSON.parse(await readFile(join(ROOT, 'data/zip_views.json'), 'utf8')), src = new Map();
  for (const [no, v] of Object.entries(views)) if (v.file && !SKIP.has(no)) src.set(no, { file: join(ROOT, v.file), label: v.label || '조감도', site: v.site || (/lh\.or\.kr/.test(v.page || '') ? 'LH 청약플러스 공고' : '분양 홈페이지') });
  const idx = existsSync(join(PHOTOS, 'index.json')) ? JSON.parse(await readFile(join(PHOTOS, 'index.json'), 'utf8')) : {};
  for (const [no, v] of Object.entries(idx)) {
    const file = v?.file && [join(PHOTOS, v.file), join(ROOT, v.file)].find(existsSync);
    if (file && !SKIP.has(no)) src.set(no, { file, label: v.label || '조감도', site: v.site || '분양 홈페이지', fresh: true });
  }
  // 무순위로 다시 나온 공고는 같은 단지의 앞 공고 그림을 쓴다(이름과 시·도가 같을 때만)
  const byNo = new Map(all.map((x) => [x.no, x])), key = (x) => `${x.region}|${baseName(x.name)}`, same = new Map();
  for (const no of src.keys()) if (byNo.has(no)) same.set(key(byNo.get(no)), no);
  const done = new Map();
  // 크기를 재고 화면용 사본(폭 1600·900·480, 키우지 않음)을 만든다. 워드프레스는 올릴 때 이 크기들을 스스로 만든다
  const load = async (no) => {
    if (done.has(no)) return done.get(no);
    const s = src.get(no), at = (await stat(s.file)).mtimeMs, metaFile = join(DIR, 'img', `${no}.json`);
    let m = existsSync(metaFile) ? JSON.parse(await readFile(metaFile, 'utf8')) : null;
    if (m?.at !== at) {
      const page = await chrome(), data = `data:image/jpeg;base64,${(await readFile(s.file)).toString('base64')}`;
      const out = await page.evaluate(async (d) => {
        const im = new Image(); im.src = d; await im.decode();
        const W = im.naturalWidth, H = im.naturalHeight, files = [];
        for (const w of [...new Set([1600, 900, 480].map((k) => Math.min(k, W)))]) { const c = document.createElement('canvas'); c.width = w; c.height = Math.round((H * w) / W); const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, c.width, c.height); files.push([w, c.height, c.toDataURL('image/jpeg', 0.8)]); }
        return { W, H, files };
      }, data);
      await mkdir(join(DIR, 'img'), { recursive: true });
      for (const [w, , d] of out.files) await writeFile(join(DIR, 'img', `${no}-${w}.jpg`), Buffer.from(d.split(',')[1], 'base64'));
      m = { at, W: out.W, H: out.H, sizes: out.files.map(([w, h]) => [w, h]) };
      await writeFile(metaFile, JSON.stringify(m));
    }
    const p = { ...s, ...m, no, credit: `${s.label} · ${s.site}` };
    done.set(no, p);
    return p;
  };
  return { has: (x) => src.has(x.no) || same.has(key(x)), of: async (x) => { const no = src.has(x.no) ? x.no : same.get(key(x)); return no ? load(no) : null; }, load, nos: [...src.keys()], byNo };
}
// sizes: 화면에서 차지하는 폭. first만 먼저 받고 나머지는 늦게 받는다
const img = (p, alt, sizes, first) => { const [w, h] = p.sizes[0]; return `<img src="img/${p.no}-${p.sizes.at(-2)?.[0] || w}.jpg" srcset="${p.sizes.map(([k]) => `img/${p.no}-${k}.jpg ${k}w`).join(', ')}" sizes="${sizes}" width="${w}" height="${h}" alt="${esc(alt)}"${first ? ' fetchpriority="high"' : ' loading="lazy" decoding="async"'}>`; };

/* ---------- 낱말 ---------- */
const BAN = ['곳이 청약을', '열린 공고', '열립니다', '미달했습니다', '모집보다 적', '맨 위에 소개한', '2순위 뒤',
  '맨 위에서 소개한', '지금 확인할 소식', '오늘 마감', '이렇게 갈렸는지', '결과가 궁금했던', '물량부터 달랐', '한 달, 청약', '세대가 남은 곳', '청약을 앞둔', '최근 분양한', '이렇게 정리했습니다', '전국 청약 결과', '공고별 결과']; // copy.md에서 쓰지 않기로 한 말
const bl = (s) => s.replace(/(\d)\s*BL(?![A-Za-z])/g, '$1블록'); // 「A35BL」 → 「A35블록」
const keep =(t) => esc(t).replace(/\S+-\S+/g, (m) => nw(m)); // 「A-17블록」이 줄 끝에서 갈리지 않게
const nw = (t) => `<span class="nw">${t}</span>`;
const blockOf = (s) => s.match(/^(.*\S)\s+([A-Z]{1,3}-?\d+(?:-\d+)?)\s*(?:BL|블록)$/); // 「힐스테이트 고덕엘리스트 A35BL」 → 이름과 블록
const eok = (v, more) => { const e = Math.floor(v / 1e4), r = Math.round(v % 1e4); return `<b>${e}억</b>${r || more ? ` <span>${r ? `${n(r)}만` : ''}${more ? '~' : ''}</span>` : ''}`; };
const share = (l) => (l.length ? l.filter((x) => x.under).length / l.length : 0), pc = (l) => `${Math.round(share(l) * 100)}%`, GAP = 0.15; // 미달 비율. 15%포인트 넘게 벌어질 때만 비교해 말한다

/* ---------- 올해 경쟁률 그래프(시안 B에서 옮김) ---------- */
// 그해 결과가 100건이 안 되면(해가 바뀐 뒤 몇 달) 지난해를 그린다. 그때는 「올해」 대신 「2026년」
const yearWord = (y, today) => (y === +today.slice(0, 4) ? '올해' : `${y}년`);
const allWord = (today) => `${yearWord(yearOf(today), today)} 청약 결과 모두 보기`; // 결과 페이지로 가는 두 링크의 글자
function periodOf(all, today) {
  const rated = ratedOf(all, today), y = +today.slice(0, 4), of = (k) => rated.filter((x) => x.date.startsWith(String(k))), now = of(y);
  const [k, list] = now.length >= 100 ? [y, now] : [y - 1, of(y - 1)];
  return { list, rated, y: k, old: of(2020), when: yearWord(k, today), said: k === y ? '올해 발표된' : `${k}년에 발표된` };
}
// 가로축은 1순위 경쟁률의 로그 눈금. 0.1자리마다 한 칸(1대 1이 칸의 경계에 딱 온다). 0.01보다 낮은 곳은 맨 끝 한 칸에 모은다
const FLOOR = -20, binOf = (r) => (r < 0.01 ? FLOOR - 1 : Math.floor(Math.log10(r) * 10 + 1e-9)), rateWord = (x) => rateText(x.first.rate), keyOf = (x) => REGIONS.find((g) => inRegion(g, x))?.key;
// 그림에 이름을 적을 곳. 규칙으로 고른다: 최고, 수도권 밖 최고, 가장 많이 모집한 곳, 가장 많이 남은 곳, 1천 세대 넘는 곳 가운데 최저
function telling(list) {
  const top = (l, f) => [...l].sort((a, b) => f(b) - f(a))[0], out = new Map(), put = (x, note) => x && !out.has(x.no) && out.set(x.no, { x, note });
  const sup = (x) => `${nw(`${n(x.first.sup)}세대 모집에`)} ${nw(`${n(x.first.req)}건 신청`)}`;
  put(top(list, (x) => x.first.rate), sup);
  put(top(list.filter((x) => !['서울', '경기', '인천'].includes(x.region)), (x) => x.first.rate), sup);
  put(top(list, (x) => x.first.sup), sup);
  put(top(list.filter((x) => x.first.left), (x) => x.first.left), (x) => `${nw('2순위까지 받고도')} ${nw(`${n(x.first.left)}세대 남음`)}`);
  put(top(list.filter((x) => x.first.sup >= 1000), (x) => -x.first.rate), sup);
  return out;
}
function marks(list, names) {
  const hi = Math.max(...list.map((x) => binOf(x.first.rate)), 10), bins = [], tell = telling(list);
  for (let b = FLOOR - 1; b <= hi; b++) bins.push({ b, l: list.filter((x) => binOf(x.first.rate) === b).sort((p, q) => tell.has(p.no) - tell.has(q.no) || p.first.rate - q.first.rate) });
  const size = (i) => bins[i]?.l.length || 0, N = bins.length, most = Math.max(...bins.map((q) => q.l.length));
  const TICK = { [-20]: '0.01', [-10]: '0.1', 0: '1', 10: '10', 20: '100', 30: '1,000' };
  // 이름표 자리: 높은 경쟁률부터, 왼쪽·오른쪽 가운데 기둥이 낮은 쪽. 이미 놓은 이름표와 겹치는 쪽은 피한다
  const W = 7, put = new Map();
  for (let i = N - 1; i >= 0; i--) {
    if (!bins[i].l.some((x) => tell.has(x.no))) continue;
    const opt = [[i, i + W - 1, false], [i - W + 1, i, true]].filter(([a, z]) => a >= 0 && z < N).map(([a, z, end]) => ({ a, z, end, h: Math.max(...bins.slice(a, z + 1).map((q) => q.l.length)), bad: [...put.values()].some((o) => a <= o.z && o.a <= z) }));
    put.set(i, opt.sort((p, q) => p.bad - q.bad || p.h - q.h)[0]);
  }
  const cols = bins.map(({ b, l }, i) => {
    const t = l.map((x) => tell.get(x.no)).find(Boolean), at = put.get(i);
    // --c: 넓은 화면에서 옆 기둥을 넘을 높이, --p: 휴대폰에서 위아래 줄보다 오른쪽으로 비킬 칸 수
    const near = Math.max(...(b === 0 ? [0, 1, 2, 3] : [-2, -1, 0, 1, 2]).map((k) => size(i + k)));
    const lb = t ? `<span class="hr-lb${at.end ? ' e' : ''} r-${keyOf(t.x) || 'o'}" style="--c:${at.h - l.length};--p:${near - l.length};--l:${l.length}"><b>${esc(names.get(t.x.no))}</b> <em>${rateWord(t.x)}</em> <small>${t.note(t.x)}</small></span>` : '';
    return `<div class="hr-c${b < 0 ? ' u' : ''}${b === 0 ? ' one' : ''}"${TICK[b] ? ` data-k="${TICK[b]}"` : ''}>${l.map((x) => `<i class="r-${keyOf(x) || 'o'}${tell.has(x.no) ? ' tl' : ''}" data-t="${esc(names.get(x.no))}, ${rateWord(x)}"></i>`).join('')}${lb}</div>`;
  }).join('');
  return { cols, N, most, tell, one: bins.findIndex((q) => q.b === 0) };
}
const underOf = (l) => l.filter((x) => x.under).length;
const loud = (l) => l.length >= 20 && underOf(l) * 2 >= l.length && underOf(l) < l.length; // 지역 문구에 「무려 n%」를 쓰는 경우
// 큰 문구(copy.md 3). 노란색은 미달을 말하는 숫자에만
function rateHead({ when, said }, name, list) {
  const u = underOf(list), N = list.length, pct = Math.round((u / N) * 100), y = (t, josa = '') => nw(`<em>${t}</em>${josa}`); // 숫자와 조사가 줄 끝에서 갈리지 않게
  if (!name) return u * 2 >= N ? `${said} 분양 공고, ${y(`무려 ${pct}%`, '가')} 1순위에서 미달되었습니다` : `${said} 분양 공고 ${n(N)}건 가운데 ${y(`${n(u)}건`, '이')} 1순위에서 미달되었습니다`;
  if (!N) return `${when} ${name} 분양 공고 가운데 경쟁률이 공개된 곳은 없습니다`; // copy.md에 없는 경우
  if (N === 1) return `${when} ${name} 분양 공고는 1건이었고, 1순위에서 ${u ? '미달되었습니다' : '모집을 채웠습니다'}`;
  if (!u) return `${when} ${name} 분양 공고 ${n(N)}건, 1순위에서 미달된 곳은 없었습니다`;
  if (u === N) return `${when} ${name} 분양 공고 ${n(N)}건, ${y('모두')} 1순위에서 미달되었습니다`;
  if (loud(list)) return `${when} ${name} 분양 공고, ${y(`무려 ${pct}%`, '가')} 1순위에서 미달되었습니다`;
  return `${when} ${name} 분양 공고 ${n(N)}건 가운데 ${y(`${n(u)}건`, '이')} 1순위에서 미달되었습니다`;
}
function rateSay(name, list, names, old) {
  const tap = ' <span class="ln">지역을 누르면 그 지역 결과만 볼 수 있습니다.</span>';
  if (!name && underOf(list) * 2 < list.length) return `접수가 끝나 경쟁률이 공개된 공고만 세었습니다.${tap}`;
  if (!name) return `접수가 끝나 경쟁률이 공개된 공고 ${n(list.length)}건 가운데 ${n(underOf(list))}건은 1순위 신청이 모집 세대수에 미치지 못했습니다.${old.length && share(list) - share(old) >= GAP ? ` 2020년에는 이런 공고가 ${pc(old)}였습니다.` : ''} 1순위에서 미달되면 2순위 신청을 받고, 그래도 남은 세대는 무순위 공고로 다시 나오기도 합니다.${tap}`;
  if (!list.length) return '';
  const cnt = loud(list) ? `${n(list.length)}건 가운데 ${n(underOf(list))}건입니다. ` : '';
  const l = [...list].sort((a, b) => b.first.rate - a.first.rate), t = (x) => `<b>${keep(names.get(x.no))}</b>`, v = (x) => nw(rateWord(x));
  return l.length === 1 ? `${t(l[0])}의 1순위 경쟁률은 ${v(l[0])}입니다.` : `${cnt}경쟁률이 가장 높았던 곳은 ${t(l[0])}(${v(l[0])}), 가장 낮았던 곳은 ${t(l.at(-1))}(${v(l.at(-1))})입니다.`;
}
function chart(cx) {
  const { all, today, urls } = cx, per = periodOf(all, today), { list, when, said } = per, names = new Map([...shortNames(list)].map(([k, v]) => [k, bl(v)]));
  if (!list.length) return { html: '', list, heads: [], when };
  const m = marks(list, names), views = [{ key: 'all', name: '', list }, ...REGIONS.map((g) => ({ key: g.key, name: g.name, list: list.filter((x) => inRegion(g, x)) }))];
  const alt = `${said} 분양 공고 ${list.length}건의 1순위 경쟁률 분포. 1대 1 미만 ${underOf(list)}건, 1대 1 이상 ${list.length - underOf(list)}건. ${[...m.tell.values()].map(({ x }) => `${names.get(x.no)} ${rateWord(x)}`).join(', ')}.`;
  const EDGE = [[0, 0.1, '0.1대 1 미만'], [0.1, 0.5, '0.1 이상 0.5 미만'], [0.5, 1, '0.5 이상 1 미만'], [1, 5, '1 이상 5 미만'], [5, 20, '5 이상 20 미만'], [20, 100, '20 이상 100 미만'], [100, 1e9, '100대 1 이상']];
  const bands = EDGE.map(([a, b, t]) => [t, list.filter((x) => x.first.rate >= a && x.first.rate < b).length]);
  assert.equal(sum(bands, (b) => b[1]), list.length);
  const Y = list[0].date.slice(0, 4), other = all.filter((x) => x.src === 'apt' && !x.rent && !x.presale && x.date.startsWith(Y) && x.special !== '일반' && x.first && receiptOf(x).end < today).length;
  const heads = views.map((v) => [v.name || '전국', rateHead(per, v.name, v.list)]);
  const html = `<section class="hr" id="rate" aria-labelledby="hp-rate">
<div class="hr-say">${views.map((v, i) => `<div class="hr-x x-${v.key}"><${i ? 'p' : 'h2 id="hp-rate"'} class="hr-hl">${heads[i][1]}</${i ? 'p' : 'h2'}><p class="hr-sb">${rateSay(v.name, v.list, names, per.old)}</p></div>`).join('')}</div>
<fieldset class="hr-pick"><legend>지역 고르기</legend>${views.map((v, i) => `<label${i ? '' : ' class="all"'}><input type="radio" name="hp-r" id="hp-r-${v.key}"${i ? '' : ' checked'}><span>${(v.name || '전국').replace('·', '<wbr>·')}</span></label>`).join('')}</fieldset>
<div class="hr-pl" role="img" aria-label="${esc(alt)}" style="--n:${m.N};--k:${m.one};--h:${m.most}"><div class="hr-cs">${m.cols}</div>${['lo', 'hi'].map((s) => `<div class="hr-ct ${s}">${views.map((v) => { const u = underOf(v.list); return `<span class="hr-x x-${v.key}"><b>${n(s === 'lo' ? u : v.list.length - u)}</b>${s === 'lo' ? '1순위 미달' : '1대 1 이상'}</span>`; }).join('')}</div>`).join('')}</div>
<div class="hr-un"><p>한 칸은 공고 하나를 뜻합니다. 경쟁률은 1순위 신청 건수를 일반공급 세대수로 나눈 값입니다. 그래프에서는 눈금을 하나 넘어갈 때마다 경쟁률이 10배씩 커집니다.${other ? ` 조합원 취소분이나 지분적립형처럼 조건이 다른 공고 ${n(other)}건은 넣지 않았습니다.` : ''}</p>
<div><details class="hp-note"><summary>경쟁률별 공고 수 보기</summary><dl>${bands.map(([t, c]) => `<div><dt>${t}</dt><dd>${n(c)}건</dd></div>`).join('')}</dl></details><a href="${esc(urls.results)}">${allWord(today)}</a></div></div>
</section>`;
  return { html, list, heads: heads.map(([k, t]) => [k, t.replace(/<[^>]+>/g, '')]), when };
}
// 칸 수 = 공고 수, 왼쪽(노랑) = 미달 수, 지역별 칸 수 = 자료의 공고 수
function checkChart({ html, list }, css) {
  if (!list.length) return;
  const plot = html.slice(html.indexOf('class="hr-cs"'), html.indexOf('class="hr-ct lo"')), count = (s) => (s.match(/<i /g) || []).length, low = plot.split('class="hr-c one"')[0], s = yearStats(list);
  assert.equal(count(plot), list.length); assert.equal(count(low), s.under); assert.equal(count(plot) - count(low), s.n - s.under);
  for (const g of REGIONS) {
    const l = list.filter((x) => inRegion(g, x)), of = (t) => (t.match(new RegExp(`<i class="r-${g.key}[ "]`, 'g')) || []).length;
    assert.equal(of(plot), l.length, g.key); assert.equal(of(low), underOf(l), g.key); assert.ok(css.includes(`#hp-r-${g.key}:checked`), `CSS에 없는 지역 ${g.key}`);
    assert.ok(html.includes(`<span class="hr-x x-${g.key}"><b>${n(underOf(l))}</b>1순위 미달`) && html.includes(`<span class="hr-x x-${g.key}"><b>${n(l.length - underOf(l))}</b>1대 1 이상`), g.key);
  }
  console.log(`그래프: 칸 ${count(plot)}개, 1순위 미달 ${count(low)}, 1대 1 이상 ${count(plot) - count(low)}, 지역별 수 자료와 같음`);
}

/* ---------- 이슈 글 ---------- */
// ../notes.json: 때때로 올리는 이슈 글. 공개된 글만 적는다. today <= until인 것만, 새 글부터 세 건까지
// !!! 지금 든 것은 예시("sample": true, 갈 곳 없는 "#news")다. 미리보기 전용 — 사이트에 올리는 코드로 옮길 때 반드시 false로 바꾼다. false면 예시가 하나라도 있을 때 멈춘다
const PREVIEW_ALLOW_SAMPLE_NOTES = true;
async function loadNotes(today) {
  const all = JSON.parse(await readFile(join(DIR, '../notes.json'), 'utf8')), on = all.filter((x) => today <= x.until).sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 3), fake = on.filter((x) => x.sample).length;
  assert.ok(PREVIEW_ALLOW_SAMPLE_NOTES || !all.some((x) => x.sample), 'notes.json에 예시 글이 있음 — 사이트에 올릴 수 없다');
  for (const x of on) assert.ok(x.title && x.when && x.summary && (x.sample || /^https:\/\//.test(x.url)), `이슈 글에 빠진 값: ${x.title}`);
  if (fake) console.log(`이슈 글 자리: 예시 ${fake}건(실제 글 없음)`);
  return on;
}
const noteBand = (l) => { const t = (s) => esc(s).replace(/\d+월 \d+일/g, nw), ph = (s) => t(s).split(/(?<=,) /).map((k, i, l) => `<span>${k}${i < l.length - 1 ? ' ' : ''}</span>`).join(' '); /* 제목은 쉼표 뒤에서 먼저 줄을 바꾼다 */ return l.length ? `<section class="hp-iss${l.length > 1 ? '' : ' one'}" id="news" aria-labelledby="hp-iss"><h2 id="hp-iss">요즘 청약 소식</h2><ul>${l.map((x, i) => `<li><a href="${esc(x.url)}"><span class="w">${t(x.when)}</span><h3>${ph(x.title)}</h3>${i ? '' : `<p>${t(x.summary)}</p>`}</a></li>`).join('')}</ul></section>\n` : ''; };

/* ---------- 분석 글 ---------- */
// 지금 공개돼 있는 분석 글의 주소. 임시글이면 null. 지역 페이지로 합친 글(data/zip_retired.json)은 옮겨 간 주소
const postOf = (cx, x) => { const d = cx.deeps[x.no], to = cx.retired[`deep-${x.no}`]?.to; return !d ? null : to ? new URL(to, SITE).href : liveDeep(d) ? d.link : null; };
const TOPIC = '주변 실거래가와 비교한 분양가, 시기별로 필요한 돈'; // ../ask.json에 없는 공고의 한 줄
// 앞서 나온 공고: 같은 시·군·구(시도 이름 + 주소 둘째 낱말 — 전라북도와 전북특별자치도를 같은 곳으로 본다, 세종은 통째로)에서 그 공고가 나오기 전에 접수가 끝난 것 가운데 가장 늦은 것. 해는 가리지 않는다
const guOf = (x) => (x.region === '세종' ? '세종' : `${x.region} ${x.address.split(/\s+/)[1]}`);
function beforeOf(list, rated) {
  const by = new Map(), out = { low: [], ok: [] }; for (const x of rated) by.set(guOf(x), [...(by.get(guOf(x)) || []), x]);
  for (const x of list) { const p = by.get(guOf(x)).filter((p) => receiptOf(p).end < x.date).sort((a, b) => (receiptOf(a).end + a.date + a.no < receiptOf(b).end + b.date + b.no ? 1 : -1))[0]; if (p) out[p.under ? 'low' : 'ok'].push(x); }
  return out;
}
// 「하나씩 풀어 드립니다」의 글(copy.md 4). 그래프와 같은 한 해의 공고 전부를 견준다. 조건이 안 맞는 문단은 뺀다
function whyOf({ list: all, rated }, linked) {
  const list = all.filter((x) => x.first.sup > 0), out = [], is = (l) => `${underOf(l)}/${l.length}`;
  const small = list.filter((x) => x.first.sup < 100), large = list.filter((x) => x.first.sup >= 300);
  if (Math.min(small.length, large.length) >= 20 && share(large) - share(small) >= GAP) out.push(['물량이 많은 곳에서 미달이 잦았습니다.', `1순위 물량이 100세대가 안 되는 공고는 ${nw(`${pc(small)}만`)} 미달되었지만, 300세대 이상인 공고는 ${nw(`${pc(large)}가`)} 미달되었습니다.`]);
  const a = list.filter((x) => x.region === '서울'), b = list.filter((x) => ['경기', '인천'].includes(x.region)), c = list.filter((x) => !['서울', '경기', '인천'].includes(x.region)), g = [a, b, c].map(share);
  if ([a, b, c].every((l) => l.length >= 10) && Math.max(...g) - Math.min(...g) >= GAP) out.push([out.length ? '지역에 따라서도 크게 갈렸습니다.' : '지역에 따라 크게 갈렸습니다.', underOf(a) ? `미달된 공고가 서울은 ${nw(`${pc(a)},`)} 경기와 인천은 ${nw(`${pc(b)},`)} 그 밖의 지역은 ${nw(`${pc(c)}였습니다.`)}` : `서울에서는 ${nw(`${n(a.length)}건`)} 가운데 미달된 공고가 없었습니다. 경기와 인천은 ${nw(`${pc(b)},`)} 그 밖의 지역은 ${nw(`${pc(c)}가`)} 미달되었습니다.`]);
  const { low, ok } = beforeOf(list, rated);
  if (Math.min(low.length, ok.length) >= 20 && share(low) - share(ok) >= GAP) out.push([out.length ? '앞서 나온 공고의 결과도 눈여겨볼 만합니다.' : '앞서 나온 공고의 결과를 눈여겨볼 만합니다.', `같은 시·군·구에서 바로 앞에 나온 공고가 미달되었던 곳은 ${nw(`${pc(low)}가`)} 다시 미달되었습니다. 앞 공고가 미달되지 않았던 곳은 ${nw(`${pc(ok)}였습니다.`)}`]);
  console.log(`풀이 수(미달/공고): 전체 ${is(list)} · 100세대 미만 ${is(small)} · 300세대 이상 ${is(large)} · 서울 ${is(a)} · 경기·인천 ${is(b)} · 그 밖 ${is(c)} · 앞 공고 미달 ${is(low)} · 앞 공고 미달 아님 ${is(ok)}`);
  out.lead = out.length ? n(list.length) : ''; // 견준 결과가 하나도 없으면 「모두 비교해 봤습니다」도 뺀다
  if (linked) out.push([out.length ? '단지마다 사정도 다릅니다.' : '단지마다 사정이 다릅니다.', '분양가가 주변 실거래가와 얼마나 차이 나는지, 언제 얼마가 필요한지, 당첨된 뒤 어떤 제한이 따르는지는 분석 글에서 확인하실 수 있습니다.']);
  return out;
}

/* ---------- 첫 화면 ---------- */
export async function render(cx, pics) {
  const { all, today, verified, hubs, urls } = cx, open = openList(all, today, verified), from = addDays(today, -30);
  const rec = ratedOf(all, today).filter((x) => receiptOf(x).end >= from), names = new Map([...shortNames(rec), ...shortNames(open.map((o) => o.x))]);
  const nm = (x) => keep(bl(names.get(x.no) || cut(x.name))), hubOf = (x) => REGIONS.find((g) => hubs.has(g.key) && inRegion(g, x)), to = (x) => { const h = hubOf(x); return postOf(cx, x) || (h ? urls.hub(h.key) : x.url); }; // 분석 글, 지역 페이지, 청약홈 차례
  const days = ({ rest, rc, next }) => rest.map(([k, a, b]) => [k, dayText(a < today ? today : a, b, (next || rc.end).slice(0, 7))]);
  const daysText = (o) => days(o).map(([k, d]) => nw(`${k} ${d}`)).join(' ');
  const cost = (x) => priceOf(x), costText = (x) => { const p = cost(x); return p ? `${nw(price(p.price))}` : '분양가는 공고문에서 확인'; }, areaText = (x) => { const p = cost(x); return p ? `전용 ${p.m}㎡ 최고 분양가` : ''; };
  const oldRate = (x) => { const r1 = x.phases.find((q) => q.k === 'p1'); return x.first && x.src === 'apt' && r1 && (r1.end || r1.date) < today ? rateText(x.first.rate) : null; }; // 1순위만 끝나고 2순위가 남은 공고

  const groups = [];
  for (const o of open) { const k = o.next || 'x', g = groups.find((y) => y.k === k); if (g) g.list.push(o); else groups.push({ k, list: [o] }); }

  /* 머리 그림: 이야기할 날(오늘 접수분과 다음에 열리는 날 가운데 공고가 많은 쪽)의 큰 공고 */
  const now = groups.find((g) => g.k === today), soon = groups.find((g) => g.k !== 'x' && g.k > today), lead = soon && (!now || soon.list.length >= now.list.length) ? soon : now || soon || null;
  const closing = (g) => g.list.every((o) => o.rc.end === today), starts = (g) => g.list.every((o) => o.rc.start === g.k);
  const where = (g) => (g.list.length > 2 ? `전국 ${n(g.list.length)}곳` : g.list.length === 1 ? placeOf(g.list[0].x) : `${n(g.list.length)}곳`);
  // 시작일을 모르는 공고만 있을 때는 copy.md에 큰 문구가 없어 날짜를 모를 때의 문구를 쓴다
  const h1 = !lead ? '<span class="d">지금은</span> 접수 중인 공고가 없습니다'
    : lead.k === 'x' ? '접수일은 공고문에서 확인하시기 바랍니다'
      : lead === now ? `<span class="d">오늘 ${md(today)},</span> ${where(now)}${closing(now) ? `${now.list.length === 1 ? ' 1곳' : ''}의 청약 접수가 마감됩니다` : '에서 청약을 받고 있습니다'}`
        : `<span class="d">${md(lead.k)},</span> ${where(lead)}에서 ${starts(lead) ? '청약이 시작됩니다' : '청약 접수가 진행됩니다'}`;
  // 「시작됩니다」라고 쓰는 줄이라 그날 처음 접수하는 곳만 센다
  const begin = groups.filter((g) => g.k !== 'x' && g.k > today).map((g) => ({ k: g.k, c: g.list.filter((o) => o.rc.start === g.k).length })).find((g) => g.c);
  const sub = !lead ? (rec.length ? `대신 ${md(from)} 이후에 나온 청약 결과를 모았습니다.` : '')
    : lead !== now && now ? (closing(now) ? `오늘(${+today.slice(8)}일) 접수가 끝나는 단지도 ${n(now.list.length)}곳 있습니다.` : `오늘(${+today.slice(8)}일) 접수 중인 단지도 ${n(now.list.length)}곳 있습니다.`) : lead === now && begin ? `다음 청약은 ${md(begin.k)}, ${n(begin.c)}곳에서 시작됩니다.` : '';
  const big = (l) => [...l].sort((a, b) => b.x.fresh - a.x.fresh);
  const used = new Set(), take = async (list, max, min = 1400) => { const out = []; for (const o of list) { if (out.length === max) break; const p = await pics.of(o.x); if (p && p.W >= min && !SOFT.has(p.no) && !used.has(p.no)) { used.add(p.no); out.push({ ...o, p }); } } return out; };
  // 화면 폭 가득 쓰는 자리라 1400px이 넘는 그림만. 그런 그림이 하나도 없을 때만 작은 그림을 쓴다
  let feat = lead ? await take(big(lead.list), 5) : [];
  if (lead && feat.length && feat.length < 3) feat = [...feat, ...await take(big(open.filter((o) => !lead.list.includes(o))), 3 - feat.length)];
  if (lead && !feat.length) feat = await take(big(lead.list), 3, 780);
  if (!lead) feat = await take([...rec].filter((x) => !x.under).sort((a, b) => b.first.rate - a.first.rate).map((x) => ({ x })), 4, 780);
  const lone = !feat.length && lead ? big(lead.list)[0] : null, inHero = new Set(feat.map((o) => o.x.no));
  const say = (o) => { const { x } = o, l = o.rc ? days(o) : null, p = cost(x);
    return `<p class="hp-f-n"><strong>${nm(x)}</strong><span>${placeOf(x)} ${nw(`${n(x.fresh)}세대`)}</span></p>
<dl>${l ? l.map(([k, d]) => `<div><dt>${k}</dt><dd>${o.next && o.next.slice(0, 7) !== (lead.k === 'x' ? today : lead.k).slice(0, 7) && !/월/.test(d) ? `${+o.next.slice(5, 7)}월 ` : ''}${d}</dd></div>`).join('') : `<div><dt>1순위</dt><dd>${rateText(x.first.rate)}</dd></div>`}</dl>
<p class="hp-f-p">${p ? `<b>${price(p.price)}</b><span>${areaText(x)}</span>` : '<span>분양가는 공고문에서 확인</span>'}</p>
<a class="hp-go" href="${esc(x.url)}">청약홈 공고 보기</a>`; };
  const hero = `<section class="hp-hero${feat.length ? '' : ' bare'}" aria-labelledby="hp-h1">
${feat.length ? `<div class="hp-shots">${feat.map((o, i) => `<figure class="f${i}">${img(o.p, `${bl(cut(o.x.name))} ${o.p.label}`, '(min-width:1000px) 116vw, max(100vw,150vh)', !i)}<figcaption>${esc(o.p.credit)}</figcaption></figure>`).join('')}</div>` : `<p class="hp-day0" aria-hidden="true">${lead && lead.k !== 'x' ? +lead.k.slice(8) : +today.slice(8)}</p>`}
<div class="hp-in">
<div class="hp-say"><h1 id="hp-h1">${h1}</h1>${sub ? `<p>${sub}</p>` : ''}</div>
<div class="hp-feat">${feat.length ? feat.map((o, i) => `<div class="f${i}">${say(o)}</div>`).join('\n') : lone ? `<div class="f0">${say(lone)}</div>` : ''}</div>
${feat.length > 1 ? `<fieldset class="hp-pick"><legend>사진으로 볼 단지 고르기</legend>${feat.map((o, i) => `<input type="radio" name="hp-f" id="hp-f${i}"${i ? '' : ' checked'}><label for="hp-f${i}">${img(o.p, '', '96px')}<span><b>${nm(o.x)}</b><i>${placeOf(o.x)}</i></span></label>`).join('')}</fieldset>` : ''}
</div></section>`;

  /* 날짜별 공고 */
  // 오늘 접수가 끝나는 공고: 무엇이 끝나는지(무순위처럼 단계가 하나면 「오늘 접수 마감」)
  const ends = (o) => { if (o.rc.end !== today || !o.rest) return ''; const l = o.rest.filter((r) => r[2] === today && r[0] !== '접수').map((r) => r[0]); return `오늘 ${l.length ? `${l.join(', ')} ` : ''}접수 마감`; };
  const when = (o) => { const r = oldRate(o.x), e = ends(o); return e ? `<p class="t">${nw(e)}</p>${r ? `<p class="t">${nw(`1순위 경쟁률 ${r}`)}</p>` : ''}` : `<p class="t">${daysText(o)}${r ? ` ${nw(`1순위 ${r}`)}` : ''}</p>`; };
  const tileText = (o, num) => `<h3><a href="${esc(to(o.x))}">${nm(o.x)}</a></h3><p class="w">${nw(placeOf(o.x))} ${nw(esc(kindOf(o.x)))}${num ? '' : ` ${nw(`${n(o.x.fresh)}세대`)}`}</p><p class="p">${costText(o.x)} <small>${areaText(o.x)}</small></p>${when(o)}`;
  const tile = async (o, cls, sizes) => { const p = await pics.of(o.x), ok = p && !used.has(p.no); if (ok) used.add(p.no);
    return ok ? `<article class="hp-tile ${cls}">${img(p, `${bl(cut(o.x.name))} ${p.label}`, sizes)}<div>${tileText(o)}<p class="c">${esc(p.credit)}</p></div></article>`
      : `<article class="hp-tile num ${cls}"><p class="u">${n(o.x.fresh)}<span>세대</span></p><div>${tileText(o, true)}</div></article>`; };
  // 같은 단지의 블록 여러 개는 그림 한 장에 묶는다
  const bundle = (list) => { const m = new Map(); for (const o of list) { const b = blockOf(names.get(o.x.no) || cut(o.x.name)), k = b ? `${b[1]}|${placeOf(o.x)}` : o.x.no; m.set(k, [...(m.get(k) || []), { o, base: b?.[1], blk: b?.[2] }]); } return [...m.values()]; };
  const blocks = async (b, cls, sizes) => { let p = null; for (const { o } of b) { p = await pics.of(o.x); if (p && !used.has(p.no)) break; p = null; } if (p) used.add(p.no); const rates = b.map(({ o }) => oldRate(o.x)), e = [...new Set(b.map(({ o }) => ends(o)))];
    return `<article class="hp-tile set${p ? '' : ' num'} ${cls}">${p ? img(p, `${b[0].base} ${p.label}`, sizes) : `<p class="u" aria-hidden="true">${n(sum(b, ({ o }) => o.x.fresh))}<span>세대</span></p>`}<div><h3>${esc(b[0].base)}</h3><p class="w">${nw(placeOf(b[0].o.x))} ${nw(esc(kindOf(b[0].o.x)))}</p>${e.length === 1 && e[0] ? `<p class="t">${nw(e[0])}</p>` : ''}<ul>${b.map(({ o, blk }, i) => { const q = cost(o.x); return `<li><a href="${esc(to(o.x))}"><b>${blk}블록</b><span>${n(o.x.fresh)}세대</span><span class="p">${q ? `${price(q.price)} <small>${q.m}㎡</small>` : ''}</span>${rates[i] ? `<span>1순위 ${rates[i]}</span>` : ''}</a></li>`; }).join('')}</ul>${p ? `<p class="c">${esc(p.credit)}</p>` : ''}</div></article>`; };
  const listTile = (l, cls, k) => `<div class="hp-tile lst ${cls}"><h3>${l.every((o) => o.rc.start === k) ? `이 ${n(l.length)}곳도 ${+k.slice(8)}일에 접수가 시작됩니다` : `${+k.slice(8)}일에 함께 접수하는 ${n(l.length)}곳`}</h3><ul>${l.map((o) => `<li><a href="${esc(to(o.x))}"><b>${nm(o.x)}</b><span>${costText(o.x)} <small>${cost(o.x) ? `${cost(o.x).m}㎡` : ''}</small></span></a></li>`).join('')}</ul></div>`;
  const dayHead = (g) => (g.k === 'x' ? `<header class="hp-date"><h2>접수일은 공고문에서 확인하시기 바랍니다</h2><p>접수 ${n(g.list.length)}곳</p></header>`
    : `<header class="hp-date"><h2><span class="m">${+g.k.slice(5, 7)}월</span> <span class="n">${+g.k.slice(8)}<span class="s">일</span></span> <span class="w">${dow(g.k)}요일</span></h2><div><p>${g.k === today && closing(g) ? '오늘 접수 마감' : starts(g) ? '청약 시작' : '접수'} ${n(g.list.length)}곳${kinds(g.list)}</div></header>`);
  // 분양 공고가 아닌 것이 섞인 날: 있는 종류만 적고, 자격이 다르다는 말을 붙인다
  const kinds = (l) => { const a = l.filter((o) => o.x.src === 'apt').length, r = l.length - a, has = new Set(l.filter((o) => o.x.src !== 'apt').map(({ x }) => (x.special === '조합원 취소분' ? '취소분' : /재공급/.test(x.secd) ? '재공급' : '무순위'))), k = ['무순위', '취소분', '재공급'].filter((t) => has.has(t));
    return r ? `<br>${a ? `${nw(`분양 ${a}곳,`)} ` : ''}${nw(`${k.join('·')} ${r}곳`)}</p><p class="q">${k.length > 1 ? `${k[0]}${k[0] === '무순위' ? '와' : '과'} ${k.slice(1).join(', ')}` : k[0]}${k.at(-1) === '무순위' ? '는' : '은'} 신청 자격이 공고마다 다르니 먼저 확인하시기 바랍니다.</p>` : '</p>'; };
  // 큰 묶음: 12칸 벽. 남은 수에 맞는 짜임을 이어 붙여 빈칸이 생기지 않게 한다. 큰 자리부터 세대수가 많은 공고
  const LAY = { 1: ['a12'], 2: ['a7', 'a5'], 3: ['b6', 't3', 't3'], 4: ['t3', 'w6', 'w6', 't3'], '4b': ['b6', 's3', 's3', 'w6'] }, SIZE = { a12: 9, b6: 8, a7: 7, a5: 6, t3: 5, w6: 4, s3: 1 };
  // 잘려 보이는 자리는 높이에 맞춰 커지므로 보이는 폭보다 크게 적는다
  const SZ = { a12: '100vw', b6: '(min-width:1000px) 50vw, 100vw', a7: '(min-width:1000px) 58vw, 100vw', a5: '(min-width:1000px) 42vw, 100vw', t3: '(min-width:1000px) 62vw, 128vw', w6: '(min-width:1000px) 50vw, 100vw', s3: '(min-width:1000px) 31vw, 128vw' };
  const wall = async (g) => {
    const featured = g.list.filter((o) => inHero.has(o.x.no)), rest = bundle(big(g.list.filter((o) => !inHero.has(o.x.no)))), out = [], flat = [], items = [];
    // 그림이 있는 공고가 큰 자리를 먼저 갖고, 없는 공고는 아래 낮은 줄에 모은다
    for (const b of rest) { const p = await pics.of(b[0].o.x), it = b.length > 1 ? { b } : { o: b[0].o }; (p && !used.has(p.no) ? items : flat).push(it); }
    if (!items.length && flat.length) items.push(flat.shift());
    // 첫 짜임: 날짜 + 가장 큰 공고
    const first = items.shift();
    out.push(first ? (first.b ? await blocks(first.b, 'g8', SZ.b6) : await tile(first.o, 'g8', '(min-width:1000px) 67vw, 100vw')) : '');
    if (featured.length) { if (!items.length || (flat.length && flat.length < 4)) flat.unshift({ l: big(featured) }); else items.push({ l: big(featured) }); }
    let left = items.length, flip = false;
    while (left) {
      const k = left >= 7 || left === 4 ? 4 : left === 5 ? 3 : left === 6 ? 3 : Math.min(left, 3), lay = LAY[k === 4 && flip ? '4b' : k];
      if (k === 4) flip = !flip;
      const part = items.splice(0, k), order = lay.map((c, i) => [i, SIZE[c]]).sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([i]) => i), slots = [];
      // 목록 칸은 세로로 긴 자리(없으면 첫 자리)에
      const li = part.findIndex((p) => p.l); let at = null;
      if (li >= 0) { at = lay.lastIndexOf('t3'); if (at < 0) at = lay.indexOf('b6'); if (at < 0) at = 0; slots[at] = part.splice(li, 1)[0]; }
      for (const i of order) if (i !== at) slots[i] = part.shift();
      for (const [i, it] of slots.entries()) out.push(it.l ? listTile(it.l, lay[i], g.k) : it.b ? await blocks(it.b, lay[i], SZ[lay[i]]) : await tile(it.o, lay[i], SZ[lay[i]]));
      left -= k;
    }
    for (let i = 0; i < flat.length;) { const m = flat.length - i, k = m === 5 ? 3 : m <= 4 ? m : 4, c = `n${12 / k}`; for (const it of flat.slice(i, i + k)) out.push(it.l ? listTile(it.l, c, g.k) : it.b ? await blocks(it.b, c, SZ.s3) : await tile(it.o, c, SZ.s3)); i += k; }
    // 휴대폰·태블릿은 두 칸: 첫 공고는 한 줄 전체, 남은 수가 홀수면 둘째 공고도 한 줄 전체
    const half = out.map((h, i) => i).filter((i) => i && !/class="hp-tile lst/.test(out[i]));
    if (half.length % 2) out[half[0]] = out[half[0]].replace(/<article class="hp-tile/, '$& solo');
    let c = 0;
    return `<section class="hp-wall" aria-label="${md(g.k)} 접수">${dayHead(g)}${out.join('\n').replace(/hp-tile num /g, () => `hp-tile num c${c++ % 2} `)}</section>`;
  };
  const strip = async (g) => { const bs = bundle(g.list); let h = ''; for (const b of bs) h += b.length > 1 ? await blocks(b, 'wide', '(min-width:1000px) 55vw, 180vw') : await tile(b[0].o, '', '(min-width:1000px) 53vw, 128vw'); return `<div class="hp-day k${Math.min(bs.length, 4)}">${dayHead(g)}<div class="hp-row">${h}</div></div>`; };
  // 여섯 곳부터 벽, 그보다 적으면 띠. 이어지는 작은 날은 한 띠에 나란히
  let openHtml = '', band = [];
  const flush = async (tone) => { if (!band.length) return; let h = ''; for (const g of band) h += await strip(g); openHtml += `<section class="hp-band ${tone} d${Math.min(band.length, 3)}" aria-label="접수 일정">${h}</section>`; band = []; };
  for (const g of groups) { if (g.list.length >= 6 && g.k !== 'x') { await flush(openHtml ? 'navy' : 'ink'); openHtml += await wall(g); } else { band.push(g); if (band.length === 1 && g.k === today) await flush('ink'); } }
  await flush('navy'); // 뒤에 먹색 그래프가 오므로 마지막 띠는 늘 남색
  const notes = `<details class="hp-note"><summary>접수일·세대수·분양가 기준</summary><p>청약홈에 올라온 아파트 분양 공고와 무순위 공고를 모았습니다. 오피스텔, 임의공급, 임대는 넣지 않았습니다. 세대수는 이번에 새로 모집하는 물량만 적었습니다. 분양가는 84㎡ 기준이고, 84㎡가 없는 단지는 가장 많이 모집하는 면적의 금액을 적었습니다.${open.some((o) => o.rc.checked) ? ' 본청약은 사전청약 당첨자가 먼저 접수하기 때문에, 새로 신청하는 분의 접수일을 공고문에서 확인해 적었습니다.' : ''}${open.some((o) => o.rc.merged) ? ' 특별공급 날짜가 따로 나오지 않은 공고는 전체 접수 기간만 적었습니다.' : ''} 단지 이름을 누르면 분석 글이나 ${hubs.size ? '지역 페이지, ' : ''}청약홈 공고로 이동합니다.</p></details>`;

  /* 최근 결과 */
  const under = rec.filter((x) => x.under), left = rec.filter((x) => x.first.left), hot = [...rec].sort((a, b) => b.first.rate - a.first.rate).filter((x) => !x.under).slice(0, 5), cold = [...left].sort((a, b) => b.first.left - a.first.left).slice(0, 5);
  // 남은 세대가 무순위로 다시 나온 단지: 시·도와 다듬은 이름이 같은 공고만
  const again = new Map(left.map((x) => [x.no, open.find((o) => o.x.src === 'remndr' && /무순위/.test(o.x.secd) && o.x.special === '일반' && o.x.region === x.region && baseName(o.x.name) === baseName(x.name))]).filter(([, o]) => o));
  const second = (x) => { const o = again.get(x.no); return o ? nw(`${dayText(o.rc.start < today ? today : o.rc.start, o.rc.end, today.slice(0, 7))} 무순위 ${n(o.x.fresh)}세대 접수`) : ''; };
  if (again.size) console.log(`무순위로 다시 나온 단지: ${left.filter((x) => again.has(x.no)).map((x) => `${x.name}(${x.no}) = ${again.get(x.no).x.name}(${again.get(x.no).x.no})`).join(', ')}`);
  const res = (list, f, unit) => `<ol>${list.map((x) => { const p = cost(x), s = second(x); return `<li><span class="v">${f(x)}<small>${unit}</small></span><a href="${esc(to(x))}"><span>${nm(x)}</span></a><span class="w">${nw(placeOf(x))}${p ? ` ${nw(`${p.m}㎡ ${price(p.price)}`)}` : ''}</span>${s ? `<span class="w">${s}</span>` : ''}${postOf(cx, x) ? '<span class="has">분석 글 있음</span>' : ''}</li>`; }).join('')}</ol>`;
  const more = `<a class="hp-go" href="${esc(urls.results)}">${allWord(today)}</a>`, poles = hot[0]?.first.rate >= 10 && left.length;
  // 숫자 열 개가 부르는 궁금증을 바로 푼다: 한 해의 공고를 모두 견준 결과와 분석 글
  const per = periodOf(all, today), asked = [...new Set([...hot, ...cold])].filter((x) => postOf(cx, x)), why = whyOf(per, asked.length), rows = [];
  for (const x of asked) { const p = await pics.of(x), h = hot.includes(x); if (p) used.add(p.no); // 바로 아래 지역 띠가 같은 그림을 다시 쓰지 않게
    rows.push(`<li><a href="${esc(postOf(cx, x))}"${p ? '' : ' class="np"'}>${p ? `<span class="pic">${img(p, `${bl(cut(x.name))} ${p.label}`, '(min-width:1000px) 260px, (min-width:641px) 300px, 46vw')}</span>` : ''}<span class="say"><span class="k${h ? ' y' : ''}">${h ? rateText(x.first.rate).replace('대 1', '') : n(x.first.left)}<small>${h ? '대 1' : '세대 남음'}</small></span><b>${nm(x)}</b><span class="tp">${esc(cx.topics[x.no] || TOPIC)}</span>${second(x) ? `<span class="tp">${second(x)}</span>` : ''}${p ? `<span class="c">${esc(p.credit)}</span>` : ''}</span></a></li>`); }
  const ask = why.length ? `<div class="hp-why"><div><h3>무엇이 달랐는지, <em>하나씩 풀어 드립니다</em></h3>${why.lead ? `<p class="ld">${per.when === '올해' ? '올해' : `${per.when}에`} 나온 공고 가운데 경쟁률이 공개된 ${nw(`${why.lead}건을`)} 모두 비교해 봤습니다.</p>` : ''}${why.map(([a, b]) => `<p><b>${a}</b> ${b}</p>`).join('')}</div>${rows.length ? `<ul>${rows.join('')}</ul>` : ''}</div>` : '';
  const results = rec.length ? `<section class="hp-res" aria-labelledby="hp-res"><div class="hp-res-h"><h2 id="hp-res">${poles ? '최근 한 달 청약 결과는 극과 극이었습니다' : '최근 한 달 청약 결과'}</h2><p>${md(from)} 이후 접수가 끝난 ${n(rec.length)}곳의 결과입니다.${under.length || left.length ? ` ${n(under.length)}곳은 1순위 신청이 모집 세대수에 못 미쳤고, 2순위까지 받고도 남은 물량은 모두 ${nw(`${n(leftSum(rec))}세대입니다.`)}` : ''}</p></div>
<div class="hp-res-c">${hot.length ? `<div class="hot"><h3>경쟁이 가장 치열했던 곳</h3>${res(hot, (x) => rateText(x.first.rate).replace('대 1', ''), '대 1')}</div>` : ''}${cold.length ? `<div class="cold"><h3>2순위까지 받고도 물량이 남은 곳</h3>${res(cold, (x) => n(x.first.left), '세대')}</div>` : ''}</div>
${ask}
${more}</section>` : `<section class="hp-res"><div class="hp-res-h"><h2>최근 한 달 사이에 결과가 나온 공고가 없습니다</h2></div>${more}</section>`;

  /* 지역: 그림 띠를 고르면 넓어진다 */
  const regionPic = async (g) => { const c = []; for (const no of pics.nos) { const x = pics.byNo.get(no); if (x && inRegion(g, x)) c.push([x.date, no]); } for (const [, no] of c.sort((a, b) => (a[0] < b[0] ? 1 : -1))) if (!used.has(no)) { used.add(no); return pics.load(no); } return c[0] ? pics.load(c[0][1]) : null; };
  const st = [];
  for (const g of REGIONS) st.push({ g, s: regionStats(g, all, open, today), p: await regionPic(g), mine: open.filter(({ x }) => inRegion(g, x)) });
  const firstArea = st.reduce((a, x, i) => (x.s.open > st[a].s.open ? i : a), 0);
  const since = (l) => { const d = l.map((x) => x.date).sort()[0]; return `${d.slice(0, 4) === today.slice(0, 4) ? '' : `${+d.slice(0, 4)}년 `}${+d.slice(5, 7)}월`; }; // 결과 다섯 곳 가운데 가장 먼저 나온 공고의 달
  const area = st.map(({ g, s, p, mine }, i) => { const ps = s.latest.map((x) => x.p84.price), lo = ps.length ? Math.min(...ps) : null, hi = ps.length ? Math.max(...ps) : null, d = s.latest[0]?.date;
    const when = d ? `${d.slice(0, 4) === today.slice(0, 4) ? '' : `${+d.slice(0, 4)}년 `}${md(d)}` : '', px = p && pics.byNo.get(p.no);
    return `<div class="hp-area${p ? '' : ' np'}"><input type="radio" name="hp-a" id="hp-a-${g.key}"${i === firstArea ? ' checked' : ''}>${p ? img(p, '', '(min-width:1000px) 64vw, 100vw') : ''}<label for="hp-a-${g.key}"><b>${g.name}</b>${lo ? (hi > lo ? `<span class="v r"><span>${eok(lo, true)}</span><span>${eok(hi)}</span></span>` : `<span class="v">${eok(lo)}</span>`) : '<span class="v"><span>84㎡ 없음</span></span>'}</label>
<div class="hp-more">${lo ? `<p>84㎡ 최고 분양가 ${lo === hi ? nw(`${price(lo)}원`) : `${nw(`${price(lo)}~`)}${nw(`${price(hi)}원`)}`}<br><small>${ps.length > 1 ? `${when}에 나온 공고 ${ps.length}건 기준` : `${nm(s.latest[0])}, ${when} 공고 기준`}</small></p>` : ''}${s.rated.length ? `<p>결과가 나온 최근 공고 ${nw(`${s.rated.length}건(${since(s.rated)} 이후)`)}${!s.under ? ' 가운데 1순위에서 미달된 곳은 없습니다' : s.under === s.rated.length ? '은 모두 1순위에서 미달되었습니다' : ` 가운데 ${s.under}건이 1순위에서 미달되었습니다`}</p>` : ''}${mine.length ? `<div><p>접수 중이거나 곧 접수하는 단지</p><ul>${mine.map((o) => `<li><a href="${esc(o.x.url)}"><span>${nm(o.x)}</span></a></li>`).join('')}</ul></div>` : '<p>지금 접수 중이거나 곧 접수하는 단지는 없습니다.</p>'}${hubs.has(g.key) ? `<a class="hp-go" href="${esc(urls.hub(g.key))}">${g.name} 청약 페이지</a>` : ''}${p ? `<p class="c">${esc(`${px ? bl(cut(px.name)) : ''} ${p.credit}`)}</p>` : ''}</div></div>`; }).join('\n');

  const ch = chart(cx);
  const start = all.reduce((a, x) => (x.date < a ? x.date : a), '9999');
  const html = `<div class="hp">
${hero}
${noteBand(cx.notes)}<div id="open">${openHtml}</div>
${ch.html}
${results}
<section class="hp-areas" id="area" aria-labelledby="hp-area"><div class="hp-areas-h"><h2 id="hp-area">지역별 최근 분양가를 ${nw("84㎡ 기준으로")} 모았습니다</h2><p>지역마다 가장 최근에 나온 공고의 84㎡ 최고 분양가입니다. 지역을 누르면 접수 중이거나 곧 접수하는 단지와 최근 1순위 결과까지 볼 수 있습니다.</p></div>
<fieldset class="hp-acc"><legend>지역 고르기</legend>
${area}
</fieldset>
<details class="hp-note"><summary>지역별 분양가 기준</summary><p>지역마다 가장 최근에 나온 분양 공고에서 84㎡ 최고 분양가를 가져왔습니다. 같은 날 공고가 여러 건 나온 지역은 공고별 최고 분양가 가운데 가장 낮은 금액과 가장 높은 금액을 함께 적었습니다. 미달은 1순위 신청이 일반공급 세대수보다 적었다는 뜻입니다. 신혼희망타운, 지분적립형, 토지임대부, 조합원 취소분은 조건이 달라 넣지 않았습니다.</p></details></section>
<section class="hp-about" aria-labelledby="hp-about"><h2 id="hp-about">청약홈 자료로 만드는 청약 블로그입니다</h2><div><p>‘우리의 집’은 청약홈에 공개된 분양 공고와 경쟁률을 모아 알기 쉽게 풀어 쓰는 블로그입니다. ${dot(start).replace('.', '년 ')}월 공고부터 모았고, 지금 보시는 화면은 ${md(cx.at)}에 받은 자료를 기준으로 합니다.${cx.notes.length ? ' 제도가 바뀌거나 큰 이슈가 있을 때는 정부 발표를 확인해 따로 정리합니다.' : ''}</p><p>청약이나 투자를 권하는 글이 아닙니다. 신청하기 전에는 입주자모집공고 원문을 꼭 확인하시기 바랍니다.</p>${open.length ? notes : ''}<nav class="hp-links" aria-label="사이트 안내"><a href="${SITE}/about/">소개</a><a href="${SITE}/method/">비교 기준</a><a href="${SITE}/privacy/">개인정보처리방침</a></nav></div></section>
</div>`;
  return { html, open, feat, rec, ch, ask };
}

/* ---------- 껍데기·점검 ---------- */
const FONT = '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+KR:wght@400;600&amp;family=Noto+Serif+KR:wght@700&amp;display=swap">';
const LOGO = '<a class="hp-logo" href="#" aria-label="우리의 집"><ruby>우리<rt aria-hidden="true">aulee</rt></ruby>의 <ruby>집<rt aria-hidden="true">zip</rt></ruby></a>';
const shell = (html, year) => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>우리의 집, 지금 접수하는 청약 공고</title>${FONT}<link rel="stylesheet" href="style.css"></head><body>
<header class="hp-top">${LOGO}<nav aria-label="주 메뉴"><a href="#open">청약 일정</a><a href="#rate">${year} 경쟁률</a><a href="#area">지역별 분양가</a><a href="${SITE}/method/">비교 기준</a></nav></header>
<main>
${html}
</main></body></html>`;

function verify(cx, { html, open, rec, ch }, page, css) {
  const bad = lintHtml(html.replace(/<img /g, '<i ')); // 그림은 이 시안에서 쓰므로 그 항목만 뺀다
  assert.deepEqual(bad, []);
  assert.ok(!/<script|\son\w+=|—/i.test(html));
  const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  for (const o of open) { assert.ok(html.includes(esc(o.x.url)) || cx.hubs.size || postOf(cx, o.x), `빠진 공고 ${o.x.no}`); const p = priceOf(o.x); if (p) assert.ok(text.includes(price(p.price)), `분양가 ${o.x.no}`); assert.ok(text.includes(n(o.x.fresh)), `세대수 ${o.x.no}`); }
  // 날짜별 묶음에 모든 공고가 한 번 이상 링크로 있다(지역 칸은 따로)
  const openPart = html.slice(html.indexOf('id="open"'), html.indexOf(ch.list.length ? 'id="rate"' : 'id="area"'));
  assert.ok((openPart.match(/<a href=/g) || []).length === open.length, `날짜별 링크 ${(openPart.match(/<a href=/g) || []).length} ≠ ${open.length}`);
  if (leftSum(rec)) assert.ok(text.includes(`${n(leftSum(rec))}세대입니다`));
  // 글로 가는 링크는 지금 공개된 분석 글(또는 옮겨 간 주소)뿐이다
  const live = new Set([...cx.all.map((x) => postOf(cx, x)), ...cx.notes.filter((x) => !x.sample).map((x) => x.url)].filter(Boolean).map(esc));
  for (const [, u] of html.matchAll(/href="(https:\/\/auleezip\.com\/[^"]*)"/g)) assert.ok(live.has(u) || /\/(about|method|privacy)\/$/.test(u), `공개된 글이 아닌 링크 ${u}`);
  // 쓰지 않기로 한 말: 태그 사이에 걸쳐 있어도 찾는다
  for (const w of BAN) for (const t of [page, page.replace(/<[^>]+>/g, ''), page.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')]) assert.ok(!t.includes(w), `쓰지 않는 말: ${w}`);
  const size = Buffer.byteLength(html); assert.ok(size < 100e3, `본문 ${size}`);
  checkChart(ch, css);
}

// 그림 위 글자: 글자를 지운 화면을 찍어 글자 뒤 픽셀의 밝은 쪽(어두운 글자면 어두운 쪽) 5%와 견준다. 머리 그림은 고를 수 있는 것을 모두 본다
async function contrast(p, b) {
  const q = await b.newPage(), low = [], picks = await p.evaluate(() => Math.max(1, document.querySelectorAll('.hp-pick input').length));
  for (let i = 0; i < picks; i++) {
    const items = await p.evaluate((k) => {
      document.getElementById('hp-no')?.remove(); const r = document.getElementById(`hp-f${k}`); if (r) r.checked = true;
      const root = k ? document.querySelectorAll('.hp-hero') : [document.body], out = [];
      for (const top of root) { const w = document.createTreeWalker(top, NodeFilter.SHOW_TEXT); while (w.nextNode()) { const t = w.currentNode, e = t.parentElement; if (!t.textContent.trim() || e.closest('legend,details>:not(summary)')) continue; const g = document.createRange(); g.selectNodeContents(t); const c = getComputedStyle(e); if (c.visibility === 'hidden') continue; for (const a of g.getClientRects()) if (a.width > 3 && a.height > 3 && !(e.closest('.hp-pick label span') && innerWidth < 1000)) out.push({ t: t.textContent.trim().slice(0, 24), x: a.x + scrollX, y: a.y + scrollY + a.height * 0.2, w: a.width, h: a.height * 0.6, c: c.color.match(/[\d.]+/g).slice(0, 3).map(Number), big: parseFloat(c.fontSize) >= 24 || (parseFloat(c.fontSize) >= 18.6 && +c.fontWeight >= 600) }); } }
      const st = document.createElement('style'); st.id = 'hp-no'; st.textContent = '*:not(#x#x){color:transparent!important;text-shadow:none!important;text-decoration-color:transparent!important;animation:none!important}'; document.head.append(st);
      return out;
    }, i);
    await p.waitForTimeout(250);
    const shot = `data:image/png;base64,${(await p.screenshot({ fullPage: !i, scale: 'css' })).toString('base64')}`;
    low.push(...await q.evaluate(async ([d, list, k]) => {
      const im = new Image(); im.src = d; await im.decode(); const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0);
      const L = (r) => { const f = r.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; }, out = [];
      for (const t of list) { const x = Math.max(0, Math.round(t.x)), y = Math.max(0, Math.round(t.y)), w = Math.min(Math.round(t.w), c.width - x), h = Math.min(Math.round(t.h), c.height - y); if (w < 2 || h < 2) continue; const px = g.getImageData(x, y, w, h).data, l = []; for (let j = 0; j < px.length; j += 4) l.push(L([px[j], px[j + 1], px[j + 2]])); l.sort((a, e) => a - e); const me = L(t.c), bg = me > 0.3 ? l[Math.floor(l.length * 0.95)] : l[Math.floor(l.length * 0.05)], r = (Math.max(me, bg) + 0.05) / (Math.min(me, bg) + 0.05); if (r < (t.big ? 3 : 4.5)) out.push(`${k ? `머리${k + 1} ` : ''}${t.t} ${r.toFixed(2)}`); }
      return out;
    }, [shot, items, i]));
  }
  await q.close();
  return low;
}

// 그래프: 지역을 하나씩 골라 이름표 겹침·잘림을 재고 화면을 남긴다
async function rateShots(p, w, S, tag) {
  if (!await p.$('#rate')) return [];
  const bad = [];
  for (const id of await p.$$eval('[name=hp-r]', (l) => l.map((e) => e.id))) {
    await p.check(`#${id}`, { force: true }); await p.waitForTimeout(320);
    bad.push(...await p.evaluate((id) => {
      const box = (e) => e.getBoundingClientRect(), hit = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1, on = (e) => { const c = getComputedStyle(e); return c.visibility !== 'hidden' && c.opacity !== '0'; };
      const lb = [...document.querySelectorAll('.hr-lb')].filter(on), mk = [...document.querySelectorAll('.hr-cs i')], ct = [...document.querySelectorAll('.hr-ct .hr-x')].filter(on), r = box(document.querySelector('.hr')), out = [];
      lb.forEach((l, i) => { for (const o of [...lb.slice(i + 1), ...mk, ...ct]) if (hit(box(l), box(o))) out.push(`${id} 겹침 ${l.textContent.slice(0, 14)} x ${(o.dataset.t || o.textContent).slice(0, 14)}`); if (box(l).left < r.left || box(l).right > r.right) out.push(`${id} 밖으로 나감 ${l.textContent.slice(0, 14)}`); });
      for (const c of ct) for (const o of mk) if (hit(box(c), box(o))) { out.push(`${id} 숫자 겹침 ${c.textContent}`); break; }
      const vis = [...document.querySelectorAll('.hr-hl,.hr-sb')].filter(on); if (vis.length !== 2) out.push(`${id} 보이는 글 ${vis.length}`);
      return out;
    }, id));
    if (w !== 1024) await p.locator('#rate').screenshot({ path: join(S, `${tag}rate_${w}_${id.slice(5)}.png`) });
  }
  await p.check('#hp-r-all', { force: true }); await p.evaluate(() => scrollTo({ top: 0, behavior: 'instant' })); await p.waitForTimeout(400);
  return bad;
}

const CASES = {
  few: (cx) => { const keep = new Set(openList(cx.all, cx.today, cx.verified).slice(-3).map((o) => o.x.no)); return { ...cx, all: cx.all.filter((x) => !(receiptOf(x)?.end >= cx.today) || x.rent || x.presale || keep.has(x.no)) }; },
  none: (cx) => ({ ...cx, all: cx.all.filter((x) => !(receiptOf(x)?.end >= cx.today) || x.rent || x.presale) }),
  bare: (cx) => cx,
};
const name = val('--case'), outFile = join(DIR, name ? `case_${name}.html` : 'index.html');
if (name && !CASES[name]) { console.log('--case few|none|bare'); process.exit(1); }

const { chromium } = await import('playwright');
if (!args.includes('--shot')) {
  let b, pg; const chrome = async () => (pg ||= await (b ||= await chromium.launch()).newPage());
  try {
    let cx = { ...await context(val('--date'), URLS), retired: await loadRetired(), topics: JSON.parse(await readFile(join(DIR, '../ask.json'), 'utf8')) }; cx.notes = await loadNotes(cx.today); if (name) cx = CASES[name](cx);
    let pics = await pictures(cx.all, chrome);
    if (name === 'bare') { const bareNos = new Set(openList(cx.all, cx.today, cx.verified).map((o) => o.x.no)), of = pics.of; pics = { ...pics, of: async (x) => (bareNos.has(x.no) ? null : of(x)) }; }
    const r = await render(cx, pics);
    const page = shell(r.html, r.ch.when), css = await readFile(join(DIR, 'style.css'), 'utf8');
    verify(cx, r, page, css);
    await writeFile(outFile, page);
    const pictured = []; for (const o of r.open) if (await pics.of(o.x)) pictured.push(o.x.no);
    console.log(`${outFile}\n본문 ${n(Buffer.byteLength(r.html))}바이트 · 열린 공고 ${r.open.length}건(그림 ${pictured.length}) · 머리 ${r.feat.map((o) => `${o.x.name} ${o.p.W}x${o.p.H}`).join(', ') || '없음'}`);
    for (const [k, t] of r.ch.heads) console.log(`  ${k}: ${t}`);
    console.log(`최근 한 달 풀이: ${r.ask.replace(/<\/(?:h3|p|li)>/g, '\n  ').replace(/<(?!\/?small)[^>]+>/g, (t) => (/^<(span class="(tp|c)"|b>)/.test(t) ? ' ' : '')).replace(/<[^>]+>/g, '') || '없음'}`);
    console.log('그림 없는 공고:', r.open.filter((o) => !pictured.includes(o.x.no)).map((o) => `${o.x.no} ${o.x.name}`).join(', ') || '없음');
  } finally { await b?.close(); }
} else {
  const { blockAnalytics } = await import('../../../zip/shot.mjs'), b = await chromium.launch(), S = join(DIR, 'shots'), tag = name ? `case_${name}_` : '';
  await mkdir(S, { recursive: true });
  try {
    await Promise.all([[390, 844], [768, 1024], [1024, 768], [1400, 900]].map(async ([w, h]) => {
      const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: w === 390 ? 2 : 1 }), errors = [];
      p.on('requestfailed', (r) => errors.push(r.url())); await blockAnalytics(p);
      await p.goto(pathToFileURL(outFile).href, { waitUntil: 'networkidle' });
      await p.screenshot({ path: join(S, `${tag}${w}_first.png`) });
      await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 500) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 40)); } scrollTo(0, 0); await Promise.all([...document.images].filter((i) => i.getClientRects().length).map((i) => { i.loading = 'eager'; return i.decode().catch(() => {}); })); });
      await p.waitForLoadState('networkidle');
      await p.screenshot({ path: join(S, `${tag}${w}.png`), fullPage: true });
      const m = await p.evaluate(() => {
        const W = innerWidth, vis = (e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
        return { over: document.documentElement.scrollWidth - W, height: document.documentElement.scrollHeight,
          clip: [...document.querySelectorAll('.hp h1,.hp h2,.hp h3,.hp p,.hp a,.hp b,.hp li,.hp dd,.hp .v')].filter((e) => vis(e) && (e.getBoundingClientRect().right > W + 0.5 || e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline')).map((e) => `${e.className} ${e.textContent.slice(0, 30)}`).slice(0, 8),
          small: [...document.querySelectorAll('a,label,summary')].filter((e) => { if (!vis(e)) return false; const r = e.getBoundingClientRect(), a = getComputedStyle(e, '::after'); return r.height < 44 && !(a.position === 'absolute' && a.content !== 'none'); }).map((e) => `${Math.round(e.getBoundingClientRect().height)} ${e.textContent.slice(0, 24)}`).slice(0, 12),
          cut: [...document.querySelectorAll('.hp-tile>div,.hp-more')].filter((e) => vis(e)).filter((e) => { const r = e.getBoundingClientRect(), q = e.parentElement.getBoundingClientRect(); return r.top < q.top - 1 || r.bottom > q.bottom + 1; }).map((e) => e.textContent.slice(0, 30)).slice(0, 8) };
      });
      const rc = await rateShots(p, w, S, tag); if (rc.length) { console.log(w, '그래프', rc); process.exitCode = 1; }
      const low = await contrast(p, b); if (low.length) process.exitCode = 1;
      console.log(w, '글자 대비', low.length ? low : '모두 통과');
      console.log(w, JSON.stringify(m), errors.length ? errors : '');
    }));
  } finally { await b.close(); }
}
