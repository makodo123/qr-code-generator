import QRCode from 'qrcode';
import { qrOptions } from './qr.ts';
import { DEFAULT_STYLE, fitLogo, logoArea } from './style.ts';

// The QR standard asks for 4 blank modules, which matters when printing on a coloured background.
const MARGIN = 4;

/**
 * Traces the outlines of the dark areas. The qrcode package draws every row as a stroke instead,
 * which design programs can distort when scaling, and which can leave hairlines between rows.
 */
function outlinePath(size: number, isDark: (x: number, y: number) => boolean): string {
  // Edges between dark and light, clockwise around the dark side: start point → end points.
  const edges = new Map<number, number[]>();
  const width = size + 1;
  const addEdge = (x1: number, y1: number, x2: number, y2: number) => {
    const start = y1 * width + x1;
    edges.set(start, [...(edges.get(start) ?? []), y2 * width + x2]);
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!isDark(x, y)) continue;
      if (!isDark(x, y - 1)) addEdge(x, y, x + 1, y);
      if (!isDark(x + 1, y)) addEdge(x + 1, y, x + 1, y + 1);
      if (!isDark(x, y + 1)) addEdge(x + 1, y + 1, x, y + 1);
      if (!isDark(x - 1, y)) addEdge(x, y + 1, x, y);
    }
  }

  let path = '';
  for (const start of edges.keys()) {
    // Follow the edges until they run out, which is always back at the start.
    let point = start;
    let previousStep = 0;
    let next = edges.get(point)?.pop();
    if (next === undefined) continue;
    path += `M${(start % width) + MARGIN} ${Math.floor(start / width) + MARGIN}`;
    while (next !== undefined) {
      const step = next - point;
      // Only write down corners, not every module along a straight line.
      if (previousStep && step !== previousStep) path += lineTo(point, previousStep);
      previousStep = step;
      point = next;
      next = edges.get(point)?.pop();
    }
    path += 'z';
  }
  return path;

  function lineTo(point: number, step: number): string {
    return Math.abs(step) === 1
      ? `H${(point % width) + MARGIN}`
      : `V${Math.floor(point / width) + MARGIN}`;
  }
}

/** The code as a vector image, for printing at any size. */
export function createSvg(content: string, style = DEFAULT_STYLE): string {
  const { modules } = QRCode.create(content, qrOptions(content, style));
  const { size } = modules;
  // Leave out the modules behind the logo. Covering them would leave hairlines at the edges.
  const area = style.logo ? logoArea(size, style.logo) : { width: 0, height: 0 };
  const centre = (size - 1) / 2;
  const isHidden = (x: number, y: number) =>
    Math.abs(x - centre) < area.width / 2 && Math.abs(y - centre) < area.height / 2;
  const isDark = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < size && y < size && !!modules.get(y, x) && !isHidden(x, y);
  const full = size + 2 * MARGIN;
  // Pure black unless a colour was chosen, because it prints best.
  const dark = style.dark === DEFAULT_STYLE.dark ? '#000000' : style.dark;

  let logo = '';
  if (style.logo) {
    const { width, height } = fitLogo(area, style.logo);
    // "xlink:href" instead of "href", which older design programs do not know.
    logo =
      `<image x="${(full - width) / 2}" y="${(full - height) / 2}" width="${width}" height="${height}"` +
      ` xlink:href="${style.logo.dataUrl}"/>`;
  }

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1024" height="1024" viewBox="0 0 ${full} ${full}">` +
    `<path fill="${style.light}" d="M0 0H${full}V${full}H0z"/>` +
    `<path fill="${dark}" fill-rule="evenodd" d="${outlinePath(size, isDark)}"/>${logo}</svg>\n`
  );
}
