// Aktywa ze średnią ceną (kurs z XTB, wolna gotówka) i plany inwestycyjne z podziałem procentowym (XTB, PPE).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  advancePlan,
  balances,
  duePlanDeposits,
  emptyFinance,
  hasExactQuotes,
  holdingsTradeDelta,
  investSummary,
  lotPrice,
  lotResult,
  marketPriceAt,
  parseAmount,
  planDeposit,
  planSplit,
  PLAN_EXTERNAL,
  tradeMarks,
  validatePlan,
} from '../src/client/finance-core.js';
import { priceBasis, priceBook } from '../src/client/core.js';

const near = (a, b, eps = 0.011) => assert.ok(Math.abs(a - b) <= eps, `${a} ≉ ${b}`);

test('liczby wpisane w formularzu: trzy miejsca po przecinku to część dziesiętna', () => {
  assert.equal(parseAmount('43,606'), 43.606);
  assert.equal(parseAmount('43.606'), 43.606);
  assert.equal(parseAmount('154,9513'), 154.9513);
  assert.equal(parseAmount('1 234,567'), 1234.567);
  assert.equal(parseAmount('1.234,56'), 1234.56);
  assert.equal(parseAmount('1,234.56'), 1234.56);
  assert.equal(parseAmount('1.234.567'), 1234567);
});

// ETF wyceniany według indeksu (proxy): seria rośnie o 10% między 1.11 a 9.11.
const MARKET = { fx: { EUR: [['2026-11-01', 4.3]] }, assets: { 'VWCE.DE': { currency: 'EUR', quotes: [], series: [['2026-11-01', 100], ['2026-11-09', 110]], source: 'proxy' }, 'CDR.PL': { currency: 'PLN', quotes: [['2026-11-06', 266.9]], series: [] } } };

test('pozycja ze średnią ceną: kurs z XTB daje od razu prawdziwy zysk, a dalej zmiana indeksu', () => {
  const lot = { id: 'l1', asset: 'VWCE.DE', currency: 'EUR', qty: 10, price: 140, date: '2026-11-09' };
  // Bez kursu z XTB: wartość = koszt (nie wiadomo, ile ETF jest wart dziś).
  near(lotResult(MARKET, lot, '2026-11-09').gain, 0);
  // Z kursem: zysk od razu.
  const marked = { ...lot, mark: ['2026-11-09', 151.3] };
  near(lotPrice(MARKET, marked, '2026-11-09'), 151.3);
  near(lotResult(MARKET, marked, '2026-11-09').gain, (151.3 - 140) * 10 * 4.3);
  // Kurs wpisany wcześniej idzie dalej za indeksem.
  const older = { ...lot, date: '2026-10-01', mark: ['2026-11-01', 150] };
  near(lotPrice(MARKET, older, '2026-11-09'), 165);
  // Świeże notowanie z giełdy ma pierwszeństwo przed kursem wpisanym ręcznie.
  near(lotPrice(MARKET, { asset: 'CDR.PL', qty: 1, price: 200, date: '2026-01-02', mark: ['2026-11-01', 250] }, '2026-11-09'), 266.9);
  // Cena dla planu: notowanie albo wycena pozycji z konta.
  assert.equal(marketPriceAt(MARKET, { lots: [marked] }, 'CDR.PL', '2026-11-09'), 266.9);
  near(marketPriceAt(MARKET, { lots: [lot, marked] }, 'VWCE.DE', '2026-11-09'), 151.3);
  assert.equal(marketPriceAt(MARKET, { lots: [] }, 'VWCE.DE', '2026-11-09'), null);
});

test('zakup z dzisiaj, a ostatni kurs z giełdy jest z wczoraj: pozycja nie ma od razu zysku ani straty', () => {
  const price = (mark, date, o) => lotPrice(MARKET, { asset: 'CDR.PL', qty: 1, price: 275, date: '2026-11-09', mark, ...o }, date);
  assert.equal(price(['2026-11-09', 275], '2026-11-09'), 275); // cena z wpłaty na plan
  assert.equal(price(['2026-11-09', 275], '2026-11-06', { date: '2026-11-06' }), 266.9);
  assert.equal(price(null, '2026-11-09'), 266.9); // sama cena zakupu może być średnią z wielu zakupów
  const next = { ...MARKET, assets: { 'CDR.PL': { ...MARKET.assets['CDR.PL'], quotes: [['2026-11-06', 266.9], ['2026-11-10', 270]] } } };
  assert.equal(lotPrice(next, { asset: 'CDR.PL', qty: 1, price: 275, date: '2026-11-09', mark: ['2026-11-09', 275] }, '2026-11-10'), 270);
  // W cenie sztabki jest marża sprzedawcy, a złoto wyceniam po kursie NBP.
  const gold = { ...MARKET, assets: { 'ZLOTO:sztabka': { currency: 'PLN', quotes: [['2026-11-06', 480]], series: [], source: 'nbp' } } };
  assert.equal(lotPrice(gold, { asset: 'ZLOTO:sztabka', qty: 1, price: 520, date: '2026-11-09', mark: ['2026-11-09', 520] }, '2026-11-09'), 480);
});

