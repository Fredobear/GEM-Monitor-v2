// Interfejs aplikacji: zakładki, Portfel (dziennik, wykres, podatki, limity), kalkulatory w podkarcie Podatki (zakładka Rynki),
// ustawienia i synchronizacja. Korzysta z funkcji z core.js (wklejonych wyżej w tym samym skrypcie).

const D = JSON.parse(document.getElementById('gem-data').textContent);
// Kursy NBP i ceny funduszy strategii: data/ceny.js – ten sam plik, z którego liczą Finanse.
D.prices = self.GEM_CENY ?? { fx: {}, instruments: {}, benchmarks: {} };
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const NF0 = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 0 });
const NF2 = new Intl.NumberFormat('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const NF4 = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 4 });
const MONTHS = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];
const MONTHS_FULL = ['styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec', 'lipiec', 'sierpień', 'wrzesień', 'październik', 'listopad', 'grudzień'];
// Kwoty z portfela przy zakrytym ekranie są kropkami (cover.js). Wersje „Open” zostają czytelne: limity i przykłady.
const dotted = (format) => (x) => (covered() && Number.isFinite(x) ? `${DOTS} zł` : format(x));
const plnOpen = (x) => (Number.isFinite(x) ? `${NF0.format(Math.round(x))} zł` : '–');
const pln = dotted(plnOpen);
const plnSigned = dotted((x) => (Number.isFinite(x) ? `${Math.round(x) < 0 ? '−' : '+'}${NF0.format(Math.abs(Math.round(x)))} zł` : '–'));
const pct = (x, d = 1) => (Number.isFinite(x) ? `${Number((x * 100).toFixed(d)) < 0 ? '−' : '+'}${Math.abs(x * 100).toFixed(d).replace('.', ',')}%` : '–');
const gainPct = (x) => pct(x, Math.abs(x) < 0.1 ? 2 : 1); // zysk z dwoma miejscami po przecinku, jak w XTB
// Stan konta i kwoty operacji – co do grosza, żeby dało się je porównać z XTB.
const zl2Open = (x) => (Number.isFinite(x) ? `${NF2.format(Math.abs(x) < 0.005 ? 0 : x).replace(/^-/, '−')} zł` : '–');
const zl2 = dotted(zl2Open);
const zl2Signed = dotted((x) => (Number.isFinite(x) ? `${x < -0.004 ? '−' : '+'}${NF2.format(Math.abs(x))} zł` : '–'));
// Limity i kwoty z nimi porównywane: pełne złote bez groszy, inaczej co do grosza (limit IKZE to np. 12 039,60 zł).
const plnExactOpen = (x) => (Number.isFinite(x) && Math.abs(x - Math.round(x)) >= 0.005 ? zl2Open(x) : plnOpen(x));
const plnExact = dotted(plnExactOpen);
const qtyText = (q) => (covered() ? DOTS : NF4.format(q));
const tone = (x) => (x > 0.00001 ? 'pos' : x < -0.00001 ? 'neg' : '');
const amountTone = (x) => (covered() ? '' : tone(x)); // kolor kwoty bez procentu obok zdradzałby, czy to zysk, czy strata
const plural = (n, one, few, many) => (n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? few : many);
const dShort = (iso) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
// Dzień według zegara telefonu, a nie UTC: tuż po północy w Polsce to już nowy dzień.
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const store = {
  get(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v ? JSON.parse(v) : fallback;
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  },
};
const KEYS = { tx: 'gem.v1.transactions', settings: 'gem.v1.settings', sync: 'gem.v1.sync', ui: 'gem.v1.ui' };

const state = {
  txs: store.get(KEYS.tx, []),
  settings: { taxForm: 'skala12', ryczaltRate: 0.12, selfEmployed: false, defaultAccount: 'IKE', theme: 'auto', budget: 30000, ...store.get(KEYS.settings, {}) },
  sync: store.get(KEYS.sync, null),
  ui: { account: 'ALL', range: 'MAX', from: null, to: null, mode: 'pln', bench: { gem: true, sp500: false }, ...store.get(KEYS.ui, {}) },
};
// Daty wybrane na wykresie obowiązują do zamknięcia strony. Po otwarciu widać całą historię, a nie kilka dni sprzed miesiąca.
if (state.ui.range === 'CUSTOM') Object.assign(state.ui, { range: 'MAX', from: null, to: null });

// ---------- Kursy: codzienna aktualizacja i odczyty z sesji (data/teraz.js) ----------
// Strona ma jeden zestaw danych, a każdy odczyt jest na niego nakładany (liveApply): portfel, podgląd sygnału
// i zakładka Instrumenty liczą więc z tych samych kursów.
const PAGE = { fx: D.prices.fx, spot: (D.prices.spot ??= {}), assets: D.prices.instruments, library: null, gold: null, crypto: null };
let liveData = null;
let libraryData = null; // data/notowania.js: instrumenty spoza strategii (GPW, obserwowane z USA, UCITS przez indeks)
let refreshLive = null; // odświeżenie na żądanie – ustawiane przy starcie
const redraws = []; // karty zakładki Instrumenty do odrysowania po zmianie kursów

// Dzień wyceny: dziś, żeby dzisiejsze wpisy liczyły się od razu, zanim przyjdą nowe kursy.
function valuationDay() {
  const last = lastDataDate(D.prices);
  const t = todayIso();
  return last && last > t ? last : t;
}

function applyLive() {
  if (!liveData) return false;
  PAGE.library = libraryData;
  const changed = liveApply(PAGE, liveData);
  if (changed) {
    for (const [sym, old] of Object.entries(D.prices.instruments)) {
      const next = old.library ? instEntry(libraryData, sym, old.currency, D.prices.fx) : null;
      if (next) D.prices.instruments[sym] = { ...next, library: true };
    }
  }
  return changed;
}

function freshness() {
  const f = liveFreshness(liveData);
  if (f?.short) return { short: f.short, detail: f.parts.join(' · ') };
  const d = lastDataDate(D.prices);
  return { short: d ? `z ${dShort(d)}` : '', detail: '' };
}
function freshLine() {
  const { short, detail } = freshness();
  return `<p class="meta fresh">${short ? `Kursy: <b>${esc(short)}</b>` : 'Brak kursów'} · <button type="button" class="link" data-act="refresh">Odśwież</button>${detail ? `<br><span class="small">${esc(detail)}</span>` : ''}</p>`;
}
function renderFreshness() {
  const f = liveFreshness(liveData);
  if (f?.short) for (const el of $$('.upd-live')) el.textContent = `kursy ${f.short}`;
  for (const el of $$('.fresh')) el.outerHTML = freshLine();
  // Zmiana z trwającej albo ostatniej sesji przy ETF-ach z USA w tabeli rynków.
  const us = liveData?.us;
  for (const el of $$('[data-live]')) {
    const [base, ch] = liveChange(us, el.dataset.live) ?? [];
    el.hidden = !(Number.isFinite(ch) && base === el.dataset.base && us.date > base);
    if (el.hidden) continue;
    el.textContent = `${us.date === todayIso() ? 'dziś' : `${us.date.slice(8, 10)}.${us.date.slice(5, 7)}`} ${pct(ch)}`;
    el.className = `live-ch ${tone(ch)}`;
  }
}

function redrawPrices() {
  const root = $('#portfel-root');
  const typing = root.contains(document.activeElement) && /^(INPUT|SELECT)$/.test(document.activeElement.tagName);
  if (!$('#tab-portfel').hidden && !typing) renderPortfolio();
  if ($('#xtb-dialog').open) updateXtb();
  renderSignalCheck();
  for (const draw of redraws) draw();
}

// Nowy odczyt: przy otwarciu aplikacji, po powrocie do niej, co 10 minut i po dotknięciu „Odśwież”.
function onLive(live, { manual = false, opened = false } = {}) {
  if (!live) {
    if (manual) toast('Nie udało się pobrać kursów. Sprawdź połączenie z internetem.');
    return;
  }
  if (opened && liveOutdated(D.generatedAt, live) && !$('dialog[open]') && liveReload(live.daily)) return;
  const before = freshness().short;
  liveData = live;
  const changed = applyLive();
  if (changed) redrawPrices();
  renderFreshness();
  renderPreview();
  const after = freshness().short;
  if (manual) toast(liveMessage({ changed, before, after, online: navigator.onLine !== false }), 5000);
}

// ---------- Biblioteka instrumentów XTB ----------
// Nazwa instrumentu: ETF-y strategii z konfiguracji, pozostałe – nazwa zapisana przy transakcji (z katalogu XTB).
function tickerName(ticker) {
  return D.instruments[ticker]?.name ?? state.txs.find((x) => x.ticker === ticker && x.name)?.name ?? '';
}
async function needLibrary() {
  if (!libraryData) {
    libraryData = await instLoadQuotes();
    if (libraryData) applyLive();
  }
  return libraryData;
}
async function ensureLibraryPrices() {
  const missing = [...new Set(activeTx(state.txs).filter((t) => t.ticker && !D.instruments[t.ticker]).map((t) => t.ticker))];
  if (!missing.length || !(await needLibrary())) return false;
  let added = false;
  for (const sym of missing) {
    if (D.prices.instruments[sym]?.library) continue;
    const currency = state.txs.find((t) => t.ticker === sym && t.currency)?.currency ?? 'USD';
    const entry = instEntry(libraryData, sym, currency, D.prices.fx);
    if (entry) {
      D.prices.instruments[sym] = { ...entry, library: true };
      added = true;
    }
  }
  return added;
}
const refreshLibraryPrices = () =>
  ensureLibraryPrices()
    .then((added) => added && redrawPrices())
    .catch(() => {});

// Skąd jest cena pozycji: kurs z giełdy (z godziną w czasie sesji), szacunek na zamknięcie giełdy, nowszy wpis albo
// wycena według indeksu.
function priceNote(ticker) {
  const inst = D.prices.instruments[ticker];
  if (!inst) return 'cena z Twojego wpisu';
  const basis = priceBasis(D.prices, state.txs, ticker, valuationDay());
  if (inst.library && !basis?.own) return instSourceLabel(inst, libraryData);
  return basis ? fundPriceNote(inst, basis) : `od ceny z Twojego wpisu, według indeksu (ETF ${inst.proxy ?? '–'})`;
}
const saveUi = () => store.set(KEYS.ui, state.ui);
const taxRate = () => (state.settings.taxForm === 'ryczalt' ? Number(state.settings.ryczaltRate) || 0 : D.podatki.taxForms[state.settings.taxForm]?.rate ?? 0.12);

function applyTheme() {
  const t = state.settings.theme;
  if (t === 'auto') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', t);
}

// ---------- Zakładki ----------
// Menu: GEM (Sygnał, Mój portfel GEM), Finanse (osobna strona) i Rynki (Przegląd, Instrumenty, Podatki).
// Każda podkarta ma własny adres (#sygnal, #portfel, #rynki, #instrumenty, #podatki).
const TABS = ['sygnal', 'portfel', 'rynki', 'instrumenty', 'podatki'];
const NAV_OF = { sygnal: 'gem', portfel: 'gem', rynki: 'rynki', instrumenty: 'rynki', podatki: 'rynki' };
// Ostatnio otwarta podkarta w każdej części – menu wraca do niej (np. GEM → Mój portfel GEM).
const lastSub = {};
function showTab(id, scroll = true) {
  if (!TABS.includes(id)) id = 'sygnal';
  const nav = NAV_OF[id];
  lastSub[nav] = id;
  for (const t of TABS) $(`#tab-${t}`).hidden = t !== id;
  for (const a of $$('[data-tab]')) a.setAttribute('aria-current', a.dataset.tab === nav ? 'page' : 'false');
  for (const sub of $$('.subnav[data-group]')) {
    sub.hidden = sub.dataset.group !== nav;
    for (const a of $$('[data-sub]', sub)) a.setAttribute('aria-current', a.dataset.sub === id ? 'page' : 'false');
  }
  if (id === 'sygnal') renderSignalCheck();
  if (id === 'portfel') renderPortfolio();
  if (id === 'instrumenty') renderInstruments();
  if (id === 'podatki') renderTaxTools();
  if (scroll) window.scrollTo({ top: 0 });
}
// Adres może też otworzyć okno, np. #portfel/kupno/IKE albo #portfel/zgraj/IKE (linki z konta IKE w Finansach).
function route(fallback, scroll = true) {
  const [tab, type, account] = (location.hash.slice(1) || fallback).split('/');
  showTab(tab, scroll);
  if (tab !== 'portfel' || !(TX_LABELS[type] || type === 'zgraj')) return;
  history.replaceState(null, '', '#portfel');
  if (type === 'zgraj') return openXtbDialog(account);
  openTxDialog(null, { type, account: ACCOUNTS.includes(account) ? account : state.settings.defaultAccount });
}
window.addEventListener('hashchange', () => route('sygnal'));
for (const a of $$('nav.tabs [data-tab]')) {
  a.addEventListener('click', (ev) => {
    const target = lastSub[a.dataset.tab];
    if (!target || location.hash.slice(1) === target) return;
    ev.preventDefault();
    location.hash = target;
  });
}

// Strona startowa aplikacji (wspólne ustawienie z dziennikiem finansowym).
const START_KEY = 'gem.start';
const startPage = () => {
  try {
    return localStorage.getItem(START_KEY) || 'gem';
  } catch {
    return 'gem';
  }
};

// ---------- Zapisywanie transakcji ----------
function saveTxs(txs, { sync = true } = {}) {
  state.txs = txs;
  if (!store.set(KEYS.tx, txs)) toast('Nie udało się zapisać danych w przeglądarce (tryb prywatny?). Wyeksportuj kopię.');
  if (sync && state.sync?.token) schedulePush();
}
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

function toast(text, ms = 3500) {
  const el = $('#toast');
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (el.hidden = true), ms);
}

