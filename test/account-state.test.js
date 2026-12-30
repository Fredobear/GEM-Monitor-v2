// Stan rachunku w portfelu GEM: wolna gotówka + ETF-y = ile naprawdę jest na IKE, ile wpłacono i jaki jest wynik.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { acceptGaps, accountCash, accountState, accountSummary, cashAt, cashGaps, chartRange, holdings, lastDataDate, rangeStats, realizedGains, saveXtb, sortTx, switchRisk, tradeTotal, validateTx, xtbCheck } from '../src/client/core.js';
import { accountWorth, dailyWealth, emptyFinance, gemCalcTxs, netWorth, wealthAt, wealthStructure } from '../src/client/finance-core.js';

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} ≠ ${b}`);
const NET = 4.25 * 0.995; // wartość jednostki w euro na IKE: kurs 4,25 i 0,5% za przewalutowanie, jak w XTB
let n = 0;
const tx = (type, date, o = {}) => ({ id: `t${++n}`, type, date, account: 'IKE', createdAt: n, updatedAt: n, ...o });
const wplata = (date, amountPLN, o) => tx('wplata', date, { amountPLN, ...o });
const kupno = (date, quantity, price, amountPLN, o) => tx('kupno', date, { ticker: 'EXUS.DE', currency: 'EUR', quantity, price, amountPLN, feePLN: 0, ...o });

const days = (from, to, f) => {
  const out = [];
  for (let d = new Date(`${from}T00:00:00Z`); d.toISOString().slice(0, 10) <= to; d.setUTCDate(d.getUTCDate() + 1)) if (![0, 6].includes(d.getUTCDay())) out.push([d.toISOString().slice(0, 10), f(d.toISOString().slice(0, 10))]);
  return out;
};
const prices = {
  fx: { EUR: days('2026-10-01', '2026-12-23', () => 4.25), USD: days('2026-10-01', '2026-12-23', () => 4) },
  instruments: { 'EXUS.DE': { currency: 'EUR', quotes: [], series: days('2026-10-01', '2026-12-23', (d) => (d < '2026-12-01' ? 100 : 104)) } },
};
// Zmyślona historia: zakupy za 400 zł i 700 zł, wpłaty razem 6400 zł.
const story = () => [
  wplata('2026-10-12', 400),
  kupno('2026-10-12', 0.94, 100, 400),
  wplata('2026-10-19', 1500),
  kupno('2026-10-19', 1.64, 100, 700),
  wplata('2026-11-16', 800),
  wplata('2026-12-14', 2500),
  wplata('2026-12-15', 1200),
];

test('gotówka na rachunku: wpłaty minus zakupy, a razem z ETF-ami – ile jest na IKE', () => {
  const c = accountCash(story(), prices.fx, 'IKE');
  near(c.cash, 5300);
  near(c.paid, 6400);
  assert.deepEqual(c.missing, []);
  assert.deepEqual(c.days.at(-1), ['2026-12-15', 5300, 6400]);
  const s = accountState(story(), prices, { account: 'IKE', today: '2026-12-26' });
  near(s.units, 2.58 * 104 * NET);
  near(s.value, 5300 + 2.58 * 104 * NET);
  near(s.gain, s.value - 6400);
  near(s.gainPct, s.gain / 6400);
  // Każdy dzień osobno: przed drugim zakupem, w weekend i dziś.
  const at = (d) => s.points.filter((p) => p.date <= d).at(-1);
  near(at('2026-10-16').value, 0.94 * 100 * NET);
  near(at('2026-10-16').cash, 0);
  near(at('2026-12-11').paid, 2700);
  near(at('2026-12-14').paid, 5200);
  assert.equal(s.points[0].date, '2026-10-12');
});

test('sama wpłata bez zakupów też jest widoczna, a wpis z przyszłą datą jeszcze nie', () => {
  const s = accountState([wplata('2026-12-14', 2000), wplata('2027-01-05', 500)], prices, { account: 'IKE', today: '2026-12-26' });
  assert.deepEqual([s.value, s.cash, s.units, s.paid, s.gain], [2000, 2000, 0, 2000, 0]);
  assert.equal(s.points.at(-1).date, '2026-12-26');
  const none = accountState([], prices, { account: 'IKE', today: '2026-12-26' });
  assert.deepEqual([none.value, none.points.length], [0, 0]);
});

test('„Wolne środki” to stan z chwili zgrania: późniejsza transakcja z tego dnia zmienia gotówkę, a brakująca sprzed zgrania nie', () => {
  const day = '2026-12-15';
  const at = (h) => ({ createdAt: Date.parse(day) + h * 3600e3, updatedAt: Date.parse(day) + h * 3600e3 });
  const pl = { ticker: 'ABC.PL', currency: 'PLN', feePLN: 0 };
  const check = (amountPLN, h, o) => tx('gotowka', day, { amountPLN, ...at(h), ...o });
  const trade = (type, quantity, price, h) => tx(type, day, { ...pl, quantity, price, ...at(h) });
  const deposit = (amountPLN, h) => wplata(day, amountPLN, at(h));
  // Na rachunku jest 10 jednostek i 2000 zł. Wynik: gotówka, wpłacono, niewyjaśnione różnice i brakujące wpłaty.
  const base = [wplata('2026-12-01', 5000), tx('kupno', '2026-12-01', { ...pl, quantity: 10, price: 300 })];
  const cash = (...txs) => {
    const c = accountCash([...base, ...txs], prices.fx, 'IKE');
    return [c.cash, c.paid, c.gaps.filter((g) => g.open).length + c.missing.length];
  };
  assert.deepEqual(cash(check(2000, 10), trade('sprzedaz', 10, 310, 15)), [5100, 5000, 0]);
  assert.deepEqual(cash(check(2000, 10), trade('kupno', 5, 310, 15)), [450, 5000, 0]);
  assert.deepEqual(cash(check(2000, 10), deposit(500, 15)), [2500, 5500, 0]);
  assert.deepEqual(cash(check(2000, 10), tx('dywidenda', day, { amountPLN: 40, ...at(15) }), tx('wyplata', day, { amountPLN: 100, ...at(16) })), [1940, 4900, 0]);
  // Zakup, którego brakowało przy zgrywaniu, dopisany chwilę później: pieniędzy było mniej już wtedy.
  assert.deepEqual(cash(check(1380, 10), trade('kupno', 2, 310, 11)), [1380, 5000, 0]);
  // Zamiana funduszy: zrobiona po zgraniu, zrobiona przed nim, a zapisana po nim, i jeszcze z wpłatą po południu.
  const swap = () => [trade('sprzedaz', 10, 310, 11), trade('kupno', 9, 340, 12)];
  assert.deepEqual(cash(check(2000, 10), ...swap()), [2040, 5000, 0]);
  assert.deepEqual(cash(check(2040, 10), ...swap()), [2040, 5000, 0]);
  assert.deepEqual(cash(check(2040, 10), ...swap(), deposit(500, 15)), [2540, 5500, 0]);
  // Drugie zgrywanie tego samego dnia poprawia wpis z pierwszego i obejmuje już to, co było między nimi.
  assert.deepEqual(cash(check(1380, 10, { updatedAt: at(16).updatedAt }), trade('kupno', 2, 310, 12)), [1380, 5000, 0]);
  assert.deepEqual(cash(check(2000, 10), trade('kupno', 2, 310, 12), check(1380, 16)), [1380, 5000, 0]);
  assert.deepEqual(cash(check(2000, 10), check(1380, 16), trade('kupno', 2, 310, 17), deposit(500, 18)), [1880, 5500, 0]);
  // Dwa dni z rzędu coś dopisane po zgraniu: różnica z pierwszego dnia nie miesza się z różnicą z drugiego.
  const next = { createdAt: Date.parse('2026-12-16') + 9 * 3600e3, updatedAt: Date.parse('2026-12-16') + 9 * 3600e3 };
  assert.deepEqual(cash(check(2034, 10), tx('dywidenda', day, { amountPLN: 34, ...at(11) }), tx('gotowka', '2026-12-16', { amountPLN: 2098, ...next }), tx('dywidenda', '2026-12-16', { amountPLN: 64, createdAt: next.createdAt + 3600e3 })), [2098, 5000, 0]);
  // Różnica uznana za koszty zostaje kosztem, a sprzedaż po niej dokłada pieniądze.
  assert.deepEqual(cash(check(1990, 10, { accepted: -10, updatedAt: at(13).updatedAt }), trade('sprzedaz', 10, 310, 12)), [5090, 5000, 0]);
  // Kolejny dzień: następne zgrywanie zgadza się co do grosza.
  assert.deepEqual(cash(check(2000, 10), trade('sprzedaz', 10, 310, 15), tx('gotowka', '2026-12-16', { amountPLN: 5100 })), [5100, 5000, 0]);
});

test('historia dnia ze zgraniem: wpisy dodane po „Wolnych środkach” są po nich, a już nimi objęte – przed nimi', () => {
  const day = '2026-12-15';
  const at = (h) => ({ createdAt: Date.parse(day) + h * 3600e3, updatedAt: Date.parse(day) + h * 3600e3 });
  const pl = { ticker: 'ABC.PL', currency: 'PLN', feePLN: 0, price: 310 };
  const txs = [
    wplata('2026-12-01', 5000, { id: 'wpłata' }),
    tx('gotowka', day, { id: 'rano', amountPLN: 4380, ...at(10) }),
    tx('wycena', day, { id: 'cena', ...pl, ...at(10), createdAt: at(10).createdAt + 1 }),
    tx('kupno', day, { id: 'zakup sprzed zgrania', ...pl, quantity: 2, ...at(11) }),
    tx('kupno', day, { id: 'zakup po zgraniu', ...pl, quantity: 1, ...at(12) }),
    tx('gotowka', day, { id: 'po południu', amountPLN: 4070, ...at(15) }),
    tx('sprzedaz', day, { id: 'sprzedaż', ...pl, quantity: 3, ...at(16) }),
    wplata(day, 100, { id: 'nowa wpłata', ...at(17) }),
  ];
  const s = accountState(txs, prices, { account: 'IKE', today: day });
  assert.deepEqual([s.cash, s.paid, s.gaps.length], [5100, 5100, 0]);
  assert.deepEqual(sortTx(txs, s.included).map((t) => t.id), ['wpłata', 'zakup sprzed zgrania', 'cena', 'rano', 'zakup po zgraniu', 'po południu', 'nowa wpłata', 'sprzedaż']);
});

test('podpowiedzi w formularzu: gotówka tuż przed wpisem, także gdy poprawiam wpis sprzed późniejszej transakcji', () => {
  const day = '2026-12-15';
  const at = (h) => ({ createdAt: Date.parse(day) + h * 3600e3, updatedAt: Date.parse(day) + h * 3600e3 });
  const pl = { ticker: 'ABC.PL', currency: 'PLN', feePLN: 0 };
  const base = [wplata('2026-12-01', 5000), tx('kupno', '2026-12-01', { ...pl, quantity: 10, price: 300 })]; // zostaje 2000 zł
  const morning = tx('gotowka', day, { id: 'rano', amountPLN: 2000, ...at(10) });
  const sale = tx('sprzedaz', day, { ...pl, quantity: 10, price: 310, ...at(15) });
  const next = wplata('2026-12-16', 700);
  const show = (txs, t) => {
    const { before, after } = cashAt(txs, prices.fx, { account: 'IKE', date: day, ...t });
    return [before.cash, after.cash, after.gaps.map((g) => g.amount)];
  };
  const txs = [...base, morning, sale, next];
  assert.deepEqual(show(txs, { type: 'gotowka', amountPLN: 5100 }), [5100, 5100, []]); // nowy wpis: stan z teraz
  assert.deepEqual(show(txs, { ...morning, amountPLN: 1990 }), [2000, 1990, [-10]]); // poprawka porannego: jeszcze bez sprzedaży
  assert.deepEqual(show(txs, { ...morning, amountPLN: 5100 }), [5100, 5100, []]); // w porannym wpisie nowa kwota, już po sprzedaży
  assert.deepEqual(show(txs, { ...pl, type: 'kupno', quantity: 10, price: 200 }), [5100, 3100, []]);
  assert.deepEqual(show(txs, { ...pl, type: 'kupno', quantity: null, price: null }), [5100, 5100, []]); // formularz niewypełniony
  // Zakup, który obejmują już „Wolne środki” z tego dnia: przed nim było więcej, a nie tyle, ile po nim.
  const bought = tx('kupno', day, { ...pl, id: 'zakup', quantity: 2, price: 310, ...at(11) });
  assert.deepEqual(show([...base, { ...morning, amountPLN: 1380 }, bought], bought), [2000, 1380, []]);
  assert.deepEqual(show([...base, { ...morning, amountPLN: 1380 }], { ...pl, type: 'kupno', quantity: 2, price: 310 }), [2000, 1380, []]);
});

test('drugie zgrywanie tego samego dnia pamięta różnicę uznaną rano za koszty', () => {
  const morning = Date.parse('2026-12-23T09:00:00Z');
  const txs = [wplata('2026-12-01', 5000), kupno('2026-12-01', 20, 200, undefined, { ticker: 'ABC.PL', currency: 'PLN' }), tx('gotowka', '2026-12-23', { amountPLN: 900, accepted: -100, createdAt: morning, updatedAt: morning })];
  const own = { fx: prices.fx, instruments: { 'ABC.PL': { currency: 'PLN', series: [], quotes: [['2026-12-22', 206]] } } };
  const run = (cash) => xtbCheck({ txs, prices: own, account: 'IKE', today: '2026-12-23', limit: LIMIT, now: morning + 6 * 3600e3, xtb: { cash } }).after.gaps.map((g) => [g.amount, Math.abs(g.open)]);
  assert.deepEqual(run(900), [[-100, 0]]);
  assert.deepEqual(run(700), [[-300, 200]]);
});

test('zakup bez zapisanej wpłaty: brakująca wpłata jest nazwana i nie psuje wyniku', () => {
  const txs = story().slice(1);
  const c = accountCash(txs, prices.fx, 'IKE');
  near(c.cash, 5300);
  near(c.paid, 6400);
  assert.deepEqual(c.missing.map((m) => [m.date, m.amount, m.ticker]), [['2026-10-12', 400, 'EXUS.DE']]);
  // Wpłata zapisana z datą kilka dni po zakupie pokrywa ten brak (data księgowania), późniejsza – to nowe pieniądze.
  const late = accountCash([kupno('2026-10-12', 0.94, 100, 400), wplata('2026-10-14', 410)], prices.fx, 'IKE');
  near(late.cash, 10);
  near(late.paid, 410);
  assert.deepEqual(late.missing, []);
});

test('rachunek w PLN: bez kwoty z XTB doliczam 0,5% przewalutowania, różnica do 1% to nie brak wpłaty', () => {
  const buy = [wplata('2026-10-12', 1000), kupno('2026-10-12', 2, 100, undefined)];
  near(accountCash(buy, prices.fx, 'IKE').cash, 1000 - 850 * 1.005);
  near(accountCash(buy.map((t) => ({ ...t, account: 'ZWYKLE' })), prices.fx, 'ZWYKLE').cash, 1000 - 850);
  const sell = [...buy, tx('sprzedaz', '2026-12-01', { ticker: 'EXUS.DE', currency: 'EUR', quantity: 2, price: 104, feePLN: 1 })];
  near(accountCash(sell, prices.fx, 'IKE').cash, 1000 - 850 * 1.005 + 884 * 0.995 - 1);
  const pln = [wplata('2026-10-12', 1000), kupno('2026-10-12', 3, 300, undefined, { ticker: 'LYPS.PL', currency: 'PLN' })];
  near(accountCash(pln, prices.fx, 'IKE').cash, 100);
  const tight = accountCash([wplata('2026-10-12', 850), kupno('2026-10-12', 2, 100, undefined)], prices.fx, 'IKE');
  assert.deepEqual([tight.cash, tight.paid, tight.missing.length], [0, 850, 0]);
});

test('dywidenda i odsetki zwiększają wynik, a nie wpłaty; stan z XTB ustawia gotówkę', () => {
  const txs = [...story(), tx('dywidenda', '2026-12-15', { amountPLN: 12.5, ticker: 'LYPS.PL' })];
  const c = accountCash(txs, prices.fx, 'IKE');
  near(c.cash, 5312.5);
  near(c.paid, 6400);
  near(c.income, 12.5);
  const fixed = accountCash([...txs, tx('gotowka', '2026-12-15', { amountPLN: 5310 }), wplata('2026-12-16', 100)], prices.fx, 'IKE');
  near(fixed.cash, 5410);
  near(fixed.paid, 6500);
  near(fixed.adjusted, -2.5);
  assert.deepEqual(fixed.checked, { date: '2026-12-15', amount: 5310 });
  assert.deepEqual(validateTx(tx('dywidenda', '2026-12-15', { amountPLN: 3 })), []);
  assert.deepEqual(validateTx(tx('gotowka', '2026-12-15', { amountPLN: 0 })), []); // zero wolnych środków jest poprawne
  assert.equal(validateTx(tx('gotowka', '2026-12-15', {})).length, 1);
  assert.equal(validateTx(tx('dywidenda', '2026-12-15', { amountPLN: 0 })).length, 1);
});

test('stan z XTB rozstrzyga, czy brakująca wpłata była naprawdę: mniej gotówki = zakup opłaciła wpłata zapisana później', () => {
  // Zakup z 12 października bez wpłaty; z wpisów wychodzi 5300 zł, a w XTB jest 4900 zł – czyli tych 400 zł nie było osobno.
  const txs = [...story().slice(1), tx('gotowka', '2026-12-26', { amountPLN: 4900 })];
  const c = accountCash(txs, prices.fx, 'IKE');
  assert.deepEqual([c.cash, c.paid, c.adjusted, c.missing.length], [4900, 6000, 0, 0]);
  // Wcześniejsze dni też się zgadzają: majątek nie spada w dniu sprawdzenia.
  const s = accountState(txs, prices, { account: 'IKE', today: '2026-12-26' });
  const before = s.points.filter((p) => p.date < '2026-12-26').at(-1);
  near(before.value, s.value);
  near(before.paid, 6000);
  near(s.points[0].value, 0.94 * 100 * NET - 400);
  // Grosze różnicy to koszty, a nie wpłata; nadwyżka nie usuwa brakującej wpłaty.
  near(accountCash([...story().slice(1), tx('gotowka', '2026-12-26', { amountPLN: 4897.3 })], prices.fx, 'IKE').adjusted, -2.7);
  const more = accountCash([...story().slice(1), tx('gotowka', '2026-12-26', { amountPLN: 5305 })], prices.fx, 'IKE');
  assert.deepEqual([more.paid, more.adjusted, more.missing.length], [6400, 5, 1]);
});

test('zysk pozycji uwzględnia koszt przewalutowania, tak jak zysk konta', () => {
  const buy = kupno('2026-10-12', 2, 100, undefined); // 850 zł i 0,5% za przewalutowanie
  const txs = [wplata('2026-10-12', 854.25), buy];
  const [h] = holdings(txs, prices, '2026-12-23');
  near(h.cost, 850 * 1.005);
  const s = accountState(txs, prices, { account: 'IKE', today: '2026-12-23' });
  near(h.gain, s.gain, 0.006);
  near(rangeStats(s.timeline.points, '2026-10-12', '2026-12-23').gain, h.gain);
  // Kwota z XTB zawiera już przewalutowanie, a konto zwykłe z subkontem w euro go nie ma.
  near(holdings([kupno('2026-10-12', 2, 100, 860)], prices, '2026-12-23')[0].cost, 860);
  near(holdings([{ ...buy, account: 'ZWYKLE' }], prices, '2026-12-23')[0].cost, 850);
  near(tradeTotal(tx('sprzedaz', '2026-12-01', { ticker: 'EXUS.DE', currency: 'EUR', quantity: 2, price: 104, feePLN: 1 }), prices.fx), 884 * 0.995 - 1);
});

test('wartość funduszu w euro na IKE jest po odjęciu 0,5% przewalutowania, tak jak w XTB', () => {
  const of = (account, o) => accountState([wplata('2026-10-12', 2000, { account }), kupno('2026-10-12', 2, 100, 855, { account, ...o })], prices, { account, today: '2026-12-23' });
  for (const account of ['IKE', 'IKZE', 'OKI']) {
    const s = of(account);
    near(s.units, 2 * 104 * NET);
    near(s.positions[0].value, s.units);
    near(s.gain, 2 * 104 * NET - 855);
    near(s.positions[0].gain, s.gain);
  }
  near(of('ZWYKLE').units, 2 * 104 * 4.25); // na koncie zwykłym euro ze sprzedaży zostaje na subkoncie
  near(of('IKE', { ticker: 'LYPS.PL', currency: 'PLN', price: 300 }).units, 2 * 300); // fundusz w złotych
  const both = accountState([wplata('2026-10-12', 2000), kupno('2026-10-12', 2, 100, 855), wplata('2026-10-12', 2000, { account: 'ZWYKLE' }), kupno('2026-10-12', 1, 100, 425, { account: 'ZWYKLE' })], prices, { today: '2026-12-23' });
  near(both.units, 2 * 104 * NET + 104 * 4.25); // ten sam fundusz na dwóch rachunkach
  near(both.positions.reduce((s, h) => s + h.value, 0), both.units);
});

test('fundusz w złotówkach na IKE: bez opłaty za przewalutowanie, a dzisiejszy zakup nie ma od razu zysku ani straty', () => {
  const own = { fx: prices.fx, instruments: { 'ABC.PL': { currency: 'PLN', series: [], quotes: [['2026-12-01', 200], ['2026-12-22', 210], ['2026-12-23', 212]] } } };
  const buy = (date, quantity, price) => kupno(date, quantity, price, undefined, { ticker: 'ABC.PL', currency: 'PLN' });
  const state = (today, ...txs) => accountState([wplata('2026-12-01', 5000), buy('2026-12-01', 10, 200), ...txs], own, { account: 'IKE', today });
  const s = state('2026-12-23');
  assert.deepEqual([s.cash, s.units, s.value, s.gain], [3000, 2120, 5120, 120]);
  assert.deepEqual([s.positions[0].cost, s.positions[0].gain], [2000, 120]);
  near(s.timeline.points.at(-1).index, 1.06);
  // Zakup w poniedziałek po 215 zł, a ostatni kurs (212 zł) jest ze środy.
  const now = state('2026-12-28', buy('2026-12-28', 10, 215));
  assert.deepEqual([now.cash, now.units, now.gain], [850, 4300, 150]);
  // Sprzedaż też bez opłaty.
  const sold = state('2026-12-28', tx('sprzedaz', '2026-12-28', { ticker: 'ABC.PL', currency: 'PLN', quantity: 10, price: 215, feePLN: 0 }));
  assert.deepEqual([sold.cash, sold.units, sold.gain, sold.closed], [5150, 0, 150, 150]);
});

test('wartość ETF-ów liczy się po rynkowym kursie waluty, a koszt zakupu po średnim kursie NBP', () => {
  const spot = { ...prices, spot: { EUR: [['2026-12-22', 4.3], ['2026-12-23', 4.2]] } };
  const s = accountState([wplata('2026-10-12', 2000), kupno('2026-10-12', 2, 100, undefined)], spot, { account: 'IKE', today: '2026-12-23' });
  const at = (d) => s.points.find((p) => p.date === d).units;
  near(at('2026-12-21'), 2 * 104 * 4.25 * 0.995); // przed pierwszym odczytem
  near(at('2026-12-22'), 2 * 104 * 4.3 * 0.995);
  near(s.units, 2 * 104 * 4.2 * 0.995);
  near(s.positions[0].value, s.units);
  near(s.cash, 2000 - 850 * 1.005);
});

test('„Wycena” wpisana w weekend od razu zmienia wartość konta', () => {
  const txs = [...story(), tx('wycena', '2026-12-26', { ticker: 'EXUS.DE', currency: 'EUR', price: 110 })]; // sobota
  near(accountState(txs, prices, { account: 'IKE', today: '2026-12-26' }).units, 2.58 * 110 * NET);
  near(accountState(txs, prices, { account: 'IKE', today: '2026-12-27' }).units, 2.58 * 110 * NET);
  near(accountState(txs, prices, { account: 'IKE', today: '2026-12-25' }).units, 2.58 * 104 * NET);
});

// ---------- Jeden zysk w całej aplikacji ----------
// Dwa zakupy bez kwoty z XTB: 850 zł i 442 zł po kursie NBP, z przewalutowaniem 854,25 zł i 444,21 zł. Zostaje 701,54 zł.
const estimated = (cash) => [wplata('2026-10-12', 2000), kupno('2026-10-12', 2, 100), kupno('2026-11-16', 1.04, 100), ...(cash === undefined ? [] : [tx('gotowka', '2026-12-15', { amountPLN: cash })])];
const stateOf = (txs, account = 'IKE') => accountState(txs, prices, { account, today: '2026-12-23' });
// Zysk konta składa się z części pokazanych w tabeli „Co jest na koncie”.
const parts = (s) => s.positions.reduce((sum, h) => sum + h.gain, 0) + s.closed + s.income + s.adjusted;

test('zysk konta i zysk funduszu to ta sama liczba: koszt zakupu wynika z gotówki, która naprawdę ubyła', () => {
  for (const cash of [undefined, 701.54, 699, 704.3]) {
    const s = stateOf(estimated(cash));
    const [h] = s.positions;
    near(h.gain, s.gain);
    near(h.cost, 2000 - (cash ?? 701.54));
    assert.deepEqual([s.adjusted, s.gaps, s.closed], [0, [], 0]);
    near(rangeStats(s.timeline.points, '2026-10-12', '2026-12-23').gain, s.gain); // „Zysk na ETF-ach” pod wykresem
  }
  // Pieniędzy było trochę mniej niż szacowany koszt: zakup kosztował najwyżej tyle, ile wpłacono.
  const tight = stateOf([wplata('2026-10-12', 850), kupno('2026-10-12', 2, 100)]);
  near(tight.positions[0].cost, 850);
  near(tight.positions[0].gain, tight.gain);
});

test('różnica większa niż kursy wymiany nie ginie w zysku: jest osobno, z datą', () => {
  const s = stateOf(estimated(672));
  near(s.positions[0].cost, 854.25 + 444.21); // koszt zakupów bez zmian
  assert.deepEqual(s.gaps.map((g) => [g.date, g.amount, g.account]), [['2026-12-15', -29.54, 'IKE']]);
  near(s.adjusted, -29.54);
  near(parts(s), s.gain);
  assert.deepEqual(cashGaps(s), [{ account: 'IKE', type: 'kupno', amount: 29.54, date: '2026-12-15' }]);
  // Kwota z XTB przy zakupie jest dokładna, więc nie ma w czym ukryć nawet małej różnicy.
  const exact = stateOf([...story(), tx('gotowka', '2026-12-16', { amountPLN: 5297.5 })]);
  assert.deepEqual([exact.adjusted, exact.gaps.length, cashGaps(exact)], [-2.5, 1, []]); // 2,50 zł to nie zakup
  near(exact.positions[0].cost, 1100);
});

test('więcej gotówki w XTB niż z wpisów: mała kwota to odsetki, duża – pewnie niezapisana wpłata', () => {
  const extra = (amountPLN) => cashGaps(stateOf([...story(), tx('gotowka', '2026-12-16', { amountPLN })]));
  assert.deepEqual(extra(5312), []);
  assert.deepEqual(extra(5800), [{ account: 'IKE', type: 'wplata', amount: 500, date: '2026-12-16' }]);
  // Kilka sprawdzeń: liczy się suma tego, czego nadal nie wiadomo.
  const twice = [...story(), tx('gotowka', '2026-12-16', { amountPLN: 5270 }), tx('gotowka', '2026-12-18', { amountPLN: 5250 })];
  assert.deepEqual(cashGaps(stateOf(twice)), [{ account: 'IKE', type: 'kupno', amount: 50, date: '2026-12-18' }]);
});

test('różnica uznana za koszty nie wraca, dopóki nie urośnie, a zysk się od tego nie zmienia', () => {
  const txs = [...story(), tx('gotowka', '2026-12-16', { amountPLN: 5270 })];
  const s = stateOf(txs);
  const done = acceptGaps(txs, s.gaps);
  assert.deepEqual(done.map((t) => [t.id, t.amountPLN, t.accepted]), [[txs.at(-1).id, 5270, -30]]);
  assert.ok(!('accepted' in txs.at(-1))); // wpis jest kopią, zapisuje go dopiero strona
  const saved = [...txs.slice(0, -1), ...done];
  assert.deepEqual([cashGaps(stateOf(saved)), stateOf(saved).gain, stateOf(saved).adjusted], [[], s.gain, -30]);
  assert.deepEqual(acceptGaps(saved, stateOf(saved).gaps), []); // nie ma już czego uznawać
  // Poprawka kwoty we wpisie: pytam tylko o to, co doszło. Mniejsza różnica albo odwrotna nie robi z kosztów wpłaty.
  const later = (amountPLN) => cashGaps(stateOf([...saved.slice(0, -1), { ...saved.at(-1), amountPLN }]));
  assert.deepEqual(later(5200), [{ account: 'IKE', type: 'kupno', amount: 70, date: '2026-12-16' }]);
  assert.deepEqual([later(5290), later(5299)], [[], []]);
  assert.deepEqual(later(5420), [{ account: 'IKE', type: 'wplata', amount: 120, date: '2026-12-16' }]);
});

test('części zysku sumują się do zysku konta: sprzedaż, dywidenda, różnica w gotówce i kilka rachunków', () => {
  const txs = [
    ...estimated(),
    tx('sprzedaz', '2026-12-01', { ticker: 'EXUS.DE', currency: 'EUR', quantity: 1.2, price: 104, feePLN: 1 }),
    tx('dywidenda', '2026-12-02', { amountPLN: 12.5, ticker: 'EXUS.DE' }),
    tx('gotowka', '2026-12-15', { amountPLN: 1200 }),
    wplata('2026-10-19', 700, { account: 'IKZE' }),
    kupno('2026-10-19', 1.64, 100, 700, { account: 'IKZE' }),
  ];
  for (const account of ['IKE', 'IKZE', 'ALL']) {
    const s = stateOf(txs, account);
    near(parts(s), s.gain);
    near(s.positions.reduce((sum, h) => sum + h.value, 0), s.units);
  }
  const s = stateOf(txs);
  near(s.closed, 1.2 * 104 * 4.25 * 0.995 - 1 - (1298.46 * 1.2) / 3.04, 0.01);
  near(s.income, 12.5);
  assert.deepEqual(stateOf(txs, 'ALL').positions.map((h) => h.account).sort(), ['IKE', 'IKZE']);
  assert.deepEqual([stateOf([]).positions, stateOf([]).closed, stateOf([]).gaps], [[], 0, []]);
});

test('kilka sprawdzeń gotówki: każde rozlicza tylko zakupy zrobione od poprzedniego', () => {
  const s = stateOf([wplata('2026-10-12', 2000), kupno('2026-10-12', 2, 100), tx('gotowka', '2026-10-13', { amountPLN: 1147.75 }), kupno('2026-11-16', 1.04, 100), tx('gotowka', '2026-12-15', { amountPLN: 703 })]);
  assert.deepEqual([s.adjusted, s.gaps], [0, []]);
  near(s.positions[0].cost, 852.25 + 444.75);
  near(s.positions[0].gain, s.gain);
});

test('zakup opłacony wpłatą zapisaną później: różnica kursowa trafia do kosztu funduszu, a nie do brakującej wpłaty', () => {
  // Zakup za 400 zł, gdy z wpisów było 100 zł; reszta przyszła przelewem zapisanym dwa tygodnie później.
  const txs = (cash) => [wplata('2026-10-12', 100), kupno('2026-10-12', 0.94, 100, 400), wplata('2026-10-26', 1900), kupno('2026-11-16', 2, 100), tx('gotowka', '2026-12-15', { amountPLN: cash })];
  for (const diff of [1.1, -1.1, 0]) {
    const s = stateOf(txs(745.75 + diff));
    assert.deepEqual([s.paid, s.adjusted, s.missing, s.gaps], [2000, 0, [], []]);
    near(s.positions[0].cost, 1254.25 - diff);
    near(s.positions[0].gain, s.gain);
  }
});

test('sama różnica kursowa nie wyjaśnia brakującej wpłaty', () => {
  // Zakup za 400 zł przy 100 zł na rachunku: brakuje wpłaty 300 zł i XTB to potwierdza (gotówka zgadza się co do 1,10 zł).
  const small = stateOf([wplata('2026-10-12', 100), kupno('2026-10-12', 0.94, 100, 400), wplata('2026-10-26', 1900), kupno('2026-11-16', 2, 100), tx('gotowka', '2026-12-15', { amountPLN: 1044.65 })]);
  assert.deepEqual([small.missing.map((m) => m.amount), small.paid, small.adjusted], [[300], 2300, 0]);
  near(small.positions[0].cost, 1255.35);
  // Duży zakup, więc i różnica kursowa może być duża: brakujące 80 zł nadal brakuje.
  const large = stateOf([wplata('2026-10-12', 100), kupno('2026-10-12', 0.42, 100, 180), wplata('2026-10-26', 60000), kupno('2026-11-16', 140, 100), tx('gotowka', '2026-12-15', { amountPLN: 197.5 })]);
  assert.deepEqual([large.missing.map((m) => m.amount), large.paid, large.adjusted], [[80], 60180, 0]);
  near(parts(large), large.gain);
});

test('zakup i sprzedaż tego samego funduszu jednego dnia: sprzedano to, co dopiero kupiono', () => {
  const sell = (date, quantity, amountPLN, o) => tx('sprzedaz', date, { ticker: 'EXUS.DE', currency: 'EUR', quantity, price: 100, amountPLN, feePLN: 0, ...o });
  const part = stateOf([wplata('2026-10-12', 1000), kupno('2026-10-12', 2, 100, 860), sell('2026-10-12', 0.5, 214)]);
  assert.deepEqual([part.positions[0].quantity, part.positions[0].cost, part.closed, part.issues], [1.5, 645, -1, []]);
  near(parts(part), part.gain);
  const all = stateOf([wplata('2026-10-12', 1000), kupno('2026-10-12', 2, 100, 860), sell('2026-10-12', 2, 853)]);
  assert.deepEqual([all.positions, all.closed, all.gain, all.issues], [[], -7, -7, []]);
  // Fundusz był na koncie już wcześniej: najpierw sprzedaż starych jednostek, potem nowy zakup.
  const again = stateOf([wplata('2026-10-12', 1000), kupno('2026-10-12', 2, 100, 860), sell('2026-10-21', 2, 900), kupno('2026-10-21', 1, 100, 430)]);
  assert.deepEqual([again.positions[0].quantity, again.positions[0].cost, again.closed], [1, 430, 40]);
  // Sprzedaż ponad stan nadal jest zgłaszana.
  assert.equal(stateOf([wplata('2026-10-12', 1000), kupno('2026-10-12', 2, 100, 860), sell('2026-10-12', 3, 1290)]).issues.length, 1);
  // Podatek na koncie zwykłym: koszt to cena z tego samego dnia, a nie zero.
  const own = { account: 'ZWYKLE' };
  const tax = realizedGains([kupno('2026-10-12', 10, 100, undefined, own), sell('2026-10-12', 10, undefined, { ...own, price: 104 })], prices.fx);
  near(tax.byYear[2026].income, 10 * 4 * 4.25);
  assert.deepEqual(tax.issues, []);
});

test('okres wykresu: przyciski, daty od–do i informacja, czy to cała historia', () => {
  const points = ['2025-03-10', '2026-01-02', '2026-06-01', '2026-12-23'].map((date) => ({ date }));
  const range = (o) => Object.values(chartRange(points, { from: null, to: null, ...o }));
  assert.deepEqual(range({ range: 'MAX' }), ['2025-03-10', '2026-12-23', true]);
  assert.deepEqual(range({ range: '1M' }), ['2026-11-23', '2026-12-23', false]);
  assert.deepEqual(range({ range: 'YTD' }), ['2026-01-01', '2026-12-23', false]);
  assert.deepEqual(range({ range: '3L' }), ['2025-03-10', '2026-12-23', true]); // historia krótsza niż okres
  assert.deepEqual(range({ range: 'CUSTOM', from: '2026-02-01', to: '2026-03-01' }), ['2026-02-01', '2026-03-01', false]);
  assert.deepEqual(range({ range: 'CUSTOM', from: '2020-01-01', to: '2027-01-01' }), ['2025-03-10', '2026-12-23', true]);
  assert.deepEqual(range({ range: 'CUSTOM' }), ['2025-03-10', '2026-12-23', true]); // brak dat
});

// ---------- Zgraj z XTB ----------
// Prawda w XTB: wpłaty 6400 zł, a do zakupów ze story() doszedł jeszcze jeden: 0,2 jednostki po 104 EUR z 3 grudnia.
const LIMIT = 28260;
const SMALL = 0.2 * 104 * 4.25 * 1.005;
const xtbCash = Math.round((5300 - SMALL) * 100) / 100;
const XTB = { cash: xtbCash, limitLeft: LIMIT - 6400, units: { 'EXUS.DE': 2.78 }, values: { 'EXUS.DE': 1240.58 } };
// W aplikacji: pierwsza wpłata o 100 zł za mała, bez małego zakupu, wolne środki przepisane z XTB 20 grudnia.
const gaps = () => [...story().map((t, i) => (i === 0 ? { ...t, amountPLN: 300 } : t)), tx('gotowka', '2026-12-20', { amountPLN: xtbCash })];
const check = (o) => xtbCheck({ txs: gaps(), prices, account: 'IKE', today: '2026-12-26', limit: LIMIT, xtb: XTB, ...o });
const brief = (list) => list.map((t) => [t.type, t.date, t.quantity ?? t.amountPLN ?? 'cena']);

test('zgrywanie z XTB: znajduje brakującą wpłatę i zakup, a zysk wychodzi taki jak w XTB', () => {
  const r = check();
  assert.ok(r.before.missing.length, 'przed zgraniem aplikacja widzi, że czegoś brakuje');
  assert.deepEqual(r.rows.map((x) => [x.key, x.diff]), [['limit', 100], ['units', 0.2], ['cash', 0], ['value', r.rows[3].diff]]);
  assert.deepEqual(brief(r.txs), [['wplata', '2026-10-12', 100], ['kupno', '2026-12-20', 0.2], ['gotowka', '2026-12-26', xtbCash], ['wycena', '2026-12-26', 'cena']]);
  near(r.after.gain, xtbCash + 1240.58 - 6400, 0.02);
  near(r.after.paid, 6400);
  near(r.after.units, 1240.58, 0.005);
  near(r.rest, 0, 0.02);
  assert.deepEqual(r.after.missing, []);
});

test('zgrywanie z XTB: po dopisaniu brakującego zakupu zysk konta i funduszu jest taki sam', () => {
  // Wolne środki przepisane wcześniej, zakup za ok. 87 zł pominięty: konto ma za niski zysk, a fundusz nie.
  const txs = estimated(615);
  const before = stateOf(txs);
  near(before.positions[0].gain - before.gain, 86.54);
  assert.equal(cashGaps(before)[0].type, 'kupno');
  // Wystarczy sama liczba jednostek.
  const r = xtbCheck({ txs, prices, account: 'IKE', today: '2026-12-23', limit: LIMIT, xtb: { units: { 'EXUS.DE': 3.24 } } });
  assert.deepEqual(brief(r.txs), [['kupno', '2026-12-15', 0.2]]);
  assert.deepEqual([r.after.gaps, r.rest], [[], 0]);
  near(r.after.positions[0].gain, r.after.gain);
  near(r.after.positions[0].quantity, 3.24);
});

test('zgrywanie z XTB: gdy liczba jednostek się zgadza, różnica w gotówce to koszt, a nie brakujący zakup', () => {
  const run = (txs, xtb) => xtbCheck({ txs, prices, account: 'IKE', today: '2026-12-23', limit: LIMIT, xtb });
  const txs = estimated(688);
  const old = txs.at(-1);
  const same = run(txs, { units: { 'EXUS.DE': 3.04 } });
  assert.deepEqual(same.txs.map((t) => [t.id, t.type, t.amountPLN, t.accepted]), [[old.id, 'gotowka', 688, -13.54]]);
  assert.deepEqual([cashGaps(same.after), same.after.gain, same.rest], [[], same.before.gain, -13.54]);
  // Bez liczby jednostek nadal nie wiadomo, skąd różnica.
  const cashOnly = run(txs, { cash: 682 });
  assert.deepEqual(cashOnly.txs.map((t) => [t.type, t.accepted]), [['gotowka', undefined]]);
  assert.equal(cashGaps(cashOnly.after)[0].amount, 19.54);
  const both = run(txs, { cash: 682, units: { 'EXUS.DE': 3.04 } });
  assert.deepEqual(both.txs.map((t) => [t.date, t.amountPLN, t.accepted]), [['2026-12-23', 682, -6], ['2026-12-15', 688, -13.54]]);
  assert.deepEqual(cashGaps(both.after), []);
  // Kilkaset złotych to nie opłata: brakuje zakupu innego funduszu, więc pytanie zostaje. Tak samo, gdy funduszy jeszcze nie ma.
  const other = run(estimated(400), { units: { 'EXUS.DE': 3.04 } });
  assert.deepEqual([other.txs, cashGaps(other.after)[0].amount], [[], 301.54]);
  const first = run([wplata('2026-12-14', 1000)], { cash: 12 });
  assert.deepEqual([first.txs.map((t) => t.accepted), cashGaps(first.after)[0].amount], [[undefined], 988]);
});

test('zgrywanie z XTB: wartość funduszu porównana po doliczeniu brakujących jednostek', () => {
  const [h] = check().before.positions;
  const same = check({ xtb: { ...XTB, values: { 'EXUS.DE': Math.round(2.78 * (h.value / h.quantity) * 100) / 100 } } }).rows.find((x) => x.key === 'value');
  assert.equal(same.fit, 'zgadza'); // w aplikacji brakuje 0,2 jednostki, a cena jest dobra
  assert.ok(same.diff > 80);
  assert.equal(check().rows.find((x) => x.key === 'value').fit, 'inna'); // tu różni się też cena, o 1,5%
});

test('zgrywanie z XTB: data i cena podane przez użytkownika mają pierwszeństwo', () => {
  const r = check({ fill: { deposit: '2026-10-10', buys: { 'EXUS.DE': { date: '2026-12-03', price: 103.5 } } } });
  assert.deepEqual(r.txs.slice(0, 2).map((t) => [t.type, t.date, t.price]), [['wplata', '2026-10-10', undefined], ['kupno', '2026-12-03', 103.5]]);
  near(r.after.paid, 6400);
});

test('zgrywanie z XTB: brakująca wpłata dostaje dzień zakupu, na który zabrakło pieniędzy, a nie dzisiejszy', () => {
  // Nie ma wpłaty 400 zł z 12 października, a kilkadziesiąt groszy różnicy w gotówce to odsetki.
  const r = check({ txs: story().slice(1), xtb: { cash: 5300.36, limitLeft: LIMIT - 6400, units: { 'EXUS.DE': 2.58 } } });
  assert.deepEqual(brief(r.txs), [['wplata', '2026-10-12', 400], ['gotowka', '2026-12-26', 5300.36]]);
  near(r.rest, 0.36);
});

test('zgrywanie z XTB: zakup po ostatnim sprawdzeniu gotówki dostaje dzisiejszą datę', () => {
  // Wolne środki sprawdzone przed zakupem: w XTB jest ich teraz mniej o jego koszt.
  const txs = [...story(), tx('gotowka', '2026-12-20', { amountPLN: 5300 })];
  const r = check({ txs });
  assert.deepEqual(brief(r.txs).slice(0, 2), [['kupno', '2026-12-26', 0.2], ['gotowka', '2026-12-26', xtbCash]]);
  near(r.rest, 0, 0.02);
});

test('zgrywanie z XTB: wszystko się zgadza, puste pola pominięte, mniej niż w aplikacji tylko pokazane', () => {
  const same = check({ txs: story(), xtb: { cash: 5300, limitLeft: LIMIT - 6400, units: { 'EXUS.DE': 2.58 }, values: {} } });
  assert.ok(same.rows.every((x) => x.diff === 0));
  assert.deepEqual(brief(same.txs), [['gotowka', '2026-12-26', 5300]]);
  near(same.after.gain, same.before.gain);
  assert.deepEqual(check({ xtb: {} }).txs, []);
  const less = check({ txs: story(), xtb: { limitLeft: LIMIT - 6000, units: { 'EXUS.DE': 2.5 } } });
  assert.deepEqual(less.rows.map((x) => x.diff), [-400, -0.08]);
  assert.deepEqual(less.txs, []);
});

test('zgrywanie z XTB: drugi raz tego samego dnia poprawia wpisy', () => {
  const first = check();
  const saved = [...gaps(), ...first.txs.map((t, i) => ({ ...t, id: `nowy${i}` }))];
  const again = check({ txs: saved, xtb: { ...XTB, cash: xtbCash - 5, values: { 'EXUS.DE': 1250 } } });
  assert.deepEqual(again.txs.map((t) => [t.type, t.id]), [['gotowka', 'nowy2'], ['wycena', 'nowy3']]);
  near(again.after.units, 1250, 0.005);
  near(again.after.cash, xtbCash - 5);
});

test('zgrywanie z XTB: gdy tego dnia są już dwa takie wpisy, poprawia ostatni, bo to on się liczy', () => {
  const at = Date.parse('2026-12-23T08:00:00Z');
  const entry = (type, minutes, o) => tx(type, '2026-12-23', { createdAt: at + minutes * 60000, updatedAt: at + minutes * 60000, ...o });
  const price = { ticker: 'ABC.PL', currency: 'PLN' };
  const txs = [wplata('2026-12-01', 5000), kupno('2026-12-01', 20, 200, undefined, price), entry('gotowka', 1, { amountPLN: 1000 }), entry('wycena', 2, { ...price, price: 207 }), entry('gotowka', 3, { amountPLN: 998 }), entry('wycena', 4, { ...price, price: 208 })];
  const own = { fx: prices.fx, instruments: { 'ABC.PL': { currency: 'PLN', series: [], quotes: [['2026-12-22', 206]] } } };
  const now = Date.parse('2026-12-23T18:00:00Z');
  const r = xtbCheck({ txs, prices: own, account: 'IKE', today: '2026-12-23', limit: LIMIT, now, xtb: { cash: 996, values: { 'ABC.PL': 4190 } } });
  assert.deepEqual([r.after.cash, r.after.units], [996, 4190]);
  // Zapis w aplikacji: istniejący wpis zostaje na swoim miejscu, zmienia się tylko jego treść.
  const saved = txs.map((t) => ({ ...t, ...r.txs.find((x) => x.id === t.id), createdAt: t.createdAt }));
  assert.equal(r.txs.every((x) => txs.some((t) => t.id === x.id)), true);
  const after = accountState(saved, own, { account: 'IKE', today: '2026-12-23' });
  assert.deepEqual([after.cash, after.units], [996, 4190]);
});

test('zgrywanie z XTB: fundusz w złotówkach z kursem z GPW ma wartość z XTB do następnego kursu', () => {
  const txs = [wplata('2026-12-01', 5000), kupno('2026-12-01', 20, 200, undefined, { ticker: 'ABC.PL', currency: 'PLN' })];
  const run = (value, { quotes = [['2026-12-22', 206], ['2026-12-23', 210]], inst = {}, now = '2026-12-23T18:00:00Z' } = {}) => {
    const own = { fx: prices.fx, instruments: { 'ABC.PL': { currency: 'PLN', series: [], quotes, ...inst } } };
    const r = xtbCheck({ txs, prices: own, account: 'IKE', today: '2026-12-23', limit: LIMIT, now: Date.parse(now), xtb: { values: { 'ABC.PL': value } } });
    return { ...r, own, row: r.rows.find((x) => x.key === 'value') };
  };
  // XTB pokazuje cenę, po której można sprzedać: 209,50 zł, a ostatnia transakcja na GPW była po 210 zł.
  const r = run(4190);
  assert.deepEqual([r.row.app, r.row.diff, r.row.fit], [4200, -10, 'zgadza']);
  assert.deepEqual(r.txs.map((t) => [t.type, t.date, t.price, t.session]), [['wycena', '2026-12-23', 209.5, undefined]]); // bez odejmowania 0,5%
  assert.deepEqual([r.after.units, r.after.gain, r.before.gain], [4190, 190, 200]);
  // Nazajutrz rano wartość zostaje, a pierwszy kurs z nowej sesji ją zastępuje.
  const later = (quotes, today) => accountState([...txs, ...r.txs], { ...r.own, instruments: { 'ABC.PL': { ...r.own.instruments['ABC.PL'], quotes } } }, { account: 'IKE', today }).units;
  assert.equal(later(r.own.instruments['ABC.PL'].quotes, '2026-12-24'), 4190);
  assert.equal(later([...r.own.instruments['ABC.PL'].quotes, ['2026-12-28', 212]], '2026-12-28'), 4240);
  assert.equal(run(4100).row.fit, 'inna');
  assert.equal(run(9200).row.fit, 'pomylka'); // pewnie wartość całego konta
  // Kurs jednej spółki może się przez dzień zmienić o kilkanaście procent, więc to nie musi być pomyłka.
  assert.equal(run(4700, { inst: { library: true } }).row.fit, 'inna');
  // Ostatni kurs sprzed dwóch tygodni też niczego nie przesądza.
  assert.equal(run(4700, { quotes: [['2026-12-08', 210]] }).row.fit, 'inna');
});

test('zapis zgrania z XTB: „Wolne środki” dostają godzinę zgrania, a dawne wpisy zostają na swoim miejscu', () => {
  const pl = { ticker: 'ABC.PL', currency: 'PLN' };
  const stamp = (day, h) => ({ createdAt: Date.parse(day) + h * 3600e3, updatedAt: Date.parse(day) + h * 3600e3 });
  let id = 0;
  const sync = (txs, now, xtb) => {
    const quotes = [['2026-12-22', 206], ['2026-12-23', 210]].slice(0, now < Date.parse('2026-12-23T16:05:00Z') ? 1 : 2); // kurs z 23 grudnia jest po sesji
    const own = { fx: prices.fx, instruments: { 'ABC.PL': { currency: 'PLN', series: [], quotes } } };
    const r = xtbCheck({ txs, prices: own, account: 'IKE', today: '2026-12-23', limit: LIMIT, now, xtb });
    const saved = saveXtb(txs, r.txs, { now: now + 5, newId: () => `nowy${++id}` });
    return { r, ...saved, state: accountState(saved.txs, own, { account: 'IKE', today: '2026-12-23' }) };
  };
  const morning = Date.parse('2026-12-23T09:00:00Z');
  const start = [
    wplata('2026-12-01', 5000),
    kupno('2026-12-01', 20, 200, undefined, pl),
    tx('gotowka', '2026-12-15', { id: 'dawne', amountPLN: 990, ...stamp('2026-12-15', 10) }), // 10 zł mniej, niż wynika z wpisów
    wplata('2026-12-15', 500, stamp('2026-12-15', 15)), // po tamtym zgraniu
  ];
  // Liczba jednostek się zgadza, więc dawne 10 zł to koszty. Tamten wpis dostaje tylko ten dopisek.
  const first = sync(start, morning, { cash: 1490, units: { 'ABC.PL': 20 }, values: { 'ABC.PL': 4180 } });
  assert.deepEqual(first.entries.map((t) => [t.type, t.id, t.date]), [['gotowka', 'nowy1', '2026-12-23'], ['wycena', 'nowy2', '2026-12-23'], ['gotowka', 'dawne', '2026-12-15']]);
  const old = first.txs.find((t) => t.id === 'dawne');
  assert.deepEqual([old.accepted, old.createdAt], [-10, start[2].createdAt]);
  for (const s of [first.r.after, first.state]) assert.deepEqual([s.cash, s.units, s.paid, s.adjusted, s.gaps.map((g) => g.amount)], [1490, 4180, 5500, -10, [-10]]);
  // Po południu zakup i drugie zgranie: poprawia poranne wpisy, a zakup już obejmuje.
  const buy = kupno('2026-12-23', 5, 210, undefined, { ...pl, ...stamp('2026-12-23', 14) });
  const second = sync([...first.txs, buy], Date.parse('2026-12-23T18:00:00Z'), { cash: 440, units: { 'ABC.PL': 25 }, values: { 'ABC.PL': 5240 } });
  assert.deepEqual(second.entries.map((t) => [t.type, t.id]), [['gotowka', 'nowy1'], ['wycena', 'nowy2']]);
  assert.equal(second.txs.length, first.txs.length + 1);
  for (const s of [second.r.after, second.state]) assert.deepEqual([s.cash, s.units, s.paid, s.adjusted, s.gaps.length], [440, 5240, 5500, -10, 1]);
  assert.deepEqual(sortTx(second.txs, second.state.included).slice(-4).map((t) => t.type), ['wplata', 'kupno', 'wycena', 'gotowka']);
  // Kwota przepisana po południu zostaje, nawet gdy nie zgadza się ze sprzedażą zapisaną po porannym zgraniu.
  const sale = tx('sprzedaz', '2026-12-23', { ...pl, quantity: 5, price: 210, ...stamp('2026-12-23', 14) });
  const other = sync([...first.txs, sale], Date.parse('2026-12-23T18:00:00Z'), { cash: 1210 });
  for (const s of [other.r.after, other.state]) assert.deepEqual([s.cash, s.gaps.map((g) => g.amount)], [1210, [-10, -1330]]);
  // Dopisany zakup i wpłata dostają uwagę, skąd są.
  const third = sync(second.txs, Date.parse('2026-12-23T19:00:00Z'), { limitLeft: LIMIT - 6500, cash: 810, units: { 'ABC.PL': 28 } });
  assert.deepEqual(third.entries.map((t) => [t.type, t.amountPLN ?? t.price, t.note]), [['wplata', 1000, 'dopisane przy zgrywaniu z XTB'], ['kupno', 210, 'dopisane przy zgrywaniu z XTB'], ['gotowka', 810, undefined]]);
  assert.deepEqual([third.state.cash, third.state.paid, third.state.adjusted], [810, 6500, -10]);
});

test('zgrywanie z XTB: cena brakującego zakupu w złotówkach wynika z ubytku wolnych środków', () => {
  const pl = { ticker: 'ABC.PL', currency: 'PLN' };
  const txs = [wplata('2026-12-01', 5000), kupno('2026-12-01', 20, 200, undefined, pl)]; // zostaje 1000 zł
  const own = { fx: prices.fx, instruments: { 'ABC.PL': { currency: 'PLN', series: [], quotes: [['2026-12-22', 206], ['2026-12-23', 210]] } } };
  const now = Date.parse('2026-12-23T18:00:00Z');
  const run = (xtb, o = {}) => {
    const r = xtbCheck({ txs, prices: own, account: 'IKE', today: '2026-12-23', limit: LIMIT, now, xtb, ...o });
    return { r, buys: r.txs.filter((t) => t.type === 'kupno').map((t) => [t.quantity, t.price]) };
  };
  const { r, buys } = run({ cash: 180, units: { 'ABC.PL': 24 }, values: { 'ABC.PL': 5040 } });
  assert.deepEqual(buys, [[4, 205]]); // 820 zł za 4 jednostki, a nie kurs 210 zł z dnia zgrania
  assert.deepEqual([r.after.cash, r.after.units, r.after.adjusted, r.after.gaps.length, r.rest], [180, 5040, 0, 0, 0]);
  // Drugie zgranie tego samego dnia: poranne „Wolne środki” już obejmowały zakup.
  const morning = tx('gotowka', '2026-12-23', { amountPLN: 180, createdAt: now - 8 * 3600e3, updatedAt: now - 8 * 3600e3 });
  assert.deepEqual(run({ cash: 180, units: { 'ABC.PL': 24 } }, { txs: [...txs, morning] }).buys, [[4, 205]]);
  assert.deepEqual(run({ units: { 'ABC.PL': 24 } }, { txs: [...txs, morning] }).buys, [[4, 205]]); // bez ponownego wpisywania kwoty
  // Bez wolnych środków, przy cenie z historii operacji albo gdy ubyło za dużo jak na ten zakup – jak dotąd.
  assert.deepEqual(run({ units: { 'ABC.PL': 24 } }).buys, [[4, 210]]);
  assert.deepEqual(run({ cash: 180, units: { 'ABC.PL': 24 } }, { fill: { buys: { 'ABC.PL': { price: 204.9 } } } }).buys, [[4, 204.9]]);
  assert.deepEqual(run({ cash: 0, units: { 'ABC.PL': 24 } }).buys, [[4, 210]]);
});

test('zgrywanie z XTB: wartości, która nie pasuje do liczby jednostek, nie zapisuję bez sprawdzenia', () => {
  const txs = [wplata('2026-12-01', 5000), kupno('2026-12-01', 20, 200, undefined, { ticker: 'ABC.PL', currency: 'PLN' })]; // zostaje 1000 zł
  const run = (xtb, inst = {}) => {
    const own = { fx: prices.fx, instruments: { 'ABC.PL': { currency: 'PLN', series: [], quotes: [['2026-12-22', 206], ['2026-12-23', 210]], ...inst } } };
    const { value, units, cash } = xtb;
    const r = xtbCheck({ txs, prices: own, account: 'IKE', today: '2026-12-23', limit: LIMIT, now: Date.parse('2026-12-23T18:00:00Z'), xtb: { cash, units: { 'ABC.PL': units }, values: { 'ABC.PL': value } } });
    return [r.rows.find((x) => x.key === 'value').ask, r.txs.map((t) => t.type), r.after.units];
  };
  // W XTB są już 24 jednostki po 210 zł, a w aplikacji 20. Bez liczby jednostek wyszłaby cena 252 zł.
  assert.deepEqual(run({ value: 5040 }), ['jednostki', [], 4200]);
  assert.deepEqual(run({ value: 5040, cash: 180 }), ['jednostki', ['gotowka'], 4200]);
  assert.deepEqual(run({ value: 5040, cash: 180, units: 24 }), [undefined, ['kupno', 'gotowka', 'wycena'], 5040]);
  assert.deepEqual(run({ value: 4100 }), [undefined, ['wycena'], 4100]); // różnica 2% nie wymaga pytania
  // Wartość całego konta: 4200 zł w funduszu i 1000 zł wolnych środków.
  assert.deepEqual(run({ value: 5200, units: 20 }), ['konto', [], 4200]);
  assert.deepEqual(run({ value: 5195 }), ['konto', [], 4200]);
  assert.deepEqual(run({ value: 5194, cash: 995 }), ['konto', ['gotowka'], 4200]);
  assert.deepEqual(run({ value: 4700, units: 20 }), [undefined, ['wycena'], 4700]); // jednostki się zgadzają, więc to nowa cena
  // Akcje potrafią się zmienić w jeden dzień o więcej niż 5%, ale liczba jednostek i tak musi się zgadzać.
  assert.deepEqual(run({ value: 5040 }, { library: true }), ['jednostki', [], 4200]);
  assert.deepEqual(run({ value: 5200, units: 20 }, { library: true }), [undefined, ['wycena'], 5200]);
  // Bez bieżącego kursu dawna cena niczego nie przesądza.
  assert.deepEqual(run({ value: 5040 }, { quotes: [['2026-12-01', 200]] }), [undefined, ['wycena'], 5040]);
  // Dwa fundusze (4200 zł i 500 zł) i 500 zł wolnych środków: wartość konta to 5200 zł.
  const two = [...txs, kupno('2026-12-01', 5, 100, undefined, { ticker: 'XYZ.PL', currency: 'PLN' })];
  const quotes = (price) => ({ currency: 'PLN', series: [], quotes: [['2026-12-23', price]] });
  const own = { fx: prices.fx, instruments: { 'ABC.PL': quotes(210), 'XYZ.PL': quotes(100) } };
  const check = xtbCheck({ txs: two, prices: own, account: 'IKE', today: '2026-12-23', limit: LIMIT, now: Date.parse('2026-12-23T18:00:00Z'), xtb: { units: { 'ABC.PL': 20 }, values: { 'ABC.PL': 5200 } } });
  assert.deepEqual([check.rows.at(-1).ask, check.txs], ['konto', []]);
});

test('zgrywanie z XTB: wartość funduszu wychodzi potem co do grosza, a przepisana po sesji poprawia też następne dni', () => {
  const run = (now, live, value = 1140) => {
    const inst = { currency: 'EUR', est: true, quotes: [], live, series: days('2026-10-01', '2026-12-23', (d) => (d < '2026-12-01' ? 100 : 104)) };
    const own = { ...prices, spot: { EUR: [['2026-12-23', 4.2]] }, instruments: { 'EXUS.DE': inst } };
    return xtbCheck({ txs: story(), prices: own, account: 'IKE', today: '2026-12-23', limit: LIMIT, now: Date.parse(now), xtb: { values: { 'EXUS.DE': value } } });
  };
  const evening = run('2026-12-23T18:00:00Z', { date: '2026-12-23', at: '2026-12-23T16:35:00.000Z', final: true });
  near(evening.before.units, 2.58 * 104 * 4.2 * 0.995);
  near(evening.after.units, 1140, 0.005);
  const row = (r) => r.rows.find((x) => x.key === 'value');
  assert.equal(row(evening).fit, 'inna'); // 1140 zł zamiast ok. 1121 zł: 1,7%, więcej niż dokładność ceny
  const [entry] = evening.txs;
  near(entry.price, 1140 / 2.58 / 4.2 / 0.995, 1e-6);
  assert.deepEqual([entry.type, entry.date, entry.session], ['wycena', '2026-12-23', '2026-12-23']);
  const live = { date: '2026-12-23', at: '2026-12-23T16:35:00.000Z', final: true };
  assert.equal(row(run('2026-12-23T18:00:00Z', live, 1123)).fit, 'zgadza'); // różnica 0,2%
  assert.equal(row(run('2026-12-23T18:00:00Z', live, 2240)).fit, 'pomylka'); // pewnie wartość całego konta
  // Cena instrumentu bez notowań jest po prostu stara, a przy braku ceny nie ma z czym porównać: to nie pomyłka.
  const old = (inst) => row(xtbCheck({ txs: story(), prices: { ...prices, instruments: inst }, account: 'IKE', today: '2026-12-23', limit: LIMIT, xtb: { values: { 'EXUS.DE': 2240 } } }));
  assert.equal(old(prices.instruments).fit, 'inna');
  const noRate = { ...prices.instruments['EXUS.DE'], est: true, series: [] };
  assert.notEqual(old({ 'EXUS.DE': noRate })?.fit, 'zgadza');
  // W trakcie sesji kurs zaraz się zmieni, więc liczy się tylko do następnego odczytu.
  const midday = run('2026-12-23T11:00:00Z', { date: '2026-12-23', at: '2026-12-22T21:00:00.000Z', final: false });
  near(midday.after.units, 1140, 0.005);
  assert.ok('session' in midday.txs[0] && !midday.txs[0].session); // poprawiany wpis traci dzień z poprzedniego zgrywania
});

test('dwa sprawdzenia gotówki po kolei wyjaśniają ten sam zakup bez wpłaty: ich kwoty się sumują', () => {
  // Zakup za 400 zł bez wpłaty; pierwsze sprawdzenie tłumaczy 200 zł, a drugie pozostałe 200 zł.
  const txs = [...story().slice(1), tx('gotowka', '2026-12-15', { amountPLN: 5100 }), wplata('2026-12-16', 100), tx('gotowka', '2026-12-26', { amountPLN: 5000 })];
  const c = accountCash(txs, prices.fx, 'IKE');
  assert.deepEqual([c.cash, c.paid, c.adjusted, c.missing.length, c.late], [5000, 6100, 0, 0, 400]);
  assert.deepEqual(c.days[0], ['2026-10-12', -400, 0]);
});

test('wypłata i kilka rachunków razem', () => {
  const txs = [...story(), tx('wyplata', '2026-12-15', { amountPLN: 300 }), wplata('2026-12-15', 200, { account: 'IKZE' })];
  const ike = accountState(txs, prices, { account: 'IKE', today: '2026-12-26' });
  near(ike.cash, 5000);
  near(ike.paid, 6100);
  const all = accountState(txs, prices, { account: 'ALL', today: '2026-12-26' });
  near(all.cash, 5200);
  near(all.paid, 6300);
  assert.deepEqual(all.accounts, ['IKE', 'IKZE']);
});

test('data ostatnich danych uwzględnia kursy z sesji', () => {
  assert.equal(lastDataDate({ fx: { USD: [['2026-12-23', 4]] }, instruments: { 'LYPS.PL': { series: [['2026-12-23', 1]], quotes: [['2026-12-28', 314]] } } }), '2026-12-28');
});

// ---------- Finanse ----------
const finance = () => {
  const fin = emptyFinance();
  fin.accounts = [
    { id: 'bank', name: 'Bank', type: 'bank', openingBalance: 10000 },
    { id: 'ike', name: 'Konto IKE', type: 'inwestycje', openingBalance: 0, gemAccount: 'IKE', gemValuation: true, gemLinkedAt: '2026-10-19' },
  ];
  const gem = story();
  fin.txs = gem.filter((t) => t.type === 'wplata' && t.date >= '2026-10-19').map((g, i) => {
    g.finTxId = `f${i}`;
    return { id: `f${i}`, type: 'przelew', amount: g.amountPLN, date: g.date, accountId: 'bank', toAccountId: 'ike', gemTxId: g.id };
  });
  return { fin, gem };
};
const withGem = (fin, gem, today = '2026-12-26') => ({ fx: prices.fx, assets: prices.instruments, gemValues: { IKE: accountSummary(accountState(gemCalcTxs(fin, gem), prices, { account: 'IKE', today }), { daily: true }) } });

test('majątek w Finansach: całe IKE jest w inwestycjach – ETF-y i wolne środki', () => {
  const { fin, gem } = finance();
  const market = withGem(fin, gem);
  const units = 2.58 * 104 * NET;
  const w = accountWorth(fin, fin.accounts[1], market, '2026-12-26');
  near(w.total, 5300 + units, 0.01);
  near(w.cashPLN, 5300);
  near(w.investments, units, 0.01);
  near(netWorth(fin, market, '2026-12-26').total, 4000 + 5300 + units, 0.01);
  const at = wealthAt(fin, market, '2026-12-26');
  near(at.cash, 4000, 0.01); // tylko konto w banku
  near(at.investments, 5300 + units, 0.01);
  near(at.idle, 5300, 0.01); // tyle z inwestycji to wolne środki
  near(at.worth, 4000 + 5300 + units, 0.01);
  near(netWorth(fin, market, '2026-12-26').investments, at.investments, 0.01);
  const parts = Object.fromEntries(wealthStructure(fin, market, '2026-12-26').assets.map((a) => [a.key, a.value]));
  near(parts.broker, 5300);
  near(parts.gem, units, 0.01);
});

test('zakup opłacony wpłatą zapisaną później nie robi z IKE długu w historii majątku', () => {
  const { fin, gem } = finance();
  const market = withGem(fin, [...gem.slice(1), tx('gotowka', '2026-12-26', { amountPLN: 4900 })]);
  const early = accountWorth(fin, fin.accounts[1], market, '2026-10-13');
  near(early.total, 0.94 * 100 * NET - 400, 0.01);
  assert.equal(early.cashPLN, 0);
  assert.equal(wealthAt(fin, market, '2026-10-13').debt, 0);
  near(accountWorth(fin, fin.accounts[1], market, '2026-12-26').cashPLN, 4900);
});

test('majątek dzień po dniu: przelew na IKE nie zmienia majątku w żadnym dniu', () => {
  const { fin, gem } = finance();
  const list = dailyWealth(fin, withGem(fin, gem), { today: '2026-12-26' });
  const day = Object.fromEntries(list.map((d) => [d.date, d]));
  near(day['2026-12-13'].worth, day['2026-12-14'].worth, 0.01); // przelew 2500 zł
  near(day['2026-12-14'].worth, day['2026-12-15'].worth, 0.01); // przelew 1200 zł
  near(day['2026-12-26'].gain, 5300 + 2.58 * 104 * NET - 6400, 0.01);
  // Wykres inwestycji: całe IKE i wpłacone na nie pieniądze. Przelew podnosi obie linie, więc nie zmienia zysku.
  near(day['2026-12-26'].value, 5300 + 2.58 * 104 * NET, 0.01);
  near(day['2026-12-26'].invested, 6400, 0.01);
  near(day['2026-12-14'].value - day['2026-12-13'].value, 2500, 0.01);
  near(day['2026-12-14'].invested - day['2026-12-13'].invested, 2500, 0.01);
});

test('przelew, którego nie ma w portfelu GEM, i odsetki zapisane w Finansach też liczą się do stanu IKE', () => {
  const { fin, gem } = finance();
  fin.txs.push({ id: 'x1', type: 'przelew', amount: 700, date: '2026-12-16', accountId: 'bank', toAccountId: 'ike' });
  fin.txs.push({ id: 'x2', type: 'przychod', amount: 3.21, date: '2026-12-16', accountId: 'ike', merchant: 'Odsetki' });
  fin.txs.push({ id: 'x3', type: 'przelew', amount: 50, date: '2026-10-01', accountId: 'bank', toAccountId: 'ike' }); // sprzed powiązania
  const calc = gemCalcTxs(fin, gem);
  assert.deepEqual(calc.filter((t) => t.loose).map((t) => [t.type, t.amountPLN, t.finTxId]), [['wplata', 700, 'x1'], ['dywidenda', 3.21, 'x2']]);
  const s = accountState(calc, prices, { account: 'IKE', today: '2026-12-26' });
  near(s.cash, 5300 + 703.21);
  near(s.paid, 7100);
  // Wpłata usunięta w portfelu GEM, a przelew nadal jest w Finansach: pieniądze są na koncie.
  const cut = gem.map((g) => (g.date === '2026-12-15' ? { ...g, deleted: true } : g));
  near(accountState(gemCalcTxs(fin, cut), prices, { account: 'IKE', today: '2026-12-26' }).cash, 5300 + 703.21);
});

test('zakup tuż przed decyzją: ostrzeżenie tylko, gdy podgląd wskazuje inny rynek i zostało najwyżej 10 dni', () => {
  assert.equal(switchRisk('EXUS', 'US', '2026-12-26', '2026-12-31'), 5);
  assert.equal(switchRisk('EXUS', 'US', '2026-12-31', '2026-12-31'), 0);
  assert.equal(switchRisk('EXUS', 'EXUS', '2026-12-26', '2026-12-31'), null);
  assert.equal(switchRisk('EXUS', 'US', '2026-12-10', '2026-12-31'), null);
  assert.equal(switchRisk('EXUS', 'US', '2027-01-02', '2026-12-31'), null);
  assert.equal(switchRisk('EXUS', null, '2026-12-26', '2026-12-31'), null);
  assert.equal(switchRisk(null, 'US', '2026-12-26', null), null);
});