test('jeden instrument ma jedną cenę: dzisiejszy zakup wycenia też jednostki kupione wcześniej, aż przyjdzie nowy kurs', () => {
  const lot = (id, qty, price, date, asset = 'CDR.PL') => ({ id, asset, currency: 'PLN', qty, price, date, mark: [date, price] });
  const old = lot('a', 2, 250, '2026-10-05');
  const value = (fresh, date, assets = MARKET.assets, first = old) => {
    // Świeży zakup jest na innym koncie: rynek jest ten sam.
    const market = { fx: {}, assets, marks: tradeMarks({ accounts: [{ id: 'x', lots: [first] }, { id: 'y' }, { id: 'z', lots: [fresh] }] }) };
    const prices = [lotPrice(market, first, date), lotPrice(market, fresh, date), marketPriceAt(market, { lots: [] }, first.asset, date)];
    assert.equal(new Set(prices).size, 1, prices.join(' ≠ '));
    return prices[0];
  };
  assert.equal(value(lot('b', 1, 275, '2026-11-09'), '2026-11-09'), 275);
  assert.equal(value(lot('b', 1, 275, '2026-11-09'), '2026-11-07'), 266.9); // przed zakupem
  // Źle przepisana cena (10 razy za mała) nie psuje wyceny pozostałych jednostek.
  assert.equal(value(lot('b', 10, 27.5, '2026-11-09'), '2026-11-09'), 266.9);
  const later = { 'CDR.PL': { currency: 'PLN', quotes: [['2026-11-05', 260], ['2026-11-06', 266.9], ['2026-11-09', 271]], series: [] } };
  assert.equal(value(lot('b', 1, 275, '2026-11-09'), '2026-11-09', later), 271);
  // Cena podpowiedziana przez aplikację (kurs z 5.11) nie jest nowsza niż kurs z 6.11, który przyszedł później.
  assert.equal(value(lot('b', 1, 260, '2026-11-08'), '2026-11-08', later), 266.9);
  // Tak samo ETF strategii z ceną liczoną na zamknięcie giełdy.
  const est = { 'EXUS.DE': { currency: 'EUR', est: true, quotes: [], series: [['2026-11-05', 41.123456789], ['2026-11-06', 42]] } };
  const first = lot('a', 2, 40, '2026-10-05', 'EXUS.DE');
  assert.equal(value(lot('b', 1, 43, '2026-11-09', 'EXUS.DE'), '2026-11-09', est, first), 43);
  assert.equal(value(lot('b', 1, 41.123457, '2026-11-09', 'EXUS.DE'), '2026-11-09', est, first), 42);
});

