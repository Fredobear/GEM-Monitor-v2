import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  lastOnOrBefore,
  fxForTax,
  fxAt,
  rateAt,
  makePricer,
  closedSession,
  buildTimeline,
  rangeStats,
  realizedGains,
  harvestCandidates,
  holdings,
  contributions,
  planContributions,
  brokerCost,
  mergeTransactions,
  validateTx,
  rebase,
  isoAddMonths,
  currencyAdvice,
  currencyAdviceText,
  GPW_HALF_SPREAD,
  signalStatus,
  instantAt,
  priceBasis,
  axisTicks,
  percentLabels,
} from '../src/client/core.js';
import podatki from '../config/podatki.js';

const fx = {
  USD: [
    ['2026-03-05', 4.0], // czwartek
    ['2026-03-06', 4.1], // piątek
    ['2026-03-09', 4.2], // poniedziałek
    ['2026-03-10', 4.2],
    ['2026-03-11', 4.2],
  ],
};
const prices = {
  fx,
  instruments: {
    'CSPX.UK': {
      currency: 'USD',
      series: [
        ['2026-03-05', 50],
        ['2026-03-06', 50],
        ['2026-03-09', 55],
        ['2026-03-10', 55],
        ['2026-03-11', 55],
      ],
      quotes: [],
    },
  },
};
const tx = (o) => ({ id: Math.random().toString(36).slice(2), account: 'ZWYKLE', currency: 'USD', ticker: 'CSPX.UK', feePLN: 0, createdAt: 0, ...o });

test('wyszukiwanie dat i kurs NBP z dnia poprzedniego (art. 11a)', () => {
  assert.deepEqual(lastOnOrBefore(fx.USD, '2026-03-08'), ['2026-03-06', 4.1]);
  assert.equal(fxForTax(fx, 'USD', '2026-03-09'), 4.1); // transakcja w poniedziałek → kurs z piątku
  assert.equal(fxAt(fx, 'USD', '2026-03-09'), 4.2);
  assert.equal(fxForTax(fx, 'PLN', '2026-03-09'), 1);
  assert.equal(isoAddMonths('2026-03-31', -1), '2026-02-28');
});

test('wycena: cena transakcyjna przesuwana o zmianę indeksu, świeże notowanie ma pierwszeństwo', () => {
  const txs = [tx({ type: 'kupno', date: '2026-03-06', quantity: 10, price: 100 })];
  const price = makePricer(prices, txs);
  assert.equal(price('CSPX.UK', '2026-03-09'), 110); // indeks +10%
  const withQuotes = { ...prices, instruments: { 'CSPX.UK': { ...prices.instruments['CSPX.UK'], quotes: [['2026-03-09', 108]] } } };
  assert.equal(makePricer(withQuotes, txs)('CSPX.UK', '2026-03-10'), 108);
  assert.equal(price('EXUS.DE', '2026-03-09'), null);
});

test('kurs waluty do wyceny: rynkowy z ostatniego odczytu, a gdy nowszy jest średni kurs NBP – kurs NBP', () => {
  const p = { fx: { EUR: [['2026-03-05', 4.2], ['2026-03-06', 4.22], ['2026-03-09', 4.25]] }, spot: { EUR: [['2026-03-06', 4.23], ['2026-03-07', 4.24]] } };
  const at = (d) => rateAt(p, 'EUR', d);
  assert.deepEqual(['2026-03-05', '2026-03-06', '2026-03-08', '2026-03-09'].map(at), [4.2, 4.23, 4.24, 4.25]);
  assert.equal(rateAt(p, 'PLN', '2026-03-09'), 1);
  assert.equal(rateAt(p, 'USD', '2026-03-09'), null);
  assert.equal(rateAt({ fx: p.fx }, 'EUR', '2026-03-08'), 4.22); // bez odczytów
  assert.equal(rateAt({ ...p, spot: { EUR: [['2026-03-09', 4.9]] } }, 'EUR', '2026-03-09'), 4.25); // błąd źródła
});

// Fundusz z ceną liczoną na zamknięcie jego giełdy (est): seria to od razu cena jednostki.
const est = (series, live) => ({ fx, instruments: { 'EXUS.DE': { currency: 'USD', est: true, quotes: [], series, live } } });
const priceAt = (p, list, iso) => makePricer(p, list)('EXUS.DE', iso);
const at = (type, date, time, price, o) => tx({ type, date, price, quantity: 1, ticker: 'EXUS.DE', createdAt: Date.parse(`${date}T${time}:00Z`), ...o });

test('fundusz z ceną z zamknięcia giełdy: cena zakupu i dawna wycena jej nie przesuwają', () => {
  const p = est([['2026-03-05', 40], ['2026-03-06', 41], ['2026-03-09', 42]]);
  const list = [at('kupno', '2026-03-05', '10:00', 43.2), at('wycena', '2026-03-06', '20:00', 39)];
  assert.deepEqual(['2026-03-05', '2026-03-06', '2026-03-08', '2026-03-10'].map((d) => priceAt(p, list, d)), [40, 41, 41, 42]);
  assert.equal(priceAt(p, list, '2026-03-04'), 43.2); // przed początkiem danych zostaje cena z wpisu
});

