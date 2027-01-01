// Zakrywanie kwot: po włączeniu aplikacji majątek, salda, przychody, inwestycje i długi są zakryte, a wydatki widać.
// Sprawdzane na gotowych ekranach. Ten sam dziennik z kwotami dziesięć razy większymi musi wyglądać identycznie:
// jeśli choć jedna zakryta kwota przecieka na ekran (tekst, podpowiedź, skala wykresu, długość paska), ekrany się różnią.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PLAN_EXTERNAL, emptyFinance, planDeposit } from '../src/client/finance-core.js';
import { COVER_AFTER, COVER_KEY, DOTS, SHOWN_KEY, coverRead } from '../src/client/cover.js';
import { DATA, NOW, financePage, gemPage, openPage, storage } from './strona.js';

const FINANCE = financePage();
const GEM = gemPage();
const MINUTE = 60 * 1000;
const at = NOW.getTime();

// ---------- Zmyślone dane ----------
// k – ile razy większe są kwoty, które mają być zakryte. Wydatki i raty kredytu się nie zmieniają.
function journal(k, { expenses = false, loan = false, repairs = false } = {}) {
  let fin = emptyFinance();
  const cat = (kind, i = 0) => fin.categories.filter((c) => c.kind === kind)[i].id;
  let n = 0;
  const newId = () => `n${++n}`;
  const tx = (type, amount, date, accountId, extra = {}) => fin.txs.push({ id: extra.id ?? `t${++n}`, type, amount, date, accountId, source: 'reczne', createdAt: at + n, updatedAt: at + n, ...extra });
  const open = { openingDate: '1970-01-01' };
  const lot = (id, asset, currency, qty, price, date, extra = {}) => ({ id, asset, currency, qty: qty * k, price, date, ...extra });
  fin.accounts = [
    { ...open, id: 'bank', name: 'Konto osobiste', type: 'bank', openingBalance: 14000 * k },
    { ...open, id: 'osz', name: 'Oszczędności', type: 'oszczednosci', openingBalance: 26000 * k },
    { ...open, id: 'usd', name: 'Konto w dolarach', type: 'bank', currency: 'USD', openingBalance: 700 * k },
    { ...open, id: 'karta', name: 'Karta', type: 'karta', openingBalance: -900 * k, limit: 8000 * k, cardRate: 18, minPayPct: 5, dueDay: 27 },
    { ...open, id: 'ike', name: 'Rachunek IKE', type: 'inwestycje', openingBalance: 0, gemAccount: 'IKE', gemValuation: true, gemLinkedAt: '2026-10-01' },
    { ...open, id: 'eur', name: 'XTB euro', type: 'inwestycje', currency: 'EUR', openingBalance: 640 * k, lots: [lot('e1', 'EXUS.DE', 'EUR', 40, 35, '2026-09-04'), lot('e2', 'EXUS.DE', 'EUR', 25, 37, '2026-11-04')], plans: [{ id: 'p1', name: 'Globalny', items: [{ asset: 'EXUS.DE', name: 'ex USA', currency: 'EUR', pct: 100 }], recurring: { amount: 200 * k, day: 22, fromId: 'bank', auto: false, nextDate: '2026-12-22' }, log: [{ id: 'w1', date: '2026-11-04', amount: 925 * k, fromId: 'bank', buys: [{ asset: 'EXUS.DE', qty: 25 * k }] }] }] },
    { ...open, id: 'ppe', name: 'PPE', type: 'inwestycje', openingBalance: 320 * k, lots: [lot('f1', 'INGTFI:77:E', 'PLN', 6, 1020, '2026-03-10', { name: 'Fundusz testowy' })], plans: [{ id: 'p2', name: 'Składki', items: [{ asset: 'INGTFI:77:E', name: 'Fundusz testowy', currency: 'PLN', pct: 100 }, { asset: 'INGTFI:78:E', name: 'ING Obligacji', currency: 'PLN', pct: 0 }], recurring: null, log: [] }] },
    { ...open, id: 'maj', name: 'Pozostałe', type: 'inwestycje', openingBalance: 150 * k, lots: [
      lot('g1', 'CDR.PL', 'PLN', 12, 215, '2026-02-04', { name: 'CD Projekt' }),
      lot('g2', 'ZLOTO', 'PLN', 31.1, 470, '2026-01-10', { gold: { product: 'moneta-1oz', pieces: k } }),
      lot('g3', 'KRYPTO:bitcoin', 'PLN', 0.02, 300000, '2026-05-01', { name: 'Bitcoin' }),
      lot('g4', 'OBLIGACJE:EDO1135', 'PLN', 40, 100, '2025-11-12', { name: 'EDO1135', bond: { type: 'EDO', rate1: 5.6, margin: 2 } }),
      lot('g5', 'manual', 'PLN', 1, 210000, '2025-05-01', { name: 'Kawalerka', mark: { price: 230000, date: '2026-11-01' } }),
      lot('g6', 'CDR.PL', 'PLN', 5, 240, '2026-02-04', { name: 'CD Projekt', until: '2026-10-20', exit: 251 }),
    ] },
    { ...open, id: 'poz', name: 'Pożyczka dla brata', type: 'pozyczka', openingBalance: 1200 * k, dueDate: '2026-12-26' },
    { ...open, id: 'poza', name: 'Konto dziecka', type: 'bank', openingBalance: 3100 * k, excludeFromTotal: true },
    ...(loan ? [{ ...open, id: 'kredyt', name: 'Kredyt', type: 'kredyt', openingBalance: -174000 * k, loan: { kind: 'hipoteczny', principal: 180000 * k, start: '2025-01-10', firstDue: '2025-02-15', months: 240, installments: 'rowne', rateType: 'zmienne', refName: 'WIBOR 3M', margin: 1.8, rates: [['2025-01-10', 7.5]], insurance: 40 * k, payFromId: 'bank', autoPost: false } }] : []),
  ];
  for (const m of ['2026-08', '2026-09', '2026-10', '2026-11', '2026-12']) {
    tx('przychod', 9000 * k, `${m}-10`, 'bank', { merchant: 'Wynagrodzenie', categoryId: cat('przychod') });
    tx('przychod', 260 * k, `${m}-18`, 'bank', { merchant: 'Zwrot od znajomych', categoryId: cat('przychod', 1) });
    tx('przelew', 1500 * k, `${m}-12`, 'bank', { toAccountId: 'osz' });
    if (expenses)
      for (const [d, amount, merchant, i] of [['02', 212.4, 'Sklep', 0], ['07', 340.15, 'Paliwo', 1], ['14', 1712.35, 'Czynsz', 2], ['19', 88.9, 'Apteka', 3]]) if (`${m}-${d}` <= '2026-12-23') tx('wydatek', amount, `${m}-${d}`, i === 1 ? 'karta' : 'bank', { merchant, categoryId: cat('wydatek', i), ...(i === 1 ? { card: 'Karta' } : {}) });
  }
  tx('przelew', 5000 * k, '2026-10-05', 'bank', { id: 'x1', toAccountId: 'ike', merchant: 'Wpłata na IKE', gemTxId: 'a1' });
  tx('przelew', 700 * k, '2026-12-03', 'bank', { toAccountId: 'ike', merchant: 'Wpłata tylko w Finansach' });
  tx('przelew', 4250 * k, '2026-09-03', 'bank', { toAccountId: 'eur', toAmount: 1000 * k });
  tx('przelew', 400 * k, '2026-12-05', 'bank', { toAccountId: 'karta', repayment: true, merchant: 'Spłata karty' });
  tx('przelew', 300 * k, '2026-12-15', 'poz', { toAccountId: 'bank', merchant: 'Zwrot części pożyczki' });
  tx('przychod', 360 * k, '2026-11-20', 'usd', { accountAmount: 100 * k, merchant: 'Zlecenie', categoryId: cat('przychod', 1) });
  tx('korekta', -620 * k, '2026-10-25', 'bank', { merchant: 'Korekta salda' });
  tx('korekta', 45 * k, '2026-12-20', 'usd', { accountAmount: 12.5 * k, merchant: 'Korekta salda' });
  tx('korekta', 30 * k, '2026-12-21', 'maj', {});
  tx('przychod', 480 * k, '2026-12-22', null, { merchant: 'Wpływ bez kategorii', source: 'widzet' });
  fin.recurring = [
    { id: 'r1', title: 'Wypłata', type: 'przychod', amount: 9000 * k, accountId: 'bank', freq: 'miesiac', nextDate: '2027-01-10', auto: true, categoryId: cat('przychod') },
    { id: 'r2', title: 'Na oszczędności', type: 'przelew', amount: 1500 * k, accountId: 'bank', toAccountId: 'osz', freq: 'miesiac', nextDate: '2027-01-12', auto: true },
    { id: 'r3', title: 'Premia', type: 'przychod', amount: 800 * k, accountId: 'bank', freq: 'miesiac', nextDate: '2026-12-21', auto: false, categoryId: cat('przychod') },
    ...(expenses ? [{ id: 'r4', title: 'Telefon', type: 'wydatek', amount: 49.99, accountId: 'bank', freq: 'miesiac', nextDate: '2027-01-05', auto: true, categoryId: cat('wydatek', 2) }] : []),
  ];
  fin.goals = [
    { id: 'c1', name: 'Samochód', icon: '🚗', amount: 60000 * k, date: '2028-06-30', inflate: true, accountId: 'osz' },
    { id: 'c2', name: 'Wakacje', icon: '🏖️', amount: 9000 * k, date: '2027-07-01', inflate: false, saved: 2500 * k },
  ];
  fin.docs = [{ id: 'd1', name: 'pasek.pdf', type: 'application/pdf', size: 20480, kind: 'pasek', date: '2026-12-10', txId: fin.txs.find((t) => t.type === 'przychod').id, addedAt: at }];
  if (expenses) fin.categories.filter((c) => c.kind === 'wydatek')[0].budget = 650.5;
  if (repairs) {
    // Przelew zapisany osobno i wpłata do planu „z banku”, składka PPE zapisana dwa razy oraz ta sama wpłata dwa razy.
    const pay = (accountId, planId, date, amount, prices, fromId) => (fin = planDeposit(fin, accountId, planId, { date, amount: amount * k, prices, fromId, market: { fx: DATA.GEM_CENY.fx, assets: {} }, newId, now: at }).fin);
    tx('przelew', 850 * k, '2026-12-18', 'bank', { toAccountId: 'eur', toAmount: 200 * k });
    pay('eur', 'p1', '2026-12-18', 200, { 'EXUS.DE': 40 }, 'bank');
    tx('przychod', 600 * k, '2026-11-30', 'ppe', {});
    pay('ppe', 'p2', '2026-12-03', 600, { 'INGTFI:77:E': 1150 }, PLAN_EXTERNAL);
    pay('ppe', 'p2', '2026-12-10', 1150, { 'INGTFI:77:E': 1150 }, PLAN_EXTERNAL);
    pay('ppe', 'p2', '2026-12-10', 1150, { 'INGTFI:77:E': 1150 }, PLAN_EXTERNAL);
  }
  fin.updatedAt = at;
  return fin;
}

