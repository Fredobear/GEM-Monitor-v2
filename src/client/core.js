// Rdzeń obliczeń aplikacji: portfel, stopy zwrotu, podatki, plan wpłat, koszty brokerów.
// Bez DOM i bez importów – plik jest wklejany do strony i testowany w Node.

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

export function sortTx(txs) {
  return [...txs].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : TYPE_ORDER[a.type] - TYPE_ORDER[b.type] || (a.createdAt ?? 0) - (b.createdAt ?? 0)));
}

export const activeTx = (txs) => txs.filter((t) => !t.deleted);

// Kwota transakcji w PLN bez prowizji: kwota z brokera (jeśli podana) albo ilość × cena × kurs NBP z dnia.
export function cashPLN(tx, fx) {
  if (Number.isFinite(tx.amountPLN) && tx.amountPLN > 0) return tx.amountPLN;
  const rate = fxAt(fx, tx.currency, tx.date);
  return rate ? tx.quantity * tx.price * rate : null;
}

// Rachunki prowadzone tylko w złotych: zakup funduszu w innej walucie kosztuje w XTB 0,5% przewalutowania.
const PLN_ONLY = new Set(['IKE', 'IKZE', 'OKI']);
export const FX_FEE = 0.005;

/**
 * Ile zakup zabrał z rachunku albo ile przyniosła sprzedaż (w zł): z prowizją i kosztem przewalutowania.
 * Kwota przepisana z XTB już go zawiera, więc wtedy nic nie doliczamy.
 */
export function tradeTotal(t, fx) {
  const gross = cashPLN(t, fx);
  if (gross === null) return null;
  const exchange = PLN_ONLY.has(t.account) && t.currency !== 'PLN' && !(t.amountPLN > 0) ? FX_FEE : 0;
  return t.type === 'kupno' ? gross * (1 + exchange) + (t.feePLN || 0) : gross * (1 - exchange) - (t.feePLN || 0);
}

