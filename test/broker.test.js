// „Zgraj z XTB” na zwykłych kontach: cena przepisana z XTB (z której jest sesji, jak długo się liczy i co z historią) oraz
// porównanie wartości, zysku i gotówki z zapisanymi pozycjami. Wszystkie instrumenty i kwoty są zmyślone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { brokerAssets, brokerPrice, brokerSync, keepBrokerPrice } from '../src/client/broker.js';
import { exchangeNow } from '../src/client/exchanges.js';
import { backupData, balances, emptyFinance, investSummary, lotPrice, marketPriceAt, planDeposit, readBackup, withBrokerPrices } from '../src/client/finance-core.js';
import { makeDaily } from './helpers.js';
import { DATA, financePage, gemPage, openPage, storage } from './strona.js';

const ms = (iso) => Date.parse(iso);
const near = (a, b, eps = 1e-6, msg = '') => assert.ok(Math.abs(a - b) <= eps, `${msg} ${a} ≠ ${b}`);
const FX = { EUR: [['2026-01-02', 4]], USD: [['2026-01-02', 3.6]] };

// ---------- Która sesja ----------
test('godziny giełdy: trwająca sesja albo ostatnia zakończona, także w weekend, święto i przy skróconej sesji', () => {
  const at = (market, iso) => exchangeNow(market, ms(iso));
  assert.deepEqual(at('DE', '2026-11-20T16:34:00Z'), { day: '2026-11-20', open: true, short: false }); // piątek, 17:34
  assert.deepEqual(at('DE', '2026-11-20T16:35:00Z'), { day: '2026-11-20', open: false, short: false });
  assert.deepEqual(at('DE', '2026-11-22T12:00:00Z'), { day: '2026-11-20', open: false, short: false }); // niedziela
  assert.deepEqual(at('DE', '2026-11-23T07:59:00Z'), { day: '2026-11-20', open: false, short: false }); // poniedziałek, 8:59
  assert.deepEqual(at('DE', '2026-11-23T08:00:00Z'), { day: '2026-11-23', open: true, short: false });
  assert.deepEqual(at('DE', '2026-12-30T12:00:00Z'), { day: '2026-12-30', open: true, short: true });
  assert.deepEqual(at('DE', '2026-12-30T13:05:00Z'), { day: '2026-12-30', open: false, short: true });
  assert.deepEqual(at('DE', '2027-01-01T12:00:00Z'), { day: '2026-12-30', open: false, short: true }); // Xetra: 31 grudnia wolne
  assert.deepEqual(at('FR', '2027-01-01T12:00:00Z'), { day: '2026-12-31', open: false, short: true });
  assert.deepEqual(at('US', '2026-11-20T14:00:00Z'), { day: '2026-11-19', open: false, short: false }); // przed otwarciem w USA
  assert.deepEqual(at('US', '2026-11-20T15:00:00Z'), { day: '2026-11-20', open: true, short: false });
});

// ---------- Cena przepisana z XTB ----------
// Indeks (poziom na zamknięciu giełdy funduszu). Fundusz kosztuje mniej więcej jedną czwartą indeksu.
const SERIES = [['2026-10-29', 198], ['2026-10-30', 200], ['2026-11-09', 210], ['2026-11-10', 212], ['2026-11-18', 214], ['2026-11-19', 216], ['2026-11-20', 220]];
const fund = (more = [], live = null, extra = {}) => ({ name: 'Fundusz A', currency: 'EUR', source: 'proxy', proxy: 'XX', library: true, quotes: [], series: [...SERIES, ...more], ...(live ? { live } : {}), ...extra });
const market = (a = fund(), entries = []) => withBrokerPrices({ fx: FX, assets: { 'AAAA.DE': a } }, { accounts: [{ xtb: { prices: { 'AAAA.DE': entries } } }] });
const reading = (date, usa, at = `${date}T15:00:00.000Z`) => ({ date, at, final: false, usa });
const EVENING = ms('2026-11-20T17:30:00Z'); // piątek, 18:30
const exact = { at: EVENING, day: '2026-11-20', price: 55, close: true, ref: ['2026-10-30', 50] };

test('cena po zamknięciu giełdy: należy do tej sesji, a punkt z końca miesiąca zostaje na później', () => {
  // Starsza historia indeksu jest tylko z ostatnich sesji miesięcy, stąd ref: 55 × 200 ÷ 220.
  for (const at of [EVENING, ms('2026-11-22T10:00:00Z'), ms('2026-11-23T07:30:00Z')]) assert.deepEqual(brokerPrice(market(), 'AAAA.DE', 55, at), { ...exact, at });
});

test('cena w czasie sesji: dokładna, gdy aplikacja zna już dzisiejszy kurs z USA, a rano przybliżona', () => {
  const at = ms('2026-11-23T15:30:00Z');
  const late = brokerPrice(market(fund([['2026-11-23', 231]], reading('2026-11-23', true))), 'AAAA.DE', 57.75, at);
  assert.deepEqual(late, { at, day: '2026-11-23', price: 57.75, ref: ['2026-10-30', 50] });
  const morning = ms('2026-11-23T08:05:00Z');
  assert.deepEqual(brokerPrice(market(), 'AAAA.DE', 55, morning), { at: morning, day: '2026-11-23', price: 55, ref: ['2026-10-30', 50], rough: true });
  const read = market(fund([['2026-11-23', 231]], reading('2026-11-23', false, '2026-11-20T21:00:00.000Z')));
  assert.deepEqual(brokerPrice(read, 'AAAA.DE', 57.75, morning), { at: morning, day: '2026-11-23', price: 57.75, ref: ['2026-10-30', 50], rough: true });
  // Odczyt sprzed ponad godziny (strona dawno nieodświeżona): kurs w XTB jest już z innej chwili.
  assert.equal(brokerPrice(market(fund([['2026-11-23', 231]], reading('2026-11-23', true))), 'AAAA.DE', 57.75, ms('2026-11-23T16:05:00Z')).rough, true);
});

test('rano, gdy jest już dokładna cena z XTB: nowa liczy się do otwarcia giełdy w USA, chyba że różni się za bardzo', () => {
  const at = ms('2026-11-23T08:05:00Z');
  assert.deepEqual(brokerPrice(market(fund(), [exact]), 'AAAA.DE', 55.4, at), { at, day: '2026-11-23', price: 55.4 });
  // W zmienny dzień kurs z rana różni się od wyliczonego nawet o 3%.
  assert.deepEqual(brokerPrice(market(fund(), [exact]), 'AAAA.DE', 53.3, at), { at, day: '2026-11-23', price: 53.3 });
  // Poprzednia liczba była zła: od dziś liczy się nowa.
  assert.deepEqual(brokerPrice(market(fund(), [exact]), 'AAAA.DE', 51, at), { at, day: '2026-11-23', price: 51, ref: ['2026-10-30', (51 * 200) / 220] });
  // Przybliżona cena z rana nie jest punktem odniesienia dla następnej.
  const rough = brokerPrice(market(), 'AAAA.DE', 55, at);
  assert.equal(brokerPrice(market(fund(), [rough]), 'AAAA.DE', 55.4, ms('2026-11-24T08:05:00Z')).rough, true);
});

test('po skróconej sesji poziom indeksu nie obejmuje dzisiejszego kursu z USA, więc cena jest przybliżona', () => {
  const at = ms('2026-12-30T19:00:00Z');
  const more = [['2026-11-30', 224], ['2026-12-29', 230], ['2026-12-30', 230]];
  const a = fund(more, reading('2026-12-30', false, '2026-12-29T21:00:00.000Z'));
  const first = brokerPrice(market(a), 'AAAA.DE', 57.5, at);
  assert.deepEqual({ ...first, ref: null }, { at, day: '2026-12-30', price: 57.5, close: true, ref: null, rough: true });
  assert.equal(first.ref[0], '2026-11-30');
  near(first.ref[1], 56);
  assert.deepEqual(brokerPrice(market(a, [exact]), 'AAAA.DE', 57.6, at), { at, day: '2026-12-30', price: 57.6 });
  // Tak samo w święto w USA (26 listopada), gdy giełda w Europie działa cały dzień.
  const holiday = brokerPrice(market(fund([['2026-11-25', 224], ['2026-11-26', 224]])), 'AAAA.DE', 56, ms('2026-11-26T18:00:00Z'));
  assert.deepEqual([holiday.day, holiday.close, holiday.rough], ['2026-11-26', true, true]);
});

