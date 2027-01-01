// Common endings of addresses. Others are only recognised with "www.", because they could be the
// names of files ("readme.md").
const ENDINGS =
  /\.(com|net|org|edu|gov|info|biz|io|app|dev|me|cc|co|tv|ai|shop|store|online|site|xyz|link|page|tw|hk|cn|jp|kr|sg|my|th|vn|us|uk|eu|de|fr|au|ca)$/i;
const MAX_LENGTH = 2000;

export interface Suggestion {
  address: string;
  /** Phones may still open an address that only lacks the beginning. */
  problem: 'missing' | 'wrong';
}

/**
 * Returns the address that was probably meant if it has a mistake at the beginning, which keeps
 * phones from opening it, or null.
 */
export function suggestAddress(content: string): Suggestion | null {
  if (content.length > MAX_LENGTH || /\s/.test(content)) return null;
  // Copied into a field that already had the beginning
  const twice = /^https?:\/\/(https?:\/\/.+)$/i.exec(content);
  if (twice) return { address: twice[1], problem: 'wrong' };
  if (/^https?:\/\/[^/]/i.test(content)) return null;

  // Chinese keyboards produce "：", "／" and "。".
  const text = content.normalize('NFKC').replace(/。/g, '.');
  const broken = /^(https?)(?:[:;.]?\/{1,3}|[:;]{1,2})([^/:;].*)$/i.exec(text);
  const [start, rest] = broken ? [`${broken[1].toLowerCase()}://`, broken[2]] : ['https://', text];
  const host = /^((?:[a-z0-9-]+\.)+[a-z]{2,})(?::\d+)?(?:[/?#]|$)/i.exec(rest)?.[1];
  if (!host) return null;
  if (!broken && !/^www\./i.test(host) && !ENDINGS.test(host)) return null;
  return { address: start + rest, problem: broken ? 'wrong' : 'missing' };
}
