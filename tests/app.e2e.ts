import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import jsQR from 'jsqr';
import { PNG } from 'pngjs';

function decode(buffer: Buffer): string | null {
  const png = PNG.sync.read(buffer);
  const code = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
  return code && Buffer.from(code.binaryData).toString('utf8');
}

const input = (page: Page) => page.getByLabel('網址或文字');
const qrImage = (page: Page) => page.getByRole('img', { name: '產生的 QR Code' });
const downloadButton = (page: Page) => page.getByRole('button', { name: /下載/ });
const shareButton = (page: Page) => page.getByRole('button', { name: /分享/ });

async function download(page: Page) {
  const [file] = await Promise.all([page.waitForEvent('download'), downloadButton(page).click()]);
  return { name: file.suggestedFilename(), data: await readFile(await file.path()) };
}

// Headless Chromium has no share sheet, so pretend one exists that ends with the given error.
async function fakeShare(page: Page, errorName: string | null) {
  await page.addInitScript((name) => {
    navigator.canShare = () => true;
    let open = false;
    navigator.share = async () => {
      if (open) throw new DOMException('already open', 'InvalidStateError');
      open = true;
      await new Promise((resolve) => setTimeout(resolve, 200));
      open = false;
      if (name) throw new DOMException('failed', name);
    };
  }, errorName);
}

test('typing shows a code, and the download decodes to the same content', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
  page.on('pageerror', (error) => problems.push(error.message));
  await page.goto('');
  await expect(page.getByText('QR Code 會顯示在這裡')).toBeVisible();
  await expect(downloadButton(page)).toHaveCount(0);

  for (const content of ['https://example.com/a?b=1', '繁體中文\n第二行 🎉']) {
    await input(page).fill(` ${content}\u200B`);
    await expect(qrImage(page)).toBeVisible();
    const file = await download(page);
    expect(file.name).toBe('qrcode.png');
    expect(PNG.sync.read(file.data).width).toBe(1024);
    expect(decode(file.data)).toBe(content);
  }

  await input(page).fill('');
  await expect(qrImage(page)).toHaveCount(0);
  expect(problems).toEqual([]);
});

test('downloading right after fast edits gives the latest content', async ({ page }) => {
  await page.goto('');
  for (let i = 0; i < 20; i++) await input(page).fill(`version ${i}`);
  expect(decode((await download(page)).data)).toBe('version 19');
});

test('the content never leaves the page, and it works offline', async ({ page, context, baseURL }) => {
  const urls: string[] = [];
  page.on('request', (request) => urls.push(request.url()));
  await page.goto('');
  await context.setOffline(true);
  await input(page).fill('secret-content');
  expect(decode((await download(page)).data)).toBe('secret-content');
  expect(urls.filter((url) => !/^(data|blob):/.test(url) && !url.startsWith(baseURL!))).toEqual([]);
  expect(urls.filter((url) => url.includes('secret-content'))).toEqual([]);
});

test('the content security policy blocks connections and injected scripts', async ({ page }) => {
  await page.goto('');
  const blocked = await page.evaluate(async () => {
    const directives: string[] = [];
    document.addEventListener('securitypolicyviolation', (e) => directives.push(e.effectiveDirective));
    await fetch('https://example.com/?leak').catch(() => {});
    new Image().src = 'https://example.com/?leak';
    const script = document.createElement('script');
    script.textContent = 'window.injected = true';
    document.head.append(script);
    await new Promise((resolve) => setTimeout(resolve, 200));
    return { directives: directives.sort(), injected: 'injected' in window };
  });
  expect(blocked).toEqual({ directives: ['connect-src', 'img-src', 'script-src-elem'], injected: false });
});

test('too long and dense content is explained', async ({ page }) => {
  await page.goto('');
  await input(page).fill('測'.repeat(778));
  await expect(page.getByText(/內容太長/)).toBeVisible();
  await expect(input(page)).toHaveAttribute('aria-invalid', 'true');
  await expect(downloadButton(page)).toHaveCount(0);
  await input(page).fill('測'.repeat(300));
  await expect(page.getByText(/內容太長/)).toHaveCount(0);
  await expect(page.getByText(/比較難掃描/)).toBeVisible();
  await input(page).fill('ok');
  await expect(page.getByText(/比較難掃描/)).toHaveCount(0);
  await expect(page.getByRole('status')).toHaveText('已產生 QR Code。');
});

test('cancelling the share sheet or tapping share twice is not an error', async ({ page }) => {
  await fakeShare(page, 'AbortError');
  await page.goto('');
  await input(page).fill('abc');
  await shareButton(page).dblclick();
  await page.waitForTimeout(500);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('a share error disappears on edit and does not come back', async ({ page }) => {
  await fakeShare(page, 'NotAllowedError');
  await page.goto('');
  await input(page).fill('A');
  await shareButton(page).click();
  await expect(page.getByRole('alert')).toContainText('無法開啟分享選單');
  await input(page).fill('AB');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await input(page).fill('A');
  await expect(qrImage(page)).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await shareButton(page).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await download(page);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

for (const [name, value] of [['random', null], ['blank', 255]] as const) {
  test(`no unusable image when the browser returns ${name} canvas pixels`, async ({ page }) => {
    await page.addInitScript((fill) => {
      const original = CanvasRenderingContext2D.prototype.getImageData;
      CanvasRenderingContext2D.prototype.getImageData = function (...args) {
        const image = original.apply(this, args);
        image.data.forEach((_, i) => (image.data[i] = fill ?? Math.random() * 256));
        return image;
      };
    }, value);
    await page.goto('');
    await input(page).fill('abc');
    await expect(page.getByText(/隱私保護功能/)).toBeVisible();
    await expect(qrImage(page)).toHaveCount(0);
    await expect(downloadButton(page)).toHaveCount(0);
  });
}

test('the preview keeps its shape and corners on a narrow page with large text', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('');
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
  await input(page).fill('https://example.com');
  const box = (await qrImage(page).boundingBox())!;
  expect(Math.abs(box.width - box.height)).toBeLessThan(1);
  await expect(qrImage(page)).toHaveCSS('border-radius', '0px');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test.describe('in LINE', () => {
  test.use({ userAgent: 'Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 (KHTML, like Gecko) Safari Line/14.0.0' });
  test('explains how to save and links to the default browser', async ({ page }) => {
    await page.goto('');
    await input(page).fill('abc');
    await expect(page.getByText(/LINE 的內建瀏覽器/)).toBeVisible();
    await expect(page.getByRole('link', { name: '用預設瀏覽器開啟' })).toHaveAttribute(
      'href',
      /\?openExternalBrowser=1$/,
    );
  });
});

test('keyboard only, with a focus outline in high-contrast mode', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await page.goto('');
  await page.keyboard.press('Tab');
  await expect(input(page)).toBeFocused();
  await expect(input(page)).not.toHaveCSS('outline-style', 'none');
  await page.keyboard.type('keyboard');
  await expect(qrImage(page)).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(downloadButton(page)).toBeFocused();
  await expect(downloadButton(page)).not.toHaveCSS('outline-style', 'none');
  await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')]);
});
