// Wylicza oficjalny sygnał miesięczny, podgląd w trakcie miesiąca i historię sygnałów.
import { monthEnds, monthlyMomentum, rollingMomentum, valueOnOrBefore } from './lib/series.js';
import { monthOf, addMonths, addDays, windowDay, lastSessionOfMonth, lastClosedMonth, daysBetween, toISO } from './lib/dates.js';
import { decide, decisionAssets } from './strategy.js';

export class DataError extends Error {}

// Kurs z końca miesiąca starszy o więcej dni niż ostatnia sesja to już błąd danych, a nie chwilowe opóźnienie.
const MONTH_END_TOLERANCE_DAYS = 4;

function returnsAt(ends, keys, month, rules) {
  const out = {};
  for (const key of keys) {
    const m = ends[key] && monthlyMomentum(ends[key], month, rules.lookbackMonths, rules.skipMonths);
    if (m) out[key] = m.ret;
  }
  return out;
}

const hasAll = (returns, keys) => keys.every((k) => Number.isFinite(returns[k]));

// Na tyle dni po ostatnim zamknięciu strona może doliczać bieżącą sesję w USA (święta i weekend mieszczą się z zapasem).
const LIVE_DAYS = 10;

/**
 * Z każdą nową sesją okno 12 miesięcy przesuwa się o dzień także na początku. Dla kolejnych dni po `asOf`: poziom
 * z początku okna względem tego, od którego policzono podgląd – { dzień: { rynek: poziom } }. Dzięki temu strona w ciągu
 * dnia liczy to samo, co po sesji policzy pełna aktualizacja. Gdy strategia pomija ostatnie miesiące (skipMonths),
 * dzisiejsze kursy nie mają wpływu na wynik: null.
 */
function windowStart(series, keys, asOf, rules) {
  if (rules.skipMonths) return null;
  const out = {};
  for (let i = 1; i <= LIVE_DAYS; i++) {
    const day = addDays(asOf, i);
    out[day] = {};
    for (const key of keys) {
      const [now, next] = [asOf, day].map((iso) => valueOnOrBefore(series[key], windowDay(iso, rules.lookbackMonths)));
      out[day][key] = Number((next.value / now.value).toPrecision(8));
    }
  }
  return out;
}

/**
 * Kursy z końca miesiąca dla rynków decyzyjnych. missing – rynki bez kursu z ostatniej sesji: ten kurs mógł jeszcze nie
 * przyjść. Gdy są już kursy z nowszego miesiąca, nie ma na co czekać (np. giełda w USA była tego dnia zamknięta).
 */
function monthClose(series, ends, required, month) {
  const lastSession = lastSessionOfMonth(month);
  const dates = new Set();
  const missing = [];
  for (const key of required) {
    const p = ends[key].get(month);
    if (!p) throw new DataError(`Brak notowań ${key} za ${month} – sygnał miesięczny nie może zostać wyliczony`);
    if (daysBetween(p.date, lastSession) > MONTH_END_TOLERANCE_DAYS) {
      throw new DataError(`Niekompletne dane ${key}: ostatnie notowanie w ${month} to ${p.date}, oczekiwano ${lastSession}`);
    }
    if (p.date < lastSession && monthOf(series[key].at(-1).date) === month) missing.push(key);
    dates.add(p.date);
  }
  return { lastSession, dates, missing };
}

export function computeSignals({ series, rules, tracked = [], now = new Date(), historyMonths = 36, maxStaleDays = 5 }) {
  const warnings = [];
  const today = toISO(now);
  const required = decisionAssets(rules);
  const shown = [...new Set([...required, ...tracked])].filter((k) => series[k]?.length);

  for (const key of required) {
    if (!series[key]?.length) throw new DataError(`Brak danych dla rynku ${key}`);
  }

  const ends = Object.fromEntries(shown.map((k) => [k, monthEnds(series[k])]));

  // Oficjalny sygnał wymaga kursów z ostatniej sesji miesiąca na każdym rynku decyzyjnym. Bez nich nowy sygnał czeka,
  // a do tego czasu obowiązuje poprzedni: jeden brakujący kurs potrafi wskazać inny rynek.
  const closed = lastClosedMonth(today);
  const close = monthClose(series, ends, required, closed);
  const pending = close.missing.length ? { month: closed, forMonth: addMonths(closed, 1), lastSession: close.lastSession, missing: close.missing } : null;
  const officialMonth = pending ? addMonths(closed, -1) : closed;
  const endDates = pending ? monthClose(series, ends, required, officialMonth).dates : close.dates;
  if (endDates.size > 1) warnings.push(`Rynki mają różne daty końca miesiąca (${[...endDates].join(', ')}) – sprawdź dane.`);

  // Historia liczona od najstarszego możliwego miesiąca, by bufor (jeśli włączony) miał poprawny łańcuch pozycji.
  const firstMonths = required.map((k) => [...ends[k].keys()][0]).sort();
  let month = addMonths(firstMonths[firstMonths.length - 1], rules.lookbackMonths + rules.skipMonths);
  const history = [];
  let previous = null;
  for (; month <= officialMonth; month = addMonths(month, 1)) {
    const r = returnsAt(ends, shown, month, rules);
    if (!hasAll(r, required)) continue;
    const d = decide(r, rules, previous);
    history.push({ month, forMonth: addMonths(month, 1), asset: d.asset, previous, changed: previous !== null && previous !== d.asset, returns: r, decision: d });
    previous = d.asset;
  }
  const last = history[history.length - 1];
  if (!last || last.month !== officialMonth) {
    throw new DataError(`Za krótka historia danych, by policzyć ${rules.lookbackMonths}-miesięczne momentum za ${officialMonth}`);
  }

  const official = {
    month: officialMonth,
    forMonth: last.forMonth,
    asOf: [...endDates].sort().pop(),
    returns: last.returns,
    decision: last.decision,
    previous: last.previous,
    changed: last.changed,
  };

  // Podgląd: ten sam algorytm na najnowszych notowaniach (kroczące 12 miesięcy do dziś).
  const lastCommon = required.map((k) => series[k][series[k].length - 1].date).sort()[0];
  let preview = null;
  if (monthOf(lastCommon) > officialMonth) {
    const r = {};
    for (const key of shown) {
      const m = rollingMomentum(series[key], lastCommon, rules.lookbackMonths, rules.skipMonths);
      if (m) r[key] = m.ret;
    }
    if (hasAll(r, required)) {
      const d = decide(r, rules, official.decision.asset);
      preview = { asOf: lastCommon, returns: r, decision: d, differsFromOfficial: d.asset !== official.decision.asset, windowStart: windowStart(series, Object.keys(r), lastCommon, rules) };
    }
  }

  const age = daysBetween(lastCommon, today);
  if (age > maxStaleDays) warnings.push(`Najnowsze notowania pochodzą z ${lastCommon} (${age} dni temu) – dane mogą być nieaktualne.`);

  const recent = history.slice(-historyMonths);
  const switches = recent.filter((h) => h.changed).length;

  return {
    generatedAt: now.toISOString(),
    rules,
    official,
    preview,
    pending, // nowy sygnał czeka na kursy z ostatniej sesji miesiąca; official to wtedy sygnał poprzedni
    history: recent.map(({ decision, ...h }) => ({ ...h, excess: decision.excess, nearTie: decision.nearTie })),
    switchesInHistory: switches,
    nextDecisionDate: lastSessionOfMonth(official.forMonth),
    lastDataDate: lastCommon,
    warnings,
  };
}