// ---------- Zakres dat ----------
const PRESETS = [
  ['1M', '1 mies.'],
  ['3M', '3 mies.'],
  ['6M', '6 mies.'],
  ['YTD', 'Od początku roku'],
  ['1R', '1 rok'],
  ['3L', '3 lata'],
  ['MAX', 'Wszystko'],
];
// ---------- Wykres (SVG) ----------
function drawChart(el, { lines, format, onSelect }) {
  const W = Math.max(280, el.clientWidth || 320);
  const H = W < 520 ? 230 : 300;
  const all = lines.flatMap((l) => l.points);
  if (!all.length) {
    el.innerHTML = '<p class="muted center">Brak danych w wybranym okresie.</p>';
    return;
  }
  const ts = (d) => Date.parse(`${d}T00:00:00Z`);
  const xs = all.map((p) => ts(p[0]));
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs) === x0 ? x0 + 86400000 : Math.max(...xs);
  let y0 = Math.min(...all.map((p) => p[1]));
  let y1 = Math.max(...all.map((p) => p[1]));
  if (format === 'pct') {
    y0 = Math.min(0, y0);
    y1 = Math.max(0, y1);
  }
  const pad = (y1 - y0) * 0.08 || Math.abs(y1) * 0.05 || 1;
  y0 -= pad;
  y1 += pad;
  // Opisy osi to pełne kwoty (np. 125 000), bez skrótów „tys.” i „mln”; lewy margines dopasowuje się do najdłuższego.
  const yTicks = axisTicks(y0, y1, 5);
  // Przy zakrytych kwotach zostaje sam kształt wykresu, bez opisów osi.
  const blank = format !== 'pct' && covered();
  const yLabels = format === 'pct' ? percentLabels(yTicks) : yTicks.map((v) => (blank ? '' : NF0.format(Math.round(v) || 0).replace(/^-/, '−')));
  const labelW = Math.max(...yLabels.map((label) => [...label].reduce((w, ch) => w + (/\s/.test(ch) ? 3.2 : 6.8), 0)));
  const M = { l: blank ? 20 : Math.max(46, Math.ceil(labelW) + 14), r: 12, t: 14, b: 28 };
  const X = (t) => M.l + ((t - x0) / (x1 - x0)) * (W - M.l - M.r);
  const Y = (v) => M.t + (1 - (v - y0) / (y1 - y0)) * (H - M.t - M.b);
  const spanDays = (x1 - x0) / 86400000;
  const xTicks = [];
  for (let i = 0; i <= 4; i++) xTicks.push(x0 + ((x1 - x0) * i) / 4);
  const fmtX = (t) => {
    const d = new Date(t);
    return spanDays > 300 ? `${MONTHS[d.getUTCMonth()]} ${String(d.getUTCFullYear()).slice(2)}` : `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  };
  const path = (pts) => pts.map((p, i) => `${i ? 'L' : 'M'}${X(ts(p[0])).toFixed(1)},${Y(p[1]).toFixed(1)}`).join('');
  const parts = [];
  parts.push(`<defs><linearGradient id="area-grad" x1="0" x2="0" y1="0" y2="1"><stop offset="0" style="stop-color:var(--accent);stop-opacity:.28"/><stop offset="1" style="stop-color:var(--accent);stop-opacity:0"/></linearGradient></defs>`);
  yTicks.forEach((v, i) => {
    const y = Y(v).toFixed(1);
    parts.push(`<line class="grid${v === 0 && format === 'pct' ? ' zero' : ''}" x1="${M.l}" x2="${W - M.r}" y1="${y}" y2="${y}"/><text class="axis" x="${M.l - 8}" y="${Number(y) + 4}" text-anchor="end">${yLabels[i]}</text>`);
  });
  xTicks.forEach((t, i) => parts.push(`<text class="axis" x="${X(t)}" y="${H - 8}" text-anchor="${i === 0 ? 'start' : i === 4 ? 'end' : 'middle'}">${fmtX(t)}</text>`));
  for (const l of lines) {
    if (!l.points.length) continue;
    if (l.area) parts.push(`<path class="area" d="${path([...l.points, [l.points.at(-1)[0], Math.max(y0, 0)], [l.points[0][0], Math.max(y0, 0)]])}Z"/>`);
    parts.push(`<path class="line ${l.cls}" d="${path(l.points)}"/>`);
  }
  parts.push('<line class="cross" x1="0" x2="0" y1="0" y2="0" visibility="hidden"/><rect class="sel" x="0" y="0" width="0" height="0" visibility="hidden"/>');
  for (const l of lines) parts.push(`<circle class="dot ${l.cls}" r="4" visibility="hidden"/>`);
  el.innerHTML = `<svg class="chart-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Wykres portfela">${parts.join('')}</svg><div class="tip" hidden></div>`;

  const svg = $('svg', el);
  const tip = $('.tip', el);
  const cross = $('.cross', svg);
  const sel = $('.sel', svg);
  const dots = $$('.dot', svg);
  const base = lines[0].points;
  const baseTs = base.map((p) => ts(p[0]));
  const nearest = (px) => {
    const t = x0 + ((px - M.l) / (W - M.l - M.r)) * (x1 - x0);
    let lo = 0;
    let hi = baseTs.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (baseTs[mid] < t) lo = mid;
      else hi = mid;
    }
    return Math.abs(baseTs[lo] - t) <= Math.abs(baseTs[hi] - t) ? lo : hi;
  };
  const localX = (ev) => {
    const r = svg.getBoundingClientRect();
    return ((ev.clientX - r.left) / r.width) * W;
  };
  let dragFrom = null;
  const showAt = (px) => {
    const i = nearest(px);
    const date = base[i][0];
    const x = X(baseTs[i]);
    cross.setAttribute('x1', x);
    cross.setAttribute('x2', x);
    cross.setAttribute('y1', M.t);
    cross.setAttribute('y2', H - M.b);
    cross.setAttribute('visibility', 'visible');
    const rows = [];
    lines.forEach((l, k) => {
      const p = lastOnOrBefore(l.points, date);
      if (!p) return dots[k].setAttribute('visibility', 'hidden');
      dots[k].setAttribute('cx', x);
      dots[k].setAttribute('cy', Y(p[1]));
      dots[k].setAttribute('visibility', 'visible');
      rows.push(`<div><i class="sw ${l.cls}"></i>${esc(l.name)}: <b>${format === 'pct' ? pct(p[1]) : zl2(p[1])}</b></div>`);
    });
    tip.innerHTML = `<div class="tip-date">${dShort(date)}</div>${rows.join('')}`;
    tip.hidden = false;
    const r = svg.getBoundingClientRect();
    const left = (x / W) * r.width;
    tip.style.left = `${Math.min(Math.max(left - tip.offsetWidth / 2, 0), r.width - tip.offsetWidth)}px`;
    return date;
  };
  svg.addEventListener('pointerdown', (ev) => {
    const date = showAt(localX(ev));
    // Okres zaznacza się tylko myszą. Na telefonie ten sam ruch palca służy do odczytu wartości.
    if (ev.pointerType === 'mouse') dragFrom = { px: localX(ev), date };
    svg.setPointerCapture(ev.pointerId);
  });
  svg.addEventListener('pointermove', (ev) => {
    const px = localX(ev);
    showAt(px);
    if (dragFrom && Math.abs(px - dragFrom.px) > 6) {
      const a = Math.max(M.l, Math.min(px, dragFrom.px));
      const b = Math.min(W - M.r, Math.max(px, dragFrom.px));
      sel.setAttribute('x', a);
      sel.setAttribute('y', M.t);
      sel.setAttribute('width', b - a);
      sel.setAttribute('height', H - M.t - M.b);
      sel.setAttribute('visibility', 'visible');
    }
  });
  const end = (ev) => {
    if (!dragFrom) return;
    const px = localX(ev);
    const moved = Math.abs(px - dragFrom.px) > 12;
    const a = dragFrom.date;
    const b = base[nearest(px)][0];
    dragFrom = null;
    sel.setAttribute('visibility', 'hidden');
    if (moved && a !== b) onSelect(a < b ? a : b, a < b ? b : a);
  };
  svg.addEventListener('pointerup', end);
  svg.addEventListener('pointercancel', () => {
    dragFrom = null;
    sel.setAttribute('visibility', 'hidden');
  });
  svg.addEventListener('pointerleave', (ev) => {
    if (ev.pointerType === 'mouse' && !dragFrom) {
      tip.hidden = true;
      cross.setAttribute('visibility', 'hidden');
      dots.forEach((d) => d.setAttribute('visibility', 'hidden'));
    }
  });
}

// ---------- Portfel ----------
function txsFor(account) {
  return activeTx(state.txs).filter((t) => account === 'ALL' || t.account === account);
}

function emptyPortfolio() {
  return `<section class="card empty">
  <div class="empty-icon">📒</div>
  <h2 class="h2-plain">Zacznij od pierwszej wpłaty</h2>
  <p>Zapisuj tu wpłaty i transakcje z XTB (albo innego brokera). Na górze zobaczysz, ile masz na koncie i jaki jest wynik, a niżej – stopę zwrotu, wykorzystanie limitów IKE/IKZE i zysk do PIT-38.</p>
  <ol class="steps-mini"><li>Dodaj <b>wpłatę</b> na rachunek (IKE, IKZE, OKI albo zwykły).</li><li>Dodaj <b>kupno</b> ETF-u: liczbę jednostek i cenę z potwierdzenia transakcji.</li><li>Przy zmianie sygnału GEM dodaj <b>sprzedaż</b> starego i <b>kupno</b> nowego ETF-u.</li></ol>
  <div class="row-btns"><button class="btn primary" data-new="wplata">Dodaj pierwszą wpłatę</button><button class="btn" data-act="demo">Pokaż przykładowe dane</button><button class="btn ghost" data-act="import">Wczytaj kopię</button></div>
  <p class="muted small">Dane zapisują się w tej przeglądarce. W Ustawieniach możesz włączyć synchronizację z prywatnym repozytorium GitHub, aby mieć je na telefonie i komputerze.</p>
</section>`;
}

function renderPortfolio() {
  const root = $('#portfel-root');
  const active = activeTx(state.txs);
  renderPortfolio.onResize = null;
  if (!active.length) {
    root.innerHTML = emptyPortfolio() + contributionsCard() + dataCard();
    bindPortfolio(root);
    return;
  }
  const used = ACCOUNTS.filter((a) => active.some((t) => t.account === a));
  const accounts = used.length > 1 ? ['ALL', ...used] : used;
  if (!accounts.includes(state.ui.account)) state.ui.account = accounts[0];
  const acc = state.ui.account;
  const st = accountState(state.txs, D.prices, { account: acc, today: valuationDay() });
  const chart = chartView(st);

  root.innerHTML = `
  ${active.some((t) => t.demo) ? '<div class="banner info">Widzisz przykładowe dane – ceny i liczby jednostek są orientacyjne. <button class="link" data-act="clear-demo">Usuń przykładowe dane</button></div>' : ''}
  ${signalLate()}
  ${st.issues.length ? `<div class="banner warn">${st.issues.slice(0, 3).map(esc).join('<br>')}</div>` : ''}
  ${accounts.length > 1 ? `<div class="seg-scroll"><div class="seg" role="tablist">${accounts.map((a) => `<button data-acc="${a}" class="${a === acc ? 'on' : ''}">${ACCOUNT_LABELS[a]}</button>`).join('')}</div></div>` : ''}
  ${moneyCard(st, acc)}
  ${missingBox(st)}
  ${chartCard(chart, st)}
  ${holdingsCard(acc, st)}
  ${acc === 'ALL' || acc === 'ZWYKLE' ? taxCard() : ''}
  ${contributionsCard()}
  ${transactionsCard(acc, st.included)}
  ${dataCard()}`;

  const el = $('#chart', root);
  if (el) {
    const paint = () =>
      drawChart(el, {
        lines: chart.lines,
        format: chart.mode,
        onSelect: (from, to) => {
          Object.assign(state.ui, { range: 'CUSTOM', from, to });
          saveUi();
          renderPortfolio();
        },
      });
    paint();
    renderPortfolio.onResize = paint;
  }
  bindPortfolio(root);
}

// ---------- Ile mam na koncie ----------
// Pierwsza karta zakładki: cała kwota na rachunku (ETF-y i wolne środki), wynik i ile z tego czeka na zakup.
const ACCOUNT_WHERE = { ALL: 'na rachunkach GEM', IKE: 'na IKE', IKZE: 'na IKZE', OKI: 'na OKI', ZWYKLE: 'na koncie zwykłym' };

// Wolna gotówka tuż przed decyzją, gdy podgląd wskazuje inny rynek: fundusz kupiony teraz może iść zaraz do zamiany.
function beforeDecision(acc, fund) {
  const view = previewNow();
  const days = switchRisk(D.signal?.asset, view?.asset, todayIso(), D.nextDecision);
  if (days === null) return '';
  const when = days === 0 ? 'dziś, po zamknięciu giełdy w USA' : days === 1 ? 'jutro' : `za ${days} ${plural(days, 'dzień', 'dni', 'dni')}`;
  // IKE, IKZE i OKI są tylko w złotówkach: 0,5% za przewalutowanie przy zakupie i 0,5% przy sprzedaży.
  const abroad = acc !== 'ZWYKLE' && D.prices.instruments[fund || D.signal.ticker]?.currency !== 'PLN';
  const cost = abroad ? ` ${acc === 'ALL' ? 'Na IKE, IKZE i OKI' : `Na ${acc}`} to ok. 1% (dwa razy po 0,5% za przewalutowanie).` : '';
  return `<p class="small warn"><b>Zanim kupisz:</b> podgląd z ${dShort(view.date)} wskazuje ${esc((D.assetsLite[view.asset]?.name ?? view.asset).replace(/^./, (c) => c.toLowerCase()))}, a decyzja zapadnie ${when}. Jeśli sygnał się zmieni, fundusz kupiony teraz trzeba będzie od razu zamienić.${cost}</p>`;
}

// Roczny limit wpłat na rachunek (IKE, IKZE); pozostałe rachunki go nie mają.
function yearLimit(acc, year) {
  const lim = limitsFor(D.podatki, year);
  return acc === 'IKE' ? lim.ike : acc === 'IKZE' ? (state.settings.selfEmployed ? lim.ikzeFirma : lim.ikze) : null;
}

function moneyCard(st, acc) {
  const total = st.value;
  const cash = Math.max(0, st.cash);
  const part = (x) => (total > 0 ? Math.round((x / total) * 100) : 0);
  const flex = (x) => `flex:${((x / total) * 100).toFixed(2)}`;
  const year = Number(todayIso().slice(0, 4));
  const limit = yearLimit(acc, year);
  const paidIn = contributions(state.txs, year)[acc] ?? 0;
  const rows = [`<div><span>Wpłacono</span><b>${zl2(st.paid)}</b></div>`];
  if (Math.abs(st.income) >= 0.005) rows.push(`<div><span>Dywidendy i odsetki</span><b>${zl2(st.income)}</b></div>`);
  if (limit) rows.push(`<div><span>Limit wpłat ${year}</span><b>${zl2(paidIn)} z ${plnExactOpen(limit)}</b></div>`);
  // Kilka rachunków: każdy w osobnym wierszu, z przejściem do jego szczegółów.
  const each = acc === 'ALL' && st.accounts.length > 1
    ? st.accounts
        .map((a) => {
          const s = accountState(state.txs, D.prices, { account: a, today: valuationDay() });
          return `<button class="acc-row" data-acc="${a}"><span><b>${ACCOUNT_LABELS[a]}</b><small>ETF-y ${zl2(s.units)} · wolne środki ${zl2(Math.max(0, s.cash))}</small></span><span class="num"><b>${zl2(s.value)}</b><small class="${amountTone(s.gain)}">${zl2Signed(s.gain)}</small></span></button>`;
        })
        .join('')
    : '';
  const idle = cash >= 50 && part(cash) >= 5 && D.signal;
  const market = (D.signal?.market ?? '').replace(/^./, (c) => c.toLowerCase());
  const fund = acc === 'ALL' ? '' : signalTickerFor(acc);
  const own = fund ? st.positions.find((h) => h.ticker !== fund && matchesSignal(h.ticker))?.ticker : null;
  return `<section class="card money"><h2>Masz ${ACCOUNT_WHERE[acc]}</h2>
  <div class="money-val">${zl2(total)}</div>
  <div class="${tone(st.gain)}"><b>${zl2Signed(st.gain)}</b>${st.gainPct === null ? '' : ` (${gainPct(st.gainPct)} wpłat)`} <span class="muted small">zysk od pierwszej wpłaty</span></div>
  ${gapBox(st)}
  ${total > 0 ? `<div class="split" role="img" aria-label="ETF-y ${part(st.units)}%, wolne środki ${part(cash)}%">${st.units > 0 ? `<span class="s-inv" style="${flex(st.units)}"></span>` : ''}${cash > 0 ? `<span class="s-cash" style="${flex(cash)}"></span>` : ''}</div>` : ''}
  <div class="split-key"><div><span><i class="key s-inv"></i>W ETF-ach</span><b>${zl2(st.units)}</b><small>${part(st.units)}% ${acc === 'ALL' ? 'całości' : 'konta'}</small></div><div><span><i class="key s-cash"></i>Wolne środki</span><b>${zl2(cash)}</b><small>${st.checked ? `zgrane z XTB ${dShort(st.checked.date)}` : 'policzone z Twoich wpisów'}</small></div></div>
  <div class="money-rows">${rows.join('')}</div>
  ${each}
  <div class="row-btns"><button class="btn primary" data-new="wplata">+ Wpłata</button><button class="btn" data-new="kupno">+ Zakup</button><button class="btn" data-xtb="${acc}">Zgraj z XTB</button></div>
  ${idle ? `<p class="small muted">Strategia trzyma wszystkie pieniądze w funduszu z sygnału – teraz to ${esc(market)}${fund ? `: ${esc(fund)}${own ? ` albo Twój ${esc(own)}` : ''}` : ''}.${D.nextDecision && !signalStatus(D, todayIso()) ? ` Następna decyzja: ${dShort(D.nextDecision)}.` : ''}</p>${beforeDecision(acc, fund)}` : ''}
  ${freshLine()}</section>`;
}

// Zakup, na który według wpisów nie było pieniędzy: brakuje wpłaty, innego zakupu albo jednego i drugiego.
function missingBox(st) {
  return st.missing
    .slice(0, 3)
    .map((m) => `<div class="banner warn"><b>Czegoś brakuje w historii.</b> ${m.type === 'wyplata' ? 'Wypłata' : `Zakup ${esc(m.ticker ?? '')}`} z ${dShort(m.date)} – o ${zl2(m.amount)} więcej, niż według wpisów było wtedy ${ACCOUNT_WHERE[m.account]}. Na razie doliczam tę kwotę do wpłat, żeby nie zawyżać zysku. Porównaj wpisy z XTB, a pokażę, czego dokładnie brakuje.
      <div class="row-btns"><button class="btn small primary" data-xtb="${m.account}">Zgraj z XTB</button><button class="btn small" data-missing="${esc(`${m.account}|${m.date}|${m.amount}`)}">Dopisz wpłatę ${zl2(m.amount)}</button></div></div>`)
    .join('');
}

// W XTB jest inna kwota wolnych środków niż z wpisów: do wyjaśnienia zysk jest o tyle za niski albo za wysoki.
function gapBox(st) {
  return cashGaps(st)
    .map((g) => {
      const buy = g.type === 'kupno';
      const held = st.positions.some((h) => h.account === g.account);
      const why = !buy ? 'Jeśli to Twój przelew, dopisz go jako wpłatę.' : `Wygląda to na niezapisany zakup. ${held ? 'Przepisz z XTB liczbę jednostek funduszu, a go dopiszę.' : 'Dodaj go, a zysk się poprawi.'}`;
      const fix = !buy
        ? `<button class="btn small primary" data-missing="${esc(`${g.account}|${g.date}|${g.amount}`)}">Dopisz wpłatę ${zl2(g.amount)}</button>`
        : held
          ? `<button class="btn small primary" data-xtb="${g.account}">Zgraj z XTB</button>`
          : `<button class="btn small primary" data-new="kupno" data-for="${g.account}">+ Zakup</button>`;
      return `<div class="banner warn"><b>Zysk jest pewnie za ${buy ? 'niski' : 'wysoki'} o ok. ${zl2(g.amount)}.</b> ${dShort(g.date)} ${ACCOUNT_WHERE[g.account]} w XTB było o tyle ${buy ? 'mniej' : 'więcej'} wolnych środków, niż wynika z wpisów. ${why}
      <div class="row-btns">${fix}<button class="btn small" data-gap="${g.account}">${buy ? 'To koszty, nie zakup' : 'To odsetki, nie wpłata'}</button></div></div>`;
    })
    .join('');
}

// ---------- Wykres: stan konta albo stopa zwrotu ----------
function chartView(st) {
  const units = st.timeline.points;
  const mode = units.length ? state.ui.mode : 'pln';
  const pts = mode === 'pct' ? units : st.points;
  if (pts.length < 2) return null;
  const range = chartRange(pts, state.ui);
  const rows = pts.filter((p) => p.date >= range.from && p.date <= range.to);
  if (!rows.length) return null;
  const i0 = pts.indexOf(rows[0]);
  const last = rows.at(-1);
  const view = { mode, pts, range, canPct: units.length > 0 };
  if (mode === 'pct') {
    const from = i0 > 0 ? pts[i0 - 1] : { date: rows[0].date, index: 1 };
    view.stats = rangeStats(pts, range.from, range.to);
    view.lines = [{ name: 'Twój portfel', cls: 'main', points: [...(i0 > 0 ? [[from.date, 0]] : []), ...rows.map((p) => [p.date, p.index / from.index - 1])] }];
    for (const [k, l] of BENCHMARKS) if (state.ui.bench[k] && D.prices.benchmarks?.[k]?.length) view.lines.push({ name: l, cls: k, points: rebase(D.prices.benchmarks[k], from.date, range.to) });
  } else {
    const from = i0 > 0 ? pts[i0 - 1] : { value: 0, paid: 0 };
    const paid = last.paid - from.paid;
    view.money = { start: from.value, paid, gain: last.value - from.value - paid, end: last.value };
    view.lines = [
      { name: 'Stan konta', cls: 'main', area: true, points: rows.map((p) => [p.date, p.value]) },
      { name: 'Wpłacono', cls: 'invested', points: rows.map((p) => [p.date, p.paid]) },
    ];
  }
  return view;
}
const BENCHMARKS = [['gem', 'Model GEM'], ['sp500', 'S&P 500 w PLN']];

function chartCard(view, st) {
  if (!view) return '';
  const { mode, pts, range, stats, money } = view;
  const days = `${dShort(range.from)} – ${dShort(range.to)}`;
  const [first, last] = [pts[0].date, pts.at(-1).date];
  const box = (label, value, cls = '') => `<div><span>${label}</span><b class="${cls}">${value}</b></div>`;
  // Ten sam procent co przy funduszach w XTB: zysk z posiadanych jednostek względem kosztu ich zakupu.
  const held = st.positions.filter((h) => h.gain !== null);
  const cost = held.reduce((s, h) => s + h.cost, 0);
  const asXtb = st.accounts.length === 1 && cost > 0 ? held.reduce((s, h) => s + h.gain, 0) / cost : null;
  return `<section class="card">
    <div class="card-head"><h2>Wykres</h2>${view.canPct ? `<div class="seg small">${[['pln', 'Stan konta'], ['pct', 'Stopa zwrotu']].map(([k, l]) => `<button data-mode="${k}" class="${mode === k ? 'on' : ''}">${l}</button>`).join('')}</div>` : ''}</div>
    <div class="chips scroll" role="group" aria-label="Zakres">${PRESETS.map(([k, l]) => `<button class="chip-btn ${state.ui.range === k ? 'on' : ''}" data-range="${k}">${l}</button>`).join('')}</div>
    <div class="dates"><label>Od <input type="date" id="r-from" value="${range.from}" min="${first}" max="${last}"></label><label>Do <input type="date" id="r-to" value="${range.to}" min="${first}" max="${last}"></label></div>
    ${mode === 'pct' ? `<div class="chips legend"><span class="leg-you small muted"><i class="sw"></i>Twój portfel</span>${BENCHMARKS.map(([k, l]) => `<button class="chip-btn bench-${k} ${state.ui.bench[k] ? 'on' : ''}" data-bench="${k}" ${D.prices.benchmarks?.[k]?.length ? '' : 'disabled'}><i class="sw ${k}"></i>${l}</button>`).join('')}</div>` : '<p class="small muted"><i class="sw"></i>Stan konta &nbsp; <i class="sw invested"></i>Wpłacono</p>'}
    <div id="chart" class="chart"></div>
    <p class="muted small hint">Przesuń palcem lub myszą po wykresie, aby zobaczyć wartości.<span class="mouse"> Przeciągnij myszą, aby zaznaczyć okres.</span></p>
    ${range.full ? '' : `<p class="small">Liczby poniżej są tylko z okresu <b>${days}</b>.${money ? ` Od pierwszej wpłaty: <b class="${amountTone(st.gain)}">${zl2Signed(st.gain)}</b>.` : ''} <button class="link" data-range="MAX">Pokaż całość</button></p>`}
    ${money ? `<div class="stats">${box(range.full ? 'Zysk od pierwszej wpłaty' : 'Zysk w tym okresie', zl2Signed(money.gain), amountTone(money.gain))}${box('Wpłaty w okresie', zl2(money.paid))}${box('Na początku', zl2(money.start))}${box('Na końcu', zl2(money.end))}</div><p class="muted small">${range.full ? `Okres: ${days}. ` : ''}Stan konta to ETF-y i wolne środki razem. Odstęp między liniami to Twój zysk.</p>` : ''}
    ${stats ? `<div class="stats">${box('Stopa zwrotu (TWR)', pct(stats.twr), tone(stats.twr))}${box('Rocznie', stats.annualized === null ? 'po roku' : pct(stats.annualized))}${box('Maks. obsunięcie', pct(stats.maxDrawdown), stats.maxDrawdown < 0 ? 'neg' : '')}${box('Zysk na ETF-ach', zl2Signed(stats.gain), amountTone(stats.gain))}${box('ETF-y na początku', zl2(stats.startValue))}${box('Dokupiono netto', zl2Signed(stats.flows))}</div><p class="muted small">${range.full ? `Okres: ${days}. ` : ''}Stopa ważona czasem (TWR) dotyczy pieniędzy w ETF-ach i pomija wpływ dopłat, więc można ją porównać z rynkiem. Procent w XTB jest inny: to zysk podzielony przez koszt zakupu${asXtb === null ? '' : ` (teraz ${gainPct(asXtb)})`}, więc wpływa na niego też to, kiedy i za ile dokupujesz.</p>` : ''}
  </section>`;
}

// Jak liczę wartość funduszy, które są na koncie, i o ile może się różnić od XTB.
function pricingNotes(list) {
  const some = (test) => list.some((h) => test(h, D.prices.instruments[h.ticker] ?? {}));
  const quoted = (i) => i.quotes?.length > 0;
  return [
    some((h) => exchangeFee(h.account, h.currency) > 0) && 'Wartość funduszu w euro, dolarach czy funtach jest już po odjęciu 0,5%, które XTB pobierze za przewalutowanie przy sprzedaży. Tak samo pokazuje ją XTB.',
    some((h, i) => h.currency === 'PLN' && quoted(i)) && 'Fundusze i akcje w złotówkach liczę po ostatnim kursie z GPW. Nic od niego nie odejmuję, bo przy sprzedaży nie ma przewalutowania. Kurs jest opóźniony o co najmniej 15 minut, więc XTB może pokazywać trochę inną wartość. Możesz ją przepisać w „Zgraj z XTB” – zostanie do następnego kursu.',
    some((h, i) => i.est && !quoted(i)) && 'Notowań z Xetry, Amsterdamu i Londynu nie ma za darmo, dlatego cenę na zamknięciu tych giełd liczę z ETF-u z USA na ten sam indeks. Od ceny w XTB różni się zwykle o mniej niż 0,3%, a w czasie sesji bywa, że bardziej. Jeśli różnica jest większa, przepisz wartość funduszu w „Zgraj z XTB” po 18:00.',
    some((h, i) => !i.est && !quoted(i)) && 'Dla funduszy bez notowań biorę ostatnią cenę z Twojego wpisu i przesuwam ją o zmianę indeksu i kursu walut. Żeby wycena zgadzała się z XTB, dodaj czasem wpis „Wycena” z ceną z aplikacji.',
  ].filter(Boolean).map((text) => `<p class="muted small">${text}</p>`).join('');
}

// Zysk w ostatnim wierszu to ta sama kwota co na pierwszej karcie: suma wszystkich wierszy.
function holdingsCard(acc, st) {
  const list = st.positions;
  if (!list.length) return '';
  const cash = Math.max(0, st.cash);
  const share = (x) => (st.value > 0 && Number.isFinite(x) ? `${Math.round((x / st.value) * 100)}%` : '');
  const rows = list
    .map((h) => {
      const ok = matchesSignal(h.ticker);
      const target = signalTickerFor(h.account);
      return `<tr><td><b>${esc(h.ticker)}</b>${acc === 'ALL' ? ` <span class="tag">${esc(ACCOUNT_LABELS[h.account])}</span>` : ''}<div class="muted small">${esc(tickerName(h.ticker))}</div><div class="small">${qtyText(h.quantity)} × ${h.price === null ? 'brak ceny' : `${NF2.format(h.price)} ${esc(h.currency)}`}</div><div class="muted small">${esc(priceNote(h.ticker))}</div>${target ? `<div class="small ${ok ? 'pos' : 'warn'}">${ok ? '✓ zgodne z sygnałem' : `sygnał GEM: ${esc(target)}`}</div>` : ''}</td><td class="num">${zl2(h.value)}<div class="muted small">${share(h.value)}</div></td><td class="num ${tone(h.gain)}">${zl2Signed(h.gain)}<div class="small">${gainPct(h.gainPct)} kosztu</div></td></tr>`;
    })
    .join('');
  const cashRow = cash > 0.004 ? `<tr><td><b>Wolne środki</b><div class="muted small">gotówka na rachunku</div></td><td class="num">${zl2(cash)}<div class="muted small">${share(cash)}</div></td><td></td></tr>` : '';
  const other = (x, name, note) => (Math.abs(x) < 0.005 ? '' : `<tr><td><b>${name}</b><div class="muted small">${note}</div></td><td></td><td class="num ${amountTone(x)}">${zl2Signed(x)}</td></tr>`);
  const rest = [
    other(st.closed, 'Sprzedane jednostki', 'zysk ze sprzedaży'),
    other(st.income, 'Dywidendy i odsetki', 'dopisane przez brokera'),
    other(st.adjusted, 'Różnica w wolnych środkach', `w XTB było ${st.adjusted < 0 ? 'mniej' : 'więcej'}, niż wynika z wpisów`),
  ].join('');
  const total = `<tr class="sum"><td><b>Razem</b></td><td class="num">${zl2(st.value)}</td><td class="num ${tone(st.gain)}">${zl2Signed(st.gain)}${st.gainPct === null ? '' : `<div class="small">${gainPct(st.gainPct)} wpłat</div>`}</td></tr>`;
  return `<section class="card"><h2>Co jest na koncie</h2><div class="tbl-wrap"><table><thead><tr><th>Pozycja</th><th class="num">Wartość</th><th class="num">Zysk</th></tr></thead><tbody>${rows}${cashRow}${rest}${total}</tbody></table></div><p class="muted small">Procent przy funduszu jest od kosztu zakupu, tak jak w XTB. W wierszu „Razem” – od wszystkich wpłat, także tych, które czekają na zakup.</p>${pricingNotes(list)}</section>`;
}

function taxCard() {
  const today = valuationDay();
  const year = today.slice(0, 4);
  const r = realizedGains(state.txs, D.prices.fx);
  const hasRegular = activeTx(state.txs).some((t) => t.account === 'ZWYKLE' && (t.type === 'kupno' || t.type === 'sprzedaz'));
  if (!hasRegular) return '';
  const y = r.byYear[year] ?? { revenue: 0, costs: 0, income: 0, tax: 0 };
  const h = harvestCandidates(state.txs, D.prices, today);
  const years = Object.entries(r.byYear).sort((a, b) => (a[0] < b[0] ? 1 : -1));
  return `<section class="card"><h2>Podatek – konto zwykłe (${year})</h2>
  <div class="stats">
    <div><span>Przychód</span><b>${pln(y.revenue)}</b></div>
    <div><span>Koszty</span><b>${pln(y.costs)}</b></div>
    <div><span>Dochód / strata</span><b class="${amountTone(y.income)}">${plnSigned(y.income)}</b></div>
    <div><span>Szacowany podatek 19%</span><b>${pln(y.tax)}</b></div>
  </div>
  ${h.candidates.length && h.ytdIncome > 0 ? `<div class="banner info"><b>Możesz obniżyć podatek o ok. ${pln(h.potentialSaving)}.</b> ${h.candidates.map((c) => `${esc(c.ticker)}: strata ${pln(c.loss)}`).join(', ')}. Sprzedaż przed końcem roku zrealizuje stratę, a ponowny zakup jest w Polsce dozwolony od razu. Rozliczenie trwa 2 sesje, więc zrób to najpóźniej kilka dni przed 31 grudnia.</div>` : ''}
  ${years.length > 1 ? `<details><summary>Poprzednie lata</summary><table><tbody>${years.map(([yy, v]) => `<tr><td>${yy}</td><td class="num ${amountTone(v.income)}">${plnSigned(v.income)}</td><td class="num">${pln(v.tax)}</td></tr>`).join('')}</tbody></table></details>` : ''}
  ${r.issues.length ? `<p class="small warn">${r.issues.slice(0, 3).map((x) => esc(covered() ? x.replace(/[\d.]+(?= jedn\.)/, DOTS) : x)).join('<br>')}</p>` : ''}
  <p class="muted small">Liczone jak w PIT-38: kolejka FIFO, kurs średni NBP z dnia roboczego przed transakcją, prowizje w kosztach. To szacunek. Wiążący jest PIT-8C od brokera. Strata z danego roku obniża dochody z kolejnych 5 lat (maks. 50% straty w jednym roku albo jednorazowo do 5 mln zł).</p></section>`;
}

function contributionsCard() {
  const year = Number(todayIso().slice(0, 4));
  const used = contributions(state.txs, year);
  const lim = limitsFor(D.podatki, year);
  const ikzeLimit = state.settings.selfEmployed ? lim.ikzeFirma : lim.ikze;
  // Pasek i „Zostało” przy znanym limicie zdradzałyby wpłaty, więc przy zakrytych kwotach ich nie ma.
  const row = (name, v, max, note = '') => `<div class="limit"><div class="limit-row"><b>${name}</b><span>${plnExact(v)} z ${plnExactOpen(max)}</span></div>${covered() ? '' : `<div class="meter"><span style="width:${Math.min(100, (v / max) * 100)}%"></span></div><div class="muted small">Zostało ${plnExact(Math.max(0, max - v))}${note}</div>`}</div>`;
  return `<section class="card"><h2>Limity ${year}</h2>
  ${row('IKE', used.IKE, lim.ike)}
  ${row('IKZE', used.IKZE, ikzeLimit, ` · szacowany zwrot podatku z tegorocznych wpłat: <b>${pln(used.IKZE * taxRate())}</b>`)}
  ${lim.exact ? '' : `<p class="small warn">Brak limitów na ${year} r. w konfiguracji – pokazuję limity z ${lim.year} r.</p>`}
  <p class="muted small">Liczone z wpisów „Wpłata” w Twoim dzienniku. Limit dotyczy wpłat, nie zysków. Niewykorzystany limit przepada 31 grudnia.</p></section>`;
}

function transactionsCard(acc, included) {
  const list = sortTx(txsFor(acc), included).reverse();
  const groups = new Map();
  for (const t of list) {
    const k = t.date.slice(0, 7);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(t);
  }
  const fx = D.prices.fx;
  const CHIP = { ...TX_LABELS, dywidenda: 'Dywidenda' };
  const item = (t) => {
    const trade = t.type === 'kupno' || t.type === 'sprzedaz';
    const cash = trade ? tradeTotal(t, fx) : t.amountPLN;
    // Z perspektywy gotówki na rachunku: kupno i wypłata zmniejszają ją, sprzedaż, wpłata i dywidenda zwiększają.
    const sign = t.type === 'gotowka' ? '' : t.type === 'kupno' || t.type === 'wyplata' ? '−' : '+';
    const detail = trade
      ? `${qtyText(t.quantity)} × ${NF2.format(t.price)} ${esc(t.currency)}`
      : { wycena: `cena ${NF2.format(t.price ?? 0)} ${esc(t.currency)}`, wplata: 'przelew na rachunek', wyplata: 'przelew z rachunku', dywidenda: t.ticker ? 'dywidenda z funduszu' : 'dywidenda albo odsetki', gotowka: 'stan przepisany z XTB' }[t.type];
    return `<button class="tx" data-edit="${esc(t.id)}"><span class="tx-type t-${t.type}">${CHIP[t.type]}</span><span class="tx-main"><b>${esc(t.ticker || ACCOUNT_LABELS[t.account])}</b>${t.ticker ? ` <span class="tag">${esc(ACCOUNT_LABELS[t.account])}</span>` : ''}<small>${detail}${t.note ? ` · ${esc(t.note)}` : ''}</small></span><span class="tx-amt">${t.type === 'wycena' ? '' : Number.isFinite(cash) ? `${sign}${zl2(cash)}` : '–'}<small>${dShort(t.date)}</small></span></button>`;
  };
  return `<section class="card"><div class="card-head"><h2>Historia transakcji</h2><button class="btn primary small" data-act="add">+ Dodaj</button></div>
  ${[...groups].map(([m, txs]) => `<div class="tx-month">${MONTHS_FULL[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}</div>${txs.map(item).join('')}`).join('') || '<p class="muted">Brak transakcji dla tego rachunku.</p>'}
  </section>`;
}

// ---------- Rynki → Instrumenty ----------
// Wyszukiwarka akcji i ETF-ów z oferty XTB (cena i źródło wyceny) oraz porównanie funduszy ING TFI (np. z PPE).
let instrumentsMounted = false;
function renderInstruments() {
  const root = $('#instrumenty-root');
  if (!root || instrumentsMounted) return;
  instrumentsMounted = true;
  root.innerHTML = libraryCard() + bondsCard() + fundsCard() + goldCard() + cryptoCard();
  mountLibrary(root);
  mountBonds(root);
  mountFunds(root);
  mountGold(root);
  mountCrypto(root);
  root.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-act="lib-add"]');
    if (!b) return;
    const known = Boolean(D.instruments[b.dataset.sym]);
    location.hash = 'portfel';
    openTxDialog(null, { ticker: b.dataset.sym, currency: b.dataset.cur, name: known ? undefined : b.dataset.name });
  });
}

function fundsCard() {
  return `<section class="card" id="funds-card"><div class="card-head"><h2>Fundusze ING TFI (PPE, PPK, IKE)</h2><label class="small">Kategoria jednostek <select id="fund-cat"></select></label></div>
  <div id="funds-body"><p class="muted small">Ładowanie wycen…</p></div>
  <p class="meta">Wyceny jednostek z ING TFI, aktualizowane w dni robocze. W PPE kategoria jednostek zależy od umowy pracodawcy (zwykle E, F, S, T lub W) – sprawdzisz ją w serwisie ING TFI24. Swoje fundusze z PPE dodasz w Finansach: konto inwestycyjne → Aktywa → „+ Fundusz ING TFI (PPE)”. Wyniki z przeszłości nie gwarantują przyszłych.</p></section>`;
}

const FUND_CAT_KEY = 'gem.fundCategory';
async function mountFunds(root) {
  const body = $('#funds-body', root);
  const sel = $('#fund-cat', root);
  const data = await instLoadFunds();
  if (!data?.funds?.length) {
    body.innerHTML = '<p class="muted small">Wyceny funduszy pojawią się po najbliższej aktualizacji aplikacji.</p>';
    sel.hidden = true;
    return;
  }
  const order = [...FUND_PPE_CATEGORIES, 'A', 'K', 'I'];
  const cats = [...new Set(data.funds.flatMap((f) => f.cats))].sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99) || a.localeCompare(b));
  let saved = 'E';
  try {
    saved = localStorage.getItem(FUND_CAT_KEY) || 'E';
  } catch {
    // brak dostępu do pamięci przeglądarki – zostaje kategoria E
  }
  sel.innerHTML = cats.map((c) => `<option value="${esc(c)}" ${c === saved ? 'selected' : ''}>${esc(c)} – ${esc(data.categories?.[c] ?? '')}</option>`).join('');
  const draw = () => {
    const c = sel.value;
    const list = data.funds.filter((f) => f.cats.includes(c)).sort((x, y) => FUND_TYPE_ORDER.indexOf(x.type) - FUND_TYPE_ORDER.indexOf(y.type) || x.name.localeCompare(y.name, 'pl'));
    const types = [...new Set(list.map((f) => f.type))];
    const cell = (x) => `<td class="num ${Number.isFinite(x) ? (x >= 0 ? 'pos' : 'neg') : ''}">${Number.isFinite(x) ? pct(x) : '–'}</td>`;
    body.innerHTML = `<div class="tbl-wrap"><table class="fund-tbl"><thead><tr><th>Fundusz</th><th class="num">Jednostka</th><th class="num opt">1 mies.</th><th class="num">12 mies.</th><th class="num opt">Od 1.01</th><th class="num">5 lat</th></tr></thead><tbody>${types
      .map((t) => `<tr class="grp"><td colspan="6">${esc(t.charAt(0).toUpperCase() + t.slice(1))}</td></tr>${list
        .filter((f) => f.type === t)
        .map((f) => {
          const last = fundQuotes(data, fundSymbol(f.id, c)).at(-1);
          const r = f.ret?.[c] ?? {};
          return `<tr><td>${f.url ? `<a href="${esc(f.url)}" target="_blank" rel="noopener">${esc(f.name)}</a>` : esc(f.name)}<div class="small muted">${esc(f.umbrella)} · ryzyko ${esc(f.risk ?? '–')}/7</div></td><td class="num">${last ? NF2.format(last[1]) : '–'}</td>${cell(r['1M']).replace('<td class="num', '<td class="num opt')}${cell(r['12M'])}${cell(r.YTD).replace('<td class="num', '<td class="num opt')}${cell(r['60M'])}</tr>`;
        })
        .join('')}`)
      .join('')}</tbody></table></div><p class="small muted">Wyceny z ${data.asOf ? dShort(data.asOf) : '–'} (${list.length} ${list.length === 1 ? 'fundusz' : list.length % 10 >= 2 && list.length % 10 <= 4 && (list.length % 100 < 12 || list.length % 100 > 14) ? 'fundusze' : 'funduszy'} w kategorii ${esc(c)}).</p>`;
  };
  sel.addEventListener('change', () => {
    try {
      localStorage.setItem(FUND_CAT_KEY, sel.value);
    } catch {
      // ustawienie tylko na tę sesję
    }
    draw();
  });
  draw();
}

// ---------- Obligacje skarbowe, złoto i kryptowaluty (dane z data/obligacje.js, data/zloto.js, data/krypto.js) ----------
const pctPlain = (x) => `${NF2.format(x).replace(/,00$/, '')}%`;
const signedCell = (x) => `<td class="num ${Number.isFinite(x) ? (x >= 0 ? 'pos' : 'neg') : ''}">${Number.isFinite(x) ? pct(x) : '–'}</td>`;

function bondsCard() {
  return `<section class="card" id="bonds-card"><h2>Obligacje skarbowe</h2>
  <div id="bonds-body"><p class="muted small">Ładowanie oferty…</p></div>
  <p class="meta">Oferta z obligacjeskarbowe.pl zmienia się co miesiąc. Obligacje indeksowane (COI, ROS, EDO, ROD) od 2. roku mają oprocentowanie: inflacja z GUS + marża, a zmiennoprocentowe (ROR, DOR): stopa referencyjna NBP + marża. Swoje obligacje dodasz w Finansach: konto → Aktywa → „+ Obligacje skarbowe” – aplikacja policzy odsetki, wypłaty i kwotę przy wcześniejszym wykupie.</p></section>`;
}

async function mountBonds(root) {
  const body = $('#bonds-body', root);
  const data = await assetLoadBonds();
  if (!data?.offer?.length) {
    body.innerHTML = '<p class="muted small">Oferta obligacji pojawi się po najbliższej aktualizacji aplikacji.</p>';
    return;
  }
  const cpi = data.cpi?.at(-1);
  const ref = data.ref?.at(-1);
  const order = Object.keys(BOND_TYPES);
  const rows = data.offer
    .map((code) => ({ code, s: data.series[code] }))
    .filter((x) => x.s && BOND_TYPES[x.s.type])
    .sort((a, b) => order.indexOf(a.s.type) - order.indexOf(b.s.type))
    .map(({ code, s }) => {
      const t = BOND_TYPES[s.type];
      const term = t.months < 12 ? `${t.months} mies.` : t.months === 12 ? '1 rok' : t.months < 60 ? `${t.months / 12} lata` : `${t.months / 12} lat`;
      const base = t.kind === 'inflacja' ? cpi?.[1] : t.kind === 'nbp' ? ref?.[1] : null;
      const later = t.kind === 'stale' ? 'stałe' : `${t.kind === 'inflacja' ? 'inflacja' : 'stopa NBP'} + ${pctPlain(s.margin ?? 0)}${Number.isFinite(base) ? `<div class="small muted">dziś ok. ${pctPlain(Math.max(0, base) + (s.margin ?? 0))}</div>` : ''}`;
      const payout = t.pay ? (t.step === 1 ? 'co miesiąc' : 'co rok') : t.cap ? 'dopisywane co rok, wypłata przy wykupie' : 'przy wykupie';
      return `<tr><td><b>${esc(code)}</b><div class="small muted">${esc(t.name.split(' – ')[1] ?? t.name)}</div></td><td class="num">${esc(term)}</td><td class="num"><b>${pctPlain(s.rate1)}</b>${t.step === 1 ? '<div class="small muted">1. miesiąc</div>' : ''}</td><td class="num brk">${later}</td><td class="opt">${esc(payout)}</td><td class="num opt">${s.fee > 0 ? `${NF2.format(s.fee)} zł` : '–'}</td></tr>`;
    })
    .join('');
  body.innerHTML = `<div class="tbl-wrap"><table class="fund-tbl"><thead><tr><th>Seria</th><th class="num">Na ile</th><th class="num">1. rok</th><th class="num">Potem</th><th class="opt">Odsetki</th><th class="num opt">Opłata za wcześniejszy wykup</th></tr></thead><tbody>${rows}</tbody></table></div>
  <p class="small muted">Oferta na ${esc(data.offerMonth ? `${MONTHS_FULL[Number(data.offerMonth.slice(5, 7)) - 1]} ${data.offerMonth.slice(0, 4)}` : '–')}.${cpi ? ` Inflacja r/r (GUS): ${pctPlain(cpi[1])} za ${esc(`${MONTHS_FULL[Number(cpi[0].slice(5, 7)) - 1]} ${cpi[0].slice(0, 4)}`)}.` : ''}${ref ? ` Stopa referencyjna NBP: ${pctPlain(ref[1])} (od ${dShort(ref[0])}).` : ''} „Dziś ok.” – oprocentowanie od 2. okresu przy obecnej inflacji lub stopie NBP; w Twoim 2. roku zależy od inflacji z tamtego czasu. Obligacje rodzinne (ROS, ROD) są dla osób pobierających 800+.</p>`;
}

function goldCard() {
  return `<section class="card" id="gold-card"><h2>Złoto</h2><div id="gold-body"><p class="muted small">Ładowanie…</p></div>
  <p class="meta">Cena 1 g złota w próbie 1000 wyliczana przez NBP w dni robocze. To cena referencyjna: mennice skupują zwykle kilka procent taniej, a sprzedają drożej. Monety bulionowe 1 oz zawierają 31,1 g czystego złota. Swoje złoto dodasz w Finansach: konto → Aktywa → „+ Złoto”.</p></section>`;
}

async function mountGold(root) {
  const body = $('#gold-body', root);
  const data = await assetLoadGold();
  const p = data?.prices ?? [];
  if (!p.length) {
    body.innerHTML = '<p class="muted small">Cena złota pojawi się po najbliższej aktualizacji aplikacji.</p>';
    return;
  }
  PAGE.gold = data;
  applyLive();
  const draw = () => drawGold(body, p);
  draw();
  redraws.push(draw);
}

function drawGold(body, p) {
  const last = p.at(-1);
  const at = (iso) => {
    let found = null;
    for (const x of p) {
      if (x[0] <= iso) found = x;
      else break;
    }
    return found;
  };
  const back = (months) => {
    const d = new Date(`${last[0]}T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() - months);
    return at(d.toISOString().slice(0, 10));
  };
  const ch = (x) => (x ? last[1] / x[1] - 1 : null);
  const ytd = at(`${Number(last[0].slice(0, 4)) - 1}-12-31`);
  const rows = [
    ['1 g', 1],
    ['moneta 1 oz (31,1 g)', OZ_GRAMS],
    ['sztabka 10 g', 10],
    ['sztabka 100 g', 100],
  ];
  body.innerHTML = `<p>1 g złota: <b>${NF2.format(last[1])} zł</b> <span class="muted">(NBP, ${dShort(last[0])})</span></p>
  <div class="tbl-wrap"><table class="fund-tbl"><thead><tr><th>Wyrób</th><th class="num">Wartość wg NBP</th></tr></thead><tbody>${rows.map(([n, g]) => `<tr><td>${esc(n)}</td><td class="num">${NF2.format(g * last[1])} zł</td></tr>`).join('')}</tbody></table></div>
  <div class="tbl-wrap"><table class="fund-tbl"><thead><tr><th class="num">1 mies.</th><th class="num">Od 1.01</th><th class="num">12 mies.</th><th class="num">5 lat</th></tr></thead><tbody><tr>${[ch(back(1)), ch(ytd), ch(back(12)), ch(back(60))].map(signedCell).join('')}</tr></tbody></table></div>`;
}

