// Rdzeń obliczeń aplikacji: portfel, stopy zwrotu, podatki, plan wpłat, koszty brokerów.
// Bez DOM – plik jest wklejany do strony i testowany w Node.
import { exchangeNow, fullSession, symbolMarket } from './exchanges.js';

export const ACCOUNTS = ['IKE', 'IKZE', 'OKI', 'ZWYKLE'];
export const ACCOUNT_LABELS = { ALL: 'Wszystkie', IKE: 'IKE', IKZE: 'IKZE', OKI: 'OKI', ZWYKLE: 'Konto zwykłe' };
export const TX_LABELS = { kupno: 'Kupno', sprzedaz: 'Sprzedaż', wplata: 'Wpłata', wyplata: 'Wypłata', dywidenda: 'Dywidenda, odsetki', gotowka: 'Wolne środki', wycena: 'Wycena' };
const TYPE_ORDER = { wplata: 0, dywidenda: 1, sprzedaz: 1, kupno: 2, wycena: 3, wyplata: 4, gotowka: 5 };
const EPS = 1e-9;

export function isoAddDays(iso, n) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function isoAddMonths(iso, n) {
  const [y, m, day] = iso.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  t.setUTCDate(Math.min(day, last));
  return t.toISOString().slice(0, 10);
}

export const dayDiff = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

