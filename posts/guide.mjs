// 청약가이드·대출·정책 글(제도 설명): 사람이/Claude가 쓴 drafts/guide_{slug}.json → 본문 HTML + 썸네일
// node posts/guide.mjs drafts/guide_loans-2026.json   본문을 다시 그리고 썸네일(1200×630)을 만들고 검수
// 규칙: 숫자는 근거 문서(factsDoc, 공식 출처를 확인일과 함께 정리한 docs/policy/*.md)에 있는 것만 — 검수(checkGuide)가 막는다.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, basename } from 'node:path';
import { pathToFileURL } from 'node:url';
import { esc, C, TH, TD, IMG, DISCLAIMER, toc, offKeyboard, toKeyboard } from './weekly.mjs';
import { BANNED } from './check.mjs';
import { renderPngs, searchThumbHtml } from './card.mjs';
import { ROOT } from '../tistory/common.mjs';

const two = (top, sub) => `<span style="font-weight:700;white-space:nowrap">${top}</span>${sub ? `<br><span style="font-size:13px;font-weight:400;color:${C.muted};white-space:nowrap">${sub}</span>` : ''}`;
const cell = (c) => (Array.isArray(c) ? two(esc(c[0]), c[1] ? esc(c[1]) : '') : esc(c).replace(/\n/g, '<br>')); // 칸 안 줄바꿈: 문자열의 \n
const table = (t) => `<div style="overflow-x:auto"><table style="border-collapse:collapse;width:100%;min-width:560px"><thead><tr>${t.head.map((h) => `<th ${TH}>${cell(h)}</th>`).join('')}</tr></thead><tbody>
${t.rows.map((r) => `<tr>${r.map((c, i) => `<td ${TD}>${i === 0 ? `<span style="font-weight:700">${cell(c)}</span>` : cell(c)}</td>`).join('')}</tr>`).join('\n')}
</tbody></table></div>`;
const foot = (s) => `<p style="font-size:13px;color:${C.muted}">${esc(s)}</p>`;

// notes 항목: 문자열(예전 그대로 <p>) 또는 { t, depth, bold, color } — 단계·위계를 기호 대신 들여쓰기(depth 1~3, 한 단계 20px — 단계 줄끼리는 위아래 4px로 붙여 한 묶음으로 보이게)·굵게·글자 색(C의 이름)으로(2026-12-14)
export const noteText = (n) => (typeof n === 'string' ? n : n?.t ?? '');
const note = (n) => {
  if (typeof n === 'string') return `<p>${esc(n).replace(/\n/g, '<br>')}</p>`; // 문단 안 줄바꿈: 문자열의 \n
  const body = esc(n.t).replace(/\n/g, '<br>');
  const look = [n.bold && 'font-weight:700', n.color && C[n.color] && `color:${C[n.color]}`].filter(Boolean).join(';');
  return `<p${n.depth ? ` style="margin:4px 0 4px ${n.depth * 20}px"` : ''}>${look ? `<span style="${look}">${body}</span>` : body}</p>`;
};