function cryptoCard() {
  return `<section class="card" id="crypto-card"><div class="card-head"><h2>Kryptowaluty</h2><input type="search" id="crypto-q" class="crypto-q" placeholder="Szukaj: BTC, Ethereum…" aria-label="Szukaj kryptowaluty"></div>
  <div id="crypto-body"><p class="muted small">Ładowanie kursów…</p></div>
  <p class="meta">Kursy w złotych z CoinGecko, odświeżane w ciągu dnia (100 największych kryptowalut). Kryptowaluty są bardzo zmienne – w skrajnych przypadkach można stracić większość wpłaconych pieniędzy. Swoje kryptowaluty dodasz w Finansach: konto → Aktywa → „+ Kryptowaluta”.</p></section>`;
}

async function mountCrypto(root) {
  const body = $('#crypto-body', root);
  const q = $('#crypto-q', root);
  const data = await assetLoadCrypto();
  if (!data?.coins?.length) {
    body.innerHTML = '<p class="muted small">Kursy kryptowalut pojawią się po najbliższej aktualizacji aplikacji.</p>';
    q.hidden = true;
    return;
  }
  PAGE.crypto = data;
  applyLive();
  let all = false;
  const price = (x) => (x >= 1 ? NF2.format(x) : String(Number(x.toPrecision(3))).replace('.', ','));
  const draw = () => {
    const query = q.value.trim();
    const list = query ? cryptoSearch(data, query, 30) : data.coins.slice(0, all ? data.coins.length : 15);
    body.innerHTML = `<div class="tbl-wrap"><table class="fund-tbl"><thead><tr><th>Kryptowaluta</th><th class="num">Kurs</th><th class="num">24 h</th><th class="num opt">7 dni</th><th class="num">30 dni</th><th class="num opt">1 rok</th></tr></thead><tbody>${list
      .map((c) => {
        const last = cryptoQuotes(data, c.id).at(-1);
        return `<tr><td><b>${esc(c.symbol)}</b> ${esc(c.name)}<div class="small muted">#${esc(c.rank ?? '–')}</div></td><td class="num">${last ? `${price(last[1])} zł` : '–'}</td>${signedCell(c.ch?.d1)}${signedCell(c.ch?.d7).replace('<td class="num', '<td class="num opt')}${signedCell(c.ch?.d30)}${signedCell(c.ch?.y1).replace('<td class="num', '<td class="num opt')}</tr>`;
      })
      .join('') || '<tr><td colspan="6" class="muted">Brak wyników.</td></tr>'}</tbody></table></div>
    <p class="small muted">${liveFreshness(liveData)?.crypto ? `Kursy: ${esc(liveFreshness(liveData).crypto)}` : `Kursy z ${data.asOf ? dShort(data.asOf) : '–'}`}.${!query && !all && data.coins.length > 15 ? ` <button type="button" class="link small" id="crypto-all">Pokaż wszystkie (${data.coins.length})</button>` : ''}</p>`;
    $('#crypto-all', body)?.addEventListener('click', () => {
      all = true;
      draw();
    });
  };
  q.addEventListener('input', draw);
  draw();
  redraws.push(draw);
}

// Karta wyszukiwarki: dowolna akcja lub ETF z oferty XTB, ostatni kurs i źródło wyceny, lista obserwowanych.
function libraryCard() {
  const edit = D.library?.editUrl;
  return `<section class="card" id="lib-card"><h2>Instrumenty XTB</h2>
  <p class="small muted">Wyszukaj dowolną akcję lub ETF z oferty XTB i sprawdź, skąd aplikacja weźmie jego cenę. Akcje i ETF-y z GPW mają kurs z giełdy (w czasie sesji co ok. pół godziny, z opóźnieniem 15 minut), ETF-y strategii GEM z innych giełd i popularne ETF-y UCITS – wycenę według indeksu, a akcje z USA – kurs po dopisaniu do listy obserwowanych. Instrument dodasz do portfela GEM albo – w Finansach – do konta inwestycyjnego (Aktywa).</p>
  <div id="lib-picker"></div><div id="lib-detail"></div>
  <div id="lib-watch" class="small"></div>
  <p class="small">${edit ? `<a href="${esc(edit)}" target="_blank" rel="noopener">Edytuj listę obserwowanych na GitHubie</a> (plik config/obserwowane.txt, ceny od następnej aktualizacji).` : 'Lista obserwowanych: plik config/obserwowane.txt w repozytorium.'}</p>
  </section>`;
}

function mountLibrary(root) {
  const host = $('#lib-picker', root);
  if (!host) return;
  const extra = () => Object.entries(D.instruments).map(([symbol, i]) => ({ symbol, name: i.name, currency: i.currency }));
  host.append(instPicker({ onPick: (it) => showLibDetail(it), extra }));
  needLibrary().then((data) => {
    const el = $('#lib-watch', root);
    if (!el || !data) return;
    const draw = () => {
      const rows = (data.watchlist ?? []).map((s) => {
        const q = data.quotes?.[s]?.at(-1);
        return `<b>${esc(s)}</b>${q ? ` ${NF2.format(q[1])} (${dShort(q[0])})` : ' – brak notowań'}`;
      });
      const gpw = data.liveGpw;
      const when = gpw ? `${dShort(gpw.date)}${gpw.final ? '' : `, ${gpw.at}`}` : data.gpwDate ? dShort(data.gpwDate) : '–';
      el.innerHTML = `<p class="muted">Notowania GPW: ${when}.${rows.length ? ` Obserwowane: ${rows.join(' · ')}.` : ' Lista obserwowanych jest pusta.'}</p>`;
      if (libShown) showLibDetail(libShown);
    };
    draw();
    redraws.push(draw);
  });
}

let libShown = null; // instrument otwarty w wyszukiwarce
async function showLibDetail(it) {
  const el = $('#lib-detail');
  if (!el) return;
  libShown = it;
  await needLibrary();
  const own = D.prices.instruments[it.symbol] && !D.prices.instruments[it.symbol].library ? D.prices.instruments[it.symbol] : null;
  const entry = own ?? instEntry(libraryData, it.symbol, it.currency, D.prices.fx);
  const last = instLastPrice(entry);
  const source = own ? `fundusz strategii GEM – ${last || own.est ? fundPriceNote(own) : `cena z Twojego wpisu przesunięta o zmianę indeksu (ETF ${own.proxy ?? '–'})`}` : instExpectedSource(it, libraryData, D.prices.fx);
  const pence = instPenceHint(it);
  el.innerHTML = `<div class="inst-picked"><b>${esc(it.symbol)}</b> ${esc(it.name)}<br><span class="muted">${esc([it.isin, it.marketName, it.currency, it.type === 'E' ? 'ETF/ETC' : it.type === 'A' ? 'akcje' : ''].filter(Boolean).join(' · '))}${it.closeOnly ? ' · tylko zamknięcie pozycji' : ''}</span>
  ${last ? `<br>Ostatni kurs: <b>${NF2.format(last[1])} ${esc(it.currency)}</b> (${dShort(last[0])})` : own?.est ? `<br>Cena: ok. <b>${NF2.format(own.series.at(-1)[1])} ${esc(it.currency)}</b>` : ''}
  <br><span class="muted">Wycena: ${esc(source)}</span>${pence ? `<br><span class="warn">${esc(pence)}</span>` : ''}
  <div class="row-btns" style="margin-top:8px"><button class="btn small" type="button" data-act="lib-add" data-sym="${esc(it.symbol)}" data-cur="${esc(it.currency)}" data-name="${esc(it.name)}">Dodaj do portfela GEM</button></div></div>`;
}

function dataCard() {
  const n = activeTx(state.txs).length;
  const s = state.sync;
  return `<section class="card"><h2>Twoje dane</h2>
  <p class="small">${n} ${plural(n, 'wpis zapisany', 'wpisy zapisane', 'wpisów zapisanych')} w tej przeglądarce.${s?.token ? ` Synchronizacja z <b>${esc(s.repo)}</b>${s.lastSync ? `, ostatnio ${new Date(s.lastSync).toLocaleString('pl-PL')}` : ''}.` : ' Synchronizacja wyłączona.'}</p>
  <div class="row-btns"><button class="btn" data-act="export-json">Eksportuj kopię (JSON)</button><button class="btn" data-act="export-csv">Eksportuj CSV</button><button class="btn" data-act="import">Wczytaj kopię</button>${s?.token ? '<button class="btn" data-act="sync">Synchronizuj teraz</button>' : '<button class="btn" data-act="settings">Włącz synchronizację</button>'}</div>
  <input type="file" id="import-file" accept="application/json,.json" hidden>
  <details class="danger"><summary>Usuń wszystkie dane z tej przeglądarki</summary><p class="small">Tej operacji nie można cofnąć. Najpierw wyeksportuj kopię.</p><button class="btn danger" data-act="wipe">Usuń wszystkie wpisy</button></details>
  </section>`;
}

function bindPortfolio(root) {
  root.onclick = (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.dataset.acc) {
      state.ui.account = b.dataset.acc;
      saveUi();
      return renderPortfolio();
    }
    if (b.dataset.mode) {
      state.ui.mode = b.dataset.mode;
      saveUi();
      return renderPortfolio();
    }
    if (b.dataset.range) {
      Object.assign(state.ui, { range: b.dataset.range, from: null, to: null });
      saveUi();
      return renderPortfolio();
    }
    if (b.dataset.bench) {
      state.ui.bench[b.dataset.bench] = !state.ui.bench[b.dataset.bench];
      saveUi();
      return renderPortfolio();
    }
    if (b.dataset.edit) return openTxDialog(state.txs.find((t) => t.id === b.dataset.edit));
    const account = state.ui.account === 'ALL' || !ACCOUNTS.includes(state.ui.account) ? state.settings.defaultAccount : state.ui.account;
    if (b.dataset.new) return openTxDialog(null, { type: b.dataset.new, account: b.dataset.for ?? account });
    if (b.dataset.xtb) return openXtbDialog(b.dataset.xtb);
    if (b.dataset.missing) {
      const [acc, date, amount] = b.dataset.missing.split('|');
      return openTxDialog(null, { type: 'wplata', account: acc, date, amountPLN: Number(amount) });
    }
    if (b.dataset.gap) {
      const { gaps } = accountState(state.txs, D.prices, { account: b.dataset.gap, today: valuationDay() });
      const done = new Map(acceptGaps(state.txs, gaps).map((t) => [t.id, { ...t, updatedAt: Date.now() }]));
      saveTxs(state.txs.map((t) => done.get(t.id) ?? t));
      renderPortfolio();
      return toast('Zapisane. Zysk zostaje bez zmian.');
    }
    const act = b.dataset.act;
    if (act === 'refresh') refreshLive?.({ manual: true });
    else if (act === 'add') openTxDialog(null, { account });
    else if (act === 'demo') loadDemo();
    else if (act === 'clear-demo') {
      saveTxs(state.txs.map((t) => (t.demo ? { ...t, deleted: true, updatedAt: Date.now() } : t)));
      renderPortfolio();
    } else if (act === 'export-json') download(`gem-portfel-${todayIso()}.json`, JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), transactions: state.txs }, null, 1), 'application/json');
    else if (act === 'export-csv') exportCsv();
    else if (act === 'import') $('#import-file', root)?.click();
    else if (act === 'sync') syncNow(true);
    else if (act === 'settings') openSettings();
    else if (act === 'wipe') {
      saveTxs(state.txs.map((t) => ({ ...t, deleted: true, updatedAt: Date.now() })));
      renderPortfolio();
      toast('Usunięto wszystkie wpisy.');
    }
  };
  const from = $('#r-from', root);
  const to = $('#r-to', root);
  const onDates = () => {
    if (from.value && to.value && from.value <= to.value) {
      Object.assign(state.ui, { range: 'CUSTOM', from: from.value, to: to.value });
      saveUi();
      renderPortfolio();
    }
  };
  from?.addEventListener('change', onDates);
  to?.addEventListener('change', onDates);
  const file = $('#import-file', root);
  file?.addEventListener('change', async () => {
    const f = file.files[0];
    if (!f) return;
    try {
      const json = JSON.parse(await f.text());
      const list = Array.isArray(json) ? json : json.transactions ?? json.gemPortfolio?.transactions; // plik portfela albo kopia dziennika
      if (!Array.isArray(list)) throw new Error('nieznany format');
      saveTxs(mergeTransactions(state.txs, list));
      toast(`Wczytano ${list.length} ${plural(list.length, 'wpis', 'wpisy', 'wpisów')}.`);
      refreshLibraryPrices();
      renderPortfolio();
    } catch (err) {
      toast(`Nie udało się wczytać pliku: ${err.message}`);
    }
  });
}

function download(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportCsv() {
  const head = ['data', 'typ', 'rachunek', 'instrument', 'jednostki', 'cena', 'waluta', 'kwota_pln', 'prowizja_pln', 'notatka'];
  const rows = sortTx(activeTx(state.txs)).map((t) => [t.date, TX_LABELS[t.type], ACCOUNT_LABELS[t.account], t.ticker ?? '', t.quantity ?? '', t.price ?? '', t.currency ?? '', t.amountPLN ?? '', t.feePLN ?? '', (t.note ?? '').replace(/"/g, '""')]);
  // Przecinek dziesiętny tylko w liczbach (symbol EXUS.DE zostaje bez zmian).
  const cell = (c) => (typeof c === 'number' ? String(c).replace('.', ',') : /[;"\n]/.test(c) ? `"${c}"` : c);
  const csv = [head, ...rows].map((r) => r.map(cell).join(';')).join('\n');
  download(`gem-portfel-${todayIso()}.csv`, `﻿${csv}`, 'text/csv');
}

// Przykładowe dane: wpłaty na IKE/IKZE i zmiany pozycji zgodne z historią sygnałów GEM.
function loadDemo() {
  const hist = D.signalHistory ?? [];
  const inst = D.prices.instruments;
  const fx = D.prices.fx;
  const firstSession = (month) => {
    for (let d = `${month}-01`; d.startsWith(month); d = isoAddDays(d, 1)) {
      const dow = new Date(`${d}T00:00:00Z`).getUTCDay();
      if (dow !== 0 && dow !== 6 && lastOnOrBefore(fx.USD, d)?.[0] === d) return d;
    }
    return `${month}-02`;
  };
  // Seria to indeks w walucie notowania; fundusze z GPW mają prawdziwe kursy, więc przeliczam ją na ich poziom.
  const priceOf = (ticker, d) => {
    const i = inst[ticker];
    const p = lastOnOrBefore(i?.series ?? [], d)?.[1];
    const q = i?.quotes?.[0];
    const at = q && lastOnOrBefore(i.series, q[0])?.[1];
    return p && at ? (p * q[1]) / at : p;
  };
  const keep = (currency) => (currency === 'PLN' ? 1 : 1 - FX_FEE);
  const out = [];
  const mk = (o) => out.push({ id: newId(), demo: true, createdAt: Date.now() + out.length, updatedAt: Date.now(), feePLN: 0, ...o });
  const months = hist.slice(-18);
  if (!months.length) return toast('Brak historii sygnałów do przykładu.');
  let holding = null;
  let qty = 0;
  let cashPln = 0;
  // VXUS.NL istnieje od 18 sierpnia 2026 – wcześniejsze zakupy akcji poza USA w przykładzie to EXUS.DE.
  const fundFor = (h, d) => (h.ticker === 'VXUS.NL' && inst['EXUS.DE'] && (holding === 'EXUS.DE' || d < '2026-08-18') ? 'EXUS.DE' : h.ticker);
  for (const h of months) {
    const d = firstSession(h.forMonth);
    const year = d.slice(0, 4);
    const ticker = fundFor(h, d);
    if (d > todayIso() || !priceOf(ticker, d) || (holding && !priceOf(holding, d))) continue;
    if (!out.some((t) => t.type === 'wplata' && t.date.startsWith(year))) {
      const amount = Math.round(limitsFor(D.podatki, Number(year)).ike * 0.6);
      mk({ type: 'wplata', account: 'IKE', date: d, amountPLN: amount });
      cashPln += amount;
    }
    if (holding && holding !== ticker) {
      const p = priceOf(holding, d);
      const c = inst[holding].currency;
      mk({ type: 'sprzedaz', account: 'IKE', date: d, ticker: holding, currency: c, quantity: qty, price: Number(p.toFixed(2)) });
      cashPln += qty * p * fxAt(fx, c, d) * keep(c);
      holding = null;
    }
    if (!holding && inst[ticker]) {
      const p = priceOf(ticker, d);
      const c = inst[ticker].currency;
      const rate = fxAt(fx, c, d);
      qty = Math.floor((cashPln * keep(c)) / (p * rate) * 100) / 100;
      if (qty > 0) {
        mk({ type: 'kupno', account: 'IKE', date: d, ticker, currency: c, quantity: qty, price: Number(p.toFixed(2)), note: 'przykład' });
        cashPln -= (qty * p * rate) / keep(c);
        holding = ticker;
      }
    } else if (holding === ticker && cashPln > 1000) {
      const p = priceOf(holding, d);
      const c = inst[holding].currency;
      const add = Math.floor((cashPln * keep(c)) / (p * fxAt(fx, c, d)) * 100) / 100;
      if (add > 0) {
        mk({ type: 'kupno', account: 'IKE', date: d, ticker: holding, currency: c, quantity: add, price: Number(p.toFixed(2)) });
        qty += add;
        cashPln -= (add * p * fxAt(fx, c, d)) / keep(c);
      }
    }
  }
  saveTxs(mergeTransactions(state.txs, out), { sync: false });
  renderPortfolio();
  toast('Wczytano przykładowe dane (konto IKE według sygnałów GEM).');
}

// ---------- Okno transakcji ----------
let txPicked = null; // instrument wybrany z katalogu XTB w oknie transakcji
function openTxDialog(tx, prefill = null) {
  const dlg = $('#tx-dialog');
  const f = $('form', dlg);
  const editing = Boolean(tx);
  const account = prefill?.account ?? state.settings.defaultAccount;
  const t = tx ?? { type: 'kupno', date: todayIso(), account, ticker: signalTickerFor(account) ?? Object.keys(D.instruments)[0], feePLN: 0, ...prefill };
  $('#tx-title').textContent = editing ? 'Edytuj wpis' : 'Nowy wpis';
  f.reset();
  f.elements.id.value = tx?.id ?? '';
  for (const r of f.elements.type) r.checked = r.value === t.type;
  f.elements.date.value = t.date;
  f.elements.account.value = t.account;
  const known = Object.keys(D.instruments).includes(t.ticker);
  f.elements.ticker.value = !t.ticker ? Object.keys(D.instruments)[0] : known ? t.ticker : '__other';
  f.elements.customTicker.value = known ? '' : t.ticker ?? '';
  f.elements.instName.value = known ? '' : t.name ?? '';
  txPicked = !known && t.ticker ? instFind(self.GEM_KATALOG, t.ticker) ?? (t.name ? { symbol: t.ticker, name: t.name, currency: t.currency } : null) : null;
  $('#tx-inst-picker .inst-picker')?.reset?.();
  f.elements.currency.value = t.currency ?? D.instruments[f.elements.ticker.value]?.currency ?? 'USD';
  const show = (x) => String(x ?? '').replace('.', ',');
  f.elements.quantity.value = show(t.quantity);
  f.elements.price.value = show(t.price);
  f.elements.amountPLN.value = show(t.amountPLN);
  f.elements.feePLN.value = show(t.feePLN || '');
  f.elements.note.value = t.note ?? '';
  fillPayers(t.type === 'dywidenda' ? t.ticker : '');
  $('#tx-delete').hidden = !editing;
  $('#tx-errors').textContent = '';
  updateTxForm();
  dialogOpen(dlg);
}

// Wpisy z samą kwotą w złotych.
const CASH_TYPES = ['wplata', 'wyplata', 'dywidenda', 'gotowka'];

// Skąd są pieniądze dopisane przez brokera: odsetki albo dywidenda z funduszu kupionego na tym rachunku. Fundusze
// strategii, które dywidend nie wypłacają, pomijam. from – fundusz z edytowanego wpisu.
function fillPayers(from = '') {
  const f = $('#tx-dialog form');
  const sel = f.elements.payer;
  const bought = activeTx(state.txs).filter((t) => t.type === 'kupno' && t.account === f.elements.account.value && (D.instruments[t.ticker]?.dist ?? true));
  const list = [...new Set([...(from ? [from] : []), ...bought.map((t) => t.ticker)])];
  const chosen = from || sel.value;
  if (sel.dataset.list !== list.join('|')) {
    sel.dataset.list = list.join('|');
    sel.innerHTML = `<option value="">Odsetki od wolnych środków</option>${list.map((t) => `<option value="${esc(t)}">Dywidenda z ${esc(t)}</option>`).join('')}`;
  }
  sel.value = list.includes(chosen) ? chosen : '';
}

// Liczba z pola: może być wklejona z XTB razem ze spacjami i „zł”, np. „1 234,50 zł”. Puste pole → undefined.
function num(v) {
  const s = String(v).replace(/[\s\u00a0\u202f]|zł|PLN/gi, '').replace(',', '.');
  return s === '' ? undefined : Number(s);
}

function readTxForm() {
  const f = $('#tx-dialog form');
  const type = f.elements.type.value;
  const tickerSel = f.elements.ticker.value;
  const ticker = tickerSel === '__other' ? f.elements.customTicker.value.trim().toUpperCase() : tickerSel;
  const t = {
    id: f.elements.id.value || newId(),
    type,
    date: f.elements.date.value,
    account: f.elements.account.value,
    note: f.elements.note.value.trim() || undefined,
    updatedAt: Date.now(),
  };
  if (CASH_TYPES.includes(type)) {
    t.amountPLN = num(f.elements.amountPLN.value);
    t.ticker = (type === 'dywidenda' && f.elements.payer.value) || undefined;
  } else {
    t.ticker = ticker;
    t.currency = f.elements.currency.value;
    if (tickerSel === '__other' && f.elements.instName.value) t.name = f.elements.instName.value;
    t.price = num(f.elements.price.value);
    // Cena wpisana po zamknięciu giełdy (albo z dnia z przeszłości) jest ceną tej sesji, a po pełnej poprawia też następne dni.
    if (type === 'wycena') t.session = closedSession(D.prices.instruments[ticker], ticker, Date.now(), t.date) ?? undefined;
    else {
      t.quantity = num(f.elements.quantity.value);
      t.amountPLN = num(f.elements.amountPLN.value);
      t.feePLN = num(f.elements.feePLN.value) ?? 0;
    }
  }
  return t;
}

function updateTxForm() {
  const f = $('#tx-dialog form');
  $('#tx-errors').textContent = '';
  const type = f.elements.type.value;
  const trade = type === 'kupno' || type === 'sprzedaz';
  const cashOnly = type === 'wplata' || type === 'wyplata';
  for (const el of $$('[data-show]', f)) {
    const show = el.dataset.show.split(' ');
    el.hidden = !(show.includes(type) || (show.includes('trade') && trade) || (show.includes('cash') && cashOnly));
  }
  const other = f.elements.ticker.value === '__other';
  $('#custom-ticker-row').hidden = !other || CASH_TYPES.includes(type);
  if (type === 'dywidenda') {
    fillPayers();
    $('#payer-row').hidden = f.elements.payer.options.length < 2;
  }
  $('#amount-label').textContent = type === 'gotowka' ? 'Wolne środki w XTB (PLN)' : type === 'dywidenda' ? 'Kwota, która wpłynęła (PLN)' : 'Kwota w PLN';
  if (!other && D.instruments[f.elements.ticker.value]) f.elements.currency.value = D.instruments[f.elements.ticker.value].currency;
  // Instrument z katalogu: opis, źródło ceny i ostatni kurs; ręcznie zmieniony symbol kasuje wybór.
  const sym = f.elements.customTicker.value.trim().toUpperCase();
  if (txPicked && sym !== txPicked.symbol) {
    txPicked = null;
    f.elements.instName.value = '';
  }
  // Symbol wpisany z klawiatury: nazwa i waluta z katalogu XTB, żeby fundusz w euro nie trafił do dziennika w złotówkach
  // albo odwrotnie. Zanim katalog się wczyta, wystarczy końcówka: wszystko, co kończy się na .PL, jest w złotówkach.
  if (other && sym && !txPicked) {
    if (D.instruments[sym]) {
      f.elements.ticker.value = sym; // fundusz strategii jest na liście
      f.elements.customTicker.value = '';
      return updateTxForm();
    }
    txPicked = instFind(self.GEM_KATALOG, sym);
    if (txPicked) {
      f.elements.instName.value = txPicked.name;
      needLibrary().then(updateTxForm);
    } else if (!self.GEM_KATALOG) instLoadCatalog().then((catalog) => catalog && updateTxForm());
    if (txPicked || sym.endsWith('.PL')) f.elements.currency.value = txPicked?.currency ?? 'PLN';
  }
  $('#price-ccy').textContent = f.elements.currency.value;
  const info = $('#tx-inst-info');
  info.hidden = !(other && txPicked);
  if (other && txPicked) {
    const entry = instEntry(libraryData, txPicked.symbol, f.elements.currency.value, D.prices.fx);
    const last = instLastPrice(entry);
    const pence = instPenceHint(txPicked);
    info.innerHTML = `<b>${esc(txPicked.symbol)}</b> ${esc(txPicked.name ?? '')}${last ? `<br>Ostatni kurs: ${NF2.format(last[1])} ${esc(f.elements.currency.value)} (${dShort(last[0])})` : ''}<br><span class="muted">Wycena: ${esc(txPicked.market ? instExpectedSource(txPicked, libraryData, D.prices.fx) : instSourceLabel(entry, libraryData))}</span>${pence ? `<br><span class="warn">${esc(pence)}</span>` : ''}`;
  }
  const t = readTxForm();
  const hint = $('#amount-hint');
  hint.textContent = '';
  if (trade && t.date) {
    const rate = t.quantity > 0 && t.price > 0 ? fxAt(D.prices.fx, t.currency, t.date) : null;
    const cost = t.amountPLN > 0 || rate ? tradeTotal(t, D.prices.fx) : null;
    const parts = [];
    if (rate && t.currency !== 'PLN') parts.push(`Według kursu NBP ${NF4.format(rate)} to ${zl2(t.quantity * t.price * rate)}. Jeśli znasz kwotę z potwierdzenia XTB (z przewalutowaniem), wpisz ją.`);
    if (type === 'kupno') {
      const free = cashAt(state.txs, D.prices.fx, t).before.cash;
      parts.push(`Wolne środki ${ACCOUNT_WHERE[t.account]} tego dnia: ${zl2(free)}${cost ? cost > free * 1.01 + 2 ? ' – za mało na ten zakup, więc zapisz też wpłatę' : `, po zakupie zostanie ok. ${zl2(Math.max(0, free - cost))}` : ''}.`);
    }
    hint.textContent = parts.join(' ');
  }
  $('#cash-hint').innerHTML = type === 'gotowka' && t.date && t.account ? cashCheckText(t) : '';
}

// Wpis „Wolne środki”: ile wychodzi z historii i co oznacza różnica względem XTB.
function cashCheckText(t) {
  const { before: own, after: next } = cashAt(state.txs, D.prices.fx, t);
  const lines = [`Z Twoich wpisów wychodzi <b>${zl2(own.cash)}</b>.`];
  if (t.amountPLN >= 0) {
    const paidLater = own.paid - next.paid;
    const gap = next.gaps.find((g) => g.id === t.id)?.amount ?? 0;
    const diff = t.amountPLN - own.cash + paidLater;
    if (paidLater > 0.004) lines.push(`Brakujące ${zl2(paidLater)} się wyjaśnia: zakup opłaciła wpłata zapisana później, więc wpłacono razem ${zl2(next.paid)}.`);
    if (gap && Math.abs(gap) < 1) lines.push(`Różnicę ${zl2(Math.abs(gap))} ${gap > 0 ? 'dodam do zysku' : 'odejmę od zysku'}.`);
    else if (gap > 0) lines.push(`W XTB jest o ${zl2(gap)} więcej – dodam to do zysku (np. odsetki). Jeśli to Twój przelew, zapisz go jako „Wpłata”${['IKE', 'IKZE'].includes(t.account) ? ', bo liczy się do limitu' : ''}.`);
    else if (gap < 0) lines.push(`W XTB jest o ${zl2(-gap)} mniej: to opłata albo zakup, którego tu nie ma. Po zapisaniu dotknij „Zgraj z XTB” i przepisz liczbę jednostek, a sprawdzę.`);
    if (!gap && Math.abs(diff) >= 0.005) {
      const exchanged = activeTx(state.txs).some((x) => x.account === t.account && ['kupno', 'sprzedaz'].includes(x.type) && x.currency !== 'PLN' && x.date <= t.date && x.date >= (own.checked?.date ?? ''));
      lines.push(`Różnica ${zl2(Math.abs(diff))} to ${exchanged && Math.abs(diff) > 0.05 ? 'kurs wymiany w XTB' : 'zaokrąglenie'} – poprawię o nią koszt zakupu.`);
    }
    if (Math.abs(own.cash - t.amountPLN) < 0.005) lines.push('Zgadza się ✓');
  }
  return lines.join(' ');
}

// ---------- Zgraj z XTB ----------
// Użytkownik przepisuje liczby z aplikacji XTB, a xtbCheck (core.js) mówi, czego brakuje we wpisach.
let xtbHeld = []; // fundusze na wybranym rachunku

function openXtbDialog(account) {
  const used = ACCOUNTS.filter((a) => activeTx(state.txs).some((t) => t.account === a));
  if (!used.length) return openTxDialog(null, { type: 'gotowka', account: ACCOUNTS.includes(account) ? account : state.settings.defaultAccount });
  const dlg = $('#xtb-dialog');
  const sel = $('form', dlg).elements.account;
  sel.innerHTML = used.map((a) => `<option value="${a}">${ACCOUNT_LABELS[a]}</option>`).join('');
  sel.value = used.includes(account) ? account : used[0];
  $('#xtb-account').hidden = used.length < 2;
  fillXtbForm();
  dialogOpen(dlg);
}

function fillXtbForm() {
  const today = todayIso();
  const acc = $('#xtb-dialog form').elements.account.value;
  xtbHeld = holdings(state.txs.filter((t) => t.date <= today), D.prices, today).filter((h) => h.account === acc);
  const field = (name, label) => `<label class="field">${label}<input name="${esc(name)}" inputmode="decimal" placeholder="0" autocomplete="off"><small data-note="${esc(name)}"></small></label>`;
  $('#xtb-fields').innerHTML = [
    field('cash', 'Wolne środki (zł)'),
    yearLimit(acc, Number(today.slice(0, 4))) ? field('limitLeft', `Pozostały limit wpłat na ${today.slice(0, 4)} rok (zł)`) : '',
    ...xtbHeld.map((h) => `<div class="two">${field(`units:${h.ticker}`, `${esc(h.ticker)}: liczba jednostek`)}${field(`value:${h.ticker}`, 'Wartość rynkowa (zł)')}</div>`),
  ].join('');
  $('#xtb-gaps').innerHTML = [
    `<div class="banner info" id="xtb-deposit" hidden><b></b> Kiedy wpłynęła?<label class="field">Data wpłaty<input type="date" name="depositDate" max="${today}"></label></div>`,
    ...xtbHeld.map((h) => `<div class="banner info" data-buy="${esc(h.ticker)}" hidden><b></b> Datę i cenę znajdziesz w XTB, w historii operacji. Poniżej jest szacunek.<div class="two"><label class="field">Data zakupu<input type="date" name="buyDate:${esc(h.ticker)}" max="${today}"></label><label class="field">Cena jednostki (${esc(h.currency)})<input name="buyPrice:${esc(h.ticker)}" inputmode="decimal" data-open="1" autocomplete="off"></label></div></div>`),
  ].join('');
  $('#xtb-errors').textContent = '';
  updateXtb();
}

// Pola dat i cen podpowiadam, dopóki użytkownik ich nie zmieni (data-own).
function readXtb() {
  const el = $('#xtb-dialog form').elements;
  const own = (name) => (el[name]?.dataset.own ? el[name].value : '');
  const account = el.account.value;
  const today = todayIso();
  const xtb = { cash: num(el.cash.value), limitLeft: num(el.limitLeft?.value ?? ''), units: {}, values: {} };
  const fill = { deposit: own('depositDate'), buys: {} };
  for (const { ticker } of xtbHeld) {
    xtb.units[ticker] = num(el[`units:${ticker}`].value);
    xtb.values[ticker] = num(el[`value:${ticker}`]?.value ?? '');
    fill.buys[ticker] = { date: own(`buyDate:${ticker}`), price: num(own(`buyPrice:${ticker}`)) };
  }
  const limit = yearLimit(account, Number(today.slice(0, 4)));
  return { limit, xtb, result: xtbCheck({ txs: state.txs, prices: D.prices, account, today, limit, xtb, fill }) };
}

// Do kiedy liczy się cena funduszu przepisana z XTB. session – sesja, z której jest ta cena (brak: giełda jeszcze działa).
const xtbPriceUntil = (ticker, session) => {
  const full = fullSession(symbolMarket(ticker), session ?? todayIso());
  if (session) return full ? `Cenę ${esc(ticker)} poprawię według XTB, także na następne dni.` : `Cena ${esc(ticker)} z XTB zostanie do następnej sesji.`;
  return `Cena ${esc(ticker)} z XTB zostanie do następnego odczytu kursów.${full ? ' Żeby poprawić ją też na następne dni, przepisz ją jeszcze raz po 18:00.' : ''}`;
};
// Wartość, której nie zapiszę, dopóki się nie wyjaśni (pole ask z xtbCheck).
const xtbAsk = (x) => (x.ask === 'konto' ? `Wartość ${esc(x.ticker)} wygląda na wartość całego konta, razem z wolnymi środkami. Przepisz „Wartość rynkową” samego funduszu.` : `Wartość ${esc(x.ticker)} bardzo różni się od ceny w aplikacji. Wpisz też liczbę jednostek, bo może brakować zakupu albo sprzedaży.`);

function updateXtb() {
  const f = $('#xtb-dialog form');
  $('#xtb-errors').textContent = '';
  const { limit, xtb, result: r } = readXtb();
  const acc = f.elements.account.value;
  const row = (key, ticker) => r.rows.find((x) => x.key === key && x.ticker === ticker);
  // Wartość funduszu zgadza się także wtedy, gdy różnica mieści się w dokładności jego ceny, a gotówka – co do groszy
  // z zaokrągleń.
  const agrees = (x) => x.diff === 0 || (x.key === 'cash' && Math.abs(x.diff) <= 0.05) || (x.fit === 'zgadza' && !row('units', x.ticker)?.diff);
  const note = (name, app, typed) => {
    const el = $$('[data-note]', f).find((x) => x.dataset.note === name);
    if (!el) return;
    const same = typed && agrees(typed);
    el.textContent = typed?.diff === 0 ? 'zgadza się ✓' : `w aplikacji: ${app}${same ? ' ✓' : ''}`;
    el.className = !typed ? 'muted' : same ? 'pos' : 'warn';
  };
  note('cash', zl2(r.before.cash), row('cash'));
  if (limit) note('limitLeft', zl2(Math.max(0, limit - contributions(state.txs.filter((t) => t.date <= todayIso()), todayIso().slice(0, 4))[acc])), row('limit'));
  for (const h of r.held) {
    note(`units:${h.ticker}`, qtyText(h.quantity), row('units', h.ticker));
    note(`value:${h.ticker}`, h.value === null ? 'brak ceny' : zl2(h.value), row('value', h.ticker));
  }
  // Brakujące wpisy: co dopiszę i z jaką datą.
  const hintInput = (name, value) => {
    const el = f.elements[name];
    if (el && !el.dataset.own) el.value = value;
  };
  const deposit = r.txs.find((t) => t.type === 'wplata');
  const box = $('#xtb-deposit');
  box.hidden = !deposit;
  if (deposit) {
    $('b', box).textContent = `Brakuje wpłaty ${zl2(deposit.amountPLN)}.`;
    hintInput('depositDate', deposit.date);
  }
  for (const el of $$('[data-buy]', f)) {
    const buy = r.txs.find((t) => t.type === 'kupno' && t.ticker === el.dataset.buy);
    el.hidden = !buy;
    if (!buy) continue;
    $('b', el).textContent = `Brakuje zakupu ${qtyText(buy.quantity)} jedn. ${buy.ticker}.`;
    hintInput(`buyDate:${buy.ticker}`, buy.date);
    hintInput(`buyPrice:${buy.ticker}`, String(buy.price).replace('.', ','));
  }
  const lines = [];
  for (const x of r.rows) {
    if (x.key === 'limit' && x.diff < 0) lines.push(`W aplikacji masz o ${zl2(-x.diff)} więcej wpłat niż w XTB. Popraw je na liście „Historia transakcji”.`);
    if (x.key === 'units' && x.diff < 0) lines.push(`W aplikacji masz o ${qtyText(-x.diff)} jedn. ${esc(x.ticker)} więcej niż w XTB: brakuje sprzedaży albo zakup ma złą liczbę. Popraw to na liście „Historia transakcji”.`);
    if (x.ask) lines.push(xtbAsk(x));
    else if (x.fit === 'pomylka') lines.push(`Wartość ${esc(x.ticker)} bardzo różni się od ceny w aplikacji. Sprawdź, czy to „Wartość rynkowa” tego funduszu, a nie całego konta.`);
    else if (x.fit === 'inna' && D.prices.instruments[x.ticker]?.quotes?.length) lines.push(`Cena ${esc(x.ticker)} z XTB zostanie do następnego kursu z giełdy.`);
    else if (x.fit === 'inna' && D.prices.instruments[x.ticker]?.est) lines.push(xtbPriceUntil(x.ticker, r.txs.find((t) => t.type === 'wycena' && t.ticker === x.ticker)?.session));
  }
  const [gap] = r.rows.length ? cashGaps(r.after) : [];
  const allUnits = r.held.every((h) => row('units', h.ticker));
  if (gap?.type === 'kupno') lines.push(`Wolnych środków jest o ${zl2(gap.amount)} mniej, niż wynika z wpisów. ${allUnits ? 'Pewnie brakuje zakupu funduszu, którego tu nie widać – dodaj go przyciskiem „+ Zakup”.' : 'Wpisz też liczbę jednostek, a sprawdzę, czy brakuje zakupu.'}`);
  else if (gap) lines.push(`Wolnych środków jest o ${zl2(gap.amount)} więcej, niż wynika z wpisów. ${row('limit') ? 'Wpłaty się zgadzają, więc to pewnie sprzedaż, której tu nie ma, albo odsetki.' : limit ? 'Wpisz też pozostały limit wpłat, a sprawdzę, czy brakuje wpłaty.' : 'Jeśli to Twój przelew, dodaj go jako „Wpłata”.'}`);
  else if (r.rows.length && Math.abs(r.rest) >= 1) lines.push(`${r.held.length && allUnits && r.rest < 0 ? 'Zakupu nie brakuje. ' : ''}Różnicę ${zl2(Math.abs(r.rest))} w wolnych środkach ${r.rest > 0 ? 'dodaję do zysku (np. odsetki)' : 'odejmuję od zysku (np. opłaty)'}.`);
  else if (r.rows.length && !lines.length && r.rows.every(agrees)) lines.push('<b>Wszystko się zgadza ✓</b>');
  if (r.rows.length && !r.rows.some((x) => x.ask)) lines.push(`Zysk ${ACCOUNT_WHERE[acc]} po zapisaniu: <b class="${amountTone(r.after.gain)}">${zl2Signed(r.after.gain)}</b> (teraz ${zl2Signed(r.before.gain)}).`);
  $('#xtb-result').innerHTML = lines.length ? `<div class="banner good" style="color:var(--ink)">${lines.join('<br>')}</div>` : '';
  return { limit, xtb, result: r };
}

function bindXtbDialog() {
  const dlg = $('#xtb-dialog');
  const f = $('form', dlg);
  const close = () => (dlg.close ? dlg.close() : dlg.removeAttribute('open'));
  const onEdit = (ev) => {
    if (ev.target.name === 'account') return fillXtbForm();
    if (/^(depositDate|buy(Date|Price):)/.test(ev.target.name)) ev.target.dataset.own = ev.target.value ? '1' : '';
    updateXtb();
  };
  f.addEventListener('input', onEdit);
  f.addEventListener('change', onEdit);
  $('#xtb-cancel').addEventListener('click', close);
  dlg.addEventListener('click', (ev) => ev.target === dlg && close());
  f.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const { limit, xtb, result: r } = updateXtb();
    const typed = [xtb.cash, xtb.limitLeft, ...Object.values(xtb.units), ...Object.values(xtb.values)].filter((x) => x !== undefined);
    const errors = [];
    if (!typed.length) errors.push('Przepisz z XTB przynajmniej jedną liczbę.');
    else if (typed.some((x) => !(x >= 0))) errors.push('Wpisz same liczby, np. 1234,56.');
    if (limit && xtb.limitLeft > limit) errors.push(`Pozostały limit nie może być większy niż roczny limit: ${plnExactOpen(limit)}.`);
    if (r.txs.some((t) => t.type !== 'gotowka' && t.date > todayIso())) errors.push('Data nie może być z przyszłości.');
    for (const t of r.txs) errors.push(...validateTx(t));
    for (const x of r.rows) if (x.ask) errors.push(`Wartości ${x.ticker} na razie nie zapiszę – wyjaśnienie jest wyżej. Możesz też zostawić to pole puste.`);
    if (errors.length) {
      $('#xtb-errors').textContent = [...new Set(errors)].join(' ');
      return;
    }
    const { txs, entries } = saveXtb(state.txs, r.txs, { newId });
    saveTxs(txs);
    close();
    renderPortfolio();
    const added = entries.filter((t) => t.note).map((t) => (t.type === 'wplata' ? `wpłatę ${zl2(t.amountPLN)}` : `zakup ${qtyText(t.quantity)} jedn. ${t.ticker}`));
    toast(`Zgrane z XTB.${added.length ? ` Dopisano ${added.join(' i ')}.` : ''}`);
    refreshLibraryPrices();
  });
}

function bindTxDialog() {
  const dlg = $('#tx-dialog');
  const f = $('form', dlg);
  $('#tx-ticker').innerHTML = `${Object.entries(D.instruments)
    .map(([t, i]) => `<option value="${esc(t)}">${esc(t)} – ${esc(i.name)}</option>`)
    .join('')}<option value="__other">Inny instrument z oferty XTB (wyszukaj)…</option>`;
  const picker = instPicker({
    onPick: (it) => {
      if (D.instruments[it.symbol]) {
        f.elements.ticker.value = it.symbol;
      } else {
        f.elements.customTicker.value = it.symbol;
        f.elements.currency.value = it.currency;
        f.elements.instName.value = it.name;
        txPicked = it;
      }
      picker.reset();
      needLibrary().then(updateTxForm);
      updateTxForm();
    },
  });
  $('#tx-inst-picker').append(picker);
  f.addEventListener('input', updateTxForm);
  f.addEventListener('change', updateTxForm);
  f.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const t = readTxForm();
    const prev = state.txs.find((x) => x.id === t.id);
    const errors = validateTx(t);
    if (errors.length) {
      $('#tx-errors').textContent = errors.join(' ');
      return;
    }
    if (t.type === 'sprzedaz') {
      const held = holdings(state.txs.filter((x) => x.id !== t.id), D.prices, t.date).find((h) => h.ticker === t.ticker && h.account === t.account);
      if (!held || held.quantity + 1e-9 < t.quantity) {
        $('#tx-errors').textContent = `Na rachunku ${ACCOUNT_LABELS[t.account]} masz ${held ? qtyText(held.quantity) : 0} jedn. ${t.ticker} – sprawdź liczbę albo najpierw dodaj zakup.`;
        return;
      }
    }
    const saved = { ...prev, ...t, createdAt: prev?.createdAt ?? Date.now() };
    saveTxs(prev ? state.txs.map((x) => (x.id === t.id ? saved : x)) : [...state.txs, saved]);
    dlg.close ? dlg.close() : dlg.removeAttribute('open');
    renderPortfolio();
    toast(prev ? 'Zapisano zmiany.' : `Dodano: ${TX_LABELS[t.type].toLowerCase()}${CASH_TYPES.includes(t.type) ? ` ${zl2(t.amountPLN)}` : ` ${t.ticker}`}.`);
    refreshLibraryPrices();
  });
  $('#tx-delete').addEventListener('click', () => {
    const id = f.elements.id.value;
    saveTxs(state.txs.map((x) => (x.id === id ? { ...x, deleted: true, updatedAt: Date.now() } : x)));
    dlg.close ? dlg.close() : dlg.removeAttribute('open');
    renderPortfolio();
    toast('Usunięto wpis.');
  });
  $('#tx-cancel').addEventListener('click', () => (dlg.close ? dlg.close() : dlg.removeAttribute('open')));
}

// ---------- Ustawienia i synchronizacja ----------
function openSettings() {
  const dlg = $('#settings-dialog');
  const f = $('form', dlg);
  f.elements.taxForm.value = state.settings.taxForm;
  f.elements.ryczaltRate.value = String(Math.round((state.settings.ryczaltRate ?? 0.12) * 1000) / 10).replace('.', ',');
  f.elements.selfEmployed.checked = Boolean(state.settings.selfEmployed);
  f.elements.defaultAccount.value = state.settings.defaultAccount;
  f.elements.theme.value = state.settings.theme;
  f.elements.startPage.value = startPage();
  f.elements.cover.checked = coverOn();
  f.elements.repo.value = state.sync?.repo ?? '';
  f.elements.path.value = state.sync?.path ?? 'portfel.json';
  f.elements.token.value = state.sync?.token ?? '';
  $('#ryczalt-row').hidden = f.elements.taxForm.value !== 'ryczalt';
  $('#sync-status').textContent = state.sync?.lastSync ? `Ostatnia synchronizacja: ${new Date(state.sync.lastSync).toLocaleString('pl-PL')}` : '';
  dialogOpen(dlg);
}

function bindSettings() {
  const dlg = $('#settings-dialog');
  const f = $('form', dlg);
  f.elements.taxForm.addEventListener('change', () => ($('#ryczalt-row').hidden = f.elements.taxForm.value !== 'ryczalt'));
  f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    state.settings = {
      ...state.settings,
      taxForm: f.elements.taxForm.value,
      ryczaltRate: Number(String(f.elements.ryczaltRate.value).replace(',', '.')) / 100 || 0,
      selfEmployed: f.elements.selfEmployed.checked,
      defaultAccount: f.elements.defaultAccount.value,
      theme: f.elements.theme.value,
    };
    store.set(KEYS.settings, state.settings);
    try {
      localStorage.setItem(START_KEY, f.elements.startPage.value);
    } catch {
      // bez pamięci przeglądarki strona startowa zostaje domyślna
    }
    if (f.elements.cover.checked !== coverOn()) coverSwitch(f.elements.cover.checked);
    applyTheme();
    const repo = f.elements.repo.value.trim();
    const token = f.elements.token.value.trim();
    if (repo && token) {
      state.sync = { ...(state.sync ?? {}), repo, path: f.elements.path.value.trim() || 'portfel.json', token };
      store.set(KEYS.sync, state.sync);
      $('#sync-status').textContent = 'Łączę z GitHubem…';
      const ok = await syncNow(true);
      if (!ok) return;
    } else if (!repo && !token && state.sync) {
      state.sync = null;
      store.set(KEYS.sync, null);
    }
    dlg.close ? dlg.close() : dlg.removeAttribute('open');
    renderPortfolio();
    renderTaxTools();
    toast('Zapisano ustawienia.');
  });
  $('#settings-cancel').addEventListener('click', () => (dlg.close ? dlg.close() : dlg.removeAttribute('open')));
}

const b64encode = (str) => {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};
const b64decode = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), (c) => c.charCodeAt(0)));

async function gh(method, body) {
  const { repo, path, token } = state.sync;
  const url = `https://api.github.com/repos/${repo}/contents/${path.split('/').map(encodeURIComponent).join('/')}`;
  return fetch(url, {
    method,
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });
}

