/* 우리의 청약달력 글 화면(시안 B: 칸이 나뉜 안내 화면)
   하는 일: 본문을 읽어 종류별 class를 붙이고 h2 칸마다 section으로 묶는다. 글자는 지우거나 바꾸지 않는다(본문 textContent 그대로).
   새로 보이는 글자(칸 이름 반복, 단추 이름, 오른쪽 순서 판)는 data-* + CSS content와 aria-label로만 넣는다.
   본문 바로 뒤에서 돌아도(calc.js보다 먼저), 문서 끝에서 돌아도(calc.js보다 나중) 된다. 단계마다 따로 막아 하나가 실패해도 나머지는 돈다. */
(function () {
  'use strict';
  var d = document, post = d.querySelector('#tt-body-page .post'), body = post && post.querySelector('.post-body');
  if (!body || post.classList.contains('pb')) return;
  var C = [].filter.call(body.children, function (e) { return e.classList.contains('contents_style'); })[0] || body;
  var arr = function (x) { return [].slice.call(x); };
  var qa = function (s, r) { return arr((r || C).querySelectorAll(s)); };
  var safe = function (f) { try { f(); } catch (e) { if (window.console) console.warn('[post.js]', e); } };
  var txt = function (e) { return (e.textContent || '').replace(/\s+/g, ' ').trim(); };
  var sty = function (e) { return (e.getAttribute && e.getAttribute('style')) || ''; };
  function el(tag, cls, text) { var e = d.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function texts(e) { var w = d.createTreeWalker(e, 4), out = [], n; while ((n = w.nextNode())) out.push(n); return out; }
  // 글자 폭 어림(em): 한글 1, 숫자·영문 .56, 빈칸·문장부호 .3 — 화면을 재지 않고 표 모양을 고르려고
  function em(s) { var w = 0; for (var i = 0; i < s.length; i++) { var c = s.charCodeAt(i); w += c > 0x2e7f ? 1 : /[0-9a-zA-Z%]/.test(s[i]) ? 0.58 : 0.32; } return w; }

  /* 「앞 — 뒤」 제목: 뒤쪽을 span.pb-sub로(줄표는 화면에서만 감춘다) */
  function splitDash(e) {
    if (e.children.length > 1) return;
    var t = texts(e).filter(function (n) { return n.nodeValue.trim(); })[0], m = t && /\s[—–-]\s/.exec(t.nodeValue);
    if (!m || m.index < 2) return;
    var s = t.nodeValue, sub = el('span', 'pb-sub'), f = d.createDocumentFragment();
    f.appendChild(d.createTextNode(s.slice(0, m.index)));
    sub.appendChild(el('span', 'pb-vh', m[0])); sub.appendChild(d.createTextNode(s.slice(m.index + m[0].length)));
    f.appendChild(sub); t.parentNode.replaceChild(f, t);
    return sub;
  }

  /* 긴 문단: 문장 두셋씩 끊어 span.pb-s(블록)로. 태그가 든 문단은 건드리지 않는다 */
  function sentences(s) { return s.match(/[\s\S]*?[다요죠]\.(?=\s|$)\s*|[\s\S]+$/g) || [s]; }
  function chunk(p, min) {
    if (p.children.length || p.childNodes.length !== 1) return;
    var parts = sentences(p.textContent), groups = [], cur = '';
    parts.forEach(function (x) { cur += x; if (em(cur) >= min) { groups.push(cur); cur = ''; } });
    if (cur) { if (groups.length && em(cur) < 12) groups[groups.length - 1] += cur; else groups.push(cur); }
    if (groups.length < 2) return;
    p.textContent = '';
    groups.forEach(function (g) { p.appendChild(el('span', 'pb-s', g)); });
  }

  /* 답 안의 금액·비율·날짜 */
  var NUM = /\d[\d,.]*[조억](?:\s?\d[\d,.]*(?:천만|백만|천|만)?(?=원))?원?|\d[\d,.]*(?:천만|백만|천|만)?원|\d[\d.,]*(?:\s?~\s?\d[\d.,]*)?%p?|\d{4}년\s?\d{1,2}월(?:\s?\d{1,2}일)?(?:\s\d{1,2}:\d{2})?|\d{4}[.-]\s?\d{1,2}[.-]\s?\d{1,2}\.?|\d{1,2}월\s?\d{1,2}일|(?:[01]\d|2[0-3]):[0-5]\d(?![\d:])/g;
  function mark(e, re) {
    texts(e).forEach(function (t) {
      var s = t.nodeValue, f = d.createDocumentFragment(), i = 0, m, hit = 0;
      re.lastIndex = 0;
      while ((m = re.exec(s))) {
        var a = m.index, prev = s.slice(Math.max(0, a - 2), a);
        if (/%/.test(m[0]) && /[원억]\($/.test(prev)) continue;   // 「7,533,763원(100%)」은 금액만
        if (/^\d\d:/.test(m[0]) && /[\d:]$/.test(prev)) continue;  // 「30:20:50」은 시각이 아님
        f.appendChild(d.createTextNode(s.slice(i, a))); f.appendChild(el('span', 'pb-num', m[0])); i = a + m[0].length; hit++;
      }
      if (hit) { f.appendChild(d.createTextNode(s.slice(i))); t.parentNode.replaceChild(f, t); }
    });
  }

  // 글꼴이 온 뒤에 돈다(이미 있으면 바로). 느린 회선에서 글꼴이 바뀌며 줄이 다시 나뉠 때, 따로 싼 숫자가 줄 끝에서 줄 앞으로 뛰는 것이 화면 밀림(CLS)으로 잡힌다
  function afterFont(f) {
    var g = function () { safe(f); }, fs = d.fonts, need = ['400 16px Pretendard', '500 17px Pretendard', '600 18px Pretendard', '800 17px Pretendard'];
    if (!fs || !fs.load || !window.Promise || need.every(function (x) { return fs.check(x, '가1'); })) return g();
    Promise.all(need.map(function (x) { return fs.load(x, '가1'); })).then(g, g);
  }

  /* ---------- 1. 글머리 ---------- */
  var title = post.querySelector('.post-title'), answer, toc;
  safe(function () { var s = title && splitDash(title); if (s) afterFont(function () { mark(s, /\d+곳/g); }); });
  safe(function () { // 날짜 줄의 시각은 화면에서만 감춘다
    var t = texts(post.querySelector('.post-meta')).filter(function (n) { return n.nodeValue.trim(); })[0], m = t && /\s\d{1,2}:\d{2}\s*$/.exec(t.nodeValue);
    if (!m) return;
    t.nodeValue = t.nodeValue.slice(0, m.index); t.parentNode.insertBefore(el('span', 'pb-vh', m[0]), t.nextSibling);
  });

  arr(C.children).forEach(function (e) {
    if (e.tagName !== 'DIV') return;
    if (!answer && /^한 줄 (팁|답)/.test(txt(e))) answer = e;
    else if (!toc && e.querySelector('ol a[href^="#"]')) toc = e;
  });
  safe(function () {
    if (!answer) { post.classList.add('pb-noans'); return; }
    answer.classList.add('pb-ans');
    var p = answer.lastElementChild;
    chunk(p, 16); afterFont(function () { mark(p, NUM); });
  });
  // 글머리와 답 사이에 광고가 끼었나(없으면 한 판으로 잇는다)
  safe(function () {
    var first = body.querySelector('ins.adsbygoogle, .ad-slot, iframe');
    if (first && !C.contains(first) && (first.compareDocumentPosition(C) & 4)) post.classList.add('pb-split');
  });

  /* ---------- 2. h2 칸 묶기 ---------- */
  var secs = [], lead, tail;
  safe(function () {
    var cur = null, seenH2 = false;
    arr(C.childNodes).forEach(function (n) {
      var isEl = n.nodeType === 1;
      if (isEl && (n === answer || n === toc || /(^|\s)cy-/.test(n.className || ''))) { cur = null; return; }
      if (isEl && !seenH2 && n.tagName === 'FIGURE' && /thumb/.test(n.getAttribute('data-filename') || '')) { n.classList.add('pb-thumb'); return; }
      if (isEl && n.tagName === 'H2') {
        seenH2 = true;
        cur = el('section', 'pb-sec'); C.insertBefore(cur, n); cur.appendChild(n);
        secs.push({ box: cur, h2: n, name: txt(n) }); return;
      }
      if (isEl && seenH2 && cur !== tail && n.tagName === 'P' && /font-size: ?1[34]px/.test(sty(n)) && /^(출처|※|\* |청약 일정은 입주자모집공고)/.test(txt(n))) {
        tail = cur = el('section', 'pb-tail'); C.insertBefore(cur, n);
      }
      if (!cur) {
        if (!isEl || !(txt(n) || n.querySelector('img,table') || n.tagName === 'IMG')) return;
        cur = el('section', seenH2 ? 'pb-sec' : 'pb-lead'); if (!seenH2) lead = lead || cur; C.insertBefore(cur, n);
      }
      cur.appendChild(n);
    });
    secs.forEach(function (s) {
      splitDash(s.h2);
      if (/자주 묻는 질문/.test(s.name)) s.box.classList.add(s.kind = 'pb-faq');
      else if (/^함께 보면/.test(s.name)) s.box.classList.add(s.kind = 'pb-rel');
      var cards = arr(s.box.children).filter(function (e) { return e.tagName === 'DIV' && e.querySelector('h3'); });
      if (cards.length) { s.box.classList.add('pb-open'); cards.forEach(function (e) { e.classList.add('pb-card'); }); }
    });
  });

  /* ---------- 3. 계산기: calc.js가 나중에 첫 h2 앞에 끼워 넣으면 도입과 순서 상자 사이로 되돌린다 ---------- */
  safe(function () {
    if (!secs.length || !window.MutationObserver) return;
    var home = secs[0].box;
    var mo = new MutationObserver(function () {
      arr(home.children).forEach(function (n) { if (/(^|\s)cy-(calc|live)/.test(n.className || '')) C.insertBefore(n, toc || home); });
    });
    mo.observe(home, { childList: true });
  });

  /* ---------- 4. 표 ---------- */
  var META = /^(근거|비고|시행|적용|효력|상태|기한|조건|주의|기간|누가|기준|안내|언제|어디|이용기간|시작일|지정|필요한|기본값|대신|판단|분야|추가)/;
  function lines(c) { // 칸을 <br>로 나눈 글자 줄
    var out = [''], w = d.createTreeWalker(c, 5), n;
    while ((n = w.nextNode())) { if (n.nodeType === 3) out[out.length - 1] += n.nodeValue; else if (n.tagName === 'BR') out.push(''); }
    return out.map(function (s) { return s.replace(/\s+/g, ' ').trim(); }).filter(Boolean);
  }
  function blockLines(c) { // <br>로 나뉜 줄을 span.pb-l로
    var only = arr(c.childNodes).filter(function (n) { return n.nodeType === 1 || n.nodeValue.trim(); });
    if (only.length === 1 && only[0].tagName === 'SPAN' && only[0].querySelector('br')) return blockLines(only[0]);
    if (!arr(c.children).some(function (x) { return x.tagName === 'BR'; })) return;
    var cur = null;
    arr(c.childNodes).forEach(function (n) {
      if (n.nodeType === 1 && n.tagName === 'BR') { cur = null; return; }
      if (!cur) { cur = el('span', 'pb-l'); c.insertBefore(cur, n); }
      cur.appendChild(n);
    });
  }
  function softBreaks(c) { // 붙여 쓴 긴 말(가운뎃점·괄호)에 줄바꿈 자리
    texts(c).forEach(function (t) {
      var parts = t.nodeValue.replace(/([·,/~+:→)\]])(?![\d·,.)\s]|$)/g, '$1\u0001').replace(/(\S)(?=[(\[])/g, '$1\u0001').split('\u0001');
      if (parts.length < 2) return;
      var f = d.createDocumentFragment();
      parts.forEach(function (x, i) { if (i) f.appendChild(d.createElement('wbr')); f.appendChild(d.createTextNode(x)); });
      t.parentNode.replaceChild(f, t);
    });
  }
  function roles(t) { // display를 바꾸면 표 의미가 사라져 다시 적어 준다
    t.setAttribute('role', 'table');
    qa('thead,tbody', t).forEach(function (x) { x.setAttribute('role', 'rowgroup'); });
    qa('tr', t).forEach(function (x) { x.setAttribute('role', 'row'); });
    qa('th', t).forEach(function (x) { x.setAttribute('role', x.closest('thead') ? 'columnheader' : 'rowheader'); });
    qa('td', t).forEach(function (x) { x.setAttribute('role', 'cell'); });
  }
  var CIRC = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫';
  function kindOf(t) {
    var heads = qa('thead th', t).map(function (h) { return lines(h).join(' '); });
    var rows = qa('tbody tr', t).map(function (r) { return arr(r.cells); });
    if (!rows.length) return;
    var n = Math.max.apply(null, rows.map(function (r) { return r.length; })), info = { heads: heads, rows: rows, n: n };
    var maxOf = function (i) { return Math.max.apply(null, rows.map(function (r) { return r[i] ? Math.max.apply(null, lines(r[i]).map(em).concat(0)) : 0; })); };
    var sumOf = function (i) { return Math.max.apply(null, rows.map(function (r) { return r[i] ? em(lines(r[i]).join(' ')) : 0; })); };
    if (!heads.length) {
      info.kind = rows.length === 1 && n >= 2 && /border-top/.test(sty(rows[0][0])) ? 'stat' : n <= 2 ? 'kv' : 'grid';
      if (info.kind === 'kv') info.mod = 'side';
      return info;
    }
    if (/^이번 주 접수/.test(heads[0])) { info.kind = 'list'; return info; }
    var numbered = rows.filter(function (r) { return /^(\d+단계|[①-⑫])\s*\S/.test(txt(r[0])); }).length;
    if (/^(단계|순서)/.test(heads[0]) && n <= 3 && numbered >= rows.length * 0.6 && rows.length > 2) { info.kind = 'step'; return info; }
    if (n === 2) {
      var L = maxOf(0), V = sumOf(1);
      info.kind = 'kv';
      info.mod = V <= 10 && L <= 14 ? 'fig' : L <= 6.4 ? 'side' : 'stack';
      if (/^(항목|구분|요건|경우|상황|확인할 것|할 일|단계|순서|순위|규칙|칸|주제|용어)$/.test(heads[0]) && /^(내용|기준|공고 기준|운용지침 기준|처리|조건|뜻|결과|요약|기준과 내용|적용|대상|어디서)$/.test(heads[1])) info.plain = true;
      return info;
    }
    if (n >= 6) { info.kind = 'wide'; return info; }
    var need = 0; for (var i = 1; i < n; i++) need += sumOf(i);
    var tall = need * 14 / (330 - Math.min(maxOf(0) * 14 + 12, 92)), meta = heads.slice(1).some(function (h) { return META.test(h); });
    info.kind = tall > (meta ? 3.4 : 7) ? 'rec' : 'grid';
    return info;
  }
  function numeric(s) { return /^[△(]?[\d,.\s]+(원|만원|천만원|억원|%|%p|점|세대|회|년|명|㎡|m²)?\)?(\s(이하|이상|초과|미만|이내))?$/.test(s) || /^(같음|동일|[—-])$/.test(s); }
  safe(function () {
    qa('table').forEach(function (t) {
      if (t.closest('[class^="cy-"],[class*=" cy-"]')) return;
      var k = kindOf(t); if (!k) return;
      t.classList.add('pb-t', 'pb-' + k.kind); if (k.mod) t.classList.add('pb-' + k.mod); if (k.plain) t.classList.add('pb-plain');
      t.classList.add('pb-c' + k.n);
      if (k.kind === 'wide') t.parentNode.classList.add('pb-slide');
      k.rows.forEach(function (r) {
        r.forEach(function (c, i) {
          var s = txt(c);
          if (/^[—-]$/.test(s)) c.classList.add('pb-nil');
          if (i && k.heads[i]) c.setAttribute('data-h', k.heads[i]);
          if (i && (k.kind === 'grid' || k.kind === 'wide' || k.kind === 'rec') && numeric(k.n > 3 ? (lines(c)[0] || '').replace(/\s(이하|이상|초과|미만|이내)$/, '\u0001') : lines(c)[0] || '')) c.classList.add('pb-n');
          if (k.kind === 'kv' && i && em(s) <= 18) c.classList.add('pb-b');
          blockLines(c); softBreaks(c);
          if (!i && k.kind === 'grid') arr(c.querySelectorAll('.pb-l')).forEach(function (l) { if (em(txt(l)) <= 5.2) l.classList.add('pb-nw'); }); // 「100% 이하」 같은 짧은 둘째 줄은 안 끊는다
        });
        if (k.kind === 'step') {
          var tn = texts(r[0]).filter(function (x) { return x.nodeValue.trim(); })[0], m = tn && /^\s*(\d+)단계\s*|^\s*([①-⑫])\s*/.exec(tn.nodeValue);
          if (m) {
            var no = el('span', 'pb-no', m[0]); no.setAttribute('data-n', m[1] || CIRC.indexOf(m[2]) + 1);
            tn.nodeValue = tn.nodeValue.slice(m[0].length); tn.parentNode.insertBefore(no, tn);
          }
          r.forEach(function (c, i) { if (i && k.n === 3 && META.test(k.heads[i])) c.classList.add('pb-m'); if (i && /^(할 일|하는 일|내용)/.test(k.heads[i])) c.removeAttribute('data-h'); });
        }
      });
      if (k.kind === 'grid') { // 값 칸이 거의 숫자면 오른쪽 맞춤
        var vals = [], n = 0;
        k.rows.forEach(function (r) { r.slice(1).forEach(function (c) { vals.push(c); if (c.classList.contains('pb-n')) n++; }); });
        if (vals.length && n >= vals.length * 0.75) t.classList.add('pb-right');
      }
      qa('thead th', t).forEach(softBreaks);
      if (k.kind !== 'grid' && k.kind !== 'wide' && k.kind !== 'stat') roles(t);
    });
  });

  /* ---------- 5. 예시 묶음: 파란 굵은 한 줄 + 들여쓴 줄들 ---------- */
  safe(function () {
    var isHead = function (p) { var s = p.children.length === 1 && p.children[0]; return p.tagName === 'P' && s && s.tagName === 'SPAN' && /#0b4fc4/.test(sty(s)) && txt(s) === txt(p); };
    var isIn = function (p) { return p && p.tagName === 'P' && /margin:[^;]*\d+px 0 \d+px 20px|margin: 4px 0 4px \d+px/.test(sty(p)); };
    var last = null;
    qa('.pb-sec > p').forEach(function (p) {
      if (!isHead(p) || !isIn(p.nextElementSibling)) return;
      var box = el('div', 'pb-ex'), n = p.nextSibling, res = null;
      if (!(last && last.nextElementSibling === p)) { last = el('div', 'pb-exs'); p.parentNode.insertBefore(last, p); }
      p.classList.add('pb-ex-h'); last.appendChild(box); box.appendChild(p);
      while (n && (n.nodeType !== 1 || isIn(n))) {
        var next = n.nextSibling;
        if (n.nodeType === 1) {
          var c = n.querySelector('span'), look = c ? sty(c) : '';
          if (/#0a7a5c|#b3261e/.test(look)) { res = el('div', 'pb-ex-r ' + (/#0a7a5c/.test(look) ? 'pb-yes' : 'pb-no-r')); box.appendChild(res); }
          else {
            var t = n.childNodes.length === 1 && n.firstChild.nodeType === 3 && n.firstChild, m = t && /^(?:\d+단계|방법 \d+(?:\([^)]*\))?):\s/.exec(t.nodeValue);
            if (m) { t.nodeValue = t.nodeValue.slice(m[0].length); n.insertBefore(el('span', 'pb-k', m[0]), t); n.classList.add('pb-ex-l'); }
            else if (/ 40px/.test(sty(n))) n.classList.add('pb-ex-n');
          }
        }
        (res || box).appendChild(n); n = next;
      }
    });
  });

  /* ---------- 6. 문단 ---------- */
  safe(function () { // 설명 문단이 셋 넘게 이어지면(헷갈리기 쉬운 경우 등) 첫 문장을 굵게, 문단 사이에 가는 선
    secs.forEach(function (s) {
      var run = [], close = function () {
        if (run.length > 2 && run.filter(function (p) { return p.textContent.length > 48; }).length > run.length / 2) run.forEach(function (p, i) {
          var a = sentences(p.textContent), first = a[0];
          if (first.length > 72 || /^[^:.]{2,14}:\s/.test(first)) return;
          p.classList.add('pb-pt'); p.textContent = ''; p.appendChild(el('span', 'pb-s pb-first', first));
          if (a.length > 1) p.appendChild(el('span', 'pb-s', a.slice(1).join('')));
        });
        run = [];
      };
      if (s.kind) return;
      arr(s.box.children).concat(null).forEach(function (e) {
        if (e && e.tagName === 'P' && !sty(e) && !e.children.length && txt(e)) run.push(e); else close();
      });
    });
  });
  safe(function () {
    if (lead) arr(lead.children).forEach(function (p, i) { if (p.tagName === 'P' && !sty(p)) chunk(p, 34); });
    qa('.pb-sec > p').forEach(function (p) {
      if (sty(p) || p.children.length || p.childNodes.length !== 1) return;
      var t = p.firstChild, m = /^([^:.]{2,14}):\s/.exec(t.nodeValue), k;
      if (m && !/^예/.test(m[1])) { k = el('span', 'pb-lab', m[0]); t.nodeValue = t.nodeValue.slice(m[0].length); }
      if (em(t.nodeValue) > 85) chunk(p, 40);
      if (k) p.insertBefore(k, p.firstChild);
    });
  });

  afterFont(function () { // 날짜(2024-06-19)와 「70%입니다」가 줄 끝에서 갈라지지 않게
    qa('p').forEach(function (p) {
      if (p.closest('[class^="cy-"],[class*=" cy-"]') || /^출처/.test(txt(p))) return; // 출처 줄은 8번이 따로 나눈다
      texts(p).forEach(function (t) {
        var s = t.nodeValue, re = /\d{4}-\d{2}-\d{2}|\d[\d.,]*%p?[가-힣]{1,5}/g, f = d.createDocumentFragment(), i = 0, m, hit = 0;
        while ((m = re.exec(s))) { f.appendChild(d.createTextNode(s.slice(i, m.index))); f.appendChild(el('span', 'pb-nw', m[0])); i = m.index + m[0].length; hit = 1; }
        if (hit) { f.appendChild(d.createTextNode(s.slice(i))); t.parentNode.replaceChild(f, t); }
      });
    });
  });

  /* ---------- 7. 자주 묻는 질문 ---------- */
  safe(function () {
    qa('.pb-faq > h3').forEach(function (h) {
      var box = el('div', 'pb-qa'), n = h.nextSibling;
      h.parentNode.insertBefore(box, h); box.appendChild(h);
      while (n && !(n.nodeType === 1 && /^H[23]$/.test(n.tagName))) { var x = n.nextSibling; box.appendChild(n); n = x; }
      var t = texts(h)[0], m = t && /^\s*Q\.\s*/.exec(t.nodeValue);
      if (m) { t.nodeValue = t.nodeValue.slice(m[0].length); t.parentNode.insertBefore(el('span', 'pb-q', m[0]), t); }
    });
  });

  /* ---------- 8. 글 끝 ---------- */
  safe(function () {
    qa('.pb-rel li a').forEach(splitDash);
    qa('.another_category th a:first-child', post).forEach(splitDash);
    if (!tail) return;
    arr(tail.children).forEach(function (p) {
      if (!/^출처/.test(txt(p)) || !p.querySelector('a')) return;
      p.classList.add('pb-src');
      arr(p.childNodes).forEach(function (n) {
        if (n.nodeType !== 3) return;
        var s = n.nodeValue, first = !n.previousSibling, lastN = !n.nextSibling, m = /^[\s·,.]*/.exec(s)[0], rest = s.slice(m.length), f = d.createDocumentFragment();
        if (!first && m) f.appendChild(el('span', 'pb-gone', m));
        if (first) f.appendChild(el('span', 'pb-src-h', s)); else if (rest) f.appendChild(el('span', lastN ? 'pb-src-n' : 'pb-src-h', rest));
        p.replaceChild(f, n);
      });
    });
    if (/입주자모집공고를 확인/.test(txt(tail))) post.classList.add('pb-dup'); // 본문에 같은 안내가 있으면 스킨의 ※ 안내는 감춘다
  });

  /* ---------- 9. 순서 상자(휴대폰: 넷까지 보이고 펼치기) + 오른쪽 순서 판(PC) ---------- */
  safe(function () {
    if (!toc) return;
    toc.classList.add('pb-toc');
    qa('li a', toc).forEach(splitDash);
    var n = qa('li', toc).length;
    if (n < 6) return;
    toc.classList.add('pb-short');
    var b = el('button', 'pb-more'); b.type = 'button';
    var set = function (open) {
      toc.classList.toggle('pb-short', !open); b.setAttribute('aria-expanded', String(open));
      b.setAttribute('data-t', open ? '접기' : n + '개 모두 보기'); b.setAttribute('aria-label', open ? '순서 접기' : '순서 ' + n + '개 모두 보기');
    };
    set(false); b.addEventListener('click', function () { set(toc.classList.contains('pb-short')); });
    toc.appendChild(b);
  });
  safe(function () {
    var list = secs.filter(function (s) { return s.kind !== 'pb-rel'; }), main = d.querySelector('.blog-main'), blog = d.querySelector('#blog');
    if (list.length < 2 || !main || !blog) return;
    var nav = el('nav', 'pb-rail'), ol = el('ol'); nav.setAttribute('aria-label', '이 글의 순서'); nav.setAttribute('data-t', '이 글의 순서');
    list.forEach(function (s, i) {
      if (!s.h2.id) s.h2.id = 'pb-' + (i + 1);
      var li = el('li'), a = el('a'); a.href = '#' + s.h2.id; a.setAttribute('data-t', s.name.split(/\s[—–-]\s/)[0]); a.setAttribute('aria-label', s.name);
      a.addEventListener('click', function (ev) { ev.preventDefault(); s.h2.scrollIntoView(); if (window.history && history.replaceState) try { history.replaceState(null, '', '#' + s.h2.id); } catch (e) { /* file: */ } s.h2.tabIndex = -1; s.h2.focus({ preventScroll: true }); }); // <base>가 있어도 이 글 안에서 움직이게
      li.appendChild(a); ol.appendChild(li); s.link = a;
    });
    nav.appendChild(ol); main.parentNode.insertBefore(nav, main.nextSibling); blog.classList.add('pb-two');
    if (!window.IntersectionObserver) return;
    var on = null, seen = [];
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { seen[e.target.pbI] = e.isIntersecting; });
      var i = seen.indexOf(true);
      if (i < 0) list.forEach(function (x, k) { if (x.box.getBoundingClientRect().top < window.innerHeight * 0.4) i = k; }); // 칸 밖(글머리·글 끝)이면 바로 앞에 지나온 칸
      if (i < 0) { if (on) on.removeAttribute('aria-current'); on = null; return; }
      if (on) on.removeAttribute('aria-current'); on = list[i].link; on.setAttribute('aria-current', 'true');
    }, { rootMargin: '-20% 0px -60% 0px' });
    list.forEach(function (s, i) { s.box.pbI = i; io.observe(s.box); });
  });

  post.classList.add('pb');
  d.documentElement.classList.add('pb-on');

  /* 마지막 안전망: 그래도 화면보다 넓은 표가 있으면 13px로 줄이고, 그래도 넓으면 글자 사이에서 끊는다 */
  safe(function () {
    var fit = function () { qa('.pb-grid,.pb-rec,.pb-kv').forEach(function (t) { var w = t.parentNode.clientWidth; if (!w || t.scrollWidth <= w + 1) return; t.classList.add('pb-tight'); if (t.scrollWidth > w + 1) t.classList.add('pb-any'); }); };
    if (window.requestAnimationFrame) requestAnimationFrame(fit); else fit();
  });
})();