test('punkt z końca miesiąca to dzień, który zostanie w starszej historii: ostatnia sesja miesiąca także w USA', () => {
  // 31 grudnia Xetra nie działa, a giełda w USA tak – z grudnia zostanie więc dzień, którego fundusz z Xetry nie ma.
  const a = { ...fund(), series: [['2026-11-27', 220], ['2026-11-30', 222], ['2026-12-01', 224], ['2026-12-30', 230], ['2027-01-04', 232], ['2027-01-15', 240]] };
  assert.deepEqual(brokerPrice(market(a), 'AAAA.DE', 60, ms('2027-01-15T18:00:00Z')).ref, ['2026-11-30', (60 * 222) / 240]);
  // Na Euronexcie 31 grudnia jest sesja skrócona: jej poziom liczy się z poprzedniego dnia w USA, którego też nie będzie.
  const fr = { fx: FX, assets: { 'BBBB.FR': { ...a, series: [...a.series.slice(0, 4), ['2026-12-31', 231], ...a.series.slice(4)] } } };
  assert.deepEqual(brokerPrice(fr, 'BBBB.FR', 60, ms('2027-01-15T18:00:00Z')).ref, ['2026-11-30', (60 * 222) / 240]);
  // Punkt sprzed dwóch dni może się jeszcze trochę zmienić.
  const fresh = { ...fund(), series: [['2026-10-30', 200], ['2026-11-30', 230], ['2026-12-02', 232]] };
  assert.equal(brokerPrice(market(fresh), 'AAAA.DE', 58, ms('2026-12-02T18:00:00Z')).ref[0], '2026-10-30');
  assert.equal(brokerPrice(market({ ...fund(), series: [['2026-11-18', 214], ['2026-11-20', 220]] }), 'AAAA.DE', 55, EVENING).ref[0], '2026-11-18'); // krótka historia
});

test('notowania z giełdy, fundusz strategii i instrument bez danych: cena do następnego kursu, a z zamknięcia także dalej', () => {
  const assets = {
    'GPWA.PL': { currency: 'PLN', source: 'gpw', quotes: [['2026-11-20', 100]], series: [] },
    'STRA.DE': { currency: 'EUR', est: true, quotes: [], series: SERIES },
  };
  const m = { fx: FX, assets };
  assert.deepEqual(brokerPrice(m, 'GPWA.PL', 101, EVENING), { at: EVENING, day: '2026-11-20', price: 101 });
  const sunday = ms('2026-11-22T12:00:00Z');
  assert.deepEqual(['GPWA.PL', 'STRA.DE', 'NIEZNANY.DE'].map((s) => brokerPrice(m, s, 1, sunday).day), ['2026-11-22', '2026-11-20', '2026-11-22']);
  assert.deepEqual(brokerPrice(m, 'STRA.DE', 221, EVENING), { at: EVENING, day: '2026-11-20', price: 221, close: true });
  const morning = ms('2026-11-23T09:00:00Z');
  assert.deepEqual(brokerPrice(m, 'STRA.DE', 221, morning), { at: morning, day: '2026-11-23', price: 221 });
  assert.deepEqual(brokerPrice(m, 'NIEZNANY.DE', 7, morning), { at: morning, day: '2026-11-23', price: 7, close: true });
});

test('zapis cen: każda następna usuwa przybliżone, cena „do następnego odczytu” jest jedna, a dokładne zostają w historii', () => {
  const account = {};
  const rough = { at: 1, day: '2026-11-18', price: 53, ref: ['2026-10-30', 50], rough: true };
  const dayClose = (at, day, price) => ({ at, day, price, close: true, ref: ['2026-10-30', 50] });
  const list = () => account.xtb.prices['AAAA.DE'];
  keepBrokerPrice(account, 'AAAA.DE', rough);
  keepBrokerPrice(account, 'AAAA.DE', { ...rough, at: 2, day: '2026-11-19' });
  assert.deepEqual(list().map((e) => e.at), [2]);
  keepBrokerPrice(account, 'AAAA.DE', dayClose(3, '2026-11-19', 54));
  keepBrokerPrice(account, 'CCCC.DE', rough);
  keepBrokerPrice(account, 'CCCC.DE', { at: 4, day: '2026-11-20', price: 55 });
  assert.deepEqual(account.xtb.prices['CCCC.DE'].map((e) => e.at), [4]);
  keepBrokerPrice(account, 'AAAA.DE', { at: 4, day: '2026-11-20', price: 55 });
  keepBrokerPrice(account, 'AAAA.DE', { at: 5, day: '2026-11-20', price: 55.2 });
  assert.deepEqual(list().map((e) => e.at), [3, 5]);
  keepBrokerPrice(account, 'AAAA.DE', dayClose(6, '2026-11-20', 55));
  keepBrokerPrice(account, 'AAAA.DE', dayClose(7, '2026-11-20', 55.1)); // druga cena z tej samej sesji zastępuje pierwszą
  keepBrokerPrice(account, 'BBBB.DE', dayClose(8, '2026-11-20', 9));
  assert.deepEqual(list().map((e) => e.at), [3, 7]);
  for (let i = 0; i < 150; i++) keepBrokerPrice(account, 'AAAA.DE', dayClose(100 + i, `d${1000 + i}`, 55));
  assert.equal(list().length, 100);
  assert.equal(list().at(-1).at, 249);
});

// ---------- Wycena ----------
const lot = (id, date, price, extra = {}) => ({ id, asset: 'AAAA.DE', currency: 'EUR', qty: 1, price, date, mark: [date, price], ...extra });

test('jedna cena dla wszystkich jednostek: od zgrania w górę i w dół razem z indeksem, także dla kupionych później', () => {
  const m = market(fund([['2026-11-23', 224.4], ['2026-11-24', 215.6]]), [exact]);
  const lots = [lot('a', '2026-11-09', 40), lot('b', '2026-11-19', 53), lot('c', '2026-11-24', 56)];
  for (const l of lots.slice(0, 2)) assert.deepEqual(['2026-11-20', '2026-11-22', '2026-11-23'].map((d) => Math.round(lotPrice(m, l, d) * 1e6) / 1e6), [55, 55, 56.1]);
  for (const l of lots) near(lotPrice(m, l, '2026-11-24'), 53.9);
  near(marketPriceAt(m, { lots }, 'AAAA.DE', '2026-11-24'), 53.9);
  near(marketPriceAt(m, { lots: [] }, 'AAAA.DE', '2026-11-24'), 53.9); // instrument z planu, którego jeszcze nie ma na koncie
});

test('historia sprzed pierwszego zgrania: w dniu zakupu cena zakupu, a potem cena z XTB cofnięta o zmianę indeksu', () => {
  // Bez tego cała różnica między wyceną a XTB wyglądałaby jak dzisiejszy zysk.
  const m = market(fund(), [exact]);
  const l = lot('a', '2026-11-09', 51);
  assert.deepEqual(['2026-11-09', '2026-11-10', '2026-11-19', '2026-11-20'].map((d) => Math.round(lotPrice(m, l, d) * 1e6) / 1e6), [51, 53, 54, 55]);
  near(lotPrice(market(), l, '2026-11-20'), (51 * 220) / 210); // bez zgrania: od ceny zakupu
});

test('kolejne zgranie liczy się od swojej sesji, a przybliżone z rana znika z historii, gdy jest dokładne', () => {
  const later = { at: ms('2026-11-24T18:00:00Z'), day: '2026-11-24', price: 56, close: true, ref: ['2026-10-30', 50] };
  const m = market(fund([['2026-11-23', 224.4], ['2026-11-24', 220]]), [exact, later]);
  assert.deepEqual(['2026-11-23', '2026-11-24'].map((d) => Math.round(lotPrice(m, lot('a', '2026-11-09', 51), d) * 1e6) / 1e6), [56.1, 56]);
  const rough = { at: 1, day: '2026-11-19', price: 60, ref: ['2026-10-30', 60 * (200 / 216)], rough: true };
  near(lotPrice(market(fund(), [rough]), lot('a', '2026-11-09', 51), '2026-11-18'), (60 * 214) / 216);
  near(lotPrice(market(fund(), [rough, exact]), lot('a', '2026-11-09', 51), '2026-11-19'), 54);
});