test('cena z wpisu nowsza niż ostatni odczyt liczy się do następnego odczytu', () => {
  const p = est([['2026-03-05', 40], ['2026-03-06', 41]], { date: '2026-03-06', at: '2026-03-06T15:41:00.000Z', final: false });
  const today = (t) => priceAt(p, [t], '2026-03-06');
  assert.equal(today(at('wycena', '2026-03-06', '14:00', 41.5)), 41); // odczyt jest późniejszy
  assert.equal(today(at('wycena', '2026-03-06', '16:00', 41.5)), 41.5);
  assert.equal(today(at('kupno', '2026-03-06', '16:00', 41.5)), 41.5); // cena z dzisiejszego zakupu
  assert.equal(today(at('kupno', '2026-03-06', '16:00', 41.5, { createdAt: Date.parse('2026-03-12T10:00:00Z') })), 41); // dopisany później: godziny nie znam
  assert.equal(today(at('wycena', '2026-03-06', '09:00', 41.5, { updatedAt: Date.parse('2026-03-06T16:00:00Z') })), 41.5); // wpis poprawiony po odczycie
  // Po zamknięciu giełdy cena z zamknięcia jest nowsza niż zakup z tego dnia, choćby wpisany wieczorem. Cena z XTB – nie.
  const closed = est([['2026-03-05', 40], ['2026-03-06', 41]], { date: '2026-03-06', at: '2026-03-06T16:35:00.000Z', final: true });
  assert.equal(priceAt(closed, [at('kupno', '2026-03-06', '19:00', 40.2)], '2026-03-06'), 41);
  assert.equal(priceAt(closed, [at('sprzedaz', '2026-03-06', '19:00', 40.2)], '2026-03-06'), 41);
  assert.equal(priceAt(closed, [at('wycena', '2026-03-06', '19:00', 41.1)], '2026-03-06'), 41.1);
  const weekend = at('wycena', '2026-03-07', '10:00', 41.5);
  assert.equal(priceAt(p, [weekend], '2026-03-08'), 41.5);
  p.instruments['EXUS.DE'].series.push(['2026-03-09', 42]);
  assert.equal(priceAt(p, [weekend], '2026-03-09'), 42); // nowy odczyt
  assert.equal(priceAt(p, [weekend], '2026-03-08'), 41.5); // w historii ten dzień zostaje
});

test('fundusz w euro: źle przepisana cena zakupu nie wycenia pozostałych jednostek', () => {
  const p = est([['2026-03-05', 40], ['2026-03-06', 41]]);
  const price = (t) => priceAt(p, [t], '2026-03-09');
  assert.equal(price(at('kupno', '2026-03-09', '10:00', 41.6)), 41.6);
  assert.equal(price(at('kupno', '2026-03-09', '10:00', 4.16)), 41);
  assert.equal(price(at('sprzedaz', '2026-03-09', '10:00', 36)), 41); // o ponad 5% od kursu: literówka albo średnia cena
  assert.equal(price(at('wycena', '2026-03-09', '10:00', 36)), 36); // „Wycena” to zawsze cena z tego dnia
});

test('cena przepisana po zamknięciu giełdy poprawia też następne dni, chyba że różnica jest w granicach dokładności', () => {
  const p = est([['2026-03-05', 40], ['2026-03-06', 40], ['2026-03-09', 44], ['2026-03-10', 22]]);
  const fix = (price, date = '2026-03-07', session = '2026-03-06') => at('wycena', date, '10:00', price, { session });
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);
  const list = [fix(40.4)]; // o 1% więcej niż w aplikacji
  near(priceAt(p, list, '2026-03-06'), 40); // wcześniejsze dni bez zmian
  near(priceAt(p, list, '2026-03-08'), 40.4);
  near(priceAt(p, list, '2026-03-09'), 44.44);
  near(priceAt(p, list, '2026-03-10'), 22.22);
  near(priceAt(p, [fix(40.1)], '2026-03-08'), 40.1); // różnica 0,25%: do następnego odczytu
  near(priceAt(p, [fix(40.1)], '2026-03-09'), 44);
  near(priceAt(p, [fix(40.4), fix(40.04, '2026-03-08')], '2026-03-09'), 44); // nowsze sprawdzenie zastępuje poprzednie
  near(priceAt(p, [fix(40.4), at('wycena', '2026-03-09', '12:00', 50)], '2026-03-10'), 22.22); // wpis bez sesji nie kasuje poprawki
});

test('po skróconej sesji i w święto w USA cena z XTB zostaje do następnej sesji, ale nie poprawia kolejnych dni', () => {
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);
  // 30 grudnia Xetra kończy o 14:00: cena w aplikacji liczy się wtedy jeszcze z poprzedniego zamknięcia w USA.
  const p = est([['2026-12-29', 40], ['2026-12-30', 40], ['2027-01-04', 42]]);
  const typed = at('wycena', '2026-12-30', '18:00', 40.6, { session: '2026-12-30' });
  assert.deepEqual(['2026-12-30', '2027-01-02', '2027-01-04'].map((d) => priceAt(p, [typed], d)), [40.6, 40.6, 42]);
  // Święto Dziękczynienia: poprawka z poprzedniego dnia dalej obowiązuje.
  const holiday = est([['2026-11-25', 40], ['2026-11-26', 40], ['2026-11-27', 44]]);
  const fix = (date, price) => at('wycena', date, '19:00', price, { session: date });
  const list = [fix('2026-11-25', 40.4), fix('2026-11-26', 41)];
  near(priceAt(holiday, list, '2026-11-26'), 41);
  near(priceAt(holiday, list, '2026-11-27'), 44.44);
});

