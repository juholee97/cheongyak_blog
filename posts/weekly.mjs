// schedule.json → "이번 주 청약 일정" 초안 (drafts/{월요일}_weekly.json + 본문 HTML)
// node posts/weekly.mjs [--week 2026-10-26] [--data <파일|URL>]   새 초안 (summary는 비워 둠)
// node posts/weekly.mjs --render drafts/2026-10-26_weekly.json      summary를 고친 뒤 본문만 다시 그림
// --auto: 요약 2~3줄을 집계로 채운다(매주 자동 실행용 — 숫자·단지명만, 평가 없음)
// --deep-links [--links <파일|URL>]: 우리의 집 심층 분석 글이 있는 단지에만 그 글 링크(기본 꺼짐). 고른 주소는 초안 deepLinks에 저장, --render는 저장값만 쓴다
// --picks: 접수 단지 앞에 「이번 주 짚어 볼 곳」 칸(기본 꺼짐 — 마감일·세대수·공고 종류·시·군·구 규칙으로 고른 사실). 고른 결과는 초안 picks에 저장, --render는 저장값만 쓴다
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

export const SCHEDULE_URL = 'https://juholee97.github.io/cheongyak_blog/schedule.json';
export const LINKS_URL = 'https://juholee97.github.io/cheongyak_blog/auleezip_links.json'; // 공고키 → 우리의 집 글 주소(달력과 같은 장부)
export const BLOG_URL = 'https://aulee.tistory.com/';
export const DISCLAIMER = '청약 일정은 입주자모집공고 기준이며 사업주체 사정에 따라 변경될 수 있습니다. 신청 전 반드시 청약홈의 입주자모집공고를 확인하세요.';
const PH = { sp: '특별공급', p1: '1순위', p2: '2순위', win: '당첨자 발표', con: '계약' };
const RECEIPT = ['sp', 'p1', 'p2'];
const W = '일월화수목금토';
const KIND_TAG = { 무순위: '무순위청약', 오피스텔: '오피스텔청약', 도시형: '도시형생활주택', 임의공급: '임의공급', '공공지원 민간임대': '민간임대', 청년안심주택: '청년안심주택' };

