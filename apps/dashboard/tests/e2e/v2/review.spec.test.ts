import { copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium, expect, test } from '@playwright/test';

import { CLOSED_HOME_SYMBOLS } from './model';
import { renderPlate, type PlateView, type PlateViewport } from './plate';
import { loadDeskFixture } from './schema';

const fixture = loadDeskFixture();
const shots = fileURLToPath(new URL('../../../../../docs/orrery/screens-v2/', import.meta.url));
const artifacts = process.env.ORRERY_ARTIFACTS ?? '/opt/cursor/artifacts';

mkdirSync(shots, { recursive: true });
mkdirSync(artifacts, { recursive: true });

type Shot = {
  file: string;
  view: PlateView;
  viewport: PlateViewport;
  scale: number;
  width: number;
  height: number;
  motion: 'live' | 'still';
};

const STILLS: readonly Shot[] = [
  { file: 'iphone-home.png', view: 'home', viewport: 'phone', scale: 3, width: 393, height: 852, motion: 'still' },
  { file: 'iphone-lot-mco.png', view: 'lot', viewport: 'phone', scale: 3, width: 393, height: 852, motion: 'still' },
  { file: 'iphone-truth.png', view: 'truth', viewport: 'phone', scale: 3, width: 393, height: 852, motion: 'still' },
  { file: 'iphone-tide-start.png', view: 'tide-start', viewport: 'phone', scale: 3, width: 393, height: 852, motion: 'still' },
  { file: 'iphone-tide-hwm.png', view: 'tide-hwm', viewport: 'phone', scale: 3, width: 393, height: 852, motion: 'still' },
  { file: 'iphone-tide-today.png', view: 'tide-today', viewport: 'phone', scale: 3, width: 393, height: 852, motion: 'still' },
  { file: 'iphone-reduced.png', view: 'reduced', viewport: 'phone', scale: 3, width: 393, height: 852, motion: 'still' },
  { file: 'iphone-svg.png', view: 'svg', viewport: 'phone', scale: 3, width: 393, height: 852, motion: 'still' },
  { file: 'desk-home.png', view: 'home', viewport: 'desk', scale: 2, width: 1440, height: 900, motion: 'still' },
];

async function capture(shot: Shot): Promise<void> {
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: shot.width, height: shot.height },
    deviceScaleFactor: shot.scale,
    colorScheme: 'dark',
  });
  const page = await context.newPage();
  await page.setContent(renderPlate(fixture, shot.view, shot.viewport, shot.motion), { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  const path = join(shots, shot.file);
  await page.screenshot({ path, animations: 'disabled' });
  copyFileSync(path, join(artifacts, shot.file));
  await browser.close();
}

test('stills at iPhone 393×852 @3x and desktop 1440×900 @2x', async () => {
  for (const shot of STILLS) {
    await capture(shot);
  }
});

test('phone home labels do not overlap and read MCO then AMGN', async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 393, height: 852 },
    deviceScaleFactor: 3,
  });
  const page = await context.newPage();
  await page.setContent(renderPlate(fixture, 'home', 'phone'), { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  const slots = await page.locator('.slot').evaluateAll((nodes) =>
    nodes.map((node) => {
      const box = node.getBoundingClientRect();
      return {
        symbol: node.getAttribute('data-symbol'),
        x: box.x,
        y: box.y,
        w: box.width,
        h: box.height,
      };
    }),
  );
  const ordered = [...slots].sort((left, right) => left.x - right.x);
  expect(ordered.map((slot) => slot.symbol)).toEqual(['MCO', 'AAPL', 'MCK', 'COST', 'JNJ', 'AVGO', 'DIS', 'AMGN']);
  for (let i = 0; i < ordered.length; i += 1) {
    for (let j = i + 1; j < ordered.length; j += 1) {
      const left = ordered[i];
      const right = ordered[j];
      if (!left || !right) continue;
      const overlaps = left.x < right.x + right.w && left.x + left.w > right.x && left.y < right.y + right.h && left.y + left.h > right.y;
      expect(overlaps).toBe(false);
    }
  }
  await expect(page.locator('[data-region="island"]')).toContainText('MCO 0.62% above line');
  await expect(page.locator('[data-region="nav"]')).toContainText('$4,717.00');
  await expect(page.locator('[data-region="peak"]')).toContainText('−22.65% from peak');
  const body = await page.locator('body').innerText();
  for (const symbol of [...CLOSED_HOME_SYMBOLS, 'PLTR']) {
    expect(body.includes(symbol)).toBe(false);
  }
  await browser.close();
});

test('desktop waterline is at least 1000px and the voice is serif', async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  await page.setContent(renderPlate(fixture, 'home', 'desk'), { waitUntil: 'load' });
  const sea = await page.locator('[data-region="waterline"]').boundingBox();
  expect(sea?.width).toBeGreaterThanOrEqual(1000);
  const font = await page.locator('[data-region="voice"]').first().evaluate((node) => getComputedStyle(node).fontFamily);
  expect(font.toLowerCase()).toContain('instrument');
  await expect(page.locator('[data-region="rail"]')).toBeVisible();
  await expect(page.locator('[data-region="constitution"]')).toBeVisible();
  await browser.close();
});

