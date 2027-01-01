import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import jsQR from 'jsqr';
import { PNG } from 'pngjs';
import QRCode from 'qrcode';

function decode(buffer: Buffer): string | null {
  const png = PNG.sync.read(buffer);
  const code = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
  return code && Buffer.from(code.binaryData).toString('utf8');
}

const input = (page: Page) => page.getByRole('textbox', { name: '網址或文字' });
const qrImage = (page: Page) => page.getByRole('img', { name: '產生的 QR Code' });
const downloadButton = (page: Page) => page.getByRole('button', { name: /PNG/ });
const svgButton = (page: Page) => page.getByRole('button', { name: /SVG/ });
const copyButton = (page: Page) => page.getByRole('button', { name: '複製圖片' });
const wifiMode = (page: Page) => page.getByText('Wi-Fi', { exact: true });
const contactMode = (page: Page) => page.getByText('電子名片', { exact: true });
const contactField = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true });
const wifiName = (page: Page) => page.getByRole('textbox', { name: '網路名稱' });
const wifiPassword = (page: Page) => page.getByRole('textbox', { name: '密碼' });
const shareButton = (page: Page) => page.getByRole('button', { name: /分享/ });

const styleSummary = (page: Page) => page.getByText('自訂顏色、Logo 和文字');
const logoInput = (page: Page) => page.getByLabel(/(選擇|更換) Logo/);

function pngFile(width: number, height: number, color: [number, number, number]) {
  const png = new PNG({ width, height });
  for (let i = 0; i < png.data.length; i += 4) png.data.set([...color, 255], i);
  return { name: 'logo.png', mimeType: 'image/png', buffer: PNG.sync.write(png) };
}

function pixel(buffer: Buffer, x: number, y: number) {
  const png = PNG.sync.read(buffer);
  const start = (Math.floor(y * png.height) * png.width + Math.floor(x * png.width)) * 4;
  return [...png.data.subarray(start, start + 3)];
}

async function download(page: Page, button = downloadButton(page)) {
  const [file] = await Promise.all([page.waitForEvent('download'), button.click()]);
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

  for (const [content, name] of [
    ['https://example.com/a?b=1', 'qrcode-example.com.png'],
    ['繁體中文\n第二行 🎉', 'qrcode-繁體中文.png'],
  ]) {
    await input(page).fill(` ${content}\u200B`);
    await expect(qrImage(page)).toBeVisible();
    const file = await download(page);
    expect(file.name).toBe(name);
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
  // Unlike clicks, key presses do not wait: on a busy machine the page may still be empty.
  await expect(page.getByRole('radio', { name: '網址或文字' })).toBeAttached();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('radio', { name: '網址或文字' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(input(page)).toBeFocused();
  await expect(input(page)).not.toHaveCSS('outline-style', 'none');
  await page.keyboard.type('keyboard');
  await expect(qrImage(page)).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: '清除網址或文字' })).toBeFocused();
  await page.keyboard.press('Tab');
  const styleToggle = page.locator('summary');
  await expect(styleToggle).toBeFocused();
  await expect(styleToggle).not.toHaveCSS('outline-style', 'none');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('圖案顏色')).toBeFocused();
  await expect(page.getByLabel('圖案顏色')).not.toHaveCSS('outline-style', 'none');
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('圖案顏色')).toBeHidden();
  await page.keyboard.press('Tab');
  await expect(downloadButton(page)).toBeFocused();
  await expect(downloadButton(page)).not.toHaveCSS('outline-style', 'none');
  await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')]);
});

test('Wi-Fi: guides through the fields and makes a code to join the network', async ({ page }) => {
  await page.goto('');
  await wifiMode(page).click();
  await expect(page.getByText('請輸入網路名稱')).toBeVisible();
  await wifiName(page).fill('小明;咖啡館');
  await expect(page.getByText('請輸入密碼')).toBeVisible();
  await wifiPassword(page).fill('short');
  await expect(page.getByText('密碼至少要 8 個字元')).toBeVisible();
  await expect(downloadButton(page)).toHaveCount(0);
  await wifiPassword(page).fill('coffee2026');
  await expect(page.getByText('也看得到密碼')).toBeVisible();

  const file = await download(page);
  expect(decode(file.data)).toBe('WIFI:T:WPA;S:小明\\;咖啡館;P:coffee2026;;');
  expect(file.name).toBe('qrcode-wifi-小明;咖啡館.png');

  await page.getByRole('checkbox', { name: /隱藏/ }).check();
  await page.getByRole('checkbox', { name: /沒有密碼/ }).check();
  await expect(wifiPassword(page)).toHaveCount(0);
  await expect(page.getByText('也看得到密碼')).toHaveCount(0);
  expect(decode((await download(page)).data)).toBe('WIFI:T:nopass;S:小明\\;咖啡館;H:true;;');
});

test('Wi-Fi: mistakes are explained at the right field', async ({ page }) => {
  await page.goto('');
  await wifiMode(page).click();
  await wifiName(page).fill('Home');
  await wifiPassword(page).fill('ｐａｓｓｗｏｒｄ');
  await expect(page.getByRole('status')).toContainText('全形字');
  await expect(wifiPassword(page)).toHaveAttribute('aria-invalid', 'true');
  await expect(wifiName(page)).toHaveAttribute('aria-invalid', 'false');
  await expect(downloadButton(page)).toHaveCount(0);
  await wifiPassword(page).fill('password');
  await expect(qrImage(page)).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('已產生 QR Code。');
});

test('switching the type keeps both inputs and always shows the matching code', async ({ page }) => {
  await page.goto('');
  await input(page).fill('text-content');
  await wifiMode(page).click();
  await expect(qrImage(page)).toHaveCount(0);
  await wifiName(page).fill('Home');
  await wifiPassword(page).fill('password');
  expect(decode((await download(page)).data)).toBe('WIFI:T:WPA;S:Home;P:password;;');
  await page.getByText('網址或文字', { exact: true }).first().click();
  await expect(input(page)).toHaveValue('text-content');
  const file = await download(page);
  expect(decode(file.data)).toBe('text-content');
  expect(file.name).toBe('qrcode-text-content.png');
});

test('the clear button empties the field and returns to it', async ({ page }) => {
  await page.goto('');
  await expect(page.getByRole('button', { name: /清除/ })).toHaveCount(0);
  await input(page).fill('abc');
  await page.getByRole('button', { name: '清除網址或文字' }).click();
  await expect(input(page)).toHaveValue('');
  await expect(input(page)).toBeFocused();
  await expect(qrImage(page)).toHaveCount(0);

  await wifiMode(page).click();
  await wifiName(page).fill('Home');
  await wifiPassword(page).fill('password');
  await page.getByRole('button', { name: '清除密碼' }).click();
  await expect(wifiPassword(page)).toBeFocused();
  await expect(wifiPassword(page)).toHaveValue('');
  await expect(wifiName(page)).toHaveValue('Home');
});

