// Rdzeń dziennika finansowego: konta, kategorie, transakcje, import (Apple Pay ze Skrótów, wyciągi CSV) i raporty.
// Działa wyłącznie lokalnie – bez DOM, bez sieci. Plik jest wklejany do strony finanse.html i testowany w Node.
// Wycena obligacji skarbowych (wzory z list emisyjnych) jest w assets.js – na stronie to ten sam skrypt.
import { BOND_PREFIX, BOND_TAX, BOND_TYPES, bondEvents, bondLotPrice, bondMaturity, bondRedeem, bondState, isBondLot, isCryptoLot, isGoldLot } from './assets.js';
import { MISTAKE, priceBook } from './core.js';
import { fullSession, symbolMarket } from './exchanges.js';

// Korekta salda: zmiana salda konta (saldo początkowe, wycena konta inwestycyjnego, wyrównanie do banku).
// Kwota korekty ma znak (+/−) i nie liczy się do wydatków ani przychodów.
export const FIN_TYPES = { wydatek: 'Wydatek', przychod: 'Przychód', przelew: 'Przelew', korekta: 'Korekta salda' };
export const ACCOUNT_TYPES = { bank: 'Konto bankowe', karta: 'Karta kredytowa', gotowka: 'Gotówka', oszczednosci: 'Oszczędności', inwestycje: 'Konto inwestycyjne', kredyt: 'Kredyt / pożyczka', pozyczka: 'Pożyczone komuś', inne: 'Inne' };
export const CURRENCIES = ['PLN', 'EUR', 'USD', 'GBP', 'CHF'];
export const isFlow = (t) => t.type === 'wydatek' || t.type === 'przychod';
export const SKIP_CATEGORY = 'pomiń';
const PALETTE = ['#2563eb', '#16a34a', '#dc2626', '#d97706', '#7c3aed', '#0891b2', '#db2777', '#65a30d', '#ea580c', '#4f46e5', '#0d9488', '#9333ea', '#ca8a04', '#475569', '#be123c', '#059669'];

export const DEFAULT_CATEGORIES = [
  ['zakupy', '🛒', 'Zakupy spożywcze', 'wydatek'],
  ['jedzenie', '🍽️', 'Restauracje i kawiarnie', 'wydatek'],
  ['mieszkanie', '🏠', 'Mieszkanie', 'wydatek'],
  ['rachunki', '💡', 'Rachunki i media', 'wydatek'],
  ['transport', '🚗', 'Transport i paliwo', 'wydatek'],
  ['zdrowie', '💊', 'Zdrowie i uroda', 'wydatek'],
  ['ubrania', '👕', 'Ubrania i obuwie', 'wydatek'],
  ['rozrywka', '🎬', 'Rozrywka i hobby', 'wydatek'],
  ['subskrypcje', '📱', 'Subskrypcje i telefon', 'wydatek'],
  ['podroze', '✈️', 'Podróże', 'wydatek'],
  ['prezenty', '🎁', 'Prezenty', 'wydatek'],
  ['edukacja', '📚', 'Edukacja', 'wydatek'],
  ['dom', '🛋️', 'Dom i wyposażenie', 'wydatek'],
  ['inne', '🧾', 'Inne wydatki', 'wydatek'],
  ['wynagrodzenie', '💼', 'Wynagrodzenie', 'przychod'],
  ['inne_przychody', '💰', 'Inne przychody', 'przychod'],
].map(([id, emoji, name, kind], i) => ({ id, emoji, name, kind, color: PALETTE[i % PALETTE.length], budget: null }));

export const emptyFinance = () => ({ version: 1, accounts: [], categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })), txs: [], rules: [], recurring: [], goals: [], updatedAt: 0 });
export const ACCOUNT_ICONS = { bank: '🏦', karta: '💳', gotowka: '💵', oszczednosci: '🐷', inwestycje: '📈', kredyt: '🏠', pozyczka: '🤝', inne: '👛' };
export const isCard = (a) => a?.type === 'karta';
// Pieniądze pożyczone komuś: saldo dodatnie to kwota, którą ta osoba jest winna (należność, część majątku).
export const isLent = (a) => a?.type === 'pozyczka';
export const nextColor = (n) => PALETTE[n % PALETTE.length];
export const liveTx = (fin) => fin.txs.filter((t) => !t.deleted);
const pad = (n) => String(n).padStart(2, '0');
/** Data według zegara urządzenia (nie UTC – tuż po północy czasu polskiego to już nowy dzień); domyślnie dzisiejsza. */
export const localToday = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
// Porównania bez wielkości liter, emoji i polskich znaków (banki często je usuwają: „ŻABKA” → „ZABKA”).
const norm = (s) =>
  String(s ?? '')
    .toLowerCase()
    .replace(/\p{Extended_Pictographic}|️/gu, '')
    .replace(/ł/g, 'l')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/\s+/g, ' ')
    .trim();

// Kwoty w formatach polskich i angielskich: „45,20 zł”, „-1 234,56”, „1.234,56”, „PLN 45.20”, „45,20-”.
export function parseAmount(raw) {
  if (typeof raw === 'number') return raw;
  let s = String(raw ?? '').replace(/ | /g, ' ').trim();
  if (!s) return NaN;
  const negative = /^[-−–]/.test(s) || /[-−–]$/.test(s) || /^\(.*\)$/.test(s);
  s = s.replace(/[^\d,.]/g, '');
  if (!/\d/.test(s)) return NaN;
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  if (lastComma > -1 && lastDot > -1) {
    const dec = lastComma > lastDot ? ',' : '.';
    s = s.split(dec === ',' ? '.' : ',').join('').replace(dec, '.');
  } else if (lastComma > -1) {
    // Jeden przecinek to zawsze część dziesiętna (także „43,606” – cena z trzema miejscami po przecinku);
    // kilka przecinków („1,234,567”) to separatory tysięcy.
    const parts = s.split(',');
    s = parts.length === 2 ? parts.join('.') : parts.join('');
  } else if (lastDot > -1) {
    const parts = s.split('.');
    if (parts.length > 2) s = parts.join('');
  }
  const v = Number(s);
  return Number.isFinite(v) ? (negative ? -v : v) : NaN;
}

const MONTH_PREFIX = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];
const MONTH_PREFIX_EN = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
function monthFromWord(word) {
  const w = word.toLowerCase();
  let i = MONTH_PREFIX.findIndex((p) => w.startsWith(p));
  if (i < 0 && w.startsWith('maj')) i = 4;
  if (i < 0) i = MONTH_PREFIX_EN.findIndex((p) => w.startsWith(p));
  return i < 0 ? null : i + 1;
}
function timeFrom(s) {
  const m = s.match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?/i);
  if (!m) return null;
  let h = Number(m[1]);
  if (m[3]?.toUpperCase() === 'PM' && h < 12) h += 12;
  if (m[3]?.toUpperCase() === 'AM' && h === 12) h = 0;
  return `${pad(h)}:${m[2]}`;
}

// Daty: ISO 8601, „02.11.2026”, „2 lis 2026 o 14:33”, „Nov 2, 2026 at 2:33 PM”.
export function parseDate(raw) {
  const s = String(raw ?? '').trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return { date: `${m[1]}-${m[2]}-${m[3]}`, time: timeFrom(s.slice(10)) };
  m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})/);
  if (m) return { date: `${m[3]}-${pad(m[2])}-${pad(m[1])}`, time: timeFrom(s.slice(m[0].length)) };
  m = s.match(/^(\d{1,2})\s+([\p{L}]+)\.?\s+(\d{4})/u);
  if (m && monthFromWord(m[2])) return { date: `${m[3]}-${pad(monthFromWord(m[2]))}-${pad(m[1])}`, time: timeFrom(s.slice(m[0].length)) };
  m = s.match(/^([\p{L}]+)\.?\s+(\d{1,2}),?\s+(\d{4})/u);
  if (m && monthFromWord(m[1])) return { date: `${m[3]}-${pad(monthFromWord(m[1]))}-${pad(m[2])}`, time: timeFrom(s.slice(m[0].length)) };
  return null;
}

export function findCategory(categories, name) {
  const n = norm(name);
  if (!n) return null;
  return categories.find((c) => !c.archived && (norm(c.name) === n || c.id === n)) ?? null;
}

export function applyRules(text, rules) {
  const s = norm(text);
  for (const r of rules ?? []) if (r.pattern && s.includes(norm(r.pattern))) return r.categoryId;
  return null;
}

// Konto przypisane do karty z Apple Pay (pole „Karty Apple Pay” w ustawieniach konta).
export function accountForCard(accounts, card) {
  const c = norm(card);
  if (!c) return null;
  return accounts.find((a) => !a.archived && (a.cards ?? []).some((x) => norm(x) && (c.includes(norm(x)) || norm(x).includes(c))))?.id ?? null;
}

/** Konto o podanej nazwie; wystarczy jej część, jeśli pasuje tylko do jednego konta („kredytowa” → „Karta kredytowa”). */
function accountForName(accounts, name) {
  const n = norm(name);
  if (!n) return null;
  const list = accounts.filter((a) => !a.archived).map((a) => ({ id: a.id, name: norm(fileField(a.name)) }));
  const similar = list.filter((a) => a.name.includes(n));
  return (list.find((a) => a.name === n) ?? (similar.length === 1 ? similar[0] : null))?.id ?? null;
}

// Wydatek wpisany w widżecie aplikacji Skróty na ekranie początkowym: data;kwota;widżet;kategoria;konto[;opis].
// Trafia do tego samego pliku co płatności Apple Pay. W miejscu sprzedawcy ma słowo „widżet”, a w miejscu karty – konto.
const WIDGET_MARK = 'widzet'; // „widżet” po norm()
const fileField = (s) => String(s ?? '').replace(/[;\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
/** Wzór wiersza do wklejenia w Skrótach; słowa DATA, KWOTA i KATEGORIA zastępuje się tam zmiennymi. */
export const widgetLine = (accountName) => `DATA;KWOTA;widżet;KATEGORIA;${fileField(accountName)}`;

function widgetTx([rawDate, , , categoryName = '', account = '', ...rest], { when, amount, fin, seen }) {
  if (norm(categoryName) === norm(SKIP_CATEGORY)) return null;
  const text = rest.join(' ').trim();
  const category = findCategory(fin.categories.filter((c) => c.kind === 'wydatek'), categoryName);
  const accountId = accountForName(fin.accounts, account) ?? accountForCard(fin.accounts, account);
  // Data ze Skrótów bywa bez sekund, a dwa takie same wydatki w jednej minucie (np. bilety) to nie powtórka: numerujemy je.
  const key = ['wi', rawDate, amount.toFixed(2), norm(categoryName), norm(account)].join('|');
  const nth = (seen.get(key) ?? 0) + 1;
  seen.set(key, nth);
  return {
    type: 'wydatek',
    amount,
    date: when.date,
    time: when.time,
    merchant: text || undefined,
    note: categoryName && !category ? `Kategoria z widżetu: ${categoryName}` : undefined,
    categoryId: category?.id ?? applyRules(text, fin.rules),
    accountId,
    card: accountId ? undefined : account || undefined,
    source: 'widzet',
    importKey: nth > 1 ? `${key}|${nth}` : key,
  };
}

// Plik zapisywany przez Skrót iOS: jeden wiersz na płatność, pola: data;kwota;sprzedawca;kategoria;karta.
// Automatyzacja Apple Pay zapisuje płatność dwuetapowo: najpierw od razu wiersz bez kategorii (płatność nie przepadnie,
// nawet gdy okno z listą się nie pokaże albo iOS przerwie skrót), a po wyborze z listy – drugi wiersz z kategorią.
// Wiersze tej samej płatności łączymy: ta sama kwota, sprzedawca i karta, czas do 15 minut różnicy.
const AP_PAIR_MINUTES = 15;
const apMinutes = (t) => Date.parse(`${t.date}T${t.time ?? '12:00'}:00Z`) / 60000;
export const isSameApplePay = (a, b) =>
  Math.abs(a.amount - b.amount) < 0.005 && norm(a.merchant) === norm(b.merchant) && norm(a.card ?? '') === norm(b.card ?? '') && Math.abs(apMinutes(a) - apMinutes(b)) <= AP_PAIR_MINUTES;

export function parseShortcutLog(text, fin) {
  const rows = [];
  const typed = []; // wydatki wpisane w widżecie
  const seen = new Map();
  const errors = [];
  let lines = 0;
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;
    lines++;
    const sep = line.includes(';') ? ';' : line.includes('|') ? '|' : '\t';
    const f = line.split(sep).map((x) => x.trim());
    if (f.length < 3) return errors.push(`Wiersz ${i + 1}: za mało pól („${line.slice(0, 60)}”).`);
    const when = parseDate(f[0]);
    const amount = parseAmount(f[1]);
    if (norm(f[2]) === WIDGET_MARK) {
      if (!when) return errors.push(`Wiersz ${i + 1}: nie rozpoznano daty („${f[0]}”) – w skrócie w miejscu słowa DATA wstaw zmienną „Bieżąca data”.`);
      if (!Number.isFinite(amount) || amount === 0) return errors.push(`Wiersz ${i + 1}: brak kwoty („${f[1]}”) – w skrócie w miejscu słowa KWOTA wstaw wynik czynności „Prośba o informacje”.`);
      const t = widgetTx(f, { when, amount: Math.abs(amount), fin, seen });
      if (t) typed.push(t);
      return;
    }
    if (!when) return errors.push(`Wiersz ${i + 1}: nie rozpoznano daty („${f[0]}”) – w akcji Tekst ustaw format daty ISO 8601.`);
    if (!Number.isFinite(amount) || amount === 0) return errors.push(`Wiersz ${i + 1}: brak kwoty („${f[1]}”) – bank tej karty nie przekazał kwoty do Portfela albo w akcji Tekst brakuje zmiennej Kwota.`);
    rows.push({ amount: Math.abs(amount), date: when.date, time: when.time, merchant: f[2] || 'Apple Pay', categoryName: f[3] ?? '', card: f.slice(4).join(' ').trim() });
  });
  // Łączenie par z jednego pliku. Wiersz z pustą kategorią to zawsze nowa płatność (pierwszy zapis). Wiersz z wyborem
  // z listy (kategoria, „Później” albo „Pomiń”) uzupełnia najbliższy wcześniejszy, jeszcze niepołączony pierwszy zapis
  // tej samej płatności; bez pary jest samodzielną płatnością (format z poprzedniej wersji instrukcji).
  const entries = [];
  for (const r of rows) {
    if (!norm(r.categoryName)) {
      entries.push(r);
      continue;
    }
    const partner = [...entries].reverse().find((e) => !e.paired && !e.standalone && !norm(e.categoryName) && isSameApplePay(e, r));
    if (partner) {
      partner.categoryName = r.categoryName;
      partner.paired = true;
    } else entries.push({ ...r, standalone: true });
  }
  const txs = [];
  for (const e of entries) {
    // „Pomiń” z listy: płatność nie trafi do dziennika (a wczytana wcześniej bez kategorii zostanie usunięta).
    const skip = norm(e.categoryName) === norm(SKIP_CATEGORY);
    const category = findCategory(fin.categories, e.categoryName);
    const ruleCat = category ? null : applyRules(e.merchant, fin.rules);
    txs.push({
      type: 'wydatek',
      amount: e.amount,
      date: e.date,
      time: e.time,
      merchant: e.merchant,
      categoryId: category?.id ?? ruleCat,
      catAuto: ruleCat ? true : undefined,
      accountId: accountForCard(fin.accounts, e.card),
      card: e.card || undefined,
      source: 'applepay',
      importKey: `ap|${e.date}|${e.time ?? ''}|${e.amount.toFixed(2)}|${norm(e.merchant)}`,
      apSkip: skip || undefined,
      apCategory: category ? true : undefined, // kategoria wybrana na liście w Skrótach
    });
  }
  return { txs: [...txs, ...typed], errors, lines };
}

// Plik CSV z banku: wykrywanie separatora, cudzysłowy, znaki nowej linii w polach.
export function parseCsv(text) {
  const sample = text.split(/\r?\n/).slice(0, 10).join('\n');
  const count = (ch) => sample.split(ch).length;
  const delim = [';', ',', '\t'].sort((a, b) => count(b) - count(a))[0];
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delim) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  row.push(cell.trim());
  if (row.some((c) => c !== '')) rows.push(row);
  return { rows, delimiter: delim };
}

const HEADER_HINTS = {
  date: [/data\s+(operacji|transakcji)/i, /^data$/i, /data\s+ksi[eę]gowania/i, /data/i, /date/i],
  amount: [/^kwota$/i, /kwota\s+(operacji|transakcji)/i, /kwota/i, /amount/i, /warto[sś][cć]/i],
  description: [/opis\s+operacji/i, /tytu[lł]/i, /opis/i, /szczeg[oó][lł]y/i, /description/i, /title/i],
  counterparty: [/kontrahent/i, /odbiorca|nadawca/i, /nazwa\s+(odbiorcy|nadawcy)/i, /merchant|payee/i, /dane\s+kontrahenta/i],
};

// Zgaduje wiersz nagłówka i kolumny daty, kwoty, opisu i kontrahenta (formaty polskich banków się różnią).
export function guessMapping(rows) {
  const pick = (header, hints, taken) => {
    for (const rx of hints) {
      const i = header.findIndex((h, k) => !taken.includes(k) && rx.test(h) && !/saldo|balance/i.test(h));
      if (i >= 0) return i;
    }
    return -1;
  };
  for (let r = 0; r < Math.min(rows.length, 40); r++) {
    const header = rows[r];
    const date = pick(header, HEADER_HINTS.date, []);
    const amount = pick(header, HEADER_HINTS.amount, [date]);
    if (date >= 0 && amount >= 0) {
      const description = pick(header, HEADER_HINTS.description, [date, amount]);
      const counterparty = pick(header, HEADER_HINTS.counterparty, [date, amount, description]);
      return { headerRow: r, date, amount, description, counterparty };
    }
  }
  return { headerRow: -1, date: 0, amount: 1, description: 2, counterparty: -1 };
}

export function csvToTxs(rows, mapping, { accountId, fin }) {
  const txs = [];
  const errors = [];
  for (let r = mapping.headerRow + 1; r < rows.length; r++) {
    const row = rows[r];
    const when = parseDate(row[mapping.date]);
    const amount = parseAmount(row[mapping.amount]);
    if (!when || !Number.isFinite(amount) || amount === 0) {
      if (row.filter(Boolean).length > 2) errors.push(`Wiersz ${r + 1}: pominięty (brak daty lub kwoty).`);
      continue;
    }
    const description = mapping.description >= 0 ? row[mapping.description] ?? '' : '';
    const counterparty = mapping.counterparty >= 0 ? row[mapping.counterparty] ?? '' : '';
    const merchant = (counterparty || description).replace(/\s+/g, ' ').trim().slice(0, 80) || 'Operacja';
    txs.push({
      type: amount < 0 ? 'wydatek' : 'przychod',
      amount: Math.abs(amount),
      date: when.date,
      time: when.time,
      merchant,
      note: description && description !== merchant ? description.replace(/\s+/g, ' ').trim().slice(0, 160) : undefined,
      categoryId: applyRules(`${counterparty} ${description}`, fin.rules),
      accountId,
      source: 'csv',
      importKey: `csv|${accountId ?? ''}|${when.date}|${amount.toFixed(2)}|${norm(`${counterparty} ${description}`).slice(0, 60)}`,
    });
  }
  return { txs, errors };
}

// Ta sama płatność z dwóch źródeł: Apple Pay (od razu) i wyciąg z banku (z opóźnieniem księgowania).
// Kryteria: ta sama kwota, daty różnią się najwyżej o 3 dni, pierwsze słowo sprzedawcy z Apple Pay jest w opisie z banku.
export function isSamePayment(a, b) {
  if (a.type !== b.type || Math.abs(a.amount - b.amount) > 0.005) return false;
  const days = Math.abs(Date.parse(`${a.date}T00:00:00Z`) - Date.parse(`${b.date}T00:00:00Z`)) / 86400000;
  if (days > 3) return false;
  const [ap, bank] = a.source === 'applepay' ? [a, b] : [b, a];
  const token = norm(rulePatternFor(ap.merchant));
  return token.length >= 3 && norm(`${bank.merchant ?? ''} ${bank.note ?? ''}`).includes(token);
}