// Pary [data, wartość] posortowane rosnąco – ostatnia z datą <= iso (albo < iso, gdy strict).
export function lastOnOrBefore(pairs, iso, strict = false) {
  let lo = 0;
  let hi = (pairs?.length ?? 0) - 1;
  let found = null;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (strict ? pairs[mid][0] < iso : pairs[mid][0] <= iso) {
      found = pairs[mid];
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found;
}

export function fxAt(fx, ccy, iso) {
  if (!ccy || ccy === 'PLN') return 1;
  const p = lastOnOrBefore(fx?.[ccy], iso);
  return p ? p[1] : null;
}

// Do podatku: średni kurs NBP z ostatniego dnia roboczego przed dniem transakcji (art. 11a ustawy o PIT).
export function fxForTax(fx, ccy, iso) {
  if (!ccy || ccy === 'PLN') return 1;
  const p = lastOnOrBefore(fx?.[ccy], iso, true);
  return p ? p[1] : null;
}

/**
 * Kurs waluty do wyceny posiadanych funduszy: najnowszy znany, czyli rynkowy z chwili odczytu (prices.spot) albo średni
 * kurs NBP. Podatki i koszty zakupu liczą się zawsze po kursie NBP. Odczyt odległy od NBP o ponad 5% to błąd źródła.
 */
export function rateAt(prices, ccy, iso) {
  if (!ccy || ccy === 'PLN') return 1;
  const nbp = lastOnOrBefore(prices?.fx?.[ccy], iso);
  const spot = lastOnOrBefore(prices?.spot?.[ccy], iso);
  if (!nbp || !spot) return (spot ?? nbp)?.[1] ?? null;
  return spot[0] >= nbp[0] && Math.abs(spot[1] / nbp[1] - 1) <= 0.05 ? spot[1] : nbp[1];
}

const CLOCKS = {}; // utworzenie zegara trwa dużo dłużej niż odczyt godziny

/** Data i godzina w podanej strefie czasowej: { date: 'RRRR-MM-DD', time: 'GG:MM' }. */
export function clockIn(date, timeZone = 'Europe/Warsaw') {
  CLOCKS[timeZone] ??= new Intl.DateTimeFormat('en-GB', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const p = Object.fromEntries(CLOCKS[timeZone].formatToParts(date).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

/** Chwila (ISO, UTC), w której w danej strefie czasowej jest podana godzina, np. zamknięcie giełdy. */
export function instantAt(iso, time, timeZone = 'Europe/Warsaw') {
  const guess = Date.parse(`${iso}T${time}:00.000Z`);
  const there = clockIn(guess, timeZone);
  return new Date(2 * guess - Date.parse(`${there.date}T${there.time}:00.000Z`)).toISOString();
}

const created = (t) => t.createdAt ?? 0;
// Wpis dodany po „Wolnych środkach”. Wpisy z jednego zgrywania z XTB zapisują się razem, co do milisekund.
const SAME_MOMENT = 1000;
const addedAfter = (t, check) => created(t) > created(check) + SAME_MOMENT;

/**
 * Wpisy w kolejności: dzień po dniu, a w ciągu dnia wpłaty, sprzedaże, zakupy, wyceny, wypłaty i „Wolne środki”.
 * included (accountCash) – kolejność także wobec „Wolnych środków”: to stan z chwili wpisu, więc co dodano tego dnia po
 * nich, jest po nich, chyba że już to obejmowały (id → godzina tych „Wolnych środków”).
 */
export function sortTx(txs, included = null) {
  let rank = (t) => TYPE_ORDER[t.type];
  const checks = included ? txs.filter((t) => t.type === 'gotowka') : [];
  if (checks.length) {
    const after = (t, g) => (t.type === 'gotowka' ? created(t) > created(g) : included[t.id] ? included[t.id] > created(g) : addedAfter(t, g));
    const days = new Set(checks.map((g) => g.date));
    const ranks = new Map(txs.map((t) => [t, TYPE_ORDER[t.type] + (days.has(t.date) ? 10 * checks.filter((g) => g.date === t.date && g.account === t.account && after(t, g)).length : 0)]));
    rank = (t) => ranks.get(t);
  }
  return [...txs].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : rank(a) - rank(b) || created(a) - created(b)));
}

export const activeTx = (txs) => txs.filter((t) => !t.deleted);

// Zakupy i sprzedaże w kolejności liczenia jednostek. Tego samego dnia sprzedaż idzie pierwsza (z niej jest nowy zakup),
// chyba że sprzedano więcej, niż było na koncie – wtedy to jednostki kupione dopiero tego dnia.
function tradesInOrder(txs) {
  const held = {};
  const out = [];
  let waiting = [];
  const add = (t) => {
    const key = `${t.ticker}|${t.account}`;
    held[key] = (held[key] ?? 0) + (t.type === 'kupno' ? t.quantity : -t.quantity);
    out.push(t);
  };
  const flush = () => {
    waiting.forEach(add);
    waiting = [];
  };
  for (const t of sortTx(activeTx(txs))) {
    if (t.type !== 'kupno' && t.type !== 'sprzedaz') continue;
    if (waiting.length && waiting[0].date !== t.date) flush();
    if (t.type === 'sprzedaz' && t.quantity > (held[`${t.ticker}|${t.account}`] ?? 0) + EPS) waiting.push(t);
    else add(t);
  }
  flush();
  return out;
}

// Kwota transakcji w PLN bez prowizji: kwota z brokera (jeśli podana) albo ilość × cena × kurs NBP z dnia.
export function cashPLN(tx, fx) {
  if (Number.isFinite(tx.amountPLN) && tx.amountPLN > 0) return tx.amountPLN;
  const rate = fxAt(fx, tx.currency, tx.date);
  return rate ? tx.quantity * tx.price * rate : null;
}

// Rachunki prowadzone tylko w złotych: zakup i sprzedaż funduszu w innej walucie kosztują w XTB po 0,5%
// przewalutowania. Wartość pozycji, którą pokazuje XTB, jest już pomniejszona o koszt sprzedaży.
const PLN_ONLY = new Set(['IKE', 'IKZE', 'OKI']);
export const FX_FEE = 0.005;
export const exchangeFee = (account, currency) => (PLN_ONLY.has(account) && currency !== 'PLN' ? FX_FEE : 0);

/**
 * Ile zakup zabrał z rachunku albo ile przyniosła sprzedaż (w zł): z prowizją i kosztem przewalutowania.
 * Kwota przepisana z XTB już go zawiera, więc wtedy nic nie doliczamy. total – kwota rozliczona z wolnymi środkami
 * (accountState): ma pierwszeństwo, bo wynika z tego, ile pieniędzy naprawdę ubyło albo przybyło.
 */
export function tradeTotal(t, fx) {
  if (Number.isFinite(t.total)) return t.total;
  const gross = cashPLN(t, fx);
  if (gross === null) return null;
  const exchange = t.amountPLN > 0 ? 0 : exchangeFee(t.account, t.currency);
  return t.type === 'kupno' ? gross * (1 + exchange) + (t.feePLN || 0) : gross * (1 - exchange) - (t.feePLN || 0);
}

// O której zapisano cenę; null, gdy innego dnia niż data wpisu. Poprawiona „Wycena” to nowa cena, a transakcja odbyła się
// wtedy, kiedy ją dodano.
function typedAt(t) {
  const day = Date.parse(`${t.date}T00:00:00Z`);
  const stamp = t.type === 'wycena' ? Math.max(created(t), t.updatedAt ?? 0) : created(t);
  return stamp >= day - 2 * 3600e3 && stamp < day + 24 * 3600e3 ? stamp : null;
}

const PRICE_NOISE = 0.003; // dokładność ceny liczonej na zamknięcie giełdy
export const MISTAKE = 0.05; // większa różnica to raczej źle przepisana liczba albo średnia cena zakupu niż dzisiejszy kurs

// Zamknięcie giełdy instrumentu w dniu day: w Europie (fundusze w euro), w Warszawie albo w USA. Bez kursów giełdy nie
// znam, więc biorę tę, która kończy najpóźniej.
const closeAt = (inst, day) => Date.parse(inst?.est ? instantAt(day, '17:35') : inst?.quotes?.length && inst.source !== 'tiingo' ? instantAt(day, '17:05') : instantAt(day, '16:00', 'America/New_York'));

// Czy cena z wpisu t (z chwili at) jest nowsza niż kurs z dnia day: z odczytu w czasie sesji (inst.live) albo
// z zamknięcia giełdy. Zakup i sprzedaż są starsze niż kurs zamknięcia, nawet gdy wpisano je dopiero wieczorem.
function newerThan(inst, day, t, at) {
  if (t.date !== day) return t.date > day;
  const live = inst.live?.date === day ? inst.live : null;
  if (t.type !== 'wycena' && (!live || live.final)) return false;
  return at(t) > (live ? Date.parse(live.at) : closeAt(inst, day));
}

// Cena transakcji daleka od kursu to literówka albo średnia z dawnych zakupów. „Wycena” to zawsze cena z tego dnia.
const credible = (t, price) => t.type === 'wycena' || Math.abs(t.price / price - 1) <= MISTAKE;

// Fundusz z kursami z giełdy: ostatni kurs (najwyżej sprzed tygodnia) albo nowsza od niego cena z wpisu – do następnego
// kursu. typed – wpisy z cenami tego funduszu i godziny tych cen (typedPrices).
function quotedPrice(inst, typed, iso) {
  const quote = lastOnOrBefore(inst.quotes, iso);
  if (!quote || dayDiff(quote[0], iso) > 7) return null;
  const [day, price] = quote;
  const own = typed?.list.findLast((t) => t.date <= iso && newerThan(inst, day, t, typed.at) && credible(t, price));
  return own ? { price: own.price, own } : { price };
}

// Fundusz z ceną liczoną na zamknięcie jego giełdy (est). Cena z wpisu nowszego niż ostatni odczyt (inst.live – odczyt
// z trwającego dnia) liczy się do następnego odczytu. Cena przepisana z XTB po sesji (pole session – dzień tej sesji)
// jest ceną tego dnia, a jeśli różni się od obliczonej o więcej niż jej dokładność, poprawia też następne dni. Po
// skróconej sesji i w święto w USA ich nie poprawia, bo obliczona cena nie obejmuje jeszcze kursu z USA z tego dnia.
function estimatedPrice(inst, typed, iso) {
  const s = lastOnOrBefore(inst.series, iso);
  if (!s) return null;
  const known = (typed?.list ?? []).filter((t) => t.date <= iso);
  // Bez odczytu z tego dnia cena jest z zamknięcia giełdy, a poprawia ją tylko cena przepisana po tej sesji.
  const own = known.findLast((t) => t.session === s[0] || ((t.date > s[0] || inst.live?.date === s[0]) && newerThan(inst, s[0], t, typed.at) && credible(t, s[1])));
  if (own) return { price: own.price, own };
  const fix = known.findLast((t) => t.session && fullSession(symbolMarket(t.ticker), t.session));
  const then = fix ? lastOnOrBefore(inst.series, fix.session) : null;
  const k = then && then[0] === fix.session ? fix.price / then[1] : 1;
  return Math.abs(k - 1) > PRICE_NOISE ? { price: s[1] * k, fix } : { price: s[1] };
}

/**
 * Wpisy z ceną jednostki (zakup, sprzedaż, wycena), osobno dla każdego instrumentu, od najstarszej ceny:
 * { ticker: { list, at } }, gdzie at(wpis) – chwila, z której jest jego cena, albo null, gdy jej nie znam.
 * Transakcja była najpóźniej przy zamknięciu giełdy, a gdy obejmowały ją już „Wolne środki” z tego dnia (accountCash) –
 * przed ich przepisaniem.
 */
function typedPrices(txs, prices) {
  const live = activeTx(txs);
  const included = {}; // rachunek → wpisy zapisane po „Wolnych środkach”, które już je obejmowały
  const at = (t) => {
    const typed = typedAt(t);
    if (typed === null || t.type === 'wycena') return typed;
    const late = live.some((g) => g.type === 'gotowka' && g.date === t.date && g.account === t.account && addedAfter(t, g));
    const check = late ? (included[t.account] ??= accountCash(live, prices?.fx ?? {}, t.account).included)[t.id] : null;
    // Najwcześniej, o 15:05 czasu UTC (latem), kończy się sesja w Warszawie.
    const close = typed > Date.parse(`${t.date}T15:00:00Z`) ? closeAt(prices?.instruments?.[t.ticker], t.date) : Infinity;
    return Math.min(typed - SAME_MOMENT, close, check ? check - 1 : Infinity);
  };
  const out = {};
  for (const t of sortTx(live)) if (t.ticker && t.price > 0 && ['kupno', 'sprzedaz', 'wycena'].includes(t.type)) (out[t.ticker] ??= { list: [], at }).list.push(t);
  for (const own of Object.values(out)) {
    // Kilka cen z jednego dnia: kolejność według godzin. „Wycena” zapisana innego dnia to cena z końca tamtego.
    const times = new Map(own.list.filter((t, i, all) => t.date === all[i - 1]?.date || t.date === all[i + 1]?.date).map((t) => [t, at(t) ?? (t.type === 'wycena' ? Number.MAX_SAFE_INTEGER : 0)]));
    if (times.size) own.list.sort((a, b) => (a.date === b.date ? times.get(a) - times.get(b) : a.date < b.date ? -1 : 1));
  }
  return out;
}

const knownPrice = (inst, typed, iso) => quotedPrice(inst, typed, iso) ?? (inst.est ? estimatedPrice(inst, typed, iso) : null);

/**
 * Ceny funduszy w kolejnych dniach: (symbol, dzień) → { price } – kurs z giełdy albo szacunek na jej zamknięcie (est),
 * { price, own } – cena wprost z wpisu, { price, fix } – szacunek poprawiony ceną z XTB. null – fundusz bez takiej ceny:
 * wycena od ceny z wpisu według indeksu.
 */
export function priceBook(prices, txs) {
  const typed = typedPrices(txs, prices);
  const seen = {};
  return (ticker, iso) => {
    const inst = prices?.instruments?.[ticker];
    const days = (seen[ticker] ??= {});
    if (days[iso] === undefined) days[iso] = inst ? knownPrice(inst, typed[ticker], iso) : null;
    return days[iso];
  };
}

export const priceBasis = (prices, txs, ticker, iso) => priceBook(prices, txs)(ticker, iso);

/**
 * Sesja giełdy w Europie, z której jest cena funduszu ticker widoczna teraz w XTB (now, w ms), albo cena z dnia day
 * z przeszłości. null – giełda działa, w danych nie ma jeszcze jej ostatniej sesji albo fundusz nie ma ceny z giełdy.
 */
export function closedSession(inst, ticker, now, day = null) {
  const last = inst?.est ? inst.series.at(-1) : null;
  if (!last) return null;
  if (day && day < clockIn(now).date) return lastOnOrBefore(inst.series, day)?.[0] ?? null;
  if (inst.live?.date === last[0] && !inst.live.final) return null;
  const session = exchangeNow(symbolMarket(ticker), now);
  return !session.open && session.day === last[0] ? session.day : null;
}

// Cena instrumentu w jego walucie w dniu iso: kurs z giełdy, cena liczona na jej zamknięcie (est) albo nowsza cena
// z wpisu. Bez nich – najnowsza znana cena (kurs, transakcja, ręczna wycena) przesunięta o zmianę indeksu-proxy.
export function makePricer(prices, txs) {
  const own = typedPrices(txs, prices);
  const anchors = Object.fromEntries(Object.entries(own).map(([ticker, { list }]) => [ticker, list.map((t) => [t.date, t.price])]));
  return (ticker, iso) => {
    const inst = prices?.instruments?.[ticker];
    const known = inst ? knownPrice(inst, own[ticker], iso) : null;
    if (known) return known.price;
    const quote = lastOnOrBefore(inst?.quotes, iso);
    const anchor = anchors[ticker] ? lastOnOrBefore(anchors[ticker], iso) : null;
    const base = quote && (!anchor || quote[0] > anchor[0]) ? quote : anchor;
    // Zakup późniejszy niż ostatnie dane (np. dzisiejszy): do czasu notowań wycena według ceny zakupu.
    if (!base) return anchors[ticker]?.[0]?.[1] ?? null;
    if (inst?.series?.length) {
      const s0 = lastOnOrBefore(inst.series, base[0]);
      const s1 = lastOnOrBefore(inst.series, iso);
      if (s0 && s1) return (base[1] * s1[1]) / s0[1];
    }
    return base[1];
  };
}

export function lastDataDate(prices) {
  let last = null;
  for (const pairs of [prices?.fx?.USD, ...Object.values(prices?.instruments ?? {}).flatMap((i) => [i.series, i.quotes])]) {
    const d = pairs?.[pairs.length - 1]?.[0];
    if (d && (!last || d > last)) last = d;
  }
  return last;
}

// Dzienna oś wartości portfela w PLN (po przewalutowaniu, jak w XTB) i indeks stopy zwrotu ważonej czasem (TWR).
// Pieniądze dołożone tego dnia liczą się od początku dnia, wyjęte – do końca: r = (V + wyjęte) / (V_poprz + dołożone) − 1.
// Dywidenda z funduszu (wpis z ticker) to też wynik: po jej wypłacie kurs jednostki spada o tę kwotę. Odsetki od
// wolnych środków (wpis bez ticker) nie pochodzą z funduszy, więc ich tu nie ma.
export function buildTimeline(txs, prices, { account = 'ALL', today = null } = {}) {
  const trades = tradesInOrder(txs.filter((t) => account === 'ALL' || t.account === account));
  if (!trades.length) return { points: [], issues: [], units: {} };
  const fx = prices?.fx ?? {};
  const price = makePricer(prices, txs);
  const currency = {};
  for (const t of trades) currency[t.ticker] = t.currency;
  const byDate = new Map();
  for (const t of trades) (byDate.get(t.date) ?? byDate.set(t.date, []).get(t.date)).push(t);
  // Weekend bez wpisów pomijamy, ale cena wpisana w sobotę albo niedzielę („Wycena”) liczy się od razu.
  const valued = new Set(activeTx(txs).filter((t) => t.type === 'wycena').map((t) => t.date));
  const dividends = new Map();
  for (const t of activeTx(txs)) if (t.type === 'dywidenda' && t.ticker && (account === 'ALL' || t.account === account)) dividends.set(t.date, (dividends.get(t.date) ?? 0) + (Number(t.amountPLN) || 0));

  const start = trades[0].date;
  const dataEnd = lastDataDate(prices);
  let end = today ?? dataEnd ?? trades[trades.length - 1].date;
  if (trades[trades.length - 1].date > end) end = trades[trades.length - 1].date;

  const units = {};
  const net = {}; // jednostki pomniejszone o koszt przewalutowania przy sprzedaży
  const issues = new Set();
  const points = [];
  let prevValue = 0;
  let index = 1;
  let invested = 0;
  for (let d = start; d <= end; d = isoAddDays(d, 1)) {
    const todays = byDate.get(d) ?? [];
    const dow = new Date(`${d}T00:00:00Z`).getUTCDay();
    if ((dow === 0 || dow === 6) && !todays.length && !valued.has(d) && !dividends.has(d)) continue;
    const income = dividends.get(d) ?? 0;
    let inflow = 0;
    let outflow = 0;
    let added = 0; // dołożone pieniądze: zakupy ponad to, co dała wcześniejsza sprzedaż z tego dnia
    const later = {}; // koszt przyszłej sprzedaży dzisiejszych zakupów, w jednostkach
    for (const t of todays) {
      const total = tradeTotal(t, fx);
      if (total === null) {
        issues.add(`Brak kursu ${t.currency} z ${t.date} – wpisz kwotę w PLN dla tej transakcji.`);
        continue;
      }
      const change = t.type === 'kupno' ? t.quantity : -t.quantity;
      const fee = exchangeFee(t.account, t.currency);
      units[t.ticker] = (units[t.ticker] ?? 0) + change;
      net[t.ticker] = (net[t.ticker] ?? 0) + change * (1 - fee);
      if (t.type === 'kupno') {
        inflow += total;
        added = Math.max(added, inflow - outflow);
        later[t.ticker] = (later[t.ticker] ?? 0) + t.quantity * fee;
      } else {
        outflow += total;
        if (units[t.ticker] < -EPS) issues.add(`Sprzedaż ${t.ticker} z ${t.date} przekracza posiadaną liczbę jednostek.`);
      }
    }
    let value = 0;
    let exitCost = 0;
    for (const [ticker, u] of Object.entries(units)) {
      if (Math.abs(u) < EPS) continue;
      const p = price(ticker, d);
      const rate = rateAt(prices, currency[ticker], d);
      if (p === null || rate === null) {
        issues.add(`Brak wyceny ${ticker} na ${d}.`);
        continue;
      }
      value += net[ticker] * p * rate;
      exitCost += (later[ticker] ?? 0) * p * rate;
    }
    // Koszt przyszłej sprzedaży obciąża stopę zwrotu raz, przy pierwszym zakupie. Dopłata obciąża ją tylko kosztem zakupu,
    // bo inaczej każda kolejna wpłata zaniżałaby wynik od nowa. Zamiana funduszu na inny to dalej te same pieniądze.
    const extra = prevValue > EPS && inflow > 0 ? (exitCost * added) / inflow : 0;
    const base = prevValue + added;
    const ret = base > EPS ? (value + income + added - (inflow - outflow) + extra) / base - 1 : 0;
    index *= 1 + ret;
    invested += inflow - outflow;
    points.push({ date: d, value, inflow, outflow, income, invested, index, ret });
    prevValue = value;
  }
  return { points, issues: [...issues], units };
}

// ---------- Stan rachunku: wolna gotówka + ETF-y ----------
const LATE_DEPOSIT_DAYS = 5;
const grosze = (x) => Math.round(x * 100) / 100;
// O ile może się mylić kwota policzona bez danych z XTB: grosze z zaokrągleń i kurs wymiany inny niż średni kurs NBP.
const RATE_GAP = 0.005;
const tradeRoom = (t, gross) => (t.amountPLN > 0 ? 0 : 0.02 + (t.currency === 'PLN' ? 0 : RATE_GAP * gross));

/**
 * Wolna gotówka na rachunku dzień po dniu, z wpisów: wpłaty, wypłaty, zakupy i sprzedaże (z prowizją i kosztem
 * przewalutowania, jeśli nie podano kwoty z XTB), dywidendy i odsetki. Zakup większy niż gotówka z wpisów oznacza
 * wpłatę, której nie ma w dzienniku: trafia do missing i liczy się jako wpłacona (inaczej wynik byłby sztucznie wysoki).
 * Wpis „Wolne środki” (gotowka) ustawia kwotę z aplikacji XTB. Gdy gotówki jest mniej, niż wynika z wpisów, najpierw
 * znikają brakujące wpłaty – zakup opłaciła widocznie wpłata zapisana później. Mała różnica to kurs wymiany XTB: dzielę
 * ją między transakcje zrobione od poprzedniego sprawdzenia (totals: transakcja → kwota, która naprawdę przeszła przez
 * rachunek). Większej wpisy nie tłumaczą, więc trafia do gaps: { id, date, amount, open } – pewnie brakuje zakupu albo
 * wpłaty; open – część, której użytkownik nie uznał jeszcze za koszty albo odsetki (pole accepted we wpisie, w zł).
 * paid – wpłacone minus wypłacone; adjusted – suma niewyjaśnionych różnic; drift – suma wielkości wszystkich różnic bez
 * znaku; late – ile zakupów opłaciła dopiero późniejsza wpłata; included – wpisy zapisane tego samego dnia po „Wolnych
 * środkach”, które już je obejmowały (id → godzina tych „Wolnych środków”); days – [[data, gotówka, wpłacone], …].
 */
export function accountCash(txs, fx, account) {
  const own = sortTx(activeTx(txs).filter((t) => t.account === account));
  const included = {};
  const order = [];
  let state = cashStart();
  for (let i = 0; i < own.length; ) {
    let end = i;
    while (own[end]?.date === own[i].date) end++;
    const { list, known } = cashDay(state, own.slice(i, end), fx);
    for (const t of list) cashStep(state, t, fx);
    Object.assign(included, known);
    order.push(...list);
    i = end;
  }
  const late = [...state.covered.values()].reduce((s, x) => s + x, 0);
  // Zakupy opłacone wpłatą zapisaną później: jeszcze raz od początku, z gotówką do czasu tej wpłaty na minusie.
  if (late) state = order.reduce((s, t) => cashStep(s, t, fx, state.covered), cashStart());
  return { ...state, late, included };
}

/**
 * Rachunek w chwili wpisu t z formularza: { before, after } – stan (accountCash) tuż przed nim i z nim. Nowy wpis jest
 * z teraz, a poprawiany zostaje w chwili, w której go dodano. Późniejszych wpisów tu nie ma.
 */
export function cashAt(txs, fx, t) {
  const entry = { ...t, createdAt: txs.find((x) => x.id === t.id)?.createdAt ?? Infinity };
  if (['kupno', 'sprzedaz'].includes(t.type) && !(tradeTotal(t, fx) > 0)) Object.assign(entry, { quantity: 0, price: 0, amountPLN: 0 });
  const all = [...txs.filter((x) => x.id !== t.id && x.account === t.account && x.date <= t.date), entry];
  const order = sortTx(all, accountCash(all, fx, t.account).included);
  const i = order.indexOf(entry);
  return { before: accountCash(order.slice(0, i), fx, t.account), after: accountCash(order.slice(0, i + 1), fx, t.account) };
}

// Kolejność wpisów z jednego dnia. Wpis dodany po „Wolnych środkach” liczy się po nich (np. sprzedaż po porannym zgraniu
// z XTB). Mógł być jednak wcześniejszy i tylko zapisany później – wtedy przy zgraniu widać różnicę, którą tłumaczy.
// Z możliwych miejsc biorę te, po których zostaje najmniej niewyjaśnionych pieniędzy. state – stan z poprzednich dni.
function cashDay(state, today, fx) {
  const checks = today.filter((t) => t.type === 'gotowka');
  const added = [];
  if (checks.length)
    for (const t of today) {
      const earlier = t.type === 'gotowka' || t.type === 'wycena' ? [] : checks.filter((g) => addedAfter(t, g));
      if (earlier.length) added.push([t, earlier]);
    }
  if (!added.length) return { list: today };
  added.sort(([a], [b]) => created(a) - created(b)).splice(6);
  const unexplained = (s) => [...s.covered.values(), ...s.gaps.map((g) => Math.abs(g.open)), ...s.missing.map((m) => m.amount)].reduce((sum, x) => sum + x, 0);
  const before = unexplained(state);
  const variants = Math.min(1000, added.reduce((n, [, earlier]) => n * (earlier.length + 1), 1));
  let best = null;
  for (let k = 0; k < variants && !(best?.left <= before + 0.005); k++) {
    const known = {};
    let rest = k;
    for (const [t, earlier] of added) {
      const back = rest % (earlier.length + 1); // 0 – po wszystkich „Wolnych środkach”, 1 – obejmują go już ostatnie…
      rest = Math.floor(rest / (earlier.length + 1));
      if (back) known[t.id] = created(earlier.at(-back));
    }
    const list = sortTx(today, known);
    const left = unexplained(list.reduce((s, t) => cashStep(s, t, fx), cashCopy(state)));
    if (!best || left < best.left - 0.005) best = { list, known, left };
  }
  return best;
}

// Stan rachunku po kolejnych wpisach. floor – o ile gotówka może być na minusie, recent – transakcje od poprzednich
// „Wolnych środków”, których kwoty nie znamy dokładnie.
const cashStart = () => ({ cash: 0, paid: 0, income: 0, adjusted: 0, drift: 0, missing: [], gaps: [], checked: null, days: [], issues: [], covered: new Map(), totals: new Map(), floor: 0, recent: [] });
const cashCopy = (s) => ({ ...s, missing: s.missing.map((m) => ({ ...m })), gaps: [...s.gaps], days: [...s.days], issues: [...s.issues], covered: new Map(s.covered), totals: new Map(s.totals), recent: [...s.recent] });

// Dopisuje do stanu s jeden wpis. paidLater – zakupy (id → kwota) opłacone wpłatą zapisaną później.
function cashStep(s, t, fx, paidLater = null) {
  const settle = (x, more) => s.totals.set(x, grosze(s.totals.get(x) + (x.type === 'kupno' ? -more : more)));
  const amount = Number(t.amountPLN) || 0;
  let size = amount;
  if (t.type === 'wplata') {
    // Przelew zaksięgowany parę dni po zakupie, który z niego opłacono: to te same pieniądze.
    let left = amount;
    for (const m of s.missing) {
      if (dayDiff(m.date, t.date) > LATE_DEPOSIT_DAYS) continue;
      const used = Math.min(m.amount, left);
      m.amount = grosze(m.amount - used);
      left -= used;
    }
    s.missing = s.missing.filter((m) => m.amount > 0);
    s.cash += left;
    s.paid += left;
  } else if (t.type === 'wyplata') {
    s.cash -= amount;
    s.paid -= amount;
  } else if (t.type === 'dywidenda') {
    s.cash += amount;
    s.income += amount;
  } else if (t.type === 'gotowka') {
    let room = s.recent.reduce((sum, x) => sum + x.room, 0);
    for (const m of s.missing) {
      const excess = grosze(s.cash - amount);
      // Zgadza się co do różnicy kursowej: całą kwotę opłaciła późniejsza wpłata. Sama różnica kursowa niczego nie wyjaśnia.
      const used = m.amount - excess <= Math.min(room, excess) ? m.amount : excess > room ? excess : 0;
      if (!(used > 0)) continue;
      m.amount = grosze(m.amount - used);
      s.cash -= used;
      s.paid -= used;
      s.covered.set(m.id, grosze((s.covered.get(m.id) ?? 0) + used));
    }
    s.missing = s.missing.filter((m) => m.amount > 0);
    const diff = grosze(amount - s.cash);
    if (diff && Math.abs(diff) <= room) {
      let left = diff;
      for (const x of s.recent) {
        const part = grosze((left * x.room) / room);
        settle(x.t, part);
        left = grosze(left - part);
        room -= x.room;
      }
    } else if (diff) {
      s.adjusted += diff;
      const accepted = t.accepted * diff > 0 ? Math.abs(t.accepted) : 0;
      s.gaps.push({ id: t.id, date: t.date, amount: diff, open: Math.sign(diff) * grosze(Math.max(0, Math.abs(diff) - accepted)) });
    }
    s.drift += Math.abs(diff);
    s.cash = amount;
    s.floor = 0;
    s.recent = [];
    s.checked = { date: t.date, amount };
  } else if (t.type === 'kupno' || t.type === 'sprzedaz') {
    const exact = tradeTotal(t, fx);
    if (exact === null) {
      s.issues.push(`Brak kursu ${t.currency} z ${t.date} – wpisz kwotę w PLN dla tej transakcji.`);
      return s;
    }
    const total = grosze(exact);
    size = cashPLN(t, fx);
    s.cash += t.type === 'kupno' ? -total : total;
    s.totals.set(t, total);
    const room = tradeRoom(t, size);
    if (room) s.recent.push({ t, room });
    s.floor -= paidLater?.get(t.id) ?? 0;
  } else return s;
  if (s.cash < s.floor) {
    const lack = grosze(s.floor - s.cash);
    s.cash = s.floor;
    // Różnica do 1% transakcji to kurs wymiany albo zaokrąglenie, a nie brakująca wpłata.
    if (lack > Math.max(2, 0.01 * size)) {
      s.missing.push({ id: t.id, date: t.date, amount: lack, type: t.type, ticker: t.ticker });
      s.paid += lack;
    } else {
      // Więcej pieniędzy na rachunku nie było, więc zakup bez kwoty z XTB kosztował o tyle mniej.
      if (t.type === 'kupno' && !(t.amountPLN > 0)) settle(t, lack);
      else s.adjusted += lack;
      s.drift += lack;
    }
  }
  for (const k of ['cash', 'paid', 'income', 'adjusted']) s[k] = grosze(s[k]);
  if (s.days.at(-1)?.[0] === t.date) s.days.pop();
  s.days.push([t.date, s.cash, s.paid]);
  return s;
}

/**
 * Ile jest na rachunku (albo na wszystkich): value = units (ETF-y) + cash (wolna gotówka), paid – wpłacone pieniądze,
 * gain – wynik. points – to samo dzień po dniu, od pierwszego wpisu do dziś. Wpisy z przyszłą datą jeszcze się nie liczą.
 * Zysk zawsze składa się z części: zysk pozycji (positions) + closed (sprzedane jednostki) + income (dywidendy, odsetki)
 * + adjusted (różnica w gotówce, której nie tłumaczą wpisy; gaps – z czego się wzięła).
 */
export function accountState(txs, prices, { account = 'ALL', today = null } = {}) {
  const live = activeTx(txs).filter((t) => !today || t.date <= today);
  const accounts = ACCOUNTS.filter((a) => (account === 'ALL' || a === account) && live.some((t) => t.account === a && t.type !== 'wycena'));
  const flows = accounts.map((a) => accountCash(live, prices?.fx ?? {}, a));
  // Wykres, tabela i zysk konta liczą transakcje po tych samych kwotach.
  const totals = new Map(flows.flatMap((f) => [...f.totals]));
  const settled = live.map((t) => (totals.has(t) ? { ...t, total: totals.get(t) } : t));
  const timeline = buildTimeline(settled, prices, { account, today });
  const own = settled.filter((t) => accounts.includes(t.account));
  const { list: positions, closed } = openPositions(own, makePricer(prices, settled), prices, timeline.points.at(-1)?.date ?? today);
  const unitsAt = new Map(timeline.points.map((p) => [p.date, p.value]));
  const dates = [...new Set([...unitsAt.keys(), ...flows.flatMap((f) => f.days.map((d) => d[0]))])].sort();
  if (today && dates.length && dates.at(-1) < today) dates.push(today);
  let units = 0;
  const points = dates.map((date) => {
    units = unitsAt.get(date) ?? units;
    let cash = 0;
    let paid = 0;
    for (const f of flows) {
      const d = lastOnOrBefore(f.days, date);
      cash += d?.[1] ?? 0;
      paid += d?.[2] ?? 0;
    }
    return { date, value: units + cash, units, cash, paid };
  });
  const last = points.at(-1) ?? { date: today, value: 0, units: 0, cash: 0, paid: 0 };
  const sum = (k) => flows.reduce((s, f) => s + f[k], 0);
  const gain = last.value - last.paid;
  return {
    ...last,
    accounts,
    gain,
    gainPct: last.paid > 0 ? gain / last.paid : null,
    positions,
    closed,
    income: sum('income'),
    adjusted: sum('adjusted'),
    gaps: flows.flatMap((f, i) => f.gaps.map((g) => ({ ...g, account: accounts[i] }))),
    checked: flows.length === 1 ? flows[0].checked : null,
    missing: flows.flatMap((f, i) => f.missing.map((m) => ({ ...m, account: accounts[i] }))),
    included: Object.assign({}, ...flows.map((f) => f.included)),
    issues: [...new Set([...timeline.issues, ...flows.flatMap((f) => f.issues)])],
    points,
    timeline,
  };
}

// Różnica w gotówce, o której warto powiedzieć: mniej niż 5 zł to nie zakup, a do 50 zł nadwyżki to raczej odsetki.
const GAP_BUY = 5;
const GAP_DEPOSIT = 50;
const ACCEPTED_GAP = 0.02; // część kosztu pozycji, która może być opłatą, a nie zakupem innego funduszu

/**
 * Czego pewnie brakuje we wpisach, skoro w XTB jest inna kwota wolnych środków: [{ account, type, amount, date }].
 * Mniej pieniędzy – zakup (kupno), dużo więcej – wpłata (wplata). Do czasu dopisania zysk konta jest o tyle zaniżony
 * albo zawyżony.
 */
export function cashGaps(state) {
  return state.accounts.flatMap((account) => {
    const open = state.gaps.filter((g) => g.account === account && g.open);
    const amount = grosze(open.reduce((s, g) => s + g.open, 0));
    const type = amount <= -GAP_BUY ? 'kupno' : amount >= GAP_DEPOSIT ? 'wplata' : null;
    return type ? [{ account, type, amount: Math.abs(amount), date: open.at(-1).date }] : [];
  });
}

/** Uznaje różnice za koszty albo odsetki: zwraca do zapisania wpisy „Wolne środki” z kwotą różnicy. */
export function acceptGaps(txs, gaps) {
  return txs.flatMap((t) => {
    const gap = gaps.find((g) => g.id === t.id && g.open);
    return gap ? [{ ...t, accepted: gap.amount }] : [];
  });
}

const XTB_UNITS_EPS = 5e-5; // XTB pokazuje liczbę jednostek z czterema miejscami po przecinku

/**
 * „Zgraj z XTB”: porównuje liczby przepisane z aplikacji XTB z wpisami i wylicza, czego w nich brakuje.
 * xtb – { cash: wolne środki, limitLeft: pozostały limit wpłat, units: { fundusz: jednostki }, values: { fundusz: zł } };
 * czego nie podano, to pomijamy. limit – roczny limit wpłat rachunku.
 * now – godzina odczytu z XTB (ms): po zamknięciu giełdy przepisana wartość poprawia wycenę także w następne dni.
 * fill – { deposit: data wpłaty, buys: { fundusz: { date, price } } }, jeśli użytkownik je poprawił. Domyślnie bierzemy
 * dni, przy których gotówka z wpisów najlepiej zgadza się z każdą kwotą przepisaną z XTB, i cenę z tego dnia.
 * Wynik: held – fundusze na rachunku, rows – porównanie każdej liczby, txs – wpisy do zapisania (z id istniejącego wpisu, jeśli tylko go poprawiają),
 * before i after – stan rachunku bez nich i z nimi, rest – ile gotówki nie tłumaczą wpisy (liczy się do wyniku).
 * Gdy znamy liczbę jednostek każdego funduszu, zakupu nie brakuje: mała różnica to koszty i nie pytam o nią więcej.
 */
export function xtbCheck({ txs, prices, account, today, now = Date.now(), limit = null, xtb, fill = {} }) {
  const fx = prices?.fx ?? {};
  const live = activeTx(txs).filter((t) => t.date <= today);
  const before = accountState(live, prices, { account, today });
  const held = holdings(live, prices, today).filter((h) => h.account === account);
  const price = makePricer(prices, live);
  const rows = [];
  let deposit = 0;
  const buys = [];
  if (limit && Number.isFinite(xtb.limitLeft)) {
    const app = grosze(contributions(live, today.slice(0, 4))[account]);
    const real = grosze(limit - xtb.limitLeft);
    rows.push({ key: 'limit', app, xtb: real, diff: grosze(real - app) });
    deposit = Math.max(0, grosze(real - app));
  }
  for (const h of held) {
    const units = xtb.units?.[h.ticker];
    if (!Number.isFinite(units)) continue;
    const gap = Math.round((units - h.quantity) * 1e6) / 1e6;
    const diff = Math.abs(gap) < XTB_UNITS_EPS ? 0 : gap;
    rows.push({ key: 'units', ticker: h.ticker, app: h.quantity, xtb: units, diff });
    if (diff > 0) buys.push({ ticker: h.ticker, currency: h.currency, quantity: diff });
  }
  const hasCash = Number.isFinite(xtb.cash);
  if (hasCash) rows.push({ key: 'cash', app: grosze(before.cash), xtb: xtb.cash, diff: grosze(xtb.cash - before.cash) });

  // Drugie zgrywanie tego samego dnia poprawia wpisy z pierwszego, zamiast dodawać kolejne. Z kilku wpisów z jednego dnia
  // liczy się ostatni, więc to jego poprawiam i zostawiam na jego miejscu.
  const inOrder = sortTx(live);
  const todays = (type, ticker) => inOrder.findLast((t) => t.type === type && t.account === account && t.date === today && t.ticker === ticker);
  const merged = (list) => [...live.filter((t) => !list.some((x) => x.id === t.id)), ...list];
  // Cena jednostki, gdy brakuje tylko jednego zakupu, i to w złotówkach (bez kursu wymiany): kosztował tyle, ile wolnych
  // środków ubyło ponad to, co wynika z wpisów.
  const spentPerUnit = (list) => {
    if (buys.length !== 1 || buys[0].currency !== 'PLN') return null;
    const gap = accountCash(merged(list), fx, account).gaps.findLast((g) => g.open < 0);
    return gap ? -gap.open / buys[0].quantity : null;
  };
  const entries = (depositDay, buyDay) => {
    const deposits = deposit ? [{ id: 'xtb-wplata', account, createdAt: 0, type: 'wplata', date: fill.deposit || depositDay, amountPLN: deposit }] : [];
    const prev = todays('gotowka');
    const cash = hasCash ? [{ id: prev?.id ?? 'xtb-gotowka', account, createdAt: now, ...(prev?.accepted ? { accepted: prev.accepted } : {}), type: 'gotowka', date: today, amountPLN: xtb.cash }] : [];
    const spent = spentPerUnit([...deposits, ...cash]);
    const missing = buys.map((b) => {
      const own = fill.buys?.[b.ticker] ?? {};
      const date = own.date || buyDay;
      const known = price(b.ticker, date);
      const guess = spent && (!known || Math.abs(spent / known - 1) <= MISTAKE) ? spent : known;
      return { id: `xtb-kupno-${b.ticker}`, account, createdAt: 0, type: 'kupno', date, ...b, price: own.price > 0 ? own.price : grosze(guess ?? 0), feePLN: 0 };
    });
    return [...deposits, ...missing, ...cash];
  };
  const lackDay = before.missing.find((m) => m.type === 'kupno')?.date;
  const checkDay = before.checked?.date;
  const thisYear = (d) => d && d.startsWith(today.slice(0, 4));
  let best = null;
  for (const d of [lackDay, today, checkDay].filter(thisYear)) {
    for (const b of [today, checkDay].filter(Boolean)) {
      const list = entries(d, b);
      const c = accountCash(merged(list), fx, account);
      const unexplained = c.drift + c.late + c.missing.reduce((s, m) => s + m.amount, 0);
      if (!best || unexplained < best.unexplained - 0.005) best = { list, unexplained };
    }
  }
  const list = best.list;

  for (const h of held) {
    const value = xtb.values?.[h.ticker];
    const inst = prices?.instruments?.[h.ticker];
    const rate = rateAt(prices, h.currency, today) * (1 - exchangeFee(account, h.currency));
    if (!(value > 0) || !rate) continue;
    const units = rows.find((r) => r.key === 'units' && r.ticker === h.ticker)?.xtb ?? h.quantity;
    // Porównanie samej ceny, po doliczeniu brakujących jednostek: zgadza się w granicach dokładności szacunku (a przy
    // kursie z GPW – różnicy między ostatnią transakcją a ceną, po której można sprzedać) albo jest inna. Bardzo duża
    // różnica przy funduszu strategii, który ma bieżącą cenę, to pewnie pomyłka przy przepisywaniu.
    const off = h.value > 0 ? Math.abs(value / units / (h.value / h.quantity) - 1) : null;
    const current = inst && (inst.est || quotedPrice(inst, null, today));
    const wrong = current && off > MISTAKE;
    const fit = off === null ? undefined : off <= PRICE_NOISE ? 'zgadza' : wrong && !inst.library ? 'pomylka' : 'inna';
    // Takiej wartości nie zapisuję bez wyjaśnienia (ask): to pewnie wartość całego konta razem z wolnymi środkami albo
    // innej liczby jednostek, bo w aplikacji brakuje zakupu.
    const cash = hasCash ? xtb.cash : before.cash;
    const ask = fit === 'pomylka' && Math.abs(value - before.units - cash) <= PRICE_NOISE * value ? 'konto' : wrong && !Number.isFinite(xtb.units?.[h.ticker]) ? 'jednostki' : undefined;
    rows.push({ key: 'value', ticker: h.ticker, app: grosze(h.value ?? 0), xtb: value, diff: grosze(value - (h.value ?? 0)), fit, ask });
    if (ask) continue;
    const prev = todays('wycena', h.ticker);
    if (units > 0) list.push({ id: prev?.id ?? `xtb-wycena-${h.ticker}`, account, createdAt: prev?.createdAt ?? 0, updatedAt: now, type: 'wycena', date: today, ticker: h.ticker, currency: h.currency, price: Math.round((value / units / rate) * 1e6) / 1e6, session: closedSession(inst, h.ticker, now) ?? undefined });
  }
  const result = () => accountState(merged(list), prices, { account, today });
  let after = result();
  const known = held.length && held.every((h) => rows.some((r) => r.key === 'units' && r.ticker === h.ticker && r.diff >= 0));
  const small = ACCEPTED_GAP * after.positions.reduce((s, h) => s + h.cost, 0);
  const costs = known ? acceptGaps(merged(list), after.gaps.filter((g) => g.amount < 0 && -g.amount <= small)) : [];
  if (costs.length) {
    for (const t of costs) {
      const i = list.findIndex((x) => x.id === t.id);
      list.splice(i < 0 ? list.length : i, 1, t);
    }
    after = result();
  }
  return { held, rows, txs: list, before, after, rest: grosze(after.adjusted) };
}

/**
 * Dziennik po zapisaniu zgrania: list – wpisy z xtbCheck, nowe i poprawione. „Wolne środki” przepisane teraz mają godzinę
 * zgrania, także gdy poprawiają wpis z rana, bo obejmują wszystko, co jest już w dzienniku. Dawne „Wolne środki”, w których
 * zgranie wyjaśniło tylko różnicę, i pozostałe wpisy zostają w chwili, w której je dodano.
 */
export function saveXtb(txs, list, { newId, now = Date.now() }) {
  const entries = list.map((t, i) => {
    const prev = txs.find((x) => x.id === t.id);
    const added = t.type === 'gotowka' ? t.createdAt : prev?.createdAt ?? now + i;
    return { ...prev, ...t, id: prev ? t.id : newId(), createdAt: added, updatedAt: now, ...(t.type === 'wplata' || t.type === 'kupno' ? { note: 'dopisane przy zgrywaniu z XTB' } : {}) };
  });
  return { txs: [...txs.filter((t) => !entries.some((e) => e.id === t.id)), ...entries], entries };
}

/**
 * Czy sygnał na stronie jest jeszcze aktualny. Po ostatniej sesji miesiąca (nextDecision) powinien zastąpić go nowy.
 * null – aktualny; inaczej { forMonth: miesiąc brakującego sygnału, missing: rynki bez kursu z tej sesji albo null,
 * gdy strona nie była jeszcze od tego czasu zaktualizowana }.
 */
export function signalStatus({ signal, nextDecision, pending = null }, today) {
  if (!signal || !nextDecision || today <= nextDecision) return null;
  return { forMonth: isoAddMonths(`${nextDecision.slice(0, 7)}-01`, 1).slice(0, 7), missing: pending?.missing ?? null };
}

/**
 * Zakup tuż przed decyzją: ile dni do niej zostało, gdy podgląd wskazuje inny rynek niż obecny sygnał. Fundusz kupiony
 * teraz trzeba by wtedy zaraz zamienić, a każda zamiana kosztuje. null – nie ma o czym uprzedzać.
 */
export function switchRisk(signalAsset, previewAsset, today, nextDecision, maxDays = 10) {
  if (!signalAsset || !previewAsset || previewAsset === signalAsset || !nextDecision) return null;
  const days = Math.round((Date.parse(nextDecision) - Date.parse(today)) / 86400000);
  return days >= 0 && days <= maxDays ? days : null;
}

/** Skrót stanu rachunku dla Finansów; historia: [data, razem, wpłacone, gotówka] z końca miesięcy albo z każdego dnia. */
export function accountSummary(state, { daily = false } = {}) {
  const rows = state.points
    .filter((p, i, all) => daily || i === all.length - 1 || all[i + 1].date.slice(0, 7) !== p.date.slice(0, 7))
    .map((p) => [p.date, grosze(p.value), grosze(p.paid), grosze(p.cash)]);
  return { value: grosze(state.value), units: grosze(state.units), cash: grosze(state.cash), invested: grosze(state.paid), date: state.date, daily, history: daily ? rows : rows.slice(-240) };
}

/** Okres wykresu z wybranego przycisku albo dat: { from, to, full } – full, gdy to cała historia. */
export function chartRange(points, { range, from, to }) {
  const first = points[0].date;
  const last = points.at(-1).date;
  const clamp = (d) => (d < first ? first : d > last ? last : d);
  const months = { '1M': -1, '3M': -3, '6M': -6, '1R': -12, '3L': -36 }[range];
  const own = range === 'CUSTOM' && from && to;
  const start = own ? clamp(from) : months ? clamp(isoAddMonths(last, months)) : range === 'YTD' ? clamp(`${last.slice(0, 4)}-01-01`) : first;
  const end = own ? clamp(to) : last;
  return { from: start, to: end, full: start === first && end === last };
}

// Statystyki dla zakresu dat: zysk w PLN, TWR, TWR rocznie, maks. obsunięcie, przepływy.
export function rangeStats(points, from, to) {
  const inRange = points.filter((p) => p.date >= from && p.date <= to);
  if (!inRange.length) return null;
  const i0 = points.indexOf(inRange[0]);
  const base = i0 > 0 ? points[i0 - 1] : null;
  const baseIndex = base ? base.index : 1;
  const baseValue = base ? base.value : 0;
  const last = inRange[inRange.length - 1];
  const flows = inRange.reduce((a, p) => a + p.inflow - p.outflow, 0);
  const income = inRange.reduce((a, p) => a + p.income, 0);
  const twr = last.index / baseIndex - 1;
  const days = dayDiff(base ? base.date : inRange[0].date, last.date);
  let peak = baseIndex;
  let maxDrawdown = 0;
  for (const p of inRange) {
    peak = Math.max(peak, p.index);
    maxDrawdown = Math.min(maxDrawdown, p.index / peak - 1);
  }
  return {
    from: base ? base.date : inRange[0].date,
    to: last.date,
    days,
    twr,
    annualized: days >= 365 ? (1 + twr) ** (365 / days) - 1 : null,
    gain: last.value - baseValue - flows + income,
    startValue: baseValue,
    endValue: last.value,
    flows,
    maxDrawdown,
  };
}

// Okrągłe wartości na osi wykresu, mniej więcej count odstępów między min a max.
export function axisTicks(min, max, count = 4) {
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const ticks = [];
  for (let k = Math.ceil(min / step - 1e-9); k * step <= max + step * 1e-9; k++) ticks.push(Number((k * step).toPrecision(12)));
  return ticks;
}

// Opisy tych wartości w procentach: tyle miejsc po przecinku, żeby żadna nie była zaokrąglona (2,5%, a nie 3%).
export function percentLabels(ticks) {
  const rounded = (v, digits) => Number((v * 100).toFixed(digits));
  const digits = [0, 1].find((d) => ticks.every((v) => Math.abs(v * 100 - rounded(v, d)) < 1e-6)) ?? 2;
  return ticks.map((v) => {
    const x = rounded(v, digits);
    return x === 0 ? '0%' : `${x < 0 ? '−' : ''}${Math.abs(x).toFixed(digits).replace('.', ',')}%`;
  });
}

// Seria wzorca przeskalowana tak, by w dniu bazowym wynosiła 0%.
export function rebase(pairs, fromDate, toDate) {
  const base = lastOnOrBefore(pairs, fromDate) ?? pairs?.find(([d]) => d >= fromDate);
  if (!base) return [];
  return pairs.filter(([d]) => d >= base[0] && d <= toDate).map(([d, v]) => [d, v / base[1] - 1]);
}

// Zysk do PIT-38 dla konta zwykłego: FIFO, kursy NBP z dnia poprzedniego, prowizje jako koszt.
export function realizedGains(txs, fx, { account = 'ZWYKLE' } = {}) {
  const lots = {};
  const sales = [];
  const byYear = {};
  const issues = [];
  for (const t of tradesInOrder(txs.filter((x) => x.account === account))) {
    const rate = fxForTax(fx, t.currency, t.date);
    if (rate === null) {
      issues.push(`Brak kursu NBP sprzed ${t.date} dla ${t.currency}.`);
      continue;
    }
    const amount = t.quantity * t.price * rate;
    const fee = t.feePLN || 0;
    if (t.type === 'kupno') {
      (lots[t.ticker] ??= []).push({ date: t.date, quantity: t.quantity, costPerUnit: (amount + fee) / t.quantity });
      continue;
    }
    let remaining = t.quantity;
    let cost = 0;
    const queue = lots[t.ticker] ?? [];
    while (remaining > EPS && queue.length) {
      const lot = queue[0];
      const take = Math.min(lot.quantity, remaining);
      cost += take * lot.costPerUnit;
      lot.quantity -= take;
      remaining -= take;
      if (lot.quantity <= EPS) queue.shift();
    }
    if (remaining > EPS) issues.push(`Sprzedaż ${t.ticker} z ${t.date}: w historii brakuje zakupu ${remaining.toFixed(4)} jedn.`);
    const year = t.date.slice(0, 4);
    const row = (byYear[year] ??= { revenue: 0, costs: 0, income: 0, tax: 0 });
    row.revenue += amount;
    row.costs += cost + fee;
    row.income += amount - cost - fee;
    sales.push({ date: t.date, ticker: t.ticker, quantity: t.quantity, revenue: amount, cost: cost + fee, gain: amount - cost - fee });
  }
  // Podstawa i podatek zaokrąglane do pełnych złotych (Ordynacja podatkowa).
  for (const row of Object.values(byYear)) row.tax = row.income > 0 ? Math.round(Math.round(row.income) * 0.19) : 0;
  return { byYear, sales, openLots: lots, issues };
}

// Pozycje konta zwykłego ze stratą – ich sprzedaż przed końcem roku obniży podatek od tegorocznych zysków.
export function harvestCandidates(txs, prices, today) {
  const fx = prices?.fx ?? {};
  const { openLots, byYear } = realizedGains(txs, fx);
  const price = makePricer(prices, txs);
  const currency = {};
  for (const t of activeTx(txs)) if (t.ticker && t.currency) currency[t.ticker] = t.currency;
  const ytdIncome = byYear[today.slice(0, 4)]?.income ?? 0;
  const candidates = [];
  for (const [ticker, lots] of Object.entries(openLots)) {
    const quantity = lots.reduce((a, l) => a + l.quantity, 0);
    if (quantity <= EPS) continue;
    const p = price(ticker, today);
    const rate = fxAt(fx, currency[ticker], today);
    if (p === null || rate === null) continue;
    const value = quantity * p * rate;
    const cost = lots.reduce((a, l) => a + l.quantity * l.costPerUnit, 0);
    if (value < cost) candidates.push({ ticker, quantity, value, cost, loss: cost - value });
  }
  const totalLoss = candidates.reduce((a, c) => a + c.loss, 0);
  return { ytdIncome, candidates, totalLoss, potentialSaving: Math.max(0, Math.min(totalLoss, ytdIncome)) * 0.19 };
}

// Bieżące pozycje z wyceną (po przewalutowaniu, jak w XTB): instrument × rachunek.
export const holdings = (txs, prices, today) => openPositions(txs, makePricer(prices, txs), prices, today).list;

// list – pozycje, closed – zysk ze sprzedanych jednostek (kwota ze sprzedaży minus ich średni koszt).
function openPositions(txs, price, prices, today) {
  const map = new Map();
  let closed = 0;
  for (const t of tradesInOrder(txs)) {
    const key = `${t.ticker}|${t.account}`;
    const h = map.get(key) ?? { ticker: t.ticker, account: t.account, currency: t.currency, quantity: 0, cost: 0 };
    const total = tradeTotal(t, prices?.fx) ?? 0;
    if (t.type === 'kupno') {
      h.quantity += t.quantity;
      h.cost += total;
    } else {
      const sold = h.quantity > EPS ? h.cost * Math.min(1, t.quantity / h.quantity) : 0; // średni koszt jednostki
      if (h.quantity > EPS) h.quantity -= t.quantity;
      h.cost -= sold;
      closed += total - sold;
    }
    map.set(key, h);
  }
  const list = [];
  for (const h of map.values()) {
    if (h.quantity <= EPS) continue;
    const p = price(h.ticker, today);
    const rate = rateAt(prices, h.currency, today);
    const value = p !== null && rate !== null ? h.quantity * p * rate * (1 - exchangeFee(h.account, h.currency)) : null;
    list.push({ ...h, price: p, value, gain: value === null ? null : value - h.cost, gainPct: value === null || !h.cost ? null : value / h.cost - 1 });
  }
  const sum = list.reduce((a, h) => a + (h.value ?? 0), 0);
  for (const h of list) h.weight = sum ? (h.value ?? 0) / sum : 0;
  return { list: list.sort((a, b) => (b.value ?? 0) - (a.value ?? 0)), closed };
}

// Wpłaty w roku kalendarzowym na każdy rachunek (do limitów IKE/IKZE).
export function contributions(txs, year) {
  const out = { IKE: 0, IKZE: 0, OKI: 0, ZWYKLE: 0 };
  for (const t of activeTx(txs)) if (t.type === 'wplata' && t.date.startsWith(String(year)) && t.account in out) out[t.account] += t.amountPLN || 0;
  return out;
}

export function limitsFor(podatki, year) {
  const years = Object.keys(podatki.limits).map(Number).sort();
  const y = years.includes(year) ? year : years.filter((x) => x <= year).pop() ?? years[0];
  return { ...podatki.limits[y], year: y, exact: y === year };
}

// Kolejność wpłat: IKZE (jeśli odliczenie > 10% ryczałtu przy wypłacie) → IKE → OKI (od 2027) albo konto zwykłe.
export function planContributions({ budget, year, podatki, used = {}, taxRate, selfEmployed = false }) {
  const lim = limitsFor(podatki, year);
  const ikzeLimit = selfEmployed ? lim.ikzeFirma : lim.ikze;
  const ikzeRoom = Math.max(0, ikzeLimit - (used.IKZE ?? 0));
  const ikeRoom = Math.max(0, lim.ike - (used.IKE ?? 0));
  const okiAvailable = year >= Number(podatki.oki.start.slice(0, 4));
  const okiRate = podatki.oki.rates[year] ?? podatki.oki.rates[Math.max(...Object.keys(podatki.oki.rates).map(Number))];
  let left = Math.max(0, budget || 0);
  const steps = [];
  const add = (account, cap, reason) => {
    const amount = Math.min(left, cap);
    if (amount > 0) {
      steps.push({ account, amount, reason });
      left -= amount;
    }
  };
  const ikzeReason = `Wpłatę odliczysz od dochodu: zwrot ok. ${Math.round(Math.min(left, ikzeRoom) * taxRate)} zł przy stawce ${Math.round(taxRate * 100)}%. Zmiany pozycji GEM bez podatku, a przy wypłacie po 65. roku życia płacisz 10% ryczałtu.`;
  const ikeReason = 'Zmiany pozycji GEM bez podatku Belki, a wypłata po 60. roku życia jest zwolniona z podatku. Przy wcześniejszej wypłacie płacisz tylko podatek od zysku, jak na koncie zwykłym.';
  if (taxRate > podatki.ikze.exitTax) {
    add('IKZE', ikzeRoom, ikzeReason);
    add('IKE', ikeRoom, ikeReason);
  } else {
    add('IKE', ikeRoom, ikeReason);
    add('IKZE', ikzeRoom, 'Przy Twojej stawce odliczenie jest niższe niż 10% ryczałtu przy wypłacie, więc IKZE ma sens dopiero po wypełnieniu IKE.');
  }
  if (okiAvailable) add('OKI', Infinity, `Bez limitu wpłat i bez podatku od zysków. Za zagraniczne ETF-y płacisz ${(okiRate * 100).toFixed(2).replace('.', ',')}% wartości rocznie. W XTB (konto tylko w złotówkach) GEM wypada w backteście tak samo jak na koncie zwykłym z subkontem USD, a lepiej niż na koncie zwykłym w złotówkach.`);
  else add('ZWYKLE', Infinity, 'Podatek Belki przy każdej zmianie pozycji. Załóż subkonto USD i realizuj straty przed końcem roku. Od 2027 r. rozważ OKI.');
  const ikze = steps.find((s) => s.account === 'IKZE')?.amount ?? 0;
  return { steps, refund: ikze * taxRate, ikeRoom, ikzeRoom, ikeLimit: lim.ike, ikzeLimit, limitYear: lim.year, limitStatus: lim.status, exactYear: lim.exact };
}

// Połowa różnicy między ceną kupna i sprzedaży funduszu na S&P 500 notowanego w złotówkach na GPW (LYPS.PL / ETFSP500):
// zamknięcie 23.12.2026 – 0,57%, przyjmujemy ostrożnie 0,6%.
export const GPW_HALF_SPREAD = 0.003;

// Roczny koszt zmian pozycji GEM u brokera. Z subkontem USD przewalutowanie dotyczy tylko zmian z udziałem ETF-u w EUR
// (eurShare). Na rachunku tylko w PLN każda zmiana to przewalutowanie przy sprzedaży i przy zakupie, chyba że jedną ze
// stron są akcje USA kupione w złotówkach na GPW (usShare) – wtedy zamiast przewalutowania płacisz połowę spreadu.
export function brokerCost(broker, { value, perYear, eurShare, usShare = 0, wrapper, afterPromo = false }) {
  const available = wrapper === 'ike' ? broker.accounts.ike === 'tak' : broker.accounts.zwykle === 'tak';
  if (!available) return { available: false };
  const usd = wrapper === 'ike' ? broker.ikeUsd === true : broker.regularUsd === true;
  const commission = afterPromo && Number.isFinite(broker.commissionAfterPromo) ? broker.commissionAfterPromo : broker.commission;
  const plnSide = Math.min(broker.fx, GPW_HALF_SPREAD);
  const perSwitch = 2 * commission + (usd ? eurShare * broker.fx : (2 - usShare) * broker.fx + usShare * plnSide);
  return { available: true, usd, perSwitch, annualPct: perSwitch * perYear, annualPLN: perSwitch * perYear * value };
}

// Notowania funduszu na danym rynku, które mają sens na rachunku (np. fundusz w PLN wypłacający dywidendę ma w konfiguracji
// accounts: ['IKE', 'IKZE', 'OKI'] – na koncie zwykłym od dywidendy płaci się podatek).
export function listingsFor(asset, account = null) {
  const all = asset?.listings?.length ? asset.listings : [{ ticker: asset.xtb.ticker, currency: asset.xtb.currency, exchange: asset.xtb.exchange }];
  const allowed = account ? all.filter((l) => !l.accounts || l.accounts.includes(account)) : all;
  return allowed.length ? allowed : all;
}

// Doradca waluty zakupu. Waluta notowania nie zmienia ekspozycji walutowej (fundusz S&P 500 trzyma akcje w USD,
// niezależnie od tego, czy kupisz go w USD, EUR, czy PLN), ale decyduje o liczbie przewalutowań:
// teraz (gotówka w innej walucie) i przy kolejnej zmianie pozycji (prawdopodobieństwa z historii sygnałów).
export function currencyAdvice({ asset, assets, account = null, accountCurrencies = ['PLN'], cash = 'PLN', transitions = {}, fx = 0.005 }) {
  const listings = listingsFor(assets[asset], account);
  const plnOnly = accountCurrencies.every((c) => c === 'PLN');
  if (plnOnly) {
    const listing = listings.find((l) => l.currency === 'PLN') ?? listings[0];
    const conversions = listing.currency === 'PLN' ? 0 : 1;
    return { listing, plnOnly: true, conversionsNow: conversions, expectedFuture: conversions, costNow: conversions * fx, alternatives: listings.filter((l) => l !== listing) };
  }
  const next = transitions[asset] ?? {};
  const ranking = listings
    .filter((l) => accountCurrencies.includes(l.currency))
    .map((l) => {
      const now = l.currency === cash ? 0 : 1;
      let future = 0;
      for (const [nextAsset, p] of Object.entries(next)) {
        const currencies = assets[nextAsset] ? listingsFor(assets[nextAsset], account).map((x) => x.currency) : [];
        future += currencies.includes(l.currency) ? 0 : p;
      }
      return { listing: l, now, future, total: now + future };
    })
    .sort((x, y) => x.total - y.total);
  if (!ranking.length) return { listing: listings[0], plnOnly: false, conversionsNow: 1, expectedFuture: 1, costNow: fx, alternatives: listings.slice(1) };
  const best = ranking[0];
  return { listing: best.listing, plnOnly: false, conversionsNow: best.now, expectedFuture: best.future, costNow: best.now * fx, ranking, alternatives: listings.filter((l) => l !== best.listing) };
}

export function currencyAdviceText(advice, cash) {
  const l = advice.listing;
  if (advice.plnOnly) {
    if (advice.conversionsNow) return `${l.ticker} (${l.currency}, ${l.exchange}). Rachunek jest tylko w PLN, więc zapłacisz 0,5% za przewalutowanie przy zakupie i 0,5% przy sprzedaży.`;
    const others = advice.alternatives.map((x) => x.ticker).join(', ');
    return `${l.ticker} (${l.currency}, ${l.exchange}) – bez przewalutowania przy zakupie i sprzedaży.${others ? ` Ten sam indeks w innej walucie (${others}) kosztuje na tym rachunku 0,5% przy zakupie i 0,5% przy sprzedaży.` : ''}`;
  }
  const now = advice.conversionsNow ? `przewalutowanie ${cash}→${l.currency} teraz (0,5%)` : `bez przewalutowania (masz już ${l.currency})`;
  const future = advice.expectedFuture > 0 ? `; przy następnej zmianie pozycji ok. ${Math.round(advice.expectedFuture * 100)}% szans na kolejne przewalutowanie` : '; następna zmiana pozycji też bez przewalutowania';
  return `${l.ticker} (${l.currency}, ${l.exchange}) – ${now}${future}.`;
}

// Scalanie dwóch list transakcji (np. telefon i komputer): wygrywa nowsza wersja każdego wpisu.
export function mergeTransactions(a = [], b = []) {
  const map = new Map();
  for (const t of [...a, ...b]) {
    const prev = map.get(t.id);
    if (!prev || (t.updatedAt ?? 0) > (prev.updatedAt ?? 0)) map.set(t.id, t);
  }
  return sortTx([...map.values()]);
}

export function validateTx(t) {
  const errors = [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t.date ?? '')) errors.push('Podaj datę.');
  if (!ACCOUNTS.includes(t.account)) errors.push('Wybierz rachunek.');
  if (!TX_LABELS[t.type]) errors.push('Wybierz typ transakcji.');
  if (['kupno', 'sprzedaz', 'wycena'].includes(t.type)) {
    if (!t.ticker) errors.push('Wybierz instrument.');
    if (!(t.price > 0)) errors.push('Podaj cenę jednostki.');
    if (!t.currency) errors.push('Podaj walutę.');
  }
  if (['kupno', 'sprzedaz'].includes(t.type) && !(t.quantity > 0)) errors.push('Podaj liczbę jednostek.');
  if (['wplata', 'wyplata', 'dywidenda'].includes(t.type) && !(t.amountPLN > 0)) errors.push('Podaj kwotę w PLN.');
  if (t.type === 'gotowka' && !(t.amountPLN >= 0)) errors.push('Podaj kwotę wolnych środków z XTB (może być 0).');
  return errors;
}
