// Ceny funduszy notowanych na Xetrze, w Amsterdamie i w Londynie, liczone na zamknięcie ich giełdy.
// Darmowych notowań tych giełd nie ma. Cenę wyznacza ETF z USA na ten sam indeks (ref): jego kurs o 17:35 czasu
// polskiego, kurs waluty z tej samej pory i jedna znana cena jednostki (config: usd). Zamknięcie w USA (22:00)
// i poranna tabela NBP potrafią dać wynik o 1–2% inny niż w XTB, a tak liczona cena różni się zwykle o ok. 0,1–0,3%.
// Zapisujemy tylko gotową cenę i stosunki kursów z jednego dnia, nie notowania dostawcy.
import { lastOnOrBefore } from './client/core.js';
import { EU_CLOSE, EU_OPEN, EU_SHORT_CLOSE, closeLevels, nbpCross, sessionType, symbolMarket } from './client/exchanges.js';
import { liveChange } from './client/live.js';
import { addDays, instantAt, localTime, toISO } from './lib/dates.js';
import { fetchWithRetry } from './lib/http.js';

const PL = 'Europe/Warsaw';
const NY = 'America/New_York';
const EU_MARKETS = ['DE', 'NL', 'UK'];
const SURE_AFTER = '18:00'; // o tej porze kursy z 17:35 są już kompletne
// Początki przedziałów, z których bierzemy kurs z zamknięcia: pięciominutowe ETF-ów i półgodzinne walut.
const ETF_BARS = ['17:00', '17:30'];
const FX_BARS = ['16:00', '17:00'];
const HISTORY_DAYS = 90; // tyle dni wstecz uzupełniamy kursy z 17:35
const KEEP_DAYS = 400; // tak długo zostają w pliku notowania dzień po dniu (instruments.js); starsze – z końców miesięcy
const MAX_R = 0.1; // większa zmiana między 17:35 a zamknięciem w USA to błąd danych
const MAX_X = 0.05;
const MAX_DAY = 0.4; // większa zmiana w jeden dzień to raczej split
const LIBRARY_CURRENCIES = ['EUR', 'GBP']; // waluty ETF-ów z biblioteki poza dolarem; dla innych wystarcza kurs NBP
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
 * Czytnik kursów z zamknięcia giełd w Europie w dniu day. Zwraca { etf: { ETF z USA: [początek przedziału, kurs] }, cross:
 * { waluta: kurs do dolara }, error }. Czego nie udało się pobrać, tego brakuje, a error podaje powód. Każdy kurs jest
 * pobierany raz, chociaż korzystają z niego i fundusze strategii, i biblioteka.
 */
