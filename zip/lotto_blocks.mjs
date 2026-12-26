// 「무순위 청약」 유형 페이지의 블록(zip/hub.mjs가 lotto: true인 글에서만 부른다). 자료는 cx.Z = zip/lotto.mjs lottoData(), 모양은 zip/inner_lotto.css.
// 블록의 숫자는 모두 Z에서 나온다. 블록마다 caption(위에 적는 한 줄)과 note(아래 주석)를 쓸 수 있고, 거기 적은 숫자는 다른 글처럼 근거가 있어야 한다. 자료가 비면 empty(없으면 기본 문장)를 보여 준다
//   open     접수 중이거나 접수를 앞둔 공고를 접수일마다 한 묶음으로. 단지마다 위치, 신청할 수 있는 거주지(Z.who — 모르면 비움), 규제지역(가릴 수 없으면 비움)
//   zband    1년의 무순위 공고를 네모 하나씩: 줄 = 남은 세대 구간, 가로 = 경쟁률(로그 눈금). 노랑 = 1대 1 미만, 흰 줄 = 중앙값
//   zback    1순위 경쟁률 구간마다 단지 하나가 칸 하나. 채운 칸 = 무순위가 나온 곳
//   zrounds  한 단지의 무순위 회차 막대. no: 그 단지의 공고번호(최초든 무순위든)
//   zrepeat  5번 이상 되풀이한 단지 표. top(기본 8)줄까지. 같은 글의 zrounds에 나온 단지는 빼고, all: true면 넣는다
//   zgap     간격이 큰 순서. top을 적으면 그 수만큼만(간격이 가장 작은 줄은 늘 남긴다 — 분양가보다 낮은 곳을 숨기지 않게). 분양가와 실거래 중앙값의 간격(글 자료의 gap). 5건이 안 되는 줄은 넣지 않는다
//   zregion  시·도 표. min(기본 5)건 이상인 곳만. 지역 페이지가 있으면(PLACES) 이름에 링크
//   zflow    공고 → 접수 → 당첨자 발표 → 계약 사이 날수의 중앙값
import { esc } from '../posts/weekly.mjs';
import { won } from './timeline.mjs';
import { placeOf, regulated } from './lotto.mjs';
import { rateText } from './hub.mjs'; // hub.mjs도 이 파일을 읽는다(돌고 도는 import) — 함수 안에서만 쓴다

export const PLACES = { 서울: 'seoul', 인천: 'incheon', 부산: 'busan', 세종: 'sejong' }; // hub.mjs open()이 cx.hubs에 이 키의 주소를 넣는다
const n = (v) => v.toLocaleString('ko-KR'), ym = (d) => `${+d.slice(0, 4)}년 ${+d.slice(5, 7)}월`, dot = (d) => `${+d.slice(0, 4)}.${+d.slice(5, 7)}.${+d.slice(8)}`, pct = (v) => (v > 0 && v < 0.005 ? '1% 미만' : `${Math.round(v * 100)}%`);
const nw = (t) => `<span class="az-nw">${t}</span>`, bare = (v) => won(v).replace('원', ''), cap = (b) => (b.caption ? `<p class="zc">${esc(b.caption)}</p>` : ''), note = (b, t = '') => (b.note || t ? `<p class="src">${esc(b.note || t)}</p>` : ''), none = (b, t) => `${cap(b)}<p class="zn">${esc(b.empty || t)}</p>${note(b)}`;
const plain = (cx, x) => cx.d.short?.[x.no] || x.name.replace(/\s*\([^)]*\)/g, '').trim(), nameOf = (cx, x) => { const u = cx.d.live?.[x.no], t = whole(plain(cx, x)); return u ? `<a href="${esc(u)}">${t}</a>` : t; };
const whole = (t) => esc(t).replace(/\S+-클래스/g, nw); // 「중흥S-클래스」가 붙임표에서 줄이 갈리지 않게
const big = (r) => (r >= 1000 ? `${n(Math.round(r))}대 1` : rateText(r)); // 네 자리부터는 소수를 뺀다

