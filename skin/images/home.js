/* 글 목록 손질(첫 화면·카테고리·태그·검색). 짝: style.css의 「첫 화면·글 목록 새 디자인」. skin.html에서 글 목록(.rep-grid) 바로 뒤에서 부른다.
   글자는 지우거나 바꾸지 않고 span과 class·data-*만 붙인다. 돌지 않아도 제목·갈래·날짜·요약은 그대로 읽힌다. */
(function () {
  'use strict';
  var d = document;
  if (!/^tt-body-(index|category|tag|search)$/.test(d.body.id)) return;
  var KIND = { '청약일정': 'cal', '대출·정책': 'loan' };
  var NUM = /\d[\d,.]*억(?:\s?\d[\d,.]*(?:천만|백만|만)?원)?|\d[\d,.]*(?:천만|백만|천|만)?원|\d[\d.,]*(?:\s?~\s?\d[\d.,]*)?%p?|\d+곳/g;
  function span(cls, text) { var e = d.createElement('span'); e.className = cls; e.textContent = text; return e; }
  function only(e) { return e && e.childNodes.length === 1 && e.firstChild.nodeType === 3 ? e.firstChild : null; }

  // 「앞 — 뒤」 제목을 두 줄로. 줄표는 화면에서만 감춘다(글 화면 post.js와 같은 방식, class도 같다)
  function split(e) {
    var t = only(e); if (!t) return;
    var s = t.nodeValue, m = /\s[—–-]\s/.exec(s), at = m && m.index > 1 ? m.index : s.length, f = d.createDocumentFragment();
    f.appendChild(span('hm-a', s.slice(0, at)));
    if (at < s.length) {
      var sub = span('pb-sub', '');
      sub.appendChild(span('pb-vh', m[0])); sub.appendChild(d.createTextNode(s.slice(at + m[0].length)));
      f.appendChild(sub);
    }
    e.replaceChild(f, t);
  }
  // 요약: 앞의 「한 줄 팁!」은 감추고 금액·비율·곳 수만 굵게
  function summary(e) {
    var t = only(e); if (!t) return;
    var s = t.nodeValue, f = d.createDocumentFragment(), i = 0, m, tip = /^\s*한 줄 팁!\s*/.exec(s);
    if (tip) { f.appendChild(span('hm-tip', tip[0])); i = tip[0].length; }
    NUM.lastIndex = i;
    while ((m = NUM.exec(s))) { f.appendChild(d.createTextNode(s.slice(i, m.index))); f.appendChild(span('hm-num', m[0])); i = m.index + m[0].length; }
    f.appendChild(d.createTextNode(s.slice(i))); e.replaceChild(f, t);
  }
  [].forEach.call(d.querySelectorAll('.blog-main .post-grid'), function (g) {
    var kinds = {}, cards = g.querySelectorAll('.card');
    [].forEach.call(cards, function (c) {
      try {
        var cat = c.querySelector('.cat'), k = cat ? cat.textContent.trim() : '';
        c.setAttribute('data-k', KIND[k] || 'guide'); kinds[k] = 1;
        split(c.querySelector('.title'));
      } catch (e) { /* 한 줄이 틀려도 나머지는 그린다 */ }
    });
    // 한 갈래만 모인 목록(카테고리 화면)에서는 같은 갈래 이름을 되풀이하지 않는다
    if (d.body.id === 'tt-body-category' && cards.length > 1 && Object.keys(kinds).length === 1) g.classList.add('is-one');
  });
  // 첫 화면 남색 판의 「자격 확인」도 떠 있는 버튼(calc.js remote)과 같은 이름으로 센다
  d.addEventListener('click', function (e) { var a = e.target.closest && e.target.closest('.hm-check'); if (a && window.gtag) window.gtag('event', 'calc_remote_click', { from_path: location.pathname }); });
  // calendar.js가 요약을 첫 문장들로 자르며 글자를 새로 써넣으므로 그 뒤에 손질한다
  d.addEventListener('DOMContentLoaded', function () { [].forEach.call(d.querySelectorAll('.blog-main .card .summary'), summary); });
})();
