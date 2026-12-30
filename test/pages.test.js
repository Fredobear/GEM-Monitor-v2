// Strony aplikacji: złożony skrypt bez błędów składni i powtórzonych nazw, wspólny plik cen (data/ceny.js)
// oraz service worker – praca bez internetu i przy słabym łączu.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import config from '../config/gem.config.js';
import podatki from '../config/podatki.js';
import { computeSignals } from '../src/engine.js';
import { explainSignal } from '../src/explain.js';
import { resolveRules } from '../src/strategy.js';
import { pagePrices, writeDashboard } from '../src/dashboard.js';
import { serviceWorker } from '../src/financePage.js';
import { makeDaily } from './helpers.js';

let dir;
let index;
let finance;
let ceny;
const pairs = (from, to, f) => makeDaily(from, to, f).map((p) => [p.date, p.value]);
const now = new Date('2026-12-24T12:00:00Z');
const market = { series: { US: makeDaily('2024-01-02', '2026-12-23', 0.01), EXUS: makeDaily('2024-01-02', '2026-12-23', 0.011), DEVX: makeDaily('2024-01-02', '2026-12-23', 0.009), EM: makeDaily('2024-01-02', '2026-12-23', 0.008), BONDS: makeDaily('2024-01-02', '2026-12-23', 0.001), TBILLS: makeDaily('2024-01-02', '2026-12-23', 0.003) } };
const prices = {
  updatedAt: now.toISOString(),
  fx: { USD: pairs('2026-01-02', '2026-12-23', 0), EUR: pairs('2026-01-02', '2026-12-23', 0) },
  instruments: {
    'LYPS.PL': { name: 'Amundi S&P 500', currency: 'PLN', basis: 'indeks SPY przeliczony na PLN', series: pairs('2026-01-02', '2026-12-23', 0.01), quotes: [['2026-12-23', 312.5]] },
    'PUSTY.DE': { name: 'bez danych', currency: 'EUR', series: [], quotes: [] },
  },
  benchmarks: { gem: pairs('2026-01-02', '2026-12-23', 0.01) },
  warnings: ['robocze'],
};
const json = (html, id) => JSON.parse(html.match(new RegExp(`<script[^>]*id="${id}"[^>]*>([\\s\\S]*?)</script>`))[1]);
const moduleOf = (html) => html.match(/<script type="module">([\s\S]*?)<\/script>/)[1];

before(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'gem-strony-'));
  const signals = computeSignals({ series: market.series, rules: resolveRules(config), tracked: config.tracked, now });
  const explanation = explainSignal({ signals, config });
  const payload = { signals, explanation, macro: null, news: null, ai: null, research: null, config, podatki, taxMonitor: null, prices, rynek: null, library: { editUrl: null }, meta: { generatedAt: now.toISOString(), dataSource: 'test' } };
  await writeDashboard(dir, payload);
  [index, finance, ceny] = await Promise.all(['index.html', 'finanse.html', 'data/ceny.js'].map((f) => readFile(path.join(dir, f), 'utf8')));
  // Nieudana aktualizacja bez cen nie kasuje pliku z poprzedniej.
  await writeDashboard(path.join(dir, 'puste'), { ...payload, prices: null });
});
after(() => rm(dir, { recursive: true, force: true }));

test('skrypty obu stron to poprawne moduły (bez błędów składni i powtórzonych nazw)', async () => {
  for (const [name, html] of [['index', index], ['finanse', finance]]) {
    const file = path.join(dir, `${name}.mjs`);
    const code = moduleOf(html);
    assert.ok(code.length > 50000, name);
    assert.doesNotMatch(code, /^(import|export) /m, `${name}: import albo eksport w złożonym skrypcie`);
    await writeFile(file, code);
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  }
});

test('okna: komunikat o błędzie stoi w stopce z „Zapisz”, więc widać go bez przewijania', () => {
  for (const [name, html] of [['index', index], ['finanse', finance]]) {
    const dialogs = html.match(/<dialog[\s\S]*?<\/dialog>/g).filter((d) => d.includes('class="errors"'));
    assert.ok(dialogs.length >= 2, name);
    for (const d of dialogs) assert.ok(d.indexOf('class="errors"') > d.indexOf('class="dlg-actions"'), d.slice(0, 40));
  }
});

