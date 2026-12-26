// Deterministyczne uzasadnienie sygnału po polsku – zawsze dostępne, niezależnie od AI.
import { stability } from './validate.js';
import { monthNamePL, datePL } from './lib/dates.js';
import { currencyAdvice, currencyAdviceText, listingsFor } from './client/core.js';

// Podpowiedź waluty zakupu dla typowych sytuacji: IKE/IKZE w XTB (tylko PLN) oraz konto zwykłe z subkontami.
export function currencyGuide({ asset, config, transitions = {} }) {
  const assets = config.assets;
  const currencies = { IKE: ['PLN'], ZWYKLE: ['PLN', 'USD', 'EUR'], ...(config.accountCurrencies ?? {}) };
  const rows = [];
  const ike = currencyAdvice({ asset, assets, account: 'IKE', accountCurrencies: currencies.IKE, transitions });
  rows.push({ key: 'IKE', label: 'IKE i IKZE w XTB (rachunek tylko w PLN)', ticker: ike.listing.ticker, conversions: ike.conversionsNow, text: currencyAdviceText(ike, 'PLN') });
  for (const cash of ['EUR', 'USD', 'PLN']) {
    const adv = currencyAdvice({ asset, assets, account: 'ZWYKLE', accountCurrencies: currencies.ZWYKLE, cash, transitions });
    rows.push({ key: `ZWYKLE_${cash}`, label: cash === 'PLN' ? 'Konto zwykłe – wpłacasz nowe złotówki' : `Konto zwykłe – masz ${cash} po sprzedaży`, ticker: adv.listing.ticker, conversions: adv.conversionsNow, text: currencyAdviceText(adv, cash) });
  }
  return rows;
}

// Główny fundusz jest tylko na IKE, IKZE i OKI → co kupić na koncie zwykłym, np. „CSPX.UK (USD) albo SXR8.DE (EUR)”.
function ordinaryChoice(asset) {
  const allowed = listingsFor(asset, 'ZWYKLE');
  if (allowed.some((l) => l.ticker === asset.xtb.ticker)) return null;
  return allowed.map((l) => `${l.ticker} (${l.currency})`).join(' albo ');
}

// Co możesz już mieć dla danego rynku: główny fundusz albo jego zamiennik (starszy odpowiednik lub fundusz z konta zwykłego).
function heldText(asset) {
  const main = asset.xtb.ticker;
  const other = asset.equivalents?.[0] ?? listingsFor(asset, 'ZWYKLE')[0].ticker;
  return other === main ? main : `${main} lub ${other} (co masz)`;
}

export const fmtPct = (x, digits = 1) => (Number.isFinite(x) ? `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toFixed(digits).replace('.', ',')}%` : '–');
export const fmtPp = (x) => `${Math.abs(x * 100).toFixed(1).replace('.', ',')} pp`;

const STABILITY_WORD = { stabilny: 'wysoka', umiarkowany: 'umiarkowana', słaby: 'słaba', 'na granicy': 'na granicy zmiany' };

