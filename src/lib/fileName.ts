const MAX_LENGTH = 30;

function safeLabel(label: string): string {
  const safe = label
    // Not allowed in file names on Windows, or troublesome elsewhere.
    .replace(/[<>:"/\\|?*\s]+/g, '-')
    // Control and invisible characters, which could disguise the name.
    .replace(/\p{C}/gu, '');
  // Array.from keeps emoji in one piece.
  return Array.from(safe).slice(0, MAX_LENGTH).join('').replace(/^[-.]+|[-.]+$/g, '');
}

function withLabel(label: string): string {
  const safe = safeLabel(label);
  return safe ? `qrcode-${safe}` : 'qrcode';
}

/** The website or the beginning of the text. */
function describe(content: string): string {
  const website = /^https?:\/\/(?:[^/?#@]*@)?(?:www\.)?([^/?#:]+)/i.exec(content);
  if (website) return website[1];
  // "otpauth:", "WIFI:", "mailto:" and the like can hold passwords or personal data, which
  // should not show up in a list of files.
  if (/^[a-z][a-z0-9+.-]*:/i.test(content)) return '';
  return content.split('\n', 1)[0];
}

/** Without file extension. */
export function textFileName(content: string): string {
  return withLabel(describe(content));
}

/** Without file extension. The number keeps the order and makes every name different. */
export function batchFileName(number: string, caption: string, content: string): string {
  const label = safeLabel(caption || describe(content));
  return label ? `${number}-${label}` : number;
}

export function contactFileName(name: string): string {
  return withLabel(`名片-${name}`);
}

/** Without file extension. Never contains the password. */
export function wifiFileName(networkName: string): string {
  return withLabel(`wifi-${networkName}`);
}