// 로그 눈금. 0.02대 1보다 낮은 것(신청이 없던 공고 포함)은 왼쪽 끝에 둔다
const LO = Math.log10(0.02), HI = Math.log10(200000), TICKS = [[0.1, '0.1'], [1, '1대 1'], [10, '10'], [100, '100'], [1000, '1,000'], [1e4, '1만'], [1e5, '10만']];
// 네모를 놓을 자리: 1대 1을 칸의 경계로 삼아(미만과 이상이 한 칸에 섞이지 않는다) 같은 칸에 든 것은 아래에서 위로 쌓는다
export function stack(list, X, pitch) {
  const cols = new Map(), one = X(1);
  for (const x of [...list].sort((a, b) => a.first.rate - b.first.rate)) { const r = x.first.rate, c = r < 1 ? Math.min(-1, Math.floor((X(r) - one) / pitch)) : Math.max(0, Math.floor((X(r) - one) / pitch)); cols.set(c, [...(cols.get(c) || []), x]); }
  return { top: Math.max(0, ...[...cols.values()].map((l) => l.length)), dots: [...cols].flatMap(([c, l]) => l.map((x, i) => ({ x: one + c * pitch, i, under: x.first.rate < 1 }))) };
}
const few = (b) => (b.under ? `미달 ${b.under}건` : '미달 없음');
function zband(cx, b) {
  const { Z } = cx;
  if (!Z.n) return none(b, '지난 1년 동안 신청 결과가 나온 무순위 공고가 없습니다.');
  const alt = `남은 세대가 적을수록 경쟁률이 높다. ${Z.bands.filter((q) => q.n).map((q) => `${q.name} ${q.n}건 중앙값 ${big(q.mid)}, ${few(q)}`).join('. ')}.`, f = (v) => +v.toFixed(1);
  const draw = (k, W, L, R, s, pitch) => {
    const X = (r) => L + ((Math.log10(Math.max(r, 0.02)) - LO) / (HI - LO)) * (W - L - R), wide = k === 'w', out = [], cuts = [], on = { d: '', u: '' };
    let y = 30;
    for (const q of Z.bands) {
      const st = stack(q.list, X, pitch), h = st.top * pitch, sub = `${n(q.n)}건, ${few(q)}`, y0 = y;
      y += wide ? Math.max(78, h + 44) : h + 60;
      // 휴대폰에서는 글자가 그림 위에 놓이므로 눈금선을 구간마다 글자 줄 아래에서 시작한다
      cuts.push([wide ? y0 : y0 + 51, y]);
      if (wide) out.push(`<text class="t" x="0" y="${f(y - 34)}">${q.name}</text><text class="s" x="0" y="${f(y - 9)}">${sub}</text>`);
      else out.push(`<text class="t" x="0" y="${y0 + 24}">${q.name}</text><text class="s" x="0" y="${y0 + 44}">${sub}</text>`);
      for (const p of st.dots) on[p.under ? 'u' : 'd'] += `M${f(p.x + (pitch - s) / 2)} ${f(y - 1 - p.i * pitch - pitch / 2)}h${s}`;
      if (q.n) {
        const mx = f(X(q.mid)), my = f(y - h - (wide ? 22 : 8)), end = mx > W - 150;
        out.push(`<path class="md" d="M${mx} ${my}V${f(y)}"/>`, wide ? `<text class="v" x="${end ? mx - 7 : mx + 7}" y="${f(my + 13)}"${end ? ' text-anchor="end"' : ''}>중앙값 ${big(q.mid)}</text>` : `<text class="v" x="${W}" y="${y0 + 24}" text-anchor="end">중앙값 ${big(q.mid)}</text>`);
      }
      out.push(`<path class="b" d="M${wide ? 0 : L} ${f(y)}H${W}"/>`);
    }
    const H = Math.ceil(y + 6), grid = TICKS.map(([r, t]) => `<path class="${r === 1 ? 'one' : 'g'}" d="${wide ? `M${f(X(r))} 24V${f(y)}` : `M${f(X(r))} 23v6${cuts.map(([a, z]) => `M${f(X(r))} ${f(a)}V${f(z)}`).join('')}`}"/><text class="${r === 1 ? 'a o1' : 'a'}" x="${f(X(r))}" y="16" text-anchor="middle">${t}</text>`).join('');
    return `<svg class="${k}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(b.alt || alt)}">${grid}<path class="d" stroke-width="${s}" d="${on.d}"/><path class="u" stroke-width="${s}" d="${on.u}"/>${out.join('')}</svg>`;
  };
  return `<figure class="zb">${cap(b)}<p class="key"><span class="o">1대 1 이상</span><span class="u">미달(1대 1 미만)</span><span class="m">중앙값</span></p>${draw('n', 358, 7, 1, 5, 6)}${draw('w', 960, 230, 1, 8, 9.6)}<figcaption>${note(b, `${ym(Z.from)}부터 나온 공고 ${n(Z.n)}건입니다. 네모 하나가 공고 하나이고, 가로 눈금은 한 칸마다 열 배씩 커집니다.`)}</figcaption></figure>`;
}