test('cena z rana zostaje do pierwszego odczytu z sesją w USA, a potem wraca dokładna z wieczora', () => {
  const now = { at: ms('2026-11-23T08:05:00Z'), day: '2026-11-23', price: 55.4 };
  const l = lot('a', '2026-11-09', 51);
  const price = (a, day = '2026-11-23') => Math.round(lotPrice(market(a, [exact, now]), l, day) * 1e6) / 1e6;
  assert.equal(price(fund()), 55.4); // jeszcze bez dzisiejszego odczytu
  assert.equal(price(fund([['2026-11-23', 221]], reading('2026-11-23', false))), 55.4);
  assert.equal(price(fund([['2026-11-23', 224.4]], reading('2026-11-23', true))), 56.1);
  assert.equal(price(fund([['2026-11-23', 224.4]])), 56.1); // następnego dnia: już tylko kurs zamknięcia
  assert.equal(price(fund([['2026-11-23', 224.4]], reading('2026-11-23', false)), '2026-11-20'), 55);
});

test('cena z dnia skróconej sesji zostaje do następnej sesji, bo indeks z tego dnia jest jeszcze z poprzedniego', () => {
  const now = { at: ms('2026-12-30T19:00:00Z'), day: '2026-12-30', price: 57.6 };
  const more = [['2026-12-29', 230], ['2026-12-30', 230]];
  const price = (series, day) => lotPrice(market(fund(series), [exact, now]), lot('a', '2026-11-09', 51), day);
  assert.deepEqual([price(more, '2026-12-30'), price(more, '2027-01-02')], [57.6, 57.6]);
  near(price([...more, ['2027-01-04', 232]], '2027-01-04'), (55 * 232) / 220);
});

test('w czasie sesji i po skróconej: gdy jednostki mają cenę rynkową z zakupu, przepisana liczy się tylko do następnej', () => {
  const at = ms('2026-11-23T08:05:00Z');
  const bought = [lot('a', '2026-11-09', 52.5), lot('b', '2026-11-18', 53.6)]; // według indeksu po 55 i 55,10
  const brief = { at, day: '2026-11-23', price: 56.2 };
  assert.deepEqual(brokerPrice(market(), 'AAAA.DE', 56.2, at, bought), brief);
  const evening = ms('2026-12-30T19:00:00Z');
  const short = market(fund([['2026-11-30', 224], ['2026-12-29', 230], ['2026-12-30', 230]]));
  assert.deepEqual(brokerPrice(short, 'AAAA.DE', 57.8, evening, bought), { at: evening, day: '2026-12-30', price: 57.8 });
  // Po południu aplikacja ma już kurs z USA, ale z innej chwili niż liczby w XTB.
  const late = ms('2026-11-23T15:30:00Z');
  const usa = fund([['2026-11-23', 231]], reading('2026-11-23', true));
  for (const [entries, lots] of [[[], bought], [[exact], []]]) assert.deepEqual(brokerPrice(market(usa, entries), 'AAAA.DE', 57.9, late, lots), { at: late, day: '2026-11-23', price: 57.9 });
  // Przybliżona cena z XTB zapisana wcześniej niczego tu nie zmienia.
  const rough = { at: 1, day: '2026-11-20', price: 58, ref: ['2026-10-30', 58 * (200 / 220)], rough: true };
  assert.deepEqual(brokerPrice(market(fund(), [rough]), 'AAAA.DE', 56.2, at, bought), brief);
  // Po zwykłej sesji cena z XTB zostaje na następne dni.
  assert.deepEqual(brokerPrice(market(), 'AAAA.DE', 55, EVENING, bought), exact);
  // Mała wpłata z ceną różną o ponad 5% niczego nie zmienia, bo liczy się cena wszystkich jednostek razem.
  assert.deepEqual(brokerPrice(market(), 'AAAA.DE', 56.2, at, [...bought, lot('d', '2026-11-18', 51, { qty: 0.1 })]), brief);
  // Średnia cena zakupu nie mówi, ile jednostka jest teraz warta, a różnica ponad 5% to błąd w cenie z zakupu.
  const average = { ...lot('c', '2026-11-09', 50), mark: undefined };
  assert.equal(brokerPrice(market(), 'AAAA.DE', 56.2, at, [...bought, average]).rough, true);
  assert.equal(brokerPrice(market(), 'AAAA.DE', 60, at, bought).rough, true);
});

test('po roku, gdy z historii indeksu zostają tylko końce miesięcy, wycena liczy się od zapisanego punktu', () => {
  const thin = { ...fund(), series: [['2026-10-30', 200], ['2026-11-30', 230], ['2027-12-30', 260], ['2027-12-31', 264]] };
  near(lotPrice(market(thin, [exact]), lot('a', '2026-11-09', 51), '2027-12-31'), (50 * 264) / 200);
  // Bez niego punktem odniesienia byłby poziom z 30 października, choć cena jest z 20 listopada.
  assert.ok(Math.abs((55 * 264) / 200 - 66) > 5);
});

test('fundusz strategii i notowania z giełdy: cena z XTB do następnego odczytu, a z zamknięcia poprawia też kolejne dni', () => {
  const live = { date: '2026-11-23', at: '2026-11-23T10:00:00.000Z', final: false };
  const m = (assets, prices) => withBrokerPrices({ fx: FX, assets }, { accounts: [{ xtb: { prices } }] });
  const quoted = (more, extra = {}) => ({ 'GPWA.PL': { currency: 'PLN', source: 'gpw', quotes: [['2026-11-20', 100], ...more], series: [], ...extra } });
  const typed = { 'GPWA.PL': [{ at: ms('2026-11-23T10:20:00Z'), day: '2026-11-23', price: 103 }] };
  const own = { id: 'g', asset: 'GPWA.PL', currency: 'PLN', qty: 1, price: 90, date: '2026-11-02' };
  assert.equal(lotPrice(m(quoted([]), typed), own, '2026-11-23'), 103);
  assert.equal(lotPrice(m(quoted([['2026-11-23', 102]], { live }), typed), own, '2026-11-23'), 103); // odczyt sprzed przepisania
  assert.equal(lotPrice(m(quoted([['2026-11-23', 104]], { live: { ...live, at: '2026-11-23T11:00:00.000Z' } }), typed), own, '2026-11-23'), 104);
  assert.equal(lotPrice(m(quoted([['2026-11-23', 104], ['2026-11-24', 105]]), typed), own, '2026-11-24'), 105);

  const est = (more) => ({ 'STRA.DE': { currency: 'EUR', est: true, quotes: [], series: [...SERIES, ...more] } });
  const close = { 'STRA.DE': [{ at: EVENING, day: '2026-11-20', price: 222.2, close: true }] };
  const unit = { id: 's', asset: 'STRA.DE', currency: 'EUR', qty: 1, price: 190, date: '2026-11-02' };
  assert.equal(lotPrice(m(est([]), close), unit, '2026-11-20'), 222.2);
  near(lotPrice(m(est([['2026-11-23', 224]]), close), unit, '2026-11-23'), 224 * 1.01);
  // W niedzielę i w poniedziałek przed otwarciem liczy się cena z XTB, a nie cena dopisanego wtedy zakupu.
  const early = { 'GPWA.PL': [{ at: ms('2026-11-22T12:00:00Z'), day: '2026-11-22', price: 103 }], 'STRA.DE': [{ at: ms('2026-11-23T07:30:00Z'), day: '2026-11-20', price: 222.2, close: true }] };
  assert.equal(lotPrice(m(quoted([]), early), own, '2026-11-22'), 103);
  assert.equal(lotPrice(m(est([]), early), { ...unit, date: '2026-11-23', mark: ['2026-11-23', 223] }, '2026-11-23'), 222.2);
});