// Pobiera plik z repozytorium, scala z lokalnymi danymi i zapisuje wynik z powrotem.
async function syncNow(verbose = false) {
  if (!state.sync?.token) return false;
  const status = (m) => {
    $('#sync-status') && ($('#sync-status').textContent = m);
    if (verbose) toast(m);
  };
  try {
    const res = await gh('GET');
    let remote = [];
    let sha;
    if (res.status === 200) {
      const json = await res.json();
      sha = json.sha;
      remote = JSON.parse(b64decode(json.content)).transactions ?? [];
    } else if (res.status !== 404) {
      throw new Error(res.status === 401 ? 'nieprawidłowy token' : res.status === 403 ? 'brak uprawnień tokenu (Contents: Read and write)' : `HTTP ${res.status}`);
    }
    const merged = mergeTransactions(state.txs, remote);
    saveTxs(merged, { sync: false });
    const put = await gh('PUT', { message: `Portfel: aktualizacja ${new Date().toISOString().slice(0, 16)}`, content: b64encode(JSON.stringify({ version: 1, updatedAt: new Date().toISOString(), transactions: merged }, null, 1)), ...(sha ? { sha } : {}) });
    if (!put.ok) throw new Error(put.status === 409 ? 'konflikt wersji – spróbuj ponownie' : `zapis HTTP ${put.status}`);
    state.sync.lastSync = Date.now();
    store.set(KEYS.sync, state.sync);
    const n = activeTx(merged).length;
    status(`Zsynchronizowano (${n} ${plural(n, 'wpis', 'wpisy', 'wpisów')}).`);
    if (!$('#tab-portfel').hidden) renderPortfolio();
    renderSignalCheck();
    refreshLibraryPrices();
    return true;
  } catch (err) {
    status(`Synchronizacja nieudana: ${err.message}`);
    return false;
  }
}
let pushTimer = null;
function schedulePush() {
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => syncNow(false), 1500);
}

