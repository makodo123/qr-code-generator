import QRCode from 'qrcode';
import { qrOptions } from './qr.ts';
import { fitLogo, logoArea, type CodeStyle } from './style.ts';
import { createSvg, svgColor } from './svg.ts';

// Large enough for dense codes to stay scannable and for printing.
const DOWNLOAD_SIZE = 1024;
// The text in SVG files is a picture, so make it large enough for a poster.
const SVG_CAPTION_SIZE = 4096;

// The same fonts as the page.
const CAPTION_FONT =
  '"Inter Variable", "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", ui-sans-serif, system-ui, sans-serif';

// Browsers with fingerprinting protection (e.g. Tor Browser) return random or blank pixels when
// a page reads a canvas, which would silently produce an unscannable image. Draw a black and a
// white half and check that they come back; slight noise is harmless.
let canvasVerified = false;

export function canReadCanvas(): boolean {
  if (canvasVerified) return true;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 16;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 16, 16);
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, 16, 8);
    const { data } = ctx.getImageData(0, 0, 16, 16);
    // The first half of the data is the black part. Every 4th value is alpha.
    canvasVerified = data.every((v, i) => i % 4 === 3 || v > 127 === i >= data.length / 2);
    return canvasVerified;
  } catch {
    return false;
  }
}

/** Draws one line of text as wide as the code, with some space below. Long text gets smaller. */
export async function renderCaption(text: string, color: string, width: number): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const font = (size: number) => `600 ${size}px ${CAPTION_FONT}`;
  const maxSize = width * 0.08;
  // Offline, the text appears in the next best font instead.
  await document.fonts.load(font(maxSize), text).catch(() => {});
  ctx.font = font(maxSize);
  const size = Math.min(maxSize, (maxSize * width * 0.9) / ctx.measureText(text).width);

  canvas.width = width;
  canvas.height = Math.ceil(size * 1.3 + width * 0.04);
  // Resizing a canvas resets all settings.
  ctx.font = font(size);
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, width / 2, size * 0.65);
  return canvas;
}

export async function renderCode(content: string, style: CodeStyle, width: number): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas');
  const options = qrOptions(content, style);
  // The tiny extra keeps rounding errors in the package from making some sizes one pixel smaller.
  await QRCode.toCanvas(canvas, content, { ...options, width: width + 1e-6 });
  const modules = QRCode.create(content, options).modules.size;
  if (style.logo) {
    const scale = canvas.width / (modules + 2 * options.margin);
    const area = logoArea(modules, style.logo);
    const image = fitLogo(area, style.logo);
    const ctx = canvas.getContext('2d')!;
    const start = (length: number) => (canvas.width - length * scale) / 2;
    // Modules begin at the next whole pixel. Do the same, or thin lines remain at the edges.
    const [left, right] = [start(area.width), start(-area.width)].map(Math.ceil);
    const [top, bottom] = [start(area.height), start(-area.height)].map(Math.ceil);
    ctx.fillStyle = style.light;
    ctx.fillRect(left, top, right - left, bottom - top);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      style.logo.source,
      start(image.width),
      start(image.height),
      image.width * scale,
      image.height * scale,
    );
  }

  const caption = style.caption.trim();
  if (!caption) return canvas;
  const captionImage = await renderCaption(caption, style.dark, canvas.width);
  // Two more blank modules, so that the text stays out of the blank zone the QR standard asks for.
  const captionTop = Math.ceil(canvas.height + (2 * canvas.width) / (modules + 2 * options.margin));
  const result = document.createElement('canvas');
  result.width = canvas.width;
  result.height = captionTop + captionImage.height;
  const ctx = result.getContext('2d')!;
  ctx.fillStyle = style.light;
  ctx.fillRect(0, 0, result.width, result.height);
  ctx.drawImage(canvas, 0, 0);
  ctx.drawImage(captionImage, 0, captionTop);
  return result;
}

export async function renderPng(content: string, style: CodeStyle): Promise<Blob> {
  const canvas = await renderCode(content, style, DOWNLOAD_SIZE);
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('toBlob failed'))), 'image/png'),
  );
}

export async function renderSvg(content: string, style: CodeStyle): Promise<Blob> {
  const text = style.caption.trim();
  const canvas = text && (await renderCaption(text, svgColor(style.dark), SVG_CAPTION_SIZE));
  const caption = canvas
    ? { dataUrl: canvas.toDataURL('image/png'), width: canvas.width, height: canvas.height }
    : null;
  return new Blob([createSvg(content, style, caption)], { type: 'image/svg+xml' });
}