test('fundusz jest i w portfelu GEM, i na zwykłym koncie: liczy się cena przepisana później', () => {
  const assets = { 'STRA.DE': { currency: 'EUR', est: true, quotes: [], series: SERIES } };
  const gem = (at) => [{ type: 'wycena', ticker: 'STRA.DE', date: '2026-11-20', session: '2026-11-20', price: 223, account: 'IKE', createdAt: at, updatedAt: at }];
  const fin = { accounts: [{ xtb: { prices: { 'STRA.DE': [{ at: EVENING, day: '2026-11-20', price: 222.2, close: true }] } } }] };
  const unit = { id: 's', asset: 'STRA.DE', currency: 'EUR', qty: 1, price: 190, date: '2026-11-02' };
  const price = (at) => lotPrice(withBrokerPrices({ fx: FX, assets }, fin, gem(at)), unit, '2026-11-20');
  assert.deepEqual([price(EVENING - 60000), price(EVENING + 60000)], [222.2, 223]);
  // Ponowne złożenie (np. podgląd przed zapisem) pamięta wpisy portfela GEM.
  assert.equal(lotPrice(withBrokerPrices(withBrokerPrices({ fx: FX, assets }, fin, gem(EVENING + 60000)), fin), unit, '2026-11-20'), 223);
});

test('instrument bez notowań i indeksu: ostatnia przepisana cena, a wcześniej poprzednia', () => {
  const fin = { accounts: [{ xtb: { prices: { 'NIEZNANY.DE': [{ at: 1, day: '2026-11-10', price: 7, close: true }, { at: 2, day: '2026-11-20', price: 8, close: true }] } } }] };
  const unit = { id: 'n', asset: 'NIEZNANY.DE', currency: 'EUR', qty: 1, price: 6, date: '2026-11-02' };
  for (const assets of [{}, { 'NIEZNANY.DE': { currency: 'EUR', source: 'proxy', quotes: [], series: [] } }]) {
    const m = withBrokerPrices({ fx: FX, assets }, fin);
    assert.deepEqual(['2026-11-05', '2026-11-15', '2026-11-25'].map((d) => lotPrice(m, unit, d)), [6, 7, 8]);
  }
});

// ---------- Porównanie konta z XTB ----------
// Konto w euro. Fundusz A: 20 jednostek kupionych osobno i dwie wpłaty do planu po 500 EUR. W aplikacji plan ma pomylone
// udziały (A 10%, B 30%, C 60%), a w XTB A 60%, B 30%, C 10%. Reszty z wpłat XTB zostawia w gotówce.
const TODAY = '2026-11-20';
const PLAN = [['AAAA.DE', 10], ['BBBB.FR', 30], ['CCCC.DE', 60]];
const flat = (price) => ({ currency: 'EUR', source: 'proxy', proxy: 'XX', library: true, quotes: [], series: [['2026-10-30', price], ['2026-11-09', price], ['2026-11-20', price]] });
const ASSETS = { 'AAAA.DE': { name: 'Fundusz A', ...flat(110) }, 'BBBB.FR': { name: 'Fundusz B', ...flat(50) }, 'CCCC.DE': { name: 'Fundusz C', ...flat(20) } };
const MARKET = { fx: FX, assets: ASSETS };
let ids = 0;
const newId = () => `n${++ids}`;
function journal({ items = PLAN, deposits = 2, prices = { 'AAAA.DE': 109, 'BBBB.FR': 49, 'CCCC.DE': 19.9 } } = {}) {
  let fin = emptyFinance();
  fin.accounts = [
    { id: 'eur', name: 'XTB euro', type: 'inwestycje', currency: 'EUR', openingBalance: 500 * deposits + 5, openingDate: '1970-01-01', lots: [{ id: 'own', asset: 'AAAA.DE', name: 'Fundusz A', currency: 'EUR', qty: 20, price: 90, date: '2026-11-02', since: '2026-11-02', mark: ['2026-11-02', 108] }], plans: [{ id: 'p', name: 'Globalny', items: items.map(([asset, pct]) => ({ asset, name: ASSETS[asset].name, currency: 'EUR', pct })), recurring: null, log: [] }] },
    { id: 'bank', name: 'Bank', type: 'bank', openingBalance: 100, openingDate: '1970-01-01' },
  ];
  for (let i = 0; i < deposits; i++) fin = planDeposit(fin, 'eur', 'p', { date: '2026-11-09', amount: 500, prices, fromId: 'eur', market: MARKET, newId, now: 1 }).fin;
  return fin;
}
const sync = (fin, assets, cash = null, { market: m = MARKET, now = EVENING, today = TODAY, id = 'eur' } = {}) => brokerSync(fin, id, { assets, cash }, { market: withBrokerPrices(m, fin), today, now, newId });
const grosz = (x) => Math.round(x * 100) / 100;
const shown = (r) => ({ value: grosz(r.after.value), gain: grosz(r.after.gain), cash: grosz(r.after.cash), total: grosz(r.after.total) });
const lotsOf = (fin, asset, id = 'eur') => fin.accounts.find((a) => a.id === id).lots.filter((l) => l.asset === asset);
const unitsOf = (fin, asset, id) => lotsOf(fin, asset, id).reduce((s, l) => s + l.qty, 0);

test('które aktywa zgrywa się z XTB: otwarte pozycje z XTB, bez funduszy z PPE, złota, obligacji i wyceny ręcznej', () => {
  const l = (asset, extra = {}) => ({ id: asset, asset, qty: 1, price: 1, date: '2026-11-02', ...extra });
  const account = { lots: [l('AAAA.DE'), l('AAAA.DE', { id: 'x' }), l('GPWA.PL'), l('manual'), l('INGTFI:1:E'), l('ZLOTO'), l('KRYPTO:bitcoin'), l('OBLIGACJE:EDO1135'), l('SOLD.DE', { until: '2026-11-10' }), l('NEXT.DE', { date: '2026-12-01' })] };
  assert.deepEqual([...brokerAssets(account, TODAY)].map(([asset, lots]) => [asset, lots.length]), [['AAAA.DE', 2], ['GPWA.PL', 1]]);
  assert.equal(brokerAssets({}, TODAY).size, 0);
});

test('zgadza się koszt: poprawia się sama cena, a wartość i zysk są co do grosza jak w XTB', () => {
  const fin = journal({ deposits: 0 });
  const r = sync(fin, { 'AAAA.DE': { value: 2215.37, gain: 415.33 } });
  assert.deepEqual(r.rows.map((x) => [x.asset, x.fix, x.ask]), [['AAAA.DE', 'koszt', null]]);
  assert.deepEqual(shown(r), { value: 2215.37, gain: 415.33, cash: 5, total: 2220.37 });
  assert.equal(unitsOf(r.fin, 'AAAA.DE'), 20);
  assert.deepEqual(lotsOf(r.fin, 'AAAA.DE')[0].mark, ['2026-11-02', 108], 'dawny kurs zostaje dla historii');
  assert.equal(r.fin.txs.length, fin.txs.length);
  assert.equal(r.fin.accounts[0].xtb.at, EVENING);
  // Dziennik przed zapisem się nie zmienia, a zapisana cena jest widoczna w zwykłej wycenie konta.
  assert.equal(fin.accounts[0].xtb, undefined);
  const sum = investSummary(withBrokerPrices(MARKET, r.fin), r.fin.accounts[0], TODAY, 'EUR');
  assert.deepEqual([grosz(sum.value), grosz(sum.gain)], [2215.37, 415.33]);
});

test('sama wartość albo sam zysk: cena się poprawia, a koszt zostaje', () => {
  const fin = journal({ deposits: 0 });
  const value = sync(fin, { 'AAAA.DE': { value: 2210 } });
  assert.deepEqual([value.rows[0].fix, shown(value).value, shown(value).gain], ['kurs', 2210, 410]);
  const gain = sync(fin, { 'AAAA.DE': { gain: 415 } });
  assert.deepEqual([gain.rows[0].fix, shown(gain).value, shown(gain).gain], ['kurs', 2215, 415]);
  // Duża różnica bez zysku: nie wiadomo, czy zmieniła się cena, czy liczba jednostek.
  assert.equal(sync(fin, { 'AAAA.DE': { value: 2400 } }).rows[0].ask, 'zysk');
  assert.equal(sync(fin, { 'AAAA.DE': { gain: 700 } }).rows[0].ask, 'wartosc');
  assert.deepEqual([sync(fin, { 'AAAA.DE': {}, 'BRAK.DE': { value: 5 } }).rows, sync(fin, { 'AAAA.DE': { units: 25 } }).rows], [[], []]);
});

