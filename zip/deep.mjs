// 우리의 집 「심층 분석」 글(2026-10-30 사용자 지시): 글을 처음부터 직접 쓰지 않는다. D:\부동산_청약분석\<단지 폴더>에 유튜브 분석기(D:\dev\apt_youtube_analyzer)가
// 영상 여러 편·공고문·웹 공식 자료를 여러 시선으로 정리한 종합리포트.html을 만들면, 세션에서 그 리포트를 읽고 data/zip_deep/<키>.json(글 자료)을 쓴 뒤 이 스크립트로 올린다.
// 키 = 첫 공고번호. 폴더 → 공고번호는 data/deep_folders.json. 글은 첫 화면(현재 열린 공고) 오른쪽 「심층 분석」 칸에 보인다(zip/pages.mjs openPage).
// node zip/deep.mjs                  폴더별 리포트 상태
// node zip/deep.mjs --read <키>       리포트 글자 → data/deep/<키>.txt(세션이 읽는다). 가족 맞춤 절(우리집_정보 기반)은 빼고 옮긴다 — 글에 쓰지 않는다
// node zip/deep.mjs --lint <키>       글 자료 점검: 숫자가 리포트·공고 자료에 있는지, 금지 표현, 가족 정보, 해요체
// node zip/deep.mjs --verify <키>|all  공개된 글을 받아 화면에 남은 표시(** [[ ]] &#…;) 검수 — --publish 끝에 자동으로도 돈다
// node zip/deep.mjs --draft <키>      임시글로 올림(미리보기 링크)    --publish <키>  사용자 승인 뒤 공개(그 뒤 node zip/publish.mjs --go --pages로 메인 갱신)
//   --publish: 워드프레스에 올린 적 없는 새 글은 접수가 끝난 공고면 올리지 않고 exit 3(2026-12-13 사용자 「주 2~3편 풀기」). 주·하루 한도는 wp.mjs upsert가 본다
// node zip/deep.mjs --queue [--all]   새 글 대기열(읽기만): 글 없는 리포트를 첫 접수일 순으로, 이번 주·오늘 남은 새 글 자리(zip/index_watch.mjs 한도)
// 글 자료: { title, excerpt, card: [메인 카드 숫자 줄], blocks: [{h}|{p}|{ul}|{key}|{table:{head,rows}}|{note}|{grid:{cols,rows}}|{plan:[[구분,내용,상태]]}|{timeline:{kind:schedule|money|bars|trend}}|{view:공고번호}|{claims:{keep:[공고문과 맞는 주장 중 실을 것의 글귀]}}|{links:[[이름,주소]]}|{take}|{two:[{t,items}]}|{signals:{rows:[[지표,값,판정,해석]],src}}|{who:[[유형,판단]]}], sources: [[이름,주소]], market: [시군구코드(zip/market.mjs)] } — 쓰는 기준은 docs/deep-writing-guide.md
// 본문 글자 안 [[r:글귀]] 위험(빨강)·[[y:]] 주의(노랑)·[[b:]] 핵심(파랑)·[[g:]] 유리(초록) 배경색 — 한 항목에 한두 곳, 글 전반에. 쓰면 글 맨 위에 색 뜻 안내가 붙는다
// 리포트 속 분석 의견은 공고문과 맞춰 본 결과만 싣는다(전망 숫자·채널 평가는 옮기지 않는다). 채널·영상 이름·링크는 쓰지 않고 「공개된 분석 의견」으로 포괄한다(2026-10-30 사용자 결정).
import { readFile, writeFile, mkdir, readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { ROOT } from '../tistory/common.mjs';
import { esc } from '../posts/weekly.mjs';
import { BANNED } from '../posts/check.mjs';
import { loadData } from '../posts/weekly.mjs';
import { noOf } from './deep_targets.mjs';
import { wrap, planOf, liveDeep, closedOf, receiptOf } from './post.mjs';
import { table, keyBox, note, src, chip, keepUnits } from './ui.mjs';
import { won } from './timeline.mjs';

export const BASE = 'D:/부동산_청약분석', CAT_DEEP = '심층 분석';
const FOLDERS = join(ROOT, 'data/deep_folders.json'), DIR = join(ROOT, 'data/zip_deep');
export const folders = async () => JSON.parse(await readFile(FOLDERS, 'utf8').catch(() => '{}'));
const folderOf = async (key) => Object.entries(await folders()).find(([, nos]) => nos[0] === key)?.[0];
export const loadDeep = async (key) => JSON.parse(await readFile(join(DIR, `${key}.json`), 'utf8').catch(() => 'null'));

// 청약 결과(2026-11-11 사용자 결정): 접수가 끝난 공고의 경쟁률·당첨 가점을 청약홈 공개 자료(한국부동산원 청약홈 경쟁률 API, 공공데이터포털 같은 키)에서 받아
// 글 맨 위 「청약 결과」 절로 붙인다. 접수 뒤 「○○ 경쟁률」「당첨 가점」 검색을 받기 위해서다. 자료는 data/zip_results.json(공고번호 → 행), 바뀌면 그 글을 다시 올린다
const RESULTS = join(ROOT, 'data/zip_results.json'), CMPET = 'https://api.odcloud.kr/api/ApplyhomeInfoCmpetRtSvc/v1/';
// 2026-11-17 주인 결정: 구글 색인이 빠진 동안 결과가 나와도 공개 글을 다시 저장하지 않는다 — 결과 자료(zip_results.json)만 계속 받아 쌓고, 보여 주는 곳은 「청약 결과 모음」 페이지.
// 풀 때(false)는 주인 결정 뒤에만. 풀면 묶여 있던 동안 쌓인 반영 대기 글(RESULTS_PENDING)이 다음 실행에서 한꺼번에 다시 올라간다(--urgent라 하루 수정 한도 밖) — 풀기 전에 그 수를 확인한다
export const RESULT_REPUBLISH_HOLD = true;
// 「청약 결과 모음」 고정 페이지(pages.mjs resultsPage, 주소 /results/)를 올리고 새 글에 그 페이지로 가는 한 줄을 넣는다. 주인이 미리보기를 승인한 뒤에 켠다(publish.mjs --check 줄도 함께 고친다)
export const RESULTS_PAGE_LIVE = true;
export const RESULTS_URL = 'https://auleezip.com/results/';
// 결과가 바뀌었는데 아직 글에 반영 못 한 글 키 → 처음 바뀐 날. 다시 올리기에 성공한 키만 지운다(실패한 글은 다음 실행이 다시 시도)
const RESULTS_PENDING = join(ROOT, 'data/zip_results_pending.json');
const OPS = { apt: 'getAPTLttotPblancCmpet', score: 'getAptLttotPblancScore', remndr: 'getRemndrLttotPblancCmpet' };
export const loadResults = async () => JSON.parse(await readFile(RESULTS, 'utf8').catch(() => '{}'));
// 주택형 이름: 084.7637A → 84A. 글자 없는 주택형이 같은 이름(84·84)이 되면 소수점 둘째 자리부터 갈릴 때까지 늘린다(84.95·84.49, 2026-11-12)
const tyAt = (t, d) => { const [i, f = ''] = String(t).trim().match(/^[\d.]*/)[0].split('.'), x = f.slice(0, d).replace(/0+$/, ''); return `${Number(i)}${x ? `.${x}` : ''}${String(t).replace(/^[\d.\s]+/, '').trim()}`; };
export function tyLabels(tys) {
  const out = new Map(tys.map((t) => [t, tyAt(t, 0)]));
  for (const t of tys) {
    const same = tys.filter((u) => tyAt(u, 0) === tyAt(t, 0));
    for (let d = 2; same.length > 1 && d <= 4; d++) if (new Set(same.map((u) => tyAt(u, d))).size === same.length) { out.set(t, tyAt(t, d)); break; }
  }
  return out;
}
const n0 = (v) => Number(String(v).replace(/,/g, '')) || 0;
// 경쟁률 글자. comma(「청약 결과 모음」 페이지만, 2026-11-18): 소수 첫째 자리로 반올림한 값이 1,000 이상이면 소수점을 떼고 천 단위 쉼표(2565.0 → 2,565, 999.95 → 1,000).
// 1,000 미만은 같은 모양. 기본(글의 「청약 결과」 절·resultsChanged)은 예전 그대로 — 공개 글 HTML이 바뀌면 안 된다
const rateNum = (v, comma) => { const f = v.toFixed(1); return comma && Number(f) >= 1000 ? Math.round(v).toLocaleString('en-US') : f; };
export const rate = (req, sup, comma = false) => (sup ? `${rateNum(req / sup, comma)}대\u00a01` : '-');
// 한 글(공고번호 여럿일 수 있음)의 결과 숫자: 주택형별 공급·접수와 합계. 결과가 없으면 null. 글의 「청약 결과」 절과 「청약 결과 모음」 페이지(pages.mjs resultsPage)가 같이 쓴다
// comma: 경쟁률 모양(rate 참고) — 모음 페이지만 true
export function resultStats(nos, res, comma = false) {
  const rows = (k) => nos.flatMap((no) => res[no]?.[k] || []), apt = rows('apt'), score = rows('score'), rem = rows('remndr'), at = nos.map((no) => res[no]?.at).filter(Boolean).sort().at(-1);
  if (!apt.length && !rem.length) return null;
  const types = [...new Set([...apt, ...rem].map((r) => r.HOUSE_TY))], lab = tyLabels(types);
  let sup = 0, req = 0;
  const body = types.map((ty) => {
    const a1 = apt.filter((r) => r.HOUSE_TY === ty && r.SUBSCRPT_RANK_CODE == 1), a2 = apt.filter((r) => r.HOUSE_TY === ty && r.SUBSCRPT_RANK_CODE == 2), rm = rem.filter((r) => r.HOUSE_TY === ty);
    const s = n0((a1[0] || rm[0] || {}).SUPLY_HSHLDCO), q = [...a1, ...rm].reduce((t, r) => t + n0(r.REQ_CNT), 0), q2 = a2.reduce((t, r) => t + n0(r.REQ_CNT), 0);
    sup += s; req += q;
    const sc = score.find((r) => r.HOUSE_TY === ty && r.RESIDE_SENM === '해당지역' && r.LWET_SCORE && r.LWET_SCORE !== '-');
    return { ty: lab.get(ty), s, q, q2, sc };
  });
  return { apt, rem, at, body, sup, req, kind: apt.length ? '1순위' : '무순위', avg: rate(req, sup, comma) };
}
// 한 글(공고번호 여럿일 수 있음)의 결과 → 글 블록. 결과가 없으면 []. comma: 모음 페이지만 true(rate 참고)
export function resultBlocks(nos, res, winDate, comma = false) {
  const st = resultStats(nos, res, comma);
  if (!st) return [];
  const { apt, at, body, sup, req, kind } = st, out = [];
  const any2 = body.some((b) => b.q2), anySc = body.some((b) => b.sc);
  const top = [...body].sort((x, y) => y.q / (y.s || 1) - x.q / (x.s || 1))[0], short = body.filter((b) => b.q < b.s);
  out.push({ h: `청약 결과: ${kind} 평균 ${rate(req, sup, comma)}` });
  out.push({ take: `${kind} ${apt.length ? '일반공급 ' : ''}${sup.toLocaleString()}세대에 ${req.toLocaleString()}건이 접수됐습니다. 가장 몰린 주택형은 ${top.ty}(${rate(top.q, top.s, comma)})${short.length ? `이고, ${short.map((b) => b.ty).join('·')}은 접수가 공급보다 적었습니다` : '입니다'}.` });
  out.push({ table: { compact: true, head: ['주택형', '공급', `${kind} 접수`, '접수 ÷ 공급', ...(any2 ? ['2순위 접수'] : []), ...(anySc ? ['당첨 가점(해당지역 최저·평균)'] : [])], rows: body.map((b) => [b.ty, `${b.s}세대`, `${b.q.toLocaleString()}건`, rate(b.q, b.s, comma),...(any2 ? [b.q2 ? `${b.q2.toLocaleString()}건` : '-'] : []), ...(anySc ? [b.sc ? `${b.sc.LWET_SCORE}점 · ${b.sc.AVRG_SCORE}점` : '-'] : [])]) } });
  out.push({ src: `청약홈 경쟁률 공개 자료 ${String(at || '').replaceAll('-', '.')} 기준. ${apt.length ? '접수 건수는 거주지역(해당·기타) 합계이고, ' : ''}${apt.length ? '지역별 경쟁률과 특별공급은 청약홈에서 확인할 수 있습니다.' : '무순위는 추첨이라 가점이 없습니다.'}${anySc || !apt.length ? '' : ` 당첨 가점은 ${winDate ? `당첨자 발표(${winDate.slice(5).replace('-', '.')}) 뒤 ` : ''}청약홈에 올라오면 덧붙입니다.`}` });
  return out;
}
// 글에 보이는 결과가 바뀌었나: 두 저장본을 날짜는 같게, 행 순서는 정렬해 그려 비교한다(행 순서·「-」 가점 행만 달라지면 다시 올리지 않는다, 2026-11-12)
export function resultsChanged(nos, before, after, winDate) {
  const key = (r) => JSON.stringify(r), norm = (res) => Object.fromEntries(nos.filter((no) => res[no]).map((no) => [no, { ...Object.fromEntries(Object.keys(OPS).map((k) => [k, [...(res[no][k] || [])].sort((a, b) => (key(a) < key(b) ? -1 : 1))])), at: '2000-01-01' }]));
  return JSON.stringify(resultBlocks(nos, norm(before), winDate)) !== JSON.stringify(resultBlocks(nos, norm(after), winDate));
}
// 새 글의 결과 자리(2026-11-17 주인 결정): 결과 절 대신 「청약 결과 모음」으로 가는 한 줄. 이미 그 한 줄로 올라간 글(자료 resultsLink)은 스위치와 관계없이 계속 그 한 줄,
// 스위치가 켜져 있으면 아직 공개된 적 없는 글(초안·예약 시각 전)만 새로 그 한 줄로. 이미 공개된 글은 HTML이 그대로여야 해서(바뀌면 다음 저장 때 공개 글이 수정된다) 예전처럼 결과 절
export const resultsLinkOf = (d, live = RESULTS_PAGE_LIVE, now) => d?.resultsLink === true || (live && !liveDeep(d || {}, now));
// 청약홈 일정 수집본에서 그 글 공고들의 당첨자 발표일(결과 절 출처 줄의 「당첨자 발표(11.17) 뒤」)
export const winOf = (nos, items) => items.filter((it) => nos.includes(noOf(it))).flatMap((it) => it.phases || []).find((p) => p.k === 'win')?.date;
// 반영 대기 글을 한 편씩 다시 올린다. 한 편이 실패해도 나머지를 계속하고, 실패한 키를 돌려준다(run: 키 → 다시 올리기, 실패면 throw)
export function republishAll(keys, run) {
  const done = [], failed = [];
  for (const k of keys) { try { run(k); done.push(k); } catch (e) { failed.push(k); console.log(`청약 결과 다시 올리기 실패 ${k}: ${String(e.message).split('\n')[0]}`); } }
  return { done, failed };
}
// 청약홈에서 최근 결과를 받아(API 3번) 우리 글 공고만 남긴다. 바뀐 글은 반영 대기에 적고, RESULT_REPUBLISH_HOLD가 꺼져 있을 때만 대기 글을 다시 올린다. analysis_auto.bat의 publish.mjs --go 끝과 예약 작업에서 부른다
export async function updateResults({ republish = true } = {}) {
  const { env, loadRetired } = await import('./wp.mjs'), retired = await loadRetired(), { useApi } = await import('./guard.mjs'), { loadStages, isEnded } = await import('./stage.mjs');
  let key = (await env('DATA_GO_KR_KEY')) || '';
  if (/%[0-9a-f]{2}/i.test(key)) key = decodeURIComponent(key);
  if (!key) throw new Error('DATA_GO_KR_KEY 없음');
  const raw = {};
  for (const [k, op] of Object.entries(OPS)) {
    useApi('datago');
    const u = new URL(CMPET + op);
    u.searchParams.set('serviceKey', key); u.searchParams.set('page', 1); u.searchParams.set('perPage', 1000);
    const r = await fetch(u);
    if (!r.ok) throw new Error(`청약홈 결과 ${op} HTTP ${r.status}`); // 주소에 키가 있어 오류에 넣지 않는다
    raw[k] = (await r.json()).data || [];
  }
  const stages = await loadStages(), today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), res = await loadResults(), changed = [];
  const pending = JSON.parse(await readFile(RESULTS_PENDING, 'utf8').catch(() => '{}'));
  for (const [, nos] of Object.entries(await folders())) {
    const d = await loadDeep(nos[0]);
    if (!d || d.status !== 'publish' || isEnded(stages, `deep-${nos[0]}`)) continue;
    const next = { ...res };
    for (const no of nos) {
      const cur = Object.fromEntries(Object.keys(OPS).map((k) => [k, raw[k].filter((r) => r.PBLANC_NO === no)]));
      if (Object.values(cur).some((v) => v.length)) next[no] = { ...cur, at: today }; // 최근 1,000행에서 빠진 옛 결과는 저장본을 그대로 둔다
    }
    if (!resultsChanged(nos, res, next)) continue; // 보이는 표가 같으면 저장본(날짜 포함)도 그대로
    for (const no of nos) res[no] = next[no];
    changed.push(nos[0]);
    if (!resultsLinkOf(d) && !retired[`deep-${nos[0]}`]) pending[nos[0]] ||= today; // 결과 절 대신 모음 페이지 한 줄을 단 글은 다시 올려도 바뀌는 게 없다
  }
  for (const k of Object.keys(pending)) if (isEnded(stages, `deep-${k}`) || retired[`deep-${k}`]) delete pending[k]; // [종료] 글과 지역 페이지로 합친 글은 더 고치지 않는다
  await writeFile(RESULTS, JSON.stringify(res));
  console.log(`청약 결과: 바뀐 글 ${changed.length}편 ${changed.join(' ')}`);
  if (RESULT_REPUBLISH_HOLD || !republish) {
    await writeFile(RESULTS_PENDING, JSON.stringify(pending, null, 1));
    console.log(`청약 결과: 글은 다시 저장하지 않음(${RESULT_REPUBLISH_HOLD ? 'RESULT_REPUBLISH_HOLD — 결과 모음 페이지로' : 'republish 끔'}) · 반영 대기 ${Object.keys(pending).length}편`);
    return changed;
  }
  const { execFileSync } = await import('node:child_process');
  const { done, failed } = republishAll(Object.keys(pending), (k) => execFileSync(process.execPath, [join(ROOT, 'zip/deep.mjs'), '--publish', k, '--urgent'], { stdio: 'inherit', cwd: ROOT }));
  for (const k of done) delete pending[k];
  await writeFile(RESULTS_PENDING, JSON.stringify(pending, null, 1));
  console.log(`청약 결과: 다시 올림 ${done.length}편 ${done.join(' ')}${failed.length ? ` · 실패 ${failed.length}편 ${failed.join(' ')}(반영 대기에 남겨 다음 실행에서 다시)` : ''}`);
  return changed;
}
// 「청약 결과 모음」 페이지 재료: 결과가 있는 글마다 { key, nos, name(분석기 폴더 이름에서 괄호 뺀 단지 이름), url(공개된 심층 분석 글만, 아니면 null), win }
export async function resultPosts(items = []) {
  const out = [], retired = await (await import('./wp.mjs')).loadRetired();
  for (const [folder, nos] of Object.entries(await folders())) {
    const d = await loadDeep(nos[0]);
    if (!d) continue;
    const url = liveDeep(d) && !retired[`deep-${nos[0]}`] ? deepUrl(d, nos[0]) : null; // 합친 글은 이름만(결과 줄은 그대로)
    out.push({ key: nos[0], nos, name: folder.replace(/\s*\(.*\)$/, '').trim(), url: url && !url.includes('/apt-') ? url : null, win: winOf(nos, items) });
  }
  return out;
}
// 접수 일정(2026-12-13 사용자 「주 2~3편 풀기」 — 접수가 끝나지 않은 공고만 새 글로). nos: 그 글의 공고번호들, d: 글 자료(없으면 null)
// pub = 글 자료 receipt > data/deals.json 항목(예전 공개 시각 계산이 쓰던 일정). known = pub이 비면 일정 수집본(loadData 항목)에서 찾은 일정 —
// 무순위·임대·새 APT 공고는 deals.json(시세 비교 자료)에 없어서다. 접수가 끝났는지와 --publish 공개 시각(planOf)은 known으로 본다(예전엔 pub이 비면 「바로」 공개됐다)
export function phasesOf(nos, d, deals = [], sched = []) {
  const pub = d?.receipt ? [{ k: 'sp', date: d.receipt }] : deals.filter((x) => nos.includes(x.no)).flatMap((x) => x.phases || []);
  return { pub, known: pub.length ? pub : sched.filter((it) => nos.includes(noOf(it))).flatMap((it) => it.phases || []) };
}
const dealItems = async () => JSON.parse(await readFile(join(ROOT, 'data/deals.json'), 'utf8').catch(() => '{"items":[]}')).items || [];
const schedItems = async () => (await loadData().catch((e) => { console.log(`일정 수집본을 못 받음(${String(e.message).split('\n')[0]}) — 무순위·임대 공고는 접수일 모름으로`); return { items: [] }; })).items || [];