function portfolio(k) {
  let n = 0;
  const t = (type, date, account, extra) => ({ id: `a${++n}`, type, date, account, createdAt: at + n, updatedAt: at + n, ...extra });
  return [
    t('wplata', '2026-10-05', 'IKE', { amountPLN: 5000 * k, finTxId: 'x1' }),
    t('kupno', '2026-10-06', 'IKE', { ticker: 'EXUS.DE', currency: 'EUR', quantity: 24 * k, price: 38 }),
    t('dywidenda', '2026-11-16', 'IKE', { amountPLN: 12.5 * k }),
    t('wplata', '2026-11-20', 'IKE', { amountPLN: 900 * k, note: 'dopisane w zakładce GEM' }),
    t('gotowka', '2026-12-10', 'IKE', { amountPLN: 1100 * k }),
    t('wplata', '2026-11-02', 'IKZE', { amountPLN: 3000 * k }),
    t('kupno', '2026-11-03', 'IKZE', { ticker: 'LYPS.PL', currency: 'PLN', quantity: 9 * k, price: 290, feePLN: 0 }),
    t('kupno', '2026-02-03', 'ZWYKLE', { ticker: 'EXUS.DE', currency: 'EUR', quantity: 30 * k, price: 33, amountPLN: 4300 * k }),
    t('sprzedaz', '2026-09-03', 'ZWYKLE', { ticker: 'EXUS.DE', currency: 'EUR', quantity: 18 * k, price: 37 }),
    t('kupno', '2026-11-05', 'ZWYKLE', { ticker: 'LYPS.PL', currency: 'PLN', quantity: 10 * k, price: 330 }),
    t('sprzedaz', '2026-12-04', 'OKI', { ticker: 'LYPS.PL', currency: 'PLN', quantity: 2 * k, price: 300 }),
    t('wycena', '2026-12-05', 'IKE', { ticker: 'EXUS.DE', currency: 'EUR', price: 39.5 }),
  ];
}