test('fundusz z portfela GEM ma tę samą cenę na innych kontach, także przepisaną z XTB', () => {
  const setup = (asset, currency, inst) => {
    const lot = (id, price, date, o) => ({ id, asset, currency, qty: 2, price, date, mark: [date, price], ...o });
    const lots = [lot('a', 200, '2026-10-05'), lot('b', 205, '2026-11-02', { mark: undefined })];
    const entry = (type, date, price, o) => ({ id: `${type}${date}`, type, account: 'IKE', ticker: asset, currency, date, price, quantity: 1, feePLN: 0, createdAt: Date.parse(`${date}T18:00:00Z`), updatedAt: Date.parse(`${date}T18:00:00Z`), ...o });
    const price = (date, gem = [], extra = [], more = {}) => {
      const instruments = { [asset]: { currency, series: [], quotes: [], ...inst, ...more } };
      const prices = { fx: {}, instruments };
      const market = { fx: {}, assets: instruments, marks: tradeMarks({ accounts: [{ lots }, { lots: extra }] }), gemPrice: priceBook(prices, gem) };
      const all = [...lots, ...extra].map((l) => lotPrice(market, l, date));
      all.push(marketPriceAt(market, { lots: [] }, asset, date));
      if (!extra.length) all.push(priceBasis(prices, gem, asset, date).price); // tyle samo co na IKE
      assert.equal(new Set(all).size, 1, all.join(' ≠ '));
      return all[0];
    };
    return { lot, entry, price };
  };
  const pl = setup('ABC.PL', 'PLN', { quotes: [['2026-11-05', 206], ['2026-11-06', 210]] });
  assert.equal(pl.price('2026-11-06'), 210);
  const check = pl.entry('wycena', '2026-11-06', 209.5);
  assert.deepEqual(['2026-11-05', '2026-11-06', '2026-11-08'].map((d) => pl.price(d, [check])), [206, 209.5, 209.5]);
  const buy = pl.entry('kupno', '2026-11-09', 212);
  assert.equal(pl.price('2026-11-09', [check, buy]), 212);
  assert.equal(pl.price('2026-11-09', [{ ...buy, deleted: true }]), 210);
  assert.equal(pl.price('2026-11-09', [pl.entry('kupno', '2026-11-09', 21.2)]), 210); // źle przepisana cena
  // Zakup na innym koncie: nowszy od wpisu z IKE liczy się dla wszystkich pozycji, a z tego samego dnia – wpis z IKE.
  const fresh = pl.lot('c', 213, '2026-11-09');
  assert.equal(pl.price('2026-11-09', [check], [fresh]), 213);
  assert.equal(pl.price('2026-11-09', [check, buy], [fresh]), 212);
  assert.equal(pl.price('2026-11-09', [check, buy], [fresh], { quotes: [['2026-11-06', 210], ['2026-11-09', 214]] }), 214);
  // Fundusz w euro: poprawka z XTB zostaje także na następne dni.
  const eur = setup('EXUS.DE', 'EUR', { est: true, series: [['2026-11-05', 200], ['2026-11-06', 210]] });
  const fix = eur.entry('wycena', '2026-11-07', 212.1, { session: '2026-11-06' }); // o 1% więcej niż w aplikacji
  assert.equal(eur.price('2026-11-07', [fix]), 212.1);
  near(eur.price('2026-11-09', [fix], [], { series: [['2026-11-06', 210], ['2026-11-09', 220]] }), 222.2, 1e-9);
  // Fundusz bez kursów z giełdy wyceniam jak dotąd: od ceny z zakupu, według indeksu.
  const market = { fx: {}, assets: { 'VWCE.DE': MARKET.assets['VWCE.DE'] }, marks: {}, gemPrice: priceBook({ fx: {}, instruments: MARKET.assets }, []) };
  near(lotPrice(market, { asset: 'VWCE.DE', qty: 1, price: 150, date: '2026-11-01', mark: ['2026-11-01', 150] }, '2026-11-09'), 165);
});

test('brak kursów od ponad tygodnia: najnowsza znana cena jest jedna dla wszystkich jednostek', () => {
  const lot = (id, qty, price, date) => ({ id, asset: 'CDR.PL', currency: 'PLN', qty, price, date, mark: [date, price] });
  const lots = [lot('a', 2, 250, '2026-10-05'), lot('b', 1, 290, '2026-11-20'), lot('c', 1, 291, '2026-11-20')];
  const marks = tradeMarks({ accounts: [{ id: 'x', lots }] });
  const prices = (date, assets = MARKET.assets) => lots.map((l) => lotPrice({ fx: {}, assets, marks }, l, date));
  assert.deepEqual(prices('2026-11-20'), [291, 291, 291]);
  assert.deepEqual(prices('2026-11-20', { 'CDR.PL': { currency: 'PLN', quotes: [], series: [] } }), [291, 291, 291]);
  assert.equal(prices('2026-11-19')[0], 266.9);
});

