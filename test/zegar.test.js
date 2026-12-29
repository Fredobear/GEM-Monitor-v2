// Łańcuch aktualizacji: odliczanie, uruchamianie następnej (src/zegar.js) i pliki GitHub Actions, które z tego korzystają.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { startNext, startTimer } from '../src/zegar.js';

const API = 'https://api.github.test/repos/ktos/gem/actions/workflows';
const env = { GITHUB_API_URL: 'https://api.github.test', GITHUB_REPOSITORY: 'ktos/gem', GITHUB_REF_NAME: 'main', GITHUB_RUN_NUMBER: '7', GITHUB_TOKEN: 'tajny-token' };
const now = new Date('2026-12-28T10:30:20Z');
const timerRun = (number, created, status = 'waiting') => ({ run_number: number, created_at: created, status });
const own = timerRun(7, '2026-12-28T10:00:00Z', 'in_progress');
const UPDATE = { url: `${API}/gem.yml/dispatches`, body: { ref: 'main', inputs: { automat: 'true' } } };

// Udawany GitHub: zapisuje zapytania, na listę uruchomień zegara odpowiada runs, a na uruchomienie – kodem status.
function github({ runs = [], status = 200, message = 'ok' } = {}) {
  const calls = [];
  const fetchImpl = async (url, { method = 'GET', body, headers } = {}) => {
    calls.push({ method, url, headers, body: body ? JSON.parse(body) : null });
    return method === 'GET' ? Response.json({ total_count: runs.length, workflow_runs: runs }) : Response.json({ message }, { status });
  };
  return { fetchImpl, calls, runs, started: () => calls.filter((c) => c.method === 'POST').map(({ url, body }) => ({ url, body })) };
}

test('aktualizacja włącza odliczanie do następnej', async () => {
  const gh = github();
  await startTimer({ env, fetchImpl: gh.fetchImpl });
  assert.deepEqual(gh.started(), [{ url: `${API}/zegar.yml/dispatches`, body: { ref: 'main' } }]);
  assert.equal(gh.calls[0].headers.Authorization, 'Bearer tajny-token');
});

test('po odliczeniu rusza następna aktualizacja, a odliczanie kończy się dopiero, gdy ta włączy własne', async () => {
  const gh = github({ runs: [own] });
  let waits = 0;
  const wait = async () => {
    if (++waits === 3) gh.runs.unshift(timerRun(8, '2026-12-28T10:31:05Z'));
  };
  assert.equal(await startNext({ env, now, wait, fetchImpl: gh.fetchImpl }), true);
  assert.deepEqual([gh.started(), waits], [[UPDATE], 3]);
});

test('następna aktualizacja nie ruszyła: błąd, żeby GitHub włączył próbę zapasową', async () => {
  const gh = github({ runs: [own] });
  let waited = 0;
  const wait = async (ms) => { waited += ms; };
  await assert.rejects(startNext({ env, now, wait, fetchImpl: gh.fetchImpl }), /nie ruszyła/);
  assert.deepEqual([gh.started(), waited], [[UPDATE], 5 * 60 * 1000]);
});

test('łańcuch jest jeden: gdy odlicza już nowsze uruchomienie, starsze kończy się bez działania', async () => {
  const gh = github({ runs: [timerRun(8, '2026-12-28T10:20:00Z'), own] });
  assert.equal(await startNext({ env, now, fetchImpl: gh.fetchImpl }), false);
  assert.deepEqual(gh.started(), []);
});

test('nowsze odliczanie, które się nie powiodło, nie przerywa łańcucha', async () => {
  const gh = github({ runs: [timerRun(8, '2026-12-28T10:20:00Z', 'completed'), own] });
  const wait = async () => { gh.runs.unshift(timerRun(9, '2026-12-28T10:31:05Z')); };
  assert.equal(await startNext({ env, now, wait, fetchImpl: gh.fetchImpl }), true);
  assert.deepEqual(gh.started(), [UPDATE]);
});