// 접수를 앞둔 공고를 날짜마다 한 묶음으로: 노란 칸에 날짜 한 번, 짙은 칸에 단지 목록. 접수 전이면 시작일로, 접수가 시작됐으면 마감일로 묶는다(지난 날짜를 크게 보여 주지 않게)
const kindOf = (x) => (x.secd === '불법행위 재공급' ? x.secd : x.special === '조합원 취소분' ? x.special : '무순위'), md = (d) => `${+d.slice(5, 7)}월 ${+d.slice(8)}일`, dow = (d) => `${'일월화수목금토'[new Date(`${d}T00:00:00Z`).getUTCDay()]}요일`;
const span = (a, b) => (!b || a === b ? md(a) : `${md(a)}~${a.slice(0, 7) === b.slice(0, 7) ? `${+b.slice(8)}일` : md(b)}`);
const fromText = (w) => `${w === '수도권' ? '서울·경기·인천' : w}에서 신청`;
function notice(cx, x) {
  // 같은 날 목록에 블록만 다른 단지가 둘이면(서수원 에피트 센트럴마크 M1BL·M2BL) 괄호의 블록 이름을 남긴다
  const name = cx.OPEN.some((y) => y !== x && plain(cx, y) === plain(cx, x)) ? x.name.replace(/\s*\(\d+차\)/g, '').trim() : plain(cx, x);
  const r = cx.receipt(x), at = (k) => x.phases.find((p) => p.k === k), [sp, gen, win] = ['sp', 'gen', 'win'].map(at), cnt = (k) => x.types.reduce((t, q) => t + (q[k] || 0), 0), split = cnt('special') > 0 && cnt('general') > 0;
  const top = x.types.reduce((a, t) => ((t.price || 0) > (a?.price || 0) ? t : a), null), many = new Set(x.types.map((t) => t.price)).size > 1, apart = sp && gen && span(sp.date, sp.end) !== span(gen.date, gen.end);
  const place = placeOf(x), who = cx.Z.who(x.no);
  // 접수가 하루이고 특별공급·일반공급 날이 같으면 노란 칸의 날짜로 충분하다
  const days = apart || split ? [['특별공급', sp, cnt('special')], ['일반공급', gen, cnt('general')]].filter(([, p, k]) => (apart ? p : k)).map(([k, p, c]) => nw(`${k}${split ? ` ${n(c)}세대` : ''}${apart ? `(${[p.date, p.end].filter((v, i, a) => v && a.indexOf(v) === i).map((v) => `${+v.slice(5, 7)}.${+v.slice(8)}`).join('~')})` : ''}`)).join(', ') : r.start !== r.end ? nw(`접수 ${span(r.start, r.end)}`) : '';
  return `<li><h3><a href="${esc(x.url)}"><span>${whole(name)}</span></a>${place ? ` <small>${place}</small>` : ''}</h3><p class="g">${[kindOf(x), who && `<b>${fromText(who)}</b>`, regulated(x) && '규제지역'].filter(Boolean).map((t) => nw(t)).join(' ')}</p><p class="q"><b>${n(x.fresh)}세대</b>${top?.price ? ` <span>${many ? '최고 ' : ''}분양가 <b>${won(top.price)}</b> <small>${Math.floor(top.area)}㎡</small></span>` : ''}</p><p class="w">${[win && `당첨 발표 ${md(win.date)}`, x.move && `입주 ${ym(`${String(x.move).slice(0, 4)}-${String(x.move).slice(4, 6)}`)}`].filter(Boolean).map(nw).join('<i>, </i>')}</p>${days ? `<p class="d">${days}</p>` : ''}</li>`;
}
function open(cx, b) {
  const at = `<p class="src">${ym(cx.today)} ${+cx.today.slice(8)}일 기준${cx.OPEN.some((x) => cx.Z.who(x.no)) ? '. 신청 지역은 공고일에 사는 곳으로 따집니다.' : ''}</p>`;
  if (!cx.OPEN.length) return `${at}<p class="none">${esc(b.empty || '지금 접수 중이거나 곧 접수가 시작되는 무순위 공고가 없습니다.')}</p>`;
  const on = (x) => cx.receipt(x).start <= cx.today, key = (x) => (on(x) ? `0${cx.receipt(x).end}` : `1${cx.receipt(x).start}`);
  return `${at}<div class="zu">${[...Map.groupBy(cx.OPEN, key)].sort(([a], [c]) => (a < c ? -1 : 1)).map(([k, l]) => { const now = k[0] === '0', d = k.slice(1); return `<div class="on"><div class="dt"><p><span>${now ? '접수 중' : l.every((x) => cx.receipt(x).end === d) ? '접수' : '접수 시작'}</span><b>${nw(md(d))}</b><span>${dow(d)}${now ? ' 마감' : ''}, ${n(l.length)}곳</span></p></div><ul class="in">${l.map((x) => notice(cx, x)).join('')}</ul></div>`; }).join('')}</div>`;
}

