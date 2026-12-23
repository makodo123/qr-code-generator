const MAX_LENGTH = 30;

function withLabel(label: string): string {
  const safe = label
    // Not allowed in file names on Windows, or troublesome elsewhere.
    .replace(/[<>:"/\\|?*\s]+/g, '-')
    // Control and invisible characters, which could disguise the name.
    .replace(/\p{C}/gu, '');
  // Array.from keeps emoji in one piece.
  const short = Array.from(safe).slice(0, MAX_LENGTH).join('').replace(/^[-.]+|[-.]+$/g, '');
  return short ? `qrcode-${short}` : 'qrcode';
}

/** Names the image after the website or the beginning of the text. Without file extension. */
export function textFileName(content: string): string {
  const website = /^https?:\/\/(?:[^/?#@]*@)?(?:www\.)?([^/?#:]+)/i.exec(content);
  if (website) return withLabel(website[1]);
  // "otpauth:", "WIFI:", "mailto:" and the like can hold passwords or personal data, which
  // should not show up in a list of files.
  if (/^[a-z][a-z0-9+.-]*:/i.test(content)) return 'qrcode';
  return withLabel(content.split('\n', 1)[0]);
}

export function contactFileName(name: string): string {
  return withLabel(`名片-${name}`);
}

/** Without file extension. Never contains the password. */
export function wifiFileName(networkName: string): string {
  return withLabel(`wifi-${networkName}`);
}