test.describe('copying', () => {
  test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

  test('puts the image on the clipboard and says so', async ({ page }) => {
    await page.goto('');
    await input(page).fill('copy me');
    await copyButton(page).click();
    await expect(page.getByRole('button', { name: '已複製' })).toBeVisible();
    await expect(page.getByRole('status')).toContainText('已複製圖片。');
    const base64 = await page.evaluate(async () => {
      const [item] = await navigator.clipboard.read();
      const bytes = new Uint8Array(await (await item.getType('image/png')).arrayBuffer());
      return btoa(bytes.reduce((text, byte) => text + String.fromCharCode(byte), ''));
    });
    expect(decode(Buffer.from(base64, 'base64'))).toBe('copy me');
    await expect(copyButton(page)).toBeVisible();
  });

  test('a refused copy is explained', async ({ page }) => {
    await page.addInitScript(() => {
      navigator.clipboard.write = async () => {
        throw new DOMException('refused', 'NotAllowedError');
      };
    });
    await page.goto('');
    await input(page).fill('abc');
    await copyButton(page).click();
    await expect(page.getByRole('alert')).toContainText('無法複製圖片');
    await expect(page.getByRole('button', { name: '已複製' })).toHaveCount(0);
  });
});

test.describe('on a phone', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 320, height: 640 } });
  test('there is no copy button, and nothing is cut off', async ({ page }) => {
    await fakeShare(page, null);
    await page.goto('');
    await wifiMode(page).click();
    await wifiName(page).fill('Home');
    await wifiPassword(page).fill('password');
    await expect(shareButton(page)).toBeVisible();
    await expect(copyButton(page)).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    // iOS zooms the page when focusing a field with smaller text.
    for (const field of [wifiName(page), wifiPassword(page)]) await expect(field).toHaveCSS('font-size', '16px');
  });
});

test('the SVG file shows the same content at any size', async ({ page, context }) => {
  await page.goto('');
  await input(page).fill('https://example.com/繁體中文');
  const file = await download(page, svgButton(page));
  expect(file.name).toBe('qrcode-example.com.svg');

  const viewer = await context.newPage();
  // A dark page, to make sure the file brings its own white background.
  await viewer.setContent(`<body style="margin:0;background:#222">${file.data.toString()}`);
  for (const size of [150, 1024]) {
    await viewer.setViewportSize({ width: size, height: size });
    await viewer.evaluate((width) => {
      const svg = document.querySelector('svg')!;
      svg.setAttribute('width', `${width}`);
      svg.setAttribute('height', `${width}`);
    }, size);
    expect(decode(await viewer.screenshot())).toBe('https://example.com/繁體中文');
  }

  await page.getByText('Wi-Fi', { exact: true }).click();
  await wifiName(page).fill('Home');
  await wifiPassword(page).fill('password');
  expect((await download(page, svgButton(page))).name).toBe('qrcode-wifi-Home.svg');
});

test('tracking parameters are only removed on request, and can be restored', async ({ page }) => {
  const original = 'https://example.com/a?id=5&utm_source=poster&fbclid=abc#top';
  await page.goto('');
  await input(page).fill('https://example.com/a?id=5');
  await expect(page.getByText(/追蹤碼/)).toHaveCount(0);

  await input(page).fill(original);
  await expect(page.getByText(/utm_source、fbclid/)).toBeVisible();
  await expect(page.getByText(/統計成效/)).toBeVisible();
  expect(decode((await download(page)).data)).toBe(original);

  await page.getByRole('button', { name: '去除追蹤碼' }).focus();
  await page.keyboard.press('Enter');
  await expect(input(page)).toHaveValue('https://example.com/a?id=5#top');
  expect(decode((await download(page)).data)).toBe('https://example.com/a?id=5#top');
  await expect(page.getByRole('status')).toContainText('已去除追蹤碼。');

  const undo = page.getByRole('button', { name: '復原' });
  await undo.click();
  await expect(input(page)).toHaveValue(original);
  await expect(page.getByRole('button', { name: '去除追蹤碼' })).toBeFocused();

  await page.keyboard.press('Enter');
  await expect(undo).toBeFocused();
  await input(page).fill('something else');
  await expect(undo).toHaveCount(0);
  await expect(page.getByText(/追蹤碼/)).toHaveCount(0);
});

test('contact card: guides through the fields and makes a vCard', async ({ page }) => {
  await page.goto('');
  await contactMode(page).click();
  await expect(page.getByText('請輸入姓名')).toBeVisible();
  await contactField(page, '姓名').fill('王小明');
  await expect(page.getByText('請再輸入電話、Email 或其他資料')).toBeVisible();
  await contactField(page, 'Email').fill('ming@');
  await expect(page.getByText(/Email 不完整/)).toBeVisible();
  await expect(downloadButton(page)).toHaveCount(0);
  await contactField(page, 'Email').fill('ming@example.com');
  await expect(page.getByText('掃描就能加入聯絡人')).toBeVisible();

  const file = await download(page);
  expect(decode(file.data)).toBe(
    'BEGIN:VCARD\nVERSION:3.0\nN:王小明;;;;\nFN:王小明\nEMAIL:ming@example.com\nEND:VCARD',
  );
  expect(file.name).toBe('qrcode-名片-王小明.png');
  expect((await download(page, svgButton(page))).name).toBe('qrcode-名片-王小明.svg');
});

test('contact card: extra fields open on request and stay open while they are used', async ({ page }) => {
  await page.goto('');
  await contactMode(page).click();
  await contactField(page, '姓名').fill('王小明');
  await expect(contactField(page, '地址')).toHaveCount(0);
  await page.getByRole('button', { name: /更多欄位/ }).click();
  await expect(contactField(page, '公司電話')).toBeFocused();
  await contactField(page, '公司電話').fill('02-1234-5678');

  await wifiMode(page).click();
  await contactMode(page).click();
  await expect(contactField(page, '公司電話')).toHaveValue('02-1234-5678');
  await page.getByRole('button', { name: '清除公司電話' }).click();
  await expect(contactField(page, '公司電話')).toBeFocused();
  await contactField(page, '地址').fill('台北市');
  expect(decode((await download(page)).data)).toContain('ADR;TYPE=WORK:;;台北市;;;;');
});

test('contact card: phones show the right keyboard and offer to fill in the details', async ({ page }) => {
  await page.goto('');
  await contactMode(page).click();
  await expect(contactField(page, '手機')).toHaveAttribute('inputmode', 'tel');
  await expect(contactField(page, 'Email')).toHaveAttribute('inputmode', 'email');
  await expect(contactField(page, '姓名')).toHaveAttribute('autocomplete', 'name');
  // A Wi-Fi password must never be stored or suggested by the browser.
  await wifiMode(page).click();
  await expect(wifiPassword(page)).toHaveAttribute('autocomplete', 'off');
});

test('colours: change the image, warn when hard to scan, and can be reset', async ({ page }) => {
  await page.goto('');
  await input(page).fill('colours');
  await styleSummary(page).click();
  await page.getByLabel('圖案顏色').fill('#1e3a8a');
  await page.getByLabel('背景顏色').fill('#fef3c7');
  const file = (await download(page)).data;
  expect(decode(file)).toBe('colours');
  expect(pixel(file, 0.01, 0.01)).toEqual([0xfe, 0xf3, 0xc7]);
  // Just inside the margin is the corner mark.
  expect(pixel(file, 0.1, 0.1)).toEqual([0x1e, 0x3a, 0x8a]);
  const svg = (await download(page, svgButton(page))).data.toString();
  expect(svg).toContain('#1e3a8a');
  expect(svg).toContain('#fef3c7');

  await page.getByLabel('圖案顏色').fill('#fde047');
  await expect(page.getByRole('status')).toContainText('太接近');
  await page.getByLabel('背景顏色').fill('#000000');
  await expect(page.getByRole('status')).toContainText('比背景淺');
  await page.getByRole('button', { name: '恢復預設顏色' }).click();
  await expect(page.getByRole('status')).toHaveText('已產生 QR Code。');
  expect(pixel((await download(page)).data, 0.1, 0.1)).toEqual([0x1a, 0x1a, 0x1a]);
});