const rateBand = (q) => (q.name === '미달' ? '1순위 미달' : q.hi === Infinity ? `${q.lo}대 1 이상` : `${q.name}대 1`);
function zback(cx, b) {
  const rows = cx.Z.back.rows.filter((q) => q.n);
  if (!rows.length) return none(b, '비교할 수 있는 분양 공고가 아직 없습니다.');
  return `<figure class="zk">${cap(b)}<p class="key"><span class="y">무순위가 나온 단지</span><span class="e">나오지 않은 단지</span></p><ol>${rows.map((q) => `<li><h3>${nw(rateBand(q))}</h3><p class="c">${nw(`${n(q.n)}곳 가운데`)} <b>${n(q.back)}곳</b></p><div role="img" aria-label="${rateBand(q)}: ${n(q.n)}곳 가운데 ${n(q.back)}곳에서 무순위가 나옴">${'<i></i>'.repeat(q.back)}${'<u></u>'.repeat(q.n - q.back)}</div><p class="r">${q.back >= 3 ? `첫 무순위 물량은 모집 세대의 ${nw(pct(q.ratio))}` : ''}</p></li>`).join('')}</ol><figcaption>${note(b, '칸 하나가 단지 하나입니다. 물량 비율은 중앙값입니다.')}</figcaption></figure>`;
}

function zrounds(cx, b) {
  const l = cx.Z.rounds(b.no), first = cx.Z.firstOf(cx.Z.by.get(b.no)), x = first || l[0]?.x;
  if (!l.length) return none(b, '이 단지에는 무순위 공고가 없습니다.');
  const top = Math.max(...l.map((r) => r.sup)), rate = (r) => (r.rate == null ? '접수 전' : big(r.rate));
  return `<figure class="zr">${cap(b)}<h3>${nameOf(cx, x)}</h3>${first ? `<p class="fi">${nw(`${ym(first.date)} 분양`)}, ${nw(`${n(first.fresh)}세대 모집`)}${first.first ? `, ${nw(`1순위 ${rateText(first.first.rate)}`)}` : ''}</p>` : ''}<ol role="img" aria-label="${esc(`${plain(cx, x)}의 무순위 ${l.length}번. ${l.map((r) => `${dot(r.date)} ${r.sup}세대 ${rate(r)}`).join(', ')}`)}">${l.map((r) => `<li><span>${dot(r.date)}</span><div><i${r.rate != null && r.rate < 1 ? ' class="u"' : ''} style="width:${+((r.sup / top) * 100).toFixed(1)}%"></i><b>${n(r.sup)}<small>세대</small></b></div><span class="q">${rate(r)}</span></li>`).join('')}</ol><figcaption>${note(b, '날짜는 모집공고일, 막대는 그때 모집한 세대수, 오른쪽은 경쟁률입니다.')}</figcaption></figure>`;
}

