// Ceny funduszy notowanych na Xetrze, w Amsterdamie i w Londynie, liczone na zamknięcie ich giełdy.
// Darmowych notowań tych giełd nie ma. Cenę wyznacza ETF z USA na ten sam indeks (ref): jego kurs o 17:35 czasu
// polskiego, kurs waluty z tej samej pory i jedna znana cena jednostki (config: usd). Zamknięcie w USA (22:00)
// i poranna tabela NBP potrafią dać wynik o 1–2% inny niż w XTB, a tak liczona cena różni się zwykle o ok. 0,1–0,3%.
// Zapisujemy tylko gotową cenę i stosunki kursów z jednego dnia, nie notowania dostawcy.
import { easterSunday } from './client/assets.js';
import { lastOnOrBefore } from './client/core.js';
import { liveChange } from './client/live.js';
import { addDays, instantAt, lastDayOfMonth, localTime, parseISO, toISO } from './lib/dates.js';
import { fetchWithRetry } from './lib/http.js';

const PL = 'Europe/Warsaw';
const NY = 'America/New_York';
const EU_MARKETS = ['DE', 'NL', 'UK'];
// Koniec sesji w Europie (czas polski): z fixingiem na zamknięciu i w dniu sesji skróconej.
const EU_OPEN = '09:00';
const EU_CLOSE = '17:35';
const EU_SHORT_CLOSE = '14:05';
const SURE_AFTER = '18:00'; // o tej porze kursy z 17:35 są już kompletne
// Początki przedziałów, z których bierzemy kurs z zamknięcia: pięciominutowe ETF-ów i półgodzinne walut.
const ETF_BARS = ['17:00', '17:30'];
const FX_BARS = ['16:00', '17:00'];
const HISTORY_DAYS = 90; // tyle dni wstecz uzupełniamy kursy z 17:35
const MAX_R = 0.1; // większa zmiana między 17:35 a zamknięciem w USA to błąd danych
const MAX_X = 0.05;
// Dwa razy w roku ETF-y iShares wypłacają dywidendę i ich kurs spada o ok. 1,5%, a fundusz, który ją reinwestuje, nie
// traci. Widać to po ETF-ie Vanguard na podobny rynek, z dywidendą w innym dniu. Dane dzienne uwzględniają ją następnego ranka.
const DIVIDEND_PEER = { IDEV: 'VEA', ACWX: 'VEA' };
const DIVIDEND_GAP = 0.008; // zwykła różnica między nimi w ciągu dnia jest kilka razy mniejsza

const TIINGO = 'https://api.tiingo.com';
// Kursy w ciągu dnia: wszystkie giełdy w USA, a gdy ten adres nie działa – sama giełda IEX.
const BARS = [
  (ticker, from) => `${TIINGO}/tiingo/equity/intraday/${ticker}/prices?startDate=${from}&resampleFreq=5min`,
  (ticker, from) => `${TIINGO}/iex/${ticker}/prices?startDate=${from}&resampleFreq=5min`,
];
const crossUrl = (currency, from) => `${TIINGO}/tiingo/fx/${currency.toLowerCase()}usd/prices?startDate=${from}&resampleFreq=30min`;

const round = (x, digits = 8) => Number(x.toPrecision(digits));
const ratio = (x) => Math.round(x * 1e6) / 1e6;

// ---------- Kalendarz giełd ----------
const dow = (iso) => parseISO(iso).getUTCDay();
const weekend = (iso) => dow(iso) % 6 === 0;
const workdayBefore = (iso) => (weekend(iso) ? workdayBefore(addDays(iso, -1)) : iso);
const workdayAfter = (iso) => (weekend(iso) ? workdayAfter(addDays(iso, 1)) : iso);
const monday = (year, month, n) => {
  const first = `${year}-${month}-01`;
  return addDays(first, ((8 - dow(first)) % 7) + 7 * (n - 1));
};
const lastMonday = (year, month) => {
  const last = lastDayOfMonth(`${year}-${month}`);
  return addDays(last, -((dow(last) + 6) % 7));
};

