import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { validateProject } from '../lib/projects.js';

const source = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const context = { module: { exports: {} }, window: {} };
for (const file of ['seller-tools.js', 'studio-renderer.js', 'product-samples.js']) {
  runInNewContext(source(file), context, { filename: file });
}
const { calculate, formatFacts, niches } = context.module.exports;
const { SATUCARD_RENDERER: renderer, SATUCARD_POSTER_SETTINGS: settingsFor, SATUCARD_POSTERS: posters } = context.window;

test('commission applies to the discounted price and overheads are per unit', () => {
  const result = calculate(10000, 5000, 500, 10, 20);
  assert.equal(result.price, 8000);
  assert.equal(result.fee, 800);
  assert.equal(result.profit, 1700);
  assert.equal(result.margin, 21.25);
  assert.equal(result.minimum, 6112);
  assert.equal(calculate(3400.75, 4000, 10.25, 0, 0).profit, -609.5);
});
test('invalid prices, negative costs and impossible percentages do not produce a quote', () => {
  for (const args of [[0,0,0,0,0], [10,-1,0,0,0], [NaN,0,0,0,0], [10,1,0,100,0], [10,1,0,0,100], [10,1,0,0,-1]]) {
    assert.equal(calculate(...args), null);
  }
});
test('each niche supports RU and KK and ignores unconfirmed properties', () => {
  assert.equal(Object.keys(niches).length, 9);
  for (const key of Object.keys(niches)) {
    for (const kk of [false, true]) {
      const facts = formatFacts(key, ['  A ', '  ', 'B'], kk);
      assert.equal(facts.length, 2);
      assert.ok(facts[0].endsWith(': A') && facts[1].endsWith(': B'));
      assert.equal(formatFacts(key, ['', '', ''], kk).length, 0);
    }
  }
  assert.equal(formatFacts('shoes', ['38'], false)[0], 'Размер: 38');
  assert.equal(formatFacts('beauty', ['50 мл'], true)[0], 'Көлемі: 50 мл');
});
test('storefront covers and visible design choices pass the cloud project validator', () => {
  const validate = settings => validateProject({ app: 'SatuCard', schemaVersion: 1, settings, photo: null, logo: null });
  for (const key of Object.keys(posters)) {
    const state = renderer.normalize(settingsFor(key));
    assert.equal(state.design.layout, 'poster');
    assert.equal(state.design.priceStyle, 'pill');
    assert.doesNotThrow(() => validate(state));
  }
  for (const [key, options] of Object.entries(renderer.designChoices)) {
    for (const option of options) assert.doesNotThrow(() => validate(renderer.normalize({ design: { [key]: option } })));
  }
  assert.throws(() => validate({ design: { layout: 'unlisted' } }));
});
