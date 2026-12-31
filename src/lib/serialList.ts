import { MAX_BATCH } from './batch.ts';
import { trimInvisible } from './qr.ts';

/** Where the number goes. */
export const PLACEHOLDER = '{編號}';

export interface Serial {
  content: string;
  caption: string;
  from: string;
  to: string;
}

/** Makes the lines of a batch that only differ in their number. */
export function serialList({ content, caption, from, to }: Serial): { lines: string } | { error: string } {
  // Full-width brackets and digits come from Chinese keyboards.
  const clean = (value: string) => trimInvisible(value).replace(/\s+/g, ' ').replace(/[｛{]\s*編號\s*[｝}]/g, PLACEHOLDER);
  const [first, last] = [from, to].map((value) => trimInvisible(value.normalize('NFKC')));
  let template = clean(content);
  if (!template) return { error: '請輸入網址或文字。' };
  if (!/^\d{1,9}$/.test(first) || !/^\d{1,9}$/.test(last)) return { error: '編號請填數字，例如 1 到 50。' };
  const count = Number(last) - Number(first) + 1;
  if (count < 1) return { error: '結束的編號要比開始的大。' };
  if (count > MAX_BATCH) return { error: `一次最多 ${MAX_BATCH} 個（目前 ${count} 個），請分批產生。` };
  if (!template.includes(PLACEHOLDER)) template += PLACEHOLDER;

  const text = clean(caption);
  const lines = Array.from({ length: count }, (_, i) => {
    // "001" keeps three digits.
    const number = String(Number(first) + i).padStart(first.length, '0');
    return [text, template]
      .filter(Boolean)
      .map((part) => part.replaceAll(PLACEHOLDER, number))
      .join('\t');
  });
  return { lines: lines.join('\n') };
}
