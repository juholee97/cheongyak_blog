// 우리의 집 새 첫 화면(2026-12-24 확정 디자인, 문구 기준 preview/home_20261224/copy.md). 숫자는 모두 청약홈 자료(zip/apply_data.mjs)에서 센다. 손으로 적은 숫자는 없다.
// node zip/front.mjs --preview [--case few|none|bare] [--samples] [--date YYYY-MM-DD] [--shell 저장한_첫화면.html]
//                                 preview/front/<이름>.html. --shell: 사이트에서 받아 둔 첫 화면의 머리·테마 스타일 안에 넣어 본다. --samples: 예시 이슈 글(미리보기 전용)
// node zip/front.mjs --shot [--case …]    위 파일을 390·768·1024·1400 폭으로 찍고 넘침·누르는 크기·글자 대비를 잰다
// node zip/front.mjs --check              만든 공고로 여섯 경우 점검(워드프레스를 부르지 않는다)
// node zip/front.mjs --media              쓸 그림이 워드프레스에 있는지 읽기만 하고, 새로 올릴 그림을 적는다
// node zip/front.mjs --draft              임시 페이지(rebuild-test-home)와 그 템플릿을 만들거나 고치고 그림을 올린 뒤 다시 불러와 대조한다. 공개된 페이지면 멈춘다
//
// 켜기·끄기: 아래 스위치 셋과 zip/live.mjs(--plan·--go·--back). 켠 뒤에는 매일 실행(publish.mjs)이 frontPage()로 첫 화면을, updateInner()로 전국 결과·지역 페이지를 다시 만든다.
//
// 이슈 글(zip/front/notes.json) 꼴: { "notes": [ { "when": "12월 22일 발표", "title": "글 제목", "summary": "한 줄 소개", "date": "2026-12-22", "until": "2027-02-28", "url": "https://auleezip.com/…/" } ] }
//   date가 늦은 글부터 세 건, until(보여 줄 마지막 날)이 지나면 빠진다. 공개된 글만 적는다. "sample": true는 예시 — --samples 미리보기가 아니면 나가지 않는다.
//
// 이 파일은 node 기본 모듈만 바로 부른다. publish.mjs·site.mjs가 스위치를 읽으려고 부르므로, 계산 모듈(home·hub …)이 고쳐지는 중이어도 매일 실행이 멈추면 안 된다.
import assert from 'node:assert/strict';
import { readFile, readdir, writeFile, mkdir, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// 공개 스위치. 셋을 함께 켜고 node zip/live.mjs --go로 올린다(순서와 되돌리기는 그 파일 머리)
export const FRONT_LIVE = true; // 새 첫 화면·안쪽 머리
export const RESULTS_NATIONWIDE = true; // /results/ = 전국 결과 페이지. 그 전엔 「올해 청약 결과 모두 보기」가 사실이 아니다
export const HUBS_LIVE = ['siheung', 'sejong', 'busan', 'hwaseong', 'incheon', 'seoul', 'suwon', 'bucheon', 'namyangju', 'pyeongtaek', 'newlywed', 'youth', 'lotto']; // 공개한 지역 페이지의 키(zip/hubs/<키>.json). 매일 실행이 다시 만드는 것도 이 목록뿐
// 새 화면이 쓰는 워드프레스 사용자 템플릿 이름. 페이지의 template 값으로 고른다 — 본문·제목·틀이 한 번의 저장으로 같이 바뀌고 같이 돌아온다
export const FRONT_TPL = 'az-front', INNER_TPL = 'az-inner';
// 첫 화면의 워드프레스 주소·제목(지금과 같음)과 검색 설명. 설명은 발췌문으로 보낸다(Rank Math가 발췌문을 meta description으로 쓴다)
export const FRONT_PAGE = { slug: 'open-notices', title: '아파트 청약 공고 분석과 경쟁률', description: '지금 접수 중이거나 곧 접수가 시작되는 전국 아파트 청약 공고와 지역별 분양가, 최근 청약 결과를 청약홈 자료로 정리했습니다.' };

const ROOT = fileURLToPath(new URL('..', import.meta.url)), SITE = 'https://auleezip.com', PHOTOS = join(ROOT, 'data/zip_front_photos'), SIZES = join(PHOTOS, 'sizes'), MEDIA = join(ROOT, 'data/zip_front_media.json'), OUT = join(ROOT, 'preview/front');
const DRAFT = 'rebuild-test-home', kst = () => new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10), json = async (f, d) => JSON.parse(await readFile(f, 'utf8').catch((e) => { if (e.code === 'ENOENT' && d) return d; throw e; }));
// 사이트 안 링크. posts = 심층 분석 목록(site.mjs NAV와 같은 꼴), hubs = 공개된 지역 페이지만 { 지역 키: 주소 }, published = 공개된 주소 모음(있으면 링크를 모두 대조한다)
export const LINKS = { results: `${SITE}/results/`, posts: encodeURI(`${SITE}/category/심층-분석/`), hubs: {}, published: null };

let REGIONS, context, openList, priceOf, ratedOf, regionStats, shortNames, leftSum, yearOf, yearStats, lintHtml, n, sum, addDays, md, dot, dow, price, inRegion, placeOf, kindOf, cut, dayText, esc, rateText, baseName, receiptOf, record, liveDeep, loadRetired, wp, uploadMedia;
async function deps() {
  if (REGIONS) return;
  const [home, hub, ad, post, w, wk] = await Promise.all(['./home.mjs', './hub.mjs', './apply_data.mjs', './post.mjs', './wp.mjs', '../posts/weekly.mjs'].map((f) => import(f)));
  ({ esc } = wk); ({ rateText } = hub); ({ baseName, receiptOf, record } = ad); ({ liveDeep } = post); ({ loadRetired, wp, uploadMedia } = w);
  ({ context, openList, priceOf, ratedOf, regionStats, shortNames, leftSum, yearOf, yearStats, lintHtml, n, sum, addDays, md, dot, dow, price, inRegion, placeOf, kindOf, cut, dayText, REGIONS } = home);
}

/* ---------- 그림 ---------- */
const SKIP = new Set(['2026910280', '2026910283', '2026910281']); // 지도 2장, 글자표가 붙은 그림 1장
const SOFT = new Set(['2026000610']); // 1600px이지만 흐려서 화면 폭 가득은 쓰지 않는다
const jpegSize = (b) => { for (let i = 2; i < b.length;) { const m = b[i + 1]; if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; i += 2 + b.readUInt16BE(i + 2); } throw new Error('JPEG 크기를 못 읽음'); };
// 쓸 수 있는 그림: 조감도 장부(data/zip_views.json — 매일 실행이 미디어로 올린다)와 첫 화면용으로 모은 큰 그림(data/zip_front_photos/index.json)
async function catalogue() {
  const [views, extra] = await Promise.all([json(join(ROOT, 'data/zip_views.json')), json(join(PHOTOS, 'index.json'), '{}')]), out = new Map(), big = [];
  for (const [no, v] of Object.entries(views)) if (v.file && !SKIP.has(no)) out.set(no, { no, file: join(ROOT, v.file), label: v.label || '조감도', site: v.site || (/lh\.or\.kr/.test(v.page || '') ? 'LH 청약플러스 공고' : '분양 홈페이지'), mid: v.mid, name: `view-${no}.jpg` });
  for (const [no, v] of Object.entries(extra)) if (v?.file && !SKIP.has(no)) big.push({ no, file: join(PHOTOS, v.file), label: v.label || '조감도', site: v.site || '분양 홈페이지', name: `front-${no}.jpg` });
  const measure = async (p) => { if (!existsSync(p.file)) return false; [p.W, p.H] = jpegSize(await readFile(p.file)); return true; };
  for (const [no, p] of out) if (!await measure(p)) out.delete(no);
  for (const p of big) if (await measure(p) && !(out.get(p.no)?.W >= p.W * 0.9)) out.set(p.no, p); // 같은 크기가 이미 장부에 있으면 다시 올리지 않는다
  return out;
}
const widths = (W) => [...new Set([300, 768, 1024, 1536, 1600].map((k) => Math.min(k, W)))]; // 워드프레스가 만드는 폭 + 원본(1600까지)
// 화면용 사본(JPEG, 품질 80)을 만들어 둔다. 가장 큰 것이 올릴 파일이다
async function copies(list) {
  let b;
  try {
    for (const p of list) {
      const at = (await stat(p.file)).mtimeMs, files = widths(p.W).map((w) => [w, Math.round((p.H * w) / p.W), join(SIZES, `${p.no}-${w}.jpg`)]);
      p.copies = files;
      if ((await Promise.all(files.map(([, , f]) => stat(f).then((s) => s.mtimeMs > at, () => false)))).every(Boolean)) continue;
      const page = await (b ||= await (await import('playwright')).chromium.launch()).newPage();
      const made = await page.evaluate(async ([d, l]) => { const im = new Image(); im.src = d; await im.decode(); return l.map(([w, h]) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, w, h); return c.toDataURL('image/jpeg', 0.8); }); }, [`data:image/jpeg;base64,${(await readFile(p.file)).toString('base64')}`, files]);
      await page.close(); await mkdir(SIZES, { recursive: true });
      for (const [i, d] of made.entries()) await writeFile(files[i][2], Buffer.from(d.split(',')[1], 'base64'));
    }
  } finally { await b?.close(); }
}
// 무엇을 쓸지 고르는 계산에만 쓰는 그림 목록(크기만 맞고 주소는 임시)
const planMedia = async (cat) => Object.fromEntries([...cat].map(([no, p]) => [no, { sizes: widths(p.W).map((w) => [w, Math.round((p.H * w) / p.W), `${SITE}/wp-content/uploads/${kst().slice(0, 7).replace('-', '/')}/front-${no}-${w}x${Math.round((p.H * w) / p.W)}.jpg`]), label: p.label, site: p.site }]));
const localMedia = async (cat) => { await copies(cat.values()); return Object.fromEntries([...cat].map(([no, p]) => [no, { sizes: p.copies.map(([w, h]) => [w, h, `../../data/zip_front_photos/sizes/${no}-${w}.jpg`]), label: p.label, site: p.site }])); };
// 쓸 그림의 워드프레스 주소. 크기는 REST에서 읽어 data/zip_front_media.json에 둔다. upload: true일 때만 없는 그림을 올린다
export async function mediaFor(needs, { upload = false } = {}) {
  await deps();
  const cat = await catalogue(), [keep, sent] = await Promise.all([json(MEDIA, '{}'), json(join(ROOT, 'data/zip_media.json'), '{}')]), out = { media: {}, reused: [], uploaded: [], missing: [] }, old = addDays(kst(), -7);
  for (const { no, alt } of needs) {
    const p = cat.get(no); if (!p) { out.missing.push({ no, why: '그림 파일 없음' }); continue; }
    let id = p.mid || sent[p.name]?.id, fresh = false;
    if (!id && upload) { await copies([p]); id = await uploadMedia(p.copies.at(-1)[2], p.name, alt); fresh = true; }
    if (!id) { out.missing.push({ no, alt, file: p.name, W: p.W }); continue; }
    if (keep[no]?.mid !== id || keep[no].at < old) {
      const m = await wp(`media/${id}?_fields=id,source_url,media_details`).catch((e) => { if (/HTTP 404/.test(e.message)) return null; throw e; });
      if (!m) { out.missing.push({ no, alt, file: p.name, why: `미디어 ${id}가 워드프레스에 없음` }); continue; }
      const d = m.media_details, all = [...Object.values(d.sizes || {}).map((s) => [s.width, s.height, s.source_url]), [d.width, d.height, m.source_url]];
      keep[no] = { mid: id, at: kst(), sizes: all.filter(([w, h, u]) => Math.abs(w / h - d.width / d.height) < 0.03 && /^https:\/\/auleezip\.com\/wp-content\/uploads\/[\w./-]+$/.test(u)).sort((a, b) => a[0] - b[0]).filter((s, i, l) => !i || s[0] !== l[i - 1][0]) }; // 정사각으로 잘린 썸네일은 뺀다
    }
    if (!keep[no].sizes.length) { out.missing.push({ no, alt, file: p.name, why: '크기를 못 읽음' }); continue; }
    out.media[no] = { sizes: keep[no].sizes, label: p.label, site: p.site };
    out[fresh ? 'uploaded' : 'reused'].push({ no, id, name: p.name, W: p.W });
  }
  await writeFile(MEDIA, JSON.stringify(keep, null, 1));
  return out;
}
// 화면을 그리는 쪽이 쓰는 꼴. 공고번호 순서로 늘어놓아 무엇을 고를지가 늘 같다
function pictures(all, media) {
  const src = new Map(Object.keys(media).filter((no) => media[no].sizes?.length && !SKIP.has(no)).sort().map((no) => { const m = media[no], sizes = [...m.sizes].sort((a, b) => b[0] - a[0]); return [no, { no, sizes, W: sizes[0][0], H: sizes[0][1], label: m.label, site: m.site, credit: `${m.label} · ${m.site}` }]; }));
  // 무순위로 다시 나온 공고는 같은 단지의 앞 공고 그림을 쓴다(이름과 시·도가 같을 때만)
  const byNo = new Map(all.map((x) => [x.no, x])), key = (x) => `${x.region}|${baseName(x.name)}`, same = new Map(), needs = new Map();
  for (const no of src.keys()) if (byNo.has(no)) same.set(key(byNo.get(no)), no);
  const load = (no) => { const p = src.get(no); return p && { ...p, seen: (alt) => { if (!needs.get(no)) needs.set(no, alt || (byNo.has(no) ? `${bl(cut(byNo.get(no).name))} ${p.label}` : p.label)); } }; };
  return { of: async (x) => load(src.has(x.no) ? x.no : same.get(key(x))) || null, load, nos: [...src.keys()], byNo, needs };
}
// 자리마다 내려받을 수 있는 폭의 범위. 워드프레스가 늦게 받는 그림의 sizes 앞에 auto를 붙여 화면에 놓인 폭으로 고르게 하므로, 위아래로 잘려 크게 보이는 자리는 아래쪽을 768로 막고 작은 자리는 위쪽을 1024로 막는다
const SLOT = { hero: [1000, 1700], big: [700, 1700], tile: [700, 1100], pic: [700, 800], thumb: [250, 320] };
// sizes: 화면에서 차지하는 폭. first만 먼저 받고 나머지는 늦게 받는다
const img = (p, alt, sizes, slot, first) => {
  const [lo, hi] = SLOT[slot], up = [...p.sizes].reverse(), l = up.filter(([w]) => w >= lo && w <= hi).filter(([w], i, a) => !i || w > a[i - 1][0] * 1.1), use = l.length ? l : [up.filter(([w]) => w <= hi).at(-1) || up[0]], [w, h, src] = use.length > 1 ? use.at(-2) : use[0];
  p.seen(alt);
  return `<img src="${esc(src)}"${use.length > 1 ? ` srcset="${use.map(([k, , u]) => `${esc(u)} ${k}w`).join(', ')}" sizes="${sizes}"` : ''} width="${w}" height="${h}" alt="${esc(alt)}"${first ? ' fetchpriority="high"' : ' loading="lazy" decoding="async"'}>`;
};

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
const allWord = (today) => (RESULTS_NATIONWIDE ? `${yearWord(yearOf(today), today)} 청약 결과 모두 보기` : '청약 결과 모음 보기'); // 결과 페이지로 가는 두 링크의 글자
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
  if (!list.length) return { cells: 0, under: 0 };
  const plot = html.slice(html.indexOf('class="hr-cs"'), html.indexOf('class="hr-ct lo"')), count = (s) => (s.match(/<i /g) || []).length, low = plot.split('class="hr-c one"')[0], s = yearStats(list);
  assert.equal(count(plot), list.length); assert.equal(count(low), s.under); assert.equal(count(plot) - count(low), s.n - s.under);
  for (const g of REGIONS) {
    const l = list.filter((x) => inRegion(g, x)), of = (t) => (t.match(new RegExp(`<i class="r-${g.key}[ "]`, 'g')) || []).length;
    assert.equal(of(plot), l.length, g.key); assert.equal(of(low), underOf(l), g.key); assert.ok(css.includes(`#hp-r-${g.key}:checked`), `CSS에 없는 지역 ${g.key}`);
    assert.ok(html.includes(`<span class="hr-x x-${g.key}"><b>${n(underOf(l))}</b>1순위 미달`) && html.includes(`<span class="hr-x x-${g.key}"><b>${n(l.length - underOf(l))}</b>1대 1 이상`), g.key);
  }
  return { cells: count(plot), under: count(low) };
}