test('konto w EUR: koszt, wartość i zysk w euro; koszt w złotych po zapamiętanym kursie', () => {
  // Kurs EUR rano (z piątku) i po publikacji tabeli NBP z poniedziałku – jak na koncie XTB EUR użytkownika.
  const m1 = { fx: { EUR: [['2026-11-06', 4.3925]] }, assets: MARKET.assets };
  const m2 = { fx: { EUR: [['2026-11-06', 4.3925], ['2026-11-09', 4.3873]] }, assets: MARKET.assets };
  const lot = { id: 'v', asset: 'VWCE.DE', currency: 'EUR', qty: 154.9513, price: 140, date: '2026-11-09', mark: ['2026-11-09', 167.5] };
  const account = { currency: 'EUR', lots: [lot] };
  const eur = investSummary(m2, account, '2026-11-09', 'EUR');
  near(eur.cost, 154.9513 * 140); // w euro koszt się nie zmienia
  near(eur.value, 154.9513 * 167.5);
  near(eur.gain, 154.9513 * 27.5);
  // W złotych bez zapamiętanego kursu koszt „pływa” razem z kursem NBP z dnia zakupu…
  const plnBefore = investSummary(m1, account, '2026-11-09').cost;
  const plnAfter = investSummary(m2, account, '2026-11-09').cost;
  assert.ok(Math.abs(plnBefore - plnAfter) > 50);
  // …a z kursem zapamiętanym przy zapisie pozycji – już nie.
  const fixed = { currency: 'EUR', lots: [{ ...lot, fxCost: 4.3925 }] };
  near(investSummary(m2, fixed, '2026-11-09').cost, plnBefore);
  // Pozycja w innej walucie niż konto: przeliczenie przez złotego (kursy NBP).
  const usd = { fx: { EUR: [['2026-11-09', 4.4]], USD: [['2026-11-09', 4.0]] }, assets: {} };
  const r = lotResult(usd, { asset: 'manual', currency: 'USD', qty: 1, price: 110, date: '2026-11-09', marks: [['2026-11-09', 110]] }, '2026-11-09', 'EUR');
  near(r.value, 100);
});

test('rozliczenie z gotówką: kupno i sprzedaż tak, zmiana wyceny nie', () => {
  const a = { id: 'a', asset: 'VWCE.DE', currency: 'EUR', qty: 10, price: 140, date: '2026-11-09' };
  const b = { id: 'b', asset: 'CDR.PL', currency: 'PLN', qty: 2, price: 200, date: '2026-11-09' };
  // Tylko kurs z XTB (wycena) – bez zmiany gotówki.
  near(holdingsTradeDelta(MARKET, [a, b], [{ ...a, mark: ['2026-11-09', 151.3] }, b], [], '2026-11-09'), 0);
  // Dokupienie 5 szt. i nowa pozycja.
  near(holdingsTradeDelta(MARKET, [a], [{ ...a, qty: 15 }, b], [], '2026-11-09'), 5 * 140 * 4.3 + 2 * 266.9);
  // Sprzedaż (usunięta pozycja).
  near(holdingsTradeDelta(MARKET, [a, b], [a], [{ ...b, until: '2026-11-09' }], '2026-11-09'), -2 * 266.9);
});

