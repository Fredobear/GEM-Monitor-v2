// Kursy w ciągu dnia: mały plik docs/data/teraz.js, który w dni robocze GitHub Actions odświeża co ok. pół godziny (node src/cli.js auto).
//   • GPW i NewConnect – tabele notowań gpw.pl i newconnect.pl, opóźnione o 15 minut,
//   • ETF-y z USA, według których wyceniamy fundusze UCITS, i obserwowane akcje z USA – Tiingo IEX (jedno zapytanie na
//     całą listę); publikujemy tylko zmianę procentową od ostatniego zamknięcia, nie ceny,
//   • fundusze z Xetry, Amsterdamu i Londynu – cena policzona ze zmiany ETF-u z USA (europa.js). Dla funduszy strategii
//     gotowa, a pozostałe ETF-y z biblioteki przelicza przeglądarka: tu są tylko zmiany i kursy walut z tej samej chwili,
//   • kursy walut – rynkowe z CoinGecko (do wartości funduszy, tak jak w XTB) i NBP (dni robocze, ok. 12:00),
//   • cena złota – NBP, kryptowaluty – CoinGecko.
// Sygnał GEM powstaje tylko z cen zamknięcia w pełnej aktualizacji – kursy z sesji na niego nie wpływają.
// Każde źródło może zawieść osobno: zostaje wtedy jego poprzedni odczyt. Blok starszy niż dane dzienne znika z pliku.
import path from 'node:path';
import { fetchWithRetry } from './lib/http.js';
import { addDays, addMonths, lastClosedMonth, localTime, toISO } from './lib/dates.js';
import { readDataScript, writeDataScript } from './lib/datafile.js';
import { NC_URL, loadCatalog, parseNewConnect, readNotowania, tiingoSymbol } from './instruments.js';
import { FX_CODES, mergePairs } from './prices.js';
import { closingReader, libraryStored, libraryToday, pricesToday } from './europa.js';
import { readJson } from './state.js';
import { parseGold } from './gold.js';
import { parseMarkets } from './crypto.js';
import { buildFunds, readFunds, writeFunds } from './funds.js';
import { liveSame } from './client/live.js';
import { lastOnOrBefore } from './client/core.js';

const GPW = 'https://www.gpw.pl/ajaxindex.php';
const GPW_ETF_URL = `${GPW}?action=GPWQuotationsETF&start=ajaxList&page=etfy`;
const GPW_SHARES_URL = `${GPW}?action=GPWQuotations&start=showTable&tab=all&lang=PL&full=1`;
const NBP = 'https://api.nbp.pl/api';
const IEX = 'https://api.tiingo.com/iex/';
const COINGECKO = 'https://api.coingecko.com/api/v3/coins/markets';
const COINGECKO_RATES = 'https://api.coingecko.com/api/v3/exchange_rates';
const SPOT_DAYS = 7; // kurs rynkowy walut z ostatniego tygodnia; dłuższą historię trzyma pełna aktualizacja

// Godziny lokalne giełd. Po „final” odczyt jest już kursem zamknięcia i nie trzeba go powtarzać.
const GPW_HOURS = { from: '09:20', final: '17:25' };
const US_HOURS = { from: '09:35', final: '16:20' };
const NBP_FROM = '11:45';
const FUNDS_HOURS = { from: '09:00', to: '22:00', everyMs: 4 * 3600 * 1000 };
// Większa zmiana w jeden dzień to raczej split albo błąd danych niż rynek.
const MAX_CHANGE = 0.4;
const RETRY_AFTER_MS = 2 * 3600 * 1000;
// Od rana do zamknięcia giełd w USA kursy odświeża każde uruchomienie, w nocy i w weekend (kryptowaluty) jedno na kilka godzin.
const DAY_HOURS = { from: '07:00', to: '23:00' };
const QUIET_EVERY_MS = 4 * 3600 * 1000;