// Dodaje zaimportowane wpisy, pomijając te, które już są (ten sam klucz importu albo ta sama płatność z innego źródła).
export function mergeImported(fin, txs, { now = Date.now(), newId } = {}) {
  const live = liveTx(fin);
  const keys = new Set(live.filter((t) => t.importKey).map((t) => t.importKey));
  // Plik ze Skrótów tylko się wydłuża i wczytuje się go wiele razy: wpis usunięty w aplikacji nie może z niego wrócić.
  const gone = new Set(fin.txs.filter((t) => t.deleted && t.importKey && (t.source === 'applepay' || t.source === 'widzet')).map((t) => t.importKey));
  const fresh = [];
  let crossSource = 0;
  let updated = 0;
  let removed = 0;
  let duplicates = 0;
  const changed = new Map();
  // Kategoria albo „Pomiń” z listy w Skrótach dla płatności wczytanej wcześniej bez kategorii (albo z kategorią z reguły).
  // Kategorii wybranej ręcznie w aplikacji nie zmieniamy.
  const applyChoice = (prev, t) => {
    const cur = changed.get(prev.id) ?? prev;
    if (cur.deleted || (cur.categoryId && !cur.catAuto)) return false;
    if (t.apSkip) {
      changed.set(prev.id, { ...cur, deleted: true, updatedAt: now });
      removed++;
      return true;
    }
    if (!t.apCategory || !t.categoryId || t.categoryId === cur.categoryId) return false;
    changed.set(prev.id, { ...cur, categoryId: t.categoryId, catAuto: undefined, updatedAt: now });
    updated++;
    return true;
  };
  for (const t of txs) {
    if (keys.has(t.importKey)) {
      const prev = t.source === 'applepay' && (t.apCategory || t.apSkip) ? live.find((o) => o.importKey === t.importKey) : null;
      if (!prev || !applyChoice(prev, t)) duplicates++;
      continue;
    }
    if (t.source === 'applepay' && (t.apCategory || t.apSkip)) {
      const prev = live.find((o) => o.source === 'applepay' && isSameApplePay(o, t));
      if (prev) {
        if (!applyChoice(prev, t)) duplicates++;
        continue;
      }
      if (t.apSkip) continue;
    }
    if (gone.has(t.importKey)) {
      duplicates++;
      continue;
    }
    const other = t.source === 'csv' ? 'applepay' : t.source === 'applepay' ? 'csv' : null;
    const twin = other && live.find((o) => o.source === other && isSamePayment(o, t));
    if (twin) {
      crossSource++;
      if (!twin.accountId && t.accountId) twin.accountId = t.accountId;
      continue;
    }
    keys.add(t.importKey);
    const { apSkip, apCategory, ...clean } = t;
    fresh.push({ ...clean, id: newId ? newId() : `${now}-${fresh.length}`, createdAt: now, updatedAt: now });
  }
  const txsOut = fin.txs.map((x) => changed.get(x.id) ?? x);
  return { fin: { ...fin, txs: [...txsOut, ...fresh], updatedAt: now }, added: fresh.length, skipped: duplicates + crossSource, crossSource, updated, removed };
}

export function validateFinTx(t, fin) {
  const errors = [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t.date ?? '')) errors.push('Podaj datę.');
  if (!FIN_TYPES[t.type]) errors.push('Wybierz typ.');
  if (t.type === 'korekta') {
    if (!Number.isFinite(t.amount) || Math.abs(t.amount) < 0.005) errors.push('Podaj kwotę korekty (ze znakiem minus, gdy saldo maleje).');
    if (!t.accountId) errors.push('Wybierz konto.');
    return errors;
  }
  if (!(t.amount > 0)) errors.push('Podaj kwotę większą od zera.');
  if (fin.accounts.length && !t.accountId) errors.push('Wybierz konto.');
  if (t.type === 'przelew' && (!t.toAccountId || t.toAccountId === t.accountId)) errors.push('Przelew wymaga dwóch różnych kont.');
  return errors;
}

// Saldo każdego konta: saldo początkowe + operacje od daty salda początkowego.
// Dla kont w innej walucie liczy kwotę w walucie konta (accountAmount, a przy przelewie toAmount).
export function balances(fin, upTo = '9999-12-31') {
  const out = Object.fromEntries(fin.accounts.map((a) => [a.id, Number(a.openingBalance) || 0]));
  const start = Object.fromEntries(fin.accounts.map((a) => [a.id, a.openingDate ?? '0000-00-00']));
  for (const t of liveTx(fin)) {
    if (t.date > upTo) continue;
    if (t.accountId in out && t.date >= start[t.accountId]) {
      const v = t.accountAmount ?? t.amount;
      if (t.type === 'przychod' || t.type === 'korekta') out[t.accountId] += v; // korekta ma kwotę ze znakiem
      else out[t.accountId] -= v;
    }
    if (t.type === 'przelew' && t.toAccountId in out && t.date >= start[t.toAccountId]) out[t.toAccountId] += t.toAmount ?? t.amount;
  }
  return out;
}

// Ustawia bieżące saldo konta (pole „Saldo obecne” albo „Zadłużenie”). Od tej chwili każda operacja na koncie,
// także dopisana z datą wsteczną, zmienia saldo – tak jak w aplikacji Money Manager.
export function setBalance(fin, accountId, target) {
  const a = fin.accounts.find((x) => x.id === accountId);
  if (!a) return fin;
  a.openingBalance = 0;
  a.openingDate = '1970-01-01';
  a.openingBalance = Math.round((target - balances(fin)[accountId]) * 100) / 100;
  return fin;
}

export function monthBounds(month) {
  const [y, m] = month.split('-').map(Number);
  return { from: `${month}-01`, to: `${month}-${pad(new Date(Date.UTC(y, m, 0)).getUTCDate())}` };
}
export const shiftMonth = (month, n) => {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
};

// Podsumowanie okresu: przychody, wydatki, bilans, stopa oszczędności, kategorie, dni, miesiące, sprzedawcy.
export function summarize(fin, from, to, { accountId = null } = {}) {
  const txs = liveTx(fin).filter((t) => isFlow(t) && t.date >= from && t.date <= to && (!accountId || t.accountId === accountId));
  const byCat = new Map();
  const byDay = new Map();
  const byMonth = new Map();
  const merchants = new Map();
  let income = 0;
  let expense = 0;
  for (const t of txs) {
    const month = t.date.slice(0, 7);
    const m = byMonth.get(month) ?? { month, income: 0, expense: 0 };
    if (t.type === 'przychod') {
      income += t.amount;
      m.income += t.amount;
    } else {
      expense += t.amount;
      m.expense += t.amount;
      byDay.set(t.date, (byDay.get(t.date) ?? 0) + t.amount);
      const key = norm(t.merchant);
      if (key) {
        const mm = merchants.get(key) ?? { name: t.merchant, amount: 0, count: 0 };
        mm.amount += t.amount;
        mm.count++;
        merchants.set(key, mm);
      }
    }
    byMonth.set(month, m);
    const ck = `${t.type}|${t.categoryId ?? ''}`;
    byCat.set(ck, (byCat.get(ck) ?? 0) + t.amount);
  }
  const catInfo = (id) => fin.categories.find((c) => c.id === id) ?? { id: null, name: 'Do przypisania', emoji: '❓', color: '#94a3b8' };
  const categories = (kind) =>
    [...byCat]
      .filter(([k]) => k.startsWith(`${kind}|`))
      .map(([k, amount]) => {
        const id = k.split('|')[1] || null;
        const c = catInfo(id);
        return { id, name: c.name, emoji: c.emoji, color: c.color, amount, share: (kind === 'wydatek' ? expense : income) ? amount / (kind === 'wydatek' ? expense : income) : 0, budget: c.budget ?? null };
      })
      .sort((a, b) => b.amount - a.amount);
  return {
    from,
    to,
    count: txs.length,
    income,
    expense,
    net: income - expense,
    savingsRate: income > 0 ? (income - expense) / income : null,
    expenseByCategory: categories('wydatek'),
    incomeByCategory: categories('przychod'),
    byDay: [...byDay].sort(),
    byMonth: [...byMonth.values()].sort((a, b) => (a.month < b.month ? -1 : 1)),
    topMerchants: [...merchants.values()].sort((a, b) => b.amount - a.amount).slice(0, 8), // tylko wydatki z opisem
    biggest: txs.filter((t) => t.type === 'wydatek').sort((a, b) => b.amount - a.amount).slice(0, 5),
    uncategorized: txs.filter((t) => !t.categoryId).length,
  };
}

// Liczba miesięcy od a do b (YYYY-MM), np. monthDiff('2026-09', '2026-11') = 2.
export function monthDiff(a, b) {
  return (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7));
}

/**
 * Od kiedy dziennik ma pełne dane o przychodach i wydatkach. start – dzień pierwszego przychodu albo wydatku;
 * firstFull – pierwszy miesiąc zapisany w całości: miesiąc startu, jeśli dziennik zaczyna się 1. dnia, a w przeciwnym
 * razie następny (w miesiącu startu mogło zabraknąć np. wypłaty sprzed założenia dziennika); partial – pominięty
 * miesiąc startu. Średnie miesięczne liczą się tylko z pełnych miesięcy – bez niego i bez bieżącego, który jeszcze trwa.
 * Raty kredytów i odsetki z obligacji zapisują się same według harmonogramu (także wstecz), więc o starcie decydują
 * przychody i wydatki wpisane albo zaimportowane; zapisy automatyczne – tylko gdy innych nie ma.
 */
export function flowStart(fin) {
  let start = '9999-12-31';
  let auto = '9999-12-31';
  for (const t of liveTx(fin)) {
    if (!isFlow(t) || !t.date) continue;
    if (t.source === 'kredyt' || t.source === 'obligacje') {
      if (t.date < auto) auto = t.date;
    } else if (t.date < start) start = t.date;
  }
  if (start === '9999-12-31') start = auto;
  if (start === '9999-12-31') return { start: null, firstFull: null, partial: null };
  const month = start.slice(0, 7);
  const whole = start.slice(8, 10) === '01';
  return { start, firstFull: whole ? month : shiftMonth(month, 1), partial: whole ? null : month };
}

// Porównanie kategorii z poprzednim miesiącem i średnią z (do) 3 poprzednich pełnych miesięcy (avg3 i avgExpense = null,
// gdy pełnych miesięcy przed tym miesiącem jeszcze nie ma). avgFrom – pierwszy miesiąc średniej, avgMonths – ich liczba.
// Miesiąc, który jeszcze trwa (date to dziś), porównujemy z tymi samymi dniami poprzedniego – do dnia previousTo.
export function compareMonth(fin, month, date = localToday()) {
  const { from, to } = monthBounds(month);
  const before = monthBounds(shiftMonth(month, -1));
  const sameDay = `${before.to.slice(0, 8)}${date.slice(8, 10)}`;
  const previousTo = date >= from && date < to && sameDay < before.to ? sameDay : before.to;
  const cur = summarize(fin, from, to);
  const prev = summarize(fin, before.from, previousTo);
  const { firstFull } = flowStart(fin);
  const avgTo = shiftMonth(month, -1);
  const avgFrom = firstFull && firstFull > shiftMonth(month, -3) ? firstFull : shiftMonth(month, -3);
  const n3 = firstFull && avgFrom <= avgTo ? monthDiff(avgFrom, avgTo) + 1 : 0;
  const last3 = n3 ? summarize(fin, monthBounds(avgFrom).from, monthBounds(avgTo).to) : null;
  // Także kategorie, na które w tym miesiącu nic jeszcze nie poszło – wtedy wiersze sumują się do „Razem”.
  const all = [...cur.expenseByCategory, ...prev.expenseByCategory, ...(last3?.expenseByCategory ?? [])];
  const find = (list, id) => list.find((c) => c.id === id)?.amount ?? 0;
  const rows = [...new Set(all.map((c) => c.id))].map((id) => {
    const c = all.find((x) => x.id === id);
    return { id, name: c.name, emoji: c.emoji, color: c.color, current: find(cur.expenseByCategory, id), previous: find(prev.expenseByCategory, id), avg3: n3 ? find(last3.expenseByCategory, id) / n3 : null };
  });
  rows.sort((a, b) => b.current - a.current || b.previous - a.previous || (b.avg3 ?? 0) - (a.avg3 ?? 0));
  return { current: cur, previous: prev, previousTo, avgMonths: n3, avgFrom: n3 ? avgFrom : null, avgExpense: n3 ? last3.expense / n3 : null, rows };
}

// ---------- Karty kredytowe ----------
// Saldo karty kredytowej jest ujemne (zadłużenie). Wydatek kartą zwiększa zadłużenie, spłata to przelew z konta na kartę.
export function cardStatus(account, balance) {
  const debt = Math.max(0, -balance);
  const limit = Number(account.limit) || 0;
  return { debt, limit, available: limit ? Math.max(0, limit - debt) : null, usedShare: limit ? Math.min(1, debt / limit) : null };
}