// draft: { type:'guide', category, title, subtitle, tags, intro:[문장], sections:[{h, notes:[문장|{t,depth,bold,color}], table:{head,rows}, foot}], sources:[{name,url}], checked, factsDoc, images, keyboardOnly }
// keyboardOnly(2026-12-14 사용자 규칙, 새 글·보강 글): 본문은 키보드 글자만 — 검수가 막고, 렌더가 붙이는 글자(출처 구분점·※·관련 글 제목)도 키보드 글자로. 없으면 예전 그대로
export function render(d) {
  const kb = !!d.keyboardOnly;
  const out = [];
  if ((d.images || []).some((i) => i.key === 'thumb')) out.push(IMG('thumb'));
  // 한 줄 팁!(answer, 10-27까지 「한 줄 답」): 제목이 묻는 것에 바로 답하는 1~2문장 — 검색 AI 답변이 인용하기 쉬운 첫 문단(2026-10-25)
  if (d.answer) out.push(`<div style="border:1px solid ${C.line};border-left:4px solid #0b4fc4;border-radius:12px;padding:14px 18px;margin:16px 0;background:#f5f8fe"><p style="margin:0 0 4px;font-size:13px;font-weight:700;color:#0b4fc4">한 줄 팁!</p><p style="margin:0;font-weight:700">${esc(d.answer)}</p></div>`);
  if (d.intro?.length) out.push(`<p>${d.intro.map(esc).join(' ')}</p>`);
  const heads = [...d.sections.map((s, i) => ({ id: `sec-${i + 1}`, t: s.h })), ...(d.faq?.length ? [{ id: 'faq', t: '자주 묻는 질문' }] : [])];
  if (heads.length >= 3) out.push(toc(heads));
  for (const [i, s] of d.sections.entries()) {
    out.push(`<h2 id="sec-${i + 1}" style="font-weight:700">${esc(s.h)}</h2>`);
    (s.notes || []).forEach((n) => out.push(note(n))); // 예시 칸의 단계 목록은 표 대신 문단(휴대폰에서 표는 가로로 밀어야 해서, 2026-12-14)
    if (s.table) out.push(table(s.table));
    if (s.foot) out.push(foot(s.foot));
  }
  // 자주 묻는 질문(faq): 실제 검색 문장 같은 질문 + 1~2문장 답
  if (d.faq?.length) out.push(`<h2 id="faq" style="font-weight:700">자주 묻는 질문</h2>\n${d.faq.map((x) => `<h3 style="font-weight:700">Q. ${esc(x.q)}</h3>\n<p>${esc(x.a)}</p>`).join('\n')}`);
  if (d.related?.length) out.push(`<h2 style="font-weight:700">함께 보면 좋은 글</h2>\n<ul>${d.related.map((r) => `<li><a href="${esc(r.url)}">${esc(kb ? toKeyboard(r.title) : r.title)}</a></li>`).join('')}</ul>`); // 다른 글 제목은 그 글 그대로 두고 링크 글자만 옮긴다
  const srcs = d.sources.map((x) => `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.name)}</a>`);
  out.push(kb ? `<p style="font-size:13px;color:${C.muted}">출처(확인일 ${esc(d.checked)}): ${srcs.join(', ')}. 제도 요건 정리이며 대출, 청약 권유가 아닙니다. 실제 대상과 한도는 기관 심사로 정해집니다.</p>`
    : `<p style="font-size:13px;color:${C.muted}">출처(확인일 ${esc(d.checked)}): ${srcs.join(' · ')} · 제도 요건 정리이며 대출·청약 권유가 아닙니다. 실제 대상·한도는 기관 심사로 정해집니다.</p>`);
  out.push(`<p style="font-size:13px;color:${C.muted}">${kb ? '' : '※ '}${DISCLAIMER}</p>`);
  return out.join('\n');
}

const secText = (s) => [s.h, ...(s.notes || []).map(noteText), s.foot || '', ...(s.table ? [...s.table.head.flat(), ...s.table.rows.flat(2)] : [])];
const textOf = (d) => [d.title, d.subtitle, d.thumbTitle, d.answer, ...(d.faq || []).flatMap((x) => [x.q, x.a]), ...(d.thumbStats || []).flat(), ...(d.intro || []), ...d.sections.flatMap(secText)].filter(Boolean).join('\n');
const numsOf = (t) => new Set(t.replace(/,/g, '').match(/\d+(\.\d+)?/g) || []);

// 예시 계산 칸(sections[].calc, 2026-12-13): 가상의 예시에 근거 숫자를 대입한 칸만 숫자 대조를 따로 한다 — 다른 칸·한 줄 팁·faq는 예전 그대로 근거 문서 숫자만.
// calc = { assume: ['3억원', …](글에 「예시」라고 밝힌 가정값), steps: [{ expr: '3*80%*8/9', is: '2억 1,333만원' }, …] }
// expr는 억원 단위 숫자·연산자·%만, 그 안 숫자는 근거 문서·가정값·앞 단계 계산값이어야 한다. 다시 계산해(만원 아래 버림) is와 같아야 하고 is는 본문에 있어야 한다.
// 이 칸 본문의 숫자는 근거 문서 숫자, 가정값, 맞게 계산된 is 값만 허용.
export const won = (s) => { const t = String(s).replace(/,/g, ''), e = t.match(/(\d+(?:\.\d+)?)억/), m = t.match(/(\d+)만/); return e || m ? Math.round((e ? +e[1] * 10000 : 0) + (m ? +m[1] : 0)) : NaN; }; // 만원 단위
export function checkCalc(s, nums) {
  const issues = [], at = `예시 계산 「${s.h}」`;
  const vals = new Set((s.calc.assume || []).map(won)); // 식에 쓸 수 있는 값(만원)
  const ok = new Set([...nums, ...(s.calc.assume || []).flatMap((a) => [...numsOf(a)])]);
  const text = secText(s).join('\n');
  for (const st of s.calc.steps || []) {
    if (!/^[\d.\s+\-*/()%]+$/.test(st.expr)) { issues.push(`${at}: 식 "${st.expr}"에 숫자·연산자 아닌 글자`); continue; }
    const bad = [...numsOf(st.expr)].filter((n) => !nums.has(n) && !vals.has(Math.round(+n * 10000)));
    if (bad.length) { issues.push(`${at}: 식 "${st.expr}"의 ${bad.join(', ')}이 근거 문서·가정값·앞 계산값에 없습니다`); continue; }
    const v = Math.floor(Function(`return (${st.expr.replace(/%/g, '/100')})`)() * 10000 + 1e-6);
    if (v !== won(st.is)) { issues.push(`${at}: ${st.expr} = ${v}만원인데 "${st.is}"로 적혀 있습니다`); continue; }
    if (!text.includes(st.is)) issues.push(`${at}: 계산값 "${st.is}"가 본문에 없습니다`);
    vals.add(v); numsOf(st.is).forEach((n) => ok.add(n));
  }
  for (const m of numsOf(text)) if (!ok.has(m)) issues.push(`${at}: 숫자 "${m}"가 근거 문서·가정값·계산값에 없습니다`);
  return issues;
}