// To, co pokazuje XTB przy właściwym podziale: jednostki kupione po cenach z planu i obecne ceny 110, 50 i 20.
const XTB = { 'AAAA.DE': { value: 2805, gain: 405 }, 'BBBB.FR': { value: 305.92, gain: 6.12 }, 'CCCC.DE': { value: 100.25, gain: 0.5 } };

test('źle podzielone wpłaty do planu: jednostki jak w XTB, bez usuwania i wpisywania wpłat od nowa', () => {
  const fin = journal();
  const r = sync(fin, XTB, 7.5);
  assert.deepEqual(r.rows.map((x) => [x.asset, x.fix, x.ask]), [['AAAA.DE', 'podzial', null], ['BBBB.FR', 'podzial', null], ['CCCC.DE', 'podzial', null]]);
  assert.deepEqual(shown(r), { value: 3211.17, gain: 411.62, cash: 7.5, total: 3218.67 });
  // Osobno kupione jednostki zostają, a wpłaty mają nowe ilości po tej samej cenie zakupu.
  assert.equal(lotsOf(r.fin, 'AAAA.DE').find((l) => l.id === 'own').qty, 20);
  near(unitsOf(r.fin, 'AAAA.DE'), 20 + 600 / 109, 1e-4);
  near(unitsOf(r.fin, 'CCCC.DE'), 99.75 / 19.9, 1e-4);
  for (const l of lotsOf(r.fin, 'CCCC.DE')) near(l.price, 19.9, 1e-4);
  // Historia wpłat w planie pokazuje te same jednostki co konto.
  const { log } = r.fin.accounts[0].plans[0];
  assert.equal(log.length, 2);
  for (const e of log) for (const b of e.buys) near(b.qty, r.fin.accounts[0].lots.find((l) => e.lotIds.includes(l.id) && l.asset === b.asset).qty, 1e-9);
  assert.deepEqual(log.map((e) => e.amount), [500, 500]);
  // Udziały do poprawienia w planie, żeby następna wpłata podzieliła się jak w XTB.
  assert.deepEqual(r.shares, [{ planId: 'p', items: [{ asset: 'AAAA.DE', pct: 60 }, { asset: 'BBBB.FR', pct: 30 }, { asset: 'CCCC.DE', pct: 10 }] }]);
});

test('gotówka: wpisana jest co do grosza jak w XTB, a bez niej wraca do niej reszta z wpłat do planu', () => {
  const fin = journal();
  assert.equal(grosz(balances(fin).eur), 5);
  const typed = sync(fin, XTB, 7.5);
  const added = typed.fin.txs.filter((t) => !fin.txs.some((x) => x.id === t.id));
  assert.deepEqual(added.map((t) => [t.type, t.accountAmount, t.date, t.merchant]), [['korekta', 2.5, TODAY, 'Wolna gotówka wg XTB']]);
  // Koszt zakupów według XTB: 600 + 299,80 + 99,75 z 1000 EUR wpłat, więc 0,45 EUR zostało w gotówce.
  assert.deepEqual([shown(sync(fin, XTB)).cash, sync(fin, XTB).rest], [5.45, 0.45]);
  const only = sync(fin, {}, 12);
  assert.deepEqual([shown(only).cash, only.rows.length], [12, 0]);
  assert.equal(only.fin.accounts[0].xtb.prices, undefined);
});

test('część ETF-ów z planu niewpisana: proszę o pozostałe, zamiast dopisywać zakup', () => {
  const { 'CCCC.DE': skipped, ...some } = XTB;
  const r = sync(journal(), some);
  assert.deepEqual(r.rows.map((x) => [x.asset, x.ask]), [['AAAA.DE', 'plan'], ['BBBB.FR', null]]);
  assert.deepEqual(r.rows[0].missing, ['CCCC.DE']);
  near(unitsOf(r.fin, 'AAAA.DE'), 20 + 100 / 109, 1e-6);
  // Wpisana sama wartość to za mało, żeby poprawić podział.
  assert.deepEqual(sync(journal(), { ...some, 'CCCC.DE': { value: skipped.value } }).rows[0].missing, ['CCCC.DE']);
});

test('właściwy podział i sama reszta z wpłaty: nie trzeba wpisywać wszystkich ETF-ów, a udziały zostają', () => {
  const fin = journal({ items: [['AAAA.DE', 60], ['BBBB.FR', 30], ['CCCC.DE', 10]] });
  const r = sync(fin, { 'BBBB.FR': XTB['BBBB.FR'] });
  assert.deepEqual([r.rows[0].fix, r.shares, r.rest], ['podzial', [], 0.2]);
  near(unitsOf(r.fin, 'BBBB.FR'), 299.8 / 49, 1e-4);
});

test('brakujący zakup: nowa pozycja z dzisiejszą datą, a zysk i wartość jak w XTB', () => {
  const fin = journal({ deposits: 0 });
  const r = sync(fin, { 'AAAA.DE': { value: 2310, gain: 400 } }, 0); // 21 jednostek po 110, w tym jedna kupiona dziś
  assert.deepEqual([r.rows[0].fix, r.rows[0].ask], ['zakup', null]);
  assert.deepEqual(shown(r), { value: 2310, gain: 400, cash: 0, total: 2310 });
  const added = lotsOf(r.fin, 'AAAA.DE').find((l) => l.id !== 'own');
  assert.deepEqual([Math.round(added.qty * 1e4) / 1e4, added.date, added.since, added.name], [1, TODAY, TODAY, 'Fundusz A']);
  near(added.price, 110, 1e-6);
  // Bez gotówki nie wiadomo, skąd były pieniądze, więc zakup liczy się jak dopisany spoza aplikacji.
  const loose = sync(fin, { 'AAAA.DE': { value: 2310, gain: 400 } });
  assert.deepEqual([lotsOf(loose.fin, 'AAAA.DE').at(-1).since, shown(loose).cash], [undefined, 5]);
});

test('zakup sprzed dawna albo mniej jednostek: bez liczby z XTB nie zgaduję', () => {
  const fin = journal({ deposits: 0 });
  // 25 jednostek po 110, w tym pięć kupionych po 60: cena wyliczona tak, jakby kupiono je dziś, wyszłaby 122,50.
  const old = { value: 2750, gain: 650 };
  assert.equal(sync(fin, { 'AAAA.DE': old }).rows[0].ask, 'jednostki');
  const r = sync(fin, { 'AAAA.DE': { ...old, units: 25 } });
  assert.deepEqual([r.rows[0].fix, r.rows[0].ask, unitsOf(r.fin, 'AAAA.DE')], ['zakup', null, 25]);
  near(lotsOf(r.fin, 'AAAA.DE').at(-1).price, 60, 1e-4);
  assert.deepEqual([shown(r).value, shown(r).gain], [2750, 650]);
});

test('w XTB jest mniej jednostek niż w aplikacji: ilość spada, a koszt i zysk są jak w XTB', () => {
  const fin = journal({ deposits: 0 });
  const r = sync(fin, { 'AAAA.DE': { value: 1650, gain: 300 } }, 560); // zostało 15 z 20
  assert.deepEqual([r.rows[0].fix, unitsOf(r.fin, 'AAAA.DE')], ['mniej', 15]);
  assert.deepEqual(shown(r), { value: 1650, gain: 300, cash: 560, total: 2210 });
  // Koszt nie pasuje do liczby jednostek: najpierw proszę o liczbę z XTB.
  assert.equal(sync(fin, { 'AAAA.DE': { value: 1650, gain: 150 } }).rows[0].ask, 'jednostki');
  const typed = sync(fin, { 'AAAA.DE': { value: 1650, gain: 150, units: 15 } });
  assert.deepEqual([typed.rows[0].ask, unitsOf(typed.fin, 'AAAA.DE'), shown(typed).gain], [null, 15, 150]);
});

test('ta sama liczba jednostek, a inny koszt: poprawia się średnia cena zakupu', () => {
  const r = sync(journal({ deposits: 0 }), { 'AAAA.DE': { value: 2200, gain: 300, units: 20 } });
  assert.deepEqual([r.rows[0].fix, unitsOf(r.fin, 'AAAA.DE'), lotsOf(r.fin, 'AAAA.DE')[0].price, shown(r).gain], ['koszt', 20, 95, 300]);
});