// Cena instrumentu w jego walucie w dniu iso: notowanie (jeśli świeże), a w przeciwnym razie najnowsza znana cena –
// notowanie albo cena z transakcji lub ręcznej wyceny – przesunięta o zmianę indeksu-proxy.
export function makePricer(prices, txs) {
  const anchors = {};
  for (const t of sortTx(activeTx(txs))) {
    if (!t.ticker || !(t.price > 0) || !['kupno', 'sprzedaz', 'wycena'].includes(t.type)) continue;
    (anchors[t.ticker] ??= []).push([t.date, t.price]);
  }
  return (ticker, iso) => {
    const inst = prices?.instruments?.[ticker];
    const quote = inst?.quotes?.length ? lastOnOrBefore(inst.quotes, iso) : null;
    if (quote && dayDiff(quote[0], iso) <= 7) return quote[1];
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

// Dzienna oś wartości portfela w PLN i indeks stopy zwrotu ważonej czasem (TWR).
// Wpływy liczone na początek dnia, wypływy na koniec: r = (V + wypływ) / (V_poprz + wpływ) − 1.
export function buildTimeline(txs, prices, { account = 'ALL', today = null } = {}) {
  const list = sortTx(activeTx(txs).filter((t) => account === 'ALL' || t.account === account));
  const trades = list.filter((t) => t.type === 'kupno' || t.type === 'sprzedaz');
  if (!trades.length) return { points: [], issues: [], units: {} };
  const fx = prices?.fx ?? {};
  const price = makePricer(prices, txs);
  const currency = {};
  for (const t of trades) currency[t.ticker] = t.currency;
  const byDate = new Map();
  for (const t of trades) (byDate.get(t.date) ?? byDate.set(t.date, []).get(t.date)).push(t);
  // Weekend bez wpisów pomijamy, ale cena wpisana w sobotę albo niedzielę („Wycena”) liczy się od razu.
  const valued = new Set(activeTx(txs).filter((t) => t.type === 'wycena').map((t) => t.date));

  const start = trades[0].date;
  const dataEnd = lastDataDate(prices);
  let end = today ?? dataEnd ?? trades[trades.length - 1].date;
  if (trades[trades.length - 1].date > end) end = trades[trades.length - 1].date;

  const units = {};
  const issues = new Set();
  const points = [];
  let prevValue = 0;
  let index = 1;
  let invested = 0;
  for (let d = start; d <= end; d = isoAddDays(d, 1)) {
    const todays = byDate.get(d) ?? [];
    const dow = new Date(`${d}T00:00:00Z`).getUTCDay();
    if ((dow === 0 || dow === 6) && !todays.length && !valued.has(d)) continue;
    let inflow = 0;
    let outflow = 0;
    for (const t of todays) {
      const total = tradeTotal(t, fx);
      if (total === null) {
        issues.add(`Brak kursu ${t.currency} z ${t.date} – wpisz kwotę w PLN dla tej transakcji.`);
        continue;
      }
      if (t.type === 'kupno') {
        units[t.ticker] = (units[t.ticker] ?? 0) + t.quantity;
        inflow += total;
      } else {
        units[t.ticker] = (units[t.ticker] ?? 0) - t.quantity;
        outflow += total;
        if (units[t.ticker] < -EPS) issues.add(`Sprzedaż ${t.ticker} z ${t.date} przekracza posiadaną liczbę jednostek.`);
      }
    }
    let value = 0;
    for (const [ticker, u] of Object.entries(units)) {
      if (Math.abs(u) < EPS) continue;
      const p = price(ticker, d);
      const rate = fxAt(fx, currency[ticker], d);
      if (p === null || rate === null) {
        issues.add(`Brak wyceny ${ticker} na ${d}.`);
        continue;
      }
      value += u * p * rate;
    }
    const base = prevValue + inflow;
    const ret = base > EPS ? (value + outflow) / base - 1 : 0;
    index *= 1 + ret;
    invested += inflow - outflow;
    points.push({ date: d, value, inflow, outflow, invested, index, ret });
    prevValue = value;
  }
  return { points, issues: [...issues], units };
}

// ---------- Stan rachunku: wolna gotówka + ETF-y ----------
const LATE_DEPOSIT_DAYS = 5;
const grosze = (x) => Math.round(x * 100) / 100;

/**
 * Wolna gotówka na rachunku dzień po dniu, z wpisów: wpłaty, wypłaty, zakupy i sprzedaże (z prowizją i kosztem
 * przewalutowania, jeśli nie podano kwoty z XTB), dywidendy i odsetki. Zakup większy niż gotówka z wpisów oznacza
 * wpłatę, której nie ma w dzienniku: trafia do missing i liczy się jako wpłacona (inaczej wynik byłby sztucznie wysoki).
 * Wpis „Wolne środki” (gotowka) ustawia kwotę z aplikacji XTB. Gdy gotówki jest mniej, niż wynika z wpisów, najpierw
 * znikają brakujące wpłaty – zakup opłaciła widocznie wpłata zapisana później; reszta różnicy to koszty albo odsetki.
 * paid – wpłacone minus wypłacone; adjusted – suma tych różnic, drift – suma ich wielkości bez znaku;
 * late – ile zakupów opłaciła dopiero późniejsza wpłata; days – [[data, gotówka, wpłacone], …].
 */
export function accountCash(txs, fx, account) {
  const first = cashFlow(txs, fx, account, new Map());
  if (!first.covered.size) return { ...first, late: 0 };
  return { ...cashFlow(txs, fx, account, first.covered), late: [...first.covered.values()].reduce((s, x) => s + x, 0) };
}

// covered – zakupy (id → kwota) opłacone wpłatą zapisaną później: do czasu tej wpłaty gotówka jest o tyle na minusie.
function cashFlow(txs, fx, account, covered) {
  const out = { cash: 0, paid: 0, income: 0, adjusted: 0, drift: 0, missing: [], checked: null, days: [], issues: [], covered: new Map() };
  let floor = 0;
  for (const t of sortTx(activeTx(txs))) {
    if (t.account !== account) continue;
    const amount = Number(t.amountPLN) || 0;
    let size = amount;
    if (t.type === 'wplata') {
      // Przelew zaksięgowany parę dni po zakupie, który z niego opłacono: to te same pieniądze.
      let left = amount;
      for (const m of out.missing) {
        if (dayDiff(m.date, t.date) > LATE_DEPOSIT_DAYS) continue;
        const used = Math.min(m.amount, left);
        m.amount = grosze(m.amount - used);
        left -= used;
      }
      out.missing = out.missing.filter((m) => m.amount > 0);
      out.cash += left;
      out.paid += left;
    } else if (t.type === 'wyplata') {
      out.cash -= amount;
      out.paid -= amount;
    } else if (t.type === 'dywidenda') {
      out.cash += amount;
      out.income += amount;
    } else if (t.type === 'gotowka') {
      for (const m of out.missing) {
        const used = grosze(Math.min(m.amount, Math.max(0, out.cash - amount)));
        if (!(used > 0)) continue;
        m.amount = grosze(m.amount - used);
        out.cash -= used;
        out.paid -= used;
        out.covered.set(m.id, grosze((out.covered.get(m.id) ?? 0) + used));
      }
      out.missing = out.missing.filter((m) => m.amount > 0);
      out.adjusted += amount - out.cash;
      out.drift += Math.abs(amount - out.cash);
      out.cash = amount;
      floor = 0;
      out.checked = { date: t.date, amount };
    } else if (t.type === 'kupno' || t.type === 'sprzedaz') {
      const total = tradeTotal(t, fx);
      if (total === null) {
        out.issues.push(`Brak kursu ${t.currency} z ${t.date} – wpisz kwotę w PLN dla tej transakcji.`);
        continue;
      }
      size = cashPLN(t, fx);
      out.cash += t.type === 'kupno' ? -total : total;
      floor -= covered.get(t.id) ?? 0;
    } else continue;
    if (out.cash < floor) {
      const lack = grosze(floor - out.cash);
      out.cash = floor;
      // Różnica do 1% transakcji to kurs wymiany albo zaokrąglenie, a nie brakująca wpłata.
      if (lack > Math.max(2, 0.01 * size)) {
        out.missing.push({ id: t.id, date: t.date, amount: lack, type: t.type, ticker: t.ticker });
        out.paid += lack;
      } else {
        out.adjusted += lack;
        out.drift += lack;
      }
    }
    for (const k of ['cash', 'paid', 'income', 'adjusted']) out[k] = grosze(out[k]);
    if (out.days.at(-1)?.[0] === t.date) out.days.pop();
    out.days.push([t.date, out.cash, out.paid]);
  }
  return out;
}

/**
 * Ile jest na rachunku (albo na wszystkich): value = units (ETF-y) + cash (wolna gotówka), paid – wpłacone pieniądze,
 * gain – wynik. points – to samo dzień po dniu, od pierwszego wpisu do dziś. Wpisy z przyszłą datą jeszcze się nie liczą.
 */
export function accountState(txs, prices, { account = 'ALL', today = null } = {}) {
  const live = activeTx(txs).filter((t) => !today || t.date <= today);
  const accounts = ACCOUNTS.filter((a) => (account === 'ALL' || a === account) && live.some((t) => t.account === a && t.type !== 'wycena'));
  const flows = accounts.map((a) => accountCash(live, prices?.fx ?? {}, a));
  const timeline = buildTimeline(live, prices, { account, today });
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
    income: sum('income'),
    adjusted: sum('adjusted'),
    checked: flows.length === 1 ? flows[0].checked : null,
    missing: flows.flatMap((f, i) => f.missing.map((m) => ({ ...m, account: accounts[i] }))),
    issues: [...new Set([...timeline.issues, ...flows.flatMap((f) => f.issues)])],
    points,
    timeline,
  };
}

const XTB_UNITS_EPS = 5e-5; // XTB pokazuje liczbę jednostek z czterema miejscami po przecinku

/**
 * „Zgraj z XTB”: porównuje liczby przepisane z aplikacji XTB z wpisami i wylicza, czego w nich brakuje.
 * xtb – { cash: wolne środki, limitLeft: pozostały limit wpłat, units: { fundusz: jednostki }, values: { fundusz: zł } };
 * czego nie podano, to pomijamy. limit – roczny limit wpłat rachunku.
 * fill – { deposit: data wpłaty, buys: { fundusz: { date, price } } }, jeśli użytkownik je poprawił. Domyślnie bierzemy
 * dni, przy których gotówka z wpisów najlepiej zgadza się z każdą kwotą przepisaną z XTB, i cenę z tego dnia.
 * Wynik: held – fundusze na rachunku, rows – porównanie każdej liczby, txs – wpisy do zapisania (z id istniejącego wpisu, jeśli tylko go poprawiają),
 * before i after – stan rachunku bez nich i z nimi, rest – ile gotówki nie tłumaczą wpisy (liczy się do wyniku).
 */
export function xtbCheck({ txs, prices, account, today, limit = null, xtb, fill = {} }) {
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

  // Drugie zgrywanie tego samego dnia poprawia wpisy z pierwszego, zamiast dodawać kolejne.
  const todays = (type, ticker) => live.find((t) => t.type === type && t.account === account && t.date === today && t.ticker === ticker);
  const entries = (depositDay, buyDay) => {
    const list = [];
    const add = (o) => list.push({ id: todays(o.type, o.ticker)?.id ?? `xtb-${list.length}`, account, createdAt: list.length, ...o });
    if (deposit) list.push({ id: 'xtb-wplata', account, createdAt: 0, type: 'wplata', date: fill.deposit || depositDay, amountPLN: deposit });
    for (const b of buys) {
      const own = fill.buys?.[b.ticker] ?? {};
      const date = own.date || buyDay;
      list.push({ id: `xtb-kupno-${b.ticker}`, account, createdAt: 0, type: 'kupno', date, ...b, price: own.price > 0 ? own.price : grosze(price(b.ticker, date) ?? 0), feePLN: 0 });
    }
    if (hasCash) add({ type: 'gotowka', date: today, amountPLN: xtb.cash });
    return list;
  };
  const merged = (list) => [...live.filter((t) => !list.some((x) => x.id === t.id)), ...list];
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
    const quote = prices?.instruments?.[h.ticker]?.quotes?.at(-1);
    const rate = fxAt(fx, h.currency, today);
    // Fundusz ze świeżym kursem z giełdy (GPW) wyceniamy według niego, więc przepisywanie wartości nic by nie dało.
    if (!(value > 0) || !rate || (quote && dayDiff(quote[0], today) <= 7)) continue;
    const units = rows.find((r) => r.key === 'units' && r.ticker === h.ticker)?.xtb ?? h.quantity;
    rows.push({ key: 'value', ticker: h.ticker, app: grosze(h.value ?? 0), xtb: value, diff: grosze(value - (h.value ?? 0)) });
    if (units > 0) list.push({ id: todays('wycena', h.ticker)?.id ?? `xtb-wycena-${h.ticker}`, account, createdAt: 0, type: 'wycena', date: today, ticker: h.ticker, currency: h.currency, price: Math.round((value / units / rate) * 1e6) / 1e6 });
  }
  const after = accountState(merged(list), prices, { account, today });
  return { held, rows, txs: list, before, after, rest: grosze(after.adjusted) };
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
    gain: last.value - baseValue - flows,
    startValue: baseValue,
    endValue: last.value,
    flows,
    maxDrawdown,
  };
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
  for (const t of sortTx(activeTx(txs))) {
    if (t.account !== account || (t.type !== 'kupno' && t.type !== 'sprzedaz')) continue;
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
  for (const t of activeTx(txs)) if (t.ticker) currency[t.ticker] = t.currency;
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

// Bieżące pozycje z wyceną: instrument × rachunek.
export function holdings(txs, prices, today) {
  const fx = prices?.fx ?? {};
  const price = makePricer(prices, txs);
  const map = new Map();
  for (const t of sortTx(activeTx(txs))) {
    if (t.type !== 'kupno' && t.type !== 'sprzedaz') continue;
    const key = `${t.ticker}|${t.account}`;
    const h = map.get(key) ?? { ticker: t.ticker, account: t.account, currency: t.currency, quantity: 0, cost: 0 };
    if (t.type === 'kupno') {
      h.quantity += t.quantity;
      h.cost += tradeTotal(t, fx) ?? 0;
    } else if (h.quantity > EPS) {
      h.cost -= h.cost * Math.min(1, t.quantity / h.quantity); // średni koszt jednostki
      h.quantity -= t.quantity;
    }
    map.set(key, h);
  }
  const out = [];
  for (const h of map.values()) {
    if (h.quantity <= EPS) continue;
    const p = price(h.ticker, today);
    const rate = fxAt(fx, h.currency, today);
    const value = p !== null && rate !== null ? h.quantity * p * rate : null;
    out.push({ ...h, price: p, value, gain: value === null ? null : value - h.cost, gainPct: value === null || !h.cost ? null : value / h.cost - 1 });
  }
  const total = out.reduce((a, h) => a + (h.value ?? 0), 0);
  for (const h of out) h.weight = total ? (h.value ?? 0) / total : 0;
  return out.sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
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