const calendars = new Map();
function calendar(market, year) {
  const key = `${market}|${year}`;
  if (calendars.has(key)) return calendars.get(key);
  const day = (md) => `${year}-${md}`;
  const easter = easterSunday(year);
  const closed = [addDays(easter, -2)];
  let short = [];
  if (market === 'US') {
    // Święto w sobotę: wolny piątek, w niedzielę: poniedziałek (Nowy Rok w sobotę nie jest przenoszony).
    const observed = (iso) => (dow(iso) === 6 ? addDays(iso, -1) : workdayAfter(iso));
    const thursday = `${year}-11-01`;
    closed.push(dow(day('01-01')) === 6 ? day('01-01') : workdayAfter(day('01-01')), monday(year, '01', 3), monday(year, '02', 3), lastMonday(year, '05'));
    closed.push(...['06-19', '07-04', '12-25'].map((md) => observed(day(md))), monday(year, '09', 1), addDays(thursday, ((11 - dow(thursday)) % 7) + 21));
  } else if (market === 'UK') {
    const christmas = workdayAfter(day('12-25'));
    closed.push(addDays(easter, 1), workdayAfter(day('01-01')), monday(year, '05', 1), lastMonday(year, '05'), lastMonday(year, '08'), christmas, workdayAfter(addDays(christmas, 1)));
    short = [workdayBefore(day('12-24')), workdayBefore(day('12-31'))];
  } else if (market === 'DE') {
    closed.push(addDays(easter, 1), ...['01-01', '05-01', '12-24', '12-25', '12-26', '12-31'].map(day));
    short = [workdayBefore(day('12-30'))];
  } else {
    closed.push(addDays(easter, 1), ...['01-01', '05-01', '12-25', '12-26'].map(day));
    short = [day('12-24'), day('12-31')];
  }
  const entry = { closed: new Set(closed), short: new Set(short) };
  calendars.set(key, entry);
  return entry;
}

/**
 * Sesja na giełdzie danego dnia: 'pelna', 'skrocona' (koniec ok. 13:30–14:05 czasu polskiego, przed otwarciem w USA)
 * albo null. market – końcówka symbolu z XTB: DE (Xetra), NL (Amsterdam), UK (Londyn) lub US.
 */
export function sessionType(market, iso) {
  if (weekend(iso)) return null;
  const { closed, short } = calendar(market, Number(iso.slice(0, 4)));
  return closed.has(iso) ? null : short.has(iso) ? 'skrocona' : 'pelna';
}

export const marketOf = (symbol) => symbol.slice(symbol.lastIndexOf('.') + 1);

// ---------- Kursy z 17:35 ----------
/** Kursy pięciominutowe ETF-u z USA → [[dzień, kurs o 17:35 czasu polskiego ÷ kurs zamknięcia tego dnia], …]. */
export function closeRatios(bars) {
  const days = new Map();
  for (const b of bars) {
    const price = Number(b.close);
    const time = new Date(b.date);
    const ny = localTime(time, NY);
    if (!(price > 0) || ny.time < '09:30' || ny.time >= '16:00') continue;
    const d = days.get(ny.date) ?? {};
    d.close = price;
    const pl = localTime(time, PL).time;
    if (pl >= ETF_BARS[0] && pl <= ETF_BARS[1]) d.europe = price;
    days.set(ny.date, d);
  }
  return [...days].filter(([, d]) => d.europe && Math.abs(d.europe / d.close - 1) <= MAX_R).map(([date, d]) => [date, ratio(d.europe / d.close)]);
}

const nbpCross = (fx, currency, day) => {
  const own = lastOnOrBefore(fx?.[currency], day)?.[1];
  const usd = lastOnOrBefore(fx?.USD, day)?.[1];
  return own && usd ? own / usd : null;
};

/** Kursy półgodzinne waluty do dolara → [[dzień, kurs z 17:30 ÷ kurs wyliczony z tabeli NBP], …]. */
export function crossRatios(bars, currency, fx) {
  const days = new Map();
  for (const b of bars) {
    const pl = localTime(new Date(b.date), PL);
    if (Number(b.close) > 0 && pl.time >= FX_BARS[0] && pl.time <= FX_BARS[1]) days.set(pl.date, Number(b.close));
  }
  return [...days].map(([d, rate]) => [d, rate / nbpCross(fx, currency, d)]).filter(([, x]) => Math.abs(x - 1) <= MAX_X).map(([d, x]) => [d, ratio(x)]);
}

function tiingoReader(apiKey, fetchImpl) {
  return async (url) => {
    const res = await fetchImpl(url, { label: 'Tiingo (kursy z 17:35)', retries: 1, headers: { Authorization: `Token ${apiKey}`, 'Content-Type': 'application/json' } });
    if (!res.ok) throw Object.assign(new Error(res.status === 429 ? 'Tiingo: limit zapytań' : `Tiingo: HTTP ${res.status}`), { status: res.status });
    const rows = await res.json();
    if (!Array.isArray(rows)) throw new Error('Tiingo: nieoczekiwana odpowiedź');
    return rows;
  };
}

/** Czytnik kursów pięciominutowych: adres, który zawiódł, nie jest już sprawdzany. Bez działającego adresu – błąd. */
function barsReader(read) {
  let sources = BARS;
  return async (ticker, from) => {
    let error = null;
    for (const source of sources) {
      try {
        const rows = await read(source(ticker.toLowerCase(), from));
        if (rows.length) return rows;
      } catch (err) {
        if (err.status === 429) throw err;
        error = err;
        sources = sources.filter((s) => s !== source);
      }
    }
    if (!sources.length) throw error;
    return [];
  };
}

