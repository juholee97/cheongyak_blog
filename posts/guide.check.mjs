// 기준 시점 표기 정리 자체 점검: node posts/guide.check.mjs
import assert from 'node:assert/strict';
import { undate, render, checkKeyboard, checkNotes } from './guide.mjs';
const d = { checked: '2026-10-23', title: '디딤돌대출 조건 총정리(2026년 10월 기준) — 소득', thumbStats: [['2026년 10월 금리', '연 2%']], intro: ['(2026년 10월 1일 시행) 규정, 2026년 10월 기준 한도'], sections: [] };
const nov = undate(d, '2026-11-03 19:00');
assert.equal(nov.title, '디딤돌대출 조건 총정리(2026년) — 소득');
assert.equal(nov.thumbStats[0][0], '고시 금리');
assert.equal(nov.intro[0], '(2026년 10월 1일 시행) 규정, 2026년 기준 한도'); // 법령 시행일은 그대로
assert.equal(undate(d, '2026-10-30 08:00').title, d.title); // 확인한 달에 나가면 그대로
// 키보드 글자만(keyboardOnly, 2026-12-14): 플래그가 있을 때만 본문 글자를 막고, 렌더가 붙이는 글자(출처 구분점·※·관련 글 제목)도 키보드 글자로
const g = { checked: '2026-12-14', answer: '답', intro: ['서론'], sections: [{ h: '소제목', notes: ['문단', { t: '예시 A: 가정', bold: true, color: 'brand' }, { t: '1단계: 확인', depth: 1 }, { t: '결과: 가능', depth: 1, bold: true, color: 'receipt' }] }], sources: [{ name: '출처1', url: 'https://a' }, { name: '출처2', url: 'https://b' }], related: [{ title: '다른 글(2026년) — 청년·신혼', url: 'https://c' }] };
const plain = render(g), kbd = render({ ...g, keyboardOnly: true });
assert.ok(plain.includes(' · ') && plain.includes('※ ') && plain.includes('다른 글(2026년) — 청년·신혼')); // 플래그 없으면 예전 그대로
assert.ok(!kbd.includes('·') && !kbd.includes('※') && kbd.includes('다른 글(2026년) - 청년, 신혼'));
assert.ok(kbd.includes('<p style="margin:4px 0 4px 20px">1단계: 확인</p>') && kbd.includes('<p><span style="font-weight:700;color:#0b4fc4">예시 A: 가정</span></p>'));
assert.deepEqual(checkKeyboard({ ...g, keyboardOnly: true }), []);
assert.equal(checkKeyboard({ ...g, keyboardOnly: true, intro: ['① 신청 → 선정·계약'] }).length, 3); // ① → · 세 글자
assert.deepEqual(checkNotes(g), []);
assert.equal(checkNotes({ sections: [{ h: 'x', notes: [{ t: 'a', color: 'pink', depth: 5 }] }] }).length, 2);
console.log('ok');