export async function allDeep() {
  const out = [];
  // youth-*: 청년안심주택, lh-*: LH 행복주택(2026-11-05)
  for (const f of await readdir(DIR).catch(() => [])) if (/^(\d+|(youth|lh)-\d+)\.json$/.test(f)) out.push({ key: f.slice(0, -5), ...JSON.parse(await readFile(join(DIR, f), 'utf8')) });
  return out;
}

// 리포트 HTML → 글자. 그림(data:)·스크립트는 버리고, 가족 맞춤 절은 뺀다
const FAMILY = /우리 가족|우리 아기|우리 아이|아기와 |우리집_정보|예비 신혼부부인|우리 기준|우리 부부|아기 계획|두 분(?!석)/; // 리포트의 가족 맞춤 문장(「우리 부부의 직장 주소」, 「곧 아기 계획」)
export function reportText(html) {
  let s = html.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/g, '').replace(/src="data:[^"]+"/g, '');
  s = s.replace(/<br\s*\/?>|<\/(p|div|h\d|li|tr|section|table)>/g, '\n').replace(/<[^>]+>/g, '');
  s = s.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  // 가족 절: 「우리 가족 청약 자격」~「영상별 의견 비교」 앞까지(우리 아기 관점 포함)
  s = s.replace(/\n\s*우리 가족 청약 자격\s*\n[\s\S]*?(?=\n\s*영상별 의견 비교\s*\n)/, '\n');
  return s.split('\n').map((l) => l.trim()).filter((l) => l && !FAMILY.test(l)).join('\n');
}

// 표 칸 글자를 한 덩어리로: 휴대폰 표(az-stack)는 칸이 flex라, keepUnits가 「60㎡」에 씌우는 span마다 따로 줄이 갈라진다
const cv = (t) => { const [a, ...b] = String(t).split('\n'); return `<span>${tx(a)}${b.map((x) => `<small>${tx(x)}</small>`).join('')}</span>`; }; // 줄바꿈 뒤는 작은 글씨 둘째 줄
// 괄호 밖의 구분자로만 자른다(「4억9,570만」의 쉼표·괄호 속 쪽수는 그대로)
const splitTop = (s, sep) => { const out = []; let d = 0, cur = ''; for (let i = 0; i < s.length; i++) { const ch = s[i]; if (ch === '(') d++; if (ch === ')') d--; if (!d && s.startsWith(sep, i)) { out.push(cur); cur = ''; i += sep.length - 1; } else cur += ch; } return [...out, cur].map((x) => x.trim()).filter(Boolean); };
// 대조표 공식 자료 칸: 「공고문 공급금액: A, B, C (9쪽)」 같은 나열은 한 줄에 하나씩(2026-10-30 사용자 지시 — 쉼표 나열보다 줄바꿈). 문장은 그대로
export const listItems = (t) => {
  let s = String(t || '').trim(), cite = '';
  const m = s.match(/\s*(\([^()]*쪽[^()]*\))$/); if (m) { cite = m[1]; s = s.slice(0, m.index); }
  const h = s.match(/^(.*?\.\s+)?([^:().]{1,20}):\s*/), lead = h?.[1]?.trim() || '', head = h ? h[2] : '', body = h ? s.slice(h[0].length) : s; // 「…없다. 웹 자료: A, B」 앞 문장은 따로
  let items = splitTop(body, ', '); if (items.length < 2) items = splitTop(body, ' / ');
  const sentence = items.slice(0, -1).some((x) => /(고|며|서|지만|는데)$/.test(x)); // 「…하지 않고, …한다」처럼 한 문장을 쉼표로 이은 것은 자르지 않는다
  return !sentence && items.length >= (head ? 2 : 3) ? { lead, head, items, cite } : { lead: '', head: '', items: [s], cite };
};
const listCell = (t) => { const { lead, head, items, cite } = listItems(t); return items.length < 2 ? cv(t) : `<span>${lead ? `${esc(lead)} ` : ''}${head ? esc(head) : ''}<ul class="az-cl">${items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>${cite ? `<small>${esc(cite)}</small>` : ''}</span>`; };
const VERDICT = { 맞음: '확인', 다름: '다름', 과장: '다름', '확인 필요': '공식 자료 없음', '전망·검증불가': '공식 자료 없음' };
const mmss = (t) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
async function analyzerData(folder) {
  const d = join(BASE, folder, '_data');
  const [summary, state] = await Promise.all(['summary.json', 'state.json'].map((f) => readFile(join(d, f), 'utf8').then(JSON.parse).catch(() => null)));
  const videos = Object.entries(state?.videos || {}).filter(([, v]) => v.status === 'done').sort((a, b) => a[1].no - b[1].no)
    .map(([id, v]) => ({ id, title: v.title, channel: (v.html || '').split('_')[1] || '', url: `https://www.youtube.com/watch?v=${id}` }));
  return { summary, videos };
}