test('pomyłka przy przepisywaniu: cena bardzo inna niż w aplikacji nie zapisuje się bez liczby jednostek', () => {
  const fin = journal({ deposits: 0 });
  assert.equal(sync(fin, { 'AAAA.DE': { value: 2500, gain: 700 } }).rows[0].ask, 'jednostki');
  assert.equal(sync(fin, { 'AAAA.DE': { value: 2500, gain: 700, units: 20 } }).rows[0].ask, null);
  assert.equal(sync(fin, { 'AAAA.DE': { value: 0, gain: 0 } }).rows[0].ask, 'zero');
  assert.equal(sync(fin, { 'AAAA.DE': { value: 200, gain: 300 } }).rows[0].ask, 'zysk');
  assert.equal(sync(fin, { 'AAAA.DE': { value: 2500, gain: 700 } }).fin.accounts[0].xtb.prices, undefined);
  // Pozycja, przy której aplikacja zna tylko średnią cenę zakupu, nie ma czego porównywać.
  const avg = journal({ deposits: 0 });
  delete avg.accounts[0].lots[0].mark;
  assert.deepEqual([sync(avg, { 'AAAA.DE': { value: 2500, gain: 700 } }).rows[0].ask, sync(avg, { 'AAAA.DE': { value: 2500, gain: 700 } }).rows[0].fix], [null, 'koszt']);
});

test('ETF w innej walucie niż konto: różnica kosztu do 1,5% to przewalutowanie w XTB, a cena zakupu zostaje', () => {
  const fin = emptyFinance();
  fin.accounts = [{ id: 'pln', name: 'XTB', type: 'inwestycje', openingBalance: 0, openingDate: '1970-01-01', lots: [{ id: 'z', asset: 'AAAA.DE', currency: 'EUR', qty: 10, price: 100, date: '2026-11-02', fxCost: 4, mark: ['2026-11-02', 110] }] }];
  const r = sync(fin, { 'AAAA.DE': { value: 4378, gain: 358 } }, null, { id: 'pln' });
  assert.deepEqual([r.rows[0].fix, shown(r).value, shown(r).gain], ['koszt', 4378, 358]);
  const [l] = lotsOf(r.fin, 'AAAA.DE', 'pln');
  assert.deepEqual([l.qty, l.price], [10, 100]);
  near(l.fxCost, 4.02, 1e-9);
});

test('drugie zgranie następnego dnia: wartość znowu co do grosza, a sprzed zgrania nic nie znika', () => {
  const first = sync(journal(), XTB, 7.5).fin;
  const assets = Object.fromEntries(Object.entries(ASSETS).map(([k, a]) => [k, { ...a, series: [...a.series, ['2026-11-23', a.series.at(-1)[1] * 1.02]] }]));
  const next = { fx: FX, assets };
  const at = withBrokerPrices(next, first);
  near(investSummary(at, first.accounts[0], '2026-11-23', 'EUR').value, 3211.17 * 1.02, 1e-6);
  near(investSummary(at, first.accounts[0], TODAY, 'EUR').value, 3211.17, 1e-6);
  const r = sync(first, { 'AAAA.DE': { value: 2870, gain: 470 } }, null, { market: next, now: ms('2026-11-23T18:00:00Z'), today: '2026-11-23' });
  assert.deepEqual([r.rows[0].fix, lotsOf(r.fin, 'AAAA.DE').length, grosz(r.after.gain)], ['koszt', 3, grosz(470 + (305.92 * 1.02 - 299.8) + (100.25 * 1.02 - 99.75))]);
  assert.deepEqual(r.fin.accounts[0].xtb.prices['AAAA.DE'].map((e) => e.day), ['2026-11-20', '2026-11-23']);
});

test('zgranie rano: kwoty jak w XTB, a zmiana kursu z nocy nie liczy się wieczorem drugi raz', () => {
  const morning = { now: ms('2026-11-23T08:05:00Z'), today: '2026-11-23' };
  // Wieczorem indeks jest o 2% wyżej, czyli tam, gdzie kurs w XTB był już rano.
  const evening = (fin) => {
    const assets = { ...ASSETS, 'AAAA.DE': { ...ASSETS['AAAA.DE'], series: [...ASSETS['AAAA.DE'].series, ['2026-11-23', 112.2]] } };
    return grosz(investSummary(withBrokerPrices({ fx: FX, assets }, fin), fin.accounts[0], '2026-11-23', 'EUR').value);
  };
  const fin = journal({ deposits: 0 }); // 20 jednostek z ceną rynkową 108
  const r = sync(fin, { 'AAAA.DE': { value: 2203.2, gain: 403.2 } }, null, morning); // po 110,16
  assert.deepEqual([shown(r).value, shown(r).gain, evening(r.fin)], [2203.2, 403.2, 2203.2]);
  // Razem z brakującym zakupem: nowa jednostka ma dzisiejszą cenę, a pozostałe swoją.
  const bought = sync(fin, { 'AAAA.DE': { value: 2313.36, gain: 403.2 } }, 0, morning);
  assert.deepEqual([bought.rows[0].fix, shown(bought).value, evening(bought.fin)], ['zakup', 2313.36, 2313.36]);
  // Zakup sprzed kilku dni, po 100: wieczorem też jest wart tyle, ile kosztuje teraz.
  const earlier = sync(fin, { 'AAAA.DE': { value: 2313.36, gain: 413.36, units: 21 } }, 0, morning);
  assert.deepEqual([earlier.rows[0].fix, grosz(lotsOf(earlier.fin, 'AAAA.DE')[1].price), shown(earlier).gain, evening(earlier.fin)], ['zakup', 100, 413.36, 2313.36]);
  // To samo w Nowy Rok: ostatnia sesja była skrócona, a od niej minęły dwa dni.
  const closed = sync(fin, { 'AAAA.DE': { value: 2313.36, gain: 413.36, units: 21 } }, 0, { now: ms('2027-01-01T12:00:00Z'), today: '2027-01-01' });
  assert.deepEqual(closed.fin.accounts[0].xtb.prices['AAAA.DE'].map((e) => Object.keys(e).join()), ['at,day,price']);
});

test('kopia zapasowa zachowuje ceny przepisane z XTB', () => {
  const { fin } = sync(journal(), XTB, 7.5);
  assert.deepEqual(readBackup(JSON.parse(JSON.stringify(backupData(fin)))).fin.accounts[0].xtb, fin.accounts[0].xtb);
});

// ---------- Okno na stronie ----------
// Strona działa 24 grudnia: na Xetrze nie ma sesji, więc XTB pokazuje ceny z 23 grudnia. Wszystkie fundusze śledzą ten sam
// zmyślony indeks.
const PAGE = financePage();
const INDEX = { proxies: { XX: makeDaily('2026-10-01', '2026-12-23', 0.01).map((d) => [d.date, d.value]) }, proxyOf: { 'AAAA.DE': 'XX', 'BBBB.FR': 'XX', 'CCCC.DE': 'XX' }, proxyNames: { XX: 'Indeks testowy' } };
const wait = () => new Promise((r) => setImmediate(r));
const plain = (html) => html.replace(/<[^>]*>/g, ' ').replace(/ /g, ' ').replace(/\s+/g, ' ');
async function page(fin = journal(), extra = {}) {
  const p = openPage(PAGE, { local: storage({ 'gem.fin.v1': JSON.stringify(fin), 'gem.cover': 'off' }), globals: { ...DATA, GEM_NOTOWANIA: { ...DATA.GEM_NOTOWANIA, ...INDEX } }, ...extra });
  for (let i = 0; i < 4; i++) await wait();
  p.run("setView('konta')");
  p.screen = () => plain(p.$('#fin-root').innerHTML);
  p.fin = () => JSON.parse(p.run('JSON.stringify(fin)'));
  p.message = (i) => p.$(`#bk-msg${i}`).textContent;
  p.form = p.$('#broker-dialog form');
  p.type = (values) => {
    for (const [name, value] of Object.entries(values)) {
      const el = Object.assign(p.form.elements[name], { name, value });
      p.fire(p.form.listeners, 'change', { target: el });
    }
  };
  p.save = () => p.fire(p.form.listeners, 'submit');
  return p;
}
const TYPED = { 'value:AAAA.DE': '2805', 'gain:AAAA.DE': '405,00', 'value:BBBB.FR': '305,92', 'gain:BBBB.FR': '6,12', 'value:CCCC.DE': '100,25', 'gain:CCCC.DE': '0,50', cash0: '7,50' };

