// Sygnał na koniec każdego miesiąca z lat 2010–2032, porównany z osobnym, prostym wyliczeniem. Notowania są losowe,
// a kalendarz prawdziwy: koniec miesiąca wypada w piątek, przed weekendem, w Wielki Piątek albo w Memorial Day.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeSignals } from '../src/engine.js';
import { resolveRules } from '../src/strategy.js';
import { liveReturns } from '../src/client/live.js';
import { testConfig } from './helpers.js';

const rules = resolveRules(testConfig);
const KEYS = ['US', 'EXUS', 'BONDS', 'TBILLS'];
// Święta giełdy w USA, które wypadają w ostatni dzień roboczy miesiąca.
const CLOSED = new Set(['2010-05-31', '2013-03-29', '2018-03-30', '2021-05-31', '2024-03-29', '2027-05-31', '2029-03-30', '2032-05-31']);

const DAYS = [];
for (let d = Date.parse('2008-12-01'); d <= Date.parse('2032-12-31'); d += 86400000) {
  const iso = new Date(d).toISOString().slice(0, 10);
  if (new Date(d).getUTCDay() % 6 && !CLOSED.has(iso)) DAYS.push(iso);
}

// Powtarzalne „losowe” notowania: dzienna zmiana wokół średniej, z hossami i bessami po kilkanaście miesięcy.
function randomSeries(seed, trend, swing) {
  let s = seed;
  const next = () => (s = (s * 48271) % 2147483647) / 2147483647;
  let value = 100;
  return DAYS.map((date, i) => {
    value *= 1 + trend + swing * (next() - 0.5) + swing * 0.12 * Math.sin((i + seed) / 190);
    return { date, value };
  });
}
const SERIES = { US: randomSeries(7, 0.0003, 0.024), EXUS: randomSeries(11, 0.0002, 0.026), BONDS: randomSeries(23, 0.0001, 0.006), TBILLS: DAYS.map((date, i) => ({ date, value: 100 * 1.00012 ** i })) };

const lastIn = (key, month) => SERIES[key].findLast((p) => p.date.startsWith(month));
const upTo = (day) => Object.fromEntries(KEYS.map((k) => [k, SERIES[k].filter((p) => p.date <= day)]));
const close = (a, b, msg) => KEYS.forEach((k) => assert.ok(Math.abs(a[k] - b[k]) < 1e-6, `${msg}, ${k}: ${a[k]} zamiast ${b[k]}`));

test('koniec każdego miesiąca: sygnał zgadza się z osobnym wyliczeniem, a podgląd po ostatniej sesji pokazuje to samo', () => {
  const chosen = {};
  for (let i = 12 * 2010; i < 12 * 2033; i++) {
    const month = `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;
    const yearAgo = `${Math.floor(i / 12) - 1}${month.slice(4)}`;
    const last = lastIn('US', month).date;
    const before = DAYS[DAYS.indexOf(last) - 1];
    const nextDay = new Date(Date.parse(last) + 86400000).toISOString().slice(0, 10);

    // Reguły GEM zapisane osobno: ceny z końców miesięcy, USA kontra bony, potem lepszy z dwóch rynków akcji.
    const r = Object.fromEntries(KEYS.map((k) => [k, lastIn(k, month).value / lastIn(k, yearAgo).value - 1]));
    const expected = r.US <= r.TBILLS ? 'BONDS' : r.US > r.EXUS ? 'US' : 'EXUS';
    chosen[expected] = (chosen[expected] ?? 0) + 1;

    const morning = computeSignals({ series: upTo(last), rules, now: new Date(`${nextDay}T06:15:00Z`) });
    assert.equal(morning.official.month, month);
    assert.equal(morning.official.asOf, last);
    assert.equal(morning.official.decision.asset, expected, `sygnał po ${last}`);
    close(morning.official.returns, r, `sygnał po ${last}`);

    const evening = computeSignals({ series: upTo(last), rules, now: new Date(`${last}T22:30:00Z`) });
    assert.ok(evening.official.month < month, 'w dniu ostatniej sesji obowiązuje jeszcze stary sygnał');
    assert.equal(evening.preview.decision.asset, expected, `podgląd po zamknięciu ${last}`);
    close(evening.preview.returns, r, `podgląd po zamknięciu ${last}`);

    // Strona w czasie ostatniej sesji: podgląd z poprzedniego zamknięcia i dzisiejsza zmiana kursów.
    const { preview } = computeSignals({ series: upTo(before), rules, now: new Date(`${last}T06:15:00Z`) });
    const at = (k, day) => SERIES[k][DAYS.indexOf(day)].value;
    const us = { date: last, ch: Object.fromEntries(KEYS.map((k) => [k, [before, at(k, last) / at(k, before) - 1]])) };
    assert.equal(preview.asOf, before);
    close(liveReturns(preview, us, Object.fromEntries(KEYS.map((k) => [k, k]))), r, `podgląd w czasie sesji ${last}`);
  }
  assert.ok(Object.values(chosen).length === 3 && Math.min(...Object.values(chosen)) > 20, `każdy wynik ma wystąpić wiele razy: ${JSON.stringify(chosen)}`);
});
