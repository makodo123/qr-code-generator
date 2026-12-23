import type { Logo } from './style.ts';

export const LOGO_TYPES = 'image/png,image/jpeg,image/webp,image/svg+xml';

const MAX_FILE_SIZE = 10 * 1024 * 1024;
// Enough for a logo on a poster, without making the SVG file huge.
const MAX_SIDE = 1024;

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

async function drawLogo(url: string, isVector: boolean): Promise<Logo> {
  const image = new Image();
  image.src = url;
  await image.decode();
  const longest = Math.max(image.naturalWidth, image.naturalHeight);
  if (!longest) throw new Error('image without size');
  // Vector images stay sharp when enlarged, other images do not get any better.
  const scale = isVector ? MAX_SIDE / longest : Math.min(1, MAX_SIDE / longest);
  const source = document.createElement('canvas');
  source.width = Math.max(1, Math.round(image.naturalWidth * scale));
  source.height = Math.max(1, Math.round(image.naturalHeight * scale));
  source.getContext('2d')!.drawImage(image, 0, 0, source.width, source.height);
  return { source, dataUrl: source.toDataURL('image/png'), width: source.width, height: source.height };
}

/** Brings back a logo from its dataUrl. */
export const restoreLogo = (dataUrl: string) => drawLogo(dataUrl, false);

/**
 * Reads an image file and redraws it as a PNG. That makes every format work the same, shrinks
 * large photos, and leaves out hidden data such as where a photo was taken.
 * Throws an Error with a message for the user.
 */
export async function loadLogo(file: File): Promise<Logo> {
  if (file.size > MAX_FILE_SIZE) throw new Error('圖片檔太大，請選 10 MB 以下的圖片。');
  try {
    return await drawLogo(await readAsDataUrl(file), file.type === 'image/svg+xml');
  } catch {
    throw new Error('無法讀取這張圖片，請改用 PNG、JPG、WebP 或 SVG 檔。');
  }
}
