import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import jsQR from 'jsqr';
import { PNG } from 'pngjs';
import QRCode from 'qrcode';
import { disguisedWebsite, shortenAddress, suggestAddress } from '../src/lib/address.ts';
import { MAX_BATCH, checkBatch } from '../src/lib/batch.ts';
import { textFileName, wifiFileName } from '../src/lib/fileName.ts';
import { parseCode } from '../src/lib/parseCode.ts';
import {
  MAX_BYTES,
  MAX_BYTES_WITH_LOGO,
  MAX_CHARS,
  checkContent,
  detectInAppBrowser,
  hasHiddenCharacters,
  qrOptions,
  trimInvisible,
} from '../src/lib/qr.ts';
import { decodeText } from '../src/lib/scan.ts';
import { serialList } from '../src/lib/serialList.ts';
import { DEFAULT_STYLE, colorWarning, fitLogo, logoArea, type Logo } from '../src/lib/style.ts';
import { createSvg } from '../src/lib/svg.ts';
import { findTracking } from '../src/lib/tracking.ts';
import { parseStoredStyle } from '../src/lib/useStoredStyle.ts';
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
    const png = PNG.sync.read(await QRCode.toBuffer(content, { ...qrOptions(content, DEFAULT_STYLE), width: 1024 }));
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
  for (const [content, expected] of cases) assert.equal(`${textFileName(content)}.png`, expected, content);
  assert.equal(`${wifiFileName('小明 咖啡館')}.png`, 'qrcode-wifi-小明-咖啡館.png');
  assert.equal(`${wifiFileName('///')}.png`, 'qrcode-wifi.png');
});

