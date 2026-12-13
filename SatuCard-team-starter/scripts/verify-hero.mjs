import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('..', import.meta.url));
const output = resolve(process.env.HERO_OUTPUT_DIR || resolve(tmpdir(), 'satucard-hero-3d-preview'));
await mkdir(output, { recursive: true });
const origin = 'http://127.0.0.1:8786';
const browser = await chromium.launch({
  headless: true,
  channel: process.env.BROWSER_CHANNEL || 'msedge',
  args: ['--use-gl=angle', '--enable-webgl', '--ignore-gpu-blocklist']
});
const mime = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2'
};

async function routing(context, requestedUrls) {
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    requestedUrls?.push(url.pathname);
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { available: false, projects: [] } });
    const file = resolve(root, '.' + url.pathname);
    if (!file.startsWith(resolve(root) + sep) || !existsSync(file)) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ path: file, contentType: mime[extname(file)] });
  });
}

try {
  // Full responsive & workflow checks across 320, 390, 768, 1440 px
  for (const width of [320, 390, 768, 1440]) {
    const isPhone = width <= 767;
    const requestedUrls = [];
    const context = await browser.newContext({
      viewport: { width, height: isPhone ? 844 : 900 },
      hasTouch: isPhone,
      isMobile: isPhone,
      acceptDownloads: true
    });
    await routing(context, requestedUrls);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));

    await page.goto(origin + '/index.html');
    await page.locator('[data-slot="0"] canvas:visible').waitFor();
    assert.equal(await page.locator('#try-styles,.poster-motion,.cover-frame').count(), 0);
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    assert.ok(!requestedUrls.some(p => /hero-3d|three\.bundle/.test(p)));
    if (isPhone) {
      assert.equal(await page.locator('#fan-deck').isVisible(), false);
      assert.equal(await page.locator('#tagline-heading .tagline-word').count(), 0);
      assert.equal(await page.locator('.site-header').evaluate(header => getComputedStyle(header).backdropFilter), 'none');
      assert.equal(await page.locator('canvas[data-mark-card].rendered').count(), 0);
      const sample = page.locator('canvas[data-mark-card]').first();
      await sample.locator('..').scrollIntoViewIfNeeded();
      await page.waitForFunction(() => document.querySelector('canvas[data-mark-card]').classList.contains('rendered'));
      await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    }

    assert.equal((await page.locator('#home-title').textContent()).trim(), 'Карточка товара из вашего фото');
    assert.equal((await page.locator('#hero-create-cta').textContent()).trim(), 'Создать карточку');

    if (width === 390) await page.screenshot({ path: resolve(output, 'mobile-390-light.png') });
    if (width === 320) await page.screenshot({ path: resolve(output, 'mobile-320-light.png') });
    if (width === 768) await page.screenshot({ path: resolve(output, 'tablet-768-light.png') });

    await page.locator('[data-turn="1"]').click();
    assert.equal(await page.locator('[data-slot="0"]').getAttribute('data-poster'), 'matcha_set');
    // Full seller workflow: "Создать карточку" -> mini-editor -> upload photo -> download PNG
    await page.locator('#hero-create-cta').click();
    await page.locator('#home-studio:visible').waitFor();
    await page.locator('#home-studio [data-hero-style=bold]').click();
    assert.equal(await page.locator('#home-studio [data-hero-style=bold]').getAttribute('aria-pressed'), 'true');
    await page.locator('#quick-file').setInputFiles(resolve(root, 'assets/images/ceramics.jpg'));
    await page.waitForFunction(() => document.getElementById('quick-status').textContent.includes('Фото загружено'));
    await page.locator('#quick-title').fill('Кружка ручной работы');
    await page.locator('#quick-price').fill('5900');
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 10000 }),
      page.locator('#quick-png').click()
    ]);
    assert.equal(await download.failure(), null);
    const pngPath = resolve(output, `quick-export-${width}.png`);
    await download.saveAs(pngPath);
    const bytes = await readFile(pngPath);
    assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [900, 1125]);

    // Check dark theme + Kazakh interface without overflow
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.locator('[data-theme-toggle]').click();
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, `Overflow in dark mode at ${width}px`);
    if (width === 390) {

      await page.waitForTimeout(260);
      await page.screenshot({ path: resolve(output, 'mobile-390-dark.png') });
    }

    await page.evaluate(() => window.SATUCARD_LANGUAGE.setLanguage('kk'));
    assert.match(await page.locator('#home-title').textContent(), /Фотоңыздан/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, `Overflow in Kazakh mode at ${width}px`);
    await page.evaluate(() => window.SATUCARD_LANGUAGE.setLanguage('ru'));

    await page.emulateMedia({ reducedMotion: 'reduce' });
    assert.equal(await page.locator('.satellite').first().evaluate(el => getComputedStyle(el).animationName), 'none');
    assert.deepEqual(errors, []);
    await context.close();
    console.log('Poster workflow, styles, PNG, RU/KK and both themes passed at', width);
  }

  // No-JavaScript fallback
  {
    const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
    await routing(context);
    const page = await context.newPage();
    await page.goto(origin + '/index.html');
    assert.equal(await page.locator('[data-poster=perfume] img').isVisible(), true);
    assert.equal(await page.locator('#hero-create-cta').getAttribute('href'), '#quick-start');
    assert.equal(await page.locator('#quick-fallback a').isVisible(), true);
    await context.close();
    console.log('No-JavaScript fallback passed. Output:', output);
  }
} finally {
  await browser.close();
}