test('logo: is drawn in the middle, stays scannable, and can be replaced and removed', async ({ page }) => {
  await page.goto('');
  await input(page).fill('https://example.com/logo');
  await styleSummary(page).click();
  const red = pngFile(300, 300, [220, 38, 38]);
  await logoInput(page).setInputFiles(red);
  await expect(page.getByRole('img', { name: '目前的 Logo' })).toBeVisible();
  let file = (await download(page)).data;
  expect(decode(file)).toBe('https://example.com/logo');
  expect(pixel(file, 0.5, 0.5)).toEqual([220, 38, 38]);
  expect((await download(page, svgButton(page))).data.toString()).toContain('xlink:href="data:image/png;base64,');

  // A very wide logo, and the other types of codes, keep working.
  await logoInput(page).setInputFiles(pngFile(900, 100, [0, 0, 0]));
  await contactMode(page).click();
  await contactField(page, '姓名').fill('王小明');
  await contactField(page, '手機').fill('0912345678');
  file = (await download(page)).data;
  expect(decode(file)).toContain('TEL;TYPE=CELL:0912345678');
  expect(pixel(file, 0.5, 0.5)).toEqual([0, 0, 0]);

  await page.getByRole('button', { name: '移除 Logo' }).click();
  await expect(page.getByRole('img', { name: '目前的 Logo' })).toHaveCount(0);
  await logoInput(page).setInputFiles(red);
  await expect(page.getByRole('img', { name: '目前的 Logo' })).toBeVisible();
});

test('logo: a long text is explained, and removing the logo helps', async ({ page }) => {
  await page.goto('');
  await input(page).fill('a'.repeat(1500));
  await expect(qrImage(page)).toBeVisible();
  await styleSummary(page).click();
  await logoInput(page).setInputFiles(pngFile(50, 50, [0, 0, 0]));
  await expect(page.getByRole('status')).toContainText('請縮短內容或移除 Logo');
  await expect(downloadButton(page)).toHaveCount(0);
  await page.getByRole('button', { name: '移除 Logo' }).click();
  await expect(qrImage(page)).toBeVisible();
});

