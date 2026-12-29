// Strony aplikacji uruchomione w Node: prawdziwy skrypt strony i zastępczy DOM, który pamięta, co skrypt w nim zapisał.
// Dzięki temu test sprawdza gotowy ekran, a nie pojedyncze funkcje. Dane (kursy, dziennik, portfel) są zmyślone.
import vm from 'node:vm';
import config from '../config/gem.config.js';
import podatki from '../config/podatki.js';
import { computeSignals } from '../src/engine.js';
import { explainSignal } from '../src/explain.js';
import { resolveRules } from '../src/strategy.js';
import { pagePrices, renderDashboard } from '../src/dashboard.js';
import { renderFinancePage } from '../src/financePage.js';
import { makeDaily } from './helpers.js';

export const NOW = new Date('2026-12-24T12:00:00Z');
const pairs = (from, to, f, start) => makeDaily(from, to, f, start).map((p) => [p.date, p.value]);
const proxies = { US: 0.01, EXUS: 0.011, DEVX: 0.009, EM: 0.008, BONDS: 0.001, TBILLS: 0.003 };
export const market = { series: Object.fromEntries(Object.entries(proxies).map(([k, f]) => [k, makeDaily('2024-01-02', '2026-12-23', f)])) };
export const prices = {
  updatedAt: NOW.toISOString(),
  fx: { USD: pairs('2025-01-02', '2026-12-23', 0, 3.6), EUR: pairs('2025-01-02', '2026-12-23', 0, 4.25) },
  instruments: {
    'LYPS.PL': { name: 'Amundi S&P 500', currency: 'PLN', basis: 'indeks SPY przeliczony na PLN', series: pairs('2025-01-02', '2026-12-23', 0.01), quotes: [['2026-12-23', 312.5]] },
    'EXUS.DE': { name: 'Xtrackers MSCI World ex USA', currency: 'EUR', est: true, series: pairs('2025-01-02', '2026-12-23', 0.01, 32), quotes: [] },
    'PUSTY.DE': { name: 'bez danych', currency: 'EUR', series: [], quotes: [] },
  },
  benchmarks: { gem: pairs('2025-01-02', '2026-12-23', 0.01), sp500: pairs('2025-01-02', '2026-12-23', 0.012) },
  warnings: ['robocze'],
};
// Pozostałe pliki danych: notowania z GPW, fundusze, złoto, kryptowaluty i obligacje.
const dates = ['2026-01-05', '2026-06-30', '2026-10-30', '2026-11-30', '2026-12-23'];
export const DATA = {
  GEM_CENY: pagePrices(prices, config),
  GEM_NOTOWANIA: { updatedAt: NOW.toISOString(), quotes: { 'CDR.PL': dates.map((d, i) => [d, 230 + i * 5]) }, src: { 'CDR.PL': 'gpw' }, proxies: {}, proxyOf: {}, proxyNames: {} },
  GEM_FUNDUSZE: { updatedAt: NOW.toISOString(), dates, values: { 'INGTFI:77:E': [1000, 1080, 1100, 1130, 1160] }, funds: [{ id: 77, name: 'Fundusz testowy', umbrella: 'ING Parasol', type: 'akcji', currency: 'PLN', risk: 5, cats: ['A', 'E'] }] },
  GEM_ZLOTO: { updatedAt: NOW.toISOString(), prices: dates.map((d, i) => [d, 480 + i * 8]) },
  GEM_KRYPTO: { updatedAt: NOW.toISOString(), coins: [{ id: 'bitcoin', symbol: 'BTC', name: 'Bitcoin', rank: 1 }], dates, values: { bitcoin: [280000, 290000, 300000, 310000, 320000] } },
  GEM_OBLIGACJE: { updatedAt: NOW.toISOString(), cpi: [['2026-10', 2.8], ['2026-11', 2.5]], ref: [['2026-03-05', 3.75]], offer: null },
};

