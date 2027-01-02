// fetch.mjs 필드 매핑 자체 점검 (API 키 없이 실행)
import assert from 'node:assert/strict';
import { withCheckedDeadline, regionOf, ymd, toItem, pricePerPyeong } from './fetch.mjs';

assert.equal(regionOf('서울'), '서울');
assert.equal(regionOf('서울특별시'), '서울');
assert.equal(regionOf('충청북도'), '충북');
assert.equal(regionOf('전북특별자치도'), '전북');
assert.equal(regionOf('경상남도'), '경남');
assert.equal(regionOf('강원특별자치도'), '강원');
assert.equal(regionOf(''), null);

assert.equal(ymd('20261005'), '2026-10-05');
assert.equal(ymd('2026-10-05'), '2026-10-05');
assert.equal(ymd(null), null);

const apt = toItem({
  HOUSE_MANAGE_NO: '2026000123', PBLANC_NO: '2026000123', HOUSE_NM: ' 래미안 원펜타스 2차 ',
  SUBSCRPT_AREA_CODE_NM: '서울', HSSPLY_ADRES: '서울특별시 서초구 반포동 1-1', TOT_SUPLY_HSHLDCO: '641',
  SPSPLY_RCEPT_BGNDE: '2026-10-05', GNRL_RNK1_CRSPAREA_RCPTDE: '2026-10-06', GNRL_RNK2_CRSPAREA_RCPTDE: '2026-10-07',
  PRZWNER_PRESNATN_DE: '2026-10-13', CNTRCT_CNCLS_BGNDE: '2026-10-25',
  PBLANC_URL: 'https://www.applyhome.co.kr/ai/aia/selectAPTLttotPblancDetail.do?houseManageNo=2026000123', HMPG_ADRES: 'www.example.co.kr',
}, 'APT');
assert.equal(apt.name, '래미안 원펜타스 2차');
assert.equal(apt.region, '서울');
assert.equal(apt.district, '서초구');
assert.equal(apt.address, '서울특별시 서초구 반포동 1-1');
assert.equal(apt.units, 641);
assert.equal(apt.homepageUrl, 'http://www.example.co.kr');
assert.deepEqual(apt.phases.map((p) => p.k), ['sp', 'p1', 'p2', 'win', 'con']);

// 서울 자치구: 25개 구 중 하나만, 아니면 null
assert.equal(toItem({ SUBSCRPT_AREA_CODE_NM: '서울', HSSPLY_ADRES: '서울특별시 중구 신당동' }, 'APT').district, '중구');
assert.equal(toItem({ SUBSCRPT_AREA_CODE_NM: '서울', HSSPLY_ADRES: '서울특별시' }, 'APT').district, null);
assert.equal(toItem({ SUBSCRPT_AREA_CODE_NM: '서울', HSSPLY_ADRES: '서울시 강남 대치동' }, 'APT').district, null);

const remndr = toItem({ HOUSE_MANAGE_NO: '1', PBLANC_NO: '2', HOUSE_NM: '잠실 르엘', SUBSCRPT_AREA_CODE_NM: '서울', SUBSCRPT_RCEPT_BGNDE: '2026-11-18', PRZWNER_PRESNATN_DE: '2026-11-21', CNTRCT_CNCLS_BGNDE: '2026-12-01' }, '무순위');
assert.deepEqual(remndr.phases.map((p) => p.k), ['p1', 'win']); // 무순위는 접수·발표만

// 종료일·모집공고일
const withEnd = toItem({ HOUSE_NM: 'x', SUBSCRPT_AREA_CODE_NM: '경기', RCRIT_PBLANC_DE: '2026-10-10', SPSPLY_RCEPT_BGNDE: '2026-10-26', SPSPLY_RCEPT_ENDDE: '2026-10-27', GNRL_RNK1_CRSPAREA_RCPTDE: '2026-10-28', GNRL_RNK1_CRSPAREA_ENDDE: '2026-10-28', CNTRCT_CNCLS_BGNDE: '2026-11-09', CNTRCT_CNCLS_ENDDE: '2026-11-11' }, 'APT');
assert.equal(withEnd.noticeDate, '2026-10-10');
assert.deepEqual(withEnd.phases, [{ k: 'sp', date: '2026-10-26', end: '2026-10-27' }, { k: 'p1', date: '2026-10-28' }, { k: 'con', date: '2026-11-09', end: '2026-11-11' }]);

const ofc = toItem({ HOUSE_MANAGE_NO: '3', PBLANC_NO: '4', HOUSE_DTL_SECD: '02', HOUSE_NM: '제주 노형', HSSPLY_ADRES: '제주특별자치도 제주시 노형동', SUBSCRPT_RCEPT_BGNDE: '20261110' }, 'URBTY');
assert.equal(ofc.kind, '오피스텔');
assert.equal(ofc.region, '제주'); // 공급지역명이 없으면 주소로
assert.deepEqual(ofc.phases, [{ k: 'p1', date: '2026-11-10' }]);
assert.equal(toItem({ HOUSE_DTL_SECD: '03' }, 'URBTY'), null); // 민간임대 제외