export function closingReader({ day, apiKey, fetchImpl = fetchWithRetry }) {
  const read = tiingoReader(apiKey, fetchImpl);
  const bars = barsReader(read);
  const seen = {};
  const once = async (key, load) => (key in seen ? seen[key] : (seen[key] = await load()));
  return async ({ tickers, currencies }) => {
    const out = { etf: {}, cross: {}, error: null };
    try {
      for (const ticker of tickers) out.etf[ticker] = await once(ticker, async () => lastBar(await bars(ticker, day), day, ETF_BARS));
      for (const currency of currencies) out.cross[currency] = await once(`waluta ${currency}`, async () => lastBar(await read(crossUrl(currency, day)), day, FX_BARS)?.[1]);
    } catch (err) {
      out.error = err;
    }
    return out;
  };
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
  const price = (level) => round((base[1] * level) / byDay.get(base[0]));
  const series = closeLevels({ market: symbolMarket(symbol), currency: inst.currency, ref, r, x: x[inst.currency], fx, from: startDate }).map(([d, level]) => [d, price(level)]);
  const last = ref.at(-1);
  return series.length ? { series, usd: [last[0], price(last[1])] } : null;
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
export async function pricesToday({ funds, proxies, us = null, cross, previous, now, apiKey, fetchImpl, readClose = null, warn = () => {} }) {
  const { date: today, time } = localTime(now, PL);
  const q = previous?.date === today ? { ...previous.q } : {};
  const due = funds
    .map((f) => ({ ...f, session: sessionType(symbolMarket(f.symbol), today) }))
    .filter((f) => f.session && time >= EU_OPEN && f.last < today && !q[f.symbol]?.[2]);
  const usOpen = sessionType('US', today) !== null;
  const closing = due.filter((f) => f.session === 'pelna' && usOpen && time >= EU_CLOSE);
  let close = null;
  if (closing.length && apiKey) {
    const only = (key) => [...new Set(closing.map((f) => f[key]))];
    close = await (readClose ?? closingReader({ day: today, apiKey, fetchImpl }))({ tickers: only('ref'), currencies: only('currency').filter((c) => c !== 'USD') });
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

// ---------- Biblioteka: pozostałe ETF-y ----------
// Ich ceny liczy przeglądarka (instruments.js, closeLevels), od ceny, którą zna użytkownik. Plik ma dane wszystkich ETF-ów
// z USA, według których wyceniamy bibliotekę, więc nie zdradza, co ktoś ma na koncie.
/**
 * Odczyt z dzisiejszej sesji: { date, at, final, usa, ch: { ETF z USA: [dzień zamknięcia, zmiana od niego, 1 – to kurs
 * z 17:35] }, cross: { waluta: kurs do dolara }, short – kursy walut z końca skróconej sesji }. usa – czy obejmuje
 * dzisiejszą sesję w USA. Po 17:35 odczyt się nie zmienia, a po 18:00 zastępują go dokładne kursy z zamknięcia.
 * proxies – notowania dzienne, us – odczyt z sesji w USA (live.js), cross – kurs waluty do dolara, readClose – closingReader.
 */
export async function libraryToday({ proxies, us = null, cross, previous, now, apiKey, fetchImpl, readClose = null, warn = () => {} }) {
  const { date, time } = localTime(now, PL);
  const sessions = EU_MARKETS.map((m) => sessionType(m, date));
  if (time < EU_OPEN || !sessions.some(Boolean)) return previous;
  const before = previous?.date === date ? previous : null;
  if (before?.final) return before;

  const usOpen = sessionType('US', date) !== null;
  const rates = Object.fromEntries(LIBRARY_CURRENCIES.map((c) => [c, ratio(cross(c))]).filter(([, rate]) => rate > 0));
  const ch = {};
  for (const [code, daily] of Object.entries(proxies ?? {})) if (us?.date > daily.at(-1)?.[0] && liveChange(us, code)) ch[code] = liveChange(us, code);
  const current = { date, at: now.toISOString(), final: !usOpen && time >= EU_CLOSE, usa: us?.date === date, ch, cross: rates };
  if (sessions.includes('skrocona') && time >= EU_SHORT_CLOSE) current.short = before?.short ?? rates;
  if (!usOpen || time < EU_CLOSE) return current;

  // Po zamknięciu liczy się odczyt najbliższy 17:35, aż będą kursy dokładnie z tej pory.
  const sure = time >= SURE_AFTER;
  const read = before && (sure || localTime(new Date(before.at), PL).time >= EU_CLOSE) ? before : current;
  if (!sure || !apiKey) return read;
  const left = Object.keys(proxies ?? {}).filter((code) => !read.ch[code]?.[2]);
  const close = await (readClose ?? closingReader({ day: date, apiKey, fetchImpl }))({ tickers: left, currencies: LIBRARY_CURRENCIES });
  if (close.error) warn(`Kursy z zamknięcia giełd w Europie: ${close.error.message}.`);
  const exact = { ...read.ch };
  for (const code of left.filter((c) => c in close.etf)) {
    const base = lastOnOrBefore(proxies[code], date, true);
    const change = close.etf[code] && base ? close.etf[code][1] / base[1] - 1 : null;
    if (change !== null && Math.abs(change) <= MAX_DAY) exact[code] = [base[0], ratio(change), 1];
    else if (exact[code]) exact[code] = [exact[code][0], exact[code][1], 1]; // bez transakcji o tej porze
  }
  const at1730 = Object.fromEntries(Object.entries(close.cross).filter(([, rate]) => rate > 0).map(([c, rate]) => [c, ratio(rate)]));
  return { ...read, at: close.error ? read.at : instantAt(date, EU_CLOSE, PL), final: !close.error, usa: read.usa || Object.values(close.etf).some(Boolean), ch: exact, cross: { ...read.cross, ...at1730 } };
}

/** Czy notowania dzienne (notowania.js) mają już kursy z zamknięcia z dnia day, więc odczyt z tego dnia nie jest potrzebny. */
export function libraryStored(notowania, day) {
  const { r = {}, x = {} } = notowania?.eu ?? {};
  const has = (pairs) => pairs?.some(([d]) => d === day);
  return Boolean(has(x.EUR) && (!sessionType('US', day) || Object.keys(notowania.proxies ?? {}).every((code) => has(r[code]))));
}

/**
 * Kursy z 17:35 z minionych dni dla wszystkich ETF-ów biblioteki: { r, x, warnings } jak w loadRatios. Po kolei: zapisane
 * wcześniej (previous – notowania.js z poprzedniej aktualizacji), policzone dla funduszy strategii (known), z odczytu
 * po ostatniej sesji (reading – libraryToday), a brakujące dni pobierane, najwyżej dla `limit` ETF-ów na raz.
 */
export async function libraryRatios({ proxies, previous = null, known = null, reading = null, fx, apiKey, now = new Date(), limit = 8, fetchImpl }) {
  const today = toISO(now);
  const codes = Object.keys(proxies ?? {});
  const daily = new Set(codes.flatMap((code) => proxies[code].map(([d]) => d)));
  const merge = (older = [], newer = []) => {
    const have = new Set(older.map(([d]) => d));
    return [...older, ...newer.filter(([d]) => !have.has(d))].filter(([d]) => d >= addDays(today, -KEEP_DAYS) || daily.has(d)).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  };
  const r = Object.fromEntries(codes.map((code) => [code, merge(previous?.eu?.r?.[code], known?.r?.[code])]));
  const x = Object.fromEntries(LIBRARY_CURRENCIES.map((c) => [c, merge(previous?.eu?.x?.[c], known?.x?.[c])]));
  if (reading?.final) {
    const day = reading.date;
    for (const code of codes) {
      const [base, change, exact] = reading.ch?.[code] ?? [];
      if (!exact) continue;
      // Zmianę liczono od zamknięcia z poprzedniego pliku: w nowym jest już niższe o dywidendę odciętą tego dnia.
      const from = lastOnOrBefore(previous?.proxies?.[code], base);
      const close = lastOnOrBefore(proxies[code], day);
      if (from?.[0] !== base || close?.[0] !== day) continue;
      const k = (from[1] * (1 + change)) / close[1];
      if (Math.abs(k - 1) <= MAX_R) r[code] = merge(r[code], [[day, ratio(k)]]);
    }
    for (const c of LIBRARY_CURRENCIES) {
      const k = reading.cross?.[c] / nbpCross(fx, c, day);
      if (Math.abs(k - 1) <= MAX_X) x[c] = merge(x[c], [[day, ratio(k)]]);
    }
  }
  // Tym ETF-om i walutom brakujące dni uzupełniły już ceny funduszy strategii.
  const missing = (code) => {
    if (known?.r?.[code]) return 0;
    const have = new Set(r[code].map(([d]) => d));
    return proxies[code].filter(([d]) => d >= addDays(today, -HISTORY_DAYS) && !have.has(d)).length;
  };
  const wanted = codes.map((code) => [code, missing(code)]).filter(([, n]) => n).sort((a, b) => b[1] - a[1]).slice(0, limit);
  return loadRatios({ refs: Object.fromEntries(wanted.map(([code]) => [code, proxies[code]])), currencies: LIBRARY_CURRENCIES.filter((c) => !known?.x?.[c]), previous: { r, x }, fx, apiKey, now, fetchImpl });
}