// ---------- Ekrany ----------
const FIN_VIEWS = {
  'Przegląd: miesiąc': "Object.assign(ui, { kind: 'wydatek', period: 'miesiac', openCat: null }); setView('przeglad')",
  'Przegląd: przychody': "Object.assign(ui, { kind: 'przychod', period: 'miesiac', openCat: fin.categories.find((c) => c.kind === 'przychod').id }); setView('przeglad')",
  'Przegląd: rok': "Object.assign(ui, { kind: 'wydatek', period: 'rok', openCat: null }); setView('przeglad')",
  'Przegląd: okres': "Object.assign(ui, { kind: 'przychod', period: 'okres', from: '2026-08-01', to: '2026-12-24' }); setView('przeglad')",
  'Do przypisania': "ui.view = 'przeglad'; ui.inbox = true; render()",
  'Operacje: lista': "Object.assign(ui, { txMode: 'lista', account: '' }); setView('operacje')",
  'Operacje: historia konta': "Object.assign(ui, { txMode: 'lista', account: 'bank' }); setView('operacje')",
  'Operacje: kalendarz': "Object.assign(ui, { txMode: 'kalendarz', account: '', calMonth: '2026-12', calDay: '2026-12-10' }); setView('operacje')",
  'Operacje: kalendarz, dzień korekty': "Object.assign(ui, { txMode: 'kalendarz', calMonth: '2026-12', calDay: '2026-12-20' }); setView('operacje')",
  'Majątek': "Object.assign(ui, { worthRange: 12, worthMode: 'netto', dayRange: 0, dayMode: 'majatek', fcYears: 10 }); setView('majatek')",
  'Majątek: struktura i inwestycje': "Object.assign(ui, { worthRange: 0, worthMode: 'struktura', dayRange: 31, dayMode: 'inwestycje', fcYears: 1 }); setView('majatek')",
  'Majątek: prognoza na 30 lat': "Object.assign(ui, { fcYears: 30 }); setView('majatek')",
  'Konta': "setView('konta')",
  'Stałe': "setView('stale')",
  'Więcej: kategorie': "ui.setTab = 'kategorie'; setView('ustawienia')",
  'Więcej: dokumenty': "ui.setTab = 'dokumenty'; setView('ustawienia')",
  'Więcej: kopia': "ui.setTab = 'kopia'; setView('ustawienia')",
};
const GEM_VIEWS = {
  'Sygnał': "showTab('sygnal')",
  'Portfel: razem': "state.ui.account = 'ALL'; showTab('portfel')",
  'Portfel: IKE': "state.ui.account = 'IKE'; showTab('portfel')",
  'Portfel: IKZE': "state.ui.account = 'IKZE'; showTab('portfel')",
  'Portfel: konto zwykłe': "state.ui.account = 'ZWYKLE'; showTab('portfel')",
  'Portfel: stopa zwrotu': "Object.assign(state.ui, { account: 'IKE', mode: 'pct', range: 'MAX' }); showTab('portfel')",
  'Portfel: krótszy okres': "Object.assign(state.ui, { account: 'IKE', mode: 'pln', range: '1M' }); showTab('portfel')",
  'Podatki': "showTab('podatki')",
};

// Wszystko, co skrypt zapisał na stronie: treść, teksty i opisy dla czytników ekranu.
const written = (p) => [...p.all].map(([key, el]) => [key, el.innerHTML, key.startsWith('#') && key.endsWith('-data') ? '' : el.textContent, el['@aria-label'] ?? '', el['@title'] ?? '', el.placeholder ?? ''].filter((x, i) => i === 0 || x).join('\n')).filter((x) => x.includes('\n')).join('\n');
// Nie widać: wartości pól z kwotami (zastępują je kropki, a wartość jest potrzebna do zapisu) i danych przycisków.
const amountField = (tag) => (tag.includes('inputmode="decimal"') || tag.includes(' data-amount')) && !tag.includes(' data-open');
const visible = (html) => html
  .replace(/<input\b[^>]*>/g, (tag) => (amountField(tag) ? tag.replace(/ value="[^"]*"/, '') : tag))
  .replace(/ data-missing="[^"]*"/g, '');
const text = (html) => html.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]*>/g, '\n').replace(/\n\s*/g, '\n');

const tick = () => new Promise((r) => setImmediate(r));
const finance = async (k, { options = {}, local = {}, ...rest } = {}) => {
  const p = openPage(FINANCE, { local: storage({ 'gem.fin.v1': JSON.stringify(journal(k, options)), 'gem.v1.transactions': JSON.stringify(portfolio(k)), ...local }), ...rest });
  // Fundusze, złoto, kryptowaluty i notowania wczytują się osobno.
  for (let i = 0; i < 10; i++) await tick();
  p.k = k;
  return p;
};
const OFF = { [COVER_KEY]: 'off' };
const gem = (k, { local = {}, ...rest } = {}) => openPage(GEM, { local: storage({ 'gem.v1.transactions': JSON.stringify(portfolio(k)), ...local }), ...rest });
const screens = (p, views, read = (q) => visible(written(q))) => Object.fromEntries(Object.entries(views).filter(([, code]) => code).map(([name, code]) => [name, (p.run(code), read(p))]));

