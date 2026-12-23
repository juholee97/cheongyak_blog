// 서치 콘솔 색인 장부(2026-11-10 운영 원칙 3): 「크롤링됨 - 현재 색인이 생성되지 않음」 글 비율이 오르면 새 글을 멈추고 품질을 고친다.
// 한번 걸린 멈춤은 --release 전까지 유지(장부 전체를 훑는다).
// 비율 = 그 상태인 공개 글 ÷ 공개 글 수. 피드(/feed/)·스크립트 주소는 품질 신호가 아니라 세지 않는다. 기존 글 고치기는 막지 않는다(wp.mjs upsert).
// 서치 콘솔 API 권한이 없어 사람이나 세션이 https://auleezip.com/ 속성의 「페이지」 보고서를 보고 적는다.
// node zip/index_watch.mjs                    지금 상태
// node zip/index_watch.mjs --add --date 2026-11-10 --indexed 70 --posts 80 --crawled deep-1,apt-2 [--note 메모]
// node zip/index_watch.mjs --release 이유      품질을 고친 뒤 사용자 판단으로 보류를 푼다(다음 기록과 비교는 계속한다)
// node zip/index_watch.mjs --release 이유 --weekly 3 --daily 1   천천히 풀기(2026-12-13 사용자 「주 2~3편 풀기」): 새 공개 글을 한 주(월~일) 3편·하루 1편까지만(wp.mjs upsert가 센다)
// node zip/index_watch.mjs --hold 이유          사용자가 새 글을 멈춘다(2026-12-23 「멈추고」): 비율과 상관없이 --release 전까지 새 글을 막는다
// node zip/index_watch.mjs --check             계산 점검
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ROOT } from '../tistory/common.mjs';

const FILE = join(ROOT, 'data/zip_index_watch.json');
const rate = (r) => (r.posts ? r.crawled.length / r.posts : 0);
const pct = (r) => `${(rate(r) * 100).toFixed(1)}%`;

export function holdFrom(rows) {
  let hold = '';
  for (let i = 1; i < rows.length; i++) {
    const prev = rows[i - 1], cur = rows[i];
    if (cur.released) hold = '';
    if (cur.hold) hold = `사용자가 새 글을 멈춤: ${cur.hold}. 다시 올리는 것은 사용자 결정 뒤 node zip/index_watch.mjs --release 이유`;
    else if (!cur.released && rate(cur) > rate(prev)) hold = `색인 안 된 글 비율이 올랐습니다(${prev.date} ${pct(prev)} → ${cur.date} ${pct(cur)}). 품질을 고친 뒤 node zip/index_watch.mjs --release 이유`;
  }
  return hold;
}
const load = async () => JSON.parse(await readFile(FILE, 'utf8').catch(() => '[]'));
export const holdReason = async () => holdFrom(await load());

// 천천히 풀기(2026-12-13 사용자 「주 2~3편 풀기」): 가장 최근 --release 줄에 weekly·daily가 있으면 그 한도. 그냥 --release(한도 없음)나 지금 보류 중이면 null
// 비율이 다시 오르면 holdFrom이 다시 멈춘다(그동안 한도는 쓰지 않는다)
export function capFrom(rows) {
  if (holdFrom(rows)) return null;
  const r = rows.findLast((x) => x.released);
  if (!r || (r.weekly == null && r.daily == null)) return null;
  return { weekly: r.weekly ?? null, daily: r.daily ?? null };
}
export const releaseCap = async () => capFrom(await load());
const capText = (c) => [c.weekly != null && `주 ${c.weekly}편`, c.daily != null && `하루 ${c.daily}편`].filter(Boolean).join('·');
// 한 주 = 월요일~일요일(KST 날짜 'YYYY-MM-DD')
export function weekOf(day) {
  const t = Date.parse(`${day}T00:00:00Z`), dow = (new Date(t).getUTCDay() + 6) % 7, at = (n) => new Date(t + n * 864e5).toISOString().slice(0, 10);
  return { mon: at(-dow), sun: at(6 - dow) };
}
// 이미 있는 새 글 날짜들(워드프레스 date, KST 'YYYY-MM-DDTHH:MM:SS') 중 그 날이 든 주·그 날에 놓인 수
export function capUse(dates, date) {
  const { mon, sun } = weekOf(date), ds = dates.map((x) => String(x).slice(0, 10));
  return { date, mon, sun, week: ds.filter((d) => d >= mon && d <= sun).length, onDay: ds.filter((d) => d === date).length };
}
// 한도를 다 썼으면 이유 글자, 아니면 ''. today: 오늘 KST 날짜(「이번 주」「오늘」 표시용)
export function capBlock(use, cap, today) {
  if (!cap) return '';
  const md = (d) => d.slice(5);
  if (cap.weekly != null && use.week >= cap.weekly) return `${use.mon <= today && today <= use.sun ? '이번 주' : '그 주'}(${md(use.mon)}~${md(use.sun)}) 새 글 ${cap.weekly}편을 다 씀`;
  if (cap.daily != null && use.onDay >= cap.daily) return `${use.date === today ? '오늘' : '그날'}(${md(use.date)}) 새 글 ${cap.daily}편을 다 씀`;
  return '';
}

