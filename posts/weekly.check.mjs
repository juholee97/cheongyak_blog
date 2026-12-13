// weekly.mjs 자체 점검: 계약은 시작·종료일이 그 주일 때만, 연도가 다른 기간은 연도까지 표기
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { build, render, autoSummary, draftOf, deepUrl, linkKey, pickDeepLinks, pickHighlights, offKeyboard } from './weekly.mjs';
import { checkDraft } from './check.mjs';

const base = { updatedAt: '2026-10-22T06:00:00+09:00' };
const long = { id: 'a', name: '긴계약', region: '경기', district: '과천시', kind: '오피스텔', phases: [{ k: 'p1', date: '2026-11-02' }, { k: 'con', date: '2026-09-12', end: '2029-09-12' }] };
const carry = { id: 'b', name: '이어지는계약', region: '서울', district: '중구', kind: 'APT', phases: [{ k: 'con', date: '2026-10-30', end: '2026-11-03' }] };
const w = build({ ...base, items: [long, carry] }, '2026-11-02');
assert.deepEqual(w.con.map((c) => c.it.name), ['이어지는계약']); // 몇 년짜리 계약 기간은 매주 끼지 않는다
assert.ok(render(w).includes('2026.09.12 (토) ~ 2029.09.12 (수)')); // 단지 일정표에는 연도까지
// 자동 요약은 검수를 통과해야 한다(단지 4곳 이하는 이름, 5곳 이상은 종류·지역 수)
const many = { ...base, items: [long, carry, ...[1, 2, 3, 4, 5].map((i) => ({ id: 'm' + i, name: `${i}단지`, region: i % 2 ? '서울' : '부산', district: null, kind: i < 4 ? 'APT' : '무순위', units: 100 * i, phases: [{ k: 'p1', date: '2026-11-0' + (i + 2) }, { k: 'win', date: '2026-11-08' }] }))] };
for (const data of [{ ...base, items: [long, carry] }, many, { ...base, items: [] }]) {
  const sum = autoSummary(build(data, '2026-11-02'));
  assert.deepEqual(checkDraft(draftOf(data, '2026-11-02', sum), data), [], sum.join(' / '));
}

// 우리의 집 심층 분석 링크(--deep-links, 2026-11-16)
const KO = 'https://auleezip.com/%ea%b3%a0%eb%8d%95%ea%b0%95%ec%9d%bc-3%eb%8b%a8%ec%a7%80/'; // 한글 슬러그(%인코딩)
const DEEP = 'https://auleezip.com/deep-2026000500/', APT = 'https://auleezip.com/apt-2026000501/';
const sale = { id: '2026000500-01', name: '표본 자이', region: '서울', district: '강남구', kind: 'APT', applyhomeUrl: 'https://www.applyhome.co.kr/x?houseManageNo=2026000500', phases: [{ k: 'p1', date: '2026-11-03' }, { k: 'win', date: '2026-11-06' }] };
const lh = { id: 'lh-77', name: '행복주택', region: '경기', district: '수원시', kind: '공공임대', source: 'lh', phases: [{ k: 'p1', date: '2026-11-04' }, { k: 'con', date: '2026-11-07' }] };
const aptOnly = { id: '2026000501-01', name: '시세단지', region: '부산', district: null, kind: 'APT', phases: [{ k: 'p1', date: '2026-11-05' }, { k: 'win', date: '2026-11-08' }] };
const ldata = { ...base, items: [sale, lh, aptOnly] };
const lw = build(ldata, '2026-11-02');
assert.equal(linkKey(sale), '2026000500'); assert.equal(linkKey(lh), 'lh-77'); // 달력 postLink와 같은 열쇠
// 링크 인자가 없거나 비면 본문·초안이 그대로
const plainDraft = draftOf(ldata, '2026-11-02', ['요약']);
assert.equal(render(lw, ['요약'], [], {}), render(lw, ['요약']));
assert.deepEqual(draftOf(ldata, '2026-11-02', ['요약'], [], {}), plainDraft);
assert.ok(!('deepLinks' in plainDraft) && !plainDraft.html.includes('auleezip'));
// 주소 판정: todo.js wpLink의 deep과 같다(apt-·영문만·밖 주소·깨진 인코딩·쿼리 붙은 주소는 버림)
const sb = {}; vm.runInNewContext(readFileSync(new URL('../skin/images/todo.js', import.meta.url), 'utf8'), sb);
const urls = [KO, DEEP, APT, 'https://auleezip.com/고덕-자이/', 'https://auleezip.com/method/', 'https://auleezip.com/', 'https://auleezip.com/deep-1/?utm=x', 'https://auleezip.com/a/b/',
  'http://auleezip.com/deep-1/', 'https://www.auleezip.com/deep-1/', 'https://example.com/deep-1/', 'https://auleezip.com/%e0%a4/', 'https://auleezip.com/deep-/', null, ''];