test('logo: unusable files are explained and change nothing', async ({ page }) => {
  await page.goto('');
  await input(page).fill('abc');
  await styleSummary(page).click();
  await logoInput(page).setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: Buffer.from('not an image') });
  await expect(page.getByRole('alert')).toContainText('無法讀取這張圖片');
  await logoInput(page).setInputFiles({ name: 'b.png', mimeType: 'image/png', buffer: Buffer.alloc(10 * 1024 * 1024 + 1) });
  await expect(page.getByRole('alert')).toContainText('10 MB');
  expect(decode((await download(page)).data)).toBe('abc');
  await logoInput(page).setInputFiles(pngFile(50, 50, [0, 0, 0]));
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('logo: an SVG file cannot run scripts or load anything', async ({ page, baseURL }) => {
  const urls: string[] = [];
  page.on('request', (request) => urls.push(request.url()));
  await page.goto('');
  await input(page).fill('abc');
  await styleSummary(page).click();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100" onload="window.injected = 1">
    <script>window.injected = 1</script><image href="https://example.com/?leak" width="200" height="100"/>
    <rect width="200" height="100" fill="#00ff00"/></svg>`;
  await logoInput(page).setInputFiles({ name: 'logo.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(svg) });
  await expect(page.getByRole('img', { name: '目前的 Logo' })).toBeVisible();
  const file = (await download(page)).data;
  expect(pixel(file, 0.5, 0.5)).toEqual([0, 255, 0]);
  // Only pixels end up in the result, not the original file.
  expect((await download(page, svgButton(page))).data.toString()).not.toMatch(/script|leak|onload/);
  expect(await page.evaluate(() => 'injected' in window)).toBe(false);
  expect(urls.filter((url) => !/^(data|blob):/.test(url) && !url.startsWith(baseURL!))).toEqual([]);
});

const caption = (page: Page) => page.getByRole('textbox', { name: 'QR Code 下方的文字' });

test('caption: is part of every file and stays clear of the code', async ({ page }) => {
  await page.goto('');
  await input(page).fill('https://example.com/menu');
  const before = PNG.sync.read((await download(page)).data);
  await styleSummary(page).click();
  await caption(page).fill('掃我看菜單');
  const file = (await download(page)).data;
  expect(decode(file)).toBe('https://example.com/menu');
  const after = PNG.sync.read(file);
  expect(after.width).toBe(1024);
  expect(after.height).toBeGreaterThan(1100);
  // The code itself is unchanged, and followed by a blank strip before the text.
  const size = 1024 * 1024 * 4;
  expect(after.data.subarray(0, size).equals(before.data.subarray(0, size))).toBe(true);
  const rowHasInk = (y: number) => after.data.subarray(y * 4096, (y + 1) * 4096).some((value) => value < 200);
  const firstInk = Array.from({ length: after.height - 1024 }, (_, i) => 1024 + i).findIndex(rowHasInk);
  expect(firstInk).toBeGreaterThan(40);

  const svg = (await download(page, svgButton(page))).data.toString();
  expect(svg.match(/<image /g)).toHaveLength(1);

  // Long text shrinks instead of being cut off.
  await caption(page).fill('很'.repeat(30));
  const long = PNG.sync.read((await download(page)).data);
  const columnHasInk = (x: number) =>
    Array.from({ length: long.height - 1024 }, (_, i) => long.data[((1024 + i) * 1024 + x) * 4]).some((v) => v < 200);
  expect([10, 30, 994, 1014].some(columnHasInk)).toBe(false);
  expect([80, 512, 944].map((x) => Array.from({ length: 30 }, (_, i) => x + i).some(columnHasInk))).toEqual([true, true, true]);

  await caption(page).fill('   ');
  expect(PNG.sync.read((await download(page)).data).height).toBe(1024);
});

test('printing: one or several codes on a single page, without the rest of the site', async ({ page }) => {
  await page.addInitScript(() => {
    window.print = () => document.documentElement.setAttribute('data-printed', '');
  });
  await page.goto('');
  await input(page).fill('print me');
  await styleSummary(page).click();
  await caption(page).fill('掃我');
  for (const [name, copies] of [
    ['列印，整頁一個', 1],
    ['列印，一頁四個', 4],
    ['列印，一頁 12 個', 12],
    ['列印，一頁 24 個', 24],
  ] as const) {
    await page.getByRole('button', { name }).click();
    await expect(page.locator('html[data-printed]')).toBeAttached();
    await page.evaluate(() => document.documentElement.removeAttribute('data-printed'));
    await expect(page.locator('#print-sheet')).toBeHidden();
    await expect(page.locator('main')).toBeVisible();

    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('main')).toBeHidden();
    const images = page.locator('#print-sheet img');
    await expect(images).toHaveCount(copies);
    for (const image of await images.all()) expect(decode(await image.screenshot())).toBe('print me');
    const pdf = (await page.pdf({ preferCSSPageSize: true })).toString('latin1');
    expect(pdf.match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
    await page.emulateMedia({ media: 'screen' });
  }
  // The sheet would be out of date now.
  await input(page).fill('something else');
  await expect(page.locator('#print-sheet')).toHaveCount(0);
});

test('remembering the style: only on request, without the content, and can be undone', async ({ page }) => {
  const stored = () => page.evaluate(() => JSON.stringify({ ...localStorage }));
  const remember = page.getByRole('checkbox', { name: /記住/ });
  await page.goto('');
  await input(page).fill('secret-content');
  await styleSummary(page).click();
  await page.getByLabel('圖案顏色').fill('#1e3a8a');
  await logoInput(page).setInputFiles(pngFile(60, 40, [220, 38, 38]));
  await caption(page).fill('secret-caption');
  await expect(page.getByRole('img', { name: '目前的 Logo' })).toBeVisible();
  await page.waitForTimeout(500);
  expect(await stored()).toBe('{}');

  await remember.check();
  await expect.poll(stored).toContain('#1e3a8a');
  expect(await stored()).not.toContain('secret');

  await page.reload();
  await input(page).fill('second visit');
  await styleSummary(page).click();
  await expect(remember).toBeChecked();
  await expect(caption(page)).toHaveValue('');
  await expect(page.getByRole('img', { name: '目前的 Logo' })).toBeVisible();
  const file = (await download(page)).data;
  expect(decode(file)).toBe('second visit');
  expect(pixel(file, 0.1, 0.1)).toEqual([0x1e, 0x3a, 0x8a]);
  expect(pixel(file, 0.5, 0.5)).toEqual([220, 38, 38]);
  // Still there after loading and saving again.
  await page.waitForTimeout(500);
  expect(await stored()).toContain('data:image/png');

  await remember.uncheck();
  expect(await stored()).toBe('{}');
  await page.reload();
  await input(page).fill('third visit');
  expect(pixel((await download(page)).data, 0.1, 0.1)).toEqual([0x1a, 0x1a, 0x1a]);
});

test('remembering the style: problems with the storage are explained and break nothing', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('denied', 'SecurityError');
      },
    });
  });
  await page.goto('');
  await input(page).fill('abc');
  await styleSummary(page).click();
  const remember = page.getByRole('checkbox', { name: /記住/ });
  await remember.click();
  await expect(page.getByRole('alert')).toContainText('無法記住');
  await expect(remember).not.toBeChecked();
  expect(decode((await download(page)).data)).toBe('abc');
});

const batchMode = (page: Page) => page.getByText('批次', { exact: true });
const batchInput = (page: Page) => page.getByRole('textbox', { name: '每行一個 QR Code' });
const batchButton = (page: Page) => page.getByRole('button', { name: /下載全部（|產生中/ });
const tables = (count: number) =>
  Array.from({ length: count }, (_, i) => `第 ${i + 1} 桌\thttps://example.com/table/${i + 1}`).join('\n');

test('batch: a list from a spreadsheet becomes a ZIP file with every code', async ({ page }) => {
  await page.goto('');
  await batchMode(page).click();
  await expect(page.getByText('每行一個，可以直接從 Excel 貼上')).toBeVisible();
  await batchInput(page).fill(`桌號\t網址\n${tables(12)}`);
  await expect(page.getByText('共 12 個（第一行是標題，已略過）')).toBeVisible();
  await expect(page.getByRole('list', { name: '批次清單' }).getByRole('listitem')).toHaveCount(12);
  await styleSummary(page).click();
  await page.getByLabel('圖案顏色').fill('#1e3a8a');

  const zip = await download(page, batchButton(page));
  expect(zip.name).toBe('qrcode-批次-12個.zip');
  const files = unzipSync(zip.data);
  expect(Object.keys(files)).toEqual(Array.from({ length: 12 }, (_, i) => `${`${i + 1}`.padStart(2, '0')}-第-${i + 1}-桌.png`));
  for (const [i, file] of Object.values(files).entries()) {
    const png = Buffer.from(file);
    expect(decode(png)).toBe(`https://example.com/table/${i + 1}`);
    expect(pixel(png, 0.1, 0.065)).toEqual([0x1e, 0x3a, 0x8a]);
    // Its own text below the code
    expect(PNG.sync.read(png).height).toBeGreaterThan(1100);
  }

  const svgs = unzipSync((await download(page, page.getByRole('button', { name: '下載全部 SVG' }))).data);
  expect(Object.keys(svgs)[11]).toBe('12-第-12-桌.svg');
  expect(Buffer.from(svgs['12-第-12-桌.svg']).toString()).toMatch(/^<svg .*#1e3a8a.*<image .*<\/svg>\n$/s);
});

test('batch: prints different codes, page by page', async ({ page }) => {
  await page.addInitScript(() => {
    window.print = () => document.documentElement.setAttribute('data-printed', '');
  });
  await page.goto('');
  await batchMode(page).click();
  await batchInput(page).fill(tables(6));
  for (const [name, pages] of [['列印全部，一頁四個', 2], ['列印全部，每頁一個', 6]] as const) {
    await page.getByRole('button', { name }).click();
    await expect(page.locator('html[data-printed]')).toBeAttached();
    await page.evaluate(() => document.documentElement.removeAttribute('data-printed'));
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('main')).toBeHidden();
    const codes = await page.locator('#print-sheet img').all();
    expect(codes).toHaveLength(6);
    for (const [i, code] of codes.entries()) expect(decode(await code.screenshot())).toBe(`https://example.com/table/${i + 1}`);
    const pdf = (await page.pdf({ preferCSSPageSize: true })).toString('latin1');
    expect(pdf.match(/\/Type\s*\/Page\b/g)).toHaveLength(pages);
    await page.emulateMedia({ media: 'screen' });
  }
  // A changed list needs new pages, even if the first code is the same.
  await batchInput(page).fill(tables(5));
  await expect(page.locator('#print-sheet')).toHaveCount(0);
});

test('batch: shows the progress, and editing stops the work', async ({ page }) => {
  await page.goto('');
  await batchMode(page).click();
  await batchInput(page).fill(tables(200));
  let downloads = 0;
  page.on('download', () => downloads++);
  await batchButton(page).click();
  await expect(batchButton(page)).toHaveText(/產生中… \d+／200/);
  await batchInput(page).fill(tables(3));
  await expect(batchButton(page)).toHaveText('下載全部（3 個，ZIP）');
  await page.waitForTimeout(500);
  expect(downloads).toBe(0);
  expect(Object.keys(unzipSync((await download(page, batchButton(page))).data))).toHaveLength(3);
  expect(downloads).toBe(1);
});

test('batch: problems are explained and nothing incomplete can be downloaded', async ({ page }) => {
  await page.goto('');
  await batchMode(page).click();
  await batchInput(page).fill(`${tables(2)}\n${'測'.repeat(800)}`);
  await expect(page.getByRole('status')).toContainText('第 3 行：內容太長');
  await expect(batchButton(page)).toHaveCount(0);
  await batchInput(page).fill(`${tables(2)}\n第 3 桌\thttps://example.com/table/1`);
  await expect(page.getByRole('status')).toContainText('第 3 行和第 1 行的內容相同');
  await expect(batchButton(page)).toBeVisible();

  await page.evaluate(() => {
    HTMLCanvasElement.prototype.toBlob = function (callback) {
      callback(null);
    };
  });
  await batchButton(page).click();
  await expect(page.getByRole('alert')).toContainText('檔案產生失敗');
  await expect(batchButton(page)).toHaveText(/下載全部/);
});

test.describe('batch in LINE', () => {
  test.use({ userAgent: 'Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 (KHTML, like Gecko) Safari Line/14.0.0' });
  test('says that another browser is needed', async ({ page }) => {
    await page.goto('');
    await batchMode(page).click();
    await batchInput(page).fill(tables(2));
    await expect(page.getByText(/無法下載整批檔案/)).toBeVisible();
    await expect(page.getByRole('link', { name: '用預設瀏覽器開啟' })).toBeVisible();
    await expect(batchButton(page)).toHaveCount(0);
  });
});

const swIsActive = (page: Page) =>
  page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    while (!navigator.serviceWorker.controller) await new Promise((resolve) => setTimeout(resolve, 50));
  });

