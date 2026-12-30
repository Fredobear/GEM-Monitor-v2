// Te same kwoty na każdym ekranie Finansów: kafelek na Przeglądzie, grupy na liście kont, zakładka Majątek i jej wykres.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyFinance } from '../src/client/finance-core.js';
import { COVER_KEY } from '../src/client/cover.js';
import { financePage, openPage, storage } from './strona.js';

const PAGE = financePage();

// Zmyślony dziennik: IKE z portfela GEM (część wpłat czeka na zakup) i konto u maklera ze sprzedaną z zyskiem pozycją.
// land – do tego działka z wyceną ręczną, która od zakupu podrożała.
function journal({ land = false } = {}) {
  const fin = emptyFinance();
  let n = 0;
  const tx = (type, amount, date, accountId, extra = {}) => fin.txs.push({ id: `t${++n}`, type, amount, date, accountId, source: 'reczne', createdAt: n, updatedAt: n, ...extra });
  fin.accounts = [
    { id: 'bank', name: 'Konto w banku', type: 'bank', openingBalance: 12000 },
    { id: 'osz', name: 'Oszczędności', type: 'oszczednosci', openingBalance: 3000 },
    { id: 'ike', name: 'Rachunek IKE', type: 'inwestycje', openingBalance: 0, gemAccount: 'IKE', gemValuation: true, gemLinkedAt: '2026-10-01' },
    { id: 'makler', name: 'Makler', type: 'inwestycje', openingBalance: 800, lots: [
      { id: 'l1', asset: 'CDR.PL', currency: 'PLN', qty: 10, price: 200, date: '2026-02-04', name: 'CD Projekt' },
      { id: 'l2', asset: 'CDR.PL', currency: 'PLN', qty: 5, price: 200, date: '2026-02-04', until: '2026-12-03', name: 'CD Projekt' }, // sprzedane po 245 zł
    ] },
  ];
  if (land) fin.accounts.push({ id: 'dom', name: 'Nieruchomości', type: 'inwestycje', openingBalance: 0, lots: [{ id: 'm', asset: 'manual', name: 'Działka', currency: 'PLN', qty: 1, price: 50000, date: '2026-03-01', marks: [['2026-03-01', 50000], ['2026-11-01', 56000]] }] });
  tx('przelew', 5000, '2026-10-05', 'bank', { id: 'x1', toAccountId: 'ike', gemTxId: 'a1' });
  tx('korekta', 1225, '2026-12-03', 'makler', { merchant: 'Sprzedaż' });
  fin.updatedAt = n;
  return fin;
}
const portfolio = [
  { id: 'a1', type: 'wplata', date: '2026-10-05', account: 'IKE', amountPLN: 5000, finTxId: 'x1', createdAt: 1, updatedAt: 1 },
  { id: 'a2', type: 'kupno', date: '2026-10-06', account: 'IKE', ticker: 'EXUS.DE', currency: 'EUR', quantity: 24, price: 38, createdAt: 2, updatedAt: 2 },
];
// Strona po wczytaniu notowań z GPW (dochodzą w tle).
async function open(extra = {}, fin = journal()) {
  const p = openPage(PAGE, { local: storage({ 'gem.fin.v1': JSON.stringify(fin), 'gem.v1.transactions': JSON.stringify(portfolio), [COVER_KEY]: 'off', ...extra }) });
  await p.run('ensureLibraryAssets()');
  assert.equal(p.run("investSummary(MARKET, fin.accounts.find((a) => a.id === 'makler'), today()).realized"), 5 * 45);
  return p;
}

const plain = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
// Tekst po etykiecie, np. „Inwestycje 4 100,00 zł” albo „Zysk z inwestycji +100,00 zł (+2,5%)”.
const after = (text, label, pattern = '[−+]?[\\d ]+(?:,\\d\\d)? zł') => {
  const m = text.match(new RegExp(`(?:^| )${label} (${pattern})`));
  assert.ok(m, `brak „${label}” w: ${text.slice(0, 400)}`);
  return m[1];
};
const GAIN = '[−+][\\d ]+,\\d\\d zł \\([−+][\\d,]+%\\)';