if (process.argv[1]?.endsWith('index_watch.mjs')) {
  const a = process.argv, arg = (k) => (a.includes(k) ? a[a.indexOf(k) + 1] : null);
  if (a.includes('--check')) {
    const assert = (await import('node:assert/strict')).default;
    const R = (date, n, posts = 100, extra = {}) => ({ date, posts, crawled: Array(n).fill('x'), ...extra });
    assert.equal(holdFrom([]), '');
    assert.equal(holdFrom([R('a', 5)]), ''); // 기준선 하나로는 판단하지 않는다
    assert.equal(holdFrom([R('a', 5), R('b', 5)]), '');
    assert.equal(holdFrom([R('a', 5), R('b', 4)]), '');
    assert.ok(holdFrom([R('a', 5), R('b', 6)]).includes('5.0% → b 6.0%'));
    assert.equal(holdFrom([R('a', 5), R('b', 6, 100, { released: '고침' })]), '');
    assert.equal(holdFrom([R('a', 5), R('b', 6, 120)]), ''); // 글이 늘어 비율이 그대로면 멈추지 않는다
    assert.ok(holdFrom([R('a', 5), R('b', 6), R('c', 6)]).includes('a 5.0% → b 6.0%')); // 같은 비율 줄이 더 적혀도 유지
    assert.ok(holdFrom([R('a', 5), R('b', 6), R('c', 4)])); // 내려가도 유지
    assert.equal(holdFrom([R('a', 5), R('b', 6, 100, { released: '고침' }), R('c', 6)]), '');
    assert.ok(holdFrom([R('a', 5), R('b', 6, 100, { released: '고침' }), R('c', 7)]).includes('b 6.0% → c 7.0%'));
    assert.equal(holdFrom([R('a', 5), R('b', 6), R('c', 6, 100, { released: '고침' })]), ''); // 맨 뒤 줄 --release로 풀림
    // 사용자 멈춤(--hold): 비율이 내려가도 유지, 한도도 쓰지 않음, 나중 --release로만 풀림
    const H = { hold: '2-15까지' };
    assert.ok(holdFrom([R('a', 5), R('b', 4, 100, H)]).includes('사용자가 새 글을 멈춤: 2-15까지'));
    assert.ok(holdFrom([R('a', 5), R('b', 4, 100, H), R('c', 3)]).includes('사용자가'));
    assert.equal(capFrom([R('a', 5), R('b', 4, 100, { released: '천천히', weekly: 3 }), R('c', 3, 100, H)]), null);
    assert.ok(holdFrom([R('a', 5), R('b', 4, 100, { released: '천천히', weekly: 3, ...H })]).includes('사용자가')); // 같은 줄이면 멈춤이 이긴다
    assert.equal(holdFrom([R('a', 5), R('b', 4, 100, H), R('c', 3, 100, { released: '다시' })]), '');
    // 천천히 풀기(2026-12-13): 가장 최근 --release 줄의 한도, 그냥 --release는 한도 없음(null), 보류 중이면 null
    const W = { released: '주 3편', weekly: 3, daily: 1 };
    assert.equal(capFrom([]), null);
    assert.equal(capFrom([R('a', 5), R('b', 6)]), null); // 보류 중
    assert.equal(capFrom([R('a', 5), R('b', 6, 100, { released: '고침' })]), null); // 한도 없이 다 풂
    assert.deepEqual(capFrom([R('a', 5), R('b', 6, 100, W)]), { weekly: 3, daily: 1 });
    assert.deepEqual(capFrom([R('a', 5), R('b', 6, 100, W), R('c', 6), R('d', 5)]), { weekly: 3, daily: 1 }); // 비율이 그대로·내려가면 한도 유지
    assert.equal(capFrom([R('a', 5), R('b', 6, 100, W), R('c', 7)]), null); // 다시 오르면 holdFrom이 다시 멈춤
    assert.ok(holdFrom([R('a', 5), R('b', 6, 100, W), R('c', 7)]).includes('b 6.0% → c 7.0%'));
    assert.equal(capFrom([R('a', 5), R('b', 6, 100, W), R('c', 7), R('d', 7, 100, { released: '다 풂' })]), null); // 나중 줄의 그냥 --release가 이긴다
    assert.deepEqual(capFrom([R('a', 5), R('b', 6, 100, { released: '하루만', daily: 1 })]), { weekly: null, daily: 1 });
    assert.equal(capText({ weekly: 3, daily: 1 }), '주 3편·하루 1편');
    // 한 주 = 월~일(2026-12-13은 일요일, 12-14 월요일)
    assert.deepEqual(weekOf('2026-12-13'), { mon: '2026-12-07', sun: '2026-12-13' });
    assert.deepEqual(weekOf('2026-12-14'), { mon: '2026-12-14', sun: '2026-12-20' });
    assert.deepEqual(weekOf('2026-12-31'), { mon: '2026-12-28', sun: '2027-01-03' }); // 해가 바뀌는 주
    const ds = ['2026-12-07T06:00:00', '2026-12-09T06:00:00', '2026-12-13T23:59:59', '2026-12-14T00:00:00', '2026-12-06T23:59:59'];
    assert.deepEqual(capUse(ds, '2026-12-09'), { date: '2026-12-09', mon: '2026-12-07', sun: '2026-12-13', week: 3, onDay: 1 });
    assert.deepEqual(capUse(ds, '2026-12-15'), { date: '2026-12-15', mon: '2026-12-14', sun: '2026-12-20', week: 1, onDay: 0 });
    const C = { weekly: 3, daily: 1 };
    assert.equal(capBlock(capUse(ds, '2026-12-09'), C, '2026-12-09'), '이번 주(12-07~12-13) 새 글 3편을 다 씀');
    assert.equal(capBlock(capUse(ds, '2026-12-09'), C, '2026-12-01'), '그 주(12-07~12-13) 새 글 3편을 다 씀');
    assert.equal(capBlock(capUse(ds, '2026-12-14'), C, '2026-12-13'), '그날(12-14) 새 글 1편을 다 씀');
    assert.equal(capBlock(capUse(ds, '2026-12-15'), C, '2026-12-15'), '');
    assert.equal(capBlock(capUse(['2026-12-15T09:00:00'], '2026-12-15'), C, '2026-12-15'), '오늘(12-15) 새 글 1편을 다 씀');
    assert.equal(capBlock(capUse(ds, '2026-12-09'), null, '2026-12-09'), ''); // 한도 없음
    assert.equal(capBlock(capUse(ds, '2026-12-09'), { weekly: null, daily: 5 }, '2026-12-09'), '');
    console.log('index_watch 점검 통과');
  } else {
    const rows = await load();
    if (a.includes('--add')) {
      rows.push({ date: arg('--date'), indexed: +arg('--indexed'), posts: +arg('--posts'), crawled: (arg('--crawled') || '').split(',').filter(Boolean), ...(arg('--note') && { note: arg('--note') }) });
      await writeFile(FILE, JSON.stringify(rows, null, 1));
    } else if (arg('--hold')) {
      rows.at(-1).hold = arg('--hold');
      await writeFile(FILE, JSON.stringify(rows, null, 1));
    } else if (arg('--release')) {
      // --weekly·--daily: 1 이상 정수만. 둘 다 없으면 한도 없이 다 푼다(같은 줄에 남은 예전 한도도 지운다)
      const n = (k) => { const v = arg(k); if (v == null) return null; if (!/^[1-9]\d*$/.test(v)) { console.log(`${k}는 1 이상 정수: ${v}`); process.exit(4); } return +v; };
      const last = rows.at(-1), weekly = n('--weekly'), daily = n('--daily');
      last.released = arg('--release');
      delete last.weekly; delete last.daily; delete last.hold;
      if (weekly != null) last.weekly = weekly;
      if (daily != null) last.daily = daily;
      await writeFile(FILE, JSON.stringify(rows, null, 1));
    }
    const lim = (r) => (r.weekly != null || r.daily != null ? ` · 새 글 ${capText({ weekly: r.weekly ?? null, daily: r.daily ?? null })}` : '');
    for (const r of rows.slice(-4)) console.log(`${r.date} 색인 ${r.indexed} · 공개 글 ${r.posts} · 크롤링됨-색인 안 됨 글 ${r.crawled.length}(${pct(r)})${r.released ? ` · 보류 해제: ${r.released}${lim(r)}` : ''}`);
    const cap = capFrom(rows);
    console.log(holdFrom(rows) || (cap ? `새 글 발행 가능 — ${capText(cap)}까지(node zip/deep.mjs --queue로 이번 주 남은 자리 확인)` : '새 글 발행 가능'));
  }
}
