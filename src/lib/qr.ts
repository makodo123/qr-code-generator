import QRCode from 'qrcode';
import { DEFAULT_STYLE, type CodeStyle } from './style.ts';

interface QrOptions {
  errorCorrectionLevel: 'M' | 'Q' | 'H';
  version?: number;
  margin: number;
  color: { dark: string; light: string };
}

// Codes of these versions (sizes) have a small position mark exactly in the middle. With a logo
// on top, some scanners mistake details of the logo for the mark and misread the whole code.
const FIRST_WITH_CENTRE_MARK = 7;
const LAST_WITH_CENTRE_MARK = 13;

/** Settings for the qrcode package. Throws an error if the content is too long. */
export function qrOptions(content: string, { dark, light, logo }: CodeStyle): QrOptions {
  const options = { margin: 2, color: { dark, light } };
  if (!logo) return { ...options, errorCorrectionLevel: 'M' };

  // A logo hides part of the code, which takes a high error correction level to repair.
  const versionAt = (errorCorrectionLevel: 'Q' | 'H') =>
    QRCode.create(content, { errorCorrectionLevel }).version;
  const version = versionAt('H');
  if (version < FIRST_WITH_CENTRE_MARK || version > LAST_WITH_CENTRE_MARK) {
    return { ...options, errorCorrectionLevel: 'H' };
  }
  // Slightly too long: the second highest level still repairs over three times what is hidden.
  if (versionAt('Q') < FIRST_WITH_CENTRE_MARK) return { ...options, errorCorrectionLevel: 'Q' };
  return { ...options, errorCorrectionLevel: 'H', version: LAST_WITH_CENTRE_MARK + 1 };
}

// Byte-mode capacity of the largest QR code (version 40) at error correction levels M and H.
export const MAX_BYTES = 2331;
export const MAX_BYTES_WITH_LOGO = 1273;
// Digits are packed tighter than bytes, so this is the most characters any content can have.
// Longer input is rejected without encoding it, which would freeze the page for seconds.
export const MAX_CHARS = 5596;
// From this version on (about 600+ bytes), simulated phone-camera scans of the on-screen
// preview start to fail, so warn the user before they rely on it.
export const DENSE_VERSION = 20;

// Whitespace plus invisible characters (zero-width space, text-direction marks, ...) that come
// along when copying from web pages, chats or contact lists.
const INVISIBLE = /[\s\u200B\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/;

export function trimInvisible(value: string): string {
  let start = 0;
  let end = value.length;
  while (start < end && INVISIBLE.test(value[start])) start++;
  while (end > start && INVISIBLE.test(value[end - 1])) end--;
  return value.slice(start, end);
}

// Control characters except line breaks and tabs, and characters that are invisible or change the
// direction of text. Not the ones that emoji consist of.
const HIDDEN = /[\0-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F\xAD\u200B\u200E\u200F\u2028-\u202E\u2060-\u2069\uFEFF]/;

/** Whether the text can look different from what it is. That is a trick to disguise addresses. */
export const hasHiddenCharacters = (value: string) => HIDDEN.test(value);

const byteLength = (value: string) => new TextEncoder().encode(value).length;
const formatNumber = (value: number) => value.toLocaleString('zh-TW');

/** Checks whether the content fits in a QR code, and whether that code would be hard to scan. */
export function checkContent(
  content: string,
  style = DEFAULT_STYLE,
): { isDense: boolean } | { error: string } {
  try {
    if (content.length > MAX_CHARS) throw new Error('content too long');
    return { isDense: QRCode.create(content, qrOptions(content, style)).version >= DENSE_VERSION };
  } catch {
    const bytes = byteLength(content);
    if (style.logo && bytes > MAX_BYTES_WITH_LOGO && bytes <= MAX_BYTES) {
      return {
        error: `放 Logo 時內容要短一點（目前 ${formatNumber(bytes)} 位元組，上限 ${formatNumber(MAX_BYTES_WITH_LOGO)} 位元組）。請縮短內容或移除 Logo。`,
      };
    }
    return {
      error:
        bytes > MAX_BYTES
          ? `內容太長，無法產生 QR Code（目前 ${formatNumber(bytes)} 位元組，上限 ${formatNumber(MAX_BYTES)} 位元組）。英數字每字佔 1 位元組，中文字每字佔 3 位元組，最多約 ${formatNumber(Math.floor(MAX_BYTES / 3))} 個中文字。`
          : '這段內容無法轉成 QR Code。',
    };
  }
}

// In-app browsers (LINE, Facebook, ...) often ignore download links.
const IN_APP_BROWSERS: [RegExp, string][] = [
  [/\bLine\//, 'LINE'],
  [/FBAN|FBAV|FB_IAB/, 'Facebook'],
  [/Instagram/, 'Instagram'],
  [/MicroMessenger/, '微信'],
];

export function detectInAppBrowser(userAgent: string): string | null {
  return IN_APP_BROWSERS.find(([pattern]) => pattern.test(userAgent))?.[1] ?? null;
}
