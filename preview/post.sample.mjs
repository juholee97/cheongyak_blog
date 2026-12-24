// 글 화면(skin/images/post.js + style.css 「글 화면 새 디자인」) 점검용 표본 글. 실제 발행 글의 HTML 모양(인라인 style 포함)을 그대로 흉내 낸 짧은 글로, 표 종류·예시·질문·글 끝을 한 번씩 다 담는다.
// 숫자와 문장은 모양 확인용(발행하지 않음). 보기: preview.bat → http://localhost:5178/post-sample
const TH = 'background: #f3f4f7; text-align: left; padding: 8px 10px; border-bottom: 1px solid #e3e6ec; white-space: nowrap;', TD = 'padding: 8px 10px; border-bottom: 1px solid #e3e6ec;';
const p = (t, s = '') => `<p${s ? ` style="${s}"` : ''} data-ke-size="size16">${t}</p>`;
const h2 = (id, t) => `<h2 id="${id}" style="font-weight: bold;" data-ke-size="size26">${t}</h2>`;
const h3 = (t) => `<h3 style="font-weight: bold;" data-ke-size="size23">${t}</h3>`;
const table = (heads, rows) => `<div style="overflow-x: auto;">
<table style="border-collapse: collapse; width: 100%; min-width: 560px;" data-ke-align="alignLeft">
<thead>
<tr>${heads.map((h) => `<th style="${TH}"><span style="font-weight: bold; white-space: nowrap;">${h}</span></th>`).join('\n')}</tr>
</thead>
<tbody>
${rows.map((r) => `<tr>${r.map((c) => `<td style="${TD}">${c}</td>`).join('\n')}</tr>`).join('\n')}
</tbody>
</table>
</div>`;
const TIP = `<div style="border: 1px solid #e3e6ec; border-left: 4px solid #0b4fc4; border-radius: 12px; padding: 14px 18px; margin: 16px 0; background: #f5f8fe;">
${p('한 줄 팁!', 'margin: 0 0 4px; font-size: 13px; font-weight: bold; color: #0b4fc4;')}
${p('신혼부부 특별공급 소득 기준은 3인 이하 외벌이 기준 우선공급 7,533,763원(100%), 일반공급 10,547,268원(140%) 이하이고, 맞벌이는 우선 9,040,516원(120%) 이하예요. 접수는 2026년 12월 31일 18:00까지예요.', 'margin: 0; font-weight: bold;')}
</div>`;
const SEC = [['sec-1', '외벌이 금액표'], ['sec-2', '입력값 — 공고문에서 무엇을 옮겨 넣나'], ['sec-3', '신청부터 입주까지 순서'], ['sec-4', '유형별 조건'], ['sec-5', '가격표'], ['sec-6', '계산 예시'], ['sec-7', '헷갈리기 쉬운 경우'], ['faq', '자주 묻는 질문']];
const TOC = `<div style="border: 1px solid #e3e6ec; border-radius: 12px; padding: 14px 18px; margin: 16px 0;">
${p('이 글의 순서', 'margin: 0 0 6px; font-size: 13px; font-weight: bold; color: #4b5260;')}
<ol style="margin: 0; padding-left: 20px;" data-ke-list-type="decimal">
${SEC.map(([id, t]) => `<li><a href="#${id}">${t}</a></li>`).join('\n')}
</ol>
</div>`;
const IN = 'margin: 4px 0 4px 20px;', head = (t) => p(`<span style="font-weight: bold; color: #0b4fc4;">${t}</span>`, 'margin: 16px 0 4px;');
const H = (i) => h2(SEC[i][0], SEC[i][1]);