const pad = (n) => String(n).padStart(2, '0');
const toDate = (s) => new Date(s + 'T00:00:00Z');
const iso = (d) => d.toISOString().slice(0, 10);
const addDays = (s, n) => { const d = toDate(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const dow = (s) => W[toDate(s).getUTCDay()];
export const md = (s) => `${+s.slice(5, 7)}.${s.slice(8, 10)}(${dow(s)})`; // 10.26(월)
export const mdKo = (s) => `${+s.slice(5, 7)}월 ${+s.slice(8, 10)}일`; // 10월 26일
export const full = (s) => `${s.slice(0, 4)}.${s.slice(5, 7)}.${s.slice(8, 10)} (${dow(s)})`; // 2026.10.26 (월)
// 기간 표기. 시작·끝 연도가 다르면 연도까지 쓴다("9.12 ~ 9.12"처럼 보이지 않게)
export const span = (p, f = md) => (!p.end ? f(p.date) : p.end.slice(0, 4) !== p.date.slice(0, 4) ? `${full(p.date)} ~ ${full(p.end)}` : `${f(p.date)} ~ ${f(p.end)}`);
// 키보드 글자만(2026-12-14 사용자 규칙 — 새 글·보강 글): 한글·영문·숫자·공백·줄바꿈과 한국어 키보드 숫자줄·시프트로 바로 치는 ASCII 기호(! " # $ % & ' ( ) * + , - . / : ; < = > ? @ [ ] ^ _ ` { | } ~)만.
// 원 숫자·화살표·가운뎃점·「」·긴 줄표·×÷≈·※✔·㎡·말줄임표는 쓰지 않는다 — 단계·위계는 들여쓰기·굵게·글자 색으로
export const OFF_KEYBOARD = /[^\x20-\x7E\n가-힣ㄱ-ㅣ]/g;
export const offKeyboard = (s) => [...new Set(String(s ?? '').match(OFF_KEYBOARD) || [])];
// 남이 정한 글자(다른 글 제목 등)를 키보드 글자로 옮길 때만 쓴다. 손으로 쓰는 본문은 초안에서 직접 고친다
export const toKeyboard = (s) => String(s ?? '').replace(/[「」『』“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s*[·ㆍ]\s*/g, ', ').replace(/\s*[—–]\s*/g, ' - ').replace(/…/g, '...').replace(/\s*×\s*/g, ' x ').replace(/\s*→\s*/g, ' > ').replace(/㎡/g, '제곱미터');
export const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// 글 머리 목차(2026-10-27): 소제목(h2 id)으로 바로 가는 링크 — 휴대폰에서 긴 글 훑기, 검색 결과의 소제목 바로가기용. 편집기가 id·#링크를 남기는 것 실측
export const toc = (xs) => `<div style="border:1px solid ${C.line};border-radius:12px;padding:14px 18px;margin:16px 0"><p style="margin:0 0 6px;font-size:13px;font-weight:700;color:${C.muted}">이 글의 순서</p><ol style="margin:0;padding-left:20px">${xs.map((x) => `<li><a href="#${x.id}">${esc(x.t)}</a></li>`).join('')}</ol></div>`;
export const label = (it, k) => (k === 'p1' && it.source === 'lh' && !it.startKnown ? '접수 마감' : k === 'p1' && it.kind !== 'APT' ? '접수' : k === 'win' && it.kind === '청년안심주택' ? '발표' : PH[k]);
export const where = (it) => [it.region, it.district].filter(Boolean).join(' ');
export const updatedLabel = (u) => (/^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)/.exec(u) || []).slice(1).reduce((s, v, i) => s + ['', '.', '.', ' ', ':'][i] + v, '');

// 오늘(KST) 다음 월요일
export function nextMonday(now = new Date()) {
  const kst = new Date(now.getTime() + 9 * 3600e3);
  const d = iso(kst), wd = kst.getUTCDay();
  return addDays(d, ((8 - wd) % 7) || 7);
}

// 주간 집계: 기간이 이번 주와 겹치는 단계만
export function build(data, start) {
  const end = addDays(start, 6);
  const hit = (p) => p.date <= end && (p.end || p.date) >= start;
  const receipt = [], win = [], con = [];
  for (const it of data.items) {
    const ph = it.phases.filter(hit);
    const r = ph.filter((p) => RECEIPT.includes(p.k));
    if (r.length) receipt.push({ it, first: r[0].date, firstP: r[0] }); // 이번 주에 걸친 첫 접수 단계(앞 주에 시작해 이어지는 것 포함)
    ph.filter((p) => p.k === 'win').forEach((p) => win.push({ it, date: p.date }));
    // 계약은 시작일이나 종료일이 이번 주일 때만(2026.09.12~2029.09.12처럼 몇 년짜리 기간이 매주 끼지 않게)
    const inWeek = (s) => s >= start && s <= end;
    ph.filter((p) => p.k === 'con' && (inWeek(p.date) || (p.end && inWeek(p.end)))).forEach((p) => con.push({ it, p, date: p.date < start ? start : p.date }));
  }
  const byDate = (a, b) => a.date.localeCompare(b.date) || a.it.name.localeCompare(b.it.name, 'ko');
  receipt.sort((a, b) => a.first.localeCompare(b.first) || a.it.name.localeCompare(b.it.name, 'ko'));
  win.sort(byDate); con.sort(byDate);
  const kinds = {}, regions = {};
  receipt.forEach(({ it }) => { kinds[it.kind] = (kinds[it.kind] || 0) + 1; regions[it.region] = (regions[it.region] || 0) + 1; });
  return {
    start, end, updatedAt: data.updatedAt, receipt, win, con,
    facts: { receipt: receipt.length, win: win.length, con: con.length, kinds, regions },
  };
}

// 검색어(월·주차 + 청약 일정)를 제목 앞에. 주차는 목요일이 속한 달 기준
export function titleOf(w) {
  const th = new Date(w.start + 'T00:00:00Z'); th.setUTCDate(th.getUTCDate() + 3);
  const nth = ['첫째', '둘째', '셋째', '넷째', '다섯째'][Math.ceil(th.getUTCDate() / 7) - 1];
  return `${th.getUTCMonth() + 1}월 ${nth} 주 청약 일정(${mdKo(w.start)}~${mdKo(w.end)}) — 접수 ${w.facts.receipt}곳·발표 ${w.facts.win}곳`;
}

export function tagsOf(w) {
  const t = ['청약일정', '이번주청약', '아파트청약'];
  Object.keys(w.facts.kinds).forEach((k) => KIND_TAG[k] && t.push(KIND_TAG[k]));
  w.receipt.forEach(({ it }) => t.push(it.region + '청약'));
  return [...new Set(t)].slice(0, 10);
}

// 자동 요약: 집계값과 단지명·지역만으로 2~3줄. 검수(check.mjs)가 허용하는 숫자만 쓴다.
export function autoSummary(w) {
  const day = (s) => `${mdKo(s)}(${dow(s)})`;
  const n = w.facts.receipt;
  const out = [`${day(w.start)}부터 ${day(w.end)}까지 접수가 있는 단지는 ${n ? n + '곳입니다' : '없습니다'}.`];
  const cnt = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}곳`).join('·');
  if (n && n <= 4) out.push(`접수 단지는 ${w.receipt.map(({ it }) => `${where(it)} ${it.name}`).join(', ')}입니다.`);
  else if (n) out.push(`종류별로는 ${cnt(w.facts.kinds)}, 지역별로는 ${cnt(w.facts.regions)}입니다.`);
  const parts = [['당첨자 발표', w.facts.win], ['계약', w.facts.con]].filter(([, v]) => v).map(([k, v]) => `${k} ${v}곳`);
  out.push(parts.length ? `같은 기간 ${parts.join(', ')}이 예정돼 있습니다.` : '같은 기간 당첨자 발표와 계약은 없습니다.');
  return out;
}

// 색은 디자인 시스템 「우리의 청약달력」 토큰(단계 색 = 접수 / 당첨자 발표 / 계약)
export const C = { brand: '#0b4fc4', ink: '#1c1f24', muted: '#4b5260', panel: '#f3f4f7', line: '#e3e6ec', receipt: '#0a7a5c', announce: '#b3261e', contract: '#4a4fa0' };
export const TH = `style="background:${C.panel};text-align:left;padding:8px 10px;border-bottom:1px solid ${C.line};white-space:nowrap"`;
export const TD = `style="padding:8px 10px;border-bottom:1px solid ${C.line}"`;
export const CAL_URL = BLOG_URL + 'category/' + encodeURIComponent('청약일정');

// 이미지 자리표시: 본문에는 <p>[[IMG:키]]</p>로 두고, 미리보기는 파일로, draft.mjs는 티스토리 업로드 결과로 바꾼다
export const IMG = (key) => `<p>[[IMG:${key}]]</p>`;
export const IMG_RE = /<p>\[\[IMG:([\w:-]+)\]\]<\/p>/g;

// 우리의 집 심층 분석 링크(2026-11-16, 기본 꺼짐 — --deep-links). 구글이 읽는 티스토리 → 공고별 글 정적 링크
// 장부 열쇠: 달력 calendar.js postLink와 같다(청약홈은 id의 - 앞 공고번호, lh-·youth- 등은 id 전체)
export const linkKey = (it) => { const id = String(it.id); return /^\d+-\d+$/.test(id) ? id.split('-')[0] : id; };
// 주소 판정은 todo.js wpLink와 같은 규칙에서 심층 분석만: https://auleezip.com/슬러그/ 한 칸, deep- 또는 한글 슬러그(%인코딩 포함).
// apt-(시세 비교, 2026-11-16 검색 제외)·영문만인 주소·밖 주소·깨진 인코딩은 null. 주소는 받은 그대로 돌려준다(쿼리 안 붙임)
export function deepUrl(url) {
  const m = /^https:\/\/auleezip\.com\/([^/?#\s]+)\/$/.exec(String(url || ''));
  if (!m || /^apt-./.test(m[1])) return null;
  let slug;
  try { slug = decodeURIComponent(m[1]); } catch { return null; }
  if (/[/?#\s]/.test(slug)) return null;
  return /^deep-./.test(m[1]) || /[가-힣]/.test(slug) ? url : null;
}
const CHROME_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
// 글이 실제로 열리는지: 상태 200이고 최종 주소가 우리의 집 첫 화면(/)이 아니어야(예약 글 404, 옛 주소 → 첫 화면 넘김 방지)
export async function pageLive(url, fetchImpl = fetch) {
  try {
    const r = await fetchImpl(url, { redirect: 'follow', headers: { 'user-agent': CHROME_UA, accept: 'text/html' }, signal: AbortSignal.timeout(10000) });
    await r.body?.cancel?.().catch(() => {});
    const fin = new URL(r.url || url);
    if (r.status !== 200) return { ok: false, reason: `상태 ${r.status}`, final: fin.href };
    if (fin.hostname !== 'auleezip.com' || fin.pathname === '/') return { ok: false, reason: `첫 화면·밖으로 넘어감(${fin.href})`, final: fin.href };
    return { ok: true, final: fin.href };
  } catch (e) { return { ok: false, reason: '요청 실패(' + (e.name === 'TimeoutError' ? '10초 초과' : e.message) + ')' }; }
}
// 그 주 글에 나오는 단지(접수·발표·계약) 중 심층 분석 글이 열리는 단지만 {단지 id: 주소}. 요청은 후보마다 한 번, 차례로(다시 시도 없음)
// rows: 단지마다 결과(보고·미리보기용). 장부·요청이 실패해도 던지지 않는다 — 그 단지는 링크 없이
export async function pickDeepLinks(w, ledger, { fetchImpl = fetch, log = console.log } = {}) {
  const items = new Map();
  for (const [sec, xs] of [['접수', w.receipt], ['발표', w.win], ['계약', w.con]]) for (const { it } of xs) {
    if (!items.has(it.id)) items.set(it.id, { it, secs: [] });
    if (!items.get(it.id).secs.includes(sec)) items.get(it.id).secs.push(sec);
  }
  const links = {}, rows = [], live = new Map(); // 같은 글을 가리키는 단지(3·4단지 등)는 요청 한 번
  for (const { it, secs } of items.values()) {
    const key = linkKey(it), raw = ledger && Object.prototype.hasOwnProperty.call(ledger, key) ? ledger[key] : null;
    const row = { id: it.id, name: it.name, key, secs, url: raw || '' };
    if (!raw) row.result = '글 없음';
    else if (/^https:\/\/auleezip\.com\/apt-/.test(raw)) row.result = '뺌: apt(시세 비교)';
    else if (!deepUrl(raw)) row.result = '뺌: 심층 분석 주소 아님';
    else {
      if (!live.has(raw)) live.set(raw, await pageLive(raw, fetchImpl));
      const r = live.get(raw);
      row.final = r.final;
      if (r.ok) { links[it.id] = raw; row.result = '넣음'; }
      else { row.result = '뺌: ' + r.reason; log(`- 심층 분석 링크 뺌: ${it.name} ${raw} (${r.reason})`); }
    }
    rows.push(row);
  }
  return { links, rows };
}
export async function loadLedger(src = LINKS_URL, log = console.log) {
  try {
    const d = await loadData(src);
    if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Error('형식이 다름');
    return d;
  } catch (e) { log(`- 우리의 집 장부를 못 받음(${src}: ${e.message}) — 심층 분석 링크 없이 만듭니다`); return null; }
}

// 「이번 주 짚어 볼 곳」(2026-12-13, 기본 꺼짐 — --picks). 추천이 아니라 공고 값(접수 마감일·공급 세대수·공고 종류·시·군·구)으로 고른 사실 정리.
// 규칙(접수 단지만): ① 가장 이른 접수 마감일에 끝나는 곳 ② 이번 주 안에 끝나지 않는 접수 ③ 공급 세대수 상위 3곳(세대수 있는 곳만, 2곳 이상일 때)
// ④ 공고 종류가 무순위·임의공급인 곳(종류마다 한 줄) ⑤ 같은 시·군·구에서 2곳 이상 접수(시·군·구가 있는 곳만). 결과가 2줄 미만이면 칸을 만들지 않는다.
// 고른 결과(규칙 + 단지 id)는 초안 picks에 저장되고 --render·검수는 그 값만 쓴다. 검수는 규칙으로 다시 골라 같은지도 본다
const startOf = (it) => it.phases.filter((p) => RECEIPT.includes(p.k)).map((p) => p.date).sort()[0] || '';
const closeOf = (it) => it.phases.filter((p) => RECEIPT.includes(p.k)).reduce((m, p) => ((p.end || p.date) > m ? p.end || p.date : m), '');
const METRO = ['서울', '경기', '인천'];
const byUnits = (a, b) => (b.units || 0) - (a.units || 0) || a.name.localeCompare(b.name, 'ko');
export const PICK_KINDS = { 무순위: '앞선 청약 뒤 남은 세대를 청약통장 없이 추첨으로 받는 공고예요', 임의공급: '신청 자격을 사업주체가 공고에서 정하는 방식이에요' }; // 청약홈 잔여세대 안내(docs/policy/apply.md §1)
export function pickHighlights(w) {
  const its = w.receipt.map(({ it }) => it);
  const out = [];
  if (its.length) {
    const date = its.map(closeOf).sort()[0];
    out.push({ rule: 'closing', date, ids: its.filter((it) => closeOf(it) === date).sort(byUnits).map((it) => it.id) });
  }
  const ongoing = its.filter((it) => closeOf(it) > w.end).sort((a, b) => closeOf(a).localeCompare(closeOf(b)) || a.name.localeCompare(b.name, 'ko'));
  if (ongoing.length) out.push({ rule: 'ongoing', ids: ongoing.map((it) => it.id) });
  const sized = its.filter((it) => it.units > 0).sort(byUnits);
  if (sized.length >= 2) out.push({ rule: 'units', ids: sized.slice(0, 3).map((it) => it.id), missing: its.length - sized.length });
  for (const kind of Object.keys(PICK_KINDS)) {
    const xs = its.filter((it) => it.kind === kind).sort(byUnits);
    if (xs.length) out.push({ rule: 'kind', kind, ids: xs.map((it) => it.id) });
  }
  const areas = new Map();
  its.filter((it) => it.district).forEach((it) => { const a = where(it); areas.set(a, [...(areas.get(a) || []), it]); });
  const groups = [...areas].filter(([, xs]) => xs.length >= 2).sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], 'ko'))
    .map(([area, xs]) => ({ area, ids: xs.sort(byUnits).map((it) => it.id) }));
  if (groups.length) out.push({ rule: 'district', groups });
  return out.length >= 2 ? out : [];
}
// 문장은 규칙 결과(곳 수·날짜·규모 차이·같은 시·군·구 여부)에 따라 달라진다. 단지명 뒤에 조사를 붙이지 않는다(받침을 몰라도 되게 — 목록·괄호로만)
function picksHtml(w, picks) {
  const items = new Map(w.receipt.map(({ it }, n) => [it.id, { it, n }]));
  const got = (ids) => ids.map((id) => items.get(id)).filter(Boolean);
  const day = (s) => (s.slice(0, 4) !== w.start.slice(0, 4) ? full(s) : md(s));
  const seen = {}; w.receipt.forEach(({ it }) => { seen[it.name] = (seen[it.name] || 0) + 1; });
  const ids = new Set(); // 글 안 링크가 실제로 걸린 단지만 상자에 id를 단다
  const a = ({ it, n }) => (ids.add(it.id), `<a href="#box-${pad(n + 1)}">${esc(it.name)}${seen[it.name] > 1 ? ` ${pad(n + 1)}번` : ''}</a>`); // 이름이 같은 별개 공고는 상자 번호로 가른다
  const u = (x) => (x.it.units ? `(${x.it.units.toLocaleString()}세대)` : '');
  const names = (xs, max, fmt = u) => xs.slice(0, max).map((x) => a(x) + fmt(x)).join(', ') + (xs.length > max ? ` 외 ${xs.length - max}곳` : '');
  const lines = [];
  let kindLines = 0;
  for (const p of picks) {
    if (p.rule === 'closing') {
      const xs = got(p.ids), first = p.date === w.start, dd = day(p.date);
      if (!xs.length) continue;
      // 접수 시작일을 아는 곳만 나눠 센다(LH 중 시작일을 못 받은 공고는 날짜가 마감일뿐)
      const known = xs.filter((x) => x.it.source !== 'lh' || x.it.startKnown);
      const carried = known.filter((x) => startOf(x.it) < w.start).length, single = known.filter((x) => startOf(x.it) === p.date).length, unknown = xs.length - known.length;
      if (xs.length === 1) lines.push(first ? `주 첫날인 ${dd}에 접수가 끝나는 곳이 한 곳 있어요: ${names(xs, 1)}.` : `${dd}에 접수를 마치는 한 곳이 이번 주에서 가장 먼저 끝나요: ${names(xs, 1)}.`);
      else if (!first) lines.push(`${dd}에 접수가 끝나는 ${xs.length}곳이 이번 주에서 가장 먼저 마감해요: ${names(xs, 3)}.`);
      else if (single === xs.length) lines.push(`주 첫날인 ${dd}에 접수가 끝나는 ${xs.length}곳은 모두 이날 하루만 받아요: ${names(xs, 3)}.`);
      else if (carried > single) lines.push(`앞 주부터 이어진 접수 ${carried}곳을 포함해 ${xs.length}곳이 주 첫날인 ${dd}에 마감해요: ${names(xs, 3)}.`);
      else lines.push(`주 첫날인 ${dd}에 ${xs.length}곳의 접수가 끝나요(${[single && `이날 하루만 받는 곳 ${single}곳`, carried && `앞 주부터 이어진 곳 ${carried}곳`, unknown && `시작일이 자료에 없는 곳 ${unknown}곳`].filter(Boolean).join(', ')}): ${names(xs, 3)}.`);
    } else if (p.rule === 'ongoing') {
      const xs = got(p.ids), till = (x) => `(${day(closeOf(x.it))}까지)`;
      if (!xs.length) continue;
      lines.push(xs.length === 1 ? `이번 주에 끝나지 않고 다음 주 이후까지 접수하는 곳도 한 곳 있어요: ${names(xs, 1, till)}.` : `${xs.length}곳은 이번 주에 끝나지 않고 다음 주 이후까지 접수해요: ${names(xs, 2, till)}.`);
    } else if (p.rule === 'units') {
      const xs = got(p.ids);
      if (xs.length < 2) continue;
      const [x1, x2] = xs, list = names(xs, 3);
      const n = xs.length === 3 ? '세' : '두', metro = xs.map((x) => METRO.includes(x.it.region));
      const lead = x1.it.district && where(x1.it) === where(x2.it) ? `공급 세대수 상위 두 곳은 모두 ${esc(where(x1.it))}에 있어요`
        : x1.it.units >= 2 * x2.it.units ? '공급 세대수는 1위가 2위의 두 배를 넘어요'
        : x2.it.units * 1.1 >= x1.it.units ? '공급 세대수 상위 두 곳은 규모가 비슷해요'
        : metro.every(Boolean) ? `공급 세대수 상위 ${n} 곳은 모두 수도권(서울, 경기, 인천)이에요`
        : !metro.some(Boolean) ? `공급 세대수 상위 ${n} 곳은 모두 수도권 밖에 있어요`
        : xs.every((x) => x.it.kind === x1.it.kind) ? `공급 세대수 상위 ${n} 곳은 모두 ${esc(x1.it.kind)} 공고예요`
        : '공급 세대수가 많은 곳부터 보면 이래요';
      lines.push(`${lead}: ${list}.${p.missing ? ` 세대수가 수집 자료에 없는 ${p.missing}곳은 비교에서 뺐어요.` : ''}`);
    } else if (p.rule === 'kind' && PICK_KINDS[p.kind]) {
      const xs = got(p.ids);
      if (!xs.length) continue;
      const vs = kindLines++ ? '' : '1, 2순위 청약과 달리 '; // 둘째 종류 줄은 같은 말머리를 되풀이하지 않는다. 칸 안 문장은 키보드 글자만(2026-12-14 — 가운뎃점 대신 쉼표, 시·군·구는 시군구)
      const m = xs.filter((x) => METRO.includes(x.it.region)).length;
      const tail = xs.length === 1 ? '' : m === xs.length ? ` ${xs.length}곳 모두 수도권이에요.` : !m ? ' 모두 수도권 밖에 있어요.' : ` 수도권 ${m}곳, 수도권 밖 ${xs.length - m}곳이에요.`;
      lines.push(xs.length === 1 ? `${esc(p.kind)} 공고가 한 곳 있어요: ${names(xs, 1)}. ${vs}${PICK_KINDS[p.kind]}.` : `${esc(p.kind)} ${xs.length}곳(${names(xs, 2)})은 ${vs}${PICK_KINDS[p.kind]}.${tail}`);
    } else if (p.rule === 'district') {
      const gs = (p.groups || []).map((g) => ({ area: g.area, xs: got(g.ids) })).filter((g) => g.xs.length >= 2);
      if (!gs.length) continue;
      const rest = (from) => (gs.length > from ? ` 그 밖에 ${gs.slice(from, from + 3).map((g) => `${esc(g.area)} ${g.xs.length}곳`).join(', ')}${gs.length > from + 3 ? ` 외 ${gs.length - from - 3}개 시군구` : ''}에서도 접수가 겹쳐요.` : '');
      const top = gs.filter((g) => g.xs.length === gs[0].xs.length);
      if (gs.length === 1 && gs[0].xs.length === 2) lines.push(`같은 ${esc(gs[0].area)}에서 이번 주 접수하는 곳이 두 곳이에요: ${names(gs[0].xs, 2, () => '')}.`);
      else if (top.length === 1) lines.push(`시군구로 보면 ${esc(gs[0].area)}에서 접수가 ${gs[0].xs.length}곳 겹쳐요: ${names(gs[0].xs, 3, () => '')}.${rest(1)}`);
      else lines.push(`시군구로 보면 ${top.slice(0, 2).map((g) => `${esc(g.area)}(${names(g.xs, 2, () => '')})`).join(', ')}에 ${top[0].xs.length}곳씩 접수가 겹쳐요.${rest(Math.min(top.length, 2))}`);
    }
  }
  if (lines.length < 2) return { html: '', ids: new Set() };
  return {
    ids,
    html: `<h2 style="font-weight:700">이번 주 짚어 볼 곳</h2>
<p style="font-size:13px;color:${C.muted};margin:0 0 8px">청약을 권하는 목록이 아니라, 접수 마감일, 공급 세대수, 공고 종류, 위치처럼 공고에 적힌 값으로 골라 정리한 거예요. 단지 이름을 누르면 아래 단지별 일정으로 가요.</p>
<ul>
${lines.map((l) => `<li>${l}</li>`).join('\n')}
</ul>`,
  };
}

// images: [{key:'weekly'|'card:{id}'|'map:{id}', file, alt}] — 있는 것만 자리를 만든다
// deepLinks: {단지 id: 우리의 집 심층 분석 주소} — 비면 지금과 같은 본문. deepUrl을 통과한 주소만 그린다
// picks: pickHighlights 결과(초안에 저장된 값) — 비면 지금과 같은 본문(칸·단지 상자 id 없음)
export function render(w, summary = [], images = [], deepLinks = {}, picks = []) {
  const deep = (it) => (deepLinks && Object.prototype.hasOwnProperty.call(deepLinks, it.id) ? deepUrl(deepLinks[it.id]) : null);
  const pk = Array.isArray(picks) && picks.length ? picksHtml(w, picks) : { html: '', ids: new Set() };
  const has = new Set(images.map((i) => i.key));
  const img = (k) => (has.has(k) ? IMG(k) + '\n' : '');
  const kindText = Object.entries(w.facts.kinds).map(([k, n]) => `${k} ${n}`).join(' · ');
  const out = [];
  if (has.has('thumb')) out.push(IMG('thumb')); // 첫 이미지 = 티스토리 대표 이미지(검색용 썸네일)
  if (has.has('weekly')) out.push(IMG('weekly'));
  // 요약은 한 문단으로(티스토리 자동 요약이 문단 사이 띄어쓰기를 지워 문장이 붙는 것 방지)
  if (summary.filter(Boolean).length) out.push(`<p>${summary.filter(Boolean).map(esc).join(' ')}</p>`);
  // 티스토리 편집기는 <b>의 style을 지운다(2026-10-23 저장본 확인) → 꾸밀 글자는 <span>으로
  // 단계별 수: 위쪽 색 막대 + 큰 숫자(홈 첫 화면·썸네일과 같은 모양). 편집기가 지키는 표로 그린다
  const stat = (label, n, c) => `<td style="width:33.3%;border-top:6px solid ${c};border-bottom:0;padding:10px 0 4px;vertical-align:top"><span style="font-size:14px;font-weight:700;color:${C.muted}">${label}</span><br><span style="font-size:36px;font-weight:900;line-height:1.15;color:${c}">${n}</span><span style="font-size:15px;font-weight:700;margin-left:2px">곳</span></td>`;
  out.push(`<table style="border-collapse:separate;border-spacing:12px 0;width:100%;margin:20px 0 4px;table-layout:fixed;border:0"><tbody><tr>${stat('접수', w.facts.receipt, C.receipt)}${stat('당첨자 발표', w.facts.win, C.announce)}${stat('계약', w.facts.con, C.contract)}</tr></tbody></table>
<p style="font-size:14px;color:${C.muted};margin:0 0 20px"><span style="color:${C.ink};font-weight:700">기간</span> ${full(w.start)} ~ ${full(w.end)}${kindText ? ` · <span style="color:${C.ink};font-weight:700">접수 종류</span> ${esc(kindText)}` : ''}<br>기준: ${updatedLabel(w.updatedAt)} 수집 · 출처: 청약홈(한국부동산원) 분양정보, 공공데이터포털${[...w.receipt, ...w.win, ...w.con].some((x) => x.it.kind === '청년안심주택') ? ', 서울시 청년안심주택 모집공고' : ''}${[...w.receipt, ...w.win, ...w.con].some((x) => x.it.source === 'lh') ? ', LH 임대공고문 정보' : ''}</p>`);

  if (pk.html) out.push(pk.html);
  out.push('<h2 style="font-weight:700">이번 주 접수 단지</h2>');
  if (!w.receipt.length) out.push('<p>이번 주에 접수가 있는 단지가 없습니다.</p>');
  else out.push(`<table style="border-collapse:collapse;width:100%"><thead><tr><th ${TH}>이번 주 접수</th><th ${TH}>단지명</th><th ${TH}>지역</th><th ${TH}>종류</th><th ${TH}>공급</th></tr></thead><tbody>
${w.receipt.map(({ it, firstP }) => `<tr><td ${TD}>${span(firstP)} ${label(it, firstP.k)}</td><td ${TD}>${esc(it.name)}</td><td ${TD}>${esc(where(it))}</td><td ${TD}>${esc(it.kind)}</td><td ${TD}>${it.units ? it.units.toLocaleString() + '세대' : '-'}</td></tr>`).join('\n')}
</tbody></table>`);

  if (w.receipt.length) {
    out.push('<h2 style="font-weight:700">단지별 일정</h2>');
    // 단지마다 테두리 상자 하나: 번호 + 하이라이트한 단지명 → 카드 → 지도 → 요약 → 일정표 → 공고 링크
    w.receipt.forEach(({ it }, n) => {
      const facts = [esc(where(it)), esc(it.kind), it.units ? it.units.toLocaleString() + '세대' : null, it.pricePerPyeong ? `분양가(3.3㎡) ${it.pricePerPyeong.toLocaleString()}만원*` : null].filter(Boolean).join(' · ');
      out.push(`<div style="border:1px solid ${C.line};border-radius:16px;padding:20px;margin:28px 0">
<h3${pk.ids.has(it.id) ? ` id="box-${pad(n + 1)}"` : ''} style="margin:0 0 16px;padding:12px 16px;border-radius:12px;background:#eaf1fd;color:${C.ink};font-size:21px;font-weight:900;line-height:1.4"><span style="display:inline-block;margin-right:10px;padding:2px 10px;border-radius:999px;background:${C.brand};color:#fff;font-size:14px;font-weight:700;vertical-align:3px">${String(n + 1).padStart(2, '0')}</span>${esc(it.name)}</h3>
${img('card:' + it.id)}${img('map:' + it.id)}<p style="font-weight:700">${facts}</p>
<table style="border-collapse:collapse;width:100%;table-layout:fixed"><tbody>
${it.phases.map((p) => `<tr><th ${TH}>${label(it, p.k)}</th><td ${TD}>${span(p, full)}</td></tr>`).join('\n')}
</tbody></table>${it.applyhomeUrl ? `\n<p style="margin:14px 0 0"><a href="${esc(it.applyhomeUrl)}" target="_blank" rel="noopener">${it.kind === '청년안심주택' ? '청년안심주택 공고 보기' : it.source === 'lh' ? 'LH청약플러스 공고 보기' : '청약홈 공고 보기'} →</a></p>` : ''}${deep(it) ? `\n<p style="margin:${it.applyhomeUrl ? 6 : 14}px 0 0"><a href="${esc(deep(it))}" target="_blank" rel="noopener">${esc(it.name)} 심층 분석 보기 →</a></p>` : ''}
</div>`);
    });
  }

  const list = (rows, fmt) => (rows.length ? `<ul>\n${rows.map(fmt).join('\n')}\n</ul>` : '<p>이번 주에는 없습니다.</p>');
  // 「심층 분석」 두 낱말이 휴대폰 폭에서 줄 끝에 걸려 갈리지 않게 span으로 묶는다(편집기는 span의 style을 지킨다). 글자는 그대로라 저장본 대조에 영향 없음
  const deepTail = (it) => (deep(it) ? ` · <a href="${esc(deep(it))}" target="_blank" rel="noopener"><span style="white-space:nowrap">심층 분석</span></a>` : '');
  out.push('<h2 style="font-weight:700">이번 주 당첨자 발표</h2>', list(w.win, ({ it, date }) => `<li>${md(date)} ${esc(it.name)} · ${esc(where(it))}${deepTail(it)}</li>`));
  out.push('<h2 style="font-weight:700">이번 주 계약</h2>', list(w.con, ({ it, p }) => `<li>${span(p)} ${esc(it.name)} · ${esc(where(it))}${deepTail(it)}</li>`));

  out.push(`<h2 style="font-weight:700">지역별로 보려면</h2>
<p>시·도와 서울 자치구별 일정은 청약일정 메뉴의 청약 달력에서 매일 아침 갱신됩니다. <a href="${CAL_URL}">청약 달력 바로가기</a></p>`);
  if (w.receipt.some(({ it }) => it.pricePerPyeong)) out.push('<p style="font-size:13px;color:#4b5260">* 분양가(3.3㎡): 주택형별 최고분양가를 공급면적 3.3㎡당으로 환산해 세대수로 가중 평균한 값입니다.</p>');
  out.push(`<p style="font-size:13px;color:#4b5260">※ ${DISCLAIMER}</p>`);
  return out.join('\n');
}

export async function loadData(src = SCHEDULE_URL) {
  if (/^https?:/.test(src)) {
    const r = await fetch(src, { cache: 'no-store' });
    if (!r.ok) throw new Error(`${src} HTTP ${r.status}`);
    return r.json();
  }
  return JSON.parse(await readFile(src, 'utf8'));
}

// deepLinks·picks가 비면 초안 JSON에 칸을 만들지 않는다(옵션을 안 켠 초안은 지금과 같게)
export function draftOf(data, start, summary = [], images = [], deepLinks = {}, picks = []) {
  const w = build(data, start);
  const dl = deepLinks && Object.keys(deepLinks).length ? { deepLinks } : {};
  const pk = Array.isArray(picks) && picks.length ? { picks } : {};
  return {
    week: { start: w.start, end: w.end }, dataUpdatedAt: data.updatedAt, dataSource: SCHEDULE_URL,
    title: titleOf(w), category: '청약일정', tags: tagsOf(w), summary, facts: w.facts, images, ...dl, ...pk,
    html: render(w, summary, images, deepLinks || {}, pk.picks || []),
  };
}

async function main() {
  const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
  const renderPath = arg('--render');
  if (renderPath) {
    // 같은 수집본으로 다시 그려야 사실 대조가 맞는다: 초안에 기록된 데이터를 다시 받지 않고 저장된 사본을 쓴다
    const d = JSON.parse(await readFile(renderPath, 'utf8'));
    const data = JSON.parse(await readFile(renderPath.replace(/\.json$/, '.data.json'), 'utf8'));
    const next = draftOf(data, d.week.start, d.summary, d.images || [], d.deepLinks, d.picks); // 링크·짚어 볼 곳도 저장된 값만(다시 고르지 않음)
    await writeFile(renderPath, JSON.stringify(next, null, 2));
    console.log(`다시 그림: ${renderPath} (${next.title})`);
    return;
  }
  const start = arg('--week') || nextMonday();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || toDate(start).getUTCDay() !== 1) throw new Error(`--week는 월요일 날짜(YYYY-MM-DD): ${start}`);
  const base = `drafts/${start}_weekly`;
  // 이미 있는 초안(요약·승인·저장 기록이 붙은)을 실수로 덮어쓰지 않는다
  if (!process.argv.includes('--force') && (await readFile(base + '.json').then(() => true, () => false))) {
    console.log(`${base}.json이 이미 있습니다 — 그대로 둡니다. 새로 만들려면 --force (요약이 지워짐).`);
    return;
  }
  const data = await loadData(arg('--data') || SCHEDULE_URL);
  let deepLinks = {};
  if (process.argv.includes('--deep-links')) {
    const ledger = await loadLedger(arg('--links') || LINKS_URL);
    if (ledger) {
      const r = await pickDeepLinks(build(data, start), ledger);
      deepLinks = r.links;
      console.log(`심층 분석 링크 ${Object.keys(deepLinks).length}곳 (후보 단지 ${r.rows.length}곳 중)`);
    }
  }
  const picks = process.argv.includes('--picks') ? pickHighlights(build(data, start)) : [];
  if (process.argv.includes('--picks')) console.log(`짚어 볼 곳 ${picks.length}줄${picks.length ? '' : ' — 고를 것이 2줄 미만이라 칸 없음'}`);
  const draft = draftOf(data, start, process.argv.includes('--auto') ? autoSummary(build(data, start)) : [], [], deepLinks, picks);
  await mkdir('drafts', { recursive: true });
  await writeFile(base + '.data.json', JSON.stringify(data)); // 검수·다시 그리기용 수집본 사본
  await writeFile(base + '.json', JSON.stringify(draft, null, 2));
  console.log(`${base}.json — ${draft.title}`);
  console.log(`접수 ${draft.facts.receipt} · 발표 ${draft.facts.win} · 계약 ${draft.facts.con} · 기준 ${updatedLabel(data.updatedAt)}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => { console.error(e.message); process.exit(1); });
}