// 실을 주장: 가족 맞춤 문장과 가격 전망(전망·검증불가)은 뺀다
// 이름을 잘못 적거나 잘못 들은 것뿐인 주장도 뺀다(「물현기초」 → 물향기초: 내용은 맞고 표기만 틀림, 2026-10-30 사용자 지시). 금액이 걸린 주장은 남긴다
// 주소·지명·단지·학교 이름 표기 다툼도 뺀다(2026-11-03: 분석기가 행정구역 개편을 몰라 「서해구는 없다」를 다름으로 본 것 — 틀렸다고 짚는 것은 청약·부동산·정책 정보만)
const TYPO = /오인식|오타|오기|잘못 (적|표기|들|읽)/, NAME = /주소|소재지|행정구역|명칭|단지명|이름|표기/, MONEY = /\d\s*(만|억)?\s*원/;
const claimRows = (checks) => (checks || []).filter((c) => c.verdict !== '전망·검증불가' && !FAMILY.test(c.claim + c.note + c.official) && !((TYPO.test(c.note) || NAME.test(c.claim)) && !MONEY.test(c.claim)));
// 출처 매체를 밝히지 않는다(2026-10-30 사용자 결정: 채널·영상 이름을 쓰면 특정인을 깎아내린다는 다툼이 생길 수 있다 — 「공개된 분석 의견을 찾아본 결과」로 포괄해서 쓴다).
// 리포트 문장에 남은 영상 번호·재생 시각·채널 이름을 지우고 「영상」을 「분석 의견」으로 바꾼다. 남은 흔적은 --lint가 잡는다
// 채널 이름은 파일 이름 그대로(「돈다방(Money-Cafe)」)와 괄호 앞 이름(「돈다방」) 둘 다 리포트에 나온다
const chNames = (v) => [...new Set([v.channel, (v.channel || '').split(/[(\[]/)[0].trim()].filter((c) => c && c.length > 1))].sort((a, b) => b.length - a.length);
export const scrub = (t, videos = []) => {
  let s = String(t || '').replace(/\s*\((?=[^()]*(?:t=\d|s_\d|\b[A-Za-z0-9_-]{11}\b))[^()]*\)/g, '');
  for (const v of videos) { // 영상 번호는 앞 네 글자만 적힌 곳도 있다. 조사가 바로 붙은 번호(「…에도 나온다」)는 「다른 분석 의견」으로 바꾸고 조사를 맞춘다
    const id = `${v.id.slice(0, 4).replace(/-/g, '\\-')}[A-Za-z0-9_-]*`;
    const at = '(?:\\s*\\([^()]*초\\))?'; // 번호 뒤에 붙은 재생 시점 「(539초)」
    s = s.replace(new RegExp(`(?:영상\\s*)?${id}${at}(는|가|를|와|에도|도|의|에서|에)`, 'g'), (_, j) => `다른 분석 의견${{ 는: '은', 가: '이', 를: '을', 와: '과' }[j] || j}`).replace(new RegExp(`${id}${at},?\\s*`, 'g'), '');
    for (const c of chNames(v)) s = s.split(c).join('다른 분석 의견');
  }
  // 채널 이름 자리: 따옴표·재생 시점을 걷고 조사를 맞춘다. 「A와 B도」처럼 둘이 이어지면 「다른 분석 의견들도」
  s = s.replace(/\s*\(\d+(?:~\d+)?초[^()]*\)/g, '').replace(/'다른 분석 의견'/g, '다른 분석 의견')
    .replace(/다른 분석 의견(?:와|과) 다른 분석 의견(이|가|도|은|는)?/g, (_, j) => `다른 분석 의견들${{ 가: '이', 는: '은' }[j] || j || ''}`)
    .replace(/다른 분석 의견(는|가|를|와)(?![가-힣])/g, (_, j) => `다른 분석 의견${{ 는: '은', 가: '이', 를: '을', 와: '과' }[j]}`);
  return s.replace(/출연자의? 의견/g, '개인 의견').replace(/출연자/g, '의견을 낸 쪽').replace(/로 들리는/g, '로 적힌').replace(/자막 오인식/g, '잘못 적은 이름').replace(/자막/g, '표기').replace(/영상/g, '분석 의견').replace(/가장 확실하다/g, '가장 정확하다').replace(/확실/g, '분명').replace(/같은 채널의 /g, '같은 쪽의 ').replace(/채널/g, '출처').replace(/시세차익/g, '차익').replace(/우리 아이가 배정/g, '실제로 배정').replace(/우리가 보는 공고/g, '이 공고').replace(/오를 수/g, '인상될 수').replace(/\bnotice(?:_[0-9a-f]+)?/g, '공고문').replace(/공고문·공고문/g, '공고문') // 리포트의 내부 파일 이름(notice_849f1ea1 = 공고문 원문).replace(/\s{2,}/g, ' ').trim();
};
// 분석 의견 대조표: 다른 것·공식 자료로 확인 못 한 것을 먼저. 공고문과 맞는 것은 keep(주장 글귀 일부)에 적은 것만 — 글 다른 절과 겹치는 당연한 내용은 뺀다(2026-10-30 사용자 지시)
const keptOk = (ch, keep) => ch.filter((c) => c.verdict === '맞음' && (!keep || keep.some((k) => c.claim.includes(k))));
function claimsHtml(checks, videos, keep) {
  const x = (t) => scrub(t, videos), off = claimRows(checks).filter((c) => c.verdict !== '맞음'), ok = keptOk(claimRows(checks), keep);
  const row = (c) => [esc(x(c.claim)), `<span>${chip(VERDICT[c.verdict] || '공식 자료 없음')}${c.note ? `<small>${esc(x(c.note))}</small>` : ''}</span>`, listCell(x(c.official))];
  const head = ['공개된 분석 의견', '확인 결과', '공고문·공식 자료'];
  return [
    '<h3>공고문과 맞춰 본 결과</h3>',
    `<p>사실에 가까운 내용과 그렇지 않은 내용을 구분하려고, 분석 의견 가운데 확인할 수 있는 주장 ${off.length + ok.length}개를 입주자모집공고문과 공식 자료에 맞춰 봤습니다. 공고문과 다르거나 공식 자료로 확인되지 않은 것을 먼저 놓았고, 공고문과 맞는 내용 중 이 글의 다른 부분에 이미 적은 것은 뺐습니다.</p>`,
    `<div class="az-claims">${table(head, [...off, ...ok].map(row))}</div>`,
    src('「공식 자료 없음」은 틀렸다는 뜻이 아니라 공고문·공식 자료로 확인되지 않았다는 뜻입니다. 앞으로의 가격 전망은 확인할 수 있는 사실이 아니어서 이 표에 싣지 않았습니다. 어느 한 의견을 평가하려는 표가 아니라, 청약 전에 사실을 가려 보려는 정리입니다.'),
  ];
}

// 타임라인 그림: zip/timeline.mjs 틀로 찍어 data/deep/img/<키>-<종류>.png. local이면 미리보기용 상대 경로, 아니면 미디어로 올린 주소
async function figures(key, blocks, local) {
  const { scheduleHtml, moneyHtml, barsHtml, trendHtml, shoot } = await import('./timeline.mjs'), out = {};
  const HTML = { money: moneyHtml, schedule: scheduleHtml, bars: barsHtml, trend: trendHtml };
  await mkdir(join(ROOT, 'data/deep/img'), { recursive: true });
  for (const b of blocks.filter((x) => x.timeline)) {
    const t = b.timeline, name = `${key}-${t.kind}.png`, file = join(ROOT, 'data/deep/img', name);
    if (t.kind === 'trend' && t.market) t.points = await trendPoints(t.market);
    await shoot(HTML[t.kind](t), file);
    if (local) out[t.kind] = `img/${name}`;
    else { const { uploadMedia, wp } = await import('./wp.mjs'), id = await uploadMedia(file, `deep-${name}`, t.title); out[t.kind] = (await wp(`media/${id}`)).source_url; }
  }
  return out;
}
// 지역 시세 흐름 그림의 점: data/market/<코드>.json 분기(덜 찬 분기 빼고), 고점·최근 분기 표시
async function trendPoints(lawd) {
  const m = JSON.parse(await readFile(join(ROOT, 'data/market', `${lawd}.json`), 'utf8'));
  return m.quarters.filter((q) => !q.partial).map((q) => ({ q: q.q, v: q.perPy, mark: q.q === m.last.q ? `${q.q.slice(2, 4)}년 ${q.q.at(-1)}분기` : q.q === m.peak.q ? `${q.q.slice(2, 4)}년 ${q.q.at(-1)}분기 고점` : '' }));
}
const altOf = (t) => (t.kind === 'bars' ? `${t.title}. ${t.rows.map((r) => `${r.label} ${r.value}${t.unit || ''}`).join(', ')}.`
  : t.kind === 'trend' ? `${t.title}. ${t.points.filter((p) => p.mark).map((p) => `${p.mark} ${p.v}${t.unit || ''}`).join(', ')}.`
  : t.kind === 'money'
  ?`${t.title}. ${t.cash.map((c) => `${c.date} ${c.label} ${won(c.amount)}`).join(', ')}. ${t.loan ? t.loan.label + '. ' : ''}${t.interest ? t.interest.label + '. ' : ''}${t.total.label} ${t.total.value}.`
  : `${t.title}. ${t.items.map((x) => `${x.date} ${x.label}`).join(', ')}.`);
// 노선 이름에 노선 색 표시(2026-10-30 사용자 요청). 색은 수도권 전철 노선도 색. 새 노선이 글에 나오면 여기에 더한다
const LINES = { 'GTX-A': '#9a6292', 경의중앙선: '#77c4a3', 수인분당선: '#f5a200', 신분당선: '#d4003b', 서해선: '#8fc31f', 인천1호선: '#7ca8d5', 인천2호선: '#ed8b00', '1호선': '#0052a4', '2호선': '#00a84d', '3호선': '#ef7c1c', '4호선': '#00a5de', '5호선': '#996cac', '6호선': '#cd7c2f', '7호선': '#747f00', '8호선': '#e6186c', '9호선': '#bdb092' };
const LINE_RE = new RegExp(`(?<![0-9가-힣A-Za-z-])(${Object.keys(LINES).sort((a, b) => b.length - a.length).join('|')})`, 'g');
const line = (h) => h.replace(LINE_RE, (m) => `<span class="az-line" style="--c:${LINES[m]}">${m}</span>`); // h: 이미 이스케이프한 글자
// 키워드 배경색(2026-10-30 사용자 요청: 줄글은 키워드로 훑어 읽으니 위험·주의·핵심·유리를 색으로). 글 자료에 [[r:글귀]] 식으로 적는다 — 한 항목에 한두 곳, 짧은 글귀만
// 주로 빨강·노랑·초록, 파랑은 글 전체에서 손꼽을 핵심(분양가·필요한 돈 같은 것)에만 드물게. 굵게 하지 않는다(사용자 지시)
const HL = { r: ['위험', '손해·자격 상실·돈이 크게 더 들 수 있는 것'], y: ['주의', '생활 불편·바뀔 수 있는 것·직접 확인할 것'], g: ['유리', '청약자에게 좋은 점'], b: ['핵심', '이 글에서 가장 중요한 숫자'] };
const HL_RE = /\[\[([rybg]):(.+?)\]\]/g;
// 글 주소(2026-11-16): 자료의 slug(한글 워드프레스 주소)는 워드프레스가 주는 공개 글 링크처럼 소문자 퍼센트 인코딩으로
export const siteUrl = (slug) => `https://auleezip.com/${encodeURIComponent(slug).replace(/%[0-9A-F]{2}/g, (m) => m.toLowerCase())}/`;
export const deepUrl = (d, key) => (d?.slug ? siteUrl(d.slug) : d?.link || siteUrl(`deep-${key}`));
// 문장 속 다른 심층 분석 글 링크(2026-11-16 사용자): [[l:보이는 글자|키]] → 대상 글 주소. 주소는 render가 대상 자료에서 미리 읽어 LINK_URLS에 둔다(대상 주소가 바뀌면 다시 렌더할 때 따라간다)
export const LINK_RE = /\[\[l:([^\[\]|]+)\|([\w-]+)\]\]/g;
let LINK_URLS = {};
const hl = (h) => h.replace(LINK_RE, (_, t, k) => (LINK_URLS[k] ? `<a href="${esc(LINK_URLS[k])}">${t}</a>` : t)).replace(HL_RE, (_, c, t) => `<mark class="az-hl ${c}">${t}</mark>`);
const unhl = (t) => String(t).replace(LINK_RE, '$1').replace(HL_RE, '$2');
// 「2억 1,262만 5,000원」 → 21262.5(만원)
const manwon = (s) => { const m = String(s).replace(/,/g, '').match(/(?:(\d+)억)?\s*(?:(\d+)만)?\s*(?:(\d+)원)?/); return (+m[1] || 0) * 1e4 + (+m[2] || 0) + (+m[3] || 0) / 1e4; };
const tx = (t) => hl(line(esc(t)));
const lead = (h) => h.replace(/^([^:<]{1,16}):\s/, '<b>$1</b>: '); // 목록 앞머리 「지역 우선:」은 굵게
const legend = () => `<p class="az-hl-legend">${Object.entries(HL).map(([c, [n, d]]) => `<span><mark class="az-hl ${c}">${n}</mark> ${d}</span>`).join('')}</p>`;
// 입지 표: [구분, 내용, 상태] 줄을 구분별 묶음으로(좁은 구분 칸이 세로 글씨가 되지 않게). 상태 앞머리 「확정·계획·공고문」은 색 표시
const STATE = { 확정: 'ok', 계획: 'plan', 공고문: 'na' };
const SIG = { 유리: 'good', 좋음: 'good', 보통: 'mid', 중립: 'mid', 주의: 'warn', 불리: 'warn' }; // 시장 신호표 판정 색
const planHtml = (rows) => {
  const groups = [];
  for (const [g, ...r] of rows) { if (groups.at(-1)?.[0] !== g) groups.push([g, []]); groups.at(-1)[1].push(r); }
  const st = (t) => { const m = t.match(/^(확정|계획|공고문)\s*[·:]\s*/); return m ? `<span class="az-chip ${STATE[m[1]]}">${m[1]}</span> ${esc(t.slice(m[0].length))}` : esc(t); };
  return `<div class="az-plan">${groups.map(([g, r]) => `<section><p class="az-plan-h">${esc(g)}</p><ul>${r.map(([w, s]) => `<li><p class="w">${tx(w)}</p><p class="s">${st(s)}</p></li>`).join('')}</ul></section>`).join('')}</div>`;
};
// 기본 정보 그리드: 칸마다 이름, 3단지·4단지처럼 나란히 놓을 값. 두 값이 같으면 한 칸으로 합친다(「3단지·4단지 공통」 표시 — 한 칸인지 두 칸인지 헷갈리지 않게, 2026-10-30 사용자 지적)
const gridHtml = ({ cols, rows }) => `<div class="az-grid" style="--n:${cols.length}"><div class="az-grid-r az-grid-h"><span></span>${cols.map((c) => `<span>${esc(c)}</span>`).join('')}</div>${rows.map(([k, ...v]) => `<div class="az-grid-r"><span class="k">${esc(k)}</span>${v.every((x) => x === v[0]) ? `<span class="all"><em class="az-both">${esc(cols.join('·'))} 공통</em>${tx(v[0])}</span>` : v.map((x) => `<span>${tx(x)}</span>`).join('')}</div>`).join('')}</div>`;

// 운영 원칙 2(2026-11-10): 글마다 공식 원문 링크와 공고 기준일. 공고일은 일정 수집본에서 지워질 수 있어 글 자료에 남긴다(--publish)
const OFFICIAL = /applyhome\.co\.kr|lh\.or\.kr|i-sh\.co\.kr|\.go\.kr/;
const officialOf = (d) => (d.sources || []).find(([, u]) => OFFICIAL.test(u))?.[1];
async function noticeDateOf(key, d) {
  if (d.noticeDate) return d.noticeDate;
  const nos = Object.values(await folders()).find((n) => n.includes(key)) || [key], { items } = await loadData();
  return nos.map((n) => items.find((it) => noOf(it) === n)?.noticeDate).find(Boolean);
}

export async function render(key, { local = false } = {}) {
  const d = await loadDeep(key), folder = await folderOf(key);
  if (!d) throw new Error(`data/zip_deep/${key}.json 없음`);
  LINK_URLS = {}; // 문장 속 링크 대상 주소(없는 대상은 글자만 남고 --lint가 잡는다)
  for (const [, , k] of JSON.stringify(d.blocks).matchAll(LINK_RE)) { const t = await loadDeep(k); if (t) LINK_URLS[k] = deepUrl(t, k); }
  const { summary, videos } = await analyzerData(folder), figs = await figures(key, d.blocks, local), views = JSON.parse(await readFile(join(ROOT, 'data/zip_views.json'), 'utf8').catch(() => '{}'));
  // PC 오른쪽 안내 칸(2026-10-30 사용자: PC에서는 PC답게 널널하게): 목차·핵심 숫자·함께 볼 글. 휴대폰에서는 숨긴다(site.css .az-deep-post)
  // 2026-11-10 사용자 요청: 썸네일과 같은 조망도를 첫 소제목(「어떤 단지인가」) 바로 밑에. 본문에 이미 있던 같은 그림은 그 자리로 옮긴다
  if (views[key]?.file) { const own = d.blocks.find((x) => x.view === key) || { view: key, alt: `${String(folder || '').replace(/\s*\(.*\)$/, '')} ${views[key].label || '조감도'}`.trim() }, at = d.blocks.findIndex((x) => x.h) + 1; d.blocks = d.blocks.filter((x) => x !== own); d.blocks.splice(at, 0, own); }
  // 청약 결과 절은 맨 위(접수가 끝난 뒤 들어오는 사람이 찾는 것이 결과라서). 조망도 자리를 정한 뒤에 넣는다
  // 2026-11-17 주인 결정: 새 글(resultsLinkOf)은 결과 절 대신 「청약 결과 모음」으로 가는 한 줄을 글 맨 위 출처 줄 밑에 둔다. 이미 공개된 글은 예전처럼 결과 절
  const toResults = resultsLinkOf(d) ? src(`청약 결과(경쟁률)는 접수가 끝난 뒤 <a href="${esc(`${RESULTS_URL}#r-${key}`)}">청약 결과 모음</a>에서 볼 수 있습니다.`) : '';
  if (!toResults) { const nos = (await folders())[folder] || [key], { items } = await loadData(); d.blocks.unshift(...resultBlocks(nos, await loadResults(), winOf(nos, items))); }
  const heads = [...d.blocks.filter((b) => b.h).map((b) => b.h), '이 글의 자료'];
  let hn = 0;
  const more = d.blocks.find((b) => b.links && b.links.some(([, u]) => u.includes('/apt-')))?.links || [];
  const rail = `<aside class="az-drail" aria-label="이 글 안내"><div><p class="az-drail-h">목차</p><ol>${heads.map((t, i) => `<li><a href="#s${i + 1}">${esc(t)}</a></li>`).join('')}</ol>${d.card?.length ? `<p class="az-drail-h">핵심 숫자</p><ul>${d.card.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}${more.length ? `<p class="az-drail-h">함께 보기</p><ul class="az-drail-links">${more.map(([t, u]) => `<li><a href="${esc(u)}">${esc(t)}</a></li>`).join('')}</ul>` : ''}</div></aside>`;
  const block = (b) => {
    if (b.h) return `<h2 id="s${++hn}">${esc(b.h)}</h2>`;
    if (b.h3) return `<h3>${esc(b.h3)}</h3>`;
    if (b.p) return `<p>${tx(b.p)}</p>`;
    if (b.ul) return `<ul>${b.ul.map((t) => `<li>${lead(tx(t))}</li>`).join('')}</ul>`;
    if (b.key) return keyBox(b.key.map(tx), b.title || '한눈에 보기');
    if (b.table) return table(b.table.head, b.table.rows.map((r) => r.map(cv)), { stack: !b.table.compact });
    if (b.grid) return gridHtml(b.grid);
    if (b.plan) return planHtml(b.plan);
    if (b.timeline) return `<figure class="az-fig"><img src="${esc(figs[b.timeline.kind])}" alt="${esc(altOf(b.timeline))}" width="720" loading="lazy">${b.timeline.caption ? `<figcaption>${esc(b.timeline.caption)}</figcaption>` : ''}</figure>`;
    // 공식 조감도·투시도(zip/views.mjs로 받아 둔 것) — 출처를 그림 밑에 단다
    if (b.view) { const v = views[b.view], href = v?.page || v?.homepage, site = esc(v?.site || '분양 홈페이지'); return !v?.file || (!local && !v.url) ? '' : `<figure class="az-fig"><img src="${esc(local ? `../zip_views/${b.view}.jpg` : v.url)}" alt="${esc(b.alt || v.label || '조감도')}" width="800" loading="lazy"><figcaption>${esc(v.label || '조감도')} · ${href ? `<a href="${esc(href)}" rel="nofollow noopener">${site}</a>` : site}${b.caption ? ` · ${esc(b.caption)}` : ''}</figcaption></figure>`; }
    if (b.note) return note(tx(b.note));
    if (b.src) return src(tx(b.src));
    // 2026-11-02 사용자 지시(가독성: 절마다 절제된 강조 한 곳, 실거주와 미래를 나눠 보기, 지금 시장 신호): take 절의 한 줄 결론, two 두 칸 비교, signals 시장 신호표, who 독자 유형별 판단
    if (b.take) return `<p class="az-take">${tx(b.take)}</p>`;
    if (b.two) return `<div class="az-two">${b.two.map((c) => `<section><p class="az-two-h">${esc(c.t)}</p><ul>${c.items.map((t) => `<li>${lead(tx(t))}</li>`).join('')}</ul></section>`).join('')}</div>`;
    if (b.signals) return `<div class="az-sig">${b.signals.rows.map(([k, v, s, why]) => `<div class="az-sig-r"><span class="k">${esc(k)}</span><span class="v">${tx(v)}</span><span class="az-sig-s ${SIG[s] || 'mid'}">${esc(s)}</span><span class="w">${tx(why)}</span></div>`).join('')}</div>${b.signals.src ? src(tx(b.signals.src)) : ''}`;
    if (b.who) return `<dl class="az-who">${b.who.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${tx(v)}</dd></div>`).join('')}</dl>`;
    if (b.links) return `<ul class="az-links">${b.links.map(([t, u]) => `<li><a href="${esc(u)}">${esc(t)}</a></li>`).join('')}</ul>`;
    if (b.claims) return claimsHtml(summary?.claim_checks, videos, b.claims.keep).join('\n');
    throw new Error(`모르는 블록 ${JSON.stringify(b).slice(0, 60)}`);
  };
  const html = [
    src(`공고문과 공식 자료를 기준으로 우리의 집이 다시 검토한 글입니다. 공고 기준일 ${((await noticeDateOf(key, d)) || '').replaceAll('-', '.')} · <a href="${esc(officialOf(d) || '')}" rel="nofollow noopener">공고 원문</a> · <a href="#s${heads.length}">자료와 작성 기준 보기</a>`),
    toResults, // 새 글만(없으면 빈 글자 — 아래 filter가 빼서 예전 글 HTML은 한 글자도 안 바뀐다)
    /\[\[[rybg]:/.test(JSON.stringify(d.blocks)) ? legend() : '', // 색 표시가 있을 때만(문장 속 링크 [[l:]]만 있으면 안 붙인다)
    ...d.blocks.map(block),
    `<h2 id="s${heads.length}">이 글의 자료</h2>`,
    '<p>이 글은 입주자모집공고문과 청약홈·LH·교육청 같은 공식 자료를 기반으로, 온라인에 공개된 여러 분석 의견을 확인해보고 우리의 집(auleezip.com)에서 타당성을 객관적으로 재검토하고 심층분석하여 작성한 결과입니다.</p>',
    '<p>외부 분석 내용을 참고한 이유로는 해당 물건에 대한 시야를 다각도로 넓히기 위해 참고했으며, 모든 숫자와 조건은 공고문을 기준으로 팩트만 남겨 재구성시켜 작성했습니다.</p>',
    `<ul class="az-links">${(d.sources || []).map(([t, u]) => `<li><a href="${esc(u)}" rel="nofollow noopener">${esc(t)}</a></li>`).join('')}</ul>`,
    src('이 글은 청약 판단을 돕는 정보이고 청약이나 투자를 권하지 않습니다. 자격·분양가·일정은 청약 전에 청약홈 입주자모집공고 원문으로 다시 확인하시기 바랍니다.'),
  ].filter(Boolean).join('\n');
  return { slug: `deep-${key}`, title: d.title, html: wrap(keepUnits(html.replace(/\*\*([^*<>]+?)\*\*/g, '<b>$1</b>')) + rail).replace('<div class="az">', '<div class="az az-deep-post">'), excerpt: d.excerpt, categories: [CAT_DEEP], tags: d.tags || [], ...(d.slug ? { wpSlug: d.slug } : {}) }; // slug = 안쪽 이름(저장 표시·장부), wpSlug = 워드프레스 주소(자료의 slug, 2026-11-16)
}

// 화면에 남은 표시 찾기(2026-10-30 사용자 지시: 「**개교시기 미정**」처럼 굵게 하려다 실패한 흔적을 작성·게시 뒤 항상 검수). 태그를 걷어낸 글자에서 찾는다
// 작업 파일 경로(2026-11-12 SEO 점검: 출처 줄에 docs/policy/loans.md가 보였음). 주소 안의 /data/ 같은 것은 앞 글자가 / . 영문이라 뺀다
export const PATH_RE = /(?<![\w./-])(?:docs|data|zip|refs)\/[\w./-]*|\b[\w-]+\.(?:md|json)\b|\b[A-Z]:\\/g;
export function leftovers(html) {
  const t = String(html).replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
    .replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const pats = [[/\*\*|__/g, '굵게 표시(** __)가 그대로 보임'], [/\[\[|\]\]/g, '색 표시([[ ]])가 그대로 보임'], [/&#?[A-Za-z0-9]+;/g, '문자 코드(&#…;)가 그대로 보임'], [/(^|\s)#{1,6}\s/g, '제목 표시(#)가 그대로 보임'], [/\\n/g, '줄바꿈 \\n이 글자로 보임'], [/\b(undefined|NaN|null)\b|\[object /g, '빈 값(undefined·NaN·null)'], [/\(\d+초\)|\bnotice\b|장면 s_\d/g, '리포트 안쪽 표시(재생 시점·notice·장면 번호)가 남음'], [PATH_RE, '작업 파일 경로가 보임']];
  return pats.flatMap(([re, m]) => [...t.matchAll(re)].slice(0, 3).map((x) => `${m}: 「${t.slice(Math.max(0, x.index - 18), x.index + 22).replace(/\s+/g, ' ').trim()}」`));
}

// 게시 뒤 검수: 실제 페이지를 받아 본문 칸(entry-content~꼬리 줄)에 남은 표시가 없는지. 머리의 CSS에도 클래스 이름이 있어 실제 본문 칸부터 자른다
export async function verifyLive(link) {
  const r = await fetch(`${link}?check=${Date.now()}`, { headers: { 'User-Agent': 'Mozilla/5.0' } }).catch(() => null), page = r?.ok ? await r.text() : '';
  const i = page.indexOf('<div class="entry-content'), j = page.indexOf('class="wp-block-group az-footer'), body = i > 0 ? page.slice(i, j > i ? j : undefined) : '', live = body ? leftovers(body) : null;
  console.log(!live ? `게시 뒤 검수 못 함: 페이지 응답 ${r?.status ?? '없음'} — 브라우저로 직접 확인` : live.length ? `게시 뒤 검수 실패 ${link}\n${live.join('\n')}` : `✓ 게시 뒤 검수 통과(남은 표시 없음) ${link}`);
  if (!live || live.length) process.exitCode = 1;
  return live;
}

// 점검: 글 숫자가 리포트·공고 자료에 있는지(지어낸 숫자 막기), 금지 표현, 가족 정보, 해요체(워드프레스는 합쇼체)
// 심층 분석 글 제목(2026-11-11 사용자 결정, 새 글부터): 단지명 → 유형 → 핵심 숫자. 구글 결과가 30자 안팎에서 잘리므로 앞 30자에 단지명과 유형을 넣는다. 이미 올라간 글은 보지 않는다
export function titleIssues(title, folder) {
  const out = [], words = String(folder || '').replace(/\s*\(.*\)$/, '').split(/\s+/).filter((w) => w && !/(블록|BL)$/i.test(w)), head = title.slice(0, 30);
  if (words.length && !(words.some((w) => title.startsWith(w)) && head.includes(words.at(-1)))) out.push(`제목을 단지명으로 시작하고 앞 30자 안에 단지명 전체를 넣는다(${words.join(' ')}): 「${title}」`);
  if (!/분양|무순위|임의공급|청년안심주택|행복주택|신혼희망타운/.test(head)) out.push(`제목 앞 30자 안에 유형(분양·무순위·청년안심주택 등)을 넣는다: 「${title}」`);
  if (title.length > 48) out.push(`제목이 ${title.length}자: 40자 안팎으로(48자까지)`);
  if (title.includes('우리의 집')) out.push('제목에 사이트 이름을 넣지 않는다(끝에 자동으로 붙음)');
  // 무순위 글은 「무순위 청약(줍줍)」(2026-11-13 사용자 결정, 새 글부터). 임의공급도 폴더가 (무순위)라 제목에 임의공급이 있으면 뺀다
  if (/\(무순위\)$/.test(folder || '') && !title.includes('임의공급') && !title.includes('줍줍')) out.push(`무순위 글 제목에 「무순위 청약(줍줍)」처럼 줍줍을 함께 쓴다: 「${title}」`);
  return out;
}

// 워드프레스 주소(자료의 slug, 2026-11-16 사용자: 새 글과 대표 글은 한글 키워드 주소). others: 다른 글들의 slug
export function slugIssues(slug, others = []) {
  const out = [], s = String(slug);
  if (!/^[가-힣a-z0-9]+(?:-[가-힣a-z0-9]+)*$/.test(s)) out.push(`slug 꼴: 한글·영문 소문자·숫자 낱말을 -로 잇는다(공백·밑줄·대문자·특수문자, 앞뒤 - 없이): 「${s}」`);
  if (encodeURIComponent(s).length > 190) out.push(`slug가 김(인코딩 ${encodeURIComponent(s).length}바이트, 190 이하 — 한글 한 글자 9바이트): 「${s}」`);
  if (/낮다|높다|%|심층|분석/.test(s)) out.push(`slug에 가격 판정(낮다·높다·%)이나 「심층」「분석」을 넣지 않는다: 「${s}」`);
  if (/\d{6,}/.test(s)) out.push(`slug에 공고번호 같은 6자리 이상 숫자를 넣지 않는다: 「${s}」`);
  if (others.includes(s)) out.push(`slug가 다른 글과 겹침: 「${s}」`);
  return out;
}
// 문장 속 링크 [[l:보이는 글자|키]] 점검. targets: { 키: 글 자료 }, wst: data/zip_wp_state.json, stages: data/zip_stage.json
export function linkIssues(texts, key, targets, wst, stages) {
  const out = [], links = texts.flatMap((t) => [...String(t ?? '').matchAll(LINK_RE)]);
  if (links.length > 4) out.push(`문장 속 링크가 ${links.length}개(한 글 2~3개, 4개까지)`);
  for (const [, label, k] of links) {
    const n = unhl(label).length;
    if (!targets[k]) out.push(`링크 대상 글 없음(data/zip_deep/${k}.json): 「${label}」`);
    else if (k === key) out.push(`링크가 자기 글을 가리킴: 「${label}」`);
    else if (wst[`post:deep-${k}`]?.status !== 'publish') out.push(`링크 대상이 공개된 글이 아님(deep-${k}): 「${label}」`);
    else if (stages[`deep-${k}`]?.stage === 'ended') out.push(`링크 대상이 일정이 끝난 글([종료] deep-${k}): 「${label}」`);
    if (n < 2 || n > 30) out.push(`링크 글자 ${n}자(2~30자): 「${label}」`);
    if (/여기|클릭|바로가기/.test(label)) out.push(`링크 글자에 「여기·클릭·바로가기」를 쓰지 않는다(무엇이 있는 글인지): 「${label}」`);
  }
  return out;
}

export async function check(key) {
  const d = await loadDeep(key), folder = await folderOf(key), issues = [];
  // 운영 원칙 1·2(2026-11-10): 「원문 공고 대비 이 글이 추가한 정보」가 없으면 발행 유보. 공식 원문 링크·공고 기준일 필수. 이미 공개된 글은 added 없이 비교 자료만 본다
  if (!d.blocks.some((b) => (b.timeline && ['bars', 'trend'].includes(b.timeline.kind)) || b.signals) && !(d.market || []).length) issues.push('원문 대비 추가 정보 없음(실거래·시장 비교 없음) — 발행 유보');
  if (!officialOf(d)) issues.push('공식 원문 링크 없음(sources에 청약홈·LH·SH·공공기관 주소)');
  if (!(await noticeDateOf(key, d))) issues.push('공고 기준일 없음(noticeDate)');
  // 워드프레스 주소(2026-11-16): 아직 워드프레스에 없는 새 글은 slug 필수, 이미 올라간 글은 선택. 있으면 꼴·길이·겹침을 본다
  const all = await allDeep();
  if (d.slug != null) issues.push(...slugIssues(d.slug, all.filter((x) => x.key !== key).map((x) => x.slug).filter(Boolean)));
  else if (!d.link) issues.push('slug 없음: 새 글은 워드프레스 주소를 한글 키워드로(단지명 + 공급 유형, 예: 더샵-트리센트-분양 — docs/deep-writing-guide.md)');
  if (!d.link) {
    issues.push(...titleIssues(d.title, folder));
    // 2026-11-15 새 공고 시세 비교 글 멈춤(wp.mjs APT_NEW_HOLD): 공개된 적 없는 apt 글로 링크하지 않는다(올린 기록 data/zip_wp_state.json)
    const { heldNew } = await import('./wp.mjs'), wst = JSON.parse(await readFile(join(ROOT, 'data/zip_wp_state.json'), 'utf8').catch(() => '{}'));
    for (const [t, u] of d.blocks.flatMap((b) => b.links || [])) { const s = String(u).match(/auleezip\.com\/(apt-\d+)/)?.[1]; if (s && heldNew(s, wst[`post:${s}`]?.status)) issues.push(`없는 시세 비교 글로 링크(새 공고는 시세 비교 글을 따로 올리지 않음 — links에서 뺀다): 「${t}」 ${u}`); }
    const plain = (t) => t.replace(/(\d),(?=\d{3})/g, '$1');
    const notice = plain((await Promise.all(((await folders())[folder] || [key]).map((n) => readFile(join(ROOT, 'data/notice_text', `${n}.json`), 'utf8').catch(() => '')))).join('\n'));
    if (!d.added?.length) issues.push('added 없음: 원문 공고에 없는데 이 글이 더한 정보를 적는다 — 답이 없으면 발행 유보');
    else if (notice && !d.added.some((t) => (plain(t).match(/\d{2,}(?:\.\d+)?/g) || []).some((m) => !notice.includes(m)))) issues.push('added가 공고문 숫자를 옮긴 것뿐: 공고문에 없는 비교·계산 숫자를 근거로 적는다 — 답이 없으면 발행 유보');
  }
  const { summary, videos } = await analyzerData(folder);
  const tl = (t) => (!t ? [] : [t.title, t.sub, t.caption, t.note, ...(t.items || []).flatMap((x) => [x.date, x.label, x.sub]), ...(t.cash || []).flatMap((c) => [c.date, c.label, won(c.amount)]), t.loan?.label, ...(t.loan?.dates || []), t.loan && won(t.loan.amount), t.interest?.label, t.total?.label, t.total?.value, ...(t.rows || []).flatMap((x) => [x.label, x.sub, String(x.value)])]);
  const texts = d.blocks.flatMap((b) => [b.h, b.h3, b.p, b.note, b.src, ...(b.ul || []), ...(b.key || []), ...(b.table ? [...b.table.head, ...b.table.rows.flat()] : []), ...(b.grid ? [...b.grid.cols, ...b.grid.rows.flat()] : []), ...(b.plan || []).flat(), ...tl(b.timeline), b.take, ...(b.two || []).flatMap((c) => [c.t, ...c.items]), ...(b.signals?.rows || []).flat(), b.signals?.src, ...(b.who || []).flat()]).filter(Boolean).concat([d.title, d.excerpt, ...(d.card || [])]);
  for (const t of texts) if (/\[\[|\]\]/.test(unhl(t))) issues.push(`색 표시 문법 틀림([[r:글귀]]·y·b·g, 링크는 [[l:보이는 글자|키]]만): 「${t.slice(0, 50)}」`);
  // 문장 속 링크(2026-11-16): 대상이 있고 공개됐고(저장 표시 상태) 자기 글·[종료] 글이 아닌지, 개수·글자
  { const wst = JSON.parse(await readFile(join(ROOT, 'data/zip_wp_state.json'), 'utf8').catch(() => '{}')), stages = await (await import('./stage.mjs')).loadStages();
    issues.push(...linkIssues(texts, key, Object.fromEntries(all.map((x) => [x.key, x])), wst, stages)); }
  for (const b of d.blocks) for (const t of [b.h, b.h3]) if (t && /\[\[/.test(t)) issues.push(`소제목에는 색 표시·링크를 쓰지 않는다: 「${t.slice(0, 50)}」`);
  // v2 글(docs/deep-writing-guide.md): 소제목마다 바로 아래 한 줄 결론(take), 문단은 짧게
  if (d.v === 2) d.blocks.forEach((b, i) => {
    if (b.h && !d.blocks[i + 1]?.take) issues.push(`소제목 아래 한 줄 결론(take) 없음: 「${b.h}」`);
    if (b.p && unhl(b.p).length > 230) issues.push(`문단이 김(${unhl(b.p).length}자, 230자 이하로 나누기): 「${b.p.slice(0, 40)}」`);
  });
  for (const t of [d.title, d.excerpt, ...(d.card || [])]) if (/\[\[[rybgl]:/.test(t ?? '')) issues.push(`제목·요약·카드에는 색 표시·링크를 쓰지 않는다: 「${t.slice(0, 50)}」`);
  texts.splice(0, texts.length, ...texts.map(unhl));
  const auto = d.blocks.some((b) => b.claims) ? claimRows(summary?.claim_checks).flatMap((c) => [c.claim, c.note, c.official]).filter(Boolean).map((t) => scrub(t, videos)) : []; // 대조표는 리포트 문장 그대로라 숫자 대조는 건너뛰고 표현만 본다
  // 리포트가 다시 만들어지면(분석기 재실행) 이미 쓴 글의 숫자가 새 리포트에서 빠질 수 있다 — --read가 남겨 둔 이전 리포트 글자(<키>.prev.txt)도 근거로 본다(2026-11-02)
  let corpus = [await readFile(join(BASE, folder, '종합리포트.html'), 'utf8'), await readFile(join(ROOT, 'data/deep', `${key}.prev.txt`), 'utf8').catch(() => ''), await readFile(join(BASE, folder, '_data/notice.json'), 'utf8').catch(() => ''),
    ...await Promise.all((await folders())[folder].map((n) => readFile(join(ROOT, 'data/zip_posts', `${n}.json`), 'utf8').catch(() => ''))),
    // 공고문 원문 글자(data/notice_text) — 그림으로만 열리는 LH 공고문은 읽은 대목을 옮겨 적어 둔다(2026-11-03)
    ...await Promise.all((await folders())[folder].map((n) => readFile(join(ROOT, 'data/notice_text', `${n}.json`), 'utf8').catch(() => ''))),
    // 지금 시장(zip/market.mjs)·금리·정책 정리(docs/policy)의 숫자도 근거로 인정한다(2026-11-02)
    ...await Promise.all((d.market || []).map((l) => readFile(join(ROOT, 'data/market', `${l}.json`), 'utf8').catch(() => ''))), await readFile(join(ROOT, 'data/rates.json'), 'utf8').catch(() => ''),
    ...await Promise.all((await readdir(join(ROOT, 'docs/policy')).catch(() => [])).map((x) => readFile(join(ROOT, 'docs/policy', x), 'utf8')))].join('\n').replace(/(\d),(?=\d{3})/g, '$1');
  // 이미 공개된 글은 실제 페이지에 있는 숫자도 근거로 본다 — 가격 비교 자료가 달마다 다시 만들어져 게시 때 맞던 숫자가 빠짐(2026-11-12). 이번 수정에서 새로 넣은 숫자만 자료와 대조. 계산은 바탕 숫자가 페이지에 안 보이므로 보이는 결과가 이미 페이지에 있으면 바탕 숫자를 묻지 않는다(셈은 그대로 검사). 못 받으면 예전처럼
  const live = !(d.link && d.status === 'publish') ? '' : await fetch(`${d.link}?lint=${Date.now()}`, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36' }, signal: AbortSignal.timeout(1e4) })
    .then((r) => (r.ok ? r.text() : '')).then((t) => t.replace(/<[^>]+>/g, ' ').replace(/(\d),(?=\d{3})/g, '$1')).catch(() => '');
  corpus += '\n' + live;
  for (const k of d.blocks.find((b) => b.claims)?.claims.keep || []) if (!keptOk(claimRows(summary?.claim_checks), [k]).length) issues.push(`대조표 keep 「${k}」 — 공고문과 맞는 주장 중에 없음(리포트가 새로 만들어졌으면 다시 고른다)`);
  // 공고문 금액으로 계산한 숫자(잔금 30% 등): calc [[보이는 금액, 만원 단위 식]] — 식의 바탕 숫자가 자료에 있고 계산이 맞으면 통과(2026-10-31)
  let calcOk = '';
  for (const [shown, expr] of d.calc || []) {
    const miss = (expr.match(/\d+(?:\.\d+)?/g) || []).filter((n) => +n >= 100 && !corpus.includes(n) && !(n >= 1e4 && corpus.includes(`${Math.floor(n / 1e4)}억 ${n % 1e4}만`))), v = Function(`return ${expr.replace(/[^\d.+\-*/() ]/g, '')}`)();
    if (miss.length && !(live && live.includes(shown.replace(/(\d),(?=\d{3})/g, '$1')))) issues.push(`계산 ${expr} — 바탕 숫자 ${miss.join('·')}가 자료에 없음`);
    else if (Math.abs(v - manwon(shown)) > 0.51) issues.push(`계산 ${expr} = ${v}만원인데 글에는 「${shown}」`);
    else calcOk += ` ${shown.replace(/(\d),(?=\d{3})/g, '$1')}`;
  }
  for (const t of [...texts, ...auto]) {
    if (!auto.includes(t)) for (const m of t.replace(/(\d),(?=\d{3})/g, '$1').match(/\d{2,}(?:\.\d+)?/g) || []) if (!corpus.includes(m) && !calcOk.includes(m)) issues.push(`숫자 ${m} — 리포트·공고 자료에 없음: 「${t.slice(0, 50)}」`);
    for (const w of BANNED) if (t.replace(/기관추천|수익공유(?:형)?/g, '').includes(w)) issues.push(`금지 표현 「${w}」: 「${t.slice(0, 50)}」`); // 공식 제도 이름(기관추천 특별공급, 신혼희망타운 수익공유형 모기지)은 금지 표현에서 뺀다
    if (FAMILY.test(t)) issues.push(`가족 정보: 「${t.slice(0, 50)}」`);
    if (t.match(PATH_RE)) issues.push(`작업 파일 경로(공식 출처 이름으로): 「${t.slice(0, 50)}」`);
    if (/유튜브|영상|채널|출연자|자막|구독|조회수/.test(t) || videos.some((v) => t.includes(v.id.slice(0, 4)) || chNames(v).some((c) => t.includes(c)))) issues.push(`매체 흔적(채널·영상을 밝히지 않는다): 「${t.slice(0, 50)}」`);
    if (/(해요|에요|예요|세요|어요|아요|네요|죠)[.!?]/.test(t)) issues.push(`해요체: 「${t.slice(0, 50)}」`);
  }
  return issues;
}

if (process.argv[1]?.endsWith('deep.mjs')) {
  const arg = (k) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : null);
  if (process.argv.includes('--self-check')) {
    const assert = (await import('node:assert/strict')).default;
    const t = reportText('<h2>종합 판단</h2><p>좋은 점</p><h2>우리 가족 청약 자격</h2><p>혼인 정보</p><h2>영상별 의견 비교</h2><p>우리 가족 기준 한 줄</p><p>영상 A</p><img src="data:image/png;base64,AAAA">');
    assert.ok(t.includes('좋은 점') && t.includes('영상 A') && !t.includes('혼인 정보') && !t.includes('우리 가족') && !t.includes('base64'));
    assert.deepEqual(['2억 1,262만 5,000원', '6,087만 5,000원', '4억 2,525만원', '9,684만원'].map(manwon), [21262.5, 6087.5, 42525, 9684]);
    const r = listItems('공고문 공급금액: 3단지 60형 4억9,570만~5억8,900만원, 84A 6억7,270만~7억9,800만원, 88형 6억9,000만~8억4,100만원 (3단지 9·10쪽)');
    assert.deepEqual([r.head, r.items.length, r.items[1], r.cite], ['공고문 공급금액', 3, '84A 6억7,270만~7억9,800만원', '(3단지 9·10쪽)']);
    assert.equal(listItems('공고문: 우선공급(3단지 135세대, 4단지 114세대) 대상자는 청약을 하지 않고, 서류만 제출한다').items.length, 1);
    const g = listItems('공고문에는 GTX 관련 서술이 없다. 웹 자료: 운정중앙~서울역 개통, 서울역~수서 2026년 개통 예정(삼성역 무정차 통과), 삼성역 포함 전 구간 2028년 예정');
    assert.deepEqual([g.lead, g.head, g.items.length], ['공고문에는 GTX 관련 서술이 없다.', '웹 자료', 3]);
    assert.equal(listItems('공고문: 3단지 주차 779대 / 472세대, 4단지 724대 / 472세대').items[0], '3단지 주차 779대 / 472세대');
    assert.equal(scrub('같은 주장이 NEwy2SruxEA(t=827)에도 나온다', [{ id: 'NEwy2SruxEA' }]), '같은 주장이 다른 분석 의견에도 나온다');
    assert.equal(scrub('iqwICfKxfTg(539초)는 같은 사실을 지적했다', [{ id: 'iqwICfKxfTg' }]), '다른 분석 의견은 같은 사실을 지적했다');
    assert.equal(scrub('무순위 공고문·notice 정리, notice_849f1ea1 38쪽'), '무순위 공고문 정리, 공고문 38쪽');
    assert.equal(scrub("'주변에 있다'와 '우리 아이가 배정된다'는 다르다. 우리가 보는 공고"), "'주변에 있다'와 '실제로 배정된다'는 다르다. 이 공고");
    assert.ok(FAMILY.test('아기와 낮 시간을 보낼 집이라면') && FAMILY.test('우리 아이 학교') && !FAMILY.test('아이와 함께 걷기 좋은'));
    assert.equal(scrub("'돈다방'은 오히려 낮게 본다", [{ id: 'ccccccccccc', channel: '돈다방(Money-Cafe)' }]), '다른 분석 의견은 오히려 낮게 본다');
    assert.equal(scrub("'가나TV'(325초)와 '다라'(293초)도 단서를 강조한다", [{ id: 'aaaaaaaaaaa', channel: '가나TV' }, { id: 'bbbbbbbbbbb', channel: '다라' }]), '다른 분석 의견들도 단서를 강조한다');
    assert.ok(leftovers('<p>(가칭)계양2초 **개교시기 미정**으로</p>').length > 0);
    assert.ok(leftovers('<p>a &amp;#34; b</p>').length > 0);
    assert.equal(leftovers('<p>개교 <b>시기 미정</b>, 21% 높음</p><style>a{b:c}</style>').length, 0);
    for (const bad of ['대책 정리(docs/policy/loans.md, 확인일)', '대책 등 docs/policy 정리', 'data/zip_deep/1.json 없음', 'zip/deep.mjs로', 'refs/a 참고', 'loans.md 기준', 'D:\\부동산 폴더']) assert.ok(leftovers(`<p>${bad}</p>`).some((x) => x.startsWith('작업 파일 경로')), bad);
    for (const ok of ['<a href="https://x.com/data/a.json">공고 원문</a> 주택형 84A', '<p>https://www.fsc.go.kr/data/x 금융위원회 보도자료(2025.6.27.)</p>', '<p>주택형·데이터 2026.10.23. 확인, 84A:59B</p>']) assert.equal(leftovers(ok).filter((x) => x.startsWith('작업 파일 경로')).length, 0, ok);
    assert.deepEqual(titleIssues('해링턴 플레이스 용산 리버뷰 청년안심주택, 소득·자산 안 보는 507세대 심층 분석', '효창공원앞역 해링턴 플레이스 용산 리버뷰 (임대)'), []);
    assert.deepEqual(titleIssues('중화역 라온프라이빗 센트로 분양, 59형 추첨 60% 심층 분석', '중화역 라온프라이빗 센트로'), []);
    assert.equal(titleIssues('7호선 중화역 바로 앞 서울 신축, 59형은 추첨 60%?! 거주의무 없는 중화역 라온프라이빗 센트로 심층 분석', '중화역 라온프라이빗 센트로').length, 3, '후킹이 앞이고 긴 제목');
    assert.equal(titleIssues('청계 노르웨이숲 무순위 청약(줍줍) 심층 분석 - 우리의 집', '청계 노르웨이숲 (무순위)').length, 1, '사이트 이름');
    assert.deepEqual(titleIssues('청계 노르웨이숲 무순위 청약(줍줍), 청약통장 없이 서울 중구 신축 심층 분석', '청계 노르웨이숲 (무순위)'), []);
    assert.equal(titleIssues('청계 노르웨이숲 무순위, 청약통장 없이 서울 중구 신축 심층 분석', '청계 노르웨이숲 (무순위)').length, 1, '무순위 글은 줍줍도');
    { // 청약 결과 절: 주택형별 거주지역 합계, 미달 표시, 무순위는 가점 없음
      const r = (ty, sec, req, sup, rank = 1) => ({ HOUSE_TY: ty, RESIDE_SENM: sec, REQ_CNT: String(req), SUPLY_HSHLDCO: sup, SUBSCRPT_RANK_CODE: rank });
      const b = resultBlocks(['1'], { 1: { at: '2026-11-11', apt: [r('084.7637A', '해당지역', 610, 10), r('084.7637A', '기타지역', 682, 10), r('059.9000B', '해당지역', 3, 5)], score: [] } }, '2026-11-17');
      assert.equal(b[0].h, '청약 결과: 1순위 평균 86.3대 1');
      assert.deepEqual(b[2].table.rows[0], ['84A', '10세대', '1,292건', '129.2대 1']);
      assert.ok(b[1].take.includes('59B은 접수가 공급보다 적었습니다') && b[3].src.includes('당첨자 발표(11.17)'));
      assert.ok(resultBlocks(['2'], { 2: { remndr: [r('084.3879B', '', 949, 1)] } })[3].src.includes('추첨이라 가점이 없습니다'));
      assert.deepEqual(resultBlocks(['3'], {}), []);
      // 다시 올릴지: 보이는 표가 바뀔 때만
      const s = (ty, lw) => ({ HOUSE_TY: ty, RESIDE_SENM: '해당지역', LWET_SCORE: lw, AVRG_SCORE: lw });
      const apt = [r('084.7637A', '해당지역', 610, 10), r('059.9000B', '해당지역', 3, 5)], old = { 1: { at: '2026-11-11', apt, score: [] } };
      assert.equal(resultsChanged(['1', '9'], old, { 1: { at: '2026-11-12', apt: [...apt].reverse(), score: [s('084.7637A', '-')] } }), false, '순서·「-」 가점');
      assert.equal(resultsChanged(['1'], old, { 1: { apt, score: [s('084.7637A', '60')] } }), true, '가점 생김');
      assert.equal(resultsChanged(['1'], old, { 1: { apt: [...apt, r('084.7637A', '해당지역', 5, 10, 2)] } }), true, '2순위 생김');
      assert.equal(resultsChanged(['1', '2'], old, { ...old, 2: { apt: [r('074.1000', '해당지역', 1, 1)] } }), true, '같은 글 다른 공고');
      assert.equal(resultsChanged(['1'], {}, old), true, '처음');
      // 주택형 이름: 겹칠 때만 길게
      assert.deepEqual([...tyLabels(['084.9594 ', '084.4998 ', '060.9995 ', '084.7637A', '084.8159B']).values()], ['84.95', '84.49', '60', '84A', '84B']);
      assert.deepEqual([...tyLabels(['084.9594', '084.9500']).values()], ['84.959', '84.95']);
      const d = resultBlocks(['4'], { 4: { apt: [r('084.9594 ', '해당지역', 50, 10), r('084.4998 ', '해당지역', 5, 10)] } });
      assert.deepEqual(d[2].table.rows.map((x) => x[0]), ['84.95', '84.49']);
      assert.ok(d[1].take.includes('가장 몰린 주택형은 84.95(') && d[1].take.includes('84.49은'));
      // 모음 페이지와 같은 숫자: resultStats 합계·평균이 결과 절 제목과 같다
      const st = resultStats(['1'], { 1: { at: '2026-11-11', apt: [r('084.7637A', '해당지역', 610, 10), r('084.7637A', '기타지역', 682, 10), r('059.9000B', '해당지역', 3, 5)] } });
      assert.deepEqual([st.kind, st.sup, st.req, st.avg, st.at], ['1순위', 15, 1295, '86.3대 1', '2026-11-11']);
      assert.equal(resultStats(['3'], {}), null);
      { // 경쟁률 모양(2026-11-18): 기본(글 결과 절)은 예전 그대로, 모음 페이지(comma)는 반올림 값 1,000 이상이면 소수점 없이 쉼표. 1,000 미만은 양쪽 같음
        const N = String.fromCharCode(160), R = (s) => `${s}대${N}1`;
        assert.equal(rate(25650, 10), R('2565.0')); assert.equal(rate(25650, 10, true), R('2,565'));
        assert.equal(rate(112920, 10), R('11292.0')); assert.equal(rate(112920, 10, true), R('11,292'));
        for (const [q, s] of [[307, 10], [1, 10], [0, 5], [9999, 10], [99994, 100]]) assert.equal(rate(q, s, true), rate(q, s), `${q}/${s}`); // 30.7·0.1·0.0·999.9·999.94
        assert.equal(rate(99994, 100, true), R('999.9'));
        assert.equal(rate(99995, 100), R('1000.0')); assert.equal(rate(99995, 100, true), R('1,000')); // 999.95 → 반올림하면 1000.0이라 1,000
        assert.equal(rate(1000, 1), R('1000.0')); assert.equal(rate(1000, 1, true), R('1,000'));
        assert.equal(rate(2001, 2, true), R('1,001')); // 1000.5
        assert.equal(rate(5, 0, true), '-');
        const big = { 5: { at: '2026-11-11', apt: [r('059.9000A', '해당지역', 25650, 10), r('084.9000B', '해당지역', 307, 10)], score: [] } };
        const [h0, t0, b0] = resultBlocks(['5'], big), [h1, t1, b1] = resultBlocks(['5'], big, undefined, true);
        assert.ok(t0.take.includes(`59A(${R('2565.0')})`) && t1.take.includes(`59A(${R('2,565')})`));
        assert.deepEqual([b0.table.rows.map((x) => x[3]), b1.table.rows.map((x) => x[3])], [[R('2565.0'), R('30.7')], [R('2,565'), R('30.7')]]);
        assert.deepEqual([h0.h, h1.h, resultStats(['5'], big).avg, resultStats(['5'], big, true).avg], [`청약 결과: 1순위 평균 ${R('1297.8')}`, `청약 결과: 1순위 평균 ${R('1,298')}`, R('1297.8'), R('1,298')]); // 25957/20 = 1297.85(toFixed는 1297.8)
        assert.equal(JSON.stringify(resultBlocks(['1'], { 1: { at: '2026-11-11', apt: [r('084.7637A', '해당지역', 610, 10)] } }, '2026-11-17', true)), JSON.stringify(resultBlocks(['1'], { 1: { at: '2026-11-11', apt: [r('084.7637A', '해당지역', 610, 10)] } }, '2026-11-17')), '1,000 미만만 있으면 같은 블록');
      }
      assert.equal(winOf(['9'], [{ id: '9', phases: [{ k: 'p1', date: '2026-11-10' }, { k: 'win', date: '2026-11-17' }] }, { id: '8', phases: [{ k: 'win', date: '2026-11-01' }] }]), '2026-11-17');
    }
    { // 2026-11-17 주인 결정: 결과로 공개 글을 다시 저장하지 않음 · 모음 페이지는 미리보기 승인 뒤 · 새 글만 모음 페이지 한 줄
      assert.equal(RESULT_REPUBLISH_HOLD, true); // 풀면 이 줄을 고친다(주인 결정 뒤에만)
      assert.equal(RESULTS_PAGE_LIVE, true); // 2026-11-17 주인 승인(「공개해 줘」)으로 켬. 끄면 이 줄을 고친다
      // 다시 올리기: 한 편이 실패해도 나머지를 계속하고 실패한 키를 돌려준다
      const ran = [], log = console.log; console.log = () => {};
      const out = republishAll(['a', 'b', 'c'], (k) => { ran.push(k); if (k === 'b') throw new Error('점검 실패\n자세히'); });
      console.log = log;
      assert.deepEqual([ran, out.done, out.failed], [['a', 'b', 'c'], ['a', 'c'], ['b']]);
      // 새 글 한 줄 조건: 표시가 있으면 늘, 스위치가 켜졌으면 공개된 적 없는 글만. 공개된 글(예약 시각이 지난 글 포함)은 스위치를 켜도 예전 그대로
      const N = '2026-11-17 12:00', pub = { link: 'x', status: 'publish' }, fut = (at) => ({ link: 'x', status: 'future', at });
      assert.deepEqual([pub, {}, { status: 'draft', link: 'x' }, fut('2026-11-20 06:00'), fut('2026-11-17 06:00')].map((x) => resultsLinkOf(x, true, N)), [false, true, true, true, false]);
      assert.deepEqual([pub, {}, fut('2026-11-20 06:00')].map((x) => resultsLinkOf(x, false, N)), [false, false, false]); // 꺼져 있으면 아무 글도 안 바뀐다
      assert.deepEqual([true, false].map((live) => resultsLinkOf({ ...pub, resultsLink: true }, live, N)), [true, true]); // 한 줄로 올라간 글은 스위치와 관계없이
      assert.equal(resultsLinkOf({ ...pub, resultsLink: 'yes' }, false, N), false);
      assert.equal(RESULTS_URL, 'https://auleezip.com/results/');
    }
    { // 워드프레스 주소(2026-11-16): 한글 slug는 소문자 퍼센트 인코딩 주소, 없으면 deep-<키>·자료 link 그대로
      const u = siteUrl('더샵-트리센트-분양');
      assert.ok(u.startsWith('https://auleezip.com/%eb%8d%94%ec%83%b5-') && u.endsWith('/') && !/%[0-9a-f]?[A-F]/.test(u) && decodeURIComponent(u) === 'https://auleezip.com/더샵-트리센트-분양/', u);
      assert.equal(siteUrl('deep-2026000457'), 'https://auleezip.com/deep-2026000457/'); // 예약 글 링크가 예전과 같은 꼴
      assert.deepEqual([deepUrl({ slug: '더샵-트리센트-분양', link: 'https://auleezip.com/deep-1/' }, '1'), deepUrl({ link: 'https://auleezip.com/deep-2/' }, '2'), deepUrl({}, 'youth-6718')], [u, 'https://auleezip.com/deep-2/', 'https://auleezip.com/deep-youth-6718/']);
      // slug 점검: 안내서 예 3개는 통과, 꼴·길이·금지 낱말·6자리 숫자·겹침은 지적
      for (const s of ['더샵-트리센트-분양', '용인-양지-서희스타힐스-하이뷰-무순위-청약', '해링턴-플레이스-용산-리버뷰-청년안심주택']) assert.deepEqual(slugIssues(s, ['다른-단지-분양']), [], s);
      for (const s of ['더샵 트리센트', '더샵_트리센트', 'The-샵', '-더샵', '더샵-', '더샵--분양', '더샵/분양', '더샵-분양가-낮다', '더샵-심층', '더샵-20%', '더샵-2026000527', '가'.repeat(22)]) assert.ok(slugIssues(s).length, s);
      assert.equal(encodeURIComponent('가'.repeat(21)).length, 189); assert.deepEqual(slugIssues('가'.repeat(21)), []); // 한글 21자 = 189바이트까지
      assert.ok(slugIssues('더샵-트리센트-분양', ['더샵-트리센트-분양'])[0].includes('겹침'));
      // 문장 속 링크: 대상 slug가 있으면 그 주소, 없으면 자료 link. 색 표시와 같이 써도 렌더 뒤에 [[ 가 남지 않는다
      LINK_URLS = { 2026000527: deepUrl({ slug: '더샵-트리센트-분양' }), 'youth-6718': deepUrl({ link: 'https://auleezip.com/deep-youth-6718/' }) };
      const h = tx('같은 지구의 [[l:더샵 트리센트 분양|2026000527]]보다 [[g:낮습니다]]. [[l:해링턴 청년안심주택|youth-6718]], [[l:없는 글|9]]');
      assert.ok(h.includes(`<a href="${u}">더샵 트리센트 분양</a>`) && h.includes('<a href="https://auleezip.com/deep-youth-6718/">해링턴 청년안심주택</a>') && h.includes('<mark class="az-hl g">낮습니다</mark>') && h.endsWith('없는 글'), h);
      assert.deepEqual(leftovers(`<p>${h}</p>`), []);
      assert.equal(unhl('[[l:더샵 트리센트|2026000527]]와 [[r:위험]]'), '더샵 트리센트와 위험');
      LINK_URLS = {};
      // 링크 점검: 없는 글·자기 글·공개 안 된 글·[종료] 글·글자 길이·「여기」·5개 이상
      const T = { 1: {}, 2: {}, 3: {}, 4: {} }, W = { 'post:deep-2': { status: 'publish' }, 'post:deep-3': { status: 'future' }, 'post:deep-4': { status: 'publish' } }, ST = { 'deep-4': { stage: 'ended' } };
      assert.deepEqual(linkIssues(['[[l:다른 단지 분양|2]]와 비교'], '1', T, W, ST), []);
      const bad = (t) => linkIssues([t], '1', T, W, ST);
      for (const [t, w] of [['[[l:어떤 단지|9]]', '없음'], ['[[l:어떤 단지|1]]', '자기 글'], ['[[l:어떤 단지|3]]', '공개된 글이 아님'], ['[[l:어떤 단지|4]]', '[종료]'], ['[[l:가|2]]', '2~30자'], ['[[l:여기를 보세요|2]]', '여기']]) assert.ok(bad(t).some((x) => x.includes(w)), `${t} ${bad(t)}`);
      assert.ok(bad('[[l:가나|2]] '.repeat(5)).some((x) => x.includes('5개')));
    }
    { // 접수 일정(2026-12-13): 글 자료 receipt > deals.json > 일정 수집본. pub(공개 시각 계산)은 예전 그대로 deals.json까지만
      const deals = [{ no: '1', phases: [{ k: 'sp', date: '2026-12-20' }] }], sched = [{ id: '1-1', phases: [{ k: 'p1', date: '2026-12-01' }] }, { id: '2-2', phases: [{ k: 'p1', date: '2026-12-01', end: '2026-12-02' }] }, { id: 'youth-9', phases: [{ k: 'p1', date: '2026-12-14', end: '2026-12-15' }, { k: 'win', date: '2026-12-16' }] }];
      assert.deepEqual(phasesOf(['1'], {}, deals, sched), { pub: deals[0].phases, known: deals[0].phases });
      assert.deepEqual(phasesOf(['1'], { receipt: '2026-11-16' }, deals, sched).known, [{ k: 'sp', date: '2026-11-16' }]);
      assert.deepEqual(phasesOf(['2'], null, deals, sched), { pub: [], known: sched[1].phases }); // 무순위: deals.json에 없어 수집본에서
      assert.equal(closedOf(phasesOf(['2'], null, deals, sched).known, '2026-12-03'), true);
      assert.equal(closedOf(phasesOf(['2'], null, deals, sched).known, '2026-12-02'), false); // 접수 마지막 날까지는 열림
      assert.deepEqual(receiptOf(phasesOf(['youth-9'], null, deals, sched).known), { start: '2026-12-14', end: '2026-12-15' });
      assert.equal(receiptOf(phasesOf(['lh-7'], null, deals, sched).known), null); // 어디에도 없으면 접수일 모름
      // 공개 시각도 known으로: deals.json에 없는 공고도 7일 전 06:00 예약, receipt가 먼저
      const P = (nos, d, today) => planOf(phasesOf(nos, d, deals, sched).known, today, { lead: 7, time: '06:00' });
      assert.deepEqual([P(['youth-9'], null, '2026-12-01').mode, P(['youth-9'], null, '2026-12-01').at], ['at', '2026-12-07 06:00']);
      assert.equal(P(['youth-9'], null, '2026-12-08').mode, 'now'); // 7일 안
      assert.equal(P(['youth-9'], { receipt: '2026-12-20' }, '2026-12-01').at, '2026-12-13 06:00'); // receipt가 수집본보다 먼저
      assert.equal(P(['lh-7'], null, '2026-12-01').mode, 'now'); // 접수일 모름은 예전처럼 바로
    }
    console.log('deep 점검 통과');
  } else if (process.argv.includes('--results')) {
    await updateResults(); // 청약홈 결과 받기 + 바뀐 글 다시 올리기(매일 publish.mjs --go 끝에서도 부른다)
  } else if (arg('--read')) {
    const key = arg('--read'), folder = await folderOf(key);
    await mkdir(join(ROOT, 'data/deep'), { recursive: true });
    const out = join(ROOT, 'data/deep', `${key}.txt`), text = reportText(await readFile(join(BASE, folder, '종합리포트.html'), 'utf8')), prev = await readFile(out, 'utf8').catch(() => null);
    if (prev && prev !== text) await writeFile(join(ROOT, 'data/deep', `${key}.prev.txt`), prev); // 리포트가 바뀌면 이전 글자를 남긴다(점검 근거)
    await writeFile(out, text);
    console.log('→', out);
  } else if (arg('--lint')) {
    const issues = await check(arg('--lint'));
    console.log(issues.length ? issues.join('\n') : '✓ 점검 통과');
    process.exitCode = issues.length ? 1 : 0;
  } else if (arg('--verify')) {
    // 공개된 심층 분석 글 검수: --verify <키> | --verify all
    const { loadStages, isEnded } = await import('./stage.mjs'), stages = await loadStages(), retired = await (await import('./wp.mjs')).loadRetired(); // [종료] 글은 매일 검수에서 뺀다(키를 직접 주면 본다). 지역 페이지로 합친 글은 옛 주소가 그 페이지로 넘어가 늘 뺀다(검수는 zip/retire.mjs --verify)
    const k = arg('--verify'), all = (await allDeep()).filter((d) => liveDeep(d) && !retired[`deep-${d.key}`] && (k === 'all' ? !isEnded(stages, `deep-${d.key}`) : d.key === k));
    for (const d of all) await verifyLive(d.link);
  } else if (arg('--preview')) {
    // 올리기 전 화면 확인용: 사이트 CSS를 입힌 글 한 편 → data/deep/<키>.html
    const { previewHtml } = await import('./post.mjs'), key = arg('--preview'), out = join(ROOT, 'data/deep', `${key}.html`);
    await mkdir(join(ROOT, 'data/deep'), { recursive: true });
    await writeFile(out, await previewHtml([await render(key, { local: true })]));
    console.log('→', out);
  } else if (arg('--draft') || arg('--publish')) {
    const key = arg('--draft') || arg('--publish'), now = !!arg('--publish');
    { const gone = (await (await import('./wp.mjs')).loadRetired())[`deep-${key}`]; if (gone) { console.log(`건너뜀 ${key}: 지역 페이지로 합친 글(${gone.to}) — 되돌리려면 zip/retire.mjs --undo`); process.exit(3); } }
    // 2026-12-13 사용자 「주 2~3편 풀기」: 워드프레스에 올린 적 없는 새 글(자료에 status 없음)은 접수가 끝난 공고면 공개하지 않는다. 이미 올라간 글 고치기는 그대로
    const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
    { const d0 = await loadDeep(key), nos0 = Object.values(await folders()).find((n) => n.includes(key)) || [key];
      if (now && d0 && !d0.status) {
        const deals = await dealItems(), { pub } = phasesOf(nos0, d0, deals), known = pub.length ? pub : phasesOf(nos0, d0, deals, await schedItems()).known;
        if (closedOf(known, today)) { console.log(`건너뜀 ${key}: 접수가 끝난 공고라 새 글로 올리지 않음(2026-12-13 사용자 「주 2~3편 풀기」)`); process.exit(3); }
        if (!receiptOf(known)) console.log(`주의 ${key}: 접수일을 찾지 못함 — 접수가 끝났는지 확인하지 못하고 진행`);
      } }
    const issues = await check(key);
    if (issues.length) { console.log(issues.join('\n')); process.exit(1); }
    const { upsert, uploadMedia } = await import('./wp.mjs');
    const img = join(ROOT, 'data/zip_views', `${key}.jpg`), featured = await uploadMedia(img, `deep-${key}.jpg`, `${(await loadDeep(key)).title}`).catch(() => undefined);
    // 본문 조망도 주소는 publish.mjs --go(매일 07:00)가 올리며 적는데, 그 전에 새 글이 올라가면 주소가 비어 깨진 그림이 됐다(2026-11-11 deep-2026910284). 썸네일로 올린 같은 그림 주소를 쓴다
    const vf = join(ROOT, 'data/zip_views.json'), vs = JSON.parse(await readFile(vf, 'utf8').catch(() => '{}'));
    if (featured && vs[key]?.file && !vs[key].url) { vs[key].url = (await (await import('./wp.mjs')).wp(`media/${featured}`)).source_url; await writeFile(vf, JSON.stringify(vs, null, 1)); }
    const post = await render(key), bad = leftovers(post.html), { loadStages, stamped } = await import('./stage.mjs');
    post.featured = featured;
    post.urgent = process.argv.includes('--urgent'); // 청약 결과 숫자(updateResults)는 하루 수정 한도와 관계없이 바로(wp.mjs upsert)
    post.title = stamped(post.title, (await loadStages())[post.slug]?.stage); // 고쳐 올려도 [종료] 표시를 지우지 않는다
    if (bad.length) { console.log(`올리기 전 검수 실패\n${bad.join('\n')}`); process.exit(1); }
    // 공개 시각(2026-10-30 사용자 결정): 첫 접수일 7일 전 06:00 예약, 그 시각이 지났으면 바로. 이미 공개된 글은 고쳐도 공개 그대로
    const d = await loadDeep(key), nos = Object.values(await folders()).find((n) => n.includes(key)) || [key];
    // d.receipt: 청약홈 일정의 첫 접수가 사전청약 당첨자 몫일 때(시흥거모: 11.2 사전청약, 일반 청약자는 11.16 특별공급부터) 실제 첫 접수일을 글 자료에 적는다
    // 2026-12-13: deals.json에 없는 공고(무순위·임대·새 APT)도 일정 수집본으로 7일 전 06:00 예약(예전엔 일정이 비어 「바로」). 수집본은 pub이 빌 때만 받는다
    const deals = await dealItems(), { pub } = phasesOf(nos, d, deals), phases = pub.length ? pub : phasesOf(nos, d, deals, await schedItems()).known;
    const pl = now && d.status !== 'publish' ? planOf(phases, today, { lead: 7, time: '06:00' }) : { mode: 'now', why: '이미 공개된 글' };
    if (now) console.log(`공개 계획: ${pl.mode === 'at' ? `${pl.at} 예약` : '바로'} · ${pl.why}`);
    const o = await upsert(post, now && pl.mode === 'at' ? pl.at : null, now && pl.mode === 'now');
    // resultsLink: 「청약 결과 모음」 한 줄로 올린 글이라는 표시 — 공개 뒤에도 같은 HTML로 그려지게 남긴다(2026-11-17). 예전 글은 이 칸이 생기지 않는다
    if (o.ok) await writeFile(join(DIR, `${key}.json`), JSON.stringify({ ...d, ...(resultsLinkOf(d) ? { resultsLink: true } : {}), noticeDate: await noticeDateOf(key, d), link: o.status === 'future' ? siteUrl(post.wpSlug || post.slug) : o.link, status: o.status, id: o.id, at: o.status === 'future' ? pl.at : undefined }, null, 1));
    console.log(`${o.ok ? '✓' : '✗'} ${o.status} ${o.link}${o.status === 'draft' || o.status === 'future' ? ` (미리보기 https://auleezip.com/?p=${o.id}&preview=true)` : ''}`);
    if (o.ok && o.status === 'publish') await verifyLive(o.link);
    if (o.ok && o.status === 'future') console.log(`게시 뒤 검수는 공개(${pl.at}) 뒤 매일 실행의 --verify all에서`);
  } else if (process.argv.includes('--queue')) {
    // 새 글 대기열(2026-12-13 사용자 「주 2~3편 풀기」, 읽기만 — 워드프레스에 쓰지 않는다): 리포트는 있는데 워드프레스에 올린 적 없는 글(아래 기본 목록의 「글 없음」·「글 자료만」).
    // 접수 전·접수 중인 곳을 첫 접수일 순으로, 접수일 모름은 그 뒤, 접수가 끝난 곳은 수만(--all이면 목록도). 맨 위에 이번 주·오늘 남은 새 글 자리
    const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), iw = await import('./index_watch.mjs'), md = (s) => s.slice(5);
    const hold = await iw.holdReason(), cap = await iw.releaseCap();
    console.log(hold ? `새 글 보류 중: ${hold}` : cap ? `새 글 한도: ${[cap.weekly != null && `주 ${cap.weekly}편`, cap.daily != null && `하루 ${cap.daily}편`].filter(Boolean).join('·')}` : '새 글 한도 없음(보류도 한도도 없음)');
    { // 이번 주·다음 주 자리(워드프레스 공개·예약 글 날짜). 보류 중이면 자리가 있어도 새 글은 안 올라간다
      const { capCount } = await import('./wp.mjs'), left = (n, c) => (hold ? '보류 중' : c == null ? '한도 없음' : `남은 자리 ${Math.max(0, c - n)}편`);
      const next = new Date(Date.parse(`${iw.weekOf(today).sun}T00:00:00Z`) + 864e5).toISOString().slice(0, 10);
      try {
        const u = await capCount(today), v = await capCount(next);
        console.log(`이번 주(${md(u.mon)}~${md(u.sun)}) 공개·예약 ${u.week}편 · ${left(u.week, cap?.weekly)} / 오늘(${md(today)}) ${u.onDay}편 · ${left(u.onDay, cap?.daily)}`);
        console.log(`다음 주(${md(v.mon)}~${md(v.sun)}) 공개·예약 ${v.week}편 · ${left(v.week, cap?.weekly)}`);
        for (const p of [...u.posts, ...v.posts]) console.log(`  ${p.date.slice(5, 16).replace('T', ' ')} ${decodeURIComponent(p.slug)}`);
      } catch (e) { console.log(`워드프레스 글 수를 못 셈: ${String(e.message).split('\n')[0]}`); }
    }
    const deals = await dealItems(), sched = await schedItems(), open = [], unknown = [], ended = [];
    for (const [folder, nos] of Object.entries(await folders())) {
      const d = await loadDeep(nos[0]);
      if (d?.status || !(await stat(join(BASE, folder, '종합리포트.html')).catch(() => null))) continue;
      const { known } = phasesOf(nos, d, deals, sched), r = receiptOf(known), row = { key: nos[0], folder, d, r, known };
      (!r ? unknown : closedOf(known, today) ? ended : open).push(row);
    }
    open.sort((a, b) => a.r.start.localeCompare(b.r.start));
    const line = ({ key, folder, d, r, known }) => {
      const pl = r && planOf(known, today, { lead: 7, time: '06:00' }); // --publish와 같은 공개 시각(첫 접수 7일 전 06:00, 지났으면 바로)
      return `  ${r ? `접수 ${r.start === r.end ? md(r.start) : `${md(r.start)}~${md(r.end)}`}${r.end < today ? '(끝남)' : r.start <= today ? '(접수 중)' : ''}` : '접수일 모름'} · ${key} ${folder} · ${d ? '글 자료 있음' : '글 자료 없음'}${pl ? ` · 공개 ${pl.mode === 'at' ? `${md(pl.at)} 예약` : '바로'}` : ''}`;
    };
    console.log(`\n새 글 대기열 — 접수 전·접수 중 ${open.length}곳(첫 접수일 순)${unknown.length ? ` + 접수일 모름 ${unknown.length}곳` : ''}`);
    for (const x of [...open, ...unknown]) console.log(line(x));
    console.log(`\n접수가 끝나 새 글로 올리지 않는 리포트 ${ended.length}곳${ended.length && !process.argv.includes('--all') ? ' (목록은 --queue --all)' : ''}`);
    if (process.argv.includes('--all')) for (const x of ended.sort((a, b) => a.r.end.localeCompare(b.r.end))) console.log(line(x));
  } else {
    for (const [folder, nos] of Object.entries(await folders())) {
      const prog = await readFile(join(BASE, folder, '진행상황.txt'), 'utf8').catch(() => '');
      const rep = await stat(join(BASE, folder, '종합리포트.html')).catch(() => null), d = await loadDeep(nos[0]);
      console.log(`${nos[0]} ${folder} · ${rep ? `리포트 ${new Date(rep.mtimeMs + 9 * 3600e3).toISOString().slice(0, 16).replace('T', ' ')}` : (prog.match(/단계: (.+)/)?.[1] || '아직 시작 전')} · 글 ${d?.status || (d ? '자료만' : '없음')}`);
    }
  }
}