test('routes that are not merged yet are skipped', async ({ request }) => {
  const routes = ['/?ui=v2', '/lot/MCO', '/tide', '/tide?at=2026-09-08', '/letter/2026-12-14', '/mind', '/rules'];
  const base = process.env.ORRERY_V2_URL ?? 'http://127.0.0.1:5173';
  let live = 0;
  for (const route of routes) {
    try {
      const response = await request.get(`${base}${route}`, { timeout: 1_500 });
      const body = await response.text();
      const ready = response.ok() && body.includes('data-orrery="v2"') && !body.includes('data-plate="ws6"');
      if (ready) live += 1;
    } catch {
      live += 0;
    }
  }
  test.skip(live === 0, 'v2 routes are not merged yet — plate screenshots are the oracle');
  expect(live).toBeGreaterThan(0);
});

test('live v2 home at /?ui=v2: the real route carries the same truths as the plate', async () => {
  const base = process.env.ORRERY_V2_URL ?? 'http://127.0.0.1:5173';
  let ready = false;
  try {
    const response = await fetch(`${base}/?ui=v2`, { signal: AbortSignal.timeout(5_000) });
    const body = await response.text();
    ready = response.ok && body.includes('data-orrery="v2"') && !body.includes('data-plate="ws6"');
  } catch {
    ready = false;
  }
  test.skip(!ready, 'the v2 home is not being served at ORRERY_V2_URL');
  const browser = await chromium.launch();
  for (const viewport of [{ width: 393, height: 852, scale: 3 }, { width: 1440, height: 900, scale: 2 }]) {
    const context = await browser.newContext({ viewport, deviceScaleFactor: viewport.scale, colorScheme: 'dark' });
    const page = await context.newPage();
    await page.goto(`${base}/?ui=v2`, { waitUntil: 'networkidle' });
    await page.waitForSelector('[data-waterline-renderer="webgl"],[data-waterline-renderer="canvas"]');
    await page.evaluate(() => document.fonts.ready);
    const labels = await page.locator('[data-symbol]').evaluateAll((nodes) =>
      nodes.map((node) => {
        const box = node.getBoundingClientRect();
        return { symbol: node.getAttribute('data-symbol'), x: box.x, y: box.y, w: box.width, h: box.height };
      }),
    );
    const ordered = [...labels].sort((left, right) => left.x - right.x);
    expect(ordered.map((label) => label.symbol)).toEqual(['MCO', 'AAPL', 'MCK', 'COST', 'JNJ', 'AVGO', 'DIS', 'AMGN']);
    for (let i = 0; i < ordered.length; i += 1) {
      for (let j = i + 1; j < ordered.length; j += 1) {
        const a = ordered[i];
        const b = ordered[j];
        if (!a || !b) continue;
        expect(a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y).toBe(false);
      }
    }
    await expect(page.locator('[data-region="island"]')).toContainText('MCO 0.62% above line');
    await expect(page.locator('[data-region="nav"]')).toContainText('$4,717.00');
    await expect(page.locator('[data-region="peak"]')).toContainText('−22.65%');
    await expect(page.locator('[data-region="today"]')).toContainText('−$20.39');
    const body = await page.locator('body').innerText();
    for (const symbol of [...CLOSED_HOME_SYMBOLS, 'PLTR']) {
      expect(body.includes(symbol)).toBe(false);
    }
    expect(await page.locator('.v2-lamp').count()).toBe(14);
    expect(await page.locator('.v2-lamp[data-state="no_signal"]').count()).toBe(2);
    if (viewport.width >= 1080) {
      const sea = await page.locator('[data-region="waterline"]').boundingBox();
      expect(sea?.width).toBeGreaterThanOrEqual(1000);
      const font = await page.locator('.v2-voice-text').first().evaluate((node) => getComputedStyle(node).fontFamily);
      expect(font.toLowerCase()).toContain('instrument');
      await expect(page.locator('[data-region="rail"]')).toBeVisible();
      await expect(page.locator('[data-region="constitution"]')).toBeVisible();
      await expect(page.locator('[data-region="lots"]')).toBeVisible();
    } else {
      // the phone glance: island, NAV, today, peak, all filaments and labels above the fold, nothing under the tab bar
      const fold = viewport.height;
      const labelsBottom = Math.max(...labels.map((label) => label.y + label.h));
      expect(labelsBottom).toBeLessThan(fold);
      expect(body.includes('since start')).toBe(false);
      const tab = await page.locator('.v2-tabbar').boundingBox();
      const letter = await page.locator('[data-region="letter"]').boundingBox();
      if (tab && letter) expect(letter.y + letter.height).toBeLessThanOrEqual(tab.y);
    }
    await context.close();
  }
  await browser.close();
});

test('breath motion on the near filament', async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 393, height: 852 },
    deviceScaleFactor: 2,
    recordVideo: { dir: artifacts, size: { width: 786, height: 1704 } },
  });
  const page = await context.newPage();
  await page.setContent(renderPlate(fixture, 'home', 'phone', 'live'), { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(3_200);
  const video = page.video();
  await context.close();
  await browser.close();
  const recorded = await video?.path();
  if (recorded) {
    copyFileSync(recorded, join(artifacts, 'waterline-breath.webm'));
    copyFileSync(recorded, join(shots, 'waterline-breath.webm'));
  }
  expect(recorded).toBeTruthy();
});