test('skąd jest cena funduszu: z szacunku, z wpisu albo z szacunku poprawionego ceną z XTB', () => {
  const p = est([['2026-03-05', 40], ['2026-03-06', 41]]);
  const basis = (list, iso) => priceBasis(p, list, 'EXUS.DE', iso);
  const buy = at('kupno', '2026-03-05', '10:00', 43.2);
  assert.deepEqual(basis([buy], '2026-03-06'), { price: 41 });
  const own = at('wycena', '2026-03-09', '10:00', 43);
  assert.deepEqual(basis([buy, own], '2026-03-09'), { price: 43, own });
  const fix = at('wycena', '2026-03-05', '20:00', 44, { session: '2026-03-05' });
  assert.ok(Math.abs(basis([buy, fix], '2026-03-06').price - 45.1) < 1e-9);
  assert.equal(basis([buy, fix], '2026-03-06').fix, fix);
  // Mała różnica z XTB nie przesuwa następnych dni, ale w dniu tej sesji zostaje cena przepisana, co do grosza.
  const small = at('wycena', '2026-03-05', '20:00', 40.1, { session: '2026-03-05' });
  assert.deepEqual(basis([buy, small], '2026-03-05'), { price: 40.1, own: small });
  assert.deepEqual(basis([buy, small], '2026-03-06'), { price: 41 });
  assert.equal(basis([buy], '2026-03-04'), null); // przed początkiem danych
  assert.equal(priceBasis({ fx, instruments: { 'EXUS.DE': { currency: 'USD', quotes: [], series: [['2026-03-05', 40]] } } }, [buy], 'EXUS.DE', '2026-03-06'), null); // wycena według indeksu
});

// Fundusz z kursami z giełdy, np. notowany w złotówkach na GPW. Sesja w piątek 6 marca 2026 r. kończy się o 16:05 UTC.
const quoted = (quotes, live, o) => ({ fx, instruments: { 'ABC.PL': { currency: 'PLN', quotes, series: [], live, ...o } } });
const local = (type, date, time, price, o) => at(type, date, time, price, { ticker: 'ABC.PL', currency: 'PLN', ...o });

test('kurs z giełdy: nowsza od niego cena z wpisu liczy się do następnego kursu', () => {
  const p = quoted([['2026-03-05', 100], ['2026-03-06', 102], ['2026-03-10', 105]]);
  const price = (iso, ...list) => makePricer(p, list)('ABC.PL', iso);
  const buy = local('kupno', '2026-03-09', '10:00', 104);
  assert.equal(price('2026-03-09'), 102);
  assert.equal(price('2026-03-09', buy), 104); // zakup w poniedziałek, a ostatni kurs jest z piątku
  assert.deepEqual(['2026-03-06', '2026-03-10'].map((d) => price(d, buy)), [102, 105]);
  assert.equal(price('2026-03-09', local('sprzedaz', '2026-03-09', '10:00', 103)), 103);
  // Cena odległa od kursu o ponad 5% to średnia z dawnych zakupów albo literówka, a nie dzisiejszy kurs.
  assert.equal(price('2026-03-09', local('kupno', '2026-03-09', '10:00', 90)), 102);
  assert.equal(price('2026-03-09', local('wycena', '2026-03-09', '10:00', 90)), 90); // „Wycena” to zawsze cena z tego dnia
});

test('kurs z giełdy i wpis z tego samego dnia: ważniejsza jest wycena przepisana już po odczycie', () => {
  const closes = [['2026-03-05', 100], ['2026-03-06', 102]];
  const price = (p, t, iso = '2026-03-06') => makePricer(p, [t])('ABC.PL', iso);
  const closed = quoted(closes);
  assert.equal(price(closed, local('wycena', '2026-03-06', '12:00', 101)), 102); // kurs zamknięcia jest późniejszy
  assert.equal(price(closed, local('wycena', '2026-03-06', '16:30', 101)), 101);
  assert.equal(price(closed, local('wycena', '2026-03-06', '16:30', 101), '2026-03-08'), 101); // przez weekend
  assert.equal(price(closed, local('kupno', '2026-03-06', '16:30', 101)), 102); // o której był zakup, nie wiadomo
  const live = quoted(closes, { date: '2026-03-06', at: '2026-03-06T12:30:00.000Z', final: false });
  assert.equal(price(live, local('wycena', '2026-03-06', '12:00', 101)), 102);
  assert.equal(price(live, local('wycena', '2026-03-06', '13:00', 101)), 101);
  // Zakup wpisany po odczycie z trwającej sesji jest nowszy od niego. Po zamknięciu giełdy nowszy jest jej ostatni kurs.
  assert.equal(price(live, local('kupno', '2026-03-06', '13:00', 101)), 101);
  assert.equal(price(live, local('kupno', '2026-03-06', '12:00', 101)), 102);
  assert.equal(price(live, local('kupno', '2026-03-06', '13:00', 90)), 102); // literówka albo średnia cena
  assert.equal(price(quoted(closes, { date: '2026-03-06', at: '2026-03-06T15:50:00.000Z', final: true }), local('kupno', '2026-03-06', '18:00', 101)), 102);
  // Akcje z USA: sesja kończy się o 21:00 UTC.
  const usa = quoted(closes, undefined, { source: 'tiingo' });
  assert.equal(price(usa, local('wycena', '2026-03-06', '20:30', 101)), 102);
  assert.equal(price(usa, local('wycena', '2026-03-06', '21:30', 101)), 101);
});

