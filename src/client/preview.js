// Podgląd sygnału w trakcie miesiąca i tabela wyników rynków. Kartę rysuje codzienna aktualizacja (dashboard.js)
// z ostatniego zamknięcia, a strona (ui.js) jeszcze raz po każdym nowszym odczycie kursów. Jeden kod dla obu, więc
// ostrzeżenie, liczby, kolejność i zaznaczony rynek zawsze pochodzą z tych samych kursów.

const previewEsc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const previewPct = (x) => (Number.isFinite(x) ? `${Number((x * 100).toFixed(1)) < 0 ? '−' : '+'}${Math.abs(x * 100).toFixed(1).replace('.', ',')}%` : '–');
const previewDay = (iso) => new Intl.DateTimeFormat('pl-PL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));

function previewBar(ret, scale) {
  if (!Number.isFinite(ret)) return '';
  const w = Math.min(Math.abs(ret) / scale, 1) * 50;
  const left = ret >= 0 ? 50 : 50 - w;
  return `<div class="bar"><span class="zero"></span><span class="fill" style="left:${left}%;width:${w}%;background:var(${ret >= 0 ? '--accent' : '--neg'})"></span></div>`;
}

/**
 * Tabela momentum: najpierw rynki, które biorą udział w Twoim wariancie strategii, potem pozostałe – tylko dla
 * porównania. Przy każdym: co obejmuje (po ludzku), jaką rolę ma w strategii i co kupujesz w XTB. asset – wybrany rynek.
 */
export function momentumTable({ assets, rules, returns, asset }) {
  const keys = Object.keys(returns).sort((a, b) => returns[b] - returns[a]);
  const scale = Math.max(0.1, ...keys.map((k) => Math.abs(returns[k])));
  const decisionKeys = new Set([...rules.equities, rules.hurdle, ...rules.safe]);
  const role = (k) => (k === rules.hurdle ? 'próg filtra trendu' : rules.safe.includes(k) ? 'bezpieczna przystań' : '');
  const row = (k) => {
    const a = assets[k];
    const what = [a.opis ?? a.index, role(k)].filter(Boolean).join(' · ');
    return `<tr class="${k === asset ? 'sel' : ''}"><td>${previewEsc(a.name)}<div class="meta">${previewEsc(what)}<br>w XTB: ${previewEsc(a.xtb.ticker)}</div></td><td class="num">${previewPct(returns[k])}</td><td class="barcell">${previewBar(returns[k], scale)}</td></tr>`;
  };
  const inVariant = keys.filter((k) => decisionKeys.has(k));
  const others = keys.filter((k) => !decisionKeys.has(k));
  const rows = `${inVariant.map(row).join('')}${others.length ? `<tr class="grp"><td colspan="3">Dla porównania – nie biorą udziału w wariancie „${previewEsc(rules.variant)}”</td></tr>${others.map(row).join('')}` : ''}`;
  return `<div class="tbl-wrap"><table><thead><tr><th>Rynek</th><th class="num">${rules.lookbackMonths}&nbsp;mies.</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

// Czy to już zamknięcie ostatniej sesji miesiąca, czyli kursy, z których powstanie nowy sygnał.
const previewClosed = (live, nextDecision) => Boolean(live?.final && nextDecision && live.date >= nextDecision);

/**
 * Zdanie o wstępnym sygnale. view: { asset, asOf } z ostatniego zamknięcia albo z live: { date, final, when } z nowszej
 * sesji w USA (when – chwila odczytu, np. „dziś 20:47”). official – rynek z obowiązującego sygnału.
 */
export function previewNote({ assets, view, official, nextDecision = null }) {
  const { live } = view;
  const a = assets[view.asset];
  const from = !live ? `dane do ${previewDay(view.asOf)}` : live.final ? `po zamknięciu giełdy w USA ${previewDay(live.date)}` : `kursy z sesji w USA, ${live.when}`;
  if (view.asset === official) return `Wstępny sygnał na dziś (${from}) potwierdza obecną pozycję: ${a.name} (${a.xtb.ticker}).`;
  const why = previewClosed(live, nextDecision) ? 'To była ostatnia sesja miesiąca, więc nowy sygnał zwykle pojawi się następnego dnia.' : 'To jeszcze nie jest sygnał, bo decyzja zapada na koniec miesiąca.';
  return `Uwaga: wstępny sygnał (${from}) wskazuje rynek „${a.name}” (${a.xtb.ticker}). ${why} Do tego czasu nie zmieniaj pozycji.`;
}

/** Treść karty „Podgląd na dziś”: zdanie o wstępnym sygnale, tabela i dopisek. view jak w previewNote, z returns. */
export function previewCard({ assets, rules, view, official, nextDecision = null }) {
  const { live } = view;
  const a = assets[view.asset];
  const source = !live
    ? `Wyniki z ostatnich ${rules.lookbackMonths} miesięcy do ${previewDay(view.asOf)}. Liczymy je na funduszach z giełdy w USA, więc nowe kursy przychodzą w czasie jej sesji, zwykle od 15:30 do 22:00.`
    : `Wyniki z ostatnich ${rules.lookbackMonths} miesięcy policzone z tych kursów to szacunek.${nextDecision && !previewClosed(live, nextDecision) ? ` Decyduje zamknięcie ${previewDay(nextDecision)}.` : ''}`;
  return `<div class="banner ${view.asset === official ? 'info' : 'warn'}">${previewEsc(previewNote({ assets, view, official, nextDecision }))}</div>${momentumTable({ assets, rules, returns: view.returns, asset: view.asset })}<p class="meta">Gdyby miesiąc skończył się dziś, sygnał wskazałby: ${previewEsc(a.name)} (${previewEsc(a.xtb.ticker)}). ${source}</p>`;
}
