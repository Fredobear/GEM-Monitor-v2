// Okna aplikacji na telefonie: klawiatura iPhone'a zasłania dół strony, zamiast ją zmniejszyć, więc okno musi się
// kończyć nad nią, a pole, w którym się pisze, nie może zniknąć pod stopką z „Zapisz”.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dialogArea, dialogShift } from '../src/client/dialogs.js';

test('okno nad klawiaturą: widoczny obszar strony, gdy klawiatura jest otwarta', () => {
  const page = 812;
  assert.deepEqual(dialogArea({ height: 435.6, offsetTop: 0, scale: 1 }, page), { top: 0, height: 435 });
  assert.deepEqual(dialogArea({ height: 435.6, offsetTop: 120.4, scale: 1 }, page), { top: 120, height: 435 });
});

test('okno nad klawiaturą: bez klawiatury okno zostaje na swoim miejscu', () => {
  const page = 812;
  assert.equal(dialogArea(undefined, page), null); // przeglądarka bez tej funkcji
  assert.equal(dialogArea({ height: 812, offsetTop: 0, scale: 1 }, page), null);
  assert.equal(dialogArea({ height: 725, offsetTop: 0, scale: 1 }, page), null); // pasek adresu Safari
  assert.equal(dialogArea({ height: 406, offsetTop: 100, scale: 2 }, page), null); // strona powiększona palcami
});

test('przewinięcie okna: pole ma być widoczne w całości między górą okna a stopką', () => {
  assert.equal(dialogShift({ top: 120, bottom: 170 }, 350), 0);
  assert.equal(dialogShift({ top: 500, bottom: 550 }, 350), 212); // pod stopką
  assert.equal(dialogShift({ top: -40, bottom: 10 }, 350), -52); // nad oknem
  assert.equal(dialogShift({ top: 100, bottom: 700 }, 350), 88); // wyższe niż okno: od góry
});