test('dwie ceny z tego samego dnia: liczy się późniejsza', () => {
  const day = '2026-03-09';
  const kinds = {
    'kursy z GPW': quoted([['2026-03-05', 100], ['2026-03-06', 102]]),
    'cena liczona na zamknięcie giełdy': { fx, instruments: { 'ABC.PL': { currency: 'PLN', est: true, quotes: [], series: [['2026-03-05', 100], ['2026-03-06', 102]] } } },
    'bez kursów': { fx, instruments: {} },
  };
  const stamp = (time) => Date.parse(`${day}T${time}:00Z`);
  for (const [kind, p] of Object.entries(kinds)) {
    const price = (...list) => makePricer(p, list)('ABC.PL', day);
    const check = (time, o) => local('wycena', day, time, 101, o);
    const buy = (time, o) => local('kupno', day, time, 103, o);
    assert.equal(price(check('09:00'), buy('13:00')), 103, kind); // zakup po porannym zgraniu z XTB
    assert.equal(price(buy('09:00'), check('13:00')), 101, kind);
    assert.equal(price(check('09:00'), local('sprzedaz', day, '13:00', 103)), 103, kind);
    assert.equal(price(buy('09:00'), local('sprzedaz', day, '13:00', 102.5)), 102.5, kind);
    assert.equal(price(local('sprzedaz', day, '09:00', 102.5), buy('13:00')), 103, kind);
    assert.equal(price(check('22:00'), buy('22:30')), 101, kind); // zakup wpisany wieczorem był w czasie sesji
    assert.equal(price(check('09:00'), buy('13:00', { createdAt: Date.parse('2026-03-12T10:00:00Z') })), 101, kind); // godziny nie znam
    assert.equal(price(buy('08:00', { updatedAt: stamp('13:00') }), check('09:00')), 101, kind); // zakup tylko poprawiony
    // Zakup dopisany przy zgrywaniu ma tę samą godzinę co „Wycena”, a pierwszeństwo ma kwota przepisana z XTB.
    assert.equal(price(check('09:00', { updatedAt: stamp('13:00') }), buy('13:00', { createdAt: stamp('13:00') + 1 })), 101, kind);
    // Zakupu brakowało przy zgrywaniu (pieniędzy było już mniej), więc był przed nim, choć wpisano go później.
    const cash = (amountPLN) => [tx({ type: 'wplata', date: '2026-03-02', amountPLN: 1000 }), tx({ type: 'gotowka', date: day, amountPLN, createdAt: stamp('09:00') })];
    assert.equal(price(...cash(897), check('09:00'), buy('09:05')), 101, kind);
    assert.equal(price(...cash(1000), check('09:00'), buy('09:05')), 103, kind);
  }
});

test('skąd jest cena funduszu z kursem z giełdy: z kursu albo z wpisu', () => {
  const p = quoted([['2026-03-05', 100], ['2026-03-06', 102]]);
  const buy = local('kupno', '2026-03-09', '10:00', 104);
  assert.deepEqual(priceBasis(p, [], 'ABC.PL', '2026-03-09'), { price: 102 });
  assert.deepEqual(priceBasis(p, [buy], 'ABC.PL', '2026-03-09'), { price: 104, own: buy });
  assert.equal(priceBasis(p, [], 'ABC.PL', '2026-03-20'), null); // kurs sprzed dwóch tygodni
  assert.equal(priceBasis(p, [], 'XYZ.PL', '2026-03-09'), null);
});

test('chwila zamknięcia giełdy: czas letni i zimowy', () => {
  assert.equal(instantAt('2026-03-06', '17:05'), '2026-03-06T16:05:00.000Z');
  assert.equal(instantAt('2026-07-01', '17:05'), '2026-07-01T15:05:00.000Z');
  assert.equal(instantAt('2026-03-06', '16:00', 'America/New_York'), '2026-03-06T21:00:00.000Z');
});

test('cenę przepisaną teraz z XTB można odnieść do ostatniej sesji tylko wtedy, gdy giełda już nie działa', () => {
  const inst = (last, live) => ({ est: true, series: [['2026-03-05', 40], [last, 41]], live });
  const done = { date: '2026-03-06', at: '2026-03-06T16:35:00.000Z', final: true };
  const check = (i, now, day) => closedSession(i, 'ABC.DE', Date.parse(now), day);
  // 6 marca 2026 r. to piątek; w Polsce jest wtedy o godzinę później niż w UTC.
  assert.equal(check(inst('2026-03-06', done), '2026-03-06T17:10:00Z'), '2026-03-06');
  assert.equal(check(inst('2026-03-06', { ...done, final: false }), '2026-03-06T17:10:00Z'), null); // odczyt z trwającej sesji
  assert.equal(check(inst('2026-03-06'), '2026-03-06T23:30:00Z'), '2026-03-06'); // sobota, 0:30
  assert.equal(check(inst('2026-03-06'), '2026-03-08T12:00:00Z'), '2026-03-06'); // niedziela
  assert.equal(check(inst('2026-03-06'), '2026-03-09T07:30:00Z'), '2026-03-06'); // poniedziałek przed otwarciem
  assert.equal(check(inst('2026-03-06'), '2026-03-09T11:00:00Z'), null); // giełda działa
  assert.equal(check(inst('2026-03-06'), '2026-03-09T17:00:00Z'), null); // po sesji, której nie ma jeszcze w danych
  assert.equal(check(inst('2026-03-06'), '2026-03-09T11:00:00Z', '2026-03-05'), '2026-03-05'); // cena z podanego dnia
  assert.equal(check(inst('2026-03-06'), '2026-03-09T11:00:00Z', '2026-03-08'), '2026-03-06');
  assert.equal(check({ ...inst('2026-03-06'), est: undefined }, '2026-03-08T12:00:00Z'), null); // fundusz wyceniany od ceny z wpisu
  assert.equal(check(undefined, '2026-03-08T12:00:00Z'), null);
});