// 임의공급·공공지원 민간임대: 날짜 YYYYMMDD, 단계는 접수·발표·계약 (실제 응답 2026-10-22 기준)
const opt = toItem({
  HOUSE_MANAGE_NO: '2026940231', PBLANC_NO: '2026940231', HOUSE_NM: '의정부역 센트럴 아이파크 (5차)', SUBSCRPT_AREA_CODE_NM: '경기',
  HSSPLY_ADRES: '경기도 의정부시 의정부동 253-19번지 일원', TOT_SUPLY_HSHLDCO: 8, RCRIT_PBLANC_DE: '20261020',
  SPSPLY_RCEPT_BGNDE: null, GNRL_RCEPT_BGNDE: null, SUBSCRPT_RCEPT_BGNDE: '20261023', PRZWNER_PRESNATN_DE: '20261028', CNTRCT_CNCLS_BGNDE: '20261030',
}, '임의공급');
assert.equal(opt.kind, '임의공급');
assert.equal(opt.district, '의정부시');
assert.equal(opt.units, 8);
assert.deepEqual(opt.phases, [{ k: 'p1', date: '2026-10-23' }, { k: 'win', date: '2026-10-28' }, { k: 'con', date: '2026-10-30' }]);
const rent = toItem({ HOUSE_MANAGE_NO: '5', PBLANC_NO: '6', HOUSE_NM: '울산반구 수자인 더센트럴', SUBSCRPT_AREA_CODE_NM: '울산', HSSPLY_ADRES: '울산광역시 중구 반구동', SUBSCRPT_RCEPT_BGNDE: '20261020', PRZWNER_PRESNATN_DE: '20261026', CNTRCT_CNCLS_BGNDE: '20261029' }, '공공지원 민간임대');
assert.equal(rent.kind, '공공지원 민간임대');
assert.equal(rent.pricePerPyeong, null);
assert.deepEqual(rent.phases.map((p) => p.k), ['p1', 'win', 'con']);

// 84.99㎡ 최고 12억(120,000만원) → 약 4,668만원/3.3㎡
assert.equal(pricePerPyeong([{ LTTOT_TOP_AMOUNT: '120,000', SUPLY_AR: '84.99', SUPLY_HSHLDCO: '10', SPSPLY_HSHLDCO: '0' }]), 4668);
assert.equal(pricePerPyeong([{ LTTOT_TOP_AMOUNT: '', SUPLY_AR: '84', SUPLY_HSHLDCO: '1' }]), null);

// 청년안심주택(youth.mjs): 본문 「■청약신청 : …」 줄에서 일정 — 실제 공고 문구 그대로(2026-10-26)
const { toYouthItem, dates } = await import('./youth.mjs');
assert.deepEqual(dates(' 26. 09. 30. (수) 09:00 ~ 10. 05. (월) 23:00', 2026), ['2026-09-30', '2026-10-05']);
assert.deepEqual(dates(' 2026. 08. 11. (화 ) 10:00 ~ 2026. 08. 13. (목 )', 2026), ['2026-08-11', '2026-08-13']);
assert.deepEqual(dates(' 26. 12. 30. ~ 01. 02.', 2026), ['2026-12-30', '2027-01-02']); // 해 넘김
const jangji = toYouthItem({ boardId: 6679, optn1: '2026-09-22', optn2: '2', nttSj: '[민간임대] 장지역 송파해링턴타워 최초모집공고',
  content: '<p>청약신청 시 중복 신청은 무효</p><p>■주택위치 : 서울특별시 송파구 장지동 842-1 (8호선 장지역)</p><p>■공급호수 : 총 484세대 중 공공지원민간임대 245세대</p><p>[공급일정] ■모집공고 : ‘26. 09. 22. (화) ■청약신청 : ‘26. 09. 30. (수) 09:00 ~ 10. 05. (월) 23:00 ■서류심사 대상자 발표 : ‘26. 10. 07. (수) 17:00 ■계약체결: ‘26. 10. 21. (수) 10:00 ~ 10. 26. (월) [청약신청] ■ 청약신청 페이지 : https://songpaht484.com ■ 문의전화</p>' });
assert.equal(jangji.name, '장지역 송파해링턴타워 (최초모집)');
assert.equal(jangji.kind, '청년안심주택');
assert.equal(jangji.district, '송파구');
assert.equal(jangji.units, 245);
assert.equal(jangji.homepageUrl, 'https://songpaht484.com');
assert.deepEqual(jangji.phases, [{ k: 'p1', date: '2026-09-30', end: '2026-10-05' }, { k: 'win', date: '2026-10-07' }, { k: 'con', date: '2026-10-21', end: '2026-10-26' }]);
const reserve = toYouthItem({ boardId: 6707, optn1: '2026-10-22', optn2: '2', nttSj: '[민간임대] 청량리역 퀸즈W 청량리역 추가모집공고',
  content: '■공급호수 : 총 206세대 중 금회 추가모집 공공지원민간임대 예비자 모집 [공급일정] ■청약신청 : ‘26. 10. 26. (월) 09:00 ~ 18:00 ■서류심사 대상자 발표 : ‘26. 10. 27. (화)' });
assert.equal(reserve.name, '청량리역 퀸즈W 청량리역 (추가모집·예비자)');
assert.equal(reserve.units, null);
assert.deepEqual(reserve.phases, [{ k: 'p1', date: '2026-10-26' }, { k: 'win', date: '2026-10-27' }]);
const sh = toYouthItem({ boardId: 6624, optn1: '2026-07-31', optn2: '1', nttSj: '[공공임대] 2026년 2차 청년안심주택 모집공고',
  content: '■ 청약 접수일 : 2026. 08. 11. (화 ) 10:00 ~ 2026. 08. 13. (목 ) 17:00 ■ 서류심사대상자 발표 : 2026. 08. 21.(금 ) ■ 당첨자발표 : 2026. 12. 11.(금 ) 예정' });
