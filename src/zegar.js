// Aktualizacje co pół godziny bez polegania na harmonogramie GitHuba, który spóźnia się o kilka godzin albo nie rusza.
// Każda aktualizacja (.github/workflows/gem.yml) włącza na początku odliczanie (zegar.yml). To osobne uruchomienie czeka
// w środowisku „zegar”, aż minie ustawiony tam czas (nie zajmuje wtedy serwera), i włącza następną aktualizację.
// Działa zawsze tylko najnowsze odliczanie, więc łańcuch jest jeden, choćby aktualizacje włączało kilka rzeczy naraz.
// Harmonogram zostaje w zapasie: gdy coś przerwie łańcuch, wznawia go pierwsza aktualizacja, która ruszy.
import { fetchWithRetry } from './lib/http.js';

// Krótsze czekanie znaczy, że w środowisku nie ma czasomierza. Bez tej granicy aktualizacje ruszałyby jedna po drugiej.
const MIN_WAIT_MS = 10 * 60 * 1000;
// Tyle czasu ma następna aktualizacja na włączenie własnego odliczania.
const HANDOVER_MS = 5 * 60 * 1000;
const CHECK_EVERY_MS = 15 * 1000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const workflowApi = ({ GITHUB_API_URL: api = 'https://api.github.com', GITHUB_REPOSITORY: repo, GITHUB_TOKEN: token }, fetchImpl) => async (path, body) => {
  if (!repo || !token) throw new Error('To polecenie działa tylko w GitHub Actions.');
  const res = await fetchImpl(`${api}/repos/${repo}/actions/workflows/${path}`, {
    label: 'GitHub',
    method: body ? 'POST' : 'GET',
    body: body && JSON.stringify(body),
    headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}` },
    retries: 6, // kolejne próby przez ok. 2 minuty, żeby chwilowa awaria nie przerwała łańcucha
  });
  if (!res.ok) throw new Error(`GitHub (${path}): HTTP ${res.status}, ${(await res.json().catch(() => null))?.message ?? 'bez opisu'}`);
  return res;
};

/** Włącza odliczanie do następnej aktualizacji. Poprzednie, jeśli jeszcze trwa, skończy się samo (zob. startNext). */
export async function startTimer({ env = process.env, fetchImpl = fetchWithRetry } = {}) {
  await workflowApi(env, fetchImpl)('zegar.yml/dispatches', { ref: env.GITHUB_REF_NAME });
}

/**
 * Po odliczeniu włącza następną aktualizację i czeka, aż ta włączy własne odliczanie. Gdy się to nie uda, kończy się
 * błędem, a wtedy GitHub rozpoczyna próbę zapasową (zegar.yml). Zwraca false, gdy odlicza już nowsze uruchomienie.
 */
export async function startNext({ env = process.env, now = new Date(), fetchImpl = fetchWithRetry, wait = sleep } = {}) {
  const call = workflowApi(env, fetchImpl);
  const own = Number(env.GITHUB_RUN_NUMBER);
  const timers = async () => (await (await call('zegar.yml/runs?per_page=10')).json()).workflow_runs;
  const hasNewer = (runs) => runs.some((r) => r.run_number > own && r.status !== 'completed');

  const runs = await timers();
  if (hasNewer(runs)) return false;
  const created = runs.find((r) => r.run_number === own)?.created_at;
  if (!created || now - new Date(created) < MIN_WAIT_MS) {
    throw new Error('Zegar nie odlicza czasu, więc następna aktualizacja sama nie ruszy. Ustaw go w repozytorium: Settings → Environments → zegar → Wait timer, wpisz 30 i zapisz (Save protection rules).');
  }
  await call('gem.yml/dispatches', { ref: env.GITHUB_REF_NAME, inputs: { automat: 'true' } });
  for (let waited = 0; waited < HANDOVER_MS; waited += CHECK_EVERY_MS) {
    await wait(CHECK_EVERY_MS);
    if (hasNewer(await timers())) return true;
  }
  throw new Error('Następna aktualizacja nie ruszyła w ciągu 5 minut (zwykle to awaria GitHuba: githubstatus.com).');
}