/** Tabela notowań z gpw.pl → { date: dzień sesji, at: godzina ostatniej transakcji, prices: Map(ISIN → kurs) }. */
export function parseGpwTable(html) {
  const text = String(html ?? '');
  const day = /(\d{2})-(\d{2})-(\d{4}),\s*dane opóźnione/.exec(text);
  let at = null;
  for (const [, h, m] of text.matchAll(/<td[^>]*>\s*([01]\d|2[0-3]):([0-5]\d):[0-5]\d\s*<\/td>/g)) if (!at || `${h}:${m}` > at) at = `${h}:${m}`;
  return { date: day ? `${day[3]}-${day[2]}-${day[1]}` : null, at, prices: parseNewConnect(text) };
}

const lastDate = (pairs) => pairs?.at(-1)?.[0] ?? '';

/**
 * Buduje odczyt kursów. previous – poprzednia zawartość pliku, notowania – docs/data/notowania.js z pełnej aktualizacji
 * (punkt odniesienia dla zmian ETF-ów z USA), prices – docs/data/prices.json (fundusze strategii i ich znane ceny),
 * catalog – katalog instrumentów XTB (ISIN → symbol).
 */
export async function buildLive({ previous = null, notowania = null, prices = null, catalog = null, config = {}, env = process.env, now = new Date(), fetchImpl = fetchWithRetry } = {}) {
  const warnings = [];
  const pl = localTime(now, 'Europe/Warsaw');
  const ny = localTime(now, 'America/New_York');
  const workday = (t) => t.dow >= 1 && t.dow <= 5;
  // Plik sprzed zmiany układu miał jeden dzień odniesienia (base) dla wszystkich ETF-ów: ten odczyt pobieramy od nowa.
  const previousUs = previous?.us?.base ? undefined : previous?.us;

  const get = async (url, label, headers = {}) => {
    const res = await fetchImpl(url, { label, headers, retries: 1, timeoutMs: 45000 });
    if (!res.ok) throw Object.assign(new Error(res.status === 429 ? `${label}: chwilowy limit zapytań` : `${label}: HTTP ${res.status}`), { status: res.status });
    return res;
  };

  // GPW: tabela ETF-ów podaje dzień sesji, więc pobieramy ją pierwszą – w święto na niej kończymy.
  const gpw = async () => {
    const prev = previous?.gpw;
    if (!workday(pl) || pl.time < GPW_HOURS.from || (prev?.date === pl.date && prev.final)) return prev;
    const etf = parseGpwTable(await (await get(GPW_ETF_URL, 'GPW – ETF-y')).text());
    if (etf.date !== pl.date) return prev;
    const [shares, nc] = await Promise.allSettled([
      get(GPW_SHARES_URL, 'GPW – akcje').then(async (r) => parseGpwTable(await r.text())),
      get(NC_URL, 'NewConnect').then(async (r) => parseGpwTable(await r.text())),
    ]);
    for (const r of [shares, nc]) if (r.status === 'rejected') warnings.push(r.reason.message);
    const symbols = new Map();
    for (const it of catalog?.items ?? []) if (it[0].endsWith('.PL')) symbols.set(it[2], [...(symbols.get(it[2]) ?? []), it[0]]);
    const q = prev?.date === etf.date ? { ...prev.q } : {};
    // Kolejność od najmniej do najważniejszego źródła: ten sam ISIN z głównego parkietu nadpisuje NewConnect.
    for (const table of [nc.value, shares.value, etf]) for (const [isin, price] of table?.prices ?? []) for (const sym of symbols.get(isin) ?? []) q[sym] = price;
    const at = [etf.at, shares.value?.at].filter(Boolean).sort().at(-1);
    if (!at || !Object.keys(q).length) return prev;
    return { date: etf.date, at, final: pl.time >= GPW_HOURS.final && shares.status === 'fulfilled', q };
  };

  // USA: zmiana od ostatniego zamknięcia, które mamy w danych dziennych (nie od „prevClose” dostawcy) – dzięki temu
  // wynik jest poprawny także wtedy, gdy w danych dziennych brakuje ostatniej sesji. Dane dzienne różnych ETF-ów
  // przychodzą o różnej porze, więc każdy ma własny dzień odniesienia, a ETF, który ma już zamknięcie z tej sesji,
  // bierze zmianę z danych dziennych.
  const usDaily = (key) => (key.endsWith('.US') ? notowania?.quotes?.[key] : notowania?.proxies?.[key]);
  const us = async () => {
    const prev = previousUs;
    if (!env.TIINGO_API_KEY || !workday(ny) || ny.time < US_HOURS.from || (prev?.date === ny.date && prev.final)) return prev;
    const all = [...Object.keys(notowania?.proxies ?? {}), ...(notowania?.watchlist ?? []).filter((s) => s.endsWith('.US'))]
      .map((key) => ({ key, ticker: tiingoSymbol(key), base: lastOnOrBefore(usDaily(key), ny.date, true), close: lastOnOrBefore(usDaily(key), ny.date) }))
      .filter((r) => r.base);
    const refs = all.filter((r) => r.close[0] < ny.date);
    if (!refs.length) return prev;
    const headers = { Authorization: `Token ${env.TIINGO_API_KEY}`, 'Content-Type': 'application/json' };
    const read = async (url) => {
      const json = await (await get(url, 'Tiingo (kursy z sesji)', headers)).json();
      if (!Array.isArray(json)) throw new Error('Tiingo (kursy z sesji): nieoczekiwana odpowiedź');
      return json;
    };
    let rows;
    try {
      rows = await read(`${IEX}?tickers=${refs.map((r) => r.ticker.toLowerCase()).join(',')}`);
    } catch (err) {
      // Zły klucz albo limit: kolejne zapytania też by się nie udały.
      if ([401, 403, 429].includes(err.status)) throw err;
      rows = [];
      const own = new Set([...Object.values(config.assets ?? {}).map((a) => a.proxy), ...Object.values(config.portfolio?.instruments ?? {}).map((i) => i.ref)]);
      for (const r of refs.filter((x) => own.has(x.key))) rows.push(...(await read(`${IEX}${r.ticker.toLowerCase()}`)));
    }
    const byTicker = new Map(rows.map((r) => [String(r.ticker ?? '').toUpperCase(), r]));
    const ch = {};
    let at = '';
    const set = (key, base, price) => {
      const change = price / base[1] - 1;
      if (Math.abs(change) > MAX_CHANGE) return false;
      ch[key] = [base[0], Math.round(change * 1e6) / 1e6];
      return true;
    };
    for (const { key, ticker, base } of refs) {
      const row = byTicker.get(ticker.toUpperCase());
      const price = Number(row?.tngoLast ?? row?.last);
      const time = new Date(row?.timestamp ?? NaN);
      if (!(price > 0) || Number.isNaN(time.getTime()) || localTime(time, 'America/New_York').date !== ny.date) continue;
      if (set(key, base, price) && time.toISOString() > at) at = time.toISOString();
    }
    if (!at) return prev; // święto w USA albo brak transakcji
    for (const { key, base, close } of all) if (close[0] === ny.date) set(key, base, close[1]);
    return { date: ny.date, at, final: ny.time >= US_HOURS.final, ch };
  };

  const nbpDue = (block) => workday(pl) && pl.time >= NBP_FROM && block?.date !== pl.date;
  const fx = async () => {
    if (!nbpDue(previous?.fx)) return previous?.fx;
    const [table] = await (await get(`${NBP}/exchangerates/tables/a/?format=json`, 'NBP – kursy walut', { Accept: 'application/json' })).json();
    const rates = Object.fromEntries((table?.rates ?? []).filter((r) => FX_CODES.includes(r.code) && r.mid > 0).map((r) => [r.code, r.mid]));
    return table?.effectiveDate && Object.keys(rates).length ? { date: table.effectiveDate, rates } : previous?.fx;
  };
  const gold = async () => {
    if (!nbpDue(previous?.gold)) return previous?.gold;
    const last = parseGold(await (await get(`${NBP}/cenyzlota/?format=json`, 'NBP – cena złota', { Accept: 'application/json' })).json())?.at(-1);
    return last ? { date: last[0], price: last[1] } : previous?.gold;
  };
  const gecko = (url, label) => get(url, label, { Accept: 'application/json', ...(env.COINGECKO_API_KEY ? { 'x-cg-demo-api-key': env.COINGECKO_API_KEY } : {}) }).then((r) => r.json());
  // Kursy podane jako cena bitcoina w różnych walutach: iloraz dwóch z nich to kurs waluty w złotych.
  const spot = async () => {
    const { rates } = await gecko(COINGECKO_RATES, 'CoinGecko (kursy walut)');
    const q = {};
    for (const code of FX_CODES) {
      const rate = Number((rates?.pln?.value / rates?.[code.toLowerCase()]?.value).toPrecision(5));
      if (rate > 0 && Number.isFinite(rate)) q[code] = mergePairs((previous?.spot?.q?.[code] ?? []).filter(([d]) => d >= addDays(pl.date, -SPOT_DAYS)), [[pl.date, rate]]);
    }
    if (!Object.keys(q).length) throw new Error('CoinGecko (kursy walut): brak danych');
    return { at: now.toISOString(), q };
  };
  const crypto = async () => {
    const url = `${COINGECKO}?vs_currency=pln&per_page=${config.aktywa?.kryptoTop ?? 100}&page=1&order=market_cap_desc&sparkline=false&price_change_percentage=24h`;
    const coins = parseMarkets(await gecko(url, 'CoinGecko'));
    if (!coins?.length) throw new Error('CoinGecko: pusta lista kryptowalut');
    return { date: now.toISOString().slice(0, 10), at: now.toISOString(), q: Object.fromEntries(coins.map((c) => [c.id, [c.price, c.ch.d1 ?? null]])) };
  };

  const data = { updatedAt: now.toISOString(), daily: notowania?.updatedAt ?? null };
  const sources = { gpw, us, fx, spot, gold, crypto };
  const results = await Promise.allSettled(Object.values(sources).map((load) => load()));
  Object.keys(sources).forEach((key, i) => {
    const r = results[i];
    if (r.status === 'rejected') warnings.push(`${r.reason.message} – zostaje poprzedni odczyt.`);
    const block = r.status === 'fulfilled' ? r.value : key === 'us' ? previousUs : previous?.[key];
    if (block) data[key] = block;
  });
  // Cena funduszy z giełd w Europie korzysta z odczytów powyżej, więc powstaje po nich.
  const funds = Object.entries(prices?.instruments ?? {}).filter(([, i]) => i.est && i.usd).map(([symbol, i]) => ({ symbol, ref: i.proxy, currency: i.currency, usd: i.usd, last: lastDate(i.series) }));
  const cross = (code) => {
    if (code === 'USD') return 1;
    const [own, usd] = [code, 'USD'].map((c) => data.spot?.q[c]?.at(-1));
    if (own?.[0] === pl.date && usd?.[0] === pl.date) return own[1] / usd[1];
    return lastOnOrBefore(prices?.fx?.[code], pl.date)?.[1] / lastOnOrBefore(prices?.fx?.USD, pl.date)?.[1];
  };
  const shared = { proxies: notowania?.proxies, us: data.us, cross, now, apiKey: env.TIINGO_API_KEY, readClose: closingReader({ day: pl.date, apiKey: env.TIINGO_API_KEY, fetchImpl }), warn: (w) => warnings.includes(w) || warnings.push(w) };
  const eu = await pricesToday({ ...shared, funds, previous: previous?.eu });
  if (eu && !Object.keys(eu.q).every((sym) => lastDate(prices?.instruments?.[sym]?.series) >= eu.date)) data.eu = eu;
  const etf = await libraryToday({ ...shared, previous: previous?.etf });
  if (etf && !libraryStored(notowania, etf.date)) data.etf = etf;
  // Dane dzienne mają już zamknięcie tej sesji (w USA: dla wszystkich ETF-ów) – odczyt z sesji nie jest potrzebny.
  if (data.gpw && data.gpw.date <= (notowania?.gpwDate ?? '')) delete data.gpw;
  if (data.us && Object.keys(data.us.ch).every((key) => lastDate(usDaily(key)) >= data.us.date)) delete data.us;
  return { data, warnings };
}

