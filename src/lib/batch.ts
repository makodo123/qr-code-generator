import { suggestAddress } from './address.ts';
import { batchFileName } from './fileName.ts';
import { checkContent, hasHiddenCharacters, trimInvisible } from './qr.ts';
import { DEFAULT_STYLE, MAX_CAPTION, type CodeStyle } from './style.ts';

export const MAX_BATCH = 200;

export interface BatchItem {
  /** Text below the code, may be empty. */
  caption: string;
  content: string;
  /** Without file extension. */
  fileName: string;
  /** Shown in the list instead of the content, if that is hard to read. */
  summary?: string;
}

export type BatchResult =
  | { content: string; items: BatchItem[]; skippedHeader: boolean; hasDense: boolean; warnings: string[] }
  | { hint: string }
  | { error: string };

const isWebsite = (value: string) => /^https?:\/\/\S/i.test(value);
// Longer than any code can hold, so there is no point in looking for a caption.
const MAX_LINE = 6000;

/** Splits one line into caption and content. */
function parseLine(line: string): { caption: string; content: string } {
  // Copied from a spreadsheet: the columns are separated by tabs, in any order.
  const cells = line.split('\t').map(trimInvisible).filter(Boolean);
  if (cells.length > 1) {
    const website = cells.findIndex(isWebsite);
    const contentIndex = website < 0 ? 1 : website;
    return { content: cells[contentIndex], caption: cells[contentIndex === 0 ? 1 : 0] };
  }

  // Typed by hand: "Table 1 https://...". Only a caption in front of the address is recognised,
  // since commas can be part of an address.
  const content = cells[0] ?? '';
  const typed = content.length < MAX_LINE && /^(\S.*?)[\s,，、:：]+(https?:\/\/\S+)$/i.exec(content);
  return typed && !isWebsite(typed[1]) ? { caption: typed[1], content: typed[2] } : { caption: '', content };
}

// Checking takes a few milliseconds per code, too long to repeat for every line on every key.
const checked = new Map<string, ReturnType<typeof checkContent>>();

export function checkOnce(content: string, style: CodeStyle) {
  const key = `${style.logo ? 'logo' : ''}\n${content}`;
  let result = checked.get(key);
  if (!result) {
    result = checkContent(content, style);
    if (checked.size > 5 * MAX_BATCH) checked.clear();
    checked.set(key, result);
  }
  return result;
}

/** Typical mistakes when copying lists. They may be intended, so they do not stop anything. */
function findWarnings(rows: { number: number; content: string }[]): string[] {
  const summarize = (found: string[]) =>
    found.length > 1 ? [`${found[0]}（另有 ${found.length - 1} 行也是）`] : found;

  const brokenWarnings: string[] = [];
  const plain = [];
  for (const row of rows) {
    const suggestion = suggestAddress(row.content);
    if (suggestion) {
      brokenWarnings.push(`第 ${row.number} 行的網址開頭不對，掃描後可能打不開，應該是「${suggestion.address}」。`);
    } else if (!isWebsite(row.content)) plain.push(row);
  }
  const plainWarnings =
    plain.length < rows.length ? plain.map(({ number }) => `第 ${number} 行沒有網址，掃描後只會看到文字。`) : [];

  const hidden = rows
    .filter(({ content }) => hasHiddenCharacters(content))
    .map(({ number }) => `第 ${number} 行含有看不見的特殊字元，網址可能會打不開。`);

  const firstLine = new Map<string, number>();
  const duplicates: string[] = [];
  for (const { number, content } of rows) {
    const earlier = firstLine.get(content);
    if (earlier) duplicates.push(`第 ${number} 行和第 ${earlier} 行的內容相同。`);
    else firstLine.set(content, number);
  }
  return [...summarize(brokenWarnings), ...summarize(plainWarnings), ...summarize(hidden), ...summarize(duplicates)];
}

/**
 * Reads a list with one code per line. Any problem stops the whole list, because a code that is
 * silently left out would only be noticed when it is missing on the wall.
 */
export function checkBatch(text: string, style = DEFAULT_STYLE): BatchResult {
  const lines = text
    .split('\n')
    .map((line, i) => ({ number: i + 1, line }))
    .filter(({ line }) => trimInvisible(line));
  if (!lines.length) return { hint: '每行一個，可以直接從 Excel 貼上' };
  // One more for the headings of the columns.
  if (lines.length > MAX_BATCH + 1) return { error: `一次最多 ${MAX_BATCH} 個（目前 ${lines.length} 行），請分批產生。` };

  let rows = lines.map(({ number, line }) => ({ number, ...parseLine(line) }));
  const [first, ...others] = rows;
  const skippedHeader =
    others.length > 0 &&
    lines[0].line.includes('\t') &&
    !isWebsite(first.content) &&
    others.every(({ content }) => isWebsite(content));
  if (skippedHeader) rows = others;
  if (rows.length > MAX_BATCH) return { error: `一次最多 ${MAX_BATCH} 個（目前 ${rows.length} 個），請分批產生。` };

  const problems: string[] = [];
  let hasDense = false;
  for (const { number, caption, content } of rows) {
    const result = checkOnce(content, style);
    if (Array.from(caption).length > MAX_CAPTION) {
      problems.push(`第 ${number} 行：文字太長，最多 ${MAX_CAPTION} 個字。`);
    } else if ('error' in result) problems.push(`第 ${number} 行：${result.error}`);
    else hasDense ||= result.isDense;
  }
  if (problems.length) {
    return { error: problems[0] + (problems.length > 1 ? `（另有 ${problems.length - 1} 行也有問題）` : '') };
  }

  const digits = String(rows.length).length;
  const items = rows.map(({ caption, content }, i) => ({
    caption,
    content,
    fileName: batchFileName(String(i + 1).padStart(digits, '0'), caption, content),
  }));
  return { content: items[0].content, items, skippedHeader, hasDense, warnings: findWarnings(rows) };
}
