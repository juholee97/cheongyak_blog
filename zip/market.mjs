// 심층 분석 글 「지금 시장」 칸 자료(2026-11-02 사용자 지시: 정책·거시·지금 시장과 이 청약의 관계를 함께 보라): 단지가 속한 시·군·구의 아파트 매매 흐름을
// 국토교통부 실거래가 API로 직접 계산한다 — 분기별 거래량·전용 3.3㎡당 중앙값, 2021년 이후 고점 대비 지금, 최근 12개월 거래량 변화, 분양권 거래, 신축(준공 5년 이내) 가격.
// node zip/market.mjs <시군구코드 5자리 | 주소>   → data/market/<코드>.json + 글자 요약(세션이 글에 옮긴다). 금리는 data/rates.json(한국은행 ECOS)을 함께 찍는다
// node zip/market.mjs --cache 26110,26140 202512 202612 [apt|silv]   요약 없이 거래 캐시만 채운다(지역 페이지 zip/hub.mjs의 gu·dong·resale 재료). 한 번에 4개까지, 시군구마다 건수만 찍는다
// 실거래 캐시(data/rtms_cache/<종류>_<코드>_<연월>.json)는 posts/trades.mjs와 같은 파일을 쓴다 — 신고 기한이 지난 달은 다시 받지 않는다.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { ROOT } from '../tistory/common.mjs';
import { dataKey, parseItems, perPy, locate } from '../posts/trades.mjs';
import { keyOf } from '../posts/map.mjs';
import { useApi, isBudgetError } from './guard.mjs';

const URL_OF = { apt: 'https://apis.data.go.kr/1613000/RTMSDataSvcAptTradeDev/getRTMSDataSvcAptTradeDev', silv: 'https://apis.data.go.kr/1613000/RTMSDataSvcSilvTrade/getRTMSDataSvcSilvTrade', rent: 'https://apis.data.go.kr/1613000/RTMSDataSvcAptRent/getRTMSDataSvcAptRent' };
// 전월세: 보증금·월세(만원). 월세 0 = 전세
const tag = (x, t) => (x.match(new RegExp(`<${t}>([^<]*)</${t}>`)) || [])[1]?.trim() ?? '';
const parseRent = (xml) => [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, x]) => ({ ar: +tag(x, 'excluUseAr'), deposit: +tag(x, 'deposit').replace(/,/g, ''), rent: +tag(x, 'monthlyRent').replace(/,/g, '') || 0, built: +tag(x, 'buildYear') || null }));
const FROM = '2021-01'; // 전고점(2021~2022)을 담는 시작 달

async function monthItems(lawd, ym, key, kind) {
  const f = join(ROOT, 'data/rtms_cache', `${kind}_${lawd}_${ym.replace('-', '')}.json`), today = new Date().toISOString().slice(0, 10);
  const hit = JSON.parse(await readFile(f, 'utf8').catch(() => 'null'));
  // 신고 기한이 30일이라 그 달이 끝나고 한 달이 더 지난 뒤에 받은 것만 굳은 것으로 본다(2026-12-25: 11월 4일에 받은 11월분이 29건인 채 남아 있던 일)
  const [y, m] = ym.split('-').map(Number), settled = new Date(Date.UTC(y, m + 1, 1)).toISOString().slice(0, 10);
  if (hit && (hit.at >= settled || hit.at === today)) return hit.items;
  const out = [];
  for (let page = 1; page <= 10; page++) {
    useApi('datago');
    const r = await fetch(`${URL_OF[kind]}?serviceKey=${encodeURIComponent(key)}&LAWD_CD=${lawd}&DEAL_YMD=${ym.replace('-', '')}&pageNo=${page}&numOfRows=1000`);
    const xml = await r.text();
    if (!r.ok || !/<resultCode>0*0<\/resultCode>/.test(xml)) throw new Error(`실거래 API ${ym} 응답 이상(HTTP ${r.status})`); // URL에 키가 있어 찍지 않는다
    const items = kind === 'rent' ? parseRent(xml) : parseItems(xml);
    out.push(...items);
    if (items.length < 1000) break;
  }
  await mkdir(join(ROOT, 'data/rtms_cache'), { recursive: true });
  await writeFile(f, JSON.stringify({ at: today, items: out }));
  return out;
}

