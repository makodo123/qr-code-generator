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

  // Chinese keyboards produce "：", "／" and "。". Only these, because other symbols can stand for
  // several characters ("℀" is "a/c"), which would lead to a different website.
  const text = content
    .replace(/[！-～]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0xfee0))
    .replace(/[。｡]/g, '.');
  const broken = /^(https?)(?:[:;.]?\/{1,3}|[:;]{1,2})([^/:;].*)$/i.exec(text);
  const [start, rest] = broken ? [`${broken[1].toLowerCase()}://`, broken[2]] : ['https://', text];
  const host = /^((?:[a-z0-9-]+\.)+[a-z]{2,})(?::\d+)?(?:[/?#]|$)/i.exec(rest)?.[1];
  if (!host) return null;
  if (!broken && !/^www\./i.test(host) && !ENDINGS.test(host)) return null;
  return { address: start + rest, problem: broken ? 'wrong' : 'missing' };
}

const SHOWN_LENGTH = 60;

/** Shortens an address for showing it, but never hides which website it belongs to. */
export function shortenAddress(address: string): string {
  const website = /^https?:\/\/[^/?#]*/i.exec(address)?.[0].length ?? 0;
  const length = Math.max(SHOWN_LENGTH, website);
  return address.length > length ? `${address.slice(0, length)}…` : address;
}

/**
 * The website an address really opens, if it starts with something else: everything before "@" is
 * a user name, which is a common trick ("https://bank.com@evil.com").
 */
export function disguisedWebsite(content: string): string | null {
  if (content.length > MAX_LENGTH || !/^https?:[^?#]*@/i.test(content)) return null;
  try {
    const { username, password, hostname } = new URL(content);
    return username || password ? hostname : null;
  } catch {
    return null;
  }
}