test('strona: po przepisaniu liczb konto pokazuje wartość, zysk i gotówkę co do grosza jak w XTB, a „Cofnij” wraca do poprzednich', async () => {
  const p = await page();
  assert.match(p.$('#fin-root').innerHTML, /<button class="btn small" data-broker="eur">Zgraj z XTB<\/button>/);
  const before = p.screen();
  p.run("openBroker('eur')");
  assert.equal(p.$('#broker-dialog').open, true);
  assert.match(plain(p.$('#bk-rows').innerHTML), /AAAA\.DE Fundusz A .*BBBB\.FR Fundusz B .*CCCC\.DE Fundusz C /);
  assert.match(p.$('#bk-note-v0').textContent, /^w aplikacji: 2\d{3},\d\d EUR$/);
  p.type(TYPED);
  assert.equal(p.$('#bk-note-v0').textContent.includes('w aplikacji'), true);
  assert.match(p.message(0), /liczbę jednostek: 25,504\d+ zamiast 20,917\d+/);
  assert.match(plain(p.$('#bk-result').innerHTML), /Po zapisaniu: 3218,67 EUR razem z gotówką, zysk \+411,62 EUR \(14,66%\)\. Tyle samo powinno być w XTB\./);
  p.save();
  assert.equal(p.$('#broker-dialog').open, false);
  const after = p.screen();
  for (const text of ['3218,67 EUR', '3211,17 EUR', '+411,62 EUR', '7,50 EUR', 'Zgrane z XTB 24 gru']) assert.ok(after.includes(text), `${text} w: ${after.slice(0, 900)}`);
  p.clock.now += 5000;
  p.$('#toast .toast-btn').onclick();
  assert.equal(p.screen(), before);
  assert.equal(p.fin().accounts[0].xtb, undefined);
});

test('strona: przycisk jest tylko przy koncie, na którym są ETF-y albo akcje z XTB', async () => {
  const fin = journal();
  const lot = (asset, extra = {}) => ({ id: asset, asset, currency: 'PLN', qty: 1, price: 100, date: '2026-11-02', ...extra });
  fin.accounts.push({ id: 'ppe', name: 'PPE', type: 'inwestycje', openingBalance: 0, openingDate: '1970-01-01', lots: [lot('INGTFI:77:E', { name: 'Fundusz testowy' })] });
  fin.accounts.push({ id: 'gpw', name: 'Giełda', type: 'inwestycje', openingBalance: 0, openingDate: '1970-01-01', lots: [lot('CDR.PL')] });
  fin.accounts.push({ id: 'puste', name: 'Puste', type: 'inwestycje', openingBalance: 0, openingDate: '1970-01-01' });
  const p = await page(fin);
  assert.deepEqual([...p.$('#fin-root').innerHTML.matchAll(/data-broker="(\w+)"/g)].map((m) => m[1]), ['eur', 'gpw']);
});

test('strona: brakuje liczb, więc okno mówi, które przepisać, i nic nie zapisuje', async () => {
  const p = await page();
  p.run("openBroker('eur')");
  p.save();
  assert.match(p.$('#bk-errors').textContent, /Przepisz z XTB przynajmniej jedną liczbę/);
  p.type({ 'value:AAAA.DE': 'dwa', cash0: '' });
  p.save();
  assert.match(p.$('#bk-errors').textContent, /Wpisz same liczby/);
  p.type({ 'value:AAAA.DE': '2805', 'gain:AAAA.DE': '405' });
  assert.equal(p.$('#bk-errors').textContent, '', 'komunikat znika po poprawieniu pola');
  assert.match(p.message(0), /przepisz też BBBB\.FR i CCCC\.DE/);
  assert.equal(p.$('#bk-result').innerHTML, '');
  p.save();
  assert.match(p.$('#bk-errors').textContent, /AAAA\.DE/);
  assert.equal(p.$('#broker-dialog').open, true);
  assert.equal(p.fin().accounts[0].xtb, undefined);
});

test('strona: pole z liczbą jednostek pokazuje się dopiero wtedy, gdy bez niej nie wiadomo, co się zmieniło', async () => {
  const p = await page(journal({ deposits: 0 }));
  p.run("openBroker('eur')");
  assert.equal(p.$('#bk-units0').hidden, true);
  p.type({ 'value:AAAA.DE': '2750', 'gain:AAAA.DE': '650' });
  assert.equal(p.$('#bk-units0').hidden, false);
  assert.match(p.message(0), /Wpisz też liczbę jednostek/);
  p.type({ 'units:AAAA.DE': '25' });
  assert.equal(p.$('#bk-units0').hidden, false, 'wpisana liczba zostaje na widoku');
  assert.match(p.message(0), /Dopiszę brakujący zakup: 5 szt\. po 60,00 EUR/);
  p.save();
  assert.equal(p.fin().accounts[0].lots.length, 2);
  assert.match(p.screen(), /2750,00 EUR .*\+650,00 EUR/);
});

test('strona: strata przyciskiem albo minusem, bo klawiatura iPhone’a z cyframi go nie ma', async () => {
  const p = await page(journal({ deposits: 0 }));
  p.run("openBroker('eur')");
  const sign = () => p.$('#bk-sign0').textContent;
  assert.equal(sign(), '+');
  p.fire(p.form.listeners, 'click', { target: { closest: (q) => (q === '[data-bk-sign]' ? { dataset: { bkSign: '0' } } : null) } });
  assert.equal(sign(), '−');
  p.type({ 'value:AAAA.DE': '2210', 'gain:AAAA.DE': '+410' });
  assert.deepEqual([sign(), p.form.elements['gain:AAAA.DE'].value], ['+', '410']);
  p.type({ 'gain:AAAA.DE': '−40,00' });
  assert.deepEqual([sign(), p.form.elements['gain:AAAA.DE'].value], ['−', '40,00']);
  p.type({ 'units:AAAA.DE': '20' });
  p.save();
  const s = p.run("investSummary(MARKET, acc('eur'), today(), 'EUR')");
  assert.deepEqual([grosz(s.value), grosz(s.gain)], [2210, -40]);
  // Przy następnym zgrywaniu znak jest od razu taki jak w aplikacji.
  p.run("openBroker('eur')");
  assert.equal(sign(), '−');
});

test('strona: gotówka z kilku planów się sumuje, a udziały w planie poprawiają się razem z podziałem wpłat', async () => {
  const p = await page();
  p.run("openBroker('eur')");
  assert.equal(p.$('#bk-shares').hidden, true);
  p.fire(p.$('#bk-cash-more').listeners, 'click');
  p.type({ ...TYPED, cash0: '5,30', cash1: '2,20' });
  assert.match(p.$('#bk-cash-note').textContent, /razem 7,50 EUR · w aplikacji: 5,00 EUR/);
  assert.equal(p.$('#bk-shares').hidden, false);
  assert.match(p.$('#bk-shares span').textContent, /Globalny.*AAAA\.DE 60%, BBBB\.FR 30%, CCCC\.DE 10%/);
  p.save();
  assert.deepEqual(p.fin().accounts[0].plans[0].items.map((i) => i.pct), [60, 30, 10]);
  assert.equal(grosz(balances(p.fin()).eur), 7.5);
  const kept = await page();
  kept.run("openBroker('eur')");
  kept.form.elements.shares.checked = false;
  kept.type(TYPED);
  kept.save();
  assert.deepEqual(kept.fin().accounts[0].plans[0].items.map((i) => i.pct), [10, 30, 60]);
});

