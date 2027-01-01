// Kalendarz giełd i poziom indeksu na zamknięcie giełdy w Europie. Z tego samego liczą się ceny funduszy strategii
// (europa.js, w codziennej aktualizacji) i wycena pozostałych ETF-ów w przeglądarce (instruments.js).
import { clockIn, isoAddDays, lastOnOrBefore } from './core.js';
import { easterSunday } from './assets.js';

export const symbolMarket = (symbol) => symbol.slice(symbol.lastIndexOf('.') + 1);

const exDow = (iso) => new Date(`${iso}T00:00:00Z`).getUTCDay();
const exWeekend = (iso) => exDow(iso) % 6 === 0;
const exWorkdayBefore = (iso) => (exWeekend(iso) ? exWorkdayBefore(isoAddDays(iso, -1)) : iso);
const exWorkdayAfter = (iso) => (exWeekend(iso) ? exWorkdayAfter(isoAddDays(iso, 1)) : iso);
const exMonday = (year, month, n) => {
  const first = `${year}-${month}-01`;
  return isoAddDays(first, ((8 - exDow(first)) % 7) + 7 * (n - 1));
};
// Maj i sierpień mają 31 dni.
const exLastMonday = (year, month) => isoAddDays(`${year}-${month}-31`, -((exDow(`${year}-${month}-31`) + 6) % 7));

const exCalendars = {};
function exCalendar(market, year) {
  const key = `${market}|${year}`;
  if (exCalendars[key]) return exCalendars[key];
  const day = (md) => `${year}-${md}`;
  const easter = easterSunday(year);
  const closed = [isoAddDays(easter, -2)];
  let short = [];
  if (market === 'US') {
    // Święto w sobotę: wolny piątek, w niedzielę: poniedziałek (Nowy Rok w sobotę nie jest przenoszony).
    const observed = (iso) => (exDow(iso) === 6 ? isoAddDays(iso, -1) : exWorkdayAfter(iso));
    const thursday = day('11-01');
    closed.push(exDow(day('01-01')) === 6 ? day('01-01') : exWorkdayAfter(day('01-01')), exMonday(year, '01', 3), exMonday(year, '02', 3), exLastMonday(year, '05'));
    closed.push(...['06-19', '07-04', '12-25'].map((md) => observed(day(md))), exMonday(year, '09', 1), isoAddDays(thursday, ((11 - exDow(thursday)) % 7) + 21));
  } else if (market === 'UK') {
    const christmas = exWorkdayAfter(day('12-25'));
    closed.push(isoAddDays(easter, 1), exWorkdayAfter(day('01-01')), exMonday(year, '05', 1), exLastMonday(year, '05'), exLastMonday(year, '08'), christmas, exWorkdayAfter(isoAddDays(christmas, 1)));
    short = [exWorkdayBefore(day('12-24')), exWorkdayBefore(day('12-31'))];
  } else if (market === 'DE') {
    closed.push(isoAddDays(easter, 1), ...['01-01', '05-01', '12-24', '12-25', '12-26', '12-31'].map(day));
    short = [exWorkdayBefore(day('12-30'))];
  } else {
    closed.push(isoAddDays(easter, 1), ...['01-01', '05-01', '12-25', '12-26'].map(day));
    short = [day('12-24'), day('12-31')];
  }
  exCalendars[key] = { closed: new Set(closed), short: new Set(short) };
  return exCalendars[key];
}

/**
 * Sesja na giełdzie danego dnia: 'pelna', 'skrocona' (koniec ok. 13:30–14:05 czasu polskiego, przed otwarciem w USA)
 * albo null. market – końcówka symbolu z XTB: DE (Xetra), UK (Londyn), US, a każda inna to kalendarz Euronextu
 * (Amsterdam, Paryż).
 */
export function sessionType(market, iso) {
  if (exWeekend(iso)) return null;
  const { closed, short } = exCalendar(market, Number(iso.slice(0, 4)));
  return closed.has(iso) ? null : short.has(iso) ? 'skrocona' : 'pelna';
}

// Sesje w Europie (czas polski): koniec z fixingiem na zamknięciu i w dniu sesji skróconej.
export const EU_OPEN = '09:00';
export const EU_CLOSE = '17:35';
export const EU_SHORT_CLOSE = '14:05';
const EX_HOURS = { US: ['09:30', '16:00', 'America/New_York'], PL: ['09:00', '17:05', 'Europe/Warsaw'] };