/* ---------- 이슈 글 ---------- */
// 꼴은 파일 맨 위. today <= until인 것만, 새 글부터 세 건까지. 예시(sample)는 미리보기 표시가 있을 때만
export function pickNotes(notes, today, samples = false) {
  const on = notes.filter((x) => today <= x.until && (samples || !x.sample)).sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 3);
  for (const x of on) assert.ok(x.title && x.when && x.summary && (x.sample || /^https:\/\//.test(x.url)), `이슈 글에 빠진 값: ${x.title}`);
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
  out.counts = { all: is(list), small: is(small), large: is(large), seoul: is(a), capital: is(b), rest: is(c), low: is(low), ok: is(ok) };
  out.lead = out.length ? n(list.length) : ''; // 견준 결과가 하나도 없으면 「모두 비교해 봤습니다」도 뺀다
  if (linked) out.push([out.length ? '단지마다 사정도 다릅니다.' : '단지마다 사정이 다릅니다.', '분양가가 주변 실거래가와 얼마나 차이 나는지, 언제 얼마가 필요한지, 당첨된 뒤 어떤 제한이 따르는지는 분석 글에서 확인하실 수 있습니다.']);
  return out;
}

/* ---------- 신혼희망타운 칸(2026-12-26) ---------- */
// 청약홈에는 경쟁률이 없어 신혼희망타운 페이지(zip/hubs/newlywed.json)가 모은 LH 발표 값에서 가장 높은 곳과 낮은 곳을 가져온다. 못 읽으면 한 줄을 남기고 그 칸만 뺀다
const KIND = 'newlywed', KIND_FROM = '2023';
export async function kindFacts(today) {
  try {
    const { cx, html } = await (await import('./hub.mjs')).open(KIND, today), list = cx.PAIRS.map((p) => p.x).filter((x) => x.date >= KIND_FROM && x.first), by = [...list].sort((a, b) => b.first.rate - a.first.rate);
    const one = (x) => { const name = cx.d.short[x.no]; assert.ok(name, `짧은 이름이 없음 ${x.no}`); return { no: x.no, rate: x.first.rate, name: `${name.replace(/\s*\([^)]*\)/g, '')}${/\d$/.test(name) ? '블록' : ''}` }; };
    assert.ok(by.length >= 10, `결과 ${by.length}곳`);
    return { n: by.length, hi: one(by[0]), lo: one(by.at(-1)), names: Object.fromEntries(list.map((x) => [x.no, one(x).name])), nos: [by.at(-1).no, by[0].no, ...[...list].sort((a, b) => (a.date < b.date ? 1 : -1)).map((x) => x.no)], page: html };
  } catch (e) { console.log(`첫 화면의 신혼희망타운 칸을 빼고 만듦: ${String(e.message).split('\n')[0]}`); return null; }
}
const kindBand = (k, p, url) => { const num = (r) => rateText(r).replace('대 1', '<small>대 1</small>'), cell = (t, x) => `<div><dt>${t}</dt><dd class="v">${num(x.rate)}</dd><dd>${keep(x.name)}</dd></div>`;
  return `<section class="hp-kind${p ? '' : ' np'}" aria-labelledby="hp-kind"><div class="hp-kind-t"><h2 id="hp-kind">신혼희망타운 경쟁률은 ${nw('청약홈에 나오지 않습니다')}</h2><p>LH가 직접 접수하고 결과도 단지마다 따로 발표합니다. ${KIND_FROM}년 이후 공고가 나온 ${n(k.n)}곳의 경쟁률을 ${k.hi.rate >= 10 && k.lo.rate < 1 ? '모아 보니, 단지에 따라 차이가 컸습니다.' : '모두 모았습니다.'}</p>
<dl>${cell('가장 높았던 곳', k.hi)}${cell('가장 낮았던 곳', k.lo)}</dl>
<a class="hp-go" href="${esc(url)}">신혼희망타운 경쟁률 모두 보기</a></div>${p ? `
<figure>${img(p, `${k.names[p.no]} 신혼희망타운 ${p.label}`, '(min-width:1000px) 47vw, 100vw', 'tile')}<figcaption>${esc(`${k.names[p.no]} ${p.credit}`)}</figcaption></figure>` : ''}</section>
`; };

/* ---------- 청년안심주택 칸(2026-12-26) ---------- */
// 청년안심주택 페이지(zip/hubs/youth.json)와 같은 자료(zip/youth.mjs)에서 보증금 1억원 기준 월세가 가장 낮은 곳과 가장 높은 곳을 가져온다. 못 읽으면 한 줄을 남기고 그 칸만 뺀다
const YOUTH = 'youth';
export async function youthFacts(today) {
  try {
    const { rows } = await (await import('./youth.mjs')).youthData(today), one = (x) => ({ code: x.code, gu: x.gu, name: x.short, at1: x.at1, year: +x.first.slice(0, 4) });
    assert.ok(rows.length >= 50, `월세를 읽은 단지 ${rows.length}곳`);
    const lo = one(rows[0]), hi = one(rows.at(-1)); assert.ok(lo.gu && hi.gu && lo.year && hi.year && hi.at1 - lo.at1 >= 10, `월세 ${lo.at1}~${hi.at1}만원`);
    return { n: rows.length, lo, hi, names: Object.fromEntries(rows.map((x) => [x.code, x.short])), nos: [hi.code, lo.code, ...[...rows].sort((a, b) => (a.first < b.first ? 1 : -1)).map((x) => x.code)] };
  } catch (e) { console.log(`첫 화면의 청년안심주택 칸을 빼고 만듦: ${String(e.message).split('\n')[0]}`); return null; }
}
const youthBand = (y, p, url) => { const gap = `${n(y.hi.at1 - y.lo.at1)}만원까지`, cell = (t, x) => `<div><dt>${t}</dt><dd class="v">${n(x.at1)}<small>만원</small></dd><dd>${keep(x.name)}</dd><dd>${x.year}년 첫 모집</dd></div>`;
  return `<section class="hp-youth${p ? '' : ' np'}" aria-labelledby="hp-youth"><div class="hp-youth-t"><h2 id="hp-youth">${y.lo.gu === y.hi.gu ? `같은 ${esc(y.lo.gu)}인데 청년안심주택 월세가 ${nw(gap)}` : `청년안심주택 월세는 단지에 따라 ${nw(gap)}`} ${nw('차이 납니다')}</h2><p>보증금을 1억원으로 맞췄을 때의 원룸 월세입니다. 공고에는 단지마다 다른 보증금으로 적혀 있어, 서울 ${n(y.n)}곳을 모두 같은 기준으로 다시 계산했습니다.</p>
<dl>${cell('가장 낮은 곳', y.lo)}${cell('가장 높은 곳', y.hi)}</dl>
<a class="hp-go" href="${esc(url)}">청년안심주택 ${n(y.n)}곳 월세 비교</a></div>${p ? `
<figure>${img(p, `${y.names[p.no]} ${p.label}`, '(min-width:1000px) 95vw, 115vw', 'hero')}<figcaption>${esc(`${y.names[p.no]} ${p.label}`)} · ${nw(esc(p.site))}</figcaption></figure>` : ''}</section>
`; };

/* ---------- 무순위 청약 칸(2026-12-27) ---------- */
// 무순위 청약 페이지(zip/hubs/lotto.json)와 같은 자료(zip/lotto.mjs)에서 지난 1년의 미달 건수와 남은 세대수별 경쟁률 중앙값을 가져온다. 못 읽거나 문장과 어긋나면 한 줄을 남기고 그 칸만 뺀다
const LOTTO = 'lotto';
export async function lottoFacts(today) {
  try {
    const [{ load, records }, { lottoData }] = await Promise.all([import('./apply_data.mjs'), import('./lotto.mjs')]), Z = await lottoData(records(await load()), today, await json(join(ROOT, 'zip/hubs/lotto.json')));
    const bands = Z.bands.map(({ name, n, under, mid }) => ({ name, n, under, mid })), share = (b) => b.under / b.n;
    assert.ok(Z.n >= 100 && Z.under > 0 && bands.every((b) => b.n >= 10 && b.mid >= 0.2), `무순위 ${Z.n}건, 미달 ${Z.under}건, 구간별 ${bands.map((b) => `${b.n}건 ${b.mid}`).join(' / ')}`);
    assert.ok(bands[0].name === '1세대' && bands.at(-1).name === '51세대 이상' && share(bands[0]) * 2 < share(bands.at(-1)), '1세대와 51세대 이상의 미달 차이가 작음');
    return { n: Z.n, under: Z.under, bands };
  } catch (e) { console.log(`첫 화면의 무순위 칸을 빼고 만듦: ${String(e.message).split('\n')[0]}`); return null; }
}
// 막대 높이는 경쟁률의 자릿수를 따른다: 0.1대 1이 바닥, 가장 높은 중앙값이 1. 미달(1대 1 아래)인 막대만 노랑
const lottoBand = (l, url) => { const h = (r) => Math.log10(r / 0.1), max = Math.max(...l.bands.map((b) => h(b.mid))), one = l.bands[0], many = l.bands.at(-1), low = l.bands.some((b) => b.mid < 1);
  const bar = (b) => `<li${b.mid < 1 ? ' class="u"' : ''} style="--h:${(h(b.mid) / max).toFixed(3)}"><b>${rateText(b.mid).replace('대 1', '<small>대 1</small>')}</b><div><strong>${esc(b.name).replace(' ', ' <br>')}</strong><span>${nw(`${n(b.n)}건,`)} ${nw(b.under ? `미달 ${n(b.under)}건` : '미달 없음')}</span></div></li>`;
  return `<section class="hp-lot" aria-labelledby="hp-lot"><div class="hp-lot-t"><h2 id="hp-lot">${nw('무순위 청약(줍줍)')} ${nw(`${n(l.n)}건 가운데`)} ${nw(`${n(l.under)}건은 미달되었습니다`)}</h2><p>무순위는 계약이 되지 않고 남은 집을 다시 모집하는 청약입니다. 지난 1년 동안 ${one.under ? `1세대만 나온 공고는 ${n(one.n)}건 가운데 ${n(one.under)}건만 미달되었지만` : '1세대만 나온 공고에는 미달이 없었지만'}, 51세대 이상 나온 공고는 ${n(many.n)}건 가운데 ${n(many.under)}건이 미달되었습니다.</p>
<a class="hp-go" href="${esc(url)}">무순위 신청 조건과 경쟁률</a></div>
<figure><ol>${[...l.bands].reverse().map(bar).join('')}</ol><figcaption><b>남은 세대수별 경쟁률 중앙값</b> 중앙값은 경쟁률을 순서대로 놓았을 때 한가운데 있는 ${low ? '값이고, 1대 1보다 낮으면 신청이 모자랐다는 뜻입니다' : '값입니다'}. 막대 높이는 경쟁률이 열 배가 될 때마다 같은 만큼 높아집니다.</figcaption></figure></section>
`; };

/* ---------- 첫 화면 ---------- */
const top = (when) => `<header class="hp-top"><a class="hp-logo" href="${SITE}/" aria-label="우리의 집"><ruby>우리<rt aria-hidden="true">aulee</rt></ruby>의 <ruby>집<rt aria-hidden="true">zip</rt></ruby></a><nav aria-label="주 메뉴"><a href="#open">청약 일정</a><a href="#rate">${when} 경쟁률</a><a href="#area">지역별 분양가</a><a href="${SITE}/method/">비교 기준</a></nav></header>`;
async function render(cx, pics) {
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
${feat.length ? `<div class="hp-shots">${feat.map((o, i) => `<figure class="f${i}">${img(o.p, `${bl(cut(o.x.name))} ${o.p.label}`, '(min-width:1000px) 116vw, max(100vw,150vh)', 'hero', !i)}<figcaption>${esc(o.p.credit)}</figcaption></figure>`).join('')}</div>` : `<p class="hp-day0" aria-hidden="true">${lead && lead.k !== 'x' ? +lead.k.slice(8) : +today.slice(8)}</p>`}
<div class="hp-in">
<div class="hp-say"><h1 id="hp-h1">${h1}</h1>${sub ? `<p>${sub}</p>` : ''}</div>
<div class="hp-feat">${feat.length ? feat.map((o, i) => `<div class="f${i}">${say(o)}</div>`).join('\n') : lone ? `<div class="f0">${say(lone)}</div>` : ''}</div>
${feat.length > 1 ? `<fieldset class="hp-pick"><legend>사진으로 볼 단지 고르기</legend>${feat.map((o, i) => `<input type="radio" name="hp-f" id="hp-f${i}"${i ? '' : ' checked'}><label for="hp-f${i}">${img(o.p, '', '96px', 'thumb')}<span><b>${nm(o.x)}</b><i>${placeOf(o.x)}</i></span></label>`).join('')}</fieldset>` : ''}
</div></section>`;

  /* 날짜별 공고 */
  const BIG = /g8|a12|a7|b6/; // 넓은 화면에서 절반 넘게 차지하는 자리
  // 오늘 접수가 끝나는 공고: 무엇이 끝나는지(무순위처럼 단계가 하나면 「오늘 접수 마감」)
  const ends = (o) => { if (o.rc.end !== today || !o.rest) return ''; const l = o.rest.filter((r) => r[2] === today && r[0] !== '접수').map((r) => r[0]); return `오늘 ${l.length ? `${l.join(', ')} ` : ''}접수 마감`; };
  const when = (o) => { const r = oldRate(o.x), e = ends(o); return e ? `<p class="t">${nw(e)}</p>${r ? `<p class="t">${nw(`1순위 경쟁률 ${r}`)}</p>` : ''}` : `<p class="t">${daysText(o)}${r ? ` ${nw(`1순위 ${r}`)}` : ''}</p>`; };
  const tileText = (o, num) => `<h3><a href="${esc(to(o.x))}">${nm(o.x)}</a></h3><p class="w">${nw(placeOf(o.x))} ${nw(esc(kindOf(o.x)))}${num ? '' : ` ${nw(`${n(o.x.fresh)}세대`)}`}</p><p class="p">${costText(o.x)} <small>${areaText(o.x)}</small></p>${when(o)}`;
  const tile = async (o, cls, sizes) => { const p = await pics.of(o.x), ok = p && !used.has(p.no); if (ok) used.add(p.no);
    return ok ? `<article class="hp-tile ${cls}">${img(p, `${bl(cut(o.x.name))} ${p.label}`, sizes, BIG.test(cls) ? 'big' : 'tile')}<div>${tileText(o)}<p class="c">${esc(p.credit)}</p></div></article>`
      : `<article class="hp-tile num ${cls}"><p class="u">${n(o.x.fresh)}<span>세대</span></p><div>${tileText(o, true)}</div></article>`; };
  // 같은 단지의 블록 여러 개는 그림 한 장에 묶는다
  const bundle = (list) => { const m = new Map(); for (const o of list) { const b = blockOf(names.get(o.x.no) || cut(o.x.name)), k = b ? `${b[1]}|${placeOf(o.x)}` : o.x.no; m.set(k, [...(m.get(k) || []), { o, base: b?.[1], blk: b?.[2] }]); } return [...m.values()]; };
  const blocks = async (b, cls, sizes) => { let p = null; for (const { o } of b) { p = await pics.of(o.x); if (p && !used.has(p.no)) break; p = null; } if (p) used.add(p.no); const rates = b.map(({ o }) => oldRate(o.x)), e = [...new Set(b.map(({ o }) => ends(o)))];
    return `<article class="hp-tile set${p ? '' : ' num'} ${cls}">${p ? img(p, `${b[0].base} ${p.label}`, sizes, BIG.test(cls) ? 'big' : 'tile') : `<p class="u" aria-hidden="true">${n(sum(b, ({ o }) => o.x.fresh))}<span>세대</span></p>`}<div><h3>${esc(b[0].base)}</h3><p class="w">${nw(placeOf(b[0].o.x))} ${nw(esc(kindOf(b[0].o.x)))}</p>${e.length === 1 && e[0] ? `<p class="t">${nw(e[0])}</p>` : ''}<ul>${b.map(({ o, blk }, i) => { const q = cost(o.x); return `<li><a href="${esc(to(o.x))}"><b>${blk}블록</b><span>${n(o.x.fresh)}세대</span><span class="p">${q ? `${price(q.price)} <small>${q.m}㎡</small>` : ''}</span>${rates[i] ? `<span>1순위 ${rates[i]}</span>` : ''}</a></li>`; }).join('')}</ul>${p ? `<p class="c">${esc(p.credit)}</p>` : ''}</div></article>`; };
  const listTile = (l, cls, k) => `<div class="hp-tile lst ${cls}"><h3>${l.every((o) => o.rc.start === k) ? `이 ${n(l.length)}곳도 ${+k.slice(8)}일에 접수가 시작됩니다` : `${+k.slice(8)}일에 함께 접수하는 ${n(l.length)}곳`}</h3><ul>${l.map((o) => `<li><a href="${esc(to(o.x))}"><b>${nm(o.x)}</b><span>${costText(o.x)} <small>${cost(o.x) ? `${cost(o.x).m}㎡` : ''}</small></span></a></li>`).join('')}</ul></div>`;
  const dayHead = (g) => (g.k === 'x' ? `<header class="hp-date"><h2>접수일은 공고문에서 확인하시기 바랍니다</h2><p>접수 ${n(g.list.length)}곳</p></header>`
    : `<header class="hp-date"><h2><span class="m">${+g.k.slice(5, 7)}월</span> <span class="n">${+g.k.slice(8)}<span class="s">일</span></span> <span class="w">${dow(g.k)}요일</span></h2><div><p>${g.k === today && closing(g) ? '오늘 접수 마감' : starts(g) ? '청약 시작' : '접수'} ${n(g.list.length)}곳${kinds(g.list)}</div></header>`);
  // 분양 공고가 아닌 것이 섞인 날: 있는 종류만 적고, 자격이 다르다는 말을 붙인다
  const kinds = (l) => { const a = l.filter((o) => o.x.src === 'apt').length, r = l.length - a, has = new Set(l.filter((o) => o.x.src !== 'apt').map(({ x }) => (x.special === '조합원 취소분' ? '취소분' : /재공급/.test(x.secd) ? '재공급' : '무순위'))), k = ['무순위', '취소분', '재공급'].filter((t) => has.has(t));
    return r ? `<br>${a ? `${nw(`분양 ${a}곳,`)} ` : ''}${nw(`${k.join('·')} ${r}곳`)}</p><p class="q">${k.length > 1 ? `${k[0]}${k[0] === '무순위' ? '와' : '과'} ${k.slice(1).join(', ')}` : k[0]}${k.at(-1) === '무순위' ? '는' : '은'} 신청 자격이 공고마다 다르니 먼저 확인하시기 바랍니다.</p>` : '</p>'; };
  // 큰 묶음: 12칸 벽. 남은 수에 맞는 짜임을 이어 붙여 빈칸이 생기지 않게 한다. 큰 자리부터 세대수가 많은 공고
  const LAY = { 1: ['a12'], 2: ['a7', 'a5'], 3: ['b6', 't3', 't3'], 4: ['t3', 'w6', 'w6', 't3'], '4b': ['b6', 's3', 's3', 'w6'] }, SIZE = { a12: 9, b6: 8, a7: 7, a5: 6, t3: 5, w6: 4, s3: 1 };
  // 잘려 보이는 자리는 높이에 맞춰 커지므로 보이는 폭보다 크게 적는다
  const SZ = { a12: '100vw', b6: '(min-width:1000px) 50vw, 60vw', a7: '(min-width:1000px) 58vw, 60vw', a5: '(min-width:1000px) 42vw, 60vw', t3: '(min-width:1000px) 62vw, 60vw', w6: '(min-width:1000px) 50vw, 60vw', s3: '(min-width:1000px) 31vw, 60vw' }; // 휴대폰에서는 두 칸이라 60vw — 3배 화면도 768을 받는다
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
  const strip = async (g) => { const bs = bundle(g.list); let h = ''; for (const b of bs) h += b.length > 1 ? await blocks(b, 'wide', '(min-width:1000px) 55vw, 100vw') : await tile(b[0].o, '', '(min-width:1000px) 53vw, 60vw'); return `<div class="hp-day k${Math.min(bs.length, 4)}">${dayHead(g)}<div class="hp-row">${h}</div></div>`; };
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
  const res = (list, f, unit) => `<ol>${list.map((x) => { const p = cost(x), s = second(x); return `<li><span class="v">${f(x)}<small>${unit}</small></span><a href="${esc(to(x))}"><span>${nm(x)}</span></a><span class="w">${nw(placeOf(x))}${p ? ` ${nw(`${p.m}㎡ ${price(p.price)}`)}` : ''}</span>${s ? `<span class="w">${s}</span>` : ''}${postOf(cx, x) ? '<span class="has">분석 글 있음</span>' : ''}</li>`; }).join('')}</ol>`;
  const more = `<a class="hp-go" href="${esc(urls.results)}">${allWord(today)}</a>`, poles = hot[0]?.first.rate >= 10 && left.length;
  // 숫자 열 개가 부르는 궁금증을 바로 푼다: 한 해의 공고를 모두 견준 결과와 분석 글
  const per = periodOf(all, today), asked = [...new Set([...hot, ...cold])].filter((x) => postOf(cx, x)), why = whyOf(per, asked.length), rows = [];
  for (const x of asked) { const p = await pics.of(x), h = hot.includes(x); if (p) used.add(p.no); // 바로 아래 지역 띠가 같은 그림을 다시 쓰지 않게
    rows.push(`<li><a href="${esc(postOf(cx, x))}"${p ? '' : ' class="np"'}>${p ? `<span class="pic">${img(p, `${bl(cut(x.name))} ${p.label}`, '(min-width:1000px) 260px, (min-width:641px) 300px, 46vw', 'pic')}</span>` : ''}<span class="say"><span class="k${h ? ' y' : ''}">${h ? rateText(x.first.rate).replace('대 1', '') : n(x.first.left)}<small>${h ? '대 1' : '세대 남음'}</small></span><b>${nm(x)}</b><span class="tp">${esc(cx.topics[x.no] || TOPIC)}</span>${second(x) ? `<span class="tp">${second(x)}</span>` : ''}${p ? `<span class="c">${esc(p.credit)}</span>` : ''}</span></a></li>`); }
  const posts = `<p class="hp-all"><a href="${esc(urls.posts)}">단지별 분석 글 모두 보기</a></p>`; // 예전 첫 화면에 있던 글 목록으로 가는 길. 어떤 날에도 한 번 나온다
  const ask = why.length ? `<div class="hp-why"><div><h3>무엇이 달랐는지, <em>하나씩 풀어 드립니다</em></h3>${why.lead ? `<p class="ld">${per.when === '올해' ? '올해' : `${per.when}에`} 나온 공고 가운데 경쟁률이 공개된 ${nw(`${why.lead}건을`)} 모두 비교해 봤습니다.</p>` : ''}${why.map(([a, b]) => `<p><b>${a}</b> ${b}</p>`).join('')}</div><div>${rows.length ? `<ul>${rows.join('')}</ul>` : ''}${posts}</div></div>` : posts;
  const results = rec.length ? `<section class="hp-res" aria-labelledby="hp-res"><div class="hp-res-h"><h2 id="hp-res">${poles ? '최근 한 달 청약 결과는 극과 극이었습니다' : '최근 한 달 청약 결과'}</h2><p>${md(from)} 이후 접수가 끝난 ${n(rec.length)}곳의 결과입니다.${under.length || left.length ? ` ${n(under.length)}곳은 1순위 신청이 모집 세대수에 못 미쳤고, 2순위까지 받고도 남은 물량은 모두 ${nw(`${n(leftSum(rec))}세대입니다.`)}` : ''}</p></div>
<div class="hp-res-c">${hot.length ? `<div class="hot"><h3>경쟁이 가장 치열했던 곳</h3>${res(hot, (x) => rateText(x.first.rate).replace('대 1', ''), '대 1')}</div>` : ''}${cold.length ? `<div class="cold"><h3>2순위까지 받고도 물량이 남은 곳</h3>${res(cold, (x) => n(x.first.left), '세대')}</div>` : ''}</div>
${ask}
${more}</section>` : `<section class="hp-res"><div class="hp-res-h"><h2>최근 한 달 사이에 결과가 나온 공고가 없습니다</h2></div>${posts}${more}</section>`;

  // 신혼희망타운 칸의 그림을 먼저 골라, 바로 위 지역 띠에 같은 그림이 나오지 않게 한다
  const kind = cx.kind && hubs.has(KIND) ? cx.kind : null, kindPic = kind && kind.nos.filter((no) => !used.has(no)).map((no) => pics.load(no)).find(Boolean) || null;
  if (kindPic) used.add(kindPic.no);
  const youth = cx.youth && hubs.has(YOUTH) ? cx.youth : null, youthPic = youth && youth.nos.map((no) => pics.load(no)).find(Boolean) || null;

  /* 지역: 그림 띠를 고르면 넓어진다 */
  const regionPic = async (g) => { const c = []; for (const no of pics.nos) { const x = pics.byNo.get(no); if (x && inRegion(g, x)) c.push([x.date, no]); } for (const [, no] of c.sort((a, b) => (a[0] !== b[0] ? (a[0] < b[0] ? 1 : -1) : a[1] < b[1] ? 1 : -1))) if (!used.has(no)) { used.add(no); return pics.load(no); } return c[0] ? pics.load(c[0][1]) : null; };
  const st = [], AREA_MAX = 4; // PC 지역 띠는 높이가 560px라 다섯 줄부터 지역 이름과 글자가 겹친다(2026-12-26 서울 6곳). 나머지는 위의 접수 일정과 지역 페이지에 있다
  for (const g of REGIONS) st.push({ g, s: regionStats(g, all, open, today), p: await regionPic(g), mine: open.filter(({ x }) => inRegion(g, x)) });
  const firstArea = st.reduce((a, x, i) => (x.s.open > st[a].s.open ? i : a), 0);
  const since = (l) => { const d = l.map((x) => x.date).sort()[0]; return `${d.slice(0, 4) === today.slice(0, 4) ? '' : `${+d.slice(0, 4)}년 `}${+d.slice(5, 7)}월`; }; // 결과 다섯 곳 가운데 가장 먼저 나온 공고의 달
  const area = st.map(({ g, s, p, mine }, i) => { const ps = s.latest.map((x) => x.p84.price), lo = ps.length ? Math.min(...ps) : null, hi = ps.length ? Math.max(...ps) : null, d = s.latest[0]?.date;
    const when = d ? `${d.slice(0, 4) === today.slice(0, 4) ? '' : `${+d.slice(0, 4)}년 `}${md(d)}` : '', px = p && pics.byNo.get(p.no);
    return `<div class="hp-area${p ? '' : ' np'}"><input type="radio" name="hp-a" id="hp-a-${g.key}"${i === firstArea ? ' checked' : ''}>${p ? img(p, '', '(min-width:1000px) 64vw, 60vw', 'tile') : ''}<label for="hp-a-${g.key}"><b>${g.name}</b>${lo ? (hi > lo ? `<span class="v r"><span>${eok(lo, true)}</span><span>${eok(hi)}</span></span>` : `<span class="v">${eok(lo)}</span>`) : '<span class="v"><span>84㎡ 없음</span></span>'}</label>
<div class="hp-more">${lo ? `<p>84㎡ 최고 분양가 ${lo === hi ? nw(`${price(lo)}원`) : `${nw(`${price(lo)}~`)}${nw(`${price(hi)}원`)}`}<br><small>${ps.length > 1 ? `${when}에 나온 공고 ${ps.length}건 기준` : `${nm(s.latest[0])}, ${when} 공고 기준`}</small></p>` : ''}${s.rated.length ? `<p>결과가 나온 최근 공고 ${nw(`${s.rated.length}건(${since(s.rated)} 이후)`)}${!s.under ? ' 가운데 1순위에서 미달된 곳은 없습니다' : s.under === s.rated.length ? '은 모두 1순위에서 미달되었습니다' : ` 가운데 ${s.under}건이 1순위에서 미달되었습니다`}</p>` : ''}${mine.length ? `<div><p>접수 중이거나 곧 접수하는 단지${mine.length > AREA_MAX ? ` ${n(mine.length)}곳 가운데 ${nw(`먼저 접수하는 ${AREA_MAX}곳`)}` : ''}</p><ul>${mine.slice(0, AREA_MAX).map((o) => `<li><a href="${esc(o.x.url)}"><span>${nm(o.x)}</span></a></li>`).join('')}</ul></div>` : '<p>지금 접수 중이거나 곧 접수하는 단지는 없습니다.</p>'}${hubs.has(g.key) ? `<a class="hp-go" href="${esc(urls.hub(g.key))}">${g.name} 청약 페이지</a>` : ''}${p ? `<p class="c">${esc(`${px ? bl(cut(px.name)) : ''} ${p.credit}`)}</p>` : ''}</div></div>`; }).join('\n');

  const ch = chart(cx);
  const start = all.reduce((a, x) => (x.date < a ? x.date : a), '9999');
  const html = `<div class="hp">
${top(ch.when)}
${hero}
${noteBand(cx.notes)}<div id="open">${openHtml}</div>
${ch.html}
${results}
<section class="hp-areas" id="area" aria-labelledby="hp-area"><div class="hp-areas-h"><h2 id="hp-area">지역별 최근 분양가를 ${nw("84㎡ 기준으로")} 모았습니다</h2><p>지역마다 가장 최근에 나온 공고의 84㎡ 최고 분양가입니다. 지역을 누르면 접수 중이거나 곧 접수하는 단지와 최근 1순위 결과까지 볼 수 있습니다.</p></div>
<fieldset class="hp-acc"><legend>지역 고르기</legend>
${area}
</fieldset>
<details class="hp-note"><summary>지역별 분양가 기준</summary><p>지역마다 가장 최근에 나온 분양 공고에서 84㎡ 최고 분양가를 가져왔습니다. 같은 날 공고가 여러 건 나온 지역은 공고별 최고 분양가 가운데 가장 낮은 금액과 가장 높은 금액을 함께 적었습니다. 미달은 1순위 신청이 일반공급 세대수보다 적었다는 뜻입니다. 신혼희망타운, 지분적립형, 토지임대부, 조합원 취소분은 조건이 달라 넣지 않았습니다.</p></details></section>
${kind ? kindBand(kind, kindPic, urls.hub(KIND)) : ''}${cx.lotto && hubs.has(LOTTO) ? lottoBand(cx.lotto, urls.hub(LOTTO)) : ''}${youth ? youthBand(youth, youthPic, urls.hub(YOUTH)) : ''}<section class="hp-about" aria-labelledby="hp-about"><h2 id="hp-about">청약홈 자료로 만드는 청약 블로그입니다</h2><div><p>‘우리의 집’은 청약홈에 공개된 분양 공고와 경쟁률을 모아 알기 쉽게 풀어 쓰는 블로그입니다. ${dot(start).replace('.', '년 ')}월 공고부터 모았고, 지금 보시는 화면은 ${md(cx.at)}에 받은 자료를 기준으로 합니다.${cx.notes.length ? ' 제도가 바뀌거나 큰 이슈가 있을 때는 정부 발표를 확인해 따로 정리합니다.' : ''}</p><p>청약이나 투자를 권하는 글이 아닙니다. 신청하기 전에는 입주자모집공고 원문을 꼭 확인하시기 바랍니다.</p>${open.length ? notes : ''}<nav class="hp-links" aria-label="사이트 안내"><a href="${SITE}/about/">소개</a><a href="${SITE}/method/">비교 기준</a><a href="${SITE}/privacy/">개인정보처리방침</a></nav></div></section>
</div>`;
  return { html, open, feat, rec, ch, why };
}

/* ---------- 만들기·대조 ---------- */
const text1 = (h) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const norm = (u) => { try { return decodeURI(u).toLowerCase(); } catch { return u.toLowerCase(); } };
// 하나라도 어긋나면 던진다. 부르는 쪽은 지금 공개된 화면을 그대로 둔다
function verify(cx, { html, open, rec, ch }, css, { samples, local }) {
  assert.deepEqual(lintHtml(html.replace(/<img /g, '<i ')), []); // 그림은 여기서 쓰므로 그 항목만 뺀다
  assert.ok(!/<script|<style|<iframe|<link|\son\w+\s*=|javascript:|—/i.test(html), '스크립트·이벤트 속성·긴 줄표');
  const t = text1(html);
  for (const o of open) { assert.ok(html.includes(esc(o.x.url)) || cx.hubs.size || postOf(cx, o.x), `빠진 공고 ${o.x.no}`); const p = priceOf(o.x); if (p) assert.ok(t.includes(price(p.price)), `분양가 ${o.x.no}`); assert.ok(t.includes(n(o.x.fresh)), `세대수 ${o.x.no}`); }
  // 날짜별 묶음에 모든 공고가 한 번씩 링크로 있다(지역 칸은 따로)
  const part = html.slice(html.indexOf('id="open"'), html.indexOf(ch.list.length ? 'id="rate"' : 'class="hp-res"')), links = (part.match(/<a href=/g) || []).length;
  assert.equal(links, open.length, `날짜별 링크 ${links} ≠ ${open.length}`);
  if (leftSum(rec)) assert.ok(t.includes(`${n(leftSum(rec))}세대입니다`), '남은 세대 합');
  // 사이트 안 링크: 지금 공개된 분석 글(또는 옮겨 간 주소)·공개된 지역 페이지·고정 페이지뿐
  const ok = new Set([...cx.all.map((x) => postOf(cx, x)), ...cx.notes.map((x) => x.url), ...Object.values(cx.urls.hubs), cx.urls.results, cx.urls.posts, ...['', 'about/', 'method/', 'privacy/'].map((s) => `${SITE}/${s}`)].filter(Boolean).map(esc)), hrefs = [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
  for (const u of hrefs) {
    if (u.startsWith('#')) { assert.ok(html.includes(`id="${u.slice(1)}"`) || samples, `갈 곳 없는 링크 ${u}`); continue; }
    assert.ok(/^https:\/\//.test(u), `바깥 주소가 아님 ${u}`);
    if (u.startsWith(SITE)) assert.ok(ok.has(u) && (!cx.urls.published || u === `${SITE}/` || u === esc(cx.urls.posts) || cx.urls.published.has(norm(u))), `공개된 글이 아닌 링크 ${u}`);
  }
  assert.equal(hrefs.filter((u) => u === esc(cx.urls.posts)).length, 1, '분석 글 목록 링크');
  // 그림: 워드프레스 미디어에서만 받는다. 그림마다 출처가 있다
  for (const [, u] of html.matchAll(/(?:src="|srcset="|, )((?:https?:|\.\.)[^" ]+)(?= \d+w|")/g)) assert.ok(local || /^https:\/\/auleezip\.com\/wp-content\/uploads\//.test(u), `밖에서 받는 그림 ${u}`);
  assert.ok(!/@import|url\(|<\/style/i.test(css), 'CSS가 밖에서 받는 것이 있음');
  assert.ok(samples || (!cx.notes.some((x) => x.sample) && !html.includes('href="#news"')), '예시 이슈 글');
  // 쓰지 않기로 한 말: 태그 사이에 걸쳐 있어도 찾는다
  for (const w of [...BAN, ...(RESULTS_NATIONWIDE ? [] : ['청약 결과 모두 보기'])]) for (const s of [html, html.replace(/<[^>]+>/g, ''), t]) assert.ok(!s.includes(w), `쓰지 않는 말: ${w}`);
  const size = Buffer.byteLength(html); assert.ok(size < 100e3, `본문 ${size}바이트`);
  return checkChart(ch, css);
}
// 첫 화면 본문. media = mediaFor()가 돌려준 그림만 쓴다(없으면 그림 없는 칸으로). data = 점검용으로 만든 자료(없으면 받아 둔 청약홈 자료)
export async function buildFront({ today = kst(), urls = LINKS, media = {}, notes = [], ask = {}, kind = null, youth = null, lotto = null, samples = false, local = false, data = null } = {}) {
  await deps();
  const css = await readFile(join(ROOT, 'zip/front.css'), 'utf8'), base = data || { ...await context(today), retired: await loadRetired() }, u = { ...LINKS, ...urls };
  const cx = { ...base, today, notes: pickNotes(notes, today, samples), topics: ask, kind, youth, lotto, hubs: new Set(Object.keys(u.hubs)), urls: { ...u, hub: (k) => u.hubs[k] } }, pics = pictures(cx.all, media), r = await render(cx, pics), chart = verify(cx, r, css, { samples, local }), per = periodOf(cx.all, today);
  const facts = { today, at: cx.at, h1: text1(r.html.match(/<h1[^>]*>(.*?)<\/h1>/)[1]).trim(), open: r.open.length, hero: r.feat.map((o) => o.x.no), rated: per.list.length, year: per.y, cells: chart.cells, under: chart.under, rec: r.rec.length, recUnder: r.rec.filter((x) => x.under).length, left: leftSum(r.rec), why: r.why.counts || null, regions: Object.fromEntries(REGIONS.map((g) => { const l = per.list.filter((x) => inRegion(g, x)); return [g.key, [underOf(l), l.length]]; })), heads: r.ch.heads, posts: [...r.html.matchAll(/<li><a href="(https:\/\/auleezip[^"]+)"/g)].length, images: (r.html.match(/<img /g) || []).length, notes: cx.notes.length, bytes: Buffer.byteLength(r.html), cssBytes: Buffer.byteLength(css) };
  assert.equal(facts.cells, facts.rated); assert.equal(facts.under, underOf(per.list));
  return { html: r.html, css, needs: [...pics.needs].map(([no, alt]) => ({ no, alt })), facts };
}
export const block = (html) => `<!-- wp:html -->\n${html}\n<!-- /wp:html -->`;
const texts = async () => ({ ask: await json(join(ROOT, 'zip/front/ask.json')), notes: (await json(join(ROOT, 'zip/front/notes.json'))).notes });
// 지역 페이지의 워드프레스 주소(zip/hubs/<키>.json의 slug): { 키: '시흥-청약' }. 쓰다 만 파일 하나 때문에 다른 지역까지 멈추지 않게, 못 읽는 파일은 알리고 건너뛴다
export const hubSlugs = async () => { const dir = join(ROOT, 'zip/hubs'), out = {}; for (const f of (await readdir(dir)).filter((f) => f.endsWith('.json'))) { const { slug } = await json(join(dir, f)).catch((e) => { console.log(`zip/hubs/${f}를 읽지 못해 건너뜀: ${e.message}`); return {}; }); if (slug) out[f.slice(0, -5)] = slug; } return out; };
export const urlOf = (slug) => `${SITE}/${encodeURIComponent(slug).toLowerCase()}/`; // 워드프레스는 한글 주소를 소문자 퍼센트로 돌려준다
// 지금 공개된 글·페이지 주소(읽기만). 임시글로 가는 링크를 막는 데 쓴다. soon: 이번에 함께 공개할 지역 페이지의 키(zip/live.mjs)
export async function published(soon = []) {
  await deps();
  const out = new Set(), hubs = {}, slugs = await hubSlugs(), key = (s) => Object.keys(slugs).find((k) => slugs[k] === norm(s));
  for (const kind of ['posts', 'pages']) for (let page = 1; ; page++) { const l = await wp(`${kind}?status=publish&per_page=100&page=${page}&_fields=link,slug`); for (const x of l) { out.add(norm(x.link)); if (kind === 'pages' && key(x.slug)) hubs[key(x.slug)] = x.link; } if (l.length < 100) break; }
  for (const k of soon) { assert.ok(slugs[k], `zip/hubs/${k}.json에 slug가 없음`); hubs[k] ||= urlOf(slugs[k]); out.add(norm(hubs[k])); }
  return { published: out, hubs };
}
// 청약홈 자료 새로 받기(5분까지). 하루 한 번 — 오늘 받은 것이면 다시 받지 않고, 첫 화면·전국 결과·지역 페이지가 같이 쓴다. 이틀 넘게 묵은 자료면 던진다
let fresh;
export const refreshOnce = (today = kst()) => (fresh ||= (async () => {
  await deps();
  let { at } = await context(today);
  if (at < kst()) {
    const { spawnSync } = await import('node:child_process'), r = spawnSync(process.execPath, [join(ROOT, 'zip/apply_data.mjs'), '--refresh'], { cwd: ROOT, encoding: 'utf8', timeout: 300e3, windowsHide: true });
    ({ at } = await context(today));
    if (r.status !== 0) console.log(`청약홈 자료를 다 받지 못해 ${at}에 받아 둔 자료로 만듦: ${`${r.stdout || ''}\n${r.error?.message || ''}`.split('\n').filter((l) => /받지 못함|≠|ETIMEDOUT/.test(l)).join(' / ') || '까닭 모름'}`);
  }
  assert.ok((Date.parse(today) - Date.parse(at)) / 864e5 <= 2, `청약홈 자료가 ${at}에 받은 것(이틀 넘음)`);
  return at;
})());
// 그림을 고르고(올리고) 본문을 만든다. 만든 뒤 쓰는 그림이 고른 그림을 벗어나지 않는지 본다. site = published() 결과
export async function produce(today, { upload, extra = {}, site }) {
  await deps();
  const cat = await catalogue(), urls = { ...LINKS, ...(site || await published()) }, t = { ...await texts(), kind: urls.hubs[KIND] ? await kindFacts(today) : null, youth: urls.hubs[YOUTH] ? await youthFacts(today) : null, lotto: urls.hubs[LOTTO] ? await lottoFacts(today) : null }, plan = await buildFront({ today, urls, media: await planMedia(cat), ...t, ...extra });
  const m = await mediaFor(plan.needs, { upload }), out = await buildFront({ today, urls, media: m.media, ...t, ...extra });
  assert.ok(out.needs.every(({ no }) => m.media[no]));
  return { ...out, m };
}
// 매일 실행(publish.mjs)이 부른다: 청약홈 자료를 다시 받고(5분까지) 본문을 만든다. 어떤 까닭으로든 못 만들면 한 줄을 남기고 null — 지금 공개된 화면을 그대로 둔다. 사이트가 잠깐 답을 못 한 것이면 false(publish.mjs가 쉬었다 다시 부른다, 2026-12-27)
export async function frontPage(today = kst()) {
  try {
    await onTemplate(FRONT_PAGE.slug, FRONT_TPL);
    await refreshOnce(today); if (HUBS_LIVE.includes(YOUTH)) await refreshYouth();
    const o = await produce(today, { upload: true });
    console.log(`새 첫 화면 ${Math.round(o.facts.bytes / 1024)}KB · 접수 ${o.facts.open}건 · 그림 ${o.needs.length}장(새로 올림 ${o.m.uploaded.length}, 못 쓴 것 ${o.m.missing.length}) · 자료 ${o.facts.at}`);
    return block(o.html);
  } catch (e) { console.log(`새 첫 화면을 만들지 못해 지금 공개된 화면을 그대로 둠: ${String(e.message).split('\n')[0]}`); return isShaky(e) ? false : null; }
}
// 공개된 페이지가 새 템플릿을 쓰고 그 템플릿이 지금 코드와 같은가. 아니면 던진다 — 스위치만 켜고 아직 안 올렸거나 되돌린 뒤에 새 본문이 옛 틀에 들어가지 않게
async function onTemplate(slug, tpl) {
  await deps();
  const site = await import('./site.mjs'), want = tpl === FRONT_TPL ? site.FRONT_TEMPLATE : site.INNER_TEMPLATE, [page] = await wp(`pages?slug=${encodeURIComponent(slug)}&status=publish&context=edit`);
  assert.ok(page?.template === tpl, `${page ? '아직 새 틀을 쓰지 않는 페이지' : '공개된 페이지가 없음'}(${slug}) — node zip/live.mjs --go`);
  assert.ok((await wp(`templates/twentytwentyfive//${tpl}?context=edit`)).content.raw.trim() === want?.trim(), `${tpl} 템플릿이 지금 스타일과 다름 — node zip/site.mjs --go`);
  return page;
}
// 안쪽 페이지 한 벌. which = 'results' 또는 지역 키. site = published() 결과. 자료·글과 어긋나면 던진다
export async function innerPage(which, today, site) {
  await deps();
  let o;
  if (which === 'results') { const { buildResults } = await import('./home.mjs'), hubs = Object.fromEntries(Object.entries(site.hubs).filter(([k]) => k === KIND || REGIONS.some((g) => g.key === k))); o = { slug: 'results', ...buildResults(await context(today), SITE, hubs) }; }
  else {
    const hub = await import('./hub.mjs'), { d, cx, posts, html } = await hub.open(which, today), bad = hub.lint(cx, html, posts);
    assert.ok(!bad.length, `${bad.slice(0, 3).join(' / ')}${bad.length > 3 ? ` 외 ${bad.length - 3}건` : ''}`);
    o = { slug: d.slug, title: d.title, description: d.description, html };
  }
  for (const [, u] of o.html.matchAll(/href="([^"]*)"/g)) assert.ok(!u.startsWith(SITE) || u === `${SITE}/` || site.published.has(norm(u)), `공개된 글이 아닌 링크 ${u}`);
  return { ...o, html: block(o.html) };
}
// 청년안심주택 자료를 받는다(zip/youth.mjs --daily). 한 번 실행할 때 한 번만 — 첫 화면의 칸과 청년안심주택 페이지가 같이 쓴다. 못 받으면 받아 둔 자료로 만들고, 이틀 넘게 묵은 자료면 글 검사가 막는다
let youthDone;
async function refreshYouth() {
  if (youthDone) return; youthDone = true;
  const { spawnSync } = await import('node:child_process'), r = spawnSync(process.execPath, [join(ROOT, 'zip/youth.mjs'), '--daily'], { cwd: ROOT, encoding: 'utf8', timeout: 300e3, windowsHide: true });
  if (r.status !== 0) console.log(`청년안심주택 자료를 새로 받지 못함: ${`${r.stderr || ''}\n${r.error?.message || ''}`.split('\n').find((l) => /Error|못|ETIMEDOUT/.test(l)) || '까닭 모름'}`);
}
// 무순위 페이지의 새 공고문 글자를 받는다(zip/notice_text.mjs --daily, 3분 안). 한 번 실행할 때 한 번만. 신청 지역을 읽지 못한 공고가 매일 기록에 남게 그 출력을 그대로 찍는다. 못 받으면 있는 자료로 만든다(2026-12-27)
let noticesDone;
async function refreshNotices() {
  if (noticesDone) return; noticesDone = true;
  const { spawnSync } = await import('node:child_process'), r = spawnSync(process.execPath, [join(ROOT, 'zip/notice_text.mjs'), '--daily'], { cwd: ROOT, encoding: 'utf8', timeout: 200e3, windowsHide: true });
  if (r.stdout?.trim()) console.log(r.stdout.trim());
  if (r.status !== 0) console.log(`무순위 공고문을 새로 받지 못함: ${`${r.stderr || ''}\n${r.error?.message || ''}`.split('\n').find((l) => /Error|못|ETIMEDOUT/.test(l)) || '까닭 모름'}`);
}
// 사이트가 잠깐 답을 못 한 것인가(502·503·504, 끊김, 시간 초과). 글 검사에 걸린 것처럼 다시 해도 같은 오류는 아니다
export const isShaky = (e) => e?.name === 'TimeoutError' || /^워드프레스 .* HTTP 50[234]( |$)|^fetch failed$|^terminated$/.test(e?.message || '');
// 매일 실행이 부른다: 이미 새 틀로 공개된 안쪽 페이지를 다시 만들어 올린다. 못 만들면 한 줄을 남기고 지금 공개된 것을 그대로 둔다(던지지 않는다)
// 돌려주는 값: 'ok' | 'later'(사이트가 잠깐 답을 못 함 — publish.mjs가 쉬었다 다시 부른다) | 'no'
export async function updateInner(which, today = kst()) {
  try {
    await deps();
    const page = await onTemplate(which === 'results' ? 'results' : (await hubSlugs())[which], INNER_TPL);
    await refreshOnce(today); if (which === YOUTH) await refreshYouth(); if (which === 'lotto') await refreshNotices();
    const o = await innerPage(which, today, await published()), body = { title: o.title, content: o.html, excerpt: o.description }, same = (p) => Object.keys(body).every((k) => p[k].raw === body[k]);
    if (which === 'results') { const ids = [...page.content.raw.matchAll(/ id="(r-[^"]+)"/g)].map((m) => m[1]).filter((id) => !o.html.includes(` id="${id}"`)); assert.ok(!ids.length, `없어지는 자리 ${ids.join(', ')}`); }
    if (!same(page)) await wp(`pages/${page.id}`, { method: 'POST', body });
    const ok = same(page) || same(await wp(`pages/${page.id}?context=edit`));
    console.log(`${ok ? '✓' : '✗ 다시 불러온 값이 다름'} 페이지 ${o.slug} ${Math.round(Buffer.byteLength(o.html) / 1024)}KB ${page.link}`);
    return ok ? 'ok' : 'no';
  } catch (e) { console.log(`${which === 'results' ? '전국 결과' : `지역(${which})`} 페이지를 다시 만들지 못해 지금 공개된 것을 그대로 둠: ${String(e.message).split('\n')[0]}`); return isShaky(e) ? 'later' : 'no'; }
}

/* ---------- 미리보기 ---------- */
const CASES = {
  few: (cx) => { const keep = new Set(openList(cx.all, cx.today, cx.verified).slice(-3).map((o) => o.x.no)); return { ...cx, all: cx.all.filter((x) => !(receiptOf(x)?.end >= cx.today) || x.rent || x.presale || keep.has(x.no)) }; },
  none: (cx) => ({ ...cx, all: cx.all.filter((x) => !(receiptOf(x)?.end >= cx.today) || x.rent || x.presale) }),
  bare: (cx) => cx,
};
// 워드프레스가 첫 화면 템플릿을 그린 꼴. live = 받아 둔 첫 화면이면 그 머리·테마 스타일·body를 그대로 쓰고 가운데만 바꾼다(스크립트는 뺀다)
async function wrap(html, css, live) {
  const { FONT } = await import('./site.mjs'), inner = `<div class="wp-site-blocks">
${FONT}<style>${css}</style>

<main id="wp--skip-link--target" class="wp-block-group hp-main is-layout-flow wp-block-group-is-layout-flow">
<div class="entry-content hp-content wp-block-post-content is-layout-flow wp-block-post-content-is-layout-flow">
${html.replace(/<img [^>]*loading="lazy"[^>]*>/g, (t) => t.replace(' sizes="', ' sizes="auto, '))}
</div>
</main>
</div>`;
  if (!live) return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>우리의 집</title></head><body class="home">${inner}</body></html>`;
  const s = live.replace(/<script\b[\s\S]*?<\/script>/g, '').replace(/<link[^>]+(?:dns-prefetch|modulepreload|preload|EditURI|shortlink|canonical|alternate|icon)[^>]*>/g, ''), a = s.indexOf('<div class="wp-site-blocks">');
  assert.ok(a > 0 && s.includes('</body>'), '받아 둔 첫 화면의 꼴이 다름');
  return `${s.slice(0, a)}${inner}\n</body></html>`;
}
async function preview({ name, today, samples, shell }) {
  await deps();
  const cat = await catalogue(), t = await texts();
  if (samples) t.notes = await json(join(ROOT, 'preview/home_20261224/notes.json'));
  let media = await localMedia(cat), data = { ...await context(today), retired: await loadRetired() };
  if (name) data = CASES[name](data);
  if (name === 'bare') for (const o of openList(data.all, data.today, data.verified)) for (let p; (p = await pictures(data.all, media).of(o.x));) { media = { ...media }; delete media[p.no]; } // 같은 단지의 앞 공고 그림까지 뺀다
  const slugs = await hubSlugs(), hubs = Object.fromEntries(HUBS_LIVE.map((k) => [k, urlOf(slugs[k])])), opt = { today: data.today, data, ...t, kind: await kindFacts(data.today), youth: await youthFacts(data.today), lotto: await lottoFacts(data.today), urls: { ...LINKS, hubs }, samples }, r = await buildFront({ ...opt, media, local: true });
  const real = await buildFront({ ...opt, media: Object.fromEntries(Object.entries(await planMedia(cat)).filter(([no]) => media[no])) }); // 사이트 주소가 붙었을 때의 본문 크기
  await mkdir(OUT, { recursive: true });
  const f = join(OUT, `${name || 'index'}.html`);
  await writeFile(f, await wrap(r.html, r.css, shell && await readFile(shell, 'utf8')));
  console.log(`${f}\n본문 ${n(real.facts.bytes)}바이트 · CSS ${n(r.facts.cssBytes)}바이트 · 그림 ${r.needs.length}장: ${r.needs.map((x) => x.no).join(' ')}`);
  console.log(JSON.stringify({ ...r.facts, heads: undefined }));
  return f;
}

// 그림 위 글자: 글자를 지운 화면을 찍어 글자 뒤 픽셀의 밝은 쪽(어두운 글자면 어두운 쪽) 5%와 견준다. 머리 그림은 고를 수 있는 것을 모두 본다
async function contrast(p, b) {
  const q = await b.newPage(), low = [], picks = await p.evaluate(() => Math.max(1, document.querySelectorAll('.hp-pick input').length));
  for (let i = 0; i < picks; i++) {
    const items = await p.evaluate((k) => {
      document.getElementById('hp-no')?.remove(); const r = document.getElementById(`hp-f${k}`); if (r) r.checked = true;
      const root = k ? document.querySelectorAll('.hp-hero') : [document.querySelector('.hp')], out = [];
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

async function shoot(name) {
  const { chromium } = await import('playwright'), { blockAnalytics } = await import('./shot.mjs'), b = await chromium.launch(), S = join(OUT, 'shots'), tag = name ? `case_${name}_` : '', file = join(OUT, `${name || 'index'}.html`);
  await mkdir(S, { recursive: true });
  try {
    await Promise.all([[390, 844], [768, 1024], [1024, 768], [1400, 900]].map(async ([w, h]) => {
      const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: w === 390 ? 2 : 1 }), errors = [];
      p.on('requestfailed', (r) => errors.push(r.url())); await blockAnalytics(p);
      await p.goto(pathToFileURL(file).href, { waitUntil: 'networkidle' });
      await p.screenshot({ path: join(S, `${tag}${w}_first.png`) });
      // loading을 eager로 바꾸지 않는다: sizes의 auto가 풀려 다른 크기를 다시 고르느라 빈 칸으로 찍힌다. 굴려서 받고 그대로 푼다
      const blank = await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 400) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 80)); } scrollTo(0, 0); const l = [...document.images].filter((i) => i.getClientRects().length); await Promise.all(l.map((i) => i.decode().catch(() => {}))); return l.filter((i) => !i.complete || !i.naturalWidth).map((i) => i.currentSrc); });
      if (blank.length) errors.push(...blank);
      await p.waitForLoadState('networkidle');
      await p.screenshot({ path: join(S, `${tag}${w}.png`), fullPage: true });
      const m = await p.evaluate(() => {
        const W = innerWidth, vis = (e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
        return { over: document.documentElement.scrollWidth - W, height: document.documentElement.scrollHeight, gap: Math.round(document.querySelector('.hp').getBoundingClientRect().top + scrollY),
          clip: [...document.querySelectorAll('.hp h1,.hp h2,.hp h3,.hp p,.hp a,.hp b,.hp li,.hp dd,.hp .v')].filter((e) => vis(e) && (e.getBoundingClientRect().right > W + 0.5 || e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline')).map((e) => `${e.className} ${e.textContent.slice(0, 30)}`).slice(0, 8),
          small: [...document.querySelectorAll('.hp a,.hp label,.hp summary')].filter((e) => { if (!vis(e)) return false; const r = e.getBoundingClientRect(), a = getComputedStyle(e, '::after'); return r.height < 44 && !(a.position === 'absolute' && a.content !== 'none'); }).map((e) => `${Math.round(e.getBoundingClientRect().height)} ${e.textContent.slice(0, 24)}`).slice(0, 12),
          cut: [...document.querySelectorAll('.hp-tile>div,.hp-more')].filter((e) => vis(e)).filter((e) => { const r = e.getBoundingClientRect(), q = e.parentElement.getBoundingClientRect(); return r.top < q.top - 1 || r.bottom > q.bottom + 1; }).map((e) => e.textContent.slice(0, 30)).slice(0, 8) };
      });
      const rc = await rateShots(p, w, S, tag); if (rc.length) { console.log(w, '그래프', rc); process.exitCode = 1; }
      const low = await contrast(p, b); if (low.length) process.exitCode = 1;
      if (m.over > 0 || m.gap || m.clip.length || m.small.length || m.cut.length || errors.length) process.exitCode = 1;
      console.log(w, '글자 대비', low.length ? low : '모두 통과', JSON.stringify(m), errors.length ? errors : '');
    }));
  } finally { await b.close(); }
}

/* ---------- 임시 페이지(메인이 실행) ---------- */
async function draft(today) {
  await deps();
  const tplSlug = `page-${DRAFT}`, tplPath = `templates/twentytwentyfive//${tplSlug}`, [old] = await wp(`pages?slug=${DRAFT}&status=draft,private,publish,future,pending&context=edit`);
  if (old && !['draft', 'private'].includes(old.status)) throw new Error(`${DRAFT} 페이지가 ${old.status} 상태 — 임시 페이지에만 쓴다`);
  const { FRONT_TEMPLATE } = await import('./site.mjs'), o = await produce(today, { upload: true }), content = block(o.html), body = { slug: DRAFT, title: '첫 화면 시험', content, status: old?.status || 'draft' };
  assert.ok(FRONT_TEMPLATE, 'FRONT_TEMPLATE 없음');
  console.log(`그림: 있던 것 ${o.m.reused.length}, 올린 것 ${o.m.uploaded.length}, 못 쓴 것 ${o.m.missing.length}`);
  const was = await wp(`${tplPath}?context=edit`).catch((e) => { if (/HTTP 404/.test(e.message)) return null; throw e; });
  await (was ? wp(tplPath, { method: 'POST', body: { content: FRONT_TEMPLATE } }) : wp('templates', { method: 'POST', body: { slug: tplSlug, title: '첫 화면 시험', content: FRONT_TEMPLATE } }));
  const res = await wp(old ? `pages/${old.id}` : 'pages', { method: 'POST', body });
  // 다시 불러와 대조: 저장된 글자, 템플릿(<style>이 남았는지), 워드프레스가 그린 본문의 링크·그림·칸 수와 글자
  const [back, tpl] = await Promise.all([wp(`pages/${res.id}?context=edit`), wp(`${tplPath}?context=edit`)]), h = back.content.rendered, cnt = (s, re) => (s.match(re) || []).length, plain = (s) => s.replace(/<[^>]+>/g, '').replace(/&#(\d+);/g, (_, d) => String.fromCharCode(d)).replace(/&amp;/g, '&').replace(/\s+/g, '');
  const bad = [[back.status === 'draft' || back.status === 'private', `상태 ${back.status}`], [back.slug === DRAFT, `주소 ${back.slug}`], [back.content.raw === content, '본문이 보낸 것과 다름'], [tpl.content.raw.trim() === FRONT_TEMPLATE.trim(), '템플릿이 보낸 것과 다름'], [tpl.content.raw.includes('.hp .hp-hero'), '템플릿의 <style>이 지워짐'],
    ...[['링크', /href="/g], ['그림', /<img /g], ['그래프 칸', /<i class="r-/g], ['고르는 단추', /type="radio"/g]].map(([k, re]) => [cnt(h, re) === cnt(o.html, re), `${k} ${cnt(o.html, re)} → ${cnt(h, re)}`]), [plain(h) === plain(o.html), '워드프레스가 그린 글자가 다름']].filter(([ok]) => !ok).map(([, why]) => why);
  for (const no of new Set(Object.values(o.m.media).flatMap((m) => m.sizes.map((s) => s[2])))) { const r = await fetch(no, { method: 'HEAD', headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36' } }); if (!r.ok) bad.push(`그림 ${r.status} ${no}`); }
  console.log(bad.length ? `✗ ${bad.join(' / ')}` : `✓ 대조 통과 · 본문 ${n(o.facts.bytes)}바이트`);
  console.log(`관리자로 로그인한 브라우저에서: ${SITE}/?page_id=${res.id}&preview=true`);
  if (bad.length) process.exitCode = 1;
}

/* ---------- 점검: 만든 공고로 ---------- */
// 공고 수를 정해 놓고 만들어, 화면의 숫자가 그 수와 같은지 본다. 자료를 다시 세는 코드로 견주지 않는다
function madeUp(today, { open = [], photo = true, y = today.slice(0, 4) } = {}) {
  const PLACE = [['서울', '서울특별시 강서구 1'], ['경기', '경기도 시흥시 2'], ['경기', '경기도 평택시 3'], ['인천', '인천광역시 서구 4'], ['부산', '부산광역시 남구 5'], ['충남', '충청남도 천안시 6']], ty = '084.9000A', all = [];
  const mk = (no, name, [region, addr], date, d, { fresh = 200, req = null, price = 50000, src = 'apt', secd = 'APT' } = {}) => record({ PBLANC_NO: no, HOUSE_NM: name, HOUSE_SECD_NM: secd, HOUSE_DTL_SECD_NM: '민영', RENT_SECD: '0', TOT_SUPLY_HSHLDCO: fresh, RCRIT_PBLANC_DE: date, HSSPLY_ADRES: addr, SUBSCRPT_AREA_CODE_NM: region, PBLANC_URL: `https://www.applyhome.co.kr/ai/aia/selectAPTLttotPblancDetail.do?houseManageNo=${no}&pblancNo=${no}`, ...d }, [{ HOUSE_TY: ty, SUPLY_HSHLDCO: fresh, SPSPLY_HSHLDCO: 0, LTTOT_TOP_AMOUNT: String(price) }], req == null ? [] : [{ HOUSE_TY: ty, SUBSCRPT_RANK_CODE: 1, RESIDE_SENM: '해당지역', SUPLY_HSHLDCO: fresh, REQ_CNT: String(req), CMPET_RATE: '-' }], [], src);
  const apt = (a, b) => ({ GNRL_RNK1_CRSPAREA_RCPTDE: a, GNRL_RNK1_CRSPAREA_ENDDE: a, GNRL_RNK2_CRSPAREA_RCPTDE: b, GNRL_RNK2_CRSPAREA_ENDDE: b });
  // 끝난 공고 120건: 400세대 60건 가운데 54건, 80세대 60건 가운데 18건이 미달(모두 72건, 60%). 열 건은 최근 한 달 안에 끝난다
  for (let i = 0; i < 120; i++) { const late = i % 12 === 0, end = late ? addDays(today, -5 - (i / 12) % 10) : addDays(`${y}-02-01`, (i * 2) % 240), under = (i >> 1) % 10 < (i % 2 ? 3 : 9); all.push(mk(`${y}5${String(i).padStart(5, '0')}`, `끝난단지${i} 아파트`, PLACE[i % 6], addDays(end, -12), apt(addDays(end, -1), end), { fresh: i % 2 ? 80 : 400, req: under ? 50 : 2000 })); }
  open.forEach((o, i) => all.push(mk(`${y}9${String(i).padStart(5, '0')}`, `열린단지${i} 아파트`, o.place || PLACE[i % 6], addDays(today, -10), o.src ? { SUBSCRPT_RCEPT_BGNDE: o.a, SUBSCRPT_RCEPT_ENDDE: o.b || o.a } : apt(o.a, o.b || o.a), { fresh: 101 + i, price: 40000 + i * 10, ...(o.src ? { src: o.src, secd: '무순위' } : {}) })));
  const media = photo ? Object.fromEntries(all.filter((x) => /9\d{5}$/.test(x.no)).slice(0, 8).map((x) => [x.no, { sizes: [300, 768, 1024, 1536, 1600].map((w) => [w, w / 1.6, `${SITE}/wp-content/uploads/2026/12/front-${x.no}-${w}.jpg`]), label: '투시도', site: '분양 홈페이지' }])) : {};
  return { media, data: { all, today, verified: {}, deeps: {}, hubs: new Set(), linked: [], at: today, retired: {} } };
}
async function selfCheck() {
  await deps();
  const T = '2026-11-20', D = (k) => addDays(T, k), many = [...Array.from({ length: 9 }, () => ({ a: D(3), b: D(4) })), { a: D(3), src: 'remndr' }, { a: D(-1), b: T }, { a: D(-1), b: T }, { a: D(6) }];
  const run = async (today, opt, more = {}) => { const m = madeUp(today, opt); return buildFront({ today, ...m, ...more }); }, has = (r, ...l) => { const t = text1(r.html); for (const s of l) assert.ok(t.includes(s), `화면에 없음: ${s}`); }, not = (r, ...l) => { const t = text1(r.html); for (const s of l) assert.ok(!t.includes(s), `있으면 안 됨: ${s}`); };
  // 평소: 120건 가운데 72건 미달(60%), 접수 13건, 큰 문구는 사흘 뒤 10곳
  const day = await run(T, { open: many });
  assert.deepEqual([day.facts.open, day.facts.rated, day.facts.under, day.facts.cells, day.facts.h1, day.facts.hero.length], [13, 120, 72, 120, '11월 23일, 전국 10곳에서 청약이 시작됩니다', 5]);
  const [WORD, OTHER] = RESULTS_NATIONWIDE ? ['올해 청약 결과 모두 보기', '청약 결과 모음 보기'] : ['청약 결과 모음 보기', '청약 결과 모두 보기']; // 결과 페이지로 가는 글자는 스위치에 따라 다르다
  has(day, '무려 60%', '올해 발표된', '올해 경쟁률', '오늘(20일) 접수가 끝나는 단지도 2곳 있습니다.', WORD, '단지별 분석 글 모두 보기', '분양 9곳, 무순위 1곳', '공고는 30%만', '공고는 90%가', '올해 나온 공고 가운데 경쟁률이 공개된 120건을'); not(day, OTHER, '요즘 청약 소식', '지역 페이지,');
  assert.equal(day.html.split(WORD).length - 1, 2); // 그래프 아래, 최근 한 달 아래
  assert.ok(day.needs.length >= 5 && day.needs.length <= 8 && /-1536\.jpg 1536w/.test(day.html) && !day.html.includes('-1600.jpg'));
  // 조용한 날: 띠 두 개뿐
  const quiet = await run(T, { open: [{ a: T }, { a: D(5) }, { a: D(5) }] }); assert.deepEqual([quiet.facts.open, quiet.facts.h1], [3, '11월 25일, 2곳에서 청약이 시작됩니다']); assert.ok(!quiet.html.includes('hp-wall'));
  // 그림이 하나도 없는 날: 날짜가 그림 자리에 선다
  const bare = await run(T, { open: many, photo: false }); assert.deepEqual([bare.facts.open, bare.needs.length, bare.facts.images], [13, 0, 0]); assert.ok(bare.html.includes('hp-hero bare') && bare.html.includes('<p class="hp-day0"'));
  // 해가 바뀐 뒤: 그래프는 2026년, 「올해」라고 쓰지 않는다. 지난해 날에는 해를 적는다
  const jan = await run('2027-01-05', { y: '2026', open: [{ a: '2027-01-07' }, { a: '2027-01-07' }] }); assert.deepEqual([jan.facts.year, jan.facts.rated, jan.facts.h1], [2026, 120, '1월 7일, 2곳에서 청약이 시작됩니다']); has(jan, '2026년에 발표된', '2026년 경쟁률', '2026년에 나온 공고 가운데', '2026년 12월'); not(jan, '올해');
  // 접수 중인 공고가 없는 날
  const none = await run(T, {}); assert.deepEqual([none.facts.open, none.facts.h1, none.facts.rated], [0, '지금은 접수 중인 공고가 없습니다', 120]); has(none, '지금 접수 중이거나 곧 접수하는 단지는 없습니다.', '단지별 분석 글 모두 보기'); not(none, '접수일·세대수·분양가 기준');
  // 한 해 결과가 한 지역에 한 건뿐
  const m = madeUp(T, { open: many }), se = m.data.all.filter((x) => /세종/.test(x.address)).length; assert.equal(se, 0);
  m.data.all.push({ ...m.data.all[1], no: '2026500999', name: '세종 한곳 아파트', region: '세종', address: '세종특별자치시 산울동 1' }); const one = await buildFront({ today: T, ...m }); assert.deepEqual(one.facts.regions.sejong, [1, 1]); has(one, '올해 세종 분양 공고는 1건이었고, 1순위에서 미달되었습니다', '세종 한곳 아파트');
  // 이슈 글: 예시는 표시가 있을 때만, 끝난 글은 빠진다
  const N = (x) => ({ when: '11월 2일 발표', title: '제목', summary: '소개', date: '2026-11-02', until: '2026-12-31', url: `${SITE}/note-1/`, ...x }), bad = [N({ sample: true, url: '#news' }), N({ title: '지난 글', until: '2026-11-19' })];
  assert.equal((await run(T, { open: many }, { notes: bad })).facts.notes, 0); assert.equal((await run(T, { open: many }, { notes: bad, samples: true })).facts.notes, 1);
  const note = await run(T, { open: many }, { notes: [...bad, N({ title: '진짜 글' })] }); assert.equal(note.facts.notes, 1); has(note, '요즘 청약 소식', '진짜 글'); not(note, '지난 글');
  // 지역 페이지: 공개된 것만 단지 이름이 그리로 간다
  const hub = await run(T, { open: many }, { urls: { hubs: { siheung: urlOf('시흥-청약') } } }); has(hub, '시흥 청약 페이지', '지역 페이지, 청약홈'); assert.ok(!day.html.includes('시흥 청약 페이지'));
  // 신혼희망타운 칸: 그 페이지가 공개됐고 자료를 읽었을 때만. 숫자는 그 페이지에 적힌 것과 같다. 공고가 없는 날에도 나온다
  const facts = await kindFacts(kst()), said = text1(facts.page), KU = { [KIND]: urlOf('신혼희망타운-청약') };
  assert.ok(said.includes(`${KIND_FROM}년 이후 공고가 나온 ${facts.n}곳`) && said.includes(rateText(facts.hi.rate)) && said.includes(rateText(facts.lo.rate)), '신혼희망타운 페이지와 다른 숫자');
  const kd = await run(T, { open: many }, { kind: facts, urls: { hubs: KU } }), all1 = await run(T, {}, { kind: facts, urls: { hubs: KU } });
  for (const r of [kd, all1]) { has(r, '신혼희망타운 경쟁률은 청약홈에 나오지 않습니다', `${facts.n}곳의 경쟁률을`, facts.hi.name, facts.lo.name); assert.equal(r.html.split(`href="${KU[KIND]}"`).length, 2); }
  assert.ok(!day.html.includes('hp-kind') && !(await run(T, { open: many }, { kind: facts })).html.includes('hp-kind') && !(await run(T, { open: many }, { urls: { hubs: KU } })).html.includes('hp-kind'));
  has(await run(T, { open: many }, { kind: { ...facts, lo: { ...facts.lo, rate: 1.2 } }, urls: { hubs: KU } }), '경쟁률을 모두 모았습니다.');
  // 청년안심주택 칸: 숫자와 이름은 그 페이지에 적힌 것과 같다. 구가 다르면 제목이 바뀌고, 그림이 없으면 글만, 그 페이지가 없거나 자료를 못 읽으면 칸이 없다
  const yf = await youthFacts(kst()), ypage = text1((await (await import('./hub.mjs')).open(YOUTH, kst())).html), YU = { [YOUTH]: urlOf('청년안심주택-월세-추가모집') };
  for (const s of [`${yf.n}곳`, `${yf.lo.at1}만원에서 ${yf.hi.at1}만원까지`, yf.lo.name, yf.hi.name]) assert.ok(ypage.includes(s), `청년안심주택 페이지와 다름: ${s}`);
  const one1 = (x, gu) => ({ ...x, gu }), yd = await run(T, { open: many }, { youth: { ...yf, lo: one1(yf.lo, '용산구'), hi: one1(yf.hi, '용산구') }, urls: { hubs: YU } }), yo = await run(T, {}, { youth: { ...yf, lo: one1(yf.lo, '노원구'), hi: one1(yf.hi, '용산구') }, urls: { hubs: YU } });
  has(yd, '같은 용산구인데 청년안심주택 월세가', `${yf.hi.at1 - yf.lo.at1}만원까지`, `서울 ${yf.n}곳을`, yf.lo.name, yf.hi.name); has(yo, '청년안심주택 월세는 단지에 따라', `${yf.hi.at1 - yf.lo.at1}만원까지`); not(yo, '같은 용산구');
  for (const r of [yd, yo]) { assert.equal(r.html.split(`href="${YU[YOUTH]}"`).length, 2); assert.ok(r.html.includes('class="hp-youth np"')); }
  { const q = madeUp(T, { open: many }), no = yf.lo.code; q.media[no] = { sizes: [768, 1024].map((w) => [w, w / 1.6, `${SITE}/wp-content/uploads/2026/12/front-${no}-${w}.jpg`]), label: '투시도', site: '서울시 청년안심주택 누리집' }; const r = await buildFront({ today: T, ...q, youth: yf, urls: { hubs: YU } }); assert.ok(!r.html.includes('hp-youth np') && r.needs.some((x) => x.no === no)); has(r, `${yf.lo.name} 투시도`, '서울시 청년안심주택 누리집'); }
  assert.ok(!day.html.includes('hp-youth') && !(await run(T, { open: many }, { youth: yf })).html.includes('hp-youth') && !(await run(T, { open: many }, { urls: { hubs: YU } })).html.includes('hp-youth'));
  // 무순위 칸: 숫자는 그 페이지에 적힌 것과 같다. 막대는 세대수가 많은 쪽부터, 미달인 구간만 노랑. 그 페이지가 없거나 자료를 못 읽으면 칸이 없다
  const lf = await lottoFacts(kst()), lpage = text1((await (await import('./hub.mjs')).open(LOTTO, kst())).html), LU = { [LOTTO]: urlOf('무순위-청약-줍줍') };
  for (const s of [`나온 ${lf.n}건 가운데 ${lf.under}건은`, ...lf.bands.map((b) => `중앙값 ${rateText(b.mid)}`)]) assert.ok(lpage.includes(s), `무순위 페이지와 다름: ${s}`);
  const lb = (v) => ({ n: 310, under: 90, bands: ['1세대', '2~3세대', '4~10세대', '11~50세대', '51세대 이상'].map((name, i) => ({ name, n: 43, under: 0, mid: 1, ...v[i] })) }), LB = [{ mid: 1000 }, { mid: 100, under: 1 }, { mid: 10 }, { mid: 1 }, { n: 104, under: 71, mid: 0.48 }];
  const ld = await run(T, { open: many }, { lotto: lb(LB), urls: { hubs: LU } }), lq = await run(T, {}, { lotto: lb([{ mid: 1000, under: 2 }, ...LB.slice(1, 4), { n: 104, under: 71, mid: 1.1 }]), urls: { hubs: LU } });
  has(ld, '310건 가운데 90건은 미달되었습니다', '1세대만 나온 공고에는 미달이 없었지만, 51세대 이상 나온 공고는 104건 가운데 71건이', '1대 1보다 낮으면'); has(lq, '1세대만 나온 공고는 43건 가운데 2건만 미달되었지만,'); not(lq, '1대 1보다 낮으면');
  assert.deepEqual([...ld.html.matchAll(/<li( class="u")? style="--h:([\d.]+)">/g)].map((m) => [!!m[1], m[2]]), [[true, '0.170'], [false, '0.250'], [false, '0.500'], [false, '0.750'], [false, '1.000']]); assert.ok(!lq.html.includes('<li class="u" style="--h'));
  for (const r of [ld, lq]) assert.equal(r.html.split(`href="${LU[LOTTO]}"`).length, 2);
  assert.ok(!day.html.includes('hp-lot') && !(await run(T, { open: many }, { lotto: lf })).html.includes('hp-lot') && !(await run(T, { open: many }, { urls: { hubs: LU } })).html.includes('hp-lot'));
  // 어긋나면 던진다: 임시글 링크, 공개되지 않은 주소, 금지한 말, 밖에서 받는 그림, 그림 칸 수
  const post = (link, status) => { const q = madeUp(T, { open: many }); q.data.deeps = { [q.data.all.at(-1).no]: { link, status } }; return { today: T, ...q }; };
  assert.ok(!(await buildFront(post(`${SITE}/x/`, 'draft'))).html.includes(`${SITE}/x/`)); assert.ok((await buildFront(post(`${SITE}/x/`, 'publish'))).html.includes(`${SITE}/x/`));
  await assert.rejects(buildFront({ ...post(`${SITE}/x/`, 'publish'), urls: { published: new Set([`${SITE}/method/`]) } }), /공개된 글이 아닌 링크/);
  await assert.rejects(run(T, { open: many }, { notes: [N({ title: '최근 분양한 곳' })] }), /쓰지 않는 말/);
  await assert.rejects(run(T, { open: many }, { notes: [N({ title: '<script>' , url: 'http://x' })] }), /이슈 글에 빠진 값/);
  const far = madeUp(T, { open: many }); for (const v of Object.values(far.media)) for (const s of v.sizes) s[2] = s[2].replace(SITE, 'https://example.com'); await assert.rejects(buildFront({ today: T, ...far }), /밖에서 받는 그림/);
  const nan = madeUp(T, { open: many }); nan.data.all.at(-1).fresh = NaN; await assert.rejects(buildFront({ today: T, ...nan }));
  assert.deepEqual((await texts()).notes.filter((x) => x.sample), []); // 올리는 이슈 글 파일에 예시가 없다
  // 쉬었다 다시 할 오류와 아닌 오류
  assert.deepEqual([new Error('워드프레스 GET pages?slug=a&context=edit HTTP 502 '), new Error('워드프레스 POST pages/1 HTTP 503 x'), new Error('워드프레스 GET pages/1 HTTP 504 '), new TypeError('fetch failed'), new DOMException('The operation was aborted due to timeout', 'TimeoutError')].map(isShaky), Array(5).fill(true));
  assert.deepEqual([new Error('워드프레스 GET pages/1 HTTP 404 rest_post_invalid_id'), new Error('워드프레스 POST pages/1 HTTP 500 '), new Error('없어지는 자리 r-502'), new Error('쓰지 않는 말: 최근'), new Error('청약홈 자료가 2026-12-20에 받은 것(이틀 넘음)'), new TypeError("Cannot read properties of null (reading 'raw')"), null].map(isShaky), Array(7).fill(false));
  console.log(`front 점검 통과: 평소 ${day.facts.bytes} · 조용한 날 ${quiet.facts.bytes} · 그림 없음 ${bare.facts.bytes} · 해 바뀜 ${jan.facts.bytes} · 공고 없음 ${none.facts.bytes}바이트, CSS ${day.facts.cssBytes}바이트 · 스위치 FRONT_LIVE ${FRONT_LIVE}, RESULTS_NATIONWIDE ${RESULTS_NATIONWIDE}`);
}

async function main() {
  const a = process.argv.slice(2), val = (k) => (a.includes(k) ? a[a.indexOf(k) + 1] : undefined), name = val('--case');
  if (name && !CASES[name]) { console.log('--case few|none|bare'); process.exit(1); }
  if (!a.some((x) => ['--preview', '--shot', '--check', '--media', '--draft'].includes(x))) console.log('node zip/front.mjs --preview [--case few|none|bare] [--samples] [--shell 파일] | --shot [--case …] | --check | --media | --draft');
  if (a.includes('--check')) await selfCheck();
  if (a.includes('--preview')) await preview({ name, today: val('--date'), samples: a.includes('--samples'), shell: val('--shell') });
  if (a.includes('--shot')) await shoot(name);
  if (a.includes('--media')) { const { m, facts } = await produce(kst(), { upload: false }); console.log(`워드프레스에 있음 ${m.reused.length}: ${m.reused.map((x) => `${x.name}(${x.W})`).join(', ')}\n새로 올릴 것 ${m.missing.length}: ${m.missing.map((x) => `${x.file || x.no}(${x.W || x.why})`).join(', ')}\n링크·공개 주소 대조 통과, 본문 ${facts.bytes}바이트`); }
  if (a.includes('--draft')) await draft(val('--date') || kst());
}
// await로 기다리지 않는다: site.mjs가 이 파일을 부르므로, 여기서 기다리면 서로 기다리다 멈춘다
if (process.argv[1]?.endsWith('front.mjs')) main().catch((e) => { console.error(e); process.exitCode = 1; });