assert.equal(sh.name, '2026년 2차 청년안심주택 (공공임대)');
assert.equal(sh.district, null); // 여러 구를 한 공고로
assert.deepEqual(sh.phases, [{ k: 'p1', date: '2026-08-11', end: '2026-08-13' }, { k: 'win', date: '2026-12-11' }]);

// 12월 31일 서울시 민간 추가모집. 접수는 2027년이며 단지의 총 세대수와 이번 모집분을 분리한다.
{
  const supply = (title, line, lead = '입주자 추가모집공고문', more = {}) => toYouthItem({
    boardId: 6961, optn1: '2026-12-31', optn2: '2', nttSj: '[민간임대] ' + title,
    content: lead + '<br>■공급호수 : ' + line + '<br>■청약신청 : ‘27. 01. 04. (월) 08:00 ~ 01. 05. (화) 23:00', ...more
  });
  const title = '동묘앞역 동대문 영하우스 추가모집공고';
  const a = supply(title, '총 238세대 중 금회 추가공급 공공지원민간임대 5세대(특별공급 1세대, 일반공급 4세대)');
  assert.equal(a.units, 5);
  assert.deepEqual(a.phases, [{ k: 'p1', date: '2027-01-04', end: '2027-01-05' }]);
  assert.equal(supply('연신내역 루체스테이션 추가모집공고', '총 264세대 중 금회 추가공급 공공지원민간임대 1세대').units, 1);
  const typo = '강변역 강변 스카이타워 추모집공고', body = '총 174세대 중 금회 추가모집 공공지원민간임대 8세대';
  const correct = '강변역 강변 스카이타워 (추가모집)';
  assert.equal(supply(typo, body).name, correct);
  assert.equal(supply(typo, body).units, 8);
  assert.notEqual(supply(typo, body, '입주자 최초모집공고문').name, correct);
  assert.notEqual(supply(typo, '추후 공지').name, correct);
  assert.equal(supply(title, '총 238세대 중 금회 추가공급 공공지원민간임대 예비자 모집').units, null);
  assert.equal(supply(title, '금회 추가공급 공공지원민간임대 200세대 중 1세대').units, null);
  assert.equal(supply(title, '총 238세대 중 금회 추가공급 공공지원민간임대 5세대', '', { optn2: '1' }).units, null);
}

// 시작일을 아는 경우에만 기존 달력에서 마감일이 나타난다. 동일 날짜의 시간 범위는 하루 접수다.
{
  const test = (line, label = '청약신청') => toYouthItem({
    boardId: 6955, optn1: '2026-12-31', nttSj: '[민간임대] 화곡역 포르투나블루 추가모집공고',
    content: '■' + label + ' : ' + line + '<br>■서류심사 대상자 발표 : 27. 01. 06. (수) 11:00'
  });
  const a = test('‘27. 01. 01. (금) 00:00 ~ 01. 04. (월) 23:00');
  assert.equal(a.startKnown, true);
  assert.deepEqual(a.phases[0], { k: 'p1', date: '2027-01-01', end: '2027-01-04' });
  assert.equal(test('2027. 01. 25. (월 ) 10:00 ~ 2027. 01. 27. (수 ) 17:00', '청약 접수일').startKnown, true);
  assert.equal(test('26.12.31.(목)~01.04.(월)').startKnown, true);
  for (const line of ['27. 01. 04. (월) 10:00 ~ 17:00', '27.01.01.(금)부터', '27.01.01.(금)~01.04.(화)',
    '27.01.01.(금)~02.30.(화)', '27.01.01.(금) / 01.04.(월)', '27.01.01.(금)~01.04.(월)~01.06.(수)',
    '27.01.01.(금)~01.01.(금)', '01.01.(목)~01.05.(월)', '26.12.28.(월)~12.30.(수)']) assert.equal(test(line).startKnown, undefined);
}