test('app: opens and works without a network after the first visit', async ({ page, context }) => {
  await page.goto('');
  await swIsActive(page);
  await context.setOffline(true);
  await page.reload();
  await input(page).fill('offline');
  expect(decode((await download(page)).data)).toBe('offline');
});

test('app: the manifest is complete and its icons have the stated sizes', async ({ page, request, baseURL }) => {
  await page.goto('');
  const url = new URL((await page.locator('link[rel="manifest"]').getAttribute('href'))!, baseURL).href;
  const manifest = await (await request.get(url)).json();
  expect(manifest).toMatchObject({ name: 'QR Code 產生器', display: 'standalone', start_url: './', scope: './' });
  for (const { src, sizes } of manifest.icons) {
    const icon = PNG.sync.read(await (await request.get(new URL(src, url).href)).body());
    expect(`${icon.width}x${icon.height}`).toBe(sizes);
  }
  expect(new Set(manifest.icons.map(({ sizes }: { sizes: string }) => sizes))).toEqual(new Set(['192x192', '512x512']));
  expect((await request.get(new URL('apple-touch-icon.png', url).href)).ok()).toBe(true);
});

test('app: the install button appears when the browser offers it, and only works once', async ({ page }) => {
  await page.goto('');
  const button = page.getByRole('button', { name: '安裝成 App' });
  const offer = () =>
    page.evaluate(() => {
      const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
        prompt: async () => document.documentElement.setAttribute('data-prompted', ''),
      });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    });
  expect(await offer()).toBe(true);
  await button.click();
  await expect(page.locator('html[data-prompted]')).toBeAttached();
  await expect(button).toHaveCount(0);
  await offer();
  await expect(button).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  await expect(button).toHaveCount(0);
});

test.describe('on an iPhone', () => {
  test.use({
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
    viewport: { width: 390, height: 760 },
    hasTouch: true,
  });

  /** Records what is shared. The share menu refuses to open the given number of times first. */
  const fakeApp = (page: Page, refusals: number) =>
    page.addInitScript((count) => {
      Object.defineProperty(navigator, 'standalone', { value: true });
      navigator.canShare = () => true;
      let left = count;
      navigator.share = async (data) => {
        if (left-- > 0) throw new DOMException('needs a tap', 'NotAllowedError');
        const file = data!.files![0];
        const bytes = new Uint8Array(await file.arrayBuffer());
        (window as unknown as { shared: unknown[] }).shared = [
          ...((window as unknown as { shared?: unknown[] }).shared ?? []),
          { name: file.name, type: file.type, start: String.fromCharCode(...bytes.slice(0, 4)) },
        ];
      };
    }, refusals);
  const shared = (page: Page) => page.evaluate(() => (window as unknown as { shared?: unknown[] }).shared ?? []);

  test('Safari explains how to install the site', async ({ page }) => {
    await page.goto('');
    await page.getByText('安裝成 App').click();
    await expect(page.getByText(/加入主畫面/)).toBeVisible();
    await input(page).fill('abc');
    await expect(downloadButton(page)).toHaveText('下載 QR Code');
  });

  test('the installed app saves with the share menu, because downloads get stuck', async ({ page }) => {
    await fakeApp(page, 0);
    let downloads = 0;
    page.on('download', () => downloads++);
    await page.goto('');
    await expect(page.getByText('安裝成 App')).toHaveCount(0);
    await input(page).fill('abc');
    await expect(downloadButton(page)).toHaveText('儲存或分享圖片');
    await expect(page.getByRole('button', { name: /分享/ })).toHaveCount(1);
    await downloadButton(page).click();
    await svgButton(page).click();
    await batchMode(page).click();
    await batchInput(page).fill(tables(3));
    await page.getByRole('button', { name: /儲存全部/ }).click();
    await expect.poll(() => shared(page)).toEqual([
      { name: 'qrcode-abc.png', type: 'image/png', start: '\x89PNG' },
      { name: 'qrcode-abc.svg', type: 'image/svg+xml', start: '<svg' },
      { name: 'qrcode-批次-3個.zip', type: 'application/zip', start: 'PK\x03\x04' },
    ]);
    expect(downloads).toBe(0);
  });

  test('the installed app asks for another tap if preparing the file took too long', async ({ page }) => {
    await fakeApp(page, 1);
    await page.goto('');
    await batchMode(page).click();
    await batchInput(page).fill(tables(3));
    await page.getByRole('button', { name: /儲存全部/ }).click();
    const ready = page.getByRole('button', { name: '檔案準備好了，按這裡儲存' });
    await expect(ready).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await ready.click();
    await expect(ready).toHaveCount(0);
    expect(await shared(page)).toHaveLength(1);
  });

  test('the installed app explains when nothing can be saved', async ({ page }) => {
    await fakeApp(page, 2);
    await page.goto('');
    await input(page).fill('abc');
    await downloadButton(page).click();
    const ready = page.getByRole('button', { name: '檔案準備好了，按這裡儲存' });
    await ready.click();
    await expect(page.getByRole('alert')).toContainText('請改用 Safari 開啟');
    // The prepared file belongs to the old content.
    await input(page).fill('abcd');
    await expect(ready).toHaveCount(0);
  });
});

const position = async (locator: ReturnType<Page['locator']>) => (await locator.boundingBox())!;

