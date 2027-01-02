// SH m_241 게시판에서 원문과 대조한 공고만 보정한다(2026-12-31, 2027-01-01).
// https://www.i-sh.co.kr/main/lay2/program/S1T294C297/www/brd/m_241/view.do?seq=<번호>
// 앞의 5건은 본문에서 시작·마감·최종 발표 각각의 표제와 날짜를 대조한다.
// 특화형 매입임대 5건은 첨부 1번 공고문 1쪽의 '서류접수' 열이다. 표를 가로로 읽은 OCR은
// 공고일·자체심사일도 섞는다. 개별 통지에는 날짜를 추정해 넣지 않는다.
const checked = new Map();
function register(seq, posted, subject, start, end, win, opt = {}) {
  const phases = [{ k: 'p1', date: start, end }];
  // 현 달력은 SH의 p1을 '접수'로 표시한다. 후순위는 주말을 포함한 하나의 기간으로 합치지 않는다.
  if (opt.later) for (const date of opt.later) phases.push({ k: 'p1', date });
  if (win) phases.push({ k: 'win', date: win });
  checked.set('sh-' + seq, { posted, subject, phases, ...opt });
}

register(314144, '2026-11-30', '신내의료안심주택', '2026-12-15', '2026-12-17', '2027-03-16', {
  receipt: '인터넷접수:2026.12.15.(화)10:00~2026.12.17.(목)17:00',
  visit: '방문접수:2026.12.15.(화)~2026.12.16.(수)', note: '인터넷 12/17 마감 · 방문은 대상자만 12/16까지',
});
register(314150, '2026-11-30', '자립준비청년', '2026-12-14', '2026-12-18', '2027-02-19', {
  receipt: '인터넷청약신청:2026.12.14.(월)10:00~12.18.(금)17:00',
});
register(314237, '2026-12-07', '마곡이음스테이', '2026-12-07', '2026-12-18', '2027-03-05', {
  receipt: '신청기간:2026.12.7~2026.12.18',
});
register(315155, '2026-12-21', '제52차장기전세주택', '2027-01-14', '2027-01-15', '2027-07-16', {
  receipt: '[1순위]2027.1.14.(목)10:00~2027.1.15.(금)17:00',
  later: ['2027-01-18', '2027-01-19'],
  note: '1순위 1/14~15 · 2순위 1/18, 3·4순위 1/19은 당일 9시 이후 SH 접수 여부 확인',
});
register(315160, '2026-12-21', '제9차장기전세주택2(미리내집)', '2027-01-04', '2027-01-06', '2027-05-31', {
  receipt: '[인터넷청약]2027.1.4.(월)10:00~2027.1.6.(수)17:00',
  visit: '[방문청약]2027.1.4.(월)10:00~2027.1.6.(수)17:00',
});

register(313947, '2026-11-30', '한지붕협동조합', '2026-11-30', '2026-12-01', null, { bytes: 921394 });
register(314336, '2026-12-04', '사단법인가치있는누림', '2026-12-07', '2026-12-08', null, { bytes: 393164 });
register(314674, '2026-12-14', '한지붕협동조합', '2026-12-14', '2026-12-15', null, { bytes: 921227 });
register(314905, '2026-12-15', '백암복지재단', '2026-12-15', '2027-01-03', '2027-02-12', {
  bytes: 449635, note: '1/3 23:59 마감',
});
register(315678, '2026-12-29', '유니버설하우징협동조합', '2026-12-29', '2027-01-04', null, {
  bytes: 570775, note: '1/4 18:00 마감',
});