test('cena przepisana w święto giełdy albo po skróconej sesji jest ceną ostatniej sesji', () => {
  const check = (symbol, last, now) => closedSession({ est: true, series: [['2026-12-22', 40], [last, 41]] }, symbol, Date.parse(now));
  // 24 grudnia Xetra nie działa, a Amsterdam kończy o 14:05.
  assert.equal(check('ABC.DE', '2026-12-23', '2026-12-24T11:00:00Z'), '2026-12-23');
  assert.equal(check('ABC.NL', '2026-12-23', '2026-12-24T11:00:00Z'), null);
  assert.equal(check('ABC.NL', '2026-12-24', '2026-12-24T14:00:00Z'), '2026-12-24');
  // 30 grudnia Xetra kończy o 14:05, a 31 grudnia nie działa.
  assert.equal(check('ABC.DE', '2026-12-30', '2026-12-30T12:00:00Z'), null);
  assert.equal(check('ABC.DE', '2026-12-30', '2026-12-30T14:00:00Z'), '2026-12-30');
  assert.equal(check('ABC.DE', '2026-12-30', '2026-12-31T11:00:00Z'), '2026-12-30');
});

test('oś czasu: TWR nie zależy od dopłat, zysk = wartość − wpłaty', () => {
  const txs = [
    tx({ type: 'kupno', date: '2026-03-06', quantity: 10, price: 100 }), // 10 × 100 × 4,1 = 4100 zł
    tx({ type: 'kupno', date: '2026-03-10', quantity: 10, price: 110 }), // dopłata po wzroście
  ];
  const { points } = buildTimeline(txs, prices, { today: '2026-03-11' });
  assert.equal(points[0].date, '2026-03-06');
  assert.ok(Math.abs(points[0].value - 4100) < 1e-6);
  const mon = points.find((p) => p.date === '2026-03-09');
  // 10 × 110 USD × 4,2 = 4620 → TWR = 4620/4100 − 1
  assert.ok(Math.abs(mon.index - 4620 / 4100) < 1e-9);
  const stats = rangeStats(points, '2026-03-01', '2026-03-11');
  const last = points[points.length - 1];
  assert.ok(Math.abs(stats.gain - (last.value - stats.flows)) < 1e-6);
  // Dopłata 10.03 kupiona po cenie rynkowej nie zmienia TWR.
  assert.ok(Math.abs(last.index - mon.index) < 1e-9);
  // Zakres od poniedziałku: baza = wartość z piątku.
  const sub = rangeStats(points, '2026-03-09', '2026-03-11');
  assert.ok(Math.abs(sub.startValue - 4100) < 1e-6);
});

test('pełna sprzedaż i ponowny zakup nie psują indeksu', () => {
  const txs = [
    tx({ type: 'kupno', date: '2026-03-06', quantity: 10, price: 100 }),
    tx({ type: 'sprzedaz', date: '2026-03-09', quantity: 10, price: 110 }),
    tx({ type: 'kupno', date: '2026-03-11', quantity: 5, price: 110 }),
  ];
  const { points } = buildTimeline(txs, prices, { today: '2026-03-11' });
  const sold = points.find((p) => p.date === '2026-03-09');
  assert.equal(sold.value, 0);
  assert.ok(Math.abs(sold.index - (10 * 110 * 4.2) / 4100) < 1e-9);
  const idle = points.find((p) => p.date === '2026-03-10');
  assert.equal(idle.ret, 0);
});

test('stopa zwrotu na IKE: koszty przewalutowania liczą się raz, a nie od nowa przy każdej dopłacie', () => {
  // Cena i kurs stoją w miejscu, więc zmieniają ją tylko koszty: 0,5% przy zakupie i 0,5% przy sprzedaży.
  const flat = { fx: { USD: [['2026-03-05', 4]] }, instruments: { 'CSPX.UK': { currency: 'USD', series: [['2026-03-05', 50], ['2026-03-11', 50]], quotes: [] } } };
  const buy = (date, o) => tx({ type: 'kupno', date, quantity: 10, price: 100, account: 'IKE', ...o }); // 4020 zł
  const sell = (date, quantity = 10) => tx({ type: 'sprzedaz', date, quantity, price: 100, account: 'IKE' });
  const check = (label, txs, expected) => {
    const { index } = buildTimeline(txs, flat, { today: '2026-03-11' }).points.at(-1);
    assert.ok(Math.abs(index - expected) < 1e-9, `${label}: ${index} zamiast ${expected}`);
  };
  const once = 0.995 / 1.005;
  check('jeden zakup: tyle, ile procent zysku w XTB', [buy('2026-03-05')], once);
  // Na koncie 3980 zł i dopłata 4020 zł, z której 20 zł to koszt zakupu.
  check('dopłata: dochodzi tylko koszt zakupu', [buy('2026-03-05'), buy('2026-03-10')], once * (1 - 20 / 8000));
  check('sprzedaż części: jej koszt był już odliczony', [buy('2026-03-05'), sell('2026-03-09', 4)], once);
  check('zakup i sprzedaż tego samego dnia', [buy('2026-03-05'), sell('2026-03-05')], once);
  // Zamiana funduszu na inny: sprzedaż i zakup za te same pieniądze, tego samego dnia albo nazajutrz.
  for (const day of ['2026-03-09', '2026-03-10']) {
    check(`zamiana, zakup ${day}`, [buy('2026-03-05'), sell('2026-03-09'), buy(day, { ticker: 'EXUS.DE', quantity: (10 * 0.995) / 1.005 })], once ** 2);
  }
});

