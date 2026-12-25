import { loadImage } from './loadImage.ts';
import { canReadCanvas } from './render.ts';

const MAX_FILE_SIZE = 50 * 1024 * 1024;

// Phone photos have 12 million pixels and more. That is slower, and does not find more codes.
const MAX_SIDE = 2000;
// Reading usually takes some milliseconds. More is only used for images that are hard to read.
const EFFORT = { effort: 20, timeLimit: 500 };

// Encodings a code can declare (ECI numbers). All others are treated like undeclared text.
const ENCODINGS: Record<number, string> = {
  1: 'iso-8859-1',
  3: 'iso-8859-1',
  20: 'shift_jis',
  28: 'big5',
  29: 'gbk',
  30: 'euc-kr',
};

/** Nearly all codes hold UTF-8, but some old Chinese ones hold Big5 without saying so. */
export function decodeText(bytes: Uint8Array, eci = 26): string {
  for (const encoding of [ENCODINGS[eci] ?? 'utf-8', 'big5']) {
    try {
      return new TextDecoder(encoding, { fatal: true, ignoreBOM: true }).decode(bytes);
    } catch {
      // Try the next one.
    }
  }
  return new TextDecoder().decode(bytes);
}

/** All different contents of the codes in a canvas. Rejects if the reader cannot be loaded. */
async function readCanvas(canvas: HTMLCanvasElement): Promise<string[]> {
  // Loaded when it is first needed, because most visits do not start with reading.
  const { decodeQRBatch } = await import('qr/decode.js');
  const { width, height } = canvas;
  const { data } = canvas.getContext('2d')!.getImageData(0, 0, width, height);
  // The brightness as cameras record it. The reader has a simpler formula, which mixes up some colours.
  for (let i = 0; i < data.length; i += 4) {
    data[i] = data[i + 1] = data[i + 2] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  }
  const [results] = await decodeQRBatch([{ data, width, height }], {
    ...EFFORT,
    maxSize: { width, height },
    textDecoder: decodeText,
  });
  return [...new Set(results.filter((result) => typeof result === 'string'))];
}

/** Draws the image on a plain background, at most `maxSide` pixels large and turned by `angle`. */
function drawImage(
  image: HTMLImageElement | HTMLCanvasElement,
  maxSide: number,
  angle: number,
  background: string,
): HTMLCanvasElement {
  const [fullWidth, fullHeight] =
    image instanceof HTMLImageElement ? [image.naturalWidth, image.naturalHeight] : [image.width, image.height];
  const scale = Math.min(1, maxSide / Math.max(fullWidth, fullHeight));
  const width = fullWidth * scale;
  const height = fullHeight * scale;
  const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
  const canvas = document.createElement('canvas');
  // Some space around, because in screenshots the code often touches the edge.
  canvas.width = Math.ceil(width * cos + height * sin) + 40;
  canvas.height = Math.ceil(height * cos + width * sin) + 40;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(angle);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, -width / 2, -height / 2, width, height);
  return canvas;
}

// One after the other until something is found.
const ATTEMPTS: [maxSide: number, angle: number, background: string][] = [
  [MAX_SIDE, 0, '#ffffff'],
  // Slightly blurred photos get clearer when they are smaller.
  [MAX_SIDE / 2, 0, '#ffffff'],
  // Dense codes at an angle
  [MAX_SIDE, Math.PI / 6, '#ffffff'],
  // White codes on a transparent background
  [MAX_SIDE, 0, '#000000'],
];

/** Reads the codes in an image file. Throws an Error with a message for the user. */
export async function readImageFile(file: File): Promise<string[]> {
  if (file.size > MAX_FILE_SIZE) throw new Error('圖片檔太大，請選 50 MB 以下的圖片。');
  if (!canReadCanvas()) {
    throw new Error('瀏覽器的隱私保護功能會打亂圖片，無法讀取。請允許本網站使用 canvas 圖片資料，或改用其他瀏覽器。');
  }
  let image: HTMLImageElement;
  try {
    image = await loadImage(file);
  } catch {
    throw new Error('無法開啟這個檔案，請改用 PNG 或 JPG 圖片。');
  }
  for (const attempt of ATTEMPTS) {
    let contents: string[];
    try {
      contents = await readCanvas(drawImage(image, ...attempt));
    } catch {
      throw new Error('讀取功能載入失敗，請重新整理頁面後再試一次。');
    }
    contents = contents.filter(Boolean);
    if (contents.length) return contents;
  }
  throw new Error('在圖片裡找不到 QR Code。請裁切到只剩 QR Code，或換一張更清楚、從正面拍的照片。');
}

export type ScanResult =
  | 'readable'
  | 'unreadable'
  /** The logo is a code as well, so phones may read that one instead. */
  | 'codeInLogo'
  /** It could not be checked. */
  | null;

const logoContents = new WeakMap<HTMLCanvasElement, Promise<string[]>>();

/** Reads a finished image to find out whether that gives the content it was made from. */
export async function scanCode(
  canvas: HTMLCanvasElement,
  content: string,
  logo: HTMLCanvasElement | undefined,
): Promise<ScanResult> {
  try {
    if (logo) {
      const contents = logoContents.get(logo) ?? readCanvas(drawImage(logo, MAX_SIDE, 0, '#ffffff'));
      logoContents.set(logo, contents);
      if ((await contents).length) return 'codeInLogo';
    }
    // Characters that are broken (half an emoji) are replaced when a code is made.
    const expected = decodeText(new TextEncoder().encode(content));
    const contents = await readCanvas(canvas);
    return contents.length === 1 && contents[0] === expected ? 'readable' : 'unreadable';
  } catch {
    if (logo) logoContents.delete(logo);
    return null;
  }
}