// 2027-01-01 대조. 본문 접수와 최종 발표를 추출하고 PDF 식별값과 함께 재확인한다.
// 서류심사 대상자 발표(1/22·1/27·1/26)는 당첨자 발표가 아니다.
register(315686, '2026-12-28', '2026년2차청년매입임대주택', '2027-01-18', '2027-01-20', '2027-05-20', {
  pdf: [1, 684929], units: 700, supply: '총700호(신규공급228호,재공급472호)',
  receipt: '인터넷청약신청:2027.1.18.(월)10:00~1.20.(수)17:00',
  final: '당첨자및예비자발표:2027.5.20.(목)16:00', note: '신규 228호 · 재공급 472호 · 1/20 17시 마감',
});
register(315491, '2026-12-24', '2026년제2차일반주택형미리내집', '2027-01-20', '2027-01-22', '2027-06-08', {
  pdf: [5, 1308753], units: 86, supply: '86호',
  receipt: '인터넷접수:2027.01.20.(수)10시~2027.01.22.(금)17시',
  final: '당첨자발표:2027.06.08.(화)17시', note: '1/22 17시 마감',
});
register(315316, '2026-12-23', '2026년3차행복주택', '2027-01-11', '2027-01-13', '2027-05-28', {
  pdf: [1, 2479611], units: 486, supply: '재공급486호(예비입주자모집포함)',
  receipt: '인터넷접수:2027.1.11.(월)10:00~1.13.(수)17:00',
  visit: '방문접수:2027.1.12.(화)~1.13.(수)10:00~17:00',
  final: '당첨자발표:2027.05.28.(금)', note: '재공급·예비 포함 · 인터넷 1/11, 방문 1/12부터 · 17시 마감',
});
register(313843, '2026-11-25', '2026년제2차보증금지원형장기안심주택', '2026-12-14', '2026-12-16', '2027-03-18', {
  pdf: [1, 623595], units: 7000, supply: '7,000호',
  receipt: '인터넷청약접수:2026.12.14.(월)10시~2026.12.16.(수)17시',
  final: '당첨자발표:2027.03.18.(목)14시이후', note: '3/18 14시 이후 발표 예정',
});

// 서울주거포털의 발표일과 SH 본문·첨부를 대조했다. 신청이 끝나도 최종 발표가 남은 공고다.
// 313610 본문에는 마감 연도가 2025로 표기돼 있다. 첨부 공고문 1쪽의 2026.12.4를 쓴다.
register(313610, '2026-11-19', '영구임대주택예비입주자모집공고', '2026-11-30', '2026-12-04', '2027-03-25', {
  pdf: [1, 1817125], fileTitle: '26영구임대예비입주자모집공고문.pdf',
  receipt: '신청기간:2026.11.30.(월)~2025.12.04.(금)', final: '예비입주자발표:2027.3.25.(목)',
  note: 'SH 예비입주자 3/25 16시 발표 예정',
});
for (const [seq, n, type, bytes] of [[310650, 1, 'Ⅰ', 1098005], [310653, 2, 'Ⅱ', 1033736]]) {
  const subject = '2026년하반기신혼·신생아매입임대주택' + type;
  register(seq, '2026-09-30', subject, '2026-10-13', '2026-10-15', '2027-01-27', {
    pdf: [n, bytes], fileTitle: '[공고문_신혼' + n + ']' + subject + '입주자모집공고(2026_09_30_).pdf',
    receipt: '인터넷접수:2026.10.13.(화)10:00~2026.10.15.(목)17:00',
    final: '당첨자발표:2027.1.27.(수)18:00', note: '1/27 18시 발표 예정',
  });
}
// 2순위는 311200의 실제 37개 단지 접수 안내도 대조했다. 1순위와 떨어진 하루다.
register(310041, '2026-09-09', '2026년재개발임대주택일반모집공고', '2026-09-29', '2026-10-02', '2027-03-30', {
  pdf: [1, 2485492], fileTitle: '2026년재개발임대주택입주자모집공고.pdf',
  receipt: '1순위(선순위)2026.9.29.(화)10:00~2026.10.2.(금)17:00',
  later: ['2026-10-08'], laterProof: '2순위(후순위)2026.10.8.(목)10:00~17:00인터넷청약',
  final: '당첨자발표일:2027.3.30.(화)15:00이후', note: '3/30 15시 이후 발표 예정',
});

// 게시판의 다음 쪽이 열리지 않을 때도 공고번호로 원문을 읽을 수 있다.
// 접수·발표가 모두 끝난 공고나 수집 기간 밖의 공고를 새로 가져오지 않는다.
export function onlineSHIds(noticeFrom, from) {
  return [...checked].filter(([, rule]) => rule.pdf && rule.posted >= noticeFrom && rule.phases.at(-1).date >= from)
    .map(([id]) => id.slice(3));
}