test.describe('layout on a computer', () => {
  test.use({ viewport: { width: 1366, height: 768 } });

  test('the code and its buttons are next to the fields and stay in view', async ({ page }) => {
    await page.goto('');
    await contactMode(page).click();
    const title = page.getByRole('heading', { level: 1 });
    const before = await position(title);
    await contactField(page, '姓名').fill('王小明');
    await contactField(page, '手機').fill('0912345678');
    await expect(qrImage(page)).toBeInViewport({ ratio: 1 });
    await expect(downloadButton(page)).toBeInViewport({ ratio: 1 });
    // Nothing jumps when the code appears.
    expect((await position(title)).y).toBe(before.y);
    const field = await position(contactField(page, '姓名'));
    expect((await position(qrImage(page))).x).toBeGreaterThan(field.x + field.width);

    await page.getByRole('button', { name: /更多欄位/ }).click();
    await styleSummary(page).click();
    await page.getByRole('checkbox', { name: /記住/ }).scrollIntoViewIfNeeded();
    await expect(qrImage(page)).toBeInViewport({ ratio: 1 });
    await expect(downloadButton(page)).toBeInViewport({ ratio: 1 });
  });

  test('turning a tablet keeps the open panel', async ({ page }) => {
    await page.goto('');
    await styleSummary(page).click();
    await caption(page).fill('abc');
    await page.setViewportSize({ width: 768, height: 1024 });
    await expect(caption(page)).toBeVisible();
    await expect(caption(page)).toHaveValue('abc');
  });
});

test.describe('layout on a phone', () => {
  // The space that Safari leaves for the page on an iPhone 15
  test.use({ viewport: { width: 393, height: 659 }, hasTouch: true, isMobile: true });

  test('the download button is visible without scrolling', async ({ page }) => {
    await page.goto('');
    await input(page).fill('https://example.com/menu');
    await expect(downloadButton(page)).toBeInViewport({ ratio: 1 });
  });

  test('the style panel is right below the code, and stays when the code disappears', async ({ page }) => {
    await page.goto('');
    await input(page).fill('a'.repeat(1500));
    await styleSummary(page).click();
    const code = await position(qrImage(page));
    const colour = await position(page.getByLabel('圖案顏色'));
    expect(colour.y).toBeGreaterThan(code.y + code.height);
    expect(colour.y - (code.y + code.height)).toBeLessThan(150);
    expect((await position(downloadButton(page))).y).toBeGreaterThan(colour.y);
    // Too long next to a logo: the panel must stay open to remove it again.
    await logoInput(page).setInputFiles(pngFile(50, 50, [0, 0, 0]));
    await expect(qrImage(page)).toHaveCount(0);
    await page.getByRole('button', { name: '移除 Logo' }).click();
    await expect(qrImage(page)).toBeVisible();
    await expect(page.getByLabel('圖案顏色')).toBeVisible();
  });

  test('buttons are large enough for fingers', async ({ page }) => {
    await page.goto('');
    await input(page).fill('https://example.com/?fbclid=1');
    await styleSummary(page).click();
    await logoInput(page).setInputFiles(pngFile(50, 50, [0, 0, 0]));
    await expect(page.getByRole('button', { name: '移除 Logo' })).toBeVisible();
    const check = async () => {
      // The file input itself is hidden, its label is what people tap.
      const targets = page.locator('button, summary, label:has(input[type=file])');
      for (const target of await targets.all()) {
        const { width, height } = await position(target);
        expect(Math.min(width, height), (await target.textContent()) || 'clear button').toBeGreaterThanOrEqual(44);
      }
    };
    await check();
    await page.getByRole('button', { name: '去除追蹤碼' }).click();
    await expect(page.getByRole('button', { name: '復原' })).toBeVisible();
    await check();
  });
});

/** The narrowest dark line in the image, and the width of one module, both in pixels. */
function measureLines(png: PNG) {
  const { width } = png; // Without a caption the image is square.
  const isDark = (x: number, y: number) => png.data[(y * width + x) * 4] < 128;
  let narrowest = width;
  let firstRun = 0;
  for (const at of [isDark, (x: number, y: number) => isDark(y, x)]) {
    for (let y = 0; y < width; y++) {
      for (let x = 0, run = 0; x < width; x++) {
        if (at(x, y)) {
          run++;
        } else if (run) {
          // The very first line is the top of a corner square, 7 modules wide.
          firstRun ||= run;
          narrowest = Math.min(narrowest, run);
          run = 0;
        }
      }
    }
  }
  return { narrowest, module: Math.floor((firstRun - 1) / 7) };
}

test('logo: no thin lines next to it, in the preview and in the file', async ({ page }) => {
  await page.goto('');
  await styleSummary(page).click();
  await logoInput(page).setInputFiles(pngFile(300, 300, [255, 255, 255]));
  // Among these are the sizes where rounding used to leave a line of one pixel.
  for (const length of [5, 20, 50, 560, 1000]) {
    await input(page).fill('x'.repeat(length));
    const file = (await download(page)).data;
    const preview = Buffer.from((await qrImage(page).getAttribute('src'))!.split(',')[1], 'base64');
    for (const [name, image, width] of [['preview', preview, 600], ['file', file, 1024]] as const) {
      const png = PNG.sync.read(image);
      expect(png.width, name).toBe(width);
      const { narrowest, module } = measureLines(png);
      expect(module).toBeGreaterThan(1);
      expect(narrowest, `${name}, ${length} characters`).toBeGreaterThanOrEqual(module);
    }
  }
});

const readInput = (page: Page) => page.getByLabel('讀取 QR Code 圖片');
const readResult = (page: Page) => page.getByRole('group', { name: '讀取結果' });

/** A picture with these codes side by side. */
async function codePicture(...contents: string[]) {
  const size = 300;
  const picture = new PNG({ width: size * contents.length, height: size });
  for (const [i, content] of contents.entries()) {
    const code = PNG.sync.read(await QRCode.toBuffer(content, { width: size, margin: 4 }));
    PNG.bitblt(code, picture, 0, 0, size, size, i * size, 0);
  }
  return { name: 'code.png', mimeType: 'image/png', buffer: PNG.sync.write(picture) };
}

test('reading: a picture of a code fills in the matching fields', async ({ page, baseURL }) => {
  const urls: string[] = [];
  page.on('request', (request) => urls.push(request.url()));
  await page.goto('');

  await readInput(page).setInputFiles(await codePicture('https://example.com/舊海報'));
  await expect(input(page)).toHaveValue('https://example.com/舊海報');
  await expect(readResult(page)).toBeFocused();
  await expect(readResult(page)).toHaveText('已填入圖片中的內容，可以直接修改。');
  expect(decode((await download(page)).data)).toBe('https://example.com/舊海報');
  await input(page).fill('');
  await expect(readResult(page)).toHaveCount(0);

  await readInput(page).setInputFiles(await codePicture('WIFI:T:WPA;S:Cafe;P:coffee2026;;'));
  await expect(wifiName(page)).toHaveValue('Cafe');
  await expect(wifiPassword(page)).toHaveValue('coffee2026');

  await contactMode(page).click();
  await readInput(page).setInputFiles(
    await codePicture('BEGIN:VCARD\nVERSION:3.0\nFN:王小明\nTEL;TYPE=WORK:0212345678\nEND:VCARD'),
  );
  await expect(contactField(page, '姓名')).toHaveValue('王小明');
  // Below "more fields", which must open.
  await expect(contactField(page, '公司電話')).toHaveValue('0212345678');
  expect(urls.filter((url) => !/^(data|blob):/.test(url) && !url.startsWith(baseURL!))).toEqual([]);
});