export function explainSignal({ signals, config, transitions = {} }) {
  const { official, preview, rules } = signals;
  const d = official.decision;
  const r = official.returns;
  const L = rules.lookbackMonths;
  const A = (key) => config.assets[key];
  const target = A(d.asset);
  const xtb = target.xtb;
  const stab = stability(d);
  const reasons = [];

  if (d.riskOn) {
    reasons.push(
      `Filtr trendu (momentum absolutne): ${A(d.absAsset).index} zarobił ${fmtPct(r[d.absAsset])} w ${L} mies., więcej niż bony skarbowe USA (${fmtPct(r[rules.hurdle])}). Nadwyżka ${fmtPp(d.excess)} oznacza trend wzrostowy na rynku akcji, więc GEM pozostaje w akcjach.`,
    );
    if (rules.equities.length > 1) {
      const [first, second] = d.ranked;
      reasons.push(
        `Siła względna (momentum względne): najsilniejszy jest rynek „${A(first).name}” (${A(first).index}: ${fmtPct(r[first])}), przed rynkiem „${A(second).name}” (${fmtPct(r[second])}). Przewaga wynosi ${fmtPp(d.relativeMargin)}.`,
      );
      if (d.bufferApplied) reasons.push(`Bufor ${rules.switchBufferPct} pp: przewaga nowego lidera jest za mała, by opłacało się zmieniać pozycję, więc zostajesz przy rynku „${target.name}”.`);
    }
    reasons.push('Dlaczego to działa: rynki, które rosły najmocniej przez ostatni rok, statystycznie częściej rosną dalej w kolejnych miesiącach. To efekt momentum, udokumentowany w danych z ponad 100 lat i z wielu klas aktywów.');
  } else {
    reasons.push(
      `Filtr trendu: ${A(d.absAsset).index} zarobił w ${L} mies. ${fmtPct(r[d.absAsset])}, czyli mniej niż bezpieczne bony skarbowe (${fmtPct(r[rules.hurdle])}). To typowy objaw słabnącego rynku lub bessy, więc GEM wychodzi z akcji, aby ograniczyć ryzyko dużego spadku.`,
    );
    if (rules.safeAssetRule === 'lepsze_z_obligacji_i_bonow') {
      const [bonds, bills] = rules.safe;
      reasons.push(`Bezpieczna przystań: ${A(bonds).name} ${fmtPct(r[bonds])} vs ${A(bills).name} ${fmtPct(r[bills])} w ${L} mies. Wybrany jest instrument z lepszym trendem: ${target.name}.`);
    } else {
      reasons.push(`Bezpieczna przystań w oryginalnym GEM to ${target.name} (${fmtPct(r[d.asset])} w ${L} mies.). Obligacje zwykle zyskują, gdy akcje tracą, choć nie zawsze (wyjątkiem był 2022 r.).`);
    }
  }

  const prev = official.previous ? A(official.previous) : null;
  let action;
  if (!prev) action = { type: 'kup', text: `KUP ${xtb.ticker}` };
  else if (official.changed) action = { type: 'zmiana', text: `ZMIANA: sprzedaj ${heldText(prev)}, kup ${xtb.ticker}` };
  else action = { type: 'trzymaj', text: `BEZ ZMIAN: trzymaj ${heldText(target)}` };
  if (prev && official.changed && prev.xtb.ticker === xtb.ticker) action = { type: 'trzymaj', text: `BEZ ZMIAN: trzymaj ${xtb.ticker} (ten sam ETF dla obu rynków)` };

  const ordinary = ordinaryChoice(target);
  const execution = [
    `Kiedy: na pierwszej sesji miesiąca (${monthNamePL(official.forMonth)}). Godziny notowań w XTB: ${xtb.exchange}, ${xtb.hours ?? 'ok. 9:00–17:30'} czasu polskiego. Zlecenie z limitem ceny chroni przed złą ceną przy otwarciu.`,
  ];
  if (xtb.currency !== 'PLN') execution.push(`Fundusz jest notowany w ${xtb.currency}. Na IKE i IKZE (rachunek tylko w PLN) XTB pobierze 0,5% za przewalutowanie przy zakupie i 0,5% przy sprzedaży. Na koncie zwykłym unikniesz tego, jeśli kupisz z subkonta ${xtb.currency}.`);
  if (xtb.note) execution.push(xtb.note);
  if (ordinary) execution.push(`Konto zwykłe: kup ${ordinary}${xtb.ordinaryNote ? ` – ${xtb.ordinaryNote}` : ''}.`);

  let previewNote = null;
  if (preview) {
    const pa = A(preview.decision.asset);
    previewNote = preview.differsFromOfficial
      ? `Uwaga: wstępny sygnał (dane do ${datePL(preview.asOf)}) wskazuje rynek „${pa.name}” (${pa.xtb.ticker}). To jeszcze nie jest sygnał, bo decyzja zapada na koniec miesiąca. Do tego czasu nie zmieniaj pozycji.`
      : `Wstępny sygnał na dziś (dane do ${datePL(preview.asOf)}) potwierdza obecną pozycję: ${target.name} (${xtb.ticker}).`;
  }

  return {
    headline: `${target.name}: ${xtb.ticker}`,
    action,
    reasons,
    execution,
    stability: stab,
    stabilityText: `Stabilność sygnału: ${STABILITY_WORD[stab.level] ?? stab.level} (do zmiany sygnału brakuje ${stab.minMarginPct.toFixed(1).replace('.', ',')} pp).`,
    previewNote,
    currency: currencyGuide({ asset: d.asset, config, transitions }),
    target: { key: d.asset, marketName: target.name, index: target.index, ...xtb, ...(ordinary ? { ordinary } : {}) },
  };
}