test('strona: nowa pozycja z kursem z XTB, rozliczona z gotówką, nie zmienia wartości całego konta', async () => {
  const p = await page(journal({ deposits: 0 }));
  const total = () => p.run("investSummary(MARKET, acc('eur'), today(), 'EUR').value + balances(fin).eur");
  const before = total();
  p.run("openLots('eur'); addLibraryAsset('BBBB.FR', 'Fundusz B', 'EUR'); lotsState.lots.push({ id: 'nowa', asset: 'BBBB.FR', name: 'Fundusz B', currency: 'EUR', qty: 10, price: 49, date: '2026-12-01', markNew: 52 })");
  p.form = p.$('#lots-dialog form');
  p.form.elements.settle.checked = true;
  p.save();
  near(total(), before, 0.006, 'pozycja była wcześniej w saldzie konta');
  near(p.run("lotValuePLN(MARKET, acc('eur').lots.find((l) => l.id === 'nowa'), today()) / rateOn(MARKET, 'EUR', today())"), 520, 1e-6);
});

test('strona: ETF kupiony osobno i w planie ma podpowiedź, żeby wpisać sumę', async () => {
  const p = await page();
  p.run("openBroker('eur')");
  const rows = plain(p.$('#bk-rows').innerHTML).split(/(?=[A-Z]{4}\.(?:DE|FR) Fundusz)/).slice(1);
  assert.match(rows[0], /osobno i w planie „Globalny”.*wpisz sumę/);
  assert.doesNotMatch(rows[1] + rows[2], /sumę/);
});

test('strona: „Kurs teraz z XTB” w „Aktywa” wycenia wszystkie jednostki ETF-u i nie zmienia dawnych cen', async () => {
  const p = await page();
  p.run("openLots('eur')");
  const rows = p.$('#lots-dialog form');
  const mark = (i, value) => {
    const el = { value, dataset: { lf: 'mark' }, closest: () => ({ dataset: { lot: String(i) }, querySelector: () => null }) };
    p.fire(rows.listeners, 'input', { target: el });
  };
  mark(0, '112,50');
  const units = p.run("acc('eur').lots.filter((l) => l.asset === 'AAAA.DE').reduce((s, l) => s + l.qty, 0)");
  const preview = p.run('workingValue()');
  // Podgląd przy każdej pozycji tego ETF-u od razu liczy się z nową ceną, nie tylko przy tej, w której ją wpisano.
  const same = p.fin().accounts[0].lots.flatMap((l, i) => (l.asset === 'AAAA.DE' ? [[i, l.qty]] : []));
  assert.ok(same.length > 1);
  for (const [i, qty] of same) assert.match(p.$(`[data-lot-val="${i}"]`).textContent, new RegExp(`Wartość dziś: ${(qty * 112.5).toFixed(2).replace('.', ',')}`));
  p.fire(rows.listeners, 'submit');
  const { lots, xtb } = p.fin().accounts[0];
  assert.deepEqual(lots.map((l) => l.mark), journal().accounts[0].lots.map((l) => l.mark));
  assert.deepEqual([xtb.at, xtb.prices['AAAA.DE'].map((e) => [e.day, e.price, e.close])], [undefined, [['2026-12-23', 112.5, true]]]);
  const value = p.run("holdingsPLN(MARKET, acc('eur'), today())");
  near(preview, value, 1e-6, 'podgląd w oknie jak po zapisie');
  near(p.run("lotPrice(MARKET, acc('eur').lots.at(-1).asset === 'AAAA.DE' ? acc('eur').lots.at(-1) : acc('eur').lots.find((l) => l.planId && l.asset === 'AAAA.DE'), today())"), 112.5, 1e-9);
  assert.ok(units > 20);
  p.run("openLots('eur')");
  assert.match(plain(p.$('#ld-rows').innerHTML), /Ostatnio wpisany: 112,5 \(23 gru 2026\)/);
});

test('strona: „Kurs teraz z XTB” wpisany rano liczy się do następnego odczytu', async () => {
  const at = ms('2026-12-28T08:05:00Z');
  const p = await page(journal(), { now: at });
  p.run("openLots('eur')");
  const price = Math.round(p.run("lotPrice(MARKET, acc('eur').lots.find((l) => l.asset === 'AAAA.DE'), today())") * 102) / 100;
  const el = { value: String(price).replace('.', ','), dataset: { lf: 'mark' }, closest: () => ({ dataset: { lot: '0' }, querySelector: () => null }) };
  const form = p.$('#lots-dialog form');
  p.fire(form.listeners, 'input', { target: el });
  p.fire(form.listeners, 'submit');
  assert.deepEqual(p.fin().accounts[0].xtb.prices, { 'AAAA.DE': [{ at, day: '2026-12-28', price }] });
});

test('strona: okno mówi, kiedy zgrać konto, żeby ceny zgadzały się też w następne dni', async () => {
  const info = async (now, fin = journal()) => {
    const p = await page(fin, { now: ms(now) });
    p.run("openBroker('eur')");
    return p.$('#bk-info').textContent.replace('Otwórz to konto w aplikacji XTB i przepisz liczby. Puste pola pomijam.', '').trim();
  };
  const brief = 'Te ceny wystarczą do następnej sesji. Żeby zgadzały się też później, zgraj konto jeszcze raz po zwykłej sesji, po 18:00.';
  assert.equal(await info('2026-12-30T19:00:00Z'), brief, 'po skróconej sesji');
  assert.equal(await info('2027-01-01T12:00:00Z'), brief, 'w Nowy Rok');
  assert.equal(await info('2026-11-26T18:00:00Z'), brief, 'święto w USA');
  assert.equal(await info('2026-12-28T17:30:00Z'), '', 'po zwykłej sesji');
  for (const now of ['2026-12-28T08:05:00Z', '2026-12-28T15:30:00Z']) assert.equal(await info(now), 'Giełda jest teraz otwarta i kursy się zmieniają. Żeby ceny zgadzały się też w następne dni, zgraj konto po 18:00.');
  // Ceny ze zwykłej sesji już są, więc następne dni i tak się zgodzą.
  const fin = journal();
  fin.accounts[0].xtb = { at: 1, prices: Object.fromEntries(['AAAA.DE', 'BBBB.FR', 'CCCC.DE'].map((s) => [s, [{ at: 1, day: '2026-12-22', price: 100, close: true }]])) };
  assert.equal(await info('2026-12-30T19:00:00Z', fin), '');
  assert.equal(await info('2026-12-28T08:05:00Z', fin), 'Giełda jest teraz otwarta i kursy się zmieniają, więc najdokładniej wyjdzie po jej zamknięciu.');
});

test('strona GEM: okno mówi, do kiedy liczy się cena przepisana z XTB', () => {
  const buy = { id: 'a', type: 'kupno', date: '2026-12-01', account: 'IKE', ticker: 'EXUS.DE', currency: 'EUR', quantity: 10, price: 39, createdAt: 1, updatedAt: 1 };
  const message = (now, last) => {
    const p = openPage(gemPage(), { now: Date.parse(now), local: storage({ 'gem.v1.transactions': JSON.stringify([buy]), 'gem.cover': 'off' }) });
    // Kursy do dnia last, a w XTB wartość wyższa o 1%.
    p.run(`{ const s = D.prices.instruments['EXUS.DE'].series; s.splice(0, s.length, ...s.filter(([d]) => d < '${last}'), ['${last}', s.at(-1)[1]]); }
      openXtbDialog('IKE'); $('#xtb-dialog form').elements['value:EXUS.DE'].value = (readXtb().result.held[0].value * 1.01).toFixed(2); updateXtb();`);
    return plain(p.$('#xtb-result').innerHTML);
  };
  const lasting = /Cenę EXUS\.DE poprawię według XTB, także na następne dni\./;
  assert.match(message('2026-12-23T17:30:00Z', '2026-12-23'), lasting);
  assert.match(message('2026-12-24T12:00:00Z', '2026-12-23'), lasting, 'święto: w XTB jest cena z ostatniej sesji');
  assert.match(message('2026-12-28T10:00:00Z', '2026-12-28'), /do następnego odczytu kursów\. Żeby poprawić ją też na następne dni, przepisz ją jeszcze raz po 18:00\./);
  // 30 grudnia Xetra kończy o 14:05, zanim ruszy giełda w USA.
  assert.match(message('2026-12-30T10:00:00Z', '2026-12-30'), /Cena EXUS\.DE z XTB zostanie do następnego odczytu kursów\. (?!Żeby)/);
  assert.match(message('2026-12-30T14:00:00Z', '2026-12-30'), /Cena EXUS\.DE z XTB zostanie do następnej sesji\./);
});