// Pierwsza różnica dwóch ekranów, z otoczeniem – żeby było wiadomo, która kwota przecieka. Współrzędne na wykresach
// (tylko one mają kropkę dziesiętną) mogą różnić się o jeden na ostatnim miejscu, czyli o ułamek piksela: opłaty
// i wpłaty są zaokrąglane do grosza, więc kwoty nie są dokładnie dziesięć razy większe.
const nearly = (p, q) => Math.abs(p - q) < 1.5 * 10 ** (p.indexOf('.') + 1 - p.length);
function same(a, b, name) {
  const [x, y] = [a, b].map((s) => s.split(/(\d+\.\d+)/));
  let i = 0;
  while (i < x.length && (x[i] === y[i] || (i % 2 && nearly(x[i], y[i])))) i++;
  if (i === x.length && x.length === y.length) return;
  const around = (parts) => parts.slice(Math.max(0, i - 6), i + 4).join('').slice(0, 300);
  assert.fail(`${name}: ekran zależy od zakrytej kwoty\n  …${around(x)}\n  …${around(y)}`);
}


// ---------- Stan: zakryte po włączeniu, odkryte na chwilę, wyłączone na stałe ----------
test('stan po włączeniu: kwoty zakryte, chyba że przed chwilą były odkryte albo opcja jest wyłączona', () => {
  const read = (local, session) => coverRead(storage(local), storage(session), at);
  assert.deepEqual(read({}, {}), { on: true, shown: false });
  assert.deepEqual(read({}, { [SHOWN_KEY]: String(at - COVER_AFTER + 1) }), { on: true, shown: true });
  assert.deepEqual(read({}, { [SHOWN_KEY]: String(at - COVER_AFTER) }), { on: true, shown: false });
  assert.deepEqual(read({}, { [SHOWN_KEY]: String(at + 1) }), { on: true, shown: false }, 'zegar telefonu cofnięty');
  assert.deepEqual(read({}, { [SHOWN_KEY]: 'x' }), { on: true, shown: false });
  assert.equal(read(OFF, {}).on, false);
  // Bez pamięci przeglądarki (np. tryb prywatny) kwoty zostają zakryte.
  const broken = { getItem: () => { throw new Error('SecurityError'); } };
  assert.deepEqual(coverRead(broken, broken, at), { on: true, shown: false });
  assert.deepEqual(coverRead(null, null, at), { on: true, shown: false });
});

test('Finanse po włączeniu: żaden ekran nie zdradza majątku, sald, przychodów, inwestycji ani celów', async () => {
  const [one, ten] = await Promise.all([finance(1), finance(10)]);
  const [a, b] = [screens(one, FIN_VIEWS), screens(ten, FIN_VIEWS)];
  for (const name of Object.keys(FIN_VIEWS)) {
    assert.ok(a[name].length > 1000, name);
    same(a[name], b[name], name);
  }
});

test('Finanse po włączeniu: kredyt i ostrzeżenia o wpłatach do planów też nie pokazują kwot', async () => {
  // Rata kredytu to stały wydatek, więc widać ją na liście stałych pozycji. Dług, saldo i reszta są zakryte.
  const pick = (...names) => Object.fromEntries(names.map((n) => [n, FIN_VIEWS[n]]));
  for (const [options, views] of [
    [{ loan: true }, pick('Majątek', 'Majątek: struktura i inwestycje', 'Konta')],
    [{ repairs: true }, pick('Przegląd: miesiąc', 'Operacje: lista', 'Konta')],
  ]) {
    const [one, ten] = await Promise.all([finance(1, { options }), finance(10, { options })]);
    const [a, b] = [screens(one, views), screens(ten, views)];
    for (const name of Object.keys(views)) same(a[name], b[name], `${JSON.stringify(options)} ${name}`);
  }
  const repairs = (await finance(1, { options: { repairs: true }, local: OFF }));
  repairs.run(FIN_VIEWS['Przegląd: miesiąc']);
  assert.match(written(repairs), /data-plan-fix/, 'przykład naprawdę wywołuje ostrzeżenia');
});

test('mój portfel GEM po włączeniu: nie widać stanu rachunków, zysku, wpłat ani liczby jednostek', () => {
  const [a, b] = [screens(gem(1), GEM_VIEWS), screens(gem(10), GEM_VIEWS)];
  for (const name of Object.keys(GEM_VIEWS)) same(a[name], b[name], name);
});

// ---------- Wydatki widać, a reszty nie da się z nich policzyć ----------
test('wydatki widać także przy zakrytych kwotach, a przychodów i majątku nie', async () => {
  const p = await finance(1, { options: { expenses: true } });
  const seen = (name) => (p.run(FIN_VIEWS[name]), text(p.$('#fin-root').innerHTML));
  const month = seen('Przegląd: miesiąc');
  assert.match(month, /2353,80 zł/, 'suma wydatków miesiąca');
  assert.match(month, new RegExp(`Majątek netto\\s[^0-9]*${DOTS} zł`));
  assert.match(seen('Operacje: lista'), /1712,35 zł/);
  assert.match(seen('Operacje: kalendarz'), /1712/);
  assert.match(seen('Stałe'), /49,99 zł/);
  p.run(FIN_VIEWS['Więcej: kategorie']);
  assert.match(p.$('#fin-root').innerHTML, /<input [^>]*name="budget"[^>]* data-open="1" value="650,50?"/, 'budżet kategorii');
  for (const name of Object.keys(FIN_VIEWS)) {
    const t = seen(name);
    assert.doesNotMatch(t, /9000,00 zł|9260,00 zł|1500,00 zł|14[\s\u00a0]000/, name);
    // Z tych zdań i widocznych wydatków dałoby się policzyć przychody albo oszczędności.
    assert.doesNotMatch(t, /\d+% przychodów|większe niż przychody|(?<!do )\d+(,\d)? mies(\.|ięcy|iące)? wydatków/, name);
  }
});