test('reading: with several codes in the picture, one can be chosen', async ({ page }) => {
  await page.goto('');
  await readInput(page).setInputFiles(await codePicture('https://example.com/1', 'https://example.com/2'));
  await expect(readResult(page)).toContainText('圖片裡有 2 個 QR Code');
  await expect(qrImage(page)).toHaveCount(0);
  await readResult(page).getByRole('button', { name: 'https://example.com/2' }).click();
  await expect(input(page)).toHaveValue('https://example.com/2');
  await expect(readResult(page)).toBeFocused();
});

test('reading: understands the compact format for Japanese characters', async ({ page }) => {
  const shiftJis: Record<string, number> = { 日: 0x93fa, 本: 0x967b, 語: 0x8cea };
  const buffer = await QRCode.toBuffer([{ data: '日本語', mode: 'kanji' }], {
    width: 300,
    toSJISFunc: (character) => shiftJis[character],
  });
  await page.goto('');
  await readInput(page).setInputFiles({ name: 'code.png', mimeType: 'image/png', buffer });
  await expect(input(page)).toHaveValue('日本語');
});

test('reading: warns about invisible characters that disguise an address', async ({ page }) => {
  const warning = page.getByText(/內容含有看不見的特殊字元/);
  await page.goto('');
  await readInput(page).setInputFiles(await codePicture('https://evil.example/\u202Emoc.elpmaxe//:sptth'));
  await expect(warning).toBeVisible();
  await input(page).fill('https://example.com');
  await expect(warning).toHaveCount(0);
  await input(page).fill('https://exam\u200Bple.com');
  await expect(warning).toBeVisible();
});

test('reading: problems are explained and nothing is overwritten', async ({ page }) => {
  await page.goto('');
  await readInput(page).setInputFiles(pngFile(300, 300, [255, 255, 255]));
  await expect(page.getByRole('alert')).toContainText('找不到 QR Code');
  await readInput(page).setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: Buffer.from('no image') });
  await expect(page.getByRole('alert')).toContainText('無法開啟這個檔案');
  await input(page).fill('abc');
  await expect(page.getByRole('alert')).toHaveCount(0);
});

/** Pastes or drops a file, together with some text if given. */
async function transfer(page: Page, type: 'paste' | 'drop', file: { buffer: Buffer }, text = '') {
  await input(page).evaluate(
    (field, { type, bytes, text }) => {
      const data = new DataTransfer();
      data.items.add(new File([new Uint8Array(bytes)], 'image.png', { type: 'image/png' }));
      if (text) data.setData('text/plain', text);
      const options = { bubbles: true, cancelable: true };
      field.dispatchEvent(
        type === 'paste'
          ? new ClipboardEvent('paste', { ...options, clipboardData: data })
          : new DragEvent('drop', { ...options, dataTransfer: data }),
      );
    },
    { type, bytes: [...file.buffer], text },
  );
}

test('reading: a pasted or dropped picture works too, and can be undone', async ({ page }) => {
  await page.goto('');
  await input(page).fill('my text');
  await transfer(page, 'paste', await codePicture('WIFI:T:WPA;S:Cafe;P:coffee2026;;'));
  await expect(wifiName(page)).toHaveValue('Cafe');
  await page.getByText('網址或文字', { exact: true }).first().click();
  await expect(input(page)).toHaveValue('my text');

  await transfer(page, 'drop', await codePicture('from the picture'));
  await expect(input(page)).toHaveValue('from the picture');
  await readResult(page).getByRole('button', { name: '復原' }).click();
  await expect(input(page)).toHaveValue('my text');
  await expect(readResult(page)).toHaveCount(0);

  // Spreadsheets add a picture to copied text. There, the text counts.
  await transfer(page, 'paste', await codePicture('from the picture'), 'cells');
  await page.waitForTimeout(500);
  await expect(input(page)).toHaveValue('my text');
});

test('test scan: says when a code is readable, and warns when it is not', async ({ page }) => {
  const isReadable = page.getByText('已試掃，可以讀取');
  await page.goto('');
  await input(page).fill('https://example.com/menu');
  await expect(isReadable).toBeVisible();
  await styleSummary(page).click();

  // A code as the logo: phones may read that one.
  await logoInput(page).setInputFiles(await codePicture('https://example.com/other'));
  await expect(page.getByRole('status')).toContainText('Logo 裡有另一個 QR Code');
  await expect(isReadable).toHaveCount(0);
  await logoInput(page).setInputFiles(pngFile(50, 50, [200, 0, 0]));
  await expect(isReadable).toBeVisible();
  await expect(page.getByRole('status')).not.toContainText('Logo');

  await page.getByLabel('圖案顏色').fill('#fefefe');
  await expect(page.getByRole('status')).toContainText('已自動試掃，但讀不出內容。');
  await expect(isReadable).toHaveCount(0);
  await page.getByRole('button', { name: '恢復預設顏色' }).click();
  await expect(isReadable).toBeVisible();
});

test('test scan: a batch is checked completely', async ({ page }) => {
  await page.goto('');
  await page.getByText('批次', { exact: true }).click();
  await page.getByRole('textbox', { name: '每行一個 QR Code' }).fill('a\nb\nc');
  await download(page, page.getByRole('button', { name: /下載全部（/ }));
  await expect(page.getByText('已試掃全部 3 個，都可以讀取。')).toBeVisible();

  await styleSummary(page).click();
  await page.getByLabel('圖案顏色').fill('#fefefe');
  await expect(page.getByText(/已試掃全部/)).toHaveCount(0);
  await download(page, page.getByRole('button', { name: /下載全部（/ }));
  await expect(page.getByText('試掃時全部讀不出來，使用前請先用手機確認。')).toBeVisible();
});

test('reading and test scans work offline once the app is stored', async ({ page, context }) => {
  await page.goto('');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await context.setOffline(true);
  await readInput(page).setInputFiles(await codePicture('offline'));
  await expect(input(page)).toHaveValue('offline');
  await expect(page.getByText('已試掃，可以讀取')).toBeVisible();
});

test('without the reader, everything else still works and no false alarm appears', async ({ page, context }) => {
  await context.route(/\/assets\/decode-.*\.js/, (route) => route.abort());
  await page.goto('');
  await readInput(page).setInputFiles(await codePicture('abc'));
  await expect(page.getByRole('alert')).toContainText('讀取功能載入失敗');
  await input(page).fill('abc');
  expect(decode((await download(page)).data)).toBe('abc');
  await page.waitForTimeout(500);
  await expect(page.getByRole('status')).toHaveText('已產生 QR Code。');
});

/** Presses a button for printing and returns the number of pages. The sheet stays visible. */
async function printPages(page: Page, button: string) {
  await page.emulateMedia({ media: 'screen' });
  await page.evaluate(() => {
    document.documentElement.removeAttribute('data-printed');
    window.print = () => document.documentElement.setAttribute('data-printed', '');
  });
  await page.getByRole('button', { name: button }).click();
  await expect(page.locator('html[data-printed]')).toBeAttached();
  await page.emulateMedia({ media: 'print' });
  const pdf = (await page.pdf({ preferCSSPageSize: true })).toString('latin1');
  return pdf.match(/\/Type\s*\/Page\b/g)!.length;
}

