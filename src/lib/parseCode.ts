import { hasHiddenCharacters } from './qr.ts';
import { checkWifi, type WifiNetwork } from './wifi.ts';

export const EMPTY_NETWORK: WifiNetwork = { name: '', password: '', open: false, hidden: false };
/** What a code holds, ready to be put into the fields. */
export type ParsedCode =
  | { mode: 'wifi'; network: WifiNetwork }
  | { mode: 'text'; text: string };

/** Splits at a separator, except where a backslash precedes it. */
function split(value: string, separator: string): string[] {
  const parts = [''];
  for (let i = 0; i < value.length; i++) {
    if (value[i] === '\\') parts[parts.length - 1] += value[i] + (value[++i] ?? '');
    else if (value[i] === separator) parts.push('');
    else parts[parts.length - 1] += value[i];
  }
  return parts;
}

function parseWifi(content: string): WifiNetwork | null {
  if (!/^WIFI:/i.test(content)) return null;
  const values: Record<string, string> = {};
  for (const part of split(content.slice(5), ';')) {
    if (!part.trim()) continue;
    const [, key, value] = /^\s*([^:]+):(.*)$/s.exec(part) ?? [];
    // Company networks have more settings, which would get lost.
    if (!key || !/^[STPH]$/i.test(key) || key.toUpperCase() in values) return null;
    values[key.toUpperCase()] = value.replace(/^"(.*)"$/s, '$1').replace(/\\(.)/gs, '$1');
  }
  const { S: name = '', T: type = '', P: password = '', H: hidden = '' } = values;
  const open = /^nopass$/i.test(type) || (!type && !password);
  if (!open && !/^(WPA.*|SAE|)$/i.test(type)) return null;
  // The fields have a single line and would not show these.
  if (/\p{Cc}/u.test(name + password)) return null;
  const network = { name, password: open ? '' : password, open, hidden: /^true$/i.test(hidden) };
  // Making a new code removes blanks at the ends. If that changes anything, keep the original.
  const result = checkWifi(network);
  const isSame = name === name.trim() && password === password.trim();
  return 'content' in result && isSame ? network : null;
}

/**
 * Finds out what kind of code this is. Anything that does not fit completely into the fields for
 * Wi-Fi stays as it is, as text. That gives the same code again.
 */
export function parseCode(content: string): ParsedCode {
  if (hasHiddenCharacters(content)) return { mode: 'text', text: content };
  const network = parseWifi(content);
  return network ? { mode: 'wifi', network } : { mode: 'text', text: content };
}