const compact = s => s.replace(/\s+/g, '');
const dot = iso => iso.split('-').map(Number).join('.');
function matchSource(rule, item, raw, t) {
  if (rule.posted !== item.noticeDate || !compact(item.name).includes(rule.subject)) return false;
  const body = compact(t.split('미리보기').at(-1));
  if (/공고취소|모집취소|일정변경공고|접수중단/.test(body)) return false;
  if (!rule.pdf && !body.includes(rule.subject)) return false;
  if (rule.bytes || rule.pdf) {
    let files;
    try { files = JSON.parse(/initParam\.downList\s*=\s*(\[.*?\]);/s.exec(raw)?.[1]); }
    catch { return false; }
    const [seq, bytes] = rule.pdf || [1, rule.bytes];
    const file = Array.isArray(files) && files.find(f => f.brdId === 'GS0401' && 'sh-' + f.seq === item.id &&
      f.fileTp === 'A' && Number(f.fileSeq) === seq && Number(f.fileSize) === bytes);
    if (!file) return false;
    const name = compact(file.oriFileNm || '');
    if (rule.fileTitle) {
      return name === rule.fileTitle && body.includes(rule.receipt) && body.includes(rule.final) &&
        (!rule.laterProof || body.includes(rule.laterProof)) && !/발표(?:일|일정)?(?:이)?(?:변경|연기)/.test(body);
    }
    if (!rule.pdf) return name === '[' + rule.subject + ']SH특화형매입임대주택(청년)입주자모집공고문_' + rule.posted.replaceAll('-', '') + '.pdf';
    return name.includes(rule.subject) && /공고문.*\.pdf$/i.test(name) && body.includes('공급호수:' + rule.supply) &&
      body.includes(rule.receipt) && (!rule.visit || body.includes(rule.visit)) && body.includes(rule.final) &&
      JSON.stringify(item.phases) === JSON.stringify(rule.phases);
  }
  if (!body.includes(rule.receipt) || (rule.visit && !body.includes(rule.visit))) return false;
  if (!body.includes('당첨자발표:' + dot(rule.phases.at(-1).date) + '.')) return false;
  return !rule.later || ['2순위', '3·4순위'].every((rank, i) => {
    const date = dot(rule.later[i]) + '.';
    return body.includes('[' + rank + ']' + date) && body.includes(rank + '신청가능여부:' + date) &&
      body.includes(date + (i ? '(화)' : '(월)') + '오전9시이후');
  });
}

// 확인한 글의 첨부나 본문이 바뀌면 과거 OCR 값으로 되돌리지 않고 재확인을 기다린다.
export function reviewSH(item, raw, text) {
  const rule = checked.get(item.id);
  if (!rule) return item;
  if (!matchSource(rule, item, raw, text)) {
    console.warn('SH 원문 재확인 필요: ' + item.id);
    return { ...item, phases: [] };
  }
  const title = rule.pdf ? item.name.replace(/\s*\(20\d\d\.\s*\d{1,2}\.\s*\d{1,2}\.\s*(?:공고)?\)\s*$/, '') : item.name;
  const name = title + (rule.note ? ' [' + rule.note + ']' : '');
  return { ...item, name, units: rule.units ?? item.units, startKnown: true, phases: rule.phases.map(p => ({ ...p })) };
}

export function fillSH(item, cached) {
  if (checked.has(item.id) || item.phases.length || !cached?.phases?.length) return item;
  return { ...item, phases: cached.phases };
}

// 게시판에서 밀려난 뒤에도 확인한 최종 발표가 달력 범위에 올 때까지 보존한다.
// 아직 본문을 수집할 수 있으면 항상 현재 원문이 우선이다. 같은 ID의 실패도 덮지 않는다.
export function carrySH(fresh, previous, from) {
  const seen = new Set(fresh.map(it => it.id));
  return previous.filter(it => {
    const rule = checked.get(it.id);
    if (!rule || seen.has(it.id) || it.source !== 'sh' || !it.startKnown || rule.posted !== it.noticeDate) return false;
    const last = rule.phases.at(-1);
    return last.k === 'win' && last.date >= from && compact(it.name).includes(rule.subject) &&
      JSON.stringify(it.phases) === JSON.stringify(rule.phases);
  });
}


export function insideSH(it, from, to) {
  if (it.phases.some(p => p.date >= from && p.date <= to)) return true;
  const rule = checked.get(it.id);
  if (!rule || !it.startKnown || !it.phases.length) return false;
  const last = it.phases.at(-1);
  return it.phases[0].date <= to && (last.end || last.date) >= from;
}