function zrepeat(cx, b) {
  const used = new Set(b.all ? [] : cx.d.sections.flatMap((s) => s.body).filter((x) => x.block === 'zrounds').map((x) => cx.Z.rounds(x.no)[0]?.no)), l = cx.Z.repeats.filter((r) => !used.has(r.rounds[0].no)).slice(0, b.top || 8);
  if (!l.length) return none(b, '지난 1년 동안 무순위가 다시 나온 단지 가운데 5번 이상 되풀이한 곳이 없습니다.');
  return `<div class="zp"><table class="tb"><caption>${esc(b.caption || '무순위가 5번 이상 나온 단지')}</caption><thead><tr><th scope="col">단지</th><th scope="col">횟수</th><th scope="col">모집 세대</th><th scope="col">최근 경쟁률</th></tr></thead><tbody>${l.map(({ x, rounds, n: k }) => { const last = rounds.at(-1), got = rounds.findLast((r) => r.rate != null); return `<tr><td>${nameOf(cx, x)}<small>${nw(`${ym(x.date)} ${x.src === 'apt' ? '분양' : '첫 무순위'}`)}</small></td><td>${k}번</td><td>${n(last.sup)}세대<small>처음 ${n(rounds[0].sup)}세대</small></td><td>${got ? `${big(got.rate)}<small>${ym(got.date).replace(/^\d\d(\d\d)년/, '$1년')}</small>` : '<span class="na">접수 전</span>'}</td></tr>`; }).join('')}</tbody></table>${note(b)}</div>`;
}

function zgap(cx, b) {
  const all0 = cx.Z.gap, l = b.top && all0.length > b.top ? [...all0.slice(0, b.top - 1), all0.at(-1)] : all0;
  if (!l.length) return none(b, '비교할 만큼 거래가 쌓인 단지가 아직 없습니다.');
  const all = l.flatMap((g) => [g.price, g.mid]), step = Math.max(...all) - Math.min(...all) > 12e4 ? 4e4 : 2e4, lo = Math.floor((Math.min(...all) - step * 0.1) / step) * step, hi = Math.ceil((Math.max(...all) + step * 0.05) / step) * step, at = (v) => +(((v - lo) / (hi - lo)) * 100).toFixed(1), ticks = Array.from({ length: (hi - lo) / step + 1 }, (_, i) => lo + i * step);
  const lines = ticks.map((v) => `<s style="left:${at(v)}%"></s>`).join('');
  return `<figure class="zg">${cap(b)}<p class="key"><span class="p">무순위 분양가</span><span class="o">실거래 중앙값</span></p><ol><li class="ax" aria-hidden="true"><div class="tk">${ticks.map((v) => `<em style="left:${at(v)}%">${v / 1e4}${v ? '억' : ''}</em>`).join('')}</div></li>${l.map((g) => {
    const down = g.diff < 0, a = at(g.price), z = at(g.mid), say = g.diff ? `${bare(Math.abs(g.diff))}원 ${down ? '낮음' : '높음'}` : '분양가와 같음';
    return `<li><h3>${nameOf(cx, g.x)} <small>${nw(`전용 ${Math.floor(g.t.area)}㎡`)} ${nw(`경쟁률 ${big(g.rate)}`)}</small></h3><p class="pr"><small>분양가</small>${nw(bare(g.price))}</p><div class="tk" role="img" aria-label="분양가 ${bare(g.price)}원, 실거래 중앙값 ${bare(g.mid)}원, 실거래가 ${say}">${lines}<i style="left:${Math.min(a, z)}%;width:${+Math.abs(z - a).toFixed(1)}%"></i><b class="p" style="left:${a}%"></b><b style="left:${z}%"></b></div><p class="md"><small>${g.kind === 'silv' ? '분양권' : '매매'} ${n(g.n)}건<span> 중앙값</span></small>${nw(bare(g.mid))}</p><p class="df">실거래가 ${nw(say)}</p></li>`;
  }).join('')}</ol><figcaption>${note(b, '실거래는 전용면적이 같은 주택형의 신고 가격이고, 해제된 거래와 직거래는 뺐습니다.')}</figcaption></figure>`;
}

function zregion(cx, b) {
  const l = cx.Z.regions.filter((r) => r.n >= (b.min || 5) && r.name !== '기타' && !r.name.includes('·')), top = Math.max(...l.map((r) => r.n));
  if (!l.length) return none(b, '공고가 충분히 쌓인 지역이 아직 없습니다.');
  return `<div class="zo"><table class="tb"><caption>${esc(b.caption || '시·도별 무순위 공고')}</caption><thead><tr><th scope="col">지역</th><th scope="col">공고 수</th><th scope="col">경쟁률 중앙값</th><th scope="col">미달</th></tr></thead><tbody>${l.map((r) => { const u = cx.hubs?.[PLACES[r.name]], pc = (v) => +((v / top) * 100).toFixed(1); return `<tr><td>${u ? `<a href="${esc(u)}">${r.name}</a>` : r.name}<i style="width:${pc(r.n)}%"><u style="width:${+((r.under / r.n) * 100).toFixed(1)}%"></u></i></td><td>${n(r.n)}건</td><td>${big(r.mid)}</td><td>${r.under ? `${n(r.under)}건` : '없음'}</td></tr>`; }).join('')}</tbody></table>${note(b, '막대는 공고 수이고, 노란 부분이 미달된 공고입니다.')}</div>`;
}