for (const u of urls) assert.equal(deepUrl(u), sb.CY_TODO.wpLink(u)?.label === '이 단지 심층 분석' ? u : null, String(u));
assert.equal(deepUrl(APT), null); assert.equal(deepUrl('https://auleezip.com/method/'), null); assert.equal(deepUrl(KO), KO); assert.equal(deepUrl(DEEP), DEEP);
// 그리기: 접수 상자(공고 링크 아래 한 줄)·발표·계약 목록. apt- 주소는 넣어도 그리지 않는다
const linked = render(lw, [], [], { [sale.id]: KO, [lh.id]: DEEP, [aptOnly.id]: APT });
assert.ok(linked.includes(`청약홈 공고 보기 →</a></p>\n<p style="margin:6px 0 0"><a href="${KO}" target="_blank" rel="noopener">표본 자이 심층 분석 보기 →</a></p>`));
assert.ok(linked.includes(`<p style="margin:14px 0 0"><a href="${DEEP}" target="_blank" rel="noopener">행복주택 심층 분석 보기 →</a></p>`)); // 공고 링크가 없으면 그 자리
assert.ok(linked.includes(`<li>11.06(금) 표본 자이 · 서울 강남구 · <a href="${KO}" target="_blank" rel="noopener"><span style="white-space:nowrap">심층 분석</span></a></li>`));
assert.ok(linked.includes(`<li>11.07(토) 행복주택 · 경기 수원시 · <a href="${DEEP}" target="_blank" rel="noopener"><span style="white-space:nowrap">심층 분석</span></a></li>`));
assert.ok(!linked.includes('apt-') && !linked.includes('nofollow') && !linked.includes('utm'));
assert.equal(linked.split('심층 분석').length - 1, 4);
// 고르기: 장부의 apt-·영문만 주소는 요청도 안 하고 뺌, 200이 아니거나 첫 화면으로 넘어가면 뺌, 요청은 후보마다 한 번
const sale2 = { ...sale, id: '2026000502-01', name: '넘김단지', applyhomeUrl: null }, sale3 = { ...sale, id: '2026000503-01', name: '영문단지' }, sale4 = { ...sale, id: '2026000504-01', name: '없음단지' };
const sale5 = { ...sale, id: '2026000500-02', name: '표본 자이 2단지' }; // 같은 공고번호 = 같은 글 → 요청은 한 번
const pw = build({ ...base, items: [sale, lh, aptOnly, sale2, sale3, sale4, sale5] }, '2026-11-02');
const ledger = { 2026000500: KO, 'lh-77': DEEP, 2026000501: APT, 2026000502: 'https://auleezip.com/deep-2026000502/', 2026000503: 'https://auleezip.com/method/' };
const asked = [];
const fakeFetch = async (u) => { asked.push(u); if (u === DEEP) return { status: 404, url: u }; if (u.includes('2026000502')) return { status: 200, url: 'https://auleezip.com/' }; return { status: 200, url: u }; };
const picked = await pickDeepLinks(pw, ledger, { fetchImpl: fakeFetch, log: () => {} });
assert.deepEqual(picked.links, { [sale.id]: KO, [sale5.id]: KO });
assert.deepEqual(asked.sort(), [KO, DEEP, 'https://auleezip.com/deep-2026000502/'].sort());
const why = Object.fromEntries(picked.rows.map((r) => [r.name, r.result]));
assert.equal(why['시세단지'], '뺌: apt(시세 비교)'); assert.equal(why['영문단지'], '뺌: 심층 분석 주소 아님'); assert.equal(why['없음단지'], '글 없음'); assert.match(why['행복주택'], /상태 404/); assert.match(why['넘김단지'], /첫 화면/);
// 요청이 던져도(시간 초과 등) 초안 만들기는 계속, 장부가 없으면 링크 없음
assert.deepEqual((await pickDeepLinks(pw, ledger, { fetchImpl: async () => { throw new Error('x'); }, log: () => {} })).links, {});
assert.deepEqual((await pickDeepLinks(pw, null, { fetchImpl: () => assert.fail('요청하면 안 됨'), log: () => {} })).links, {});
// 링크가 켜진 초안도 검수 통과, 저장된 링크로 다시 그린 결과가 같다. 손으로 apt- 주소를 넣으면 검수가 잡는다
const sumL = autoSummary(lw);
const ld = draftOf(ldata, '2026-11-02', sumL, [], { [sale.id]: KO });
assert.deepEqual(ld.deepLinks, { [sale.id]: KO });
assert.deepEqual(checkDraft(ld, ldata), []);
assert.ok(checkDraft({ ...ld, deepLinks: {} }, ldata).some((i) => i.includes('다시 그린')));
assert.ok(checkDraft({ ...ld, deepLinks: { [sale.id]: APT } }, ldata).some((i) => i.includes('심층 분석 글 주소가 아닙니다')));
// 「이번 주 짚어 볼 곳」(--picks, 2026-12-13)
// 옵션이 없으면(빈 값·undefined) 본문·초안이 예전과 같다 — 칸도, 단지 상자 id도 없다
for (const data of [ldata, many, { ...base, items: [long, carry] }, { ...base, items: [] }]) {
  const wk = build(data, '2026-11-02'), sum = autoSummary(wk), plain = render(wk, sum);
  assert.equal(render(wk, sum, [], {}, []), plain); assert.equal(render(wk, sum, [], {}, undefined), plain);
  const pd = draftOf(data, '2026-11-02', sum);
  assert.deepEqual(draftOf(data, '2026-11-02', sum, [], {}, []), pd); assert.deepEqual(draftOf(data, '2026-11-02', sum, [], {}, undefined), pd);
  assert.ok(!('picks' in pd) && !pd.html.includes('짚어 볼 곳') && !pd.html.includes('id="box-'));
}
const P = (o) => ({ region: '서울', district: null, kind: 'APT', units: null, ...o });
const pa = P({ id: 'pa', name: '표본 자이', district: '강남구', units: 500, phases: [{ k: 'sp', date: '2026-11-02' }, { k: 'p1', date: '2026-11-03' }, { k: 'p2', date: '2026-11-04' }, { k: 'win', date: '2026-11-10' }] });
const pb = P({ id: 'pb', name: '수원 무순위', region: '경기', district: '수원시', kind: '무순위', units: 50, phases: [{ k: 'p1', date: '2026-11-02' }] }); // 주 첫날 하루만
const pc = P({ id: 'pc', name: '수원 임의', region: '경기', district: '수원시', kind: '임의공급', units: 8, phases: [{ k: 'p1', date: '2026-10-30', end: '2026-11-02' }] }); // 앞 주부터 이어짐
const pdd = P({ id: 'pd', name: '강남 청년', district: '강남구', kind: '청년안심주택', phases: [{ k: 'p1', date: '2026-11-05', end: '2026-11-12' }] }); // 다음 주까지
const pe = P({ id: 'lh-9', name: '국민임대 예비', region: '경기', kind: '국민임대', source: 'lh', startKnown: false, phases: [{ k: 'p1', date: '2026-11-06' }] });
const pf = P({ id: 'pf', name: '표본 자이', region: '부산', district: '해운대구', units: 480, phases: [{ k: 'p1', date: '2026-11-05' }] }); // 이름이 같은 별개 공고
const pdata = { ...base, items: [pa, pb, pc, pdd, pe, pf] };
const kw = build(pdata, '2026-11-02'), picks = pickHighlights(kw);
assert.deepEqual(picks, [
  { rule: 'closing', date: '2026-11-02', ids: ['pb', 'pc'] },
  { rule: 'ongoing', ids: ['pd'] },
  { rule: 'units', ids: ['pa', 'pf', 'pb'], missing: 2 },
  { rule: 'kind', kind: '무순위', ids: ['pb'] },
  { rule: 'kind', kind: '임의공급', ids: ['pc'] },
  { rule: 'district', groups: [{ area: '경기 수원시', ids: ['pb', 'pc'] }, { area: '서울 강남구', ids: ['pa', 'pd'] }] },
]);
const ph = render(kw, autoSummary(kw), [], {}, picks);
assert.ok(ph.indexOf('이번 주 짚어 볼 곳') < ph.indexOf('이번 주 접수 단지')); // 접수 단지 표 앞
assert.ok(ph.includes('청약을 권하는 목록이 아니라'));
assert.ok(ph.includes('주 첫날인 11.02(월)에 2곳의 접수가 끝나요(이날 하루만 받는 곳 1곳, 앞 주부터 이어진 곳 1곳)'));
assert.ok(ph.includes('공급 세대수 상위 두 곳은 규모가 비슷해요') && ph.includes('세대수가 수집 자료에 없는 2곳은 비교에서 뺐어요'));
assert.ok(ph.includes('1, 2순위 청약과 달리 앞선 청약 뒤 남은 세대를') && ph.includes('. 신청 자격을 사업주체가')); // 둘째 종류 줄은 말머리 없이
assert.ok(ph.includes('(11.12(목)까지)') && /표본 자이 0\d번<\/a>\(500세대\)/.test(ph) && /표본 자이 0\d번<\/a>\(480세대\)/.test(ph)); // 이름이 같은 두 공고는 상자 번호로
// 칸 문장은 키보드 글자만(2026-12-14 사용자 규칙): 가운뎃점·「」·화살표 없이(단지명은 수집본 그대로라 뺀다)
const kbBox = (html) => pdata.items.reduce((t, it) => t.split(it.name).join(' '), (html.match(/<h2 style="font-weight:700">이번 주 짚어 볼 곳<\/h2>[\s\S]*?<\/ul>/) || [''])[0].replace(/<[^>]+>/g, ' '));
assert.deepEqual(offKeyboard(kbBox(ph)), []);
assert.ok(ph.includes('시군구로 보면') && !ph.includes('시·군·구'));
// 글 안 링크마다 그 번호 상자 제목에 id가 하나씩, 링크 없는 상자엔 id 없음
const hrefs = [...new Set([...ph.matchAll(/href="#(box-\d\d)"/g)].map((m) => m[1]))], idsIn = [...ph.matchAll(/<h3 id="(box-\d\d)"/g)].map((m) => m[1]);
assert.deepEqual(idsIn.sort(), hrefs.sort());
kw.receipt.forEach(({ it }, n) => assert.equal(ph.includes(`<h3 id="box-${String(n + 1).padStart(2, '0')}"`), hrefs.includes(`box-${String(n + 1).padStart(2, '0')}`), it.name));
// 문장은 결과에 따라 달라진다(같은 틀 반복 방지)
const lead = (items) => { const w2 = build({ ...base, items }, '2026-11-02'); return render(w2, [], [], {}, pickHighlights(w2)); };
assert.ok(lead([pa, { ...pf, units: 200 }, pb]).includes('1위가 2위의 두 배를 넘어요'));
assert.ok(lead([pa, { ...pf, region: '서울', district: '강남구', units: 300 }]).includes('상위 두 곳은 모두 서울 강남구에 있어요'));
assert.ok(lead([pb, { ...pb, id: 'pb2', name: '수원 무순위 2', units: 20 }]).includes('주 첫날인 11.02(월)에 접수가 끝나는 2곳은 모두 이날 하루만 받아요'));
assert.ok(lead([{ ...pa, units: 300 }, { ...pf, region: '경기', district: '용인시', units: 200 }, { ...pb, units: 100 }]).includes('상위 세 곳은 모두 수도권(서울, 경기, 인천)이에요'));
// 2줄 미만이면 칸 없음(옵션을 켜도 예전 본문)
const lone = { ...base, items: [P({ id: 'z', name: '혼자', kind: '행복주택', phases: [{ k: 'p1', date: '2026-11-03' }] })] };
assert.deepEqual(pickHighlights(build(lone, '2026-11-02')), []);
assert.deepEqual(draftOf(lone, '2026-11-02', ['요약'], [], {}, pickHighlights(build(lone, '2026-11-02'))), draftOf(lone, '2026-11-02', ['요약']));
// 초안에 저장 → 저장값으로 다시 그려도 같고 검수 통과. 손으로 고친 picks·남의 단지·칸만 지운 본문은 검수가 잡는다
const psum = autoSummary(kw), pdraft = draftOf(pdata, '2026-11-02', psum, [], {}, picks);
assert.deepEqual(pdraft.picks, picks);
assert.deepEqual(draftOf(pdata, pdraft.week.start, pdraft.summary, pdraft.images, pdraft.deepLinks, pdraft.picks), pdraft); // --render
assert.deepEqual(checkDraft(pdraft, pdata), []);
const swapped = structuredClone(picks); swapped[2].ids = ['pf', 'pa', 'pb'];
assert.ok(checkDraft({ ...pdraft, picks: swapped, html: draftOf(pdata, '2026-11-02', psum, [], {}, swapped).html }, pdata).some((i) => i.includes('규칙')));
const foreign = structuredClone(picks); foreign[1].ids = ['m1'];
assert.ok(checkDraft({ ...pdraft, picks: foreign }, pdata).some((i) => i.includes('이번 주 접수 단지가 아닙니다')));
assert.ok(checkDraft({ ...pdraft, picks: undefined }, pdata).some((i) => i.includes('다시 그린')));
console.log('weekly check OK');