const body = (tip) => [
  '<p><figure class="imageblock alignCenter" data-filename="thumb.png" data-origin-width="1200" data-origin-height="630"><span><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" width="1200" height="630" alt=""/></span></figure>\n</p>',
  tip,
  p('신혼부부 특별공급은 혼인 7년 이내 무주택 부부가 대상이고, 세대 월평균소득에 따라 우선공급 &rarr; 일반공급 &rarr; 추첨공급 순서로 나눠 뽑아요. 이 글은 비율이 아니라 실제 금액(원)으로 내 소득이 어느 칸에 들어가는지 확인할 수 있게 만들었어요. 실제 청약은 단지별 입주자모집공고문이 우선이에요.'),
  TOC,
  H(0), p('표의 금액 이하면 그 단계에 들어가요.'),
  table(['단계', '3인 이하', '4인', '5인'], [['우선공급<br />100% 이하', '7,533,763원', '8,802,202원', '9,326,985원'], ['일반공급<br />140% 이하', '10,547,268원', '12,323,083원', '13,057,779원'], ['맞벌이<br />160% 이하', '12,054,021원', '14,083,523원', '14,923,176원']]),
  p('기준: 표본 자료', 'font-size: 13px; color: #4b5260;'),
  H(1), table(['항목', '내용'], [['나이', '19~39세 무주택 청년'], ['자산', '3억 3,700만원 이하'], ['거주지', '신청 지역은 지원받고 싶은 지역이고 부모 거주지와 상관없어요']]),
  table(['결과', '값'], [['1회차 지분 대금', '162,525,000원'], ['월 임대료', '770,000원']]),
  table(['공고문에서 찾을 말', '계산기에 넣는 곳과 넣을 때 확인할 점'], [['주택공급가격(층별·타입별 표)', '공급가격 칸에 원 단위로 넣고 발코니 확장비는 빼요'], ['회차별 취득 비율', '회차 칸에 %로 넣어요']]),
  H(2), table(['단계', '할 일', '기한'], [['1단계 신청', 'LH청약플러스에서 인터넷으로 신청', '2026-12-31 18:00'], ['2단계 서류', '대상자로 안내받으면 서류를 내요', '안내 뒤 7일'], ['3단계 계약', '집을 찾아 권리분석을 받고 계약해요', '물색 기간 안']]),
  H(3), table(['유형', '소득', '자산과 자동차', '근거'], [['국민임대', '도시근로자 월평균소득 70% 이하이고 1인 가구는 90%, 2인 가구는 80%까지 봐요', '총자산 3억 3,700만원 이하이고 자동차는 3,803만원 이하인 차 한 대까지 인정해요', '공공주택 특별법 시행규칙 별표 4'], ['행복주택', '대학생은 본인과 부모 소득을 더해 100% 이하, 청년은 본인 소득만 100% 이하로 봐요', '대학생은 1억 800만원 이하이고 차가 없어야 하며 청년은 2억 5,100만원까지예요', '공공주택 특별법 시행규칙 별표 5']]),
  H(4), table(['타입', '1층', '2층', '3층', '4층', '5층 이상'], [['59A', '650,100,000원', '656,600,000원', '663,100,000원', '669,600,000원', '677,500,000원'], ['84B', '890,100,000원', '899,000,000원', '907,900,000원', '916,800,000원', '926,000,000원']]),
  H(5), head('예 1. 월급 700만원 외벌이 3인 가구'), p('1단계: 7,000,000원 ÷ 7,533,763원 = 92.9%', IN), p('<span style="font-weight: bold; color: #0a7a5c;">우선공급에 들어가요</span>', IN),
  head('예 2. 월급 1,100만원 외벌이 3인 가구'), p('1단계: 11,000,000원 ÷ 7,533,763원 = 146%', IN), p('<span style="font-weight: bold; color: #b3261e;">일반공급 기준을 넘어 추첨으로 가요</span>', IN),
  H(6), p('졸업한 지 2년이 지났어도 19~39세라면 "19~39세 청년"으로 신청할 수 있어요. 졸업 또는 중퇴 후 2년 이내라는 기준은 취업준비생에 붙는 조건이에요.'), p('기초생활수급이라고 모두 1순위는 아니에요. 공고 문답은 생계, 의료, 주거급여 수급자만 1순위라고 안내해요.'), p('지원받고 싶은 지역은 한 곳만 골라 신청해요. 지역을 달리해 두 번 신청하면 지역별 중복 신청이라 신청이 전부 무효가 돼요.'),
  H(7), h3('Q. 2순위도 지금 신청할 수 있나요?'), p('지금 열린 공고는 1순위 수시모집이에요.'), h3('Q. 어디서 신청하나요?'), p('LH청약플러스에서 인터넷으로만 신청해요.'),
  `<h2 style="font-weight: bold;" data-ke-size="size26">함께 보면 좋은 글</h2>\n<ul style="list-style-type: disc;" data-ke-list-type="disc">\n<li><a href="/post">행복주택 자격 조건 총정리(2026년) - 청년, 신혼부부 소득, 자산</a></li>\n<li><a href="/post">청약통장 순위 조건 — 지역별 예치금</a></li>\n</ul>`,
  p('출처(확인일 2026-12-24): <a href="https://www.applyhome.co.kr/" target="_blank" rel="noopener">청약홈</a>, <a href="https://www.law.go.kr/" target="_blank" rel="noopener">국가법령정보센터</a>. 제도 요건 정리이며 청약 권유가 아닙니다.', 'font-size: 13px; color: #4b5260;'),
  p('청약 일정은 입주자모집공고 기준이며 사업주체 사정에 따라 변경될 수 있습니다. 신청 전 반드시 청약홈의 입주자모집공고를 확인하세요.', 'font-size: 13px; color: #4b5260;'),
].filter(Boolean).join('\n');

export const SAMPLE = body(TIP), SAMPLE_NOTIP = body('');
export const NOTICE = [p('방명록 답글이 늦을 수 있어요. 급한 문의는 해당 기관에 직접 확인하세요.'), h3('바뀐 점'), '<ul style="list-style-type: disc;" data-ke-list-type="disc">\n<li>달력에 LH 임대 공고를 더했어요.</li>\n<li>글 화면을 다시 그렸어요.</li>\n</ul>', table(['날짜', '내용'], [['2026-12-24', '글 화면 새 디자인']])].join('\n');

// 티스토리가 스킨 CSS보다 먼저 넣는 본문 CSS 가운데 글 모양에 영향이 큰 두 가지(문단 여백 0, 그림 틀)
export const TISTORY_CSS = '<style>.tt_article_useless_p_margin p { padding-top: 0 !important; padding-bottom: 0 !important; margin-top: 0 !important; margin-bottom: 0 !important; } figure.imageblock { display: table; margin: 0 auto 20px; }</style>\n';
// 티스토리가 본문에 씌우는 틀: 광고 자리 + 안쪽 contents_style + 공감 줄 + 카테고리의 다른 글
export const wrap = (html, { cat } = {}) => `<ins class="adsbygoogle" style="margin:50px 0; display:block;"></ins>
<div class="tt_article_useless_p_margin contents_style">${html}</div>
<div class="container_postbtn"><button type="button">공감</button></div>${cat ? `
<div class="another_category another_category_color_gray"><h4>'<a href="/category">${cat}</a>' 카테고리의 다른 글</h4><table><tr><th><a href="/post">지분적립형 계산 기준(2026년) — 회차별 지분 대금</a>&nbsp;&nbsp;<span>(0)</span></th><td>2026.11.15</td></tr></table></div>` : ''}`;