test('plan inwestycyjny: podział kwoty, kupno po cenach z dnia, przelew i gotówka konta bez zmian', () => {
  let n = 0;
  const newId = () => `id${++n}`;
  const plan = { id: 'p', name: 'Globalny', items: [{ asset: 'VWCE.DE', name: 'VWCE', currency: 'EUR', pct: 80 }, { asset: 'CDR.PL', name: 'CD Projekt', currency: 'PLN', pct: 20 }], recurring: { amount: 1000, day: 15, fromId: 'bank', auto: true, nextDate: '2026-11-15' }, log: [] };
  assert.deepEqual(validatePlan(plan), []);
  assert.ok(validatePlan({ ...plan, items: [{ ...plan.items[0], pct: 70 }, plan.items[1]] })[0].includes('100%'));
  assert.ok(validatePlan({ ...plan, items: [plan.items[0], plan.items[0]] }).some((e) => /tylko raz/.test(e)));
  assert.deepEqual(planSplit({ items: [{ pct: 33.33 }, { pct: 33.33 }, { pct: 33.34 }] }, 100).map((x) => x.amount), [33.33, 33.33, 33.34]);

  const fin = emptyFinance();
  fin.accounts = [
    { id: 'bank', name: 'mBank', type: 'bank', openingBalance: 10000 },
    { id: 'xtb', name: 'XTB EUR', type: 'inwestycje', currency: 'EUR', openingBalance: 50, plans: [plan] },
  ];
  const r = planDeposit(fin, 'xtb', 'p', { date: '2026-11-15', amount: 1000, prices: { 'VWCE.DE': 160, 'CDR.PL': 266.9 }, fromId: 'bank', market: MARKET, newId, now: 1 });
  assert.equal(r.error, undefined);
  near(r.buys[0].qty, 5); // 800 EUR / 160
  near(r.buys[1].qty, (200 * 4.3) / 266.9, 1e-6); // 200 EUR → PLN po kursie NBP
  const bal = balances(r.fin);
  near(bal.bank, 10000 - 4300);
  near(bal.xtb, 50); // przelew na konto i kupno: gotówka konta bez zmian
  const acct = r.fin.accounts[1];
  assert.equal(acct.lots.length, 2);
  assert.deepEqual(acct.lots[0].mark, ['2026-11-15', 160]);
  assert.equal(acct.plans[0].log.length, 1);
  near(investSummary(MARKET, acct, '2026-11-15').cost, 4300);
  // Brak ceny jednego instrumentu – nic się nie zapisuje.
  assert.match(planDeposit(fin, 'xtb', 'p', { date: '2026-11-15', amount: 1000, prices: { 'VWCE.DE': 160 }, fromId: 'bank', market: MARKET, newId }).error, /Brak ceny/);
  // Z wolnej gotówki na koncie: tylko kupno.
  const own = planDeposit(fin, 'xtb', 'p', { date: '2026-11-15', amount: 40, prices: { 'VWCE.DE': 160, 'CDR.PL': 266.9 }, fromId: 'xtb', market: MARKET, newId });
  near(balances(own.fin).xtb, 10);
  near(balances(own.fin).bank, 10000);
});

test('PPE: cała składka do jednego funduszu (pozostałe 0%), przychód na koncie i zakup z wolnej gotówki', () => {
  let n = 0;
  const newId = () => `id${++n}`;
  const market = { fx: {}, assets: { 'INGTFI:1:E': { currency: 'PLN', quotes: [['2026-11-28', 1261.53]], series: [], source: 'tfi' } } };
  const items = [
    { asset: 'INGTFI:1:E', name: 'ING Akcji', currency: 'PLN', pct: 100 },
    { asset: 'INGTFI:3:E', name: 'ING Obligacji', currency: 'PLN', pct: 0 },
    { asset: 'INGTFI:7:E', name: 'ING Zrównoważony', currency: 'PLN', pct: 0 },
  ];
  const plan = { id: 'ppe', name: 'PPE', items, recurring: null, log: [] };
  // Udział 0% jest dozwolony; nie wolno: same zera, wartości ujemne.
  assert.deepEqual(validatePlan(plan), []);
  assert.ok(validatePlan({ ...plan, items: items.map((i) => ({ ...i, pct: 0 })) }).some((e) => /większy od zera/.test(e)));
  assert.ok(validatePlan({ ...plan, items: [{ ...items[0], pct: 110 }, { ...items[1], pct: -10 }] }).some((e) => /ujemny/.test(e)));
  // Podział: instrumenty z 0% nic nie dostają, reszta groszy idzie do ostatniego z udziałem.
  assert.deepEqual(planSplit(plan, 797.31).map((x) => x.amount), [797.31, 0, 0]);
  assert.deepEqual(planSplit({ items: [{ pct: 33.33 }, { pct: 66.67 }, { pct: 0 }] }, 100).map((x) => x.amount), [33.33, 66.67, 0]);
  // Składka zapisana jako przychód na koncie PPE (wolna gotówka), potem zakup z wolnej gotówki: jeden fundusz,
  // bez ceny pozostałych funduszy, a gotówka wraca do zera.
  const fin = emptyFinance();
  fin.accounts = [{ id: 'ppe', name: 'PPE ING', type: 'inwestycje', openingBalance: 0, plans: [plan] }];
  fin.txs.push({ id: 'inc', type: 'przychod', amount: 797.31, date: '2026-11-28', accountId: 'ppe', categoryId: 'ppe', createdAt: 1, updatedAt: 1 });
  near(balances(fin).ppe, 797.31);
  const r = planDeposit(fin, 'ppe', 'ppe', { date: '2026-11-28', amount: 797.31, prices: { 'INGTFI:1:E': 1261.53 }, fromId: 'ppe', market, newId });
  assert.equal(r.error, undefined);
  assert.equal(r.buys.length, 1);
  near(r.buys[0].qty, 797.31 / 1261.53, 1e-6);
  assert.equal(r.fin.accounts[0].lots.length, 1);
  near(balances(r.fin).ppe, 0);
});