test('teksty na ekranach poza procentami nie zależą od zakrytych kwot także wtedy, gdy są wydatki', async () => {
  const options = { expenses: true };
  const [one, ten] = await Promise.all([finance(1, { options }), finance(10, { options })]);
  const read = (p) => text(visible(p.$('#fin-root').innerHTML)).replace(/[−+]?\d+(,\d+)?%/g, '%');
  const [a, b] = [screens(one, FIN_VIEWS, read), screens(ten, FIN_VIEWS, read)];
  for (const name of Object.keys(FIN_VIEWS)) same(a[name], b[name], name);
});

// Kwoty, które nie zależą od majątku i przychodów (wydatki, budżety, limity ustawowe, ceny z rynku), poznaję po tym, że
// po zmianie wszystkich zakrywanych kwot są takie same.
test('zakrywanie nie zabiera za dużo: wydatki, budżety, limity i ceny widać na każdym ekranie', async () => {
  const amounts = (html) => new Set(text(html).match(/[−+]?\d[\d\s\u00a0]*(?:,\d+)?[\s\u00a0](?:zł|EUR|USD)(?!\w)/g));
  const check = (pages, views, root) => {
    const [covered, one, more] = pages.map((p) => screens(p, views, (q) => amounts(q.$(root).innerHTML)));
    let count = 0;
    for (const name of Object.keys(one)) {
      const open = [...one[name]].filter((x) => more[name].has(x) && !/^[−+]?0(,00)?[\s\u00a0]/.test(x));
      count += open.length;
      assert.deepEqual(open.filter((x) => !covered[name].has(x)), [], `${name}: zakryte bez potrzeby`);
    }
    return count;
  };
  const options = { expenses: true };
  assert.ok(check(await Promise.all([finance(1, { options }), finance(1, { options, local: OFF }), finance(11, { options, local: OFF })]), FIN_VIEWS, '#fin-root') > 60);
  assert.ok(check([gem(1), gem(1, { local: OFF }), gem(11, { local: OFF })], { ...GEM_VIEWS, 'Podatki': undefined, 'Sygnał': undefined }, '#portfel-root') > 5);
});

// ---------- Oko ----------
test('dotknięcie oka odkrywa wszystkie kwoty, a następne zakrywa je z powrotem', async () => {
  const options = { expenses: true };
  const [p, off] = await Promise.all([finance(1, { options }), finance(1, { options, local: OFF })]);
  const { 'Więcej: kopia': _, ...views } = FIN_VIEWS; // na tym ekranie jest sam wyłącznik
  const html = p.document.documentElement.classList;
  const before = screens(p, views);
  assert.ok(html.contains('covered') && html.contains('cover-on'));
  p.click('[data-cover]');
  assert.ok(!html.contains('covered') && html.contains('cover-on'));
  assert.deepEqual(screens(p, views), screens(off, views));
  p.click('[data-cover]');
  assert.ok(html.contains('covered'));
  assert.deepEqual(screens(p, views), before);

  const g = gem(1);
  const root = () => (g.run(GEM_VIEWS['Portfel: IKE']), g.$('#portfel-root').innerHTML);
  const covered = root();
  g.click('[data-cover]');
  const shown = root();
  const open = gem(1, { local: OFF });
  open.run(GEM_VIEWS['Portfel: IKE']);
  assert.equal(shown, open.$('#portfel-root').innerHTML);
  assert.match(text(shown), /5000,00 zł/);
  g.click('[data-cover]');
  assert.equal(root(), covered);
});

test('dotknięcie oka od razu przerysowuje ekran, na którym jest użytkownik', async () => {
  const p = await finance(1);
  p.run("setView('konta')");
  assert.doesNotMatch(p.$('#fin-root').innerHTML, /14[\s\u00a0]000/);
  p.click('[data-cover]');
  assert.match(p.$('#fin-root').innerHTML, /data-acc-edit|Konto osobiste/);
  assert.match(text(p.$('#fin-root').innerHTML), /\d,\d\d zł/);
  const g = gem(1);
  g.run("showTab('podatki')");
  const taxes = g.$('#plan-root').innerHTML + g.$('#broker-root').innerHTML;
  g.click('[data-cover]');
  assert.notEqual(g.$('#plan-root').innerHTML + g.$('#broker-root').innerHTML, taxes);
});

// ---------- Druga strona, wyjście i powrót ----------
test('przejście między GEM a Finansami zachowuje odkryte kwoty, a nowe włączenie aplikacji je zakrywa', async () => {
  const session = storage();
  const p = await finance(1, { session });
  p.click('[data-cover]');
  p.leave();
  const g = gem(1, { session, now: at + 2000 });
  assert.equal(g.run('covered()'), false);
  // Druga strona zakrywa: po powrocie pierwsza też jest zakryta.
  g.click('[data-cover]');
  g.leave();
  p.back(3000);
  assert.equal(p.run('covered()'), true);
  assert.equal((await finance(1, { session: storage() })).run('covered()'), true);
});

test('powrót do aplikacji: po chwili kwoty zostają odkryte, a po minucie są zakryte', async () => {
  const p = await finance(1);
  p.run("setView('konta')");
  const covered = p.$('#fin-root').innerHTML;
  const html = p.document.documentElement.classList;
  p.leave();
  assert.ok(!html.contains('away'), 'zakrytego ekranu nie trzeba chować');
  p.back(1000);
  p.click('[data-cover]');
  const shown = p.$('#fin-root').innerHTML;
  assert.notEqual(shown, covered);
  // W podglądzie otwartych aplikacji (i przez chwilę po powrocie) odkrytych kwot nie widać.
  p.leave();
  assert.ok(html.contains('away'));
  p.back(COVER_AFTER - 1);
  assert.ok(!html.contains('away'));
  assert.equal(p.$('#fin-root').innerHTML, shown);
  p.leave();
  p.back(COVER_AFTER);
  assert.ok(!html.contains('away') && html.contains('covered'));
  assert.equal(p.$('#fin-root').innerHTML, covered);
});

