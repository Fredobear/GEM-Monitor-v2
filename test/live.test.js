// Kursy w ciągu dnia: mały plik docs/data/teraz.js (GPW, zmiany ETF-ów z USA, NBP, złoto, krypto) i jego nałożenie
// na dane dzienne w przeglądarce.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { autoMode, buildLive, live, parseGpwTable } from '../src/live.js';
import { localTime } from '../src/lib/dates.js';
import { notowaniaScript } from '../src/instruments.js';
import { parseDataScript } from '../src/lib/datafile.js';
import { liveApply, liveFreshness, liveSame, liveMessage } from '../src/client/live.js';
import { instEntry, instSourceLabel } from '../src/client/instruments.js';
import { cryptoEntry, goldEntry } from '../src/client/assets.js';
import { lotPrice } from '../src/client/finance-core.js';
import { makePricer } from '../src/client/core.js';

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} ≠ ${b}`);

// Układ jak w tabelach gpw.pl (kolumny odczytywane po nagłówkach).
const table = (date, rows, { etf = false } = {}) => `<div>${date ? `${date.split('-').reverse().join('-')}, dane opóźnione o 15 minut` : ''}</div>
<table><thead><tr><th></th><th>${etf ? 'Instrument' : 'Nazwa'}</th><th>ISIN</th><th>Waluta</th><th>${etf ? 'Czas<br>ost.trans.' : 'Czas ost. trans.'}</th><th>Kurs odn.</th><th>Kurs ost. trans. / zamk.</th></tr></thead><tbody>
${rows.map(([name, isin, time, ref, last]) => `<tr><td></td><td>${name}</td><td class="left">${isin}</td><td>PLN</td><td>${time}</td><td>${ref}</td><td>${last}</td></tr>`).join('\n')}</tbody></table>`;

const CATALOG = {
  items: [
    ['CDR.PL', 'CD PROJEKT', 'PLOPTTC00011', 'PLN', 'A'],
    ['KGH.PL', 'KGHM SA', 'PLKGHM000017', 'PLN', 'A'],
    ['ICH.PL', 'INTERNITY', 'PLINTER00017', 'PLN', 'A'],
    ['LYPS.PL', 'Lyxor S&P 500', 'LU0496786574', 'PLN', 'E'],
    ['VWCE.DE', 'Vanguard FTSE All-World UCITS ETF (Acc EUR)', 'IE00BK5BQT80', 'EUR', 'E'],
  ],
};
const notowania = () => ({
  updatedAt: '2026-12-28T07:10:00.000Z',
  gpwDate: '2026-12-23',
  quotes: { 'CDR.PL': [['2026-12-23', 250]], 'KGH.PL': [['2026-12-23', 64.05]], 'LYPS.PL': [['2026-12-23', 312.5]], 'AAPL.US': [['2026-12-24', 200]] },
  src: { 'CDR.PL': 'gpw', 'KGH.PL': 'gpw', 'LYPS.PL': 'gpw', 'AAPL.US': 'tiingo' },
  proxies: { SPY: [['2026-12-23', 700], ['2026-12-24', 705]], VT: [['2026-12-23', 140], ['2026-12-24', 141]], ACWX: [['2026-12-23', 70], ['2026-12-24', 71]] },
  proxyOf: { 'VWCE.DE': 'VT', 'LYPS.PL': 'SPY' },
  proxyNames: { SPY: 'S&P 500', VT: 'FTSE All-World' },
  watchlist: ['AAPL.US'],
  fetched: {},
});
const config = { assets: { US: { proxy: 'SPY' }, EXUS: { proxy: 'ACWX' } }, aktywa: { kryptoTop: 2 } };

function server({ session = '2026-12-28', fail = {}, iex = null } = {}) {
  const calls = [];
  const rows = [
    { ticker: 'SPY', tngoLast: 712.05, prevClose: 705, timestamp: '2026-12-28T15:41:10.000Z' },
    { ticker: 'VT', tngoLast: 141.705, prevClose: 141, timestamp: '2026-12-28T15:41:12.000Z' },
    { ticker: 'ACWX', tngoLast: null, last: 70.29, prevClose: 71, timestamp: '2026-12-28T15:40:59.000Z' },
    { ticker: 'AAPL', tngoLast: 202, prevClose: 200, timestamp: '2026-12-28T15:41:00.000Z' },
  ];
  const fetchImpl = async (url, opts = {}) => {
    const u = new URL(url);
    calls.push({ url, headers: opts.headers ?? {} });
    const key = u.hostname === 'www.gpw.pl' ? (u.searchParams.get('action') === 'GPWQuotationsETF' ? 'etf' : 'akcje') : u.hostname;
    if (fail[key]) return new Response('x', { status: fail[key] });
    if (key === 'etf') return new Response(table(session, [['ETFSP500', 'LU0496786574', '14:20:11', '312,5000', '314,2000'], ['ETFBCASH', 'PLBETWT00010', '14:31:59', '148,88', '148,96']], { etf: true }));
    if (key === 'akcje') return new Response(table(null, [['CDPROJEKT', 'PLOPTTC00011', '14:32:01', '250,0000', '1 251,5000'], ['KGHM', 'PLKGHM000017', '', '64,0500', '']]));
    if (key === 'newconnect.pl') return new Response(table('2026-12-28', [['INTERNITY', 'PLINTER00017', '10:00:00', '7,00', '7,20']]));
    if (key === 'api.tiingo.com') {
      if (iex) return iex(u);
      const wanted = (u.searchParams.get('tickers') ?? '').toUpperCase().split(',');
      return Response.json(rows.filter((r) => wanted.includes(r.ticker)));
    }
    if (u.pathname.includes('exchangerates')) return Response.json([{ table: 'A', effectiveDate: session, rates: [{ code: 'USD', mid: 4.2 }, { code: 'EUR', mid: 4.7 }, { code: 'THB', mid: 0.12 }] }]);
    if (u.pathname.includes('cenyzlota')) return Response.json([{ data: session, cena: 480.5 }]);
    if (key === 'api.coingecko.com') return Response.json([{ id: 'bitcoin', symbol: 'btc', name: 'Bitcoin', current_price: 380000.5, market_cap_rank: 1, price_change_percentage_24h_in_currency: 1.25 }]);
    throw new Error(`nieoczekiwany adres: ${url}`);
  };
  return { fetchImpl, calls, hosts: () => calls.map((c) => new URL(c.url).hostname) };
}
const build = (iso, srv, extra = {}) => buildLive({ notowania: notowania(), catalog: CATALOG, config, env: { TIINGO_API_KEY: 'tajny' }, now: new Date(iso), fetchImpl: srv.fetchImpl, ...extra });

test('czas lokalny giełd: Warszawa i Nowy Jork, także przy zmianie czasu', () => {
  assert.deepEqual(localTime(new Date('2026-12-28T13:47:00Z'), 'Europe/Warsaw'), { date: '2026-12-28', time: '14:47', dow: 1 });
  assert.deepEqual(localTime(new Date('2026-12-28T13:47:00Z'), 'America/New_York'), { date: '2026-12-28', time: '08:47', dow: 1 });
  assert.equal(localTime(new Date('2026-07-01T13:47:00Z'), 'America/New_York').time, '09:47');
  // Europa zmienia czas 25.10.2026, USA dopiero 1.11 – sesja w USA zaczyna się wtedy o 14:30 naszego czasu.
  assert.equal(localTime(new Date('2026-10-27T13:30:00Z'), 'America/New_York').time, '09:30');
  assert.equal(localTime(new Date('2026-10-27T13:30:00Z'), 'Europe/Warsaw').time, '14:30');
  assert.equal(localTime(new Date('2026-12-28T23:30:00Z'), 'Europe/Warsaw').date, '2026-12-29');
});

test('tabela GPW: data sesji, godzina ostatniej transakcji i kursy po ISIN', () => {
  const t = parseGpwTable(table('2026-12-28', [['A', 'PLOPTTC00011', '14:32:01', '250,00', '1 251,50'], ['B', 'PLKGHM000017', '', '64,05', '']]));
  assert.equal(t.date, '2026-12-28');
  assert.equal(t.at, '14:32');
  assert.equal(t.prices.get('PLOPTTC00011'), 1251.5);
  assert.equal(t.prices.get('PLKGHM000017'), 64.05); // bez transakcji – kurs odniesienia
  assert.deepEqual([parseGpwTable('<html></html>').date, parseGpwTable('').prices.size], [null, 0]);
});

test('sesja w Warszawie: kursy z GPW i NewConnect, NBP, złoto i krypto; USA jeszcze zamknięte', async () => {
  const srv = server();
  const { data, warnings } = await build('2026-12-28T13:47:00Z', srv);
  assert.deepEqual(warnings, []);
  assert.deepEqual(data.gpw, { date: '2026-12-28', at: '14:32', final: false, q: { 'CDR.PL': 1251.5, 'KGH.PL': 64.05, 'ICH.PL': 7.2, 'LYPS.PL': 314.2 } });
  assert.deepEqual(data.fx, { date: '2026-12-28', rates: { USD: 4.2, EUR: 4.7 } });
  assert.deepEqual(data.gold, { date: '2026-12-28', price: 480.5 });
  assert.deepEqual(data.crypto, { date: '2026-12-28', at: '2026-12-28T13:47:00.000Z', q: { bitcoin: [380000.5, 0.0125] } });
  assert.equal(data.us, undefined);
  assert.equal(data.daily, '2026-12-28T07:10:00.000Z');
  assert.ok(!srv.hosts().includes('api.tiingo.com'));
});

test('sesja w USA: tylko zmiana procentowa od ostatniego zamknięcia, bez cen i bez klucza w pliku', async () => {
  const srv = server();
  const { data } = await build('2026-12-28T15:45:00Z', srv);
  assert.equal(data.us.date, '2026-12-28');
  assert.equal(data.us.base, '2026-12-24');
  assert.equal(data.us.at, '2026-12-28T15:41:12.000Z');
  near(data.us.ch.SPY, 0.01);
  near(data.us.ch.VT, 0.005);
  near(data.us.ch.ACWX, -0.01);
  near(data.us.ch['AAPL.US'], 0.01);
  const call = srv.calls.find((c) => c.url.includes('tiingo'));
  assert.match(call.url, /^https:\/\/api\.tiingo\.com\/iex\/\?tickers=spy,vt,acwx,aapl$/);
  assert.equal(call.headers.Authorization, 'Token tajny');
  const text = JSON.stringify(data);
  assert.ok(!text.includes('tajny') && !text.includes('712.05'));
  // Bez klucza Tiingo – pozostałe źródła działają.
  const noKey = server();
  const r = await build('2026-12-28T15:45:00Z', noKey, { env: {} });
  assert.equal(r.data.us, undefined);
  assert.ok(r.data.gpw);
});

test('święto na GPW i weekend: bez zmyślonej sesji, zostają poprzednie dane', async () => {
  const srv = server({ session: '2026-12-23' });
  const previous = { gpw: { date: '2026-12-23', at: '17:04', final: true, q: { 'CDR.PL': 250 } }, fx: { date: '2026-12-23', rates: { USD: 4.15 } } };
  const older = { ...notowania(), gpwDate: '2026-12-22' };
  const { data } = await build('2026-12-28T13:47:00Z', srv, { previous, notowania: older });
  assert.deepEqual(data.gpw, previous.gpw);
  assert.equal(srv.calls.filter((c) => c.url.includes('gpw.pl')).length, 1); // sama tabela ETF-ów (z datą sesji)
  assert.equal(data.fx.date, '2026-12-23');
  const sat = server();
  const w = await build('2026-12-26T13:47:00Z', sat, { previous, notowania: older });
  assert.deepEqual(sat.hosts(), ['api.coingecko.com']);
  assert.deepEqual(w.data.gpw, previous.gpw);
});

test('po zamknięciu sesji kursy są pobierane ostatni raz, a potem zostają do rana', async () => {
  const srv = server();
  const first = await build('2026-12-28T16:40:00Z', srv); // 17:40 w Warszawie
  assert.equal(first.data.gpw.final, true);
  const again = server();
  const second = await build('2026-12-28T17:10:00Z', again, { previous: first.data });
  assert.ok(!again.hosts().includes('www.gpw.pl') && !again.hosts().includes('api.nbp.pl'));
  assert.deepEqual(second.data.gpw, first.data.gpw);
  // Ostatni odczyt z USA po 16:20 czasu nowojorskiego też jest końcowy.
  const late = await build('2026-12-28T21:37:00Z', server(), { previous: second.data });
  assert.equal(late.data.us.final, true);
  const night = server();
  await build('2026-12-28T21:50:00Z', night, { previous: late.data });
  assert.ok(!night.hosts().includes('api.tiingo.com'));
});

test('awaria źródła: ostrzeżenie i poprzednie dane; gdy Tiingo nie przyjmuje listy – pojedyncze zapytania', async () => {
  const srv = server({ fail: { etf: 500, 'api.coingecko.com': 429 } });
  const previous = { gpw: { date: '2026-12-28', at: '14:02', final: false, q: { 'CDR.PL': 249 } }, crypto: { date: '2026-12-28', at: 'x', q: { bitcoin: [1, 0] } } };
  const { data, warnings } = await build('2026-12-28T13:47:00Z', srv, { previous });
  assert.deepEqual(data.gpw, previous.gpw);
  assert.deepEqual(data.crypto, previous.crypto);
  assert.equal(warnings.length, 2);
  const single = server({
    iex: (u) => (u.searchParams.get('tickers') ? new Response('nie', { status: 400 }) : Response.json([{ ticker: u.pathname.split('/').pop(), tngoLast: 712.05, timestamp: '2026-12-28T15:41:10Z' }])),
  });
  const r = await build('2026-12-28T15:45:00Z', single);
  near(r.data.us.ch.SPY, 0.01);
  assert.deepEqual(single.calls.filter((c) => c.url.includes('tiingo')).map((c) => new URL(c.url).pathname), ['/iex/', '/iex/spy', '/iex/acwx']);
  // Limit zapytań: nie próbujemy pojedynczo.
  const limited = server({ fail: { 'api.tiingo.com': 429 } });
  const l = await build('2026-12-28T15:45:00Z', limited);
  assert.equal(limited.calls.filter((c) => c.url.includes('tiingo')).length, 1);
  assert.ok(l.warnings.some((w) => /limit/i.test(w)));
});

test('dane dzienne nowsze od kursów z sesji zastępują je w pliku', async () => {
  const daily = notowania();
  daily.gpwDate = '2026-12-28';
  daily.proxies = Object.fromEntries(Object.entries(daily.proxies).map(([k, v]) => [k, [...v, ['2026-12-28', 1]]]));
  const previous = { gpw: { date: '2026-12-28', at: '17:04', final: true, q: {} }, us: { date: '2026-12-28', base: '2026-12-24', at: 'x', final: true, ch: { SPY: 0.01 } } };
  const { data } = await build('2026-12-29T07:10:00Z', server({ session: '2026-12-28' }), { previous, notowania: daily });
  assert.equal(data.gpw, undefined);
  assert.equal(data.us, undefined);
});

test('zapis pliku tylko wtedy, gdy coś się zmieniło', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'gem-teraz-'));
  const log = console.log;
  console.log = () => {};
  try {
    await mkdir(path.join(root, 'docs', 'data'), { recursive: true });
    await mkdir(path.join(root, 'config'), { recursive: true });
    await writeFile(path.join(root, 'docs', 'data', 'notowania.js'), notowaniaScript(notowania()));
    await writeFile(path.join(root, 'config', 'xtb-instrumenty.json'), JSON.stringify({ instrumenty: CATALOG.items }));
    const srv = server();
    const opts = { root, config, env: {}, fetchImpl: srv.fetchImpl, funds: false };
    assert.equal((await live({ ...opts, now: new Date('2026-12-28T13:47:00Z') })).changed, true);
    const file = path.join(root, 'docs', 'data', 'teraz.js');
    const first = await readFile(file, 'utf8');
    assert.equal(parseDataScript('GEM_TERAZ', first).gpw.q['LYPS.PL'], 314.2);
    // Te same kursy pół godziny później: plik bez zmian, więc nie powstaje pusty zapis w repozytorium.
    assert.equal((await live({ ...opts, now: new Date('2026-12-28T14:17:00Z') })).changed, false);
    assert.equal(await readFile(file, 'utf8'), first);
  } finally {
    console.log = log;
    await rm(root, { recursive: true, force: true });
  }
});

test('tryb automatyczny: pierwsze uruchomienie dnia jest pełne, kolejne tylko z kursami', () => {
  const at = (s) => new Date(s);
  assert.equal(autoMode({ lastSuccess: '2026-12-24T13:46:01.000Z' }, at('2026-12-28T07:07:00Z')), 'pelna');
  assert.equal(autoMode({ lastSuccess: '2026-12-28T07:10:00.000Z' }, at('2026-12-28T09:37:00Z')), 'kursy');
  assert.equal(autoMode({ lastSuccess: null }, at('2026-12-28T07:07:00Z')), 'pelna');
  // Weekend – bez pełnej aktualizacji. Przed 6:00 UTC dane z USA mogą być jeszcze niepełne.
  assert.equal(autoMode({ lastSuccess: '2026-12-24T13:46:01.000Z' }, at('2026-12-26T08:23:00Z')), 'kursy');
  assert.equal(autoMode({ lastSuccess: '2026-12-27T13:46:01.000Z' }, at('2026-12-28T01:30:00Z')), 'kursy');
  // Nieudana próba: następna pełna aktualizacja najwcześniej po 2 godzinach (limit zapytań Tiingo).
  const failed = { lastSuccess: '2026-12-24T13:46:01.000Z', lastRun: '2026-12-28T07:07:00.000Z', lastError: { message: 'x' } };
  assert.equal(autoMode(failed, at('2026-12-28T07:37:00Z')), 'kursy');
  assert.equal(autoMode(failed, at('2026-12-28T09:37:00Z')), 'pelna');
});

test('tryb z harmonogramu: po ostatniej sesji miesiąca pełna aktualizacja także w weekend, aż będzie nowy sygnał', () => {
  const at = (iso) => new Date(iso);
  const january = { official: { forMonth: '2027-01' }, lastRun: '2027-01-29T08:10:00.000Z', lastSuccess: '2027-01-29T08:10:00.000Z' };
  assert.equal(autoMode(january, at('2027-01-29T21:37:00Z')), 'kursy'); // piątek: dane z tej sesji będą dopiero jutro
  assert.equal(autoMode(january, at('2027-01-30T01:30:00Z')), 'kursy'); // przed 6:00 UTC
  assert.equal(autoMode(january, at('2027-01-30T08:23:00Z')), 'pelna'); // sobota
  // Sygnał na luty już jest: reszta weekendu to tylko kursy.
  const february = { official: { forMonth: '2027-02' }, lastRun: '2027-01-30T08:24:00.000Z', lastSuccess: '2027-01-30T08:24:00.000Z' };
  assert.equal(autoMode(february, at('2027-01-30T18:23:00Z')), 'kursy');
  // Dane były niepełne i sygnał czeka: następna próba tego samego dnia, ale najwcześniej po 2 godzinach.
  const waiting = { ...january, lastRun: '2027-01-30T08:24:00.000Z', lastSuccess: '2027-01-30T08:24:00.000Z' };
  assert.equal(autoMode(waiting, at('2027-01-30T09:00:00Z')), 'kursy');
  assert.equal(autoMode(waiting, at('2027-01-30T18:23:00Z')), 'pelna');
});

// ---------- przeglądarka ----------
const liveData = () => ({
  updatedAt: '2026-12-28T15:45:00.000Z',
  daily: '2026-12-28T07:10:00.000Z',
  gpw: { date: '2026-12-28', at: '16:30', final: false, q: { 'CDR.PL': 251.5, 'LYPS.PL': 314.2 } },
  us: { date: '2026-12-28', base: '2026-12-24', at: '2026-12-28T15:41:12.000Z', final: false, ch: { SPY: 0.01, VT: 0.005, 'AAPL.US': 0.01 } },
  fx: { date: '2026-12-28', rates: { USD: 4.2, EUR: 4.7 } },
  gold: { date: '2026-12-28', price: 480.5 },
  crypto: { date: '2026-12-28', at: '2026-12-28T15:45:00.000Z', q: { bitcoin: [380000.5, 0.0125] } },
});
const page = () => ({
  fx: { USD: [['2026-12-23', 4.1]], EUR: [['2026-12-23', 4.6]] },
  library: { ...notowania() },
  assets: {
    'LYPS.PL': { currency: 'PLN', proxy: 'SPY', quotes: [['2026-12-23', 312.5]], series: [['2026-12-23', 2870], ['2026-12-24', 2890.5]] },
    'SXR8.DE': { currency: 'EUR', proxy: 'SPY', quotes: [], series: [['2026-12-24', 628.4]] },
    'CSPX.UK': { currency: 'USD', proxy: 'SPY', quotes: [], series: [['2026-12-24', 705]] },
  },
  gold: { prices: [['2026-12-23', 476.9]] },
  crypto: { dates: ['2026-12-25'], values: { bitcoin: [370000], ethereum: [9000] }, coins: [{ id: 'bitcoin', price: 370000, ch: { d1: 0 } }, { id: 'ethereum', price: 9000, ch: {} }] },
});

test('nałożenie kursów na dane strony: GPW, indeksy, waluty, złoto i krypto', () => {
  const p = page();
  assert.equal(liveApply(p, liveData()), true);
  assert.deepEqual(p.fx.USD.at(-1), ['2026-12-28', 4.2]);
  assert.deepEqual(p.library.quotes['CDR.PL'].at(-1), ['2026-12-28', 251.5]);
  assert.equal(p.library.proxies.VT.at(-1)[0], '2026-12-28');
  near(p.library.proxies.VT.at(-1)[1], 141.705);
  near(p.library.quotes['AAPL.US'].at(-1)[1], 202);
  assert.deepEqual(p.assets['LYPS.PL'].quotes.at(-1), ['2026-12-28', 314.2]);
  // Seria funduszu w EUR: +1% indeksu × zmiana USD/PLN ÷ zmiana EUR/PLN; w USD samo +1%.
  near(p.assets['SXR8.DE'].series.at(-1)[1], 628.4 * 1.01 * (4.2 / 4.1) / (4.7 / 4.6), 1e-3);
  near(p.assets['CSPX.UK'].series.at(-1)[1], 712.05, 1e-6);
  near(p.assets['LYPS.PL'].series.at(-1)[1], 2890.5 * 1.01 * (4.2 / 4.1), 1e-2);
  assert.deepEqual(goldEntry(p.gold).quotes.at(-1), ['2026-12-28', 480.5]);
  assert.deepEqual(cryptoEntry(p.crypto, 'KRYPTO:bitcoin').quotes.at(-1), ['2026-12-28', 380000.5]);
  assert.equal(p.crypto.values.ethereum.at(-1), null);
  assert.equal(p.crypto.coins[0].price, 380000.5);
  // Wycena pozycji: kurs z sesji zamiast wczorajszego zamknięcia.
  const market = { fx: p.fx, assets: { 'VWCE.DE': instEntry(p.library, 'VWCE.DE', 'EUR', p.fx), 'CDR.PL': instEntry(p.library, 'CDR.PL', 'PLN', p.fx) } };
  assert.equal(lotPrice(market, { asset: 'CDR.PL', date: '2026-12-01', price: 200 }, '2026-12-28'), 251.5);
  const before = lotPrice(market, { asset: 'VWCE.DE', date: '2026-12-24', price: 150 }, '2026-12-24');
  const after = lotPrice(market, { asset: 'VWCE.DE', date: '2026-12-24', price: 150 }, '2026-12-28');
  near(before, 150);
  near(after, 150 * 1.005 * (4.2 / 4.1) / (4.7 / 4.6), 1e-6);
  assert.equal(makePricer({ instruments: p.assets }, [])('LYPS.PL', '2026-12-28'), 314.2);
});

test('ponowne nałożenie niczego nie dubluje, a nowszy odczyt podmienia ostatni punkt', () => {
  const p = page();
  const l = liveData();
  liveApply(p, l);
  const snap = JSON.stringify(p);
  assert.equal(liveApply(p, l), false);
  assert.equal(JSON.stringify(p), snap);
  const later = liveData();
  later.updatedAt = '2026-12-28T16:15:00.000Z';
  later.us.ch.VT = -0.02;
  later.gpw.q['CDR.PL'] = 249;
  assert.equal(liveApply(p, later), true);
  assert.equal(p.library.proxies.VT.length, 3);
  near(p.library.proxies.VT.at(-1)[1], 141 * 0.98, 1e-6);
  assert.deepEqual(p.library.quotes['CDR.PL'], [['2026-12-23', 250], ['2026-12-28', 249]]);
  assert.equal(p.crypto.dates.length, 2);
});

test('dane dzienne z zamknięciem tej samej sesji mają pierwszeństwo; brak dnia bazowego – bez zgadywania', () => {
  const p = page();
  p.library.proxies.VT.push(['2026-12-28', 142]);
  p.library.proxies.SPY = [['2026-12-20', 690]]; // strona ze starszymi danymi – zmiana liczona od innego dnia
  p.fx.USD.push(['2026-12-28', 4.25]);
  p.library.gpwDate = '2026-12-28';
  p.library.quotes['CDR.PL'].push(['2026-12-28', 260]);
  liveApply(p, liveData());
  assert.deepEqual(p.library.proxies.VT.at(-1), ['2026-12-28', 142]);
  assert.deepEqual(p.library.proxies.SPY, [['2026-12-20', 690]]);
  assert.deepEqual(p.fx.USD.at(-1), ['2026-12-28', 4.25]);
  assert.deepEqual(p.library.quotes['CDR.PL'].at(-1), ['2026-12-28', 260]);
  assert.equal(liveApply(page(), null), false);
  assert.equal(liveApply({}, liveData()), false);
});

test('opisy świeżości: godzina dla dzisiejszych kursów, data dla starszych', () => {
  const now = new Date('2026-12-28T15:50:00Z');
  const f = liveFreshness(liveData(), { now, timeZone: 'Europe/Warsaw' });
  assert.equal(f.short, 'dziś 16:41');
  assert.deepEqual(f.parts, ['GPW dziś 16:30 (z opóźnieniem 15 min)', 'giełdy w USA dziś 16:41', 'NBP 28.12']);
  const old = liveFreshness(liveData(), { now: new Date('2026-12-30T10:00:00Z'), timeZone: 'Europe/Warsaw' });
  assert.equal(old.short, '28.12, 16:41');
  assert.equal(liveFreshness(null), null);
  const p = page();
  liveApply(p, liveData());
  assert.match(instSourceLabel(instEntry(p.library, 'CDR.PL', 'PLN', p.fx), p.library), /^kurs z GPW \(28\.12\.2026, 16:30\)$/);
  assert.match(instSourceLabel(instEntry(notowania(), 'CDR.PL', 'PLN', p.fx), notowania()), /^kurs zamknięcia z GPW \(23\.12\.2026\)$/);
  assert.equal(liveSame(liveData(), liveData()), true);
  assert.equal(liveSame(null, liveData()), false);
});

test('odpowiedź na „Odśwież”: nowsze kursy, brak nowszych i brak internetu', () => {
  assert.equal(liveMessage({ changed: true, before: 'dziś 16:11', after: 'dziś 16:41' }), 'Kursy odświeżone: dziś 16:41.');
  assert.match(liveMessage({ before: 'dziś 16:41', after: 'dziś 16:41' }), /^Nowszych kursów jeszcze nie ma \(ostatnie: dziś 16:41\)\./);
  assert.equal(liveMessage({ before: 'dziś 16:41', after: 'dziś 16:41', online: false }), 'Nie ma internetu, więc zostają zapisane kursy (ostatnie: dziś 16:41).');
  assert.equal(liveMessage({ changed: true }), 'Kursy odświeżone.');
});

test('nowe wyceny funduszy ING TFI same wystarczą, żeby strona dostała znak do wczytania pliku', () => {
  const l = liveData();
  assert.equal(liveSame(l, { ...l, fundsAt: 'inna godzina sprawdzenia' }), true);
  assert.equal(liveSame(l, { ...l, funds: '2026-12-28T12:10:00.000Z' }), false);
});