// ---------- Podatki: kalkulatory ----------
function renderTaxTools() {
  const plan = $('#plan-root');
  const brokers = $('#broker-root');
  if (!plan || !brokers) return;
  const now = Number(todayIso().slice(0, 4));
  const year = Number(plan.dataset.year ?? now);
  const used = contributions(state.txs, year);
  const rate = taxRate();
  const p = planContributions({ budget: Number(state.settings.budget) || 0, year, podatki: D.podatki, used, taxRate: rate, selfEmployed: state.settings.selfEmployed });
  plan.innerHTML = `<div class="card-head"><h2>Twój plan wpłat</h2><div class="seg small">${[now, now + 1].map((y) => `<button data-year="${y}" class="${y === year ? 'on' : ''}">${y}</button>`).join('')}</div></div>
  <div class="form-row"><label>Ile chcesz zainwestować w ${year} r.? <input type="number" inputmode="numeric" data-amount="1" placeholder="0" id="plan-budget" min="0" step="1000" value="${Number(state.settings.budget) || 0}"></label>
  <label>Forma opodatkowania <select id="plan-form">${Object.entries(D.podatki.taxForms).map(([k, f]) => `<option value="${k}" ${k === state.settings.taxForm ? 'selected' : ''}>${esc(f.label)}</option>`).join('')}</select></label>
  <label class="check"><input type="checkbox" id="plan-firma" ${state.settings.selfEmployed ? 'checked' : ''}> Prowadzę działalność gospodarczą (wyższy limit IKZE)</label></div>
  ${covered() ? '<p class="muted">Plan pokaże się po odkryciu kwot.</p>' : `<ol class="plan">${p.steps.map((s) => `<li><div class="plan-head"><b>${ACCOUNT_LABELS[s.account]}</b><span>${plnExact(s.amount)}</span></div><p class="small muted">${esc(s.reason)}</p></li>`).join('') || '<li class="muted">Wpisz kwotę, aby zobaczyć plan.</li>'}</ol>
  ${p.refund > 0 ? `<div class="banner good"><b>Zwrot podatku z IKZE: ok. ${pln(p.refund)}</b> w rozliczeniu PIT za ${year} r. Wpłać go na IKE w kolejnym roku, aby pracował bez podatku.</div>` : ''}`}
  <p class="muted small">Limity ${p.limitYear}: IKE ${plnExactOpen(p.ikeLimit)}, IKZE ${plnExactOpen(p.ikzeLimit)}${p.limitStatus === 'prognoza' ? ' (prognoza – oficjalne kwoty minister ogłasza jesienią)' : ''}. Wpłacone w ${year} r. (z dziennika): IKE ${plnExact(used.IKE)}, IKZE ${plnExact(used.IKZE)}. ${state.settings.taxForm === 'ryczalt' ? 'Na ryczałcie wpłatę na IKZE odliczasz od przychodu, więc zwrot liczony jest wg Twojej stawki ryczałtu.' : ''}</p>`;

  // Przy zakrytych kwotach przykład jest dla 50 000 zł, a nie dla wartości portfela.
  const value = Number(brokers.dataset.value ?? 0) || (covered() ? 0 : Math.round(holdings(state.txs, D.prices, valuationDay()).reduce((a, h) => a + (h.value ?? 0), 0))) || 50000;
  const wrapper = brokers.dataset.wrapper ?? 'ike';
  const afterPromo = brokers.dataset.promo === '1';
  const stats = D.switchStats ?? { perYear: 1.4, eurShare: 0.6 };
  const rows = D.podatki.brokers
    .map((b) => ({ b, c: brokerCost(b, { value, perYear: stats.perYear, eurShare: stats.eurShare, usShare: wrapper === 'ike' ? stats.usShare : 0, wrapper, afterPromo }) }))
    .sort((x, y) => (x.c.available === y.c.available ? (x.c.annualPLN ?? 0) - (y.c.annualPLN ?? 0) : x.c.available ? -1 : 1));
  const st = (s) => (s === 'oficjalne' ? '<span class="tag ok">potwierdzone</span>' : s === '–' ? '' : '<span class="tag warn">do weryfikacji</span>');
  brokers.innerHTML = `<div class="card-head"><h2>Koszt GEM u brokerów</h2><div class="seg small">${[['ike', 'IKE / IKZE'], ['zwykle', 'Konto zwykłe']].map(([k, l]) => `<button data-wrapper="${k}" class="${k === wrapper ? 'on' : ''}">${l}</button>`).join('')}</div></div>
  <div class="form-row"><label>Wartość portfela <input type="number" inputmode="numeric" id="broker-value" min="0" step="1000" value="${value}"></label>
  <label class="check"><input type="checkbox" id="broker-promo" ${afterPromo ? 'checked' : ''}> Licz stawki po końcu promocji</label></div>
  <div class="tbl-wrap"><table><thead><tr><th>Broker</th><th class="num">Jedna zmiana</th><th class="num">Rocznie</th></tr></thead><tbody>${rows
    .map(({ b, c }) => (c.available ? `<tr><td><b>${esc(b.name)}</b><div class="small muted">${c.usd ? 'subkonto USD' : wrapper === 'ike' && stats.usShare ? 'tylko PLN, akcje USA w złotówkach' : 'tylko PLN – 2 przewalutowania'} · FX ${(b.fx * 100).toFixed(2).replace('.', ',')}% ${st(b.status.fx)}</div></td><td class="num">${pct(c.perSwitch, 2).replace('+', '')}</td><td class="num"><b>${plnOpen(c.annualPLN)}</b><div class="small muted">${pct(c.annualPct, 2).replace('+', '')}</div></td></tr>` : `<tr class="muted"><td><b>${esc(b.name)}</b><div class="small">nie oferuje ${wrapper === 'ike' ? 'IKE/IKZE' : 'tego konta'}</div></td><td class="num">–</td><td class="num">–</td></tr>`))
    .join('')}</tbody></table></div>
  <p class="muted small">Założenia z backtestu: średnio ${String(stats.perYear.toFixed(1)).replace('.', ',')} zmiany pozycji rocznie, ${Math.round(stats.eurShare * 100)}% z nich dotyczy ETF-u w EUR (akcje poza USA)${stats.usShare ? `, a ${Math.round(stats.usShare * 100)}% akcji USA. Na IKE i IKZE tylko w PLN zakładam, że akcje USA kupujesz w złotówkach na GPW (LYPS.PL): zamiast przewalutowania płacisz połowę różnicy między ceną kupna i sprzedaży, ok. 0,3%` : ''}. Pomijam minimalne prowizje i spread pozostałych funduszy. Stawki oznaczone „do weryfikacji” sprawdź w tabeli opłat brokera przed decyzją.</p>`;
}