test('Wi-Fi sign: prints the title, name and password next to the code', async ({ page }) => {
  await page.goto('');
  await wifiMode(page).click();
  await wifiName(page).fill('Cafe');
  await wifiPassword(page).fill('coffee2026');
  const sheet = page.locator('#print-sheet');
  for (const [button, copies] of [['列印，整頁一張', 1], ['列印，一頁兩張', 2]] as const) {
    expect(await printPages(page, button)).toBe(1);
    await expect(sheet.getByText('免費 Wi-Fi', { exact: true })).toHaveCount(copies);
    await expect(sheet.getByText('Cafe', { exact: true })).toHaveCount(copies);
    await expect(sheet.getByText('coffee2026', { exact: true })).toHaveCount(copies);
    const images = await sheet.getByRole('presentation').all();
    expect(images).toHaveLength(copies);
    for (const image of images) expect(decode(await image.screenshot())).toBe('WIFI:T:WPA;S:Cafe;P:coffee2026;;');
  }

  await page.emulateMedia({ media: 'screen' });
  await page.getByLabel('告示牌上印出密碼').uncheck();
  // The old sheet, which still has the password, must not be left behind.
  await expect(sheet).toHaveCount(0);
  await styleSummary(page).click();
  await caption(page).fill('訪客專用');
  await printPages(page, '列印，整頁一張');
  await expect(sheet).toContainText('訪客專用');
  await expect(sheet).not.toContainText('密碼');

  // The longest values still fit on one page.
  await page.emulateMedia({ media: 'screen' });
  await page.getByLabel('告示牌上印出密碼').check();
  await caption(page).fill('測'.repeat(30));
  await wifiName(page).fill('W'.repeat(32));
  await wifiPassword(page).fill('W'.repeat(63));
  for (const button of ['列印，整頁一張', '列印，一頁兩張']) {
    expect(await printPages(page, button)).toBe(1);
    expect(await sheet.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
  }

  await page.emulateMedia({ media: 'screen' });
  await page.getByLabel('這個網路沒有密碼').check();
  await expect(page.getByLabel('告示牌上印出密碼')).toHaveCount(0);
  await printPages(page, '列印，整頁一張');
  await expect(sheet).toContainText('不需要密碼');
});

test('batch: serial numbers become a list, which prints as small labels', async ({ page }) => {
  await page.goto('');
  await batchMode(page).click();
  await page.getByText('自動產生連號').click();
  const add = page.getByRole('button', { name: '加入清單' });
  await add.click();
  await expect(page.getByRole('alert')).toHaveText('請輸入網址或文字。');
  await page.getByLabel('網址或文字的格式').fill('https://example.com/t/{編號}');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.getByLabel('下方文字的格式').fill('第 {編號} 桌');
  await page.getByRole('textbox', { name: '到', exact: true }).fill('24');
  await add.click();
  await expect(page.getByText('共 24 個')).toBeVisible();
  // More numbers go to the end.
  await page.getByRole('textbox', { name: '從', exact: true }).fill('25');
  await page.getByRole('textbox', { name: '到', exact: true }).fill('26');
  await add.click();
  await expect(page.getByText('共 26 個')).toBeVisible();

  expect(await printPages(page, '列印全部，一頁 24 個')).toBe(2);
  const codes = await page.locator('#print-sheet img').all();
  expect(codes).toHaveLength(26);
  for (const i of [0, 23, 25]) expect(decode(await codes[i].screenshot())).toBe(`https://example.com/t/${i + 1}`);
  expect(await printPages(page, '列印全部，一頁 12 個')).toBe(3);
});

test('batch: a list of people becomes contact cards', async ({ page }) => {
  await page.goto('');
  await batchMode(page).click();
  // The headings are enough to recognise it.
  await batchInput(page).fill('姓名\t手機\t職稱\n王小明\t912345678\t經理\n陳小華\t0987654321\t設計師');
  await expect(page.getByLabel('批次製作電子名片')).toBeChecked();
  await expect(page.getByRole('status')).toContainText('第 2 行的電話少了開頭的 0，已自動補上。');
  await expect(page.getByRole('list', { name: '批次清單' })).toContainText('王小明 · 0912345678 · 經理');

  const files = unzipSync(new Uint8Array((await download(page, batchButton(page))).data));
  expect(Object.keys(files)).toEqual(['1-王小明.png', '2-陳小華.png']);
  const card = Buffer.from(files['1-王小明.png']);
  expect(decode(card)).toBe('BEGIN:VCARD\nVERSION:3.0\nN:王小明;;;;\nFN:王小明\nTITLE:經理\nTEL;TYPE=CELL:0912345678\nEND:VCARD');
  expect(PNG.sync.read(card).height).toBeGreaterThan(1024);

  await page.getByLabel('在 QR Code 下方印出姓名').uncheck();
  const plain = unzipSync(new Uint8Array((await download(page, batchButton(page))).data));
  expect(PNG.sync.read(Buffer.from(plain['1-王小明.png'])).height).toBe(1024);
  await page.getByLabel('批次製作網址或文字').check();
  await expect(page.getByLabel('批次製作網址或文字')).toBeChecked();
});

test('an address with a mistake at the beginning is explained and can be repaired', async ({ page }) => {
  await page.goto('');
  await input(page).fill('https：//example．com/?fbclid=1');
  await expect(page.getByText('網址的開頭寫錯了，掃描後可能打不開。')).toBeVisible();
  // The code has the right content, but that would give a wrong impression here.
  await page.waitForTimeout(600);
  await expect(page.getByText('已試掃，可以讀取')).toHaveCount(0);
  await page.getByRole('button', { name: '改成 https://example.com/?fbclid=1' }).click();
  await expect(input(page)).toHaveValue('https://example.com/?fbclid=1');
  await expect(page.getByText('已試掃，可以讀取')).toBeVisible();

  // The next suggestion takes its place, and keeps the keyboard focus.
  const remove = page.getByRole('button', { name: '去除追蹤碼' });
  await expect(remove).toBeFocused();
  await remove.click();
  await expect(input(page)).toHaveValue('https://example.com/');
  await page.getByRole('button', { name: '復原' }).click();
  await expect(input(page)).toHaveValue('https://example.com/?fbclid=1');

  await input(page).fill('example.com');
  await expect(page.getByText(/網址少了開頭的 https/)).toBeVisible();
  await page.getByRole('button', { name: '改成 https://example.com' }).click();
  expect(decode((await download(page)).data)).toBe('https://example.com');
  await page.getByRole('button', { name: '復原' }).click();
  await expect(input(page)).toHaveValue('example.com');
});

test('batch: a dropped file does not close the page, and the list stays', async ({ page }) => {
  await page.goto('');
  await batchMode(page).click();
  await batchInput(page).fill(tables(3));
  const prevented = await batchInput(page).evaluate((field) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File(['x'], 'list.xlsx'));
    const send = (type: string) =>
      !field.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer }));
    return [send('dragover'), send('drop')];
  });
  expect(prevented).toEqual([true, true]);
  await expect(page.getByRole('alert')).toContainText('這裡不能拖進檔案');
  await expect(batchInput(page)).toHaveValue(tables(3));
  await batchInput(page).fill(tables(2));
  await expect(page.getByRole('alert')).toHaveCount(0);
});