// Wartość właściwości display przy danej szerokości ekranu: spośród reguł z tym samym selektorem wygrywa ostatnia.
function displayAt(css, selector, width) {
  let value = '';
  const walk = (text) => {
    for (let from = 0, open; (open = text.indexOf('{', from)) >= 0; ) {
      let end = open + 1;
      for (let depth = 1; depth; end++) depth += { '{': 1, '}': -1 }[text[end]] ?? 0;
      const [head, body] = [text.slice(from, open).trim(), text.slice(open + 1, end - 1)];
      if (head.startsWith('@media')) {
        if (width <= Number(/^@media \(max-width:(\d+)px\)$/.exec(head)?.[1])) walk(body);
      } else if (head.split(',').includes(selector)) value = /(?:^|;)display:([^;]+)/.exec(body)?.[1] ?? value;
      from = end;
    }
  };
  walk(css);
  return value;
}

test('data kursów w górnym pasku: na telefonie krótka, na komputerze pełna', () => {
  const css = index.match(/<style>([\s\S]*?)<\/style>/)[1];
  const shown = (width) => ['long', 'short'].filter((c) => displayAt(css, `.updated .${c}`, width) !== 'none');
  assert.deepEqual([shown(375), shown(1280)], [['short'], ['long']]);
  // Na telefonie oko, ustawienia i data mieszczą się dzięki temu, że znika dopisek obok nazwy, a na najwęższym także logo.
  for (const html of [index, finance]) {
    const own = html.match(/<style>([\s\S]*?)<\/style>/)[1];
    assert.deepEqual([320, 390, 440, 480].map((width) => displayAt(own, '.brand span', width)), ['none', 'none', 'none', '']);
    assert.deepEqual([320, 360].map((width) => displayAt(own, '.brand img', width)), ['none', '']);
  }
});

test('obie strony biorą ceny z jednego pliku i dostają czas aktualizacji', () => {
  for (const html of [index, finance]) {
    const at = html.indexOf('<script defer src="data/ceny.js"></script>');
    assert.ok(at > 0 && at < html.indexOf('<script type="module">'));
  }
  assert.match(finance, /connect-src 'none'/);
  const d = json(index, 'gem-data');
  assert.equal(d.prices, undefined);
  assert.equal(d.generatedAt, now.toISOString());
  assert.equal(d.assetsLite.US.proxy, 'SPY');
  assert.deepEqual(Object.keys(d.preview), ['asOf', 'returns', 'windowStart']);
  assert.equal(d.rules.hurdle, 'TBILLS');
  assert.ok(d.previous);
  const m = json(finance, 'fin-market');
  assert.equal(m.generatedAt, now.toISOString());
  assert.ok(m.limits['2026'].ike > 0);
  assert.equal(m.fx, undefined);
});

test('plik cen: kursy, fundusze z kodem indeksu i wzorce, bez pól roboczych i pustych pozycji', () => {
  assert.ok(ceny.startsWith('self.GEM_CENY={'));
  const data = JSON.parse(ceny.trim().slice('self.GEM_CENY='.length, -1));
  assert.deepEqual(Object.keys(data.instruments), ['LYPS.PL']);
  assert.deepEqual(data.instruments['LYPS.PL'].quotes, [['2026-12-23', 312.5]]);
  assert.equal(data.instruments['LYPS.PL'].proxy, 'SPY'); // także ze starszego prices.json, w którym nie ma kodu
  assert.equal(data.instruments['LYPS.PL'].series.length, prices.instruments['LYPS.PL'].series.length);
  assert.ok(data.benchmarks.gem.length > 100);
  assert.equal(data.warnings, undefined);
  assert.equal(pagePrices(null, config), null);
  assert.ok(!existsSync(path.join(dir, 'puste', 'data', 'ceny.js')));
});