function bindTaxTools() {
  const panel = $('#tab-podatki');
  panel.addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.dataset.year) {
      $('#plan-root').dataset.year = b.dataset.year;
      renderTaxTools();
    } else if (b.dataset.wrapper) {
      $('#broker-root').dataset.wrapper = b.dataset.wrapper;
      renderTaxTools();
    }
  });
  panel.addEventListener('change', (ev) => {
    const id = ev.target.id;
    if (id === 'plan-budget') state.settings.budget = Number(ev.target.value) || 0;
    else if (id === 'plan-form') state.settings.taxForm = ev.target.value;
    else if (id === 'plan-firma') state.settings.selfEmployed = ev.target.checked;
    else if (id === 'broker-value') $('#broker-root').dataset.value = ev.target.value;
    else if (id === 'broker-promo') $('#broker-root').dataset.promo = ev.target.checked ? '1' : '0';
    else return;
    store.set(KEYS.settings, state.settings);
    renderTaxTools();
  });
}

// ---------- Sygnał: zgodność portfela i waluta zakupu ----------
// Ten sam rynek może być kupiony w różnych walutach (np. LYPS.PL w PLN i CSPX.UK w USD) albo przez starszy odpowiednik
// (EXUS.DE zamiast VXUS.NL) – listę zgodnych funduszy przygotowuje konfiguracja strategii.
const matchesSignal = (ticker) => ticker === D.signal?.ticker || Boolean(D.signal?.accepted?.includes(ticker));
// Fundusz z sygnału dla danego rachunku: na koncie zwykłym LYPS.PL (wypłaca dywidendę) zastępuje CSPX.UK.
function signalTickerFor(account) {
  const asset = D.assetsLite?.[D.signal?.asset];
  return asset ? listingsFor(asset, account)[0].ticker : D.signal?.ticker ?? null;
}

