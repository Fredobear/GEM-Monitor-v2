// Interfejs dziennika finansowego. Dane są zapisywane wyłącznie w tej przeglądarce (localStorage, dokumenty w IndexedDB).
// Strona ma zablokowane połączenia sieciowe (Content-Security-Policy: connect-src 'none'), więc nie może ich nigdzie wysłać.
// Kursy walut i notowania to pliki tej samej aplikacji (data/*.js), odświeżane przez GitHub Actions. Strona wczytuje je
// tak jak własny skrypt: niczego przy tym nie wysyła.
// Korzysta z funkcji z finance-core.js i mmbackup.js (wklejonych wyżej w tym samym skrypcie).

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const NF0 = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 0 });
const NF2 = new Intl.NumberFormat('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const NF1 = new Intl.NumberFormat('pl-PL', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const NF4 = new Intl.NumberFormat('pl-PL', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
const tidy = (x) => (Math.abs(x) < 0.005 ? 0 : x);
const minus = (s) => s.replace(/^-/, '−');
// Kwoty: zl, zl0 i money zakrywają się razem z ekranem (cover.js), więc nowa kwota jest zakryta, dopóki nie wybierze się
// świadomie wersji …Open. Ta jest dla wydatków, budżetów, limitów i cen, które widać zawsze.
const zlOpen = (x) => `${minus(NF2.format(tidy(x)))} zł`;
const zl0Open = (x) => `${minus(NF0.format(Math.round(tidy(x)) || 0))} zł`;
const moneyOpen = (x, cur) => (!cur || cur === 'PLN' ? zlOpen(x) : `${minus(NF2.format(tidy(x)))} ${cur}`);
const zl = (x) => (covered() ? `${DOTS} zł` : zlOpen(x));
const zl0 = (x) => (covered() ? `${DOTS} zł` : zl0Open(x));
const money = (x, cur) => (covered() ? `${DOTS} ${curLabel(cur)}` : moneyOpen(x, cur));
const signed = (x) => (covered() ? zl(x) : `${x < -0.004 ? '−' : '+'}${zl(Math.abs(x))}`);
// Kwota operacji albo stałej pozycji: wydatek widać zawsze, resztę zakrywam.
const typeZl = (type, x) => (type === 'wydatek' ? zlOpen : zl)(x);
const typeMoney = (type, x, cur) => (type === 'wydatek' ? moneyOpen : money)(x, cur);
// Kolor, który zdradzałby znak zakrytej kwoty.
const signCls = (cls) => (covered() ? '' : cls);
const debtText = (x, text = zl) => `${covered() ? '' : '−'}${text(x)}`;
const pct = (x) => (x === null || !Number.isFinite(x) ? '–' : `${Math.round(x * 100)}%`);
const pct1 = (x) => `${NF1.format(Math.abs(x * 100))}%`;
// Udział w sumie: bardzo mały, ale niezerowy, to „<1%”, a nie 0%.
const pctPart = (x) => (x > 0 && x < 0.005 ? '<1%' : pct(x));
// Zysk lub strata z procentem, np. „+1234,50 zł (+12,3%)”.
const gainText = (gain, gainPct, of = '') => `${signed(gain)}${gainPct === null || !Number.isFinite(gainPct) ? '' : ` (${gainPct < -0.00005 ? '−' : '+'}${pct1(gainPct)}${of})`}`;
const gainClass = (x) => (x > 0.004 ? 'pos' : x < -0.004 ? 'neg' : '');
const isFundLot = (l) => typeof l?.asset === 'string' && l.asset.startsWith(FUND_PREFIX);
// Kwota w kratce kalendarza: pełna, bez groszy i bez „zł” (np. 12 345).
const compact = (x) => NF0.format(Math.round(x));
const fmtInput = (x) => (Number.isFinite(x) && Math.abs(x) >= 0.005 ? String(round2(x)).replace('.', ',') : '');
const fmtQty = (q, dec = 6) => (Number.isFinite(q) && q ? String(Number(q.toFixed(dec))).replace('.', ',') : '');
const qtyText = (q, dec) => (covered() ? DOTS : fmtQty(q, dec));
const curLabel = (cur) => (!cur || cur === 'PLN' ? 'zł' : cur);
const plural = (n, one, few, many) => (n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? few : many);
const MONTHS = ['styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec', 'lipiec', 'sierpień', 'wrzesień', 'październik', 'listopad', 'grudzień'];
const MONTHS_GEN = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'];
const MONTHS_SHORT = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];
const DOW = ['niedziela', 'poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota'];
const DOW_SHORT = ['niedz.', 'pon.', 'wt.', 'śr.', 'czw.', 'pt.', 'sob.'];
const DOW_HEAD = ['Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'So', 'Nd'];
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const dowOf = (iso) => new Date(`${iso}T12:00:00`).getDay();
const thisYear = (iso) => iso.slice(0, 4) === today().slice(0, 4);
const monthLabel = (m) => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
const dayLabel = (iso) => `${DOW[dowOf(iso)]}, ${Number(iso.slice(8, 10))} ${MONTHS_GEN[Number(iso.slice(5, 7)) - 1]}${thisYear(iso) ? '' : ` ${iso.slice(0, 4)}`}`;
const shortDate = (iso, withYear = !thisYear(iso)) => `${Number(iso.slice(8, 10))} ${MONTHS_SHORT[Number(iso.slice(5, 7)) - 1]}${withYear ? ` ${iso.slice(0, 4)}` : ''}`;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
const byNewest = (a, b) => (a.date === b.date ? (b.time ?? '').localeCompare(a.time ?? '') || (b.createdAt ?? 0) - (a.createdAt ?? 0) : a.date < b.date ? 1 : -1);
const sumOf = (list, type) => list.reduce((s, t) => s + (t.type === type ? t.amount : 0), 0);
const fmtSize = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

// ---------- Kursy NBP i ceny ----------
// data/ceny.js: kursy NBP i ceny funduszy strategii GEM (ten sam plik czyta strona GEM). Limity wpłat IKE/IKZE i data
// publikacji są w elemencie #fin-market.
const MARKET = (() => {
  let page = {};
  try {
    page = JSON.parse(document.getElementById('fin-market')?.textContent || '{}') ?? {};
  } catch {
    // bez tych danych brakuje tylko limitów IKE/IKZE
  }
  const prices = self.GEM_CENY ?? {};
  return { generatedAt: page.generatedAt ?? null, limits: page.limits ?? {}, fx: prices.fx ?? {}, spot: prices.spot ?? {}, assets: prices.instruments ?? {}, gemValues: {} };
})();
// Data ostatniego punktu w podanych szeregach [[data, wartość], …].
const lastDay = (lists) => lists.reduce((m, pairs) => (pairs?.length && (!m || pairs.at(-1)[0] > m) ? pairs.at(-1)[0] : m), null);
const pricesDay = () => lastDay(Object.values(MARKET.assets).filter((a) => !a.library).flatMap((a) => [a.series, a.quotes]));
// Kurs waluty z datą notowania (do podpowiedzi przy kwotach).
function fxInfo(cur, date) {
  const pairs = MARKET.fx?.[cur];
  if (!pairs?.length) return null;
  let p = pairs[0];
  for (const x of pairs) {
    if (x[0] > date) break;
    p = x;
  }
  return { rate: p[1], date: p[0] };
}
const valuationDate = () => today();

// Instrumenty z biblioteki XTB (akcje i ETF-y z GPW, obserwowane z USA, ETF-y UCITS wyceniane według indeksu):
// notowania z pliku aplikacji data/notowania.js (zwykły skrypt z tej samej strony – nic nie jest wysyłane).
let libraryQuotes = null;
// Fundusze ING TFI (np. w PPE): wyceny jednostek z pliku data/fundusze.js.
let fundsData = null;
// Złoto (cena NBP za gram), kryptowaluty (CoinGecko) i dane do wyceny obligacji skarbowych (inflacja GUS, stopa NBP,
// oferta) – z plików data/zloto.js, data/krypto.js i data/obligacje.js.
let goldData = null;
let cryptoData = null;
let bondData = null;

// Kursy z sesji (data/teraz.js) są nakładane na wczytane dane – patrz live.js. priceStamp rośnie przy każdej zmianie cen:
// na nim opiera się pamięć podręczna wyceny portfela GEM i majątku dzień po dniu.
const PAGE = { fx: MARKET.fx, spot: MARKET.spot, assets: MARKET.assets, library: null, gold: null, crypto: null };
let liveData = null;
let refreshLive = null; // odświeżenie na żądanie – ustawiane przy starcie
let priceStamp = 1;
function applyLive() {
  if (!liveData) return false;
  Object.assign(PAGE, { library: libraryQuotes, gold: goldData, crypto: cryptoData });
  if (!liveApply(PAGE, liveData)) return false;
  // Instrumenty z biblioteki są złożone z notowań i kursów walut, więc trzeba je złożyć jeszcze raz.
  for (const [symbol, a] of Object.entries(MARKET.assets)) if (a.library) addLibraryAsset(symbol, a.name, a.currency);
  priceStamp++;
  return true;
}
async function needQuotes() {
  if (!libraryQuotes) {
    libraryQuotes = await instLoadQuotes();
    if (libraryQuotes) applyLive();
  }
  return libraryQuotes;
}
async function needGold() {
  if (!goldData) {
    goldData = await assetLoadGold();
    if (goldData) applyLive();
  }
  return goldData;
}
async function needCrypto() {
  if (!cryptoData) {
    cryptoData = await assetLoadCrypto();
    if (cryptoData) applyLive();
  }
  return cryptoData;
}
async function needFunds() {
  if (!fundsData) fundsData = await instLoadFunds();
  return fundsData;
}
// Wyceny ING TFI z danego dnia pojawiają się w ciągu dnia: nowszy plik zastępuje wczytany.
async function refreshFunds() {
  const stamp = liveData?.funds;
  if (!fundsData || !stamp || stamp <= fundsData.updatedAt) return false;
  const next = await instReloadScript('data/fundusze.js', 'GEM_FUNDUSZE', stamp);
  if (!next?.funds || next.updatedAt <= fundsData.updatedAt) return false;
  fundsData = next;
  for (const [symbol, a] of Object.entries(MARKET.assets)) if (a.library && symbol.startsWith(FUND_PREFIX)) addLibraryAsset(symbol, a.name, a.currency);
  return true;
}

const isMarketLot = (l) => l.asset && l.asset !== 'manual' && !isBondLot(l);
function addLibraryAsset(symbol, name, currency) {
  if (!symbol || (MARKET.assets?.[symbol] && !MARKET.assets[symbol].library)) return false;
  let entry = null;
  if (symbol === GOLD_ASSET) entry = goldEntry(goldData);
  else if (symbol.startsWith(CRYPTO_PREFIX)) entry = cryptoEntry(cryptoData, symbol);
  else if (symbol.startsWith(FUND_PREFIX)) entry = fundsData ? fundEntry(fundsData, symbol) : null;
  else entry = libraryQuotes ? instEntry(libraryQuotes, symbol, currency || 'PLN', MARKET.fx) : null;
  if (!entry) return false;
  MARKET.assets[symbol] = { name: name || symbol, ...entry, library: true };
  priceStamp++;
  return true;
}
async function ensureBondData() {
  if (!bondData) bondData = await assetLoadBonds();
  if (bondData && MARKET.bonds !== bondData) {
    MARKET.bonds = bondData;
    priceStamp++;
    return true;
  }
  return false;
}
async function ensureLibraryAssets() {
  const all = fin.accounts.flatMap((a) => a.lots ?? []);
  const bondsAdded = all.some(isBondLot) ? await ensureBondData() : false;
  const wanted = new Map(all.filter(isMarketLot).map((l) => [l.asset, l]));
  // Instrumenty z portfela GEM spoza funduszy strategii (np. ETF kupiony przed zmianą listy).
  const gemAccounts = new Set(fin.accounts.filter((a) => a.gemAccount && a.gemValuation).map((a) => a.gemAccount));
  if (gemAccounts.size) for (const t of gemTxsLoad()) if (!t.deleted && t.ticker && t.currency && gemAccounts.has(t.account) && !wanted.has(t.ticker)) wanted.set(t.ticker, { asset: t.ticker, name: t.name, currency: t.currency });
  const lots = [...wanted.values()].filter((l) => !MARKET.assets[l.asset]);
  if (!lots.length) return bondsAdded;
  const kind = (l) => (isGoldLot(l) ? 'gold' : isCryptoLot(l) ? 'crypto' : l.asset.startsWith(FUND_PREFIX) ? 'fund' : 'xtb');
  const kinds = new Set(lots.map(kind));
  if (kinds.has('xtb')) await needQuotes();
  if (kinds.has('fund')) await needFunds();
  if (kinds.has('gold')) await needGold();
  if (kinds.has('crypto')) await needCrypto();
  let added = bondsAdded;
  for (const l of lots) added = addLibraryAsset(l.asset, l.name, l.currency) || added;
  return added;
}
// ---------- Portfel GEM (zakładka GEM → Mój portfel GEM w tej samej przeglądarce) ----------
// Dziennik czyta i dopisuje wpłaty w portfelu GEM (klucz gem.v1.transactions). Stan rachunku, np. IKE, liczy tak samo jak
// zakładka GEM (accountState z core.js): ETF-y po bieżących cenach i wolne środki. Wszystko w tej przeglądarce.
const GEM_TX_KEY = 'gem.v1.transactions';
function gemTxsLoad() {
  try {
    const v = JSON.parse(localStorage.getItem(GEM_TX_KEY));
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
function gemTxsSave(list) {
  try {
    localStorage.setItem(GEM_TX_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}
let gemStates = {}; // rachunek (np. IKE) → accountState
let gemKey = '';
let gemStamp = 0;
function refreshGemValues() {
  MARKET.marks = tradeMarks(fin);
  const accounts = [...new Set(fin.accounts.filter((a) => a.gemAccount && a.gemValuation).map((a) => a.gemAccount))];
  const gemTxs = gemTxsLoad();
  const key = [today(), priceStamp, fin.updatedAt, accounts.join(), JSON.stringify(gemTxs)].join('|');
  if (key === gemKey) return;
  gemKey = key;
  gemStamp++;
  gemStates = {};
  MARKET.gemValues = {};
  const prices = { fx: MARKET.fx, spot: MARKET.spot, instruments: MARKET.assets };
  Object.assign(MARKET, withBrokerPrices(MARKET, fin, gemTxs));
  const txs = accounts.length ? gemCalcTxs(fin, gemTxs) : [];
  for (const account of accounts) {
    // Rachunek bez wpisów w portfelu GEM pokazuje saldo przelewów, jak zwykłe konto.
    if (!txs.some((t) => t.account === account && t.type !== 'wycena')) continue;
    gemStates[account] = accountState(txs, prices, { account, today: today() });
    MARKET.gemValues[account] = accountSummary(gemStates[account], { daily: true });
  }
}
// Operacje zapisane tylko w Finansach (np. stały przelew na IKE) → wpisy w portfelu GEM, powiązane w obu miejscach.
const gemLoose = (account) => gemCalcTxs(fin, gemTxsLoad()).filter((g) => g.loose && g.amountPLN > 0 && (!account || g.account === account));
function pushGemTxs(list) {
  const gemTxs = gemTxsLoad();
  const now = Date.now();
  for (const { loose, ...g } of list) {
    const id = newId();
    gemTxs.push({ ...g, id, createdAt: now, updatedAt: now });
    const t = fin.txs.find((x) => x.id === g.finTxId);
    if (t) Object.assign(t, { gemTxId: id, updatedAt: now });
  }
  return gemTxsSave(gemTxs);
}
// Limit wpłat w roku (IKE, IKZE) z danych podatkowych aplikacji.
function gemLimit(gemAccount, year) {
  const years = Object.keys(MARKET.limits ?? {}).map(Number).sort((a, b) => a - b);
  const y = years.includes(year) ? year : years.filter((x) => x <= year).pop();
  const l = y ? MARKET.limits[y] : null;
  return gemAccount === 'IKE' ? l?.ike ?? null : gemAccount === 'IKZE' ? l?.ikze ?? null : null;
}

const refreshLibraryAssets = () =>
  ensureLibraryAssets()
    .then((added) => {
      // Dane obligacji wczytane: zapisz wypłaty odsetek i wykupy, których termin minął.
      if (added && MARKET.bonds) runRecurring();
      if (added) render();
    })
    .catch(() => {});

function marketNote() {
  const fxDay = lastDay(Object.values(MARKET.fx));
  if (!fxDay) return 'Brak kursów walut i cen ETF-ów (pojawią się po najbliższej aktualizacji aplikacji). Konta w obcych walutach i aktywa nie są na razie wliczane do majątku.';
  const { parts = [], nbp } = liveFreshness(liveData) ?? {};
  const live = nbp && !parts.includes(nbp) ? [...parts, nbp] : parts;
  if (live.length) return `Kursy: ${live.join(' · ')}. W czasie sesji odświeżają się mniej więcej co pół godziny.`;
  return `Kursy walut: średnie NBP z ${shortDate(fxDay, true)}.${pricesDay() ? ` Ceny ETF-ów: z ${shortDate(pricesDay(), true)}.` : ''}`;
}

// ---------- Świeżość kursów i odświeżanie ----------
// Wiersz pod majątkiem: z której godziny są kursy, z przyciskiem. Bez inwestycji i walut obcych jest zbędny.
const freshText = () => liveFreshness(liveData)?.short || (pricesDay() ? `z ${shortDate(pricesDay(), true)}` : '');
function freshLine() {
  if (!activeAccounts().some((a) => a.lots?.length || a.gemAccount || (a.currency && a.currency !== 'PLN'))) return '';
  const text = freshText();
  return `<p class="small muted fresh">${text ? `Kursy: <b>${esc(text)}</b>` : 'Brak kursów'} · <button type="button" class="link" data-act="refresh">Odśwież</button></p>`;
}

// Nowe kursy na ekranie. Przy otwartym oknie albo w trakcie pisania przerysowanie czeka, żeby nic nie zniknęło.
let renderDue = false;
function redrawPrices() {
  refreshGemValues(); // okno, które jest otwarte, od razu liczy po nowych cenach
  const el = document.activeElement;
  const typing = $('#fin-root').contains(el) && /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName);
  if ($('dialog[open]') || typing) renderDue = true;
  else render();
}
document.addEventListener('close', () => renderDue && !$('dialog[open]') && render(), true);

// Po nowej pełnej aktualizacji strona wczytuje się od nowa i wraca na tę samą zakładkę.
const VIEW_KEY = 'gem.fin.view';
function keepView() {
  try {
    sessionStorage.setItem(VIEW_KEY, ui.view);
  } catch {
    // bez pamięci sesji strona otworzy się na Przeglądzie
  }
}
function restoreView() {
  try {
    const v = sessionStorage.getItem(VIEW_KEY);
    sessionStorage.removeItem(VIEW_KEY);
    if (v && VIEWS[v]) ui.view = v;
    localStorage.removeItem('gem.v1.summary'); // dawny skrót wyceny z zakładki GEM – teraz liczy się na miejscu
  } catch {
    // jak wyżej
  }
}

// Nowy odczyt: przy otwarciu aplikacji, po powrocie do niej, co 10 minut i po dotknięciu „Odśwież”.
async function onLive(live, { manual = false, opened = false } = {}) {
  if (!live) {
    if (manual) toast('Nie udało się pobrać kursów. Sprawdź połączenie z internetem.');
    return;
  }
  if (opened && liveOutdated(MARKET.generatedAt, live) && !$('dialog[open]')) {
    keepView();
    if (liveReload(live.daily)) return;
  }
  const before = freshText();
  liveData = live;
  const changed = applyLive();
  const funds = await refreshFunds();
  if (changed || funds) redrawPrices();
  else for (const el of $$('.fresh')) el.outerHTML = freshLine();
  if (manual) toast(liveMessage({ changed: changed || funds, before, after: freshText(), online: navigator.onLine !== false }), 5000);
}

// ---------- Zapis danych ----------
const KEY = 'gem.fin.v1';
function load() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY));
    if (v?.version === 1) return { ...emptyFinance(), ...v };
  } catch {
    // brak danych albo uszkodzony zapis – zaczynamy od pustego dziennika
  }
  return emptyFinance();
}
let fin = load();
let persisted = false;
function save() {
  fin.updatedAt = Date.now();
  try {
    localStorage.setItem(KEY, JSON.stringify(fin));
  } catch {
    toast('Nie udało się zapisać danych. Zrób kopię zapasową (Więcej → Kopia i opcje).');
  }
  if (!persisted && navigator.storage?.persist) {
    persisted = true;
    navigator.storage.persist().catch(() => {});
  }
}

const ui = {
  view: 'przeglad',
  period: 'miesiac',
  anchor: today(),
  from: `${today().slice(0, 7)}-01`,
  to: today(),
  kind: 'wydatek',
  openCat: null,
  calMonth: today().slice(0, 7),
  calDay: today(),
  q: '',
  account: '',
  category: '',
  type: '',
  limit: 120,
  setTab: 'kategorie',
  worthRange: 12,
  worthMode: 'netto',
  dayRange: 0,
  dayMode: 'majatek',
  fcYears: 10,
  txMode: 'lista',
  detOpen: new Set(),
  csv: null,
  mm: null,
  inbox: false,
  notice: '',
  day: today(),
};

// Dane zaimportowane pierwszą wersją importu Money Managera: operacje bez kategorii to korekty salda.
{
  const r = repairLegacyMmImport(fin);
  if (r.fin !== fin) {
    fin = r.fin;
    save();
    if (r.corrections || r.renamed)
      ui.notice = `Dane z Money Managera zostały poprawione: ${r.corrections} ${plural(r.corrections, 'operacja bez kategorii to korekta', 'operacje bez kategorii to korekty', 'operacji bez kategorii to korekty')} salda (saldo początkowe i zmiany salda), więc nie liczą się już jako przychody ani wydatki.${r.renamed ? ` Uzupełniono nazwy ${r.renamed} wbudowanych kategorii.` : ''} Aby połączyć konta z Money Managera ze swoimi kontami, usuń poprzedni import (Więcej → Import) i wczytaj kopię ponownie.`;
  }
}

// ---------- Powiadomienia i cofanie ----------
function toast(text, ms = 3500) {
  const el = $('#toast');
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (el.hidden = true), ms);
}

// Powiadomienie z przyciskiem „Cofnij” (przywraca stan sprzed zmiany; gemSnapshot – także wpisy portfela GEM).
function showUndo(text, snapshot, gemSnapshot = null) {
  const el = $('#toast');
  el.innerHTML = `<span>${esc(text)}</span><button type="button" class="toast-btn">Cofnij</button>`;
  el.hidden = false;
  clearTimeout(toast.t);
  $('.toast-btn', el).onclick = () => {
    fin = { ...emptyFinance(), ...JSON.parse(snapshot) };
    save();
    if (gemSnapshot !== null) gemTxsSave(JSON.parse(gemSnapshot));
    el.hidden = true;
    render();
    toast('Przywrócono poprzedni stan.');
  };
  toast.t = setTimeout(() => (el.hidden = true), 10000);
}
function undoable(text, mutate, { gem = false } = {}) {
  const snapshot = JSON.stringify(fin);
  const gemSnapshot = gem ? JSON.stringify(gemTxsLoad()) : null;
  mutate();
  save();
  render();
  refreshLibraryAssets(); // np. kopia wczytana na nowym telefonie: notowania i fundusze jej pozycji nie są jeszcze wczytane
  showUndo(text, snapshot, gemSnapshot);
  scheduleDocCleanup();
}

function download(name, content, type) {
  const url = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------- Okna dialogowe ----------
dialogKeyboard();
const closeDialog = (dlg) => (dlg.open ? (dlg.close ? dlg.close() : dlg.removeAttribute('open')) : null);
for (const dlg of $$('dialog')) dlg.addEventListener('click', (ev) => (ev.target === dlg || ev.target.closest('[data-close]')) && closeDialog(dlg));

// Okno potwierdzenia. Zwraca dane formularza (pola z „extra”) albo null, gdy anulowano. Treść z kwotami podaje się jako
// funkcję, żeby po dotknięciu oka narysowała się od nowa.
let confirmBody = null;
function confirmAction({ title, body = '', extra = '', ack = '', ok = 'Usuń', danger = true }) {
  const dlg = $('#confirm-dialog');
  const f = $('form', dlg);
  $('#cf-title').textContent = title;
  confirmBody = typeof body === 'function' ? body : null;
  $('#cf-body').innerHTML = confirmBody ? confirmBody() : body;
  $('[data-cover]', dlg).hidden = !confirmBody;
  $('#cf-extra').innerHTML = extra;
  const ackBox = $('#cf-ack');
  $('#cf-ack-wrap').hidden = !ack;
  $('#cf-ack-label').textContent = ack;
  ackBox.checked = false;
  const okBtn = $('#cf-ok');
  okBtn.textContent = ok;
  okBtn.className = `btn ${danger ? 'danger-solid' : 'primary'}`;
  okBtn.disabled = Boolean(ack);
  ackBox.onchange = () => (okBtn.disabled = Boolean(ack) && !ackBox.checked);
  return new Promise((resolve) => {
    f.onsubmit = (ev) => {
      ev.preventDefault();
      if (okBtn.disabled) return;
      const data = Object.fromEntries(new FormData(f));
      resolve(data);
      closeDialog(dlg);
    };
    dlg.onclose = () => resolve(null);
    dialogOpen(dlg);
  });
}

// ---------- Dokumenty (paski płacowe, paragony, umowy) – IndexedDB na tym urządzeniu ----------
const DOC_KINDS = { pasek: 'Pasek płacowy', paragon: 'Paragon / faktura', umowa: 'Umowa', podatki: 'Podatki (PIT)', wyciag: 'Wyciąg bankowy', inne: 'Inny dokument' };
const docIcon = (type) => (String(type).startsWith('image/') ? '🖼️' : type === 'application/pdf' ? '📄' : '📎');
let docsDbPromise = null;
function docsDb() {
  docsDbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('gem-fin-docs', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('files');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return docsDbPromise;
}
async function docStore(mode, fn) {
  const db = await docsDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('files', mode);
    const req = fn(tx.objectStore('files'));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}
const getDoc = (id) => docStore('readonly', (s) => s.get(id));
const delDoc = (id) => docStore('readwrite', (s) => s.delete(id));
const docKeys = () => docStore('readonly', (s) => s.getAllKeys());

// Usunięte dokumenty znikają z pamięci dopiero po czasie na „Cofnij”.
let cleanupTimer = null;
function scheduleDocCleanup(delay = 15000) {
  clearTimeout(cleanupTimer);
  cleanupTimer = setTimeout(async () => {
    try {
      const live = new Set((fin.docs ?? []).map((d) => d.id));
      for (const k of await docKeys()) if (!live.has(k)) await delDoc(k);
    } catch {
      // brak IndexedDB (np. tryb prywatny) – nic do sprzątania
    }
  }, delay);
}

async function saveDocFile(file, meta) {
  const id = newId();
  const doc = { id, name: file.name || 'dokument', type: file.type || '', size: file.size, kind: meta.kind || 'inne', date: meta.date || today(), txId: meta.txId ?? null, addedAt: Date.now() };
  fin.docs = [...(fin.docs ?? []), doc];
  try {
    // Plik zapisujemy jako ArrayBuffer (najpewniejsze w Safari na iPhonie).
    await docStore('readwrite', (s) => s.put({ name: doc.name, type: doc.type, data: meta.buffer }, id));
    return doc;
  } catch {
    fin.docs = fin.docs.filter((d) => d.id !== id);
    toast(`Nie udało się zapisać pliku ${doc.name} (brak miejsca albo zablokowana pamięć przeglądarki).`, 6000);
    return null;
  }
}

async function docBlob(id) {
  const meta = (fin.docs ?? []).find((d) => d.id === id);
  const rec = await getDoc(id).catch(() => null);
  if (!meta || !rec) return null;
  return { meta, file: new File([rec.data], meta.name, { type: rec.type || meta.type || 'application/octet-stream' }) };
}

async function shareDoc(id) {
  const d = await docBlob(id);
  if (!d) return toast('Nie znaleziono pliku w pamięci urządzenia.');
  if (navigator.canShare?.({ files: [d.file] })) {
    navigator.share({ files: [d.file], title: d.meta.name }).catch(() => {});
  } else download(d.meta.name, d.file);
}

async function openDoc(id) {
  const d = await docBlob(id);
  if (!d) return toast('Nie znaleziono pliku w pamięci urządzenia (mógł zostać usunięty razem z danymi witryny).', 6000);
  if (d.file.type.startsWith('image/')) {
    const url = URL.createObjectURL(d.file);
    $('#dv-title').textContent = d.meta.name;
    $('#dv-body').innerHTML = `<img src="${url}" alt="${esc(d.meta.name)}">`;
    $('#dv-share').onclick = () => shareDoc(id);
    $('#doc-dialog').onclose = () => URL.revokeObjectURL(url);
    return dialogOpen($('#doc-dialog'));
  }
  // PDF: w aplikacji z ekranu początkowego iPhone'a najpewniej działa arkusz „Udostępnij” (podgląd, zapis w Plikach).
  if (navigator.standalone && navigator.canShare?.({ files: [d.file] })) return shareDoc(id);
  const url = URL.createObjectURL(d.file);
  if (!window.open(url, '_blank')) download(d.meta.name, d.file);
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// ---------- Pomocnicze ----------
const cat = (id) => fin.categories.find((c) => c.id === id);
const acc = (id) => fin.accounts.find((a) => a.id === id);
const activeAccounts = () => fin.accounts.filter((a) => !a.archived);
const NONE_CAT = { name: 'Do przypisania', emoji: '❓', color: '#94a3b8' };
const TYPE_SIGN = { wydatek: '−', przychod: '+', przelew: '', korekta: '' };
const TYPE_CLASS = { wydatek: '', przychod: 'pos', przelew: 'muted', korekta: 'muted' };
const accIcon = (a) => ACCOUNT_ICONS[a?.type] ?? '👛';
const colorVar = (c) => (c ? `--c:${esc(c)}` : '');
const accName = (id) => (id ? acc(id)?.name ?? '?' : 'usunięte konto');
const hasActivity = (id) => fin.txs.some((t) => !t.deleted && (t.accountId === id || t.toAccountId === id)) || fin.recurring.some((r) => r.accountId === id || r.toAccountId === id);

// Ikona i kolor operacji albo stałej pozycji.
function look(item, { recurring = false } = {}) {
  if (item.type === 'korekta') return { icon: '⚖️', color: '#64748b' };
  if (item.type === 'przelew') return { icon: isCard(acc(item.toAccountId)) ? '💳' : '⇄', color: '#64748b' };
  const c = cat(item.categoryId);
  if (c) return { icon: c.emoji, color: c.color };
  return recurring ? { icon: '🔁', color: '#64748b' } : { icon: NONE_CAT.emoji, color: NONE_CAT.color };
}

function defaultAccount(type) {
  const list = activeAccounts();
  if (type === 'wydatek' && list.some((a) => a.id === fin.lastAccountId)) return fin.lastAccountId;
  return (list.find((a) => !isCard(a) && a.type !== 'inwestycje') ?? list[0])?.id ?? '';
}

function accountOptions(selected, { none = true, filter = () => true } = {}) {
  const bal = balances(fin);
  const list = fin.accounts.filter((a) => (!a.archived || a.id === selected) && filter(a));
  return `${none ? '<option value="">— bez konta —</option>' : ''}${list
    .map((a) => `<option value="${esc(a.id)}" ${a.id === selected ? 'selected' : ''}>${esc(accIcon(a))} ${esc(a.name)}${covered() ? '' : ` (${esc(money(bal[a.id], a.currency))})`}</option>`)
    .join('')}`;
}

// Lista kont w oknie: po dotknięciu oka te same konta z saldami albo bez, a wybór się nie zmienia.
function fillAccounts(select, selected, options) {
  select.refill = () => {
    const v = select.value;
    select.innerHTML = options(v);
    select.value = v;
  };
  select.innerHTML = options(selected);
}
// Pole z kwotą wydatku jest zawsze czytelne, pozostałe pola z kwotami mają przy zakrytym ekranie kropki.
const openField = (input, on) => (on ? (input.dataset.open = '1') : delete input.dataset.open);

// Operacja z importu na koncie w obcej walucie: kwota z pliku jest w walucie konta, do raportów przeliczamy na złote.
function localizeTx(t) {
  const cur = accountCurrency(fin, t.accountId);
  if (cur === 'PLN' || t.accountAmount !== undefined) return t;
  const pln = convert(MARKET, t.amount, cur, 'PLN', t.date);
  if (pln !== null) Object.assign(t, { accountAmount: t.amount, amount: pln });
  return t;
}

// ---------- Wykresy (SVG) ----------
function donut(items, total, label, type) {
  const R = 66;
  const W = 20;
  const C = 2 * Math.PI * R;
  let offset = 0;
  const parts = items.filter((i) => i.amount > 0);
  const segs =
    total > 0
      ? parts
          .map((i) => {
            const len = (i.amount / total) * C;
            const gap = parts.length > 1 ? Math.min(1.5, len / 3) : 0;
            const s = `<circle r="${R}" cx="90" cy="90" fill="none" stroke="${esc(i.color)}" stroke-width="${W}" stroke-dasharray="${(len - gap).toFixed(2)} ${(C - len + gap).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 90 90)"><title>${esc(i.name)}: ${typeZl(type, i.amount)}</title></circle>`;
            offset += len;
            return s;
          })
          .join('')
      : '';
  return `<svg class="donut" viewBox="0 0 180 180" role="img" aria-label="${esc(label)}: ${esc(typeZl(type, total))}"><circle r="${R}" cx="90" cy="90" fill="none" stroke="var(--line)" stroke-width="${W}"/>${segs}<text x="90" y="88" text-anchor="middle" class="donut-v">${esc((type === 'wydatek' ? zl0Open : zl0)(total))}</text><text x="90" y="107" text-anchor="middle" class="donut-l">${esc(label)}</text></svg>`;
}

// Do 16 słupków wykres mieści się na szerokość ekranu; dłuższe przewijają się poziomo.
function bars(data, { height = 180, series }) {
  const fit = data.length <= 16;
  const W = fit ? 340 : Math.max(280, data.length * 24);
  const H = height;
  const M = { l: 6, r: 6, t: 10, b: 24 };
  const max = Math.max(1, ...data.flatMap((d) => series.map((s) => d[s.key] ?? 0)));
  const slot = (W - M.l - M.r) / data.length;
  const bw = Math.max(3, Math.min(18, (slot - 6) / series.length));
  const parts = [`<line x1="${M.l}" x2="${W - M.r}" y1="${H - M.b}" y2="${H - M.b}" class="axis-line"/>`];
  data.forEach((d, i) => {
    const x0 = M.l + i * slot + (slot - bw * series.length) / 2;
    series.forEach((s, k) => {
      const v = d[s.key] ?? 0;
      const h = (v / max) * (H - M.t - M.b);
      parts.push(`<rect x="${(x0 + k * bw).toFixed(1)}" y="${(H - M.b - h).toFixed(1)}" width="${(bw - 1).toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="${s.color}"><title>${esc(d.label)} – ${esc(s.name)}: ${zlOpen(v)}</title></rect>`);
    });
    if (d.tick) parts.push(`<text x="${(M.l + i * slot + slot / 2).toFixed(1)}" y="${H - 8}" text-anchor="middle" class="axis">${esc(d.tick)}</text>`);
  });
  const size = fit ? 'style="width:100%;height:auto"' : `width="${W}" height="${H}"`;
  return `<div class="bars-wrap"><svg class="bars" viewBox="0 0 ${W} ${H}" ${size} role="img">${parts.join('')}</svg></div><div class="legend-row">${series.map((s) => `<span><i class="sw" style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}</div>`;
}

// ---------- Wiersze list ----------
function txRow(t, { dated = false } = {}) {
  const { icon, color } = look(t);
  const c = cat(t.categoryId);
  if (t.type === 'korekta') {
    const cur = accountCurrency(fin, t.accountId);
    const v = t.accountAmount ?? t.amount;
    return `<button class="ftx" data-edit="${esc(t.id)}"><span class="cat-ico" style="${colorVar(color)}">${esc(icon)}</span><span class="ftx-main"><b>${esc(t.merchant || 'Korekta salda')}</b><small>${esc(accName(t.accountId))} · korekta salda, poza wydatkami</small></span><span class="ftx-amt muted">${covered() ? '' : v < 0 ? '−' : '+'}${esc(money(Math.abs(v), cur))}${cur !== 'PLN' ? `<small>≈ ${esc(zl(Math.abs(t.amount)))}</small>` : ''}</span></button>`;
  }
  const title = t.merchant || (t.type === 'przelew' ? 'Przelew' : c?.name ?? 'Bez opisu');
  const where = t.type === 'przelew' ? `${accName(t.accountId)} → ${accName(t.toAccountId)}` : [t.merchant || !c ? c?.name ?? NONE_CAT.name : '', t.accountId ? accName(t.accountId) : ''].filter(Boolean).join(' · ');
  const src = { applepay: 'Apple Pay', widzet: 'widżet', csv: 'import', stale: 'stała' }[t.source];
  const docs = (fin.docs ?? []).some((d) => d.txId === t.id) ? ' · 📎' : '';
  const extra = t.accountAmount !== undefined ? `<small>${esc(typeMoney(t.type, t.accountAmount, accountCurrency(fin, t.accountId)))}</small>` : t.time ? `<small>${esc(t.time)}</small>` : '';
  return `<button class="ftx" data-edit="${esc(t.id)}"><span class="cat-ico" style="${colorVar(color)}">${esc(icon)}</span><span class="ftx-main"><b>${esc(title)}</b><small>${esc([dated ? shortDate(t.date) : '', where, src].filter(Boolean).join(' · '))}${docs}</small></span><span class="ftx-amt ${TYPE_CLASS[t.type]}">${TYPE_SIGN[t.type]}${esc(typeZl(t.type, t.amount))}${extra}</span></button>`;
}

const txRowDated = (t) => txRow(t, { dated: true });

function planRow({ rec, date }) {
  const { icon, color } = look(rec, { recurring: true });
  return `<button class="ftx plan" data-edit-rec="${esc(rec.id)}"><span class="cat-ico" style="${colorVar(color)}">${esc(icon)}</span><span class="ftx-main"><b>${esc(rec.title)}</b><small>${esc(shortDate(date))} · ${esc((FREQS[rec.freq] ?? '').toLowerCase())}${rec.auto ? '' : ' · z potwierdzeniem'}</small></span><span class="ftx-amt">${TYPE_SIGN[rec.type]}${esc(typeMoney(rec.type, rec.amount, accountCurrency(fin, rec.accountId)))}</span></button>`;
}

function pendRow({ rec, date }) {
  const { icon, color } = look(rec, { recurring: true });
  return `<div class="pend-row"><span class="cat-ico" style="${colorVar(color)}">${esc(icon)}</span><span class="pend-main"><b>${esc(rec.title)}</b><small>termin ${esc(shortDate(date))} · ${esc((FREQS[rec.freq] ?? '').toLowerCase())}</small></span><span class="pend-amt ${TYPE_CLASS[rec.type]}">${TYPE_SIGN[rec.type]}${esc(typeMoney(rec.type, rec.amount, accountCurrency(fin, rec.accountId)))}</span><span class="pend-btns"><button class="btn small primary" data-settle="${esc(rec.id)}" data-post="1">Zapisz</button><button class="btn small ghost" data-settle="${esc(rec.id)}" data-post="0">Pomiń ten termin</button></span></div>`;
}

// ---------- Apple Pay: karty bez przypisanego konta ----------
function unmappedCards() {
  const m = new Map();
  for (const t of liveTx(fin)) if (t.card && !t.accountId) m.set(t.card.trim(), (m.get(t.card.trim()) ?? 0) + 1);
  return [...m].map(([card, count]) => ({ card, count }));
}

function cardPrompt() {
  const list = unmappedCards();
  if (!list.length || !activeAccounts().length) return '';
  return `<section class="card pend"><h2>Karty bez przypisanego konta</h2><p class="small muted">Te wydatki (z Apple Pay albo z widżetu) nie trafiły na żadne konto, bo nazwa z pliku nie pasuje do żadnego konta ani karty. Wybierz konto raz – kolejne wydatki z tą nazwą trafią na nie same.</p>${list
    .map(({ card, count }) => `<div class="map-row"><div><b>💳 ${esc(card)}</b><small>${count} ${plural(count, 'płatność', 'płatności', 'płatności')}</small></div><div class="row-inline"><select data-card-select="${esc(card)}" aria-label="Konto dla karty ${esc(card)}">${accountOptions(fin.accounts.find((a) => !a.archived && !isCard(a))?.id ?? '', { none: false })}</select><button class="btn small primary" data-assign-card="${esc(card)}">Przypisz</button></div></div>`)
    .join('')}</section>`;
}

// ---------- Przegląd ----------
const PERIODS = [['dzien', 'Dzień'], ['tydzien', 'Tydzień'], ['miesiac', 'Miesiąc'], ['rok', 'Rok'], ['okres', 'Okres']];

function currentRange() {
  if (ui.period === 'okres') return ui.from <= ui.to ? { from: ui.from, to: ui.to } : { from: ui.to, to: ui.from };
  return periodRange(ui.period, ui.anchor);
}

function periodLabel() {
  const a = ui.anchor;
  if (ui.period === 'dzien') return `${a === today() ? 'dziś' : DOW_SHORT[dowOf(a)]}, ${shortDate(a, true)}`;
  if (ui.period === 'tydzien') {
    const { from, to } = periodRange('tydzien', a);
    return `${shortDate(from, from.slice(0, 4) !== to.slice(0, 4))} – ${shortDate(to, true)}`;
  }
  if (ui.period === 'rok') return a.slice(0, 4);
  return monthLabel(a.slice(0, 7));
}

function periodControls() {
  const seg = `<div class="seg small period-seg" role="tablist">${PERIODS.map(([k, l]) => `<button data-period="${k}" class="${ui.period === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  if (ui.period === 'okres') return `<div class="period">${seg}<div class="dates"><label>Od <input type="date" id="p-from" value="${esc(ui.from)}"></label><label>Do <input type="date" id="p-to" value="${esc(ui.to)}"></label></div></div>`;
  const { from, to } = currentRange();
  const t = today();
  const away = t < from || t > to;
  return `<div class="period">${seg}<div class="pswitch"><button class="icon-btn" data-shift="-1" aria-label="Wcześniej">‹</button><b>${esc(periodLabel())}</b><button class="icon-btn" data-shift="1" aria-label="Później">›</button></div>${away ? '<div class="back-today"><button class="link small" data-act="period-today">wróć do dziś</button></div>' : ''}</div>`;
}

// Zysk z inwestycji w dniu (punkt z dailyWealth): procent od wpłaconych pieniędzy i kolor – bez procentu obok kolor
// zakrytej kwoty zdradzałby jej znak.
const dayGainPct = (d) => (d.invested > 0.5 ? d.gain / d.invested : null);
const gainTone = (gain, pct) => (pct === null ? signCls(gainClass(gain)) : gainClass(gain));

// Zysk na kafelku: ostatni punkt wykresu „Majątek dzień po dniu”, więc kwota i procent są w obu miejscach takie same.
// Pusty, gdy na kontach inwestycyjnych nie było jeszcze żadnej pozycji (same wolne środki).
function gainNote() {
  const t = today();
  const day = dailyWealth(fin, MARKET, { today: t, from: t })[0];
  const held = activeAccounts().some((a) => !a.excludeFromTotal && (a.gemValuation && a.gemAccount ? Math.abs(MARKET.gemValues[a.gemAccount]?.units ?? 0) > 0.004 : a.lots?.some((l) => l.asset !== 'manual')));
  if (!day || !(held || Math.abs(day.gain) > 0.004)) return '';
  const pct = dayGainPct(day);
  return `<small class="${gainTone(day.gain, pct)}">${esc(gainText(day.gain, pct))}</small>`;
}

function heroBalance() {
  if (!activeAccounts().length) return '';
  const t = today();
  const now = wealthAt(fin, MARKET, t);
  // Pod inwestycjami: zysk i ile z nich to wolne środki, np. na IKE.
  const invNote = `${gainNote()}${now.idle > 0.5 && !covered() ? `<small class="muted">w tym ${esc(zl(now.idle))} wolnych środków</small>` : ''}`;
  // Zmiana od końca poprzedniego miesiąca (gdy dziennik sięga tak daleko).
  const prevEnd = monthBounds(shiftMonth(t.slice(0, 7), -1)).to;
  const older = liveTx(fin).some((x) => x.date <= prevEnd) || fin.accounts.some((a) => (a.lots ?? []).some((l) => l.date <= prevEnd));
  const delta = older ? now.worth - wealthAt(fin, MARKET, prevEnd).worth : null;
  const stat = (label, value, cls = '', note = '') => `<span><i>${esc(label)}</i><b class="${cls}">${esc(value)}</b>${note}</span>`;
  return `<button class="card hero-bal" data-view="majatek" aria-label="Majątek netto – otwórz zakładkę Majątek"><span class="hb-main"><span class="hb-top"><span class="muted small">Majątek netto</span><span class="hb-chev" aria-hidden="true">›</span></span><span class="hb-val ${signCls(now.worth < -0.004 ? 'neg' : '')}">${esc(zl(now.worth))}</span>${delta === null ? '' : `<span class="small"><b class="${signCls(gainClass(delta))}">${esc(signed(delta))}</b> <span class="muted">w tym miesiącu</span></span>`}
  <span class="hb-stats">${stat('Gotówka i konta', zl(now.cash - now.lent))}${now.lent > 0.004 ? stat('Pożyczone innym', zl(now.lent)) : ''}${stat('Inwestycje', zl(now.investments), '', invNote)}${stat('Długi', now.debt > 0.004 ? debtText(now.debt) : zl(0), signCls(now.debt > 0.004 ? 'neg' : ''))}</span>${now.missing.length ? `<span class="small warn">Bez kursu waluty: ${esc(now.missing.join(', '))}</span>` : ''}</span></button>${freshLine()}`;
}

function alerts() {
  const out = [];
  if (ui.notice) out.push(`<div class="banner good">${esc(ui.notice)}</div>`);
  const n = liveTx(fin).filter((t) => isFlow(t) && !t.categoryId).length;
  if (n) out.push(`<div class="banner warn"><b>${n} ${plural(n, 'operacja czeka', 'operacje czekają', 'operacji czeka')} na kategorię.</b> <button class="link" data-act="inbox">Przypisz teraz</button></div>`);
  out.push(cardPrompt());
  const due = dueRecurring(fin, today());
  if (due.length) out.push(`<section class="card pend"><h2>Stałe pozycje do zatwierdzenia</h2>${due.map(pendRow).join('')}</section>`);
  // Wpłaty do planów inwestycyjnych do potwierdzenia (bez automatu albo bez ceny któregoś instrumentu).
  for (const d of duePlanDeposits(fin, today())) {
    if (d.plan.recurring.auto && !planBlocked.includes(`${d.accountId}|${d.planId}`)) continue;
    const key = `${d.accountId}|${d.planId}`;
    out.push(`<div class="banner info">📋 Wpłata do planu <b>${esc(d.plan.name)}</b> (${esc(d.account.name)}) z ${esc(shortDate(d.date, true))}: ${esc(money(d.plan.recurring.amount, d.account.currency))}${planBlocked.includes(key) ? ' – brakuje ceny któregoś instrumentu, wpisz ją' : ''}. <button class="link" data-plan-pay="${esc(`${key}|${d.date}`)}">Zapisz wpłatę</button> · <button class="link" data-plan-skip="${esc(key)}">Pomiń</button></div>`);
  }
  out.push(planRepairBanners());
  const bal = balances(fin);
  for (const a of activeAccounts()) {
    // Kredyt bez automatycznego zapisu rat: przypomnienie o racie na 3 dni przed terminem.
    if (isLoan(a) && !a.loan.autoPost) {
      const next = loanSchedule(a.loan).find((r) => r.kind === 'rata' && r.date >= today());
      const days = next ? daysBetween(today(), next.date) : 99;
      if (days <= 3) out.push(`<div class="banner info">🏠 <b>${esc(a.name)}</b>: rata ${days === 0 ? 'dziś' : days === 1 ? 'jutro' : `za ${days} dni (${esc(shortDate(next.date))})`} – ${esc(money(next.payment + (Number(a.loan.insurance) || 0), a.currency))}. <button class="link" data-loan="${esc(a.id)}">Szczegóły</button></div>`);
    }
    if (isLent(a) && a.dueDate && bal[a.id] > 0.5) {
      const days = daysBetween(today(), a.dueDate);
      const when = days < 0 ? `termin zwrotu minął ${-days} ${plural(-days, 'dzień', 'dni', 'dni')} temu` : days === 0 ? 'termin zwrotu dziś' : days === 1 ? 'termin zwrotu jutro' : `termin zwrotu za ${days} dni`;
      if (days <= 3) out.push(`<div class="banner ${days < 0 ? 'warn' : 'info'}">🤝 <b>${esc(a.name)}</b>: ${esc(when)} (${esc(shortDate(a.dueDate, true))}) – do oddania ${esc(money(bal[a.id], a.currency))}. <button class="link" data-lend-back="${esc(a.id)}">Zapisz zwrot</button></div>`);
    }
    const d = cardDue(a, bal[a.id], today());
    if (d && d.days <= 5) {
      const when = d.days === 0 ? 'dziś' : d.days === 1 ? 'jutro' : `za ${d.days} dni (${shortDate(d.due)})`;
      out.push(`<div class="banner info">💳 <b>${esc(a.name)}</b>: termin spłaty ${esc(when)}. Zadłużenie ${esc(zl(-bal[a.id]))}. <button class="link" data-repay="${esc(a.id)}">Spłać teraz</button></div>`);
    }
  }
  return out.join('');
}

// Naprawa wpłat do planów: pieniądze pobrane drugi raz (przelew był już zapisany osobno) i wpłaty wpisane dwa razy.
const planOf = (accountId, planId) => acc(accountId)?.plans?.find((p) => p.id === planId);
function planRepairBanners() {
  const out = [];
  const doubles = planDoubleCharges(fin);
  if (doubles.length) {
    const back = new Map();
    for (const d of doubles) back.set(d.fromId, (back.get(d.fromId) ?? 0) + d.back);
    const backText = [...back].map(([id, v]) => `${money(v, acc(id)?.currency)} na konto ${accName(id)}`).join(' i ');
    const plans = [...new Set(doubles.map((d) => `„${planOf(d.accountId, d.planId)?.name ?? ''}” (${accName(d.accountId)})`))].join(', ');
    const dates = doubles.map((d) => `${shortDate(d.date, true)} – ${money(d.amount, acc(d.accountId)?.currency)}`).join('; ');
    out.push(`<div class="banner warn">⚠️ <b>${doubles.length} ${plural(doubles.length, 'wpłata do planu pobrała', 'wpłaty do planu pobrały', 'wpłat do planu pobrało')} pieniądze drugi raz.</b> Plan ${esc(plans)}: ${esc(dates)}. W tych dniach był już osobny przelew na to konto, a wpłata zapisała kolejny. Naprawa kupi te jednostki z wolnej gotówki i zwróci ${esc(backText)}. <button class="link" data-plan-fix="1">Napraw</button> · <button class="link" data-plan-fix-ok="1">To nie błąd</button></div>`);
  }
  for (const d of planExternalDoubles(fin)) {
    const a = acc(d.accountId);
    // Konto poza majątkiem i zerowa gotówka: zapis podwójny, ale żadna kwota w aplikacji nie jest przez to błędna.
    if (!inWorth(a) && d.correctionId && !d.repeats.length) continue;
    const src = fin.txs.find((t) => t.id === d.sourceId);
    const sum = (v) => esc(money(v, a.currency));
    const day = (v) => esc(shortDate(v, true));
    const effect = inWorth(a) ? ' Wpływy są przez to zawyżone, a wynik inwestycji zaniżony.' : '';
    const repeat = d.repeats.map((r) => ` Ten sam przychód jest też wpisany drugi raz (${sum(r.amount)} z ${day(r.date)}) i skasowany korektą salda, więc zawyża przychody w raportach. Naprawa usunie obie te operacje.`).join('');
    const after = d.correctionId ? 'Jednostki i stan konta się nie zmienią' : `Jednostki się nie zmienią, a z konta zejdzie ${sum(d.amount)} wolnej gotówki, za którą je kupiono`;
    const key = esc(`${d.accountId}|${d.planId}|${d.entryId}`);
    out.push(`<div class="banner warn">⚠️ <b>${esc(a.name)}: ${sum(d.amount)} jest zapisane dwa razy</b> – jako ${src?.type === 'przelew' ? 'przelew' : 'przychód'} z ${day(src?.date ?? d.date)} i jako wpłata do planu „spoza aplikacji” z ${day(d.date)}.${effect}${repeat} ${after}. <button class="link" data-plan-ext-fix="${key}">Napraw</button> · <button class="link" data-plan-ext-ok="${key}">To nie błąd</button></div>`);
  }
  for (const { accountId, planId, a: x, b: y } of planDuplicates(fin)) {
    const p = planOf(accountId, planId);
    const cur = acc(accountId)?.currency;
    const lx = x.date === y.date ? 'pierwszą' : `z ${shortDate(x.date, true)}`;
    const ly = x.date === y.date ? 'drugą' : `z ${shortDate(y.date, true)}`;
    const k = (e) => esc(`${accountId}|${planId}|${e.id}`);
    out.push(`<div class="banner warn">⚠️ Wpłaty do planu „${esc(p?.name ?? '')}” ${esc(x.date === y.date ? `z ${shortDate(x.date, true)}` : `z ${shortDate(x.date, true)} i z ${shortDate(y.date, true)}`)} mają identyczne zakupy (${esc(money(x.amount, cur))}, te same jednostki i ceny) – jedna jest pewnie wpisana dwa razy. <button class="link" data-plan-del="${k(x)}">Usuń wpłatę ${esc(lx)}</button> · <button class="link" data-plan-del="${k(y)}">Usuń wpłatę ${esc(ly)}</button> · <button class="link" data-plan-dup-ok="${esc(`${accountId}|${planId}|${x.id}|${y.id}`)}">To nie duplikat</button></div>`);
  }
  return out.join('');
}

async function deletePlanEntryFlow(key) {
  const [accountId, planId, entryId] = key.split('|');
  const a = acc(accountId);
  const p = planOf(accountId, planId);
  const e = p?.log?.find((x) => x.id === entryId);
  if (!e) return;
  const buys = () => (e.buys ?? []).map((b) => `${b.asset.startsWith(FUND_PREFIX) || b.asset.startsWith(CRYPTO_PREFIX) ? planItemLabel(p.items.find((i) => i.asset === b.asset) ?? b) : b.asset} ${qtyText(Math.round(b.qty * 1e4) / 1e4)}`).join(', ');
  const tr = liveTx(fin).find((t) => (e.txIds ?? []).includes(t.id) && t.type === 'przelew');
  const body = () => `<p><b>${esc(shortDate(e.date, true))} · ${esc(money(e.amount, a.currency))}</b> · ${esc(planSourceText(a, e))}</p><p class="small muted">Znikną kupione w niej jednostki (${esc(buys())})${tr ? ` i przelew ${esc(money(tr.accountAmount ?? tr.amount, acc(tr.accountId)?.currency))} z konta ${esc(accName(tr.accountId))}` : ''}.</p>`;
  if (!(await confirmAction({ title: 'Usunąć wpłatę do planu?', body, ok: 'Usuń wpłatę' }))) return;
  undoable('Usunięto wpłatę do planu.', () => {
    fin = removePlanEntry(fin, accountId, planId, entryId);
  });
}

function categoryRows(list, from, to) {
  const exp = ui.kind === 'wydatek';
  if (!list.length) return `<p class="muted center">Brak ${exp ? 'wydatków' : 'przychodów'} w tym okresie.</p>`;
  const monthly = exp && ui.period === 'miesiac';
  return `<ul class="cat-rows">${list
    .map((c) => {
      const key = c.id ?? '_none';
      const open = ui.openCat === key;
      const budget = monthly && c.budget ? c.budget : null;
      const over = budget && c.amount > budget;
      const fill = budget ? Math.min(1, c.amount / budget) : c.share;
      const note = budget ? `<small class="${over ? 'neg' : 'muted'}">${over ? `budżet ${zl0Open(budget)} przekroczony o ${zl0Open(c.amount - budget)}` : `budżet ${zl0Open(budget)} · zostało ${zl0Open(budget - c.amount)}`}</small>` : '';
      let txs = '';
      if (open) {
        const rows = liveTx(fin)
          .filter((t) => t.type === ui.kind && t.date >= from && t.date <= to && (key === '_none' ? !t.categoryId : t.categoryId === key))
          .sort(byNewest);
        txs = `<div class="cat-tx">${rows.slice(0, 30).map(txRowDated).join('')}${rows.length > 30 ? `<button class="link small" data-cat-all="${esc(key)}">Pokaż wszystkie (${rows.length})</button>` : ''}</div>`;
      }
      return `<li><button class="cat-line" data-open-cat="${esc(key)}" aria-expanded="${open}" style="${colorVar(c.color)}"><span class="cat-ico">${esc(c.emoji)}</span><span class="cat-name"><b>${esc(c.name)}</b><span class="cat-bar"><span style="width:${(fill * 100).toFixed(1)}%${over ? ';background:var(--neg)' : ''}"></span></span>${note}</span><span class="cat-amt"><b>${esc(typeZl(ui.kind, c.amount))}</b><small>${esc(pctPart(c.share))}</small></span></button>${txs}</li>`;
    })
    .join('')}</ul>`;
}

// Poprzedni miesiąc w porównaniu: cały albo – gdy bieżący jeszcze trwa – tylko te same dni (np. „1–28 lis”).
function previousDays(cmp, month) {
  const prev = shiftMonth(month, -1);
  const day = Number(cmp.previousTo.slice(8, 10));
  const same = cmp.previousTo < monthBounds(prev).to;
  const days = day === 1 ? '1' : `1–${day}`;
  return { from: monthBounds(prev).from, to: cmp.previousTo, same, head: same ? `${days} ${MONTHS_SHORT[Number(prev.slice(5, 7)) - 1]}` : 'Poprz.', label: same ? `${days} ${monthGen(prev)}` : monthLabel(prev) };
}

function reportCards(s) {
  const out = [];
  // Słupki przychodów obok wydatków zdradzałyby zakrytą kwotę, więc wtedy zostają same wydatki.
  const series = [...(covered() ? [] : [{ key: 'przychody', name: 'Przychody', color: 'var(--pos)' }]), { key: 'wydatki', name: 'Wydatki', color: 'var(--neg)' }];
  const hiddenIncome = covered() ? '<p class="small muted">Słupki przychodów pokażą się po odkryciu kwot.</p>' : '';
  if (ui.period === 'miesiac') {
    const month = ui.anchor.slice(0, 7);
    const cmp = compareMonth(fin, month, today());
    const before = previousDays(cmp, month);
    // Każda kwota otwiera dymek z wydatkami, z których się składa (kategoria × okres).
    const amt = (id, col, value, cls = '') => `<button type="button" class="amt-pop ${cls}" data-cmp="${esc(id ?? '_none')}|${col}" aria-haspopup="dialog">${zl0Open(value)}</button>`;
    // Średnia tylko z pełnych miesięcy (bez miesiąca, w którym dziennik zaczyna się później niż 1. dnia).
    const runningNote = before.same ? ` Miesiąc jeszcze trwa, więc z poprzedniego liczą się te same dni (${before.label})${cmp.avgMonths ? ', a średnia jest z całych miesięcy' : ''}.` : '';
    const avgNote = cmp.avgMonths === 3 ? '' : cmp.avgMonths ? ` Średnia z ${cmp.avgMonths} ${plural(cmp.avgMonths, 'pełnego miesiąca', 'pełnych miesięcy', 'pełnych miesięcy')} – tyle jest ich przed tym miesiącem w dzienniku.` : ' Średnia pojawi się, gdy przed tym miesiącem będzie choć jeden pełny miesiąc w dzienniku.';
    if (cmp.rows.length)
      out.push(`<section class="card"><h2>Kategorie w porównaniu z poprzednim miesiącem</h2><div class="tbl-wrap"><table class="cmp-table"><thead><tr><th>Kategoria</th><th class="num">${esc(MONTHS_SHORT[Number(month.slice(5, 7)) - 1])}</th><th class="num">${esc(before.head)}</th><th class="num">Śr. ${cmp.avgMonths || 3} mies.</th></tr></thead><tbody>${cmp.rows
        .map((r) => `<tr><td>${esc(r.emoji)} ${esc(r.name)}</td><td class="num">${amt(r.id, 'cur', r.current, 'strong')}</td><td class="num ${r.current > r.previous ? 'neg' : 'pos'}">${amt(r.id, 'prev', r.previous)}</td><td class="num muted">${r.avg3 === null ? '–' : amt(r.id, 'avg', r.avg3)}</td></tr>`)
        .join('')}</tbody><tfoot><tr><td><b>Razem</b></td><td class="num">${amt('_all', 'cur', cmp.current.expense, 'strong')}</td><td class="num ${cmp.current.expense > cmp.previous.expense ? 'neg' : 'pos'}">${amt('_all', 'prev', cmp.previous.expense)}</td><td class="num muted">${cmp.avgExpense === null ? '–' : amt('_all', 'avg', cmp.avgExpense)}</td></tr></tfoot></table></div><p class="small muted">Dotknij kwoty, aby zobaczyć wydatki, z których się składa.${runningNote}${avgNote}</p></section>`);
  }
  if (ui.period === 'rok') {
    const y = ui.anchor.slice(0, 4);
    const months = Array.from({ length: 12 }, (_, i) => {
      const m = `${y}-${String(i + 1).padStart(2, '0')}`;
      const row = s.byMonth.find((x) => x.month === m) ?? { income: 0, expense: 0 };
      return { label: monthLabel(m), tick: MONTHS_SHORT[i], przychody: row.income, wydatki: row.expense };
    });
    // Średnia tylko z pełnych miesięcy: bez bieżącego (jeszcze trwa) i bez miesiąca, w którym dziennik zaczyna się później niż 1. dnia.
    const cur = today().slice(0, 7);
    const fs = flowStart(fin);
    const full = s.byMonth.filter((x) => fs.firstFull && x.month >= fs.firstFull && x.month < cur);
    const n = full.length;
    const sum = (k) => full.reduce((a, x) => a + x[k], 0);
    const skipped = skippedMonthsText(fs.partial?.startsWith(y) ? fs.partial : null, fs.start, cur.startsWith(y) ? cur : null);
    const avgText = n ? `Średnio miesięcznie (z ${n} ${plural(n, 'pełnego miesiąca', 'pełnych miesięcy', 'pełnych miesięcy')}): wydatki ${zl0Open(sum('expense') / n)}, przychody ${zl0(sum('income') / n)}.` : 'Średnia miesięczna pojawi się po pierwszym pełnym miesiącu w dzienniku.';
    out.push(`<section class="card"><h2>Miesiąc po miesiącu</h2>${bars(months, { series })}<p class="small muted">${esc(avgText)}${skipped ? ` ${esc(skipped)}` : ''}</p>${hiddenIncome}</section>`);
  }
  if (ui.period === 'okres' && s.byMonth.length > 1)
    out.push(`<section class="card"><h2>Miesiące</h2>${bars(
      s.byMonth.map((m) => ({ label: monthLabel(m.month), tick: `${MONTHS_SHORT[Number(m.month.slice(5, 7)) - 1]}${m.month.endsWith('-01') ? ` ${m.month.slice(2, 4)}` : ''}`, przychody: m.income, wydatki: m.expense })),
      { series },
    )}${hiddenIncome}</section>`);
  if (s.biggest.length > 2) out.push(`<section class="card"><h2>Największe wydatki</h2>${s.biggest.map(txRowDated).join('')}</section>`);
  if (s.topMerchants.length > 1)
    out.push(`<section class="card"><h2>Gdzie wydajesz najwięcej</h2><ul class="cat-list">${s.topMerchants.map((m) => `<li><div class="cat-row"><span>${esc(m.name)} <span class="muted small">× ${m.count}</span></span><b class="num">${esc(zlOpen(m.amount))}</b></div></li>`).join('')}</ul></section>`);
  return out.join('');
}

function onboarding() {
  return `<section class="card empty"><div class="empty-icon">👋</div><h2 class="h2-plain">Twój dziennik finansowy</h2>
  <p>Zapisuj wydatki i przychody, sprawdzaj je w kalendarzu i w raportach, ustaw stałe płatności, pilnuj zadłużenia kart i śledź swój majątek. Wszystko zostaje na tym urządzeniu.</p>
  <div class="start-grid">
   <button class="start" data-act="add-acc"><span>🏦</span><b>Dodaj konto</b><small>konto w banku, kartę kredytową, konto inwestycyjne, gotówkę</small></button>
   <button class="start" data-goto="import"><span>📦</span><b>Przenieś dane z Money Managera</b><small>plik .mmbackup z aplikacji Orange Dog</small></button>
   <button class="start" data-act="add-exp"><span>➖</span><b>Dodaj wydatek</b><small>konta możesz dodać później</small></button>
  </div></section>`;
}

function viewOverview() {
  if (!fin.accounts.length && !liveTx(fin).length && !fin.recurring.length) return `${ui.notice ? alerts() : ''}${onboarding()}`;
  const { from, to } = currentRange();
  const s = summarize(fin, from, to);
  const exp = ui.kind === 'wydatek';
  const list = exp ? s.expenseByCategory : s.incomeByCategory;
  const total = exp ? s.expense : s.income;
  const net = s.income > 0 && !covered() ? (s.net >= 0 ? ` <span class="muted">· zostaje ${pct(s.savingsRate)} przychodów</span>` : ' <span class="muted">· wydatki większe niż przychody</span>') : '';
  return `${heroBalance()}${alerts()}
  <section class="card">
    ${periodControls()}
    <div class="kind-toggle"><button class="exp ${exp ? 'on' : ''}" data-kind="wydatek"><span>Wydatki</span><b>${esc(zlOpen(s.expense))}</b></button><button class="inc ${exp ? '' : 'on'}" data-kind="przychod"><span>Przychody</span><b>${esc(zl(s.income))}</b></button></div>
    <div class="net-line">Bilans: <b class="${signCls(s.net >= 0 ? 'pos' : 'neg')}">${esc(signed(s.net))}</b>${net}</div>
    ${donut(list, total, exp ? 'wydatki' : 'przychody', ui.kind)}
    <div class="big-btns"><button class="big-btn exp" data-act="add-exp"><i>−</i>Wydatek</button><button class="big-btn inc" data-act="add-inc"><i>+</i>Przychód</button></div>
    ${widgetOn() ? `<div class="widget-row"><button class="btn small" data-act="import-ap">Wczytaj wydatki z widżetu</button><span class="small muted">${esc(lastImportText())}</span></div>${SHORTCUT_FILE}` : ''}
    ${categoryRows(list, from, to)}
  </section>
  ${reportCards(s)}`;
}

// ---------- Kalendarz ----------
function viewCalendar() {
  const month = ui.calMonth;
  const t = today();
  const cal = calendarMonth(fin, month);
  const { from, to } = monthBounds(month);
  const planBy = new Map();
  for (const p of recurringBetween(fin, from, to)) planBy.set(p.date, [...(planBy.get(p.date) ?? []), p]);
  const exp = cal.days.reduce((a, d) => a + d.expense, 0);
  const inc = cal.days.reduce((a, d) => a + d.income, 0);
  const elapsed = month === t.slice(0, 7) ? Number(t.slice(8, 10)) : month < t.slice(0, 7) ? cal.days.length : 0;
  const cells = Array.from({ length: cal.firstDow }, () => '<span class="cal-day out" aria-hidden="true"></span>');
  for (const d of cal.days) {
    const heat = d.expense && cal.maxExpense ? Math.round(8 + 52 * (d.expense / cal.maxExpense) ** 0.75) : 0;
    const cls = ['cal-day', d.date === t && 'today', d.date === ui.calDay && 'sel', d.date > t && 'future'].filter(Boolean).join(' ');
    const label = `${dayLabel(d.date)}${d.expense ? `, wydatki ${zlOpen(d.expense)}` : ''}${d.income ? `, przychody ${zl(d.income)}` : ''}${planBy.has(d.date) ? ', zaplanowana stała pozycja' : ''}`;
    cells.push(`<button class="${cls}" data-day="${d.date}" style="--h:${heat}%" aria-label="${esc(label)}"><span class="d">${d.day}</span>${d.income ? '<i class="inc-dot"></i>' : ''}${planBy.has(d.date) ? '<i class="plan-dot">↻</i>' : ''}<span class="v${d.expense >= 99999.5 ? ' long' : ''}">${d.expense ? esc(compact(d.expense)) : ''}</span></button>`);
  }
  const sel = ui.calDay && ui.calDay.startsWith(month) ? ui.calDay : '';
  return `<section class="card">
    <div class="pswitch"><button class="icon-btn" data-cal-shift="-1" aria-label="Poprzedni miesiąc">‹</button><b>${esc(cap(monthLabel(month)))}</b><button class="icon-btn" data-cal-shift="1" aria-label="Następny miesiąc">›</button></div>
    <div class="cal-sum"><span>Wydatki <b class="neg">${esc(zlOpen(exp))}</b></span><span>Przychody <b class="pos">${esc(zl(inc))}</b></span>${elapsed && exp ? `<span>Średnio dziennie <b>${esc(zlOpen(exp / elapsed))}</b></span>` : ''}</div>
    <div class="cal-grid" id="cal-grid">${DOW_HEAD.map((d) => `<span class="cal-dow">${d}</span>`).join('')}${cells.join('')}</div>
    <div class="cal-legend small muted"><span><i class="lg-heat"></i>im ciemniej, tym więcej wydane</span><span><i class="inc-dot"></i>przychód</span><span><i class="plan-dot">↻</i>stała pozycja</span>${month !== t.slice(0, 7) ? '<button class="link small" data-act="cal-today">wróć do dziś</button>' : ''}</div>
  </section>
  ${sel ? dayPanel(sel, planBy.get(sel) ?? []) : '<p class="muted center">Dotknij dnia, aby zobaczyć jego operacje.</p>'}`;
}

function dayPanel(date, plans) {
  const txs = liveTx(fin).filter((t) => t.date === date).sort(byNewest);
  const exp = sumOf(txs, 'wydatek');
  const inc = sumOf(txs, 'przychod');
  return `<section class="card day-panel"><div class="card-head"><h3 class="day-title">${esc(cap(dayLabel(date)))}</h3><span class="day-tot">${exp ? `<b class="neg">−${esc(zlOpen(exp))}</b>` : ''}${inc ? `<b class="pos">+${esc(zl(inc))}</b>` : ''}</span></div>
  ${txs.length ? txs.map(txRow).join('') : `<p class="muted">${date > today() ? 'Ten dzień jeszcze nie nadszedł.' : 'Brak operacji w tym dniu.'}</p>`}
  ${plans.length ? `<div class="day-sep"><span>Zaplanowane stałe pozycje</span></div>${plans.map(planRow).join('')}` : ''}
  <div class="row-btns"><button class="btn primary" data-act="add-day">+ Dodaj operację w tym dniu</button></div></section>`;
}

function shiftCal(n) {
  ui.calMonth = shiftMonth(ui.calMonth, n);
  ui.calDay = ui.calMonth === today().slice(0, 7) ? today() : '';
  render();
}

// ---------- Operacje ----------
function filteredTxs() {
  const q = ui.q.trim().toLowerCase();
  return liveTx(fin)
    .filter((t) => (!ui.account || t.accountId === ui.account || t.toAccountId === ui.account) && (!ui.type || t.type === ui.type) && (!ui.category || (ui.category === '_none' ? !t.categoryId && isFlow(t) : t.categoryId === ui.category)))
    .filter((t) => !q || `${t.merchant ?? ''} ${t.note ?? ''} ${cat(t.categoryId)?.name ?? ''} ${String(Math.abs(t.amount)).replace('.', ',')}`.toLowerCase().includes(q))
    .sort(byNewest);
}

function viewTransactions() {
  const list = filteredTxs();
  const a = ui.account ? acc(ui.account) : null;
  const groups = new Map();
  for (const t of list.slice(0, ui.limit)) {
    if (!groups.has(t.date)) groups.set(t.date, []);
    groups.get(t.date).push(t);
  }
  const opt = (v, l, sel) => `<option value="${esc(v)}" ${v === sel ? 'selected' : ''}>${esc(l)}</option>`;
  const b = a ? balances(fin)[a.id] : 0;
  const head = a
    ? `<div class="acc-head"><span class="acc-ico" style="${colorVar(a.color)}">${esc(accIcon(a))}</span><span class="acc-main"><b>${esc(a.name)}</b><small>saldo <b class="${signCls(b < -0.004 ? 'neg' : '')}">${esc(money(b, a.currency))}</b></small></span><button class="link small" data-act="clear-acc">wszystkie konta</button></div>`
    : '';
  return `<section class="card">
  <div class="card-head"><h2>${a ? 'Historia konta' : 'Operacje'}</h2><button class="btn small primary" data-act="add-tx">+ Dodaj</button></div>${head}
  <div class="filters">
   <input type="search" id="f-q" placeholder="Szukaj: opis, kategoria, kwota" value="${esc(ui.q)}">
   <select id="f-account">${opt('', 'Wszystkie konta', ui.account)}${fin.accounts.map((x) => opt(x.id, x.name, ui.account)).join('')}</select>
   <select id="f-category">${opt('', 'Wszystkie kategorie', ui.category)}${opt('_none', '❓ Do przypisania', ui.category)}${fin.categories.filter((c) => !c.archived || c.id === ui.category).map((c) => opt(c.id, `${c.emoji} ${c.name}`, ui.category)).join('')}</select>
   <select id="f-type">${opt('', 'Wszystkie typy', ui.type)}${Object.entries(FIN_TYPES).map(([k, l]) => opt(k, l, ui.type)).join('')}</select>
  </div>
  <p class="small muted">${list.length} ${plural(list.length, 'operacja', 'operacje', 'operacji')} · wydatki ${esc(zlOpen(sumOf(list, 'wydatek')))} · przychody ${esc(zl(sumOf(list, 'przychod')))}</p>
  ${[...groups]
    .map(([d, txs]) => {
      const spent = sumOf(txs, 'wydatek');
      return `<div class="day-sep"><span>${esc(dayLabel(d))}</span>${spent ? `<span>−${esc(zlOpen(spent))}</span>` : ''}</div>${txs.map(txRow).join('')}`;
    })
    .join('') || '<p class="muted">Brak operacji.</p>'}
  ${list.length > ui.limit ? '<div class="row-btns"><button class="btn" data-act="more">Pokaż więcej</button></div>' : ''}
  <div class="row-btns"><button class="btn ghost" data-act="export-csv">Eksportuj widoczne do CSV</button></div></section>`;
}

// ---------- Konta i majątek ----------
const WORTH_RANGES = [[6, '6 mies.'], [12, '1 rok'], [36, '3 lata'], [0, 'Wszystko']];

function lotLabel(l) {
  if (l.asset === 'manual') return l.name || 'Aktywo';
  if (isFundLot(l)) return `${l.name || 'Fundusz'} (kat. ${fundCategoryOf(l.asset)})`;
  if (isGoldLot(l)) return 'Złoto';
  if (isCryptoLot(l)) return l.name || cryptoIdOf(l.asset);
  if (isBondLot(l)) return `Obligacje ${l.asset.slice(BOND_PREFIX.length)}`;
  return l.asset;
}
// Ilość: kryptowaluty do 8 miejsc po przecinku, złoto w gramach (2 miejsca), reszta do 6.
const lotQtyText = (l, q) => (isGoldLot(l) ? `${covered() ? DOTS : NF2.format(q)} g` : qtyText(q, isCryptoLot(l) ? 8 : 6));
const lotUnit = (l) => (isFundLot(l) ? ' j.u.' : isGoldLot(l) || isCryptoLot(l) ? '' : ' szt.');

// Obligacje skarbowe na liście kont: odsetki, oprocentowanie w bieżącym okresie, najbliższa wypłata i ile wypłacisz dziś.
function bondLines(list, at) {
  const l0 = list[0];
  const t = BOND_TYPES[l0.bond?.type];
  if (!t) return '';
  let accrued = 0;
  let paid = 0;
  let net = 0;
  let qty = 0;
  let st0 = null;
  let estimated = false;
  for (const l of list) {
    const st = bondState(l, at, MARKET.bonds);
    if (!st || st.matured) continue;
    st0 = st0 ?? st;
    estimated = estimated || st.estimated;
    accrued += st.interest * l.qty;
    paid += st.paid * l.qty * (l.bond.ike ? 1 : 1 - BOND_TAX);
    net += (bondRedeem(l, st)?.net ?? 0) * l.qty;
    qty += l.qty;
  }
  if (!st0) return `<small class="muted">Po wykupie (${esc(shortDate(bondMaturity(l0), true))}).</small>`;
  const next = bondNextPayout(l0, st0);
  const parts = [`${t.cap ? 'odsetki narosłe (z dopisanymi)' : 'odsetki narosłe w tym okresie'} <b class="pos">+${esc(zl(accrued))}</b>`, `oprocentowanie ${esc(pctNum(st0.rate * 100))}%${t.kind === 'stale' ? '' : ` w ${st0.k}. ${t.step === 12 ? 'roku' : t.step === 1 ? 'miesiącu' : 'okresie'}`}${estimated ? ' <span class="warn">(szacunek – czeka na dane GUS/NBP)</span>' : ''}`];
  if (paid > 0.004) parts.push(`wypłacone odsetki ${esc(zl(paid))}${l0.bond.ike ? '' : ' po podatku'}`);
  if (next?.gross) parts.push(`najbliższa wypłata ${esc(shortDate(next.date, true))}: ok. ${esc(zl(next.gross * qty))} brutto`);
  parts.push(`wykup ${esc(shortDate(st0.maturity, true))}`);
  parts.push(`przy wcześniejszym wykupie dziś ok. <b>${esc(zl(net))}</b> na rękę${l0.bond.ike ? ' (IKE/IKZE – bez opłaty i podatku)' : ' (po opłacie i podatku)'}`);
  return `<small>${parts.join(' · ')}</small>`;
}

// Zysk w dowolnej walucie, np. „+1234,50 EUR (+12,3%)”.
const gainMoney = (gain, gainPct, cur) => `${covered() ? '' : gain < -0.004 ? '−' : '+'}${money(Math.abs(gain), cur)}${gainPct === null || !Number.isFinite(gainPct) ? '' : ` (${gainPct < -0.00005 ? '−' : '+'}${pct1(gainPct)})`}`;

// Aktywa konta inwestycyjnego w walucie konta (konto w EUR – w euro, jak w XTB), a przy innej walucie także w złotych.
function investmentLines(a, cash) {
  const at = valuationDate();
  const acur = a.currency || 'PLN';
  const sum = investSummary(MARKET, a, at, acur);
  // Pozycje tego samego instrumentu (np. kolejne wpłaty w planie) pokazujemy razem: ilość, koszt, wartość i zysk.
  const groups = new Map();
  // Obligacje po wykupie nie są już aktywami (ich wynik jest w zysku zrealizowanym).
  for (const l of (a.lots ?? []).filter((x) => !x.until && !(isBondLot(x) && lotEnd(x) <= at))) {
    const key = l.asset === 'manual' ? `manual:${l.id}` : l.asset;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(l);
  }
  const lines = [...groups.values()].map((list) => {
    const l0 = list[0];
    let value = 0;
    let cost = 0;
    let income = 0;
    let qty = 0;
    let costCur = 0;
    let valueCur = 0;
    let missing = false;
    for (const l of list) {
      const r = lotResult(MARKET, l, at, acur);
      if (!r) missing = true;
      else if (lotActive(l, at)) {
        value += r.value;
        cost += r.cost;
        income += r.income ?? 0;
        qty += l.qty;
        costCur += l.qty * l.price;
        valueCur += l.qty * lotPrice(MARKET, l, at);
      }
    }
    const inst = MARKET.assets?.[l0.asset];
    const approx = inst?.source === 'proxy' || (inst?.est && !inst.quotes?.length) ? '≈ ' : '';
    const cur = lotCurrency(MARKET, l0);
    // Przy cenie szacowanej według indeksu każda wpłata ma własny punkt odniesienia, więc to średnia: razy ilość daje wartość.
    const priceNow = qty > 0 ? valueCur / qty : 0;
    const priceChange = costCur > 0 ? valueCur / costCur - 1 : null;
    const gain = value + income - cost;
    const noMark = needsMark(l0) && !list.some((l) => hasMarketPrice(MARKET, l, at));
    const avg = qty > 0 ? costCur / qty : 0;
    const perUnit = isGoldLot(l0) ? ' zł/g' : ` ${curLabel(cur)}`;
    const detail = qty > 0
      ? `<small>zainwestowano ${esc(money(cost, acur))}${cur === acur && avg && !isBondLot(l0) ? ` (śr. ${esc(NF2.format(avg))}, teraz ${esc(approx)}${esc(NF2.format(priceNow))}${esc(perUnit)})` : ''} · <span class="${gainClass(gain)}">${esc(gainMoney(gain, cost > 0 ? (value + income) / cost - 1 : null, acur))}</span>${cur !== acur && priceChange !== null ? ` · cena w ${esc(cur)} ${priceChange < 0 ? '−' : '+'}${esc(pct1(priceChange))}` : ''}${list.length > 1 ? ` · ${list.length} ${plural(list.length, 'zakup', 'zakupy', 'zakupów')}` : ''}${noMark ? ' · <span class="warn">użyj „Zgraj z XTB”, aby zobaczyć zysk</span>' : ''}</small>${isBondLot(l0) ? bondLines(list, at) : ''}`
      : '';
    return `<div class="inv-line inv-pos"><span>${esc(lotLabel(l0))} · ${esc(lotQtyText(l0, Math.round(list.reduce((s, l) => s + l.qty, 0) * 1e8) / 1e8))}${lotUnit(l0)}${detail}</span><b>${missing && !value ? 'brak kursu' : esc(approx + money(value, acur))}</b></div>`;
  });
  // Konto w obcej walucie: dla porządku te same liczby w złotych (z efektem kursu walut).
  const pln = acur !== 'PLN' && sum?.positions ? investSummary(MARKET, a, at, 'PLN') : null;
  const head = sum?.positions
    ? `<div class="inv-sum"><div><span>Zainwestowano</span><b>${esc(money(sum.cost, acur))}</b></div><div><span>Wartość</span><b>${esc(money(sum.value, acur))}</b></div><div><span>Zysk</span><b class="${gainClass(sum.gain)}">${esc(gainMoney(sum.gain, null, acur))}</b>${sum.gainPct === null ? '' : `<small class="${gainClass(sum.gain)}">${sum.gainPct < -0.00005 ? '−' : '+'}${esc(pct1(sum.gainPct))}</small>`}</div></div>${pln ? `<div class="small muted">W złotych: zainwestowano ${esc(zl(pln.cost))} · wartość ${esc(zl(pln.value))} · zysk ${esc(gainText(pln.gain, pln.gainPct))} (razem ze zmianą kursu ${esc(acur)})</div>` : ''}`
    : '';
  const realized = sum?.realized !== null && sum?.realized !== undefined && Math.abs(sum.realized) >= 0.01 ? `<div class="inv-line"><span>Zysk zrealizowany (sprzedane pozycje)</span><b class="${signCls(gainClass(sum.realized))}">${esc(gainMoney(sum.realized, null, acur))}</b></div>` : '';
  const positions = lines.length ? `<details class="acc-det" data-det="${esc(a.id)}" ${ui.detOpen.has(a.id) ? 'open' : ''}><summary>${lines.length} ${plural(lines.length, 'pozycja', 'pozycje', 'pozycji')} – pokaż szczegóły</summary>${lines.join('')}${realized}</details>` : realized;
  return `${head}${positions}<div class="inv-line"><span>Wolna gotówka <button type="button" class="link small" data-edit-acc="${esc(a.id)}">popraw</button></span><b>${esc(money(cash, acur))}</b></div>${a.xtb?.at ? `<div class="small muted">Zgrane z XTB ${esc(shortDate(localToday(new Date(a.xtb.at))))}</div>` : ''}`;
}

const pctNum = (x) => NF2.format(Math.round(x * 100) / 100).replace(/,00$/, '');
const monthYear = (iso) => (iso ? `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}` : '–');

// Karta kredytowa: minimalna spłata i odsetki, gdy zadłużenie nie zostanie spłacone w terminie (z ustawień karty).
function cardCostLine(a, debt) {
  if (debt < 0.005 || !(a.cardRate > 0 || a.minPayPct > 0)) return '';
  const parts = [];
  if (a.minPayPct > 0) parts.push(`minimalna spłata ok. <b>${esc(zl(Math.min(debt, (debt * a.minPayPct) / 100)))}</b> (bank może mieć też kwotę minimalną)`);
  if (a.cardRate > 0) parts.push(`odsetki przy spłacie po terminie ok. <b>${esc(zl((debt * a.cardRate) / 1200))}</b> miesięcznie (${esc(pctNum(a.cardRate))}% rocznie)`);
  return `<div class="small muted">${parts.join(' · ')}</div>`;
}

// Kredyt: postęp spłaty, najbliższa rata, oprocentowanie i zgodność salda z harmonogramem.
function loanRateText(L, rate) {
  if (L.rateType === 'zero') return '0%';
  const ref = L.rateType === 'zmienne' && Number.isFinite(L.margin) ? ` (${L.refName || 'stawka'} ${pctNum(rate - L.margin)}% + marża ${pctNum(L.margin)}%)` : '';
  return `${pctNum(rate)}%${ref}`;
}
function loanInfo(a, b) {
  const L = a.loan;
  const cur = a.currency || 'PLN';
  const s = loanSummary(L, today());
  const ins = Number(L.insurance) || 0;
  const next = s.next
    ? `Następna rata: <b>${esc(shortDate(s.next.date))}</b> · <b>${esc(money(s.next.payment + ins, cur))}</b> <span class="muted">(kapitał ${esc(money(s.next.principal, cur))}, odsetki ${esc(money(s.next.interest, cur))}${ins ? `, opłaty ${esc(money(ins, cur))}` : ''})</span>`
    : '<b class="pos">Kredyt spłacony 🎉</b>';
  const drift = round2(-b - s.remaining);
  const fixedEnd = L.fixedUntil && L.fixedUntil >= today() && daysBetween(today(), L.fixedUntil) <= 120 ? `<div class="small warn">Okres stałej stopy kończy się ${esc(shortDate(L.fixedUntil, true))} – sprawdź w banku nowe oprocentowanie i wpisz je w szczegółach kredytu.</div>` : '';
  return `<div class="meter" title="Spłacony kapitał"><span style="width:${(s.progress * 100).toFixed(1)}%;background:var(--pos)"></span></div>
  <div class="loan-line">Spłacono <b>${esc(pct1(s.progress))}</b> kapitału · zostało <b>${esc(money(s.remaining, cur))}</b> z ${esc(money(s.original, cur))}</div>
  <div class="loan-line">${next}</div>
  <div class="loan-line muted">${esc(LOAN_KINDS[L.kind] ?? 'Kredyt')} · oprocentowanie ${esc(loanRateText(L, s.rate))} · raty ${L.installments === 'malejace' ? 'malejące' : 'równe'} · ${s.left} ${plural(s.left, 'rata', 'raty', 'rat')} do końca${s.end ? ` (${esc(monthYear(s.end))})` : ''}</div>
  ${fixedEnd}
  ${Math.abs(drift) >= 1 ? `<div class="small warn">Saldo w dzienniku różni się od harmonogramu o ${esc(money(Math.abs(drift), cur))}. <button class="link small" data-loan-sync="${esc(a.id)}">Ustaw według harmonogramu</button></div>` : ''}`;
}

// Konto powiązane z portfelem GEM (np. XTB IKE): co na nim jest (ETF-y i wolne środki), wpłaty, wynik i limit roczny.
function gemInfo(a) {
  const gemTxs = gemTxsLoad();
  const calc = gemCalcTxs(fin, gemTxs);
  const year = Number(today().slice(0, 4));
  const limit = gemLimit(a.gemAccount, year);
  const dep = gemYearDeposits(calc, a.gemAccount, year);
  const out = [];
  const s = a.gemValuation ? gemStates[a.gemAccount] : null;
  if (s) {
    const cash = Math.max(0, s.cash);
    const part = (x) => (s.value > 0 ? Math.round((x / s.value) * 100) : 0);
    const row = (label, value, cls = '') => `<div><span>${esc(label)}</span><b class="${cls}">${esc(value)}</b></div>`;
    const extra = (label, x) => (Math.abs(x) >= 0.005 ? row(label, signed(x), signCls(gainClass(x))) : ''); // z tych części składa się wynik
    out.push(`${s.value > 0 ? `<div class="split" role="img" aria-label="ETF-y ${part(s.units)}%, wolne środki ${part(cash)}%">${s.units > 0 ? `<span class="s-inv" style="flex:${((s.units / s.value) * 100).toFixed(2)}"></span>` : ''}${cash > 0 ? `<span class="s-cash" style="flex:${((cash / s.value) * 100).toFixed(2)}"></span>` : ''}</div>` : ''}
    <div class="split-key"><div><span><i class="key s-inv"></i>W ETF-ach</span><b>${esc(zl(s.units))}</b><small>${part(s.units)}% konta</small></div><div><span><i class="key s-cash"></i>Wolne środki</span><b>${esc(zl(cash))}</b><small>${s.checked ? `zgrane z XTB ${esc(shortDate(s.checked.date))}` : 'policzone z wpisów'}</small></div></div>
    <div class="money-rows">${s.positions.map((h) => `<div><span>${esc(h.ticker)} · ${esc(qtyText(h.quantity, 4))} szt.</span><b>${h.value === null ? 'brak ceny' : `${esc(zl(h.value))} <small class="${signCls(gainClass(h.gain))}">${esc(signed(h.gain))}</small>`}</b></div>`).join('')}${row('Wpłacono', zl(s.paid))}${extra('Sprzedane jednostki', s.closed)}${extra('Dywidendy i odsetki', s.income)}${extra('Różnica w wolnych środkach', s.adjusted)}${row('Wynik', gainText(s.gain, s.gainPct, ' wpłat'), gainClass(s.gain))}</div>`);
    for (const x of cashGaps(s)) out.push(`<div class="lv-box small">Zysk jest pewnie za ${x.type === 'kupno' ? 'niski' : 'wysoki'} o ok. <b>${esc(zl(x.amount))}</b>: ${esc(shortDate(x.date, true))} w XTB było o tyle ${x.type === 'kupno' ? 'mniej wolnych środków, niż wynika z wpisów. Wygląda to na niezapisany zakup.' : 'więcej wolnych środków, niż wynika z wpisów. Może to być niezapisana wpłata.'} <a href="index.html#portfel/zgraj/${esc(a.gemAccount)}">Zgraj z XTB</a></div>`);
    for (const m of s.missing.slice(0, 2)) out.push(`<div class="lv-box small">${m.type === 'wyplata' ? 'Wypłata' : `Zakup ${esc(m.ticker ?? '')}`} z ${esc(shortDate(m.date, true))} – o <b>${esc(zl(m.amount))}</b> więcej, niż według wpisów było wtedy na rachunku. Brakuje wpłaty albo innego zakupu. <a href="index.html#portfel/zgraj/${esc(a.gemAccount)}">Zgraj z XTB</a></div>`);
  } else if (a.gemValuation) out.push('<div class="ike-line muted">W portfelu GEM nie ma jeszcze wpisów z tego rachunku, więc konto pokazuje sumę przelewów.</div>');
  if (limit) {
    const share = Math.min(1, dep / limit);
    // Limit jest publiczny, więc pasek i „zostało” zdradzałyby zakrytą sumę wpłat.
    const meter = `<div class="meter" title="Wykorzystany limit wpłat"><span style="width:${(share * 100).toFixed(1)}%;background:${share >= 1 ? 'var(--warn)' : 'var(--accent)'}"></span></div>`;
    out.push(`${covered() ? '' : meter}<div class="ike-line">Wpłaty w ${year}: <b>${esc(zl(dep))}</b> z ${esc(zl0Open(limit))} limitu ${esc(a.gemAccount)}${covered() ? '' : ` · zostało <b>${esc(zl(Math.max(0, limit - dep)))}</b>`}</div>`);
  }
  // Operacje zapisane tylko w Finansach liczą się do stanu konta, ale zakładka GEM ich nie zna.
  const loose = a.gemValuation ? calc.filter((g) => g.loose && g.amountPLN > 0 && g.account === a.gemAccount) : [];
  if (loose.length) {
    const names = { wplata: 'wpłata', wyplata: 'wypłata', dywidenda: 'przychód' };
    out.push(`<div class="lv-box small">${loose.length === 1 ? 'Jedna operacja jest' : `${loose.length} ${plural(loose.length, 'operacja jest', 'operacje są', 'operacji jest')}`} tylko w Finansach: ${esc(loose.slice(0, 5).map((g) => `${names[g.type]} ${shortDate(g.date)} – ${zl(g.amountPLN)}`).join(', '))}${loose.length > 5 ? '…' : ''}. <button type="button" class="btn small" data-gem-push="${esc(a.gemAccount)}">Dopisz do portfela GEM</button></div>`);
  }
  const pending = unlinkedGemTxs(fin, gemTxs, a);
  if (pending.length) {
    const list = pending.slice(0, 6).map((g2) => `${g2.type === 'wplata' ? 'wpłata' : 'wypłata'} ${shortDate(g2.date)} – ${zl(g2.amountPLN)}`).join(', ');
    out.push(`<div class="lv-box small">W portfelu GEM ${pending.length === 1 ? 'jest operacja' : 'są operacje'} na ${esc(a.gemAccount)}, ${pending.length === 1 ? 'której' : 'których'} nie ma w Finansach: ${esc(list)}${pending.length > 6 ? '…' : ''}.
    <label class="field">Z konta / na konto<select data-gem-from="${esc(a.id)}">${accountOptions(defaultAccount('przelew'), { none: false, filter: (x) => x.id !== a.id && !isLoan(x) && !x.gemAccount })}</select></label>
    <button type="button" class="btn small" data-gem-link="${esc(a.id)}">Zapisz jako ${pending.length === 1 ? 'przelew' : `przelewy (${pending.length})`}</button></div>`);
  }
  return out.join('');
}

// Udziały planu: instrumenty z wpłatami, a te z 0% – jako liczba „bez wpłat”.
const planItemsText = (p) => {
  const zero = p.items.filter((i) => !(i.pct > 0)).length;
  return `${p.items.filter((i) => i.pct > 0).map((i) => `${planItemLabel(i)} ${pctNum(i.pct)}%`).join(' · ')}${zero ? ` · ${zero} ${plural(zero, 'instrument', 'instrumenty', 'instrumentów')} bez wpłat (0%)` : ''}`;
};
// Skąd były pieniądze na wpłatę do planu.
const planSourceText = (a, e) => (e.fromId === a.id ? 'z wolnej gotówki' : !e.fromId || e.fromId === PLAN_EXTERNAL ? 'spoza aplikacji' : `przelew z konta ${accName(e.fromId)}`);
// Historia wpłat planu (od najnowszej): zmiana źródła na wolną gotówkę i usunięcie wpłaty wpisanej przez pomyłkę.
function planLogList(a, p) {
  const log = [...(p.log ?? [])].reverse();
  if (!log.length) return '';
  const det = `planlog-${p.id}`;
  const key = (e) => esc(`${a.id}|${p.id}|${e.id}`);
  const rows = log.map((e) => `<li><span>${esc(shortDate(e.date, true))} · <b>${esc(money(e.amount, a.currency))}</b> · ${esc(planSourceText(a, e))}</span><span class="plan-log-act">${e.fromId && e.fromId !== a.id && e.fromId !== PLAN_EXTERNAL ? `<button class="link small" data-plan-cash="${key(e)}">kup z wolnej gotówki</button> · ` : ''}<button class="link small danger-text" data-plan-del="${key(e)}">usuń</button></span></li>`).join('');
  return `<details class="acc-det plan-log" data-det="${esc(det)}" ${ui.detOpen.has(det) ? 'open' : ''}><summary>Historia wpłat (${log.length})</summary><ul>${rows}</ul><p class="small muted">„Kup z wolnej gotówki” usuwa przelew zapisany przez wpłatę – zakup zmniejsza wtedy wolną gotówkę na koncie. Przydaje się, gdy przelew na to konto był już zapisany osobno.</p></details>`;
}

// Plany inwestycyjne konta: udziały, wpłata cykliczna, przyciski wpłaty i edycji.
const planItemLabel = (i) => (String(i.asset).startsWith(FUND_PREFIX) ? `${i.name || 'fundusz'} (${fundCategoryOf(i.asset)})` : String(i.asset).startsWith(CRYPTO_PREFIX) ? i.name || cryptoIdOf(i.asset) : i.asset);
function plansInfo(a) {
  const cur = a.currency || 'PLN';
  // Wolna gotówka na koncie z planem (np. składka do PPE zapisana jako przychód): zakup jednostek za nią według planu.
  const plan = (a.plans ?? []).find((p) => p.items?.some((i) => i.pct > 0));
  const cash = plan ? freeCash(a) : 0;
  const cashLine = plan && cash >= 20 ? `<div class="plan-cash small">Wolna gotówka na koncie: <b>${esc(money(cash, cur))}</b> · <button class="link small" data-plan-cashbuy="${esc(`${a.id}|${plan.id}`)}">Kup za nią jednostki według planu</button></div>` : '';
  return cashLine + (a.plans ?? [])
    .map((p) => {
      const r = p.recurring;
      const rec = r ? ` · co miesiąc ${money(r.amount, cur)} (${r.day}. dnia, najbliższa ${shortDate(r.nextDate)})${r.auto ? '' : ' – z potwierdzeniem'}` : '';
      const total = (p.log ?? []).reduce((s, e) => s + (e.amount || 0), 0);
      return `<div class="plan-line"><div class="small"><b>📋 ${esc(p.name)}</b>: ${esc(planItemsText(p))}${esc(rec)}${total ? `<br><span class="muted">Wpłacono w planie: ${esc(money(total, cur))} (${(p.log ?? []).length} ${plural((p.log ?? []).length, 'wpłata', 'wpłaty', 'wpłat')})</span>` : ''}</div>${planLogList(a, p)}<div class="acc-actions"><button class="btn small primary" data-plan-pay="${esc(`${a.id}|${p.id}`)}">Wpłać do planu</button><button class="btn small ghost" data-plan-edit="${esc(`${a.id}|${p.id}`)}">Edytuj plan</button></div></div>`;
    })
    .join('');
}

function accountItem(a, b) {
  const card = isCard(a);
  const loan = isLoan(a);
  const gemVal = Boolean(a.gemAccount && a.gemValuation);
  const inv = !loan && (a.type === 'inwestycje' || a.lots?.length);
  const cur = a.currency || 'PLN';
  const st = card ? cardStatus(a, b) : null;
  const due = card ? cardDue(a, b, today()) : null;
  const w = accountWorth(fin, a, MARKET, valuationDate(), b);
  const sub = [ACCOUNT_TYPES[a.type] ?? 'Konto', a.gemAccount ? `portfel GEM: ${GEM_ACCOUNTS[a.gemAccount] ?? a.gemAccount}` : '', cur !== 'PLN' ? cur : '', a.excludeFromTotal ? 'poza majątkiem' : ''].filter(Boolean).join(' · ');
  // Konto inwestycyjne w obcej walucie: wartość w walucie konta (jak u brokera), a pod nią w złotych.
  const curRate = cur !== 'PLN' ? rateOn(MARKET, cur, valuationDate()) : 1;
  const invForeign = inv && !gemVal && cur !== 'PLN' && w && curRate;
  const main = invForeign ? money(w.total / curRate, cur) : inv || gemVal ? (w ? zl(w.total) : money(b, cur)) : money(b, cur);
  const conv = invForeign ? `<span class="acc-sub">≈ ${esc(zl(w.total))}</span>` : !inv && !gemVal && cur !== 'PLN' && w ? `<span class="acc-sub">≈ ${esc(zl(w.cashPLN))}</span>` : inv && !w ? '<span class="acc-sub">brak kursu</span>' : '';
  const cardInfo = card
    ? `${st.limit ? `<div class="meter" title="Wykorzystany limit"><span style="width:${(st.usedShare * 100).toFixed(1)}%;background:${st.usedShare > 0.8 ? 'var(--neg)' : 'var(--accent)'}"></span></div>` : ''}<div class="small muted">${st.debt > 0.004 ? `Do spłaty <b class="neg">${esc(zl(st.debt))}</b>` : 'Karta spłacona ✓'}${st.limit ? ` · limit ${esc(zl0(st.limit))} · dostępne ${esc(zl(st.available))}` : ''}${due ? ` · termin ${esc(shortDate(due.due))}` : ''}</div>${cardCostLine(a, st.debt)}`
    : '';
  const cards = a.cards?.length ? `<div class="small muted">Apple Pay: ${esc(a.cards.join(', '))}</div>` : '';
  const lent = isLent(a);
  const details = `${lent ? lentInfo(a, b) : ''}${inv && !gemVal ? investmentLines(a, b) : ''}${inv && !gemVal ? plansInfo(a) : ''}${a.gemAccount ? gemInfo(a) : ''}${loan ? loanInfo(a, b) : ''}${cardInfo}${cards}`;
  const buttons = [
    inv && !gemVal ? `<button class="btn small" data-plan-new="${esc(a.id)}">+ Plan inwestycyjny</button>` : '',
    card && st.debt > 0.004 ? `<button class="btn small primary" data-repay="${esc(a.id)}">Spłać kartę</button>` : '',
    loan ? `<button class="btn small primary" data-loan="${esc(a.id)}">Szczegóły kredytu</button>` : '',
    lent && b > 0.004 ? `<button class="btn small primary" data-lend-back="${esc(a.id)}">Zwrot</button>` : '',
    lent ? `<button class="btn small" data-lend-more="${esc(a.id)}">Pożycz więcej</button>` : '',
    a.gemAccount ? `<button class="btn small primary" data-gem-pay="${esc(a.id)}">Wpłać na ${esc(a.gemAccount === 'ZWYKLE' ? 'konto' : a.gemAccount)}</button>` : '',
    gemVal ? `<a class="btn small" href="index.html#portfel/kupno/${esc(a.gemAccount)}">+ Zakup ETF-u</a><a class="btn small" href="index.html#portfel/zgraj/${esc(a.gemAccount)}">Zgraj z XTB</a>` : '',
    inv && !gemVal ? `<button class="btn small ${a.gemAccount ? '' : 'primary'}" data-lots="${esc(a.id)}">Aktywa</button>` : '',
    inv && !gemVal && brokerAssets(a, today()).size ? `<button class="btn small" data-broker="${esc(a.id)}">Zgraj z XTB</button>` : '',
    `<button class="btn small" data-history="${esc(a.id)}">Historia</button>`,
    `<button class="btn small ghost" data-edit-acc="${esc(a.id)}">Edytuj</button>`,
  ].join('');
  const negative = (inv || gemVal ? w?.total ?? b : b) < -0.004;
  return `<li class="acc-item"><div class="acc-line"><span class="acc-ico" style="${colorVar(a.color)}">${esc(accIcon(a))}</span><span class="acc-main"><b>${esc(a.name)}</b><small>${esc(sub)}</small></span><span class="acc-bal ${signCls(negative ? 'neg' : '')}">${esc(main)}${conv}</span></div>
  <div class="acc-more">${details}<div class="acc-actions">${buttons}</div></div></li>`;
}

// Pożyczka udzielona: ile zostało do zwrotu, ile już oddano i termin zwrotu.
function lentInfo(a, b) {
  const cur = a.currency || 'PLN';
  const back = liveTx(fin).filter((t) => t.type === 'przelew' && t.accountId === a.id).reduce((s, t) => s + (t.accountAmount ?? t.amount), 0);
  const days = a.dueDate ? daysBetween(today(), a.dueDate) : null;
  const owed = b > 0.004;
  const when = a.dueDate && owed ? ` · termin zwrotu ${shortDate(a.dueDate, true)}${days < 0 ? ` – ${-days} ${plural(-days, 'dzień', 'dni', 'dni')} po terminie` : days === 0 ? ' – dziś' : ''}` : '';
  return `<div class="small ${owed && days !== null && days < 0 ? 'warn' : 'muted'}">${owed ? `Do zwrotu <b>${esc(money(b, cur))}</b>` : 'Pożyczka oddana ✓ – konto możesz ukryć (Edytuj → Ukryj)'}${back > 0.004 ? ` · oddano dotąd ${esc(money(back, cur))}` : ''}${esc(when)}</div>`;
}

// Konta pogrupowane według rodzaju, z sumą każdej grupy (w złotych, bez kont wyłączonych z majątku).
const ACCOUNT_GROUPS = [
  ['pieniadze', 'Konta i gotówka', (a) => !isLoan(a) && !isCard(a) && !isLent(a) && !isInvAccount(a) && !a.gemAccount],
  ['pozyczki', 'Pożyczone innym', (a) => isLent(a)],
  ['inwestycje', 'Inwestycje', (a) => !isLoan(a) && !isCard(a) && (isInvAccount(a) || Boolean(a.gemAccount))],
  ['karty', 'Karty kredytowe', (a) => isCard(a)],
  ['kredyty', 'Kredyty i pożyczki', (a) => isLoan(a)],
];
function accountGroups(list, bal) {
  return ACCOUNT_GROUPS.map(([key, label, test]) => {
    const accounts = list.filter(test);
    if (!accounts.length) return '';
    let sum = 0;
    for (const a of accounts) if (!a.excludeFromTotal) sum += accountWorth(fin, a, MARKET, valuationDate(), bal[a.id])?.total ?? 0;
    return `<div class="acc-group"><div class="acc-group-h"><span>${esc(label)}</span><b class="${signCls(sum < -0.004 ? 'neg' : '')}">${esc(zl(sum))}</b></div><ul class="acc-list">${accounts.map((a) => accountItem(a, bal[a.id])).join('')}</ul></div>`;
  }).join('');
}

function viewAccounts() {
  const bal = balances(fin);
  const active = activeAccounts();
  const hidden = fin.accounts.filter((a) => a.archived);
  return `${heroBalance()}
  <section class="card"><div class="card-head"><h2>Konta</h2><button class="btn small primary" data-act="add-acc">+ Dodaj konto</button></div>
  ${active.length ? accountGroups(active, bal) : '<p class="muted">Nie masz jeszcze kont. Dodaj konto w banku, kartę kredytową, konto inwestycyjne albo gotówkę.</p>'}
  ${active.length > 1 ? '<div class="row-btns"><button class="btn" data-act="transfer">⇄ Przelew między kontami</button></div>' : ''}</section>
  ${cardPrompt()}
  ${hidden.length ? `<details class="card" data-det="ukryte" ${ui.detOpen.has('ukryte') ? 'open' : ''}><summary>Ukryte konta (${hidden.length})</summary><ul class="acc-list">${hidden.map((a) => accountItem(a, bal[a.id])).join('')}</ul></details>` : ''}
  <p class="small muted">${esc(marketNote())} Karta kredytowa ma saldo ujemne: to Twoje zadłużenie. Wydatek kartą je powiększa, a „Spłać kartę” przelewa pieniądze z wybranego konta (spłata nie jest wydatkiem). Konto inwestycyjne: wartość to wolna gotówka plus aktywa wyceniane po bieżących cenach. Wykres majątku i prognozę znajdziesz w zakładce Majątek.</p>`;
}

// ---------- Majątek: historia, skąd przyrost, struktura i prognoza ----------
// Wykresy są rysowane jako SVG. Każdy ma legendę (gdy serii jest więcej niż jedna), dymek po dotknięciu albo najechaniu
// (wartości z danego miesiąca) i tabelę z tymi samymi danymi. Kolory serii: zmienne --s-cash, --s-inv, --s-debt.
// Wszystkie kwoty są pełne (bez skrótów „tys.” i „mln”). Opis osi: pełna liczba bez „zł”, np. 1 500 000.
const tickText = (t) => minus(NF0.format(Math.round(t) || 0));
// Przybliżona szerokość opisu osi (cyfry ok. 6,4 jednostki, odstęp między tysiącami 3), żeby lewy margines mieścił pełne kwoty.
const tickWidth = (s) => [...s].reduce((w, ch) => w + (/\s/.test(ch) ? 3 : 6.4), 0);
const monthShort = (month, withYear = true) => `${MONTHS_SHORT[Number(month.slice(5, 7)) - 1]}${withYear ? ` ${month.slice(2, 4)}` : ''}`;

function niceTicks(lo, hi, count = 4) {
  if (!(hi > lo)) hi = lo + 1;
  const raw = (hi - lo) / count;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * pow).find((s) => s >= raw - 1e-9);
  const ticks = [];
  for (let k = Math.floor(lo / step + 1e-9); k * step <= hi + step - 1e-9; k++) ticks.push(Math.round(k * step * 100) / 100);
  return ticks;
}

// Pole wykresu: oś Y z okrągłymi wartościami, linie siatki i funkcja przeliczająca wartość na współrzędną.
function plotArea(lo, hi, { W = 360, H = 210, left, right = 12, top = 14, bottom = 24 } = {}) {
  const ticks = niceTicks(lo, hi);
  // Zakryte kwoty: oś bez liczb i stały margines, bo jego szerokość zależy od rzędu wielkości.
  const labels = ticks.map((t) => (covered() ? '' : tickText(t)));
  left ??= covered() ? 20 : Math.max(36, Math.ceil(Math.max(...labels.map(tickWidth))) + 10);
  const y0 = ticks[0];
  const y1 = ticks[ticks.length - 1];
  const y = (v) => top + (H - top - bottom) * (1 - (v - y0) / (y1 - y0));
  const grid = ticks.map((t, i) => `<line x1="${left}" x2="${W - right}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}" class="${t === 0 ? 'cx-zero' : 'cx-grid'}"/><text x="${left - 6}" y="${(y(t) + 3.5).toFixed(1)}" text-anchor="end" class="cx-tick">${esc(labels[i])}</text>`).join('');
  return { W, H, left, right, top, bottom, y, grid, x0: left, x1: W - right, base: y(Math.min(y1, Math.max(y0, 0))), floor: H - bottom };
}
const xLabel = (x, text, H) => `<text x="${x.toFixed(1)}" y="${H - 7}" text-anchor="middle" class="cx-tick">${esc(text)}</text>`;
const cross = (P) => `<line class="cx-cross" x1="0" x2="0" y1="${P.top}" y2="${P.floor}" visibility="hidden"/>`;
// Słupek z zaokrąglonym końcem od strony danych (góra dla wartości dodatnich, dół dla ujemnych), prosty przy osi.
function column(x, yTop, w, h, cls, up = true) {
  if (!(h > 0.4)) return '';
  const r = Math.min(4, w / 2, h);
  const d = up
    ? `M${x},${yTop + h}V${yTop + r}Q${x},${yTop} ${x + r},${yTop}H${x + w - r}Q${x + w},${yTop} ${x + w},${yTop + r}V${yTop + h}Z`
    : `M${x},${yTop}V${yTop + h - r}Q${x},${yTop + h} ${x + r},${yTop + h}H${x + w - r}Q${x + w},${yTop + h} ${x + w},${yTop + h - r}V${yTop}Z`;
  return `<path d="${d.replace(/(\d+\.\d{2})\d+/g, '$1')}" class="${cls}"/>`;
}
// Wykres z dymkiem: tips = [[x, tytuł, [[etykieta, wartość, klucz koloru], …]], …].
const chartBox = (svg, tips, W) => `<div class="cx" data-w="${W}" data-tips="${esc(JSON.stringify(tips))}">${svg}<div class="cx-tip" role="status" hidden></div></div>`;
const legendRow = (items) => `<div class="cx-legend">${items.map(([cls, label, line]) => `<span><i class="${line ? 'cx-key-line' : 'cx-key'} ${cls}"></i>${esc(label)}</span>`).join('')}</div>`;
const pickLabels = (n, max = 6) => {
  const step = Math.max(1, Math.ceil(n / max));
  return (i) => (n - 1 - i) % step === 0;
};

// Majątek netto miesiąc po miesiącu (jedna linia z delikatnym wypełnieniem).
function wealthNetChart(points) {
  const n = points.length;
  const vals = points.map((p) => p.worth);
  const P = plotArea(Math.min(...vals), Math.max(...vals));
  const x = (i) => (n === 1 ? (P.x0 + P.x1) / 2 : P.x0 + ((P.x1 - P.x0) * i) / (n - 1));
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${P.y(p.worth).toFixed(1)}`).join('');
  const show = pickLabels(n);
  const labels = points.map((p, i) => (show(i) ? xLabel(x(i), monthShort(p.month), P.H) : '')).join('');
  const last = points[n - 1];
  const svg = `<svg viewBox="0 0 ${P.W} ${P.H}" role="img" aria-label="Majątek netto miesiąc po miesiącu">${P.grid}${labels}<path d="${line}L${x(n - 1).toFixed(1)},${P.base.toFixed(1)}L${x(0).toFixed(1)},${P.base.toFixed(1)}Z" class="cx-area s-net"/><path d="${line}" class="cx-line s-net"/><circle cx="${x(n - 1).toFixed(1)}" cy="${P.y(last.worth).toFixed(1)}" r="4" class="cx-dot s-net"/>${cross(P)}</svg>`;
  const tips = points.map((p, i) => [Math.round(x(i) * 10) / 10, cap(monthLabel(p.month)), [['Majątek netto', zl0(p.worth), 'net']]]);
  return chartBox(svg, tips, P.W);
}

// Aktywa (gotówka i inwestycje) nad osią, długi pod osią, a na tym linia majątku netto.
function wealthStackChart(points) {
  const n = points.length;
  const P = plotArea(-Math.max(0, ...points.map((p) => p.debt)), Math.max(1, ...points.map((p) => p.cash + p.investments)));
  const slot = (P.x1 - P.x0) / n;
  const bw = Math.max(2, Math.min(24, slot - 2));
  const cx = (i) => P.x0 + slot * (i + 0.5);
  const zero = P.y(0);
  const show = pickLabels(n);
  const parts = [P.grid];
  points.forEach((p, i) => {
    const left = cx(i) - bw / 2;
    const cashTop = P.y(p.cash);
    const invTop = P.y(p.cash + p.investments);
    const gap = p.cash > 0 && p.investments > 0 && cashTop - invTop > 4 ? 2 : 0;
    // Gotówka przy osi, inwestycje nad nią (z przerwą 2 px), długi pod osią.
    parts.push(p.investments > 0 ? column(left, invTop, bw, cashTop - invTop - gap, 's-inv') : '');
    parts.push(p.investments > 0 ? `<rect x="${left.toFixed(2)}" y="${cashTop.toFixed(2)}" width="${bw.toFixed(2)}" height="${Math.max(0, zero - cashTop - 1).toFixed(2)}" class="s-cash"/>` : column(left, cashTop, bw, zero - cashTop - 1, 's-cash'));
    parts.push(column(left, zero + 1, bw, P.y(-p.debt) - zero - 1, 's-debt', false));
    if (show(i)) parts.push(xLabel(cx(i), monthShort(p.month), P.H));
  });
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${cx(i).toFixed(1)},${P.y(p.worth).toFixed(1)}`).join('');
  parts.push(`<path d="${line}" class="cx-line s-ink"/><circle cx="${cx(n - 1).toFixed(1)}" cy="${P.y(points[n - 1].worth).toFixed(1)}" r="4" class="cx-dot s-ink"/>${cross(P)}`);
  const svg = `<svg viewBox="0 0 ${P.W} ${P.H}" role="img" aria-label="Gotówka, inwestycje i długi miesiąc po miesiącu oraz majątek netto">${parts.join('')}</svg>`;
  const tips = points.map((p, i) => [Math.round(cx(i) * 10) / 10, cap(monthLabel(p.month)), [['Inwestycje', zl0(p.investments), 'inv'], ['Gotówka', zl0(p.cash), 'cash'], ['Długi', p.debt > 0.5 ? debtText(p.debt, zl0) : zl0(0), 'debt'], ['Majątek netto', zl0(p.worth), 'ink']]]);
  return `${chartBox(svg, tips, P.W)}${legendRow([['s-inv', 'Inwestycje'], ['s-cash', 'Gotówka'], ['s-debt', 'Długi'], ['s-ink', 'Majątek netto', true]])}`;
}

// Ile zostało z dochodów w każdym miesiącu (słupki) i średnia (linia).
function savedChart(stats) {
  const list = stats.months;
  const n = list.length;
  const P = plotArea(Math.min(0, ...list.map((m) => m.saved)), Math.max(1, ...list.map((m) => m.saved)), { H: 170 });
  const slot = (P.x1 - P.x0) / n;
  const bw = Math.max(3, Math.min(24, slot - 4));
  const cx = (i) => P.x0 + slot * (i + 0.5);
  const zero = P.y(0);
  const show = pickLabels(n, 7);
  const parts = [P.grid];
  list.forEach((m, i) => {
    const yv = P.y(m.saved);
    parts.push(m.saved >= 0 ? column(cx(i) - bw / 2, yv, bw, zero - yv, 's-cash') : column(cx(i) - bw / 2, zero, bw, yv - zero, 's-debt', false));
    if (show(i)) parts.push(xLabel(cx(i), monthShort(m.month, m.month.endsWith('-01') || i === 0), P.H));
  });
  const ya = P.y(stats.avgSaved);
  parts.push(`<line x1="${P.x0}" x2="${P.x1}" y1="${ya.toFixed(1)}" y2="${ya.toFixed(1)}" class="cx-avg"/><text x="${P.x1}" y="${(ya - 5).toFixed(1)}" text-anchor="end" class="cx-note">średnio ${esc(zl0(stats.avgSaved))}</text>${cross(P)}`);
  const svg = `<svg viewBox="0 0 ${P.W} ${P.H}" role="img" aria-label="Kwota odłożona w każdym miesiącu">${parts.join('')}</svg>`;
  const tips = list.map((m, i) => [Math.round(cx(i) * 10) / 10, cap(monthLabel(m.month)), [['Odłożone', signed(m.saved), m.saved >= 0 ? 'cash' : 'debt'], ['Przychody', zl0(m.income), ''], ['Wydatki', zl0(m.expense), ''], ...(Math.abs(m.corrections) >= 1 ? [['Korekty sald', signed(m.corrections), '']] : []), ['Stopa oszczędności', m.rate === null ? '–' : pct(m.rate), '']]]);
  return chartBox(svg, tips, P.W);
}

// Prognoza: historia (linia ciągła), wariant bazowy (linia przerywana) i przedział ostrożny–optymistyczny (pasmo).
function forecastChart(hist, fc, months, value) {
  const [yy, mm, dd] = fc.today.split('-').map(Number);
  const frac = 1 - dd / new Date(yy, mm, 0).getDate();
  const h = Math.min(hist.length, Math.max(6, Math.round(months / 3)));
  const past = hist.slice(-h);
  const tOf = (m) => m + frac;
  const base = fc.base.slice(0, months + 1).map((p) => value(p.worth, p.m));
  const low = fc.low.slice(0, months + 1).map((p) => value(p.worth, p.m));
  const high = fc.high.slice(0, months + 1).map((p) => value(p.worth, p.m));
  const P = plotArea(Math.min(...past.map((p) => p.worth), ...low), Math.max(...past.map((p) => p.worth), ...high), { H: 230, right: 14 });
  const tMin = -(past.length - 1);
  const tMax = tOf(months);
  const x = (t) => P.x0 + ((t - tMin) / (tMax - tMin)) * (P.x1 - P.x0);
  const path = (vals) => vals.map((v, m) => `${m ? 'L' : 'M'}${x(tOf(m)).toFixed(1)},${P.y(v).toFixed(1)}`).join('');
  const now = past[past.length - 1].worth;
  const histLine = past.map((p, i) => `${i ? 'L' : 'M'}${x(tMin + i).toFixed(1)},${P.y(p.worth).toFixed(1)}`).join('');
  const band = `M${x(0).toFixed(1)},${P.y(now).toFixed(1)}${high.map((v, m) => `L${x(tOf(m)).toFixed(1)},${P.y(v).toFixed(1)}`).join('')}${[...low].reverse().map((v, k) => `L${x(tOf(months - k)).toFixed(1)},${P.y(v).toFixed(1)}`).join('')}Z`;
  // Oś czasu: przy krótkim horyzoncie miesiące, przy długim – lata.
  const labels = [];
  if (months <= 24) {
    for (let m = 0; m <= months; m += months <= 12 ? 3 : 6) labels.push(xLabel(x(tOf(m)), monthShort(fc.dates[m].slice(0, 7)), P.H));
  } else {
    const every = Math.max(1, Math.ceil(months / 12 / 5));
    for (let m = 0; m <= months; m++) {
      const d = fc.dates[m];
      if (d.slice(5, 7) === '12' && (Number(d.slice(0, 4)) + 1) % every === 0 && m + 6 <= months) labels.push(xLabel(x(tOf(m)), String(Number(d.slice(0, 4)) + 1), P.H));
    }
  }
  const endX = x(tMax);
  const endY = P.y(base[months]);
  const svg = `<svg viewBox="0 0 ${P.W} ${P.H}" role="img" aria-label="Prognoza majątku netto">${P.grid}${labels.join('')}
  <path d="${band}" class="cx-band s-net"/><path d="${histLine}" class="cx-line s-net"/><path d="M${x(0).toFixed(1)},${P.y(now).toFixed(1)}${path(base).replace(/^M/, 'L')}" class="cx-line cx-dash s-net"/>
  <line x1="${x(0).toFixed(1)}" x2="${x(0).toFixed(1)}" y1="${P.top}" y2="${P.floor}" class="cx-now"/><text x="${(x(0) + 4).toFixed(1)}" y="${P.top + 8}" class="cx-note">dziś</text>
  <circle cx="${endX.toFixed(1)}" cy="${endY.toFixed(1)}" r="4" class="cx-dot s-net"/><text x="${(endX - 7).toFixed(1)}" y="${(endY < P.top + 22 ? endY + 16 : endY - 9).toFixed(1)}" text-anchor="end" class="cx-end">≈ ${esc(zl0(base[months]))}</text>${cross(P)}</svg>`;
  const step = Math.max(1, Math.ceil(months / 120));
  const tips = past.slice(0, -1).map((p, i) => [Math.round(x(tMin + i) * 10) / 10, cap(monthLabel(p.month)), [['Majątek netto', zl0(p.worth), 'net']]]);
  tips.push([Math.round(x(0) * 10) / 10, 'Dziś', [['Majątek netto', zl0(now), 'net']]]);
  for (let m = step; m <= months; m += step) tips.push([Math.round(x(tOf(m)) * 10) / 10, cap(monthLabel(fc.dates[m].slice(0, 7))), [['Bazowo', zl0(base[m]), 'net'], ['Ostrożnie', zl0(low[m]), ''], ['Optymistycznie', zl0(high[m]), '']]]);
  return `${chartBox(svg, tips, P.W)}${legendRow([['s-net', 'Dotychczas', true], ['s-net cx-dash-key', 'Prognoza (wariant bazowy)', true], ['s-band', 'Od ostrożnego do optymistycznego']])}`;
}

// ---------- Majątek dzień po dniu: całkowity i zarobiony, inwestycje, dzienna analiza ----------
// Dwa widoki jednego wykresu: „Cały majątek” – majątek całkowity i zarobiony (bez zysków z inwestycji), „Inwestycje” –
// wartość kont inwestycyjnych i wpłacone na nie pieniądze. Odstęp między liniami to zysk z inwestowania. Punkt na każdy dzień
// (przy długiej historii – co tydzień), ostatni to dziś; liczby przeliczają się przy każdej aktualizacji cen.
const DAY_RANGES = [[31, '1 mies.'], [92, '3 mies.'], [366, '1 rok'], [0, 'Wszystko']];
const signed0 = (x) => (covered() ? zl0(x) : `${x < -0.5 ? '−' : '+'}${zl0(Math.abs(x))}`);
const dayShort = (iso) => `${Number(iso.slice(8, 10))} ${MONTHS_SHORT[Number(iso.slice(5, 7)) - 1]}`;
const DAY_MODES = {
  majatek: { top: 'worth', base: 'earned', topLabel: 'Majątek całkowity', baseLabel: 'Majątek zarobiony', tipTop: 'Całkowity', tipBase: 'Zarobiony', aria: 'Majątek całkowity i zarobiony dzień po dniu' },
  inwestycje: { top: 'value', base: 'invested', topLabel: 'Wartość inwestycji', baseLabel: 'Wpłacone pieniądze', tipTop: 'Wartość', tipBase: 'Wpłacono', aria: 'Wartość inwestycji i wpłacone pieniądze dzień po dniu' },
};

// Seria dzienna jest liczona raz na zmianę danych (zapis, nowe ceny, nowy dzień).
let dayCache = { key: '', days: [] };
function dailyCached(t) {
  const key = `${fin.updatedAt}|${t}|${priceStamp}|${gemStamp}`;
  if (dayCache.key !== key) dayCache = { key, days: dailyWealth(fin, MARKET, { today: t }) };
  return dayCache.days;
}

function dayChart(points, m) {
  const k = Math.ceil(points.length / 400);
  const pts = k > 1 ? points.filter((p, i) => (points.length - 1 - i) % k === 0) : points;
  const n = pts.length;
  const long = daysBetween(pts[0].date, pts[n - 1].date) > 150;
  // Oś od najniższej do najwyższej wartości (nie od zera), żeby było widać zmiany z dnia na dzień.
  const vals = pts.flatMap((p) => [p[m.top], p[m.base]]);
  const P = plotArea(Math.min(...vals), Math.max(...vals), { H: 220 });
  const x = (i) => (n === 1 ? (P.x0 + P.x1) / 2 : P.x0 + ((P.x1 - P.x0) * i) / (n - 1));
  const path = (key) => pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${P.y(p[key]).toFixed(1)}`).join('');
  const top = path(m.top);
  const show = pickLabels(n, 5);
  const labels = pts.map((p, i) => (show(i) ? xLabel(x(i), long ? monthShort(p.date.slice(0, 7)) : dayShort(p.date), P.H) : '')).join('');
  const last = pts[n - 1];
  const xe = x(n - 1).toFixed(1);
  const floor = P.floor.toFixed(1);
  const svg = `<svg viewBox="0 0 ${P.W} ${P.H}" role="img" aria-label="${esc(m.aria)}">${P.grid}${labels}<path d="${top}L${xe},${floor}L${x(0).toFixed(1)},${floor}Z" class="cx-area s-inv"/><path d="${path(m.base)}" class="cx-line s-paid"/><path d="${top}" class="cx-line s-inv"/><circle cx="${xe}" cy="${P.y(last[m.base]).toFixed(1)}" r="4" class="cx-dot s-paid"/><circle cx="${xe}" cy="${P.y(last[m.top]).toFixed(1)}" r="4" class="cx-dot s-inv"/>${cross(P)}</svg>`;
  const tips = pts.map((p, i) => [Math.round(x(i) * 10) / 10, i === n - 1 ? 'Dziś' : shortDate(p.date, true), [[m.tipTop, zl0(p[m.top]), 'inv'], [m.tipBase, zl0(p[m.base]), 'paid'], ['Zysk z inwestycji', signed0(p[m.top] - p[m.base]), '']]]);
  return chartBox(svg, tips, P.W);
}

// Dzienna analiza: o ile zmienił się majątek dziś, w tym miesiącu i w tym roku – i ile z tego dały inwestycje.
function dayAnalysis(days) {
  const last = days[days.length - 1];
  const first = days[0];
  const at = (date) => (date < first.date ? first : days[daysBetween(first.date, date)] ?? first);
  const t = last.date;
  const mBase = isoDays(`${t.slice(0, 7)}-01`, -1);
  const yBase = `${Number(t.slice(0, 4)) - 1}-12-31`;
  const cols = [
    ['Dziś', days.length > 1 ? days[days.length - 2] : first],
    ['Ten miesiąc', at(mBase)],
    ['Ten rok', at(yBase)],
  ];
  const rows = [
    ['Majątek', 'worth'],
    ['z inwestycji', 'gain'],
    ['zarobione', 'earned'],
  ];
  const cell = (b, k) => {
    const v = last[k] - b[k];
    return `<td class="num ${k === 'worth' ? '' : signCls(gainClass(v))}">${k === 'worth' ? '<b>' : ''}${esc(signed0(v))}${k === 'worth' ? '</b>' : ''}</td>`;
  };
  const fromStart = [mBase < first.date && '„Ten miesiąc”', yBase < first.date && '„Ten rok”'].filter(Boolean);
  const since = fromStart.length ? `<p class="small muted">${fromStart.join(' i ')} – od ${esc(shortDate(first.date, true))}, czyli od początku dziennika.</p>` : '';
  return `<div class="tbl-wrap"><table class="fc-table day-table"><thead><tr><th>Zmiana</th>${cols.map(([l]) => `<th class="num">${l}</th>`).join('')}</tr></thead><tbody>${rows.map(([l, k]) => `<tr><td>${l}</td>${cols.map(([, b]) => cell(b, k)).join('')}</tr>`).join('')}</tbody></table></div>${since}`;
}

function dayCard(days, fc, approxUntil) {
  if (days.length < 2) return '';
  const hasInv = days.some((d) => d.value > 0.5 || d.invested > 0.5);
  const mode = ui.dayMode === 'inwestycje' && hasInv ? 'inwestycje' : 'majatek';
  const m = DAY_MODES[mode];
  // W widoku inwestycji wykres zaczyna się dzień przed pierwszą wpłatą albo zakupem.
  const k = mode === 'inwestycje' ? days.findIndex((d) => d.value > 0.5 || d.invested > 0.5) : 0;
  const series = days.slice(Math.max(0, k - 1));
  const ranges = DAY_RANGES.filter(([r]) => !r || series.length > r + 1);
  const sel = ranges.some(([r]) => r === ui.dayRange) ? ui.dayRange : 0;
  const points = sel ? series.slice(-(sel + 1)) : series;
  const last = days[days.length - 1];
  const gain = last[m.top] - last[m.base];
  const pct = mode === 'majatek' ? (last.worth > 0.5 ? gain / last.worth : null) : dayGainPct(last);
  const gainLine = mode === 'majatek' ? `${signed(gain)}${pct === null ? '' : ` (${pct1(pct)} majątku)`}` : gainText(gain, pct);
  const legend = `<ul class="inv-legend"><li><i class="cx-key-line s-inv"></i><span>${m.topLabel}</span><b>${esc(zl(last[m.top]))}</b></li><li><i class="cx-key-line s-paid"></i><span>${m.baseLabel}</span><b>${esc(zl(last[m.base]))}</b></li><li><i class="cx-key-none"></i><span>Zysk z inwestycji</span><b class="${gainTone(gain, pct)}">${esc(gainLine)}</b></li></ul>`;
  // Prognoza z karty „Prognoza” (wariant bazowy): koniec roku i za rok, z tego przyszłe zyski z inwestycji.
  const real = (fin.forecast ?? {}).real !== false;
  const val = (v, mm) => (real ? v / (1 + fc.params.inflationPct / 100) ** (mm / 12) : v);
  const mEnd = monthDiff(last.date.slice(0, 7), `${last.date.slice(0, 4)}-12`);
  const fcText = fc.defaults.basis === 'brak' && !Number.isFinite(Number(fin.forecast?.saved)) ? '' : `<p class="small"><b>Prognoza</b> (wariant bazowy${real ? ', w dzisiejszych pieniądzach' : ''}): ${mEnd > 0 ? `na koniec roku ok. <b>${esc(zl0(val(fc.base[mEnd].worth, mEnd)))}</b>, ` : ''}za rok ok. <b>${esc(zl0(val(fc.base[12].worth, 12)))}</b> – z tego ok. ${esc(zl0(val(fc.base[12].gain, 12)))} to przyszłe zyski z inwestycji. Założenia i dłuższy horyzont – w karcie „Prognoza”.</p>`;
  const approx = mode === 'inwestycje' && approxUntil && approxUntil > points[0].date ? ` Do ${esc(shortDate(approxUntil, true))} brakuje notowań części pozycji – do tego dnia ich wartość jest liczona po cenie zakupu.` : '';
  const explain = mode === 'majatek'
    ? '„Majątek zarobiony” to majątek bez zysków z inwestycji – to, co pochodzi z pracy, oszczędności i wpłat. Odstęp między liniami pokazuje, ile dało inwestowanie.'
    : `„Wartość inwestycji” to wszystko, co jest na kontach inwestycyjnych: pozycje (akcje, ETF-y, fundusze, obligacje, złoto, kryptowaluty i portfel GEM) i wolne środki, które czekają na zakupy. „Wpłacone pieniądze” to ta wartość bez zysku: wpłaty minus wypłaty, razem z korektami salda. Odstęp między liniami to zysk.${fin.accounts.some((a) => !a.archived && !a.excludeFromTotal && a.lots?.some((l) => l.asset === 'manual')) ? ' Aktywów z wyceną ręczną (np. mieszkania) na tym wykresie nie ma.' : ''}`;
  return `<section class="card"><div class="card-head"><h2>Majątek dzień po dniu</h2>${ranges.length > 1 ? `<div class="seg small">${ranges.map(([r, l]) => `<button data-day-range="${r}" class="${sel === r ? 'on' : ''}">${l}</button>`).join('')}</div>` : ''}</div>
  ${hasInv ? `<div class="seg small mode-seg"><button data-day-mode="majatek" class="${mode === 'majatek' ? 'on' : ''}">Cały majątek</button><button data-day-mode="inwestycje" class="${mode === 'inwestycje' ? 'on' : ''}">Inwestycje</button></div>` : ''}
  ${legend}
  ${dayChart(points, m)}
  ${dayAnalysis(days)}
  ${fcText}
  <p class="small muted">${explain}${approx} Zysk z inwestycji to wartość pozycji minus ich koszt zakupu (z odsetkami i zyskiem ze sprzedanych pozycji). Wykres i tabela liczą się z Twoich operacji i cen z każdego dnia – przeliczają się po każdej zmianie kursów. Dotknij wykresu, aby zobaczyć wartości z danego dnia.</p></section>`;
}

// ---------- Cele finansowe: ile odkładać, gdzie trzymać pieniądze i ile dalej inwestować ----------
// Sugestie z goalPlan (finance-core): podział średniej miesięcznej nadwyżki (poduszka, cele, inwestycje) i plan
// dla każdego celu z uzasadnieniem. Tylko podpowiedzi – nic nie zmienia się samo.
const monthsText = (n) => {
  const y = Math.floor(n / 12);
  const m = n % 12;
  return [y ? `${y} ${plural(y, 'rok', 'lata', 'lat')}` : '', m ? `${m} mies.` : ''].filter(Boolean).join(' i ') || 'mniej niż miesiąc';
};
const monthGen = (month) => `${MONTHS_GEN[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;

function goalSplit(plan) {
  if (!(plan.surplus > 0.5)) return `<div class="banner warn small">Z Twoich ostatnich miesięcy nic nie zostaje z dochodów (wydatki są równe przychodom albo wyższe). Żeby odkładać na cele, potrzebna jest nadwyżka – zacznij od przejrzenia największych kategorii wydatków w Przeglądzie.</div>`;
  const goals = Math.min(plan.goalsNeed, Math.max(0, plan.surplus - plan.emergency.monthly));
  const parts = [
    ['s-cash', 'Na cele', goals, ''],
    ['s-cushion', 'Na poduszkę finansową', plan.emergency.monthly, plan.emergency.monthly > 0.5 ? `do 3 miesięcy wydatków (${zl0(plan.emergency.min)})${covered() ? '' : `, teraz masz ${NF1.format(plan.emergency.months ?? 0)} mies.`}` : ''],
    ['s-inv', 'Na inwestycje', plan.investAfter, plan.investingNow > 0.5 ? `teraz średnio ${zl0(plan.investingNow)} miesięcznie` : ''],
  ].filter(([, , v], i) => i !== 1 || v > 0.5);
  const basis = plan.basis === 'stale' ? 'ze stałych pozycji (za mało historii)' : plan.n ? `średnio z ${plan.n} ${plural(plan.n, 'pełnego miesiąca', 'pełnych miesięcy', 'pełnych miesięcy')}` : 'z Twoich założeń';
  const bar = parts.filter(([, , v]) => v > 0.5).map(([cls, , v]) => `<span class="${cls}" style="width:${((v / plan.surplus) * 100).toFixed(1)}%"></span>`).join('');
  return `<p class="small">Co miesiąc zostaje Ci <b>${esc(zl0(plan.surplus))}</b> (${esc(basis)}). Proponowany podział:</p>
  <div class="goal-split" role="img" aria-label="Podział miesięcznej nadwyżki">${bar}</div>
  <ul class="inv-legend">${parts.map(([cls, label, v, note]) => `<li><i class="cx-key-line ${cls}"></i><span>${esc(label)}${note ? `<br><small class="muted">${esc(note)}</small>` : ''}</span><b>${esc(zl0(v))}</b></li>`).join('')}</ul>
  ${plan.shortfall > 0.5 ? `<p class="small warn">Na wszystko nie starcza: brakuje ok. <b>${esc(zl0(plan.shortfall))}</b> miesięcznie – propozycje są przy celach poniżej.</p>` : plan.investingNow > plan.investAfter + 50 ? `<p class="small">Do czasu zakupów inwestuj mniej niż teraz: ok. ${esc(zl0(plan.investAfter))} zamiast ${esc(zl0(plan.investingNow))} miesięcznie – resztę odkładaj na cele.</p>` : plan.investAfter > 0.5 ? `<p class="small">Po odłożeniu na cele możesz dalej inwestować ok. <b>${esc(zl0(plan.investAfter))}</b> miesięcznie – długoterminowo, bez ruszania pieniędzy na cele.</p>` : ''}`;
}

function goalItem(x, plan) {
  const g = x.goal;
  const cur = today().slice(0, 7);
  const left = Math.max(0, x.target - x.saved);
  const status = x.done ? '<span class="goal-badge ok">✓ Uzbierane</span>' : x.short > 0.5 ? '<span class="goal-badge warn">Za mało nadwyżki</span>' : '<span class="goal-badge ok">W zasięgu</span>';
  const tip = x.done
    ? 'Masz już całą kwotę – trzymaj ją bezpiecznie do dnia zakupu.'
    : `Odkładaj <b>${esc(zl0(x.need))}</b> miesięcznie${x.short > 0.5 ? `, a z Twojej nadwyżki zostaje na ten cel ok. ${esc(zl0(x.funded))}` : ''}.`;
  const lines = [];
  if (g.inflate !== false && Math.abs(x.target - g.amount) >= 1) lines.push(`Cena w dniu zakupu: ok. <b>${esc(zl0(x.target))}</b> (dziś ${esc(zl0(g.amount))} + wzrost cen o inflację).`);
  if (!x.done) {
    lines.push(`Gdzie trzymać: ${esc(x.vehicle.where)}. Zakładany zysk po podatku: ok. ${esc(pc1(x.vehicle.ratePct))}% rocznie${x.need0 - x.need >= 1 ? ` – dzięki temu wystarczy ${esc(zl0(x.need))} zamiast ${esc(zl0(x.need0))} miesięcznie` : ''}.`);
    if (x.vehicle.eqShare === 0) lines.push('Przy takim terminie nie trzymaj tych pieniędzy w akcjach – spadek tuż przed zakupem trudno byłoby odrobić.');
    if (x.lump > 0.5 && !covered()) lines.push(`Masz ${esc(zl0(plan.excess))} gotówki ponad 6 miesięcy wydatków. Jeśli przeznaczysz od razu ${esc(zl0(x.lump))} na ten cel, wystarczy ${esc(zl0(x.needLump))} miesięcznie.`);
    if (x.short > 0.5) {
      const opts = [];
      if (x.extendTo) opts.push(`przesunąć termin – odkładając ${zl0(x.funded)} miesięcznie, uzbierasz do ${monthGen(shiftMonth(cur, x.extendTo))}`);
      if (plan.investingNow > 0.5) opts.push(`do czasu zakupu wstrzymać albo zmniejszyć dokładanie do inwestycji (teraz średnio ${zl0(plan.investingNow)} miesięcznie)`);
      opts.push(`pokryć brakujące ok. ${zl0(x.short * x.months)} z inwestycji tuż przed zakupem – pamiętaj o podatku 19% od zysku i o tym, że kurs może być wtedy niższy`);
      lines.push(`Na ten cel brakuje ok. ${esc(zl0(x.short))} miesięcznie. Możesz ${esc(opts.join('; '))}.`);
    }
    if (plan.emergency.monthly > 0.5 && plan.goals[0] === x) lines.push(`Najpierw poduszka finansowa: ${covered() ? '' : `masz ${esc(NF1.format(plan.emergency.months ?? 0))} mies. wydatków, `}bezpieczne minimum to 3 miesiące (${esc(zl0(plan.emergency.min))}). Do tego czasu odkładaj na nią ok. ${esc(zl0(plan.emergency.monthly))} miesięcznie.`);
  }
  const det = `goal-${g.id}`;
  return `<div class="goal"><div class="goal-head"><span class="goal-ico" aria-hidden="true">${esc(g.icon || '🎯')}</span><div><b>${esc(g.name)}</b>${status}<small>${esc(zl0(x.target))} · do ${esc(monthGen(g.date.slice(0, 7)))}${x.overdue ? ' (termin minął)' : ` (za ${esc(monthsText(x.months))})`}</small></div><button class="link small" data-goal-edit="${esc(g.id)}">Edytuj</button></div>
  <div class="br-track"><span class="s-cash" style="width:${Math.max(1.5, x.progress * 100).toFixed(1)}%"></span></div>
  <div class="small muted">Masz ${esc(zl0(x.saved))} (${esc(pct(x.progress))})${left > 0.5 ? ` · brakuje ${esc(zl0(left))}` : ''}${g.accountId ? ` · konto ${esc(accName(g.accountId))}` : ''}</div>
  <p class="goal-tip">${tip}</p>
  ${lines.length ? `<details class="acc-det goal-det" data-det="${esc(det)}" ${ui.detOpen.has(det) ? 'open' : ''}><summary>Plan i uzasadnienie</summary><ul class="goal-plan">${lines.map((l) => `<li>${l}</li>`).join('')}</ul></details>` : ''}</div>`;
}

function goalsCard() {
  const head = `<div class="card-head"><h2>Cele finansowe</h2><button class="btn small primary" data-goal-new="1">+ Dodaj cel</button></div>`;
  if (!(fin.goals ?? []).length) return `<section class="card" id="goals-card">${head}<p class="small muted">Dodaj cel – np. samochód, wkład własny albo wakacje. Aplikacja policzy, ile odkładać co miesiąc, gdzie trzymać te pieniądze i ile możesz dalej inwestować – na podstawie Twoich dochodów, wydatków i poduszki finansowej.</p></section>`;
  const plan = goalPlan(fin, MARKET, { today: today(), inflationPct: Number(fin.forecast?.inflationPct) || DEFAULT_INFLATION });
  return `<section class="card" id="goals-card">${head}${goalSplit(plan)}${plan.goals.map((x) => goalItem(x, plan)).join('')}
  <p class="small muted">To sugestie liczone z Twoich średnich z pełnych miesięcy, poduszki finansowej i bieżącej oferty obligacji skarbowych (zysk po podatku 19%). Kolejność: najpierw poduszka do 3 miesięcy wydatków, potem cele od najbliższego, a reszta na inwestycje. To nie porada inwestycyjna – decyzja należy do Ciebie.</p></section>`;
}

// Okno celu: dodawanie, edycja i usuwanie.
const GOAL_DLG = $('#goal-dialog');
const goalForm = $('form', GOAL_DLG);
function openGoal(id) {
  const g = id ? (fin.goals ?? []).find((x) => x.id === id) : null;
  const e = goalForm.elements;
  goalForm.dataset.id = g?.id ?? '';
  $('#gd-title').textContent = g ? 'Edytuj cel' : 'Nowy cel';
  e.name.value = g?.name ?? '';
  const icon = g?.icon ?? '🎯';
  for (const r of goalForm.querySelectorAll('input[name="icon"]')) r.checked = r.value === icon;
  e.amount.value = g ? fmtInput(g.amount) : '';
  e.date.value = g?.date ?? '';
  e.inflate.checked = g ? g.inflate !== false : true;
  fillAccounts(e.accountId, g?.accountId ?? '', (v) => `<option value="">Bez osobnego konta – wpiszę, ile mam</option>${accountOptions(v, { none: false, filter: (x) => !isLoan(x) && !isCard(x) && !isLent(x) })}`);
  e.saved.value = g?.saved ? fmtInput(g.saved) : '';
  $('#gd-saved-wrap').hidden = Boolean(g?.accountId);
  $('#gd-delete').hidden = !g;
  $('#gd-errors').textContent = '';
  dialogOpen(GOAL_DLG);
}
goalForm.addEventListener('change', (ev) => {
  if (ev.target.name === 'accountId') $('#gd-saved-wrap').hidden = Boolean(ev.target.value);
});
goalForm.addEventListener('submit', (ev) => {
  ev.preventDefault();
  const e = goalForm.elements;
  const name = e.name.value.trim();
  const amount = Math.abs(parseAmount(e.amount.value));
  const date = e.date.value;
  const errors = [];
  if (!name) errors.push('Podaj, na co oszczędzasz.');
  if (!(amount > 0)) errors.push('Podaj kwotę celu.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date <= today()) errors.push('Podaj termin zakupu w przyszłości.');
  if (errors.length) {
    $('#gd-errors').textContent = errors.join(' ');
    return;
  }
  const id = goalForm.dataset.id || newId();
  const prev = (fin.goals ?? []).find((x) => x.id === id);
  const accountId = e.accountId.value || undefined;
  const g = { ...(prev ?? { createdAt: Date.now() }), id, name, icon: goalForm.querySelector('input[name="icon"]:checked')?.value ?? '🎯', amount: round2(amount), date, inflate: e.inflate.checked, accountId, saved: accountId ? undefined : round2(Math.abs(parseAmount(e.saved.value)) || 0) };
  closeDialog(GOAL_DLG);
  undoable(prev ? 'Zapisano cel.' : `Dodano cel „${name}”. Plan znajdziesz w zakładce Majątek.`, () => {
    fin.goals = prev ? fin.goals.map((x) => (x.id === id ? g : x)) : [...(fin.goals ?? []), g];
  });
});
$('#gd-delete').addEventListener('click', async () => {
  const id = goalForm.dataset.id;
  const g = (fin.goals ?? []).find((x) => x.id === id);
  if (!g) return;
  closeDialog(GOAL_DLG);
  if (!(await confirmAction({ title: 'Usunąć cel?', body: () => `<p><b>${esc(g.icon || '🎯')} ${esc(g.name)}</b> · ${esc(zl0(g.amount))}</p><p class="small muted">Usuwa się tylko cel – konta i operacje zostają.</p>`, ok: 'Usuń cel' }))) return;
  undoable('Usunięto cel.', () => {
    fin.goals = fin.goals.filter((x) => x.id !== id);
  });
});

// Wiersz z paskiem: nazwa, kwota i pasek proporcjonalny do największej pozycji.
const barRow = (label, value, share, cls, note = '') => `<li class="bar-row"><div class="br-top"><span>${label}</span><b>${esc(value)}</b></div><div class="br-track"><span class="${cls}" style="width:${Math.max(1.5, Math.min(100, share * 100)).toFixed(1)}%"></span></div>${note ? `<small>${note}</small>` : ''}</li>`;
const kpiTile = (label, value, note = '', cls = '') => `<div class="kpi"><span>${esc(label)}</span><b class="${cls}">${esc(value)}</b>${note ? `<small>${note}</small>` : ''}</div>`;
const sinceText = (month) => `od końca ${MONTHS_GEN[Number(month.slice(5, 7)) - 1]}${month.slice(0, 4) === today().slice(0, 4) ? '' : ` ${month.slice(0, 4)}`}`;

function wealthHero(now, all) {
  const prev = all.length > 1 ? all[all.length - 2] : null;
  const year = all.length > 12 ? all[all.length - 13] : null;
  const delta = (p, label) => (p ? `<span class="hero-delta"><b class="${signCls(gainClass(now.worth - p.worth))}">${esc(signed(now.worth - p.worth))}</b> ${esc(label)}</span>` : '');
  return `<section class="card wealth-hero"><span class="muted small">Majątek netto</span><div class="hero-fig ${signCls(now.worth < -0.5 ? 'neg' : '')}">${esc(zl(now.worth))}</div>
  <div class="hero-deltas">${delta(prev, 'w tym miesiącu')}${delta(year, 'przez 12 miesięcy')}</div>
  <div class="kpis">${kpiTile('Gotówka i konta', zl(now.cash - now.lent))}${now.lent > 0.004 ? kpiTile('Pożyczone innym', zl(now.lent)) : ''}${kpiTile('Inwestycje', zl(now.investments))}${kpiTile('Długi', now.debt > 0.004 ? debtText(now.debt) : zl(0), '', signCls(now.debt > 0.004 ? 'neg' : ''))}</div>
  ${now.missing.length ? `<p class="small warn">Bez kursu waluty (poza majątkiem): ${esc(now.missing.join(', '))}.</p>` : ''}</section>`;
}

function wealthHistoryCard(all) {
  if (all.length < 2) return `<section class="card"><h2>Jak zmienia się majątek</h2><p class="muted small">Wykres pokaże się, gdy dziennik obejmie co najmniej dwa miesiące${all.length ? ` (dane od: ${esc(monthLabel(all[0].month))})` : ''}.</p></section>`;
  const points = ui.worthRange ? all.slice(-ui.worthRange) : all;
  const stack = ui.worthMode === 'struktura';
  const rows = [...points].reverse().map((p) => `<tr><td>${esc(cap(monthShort(p.month)))}</td><td class="num">${esc(zl0(p.worth))}</td><td class="num">${esc(zl0(p.cash))}</td><td class="num">${esc(zl0(p.investments))}</td><td class="num">${esc(p.debt > 0.5 ? debtText(p.debt, zl0) : zl0(p.debt))}</td></tr>`).join('');
  return `<section class="card"><div class="card-head"><h2>Jak zmienia się majątek</h2><div class="seg small">${WORTH_RANGES.map(([m, l]) => `<button data-worth-range="${m}" class="${ui.worthRange === m ? 'on' : ''}">${l}</button>`).join('')}</div></div>
  <div class="seg small mode-seg"><button data-worth-mode="netto" class="${stack ? '' : 'on'}">Majątek netto</button><button data-worth-mode="struktura" class="${stack ? 'on' : ''}">Aktywa i długi</button></div>
  ${stack ? wealthStackChart(points) : wealthNetChart(points)}
  <details class="cx-table"><summary>Pokaż liczby w tabeli</summary><div class="tbl-wrap"><table><thead><tr><th>Koniec miesiąca</th><th class="num">Majątek netto</th><th class="num">Gotówka</th><th class="num">Inwestycje</th><th class="num">Długi</th></tr></thead><tbody>${rows}</tbody></table></div></details>
  <p class="small muted">Dotknij wykresu, aby zobaczyć wartości z danego miesiąca. Ostatni punkt to dziś. ${esc(marketNote())}</p></section>`;
}

// Konta wyłączone z majątku – ich operacje nie liczą się do „odłożonych” ani do prognozy.
function outsideNote() {
  const list = fin.accounts.filter((a) => a.excludeFromTotal && !a.archived).map((a) => a.name);
  return list.length ? ` Bez ${list.length === 1 ? 'konta' : 'kont'} poza majątkiem: ${list.join(', ')}.` : '';
}

function wealthChangeCard(all) {
  const points = ui.worthRange ? all.slice(-ui.worthRange) : all;
  // Wynik inwestycji z tej samej serii co wykres „Majątek dzień po dniu” (zysk z pozycji). Korekty sald na zwykłych
  // kontach są w odłożonych (niezapisane wydatki), a na inwestycyjnych – w „Pozostałych”.
  const days = dailyCached(today());
  const gainAt = days.length ? (date) => (date < days[0].date ? days[0] : days[daysBetween(days[0].date, date)] ?? days[days.length - 1]).gain : null;
  const ch = wealthChange(points, { gainAt });
  if (!ch) return '';
  const items = [
    ['Odłożone z dochodów', ch.saved, `przychody ${zl0(ch.income)} − wydatki ${zl0Open(ch.expense)}${Math.abs(ch.corrections) >= 1 ? ` ${ch.corrections < 0 ? '− niezapisane wydatki' : '+ niezapisane przychody'} ${zl0(Math.abs(ch.corrections))} (korekty sald)` : ''}${Math.abs(ch.outside) >= 1 ? ` ${ch.outside > 0 ? '−' : '+'} przelewy ${ch.outside > 0 ? 'na konta' : 'z kont'} poza majątkiem ${zl0(Math.abs(ch.outside))}` : ''}`],
    ['Wpłaty spoza budżetu', ch.external, 'np. składki pracodawcy do PPE i aktywa dopisane do dziennika'],
    ['Wynik inwestycji', ch.invGain, 'zmiana zysku z pozycji: ich wartość minus koszt zakupu, z odsetkami i zyskiem ze sprzedanych'],
    ['Pozostałe', ch.other, 'korekty na kontach inwestycyjnych i zmiany kursów walut na kontach'],
  ].filter(([, v], i) => i === 0 || Math.abs(v) >= 1);
  const max = Math.max(1, ...items.map(([, v]) => Math.abs(v)));
  return `<section class="card"><h2>Skąd ta zmiana</h2>
  <p class="lead">Majątek ${covered() ? 'zmienił się' : ch.change >= 0 ? 'urósł' : 'zmalał'} o <b class="${signCls(gainClass(ch.change))}">${esc(zl0(Math.abs(ch.change)))}</b> ${esc(sinceText(points[0].month))} do dziś.</p>
  <ul class="bar-rows">${items.map(([label, v, note]) => barRow(esc(label), signed(v), Math.abs(v) / max, v >= 0 || covered() ? 's-cash' : 's-debt', esc(note))).join('')}</ul>
  <p class="small muted">Spłata kapitału kredytu nie zmienia majątku (ubywa gotówki i długu jednocześnie); odsetki są w wydatkach.${esc(outsideNote())}</p></section>`;
}

// Pominięte w średnich: niepełny pierwszy miesiąc dziennika i bieżący miesiąc, który jeszcze trwa.
function skippedMonthsText(partial, start, current) {
  const parts = [];
  if (partial && start) parts.push(`${monthLabel(partial)} (dziennik zaczyna się ${Number(start.slice(8, 10))} ${MONTHS_GEN[Number(start.slice(5, 7)) - 1]} – brakuje początku miesiąca)`);
  if (current) parts.push(`${monthLabel(current)} (jeszcze trwa – np. wypłata może dopiero wpłynąć)`);
  return parts.length ? `Pominięte: ${parts.join(' i ')}.` : '';
}
// Zakres miesięcy: „październik 2026” albo „od listopada 2025 do października 2026”.
function monthsRange(list) {
  const a = list[0].month;
  const b = list[list.length - 1].month;
  const gen = (m) => MONTHS_GEN[Number(m.slice(5, 7)) - 1];
  return a === b ? monthLabel(a) : `od ${gen(a)}${a.slice(0, 4) === b.slice(0, 4) ? '' : ` ${a.slice(0, 4)}`} do ${gen(b)} ${b.slice(0, 4)}`;
}

// Korekty sald na zwykłych kontach: pieniądze, których brakowało przy poprawianiu salda.
function correctionsNote(stats) {
  const v = stats.avgCorrections;
  if (Math.abs(v) < 1) return '';
  return v < 0
    ? `<p class="small"><b>Korekty sald: ${esc(signed(v))} miesięcznie.</b> Tyle brakowało przy poprawianiu sald, więc to najpewniej wydatki, których nie ma w dzienniku. Są już odjęte od odkładanej kwoty.</p>`
    : `<p class="small"><b>Korekty sald: ${esc(signed(v))} miesięcznie.</b> To najpewniej przychody, których nie ma w dzienniku. Są już doliczone do odkładanej kwoty.</p>`;
}

function savingsCard(stats, liquid) {
  const skipped = skippedMonthsText(stats.partial, stats.start, stats.current);
  if (!stats.n) return stats.start ? `<section class="card"><h2>Ile odkładasz</h2><p class="muted small">Średnie pojawią się po pierwszym pełnym miesiącu w dzienniku – liczą się tylko miesiące zapisane od pierwszego do ostatniego dnia. ${esc(skipped)}</p></section>` : '';
  const cushion = stats.avgSpending > 1 ? liquid / stats.avgSpending : null;
  // Wydatki widać, więc stopa oszczędności i poduszka w miesiącach zdradzałyby przychody i oszczędności.
  const cushionNote = cushion === null ? '' : covered() ? 'zwykle zaleca się 3–6 miesięcy' : cushion >= 6 ? 'bezpieczny zapas (zwykle zaleca się 3–6 miesięcy)' : cushion >= 3 ? 'w zalecanym przedziale 3–6 miesięcy' : 'poniżej zalecanych 3–6 miesięcy';
  return `<section class="card"><h2>Ile odkładasz</h2>
  <div class="kpis">${kpiTile('Średnio miesięcznie', zl0(stats.avgSaved), `z ${stats.n} ${plural(stats.n, 'pełnego miesiąca', 'pełnych miesięcy', 'pełnych miesięcy')}`, signCls(gainClass(stats.avgSaved)))}${kpiTile('Stopa oszczędności', stats.rate === null ? '–' : covered() ? `${DOTS}%` : pct(stats.rate), 'tyle przychodów zostaje')}${cushion === null ? '' : kpiTile('Poduszka finansowa', `${covered() ? DOTS : NF1.format(cushion)} mies.`, esc(cushionNote))}</div>
  ${stats.n < 2 ? '' : covered() ? '<p class="small muted">Wykres odłożonych kwot pokaże się po odkryciu kwot.</p>' : savedChart(stats)}
  ${correctionsNote(stats)}
  <p class="small muted">Liczone są tylko pełne miesiące: ${esc(monthsRange(stats.months))}. ${esc(skipped)}</p>
  <p class="small muted">Średnio w miesiącu: przychody ${esc(zl0(stats.avgIncome))}, wydatki ${esc(zl0Open(stats.avgExpense))}${stats.avgInvested > 1 ? `, na inwestycje trafia ${esc(zl0(stats.avgInvested))}` : ''}${stats.avgExternal > 1 ? `, spoza budżetu (np. PPE) ${esc(zl0(stats.avgExternal))}` : ''}${stats.avgOutside > 1 ? `, na konta poza majątkiem ${esc(zl0(stats.avgOutside))}` : ''}.${esc(outsideNote())} Poduszka finansowa: pieniądze na kontach, oszczędnościach i w gotówce (${esc(zl0(liquid))}) podzielone przez średnie wydatki${stats.avgCorrections <= -1 ? ` razem z niezapisanymi (${esc(zl0(stats.avgSpending))})` : ''}.</p></section>`;
}

function structureCard(st) {
  if (!st.assets.length && !st.debts.length) return '';
  const top = st.assets[0]?.value ?? 1;
  const maxDebt = Math.max(1, ...st.debts.map((d) => -d.value));
  return `<section class="card"><h2>Z czego składa się majątek</h2>
  ${st.assets.length ? `<div class="br-head"><span>Aktywa</span><b>${esc(zl0(st.total))}</b></div><ul class="bar-rows">${st.assets.map((i) => barRow(`${esc(i.label)} <span class="muted small">${esc(pct1(i.share))}</span>`, zl0(i.value), i.value / top, 's-cash')).join('')}</ul>` : ''}
  ${st.debts.length ? `<div class="br-head"><span>Długi</span><b class="${signCls('neg')}">${esc(debtText(st.owed, zl0))}</b></div><ul class="bar-rows">${st.debts.map((i) => barRow(esc(i.label), debtText(-i.value, zl0), -i.value / maxDebt, 's-debt')).join('')}</ul>` : ''}
  </section>`;
}

const FC_YEARS = [1, 5, 10, 20, 30];
const yearsLabel = (y) => `${y} ${y === 1 ? 'rok' : plural(y, 'rok', 'lata', 'lat')}`;
const afterYears = (y) => (y === 1 ? 'roku' : `${y} latach`);
// Procenty z jednym miejscem po przecinku, bez zbędnego zera: 6,1%, 3%.
const pc1 = (x) => String(Math.round(x * 10) / 10).replace('.', ',');
const fcDate = (iso) => `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;

// Cele w prognozie: zakupy w terminach celów (po cenie z inflacją) – z przełącznikiem.
function goalsNote(fc, o) {
  const goals = (fin.goals ?? []).filter((g) => g.amount > 0 && g.date >= today());
  if (!goals.length) return '';
  const on = o.goals !== false;
  const list = goals.map((g) => `${g.name} – ${monthLabel(g.date.slice(0, 7))}`).join(', ');
  return `<label class="check small"><input type="checkbox" data-fc-goals ${on ? 'checked' : ''}> <span>Uwzględnij cele finansowe – zakupy w ich terminach (${esc(list)})</span></label>`;
}

// Inwestowanie ponad to, co zostaje: od kiedy nie starcza na nie gotówki, bo zostaje z niej tylko poduszka finansowa.
function reserveNote(fc) {
  if (fc.cutAt < 0) return '';
  const plan = `Planujesz inwestować <b>${esc(zl0(fc.params.invested))}</b> miesięcznie, a ${Math.abs(fc.free - fc.params.saved) >= 1 ? 'po racie kredytu zostaje' : 'odkładasz'} <b>${esc(zl0(fc.free))}</b>.`;
  const short = fc.reserve < fc.cushion - 1;
  const cash = fc.cutAt > 1
    ? `Różnica schodzi z gotówki. Około <b>${esc(monthGen(fc.dates[fc.cutAt].slice(0, 7)))}</b> zostanie z niej tylko poduszka finansowa (${esc(zl0(fc.reserve))}) i od tego czasu prognoza zakłada, że inwestujesz tyle, ile zostaje.`
    : `Na różnicę nie ma z czego dokładać bez naruszania poduszki finansowej (${esc(zl0(fc.reserve))}), więc prognoza zakłada, że inwestujesz tyle, ile zostaje.`;
  const size = short && !covered() ? ` Ta poduszka to mniej niż 3 miesiące Twoich wydatków (${esc(zl0(fc.cushion))}).` : '';
  return `<div class="banner warn small">${plan} ${cash}${size}</div>`;
}

function forecastCard(all, stats, fc) {
  const o = fin.forecast ?? {};
  const d = fc.defaults;
  const real = o.real !== false;
  const years = FC_YEARS.includes(ui.fcYears) ? ui.fcYears : 10;
  const months = years * 12;
  const infl = fc.params.inflationPct;
  const value = (v, m) => (real ? v / (1 + infl / 100) ** (m / 12) : v);
  const at = (series, m) => value(series[m].worth, m);
  const hist = all.length ? all : [{ month: today().slice(0, 7), worth: fc.now.worth }];
  if (d.basis === 'brak' && !Number.isFinite(Number(o.saved)))
    return `<section class="card"><h2>Prognoza</h2><p class="muted small">Prognoza pojawi się, gdy w dzienniku będą przychody i wydatki z co najmniej jednego pełnego miesiąca albo stałe pozycje (np. wynagrodzenie i rachunki). Możesz też od razu wpisać, ile odkładasz co miesiąc.</p>${forecastInputs(fc, o)}</section>`;
  // Kamienie milowe w wariancie bazowym: spłata kredytów, kolejne okrągłe kwoty i niezależność finansowa.
  const miles = [];
  const firstM = (test) => fc.base.findIndex(test);
  if (fc.start.debt > 0.5) {
    const m = firstM((p) => p.debt <= 0.5);
    if (m > 0) miles.push(['🏁', 'Kredyty spłacone', fcDate(fc.dates[m])]);
  }
  const nowWorth = fc.now.worth;
  const targets = [];
  // Zakryte kwoty: następny okrągły próg i data niezależności finansowej zdradzałyby wielkość majątku.
  for (const x of covered() ? [] : [0, 10000, 25000, 50000, 100000, 250000, 500000, 1e6, 2e6, 5e6, 1e7]) {
    if (x > nowWorth + 1 && targets.length < 3 && (!targets.length || x >= Math.max(targets.at(-1) * 2, 100000))) targets.push(x);
  }
  for (const target of targets) {
    const m = firstM((p) => value(p.worth, p.m) >= target);
    if (m > 0) miles.push([target === 0 ? '⚖️' : '🎯', target === 0 ? 'Majątek netto na plusie' : `Majątek ${zl0(target)}`, fcDate(fc.dates[m])]);
  }
  const yearly = stats.avgSpending * 12;
  if (yearly > 1000 && !covered()) {
    const m = firstM((p) => p.worth / (1 + infl / 100) ** (p.m / 12) >= 25 * yearly);
    if (m > 0) miles.push(['🌴', `Niezależność finansowa (${zl0(25 * yearly)} w dzisiejszych pieniądzach)`, fcDate(fc.dates[m])]);
  }
  // Co daje dodatkowe 100 zł miesięcznie: inwestowane albo trzymane w gotówce.
  const extra = (invest) => value(extraSaving(months, { returnPct: fc.params.returnPct, inflationPct: infl, invest }), months);
  const marks = [...new Set([1, 5, 10, 20, 30].filter((y) => y <= years))];
  const rows = marks.map((y) => `<tr><td>za ${esc(yearsLabel(y))}</td><td class="num">${esc(zl0(at(fc.low, y * 12)))}</td><td class="num"><b>${esc(zl0(at(fc.base, y * 12)))}</b></td><td class="num">${esc(zl0(at(fc.high, y * 12)))}</td></tr>`).join('');
  const basis = { historia: `średnia z ostatnich ${d.n} pełnych miesięcy`, krotka: `tylko ${d.n} ${plural(d.n, 'pełny miesiąc', 'pełne miesiące', 'pełnych miesięcy')} historii – prognoza będzie dokładniejsza z czasem`, stale: 'stałe pozycje i plany (za mało historii)', brak: 'Twoje założenia' }[d.basis];
  const end = at(fc.base, months);
  const cashShare = fc.base[months].worth + fc.base[months].debt > 1 ? Math.max(0, fc.base[months].cash) / (Math.max(0, fc.base[months].cash) + fc.base[months].investments) : 0;
  return `<section class="card" id="forecast-card"><div class="card-head"><h2>Prognoza</h2><div class="seg small">${FC_YEARS.map((y) => `<button data-fc-years="${y}" class="${y === years ? 'on' : ''}">${y === 1 ? '1 rok' : `${y} lat`}</button>`).join('')}</div></div>
  <p class="lead">Za ${esc(yearsLabel(years))} (${esc(fcDate(fc.dates[months]))}) Twój majątek netto może wynosić około <b>${esc(zl0(end))}</b> – prawdopodobnie między ${esc(zl0(at(fc.low, months)))} a ${esc(zl0(at(fc.high, months)))}${real ? ', w dzisiejszych pieniądzach' : ''}.${fc.base[months].gain > 0.5 ? ` Z tej kwoty ok. <b>${esc(zl0(value(fc.base[months].gain, months)))}</b> to zyski z inwestycji, które dopiero przyjdą – reszta to dzisiejszy majątek i pieniądze odłożone z dochodów.` : ''}</p>
  ${forecastChart(hist, fc, months, value)}
  <label class="check small"><input type="checkbox" data-fc-real ${real ? 'checked' : ''}> <span>Pokaż w dzisiejszych pieniądzach (po odjęciu inflacji ${esc(pc1(infl))}% rocznie)</span></label>
  ${goalsNote(fc, o)}
  <div class="tbl-wrap"><table class="fc-table"><thead><tr><th></th><th class="num">Ostrożnie</th><th class="num">Bazowo</th><th class="num">Optymistycznie</th></tr></thead><tbody>${rows}</tbody></table></div>
  ${miles.length ? `<ul class="miles">${miles.map(([ico, label, when]) => `<li><span>${ico}</span><span>${esc(label)}</span><b>${esc(when)}</b></li>`).join('')}</ul>` : ''}
  <div class="banner info small">Każde dodatkowe <b>100 zł</b> odkładane co miesiąc (i podnoszone o inflację) to po ${esc(afterYears(years))} około <b>${esc(zl0Open(extra(true)))}</b> więcej, jeśli je inwestujesz, albo ${esc(zl0Open(extra(false)))}, jeśli zostają w gotówce.${cashShare > 0.4 && years >= 10 ? ` Przy obecnych nawykach ${esc(pct(cashShare))} aktywów będzie wtedy w gotówce, która nie zarabia.` : ''}</div>
  <h3 class="sub-h">Założenia <span class="muted">– ${esc(basis)}</span></h3>
  ${forecastInputs(fc, o)}
  ${reserveNote(fc)}
  <details class="cx-table"><summary>Jak powstaje prognoza</summary><div class="small muted">
  <p>Punkt wyjścia to dzisiejszy majątek: gotówka i konta ${esc(zl0(fc.start.cash))}, inwestycje z wolnymi środkami na tych kontach ${esc(zl0(fc.start.investments))}${fc.start.debt > 0.5 ? `, kredyty ${esc(zl0(fc.start.debt))}` : ''}. Co miesiąc dodaję kwotę, która zwykle zostaje z dochodów, zaplanowaną część przenoszę na inwestycje, a inwestycje rosną o założony zysk. Odkładane kwoty rosną razem z inflacją (realnie się nie zmieniają).${fc.reserve > 1 ? ` Inwestowanie nie zużywa poduszki finansowej: na kontach i w gotówce zostaje ${esc(zl0(fc.reserve))}${covered() ? '' : fc.reserve < fc.cushion - 1 ? ', czyli tyle, ile masz tam teraz' : ' na 3 miesiące wydatków'}.` : ''}</p>
  ${fc.start.debt > 0.5 ? '<p>Kredyty spłacają się według harmonogramów: kapitał raty zmniejsza gotówkę i dług jednocześnie, a odsetki maleją z każdą ratą – po spłacie kredytu co miesiąc zostaje więcej.</p>' : ''}
  ${d.external > 1 ? `<p>Do inwestycji doliczam też wpłaty spoza budżetu (np. składki pracodawcy do PPE): ${esc(zl0(d.external))} miesięcznie.</p>` : ''}
  <p>Zysk z inwestycji (${esc(pc1(d.returnPct))}% rocznie) wynika ze składu Twojego portfela: ${d.mix.items.length ? esc(d.mix.items.map((i) => `${i.label.toLowerCase()} ${pct(i.share)} → ${pc1(i.ret)}%`).join(', ')) : 'nie masz jeszcze inwestycji, więc przyjmuję 6% jak dla szerokiego portfela akcji i obligacji'}. To założenia długoterminowe (akcje ok. 7% rocznie, obligacje indeksowane: inflacja + marża, złoto: inflacja + 1,5 pkt proc.), a nie wynik z ostatnich miesięcy – krótka historia własnego portfela niczego nie przesądza.</p>
  <p>Wariant ostrożny i optymistyczny: odkładana kwota mniejsza lub większa o ${esc(pct(d.savedSpread))}, zysk z inwestycji niższy lub wyższy o ${esc(pc1(d.spread))} pkt proc. Gotówka nie jest oprocentowana. Podatki od zysków nie są odliczane.</p>
  ${yearly > 1000 ? `<p>Niezależność finansowa to majątek równy 25-krotności rocznych wydatków (dziś wydajesz ok. ${esc(zl0(yearly))} rocznie). Wypłacając z takiego majątku około 4% rocznie, pokrywasz wydatki bez pracy – to popularna, przybliżona reguła.</p>` : ''}
  <p>Prognoza to szacunek przy dzisiejszych nawykach, a nie obietnica: zmiana pracy, duży wydatek albo bessa mogą ją znacząco zmienić.</p></div></details></section>`;
}

function forecastInputs(fc, o) {
  const d = fc.defaults;
  const field = (key, label, val, hint, unit) => `<label class="field">${esc(label)}<span class="in-unit"><input data-fc="${key}" inputmode="decimal" autocomplete="off" ${unit === 'zł' ? 'placeholder="0"' : 'data-open="1"'} value="${esc(val)}"><i>${esc(unit)}</i></span><small>${esc(hint)}</small></label>`;
  const num = (x) => String(Math.round(x * 100) / 100).replace('.', ',');
  const custom = ['saved', 'invested', 'returnPct', 'inflationPct'].some((k) => Number.isFinite(Number(o[k])) && o[k] !== null && o[k] !== '');
  return `<div class="two fc-inputs">
  ${field('saved', 'Co miesiąc odkładasz', num(Math.round(fc.params.saved)), d.basis === 'brak' ? 'przychody minus wydatki' : `z historii: ${zl0(d.saved)}`, 'zł')}
  ${field('invested', 'Z tego inwestujesz', num(Math.round(fc.params.invested)), d.basis === 'brak' ? 'np. wpłaty do planu' : `z historii: ${zl0(d.invested)}`, 'zł')}
  ${field('returnPct', 'Zysk z inwestycji', num(fc.params.returnPct), `ze składu portfela: ${pc1(d.returnPct)}%`, '% rocznie')}
  ${field('inflationPct', 'Inflacja', num(fc.params.inflationPct), 'cel NBP to 2,5% ± 1 pkt proc.', '% rocznie')}
  </div>${custom ? '<p class="small"><button type="button" class="link small" data-fc-reset="1">Przywróć założenia wyliczone z historii</button></p>' : ''}`;
}

function viewWealth() {
  const active = activeAccounts();
  if (!active.length) return `<section class="card empty"><div class="empty-icon">📈</div><h2 class="h2-plain">Majątek</h2><p>Dodaj konta (bank, oszczędności, inwestycje, kredyty), a zobaczysz tu, jak zmienia się Twój majątek, z czego się składa i dokąd zmierza.</p><div class="row-btns"><button class="btn primary" data-act="add-acc">+ Dodaj konto</button></div></section>`;
  const t = today();
  const all = worthSeries(fin, MARKET, { today: t });
  const now = wealthAt(fin, MARKET, t);
  const st = wealthStructure(fin, MARKET, t);
  const stats = savingsStats(fin, MARKET, { today: t, months: 12 });
  // Kredyt bez wpisanej wartości tego, co za niego kupiono, zaniża majątek netto.
  const hint = now.loanDebt > 0.5 && !st.assets.some((i) => i.key === 'reczne') ? '<div class="banner info small">Masz kredyt, ale w aplikacji nie ma tego, co za niego kupiłeś (np. mieszkania albo samochodu), dlatego majątek netto jest zaniżony. Możesz dopisać jego wartość: Konta → konto inwestycyjne (np. „Nieruchomości”) → Aktywa → „Inne aktywo (wycena ręczna)”.</div>' : '';
  const fc = wealthForecast(fin, MARKET, { today: t, months: 480, overrides: fin.forecast ?? {} });
  return `${wealthHero(now, all)}${hint}${dayCard(dailyCached(t), fc, missingQuotesUntil(fin, MARKET, { today: t }))}${goalsCard()}<div class="wealth-grid">${wealthHistoryCard(all)}${wealthChangeCard(all)}${savingsCard(stats, st.liquid)}${structureCard(st)}</div>${forecastCard(all, stats, fc)}`;
}

// Dymek wykresu: najbliższy punkt do palca albo kursora, pionowa linia i wartości wszystkich serii.
function chartTip(ev) {
  const box = ev.target.closest?.('.cx');
  for (const other of $$('.cx.on')) if (other !== box) hideChartTip(other);
  if (!box) return;
  const svg = $('svg', box);
  const rect = svg.getBoundingClientRect();
  if (!rect.width) return;
  box.tips ??= JSON.parse(box.dataset.tips);
  const W = Number(box.dataset.w);
  const px = ((ev.clientX - rect.left) / rect.width) * W;
  let best = box.tips[0];
  for (const tip of box.tips) if (Math.abs(tip[0] - px) < Math.abs(best[0] - px)) best = tip;
  const line = $('.cx-cross', svg);
  line.setAttribute('x1', best[0]);
  line.setAttribute('x2', best[0]);
  line.setAttribute('visibility', 'visible');
  const tip = $('.cx-tip', box);
  tip.replaceChildren();
  const head = document.createElement('div');
  head.className = 'cx-tip-h';
  head.textContent = best[1];
  tip.append(head);
  for (const [label, val, key] of best[2]) {
    const row = document.createElement('div');
    row.className = 'cx-tip-r';
    const k = document.createElement('i');
    k.className = key ? `cx-key-line s-${key}` : 'cx-key-none';
    const b = document.createElement('b');
    b.textContent = val;
    const s = document.createElement('span');
    s.textContent = label;
    row.append(k, b, s);
    tip.append(row);
  }
  tip.hidden = false;
  box.classList.add('on');
  const x = (best[0] / W) * rect.width;
  const half = tip.offsetWidth / 2;
  tip.style.left = `${Math.max(half, Math.min(rect.width - half, x))}px`;
}
function hideChartTip(box) {
  box.classList.remove('on');
  $('.cx-tip', box).hidden = true;
  $('.cx-cross', box)?.setAttribute('visibility', 'hidden');
}
$('#fin-root').addEventListener('pointermove', (ev) => (ev.pointerType === 'mouse' || ev.buttons) && chartTip(ev));
$('#fin-root').addEventListener('pointerdown', chartTip);
$('#fin-root').addEventListener('pointerleave', () => $$('.cx.on').forEach(hideChartTip));
// Rozwinięte szczegóły konta zostają rozwinięte po odświeżeniu widoku.
$('#fin-root').addEventListener(
  'toggle',
  (ev) => {
    const id = ev.target.dataset?.det;
    if (!id) return;
    if (ev.target.open) ui.detOpen.add(id);
    else ui.detOpen.delete(id);
  },
  true,
);

// ---------- Stałe pozycje ----------
function recRow(r) {
  const { icon, color } = look(r, { recurring: true });
  const ended = r.endDate && r.nextDate > r.endDate;
  const status = r.paused ? 'wstrzymane' : ended ? 'zakończone' : shortDate(r.nextDate);
  return `<button class="ftx" data-edit-rec="${esc(r.id)}"><span class="cat-ico" style="${colorVar(color)}">${esc(icon)}</span><span class="ftx-main"><b>${esc(r.title)}</b><small>${esc(status)} · ${esc((FREQS[r.freq] ?? '').toLowerCase())}${r.auto ? '' : ' · z potwierdzeniem'}</small></span><span class="ftx-amt ${r.paused || ended ? 'muted' : TYPE_CLASS[r.type]}">${TYPE_SIGN[r.type]}${esc(typeMoney(r.type, r.amount, accountCurrency(fin, r.accountId)))}</span></button>`;
}

// Bez wypłaty „Zostaje” byłoby samą sumą stałych wydatków z minusem – podpowiadamy ją z dziennika.
function salaryPrompt() {
  const s = salaryFromHistory(fin, today());
  const last = s ? ` W dzienniku ostatnia to <b>${esc(money(s.amount, accountCurrency(fin, s.accountId)))}</b> z ${esc(shortDate(s.date, true))} („${esc(s.title)}”).` : '';
  return `<p class="small">Nie ma tu Twojej wypłaty, więc nie widać, ile zostaje po stałych wydatkach.${last}</p><div class="row-btns"><button class="btn small primary" data-act="add-salary">Dodaj wypłatę</button></div>`;
}

function viewRecurring() {
  const recs = fin.recurring;
  const m = recurringMonthly(fin, MARKET);
  const due = dueRecurring(fin, today());
  const up = upcomingRecurring(fin, today(), 30);
  const group = (type, title) => {
    const list = recs.filter((r) => r.type === type).sort((a, b) => (a.nextDate < b.nextDate ? -1 : 1));
    return list.length ? `<div class="day-sep"><span>${title}</span></div>${list.map(recRow).join('')}` : '';
  };
  const out = m.wydatek + m.kredyty;
  const noIncome = m.przychod < 0.005;
  const left = noIncome ? '<b class="muted">–</b><small>brak wypłaty</small>' : `<b class="${signCls(m.przychod - out >= 0 ? 'pos' : 'neg')}">${esc(signed(m.przychod - out))}</b><small>miesięcznie</small>`;
  const loans = fin.accounts.filter((a) => isLoan(a) && !a.archived);
  const loanRows = loans
    .map((a) => {
      const s = loanSummary(a.loan, today());
      return `<button class="ftx" data-loan="${esc(a.id)}"><span class="cat-ico" style="${colorVar(a.color ?? LOAN_CATEGORY.color)}">${esc(accIcon(a))}</span><span class="ftx-main"><b>${esc(a.name)}</b><small>${s.next ? `${esc(shortDate(s.next.date))} · co miesiąc · ${s.left} ${plural(s.left, 'rata', 'raty', 'rat')} do końca${a.loan.autoPost ? '' : ' · zapis ręczny'}` : 'spłacony'}</small></span><span class="ftx-amt neg">${s.next ? `−${esc(moneyOpen(s.next.payment + (Number(a.loan.insurance) || 0), a.currency))}` : ''}</span></button>`;
    })
    .join('');
  return `<section class="card"><div class="sum3"><div><span>Stałe przychody</span><b class="${noIncome ? 'muted' : 'pos'}">${noIncome ? '' : '+'}${esc(zl(m.przychod))}</b><small>miesięcznie</small></div><div><span>Stałe wydatki</span><b class="neg">−${esc(zlOpen(out))}</b><small>${m.kredyty ? `w tym raty ${esc(zlOpen(m.kredyty))}` : 'miesięcznie'}</small></div><div><span>Zostaje</span>${left}</div></div>${noIncome ? salaryPrompt() : ''}</section>
  ${due.length ? `<section class="card pend"><h2>Do zatwierdzenia</h2>${due.map(pendRow).join('')}</section>` : ''}
  <section class="card"><div class="card-head"><h2>Stałe przelewy i dochody</h2><button class="btn small primary" data-act="add-rec">+ Dodaj</button></div>
  ${recs.length ? `${group('przychod', 'Dochody')}${group('wydatek', 'Płatności')}${group('przelew', 'Przelewy między kontami')}` : '<p class="muted">Dodaj pensję, czynsz, rachunki, subskrypcje albo stały przelew na oszczędności. W dniu terminu operacja zapisze się sama albo poprosi o zatwierdzenie (gdy kwota co miesiąc jest inna).</p>'}
  ${loans.length ? `<div class="day-sep"><span>Raty kredytów</span></div>${loanRows}` : '<p class="small muted">Kredyt albo pożyczkę dodasz w Kontach (rodzaj „Kredyt / pożyczka”) – raty pojawią się tutaj i w kalendarzu.</p>'}</section>
  ${up.length ? `<section class="card"><h2>Najbliższe 30 dni</h2>${up.map(planRow).join('')}</section>` : ''}`;
}

// ---------- Do przypisania ----------
function viewInbox() {
  const list = liveTx(fin).filter((t) => isFlow(t) && !t.categoryId).sort(byNewest);
  const cats = (kind) => fin.categories.filter((c) => c.kind === kind && !c.archived);
  return `<section class="card"><div class="card-head"><h2>Do przypisania (${list.length})</h2><button class="btn small" data-act="inbox-close">Gotowe</button></div>
  ${list.length
    ? list
        .slice(0, 50)
        .map((t) => `<div class="inbox-item"><div class="cat-row"><span><b>${esc(t.merchant || 'Bez opisu')}</b><br><span class="small muted">${esc(dayLabel(t.date))}${t.card ? ` · ${esc(t.card)}` : ''}${t.accountId ? ` · ${esc(accName(t.accountId))}` : ''}${t.source === 'widzet' && t.note ? `<br>${esc(t.note)}` : ''}</span></span><b class="num ${t.type === 'przychod' ? 'pos' : ''}">${TYPE_SIGN[t.type]}${esc(typeZl(t.type, t.amount))}</b></div>
    <div class="cat-grid">${cats(t.type).map((c) => `<button class="cat-pick" style="--c:${esc(c.color)}" data-assign="${esc(t.id)}" data-cat="${esc(c.id)}">${esc(c.emoji)} ${esc(c.name)}</button>`).join('')}</div>
    ${t.merchant ? `<label class="check small"><input type="checkbox" data-remember="${esc(t.id)}" checked> Zapamiętaj dla „${esc(rulePatternFor(t.merchant))}”</label>` : ''}</div>`)
        .join('')
    : '<p class="muted">Wszystko przypisane. 🎉</p>'}</section>`;
}

// ---------- Więcej: kategorie, import, dokumenty, Apple Pay, kopia ----------
const SET_TABS = [['kategorie', 'Kategorie'], ['widzet', 'Widżet'], ['applepay', 'Apple Pay'], ['import', 'Import'], ['dokumenty', 'Dokumenty'], ['kopia', 'Kopia i opcje']];

function settingsCategories() {
  const catRow = (c) =>
    `<div class="cat-edit ${c.archived ? 'muted' : ''}" data-cat-row="${esc(c.id)}"><input class="emoji" name="emoji" value="${esc(c.emoji)}" maxlength="4" aria-label="Ikona"><input name="name" value="${esc(c.name)}" aria-label="Nazwa"><input type="color" name="color" value="${esc(c.color)}" aria-label="Kolor">${c.kind === 'wydatek' ? `<input name="budget" inputmode="decimal" data-open="1" value="${esc(fmtInput(c.budget ?? 0))}" placeholder="budżet/mies." aria-label="Budżet miesięczny">` : '<span></span>'}<span class="row-inline"><button class="link" data-archive-cat="${esc(c.id)}">${c.archived ? 'Przywróć' : 'Ukryj'}</button><button class="link danger-text" data-del-cat="${esc(c.id)}">Usuń…</button></span></div>`;
  const rows = (kind) => fin.categories.filter((c) => c.kind === kind && !c.archived).map(catRow).join('');
  const hidden = fin.categories.filter((c) => c.archived);
  const catOptions = fin.categories.filter((c) => !c.archived).map((c) => `<option value="${esc(c.id)}">${esc(c.emoji)} ${esc(c.name)}</option>`).join('');
  return `<section class="card"><h2>Kategorie wydatków</h2><div class="cat-edits">${rows('wydatek')}</div>
    <h2 style="margin-top:18px">Kategorie przychodów</h2><div class="cat-edits">${rows('przychod')}</div>
    <form class="row-btns" id="add-cat"><input name="emoji" class="emoji" value="🏷️" maxlength="4" aria-label="Ikona"><input name="name" placeholder="Nowa kategoria" required><select name="kind"><option value="wydatek">wydatek</option><option value="przychod">przychód</option></select><button class="btn" type="submit">Dodaj</button></form>
    ${hidden.length ? `<details><summary>Ukryte kategorie (${hidden.length})</summary><div class="cat-edits" style="margin-top:8px">${hidden.map(catRow).join('')}</div></details>` : ''}
    <p class="small muted">Budżet to miesięczny limit wydatków w kategorii (pasek w przeglądzie miesiąca). Ukryta kategoria zostaje w historii. Usunięcie przenosi jej operacje do innej kategorii albo do „Do przypisania”.</p></section>
  <section class="card"><h2>Reguły automatyczne</h2><p class="small muted">Gdy opis albo sprzedawca zawiera podany tekst, kategoria przypisze się sama (przy imporcie i z Apple Pay). Wielkość liter i polskie znaki nie mają znaczenia.</p>
    ${fin.rules.length ? `<ul class="cat-list">${fin.rules.map((r) => `<li><div class="cat-row"><span>„${esc(r.pattern)}” → ${cat(r.categoryId) ? `<span class="cat-chip" style="--c:${esc(cat(r.categoryId).color)}">${esc(cat(r.categoryId).emoji)} ${esc(cat(r.categoryId).name)}</span>` : '<span class="cat-chip none">?</span>'}</span><button class="link" data-del-rule="${esc(r.id)}">Usuń</button></div></li>`).join('')}</ul>` : ''}
    <form class="row-btns" id="add-rule"><input name="pattern" placeholder="np. biedronka" required><select name="categoryId">${catOptions}</select><button class="btn" type="submit">Dodaj regułę</button></form></section>`;
}

// Kreator importu z Money Managera: konta, kategorie i stałe płatności do potwierdzenia.
function mmWizard(m) {
  const s = m.snap;
  const p = m.plan;
  const dates = [...s.entries.map((e) => e.day), ...s.transfers.map((t) => t.day)].filter(Boolean).sort();
  const flows = s.entries.filter((e) => !e.correction);
  const exp = flows.filter((e) => !e.income).length;
  const stat = (n, l) => `<div><b>${NF0.format(n)}</b><span>${l}</span></div>`;
  const hasPrevious = fin.txs.some((t) => t.source === 'mm' && !t.deleted);
  const accOptions = (row) => {
    const same = fin.accounts.filter((a) => (!a.archived || a.id === row.choice) && ((a.currency || 'PLN') === (row.currency || 'PLN') || a.id === row.choice));
    return `<option value="new" ${row.choice === 'new' ? 'selected' : ''}>➕ Nowe konto „${esc(row.name)}”</option><option value="skip" ${row.choice === 'skip' ? 'selected' : ''}>⛔ Nie importuj tego konta</option>${same.length ? `<optgroup label="Połącz z kontem z dziennika">${same.map((a) => `<option value="${esc(a.id)}" ${row.choice === a.id ? 'selected' : ''}>${esc(accIcon(a))} ${esc(a.name)}</option>`).join('')}</optgroup>` : ''}`;
  };
  const catOptions = (row) => {
    const pool = fin.categories.filter((c) => c.kind === row.kind && (!c.archived || c.id === row.choice));
    return `<option value="none" ${row.choice === 'none' ? 'selected' : ''}>❓ Do przypisania</option><option value="new" ${row.choice === 'new' ? 'selected' : ''}>➕ Nowa kategoria „${esc(row.name)}”</option><optgroup label="Kategorie dziennika">${pool.map((c) => `<option value="${esc(c.id)}" ${row.choice === c.id ? 'selected' : ''}>${esc(c.emoji)} ${esc(c.name)}</option>`).join('')}</optgroup>`;
  };
  const linked = p.accounts.some((r) => r.choice !== 'new' && r.choice !== 'skip');
  return `${hasPrevious ? `<div class="banner warn">W dzienniku są już dane z poprzedniego importu Money Managera. Jeśli wtedy powstały duplikaty Twoich kont, najpierw <button class="link" data-act="mm-reset">usuń poprzedni import</button> – plan poniżej pokaże wtedy Twoje konta do połączenia. Ponowny import bez usuwania niczego nie zdubluje.</div>` : ''}
  <p class="small">Plik <b>${esc(m.name)}</b>${dates.length ? `: operacje od ${esc(shortDate(dates[0], true))} do ${esc(shortDate(dates.at(-1), true))}` : ''}</p>
  <div class="mm-stats">${stat(p.accounts.length, 'kont')}${stat(p.categories.length, 'kategorii')}${stat(exp, 'wydatków')}${stat(flows.length - exp, 'przychodów')}${stat(s.transfers.length, 'przelewów')}</div>
  <h3 class="mm-h">1. Konta</h3>
  <p class="small muted">Połącz konta z Money Managera z kontami, które masz już w dzienniku, albo utwórz nowe. Operacje, które już są na połączonym koncie (ta sama kwota, data ± 1 dzień), nie zostaną dodane drugi raz.</p>
  ${p.accounts.map((row) => `<div class="map-row"><div><b>${esc(accIcon({ type: row.type }))} ${esc(row.name)}</b><small>${esc(money(row.balance ?? 0, row.currency))} · ${row.ops} ${plural(row.ops, 'operacja', 'operacje', 'operacji')}${row.hidden ? ' · ukryte' : ''}</small></div><select data-mm-acc="${esc(row.uid)}" aria-label="Konto dla ${esc(row.name)}">${accOptions(row)}</select>${row.reason ? `<small class="map-reason">${esc(row.reason)}</small>` : ''}</div>`).join('')}
  ${linked ? `<label class="check small"><input type="checkbox" id="mm-setbal" ${p.setBalances ? 'checked' : ''}> Ustaw salda połączonych kont tak jak w Money Managerze</label>` : ''}
  <h3 class="mm-h">2. Kategorie</h3>
  <p class="small muted">Wydatki z kategorii bez odpowiednika trafią do „Do przypisania”. Gdy w kategorii jest dużo operacji, proponuję utworzenie nowej – możesz każdą propozycję zmienić.</p>
  ${p.categories.map((row) => `<div class="map-row"><div><b>${esc(row.name)}</b><small>${row.kind === 'przychod' ? 'przychody' : 'wydatki'} · ${row.ops} ${plural(row.ops, 'operacja', 'operacje', 'operacji')}</small></div><select data-mm-cat="${esc(row.uid)}" aria-label="Kategoria dla ${esc(row.name)}">${catOptions(row)}</select><small class="map-reason">${esc(row.reason)}</small></div>`).join('')}
  ${p.recurring.length ? `<h3 class="mm-h">3. Stałe płatności</h3>${p.recurring.map((r, i) => `<label class="check map-rec"><input type="checkbox" data-mm-rec="${i}" ${r.include ? 'checked' : ''}> <span><b>${esc(r.title)}</b> ${TYPE_SIGN[r.type]}${esc(typeZl(r.type, r.amount))} · ${esc((FREQS[r.freq] ?? '').toLowerCase())}${r.auto ? '' : ' · z potwierdzeniem'} · następny termin ${esc(shortDate(r.nextDate))}</span></label>`).join('')}` : ''}
  ${p.corrections ? `<div class="banner info">⚖️ Korekty salda (${p.corrections}): saldo początkowe przy zakładaniu konta i późniejsze zmiany salda. Zmieniają salda kont, ale nie są liczone jako wydatki ani przychody.</div>` : ''}
  ${s.warnings.map((w) => `<div class="banner warn">${esc(w)}</div>`).join('')}
  ${s.reminders ? `<p class="small muted">Zwykłe przypomnienia z Money Managera (${s.reminders}) nie są przenoszone.</p>` : ''}
  <div class="row-btns"><button class="btn primary" data-act="import-mm">Importuj</button><button class="btn ghost" data-act="cancel-mm">Anuluj</button></div>`;
}

function settingsImport() {
  const m = ui.mm;
  const mmCount = fin.txs.filter((t) => t.source === 'mm' && !t.deleted).length;
  const mmBody = !m
    ? `<ol class="steps-mini"><li>W aplikacji Money Manager utwórz kopię zapasową i zapisz plik <b>.mmbackup</b> w Plikach na iPhonie.</li><li>Wybierz ten plik poniżej. Odczytam go na tym urządzeniu.</li><li>Sprawdź, z którymi kontami i kategoriami połączyć dane, i kliknij <b>Importuj</b>.</li></ol><div class="row-btns"><button class="btn primary" data-act="pick-mm">Wybierz plik .mmbackup</button></div>`
    : m.error
      ? `<div class="banner err">Nie udało się odczytać pliku „${esc(m.name)}”: ${esc(m.error)}.</div><div class="row-btns"><button class="btn" data-act="pick-mm">Wybierz inny plik</button></div>`
      : mmWizard(m);
  const undoBox = mmCount && !m ? `<div class="banner info">W dzienniku jest ${mmCount} ${plural(mmCount, 'operacja', 'operacje', 'operacji')} z Money Managera. <button class="link danger-text" data-act="mm-undo">Usuń dane z importu…</button></div>` : '';
  return `<section class="card" id="mm"><h2>Import z Money Managera (Orange Dog)</h2><p class="small muted">Przeniesiesz konta z saldami, kategorie, wydatki, przychody, przelewy i stałe płatności z aplikacji „Money Manager: finanse, przychody i wydatki”. Plik nie opuszcza urządzenia.</p>${undoBox}${mmBody}<input type="file" id="mm-file" hidden></section>
  <section class="card" id="csv"><h2>Wyciąg z banku (CSV)</h2><p class="small muted">Pobierz historię w formacie CSV z bankowości internetowej (mBank, PKO, ING, Santander, Pekao i inne), a potem wybierz plik. Kolumny rozpoznam sam, a Ty możesz je poprawić. Plik nie opuszcza urządzenia.</p>
    <div class="row-btns"><button class="btn" data-act="pick-csv">Wybierz plik CSV</button></div><input type="file" id="csv-file" accept=".csv,text/csv,text/plain" hidden><div id="csv-map">${csvMapping()}</div></section>`;
}

function settingsDocs() {
  const docs = [...(fin.docs ?? [])].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || (b.addedAt ?? 0) - (a.addedAt ?? 0));
  const years = new Map();
  for (const d of docs) {
    const y = (d.date ?? '').slice(0, 4) || '—';
    if (!years.has(y)) years.set(y, []);
    years.get(y).push(d);
  }
  const row = (d) => {
    const t = d.txId ? fin.txs.find((x) => x.id === d.txId && !x.deleted) : null;
    const link = t ? ` · ${esc(t.merchant || cat(t.categoryId)?.name || FIN_TYPES[t.type])} ${TYPE_SIGN[t.type]}${esc(typeZl(t.type, t.amount))}` : '';
    return `<div class="doc-row"><span class="doc-ico">${docIcon(d.type)}</span><span class="doc-main"><b>${esc(d.name)}</b><small>${esc(DOC_KINDS[d.kind] ?? 'Dokument')} · ${esc(shortDate(d.date ?? today(), true))} · ${esc(fmtSize(d.size ?? 0))}${link}</small></span><span class="doc-btns"><button class="btn small" data-doc-open="${esc(d.id)}">Otwórz</button><button class="btn small ghost" data-doc-share="${esc(d.id)}">Udostępnij / zapisz</button><button class="btn small ghost danger-text" data-doc-del="${esc(d.id)}">Usuń…</button></span></div>`;
  };
  return `<section class="card"><h2>Dodaj dokument</h2><p class="small muted">Pasek płacowy, paragon, faktura, umowa, PIT – wszystko w jednym miejscu. Pliki są zapisywane tylko w pamięci tego urządzenia, bez internetu. Pasek płacowy możesz też dołączyć od razu przy wpisywaniu wypłaty (📎 w oknie operacji).</p>
    <form id="doc-form"><div class="two"><label class="field">Rodzaj<select name="kind">${Object.entries(DOC_KINDS).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label><label class="field">Data<input type="date" name="date" value="${today()}"></label></div>
    <label class="field">Plik (PDF albo zdjęcie)<input type="file" name="file" accept="application/pdf,image/*"></label><div class="row-btns"><button class="btn primary" type="submit">Zapisz dokument</button></div></form></section>
  <section class="card"><h2>Dokumenty (${docs.length})</h2>${docs.length ? [...years].map(([y, list]) => `<div class="day-sep"><span>${esc(y)}</span><span>${list.length}</span></div>${list.map(row).join('')}`).join('') : '<p class="muted">Nie ma jeszcze dokumentów.</p>'}
  <p class="small muted">Kopia zapasowa z dokumentami: Więcej → Kopia i opcje. Usunięcie danych witryny w ustawieniach Safari usuwa też dokumenty.</p></section>`;
}

// ---------- Więcej → Widżet: wydatki wpisywane na ekranie początkowym (aplikacja Skróty) ----------
// Strona nie może mieć widżetu na iPhonie. Kwotę wpisuje się w widżecie Skrótów, skrót dopisuje wiersz do wydatki.txt
// na iPhonie, a dziennik wczytuje ten plik – bez internetu.
const SHORTCUT_FILE = '<input type="file" id="ap-file" accept=".txt,text/plain,.csv" hidden>';
const widgetOn = () => Boolean(fin.widget) || fin.txs.some((t) => t.source === 'widzet');
function lastImportText() {
  const ap = fin.applePay;
  if (!ap?.lastImport) return 'jeszcze nic nie wczytano';
  const d = new Date(ap.lastImport);
  return `ostatnio ${shortDate(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`)}, nowych: ${ap.lastAdded}`;
}
const importErrors = (ap) => (ap?.errorCount ? `<div class="banner warn small"><b>Wiersze z błędem: ${ap.errorCount}.</b><ul class="plain">${(ap.lastErrors ?? []).map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div>` : '');

// Folder Skrótów jest zwykle w iCloud Drive: bez tego ustawienia lista wydatków wychodziłaby z telefonu.
const FILE_PRIVACY = '<p class="banner info small"><b>Żeby wydatki zostały tylko w telefonie:</b> Ustawienia → Twoje imię i nazwisko → iCloud → Drive → wyłącz <b>Skróty</b>. Inaczej plik wydatki.txt trafi też do Twojego iCloud. Potem znajdziesz go w Plikach → Na moim iPhonie → Skróty.</p>';

function settingsWidget() {
  const count = liveTx(fin).filter((t) => t.source === 'widzet').length;
  const used = recentUse(fin, 'accountId');
  const accounts = activeAccounts()
    .filter((a) => !isInvAccount(a) && !isLoan(a) && !isLent(a) && !a.gemAccount)
    .sort((a, b) => (used.get(b.id) ?? 0) - (used.get(a.id) ?? 0));
  const first = accounts[0]?.name ?? 'Gotówka';
  return `<section class="card"><h2>Wydatki z ekranu początkowego</h2>
    <p>Dotykasz widżetu, wpisujesz kwotę i wybierasz kategorię – bez otwierania dziennika. iPhone nie pozwala stronom na własne widżety, więc działa to przez aplikację <b>Skróty</b>, którą masz już w telefonie. Wydatki czekają w pliku <b>wydatki.txt</b>, a dziennik wczytuje je jednym przyciskiem.</p>
    <div class="row-btns"><button class="btn primary" data-act="import-ap">Wczytaj wydatki z widżetu</button></div>${SHORTCUT_FILE}
    <p class="small muted">${count ? `Z widżetu masz już ${count} ${plural(count, 'wydatek', 'wydatki', 'wydatków')}; ${esc(lastImportText())}. ` : ''}Plik może rosnąć: wpisy wczytane wcześniej są pomijane, a usunięte w dzienniku nie wracają.</p>
    ${importErrors(fin.applePay)}</section>
  <section class="card"><h2>Jak zrobić widżet</h2>
    <p class="small muted">Robisz to raz. Nazwy czynności mogą się trochę różnić między wersjami iOS, dlatego przy dwóch podaję też angielskie.</p>
    ${FILE_PRIVACY}
    <ol class="steps-mini">
      <li>Skopiuj kategorie. Najczęściej używane są na początku listy.<div class="row-btns"><button class="btn small" data-act="copy-widget-cats">Kopiuj kategorie</button></div></li>
      <li>W <b>Skrótach</b> dotknij <b>+</b>, a potem <b>Nowy skrót → Zmień nazwę</b>. Nazwij go jak konto, np. „${esc(first)}”. Przyciskiem <b>Dodaj czynność</b> dodaj po kolei czynności z kroków 3–8.</li>
      <li><b>Prośba o informacje</b>: typ wejścia <b>Liczba</b>, pytanie „Kwota”.</li>
      <li><b>Tekst</b>: wklej skopiowane kategorie.</li>
      <li><b>Rozdziel tekst</b> (wyszukaj „tekst”, ang. <i>Split Text</i>): podział na nowe wiersze.</li>
      <li><b>Wybierz z listy</b>: listą jest wynik kroku 5.</li>
      <li><b>Tekst</b>: wklej wzór dla swojego konta i zamień trzy słowa na zmienne: DATA → <b>Bieżąca data</b>, KWOTA → wynik kroku 3, KATEGORIA → wynik kroku 6.
        ${accounts.slice(0, 5).map((a) => `<div class="widget-line"><code>${esc(widgetLine(a.name))}</code><button class="btn small" data-widget-line="${esc(a.id)}">Kopiuj</button></div>`).join('') || `<div class="widget-line"><code>${esc(widgetLine(first))}</code></div>`}</li>
      <li><b>Dołącz do pliku tekstowego</b> (wyszukaj „dołącz”, ang. <i>Append to Text File</i>): plik <b>wydatki.txt</b>, opcja „Utwórz nowy wiersz” włączona. Na koniec możesz dodać <b>Pokaż powiadomienie</b> z kwotą.</li>
      <li>Uruchom skrót raz w Skrótach i pozwól mu zapisywać plik. Potem dotknij wyżej <b>Wczytaj wydatki z widżetu</b> i wskaż wydatki.txt z folderu Skróty. Wydatek pojawi się w dzienniku.</li>
      <li>Kolejne konto: przytrzymaj skrót → <b>Powiel</b>, zmień jego nazwę i nazwę konta na końcu wiersza z kroku 7. Skróty przenieś do jednego folderu, np. „Wydatki” (przytrzymaj skrót → <b>Przenieś</b>).</li>
      <li>Przytrzymaj puste miejsce na ekranie początkowym, dodaj widżet <b>Skróty</b> i wybierz wielkość. Przytrzymaj widżet → <b>Edycja widżetu</b>: w małym wskaż skrót, w większym folder „Wydatki”.</li>
    </ol>
    <details><summary>Gdy coś nie działa</summary><ul class="steps-mini">
      <li><b>„Nie można wczytać” w widżecie</b> – dodaj na początku skrótu czynność <b>Kontynuuj skrót w aplikacji</b>.</li>
      <li><b>Otwiera się aplikacja Skróty</b> – iOS robi to, gdy nie może wykonać czynności w samym widżecie. Dokończ wpis tam, zapisze się tak samo.</li>
      <li><b>Błąd zapisu po wyłączeniu iCloud</b> – w czynności <b>Dołącz do pliku tekstowego</b> dotknij pola pliku i wskaż folder Skróty jeszcze raz.</li>
      <li><b>Bez kategorii</b> – pomiń kroki 1 i 4–6, a we wzorze zostaw puste miejsce zamiast słowa KATEGORIA. Kategorię wybierzesz po wczytaniu.</li>
      <li><b>Szybciej niż widżet</b> – ten sam skrót uruchomisz stuknięciem w tył iPhone’a: Ustawienia → Dostępność → Dotyk → Stuknięcie w tył.</li>
    </ul></details></section>`;
}

function settingsApplePay() {
  const ap = fin.applePay;
  const mapped = fin.accounts.filter((a) => a.cards?.length);
  const fromAp = liveTx(fin).filter((t) => t.source === 'applepay');
  const noCat = fromAp.filter((t) => !t.categoryId).length;
  const diag = ap?.lastImport
    ? `<p>Ostatni import: <b>${esc(shortDate(new Date(ap.lastImport).toISOString().slice(0, 10), true))}</b>${ap.lastLines !== undefined ? ` · wierszy w pliku: ${ap.lastLines}` : ''} · nowe płatności: ${ap.lastAdded}${ap.lastUpdated ? ` · uzupełnione kategorie: ${ap.lastUpdated}` : ''}${ap.lastRemoved ? ` · usunięte („Pomiń”): ${ap.lastRemoved}` : ''}. Razem z Apple Pay: ${fromAp.length}.</p>
       ${noCat ? `<p class="small">Płatności bez kategorii: <b>${noCat}</b> – <button class="link" data-act="inbox">przypisz teraz</button>. To normalne, gdy okno z listą się nie pokazało: płatność i tak jest zapisana.</p>` : ''}
       ${importErrors(ap)}`
    : '<p class="warn"><b>Nie było jeszcze żadnego importu z Apple Pay.</b> Strona nie może sama czytać Portfela – płatności trafiają tu przez automatyzację w aplikacji Skróty (instrukcja poniżej).</p>';
  return `<section class="card"><h2>Stan połączenia z Apple Pay</h2>
    ${diag}
    ${mapped.length ? `<ul class="cat-list">${mapped.map((a) => `<li><div class="cat-row"><span>💳 ${esc(a.cards.join(', '))}</span><span class="small">→ ${esc(a.name)}</span></div></li>`).join('')}</ul>` : '<p class="small muted">Żadna karta nie jest jeszcze przypisana do konta. Przypiszesz ją w Konta → Edytuj (pole „Karty w Apple Pay”) albo przy pierwszym imporcie.</p>'}</section>
  ${cardPrompt()}
  <section class="card" id="applepay"><h2>Apple Pay na iPhonie (Skróty)</h2>
    <p>Po każdej płatności Apple Pay automatyzacja w aplikacji <b>Skróty</b> <b>najpierw od razu zapisuje płatność</b> w pliku na iPhonie (bez internetu), a dopiero potem pokazuje listę kategorii i dopisuje wybór. Jeśli okno z listą się nie pokaże albo iOS przerwie skrót („skrót nie zadziałał poprawnie”), płatność i tak jest w pliku – kategorię wybierzesz po imporcie w oknie „Do przypisania”.</p>
    ${FILE_PRIVACY}
    <ol class="steps-mini"><li>Skróty → Automatyzacja → <b>+</b> → <b>Portfel</b> (albo „Transakcja”) → wybierz karty → <i>Uruchom natychmiast</i> → Nowy pusty skrót.</li><li><b>Tekst</b>: Bieżąca data (ISO 8601);Kwota;Sprzedawca;<b>;</b>Karta – czwarte pole puste (dwa średniki obok siebie).</li><li><b>Dołącz do pliku tekstowego</b>: wydatki.txt, „Utwórz nowy wiersz” włączone. Na tym etapie płatność jest już zapisana.</li><li><b>Lista</b>: nazwy kategorii dokładnie jak w aplikacji, na końcu „Później” i „Pomiń”.</li><li><b>Wybierz z listy</b> (komunikat: Kategoria: Kwota Sprzedawca).</li><li><b>Tekst</b>: Bieżąca data (ISO 8601);Kwota;Sprzedawca;Wybrany element;Karta.</li><li><b>Dołącz do pliku tekstowego</b>: ten sam plik wydatki.txt, nowy wiersz.</li><li>Raz na jakiś czas: <b>Importuj wydatki.txt</b>. Oba wiersze tej samej płatności łączą się w jedną operację, duplikaty są pomijane.</li></ol>
    <p class="small muted"><b>Tryb cichy</b> (bez okienek i bez komunikatów o błędach): zostaw tylko kroki 1–3. Kategorie przypiszesz po imporcie, a „Zapamiętaj dla tego sprzedawcy” sprawi, że kolejne płatności w tym samym sklepie dostaną kategorię same. Pełna instrukcja: plik FINANSE.md. „Pobierz kategorie.txt” zapisuje aktualne nazwy kategorii do skopiowania.</p>
    <div class="row-btns"><button class="btn" data-act="dl-cats">Pobierz kategorie.txt</button><button class="btn primary" data-act="import-ap">Importuj wydatki.txt</button></div>
    ${SHORTCUT_FILE}
    <details><summary>Wklej wpisy ręcznie</summary><textarea id="ap-paste" rows="4" placeholder="2026-11-02T14:33:00+01:00;45,20 zł;Biedronka;Zakupy spożywcze;mBank Visa"></textarea><button class="btn" data-act="paste-ap">Dodaj wklejone</button></details></section>`;
}

function settingsBackup() {
  const size = Math.round(JSON.stringify(fin).length / 1024);
  const docs = fin.docs?.length ?? 0;
  const count = (n, ...forms) => `${n} ${plural(n, ...forms)}`;
  return `<section class="card"><h2>Kopia zapasowa</h2><p class="small muted">Dane są tylko w tej przeglądarce (${count(liveTx(fin).length, 'operacja', 'operacje', 'operacji')}, ${count(fin.accounts.length, 'konto', 'konta', 'kont')}, ${count(docs, 'dokument', 'dokumenty', 'dokumentów')}, ok. ${size} KB bez dokumentów). Rób kopię co jakiś czas i zapisuj ją w Plikach. Usunięcie danych witryny w ustawieniach Safari usunie też dziennik. Kopia zawiera także portfel GEM z drugiej zakładki (np. wpisy z IKE).</p>
    ${docs ? '<label class="check small"><input type="checkbox" id="bk-docs" checked> Dołącz dokumenty (plik będzie większy)</label>' : ''}
    <div class="row-btns"><button class="btn primary" data-act="backup">Eksportuj kopię (JSON)</button><button class="btn" data-act="restore">Wczytaj kopię…</button></div><input type="file" id="restore-file" accept="application/json,.json" hidden>
    <details class="danger"><summary>Usuń wszystkie dane dziennika</summary><p class="small">Tej operacji nie można cofnąć po zamknięciu powiadomienia. Najpierw wyeksportuj kopię.</p><button class="btn danger" data-act="wipe">Usuń dziennik…</button></details></section>
    <section class="card"><h2>Opcje aplikacji</h2><label class="field">Strona startowa (po otwarciu aplikacji z ekranu początkowego)<select id="start-page">${[['gem', 'GEM – sygnał'], ['finanse', 'Finanse – ten dziennik'], ['rynki', 'Rynki – przegląd']].map(([v, l]) => `<option value="${v}" ${startPageSetting() === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
  <label class="check" style="margin-top:14px"><input type="checkbox" id="cover-on" ${coverOn() ? 'checked' : ''}> Zakrywaj kwoty po włączeniu aplikacji</label>
  <p class="small muted">Majątek, salda, przychody i inwestycje pokażą się dopiero po dotknięciu oka u góry ekranu. Wydatki widać zawsze.</p></section>`;
}

// Strona startowa aplikacji – wspólne ustawienie z panelem GEM (index.html przekierowuje do dziennika).
function startPageSetting() {
  try {
    return localStorage.getItem('gem.start') || 'gem';
  } catch {
    return 'gem';
  }
}
document.addEventListener('change', (ev) => {
  if (ev.target?.id === 'cover-on') return coverSwitch(ev.target.checked);
  if (ev.target?.id !== 'start-page') return;
  try {
    localStorage.setItem('gem.start', ev.target.value);
    toast('Zapisano stronę startową.');
  } catch {
    toast('Nie udało się zapisać ustawienia w tej przeglądarce.');
  }
});

function viewSettings() {
  const seg = `<div class="seg small set-seg" style="margin-top:12px">${SET_TABS.map(([k, l]) => `<button data-set-tab="${k}" class="${ui.setTab === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  return `${seg}${{ kategorie: settingsCategories, import: settingsImport, dokumenty: settingsDocs, widzet: settingsWidget, applepay: settingsApplePay, kopia: settingsBackup }[ui.setTab]()}`;
}

function csvMapping() {
  const c = ui.csv;
  if (!c) return '';
  const header = c.rows[c.mapping.headerRow] ?? c.rows[0];
  const sel = (key, label, allowNone) => `<label class="field">${label}<select data-map="${key}">${allowNone ? `<option value="-1" ${c.mapping[key] === -1 ? 'selected' : ''}>— brak —</option>` : ''}${header.map((h, i) => `<option value="${i}" ${c.mapping[key] === i ? 'selected' : ''}>${esc(h || `kolumna ${i + 1}`)}</option>`).join('')}</select></label>`;
  const { txs, errors } = csvToTxs(c.rows, c.mapping, { accountId: c.accountId || null, fin });
  return `<p class="small">Plik: <b>${esc(c.name)}</b> · ${c.rows.length} wierszy · kodowanie ${esc(c.encoding)} · nagłówek w wierszu ${c.mapping.headerRow + 1}</p>
  <div class="two">${sel('date', 'Data')}${sel('amount', 'Kwota')}</div><div class="two">${sel('description', 'Opis', true)}${sel('counterparty', 'Kontrahent', true)}</div>
  <label class="field">Konto<select data-map="account"><option value="">— bez konta —</option>${fin.accounts.map((a) => `<option value="${esc(a.id)}" ${c.accountId === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>
  <label class="check small"><input type="checkbox" id="csv-keep" ${c.keepBalance ? 'checked' : ''}> Zachowaj obecne saldo konta (wyciąg zawiera operacje już ujęte w saldzie)</label>
  <p class="small muted">Podgląd (${txs.length} operacji${errors.length ? `, ${errors.length} pominiętych` : ''}):</p>
  <div>${txs.slice(0, 5).map((t) => txRow({ ...t, id: '' })).join('')}</div>
  <div class="row-btns"><button class="btn primary" data-act="import-csv" ${txs.length ? '' : 'disabled'}>Importuj ${txs.length} operacji</button><button class="btn ghost" data-act="cancel-csv">Anuluj</button></div>`;
}

// ---------- Render i nawigacja ----------
// Operacje mają dwa tryby: lista i kalendarz (jak w aplikacji Money Manager).
const txModeSwitch = () => `<div class="seg mode-seg tx-mode" role="tablist" aria-label="Widok operacji"><button data-tx-mode="lista" class="${ui.txMode === 'kalendarz' ? '' : 'on'}">Lista</button><button data-tx-mode="kalendarz" class="${ui.txMode === 'kalendarz' ? 'on' : ''}">Kalendarz</button></div>`;
const VIEWS = { przeglad: viewOverview, operacje: () => `${txModeSwitch()}${ui.txMode === 'kalendarz' ? viewCalendar() : viewTransactions()}`, majatek: viewWealth, konta: viewAccounts, stale: viewRecurring, ustawienia: viewSettings };

// ---------- Dymek z wydatkami (tabela porównania kategorii) ----------
const cmpPop = document.createElement('div');
cmpPop.id = 'cmp-pop';
cmpPop.className = 'pop';
cmpPop.setAttribute('role', 'dialog');
cmpPop.hidden = true;
document.body.append(cmpPop);
let cmpAnchor = null;

function hideCmpPop() {
  cmpPop.hidden = true;
  cmpAnchor?.setAttribute('aria-expanded', 'false');
  cmpAnchor = null;
}

// Wydatki kategorii (albo wszystkie) w miesiącu z tabeli, w poprzednim albo w pełnych miesiącach średniej (do 3).
function cmpExpenses(key, month) {
  const [catKey, col] = key.split('|');
  const cmp = compareMonth(fin, month, today());
  const before = previousDays(cmp, month);
  const avgFrom = cmp.avgFrom ?? shiftMonth(month, -1);
  const range = col === 'cur' ? monthBounds(month) : col === 'prev' ? before : { from: monthBounds(avgFrom).from, to: monthBounds(shiftMonth(month, -1)).to };
  const label = col === 'cur' ? monthLabel(month) : col === 'prev' ? before.label : avgFrom === shiftMonth(month, -1) ? monthLabel(avgFrom) : `${MONTHS[Number(avgFrom.slice(5, 7)) - 1]} – ${monthLabel(shiftMonth(month, -1))}`;
  const list = liveTx(fin)
    .filter((t) => t.type === 'wydatek' && t.date >= range.from && t.date <= range.to && (catKey === '_all' || (catKey === '_none' ? !t.categoryId : t.categoryId === catKey)))
    .sort(byNewest);
  const c = catKey === '_all' ? { emoji: '🧾', name: 'Wszystkie wydatki' } : catKey === '_none' ? NONE_CAT : cat(catKey) ?? NONE_CAT;
  return { list, label, col, c, total: list.reduce((s, t) => s + t.amount, 0), avgMonths: cmp.avgMonths || 1 };
}

function toggleCmpPop(btn, key) {
  if (cmpAnchor === btn && !cmpPop.hidden) return hideCmpPop();
  hideCmpPop();
  const { list, label, col, c, total, avgMonths } = cmpExpenses(key, ui.anchor.slice(0, 7));
  const avg = col === 'avg' ? ` · średnio ${zlOpen(total / avgMonths)} / mies.` : '';
  const shown = list.slice(0, 40);
  cmpPop.innerHTML = `<div class="pop-head"><div><b>${esc(c.emoji)} ${esc(c.name)}</b><small>${esc(label)} · ${list.length} ${plural(list.length, 'wydatek', 'wydatki', 'wydatków')} · ${esc(zlOpen(total))}${esc(avg)}</small></div><button type="button" class="pop-x" aria-label="Zamknij">×</button></div>
  <div class="pop-list">${shown.length ? shown.map(txRowDated).join('') : '<p class="muted small">Brak wydatków w tym okresie.</p>'}${list.length > shown.length ? `<p class="muted small">…i ${list.length - shown.length} więcej. Pełną listę zobaczysz w Operacjach.</p>` : ''}</div>`;
  cmpPop.hidden = false;
  cmpAnchor = btn;
  btn.setAttribute('aria-expanded', 'true');
  // Pozycja: pod kwotą, w granicach ekranu; strzałka wskazuje kliknięte pole.
  const r = btn.getBoundingClientRect();
  const width = Math.min(360, window.innerWidth - 16);
  const left = Math.max(8, Math.min(window.innerWidth - width - 8, r.left + r.width / 2 - width / 2));
  cmpPop.style.width = `${width}px`;
  cmpPop.style.left = `${left + window.scrollX}px`;
  cmpPop.style.top = `${r.bottom + window.scrollY + 8}px`;
  cmpPop.style.setProperty('--arrow-x', `${Math.max(14, Math.min(width - 14, r.left + r.width / 2 - left))}px`);
  const bottom = r.bottom + 8 + cmpPop.offsetHeight;
  if (bottom > window.innerHeight - 70) window.scrollBy({ top: Math.min(bottom - window.innerHeight + 80, r.top - 80), behavior: 'smooth' });
}

cmpPop.addEventListener('click', (ev) => {
  if (ev.target.closest('.pop-x')) return hideCmpPop();
  const e = ev.target.closest('[data-edit]');
  if (!e) return;
  const t = fin.txs.find((x) => x.id === e.dataset.edit);
  hideCmpPop();
  if (t) openTx(t);
});
document.addEventListener('click', (ev) => {
  if (!cmpPop.hidden && !cmpPop.contains(ev.target) && !ev.target.closest('[data-cmp]')) hideCmpPop();
});
document.addEventListener('keydown', (ev) => ev.key === 'Escape' && !cmpPop.hidden && hideCmpPop());
window.addEventListener('resize', () => !cmpPop.hidden && hideCmpPop());

function render() {
  hideCmpPop();
  renderDue = false;
  refreshGemValues();
  for (const b of $$('#fin-nav button')) b.classList.toggle('on', b.dataset.view === ui.view);
  const root = $('#fin-root');
  root.innerHTML = ui.inbox ? viewInbox() : VIEWS[ui.view]();
  for (const w of $$('.bars-wrap', root)) w.scrollLeft = w.scrollWidth;
}

function setView(v) {
  ui.view = v;
  ui.inbox = false;
  ui.notice = '';
  render();
  window.scrollTo({ top: 0 });
}

// Zapisuje stałe pozycje z automatem, których termin minął (przy otwarciu i po powrocie do aplikacji).
function runRecurring() {
  const before = fin.recurring.map((r) => r.nextDate).join();
  const known = new Set(fin.txs.map((t) => t.id));
  const r = processRecurring(fin, today(), { newId, market: MARKET });
  fin = r.fin;
  // Raty kredytów z automatycznym zapisem: kapitał jako przelew na kredyt, odsetki i opłaty jako wydatek.
  const l = processLoans(fin, today(), { newId, market: MARKET });
  fin = l.fin;
  // Obligacje skarbowe: odsetki (COI, ROR, DOR) i wykup z terminem do dziś – na konto wskazane przy obligacjach.
  const b = processBonds(fin, today(), { newId, market: MARKET });
  fin = b.fin;
  // Stały przelew na konto powiązane z portfelem GEM (np. IKE) to też wpłata w portfelu.
  const deposits = r.posted ? gemLoose().filter((g) => g.type !== 'dywidenda' && !known.has(g.finTxId)) : [];
  if (deposits.length) pushGemTxs(deposits);
  if (r.posted || l.posted || b.posted || fin.recurring.map((x) => x.nextDate).join() !== before) save();
  const parts = [];
  if (r.posted) parts.push(`${r.posted} ${plural(r.posted, 'stałą pozycję', 'stałe pozycje', 'stałych pozycji')}`);
  if (l.posted) parts.push(`${l.posted} ${plural(l.posted, 'ratę kredytu', 'raty kredytów', 'rat kredytów')}`);
  if (b.posted) parts.push(`${b.posted} ${plural(b.posted, 'wypłatę z obligacji', 'wypłaty z obligacji', 'wypłat z obligacji')}`);
  if (parts.length) toast(`Zapisano ${parts.join(' i ')} z terminem do dziś.`);
}

$('#fin-nav').addEventListener('click', (ev) => {
  const b = ev.target.closest('button[data-view]');
  if (!b) return;
  if (b.dataset.view === 'operacje') ui.account = '';
  setView(b.dataset.view);
});

function settle(recId, post) {
  const r = fin.recurring.find((x) => x.id === recId);
  if (!r) return;
  if (post) return openTx(null, { type: r.type, amount: r.amount, date: r.nextDate, accountId: r.accountId, toAccountId: r.toAccountId, categoryId: r.categoryId, merchant: r.title }, { recId });
  undoable(`Pominięto termin ${shortDate(r.nextDate)}: ${r.title}.`, () => {
    fin = settleRecurring(fin, recId, { post: false, newId });
  });
}

// ---------- Usuwanie (zawsze z potwierdzeniem i możliwością cofnięcia) ----------
function txSummary(t) {
  const cur = accountCurrency(fin, t.accountId);
  const amount = t.type === 'korekta' ? `${covered() ? '' : (t.accountAmount ?? t.amount) < 0 ? '−' : '+'}${money(Math.abs(t.accountAmount ?? t.amount), cur)}` : `${TYPE_SIGN[t.type]}${typeZl(t.type, t.amount)}`;
  const parts = [FIN_TYPES[t.type], amount, dayLabel(t.date), cat(t.categoryId)?.name, t.accountId ? accName(t.accountId) : ''].filter(Boolean);
  return `<p><b>${esc(t.merchant || cat(t.categoryId)?.name || FIN_TYPES[t.type])}</b><br>${esc(parts.join(' · '))}</p>`;
}

async function deleteTxFlow(id) {
  const t = fin.txs.find((x) => x.id === id);
  if (!t) return;
  closeDialog(TX);
  const docs = (fin.docs ?? []).filter((d) => d.txId === id).length;
  const res = await confirmAction({ title: 'Usunąć operację?', body: () => `${txSummary(t)}${docs ? `<p class="small muted">Dołączone dokumenty (${docs}) zostaną w zakładce Dokumenty.</p>` : ''}${t.gemTxId ? '<p class="small muted">Powiązana wpłata w portfelu GEM też zostanie usunięta.</p>' : ''}${t.loanId && !t.overpay ? '<p class="small muted">To rata kredytu zapisana automatycznie – nie zapisze się ponownie.</p>' : ''}`, ok: 'Usuń operację' });
  if (!res) return;
  undoable(
    'Usunięto operację.',
    () => {
      const x = fin.txs.find((y) => y.id === id);
      x.deleted = true;
      x.updatedAt = Date.now();
      fin.docs = (fin.docs ?? []).map((d) => (d.txId === id ? { ...d, txId: null } : d));
      if (x.gemTxId) {
        const list = gemTxsLoad();
        const g = list.find((y) => y.id === x.gemTxId);
        if (g) {
          Object.assign(g, { deleted: true, updatedAt: Date.now() });
          gemTxsSave(list);
        }
      }
      // Nadpłata usunięta z dziennika znika też z harmonogramu kredytu.
      if (x.overpay && x.loanId) {
        const loanAcc = acc(x.loanId);
        if (isLoan(loanAcc)) loanAcc.loan.overpayments = (loanAcc.loan.overpayments ?? []).filter((o) => o.txId !== x.id);
      }
    },
    { gem: Boolean(t.gemTxId) },
  );
}

async function deleteAccountFlow(id) {
  const a = acc(id);
  if (!a) return;
  const txCount = fin.txs.filter((t) => !t.deleted && (t.accountId === id || t.toAccountId === id)).length;
  const recCount = fin.recurring.filter((r) => r.accountId === id || r.toAccountId === id).length;
  const targets = fin.accounts.filter((x) => x.id !== id && !x.archived && (x.currency || 'PLN') === (a.currency || 'PLN'));
  const extra =
    txCount || recCount
      ? `<p class="small">Konto ma ${txCount} ${plural(txCount, 'operację', 'operacje', 'operacji')}${recCount ? ` i ${recCount} ${plural(recCount, 'stałą pozycję', 'stałe pozycje', 'stałych pozycji')}` : ''}. Co z nimi zrobić?</p>
        ${targets.length ? `<label class="check opt"><input type="radio" name="mode" value="move" checked> <span>Przenieś na konto:<select name="moveTo">${targets.map((x) => `<option value="${esc(x.id)}">${esc(accIcon(x))} ${esc(x.name)}</option>`).join('')}</select></span></label><label class="check small sub"><input type="checkbox" name="keep" checked> <span>Zachowaj obecne saldo konta docelowego (gdy to ten sam rachunek wpisany dwa razy)</span></label>` : ''}
        <label class="check opt"><input type="radio" name="mode" value="delete" ${targets.length ? '' : 'checked'}> <span>Usuń je razem z kontem. Przelewy z innymi kontami zostaną (bez tego konta), więc salda pozostałych kont się nie zmienią.</span></label>`
      : '<p class="small">Konto nie ma operacji.</p>';
  closeDialog(ACC);
  const res = await confirmAction({ title: `Usunąć konto „${a.name}”?`, extra, ack: 'Tak, chcę usunąć to konto', ok: 'Usuń konto' });
  if (!res) return;
  const moveTo = res.mode === 'move' ? res.moveTo : null;
  undoable(`Usunięto konto ${a.name}.`, () => {
    fin = deleteAccount(fin, id, { moveTo, keepTargetBalance: res.keep === 'on' });
  });
}

async function deleteCategoryFlow(id) {
  const c = cat(id);
  if (!c) return;
  const n = liveTx(fin).filter((t) => t.categoryId === id).length;
  const others = fin.categories.filter((x) => x.id !== id && x.kind === c.kind && !x.archived);
  const extra = n
    ? `<p class="small">Kategoria ma ${n} ${plural(n, 'operację', 'operacje', 'operacji')}.</p><label class="field">Przenieś je do<select name="moveTo"><option value="">❓ Do przypisania</option>${others.map((x) => `<option value="${esc(x.id)}">${esc(x.emoji)} ${esc(x.name)}</option>`).join('')}</select></label>`
    : '<p class="small">Kategoria nie ma operacji.</p>';
  const res = await confirmAction({ title: `Usunąć kategorię „${c.name}”?`, extra, ok: 'Usuń kategorię' });
  if (!res) return;
  undoable(`Usunięto kategorię ${c.name}.`, () => {
    fin = deleteCategory(fin, id, { moveTo: res.moveTo || null });
  });
}

async function deleteDocFlow(id) {
  const d = (fin.docs ?? []).find((x) => x.id === id);
  if (!d) return;
  const res = await confirmAction({ title: 'Usunąć dokument?', body: `<p><b>${esc(d.name)}</b><br>${esc(DOC_KINDS[d.kind] ?? 'Dokument')} · ${esc(shortDate(d.date ?? today(), true))}</p>`, ok: 'Usuń dokument' });
  if (!res) return;
  undoable('Usunięto dokument.', () => {
    fin.docs = fin.docs.filter((x) => x.id !== id);
  });
}

// ---------- Zdarzenia w głównym widoku ----------
$('#fin-root').addEventListener('click', async (ev) => {
  const b = ev.target.closest('button');
  if (!b || b.disabled) return;
  const d = b.dataset;
  if (d.view) return setView(d.view);
  if (d.goto) {
    ui.setTab = d.goto;
    return setView('ustawienia');
  }
  if (d.setTab) {
    ui.setTab = d.setTab;
    return render();
  }
  if (d.period) {
    ui.period = d.period;
    ui.openCat = null;
    return render();
  }
  if (d.shift) {
    ui.anchor = shiftPeriod(ui.period, ui.anchor, Number(d.shift));
    ui.openCat = null;
    return render();
  }
  if (d.kind) {
    ui.kind = d.kind;
    ui.openCat = null;
    return render();
  }
  if (d.worthRange !== undefined) {
    ui.worthRange = Number(d.worthRange);
    return render();
  }
  if (d.worthMode) {
    ui.worthMode = d.worthMode;
    return render();
  }
  if (d.dayRange !== undefined) {
    ui.dayRange = Number(d.dayRange);
    return render();
  }
  if (d.dayMode) {
    ui.dayMode = d.dayMode;
    return render();
  }
  if (d.fcYears) {
    ui.fcYears = Number(d.fcYears);
    return render();
  }
  if (d.fcReset) {
    fin.forecast = fin.forecast?.real === false ? { real: false } : {};
    save();
    return render();
  }
  if (d.txMode) {
    ui.txMode = d.txMode;
    return render();
  }
  if (d.openCat) {
    ui.openCat = ui.openCat === d.openCat ? null : d.openCat;
    return render();
  }
  if (d.catAll) {
    Object.assign(ui, { category: d.catAll, account: '', type: '', q: '', txMode: 'lista' });
    return setView('operacje');
  }
  if (d.calShift) return shiftCal(Number(d.calShift));
  if (d.day) {
    ui.calDay = d.day;
    render();
    $('.day-panel')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    return;
  }
  if (d.edit) {
    const t = fin.txs.find((x) => x.id === d.edit);
    return t && openTx(t);
  }
  if (d.cmp) return toggleCmpPop(b, d.cmp);
  if (d.assign) {
    const t = fin.txs.find((x) => x.id === d.assign);
    const remember = $(`[data-remember="${CSS.escape(d.assign)}"]`)?.checked;
    t.categoryId = d.cat;
    delete t.catAuto;
    t.updatedAt = Date.now();
    if (remember && t.merchant) {
      const pattern = rulePatternFor(t.merchant);
      if (!fin.rules.some((r) => r.pattern.toLowerCase() === pattern.toLowerCase())) fin.rules.push({ id: newId(), pattern, categoryId: d.cat });
      for (const o of liveTx(fin)) if (!o.categoryId && o.type === t.type && o.merchant && applyRules(o.merchant, [{ pattern, categoryId: d.cat }])) o.categoryId = d.cat;
    }
    save();
    return render();
  }
  if (d.assignCard) {
    const select = $$('[data-card-select]').find((s) => s.dataset.cardSelect === d.assignCard);
    const a = acc(select?.value);
    if (!a) return;
    a.cards = [...new Set([...(a.cards ?? []), d.assignCard])];
    let n = 0;
    for (const t of fin.txs) {
      if (t.deleted || !t.card || t.accountId || !accountForCard([a], t.card)) continue;
      t.accountId = a.id;
      localizeTx(t);
      n++;
    }
    save();
    toast(`Karta „${d.assignCard}” przypisana do konta ${a.name} (${n} ${plural(n, 'płatność', 'płatności', 'płatności')}).`);
    return render();
  }
  if (d.repay) return openRepay(d.repay);
  if (d.lots) return openLots(d.lots);
  if (d.broker) return openBroker(d.broker);
  if (d.loan) return openLoan(d.loan);
  if (d.planNew) return openPlan(d.planNew, null);
  if (d.planEdit) return openPlan(...d.planEdit.split('|'));
  if (d.planPay) {
    const [accId, planId, due] = d.planPay.split('|');
    return openPlanPay(accId, planId, due || null);
  }
  if (d.planSkip) {
    const [accId, planId] = d.planSkip.split('|');
    return undoable('Pominięto wpłatę do planu (termin przesunięty na kolejny miesiąc).', () => {
      fin = advancePlan(fin, accId, planId);
    });
  }
  // Naprawa wpłat do planów: zakup z wolnej gotówki zamiast drugiego przelewu, usunięcie duplikatu.
  if (d.planFix) {
    const list = planDoubleCharges(fin);
    if (!list.length) return render();
    const back = list.reduce((s, x) => s + x.back, 0);
    return undoable(`Naprawiono ${list.length} ${plural(list.length, 'wpłatę', 'wpłaty', 'wpłat')}: kupione z wolnej gotówki, zwrot ${money(back, acc(list[0].fromId)?.currency)}.`, () => {
      for (const x of list) fin = planEntryToCash(fin, x.accountId, x.planId, x.entryId, { market: MARKET, newId });
    });
  }
  if (d.planFixOk) {
    return undoable('Oznaczono wpłaty jako poprawne.', () => {
      for (const x of planDoubleCharges(fin)) fin = markPlanEntryOk(fin, x.accountId, x.planId, x.entryId, 'double');
    });
  }
  if (d.widgetLine) return copyForShortcut(widgetLine(accName(d.widgetLine)), 'Skopiowano wzór. W Skrótach zamień DATA, KWOTA i KATEGORIA na zmienne.');
  if (d.planExtFix) {
    const found = planExternalDoubles(fin).find((x) => `${x.accountId}|${x.planId}|${x.entryId}` === d.planExtFix);
    if (!found) return render();
    return undoable('Naprawiono: wpłata liczy się teraz raz.', () => {
      fin = fixPlanExternalDouble(fin, found, { market: MARKET, newId });
    });
  }
  if (d.planExtOk) {
    const [accId, planId, entryId] = d.planExtOk.split('|');
    return undoable('Oznaczono wpłatę jako poprawną.', () => {
      fin = markPlanEntryOk(fin, accId, planId, entryId, 'double');
    });
  }
  if (d.planCash) {
    const [accId, planId, entryId] = d.planCash.split('|');
    return undoable('Wpłata kupiona z wolnej gotówki – jej przelew usunięty.', () => {
      fin = planEntryToCash(fin, accId, planId, entryId, { market: MARKET, newId });
    });
  }
  if (d.planDel) return deletePlanEntryFlow(d.planDel);
  if (d.planCashbuy) {
    const [accId, planId] = d.planCashbuy.split('|');
    return openPlanPay(accId, planId, null, { amount: round2(Math.max(0, freeCash(acc(accId)))), fromId: accId });
  }
  if (d.planDupOk) {
    const [accId, planId, xId, yId] = d.planDupOk.split('|');
    return undoable('Oznaczono jako dwie różne wpłaty.', () => {
      fin = markPlanEntryOk(fin, accId, planId, xId, 'dup', yId);
    });
  }
  if (d.goalNew) return openGoal(null);
  if (d.goalEdit) return openGoal(d.goalEdit);
  if (d.lendBack) {
    const a = acc(d.lendBack);
    const owed = Math.max(0, balances(fin)[a.id] ?? 0);
    const to = fin.accounts.find((x) => x.id === defaultAccount('przelew') && x.id !== a.id)?.id;
    return openTx(null, { type: 'przelew', accountId: a.id, toAccountId: to, merchant: `Zwrot pożyczki – ${lentWho(a.name)}`, amount: owed > 0.004 ? round2(owed) : undefined });
  }
  if (d.lendMore) {
    const a = acc(d.lendMore);
    const from = fin.accounts.find((x) => x.id === defaultAccount('przelew') && x.id !== a.id)?.id;
    return openTx(null, { type: 'przelew', accountId: from, toAccountId: a.id, merchant: `Pożyczka – ${lentWho(a.name)}` });
  }
  if (d.loanSync) return syncLoanBalance(d.loanSync);
  if (d.gemPay) {
    const a = acc(d.gemPay);
    return openTx(null, { type: 'przelew', toAccountId: a.id, accountId: defaultAccount('przelew'), merchant: `Wpłata na ${a.gemAccount === 'ZWYKLE' ? 'konto inwestycyjne' : a.gemAccount}` });
  }
  if (d.gemLink) return linkGemTxs(d.gemLink);
  if (d.gemPush) {
    const list = gemLoose(d.gemPush);
    return undoable(`Dopisano do portfela GEM: ${list.length} ${plural(list.length, 'operacja', 'operacje', 'operacji')}.`, () => pushGemTxs(list), { gem: true });
  }
  if (d.editRec?.startsWith('loan:')) return openLoan(d.editRec.slice(5));
  if (d.history) {
    Object.assign(ui, { account: d.history, category: '', type: '', q: '', txMode: 'lista' });
    return setView('operacje');
  }
  if (d.editAcc) return openAccount(d.editAcc);
  if (d.editRec) return openRecurring(d.editRec);
  if (d.settle) return settle(d.settle, d.post === '1');
  if (d.docOpen) return openDoc(d.docOpen);
  if (d.docShare) return shareDoc(d.docShare);
  if (d.docDel) return deleteDocFlow(d.docDel);
  if (d.archiveCat) {
    const c = cat(d.archiveCat);
    c.archived = !c.archived || undefined;
    save();
    return render();
  }
  if (d.delCat) return deleteCategoryFlow(d.delCat);
  if (d.delRule) {
    fin.rules = fin.rules.filter((r) => r.id !== d.delRule);
    save();
    return render();
  }
  const addDate = ui.period === 'dzien' ? ui.anchor : today();
  switch (d.act) {
    case 'add-exp':
      return openTx(null, { type: 'wydatek', date: addDate });
    case 'add-inc':
      return openTx(null, { type: 'przychod', date: addDate });
    case 'add-tx':
      return openTx(null, { accountId: ui.account || undefined });
    case 'add-day':
      return openTx(null, { date: ui.calDay || today() });
    case 'refresh':
      return refreshLive?.({ manual: true });
    case 'transfer':
      return openTx(null, { type: 'przelew' });
    case 'add-acc':
      return openAccount(null);
    case 'add-rec':
      return openRecurring(null);
    case 'add-salary':
      return openRecurring(null, { ...salaryFromHistory(fin, today()), type: 'przychod', auto: false }); // z potwierdzeniem: kwota i dzień wypłaty bywają różne
    case 'period-today':
      ui.anchor = today();
      return render();
    case 'cal-today':
      ui.calMonth = today().slice(0, 7);
      ui.calDay = today();
      return render();
    case 'clear-acc':
      ui.account = '';
      return render();
    case 'inbox':
      ui.inbox = true;
      render();
      return window.scrollTo({ top: 0 });
    case 'inbox-close':
      ui.inbox = false;
      return render();
    case 'more':
      ui.limit += 200;
      return render();
    case 'export-csv': {
      const rows = filteredTxs().map((t) => [t.date, t.time ?? '', FIN_TYPES[t.type], t.type === 'wydatek' ? -t.amount : t.amount, cat(t.categoryId)?.name ?? '', t.accountId ? accName(t.accountId) : '', t.type === 'przelew' ? accName(t.toAccountId) : '', t.merchant ?? '', t.note ?? '']);
      const csv = [['data', 'godzina', 'typ', 'kwota (zł)', 'kategoria', 'konto', 'na konto', 'opis', 'notatka'], ...rows].map((r) => r.map((c) => (typeof c === 'number' ? String(c).replace('.', ',') : /[;"\n]/.test(c) ? `"${String(c).replace(/"/g, '""')}"` : c)).join(';')).join('\n');
      return download(`operacje-${today()}.csv`, `﻿${csv}`, 'text/csv');
    }
    case 'dl-cats':
      return download('kategorie.txt', shortcutCategoriesText(fin), 'text/plain');
    case 'copy-widget-cats':
      return copyForShortcut(widgetCategoriesText(fin), 'Skopiowano kategorie. Wklej je w Skrótach w czynności Tekst.');
    case 'import-ap':
      return $('#ap-file').click();
    case 'paste-ap':
      return importShortcutText($('#ap-paste').value, 'wklejonego tekstu');
    case 'pick-csv':
      return $('#csv-file').click();
    case 'cancel-csv':
      ui.csv = null;
      return render();
    case 'import-csv': {
      const id = ui.csv.accountId;
      const before = id ? balances(fin)[id] : null;
      const { txs } = csvToTxs(ui.csv.rows, ui.csv.mapping, { accountId: id || null, fin });
      const r = mergeImported(fin, txs.map(localizeTx), { newId });
      const keep = ui.csv.keepBalance;
      ui.csv = null;
      return undoable(`Dodano ${r.added} operacji${r.skipped ? `, pominięto ${r.skipped} duplikatów${r.crossSource ? ` (w tym ${r.crossSource} zapisanych już z Apple Pay)` : ''}` : ''}.`, () => {
        fin = r.fin;
        if (id && keep) setBalance(fin, id, before);
      });
    }
    case 'pick-mm':
      return $('#mm-file').click();
    case 'cancel-mm':
      ui.mm = null;
      return render();
    case 'mm-reset': {
      const res = await confirmAction({ title: 'Usunąć poprzedni import?', body: '<p>Z dziennika znikną operacje, konta i kategorie z poprzedniego importu Money Managera. Twoje konta i operacje wpisane ręcznie zostaną. Potem dokończysz nowy import z połączeniem kont.</p>', ack: 'Rozumiem', ok: 'Usuń poprzedni import' });
      if (!res) return;
      return undoable('Usunięto poprzedni import.', () => {
        fin = removeMmImport(fin).fin;
        if (ui.mm?.snap) ui.mm.plan = suggestMmMapping(ui.mm.snap, fin, { today: today() });
      });
    }
    case 'mm-undo': {
      const n = fin.txs.filter((t) => t.source === 'mm' && !t.deleted).length;
      const res = await confirmAction({ title: 'Usunąć dane z importu Money Managera?', body: `<p>Znikną ${n} ${plural(n, 'operacja', 'operacje', 'operacji')} z importu, stałe pozycje z Money Managera oraz konta i kategorie, które powstały przy imporcie (o ile nie mają Twoich operacji). Konta połączone z Twoimi wrócą do sald sprzed importu. Operacje wpisane ręcznie zostaną.</p>`, ack: 'Tak, usuń dane z importu', ok: 'Usuń import' });
      if (!res) return;
      return undoable('Usunięto dane z importu Money Managera.', () => {
        fin = removeMmImport(fin).fin;
      });
    }
    case 'import-mm': {
      const { fin: next, report } = mmToFinance(ui.mm.snap, fin, { newId, plan: ui.mm.plan, market: MARKET, today: today() });
      const snapshot = JSON.stringify(fin);
      fin = next;
      save();
      ui.mm = null;
      const parts = [`dodano ${report.added} ${plural(report.added, 'operację', 'operacje', 'operacji')}`];
      if (report.corrections) parts.push(`w tym ${report.corrections} ${plural(report.corrections, 'korekta', 'korekty', 'korekt')} salda (poza wydatkami i przychodami)`);
      if (report.duplicates) parts.push(`pominięto ${report.duplicates} już zapisanych`);
      if (report.updated) parts.push(`zaktualizowano ${report.updated}`);
      if (report.removed) parts.push(`usunięto ${report.removed}`);
      if (report.accounts) parts.push(`nowe konta: ${report.accounts}`);
      if (report.categories) parts.push(`nowe kategorie: ${report.categories}`);
      if (report.recurring) parts.push(`stałe płatności: ${report.recurring}`);
      let notice = `Import z Money Managera: ${parts.join(', ')}.`;
      if (report.uncategorized) notice += ` ${report.uncategorized} ${plural(report.uncategorized, 'operacja czeka', 'operacje czekają', 'operacji czeka')} na kategorię.`;
      setView('przeglad');
      ui.notice = notice;
      render();
      return showUndo('Zaimportowano dane z Money Managera.', snapshot);
    }
    case 'backup': {
      const data = backupData(fin, gemTxsLoad());
      if ($('#bk-docs')?.checked && fin.docs?.length) {
        data.docsData = {};
        for (const doc of fin.docs) {
          const rec = await getDoc(doc.id).catch(() => null);
          if (!rec) continue;
          const bytes = new Uint8Array(rec.data);
          let bin = '';
          for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
          data.docsData[doc.id] = { name: rec.name, type: rec.type, data: btoa(bin) };
        }
      }
      return download(`dziennik-finansowy-${today()}.json`, JSON.stringify(data), 'application/json');
    }
    case 'restore':
      return $('#restore-file').click();
    case 'wipe': {
      const res = await confirmAction({ title: 'Usunąć cały dziennik?', body: '<p>Znikną wszystkie konta, operacje, kategorie, stałe pozycje i dokumenty z tego urządzenia. Portfel GEM z drugiej zakładki zostanie.</p>', ack: 'Rozumiem, że usuwam wszystkie dane dziennika', ok: 'Usuń wszystko' });
      if (!res) return;
      undoable('Dziennik wyczyszczony.', () => {
        fin = emptyFinance();
      });
      return setView('przeglad');
    }
    default:
  }
});

$('#fin-root').addEventListener('change', async (ev) => {
  const el = ev.target;
  if (el.dataset.fc) {
    // Założenie prognozy wpisane ręcznie; puste pole wraca do wartości wyliczonej z historii.
    const limits = { saved: [-1e6, 1e6], invested: [0, 1e6], returnPct: [-20, 30], inflationPct: [0, 20] }[el.dataset.fc];
    const v = parseAmount(el.value);
    const next = { ...(fin.forecast ?? {}) };
    if (!limits || el.value.trim() === '' || !Number.isFinite(v)) delete next[el.dataset.fc];
    else next[el.dataset.fc] = Math.min(limits[1], Math.max(limits[0], v));
    fin.forecast = next;
    save();
    return render();
  }
  if (el.dataset.fcGoals !== undefined) {
    fin.forecast = { ...(fin.forecast ?? {}), goals: el.checked };
    save();
    return render();
  }
  if (el.dataset.fcReal !== undefined) {
    fin.forecast = { ...(fin.forecast ?? {}), real: el.checked };
    save();
    return render();
  }
  if (el.id === 'f-account') ui.account = el.value;
  else if (el.id === 'f-category') ui.category = el.value;
  else if (el.id === 'f-type') ui.type = el.value;
  else if (el.id === 'p-from') ui.from = el.value || ui.from;
  else if (el.id === 'p-to') ui.to = el.value || ui.to;
  else if (el.id === 'csv-keep') {
    ui.csv.keepBalance = el.checked;
    return;
  } else if (el.dataset.mmAcc) {
    ui.mm.plan.accounts.find((r) => r.uid === el.dataset.mmAcc).choice = el.value;
  } else if (el.dataset.mmCat) {
    ui.mm.plan.categories.find((r) => r.uid === el.dataset.mmCat).choice = el.value;
    return;
  } else if (el.dataset.mmRec !== undefined) {
    ui.mm.plan.recurring[Number(el.dataset.mmRec)].include = el.checked;
    return;
  } else if (el.id === 'mm-setbal') {
    ui.mm.plan.setBalances = el.checked;
    return;
  } else if (el.dataset.map) {
    if (el.dataset.map === 'account') ui.csv.accountId = el.value;
    else ui.csv.mapping[el.dataset.map] = Number(el.value);
    $('#csv-map').innerHTML = csvMapping();
    return;
  } else if (el.closest('[data-cat-row]')) {
    const c = cat(el.closest('[data-cat-row]').dataset.catRow);
    if (el.name === 'budget') c.budget = el.value.trim() === '' ? null : Math.abs(parseAmount(el.value)) || null;
    else if (el.name) c[el.name] = el.value.trim() || c[el.name];
    save();
    return;
  } else if (el.id === 'ap-file' && el.files[0]) {
    return importShortcutText(await el.files[0].text(), el.files[0].name);
  } else if (el.id === 'csv-file' && el.files[0]) {
    const f = el.files[0];
    const buf = await f.arrayBuffer();
    let text;
    let encoding = 'UTF-8';
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(buf);
    } catch {
      text = new TextDecoder('windows-1250').decode(buf);
      encoding = 'Windows-1250';
    }
    const { rows } = parseCsv(text.replace(/^﻿/, ''));
    ui.csv = { name: f.name, rows, mapping: guessMapping(rows), accountId: activeAccounts()[0]?.id ?? '', encoding, keepBalance: true };
    if (ui.csv.mapping.headerRow < 0) ui.csv.mapping.headerRow = 0;
    $('#csv-map').innerHTML = csvMapping();
    return;
  } else if (el.id === 'mm-file' && el.files[0]) {
    const f = el.files[0];
    try {
      const snap = await readMmBackup(await f.arrayBuffer());
      ui.mm = { name: f.name, snap, plan: suggestMmMapping(snap, fin, { today: today() }) };
    } catch (err) {
      ui.mm = { name: f.name, error: err.message };
    }
  } else if (el.id === 'restore-file' && el.files[0]) {
    const file = el.files[0];
    el.value = '';
    let copy;
    try {
      copy = readBackup(JSON.parse(await file.text()));
    } catch (err) {
      return toast(`Nie udało się wczytać kopii: ${err.message}`, 6000);
    }
    const gemCount = copy.gemTxs.filter((t) => !t.deleted).length;
    const res = await confirmAction({ title: 'Wczytać kopię zapasową?', body: `<p>Kopia z pliku <b>${esc(file.name)}</b> (${liveTx(copy.fin).length} operacji) zastąpi wszystkie obecne dane dziennika na tym urządzeniu.</p><p class="small muted">${gemCount ? `Wpisy portfela GEM z kopii (${gemCount}) dołączą do obecnych, bez powtórzeń.` : 'W tej kopii nie ma portfela GEM – jego wpisy na tym urządzeniu zostają bez zmian.'}</p>`, ack: 'Rozumiem, że obecne dane zostaną zastąpione', ok: 'Wczytaj kopię', danger: false });
    if (!res) return;
    for (const [id, f] of Object.entries(copy.docsData)) {
      try {
        const bytes = Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0));
        await docStore('readwrite', (s) => s.put({ name: f.name, type: f.type, data: bytes.buffer }, id));
      } catch {
        // pojedynczy dokument nie do odtworzenia – reszta kopii i tak się wczyta
      }
    }
    undoable(
      `Wczytano kopię: ${liveTx(copy.fin).length} operacji.`,
      () => {
        fin = copy.fin;
        if (copy.gemTxs.length) gemTxsSave(mergeTransactions(gemTxsLoad(), copy.gemTxs));
      },
      { gem: true },
    );
    return setView('przeglad');
  } else return;
  render();
});

$('#fin-root').addEventListener('input', (ev) => {
  if (ev.target.id !== 'f-q') return;
  ui.q = ev.target.value;
  clearTimeout(ui.qt);
  ui.qt = setTimeout(() => {
    render();
    const q = $('#f-q');
    q.focus();
    q.setSelectionRange(q.value.length, q.value.length);
  }, 250);
});

$('#fin-root').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const f = ev.target;
  if (f.id === 'doc-form') {
    const file = f.elements.file.files[0];
    if (!file) return toast('Wybierz plik.');
    const doc = await saveDocFile(file, { kind: f.elements.kind.value, date: f.elements.date.value || today(), buffer: await file.arrayBuffer() });
    if (!doc) return;
    save();
    toast(`Zapisano dokument: ${doc.name}.`);
    return render();
  }
  const data = Object.fromEntries(new FormData(f));
  if (f.id === 'add-cat') {
    if (!data.name.trim()) return;
    fin.categories.push({ id: newId(), name: data.name.trim(), emoji: data.emoji || '🏷️', kind: data.kind, color: nextColor(fin.categories.length), budget: null });
  } else if (f.id === 'add-rule') {
    if (!data.pattern.trim()) return;
    fin.rules.push({ id: newId(), pattern: data.pattern.trim(), categoryId: data.categoryId });
  } else return;
  save();
  render();
});

// Przesunięcie palcem po kalendarzu zmienia miesiąc.
let swipe = null;
$('#fin-root').addEventListener('touchstart', (ev) => (swipe = ev.target.closest('#cal-grid') ? { x: ev.touches[0].clientX, y: ev.touches[0].clientY } : null), { passive: true });
$('#fin-root').addEventListener(
  'touchend',
  (ev) => {
    if (!swipe) return;
    const dx = ev.changedTouches[0].clientX - swipe.x;
    const dy = ev.changedTouches[0].clientY - swipe.y;
    swipe = null;
    if (Math.abs(dx) > 60 && Math.abs(dy) < 40) shiftCal(dx < 0 ? 1 : -1);
  },
  { passive: true },
);

// Tekst do wklejenia w Skrótach. Kto kopiuje, ten ustawia widżet – od tej chwili przycisk importu jest też w Przeglądzie.
async function copyForShortcut(text, done) {
  if (!fin.widget) {
    fin.widget = true;
    save();
  }
  try {
    await navigator.clipboard.writeText(text);
    toast(done, 5000);
  } catch {
    confirmAction({ title: 'Skopiuj tekst', body: `<textarea rows="8" readonly>${esc(text)}</textarea><p class="small muted">Przeglądarka nie pozwoliła skopiować tekstu. Przytrzymaj go i wybierz „Zaznacz wszystko”, a potem „Kopiuj”.</p>`, ok: 'Gotowe', danger: false });
  }
}

function importShortcutText(text, source) {
  const { txs, errors, lines } = parseShortcutLog(text, fin);
  for (const t of txs) if (t.source === 'widzet' && !t.accountId && !t.card) t.accountId = defaultAccount('wydatek') || null; // wiersz bez konta
  const r = mergeImported(fin, txs.map(localizeTx), { newId });
  const fresh = r.added ? r.fin.txs.slice(-r.added) : [];
  fin = r.fin;
  // Diagnostyka ostatniego importu (Więcej → Apple Pay): ile wierszy, co dodano, co uzupełniono, jakie błędy.
  fin.applePay = { lastImport: Date.now(), lastAdded: r.added, lastUpdated: r.updated, lastRemoved: r.removed, lastLines: lines, errorCount: errors.length, lastErrors: errors.slice(0, 5) };
  save();
  const unmapped = unmappedCards();
  const parts = [`dodano ${r.added}`];
  if (r.updated) parts.push(`uzupełniono kategorię w ${r.updated}`);
  if (r.removed) parts.push(`usunięto ${r.removed} oznaczonych „Pomiń”`);
  if (r.skipped) parts.push(`pominięto ${r.skipped} wczytanych wcześniej`);
  if (errors.length) parts.push(`${errors.length} ${plural(errors.length, 'wiersz', 'wiersze', 'wierszy')} z błędem (szczegóły: Więcej → Widżet)`);
  toast(`Z ${source}: ${parts.join(', ')}.${unmapped.length ? ' Wybierz konta dla nowych nazw (Przegląd).' : ''}`, 7000);
  if (fresh.some((t) => !t.categoryId)) ui.inbox = true;
  else if (unmapped.length) ui.view = 'przeglad';
  render();
}

// ---------- Okna: kategorie i konta ----------
function catGrid(kind, selected) {
  return pickCategories(fin, kind, selected)
    .map((c) => `<button type="button" class="cat-pick ${c.id === selected ? 'on' : ''}" style="--c:${esc(c.color)}" data-pick="${esc(c.id)}">${esc(c.emoji)} ${esc(c.name)}</button>`)
    .join('');
}
const setRadio = (f, value) => {
  for (const r of f.elements.type) r.checked = r.value === value;
};
const amountOf = (input) => round2(Math.abs(parseAmount(input.value)));

// ---------- Okno operacji: wydatek, przychód, przelew, korekta salda; waluty i dokumenty ----------
const TX = $('#fin-dialog');
const txForm = $('form', TX);
let txDocs = { pending: [], existing: [] };

function openTx(t, prefill = {}, { recId = '' } = {}) {
  const f = txForm;
  const p = Object.fromEntries(Object.entries(prefill).filter(([, v]) => v !== undefined && v !== null && v !== ''));
  const type = t?.type ?? p.type ?? 'wydatek';
  const tx = t ?? { type, date: today(), accountId: defaultAccount(type), categoryId: null, ...p };
  f.dataset.id = t?.id ?? '';
  f.dataset.cat = tx.categoryId ?? '';
  f.dataset.rec = recId;
  f.dataset.korekta = tx.type === 'korekta' ? '1' : '';
  f.dataset.toTouched = t?.toAmount !== undefined ? '1' : '';
  $('#fd-title').textContent = tx.type === 'korekta' ? 'Korekta salda' : t ? 'Edytuj operację' : recId ? 'Zapisz stałą pozycję' : 'Nowa operacja';
  setRadio(f, tx.type === 'korekta' ? 'wydatek' : tx.type);
  f.elements.amount.value = fmtInput(tx.accountAmount ?? tx.amount);
  f.elements.toAmount.value = tx.toAmount !== undefined ? fmtInput(tx.toAmount) : '';
  f.elements.date.value = tx.date;
  f.elements.merchant.value = tx.merchant ?? '';
  f.elements.note.value = tx.note ?? '';
  if (tx.source === 'obligacje') f.elements.note.dataset.amount = '1'; // „Brutto … zł, podatek … zł” – zakrywane jak kwota
  else delete f.elements.note.dataset.amount;
  fillAccounts(f.elements.accountId, tx.accountId, accountOptions);
  fillAccounts(f.elements.toAccountId, tx.toAccountId, accountOptions);
  f.elements.repeat.value = '';
  f.elements.remember.checked = false;
  f.dataset.gemTouched = '';
  $('#fd-delete').hidden = !t;
  $('#fd-errors').textContent = '';
  txDocs = { pending: [], existing: t ? (fin.docs ?? []).filter((d) => d.txId === t.id) : [] };
  syncTxForm();
  dialogOpen(TX, !t && !f.elements.amount.value ? f.elements.amount : null); // nowa operacja: kursor od razu w kwocie
}

function syncTxForm() {
  const f = txForm;
  const korekta = f.dataset.korekta === '1';
  const type = korekta ? 'korekta' : f.elements.type.value;
  f.dataset.type = type;
  openField(f.elements.amount, type === 'wydatek');
  if (f.dataset.cat && cat(f.dataset.cat)?.kind !== type) f.dataset.cat = '';
  if (!f.dataset.id && !f.dataset.rec && !korekta) $('#fd-title').textContent = { wydatek: 'Nowy wydatek', przychod: 'Nowy przychód', przelew: 'Nowy przelew' }[type];
  $('#fd-types').hidden = korekta;
  $('#fd-korekta').hidden = !korekta;
  $('#fd-cats').innerHTML = isFlow({ type }) ? catGrid(type, f.dataset.cat) : '';
  $('#fd-cats-wrap').hidden = !isFlow({ type });
  $('#fd-to').hidden = type !== 'przelew';
  $('#fd-acc-label').textContent = type === 'przelew' ? 'Z konta' : 'Konto';
  $('#fd-remember').hidden = !isFlow({ type });
  $('#fd-repeat').hidden = Boolean(f.dataset.id || f.dataset.rec) || korekta;
  const a = acc(f.elements.accountId.value);
  const to = acc(f.elements.toAccountId.value);
  const hint =
    type === 'wydatek' && isCard(a)
      ? '💳 Wydatek kartą kredytową zwiększy jej zadłużenie.'
      : type === 'przelew' && isCard(to)
        ? '💳 To spłata karty: jej zadłużenie zmniejszy się o tę kwotę, a nie jest to wydatek.'
        : type === 'przychod' && isCard(a)
          ? '💳 Wpływ na kartę kredytową (np. zwrot) zmniejszy jej zadłużenie.'
          : '';
  $('#fd-hint').textContent = hint;
  $('#fd-hint').hidden = !hint;
  // Przelew na konto powiązane z portfelem GEM (np. IKE): wpłata zapisze się też w zakładce GEM → Mój portfel GEM.
  const gemInfoTx = type === 'przelew' ? gemTransferInfo(fin, { type, accountId: f.elements.accountId.value, toAccountId: f.elements.toAccountId.value }) : null;
  const linked = f.dataset.id ? fin.txs.find((x) => x.id === f.dataset.id)?.gemTxId : null;
  $('#fd-gem').hidden = !gemInfoTx;
  if (gemInfoTx) {
    const where = gemInfoTx.account === 'ZWYKLE' ? 'na koncie zwykłym' : `na ${gemInfoTx.account}`;
    $('#fd-gem-label').textContent = linked ? `Powiązana ${gemInfoTx.type === 'wplata' ? 'wpłata' : 'wypłata'} w portfelu GEM zostanie zaktualizowana.` : `Zapisz też w portfelu GEM jako ${gemInfoTx.type === 'wplata' ? 'wpłatę' : 'wypłatę'} ${where}${gemInfoTx.type === 'wplata' && ['IKE', 'IKZE'].includes(gemInfoTx.account) ? ' (liczy się do limitu)' : ''}`;
    f.elements.gem.disabled = Boolean(linked);
    if (linked) f.elements.gem.checked = true;
    else if (f.dataset.gemTouched !== '1') f.elements.gem.checked = true;
  }
  const salary = type === 'przychod' && SALARY_NAME.test(`${cat(f.dataset.cat)?.name ?? ''} ${f.elements.merchant.value}`);
  $('#fd-docs-title').textContent = salary ? 'Dokumenty – dołącz pasek płacowy' : type === 'wydatek' ? 'Dokumenty (np. paragon, faktura)' : 'Dokumenty';
  syncTxAmounts();
  renderTxDocs();
}

// Waluta konta: etykieta kwoty, przeliczenie na złote, kwota na koncie docelowym przy przelewie walutowym.
function syncTxAmounts() {
  const f = txForm;
  const korekta = f.dataset.korekta === '1';
  const type = korekta ? 'korekta' : f.elements.type.value;
  const cur = accountCurrency(fin, f.elements.accountId.value);
  const date = f.elements.date.value || today();
  $('#fd-amount-label').textContent = `${korekta ? 'Zmiana salda' : 'Kwota'} (${curLabel(cur)})`;
  const raw = parseAmount(f.elements.amount.value);
  const amt = Number.isFinite(raw) ? (korekta ? raw : Math.abs(raw)) : 0;
  const fx = cur !== 'PLN' ? fxInfo(cur, date) : null;
  const fxEl = $('#fd-fx');
  fxEl.hidden = cur === 'PLN';
  fxEl.textContent = cur === 'PLN' ? '' : fx ? `≈ ${typeZl(type, amt * fx.rate)} · kurs średni NBP ${NF4.format(fx.rate)} z ${shortDate(fx.date, true)}` : `Brak kursu ${cur} – zapis wymaga kursu NBP (pojawi się po aktualizacji aplikacji).`;
  const toCur = type === 'przelew' && f.elements.toAccountId.value ? accountCurrency(fin, f.elements.toAccountId.value) : cur;
  const cross = type === 'przelew' && toCur !== cur;
  $('#fd-to-amount-wrap').hidden = !cross;
  if (cross) {
    $('#fd-to-amount-label').textContent = `Na konto wpłynie (${curLabel(toCur)})`;
    if (!f.dataset.toTouched) f.elements.toAmount.value = fmtInput(convert(MARKET, amt, cur, toCur, date) ?? 0);
  }
}

function renderTxDocs() {
  const kinds = (sel) => Object.entries(DOC_KINDS).map(([k, l]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${l}</option>`).join('');
  $('#fd-docs').innerHTML = [
    ...txDocs.existing.map((d) => `<div class="doc-chip">${docIcon(d.type)} <span>${esc(d.name)}</span><small class="muted">${esc(DOC_KINDS[d.kind] ?? '')}</small><button type="button" class="link small" data-doc-open="${esc(d.id)}">Otwórz</button></div>`),
    ...txDocs.pending.map((d, i) => `<div class="doc-chip">${docIcon(d.file.type)} <span>${esc(d.file.name)}</span><select data-pending-kind="${i}" aria-label="Rodzaj dokumentu">${kinds(d.kind)}</select><button type="button" class="link small" data-pending-del="${i}">Usuń</button></div>`),
  ].join('');
}

txForm.addEventListener('change', (ev) => {
  const n = ev.target.name;
  if (ev.target.dataset.pendingKind !== undefined) txDocs.pending[Number(ev.target.dataset.pendingKind)].kind = ev.target.value;
  else if (['type', 'accountId', 'toAccountId'].includes(n)) syncTxForm();
  else if (n === 'date') syncTxAmounts();
  else if (n === 'gem') txForm.dataset.gemTouched = '1';
});
txForm.addEventListener('input', (ev) => {
  if (ev.target.name === 'amount') syncTxAmounts();
  if (ev.target.name === 'toAmount') txForm.dataset.toTouched = '1';
});
$('#fd-cats').addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-pick]');
  if (!b) return;
  txForm.dataset.cat = txForm.dataset.cat === b.dataset.pick ? '' : b.dataset.pick;
  // Kwota wpisana, kategoria wybrana: klawiatura telefonu nie jest już potrzebna i zasłania resztę okna.
  const amount = txForm.elements.amount;
  if (document.activeElement === amount && amount.value.trim()) amount.blur();
  syncTxForm();
});
$('#fd-docs').addEventListener('click', (ev) => {
  const b = ev.target.closest('button');
  if (!b) return;
  if (b.dataset.docOpen) openDoc(b.dataset.docOpen);
  if (b.dataset.pendingDel !== undefined) {
    txDocs.pending.splice(Number(b.dataset.pendingDel), 1);
    renderTxDocs();
  }
});
$('#fd-doc-add').addEventListener('click', () => $('#fd-doc-file').click());
$('#fd-doc-file').addEventListener('change', (ev) => {
  const type = txForm.dataset.korekta === '1' ? 'korekta' : txForm.elements.type.value;
  for (const file of ev.target.files) txDocs.pending.push({ file, kind: type === 'przychod' ? 'pasek' : type === 'wydatek' ? 'paragon' : 'inne' });
  ev.target.value = '';
  renderTxDocs();
});

let txSaving = false; // drugie „Zapisz”, gdy dołączone dokumenty jeszcze się zapisują, nie doda operacji drugi raz
txForm.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  if (txSaving) return;
  txSaving = true;
  try {
    await saveTxForm();
  } finally {
    txSaving = false;
  }
});
async function saveTxForm() {
  const f = txForm;
  const prev = fin.txs.find((x) => x.id === f.dataset.id);
  const korekta = f.dataset.korekta === '1';
  const type = korekta ? 'korekta' : f.elements.type.value;
  const date = f.elements.date.value;
  const accountId = f.elements.accountId.value || null;
  const cur = accountCurrency(fin, accountId);
  const raw = parseAmount(f.elements.amount.value);
  const amt = Number.isFinite(raw) ? round2(korekta ? raw : Math.abs(raw)) : NaN;
  const errors = [];
  let pln = amt;
  if (cur !== 'PLN' && Number.isFinite(amt)) {
    pln = convert(MARKET, amt, cur, 'PLN', date || today());
    if (pln === null) errors.push(`Brak kursu ${cur} – nie mogę przeliczyć kwoty na złote.`);
  }
  const t = {
    ...(prev ?? {}),
    id: prev?.id ?? newId(),
    type,
    amount: pln ?? amt,
    date,
    accountId,
    toAccountId: type === 'przelew' ? f.elements.toAccountId.value || null : undefined,
    categoryId: isFlow({ type }) ? f.dataset.cat || null : null,
    merchant: f.elements.merchant.value.trim(),
    note: f.elements.note.value.trim() || undefined,
    source: prev?.source ?? 'reczne',
    createdAt: prev?.createdAt ?? Date.now(),
    updatedAt: Date.now(),
  };
  delete t.accountAmount;
  delete t.toAmount;
  if (prev && prev.categoryId !== t.categoryId) delete t.catAuto; // kategoria wybrana ręcznie
  if (cur !== 'PLN') t.accountAmount = amt;
  if (type === 'przelew' && t.toAccountId) {
    const toCur = accountCurrency(fin, t.toAccountId);
    if (toCur !== cur) {
      const v = parseAmount(f.elements.toAmount.value);
      t.toAmount = Number.isFinite(v) && v > 0 ? round2(v) : convert(MARKET, amt, cur, toCur, date);
      if (t.toAmount === null) errors.push(`Brak kursu ${toCur} – wpisz kwotę, która wpłynęła na konto.`);
      if (toCur === 'PLN' && t.toAmount) t.amount = t.toAmount; // w złotych liczy się to, co faktycznie wpłynęło
    } else if (cur !== 'PLN') t.toAmount = amt;
  }
  errors.push(...validateFinTx(t, fin));
  if (errors.length) {
    $('#fd-errors').textContent = errors.join(' ');
    return;
  }
  if (f.elements.remember.checked && t.merchant && t.categoryId) fin.rules.push({ id: newId(), pattern: rulePatternFor(t.merchant), categoryId: t.categoryId });
  // Portfel GEM: przelew na powiązany rachunek (np. IKE) zapisuje albo aktualizuje wpłatę w zakładce GEM.
  const gi = gemTransferInfo(fin, t);
  let gemList = null;
  if (gi && (t.gemTxId || f.elements.gem.checked)) {
    gemList = gemTxsLoad();
    const nowTs = Date.now();
    const linkedGem = t.gemTxId ? gemList.find((g) => g.id === t.gemTxId) : null;
    if (linkedGem) Object.assign(linkedGem, { type: gi.type, date: t.date, account: gi.account, amountPLN: round2(gi.type === 'wplata' ? t.toAmount ?? t.amount : t.amount), deleted: false, updatedAt: nowTs });
    else {
      const g = gemTxFromTransfer(t, gi, { id: newId(), now: nowTs });
      gemList.push(g);
      t.gemTxId = g.id;
    }
  } else if (!gi && prev?.gemTxId) {
    gemList = gemTxsLoad();
    const g = gemList.find((x) => x.id === prev.gemTxId);
    if (g) Object.assign(g, { deleted: true, updatedAt: Date.now() });
    delete t.gemTxId;
  }
  const rec = f.dataset.rec && fin.recurring.find((x) => x.id === f.dataset.rec);
  if (rec) {
    Object.assign(t, { recurringId: rec.id, importKey: `rec|${rec.id}|${rec.nextDate}`, source: 'stale' });
    fin = settleRecurring(fin, rec.id, { post: false, newId });
  }
  fin.txs = prev ? fin.txs.map((x) => (x.id === t.id ? t : x)) : [...fin.txs, t];
  const freq = f.elements.repeat.value;
  if (!prev && !rec && freq && (isFlow(t) || t.type === 'przelew')) {
    const day = Number(t.date.slice(8, 10));
    const r = { id: newId(), title: t.merchant || cat(t.categoryId)?.name || FIN_TYPES[t.type], type: t.type, amount: amt, accountId: t.accountId, toAccountId: t.toAccountId ?? null, categoryId: t.categoryId, freq, anchorDay: day, nextDate: nextRecurringDate(t.date, freq, day), auto: true };
    fin.recurring = [...fin.recurring, r];
    Object.assign(t, { recurringId: r.id, importKey: `rec|${r.id}|${t.date}` });
  }
  if (t.type === 'wydatek' && t.accountId) fin.lastAccountId = t.accountId;
  for (const d of txDocs.pending) await saveDocFile(d.file, { kind: d.kind, date: t.date, txId: t.id, buffer: await d.file.arrayBuffer() });
  save();
  const gemNote = gemList ? (gemTxsSave(gemList) ? (gi ? ` Zapisano też w portfelu GEM (${gi.type === 'wplata' ? 'wpłata' : 'wypłata'}, ${gi.account}).` : ' Usunięto powiązany wpis w portfelu GEM.') : ' Nie udało się zapisać w portfelu GEM.') : '';
  closeDialog(TX);
  const docsNote = txDocs.pending.length ? ` Dołączone dokumenty: ${txDocs.pending.length}.` : '';
  txDocs = { pending: [], existing: [] };
  toast(prev ? `Zapisano zmiany.${docsNote}${gemNote}` : `Dodano ${FIN_TYPES[t.type].toLowerCase()}: ${typeZl(t.type, Math.abs(t.amount))}${freq ? ` (powtarza się: ${FREQS[freq].toLowerCase()})` : ''}.${docsNote}${gemNote}`, gemNote ? 6000 : 3500);
  if (freq && !prev) runRecurring();
  render();
  if (!prev && !rec) offerPlanBuy(t);
}
$('#fd-delete').addEventListener('click', () => deleteTxFlow(txForm.dataset.id));

// Pieniądze, które wpłynęły na konto z planem inwestycyjnym (np. składka do PPE zapisana jako przychód albo przelew
// na konto maklerskie): propozycja zakupu jednostek według planu – z wolnej gotówki na tym koncie.
async function offerPlanBuy(t) {
  const id = t.type === 'przychod' ? t.accountId : t.type === 'przelew' ? t.toAccountId : null;
  const a = acc(id);
  const plan = a && !a.gemAccount ? (a.plans ?? []).find((p) => p.items?.some((i) => i.pct > 0)) : null;
  if (!plan) return;
  const amount = round2(t.type === 'przelew' ? t.toAmount ?? t.amount : t.accountAmount ?? t.amount);
  if (!(amount > 0)) return;
  const body = () => `<p>Na konto <b>${esc(a.name)}</b> wpłynęło ${esc(money(amount, a.currency))}. Kupić za to jednostki według planu „${esc(plan.name)}” (${esc(planItemsText(plan))})?</p><p class="small muted">Zakup zmniejszy wolną gotówkę na koncie. W następnym kroku zobaczysz podział i ceny jednostek z dnia wpłaty – możesz je poprawić.</p>`;
  if (!(await confirmAction({ title: 'Kupić jednostki za tę wpłatę?', body, ok: 'Kup według planu', danger: false }))) return;
  openPlanPay(a.id, plan.id, null, { amount, date: t.date, fromId: a.id });
}

// Konto: zwykłe (saldo obecne), karta kredytowa (zadłużenie, limit, termin), inwestycyjne (gotówka + aktywa); waluta.
const ACC = $('#acc-dialog');
const accForm = $('form', ACC);

const gemCashOf = (a) => (a?.gemValuation && gemStates[a.gemAccount] ? round2(Math.max(0, gemStates[a.gemAccount].cash)) : null);
function openAccount(id) {
  const f = accForm;
  const a = id ? acc(id) : null;
  // Rachunek wyceniany przez portfel GEM (np. IKE): kwota w oknie to wolne środki, a nie suma przelewów.
  const gem = gemCashOf(a);
  const b = a ? gem ?? balances(fin)[a.id] : 0;
  f.dataset.gemCash = gem === null ? '' : String(gem);
  f.dataset.id = a?.id ?? '';
  $('#ad-title').textContent = a ? 'Edytuj konto' : 'Nowe konto';
  f.elements.name.value = a?.name ?? '';
  setRadio(f, a?.type ?? 'bank');
  f.elements.currency.value = a?.currency || 'PLN';
  const locked = Boolean(a && hasActivity(a.id));
  f.elements.currency.disabled = locked;
  $('#ad-currency-hint').textContent = locked ? 'Waluty nie można zmienić, bo konto ma już operacje.' : 'Konto w innej walucie liczy się do majątku po bieżącym kursie średnim NBP.';
  f.elements.balance.value = a && !isCard(a) ? fmtInput(b) : '';
  f.elements.debt.value = a && isCard(a) ? fmtInput(Math.max(0, -b)) : '';
  f.elements.limit.value = a?.limit ? fmtInput(a.limit) : '';
  f.elements.dueDay.value = a?.dueDay ?? '';
  fillAccounts(f.elements.payFromId, a?.payFromId, (v) => `<option value="">— wybiorę przy spłacie —</option>${accountOptions(v, { none: false, filter: (x) => !isCard(x) && x.id !== a?.id })}`);
  f.elements.cards.value = (a?.cards ?? []).join(', ');
  f.elements.excludeFromTotal.checked = Boolean(a?.excludeFromTotal);
  f.elements.cardRate.value = a?.cardRate ? fmtInput(a.cardRate) : '';
  f.elements.minPayPct.value = a?.minPayPct ? fmtInput(a.minPayPct) : '';
  f.elements.gemAccount.value = a?.gemAccount ?? '';
  f.elements.gemValuation.checked = a?.gemAccount ? Boolean(a.gemValuation) : true;
  fillLoanForm(a?.loan ?? null);
  fillAccounts(f.elements.lentFrom, '', (v) => `<option value="">— wybierz —</option><option value="wczesniej">Pożyczone wcześniej – tylko zapisz kwotę</option>${accountOptions(v, { none: false, filter: (x) => !isLoan(x) && !isLent(x) && !isCard(x) })}`);
  f.elements.lentFrom.value = '';
  f.elements.lentDate.value = today();
  f.elements.lentDue.value = a?.dueDate ?? '';
  $('#ad-delete').hidden = !a;
  $('#ad-archive').hidden = !a;
  $('#ad-archive').textContent = a?.archived ? 'Przywróć' : 'Ukryj';
  $('#ad-errors').textContent = '';
  f.dataset.type = f.elements.type.value;
  syncAccForm();
  dialogOpen(ACC);
}

// Komu pożyczono – nazwa konta bez słowa „Pożyczka” na początku (np. „Pożyczka – Kuba” → „Kuba”), do opisów przelewów.
const lentWho = (name) => String(name).replace(/^pożyczk[aię]\s*(?:dla\s+|[–—:-]\s*)?/i, '').trim() || String(name);
// Przelew między kontem a pożyczką udzieloną (amount w zł, accountAmount i toAmount w walutach kont).
function lendTx(fromId, toId, amountTo, date, merchant) {
  const toCur = accountCurrency(fin, toId);
  const fromCur = accountCurrency(fin, fromId);
  const t = { id: newId(), type: 'przelew', amount: convert(MARKET, amountTo, toCur, 'PLN', date) ?? amountTo, date, accountId: fromId, toAccountId: toId, merchant, source: 'reczne', createdAt: Date.now(), updatedAt: Date.now() };
  if (fromCur !== 'PLN') t.accountAmount = convert(MARKET, amountTo, toCur, fromCur, date) ?? amountTo;
  if (toCur !== fromCur) t.toAmount = amountTo;
  return t;
}

// ---------- Formularz kredytu (rodzaj konta „Kredyt / pożyczka”) ----------
const lnRadio = () => accForm.querySelector('input[name="lnRateType"]:checked')?.value ?? 'stale';
const round4 = (x) => Math.round(x * 1e4) / 1e4;
// Początek bieżącego okresu odsetkowego: termin ostatniej raty przed dziś (albo uruchomienie kredytu).
const loanPeriodStart = (L, date = today()) => loanSchedule(L).filter((r) => r.kind === 'rata' && r.date <= date).at(-1)?.date ?? L.start;

function fillLoanForm(L) {
  const e = accForm.elements;
  const t = today();
  const rate = L ? loanRateAt(L, t) : null;
  e.lnKind.value = L?.kind ?? 'hipoteczny';
  e.lnExisting.checked = Boolean(L?.existing);
  e.lnAmount.value = L ? fmtInput(L.amount ?? L.principal) : '';
  e.lnStart.value = L ? (L.existing ? L.origStart ?? '' : L.start) : '';
  e.lnMonths.value = L ? String((L.existing ? L.origMonths : L.months) ?? '') : '';
  e.lnRemaining.value = L?.existing ? fmtInput(L.principal) : '';
  e.lnLeft.value = L?.existing ? String(L.months) : '';
  e.lnNextDue.value = L?.existing ? L.firstDue : '';
  e.lnFirstDue.value = L && !L.existing ? L.firstDue : '';
  for (const r of accForm.querySelectorAll('input[name="lnRateType"]')) r.checked = r.value === (L?.rateType ?? 'stale');
  e.lnRate.value = L && L.rateType !== 'zero' ? fmtInput(rate) : '';
  e.lnRefName.value = L?.refName ?? 'WIBOR 3M';
  e.lnMargin.value = Number.isFinite(L?.margin) ? fmtInput(L.margin) : '';
  e.lnRef.value = L?.rateType === 'zmienne' && Number.isFinite(L?.margin) ? fmtInput(round4(rate - L.margin)) : '';
  e.lnFixedUntil.value = L?.fixedUntil ?? '';
  e.lnInstallments.value = L?.installments ?? 'rowne';
  e.lnGrace.value = L?.grace ? String(L.grace) : '';
  e.lnPayment.value = L?.payment ? fmtInput(L.payment) : '';
  e.lnFee.value = L?.fee ? fmtInput(L.fee) : '';
  e.lnFeeFinanced.checked = Boolean(L?.feeFinanced);
  e.lnInsurance.value = L?.insurance ? fmtInput(L.insurance) : '';
  fillAccounts(e.lnPayFrom, L ? L.payFromId : defaultAccount('przelew'), (v) => accountOptions(v, { none: true, filter: (x) => !isLoan(x) && x.id !== accForm.dataset.id && x.type !== 'kredyt' }));
  e.lnAuto.checked = L ? Boolean(L.autoPost) : true;
}

// Parametry kredytu z formularza (prev – dotychczasowe, żeby zachować historię oprocentowania i nadpłaty).
function readLoanForm(prev) {
  const e = accForm.elements;
  const num = (el) => (el.value.trim() ? parseAmount(el.value) : NaN);
  const int = (el) => (el.value.trim() ? Math.round(Number(el.value.replace(',', '.'))) : NaN);
  const t = today();
  const existing = e.lnExisting.checked;
  const rateType = lnRadio();
  const L = { ...(prev ?? {}), overpayments: prev?.overpayments ?? [] };
  L.kind = e.lnKind.value;
  L.existing = existing || undefined;
  L.rateType = rateType;
  L.installments = e.lnInstallments.value;
  L.grace = int(e.lnGrace) || 0;
  L.fee = Math.abs(num(e.lnFee)) || 0;
  L.feeFinanced = (!existing && e.lnFeeFinanced.checked) || undefined;
  L.insurance = Math.abs(num(e.lnInsurance)) || 0;
  L.payFromId = e.lnPayFrom.value || null;
  L.autoPost = e.lnAuto.checked;
  L.refName = rateType === 'zmienne' ? e.lnRefName.value : undefined;
  L.margin = rateType === 'zmienne' ? num(e.lnMargin) : undefined;
  L.fixedUntil = rateType === 'stale' ? e.lnFixedUntil.value || undefined : undefined;
  const amount = Math.abs(num(e.lnAmount));
  if (existing) {
    // Stan na dziś z aplikacji banku: harmonogram zaczyna się od najbliższej raty.
    L.amount = Number.isFinite(amount) ? amount : undefined;
    L.origStart = e.lnStart.value || undefined;
    L.origMonths = int(e.lnMonths) || undefined;
    L.principal = Math.abs(num(e.lnRemaining));
    L.months = int(e.lnLeft);
    L.firstDue = e.lnNextDue.value;
    L.start = L.firstDue ? shiftMonthsKeepDay(L.firstDue, -1) : '';
  } else {
    L.amount = amount;
    L.principal = amount;
    L.start = e.lnStart.value;
    L.months = int(e.lnMonths);
    L.firstDue = e.lnFirstDue.value || (L.start ? shiftMonthsKeepDay(L.start, 1) : '');
    delete L.origStart;
    delete L.origMonths;
  }
  const formRate = rateType === 'zero' ? 0 : rateType === 'zmienne' ? num(e.lnRef) + num(e.lnMargin) : num(e.lnRate);
  const anchorChanged = !prev || prev.start !== L.start || prev.principal !== L.principal || Boolean(prev.existing) !== existing;
  if (rateType === 'zero') L.rates = [];
  else if (anchorChanged || !prev?.rates?.length) L.rates = Number.isFinite(formRate) ? [[L.start, round4(formRate)]] : [];
  else if (Number.isFinite(formRate) && Math.abs(formRate - loanRateAt(prev, t)) > 1e-9) L.rates = [...prev.rates, [loanPeriodStart(prev, t), round4(formRate)]];
  const pay = num(e.lnPayment);
  if (Number.isFinite(pay) && pay > 0) {
    if (anchorChanged || Math.abs((prev?.payment ?? 0) - pay) > 0.004 || !prev?.paymentFrom) {
      L.payment = round2(pay);
      L.paymentFrom = anchorChanged ? L.start : loanPeriodStart(L, t);
    }
  } else {
    delete L.payment;
    delete L.paymentFrom;
  }
  L.trackFrom = prev?.trackFrom ?? t;
  return L;
}

function syncLoanForm() {
  const e = accForm.elements;
  const existing = e.lnExisting.checked;
  const rateType = lnRadio();
  $('#ad-ln-existing').hidden = !existing;
  $('#ad-ln-first').hidden = existing;
  $('#ad-ln-fixed').hidden = rateType !== 'stale';
  $('#ad-ln-fixed-until').hidden = rateType !== 'stale';
  $('#ad-ln-var').hidden = rateType !== 'zmienne';
  const L = readLoanForm(acc(accForm.dataset.id)?.loan ?? null);
  const errors = validateLoan({ ...L, autoPost: false });
  const el = $('#ad-ln-preview');
  if (errors.length) {
    el.textContent = 'Uzupełnij kwotę, daty, liczbę rat i oprocentowanie – zobaczysz tu ratę i koszt kredytu.';
    return;
  }
  const cur = accForm.elements.currency.value;
  const s = loanSummary(L, today());
  const first = s.next ?? s.installments[0];
  const ins = Number(L.insurance) || 0;
  el.innerHTML = `Rata: <b>${esc(money((first?.payment ?? 0) + ins, cur))}</b>${L.installments === 'malejace' ? ' (pierwsza, potem maleje)' : ''} · do spłaty dziś: <b>${esc(money(s.remaining, cur))}</b> · koniec: <b>${esc(monthYear(s.end))}</b><br>Odsetki do końca: ${esc(money(s.futureInterest, cur))} · całkowity koszt kredytu: ${esc(money(s.totalCost, cur))}${s.apr !== null ? ` · RRSO ok. ${esc(pctNum(s.apr * 100))}%` : ''}`;
}

function syncAccForm() {
  const f = accForm;
  const type = f.elements.type.value;
  const card = type === 'karta';
  const loanType = type === 'kredyt';
  $('#ad-loan').hidden = !loanType;
  $('#ad-gem').hidden = type !== 'inwestycje';
  const lent = type === 'pozyczka';
  $('#ad-lent').hidden = !lent;
  $('#ad-lent-new').hidden = !lent || Boolean(f.dataset.id);
  f.elements.name.placeholder = lent ? 'np. Pożyczka – Kuba' : 'np. mBank – konto osobiste';
  if (loanType) syncLoanForm();
  const wasCard = f.dataset.type === 'karta';
  // Przy zmianie rodzaju przenosimy kwotę: saldo ujemne ↔ zadłużenie.
  if (card && !wasCard && !f.elements.debt.value) {
    const v = parseAmount(f.elements.balance.value);
    f.elements.debt.value = Number.isFinite(v) && v < 0 ? fmtInput(-v) : '';
  } else if (!card && wasCard && !f.elements.balance.value) {
    const v = parseAmount(f.elements.debt.value);
    f.elements.balance.value = Number.isFinite(v) && v > 0 ? fmtInput(-v) : '';
  }
  f.dataset.type = type;
  const cur = curLabel(f.elements.currency.value);
  $('#ad-plain').hidden = card || loanType;
  $('#ad-card').hidden = !card;
  $('#ad-balance-label').textContent = type === 'inwestycje' ? `Wolna gotówka na rachunku (${cur})` : lent ? `Ile ta osoba jest Ci winna (${cur})` : `Saldo obecne (${cur})`;
  $('#ad-balance-hint').textContent =
    lent && !f.dataset.id
      ? 'Kwota pożyczki. Jeśli pieniądze wychodzą teraz z Twojego konta, wybierz je niżej – zapisze się przelew (majątek się nie zmienia, pieniądze zmieniają tylko miejsce). Zwroty zapiszesz przyciskiem „Zwrot” przy tym koncie.'
      : type === 'inwestycje' && f.dataset.gemCash
      ? 'Kwota „Wolne środki” z XTB. Zmiana zapisze się w portfelu GEM jako wpis „Wolne środki” z dzisiejszą datą.'
      : type === 'inwestycje'
      ? 'Same pieniądze, bez ETF-ów. Aktywa dodasz przyciskiem „Aktywa” na liście kont – ich wartość liczy się osobno, po bieżących cenach.'
      : f.dataset.id
        ? 'Zmiana salda zapisze się w historii jako korekta salda z dzisiejszą datą (nie jako wydatek ani przychód).'
        : 'Ile jest teraz na koncie. Każda zapisana operacja zmieni to saldo.';
}

accForm.addEventListener('change', (ev) => (['type', 'currency', 'lnExisting', 'lnRateType', 'lnInstallments', 'lnFeeFinanced'].includes(ev.target.name) ? syncAccForm() : ev.target.name?.startsWith('ln') && accForm.elements.type.value === 'kredyt' && syncLoanForm()));
accForm.addEventListener('input', (ev) => ev.target.name?.startsWith('ln') && accForm.elements.type.value === 'kredyt' && syncLoanForm());
accForm.addEventListener('submit', (ev) => {
  ev.preventDefault();
  const f = accForm;
  const prev = acc(f.dataset.id);
  const type = f.elements.type.value;
  const card = type === 'karta';
  const loanType = type === 'kredyt';
  const name = f.elements.name.value.trim();
  const num = (input) => (input.value.trim() ? parseAmount(input.value) : 0);
  const loan = loanType ? readLoanForm(isLoan(prev) ? prev.loan : null) : null;
  const errors = [];
  if (!name) errors.push('Podaj nazwę konta.');
  if (loanType) errors.push(...validateLoan(loan, fin));
  // Kredyt: saldo = −kapitał do spłaty z harmonogramu na dzień przed rozpoczęciem zapisywania rat.
  const target = loanType ? (prev && isLoan(prev) ? balances(fin)[prev.id] : -loanBalanceAt(loan, loanSchedule(loan), isoAddDays(loan.trackFrom, -1))) : card ? -Math.abs(num(f.elements.debt)) : num(f.elements.balance);
  if (!loanType && !Number.isFinite(target)) errors.push(card ? 'Nie rozpoznano kwoty zadłużenia.' : 'Nie rozpoznano salda.');
  const dueDay = f.elements.dueDay.value.trim() ? Math.round(Number(f.elements.dueDay.value)) : null;
  if (card && dueDay !== null && !(dueDay >= 1 && dueDay <= 31)) errors.push('Dzień spłaty to liczba od 1 do 31.');
  // Nowa pożyczka: skąd pieniądze (przelew z konta albo pożyczone wcześniej) i kwota większa od zera.
  const lentType = type === 'pozyczka';
  const lentFrom = lentType && !prev ? f.elements.lentFrom.value : '';
  if (lentType && !prev && !lentFrom) errors.push('Wybierz, skąd były pieniądze na pożyczkę.');
  if (lentType && !prev && !(target > 0)) errors.push('Podaj kwotę pożyczki.');
  if (f.dataset.gemCash && type === 'inwestycje' && f.elements.gemAccount.value && f.elements.gemValuation.checked && target < 0) errors.push('Wolne środki nie mogą być ujemne.');
  if (errors.length) {
    $('#ad-errors').textContent = errors.join(' ');
    return;
  }
  const id = prev?.id ?? newId();
  const currency = f.elements.currency.value;
  const a = { ...(prev ?? { openingBalance: 0, openingDate: '1970-01-01' }), id, name, type, cards: f.elements.cards.value.split(',').map((x) => x.trim()).filter(Boolean) };
  a.currency = currency === 'PLN' ? undefined : currency;
  a.excludeFromTotal = f.elements.excludeFromTotal.checked || undefined;
  a.limit = card ? Math.abs(num(f.elements.limit)) || undefined : undefined;
  a.dueDay = card ? dueDay ?? undefined : undefined;
  a.payFromId = card ? f.elements.payFromId.value || undefined : undefined;
  a.cardRate = card ? Math.abs(num(f.elements.cardRate)) || undefined : undefined;
  a.minPayPct = card ? Math.abs(num(f.elements.minPayPct)) || undefined : undefined;
  const gemAccount = type === 'inwestycje' ? f.elements.gemAccount.value || undefined : undefined;
  a.gemLinkedAt = gemAccount ? (prev?.gemAccount === gemAccount ? prev.gemLinkedAt ?? today() : today()) : undefined;
  a.gemAccount = gemAccount;
  a.gemValuation = gemAccount ? f.elements.gemValuation.checked || undefined : undefined;
  const gemCash = a.gemValuation && prev?.gemAccount === gemAccount ? gemCashOf(prev) : null;
  a.loan = loanType ? loan : undefined;
  a.dueDate = lentType ? f.elements.lentDue.value || undefined : undefined;
  fin.accounts = prev ? fin.accounts.map((x) => (x.id === id ? a : x)) : [...fin.accounts, a];
  if (!prev && lentType && lentFrom !== 'wczesniej') {
    // Pieniądze wychodzą teraz z konta: przelew na konto pożyczki (majątek bez zmian).
    setBalance(fin, id, 0);
    fin.txs.push(lendTx(lentFrom, id, target, f.elements.lentDate.value || today(), `Pożyczka – ${lentWho(name)}`));
  } else if (!prev || (loanType && !isLoan(prev))) setBalance(fin, id, target);
  else if (gemCash !== null) {
    if (Math.abs(gemCash - target) >= 0.005) gemTxsSave([...gemTxsLoad(), { id: newId(), type: 'gotowka', date: today(), account: gemAccount, amountPLN: round2(target), createdAt: Date.now(), updatedAt: Date.now() }]);
  } else if (!loanType && Math.abs(balances(fin)[id] - target) >= 0.005) adjustBalance(fin, id, target, { date: today(), newId, market: MARKET });
  if (loanType) runRecurring();
  save();
  closeDialog(ACC);
  toast(prev ? 'Zapisano konto.' : lentType ? 'Dodano pożyczkę – liczy się do majątku. Zwrot zapiszesz przyciskiem „Zwrot” przy koncie.' : card ? 'Dodano kartę kredytową.' : loanType ? 'Dodano kredyt. Szczegóły, harmonogram i nadpłaty znajdziesz pod przyciskiem „Szczegóły kredytu”.' : type === 'inwestycje' ? (gemAccount ? `Dodano konto powiązane z portfelem GEM (${gemAccount}). Przelewy na nie zapiszą się też jako wpłaty w portfelu.` : 'Dodano konto inwestycyjne. Aktywa dodasz przyciskiem „Aktywa”.') : 'Dodano konto.', 6000);
  render();
});
$('#ad-archive').addEventListener('click', () => {
  const a = acc(accForm.dataset.id);
  if (!a) return;
  a.archived = !a.archived || undefined;
  save();
  closeDialog(ACC);
  toast(a.archived ? 'Konto ukryte (znajdziesz je na dole listy kont).' : 'Konto przywrócone.');
  render();
});
$('#ad-delete').addEventListener('click', () => deleteAccountFlow(accForm.dataset.id));

// ---------- Aktywa na koncie inwestycyjnym ----------
const LOTS = $('#lots-dialog');
const lotsForm = $('form', LOTS);
let lotsState = null;
// ETF-y strategii GEM (ceny dołączone do strony) – pokazywane w wyszukiwarce, zanim cokolwiek wpiszesz.
const gemAssets = () => Object.entries(MARKET.assets ?? {}).filter(([, a]) => !a.library);
const latestMark = (l) => (l.marks?.length ? l.marks.at(-1)[1] : l.price);

const lotPicker = instPicker({
  extra: () => gemAssets().map(([symbol, a]) => ({ symbol, name: a.name, currency: a.currency })),
  onPick: async (it) => {
    await needQuotes();
    const gem = MARKET.assets?.[it.symbol] && !MARKET.assets[it.symbol].library;
    if (!gem) addLibraryAsset(it.symbol, it.name, it.currency);
    const priced = gem || MARKET.assets?.[it.symbol] || it.market === 'PL' || it.market === 'US' || it.proxy;
    if (priced) {
      const last = instLastPrice(MARKET.assets?.[it.symbol]);
      lotsState.lots.push({ id: newId(), asset: it.symbol, name: it.name, currency: it.currency, qty: 0, price: 0, date: today(), hint: last ? `Ostatni kurs: ${fmtInput(last[1])} ${it.currency} (${shortDate(last[0], true)}).` : '' });
    } else {
      // Brak darmowych notowań (np. akcje z Frankfurtu czy Paryża): pozycja z wyceną ręczną z historią zmian.
      lotsState.lots.push({ id: newId(), asset: 'manual', name: `${it.symbol} · ${it.name}`, currency: it.currency, qty: 0, price: 0, value: 0, date: today() });
    }
    lotPicker.reset();
    $('#ld-picker').hidden = true;
    renderLots();
    $('#ld-rows').lastElementChild?.querySelector('[data-lf="qty"]')?.focus();
  },
});

// Wiersz edycji pozycji: złoto – liczba sztuk i cena za sztukę (zapis: gramy czystego złota i cena za gram),
// obligacje – rodzaj, data zakupu i parametry serii.
function lotDraft(l) {
  const d = { ...l, value: l.asset === 'manual' ? latestMark(l) : undefined };
  if (isGoldLot(l)) {
    const fine = goldFine(l.gold) || (l.gold?.pieces > 0 ? l.qty / l.gold.pieces : 1);
    d.gold = { product: 'gramy', ...l.gold };
    d.pieces = l.gold?.pieces ?? l.qty / fine;
    d.pprice = l.price * fine;
  }
  if (isBondLot(l)) d.bond = { ...l.bond };
  return d;
}

// Pozycja zamknięta: sprzedana albo obligacja po terminie wykupu (pieniądze z wykupu są już na koncie).
const lotClosed = (l) => Boolean(l.until) || (isBondLot(l) && Boolean(l.bond) && lotEnd(l) <= valuationDate());

function openLots(accountId) {
  const a = acc(accountId);
  if (!a) return;
  lotsState = {
    accountId,
    lots: (a.lots ?? []).filter((l) => !lotClosed(l)).map(lotDraft),
    before: holdingsPLN(MARKET, a, valuationDate()) ?? 0,
    fundCategory: a.fundCategory ?? '',
  };
  $('#ld-title').textContent = `Aktywa: ${a.name}`;
  $('#ld-info').textContent = `${marketNote()} Akcje i ETF-y z GPW wyceniam po kursie z giełdy, fundusze ING TFI (np. w PPE) – po wycenie jednostki z ING TFI, ETF-y strategii GEM z Xetry, Amsterdamu i Londynu – po cenie na zamknięciu giełdy, policzonej z ETF-u z USA na ten sam indeks, inne popularne ETF-y UCITS – od kursu z XTB (a gdy go nie ma, od ceny zakupu) według zmiany indeksu, który śledzą (wyceny przybliżone, oznaczone „≈”), złoto – po cenie NBP za gram, kryptowaluty – po kursie z CoinGecko, a obligacje skarbowe – według wzorów z listów emisyjnych (inflacja GUS, stopa referencyjna NBP).`;
  if (!$('#ld-picker').firstChild) $('#ld-picker').append(lotPicker);
  $('#ld-picker').hidden = true;
  $('#ld-fund').hidden = true;
  $('#ld-crypto').hidden = true;
  lotPicker.reset();
  lotsForm.elements.settle.checked = true;
  lotsForm.elements.cash.value = '';
  $('#ld-errors').textContent = '';
  renderLots();
  dialogOpen(LOTS);
  const mine = () => lotsState?.accountId === accountId;
  const refresh = () => {
    if (!mine()) return;
    let added = false;
    for (const l of lotsState.lots) if (isMarketLot(l) && !MARKET.assets[l.asset]) added = addLibraryAsset(l.asset, l.name, l.currency) || added;
    if (added) renderLots();
  };
  needQuotes().then(refresh);
  if (lotsState.lots.some(isFundLot) || /ppe|ppk|ing tfi/i.test(a.name)) needFunds().then(refresh);
  if (lotsState.lots.some(isGoldLot)) needGold().then(refresh);
  if (lotsState.lots.some(isCryptoLot)) needCrypto().then(refresh);
  // Parametry bieżącej oferty obligacji – do podpowiedzi przy dodawaniu.
  ensureBondData().then((added) => added && mine() && renderLots());
}

// Opis źródła ceny pozycji (GEM, GPW, USA, fundusz ING TFI, złoto, kryptowaluta, indeks albo cena zakupu).
function lotSource(l) {
  if (isGoldLot(l)) {
    const q = goldData?.prices?.at(-1);
    return q ? `Cena 1 g złota z NBP: ${NF2.format(q[1])} zł (${shortDate(q[0], true)}). To cena referencyjna – mennice skupują zwykle kilka procent taniej.` : 'Cena złota z NBP pojawi się po najbliższej aktualizacji aplikacji.';
  }
  if (isCryptoLot(l)) {
    const q = cryptoQuotes(cryptoData, cryptoIdOf(l.asset)).at(-1);
    return q ? `Kurs z CoinGecko: ${fmtCoinPrice(q[1])} zł (${shortDate(q[0], true)}).` : 'Kurs pojawi się po najbliższej aktualizacji aplikacji.';
  }
  const a = MARKET.assets?.[l.asset];
  if (a && !a.library) return a.quotes?.length || a.est ? `Fundusz strategii GEM – ${fundPriceNote(a)}.` : `Fundusz strategii GEM – cena zakupu przesunięta o zmianę indeksu (ETF ${a.proxy ?? '–'}).`;
  if (a) return instSourceLabel(a, libraryQuotes);
  if (isFundLot(l)) return 'Wycena jednostki z ING TFI pojawi się po najbliższej aktualizacji aplikacji.';
  if (l.asset?.endsWith('.US')) return 'Brak notowań – wycena według ceny zakupu. Dopisz symbol do obserwowanych (Rynki → Instrumenty), aby pobierać kurs.';
  if (l.asset?.endsWith('.PL')) return 'Kurs z GPW pojawi się po najbliższej aktualizacji aplikacji.';
  return 'Brak notowań – wycena według ceny zakupu.';
}

function bondSummary(l) {
  const at = valuationDate();
  const st = bondState(l, at, MARKET.bonds);
  if (!(l.qty > 0) || !st) return 'Uzupełnij liczbę obligacji i oprocentowanie w pierwszym okresie.';
  if (l.date > at) return 'Data zakupu nie może być z przyszłości.';
  if (st.matured) return `Obligacje wykupione ${shortDate(st.maturity, true)} (${zl(st.value * l.qty)} brutto). Pozycję możesz usunąć.`;
  const cost = l.qty * (l.price || BOND_NOMINAL);
  const gain = (st.value + st.paid) * l.qty - cost;
  const red = bondRedeem(l, st);
  return `Wartość dziś: ${zl(st.value * l.qty)} · zysk ${gainMoney(gain, cost > 0 ? gain / cost : null, 'PLN')} · wykup ${shortDate(st.maturity, true)} · przy wcześniejszym wykupie ok. ${zl(red.net * l.qty)} na rękę${st.estimated ? ' · szacunek (brak danych o inflacji lub stopie NBP)' : ''}`;
}

function lotSummary(l) {
  const at = valuationDate();
  if (isBondLot(l)) return bondSummary(l);
  const lot = l.asset === 'manual' ? { ...l, marks: [[l.date, l.value]] } : l;
  if (isGoldLot(l) && !goldFine(l.gold)) return 'Podaj masę i próbę wyrobu.';
  if (!(l.qty > 0) || !((l.asset === 'manual' ? l.value : l.price) > 0)) return isFundLot(l) ? 'Uzupełnij liczbę jednostek i kwotę wpłat (albo średnią cenę).' : isGoldLot(l) ? 'Uzupełnij liczbę sztuk i cenę zakupu.' : 'Uzupełnij ilość i cenę.';
  const market = lotsMarket();
  const v = lotValuePLN(market, lot, at);
  if (v === null) return 'Brak kursu waluty.';
  if (l.asset === 'manual') return `Wartość: ${zl(v)}`;
  const acur = acc(lotsState?.accountId)?.currency || 'PLN';
  const r = lotResult(market, { ...l, since: undefined, until: undefined }, at, acur);
  const noPrice = needsMark(l) && !hasMarketPrice(market, l, at);
  return r ? `Wartość dziś: ${money(r.value, acur)} · zysk ${gainMoney(r.gain, r.gainPct, acur)}${noPrice ? ' – wpisz kurs teraz z XTB, aby zobaczyć prawdziwy zysk' : ''}` : `Wartość dziś: ${zl(v)}`;
}
// Pozycja bez dokładnych notowań (ETF wyceniany według indeksu): przyda się bieżący kurs z XTB.
const needsMark = (l) => l.asset !== 'manual' && !isFundLot(l) && !isGoldLot(l) && !isCryptoLot(l) && !isBondLot(l) && !hasExactQuotes(MARKET, l.asset, valuationDate());
// „Kurs teraz z XTB” to cena całego instrumentu: wycenia wszystkie jego jednostki, także kupione osobno i w planie.
const typedMarks = () => lotsState.lots.filter((l) => l.markNew > 0).map((l) => [l.asset, brokerPrice(MARKET, l.asset, Math.round(l.markNew * 1e6) / 1e6, Date.now(), lotsState.lots.filter((x) => x.asset === l.asset))]);
// Okno liczy od razu tak, jak będzie po zapisaniu.
function lotsMarket() {
  const typed = typedMarks();
  if (!typed.length) return MARKET;
  const draft = JSON.parse(JSON.stringify({ xtb: acc(lotsState.accountId)?.xtb ?? {} }));
  for (const [asset, e] of typed) keepBrokerPrice(draft, asset, e);
  return withBrokerPrices(MARKET, { accounts: fin.accounts.map((a) => (a.id === lotsState.accountId ? draft : a)) });
}
// Ostatni kurs z XTB: przepisany albo zapisany przy tej pozycji.
const lastMark = (l) => {
  const e = MARKET.xtb?.[l.asset]?.at(-1);
  return e ? [e.day, e.price] : l.mark;
};

// Złoto: wyrób z listy (albo masa i próba), liczba sztuk, cena za sztukę.
function goldRowBody(l) {
  const p = goldProduct(l.gold?.product);
  const grams = l.gold?.product === 'gramy';
  return `<div class="full lot-inst"><b>Złoto</b> <span class="tag">${esc(l.qty > 0 ? `${covered() ? DOTS : NF2.format(l.qty)} g czystego złota` : 'inwestycyjne')}</span><div class="small muted">${esc(lotSource(l))}</div></div>
    <label class="field full">Wyrób<select data-lf="gprod">${GOLD_PRODUCTS.map((g) => `<option value="${esc(g.id)}" ${g.id === p?.id ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select></label>
    ${p?.fine ? '' : `<label class="field">Masa sztuki (g)<input data-lf="gmass" inputmode="decimal" data-open="1" value="${esc(fmtQty(Number(l.gold?.mass) || 0, 4))}" placeholder="np. 7,98"></label><label class="field">Próba (‰)<input data-lf="gpurity" inputmode="decimal" data-open="1" value="${esc(fmtQty(Number(l.gold?.purity) || 0, 1))}" placeholder="np. 999,9 albo 916,7"></label>`}
    <label class="field">${grams ? 'Gramy czystego złota' : 'Liczba sztuk'}<input data-lf="pieces" inputmode="decimal" value="${esc(fmtQty(l.pieces, 4))}" placeholder="0"></label>
    <label class="field">Cena zakupu za ${grams ? 'gram' : 'sztukę'} (zł)<input data-lf="pprice" inputmode="decimal" data-open="1" value="${esc(fmtInput(l.pprice))}"></label>
    <label class="field">Zainwestowano (zł)<input data-lf="gcost" inputmode="decimal" value="${esc(fmtInput((l.pieces || 0) * (l.pprice || 0)))}" placeholder="sztuki × cena"></label>
    <label class="field">Data zakupu<input type="date" data-lf="date" value="${esc(l.date)}"></label>`;
}

// Obligacje skarbowe: rodzaj, data zakupu (wyznacza serię), liczba i parametry serii z listu emisyjnego.
function bondRowBody(l) {
  const b = l.bond ?? {};
  const t = BOND_TYPES[b.type] ?? BOND_TYPES.EDO;
  const series = bondSeries(b.type, l.date);
  const known = bondSeriesParams(bondData, series);
  const first = t.step === 12 ? 'roku' : t.step === 1 ? 'miesiącu' : 'okresie';
  const note = !series
    ? ''
    : known
      ? `Parametry serii ${series} z oferty obligacjeskarbowe.pl: ${pctNum(known.rate1)}% w 1. ${first}${known.margin !== undefined && t.kind !== 'stale' ? `, potem ${t.kind === 'inflacja' ? 'inflacja' : 'stopa NBP'} + ${pctNum(known.margin)}%` : ''}.`
      : `Serii ${series} nie ma jeszcze w tabeli aplikacji (zapisuje każdą nową emisję od listopada 2026). Przepisz oprocentowanie w 1. ${first}${t.kind === 'stale' ? '' : ' i marżę'} z serwisu obligacji (Moje obligacje) albo z listu emisyjnego na obligacjeskarbowe.pl.`;
  const payOpts = `${accountOptions(b.payTo || lotsState.accountId, { none: false, filter: (x) => !isLoan(x) && !isCard(x) })}<option value="none" ${b.payTo === 'none' ? 'selected' : ''}>Nie zapisuj w dzienniku</option>`;
  return `<div class="full lot-inst"><b>Obligacje skarbowe${series ? ` ${esc(series)}` : ''}</b> <span class="tag">${esc(t.name)}</span><div class="small muted">${esc(t.info)}. ${esc(note)}</div></div>
    <label class="field">Rodzaj<select data-lf="btype">${Object.entries(BOND_TYPES).map(([k, x]) => `<option value="${k}" ${k === b.type ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
    <label class="field">Data zakupu<input type="date" data-lf="date" value="${esc(l.date)}" max="${esc(today())}"></label>
    <label class="field">Liczba obligacji<input data-lf="qty" inputmode="numeric" data-amount="1" value="${esc(l.qty > 0 ? String(l.qty) : '')}" placeholder="np. 10 (po 100 zł)"></label>
    <label class="field">Cena za sztukę<select data-lf="bprice"><option value="100" ${l.price !== 99.9 ? 'selected' : ''}>100,00 zł – zakup</option><option value="99.9" ${l.price === 99.9 ? 'selected' : ''}>99,90 zł – zamiana</option></select></label>
    <label class="field">Oprocentowanie w 1. ${first} (%)<input data-lf="rate1" inputmode="decimal" data-open="1" value="${esc(b.rate1 > 0 ? pctNum(b.rate1) : '')}" placeholder="np. 5,35"></label>
    ${t.kind === 'stale' ? '' : `<label class="field">Marża (%) – ${t.kind === 'inflacja' ? 'ponad inflację' : 'ponad stopę NBP'}<input data-lf="margin" inputmode="decimal" data-open="1" value="${esc(Number.isFinite(b.margin) ? pctNum(b.margin) : '')}" placeholder="np. 2,00"></label>`}
    <label class="field">Opłata za wcześniejszy wykup (zł/szt.)<input data-lf="fee" inputmode="decimal" data-open="1" value="${esc(Number.isFinite(b.fee) ? fmtQty(b.fee, 2) || '0' : '')}"></label>
    <label class="field">${t.pay ? 'Odsetki i wykup' : 'Kwotę z wykupu'} zapisuj na konto<select data-lf="payTo">${payOpts}</select></label>
    <label class="check small full"><input type="checkbox" data-lf="ike" ${b.ike ? 'checked' : ''}> <span>Obligacje na koncie IKE/IKZE (bez podatku od odsetek i bez opłaty przy wypłacie z IKE)</span></label>`;
}

// Ilość, cena i kwota zakupu. Fundusz (np. w PPE): liczba jednostek i suma wpłat, a średnia cena wylicza się sama –
// ING nie podaje średniej ceny jednostki. Inne aktywa: ilość, cena zakupu i kwota (powiązane: kwota = ilość × cena).
function lotQtyCostFields(l, fund, coin, cur) {
  const c = esc(curLabel(cur));
  const qty = `<label class="field">${fund ? 'Liczba jednostek' : coin ? 'Ilość (np. 0,0525)' : 'Ilość (szt.)'}<input data-lf="qty" inputmode="decimal" value="${esc(fmtQty(l.qty, coin ? 8 : 6))}" placeholder="0"></label>`;
  const price = `<label class="field">${fund ? 'Średnia cena jednostki' : coin ? 'Średnia cena zakupu za 1' : 'Cena zakupu za szt.'} (${c})<input data-lf="price" inputmode="decimal" data-open="1" value="${esc(fmtInput(l.price))}">${fund ? '<small>wylicza się z sumy wpłat</small>' : ''}</label>`;
  const cost = `<label class="field">${fund ? 'Suma wpłat' : 'Zainwestowano'} (${c})<input data-lf="cost" inputmode="decimal" value="${esc(fmtInput(l.qty * l.price))}" placeholder="${fund ? 'zainwestowane środki' : 'ilość × cena'}">${fund ? '<small>ile w sumie wpłacono na ten fundusz</small>' : ''}</label>`;
  const date = `<label class="field">${fund ? 'Data pierwszej wpłaty' : 'Data zakupu'}<input type="date" data-lf="date" value="${esc(l.date)}"></label>`;
  return fund ? `${qty}${cost}${price}${date}` : `${qty}${price}${cost}${date}`;
}

// Kilka funduszy, a znana tylko łączna suma wpłat (tak pokazuje ją ING w PPE): podział według dzisiejszej wartości funduszy.
function fundSplitBlock() {
  const funds = lotsState.lots.filter((l) => isFundLot(l));
  if (funds.length < 2) return '';
  return `<div class="lot-row ld-fundsum"><label class="field full">Łączna suma wpłat na fundusze (zł)<input id="ld-fundsum" inputmode="decimal" placeholder="np. 23 450,00" autocomplete="off"><small>ING w PPE pokazuje zwykle tylko łączną sumę wpłat i liczbę jednostek każdego funduszu. Wpisz liczbę jednostek przy funduszach i tu łączną sumę – rozdzielę ją według dzisiejszej wartości funduszy (każdy dostanie tę samą stopę zysku).</small></label><div class="full"><button type="button" class="btn small" data-fund-split="1">Rozdziel sumę na fundusze</button></div></div>`;
}

function splitFundTotal() {
  const total = Math.abs(parseAmount($('#ld-fundsum')?.value ?? '')) || 0;
  const at = valuationDate();
  const funds = lotsState.lots.filter((l) => isFundLot(l) && l.qty > 0);
  // Do proporcji wystarczy ostatnia znana wycena jednostki (także sprzed kilku dni).
  const unit = (l) => MARKET.assets?.[l.asset]?.quotes?.at(-1)?.[1] || lotPrice(MARKET, { ...l, price: 0, mark: null }, at) || 0;
  const vals = funds.map((l) => l.qty * unit(l));
  const sum = vals.reduce((a, v) => a + v, 0);
  const err = (text) => ($('#ld-errors').textContent = text);
  if (!(total > 0)) return err('Wpisz łączną sumę wpłat.');
  if (funds.length < 2) return err('Wpisz najpierw liczbę jednostek przy funduszach.');
  if (vals.some((v) => !(v > 0))) return err('Brakuje dzisiejszej wyceny któregoś funduszu – wpisz sumę wpłat przy każdym funduszu osobno.');
  let left = round2(total);
  funds.forEach((l, k) => {
    const part = k === funds.length - 1 ? left : round2((total * vals[k]) / sum);
    left = round2(left - part);
    Object.assign(l, { cost: part, costMode: true, price: part / l.qty });
  });
  err('');
  renderLots();
}

function renderLots() {
  $('#ld-rows').innerHTML = lotsState.lots.length
    ? lotsState.lots
        .map((l, i) => {
          if (isGoldLot(l) || isBondLot(l)) return `<div class="lot-row" data-lot="${i}">${isGoldLot(l) ? goldRowBody(l) : bondRowBody(l)}<div class="lot-foot full"><span class="small muted" data-lot-val="${i}">${esc(lotSummary(l))}</span><button type="button" class="link small danger-text" data-lot-del="${i}">Usuń</button></div></div>`;
          const cur = lotCurrency(MARKET, l);
          const fund = isFundLot(l);
          const coin = isCryptoLot(l);
          const pence = l.asset !== 'manual' && !fund && !coin ? instPenceHint({ market: l.asset.slice(l.asset.lastIndexOf('.') + 1), currency: cur, name: l.name ?? '' }) : '';
          const head = fund
            ? `<b>${esc(l.name ?? 'Fundusz')}</b> <span class="tag">kat. ${esc(fundCategoryOf(l.asset))}</span>`
            : coin
              ? `<b>${esc(l.name ?? cryptoIdOf(l.asset))}</b> <span class="tag">kryptowaluta</span>`
              : `<b>${esc(l.asset)}</b> ${esc(l.name ?? MARKET.assets?.[l.asset]?.name ?? '')}`;
          const body =
            l.asset === 'manual'
              ? `<label class="field full">Nazwa aktywa<input data-lf="name" value="${esc(l.name ?? '')}" placeholder="np. Obligacje skarbowe EDO"></label>
                 <label class="field">Waluta<select data-lf="currency">${[...new Set([...CURRENCIES, l.currency || 'PLN'])].map((c) => `<option ${c === (l.currency || 'PLN') ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
                 <label class="field">Ilość<input data-lf="qty" inputmode="decimal" value="${esc(fmtQty(l.qty))}" placeholder="0"></label>
                 <label class="field">Wartość za sztukę dziś (${esc(curLabel(cur))})<input data-lf="value" inputmode="decimal" value="${esc(fmtInput(l.value))}" placeholder="0,00"></label>
                 <label class="field">Od kiedy<input type="date" data-lf="date" value="${esc(l.date)}"></label>`
              : `<div class="full lot-inst">${head}<div class="small muted">${esc(lotSource(l))}</div>${l.hint ? `<div class="small muted">${esc(l.hint)}</div>` : ''}${pence ? `<div class="small warn">${esc(pence)}</div>` : ''}</div>
                 ${lotQtyCostFields(l, fund, coin, cur)}
                 ${needsMark(l) ? `<label class="field full">Kurs teraz z XTB (${esc(curLabel(cur))}) – do wyceny i zysku<input data-lf="mark" inputmode="decimal" data-open="1" value="${esc(fmtInput(l.markNew))}" placeholder="${l.price > 0 ? `teraz ok. ${esc(fmtInput(lotPrice(MARKET, l, valuationDate())))}` : 'np. 143,22'}"><small>${lastMark(l) ? `Ostatnio wpisany: ${esc(fmtInput(lastMark(l)[1]))} (${esc(shortDate(lastMark(l)[0], true))}). ` : ''}Przepisz cenę z XTB (pozycja → aktualna cena). Liczy się dla wszystkich jednostek tego ETF-u, a dalej zmienia się razem z indeksem. Wartość, zysk i gotówkę z całego konta wygodniej przepisać w „Zgraj z XTB”.</small></label>` : ''}`;
          return `<div class="lot-row" data-lot="${i}">${body}<div class="lot-foot full"><span class="small muted" data-lot-val="${i}">${esc(lotSummary(l))}</span><button type="button" class="link small danger-text" data-lot-del="${i}">Usuń</button></div></div>`;
        })
        .join('') + fundSplitBlock()
    : '<p class="muted small">Brak aktywów. Dodaj instrument z oferty XTB (wyszukaj po nazwie, symbolu albo ISIN), fundusz ING TFI (np. z PPE), obligacje skarbowe, złoto, kryptowalutę albo inne aktywo z wyceną ręczną.</p>';
  updateLotsSum();
}

// Panel wyboru funduszu ING TFI i kategorii jednostek (w PPE zwykle E, F, S, T albo W – zależy od umowy pracodawcy).
function fillFundPanel() {
  const fSel = $('#ldf-fund');
  const cSel = $('#ldf-cat');
  if (!fundsData?.funds?.length) {
    fSel.innerHTML = '<option value="">Brak danych – pojawią się po najbliższej aktualizacji aplikacji</option>';
    cSel.innerHTML = '';
    $('#ldf-info').textContent = '';
    $('#ldf-ok').disabled = true;
    return;
  }
  $('#ldf-ok').disabled = false;
  if (!fSel.options.length || !fSel.value) {
    const groups = new Map();
    for (const f of [...fundsData.funds].sort((x, y) => FUND_TYPE_ORDER.indexOf(x.type) - FUND_TYPE_ORDER.indexOf(y.type) || x.name.localeCompare(y.name, 'pl'))) {
      if (!groups.has(f.type)) groups.set(f.type, []);
      groups.get(f.type).push(f);
    }
    fSel.innerHTML = [...groups].map(([type, list]) => `<optgroup label="${esc(cap(type))}">${list.map((f) => `<option value="${f.id}">${esc(f.name)}${f.cats.some((c) => FUND_PPE_CATEGORIES.includes(c)) ? '' : ' (bez kategorii PPE)'}</option>`).join('')}</optgroup>`).join('');
  }
  updateFundCats();
}
function updateFundCats() {
  const fund = fundsData?.funds?.find((f) => f.id === Number($('#ldf-fund').value));
  const cSel = $('#ldf-cat');
  if (!fund) return;
  const keep = cSel.value && fund.cats.includes(cSel.value) ? cSel.value : fundDefaultCategory(fund, lotsState?.fundCategory);
  cSel.innerHTML = fund.cats.map((c) => `<option value="${esc(c)}" ${c === keep ? 'selected' : ''}>${esc(c)} – ${esc(fundsData.categories?.[c] ?? '')}</option>`).join('');
  updateFundInfo();
}
function updateFundInfo() {
  const fund = fundsData?.funds?.find((f) => f.id === Number($('#ldf-fund').value));
  const cat = $('#ldf-cat').value;
  if (!fund || !cat) return;
  const last = fundQuotes(fundsData, fundSymbol(fund.id, cat)).at(-1);
  const ret = fund.ret?.[cat] ?? {};
  const r = (k, l) => (Number.isFinite(ret[k]) ? `${l} ${ret[k] < 0 ? '−' : '+'}${pct1(ret[k])}` : '');
  $('#ldf-info').innerHTML = `${last ? `Wycena jednostki: <b>${esc(NF2.format(last[1]))} ${esc(curLabel(fund.currency))}</b> (${esc(shortDate(last[0], true))}). ` : ''}${esc([r('12M', '12 mies.:'), r('YTD', 'od początku roku:'), r('60M', '5 lat:')].filter(Boolean).join(' · '))}<br><span class="muted">${esc(fund.umbrella)} · ryzyko ${esc(fund.risk ?? '–')}/7${fund.url ? ` · <a href="${esc(fund.url)}" target="_blank" rel="noopener">karta funduszu</a>` : ''}</span>`;
}
$('#ldf-fund').addEventListener('change', updateFundCats);
$('#ldf-cat').addEventListener('change', updateFundInfo);
$('#ld-add-fund').addEventListener('click', async () => {
  const box = $('#ld-fund');
  box.hidden = !box.hidden;
  $('#ld-picker').hidden = true;
  $('#ld-crypto').hidden = true;
  if (box.hidden) return;
  await needFunds();
  fillFundPanel();
});
$('#ldf-ok').addEventListener('click', () => {
  const fund = fundsData?.funds?.find((f) => f.id === Number($('#ldf-fund').value));
  const cat = $('#ldf-cat').value;
  if (!fund || !cat) return;
  const symbol = fundSymbol(fund.id, cat);
  addLibraryAsset(symbol, fund.name, fund.currency);
  const last = fundQuotes(fundsData, symbol).at(-1);
  lotsState.fundCategory = cat;
  lotsState.lots.push({ id: newId(), asset: symbol, name: fund.name, currency: fund.currency, qty: 0, price: 0, date: today(), hint: last ? `Ostatnia wycena jednostki: ${fmtInput(last[1])} ${curLabel(fund.currency)} (${shortDate(last[0], true)}). Liczbę jednostek i sumę wpłat znajdziesz w serwisie ING TFI24.` : '' });
  $('#ld-fund').hidden = true;
  renderLots();
  $('#ld-rows').lastElementChild?.querySelector('[data-lf="qty"]')?.focus();
});

function workingValue() {
  const at = valuationDate();
  const market = lotsMarket();
  let sum = 0;
  for (const l of lotsState.lots) {
    if (!(l.qty > 0)) continue;
    const lot = l.asset === 'manual' ? { ...l, marks: [[l.date, l.value ?? 0]] } : l;
    sum += lotValuePLN(market, lot, at) ?? 0;
  }
  return sum;
}

function updateLotsSum() {
  const now = workingValue();
  const delta = now - lotsState.before;
  const acur = acc(lotsState.accountId)?.currency || 'PLN';
  const rate = acur !== 'PLN' ? rateOn(MARKET, acur, valuationDate()) : null;
  $('#ld-sum').textContent = rate
    ? `Wartość aktywów: ${money(now / rate, acur)} (${zl(now)})${Math.abs(delta) >= 0.01 ? `, zmiana ${covered() ? '' : delta < 0 ? '−' : '+'}${money(Math.abs(delta) / rate, acur)}` : ''}.`
    : `Wartość aktywów: ${zl(now)}${Math.abs(delta) >= 0.01 ? ` (zmiana ${signed(delta)})` : ''}.`;
}

lotsForm.addEventListener('input', (ev) => {
  const el = ev.target;
  const row = el.closest('[data-lot]');
  if (!row || !el.dataset.lf) return;
  const l = lotsState.lots[Number(row.dataset.lot)];
  const k = el.dataset.lf;
  const num = () => Math.abs(parseAmount(el.value)) || 0;
  const setField = (name, v) => {
    const input = $(`[data-lf="${name}"]`, row);
    if (input && input !== el) input.value = fmtInput(v);
  };
  const done = () => {
    $(`[data-lot-val="${row.dataset.lot}"]`).textContent = lotSummary(l);
    updateLotsSum();
  };
  // Obligacje: rodzaj i data zakupu wyznaczają serię (i jej parametry z oferty), reszta to parametry z listu emisyjnego.
  if (isBondLot(l)) {
    const b = (l.bond ??= { type: 'EDO' });
    if (k === 'btype' || k === 'date') {
      if (k === 'btype') b.type = el.value;
      else l.date = el.value;
      applyBondSeries(l);
      return renderLots();
    }
    if (k === 'qty') l.qty = Math.floor(num());
    else if (k === 'bprice') l.price = Number(el.value) || BOND_NOMINAL;
    else if (k === 'rate1' || k === 'margin') {
      b[k] = num();
      b.auto = null;
    } else if (k === 'fee') {
      b.fee = num();
      b.feeSet = true;
    } else if (k === 'ike') b.ike = el.checked;
    else if (k === 'payTo') b.payTo = el.value;
    return done();
  }
  // Złoto: liczba sztuk × cena za sztukę; zapis w gramach czystego złota (wycena po cenie NBP za gram).
  if (isGoldLot(l)) {
    const g = (l.gold ??= { product: 'moneta-1oz' });
    if (k === 'gprod') {
      g.product = el.value;
      syncGold(l);
      return renderLots();
    }
    if (k === 'gmass' || k === 'gpurity') g[k === 'gmass' ? 'mass' : 'purity'] = num();
    else if (k === 'pieces') {
      l.pieces = num();
      if (l.costMode) {
        l.pprice = l.pieces > 0 ? (l.gcost ?? 0) / l.pieces : 0;
        setField('pprice', l.pprice);
      } else setField('gcost', l.pieces * (l.pprice || 0));
    } else if (k === 'pprice') {
      l.pprice = num();
      l.costMode = false;
      setField('gcost', (l.pieces || 0) * l.pprice);
    } else if (k === 'gcost') {
      l.gcost = num();
      l.costMode = true;
      l.pprice = l.pieces > 0 ? l.gcost / l.pieces : 0;
      setField('pprice', l.pprice);
    } else if (k === 'date') l.date = el.value;
    syncGold(l);
    return done();
  }
  // „Zainwestowano” i cena za sztukę są powiązane: kwota = ilość × cena. Ostatnio wpisane pole decyduje przy zmianie ilości.
  if (k === 'mark') l.markNew = num();
  else if (k === 'cost') {
    l.cost = num();
    l.costMode = true;
    l.price = l.qty > 0 ? l.cost / l.qty : 0;
    setField('price', l.price);
  } else if (k === 'qty' || k === 'price' || k === 'value') {
    l[k] = num();
    if (k === 'price') l.costMode = false;
    if (k === 'qty' && l.costMode) {
      l.price = l.qty > 0 ? (l.cost ?? 0) / l.qty : 0;
      setField('price', l.price);
    } else if (k !== 'value') setField('cost', l.qty * l.price);
  } else l[k] = el.value;
  if (k === 'asset' || k === 'currency') return renderLots();
  // Kurs z XTB wycenia też pozostałe pozycje tego samego instrumentu.
  lotsState.lots.forEach((x, i) => {
    if (x === l || (k === 'mark' && x.asset === l.asset)) $(`[data-lot-val="${i}"]`).textContent = lotSummary(x);
  });
  updateLotsSum();
});
lotsForm.addEventListener('change', (ev) => ev.target.dataset.lf === 'asset' && renderLots());
// Enter w polu łącznej sumy wpłat rozdziela ją na fundusze (zamiast zapisywać całe okno).
$('#ld-rows').addEventListener('keydown', (ev) => {
  if (ev.target.id !== 'ld-fundsum' || ev.key !== 'Enter') return;
  ev.preventDefault();
  splitFundTotal();
});
$('#ld-rows').addEventListener('click', (ev) => {
  if (ev.target.closest('[data-fund-split]')) return splitFundTotal();
  const b = ev.target.closest('[data-lot-del]');
  if (!b) return;
  lotsState.lots.splice(Number(b.dataset.lotDel), 1);
  renderLots();
});
$('#ld-add').addEventListener('click', () => {
  const box = $('#ld-picker');
  box.hidden = !box.hidden;
  $('#ld-fund').hidden = true;
  $('#ld-crypto').hidden = true;
  if (!box.hidden) lotPicker.focusInput();
});
$('#ld-add-manual').addEventListener('click', () => {
  lotsState.lots.push({ id: newId(), asset: 'manual', name: '', currency: 'PLN', qty: 1, price: 0, value: 0, date: today() });
  renderLots();
});

// Złoto: gramy czystego złota (z wyrobu i liczby sztuk) i cena za gram – do wyceny po cenie NBP.
function syncGold(l) {
  const fine = goldFine(l.gold) || 0;
  l.gold.pieces = l.pieces || 0;
  l.qty = fine ? Math.round((l.pieces || 0) * fine * 1e6) / 1e6 : 0;
  l.price = fine ? (l.pprice || 0) / fine : 0;
}
// Obligacje: seria z rodzaju i daty zakupu; parametry z tabeli aplikacji (oferta obligacjeskarbowe.pl), gdy ją znamy.
function applyBondSeries(l) {
  const b = l.bond;
  const code = bondSeries(b.type, l.date);
  l.asset = `${BOND_PREFIX}${code ?? ''}`;
  l.name = code ?? '';
  const p = bondSeriesParams(bondData, code);
  if (p) {
    b.rate1 = p.rate1;
    if (BOND_TYPES[b.type].kind !== 'stale') b.margin = p.margin;
    else delete b.margin;
    if (!b.feeSet && Number.isFinite(p.fee)) b.fee = p.fee;
    b.auto = code;
  } else if (b.auto) {
    // Wartości podpowiedziane dla innej serii nie pasują do tej – do uzupełnienia.
    delete b.rate1;
    delete b.margin;
    b.auto = null;
  }
  if (!b.feeSet && !p) b.fee = bondDefaultFee(b.type, l.date);
}
const closeLotPanels = () => ['#ld-picker', '#ld-fund', '#ld-crypto'].forEach((s) => ($(s).hidden = true));
const focusLastLot = (field) => $('#ld-rows').lastElementChild?.querySelector(`[data-lf="${field}"]`)?.focus();

$('#ld-add-bond').addEventListener('click', async () => {
  closeLotPanels();
  await ensureBondData();
  const a = acc(lotsState.accountId);
  const l = { id: newId(), asset: BOND_PREFIX, name: '', currency: 'PLN', qty: 0, price: BOND_NOMINAL, date: today(), bond: { type: 'EDO', ike: /\bik(e|ze)\b/i.test(a?.name ?? '') || ['IKE', 'IKZE'].includes(a?.gemAccount) } };
  applyBondSeries(l);
  lotsState.lots.push(l);
  renderLots();
  focusLastLot('qty');
});
$('#ld-add-gold').addEventListener('click', async () => {
  closeLotPanels();
  await needGold();
  addLibraryAsset(GOLD_ASSET, 'Złoto', 'PLN');
  lotsState.lots.push({ id: newId(), asset: GOLD_ASSET, name: 'Złoto', currency: 'PLN', qty: 0, price: 0, date: today(), gold: { product: 'moneta-1oz' }, pieces: 0, pprice: 0 });
  renderLots();
  focusLastLot('pieces');
});

// Kryptowaluty: wyszukiwarka wśród największych kryptowalut (lista z pliku data/krypto.js).
const fmtCoinPrice = (x) => (x >= 1 ? NF2.format(x) : String(Number(x.toPrecision(3))).replace('.', ','));
function renderCryptoList() {
  const list = $('#ldc-list');
  const info = $('#ldc-info');
  if (!cryptoData?.coins?.length) {
    list.innerHTML = '';
    info.textContent = 'Kursy kryptowalut pojawią się po najbliższej aktualizacji aplikacji.';
    return;
  }
  const items = cryptoSearch(cryptoData, $('#ldc-q').value, 12);
  list.innerHTML = items
    .map((c) => {
      const last = cryptoQuotes(cryptoData, c.id).at(-1);
      const meta = [c.rank ? `#${c.rank}` : '', last ? `${fmtCoinPrice(last[1])} zł` : '', Number.isFinite(c.ch?.d1) ? `24 h ${c.ch.d1 < 0 ? '−' : '+'}${pct1(c.ch.d1)}` : ''].filter(Boolean).join(' · ');
      return `<button type="button" role="option" class="inst-opt" data-coin="${esc(c.id)}"><span class="inst-sym">${esc(c.symbol)}</span><span class="inst-name">${esc(c.name)}</span><span class="inst-meta">${esc(meta)}</span></button>`;
    })
    .join('');
  info.textContent = items.length ? `Kursy z CoinGecko (${shortDate(cryptoData.asOf, true)}) – ${cryptoData.coins.length} największych kryptowalut.` : 'Brak wyników – spróbuj symbolu (np. BTC) albo nazwy. Kryptowalutę spoza listy dodasz jako „Inne aktywo”.';
}
$('#ld-add-crypto').addEventListener('click', async () => {
  const box = $('#ld-crypto');
  const show = box.hidden;
  closeLotPanels();
  box.hidden = !show;
  if (!show) return;
  await needCrypto();
  renderCryptoList();
  $('#ldc-q').focus();
});
$('#ldc-q').addEventListener('input', renderCryptoList);
$('#ldc-q').addEventListener('keydown', (ev) => {
  if (ev.key !== 'Enter') return;
  ev.preventDefault();
  $('#ldc-list .inst-opt')?.click();
});
$('#ldc-list').addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-coin]');
  const c = b && cryptoInfo(cryptoData, b.dataset.coin);
  if (!c) return;
  const symbol = cryptoSymbol(c.id);
  const name = `${c.name} (${c.symbol})`;
  addLibraryAsset(symbol, name, 'PLN');
  lotsState.lots.push({ id: newId(), asset: symbol, name, currency: 'PLN', qty: 0, price: 0, date: today(), hint: 'Ilość i średnią cenę zakupu znajdziesz w aplikacji giełdy lub portfela.' });
  $('#ldc-q').value = '';
  $('#ld-crypto').hidden = true;
  renderLots();
  focusLastLot('qty');
});
lotsForm.addEventListener('submit', (ev) => {
  ev.preventDefault();
  const a = acc(lotsState.accountId);
  const errors = [];
  lotsState.lots.forEach((l, i) => {
    const n = i + 1;
    if (isBondLot(l)) {
      const b = l.bond ?? {};
      if (!(Number.isInteger(l.qty) && l.qty >= 1)) errors.push(`Pozycja ${n}: podaj liczbę obligacji (całkowitą).`);
      if (!(b.rate1 > 0 && b.rate1 < 50)) errors.push(`Pozycja ${n}: podaj oprocentowanie w pierwszym okresie (np. 5,35).`);
      if (BOND_TYPES[b.type]?.kind !== 'stale' && !(Number.isFinite(b.margin) && b.margin >= 0 && b.margin < 20)) errors.push(`Pozycja ${n}: podaj marżę (np. 2,00).`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(l.date ?? '') || l.date > today() || l.date < '2000-01-01') errors.push(`Pozycja ${n}: podaj datę zakupu obligacji (nie z przyszłości).`);
      return;
    }
    if (isGoldLot(l) && !goldFine(l.gold)) errors.push(`Pozycja ${n}: podaj masę i próbę wyrobu ze złota.`);
    if (!(l.qty > 0)) errors.push(`Pozycja ${n}: podaj ${isFundLot(l) ? 'liczbę jednostek' : isGoldLot(l) ? 'liczbę sztuk' : 'ilość'}.`);
    if (l.asset === 'manual' ? !(l.value > 0) : !(l.price > 0)) errors.push(`Pozycja ${n}: podaj ${l.asset === 'manual' ? 'wartość' : isFundLot(l) ? 'sumę wpłat albo średnią cenę jednostki' : 'cenę zakupu albo kwotę'}.`);
    if (l.asset === 'manual' && !String(l.name ?? '').trim()) errors.push(`Pozycja ${n}: podaj nazwę.`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(l.date ?? '')) errors.push(`Pozycja ${n}: podaj datę.`);
  });
  if (errors.length) {
    $('#ld-errors').textContent = errors.join(' ');
    return;
  }
  const cashRaw = lotsForm.elements.cash.value.trim();
  const cashTarget = cashRaw ? parseAmount(cashRaw) : null;
  if (cashRaw && !Number.isFinite(cashTarget)) {
    $('#ld-errors').textContent = 'Nie rozpoznano kwoty wolnej gotówki.';
    return;
  }
  const t = valuationDate();
  const marks = typedMarks();
  const lots = lotsState.lots.map((l) => {
    if (l.asset !== 'manual') {
      const out = { id: l.id, asset: l.asset, name: l.name, currency: l.currency, qty: l.qty, price: Math.round(l.price * 1e6) / 1e6, date: l.date, since: l.since };
      if (l.mark) out.mark = l.mark;
      // Kurs waluty do kosztu zakupu zapamiętany przy zapisie (koszt w złotych nie zmieni się po publikacji kursu NBP).
      const lcur = lotCurrency(MARKET, l);
      const old = (a.lots ?? []).find((x) => x.id === l.id);
      const fx = lcur === 'PLN' ? null : old && old.date === l.date && old.fxCost > 0 ? old.fxCost : rateOn(MARKET, lcur, l.date);
      if (fx) out.fxCost = fx;
      if (l.planId) out.planId = l.planId;
      if (isGoldLot(l)) out.gold = { product: l.gold.product, pieces: l.pieces, ...(goldProduct(l.gold.product)?.fine ? {} : { mass: l.gold.mass, purity: l.gold.purity }) };
      if (isBondLot(l)) {
        // Obligacje: seria z rodzaju i daty, parametry z listu emisyjnego; wypłaty zapisujemy od dnia dodania do dziennika.
        const b = l.bond;
        const code = bondSeries(b.type, l.date);
        Object.assign(out, { asset: `${BOND_PREFIX}${code}`, name: code, currency: 'PLN', price: l.price === 99.9 ? 99.9 : BOND_NOMINAL });
        out.bond = { type: b.type, rate1: b.rate1, fee: Number.isFinite(b.fee) ? b.fee : bondDefaultFee(b.type, l.date), trackFrom: old?.bond?.trackFrom ?? t };
        if (BOND_TYPES[b.type].kind !== 'stale') out.bond.margin = b.margin;
        if (b.ike) out.bond.ike = true;
        if (b.payTo) out.bond.payTo = b.payTo;
        if (old?.bond?.rates) out.bond.rates = old.bond.rates;
      }
      return out;
    }
    // Aktywo z wyceną ręczną: każda zmiana wartości to nowy punkt historii (do wykresu majątku).
    const old = (a.lots ?? []).find((x) => x.id === l.id);
    let marks = old?.marks?.map((m) => [...m]) ?? [];
    if (!marks.length) marks = [[l.date, l.value]];
    else if (Math.abs(marks.at(-1)[1] - l.value) > 0.004) {
      if (marks.at(-1)[0] === t) marks.at(-1)[1] = l.value;
      else marks.push([t, l.value]);
    }
    if (marks.length === 1 || l.date < marks[1][0]) marks[0][0] = l.date;
    return { id: l.id, asset: 'manual', name: l.name.trim(), currency: l.currency || 'PLN', qty: l.qty, price: marks[0][1], date: l.date, since: l.since, marks };
  });
  const settleCash = lotsForm.elements.settle.checked;
  closeDialog(LOTS);
  undoable(cashTarget !== null ? 'Zapisano aktywa i wolną gotówkę.' : 'Zapisano aktywa.', () => {
    const target = acc(lotsState.accountId);
    // Rozliczenie z gotówką: nowa pozycja liczy się osobno od dziś (wcześniej jej wartość była w saldzie gotówki),
    // a usunięta to sprzedaż – zostaje w historii do dziś. Bez rozliczenia usunięta pozycja znika całkiem.
    const oldActive = (target.lots ?? []).filter((l) => !lotClosed(l));
    const closed = (target.lots ?? []).filter(lotClosed);
    const kept = new Set(lots.map((l) => l.id));
    const sold = settleCash ? oldActive.filter((l) => !kept.has(l.id)).map((l) => ({ ...l, until: t })) : [];
    for (const l of lots) {
      if (settleCash && !oldActive.some((o) => o.id === l.id)) l.since = t;
      if (!l.since) delete l.since;
    }
    const all = [...closed, ...sold, ...lots];
    if (all.length) target.lots = all;
    else delete target.lots;
    for (const [asset, e] of marks) keepBrokerPrice(target, asset, e);
    const market = marks.length ? withBrokerPrices(MARKET, fin) : MARKET;
    if (lotsState.fundCategory) target.fundCategory = lotsState.fundCategory;
    const cur = target.currency || 'PLN';
    if (settleCash) {
      // Gotówka zmienia się tylko o kupno i sprzedaż (nowe, usunięte pozycje i zmiany ilości) – nie o zmianę wyceny.
      const delta = round2(holdingsTradeDelta(market, oldActive, lots, sold, t));
      const cash = Math.abs(delta) < 0.01 ? null : cur === 'PLN' ? -delta : convert(MARKET, -delta, 'PLN', cur, t);
      if (cash !== null) {
        const tx = { id: newId(), type: 'korekta', amount: -delta, date: t, accountId: target.id, merchant: delta > 0 ? 'Kupno aktywów (z gotówki na koncie)' : 'Sprzedaż aktywów (na gotówkę na koncie)', source: 'reczne', createdAt: Date.now(), updatedAt: Date.now() };
        if (cur !== 'PLN') tx.accountAmount = cash;
        fin.txs.push(tx);
      }
    }
    // Wolna gotówka wg XTB: saldo konta ustawione na podaną kwotę (reszta wartości konta to aktywa i ich zysk).
    if (cashTarget !== null && Math.abs(balances(fin)[target.id] - cashTarget) >= 0.005) adjustBalance(fin, target.id, cashTarget, { date: t, newId, market: MARKET, note: 'Wolna gotówka wg brokera' });
  });
});

// ---------- Zgraj z XTB ----------
// Użytkownik przepisuje z aplikacji XTB wartość i zysk każdego ETF-u oraz gotówkę, a brokerSync (broker.js) mówi, co trzeba
// poprawić w dzienniku.
const BROKER = $('#broker-dialog');
const brokerForm = $('form', BROKER);
let brokerState = null; // { accountId, assets: [symbol, …], loss: [czy strata, …], cash – ile jest pól z gotówką }

function openBroker(accountId) {
  const a = acc(accountId);
  const held = a ? [...brokerHoldings(a, MARKET, today()).values()] : [];
  if (!held.length) return;
  const cur = esc(curLabel(a.currency));
  brokerState = { accountId, assets: held.map((h) => h.asset), loss: held.map((h) => h.gain < 0), cash: 1 };
  $('#bk-title').textContent = `Zgraj z XTB: ${a.name}`;
  const now = Date.now();
  const again = held.map((h) => brokerAgain(MARKET, h.asset, now));
  const { open } = exchangeNow(symbolMarket(held[0].asset), now);
  const when = again.includes('pozniej') ? ' Te ceny wystarczą do następnej sesji. Żeby zgadzały się też później, zgraj konto jeszcze raz po zwykłej sesji, po 18:00.'
    : again.includes('dzis') ? ' Giełda jest teraz otwarta i kursy się zmieniają. Żeby ceny zgadzały się też w następne dni, zgraj konto po 18:00.'
    : open ? ' Giełda jest teraz otwarta i kursy się zmieniają, więc najdokładniej wyjdzie po jej zamknięciu.' : '';
  $('#bk-info').textContent = `Otwórz to konto w aplikacji XTB i przepisz liczby. Puste pola pomijam.${when}`;
  // Ten sam ETF kupiony osobno i w planie (albo w kilku planach) jest w XTB w kilku miejscach.
  const planName = (id) => a.plans?.find((p) => p.id === id)?.name;
  const places = ({ lots }) => {
    const plans = [...new Set(lots.map((l) => planName(l.planId)).filter(Boolean))];
    const own = lots.some((l) => !planName(l.planId));
    return plans.length + own > 1 ? `Masz go ${own ? 'osobno i ' : ''}w ${plans.length > 1 ? 'planach' : 'planie'} ${listText(plans.map((n) => `„${n}”`))}, więc wpisz sumę.` : '';
  };
  // Znak zysku ustawia przycisk, bo klawiatura iPhone'a z cyframi nie ma minusa.
  $('#bk-rows').innerHTML = held
    .map((h, i) => `<div class="lot-row"><div class="full lot-inst"><b>${esc(h.asset)}</b> ${esc(h.name ?? MARKET.assets?.[h.asset]?.name ?? '')}${places(h) ? `<div class="small muted">${esc(places(h))}</div>` : ''}</div>
      <label class="field">Wartość (${cur})<input name="value:${esc(h.asset)}" inputmode="decimal" placeholder="0,00" autocomplete="off"><small id="bk-note-v${i}"></small></label>
      <div class="field"><label for="bk-gain${i}">Zysk (${cur})</label><span class="bk-gain"><button type="button" class="btn" id="bk-sign${i}" data-bk-sign="${i}"></button><input name="gain:${esc(h.asset)}" id="bk-gain${i}" inputmode="decimal" placeholder="0,00" autocomplete="off"></span><small id="bk-note-g${i}"></small></div>
      <label class="field full" id="bk-units${i}" hidden>Liczba jednostek<input name="units:${esc(h.asset)}" inputmode="decimal" placeholder="0" autocomplete="off"></label>
      <div class="full small" id="bk-msg${i}"></div></div>`)
    .join('');
  $('#bk-cash-label').textContent = `Wolna gotówka (${curLabel(a.currency)})`;
  $('#bk-cash').innerHTML = brokerCashField(0);
  brokerForm.elements.shares.checked = true;
  updateBroker();
  dialogOpen(BROKER);
  // Notowania ETF-ów mogą się jeszcze wczytywać.
  ensureLibraryAssets().then((added) => added && brokerState?.accountId === accountId && updateBroker());
}
const brokerCashField = (i) => `<input name="cash${i}" id="bk-cash${i}" inputmode="decimal" placeholder="0,00" autocomplete="off"${i ? ' aria-label="Kolejna kwota wolnej gotówki"' : ''}>`;

// Liczby z pól: puste to null, a bad mówi, że w którymś polu nie ma liczby.
function readBroker() {
  let bad = false;
  const num = (name, ok = (x) => x >= 0) => {
    const raw = brokerForm.elements[name]?.value.trim();
    if (!raw) return null;
    const x = parseAmount(raw);
    if (ok(x)) return x;
    bad = true;
    return null;
  };
  const assets = {};
  brokerState.assets.forEach((asset, i) => {
    const gain = num(`gain:${asset}`);
    assets[asset] = { value: num(`value:${asset}`), gain: gain && brokerState.loss[i] ? -gain : gain, units: num(`units:${asset}`, (x) => x > 0) };
  });
  const cash = Array.from({ length: brokerState.cash }, (_, i) => num(`cash${i}`)).filter((x) => x !== null);
  return { assets, cash: cash.length ? round2(cash.reduce((s, x) => s + x, 0)) : null, bad };
}

// Co się zmieni przy tym ETF-ie albo czego jeszcze brakuje.
function brokerMessage(r, typed) {
  const price = (x) => `${NF2.format(x)} ${curLabel(r.currency)}`;
  const units = (x) => qtyText(x, 4);
  const cur = acc(brokerState.accountId).currency;
  if (r.ask === 'zero') return 'Jeśli te jednostki są sprzedane, usuń je w „Aktywa”, a tu zostaw puste pola.';
  if (r.ask === 'zysk') return typed.gain === null ? 'Wartość różni się od tej w aplikacji o ponad 5%. Wpisz też zysk, a sprawdzę, co się zmieniło.' : 'Zysk nie pasuje do wartości. Sprawdź obie liczby.';
  if (r.ask === 'wartosc') return 'Zysk bardzo różni się od tego w aplikacji. Wpisz też wartość, a sprawdzę, co się zmieniło.';
  if (r.ask === 'jednostki') return `Te liczby nie pasują do jednostek w aplikacji (${units(r.units)} szt.). Wpisz też liczbę jednostek z XTB.`;
  if (r.ask === 'plan') return `Koszt zakupu jest inny niż w aplikacji. Może wpłaty do planu podzieliły się inaczej, więc przepisz też ${listText(r.missing)}.`;
  if (r.ask) return 'Brakuje kursu waluty. Spróbuj jeszcze raz, gdy aplikacja wczyta kursy.';
  if (r.fix === 'zakup') return `Dopiszę brakujący zakup: ${units(r.newUnits - r.units)} szt. po ${price((r.newCost - r.cost) / (r.newUnits - r.units) / r.rate)}, z dzisiejszą datą.`;
  if (Math.abs(r.newUnits - r.units) > 5e-5) return `Poprawię liczbę jednostek: ${units(r.newUnits)} zamiast ${units(r.units)}${r.fix === 'podzial' ? ', bo wpłaty do planu podzieliły się w XTB inaczej' : ''}.`;
  if (Math.abs(r.newCost - r.cost) >= 1) return `Poprawię koszt zakupu: ${money(r.newCost, cur)} zamiast ${money(r.cost, cur)}.`;
  const [now, before] = [r.newValue / r.newUnits / r.rate, r.value / r.units / r.rate];
  return Math.abs(now - before) >= 0.005 ? `Poprawię cenę jednostki: ${price(now)} zamiast ${price(before)}.` : '';
}
const listText = (list) => list.join(', ').replace(/, ([^,]*)$/, ' i $1');

function updateBroker() {
  const a = acc(brokerState.accountId);
  const cur = a.currency || 'PLN';
  const typed = readBroker();
  const sync = brokerSync(fin, a.id, typed, { market: MARKET, today: today(), newId });
  const held = brokerHoldings(a, MARKET, today());
  const note = (el, app, value, text = '') => {
    const same = value !== null && Math.abs(value - app) < 0.005;
    el.textContent = same ? 'zgadza się ✓' : `${text}w aplikacji: ${Number.isFinite(app) ? money(app, cur) : 'brak kursu'}`;
    el.className = same ? 'pos' : '';
  };
  $('#bk-errors').textContent = '';
  brokerState.assets.forEach((asset, i) => {
    const { value, gain, units } = typed.assets[asset];
    const row = sync.rows.find((r) => r.asset === asset);
    note($(`#bk-note-v${i}`), held.get(asset).value, value);
    note($(`#bk-note-g${i}`), held.get(asset).gain, gain);
    const loss = brokerState.loss[i];
    const hide = covered() && !brokerForm.elements[`gain:${asset}`].dataset.seen;
    const sign = $(`#bk-sign${i}`);
    sign.textContent = hide ? '±' : loss ? '−' : '+';
    sign.setAttribute('aria-label', hide ? 'Zysk czy strata' : loss ? 'Strata, zmień na zysk' : 'Zysk, zmień na stratę');
    $(`#bk-units${i}`).hidden = row?.ask !== 'jednostki' && units === null;
    $(`#bk-msg${i}`).textContent = row ? brokerMessage(row, typed.assets[asset]) : '';
    $(`#bk-msg${i}`).className = `full small${row?.ask ? ' warn' : ''}`;
  });
  note($('#bk-cash-note'), freeCash(a), typed.cash, brokerState.cash > 1 && typed.cash !== null ? `razem ${money(typed.cash, cur)} · ` : '');

  const ready = !sync.rows.some((r) => r.ask) && (sync.rows.length || typed.cash !== null);
  const { total, gain } = sync.after;
  const lines = [];
  if (ready && sync.rows.some((r) => r.fix === 'zakup') && typed.cash === null) lines.push('Wpisz też wolną gotówkę, bo dopisany zakup ją zmniejszył.');
  if (ready && sync.rest && typed.cash === null) lines.push(sync.rest > 0 ? `Z wpłat do planu zostało ${esc(money(sync.rest, cur))}, więc dopiszę tę kwotę do wolnej gotówki.` : `Zakupy w planie kosztowały o ${esc(money(-sync.rest, cur))} więcej, więc odejmę tę kwotę od wolnej gotówki.`);
  if (ready) {
    // Tak samo liczy procent XTB: od wartości konta bez zysku.
    const percent = total > gain ? ` (${gain < 0 ? '−' : ''}${NF2.format((Math.abs(gain) / (total - gain)) * 100)}%)` : '';
    const all = typed.cash !== null && brokerState.assets.every((s) => typed.assets[s].value !== null && typed.assets[s].gain !== null) && (a.lots ?? []).every((l) => held.has(l.asset) || !lotActive(l, today()));
    lines.push(`Po zapisaniu: <b>${esc(money(total, cur))}</b> razem z gotówką, zysk <b class="${signCls(gainClass(gain))}">${esc(gainMoney(gain, null, cur))}</b>${percent}. ${all ? 'Tyle samo powinno być w XTB.' : 'Żeby suma była taka jak w XTB, przepisz wszystkie ETF-y i gotówkę.'}`);
  }
  $('#bk-result').innerHTML = lines.length ? `<div class="banner good" style="color:var(--ink)">${lines.join('<br>')}</div>` : '';
  $('#bk-shares').hidden = !ready || !sync.shares.length;
  $('#bk-shares span').textContent = sync.shares.map((s) => `Popraw też udziały w planie „${a.plans.find((p) => p.id === s.planId).name}”: ${s.items.map((i) => `${i.asset} ${i.pct}%`).join(', ')}. Bez tego następna wpłata podzieli się inaczej niż w XTB.`).join(' ');
  return { typed, sync, ready };
}

const brokerEdit = (ev) => {
  // Znak wpisany albo wklejony razem z zyskiem ustawia przycisk.
  const i = brokerState.assets.findIndex((asset) => ev.target.name === `gain:${asset}`);
  const sign = i < 0 ? null : ev.target.value.match(/[-−–+]/)?.[0];
  if (!sign) return;
  brokerState.loss[i] = sign !== '+';
  ev.target.value = ev.target.value.replace(/[-−–+]/g, '');
};
let brokerTimer = null;
brokerForm.addEventListener('input', (ev) => {
  brokerEdit(ev);
  // Komunikaty czekają na chwilę przerwy, bo przy niepełnej liczbie tylko by migały.
  clearTimeout(brokerTimer);
  brokerTimer = setTimeout(() => BROKER.open && updateBroker(), 500);
});
brokerForm.addEventListener('change', (ev) => {
  brokerEdit(ev);
  updateBroker();
});
brokerForm.addEventListener('click', (ev) => {
  const sign = ev.target.closest('[data-bk-sign]');
  if (!sign) return;
  const i = Number(sign.dataset.bkSign);
  brokerState.loss[i] = !brokerState.loss[i];
  brokerForm.elements[`gain:${brokerState.assets[i]}`].dataset.seen = '1';
  updateBroker();
});
$('#bk-cash-more').addEventListener('click', () => {
  const i = brokerState.cash++;
  $('#bk-cash').insertAdjacentHTML('beforeend', brokerCashField(i));
  $(`#bk-cash${i}`)?.focus();
});
$('#bk-lots').addEventListener('click', () => {
  closeDialog(BROKER);
  openLots(brokerState.accountId);
});
brokerForm.addEventListener('submit', (ev) => {
  ev.preventDefault();
  const { typed, sync, ready } = updateBroker();
  const unclear = sync.rows.filter((r) => r.ask).map((r) => r.asset);
  if (typed.bad || !ready) {
    $('#bk-errors').textContent = typed.bad ? 'Wpisz same liczby, np. 1234,56.' : unclear.length ? `${listText(unclear)} na razie nie zapiszę – wyjaśnienie jest pod polami. Możesz też zostawić je puste.` : 'Przepisz z XTB przynajmniej jedną liczbę.';
    return;
  }
  const shares = brokerForm.elements.shares.checked ? sync.shares : [];
  closeDialog(BROKER);
  undoable('Zgrane z XTB.', () => {
    fin = sync.fin;
    const { plans } = acc(brokerState.accountId);
    for (const s of shares) for (const item of plans.find((p) => p.id === s.planId).items) item.pct = s.items.find((i) => i.asset === item.asset).pct;
  });
});

// ---------- Plany inwestycyjne: edycja planu i wpłata do planu ----------
const PLAN = $('#plan-dialog');
const planForm = $('form', PLAN);
let planState = null;

const planPicker = instPicker({
  placeholder: 'Szukaj ETF-u lub akcji z XTB',
  extra: () => gemAssets().map(([symbol, a]) => ({ symbol, name: a.name, currency: a.currency })),
  onPick: async (it) => {
    await needQuotes();
    if (!MARKET.assets?.[it.symbol]) addLibraryAsset(it.symbol, it.name, it.currency);
    addPlanItem({ asset: it.symbol, name: it.name, currency: it.currency });
    planPicker.reset();
    $('#pl-picker').hidden = true;
  },
});

// Ceny do planu: biblioteka XTB i fundusze ING TFI dla instrumentów, których jeszcze nie ma w wycenie.
async function ensurePlanAssets(items) {
  const coin = (i) => String(i.asset).startsWith(CRYPTO_PREFIX);
  if (items.some(coin)) await needCrypto();
  if (items.some((i) => String(i.asset).startsWith(FUND_PREFIX))) await needFunds();
  if (items.some((i) => !String(i.asset).startsWith(FUND_PREFIX) && !coin(i))) await needQuotes();
  for (const i of items) if (!MARKET.assets?.[i.asset]) addLibraryAsset(i.asset, i.name, i.currency);
}

// Wolna gotówka na koncie (w walucie konta).
const freeCash = (a) => balances(fin)[a.id] ?? 0;
function planFromOptions(a, selected) {
  const others = fin.accounts.filter((x) => x.id !== a.id && !x.archived && !isLoan(x) && !isCard(x) && (!isLent(x) || x.id === selected));
  const opt = (v, l) => `<option value="${esc(v)}" ${v === selected ? 'selected' : ''}>${esc(l)}</option>`;
  return `${opt(a.id, `Z wolnej gotówki na tym koncie${covered() ? '' : ` (${money(freeCash(a), a.currency)})`}`)}${others.map((x) => opt(x.id, `Nowy przelew z konta: ${x.name}`)).join('')}${opt(PLAN_EXTERNAL, 'Spoza aplikacji (np. składka pracodawcy do PPE)')}`;
}
const defaultPlanFrom = (a) => planDefaultSource(a, freeCash(a), defaultAccount('przelew'));

function addPlanItem(item) {
  const d = planState?.draft;
  if (!d || d.items.some((i) => i.asset === item.asset)) return;
  const used = d.items.reduce((s, i) => s + (Number(i.pct) || 0), 0);
  d.items.push({ asset: item.asset, name: item.name, currency: item.currency || 'PLN', pct: Math.max(0, round2(100 - used)) });
  renderPlanEdit();
}

function openPlan(accountId, planId) {
  const a = acc(accountId);
  if (!a) return;
  const p = planId ? (a.plans ?? []).find((x) => x.id === planId) : null;
  // Nowy plan: instrumenty z konta z udziałami według obecnej wartości (do poprawienia).
  let items = [];
  if (!p) {
    const at = valuationDate();
    const byAsset = new Map();
    for (const l of (a.lots ?? []).filter((x) => !x.until && x.asset !== 'manual' && !isBondLot(x) && !isGoldLot(x))) byAsset.set(l.asset, { l, v: (byAsset.get(l.asset)?.v ?? 0) + (lotValuePLN(MARKET, l, at) ?? 0) });
    const total = [...byAsset.values()].reduce((s, x) => s + x.v, 0);
    let left = 100;
    items = [...byAsset.values()].map(({ l, v }, k, arr) => {
      const pct = k === arr.length - 1 ? left : total > 0 ? Math.round((v / total) * 100) : Math.round(100 / arr.length);
      left -= pct;
      return { asset: l.asset, name: l.name, currency: lotCurrency(MARKET, l), pct };
    });
  }
  planState = { mode: 'edit', accountId, planId: p?.id ?? null, draft: p ? JSON.parse(JSON.stringify(p)) : { id: newId(), name: /ppe/i.test(a.name) ? 'PPE – podział wpłat' : '', items, recurring: null, log: [] } };
  $('#pl-title').textContent = p ? `Plan: ${p.name}` : 'Nowy plan inwestycyjny';
  $('#pl-delete').hidden = !p;
  $('#pl-ok').textContent = 'Zapisz plan';
  if (!$('#pl-picker').firstChild) $('#pl-picker').append(planPicker);
  $('#pl-picker').hidden = true;
  $('#pl-errors').textContent = '';
  renderPlanEdit();
  dialogOpen(PLAN);
}

function planSumText() {
  const sum = round2(planState.draft.items.reduce((x, i) => x + (Number(i.pct) || 0), 0));
  const el = $('#pl-sum');
  if (el) {
    el.textContent = `Suma udziałów: ${pctNum(sum)}%${Math.abs(sum - 100) > 0.011 ? ` – brakuje ${pctNum(round2(100 - sum))}%` : ' ✓'}`;
    el.className = Math.abs(sum - 100) > 0.011 ? 'warn' : 'pos';
  }
}

function renderPlanEdit() {
  const a = acc(planState.accountId);
  const d = planState.draft;
  const cur = a.currency || 'PLN';
  const r = d.recurring;
  const held = [...new Map((a.lots ?? []).filter((l) => !l.until && l.asset !== 'manual' && !isBondLot(l) && !isGoldLot(l)).map((l) => [l.asset, l])).values()].filter((l) => !d.items.some((i) => i.asset === l.asset));
  $('#pl-body').innerHTML = `<label class="field">Nazwa planu<input id="pl-name" maxlength="60" value="${esc(d.name)}" placeholder="np. Plan globalny"></label>
  <div class="ln-sec">Instrumenty i udziały (%)</div>
  <div id="pl-items">${d.items.map((i, k) => `<div class="plan-item"><span><b>${esc(planItemLabel(i))}</b> <span class="muted">${esc(String(i.asset).startsWith(FUND_PREFIX) ? '' : i.name ?? '')}</span></span><input data-pl-pct="${k}" inputmode="decimal" data-open="1" value="${esc(fmtInput(i.pct))}" aria-label="Udział ${esc(planItemLabel(i))} w procentach"><button type="button" class="link small danger-text" data-pl-del="${k}">usuń</button></div>`).join('') || '<p class="small muted">Dodaj instrumenty poniżej.</p>'}</div>
  <p class="small"><span id="pl-sum"></span>${d.items.length > 1 ? ' · <button type="button" class="link small" data-pl-even="1">rozłóż po równo</button>' : ''}</p>
  ${d.items.length > 1 ? '<p class="small muted">Udział 0% – instrument zostaje w planie i na koncie, ale wpłaty na niego nie idą (np. gdy w PPE całą składkę wpłacasz do jednego funduszu).</p>' : ''}
  ${held.length ? `<label class="field">Dodaj z aktywów tego konta<select id="pl-add-held"><option value="">— wybierz —</option>${held.map((l) => `<option value="${esc(l.asset)}">${esc(lotLabel(l))}</option>`).join('')}</select></label>` : ''}
  <div class="row-btns"><button type="button" class="btn small" data-pl-xtb="1">+ Instrument z XTB</button><button type="button" class="btn small" data-pl-fund="1">+ Fundusz ING TFI</button><button type="button" class="btn small" data-pl-crypto="1">+ Kryptowaluta</button></div>
  <div id="pl-crypto" class="ld-fund" hidden><label class="field">Kryptowaluta<select id="plc-coin"></select></label><button type="button" class="btn small primary" data-plc-ok="1">Dodaj kryptowalutę</button></div>
  <div id="pl-fund" class="ld-fund" hidden><label class="field">Fundusz<select id="plf-fund"></select></label><label class="field">Kategoria jednostek<select id="plf-cat"></select></label><button type="button" class="btn small primary" data-plf-ok="1">Dodaj fundusz</button></div>
  <div class="ln-sec">Wpłata cykliczna</div>
  <label class="check small"><input type="checkbox" id="pl-rec" ${r ? 'checked' : ''}> <span>Co miesiąc wpłacam stałą kwotę (np. zlecenie stałe do XTB albo składka do PPE)</span></label>
  <div id="pl-rec-box" ${r ? '' : 'hidden'}>
    <div class="two"><label class="field">Kwota (${esc(curLabel(cur))})<input id="pl-rec-amount" inputmode="decimal" value="${esc(fmtInput(r?.amount))}" placeholder="np. 500"></label><label class="field">Dzień miesiąca<input id="pl-rec-day" inputmode="numeric" value="${esc(r?.day ?? '')}" placeholder="np. 10"></label></div>
    <label class="field">Najbliższa wpłata<input type="date" id="pl-rec-next" value="${esc(r?.nextDate ?? '')}"></label>
    <label class="field">Skąd pieniądze<select id="pl-rec-from"></select></label>
    <label class="check small"><input type="checkbox" id="pl-rec-auto" ${!r || r.auto ? 'checked' : ''}> <span>Kupuj automatycznie w dniu wpłaty (po cenach z tego dnia). Bez zaznaczenia aplikacja poprosi o potwierdzenie kwoty.</span></label>
  </div>
  <p class="small muted">Wpłata do planu dzieli kwotę według udziałów i kupuje jednostki po cenach z dnia wpłaty. Plan nie zmienia aktywów, które już masz.</p>`;
  fillAccounts($('#pl-rec-from'), r?.fromId ?? defaultPlanFrom(a), (v) => planFromOptions(a, v));
  planSumText();
}

function fillPlanFunds() {
  const fSel = $('#plf-fund');
  if (!fundsData?.funds?.length) {
    fSel.innerHTML = '<option value="">Brak danych – pojawią się po aktualizacji aplikacji</option>';
    return;
  }
  const sorted = [...fundsData.funds].sort((x, y) => FUND_TYPE_ORDER.indexOf(x.type) - FUND_TYPE_ORDER.indexOf(y.type) || x.name.localeCompare(y.name, 'pl'));
  fSel.innerHTML = sorted.map((f) => `<option value="${f.id}">${esc(f.name)}</option>`).join('');
  fillPlanCats();
}
function fillPlanCats() {
  const f = fundsData?.funds?.find((x) => x.id === Number($('#plf-fund').value));
  if (!f) return;
  const pref = acc(planState.accountId)?.fundCategory;
  const def = fundDefaultCategory(f, pref);
  $('#plf-cat').innerHTML = f.cats.map((c) => `<option value="${esc(c)}" ${c === def ? 'selected' : ''}>${esc(c)} – ${esc(fundsData.categories?.[c] ?? '')}</option>`).join('');
}

async function openPlanPay(accountId, planId, due = null, prefill = null) {
  const a = acc(accountId);
  const p = a?.plans?.find((x) => x.id === planId);
  if (!p) return;
  await ensurePlanAssets(p.items);
  const date = prefill?.date || due || today();
  // Wpłata cykliczna ma swoje źródło; ręczna – zakup z wolnej gotówki, jeśli jest (np. po przelewie na to konto).
  const recFrom = due ? p.recurring?.fromId : null;
  planState = { mode: 'pay', accountId, planId, due, date, amount: prefill?.amount ?? p.recurring?.amount ?? 0, fromId: prefill?.fromId ?? recFrom ?? defaultPlanFrom(a), prices: {}, edited: {} };
  for (const i of p.items) planState.prices[i.asset] = marketPriceAt(MARKET, a, i.asset, date);
  $('#pl-title').textContent = `Wpłata do planu „${p.name}”`;
  $('#pl-delete').hidden = true;
  $('#pl-ok').textContent = 'Kup według planu';
  $('#pl-picker').hidden = true;
  $('#pl-errors').textContent = '';
  renderPlanPay();
  dialogOpen(PLAN);
}

function renderPlanPay() {
  const s = planState;
  const a = acc(s.accountId);
  const p = a.plans.find((x) => x.id === s.planId);
  const cur = a.currency || 'PLN';
  $('#pl-body').innerHTML = `<p class="small">${esc(p.items.map((i) => `${planItemLabel(i)} ${pctNum(i.pct)}%`).join(' · '))}</p>
  <div class="two"><label class="field">Kwota wpłaty (${esc(curLabel(cur))})<input id="pp-amount" inputmode="decimal" value="${esc(fmtInput(s.amount))}" placeholder="np. 1000"></label><label class="field">Data<input type="date" id="pp-date" value="${esc(s.date)}"></label></div>
  <label class="field">Skąd pieniądze<select id="pp-from"></select></label>
  <p id="pp-hint" class="small" hidden></p>
  <div class="sched-wrap"><table class="sched pp-tbl"><thead><tr><th>Instrument</th><th>Kwota</th><th>Cena</th><th>Jednostki</th></tr></thead><tbody>${p.items.map((i) => !(i.pct > 0) ? `<tr class="muted"><td>${esc(planItemLabel(i))}<br><span>0%</span></td><td colspan="3">bez wpłaty – jednostki zostają bez zmian</td></tr>` : `<tr><td>${esc(planItemLabel(i))}<br><span class="muted">${esc(pctNum(i.pct))}%</span></td><td data-pp-amt="${esc(i.asset)}"></td><td><input data-pp-price="${esc(i.asset)}" inputmode="decimal" data-open="1" value="${esc(fmtInput(s.prices[i.asset]))}" placeholder="cena"><br><span class="muted">${esc(curLabel(i.currency))}</span></td><td data-pp-qty="${esc(i.asset)}"></td></tr>`).join('')}</tbody></table></div>
  <p class="small muted">Ceny z dnia wpłaty: dla funduszy ING TFI oraz akcji i ETF-ów z GPW – z notowań, dla ETF-ów z Xetry czy Londynu – szacunek według indeksu. Popraw je według potwierdzenia z XTB albo ING, jeśli się różnią.</p>`;
  fillAccounts($('#pp-from'), s.fromId, (v) => planFromOptions(a, v));
  updatePlanPay();
}

function updatePlanPay() {
  const s = planState;
  const a = acc(s.accountId);
  const p = a.plans.find((x) => x.id === s.planId);
  const cur = a.currency || 'PLN';
  for (const part of planSplit(p, s.amount || 0)) {
    const price = s.prices[part.asset];
    const amtAsset = convert(MARKET, part.amount, cur, part.currency || 'PLN', s.date);
    const amtEl = $(`[data-pp-amt="${CSS.escape(part.asset)}"]`, PLAN);
    const qtyEl = $(`[data-pp-qty="${CSS.escape(part.asset)}"]`, PLAN);
    if (amtEl) amtEl.textContent = money(part.amount, cur);
    if (qtyEl) qtyEl.textContent = price > 0 && amtAsset !== null ? qtyText(Math.round((amtAsset / price) * 1e4) / 1e4) || '0' : '–';
  }
  // Podpowiedź o źródle pieniędzy: wpłata z innego źródła przy wolnej gotówce na koncie policzyłaby je drugi raz.
  const hint = $('#pp-hint', PLAN);
  if (!hint) return;
  const cash = freeCash(a);
  const from = acc(s.fromId);
  const warning = planSourceWarning(a, { fromId: s.fromId, amount: s.amount, cash });
  let text = '';
  if (warning === 'brak') text = `Wolnej gotówki na koncie jest ${money(cash, cur)} – mniej niż kwota wpłaty. Jeśli pieniądze dopiero przelewasz, zapisz najpierw przelew na to konto albo wybierz konto, z którego idzie przelew.`;
  else if (warning && !from) text = `Na koncie jest już ${money(cash, cur)} wolnej gotówki. Jeśli to składka zapisana wcześniej jako przychód, wybierz „Z wolnej gotówki” – inaczej policzy się dwa razy.`;
  else if (warning) text = `Na koncie jest ${money(cash, cur)} wolnej gotówki. Jeśli przelew z konta ${from.name} jest już zapisany, wybierz „Z wolnej gotówki” – inaczej pieniądze zejdą z konta ${from.name} drugi raz.`;
  hint.textContent = text;
  hint.className = `small ${text ? 'warn' : ''}`;
  hint.hidden = !text;
}

PLAN.addEventListener('input', (ev) => {
  const el = ev.target;
  if (!planState) return;
  if (planState.mode === 'edit') {
    if (el.id === 'pl-name') planState.draft.name = el.value;
    else if (el.dataset.plPct !== undefined) {
      planState.draft.items[Number(el.dataset.plPct)].pct = Math.abs(parseAmount(el.value)) || 0;
      planSumText();
    }
    return;
  }
  if (el.id === 'pp-amount') planState.amount = Math.abs(parseAmount(el.value)) || 0;
  else if (el.dataset.ppPrice) {
    planState.prices[el.dataset.ppPrice] = Math.abs(parseAmount(el.value)) || null;
    planState.edited[el.dataset.ppPrice] = true;
  } else return;
  updatePlanPay();
});

PLAN.addEventListener('change', async (ev) => {
  const el = ev.target;
  if (!planState) return;
  if (planState.mode === 'edit') {
    if (el.id === 'pl-add-held' && el.value) {
      const l = (acc(planState.accountId).lots ?? []).find((x) => x.asset === el.value);
      if (l) addPlanItem({ asset: l.asset, name: l.name, currency: lotCurrency(MARKET, l) });
    } else if (el.id === 'pl-rec') {
      $('#pl-rec-box').hidden = !el.checked;
      if (el.checked && !$('#pl-rec-next').value) {
        const day = Number($('#pl-rec-day').value) || Number(today().slice(8, 10));
        const thisMonth = shiftMonthsKeepDay(`${today().slice(0, 8)}01`, 0, day);
        $('#pl-rec-next').value = thisMonth >= today() ? thisMonth : nextPlanDate(thisMonth, day);
        if (!$('#pl-rec-day').value) $('#pl-rec-day').value = String(day);
      }
    } else if (el.id === 'plf-fund') fillPlanCats();
    return;
  }
  if (el.id === 'pp-date') {
    planState.date = el.value || today();
    const a = acc(planState.accountId);
    for (const i of a.plans.find((x) => x.id === planState.planId).items) {
      if (planState.edited[i.asset]) continue;
      planState.prices[i.asset] = marketPriceAt(MARKET, a, i.asset, planState.date);
      const inp = $(`[data-pp-price="${CSS.escape(i.asset)}"]`, PLAN);
      if (inp) inp.value = fmtInput(planState.prices[i.asset]);
    }
    updatePlanPay();
  } else if (el.id === 'pp-from') {
    planState.fromId = el.value;
    updatePlanPay();
  }
});

PLAN.addEventListener('click', async (ev) => {
  const b = ev.target.closest('button');
  if (!b || !planState || planState.mode !== 'edit') return;
  const d = planState.draft;
  if (b.dataset.plDel !== undefined) {
    d.items.splice(Number(b.dataset.plDel), 1);
    renderPlanEdit();
  } else if (b.dataset.plEven) {
    let left = 100;
    d.items.forEach((i, k) => {
      i.pct = k === d.items.length - 1 ? round2(left) : Math.floor((100 / d.items.length) * 100) / 100;
      left -= i.pct;
    });
    renderPlanEdit();
  } else if (b.dataset.plCrypto) {
    $('#pl-picker').hidden = true;
    $('#pl-fund').hidden = true;
    const box = $('#pl-crypto');
    box.hidden = !box.hidden;
    if (box.hidden) return;
    await needCrypto();
    $('#plc-coin').innerHTML = cryptoData?.coins?.length ? cryptoData.coins.map((c) => `<option value="${esc(c.id)}">${c.rank ? `#${c.rank} ` : ''}${esc(c.name)} (${esc(c.symbol)})</option>`).join('') : '<option value="">Brak danych – pojawią się po aktualizacji aplikacji</option>';
  } else if (b.dataset.plcOk) {
    const c = cryptoInfo(cryptoData, $('#plc-coin').value);
    if (!c) return;
    const symbol = cryptoSymbol(c.id);
    addLibraryAsset(symbol, `${c.name} (${c.symbol})`, 'PLN');
    addPlanItem({ asset: symbol, name: `${c.name} (${c.symbol})`, currency: 'PLN' });
  } else if (b.dataset.plXtb) {
    $('#pl-fund').hidden = true;
    $('#pl-crypto').hidden = true;
    $('#pl-picker').hidden = !$('#pl-picker').hidden;
    if (!$('#pl-picker').hidden) planPicker.focusInput();
  } else if (b.dataset.plFund) {
    $('#pl-picker').hidden = true;
    $('#pl-crypto').hidden = true;
    const box = $('#pl-fund');
    box.hidden = !box.hidden;
    if (!box.hidden) {
      await needFunds();
      fillPlanFunds();
    }
  } else if (b.dataset.plfOk) {
    const f = fundsData?.funds?.find((x) => x.id === Number($('#plf-fund').value));
    const cat = $('#plf-cat').value;
    if (!f || !cat) return;
    const symbol = fundSymbol(f.id, cat);
    addLibraryAsset(symbol, f.name, f.currency);
    addPlanItem({ asset: symbol, name: f.name, currency: f.currency });
  }
});

$('#pl-delete').addEventListener('click', async () => {
  const s = planState;
  const a = acc(s?.accountId);
  if (!a || !s.planId) return;
  closeDialog(PLAN);
  const res = await confirmAction({ title: `Usunąć plan „${s.draft.name}”?`, body: '<p class="small">Aktywa kupione w planie zostaną na koncie – usuwasz tylko plan (udziały i wpłatę cykliczną).</p>', ok: 'Usuń plan' });
  if (!res) return;
  undoable('Usunięto plan.', () => {
    a.plans = (a.plans ?? []).filter((p) => p.id !== s.planId);
    if (!a.plans.length) delete a.plans;
  });
});

planForm.addEventListener('submit', (ev) => {
  ev.preventDefault();
  const s = planState;
  const a = acc(s?.accountId);
  if (!a) return;
  const err = (list) => ($('#pl-errors').textContent = list.join(' '));
  if (s.mode === 'edit') {
    const d = s.draft;
    d.name = d.name.trim();
    if ($('#pl-rec').checked) {
      const nextDate = $('#pl-rec-next').value;
      d.recurring = { amount: Math.abs(parseAmount($('#pl-rec-amount').value)) || 0, day: Math.round(Number($('#pl-rec-day').value)) || Number(nextDate.slice(8, 10)) || 0, fromId: $('#pl-rec-from').value || null, auto: $('#pl-rec-auto').checked, nextDate };
    } else d.recurring = null;
    const errors = validatePlan(d, fin);
    if (errors.length) return err(errors);
    closeDialog(PLAN);
    undoable(s.planId ? 'Zapisano plan.' : `Dodano plan „${d.name}”. Wpłatę zrobisz przyciskiem „Wpłać do planu”.`, () => {
      a.plans = s.planId ? a.plans.map((p) => (p.id === s.planId ? d : p)) : [...(a.plans ?? []), d];
    });
    runPlans();
    return;
  }
  const res = planDeposit(fin, a.id, s.planId, { date: s.date, amount: s.amount, prices: s.prices, fromId: s.fromId, market: MARKET, newId });
  if (res.error) return err([res.error]);
  closeDialog(PLAN);
  const p = a.plans.find((x) => x.id === s.planId);
  undoable(`Kupiono w planie „${p.name}”: ${res.buys.map((x) => `${planItemLabel(x)} ${qtyText(Math.round(x.qty * 1e4) / 1e4)}`).join(', ')}.`, () => {
    fin = res.fin;
    if (s.due && p.recurring?.nextDate === s.due) fin = advancePlan(fin, a.id, s.planId);
  });
});

// Wpłaty cykliczne z automatem: kupno po cenach z dnia wpłaty (gdy brakuje ceny – prośba o wpisanie w Przeglądzie).
let planBlocked = [];
async function runPlans() {
  const due = duePlanDeposits(fin, today()).filter((d) => d.plan.recurring.auto);
  if (!due.length) return;
  await ensurePlanAssets(due.flatMap((d) => d.plan.items)).catch(() => {});
  let posted = 0;
  planBlocked = [];
  for (const d of due) {
    for (let guard = 0; guard < 24; guard++) {
      const a = acc(d.accountId);
      const p = a?.plans?.find((x) => x.id === d.planId);
      const r = p?.recurring;
      if (!r?.auto || r.nextDate > today()) break;
      const prices = Object.fromEntries(p.items.map((i) => [i.asset, marketPriceAt(MARKET, a, i.asset, r.nextDate)]));
      const res = planDeposit(fin, a.id, p.id, { date: r.nextDate, amount: r.amount, prices, fromId: r.fromId, market: MARKET, newId });
      if (res.error) {
        planBlocked.push(`${a.id}|${p.id}`);
        break;
      }
      fin = advancePlan(res.fin, a.id, p.id);
      posted++;
    }
  }
  if (posted) {
    save();
    toast(`Zapisano ${posted} ${plural(posted, 'wpłatę', 'wpłaty', 'wpłat')} do planów inwestycyjnych (kupno po cenach z dnia wpłaty).`, 6000);
  }
  if (posted || planBlocked.length) render();
}

// ---------- Szczegóły kredytu: koszty, oprocentowanie, nadpłata, symulacje, harmonogram ----------
const LOAN = $('#loan-dialog');
let loanView = { id: null, full: false };

function openLoan(id) {
  if (!isLoan(acc(id))) return;
  loanView = { id, full: false };
  $('#lv-errors').textContent = '';
  renderLoanView();
  dialogOpen(LOAN);
}

function loanSchedRow(r, L, cur, t, next) {
  const ins = Number(L.insurance) || 0;
  if (r.kind === 'nadplata') return `<tr class="op"><td>Nadpłata ${esc(shortDate(r.date, true))}</td><td>${esc(money(r.overpay, cur))}</td><td>${esc(money(r.overpay, cur))}</td><td>–</td><td>${esc(money(r.balance, cur))}</td></tr>`;
  const cls = [r.date <= t ? 'past' : '', next && r.n === next.n ? 'now' : ''].filter(Boolean).join(' ');
  return `<tr class="${cls}"><td>${r.n}. ${esc(shortDate(r.date, true))}</td><td>${esc(money(r.payment + ins, cur))}</td><td>${esc(money(r.principal, cur))}</td><td>${esc(money(r.interest, cur))}</td><td>${esc(money(r.balance, cur))}</td></tr>`;
}

function renderLoanView() {
  const a = acc(loanView.id);
  if (!isLoan(a)) return closeDialog(LOAN);
  const L = a.loan;
  const cur = a.currency || 'PLN';
  const t = today();
  const s = loanSummary(L, t);
  const ins = Number(L.insurance) || 0;
  const mny = (x) => money(x, cur);
  $('#lv-title').textContent = a.name;
  const facts = [
    ['Rodzaj', LOAN_KINDS[L.kind] ?? 'Kredyt'],
    ['Oprocentowanie teraz', `${loanRateText(L, s.rate)}${L.rateType === 'stale' ? ` – stałe${L.fixedUntil ? ` do ${shortDate(L.fixedUntil, true)}` : ''}` : L.rateType === 'zmienne' ? ' – zmienne' : ''}`],
    ['RRSO (szacunek)', s.apr !== null ? `${pctNum(s.apr * 100)}%` : '–'],
    ['Raty', `${L.installments === 'malejace' ? 'malejące' : 'równe'}${L.payment ? ` · rata wg banku ${mny(L.payment)}` : ''}${L.grace ? ` · karencja ${L.grace} mies.` : ''}`],
    ['Rat do końca', `${s.left} z ${s.count}${s.end ? ` · koniec ${monthYear(s.end)}` : ''}`],
    [`Odsetki zapłacone${L.existing ? ` (od ${shortDate(L.start, true)})` : ''}`, mny(s.paidInterest)],
    ['Odsetki do końca', mny(s.futureInterest)],
    ['Prowizja', L.fee ? `${mny(L.fee)}${L.feeFinanced ? ' (doliczona do kredytu)' : ''}` : '–'],
    ['Ubezpieczenie i opłaty', ins ? `${mny(ins)} miesięcznie · razem ${mny(s.insuranceTotal)}` : '–'],
    ['Całkowity koszt kredytu', `${mny(s.totalCost)} (odsetki, prowizja i opłaty${L.existing ? ' od stanu na dziś' : ''})`],
    ['Nadpłacono', s.overpaid ? mny(s.overpaid) : '–'],
    ['Spłata', L.payFromId ? `z konta ${accName(L.payFromId)}${L.autoPost ? ' · raty zapisują się same' : ''}` : 'konto spłaty nie jest wybrane'],
  ];
  const rates = [...(L.rates ?? [])].sort((x, y) => (x[0] < y[0] ? -1 : 1));
  const sims = L.rateType === 'zero' || !s.next ? '' : [-1, 1, 2].map((d) => {
    const r = loanRateSim(L, d, t);
    return r ? `${d > 0 ? '+' : '−'}${Math.abs(d)} pp: rata <b>${esc(mny(r.payment + ins))}</b> (${r.diff >= 0 ? '+' : '−'}${esc(mny(Math.abs(r.diff)))})` : '';
  }).filter(Boolean).join(' · ');
  const pStart = loanPeriodStart(L, t);
  const rateBox = `<div class="lv-box"><h4>Oprocentowanie</h4>
    ${rates.length ? `<ul class="rate-list">${rates.map(([d, v], i) => `<li><span>od ${esc(shortDate(d, true))}</span><span><b>${esc(pctNum(v))}%</b>${i > 0 ? ` <button type="button" class="link small danger-text" data-lv-rate-del="${i}">usuń</button>` : ''}</span></li>`).join('')}</ul>` : ''}
    ${L.rateType === 'zero' ? '<p class="small muted">Kredyt 0% – bez odsetek.</p>' : `<div class="two"><label class="field">Od dnia<input type="date" id="lv-rate-date" value="${esc(pStart)}"></label><label class="field">${L.rateType === 'zmienne' ? `Nowa stawka ${esc(L.refName || 'referencyjna')} (%)` : 'Nowe oprocentowanie (%)'}<input id="lv-rate" inputmode="decimal" data-open="1" placeholder="${esc(pctNum(L.rateType === 'zmienne' && Number.isFinite(L.margin) ? s.rate - L.margin : s.rate))}"></label></div>
    <p class="small muted">${L.rateType === 'zmienne' && Number.isFinite(L.margin) ? `Oprocentowanie = stawka + marża ${esc(pctNum(L.margin))}%. ` : ''}Nowa stopa obowiązuje od pierwszej raty po tym dniu (bank ustala ją na początku okresu odsetkowego).</p>
    <button type="button" class="btn small" data-lv="rate">Zapisz zmianę oprocentowania</button>
    ${sims ? `<p class="small">Gdyby oprocentowanie się zmieniło: ${sims}</p>` : ''}`}</div>`;
  const ops = [...(L.overpayments ?? [])].sort((x, y) => (x.date < y.date ? -1 : 1));
  const opBox = `<div class="lv-box"><h4>Nadpłata</h4>
    <div class="two"><label class="field">Kwota (${esc(curLabel(cur))})<input id="lv-op-amount" inputmode="decimal" placeholder="np. 10 000"></label><label class="field">Data<input type="date" id="lv-op-date" value="${esc(t)}"></label></div>
    <div class="typesel" role="radiogroup" aria-label="Efekt nadpłaty"><label><input type="radio" name="lvOpMode" value="okres" checked><span>Skróć okres</span></label><label><input type="radio" name="lvOpMode" value="rata"><span>Zmniejsz ratę</span></label></div>
    <label class="field">Z konta<select id="lv-op-from">${accountOptions(L.payFromId ?? defaultAccount('przelew'), { none: false, filter: (x) => !isLoan(x) && x.id !== a.id })}</select></label>
    <p class="dlg-hint" id="lv-op-sim">Wpisz kwotę, a pokażę, ile zaoszczędzisz na odsetkach.</p>
    <button type="button" class="btn small primary" data-lv="overpay">Zapisz nadpłatę</button>
    ${ops.length ? `<ul class="rate-list">${ops.map((o) => `<li><span>${esc(shortDate(o.date, true))} · ${o.mode === 'rata' ? 'niższa rata' : 'krótszy okres'}</span><span><b>${esc(mny(o.amount))}</b> <button type="button" class="link small danger-text" data-lv-op-del="${esc(o.id)}">usuń</button></span></li>`).join('')}</ul>` : ''}
    <p class="small muted">W Polsce nadpłata kredytu hipotecznego ze zmienną stopą jest bezpłatna po 3 latach od zawarcia umowy; wcześniej bank może pobrać prowizję (sprawdź umowę).</p></div>`;
  const rows = s.rows;
  const nextIdx = s.next ? rows.indexOf(s.next) : rows.length;
  const shown = loanView.full ? rows : rows.slice(Math.max(0, nextIdx - 3), nextIdx + 12);
  const sched = `<div class="lv-box"><h4>Harmonogram</h4><div class="sched-wrap"><table class="sched"><thead><tr><th>Nr i data</th><th>Rata</th><th>Kapitał</th><th>Odsetki</th><th>Saldo</th></tr></thead><tbody>${shown.map((r) => loanSchedRow(r, L, cur, t, s.next)).join('')}</tbody></table></div>
    <button type="button" class="link small" data-lv="full">${loanView.full ? 'Pokaż mniej' : `Pokaż cały harmonogram (${s.count} rat)`}</button>
    <p class="small muted">Harmonogram przybliżony: odsetki = saldo × oprocentowanie / 12. Bank liczy według dni, więc kwoty mogą różnić się o kilka złotych – ratę z harmonogramu banku wpiszesz w „Edytuj parametry”.</p></div>`;
  $('#lv-body').innerHTML = `<div class="loan-kpi"><div><span>Zostało do spłaty</span><b class="neg">${esc(mny(s.remaining))}</b><small>z ${esc(mny(s.original))}</small></div><div><span>Spłacono</span><b class="pos">${esc(pct1(s.progress))}</b><small>${esc(mny(s.paidPrincipal))} kapitału</small></div><div><span>Najbliższa rata</span><b>${s.next ? esc(mny(s.next.payment + ins)) : '–'}</b><small>${s.next ? esc(shortDate(s.next.date, true)) : 'kredyt spłacony'}</small></div></div>
  <div class="meter" title="Spłacony kapitał"><span style="width:${(s.progress * 100).toFixed(1)}%;background:var(--pos)"></span></div>
  <table class="kv">${facts.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('')}</table>
  ${rateBox}${opBox}${sched}`;
}

function loanOverpaySimText() {
  const a = acc(loanView.id);
  if (!isLoan(a)) return;
  const amount = Math.abs(parseAmount($('#lv-op-amount').value));
  const el = $('#lv-op-sim');
  if (!(amount > 0)) {
    el.textContent = 'Wpisz kwotę, a pokażę, ile zaoszczędzisz na odsetkach.';
    return;
  }
  const mode = $('input[name="lvOpMode"]:checked', LOAN)?.value ?? 'okres';
  const cur = a.currency || 'PLN';
  const r = loanOverpaySim(a.loan, { amount, date: $('#lv-op-date').value || today(), mode });
  const ins = Number(a.loan.insurance) || 0;
  el.innerHTML =
    mode === 'rata'
      ? `Rata spadnie z ${esc(money(r.paymentBefore + ins, cur))} do <b>${esc(money(r.paymentAfter + ins, cur))}</b>. Oszczędność na odsetkach: <b class="pos">${esc(money(r.interestSaved, cur))}</b>.`
      : `Kredyt skończy się <b>${r.monthsShorter} ${plural(r.monthsShorter, 'miesiąc', 'miesiące', 'miesięcy')}</b> wcześniej (${esc(monthYear(r.endAfter))} zamiast ${esc(monthYear(r.endBefore))}). Oszczędność na odsetkach: <b class="pos">${esc(money(r.interestSaved, cur))}</b>.`;
}

LOAN.addEventListener('input', (ev) => ['lv-op-amount', 'lv-op-date'].includes(ev.target.id) && loanOverpaySimText());
LOAN.addEventListener('change', (ev) => (ev.target.name === 'lvOpMode' || ev.target.id === 'lv-op-date') && loanOverpaySimText());
$('#lv-edit').addEventListener('click', () => {
  closeDialog(LOAN);
  openAccount(loanView.id);
});
LOAN.addEventListener('click', (ev) => {
  const b = ev.target.closest('button');
  if (!b) return;
  const a = acc(loanView.id);
  if (!isLoan(a)) return;
  const L = a.loan;
  const err = (msg) => ($('#lv-errors').textContent = msg);
  if (b.dataset.lv === 'full') {
    loanView.full = !loanView.full;
    return renderLoanView();
  }
  if (b.dataset.lv === 'rate') {
    const date = $('#lv-rate-date').value;
    const v = parseAmount($('#lv-rate').value);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(v)) return err('Podaj datę i nowe oprocentowanie.');
    const rate = round4(L.rateType === 'zmienne' && Number.isFinite(L.margin) ? v + L.margin : v);
    if (!(rate >= 0 && rate < 100)) return err('Oprocentowanie musi być między 0 a 100%.');
    undoable(`Zapisano oprocentowanie ${pctNum(rate)}% od ${shortDate(date, true)}.`, () => {
      L.rates = [...(L.rates ?? []).filter((r) => r[0] !== date), [date, rate]];
    });
    return renderLoanView();
  }
  if (b.dataset.lvRateDel) {
    const sorted = [...(L.rates ?? [])].sort((x, y) => (x[0] < y[0] ? -1 : 1));
    const del = sorted[Number(b.dataset.lvRateDel)];
    undoable('Usunięto zmianę oprocentowania.', () => {
      L.rates = sorted.filter((r) => r !== del);
    });
    return renderLoanView();
  }
  if (b.dataset.lv === 'overpay') {
    const amount = round2(Math.abs(parseAmount($('#lv-op-amount').value)));
    const date = $('#lv-op-date').value;
    const fromId = $('#lv-op-from').value;
    const mode = $('input[name="lvOpMode"]:checked', LOAN)?.value ?? 'okres';
    if (!(amount > 0)) return err('Podaj kwotę nadpłaty.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return err('Podaj datę nadpłaty.');
    if (!fromId) return err('Wybierz konto, z którego nadpłacasz.');
    const remaining = loanBalanceAt(L, loanSchedule(L), date);
    if (amount > remaining + 0.005) return err(`Do spłaty zostało ${money(remaining, a.currency)} – nadpłata nie może być większa.`);
    const fromCur = accountCurrency(fin, fromId);
    const loanCur = a.currency || 'PLN';
    const pln = convert(MARKET, amount, loanCur, 'PLN', date);
    const fromAmt = convert(MARKET, amount, loanCur, fromCur, date);
    if (pln === null || fromAmt === null) return err('Brak kursu waluty – nie mogę przeliczyć kwoty.');
    const tx = { id: newId(), type: 'przelew', amount: pln, date, accountId: fromId, toAccountId: a.id, merchant: `${a.name}: nadpłata`, source: 'kredyt', loanId: a.id, overpay: true, createdAt: Date.now(), updatedAt: Date.now() };
    if (fromCur !== 'PLN') tx.accountAmount = fromAmt;
    if (loanCur !== fromCur) tx.toAmount = amount;
    undoable(`Zapisano nadpłatę ${money(amount, a.currency)}.`, () => {
      fin.txs.push(tx);
      L.overpayments = [...(L.overpayments ?? []), { id: newId(), date, amount, mode, txId: tx.id }];
    });
    return renderLoanView();
  }
  if (b.dataset.lvOpDel) {
    const op = (L.overpayments ?? []).find((o) => o.id === b.dataset.lvOpDel);
    if (!op) return;
    undoable('Usunięto nadpłatę (razem z przelewem w dzienniku).', () => {
      L.overpayments = L.overpayments.filter((o) => o.id !== op.id);
      const tx = fin.txs.find((x) => x.id === op.txId);
      if (tx) Object.assign(tx, { deleted: true, updatedAt: Date.now() });
    });
    return renderLoanView();
  }
});

// Saldo kredytu w dzienniku = −kapitał z harmonogramu na dziś (korekta salda z dzisiejszą datą).
function syncLoanBalance(id) {
  const a = acc(id);
  if (!isLoan(a)) return;
  const target = -loanBalanceAt(a.loan, loanSchedule(a.loan), today());
  undoable('Saldo kredytu ustawione według harmonogramu.', () => {
    adjustBalance(fin, id, target, { date: today(), newId, market: MARKET, note: 'Wyrównanie do harmonogramu kredytu' });
  });
}

// Wpłaty z portfela GEM, których nie ma w dzienniku → przelewy między kontami (i powiązanie w obu miejscach).
function linkGemTxs(accountId) {
  const a = acc(accountId);
  const otherId = $(`[data-gem-from="${accountId}"]`)?.value;
  if (!a || !otherId) return toast('Wybierz konto, z którego były wpłaty.');
  const gemTxs = gemTxsLoad();
  const list = unlinkedGemTxs(fin, gemTxs, a);
  if (!list.length) return;
  const now = Date.now();
  undoable(`Zapisano ${list.length} ${plural(list.length, 'przelew', 'przelewy', 'przelewów')} z portfela GEM.`, () => {
    for (const g of list) {
      const t = { id: newId(), type: 'przelew', amount: round2(g.amountPLN), date: g.date, accountId: g.type === 'wplata' ? otherId : a.id, toAccountId: g.type === 'wplata' ? a.id : otherId, merchant: `${g.type === 'wplata' ? 'Wpłata na' : 'Wypłata z'} ${a.gemAccount === 'ZWYKLE' ? 'konto inwestycyjne' : a.gemAccount}`, source: 'gem', gemTxId: g.id, createdAt: now, updatedAt: now };
      const fromCur = accountCurrency(fin, t.accountId);
      const toCur = accountCurrency(fin, t.toAccountId);
      if (fromCur !== 'PLN') t.accountAmount = convert(MARKET, t.amount, 'PLN', fromCur, t.date) ?? t.amount;
      if (toCur !== fromCur) t.toAmount = convert(MARKET, t.amount, 'PLN', toCur, t.date) ?? t.amount;
      fin.txs.push(t);
      g.finTxId = t.id;
      g.updatedAt = now;
    }
    gemTxsSave(gemTxs);
  }, { gem: true });
}

// Stała pozycja: pensja, czynsz, rachunki, subskrypcje, stały przelew.
const REC = $('#rec-dialog');
const recForm = $('form', REC);

function openRecurring(id, prefill = {}) {
  const f = recForm;
  const r = id ? fin.recurring.find((x) => x.id === id) : { type: 'wydatek', freq: 'miesiac', nextDate: today(), auto: true, accountId: defaultAccount(prefill.type ?? 'wydatek'), ...prefill };
  if (!r) return;
  f.dataset.id = id ?? '';
  f.dataset.cat = r.categoryId ?? '';
  $('#rd-title').textContent = id ? 'Edytuj stałą pozycję' : 'Nowa stała pozycja';
  setRadio(f, r.type);
  f.elements.title.value = r.title ?? '';
  f.elements.amount.value = r.amount ? fmtInput(r.amount) : '';
  fillAccounts(f.elements.accountId, r.accountId, accountOptions);
  fillAccounts(f.elements.toAccountId, r.toAccountId, accountOptions);
  f.elements.freq.value = r.freq;
  f.elements.nextDate.value = r.nextDate ?? today();
  f.elements.endDate.value = r.endDate ?? '';
  f.elements.auto.checked = r.auto !== false;
  f.elements.paused.checked = Boolean(r.paused);
  $('#rd-paused-wrap').hidden = !id;
  $('#rd-delete').hidden = !id;
  $('#rd-errors').textContent = '';
  syncRecForm();
  dialogOpen(REC);
}

function syncRecForm() {
  const f = recForm;
  const type = f.elements.type.value;
  f.dataset.type = type;
  openField(f.elements.amount, type === 'wydatek');
  if (f.dataset.cat && cat(f.dataset.cat)?.kind !== type) f.dataset.cat = '';
  $('#rd-cats').innerHTML = type === 'przelew' ? '' : catGrid(type, f.dataset.cat);
  $('#rd-cats-wrap').hidden = type === 'przelew';
  $('#rd-to').hidden = type !== 'przelew';
  $('#rd-acc-label').textContent = type === 'przelew' ? 'Z konta' : 'Konto';
  $('#rd-amount-label').textContent = `Kwota (${curLabel(accountCurrency(fin, f.elements.accountId.value))})`;
  const next = f.elements.nextDate.value;
  const late = next && next <= today();
  $('#rd-hint').textContent = f.elements.auto.checked
    ? late
      ? 'Termin już minął: zaległe operacje od tej daty zapiszą się od razu po zapisaniu.'
      : 'Operacja zapisze się sama w dniu terminu (przy otwarciu aplikacji).'
    : 'W dniu terminu zobaczysz prośbę o zatwierdzenie i będzie można zmienić kwotę (np. rachunek za prąd).';
}

recForm.addEventListener('change', (ev) => ['type', 'auto', 'nextDate', 'accountId'].includes(ev.target.name) && syncRecForm());
$('#rd-cats').addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-pick]');
  if (!b) return;
  recForm.dataset.cat = recForm.dataset.cat === b.dataset.pick ? '' : b.dataset.pick;
  syncRecForm();
});
recForm.addEventListener('submit', (ev) => {
  ev.preventDefault();
  const f = recForm;
  const prev = fin.recurring.find((x) => x.id === f.dataset.id);
  const type = f.elements.type.value;
  const nextDate = f.elements.nextDate.value;
  const r = {
    ...(prev ?? {}),
    id: prev?.id ?? newId(),
    title: f.elements.title.value.trim(),
    type,
    amount: amountOf(f.elements.amount),
    accountId: f.elements.accountId.value || null,
    toAccountId: type === 'przelew' ? f.elements.toAccountId.value || null : null,
    categoryId: type === 'przelew' ? null : f.dataset.cat || null,
    freq: f.elements.freq.value,
    nextDate,
    anchorDay: prev && prev.nextDate === nextDate ? prev.anchorDay : Number(nextDate.slice(8, 10)),
    endDate: f.elements.endDate.value || undefined,
    auto: f.elements.auto.checked,
    paused: (prev && f.elements.paused.checked) || undefined,
  };
  const errors = validateRecurring(r, fin);
  if (errors.length) {
    $('#rd-errors').textContent = errors.join(' ');
    return;
  }
  fin.recurring = prev ? fin.recurring.map((x) => (x.id === r.id ? r : x)) : [...fin.recurring, r];
  save();
  closeDialog(REC);
  toast(prev ? 'Zapisano stałą pozycję.' : `Dodano: ${r.title}, ${FREQS[r.freq].toLowerCase()}.`);
  runRecurring();
  render();
});
$('#rd-delete').addEventListener('click', async () => {
  const r = fin.recurring.find((x) => x.id === recForm.dataset.id);
  if (!r) return;
  closeDialog(REC);
  const res = await confirmAction({ title: `Usunąć stałą pozycję „${r.title}”?`, body: '<p>Zapisane już operacje zostaną w historii. Znikną tylko przyszłe terminy.</p>', ok: 'Usuń stałą pozycję' });
  if (!res) return;
  undoable('Usunięto stałą pozycję.', () => {
    fin.recurring = fin.recurring.filter((x) => x.id !== r.id);
  });
});

// Spłata karty kredytowej: przelew z wybranego konta na kartę.
const REPAY = $('#repay-dialog');
const repayForm = $('form', REPAY);

function openRepay(cardId) {
  const f = repayForm;
  const card = acc(cardId);
  if (!card) return;
  const bal = balances(fin);
  const debt = round2(Math.max(0, -bal[cardId]));
  const sameCur = (a) => (a.currency || 'PLN') === (card.currency || 'PLN');
  const sources = activeAccounts().filter((a) => a.id !== cardId && !isCard(a) && sameCur(a));
  const def = sources.find((a) => a.id === card.payFromId)?.id ?? [...sources].sort((x, y) => bal[y.id] - bal[x.id])[0]?.id ?? '';
  f.dataset.card = cardId;
  f.dataset.debt = String(debt);
  $('#rp-title').textContent = `Spłata karty: ${card.name}`;
  f.elements.amount.value = fmtInput(debt);
  fillAccounts(f.elements.fromId, def, (v) => accountOptions(v, { none: false, filter: (a) => a.id !== cardId && !isCard(a) && sameCur(a) }));
  f.elements.date.value = today();
  $('#rp-errors').textContent = sources.length ? '' : 'Najpierw dodaj konto, z którego spłacasz kartę (np. konto w banku).';
  syncRepay();
  dialogOpen(REPAY);
}

function syncRepay() {
  const f = repayForm;
  const amount = amountOf(f.elements.amount) || 0;
  const bal = balances(fin);
  const card = acc(f.dataset.card);
  const from = acc(f.elements.fromId.value);
  const debt = Number(f.dataset.debt);
  $('#rp-debt').innerHTML = `Zadłużenie: <b class="neg">${esc(zl(debt))}</b>${card?.limit ? ` · limit ${esc(zl0(card.limit))}` : ''}`;
  $('#rp-full').textContent = `Całe zadłużenie (${zl(debt)})`;
  $('#rp-after').innerHTML = card && from && amount ? `Po spłacie: <b>${esc(card.name)}</b> ${esc(zl(bal[card.id] + amount))} · <b>${esc(from.name)}</b> ${esc(money(bal[from.id] - amount, from.currency))}` : '';
}

repayForm.addEventListener('input', syncRepay);
repayForm.addEventListener('change', syncRepay);
$('#rp-full').addEventListener('click', () => {
  repayForm.elements.amount.value = fmtInput(Number(repayForm.dataset.debt));
  syncRepay();
});
repayForm.addEventListener('submit', (ev) => {
  ev.preventDefault();
  const f = repayForm;
  const card = acc(f.dataset.card);
  const amount = amountOf(f.elements.amount);
  const fromId = f.elements.fromId.value;
  const errors = [];
  if (!(amount > 0)) errors.push('Podaj kwotę spłaty.');
  if (!fromId) errors.push('Wybierz konto, z którego spłacasz.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.elements.date.value)) errors.push('Podaj datę.');
  if (errors.length) {
    $('#rp-errors').textContent = errors.join(' ');
    return;
  }
  fin.txs.push(repaymentTx({ fromId, cardId: card.id, amount, date: f.elements.date.value, newId }));
  card.payFromId = fromId;
  save();
  closeDialog(REPAY);
  toast(`Spłacono ${zl(amount)}. Saldo karty: ${zl(balances(fin)[card.id])}.`);
  render();
});

// Szybkie dodawanie z adresu (np. ze Skrótu w Safari): finanse.html#dodaj?kwota=45,20&sprzedawca=Biedronka&kategoria=Zakupy
function handleHash() {
  const m = location.hash.match(/^#dodaj\??(.*)$/);
  if (!m) return;
  const p = new URLSearchParams(m[1]);
  const when = parseDate(p.get('data') ?? '') ?? { date: today() };
  const amount = Math.abs(parseAmount(p.get('kwota') ?? ''));
  const category = findCategory(fin.categories, p.get('kategoria') ?? '');
  const merchant = p.get('sprzedawca') ?? '';
  history.replaceState(null, '', location.pathname);
  const tx = { type: 'wydatek', amount: Number.isFinite(amount) ? amount : undefined, date: when.date, merchant, categoryId: category?.id ?? applyRules(merchant, fin.rules), accountId: accountForCard(fin.accounts, p.get('karta') ?? '') ?? defaultAccount('wydatek') };
  if (p.get('zapisz') === '1' && amount > 0) {
    const r = mergeImported(fin, [localizeTx({ ...tx, card: p.get('karta') || undefined, time: when.time, source: 'applepay', importKey: `ap|${when.date}|${when.time ?? ''}|${amount.toFixed(2)}|${merchant.toLowerCase()}` })], { newId });
    fin = r.fin;
    save();
    toast(r.added ? `Zapisano ${zlOpen(amount)} – ${merchant}.` : 'Ta płatność była już zapisana.');
    render();
  } else openTx(null, tx);
}
window.addEventListener('hashchange', handleHash);

// Po powrocie do aplikacji następnego dnia: zapisz stałe pozycje i odśwież „dziś”.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || ui.day === today()) return;
  ui.day = today();
  runRecurring();
  render();
});

// Po dotknięciu oka ekran i otwarte okno rysują się od nowa. To, co wpisano w oknie, i wybrane konta zostają.
const DIALOG_AMOUNTS = {
  'fin-dialog': syncTxAmounts,
  'acc-dialog': syncAccForm,
  'repay-dialog': syncRepay,
  'lots-dialog': () => redrawInPlace($('#ld-rows'), renderLots),
  'broker-dialog': updateBroker,
  'plan-dialog': () => planState.mode === 'pay' && updatePlanPay(),
  'loan-dialog': () => {
    redrawInPlace($('#lv-body'), renderLoanView);
    if ($('#lv-op-amount')?.value) loanOverpaySimText();
  },
  'confirm-dialog': () => confirmBody && ($('#cf-body').innerHTML = confirmBody()),
};
coverStart(() => {
  redrawInPlace($('#fin-root'), render);
  for (const select of $$('dialog[open] select')) select.refill?.();
  for (const dlg of $$('dialog[open]')) DIALOG_AMOUNTS[dlg.id]?.();
});

restoreView();
runRecurring();
render();
refreshLibraryAssets();
runPlans().catch(() => {});
handleHash();
scheduleDocCleanup(20000);
refreshLive = liveStart(onLive);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