/** Works out which modules of an SVG file are dark, from its path. */
function readSvg(svg: string): number[][] {
  // Even-odd fill: a module is dark if an odd number of vertical edges lie to its left.
  const full = Number(/viewBox="0 0 (\d+)/.exec(svg)![1]);
  const path = /evenodd" d="([^"]+)"/.exec(svg)![1];
  const crossings = Array.from({ length: full }, () => new Uint8Array(full + 1));
  let [x, y, startX, startY] = [0, 0, 0, 0];
  const vertical = (to: number) => {
    for (let row = Math.min(y, to); row < Math.max(y, to); row++) crossings[row][x] ^= 1;
    y = to;
  };
  for (const [, command, a, b] of path.matchAll(/([MHVz])(\d+)?(?: (\d+))?/g)) {
    if (command === 'M') [x, y, startX, startY] = [+a, +b, +a, +b];
    else if (command === 'H') x = +a;
    else if (command === 'V') vertical(+a);
    else {
      assert.ok(x === startX || y === startY, 'closing lines must not be diagonal');
      vertical(startY);
      x = startX;
    }
  }
  return crossings.map((row) => {
    let dark = 0;
    return Array.from({ length: full }, (_, column) => (dark ^= row[column]));
  });
}

test('createSvg fills exactly the dark modules, with a margin of 4', () => {
  for (const content of ['a', 'https://example.com/a?b=1', '繁體中文 🎉'.repeat(20), 'x'.repeat(MAX_BYTES)]) {
    const svg = createSvg(content);
    assert.ok(!svg.includes('stroke'));
    const { modules } = QRCode.create(content, qrOptions(content, DEFAULT_STYLE));
    const rows = readSvg(svg);
    assert.equal(rows.length, modules.size + 8);
    rows.forEach((row, y) =>
      row.forEach((dark, x) => {
        const [r, c] = [y - 4, x - 4];
        const inside = r >= 0 && c >= 0 && r < modules.size && c < modules.size;
        assert.equal(dark, inside ? modules.get(r, c) : 0, `row ${y}, column ${x}`);
      }),
    );
  }
});

test('findTracking removes only tracking parameters and leaves the rest untouched', () => {
  const cases: [string, string, string[]][] = [
    ['https://a.com/?fbclid=1', 'https://a.com/', ['fbclid']],
    ['https://a.com/p?id=5&utm_source=x&UTM_Medium=y&q=%E6%B8%AC+%20a#top', 'https://a.com/p?id=5&q=%E6%B8%AC+%20a#top', ['utm_source', 'utm_medium']],
    ['https://例子.台灣/路徑?gclid=1&名稱=值', 'https://例子.台灣/路徑?名稱=值', ['gclid']],
    ['https://youtu.be/abc?si=XYZ&t=30', 'https://youtu.be/abc?t=30', ['si']],
    ['https://www.youtube.com/watch?v=abc&si=XYZ', 'https://www.youtube.com/watch?v=abc', ['si']],
    ['https://x.com/a/status/1?s=46&t=abc', 'https://x.com/a/status/1', ['s', 't']],
    ['https://www.threads.com/@a/post/1?xmt=abc', 'https://www.threads.com/@a/post/1', ['xmt']],
    ['http://user@a.com:8080?fbclid', 'http://user@a.com:8080', ['fbclid']],
  ];
  for (const [input, cleaned, names] of cases) assert.deepEqual(findTracking(input), { cleaned, names }, input);
});

test('findTracking leaves everything else alone', () => {
  for (const content of [
    '',
    'https://a.com/',
    'https://a.com/?id=5&source=fbclid',
    'https://a.com/?s=shoes&t=1&si=2',
    'https://notyoutube.com/?si=1',
    'https://a.com/#?utm_source=x',
    'https://a.com/utm_source=x',
    'mailto:a@b.com?utm_source=x',
    '看這裡 https://a.com/?fbclid=1',
    'https://a.com/?fbclid=1 看這裡',
    'https://a.com/?fbclid=1\nhttps://b.com/',
  ]) {
    assert.equal(findTracking(content), null, content);
  }
});

test('findTracking stays fast on huge input', () => {
  const start = performance.now();
  findTracking('https://a.com/?' + 'a&'.repeat(1_000_000));
  findTracking('https://' + '@'.repeat(2_000_000));
  findTracking('h'.repeat(3_000_000));
  assert.ok(performance.now() - start < 1500);
});

// Only the browser draws the logo itself, so the tests do not need a real canvas.
const logo = (width: number, height: number) =>
  ({ width, height, dataUrl: 'data:image/png;base64,TEST', source: null as unknown }) as Logo;

test('colorWarning accepts readable colours and explains the others', () => {
  for (const [dark, light] of [['#1a1a1a', '#ffffff'], ['#dc2626', '#ffffff'], ['#0d9488', '#ffffff'], ['#7c2d12', '#fde68a']]) {
    assert.equal(colorWarning({ dark, light }), null, `${dark} on ${light}`);
  }
  for (const [dark, light] of [['#facc15', '#ffffff'], ['#9ca3af', '#d1d5db'], ['#ffffff', '#ffffff'], ['#000000', '#000000']]) {
    assert.match(colorWarning({ dark, light })!, /太接近/, `${dark} on ${light}`);
  }
  assert.match(colorWarning({ dark: '#ffffff', light: '#1a1a1a' })!, /比背景淺/);
});

test('the area behind the logo is centred, inside the limit and big enough for the logo', () => {
  for (let modules = 21; modules <= 177; modules += 4) {
    for (const [width, height] of [[1, 1], [3, 1], [1, 3], [1000, 10], [1, 500], [1024, 768]]) {
      const area = logoArea(modules, { width, height });
      assert.ok(area.width % 2 === 1 && area.height % 2 === 1);
      assert.ok(area.width * area.height <= modules ** 2 * 0.07, `${modules}: ${area.width} x ${area.height}`);
      const image = fitLogo(area, { width, height });
      assert.ok(image.width > 0 && image.width <= area.width - 1 && image.height <= area.height - 1);
      assert.ok(Math.abs(image.width / image.height / (width / height) - 1) < 1e-9, 'keeps its shape');
    }
  }
});

test('codes still decode when everything behind the logo is wrong', () => {
  const style = { ...DEFAULT_STYLE, logo: logo(1, 1) };
  for (const length of [1, 10, 25, 58, 59, 74, 75, 120, 194, 250, 500]) {
    const content = 'https://example.com/?q='.repeat(30).slice(0, length);
    const { modules } = QRCode.create(content, qrOptions(content, style));
    const area = logoArea(modules.size, style.logo);
    const scale = 6;
    const side = (modules.size + 8) * scale;
    const pixels = new Uint8ClampedArray(side * side * 4).fill(255);
    const centre = (modules.size - 1) / 2;
    for (let y = 0; y < side; y++) {
      for (let x = 0; x < side; x++) {
        const [row, column] = [Math.floor(y / scale) - 4, Math.floor(x / scale) - 4];
        if (row < 0 || column < 0 || row >= modules.size || column >= modules.size) continue;
        const hidden = Math.abs(row - centre) < area.height / 2 && Math.abs(column - centre) < area.width / 2;
        if (!!modules.get(row, column) !== hidden) pixels.fill(0, (y * side + x) * 4, (y * side + x) * 4 + 3);
      }
    }
    assert.equal(jsQR(pixels, side, side)?.data, content, `${length} characters`);
  }
});

test('checkContent allows less content next to a logo', () => {
  const style = { ...DEFAULT_STYLE, logo: logo(1, 1) };
  assert.ok('isDense' in checkContent('a'.repeat(MAX_BYTES_WITH_LOGO), style));
  const over = checkContent('a'.repeat(MAX_BYTES_WITH_LOGO + 1), style);
  assert.ok('error' in over && over.error.includes('移除 Logo'));
  const wayOver = checkContent('a'.repeat(MAX_BYTES + 1), style);
  assert.ok('error' in wayOver && wayOver.error.startsWith('內容太長'), 'removing the logo would not be enough');
});

test('createSvg uses the chosen colours and puts the logo in the middle', () => {
  const plain = createSvg('abc');
  assert.ok(plain.includes('fill="#000000"') && plain.includes('fill="#ffffff"') && !plain.includes('<image'));
  const svg = createSvg('abc', { ...DEFAULT_STYLE, dark: '#123456', light: '#fedcba', logo: logo(2, 1) });
  assert.ok(svg.includes('fill="#123456"') && svg.includes('fill="#fedcba"') && !svg.includes('#000000'));
  const rows = readSvg(svg);
  const [, x, y, width, height] = /<image x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/.exec(svg)!.map(Number);
  assert.ok(Math.abs(2 * x + width - rows.length) < 1e-9 && Math.abs(2 * y + height - rows.length) < 1e-9);

  // No dark modules behind the logo, and all others unchanged.
  const { modules } = QRCode.create('abc', qrOptions('abc', { ...DEFAULT_STYLE, logo: logo(2, 1) }));
  const area = logoArea(modules.size, { width: 2, height: 1 });
  const centre = (modules.size - 1) / 2;
  for (let r = 0; r < modules.size; r++) {
    for (let c = 0; c < modules.size; c++) {
      const hidden = Math.abs(r - centre) < area.height / 2 && Math.abs(c - centre) < area.width / 2;
      assert.equal(rows[r + 4][c + 4], hidden ? 0 : modules.get(r, c), `row ${r}, column ${c}`);
    }
  }
  assert.ok(svg.includes('xlink:href="data:image/png;base64,TEST"'));
});

test('createSvg puts the caption below the code without covering or squeezing it', () => {
  const plain = createSvg('abc');
  const svg = createSvg('abc', DEFAULT_STYLE, { dataUrl: 'data:image/png;base64,TEXT', width: 4000, height: 500 });
  const [, full] = /viewBox="0 0 (\d+) \1"/.exec(plain)!.map(Number);
  assert.ok(svg.includes(`viewBox="0 0 ${full} ${full * 1.125}"`));
  assert.ok(svg.includes('width="1024" height="1152"'));
  assert.ok(svg.includes(`<image x="0" y="${full}" width="${full}" height="${full / 8}" xlink:href="data:image/png;base64,TEXT"/>`));
  assert.ok(svg.includes(`d="M0 0H${full}V${full * 1.125}H0z"`), 'the background reaches to the bottom');
  assert.equal(/evenodd" d="([^"]+)"/.exec(svg)![1], /evenodd" d="([^"]+)"/.exec(plain)![1]);
});

test('parseStoredStyle only accepts what the page has stored itself', () => {
  const logoUrl = 'data:image/png;base64,iVBORw0KGgo=';
  const good = { dark: '#123abc', light: '#ffffff', logo: logoUrl };
  assert.deepEqual(parseStoredStyle(JSON.stringify(good)), good);
  assert.deepEqual(parseStoredStyle(JSON.stringify({ ...good, logo: null, extra: 1 })), { ...good, logo: null });
  for (const logo of ['https://example.com/a.png', 'data:image/svg+xml;base64,AAAA', `${logoUrl}"/><script>`, 5, {}]) {
    assert.equal(parseStoredStyle(JSON.stringify({ ...good, logo }))!.logo, null);
  }
  for (const json of [null, '', '{', 'null', '5', '[]', '{}', JSON.stringify({ ...good, dark: 'red' }), JSON.stringify({ ...good, light: '#fff"/>' }), JSON.stringify({ ...good, dark: ['#123abc'] })]) {
    assert.equal(parseStoredStyle(json), null, `${json}`);
  }
});

test('codes with a logo never have the size where scanners look for a mark in the middle', () => {
  const style = { ...DEFAULT_STYLE, logo: logo(3, 1) };
  for (let length = 1; length <= MAX_BYTES_WITH_LOGO; length += length < 220 ? 1 : 25) {
    const content = 'a'.repeat(length);
    const options = qrOptions(content, style);
    const { version } = QRCode.create(content, options);
    assert.ok(version < 7 || version > 13, `${length} characters: version ${version}`);
    assert.ok(options.errorCorrectionLevel === 'H' || (options.errorCorrectionLevel === 'Q' && version < 7));
  }
  assert.equal(qrOptions('a'.repeat(100), DEFAULT_STYLE).errorCorrectionLevel, 'M');
  assert.equal(qrOptions('a'.repeat(100), DEFAULT_STYLE).version, undefined);
});

test('the preview for shared links has a full address and matches the image', () => {
  const html = readFileSync('index.html', 'utf8');
  const meta = (property: string) => new RegExp(`<meta property="${property}" content="([^"]+)"`).exec(html)?.[1];
  const site = meta('og:url')!;
  assert.match(site, /^https:\/\/.+\/qr-code-generator\/$/);
  const image = meta('og:image')!;
  assert.ok(image.startsWith(site), 'relative addresses do not work');
  const file = readFileSync(`public/${image.slice(site.length)}`);
  const png = PNG.sync.read(file);
  assert.deepEqual([png.width, png.height].map(String), [meta('og:image:width'), meta('og:image:height')]);
  assert.ok(file.length < 300_000, 'some apps ignore large images');
  // The codes on the left and right of the picture should work, too. jsQR reads one at a time.
  const half = png.width / 2;
  for (const left of [0, half]) {
    const part = new PNG({ width: half, height: png.height });
    PNG.bitblt(png, part, left, 0, half, png.height, 0, 0);
    assert.equal(jsQR(new Uint8ClampedArray(part.data), half, png.height)?.data, site);
  }
});

/** [caption, content, file name] of every code, or the message. */
const batch = (text: string, style = DEFAULT_STYLE) => {
  const result = checkBatch(text, style);
  if ('items' in result) return result.items.map(({ caption, content, fileName }) => [caption, content, fileName]);
  return 'error' in result ? result.error : result.hint;
};

test('checkBatch reads lists from spreadsheets and typed ones', () => {
  const table = [
    ['第 1 桌', 'https://a.com/1', '1-第-1-桌'],
    ['第 2 桌', 'https://a.com/2', '2-第-2-桌'],
  ];
  for (const text of [
    '第 1 桌\thttps://a.com/1\n第 2 桌\thttps://a.com/2',
    // Windows line breaks, blank lines and cells, other order, extra column, headings
    '\n第 1 桌\t\thttps://a.com/1\r\n\t\r\n 第 2 桌 \thttps://a.com/2\t\r\n',
    'https://a.com/1\t第 1 桌\nhttps://a.com/2\t第 2 桌',
    '第 1 桌\thttps://a.com/1\t靠窗\n第 2 桌\thttps://a.com/2\t角落',
    '桌號\t網址\n第 1 桌\thttps://a.com/1\n第 2 桌\thttps://a.com/2',
    '第 1 桌 https://a.com/1\n第 2 桌：https://a.com/2',
    '第 1 桌, https://a.com/1\n第 2 桌，https://a.com/2\u200B',
  ]) {
    assert.deepEqual(batch(text), table, JSON.stringify(text));
  }
});

test('checkBatch never splits an address or a text by mistake', () => {
  for (const line of [
    'https://maps.example.com/@25.03,121.56,17z',
    'https://a.com/?u=https://b.com',
    'https://a.com/1,https://a.com/2',
    '小明咖啡館, 台北市',
    '第1桌https://a.com',
    'WIFI:T:WPA;S:a;P:b;;',
  ]) {
    assert.deepEqual((batch(line) as string[][]).map(([caption, content]) => [caption, content]), [['', line]]);
  }
  // Without any address, the second column is the content.
  assert.deepEqual(batch('A\tB'), [['A', 'B', '1-A']]);
  // Headings are only left out if everything else has an address.
  assert.equal((batch('A\tB\nC\tD') as string[][]).length, 2);
});

test('checkBatch names files in order, without leaking secrets', () => {
  const names = (text: string) => (batch(text) as string[][]).map(([, , name]) => name);
  assert.deepEqual(names('https://www.a.com/x?token=secret\nWIFI:T:WPA;S:a;P:secret;;\na/b\thttps://a.com'), ['1-a.com', '2', '3-a-b']);
  const many = names(Array.from({ length: 12 }, () => 'same\thttps://a.com').join('\n'));
  assert.deepEqual([many[0], many[11], new Set(many).size], ['01-same', '12-same', 12]);
});

test('checkBatch stops at problems and says where they are', () => {
  assert.equal(batch(' \n\t\n'), '每行一個，可以直接從 Excel 貼上');
  assert.match(batch('a\n\n' + '測'.repeat(778) + '\nb') as string, /^第 3 行：內容太長/);
  assert.match(batch('字'.repeat(31) + '\thttps://a.com') as string, /^第 1 行：文字太長/);
  assert.match(batch(['a', 'x'.repeat(2400), 'x'.repeat(2500), 'x'.repeat(2600)].join('\n')) as string, /^第 2 行.*另有 2 行/);
  const long = 'x'.repeat(1500);
  assert.equal((batch(long) as string[][]).length, 1);
  assert.match(batch(long, { ...DEFAULT_STYLE, logo: logo(1, 1) }) as string, /^第 1 行：放 Logo/);

  const lines = (count: number) => Array.from({ length: count }, (_, i) => `t\thttps://a.com/${i}`).join('\n');
  assert.equal((batch(lines(MAX_BATCH)) as string[][]).length, MAX_BATCH);
  assert.equal((batch(`A\tB\n${lines(MAX_BATCH)}`) as string[][]).length, MAX_BATCH, 'headings do not count');
  assert.match(batch(lines(MAX_BATCH + 1)) as string, /一次最多 200 個/);
});

test('checkBatch warns about typical copying mistakes', () => {
  const warnings = (text: string) => {
    const result = checkBatch(text);
    return 'warnings' in result ? result.warnings : null;
  };
  assert.deepEqual(warnings('A\thttps://a.com/1\nB\thttps://a.com/2'), []);
  assert.deepEqual(warnings('只有\n文字'), []);
  assert.deepEqual(warnings('第 1 桌\nhttps://a.com/1\n第 2 桌\nhttps://a.com/2'), ['第 1 行沒有網址，掃描後只會看到文字。（另有 1 行也是）']);
  assert.deepEqual(warnings('A\thttps://a.com/1\nB\thttps://a.com/1'), ['第 2 行和第 1 行的內容相同。']);
});

test('checkBatch stays fast on huge input', () => {
  const start = performance.now();
  for (const text of ['a\n'.repeat(1_000_000), 'a '.repeat(1_500_000), ' '.repeat(3_000_000), '\t'.repeat(1_000_000) + 'a', ('a '.repeat(2990) + '\n').repeat(200)]) {
    checkBatch(text);
  }
  assert.ok(performance.now() - start < 5000, `${performance.now() - start} ms`);
});

test('parseCode: reads back every Wi-Fi network made here', () => {
  for (const network of [
    { name: '小明咖啡館', password: 'coffee2026', open: false, hidden: false },
    { name: 'a;b:c,"d"\\e', password: ';:,"\\12345', open: false, hidden: true },
    { name: '"quoted"', password: '"12345678"', open: false, hidden: false },
    { name: 'Guest', password: '', open: true, hidden: false },
  ]) {
    const result = checkWifi(network);
    assert.ok('content' in result);
    assert.deepEqual(parseCode(result.content), { mode: 'wifi', network });
  }

});

test('parseCode: understands codes made elsewhere', () => {
  const wifi = (content: string) => {
    const parsed = parseCode(content);
    return parsed.mode === 'wifi' && parsed.network;
  };
  assert.deepEqual(wifi('WIFI:S:Home;T:WPA2;P:"my pass 1";H:false;;'), { name: 'Home', password: 'my pass 1', open: false, hidden: false });
  assert.deepEqual(wifi('wifi:T:SAE;S:Home;P:12345678'), { name: 'Home', password: '12345678', open: false, hidden: false });
  assert.deepEqual(wifi('WIFI:S:Cafe;;'), { name: 'Cafe', password: '', open: true, hidden: false });

});

test('parseCode: keeps everything as text that would lose details in the fields', () => {
  for (const content of [
    'https://example.com/?a=1',
    'WIFI:',
    'WIFI:T:WEP;S:Old;P:12345;;',
    'WIFI:T:WPA2-EAP;S:Office;E:PEAP;I:amy;P:12345678;;',
    'WIFI:T:WPA;S:Home;P: 12345678;;',
    'WIFI:T:WPA;S:Home;P:short;;',
    'WIFI:T:WPA;S:Home;S:Other;P:12345678;;',
    'BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Amy\r\nTEL:0912345678\r\nEND:VCARD\r\n',
    'BEGIN:VCALENDAR\nEND:VCALENDAR',
    // Not visible in the fields
    'WIFI:T:WPA;S:Cafe\nX;P:12345678;;',
    'WIFI:T:WPA;S:Cafe\u202Eeerf;P:12345678;;',
  ]) {
    assert.deepEqual(parseCode(content), { mode: 'text', text: content });
  }
});

test('decodeText: reads UTF-8, declared encodings and undeclared Big5', () => {
  const big5 = Uint8Array.of(0xa4, 0xa4, 0xa4, 0xe5);
  assert.equal(decodeText(new TextEncoder().encode('中文 🎉')), '中文 🎉');
  assert.equal(decodeText(big5), '中文');
  assert.equal(decodeText(big5, 28), '中文');
  assert.equal(decodeText(Uint8Array.of(0xe9), 3), 'é');
  // Not valid in any of them, but better than nothing
  assert.equal(decodeText(Uint8Array.of(0x61, 0xe4)), 'a\uFFFD');
});

test('serialList: puts the number where it belongs', () => {
  const make = (content: string, caption: string, from: string, to: string) =>
    serialList({ content, caption, from, to });
  assert.deepEqual(make('https://a.tw/{編號}?x={編號}', '第 {編號} 桌', '9', '10'), {
    lines: '第 9 桌\thttps://a.tw/9?x=9\n第 10 桌\thttps://a.tw/10?x=10',
  });
  // Without a place for it, the number goes to the end. Leading zeros are kept.
  assert.deepEqual(make('https://a.tw/', '', '008', '010'), {
    lines: 'https://a.tw/008\nhttps://a.tw/009\nhttps://a.tw/010',
  });
  // From a Chinese keyboard
  assert.deepEqual(make(' A-｛編號｝ ', '', '１', '１'), { lines: 'A-1' });

  for (const [content, from, to, message] of [
    ['', '1', '2', /請輸入網址/],
    ['a', '', '2', /請填數字/],
    ['a', '-1', '2', /請填數字/],
    ['a', '1', '1e3', /請填數字/],
    ['a', '3', '2', /比開始的大/],
    ['a', '1', '201', /最多 200 個（目前 201 個）/],
    ['a', '1', '999999999', /最多 200 個/],
  ] as const) {
    const result = make(content, '', from, to);
    assert.match('error' in result ? result.error : '', message);
  }

  const full = make('https://a.tw/', '第 {編號} 桌', '1', '200');
  const batch = checkBatch('lines' in full ? full.lines : '');
  assert.equal('items' in batch && batch.items.length, 200);
  assert.deepEqual('items' in batch && batch.items[199], {
    caption: '第 200 桌',
    content: 'https://a.tw/200',
    fileName: '200-第-200-桌',
  });
});

test('hasHiddenCharacters: finds what can disguise an address, but accepts normal text', () => {
  for (const text of ['https://evil.example/\u202Emoc.elpmaxe', 'https://exam\u200Bple.com', 'a\u00ADb', 'a\0b', 'a\x85b', 'a\uFEFFb']) {
    assert.ok(hasHiddenCharacters(text), JSON.stringify(text));
  }
  for (const text of ['第一行\r\n第二行\tb', '👨‍👩‍👧 ❤️ 🏳️‍🌈', '\u3000全形　空白', 'é ü ñ', 'שלום', 'مرحبا']) {
    assert.ok(!hasHiddenCharacters(text), JSON.stringify(text));
  }
});

test('checkBatch warns about invisible characters inside an address', () => {
  const result = checkBatch('https://a.tw/1\nhttps://a\u200B.tw/2\n\u200Bhttps://a.tw/3\u200B');
  assert.deepEqual('warnings' in result && result.warnings, ['第 2 行含有看不見的特殊字元，網址可能會打不開。']);
});

test('suggestAddress: repairs the beginning of an address', () => {
  for (const [text, address, problem] of [
    ['example.com', 'https://example.com', 'missing'],
    ['www.example.museum/a?b=1#c', 'https://www.example.museum/a?b=1#c', 'missing'],
    ['shop.example.com.tw:8080/菜單', 'https://shop.example.com.tw:8080/菜單', 'missing'],
    ['httpbin.org', 'https://httpbin.org', 'missing'],
    ['https：//example．com／a', 'https://example.com/a', 'wrong'],
    ['https://。example.com', null, null],
    ['https:／／example。com', 'https://example.com', 'wrong'],
    ['https:/example.com', 'https://example.com', 'wrong'],
    ['http//example.com', 'http://example.com', 'wrong'],
    ['HTTPS;//example.com', 'https://example.com', 'wrong'],
    ['https:example.com', 'https://example.com', 'wrong'],
    ['https://https://example.com/a', 'https://example.com/a', 'wrong'],
  ] as const) {
    assert.deepEqual(suggestAddress(text), address && { address, problem }, text);
  }
});

test('suggestAddress: leaves everything else alone', () => {
  for (const text of [
    '',
    'https://example.com',
    'HTTP://example.com/a',
    'http://192.168.1.1/',
    'https://example.com/?url=https://a.com',
    'readme.md',
    'photo.jpg',
    'ming@example.com',
    'mailto:ming@example.com',
    'WIFI:T:WPA;S:a.com;P:12345678;;',
    '3.50',
    '下午 3.30 見',
    '請看 example.com',
    'https',
    'a'.repeat(3000) + '.com',
  ]) {
    assert.equal(suggestAddress(text), null, text.slice(0, 50));
  }
});

test('checkBatch explains addresses with mistakes', () => {
  const batch = checkBatch('第 1 桌\texample.com/1\n第 2 桌\thttps：//example.com/2\n第 3 桌\thttps://example.com/3\n第 4 桌\tabc');
  assert.deepEqual('warnings' in batch && batch.warnings, [
    '第 1 行的網址開頭不對，掃描後可能打不開，應該是「https://example.com/1」。（另有 1 行也是）',
    '第 4 行沒有網址，掃描後只會看到文字。',
  ]);
});

test('suggestAddress never leads to another website than the one that was entered', () => {
  for (const text of [
    'https：//evil.c℀.example.com', 'https：//good.com@evil.example/', 'good.com@evil.example', 'good.com:80@evil.example',
    'https:/good.com\\@evil.example', 'javascript：alert(1)//.com', 'раypal.com', 'www.\u202Egood.com',
  ]) {
    assert.equal(suggestAddress(text), null, text);
  }
});

test('shortenAddress always shows the whole website', () => {
  const long = `https://www.good.com.${'a'.repeat(50)}.evil.example`;
  assert.equal(shortenAddress(`${long}/${'b'.repeat(100)}`), `${long}…`);
  assert.equal(shortenAddress(`https://a.tw/${'b'.repeat(100)}`), `https://a.tw/${'b'.repeat(47)}…`);
  assert.equal(shortenAddress('https://a.tw/b'), 'https://a.tw/b');
});

test('disguisedWebsite: finds the website behind a user name', () => {
  for (const text of [
    'https://good.com@evil.example/', 'https://good.com:80@evil.example', 'HTTP://www.good.com%2Flogin@evil.example?a',
    'https:good.com@evil.example', 'https://a@b@evil.example',
  ]) {
    assert.equal(disguisedWebsite(text), 'evil.example', text);
  }
  for (const text of [
    '', 'https://good.com', 'https://good.com/@user', 'https://good.com/a@b', 'https://good.com?mail=a@b.com',
    'https://good.com#a@b', 'ming@example.com', 'mailto:ming@example.com', 'https://@', `https://${'a'.repeat(3000)}@b.com`,
  ]) {
    assert.equal(disguisedWebsite(text), null, text.slice(0, 40));
  }
});