// Najbliższy termin spłaty karty (dzień miesiąca z ustawień konta); tylko gdy na karcie jest zadłużenie.
export function cardDue(account, balance, today) {
  if (!isCard(account) || !account.dueDay || -balance < 0.005) return null;
  const at = (y, m) => `${y}-${pad(m)}-${pad(Math.min(account.dueDay, new Date(Date.UTC(y, m, 0)).getUTCDate()))}`;
  const [y, m] = today.split('-').map(Number);
  let due = at(y, m);
  if (due < today) due = m === 12 ? at(y + 1, 1) : at(y, m + 1);
  return { due, days: Math.round((Date.parse(`${due}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000) };
}

export function repaymentTx({ fromId, cardId, amount, date, newId, now = Date.now() }) {
  return { id: newId(), type: 'przelew', amount, date, accountId: fromId, toAccountId: cardId, merchant: 'Spłata karty', repayment: true, source: 'reczne', createdAt: now, updatedAt: now };
}

// ---------- Kursy walut i ceny aktywów ----------
// market = { asOf, fx: { EUR: [[data, kurs średni NBP], …] }, assets: { 'CSPX.UK': { name, currency, series, quotes } } }.
// Kursy i ceny to pliki aplikacji odświeżane przez GitHub Actions (data/ceny.js i data/teraz.js) – strona nic nie wysyła.
export const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

// Ostatnia para [data, wartość] z datą <= iso; dla daty sprzed początku danych – pierwsza para.
function pairAt(pairs, iso) {
  if (!pairs?.length) return null;
  let lo = 0;
  let hi = pairs.length - 1;
  let found = null;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (pairs[mid][0] <= iso) {
      found = pairs[mid];
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found ?? pairs[0];
}

export function rateOn(market, currency, date) {
  if (!currency || currency === 'PLN') return 1;
  return pairAt(market?.fx?.[currency], date)?.[1] ?? null;
}

export const round2 = (x) => Math.round(x * 100) / 100;
export const accountCurrency = (fin, accountId) => fin.accounts.find((a) => a.id === accountId)?.currency || 'PLN';

// Przeliczenie kwoty między walutami po kursach średnich NBP z danego dnia (null, gdy brak kursu).
export function convert(market, amount, from, to, date) {
  const a = rateOn(market, from, date);
  const b = rateOn(market, to, date);
  return a === null || b === null ? null : round2((amount * a) / b);
}

// Pozycje na koncie inwestycyjnym („partie”): { asset: ticker albo 'manual', qty, price (za sztukę, w walucie aktywa), date }.
// Cena aktywa z rynku: notowanie, jeśli świeże, albo cena zakupu przesunięta o zmianę indeksu od dnia zakupu
// (tak samo jak w portfelu GEM). Aktywo z wyceną ręczną ma historię wycen w polu marks.
// Instrument z katalogu XTB ma walutę zapisaną przy pozycji – wycena działa także bez notowań.
export const lotCurrency = (market, lot) => (lot.asset && lot.asset !== 'manual' ? market?.assets?.[lot.asset]?.currency ?? lot.currency : lot.currency) || 'PLN';

// Kurs z giełdy i cena z nowszego zakupu są wspólne dla wszystkich pozycji instrumentu (exchangePriceAt).
// lot.mark = [data, kurs]: znana cena rynkowa (np. „kurs teraz” przepisany z XTB albo cena kupna w planie). Pozycja
// wpisana ze średnią ceną zakupu dostaje w ten sposób od razu prawdziwą wycenę i zysk, a dalej śledzi zmiany indeksu.
export function lotPrice(market, lot, date) {
  if (!lot.asset || lot.asset === 'manual') return pairAt(lot.marks?.length ? lot.marks : [[lot.date, lot.price]], date)[1];
  // Obligacja skarbowa: nominał z odsetkami narosłymi do dnia (inflacja GUS i stopa NBP z market.bonds).
  if (isBondLot(lot)) return bondLotPrice(market?.bonds, lot, date);
  const a = market?.assets?.[lot.asset];
  const mark = Array.isArray(lot.mark) && lot.mark[0] <= date && lot.mark[1] > 0 ? lot.mark : null;
  if (!a) return newestMark(brokerMarks(market, lot.asset), mark ?? [lot.date, lot.price], date)[1];
  const known = exchangePriceAt(market, lot, date, a.est ? Infinity : 7);
  if (known) return known;
  const q = a.quotes?.length ? pairAt(a.quotes, date) : null;
  const quote = q && q[0] <= date ? q : null;
  // Najnowsza znana cena – notowanie, kurs z XTB albo cena zakupu – przesunięta o zmianę indeksu.
  let base = [lot.date, lot.price];
  if (mark && mark[0] >= base[0]) base = mark;
  if (quote && quote[0] > base[0]) base = quote;
  // Bez indeksu cena stoi w miejscu do następnej, więc najnowsza liczy się dla wszystkich pozycji instrumentu.
  if (!a.series?.length) return newestMark([...sharedMarks(market, lot.asset), ...brokerMarks(market, lot.asset)], base, date)[1];
  const typed = quote === base ? null : brokerIndexPrice(market, lot.asset, date, base[0]);
  if (typed) return typed;
  const s0 = pairAt(a.series, base[0]);
  const s1 = pairAt(a.series, date);
  return s0 && s1 && s0[1] > 0 ? (base[1] * s1[1]) / s0[1] : base[1];
}

// ---------- Ceny przepisane z XTB ----------
// account.xtb = { at, prices: { symbol: [wpis, …] } } zapisują „Zgraj z XTB” i „Kurs teraz z XTB” (broker.js). Wpis:
// { at – chwila (ms), day – sesja, z której jest cena, price, close: true – to jej kurs zamknięcia, ref: [dzień, cena] –
// ta sama cena cofnięta według indeksu do końca miesiąca, bo ze starszej historii zostają tylko takie dni, rough: true –
// przybliżona, bo indeks był z innej chwili niż kurs w XTB, a jednostki nie miały jeszcze ceny rynkowej }. Wpis bez close
// i ref liczy się do następnego odczytu.
/** Dane rynku z cenami przepisanymi z XTB na wszystkich kontach. gemTxs – wpisy portfela GEM (też mają ceny funduszy). */
export function withBrokerPrices(market, fin, gemTxs = market.gemTxs ?? []) {
  const xtb = {};
  for (const a of fin.accounts) for (const [asset, list] of Object.entries(a.xtb?.prices ?? {})) (xtb[asset] ??= []).push(...list);
  for (const list of Object.values(xtb)) list.sort((a, b) => a.at - b.at);
  // Kursy z giełdy i fundusze strategii: te same zasady co dla „Wyceny” w portfelu GEM. seen – dzień przepisania.
  const typed = Object.entries(xtb).flatMap(([ticker, list]) => list.map((e) => ({ type: 'wycena', ticker, date: e.day, session: e.close ? e.day : undefined, seen: localToday(new Date(e.at)), price: e.price, createdAt: e.at, updatedAt: e.at })));
  return { ...market, xtb, gemTxs, gemPrice: priceBook({ fx: market.fx, instruments: market.assets }, [...gemTxs, ...typed]) };
}

const brokerMarks = (market, asset) => (market?.xtb?.[asset] ?? []).map((e) => [e.day, e.price]);

/**
 * Cena ETF-u wycenianego według indeksu, liczona od ceny z XTB: jedna dla wszystkich jednostek. Dni sprzed pierwszego
 * wpisu liczą się od niego wstecz, ale po dniu since (zakup albo cena, którą ma sama pozycja) – inaczej cała poprawka
 * wyglądałaby jak dzisiejszy zysk. null – nie ma od czego liczyć.
 */
export function brokerBasisPrice(market, asset, date, since = null) {
  const { series } = market?.assets?.[asset] ?? {};
  const lasting = (market?.xtb?.[asset] ?? []).filter((e) => e.close || e.ref);
  const exact = lasting.filter((e) => !e.rough);
  const list = exact.length ? exact : lasting;
  const e = list.findLast((x) => x.day <= date) ?? (since && since < date ? list[0] : null);
  if (!e || !series?.length) return null;
  const from = e.close && (!e.ref || pairAt(series, e.day)[0] === e.day) ? [e.day, e.price] : e.ref;
  return (from[1] * pairAt(series, date)[1]) / pairAt(series, from[0])[1];
}

// To samo razem z ceną „do następnego odczytu”: przepisaną, zanim aplikacja miała dzisiejszy kurs z USA.
function brokerIndexPrice(market, asset, date, since) {
  const a = market.assets[asset];
  const e = market.xtb?.[asset]?.findLast((x) => x.day <= date);
  if (e && !e.close && !e.ref) {
    const last = a.series[a.series.length - 1][0];
    const live = a.live?.date === e.day ? a.live : null;
    const newer = last > e.day || (last === e.day && (live ? live.usa && Date.parse(live.at) > e.at : fullSession(symbolMarket(asset), e.day)));
    if (!newer) return e.price;
  }
  return brokerBasisPrice(market, asset, date, since);
}

/**
 * Ceny jednostek zapisane przy zakupach (mark), osobno dla każdego instrumentu: { symbol: [[data, cena], …] }. Strona
 * trzyma je w market.marks, bo instrument ma jedną cenę: dzisiejszy zakup wycenia też jednostki kupione wcześniej.
 */
export function tradeMarks(fin) {
  const out = {};
  for (const l of fin.accounts.flatMap((a) => a.lots ?? [])) if (Array.isArray(l.mark) && l.mark[0] >= l.date) (out[l.asset] ??= []).push(l.mark);
  return out;
}

// Złoto to wyjątek: w cenie zakupu jest marża sprzedawcy, więc nie wycenia ona pozostałych sztuk.
const sharedMarks = (market, asset) => (market?.assets?.[asset]?.source === 'nbp' ? [] : market?.marks?.[asset] ?? []);
const newestMark = (marks, base, date) => marks.reduce((best, m) => (m[0] <= date && m[0] >= best[0] ? m : best), base);

// Kursy z giełdy: notowania albo cena liczona na zamknięcie giełdy (est – ETF-y strategii).
const exchangePrices = (a) => (a?.quotes?.length ? a.quotes : a?.est ? a.series : null);

// Cena w dniu date według giełdy: ostatni kurs, najwyżej sprzed `days` dni, albo nowsza od niego cena zakupu – do
// następnego kursu. Nie liczy się cena różna od kursu o ponad 5% (pomyłka albo średnia) ani przepisana z wcześniejszego
// kursu, bo tak aplikacja podpowiada ją przy wpłacie na plan. Cenę przepisaną z XTB, tu albo w portfelu GEM, ma już
// market.gemPrice (priceBook): zastępuje ją dopiero zakup z późniejszego dnia niż ten, w którym ją przepisano.
function exchangePriceAt(market, lot, date, days) {
  const a = market?.assets?.[lot.asset];
  const quotes = exchangePrices(a);
  const last = pairAt(quotes, date);
  if (!last || last[0] > date || daysBetween(last[0], date) > days) return null;
  const copied = ([day, price]) => quotes.some(([d, p]) => d <= day && daysBetween(d, day) <= 10 && Math.round(p * 1e6) / 1e6 === price);
  const gem = market.gemPrice?.(lot.asset, date);
  const base = gem ? [gem.own?.seen ?? gem.own?.date ?? last[0], gem.price] : last;
  const newer = (m) => m[0] > base[0] && Math.abs(m[1] / base[1] - 1) <= MISTAKE && !copied(m);
  const marks = Array.isArray(lot.mark) && lot.mark[0] >= lot.date && a.source !== 'nbp' ? [lot.mark] : [];
  return newestMark([...marks, ...sharedMarks(market, lot.asset)].filter(newer), base, date)[1];
}

/** Cena instrumentu w dniu (w jego walucie): świeże notowanie, a bez niego – wycena pozycji, którą masz na koncie. */
export function marketPriceAt(market, account, asset, date) {
  const a = market?.assets?.[asset];
  const known = exchangePriceAt(market, { asset }, date, 10);
  if (known) return known;
  const typed = a?.series?.length ? brokerIndexPrice(market, asset, date) : null;
  if (typed) return typed;
  // Pozycja z najświeższą znaną ceną: najpierw późniejsza data, przy równej – ta z kursem rynkowym (mark).
  const anchor = (l) => `${l.mark?.[0] && l.mark[0] >= l.date ? l.mark[0] : l.date}|${l.mark ? 1 : 0}`;
  const lot = (account?.lots ?? []).filter((l) => l.asset === asset && !l.until).sort((x, y) => (anchor(y) > anchor(x) ? 1 : anchor(y) < anchor(x) ? -1 : 0))[0];
  if (lot) return lotPrice(market, lot, date);
  return a?.quotes?.length ? pairAt(a.quotes, date)[1] : brokerMarks(market, asset).findLast((m) => m[0] <= date)?.[1] ?? null;
}

// ---------- Plany inwestycyjne (jak „plany inwestycyjne” w XTB albo podział wpłat na fundusze w PPE) ----------
// account.plans = [{ id, name, items: [{ asset, name, currency, pct }], recurring: null | { amount, day, fromId, auto, nextDate },
//   log: [{ id, date, amount, fromId, buys: [{ asset, qty, price }], lotIds, txIds }] }].
// Kwota wpłaty jest w walucie konta. Każda wpłata to osobne pozycje (dokładna historia i koszt), na liście kont
// pozycje tego samego instrumentu są pokazywane razem.
export const PLAN_EXTERNAL = 'zewnatrz'; // wpłata spoza aplikacji, np. składka pracodawcy do PPE

export function validatePlan(plan, fin = null) {
  const errors = [];
  const items = plan.items ?? [];
  if (!String(plan.name ?? '').trim()) errors.push('Podaj nazwę planu.');
  if (!items.length) errors.push('Dodaj co najmniej jeden instrument.');
  if (new Set(items.map((i) => i.asset)).size !== items.length) errors.push('Każdy instrument może być w planie tylko raz.');
  // Udział 0% jest dozwolony: instrument zostaje w planie (i na koncie), ale wpłaty na niego nie idą.
  if (items.some((i) => !(Number(i.pct) >= 0))) errors.push('Udział instrumentu nie może być ujemny.');
  if (items.length && !items.some((i) => i.pct > 0)) errors.push('Przynajmniej jeden instrument musi mieć udział większy od zera.');
  const sum = round2(items.reduce((s, i) => s + (Number(i.pct) || 0), 0));
  if (items.length && Math.abs(sum - 100) > 0.011) errors.push(`Udziały muszą dawać razem 100% (teraz ${String(sum).replace('.', ',')}%).`);
  const r = plan.recurring;
  if (r) {
    if (!(r.amount > 0)) errors.push('Podaj kwotę wpłaty cyklicznej.');
    if (!(r.day >= 1 && r.day <= 31)) errors.push('Dzień wpłaty to liczba od 1 do 31.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.nextDate ?? '')) errors.push('Podaj termin najbliższej wpłaty.');
    if (fin && r.fromId && r.fromId !== PLAN_EXTERNAL && !fin.accounts.some((a) => a.id === r.fromId)) errors.push('Konto, z którego idą wpłaty, nie istnieje.');
  }
  return errors;
}

/** Podział kwoty według udziałów (grosze się zgadzają: resztę dostaje ostatnia pozycja z udziałem; 0% – nic). */
export function planSplit(plan, amount) {
  let left = round2(amount);
  const last = plan.items.reduce((k, it, i) => (it.pct > 0 ? i : k), -1);
  return plan.items.map((it, i) => {
    const part = !(it.pct > 0) ? 0 : i === last ? left : round2((amount * it.pct) / 100);
    left = round2(left - part);
    return { ...it, amount: part };
  });
}

export const nextPlanDate = (date, day) => shiftMonthsKeepDay(date, 1, day);

/**
 * Skąd domyślnie pieniądze na wpłatę do planu: wolna gotówka na tym koncie, jeśli jakaś jest (np. składka zapisana jako
 * przychód albo wcześniejszy przelew). Bez niej: w PPE i PPK wpłata spoza aplikacji (przelewa pracodawca), na innych
 * kontach przelew z konta bankId.
 */
export function planDefaultSource(account, cash, bankId = null) {
  if (cash >= 1) return account.id;
  return /ppe|ppk/i.test(account.name) ? PLAN_EXTERNAL : bankId || account.id;
}

/**
 * Ostrzeżenie przy wpłacie do planu: 'brak' – wolnej gotówki jest mniej niż kwota wpłaty, 'dwa-razy' – pieniądze leżą
 * już na koncie, a wpłata ma iść z innego konta albo spoza aplikacji (policzyłyby się drugi raz).
 */
export function planSourceWarning(account, { fromId, amount, cash }) {
  if (fromId === account.id) return amount > cash + 0.005 ? 'brak' : null;
  return cash >= 1 ? 'dwa-razy' : null;
}

/**
 * Wpłata do planu: kupno jednostek po cenach z dnia wpłaty (prices: { aktywo: cena w walucie aktywa }).
 * fromId: inne konto (przelew), to samo konto (z wolnej gotówki) albo PLAN_EXTERNAL / null (spoza aplikacji).
 */
export function planDeposit(fin, accountId, planId, { date, amount, prices, fromId = null, market = null, newId, now = Date.now() }) {
  const account = fin.accounts.find((a) => a.id === accountId);
  const plan = account?.plans?.find((p) => p.id === planId);
  if (!account || !plan) return { fin, error: 'Nie znaleziono planu.' };
  if (!(amount > 0)) return { fin, error: 'Podaj kwotę wpłaty.' };
  const accCur = account.currency || 'PLN';
  const buys = [];
  for (const part of planSplit(plan, amount)) {
    if (!(part.amount > 0)) continue; // udział 0% – bez zakupu
    const price = Number(prices?.[part.asset]);
    const cur = part.currency || 'PLN';
    const amtAsset = convert(market, part.amount, accCur, cur, date);
    if (!(price > 0)) return { fin, error: `Brak ceny dla ${part.name || part.asset} – wpisz ją ręcznie.` };
    if (amtAsset === null) return { fin, error: `Brak kursu ${cur} z dnia wpłaty.` };
    buys.push({ asset: part.asset, name: part.name, currency: cur, qty: Math.round((amtAsset / price) * 1e8) / 1e8, price: Math.round(price * 1e6) / 1e6, amount: part.amount });
  }
  const lotIds = [];
  const newLots = buys.map((b) => {
    const id = newId();
    lotIds.push(id);
    const lot = { id, asset: b.asset, name: b.name, currency: b.currency, qty: b.qty, price: b.price, date, mark: [date, b.price], planId: plan.id };
    const fx = b.currency !== 'PLN' ? rateOn(market, b.currency, date) : null;
    if (fx) lot.fxCost = fx;
    return lot;
  });
  const txIds = [];
  const txs = [];
  const pln = convert(market, amount, accCur, 'PLN', date);
  if (fromId && fromId !== PLAN_EXTERNAL && pln !== null) {
    if (fromId !== account.id) {
      const fromCur = accountCurrency(fin, fromId);
      const t = { id: newId(), type: 'przelew', amount: pln, date, accountId: fromId, toAccountId: account.id, merchant: `Wpłata do planu „${plan.name}”`, source: 'plan', planId: plan.id, createdAt: now, updatedAt: now };
      if (fromCur !== 'PLN') t.accountAmount = convert(market, amount, accCur, fromCur, date) ?? amount;
      if (accCur !== fromCur) t.toAmount = amount;
      txs.push(t);
    }
    const k = { id: newId(), type: 'korekta', amount: -pln, date, accountId: account.id, merchant: `Kupno w planie „${plan.name}”`, source: 'plan', planId: plan.id, createdAt: now, updatedAt: now };
    if (accCur !== 'PLN') k.accountAmount = -amount;
    txs.push(k);
    txIds.push(...txs.map((t) => t.id));
  }
  const entry = { id: newId(), date, amount: round2(amount), fromId: fromId || PLAN_EXTERNAL, buys: buys.map(({ asset, qty, price }) => ({ asset, qty, price })), lotIds, txIds };
  const accounts = fin.accounts.map((a) =>
    a.id !== account.id ? a : { ...a, lots: [...(a.lots ?? []), ...newLots], plans: a.plans.map((p) => (p.id !== plan.id ? p : { ...p, log: [...(p.log ?? []), entry] })) },
  );
  return { fin: { ...fin, accounts, txs: [...fin.txs, ...txs], updatedAt: now }, buys, entry };
}

// Zmiana jednej wpłaty w historii planu (pomocnicze).
function withPlanEntry(fin, accountId, planId, entryId, change) {
  const account = fin.accounts.find((a) => a.id === accountId);
  const plan = account?.plans?.find((p) => p.id === planId);
  const entry = plan?.log?.find((e) => e.id === entryId);
  return entry ? change(account, plan, entry) : fin;
}
const setPlanLog = (fin, accountId, planId, log, extra = {}) => ({
  ...fin,
  accounts: fin.accounts.map((a) => (a.id !== accountId ? a : { ...a, ...extra, plans: a.plans.map((p) => (p.id !== planId ? p : { ...p, log })) })),
});

/**
 * Wpłata do planu kupiona z wolnej gotówki na koncie zamiast nowym przelewem: przelew zapisany przez wpłatę zostaje
 * usunięty, a kupno zmniejsza wolną gotówkę. Naprawia podwójne pobranie pieniędzy, gdy przelew na konto inwestycyjne
 * był już zapisany osobno (np. 1000 zł z banku na konto w euro, a potem wpłata do planu „z banku”).
 */
export function planEntryToCash(fin, accountId, planId, entryId, { market = null, newId, now = Date.now() } = {}) {
  return withPlanEntry(fin, accountId, planId, entryId, (account, plan, entry) => {
    if (entry.fromId === accountId) return fin;
    const own = new Set(entry.txIds ?? []);
    const drop = new Set(fin.txs.filter((t) => own.has(t.id) && t.type === 'przelew').map((t) => t.id));
    const txs = fin.txs.map((t) => (drop.has(t.id) ? { ...t, deleted: true, updatedAt: now } : t));
    const txIds = [...own].filter((id) => !drop.has(id));
    // Wpłata „spoza aplikacji” nie miała kupna w gotówce konta – dopisujemy je, żeby wolna gotówka zmalała.
    if (!fin.txs.some((t) => own.has(t.id) && t.type === 'korekta' && !t.deleted)) {
      const cur = account.currency || 'PLN';
      const pln = convert(market, entry.amount, cur, 'PLN', entry.date);
      if (pln === null) return fin;
      const k = { id: newId(), type: 'korekta', amount: -pln, date: entry.date, accountId, merchant: `Kupno w planie „${plan.name}”`, source: 'plan', planId: plan.id, createdAt: now, updatedAt: now };
      if (cur !== 'PLN') k.accountAmount = -entry.amount;
      txs.push(k);
      txIds.push(k.id);
    }
    const log = plan.log.map((e) => (e.id === entryId ? { ...e, fromId: accountId, txIds } : e));
    return { ...setPlanLog(fin, accountId, planId, log), txs, updatedAt: now };
  });
}

/** Usunięcie wpłaty do planu: jej pozycje, operacje (przelew i kupno) i wpis w historii planu. */
export function removePlanEntry(fin, accountId, planId, entryId, now = Date.now()) {
  return withPlanEntry(fin, accountId, planId, entryId, (account, plan, entry) => {
    const lotIds = new Set(entry.lotIds ?? []);
    const txIds = new Set(entry.txIds ?? []);
    const txs = fin.txs.map((t) => (txIds.has(t.id) && !t.deleted ? { ...t, deleted: true, updatedAt: now } : t));
    const lots = (account.lots ?? []).filter((l) => !lotIds.has(l.id));
    return { ...setPlanLog(fin, accountId, planId, plan.log.filter((e) => e.id !== entryId), { lots }), txs, updatedAt: now };
  });
}

/**
 * Wpłaty do planu, które pobrały pieniądze z innego konta, chociaż przelew z tego konta na konto inwestycyjne był już
 * zapisany osobno (w dniu wpłaty albo do 7 dni wcześniej) – pieniądze zeszły wtedy z konta dwa razy, a wolna gotówka
 * na koncie inwestycyjnym się nie zmieniła. Osobny przelew pokrywa zakupy do swojej kwoty (w walucie konta
 * inwestycyjnego) – najpierw te kupione z wolnej gotówki, które po nim nastąpiły. Zwraca [{ accountId, planId, entryId,
 * date, amount, fromId, back – ile wróci na konto, z którego poszedł przelew (w jego walucie), transferId }].
 * Wpłaty oznaczone jako poprawne (okDouble) są pomijane.
 */
export function planDoubleCharges(fin) {
  const live = liveTx(fin);
  const out = [];
  for (const a of fin.accounts) {
    if (a.archived || !a.plans?.length) continue;
    const pool = live
      .filter((t) => t.type === 'przelew' && t.toAccountId === a.id && t.source !== 'plan')
      .map((t) => ({ t, left: t.toAmount ?? t.amount }))
      .sort((x, y) => (x.t.date < y.t.date ? 1 : x.t.date > y.t.date ? -1 : (y.t.createdAt ?? 0) - (x.t.createdAt ?? 0)));
    // Wszystkie wpłaty po kolei: kupione z wolnej gotówki zużywają przelew, z banku – są podwójne, gdy przelew jeszcze został.
    const entries = [];
    for (const p of a.plans) {
      for (const e of p.log ?? []) {
        if (!e.fromId || e.fromId === PLAN_EXTERNAL) continue;
        const txs = live.filter((t) => (e.txIds ?? []).includes(t.id));
        const own = txs.find((t) => t.type === 'przelew');
        if (e.fromId !== a.id && !own) continue;
        entries.push({ p, e, own, cash: e.fromId === a.id, at: Math.min(...txs.map((t) => t.createdAt ?? 0), Infinity) });
      }
    }
    entries.sort((x, y) => (x.e.date < y.e.date ? -1 : x.e.date > y.e.date ? 1 : x.at - y.at));
    for (const { p, e, own, cash } of entries) {
      const m = pool.find((x) => (cash || x.t.accountId === e.fromId) && x.t.date <= e.date && daysBetween(x.t.date, e.date) <= 7 && x.left >= e.amount * 0.98 - 0.005);
      if (!m) continue;
      m.left -= e.amount;
      if (cash || e.okDouble) continue;
      out.push({ accountId: a.id, planId: p.id, entryId: e.id, date: e.date, amount: e.amount, fromId: e.fromId, back: own.accountAmount ?? own.amount, transferId: m.t.id });
    }
  }
  return out;
}

/**
 * Wpłaty do planu zapisane „spoza aplikacji”, chociaż te same pieniądze były już na koncie: jako przychód (np. składka do
 * PPE) albo przelew, w dniu wpłaty lub do 7 dni wcześniej. Liczą się wtedy we wpływach dwa razy i zaniżają wynik
 * inwestycji. Pieniądze albo nadal leżą na koncie, albo zdjęła je ręczna korekta (correctionId) – naprawa ją usuwa, bo
 * zastępuje ją zakup z wolnej gotówki. repeats: ta sama składka wpisana jeszcze raz i skasowana korektą.
 * Zwraca [{ accountId, planId, entryId, date, amount, sourceId, correctionId, repeats: [{ incomeId, correctionId, amount, date }] }].
 */
export function planExternalDoubles(fin) {
  const live = liveTx(fin);
  const val = (t) => (t.type === 'przelew' ? t.toAmount ?? t.amount : t.accountAmount ?? t.amount); // w walucie konta
  const now = balances(fin);
  const out = [];
  for (const a of fin.accounts) {
    if (a.archived || !a.plans?.some((p) => p.log?.some((e) => e.fromId === PLAN_EXTERNAL && !e.okDouble))) continue;
    const incoming = live.filter((t) => (t.type === 'przychod' && t.accountId === a.id) || (t.type === 'przelew' && t.toAccountId === a.id && t.source !== 'plan'));
    const manual = live.filter((t) => t.type === 'korekta' && t.accountId === a.id && t.source === 'reczne');
    const used = new Set();
    const cancelOf = (t, e, days) => manual.find((k) => !used.has(k.id) && k.date >= t.date && daysBetween(e.date, k.date) <= days && Math.abs(val(k) + val(t)) < 0.005);
    let free = now[a.id]; // wolna gotówka, której nie przypisaliśmy jeszcze do żadnej wpłaty
    for (const p of a.plans) {
      for (const e of p.log ?? []) {
        if (e.fromId !== PLAN_EXTERNAL || e.okDouble || !e.date) continue;
        const near = incoming
          .filter((t) => !used.has(t.id) && t.date <= e.date && daysBetween(t.date, e.date) <= 7 && Math.abs(val(t) - e.amount) <= Math.max(1, e.amount * 0.02))
          .sort((x, y) => Math.abs(val(x) - e.amount) - Math.abs(val(y) - e.amount) || (y.createdAt ?? 0) - (x.createdAt ?? 0));
        const source = near[0];
        if (!source) continue;
        const held = Math.min(free, balances(fin, e.date)[a.id]) >= e.amount * 0.98 - 0.005;
        const correction = held ? null : cancelOf(source, e, 7);
        if (!held && !correction) continue; // pieniądze poszły na inny zakup – wpłata spoza aplikacji jest osobna
        used.add(source.id);
        if (correction) used.add(correction.id);
        else free -= e.amount;
        const repeats = [];
        for (const t of near.slice(1)) {
          const k = t.type === 'przychod' ? cancelOf(t, e, 0) : null;
          if (!k) continue;
          used.add(t.id).add(k.id);
          repeats.push({ incomeId: t.id, correctionId: k.id, amount: val(t), date: t.date });
        }
        out.push({ accountId: a.id, planId: p.id, entryId: e.id, date: e.date, amount: e.amount, sourceId: source.id, correctionId: correction?.id ?? null, repeats });
      }
    }
  }
  return out;
}

/** Naprawa wpłaty z planExternalDoubles: jednostki zostają, zakup idzie z wolnej gotówki, a składka liczy się raz. */
export function fixPlanExternalDouble(fin, d, { market = null, newId, now = Date.now() } = {}) {
  const next = planEntryToCash(fin, d.accountId, d.planId, d.entryId, { market, newId, now });
  if (next === fin) return fin;
  const drop = new Set([d.correctionId, ...d.repeats.flatMap((r) => [r.incomeId, r.correctionId])].filter(Boolean));
  return { ...next, txs: next.txs.map((t) => (drop.has(t.id) && !t.deleted ? { ...t, deleted: true, updatedAt: now } : t)) };
}

/**
 * Wpłaty do planu wpisane prawdopodobnie dwa razy: te same instrumenty, ilości i ceny. Zwraca pary
 * [{ accountId, planId, a: wpis, b: wpis }] (a – wcześniejszy w historii); pary oznaczone jako poprawne są pomijane.
 */
export function planDuplicates(fin) {
  const out = [];
  const same = (x, y) => Math.abs(x - y) <= 1e-6 * Math.max(1, Math.abs(x));
  const key = (e) => (e.buys ?? []).map((b) => b.asset).join('|');
  for (const acc of fin.accounts) {
    if (acc.archived) continue;
    for (const p of acc.plans ?? []) {
      const log = p.log ?? [];
      for (let i = 0; i < log.length; i++) {
        for (let j = i + 1; j < log.length; j++) {
          const [x, y] = [log[i], log[j]];
          // Duplikat to wpis powtórzony w ciągu kilku dni (np. raz ze złą datą) – nie kolejne wpłaty co tydzień czy co
          // miesiąc, które przy nieodświeżonej cenie też mogą mieć te same jednostki.
          if (x.okDup === y.id || y.okDup === x.id || !x.buys?.length || key(x) !== key(y) || !same(x.amount, y.amount) || Math.abs(daysBetween(x.date, y.date)) > 6) continue;
          if (x.buys.every((b, k) => same(b.qty, y.buys[k].qty) && same(b.price, y.buys[k].price))) out.push({ accountId: acc.id, planId: p.id, a: x, b: y });
        }
      }
    }
  }
  return out;
}

/** Oznaczenie wpłaty jako poprawnej: kind 'double' (to nie podwójny przelew) albo 'dup' (to nie duplikat wpłaty twinId). */
export function markPlanEntryOk(fin, accountId, planId, entryId, kind, twinId = null) {
  return withPlanEntry(fin, accountId, planId, entryId, (account, plan) => {
    const log = plan.log.map((e) => (e.id !== entryId ? e : kind === 'dup' ? { ...e, okDup: twinId } : { ...e, okDouble: true }));
    return { ...setPlanLog(fin, accountId, planId, log), updatedAt: Date.now() };
  });
}

/** Wpłaty cykliczne do planów, których termin minął: [{ accountId, planId, date, plan, account }]. */
export function duePlanDeposits(fin, today) {
  const out = [];
  for (const a of fin.accounts) {
    if (a.archived) continue;
    for (const p of a.plans ?? []) {
      const r = p.recurring;
      if (r?.nextDate && r.nextDate <= today) out.push({ accountId: a.id, planId: p.id, date: r.nextDate, plan: p, account: a });
    }
  }
  return out;
}

/** Przesuwa termin wpłaty cyklicznej planu na następny miesiąc. */
export function advancePlan(fin, accountId, planId, now = Date.now()) {
  return {
    ...fin,
    accounts: fin.accounts.map((a) => (a.id !== accountId ? a : { ...a, plans: (a.plans ?? []).map((p) => (p.id !== planId || !p.recurring ? p : { ...p, recurring: { ...p.recurring, nextDate: nextPlanDate(p.recurring.nextDate, p.recurring.day) } })) })),
    updatedAt: now,
  };
}

/**
 * Cena, po której pozycja zamienia się w gotówkę. Obligacja skarbowa: kwota wykupu na rękę – po podatku od odsetek,
 * a przed terminem także po opłacie za przedterminowy wykup. Pozostałe aktywa: bieżąca wycena.
 */
export function lotExitPrice(market, lot, date) {
  if (isBondLot(lot) && lot.bond) {
    const st = bondState(lot, date, market?.bonds);
    if (st) return bondRedeem(lot, st).net;
  }
  return lotPrice(market, lot, date);
}

/** Zmiana wartości aktywów z kupna i sprzedaży (nowe i usunięte pozycje, zmiany ilości) – bez zmiany samej wyceny. */
export function holdingsTradeDelta(market, oldLots, newLots, soldLots, date) {
  const rate = (lot) => rateOn(market, lotCurrency(market, lot), date);
  const unit = (lot) => {
    const r = rate(lot);
    return r === null ? 0 : lotPrice(market, { ...lot, since: undefined, until: undefined }, date) * r;
  };
  // Sprzedaż: obligacje przed terminem dają kwotę przedterminowego wykupu (po opłacie i podatku).
  const exit = (lot) => {
    const r = rate(lot);
    return r === null ? 0 : lotExitPrice(market, { ...lot, since: undefined, until: undefined }, date) * r;
  };
  let delta = 0;
  for (const l of newLots) {
    const old = oldLots.find((o) => o.id === l.id);
    if (!old) delta += l.qty * unit(l);
    else if (Math.abs(l.qty - old.qty) > 1e-9) delta += (l.qty - old.qty) * unit(l);
  }
  for (const o of soldLots) delta -= o.qty * exit(o);
  return delta;
}

/** Czy aktywo ma świeże kursy z giełdy (GPW, NewConnect, USA, fundusz, ETF strategii) – wtedy kurs z XTB nie jest potrzebny. */
export function hasExactQuotes(market, asset, date) {
  const q = exchangePrices(market?.assets?.[asset]);
  return Boolean(q?.length && daysBetween(q[q.length - 1][0], date) <= 7);
}

/** Czy aplikacja zna kurs rynkowy pozycji (z giełdy, z planu albo z XTB), a nie tylko średnią cenę zakupu. */
export const hasMarketPrice = (market, lot, date) => Boolean(lot.mark || market?.xtb?.[lot.asset]?.length || hasExactQuotes(market, lot.asset, date));

// Pozycja liczy się od daty zakupu, a gdy jej wartość była wcześniej w saldzie gotówki (rozliczenie przy dodaniu) –
// od dnia rozliczenia (since). Sprzedana pozycja (until) zostaje w historii do dnia sprzedaży, a obligacja – do wykupu.
export const lotEnd = (lot) => lot.until ?? (isBondLot(lot) && lot.bond ? bondMaturity(lot) : null);
export const lotActive = (lot, date) => {
  const end = lotEnd(lot);
  return (lot.since && lot.since > lot.date ? lot.since : lot.date) <= date && !(end && date >= end);
};

// Odsetki już wypłacone z obligacji (COI, ROR, DOR) do dnia `date`, w złotych, po podatku 19% (na IKE/IKZE bez
// podatku) – tyle faktycznie wpłynęło na konto; to część zysku z pozycji.
export function lotIncome(market, lot, date) {
  if (!isBondLot(lot)) return 0;
  const end = lotEnd(lot);
  const st = bondState(lot, end && end < date ? end : date, market?.bonds);
  return st ? st.paid * lot.qty * (lot.bond?.ike ? 1 : 1 - BOND_TAX) : 0;
}

export function lotValuePLN(market, lot, date) {
  if (!lotActive(lot, date)) return 0;
  const r = rateOn(market, lotCurrency(market, lot), date);
  return r === null ? null : lot.qty * lotPrice(market, lot, date) * r;
}

export function holdingsPLN(market, account, date) {
  let sum = 0;
  for (const lot of account.lots ?? []) {
    const v = lotValuePLN(market, lot, date);
    if (v === null) return null;
    sum += v;
  }
  return sum;
}

// Kurs przeliczenia z waluty from na walutę to (kursy średnie NBP przez złotego); null, gdy brak kursu.
export function crossRate(market, from, to, date) {
  if ((from || 'PLN') === (to || 'PLN')) return 1;
  const a = rateOn(market, from || 'PLN', date);
  const b = rateOn(market, to || 'PLN', date);
  return a === null || b === null ? null : a / b;
}

// Ile zainwestowano w pozycję: ilość × cena zakupu, w walucie aktywa i w złotych po kursie NBP z dnia zakupu.
// lot.fxCost – kurs waluty aktywa zapamiętany przy zapisie pozycji: koszt w złotych nie zmienia się wtedy,
// gdy NBP opublikuje kurs z dnia zakupu później (np. pozycja wpisana rano z dzisiejszą datą).
export function lotCost(market, lot, cur = 'PLN') {
  const currency = lotCurrency(market, lot);
  const cost = lot.qty * lot.price;
  const fixed = currency !== 'PLN' && lot.fxCost > 0 ? lot.fxCost : null;
  const toPLN = currency === 'PLN' ? 1 : fixed ?? rateOn(market, currency, lot.date);
  const curRate = rateOn(market, cur, lot.date);
  const costIn = currency === cur ? cost : toPLN === null || curRate === null ? null : (cost * toPLN) / curRate;
  return { cost, currency, costPLN: toPLN === null ? null : cost * toPLN, costIn };
}

// Wynik otwartej pozycji na dany dzień: wartość, koszt i zysk w walucie cur (domyślnie w złotych – z efektem kursu
// walutowego; w walucie aktywa – sama zmiana ceny) oraz zmiana ceny w walucie aktywa.
export function lotResult(market, lot, date, cur = 'PLN') {
  const { costIn, currency } = lotCost(market, lot, cur);
  const price = lotPrice(market, lot, date);
  const rate = crossRate(market, currency, cur, date);
  if (costIn === null || rate === null || !Number.isFinite(price)) return null;
  const value = lotActive(lot, date) ? lot.qty * price * rate : 0;
  // Odsetki wypłacone z obligacji (np. COI co rok) też są zyskiem z tej pozycji.
  const plnRate = isBondLot(lot) ? crossRate(market, 'PLN', cur, date) : 1;
  const income = isBondLot(lot) && plnRate !== null ? lotIncome(market, lot, date) * plnRate : 0;
  return { value, income, cost: costIn, costPLN: cur === 'PLN' ? costIn : lotCost(market, lot).costPLN, gain: value + income - costIn, gainPct: costIn > 0 ? (value + income) / costIn - 1 : null, priceChange: lot.price > 0 ? price / lot.price - 1 : null, currency };
}

// Podsumowanie konta inwestycyjnego: ile zainwestowano w otwarte pozycje, ile są dziś warte i jaki jest zysk
// (w walucie cur – zwykle walucie konta). Pozycje sprzedane (until) dają zysk zrealizowany.
export function investSummary(market, account, date, cur = 'PLN') {
  const out = { cost: 0, value: 0, income: 0, gain: 0, gainPct: null, positions: 0, missing: 0, realized: null, currency: cur };
  for (const lot of account.lots ?? []) {
    if (lot.until && lot.until > date) continue;
    // Pozycja zamknięta (sprzedana albo obligacja po wykupie): zysk zrealizowany razem z wypłaconymi odsetkami.
    const end = lotEnd(lot);
    if (end && end <= date) {
      const r = crossRate(market, lotCurrency(market, lot), cur, end);
      const { costIn } = lotCost(market, lot, cur);
      if (r === null || costIn === null) continue;
      const plnRate = crossRate(market, 'PLN', cur, end) ?? 0;
      out.realized = (out.realized ?? 0) + lot.qty * lotExitPrice(market, lot, end) * r + lotIncome(market, lot, end) * plnRate - costIn;
      continue;
    }
    if (!lotActive(lot, date)) continue;
    const res = lotResult(market, lot, date, cur);
    if (!res) {
      out.missing++;
      continue;
    }
    out.cost += res.cost;
    out.value += res.value;
    out.income += res.income;
    out.positions++;
  }
  out.gain = out.value + out.income - out.cost;
  out.gainPct = out.cost > 0 ? (out.value + out.income) / out.cost - 1 : null;
  return out.positions || out.realized !== null ? out : null;
}

// Wartość konta w złotych: saldo (gotówka, w walucie konta) po kursie z dnia + wartość pozycji inwestycyjnych.
// Konto powiązane z portfelem GEM (gemValuation): ETF-y i wolna gotówka z portfela; saldo to wtedy tylko suma przelewów.
export function accountWorth(fin, account, market, date, balance = balances(fin, date)[account.id]) {
  const gem = account.gemValuation && account.gemAccount ? market?.gemValues?.[account.gemAccount] : null;
  const p = gem && Number.isFinite(gem.value) ? gemPointAt(gem, date) : null;
  if (p) return { cash: Number.isFinite(p[3]) ? p[3] : balance, cashPLN: gemCash(p), investments: p[1] - gemCash(p), total: p[1], gem: true };
  const rate = rateOn(market, account.currency || 'PLN', date);
  const inv = account.lots?.length ? holdingsPLN(market, account, date) : 0;
  if (rate === null || inv === null) return null;
  return { cash: balance, cashPLN: balance * rate, investments: inv, total: balance * rate + inv };
}

// Majątek: suma aktywnych kont w złotych (zadłużenie kart odejmuje się samo, bo saldo karty jest ujemne).
// Konta „nie wliczaj do salda łącznego” są pomijane, a konta bez kursu waluty trafiają do listy missing.
// investments – całe konta inwestycyjne, z wolnymi środkami (jak w wealthAt).
export function netWorth(fin, market = null, date = null) {
  // Domyślnie wycena na dziś (jak na liście kont): najnowsze kursy i notowania, także z biblioteki instrumentów.
  const at = date ?? localToday();
  const bal = balances(fin, date ?? '9999-12-31');
  const out = { total: 0, assets: 0, debt: 0, cardDebt: 0, investments: 0, missing: [] };
  for (const a of fin.accounts) {
    if (a.archived || a.excludeFromTotal) continue;
    const w = accountWorth(fin, a, market, at, bal[a.id]);
    if (!w) {
      out.missing.push(a.name);
      continue;
    }
    out.total += w.total;
    out.assets += Math.max(0, w.cashPLN) + w.investments;
    out.debt += Math.max(0, -w.cashPLN);
    if (isCard(a)) out.cardDebt += Math.max(0, -w.cashPLN);
    out.investments += w.investments + (isInvAccount(a) ? Math.max(0, w.cashPLN) : 0);
  }
  return out;
}

// Historia majątku i dochodów miesiąc po miesiącu (do wykresu). Ostatni punkt to dziś.
export function worthHistory(fin, market, { today, months = 0 } = {}) {
  const dates = [...liveTx(fin).map((t) => t.date), ...fin.accounts.flatMap((a) => (a.lots ?? []).map((l) => l.date))].filter((d) => d && d <= today);
  if (!dates.length) return [];
  let start = dates.reduce((m, d) => (d < m ? d : m)).slice(0, 7);
  if (months) {
    const cut = shiftMonth(today.slice(0, 7), -(months - 1));
    if (cut > start) start = cut;
  }
  const points = [];
  for (let m = start; m <= today.slice(0, 7); m = shiftMonth(m, 1)) {
    const { from, to } = monthBounds(m);
    const end = to < today ? to : today;
    const s = summarize(fin, from, end);
    points.push({ month: m, date: end, worth: netWorth(fin, market, end).total, income: s.income, expense: s.expense });
  }
  return points;
}

// Ustawia saldo konta na kwotę z formularza. Gdy konto ma już operacje, różnica trafia do historii jako korekta salda
// z podaną datą – wykres majątku pokaże zmianę w dniu, w którym nastąpiła.
export function adjustBalance(fin, accountId, target, { date, newId, now = Date.now(), market = null, note = 'Korekta salda' }) {
  const a = fin.accounts.find((x) => x.id === accountId);
  const delta = round2(target - balances(fin)[accountId]);
  if (!a || Math.abs(delta) < 0.005) return fin;
  if (!liveTx(fin).some((t) => t.accountId === accountId || t.toAccountId === accountId)) return setBalance(fin, accountId, target);
  const cur = a.currency || 'PLN';
  const tx = { id: newId(), type: 'korekta', amount: cur === 'PLN' ? delta : convert(market, delta, cur, 'PLN', date) ?? delta, date, accountId, merchant: note, source: 'reczne', createdAt: now, updatedAt: now };
  if (cur !== 'PLN') tx.accountAmount = delta;
  fin.txs.push(tx);
  return fin;
}

// Usuwa konto. Jego operacje przenosi na inne konto (moveTo, ta sama waluta) albo usuwa razem z kontem.
// keepTargetBalance: przy scalaniu dwóch wpisów tego samego konta saldo konta docelowego się nie zmienia.
// Bez moveTo przelewy z innymi kontami zostają (bez usuniętej strony), żeby salda pozostałych kont się nie zmieniły.
export function deleteAccount(fin, accountId, { moveTo = null, keepTargetBalance = false, now = Date.now() } = {}) {
  const before = moveTo ? balances(fin)[moveTo] : null;
  const relink = (x) => {
    if (x.accountId !== accountId && x.toAccountId !== accountId) return [x];
    const c = { ...x };
    const swap = (id) => (id === accountId ? moveTo : id);
    if (!moveTo && c.type !== 'przelew') return [];
    c.accountId = swap(c.accountId);
    if (c.type === 'przelew') c.toAccountId = swap(c.toAccountId);
    if (c.type === 'przelew' && (c.accountId === c.toAccountId || (!c.accountId && !c.toAccountId))) return []; // przelew między scalanymi kontami znika
    return [c];
  };
  const txs = fin.txs.flatMap(relink);
  const kept = new Set(txs.map((t) => t.id));
  const out = {
    ...fin,
    updatedAt: now,
    txs,
    recurring: (fin.recurring ?? []).flatMap((r) => (!moveTo && (r.accountId === accountId || r.toAccountId === accountId) ? [] : relink(r))),
    accounts: fin.accounts.filter((a) => a.id !== accountId).map((a) => (a.payFromId === accountId || a.id === moveTo ? { ...a, payFromId: a.payFromId === accountId ? moveTo ?? undefined : a.payFromId } : a)),
    docs: (fin.docs ?? []).map((d) => (d.txId && !kept.has(d.txId) ? { ...d, txId: null } : d)),
  };
  if (out.lastAccountId === accountId) delete out.lastAccountId;
  if (moveTo && keepTargetBalance) setBalance(out, moveTo, before);
  return out;
}

// Usuwa kategorię. Jej operacje trafiają do innej kategorii (moveTo) albo do „Do przypisania”.
export function deleteCategory(fin, categoryId, { moveTo = null, now = Date.now() } = {}) {
  return {
    ...fin,
    updatedAt: now,
    categories: fin.categories.filter((c) => c.id !== categoryId),
    txs: fin.txs.map((t) => (t.categoryId === categoryId ? { ...t, categoryId: moveTo } : t)),
    rules: moveTo ? fin.rules.map((r) => (r.categoryId === categoryId ? { ...r, categoryId: moveTo } : r)) : fin.rules.filter((r) => r.categoryId !== categoryId),
    recurring: (fin.recurring ?? []).map((r) => (r.categoryId === categoryId ? { ...r, categoryId: moveTo } : r)),
  };
}

// ---------- Stałe płatności i dochody ----------
export const FREQS = { tydzien: 'Co tydzień', '2tyg': 'Co 2 tygodnie', '4tyg': 'Co 4 tygodnie', miesiac: 'Co miesiąc', '2mies': 'Co 2 miesiące', kwartal: 'Co kwartał', rok: 'Co rok' };
const PER_MONTH = { tydzien: 52 / 12, '2tyg': 26 / 12, '4tyg': 13 / 12, miesiac: 1, '2mies': 1 / 2, kwartal: 1 / 3, rok: 1 / 12 };
const MONTH_STEP = { miesiac: 1, '2mies': 2, kwartal: 3, rok: 12 };

function isoDays(iso, n) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// Następny termin. Dla okresów miesięcznych pamiętamy dzień miesiąca (31 → 30 lub 28 w krótszych miesiącach).
export function nextRecurringDate(date, freq, anchorDay) {
  if (freq === 'tydzien') return isoDays(date, 7);
  if (freq === '2tyg') return isoDays(date, 14);
  if (freq === '4tyg') return isoDays(date, 28);
  const step = MONTH_STEP[freq] ?? 1;
  const [y, m] = date.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1 + step, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  t.setUTCDate(Math.min(anchorDay || Number(date.slice(8, 10)), last));
  return t.toISOString().slice(0, 10);
}

const recActive = (r, date) => !r.paused && (!r.endDate || date <= r.endDate);

// Kwota stałej pozycji jest w walucie konta; do raportów przeliczamy ją na złote po kursie NBP z dnia terminu.
export function recurringTx(rec, date, { newId, now = Date.now(), fin = null, market = null }) {
  const tx = {
    id: newId(),
    type: rec.type,
    amount: rec.amount,
    date,
    accountId: rec.accountId || null,
    toAccountId: rec.type === 'przelew' ? rec.toAccountId || null : undefined,
    categoryId: rec.type === 'przelew' ? null : rec.categoryId || null,
    merchant: rec.title,
    source: 'stale',
    recurringId: rec.id,
    importKey: `rec|${rec.id}|${date}`,
    createdAt: now,
    updatedAt: now,
  };
  const from = fin ? accountCurrency(fin, rec.accountId) : 'PLN';
  if (from !== 'PLN') {
    tx.accountAmount = rec.amount;
    tx.amount = convert(market, rec.amount, from, 'PLN', date) ?? rec.amount;
  }
  if (rec.type === 'przelew' && fin) {
    const to = accountCurrency(fin, rec.toAccountId);
    if (to !== from) tx.toAmount = convert(market, rec.amount, from, to, date) ?? rec.amount;
  }
  return tx;
}

// Księguje automatyczne pozycje, których termin minął; zwraca też pozycje „do zatwierdzenia” (bez automatu).
export function processRecurring(fin, today, { newId, now = Date.now(), market = null }) {
  const keys = new Set(liveTx(fin).filter((t) => t.importKey).map((t) => t.importKey));
  const txs = [];
  const pending = [];
  const recurring = (fin.recurring ?? []).map((r) => ({ ...r }));
  for (const r of recurring) {
    let guard = 0;
    while (r.nextDate && r.nextDate <= today && recActive(r, r.nextDate) && guard++ < 120) {
      if (!r.auto) {
        pending.push({ rec: r, date: r.nextDate });
        break;
      }
      const tx = recurringTx(r, r.nextDate, { newId, now, fin, market });
      if (!keys.has(tx.importKey)) txs.push(tx);
      r.nextDate = nextRecurringDate(r.nextDate, r.freq, r.anchorDay);
    }
  }
  return { fin: txs.length ? { ...fin, recurring, txs: [...fin.txs, ...txs], updatedAt: now } : { ...fin, recurring }, posted: txs.length, pending };
}

// Zatwierdzenie lub pominięcie terminu pozycji „z potwierdzeniem” – przesuwa termin na następny.
export function settleRecurring(fin, recId, { post, newId, now = Date.now(), market = null }) {
  const r = fin.recurring.find((x) => x.id === recId);
  if (!r?.nextDate) return fin;
  const tx = post ? recurringTx(r, r.nextDate, { newId, now, fin, market }) : null;
  const txs = tx && !liveTx(fin).some((t) => t.importKey === tx.importKey) ? [...fin.txs, tx] : fin.txs;
  const recurring = fin.recurring.map((x) => (x.id === recId ? { ...x, nextDate: nextRecurringDate(x.nextDate, x.freq, x.anchorDay) } : x));
  return { ...fin, txs, recurring, updatedAt: now };
}

// Pozycje „z potwierdzeniem”, których termin już minął.
export const dueRecurring = (fin, today) =>
  (fin.recurring ?? []).filter((r) => !r.auto && r.nextDate && r.nextDate <= today && recActive(r, r.nextDate)).map((r) => ({ rec: r, date: r.nextDate }));

// Wszystkie terminy stałych pozycji w zakresie dat (kalendarz, lista najbliższych), razem z ratami kredytów.
export function recurringBetween(fin, from, to) {
  const out = [];
  for (const r of fin.recurring ?? []) {
    let d = r.nextDate;
    let guard = 0;
    while (d && d <= to && guard++ < 400) {
      if (d >= from && recActive(r, d)) out.push({ rec: r, date: d });
      d = nextRecurringDate(d, r.freq, r.anchorDay);
    }
  }
  for (const a of fin.accounts ?? []) {
    if (!isLoan(a) || a.archived) continue;
    for (const row of loanSchedule(a.loan)) if (row.kind === 'rata' && row.date >= from && row.date <= to) out.push({ rec: loanPlanItem(a, row), date: row.date, loan: true });
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

export const upcomingRecurring = (fin, today, days = 30) => recurringBetween(fin, isoDays(today, 1), isoDays(today, days));

export function validateRecurring(r, fin) {
  const errors = [];
  if (!String(r.title ?? '').trim()) errors.push('Podaj nazwę.');
  if (!FIN_TYPES[r.type]) errors.push('Wybierz typ.');
  if (!(r.amount > 0)) errors.push('Podaj kwotę większą od zera.');
  if (!FREQS[r.freq]) errors.push('Wybierz, jak często.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.nextDate ?? '')) errors.push('Podaj najbliższy termin.');
  else if (r.endDate && r.endDate < r.nextDate) errors.push('Ostatni termin jest wcześniejszy niż najbliższy.');
  if (fin.accounts.length && !r.accountId) errors.push('Wybierz konto.');
  if (r.type === 'przelew' && (!r.toAccountId || r.toAccountId === r.accountId)) errors.push('Przelew wymaga dwóch różnych kont.');
  return errors;
}

// Stałe pozycje w przeliczeniu na miesiąc i na złote (bez wstrzymanych i zakończonych) oraz najbliższe raty kredytów.
// worthOnly – bez przychodów i wydatków na kontach poza majątkiem (do prognozy).
export function recurringMonthly(fin, market = null, today = localToday(), { worthOnly = false } = {}) {
  const out = { przychod: 0, wydatek: 0, przelew: 0, kredyty: 0 };
  const skip = new Set(worthOnly ? (fin.accounts ?? []).filter((a) => a.excludeFromTotal).map((a) => a.id) : []);
  for (const r of fin.recurring ?? []) {
    if (!r.nextDate || !recActive(r, r.nextDate) || skip.has(r.accountId)) continue;
    const pln = convert(market, r.amount, accountCurrency(fin, r.accountId), 'PLN', r.nextDate) ?? r.amount;
    out[r.type] += pln * (PER_MONTH[r.freq] ?? 1);
  }
  for (const a of fin.accounts ?? []) {
    if (!isLoan(a) || a.archived) continue;
    const next = loanSchedule(a.loan).find((r) => r.kind === 'rata' && r.date > today);
    if (next) out.kredyty += convert(market, next.payment + (Number(a.loan.insurance) || 0), a.currency || 'PLN', 'PLN', next.date) ?? next.payment;
  }
  return out;
}

const SALARY_NAME = /wynagr|pensj|wypłat|wyplat/i;

/**
 * Wypłata, której brakuje w „Stałych”: przychód wpływający co miesiąc (najpierw taki, który tak się nazywa, potem
 * największy), z ostatnią kwotą i następnym terminem. Liczą się bieżący miesiąc i 3 poprzednie, a wpływ musi być
 * w co najmniej dwóch z nich. null, gdy dziennik nie ma takiego przychodu.
 */
export function salaryFromHistory(fin, today = localToday()) {
  const from = monthBounds(shiftMonth(today.slice(0, 7), -3)).from;
  const categoryName = (id) => fin.categories.find((c) => c.id === id)?.name ?? '';
  const groups = new Map(); // konto i kategoria → największy wpływ w każdym miesiącu
  for (const t of liveTx(fin)) {
    if (t.type !== 'przychod' || t.date < from || t.date > today) continue;
    const a = (fin.accounts ?? []).find((x) => x.id === t.accountId);
    if (!a || !inWorth(a) || isInvAccount(a)) continue;
    const key = `${a.id}|${t.categoryId ?? ''}`;
    if (!groups.has(key)) groups.set(key, new Map());
    const months = groups.get(key);
    const month = t.date.slice(0, 7);
    if (!(months.get(month)?.amount >= t.amount)) months.set(month, t);
  }
  const candidates = [...groups.values()]
    .filter((months) => months.size >= 2)
    .map((months) => {
      const list = [...months.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
      const last = list[list.length - 1];
      return { last, named: SALARY_NAME.test(`${categoryName(last.categoryId)} ${last.merchant ?? ''}`), avg: list.reduce((s, t) => s + t.amount, 0) / list.length };
    })
    .sort((a, b) => b.named - a.named || b.avg - a.avg);
  if (!candidates.length) return null;
  const t = candidates[0].last;
  let nextDate = t.date;
  while (nextDate <= today) nextDate = nextRecurringDate(nextDate, 'miesiac', Number(t.date.slice(8, 10)));
  return { title: t.merchant || categoryName(t.categoryId) || 'Wypłata', amount: t.accountAmount ?? t.amount, date: t.date, accountId: t.accountId, categoryId: t.categoryId ?? null, nextDate };
}

// ---------- Kredyty i pożyczki ----------
// Konto „Kredyt / pożyczka” ma saldo ujemne (zadłużenie – jak karta kredytowa), a parametry umowy w polu loan:
//   kind, amount (kwota z umowy), principal (kapitał na początku harmonogramu), start (uruchomienie albo ostatnia rata
//   przed „stanem na dziś”), firstDue (termin pierwszej raty harmonogramu), months (liczba rat w harmonogramie),
//   installments ('rowne' | 'malejace'), rateType ('stale' | 'zmienne' | 'zero'), rates ([[od dnia, % rocznie], …]),
//   refName / margin (stawka referencyjna i marża przy oprocentowaniu zmiennym), fixedUntil (koniec okresu stałej stopy),
//   payment / paymentFrom (rata z harmonogramu banku), grace (karencja w miesiącach – same odsetki), fee, feeFinanced
//   (prowizja i czy jest doliczona do kredytu), insurance (ubezpieczenie i opłaty co miesiąc), payFromId, autoPost,
//   trackFrom (od kiedy raty trafiają do dziennika), overpayments ([{ id, date, amount, mode: 'okres' | 'rata', txId }]).
// Odsetki liczone są jak w typowym kalkulatorze: saldo × oprocentowanie / 12, ze stopą obowiązującą na początku okresu.
// Bank liczy według dni, więc kwoty mogą różnić się o kilka złotych – rata z harmonogramu banku ma pierwszeństwo.
export const LOAN_KINDS = { hipoteczny: 'Kredyt hipoteczny', gotowkowy: 'Kredyt gotówkowy', samochodowy: 'Kredyt samochodowy', ratalny: 'Zakup na raty', konsolidacyjny: 'Kredyt konsolidacyjny', pozyczka: 'Pożyczka', inny: 'Inny kredyt' };
export const LOAN_RATE_TYPES = { stale: 'stałe', zmienne: 'zmienne (stawka referencyjna + marża)', zero: '0% (raty bez odsetek)' };
export const LOAN_CATEGORY = { id: 'kredyty', emoji: '🏦', name: 'Kredyty i odsetki', kind: 'wydatek', color: '#475569', budget: null };
export const isLoan = (a) => a?.type === 'kredyt' && Boolean(a?.loan);

export const shiftMonthsKeepDay = (iso, n, day = Number(iso.slice(8, 10))) => {
  const [y, m] = iso.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  t.setUTCDate(Math.min(day, last));
  return t.toISOString().slice(0, 10);
};
export const loanDueDate = (loan, n) => shiftMonthsKeepDay(loan.firstDue, n - 1, Number(loan.firstDue.slice(8, 10)));
export const loanStartBalance = (loan) => round2((Number(loan.principal) || 0) + (loan.feeFinanced ? Number(loan.fee) || 0 : 0));
const sortedRates = (loan) => [...(loan.rates ?? [])].filter((r) => r && Number.isFinite(r[1])).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));

/** Oprocentowanie nominalne (% rocznie) obowiązujące w danym dniu. Pierwszy wpis obowiązuje też wcześniej. */
export function loanRateAt(loan, date) {
  if (loan.rateType === 'zero') return 0;
  let rate = null;
  for (const [d, v] of sortedRates(loan)) {
    if (rate === null || d <= date) rate = v;
    else break;
  }
  return rate ?? 0;
}
// Data ostatniej zmiany oprocentowania obowiązującej w danym dniu.
const loanRateSince = (loan, date) => {
  let since = null;
  for (const [d] of sortedRates(loan)) if (since === null || d <= date) since = d;
  return since;
};

const annuity = (b, i, n) => (n <= 0 ? b : i === 0 ? b / n : (b * i) / (1 - (1 + i) ** -n));
const nper = (b, i, p) => (p <= 0 ? Infinity : i === 0 ? b / p : p <= b * i ? Infinity : -Math.log(1 - (b * i) / p) / Math.log(1 + i));

/**
 * Harmonogram spłaty: wiersze { kind: 'rata', n, date, payment, principal, interest, rate, balance }
 * oraz { kind: 'nadplata', date, overpay, mode, balance } w kolejności dat.
 */
export function loanSchedule(loan, { maxRows = 1200 } = {}) {
  const rows = [];
  if (!loan?.firstDue || !(loan.principal > 0)) return rows;
  const months = Math.max(1, Math.round(Number(loan.months) || 1));
  const grace = Math.min(Math.max(0, Math.round(Number(loan.grace) || 0)), months - 1);
  let balance = loanStartBalance(loan);
  const ops = (loan.overpayments ?? []).filter((o) => o.amount > 0 && o.date).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  let k = 0;
  let remaining = months - grace; // raty kapitałowe do spłaty (bez karencji)
  let payment = null; // rata równa
  let capPart = null; // część kapitałowa raty malejącej
  let lastRate = null;
  let prev = loan.start || loan.firstDue;
  for (let n = 1; balance > 0.005 && n <= maxRows; n++) {
    const date = loanDueDate(loan, n);
    let recalc = false;
    while (k < ops.length && ops[k].date <= date) {
      const op = ops[k++];
      const amt = round2(Math.min(op.amount, balance));
      if (amt <= 0) continue;
      balance = round2(balance - amt);
      rows.push({ kind: 'nadplata', date: op.date, overpay: amt, mode: op.mode === 'rata' ? 'rata' : 'okres', balance, id: op.id });
      if (op.mode === 'rata') recalc = true;
      else if (balance > 0.005 && n > grace) {
        // Skrócenie okresu: ta sama rata (albo ta sama część kapitałowa), mniej rat.
        if (loan.installments === 'malejace') remaining = Math.max(1, Math.ceil(balance / (capPart ?? balance / remaining) - 1e-9));
        else if (payment) remaining = Math.max(1, Math.min(remaining, Math.ceil(nper(balance, loanRateAt(loan, prev) / 1200, payment) - 1e-9)));
      }
    }
    if (balance <= 0.005) break;
    const ratePct = loanRateAt(loan, prev);
    const i = ratePct / 1200;
    const interest = round2(balance * i);
    let principal;
    if (n <= grace) principal = 0;
    else if (loan.installments === 'malejace') {
      if (capPart === null || recalc) capPart = balance / remaining;
      principal = capPart;
    } else {
      const since = loanRateSince(loan, prev);
      const custom = loan.payment > 0 && (!loan.paymentFrom || date >= loan.paymentFrom) && (!since || !loan.paymentFrom || since <= loan.paymentFrom);
      if (custom) payment = Number(loan.payment);
      else if (payment === null || recalc || ratePct !== lastRate || n === grace + 1 || (loan.payment > 0 && payment === Number(loan.payment))) payment = annuity(balance, i, remaining);
      principal = Math.max(0, payment - interest);
    }
    if (n > grace && remaining <= 1) principal = balance; // ostatnia rata spłaca resztę
    principal = round2(Math.min(balance, principal));
    balance = round2(balance - principal);
    rows.push({ kind: 'rata', n, date, payment: round2(principal + interest), principal, interest, rate: ratePct, balance });
    if (n > grace) remaining = Math.max(1, remaining - 1);
    lastRate = ratePct;
    prev = date;
  }
  return rows;
}

/** Kapitał do spłaty w danym dniu (po ratach i nadpłatach z datą ≤ date). */
export function loanBalanceAt(loan, rows, date) {
  let bal = loanStartBalance(loan);
  for (const r of rows) {
    if (r.date > date) break;
    bal = r.balance;
  }
  return bal;
}

/** RRSO (rzeczywista roczna stopa oprocentowania) z przepływów: wypłata kredytu, raty, ubezpieczenie, prowizja, nadpłaty. */
export function loanApr(loan, rows = loanSchedule(loan)) {
  if (!rows.length || !loan.start) return null;
  const fee = Number(loan.fee) || 0;
  const ins = Number(loan.insurance) || 0;
  const t0 = Date.parse(`${loan.start}T00:00:00Z`);
  const flows = [[0, (Number(loan.principal) || 0) - (loan.feeFinanced ? 0 : fee)]];
  for (const r of rows) flows.push([(Date.parse(`${r.date}T00:00:00Z`) - t0) / 86400000 / 365, -(r.kind === 'rata' ? r.payment + ins : r.overpay)]);
  const f = (x) => flows.reduce((s, [t, cf]) => s + cf / (1 + x) ** t, 0);
  let lo = -0.9;
  let hi = 10;
  if (!(f(lo) * f(hi) < 0)) return null;
  for (let it = 0; it < 200; it++) {
    const mid = (lo + hi) / 2;
    if (f(lo) * f(mid) <= 0) hi = mid;
    else lo = mid;
  }
  return Math.round(((lo + hi) / 2) * 1e6) / 1e6;
}

/** Podsumowanie kredytu na dany dzień: ile zostało, ile spłacono, odsetki, koszt, najbliższa rata, koniec spłaty, RRSO. */
export function loanSummary(loan, today) {
  const rows = loanSchedule(loan);
  const inst = rows.filter((r) => r.kind === 'rata');
  const past = inst.filter((r) => r.date <= today);
  const future = inst.filter((r) => r.date > today);
  const sum = (list, key) => round2(list.reduce((s, r) => s + (r[key] || 0), 0));
  const start = loanStartBalance(loan);
  const original = Math.max(Number(loan.amount) || 0, start);
  const remaining = loanBalanceAt(loan, rows, today);
  const ins = Number(loan.insurance) || 0;
  const fee = Number(loan.fee) || 0;
  const totalInterest = sum(inst, 'interest');
  return {
    rows,
    installments: inst,
    original,
    start,
    remaining,
    paidPrincipal: round2(original - remaining),
    progress: original > 0 ? Math.min(1, Math.max(0, (original - remaining) / original)) : 0,
    paidInterest: sum(past, 'interest'),
    futureInterest: sum(future, 'interest'),
    totalInterest,
    insuranceTotal: round2(ins * inst.length),
    totalCost: round2(totalInterest + fee + ins * inst.length),
    overpaid: sum(rows.filter((r) => r.kind === 'nadplata'), 'overpay'),
    next: future[0] ?? null,
    last: past.at(-1) ?? null,
    left: future.length,
    count: inst.length,
    end: inst.at(-1)?.date ?? null,
    rate: loanRateAt(loan, today),
    monthly: future[0] ? round2(future[0].payment + ins) : 0,
    apr: loanApr(loan, rows),
  };
}

/** Co da nadpłata: oszczędność na odsetkach, skrócenie okresu albo niższa rata. */
export function loanOverpaySim(loan, { amount, date, mode = 'okres' }) {
  const base = loanSummary(loan, date);
  const alt = loanSummary({ ...loan, overpayments: [...(loan.overpayments ?? []), { id: 'symulacja', date, amount, mode }] }, date);
  return {
    interestSaved: round2(base.futureInterest - alt.futureInterest),
    monthsShorter: base.left - alt.left,
    paymentBefore: base.next?.payment ?? 0,
    paymentAfter: alt.next?.payment ?? 0,
    endBefore: base.end,
    endAfter: alt.end,
  };
}

/** Rata przy oprocentowaniu zmienionym o deltaPp punktów procentowych od początku najbliższego okresu. */
export function loanRateSim(loan, deltaPp, today) {
  const s = loanSummary(loan, today);
  if (!s.next || loan.rateType === 'zero') return null;
  const from = s.last?.date ?? loan.start;
  const alt = loanSummary({ ...loan, payment: null, rates: [...sortedRates(loan), [from, Math.max(0, loanRateAt(loan, from) + deltaPp)]] }, today);
  return { rate: loanRateAt(loan, from) + deltaPp, payment: alt.next?.payment ?? 0, diff: round2((alt.next?.payment ?? 0) - s.next.payment), totalInterestDiff: round2(alt.futureInterest - s.futureInterest) };
}

/** Pozycja planu (kalendarz, „Najbliższe 30 dni”) dla raty kredytu. Kwota w walucie kredytu. */
export function loanPlanItem(account, row) {
  const ins = Number(account.loan.insurance) || 0;
  return { id: `loan:${account.id}`, title: `Rata: ${account.name}`, type: 'wydatek', amount: round2(row.payment + ins), accountId: account.id, categoryId: LOAN_CATEGORY.id, freq: 'miesiac', auto: Boolean(account.loan.autoPost), loanId: account.id, nextDate: row.date };
}

/** Operacje dla raty: przelew części kapitałowej z konta spłaty na kredyt i wydatek (odsetki + ubezpieczenie). */
export function loanTxsFor(fin, account, row, { newId, now = Date.now(), market = null }) {
  const loan = account.loan;
  const fromId = loan.payFromId;
  const fromCur = accountCurrency(fin, fromId);
  const loanCur = account.currency || 'PLN';
  const base = { date: row.date, source: 'kredyt', loanId: account.id, loanNo: row.n, createdAt: now, updatedAt: now };
  const out = [];
  if (row.principal > 0.004) {
    const pln = convert(market, row.principal, loanCur, 'PLN', row.date);
    const fromAmt = convert(market, row.principal, loanCur, fromCur, row.date);
    if (pln === null || fromAmt === null) return null;
    const t = { ...base, id: newId(), type: 'przelew', amount: pln, accountId: fromId, toAccountId: account.id, merchant: `${account.name}: rata ${row.n} – kapitał`, importKey: `loan|${account.id}|${row.n}|k` };
    if (fromCur !== 'PLN') t.accountAmount = fromAmt;
    if (loanCur !== fromCur) t.toAmount = row.principal;
    out.push(t);
  }
  const cost = round2(row.interest + (Number(loan.insurance) || 0));
  if (cost > 0.004) {
    const pln = convert(market, cost, loanCur, 'PLN', row.date);
    const fromAmt = convert(market, cost, loanCur, fromCur, row.date);
    if (pln === null || fromAmt === null) return null;
    const t = { ...base, id: newId(), type: 'wydatek', amount: pln, accountId: fromId, categoryId: LOAN_CATEGORY.id, merchant: `${account.name}: rata ${row.n} – odsetki${Number(loan.insurance) ? ' i opłaty' : ''}`, importKey: `loan|${account.id}|${row.n}|o` };
    if (fromCur !== 'PLN') t.accountAmount = fromAmt;
    out.push(t);
  }
  return out;
}

/** Zapisuje w dzienniku raty z terminem do dziś (od dnia trackFrom), raz dla każdej raty – także po usunięciu. */
export function processLoans(fin, today, { newId, now = Date.now(), market = null }) {
  const keys = new Set(fin.txs.filter((t) => t.importKey).map((t) => t.importKey));
  const txs = [];
  for (const a of fin.accounts) {
    if (!isLoan(a) || a.archived || !a.loan.autoPost || !fin.accounts.some((x) => x.id === a.loan.payFromId)) continue;
    const from = a.loan.trackFrom ?? today;
    for (const row of loanSchedule(a.loan)) {
      if (row.kind !== 'rata' || row.date < from || row.date > today) continue;
      if (keys.has(`loan|${a.id}|${row.n}|k`) || keys.has(`loan|${a.id}|${row.n}|o`)) continue;
      const list = loanTxsFor(fin, a, row, { newId, now, market });
      if (list) txs.push(...list);
    }
  }
  if (!txs.length) return { fin, posted: 0 };
  const categories = fin.categories.some((c) => c.id === LOAN_CATEGORY.id) ? fin.categories : [...fin.categories, { ...LOAN_CATEGORY }];
  return { fin: { ...fin, categories, txs: [...fin.txs, ...txs], updatedAt: now }, posted: new Set(txs.map((t) => `${t.loanId}|${t.loanNo}`)).size };
}

// ---------- Obligacje skarbowe: wypłaty odsetek i wykup ----------
// Odsetki z COI (co rok), ROR i DOR (co miesiąc) oraz kwota z wykupu (wartość nominalna + odsetki z kapitalizacji)
// trafiają na konto wskazane przy obligacjach (domyślnie to samo konto), od dnia dodania obligacji do dziennika.
// Odsetki pomniejsza podatek 19% (poza IKE/IKZE). Każda wypłata zapisuje się raz – także po usunięciu operacji.
export const BOND_CATEGORY = { id: 'odsetki', emoji: '📜', name: 'Odsetki z obligacji', kind: 'przychod', color: '#0d9488', budget: null };
const fmtPLN = (x) => String(round2(x).toFixed(2)).replace('.', ',');

export function processBonds(fin, today, { newId, now = Date.now(), market = null }) {
  const data = market?.bonds;
  if (!data) return { fin, posted: 0 };
  const keys = new Set(fin.txs.filter((t) => t.importKey).map((t) => t.importKey));
  const txs = [];
  for (const a of fin.accounts) {
    if (a.archived) continue;
    for (const lot of a.lots ?? []) {
      if (!isBondLot(lot) || !BOND_TYPES[lot.bond?.type] || !(lot.qty > 0)) continue;
      const payTo = lot.bond.payTo || a.id;
      const target = fin.accounts.find((x) => x.id === payTo && !x.archived);
      if (payTo === 'none' || !target) continue;
      const t0 = BOND_TYPES[lot.bond.type];
      const series = lot.asset.slice(BOND_PREFIX.length);
      const cur = target.currency || 'PLN';
      for (const e of bondEvents(lot, data, lot.bond.trackFrom || lot.date, today)) {
        if (keys.has(e.key)) continue;
        const gross = round2(e.perBond * lot.qty);
        if (!(gross > 0)) continue;
        const tax = e.kind === 'odsetki' && !lot.bond.ike ? round2(gross * BOND_TAX) : 0;
        const tx = { id: newId(), date: e.date, accountId: target.id, source: 'obligacje', importKey: e.key, bondLotId: lot.id, createdAt: now, updatedAt: now };
        if (e.kind === 'odsetki') {
          const when = !t0.pay ? 'przy wykupie' : t0.step < 12 ? `${e.k}. miesiąc` : `${e.k}. rok`;
          Object.assign(tx, { type: 'przychod', amount: round2(gross - tax), categoryId: BOND_CATEGORY.id, merchant: `Odsetki: ${series} (${when})`, note: tax ? `Brutto ${fmtPLN(gross)} zł, podatek 19% ${fmtPLN(tax)} zł` : 'Bez podatku (IKE/IKZE)' });
        } else Object.assign(tx, { type: 'korekta', amount: gross, merchant: `Wykup obligacji ${series} – zwrot wartości nominalnej` });
        if (cur !== 'PLN') {
          const v = convert(market, tx.amount, 'PLN', cur, e.date);
          if (v === null) continue;
          tx.accountAmount = v;
        }
        txs.push(tx);
        keys.add(e.key);
      }
    }
  }
  if (!txs.length) return { fin, posted: 0 };
  const categories = fin.categories.some((c) => c.id === BOND_CATEGORY.id) ? fin.categories : [...fin.categories, { ...BOND_CATEGORY }];
  return { fin: { ...fin, categories, txs: [...fin.txs, ...txs], updatedAt: now }, posted: txs.length, txs };
}

/** Sprawdzenie parametrów kredytu z formularza. */
export function validateLoan(loan, fin = null) {
  const errors = [];
  if (!(loan.principal > 0)) errors.push(loan.existing ? 'Podaj kapitał, który został do spłaty.' : 'Podaj kwotę kredytu.');
  if (!(loan.months >= 1 && loan.months <= 1200)) errors.push(loan.existing ? 'Podaj, ile rat zostało (1–1200).' : 'Podaj liczbę rat (1–1200).');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(loan.start ?? '')) errors.push('Podaj datę uruchomienia kredytu.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(loan.firstDue ?? '')) errors.push(loan.existing ? 'Podaj termin najbliższej raty.' : 'Podaj termin pierwszej raty.');
  else if (loan.start && loan.firstDue <= loan.start) errors.push('Termin pierwszej raty musi być po dacie uruchomienia.');
  if (loan.rateType !== 'zero' && !(sortedRates(loan).length && sortedRates(loan).every((r) => r[1] >= 0 && r[1] < 100))) errors.push('Podaj oprocentowanie (np. 7,5).');
  if (loan.autoPost && !loan.payFromId) errors.push('Wybierz konto, z którego spłacasz raty (albo wyłącz automatyczne zapisywanie rat).');
  if (fin && loan.payFromId && !fin.accounts.some((a) => a.id === loan.payFromId)) errors.push('Konto spłaty nie istnieje.');
  if (!errors.length && loan.payment > 0 && loan.installments !== 'malejace') {
    const first = loanSchedule({ ...loan, payment: null }).find((r) => r.kind === 'rata' && r.n > (Number(loan.grace) || 0));
    if (first && loan.payment <= first.interest) errors.push(`Rata ${String(loan.payment).replace('.', ',')} nie pokrywa nawet odsetek (${String(first.interest).replace('.', ',')}). Sprawdź kwotę.`);
  }
  return errors;
}

// ---------- Konta powiązane z portfelem GEM (IKE, IKZE, OKI, konto zwykłe) ----------
// Przelew na konto powiązane zapisuje się w Finansach jako przelew między kontami, a w portfelu GEM – jako wpłata
// (liczy się do limitu IKE/IKZE). Wartość takiego konta może pochodzić z wyceny portfela GEM.
export const GEM_ACCOUNTS = { IKE: 'IKE', IKZE: 'IKZE', OKI: 'OKI', ZWYKLE: 'konto zwykłe' };

/** Czy przelew dotyczy konta powiązanego z portfelem GEM: { type: 'wplata' | 'wyplata', account, accountId } albo null. */
export function gemTransferInfo(fin, t) {
  if (t?.type !== 'przelew') return null;
  const from = fin.accounts.find((a) => a.id === t.accountId);
  const to = fin.accounts.find((a) => a.id === t.toAccountId);
  if (to?.gemAccount && from?.gemAccount !== to.gemAccount) return { type: 'wplata', account: to.gemAccount, accountId: to.id };
  if (from?.gemAccount && to?.gemAccount !== from.gemAccount) return { type: 'wyplata', account: from.gemAccount, accountId: from.id };
  return null;
}

/** Wpis do portfela GEM (format zakładki Mój portfel GEM) dla przelewu z Finansów. */
export function gemTxFromTransfer(t, info, { id, now = Date.now() }) {
  const amountPLN = round2(info.type === 'wplata' ? t.toAmount ?? t.amount : t.amount);
  return { id, type: info.type, date: t.date, account: info.account, amountPLN, note: `Przelew z Finansów${t.merchant ? `: ${t.merchant}` : ''}`, finTxId: t.id, createdAt: now, updatedAt: now };
}

/** Wpłaty i wypłaty z portfela GEM na rachunek powiązany z kontem, których nie ma jeszcze w Finansach. */
export function unlinkedGemTxs(fin, gemTxs, account) {
  if (!account?.gemAccount) return [];
  const linked = new Set(fin.txs.filter((t) => t.gemTxId && !t.deleted).map((t) => t.gemTxId));
  const since = account.gemLinkedAt ?? '0000-00-00';
  return (gemTxs ?? []).filter((g) => !g.deleted && (g.type === 'wplata' || g.type === 'wyplata') && g.account === account.gemAccount && !g.finTxId && !linked.has(g.id) && g.date >= since && g.amountPLN > 0);
}

/**
 * Wpisy do policzenia stanu rachunków GEM w Finansach: portfel GEM i operacje zapisane tylko w Finansach na powiązanym
 * koncie (loose) – przelew bez wpisu w portfelu GEM, odsetki, opłata. Bez nich pieniądze zniknęłyby z majątku. Operacje
 * sprzed powiązania konta pomijamy, tak samo jak w unlinkedGemTxs.
 */
export function gemCalcTxs(fin, gemTxs) {
  const live = (gemTxs ?? []).filter((g) => !g.deleted);
  const ids = new Set(live.map((g) => g.id));
  const saved = new Set(live.map((g) => g.finTxId).filter(Boolean));
  const loose = [];
  for (const a of fin.accounts) {
    if (!a.gemAccount || !a.gemValuation) continue;
    for (const t of liveTx(fin)) {
      if (t.date < (a.gemLinkedAt ?? '') || saved.has(t.id) || ids.has(t.gemTxId)) continue;
      const info = gemTransferInfo(fin, t);
      if (info?.accountId === a.id) loose.push({ ...gemTxFromTransfer(t, info, { id: `fin:${t.id}`, now: t.updatedAt ?? 0 }), loose: true });
      else if (t.accountId === a.id && isFlow(t)) loose.push({ id: `fin:${t.id}`, type: 'dywidenda', date: t.date, account: a.gemAccount, amountPLN: t.type === 'przychod' ? t.amount : -t.amount, note: t.merchant, finTxId: t.id, loose: true });
    }
  }
  return [...live, ...loose];
}

/** Suma wpłat w roku kalendarzowym na rachunek w portfelu GEM (do limitu IKE/IKZE – jak w portfelu). */
export function gemYearDeposits(gemTxs, gemAccount, year) {
  return round2((gemTxs ?? []).filter((g) => !g.deleted && g.type === 'wplata' && g.account === gemAccount && String(g.date).startsWith(String(year))).reduce((s, g) => s + (g.amountPLN || 0), 0));
}

// ---------- Kalendarz ----------
export function calendarMonth(fin, month, { accountId = null } = {}) {
  const { from, to } = monthBounds(month);
  const days = new Map();
  for (const t of liveTx(fin)) {
    if (!isFlow(t) || t.date < from || t.date > to || (accountId && t.accountId !== accountId)) continue;
    const d = days.get(t.date) ?? { expense: 0, income: 0, count: 0 };
    if (t.type === 'przychod') d.income += t.amount;
    else d.expense += t.amount;
    d.count++;
    days.set(t.date, d);
  }
  const firstDow = (new Date(`${from}T12:00:00Z`).getUTCDay() + 6) % 7; // poniedziałek = 0
  const list = [];
  for (let day = 1; day <= Number(to.slice(8, 10)); day++) {
    const date = `${month}-${pad(day)}`;
    list.push({ date, day, ...(days.get(date) ?? { expense: 0, income: 0, count: 0 }) });
  }
  return { firstDow, days: list, maxExpense: Math.max(0, ...list.map((d) => d.expense)) };
}

// Zakres dat dla okresu przeglądu: dzień, tydzień (pn–nd), miesiąc, rok.
export function periodRange(kind, anchor) {
  if (kind === 'dzien') return { from: anchor, to: anchor };
  if (kind === 'tydzien') {
    const dow = (new Date(`${anchor}T12:00:00Z`).getUTCDay() + 6) % 7;
    const from = isoDays(anchor, -dow);
    return { from, to: isoDays(from, 6) };
  }
  if (kind === 'rok') return { from: `${anchor.slice(0, 4)}-01-01`, to: `${anchor.slice(0, 4)}-12-31` };
  return monthBounds(anchor.slice(0, 7));
}

export function shiftPeriod(kind, anchor, n) {
  if (kind === 'dzien') return isoDays(anchor, n);
  if (kind === 'tydzien') return isoDays(anchor, 7 * n);
  if (kind === 'rok') return `${Number(anchor.slice(0, 4)) + n}${anchor.slice(4)}`;
  return `${shiftMonth(anchor.slice(0, 7), n)}-01`;
}

// Wzorzec reguły z nazwy sprzedawcy: pierwsze słowo („ORLEN Stacja 1234” → „ORLEN”), żeby pasował do innych oddziałów.
export function rulePatternFor(merchant) {
  const word = String(merchant ?? '').trim().split(/[\s*#/,;:|]+/)[0].replace(/[^\p{L}\p{N}.&'-]/gu, '');
  return word.length >= 3 ? word : String(merchant ?? '').trim().slice(0, 40);
}

// ---------- Kopia zapasowa ----------
// Portfel GEM (np. IKE) jest w pamięci przeglądarki osobno niż dziennik. Kopia ma go w polu gemPortfolio, bo bez niego po
// zmianie telefonu zniknąłby stan IKE. Adresu i tokenu synchronizacji kopia nie zawiera.
export function backupData(fin, gemTxs = []) {
  const data = JSON.parse(JSON.stringify(fin));
  if (gemTxs.length) data.gemPortfolio = { transactions: JSON.parse(JSON.stringify(gemTxs)) };
  return data;
}

/** Odczyt kopii: { fin, docsData, gemTxs }. Starsze kopie nie mają portfela GEM (gemTxs jest wtedy puste). */
export function readBackup(data) {
  if (data?.version !== 1 || !Array.isArray(data.txs)) throw new Error('to nie jest kopia dziennika');
  const { docsData, gemPortfolio, ...fin } = data;
  return { fin: { ...emptyFinance(), ...fin }, docsData: docsData ?? {}, gemTxs: Array.isArray(gemPortfolio?.transactions) ? gemPortfolio.transactions : [] };
}

export function shortcutCategoriesText(fin) {
  return [...fin.categories.filter((c) => c.kind === 'wydatek' && !c.archived).map((c) => c.name), 'Pomiń'].join('\n');
}

/** Ile razy w ostatnich 90 dniach użyto przy wydatkach (albo przychodach: type) kategorii lub konta (pole field): Map id → liczba. */
export function recentUse(fin, field, date = localToday(), type = 'wydatek') {
  const n = new Map();
  for (const t of liveTx(fin)) if (t.type === type && t[field] && t.date <= date && daysBetween(t.date, date) <= 90) n.set(t[field], (n.get(t[field]) ?? 0) + 1);
  return n;
}

/** Kategorie do wyboru (kind: wydatek albo przychod): najczęściej używane na początku, reszta w kolejności z ustawień. */
export function pickCategories(fin, kind, selected = null, date = localToday()) {
  const used = recentUse(fin, 'categoryId', date, kind);
  const list = fin.categories.filter((c) => c.kind === kind && (!c.archived || c.id === selected));
  return list.sort((a, b) => (used.get(b.id) ?? 0) - (used.get(a.id) ?? 0));
}

/** Kategorie wydatków do listy w widżecie, po jednej w wierszu – najczęściej używane na początku. */
export function widgetCategoriesText(fin, date = localToday()) {
  return pickCategories(fin, 'wydatek', null, date).map((c) => fileField(c.name)).join('\n');
}

// ---------- Majątek: historia, struktura, skąd przyrost i prognoza ----------
// Zakładka „Majątek”: jak majątek zmieniał się miesiąc po miesiącu (gotówka, inwestycje, długi), z czego wziął się
// przyrost (pieniądze odłożone z dochodów, wynik inwestycji), jak jest zbudowany i dokąd zmierza przy obecnych
// nawykach. Prognoza to prosty, jawny model – nie obietnica: te same założenia widać i można je zmienić w aplikacji.
const FUND_ASSET_PREFIX = 'INGTFI:';
/** Konto inwestycyjne (albo inne konto z aktywami): jego wartość to wolna gotówka plus pozycje. */
export const isInvAccount = (a) => !isLoan(a) && (a?.type === 'inwestycje' || (a?.lots?.length ?? 0) > 0);
const inWorth = (a) => !a.archived && !a.excludeFromTotal;

/**
 * Majątek w dniu `date` z podziałem: gotówka (dodatnie salda zwykłych kont), inwestycje (całe konta inwestycyjne,
 * np. IKE: pozycje i wolne środki, które czekają na zakupy) i długi (kredyty, karty, debety).
 * Do pokazania osobno: idle – wolne środki na kontach inwestycyjnych (część `investments`), lent – pieniądze pożyczone
 * komuś (należności, część `cash`).
 */
export function wealthAt(fin, market, date, bal = balances(fin, date)) {
  const out = { date, worth: 0, cash: 0, investments: 0, debt: 0, loanDebt: 0, cardDebt: 0, invTotal: 0, idle: 0, lent: 0, missing: [] };
  for (const a of fin.accounts) {
    if (!inWorth(a)) continue;
    const w = accountWorth(fin, a, market, date, bal[a.id]);
    if (!w) {
      out.missing.push(a.name);
      continue;
    }
    const owed = Math.max(0, -w.cashPLN);
    const cash = Math.max(0, w.cashPLN);
    const inv = isInvAccount(a);
    if (inv) out.idle += cash;
    else out.cash += cash;
    if (isLent(a)) out.lent += cash;
    out.investments += w.investments + (inv ? cash : 0);
    out.debt += owed;
    if (isLoan(a)) out.loanDebt += owed;
    else if (isCard(a)) out.cardDebt += owed;
    if (inv) out.invTotal += w.total;
  }
  out.worth = out.cash + out.investments - out.debt;
  return out;
}

/**
 * Korekty sald, które zastępują zapomniane operacje: ujemna to najpewniej niezapisany wydatek, dodatnia – przychód.
 * Tylko zwykłe konta w majątku, bo na inwestycyjnym korekta to zmiana wyceny albo zakup aktywów. Pierwszy tydzień
 * konta się nie liczy: wtedy ustawia się saldo początkowe.
 */
function forgottenTx(fin) {
  const daily = new Set(fin.accounts.filter((a) => !a.excludeFromTotal && !isInvAccount(a) && !isLoan(a) && !isLent(a)).map((a) => a.id));
  const live = liveTx(fin).filter((t) => t.date);
  const first = new Map();
  for (const t of live) for (const id of [t.accountId, t.toAccountId]) if (id && !(first.get(id) <= t.date)) first.set(id, t.date);
  return new Set(live.filter((t) => t.type === 'korekta' && daily.has(t.accountId) && daysBetween(first.get(t.accountId), t.date) >= 7));
}

/**
 * Przepływy w każdym miesiącu (w złotych): przychody, wydatki, zapomniane operacje, które widać po korektach sald
 * (corrections, zwykle ze znakiem minus), pieniądze przeniesione na konta inwestycyjne
 * (invTransfers), przychody i wydatki zapisane na kontach inwestycyjnych (invFlows), wpłaty spoza budżetu (external),
 * koszty kredytów zapisane z harmonogramu (loanCost) i spłacony kapitał (loanPrincipal).
 * Konta poza majątkiem (np. PPE, którego nie wliczasz): ich przychodów i wydatków tu nie ma, bo nie zmieniają majątku,
 * a przelew na takie konto zmniejsza majątek jak wydatek (outside; przelew z powrotem – ze znakiem minus).
 */
export function monthFlows(fin, market = null, upTo = '9999-12-31') {
  const forgotten = forgottenTx(fin);
  const kind = new Map(fin.accounts.map((a) => [a.id, { inv: isInvAccount(a) && inWorth(a), loan: isLoan(a), out: Boolean(a.excludeFromTotal) }]));
  const flows = new Map();
  const at = (month) => flows.get(month) ?? flows.set(month, { month, income: 0, expense: 0, corrections: 0, outside: 0, invTransfers: 0, invFlows: 0, external: 0, loanCost: 0, loanPrincipal: 0 }).get(month);
  for (const t of liveTx(fin)) {
    if (!t.date || t.date > upTo) continue;
    const f = at(t.date.slice(0, 7));
    const from = kind.get(t.accountId);
    if (isFlow(t)) {
      if (from?.out) continue;
      const sign = t.type === 'przychod' ? 1 : -1;
      if (sign > 0) f.income += t.amount;
      else f.expense += t.amount;
      if (from?.inv) f.invFlows += sign * t.amount;
      if (t.type === 'wydatek' && t.source === 'kredyt') f.loanCost += t.amount;
    } else if (t.type === 'przelew') {
      const to = kind.get(t.toAccountId);
      if (to?.inv && !from?.inv) f.invTransfers += t.amount;
      if (from?.inv && !to?.inv) f.invTransfers -= t.amount;
      if (Boolean(from?.out) !== Boolean(to?.out)) f.outside += to?.out ? t.amount : -t.amount;
      if (to?.loan) f.loanPrincipal += t.amount;
    } else if (forgotten.has(t)) f.corrections += t.amount;
  }
  // Pieniądze spoza budżetu: wpłaty do planów „spoza aplikacji” (np. składka pracodawcy do PPE) oraz pozycje dopisane
  // bez rozliczenia z gotówką (np. kupione, zanim powstał dziennik) – w dniu zakupu, po cenie zakupu.
  for (const a of fin.accounts) {
    if (!inWorth(a)) continue;
    const cur = a.currency || 'PLN';
    for (const p of a.plans ?? []) {
      for (const e of p.log ?? []) {
        if (e.fromId !== PLAN_EXTERNAL || !e.date || e.date > upTo) continue;
        at(e.date.slice(0, 7)).external += convert(market, e.amount, cur, 'PLN', e.date) ?? e.amount;
      }
    }
    for (const l of a.lots ?? []) {
      if (l.planId || l.since || !l.date || l.date > upTo) continue;
      const cost = lotCost(market, l).costPLN;
      if (cost !== null) at(l.date.slice(0, 7)).external += cost;
    }
  }
  return flows;
}

/** Wydatki w zwykłym miesiącu (razem z niezapisanymi): z historii, a gdy jej nie ma – ze stałych pozycji. */
function monthlySpending(fin, market, today, stats) {
  return stats.n ? stats.avgSpending : recurringMonthly(fin, market, today).wydatek;
}

/**
 * Historia majątku miesiąc po miesiącu (ostatni punkt to dziś): wartość, gotówka, inwestycje, długi oraz przepływy
 * miesiąca. invIn – pieniądze, które trafiły na konta inwestycyjne (przelewy, wpłaty spoza budżetu, przychody
 * i wydatki na tych kontach); reszta zmiany wartości tych kont to wynik inwestycji.
 */
export function worthSeries(fin, market, { today, months = 0 } = {}) {
  const dates = [...liveTx(fin).map((t) => t.date), ...fin.accounts.flatMap((a) => (a.lots ?? []).map((l) => l.date))].filter((d) => d && d <= today);
  if (!dates.length) return [];
  let start = dates.reduce((m, d) => (d < m ? d : m)).slice(0, 7);
  if (months) {
    const cut = shiftMonth(today.slice(0, 7), -(months - 1));
    if (cut > start) start = cut;
  }
  const flows = monthFlows(fin, market, today);
  const points = [];
  for (let m = start; m <= today.slice(0, 7); m = shiftMonth(m, 1)) {
    const end = monthBounds(m).to;
    const date = end < today ? end : today;
    const w = wealthAt(fin, market, date);
    const f = flows.get(m) ?? { income: 0, expense: 0, corrections: 0, outside: 0, invTransfers: 0, invFlows: 0, external: 0, loanCost: 0 };
    points.push({
      month: m,
      date,
      worth: w.worth,
      cash: w.cash,
      investments: w.investments,
      debt: w.debt,
      loanDebt: w.loanDebt,
      invTotal: w.invTotal,
      income: f.income,
      expense: f.expense,
      corrections: f.corrections,
      outside: f.outside,
      saved: f.income - f.expense + f.corrections - f.outside,
      external: f.external,
      invested: f.invTransfers,
      invIn: f.invTransfers + f.invFlows + f.external,
      loanCost: f.loanCost,
    });
  }
  return points;
}

/**
 * Skąd wzięła się zmiana majątku między pierwszym a ostatnim punktem: odłożone z dochodów (przychody − wydatki,
 * także te niezapisane, które widać po korektach sald, − przelewy na konta poza majątkiem), wpłaty spoza budżetu
 * (np. pracodawca do PPE), wynik inwestycji i pozostałe (korekty na kontach inwestycyjnych, kursy walut).
 */
export function wealthChange(points, { gainAt = null } = {}) {
  if (!points || points.length < 2) return null;
  const first = points[0];
  const last = points[points.length - 1];
  const later = points.slice(1);
  const sum = (k) => later.reduce((s, p) => s + p[k], 0);
  const change = last.worth - first.worth;
  const saved = sum('saved');
  const external = sum('external');
  const corrections = sum('corrections');
  // gainAt(data) – zysk z pozycji w dniu (z dailyWealth): wynik inwestycji to jego zmiana, a korekty sald na kontach
  // inwestycyjnych trafiają do „pozostałych”. Bez niego: zmiana wartości kont inwestycyjnych poza wpłatami.
  const invGain = gainAt ? gainAt(last.date) - gainAt(first.date) : last.invTotal - first.invTotal - sum('invIn');
  return { from: first.date, to: last.date, months: later.length, change, saved, corrections, external, invGain, other: change - saved - external - invGain, income: sum('income'), expense: sum('expense'), outside: sum('outside') };
}

// Wolna gotówka z punktu historii. Ujemna (zakup przed zapisaną wpłatą) to nie dług – pomniejsza wartość ETF-ów.
const gemCash = (p) => Math.max(0, p[3] ?? 0);
// Rachunek GEM w dniu: [data, razem, wpłacone, wolna gotówka] albo null (przed pierwszym wpisem). Historia jest z każdego
// dnia (daily), a w skrócie zapisanym przez starszą wersję – z końca miesięcy (wtedy ostatni tydzień to bieżąca wycena).
function gemPointAt(g, date) {
  if (date >= (g.daily ? g.date : isoDays(g.date, -7))) return [date, g.value, g.invested, g.cash];
  return g.history?.length && date >= g.history[0][0] ? pairAt(g.history, date) : null;
}

// Co składa się na inwestycje w majątku: pozycje z wyceną z rynku (lots), rachunki wyceniane w portfelu GEM (gems)
// i aktywa z wyceną ręczną, np. mieszkanie (manual).
function investPositions(fin, market, today) {
  const out = { lots: [], gems: [], manual: [] };
  for (const a of fin.accounts) {
    if (!inWorth(a) || isLoan(a)) continue;
    const g = a.gemValuation && a.gemAccount ? market?.gemValues?.[a.gemAccount] : null;
    if (g && Number.isFinite(g.value)) out.gems.push({ a, g });
    else for (const l of a.lots ?? []) if (l.asset && l.qty > 0 && l.date && l.date <= today) (l.asset === 'manual' ? out.manual : out.lots).push(l);
  }
  return out;
}

/**
 * Majątek dzień po dniu – do wykresu „majątek całkowity i zarobiony” i dziennej analizy. Dla każdego dnia:
 * worth – majątek netto; gain – zysk z inwestycji: wartość pozycji minus koszt zakupu plus wypłacone odsetki (także
 * z pozycji już sprzedanych – zysk zrealizowany), portfel GEM: wartość minus wpłaty; earned – majątek zarobiony, czyli
 * bez zysku z inwestycji (z pracy, oszczędności i wpłat); value – wartość inwestycji: całe konta inwestycyjne, z wolnymi
 * środkami (jak w wealthAt); invested – wpłacone na nie pieniądze, czyli wartość bez zysku (wpłaty minus wypłaty).
 * Pozycje liczą się tak jak w majątku: od zakupu albo od dnia dopisania z rozliczeniem gotówki. Aktywa z wyceną ręczną
 * (np. mieszkanie) nie są tu inwestycjami. from – punkty dopiero od tego dnia (np. sam dzisiejszy).
 */
export function dailyWealth(fin, market, { today, from = '' }) {
  const live = liveTx(fin)
    .filter((t) => t.date && t.date <= today)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const { lots, gems, manual } = investPositions(fin, market, today);
  const starts = [live[0]?.date, ...lots.map((l) => l.date), ...gems.map(({ g }) => g.history?.[0]?.[0] ?? g.date)].filter((d) => d && d <= today);
  if (!starts.length) return [];
  const start = starts.reduce((m, d) => (d < m ? d : m));
  // Salda liczone przyrostowo (tak jak balances): saldo początkowe i operacje od daty salda początkowego.
  const bal = Object.fromEntries(fin.accounts.map((a) => [a.id, Number(a.openingBalance) || 0]));
  const open = Object.fromEntries(fin.accounts.map((a) => [a.id, a.openingDate ?? '0000-00-00']));
  const apply = (t) => {
    if (t.accountId in bal && t.date >= open[t.accountId]) bal[t.accountId] += (t.type === 'przychod' || t.type === 'korekta' ? 1 : -1) * (t.accountAmount ?? t.amount);
    if (t.type === 'przelew' && t.toAccountId in bal && t.date >= open[t.toAccountId]) bal[t.toAccountId] += t.toAmount ?? t.amount;
  };
  const cost = new Map(lots.map((l) => [l.id, lotCost(market, l).costPLN]));
  // Pozycja dopisana z rozliczeniem gotówki (since): wcześniej jej wartość – razem z zyskiem – była w saldzie konta.
  // Ten zysk (z dnia dopisania) liczy się od początku, żeby majątek zarobiony nie spadał w dniu dopisania pozycji.
  const hidden = new Map();
  for (const l of lots) {
    const c = cost.get(l.id);
    const r = l.since ? rateOn(market, lotCurrency(market, l), l.since) : null;
    if (c !== null && r !== null) hidden.set(l.id, l.qty * lotPrice(market, l, l.since) * r + lotIncome(market, l, l.since) - c);
  }
  const out = [];
  let i = 0;
  for (let d = from > start ? from : start; d <= today; d = isoDays(d, 1)) {
    while (i < live.length && live[i].date <= d) apply(live[i++]);
    const w = wealthAt(fin, market, d, bal);
    let gain = 0;
    for (const l of lots) {
      const c = cost.get(l.id);
      const rate = rateOn(market, lotCurrency(market, l), d);
      if (c === null || rate === null) continue;
      if ((l.since && l.since > l.date ? l.since : l.date) > d) {
        gain += hidden.get(l.id) ?? 0;
        continue;
      }
      const close = lotEnd(l);
      if (close && d >= close) gain += l.qty * lotExitPrice(market, l, close) * (rateOn(market, lotCurrency(market, l), close) ?? rate) + lotIncome(market, l, close) - c;
      else gain += l.qty * lotPrice(market, l, d) * rate + lotIncome(market, l, d) - c;
    }
    for (const { a, g } of gems) {
      const p = gemPointAt(g, d);
      // Starsza historia portfela GEM nie ma wpłat – wtedy to suma przelewów na konto.
      if (p) gain += p[1] - (Number.isFinite(p[2]) ? p[2] : bal[a.id]);
    }
    const value = manual.reduce((s, l) => s - (lotValuePLN(market, l, d) ?? 0), w.investments);
    out.push({ date: d, worth: w.worth, gain, earned: w.worth - gain, value, invested: value - gain });
  }
  return out;
}

/**
 * Do którego dnia brakuje notowań albo kursu waluty którejś pozycji – do tego dnia jej wartość jest równa cenie zakupu.
 * null, gdy są od dnia zakupu. Obligacje wyceniają się bez notowań.
 */
export function missingQuotesUntil(fin, market, { today }) {
  let until = null;
  for (const l of investPositions(fin, market, today).lots) {
    if (isBondLot(l)) continue;
    const a = market?.assets?.[l.asset];
    const cur = lotCurrency(market, l);
    const from = [a?.series?.[0]?.[0], a?.quotes?.[0]?.[0]].filter(Boolean).sort()[0];
    const fx = cur === 'PLN' ? null : market?.fx?.[cur]?.[0]?.[0];
    const known = [from, fx].filter(Boolean).sort().at(-1);
    if (from && known > l.date && (!until || known > until)) until = known;
  }
  return until;
}

/** Rodzaj aktywa pozycji – do struktury majątku i założeń prognozy. */
export function lotClass(lot) {
  if (!lot?.asset || lot.asset === 'manual') return 'reczne';
  if (isBondLot(lot)) return 'obligacje';
  if (isGoldLot(lot)) return 'zloto';
  if (isCryptoLot(lot)) return 'krypto';
  if (lot.asset.startsWith(FUND_ASSET_PREFIX)) return 'fundusze';
  return 'akcje';
}
export const ASSET_CLASSES = {
  konta: 'Konta bankowe',
  oszczednosci: 'Oszczędności',
  gotowka: 'Gotówka',
  broker: 'Wolne środki na inwestycje',
  pozyczki: 'Pożyczone innym',
  inne: 'Inne konta',
  akcje: 'Akcje i ETF-y',
  gem: 'Portfel GEM',
  fundusze: 'Fundusze inwestycyjne',
  obligacje: 'Obligacje skarbowe',
  zloto: 'Złoto',
  krypto: 'Kryptowaluty',
  reczne: 'Inne aktywa',
  karty: 'Karty kredytowe',
  kredyty: 'Kredyty i pożyczki',
  debet: 'Debet na kontach',
};
const CASH_CLASS = { bank: 'konta', oszczednosci: 'oszczednosci', gotowka: 'gotowka', inwestycje: 'broker', pozyczka: 'pozyczki' };

/**
 * Z czego składa się majątek w dniu `date`: aktywa i długi według rodzaju (posortowane malejąco), suma aktywów,
 * długów, majątek netto i płynne pieniądze (konta, oszczędności, gotówka).
 */
export function wealthStructure(fin, market, date, bal = balances(fin, date)) {
  const sums = new Map();
  const add = (key, v) => v && sums.set(key, (sums.get(key) ?? 0) + v);
  for (const a of fin.accounts) {
    if (!inWorth(a)) continue;
    const w = accountWorth(fin, a, market, date, bal[a.id]);
    if (!w) continue;
    if (w.cashPLN >= 0) add(CASH_CLASS[a.type] ?? 'inne', w.cashPLN);
    else add(isLoan(a) ? 'kredyty' : isCard(a) ? 'karty' : 'debet', w.cashPLN);
    if (w.gem) add('gem', w.investments);
    else for (const l of a.lots ?? []) add(lotClass(l), lotValuePLN(market, l, date) ?? 0);
  }
  const items = [...sums].map(([key, value]) => ({ key, label: ASSET_CLASSES[key] ?? key, value, debt: value < 0 }));
  const assets = items.filter((i) => !i.debt).sort((x, y) => y.value - x.value);
  const debts = items.filter((i) => i.debt).sort((x, y) => x.value - y.value);
  const total = assets.reduce((s, i) => s + i.value, 0);
  const owed = -debts.reduce((s, i) => s + i.value, 0);
  for (const i of assets) i.share = total > 0 ? i.value / total : 0;
  return { assets, debts, total, owed, net: total - owed, liquid: (sums.get('konta') ?? 0) + (sums.get('oszczednosci') ?? 0) + (sums.get('gotowka') ?? 0) };
}

/**
 * Nawyki z ostatnich pełnych miesięcy: średnie przychody, wydatki, odkładana kwota, stopa oszczędności, korekty sald
 * (corrections – zwykle niezapisane wydatki, więc zmniejszają odkładaną kwotę), wydatki razem z nimi (avgSpending),
 * ile co miesiąc trafia na inwestycje (invested – z własnych pieniędzy, external – spoza budżetu), średni koszt kredytów i rozrzut
 * odkładanej kwoty (sd). Bez bieżącego miesiąca (jeszcze trwa – np. wypłata może dopiero wpłynąć) i bez miesiąca,
 * w którym dziennik się zaczyna, jeśli nie od 1. dnia (partial – wtedy, gdy wypadłby w liczonym okresie).
 */
export function savingsStats(fin, market, { today, months = 12 } = {}) {
  const flows = monthFlows(fin, market, today);
  const cur = today.slice(0, 7);
  const { start, firstFull, partial } = flowStart(fin);
  const list = [];
  if (firstFull) {
    for (let m = shiftMonth(cur, -1), i = 0; m >= firstFull && i < months; m = shiftMonth(m, -1), i++) {
      const f = flows.get(m) ?? { income: 0, expense: 0, corrections: 0, outside: 0, invTransfers: 0, external: 0, loanCost: 0 };
      const saved = f.income - f.expense + f.corrections - f.outside;
      list.unshift({ month: m, income: f.income, expense: f.expense, corrections: f.corrections, outside: f.outside, saved, rate: f.income > 0 ? saved / f.income : null, invested: f.invTransfers, external: f.external, loanCost: f.loanCost });
    }
  }
  const n = list.length;
  const avg = (k) => (n ? list.reduce((s, x) => s + x[k], 0) / n : 0);
  const avgSaved = avg('saved');
  const income = list.reduce((s, x) => s + x.income, 0);
  const sd = n > 1 ? Math.sqrt(list.reduce((s, x) => s + (x.saved - avgSaved) ** 2, 0) / (n - 1)) : 0;
  const skipped = partial && partial < cur && n < months ? partial : null;
  const avgExpense = avg('expense');
  const avgCorrections = avg('corrections');
  return { months: list, n, avgIncome: avg('income'), avgExpense, avgCorrections, avgSpending: avgExpense + Math.max(0, -avgCorrections), avgSaved, rate: income > 0 ? (avgSaved * n) / income : null, sd, avgOutside: avg('outside'), avgInvested: avg('invested'), avgExternal: avg('external'), avgLoanCost: avg('loanCost'), start, partial: skipped, current: cur };
}

// Długoterminowe założenia: oczekiwany zysk roczny (%, nominalnie) i typowy rozrzut wyniku (punkty procentowe).
// Akcje świata dawały historycznie ok. 5% rocznie ponad inflację, obligacje indeksowane – inflację plus marżę,
// złoto – niewiele ponad inflację. Krótka historia własnego portfela nie jest wiarygodną prognozą, dlatego domyślnie
// liczy się skład portfela, a nie jego ostatni wynik. Każde założenie można zmienić w aplikacji.
export const RETURN_ASSUMPTIONS = { akcje: [7, 3], gem: [7, 3], fundusze: [6, 2.5], krypto: [7, 12], obligacje: [null, 0.75], zloto: [null, 2.5], reczne: [null, 1.5] };
export const DEFAULT_INFLATION = 3;

/** Oczekiwany zysk roczny pozycji (%): obligacje według swoich zasad, złoto inflacja + 1,5 pp, inne aktywa – inflacja. */
function expectedReturn(lot, cls, market, date, inflationPct) {
  if (cls === 'obligacje') {
    const t = BOND_TYPES[lot.bond?.type];
    if (!t) return inflationPct;
    if (t.kind === 'inflacja') return inflationPct + (Number(lot.bond.margin) || 0);
    if (t.kind === 'nbp') return (market?.bonds?.ref?.at(-1)?.[1] ?? inflationPct) + (Number(lot.bond.margin) || 0);
    return Number(lot.bond.rate1) || inflationPct;
  }
  if (cls === 'zloto') return inflationPct + 1.5;
  if (cls === 'reczne') return inflationPct;
  return RETURN_ASSUMPTIONS[cls]?.[0] ?? 6;
}

/** Skład inwestycji z oczekiwanym zyskiem: [{ key, label, value, share, ret, spread }] oraz średnia ważona. */
export function investmentMix(fin, market, date, inflationPct = DEFAULT_INFLATION) {
  const by = new Map();
  const add = (key, value, ret) => {
    if (!(value > 0)) return;
    const x = by.get(key) ?? { key, label: ASSET_CLASSES[key] ?? key, value: 0, weighted: 0, spread: RETURN_ASSUMPTIONS[key]?.[1] ?? 2 };
    x.value += value;
    x.weighted += value * ret;
    by.set(key, x);
  };
  const bal = balances(fin, date);
  for (const a of fin.accounts) {
    if (!inWorth(a)) continue;
    const w = accountWorth(fin, a, market, date, bal[a.id]);
    if (!w) continue;
    if (w.gem) add('gem', w.investments, RETURN_ASSUMPTIONS.gem[0]);
    else {
      for (const l of a.lots ?? []) {
        const cls = lotClass(l);
        add(cls, lotValuePLN(market, l, date) ?? 0, expectedReturn(l, cls, market, date, inflationPct));
      }
    }
  }
  const total = [...by.values()].reduce((s, x) => s + x.value, 0);
  const items = [...by.values()].map((x) => ({ key: x.key, label: x.label, value: x.value, share: total > 0 ? x.value / total : 0, ret: x.weighted / x.value, spread: x.spread })).sort((x, y) => y.value - x.value);
  // Bez inwestycji: założenie dla przyszłych wpłat jak dla szerokiego portfela akcji i obligacji.
  const returnPct = total > 0 ? items.reduce((s, x) => s + x.share * x.ret, 0) : 6;
  const spread = total > 0 ? items.reduce((s, x) => s + x.share * x.spread, 0) : 2.5;
  return { items, total, returnPct: Math.round(returnPct * 10) / 10, spread: Math.round(spread * 10) / 10 };
}

/** Raty kredytów: pozycja 0 – reszta bieżącego miesiąca, potem kolejne miesiące; kapitał i koszt (odsetki, opłaty). */
export function loanOutlook(fin, market, today, months) {
  const out = Array.from({ length: months + 1 }, () => ({ principal: 0, cost: 0 }));
  const cur = today.slice(0, 7);
  const index = (month) => (Number(month.slice(0, 4)) - Number(cur.slice(0, 4))) * 12 + Number(month.slice(5, 7)) - Number(cur.slice(5, 7));
  for (const a of fin.accounts) {
    if (!isLoan(a) || !inWorth(a)) continue;
    const rate = rateOn(market, a.currency || 'PLN', today) ?? 1;
    const ins = Number(a.loan.insurance) || 0;
    for (const r of loanSchedule(a.loan)) {
      if (r.date <= today) continue;
      const i = index(r.date.slice(0, 7));
      if (i > months) break;
      const slot = out[i];
      if (r.kind === 'nadplata') slot.principal += r.overpay * rate;
      else {
        slot.principal += r.principal * rate;
        // Koszt odliczamy tylko dla kredytów, których raty trafiają do dziennika – tylko one są w historii wydatków.
        if (a.loan.autoPost) slot.cost += (r.interest + ins) * rate;
      }
    }
  }
  return out;
}

/**
 * Założenia prognozy wyprowadzone z historii i nawyków: ile co miesiąc zostaje (saved), ile z tego trafia na
 * inwestycje (invested), wpłaty spoza budżetu (external), koszt kredytów zawarty w historii (loanCost), oczekiwany
 * zysk inwestycji według składu portfela i rozrzut. basis: 'historia' (≥ 3 pełne miesiące), 'krotka' (1–2), 'stale'
 * (bez pełnego miesiąca: ze stałych pozycji i planów, które nie obejmują codziennych wydatków) albo 'brak'.
 */
export function forecastDefaults(fin, market, { today, inflationPct = DEFAULT_INFLATION } = {}) {
  const s = savingsStats(fin, market, { today, months: 12 });
  const mix = investmentMix(fin, market, today, inflationPct);
  let basis = s.n >= 3 ? 'historia' : s.n ? 'krotka' : 'brak';
  let saved = s.avgSaved;
  let invested = Math.max(0, s.avgInvested);
  let external = Math.max(0, s.avgExternal);
  let loanCost = s.avgLoanCost;
  if (!s.n) {
    const rec = recurringMonthly(fin, market, today, { worthOnly: true });
    if (rec.przychod > 0 || rec.wydatek > 0) {
      const next = loanOutlook(fin, market, today, 1)[1] ?? { cost: 0 };
      basis = 'stale';
      loanCost = next.cost;
      saved = rec.przychod - rec.wydatek - loanCost;
      invested = 0;
      external = 0;
      for (const a of fin.accounts) {
        if (!inWorth(a)) continue;
        for (const p of a.plans ?? []) {
          if (!p.recurring?.amount) continue;
          const pln = convert(market, p.recurring.amount, a.currency || 'PLN', 'PLN', today) ?? p.recurring.amount;
          if (p.recurring.fromId === PLAN_EXTERNAL) external += pln;
          else if (p.recurring.fromId !== a.id) invested += pln;
        }
      }
    }
  }
  // Niepewność odkładanej kwoty: im bardziej równe miesiące i dłuższa historia, tym węższy przedział (10–40%).
  const rel = s.n >= 4 && Math.abs(s.avgSaved) > 1 ? s.sd / Math.sqrt(s.n) / Math.abs(s.avgSaved) : 0.25;
  return { basis, n: s.n, saved: round2(saved), invested: round2(invested), external: round2(external), loanCost: round2(loanCost), savedSpread: Math.min(0.4, Math.max(0.1, rel)), returnPct: mix.returnPct, spread: mix.spread, inflationPct, mix, stats: s };
}

/**
 * Symulacja miesiąc po miesiącu (kwoty nominalne). Co miesiąc: inwestycje rosną o oczekiwany zysk, do gotówki trafia
 * odłożona kwota (bez kosztu kredytu z harmonogramu) minus kapitał raty, a zaplanowana część idzie na inwestycje –
 * tylko z gotówki ponad poduszkę finansową (reserve). put – ile zainwestowano, cut – czy mniej, niż zaplanowano.
 * Gdy pieniędzy brakuje, różnica jest pokrywana z inwestycji. Odkładane kwoty rosną
 * z inflacją (realnie się nie zmieniają). Dług maleje zgodnie z harmonogramami kredytów.
 */
export function simulateWealth({ cash, investments, debt, months, saved, invested = 0, external = 0, loanCost = 0, loans = [], returnPct = 0, inflationPct = 0, indexed = true, month0 = null, spends = [], reserve = 0 }) {
  const rm = (1 + returnPct / 100) ** (1 / 12) - 1;
  const out = [];
  let c = cash;
  let i = investments;
  let d = debt;
  // gain – suma przyszłych zysków z inwestycji od dziś (reszta przyrostu majątku to odłożone pieniądze).
  let gain = 0;
  // Jeden krok: wpływ do gotówki (bez kosztu kredytu), kapitał raty, wpłata na inwestycje i wpłata spoza budżetu.
  const step = (m, cashIn, loan, toInvest, fromOutside) => {
    const principal = Math.min(d, loan?.principal ?? 0);
    i += fromOutside;
    c += cashIn - (d > 0.005 ? loan?.cost ?? 0 : 0) - principal - (spends[m] ?? 0);
    d = Math.max(0, d - principal);
    const planned = Math.max(0, toInvest);
    let put = 0;
    if (c < 0) {
      const take = Math.min(i, -c);
      i -= take;
      c += take;
    } else {
      put = Math.min(planned, Math.max(0, c - reserve));
      i += put;
      c -= put;
    }
    out.push({ m, cash: c, investments: i, debt: d, worth: c + i - d, gain, put, cut: planned - put > 0.5 });
  };
  // Krok 0: do końca bieżącego miesiąca – to, co zwykle jeszcze wpływa i wypływa po tym dniu miesiąca.
  step(0, month0?.cashIn ?? 0, loans[0], month0?.invested ?? 0, month0?.external ?? 0);
  for (let m = 1; m <= months; m++) {
    const f = indexed ? (1 + inflationPct / 100) ** (m / 12) : 1;
    const g = i * rm;
    i += g;
    gain += g;
    step(m, (saved + loanCost) * f, loans[m], invested * f, external * f);
  }
  return out;
}

/**
 * Ile po `months` miesiącach daje dodatkowe `monthly` zł odkładane co miesiąc (kwota rośnie z inflacją, jak w prognozie):
 * zainwestowane albo trzymane w gotówce. Liczone osobno, bo w prognozie nadwyżka gotówki może i tak trafić na inwestycje.
 */
export function extraSaving(months, { monthly = 100, returnPct, inflationPct, invest }) {
  return simulateWealth({ cash: 0, investments: 0, debt: 0, months, saved: monthly, invested: invest ? monthly : 0, returnPct, inflationPct })[months].worth;
}

/**
 * Co zwykle dzieje się od dzisiejszego dnia miesiąca do jego końca (średnia z ostatnich pełnych miesięcy – tych samych
 * co w savingsStats): wpływ do gotówki bez kosztów kredytu (np. wypłata pod koniec miesiąca minus reszta wydatków),
 * pieniądze przenoszone na inwestycje i wpłaty spoza budżetu. Dzięki temu prognoza nie zależy od tego, czy otwierasz
 * ją przed wypłatą, czy po.
 */
export function monthRemainder(fin, market, today, months = 12) {
  const cur = today.slice(0, 7);
  const day = today.slice(8, 10);
  const { firstFull } = flowStart(fin);
  const from = !firstFull ? cur : shiftMonth(cur, -months) > firstFull ? shiftMonth(cur, -months) : firstFull;
  const n = from < cur ? monthDiff(from, cur) : 0;
  const out = { cashIn: 0, invested: 0, external: 0, n };
  if (!n) return out;
  const late = (date) => date.slice(0, 7) >= from && date.slice(0, 7) < cur && date.slice(8, 10) > day;
  const kind = new Map(fin.accounts.map((a) => [a.id, isInvAccount(a) && inWorth(a)]));
  const outside = new Set(fin.accounts.filter((a) => a.excludeFromTotal).map((a) => a.id));
  const forgotten = forgottenTx(fin);
  for (const t of liveTx(fin)) {
    if (!t.date || !late(t.date)) continue;
    if (forgotten.has(t)) out.cashIn += t.amount;
    if (isFlow(t)) {
      if (outside.has(t.accountId)) continue;
      if (!(t.type === 'wydatek' && t.source === 'kredyt')) out.cashIn += t.type === 'przychod' ? t.amount : -t.amount;
    } else if (t.type === 'przelew') {
      if (kind.get(t.toAccountId) && !kind.get(t.accountId)) out.invested += t.amount;
      if (kind.get(t.accountId) && !kind.get(t.toAccountId)) out.invested -= t.amount;
      if (outside.has(t.accountId) !== outside.has(t.toAccountId)) out.cashIn += outside.has(t.accountId) ? t.amount : -t.amount;
    }
  }
  for (const a of fin.accounts) {
    if (!inWorth(a)) continue;
    for (const p of a.plans ?? []) for (const e of p.log ?? []) if (e.fromId === PLAN_EXTERNAL && e.date && late(e.date)) out.external += convert(market, e.amount, a.currency || 'PLN', 'PLN', e.date) ?? e.amount;
  }
  out.cashIn /= n;
  out.invested = Math.max(0, out.invested / n);
  out.external /= n;
  return out;
}

/**
 * Prognoza majątku: wariant bazowy oraz ostrożny i optymistyczny (mniej/więcej odkładanych pieniędzy i niższy/wyższy
 * zysk z inwestycji). Parametry z `overrides` zastępują założenia wyprowadzone z historii.
 * Zwraca też punkt startowy i miesiące prognozy (koniec każdego miesiąca), poduszkę, która zostaje w gotówce
 * (cushion – 3 miesiące wydatków; liquid – pieniądze pod ręką: konta, oszczędności i gotówka, bez wolnych środków
 * na rachunkach inwestycyjnych; reserve – mniejsza z tych kwot), ile co miesiąc zostaje po racie kredytu (free) i od
 * którego miesiąca nie starcza na zaplanowane inwestowanie (cutAt; −1, gdy starcza).
 */
export function wealthForecast(fin, market, { today, months = 120, overrides = {} } = {}) {
  const num = (v, fallback) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : fallback);
  const inflationPct = num(overrides.inflationPct, DEFAULT_INFLATION);
  const defaults = forecastDefaults(fin, market, { today, inflationPct });
  const params = { saved: num(overrides.saved, defaults.saved), invested: Math.max(0, num(overrides.invested, defaults.invested)), external: defaults.external, returnPct: num(overrides.returnPct, defaults.returnPct), inflationPct };
  const now = wealthAt(fin, market, today);
  const start = { cash: now.worth - now.investments + now.loanDebt, investments: now.investments, debt: now.loanDebt };
  const loans = loanOutlook(fin, market, today, months);
  const cur = today.slice(0, 7);
  // Reszta bieżącego miesiąca: typowy wpływ po tym dniu miesiąca; zmiana założenia o odkładanej kwocie przesuwa go
  // proporcjonalnie do tego, ile miesiąca zostało.
  const rest = defaults.basis === 'historia' || defaults.basis === 'krotka' ? monthRemainder(fin, market, today) : null;
  const spends = overrides.goals === false ? [] : goalSpends(fin, today, months, inflationPct);
  const cushion = 3 * monthlySpending(fin, market, today, defaults.stats);
  const { liquid } = wealthStructure(fin, market, today);
  const reserve = Math.max(0, Math.min(start.cash, liquid, cushion));
  const free = params.saved + (start.debt > 0.005 ? defaults.loanCost - (loans[1]?.cost ?? 0) - (loans[1]?.principal ?? 0) : 0);
  const left = 1 - Number(today.slice(8, 10)) / Number(monthBounds(cur).to.slice(8, 10));
  const run = (k) => {
    const saved = params.saved + k * Math.abs(params.saved) * defaults.savedSpread;
    return simulateWealth({
      ...start,
      months,
      loans,
      loanCost: defaults.loanCost,
      external: params.external,
      invested: params.invested,
      inflationPct,
      saved,
      returnPct: params.returnPct + k * defaults.spread,
      month0: rest?.n ? { cashIn: rest.cashIn + (saved - defaults.saved) * left, invested: Math.min(rest.invested, params.invested), external: rest.external } : null,
      spends,
      reserve,
    });
  };
  const base = run(0);
  const cutAt = params.invested > free + 0.5 ? base.findIndex((p) => p.m > 0 && p.cut) : -1;
  // Pozycja 0 – koniec bieżącego miesiąca, potem koniec każdego kolejnego (pozycja 12 to „za rok”).
  const dates = Array.from({ length: months + 1 }, (_, i) => monthBounds(shiftMonth(cur, i)).to);
  return { today, now, start, params, defaults, rest, dates, spends, cushion, liquid, reserve, free, cutAt, base, low: run(-1), high: run(1) };
}

// ---------- Cele finansowe: ile odkładać, gdzie trzymać pieniądze i ile dalej inwestować ----------
// Cel: { id, name, icon, amount – dzisiejsza cena (zł), date – termin zakupu, accountId – osobne konto na cel albo
// saved – już odłożona kwota, inflate – cena rośnie z inflacją (domyślnie tak) }. Plan liczy się z Twoich średnich
// z pełnych miesięcy (forecastDefaults), poduszki finansowej i bieżącej oferty obligacji skarbowych. To sugestie –
// prosty, jawny model, a nie porada inwestycyjna.
export const GOAL_ICONS = ['🚗', '🏠', '✈️', '💍', '🎓', '🛋️', '💻', '👶', '🎯'];
const GOAL_TAX = 0.19; // podatek od odsetek i zysków kapitałowych

/** Cena celu w miesiącu zakupu: dzisiejsza kwota powiększona o inflację (gdy cel ją uwzględnia). */
export function goalTarget(goal, months, inflationPct = DEFAULT_INFLATION) {
  return goal.inflate === false ? goal.amount : goal.amount * (1 + inflationPct / 100) ** (Math.max(0, months) / 12);
}

/** Ile odkładać co miesiąc przez n miesięcy (przy rocznym zysku ratePct po podatku), żeby z `saved` dojść do `target`. */
export function goalMonthly(target, saved, n, ratePct = 0) {
  const months = Math.max(1, n);
  const r = (1 + ratePct / 100) ** (1 / 12) - 1;
  const gap = target - saved * (1 + r) ** months;
  if (gap <= 0) return 0;
  return r > 1e-9 ? (gap * r) / ((1 + r) ** months - 1) : gap / months;
}

/** Po ilu miesiącach uzbiera się na cel przy wpłacie `monthly` (cena rośnie z inflacją); null, gdy dłużej niż 30 lat. */
export function goalMonthsNeeded(goal, saved, monthly, ratePct, inflationPct = DEFAULT_INFLATION) {
  for (let m = 1; m <= 360; m++) if (goalMonthly(goalTarget(goal, m, inflationPct), saved, m, ratePct) <= monthly + 0.005) return m;
  return null;
}

/**
 * Gdzie trzymać pieniądze na cel – według czasu do zakupu. Im bliżej terminu, tym ważniejsze bezpieczeństwo niż zysk:
 * do roku konto oszczędnościowe i obligacje roczne, do 2–3 lat obligacje 2- i 3-letnie, dłużej obligacje indeksowane
 * inflacją i część w akcjach (ETF), którą 2–3 lata przed zakupem przenosisz do bezpiecznych aktywów. Oprocentowanie
 * obligacji z bieżącej oferty (market.bonds), akcje 7% rocznie; ratePct – zakładany zysk roczny po podatku 19%.
 */
export function goalVehicle(months, market, inflationPct = DEFAULT_INFLATION) {
  const bonds = market?.bonds;
  const offer = (type) => {
    const id = (bonds?.offer ?? []).find((x) => x.startsWith(type));
    return id && bonds.series?.[id] ? { id, ...bonds.series[id] } : null;
  };
  const ref = bonds?.ref?.at(-1)?.[1] ?? inflationPct;
  const pc = (x) => String(Math.round(x * 100) / 100).replace('.', ',');
  let eqShare = 0;
  let key;
  let safe; // zysk brutto bezpiecznej części (% rocznie)
  let where;
  if (months <= 3) {
    key = 'konto';
    safe = Math.max(1, ref - 1);
    where = 'konto oszczędnościowe albo lokata – pieniądze dostępne od ręki';
  } else if (months <= 12) {
    const b = offer('ROR');
    key = 'ror';
    safe = b?.rate1 ?? Math.max(1, ref - 0.5);
    where = `${b ? `obligacje roczne ROR (${pc(safe)}%, ${b.id}; stopa NBP + marża, odsetki co miesiąc)` : 'obligacje roczne ROR'} albo konto oszczędnościowe`;
  } else if (months <= 24) {
    const b = offer('DOR');
    key = 'dor';
    safe = b?.rate1 ?? ref;
    where = `obligacje 2-letnie DOR${b ? ` (${pc(safe)}%, ${b.id})` : ''}, a w ostatnim roku przed zakupem – ROR albo konto oszczędnościowe`;
  } else if (months <= 36) {
    const b = offer('TOS');
    key = 'tos';
    safe = b?.rate1 ?? ref;
    where = `obligacje 3-letnie TOS ze stałym oprocentowaniem${b ? ` (${pc(safe)}%, ${b.id})` : ''}, a bliżej terminu krótsze: DOR, ROR albo konto oszczędnościowe`;
  } else {
    const b = offer(months <= 60 ? 'COI' : 'EDO');
    key = months <= 60 ? 'coi' : 'edo';
    safe = inflationPct + (b?.margin ?? 1.5);
    eqShare = months <= 60 ? 0.2 : months <= 96 ? 0.4 : 0.6;
    where = `${months <= 60 ? 'obligacje 4-letnie COI' : 'obligacje 10-letnie EDO'} (inflacja + ${pc(b?.margin ?? 1.5)} pkt proc.${b ? `, ${b.id}` : ''}) i do ${Math.round(eqShare * 100)}% w funduszach akcji (ETF); na 2–3 lata przed zakupem przenieś część akcyjną do obligacji albo na konto oszczędnościowe`;
  }
  const ratePct = (eqShare * RETURN_ASSUMPTIONS.akcje[0] + (1 - eqShare) * safe) * (1 - GOAL_TAX);
  return { key, eqShare, safePct: safe, ratePct: Math.round(ratePct * 100) / 100, where };
}

/**
 * Plan dla wszystkich celów (od najbliższego): dla każdego – cena w dniu zakupu, ile już jest, ile odkładać co miesiąc
 * (z zyskiem lokat albo obligacji i bez niego), jednorazowa wpłata z gotówki ponad 6 miesięcy wydatków, gdzie trzymać
 * pieniądze, a gdy nie starcza – kiedy uzbiera się przy możliwej kwocie. Do tego podział miesięcznej nadwyżki:
 * najpierw poduszka finansowa do 3 miesięcy wydatków, potem cele, a reszta na inwestycje.
 */
export function goalPlan(fin, market, { today, inflationPct = DEFAULT_INFLATION } = {}) {
  const goals = (fin.goals ?? []).filter((g) => g && g.amount > 0 && /^\d{4}-\d{2}-\d{2}$/.test(g.date ?? '')).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const d = forecastDefaults(fin, market, { today, inflationPct });
  const s = d.stats;
  const surplus = Math.max(0, d.saved);
  const monthlyExpense = monthlySpending(fin, market, today, s);
  const bal = balances(fin, today);
  const st = wealthStructure(fin, market, today, bal);
  const liquidTypes = ['bank', 'oszczednosci', 'gotowka'];
  const savedOf = (g) => {
    if (!g.accountId) return Math.max(0, Number(g.saved) || 0);
    const a = fin.accounts.find((x) => x.id === g.accountId);
    const w = a ? accountWorth(fin, a, market, today, bal[a.id]) : null;
    return w ? Math.max(0, w.total) : 0;
  };
  // Pieniądze odłożone na cele nie są poduszką finansową (wpisana kwota leży zwykle na zwykłych kontach).
  let earmarked = 0;
  for (const g of goals) if (!g.accountId || liquidTypes.includes(fin.accounts.find((x) => x.id === g.accountId)?.type)) earmarked += savedOf(g);
  const free = Math.max(0, st.liquid - earmarked);
  const emergency = { min: 3 * monthlyExpense, max: 6 * monthlyExpense, have: free };
  emergency.gap = Math.max(0, emergency.min - free);
  emergency.monthly = emergency.gap > 0.5 ? Math.min(emergency.gap / 6, surplus * 0.5) : 0;
  emergency.months = monthlyExpense > 1 ? free / monthlyExpense : null;
  let excess = Math.max(0, free - emergency.max);
  const excessTotal = excess;
  let left = surplus - emergency.monthly;
  const cur = today.slice(0, 7);
  const out = goals.map((g) => {
    const n = Math.max(1, monthDiff(cur, g.date.slice(0, 7)));
    const target = goalTarget(g, n, inflationPct);
    const saved = savedOf(g);
    const vehicle = goalVehicle(n, market, inflationPct);
    const need = goalMonthly(target, saved, n, vehicle.ratePct);
    const need0 = goalMonthly(target, saved, n, 0);
    const lump = Math.min(excess, Math.max(0, target - saved));
    excess -= lump;
    const needLump = lump > 0.5 ? goalMonthly(target, saved + lump, n, vehicle.ratePct) : need;
    const funded = Math.max(0, Math.min(left, need));
    left -= need;
    const short = need - funded;
    const extendTo = short > 0.5 && funded > 0.5 ? goalMonthsNeeded(g, saved, funded, vehicle.ratePct, inflationPct) : null;
    return { goal: g, months: n, target, saved, progress: target > 0 ? Math.min(1, saved / target) : 0, vehicle, need, need0, lump, needLump, funded, short, extendTo, done: saved >= target - 0.5, overdue: g.date < today };
  });
  const goalsNeed = out.reduce((sum, x) => sum + x.need, 0);
  return {
    basis: d.basis,
    n: s.n,
    surplus,
    rawSaved: d.saved,
    investingNow: Math.max(0, d.invested),
    monthlyExpense,
    emergency,
    excess: excessTotal,
    goals: out,
    goalsNeed,
    investAfter: Math.max(0, surplus - emergency.monthly - goalsNeed),
    shortfall: Math.max(0, emergency.monthly + goalsNeed - surplus),
  };
}

/** Zakupy z celów w prognozie: kwota (cena z inflacją) w miesiącu celu – pozycja 0 to bieżący miesiąc. */
export function goalSpends(fin, today, months, inflationPct = DEFAULT_INFLATION) {
  const out = [];
  const cur = today.slice(0, 7);
  for (const g of fin.goals ?? []) {
    if (!(g?.amount > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(g.date ?? '') || g.date < today) continue;
    const m = monthDiff(cur, g.date.slice(0, 7));
    if (m > months) continue;
    out[m] = (out[m] ?? 0) + goalTarget(g, m, inflationPct);
  }
  return out;
}