// LH 임대공고(lh.mjs): 응답 모양에 기대지 않고 PAN_ID 행을 모으고, 마감일을 「접수 마감」(p1)으로
const { rowsOf, toLhItem, dot, startOf, withStart } = await import('./lh.mjs');
assert.equal(dot('2026.10.23'), '2026-10-23');
assert.equal(dot('20261023'), '2026-10-23');
const lhRows = rowsOf([{ dsSch: [{ PAN_NT_ST_DT: '2026.09.01' }] }, { dsList: [{ PAN_ID: '0000059133', PAN_NM: '서울 강남 행복주택 입주자 모집', AIS_TP_CD_NM: '행복주택', CNP_CD_NM: '서울특별시', PAN_NT_ST_DT: '2026.10.20', CLSG_DT: '2026.11.03', DTL_URL: 'https://apply.lh.or.kr/x' }], resHeader: [{ SS_CODE: 'Y' }] }]);
assert.equal(lhRows.length, 1);
const lh = toLhItem(lhRows[0]);
assert.equal(lh.id, 'lh-0000059133');
assert.equal(lh.kind, '행복주택');
assert.equal(lh.region, '서울');
assert.equal(lh.noticeDate, '2026-10-20');
assert.deepEqual(lh.phases, [{ k: 'p1', date: '2026-11-03' }]);
assert.equal(toLhItem({ PAN_ID: '1', CNP_CD_NM: '전국', CLSG_DT: '2026.11.03' }).region, null); // 전국 공고는 시·도 필터에 못 걸어 뺀다
// 접수 시작일(상세정보): 단지 중 가장 이른 날, 신청일시로만 오는 공고, 마감보다 늦은 값·빈 값은 버린다. 시작=마감이면 end 없이
assert.equal(startOf([{ dsSch: [] }, { dsSplScdl: [{ SBSC_ACP_ST_DT: '2026.11.23' }, { SBSC_ACP_ST_DT: '2026.11.20' }] }], '2026-11-25'), '2026-11-20');
assert.equal(startOf([{ dsSplScdl: [{ SBSC_ACP_ST_DT: '', ACP_DTTM: '2026.11.16 10:00 ~ 2026.11.16 17:00' }] }], '2026-11-16'), '2026-11-16');
assert.equal(startOf([{ dsSplScdl: [{ SBSC_ACP_ST_DT: '', ACP_DTTM: '~' }] }], '2026-11-16'), null);
assert.equal(startOf([{ dsSplScdl: [{ SBSC_ACP_ST_DT: '2026.12.01' }] }], '2026-11-16'), null);
assert.deepEqual(withStart(lh, '2026-10-30').phases, [{ k: 'p1', date: '2026-10-30', end: '2026-11-03' }]);
assert.equal(withStart(lh, '2026-10-30').startKnown, true);
assert.deepEqual(withStart(lh, '2026-11-03').phases, [{ k: 'p1', date: '2026-11-03' }]);
assert.equal(withStart(lh, null), lh);
{
  const { withSchedule, carryLH } = await import('./lh.mjs');
  const row = { SBSC_ACP_ST_DT: '2026.10.30', SBSC_ACP_CLSG_DT: '2026.11.03', PPR_SBM_OPE_ANC_DT: '2026.11.10', PZWR_ANC_DT: '2027.01.13' };
  const run = x => withSchedule(lh, [{ dsSplScdl: [row, { ...row, ...x }] }], '2027-01-02');
  const plus = run({}), base = withStart(lh, '2026-10-30');
  assert.deepEqual(plus, { ...base, phases: [...base.phases, { k: 'win', date: '2027-01-13' }] });
  for (const date of ['', '2027.02.29', '2027.01.14', null]) assert.deepEqual(run({ PZWR_ANC_DT: date }), base);
  assert.deepEqual(run({ SBSC_ACP_CLSG_DT: '2026.11.04' }), base);
  for (const date of ['2026.11.03', '2026.10.03', '2026.11.10', '2027.02.29', undefined])
    assert.deepEqual(withSchedule(lh, { dsSplScdl: [{ ...row, PZWR_ANC_DT: date }] }, '2027-01-02'), base);
  assert.deepEqual(carryLH([lh], [plus], '2026-12-01', '2026-09-02'), [plus]);
  const correction = { ...lh, name: '[정정공고][정정공고]' + lh.name };
  assert.deepEqual(carryLH([correction], [plus], '2026-12-01', '2026-09-02'), [plus]);
  for (const change of [{ noticeDate: '2026-11-01' }, { phases: [{ k: 'p1', date: '2026-11-04' }] }, { applyhomeUrl: null }])
    assert.deepEqual(carryLH([{ ...correction, ...change }], [plus], '2026-12-01', '2026-09-02'), []);
  assert.deepEqual(carryLH([{ ...lh, name: '일정 수정' }], [plus], '2026-12-01', '2026-09-02'), []);
  assert.deepEqual(carryLH([lh], [plus], '2027-02-01', '2026-11-03'), []);
}

// 청년안심주택 건물 유형(youth_house.mjs): 혼합은 아파트, 도시형만 있으면 도시형, 세부가 없으면 null. 지번·도로명 구분, 도로명은 띄어쓰기와 무관하게 대조
const { houseOf, cleanAddr, jibunOf, sameRoad } = await import('./youth_house.mjs');
assert.equal(houseOf('공동주택(아파트),공동주택(도시형생활주택),근린생활시설'), '아파트');
assert.equal(houseOf('도시형생활주택원룸형(98세대),근린생활시설(10호)'), '도시형');
assert.equal(houseOf('공동주택 외 1'), null);
assert.equal(cleanAddr('서울특별시 중구 광희동1가 166외 7필지'), '서울특별시 중구 광희동1가 166');
assert.equal(cleanAddr('서울특별시 강서구 외발산동 12-3번지'), '서울특별시 강서구 외발산동 12-3');
assert.equal(cleanAddr('서울특별시 성북구 종암동 83-3 일원'), '서울특별시 성북구 종암동 83-3');
assert.deepEqual(jibunOf('서울특별시 중구 광희동1가 166'), { bun: '166', ji: '0' });
assert.deepEqual(jibunOf('서울특별시 중랑구 상봉동 116-49'), { bun: '116', ji: '49' });
assert.equal(jibunOf('서울특별시 용산구 효창원로 80'), null);
assert.equal(sameRoad('서울특별시 관악구 남부순환로224길 25 (봉천동)', '서울특별시 관악구 남부순환로 224길 25'), true);
assert.equal(sameRoad('서울특별시 관악구 남부순환로224길 31 (봉천동)', '서울특별시 관악구 남부순환로 224길 25'), false);
assert.equal(sameRoad('서울특별시 강서구 화곡로 146', '서울시 강서구 화곡로 146'), true);