/** Giełda w chwili now (ms): { day – sesja, która trwa albo była ostatnia, open – czy trwa, short – czy skrócona }. */
export function exchangeNow(market, now) {
  const [from, to, zone] = EX_HOURS[market] ?? [EU_OPEN, EU_CLOSE, 'Europe/Warsaw'];
  const { date, time } = clockIn(now, zone);
  let day = sessionType(market, date) && time >= from ? date : isoAddDays(date, -1);
  while (!sessionType(market, day)) day = isoAddDays(day, -1);
  const short = sessionType(market, day) === 'skrocona';
  return { day, open: day === date && time < (short ? EU_SHORT_CLOSE : to), short };
}

/** Czy poziom indeksu z dnia day (closeLevels) obejmuje kurs z USA z tego dnia: pełna sesja i tu, i tam. */
export const fullSession = (market, day) => sessionType(market, day) === 'pelna' && sessionType('US', day) !== null;

/** Czy poziom z dnia day zostaje w starszej historii, w której z każdego miesiąca jest tylko ostatnia sesja w USA. */
export function monthEndLevel(market, day) {
  if (!fullSession(market, day)) return false;
  for (let d = isoAddDays(day, 1); d.slice(0, 7) === day.slice(0, 7); d = isoAddDays(d, 1)) if (sessionType('US', d)) return false;
  return true;
}

/** Kurs waluty do dolara wyliczony z tabel NBP (dla złotego: ile dolarów kosztuje 1 zł) albo null. */
export function nbpCross(fx, currency, day) {
  const own = currency === 'PLN' ? 1 : lastOnOrBefore(fx?.[currency], day)?.[1];
  const usd = lastOnOrBefore(fx?.USD, day)?.[1];
  return own && usd ? own / usd : null;
}

/**
 * Poziom indeksu w walucie funduszu dzień po dniu, na zamknięcie giełdy market: [[dzień, poziom], …].
 * ref – notowania dzienne ETF-u z USA na ten indeks, r – [[dzień, jego kurs o 17:35 czasu polskiego ÷ kurs zamknięcia], …],
 * x – [[dzień, kurs waluty do dolara z 17:30 ÷ kurs z tabel NBP], …]. Bez nich: zamknięcie w USA i kurs NBP. W dniu bez
 * sesji w USA i przy skróconej sesji w Europie liczy się poprzednie zamknięcie w USA. Dzień, którego kursu z USA nie ma
 * w danych, nie ma też poziomu.
 * today – odczyt z trwającego dnia (europa.js: libraryToday): { date, ch: [dzień zamknięcia, zmiana od niego] – tylko gdy
 * jest coś nowszego niż notowania dzienne, cross – kurs waluty do dolara, short – ten sam kurs z końca skróconej sesji }.
 */
export function closeLevels({ market, currency, ref, r = [], x = [], fx, from = null, today = null }) {
  if (!ref?.length) return [];
  const ratios = new Map(r);
  const crosses = new Map(x);
  const byDay = new Map(ref);
  const last = ref[ref.length - 1][0];
  const out = [];
  for (let d = from ?? ref[0][0]; d <= last || d <= today?.date; d = isoAddDays(d, 1)) {
    const type = sessionType(market, d);
    if (!type) continue;
    const now = today?.date === d ? today : null;
    const short = type === 'skrocona';
    let usd = null;
    if (now?.ch && !short && !ratios.has(d)) usd = byDay.has(now.ch[0]) ? byDay.get(now.ch[0]) * (1 + now.ch[1]) : null;
    else {
      const us = lastOnOrBefore(ref, d, short);
      // Rano, przed otwarciem giełdy w USA, i przy skróconej sesji liczy się jej poprzednie zamknięcie.
      if (us && !exMissed(us[0], now || short ? d : isoAddDays(d, 1))) usd = us[1] * (us[0] === d ? ratios.get(d) ?? 1 : 1);
    }
    const nbp = nbpCross(fx, currency, d);
    const read = now && !crosses.has(d) ? (short ? now.short : null) ?? now.cross : null;
    const cross = currency === 'USD' ? 1 : read ?? (nbp && nbp * (crosses.get(d) ?? 1));
    if (usd && cross) out.push([d, usd / cross]);
  }
  return out;
}

// Czy między ostatnim znanym kursem z USA a dniem day (bez niego) była tam jakaś sesja.
function exMissed(last, day) {
  for (let d = isoAddDays(last, 1); d < day; d = isoAddDays(d, 1)) if (sessionType('US', d)) return true;
  return false;
}