test('gdy przeglądarka nie powie o powrocie, ekran wraca przy pierwszym dotknięciu', async () => {
  const p = await finance(1);
  p.click('[data-cover]');
  p.leave();
  p.fire(p.document.listeners, 'pointerdown', { target: p.document.body });
  assert.ok(!p.document.documentElement.classList.contains('away'));
  assert.equal(p.run('covered()'), false);
});

// ---------- Wyłącznik ----------
test('wyłącznik w Finansach (Więcej → Kopia i opcje) wyłącza całą opcję, a włączenie od razu zakrywa', async () => {
  const p = await finance(1);
  p.run(FIN_VIEWS['Więcej: kopia']);
  assert.match(p.$('#fin-root').innerHTML, /<button data-set-tab="kopia" class="on">Kopia i opcje<\/button>/);
  assert.match(p.$('#fin-root').innerHTML, /<input type="checkbox" id="cover-on" checked>/);
  assert.match(p.$('#fin-root').innerHTML, /\(25 operacji, 10 kont, 1 dokument, ok\./);
  const change = (checked) => p.fire(p.document.listeners, 'change', { target: { id: 'cover-on', checked } });
  const html = p.document.documentElement.classList;
  change(false);
  assert.equal(p.local.getItem(COVER_KEY), 'off');
  assert.ok(!html.contains('covered') && !html.contains('cover-on'), 'znika też ikona oka');
  p.leave();
  assert.ok(!html.contains('away'));
  p.back(24 * 60 * MINUTE);
  assert.equal(p.run('covered()'), false);
  // Ta sama pamięć: GEM i następne włączenie też pokazują kwoty.
  assert.equal(openPage(GEM, { local: p.local }).run('covered()'), false);
  change(true);
  assert.equal(p.local.getItem(COVER_KEY), null);
  assert.ok(html.contains('covered') && html.contains('cover-on'));
});

test('wyłącznik w ustawieniach GEM działa po „Zapisz”', () => {
  const g = gem(1);
  g.run('openSettings()');
  const form = g.$('#settings-dialog form');
  assert.equal(form.elements.cover.checked, true);
  form.elements.cover.checked = false;
  assert.equal(g.run('covered()'), true);
  g.fire(form.listeners, 'submit');
  assert.equal(g.local.getItem(COVER_KEY), 'off');
  assert.equal(g.run('covered()'), false);
  assert.equal(gem(1, { local: OFF }).run('covered()'), false);
  g.run('openSettings()');
  assert.equal(form.elements.cover.checked, false);
});

test('zapisanie innych ustawień w GEM nie zakrywa kwot, które są odkryte', () => {
  const g = gem(1);
  g.click('[data-cover]');
  assert.equal(g.run('covered()'), false);
  g.run('openSettings()');
  g.fire(g.$('#settings-dialog form').listeners, 'submit');
  assert.equal(g.run('covered()'), false);
  assert.equal(g.run('coverOn()'), true);
});

test('zablokowana pamięć przeglądarki nie zatrzymuje strony: oko działa, a kwoty zaczynają zakryte', async () => {
  const blocked = { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); }, removeItem: () => { throw new Error('SecurityError'); } };
  const p = openPage(FINANCE, { local: blocked, session: blocked });
  assert.equal(p.run('covered()'), true);
  p.click('[data-cover]');
  assert.equal(p.run('covered()'), false);
  p.leave();
  p.back(1000);
  assert.ok(!p.document.documentElement.classList.contains('away'));
});