test('ETF strategii z ceną z zamknięcia giełdy: ta sama cena w pozycji i w planie, bez przepisywania kursu z XTB', () => {
  const market = { fx: { EUR: [['2026-11-02', 4.3]] }, assets: { 'EXUS.DE': { currency: 'EUR', est: true, quotes: [], series: [['2026-11-02', 40], ['2026-11-06', 42]] } } };
  const lot = { asset: 'EXUS.DE', qty: 10, price: 39, date: '2026-11-02', mark: ['2026-11-03', 45] };
  near(lotPrice(market, lot, '2026-11-02'), 40);
  near(lotPrice(market, lot, '2026-11-09'), 42); // cena zakupu i dawny kurs z XTB już jej nie przesuwają
  near(lotPrice(market, { ...lot, date: '2026-11-08', price: 43, mark: null }, '2026-11-09'), 42); // sama cena zakupu może być średnią
  near(lotPrice(market, { ...lot, mark: ['2026-11-08', 43.5] }, '2026-11-09'), 43.5);
  near(marketPriceAt(market, { lots: [] }, 'EXUS.DE', '2026-11-09'), 42);
  assert.equal(marketPriceAt(market, { lots: [] }, 'EXUS.DE', '2026-12-09'), null); // miesiąc bez danych
  assert.equal(hasExactQuotes(market, 'EXUS.DE', '2026-11-09'), true);
  assert.equal(hasExactQuotes(market, 'EXUS.DE', '2026-12-09'), false);
  assert.equal(hasExactQuotes({ assets: { X: { currency: 'EUR', quotes: [], series: [['2026-11-06', 42]] } } }, 'X', '2026-11-09'), false);
});

test('PPE: składka spoza aplikacji (pracodawca) i wpłaty cykliczne', () => {
  let n = 0;
  const newId = () => `id${++n}`;
  const market = { fx: {}, assets: { 'INGTFI:1:E': { currency: 'PLN', quotes: [['2026-11-05', 1261.53]], series: [], source: 'tfi' }, 'INGTFI:3:E': { currency: 'PLN', quotes: [['2026-11-05', 437.44]], series: [], source: 'tfi' } } };
  const plan = { id: 'ppe', name: 'PPE', items: [{ asset: 'INGTFI:1:E', name: 'ING Akcji', currency: 'PLN', pct: 60 }, { asset: 'INGTFI:3:E', name: 'ING Obligacji', currency: 'PLN', pct: 40 }], recurring: { amount: 600, day: 10, fromId: PLAN_EXTERNAL, auto: true, nextDate: '2026-11-10' }, log: [] };
  const fin = emptyFinance();
  fin.accounts = [{ id: 'ppe', name: 'PPE ING', type: 'inwestycje', openingBalance: 0, plans: [plan] }];
  const due = duePlanDeposits(fin, '2026-11-12');
  assert.deepEqual(due.map((d) => d.date), ['2026-11-10']);
  const prices = Object.fromEntries(plan.items.map((i) => [i.asset, marketPriceAt(market, fin.accounts[0], i.asset, '2026-11-10')]));
  assert.deepEqual(prices, { 'INGTFI:1:E': 1261.53, 'INGTFI:3:E': 437.44 });
  const r = planDeposit(fin, 'ppe', 'ppe', { date: '2026-11-10', amount: 600, prices, fromId: PLAN_EXTERNAL, market, newId });
  assert.equal(r.fin.txs.length, 0); // składka pracodawcy nie zmienia innych kont
  near(r.buys[0].qty, 360 / 1261.53, 1e-6);
  const next = advancePlan(r.fin, 'ppe', 'ppe');
  assert.equal(next.accounts[0].plans[0].recurring.nextDate, '2026-12-10');
  assert.equal(duePlanDeposits(next, '2026-11-12').length, 0);
  // Dzień 31 w krótszym miesiącu → ostatni dzień miesiąca.
  const p31 = { ...plan, recurring: { ...plan.recurring, day: 31, nextDate: '2027-01-31' } };
  const f31 = { ...fin, accounts: [{ ...fin.accounts[0], plans: [p31] }] };
  assert.equal(advancePlan(f31, 'ppe', 'ppe').accounts[0].plans[0].recurring.nextDate, '2027-02-28');
});
