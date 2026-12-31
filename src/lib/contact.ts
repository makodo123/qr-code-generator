import { trimInvisible } from './qr.ts';

export interface Contact {
  name: string;
  mobile: string;
  email: string;
  company: string;
  title: string;
  workPhone: string;
  website: string;
  address: string;
}

export type ContactResult =
  | { content: string }
  /** Something still has to be filled in. */
  | { hint: string };

const MIN_PHONE_DIGITS = 3;

const clean = (value: string) => trimInvisible(value).replace(/[\s\p{Cc}]+/gu, ' ');
// Chinese keyboards easily produce full-width digits and "＠", which phones cannot use.
const cleanHalfWidth = (value: string) => clean(value.normalize('NFKC'));
const escapeText = (value: string) => value.replace(/[\\;,]/g, '\\$&');

/** Builds the vCard that phone cameras recognise as "add this contact". */
export function checkContact(contact: Contact): ContactResult {
  const name = clean(contact.name);
  const mobile = cleanHalfWidth(contact.mobile);
  const workPhone = cleanHalfWidth(contact.workPhone);
  const email = cleanHalfWidth(contact.email);
  const company = clean(contact.company);
  const title = clean(contact.title);
  const address = clean(contact.address);
  let website = clean(contact.website);

  if (!name) return { hint: '請輸入姓名' };
  if (!(mobile || workPhone || email || company || title || website || address)) {
    return { hint: '請再輸入電話、Email 或其他資料' };
  }
  for (const [label, phone] of [['手機', mobile], ['公司電話', workPhone]]) {
    if (phone && phone.replace(/\D/g, '').length < MIN_PHONE_DIGITS) return { hint: `${label}號碼不完整` };
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@.]+$/.test(email)) {
    return { hint: 'Email 不完整，格式像 name@example.com' };
  }
  if (website) {
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(website)) website = `https://${website}`;
    if (!/^[^:]+:\/\/[^\s/?#]+\.[^\s/?#.]+([/?#]\S*)?$/.test(website)) {
      return { hint: '網站不完整，格式像 example.com' };
    }
  }

  const lines = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    // The whole name goes in the family name: guessing where a Chinese name splits can go
    // wrong ("歐陽"), and phones show and sort it correctly this way.
    `N:${escapeText(name)};;;;`,
    `FN:${escapeText(name)}`,
    company && `ORG:${escapeText(company)}`,
    title && `TITLE:${escapeText(title)}`,
    mobile && `TEL;TYPE=CELL:${mobile}`,
    workPhone && `TEL;TYPE=WORK:${workPhone}`,
    email && `EMAIL:${email}`,
    website && `URL:${website}`,
    address && `ADR;TYPE=WORK:;;${escapeText(address)};;;;`,
    'END:VCARD',
  ];
  return { content: lines.filter(Boolean).join('\n') };
}
