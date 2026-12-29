// Aplikacja WWW (GitHub Pages): jeden plik HTML z częściami GEM (Sygnał, Mój portfel GEM) i Rynki (Przegląd,
// Instrumenty, Podatki) oraz osobna strona dziennika finansowego (finanse.html, offline).
// Treści statyczne renderuje serwer (GitHub Actions); Portfel i kalkulatory działają w przeglądarce (src/client/*).
import { mkdir, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { appIcon } from './lib/png.js';
import { localTime, monthNamePL, monthGenitivePL, datePL } from './lib/dates.js';
import { writeDataScript } from './lib/datafile.js';
import { fmtPct } from './explain.js';
import { writeLibrary } from './instruments.js';
import { writeFunds } from './funds.js';
import { writeGold } from './gold.js';
import { writeCrypto } from './crypto.js';
import { writeBonds } from './bonds.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const pctPlain = (x, d = 1) => (Number.isFinite(x) ? `${(x * 100).toFixed(d).replace('.', ',').replace('-', '−')}%` : '–');
const zl = (x) => (Number.isFinite(x) ? `${new Intl.NumberFormat('pl-PL', { minimumFractionDigits: Number.isInteger(x) ? 0 : 2, maximumFractionDigits: 2 }).format(x)} zł` : '–');

/** Skrypt strony: pliki przeglądarkowe złączone w jeden moduł, bez importów i eksportów (nazwy muszą być różne). */
export const clientBundle = (files) => files.map((f) => readFileSync(path.join(HERE, f), 'utf8').replace(/^import .*$/gm, '').replace(/^export /gm, '')).join('\n');
// client/assets.js (złoto, kryptowaluty, obligacje), client/instruments.js i client/live.js są wspólne z dziennikiem finansowym.
const GEM_SCRIPTS = ['client/core.js', 'client/dialogs.js', 'client/cover.js', 'client/instruments.js', 'client/live.js', 'client/assets.js', 'strategy.js', 'client/ui.js'];

/**
 * Dane do wyceny dla obu stron (data/ceny.js, self.GEM_CENY): kursy NBP, kurs rynkowy walut (spot), fundusze strategii
 * (est – szereg to cena jednostki liczona na zamknięcie giełdy w Europie, a nie indeks) i wzorce do porównań.
 * Jeden plik, żeby zakładki GEM i Finanse liczyły z tych samych notowań. Bez cen – null (poprzedni plik zostaje).
 */
export function pagePrices(prices, config) {
  if (!prices?.fx) return null;
  const instruments = {};
  for (const [ticker, i] of Object.entries(prices.instruments ?? {})) {
    if (!i.series?.length && !i.quotes?.length) continue;
    const known = config.portfolio.instruments[ticker];
    instruments[ticker] = { name: i.name ?? known?.name ?? ticker, currency: i.currency, proxy: i.proxy ?? config.assets[known?.proxy]?.proxy ?? null, ...(i.est ? { est: true } : {}), series: i.series ?? [], quotes: i.quotes ?? [] };
  }
  return { updatedAt: prices.updatedAt, fx: prices.fx, spot: prices.spot ?? {}, instruments, benchmarks: prices.benchmarks ?? {} };
}

const ICONS = {
  finanse: '<path d="M12 3a9 9 0 1 0 9 9h-9z"/><path d="M15 3.5A9 9 0 0 1 20.5 9H15z"/>',
  sygnal: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
  portfel: '<rect x="3" y="6" width="18" height="14" rx="3"/><path d="M16 13h2M3 10h18M7 6V4h10v2"/>',
  podatki: '<path d="M7 3h10v18l-5-3-5 3z"/><path d="M10 8l4 4M14 8l-4 4" transform="translate(0 0)"/>',
  rynki: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M9.9 5.2A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3 3.8M6.2 6.3A16.5 16.5 0 0 0 2 12s3.6 7 10 7a10 10 0 0 0 5.1-1.4M9.9 9.9a3 3 0 0 0 4.2 4.2M3 3l18 18"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
};
export const icon = (name) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;

/** Ikona oka: odkrywa i zakrywa kwoty (src/client/cover.js). Przekreślone oko – kwoty są zakryte. */
export const coverButton = (cls = 'icon-btn') => `<button type="button" class="${cls}" data-cover aria-label="Pokaż kwoty">${icon('eyeOff')}${icon('eye')}</button>`;

// Menu ma trzy części: GEM (sygnał i portfel strategii), Finanse (dziennik – osobna strona offline)
// i Rynki (przegląd rynku, instrumenty, podatki). Podkarty mają własne adresy (#sygnal, #portfel, #rynki,
// #instrumenty, #podatki) – działają też w linkach z powiadomień.
const TABS = [
  ['gem', 'GEM', 'sygnal'],
  ['finanse', 'Finanse'],
  ['rynki', 'Rynki', 'rynki'],
];
export const SUBTABS = {
  gem: [
    ['sygnal', 'Sygnał'],
    ['portfel', 'Mój portfel GEM'],
  ],
  rynki: [
    ['rynki', 'Przegląd'],
    ['instrumenty', 'Instrumenty'],
    ['podatki', 'Podatki'],
  ],
};

// Nawigacja wspólna dla index.html (zakładki w jednej stronie) i finanse.html (osobna strona offline).
export function navHtml(page) {
  return `<nav class="tabs" aria-label="Sekcje">${TABS.map(([id, label, first]) => {
    if (id === 'finanse') return `<a href="finanse.html" data-page="finanse" ${page === 'finanse' ? 'aria-current="page"' : ''}>${icon(id)}<span>${label}</span></a>`;
    return `<a href="${page === 'finanse' ? 'index.html' : ''}#${first}" data-group="${id}" ${page === 'finanse' ? '' : `data-tab="${id}"`}>${icon(id === 'gem' ? 'sygnal' : id)}<span>${label}</span></a>`;
  }).join('')}</nav>`;
}

const subnavHtml = (group, label) => `<nav class="seg subnav" data-group="${group}" aria-label="${esc(label)}" hidden>${SUBTABS[group].map(([id, l]) => `<a href="#${id}" data-sub="${id}">${esc(l)}</a>`).join('')}</nav>`;

export const HEAD_COMMON = `<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex"><meta name="theme-color" content="#112040">
<link rel="manifest" href="manifest.webmanifest"><link rel="icon" href="icon-192.png"><link rel="apple-touch-icon" href="icon-180.png">
<meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="GEM">
<script>try{if(localStorage.getItem('gem.cover')==='off')document.documentElement.className=''}catch(e){}</script>`;

export const CSS = `
:root{--bg:#f4f6fb;--surface:#fff;--surface-2:#f8fafc;--ink:#0f172a;--muted:#64748b;--line:#e5e9f2;--accent:#2563eb;--accent-ink:#fff;--accent-soft:#e8efff;--pos:#047857;--pos-soft:#e3f5ec;--neg:#c62828;--neg-soft:#fdecec;--warn:#a15c07;--warn-soft:#fff3dc;--gem:#7c3aed;--sp500:#94a3b8;--invested:#64748b;--shadow:0 1px 2px rgba(15,23,42,.05),0 8px 24px rgba(15,23,42,.05);color-scheme:light}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]){--bg:#0a0f1c;--surface:#111827;--surface-2:#0d1424;--ink:#e5e7eb;--muted:#94a3b8;--line:#1f2a3c;--accent:#60a5fa;--accent-ink:#0b1220;--accent-soft:#142441;--pos:#34d399;--pos-soft:#0d2a20;--neg:#f87171;--neg-soft:#2c1515;--warn:#fbbf24;--warn-soft:#2a2111;--gem:#a78bfa;--sp500:#64748b;--invested:#94a3b8;--shadow:none;color-scheme:dark}}
:root[data-theme=dark]{--bg:#0a0f1c;--surface:#111827;--surface-2:#0d1424;--ink:#e5e7eb;--muted:#94a3b8;--line:#1f2a3c;--accent:#60a5fa;--accent-ink:#0b1220;--accent-soft:#142441;--pos:#34d399;--pos-soft:#0d2a20;--neg:#f87171;--neg-soft:#2c1515;--warn:#fbbf24;--warn-soft:#2a2111;--gem:#a78bfa;--sp500:#64748b;--invested:#94a3b8;--shadow:none;color-scheme:dark}
:root{--s-cash:#2a78d6;--s-inv:#1baf7a;--s-debt:#e34948}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]){--s-cash:#3987e5;--s-inv:#199e70;--s-debt:#e66767}}
:root[data-theme=dark]{--s-cash:#3987e5;--s-inv:#199e70;--s-debt:#e66767}
*{box-sizing:border-box}
[hidden]{display:none!important}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",sans-serif}
a{color:var(--accent)}
.topbar{position:sticky;top:0;z-index:20;display:flex;align-items:center;gap:12px;padding:calc(env(safe-area-inset-top,0px) + 10px) 16px 10px;background:color-mix(in srgb,var(--bg) 88%,transparent);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);border-bottom:1px solid var(--line)}
.brand{display:flex;align-items:center;gap:10px;font-weight:800;font-size:17px;letter-spacing:-.01em;white-space:nowrap}
.brand img{width:28px;height:28px;border-radius:8px}
.brand span{color:var(--muted);font-weight:600}
.updated{margin-left:auto;color:var(--muted);font-size:12px;text-align:right;line-height:1.3}
.updated .short{display:none}
.icon-btn{border:1px solid var(--line);background:var(--surface);color:var(--ink);border-radius:12px;width:40px;height:40px;display:grid;place-items:center;cursor:pointer;flex:none}
.ic{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
nav.tabs{display:flex;gap:6px;max-width:960px;margin:14px auto 0;padding:0 16px}
nav.tabs a{display:flex;align-items:center;gap:8px;padding:9px 14px;border-radius:12px;color:var(--muted);text-decoration:none;font-weight:600}
nav.tabs a[aria-current=page]{background:var(--accent-soft);color:var(--accent)}
main{max-width:960px;margin:0 auto;padding:6px 16px 48px}
@media (max-width:760px){
 nav.tabs{position:fixed;left:0;right:0;bottom:0;z-index:30;margin:0;padding:6px 4px calc(env(safe-area-inset-bottom,0px) + 6px);display:grid;grid-template-columns:repeat(3,1fr);gap:2px;background:var(--surface);border-top:1px solid var(--line)}
 nav.tabs a{flex-direction:column;gap:2px;padding:6px 0;font-size:11px}
 main{padding-bottom:calc(92px + env(safe-area-inset-bottom,0px))}
 .updated .long{display:none}
 .updated .short{display:inline}
}
@media (max-width:440px){
 .topbar{gap:8px}
 .brand span{display:none}
}
@media (max-width:359px){
 .brand img{display:none}
}
.card{background:var(--surface);border:1px solid var(--line);border-radius:18px;padding:18px;margin:14px 0;box-shadow:var(--shadow)}
.card h2{font-size:12.5px;letter-spacing:.07em;text-transform:uppercase;color:var(--muted);margin:0 0 12px;font-weight:700}
.h2-plain{font-size:19px!important;letter-spacing:0!important;text-transform:none!important;color:var(--ink)!important}
.card-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:10px}
.card-head h2{margin:0}
.muted{color:var(--muted)}.small{font-size:13px}.center{text-align:center}
.pos{color:var(--pos)}.neg{color:var(--neg)}.warn{color:var(--warn)}
.chips{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 10px}
.chip{background:var(--accent-soft);color:var(--accent);border-radius:999px;padding:3px 10px;font-size:12px;font-weight:600}
.tag{display:inline-block;font-size:11px;font-weight:600;border-radius:6px;padding:1px 6px;background:var(--surface-2);border:1px solid var(--line);color:var(--muted);vertical-align:middle}
.tag.ok{color:var(--pos);border-color:color-mix(in srgb,var(--pos) 35%,transparent);background:var(--pos-soft)}
.tag.warn{color:var(--warn);border-color:color-mix(in srgb,var(--warn) 35%,transparent);background:var(--warn-soft)}
.hero .ticker{font-size:40px;font-weight:800;letter-spacing:-.02em;line-height:1.05}
.hero .name{font-size:16px;margin-top:6px}
.meta{color:var(--muted);font-size:13px;margin-top:2px}
.action{display:inline-flex;margin-top:14px;padding:9px 14px;border-radius:12px;font-weight:700}
.a-trzymaj,.a-kup{background:var(--pos-soft);color:var(--pos)}.a-zmiana{background:var(--warn-soft);color:var(--warn)}
.meter{height:8px;background:var(--line);border-radius:99px;overflow:hidden;margin:10px 0 6px}.meter>span{display:block;height:100%;background:var(--accent);border-radius:99px}
.banner{border-radius:14px;padding:12px 14px;margin:12px 0;font-size:14px;line-height:1.45}
.banner.err{background:var(--neg-soft);color:var(--neg)}.banner.warn{background:var(--warn-soft);color:var(--warn)}.banner.info{background:var(--accent-soft)}.banner.good{background:var(--pos-soft);color:var(--pos)}
ul.plain{margin:0;padding-left:18px}ul.plain li{margin:7px 0}
.tbl-wrap{overflow-x:auto;-webkit-overflow-scrolling:touch}
table{width:100%;border-collapse:collapse;font-size:14px}
th,td{text-align:left;padding:9px 6px;border-bottom:1px solid var(--line);vertical-align:top}
th{font-size:12px;color:var(--muted);font-weight:600}
td.num,th.num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
tr.sel td{font-weight:700}
tr.sum td{border-top:2px solid var(--line);border-bottom:0;font-weight:700}tr.sum .small{font-weight:400}
.barcell{width:30%;min-width:80px;vertical-align:middle}
.bar{position:relative;height:10px}.bar .zero{position:absolute;left:50%;top:-3px;bottom:-3px;border-left:1px dashed var(--muted)}.bar .fill{position:absolute;top:0;bottom:0;border-radius:3px}
.hist{display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:6px}
.hist div{border:1px solid var(--line);border-radius:10px;padding:7px 9px;font-size:12px;background:var(--surface-2)}
.hist div b{display:block;font-size:13px}.hist .chg{border-color:var(--warn)}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px}
.ind{border:1px solid var(--line);border-radius:12px;padding:12px;background:var(--surface-2)}
.ind .v{font-size:20px;font-weight:700}
.t0{border-left:4px solid var(--pos)}.t1{border-left:4px solid var(--accent)}.t2{border-left:4px solid var(--warn)}.t3{border-left:4px solid var(--neg)}
.news li{margin:10px 0}.news a{color:var(--ink);text-decoration:none;font-weight:600}.news a:hover{text-decoration:underline}.news .src{color:var(--muted);font-size:12px}
.ntag{display:inline-block;font-size:11px;background:var(--accent-soft);color:var(--accent);border-radius:6px;padding:0 6px;margin:3px 4px 0 0}
.ai h4{margin:14px 0 4px;font-size:14.5px}.ai p{margin:4px 0}
details summary{cursor:pointer;color:var(--accent);font-weight:600;margin-top:6px}
footer{color:var(--muted);font-size:12px;margin:24px 0}
.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:12px 0}
@media (max-width:760px){.kpis{grid-template-columns:1fr 1fr}}
.kpi{background:var(--surface);border:1px solid var(--line);border-radius:16px;padding:14px;box-shadow:var(--shadow)}
.kpi span{display:block;color:var(--muted);font-size:12.5px}.kpi b{display:block;font-size:21px;font-variant-numeric:tabular-nums;letter-spacing:-.01em;margin-top:2px}.kpi small{color:var(--muted);font-size:12px}
.kpi.pos b{color:var(--pos)}.kpi.neg b{color:var(--neg)}
.money-val{font-size:36px;font-weight:800;letter-spacing:-.02em;line-height:1.12;font-variant-numeric:tabular-nums;margin:4px 0 2px}
@media (max-width:374px){.money-val{font-size:31px}}
.split{display:flex;gap:2px;height:12px;margin:16px 0 10px}
.split span{border-radius:4px;min-width:4px}
.split .s-inv,.key.s-inv{background:var(--s-inv)}.split .s-cash,.key.s-cash{background:var(--s-cash)}
.key{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:6px;vertical-align:-1px}
.split-key{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.split-key span{display:block;font-size:13px;color:var(--muted)}.split-key b{display:block;font-size:18px;font-variant-numeric:tabular-nums}.split-key small{color:var(--muted);font-size:12px}
.money-rows{margin:12px 0 4px;border-top:1px solid var(--line)}
.money-rows>div{display:flex;justify-content:space-between;gap:12px;padding:8px 0;font-size:14px}.money-rows>div>span{color:var(--muted)}.money-rows b{font-variant-numeric:tabular-nums;white-space:nowrap}
.acc-row{display:flex;justify-content:space-between;gap:12px;width:100%;text-align:left;font:inherit;color:var(--ink);background:none;border:0;border-top:1px solid var(--line);padding:10px 0;cursor:pointer}
.acc-row small{display:block;color:var(--muted);font-size:12.5px}.acc-row .num small.pos{color:var(--pos)}.acc-row .num small.neg{color:var(--neg)}
.fresh{margin:10px 0 0}.fresh .link{font-size:13px}
.live-ch{font-size:12px;font-variant-numeric:tabular-nums}
.seg-scroll{overflow-x:auto;margin:6px 0 2px}
.seg{display:inline-flex;background:var(--surface-2);border:1px solid var(--line);border-radius:12px;padding:3px;gap:2px}
.subnav{display:flex;margin:14px 0 2px}
.subnav[hidden]{display:none}
.subnav a{flex:1;text-align:center;text-decoration:none;color:var(--muted);font-weight:600;padding:8px 6px;border-radius:9px}
.subnav a[aria-current=page]{background:var(--surface);color:var(--ink);box-shadow:0 1px 3px rgba(15,23,42,.12)}
.note h4{margin:16px 0 6px;font-size:14.5px}.note p{margin:6px 0;line-height:1.5}
.stance{margin:0 0 12px;padding:10px 12px;border-radius:14px;background:var(--surface-2);border:1px solid var(--line)}
.stance p{margin:8px 0 2px}
.gauge{display:grid;grid-template-columns:repeat(4,1fr);gap:4px;margin-top:6px}
.gauge span{text-align:center;font-size:12px;font-weight:600;padding:6px 2px;border-radius:9px;background:var(--surface);color:var(--muted);border:1px solid var(--line)}
.gauge span.on.pos{background:var(--pos-soft);color:var(--pos);border-color:var(--pos)}.gauge span.on.mid{background:var(--accent-soft);color:var(--accent);border-color:var(--accent)}
.gauge span.on.warn{background:var(--warn-soft);color:var(--warn);border-color:var(--warn)}.gauge span.on.neg{background:var(--neg-soft);color:var(--neg);border-color:var(--neg)}
.factors li{margin:6px 0;font-size:13.5px}.fs{display:inline-block;min-width:26px;text-align:center;font-weight:700;border-radius:6px;background:var(--surface);border:1px solid var(--line);font-size:12px}
.dots li{position:relative;padding-left:14px;margin:6px 0;line-height:1.45}.dots li::before{content:'';position:absolute;left:2px;top:.6em;width:5px;height:5px;border-radius:50%;background:var(--accent)}
.disclaimer{margin-top:14px}
ul.plain.dots,ul.plain.events,ul.plain.factors{list-style:none;padding-left:0}
table.mkt td,table.mkt th{padding:7px 5px}
.num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
th.num,td.brk,.brk{white-space:normal}
tr.grp td{font-size:11.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);padding-top:14px;background:transparent}
.trend{font-size:13px}
@media (max-width:560px){.opt{display:none}table.mkt{font-size:13px}}
.events li{display:flex;gap:12px;align-items:flex-start;padding:8px 0;border-bottom:1px solid var(--line)}.events li:last-child{border-bottom:0}
.ev-date{flex:none;width:76px;font-weight:700;font-size:13px;color:var(--accent)}.events small{display:block;color:var(--muted);font-size:12.5px;margin-top:2px}
.ev-gem .ev-date{color:var(--gem)}.ev-dane .ev-date{color:var(--muted)}
.fund-tbl td:first-child{min-width:150px}
@media (max-width:560px){.fund-tbl{font-size:13px}.fund-tbl td,.fund-tbl th{padding-left:4px;padding-right:4px}.fund-tbl td:first-child{min-width:104px}.wrappers .barcell,.wrappers th:last-child{display:none}}
.fund-tbl + .tbl-wrap,.tbl-wrap + .tbl-wrap{margin-top:10px}
.crypto-q{font:inherit;font-size:15px;padding:6px 10px;border:1px solid var(--line);border-radius:10px;background:var(--surface);color:var(--ink);min-width:0;width:min(210px,100%)}
.seg button{border:0;background:transparent;color:var(--muted);font:inherit;font-weight:600;padding:7px 12px;border-radius:9px;cursor:pointer;white-space:nowrap}
.seg button.on{background:var(--surface);color:var(--ink);box-shadow:0 1px 3px rgba(15,23,42,.12)}
.seg.small button{padding:5px 10px;font-size:13px}
.chip-btn{border:1px solid var(--line);background:var(--surface);color:var(--ink);border-radius:999px;padding:5px 11px;font:inherit;font-size:13px;cursor:pointer;display:inline-flex;align-items:center;gap:6px}
.chip-btn.on{background:var(--accent);border-color:var(--accent);color:var(--accent-ink)}
.chips.scroll{flex-wrap:nowrap;overflow-x:auto;padding-bottom:4px;scrollbar-width:none}.chips.scroll::-webkit-scrollbar{display:none}.chips.scroll .chip-btn{flex:none}
.chip-btn:disabled{opacity:.45;cursor:default}
.leg-you{align-self:center;white-space:nowrap}
.legend .chip-btn.on{background:var(--surface-2);color:var(--ink);border-color:var(--ink)}
.dates{display:flex;flex-wrap:wrap;gap:10px;align-items:end;margin:4px 0 10px}
.dates label{font-size:12.5px;color:var(--muted);display:flex;flex-direction:column;gap:3px}
input,select{font:inherit;color:var(--ink);background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:9px 10px;min-height:42px}
input:focus,select:focus{outline:2px solid color-mix(in srgb,var(--accent) 45%,transparent);outline-offset:1px}
.chart{position:relative;min-height:230px;touch-action:pan-y;user-select:none;-webkit-user-select:none}
.chart-svg{display:block;width:100%;height:auto}
.chart .grid{stroke:var(--line);stroke-width:1}.chart .grid.zero{stroke:var(--muted);stroke-dasharray:3 3}
.chart .axis{fill:var(--muted);font-size:11px}
.chart .line{fill:none;stroke-width:2.2;stroke-linejoin:round;stroke-linecap:round}
.chart .line.main{stroke:var(--accent)}.chart .line.gem{stroke:var(--gem);stroke-width:1.8}.chart .line.sp500{stroke:var(--sp500);stroke-width:1.8}.chart .line.invested{stroke:var(--invested);stroke-dasharray:5 4;stroke-width:1.6}
.chart .area{fill:url(#area-grad);stroke:none}
.chart .cross{stroke:var(--muted);stroke-dasharray:3 3}
.chart .sel{fill:color-mix(in srgb,var(--accent) 16%,transparent);stroke:var(--accent);stroke-width:1}
.chart .dot{stroke:var(--surface);stroke-width:2}.chart .dot.main{fill:var(--accent)}.chart .dot.gem{fill:var(--gem)}.chart .dot.sp500{fill:var(--sp500)}.chart .dot.invested{fill:var(--invested)}
.tip{position:absolute;top:4px;background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:7px 10px;font-size:12.5px;box-shadow:0 6px 18px rgba(15,23,42,.14);pointer-events:none;white-space:nowrap}
.tip-date{font-weight:700;margin-bottom:2px}
.sw{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:6px;vertical-align:-1px;background:var(--accent)}.sw.gem{background:var(--gem)}.sw.sp500{background:var(--sp500)}.sw.invested{background:var(--invested)}
.stats{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin:14px 0 8px}
@media (max-width:560px){.stats{grid-template-columns:1fr 1fr}}
.stats span{display:block;font-size:12px;color:var(--muted)}.stats b{font-size:17px;font-variant-numeric:tabular-nums}
.hint{margin:6px 0 0}
@media (hover:none){.mouse{display:none}}
.tx-month{font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);margin:16px 0 6px}
.tx{display:grid;grid-template-columns:auto 1fr auto;gap:10px;align-items:center;width:100%;text-align:left;background:transparent;border:0;border-top:1px solid var(--line);padding:10px 2px;color:var(--ink);font:inherit;cursor:pointer}
.tx:hover{background:var(--surface-2)}
.tx-type{font-size:11.5px;font-weight:700;border-radius:8px;padding:4px 8px;background:var(--surface-2);border:1px solid var(--line)}
.t-kupno{color:var(--pos);background:var(--pos-soft);border-color:transparent}.t-sprzedaz{color:var(--neg);background:var(--neg-soft);border-color:transparent}.t-wplata,.t-dywidenda{color:var(--accent);background:var(--accent-soft);border-color:transparent}
.tx-main small,.tx-amt small{display:block;color:var(--muted);font-size:12.5px}
.tx-amt{text-align:right;font-variant-numeric:tabular-nums;font-weight:600}
.btn{border:1px solid var(--line);background:var(--surface);color:var(--ink);font:inherit;font-weight:600;border-radius:12px;padding:10px 14px;cursor:pointer;min-height:42px}
.btn.primary{background:var(--accent);border-color:var(--accent);color:var(--accent-ink)}
.btn.small{padding:6px 12px;min-height:34px;font-size:14px}
a.btn{display:inline-flex;align-items:center;text-decoration:none}
.btn.ghost{background:transparent}.btn.danger{color:var(--neg);border-color:var(--neg)}
.link{background:none;border:0;color:var(--accent);font:inherit;font-weight:600;cursor:pointer;padding:0;text-decoration:underline}
.row-btns{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0}
.empty{text-align:left}.empty-icon{font-size:34px}
.steps-mini{padding-left:20px}.steps-mini li{margin:6px 0}
.limit{margin:12px 0}.limit-row{display:flex;justify-content:space-between;gap:10px;font-variant-numeric:tabular-nums}
details.danger summary{color:var(--neg)}
.form-row{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;margin:8px 0 12px}
.form-row label,.field{display:flex;flex-direction:column;gap:4px;font-size:13px;color:var(--muted)}
label.check{flex-direction:row;align-items:center;gap:8px;color:var(--ink)}
label.check input{min-height:auto;width:18px;height:18px}
ol.plan{list-style:none;padding:0;margin:6px 0;counter-reset:s}
ol.plan li{counter-increment:s;position:relative;padding:10px 0 10px 40px;border-top:1px solid var(--line)}
ol.plan li::before{content:counter(s);position:absolute;left:0;top:10px;width:28px;height:28px;border-radius:50%;background:var(--accent-soft);color:var(--accent);display:grid;place-items:center;font-weight:800;font-size:14px}
.plan-head{display:flex;justify-content:space-between;gap:8px;font-size:16px}.plan-head span{font-weight:700;font-variant-numeric:tabular-nums}
.wrappers td:first-child{font-weight:600}
.rank-bar{height:8px;border-radius:6px;background:var(--accent);opacity:.85}
.cal li{display:grid;grid-template-columns:90px 1fr;gap:10px;padding:8px 0;border-top:1px solid var(--line);list-style:none}
.cal{padding:0;margin:0}.cal .when{font-weight:700;font-variant-numeric:tabular-nums}
.broker{border:1px solid var(--line);border-radius:14px;padding:12px;margin:10px 0;background:var(--surface-2)}
.broker h3{margin:0 0 4px;font-size:16px}
dialog{border:0;border-radius:22px;padding:0;width:min(560px,calc(100% - 24px));max-height:92vh;background:var(--surface);color:var(--ink);box-shadow:0 24px 60px rgba(2,6,23,.35)}
dialog::backdrop{background:rgba(2,6,23,.55)}
@media (max-width:600px){dialog{margin:auto 0 0;width:100%;max-width:100%;border-radius:22px 22px 0 0}}
.kb dialog{top:calc(var(--kb-top) + var(--kb-height));bottom:auto;margin:0 auto;transform:translateY(-100%);max-height:calc(var(--kb-height) - 12px)}
dialog form{position:relative;padding:18px;display:flex;flex-direction:column;gap:12px}
dialog h3{margin:0;font-size:19px}
/* Zakrywanie kwot (src/client/cover.js): oko pokazuje obecny stan, a pole z zakrytą kwotą ma pięć kropek */
.covered [data-cover] .ic:last-child,html:not(.covered) [data-cover] .ic:first-child,html:not(.cover-on) [data-cover]{display:none}
.covered [data-cover]{color:var(--accent)}
.dlg-eye{position:absolute;top:10px;right:10px;width:40px;height:40px;display:grid;place-items:center;border:0;border-radius:12px;background:transparent;color:var(--muted);cursor:pointer}
.cover-on dialog h3{padding-right:40px}
.away main,.away dialog>*{opacity:0}
.covered input:is([inputmode=decimal],[data-amount]):not(:placeholder-shown,[data-seen],[data-open]){--dot:radial-gradient(circle,var(--ink) 44%,transparent 56%);-webkit-text-fill-color:transparent;background-image:var(--dot),var(--dot),var(--dot),var(--dot),var(--dot);background-repeat:no-repeat;background-size:7px 7px;background-position:11px 50%,20px 50%,29px 50%,38px 50%,47px 50%}
.covered input:is([inputmode=decimal],[data-amount]):not(:placeholder-shown,[data-seen],[data-open])::selection{color:transparent;-webkit-text-fill-color:transparent;background:color-mix(in srgb,var(--accent) 22%,transparent)}
.covered input.amount-input:not(:placeholder-shown,[data-seen],[data-open]){background-size:12px 12px;background-position:calc(50% - 32px) 50%,calc(50% - 16px) 50%,50% 50%,calc(50% + 16px) 50%,calc(50% + 32px) 50%}
.typesel{display:flex;flex-wrap:wrap;gap:6px}
.typesel label{position:relative}
.typesel input{position:absolute;opacity:0;pointer-events:none}
.typesel span{display:inline-block;border:1px solid var(--line);border-radius:999px;padding:7px 12px;font-size:14px;font-weight:600;cursor:pointer;color:var(--ink)}
.typesel input:checked+span{background:var(--accent);border-color:var(--accent);color:var(--accent-ink)}
.two{display:grid;grid-template-columns:1fr 1fr;gap:10px}.two>*{min-width:0}
.dlg-actions{display:flex;gap:8px;justify-content:space-between;flex-wrap:wrap;position:sticky;bottom:0;z-index:3;margin:2px -18px -18px;padding:12px 18px calc(12px + env(safe-area-inset-bottom,0px));background:var(--surface);border-top:1px solid var(--line)}
.kb .dlg-actions{padding-bottom:12px}
.errors{color:var(--neg);font-size:13.5px}.errors:empty{display:none}.dlg-actions .errors{flex:0 0 100%;max-height:26vh;overflow-y:auto}
#xtb-fields,#xtb-gaps{display:flex;flex-direction:column;gap:12px}#xtb-gaps .banner,#xtb-result .banner{margin:0}#xtb-gaps .field{margin-top:8px;color:var(--ink)}
.toast{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(96px + env(safe-area-inset-bottom,0px));background:var(--ink);color:var(--bg);padding:10px 16px;border-radius:12px;font-size:14px;z-index:60;max-width:calc(100% - 32px);box-shadow:0 10px 30px rgba(2,6,23,.3)}
@media (min-width:761px){.toast{bottom:28px}}
.inst-picker{display:flex;flex-direction:column;gap:6px;margin:4px 0 8px}
.inst-picker .inst-q{width:100%;font:inherit;font-size:16px;padding:10px 12px;border:1px solid var(--line);border-radius:12px;background:var(--surface);color:var(--ink)}
.inst-results{display:flex;flex-direction:column;gap:4px;max-height:260px;overflow-y:auto;-webkit-overflow-scrolling:touch}
.inst-results:empty{display:none}
.inst-head{margin:4px 2px 0}
.inst-opt{display:grid;grid-template-columns:auto 1fr;gap:1px 10px;text-align:left;border:1px solid var(--line);background:var(--surface-2);color:var(--ink);border-radius:12px;padding:8px 10px;font:inherit;cursor:pointer}
.inst-opt:hover,.inst-opt:focus-visible{border-color:var(--accent);outline:none}
.inst-sym{font-weight:700;font-size:13.5px;white-space:nowrap}
.inst-name{font-size:13.5px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.inst-meta{grid-column:1/-1;font-size:12px;color:var(--muted)}
.inst-status:empty{display:none}
.inst-picked{border:1px solid var(--line);border-radius:12px;padding:8px 10px;background:var(--surface-2);font-size:13px;margin:0 0 8px}
.inst-picked b{font-size:14px}
`;

function bar(ret, scale) {
  if (!Number.isFinite(ret)) return '';
  const w = Math.min(Math.abs(ret) / scale, 1) * 50;
  const left = ret >= 0 ? 50 : 50 - w;
  return `<div class="bar"><span class="zero"></span><span class="fill" style="left:${left}%;width:${w}%;background:var(${ret >= 0 ? '--accent' : '--neg'})"></span></div>`;
}

function renderAi(text) {
  const out = [];
  let list = [];
  const flush = () => {
    if (list.length) out.push(`<ul class="plain">${list.join('')}</ul>`);
    list = [];
  };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const h = line.match(/^\*\*(.+?)\*\*$/) ?? line.match(/^#{1,4}\s+(.+)$/);
    if (h) {
      flush();
      out.push(`<h4>${esc(h[1].replace(/\*\*/g, ''))}</h4>`);
    } else if (/^[-•*]\s+/.test(line)) list.push(`<li>${esc(line.replace(/^[-•*]\s+/, '').replace(/\*\*/g, ''))}</li>`);
    else {
      flush();
      out.push(`<p>${esc(line.replace(/\*\*/g, ''))}</p>`);
    }
  }
  flush();
  return out.join('');
}

// Tabela momentum: najpierw rynki, które biorą udział w Twoim wariancie strategii, potem pozostałe – tylko dla
// porównania. Przy każdym: co obejmuje (po ludzku), jaką rolę ma w strategii i co kupujesz w XTB.
function momentumTable(signals, config, view) {
  const { rules } = signals;
  const r = view.returns;
  const keys = Object.keys(r).sort((a, b) => r[b] - r[a]);
  const scale = Math.max(0.1, ...keys.map((k) => Math.abs(r[k])));
  const decisionKeys = new Set([...rules.equities, rules.hurdle, ...rules.safe]);
  const role = (k) => (k === rules.hurdle ? 'próg filtra trendu' : rules.safe.includes(k) ? 'bezpieczna przystań' : '');
  const row = (k) => {
    const a = config.assets[k];
    const what = [a.opis ?? a.index, role(k)].filter(Boolean).join(' · ');
    return `<tr class="${k === view.decision.asset ? 'sel' : ''}"><td>${esc(a.name)}<div class="meta">${esc(what)}<br>w XTB: ${esc(a.xtb.ticker)}</div></td><td class="num">${fmtPct(r[k])}</td><td class="barcell">${bar(r[k], scale)}</td></tr>`;
  };
  const inVariant = keys.filter((k) => decisionKeys.has(k));
  const others = keys.filter((k) => !decisionKeys.has(k));
  const rows = `${inVariant.map(row).join('')}${others.length ? `<tr class="grp"><td colspan="3">Dla porównania – nie biorą udziału w wariancie „${esc(rules.variant)}”</td></tr>${others.map(row).join('')}` : ''}`;
  return `<div class="tbl-wrap"><table><thead><tr><th>Rynek</th><th class="num">${rules.lookbackMonths} mies.</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

function researchCard(research) {
  if (!research?.periods) return '';
  const pick = ['gem', 'gem_bony', 'us_bh', 'p6040'];
  const rows = (period) =>
    pick
      .map((k) => period.rows[k])
      .filter(Boolean)
      .map((row) => `<tr><td>${esc(row.label)}</td><td class="num">${pctPlain(row.cagr)}</td><td class="num">${pctPlain(row.maxDrawdown)}</td><td class="num">${pctPlain(row.worst12m)}</td></tr>`)
      .join('');
  const table = (p) => `<p class="meta">${esc(p.label)}</p><div class="tbl-wrap"><table><thead><tr><th>Strategia</th><th class="num">Średnio/rok</th><th class="num">Maks. spadek</th><th class="num">Najgorsze 12 mies.</th></tr></thead><tbody>${rows(p)}</tbody></table></div>`;
  return `<section class="card"><h2>Historia strategii (backtest)</h2>${table(research.periods.calosc)}<details><summary>Przed i po publikacji strategii (2014)</summary>${table(research.periods.przed2014)}${table(research.periods.po2014)}</details><p class="meta">Dane: Ken French Data Library, FRED. Wyniki historyczne nie gwarantują przyszłych. Pełna analiza: ANALIZA_GEM.md.</p></section>`;
}

function signalTab({ signals, explanation, config, research }) {
  if (!signals || !explanation) return '<section class="card"><p>Brak sygnału – uruchom narzędzie z kluczem do danych rynkowych.</p></section>';
  const { official, preview, rules } = signals;
  const t = explanation.target;
  const stab = explanation.stability;
  const parts = ['<div id="signal-late"></div>'];
  parts.push(`<section class="card hero">
<div class="chips"><span class="chip">Sygnał na ${esc(monthNamePL(official.forMonth))}</span><span class="chip">oficjalny · koniec ${esc(monthGenitivePL(official.month))}</span><span class="chip">wariant: ${esc(rules.variant)}</span></div>
<div class="ticker">${esc(t.ticker)}</div>
<div class="name">${esc(t.name)}</div>
<div class="meta">${esc(t.marketName)} · indeks ${esc(t.index)}</div>
<div class="meta">ISIN ${esc(t.isin)} · ${esc(t.exchange)} · ${esc(t.currency)}${Number.isFinite(t.ter) ? ` · TER ${String(t.ter).replace('.', ',')}%` : ''}</div>
${t.ordinary ? `<div class="meta">Konto zwykłe: ${esc(t.ordinary)}</div>` : ''}
<div class="action a-${esc(explanation.action.type)}">${esc(explanation.action.text)}</div>
<div class="meter" title="margines do zmiany sygnału"><span style="width:${Math.min(100, stab.minMarginPct * 10)}%;background:var(${stab.minMarginPct >= 5 ? '--pos' : stab.minMarginPct >= 2 ? '--accent' : stab.minMarginPct >= 1 ? '--warn' : '--neg'})"></span></div>
<div class="meta">${esc(explanation.stabilityText)} <span id="next-decision">Następna decyzja: ${esc(datePL(signals.nextDecisionDate))} (ostatnia sesja miesiąca).</span></div>
<div id="signal-check"></div>
</section>`);
  parts.push(`<section class="card"><h2>Dlaczego ten rynek</h2><ul class="plain">${explanation.reasons.map((r) => `<li>${esc(r)}</li>`).join('')}</ul></section>`);
  if (preview) {
    const pa = config.assets[preview.decision.asset];
    parts.push(`<section class="card"><h2>Podgląd na dziś</h2><div class="banner ${preview.differsFromOfficial ? 'warn' : 'info'}">${esc(explanation.previewNote)}</div><div id="live-preview" class="banner info" hidden></div>${momentumTable(signals, config, preview)}<p class="meta">Gdyby miesiąc skończył się dziś, sygnał wskazałby: ${esc(pa.name)} (${esc(pa.xtb.ticker)}). Wyniki z ostatnich ${rules.lookbackMonths} miesięcy do ${esc(datePL(preview.asOf))}.</p></section>`);
  }
  parts.push(`<section class="card"><h2>Momentum na koniec ${esc(monthGenitivePL(official.month))}</h2>${momentumTable(signals, config, official)}<p class="meta">Filtr trendu: jeśli ${esc(config.assets[official.decision.absAsset].index)} zarobi w ciągu ${rules.lookbackMonths} miesięcy mniej niż bony skarbowe (${fmtPct(official.returns[rules.hurdle])}), strategia wychodzi z akcji do bezpiecznej przystani. Wyniki liczymy na funduszach notowanych w USA (najdłuższa historia, razem z dywidendami), a w XTB kupujesz ich europejskie odpowiedniki (UCITS).</p></section>`);
  parts.push(`<section class="card"><h2>Jak wykonać w XTB</h2><ul class="plain">${explanation.execution.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></section>`);
  if (explanation.currency?.length) {
    parts.push(`<section class="card"><h2>W jakiej walucie kupić</h2>
    <div class="tbl-wrap"><table><tbody>${explanation.currency.map((r) => `<tr><td><b>${esc(r.label)}</b><div class="small muted">${esc(r.text)}</div></td><td class="num"><span class="chip">${esc(r.ticker)}</span></td></tr>`).join('')}</tbody></table></div>
    <p class="muted small">Waluta notowania nie zmienia ryzyka walutowego: ETF na S&amp;P 500 trzyma akcje amerykańskie, więc zarabia i traci na kursie dolara tak samo w USD, EUR i PLN. Wybór waluty decyduje tylko o liczbie przewalutowań (0,5% każde w XTB). Na koncie zwykłym otwórz subkonta USD i EUR i kupuj w walucie, którą już masz. Przy nowych złotówkach wybierz walutę, której GEM najczęściej będzie potrzebował przy następnej zmianie (według historii sygnałów).</p>
    <div id="currency-personal"></div></section>`);
  }
  const hist = signals.history.slice(-24);
  parts.push(`<section class="card"><h2>Historia sygnałów</h2><div class="hist">${hist
    .map((h) => `<div class="${h.changed ? 'chg' : ''}"><span class="meta">${esc(h.forMonth)}</span><b>${esc(config.assets[h.asset].short ?? config.assets[h.asset].xtb.ticker)}</b>${h.changed ? '<span class="meta">zmiana</span>' : ''}</div>`)
    .join('')}</div><p class="meta">Zmian pozycji w ostatnich ${signals.history.length} mies.: ${signals.switchesInHistory}. Miesiąc = miesiąc trzymania pozycji.</p></section>`);
  parts.push(researchCard(research));
  return parts.join('\n');
}

function wrappersTable(research) {
  const sc = research?.scenarios;
  if (!sc) return '';
  const rows = [
    ['ike_tani_fx', 'IKE/IKZE u brokera z tanim przewalutowaniem'],
    ['ike_usd', 'IKE/IKZE z subkontem USD'],
    ['ike_pln', 'IKE/IKZE w XTB, akcje USA w złotówkach (LYPS.PL)'],
    ['oki_usd', 'OKI z subkontem USD (od 2027 r.)'],
    ['ike', 'IKE/IKZE w XTB, wszystko z przewalutowaniem'],
    ['oki_pln', 'OKI w XTB, akcje USA w złotówkach (od 2027 r.)'],
    ['zwykle_usd', 'Konto zwykłe z subkontem USD'],
    ['zwykle_pln', 'Konto zwykłe w PLN'],
  ]
    .filter(([k]) => sc[k])
    .map(([k, label]) => ({ label, v: sc[k].rows.gem?.cagrAfterLiquidation, b: sc[k].rows.gem_bufor?.cagrAfterLiquidation }))
    .sort((a, b) => (b.v ?? 0) - (a.v ?? 0));
  const max = Math.max(...rows.map((r) => r.v ?? 0));
  return `<div class="tbl-wrap"><table class="wrappers"><thead><tr><th>Gdzie prowadzisz GEM</th><th class="num">Rocznie po kosztach i podatku</th><th class="num">z buforem 2 pp</th><th></th></tr></thead><tbody>${rows
    .map((r) => `<tr><td>${esc(r.label)}</td><td class="num"><b>${pctPlain(r.v)}</b></td><td class="num">${pctPlain(r.b)}</td><td class="barcell"><div class="rank-bar" style="width:${Math.max(4, ((r.v ?? 0) / max) * 100)}%"></div></td></tr>`)
    .join('')}</tbody></table></div><p class="muted small">Backtest GEM 1991–2026 (${pctPlain(sc.brutto?.rows.gem?.cagr)} rocznie bez kosztów). IKE/IKZE: bez podatku. OKI: 0,85% wartości rocznie. Konto zwykłe: 19% od zysku przy każdej zmianie i przy końcowej sprzedaży. Bufor 2 pp ogranicza liczbę zmian pozycji.</p>`;
}

function podatkiTab({ podatki, research, taxMonitor, now }) {
  const y = now.getUTCFullYear();
  const l = podatki.limits;
  const st = (s) => (s === 'oficjalne' ? '<span class="tag ok">oficjalne</span>' : `<span class="tag warn">${esc(s)}</span>`);
  const parts = [];
  parts.push(`<section class="card"><h2>Strategia podatkowa dla GEM</h2>
  <p>GEM zmienia pozycję średnio ${String((research?.switchStats?.perYear ?? 1.4).toFixed(1)).replace('.', ',')} razy w roku. Na koncie zwykłym każda zmiana oznacza 19% podatku od zysku, a na IKE, IKZE i OKI nie. Dlatego <b>kolejność kont ma większe znaczenie niż wybór wariantu strategii</b>.</p>
  <ol class="plan">
   <li><div class="plan-head"><b>IKZE</b><span>${zl(l[y]?.ikze ?? l[2026].ikze)}</span></div><p class="small muted">Wpłatę odliczasz od dochodu, więc dostajesz zwrot 12–32% wpłaty (ryczałt: Twoja stawka). Wewnątrz konta płacisz 0 zł podatku, a przy wypłacie po 65. roku życia 10% ryczałtu. Prowadzący firmę mają limit ${zl(l[y]?.ikzeFirma ?? l[2026].ikzeFirma)}.</p></li>
   <li><div class="plan-head"><b>IKE</b><span>${zl(l[y]?.ike ?? l[2026].ike)}</span></div><p class="small muted">Wewnątrz konta płacisz 0 zł podatku, a wypłata po 60. roku życia jest zwolniona. Przy wcześniejszej wypłacie płacisz 19% tylko od zysku, więc IKE nigdy nie jest gorsze od konta zwykłego. Wpłać na nie zwrot z IKZE.</p></li>
   <li><div class="plan-head"><b>OKI</b><span>od 1.01.2027</span></div><p class="small muted">Bez limitu wpłat i bez podatku od zysków. Zagraniczne ETF-y (np. S&amp;P 500) nie są zwolnione, więc płacisz ${pctPlain(podatki.oki.rates[2027], 2)} ich średniej wartości rocznie (od 2028 r. 19% stopy referencyjnej NBP, min. 0,1%). W XTB, gdzie OKI będzie tylko w złotówkach, GEM wypada w backteście tak samo jak na koncie zwykłym z subkontem USD. Podatek należy się też w roku straty.</p></li>
   <li><div class="plan-head"><b>Konto zwykłe</b><span>reszta</span></div><p class="small muted">19% od zysku przy każdej zmianie. Ograniczasz go subkontem USD (bez przewalutowania między ETF-ami w USD) i realizacją strat przed końcem roku. Ponowny zakup jest w Polsce dozwolony od razu. Stratę rozliczasz do 5 lat.</p></li>
  </ol>
  ${wrappersTable(research)}</section>`);
  parts.push('<section class="card" id="plan-root"></section>');
  parts.push(`<section class="card"><h2>Ulgi i limity</h2><div class="tbl-wrap"><table><thead><tr><th>Konto</th><th class="num">${y}</th><th class="num">${y + 1}</th></tr></thead><tbody>
    <tr><td><b>IKE</b><div class="small muted">0 zł podatku po 60. roku życia, wcześniej 19% od zysku</div></td><td class="num">${zl(l[y]?.ike)}<div>${l[y] ? st(l[y].status) : ''}</div></td><td class="num">${zl(l[y + 1]?.ike)}<div>${l[y + 1] ? st(l[y + 1].status) : ''}</div></td></tr>
    <tr><td><b>IKZE</b><div class="small muted">ulga przy wpłacie, 10% przy wypłacie po 65. roku życia</div></td><td class="num">${zl(l[y]?.ikze)}<div class="small muted brk">firma: ${zl(l[y]?.ikzeFirma)}</div></td><td class="num">${zl(l[y + 1]?.ikze)}<div class="small muted brk">firma: ${zl(l[y + 1]?.ikzeFirma)}</div></td></tr>
    <tr><td><b>OKI</b><div class="small muted">polskie aktywa do ${zl(podatki.oki.exemption)} bez podatku, zagraniczne ETF-y ${pctPlain(podatki.oki.rates[2027], 2)} wartości rocznie (2027)</div></td>${[y, y + 1].map((r) => `<td class="num">${r < Number(podatki.oki.start.slice(0, 4)) ? '–' : 'bez limitu'}</td>`).join('')}</tr>
    <tr><td><b>Konto zwykłe</b><div class="small muted">19% od zysku (PIT-38)</div></td><td class="num">bez limitu</td><td class="num">bez limitu</td></tr>
  </tbody></table></div>
  ${l[y + 1]?.note ? `<p class="small warn">${esc(l[y + 1].note)}</p>` : ''}
  <p class="muted small">Limity i stawki sprawdzone: ${esc(datePL(podatki.verifiedAt))}, opłaty brokerów: ${esc(datePL(podatki.brokersVerifiedAt ?? podatki.verifiedAt))}. Źródła: ${[y, y + 1].filter((r) => l[r]?.source).map((r) => `<a href="${esc(l[r].source)}" rel="noopener" target="_blank">${l[r].sourceIkze ? 'IKE' : 'limity'} ${r}</a>, ${l[r].sourceIkze ? `<a href="${esc(l[r].sourceIkze)}" rel="noopener" target="_blank">IKZE ${r}</a>, ` : ''}`).join('')}<a href="${esc(podatki.oki.sources[0])}" rel="noopener" target="_blank">OKI – ${esc(podatki.oki.law)}</a>.</p></section>`);
  parts.push('<section class="card" id="broker-root"></section>');
  parts.push(`<section class="card"><h2>Brokerzy – szczegóły</h2>${podatki.brokers
    .map((b) => `<div class="broker"><h3>${esc(b.name)}</h3><div class="small muted">IKE: ${esc(b.accounts.ike)} · IKZE: ${esc(b.accounts.ikze)} · OKI: ${esc(b.accounts.oki)} · waluty na IKE: ${esc(b.ikeCurrencies)}</div><div class="small">${esc(b.commissionNote)}</div><ul class="plain small">${b.pros.map((p) => `<li class="pos">+ ${esc(p)}</li>`).join('')}${b.cons.map((c) => `<li class="neg">− ${esc(c)}</li>`).join('')}</ul><div class="small">${b.sources.map((s, i) => `<a href="${esc(s)}" rel="noopener" target="_blank">źródło ${i + 1}</a>`).join(' · ')}</div></div>`)
    .join('')}<p class="muted small">Jedna osoba może mieć tylko jedno IKE i jedno IKZE (mogą być u różnych instytucji). Konto można przenieść do innego brokera bez utraty ulgi (wypłata transferowa). OKI można mieć w wielu instytucjach, ale zwolnienie jest jedno.</p></section>`);
  if (podatki.watch?.length) {
    parts.push(`<section class="card"><h2>Zmiany w przygotowaniu</h2>${podatki.watch
      .map((w) => `<div class="broker"><h3>${esc(w.title)}</h3><div class="small warn">${esc(w.status)}</div><p class="small">${esc(w.text)}</p><a class="small" href="${esc(w.source)}" rel="noopener" target="_blank">źródło</a></div>`)
      .join('')}</section>`);
  }
  if (taxMonitor?.upcoming?.length) {
    parts.push(`<section class="card"><h2>Kalendarz</h2><ul class="cal">${taxMonitor.upcoming.map((c) => `<li><span class="when">${esc(datePL(c.iso))}</span><span><b>${esc(c.title)}</b><br><span class="small muted">${esc(c.text)}</span></span></li>`).join('')}</ul></section>`);
  }
  const tn = taxMonitor?.news;
  const ai = taxMonitor?.ai;
  parts.push(`<section class="card"><h2>Monitor zmian w Polsce</h2>
  ${taxMonitor?.discrepancies?.length ? `<div class="banner warn"><b>Sprawdź parametry w config/podatki.js:</b><br>${taxMonitor.discrepancies.map(esc).join('<br>')}</div>` : ''}
  ${tn?.important?.length ? `<div class="banner info"><b>Ważne w ostatnich dniach:</b><ul class="plain">${tn.important.map((n) => `<li><a href="${esc(n.link)}" rel="noopener" target="_blank">${esc(n.title)}</a></li>`).join('')}</ul></div>` : ''}
  ${ai?.text ? `<div class="ai">${renderAi(ai.text)}</div>${ai.sources?.length ? `<details><summary>Źródła raportu (${ai.sources.length})</summary><ul class="plain small">${ai.sources.map((s) => `<li><a href="${esc(s.url)}" rel="noopener" target="_blank">${esc(s.title)}</a></li>`).join('')}</ul></details>` : ''}<p class="muted small">Raport AI z ${esc(ai.generatedAt?.slice(0, 10))} (${esc(ai.model)}) – sprawdza aktualność limitów, OKI i opłat brokerów.</p>` : `<p class="small muted">${esc(ai?.error ?? 'Comiesięczny raport AI pojawi się po dodaniu klucza ANTHROPIC_API_KEY. Bez niego narzędzie śledzi wiadomości poniżej.')}</p>`}
  ${tn?.items?.length ? `<ul class="plain news">${tn.items.map((n) => `<li><a href="${esc(n.link)}" rel="noopener" target="_blank">${esc(n.title)}</a><div class="src">${esc(n.source)} · ${esc(n.date?.slice(0, 10))}</div>${n.topics.map((t) => `<span class="ntag">${esc(t)}</span>`).join('')}</li>`).join('')}</ul>` : '<p class="small muted">Brak nowych wiadomości o podatkach inwestorów w ostatnich 14 dniach.</p>'}
  <p class="muted small">Pełna strategia podatkowa: PODATKI_STRATEGIA.md. To opis przepisów, nie porada podatkowa – w nietypowej sytuacji skonsultuj się z doradcą podatkowym.</p></section>`);
  return parts.join('\n');
}

const sourcesHtml = (sources) => (sources?.length ? `<details><summary>Źródła (${sources.length})</summary><ul class="plain">${sources.map((s) => `<li><a href="${esc(s.url)}" rel="noopener" target="_blank">${esc(s.title)}</a></li>`).join('')}</ul></details>` : '');

// Komentarz AI do sygnału GEM (zakładka Sygnał).
function aiGemCard(ai) {
  if (ai?.text) return `<section class="card ai"><h2>Kontekst sygnału (AI)</h2>${renderAi(ai.text)}${sourcesHtml(ai.sources)}<p class="meta">Wygenerowano: ${esc(ai.generatedAt?.slice(0, 16).replace('T', ' '))} UTC · ${esc(ai.model)}</p></section>`;
  return ai?.error ? `<div class="banner info">${esc(ai.error)}</div>` : '';
}

// ---------- Rynki → Przegląd ----------
const NFX = (d) => new Intl.NumberFormat('pl-PL', { minimumFractionDigits: d, maximumFractionDigits: d });
const sPct = (x, d = 1) => (x === null || x === undefined || !Number.isFinite(x) ? '–' : `${x < 0 ? '−' : '+'}${NFX(d).format(Math.abs(x * 100))}%`);
const sPp = (x) => (x === null || x === undefined || !Number.isFinite(x) ? '–' : `${x < 0 ? '−' : '+'}${NFX(2).format(Math.abs(x))} pp`);
const toneOf = (x) => (x === null || x === undefined || !Number.isFinite(x) || Math.abs(x) < 0.00005 ? '' : x > 0 ? 'pos' : 'neg');
const DOW_PL = ['niedz.', 'pon.', 'wt.', 'śr.', 'czw.', 'pt.', 'sob.'];
const MON_PL = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];
const evDate = (iso) => `${DOW_PL[new Date(`${iso}T12:00:00Z`).getUTCDay()]} ${Number(iso.slice(8, 10))} ${MON_PL[Number(iso.slice(5, 7)) - 1]}`;
const STANCE_ORDER = [
  ['defensywne', 'defensywne'],
  ['ostrozne', 'ostrożne'],
  ['neutralne', 'neutralne'],
  ['sprzyjajace', 'sprzyjające'],
];

function worldValue(r) {
  if (r.kind === 'yield') return `${NFX(2).format(r.last)}%`;
  if (r.kind === 'fx') return NFX(4).format(r.last);
  if (r.kind === 'etf') return `${NFX(2).format(r.last)} USD`;
  return NFX(r.last >= 1000 ? 0 : 2).format(r.last);
}
const worldChange = (r, k) => (r.kind === 'yield' ? sPp(r[k]) : sPct(r[k]));
// Dla rentowności wzrost to spadek cen obligacji, a dla kursu złotego – osłabienie złotego: bez kolorów.
const worldTone = (r, k) => (r.kind === 'yield' || r.kind === 'fx' ? '' : toneOf(r[k]));

const signedInt = (n) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)}`;

function stanceGauge(stance) {
  if (!stance) return '';
  return `<div class="gauge" role="img" aria-label="Nastawienie rynku: ${esc(stance.label)}">${STANCE_ORDER.map(([id, label]) => `<span class="${id === stance.id ? `on ${esc(stance.tone)}` : ''}">${label}</span>`).join('')}</div>`;
}

function noteCard(rynek) {
  const note = rynek?.note;
  if (!note) return '';
  const stance = rynek.stance;
  const factors = stance?.factors?.length ? `<details><summary>Skąd ta ocena? (${stance.factors.length} wskaźników, wynik ${signedInt(stance.score)})</summary><ul class="plain factors">${stance.factors.map((f) => `<li><span class="fs ${f.score > 0 ? 'pos' : f.score < 0 ? 'neg' : ''}">${signedInt(f.score)}</span> <b>${esc(f.label)}</b> – ${esc(f.detail)}</li>`).join('')}</ul><p class="meta">Każdy wskaźnik daje od −2 do +1 punktu. Suma ≥ 3: sprzyjające, 0…2: neutralne, −3…−1: ostrożne, poniżej −3: defensywne.</p></details>` : '';
  const ruleNote = `${note.summary.map((s) => `<p>${esc(s)}</p>`).join('')}${note.sections.map((s) => `<h4>${esc(s.title)}</h4><ul class="plain dots">${s.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`).join('')}`;
  const ai = rynek.ai;
  const aiFresh = ai?.text && ai.date && Math.abs(Date.parse(note.date) - Date.parse(ai.date)) <= 3 * 86400000;
  const body = aiFresh
    ? `<div class="ai">${renderAi(ai.text)}</div>${sourcesHtml(ai.sources)}<p class="meta">Notatka AI (${esc(ai.model)}) z ${esc(ai.generatedAt?.slice(0, 16).replace('T', ' '))} UTC – na podstawie danych aplikacji i wyszukiwania w sieci.</p><details><summary>Notatka z danych (bez AI)</summary>${ruleNote}</details>`
    : `${ruleNote}${ai?.error ? `<p class="meta">${esc(ai.error)}</p>` : '<p class="meta">Notatka z reguł aplikacji. Szerszy komentarz z wyszukiwaniem najnowszych wiadomości i scenariuszami na kolejne dni napisze AI, jeśli dodasz klucz ANTHROPIC_API_KEY (README → „Notatka rynkowa AI”).</p>'}`;
  return `<section class="card note"><div class="card-head"><h2>Notatka rynkowa</h2><span class="muted small">${esc(datePL(note.date))}</span></div>
  ${stance ? `<div class="stance"><span class="muted small">Nastawienie rynku</span>${stanceGauge(stance)}<p class="small">${esc(stance.text)}</p>${factors}</div>` : ''}
  ${body}
  <p class="meta disclaimer">${esc(note.disclaimer)}</p></section>`;
}

function worldCard(rynek) {
  const rows = rynek.world ?? [];
  if (!rows.length) return '';
  const groups = [...new Set(rows.map((r) => r.group))];
  const body = groups
    .map((g) => `<tr class="grp"><td colspan="6">${esc(g)}</td></tr>${rows
      .filter((r) => r.group === g)
      .map((r) => {
        const trend = r.trend ? `<span class="trend ${r.trend === 'up' ? 'pos' : 'neg'}" title="${esc(`Trend ${r.trend === 'up' ? 'wzrostowy' : 'spadkowy'} (${r.trendBasis})`)}" aria-label="${r.trend === 'up' ? 'trend wzrostowy' : 'trend spadkowy'}">${r.trend === 'up' ? '▲' : '▼'}</span> ` : '';
        const sub = r.fromHigh !== null && r.fromHigh !== undefined && r.fromHigh < -0.0005 ? `<div class="small muted">${sPct(r.fromHigh)} od szczytu 52 tyg.</div>` : r.fromHigh !== null && r.fromHigh !== undefined ? '<div class="small muted">przy szczycie 52 tyg.</div>' : '';
        return `<tr><td>${trend}${esc(r.name)}${sub}</td><td class="num">${esc(worldValue(r))}${r.src === 'proxy' ? `<div class="live-ch" data-live="${esc(r.id)}" data-base="${esc(r.date)}" hidden></div>` : ''}</td><td class="num opt ${worldTone(r, 'd1')}">${esc(worldChange(r, 'd1'))}</td><td class="num ${worldTone(r, 'w1')}">${esc(worldChange(r, 'w1'))}</td><td class="num opt ${worldTone(r, 'm1')}">${esc(worldChange(r, 'm1'))}</td><td class="num ${worldTone(r, 'ytd')}">${esc(worldChange(r, 'ytd'))}</td></tr>`;
      })
      .join('')}`)
    .join('');
  return `<section class="card"><div class="card-head"><h2>Rynki świata</h2><span class="muted small">notowania do ${esc(rynek.asOf ? datePL(rynek.asOf) : '–')}</span></div>
  <div class="tbl-wrap"><table class="mkt"><thead><tr><th>Rynek</th><th class="num">Wartość</th><th class="num opt">1 dzień</th><th class="num">Tydzień</th><th class="num opt">Miesiąc</th><th class="num">Od 1.01</th></tr></thead><tbody>${body}</tbody></table></div>
  <p class="meta"><span class="pos">▲</span> trend wzrostowy, <span class="neg">▼</span> spadkowy: cena powyżej albo poniżej średniej z 200 sesji (dla indeksów GPW na początku: z 10 miesięcy). ETF-y z USA pokazują rynki w dolarach. Rentowności zmieniają się w punktach procentowych (pp); wzrost rentowności to spadek cen obligacji. Źródła: FRED, Tiingo, GPW, NBP.</p></section>`;
}

function statsCard(rynek) {
  const st = rynek.stats;
  const rg = rynek.regime;
  if (!st?.current || !rg) return '';
  const label = { up: 'trend wzrostowy', down: 'trend spadkowy', low: 'spokojny rynek', mid: 'umiarkowana zmienność', high: 'wysoka zmienność' };
  const rows = [
    [5, 'Tydzień'],
    [21, 'Miesiąc'],
    [63, '3 miesiące'],
  ]
    .filter(([h]) => st.current[h])
    .map(([h, l]) => {
      const c = st.current[h];
      const a = st.all?.[h];
      return `<tr><td>${l}</td><td class="num">${Math.round(c.up * 100)}%${a ? `<div class="small muted">zwykle ${Math.round(a.up * 100)}%</div>` : ''}</td><td class="num ${toneOf(c.median)}">${sPct(c.median)}</td><td class="num brk">${sPct(c.p10)} … ${sPct(c.p90)}</td></tr>`;
    })
    .join('');
  return `<section class="card"><h2>Co zwykle działo się dalej</h2>
  <p>S&amp;P 500 jest teraz w reżimie: <b>${label[rg.trend]}</b>, <b>${label[rg.vol]}</b> (zmienność ${NFX(0).format((rg.volValue ?? 0) * 100)}% rocznie). Tak zachowywał się indeks w podobnych warunkach od ${esc(st.since?.slice(0, 4) ?? '')} r.:</p>
  <div class="tbl-wrap"><table><thead><tr><th>Horyzont</th><th class="num">Wzrost w</th><th class="num">Mediana</th><th class="num">Typowy zakres (80% przypadków)</th></tr></thead><tbody>${rows}</tbody></table></div>
  <p class="meta">To statystyka z przeszłości (ETF SPY z dywidendami), a nie prognoza. „Zwykle” – odsetek wzrostów we wszystkich dniach. Rynek w krótkim terminie jest w dużej mierze nieprzewidywalny – dlatego GEM podejmuje decyzje raz w miesiącu według reguł.</p></section>`;
}

function eventsCard(rynek) {
  const ev = rynek.events ?? [];
  const warn = (rynek.warnings ?? []).find((w) => /kalendarz/i.test(w));
  if (!ev.length && !warn) return '';
  return `<section class="card"><h2>Najbliższe wydarzenia</h2>
  ${ev.length ? `<ul class="plain events">${ev.map((e) => `<li class="ev-${esc(e.kind)}"><span class="ev-date">${esc(evDate(e.date))}</span><span><b>${esc(e.title)}</b>${e.note ? `<small>${esc(e.note)}</small>` : ''}</span></li>`).join('')}</ul>` : ''}
  ${warn ? `<p class="small warn">${esc(warn)}</p>` : ''}
  <p class="meta">Decyzje banków centralnych według oficjalnych terminarzy (plik config/kalendarz.js). Dane cykliczne – terminy orientacyjne.</p></section>`;
}

function macroCard(macro) {
  if (!macro?.indicators?.length) return '';
  const fx = macro.usdpln ? `<div class="ind t0"><div class="meta">Kurs USD/PLN (NBP)</div><div class="v">${macro.usdpln.rate.toFixed(4).replace('.', ',')}</div><div class="meta">12 mies.: ${fmtPct(macro.usdpln.change12m)}. ${macro.usdpln.change12m >= 0 ? 'Słabszy złoty podnosi wynik w PLN.' : 'Mocniejszy złoty obniża wynik w PLN.'}</div></div>` : '';
  return `<section class="card"><h2>Wskaźniki ryzyka</h2><p>${esc(macro.summary)}</p><div class="grid">${macro.indicators
    .map((i) => `<div class="ind t${i.tier}"><div class="meta">${esc(i.name)}</div><div class="v">${esc(i.value)}</div><div class="meta">${esc(i.comment)} · ${esc(i.date)}</div></div>`)
    .join('')}${fx}</div><p class="meta">Wskaźniki są kontekstem. Nie zmieniają mechanicznego sygnału GEM (por. ANALIZA_GEM.md, rozdz. 7).</p></section>`;
}

function newsCard(news) {
  if (!news?.items?.length) return '';
  return `<section class="card news"><h2>Wiadomości ze świata i z rynków</h2><ul class="plain">${news.items
    .map((n) => `<li><a href="${esc(n.link)}" rel="noopener" target="_blank">${esc(n.title)}</a><div class="src">${esc(n.source)} · ${esc(n.date?.slice(0, 16).replace('T', ' '))} UTC</div>${[...n.regions, ...n.themes].map((t) => `<span class="ntag">${esc(t)}</span>`).join('')}</li>`)
    .join('')}</ul><p class="meta">Wybrane automatycznie z ${news.fetched} nagłówków (RSS) według tematów: konflikty, sankcje i cła, banki centralne, wybory, energia, inflacja, nastroje na giełdach i wyniki spółek.</p></section>`;
}

function rynkiTab({ macro, news, rynek }) {
  const parts = [noteCard(rynek), rynek ? worldCard(rynek) : '', rynek ? eventsCard(rynek) : '', rynek ? statsCard(rynek) : '', macroCard(macro), newsCard(news)].filter(Boolean);
  return parts.join('\n') || '<section class="card"><p class="muted">Brak danych – przegląd rynku pojawi się po najbliższej aktualizacji.</p></section>';
}

const TX_DIALOG = `<dialog id="tx-dialog"><form method="dialog" novalidate>
<h3 id="tx-title">Nowy wpis</h3>
<input type="hidden" name="id">
<div class="typesel" role="radiogroup" aria-label="Typ">${[['wplata', 'Wpłata'], ['kupno', 'Kupno'], ['sprzedaz', 'Sprzedaż'], ['wyplata', 'Wypłata'], ['dywidenda', 'Dywidenda, odsetki'], ['gotowka', 'Wolne środki'], ['wycena', 'Wycena']].map(([v, l]) => `<label><input type="radio" name="type" value="${v}"><span>${l}</span></label>`).join('')}</div>
<div class="two"><label class="field">Data<input type="date" name="date" required></label><label class="field">Rachunek<select name="account"><option value="IKE">IKE</option><option value="IKZE">IKZE</option><option value="OKI">OKI</option><option value="ZWYKLE">Konto zwykłe</option></select></label></div>
<label class="field" data-show="trade wycena">Instrument<select name="ticker" id="tx-ticker"></select></label>
<div id="custom-ticker-row" hidden><div id="tx-inst-picker"></div><input type="hidden" name="instName"><div class="inst-picked" id="tx-inst-info" hidden></div><div class="two"><label class="field">Symbol<input name="customTicker" placeholder="np. CDR.PL" autocapitalize="characters"></label><label class="field">Waluta<select name="currency">${['USD', 'EUR', 'GBP', 'PLN', 'CHF', 'SEK', 'NOK', 'DKK'].map((c) => `<option>${c}</option>`).join('')}</select></label></div></div>
<div class="two" data-show="trade wycena"><label class="field" data-show="trade">Liczba jednostek<input name="quantity" inputmode="decimal" placeholder="np. 3,25"></label><label class="field" data-show="trade wycena"><span>Cena jednostki (<span id="price-ccy">USD</span>)</span><input name="price" inputmode="decimal" data-open="1" placeholder="z potwierdzenia"></label></div>
<label class="field" data-show="trade cash dywidenda gotowka"><span><span id="amount-label">Kwota w PLN</span> <span class="small" data-show="trade">– opcjonalnie: kwota faktycznie pobrana lub otrzymana</span></span><input name="amountPLN" inputmode="decimal" placeholder="0,00" autocomplete="off"></label>
<p class="small muted" data-show="gotowka">Przepisz kwotę „Wolne środki” z aplikacji XTB (z tego samego rachunku). Od tej daty gotówka na koncie liczy się od niej.</p>
<label class="field" id="payer-row" data-show="dywidenda">Skąd te pieniądze?<select name="payer"></select></label>
<p class="small muted" data-show="dywidenda">Pieniądze, które dopisał broker: dywidenda z funduszu albo odsetki od wolnych środków. Powiększają wynik, a nie limit wpłat.</p>
<p class="small" id="cash-hint" data-show="gotowka"></p>
<p class="small muted" data-show="cash">Wygodniej: zapisz przelew w Finansach (konto powiązane z IKE → „Wpłać na IKE”) – trafi i tu, i do dziennika. Wpłaty dodane tutaj Finanse pokażą do zapisania jednym dotknięciem.</p>
<p class="small muted" id="amount-hint" data-show="trade"></p>
<label class="field" data-show="trade">Prowizja / opłaty w PLN (opcjonalnie)<input name="feePLN" inputmode="decimal" placeholder="0"></label>
<label class="field">Notatka<input name="note" maxlength="120"></label>
<div class="dlg-actions"><div class="errors" id="tx-errors" role="alert"></div><button type="button" class="btn danger" id="tx-delete" hidden>Usuń</button><span style="flex:1"></span><button type="button" class="btn ghost" id="tx-cancel">Anuluj</button><button type="submit" class="btn primary">Zapisz</button></div>
${coverButton('dlg-eye')}
</form></dialog>`;

// Pola zależą od rachunku i funduszy, które na nim są (src/client/ui.js: fillXtbForm).
const XTB_DIALOG = `<dialog id="xtb-dialog"><form method="dialog" novalidate>
<h3>Zgraj z XTB</h3>
<p class="small muted">Otwórz ten rachunek w aplikacji XTB i przepisz liczby. Puste pola pomijam.</p>
<label class="field" id="xtb-account">Rachunek<select name="account"></select></label>
<div id="xtb-fields"></div>
<div id="xtb-gaps"></div>
<div id="xtb-result"></div>
<div class="dlg-actions"><div class="errors" id="xtb-errors" role="alert"></div><span style="flex:1"></span><button type="button" class="btn ghost" id="xtb-cancel">Anuluj</button><button type="submit" class="btn primary">Zapisz</button></div>
${coverButton('dlg-eye')}
</form></dialog>`;

const SETTINGS_DIALOG = (podatki) => `<dialog id="settings-dialog"><form method="dialog" novalidate>
<h3>Ustawienia</h3>
<label class="field">Forma opodatkowania dochodów (do ulgi IKZE)<select name="taxForm">${Object.entries(podatki.taxForms).map(([k, f]) => `<option value="${k}">${esc(f.label)}</option>`).join('')}</select></label>
<label class="field" id="ryczalt-row" hidden>Stawka ryczałtu (%)<input name="ryczaltRate" inputmode="decimal" data-open="1" placeholder="12"></label>
<label class="check"><input type="checkbox" name="selfEmployed"> Prowadzę działalność gospodarczą (limit IKZE ×1,8)</label>
<label class="field">Strona startowa aplikacji<select name="startPage"><option value="gem">GEM – sygnał</option><option value="finanse">Finanse – dziennik</option><option value="rynki">Rynki – przegląd</option></select></label>
<label class="check"><input type="checkbox" name="cover"> Zakrywaj kwoty po włączeniu aplikacji</label>
<p class="small muted">Majątek, salda, przychody i inwestycje pokażą się dopiero po dotknięciu oka u góry ekranu. Wydatki widać zawsze.</p>
<div class="two"><label class="field">Domyślny rachunek<select name="defaultAccount"><option value="IKE">IKE</option><option value="IKZE">IKZE</option><option value="OKI">OKI</option><option value="ZWYKLE">Konto zwykłe</option></select></label>
<label class="field">Wygląd<select name="theme"><option value="auto">Jak w systemie</option><option value="light">Jasny</option><option value="dark">Ciemny</option></select></label></div>
<details><summary>Synchronizacja między urządzeniami (GitHub)</summary>
<p class="small muted">Dziennik może trafiać do <b>prywatnego</b> repozytorium GitHub. Wtedy masz te same dane na telefonie i komputerze. Utwórz prywatne repozytorium (np. <code>gem-dane</code>) i token „fine-grained” z dostępem tylko do niego (uprawnienie <i>Contents: Read and write</i>). Token zostaje wyłącznie w tej przeglądarce.</p>
<label class="field">Repozytorium (login/nazwa)<input name="repo" placeholder="login/gem-dane" autocapitalize="none"></label>
<div class="two"><label class="field">Plik<input name="path" placeholder="portfel.json" autocapitalize="none"></label><label class="field">Token<input name="token" type="password" autocomplete="off" placeholder="github_pat_…"></label></div>
<p class="small muted" id="sync-status"></p>
</details>
<div class="dlg-actions"><span></span><span><button type="button" class="btn ghost" id="settings-cancel">Anuluj</button> <button type="submit" class="btn primary">Zapisz</button></span></div>
</form></dialog>`;

function clientData({ signals, explanation, config, podatki, research, library, meta }) {
  const tickerOf = (asset) => config.assets[asset]?.xtb?.ticker;
  const history = signals?.history?.map((h) => ({ forMonth: h.forMonth, ticker: tickerOf(h.asset) })) ?? [];
  if (signals) history.push({ forMonth: signals.official.forMonth, ticker: tickerOf(signals.official.decision.asset) });
  // Rynki GEM z notowaniami w różnych walutach (np. LYPS.PL, CSPX.UK i SXR8.DE to ten sam rynek „US”).
  const assetsLite = {};
  for (const [key, a] of Object.entries(config.assets)) {
    const listings = a.listings?.length ? a.listings : [{ ticker: a.xtb.ticker, currency: a.xtb.currency, exchange: a.xtb.exchange }];
    assetsLite[key] = { name: a.name, proxy: a.proxy, listings, xtb: { ticker: a.xtb.ticker, currency: a.xtb.currency, exchange: a.xtb.exchange } };
  }
  // Fundusze zgodne z sygnałem: wszystkie notowania wybranego rynku i odpowiedniki, których nie trzeba zamieniać (np. EXUS.DE).
  const chosen = explanation ? config.assets[explanation.target.key] : null;
  const accepted = chosen ? [...new Set([chosen.xtb.ticker, ...(chosen.listings ?? []).map((l) => l.ticker), ...(chosen.equivalents ?? [])])] : [];
  return {
    signal: explanation ? { ticker: explanation.target.ticker, asset: explanation.target.key, name: explanation.target.name, market: chosen.name, accepted, forMonth: signals.official.forMonth } : null,
    assetsLite,
    accountCurrencies: config.accountCurrencies,
    transitions: research?.transitions ?? {},
    signalHistory: history,
    // Do podglądu sygnału w ciągu dnia (na danych z data/teraz.js).
    preview: signals?.preview ? { asOf: signals.preview.asOf, returns: signals.preview.returns } : null,
    rules: signals?.rules ?? null,
    previous: signals?.official.decision.asset ?? null,
    nextDecision: signals?.nextDecisionDate ?? null,
    // Nowy sygnał czeka na kursy z ostatniej sesji miesiąca: nazwy rynków, których brakuje.
    pending: signals?.pending ? { missing: signals.pending.missing.map((k) => config.assets[k].name) } : null,
    updateUrl: meta.updateUrl ?? null,
    generatedAt: meta.generatedAt,
    instruments: Object.fromEntries(Object.entries(config.portfolio.instruments).map(([t, i]) => [t, { name: i.name, currency: i.currency, dist: Boolean(i.dist) }])),
    podatki: { limits: podatki.limits, oki: podatki.oki, ike: podatki.ike, ikze: podatki.ikze, belka: podatki.belka, taxForms: podatki.taxForms, brokers: podatki.brokers },
    switchStats: research?.switchStats ?? null,
    library: { editUrl: library?.editUrl ?? null },
  };
}

export function renderDashboard(payload) {
  const { signals, explanation, macro, news, ai, research, config, podatki, taxMonitor, meta, rynek } = payload;
  const now = new Date(meta.generatedAt);
  const banners = [];
  if (meta.demo) banners.push(`<div class="banner warn"><b>Tryb demonstracyjny.</b> ${esc(meta.demo)}</div>`);
  if (meta.error) banners.push(`<div class="banner err"><b>Ostatnie uruchomienie nie powiodło się:</b> ${esc(meta.error)}<br>Poniżej ostatni poprawny sygnał. Nie podejmuj decyzji, dopóki dane nie zostaną odświeżone.</div>`);
  for (const w of [...(signals?.warnings ?? []), ...(meta.warnings ?? [])]) banners.push(`<div class="banner warn">${esc(w)}</div>`);
  const local = localTime(now, 'Europe/Warsaw');
  const updated = `${datePL(local.date)}, ${local.time}`;
  const data = JSON.stringify(clientData(payload)).replace(/</g, '\\u003c');
  // Strona może łączyć się tylko z GitHub API (opcjonalna synchronizacja portfela) – żadnych zewnętrznych skryptów.
  const csp = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' https://api.github.com; worker-src 'self'; manifest-src 'self'; base-uri 'none'; object-src 'none'";
  return `<!doctype html><html lang="pl" class="cover-on covered"><head>${HEAD_COMMON}
<meta http-equiv="Content-Security-Policy" content="${csp}">
<title>GEM Monitor</title>
<script>try{if(!location.hash&&localStorage.getItem('gem.start')==='finanse')location.replace('finanse.html')}catch(e){}</script>
<style>${CSS}</style></head><body>
<header class="topbar"><div class="brand"><img src="icon-192.png" alt="">GEM Monitor <span>· XTB</span></div><div class="updated"><span class="long">aktualizacja ${esc(updated)}<br><span class="upd-live">${signals ? `notowania do ${esc(datePL(signals.lastDataDate))}` : ''}</span></span><span class="short upd-live">${signals ? `dane z ${esc(signals.lastDataDate.split('-').reverse().join('.'))}` : ''}</span></div>${coverButton()}<button class="icon-btn" id="btn-settings" aria-label="Ustawienia">${icon('settings')}</button></header>
${navHtml('index')}
<main>
${banners.join('\n')}
${subnavHtml('gem', 'GEM')}
<section id="tab-sygnal" class="tabpanel">${signalTab({ signals, explanation, config, research })}${aiGemCard(ai)}</section>
<section id="tab-portfel" class="tabpanel"><div id="portfel-root"><p class="muted">Ładowanie portfela…</p></div><noscript><p>Portfel wymaga włączonej obsługi JavaScript.</p></noscript></section>
${subnavHtml('rynki', 'Rynki')}
<section id="tab-rynki" class="tabpanel">${rynkiTab({ macro, news, rynek })}</section>
<section id="tab-instrumenty" class="tabpanel"><div id="instrumenty-root"><p class="muted">Ładowanie…</p></div><noscript><p>Wyszukiwarka wymaga włączonej obsługi JavaScript.</p></noscript></section>
<section id="tab-podatki" class="tabpanel">${podatkiTab({ podatki, research, taxMonitor, now })}</section>
<footer><p><b>To nie jest porada inwestycyjna ani podatkowa.</b> Narzędzie mechanicznie realizuje opublikowaną strategię GEM (G. Antonacci, „Dual Momentum Investing”, 2014), opisuje rynki i obowiązujące przepisy. Notatki i statystyki rynkowe mają charakter edukacyjny i nie są rekomendacją inwestycyjną. Decyzje i ich skutki należą do Ciebie.</p><p>Źródła danych: ${esc(meta.dataSource ?? '–')}; FRED; NBP; GPW; ING TFI; <a href="https://www.coingecko.com/" target="_blank" rel="noopener">CoinGecko</a> (kryptowaluty i bieżące kursy walut); kanały RSS. Instrumenty sprawdzone w ofercie XTB (xtb.com/pl) w grudniu 2026 r.</p></footer>
</main>
<div class="toast" id="toast" role="status" hidden></div>
${TX_DIALOG}
${XTB_DIALOG}
${SETTINGS_DIALOG(podatki)}
<script id="gem-data" type="application/json">${data}</script>
<script defer src="data/ceny.js"></script>
<script type="module">${clientBundle(GEM_SCRIPTS)}</script>
</body></html>`;
}

export async function writeDashboard(dir, payload) {
  await mkdir(path.join(dir, 'data'), { recursive: true });
  await writeFile(path.join(dir, 'index.html'), renderDashboard(payload));
  const { config, research, podatki, prices, library, ...rest } = payload;
  await writeLibrary(dir, library ?? {});
  await writeFunds(dir, library?.funds);
  await writeGold(dir, library?.gold);
  await writeCrypto(dir, library?.crypto);
  await writeBonds(dir, library?.bonds);
  await writeFile(path.join(dir, 'data', 'latest.json'), JSON.stringify(rest, null, 1));
  if (prices) await writeFile(path.join(dir, 'data', 'prices.json'), JSON.stringify(prices)); // stan do kolejnej aktualizacji
  await writeDataScript(dir, 'ceny.js', 'GEM_CENY', pagePrices(prices, config)); // to samo dla stron aplikacji
  await writeFile(
    path.join(dir, 'manifest.webmanifest'),
    JSON.stringify(
      {
        name: 'GEM Monitor · XTB',
        short_name: 'GEM',
        start_url: './',
        display: 'standalone',
        background_color: '#0b1220',
        theme_color: '#112040',
        lang: 'pl',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
      null,
      1,
    ),
  );
  for (const size of [180, 192, 512]) await writeFile(path.join(dir, `icon-${size}.png`), appIcon(size));
  await writeFile(path.join(dir, '.nojekyll'), '');
  // Import dynamiczny: financePage.js korzysta ze stylów i nawigacji z tego modułu.
  const { renderFinancePage, serviceWorker } = await import('./financePage.js');
  await writeFile(path.join(dir, 'finanse.html'), renderFinancePage({ podatki, generatedAt: payload.meta?.generatedAt }));
  await writeFile(path.join(dir, 'sw.js'), serviceWorker(payload.meta?.generatedAt ?? new Date().toISOString()));
}