export async function checkGuide(d) {
  const issues = [];
  if (render(d) !== d.html) issues.push('본문이 다시 그린 결과와 다릅니다(node posts/guide.mjs 로 다시 그리기).');
  if (!d.sources?.length || !d.checked) issues.push('출처·확인일 없음');
  const text = textOf(d).split('기관추천').join('기관'); // 공식 명칭 '기관추천 특별공급'은 권유 표현이 아님
  BANNED.forEach((b) => { if (text.includes(b)) issues.push(`금지 표현 "${b}"`); });
  // 숫자 대조: 근거 문서에 같은 숫자가 있어야 한다(쉼표 무시, 연도·날짜 조각 포함). 예시 계산 칸(calc)은 checkCalc가 따로 본다
  const doc = (await Promise.all([].concat(d.factsDoc).map((f) => readFile(join(ROOT, f), 'utf8')))).join('\n').replace(/,/g, ''); // 근거 문서가 여럿일 수 있다(계산기 페이지)
  const nums = new Set(doc.match(/\d+(\.\d+)?/g));
  const plain = textOf({ ...d, sections: d.sections.filter((s) => !s.calc) }).split('기관추천').join('기관');
  for (const m of numsOf(plain)) if (!nums.has(m)) issues.push(`숫자 "${m}"가 근거 문서(${d.factsDoc})에 없습니다`);
  d.sections.filter((s) => s.calc).forEach((s) => issues.push(...checkCalc(s, nums)));
  issues.push(...checkNotes(d));
  if (d.keyboardOnly) issues.push(...checkKeyboard(d));
  return issues;
}

// notes 객체 항목: depth 1~3, color는 C의 이름만(예전 문자열 항목은 그대로 통과)
export function checkNotes(d) {
  const issues = [];
  d.sections.forEach((s) => (s.notes || []).forEach((n) => {
    if (typeof n === 'string') return;
    const at = `「${s.h}」 문단 "${noteText(n).slice(0, 20)}"`;
    if (typeof n?.t !== 'string' || !n.t) issues.push(`${at}: t(글)가 없습니다`);
    if (n?.depth !== undefined && ![0, 1, 2, 3].includes(n.depth)) issues.push(`${at}: depth는 0~3`);
    if (n?.color !== undefined && !C[n.color]) issues.push(`${at}: 색 "${n.color}"은 C(${Object.keys(C).join(', ')})에 없습니다`);
    const extra = Object.keys(n || {}).filter((k) => !['t', 'depth', 'bold', 'color'].includes(k));
    if (extra.length) issues.push(`${at}: 모르는 칸 ${extra.join(', ')}`);
  }));
  return issues;
}

// 키보드 글자만(keyboardOnly): 다시 그린 본문의 글자 전부(제목·태그·썸네일 글자는 본문이 아니라 제외). 글자마다 몇 곳인지와 첫 자리를 알려 준다
export function checkKeyboard(d) {
  const text = render(d).replace(/<br>/g, '\n').replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  return offKeyboard(text).map((ch) => {
    const n = text.split(ch).length - 1, i = text.indexOf(ch);
    return `키보드로 바로 치지 않는 글자 "${ch}"(U+${ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}) ${n}곳 — 예: …${text.slice(Math.max(0, i - 15), i + 15).replace(/\s+/g, ' ')}…`;
  });
}

// 관련 글: posts/related.json(slug → 관련 slug) 중 이미 발행된 글만 링크. 발행 주소는 RSS에서 제목으로 찾아 posts/published.json에 쌓는다(RSS는 최근 글만 보여 줘서)
const PUB = join(ROOT, 'posts/published.json');
export const decode = (s) => s.replace(/&amp;/g, '&').replace(/&mdash;/g, '—').replace(/&middot;/g, '·').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
let rss;
export async function published() {
  const before = await readFile(PUB, 'utf8').catch(() => '{}');
  const known = JSON.parse(before);
  try {
    const xml = await (rss ??= fetch('https://aulee.tistory.com/rss').then((r) => r.text())); // 한 번 실행에 RSS는 한 번만
    for (const m of xml.matchAll(/<item>[\s\S]*?<title>([\s\S]*?)<\/title>[\s\S]*?<link>([\s\S]*?)<\/link>/g)) known[decode(m[1]).trim()] = m[2].trim();
    const after = JSON.stringify(known, null, 2) + '\n';
    if (after !== before) await writeFile(PUB, after); // 바뀔 때만 써서 여러 작업이 동시에 돌 때 덜 겹치게
  } catch (e) { rss = Promise.resolve(''); console.log(`RSS 읽기 실패(${e.message}) — 저장된 발행 목록만 씁니다`); }
  return known;
}