test('dywidenda z funduszu wraca do jego stopy zwrotu, a odsetki od wolnych środków się w niej nie liczą', () => {
  // Fundusz wypłacił 2 zł na jednostkę, więc jego kurs spadł ze 100 zł na 98 zł. Pieniądze przyszły dzień później.
  const own = { fx: {}, instruments: { 'ABC.PL': { currency: 'PLN', series: [], quotes: [['2026-12-01', 100], ['2026-12-09', 98], ['2026-12-10', 98], ['2026-12-11', 98], ['2026-12-14', 98]] } } };
  const buy = tx({ type: 'kupno', date: '2026-12-01', account: 'IKE', ticker: 'ABC.PL', currency: 'PLN', quantity: 10, price: 100 });
  const paid = (o) => ({ id: 'd', type: 'dywidenda', account: 'IKE', date: '2026-12-10', amountPLN: 20, createdAt: 0, ...o });
  const run = (list, account = 'IKE') => {
    const { points } = buildTimeline(list, own, { account, today: '2026-12-14' });
    const { twr, gain } = rangeStats(points, '2026-12-01', '2026-12-14');
    return [Math.round(twr * 1e9) / 1e9 + 0, Math.round(gain * 100) / 100 + 0]; // „+ 0” zamienia -0 na 0
  };
  assert.deepEqual(run([buy, paid({ ticker: 'ABC.PL' })]), [0, 0]);
  assert.deepEqual(run([buy, paid()]), [-0.02, -20]); // odsetki
  assert.deepEqual(run([buy, paid({ ticker: 'ABC.PL', date: '2026-12-12' })]), [0, 0]); // wpisana w sobotę
  assert.deepEqual(run([buy, paid({ ticker: 'ABC.PL', account: 'IKZE' })]), [-0.02, -20]); // z innego rachunku
  assert.deepEqual(run([buy, paid({ ticker: 'ABC.PL', account: 'IKZE' })], 'ALL'), [0, 0]);
  assert.deepEqual(run([buy, paid({ ticker: 'ABC.PL', deleted: true })]), [-0.02, -20]);
  // Kupno jednostek za dywidendę tego samego dnia to nie zysk.
  const again = tx({ type: 'kupno', date: '2026-12-10', account: 'IKE', ticker: 'ABC.PL', currency: 'PLN', quantity: 0.2, price: 98 });
  assert.equal(run([buy, paid({ ticker: 'ABC.PL' }), again])[1], 0);
  // Dywidenda sprzed zakupu niczego nie zmienia.
  assert.deepEqual(run([buy, paid({ ticker: 'ABC.PL', date: '2026-11-30' })]), [-0.02, -20]);
});

test('oś wykresu: opisy procentów bez zaokrągleń i bez „-0%”', () => {
  const ticks = axisTicks(-0.09, 0.034, 5);
  assert.deepEqual(ticks, [-0.075, -0.05, -0.025, 0, 0.025]);
  assert.deepEqual(percentLabels(ticks), ['−7,5%', '−5,0%', '−2,5%', '0%', '2,5%']);
  assert.deepEqual(percentLabels(axisTicks(-0.2, 0.3, 5)), ['−20%', '−10%', '0%', '10%', '20%', '30%']);
  assert.deepEqual(axisTicks(-480, 6500, 5), [0, 2000, 4000, 6000]);
});

test('PIT-38: FIFO, kurs NBP z dnia poprzedniego, prowizje w kosztach, zaokrąglenia', () => {
  const txs = [
    tx({ type: 'kupno', date: '2026-03-06', quantity: 10, price: 100, feePLN: 10 }), // kurs D-1: 4,0 → koszt 4010
    tx({ type: 'kupno', date: '2026-03-09', quantity: 10, price: 120 }), // kurs D-1: 4,1 → 4920
    tx({ type: 'sprzedaz', date: '2026-03-11', quantity: 15, price: 130, feePLN: 10 }), // kurs D-1: 4,2 → 8190
  ];
  const r = realizedGains(txs, fx);
  const y = r.byYear['2026'];
  assert.ok(Math.abs(y.revenue - 8190) < 1e-6);
  assert.ok(Math.abs(y.costs - (4010 + 2460 + 10)) < 1e-6);
  assert.ok(Math.abs(y.income - 1710) < 1e-6);
  assert.equal(y.tax, 325);
  assert.ok(Math.abs(r.openLots['CSPX.UK'][0].quantity - 5) < 1e-9);
  // IKE nie trafia do PIT-38
  const ike = realizedGains(txs.map((t) => ({ ...t, account: 'IKE' })), fx);
  assert.deepEqual(ike.byYear, {});
});