// SH 모집공고(sh.mjs): 모집공고 글만, 글자 사이 띄어쓰기가 든 본문에서도 접수·발표일을 읽고, 접수일을 못 읽으면 일정을 비운다
const { toShItem, isRecruit, kindOf, dates: shDates } = await import('./sh.mjs');
assert.equal(isRecruit('제50차 장기전세주택 입주자 모집공고'), true);
assert.equal(isRecruit('제50차 장기전세주택 입주자 모집공고 당첨자 및 예비입주자 발표'), false);
assert.equal(isRecruit('2026년 2차 장기미임대 매입임대주택 입주자 모집공고(2026. 8. 28.) 서류심사 대상자 발표'), false);
assert.equal(kindOf('[토지임대부 사회주택] 옥류서원 입주자 모집 공고문'), '사회주택');
assert.deepEqual(shDates('2026.10.26.( 월 ) ~ 2026.11.02.( 월 ) 까지', 2026), ['2026-10-26', '2026-11-02']);
const shItem = toShItem({ seq: '311987', date: '2026-10-26', title: '[토지지원 사회주택]유니버설디자인하우스_장안 입주자 모집 공고' },
  '<p>등록일 : 2026-10-26 ▷ 접 수 기 간 : 2026.10.26.( 월 ) ~ 2026.11.02.( 월 ) 까지 ▷ 모 집 세 대 : 405 호 ( 총 1 호 ) ▷ 대상자 발표 : 2026 년 11 월 03 일 ( 화 ) 내외로 이전글 서울특별시 강남구 개포로621</p>');
assert.equal(shItem.id, 'sh-311987');
assert.equal(shItem.district, null); // 본사 주소(강남구)는 본문 밖이라 읽지 않는다
assert.deepEqual(shItem.phases, [{ k: 'p1', date: '2026-10-26', end: '2026-11-02' }, { k: 'win', date: '2026-11-03' }]);
assert.deepEqual(toShItem({ seq: '2', date: '2026-10-02', title: '2026년 하반기 신혼 매입임대주택 입주자 모집공고' }, '<p>등록일 : 2026-10-02 서류 제출일 2026.10.19 ~ 2026.10.20 이전글</p>').phases, []); // 접수일 없으면 비움

// LH·SH 정정·중복 정리(merge.mjs): 정정공고가 원본을 대체, 같은 접수일 글은 최신 하나, 접수일이 다른 회차와 청약홈 글은 그대로
const { mergeNotices, carryYouthResults } = await import('./merge.mjs');
const mi = (id, name, nd, d) => ({ id, name, region: '경남', noticeDate: nd, phases: [{ k: 'p1', date: d }] });
const merged = mergeNotices([mi('lh-1', '의령 행복주택 모집', '2026-10-15', '2026-10-28'), mi('lh-2', '[정정공고]의령 행복주택 모집', '2026-10-20', '2026-10-30'), mi('sh-5', '옥류서원 모집', '2026-10-07', '2026-10-02'), mi('sh-6', '옥류서원 모집', '2026-10-28', '2026-10-28'), mi('123-1', '무순위 A', '2026-10-22', '2026-10-26'), mi('123-9', '무순위 A', '2026-10-22', '2026-10-26')]);
assert.deepEqual(merged.map((x) => x.id).sort(), ['123-1', '123-9', 'lh-2', 'sh-5', 'sh-6']);
assert.equal(merged.find((x) => x.id === 'lh-2').name, '의령 행복주택 모집');

// 2026년 3차 서울시 청년안심주택. 두 기관의 같은 공고가 두 번 실리거나 서류 제출이 당첨일로 잡히지 않도록 한다.
const dualDates = '■ 청약접수일 - 인터넷접수 : 2027.01.25.(월) 10:00 ~ 2027.01.27.(수) 17:00 ■ 서류심사대상자 발표 : 2027.02.04.(목) ■ 심사대상자 서류제출기간 : 2027.02.10.(수) ~ 2027.02.12.(금) ■ 당첨자발표 : 2027.05.21.(금) 예정 ■ 계약기간 : 2027.06.01. ~ 2027.06.02.';
const shThird = toShItem({ seq: '315784', date: '2026-12-28', title: '2026년 3차 청년안심주택(공공임대) 입주자 모집공고' }, dualDates);
const seoulThird = toYouthItem({ boardId: 6946, optn1: '2026-12-28', optn2: '1', nttSj: '[공공임대] 2026년 3차 청년안심주택 모집공고', content: dualDates.replace(' - 인터넷접수', '') });
assert.deepEqual(shThird.phases, [{ k: 'p1', date: '2027-01-25', end: '2027-01-27' }, { k: 'win', date: '2027-05-21' }]);
assert.deepEqual(seoulThird.phases, shThird.phases);
for (const label of ['서류심사대상자 발표', '서류 전형 합격자 발표일', '서류제출 대상자 발표']) {
  const pre = '청약접수일 2027.01.25. ■ ' + label + ' 2027.02.04. ■ 당첨자 발표일 미정 ■ 계약기간 2027.06.01.';
  const item = toShItem({ seq: '3', date: '2026-12-28', title: '공공임대' }, pre);
  assert.deepEqual(item.phases, [{ k: 'p1', date: '2027-01-25' }]);
}
assert.deepEqual(mergeNotices([shThird, seoulThird]), [seoulThird]);
assert.deepEqual(mergeNotices([shThird]), [shThird]);
assert.deepEqual(mergeNotices([seoulThird]), [seoulThird]);
for (const alt of [
  { name: shThird.name.replace('3차', '4차') }, { name: shThird.name.replace('공공임대', '민간임대') },
  { name: shThird.name + ' 추가모집' }, { noticeDate: '2026-12-29' },
  { phases: [{ k: 'p1', date: '2027-01-25', end: '2027-01-28' }] },
]) assert.equal(mergeNotices([seoulThird, { ...shThird, ...alt }]).length, 2);
const may = { noticeFrom: '2027-01-01', from: '2027-04-01', to: '2027-07-31' };
assert.deepEqual(carryYouthResults([], [seoulThird], may), [seoulThird]);
assert.deepEqual(carryYouthResults([shThird], [seoulThird], may), []);
assert.deepEqual(carryYouthResults([], [seoulThird], { ...may, from: '2027-06-01' }), []);

