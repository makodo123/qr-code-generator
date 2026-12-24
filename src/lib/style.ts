export interface Logo {
  /** The image, ready to be drawn. */
  source: HTMLCanvasElement;
  /** The same image as a PNG, to put into an SVG file. */
  dataUrl: string;
  width: number;
  height: number;
}

export interface CodeStyle {
  /** Colours as #rrggbb. */
  dark: string;
  light: string;
  logo: Logo | null;
  /** Text below the code, may be empty. */
  caption: string;
}

/** Characters. More would get too small to read. */
export const MAX_CAPTION = 30;

export const DEFAULT_STYLE: CodeStyle = { dark: '#1a1a1a', light: '#ffffff', logo: null, caption: '' };

// Below this contrast ratio, scanners start to fail in poor light.
const MIN_CONTRAST = 3;

/** Relative luminance as defined by WCAG, from 0 (black) to 1 (white). */
function luminance(color: string): number {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const value = parseInt(color.slice(start, start + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Explains why a code in these colours may not scan, or returns null if they are fine. */
export function colorWarning({ dark, light }: Pick<CodeStyle, 'dark' | 'light'>): string | null {
  const [darkLuminance, lightLuminance] = [luminance(dark), luminance(light)];
  if (darkLuminance > lightLuminance) {
    return '圖案顏色比背景淺，有些手機會掃不到。建議把兩個顏色對調。';
  }
  if ((lightLuminance + 0.05) / (darkLuminance + 0.05) < MIN_CONTRAST) {
    return '兩個顏色太接近，很可能掃不到。請把圖案顏色調深，或把背景調淺。';
  }
  return null;
}

// The logo hides modules, which error correction level H has to repair. Level H can restore up
// to 30% in theory; hiding at most 7% leaves plenty for glare, dirt and bad printing.
const MAX_HIDDEN = 0.07;
const MAX_LOGO_SIDE = 0.4;

type Size = Pick<Logo, 'width' | 'height'>;

/** Largest size that fits into the area behind the logo, leaving half a module free all around. */
export function fitLogo(area: Size, logo: Size): Size {
  const scale = Math.min((area.width - 1) / logo.width, (area.height - 1) / logo.height);
  return { width: logo.width * scale, height: logo.height * scale };
}

/**
 * Size in modules of the blank area behind the logo: the one that shows the logo largest. Odd
 * numbers, because the number of modules is odd and the area has to be centred.
 */
export function logoArea(modules: number, logo: Size): Size {
  let best = { width: 3, height: 3 };
  for (let height = 3; height <= modules * MAX_LOGO_SIDE; height += 2) {
    for (let width = 3; width <= modules * MAX_LOGO_SIDE; width += 2) {
      if (width * height > modules ** 2 * MAX_HIDDEN) break;
      const area = { width, height };
      if (fitLogo(area, logo).width > fitLogo(best, logo).width) best = area;
    }
  }
  return best;
}
