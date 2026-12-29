// Ceny funduszy z Xetry, Amsterdamu i Londynu liczone na zamknięcie ich giełdy z ETF-u z USA na ten sam indeks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { closeRatios, crossRatios, estimatePrices, loadRatios, pricesToday, sessionType } from '../src/europa.js';

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} ≠ ${b}`);
const bar = (date, close) => ({ date, open: close, high: close, low: close, close });
const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });

test('dni bez sesji i sesje skrócone na giełdach w Europie i w USA', () => {
  const on = (market, days) => days.map((d) => sessionType(market, d));
  assert.deepEqual(on('DE', ['2026-12-23', '2026-12-24', '2026-12-28', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-04']), ['pelna', null, 'pelna', 'skrocona', null, null, 'pelna']);
  assert.deepEqual(on('UK', ['2026-12-24', '2026-12-25', '2026-12-28', '2026-12-29', '2026-12-31', '2028-01-03']), ['skrocona', null, null, 'pelna', 'skrocona', null]);
  assert.deepEqual(on('NL', ['2026-12-24', '2026-12-25', '2026-12-28', '2026-12-31', '2027-01-01']), ['skrocona', null, 'pelna', 'skrocona', null]);
  for (const market of ['DE', 'UK', 'NL']) assert.deepEqual(on(market, ['2027-03-26', '2027-03-29', '2027-03-30', '2027-04-03']), [null, null, 'pelna', null]); // Wielkanoc i sobota
  assert.deepEqual(on('UK', ['2027-05-03', '2027-05-31', '2027-08-30', '2027-12-27', '2027-12-28']), [null, null, null, null, null]);
  assert.deepEqual(on('DE', ['2026-05-01', '2027-05-06', '2027-05-17', '2027-05-27', '2028-12-29']), [null, 'pelna', 'pelna', 'pelna', 'skrocona']); // Zielone Świątki i Boże Ciało to zwykłe sesje
  assert.deepEqual(on('US', ['2026-11-26', '2027-01-01', '2027-01-18', '2027-02-15', '2027-03-26', '2027-05-31', '2027-06-18', '2027-07-05', '2027-09-06', '2027-11-25', '2027-12-24']), Array(11).fill(null));
  assert.deepEqual(on('US', ['2026-12-24', '2026-12-28', '2027-03-29', '2027-12-31']), Array(4).fill('pelna'));
});

test('kurs ETF-u z USA na zamknięcie giełd w Europie, jako część kursu zamknięcia z tego samego dnia', () => {
  const bars = [
    bar('2026-12-28T14:00:00.000Z', 90), // przed sesją
    bar('2026-12-28T14:30:00.000Z', 100),
    bar('2026-12-28T16:25:00.000Z', 101),
    bar('2026-12-28T16:30:00.000Z', 102), // 17:30–17:35 czasu polskiego
    bar('2026-12-28T16:35:00.000Z', 103),
    bar('2026-12-28T20:55:00.000Z', 104),
    bar('2026-12-28T21:00:00.000Z', 120), // po sesji
    // W tygodniach między zmianami czasu 17:35 w Polsce to 12:35 w Nowym Jorku.
    bar('2027-03-16T16:20:00.000Z', 50), // przy rzadkich transakcjach: ostatni kurs sprzed 17:35
    bar('2027-03-16T17:10:00.000Z', 55),
    bar('2027-03-16T19:55:00.000Z', 40),
    bar('2027-03-17T14:00:00.000Z', 50), // brak kursu z okolic 17:35
    bar('2027-03-17T19:55:00.000Z', 40),
  ];
  assert.deepEqual(closeRatios(bars), [['2026-12-28', 0.980769]]);
  assert.deepEqual(closeRatios([...bars.slice(0, 6), bar('2027-03-16T16:20:00.000Z', 39), bar('2027-03-16T19:55:00.000Z', 40)]), [['2026-12-28', 0.980769], ['2027-03-16', 0.975]]);
  assert.deepEqual(closeRatios([]), []);
});

test('kurs EUR/USD z 17:30, jako część kursu wyliczonego z tabel NBP', () => {
  const fx = { EUR: [['2026-12-23', 4.4], ['2026-12-28', 4.4]], USD: [['2026-12-23', 4], ['2026-12-28', 4]] };
  const bars = [bar('2026-12-28T15:30:00.000Z', 1.2), bar('2026-12-28T16:00:00.000Z', 1.111), bar('2026-12-28T16:30:00.000Z', 1.3), bar('2026-12-29T09:00:00.000Z', 1.1), bar('2026-12-30T16:00:00.000Z', 1.4)];
  assert.deepEqual(crossRatios(bars, 'EUR', fx), [['2026-12-28', 1.01]]); // 1,4 to błąd danych
});

// Zmyślony fundusz: 24 grudnia, przy zamknięciu w USA na poziomie 200, jednostka była warta 50 USD.
const ref = [['2026-12-21', 190], ['2026-12-22', 196], ['2026-12-23', 198], ['2026-12-24', 200], ['2026-12-28', 204], ['2026-12-29', 206]];
const fx = { EUR: [['2026-12-21', 4.4]], USD: [['2026-12-21', 4]], GBP: [['2026-12-21', 5]] };
const fund = { currency: 'EUR', usd: ['2026-12-24', 50] };

test('cena funduszu na zamknięcie jego giełdy: ETF z USA o 17:35, kurs waluty z tej pory i jedna znana cena', () => {
  const ratios = { r: [['2026-12-22', 0.99], ['2026-12-24', 0.9], ['2026-12-28', 1.01]], x: { EUR: [['2026-12-28', 1.02]] } };
  const { series, usd } = estimatePrices({ symbol: 'ABC.DE', inst: fund, ref, ...ratios, fx, startDate: '2026-12-22' });
  assert.deepEqual(series.map((p) => p[0]), ['2026-12-22', '2026-12-23', '2026-12-28', '2026-12-29']); // w Wigilię Xetra nie działa
  const price = Object.fromEntries(series);
  near(price['2026-12-22'], (50 * 196 * 0.99) / 200 / 1.1);
  near(price['2026-12-23'], (50 * 198) / 200 / 1.1); // bez kursów z 17:35: zamknięcie w USA i kurs NBP
  near(price['2026-12-28'], (50 * 204 * 1.01) / 200 / 1.1 / 1.02);
  assert.deepEqual(usd, ['2026-12-29', 51.5]);
  // Londyn: 24 grudnia sesja kończy się przed otwarciem w USA, więc liczy się kurs z poprzedniego dnia; 28 grudnia wolne.
  const uk = Object.fromEntries(estimatePrices({ symbol: 'ABC.UK', inst: { ...fund, currency: 'GBP' }, ref, r: ratios.r, x: {}, fx, startDate: '2026-12-22' }).series);
  assert.deepEqual(Object.keys(uk), ['2026-12-22', '2026-12-23', '2026-12-24', '2026-12-29']);
  near(uk['2026-12-24'], (50 * 198) / 200 / 1.25);
  // Fundusz w dolarach i dzień, w którym giełda w USA nie działa.
  const usd2 = Object.fromEntries(estimatePrices({ symbol: 'ABC.DE', inst: { ...fund, currency: 'USD' }, ref: ref.filter(([d]) => d !== '2026-12-28'), r: ratios.r, x: {}, fx, startDate: '2026-12-22' }).series);
  near(usd2['2026-12-28'], 50);
});

test('znana cena sprzed początku danych: punktem odniesienia zostaje ostatnia cena z poprzedniej aktualizacji', () => {
  const late = { ...fund, usd: ['2020-01-02', 10] };
  assert.equal(estimatePrices({ symbol: 'ABC.DE', inst: late, ref, r: [], x: {}, fx, startDate: '2026-12-22' }), null);
  const { usd } = estimatePrices({ symbol: 'ABC.DE', inst: late, ref, r: [], x: {}, fx, startDate: '2026-12-22', known: ['2026-12-28', 51] });
  near(usd[1], 51.5);
  assert.equal(estimatePrices({ symbol: 'ABC.DE', inst: fund, ref: [], r: [], x: {}, fx, startDate: '2026-12-22' }), null);
  assert.equal(estimatePrices({ symbol: 'ABC.DE', inst: { currency: 'EUR' }, ref, r: [], x: {}, fx, startDate: '2026-12-22', known: ['2026-12-28', 51] }), null);
});

const NOW = new Date('2026-12-30T07:00:00Z');
const intraday = (day, at1730, close) => [bar(`${day}T16:30:00.000Z`, at1730), bar(`${day}T20:55:00.000Z`, close)];
const api = (handler) => {
  const calls = [];
  return { calls, fetchImpl: async (url, { headers }) => { calls.push(url); assert.equal(headers.Authorization, 'Token tajny-klucz'); return handler(url); } };
};
const load = (o) => loadRatios({ refs: { AAA: ref }, currencies: ['EUR'], fx: { EUR: [['2026-12-21', 4.4]], USD: [['2026-12-21', 4]] }, apiKey: 'tajny-klucz', now: NOW, ...o });

test('kursy z 17:35: pobierane tylko brakujące dni, jedno zapytanie na ETF i na walutę', async () => {
  const srv = api((url) => reply(url.includes('/fx/') ? [bar('2026-12-29T16:00:00.000Z', 1.111)] : [...intraday('2026-12-28', 101, 100), ...intraday('2026-12-29', 99, 100), ...intraday('2026-12-30', 98, 99)]));
  const done = ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'].map((d) => [d, 1]);
  const weekdays = (from, to) => Array.from({ length: 100 }, (_, i) => new Date(Date.parse(from) + i * 86400000).toISOString().slice(0, 10)).filter((d) => d <= to);
  const previous = { r: { AAA: done }, x: { EUR: weekdays('2026-10-01', '2026-12-28').map((d) => [d, 1]) } };
  const out = await load({ previous, fetchImpl: srv.fetchImpl });
  assert.deepEqual(out.r.AAA.slice(3), [['2026-12-24', 1], ['2026-12-28', 1.01], ['2026-12-29', 0.99]]); // 30 grudnia nie ma jeszcze danych dziennych
  assert.deepEqual(out.x.EUR.slice(-2), [['2026-12-28', 1], ['2026-12-29', 1.01]]);
  assert.deepEqual(out.warnings, []);
  assert.deepEqual(srv.calls, [
    'https://api.tiingo.com/tiingo/equity/intraday/aaa/prices?startDate=2026-12-28&resampleFreq=5min',
    'https://api.tiingo.com/tiingo/fx/eurusd/prices?startDate=2026-12-29&resampleFreq=30min',
  ]);
  // Wszystko już jest: żadnych zapytań.
  const again = api(() => assert.fail('zbędne zapytanie'));
  assert.deepEqual((await load({ previous: out, fetchImpl: again.fetchImpl })).r, out.r);
});

test('kursy z 17:35: starsze niż 90 dni nie są pobierane, a błędne pomijane', async () => {
  const old = [['2026-08-03', 100], ['2026-10-12', 100], ...ref];
  const srv = api((url) => reply(url.includes('/fx/') ? [] : [...intraday('2026-12-28', 150, 100), ...intraday('2026-12-29', 99, 100)]));
  const out = await load({ refs: { AAA: old }, previous: null, fetchImpl: srv.fetchImpl });
  assert.deepEqual(out.r.AAA, [['2026-12-29', 0.99]]);
  assert.match(srv.calls[0], /startDate=2026-10-12&/);
});

test('dzień odcięcia dywidendy ETF-u z USA: fundusz, który ją reinwestuje, nie traci', async () => {
  // IDEV spada o 1,5% przez dywidendę, a VEA na ten sam rynek (dywidenda w innym dniu) rośnie o 0,2%.
  const proxies = { IDEV: [['2026-06-12', 90], ['2026-06-15', 100]] };
  const funds = [{ symbol: 'EXUS.DE', ref: 'IDEV', currency: 'EUR', usd: ['2026-06-12', 45], last: '2026-06-15' }];
  const us = (idev, vea = 0.002, base = '2026-06-15') => ({ date: '2026-06-16', at: '2026-06-16T14:30:00.000Z', final: false, ch: { IDEV: ['2026-06-15', idev], VEA: [base, vea] } });
  const bars = async (url) => Response.json(url.includes('/fx/') ? [{ date: '2026-06-16T15:30:00.000Z', close: 1.25 }] : [{ date: '2026-06-16T15:30:00.000Z', close: 98.4 }]);
  const price = async (time, live, options) => (await pricesToday({ funds, proxies, us: live, cross: () => 1.25, now: new Date(`2026-06-16T${time}:00Z`), ...options })).q['EXUS.DE'][0];
  // 45 USD × 100/90 = 50 USD, czyli 40 EUR; +0,2%, a nie −1,5%.
  near(await price('14:35', us(-0.015)), 40 * 1.002, 1e-5);
  // Po 17:35 (w Polsce) kurs z zamknięcia to 98,4 z dywidendą 1,7 USD.
  near(await price('15:40', us(-0.015), { apiKey: 'k', fetchImpl: bars }), 40 * 1.001, 1e-5);
  // Zwykły dzień: mała różnica między ETF-ami albo brak porównania z tego samego dnia niczego nie zmienia.
  near(await price('14:35', us(-0.004)), 40 * 0.996, 1e-5);
  near(await price('14:35', us(-0.015, 0.002, '2026-06-12')), 40 * 0.985, 1e-5);
  near(await price('14:35', us(0.012)), 40 * 1.012, 1e-5);
});

test('kursy z 17:35: gdy główny adres nie odpowiada, zostaje starszy; limit zapytań kończy pobieranie', async () => {
  const srv = api((url) => (url.includes('/tiingo/equity/') ? reply({ detail: 'brak dostępu' }, 403) : reply(url.includes('/fx/') ? [] : intraday('2026-12-29', 99, 100))));
  const out = await load({ refs: { AAA: ref, BBB: ref }, previous: null, fetchImpl: srv.fetchImpl });
  assert.deepEqual([out.r.AAA, out.r.BBB], [[['2026-12-29', 0.99]], [['2026-12-29', 0.99]]]);
  assert.deepEqual(srv.calls.filter((u) => u.includes('/equity/')).length, 1); // drugi ETF pyta już tylko o działający adres
  assert.match(srv.calls[1], /^https:\/\/api\.tiingo\.com\/iex\/aaa\/prices\?startDate=2026-12-21&resampleFreq=5min$/);

  const limited = api(() => reply({ detail: 'limit' }, 429));
  const none = await load({ refs: { AAA: ref, BBB: ref }, previous: { r: { AAA: [['2026-12-21', 1.02]] }, x: {} }, fetchImpl: limited.fetchImpl });
  assert.equal(limited.calls.length, 1);
  assert.deepEqual(none.r.AAA, [['2026-12-21', 1.02]]); // poprzednie zostają
  assert.equal(none.warnings.length, 1);
  assert.ok(!JSON.stringify(none).includes('tajny'));

  const broken = api((url) => (url.includes('/fx/') ? reply([bar('2026-12-29T16:00:00.000Z', 1.111)]) : reply('awaria', 500)));
  const partly = await load({ refs: { AAA: ref, BBB: ref }, previous: null, fetchImpl: broken.fetchImpl });
  assert.equal(broken.calls.filter((u) => !u.includes('/fx/')).length, 2); // oba adresy zawiodły: kolejnych ETF-ów nie sprawdzam
  assert.deepEqual(partly.x.EUR, [['2026-12-29', 1.01]]);
  assert.equal(partly.warnings.length, 1);
  assert.deepEqual((await load({ apiKey: undefined, previous: null, fetchImpl: () => assert.fail('bez klucza') })).r, {});
});
