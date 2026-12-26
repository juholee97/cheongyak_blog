// 「청년안심주택」 유형 페이지의 블록과 그림(zip/hub.mjs가 youth: true인 글에서만 부른다). 자료는 cx.Y = zip/youth.mjs youthData(), 모양은 zip/inner_youth.css.
// 블록의 숫자는 모두 Y에서 나온다. 블록마다 caption(위에 적는 한 줄)과 note(아래 주석)를 쓸 수 있고, 거기 적은 숫자는 다른 글처럼 근거가 있어야 한다
//   yopen   접수 일정: 접수 시작일이 같은 공고끼리. 이미 시작한 것은 「접수 중」으로 맨 앞에
//   yweek   요일마다 추가모집 공고가 나온 건수와 접수를 시작한 건수
//   ybands  보증금 1억원 기준 월세 10만원 구간마다 단지 이름. split(기본 "2023"): 이 해보다 먼저 처음 모집한 단지에 노란 바탕
//   ytable  권역별로 접어 둔 전체 표
//   yagain  추가모집이 잦은 단지: 공고 하나가 칸 하나. top(기본 10)곳까지. before("2023"): 이 해보다 먼저 처음 모집한 단지만 놓고 1억원 기준 월세를 함께 적는다
// pics: [{ code, file, alt, credit }] — 첫 번째는 머리 그림, 나머지는 그림 벽(wallAt: 벽을 앞에 둘 블록, 기본 ytable). 원본은 data/youth/pic, 미리보기용 사본은 data/youth/pic/web
import { readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { esc } from '../posts/weekly.mjs';
import { won } from './timeline.mjs';
import { pictureOf, pictureTag } from './hub.mjs'; // hub.mjs도 이 파일을 읽는다(돌고 도는 import) — 함수 안에서만 쓴다
import { ROOT } from '../tistory/common.mjs';

const DOW = '일월화수목금토', WEEK = [1, 2, 3, 4, 5, 6, 0], dowOf = (d) => `${DOW[new Date(`${d}T00:00:00Z`).getUTCDay()]}요일`;
const n = (v) => v.toLocaleString('ko-KR'), md = (d) => `${+d.slice(5, 7)}월 ${+d.slice(8)}일`, ym = (d) => `${+d.slice(0, 4)}년 ${+d.slice(5, 7)}월`;
const nw = (t) => `<span class="az-nw">${t}</span>`, man = (v) => `${n(v)}만`, dep = (v) => won(v).replace('원', ''), cap = (b) => (b.caption ? `<p class="yc">${esc(b.caption)}</p>` : ''), note = (b) => (b.note ? `<p class="src">${esc(b.note)}</p>` : '');
const roomOf = (Y, code) => Y.rows.find((x) => x.code === code);

function yopen({ Y }, b) {
  const on = Y.open.filter((x) => x.from <= Y.today), groups = [...(on.length ? [['on', on]] : []), ...Object.entries(Object.groupBy(Y.open.filter((x) => x.from > Y.today), (x) => x.from))];
  const item = (x) => {
    const when = x.from <= Y.today ? `${md(x.to)}까지 접수` : x.from === x.to ? '하루만 접수' : `${md(x.to)}까지 접수`;
    return `<li><h3>${esc(x.name)} <small>${esc(x.gu || '')}</small></h3><p class="u">${x.units ? `${n(x.units)}세대${x.reserve ? '와 예비 입주자' : ''}` : '예비 입주자'}</p><p class="w">${nw(when)}</p><p class="r">${x.special === null ? '' : (x.special && x.general ? [`특별공급 ${n(x.special)}세대`, `일반공급 ${n(x.general)}세대`] : [x.special ? '특별공급' : '일반공급']).map(nw).join(' ')}</p><p class="l"><a href="${esc(x.url)}" aria-label="${esc(x.name)} 서울시 공고">서울시 공고</a></p></li>`;
  };
  const list = groups.map(([k, l]) => `<div class="yo"><div class="yd"><div>${k === 'on' ? '<b>접수 중</b>' : `<b>${nw(md(k))}</b><span>${dowOf(k)} 접수 시작</span>`}</div></div><ul>${l.map(item).join('')}</ul></div>`).join('');
  return `${cap(b)}<p class="src">${ym(Y.today)} ${+Y.today.slice(8)}일 기준</p>${list || `<div class="yo no"><div class="yd"><div><b>${nw(md(Y.thu))}</b><span>${Y.thu === Y.today ? '오늘, ' : '다음 '}목요일</span></div></div><p>지금 접수를 앞둔 공고가 없습니다. 새 공고는 목요일에 올라옵니다.</p></div>`}${note(b)}`;
}

function yweek({ Y }, b) {
  const row = (t, f) => { const c = WEEK.map((w) => Y.add.filter((a) => a[f] === w).length), top = Math.max(...c); return `<div class="yr" role="img" aria-label="${t}: ${WEEK.map((w, i) => `${DOW[w]}요일 ${c[i]}건`).join(', ')}"><p>${t}</p><div>${c.map((v, i) => `<i${v && v === top ? ' class="t"' : v ? '' : ' class="z"'}><small>${DOW[WEEK[i]]}</small><b>${v}</b></i>`).join('')}</div></div>`; };
  return `<figure class="yw">${cap(b)}${row('공고가 나온 요일', 'weekday')}${row('접수를 시작한 요일', 'start')}<figcaption class="src">${esc(b.note || `${Y.year}년에 나온 추가모집 공고 ${n(Y.add.length)}건을 셌습니다.`)}</figcaption></figure>`;
}

export const bandsOf = (rows) => Array.from({ length: 7 }, (_, i) => [i, rows.filter((x) => Math.min(6, Math.max(0, Math.floor(x.at1 / 10))) === i)]).filter(([, l]) => l.length);
// 이름이 다른 단지 이름 속에 그대로 들어 있으면(하트리움 ↔ 장안동 하트리움) 역 이름을 붙인다
const labelOf = (Y, x) => (Y.rows.some((y) => y !== x && y.short.includes(x.short)) ? x.name : x.short);
function ybands({ Y }, b) {
  const split = String(b.split || 2023), name = (i) => (i ? `${i}0<small>만원${i === 6 ? ' 이상' : '대'}</small>` : '10<small>만원 미만</small>');
  return `${cap(b)}<p class="key"><span class="u">${split - 1}년까지 처음 모집한 단지</span><span class="n">${split}년부터 처음 모집한 단지</span></p>
<ol class="yb-l">${bandsOf(Y.rows).map(([i, l]) => `<li><h3><b>${name(i)}</b> <span>${l.length}곳</span></h3><ul>${l.map((x) => `<li${x.first < split ? ' class="u"' : ''}>${esc(labelOf(Y, x))} <small>${x.at1}만</small></li>`).join('')}</ul></li>`).join('')}</ol>${note(b)}`;
}

function ytable({ Y }, b) {
  const row = (x) => {
    const c = x.couple && !(x.couple.type === x.type && x.couple.rent === x.rent) ? x.couple : null;
    return `<tr${c ? ' class="h"' : ''}><td>${esc(x.name)}<small>${x.gu} ${x.first.slice(0, 4)}년</small></td><td>${dep(x.dep)}<small>월 ${man(x.rent)}</small></td><td>${x.at1}만</td><td>${x.fee ? man(x.fee) : '<span class="na">누리집에 없음</span>'}</td></tr>${c ? `<tr class="cp"><td colspan="4">신혼부부 ${nw(`보증금 ${dep(c.dep)}원,`)} ${nw(`월세 ${man(c.rent)}원`)}</td></tr>` : ''}`;
  };
  return `${cap(b)}${Y.zones.filter((z) => z.rows.length).map((z) => `<details class="yz"><summary><b>${z.name}</b><span class="g">${z.gus.map((g) => nw(g)).join(' ')}</span><span class="k">${nw(`${z.rows.length}곳`)} ${nw(`1억원 기준 월세 ${z.rows[0].at1}만~${z.rows.at(-1).at1}만원`)}</span></summary><table class="tb yt"><caption>${z.name} 단지의 대표 원룸 임대료</caption><thead><tr><th scope="col">단지</th><th scope="col">보증금과 월세</th><th scope="col">1억원 기준 월세</th><th scope="col">관리비</th></tr></thead><tbody>${z.rows.map(row).join('')}</tbody></table></details>`).join('')}${note(b)}`;
}

function yagain({ Y }, b) {
  const l = Y.again.filter((a) => !b.before || roomOf(Y, a.code)?.first < b.before).slice(0, b.top || 10), m = (x) => +x.date.slice(5, 7);
  return `<figure class="ya">${cap(b)}<p class="key"><span class="o">모집한 세대수</span><span class="d">예비 입주자만 모집</span></p><ol>${l.map((a) => `<li><h3>${esc(a.name)} <small>${[esc(a.gu), b.before && nw(`1억원 기준 월세 ${roomOf(Y, a.code).at1}만원`)].filter(Boolean).join(', ')}</small></h3><b class="c">${a.n}<small>번</small></b><div role="img" aria-label="${a.list.map((x) => `${m(x)}월에 ${x.units ? `${x.units}세대` : '예비 입주자'}`).join(', ')}">${a.list.map((x) => `<i${x.units ? '' : ' class="d"'}><small>${m(x)}월</small>${x.units ?? '예비'}</i>`).join('')}</div></li>`).join('')}</ol><figcaption class="src">${esc(b.note || `${Y.year}년 추가모집 공고를 나온 순서대로 놓았습니다. 한 칸은 공고 하나를 뜻합니다.`)}</figcaption></figure>`;
}
export const YBLOCKS = { yopen, yweek, ybands, ytable, yagain };

/* ---------- 그림 ---------- */
const PIC = 'data/youth/pic', webOf = async () => JSON.parse(await readFile(join(ROOT, PIC, 'web/index.json'), 'utf8').catch(() => '{}'));
// hub.mjs loadPictures와 같은 꼴 { 단지 번호: { url, local, w, h, label, credit } }. url은 sitePictures()가 data/zip_front_media.json의 같은 번호에서 채운다(올리는 파일은 data/zip_front_photos의 같은 번호, zip/live.mjs --add youth)
export async function youthPictures(pics = []) {
  const web = await webOf();
  return Object.fromEntries(pics.filter((p) => web[p.file]).map((p) => [p.code, { url: null, local: `../../${PIC}/web/${web[p.file].name}`, w: web[p.file].w, h: web[p.file].h, label: p.credit.split(' · ')[0], credit: p.credit }]));
}
// 원본(이름은 jpg여도 PNG가 많고 6,000px이 넘는 것도 있다)을 긴 변 1600px JPEG로 줄여 둔다. 원본이 바뀌지 않았으면 그대로
export async function shrinkPictures(pics = []) {
  const web = await webOf(), todo = [];
  for (const { file } of pics) { const { mtimeMs } = await stat(join(ROOT, PIC, file)); if (web[file]?.at !== mtimeMs) todo.push([file, mtimeMs]); }
  if (!todo.length) return;
  const b = await (await import('playwright')).chromium.launch();
  try {
    await mkdir(join(ROOT, PIC, 'web'), { recursive: true });
    for (const [file, at] of todo) {
      const page = await b.newPage(), raw = await readFile(join(ROOT, PIC, file)), type = raw[0] === 0x89 ? 'png' : 'jpeg';
      const [w, h, d] = await page.evaluate(async (u) => { const im = new Image(); im.src = u; await im.decode(); const k = Math.min(1, 1600 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, c.width, c.height); return [c.width, c.height, c.toDataURL('image/jpeg', 0.82)]; }, `data:image/${type};base64,${raw.toString('base64')}`);
      const name = file.replace(/\.\w+$/, '.jpg');
      await writeFile(join(ROOT, PIC, 'web', name), Buffer.from(d.split(',')[1], 'base64')); await page.close();
      web[file] = { name, w, h, at };
    }
    await writeFile(join(ROOT, PIC, 'web/index.json'), JSON.stringify(web, null, 1));
  } finally { await b.close(); }
}
const shown = (cx) => (cx.d.pics || []).map((q) => ({ q, p: pictureOf(cx.pics, q.code, cx.picAt), x: roomOf(cx.Y, q.code) || cx.Y.none.find((x) => x.code === q.code) })).filter(({ p, x }) => p && x);
export function headPic(cx) { const s = shown(cx)[0]; return s && s.q === cx.d.pics[0] ? { pic: s.p, alt: s.q.alt, cap: `${s.x.name} ${s.p.credit}` } : null; }
export function youthWall(cx) {
  const l = shown(cx).filter(({ q }) => q !== cx.d.pics[0]).slice(0, 4);
  if (l.length < 2) return '';
  return `<section class="s-wall s-ywall"><h2>${esc(cx.d.wallTitle || '최근에 나온 단지')}</h2><ul class="w${l.length}">${l.map(({ q, p, x }) => `<li>${pictureTag(p, q.alt)}<div><h3>${x.station ? `${nw(esc(x.station))} ${esc(x.short)}` : esc(x.name)}</h3><p>${esc(x.gu || '')} ${x.scale ? nw(`총 ${n(x.scale)}세대`) : ''}${x.first ? `, ${nw(`${ym(x.first)} 첫 모집`)}` : ''}</p>${x.rent ? `<p class="p">${nw(`월세 ${man(x.rent)}원`)} <small>원룸 보증금 ${dep(x.dep)}원</small></p>` : ''}<p class="c">${esc(p.credit)}</p></div></li>`).join('')}</ul></section>`;
}

/* ---------- 점검 ---------- */
export function youthIssues(cx) {
  const { Y, d } = cx, out = Y.bad.slice(0, 5).map((x) => `청년안심주택 자료: ${x}`), mid = Y.m?.rate?.mid;
  if (Y.bad.length > 5) out.push(`청년안심주택 자료: 읽지 못한 것이 모두 ${Y.bad.length}건`);
  if (!Y.rows.length || !Y.notices.length) out.push('청년안심주택 자료가 비어 있음 — node zip/youth.mjs --fetch');
  if (!(mid >= 4.5 && mid <= 5.1)) out.push(`전환율이 ${mid ?? '없음'} — 보증금 1,000만원을 월세 4만원으로 맞춘 계산(연 4.8%)을 다시 볼 것. node zip/youth.mjs --market`);
  for (const p of d.pics || []) { if (![...Y.rows, ...Y.none].some((x) => x.code === p.code)) out.push(`pics: 없는 단지 번호 ${p.code}`); if (!p.alt?.trim() || !/^(조감도|투시도)[^·]* · ./.test(p.credit || '')) out.push(`pics: ${p.code}에 설명(alt)이 없거나 출처(credit)가 「조감도 · 어디」 꼴이 아님`); }
  return out;
}
