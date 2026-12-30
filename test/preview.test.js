// Podgląd sygnału w trakcie miesiąca: wyniki w ciągu sesji muszą się zgadzać z tym, co policzy pełna aktualizacja,
// a cała karta na stronie (ostrzeżenie, tabela, dopisek) ma pokazywać jedne kursy – te najnowsze.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import config from '../config/gem.config.js';
import { computeSignals } from '../src/engine.js';
import { resolveRules } from '../src/strategy.js';
import { liveReturns } from '../src/client/live.js';
import { makeDaily, testConfig } from './helpers.js';
import { DATA, gemPage, openPage } from './strona.js';

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} ≠ ${b}`);

// ---------- Wyniki 12-miesięczne w trakcie sesji ----------
const KEYS = ['US', 'EXUS', 'BONDS', 'TBILLS'];
const proxyOf = Object.fromEntries(KEYS.map((k) => [k, k]));
// Rok wcześniej, w grudniu, rynki ruszały się różnie: przesunięcie początku okna o dzień zmienia wynik każdego inaczej.
const december = { US: -0.12, EXUS: 0.09, BONDS: 0.02, TBILLS: 0.003 };
const series = Object.fromEntries(KEYS.map((k) => [k, makeDaily('2024-01-02', '2026-12-31', (m) => (m === '2025-12' ? december[k] : 0.01))]));
const upTo = (day) => Object.fromEntries(KEYS.map((k) => [k, series[k].filter((p) => p.date <= day)]));
const signalsAt = (day, now, rules = resolveRules(testConfig)) => computeSignals({ series: upTo(day), rules, now: new Date(now) });
const close = (k, day) => series[k].find((p) => p.date === day).value;
const session = (base, day) => ({ date: day, ch: Object.fromEntries(KEYS.map((k) => [k, [base, close(k, day) / close(k, base) - 1]])) });

test('wynik w trakcie sesji jest taki, jaki po niej policzy pełna aktualizacja (okno 12 miesięcy przesuwa się w całości)', () => {
  for (const [base, day] of [['2026-12-22', '2026-12-23'], ['2026-12-25', '2026-12-28'], ['2026-12-29', '2026-12-30']]) {
    const live = liveReturns(signalsAt(base, `${day}T06:00:00Z`).preview, session(base, day), proxyOf);
    const full = signalsAt(day, `${day}T23:00:00Z`).preview;
    assert.equal(full.asOf, day);
    for (const k of KEYS) near(live[k], full.returns[k]);
  }
});

test('w ostatniej sesji miesiąca podgląd liczy to samo co oficjalny sygnał', () => {
  const live = liveReturns(signalsAt('2026-12-30', '2026-12-31T06:00:00Z').preview, session('2026-12-30', '2026-12-31'), proxyOf);
  const { official } = signalsAt('2026-12-31', '2027-01-01T07:00:00Z');
  assert.equal(official.month, '2026-12');
  for (const k of KEYS) near(live[k], official.returns[k]);
});

test('momentum z pominięciem ostatniego miesiąca nie zależy od dzisiejszych kursów, więc zostaje podgląd z zamknięcia', () => {
  const rules = resolveRules({ ...testConfig, strategy: { ...testConfig.strategy, skipMonths: 1 } });
  const { preview } = signalsAt('2026-12-29', '2026-12-30T06:00:00Z', rules);
  assert.ok(preview);
  assert.equal(liveReturns(preview, session('2026-12-29', '2026-12-30'), proxyOf), null);
});

// ---------- Karta na stronie ----------
// Strona testowa: sygnał na grudzień to akcje poza USA, a ostatnie zamknięcie w podglądzie to 23 grudnia 2026.
const html = gemPage();
const staticCard = html.match(/<div id="preview-now">([\s\S]*?)<\/div><\/section>/)?.[1];
const reading = (ch, { date = '2026-12-24', at = `${date}T18:00:00.000Z`, final = false, base = '2026-12-23' } = {}) => ({
  us: { date, at, final, ch: Object.fromEntries(Object.entries(config.assets).map(([k, a]) => [a.proxy, [base, ch[k] ?? 0]])) },
});
function cardAfter(live, now = '2026-12-24T18:05:00Z') {
  const p = openPage(html, { now: Date.parse(now), globals: DATA });
  p.run(`onLive(${JSON.stringify(live)})`);
  return p.$('#preview-now').innerHTML;
}
const percents = (text) => [...text.matchAll(/[+−]\d+,\d%/g)].map((m) => m[0]);
const rowsOf = (text) => [...text.matchAll(/<tr class="(sel|)"><td>([^<]+)</g)].map((m) => [m[2], m[1] === 'sel']);
const name = (k) => config.assets[k].name;

test('podgląd w trakcie sesji: ostrzeżenie, tabela i dopisek pokazują te same, bieżące kursy', () => {
  assert.match(staticCard, /potwierdza obecną pozycję/);
  assert.deepEqual(rowsOf(staticCard)[0], [name('EXUS'), true]);
  const card = cardAfter(reading({ US: 0.05, EXUS: -0.03 }));
  // Ostrzeżenie ma godzinę kursów i rynek, który prowadzi teraz.
  assert.match(card, /^<div class="banner warn">Uwaga: wstępny sygnał \(kursy z sesji w USA, dziś 19:00\) wskazuje rynek/);
  assert.ok(card.includes(`„${name('US')}” (${config.assets.US.xtb.ticker})`));
  // Tabela: nowa kolejność i nowy zaznaczony rynek, a wyniki sprzed sesji zniknęły.
  assert.deepEqual(rowsOf(card).slice(0, 1), [[name('US'), true]]);
  assert.equal(rowsOf(card).filter(([, sel]) => sel).length, 1);
  assert.equal(percents(card).length, percents(staticCard).length);
  const [us, exus] = ['US', 'EXUS'].map((k) => percents(staticCard)[rowsOf(staticCard).findIndex(([n]) => n === name(k))]);
  assert.ok(!card.includes(us) && !card.includes(exus), `zostały wyniki z zamknięcia: ${us}, ${exus}`);
  assert.match(card, new RegExp(`Gdyby miesiąc skończył się dziś, sygnał wskazałby: ${name('US').replace(/[()&]/g, '.*')}`));
  assert.match(card, /Decyduje zamknięcie 31 grudnia 2026\./);
  assert.doesNotMatch(card, /dane do 23 grudnia/);
});

test('podgląd po zamknięciu giełdy w USA i w ostatniej sesji miesiąca mówi, co dalej', () => {
  const after = cardAfter(reading({ US: 0.05 }, { at: '2026-12-24T21:20:00.000Z', final: true }), '2026-12-24T21:30:00Z');
  assert.match(after, /wstępny sygnał \(po zamknięciu giełdy w USA 24 grudnia 2026\)/);
  assert.match(after, /To jeszcze nie jest sygnał/);
  const last = cardAfter(reading({ US: 0.05 }, { date: '2026-12-31', at: '2026-12-31T21:20:00.000Z', final: true }), '2026-12-31T21:30:00Z');
  assert.match(last, /To była ostatnia sesja miesiąca, więc nowy sygnał zwykle pojawi się następnego dnia\. Do tego czasu nie zmieniaj pozycji\./);
  assert.doesNotMatch(last, /Decyduje zamknięcie/);
  // Ta sama sesja, zanim się skończy: decyzja jeszcze przed nami.
  assert.match(cardAfter(reading({ US: 0.05 }, { date: '2026-12-31' }), '2026-12-31T18:05:00Z'), /To jeszcze nie jest sygnał.*Decyduje zamknięcie 31 grudnia 2026\./s);
});

test('bez nowszej sesji zostaje podgląd z ostatniego zamknięcia, z wyjaśnieniem, kiedy przyjdą nowe kursy', () => {
  assert.match(staticCard, /dane do 23 grudnia 2026/);
  assert.match(staticCard, /od 15:30 do 22:00/);
  for (const live of [reading({ US: 0.05 }, { date: '2026-12-23', base: '2026-12-22' }), reading({ US: 0.05 }, { base: '2026-12-22' }), { spot: { at: '2026-12-24T18:00:00.000Z', q: {} } }]) assert.equal(cardAfter(live), staticCard);
});

test('nagłówek tabeli „12 mies.” nie łamie się na telefonie', () => {
  assert.equal(html.match(/<th>Rynek<\/th><th class="num">12&nbsp;mies\.<\/th>/g).length, 2); // podgląd i ostatni sygnał
});