// ---------- Service worker ----------
const BASE = 'https://app.test/gem/';
const abs = (r) => new URL(typeof r === 'string' ? r : r.url, BASE).href;
function worker(version, net, stores = new Map()) {
  const handlers = {};
  class Store {
    constructor() {
      this.map = new Map();
    }
    async put(k, res) {
      this.map.set(abs(k), res);
    }
    async match(k) {
      return this.map.get(abs(k))?.clone();
    }
    async keys() {
      return [...this.map.keys()].map((url) => ({ url }));
    }
    async addAll(list) {
      for (const r of list) this.map.set(abs(r), await net(abs(r)));
    }
    async add(r) {
      this.map.set(abs(r), await net(abs(r)));
    }
  }
  const caches = {
    open: async (name) => stores.get(name) ?? stores.set(name, new Store()).get(name),
    keys: async () => [...stores.keys()],
    delete: async (name) => stores.delete(name),
  };
  const self = { location: new URL(`${BASE}sw.js`), addEventListener: (type, f) => (handlers[type] = f), skipWaiting: async () => {}, clients: { claim: async () => {} } };
  class Req {
    constructor(url) {
      this.url = abs(url);
    }
  }
  // Limit oczekiwania na sieć w teście mija od razu.
  vm.runInNewContext(serviceWorker(version), { self, caches, fetch: (r) => net(abs(r)), URL, Request: Req, Response, setTimeout: (f) => setTimeout(f, 15), Promise, Error });
  const run = async (type, extra = {}) => {
    const waits = [];
    let answer;
    handlers[type]({ waitUntil: (p) => waits.push(p), respondWith: (p) => (answer = p), ...extra });
    const res = await answer;
    await Promise.allSettled(waits);
    return res;
  };
  return { stores, run, get: (url, mode = 'no-cors') => run('fetch', { request: { url: abs(url), method: 'GET', mode } }) };
}
const online = (tag) => async (url) => new Response(`${tag}:${new URL(url).pathname.replace('/gem/', '')}`);
const offline = async () => {
  throw new TypeError('brak sieci');
};
const text = async (res) => (res.type === 'error' ? 'błąd' : res.text());

test('service worker: bez internetu działają strony i wszystkie wczytane dane, także po nowej wersji', async () => {
  const stores = new Map();
  let net = online('v1');
  const v1 = worker('2026-12-23T06:15:00.000Z', (u) => net(u), stores);
  await v1.run('install');
  await v1.run('activate');
  assert.equal(await text(await v1.get('data/teraz.js?t=111')), 'v1:data/teraz.js');
  await v1.get('data/notowania.js');
  await v1.get('data/teraz.js?t=222');
  net = online('v2');
  const v2 = worker('2026-12-24T06:15:00.000Z', (u) => net(u), stores);
  await v2.run('install');
  await v2.run('activate');
  assert.equal(stores.size, 1); // stara pamięć usunięta…
  net = offline;
  assert.equal(await text(await v2.get('data/notowania.js')), 'v1:data/notowania.js'); // …ale jej dane zostały
  assert.equal(await text(await v2.get('data/teraz.js?t=333')), 'v1:data/teraz.js'); // jedna kopia mimo zmiennego parametru
  assert.equal([...stores.values()][0].map.size, [...stores.values()][0].map.size);
  assert.equal([...[...stores.values()][0].map.keys()].filter((k) => k.includes('teraz')).length, 1);
  assert.equal(await text(await v2.get('data/ceny.js')), 'v2:data/ceny.js');
  assert.equal(await text(await v2.get('finanse.html', 'navigate')), 'v2:finanse.html');
  assert.equal(await text(await v2.get('finanse.html?x=1', 'navigate')), 'v2:finanse.html');
  assert.equal(await text(await v2.get('nieznana', 'navigate')), 'v2:index.html');
  // Brakujący plik danych to błąd, a nie strona HTML udająca skrypt.
  assert.equal(await text(await v2.get('data/brak.js')), 'błąd');
});

test('service worker: słabe łącze nie blokuje aplikacji, a spóźniona odpowiedź odświeża kopię', async () => {
  let net = online('v1');
  const sw = worker('2026-12-23T06:15:00.000Z', (u) => net(u));
  await sw.run('install');
  await sw.run('activate');
  net = (u) => new Promise((r) => setTimeout(() => r(online('v2')(u)), 60));
  assert.equal(await text(await sw.get('finanse.html', 'navigate')), 'v1:finanse.html');
  net = offline;
  assert.equal(await text(await sw.get('finanse.html', 'navigate')), 'v2:finanse.html');
  // Plik, którego nie ma w pamięci: czekamy na sieć tyle, ile trzeba.
  net = (u) => new Promise((r) => setTimeout(() => r(online('v3')(u)), 60));
  assert.equal(await text(await sw.get('data/fundusze.js')), 'v3:data/fundusze.js');
  // Chwilowy błąd serwera nie zastępuje dobrej kopii.
  net = async () => new Response('awaria', { status: 503 });
  assert.equal(await text(await sw.get('data/fundusze.js')), 'v3:data/fundusze.js');
  assert.equal((await sw.get('data/nowy.js')).status, 503);
});