test('strata do zrealizowania przed końcem roku obniża podatek', () => {
  const txs = [
    tx({ type: 'kupno', date: '2026-03-05', quantity: 10, price: 100 }),
    tx({ type: 'sprzedaz', date: '2026-03-09', quantity: 10, price: 130 }), // zysk
    tx({ type: 'kupno', date: '2026-03-09', ticker: 'EXUS.DE', currency: 'USD', quantity: 10, price: 100 }),
    tx({ type: 'wycena', date: '2026-03-11', ticker: 'EXUS.DE', currency: 'USD', price: 80 }), // spadek wyceny
  ];
  const h = harvestCandidates(txs, prices, '2026-03-11');
  assert.ok(h.ytdIncome > 0);
  assert.equal(h.candidates.length, 1);
  assert.equal(h.candidates[0].ticker, 'EXUS.DE');
  assert.ok(h.potentialSaving > 0);
  // Dywidenda z tego funduszu (wpis bez waluty) nie zmienia jego wyceny.
  const paid = { id: 'd', type: 'dywidenda', account: 'ZWYKLE', date: '2026-03-11', ticker: 'EXUS.DE', amountPLN: 12, createdAt: 1 };
  assert.deepEqual(harvestCandidates([...txs, paid], prices, '2026-03-11'), h);
});

test('pozycje z wyceną i średnim kosztem', () => {
  const txs = [
    tx({ type: 'kupno', date: '2026-03-06', quantity: 10, price: 100, account: 'IKE' }),
    tx({ type: 'sprzedaz', date: '2026-03-09', quantity: 4, price: 110, account: 'IKE' }),
  ];
  const [h] = holdings(txs, prices, '2026-03-11');
  assert.equal(h.account, 'IKE');
  assert.ok(Math.abs(h.quantity - 6) < 1e-9);
  assert.ok(Math.abs(h.cost - 4100 * 1.005 * 0.6) < 1e-6); // IKE: 0,5% za przewalutowanie
  assert.ok(Math.abs(h.value - 6 * 110 * 4.2 * 0.995) < 1e-6); // tyle zostałoby po sprzedaży, jak w XTB
});

test('limity i plan wpłat: IKZE → IKE → konto zwykłe (2026) / OKI (2027)', () => {
  const plan = planContributions({ budget: 50000, year: 2026, podatki, used: {}, taxRate: 0.32 });
  assert.deepEqual(
    plan.steps.map((s) => [s.account, Math.round(s.amount)]),
    [
      ['IKZE', 11304],
      ['IKE', 28260],
      ['ZWYKLE', 10436],
    ],
  );
  assert.ok(Math.abs(plan.refund - 11304 * 0.32) < 1e-6);
  const p27 = planContributions({ budget: 60000, year: 2027, podatki, used: { IKE: 5000 }, taxRate: 0.12 });
  assert.equal(p27.steps[p27.steps.length - 1].account, 'OKI');
  assert.equal(Math.round(p27.steps.find((s) => s.account === 'IKE').amount), 30099 - 5000);
  // Ryczałt 8,5%: odliczenie niższe niż 10% przy wypłacie → najpierw IKE
  assert.equal(planContributions({ budget: 1000, year: 2026, podatki, taxRate: 0.085 }).steps[0].account, 'IKE');
  const used = contributions([{ type: 'wplata', account: 'IKE', date: '2026-02-01', amountPLN: 1000 }, { type: 'wplata', account: 'IKE', date: '2025-12-31', amountPLN: 500 }], 2026);
  assert.equal(used.IKE, 1000);
});

test('koszt zmian pozycji u brokerów', () => {
  const xtb = podatki.brokers.find((b) => b.id === 'xtb');
  const bossa = podatki.brokers.find((b) => b.id === 'bossa');
  const ibkr = podatki.brokers.find((b) => b.id === 'ibkr');
  const c = brokerCost(xtb, { value: 100000, perYear: 1.42, eurShare: 0.62, wrapper: 'ike' });
  assert.ok(Math.abs(c.perSwitch - 0.01) < 1e-12);
  assert.ok(Math.abs(c.annualPLN - 1420) < 1e-6);
  // Akcje USA kupione w złotówkach (LYPS.PL): przy 80% zmian jedna strona to połowa spreadu na GPW zamiast przewalutowania.
  const withPln = brokerCost(xtb, { value: 100000, perYear: 1.42, eurShare: 0.62, usShare: 0.8, wrapper: 'ike' });
  assert.ok(Math.abs(withPln.perSwitch - (1.2 * 0.005 + 0.8 * GPW_HALF_SPREAD)) < 1e-12);
  const z = brokerCost(xtb, { value: 100000, perYear: 1.42, eurShare: 0.62, wrapper: 'zwykle' });
  assert.ok(Math.abs(z.perSwitch - 0.62 * 0.005) < 1e-12);
  const b = brokerCost(bossa, { value: 100000, perYear: 1.42, eurShare: 0.62, wrapper: 'ike', afterPromo: true });
  assert.ok(Math.abs(b.perSwitch - (2 * 0.0029 + 0.62 * 0.001)) < 1e-12);
  assert.equal(brokerCost(ibkr, { value: 1, perYear: 1, eurShare: 0, wrapper: 'ike' }).available, false);
});

