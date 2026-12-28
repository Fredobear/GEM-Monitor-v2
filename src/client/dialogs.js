// Okna aplikacji (dialog) – wspólne dla obu stron. Na telefonie okno stoi przy dolnej krawędzi, a klawiatura iPhone'a
// zasłania dół strony, zamiast ją zmniejszyć. Dlatego przy otwartej klawiaturze okno kończy się nad nią (klasa „kb”
// i style w src/dashboard.js): „Zapisz” widać także podczas pisania.

/** Widoczny obszar strony nad klawiaturą ({ top, height } w pikselach) albo null, gdy klawiatura jest zamknięta. */
export function dialogArea(vv, pageHeight) {
  // Mała różnica to pasek adresu przeglądarki, a skala inna niż 1 – strona powiększona palcami.
  if (!vv || Math.abs(vv.scale - 1) > 0.01 || pageHeight - vv.height < 120) return null;
  return { top: Math.round(vv.offsetTop), height: Math.floor(vv.height) };
}

/** O ile przewinąć okno, żeby pole (top i bottom względem okna) było w całości nad stopką, która zaczyna się na visible. */
export function dialogShift({ top, bottom }, visible, gap = 12) {
  if (top < gap) return top - gap;
  return Math.max(0, Math.min(bottom + gap - visible, top - gap));
}

/** Otwiera okno od góry. field – pole, w którym od razu ma stanąć kursor (na telefonie otworzy się klawiatura). */
export function dialogOpen(dlg, field = null) {
  if (dlg.showModal) dlg.showModal();
  else dlg.setAttribute('open', '');
  dlg.scrollTop = 0;
  field?.focus();
}

/** Pilnuje, żeby otwarte okno mieściło się nad klawiaturą, a pole z kursorem było widoczne. */
export function dialogKeyboard() {
  const vv = window.visualViewport;
  if (!vv) return;
  const root = document.documentElement;
  const fit = () => {
    const area = dialogArea(vv, Math.max(window.innerHeight, root.clientHeight));
    root.classList.toggle('kb', Boolean(area));
    if (!area) return;
    root.style.setProperty('--kb-top', `${area.top}px`);
    root.style.setProperty('--kb-height', `${area.height}px`);
    const field = document.activeElement;
    const dlg = field?.closest?.('dialog[open]');
    if (!dlg) return;
    const box = dlg.getBoundingClientRect();
    const r = field.getBoundingClientRect();
    const foot = dlg.querySelector('.dlg-actions')?.offsetHeight ?? 0;
    dlg.scrollTop += dialogShift({ top: r.top - box.top, bottom: r.bottom - box.top }, box.height - foot);
  };
  vv.addEventListener('resize', fit);
  vv.addEventListener('scroll', fit);
}