// 계산기용 공고 정보(notices.json): 상세·주택형 가짜 행 → 한 줄, 그리고 지난 배포본 위에 쌓기
const { noticeOf, stackNotices } = await import('./fetch.mjs');
const nRow = { HOUSE_MANAGE_NO: '2026000496', HOUSE_DTL_SECD_NM: '민영', PUBLIC_HOUSE_SPCLW_APPLC_AT: 'N', SPECLT_RDN_EARTH_AT: 'Y', MDAT_TRGET_AREA_SECD: 'N' };
const nModel = { HOUSE_TY: '084.9443A', SUPLY_AR: '122.2119', LTTOT_TOP_AMOUNT: '92070', SUPLY_HSHLDCO: 58, SPSPLY_HSHLDCO: 190, NWBB_HSHLDCO: 26, NWWDS_HSHLDCO: 42, LFE_FRST_HSHLDCO: 45, YGMN_HSHLDCO: 0, MNYCH_HSHLDCO: 24, OLD_PARNTS_SUPORT_HSHLDCO: 8, INSTT_RECOMEND_HSHLDCO: 19, TRANSR_INSTT_ENFSN_HSHLDCO: 0, ETC_HSHLDCO: 26 };
const nv = noticeOf(nRow, { ...apt, kind: 'APT' }, [nModel, { HOUSE_TY: '046.0000O', SPSPLY_HSHLDCO: 18 }], '2026-11-08');
assert.equal(nv.houseKind, '민영');
assert.equal(nv.publicLaw, false);
assert.deepEqual(nv.regFlags, ['투기과열']);
assert.equal(nv.buyKind, 'apt');
assert.deepEqual(nv.types[0], { ty: '084.9443A', ex: 84.9443, sa: 122.2119, top: 92070, gen: 58, sp: 190, spBy: { NWBB: 26, NWWDS: 42, LFE_FRST: 45, YGMN: 0, MNYCH: 24, OLD_PARNTS_SUPORT: 8, INSTT_RECOMEND: 19, TRANSR_INSTT_ENFSN: 0, ETC: 26 }, spOk: true });
assert.equal(nv.types[1].spOk, false); // 신혼희망타운: 특별 18, 유형 0
// 칸이 없는 행(무순위 등 이름 미확인)은 모름(null)
const nUnknown = noticeOf({ HOUSE_DTL_SECD_NM: '분양주택' }, { ...remndr }, [], '2026-11-08');
assert.deepEqual([nUnknown.houseKind, nUnknown.publicLaw, nUnknown.regFlags, nUnknown.buyKind], [null, null, null, 'apt']);
assert.equal(noticeOf({}, { ...ofc }, [], '2026-11-08').buyKind, 'officetel');
// 쌓기: 오늘 주택형이 비면 지난 주택형 유지, 공고일 + 18개월 지나면 지움
const stacked = stackNotices(
  { a: { noticeDate: '2026-10-01', types: [{ ty: '84' }], src: 'fallback', areaExact: false }, old: { noticeDate: '2025-05-07', types: [] }, keep: { noticeDate: '2025-05-08', types: [] } },
  { a: { noticeDate: '2026-10-01', types: [], src: 'api', areaExact: true, seen: '2026-11-08' }, b: { noticeDate: '2026-11-01', types: [{ ty: '59' }], src: 'api', areaExact: true } },
  '2026-11-08');
assert.deepEqual(Object.keys(stacked).sort(), ['a', 'b', 'keep']);
assert.deepEqual([stacked.a.types, stacked.a.src, stacked.a.areaExact, stacked.a.seen], [[{ ty: '84' }], 'fallback', false, '2026-11-08']);
const fb = JSON.parse(await (await import('node:fs/promises')).readFile(new URL('./fallback-notices.json', import.meta.url), 'utf8'));
assert.equal(fb.schema, 1);
assert.ok(Object.keys(fb.n).length > 0 && Object.values(fb.n).every((v) => Array.isArray(v.types) && v.name));