const monthFull = (m) => `${MONTHS_FULL[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;

// Po ostatniej sesji miesiąca, zanim przyjdzie nowy sygnał, strona pokazuje jeszcze poprzedni – mówimy o tym wprost.
function signalLate() {
  const late = signalStatus(D, todayIso());
  if (!late) return '';
  const why = late.missing
    ? `Brakuje kursów z ostatniej sesji miesiąca, ${dShort(D.nextDecision)} (${late.missing.map(esc).join(', ')}). Aplikacja sprawdza je kilka razy dziennie.`
    : `Zwykle pojawia się dzień po ostatniej sesji miesiąca, czyli po ${dShort(D.nextDecision)}.${D.updateUrl ? ` Nie chcesz czekać? Uruchom aktualizację na <a href="${esc(D.updateUrl)}" target="_blank" rel="noopener">GitHubie</a> przyciskiem „Run workflow”.` : ''}`;
  return `<div class="banner warn"><b>Nie ma jeszcze sygnału na ${monthFull(late.forMonth)}.</b> ${why} Na razie widzisz poprzedni, na ${monthFull(D.signal.forMonth)}. Do czasu nowego nie zmieniaj funduszu.</div>`;
}

function renderSignalCheck() {
  const late = $('#signal-late');
  if (late) {
    late.innerHTML = signalLate();
    $('#next-decision').hidden = Boolean(late.innerHTML);
  }
  const el = $('#signal-check');
  if (!el || !D.signal) return;
  const list = holdings(state.txs, D.prices, valuationDay());
  if (!list.length) {
    el.innerHTML = '<a class="link" href="#portfel">Dodaj swoje transakcje w zakładce Mój portfel GEM, a sprawdzę, czy portfel jest zgodny z sygnałem.</a>';
    return;
  }
  const wrong = list.filter((h) => !matchesSignal(h.ticker));
  const market = `${esc(D.signal.market ?? D.signal.ticker)}`;
  const older = [...new Set(list.filter((h) => matchesSignal(h.ticker) && !listingsFor(D.assetsLite[D.signal.asset]).some((l) => l.ticker === h.ticker)).map((h) => h.ticker))];
  el.innerHTML = wrong.length
    ? `<div class="banner warn"><b>Twój portfel różni się od sygnału.</b> Masz ${wrong.map((h) => `${esc(h.ticker)} (${esc(ACCOUNT_LABELS[h.account])})`).join(', ')}, a sygnał na ${monthFull(D.signal.forMonth)} to <b>${market}</b>: ${[...new Set(wrong.map((h) => signalTickerFor(h.account)))].map(esc).join(' lub ')}.</div>`
    : `<div class="banner good">✓ Twój portfel jest zgodny z sygnałem (${market}).${older.length ? ` Masz ${older.map(esc).join(', ')} – nie musisz zamieniać na ${esc(D.signal.ticker)}.` : ''}</div>`;
  renderCurrencyPersonal(list);
}

function renderCurrencyPersonal(list) {
  const el = $('#currency-personal');
  if (!el || !D.signal || !D.assetsLite) return;
  const rows = list.map((h) => {
    const currencies = D.accountCurrencies?.[h.account] ?? ['PLN'];
    if (matchesSignal(h.ticker)) return `<li><b>${esc(ACCOUNT_LABELS[h.account])}</b>: trzymasz ${esc(h.ticker)} – zgodne z sygnałem, nic nie zmieniaj.</li>`;
    const cash = currencies.every((c) => c === 'PLN') ? 'PLN' : h.currency;
    const advice = currencyAdvice({ asset: D.signal.asset, assets: D.assetsLite, account: h.account, accountCurrencies: currencies, cash, transitions: D.transitions });
    return `<li><b>${esc(ACCOUNT_LABELS[h.account])}</b>: sprzedaj ${esc(h.ticker)}, kup ${esc(currencyAdviceText(advice, cash))}</li>`;
  });
  el.innerHTML = rows.length ? `<div class="banner info"><b>Dla Twojego portfela:</b><ul class="plain">${rows.join('')}</ul></div>` : '';
}

// Podgląd sygnału: 12-miesięczne wyniki z ostatniego zamknięcia, a gdy jest nowsza sesja w USA – razem z jej zmianą,
// i te same reguły co przy oficjalnym sygnale (strategy.js). live – z kiedy są kursy z tej sesji.
function previewNow() {
  const p = D.preview;
  if (!p || !D.rules) return null;
  const us = liveData?.us;
  const session = liveReturns(p, us, Object.fromEntries(Object.entries(D.assetsLite).map(([key, a]) => [key, a.proxy])));
  const returns = session ?? p.returns;
  try {
    const { asset } = decide(returns, D.rules, D.previous);
    return { returns, asset, asOf: p.asOf, date: session ? us.date : p.asOf, live: session && { date: us.date, final: us.final, when: liveFreshness({ us }).short } };
  } catch {
    return null;
  }
}

// Cała karta z jednego odczytu: bez nowszej sesji to ta sama treść, którą przygotowała codzienna aktualizacja.
function renderPreview() {
  const el = $('#preview-now');
  const view = el && previewNow();
  if (view) el.innerHTML = previewCard({ assets: D.assetsLite, rules: D.rules, view, official: D.previous, nextDecision: D.nextDecision });
}

// ---------- Start ----------
applyTheme();
bindTxDialog();
bindXtbDialog();
bindSettings();
bindTaxTools();
$('#btn-settings').addEventListener('click', openSettings);
let resizeTimer = null;
dialogKeyboard();
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => !$('#tab-portfel').hidden && renderPortfolio.onResize?.(), 150);
});
document.documentElement.classList.add('js');
// Po dotknięciu oka zakładka i otwarte okno rysują się od nowa. To, co wpisano w oknie, zostaje.
coverStart(() => {
  if (covered()) delete $('#broker-root')?.dataset.value;
  if (!$('#tab-portfel').hidden) redrawInPlace($('#portfel-root'), renderPortfolio);
  if (!$('#tab-podatki').hidden) renderTaxTools();
  if ($('#tx-dialog').open) updateTxForm();
  if ($('#xtb-dialog').open) updateXtb();
});
route(startPage() === 'rynki' ? 'rynki' : 'sygnal', false);
renderSignalCheck();
refreshLibraryPrices();
refreshLive = liveStart(onLive);
if (state.sync?.token) syncNow(false);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
