// SH m_241 게시판에서 2026-12-31 원문을 대조한 10건만 사용한다.
// https://www.i-sh.co.kr/main/lay2/program/S1T294C297/www/brd/m_241/view.do?seq=<번호>
// 앞의 5건은 본문에서 시작·마감·최종 발표 각각의 표제와 날짜를 대조한다.
// 뒤의 5건은 첨부 1번 공고문 1쪽의 '서류접수' 열이다. 표를 가로로 읽은 OCR은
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

const compact = s => s.replace(/\s+/g, '');
const dot = iso => iso.split('-').map(Number).join('.');
function matchSource(rule, item, raw, t) {
  if (rule.posted !== item.noticeDate || !compact(item.name).includes(rule.subject)) return false;
  const body = compact(t.split('미리보기').at(-1));
  if (!body.includes(rule.subject) || /공고취소|모집취소|일정변경공고|접수중단/.test(body)) return false;
  if (rule.bytes) {
    let files;
    try { files = JSON.parse(/initParam\.downList\s*=\s*(\[.*?\]);/s.exec(raw)?.[1]); }
    catch { return false; }
    const file = '[' + rule.subject + ']SH특화형매입임대주택(청년)입주자모집공고문_' + rule.posted.replaceAll('-', '') + '.pdf';
    return Array.isArray(files) && files.some(f => f.brdId === 'GS0401' && 'sh-' + f.seq === item.id &&
      f.fileTp === 'A' && String(f.fileSeq) === '1' && Number(f.fileSize) === rule.bytes && compact(f.oriFileNm || '') === file);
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
  const name = item.name + (rule.note ? ' [' + rule.note + ']' : '');
  return { ...item, name, startKnown: true, phases: rule.phases.map(p => ({ ...p })) };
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