/** Treść wpisana do obu stron, jak przy prawdziwej aktualizacji. */
export function samplePayload(extra = {}) {
  const signals = computeSignals({ series: market.series, rules: resolveRules(config), tracked: config.tracked, now: NOW });
  return { signals, explanation: explainSignal({ signals, config }), macro: null, news: null, ai: null, research: null, config, podatki, taxMonitor: null, prices, rynek: null, library: { editUrl: null }, meta: { generatedAt: NOW.toISOString(), dataSource: 'test' }, ...extra };
}
export const gemPage = () => renderDashboard(samplePayload());
export const financePage = () => renderFinancePage({ podatki, generatedAt: NOW.toISOString() });

export const storage = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { map: m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => void m.set(k, String(v)), removeItem: (k) => void m.delete(k) };
};

/**
 * Otwiera stronę: wykonuje jej skrypt i zwraca { run, $, click, leave, back, … }.
 * run(kod) działa we wnętrzu skryptu (widać jego funkcje i zmienne), $(selektor) zwraca zapamiętany element.
 * local i session to pamięć przeglądarki – można przekazać te same obiekty drugiej stronie.
 */
export function openPage(html, { local = storage(), session = storage(), now = NOW.getTime(), globals = DATA } = {}) {
  const clock = { now };
  class PageDate extends Date {
    constructor(...a) {
      super(...(a.length ? a : [clock.now]));
    }
    static now() {
      return clock.now;
    }
  }
  const texts = new Map([...html.matchAll(/<script[^>]*id="([^"]+)"[^>]*>([\s\S]*?)<\/script>/g)].map((m) => [`#${m[1]}`, m[2]]));
  const all = new Map();
  const lists = new Map();
  const make = (key) => {
    const listeners = {};
    const classes = new Set();
    const own = {
      key,
      id: /^#[\w-]+$/.test(key) ? key.slice(1) : '',
      listeners,
      dataset: {},
      hidden: false,
      open: false,
      value: '',
      checked: false,
      disabled: false,
      textContent: texts.get(key) ?? '',
      className: '',
      tagName: 'DIV',
      options: [],
      files: [],
      children: [],
      firstChild: null,
      lastElementChild: null,
      parentElement: null,
      clientWidth: 360,
      clientHeight: 640,
      offsetHeight: 40,
      scrollTop: 0,
      scrollLeft: 0,
      scrollWidth: 360,
      style: { setProperty() {}, removeProperty() {} },
      classList: { add: (...c) => c.forEach((x) => classes.add(x)), remove: (...c) => c.forEach((x) => classes.delete(x)), contains: (c) => classes.has(c), toggle: (c, on = !classes.has(c)) => (on ? classes.add(c) : classes.delete(c), on) },
      addEventListener: (type, fn) => (listeners[type] ??= []).push(fn),
      removeEventListener() {},
      querySelector: (sel) => find(`${key} ${sel}`, sel),
      querySelectorAll: (sel) => lists.get(`${key} ${sel}`) ?? lists.get(sel) ?? [],
      closest: () => null,
      matches: () => false,
      contains: () => false,
      getBoundingClientRect: () => ({ top: 0, left: 0, right: 360, bottom: 40, width: 360, height: 40 }),
      setAttribute(k, v) {
        own[`@${k}`] = String(v);
      },
      getAttribute: (k) => own[`@${k}`] ?? null,
      removeAttribute(k) {
        delete own[`@${k}`];
      },
      append() {},
      prepend() {},
      appendChild() {},
      replaceChildren() {},
      insertAdjacentHTML() {},
      remove() {},
      focus() {},
      blur() {},
      click() {},
      reset() {},
      scrollIntoView() {},
      setPointerCapture() {},
      showModal() {
        own.open = true;
      },
      close() {
        own.open = false;
      },
    };
    // Lista wyboru po wstawieniu opcji ma wartość zaznaczonej (albo pierwszej), jak w przeglądarce.
    let inner = '';
    Object.defineProperty(own, 'innerHTML', {
      enumerable: true,
      get: () => inner,
      set(v) {
        inner = String(v);
        if (inner.includes('<option')) own.value = (inner.match(/<option value="([^"]*)"[^>]*\bselected\b/) ?? inner.match(/<option value="([^"]*)"/))?.[1] ?? '';
      },
    });
    // Pola formularza powstają przy pierwszym użyciu. Grupy przycisków radio są puste.
    const field = (name) => {
      const k = `${key}.${name}`;
      if (!all.has(k)) all.set(k, Object.assign(make(k), { [Symbol.iterator]: function* () {} }));
      return all.get(k);
    };
    own.elements = new Proxy({}, { get: (_, name) => (typeof name === 'string' ? field(name) : undefined) });
    return own;
  };
  const opened = () => [...all.values()].filter((el) => el.open && el.id.endsWith('-dialog'));
  const find = (key, sel = key) => {
    if (sel === 'dialog[open]') return opened()[0] ?? null;
    if (sel.includes('[open]') || sel.includes(':checked')) return null;
    if (!all.has(key)) all.set(key, make(key));
    return all.get(key);
  };
  const document = Object.assign(make('document'), {
    documentElement: find('html'),
    body: find('body'),
    head: find('head'),
    activeElement: null,
    visibilityState: 'visible',
    querySelector: (sel) => find(sel),
    querySelectorAll: (sel) => (sel === 'dialog[open]' ? opened() : sel.endsWith(' select') ? [...all.values()].filter((el) => el.innerHTML.includes('<option')) : lists.get(sel) ?? []),
    getElementById: (id) => find(`#${id}`),
    createElement: (tag) => Object.assign(make(`<${tag}>`), { tagName: tag.toUpperCase() }),
  });
  document.documentElement.classList.add(...(html.match(/<html[^>]* class="([^"]*)"/)?.[1] ?? '').split(' ').filter(Boolean));
  const windowListeners = {};
  const page = {
    console,
    document,
    localStorage: local,
    sessionStorage: session,
    Date: PageDate,
    Intl,
    URL,
    URLSearchParams,
    TextEncoder,
    TextDecoder,
    crypto: globalThis.crypto,
    CSS: { escape: String },
    FormData: class {},
    location: { hash: '', pathname: '/', reload() {}, replace() {} },
    history: { replaceState() {} },
    navigator: { onLine: true },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    addEventListener: (type, fn) => (windowListeners[type] ??= []).push(fn),
    setTimeout: () => 0,
    clearTimeout() {},
    setInterval: () => 0,
    clearInterval() {},
    scrollTo() {},
    scrollBy() {},
    scrollX: 0,
    scrollY: 0,
    innerWidth: 375,
    innerHeight: 760,
    ...structuredClone(globals), // strona dopisuje do cen swoje instrumenty, więc każda ma osobną kopię
  };
  page.window = page;
  page.self = page;
  vm.createContext(page);
  const run = (code) => vm.runInContext(code, page);
  run(html.match(/<script type="module">([\s\S]*?)<\/script>/)[1]);

  const fire = (listeners, type, ev = {}) => {
    for (const fn of listeners[type] ?? []) fn({ type, preventDefault() {}, stopPropagation() {}, ...ev });
  };
  // Dotknięcie elementu pasującego do selektora, obsługiwane na poziomie całej strony.
  const click = (sel) => {
    const target = Object.assign(make(sel), { closest: (q) => (q === sel ? target : null), matches: (q) => q === sel });
    fire(document.listeners, 'click', { target });
  };
  // Wyjście z aplikacji (inna aplikacja, blokada ekranu, przejście na drugą stronę) i powrót po podanym czasie.
  const leave = () => {
    document.visibilityState = 'hidden';
    fire(document.listeners, 'visibilitychange');
    fire(windowListeners, 'pagehide');
  };
  const back = (ms = 0) => {
    clock.now += ms;
    document.visibilityState = 'visible';
    fire(document.listeners, 'visibilitychange');
    fire(windowListeners, 'pageshow');
  };
  return { run, $: find, all, lists, document, windowListeners, clock, local, session, make, fire, click, leave, back };
}
