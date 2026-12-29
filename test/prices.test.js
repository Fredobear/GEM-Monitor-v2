// Ceny do wyceny portfela: fundusze z cenami liczonymi na zamknięcie ich giełdy, kurs rynkowy walut i dane dla strony.
import { test, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { buildPrices } from '../src/prices.js';
import { loadMarketData } from '../src/data.js';
import { pagePrices } from '../src/dashboard.js';
import config from '../config/gem.config.js';
import { resolveRules } from '../src/strategy.js';
import { makeDaily } from './helpers.js';

afterEach(() => mock.restoreAll());

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} ≠ ${b}`);
const points = (o) => Object.entries(o).map(([date, value]) => ({ date, value }));
const bar = (date, close) => ({ date, open: close, high: close, low: close, close });
const NBP = { USD: 4, EUR: 4.4, GBP: 5 };

const small = {
  assets: { US: { proxy: 'SPY' }, DEVX: { proxy: 'EFA' } },
  portfolio: {
    historyStart: '2026-12-22',
    instruments: {
      'ABC.DE': { name: 'Fundusz A', currency: 'EUR', proxy: 'DEVX', ref: 'IDEV', usd: ['2026-12-23', 50] },
      'SPX.UK': { name: 'Fundusz B', currency: 'USD', proxy: 'US', ref: 'SPY', usd: ['2026-12-23', 30] },
      'LOC.PL': { name: 'Fundusz C', currency: 'PLN', proxy: 'US' },
    },
  },
};
const market = {
  series: { US: points({ '2026-12-22': 600, '2026-12-23': 610, '2026-12-28': 620 }), DEVX: points({ '2026-12-22': 90, '2026-12-23': 91, '2026-12-28': 92 }) },
  refs: { IDEV: points({ '2026-12-22': 80, '2026-12-23': 82, '2026-12-28': 84 }) },
};

/** Podstawia sieć: tabele NBP i kursy z 17:35 w Tiingo. bars – funkcja (adres) → kursy albo kod błędu. */
function network(bars = () => []) {
  const urls = [];
  mock.method(globalThis, 'fetch', async (url) => {
    const u = String(url);
    if (u.includes('api.nbp.pl')) {
      const code = /rates\/a\/(\w+)\//.exec(u)[1].toUpperCase();
      return Response.json({ rates: [{ effectiveDate: '2026-12-22', mid: NBP[code] ?? 1 }] });
    }
    urls.push(u);
    const r = bars(u);
    return typeof r === 'number' ? new Response('{}', { status: r }) : Response.json(r);
  });
  return urls;
}
const build = (o = {}) => buildPrices({ config: small, market, signals: null, previous: null, env: { TIINGO_API_KEY: 'k' }, now: new Date('2026-12-29T07:00:00Z'), ...o });

test('fundusz z giełdy w Europie ma cenę z zamknięcia tej giełdy, a nie indeks z zamknięcia w USA', async () => {
  const urls = network((u) => (u.includes('/fx/') ? [bar('2026-12-28T16:00:00.000Z', 1.111)] : [bar('2026-12-28T16:30:00.000Z', 101), bar('2026-12-28T20:55:00.000Z', 100)]));
  const p = await build();
  const a = p.instruments['ABC.DE'];
  assert.equal(a.est, true);
  assert.equal(a.proxy, 'IDEV');
  assert.deepEqual(a.series.map((x) => x[0]), ['2026-12-22', '2026-12-23', '2026-12-28']); // bez Wigilii i weekendu
  near(a.series[1][1], 50 / 1.1);
  near(a.series[2][1], (50 * 84 * 1.01) / 82 / 1.1 / 1.01);
  assert.deepEqual(a.usd, ['2026-12-28', 51.219512]);
  // Londyn 28 grudnia nie działa, a w Wigilię handluje przed otwarciem w USA.
  const b = p.instruments['SPX.UK'];
  assert.deepEqual(b.series.map((x) => x[0]), ['2026-12-22', '2026-12-23', '2026-12-24']);
  assert.equal(b.series[2][1], 30);
  // Fundusz z GPW bez zmian: indeks w złotych, a prawdziwe kursy dochodzą z giełdy.
  assert.equal(p.instruments['LOC.PL'].est, undefined);
  assert.deepEqual(p.instruments['LOC.PL'].series.at(-1), ['2026-12-28', 2480]);
  // Kursy z 17:35 zostają na następne uruchomienie: wtedy nie trzeba już o nie pytać.
  assert.deepEqual(p.eu, { r: { IDEV: [['2026-12-28', 1.01]], SPY: [['2026-12-28', 1.01]] }, x: { EUR: [['2026-12-28', 1.01]] } });
  assert.equal(urls.length, 3); // dwa ETF-y i jedna waluta
  assert.deepEqual(p.warnings, []);
});

test('bez notowań ETF-u z USA zostaje poprzednia cena funduszu, a gdy jej nie ma – wycena według indeksu', async () => {
  network(() => 403);
  const first = await build();
  assert.equal(first.warnings.length, 1); // kursy z 17:35 niedostępne: ceny z zamknięcia w USA
  near(first.instruments['ABC.DE'].series[2][1], (50 * 84) / 82 / 1.1);
  const missing = { ...market, refs: {} };
  const kept = await build({ market: missing, previous: JSON.parse(JSON.stringify(first)) });
  assert.deepEqual(kept.instruments['ABC.DE'], first.instruments['ABC.DE']);
  assert.ok(kept.warnings.some((w) => w.includes('ABC.DE')));
  const none = await build({ market: missing });
  assert.equal(none.instruments['ABC.DE'].est, undefined);
  assert.equal(none.instruments['ABC.DE'].proxy, 'EFA');
});

test('kurs rynkowy walut z odczytów w ciągu dnia zostaje w historii', async () => {
  network();
  const previous = { ...(await build()), spot: { EUR: [['2026-12-22', 4.41], ['2026-12-23', 4.42]] } };
  const live = { spot: { at: '2026-12-28T21:40:00.000Z', q: { EUR: [['2026-12-23', 4.43], ['2026-12-28', 4.44]], USD: [['2026-12-28', 4.15]] } } };
  const p = await build({ previous, live });
  assert.deepEqual(p.spot, { EUR: [['2026-12-22', 4.41], ['2026-12-23', 4.43], ['2026-12-28', 4.44]], USD: [['2026-12-28', 4.15]] });
  assert.deepEqual((await build({ previous: p })).spot, p.spot);
  assert.deepEqual(p.fx.EUR, [['2026-12-22', 4.4]]); // kursy NBP zostają osobno
});

test('strona dostaje ceny funduszy z oznaczeniem, że są szacunkiem, i kurs rynkowy walut', async () => {
  network();
  const page = pagePrices({ ...(await build()), spot: { EUR: [['2026-12-28', 4.44]] } }, small);
  assert.equal(page.instruments['ABC.DE'].est, true);
  assert.equal('est' in page.instruments['LOC.PL'], false);
  assert.deepEqual(page.spot, { EUR: [['2026-12-28', 4.44]] });
  assert.equal(page.eu, undefined); // stosunki kursów są potrzebne tylko przy aktualizacji
});

test('ETF-y do liczenia cen funduszy: brakujące pobierane osobno, a błąd nie zatrzymuje aktualizacji', async () => {
  const daily = makeDaily('2023-01-02', '2026-12-28', 0.005).map((p) => ({ date: `${p.date}T00:00:00.000Z`, adjClose: p.value }));
  const asked = [];
  let broken = null;
  mock.method(globalThis, 'fetch', async (url) => {
    const ticker = new URL(url).pathname.split('/')[3];
    asked.push(ticker);
    return ticker === broken ? new Response('{}', { status: 404 }) : Response.json(daily);
  });
  const load = () => loadMarketData({ config, rules: resolveRules(config), env: { TIINGO_API_KEY: 'k' }, now: new Date('2026-12-29T07:00:00Z') });
  const ok = await load();
  const own = Object.values(config.assets).map((a) => a.proxy);
  const needed = [...new Set(Object.values(config.portfolio.instruments).map((i) => i.ref).filter(Boolean))];
  assert.deepEqual(Object.keys(ok.refs), needed.filter((t) => !own.includes(t)));
  assert.equal(new Set(asked).size, asked.length); // każdy ETF raz
  broken = 'idev';
  const failed = await load();
  assert.deepEqual(failed.refs, {});
  assert.ok(failed.warnings.some((w) => w.includes('IDEV')));
  assert.deepEqual(Object.keys(failed.series), Object.keys(ok.series));
});

test('konfiguracja: każdy fundusz strategii spoza GPW ma ETF z USA i znaną cenę', () => {
  for (const [ticker, i] of Object.entries(config.portfolio.instruments)) {
    if (ticker.endsWith('.PL')) assert.equal(i.ref, undefined);
    else assert.ok(/^[A-Z]{3,4}$/.test(i.ref) && /^\d{4}-\d\d-\d\d$/.test(i.usd[0]) && i.usd[1] > 0, ticker);
  }
});