/**
 * Uzupełnia zapisane stosunki kursów o brakujące dni z ostatnich trzech miesięcy: r – { ETF z USA: [[dzień, r], …] },
 * x – { waluta: [[dzień, x], …] }. refs – { ETF z USA: notowania dzienne }, currencies – waluty funduszy poza USD.
 * Jedno zapytanie na ETF i na walutę, niezależnie od liczby dni.
 */
export async function loadRatios({ refs, currencies, previous = null, fx, apiKey, now = new Date(), fetchImpl = fetchWithRetry }) {
  const out = { r: { ...(previous?.r ?? {}) }, x: { ...(previous?.x ?? {}) }, warnings: [] };
  if (!apiKey) return out;
  const since = addDays(toISO(now), -HISTORY_DAYS);
  const fill = async (store, key, days, load) => {
    const have = store[key] ?? [];
    const known = new Set(have.map(([d]) => d));
    const missing = new Set(days.filter((d) => d >= since && !known.has(d)));
    if (!missing.size) return;
    const fresh = (await load([...missing][0])).filter(([d]) => missing.has(d));
    if (fresh.length) store[key] = [...have, ...fresh].sort((a, b) => (a[0] < b[0] ? -1 : 1));
  };
  const read = tiingoReader(apiKey, fetchImpl);
  const bars = barsReader(read);
  const failed = (err) => {
    const text = `Kursy z zamknięcia giełd w Europie: ${err.message}. Ceny funduszy liczę z zamknięcia w USA.`;
    if (!out.warnings.includes(text)) out.warnings.push(text);
  };
  try {
    for (const [ticker, daily] of Object.entries(refs)) await fill(out.r, ticker, daily.map(([d]) => d), async (from) => closeRatios(await bars(ticker, from)));
  } catch (err) {
    failed(err);
    if (err.status === 429) return out;
  }
  const last = Object.values(refs).map((daily) => daily.at(-1)?.[0] ?? '').sort().at(-1);
  const days = [];
  for (let d = since; last && d <= last; d = addDays(d, 1)) if (EU_MARKETS.some((m) => sessionType(m, d))) days.push(d);
  try {
    for (const currency of currencies) await fill(out.x, currency, days, async (from) => crossRatios(await read(crossUrl(currency, from)), currency, fx));
  } catch (err) {
    failed(err);
  }
  return out;
}

// Ostatni kurs z dnia day w przedziałach zaczynających się od from do to: [początek przedziału, kurs] albo null.
function lastBar(bars, day, [from, to]) {
  let last = null;
  for (const b of bars) {
    const pl = localTime(new Date(b.date), PL);
    if (Number(b.close) > 0 && pl.date === day && pl.time >= from && pl.time <= to) last = [pl.time, Number(b.close)];
  }
  return last;
}

/**
 * Kursy z zamknięcia giełd w Europie w dniu day: etf – { ETF z USA: [początek przedziału, kurs] }, cross – { waluta:
 * kurs do dolara }. Czego nie udało się pobrać, tego brakuje, a error podaje powód.
 */
async function closingPrices({ tickers, currencies, day, apiKey, fetchImpl }) {
  const read = tiingoReader(apiKey, fetchImpl);
  const bars = barsReader(read);
  const out = { etf: {}, cross: {}, error: null };
  try {
    for (const ticker of tickers) out.etf[ticker] = lastBar(await bars(ticker, day), day, ETF_BARS);
    for (const currency of currencies) out.cross[currency] = lastBar(await read(crossUrl(currency, day)), day, FX_BARS)?.[1];
  } catch (err) {
    out.error = err;
  }
  return out;
}

// ---------- Cena funduszu ----------
/**
 * Cena jednostki dzień po dniu, w walucie notowania: { series: [[dzień, cena na zamknięcie giełdy], …], usd: [ostatni
 * dzień z USA, cena w dolarach przy tamtym zamknięciu] } albo null, gdy nie ma punktu odniesienia.
 * inst.usd – [dzień, cena jednostki w dolarach przy zamknięciu w USA], ref – notowania dzienne ETF-u z USA, known – usd
 * z poprzedniej aktualizacji (gdy dzień z konfiguracji wypadł już z danych). W dniu bez sesji w USA i przy skróconej
 * sesji w Europie liczy się poprzednie zamknięcie w USA.
 */