// Pełna aktualizacja rusza raz w dniu roboczym, po 6:00 UTC (są już zamknięcia z USA). Po ostatniej sesji miesiąca także
// w weekend, i powtarza się, aż będzie nowy sygnał. Po nieudanej próbie następna najwcześniej za 2 godziny.
function fullDue(state, now) {
  if (now.getUTCHours() < 6) return false;
  const today = toISO(now);
  const signalDue = Boolean(state?.official?.forMonth) && state.official.forMonth < addMonths(lastClosedMonth(today), 1);
  const weekend = now.getUTCDay() === 0 || now.getUTCDay() === 6;
  if (!signalDue && (weekend || state?.lastSuccess?.slice(0, 10) === today)) return false;
  return !((signalDue || state?.lastError) && state?.lastRun && now - new Date(state.lastRun) < RETRY_AFTER_MS);
}

/** Co robi uruchomienie z zegara albo z harmonogramu: 'pelna', 'kursy' albo 'nic'. lastLive – chwila ostatniego odczytu kursów. */
export function autoMode(state, now = new Date(), lastLive = null) {
  if (fullDue(state, now)) return 'pelna';
  const pl = localTime(now, 'Europe/Warsaw');
  const day = pl.dow >= 1 && pl.dow <= 5 && pl.time >= DAY_HOURS.from && pl.time < DAY_HOURS.to;
  return day || !lastLive || now - new Date(lastLive) >= QUIET_EVERY_MS ? 'kursy' : 'nic';
}

