// Poziom indeksu na zamknięcie giełdy w Europie: z niego liczą się ceny ETF-ów, dla których nie ma darmowych notowań.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { closeLevels, sessionType, symbolMarket } from '../src/client/exchanges.js';

// Zmyślony ETF z USA i kursy: 1 EUR = 1,1 USD, 1 GBP = 1,25 USD, 1 USD = 4 zł.
const ref = [['2026-12-22', 196], ['2026-12-23', 198], ['2026-12-24', 200], ['2026-12-28', 204]];
const fx = { EUR: [['2026-12-21', 4.4]], USD: [['2026-12-21', 4]], GBP: [['2026-12-21', 5]] };
const r = [['2026-12-22', 0.99], ['2026-12-24', 0.9], ['2026-12-28', 1.01]];
const x = [['2026-12-28', 1.02]];
const rounded = (pairs) => pairs.map(([d, v]) => [d, Math.round(v * 1e6) / 1e6]);
const levels = (o) => rounded(closeLevels({ market: 'DE', currency: 'EUR', ref, r, x, fx, ...o }));
const expected = (pairs) => rounded(pairs);

test('giełda z końcówki symbolu; Paryż ma kalendarz Euronextu, tak jak Amsterdam', () => {
  assert.deepEqual(['VWCE.DE', 'CSPX.UK', 'BRK.B.US'].map(symbolMarket), ['DE', 'UK', 'US']);
  assert.deepEqual(['2026-12-24', '2026-12-28', '2026-12-31'].map((d) => sessionType('FR', d)), ['skrocona', 'pelna', 'skrocona']);
});

test('poziom z minionych dni: kurs z 17:35 i kurs waluty z tej samej pory, a bez nich zamknięcie w USA i kurs NBP', () => {
  assert.deepEqual(levels({}), expected([['2026-12-22', (196 * 0.99) / 1.1], ['2026-12-23', 198 / 1.1], ['2026-12-28', (204 * 1.01) / (1.1 * 1.02)]])); // w Wigilię Xetra nie działa
  // Londyn: 24 grudnia sesja kończy się przed otwarciem w USA, a 28 grudnia jest wolne.
  assert.deepEqual(levels({ market: 'UK', currency: 'GBP', x: [] }), expected([['2026-12-22', (196 * 0.99) / 1.25], ['2026-12-23', 198 / 1.25], ['2026-12-24', 198 / 1.25]]));
  assert.deepEqual(levels({ currency: 'USD', x: [] }), expected([['2026-12-22', 196 * 0.99], ['2026-12-23', 198], ['2026-12-28', 204 * 1.01]]));
  assert.deepEqual(levels({ currency: 'PLN', x: [] }).at(-1), ['2026-12-28', 204 * 1.01 * 4]);
  assert.deepEqual(levels({ from: '2026-12-23' }).map((p) => p[0]), ['2026-12-23', '2026-12-28']);
  assert.deepEqual(levels({ currency: 'SEK' }), []); // brak kursu waluty
  assert.deepEqual(closeLevels({ market: 'DE', currency: 'EUR', ref: [], fx }), []);
});

test('dzisiejszy poziom: rano ostatnie zamknięcie w USA, potem bieżąca zmiana i kurs waluty z odczytu', () => {
  const last = (today, o = {}) => levels({ today: { date: '2026-12-29', cross: 1.2, ...today }, ...o }).at(-1);
  assert.deepEqual(last({}), expected([['2026-12-29', 204 / 1.2]])[0]);
  assert.deepEqual(last({ ch: ['2026-12-28', 0.01] }), expected([['2026-12-29', (204 * 1.01) / 1.2]])[0]);
  assert.deepEqual(last({ cross: undefined }), expected([['2026-12-29', 204 / 1.1]])[0]); // waluta spoza odczytu: kurs NBP
  // Wieczorem ETF z USA jest już gdzie indziej niż o 17:35, a cena funduszu stoi.
  const evening = [...ref, ['2026-12-29', 230]];
  assert.deepEqual(last({ ch: ['2026-12-28', 0.01] }, { ref: evening }), expected([['2026-12-29', (204 * 1.01) / 1.2]])[0]);
  // Pełna aktualizacja ma już kursy z tego dnia.
  assert.deepEqual(last({ ch: ['2026-12-28', 0.5] }, { ref: [...ref, ['2026-12-29', 206]], r: [...r, ['2026-12-29', 0.995]], x: [...x, ['2026-12-29', 1.03]] }), expected([['2026-12-29', (206 * 0.995) / (1.1 * 1.03)]])[0]);
  // Zmiana liczona od dnia, którego nie ma w danych: bez zgadywania.
  assert.deepEqual(last({ ch: ['2026-12-25', 0.01] })[0], '2026-12-28');
});

test('dzisiejszy poziom w dniu skróconej sesji i bez sesji', () => {
  const upTo29 = [...ref, ['2026-12-29', 206]];
  const on30 = (market, o = {}) => levels({ market, ref: upTo29, today: { date: '2026-12-30', ch: ['2026-12-29', 0.05], cross: 1.2, short: 1.15, ...o } }).at(-1);
  assert.deepEqual(on30('DE'), expected([['2026-12-30', 206 / 1.15]])[0]); // Xetra kończy o 14:00, przed otwarciem w USA
  assert.deepEqual(on30('DE', { short: undefined }), expected([['2026-12-30', 206 / 1.2]])[0]);
  assert.deepEqual(on30('FR'), expected([['2026-12-30', (206 * 1.05) / 1.2]])[0]);
  const on31 = levels({ ref: [...upTo29, ['2026-12-30', 207]], today: { date: '2026-12-31', cross: 1.2 } });
  assert.equal(on31.at(-1)[0], '2026-12-30'); // w sylwestra Xetra nie działa
});

test('luka w danych z USA: dni bez znanego kursu nie mają poziomu, a święto w USA nie jest luką', () => {
  const gap = levels({ today: { date: '2026-12-30', cross: 1.2 } });
  assert.equal(gap.at(-1)[0], '2026-12-28'); // brakuje sesji z 29 grudnia
  const known = levels({ today: { date: '2026-12-30', ch: ['2026-12-28', 0.02], cross: 1.2 }, market: 'FR' });
  assert.deepEqual(known.slice(-1), expected([['2026-12-30', (204 * 1.02) / 1.2]]));
  assert.ok(!known.some(([d]) => d === '2026-12-29'));
  // 18 stycznia giełda w USA nie działa: liczy się zamknięcie z piątku i kurs waluty z poniedziałku.
  const holiday = levels({ ref: [['2027-01-14', 100], ['2027-01-15', 110]], r: [], x: [['2027-01-18', 1.05]], today: { date: '2027-01-19', cross: 1.25 } });
  assert.deepEqual(holiday, expected([['2027-01-14', 100 / 1.1], ['2027-01-15', 110 / 1.1], ['2027-01-18', 110 / (1.1 * 1.05)], ['2027-01-19', 110 / 1.25]]));
});

test('starsze notowania, po jednym na miesiąc: poziom tylko z dni, które są w danych', () => {
  const old = { EUR: [['2025-01-02', 4.4]], USD: [['2025-01-02', 4]] };
  const sparse = [['2025-01-31', 100], ['2025-02-28', 104], ['2025-03-03', 105], ['2025-03-05', 107]];
  assert.deepEqual(levels({ ref: sparse, r: [], x: [], fx: old }), expected([['2025-01-31', 100 / 1.1], ['2025-02-28', 104 / 1.1], ['2025-03-03', 105 / 1.1], ['2025-03-05', 107 / 1.1]]));
});