function zflow(cx, b) {
  const p = cx.Z.pace, day = (v) => `${Number.isInteger(v) ? v : v.toFixed(1)}`, steps = [['모집공고', p.open], ['접수', p.win], ['당첨자 발표', p.con], ['계약']];
  if ([p.open, p.win, p.con].some((v) => v == null)) return none(b, '일정을 계산할 공고가 아직 없습니다.');
  return `<figure class="zf">${cap(b)}<ol>${steps.map(([k, v]) => `<li${v == null ? ' class="z"' : ` style="--d:${Math.max(3, Math.min(9, v))}"`}><h3>${k}</h3>${v == null ? '' : `<p><b>${day(v)}</b>일 뒤</p>`}</li>`).join('')}</ol><figcaption>${note({ note: `${b.note || `지난 1년의 무순위 공고 ${n(p.n)}건에서 단계 사이의 날수를 세어 가운데 값을 적었습니다.`} 단계마다 따로 구한 값이라 더한 날수와 전체 날수는 조금 다를 수 있습니다.` })}</figcaption></figure>`;
}
export const ZBLOCKS = { open, zband, zback, zrounds, zrepeat, zgap, zregion, zflow };

/* ---------- 점검 ---------- */
// 블록이 절의 첫 블록일 때의 바탕(inner_lotto.css와 inner.css)과, 블록이 놓일 수 있는 바탕
const LIGHT = ['흰색', '옅은 회색', '회청색'], GROUND = { open: '옅은 회색', zflow: '옅은 회색', zrounds: '회청색', zrepeat: '흰색', zregion: '흰색', table: '흰색', zband: '먹색', zgap: '먹색', zback: '남색' };
const FITS = { ...Object.fromEntries(['open', 'zflow', 'zrounds', 'zrepeat', 'zregion', 'table'].map((k) => [k, LIGHT])), zband: ['먹색'], zgap: ['먹색'], zback: ['먹색', '남색'] };
export function lottoIssues(cx) {
  const { Z, d } = cx, out = [];
  if (!Z.n) out.push('무순위 자료가 비어 있음 — node zip/apply_data.mjs --refresh');
  for (const g of Z.gapAll) if (g.bad) out.push(`gap: ${g.bad}`); else if (!g.price) out.push(`gap: ${g.x.no} ${g.t.ty}의 분양가가 자료에 없음`); 
  if (d.sections.some((s) => s.body.some((x) => x.block === 'zgap')) && Z.gap.length < 6) out.push(`gap: 거래가 5건 이상인 단지가 ${Z.gap.length}곳뿐 — 설정을 다시 고른다`); // 거래가 해제되어 5건 아래로 내려간 단지는 그림에서 저절로 빠진다(매일 갱신을 막지 않는다)
  // 절의 바탕은 첫 블록이 정한다. 뒤에 놓은 블록의 글자·칸이 그 바탕에서 안 보이는 조합을 잡는다
  for (const s of d.sections) { const l = s.body.filter((x) => x.block).map((x) => x.block), g = GROUND[l[0]]; for (const k of new Set(l.slice(1))) if (g && FITS[k] && !FITS[k].includes(g)) out.push(`「${s.h}」 절: ${k} 블록이 ${l[0]}의 바탕(${g})에서 잘 보이지 않음 — 절을 나눈다`); }
  for (const [no, to] of Object.entries(d.alias || {})) { const x = Z.by.get(no), y = to && Z.by.get(to); if (!x || (to && !(y && y.src === 'apt' && y.date < x.date))) out.push(`alias: ${!x ? `없는 공고 ${no}` : `${no}의 처음 공고가 될 수 없는 번호 ${to}`}`); }
  for (const b of d.sections.flatMap((s) => s.body).filter((x) => x.block === 'zrounds')) if (!Z.by.has(b.no)) out.push(`zrounds: 없는 공고 ${b.no}`);
  return out;
}