// SH 공고문 표에서 자체심사·서류제출·예비자 자격 만료를 접수나 발표로 읽지 않는다.
{
  const { fillSH, carrySH, insideSH } = await import('./sh_review.mjs');
  assert.equal(isRecruit('2027년 매력일자리(홈코디 주거상담가 인큐베이팅) 신규 참여자 모집공고'), false);
  const row = { seq: '315160', title: '제9차 장기전세주택2(미리내집) 입주자 모집 공고', date: '2026-12-21' };
  const interval = '2027. 1. 4.(월) 10:00 ~ 2027. 1. 6.(수) 17:00';
  const text = row.title + ' [인터넷 청약]' + interval + ' [방문 청약]' + interval +
    ' ■서류심사 대상자 발표: 2027.2.15.(월) ■서류제출기간: 2027.2.22.(월) ■당첨자 발표: 2027. 5. 31.(월)';
  const mini = toShItem(row, text);
  const stale = { phases: [{ k: 'p1', date: '2027-01-04', end: '2027-02-22' }] };
  assert.deepEqual(fillSH(mini, stale).phases,
    [{ k: 'p1', date: '2027-01-04', end: '2027-01-06' }, { k: 'win', date: '2027-05-31' }]);
  assert.deepEqual(fillSH({ ...mini, phases: [] }, stale).phases, []);
  assert.deepEqual(fillSH({ id: 'sh-1', phases: [] }, stale).phases, stale.phases);
  assert.equal(insideSH(mini, '2027-02-01', '2027-04-30'), true);
  assert.deepEqual(carrySH([], [mini], '2027-04-01'), [mini]);
  assert.deepEqual(carrySH([mini], [mini], '2027-04-01'), []);
  assert.deepEqual(carrySH([], [mini], '2027-06-01'), []);
  assert.deepEqual(carrySH([], [{ ...mini, ...stale }], '2027-04-01'), []);
  const file = { brdId: 'GS0401', seq: '315678', fileSeq: '1', fileTp: 'A', fileSize: '570775',
    oriFileNm: '[유니버설하우징 협동조합]SH특화형 매입임대주택(청년) 입주자 모집 공고문_20261229.pdf' };
  const title = '특화형 매입임대주택 입주자 모집 공고(운영기관 : 유니버설하우징협동조합)';
  const pdf = toShItem({ seq: file.seq, title, date: '2026-12-29' },
    '<script>initParam.downList = ' + JSON.stringify([file]) + ';</script>' + title);
  assert.deepEqual(fillSH(pdf, stale).phases, [{ k: 'p1', date: '2026-12-29', end: '2027-01-04' }]);
  assert.equal(insideSH(pdf, '2027-01-01', '2027-04-30'), true);
  assert.equal(insideSH(pdf, '2027-02-01', '2027-05-31'), false);
}

// SH의 인터넷 접수 3종과 최종 발표. 서류심사·방문 창구·계약 날짜는 섞지 않는다.
{
  const { phasesOf, collectSH } = await import('./sh.mjs');
  const { insideSH, carrySH } = await import('./sh_review.mjs');
  const cases = [
    [315686, '2026년 2차 청년 매입임대주택', '2026-12-28', 1, 684929, 700, '총700호(신규공급228호,재공급472호)',
      '인터넷 청약신청 : 2027.1.18.(월) 10:00~1.20.(수) 17:00 ○서류심사 대상자 발표 : 2027.1.22.(금) ○당첨자 및 예비자 발표 : 2027.5.20.(목) 16:00 예정',
      '2027-01-18', '2027-01-20', '2027-05-20'],
    [315491, '2026년 제2차 일반주택형 미리내집', '2026-12-24', 5, 1308753, 86, '86호',
      '인터넷 접수: 2027.01.20.(수) 10시~2027.01.22.(금) 17시 ■서류심사 대상자 발표: 2027.01.27.(수) ■당첨자 발표: 2027.06.08.(화) 17시',
      '2027-01-20', '2027-01-22', '2027-06-08'],
    [315316, '2026년 3차 행복주택', '2026-12-23', 1, 2479611, 486, '재공급 486호(예비입주자 모집 포함)',
      '인터넷 접수: 2027.1.11.(월) 10:00~1.13.(수) 17:00 ○방문 접수: 2027.1.12.(화)~1.13.(수) 10:00~17:00 ■서류심사 대상자 발표: 2027.1.26.(화) ■당첨자 발표: 2027.05.28.(금) 예정',
      '2027-01-11', '2027-01-13', '2027-05-28'],
    [313843, '2026년 제2차 보증금지원형 장기안심주택', '2026-11-25', 1, 623595, 7000, '7,000호',
      '인터넷 청약접수: 2026.12.14.(월) 10시~2026.12.16.(수) 17시 ■당첨자 발표: 2027.03.18.(목) 14시 이후 ■계약기간: 2028.03.17.',
      '2026-12-14', '2026-12-16', '2027-03-18'],
  ];
  const pages = new Map();
  for (const [seq, subject, posted, fileSeq, fileSize, units, supply, text, date, end, win] of cases) {
    const title = subject + ' 입주자 모집공고';
    const file = { brdId: 'GS0401', fileTp: 'A', seq, fileSeq, fileSize, oriFileNm: subject + ' 공고문.pdf' };
    const html = '<script>initParam.downList = ' + JSON.stringify([file]) + ';</script>' +
      '<th scope="col" colspan="3">' + title + '</th>등록일 : ' + posted + ' ■공급호수: ' + supply + ' ■' + text;
    pages.set('/view.do?seq=' + seq, html);
    const item = toShItem({ seq, date: posted, title }, html);
    const plan = [{ k: 'p1', date, end }, { k: 'win', date: win }];
    assert.deepEqual(phasesOf(text, 2026), plan);
    assert.deepEqual(item.phases, plan);
    assert.equal(item.units, units);
    assert.equal(item.startKnown, true);
    assert.equal(insideSH(item, '2026-12-01', '2027-03-31'), true);
    assert.deepEqual(carrySH([], [item], win), [item]);
    assert.deepEqual(carrySH([], [item], '2027-07-01'), []);
    if (seq === 315316) assert.match(item.name, /방문 1\/12/);
  }
  const one = '인터넷 접수: 2027.1.11.(월) 10:00~1.13.(수) 17:00';
  // 다음 쪽이 열리지 않아도 기관 원문을 따로 확인할 수 있는 공고.
  const finals = [
    [313610, '영구임대주택 예비입주자모집 공고', '2026-11-19', 1, 1817125, '26 영구임대 예비입주자 모집공고문.pdf',
      '신청기간:2026.11.30.(월)~2025.12.04.(금) ■ 예비입주자 발표:2027.3.25.(목)', '2027-03-25'],
    [310041, '2026년 재개발임대주택 일반모집 공고', '2026-09-09', 1, 2485492, '2026년 재개발임대주택 입주자 모집공고.pdf',
      '1순위(선순위)2026.9.29.(화)10:00~2026.10.2.(금)17:00 ■ 2순위(후순위)2026.10.8.(목)10:00~17:00인터넷청약 ■ 당첨자 발표일:2027.3.30.(화)15:00이후', '2027-03-30'],
  ];
  for (const [seq, n, type, size] of [[310650, 1, 'Ⅰ', 1098005], [310653, 2, 'Ⅱ', 1033736]]) {
    const title = '2026년 하반기 신혼·신생아 매입임대주택' + type + ' 입주자 모집공고';
    finals.push([seq, title, '2026-09-30', n, size, '[공고문_신혼' + n + '] ' + title + '(2026_09_30_).pdf',
      '인터넷접수:2026.10.13.(화)10:00~2026.10.15.(목)17:00 ■ 당첨자 발표:2027.1.27.(수)18:00', '2027-01-27']);
  }
  for (const [seq, title, date, fileSeq, fileSize, oriFileNm, text, win] of finals) {
    const file = { brdId: 'GS0401', fileTp: 'A', seq, fileSeq, fileSize, oriFileNm };
    const html = '<script>initParam.downList = ' + JSON.stringify([file]) + ';</script>' +
      '<th scope="col" colspan="3">' + title + '</th>등록일 : ' + date + ' ■ ' + text;
    pages.set('/view.do?seq=' + seq, html);
    const item = toShItem({ seq, title, date }, html);
    assert.deepEqual(item.phases.at(-1), { k: 'win', date: win });
    if (seq === 313610) assert.equal(item.phases[0].end, '2026-12-04'); // PDF 1쪽
    if (seq === 310041) assert.equal(item.phases[1].date, '2026-10-08');
    assert.deepEqual(carrySH([], [item], win), [item]);
    assert.deepEqual(carrySH([], [item], '2027-04-01'), []);
  }
  assert.deepEqual(phasesOf(one + ' ■서류심사 대상자 발표: 2027.1.26. ■당첨자 발표: 미정 ■계약: 2027.6.9.', 2026),
    [{ k: 'p1', date: '2027-01-11', end: '2027-01-13' }]);
  assert.deepEqual(phasesOf('인터넷 접수: 추후 안내 ■서류심사 대상자 발표: 2027.1.26.', 2026), []);
  assert.deepEqual(phasesOf('인터넷 접수: 2027.1.13.~1.11.', 2026), []);
  assert.deepEqual(phasesOf('인터넷 접수: 2027.2.29.~3.1.', 2026), []);
  const read = async path => {
    if (path === '/list.do?page=1') return '<tr><td>1</td><td><a onclick="getDetailView(\'315686\');return false;">청년 매입임대주택 입주자 모집공고</a></td><td class="num">2026-12-28</td></tr>';
    if (!pages.has(path)) throw new Error('목록 HTTP 500');
    return pages.get(path);
  };
  const opts = { read, pause: async () => {} };
  const result = await collectSH('2026-09-02', { ...opts, from: '2026-12-01' });
  assert.deepEqual(result.errors, ['목록 HTTP 500']);
  assert.deepEqual(result.items.map(it => it.id).sort(), [...cases, ...finals].map(([seq]) => 'sh-' + seq).sort());
  assert(result.items.every(it => it.phases.length === (it.id === 'sh-310041' ? 3 : 2)));
  await assert.rejects(collectSH('2026-09-02', opts), /HTTP 500/);
}

