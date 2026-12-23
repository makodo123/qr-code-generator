// Parameters that only tell the website where a visitor came from. Without them the link opens
// the same page.
const TRACKING = new Set([
  // Facebook, Instagram
  'fbclid', 'mibextid', 'igsh', 'igshid',
  // Google
  'gclid', 'gclsrc', 'gbraid', 'wbraid', 'dclid', 'gad_source', 'gad_campaignid', 'srsltid', '_ga', '_gl',
  // Other ad networks and newsletters
  'msclkid', 'ttclid', 'twclid', 'yclid', 'li_fat_id', 'mc_cid', 'mc_eid', 'mkt_tok',
]);

// Names too short or general to be removed from every website.
const TRACKING_BY_SITE: [RegExp, string[]][] = [
  [/(^|\.)(youtube\.com|youtu\.be|spotify\.com)$/, ['si']],
  [/(^|\.)(twitter\.com|x\.com)$/, ['s', 't']],
  [/(^|\.)threads\.(net|com)$/, ['xmt']],
];

/**
 * Finds tracking parameters in a web address. Returns null if the content is not a single web
 * address or has none. The rest of the address stays exactly as it was typed.
 */
export function findTracking(content: string): { cleaned: string; names: string[] } | null {
  // No two neighbouring parts may match the same characters: on very long input, trying out every
  // way to divide them would freeze the page.
  const match = /^(https?:\/\/([^\s/?#]+)(?:\/[^\s?#]*)?)\?([^\s#]*)(#\S*)?$/i.exec(content);
  if (!match) return null;
  const [, address, authority, query, fragment = ''] = match;
  const host = authority.replace(/^.*@/, '').replace(/:\d*$/, '').toLowerCase();
  const siteNames = TRACKING_BY_SITE.find(([site]) => site.test(host))?.[1] ?? [];

  const names = new Set<string>();
  const kept = query.split('&').filter((parameter) => {
    const name = parameter.split('=', 1)[0].toLowerCase();
    const isTracking = name.startsWith('utm_') || TRACKING.has(name) || siteNames.includes(name);
    if (isTracking) names.add(name);
    return !isTracking;
  });
  if (!names.size) return null;
  return { cleaned: address + (kept.length ? `?${kept.join('&')}` : '') + fragment, names: [...names] };
}
