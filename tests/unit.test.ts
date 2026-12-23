import assert from 'node:assert/strict';
import { test } from 'node:test';
import jsQR from 'jsqr';
import { PNG } from 'pngjs';
import QRCode from 'qrcode';
import { textFileName, wifiFileName } from '../src/lib/fileName.ts';
import {
  MAX_BYTES,
  MAX_CHARS,
  QR_OPTIONS,
  checkContent,
  detectInAppBrowser,
  trimInvisible,
} from '../src/lib/qr.ts';
import { checkWifi } from '../src/lib/wifi.ts';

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

const network = { name: 'Home', password: 'password', open: false, hidden: false };

test('checkWifi builds the text phones use to join a network', () => {
  const cases: [Partial<typeof network>, string][] = [
    [{}, 'WIFI:T:WPA;S:Home;P:password;;'],
    [{ hidden: true }, 'WIFI:T:WPA;S:Home;P:password;H:true;;'],
    [{ open: true }, 'WIFI:T:nopass;S:Home;;'],
    [{ name: ' 小明咖啡館 ', password: 'coffee2026\n' }, 'WIFI:T:WPA;S:小明咖啡館;P:coffee2026;;'],
    [{ name: 'a b', password: 'two words' }, 'WIFI:T:WPA;S:a b;P:two words;;'],
    [
      { name: 'A;B,C:D"E\\F', password: '\\;,:"$&\'' },
      'WIFI:T:WPA;S:A\\;B\\,C\\:D\\"E\\\\F;P:\\\\\\;\\,\\:\\"$&\';;',
    ],
  ];
  for (const [change, content] of cases) assert.deepEqual(checkWifi({ ...network, ...change }), { content });
});

test('checkWifi asks for what is missing', () => {
  assert.deepEqual(checkWifi({ ...network, name: ' ' }), { hint: '請輸入網路名稱' });
  assert.deepEqual(checkWifi({ ...network, password: '' }), { hint: '請輸入密碼' });
  assert.deepEqual(checkWifi({ ...network, password: '1234567' }), { hint: '密碼至少要 8 個字元' });
});

test('checkWifi rejects what no phone could join, and accepts the exact limits', () => {
  const outcome = (change: Partial<typeof network>) => {
    const result = checkWifi({ ...network, ...change });
    return 'field' in result ? result.field : Object.keys(result)[0];
  };
  assert.equal(outcome({ name: 'a'.repeat(32) }), 'content');
  assert.equal(outcome({ name: 'a'.repeat(33) }), 'name');
  assert.equal(outcome({ name: '測'.repeat(11) }), 'name');
  assert.equal(outcome({ password: 'a'.repeat(63) }), 'content');
  assert.equal(outcome({ password: 'a'.repeat(64) }), 'content', '64 hex digits are a raw key');
  assert.equal(outcome({ password: 'z'.repeat(64) }), 'password');
  assert.equal(outcome({ password: 'ｐassword' }), 'password');
  assert.equal(outcome({ password: '密碼', open: true }), 'content', 'a leftover password is ignored');
});

test('file names show what the code is for, without leaking secrets', () => {
  const cases: [string, string][] = [
    ['https://www.example.com/a?token=secret', 'qrcode-example.com.png'],
    ['HTTP://user:secret@Example.com:8080/x', 'qrcode-Example.com.png'],
    ['https://例子.台灣/路徑', 'qrcode-例子.台灣.png'],
    ['生日快樂！\n第二行', 'qrcode-生日快樂！.png'],
    ['a/b\\c:d*e?f"g<h>i|j k', 'qrcode-a-b-c-d-e-f-g-h-i-j-k.png'],
    ['../../etc/passwd', 'qrcode-etc-passwd.png'],
    ['abc\u202Egnp.exe', 'qrcode-abcgnp.exe.png'],
    ['👍'.repeat(40), `qrcode-${'👍'.repeat(30)}.png`],
    ['otpauth://totp/me?secret=ABC', 'qrcode.png'],
    ['WIFI:T:WPA;S:Home;P:secret;;', 'qrcode.png'],
    ['...', 'qrcode.png'],
    ['https://[::1]/', 'qrcode-[.png'],
  ];
  for (const [content, expected] of cases) assert.equal(textFileName(content), expected, content);
  assert.equal(wifiFileName('小明 咖啡館'), 'qrcode-wifi-小明-咖啡館.png');
  assert.equal(wifiFileName('///'), 'qrcode-wifi.png');
});