// ---------- Okna ----------
// Rodzaj operacji w oknie wybiera pole radio, którego zastępczy DOM nie zna – ustawiamy go wprost.
const FIN_DIALOGS = {
  'Przychód': "kind('fin-dialog', 'przychod'); openTx(fin.txs.find((t) => t.type === 'przychod'))",
  'Przelew walutowy': "kind('fin-dialog', 'przelew'); openTx(fin.txs.find((t) => t.toAmount))",
  'Korekta salda w dolarach': "kind('fin-dialog', 'wydatek'); openTx(fin.txs.find((t) => t.type === 'korekta' && t.accountId === 'usd'))",
  'Konto': "kind('acc-dialog', 'bank'); openAccount('bank')",
  'Karta': "kind('acc-dialog', 'karta'); openAccount('karta')",
  'Konto IKE': "kind('acc-dialog', 'inwestycje'); openAccount('ike')",
  'Kredyt': "kind('acc-dialog', 'kredyt'); openAccount('kredyt')",
  'Nowe konto': "kind('acc-dialog', 'pozyczka'); openAccount()",
  'Stała pozycja': "kind('rec-dialog', 'przychod'); openRecurring('r1')",
  'Spłata karty': "openRepay('karta')",
  'Aktywa': "openLots('maj')",
  'Aktywa: fundusz': "openLots('ppe')",
  'Aktywa: euro': "openLots('eur')",
  'Zgraj z XTB': "openBroker('eur')",
  // Liczby przepisane z XTB: dokupione jednostki i więcej gotówki.
  'Zgraj z XTB: po wpisaniu': (k) => `openBroker('eur'); for (const [name, x] of [['value:EXUS.DE', 2925], ['gain:EXUS.DE', 210], ['cash0', 700]]) Object.assign($('#broker-dialog form').elements[name], { value: String(x * ${k}) }); updateBroker()`,
  'Plan': "openPlan('eur', 'p1')",
  'Wpłata do planu': "openPlanPay('eur', 'p1')",
  'Szczegóły kredytu': "openLoan('kredyt')",
  'Cel': "openGoal('c2')",
  'Usunięcie celu': "openGoal('c1'); fireClick('#gd-delete')",
  'Usunięcie operacji': "deleteTxFlow(fin.txs.find((t) => t.type === 'przychod').id)",
  'Usunięcie wpłaty do planu': "deletePlanEntryFlow('eur|p1|w1')",
  'Zakup za wpłatę': "offerPlanBuy(fin.txs.find((t) => t.toAmount))",
};
const openDialog = async (p, code) => {
  p.run('for (const d of $$("dialog[open]")) d.close()');
  p.ctx ??= p.run(`globalThis.kind = (id, type) => ($(\`#\${id} form\`).elements.type.value = type);
    globalThis.fireClick = (sel) => { for (const fn of $(sel).listeners.click) fn({ target: $(sel) }); }; 1`);
  p.run(typeof code === 'function' ? code(p.k) : code);
  await tick();
  const dlg = p.run('$("dialog[open]")');
  assert.ok(dlg, `okno się nie otworzyło: ${code}`);
  return dlg;
};
// Teksty okna: wszystko, co skrypt wpisał poza główną treścią strony.
const inDialogs = (p) => visible([...p.all].filter(([key, el]) => (el.innerHTML || el.textContent || el['@aria-label']) && !/^#(fin-root|toast|(portfel|plan|broker|instrumenty)-root|gem-data)/.test(key)).sort(([x], [y]) => (x < y ? -1 : 1)).map(([key, el]) => `${key}\n${el.innerHTML}\n${el.textContent}\n${el['@aria-label'] ?? ''}`).join('\n'));

test('okna przy zakrytych kwotach: teksty, listy kont i wyliczenia bez kwot, a pola mają prawdziwe wartości', async () => {
  const options = { loan: true };
  for (const [name, code] of Object.entries(FIN_DIALOGS)) {
    const [one, ten] = await Promise.all([finance(1, { options }), finance(10, { options })]);
    await openDialog(one, code);
    await openDialog(ten, code);
    same(inDialogs(one), inDialogs(ten), name);
  }
  const p = await finance(1, { options });
  await openDialog(p, FIN_DIALOGS['Karta']);
  assert.match(p.$('#acc-dialog form').elements.debt.value, /^\d+(,\d\d?)?$/, 'zapis okna musi mieć prawdziwą kwotę');
  assert.equal(p.$('#acc-dialog form').elements.limit.value, '8000');
});

test('oko w otwartym oknie: treść jak po otwarciu okna z widocznymi kwotami, a po drugim dotknięciu jak na początku', async () => {
  const options = { loan: true };
  for (const [name, code] of Object.entries(FIN_DIALOGS)) {
    const [p, off] = await Promise.all([finance(1, { options }), finance(1, { options, local: OFF })]);
    await openDialog(p, code);
    await openDialog(off, code);
    const covered = inDialogs(p);
    assert.notEqual(covered, inDialogs(off), `${name}: w oknie są kwoty do zakrycia`);
    p.click('[data-cover]');
    assert.equal(inDialogs(p), inDialogs(off), `${name}: odkrycie`);
    p.click('[data-cover]');
    assert.equal(inDialogs(p), covered, `${name}: zakrycie`);
  }
});

test('wydatek w oknie widać: kwota, przeliczenie waluty i podsumowanie przy usuwaniu', async () => {
  const p = await finance(1, { options: { expenses: true } });
  await openDialog(p, "kind('fin-dialog', 'wydatek'); openTx({ ...fin.txs.find((t) => t.type === 'wydatek'), accountId: 'usd' })");
  assert.match(p.$('#fd-fx').textContent, /^≈ \d/);
  assert.equal(p.$('#fin-dialog form').elements.amount.dataset.open, '1');
  await openDialog(p, "kind('fin-dialog', 'przychod'); openTx(fin.txs.find((t) => t.type === 'przychod'))");
  assert.equal(p.$('#fin-dialog form').elements.amount.dataset.open, undefined);
  await openDialog(p, "deleteTxFlow(fin.txs.find((t) => t.type === 'wydatek').id)");
  assert.match(p.$('#cf-body').innerHTML, /212,40 zł/);
});

test('notatka przy odsetkach z obligacji podaje kwoty, więc jej pole też jest zakryte', async () => {
  const p = await finance(1, { options: { expenses: true } });
  const note = () => p.$('#fin-dialog form').elements.note;
  p.run("fin.txs.push({ id: 'odsetki', type: 'przychod', amount: 81, date: '2026-11-13', accountId: 'maj', merchant: 'Odsetki: EDO1135', source: 'obligacje', note: 'Brutto 100,00 zł, podatek 19% 19,00 zł' })");
  await openDialog(p, "openTx(fin.txs.find((t) => t.id === 'odsetki'))");
  assert.deepEqual([note().value, note().dataset.amount], ['Brutto 100,00 zł, podatek 19% 19,00 zł', '1']);
  await openDialog(p, "openTx(fin.txs.find((t) => t.type === 'wydatek'))");
  assert.equal(note().dataset.amount, undefined, 'zwykła notatka jest czytelna');
});

test('powiadomienie widoczne w chwili zakrywania nie zostawia kwoty na ekranie', async () => {
  for (const p of [await finance(1), gem(1)]) {
    p.click('[data-cover]');
    p.run("toast('Dodano przychód: 5000,00 zł.')");
    assert.equal(p.$('#toast').hidden, false);
    p.click('[data-cover]');
    assert.equal(p.$('#toast').hidden, true);
  }
  // Powiadomienie z „Cofnij” zostaje, żeby dało się cofnąć zmianę, ale już bez kwoty.
  const p = await finance(1);
  p.click('[data-cover]');
  p.run("showUndo('Zapisano nadpłatę 700,00 zł.', JSON.stringify(fin))");
  p.click('[data-cover]');
  assert.equal(p.$('#toast').hidden, false);
  assert.equal(p.$('#toast span').textContent, 'Zmiana zapisana.');
});

test('okna GEM: wpis i „Zgraj z XTB” bez kwot, a oko odkrywa je od razu', () => {
  const type = (t) => `$('#tx-dialog form').elements.type.value = '${t}'; `;
  const dialogs = {
    'Kupno': () => `${type('kupno')}openTxDialog(state.txs.find((t) => t.type === 'kupno' && t.account === 'IKE'))`,
    'Wolne środki': () => `${type('gotowka')}openTxDialog(state.txs.find((t) => t.type === 'gotowka'))`,
    // Liczby przepisane z XTB: gotówki brakuje, a jednostek jest więcej niż w aplikacji.
    'Zgraj z XTB': (k) => `openXtbDialog('IKE'); Object.assign($('#xtb-dialog form').elements.cash, { value: '${300 * k}' }); Object.assign($('#xtb-dialog form').elements['units:EXUS.DE'], { value: '${26 * k}' }); updateXtb()`,
  };
  for (const [name, code] of Object.entries(dialogs)) {
    const pages = [[1, gem(1)], [10, gem(10)], [1, gem(1, { local: OFF })]].map(([k, p]) => {
      for (const sel of ['[data-note]', '[data-buy]']) p.lists.set(sel, ['cash', 'units:EXUS.DE', 'value:EXUS.DE'].map((n) => p.$(`${sel} ${n}`)));
      for (const n of ['cash', 'units:EXUS.DE', 'value:EXUS.DE']) p.$(`[data-note] ${n}`).dataset.note = n;
      p.run(code(k));
      return p;
    });
    const [covered, ten, off] = pages.map(inDialogs);
    assert.match(off, /\d,\d\d zł/, `${name}: w oknie są kwoty`);
    same(covered, ten, name);
    pages[0].click('[data-cover]');
    assert.equal(inDialogs(pages[0]), off, `${name}: odkrycie`);
    pages[0].click('[data-cover]');
    assert.equal(inDialogs(pages[0]), covered, `${name}: zakrycie`);
  }
});

// ---------- Pola z kwotami i ikona oka ----------
const tags = (html, name) => html.match(new RegExp(`<${name}\\b[^>]*>`, 'g')) ?? [];
const noScripts = (html) => html.replace(/<script[\s\S]*?<\/script>/g, '');

test('każde pole z kwotą da się zakryć: ma podpowiedź, po której widać, że nie jest puste', async () => {
  const seen = new Map();
  const add = (where, html) => tags(html, 'input').filter((t) => /inputmode="decimal"| data-amount/.test(t)).forEach((t) => seen.set(`${where}: ${t}`, t));
  add('Finanse', noScripts(FINANCE));
  add('GEM', noScripts(GEM));
  const p = await finance(1, { options: { loan: true, expenses: true } });
  for (const [name, code] of Object.entries(FIN_VIEWS)) add(name, (p.run(code), p.$('#fin-root').innerHTML));
  for (const [name, code] of Object.entries(FIN_DIALOGS)) add(name, (await openDialog(p, code), [...p.all.values()].map((el) => el.innerHTML).join('')));
  const g = gem(1);
  g.run("openXtbDialog('IKE'); showTab('podatki')");
  add('GEM: okna i podatki', [...g.all.values()].map((el) => el.innerHTML).join(''));
  assert.ok(seen.size > 30, String(seen.size));
  for (const [where, tag] of seen) assert.ok(/ data-open/.test(tag) || / placeholder="[^"]+"/.test(tag), `${where} – bez placeholder nie da się odróżnić pustego pola`);
});

test('kwotę w polu pokazuje dotknięcie pola albo pisanie, a nie kursor ustawiony przez aplikację', async () => {
  const p = await finance(1);
  const field = (is = {}) => ({ dataset: {}, closest: () => null, matches: (sel) => sel === 'input', ...is });
  const after = (type) => {
    const target = field();
    p.fire(p.document.listeners, type, { target });
    return target.dataset.seen;
  };
  // Otwarte okno samo ustawia kursor w pierwszym polu – to jeszcze nie znaczy, że ktoś chce zobaczyć kwotę.
  assert.deepEqual([after('focusin'), after('focus')], [undefined, undefined]);
  assert.deepEqual([after('click'), after('input')], ['1', '1']);
  for (const html of [GEM, FINANCE]) {
    const dots = html.match(/<style>([\s\S]*?)<\/style>/)[1].match(/\.covered input[^{]*\{/g);
    assert.ok(dots.length >= 2);
    for (const rule of dots) assert.ok(!/:focus/.test(rule), rule);
    // Zaznaczony tekst przeglądarka maluje własnym kolorem, więc bez tej reguły kwota byłaby widoczna po Ctrl+A albo Tab.
    assert.match(html, /\.covered input[^{}]*::selection\{color:transparent;-webkit-text-fill-color:transparent;/);
  }
});

test('oko jest w nagłówku obu stron i w każdym oknie z kwotami, a strona zaczyna zakryta', () => {
  for (const [name, html] of [['GEM', GEM], ['Finanse', FINANCE]]) {
    assert.match(html, /<html lang="pl" class="cover-on covered">/, name);
    const page = noScripts(html);
    assert.equal(page.match(/<header class="topbar">[\s\S]*?<\/header>/)[0].match(/data-cover\b/g).length, 1, name);
    for (const [dlg, id] of page.matchAll(/<dialog id="([^"]+)"[\s\S]*?<\/dialog>/g)) {
      const expected = ['settings-dialog', 'doc-dialog'].includes(id) ? 0 : 1;
      assert.equal((dlg.match(/data-cover\b/g) ?? []).length, expected, `${name}: ${id}`);
    }
    // Zanim ruszy skrypt strony: przy wyłączonej opcji nagłówek od początku jest bez oka.
    assert.match(html.slice(0, html.indexOf('</head>')), /gem\.cover/, name);
  }
});

test('eksport i kopia mają prawdziwe kwoty także przy zakrytym ekranie', async () => {
  const p = await finance(1);
  p.run("globalThis.files = []; download = (name, content) => files.push(content); fireAct = (act) => { for (const fn of $('#fin-root').listeners.click) fn({ target: { closest: (q) => (q === 'button' ? { dataset: { act }, closest: () => null } : null) } }); }");
  p.run("fireAct('export-csv')");
  await tick();
  assert.match(p.run('files[0]'), /9000/);
  assert.doesNotMatch(p.run('files.join()'), new RegExp(DOTS));
  const g = gem(1);
  g.run('globalThis.files = []; download = (name, content) => files.push(content); exportCsv()');
  assert.match(g.run('files[0]'), /5000/);
});