test('doradca waluty: konto zwykłe – waluta, którą masz; IKE – fundusz w złotówkach bez przewalutowania', () => {
  const assets = {
    US: { listings: [{ ticker: 'LYPS.PL', currency: 'PLN', exchange: 'GPW', accounts: ['IKE', 'IKZE', 'OKI'] }, { ticker: 'CSPX.UK', currency: 'USD', exchange: 'LSE' }, { ticker: 'SXR8.DE', currency: 'EUR', exchange: 'Xetra' }], xtb: {} },
    EXUS: { listings: [{ ticker: 'VXUS.NL', currency: 'EUR', exchange: 'Amsterdam' }], xtb: {} },
    BONDS: { listings: [{ ticker: 'IUAA.UK', currency: 'USD', exchange: 'LSE' }], xtb: {} },
  };
  const transitions = { US: { EXUS: 0.59, BONDS: 0.41 } };
  const regular = { assets, account: 'ZWYKLE', accountCurrencies: ['PLN', 'USD', 'EUR'], transitions };
  assert.equal(currencyAdvice({ ...regular, asset: 'US', cash: 'USD' }).listing.ticker, 'CSPX.UK');
  assert.equal(currencyAdvice({ ...regular, asset: 'US', cash: 'EUR' }).listing.ticker, 'SXR8.DE');
  // Fundusz w PLN wypłaca dywidendę (na koncie zwykłym – podatek), więc jest tylko dla IKE, IKZE i OKI.
  const pln = currencyAdvice({ ...regular, asset: 'US', cash: 'PLN' });
  assert.equal(pln.listing.ticker, 'SXR8.DE'); // 59% szans, że następny ETF też będzie w EUR
  assert.ok(Math.abs(pln.expectedFuture - 0.41) < 1e-12);
  assert.match(currencyAdviceText(currencyAdvice({ ...regular, asset: 'US', cash: 'EUR' }), 'EUR'), /bez przewalutowania/);

  // IKE/IKZE w XTB (rachunek tylko w PLN): fundusz w złotówkach omija oba przewalutowania.
  const ike = { assets, account: 'IKE', accountCurrencies: ['PLN'], transitions };
  const us = currencyAdvice({ ...ike, asset: 'US' });
  assert.equal(us.plnOnly, true);
  assert.equal(us.listing.ticker, 'LYPS.PL');
  assert.equal(us.conversionsNow, 0);
  assert.equal(us.costNow, 0);
  assert.match(currencyAdviceText(us, 'PLN'), /^LYPS\.PL \(PLN, GPW\) – bez przewalutowania przy zakupie i sprzedaży\. Ten sam indeks w innej walucie \(CSPX\.UK, SXR8\.DE\) kosztuje na tym rachunku 0,5% przy zakupie i 0,5% przy sprzedaży\.$/);
  // Bez funduszu w PLN: przewalutowanie w obie strony, niezależnie od waluty notowania.
  const ex = currencyAdvice({ ...ike, asset: 'EXUS' });
  assert.equal(ex.listing.ticker, 'VXUS.NL');
  assert.equal(ex.conversionsNow, 1);
  assert.match(currencyAdviceText(ex, 'PLN'), /^VXUS\.NL \(EUR, Amsterdam\)\. Rachunek jest tylko w PLN, więc zapłacisz 0,5% za przewalutowanie przy zakupie i 0,5% przy sprzedaży\.$/);
  // Rachunek, na którym nie wolno używać funduszu w PLN, dostaje następne notowanie.
  assert.equal(currencyAdvice({ ...ike, account: 'ZWYKLE', asset: 'US' }).listing.ticker, 'CSPX.UK');
});

test('scalanie danych z dwóch urządzeń, walidacja i wzorce', () => {
  const a = [{ id: '1', date: '2026-01-01', type: 'kupno', updatedAt: 1, quantity: 1 }];
  const b = [
    { id: '1', date: '2026-01-01', type: 'kupno', updatedAt: 2, quantity: 2 },
    { id: '2', date: '2026-01-02', type: 'kupno', updatedAt: 1, deleted: true },
  ];
  const m = mergeTransactions(a, b);
  assert.equal(m.find((t) => t.id === '1').quantity, 2);
  assert.ok(m.find((t) => t.id === '2').deleted);
  assert.ok(validateTx({ type: 'kupno', date: '2026-01-01', account: 'IKE' }).length >= 2);
  assert.deepEqual(validateTx({ type: 'wplata', date: '2026-01-01', account: 'IKE', amountPLN: 100 }), []);
  const r = rebase([['2026-01-01', 100], ['2026-01-02', 110]], '2026-01-01', '2026-01-02');
  assert.ok(Math.abs(r[1][1] - 0.1) < 1e-12);
});

test('sygnał na stronie: aktualny do ostatniej sesji miesiąca, potem czeka na nowy', () => {
  const D = { signal: { ticker: 'LYPS.PL', forMonth: '2026-12' }, nextDecision: '2026-12-31', pending: null };
  assert.equal(signalStatus(D, '2026-12-28'), null);
  assert.equal(signalStatus(D, '2026-12-31'), null);
  assert.deepEqual(signalStatus(D, '2027-01-01'), { forMonth: '2027-01', missing: null });
  // Aktualizacja była, ale brakuje kursów z ostatniej sesji.
  assert.deepEqual(signalStatus({ ...D, pending: { missing: ['Akcje USA'] } }, '2027-01-01'), { forMonth: '2027-01', missing: ['Akcje USA'] });
  assert.equal(signalStatus({ signal: null, nextDecision: null }, '2027-01-01'), null);
});