test('bez czasomierza w środowisku łańcuch się zatrzymuje, zamiast uruchamiać aktualizacje jedna po drugiej', async () => {
  // Uruchomienie sprzed kilkunastu sekund: GitHub na nic nie czekał. Tak świeżego może też jeszcze nie być na liście.
  for (const runs of [[timerRun(7, '2026-12-28T10:30:05Z')], [timerRun(6, '2026-12-28T09:00:00Z')], []]) {
    const gh = github({ runs });
    await assert.rejects(startNext({ env, now, fetchImpl: gh.fetchImpl }), /Settings → Environments → zegar → Wait timer/);
    assert.deepEqual(gh.started(), []);
  }
});

test('odmowa GitHuba kończy się błędem z powodem, ale bez tokenu', async () => {
  const gh = github({ status: 403, message: 'Resource not accessible by integration' });
  await assert.rejects(startTimer({ env, fetchImpl: gh.fetchImpl }), (err) => {
    assert.match(err.message, /HTTP 403.*Resource not accessible by integration/);
    assert.doesNotMatch(err.message, /tajny-token/);
    return true;
  });
  await assert.rejects(startTimer({ env: {}, fetchImpl: gh.fetchImpl }), /tylko w GitHub Actions/);
});

test('pliki GitHub Actions pasują do kodu łańcucha', async () => {
  const read = async (name) => (await readFile(new URL(`../.github/workflows/${name}`, import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
  const [gem, zegar] = await Promise.all([read('gem.yml'), read('zegar.yml')]);
  for (const yml of [gem, zegar]) assert.match(yml, /^permissions:\n(?: {2}.*\n)*? {2}actions: write$/m);
  // Odliczanie rusza przed aktualizacją i nie może jej zatrzymać, więc jedna nieudana nie przerywa łańcucha.
  const steps = gem.split(/\n {6}- /);
  const [start, update] = ['node src/cli.js zegar', 'node src/cli.js ${{'].map((cmd) => steps.findIndex((s) => s.includes(cmd)));
  assert.ok(start > 0 && start < update);
  assert.match(steps[start], /^ {8}continue-on-error: true\n {8}timeout-minutes: 3$/m);
  // Uruchomienie z łańcucha pracuje jak harmonogram, a ręczne „Run workflow” i nowy kod robią pełną aktualizację.
  assert.match(gem, /^ {6}automat:\n(?: {8}.*\n)*? {8}type: boolean\n {8}default: false$/m);
  assert.ok(gem.includes("${{ (github.event_name == 'schedule' || inputs.automat) && 'auto' || 'run' }}"));
  // Zapisy samego automatu (docs, state, research) nie mogą uruchamiać kolejnych aktualizacji.
  const paths = /^ {2}push:\n {4}branches: \[main\]\n {4}paths: \[(.+)\]$/m.exec(gem)?.[1].split(', ');
  assert.deepEqual(paths, ["'src/**'", "'config/**'", "'package.json'", "'.github/workflows/gem.yml'"]);
  // Odliczanie i próby zapasowe robią to samo, a próba rusza tylko wtedy, gdy żadna wcześniejsza się nie powiodła.
  const jobs = zegar.split(/^jobs:\n/m)[1].split(/^ {2}(?=\S+:\n)/m).slice(1);
  const names = jobs.map((job) => job.slice(0, job.indexOf(':')));
  assert.match(jobs[0], /^ {4}environment: &zegar\n {6}name: zegar\n {6}deployment: false\n {4}steps: &kroki\n/m);
  assert.match(jobs[0], /^ {8}run: node src\/cli\.js nastepna$/m);
  assert.equal(jobs.length, 9);
  for (const [i, job] of jobs.entries()) {
    if (i) assert.equal(job.trimEnd(), `${names[i]}:
    needs: [${names.slice(0, i).join(', ')}]
    if: \${{ !cancelled() && !contains(needs.*.result, 'success') }}
    runs-on: ubuntu-latest
    environment: *zegar
    steps: *kroki`);
  }
});
