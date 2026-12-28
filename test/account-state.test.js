// Stan rachunku w portfelu GEM: wolna gotówka + ETF-y = ile naprawdę jest na IKE, ile wpłacono i jaki jest wynik.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accountCash, accountState, accountSummary, holdings, lastDataDate, rangeStats, switchRisk, tradeTotal, validateTx, xtbCheck } from '../src/client/core.js';
import { accountWorth, dailyWealth, emptyFinance, gemCalcTxs, investSeries, netWorth, wealthAt, wealthStructure } from '../src/client/finance-core.js';

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} ≠ ${b}`);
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
  near(s.units, 2.58 * 104 * 4.25);
  near(s.value, 5300 + 2.58 * 104 * 4.25);
  near(s.gain, s.value - 6400);
  near(s.gainPct, s.gain / 6400);
  // Każdy dzień osobno: przed drugim zakupem, w weekend i dziś.
  const at = (d) => s.points.filter((p) => p.date <= d).at(-1);
  near(at('2026-10-16').value, 0.94 * 100 * 4.25);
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
  near(s.points[0].value, 0.94 * 100 * 4.25 - 400);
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

test('„Wycena” wpisana w weekend od razu zmienia wartość konta', () => {
  const txs = [...story(), tx('wycena', '2026-12-26', { ticker: 'EXUS.DE', currency: 'EUR', price: 110 })]; // sobota
  near(accountState(txs, prices, { account: 'IKE', today: '2026-12-26' }).units, 2.58 * 110 * 4.25);
  near(accountState(txs, prices, { account: 'IKE', today: '2026-12-27' }).units, 2.58 * 110 * 4.25);
  near(accountState(txs, prices, { account: 'IKE', today: '2026-12-25' }).units, 2.58 * 104 * 4.25);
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

test('zgrywanie z XTB: drugi raz tego samego dnia poprawia wpisy, a fundusz z kursem z giełdy nie potrzebuje wyceny', () => {
  const first = check();
  const saved = [...gaps(), ...first.txs.map((t, i) => ({ ...t, id: `nowy${i}` }))];
  const again = check({ txs: saved, xtb: { ...XTB, cash: xtbCash - 5, values: { 'EXUS.DE': 1250 } } });
  assert.deepEqual(again.txs.map((t) => [t.type, t.id]), [['gotowka', 'nowy2'], ['wycena', 'nowy3']]);
  near(again.after.units, 1250, 0.005);
  near(again.after.cash, xtbCash - 5);
  const quoted = { ...prices, instruments: { 'EXUS.DE': { ...prices.instruments['EXUS.DE'], quotes: [['2026-12-23', 104]] } } };
  assert.deepEqual(check({ txs: story(), prices: quoted, xtb: { values: { 'EXUS.DE': 1300 } } }), { ...check({ txs: story(), prices: quoted, xtb: {} }) });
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

test('majątek w Finansach: wolna gotówka z IKE nie znika', () => {
  const { fin, gem } = finance();
  const market = withGem(fin, gem);
  const units = 2.58 * 104 * 4.25;
  const w = accountWorth(fin, fin.accounts[1], market, '2026-12-26');
  near(w.total, 5300 + units, 0.01);
  near(w.cashPLN, 5300);
  near(w.investments, units, 0.01);
  near(netWorth(fin, market, '2026-12-26').total, 4000 + 5300 + units, 0.01);
  const at = wealthAt(fin, market, '2026-12-26');
  near(at.cash, 4000 + 5300, 0.01);
  near(at.investments, units, 0.01);
  const parts = Object.fromEntries(wealthStructure(fin, market, '2026-12-26').assets.map((a) => [a.key, a.value]));
  near(parts.broker, 5300);
  near(parts.gem, units, 0.01);
});

test('zakup opłacony wpłatą zapisaną później nie robi z IKE długu w historii majątku', () => {
  const { fin, gem } = finance();
  const market = withGem(fin, [...gem.slice(1), tx('gotowka', '2026-12-26', { amountPLN: 4900 })]);
  const early = accountWorth(fin, fin.accounts[1], market, '2026-10-13');
  near(early.total, 0.94 * 100 * 4.25 - 400, 0.01);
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
  near(day['2026-12-26'].gain, 5300 + 2.58 * 104 * 4.25 - 6400, 0.01);
  // Wykres inwestycji: pieniądze w ETF-ach, bez gotówki czekającej na zakup.
  near(day['2026-12-26'].value, 2.58 * 104 * 4.25, 0.01);
  near(day['2026-12-26'].invested, 6400 - 5300, 0.01);
  const last = investSeries(fin, withGem(fin, gem), { today: '2026-12-26' }).points.at(-1);
  near(last.value, 2.58 * 104 * 4.25, 0.01);
  near(last.invested, 1100, 0.01);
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