const months = (from, to) => { const out = []; for (let [y, m] = from.split('-').map(Number); `${y}-${String(m).padStart(2, '0')}` <= to; m === 12 ? (y++, m = 1) : m++) out.push(`${y}-${String(m).padStart(2, '0')}`); return out; };
const median = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length ? Math.round(s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null; };
const qOf = (ym) => `${ym.slice(0, 4)}Q${Math.ceil(+ym.slice(5) / 3)}`;
const valid = (t) => !t.cancelled && !t.direct && t.amount && t.ar;
const pct = (a, b) => (a && b ? Math.round((a / b - 1) * 1000) / 10 : null);

// 순수 계산(검사 가능): 달별 거래 목록 → 요약
export function summarizeMarket(byMonth, silvByMonth, now, rentByMonth = {}) {
  const all = Object.entries(byMonth).flatMap(([ym, xs]) => xs.filter(valid).map((t) => ({ ...t, ym })));
  const quarters = {};
  for (const t of all) (quarters[qOf(t.ym)] ||= []).push(t);
  const thisQ = qOf(now.slice(0, 7));
  const q = Object.entries(quarters).sort(([a], [b]) => a.localeCompare(b)).map(([k, xs]) => ({ q: k, count: xs.length, perPy: median(xs.map((t) => perPy(t.amount, t.ar))), partial: k === thisQ }));
  const full = q.filter((x) => !x.partial && x.count >= 30); // 거래가 너무 적은 분기는 중앙값이 흔들린다
  const peak = full.reduce((a, b) => (b.perPy > (a?.perPy || 0) ? b : a), null), last = full.at(-1);
  const cur = now.slice(0, 7), back = (n) => { const [y, m] = cur.split('-').map(Number), t = y * 12 + m - 1 - n; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`; };
  const last12 = months(back(12), back(1)), prev12 = months(back(24), back(13)); // 이번 달(진행 중)은 뺀다
  const cnt = (list) => list.reduce((s, m) => s + (byMonth[m] || []).filter(valid).length, 0);
  const y = +now.slice(0, 4), recent = all.filter((t) => last12.includes(t.ym));
  const silv = Object.values(silvByMonth).flat().filter(valid);
  const jeonse = (list) => median(list.flatMap((m) => (rentByMonth[m] || []).filter((r) => !r.rent && r.deposit && r.ar).map((r) => perPy(r.deposit, r.ar))));
  const j12 = jeonse(last12), jPrev = jeonse(prev12), all12 = median(recent.map((t) => perPy(t.amount, t.ar)));
  return {
    quarters: q,
    peak: peak && { q: peak.q, perPy: peak.perPy }, last: last && { q: last.q, perPy: last.perPy, count: last.count }, fromPeak: pct(last?.perPy, peak?.perPy),
    trades12: cnt(last12), trades12prev: cnt(prev12), tradesChange: pct(cnt(last12), cnt(prev12)), window: `${last12[0]}~${last12.at(-1)}`,
    new5: (() => { const xs = recent.filter((t) => t.built && t.built >= y - 5); return { count: xs.length, perPy: median(xs.map((t) => perPy(t.amount, t.ar))) }; })(),
    all12,
    jeonse12: j12, jeonsePrev: jPrev, jeonseChange: pct(j12, jPrev), jeonseRatio: j12 && all12 ? Math.round((j12 / all12) * 1000) / 10 : null, // 전세가율 = 전세 중앙값 ÷ 매매 중앙값(같은 12개월)
    silv12: { count: silv.length, perPy: median(silv.map((t) => perPy(t.amount, t.ar))) },
  };
}

export async function market(lawd, { now = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10) } = {}) { // 한국 날짜
  const key = await dataKey();
  if (!key) throw new Error('.env DATA_GO_KR_KEY 없음');
  const ms = months(FROM, now.slice(0, 7)), byMonth = {}, silvByMonth = {};
  for (const m of ms) byMonth[m] = await monthItems(lawd, m, key, 'apt');
  for (const m of ms.slice(-13, -1)) silvByMonth[m] = await monthItems(lawd, m, key, 'silv');
  const rentByMonth = {};
  for (const m of ms.slice(-25, -1)) rentByMonth[m] = await monthItems(lawd, m, key, 'rent');
  const rate = JSON.parse(await readFile(join(ROOT, 'data/rates.json'), 'utf8').catch(() => '{}')).mortgage || null;
  const out = { lawd, at: now, src: '국토교통부 아파트 매매·분양권 전매·전월세 실거래가(해제·직거래 제외, 전용 3.3㎡당 중앙값)', ...summarizeMarket(byMonth, silvByMonth, now, rentByMonth), rate };
  await mkdir(join(ROOT, 'data/market'), { recursive: true });
  await writeFile(join(ROOT, 'data/market', `${lawd}.json`), JSON.stringify(out, null, 1));
  return out;
}

// 캐시만 채우기: 받지 못한 달은 끝까지 간 뒤 따로 알리고, 하루 한도에 닿으면 거기서 멈춘다. 돌려주는 값은 { 시군구: { n: 건수, bad: [못 받은 달] } }
// 몰아서 부르면 HTTP 429(2026-12-25: 1.5초에 170번)가 온다 — 요청 뒤 rest만큼 쉬고, 429면 모두 기다렸다가(rest의 8·16·32배) 다시 부른다. 세 번을 기다려도 429면 그만둔다
export async function fillCache(lawds, from, to, kind = 'apt', { get = monthItems, rest = 700 } = {}) {
  const key = get === monthItems ? await dataKey() : 'x';
  if (!key) throw new Error('.env DATA_GO_KR_KEY 없음');
  const jobs = lawds.flatMap((l) => months(from, to).map((m) => [l, m])), out = Object.fromEntries(lawds.map((l) => [l, { n: 0, bad: [] }])), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let next = 0, stop = null, until = 0;
  const one = async (l, m) => {
    for (let i = 0; !stop; i++) {
      await sleep(Math.max(0, until - Date.now()));
      const t = Date.now();
      try { const xs = await get(l, m, key, kind); out[l].n += xs.length; if (Date.now() - t > 20) await sleep(rest); return; } catch (e) { // 캐시에서 읽은 달은 쉬지 않는다
        if (isBudgetError(e)) stop = e;
        else if (!/HTTP 429/.test(e.message)) return void out[l].bad.push(`${m}(${/^실거래 API/.test(e.message) ? e.message : e.name})`); // 주소에 키가 있어 다른 오류는 이름만 남긴다
        else if (i >= 3) stop = new Error('실거래 API가 요청을 막고 있음(HTTP 429) — 조금 뒤 같은 명령을 다시(받은 달은 캐시에 남아 있다)');
        else until = Date.now() + rest * 8 * 2 ** i;
      }
    }
  };
  await Promise.all(Array.from({ length: 4 }, async () => { while (next < jobs.length && !stop) await one(...jobs[next++]); }));
  if (stop) throw stop;
  return out;
}

export const marketText = (m) => [
  `시군구 ${m.lawd} (${m.at} 기준, ${m.src})`,
  `분기별 거래량·3.3㎡당 중앙값(만원): ${m.quarters.map((x) => `${x.q}${x.partial ? '(진행 중)' : ''} ${x.count}건 ${x.perPy}`).join(' / ')}`,
  `2021년 이후 고점: ${m.peak?.q} ${m.peak?.perPy}만원 → 최근 완결 분기 ${m.last?.q} ${m.last?.perPy}만원 (고점 대비 ${m.fromPeak}%)`,
  `최근 12개월(${m.window}) 거래 ${m.trades12}건, 그 전 12개월 ${m.trades12prev}건 (${m.tradesChange}%)`,
  `최근 12개월 3.3㎡당 중앙값: 전체 ${m.all12}만원, 준공 5년 이내 ${m.new5.perPy}만원(${m.new5.count}건), 분양권 ${m.silv12.perPy}만원(${m.silv12.count}건)`,
  `전세 3.3㎡당 보증금 중앙값: 최근 12개월 ${m.jeonse12}만원, 그 전 12개월 ${m.jeonsePrev}만원 (${m.jeonseChange}%), 전세가율 약 ${m.jeonseRatio}%`,
  m.rate && `주택담보대출 금리 ${m.rate.rate}% (${m.rate.month}, ${m.rate.src})`,
].filter(Boolean).join('\n');

if (process.argv[1]?.endsWith('market.mjs')) {
  const a = process.argv[2];
  if (a === '--self-check') {
    const t = (ym, amount, built = 2010) => ({ ym, amount, ar: 84, built, cancelled: false, direct: false });
    const by = { '2021-10': Array(40).fill(t('2021-10', 100000)), '2024-01': Array(40).fill(t('2024-01', 80000)), '2025-11': Array(10).fill(t('2025-11', 85000, 2024)), '2026-10': Array(20).fill(t('2026-10', 90000)), '2026-11': [t('2026-11', 99999)] };
    const s = summarizeMarket(by, {}, '2026-11-02');
    const { strict: assert } = await import('node:assert');
    assert.equal(s.peak.q, '2021Q4'); assert.equal(s.last.q, '2024Q1'); assert.equal(s.fromPeak, -20); // 30건 미만 분기는 고점·최근 계산에서 빠진다
    assert.equal(s.quarters.at(-1).partial, true); assert.equal(s.trades12, 30); assert.equal(s.new5.count, 10);
    // 캐시만 채우기: 달·시군구를 빠짐없이, 한 번에 4개까지. 못 받은 달은 따로 남고 한도에 닿으면 멈춘다
    let on = 0, most = 0; const seen = [], got = await fillCache(['26110', '26140'], '2025-12', '2026-02', 'silv', { rest: 1, get: async (l, m, _, k) => { most = Math.max(most, ++on); await new Promise((r) => setTimeout(r, 5)); on--; seen.push(`${k}_${l}_${m}`); if (l === '26140' && m === '2026-01') throw new TypeError('주소?serviceKey=비밀'); return [1, 2]; } });
    assert.deepEqual([got, seen.length, most], [{ 26110: { n: 6, bad: [] }, 26140: { n: 4, bad: ['2026-01(TypeError)'] } }, 6, 4]);
    let calls = 0; await assert.rejects(fillCache(['26110'], '2025-01', '2026-12', 'apt', { rest: 1, get: async () => { calls++; throw new Error('API_BUDGET:datago'); } }), /API_BUDGET/); assert.ok(calls <= 4);
    let busy = 2; const slow = await fillCache(['26110'], '2026-01', '2026-03', 'apt', { rest: 1, get: async () => { if (busy-- > 0) throw new Error('실거래 API 응답 이상(HTTP 429)'); return [1]; } }); assert.deepEqual(slow, { 26110: { n: 3, bad: [] } });
    calls = 0; await assert.rejects(fillCache(['26110'], '2025-01', '2026-12', 'apt', { rest: 1, get: async () => { calls++; throw new Error('실거래 API 응답 이상(HTTP 429)'); } }), /요청을 막고 있음/); assert.ok(calls <= 16);
    console.log('market self-check ok');
  } else if (a === '--cache') {
    const [lawds, from, to, kind = 'apt'] = process.argv.slice(3), dash = (x) => `${x.slice(0, 4)}-${x.slice(4)}`;
    if (!/^\d{5}(,\d{5})*$/.test(lawds || '') || ![from, to].every((x) => /^\d{4}(0[1-9]|1[0-2])$/.test(x || '')) || from > to || !['apt', 'silv'].includes(kind)) { console.log('node zip/market.mjs --cache 26110,26140 202512 202612 [apt|silv]'); process.exit(1); }
    const got = await fillCache([...new Set(lawds.split(','))], dash(from), dash(to), kind).catch((e) => { console.log(e.message); process.exit(1); });
    for (const [l, x] of Object.entries(got)) console.log(`${kind} ${l} ${from}~${to} ${x.n}건${x.bad.length ? ` — 못 받은 달 ${x.bad.sort().join(', ')}` : ''}`);
    if (Object.values(got).some((x) => x.bad.length)) process.exitCode = 1;
  } else if (!a) console.log('node zip/market.mjs <시군구코드 5자리 | 주소> | --cache <코드,코드> <부터> <까지> [apt|silv] | --self-check');
  else {
    const lawd = /^\d{5}$/.test(a) ? a : (await locate(a, await keyOf()))?.lawd;
    if (!lawd) { console.log('시군구코드를 못 찾음'); process.exit(1); }
    console.log(marketText(await market(lawd)));
  }
}
