import { checkContact, type Contact } from './contact.ts';
import { hasHiddenCharacters } from './qr.ts';
import { checkWifi, type WifiNetwork } from './wifi.ts';

export const EMPTY_NETWORK: WifiNetwork = { name: '', password: '', open: false, hidden: false };
export const EMPTY_CONTACT: Contact = {
  name: '',
  mobile: '',
  email: '',
  company: '',
  title: '',
  workPhone: '',
  website: '',
  address: '',
};

/** What a code holds, ready to be put into the fields. */
export type ParsedCode =
  | { mode: 'wifi'; network: WifiNetwork }
  | { mode: 'contact'; contact: Contact }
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

function parseContact(content: string): Contact | null {
  if (!/^BEGIN:VCARD\r?\n/i.test(content)) return null;
  const contact = { ...EMPTY_CONTACT };
  let structuredName = '';
  // Long lines continue on the next line, which then starts with a blank.
  for (const line of content.replace(/\r?\n[ \t]/g, '').split(/\r?\n/)) {
    const [, name, settings, raw] = /^(?:[\w-]+\.)?([\w-]+)((?:;[^:]*)?):(.*)$/.exec(line) ?? [];
    if (!name) {
      if (line.trim()) return null;
      continue;
    }
    // Only these consist of several parts. In an address of a website, a semicolon is normal.
    const parts = (/^(N|ORG|ADR)$/i.test(name) ? split(raw, ';') : [raw]).map((part) =>
      part.replace(/\\n/gi, ' ').replace(/\\(.)/g, '$1').trim(),
    );
    const value = parts.filter(Boolean).join(' ');
    if (!value || /^(BEGIN|VERSION|END|REV|PRODID)$/i.test(name)) continue;
    // Old phones write letters as "=E7=8E=8B".
    if (/QUOTED-PRINTABLE|CHARSET|BASE64/i.test(settings)) return null;

    let key: keyof Contact;
    switch (name.toUpperCase()) {
      case 'N': {
        const [family = '', given = '', middle = ''] = parts;
        const isLatin = /^[\p{Script=Latin}\s.'-]+$/u.test(family + given);
        structuredName = isLatin ? [given, middle, family].filter(Boolean).join(' ') : family + given + middle;
        continue;
      }
      case 'FN':
        key = 'name';
        break;
      case 'TEL':
        if (/FAX|PAGER/i.test(settings)) return null;
        key = /WORK/i.test(settings) && !/CELL/i.test(settings) ? 'workPhone' : 'mobile';
        break;
      case 'EMAIL':
        key = 'email';
        break;
      case 'ORG':
        key = 'company';
        break;
      case 'TITLE':
        key = 'title';
        break;
      case 'URL':
        key = 'website';
        break;
      case 'ADR':
        key = 'address';
        break;
      default:
        // Something there is no field for, such as a note or a birthday
        return null;
    }
    // A second number or address, which would get lost
    if (contact[key]) return null;
    contact[key] = value;
  }
  contact.name ||= structuredName;
  return 'content' in checkContact(contact) ? contact : null;
}

/**
 * Finds out what kind of code this is. Anything that does not fit completely into the fields for
 * Wi-Fi or a contact card stays as it is, as text. That gives the same code again.
 */
export function parseCode(content: string): ParsedCode {
  if (hasHiddenCharacters(content)) return { mode: 'text', text: content };
  const network = parseWifi(content);
  if (network) return { mode: 'wifi', network };
  const contact = parseContact(content);
  if (contact) return { mode: 'contact', contact };
  return { mode: 'text', text: content };
}