// at('YYYY-MM-DD HH:MM'): 이 글이 공개될 시각. 예약 글(posts/scheduled.json) 중 그보다 늦게 공개되는 글은 링크하지 않는다
export async function relatedOf(slug, at) {
  const pub = await published();
  const sched = JSON.parse(await readFile(join(ROOT, 'posts/scheduled.json'), 'utf8').catch(() => '{}'));
  const rel = JSON.parse(await readFile(join(ROOT, 'posts/related.json'), 'utf8'))[slug] || [];
  const out = [];
  for (const s of rel) {
    const t = JSON.parse(await readFile(join(ROOT, 'drafts', `guide_${s}.json`), 'utf8').catch(() => '{}')).title;
    if (t && pub[t] && !(at && sched[t] && sched[t].when >= at)) out.push({ title: t, url: pub[t] });
  }
  return out;
}

// 썸네일: 검색용 공용 썸네일(card.mjs searchThumbHtml) — 제목 두 줄(thumbTitle) + 핵심 숫자(thumbStats 첫 칸)
export function thumbHtml(d) {
  const [label, value] = (d.thumbStats || [])[0] || [];
  return searchThumbHtml({ category: d.category, lines: d.thumbTitle, label, value, foot: `우리의 청약달력 · ${(d.checked || '').slice(0, 4)}` });
}

// 기준 시점 표기 정리: 확인한 달(checked)이 아닌 달에 공개되는 글은 「(2026년 10월 기준)」「(2026년 10월)」을 「(2026년)」으로,
// 「2026년 10월 금리」처럼 기준 시점을 적은 말은 「고시 금리」로(2026-10-24 사용자 지시: 11월 글이 10월로 나가지 않게).
// 법령 시행일(「2026년 10월 1일 시행」)·예시 공고의 달은 사실이라 그대로 둔다. 정확한 확인일은 글 끝 「출처(확인일 …)」에 남는다.
export function undate(d, at) {
  const [cy, cm] = (d.checked || '').split('-').map(Number);
  const [ay, am] = (at || '').split(/[- ]/).map(Number);
  if (!cy || !ay || (cy === ay && cm === am)) return d;
  const stamp = new RegExp(`\\(${cy}년 ${cm}월( 기준)?\\)`, 'g');
  const fix = (v) => (typeof v === 'string' ? v.replace(stamp, `(${cy}년)`).replace(new RegExp(`${cy}년 ${cm}월 기준`, 'g'), `${cy}년 기준`).replace(new RegExp(`${cy}년 ${cm}월 금리`, 'g'), '고시 금리') : Array.isArray(v) ? v.map(fix) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fix(x)])) : v);
  return { ...d, title: fix(d.title), subtitle: fix(d.subtitle), thumbTitle: fix(d.thumbTitle), thumbStats: fix(d.thumbStats), answer: fix(d.answer), faq: fix(d.faq), intro: fix(d.intro), sections: fix(d.sections) };
}

async function main() {
  const p = process.argv[2];
  if (!p) { console.log('사용: node posts/guide.mjs drafts/guide_<slug>.json'); process.exit(1); }
  const ai = process.argv.indexOf('--at'); // 예약 시각(schedule_guides.mjs가 넘김)
  const at = ai > 0 ? process.argv[ai + 1] : null;
  const d = undate(JSON.parse(await readFile(p, 'utf8')), at);
  const dir = p.replace(/\.json$/, '.img');
  await mkdir(dir, { recursive: true });
  const [file] = await renderPngs([{ name: 'thumb', html: thumbHtml(d) }], dir);
  d.images = [{ key: 'thumb', file: file.replace(/\\/g, '/'), alt: `${d.title} 대표 이미지` }];
  d.type = 'guide';
  d.related = await relatedOf(basename(p, '.json').replace(/^guide_/, ''), at);
  d.html = render(d);
  await writeFile(p, JSON.stringify(d, null, 2));
  const issues = await checkGuide(d);
  console.log(issues.length ? issues.map((i) => '✗ ' + i).join('\n') : `검수 통과 — ${d.title} (관련 글 ${d.related.length})`);
  process.exitCode = issues.length ? 4 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch((e) => { console.error(e.message); process.exit(1); });