export const readLive = (docsDir) => readDataScript(docsDir, 'teraz.js', 'GEM_TERAZ');

/** Pobiera kursy i zapisuje plik, jeśli coś się w nich zmieniło. Kilka razy dziennie sprawdza też wyceny funduszy ING TFI. */
export async function live({ root, config, env = process.env, now = new Date(), fetchImpl = fetchWithRetry, funds = true }) {
  const docsDir = path.join(root, 'docs');
  const notowania = await readNotowania(docsDir);
  if (!notowania) {
    console.log('Kursy z sesji: brak danych dziennych (docs/data/notowania.js) – potrzebna najpierw pełna aktualizacja.');
    return { changed: false, data: null, warnings: [] };
  }
  const previous = await readLive(docsDir);
  const prices = await readJson(path.join(docsDir, 'data', 'prices.json'));
  const { data, warnings } = await buildLive({ previous, notowania, prices, catalog: await loadCatalog(root, config), config, env, now, fetchImpl });

  // Wycena funduszy z danego dnia pojawia się po 1–2 dniach roboczych, o różnej porze.
  const pl = localTime(now, 'Europe/Warsaw');
  data.fundsAt = previous?.fundsAt ?? null; // ostatnie sprawdzenie
  data.funds = previous?.funds ?? null; // ostatni nowy plik z wycenami zapisany poza pełną aktualizacją
  let newFunds = false;
  if (funds && pl.dow >= 1 && pl.dow <= 5 && pl.time >= FUNDS_HOURS.from && pl.time < FUNDS_HOURS.to && !(now - new Date(data.fundsAt ?? 0) < FUNDS_HOURS.everyMs)) {
    const before = await readFunds(docsDir);
    try {
      const next = await buildFunds({ previous: before, now, fetchImpl, force: true });
      warnings.push(...next.warnings);
      if (next.asOf && next.asOf !== before?.asOf) {
        await writeFunds(docsDir, next);
        newFunds = true;
        data.funds = next.updatedAt;
      }
      data.fundsAt = now.toISOString();
    } catch (err) {
      warnings.push(`Fundusze ING TFI: ${err.message}`);
    }
  }

  const changed = !liveSame(previous, data);
  if (changed) await writeDataScript(docsDir, 'teraz.js', 'GEM_TERAZ', data);
  for (const w of warnings) console.log(`Ostrzeżenie: ${w}`);
  const seen = [data.gpw && `GPW ${data.gpw.date} ${data.gpw.at}`, data.us && `USA ${data.us.at}`, data.eu && `Europa ${data.eu.date}`, data.fx && `NBP ${data.fx.date}`, data.crypto && `krypto ${data.crypto.at}`, newFunds && 'nowe wyceny ING TFI'].filter(Boolean);
  console.log(`Kursy z sesji: ${changed ? 'zapisane' : 'bez zmian'}${seen.length ? ` (${seen.join(', ')})` : ''}.`);
  return { changed: changed || newFunds, data, warnings };
}
