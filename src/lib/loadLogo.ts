import { decodeImage, loadImage } from './loadImage.ts';
import type { Logo } from './style.ts';

export const LOGO_TYPES = 'image/png,image/jpeg,image/webp,image/svg+xml';

const MAX_FILE_SIZE = 10 * 1024 * 1024;
// Enough for a logo on a poster, without making the SVG file huge.
const MAX_SIDE = 1024;

function drawLogo(image: HTMLImageElement, isVector: boolean): Logo {
  const longest = Math.max(image.naturalWidth, image.naturalHeight);
  // Vector images stay sharp when enlarged, other images do not get any better.
  const scale = isVector ? MAX_SIDE / longest : Math.min(1, MAX_SIDE / longest);
  const source = document.createElement('canvas');
  source.width = Math.max(1, Math.round(image.naturalWidth * scale));
  source.height = Math.max(1, Math.round(image.naturalHeight * scale));
  source.getContext('2d')!.drawImage(image, 0, 0, source.width, source.height);
  return { source, dataUrl: source.toDataURL('image/png'), width: source.width, height: source.height };
}

/** Brings back a logo from its dataUrl. */
export const restoreLogo = async (dataUrl: string) => drawLogo(await decodeImage(dataUrl), false);

/**
 * Reads an image file and redraws it as a PNG. That makes every format work the same, shrinks
 * large photos, and leaves out hidden data such as where a photo was taken.
 * Throws an Error with a message for the user.
 */
export async function loadLogo(file: File): Promise<Logo> {
  if (file.size > MAX_FILE_SIZE) throw new Error('圖片檔太大，請選 10 MB 以下的圖片。');
  try {
    return drawLogo(await loadImage(file), file.type === 'image/svg+xml');
  } catch {
    throw new Error('無法讀取這張圖片，請改用 PNG、JPG、WebP 或 SVG 檔。');
  }
}