export function estimatePrices({ symbol, inst, ref, r = [], x = {}, fx, startDate, known = null }) {
  if (!inst.usd || !ref?.length) return null;
  const byDay = new Map(ref);
  const base = [inst.usd, known].find((p) => p && byDay.has(p[0]));
  if (!base) return null;
  const usdAt = (level) => (base[1] * level) / byDay.get(base[0]);
  const market = marketOf(symbol);
  const ratios = new Map(r);
  const crosses = new Map(x[inst.currency] ?? []);
  const last = ref.at(-1);
  const series = [];
  for (let d = startDate; d <= last[0]; d = addDays(d, 1)) {
    const type = sessionType(market, d);
    const us = type ? lastOnOrBefore(ref, d, type === 'skrocona') : null;
    const cross = inst.currency === 'USD' ? 1 : nbpCross(fx, inst.currency, d) * (crosses.get(d) ?? 1);
    if (us && cross) series.push([d, round((usdAt(us[1]) * (us[0] === d ? ratios.get(d) ?? 1 : 1)) / cross)]);
  }
  return series.length ? { series, usd: [last[0], round(usdAt(last[1]))] } : null;
}

// Dywidenda odcięta w tej sesji, jako część poprzedniego kursu zamknięcia.
function dividendToday(us, ref) {
  const own = liveChange(us, ref);
  const peer = liveChange(us, DIVIDEND_PEER[ref]);
  const gap = own && own[0] === peer?.[0] ? peer[1] - own[1] : 0;
  return gap > DIVIDEND_GAP ? gap : 0;
}

/**
 * Cena funduszy z dzisiejszej sesji: { date, q: { symbol: [cena, chwila, z której jest kurs, czy ostateczna] } }. Rano liczy się
 * ostatnie zamknięcie w USA, po otwarciu giełdy w USA bieżąca zmiana, a po 17:35 kurs z zamknięcia giełdy w Europie –
 * potem cena już się nie zmienia, tak jak w XTB. funds – [{ symbol, ref, currency, usd, last: ostatni dzień w danych
 * dziennych }], proxies – notowania dzienne ETF-ów, us – odczyt z sesji w USA (live.js), cross – kurs waluty do dolara.
 */
export async function pricesToday({ funds, proxies, us = null, cross, previous, now, apiKey, fetchImpl = fetchWithRetry, warn = () => {} }) {
  const { date: today, time } = localTime(now, PL);
  const q = previous?.date === today ? { ...previous.q } : {};
  const due = funds
    .map((f) => ({ ...f, session: sessionType(marketOf(f.symbol), today) }))
    .filter((f) => f.session && time >= EU_OPEN && f.last < today && !q[f.symbol]?.[2]);
  const usOpen = sessionType('US', today) !== null;
  const closing = due.filter((f) => f.session === 'pelna' && usOpen && time >= EU_CLOSE);
  let close = null;
  if (closing.length && apiKey) {
    const only = (key) => [...new Set(closing.map((f) => f[key]))];
    close = await closingPrices({ tickers: only('ref'), currencies: only('currency').filter((c) => c !== 'USD'), day: today, apiKey, fetchImpl });
    if (close.error) warn(`Kursy z zamknięcia giełd w Europie: ${close.error.message}.`);
  }

  for (const f of due) {
    const daily = proxies?.[f.ref];
    const known = lastOnOrBefore(daily, f.usd[0]);
    const last = lastOnOrBefore(daily, today, true);
    if (!last || known?.[0] !== f.usd[0]) continue;
    const set = (level, rate, at, final) => {
      const price = round((f.usd[1] * level) / known[1] / rate, 7);
      if (price > 0 && Number.isFinite(price)) q[f.symbol] = [price, at, final];
    };
    const dividend = dividendToday(us, f.ref);
    const atClose = closing.includes(f);
    const bar = close?.etf[f.ref];
    if (atClose && bar) {
      set(bar[1] + (us?.date === today ? last[1] * dividend : 0), close.cross[f.currency] ?? cross(f.currency), instantAt(today, EU_CLOSE, PL), bar[0] === ETF_BARS[1] || time >= SURE_AFTER);
      continue;
    }
    // Kursów z zamknięcia nie ma: odczyt z końca sesji jest bliższy prawdy niż wieczorny.
    if (atClose && q[f.symbol] && localTime(new Date(q[f.symbol][1]), PL).date === today) continue;
    const newer = us && us.date > last[0] && (us.date < today || f.session === 'pelna');
    const [base, change] = (newer && liveChange(us, f.ref)) || [];
    const from = base ? lastOnOrBefore(daily, base) : null;
    const final = f.session === 'skrocona' ? time >= EU_SHORT_CLOSE : !usOpen && time >= EU_CLOSE;
    if (from?.[0] === base && Number.isFinite(change)) set(from[1] * (1 + change + dividend), cross(f.currency), us.at, final);
    else set(last[1], cross(f.currency), instantAt(last[0], '16:00', NY), final);
  }
  return Object.keys(q).length ? { date: today, q } : previous;
}