console.log('crawler check OK');

// 마감 표시는 검토한 공고번호·이름·공고일·접수일이 그대로일 때만 켠다.
for (const [id, name, noticeDate, date, end] of [
  ['2026950104-2026950104', '선유 노블레르', '2026-12-24', '2026-12-29', '2027-01-05'],
  ['2026910322-2026910322', '청계 노르웨이숲(15차)', '2026-12-28', '2027-01-04', '2027-01-05'],
  ['2026850060-2026850060', '서면 지원 더뷰 드림아파트(공공지원민간임대)', '2026-12-31', '2027-01-05', '2027-01-06'],
  ['sh-315392', '[토지지원 사회주택]유니버설디자인하우스_창동 입주자 모집 공고', '2026-12-28', '2026-12-28', '2027-01-04'],
  ['sh-315262', '[토지지원 사회주택]유니버설디자인하우스_장안 입주자 모집 공고', '2026-12-28', '2026-12-28', '2027-01-04'],
  ['sh-314821', '동작구 신혼부부(수요자맞춤형)주택 잔여세대 입주자 모집 공고', '2026-12-14', '2026-12-21', '2027-01-04'],
]) {
  const p = { k: 'p1', date, end };
  const item = { id, name, noticeDate, phases: [p, { k: 'win', date: '2027-04-01' }] };
  const marked = withCheckedDeadline(item);
  assert.deepEqual(marked, { ...item, startKnown: true });
  assert.equal(withCheckedDeadline(marked), marked);
  for (const change of [
    { id: id + '-2' }, { name: name + ' 정정' }, { noticeDate: '2027-01-01' },
    { startKnown: false }, { phases: [] }, { phases: [{ ...p, date: end }] },
    { phases: [{ ...p, end: date }] }, { phases: [{ ...p, end: null }] },
    { phases: [{ ...p, k: 'p2' }] }, { phases: [p, { ...p, k: 'sp' }] },
    { phases: [p, { ...p, k: 'p2' }] }
 ]) {
    const other = { ...item, ...change };
    assert.equal(withCheckedDeadline(other), other);
  }
}