test('inwestycje i gotówka: te same kwoty na Przeglądzie, na liście kont i w Majątku', async () => {
  const p = await open();
  const hero = plain(p.run('heroBalance()'));
  const accounts = plain(p.run('accountGroups(activeAccounts(), balances(fin))'));
  const wealth = plain(p.run("Object.assign(ui, { dayMode: 'inwestycje', dayRange: 0 }); viewWealth()"));
  const investments = after(hero, 'Inwestycje');
  assert.equal(after(accounts, 'Inwestycje'), investments);
  assert.equal(after(wealth, 'Inwestycje'), investments);
  assert.equal(after(wealth, 'Wartość inwestycji'), investments);
  const cash = after(hero, 'Gotówka i konta');
  assert.equal(cash, '10 000,00 zł');
  assert.equal(after(accounts, 'Konta i gotówka'), cash);
  assert.equal(after(wealth, 'Gotówka i konta'), cash);
});

test('wolne środki z IKE i od maklera są w inwestycjach, a kafelek mówi, ile ich jest', async () => {
  const p = await open();
  const free = p.run('activeAccounts().filter(isInvAccount).reduce((s, a) => s + accountWorth(fin, a, MARKET, today()).cashPLN, 0)');
  assert.ok(free > 800 + 1225 + 500 && free < 800 + 1225 + 1500, `wolne środki: ${free}`);
  const note = `w tym ${plain(p.run(`zl(${free})`))} wolnych środków`;
  const hero = plain(p.run('heroBalance()'));
  assert.ok(hero.indexOf(note) > hero.indexOf('Inwestycje'), `brak „${note}” przy inwestycjach w: ${hero}`);
  assert.doesNotMatch(hero, /na kontach inwestycyjnych/);
  assert.ok(plain(p.run('viewWealth()')).includes('Wolne środki na inwestycje'));
  // Zakryte kwoty: dopisku nie ma, bo zdradzałby, że są pieniądze do zainwestowania.
  assert.doesNotMatch(plain((await open({ [COVER_KEY]: 'on' })).run('heroBalance()')), /wolnych środków/);
});

test('zysk z inwestycji: ta sama kwota i ten sam procent na kafelku i na wykresie, także ze sprzedanymi pozycjami', async () => {
  const seen = [];
  for (const fin of [journal(), journal({ land: true })]) {
    const p = await open({}, fin);
    const hero = plain(p.run('heroBalance()'));
    const gain = after(hero, after(hero, 'Inwestycje'), GAIN);
    const investments = plain(p.run("Object.assign(ui, { dayMode: 'inwestycje', dayRange: 0 }); viewWealth()"));
    assert.equal(after(investments, 'Zysk z inwestycji', GAIN), gain);
    const all = plain(p.run("ui.dayMode = 'majatek'; viewWealth()"));
    assert.equal(after(all, 'Zysk z inwestycji'), gain.replace(/ \(.*/, ''));
    // Procent liczy się od wpłaconych pieniędzy, czyli z kwot, które widać obok siebie.
    const number = (s) => Number(s.replace(/[^\d,−-]/g, '').replace('−', '-').replace(',', '.'));
    const [value, paid] = ['Wartość inwestycji', 'Wpłacone pieniądze'].map((k) => number(after(investments, k)));
    assert.ok(Math.abs(value - paid - number(gain.split(' zł')[0])) < 0.011);
    assert.equal(Math.round(((value - paid) / paid) * 1000) / 10, number(gain.match(/\((.*)%\)/)[1]));
    seen.push(gain);
  }
  assert.equal(seen[1], seen[0], 'działka z wyceną ręczną jest w majątku, ale nie zmienia wyniku inwestycji');
});
