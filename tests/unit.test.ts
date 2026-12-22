import assert from 'node:assert/strict';
import { test } from 'node:test';
import jsQR from 'jsqr';
import { PNG } from 'pngjs';
import QRCode from 'qrcode';
import {
  MAX_BYTES,
  MAX_CHARS,
  QR_OPTIONS,
  checkContent,
  detectInAppBrowser,
  trimInvisible,
} from '../src/lib/qr.ts';

test('trimInvisible removes blanks and invisible characters around the content only', () => {
  const cases: [string, string][] = [
    ['', ''],
    [' \n\t\u3000', ''],
    ['\u200B\uFEFF', ''],
    ['  https://example.com \r\n', 'https://example.com'],
    ['https://example.com\u200B', 'https://example.com'],
    ['\u200Ehttps://example.com\u200F', 'https://example.com'],
    ['\u202A+886912345678\u202C', '+886912345678'],
    ['a \n\u200B b', 'a \n\u200B b'],
    ['👨‍👩‍👧', '👨‍👩‍👧'],
  ];
  for (const [input, expected] of cases) assert.equal(trimInvisible(input), expected);
});

test('trimInvisible stays fast on a long run of blanks', () => {
  const start = performance.now();
  trimInvisible('a' + ' '.repeat(1_000_000) + 'b');
  assert.ok(performance.now() - start < 500);
});

test('checkContent accepts content up to the exact limit of each encoding', () => {
  for (const [char, max] of [['a', MAX_BYTES], ['測', 777], ['7', MAX_CHARS], ['A', 3391]] as const) {
    assert.ok('isDense' in checkContent(char.repeat(max)), `${char} x ${max} fits`);
    const over = checkContent(char.repeat(max + 1));
    assert.ok('error' in over && over.error.startsWith('內容太長'), `${char} x ${max + 1} is too long`);
  }
});

test('checkContent reports the length and explains content that cannot be encoded', () => {
  const over = checkContent('測'.repeat(778));
  assert.ok('error' in over && over.error.includes('目前 2,334 位元組，上限 2,331 位元組'));
  assert.deepEqual(checkContent('a\uD800b'), { error: '這段內容無法轉成 QR Code。' });
});

test('checkContent rejects huge input without encoding it', () => {
  const start = performance.now();
  assert.ok('error' in checkContent('a1'.repeat(1_500_000)));
  assert.ok(performance.now() - start < 500);
});

test('checkContent warns only about dense codes', () => {
  assert.deepEqual(checkContent('https://example.com'), { isDense: false });
  assert.deepEqual(checkContent('a'.repeat(624)), { isDense: false });
  assert.deepEqual(checkContent('a'.repeat(625)), { isDense: true });
});

test('detectInAppBrowser', () => {
  const cases: [string, string | null][] = [
    ['Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 (KHTML, like Gecko) Safari Line/14.0.0', 'LINE'],
    ['Mozilla/5.0 (iPhone) Mobile [FBAN/FBIOS;FBAV/440.0]', 'Facebook'],
    ['Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile Safari/537.36 [FB_IAB/FB4A]', 'Facebook'],
    ['Mozilla/5.0 (iPhone) Mobile Instagram 300.0', 'Instagram'],
    ['Mozilla/5.0 (iPhone) MicroMessenger/8.0', '微信'],
    ['Mozilla/5.0 (X11; Linux x86_64) Chrome/140 Safari/537.36', null],
    ['Mozilla/5.0 (Linux) Offline/1.0', null],
  ];
  for (const [ua, expected] of cases) assert.equal(detectInAppBrowser(ua), expected, ua);
});

test('codes made with the app options decode to the same content', async () => {
  const contents = ['a', 'https://example.com/a?b=1&c=%20x#z', '繁體中文，「測試」', '👨‍👩‍👧‍👦🇹🇼', '第一行\n第二行', 'ABC123abc中文456'];
  for (const content of contents) {
    const png = PNG.sync.read(await QRCode.toBuffer(content, { ...QR_OPTIONS, width: 1024 }));
    const code = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
    assert.equal(code && Buffer.from(code.binaryData).toString('utf8'), content);
  }
});
